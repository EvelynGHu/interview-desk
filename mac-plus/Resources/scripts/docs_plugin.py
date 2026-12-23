"""Short-lived Codex app-server transport for the connected Google Docs tools.

No model turn, browser, exported credentials, remote client, or retry loop.
The native caller owns all document selection and explicit write consent.
"""
from contextlib import suppress
import json
import os
from pathlib import Path
import select
import signal
import subprocess
import tempfile
import time

_ALLOWED = frozenset({"get_document", "get_document_comments", "batch_update_document", "create_file"})
_TOOLS = frozenset("google_drive." + key for key in _ALLOWED)
_RPC = frozenset({"initialize", "thread/start", "mcpServerStatus/list", "mcpServer/tool/call"})
_SERVER = "codex_apps"
_CONNECT = "无法连接 Google Drive 插件，请检查本机 Codex 登录、插件授权和网络。"
_MISSING = "当前 Codex 没有完整的 Google 文档工具，请连接 Google Drive 并检查客户端版本。"
_PROTOCOL = "Google Drive 插件未返回可核对的结果，请检查连接并重新读取。"
_APPROVAL = "插件发起了额外请求，采访台已停止。请在 Codex 中确认 Google Drive 的授权。"
_TIMEOUT = "Google Drive 响应超时，请确认连接。"
_UNKNOWN = "若已提交写入，请先在云端核实结果，勿重复提交。"
_MAX_REQUEST = 12 * 1024 * 1024
_MAX_RESPONSE = 48 * 1024 * 1024
_RPC_SECONDS = 32
_SESSION_SECONDS = 105


class _Failure(ValueError):
    """Only fixed messages from this module may leave the transport."""


def _error(value):
    # Never echo backend, document or account text to the UI.
    brief = str(value)[:1500].lower()
    if any(x in brief for x in ("revision", "failed_precondition", "writecontrol", "conflict", "版本冲突")):
        return "Google 文档版本已变化，请保留本地修改，重新读取后再合并。"
    if any(x in brief for x in ("unauthorized", "reauth", "authentication", "oauth", "401", "invalid_grant")):
        return _CONNECT
    if any(x in brief for x in ("permission", "forbidden", "not found", "403", "404")):
        return "请核对 Google 文档地址、已连接账号和文档访问权限。"
    if any(x in brief for x in ("timeout", "timed out", "deadline")):
        return _TIMEOUT
    if any(x in brief for x in ("quota", "rate limit", "429")):
        return "Google Drive 请求过于频繁，请稍后再试。"
    return _PROTOCOL


