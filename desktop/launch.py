#!/usr/bin/env python3
"""Run the local interview desk in a desktop browser. No third-party packages."""
import argparse
import base64
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
import secrets
from socketserver import TCPServer
import stat
import subprocess
import sys
import tempfile
import threading
import webbrowser

if sys.version_info < (3, 10):
    sys.exit("采访台需要 Python 3.10 或更新版本。")

HERE = Path(__file__).resolve().parent
REPO = HERE.parent
sys.path.insert(0, str(REPO / "skills/interview-desk/scripts"))
sys.path[:0] = [str(HERE), str(REPO / "connect"), str(REPO / "mobile/mac")]
from harness import run
from service import Service
from ai import Assistant

OPERATIONS = ("state", "plan", "new", "add", "brief", "write", "record", "archive", "undoPhase", "categories", "sticky")
RESEARCH_OPS = ("applyResearch", "researchHistory", "saveResearchHistory")
MAX_RESEARCH = 8 * 1024 * 1024
MAX_BODY = 2 * 1024 * 1024
MAX_SYNC = 48 * 1024 * 1024
MAX_IMAGE = 1_200_000
CSP = ("default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
       "img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; "
       "frame-ancestors 'none'; frame-src 'none'; form-action 'none'")


def app_support():
    home = Path.home()
    if os.name == "nt":
        base = Path(os.environ.get("LOCALAPPDATA") or home / "AppData/Local")
    elif sys.platform == "darwin":
        base = home / "Library/Application Support"
    else:
        base = home / ".local/share"
    return base / "InterviewDeskCommunity"


def data_root():
    custom = os.environ.get("INTERVIEW_DESK_ROOT")
    path = Path(custom) if custom is not None else app_support() / "采访工作"
    if not path.is_absolute() or str(path).startswith(("//", "\\\\")):
        raise ValueError("INTERVIEW_DESK_ROOT 需要本机文件夹的绝对路径。")
    if path.exists() and not path.is_dir():
        raise ValueError("资料路径已被同名文件占用，请指定其他文件夹。")
    return path.resolve()


def checked_appearance(value):
    if (not isinstance(value, dict) or set(value) != {"theme", "font", "shade", "blur", "image"}
            or value["theme"] not in ("pine", "ocean", "sand", "plum")
            or value["font"] not in ("default", "serif", "sans")
            or type(value["shade"]) is not int or not 55 <= value["shade"] <= 94
            or type(value["blur"]) is not int or not 0 <= value["blur"] <= 12):
        raise ValueError("请检查外观设置。")
    image = value["image"]
    if image != "":
        prefix = "data:image/jpeg;base64,"
        try:
            if not isinstance(image, str) or len(image) > MAX_IMAGE or not image.startswith(prefix):
                raise ValueError()
            raw = base64.b64decode(image[len(prefix):], validate=True)
            if not raw.startswith(b"\xff\xd8\xff") or not raw.endswith(b"\xff\xd9"):
                raise ValueError()
        except ValueError:
            raise ValueError("请重新选择一张有效的背景图。") from None
    return value


def checked_layout(value):
    if (not isinstance(value, dict) or set(value) != {"floating", "folded", "x", "y"}
            or not all(type(value[k]) is bool for k in ("floating", "folded"))
            or not all(type(value[k]) is int and 0 <= value[k] <= 100000 for k in ("x", "y"))):
        raise ValueError("请检查便利贴位置。")
    return value


def appearance(root, request):
    # The browser origin changes on every launch. Keep one local preference file
    # outside the project tree, even when INTERVIEW_DESK_ROOT points to a drive.
    folder = app_support() / "Browser"
    layout = request.get("op") == "stickyLayout"
    check = checked_layout if layout else checked_appearance
    path = folder / ("sticky-layout.json" if layout else "appearance.json")
    if (not folder.is_absolute() or str(folder).startswith(("//", "\\\\"))
            or folder.parent.is_symlink() or folder.is_symlink() or path.is_symlink()
            or folder.resolve().is_relative_to(root.resolve())
            or (path.exists() and not path.is_file())):
        raise ValueError("请检查本机外观设置目录。")
    action = request.get("action")
    if action == "load":
        value = None
        if path.exists():
            if path.stat().st_size > MAX_BODY:
                raise ValueError("外观设置文件过大，请恢复默认外观。")
            value = check(json.loads(path.read_text(encoding="utf-8")))
        return {"ok": True, "value": value}
    if action == "reset":
        path.unlink(missing_ok=True)
    elif action == "save":
        value = check(request.get("value"))
        folder.mkdir(mode=0o700, parents=True, exist_ok=True)
        temp = tempfile.NamedTemporaryFile(dir=folder, delete=False, mode="w", encoding="utf-8")
        try:
            with temp:
                json.dump(value, temp)
            os.replace(temp.name, path)
        finally:
            Path(temp.name).unlink(missing_ok=True)
    else:
        raise ValueError("请重新选择外观操作。")
    return {"ok": True}


