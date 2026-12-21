"""Run with python3 -B test_mcp.py. All content is synthetic including the two project directories."""
import json
import os
from pathlib import Path
import subprocess
import sys
import unittest
from datetime import datetime
from tempfile import TemporaryDirectory
from uuid import UUID

SCRIPT = Path(__file__).resolve().parents[1] / "skills/interview-desk/scripts/interview_mcp.py"
PROJECT = "模拟采访"
MODERN = "2026-07-28"
NS = "io.modelcontextprotocol/"
CLIENT = {"name": "Test Client", "version": "1.0"}
META = {NS + "protocolVersion": MODERN, NS + "clientCapabilities": {}, NS + "clientInfo": CLIENT}
TARGET = {"project": PROJECT, "id": "p01", "tab": "invite"}


class TestMCP(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve() / "Temporary root"
        self.folder = self.root / PROJECT
        self.folder.mkdir(parents=True)
        self.inbox = self.folder / ".suggestions"
        self.entries = [
            dict(id="p01", name="受访者甲", event="候选", next="SECRET NEXT", role="SECRET ROLE", via="SECRET WECHAT"),
            dict(id="p02", name="拒访者", event="拒访"),
            dict(id="p03", name="第二个人", event="已加好友", ref="SECRET REF"),
            dict(id="p04", name="同行线索", role="媒体同行", event="已联系"),
        ]
        self.log()
        (self.folder / "选题卡.md").write_text("# SECRET TITLE\n内部内容", encoding="utf-8")
        self.text = {"p01": {"invite": "第一段\n测试 🌿", "outline":"SECRET OUTLINE", "private":"SECRET NOTE"},
                     "p02": {"invite": "SECRET REFUSED"}, "p03": {"invite":"SECRET THIRD"}}
        (self.folder / "工作稿.json").write_text(json.dumps(self.text), encoding="utf-8")
        other = self.root / "别的选题"
        other.mkdir()
        (other / "选题卡.md").write_text("# 隔离测试", encoding="utf-8")
        self.proc = subprocess.Popen([sys.executable, "-B", str(SCRIPT), "--root", str(self.root),
                                      "--project", PROJECT],
                                     stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        self.addCleanup(self.stop)
        self.i = 0

    def log(self):
        log = [{"item": item, "logged": "2030-01-01T00:00:00+08:00"} for item in self.entries]
        (self.folder / "进度.json").write_text(json.dumps(log), encoding="utf-8")

    def stop(self):
        out, err = self.proc.communicate(timeout=4)
        self.assertEqual((self.proc.returncode, out, err), (0, b"", b""))

    def send(self, data):
        self.proc.stdin.write(data + b"\n")
        self.proc.stdin.flush()

    def rpc(self, method, params=None, modern=True, error=None):
        self.i += 1
        fields = dict(_meta=META) if modern else {}
        fields.update(params or {})
        self.send(json.dumps(dict(jsonrpc="2.0", id=self.i, method=method, params=fields)).encode())
        raw = self.proc.stdout.readline()
        self.assertNotIn(b"SECRET", raw)
        packet = json.loads(raw)
        self.assertEqual(packet["id"], self.i)
        self.assertEqual(packet["jsonrpc"], "2.0")
        if error:
            self.assertEqual(packet["error"]["code"], error)
            return packet["error"]
        result = packet["result"]
        if modern:
            self.assertEqual(result["resultType"], "complete")
        return result

    def tool(self, name, args, fail=False, modern=True):
        r = self.rpc("tools/call", dict(name="interview_"+name, arguments=args), modern=modern)
        self.assertEqual(r["isError"], fail, r)
        if not fail:
            obj = json.loads(r["content"][0]["text"])
            self.assertEqual(obj, r["structuredContent"])
            return obj

    def test_discover(self):
        r = self.rpc("server/discover")
        self.assertIn(MODERN, r["supportedVersions"])
        self.assertEqual(set(r["capabilities"]), {"tools"})
        listed = self.rpc("tools/list")["tools"]
        self.assertEqual([t["name"] for t in listed], ["interview_plan", "interview_get_draft", "interview_suggest"])
        self.assertEqual([t["annotations"]["readOnlyHint"] for t in listed], [True, True, False])
        self.rpc("tools/list", {"_meta":{NS+"protocolVersion":"1900-01-01"}}, error=-32022)

    def test_legacy(self):
        version = "2025-11-25"
        r = self.rpc("initialize", dict(protocolVersion=version, capabilities={}, clientInfo=CLIENT), modern=False)
        self.assertEqual(r["protocolVersion"], version)
        self.send(b'{"jsonrpc":"2.0","method":"notifications/initialized"}')
        self.assertEqual(len(self.rpc("tools/list", modern=False)["tools"]), 3)
        self.assertEqual(self.tool("get_draft", TARGET, modern=False)["name"], "受访者甲")

    def test_filtered_agenda(self):
        p = self.tool("plan", {"project": PROJECT})
        self.assertEqual(sorted(i["id"] for i in p["people"]), ["p01", "p03"])
        self.assertEqual(set(p["people"][0]), {"id","name","task","group","label"})

    def test_only_selected_tab(self):
        draft = self.tool("get_draft", TARGET)
        self.assertEqual(draft["body"], self.text["p01"]["invite"])
        self.assertEqual(set(draft), {"id","name","project","tab","body","rev"})
        self.tool("get_draft", dict(TARGET, tab="private"), fail=True)
        self.tool("get_draft", dict(TARGET, id="p02"), fail=True)
        self.tool("get_draft", dict(TARGET, id="p04"), fail=True)
        self.tool("get_draft", dict(TARGET, op="write"), fail=True)

    def test_proposal(self):
        orig = {p.name:p.read_bytes() for p in self.folder.iterdir() if p.is_file()}
        body = "新版\n第二段「🗒」"
        draft = self.tool("get_draft", TARGET)
        res = self.tool("suggest", dict(TARGET, rev=draft["rev"], body=body))
        uid = res["suggestion"]
        self.assertEqual(str(UUID(uid)), uid)
        p = self.inbox / (uid + ".json")
        self.assertEqual(list(self.inbox.iterdir()), [p])
        self.assertEqual(p.stat().st_mode & 511, 0o600)
        saved = json.loads(p.read_text(encoding="utf-8"))
        self.assertIsNotNone(datetime.fromisoformat(saved.pop("created")).tzinfo)
        self.assertEqual(saved,dict(id="p01",tab="invite",body=body,rev=draft["rev"],source=CLIENT["name"]))
        for key, old in orig.items():
            self.assertEqual((self.folder/key).read_bytes(),old)
        self.assertEqual(self.tool("get_draft",TARGET),draft)

    def test_conflict(self):
        rev = self.tool("get_draft", TARGET)["rev"]
        self.entries.append(dict(id="p01", event="已加好友", note="SECRET UPDATE"))
        self.log()
        self.tool("suggest", dict(TARGET, rev=rev, body="不应落盘"), fail=True)
        self.assertFalse(self.inbox.exists())

    def test_safety(self):
        rev = self.tool("get_draft", TARGET)["rev"]
        for name in ["", "..", "../选题", PROJECT + "/a", "别的选题", str(self.folder), "a\x00b"]:
            self.tool("plan", {"project":name}, fail=True)
        for k,v in [("tab","private"),("id","p02"),("source","fake"),("body"," "),("body","x"*20001)]:
            args = dict(TARGET, rev=rev, body="不应落盘")
            args[k] = v
            self.tool("suggest", args, fail=True)
        self.assertFalse(self.inbox.exists())

    def test_no_redirect(self):
        rev = self.tool("get_draft", TARGET)["rev"]
        self.inbox.symlink_to(self.root / "别的选题",target_is_directory=True)
        self.tool("suggest", dict(TARGET, rev=rev, body="不可重定向"), fail=True)
        self.assertEqual(len(list((self.root / "别的选题").iterdir())),1)

    def test_no_pending_outreach(self):
        self.entries.append(dict(id="p01",event="发送待核",action="邀约"))
        self.log()
        rev = self.tool("get_draft",TARGET)["rev"]
        self.tool("suggest",dict(TARGET,rev=rev,body="不应落盘"),fail=True)
        self.assertFalse(self.inbox.exists())

    def test_bad_request_and_recovery(self):
        self.send(b"not json")
        self.assertEqual(json.loads(self.proc.stdout.readline())["error"]["code"],-32700)
        self.rpc("tools/call",dict(name="send_email", arguments={}), error=-32602)
        self.rpc("record", error=-32601)
        self.assertIn("tools", self.rpc("tools/list"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
