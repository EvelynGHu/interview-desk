"""Opt-in LAN tests use loopback and a temporary copy of the teaching example."""
import base64
from http.client import HTTPConnection
from ipaddress import IPv4Network
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import time
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / item) for item in ("connect", "skills/interview-desk/scripts", "examples")]
import demo
import harness
import lan


class Interfaces(unittest.TestCase):
    def test_filter(self):
        rows = [("0.0.0.0", "0"), ("127.0.0.1", "8"), ("192.0.2.3", "24"),
                ("172.32.5.7", "24"), ("192.168.2.4", "255.255.254.0"), ("10.0.0.2", "32")]
        with patch.object(lan, "_interfaces", return_value=rows):
            self.assertEqual(lan._networks(), {"192.168.2.4": IPv4Network("192.168.2.0/23")})

    def test_mac(self):
        lines = """en0: flags=8863<UP,BROADCAST,RUNNING,MULTICAST> mtu 1500
    inet 192.168.2.4 netmask 0xffffff00 broadcast 192.168.2.255
utun1: flags=8051<UP,POINTOPOINT,RUNNING,MULTICAST> mtu 1500
    inet 10.0.0.9 netmask 0xffffff00
"""
        with (patch.object(lan.sys, "platform", "darwin"), patch.object(lan.os, "name", "posix"),
              patch.object(lan.subprocess, "check_output", return_value=lines)):
            self.assertEqual(lan._networks(), {"192.168.2.4": IPv4Network("192.168.2.0/24")})

    def test_windows(self):
        import ctypes
        import struct
        rows = struct.pack("=I4sI4sIIHH", 1, bytes([192, 168, 1, 7]), 2, bytes([255, 255, 255, 0]),
                           1, 65535, 0, 1)

        def read(buffer, size, order):
            if buffer is None:
                size._obj.value = len(rows)
                return 122
            buffer.raw = rows
            return 0

        with patch.object(ctypes, "windll", create=True) as windows:
            windows.iphlpapi.GetIpAddrTable.side_effect = read
            self.assertEqual(list(lan._windows_ipv4()), [("192.168.1.7", "255.255.255.0")])


