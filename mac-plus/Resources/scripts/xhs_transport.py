#!/usr/bin/env python3
"""One local caller, one Chrome native port. No files contain messages or tokens."""
import contextlib
import ctypes
import fcntl
import hashlib
import json
import math
import os
from pathlib import Path
import secrets
import select
import socket
import stat
import struct
import sys
import time

EXTENSION_ID = "nelapkofoniocmllkjocaagffbnnienj"
ORIGIN = "chrome-extension://" + EXTENSION_ID + "/"
_LIMIT = 1024 * 1024
_HEADER = struct.Struct("<I")
_OFFLINE = "小红书助手未连接。请在 Chrome 中打开已启用助手的小红书页面。"
_BROKEN = "小红书助手连接中断或超时。操作结果未确认，请核对原会话，勿重复发送。"
_BUSY = "小红书助手正在处理另一项操作。请稍后再试。"
_PROTOCOL = "小红书助手返回的数据格式不正确，请核对助手版本。"


class TransportError(Exception):
    """Safe to show to the reporter. Never include payloads or system exceptions."""


def _require(ok):
    if not ok:
        raise TransportError(_PROTOCOL)


def _endpoint():
    root = Path.home() / "Library" / "Application Support" / "InterviewDeskPlus"
    name = "xhs.sock"
    # On macOS sun_path has room for 103 bytes plus NUL. A long home may
    # require a separate short, owner-only runtime directory.
    if len(os.fsencode(root / name)) > 103:
        suffix = hashlib.sha256(os.fsencode(root)).hexdigest()[:24]
        root = Path("/private/tmp" if sys.platform == "darwin" else "/tmp") / (
            "InterviewDesk-%d-%s" % (os.geteuid(), suffix))
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    info = root.lstat()
    _require(stat.S_ISDIR(info.st_mode) and info.st_uid == os.geteuid()
             and not (info.st_mode & 0o077))
    return root / name


@contextlib.contextmanager
def _lock(path):
    # Keep the empty lock file so concurrent callers always lock the same inode.
    fd = os.open(path, os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    try:
        info = os.fstat(fd)
        _require(stat.S_ISREG(info.st_mode) and info.st_uid == os.geteuid()
                 and info.st_nlink == 1 and not (info.st_mode & 0o077))
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise TransportError(_BUSY) from None
        yield
    finally:
        os.close(fd)


def _our_peer(sock):
    if hasattr(socket, "SO_PEERCRED") and sys.platform.startswith("linux"):
        data = sock.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, 12)
        return struct.unpack("3i", data)[1] == os.geteuid()
    uid, gid = ctypes.c_uint(), ctypes.c_uint()
    status = ctypes.CDLL(None).getpeereid(sock.fileno(), ctypes.byref(uid), ctypes.byref(gid))
    return status == 0 and uid.value == os.geteuid()


def _clock():
    # The macOS system Python 3.9 measures time.monotonic() relative to the
    # process. A deadline shared with the app's Python 3.10 must be absolute.
    return time.clock_gettime(time.CLOCK_MONOTONIC)


def _remaining(end):
    left = end - _clock()
    if not math.isfinite(left) or left <= 0:
        raise TransportError(_BROKEN)
    return left


