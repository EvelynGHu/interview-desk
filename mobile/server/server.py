"""Interview Desk's private encrypted snapshot store. Run only behind an HTTPS proxy."""
import base64
import binascii
import hashlib
import hmac
import ipaddress
import json
import os
import re
import secrets
import sqlite3
import threading
import time
import struct
import zlib
from collections import OrderedDict
from contextlib import closing
from email.utils import formatdate
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

COOKIE = "__Host-InterviewDesk"
PAIR_SECONDS = 10 * 60
DEVICE_SECONDS = 90 * 86400
MAX_BLOB = 24 * 1024 * 1024  # encoded bytes
MAX_BODY = MAX_BLOB + 4096
KEEP_REVISIONS = 4
TOKEN = re.compile(r"[A-Za-z0-9_-]{43}")
PUBLIC_FILES = {
    "index.html": "text/html; charset=utf-8",
    "phone.css": "text/css; charset=utf-8",
    "phone.js": "text/javascript; charset=utf-8",
    "bridge.js": "text/javascript; charset=utf-8",
    "model.js": "text/javascript; charset=utf-8",
    "icon.png": "image/png",
}
CSP = ("default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; "
       "connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; "
       "frame-ancestors 'none'; form-action 'none'")
BUSY = {"ok": False, "error": "请求过多，请稍后重试。", "code": "rate"}


def app_icon():
    """Small generic notebook mark. No system fonts or bundled binary assets."""
    def chunk(name, data):
        return struct.pack(">I", len(data)) + name + data + struct.pack(">I", zlib.crc32(name + data))

    def foreground(x, y):
        border = 41 <= x < 139 and 35 <= y < 145 and not (48 <= x < 132 and 42 <= y < 138)
        stripe = 62 <= x < 69 and 35 <= y < 145
        lines = 83 <= x < 118 and (64 <= y < 71 or 85 <= y < 92)
        rings = 32 <= x < 54 and (58 <= y < 65 or 88 <= y < 95 or 118 <= y < 125)
        return border or stripe or lines or rings

    paper, ink = bytes.fromhex("fffefa"), bytes.fromhex("115c50")
    pixels = b"".join(b"\x00" + b"".join(paper if foreground(x, y) else ink for x in range(180))
                      for y in range(180))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">2I5B", 180, 180, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(pixels)) + chunk(b"IEND", b""))


ICON = app_icon()


class Problem(Exception):
    def __init__(self, status=400, code="request", error="请求格式不正确。"):
        super().__init__(code)
        self.status = status
        self.reply = {"ok": False, "error": error, "code": code}


def unauthenticated():
    return Problem(401, "auth", "请重新验证或配对设备。")


def invalid_pair():
    return Problem(403, "pair", "配对码已过期或无效，请在电脑上生成新码。")


def too_large():
    return Problem(413, "size", "同步数据超过大小限制。")


def digest(value):
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def session_cookie(value):
    duration = DEVICE_SECONDS if value else 0
    expiry = formatdate(time.time() + duration if value else 0, usegmt=True)
    return (f"{COOKIE}={value}; Path=/; Max-Age={duration}; Expires={expiry}; "
            "HttpOnly; Secure; SameSite=Strict")


def session_hash(header):
    candidates = [piece.strip().partition("=")[2] for piece in header.split(";")
                  if piece.strip().partition("=")[0] == COOKIE]
    if len(candidates) == 1 and TOKEN.fullmatch(candidates[0]):
        return digest(candidates[0])
    return None


def unique_object(items):
    result = dict(items)
    if len(result) != len(items):
        raise Problem()
    return result


def checked_blob(value):
    if not isinstance(value, str) or not value or len(value) % 4:
        raise Problem()
    if len(value) > MAX_BLOB:
        raise too_large()
    try:
        decoded = base64.b64decode(value, validate=True)
    except (ValueError, binascii.Error):
        raise Problem() from None
    if base64.b64encode(decoded).decode("ascii") != value:
        raise Problem()
    return value


