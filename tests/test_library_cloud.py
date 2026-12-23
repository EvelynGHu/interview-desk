"""Synthetic selective sync across isolated computers. The real UI seals the allowlisted payload."""
import base64
from copy import deepcopy
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

REPO = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(REPO / p) for p in ("skills/interview-desk/scripts", "mobile/mac", "connect")]
import cloud
import harness
from service import Service


class SelectiveSync(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name).resolve()
        self.drive = self.home / "模拟网盘"
        self.drive.mkdir()
        self.file = self.drive / cloud.LIBRARY
        self.a, self.b = [Service(self.home/c/"工作", self.home/"ui") for c in "ab"]
        self.scope = dict(projects=["甲"], tabs=["research"])
        self.opened = {}
        for project in ("甲", "乙"):
            req = dict(op="new", project=project, card="未选卡片")
            state = harness.run(self.a.root, req)
            row = harness.run(self.a.root, dict(op="add", rev=state["rev"], project=project,
                              name="受访者"+project, role="未选角色", via="未选方式", note="未选备注"))
            self.edit(self.a, "公开资料"+project, project=project)
            self.edit(self.a, "未选个人记录", "private", project)
            self.edit(self.a, "未选联系方式", "channel", project)
            self.edit(self.a, "未选采访记录", "interview", project)
            self.edit(self.a, "未选草稿", "invite", project)

    def edit(self, device, value, tab="research", project="甲"):
        s = harness.run(device.root, dict(op="state", project=project))
        req = dict(op="write", id=s["people"][0]["id"], rev=s["rev"], tab=tab,
                   project=project, body=value, clear=not value)
        if tab == "research" and value:
            req.update(origins="a", formats='{"ai":[[0,1,1]]}', expectedFormats=s["people"][0]["drafts"].get("formats_research",""))
        harness.run(device.root, req)

    def read(self, client):
        return client.run(dict(action="libraryRead", folder=str(self.drive)))

    def preview(self, client):
        r = self.read(client)
        payload = self.opened.get(r["blob"])
        return client.run(dict(action="libraryPreview", scope=self.scope, ticket=r["ticket"], payload=payload))

    def commit(self, client, plan):
        blob = ""
        if plan["outgoing"]:
            blob = json.dumps(dict(v=1, **{k:base64.b64encode(os.urandom(n)).decode()
                                           for k,n in (("salt",16),("iv",12),("data",50))}))
            self.opened[blob] = deepcopy(plan["payload"])
        return client.run(dict(action="libraryCommit", ticket=plan["ticket"], blob=blob))

    def sync(self, client):
        return self.commit(client, self.preview(client))

    def test_scope_and_no_original_metadata(self):
        self.assertFalse(self.a.run(dict(action="libraryStatus"))["folder"])
        plan = self.preview(self.a)
        self.assertFalse(self.file.exists())
        self.assertEqual(len(plan["outgoing"]), 1)
        self.assertFalse(plan["incoming"])
        raw = json.dumps(plan, ensure_ascii=False)
        self.assertIn("公开资料甲", raw)
        for key in ("未选", "乙", "log", "note", "thread", "invite", "channel", "private"):
            self.assertNotIn(key, raw)
        self.commit(self.a, plan)
        self.assertEqual(list(self.drive.iterdir()), [self.file])
        self.assertNotIn("公开资料", self.file.read_text())
        self.assertEqual(self.a.run(dict(action="libraryStatus"))["scope"], self.scope)
        for path in self.a.cloud.settings.glob("*.json"):
            self.assertNotIn("未选", path.read_text())
            self.assertNotIn("公开资料", path.read_text())
        self.assertFalse(self.sync(self.a)["written"])
        self.a.run(dict(action="libraryPause"))
        self.assertTrue(self.file.exists())
        self.assertFalse(self.a.run(dict(action="libraryStatus"))["folder"])

    def test_roundtrip_and_restore(self):
        before = cloud._capture(self.a.root)
        self.sync(self.a)
        self.assertTrue(self.sync(self.b)["localChanged"])
        s = harness.run(self.b.root, dict(op="state", project="甲"))
        self.assertEqual(s["projects"], ["甲"])
        person = s["people"][0]
        self.assertEqual(person["stop"], "暂停")
        self.assertEqual(person["drafts"], {"research":"公开资料甲","origins_research":"a",
                                             "formats_research":'{"ai":[[0,1,1]]}'})
        self.edit(self.b, "更新后的公开资料")
        self.sync(self.b)
        self.sync(self.a)
        after = cloud._capture(self.a.root)
        a = next(p for p in after["projects"] if p["project"] == "甲")
        self.assertEqual(next(iter(a["docs"].values()))["research"], "更新后的公开资料")
        next(iter(a["docs"].values()))["research"] = "公开资料甲"
        self.assertEqual(after, before)

    def test_separate_edits_and_conflict(self):
        self.scope["tabs"].append("private")
        self.sync(self.a)
        self.sync(self.b)
        self.edit(self.a, "甲端新资料")
        self.edit(self.b, "乙端新笔记", "private")
        self.sync(self.a)
        plan = self.preview(self.b)
        self.assertEqual((len(plan["incoming"]),len(plan["outgoing"])),(1,1))
        self.commit(self.b, plan)
        self.sync(self.a)
        self.edit(self.a, "同时修改甲")
        self.edit(self.b, "同时修改乙")
        self.sync(self.a)
        before = self.file.read_bytes(), cloud._capture(self.b.root)
        with self.assertRaisesRegex(ValueError,"冲突"):
            self.preview(self.b)
        self.assertEqual(before, (self.file.read_bytes(), cloud._capture(self.b.root)))

    def test_disabled_tabs_invalid_and_stale_plan(self):
        for tabs in ([],["invite"],["private","private"]):
            self.scope["tabs"] = tabs
            with self.assertRaises(ValueError):
                self.preview(self.a)
        self.scope["tabs"] = ["research"]
        plan = self.preview(self.a)
        self.edit(self.a,"变动")
        with self.assertRaises(ValueError):
            self.commit(self.a, plan)
        self.assertFalse(self.file.exists())
        plan = self.preview(self.a)
        with self.assertRaises(ValueError):
            self.a.run(dict(action="libraryCommit",ticket=plan["ticket"],blob=json.dumps(plan)))
        self.assertFalse(self.file.exists())
        plan = self.preview(self.a)
        self.a.run(dict(action="libraryPause"))
        with self.assertRaises(ValueError):
            self.commit(self.a,plan)

    def test_scope_injection_and_full_sync_exclusion(self):
        self.sync(self.a)
        self.scope["tabs"].append("private")
        with self.assertRaises(ValueError):
            self.preview(self.a)
        self.scope["tabs"] = ["research"]
        row = self.opened[self.file.read_text()]["snapshot"]["projects"][0]["records"][0]
        row["note"] = "未选"
        with self.assertRaises(ValueError):
            self.preview(self.b)
        self.assertFalse(self.b.root.exists())
        with self.assertRaises(ValueError):
            self.b.run(dict(action="cloudSet", folder=str(self.drive)))
        (self.drive/"Library (1).idesk").write_bytes(self.file.read_bytes())
        with self.assertRaises(ValueError):
            self.read(self.a)

    def test_rollbacks_missing_and_cleared_field(self):
        self.sync(self.a)
        old = self.file.read_bytes()
        self.edit(self.a,"版本2")
        self.sync(self.a)
        latest = self.file.read_bytes()
        self.file.write_bytes(old)
        with self.assertRaisesRegex(ValueError, "回退"):
            self.preview(self.a)
        self.file.unlink()
        with self.assertRaises(ValueError):
            self.preview(self.a)
        self.file.write_bytes(latest)
        self.edit(self.a,"")
        with self.assertRaisesRegex(ValueError,"清空"):
            self.preview(self.a)

    @unittest.skipUnless(shutil.which("node"), "Node needed to test the Web Crypto envelope")
    def test_real_encrypted_copy(self):
        # Load the very same offline JavaScript helper used by each desktop UI.
        code = """
            global.window = {crypto: require('node:crypto').webcrypto};
            global.crypto = window.crypto;
            require('./app/web/envelope.js');
            const x = JSON.parse(require('fs').readFileSync(0, 'utf8'));
            const api = window.deskEnvelope;
            const pass = 'synthetic-local-passphrase';
            (async()=>{
              const blob = await api.seal(x,pass);
              await require('node:assert').rejects(()=>api.open(blob,pass+'x'));
              process.stdout.write(JSON.stringify([blob,await api.open(blob,pass)]));
            })().catch(()=>process.exit(1));
        """
        plan = self.preview(self.a)
        outgoing = json.dumps(plan["payload"],ensure_ascii=False)
        blob, opened = json.loads(subprocess.check_output(["node", "-e", code], input=outgoing.encode(), cwd=REPO))
        self.assertEqual(opened, plan["payload"])
        self.a.run(dict(action="libraryCommit", ticket=plan["ticket"], blob=blob))
        self.assertEqual(self.read(self.b)["blob"], blob)
        self.assertNotIn("公开资料", self.file.read_text())
        self.opened[blob] = opened
        self.assertTrue(self.sync(self.b)["localChanged"])

    def test_portable_install_and_multiple_selection(self):
        self.scope = dict(projects=["甲","乙"],tabs=["channel","research","interview"])
        plan = self.preview(self.a)
        self.assertEqual(plan["total"], 6)
        self.commit(self.a, plan)
        with patch.object(cloud.snapshots, "install", cloud._portable_install):
            self.sync(self.b)
        self.assertFalse(self.sync(self.b)["written"])


if __name__ == "__main__":
    unittest.main()