class Phone(unittest.TestCase):
    def setUp(self):
        work = TemporaryDirectory(prefix="desk-lan-")
        self.addCleanup(work.cleanup)
        self.root = Path(work.name)
        demo.create(self.root)
        mock = patch.object(lan, "_networks", return_value={"127.0.0.1": IPv4Network("127.0.0.0/8")})
        mock.start()
        self.addCleanup(mock.stop)
        self.lan = lan.LAN(self.root, ROOT / "mobile/ui")
        self.addCleanup(self.lan.close)
        self.assertFalse(self.info()["running"])
        with self.assertRaises(ValueError):
            self.info("lanStart", address="0.0.0.0")
        result = self.info("lanStart")
        self.assertTrue(base64.b64decode(result["qr"].split(",")[1]).startswith(b"\x89PNG"))
        self.assertFalse(result["paired"])
        self.server = self.lan._server
        self.ticket = self.server.ticket
        self.token = self.ticket
        self.assertEqual(self.server.server_address[0], "127.0.0.1")

    def info(self, action="lanStatus", **kwargs):
        return self.lan.run(dict(action=action, **kwargs))

    def request(self, method, path, body=None, **headers):
        conn = HTTPConnection(*self.server.server_address, timeout=3)
        try:
            conn.request(method, path, body, headers)
            r = conn.getresponse()
            self.assertEqual(r.getheader("Cache-Control"), "no-store")
            self.assertIn("frame-ancestors 'none'", r.getheader("Content-Security-Policy"))
            self.assertIsNone(r.getheader("Access-Control-Allow-Origin"))
            return r.status, r.read().decode()
        finally:
            conn.close()

    def post(self, data, status=200, path="/api", **replace):
        headers = {"Authorization": "Bearer " + self.token, "Content-Type": "application/json",
                   "Origin": self.server.origin, **replace}
        code, result = self.request("POST", path, json.dumps(data).encode(), **headers)
        self.assertEqual(code, status)
        return json.loads(result)

    def login(self):
        session = self.post({}, path="/claim")["session"]
        self.assertNotEqual(session, self.ticket)
        self.post({}, 401, "/claim")
        self.post({"op": "state"}, 401)
        self.token = session
        self.assertTrue(self.info()["paired"])
        self.assertFalse(self.info()["qr"])

    def test_authentication(self):
        for path in ("/", "/format.css", "/format.js", "/appearance.css", "/appearance.js", "/library.js",
                     "/roster.js", "/field.js", "/field.css", "/phone.js", "/phone.css", "/bridge.js"):
            status, body = self.request("GET", path)
            self.assertEqual(status, 200)
            self.assertNotIn(demo.PROJECT, body)
            self.assertNotIn(self.ticket, body)
            if path == "/":
                self.assertNotIn('src="model.js"', body)
                self.assertIn('href="field.css"', body)
                for script in ("roster.js", "field.js"):
                    self.assertLess(body.index(f'src="{script}"'), body.index('src="./phone.js"'))
            if path == "/phone.js":
                self.assertIn("window.deskSyncLabel", body)
            if path == "/bridge.js":
                self.assertIn("window.deskSyncLabel = '同一 Wi-Fi'", body)
                self.assertNotIn("indexedDB", body)
        for path in ("/api", "/?pair=x", "/../lan.py", "/vendor/segno/LICENSE"):
            self.assertEqual(self.request("GET", path)[0], 404)
        self.post({}, 401, "/claim", Authorization="")
        self.post({}, 403, "/claim", Origin="null")
        self.post({}, 403, "/claim", Host="untrusted.example")
        self.post({}, 403, "/claim", **{"Sec-Fetch-Site": "cross-site"})
        self.login()
        self.post({}, 400, **{"Content-Type": "text/plain"})
        for op in ("ask", "phone", "cloud", "new", "archive", "brief", "connect", "send"):
            self.post({"op": op}, 403)
        self.post({"op": "state", "project": "../other"}, 400)
        self.post({}, path="/logout")
        self.assertFalse(self.info()["running"])
        self.assertEqual(self.server.socket.fileno(), -1)

    def test_edits_and_stale_revision(self):
        self.login()
        read = {"op": "state", "project": demo.PROJECT}
        state = self.post(read)
        self.assertNotIn("suggestions", state)
        edit = {**read, "op": "record", "rev": state["rev"], "id": "demo01", "event": "初访已完成"}
        saved = self.post(edit)
        self.assertNotEqual(saved["rev"], state["rev"])
        self.assertEqual(self.post(edit, 409)["code"], "stale")
        undo = self.post({**edit, "op": "undoPhase", "rev": saved["rev"]})
        self.assertEqual(undo["rev"], harness.run(self.root, read)["rev"])

    def test_roster_marks_round_trip(self):
        self.login()
        read = {"op": "state", "project": demo.PROJECT}
        edit = {**read, "op": "write", "id": "demo01", "tab": "roster"}
        state = self.post(read)
        before = next(p for p in state["people"] if p["id"] == "demo01")
        for i, mark in enumerate(("starred", "deferred", "")):
            req = {**edit, "body": mark, "clear": not mark, "rev": state["rev"]}
            state = self.post(req) if i != 1 else harness.run(self.root, req)
            check = harness.run(self.root, read) if i != 1 else self.post(read)
            after = next(p for p in check["people"] if p["id"] == "demo01")
            self.assertEqual(after["drafts"], dict(before["drafts"], roster=mark))
            self.assertEqual(before["history"], after["history"])
            self.assertEqual(before["group"], after["group"])
            self.assertEqual(self.post(req, 409)["code"], "stale")

    def test_rotate_expire_stop(self):
        self.login()
        self.info("lanStart")
        self.assertIsNone(self.server.session)
        self.assertEqual(self.server.socket.fileno(), -1)
        self.server = self.lan._server
        self.post({"op": "state"}, 401)
        self.server.deadline = time.time() - 1
        self.lan._thread.join(2)
        self.assertEqual(self.server.socket.fileno(), -1)
        self.assertFalse(self.info()["running"])
        self.info("lanStart")
        server = self.lan._server
        self.assertFalse(self.info("lanStop")["running"])
        self.assertIsNone(server.ticket)
        self.assertEqual(server.socket.fileno(), -1)


if __name__ == "__main__":
    unittest.main()
