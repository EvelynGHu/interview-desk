"""Opt-in local drive folder. The UI holds the password and seals/opens envelopes.

Only encrypted files enter the chosen drive. A private per-folder baseline and a
digest of the last synchronized desktop file prevent an older drive copy being
treated as a fresh edit. The mobile inbox is append-only from the phone's side.
"""
import base64
from collections import deque
from copy import deepcopy
from datetime import datetime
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
    _require(not os.path.lexists(folder / LIBRARY), SEPARATE)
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
        self.library_pending = None
        self.library_config = self.settings / "library.json"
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
        if action in LIB_ACTIONS:
            return self._library(req, action)
        if action == "cloudSet":
            value = req.get("folder")
            folder = "" if value == "" else str(self._folder(value))
            _require(not folder or not os.path.lexists(Path(folder) / LIBRARY), SEPARATE)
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
            if action == "libraryStatus" and not os.path.lexists(self.settings):
                return dict(ok=True, folder="", full=False)
            if action == "cloudStatus" and not os.path.lexists(self.settings):
                return dict(ok=True, folder="")
            try:
                if action in ("cloudSet", "libraryRead", "libraryPause"):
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

    def _library(self, req, action):
        # A dedicated protocol. Never feed library data to full-snapshot merge or vice versa.
        cfg = json.loads(_read(self.library_config, MAX_FILE)) if os.path.lexists(self.library_config) else {}
        _require(isinstance(cfg, dict))
        if action == "libraryStatus":
            return dict(folder=cfg.get("folder", ""), scope=cfg.get("scope"), full=bool(self._configured()))
        if action == "libraryPause":
            self.library_pending = None
            with ExitStack() as stack:
                os.replace(_stage(stack, self.library_config, b"{}"), self.library_config)
            return dict(folder="")
        if action == "libraryRead":
            self.library_pending = None
            folder = self._folder(req.get("folder"))
            _require(str(folder) != self._configured(), SEPARATE)
            head, blob = _library_file(folder)
            baseline = self.settings / ("library-" + self._baseline(folder).name)
            state = json.loads(_read(baseline, MAX_BATCH)) if os.path.lexists(baseline) else {}
            _require(isinstance(state, dict))
            _require(head or not state, "找不到先前的资料库副本，请等待下载完成，或另选空文件夹。")
            ticket = secrets.token_urlsafe(24)
            self.library_pending = dict(ticket=ticket, timeout=time.monotonic()+600, folder=folder,
                                        baseline=baseline, state=state, head=head, cfg=cfg)
            return dict(folder=str(folder), ticket=ticket, blob=blob)
        p = self.library_pending
        _require(p and p["ticket"] == req.get("ticket") and time.monotonic() < p["timeout"]
                 and p["cfg"] == cfg, STALE)
        folder = p["folder"]
        _require(self._folder(str(folder)) == folder and str(folder) != self._configured(), SEPARATE)
        if action == "libraryPreview":
            _require("preview" not in p, STALE)
            return _library_preview(self.root, p, req)
        _require(action == "libraryCommit" and "preview" in p, STALE)
        self.library_pending = None
        baseline = p["baseline"]
        _require((json.loads(_read(baseline, MAX_BATCH)) if os.path.lexists(baseline) else {}) == p["state"]
                 and _library_file(folder)[0] == p["head"], STALE)
        raw = _envelope(req.get("blob")) if p["write"] else None
        head = _digest(raw) if raw else p["head"]
        _require(not raw or head != p["head"])
        with ExitStack() as stack:
            state = dict(head=head, scope=p["scope"], hashes=p["hashes"])
            _require(len(_json(state)) <= MAX_BATCH, "资料过多，请缩小同步范围。")
            base = _stage(stack, baseline, _json(state))
            config = _stage(stack, self.library_config, _json(dict(folder=str(folder), scope=p["scope"])))
            pending = _stage(stack, folder / LIBRARY, raw) if raw else None
            local = _capture(self.root)
            _require(_digest(_json(local)) == p["revision"], STALE)
            if p["preview"]:
                install = _portable_install if os.name == "nt" else snapshots.install
                install(self.root, local, _lib_apply(local, p["preview"]))
            if pending:
                _require(_library_file(folder)[0] == p["head"], STALE)
                os.replace(pending, folder / LIBRARY)
            os.replace(base, baseline)
            os.replace(config, self.library_config)
        return dict(written=bool(raw), localChanged=bool(p["preview"]))


