"""Opt-in local drive folder. The UI holds the password and seals/opens envelopes.

Only encrypted files enter the chosen drive. A private per-folder baseline and a
digest of the last synchronized desktop file prevent an older drive copy being
treated as a fresh edit. The mobile inbox is append-only from the phone's side.
"""
import base64
from collections import deque
from contextlib import ExitStack
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import secrets
import stat
from threading import Lock
import time
from uuid import uuid4

from desk_lock import project_lock
import harness
import snapshots


DESKTOP = "InterviewDesk.idesk"
MAX_FILE = 16 * 1024 * 1024
MAX_BATCH = 2 * MAX_FILE
STALE = "资料或同步文件已变化，请重新同步。"
UNSAFE = "目录或文件不安全，已停止同步。"
INVALID = "网盘文件格式有误，请保留原文件并检查。"
COPIES = "网盘里有多个电脑版本，请先备份并核对冲突副本。"
EMPTY = {"v": 1, "projects": []}


def _require(condition, message=INVALID):
    if not condition:
        raise ValueError(message)


def _digest(raw):
    return sha256(raw).hexdigest()


def _json(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode()


def _info(path, directory=False):
    item = path.lstat()
    # Reject symlinks and directory junctions. OneDrive placeholders may be
    # reparse points without being symlinks or junctions.
    _require(not (getattr(item, "st_reparse_tag", 0) & 0x20000000), UNSAFE)
    if directory:
        _require(stat.S_ISDIR(item.st_mode), UNSAFE)
    else:
        _require(stat.S_ISREG(item.st_mode) and item.st_nlink == 1, UNSAFE)
    return item


def _read(path, limit=MAX_FILE):
    info = _info(path)
    _require(info.st_size <= limit, "同步文件过大，请先归档已经合并的手机文件。")
    with path.open("rb") as stream:
        _require(os.path.samestat(info, os.fstat(stream.fileno())), STALE)
        raw = stream.read(limit + 1)
    _require(len(raw) == info.st_size, STALE)
    return raw


def _stage(stack, path, raw):
    pending = path.with_name(".desk-" + uuid4().hex + ".tmp")
    fd = os.open(pending, os.O_CREAT | os.O_WRONLY | os.O_EXCL | getattr(os, "O_BINARY", 0), 0o600)
    stack.callback(pending.unlink, missing_ok=True)
    with os.fdopen(fd, "wb") as stream:
        stream.write(raw)
        stream.flush()
        os.fsync(stream.fileno())
    return pending


def _validate(snapshot):
    snapshots.validate(snapshot)
    # A project created on one OS must remain an ordinary child directory on
    # the other. In particular, reserved Windows device names may have suffixes.
    for project in snapshot["projects"]:
        name = project["project"]
        _require(not re.search(r'[<>|?*"]', name) and not name.endswith(".")
                 and not re.fullmatch(r"(?i)(CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|(?:COM|LPT)[0-9¹²³])",
                                      name.split(".")[0].rstrip()),
                 "有选题短名不兼容 Windows，请检查特殊字符和保留名称。")


def _portable_scan(root, stack, write):
    """Windows has no dir_fd flock. Take the same locks as the local editor."""
    _info(root, True)
    stack.enter_context(project_lock(root, write=write))
    projects = []
    for path in sorted(root.iterdir(), key=lambda entry: entry.name):
        if path.name.startswith(".") or not path.is_dir():
            continue
        _info(path, True)
        if not any(os.path.lexists(path / name) for name in (harness.LOG, harness.CARD)):
            continue
        stack.enter_context(project_lock(path, write=write))
        for name in (harness.LOG, harness.CARD, harness.TEXT):
            if os.path.lexists(path / name):
                _info(path / name)
        log, docs, card, _ = harness.read(path)
        projects.append(dict(project=path.name, log=log, docs=docs, card=card))
    data = dict(v=1, projects=projects)
    _validate(data)
    return data


def _portable_install(root, before, after):
    _validate(after)
    old = {p["project"]: p for p in before["projects"]}
    _require(old.keys() <= {p["project"] for p in after["projects"]}, STALE)
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    with ExitStack() as stack:
        _require(_portable_scan(root, stack, True) == before, STALE)
        changes = []
        for project in after["projects"]:
            folder = root / project["project"]
            prev = old.get(folder.name)
            if prev is None:
                # A stopped import may have created the folder and lock but
                # not yet published any files. Never adopt other directories.
                if os.path.lexists(folder):
                    _info(folder, True)
                    _require({p.name for p in folder.iterdir()} == {".desk.lock"}, UNSAFE)
                else:
                    folder.mkdir(mode=0o700)
                stack.enter_context(project_lock(folder, write=True))
            for key, name in (("card", harness.CARD), ("log", harness.LOG), ("docs", harness.TEXT)):
                if prev and project[key] == prev[key]:
                    continue
                path = folder / name
                raw = project[key].encode() if key == "card" else _json(project[key]) + b"\n"
                backup = _stage(stack, path, _read(path)) if os.path.lexists(path) else None
                pending = _stage(stack, path, raw)
                changes.append((path, pending, backup))
        applied = []
        try:
            for path, pending, backup in changes:
                os.replace(pending, path)
                applied.append((path, backup))
        except OSError:
            for path, backup in reversed(applied):
                if backup is None:
                    path.unlink(missing_ok=True)
                else:
                    os.replace(backup, path)
            raise


def _capture(root):
    if os.name == "nt":
        with ExitStack() as stack:
            return _portable_scan(root, stack, False) if root.exists() else EMPTY
    data = snapshots.capture(root)
    _validate(data)
    return data


def _envelope(blob):
    """Reject accidental writes of plaintext. Authentication is in WebCrypto."""
    _require(isinstance(blob, str) and len(blob) <= MAX_FILE)
    try:
        obj = json.loads(blob)
        _require(isinstance(obj, dict) and set(obj) == {"v", "salt", "iv", "data"})
        _require(type(obj["v"]) is int and obj["v"] == 1)
        salt, iv, data = (base64.b64decode(obj[k], validate=True) for k in ("salt", "iv", "data"))
        _require(len(salt) == 16 and len(iv) == 12 and len(data) > 16)
        return blob.encode("ascii")
    except (ValueError, TypeError, RecursionError):
        raise ValueError(INVALID) from None


def _files(folder, skip=()):
    _info(folder, True)
    files = {}
    total = 0
    for path in sorted(folder.iterdir()):
        name = path.name.casefold()
        if not (name.startswith("interviewdesk") and name.endswith(".idesk")):
            continue
        mobile = path.name != DESKTOP
        _require(not mobile or name.startswith("interviewdesk-"), COPIES)
        raw = _read(path)
        key = _digest(raw)
        if key in files:
            _require(files[key]["mobile"] == mobile, COPIES)
            continue
        if mobile and key in skip:
            files[key] = dict(id=key, mobile=True, blob=None)
            continue
        total += len(raw)
        _require(total <= MAX_BATCH, "请先将已经合并的手机文件移出同步目录并归档。")
        blob = raw.decode("ascii")
        _envelope(blob)
        files[key] = dict(id=key, mobile=mobile, blob=blob)
    return files


def _manifest(files):
    return {key: value["mobile"] for key, value in files.items()}


def _merge_phones(merged, opened, head, seen):
    """Order by content digest, not device clock or drive download order."""
    ready = deque()
    children = {}
    for key, phone in opened.items():
        if key == head or key in seen:
            continue
        _require("base" in phone, COPIES)
        _validate(phone["base"])
        _validate(phone["snapshot"])
        parent = phone.get("parent", head)
        _require(isinstance(parent, str) and re.fullmatch("[0-9a-f]{64}", parent))
        if "parent" in phone and parent in opened:
            _require(phone["base"] == opened[parent]["snapshot"], INVALID)
        if parent == head or parent in seen:
            ready.append(key)
        else:
            children.setdefault(parent, []).append(key)
    while ready:
        key = ready.popleft()
        base = opened[key]["base"]
        # Fold consecutive exports into one change. An intermediate draft may
        # have been edited or undone before the next desktop synchronization.
        while len(children.get(key, [])) == 1:
            seen.add(key)
            key = children.pop(key)[0]
        merged = snapshots.merge(base, merged, opened[key]["snapshot"])
        seen.add(key)
        ready.extend(children.pop(key, []))
    _require(not children, "缺少此前的同步文件，请等网盘下载完成，或把上一次的手机文件放回同步文件夹。")
    return merged


class Cloud:
    """One desktop session. Nothing is created until cloudSet is requested."""

    def __init__(self, root: Path, settings: Path):
        self.root = Path(root).resolve()
        self.settings = Path(settings).absolute()
        self.config = self.settings / "location.json"
        self.pending = None
        self.lock = Lock()

    def _folder(self, value):
        _require(isinstance(value, str) and Path(value).expanduser().is_absolute(),
                 "请填写网盘同步文件夹的完整路径。")
        folder = Path(value).expanduser().resolve()
        _require(folder.is_dir(), "没有找到这个文件夹，请确认网盘已在本机打开。")
        for private in (self.root, self.settings.resolve()):
            _require(not folder.is_relative_to(private) and not private.is_relative_to(folder),
                     "请在网盘里单独建一个同步文件夹，和本机的采访资料、设置分开。")
        return folder

    def _configured(self):
        if not os.path.lexists(self.config):
            return ""
        folder = json.loads(_read(self.config, 65536))["folder"]
        _require(isinstance(folder, str), UNSAFE)
        return folder

    def _baseline(self, folder):
        return self.settings / (_digest(os.fsencode(os.path.normcase(folder))) + ".json")

    def _read_state(self, folder):
        path = self._baseline(folder)
        if not os.path.lexists(path):
            return dict(head="", base=EMPTY, seen=[])
        state = json.loads(_read(path, MAX_BATCH))
        _validate(state["base"])
        return state

    def _start(self, folder):
        self.pending = None
        state = self._read_state(folder)
        files = _files(folder, set(state["seen"]))
        head = next((item["id"] for item in files.values() if not item["mobile"]), "")
        _require(head or (not files and not state["head"]),
                 "找不到 InterviewDesk.idesk，请等电脑主文件下载完成再同步。")
        active = [key for key, item in files.items() if item["blob"] is not None]
        ticket = secrets.token_urlsafe(24)
        local = _capture(self.root)
        self.pending = dict(ticket=ticket, timeout=time.monotonic() + 600, folder=folder, head=head,
                            state=state, active=active, manifest=_manifest(files), local=local)
        return dict(ticket=ticket, folder=str(folder), local=local, base=state["base"], files=[files[k] for k in active])

    def _merge(self, p, files):
        _require("preview" not in p and isinstance(files, list)
                 and all(isinstance(f, dict) and isinstance(f.get("id"), str) for f in files))
        opened = {f["id"]: f for f in files}
        _require(len(files) == len(opened) and opened.keys() == set(p["active"]), STALE)
        head = p["head"]
        remote = opened.get(head, dict(snapshot=EMPTY, seen=[]))
        history = remote.get("seen")
        _require(isinstance(history, list) and all(isinstance(k, str) and re.fullmatch("[0-9a-f]{64}", k)
                                                  for k in history))
        seen = set(history)
        previous = p["state"]["head"]
        _require((not previous or previous == head or previous in seen) and set(p["state"]["seen"]) <= seen,
                 "电脑主文件有回退或不同步的版本。请等网盘下载完成，或先备份并核对版本。")
        _validate(remote["snapshot"])
        merged = snapshots.merge(p["state"]["base"], p["local"], remote["snapshot"])
        merged = _merge_phones(merged, opened, head, seen)
        write = remote["snapshot"] != merged or seen != set(history)
        if head and write:
            seen.add(head)
        p.update(ticket=secrets.token_urlsafe(24), preview=merged, seen=sorted(seen), write=write)
        return dict(ticket=p["ticket"], snapshot=merged, seen=p["seen"],
                    localChanged=merged != p["local"], needsWrite=write)

    def _commit(self, p, blob):
        folder = p["folder"]
        merged = p["preview"]
        changed = merged != p["local"]
        raw = _envelope(blob) if p["write"] else None
        head = _digest(raw) if raw else p["head"]
        _require(not raw or head not in p["manifest"], INVALID)
        skip = set(p["state"]["seen"])
        _require(self._read_state(folder) == p["state"] and _manifest(_files(folder, skip)) == p["manifest"], STALE)
        with ExitStack() as stack:
            state = dict(head=head, base=merged, seen=p["seen"])
            path = self._baseline(folder)
            baseline = _stage(stack, path, _json(state)) if state != p["state"] else None
            pending = _stage(stack, folder / DESKTOP, raw) if raw else None
            if changed:
                install = _portable_install if os.name == "nt" else snapshots.install
                install(self.root, p["local"], merged)
            else:
                _require(_capture(self.root) == p["local"], STALE)
            # Publish the private baseline last. A retry after an interruption
            # can safely merge against the old baseline and existing inbox.
            if pending:
                _require(_manifest(_files(folder, skip)) == p["manifest"], STALE)
                os.replace(pending, folder / DESKTOP)
            if baseline:
                os.replace(baseline, path)
        self.pending = None
        return dict(localChanged=changed, written=bool(raw))

    def _dispatch(self, req, action):
        if action == "cloudSet":
            value = req.get("folder")
            folder = "" if value == "" else str(self._folder(value))
            self.pending = None
            with ExitStack() as stack:
                os.replace(_stage(stack, self.config, _json(dict(folder=folder))), self.config)
            return dict(folder=folder)
        value = self._configured()
        if action == "cloudStatus":
            return dict(folder=value)
        _require(value, "请先选择一个网盘同步文件夹。")
        folder = self._folder(value)
        _require(str(folder) == value, UNSAFE)
        if action == "cloudRead":
            return self._start(folder)
        p = self.pending
        _require(p and p["folder"] == folder and p["ticket"] == req.get("ticket")
                 and time.monotonic() < p["timeout"], STALE)
        if action == "cloudMerge":
            return self._merge(p, req.get("files"))
        _require(action == "cloudCommit" and "preview" in p, STALE)
        return self._commit(p, req.get("blob"))

    def run(self, req):
        with self.lock:
            action = req.get("action")
            if action == "cloudStatus" and not os.path.lexists(self.settings):
                return dict(ok=True, folder="")
            try:
                if action == "cloudSet":
                    self.settings.mkdir(mode=0o700, parents=True, exist_ok=True)
                _info(self.settings, True)
                with project_lock(self.settings, write=True):
                    return dict(ok=True, **self._dispatch(req, action))
            except snapshots.Conflict:
                if action == "cloudMerge":
                    raise ValueError("两端改了同一项资料，请先备份并核对两个版本。没有覆盖本机或网盘。") from None
                raise ValueError(STALE) from None
            except (OSError, UnicodeError, KeyError, TypeError, RecursionError, json.JSONDecodeError):
                raise ValueError("同步未完成，请检查文件格式、网盘下载状态和文件夹权限。") from None
