"""Exercise the drive-folder protocol with a fake local picker and synthetic data.

The UI performs encryption. Tests pass random opaque envelopes and keep the
associated, simulated decrypted messages in memory only.
"""
import base64
from copy import deepcopy
from hashlib import sha256
import json
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

REPO = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(REPO / part) for part in
                ("skills/interview-desk/scripts", "mobile/mac", "connect", "examples")]
import cloud
import demo
import harness


class DriveTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name).resolve()
        self.drive = self.home / "模拟网盘"
        self.drive.mkdir()
        self.desktop = self.drive / cloud.DESKTOP
        self.a, self.b = (cloud.Cloud(self.home / i / "本地", self.home / i / "设置") for i in ("A", "B"))
        demo.create(self.a.root)
        self.messages = {}

    def seal(self, **payload):
        raw = json.dumps(dict(v=1, **{key: base64.b64encode(os.urandom(n)).decode()
                                       for key, n in (("salt", 16), ("iv", 12), ("data", 50))}))
        self.messages[raw] = deepcopy(payload)
        return raw

    def connect(self, client):
        client.run(dict(action="cloudSet", folder=str(self.drive)))

    def preview(self, client):
        read = client.run(dict(action="cloudRead"))
        files = [dict(id=item["id"], **self.messages[item["blob"]]) for item in read["files"]]
        return client.run(dict(action="cloudMerge", ticket=read["ticket"], files=files))

    def commit(self, client, preview):
        raw = self.seal(snapshot=preview["snapshot"], seen=preview["seen"]) if preview["needsWrite"] else ""
        return client.run(dict(action="cloudCommit", ticket=preview["ticket"], blob=raw))

    def sync(self, client):
        return self.commit(client, self.preview(client))

    def phone(self, value, filename="InterviewDesk-mobile.idesk", parent=None):
        raw = (parent or self.desktop).read_bytes()
        base = self.messages[raw.decode()]["snapshot"]
        data = deepcopy(base)
        data["projects"][0]["docs"]["demo01"]["private"] = value
        path = self.drive / filename
        path.write_text(self.seal(snapshot=data, base=base, parent=sha256(raw).hexdigest()), encoding="ascii")
        return path

    def edit(self, client, value, field="research"):
        state = harness.run(client.root, dict(op="state"))
        harness.run(client.root, dict(op="write", project=state["project"], rev=state["rev"],
                                      id="demo01", tab=field, body=value))

    def test_opt_in_and_disable(self):
        self.assertEqual(self.a.run(dict(action="cloudStatus"))["folder"], "")
        self.assertFalse(self.a.settings.exists())
        for path in (self.home, self.a.root, self.a.root / demo.PROJECT, "relative"):
            with self.assertRaises(ValueError):
                self.a.run(dict(action="cloudSet", folder=str(path)))
        self.connect(self.a)
        self.assertEqual(list(self.drive.iterdir()), [])
        self.assertTrue(self.sync(self.a)["written"])
        self.assertNotIn(demo.PROJECT, self.desktop.read_text())
        self.assertEqual(list(self.drive.iterdir()), [self.desktop])
        self.a.run(dict(action="cloudSet", folder=""))
        with self.assertRaises(ValueError):
            self.preview(self.a)
        self.assertTrue(self.desktop.exists())

    def test_two_computers_and_mobile(self):
        self.connect(self.a)
        self.connect(self.b)
        self.sync(self.a)
        self.assertTrue(self.sync(self.b)["localChanged"])
        self.assertEqual(cloud._capture(self.b.root), cloud._capture(self.a.root))
        mobile = self.phone("手机补充")
        self.edit(self.a, "电脑资料")
        self.assertTrue(self.sync(self.a)["localChanged"])
        self.assertFalse(self.sync(self.b)["written"])
        docs = cloud._capture(self.b.root)["projects"][0]["docs"]["demo01"]
        self.assertEqual((docs["private"], docs["research"]), ("手机补充", "电脑资料"))
        self.edit(self.b, "第二次修改", "private")
        self.assertTrue(self.sync(self.b)["written"])
        mobile.rename(self.drive / "InterviewDesk-mobile (1).idesk")
        self.assertTrue(self.sync(self.a)["localChanged"])
        self.assertFalse(self.sync(self.b)["written"])
        self.assertEqual(cloud._capture(self.a.root), cloud._capture(self.b.root))
        self.assertEqual(cloud._capture(self.a.root)["projects"][0]["docs"]["demo01"]["private"], "第二次修改")

    def test_empty_computer_never_publishes_blank_head(self):
        self.connect(self.b)
        self.assertFalse(self.sync(self.b)["written"])
        self.assertFalse(self.desktop.exists())
        self.assertFalse(self.b.root.exists())
        self.connect(self.a)
        self.sync(self.a)
        self.assertTrue(self.sync(self.b)["localChanged"])
        self.assertEqual(cloud._capture(self.b.root), cloud._capture(self.a.root))

    def test_out_of_order_exports_and_missing_predecessor(self):
        self.connect(self.a)
        self.sync(self.a)
        first = self.phone("第一次", "InterviewDesk-999.idesk")
        second = self.phone("第二次", "InterviewDesk-001.idesk", first)
        (self.drive / "InterviewDesk-001 (1).idesk").write_bytes(second.read_bytes())
        first.rename(self.home / first.name)
        local, remote = cloud._capture(self.a.root), self.desktop.read_bytes()
        with self.assertRaisesRegex(ValueError, "缺少此前"):
            self.sync(self.a)
        self.assertEqual((local, remote), (cloud._capture(self.a.root), self.desktop.read_bytes()))
        (self.home / first.name).rename(first)
        self.assertTrue(self.sync(self.a)["written"])
        self.assertEqual(cloud._capture(self.a.root)["projects"][0]["docs"]["demo01"]["private"], "第二次")
        self.phone("第三次", "InterviewDesk-002.idesk", second)
        first.rename(self.home / first.name)
        second.rename(self.home / second.name)
        self.sync(self.a)
        self.assertEqual(cloud._capture(self.a.root)["projects"][0]["docs"]["demo01"]["private"], "第三次")

    def test_phone_based_on_earlier_desktop(self):
        self.connect(self.a)
        self.sync(self.a)
        old = self.home / "old.idesk"
        old.write_bytes(self.desktop.read_bytes())
        self.edit(self.a, "新增的电脑资料")
        self.sync(self.a)
        self.phone("手机修改", parent=old)
        self.sync(self.a)
        drafts = cloud._capture(self.a.root)["projects"][0]["docs"]["demo01"]
        self.assertEqual((drafts["private"], drafts["research"]), ("手机修改", "新增的电脑资料"))

    def test_different_fields_and_conflicts(self):
        self.connect(self.a)
        self.connect(self.b)
        self.sync(self.a)
        self.sync(self.b)
        self.edit(self.a, "新资料")
        self.edit(self.b, "新记录", "interview")
        self.sync(self.a)
        self.sync(self.b)
        self.sync(self.a)
        docs = cloud._capture(self.a.root)["projects"][0]["docs"]["demo01"]
        self.assertEqual((docs["research"], docs["interview"]), ("新资料", "新记录"))
        self.phone("手机修改")
        self.edit(self.a, "冲突修改", "private")
        local, remote = cloud._capture(self.a.root), self.desktop.read_bytes()
        with self.assertRaisesRegex(ValueError, "同一项"):
            self.preview(self.a)
        self.assertEqual((local, remote), (cloud._capture(self.a.root), self.desktop.read_bytes()))

    def test_ticket_and_changes_during_preview(self):
        self.connect(self.a)
        preview = self.preview(self.a)
        with self.assertRaises(ValueError):
            self.a.run(dict(action="cloudCommit", ticket=preview["ticket"], blob=json.dumps(preview)))
        self.edit(self.a, "预览之后的本地修改")
        with self.assertRaises(ValueError):
            self.commit(self.a, preview)
        self.assertFalse(self.desktop.exists())
        preview = self.preview(self.a)
        self.commit(self.a, preview)
        with self.assertRaises(ValueError):
            self.commit(self.a, preview)
        preview = self.preview(self.a)
        self.phone("预览之后的手机修改")
        with self.assertRaises(ValueError):
            self.commit(self.a, preview)

    def test_outdated_head_and_copies(self):
        self.connect(self.a)
        self.sync(self.a)
        previous = self.desktop.read_bytes()
        self.edit(self.a, "新资料")
        self.sync(self.a)
        latest = self.desktop.read_bytes()
        self.desktop.write_bytes(previous)
        with self.assertRaisesRegex(ValueError, "回退"):
            self.sync(self.a)
        self.desktop.write_bytes(latest)
        self.desktop.rename(self.drive / "InterviewDesk (1).idesk")
        with self.assertRaisesRegex(ValueError, "多个电脑版本"):
            self.sync(self.a)

    def test_interrupted_commit_can_retry(self):
        self.connect(self.a)
        self.sync(self.a)
        self.phone("手机补充")
        real = os.replace

        def interrupt(source, target, *args, **kwargs):
            if Path(target).parent == self.a.settings:
                raise OSError("simulated disk full")
            return real(source, target, *args, **kwargs)

        with patch("os.replace", side_effect=interrupt), self.assertRaises(ValueError):
            self.sync(self.a)
        self.assertFalse(self.sync(self.a)["written"])
        self.assertEqual(cloud._capture(self.a.root)["projects"][0]["docs"]["demo01"]["private"], "手机补充")

    def test_portable_locked_writer(self):
        before = cloud._capture(self.a.root)
        cloud._portable_install(self.b.root, cloud.EMPTY, before)
        self.assertEqual(cloud._capture(self.b.root), before)
        self.edit(self.b, "本机变化")
        with self.assertRaises(ValueError):
            cloud._portable_install(self.b.root, before, before)
        for name in (".", "..", "AB:", "x.", "CON", "LPT1.txt", "aux .csv", "bad/name"):
            with self.subTest(name=name), self.assertRaises(ValueError):
                cloud._validate(dict(v=1, projects=[dict(before["projects"][0], project=name)]))

    @unittest.skipIf(os.name == "nt", "symlink permissions depend on Windows user settings")
    def test_linked_files_rejected(self):
        self.connect(self.a)
        self.desktop.symlink_to(self.a.root / demo.PROJECT / harness.CARD)
        with self.assertRaises(ValueError):
            self.a.run(dict(action="cloudRead"))


if __name__ == "__main__":
    unittest.main()