LIB_ACTIONS = ("libraryStatus", "libraryPause", "libraryRead", "libraryPreview", "libraryCommit")
LIBRARY = "Library.idesk"
SEPARATE = "请为资料库单独选择一个空文件夹或已有 Library.idesk 的文件夹。"
LIB_CONFLICT = "两端同一份资料有冲突或内容被清空。请先备份并核对，或在新目录另建副本。"


def _library_file(folder):
    _info(folder, True)
    head, blob = "", ""
    for path in folder.iterdir():
        if path.name == LIBRARY:
            blob = _read(path).decode("ascii")
            head = _digest(_envelope(blob))
        elif path.name.casefold().endswith(".idesk") or path.name.casefold().startswith("library"):
            raise ValueError(SEPARATE)
        elif not path.name.startswith(".") and path.name.casefold() not in ("desktop.ini", "thumbs.db"):
            raise ValueError(SEPARATE)
    return head, blob


def _scope(scope):
    _require(isinstance(scope, dict) and set(scope) == {"projects", "tabs"})
    names, tabs = scope["projects"], scope["tabs"]
    _require(isinstance(names, list) and names and isinstance(tabs, list) and tabs,
             "至少选择一个选题和一种资料类型。")
    _require(all(isinstance(t, str) and t in harness.MATERIAL for t in tabs) and len(tabs) == len(set(tabs)))
    _validate(dict(v=1, projects=[dict(project=n, log=[], docs={}, card="") for n in names]))
    return dict(projects=sorted(names), tabs=sorted(tabs))


def _lib_id(pid):
    # Local identifiers can contain arbitrary legacy text. Never copy them verbatim.
    return pid if re.fullmatch("lib_[a-f0-9]{32}", pid) else "lib_" + _digest(pid.encode())[:32]


def _lib_validate(row, tabs):
    _require(isinstance(row, dict) and set(row) == {"id", "name", "tab", "body", "origins", "formats"}
             and all(isinstance(v, str) for v in row.values()))
    _require(re.fullmatch("lib_[a-f0-9]{32}", row["id"]) and row["tab"] in tabs
             and row["name"].strip() and len(row["name"]) <= 120 and row["body"].strip())
    patch = dict(body=row["body"], formats=row["formats"], expectedFormats="")
    if row["origins"]:
        patch["origins"] = row["origins"]
    harness.update_draft({}, row["tab"], patch)


def _lib_local(local, scope):
    records = {}
    for p in local["projects"]:
        if p["project"] not in scope["projects"]:
            continue
        for pid, person in harness.build(p["log"], p["docs"]).items():
            d = person["drafts"]
            for tab in scope["tabs"]:
                if not d.get(tab, "").strip():
                    continue
                row = dict(id=_lib_id(pid), name=person["name"], tab=tab, body=d[tab],
                           origins=d.get("origins_"+tab, ""), formats=d.get("formats_"+tab, ""))
                _lib_validate(row, scope["tabs"])
                key = (p["project"], row["id"], tab)
                _require(key not in records, LIB_CONFLICT)
                records[key] = row
    return records


def _lib_remote(payload, scope):
    _require(isinstance(payload, dict) and set(payload) == {"snapshot", "scope", "history", "kind"}
             and payload["kind"] == "library-v1" and _scope(payload["scope"]) == scope, SEPARATE)
    snapshot = payload["snapshot"]
    _require(isinstance(snapshot, dict) and set(snapshot) == {"v", "projects"}
             and snapshot["v"] == 1 and isinstance(snapshot["projects"], list))
    records, names = {}, []
    for p in snapshot["projects"]:
        _require(isinstance(p, dict) and set(p) == {"project", "records"}
                 and p["project"] in scope["projects"] and isinstance(p["records"], list))
        names.append(p["project"])
        for row in p["records"]:
            _lib_validate(row, scope["tabs"])
            key = (p["project"], row["id"], row["tab"])
            _require(key not in records)
            records[key] = row
    _require(names == scope["projects"] and records)
    return records


