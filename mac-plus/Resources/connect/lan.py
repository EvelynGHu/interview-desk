"""Optional, temporary phone access on one private IPv4 interface.

The QR grants access to all projects. HTTP is only suitable on a trusted LAN.
No credentials, URLs, device details or interview data are logged or persisted here.
"""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from ipaddress import IPv4Address, IPv4Interface, IPv4Network
import json
import math
import os
from pathlib import Path
import re
import secrets
import socket
from socketserver import TCPServer
import stat
import subprocess
import sys
import threading
import time

from harness import run

HERE = Path(__file__).resolve().parent
PRIVATE = tuple(map(IPv4Network, ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")))
QR_SECONDS = 5 * 60
SESSION_SECONDS = 4 * 60 * 60
MAX_BODY = 2 * 1024 * 1024
OPS = ("state", "add", "record", "write", "undoPhase", "categories", "sticky")
CSP = ("default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; "
       "connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")


def _windows_ipv4():
    # Read the local Windows IP Helper table, independent of locale and DNS.
    import ctypes
    import struct

    size = ctypes.c_ulong(0)
    read = ctypes.windll.iphlpapi.GetIpAddrTable
    if read(None, ctypes.byref(size), False) != 122:  # ERROR_INSUFFICIENT_BUFFER
        return
    data = ctypes.create_string_buffer(size.value)
    if read(data, ctypes.byref(size), False) != 0:
        return
    row = struct.Struct("=4sI4sIIHH")  # MIB_IPADDRROW, IPv4 bytes in network order
    for index in range(struct.unpack_from("=I", data)[0]):
        ip, _, mask, *_ = row.unpack_from(data, 4 + index * row.size)
        yield socket.inet_ntoa(ip), socket.inet_ntoa(mask)


def _interfaces():
    if os.name == "nt":
        yield from _windows_ipv4()
    elif sys.platform == "darwin":
        # USB Ethernet and Wi-Fi are both en* devices. Skip tunnels and bridges.
        listing = subprocess.check_output(["/sbin/ifconfig", "-a"], timeout=4,
                                          stderr=subprocess.DEVNULL, text=True, errors="replace")
        ethernet = False
        for line in listing.splitlines():
            if line and not line[0].isspace():
                ethernet = bool(re.match(r"en\d+:.*<UP[,>]", line))
            match = re.match(r"\s+inet ([0-9.]+) netmask (0x[0-9a-fA-F]+)", line)
            if ethernet and match:
                yield match[1], str(IPv4Address(int(match[2], 16)))
    else:
        # Linux desktop launcher. Use the kernel's interface list, not a remote IP service.
        import fcntl
        import struct
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
            for _, name in socket.if_nameindex():
                key = struct.pack("256s", name.encode()[:15])
                try:
                    addr = fcntl.ioctl(sock.fileno(), 0x8915, key)  # SIOCGIFADDR
                    mask = fcntl.ioctl(sock.fileno(), 0x891b, key)  # SIOCGIFNETMASK
                    yield socket.inet_ntoa(addr[20:24]), socket.inet_ntoa(mask[20:24])
                except OSError:
                    continue


def _networks():
    result = {}
    try:
        for addr, mask in _interfaces():
            try:
                iface = IPv4Interface((addr, mask))
            except ValueError:
                continue
            if iface.network.prefixlen < 32 and any(iface.network.subnet_of(n) for n in PRIVATE):
                result[str(iface.ip)] = iface.network
    except (OSError, subprocess.SubprocessError):
        pass
    return result


def _assets(ui):
    page = (ui / "index.html").read_text(encoding="utf-8")
    page = re.sub(r"<!-- remote only -->.*?<!-- /remote only -->", "", page, flags=re.S)
    page = page.replace('<script src="model.js" defer></script>', '')
    return {"/": ("text/html", page.encode()),
            "/appearance.js": ("text/javascript", (ui / "appearance.js").read_bytes()),
            "/appearance.css": ("text/css", (ui / "appearance.css").read_bytes()),
            "/format.js": ("text/javascript", (ui / "format.js").read_bytes()),
            "/format.css": ("text/css", (ui / "format.css").read_bytes()),
            "/library.js": ("text/javascript", (ui / "library.js").read_bytes()),
            "/roster.js": ("text/javascript", (ui / "roster.js").read_bytes()),
            "/field.js": ("text/javascript", (ui / "field.js").read_bytes()),
            "/field.css": ("text/css", (ui / "field.css").read_bytes()),
            "/phone.css": ("text/css", (ui / "phone.css").read_bytes()),
            "/bridge.js": ("text/javascript", (HERE / "lan-bridge.js").read_bytes()),
            "/phone.js": ("text/javascript", (ui / "phone.js").read_bytes())}


class _Phone(ThreadingHTTPServer):
    allow_reuse_address = False
    timeout = 0.25

    def __init__(self, root, ui, address, network):
        self.root, self.network = root, network
        self.assets = _assets(ui)
        self.lock = threading.Lock()
        self.slots = threading.BoundedSemaphore(12)
        self.ticket = secrets.token_urlsafe(32)
        self.session = self.client = None
        self.deadline = time.time() + QR_SECONDS
        super().__init__((address, 0), _Handler)
        self.host = f"{address}:{self.server_port}"
        self.origin = "http://" + self.host

    def server_bind(self):
        TCPServer.server_bind(self)  # Skip reverse DNS.
        self.server_name, self.server_port = self.server_address

    def handle_error(self, request, client_address):
        pass

    def verify_request(self, request, client_address):
        return IPv4Address(client_address[0]) in self.network and self.slots.acquire(False)

    def process_request_thread(self, *args):
        try:
            super().process_request_thread(*args)
        finally:
            self.slots.release()

    def serve(self):
        with self:
            while time.time() < self.deadline:
                self.handle_request()

    def revoke(self):
        self.deadline = 0
        self.session = self.ticket = self.client = None
        self.qr = ""

    def dispatch(self, path, host, auth, data):
        with self.lock:
            opening = path == "/claim"
            expected = self.ticket if opening else self.session
            if (not expected or time.time() >= self.deadline or (not opening and host != self.client)
                    or not auth.isascii() or not secrets.compare_digest(auth, "Bearer " + expected)):
                return 401, dict(ok=False, error="本次连接已失效，请在电脑上重新生成二维码。")
            if opening:
                self.client, self.session = host, secrets.token_urlsafe(32)
                self.ticket, self.qr = None, ""
                self.deadline = time.time() + SESSION_SECONDS
                return 200, dict(ok=True, session=self.session)
            if path == "/logout":
                self.revoke()
                return 200, dict(ok=True)
            if data.get("op") not in OPS:
                return 403, dict(ok=False, error="手机端不支持此操作。")
            if os.name == "nt" and self.root.is_dir():
                for entry in self.root.iterdir():
                    attrs = entry.lstat().st_file_attributes
                    if attrs & stat.FILE_ATTRIBUTE_REPARSE_POINT and attrs & stat.FILE_ATTRIBUTE_DIRECTORY:
                        raise ValueError("请移走采访工作目录中的文件夹链接。")
            result = run(self.root, data)
            result.pop("suggestions", None)
            for person in result.get("people", []):
                person.pop("thread", None)
            return 200, result


class _Handler(BaseHTTPRequestHandler):
    timeout = 8

    def log_message(self, *args):
        pass

    def respond(self, code, mime, body):
        self.close_connection = True
        self.send_response_only(code)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Security-Policy", CSP)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Connection", "close")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def reply(self, status, body):
        self.respond(status, "application/json", json.dumps(body, ensure_ascii=False).encode())

    def send_error(self, code, *args):
        self.reply(code, dict(ok=False, error="请求格式或来源无效。"))

    def header(self, name):
        values = self.headers.get_all(name) or []
        return values[0] if len(values) == 1 else ""

    def valid(self, post):
        if self.header("Host") != self.server.host:
            return False
        if (post or "Origin" in self.headers) and self.header("Origin") != self.server.origin:
            return False
        sites = ("same-origin",) if post else ("same-origin", "none")
        return "Sec-Fetch-Site" not in self.headers or self.header("Sec-Fetch-Site") in sites

    def do_GET(self):
        if not self.valid(False):
            return self.send_error(403)
        if self.path not in self.server.assets:
            return self.send_error(404)
        self.respond(200, *self.server.assets[self.path])

    def do_POST(self):
        if not self.valid(True) or self.path not in ("/claim", "/api", "/logout"):
            return self.send_error(403)
        length = self.header("Content-Length")
        if (self.header("Content-Type") != "application/json" or "Transfer-Encoding" in self.headers
                or "Content-Encoding" in self.headers or not re.fullmatch("[0-9]{1,8}", length)
                or not 0 < int(length) <= MAX_BODY):
            return self.send_error(400)
        try:
            raw = self.rfile.read(int(length))
            data = json.loads(raw.decode("utf-8"))
            if len(raw) != int(length) or not isinstance(data, dict):
                return self.send_error(400)
            response = self.server.dispatch(self.path, self.client_address[0], self.header("Authorization"), data)
        except (UnicodeError, json.JSONDecodeError, TypeError, KeyError, AttributeError, IndexError, RecursionError):
            return self.send_error(400)
        except ValueError as exc:
            code = "stale" if str(exc).startswith("已有更新。") else "invalid"
            return self.reply(409 if code == "stale" else 400, dict(ok=False, code=code, error=str(exc)))
        except OSError:
            return self.reply(500, dict(ok=False, error="无法读写电脑上的采访资料，请检查工作目录。"))
        self.reply(*response)


class LAN:
    def __init__(self, root: Path, ui: Path):
        self.root, self.ui = root, ui
        self._server = self._thread = None
        self._lock = threading.RLock()

    def close(self):
        with self._lock:
            if self._server:
                with self._server.lock:
                    self._server.revoke()
                self._thread.join()
                self._server = self._thread = None

    def run(self, req):
        with self._lock:
            action = req.get("action")
            if action not in ("lanStart", "lanStatus", "lanStop"):
                raise ValueError("未知的局域网操作。")
            if action == "lanStop":
                self.close()
            networks = _networks()
            if action == "lanStart":
                address = req.get("address") or next(iter(networks), "")
                if not isinstance(address, str) or address not in networks:
                    raise ValueError("没有可用的局域网地址。请连接私人 Wi-Fi，再刷新地址。")
                from vendor import segno
                try:
                    server = _Phone(self.root, self.ui, address, networks[address])
                except OSError:
                    raise ValueError("无法启动局域网访问。请检查网络及本机的局域网权限。") from None
                try:
                    link = server.origin + "/#pair=" + server.ticket
                    server.qr = segno.make_qr(link, error="m").png_data_uri(scale=7)
                    self.close()
                    thread = threading.Thread(target=server.serve, daemon=True)
                    thread.start()
                except Exception:
                    server.server_close()
                    raise
                self._server, self._thread = server, thread
            server = self._server
            if server:
                with server.lock:
                    seconds = math.ceil(server.deadline - time.time())
                    if seconds > 0 and self._thread.is_alive():
                        return dict(ok=True, addresses=list(networks), running=True, paired=bool(server.session),
                                    address=server.server_name, qr=server.qr, seconds=seconds)
                self.close()
            return dict(ok=True, addresses=list(networks), running=False, paired=False, address="", qr="", seconds=0)