def _send(fd, message, end):
    raw = json.dumps(message, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode()
    _require(0 < len(raw) <= _LIMIT)
    view = memoryview(_HEADER.pack(len(raw)) + raw)
    while view:
        if not select.select([], [fd], [], _remaining(end))[1]:
            raise TransportError(_BROKEN)
        _remaining(end)
        try:
            n = os.write(fd, view)
        except BlockingIOError:
            continue
        if not n:
            raise TransportError(_BROKEN)
        view = view[n:]


def _read(fd, count, end, watch=None):
    buf = bytearray()
    while len(buf) < count:
        incoming = [fd] if watch is None else [fd, watch]
        ready = select.select(incoming, [], [], _remaining(end))[0]
        if not ready or watch in ready:
            raise TransportError(_BROKEN)
        try:
            block = os.read(fd, count - len(buf))
        except BlockingIOError:
            continue
        if not block:
            raise TransportError(_BROKEN)
        buf.extend(block)
    return buf


def _receive(fd, end, watch=None):
    size, = _HEADER.unpack(_read(fd, _HEADER.size, end, watch))
    _require(0 < size <= _LIMIT)
    msg = json.loads(_read(fd, size, end, watch).decode("utf-8"))
    _require(isinstance(msg, dict))
    return msg


def _ready(msg, key):
    _require(msg.get("id") == key)
    if set(msg) == {"id", "ready"} and msg["ready"] is True:
        return True
    _require(set(msg) == {"id", "result"} and isinstance(msg["result"], dict))
    return False


def request(payload, timeout=40, authorize=None):
    """Invoke exactly once. authorize executes locally, only on the matching ready."""
    connected = False
    try:
        _require(isinstance(payload, dict))
        end = _clock() + float(timeout)
        _remaining(end)
        key = secrets.token_hex(16)
        path = _endpoint()
        with _lock(path.with_suffix(".call.lock")), socket.socket(socket.AF_UNIX) as sock:
            info = path.lstat()
            _require(stat.S_ISSOCK(info.st_mode) and info.st_uid == os.geteuid()
                     and not (info.st_mode & 0o077))
            sock.settimeout(_remaining(end))
            sock.connect(str(path))
            _require(_our_peer(sock))
            connected = True
            sock.setblocking(False)
            fd = sock.fileno()
            _send(fd, {"id": key, "request": payload, "deadline": end}, end)
            msg = _receive(fd, end)
            if _ready(msg, key):
                _remaining(end)
                try:
                    go = authorize is not None and authorize() is True
                except Exception:
                    go = False
                _send(fd, {"id": key, "go": go}, end)
                msg = _receive(fd, end)
                _require(not _ready(msg, key))
            _remaining(end)
            return msg["result"]
    except TransportError:
        raise
    except (OSError, ValueError, TypeError, OverflowError, RecursionError):
        raise TransportError(_BROKEN if connected else _OFFLINE) from None


def _exchange(fd):
    # 0/1 are raw nonblocking pipes owned by Chrome. Never send a local
    # deadline, file path, callback or exception detail over the native port.
    try:
        call = _receive(fd, _clock() + 3, watch=0)
    except (TransportError, OSError, ValueError, RecursionError):
        # A closed or malformed local socket before dispatch does not
        # invalidate Chrome's port. No request has left this process yet.
        return
    key, end = call.get("id"), call.get("deadline")
    _require(isinstance(key, str) and len(key) == 32 and isinstance(end, (int, float))
             and isinstance(call.get("request"), dict))
    _send(1, {"id": key, "request": call["request"]}, end)
    reply = _receive(0, end, watch=fd)
    if _ready(reply, key):
        try:
            _send(fd, reply, end)
            decision = _receive(fd, end, watch=0)
            _require(decision.get("id") == key and type(decision.get("go")) is bool)
            go = decision["go"] and end > _clock()
        except Exception:
            # Explicit refusal if the caller disconnects while checking. A lost
            # port is terminal, never replay the operation on a replacement port.
            _send(1, {"id": key, "go": False}, _clock() + 0.25)
            raise
        _send(1, {"id": key, "go": go}, end)
        reply = _receive(0, end, watch=fd)
        _require(not _ready(reply, key))
    _send(fd, reply, end)


def _host():
    path = _endpoint()
    with _lock(path.with_suffix(".host.lock")), socket.socket(socket.AF_UNIX) as server:
        # Only the lock holder may remove a stale endpoint, never a regular file.
        try:
            info = path.lstat()
        except FileNotFoundError:
            pass
        else:
            _require(stat.S_ISSOCK(info.st_mode) and info.st_uid == os.geteuid())
            path.unlink()
        server.bind(str(path))
        bound = path.lstat()
        try:
            path.chmod(0o600)
            server.listen(1)
            os.set_blocking(0, False)
            os.set_blocking(1, False)
            while True:
                active = select.select([0, server], [], [])[0]
                if 0 in active:  # EOF or unsolicited data from an idle extension
                    return
                sock, _ = server.accept()
                with sock:
                    if not _our_peer(sock):
                        continue
                    sock.setblocking(False)
                    _exchange(sock.fileno())
        finally:
            with contextlib.suppress(FileNotFoundError):
                if os.path.samestat(bound, path.lstat()):
                    path.unlink()


def main():
    if sys.argv[1:2] != [ORIGIN]:
        return 1
    os.umask(0o077)
    try:
        _host()
    except Exception:
        # Chrome may capture stderr, including Python tracebacks.
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
