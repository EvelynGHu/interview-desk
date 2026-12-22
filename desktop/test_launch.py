"""Loopback-only regression tests. No web browser, AI service or existing project data."""
from http.client import HTTPConnection
import json
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from threading import Thread
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
from launch import DeskServer, data_root


class BrowserDesk(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory(prefix="browser-test-")
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve() / "工作 甲"
        self.support = self.root.parent / "测试设置"
        support = patch("launch.app_support", return_value=self.support)
        support.start()
        self.addCleanup(support.stop)
        self.start_server()

    def start_server(self):
        self.server = DeskServer(self.root)
        self.addCleanup(self.server.server_close)
        thread = Thread(target=self.server.serve_forever, args=(0.05,), daemon=True)
        thread.start()
        self.addCleanup(thread.join)
        self.addCleanup(self.server.shutdown)
        self.ticket = self.server.ticket
        self.auth = {"Authorization": "Bearer " + self.ticket, "Origin": self.server.origin,
                     "Content-Type": "application/json", "Sec-Fetch-Site": "same-origin"}

    def send(self, method, path, body=None, headers=None):
        conn = HTTPConnection(*self.server.server_address, timeout=4)
        try:
            conn.request(method, path, body, headers or {})
            response = conn.getresponse()
            self.assertEqual(response.getheader("Cache-Control"), "no-store")
            self.assertIn("frame-ancestors 'none'", response.getheader("Content-Security-Policy"))
            return response.status, response.read().decode("utf-8")
        finally:
            conn.close()

    def post(self, obj, expected=200, path="/api", **headers):
        status, text = self.send("POST", path, json.dumps(obj, ensure_ascii=False).encode(),
                                 {**self.auth, **headers})
        self.assertEqual(status, expected)
        reply = json.loads(text)
        self.assertEqual(reply["ok"], expected == 200)
        return reply

    def login(self):
        res = self.post({}, path="/session")
        self.assertNotEqual(self.ticket, res["session"])
        self.post({}, 401, "/session")
        self.post({"op": "state"}, 401)
        self.auth["Authorization"] = "Bearer " + res["session"]

    def test_web_assets(self):
        self.assertEqual(self.server.server_address[0], "127.0.0.1")
        for path in ("/", "/library.js", "/roster.js", "/app.js", "/style.css", "/deskplus.js", "/bridge.js",
                     "/appearance.js", "/appearance.css"):
            status, text = self.send("GET", path)
            self.assertEqual(status, 200)
            self.assertNotIn(self.ticket, text)
            self.assertNotIn(self.server.session, text)
            if path == "/":
                self.assertIn("connect-src 'self'", text)
                self.assertLess(text.index('src="roster.js"'), text.index('src="app.js"'))
                self.assertLess(text.index('src="bridge.js"'), text.index('src="app.js"'))
            if path == "/app.js":
                self.assertIn("window.interviewDesktop.postMessage", text)
                self.assertNotIn("window.webkit.messageHandlers.desk", text)
        for path in ("/api", "/session", "/launch.py", "/../app/main.swift", "/?auth=x"):
            self.assertEqual(self.send("GET", path)[0], 404)
        self.assertEqual(self.send("GET", "/", headers={"Host": "invalid.example"})[0], 403)
        self.assertEqual(self.send("GET", "/", headers={"Sec-Fetch-Site": "cross-site"})[0], 403)
        self.assertFalse(self.root.exists())

    def test_access(self):
        self.post({}, 403, "/session", Origin="null")
        self.post({}, 401, "/session", Authorization="Bearer other")
        self.login()
        self.post({}, 403, Host="other.example")
        self.post({}, 403, Origin="http://127.0.0.1:1")
        self.post({}, 403, **{"Sec-Fetch-Site": "cross-site"})
        self.post({}, 401, Authorization="")
        self.post({}, 400, **{"Content-Type": "text/plain"})
        self.post({}, 400, **{"Content-Length": "3000000"})
        self.post([], 400)
        for op in ("ask", "connect", "open", "copy", "exec", "phone", "read", "send"):
            self.post({"op": op}, 403)
        self.assertFalse(self.root.exists())

    def test_opt_in(self):
        self.login()
        self.post({"op": "cancelAsk"})
        self.post({"op": "state"}, 403, path="/connect")
        self.post({"op": "connect", "action": "ask"}, 400, path="/connect")
        status = self.post({"op": "connect", "action": "cloudStatus"}, path="/connect")
        self.assertEqual(status["folder"], "")
        with patch("assistant.ask", return_value="模拟回答") as mock:
            req = {"op": "ask", "prompt": "模拟提问", "provider": "codex", "search": False}
            self.assertEqual(self.post(req)["body"], "模拟回答")
            mock.assert_called_once_with(req)
        self.assertFalse(self.root.exists())

    def test_research_desktop_only(self):
        self.post({"op": "researchHistory"}, 401, path="/research")
        self.login()
        self.assertEqual(self.send("GET", "/research.js")[0], 200)
        self.post({"op": "open"}, 403, path="/research")
        test = self.post(dict(op="new", project="试用", card="# 仅测试"))
        state = self.post(dict(op="add", project="试用", rev=test["rev"], name="演示用户"))
        key = dict(project="试用", id=state["added"])
        def deep(op, **values):
            return self.post(dict(op=op, **key, **values), path="/research")
        question = {"op": "ask", "provider": "codex", "prompt": "测试", "deep": True,
                    "search": True, "images": ["x" * 800000] * 3}
        result = dict(ok=True, body="测试回答", sections={"research": "参考材料"})
        with patch("assistant.response", return_value=result) as handler:
            self.assertEqual(self.post(question, path="/research"), result)
            handler.assert_called_once_with(question)
        turns = [dict(question="测试", answer="测试回答", sections=result["sections"], saved=False)]
        deep("saveResearchHistory", turns=turns)
        self.assertEqual(deep("researchHistory")["turns"], turns)
        self.assertFalse(self.post({"op": "state"})["people"][0]["drafts"])
        saved = deep("applyResearch", rev=state["rev"], changes={"research": {"body":"参考材料","origins":"a"}})
        self.assertEqual(saved["people"][0]["drafts"]["research"], "参考材料")

    def test_note_layout_is_local(self):
        self.login()
        load = {"op": "stickyLayout", "action": "load"}
        self.assertIsNone(self.post(load)["value"])
        value = {"floating": True, "folded": False, "x": 38, "y": 60}
        self.post(dict(load, action="save", value=value))
        self.post(dict(load, action="save", value=dict(value, x=-2)), 400)
        self.post(dict(load, action="save", value=dict(value, text="正文")), 400)
        self.assertEqual(self.post(load)["value"], value)
        self.assertIsNone(self.post(dict(load, op="appearance"))["value"])
        self.assertFalse(self.root.exists())

    def test_appearance(self):
        load = {"op": "appearance", "action": "load"}
        self.post(load, 401)
        self.login()
        self.post(load, 403, path="/connect")
        self.assertIsNone(self.post(load)["value"])
        self.assertFalse(self.support.exists())
        save = dict(load, action="save")
        value = dict(theme="plum", font="serif", shade=55, blur=12,
                     image="data:image/jpeg;base64,/9j/4P/Z")
        self.post(dict(save, value=value))
        self.assertEqual(self.post(load)["value"], value)
        self.assertEqual(self.send("GET", "/appearance.json")[0], 404)
        # Fresh port and session, same preferences even with another project root.
        first = self.server
        self.assertFalse(self.root.exists())
        self.root = self.root.parent / "另一个目录"
        self.start_server()
        self.assertNotEqual(first.server_port, self.server.server_port)
        self.login()
        self.assertEqual(self.post(load)["value"], value)
        for field, invalid in (("font", "other"), ("theme", "other"), ("shade", 54), ("blur", True),
                               ("image", "https://example.invalid/test.jpg"), ("image", "data:image/jpeg;base64,QQ=="),
                               ("image", "data:image/jpeg;base64,/9j/" + "a" * 1_200_000 + "/9k=")):
            self.post(dict(save, value={**value, field: invalid}), 400)
        self.assertEqual(self.post(load)["value"], value)
        no_photo = dict(value, theme="ocean", font="sans", image="", shade=94, blur=0)
        with patch("launch.os.replace", side_effect=OSError):
            self.post(dict(save, value=no_photo), 500)
        self.assertEqual(self.post(load)["value"], value)
        self.post(dict(save, value=no_photo))
        self.assertEqual(self.post(load)["value"], no_photo)
        self.post(dict(load, action="reset"))
        self.assertIsNone(self.post(load)["value"])
        self.assertEqual(list((self.support / "Browser").iterdir()), [])
        self.assertFalse(self.root.exists())

    def test_appearance_stays_outside_projects(self):
        self.login()
        with patch("launch.app_support", return_value=self.root / "某个选题"):
            self.post({"op": "appearance", "action": "load"}, 400)
        self.assertFalse(self.root.exists())

    def test_round_trip(self):
        self.login()
        with patch.dict(os.environ, {"INTERVIEW_DESK_ROOT": str(self.root)}):
            self.assertEqual(data_root(), self.root)
        self.assertEqual(self.post({"op": "state"})["projects"], [])
        self.post({"op": "new", "project": "../escape"}, 400)
        name = "示例选题"
        state = self.post({"op": "new", "project": name})
        state = self.post({"op": "add", "project": name, "name": "示例联系人", "rev": state["rev"]})
        draft = {"op": "write", "project": name, "rev": state["rev"], "tab": "interview",
                 "body": "访谈示例🌱\n保留第二行", "id": state["added"]}
        self.post(draft)
        self.post(draft, 400)
        saved = self.post({"op": "state", "project": name})
        self.assertEqual(saved["people"][0]["drafts"]["interview"], draft["body"])
        self.assertNotIn("drafts", self.post({"op": "plan", "project": name})["people"][0])

    def test_relative_path_rejected(self):
        with patch.dict(os.environ, {"INTERVIEW_DESK_ROOT": "local"}):
            with self.assertRaises(ValueError):
                data_root()


if __name__ == "__main__":
    unittest.main(verbosity=2)
