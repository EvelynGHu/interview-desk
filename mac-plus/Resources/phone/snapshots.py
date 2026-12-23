"""Local snapshot, three-way merge and locked write-back. No network or credentials."""
from collections import defaultdict
from contextlib import ExitStack
from copy import deepcopy
import json
import os
from pathlib import Path
import re
import stat
import unicodedata
from uuid import uuid4

import harness

if os.name != "nt":  # Windows shares validate/merge; connect/cloud.py handles its file locks.
    import fcntl


class Conflict(Exception):
    """Concurrent edits require a fresh snapshot or a per-conflict preference."""


_INVALID = "快照格式或进度记录有误，请检查后重试。"
_STALE = "本地资料已变化，请重新同步。"
_UNSAFE = "工作目录或文件不安全，已停止同步。"
_FILES = {"card": harness.CARD, "log": harness.LOG, "docs": harness.TEXT}
_MISSING = object()


def _require(ok):
    if not ok:
        raise ValueError(_INVALID)


def _text(s):
    return isinstance(s, str) and not re.search(r"[\ud800-\udfff]", s)


def _name(s):
    _require(_text(s) and s and s == s.strip() and len(s) <= 100 and not s.startswith("."))
    _require(not re.search(r"[/\\:\x00-\x1f\x7f]", s))
    _require(not any(unicodedata.category(c) in {"Cc", "Cf"} for c in s))
    return unicodedata.normalize("NFC", s).casefold()


def validate(data):
    """Reject malformed data and avoid exposing names, content or file paths in errors."""
    try:
        _require(isinstance(data, dict) and set(data) == {"v", "projects"})
        _require(type(data["v"]) is int and data["v"] == 1 and isinstance(data["projects"], list))
        seen = set()
        for p in data["projects"]:
            _require(isinstance(p, dict) and set(p) == {"project", *_FILES})
            key = _name(p["project"])
            _require(key not in seen)
            seen.add(key)
            _require(_text(p["card"]) and isinstance(p["log"], list) and isinstance(p["docs"], dict))
            for entry in p["log"]:
                _require(isinstance(entry, dict) and set(entry) == {"logged", "item"})
                _require(_text(entry["logged"]) and entry["logged"].strip())
                _require(isinstance(entry["item"], dict) and all(_text(v) for v in entry["item"].values()))
            for who, drafts in p["docs"].items():
                _require(_text(who) and who.strip() and isinstance(drafts, dict))
                _require(all(_text(k) and k.strip() and _text(v) for k, v in drafts.items()))
            harness.build(p["log"], p["docs"])
    except (ValueError, KeyError, AttributeError, TypeError, IndexError, RecursionError):
        raise ValueError(_INVALID) from None


def _index(data):
    return {p["project"]: p for p in data["projects"]}


def _choose(base, local, remote, prefer):
    if remote == base or local == remote:
        return local
    if local == base:
        return remote
    if prefer is None:
        raise Conflict("两端修改了相同的内容，请先选择保留哪一端的冲突项。")
    return local if prefer == "local" else remote


def _docs(base, local, remote, prefer):
    merged = {}
    for who in sorted(base.keys() | local.keys() | remote.keys()):
        b, l, r = (docs.get(who, {}) for docs in (base, local, remote))
        drafts = {}
        keys = b.keys() | l.keys() | r.keys()
        # Formatting offsets refer to one particular text and source layout.
        # Include the base so removing the last annotation also stays atomic.
        for tab in ("interview", "research", "channel", "private", "invite", "outline"):
            if "formats_" + tab not in keys:
                continue
            group = (tab, "origins_" + tab, "formats_" + tab)
            versions = ({k: row[k] for k in group if k in row} for row in (b, l, r))
            drafts.update(_choose(*versions, prefer))
            keys.difference_update(group)
        for key in sorted(keys):
            value = _choose(b.get(key, _MISSING), l.get(key, _MISSING), r.get(key, _MISSING), prefer)
            if value is not _MISSING:
                drafts[key] = value
        if drafts or _choose(who in base, who in local, who in remote, prefer):
            merged[who] = drafts
    return merged


def _history(log):
    grouped = defaultdict(list)
    for rec in log:
        grouped[rec["item"]["id"]].append(rec)
    return grouped