class DriveSession:
    def __init__(self, executable):
        self._exe = Path(executable)
        self._proc = self._tmp = self._thread = None
        self._seq = 0
        self._checked = False
        self._buf = bytearray()

    def __enter__(self):
        if self._seq or self._proc or not self._exe.is_absolute():
            raise ValueError("请用本机已安装的 Codex 建立新连接。")
        try:
            self._tmp = tempfile.TemporaryDirectory(prefix="desk-drive-", ignore_cleanup_errors=True)
            folder = self._tmp.name
            # No user-provided flags, inherited API keys, prompts, loggers or CLI hooks.
            env = dict(HOME=str(Path.home()), PATH="/usr/bin:/bin:/usr/sbin:/sbin:/usr/local/bin:/opt/homebrew/bin",
                       TMPDIR=folder, LANG="en_US.UTF-8", RUST_LOG="off", OTEL_SDK_DISABLED="true")
            args = [str(self._exe), "app-server", "--stdio", "--log-dir", folder,
                    "--disable", "hooks", "-c", "analytics.enabled=false",
                    "-c", "otel.log_user_prompt=false", "-c", 'otel.exporter="none"',
                    "-c", 'otel.trace_exporter="none"', "-c", "mcp_servers={}"]
            self._stop = time.monotonic() + _SESSION_SECONDS
            self._proc = subprocess.Popen(args, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                          stderr=subprocess.DEVNULL, env=env, cwd=folder,
                                          bufsize=0, start_new_session=True)
            os.set_blocking(self._proc.stdin.fileno(), False)
            os.set_blocking(self._proc.stdout.fileno(), False)
            self._rpc("initialize", {"clientInfo": {"name": "interview_desk", "version": "1.0.0"}})
            self._write({"method": "initialized", "params": {}}, self._stop)
            started = self._rpc("thread/start", dict(ephemeral=True, cwd=folder, sandbox="read-only",
                                                     approvalPolicy="on-request"))
            thread = started.get("thread")
            self._thread = thread.get("id") if isinstance(thread, dict) else None
            if not isinstance(self._thread, str) or not self._thread:
                raise _Failure(_CONNECT)
            return self
        except BaseException as exc:
            self.close()
            if isinstance(exc, _Failure) or not isinstance(exc, Exception):
                raise
            raise ValueError(_CONNECT) from None

    def close(self):
        proc, self._proc = self._proc, None
        self._thread = None
        self._checked = False
        self._buf.clear()
        if proc:
            with suppress(OSError):
                proc.stdin.close()
            for sig in (None, signal.SIGTERM, signal.SIGKILL):
                if sig is not None and proc.poll() is None:
                    with suppress(OSError):
                        os.killpg(proc.pid, sig)
                try:
                    proc.wait(timeout=1)
                    break
                except subprocess.TimeoutExpired:
                    pass
            with suppress(OSError):
                proc.stdout.close()
        if self._tmp:
            with suppress(OSError):
                self._tmp.cleanup()
            self._tmp = None

    def __exit__(self, *unused):
        self.close()

    @staticmethod
    def _remaining(end):
        left = end - time.monotonic()
        if left <= 0:
            raise _Failure(_TIMEOUT)
        return left

    def _write(self, message, end):
        buf = memoryview(json.dumps(message, ensure_ascii=False, allow_nan=False,
                                    separators=(",", ":")).encode() + b"\n")
        if len(buf) > _MAX_REQUEST:
            raise _Failure("本次改动过大，请分段保存。")
        fd = self._proc.stdin.fileno()
        while buf:
            if not select.select([], [fd], [], self._remaining(end))[1]:
                raise _Failure(_TIMEOUT)
            try:
                count = os.write(fd, buf)
            except BlockingIOError:
                continue
            if not count:
                raise _Failure(_CONNECT)
            buf = buf[count:]

    def _read(self, end):
        fd = self._proc.stdout.fileno()
        scan = 0
        while True:
            left = self._remaining(end)
            newline = self._buf.find(b"\n", scan)
            if newline > _MAX_RESPONSE or (newline < 0 and len(self._buf) > _MAX_RESPONSE):
                raise _Failure("文档内容过大，请缩小读取范围。")
            if newline >= 0:
                row = self._buf[:newline]
                del self._buf[:newline + 1]
                return json.loads(row)
            scan = len(self._buf)
            if not select.select([fd], [], [], left)[0]:
                raise _Failure(_TIMEOUT)
            try:
                part = os.read(fd, 65536)
            except BlockingIOError:
                continue
            if not part:
                raise _Failure(_CONNECT)
            self._buf.extend(part)

    def _rpc(self, method, params):
        if self._proc is None or method not in _RPC:
            raise _Failure(_CONNECT)
        if method == "mcpServer/tool/call" and (
            params.get("server") != _SERVER or params.get("tool") not in _TOOLS or
            not self._thread or params.get("threadId") != self._thread
        ):
            raise _Failure("不允许调用其他工具。")
        self._seq += 1
        end = min(self._stop, time.monotonic() + _RPC_SECONDS)
        try:
            self._write(dict(id=self._seq, method=method, params=params), end)
            while True:
                row = self._read(end)
                if not isinstance(row, dict):
                    raise _Failure(_PROTOCOL)
                if "method" in row:
                    # A server request, including any approval, aborts the session.
                    # Stateless notifications do not carry a response ID.
                    if "id" in row:
                        raise _Failure(_APPROVAL)
                    continue
                if type(row.get("id")) is not int or row["id"] != self._seq:
                    raise _Failure(_PROTOCOL)
                if "error" in row:
                    raise _Failure(_error(row["error"]))
                if not isinstance(row.get("result"), dict):
                    raise _Failure(_PROTOCOL)
                return row["result"]
        except _Failure:
            self.close()
            raise
        except (OSError, ValueError, TypeError, RecursionError, OverflowError):
            self.close()
            raise _Failure(_PROTOCOL) from None

    def check(self):
        if self._checked:
            return
        info = self._rpc("mcpServerStatus/list", dict(serverName=_SERVER,
                         threadId=self._thread, detail="toolsAndAuthOnly"))
        rows = info.get("data")
        if not isinstance(rows, list) or len(rows) != 1 or not isinstance(rows[0], dict):
            raise _Failure(_MISSING)
        tools = rows[0].get("tools")
        if rows[0].get("name") != _SERVER or not isinstance(tools, dict) or not _TOOLS.issubset(tools):
            raise _Failure(_MISSING)
        self._checked = True

    def call(self, name, args):
        if not isinstance(name, str) or name not in _ALLOWED or not isinstance(args, dict):
            raise ValueError("仅支持指定的 Google 文档操作。")
        if name == "create_file" and args.get("mime_type") != "application/vnd.google-apps.document":
            raise ValueError("仅能创建 Google 文档。")
        if name == "batch_update_document" and "image_uris" in args:
            raise ValueError("不支持上传本机图片。")
        self.check()
        try:
            out = self._rpc("mcpServer/tool/call", dict(threadId=self._thread, server=_SERVER,
                            tool="google_drive." + name, arguments=args))
            if out.get("isError") is not False and out.get("isError") is not None:
                raise _Failure(_error(out.get("content")))
            result = out.get("structuredContent")
            if not isinstance(result, dict):
                raise _Failure(_PROTOCOL)
            return result
        except _Failure as exc:
            if name in ("batch_update_document", "create_file"):
                raise ValueError(str(exc) + _UNKNOWN) from None
            raise