class Store:
    def __init__(self, folder):
        folder = Path(folder)
        owner = folder / "owner.sha"
        self.file = folder / "sync.sqlite3"
        if owner.is_symlink() or self.file.is_symlink():
            raise ValueError("存储路径必须是常规文件。")
        self.owner = owner.read_text(encoding="ascii").strip().lower()
        if not re.fullmatch(r"[0-9a-f]{64}", self.owner):
            raise ValueError("owner.sha 配置错误。")
        with closing(self.connect()) as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS pairing(
                    slot INTEGER PRIMARY KEY CHECK(slot=1),
                    hash TEXT NOT NULL, expires INTEGER NOT NULL);
                CREATE TABLE IF NOT EXISTS devices(
                    hash TEXT PRIMARY KEY, expires INTEGER NOT NULL);
                CREATE TABLE IF NOT EXISTS snapshots(
                    rev INTEGER PRIMARY KEY, blob TEXT NOT NULL);
            """)

    def connect(self):
        db = sqlite3.connect(self.file, timeout=8)
        db.execute("PRAGMA secure_delete=ON")
        return db

    def dispatch(self, body, owner, session):
        if not isinstance(body, dict) or not isinstance(body.get("op"), str):
            raise Problem()
        op = body["op"]
        if op not in ("pair", "claim", "head", "read", "write", "logout", "revoke"):
            raise Problem()
        if not owner and op != "claim" and not session:
            raise unauthenticated()
        if owner and op in ("claim", "logout") or not owner and op in ("pair", "revoke"):
            raise unauthenticated()
        fields = {"claim": {"code"}, "write": {"rev", "blob"}}.get(op, set())
        if set(body) - (fields | {"op"}):
            raise Problem()

        # Authentication and the operation share one transaction. In particular a
        # revoked session cannot commit a write that was still uploading at revoke.
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            now = int(time.time())
            db.execute("DELETE FROM devices WHERE expires<=?", (now,))
            db.execute("DELETE FROM pairing WHERE expires<=?", (now,))
            if not owner and op != "claim":
                if not db.execute("SELECT 1 FROM devices WHERE hash=?", (session,)).fetchone():
                    raise unauthenticated()

            if op == "pair":
                code = secrets.token_urlsafe(32)
                expiry = now + PAIR_SECONDS
                db.execute("INSERT OR REPLACE INTO pairing VALUES(1,?,?)", (digest(code), expiry))
                return dict(ok=True, code=code, expires=expiry), None

            if op == "claim":
                code = body.get("code")
                active = db.execute("SELECT hash FROM pairing WHERE slot=1").fetchone()
                if (not isinstance(code, str) or not TOKEN.fullmatch(code) or not active
                        or not hmac.compare_digest(digest(code), active[0])):
                    raise invalid_pair()
                db.execute("DELETE FROM pairing")
                db.execute("DELETE FROM devices WHERE hash=?", (session,))
                token = secrets.token_urlsafe(32)
                db.execute("INSERT INTO devices VALUES(?,?)", (digest(token), now + DEVICE_SECONDS))
                return dict(ok=True), session_cookie(token)

            if op == "revoke":
                db.execute("DELETE FROM pairing")
                db.execute("DELETE FROM devices")
                return dict(ok=True), None

            if op == "logout":
                db.execute("DELETE FROM devices WHERE hash=?", (session,))
                return dict(ok=True), session_cookie("")

            rev = db.execute("SELECT COALESCE(MAX(rev),0) FROM snapshots").fetchone()[0]
            if op == "head":
                count = db.execute("SELECT COUNT(*) FROM devices").fetchone()[0]
                return dict(ok=True, rev=rev, devices=count), None
            if op == "read":
                row = db.execute("SELECT blob FROM snapshots WHERE rev=?", (rev,)).fetchone()
                return dict(ok=True, rev=rev, blob=row[0] if row else ""), None

            expected = body.get("rev")
            if type(expected) is not int or expected < 0:
                raise Problem()
            if expected != rev:
                raise Problem(409, "conflict", "其他设备已有更新，请先读取最新版本。")
            blob = checked_blob(body.get("blob"))
            rev += 1
            db.execute("INSERT INTO snapshots VALUES(?,?)", (rev, blob))
            db.execute("DELETE FROM snapshots WHERE rev<=?", (rev - KEEP_REVISIONS,))
            return dict(ok=True, rev=rev), None


class Buckets:
    """Bound both the number of tracked sources and the total request rate."""
    def __init__(self):
        self.buckets = OrderedDict()
        self.lock = threading.Lock()

    def allow(self, key, burst, per_second):
        with self.lock:
            now = time.monotonic()
            tokens, then = self.buckets.pop(key, (burst, now))
            tokens = min(burst, tokens + (now - then) * per_second)
            allowed = tokens >= 1
            self.buckets[key] = (tokens - int(allowed), now)
            if len(self.buckets) > 4096:
                self.buckets.popitem(last=False)
            return allowed


class Server(ThreadingHTTPServer):
    daemon_threads = True
    request_queue_size = 32

    def __init__(self, address, *, web, data, origin):
        error = "DESK_ORIGIN 必须是 HTTPS 站点地址，可附端口，不能包含路径。"
        if not re.fullmatch(r"https://[A-Za-z0-9.-]+(?::[0-9]{1,5})?/?", origin):
            raise ValueError(error)
        parsed = urlsplit(origin)
        if (parsed.port == 0 or not parsed.hostname or len(parsed.hostname) > 253
                or any(not re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", label)
                       for label in parsed.hostname.split("."))):
            raise ValueError(error)
        self.authority = parsed.hostname
        if parsed.port not in (None, 443):
            self.authority += f":{parsed.port}"
        self.origin = "https://" + self.authority
        self.web = Path(web)
        self.store = Store(data)
        self.limits = Buckets()
        self.workers = threading.BoundedSemaphore(24)
        self.large = threading.BoundedSemaphore(1)
        super().__init__(address, Handler)

    def handle_error(self, request, client_address):
        # No traceback may echo raw headers, request targets, tokens or body data.
        pass

    def process_request(self, request, client_address):
        request.settimeout(20)
        if not self.workers.acquire(blocking=False):
            try:
                body = json.dumps(BUSY).encode()
                request.sendall(b"HTTP/1.1 503 Service Unavailable\r\n"
                                b"Content-Type: application/json\r\nCache-Control: no-store\r\n"
                                b"Connection: close\r\nContent-Length: " + str(len(body)).encode()
                                + b"\r\n\r\n" + body)
            finally:
                self.shutdown_request(request)
            return
        try:
            super().process_request(request, client_address)
        except BaseException:
            self.workers.release()
            raise

    def process_request_thread(self, request, client_address):
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.workers.release()


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *args):
        pass

    def send_error(self, code, *args, **kwargs):
        self.json_reply(code, Problem(code).reply)

    def reply(self, status, content, mime, cookie=None):
        self.close_connection = True
        self.send_response_only(status)
        self.send_header("Connection", "close")
        self.send_header("Cache-Control", "no-store, private")
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Content-Security-Policy", CSP)
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        if cookie:
            self.send_header("Set-Cookie", cookie)
        if status == 429:
            self.send_header("Retry-After", "10")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(content)

    def json_reply(self, status, result, cookie=None):
        payload = json.dumps(result, separators=(",", ":"), ensure_ascii=False).encode()
        self.reply(status, payload, "application/json; charset=utf-8", cookie)

    def single(self, key):
        values = self.headers.get_all(key, [])
        if len(values) > 1:
            raise Problem()
        return values[0] if values else ""

    def source(self):
        # Caddy owns the final X-Forwarded-For element on the private proxy hop.
        peer = ipaddress.ip_address(self.client_address[0])
        if peer.is_private:
            forwarded = self.single("X-Forwarded-For").rsplit(",", 1)[-1].strip()
            if forwarded:
                try:
                    return str(ipaddress.ip_address(forwarded))
                except ValueError:
                    pass
        return str(peer)

    def enforce_limit(self, bucket, burst, rate):
        if not self.server.limits.allow(bucket, burst, rate):
            raise Problem(429, "rate", BUSY["error"])

    def handle_one(self):
        self.close_connection = True
        try:
            if self.single("Host").lower() != self.server.authority:
                raise Problem(403, "host", "服务地址不符。")
            origin = self.single("Origin")
            if origin and origin != self.server.origin:
                raise Problem(403, "origin", "来源不符。")
            self.enforce_limit("global", 210, 40)
            address = self.source()
            self.enforce_limit(("source", address), 100, 8)
            if self.command in ("GET", "HEAD"):
                self.serve_file()
                return
            if self.command != "POST" or self.path != "/api":
                raise Problem(405, "method", "此请求方式不受支持。")
            self.api(origin, address)
        except Problem as problem:
            self.json_reply(problem.status, problem.reply)
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            self.close_connection = True
        except Exception:
            self.json_reply(503, dict(ok=False, code="server", error="服务暂不可用，请稍后重试。"))

    do_GET = do_HEAD = do_POST = do_OPTIONS = do_PUT = do_DELETE = do_PATCH = handle_one

    def serve_file(self):
        path = self.path.partition("?")[0]
        if path == "/api":
            raise Problem(405, "method", "请使用 POST。")
        name = "index.html" if path == "/" else path.removeprefix("/")
        if name not in PUBLIC_FILES or not path.startswith("/"):
            raise Problem(404, "missing", "未找到资源。")
        if name == "icon.png":
            self.reply(200, ICON, PUBLIC_FILES[name])
            return
        file = self.server.web / name
        if file.is_symlink() or not file.is_file():
            raise Problem(404, "missing", "未找到资源。")
        self.reply(200, file.read_bytes(), PUBLIC_FILES[name])

    def api(self, origin, address):
        if self.single("Transfer-Encoding") or self.single("Content-Encoding"):
            raise Problem()
        if self.single("Content-Type").split(";")[0].strip().lower() != "application/json":
            raise Problem(415, "type", "请提交 JSON。")
        raw_size = self.single("Content-Length")
        if not re.fullmatch(r"[0-9]{1,12}", raw_size):
            raise Problem(411, "length", "缺少有效内容长度。")
        size = int(raw_size)
        if size > MAX_BODY:
            raise too_large()
        auth = self.single("Authorization")
        owner = False
        session = None
        if auth:
            if ("Origin" in self.headers or not auth.startswith("Bearer ")
                    or not hmac.compare_digest(digest(auth[7:]), self.server.store.owner)):
                self.enforce_limit(("auth", address), 18, 0.3)
                raise unauthenticated()
            owner = True
        else:
            if not origin:
                raise unauthenticated()
            if self.single("Sec-Fetch-Site") not in ("", "same-origin"):
                raise Problem(403, "origin", "只允许同源请求。")
            session = session_hash(self.single("Cookie"))
            if size > 4096 and not session:
                raise unauthenticated()
        # Only one large body can be in flight, including serialized read responses.
        heavy = size > 64 * 1024
        if heavy and not self.server.large.acquire(timeout=1):
            raise Problem(429, "rate", BUSY["error"])
        try:
            raw = self.rfile.read(size)
            if len(raw) != size:
                raise Problem()
            try:
                body = json.loads(raw.decode("utf-8"), object_pairs_hook=unique_object)
            except (ValueError, RecursionError):
                raise Problem() from None
            del raw
            if isinstance(body, dict) and body.get("op") == "claim":
                self.enforce_limit(("claim", address), 16, 0.2)
            if not heavy and isinstance(body, dict) and body.get("op") == "read":
                if not self.server.large.acquire(timeout=1):
                    raise Problem(429, "rate", BUSY["error"])
                heavy = True
            result, cookie = self.server.store.dispatch(body, owner, session)
            self.json_reply(200, result, cookie)
        finally:
            if heavy:
                self.server.large.release()


def main():
    os.umask(0o077)
    if os.geteuid() == 0:
        raise SystemExit("请以非 root 账号运行采访台服务。")
    # Accept HTTP only on the loopback hop from the local TLS reverse proxy.
    folder = Path(os.environ.get("DESK_DATA", "")).expanduser()
    if not folder.is_absolute() or folder.is_symlink() or not folder.is_dir():
        raise SystemExit("请将 DESK_DATA 指向站点目录以外的独立私有目录。")
    if folder.stat().st_uid != os.getuid() or folder.stat().st_mode & 0o077:
        raise SystemExit("请将数据目录设为当前服务用户所有，权限 700。")
    origin = os.environ.get("DESK_ORIGIN")
    if not origin:
        raise SystemExit("请设置 DESK_ORIGIN。")
    port = int(os.environ.get("DESK_PORT", "8080"))
    if not 1024 <= port <= 65535:
        raise SystemExit("DESK_PORT 需要是非特权端口。")
    web = Path(__file__).resolve().parents[1] / "ui"
    if web.resolve() in (folder.resolve(), *folder.resolve().parents):
        raise SystemExit("数据目录不能放在公开资源目录下。")
    with Server(("localhost", port), web=web, data=folder, origin=origin) as server:
        server.serve_forever()


if __name__ == "__main__":
    main()