def _log(base, local, remote, prefer):
    if local == base or remote == base or local == remote:
        return _choose(base, local, remote, prefer)
    # Treat each person's timeline as one unit. An undo rewrites a previous
    # event, so collecting just the changed tail would resurrect that event.
    b, l, r = map(_history, (base, local, remote))
    selected = {who: _choose(b[who], l[who], r[who], prefer)
                for who in b.keys() | l.keys() | r.keys()}
    result = []
    offsets = defaultdict(int)
    for rec in base:
        who = rec["item"]["id"]
        if offsets[who] < len(selected[who]):
            result.append(selected[who][offsets[who]])
        offsets[who] += 1
    for log, histories in ((local, l), (remote, r)):
        offsets.clear()
        for rec in log:
            who = rec["item"]["id"]
            if selected[who] is histories[who] and offsets[who] >= len(b[who]):
                result.append(rec)
            offsets[who] += 1
    return result


def merge(base, local, remote, prefer=None):
    """Merge changed fields only. An absent project never deletes the other copy."""
    if prefer not in (None, "local", "remote"):
        raise ValueError("请选择本地或手机端。")
    for data in (base, local, remote):
        validate(data)
    b, l, r = map(_index, (base, local, remote))
    result = {"v": 1, "projects": []}
    for name in sorted(b.keys() | l.keys() | r.keys()):
        if name not in l or name not in r:
            p = l.get(name) or r.get(name) or b[name]
        else:
            original = b.get(name, {"card": "", "log": [], "docs": {}})
            p = {"project": name}
            for key, combine in (("card", _choose), ("log", _log), ("docs", _docs)):
                p[key] = combine(original[key], l[name][key], r[name][key], prefer)
        result["projects"].append(deepcopy(p))
    validate(result)
    return result