def assets():
    web = REPO / "app/web"
    page = (web / "index.html").read_bytes()
    page = page.replace(b"connect-src 'none'", b"connect-src 'self'")
    page = page.replace(b'<script src="app.js"', b'<script src="bridge.js" defer></script>\n  <script src="app.js"')
    app = (web / "app.js").read_bytes().replace(b"window.webkit.messageHandlers.desk", b"window.interviewDesktop")
    css = (web / "style.css").read_bytes()
    return {
        "/": ("text/html", page),
        **{"/" + name: ("text/css" if name.endswith(".css") else "text/javascript", (web / name).read_bytes())
           for name in ("sticky.js", "sticky.css", "research.js", "conversation.js", "conversation.css", "connect.js", "connect.css", "envelope.js")},
        "/style.css": ("text/css", css),
        "/bridge.js": ("text/javascript", (HERE / "bridge.js").read_bytes()),
        "/format.js": ("text/javascript", (REPO / "mobile/ui/format.js").read_bytes()),
        "/format.css": ("text/css", (REPO / "mobile/ui/format.css").read_bytes()),
        "/library.js": ("text/javascript", (REPO / "mobile/ui/library.js").read_bytes()),
        "/roster.js": ("text/javascript", (REPO / "mobile/ui/roster.js").read_bytes()),
        "/appearance.js": ("text/javascript", (REPO / "mobile/ui/appearance.js").read_bytes()),
        "/appearance.css": ("text/css", (REPO / "mobile/ui/appearance.css").read_bytes()),
        "/app.js": ("text/javascript", app),
        "/deskplus.js": ("text/javascript", (web / "deskplus.js").read_bytes()),
    }


def check_windows(root, project):
    # Reject aliases that Win32 normalizes to other files, and directory junctions.
    reserved = getattr(os.path, "isreserved", None)
    if project and (project.endswith((".", " ")) or re.search(r'[<>:"/\\|?*]', project)
                    or (reserved(project) if reserved else Path(project).is_reserved())):
        raise ValueError("请换一个不含 Windows 保留名称或特殊符号的选题短名。")
    if root.is_dir():
        for entry in root.iterdir():
            attrs = entry.lstat().st_file_attributes
            if attrs & stat.FILE_ATTRIBUTE_REPARSE_POINT and attrs & stat.FILE_ATTRIBUTE_DIRECTORY:
                raise ValueError("请将工作目录中的目录链接移走，使用本机普通文件夹。")


class DeskServer(ThreadingHTTPServer):
    allow_reuse_address = False
    daemon_threads = False
    request_queue_size = 16

    def __init__(self, root):
        self.root = root
        self.assets = assets()
        self.ticket = secrets.token_urlsafe(32)
        self.session = secrets.token_urlsafe(32)
        self.lock = threading.Lock()
        self.service = Service(root, REPO / "mobile/ui")
        self.assistant = Assistant()
        super().__init__(("127.0.0.1", 0), Handler)
        self.host = "127.0.0.1:" + str(self.server_port)
        self.origin = "http://" + self.host

    def server_close(self):
        self.assistant.cancel()
        super().server_close()
        self.service.close()

    def server_bind(self):
        # HTTPServer normally performs a reverse DNS lookup. We have a literal loopback address.
        TCPServer.server_bind(self)
        self.server_name, self.server_port = self.server_address[:2]

    def handle_error(self, request, client_address):
        # Do not log paths, credentials, user text or a client disconnect traceback.
        pass