def _lib_apply(local, incoming):
    result = deepcopy(local)
    projects = {p["project"]:p for p in result["projects"]}
    for name in sorted({k[0] for k in incoming}):
        if name not in projects:
            p = dict(project=name, card="# "+name+"\n", log=[], docs={})
            projects[name] = p
            result["projects"].append(p)
        p = projects[name]
        people = harness.build(p["log"], p["docs"])
        ids = {_lib_id(pid):pid for pid in people}
        _require(len(ids) == len(people), LIB_CONFLICT)
        names = {person["name"].casefold() for person in people.values()}
        for (project, uid, tab), row in incoming.items():
            if project != name:
                continue
            if uid not in ids:
                _require(row["name"].casefold() not in names and uid not in p["docs"], LIB_CONFLICT)
                names.add(row["name"].casefold())
                ids[uid] = uid
                people[uid] = dict(name=row["name"])
                # The selection contains no consent, history or do-not-contact status.
                item = dict(id=uid, name=row["name"], event="暂停", note="资料库导入。联系前请核对原始约访进度。")
                p["log"].append(dict(logged=datetime.now().astimezone().isoformat(timespec="seconds"), item=item))
            pid = ids[uid]
            _require(people[pid]["name"] == row["name"], LIB_CONFLICT)
            draft = p["docs"].setdefault(pid, {})
            draft[tab] = row["body"]
            for key in ("origins", "formats"):
                field = key + "_" + tab
                if row[key]:
                    draft[field] = row[key]
                else:
                    draft.pop(field, None)
    _validate(result)
    return result


def _library_preview(root, p, req):
    scope = _scope(req.get("scope"))
    state = p["state"]
    _require(not state or state.get("scope") == scope, SEPARATE)
    remote, history = {}, []
    if p["head"]:
        payload = req.get("payload")
        remote = _lib_remote(payload, scope)
        history = payload["history"]
        _require(isinstance(history, list) and all(isinstance(h, str) and re.fullmatch("[0-9a-f]{64}", h)
                                                   for h in history))
        _require(not state or state["head"] == p["head"] or state["head"] in history,
                 "资料库副本已回退或存在分支，请等待网盘下载或核对副本。")
    local = _capture(root)
    here = _lib_local(local, scope)
    if not remote:
        available = {p["project"] for p in local["projects"]}
        _require(set(scope["projects"]) <= available, "请选择本机已有选题。")
    _require(here or remote, "所选范围内暂无可同步资料。")
    previous = state.get("hashes", {})
    _require(isinstance(previous, dict))
    merged, incoming, outgoing, hashes = {}, {}, {}, {}
    for key in sorted(here.keys() | remote.keys()):
        left, right = here.get(key), remote.get(key)
        token = _digest(_json(key))
        prior = previous.get(token)
        if prior:
            _require(left and right, LIB_CONFLICT)
        if left == right:
            both = left
        elif right is None or (prior and prior == _lib_hash(right)):
            outgoing[key] = both = left
        elif left is None or (prior and prior == _lib_hash(left)):
            incoming[key] = both = right
        else:
            raise ValueError(LIB_CONFLICT)
        hashes[token] = _lib_hash(both)
        merged[key] = both
    _require(previous.keys() <= hashes.keys(), LIB_CONFLICT)
    preview = _lib_apply(local, incoming)
    _require(_lib_local(preview, scope) == merged, LIB_CONFLICT)
    if outgoing and p["head"]:
        history = sorted(set(history) | {p["head"]})
    snapshot = dict(v=1, projects=[dict(project=n, records=[v for k,v in merged.items() if k[0] == n])
                                   for n in scope["projects"]])
    payload = dict(kind="library-v1", scope=scope, snapshot=snapshot, history=history)
    # Retain only the incoming selected records plus a revision guard between UI actions.
    p.update(preview=incoming, ticket=secrets.token_urlsafe(24), scope=scope,
             revision=_digest(_json(local)), hashes=hashes, write=bool(outgoing))
    def summary(records):
        return [dict(project=key[0], name=row["name"], tab=key[2]) for key,row in records.items()]
    return dict(ticket=p["ticket"], payload=payload, first=not p["head"],
                incoming=summary(incoming), outgoing=summary(outgoing), total=len(merged))


def _lib_hash(row):
    return _digest(json.dumps(row, ensure_ascii=False, sort_keys=True).encode())