def _locked(stack, path, exclusive):
    fd = os.open(path, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    stack.callback(os.close, fd)
    fcntl.flock(fd, fcntl.LOCK_EX if exclusive else fcntl.LOCK_SH)
    return fd


def _same_dir(path, fd):
    if not os.path.samestat(path.lstat(), os.fstat(fd)):
        raise Conflict(_STALE)


def _regular(fd, name):
    try:
        info = os.stat(name, dir_fd=fd, follow_symlinks=False)
    except FileNotFoundError:
        return None
    if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
        raise ValueError(_UNSAFE)
    return info


def _stamp(info):
    # Reading a file can update atime even if its content was never changed.
    if info is not None:
        return (info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns)


def _projects(root):
    for folder in sorted(root.iterdir()):
        if folder.name.startswith(".") or folder.is_symlink() or not folder.is_dir():
            continue
        if any(os.path.lexists(folder / f) for f in (harness.LOG, harness.CARD)):
            _name(folder.name)
            yield folder


def _read(folder, fd):
    _same_dir(folder, fd)
    for name in _FILES.values():
        _regular(fd, name)
    log, docs, card, _ = harness.read(folder)
    _same_dir(folder, fd)
    return dict(project=folder.name, log=log, docs=docs, card=card)


def _scan(root, stack, exclusive):
    root_fd = _locked(stack, root, exclusive)
    folders = list(_projects(root))
    fds = {p.name: _locked(stack, p, exclusive) for p in folders}
    data = {"v": 1, "projects": [_read(p, fds[p.name]) for p in folders]}
    validate(data)
    _same_dir(root, root_fd)
    return data, root_fd, fds


def capture(root: Path):
    root = Path(root)
    try:
        if not os.path.lexists(root):
            return {"v": 1, "projects": []}
        with ExitStack() as stack:
            return _scan(root, stack, False)[0]
    except (OSError, ValueError, RecursionError):
        raise ValueError("读取工作目录失败，请检查文件格式与权限。") from None


def _remove(fd, filename):
    try:
        os.unlink(filename, dir_fd=fd)
    except FileNotFoundError:
        pass


def _stage(stack, fd, raw, mode=0o600):
    name = ".phone-" + uuid4().hex
    file_fd = os.open(name, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, mode, dir_fd=fd)
    stack.callback(_remove, fd, name)
    with os.fdopen(file_fd, "wb") as fh:
        fh.write(raw)
        fh.flush()
        os.fsync(fh.fileno())
    return name


def _prepare(stack, fd, name, content):
    original = _regular(fd, name)
    backup = None
    if original is not None:
        with os.fdopen(os.open(name, os.O_RDONLY | os.O_NOFOLLOW, dir_fd=fd), "rb") as fh:
            if not os.path.samestat(original, os.fstat(fh.fileno())):
                raise Conflict(_STALE)
            backup = _stage(stack, fd, fh.read(), stat.S_IMODE(original.st_mode) & 0o600)
    pending = _stage(stack, fd, content.encode("utf-8"))
    return fd, name, pending, backup, original


def _publish(changes):
    applied = []
    try:
        for fd, name, pending, backup, original in changes:
            if _stamp(_regular(fd, name)) != _stamp(original):
                raise Conflict(_STALE)
            os.replace(pending, name, src_dir_fd=fd, dst_dir_fd=fd)
            applied.append((fd, name, backup))
    except BaseException:
        for fd, name, backup in reversed(applied):
            if backup is None:
                _remove(fd, name)
            else:
                os.rename(backup, name, src_dir_fd=fd, dst_dir_fd=fd)
        raise


def install(root: Path, before, after):
    """Lock projects in name order, compare again, then atomically replace changed files."""
    validate(before)
    validate(after)
    old, new = _index(before), _index(after)
    if old.keys() - new.keys():
        raise Conflict("同步不能移除本地选题。")
    root = Path(root)
    try:
        if not os.path.lexists(root):
            if old:
                raise Conflict(_STALE)
            if not new:
                return
            root.mkdir(mode=0o700, parents=True, exist_ok=True)
        with ExitStack() as stack:
            current, root_fd, fds = _scan(root, stack, True)
            if _index(current) != old:
                raise Conflict(_STALE)
            added = sorted(new.keys() - old.keys())
            if added and _reserved(root).intersection(map(_name, added)):
                raise Conflict("此选题在本机「最近删除」中，请恢复后再导入。")
            if any(os.path.lexists(root / name) for name in added):
                raise ValueError(_UNSAFE)
            for name in added:
                os.mkdir(name, mode=0o700, dir_fd=root_fd)
                fds[name] = _locked(stack, root / name, True)
            changes = []
            for name, p in new.items():
                prev = old.get(name, {"log": [], "docs": {}, "card": ""})
                for key, filename in _FILES.items():
                    if p[key] == prev[key] and not (name in added and key == "card" and not p["log"]):
                        continue
                    raw = p[key] if key == "card" else json.dumps(p[key], ensure_ascii=False, indent=2) + "\n"
                    changes.append(_prepare(stack, fds[name], filename, raw))
            # Normal Mac edits honor the directory flock. Recheck for other writers as well.
            _same_dir(root, root_fd)
            if {p.name for p in _projects(root)} != old.keys():
                raise Conflict(_STALE)
            for name, fd in fds.items():
                _same_dir(root / name, fd)
                if name in old and _read(root / name, fd) != old[name]:
                    raise Conflict(_STALE)
            _publish(changes)
    except (OSError, ValueError, RecursionError):
        raise ValueError("写入工作目录失败，请检查文件格式与权限。") from None


def _reserved(root):
    """Only inspect names, never the contents of a deleted project."""
    folder = root / ".最近删除"
    try:
        info = folder.lstat()
    except FileNotFoundError:
        return set()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077:
        raise ValueError(_UNSAFE)
    return {_name(item.name) for item in folder.iterdir() if not item.name.startswith(".")}


def phone_view(root, local, merged, base):
    """Keep remote copies in the shared snapshot but out of the Mac workspace."""
    root = Path(root)
    if os.path.lexists(root):
        with ExitStack() as stack:
            _locked(stack, root, False)
            hidden = _reserved(root)
    else:
        hidden = set()
    if hidden.intersection(map(_name, _index(local))):
        raise Conflict(_STALE)
    active, held = [], []
    original = _index(base)
    for item in merged["projects"]:
        name = item["project"]
        if _name(name) not in hidden:
            active.append(item)
            continue
        # Remote edits while this Mac has no active copy must not become
        # the common ancestor. After restore, a real conflict still needs
        # a choice, instead of an old local draft overwriting newer work.
        prior = original.get(name, dict(project=name, card="", log=[], docs={}))
        if prior != item:
            held.append(prior)
    return dict(v=1, projects=active), dict(v=1, projects=held)


def phone_base(latest, held):
    prior = _index(held)
    _require(prior.keys() <= _index(latest).keys())
    return dict(v=1, projects=[prior.get(p["project"], p) for p in latest["projects"]])