class Handler(BaseHTTPRequestHandler):
    timeout = 8

    def log_message(self, *args):
        pass

    def send_error(self, code, *args):
        self.error(code, "请求格式不正确。")

    def respond(self, code, mime, body):
        self.close_connection = True
        self.send_response_only(code)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Security-Policy", CSP)
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Connection", "close")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def reply(self, code, obj):
        self.respond(code, "application/json", json.dumps(obj, ensure_ascii=False).encode("utf-8"))

    def error(self, code, message):
        self.reply(code, {"ok": False, "error": message})

    def header(self, key):
        values = self.headers.get_all(key) or []
        return values[0] if len(values) == 1 else None

    def local(self, api):
        if self.header("Host") != self.server.host:
            return False
        if api or "Origin" in self.headers:
            if self.header("Origin") != self.server.origin:
                return False
        if "Sec-Fetch-Site" in self.headers:
            valid = ("same-origin",) if api else ("none", "same-origin")
            if self.header("Sec-Fetch-Site") not in valid:
                return False
        return True

    def do_GET(self):
        if not self.local(False):
            return self.error(403, "仅可通过本机启动器访问。")
        asset = self.server.assets.get(self.path)
        if not asset:
            return self.error(404, "没有此页面。")
        self.respond(200, *asset)

    def do_POST(self):
        if not self.local(True) or self.path not in ("/session", "/api", "/connect", "/research"):
            return self.error(403, "请求来源不正确。")
        kind = self.header("Content-Type") or ""
        size = self.header("Content-Length") or ""
        if (not re.fullmatch(r"application/json(?:;\s*charset=utf-8)?", kind, re.I)
                or "Transfer-Encoding" in self.headers or "Content-Encoding" in self.headers
                or not re.fullmatch(r"[0-9]{1,8}", size) or not 0 < int(size) <= (MAX_SYNC if self.path == "/connect" else MAX_RESEARCH if self.path == "/research" else MAX_BODY)):
            return self.error(400, "请检查请求格式和文字长度。")
        auth = self.header("Authorization") or ""
        opening = self.path == "/session"
        with self.server.lock:
            expected = self.server.ticket if opening else self.server.session
            if not expected or not auth.isascii() or not secrets.compare_digest(auth, "Bearer " + expected):
                return self.error(401, "本次访问已失效，请重新启动采访台。")
            if opening:
                self.server.ticket = None
        raw = self.rfile.read(int(size))
        try:
            if len(raw) != int(size):
                raise ValueError()
            payload = json.loads(raw.decode("utf-8"))
            if not isinstance(payload, dict):
                raise ValueError()
        except (ValueError, RecursionError):
            return self.error(400, "请求格式不正确。")
        if opening:
            return self.reply(200, {"ok": True, "session": self.server.session})
        try:
            op = payload.get("op")
            if self.path == "/research" and op not in RESEARCH_OPS and not (op == "ask" and payload.get("deep") is True):
                return self.error(403, "请从受访者页面开始研究。")
            if self.path == "/connect":
                if op != "connect":
                    return self.error(403, "请检查连接方式。")
                if payload.get("action") == "chooseFolder":
                    try:
                        selected = subprocess.run(
                            [sys.executable, "-I", "-B", "-S", "-X", "utf8", str(HERE / "pick_folder.py")],
                            stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                            timeout=120, check=True,
                        ).stdout.decode("utf-8").rstrip("\r\n")
                    except (OSError, subprocess.SubprocessError):
                        raise ValueError("选取窗口不可用，请复制网盘文件夹的完整路径并粘贴到输入框。") from None
                    return self.reply(200, {"ok": True, "folder": selected})
                return self.reply(200, self.server.service.run(payload))
            if op in ("appearance", "stickyLayout"):
                with self.server.lock:
                    result = appearance(self.server.root, payload)
                return self.reply(200, result)
            if op == "ask" and payload.get("prompt"):
                return self.reply(200, self.server.assistant.ask(payload))
            if op == "cancelAsk":
                return self.reply(200, self.server.assistant.cancel())
            if op not in OPERATIONS and op not in RESEARCH_OPS:
                return self.error(403, "未开放此操作。")
            project = payload.get("project", "")
            if not isinstance(project, str):
                raise ValueError("请检查选题短名。")
            if os.name == "nt":
                check_windows(self.server.root, project)
            with self.server.lock:
                result = run(self.server.root, payload)
            self.reply(200, result)
        except (UnicodeError, json.JSONDecodeError, TypeError, KeyError, AttributeError, IndexError, RecursionError):
            self.error(400, "请检查选题文件和文字格式。")
        except ValueError as exc:
            self.error(400, str(exc))
        except OSError:
            self.error(500, "无法读写本机资料。请检查文件夹权限、可用空间及其他正在编辑的窗口。")


def main():
    parser = argparse.ArgumentParser(description="在本机浏览器打开采访台")
    parser.add_argument("--manual", action="store_true", help="在终端显示一次性启动码，手动打开浏览器")
    args = parser.parse_args()
    os.umask(0o077)
    with DeskServer(data_root()) as server:
        print("采访台正在本机运行。请保留此窗口，保存后按 Ctrl+C 退出。", flush=True)
        # A URL fragment never reaches the HTTP request line. The page removes it
        # immediately and exchanges it once for a separate browser session.
        opened = False
        if not args.manual:
            try:
                opened = webbrowser.open(server.origin + "/#" + server.ticket, new=2)
            except (OSError, webbrowser.Error):
                pass
        if not opened:
            if not sys.stdout.isatty():
                raise ValueError("请在交互式终端中使用 --manual 打开采访台。")
            print("在本机浏览器打开", server.origin + "/")
            print("一次性启动码（请勿分享）", server.ticket)
        try:
            server.serve_forever(poll_interval=0.25)
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    try:
        main()
    except ValueError as exc:
        sys.exit(str(exc))
    except OSError:
        sys.exit("启动失败。请先完整解压程序，再检查本机访问和文件夹权限。")
