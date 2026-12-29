#!/usr/bin/env python3
"""Small local controller over desk.py. Accepts one JSON request, no network or sending."""
from desk_lock import project_lock
import hashlib
import json
import os
import re
import stat
import sys
import unicodedata
from datetime import datetime
from pathlib import Path
from uuid import uuid4

from desk import apply, save, check, SENT, STOP, PHASES

BODY = ("invite", "outline", "private", "research", "channel", "interview", "roster")
MATERIAL = ("private", "research", "channel", "interview")
OUTGOING = ("invite", "outline")
LOG, TEXT, CARD = "进度.json", "工作稿.json", "选题卡.md"
EDIT = ("new", "add", "record", "write", "brief", "archive", "undoPhase", "applyResearch", "categories", "sticky", "profile", "leads", "material", "xhsSent", "xhsBind", "xhsReply", "xhsCandidate")
RESEARCH_TABS = {"invite", "outline", "research", "channel", "private"}
HISTORY = ("researchHistory", "saveResearchHistory")
MAX_HISTORY_BYTES = 8 * 1024 * 1024
BRIDGE_EVENTS = {"已加好友", "已联系", "收到回复", "索要访纲", "同意采访", "时间已约",
                 "另约时间", "备注", "暂停", "拒访", "已完成", "恢复", "已核未发", "代转结束"} | set(SENT) | PHASES


def require(test, error):
    if not test:
        raise ValueError(error)


def text(req, key, limit=120, required=False):
    val = req.get(key, "")
    require(isinstance(val, str) and len(val) <= limit, f"{key} 需要 {limit} 字以内的文字")
    if required:
        require(val.strip(), "请填写必要信息")
    return val.strip()


def check_formats(raw, body, *, outgoing=False):
    error = "文字格式无效，请重新选择标记范围。"
    require(isinstance(raw, str) and len(raw) <= 120000, error)
    if not raw:
        return

    # A comment can contain colons or JSON-like text. Check duplicate keys in
    # every decoded object before json.loads silently drops the first value.
    def unique(pairs):
        fields = dict(pairs)
        require(len(fields) == len(pairs), error)
        return fields

    try:
        require(len(raw.encode("utf-16-le")) <= 2 * 120000, error)
        groups = json.loads(raw, object_pairs_hook=unique)
    except (ValueError, RecursionError):
        raise ValueError(error) from None
    require(isinstance(groups, dict), error)
    comments = groups.pop("comments", {})
    sources = {"mine"} if outgoing else {"mine", "ai", "unknown"}
    # Selections count UTF-16 units after newline normalization. Style runs
    # and comment anchors are disjoint within their own source and layer.
    normalized = body.replace("\r\n", "\n").replace("\r", "\n")
    limit = len(normalized.encode("utf-16-le")) // 2
    for layer in (groups, comments):
        require(isinstance(layer, dict) and set(layer) <= sources, error)
        for ranges in layer.values():
            require(isinstance(ranges, list), error)
            previous = 0
            for span in ranges:
                require(isinstance(span, list) and len(span) == 3, error)
                start, end, value = span
                require(type(start) is int and type(end) is int and previous <= start < end <= limit, error)
                if layer is comments:
                    require(isinstance(value, str) and value.strip()
                            and not re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ud800-\udfff]", value)
                            and len(value.encode("utf-16-le")) <= 2 * 2000, error)
                else:
                    # Bits 3..5 select one of five colors. Higher bits encode
                    # underline and heading level independently of the color.
                    require(type(value) is int and 1 <= value <= 511 and ((value >> 3) & 7) <= 4, error)
                previous = end


def child(root, name):
    require(name and not name.startswith(".") and Path(name).name == name and "/" not in name
            and not re.search(r"[\x00-\x1f:\\]", name), "请用不带路径符号的选题短名")
    folder = root / name
    require(not folder.is_symlink(), "选题必须保存在工作目录中")
    return folder


def read(folder):
    pieces = []
    digest = hashlib.sha256()
    for name, fallback in [(LOG, "[]"), (TEXT, "{}"), (CARD, "")]:
        p = folder / name
        require(not p.is_symlink(), "工作台不读取链接文件")
        value = p.read_text(encoding="utf-8") if p.exists() else fallback
        digest.update(value.encode("utf-8") + b"\x00")
        pieces.append(value)
    log, docs = map(json.loads, pieces[:2])
    require(isinstance(log, list) and isinstance(docs, dict), "请检查进度或工作稿的文件格式")
    return log, docs, pieces[2], digest.hexdigest()


# Project metadata uses the same string fields and revision as the synchronized drafts.
# No synthetic contact or progress event is created.
CATEGORIES = "__desk_categories__"
STICKY = "__desk_sticky__"
# One document about the topic itself. Same fields as a person's public material.
TOPIC = "__desk_material__"
# The article being written. Same storage, so that sync and backups treat both alike.
STORY = "__desk_story__"
TOPIC_DOCS = {"material": TOPIC, "story": STORY}


def categories(docs):
    raw = json.loads(docs.get(CATEGORIES, {}).get("names", "[]"))
    require(isinstance(raw, list) and all(isinstance(v, str) for v in raw), "请核对分类列表。")
    return list(dict.fromkeys(v for v in raw + [d.get("cat") for d in docs.values()] if v))


def original_role(draft):
    # Older releases used the imported category to distinguish candidate groups.
    if "categoryRole" in draft:
        return draft["categoryRole"]
    if draft.get("cat") == "同行转介":
        return "ref"
    return "pool" if draft.get("cat") else "todo"


def edit_category(docs, rows, action, name="", old="", who=""):
    require(CATEGORIES not in rows, "请核对分类存储位置。")
    require(action in ("add", "rename", "delete", "assign"), "未知分类操作。")
    require(isinstance(name, str) and not re.search(r"[\x00-\x1f\x7f]", name), "分类名称不能包含换行或控制字符。")
    name = name.strip()
    require(len(name) <= 36 and (name or action in ("delete", "assign")), "请填写 1 到 36 字的分类名。")
    names = categories(docs)
    match = next((v for v in names if v.casefold() == name.casefold()), None)
    if action == "assign":
        require(who in rows, "请核对受访者。")
        affected = [who]
        if match:
            name = match
        elif name:
            names.append(name)
    else:
        require(not match or action == "delete" or (action == "rename" and match == old), "这个分类已经存在。")
        affected = []
        if action == "add":
            names.append(name)
        else:
            require(isinstance(old, str) and old in names, "分类已变化，请刷新后重试。")
            affected = [i for i in rows if docs.get(i, {}).get("cat") == old]
            if action == "delete":
                names.remove(old)
                name = ""
            else:
                names[names.index(old)] = name
    for key in affected:
        draft = docs.setdefault(key, {})
        draft["categoryRole"] = original_role(draft)
        if name:
            draft["cat"] = name
        else:
            draft.pop("cat", None)
    docs.setdefault(CATEGORIES, {})["names"] = json.dumps(names, ensure_ascii=False, separators=(",", ":"))


def agenda(r):
    """Choose a suggested next action from confirmed events, never initiate contact."""
    def stage(priority, group, label, task, tab="invite"):
        return dict(priority=priority, group=group, label=label, task=task, tab=tab)
    if r["stop"]:
        return stage(99, "closed", r["stop"], "本轮不再联系，也不请同行代转。", "private")
    if r["pending"]:
        return stage(0, "todo", "待核实", "查清上一次发送结果，再决定是否继续。", "private")
    if r["asked"]:
        if r["outline"] == "已发":
            return stage(1, "todo", "核对访纲", "对方再次提到访纲，先核实是否收到原版。", "outline")
        return stage(1, "todo", "待给访纲", "对方想先看访纲。核对对外版，发出后再登记。", "outline")
    if r["time"]:
        if r["phase"]:
            return stage(2, "booked", "已约追访", "对照初访记录，列好这次要补问和核实的细节。", "private")
        return stage(2, "booked", "已约时间", "按约定时间准备采访，提前核对引语和数字。", "private")
    if r["reply"] in {"同意采访", "另约时间", "时间已约"}:
        return stage(3, "todo", "待约时间", "确认双方方便的时间和采访方式。", "outline")
    last = next((e["event"] for e in reversed(r["history"])
                 if e["event"] in PHASES or e["event"] in ("访纲已发", "收到回复", "索要访纲")), "")
    if last == "初访已完成":
        return stage(5, "todo", last, "整理初访记录。需要补问时选「准备追访」，无需补问时可记为「采访已完成」。", "research")
    if last == "准备追访":
        return stage(3, "todo", last, "对照初访记录，列出待核实的问题。双方确认时间后再登记。", "private")
    if r["reply"] and last != "访纲已发":
        return stage(4, "todo", "已回复", "按对方最新回复确定下一步。", "private")
    if r["outline"] == "已发":
        return stage(8, "wait", "已发访纲", "等对方反馈提纲，未确认前保留时间空档。", "outline")
    if r["invite"] == "已请代转":
        return stage(8, "wait", "等代转", "先等代转结果，暂缓其他渠道的邀约。", "private")
    if r["invite"] == "已发":
        return stage(8, "wait", "等回复", "已跟进过，等待对方回复。" if r["follow"] else "查看原会话是否有回信，避免重复邀约。", "private")
    if "同行" in r["role"] or "代转人" in r["role"] or original_role(r["drafts"]) == "ref":
        return stage(9, "ref", "同行线索", "先核对是否还需要转介，避免重复联系。", "private")
    if original_role(r["drafts"]) == "pool" and not r["invite"] and not r["drafts"].get("invite"):
        return stage(10, "pool", "可采访", "先核对资料和联系渠道，再决定是否约访。", "research")
    if r["invite"].startswith("已"):
        return stage(5, "todo", "已联系", "核对上次沟通，确认是否已发过邀约。")
    if r["invite"] == "草稿" or r["drafts"].get("invite"):
        return stage(6, "todo", "待约访", "确认联系渠道和称谓，再用最新邀约联系。")
    return stage(7, "todo", "候选", "核实身份和直联渠道，准备一段有针对性的邀约。")


def build(log, docs):
    rows = {}
    for rec in log:
        i = rec["item"]
        apply(rows, i)
        r = rows[i["id"]]
        r.setdefault("history", []).append(dict(logged=rec["logged"], event=i["event"],
            note=i.get("note", ""), when=i.get("when", ""), via=i.get("via", ""), next=i.get("next", "")))
        if i["event"] in PHASES or i["event"] in ("索要访纲", "访纲已发"):
            r["asked"] = i["event"] == "索要访纲"
    for who, row in rows.items():
        row.update(id=who, drafts=docs.get(who, {}))
        row.setdefault("asked", False)
        row.update(agenda(row))
        row["checks"] = {a: check(row, a) for a in SENT.values()}
    return rows


def correct_phase(log, who):
    """Retain the original note and every later event when correcting one phase."""
    for record in reversed(log):
        item = record["item"]
        if item["id"] == who and item["event"] in PHASES:
            item = dict(item)
            item["note"] = "已更正「" + item["event"] + "」" + ("。" + item["note"] if item.get("note") else "")
            item["event"] = "备注"
            item.pop("next", None)
            record["item"] = item
            return
    raise ValueError("没有可更正的初访或追访记录")


def preview_stages(log, docs, rows):
    """Derive the menu label from the same operation used at save time, on copies only."""
    histories = {who: [] for who, row in rows.items()
                 if row["phase"] and not row["stop"] and not row["pending"]}
    for record in log:
        who = record["item"]["id"]
        if who in histories:
            histories[who].append(dict(record))
    for who, entries in histories.items():
        correct_phase(entries, who)
        prior = build(entries, docs)[who]
        rows[who]["previousStage"] = dict(label=prior["label"], time=prior["time"])


def add_event(folder, log, rows, req):
    event = text(req,"event",required=True)
    target = text(req, "id", required=True)
    require(target in rows and event in BRIDGE_EVENTS, "请核对受访者和事件")
    r = rows[target]
    i = dict(id=target, event=event)
    for f in ("via", "note", "next", "when"):
        s = text(req, f, 1200 if f == "note" else 180)
        if s:
            i[f] = s
    if event == "备注":
        require(len(i) > 2, "请填写这次的进展、联系渠道或下一步")
    if event in set(SENT) | STOP | {"恢复", "已核未发", "代转结束"}:
        require(req.get("confirm") is True, "需要本人明确确认这项记录")
        i["ref"] = "手动确认-" + uuid4().hex
    if event in SENT and SENT[event] != r["pending"]:
        issue = check(r, SENT[event])
        require(not issue, issue)
        if event == "已请代转":
            other = text(req,"intermediary",required=True)
            require(other in rows and other != target, "请指定另一位代转人")
            issue = check(rows[other], "代转")
            require(not issue, "请核实代转人。" + issue)
            i["note"] = ("经 " + rows[other]["name"] + " 代转。" + i.get("note", ""))
    if event == "邀约已发" and not r["thread"]:
        via=i.get("via",r["via"]).strip()
        ids=xhs_ids(r,via)
        if ("小红书" in via or "xiaohongshu.com/" in via or not via) and len(ids)==1:
            uid=next(iter(ids))
            if not any(uid in xhs_ids(p) for k,p in rows.items() if k!=target):
                i["thread"]="https://www.xiaohongshu.com/chat/"+uid
                i.setdefault("via","小红书私信")
    if event == "恢复":
        require(r["stop"] == "暂停", "拒访及完成记录需先在对话中核实重开依据")
    commit(folder, log, rows, i)


RECORDINGS = "Library/Application Support/InterviewDeskPlus/Recordings"


def renamed_stores(folder, who, old, new, locks):
    """Local material filed under a person's id and name: research history and recordings."""
    def digest(*identity):
        return hashlib.sha256(json.dumps(list(identity)).encode()).hexdigest()
    history = folder / ".research-history"
    audio = Path.home() / RECORDINGS
    pairs = [(history / (digest(who, old) + ".json"), history / (digest(who, new) + ".json")),
             (audio / digest(str(folder.parent), folder.name, who, old),
              audio / digest(str(folder.parent), folder.name, who, new))]
    result = []
    for source, target in pairs:
        if source.parent.is_symlink() or source.is_symlink() or not source.exists():
            continue
        empty = target.is_dir() and not target.is_symlink() and not any(target.iterdir())
        require(empty or not os.path.lexists(target), "本机已有同名的录音或研究记录，请换一个写法。")
        if source.is_dir():
            # A running transcription holds this lock and still writes to the old folder.
            import fcntl
            fd = os.open(source, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
            locks.append(fd)
            try:
                fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                raise ValueError("这位受访者的录音还在处理，请等它结束再改名。") from None
        result.append((source, target))
    return result


def edit_profile(folder, log, docs, rows, req):
    """Correct how a person was registered. As with a corrected phase, the original
    entry changes in place, so that no progress is invented."""
    who = text(req, "id", required=True)
    require(who in rows, "请核对受访者。")
    row = rows[who]
    name, role, via = text(req, "name", 80, True), text(req, "role", 500), text(req, "via", 500)
    require(not re.search(r"[\x00-\x1f\x7f]", name + role + via), "姓名、身份和渠道不能包含换行或控制字符。")
    require(all(name.casefold() != p["name"].casefold() for k, p in rows.items() if k != who),
            "已有人使用该姓名，请先核对。若为同名，请加机构区分。")
    mine = [record for record in log if record["item"]["id"] == who]

    def holders(key):
        return [record for record in mine if key in record["item"]]

    def put(record, key, value):
        item = dict(record["item"])
        if value:
            item[key] = value
        else:
            item.pop(key, None)
        record["item"] = item

    later = None
    if name != row["name"]:
        for record in holders("name"):
            put(record, "name", name)
    if role != row["role"]:
        if role:
            put((holders("role") or mine[:1])[-1], "role", role)
        else:
            for record in holders("role"):
                put(record, "role", "")
    if via != row["via"]:
        used = holders("via")
        if not used or used[-1] is mine[0]:
            put(mine[0], "via", via)
        else:
            # A channel used in a later contact is history. Add the new one after it.
            require(via, "这个渠道来自之后的进度记录，不能清空，可以改成新的渠道。")
            later = dict(id=who, event="备注", via=via)
    if later:
        log.append(dict(logged=datetime.now().astimezone().isoformat(timespec="seconds"), item=later))
    before = json.dumps(docs, ensure_ascii=False)
    cat = req.get("cat", "")
    require(isinstance(cat, str), "请核对分类。")
    if cat.strip() != docs.get(who, {}).get("cat", ""):
        edit_category(docs, rows, "assign", cat, who=who)
    build(log, docs)
    locks, done = [], []
    try:
        for source, target in renamed_stores(folder, who, row["name"], name, locks) if name != row["name"] else ():
            os.rename(source, target)
            done.append((source, target))
        save(folder / LOG, log)
    except BaseException:
        for source, target in reversed(done):
            os.rename(target, source)
        raise
    finally:
        for fd in locks:
            os.close(fd)
    if json.dumps(docs, ensure_ascii=False) != before:
        save(folder / TEXT, docs)


def commit(folder, log, rows, item):
    apply(rows, item)
    log.append(dict(logged=datetime.now().astimezone().isoformat(timespec="seconds"), item=item))
    save(folder / LOG, log)


def title_of(card, fallback):
    m = re.search(r"^# +(.+)$", card, re.M)
    return m.group(1).strip()[:100] if m else fallback


def pending_drafts(folder, rows):
    inbox = folder / ".suggestions"
    if not inbox.is_dir() or inbox.is_symlink():
        return []
    results = []
    for item in inbox.glob("*.json"):
        if not re.fullmatch(r"[0-9a-f-]{36}", item.stem):
            continue
        try:
            if item.is_symlink() or not item.is_file() or item.stat().st_size > 150000:
                continue
            msg = json.loads(item.read_text(encoding="utf-8"))
            fields = ("id", "tab", "body", "rev", "source", "created")
            if not isinstance(msg,dict) or not all(isinstance(msg.get(k),str) for k in fields):
                continue
            r = rows.get(msg["id"])
            if r and not r["stop"] and msg["tab"] in ("invite", "outline") and msg["body"].strip():
                results.append(dict(token=item.stem, **{k:msg[k] for k in fields}))
        except (OSError, ValueError):
            continue
    return sorted(results, key=lambda r:r["created"], reverse=True)


def update_draft(record, tab, req):
    """Validate and stage one field. The caller decides when to commit the document."""
    draft = text(req, "body", 300000 if tab == "interview" else 70000)
    if tab == "roster":
        require(req.get("body") in ("starred", "deferred", ""), "请核对名单标记")
    only = req.get("formatOnly", False)
    require(isinstance(only, bool), "请核对文字格式操作。")
    require(only or draft or req.get("clear") is True, "清空稿件需再次确认")
    if only:
        require("body" in req and req["body"] == record.get(tab), "资料正文已有变化，请刷新后重新标记。")
    value = req["body"] if draft or only else ""
    key = "formats_" + tab
    if only or "formats" in req or "expectedFormats" in req:
        require(tab in MATERIAL or tab in OUTGOING, "只能为正文设置文字格式。")
        require(isinstance(req.get("expectedFormats"), str)
                and req["expectedFormats"] == record.get(key, ""),
                "文字格式已有变化，请刷新后重新标记。")
        check_formats(req.get("formats"), value, outgoing=tab in OUTGOING)
        if req["formats"]:
            record[key] = req["formats"]
        else:
            record.pop(key, None)
    elif (tab in MATERIAL or tab in OUTGOING) and value != record.get(tab):
        record.pop(key, None)
    if not only and tab in MATERIAL:
        field = "origins_" + tab
        if "origins" in req and value:
            tags = req["origins"]
            count = value.replace("\r\n", "\n").replace("\r", "\n").count("\n") + 1
            require(isinstance(tags, str) and len(tags) == count and re.fullmatch("[mau]+", tags),
                    "资料来源与正文不匹配，请刷新重试")
            record[field] = tags
        elif value != record.get(tab):
            record.pop(field, None)
    if not only:
        record[tab] = value
    return draft


def apply_research(folder, docs, row, changes):
    """Only the five previewed text fields can change, all in a single atomic save."""
    require(isinstance(changes, dict) and changes and changes.keys() <= RESEARCH_TABS,
            "请选择要同步的研究结果。")
    if changes.keys() & {"invite", "outline"}:
        require(not row["stop"], "已停止联系，只能补充内部材料")
        require(not row["pending"], "发送结果待核，请先核实原稿。")
    record = row["drafts"].copy()
    for tab, patch in changes.items():
        require(isinstance(patch, dict) and "body" in patch, "请核对研究结果的正文。")
        fields = {"body"}
        if tab in MATERIAL:
            fields.update(("origins", "formats", "expectedFormats"))
            require("origins" in patch, "请保留资料来源。")
            require(not record.get("formats_" + tab) or "expectedFormats" in patch,
                    "资料已有文字标注，请刷新后重新预览。")
        require(patch.keys() <= fields, "研究结果包含不支持的字段。")
        update_draft(record, tab, patch)
    # Both desktop and phone show the presence of draft text separately from
    # actual progress. Do not synthesize a meeting, message or timeline event.
    docs[row["id"]] = record
    save(folder / TEXT, docs)


def history_turns(turns):
    """Persist only the text used to render research results, never the request packet."""
    error = "深度研究记录格式不正确。"
    require(isinstance(turns, list), error)
    turns = turns[-30:]
    for turn in turns:
        require(isinstance(turn, dict) and set(turn) == {"question", "answer", "sections", "saved"}
                and isinstance(turn["saved"], bool), error)
        sections = turn["sections"]
        require(isinstance(sections, dict) and sections.keys() <= RESEARCH_TABS, error)
        text(turn, "question", 30000, True)
        text(turn, "answer", 150000, True)
        for key in sections:
            text(sections, key, 70000)
        for value in (turn["question"], turn["answer"], *sections.values()):
            require(not re.search(r"data:image/[^,\s]{1,120};base64,", value, re.I), "研究记录仅保存文字。")
    return turns


def research_history(folder, row, req):
    # This directory is excluded from the project revision and from the three
    # files collected by snapshot sync. Never interpret a contact ID as a path.
    directory = folder / ".research-history"
    identity = json.dumps([row["id"], row["name"]]).encode()
    path = directory / (hashlib.sha256(identity).hexdigest() + ".json")
    for entry in (directory, path):
        try:
            info = entry.lstat()
        except FileNotFoundError:
            continue
        regular = stat.S_ISDIR(info.st_mode) if entry == directory else (
            stat.S_ISREG(info.st_mode) and info.st_nlink == 1)
        link = getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT
        require(regular and not link, "请核对本机研究记录的存放位置。")
    if req["op"].strip() == "researchHistory":
        if not path.exists():
            return dict(ok=True, turns=[])
        require(path.stat().st_size <= MAX_HISTORY_BYTES, "研究记录过大，请检查本机文件。")
        return dict(ok=True, turns=history_turns(json.loads(path.read_text(encoding="utf-8"))))
    turns = history_turns(req.get("turns"))
    if not turns:
        path.unlink(missing_ok=True)
    else:
        require(len(json.dumps(turns, ensure_ascii=False, indent=2).encode()) < MAX_HISTORY_BYTES,
                "研究记录过大，请减少保留的轮数。")
        directory.mkdir(mode=0o700, exist_ok=True)
        # Keep local history out of version control even with a custom project root.
        try:
            with (directory / ".gitignore").open("x", encoding="utf-8") as f:
                f.write("*\n")
        except FileExistsError:
            pass
        save(path, turns)
    return dict(ok=True)


XHS_CHAT = re.compile(r"https://www\.xiaohongshu\.com/chat/[a-f0-9]{24}")
XHS_PROFILE = re.compile(r"https://www\.xiaohongshu\.com/user/profile/([a-f0-9]{24})")


def xhs_candidate(folder, log, docs, rows, req):
    """Add a researched candidate. This entry point never updates an existing person."""
    if "scope" in req:
        require(not folder.is_symlink() and req["scope"] == notebook_scope(folder), SEARCH_SCOPE_ERROR)
    allowed = {"op", "project", "rev", "scope", "name", "role", "cat", "profile",
               "channel", "note", "research", "invite", "newCategory"}
    require(not set(req).difference(allowed), "只接受候选人资料和邀约草稿。")
    name = text(req, "name", 80, True)
    profile = text(req, "profile", 120, True)
    match = XHS_PROFILE.fullmatch(profile)
    require(match and not re.search(r"[\x00-\x1f]", name), "请使用公开昵称和不带参数的本人主页。")
    uid = match.group(1)
    for p in rows.values():
        contacts = [p["via"],p["thread"],p["note"],p["drafts"].get("channel","")]
        contacts.extend(h["via"]+" "+h["note"] for h in p["history"])
        require(name.casefold()!=p["name"].casefold() and not any(uid in v.lower() for v in contacts),
                "已有同名或同账号的联系人，请先核对原记录。")
    cat = text(req, "cat", 36, True)
    require(cat in categories(docs) or req.get("newCategory") is True, "请先从选题现有分类中选择受访者类型。")
    extra = text(req, "channel", 1500)
    require(not re.search(r"https?://", extra, re.I), "渠道补充只写文字。把本人主页放在 profile，资料链接放在 research。")
    record = dict(id="p"+uuid4().hex[:10], event="候选", name=name,
                  role=text(req,"role",500,True), via="小红书私信 · "+profile)
    if text(req, "note", 500):
        record["note"] = text(req, "note", 500)
    pid = record["id"]
    edit_category(docs, {pid:record}, "assign", cat, who=pid)
    channel = "小红书本人主页 · "+name+"\n"+profile+("\n\n"+extra if extra else "")
    for tab, body in [("channel",channel),("research",text(req,"research",70000,True)),
                      ("invite",text(req,"invite",70000))]:
        if body:
            body=body.replace("\r\n","\n").replace("\r","\n")
            update_draft(docs[pid], tab, dict(body=body,origins="a"*(1+body.count("\n"))))
    records = [record]
    if docs[pid].get("invite"):
        records.append(dict(id=pid,event="邀约草拟"))
    for event in records:
        apply(rows,event)
        log.append(dict(logged=datetime.now().astimezone().isoformat(timespec="seconds"),item=event))
    save(folder / LOG, log)
    save(folder / TEXT, docs)
    return pid


def add_leads(folder, log, docs, rows, req):
    """Add the search results a reporter picked. All of them, or none."""
    people = req.get("people")
    require(isinstance(people, list) and 0 < len(people) <= 10, "请勾选 1 到 10 位候选人。")
    now = datetime.now().astimezone().isoformat(timespec="seconds")
    added = []
    for person in people:
        require(isinstance(person, dict) and set(person) <= {"name", "role", "note", "cat", "research", "channel"},
                "只接受候选人资料。")
        name = text(person, "name", 80, True)
        record = dict(id="p" + uuid4().hex[:10], event="候选", name=name)
        for key in ("role", "note"):
            if text(person, key, 500):
                record[key] = text(person, key, 500)
        require(not re.search(r"[\x00-\x1f\x7f]", name + record.get("role", "")), "姓名和身份不能包含换行或控制字符。")
        require(all(name.casefold() != p["name"].casefold() for p in rows.values()),
                "「" + name + "」已在名单中，请取消勾选后再试。")
        cat, pid = text(person, "cat", 36), record["id"]
        require(not cat or cat in categories(docs), "分类已变化，请刷新后重新选择。")
        edit_category(docs, {pid: record}, "assign", cat, who=pid)
        for tab in ("research", "channel"):
            body = text(person, tab, 70000).replace("\r\n", "\n").replace("\r", "\n")
            if body:
                update_draft(docs[pid], tab, dict(body=body, origins="a" * (1 + body.count("\n"))))
        apply(rows, record)
        log.append(dict(logged=now, item=record))
        added.append(pid)
    build(log, docs)
    save(folder / LOG, log)
    save(folder / TEXT, docs)
    return added[0]


def awaiting_xhs(row):
    return bool(XHS_CHAT.fullmatch(row["thread"]) and row["invite"] == "已发"
                and not (row["reply"] or row["stop"] or row["pending"] or row["time"] or row["phase"])
                and row["drafts"].get("roster") != "deferred" and row["group"] == "wait")


from watch_config import watch_schedule


def assist_settings(folder, changes=None):
    """Local, per-project preferences, intentionally outside the synchronized drafts."""
    changes = changes or {}
    require(set(changes) <= {"find", "watch", "localWatch"} and all(type(v) is bool for v in changes.values()),
            "请使用开关设置找人或盯回复。")
    directory = Path.home() / "Library/Application Support/InterviewDeskPlus/Assist"
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    error = "本机助手设置异常，请先检查设置文件。"
    meta = directory.lstat()
    require(stat.S_ISDIR(meta.st_mode) and meta.st_uid == os.getuid(), error)
    key = hashlib.sha256(os.fsencode(folder)).hexdigest()
    path = directory / (key + ".json")
    manual = ai_routes({"op": "aiRoutes"})["manual"]
    with project_lock(directory, write=bool(changes)):
        scheduled, until = watch_schedule(folder.name)
        require(not changes.get("localWatch") or not (manual or scheduled), "请先关闭纯手动模式或核对已有定时任务。")
        require(not changes.get("watch") or scheduled, "该选题没有有效的盯回复任务。")
        try:
            info = path.lstat()
        except FileNotFoundError:
            prefs = {"find": False, "watch": scheduled}
        else:
            require(stat.S_ISREG(info.st_mode) and info.st_uid == os.getuid()
                    and not info.st_mode & 0o077 and info.st_size <= 1024, error)
            try:
                prefs = json.loads(path.read_text(encoding="utf-8"))
            except (ValueError, RecursionError):
                raise ValueError(error) from None
            require(isinstance(prefs, dict) and set(prefs) in ({"find", "watch"}, {"find", "watch", "localWatch"})
                    and all(type(v) is bool for v in prefs.values()), error)
        if changes:
            prefs.update(changes)
            save(path, prefs)  # desk.save writes a private temporary file, fsyncs and replaces.
        result = dict(ok=True, project=folder.name, find=prefs["find"],
                      localWatch=not manual and not scheduled and prefs.get("localWatch", False),
                      watch=not manual and scheduled and prefs["watch"], scheduled=scheduled, until=until)
        local = notebook_path(folder, "findResults")
        if not local.is_symlink() and local.is_file():
            result["hasFindResults"] = True
        return result


def notebook_scope(folder):
    # Mac-only. Recreating a deleted topic under the old name must not revive its data.
    info = folder.stat()
    identity = os.fsencode(folder) + b"\0" + str(info.st_ino).encode()
    return hashlib.sha256(identity).hexdigest()


def notebook_path(folder, key):
    name = notebook_scope(folder) + "-" + key + ".json"
    return Path.home() / "Library/Application Support/InterviewDeskPlus/Notebook" / name


def notebook_flags(folder):
    # Presence only. No local notes in normal state, phone snapshots or model packets.
    return {flag: True for key, flag in (("learning", "hasLearning"), ("evidence", "hasEvidence"))
            if notebook_path(folder, key).is_file()}


# Only these fixed technique codes and integer counts may leave a topic.
# In particular, never promote someone's free-text rule or any example wording.
HABIT_TARGETS = frozenset(("经过", "时间线", "钱的去向", "数字口径", "例外", "核实", "选择", "感受", "对照"))
HABIT_KEYS = HABIT_TARGETS.union(("短问", "sceneOpen", "echo", "clarify", "probeNumber", "contrast", "verify", "shortFollow"))
HABIT_TRIGGERS = frozenset(("vague", "amount", "turn", "secondhand", "emotion", "choice", "cost"))
HABIT_SIGNALS = ("added", "edited", "spoken", "extra")


def habit_profile(folder, req):
    require(req.get("project") == folder.name and set(req) == {"op", "project", "key"},
            "跨选题问法仅供读取。请在对应的采访里修改问法。")

    def approved(items):
        if not isinstance(items, list):
            return set()
        return {s for s in items if isinstance(s, str) and s in HABIT_KEYS}

    def approved_links(items, focus):
        if not isinstance(items, list):
            return set()
        return {(pair[0], pair[1]) for pair in items
                if isinstance(pair, list) and len(pair) == 2 and all(isinstance(s, str) for s in pair)
                and pair[0] in HABIT_TRIGGERS and pair[1] in HABIT_TARGETS and pair[1] in focus}

    counts, links = {}, {}
    people = projects = 0
    root = folder.parent
    # Like project_trash, take the root lock before an individual topic lock.
    # Recompute on demand so withdrawing consent or deleting a topic takes
    # effect without keeping a second copy of anyone's data.
    with project_lock(root, write=False):
        names = project_names(root)
        require(folder.name in names, "选题列表已变化，请刷新后再试。")
        for name in names:
            try:
                topic = child(root, name)
                if topic.stat().st_uid != os.getuid() or any((topic / f).is_symlink() for f in (CARD, LOG, TEXT)):
                    continue
                path = notebook_path(topic, "learning")
                if path.lstat().st_nlink != 1 or path.parent.parent.is_symlink():
                    continue
                book = notebook(topic, {"op": "deskLocal", "key": "learning", "project": name})["value"]
            except (OSError, ValueError):
                # Missing, unreadable or malformed notebooks contribute nothing.
                continue
            rows = book.get("people")
            if not isinstance(rows, dict):
                continue
            seen, seen_links = set(), set()
            for pid, row in rows.items():
                if not pid.strip() or not isinstance(row, dict) or row.get("share") is not True:
                    continue
                focus = approved(row.get("focus"))
                if not focus:
                    continue
                people += 1
                for key in sorted(focus):
                    if key not in counts:
                        counts[key] = dict.fromkeys(("people", "projects", *HABIT_SIGNALS), 0)
                    counts[key]["people"] += 1
                    counts[key]["projects"] += int(key not in seen)
                seen.update(focus)
                signals = row.get("signals")
                if isinstance(signals, dict):
                    for source in HABIT_SIGNALS:
                        for key in focus & approved(signals.get(source)):
                            counts[key][source] += 1
                for pair in approved_links(row.get("links"), focus):
                    if pair not in links:
                        links[pair] = dict(trigger=pair[0], target=pair[1], people=0, projects=0)
                    links[pair]["people"] += 1
                    links[pair]["projects"] += int(pair not in seen_links)
                    seen_links.add(pair)
            projects += int(bool(seen))
    value = dict(people=people, projects=projects, counts=counts)
    repeated = [link for link in links.values() if link["people"] >= 2]
    if repeated:
        value["links"] = sorted(repeated, key=lambda r: (-r["people"], -r["projects"], r["trigger"], r["target"]))
    return dict(ok=True, project=folder.name, version="", value=value)


SEARCH_SCOPE_ERROR = "选题已变化，请重新打开找人页面。"
PUBLIC_NOTE = re.compile(r"https://www\.xiaohongshu\.com/explore/[0-9a-f]{24}")
CONTACT_STATES = ("entry", "restricted", "declined", "none")
# Keep the public reader's contact and credential exclusions at the local
# storage boundary too. Only canonical note links are allowed outside text.
PRIVATE_MARKER = re.compile(
    r"[@✉📧📩📮☎📞📱💌🛰🧣🔗?&=]|https?:|www\.|[a-z0-9]\.(?:com|cn|io|net|org|co|me|xyz|app)(?![a-z0-9])"
    r"|token|xsec|sessionid|cookie|bearer|apikey|password:|[a-z0-9]{24,}"
    r"|微[信芯❤]|加[我v薇微]|私信|私聊|私我|邮箱|邮件|电邮|联系|电话|手机[号码]|小红书号|红薯号|公众号|商务"
    r"|加群|企微|wechat|e?mail:|(?:qq|vx|wx|v信|v号|薇信|绿泡泡|小绿书)(?:[:a-z0-9]|$)", re.I)


def check_find_results(value):
    """Validate the same narrow public projection on both save and reload."""
    error = "找人结果格式异常或含有非公开信息，未保存或导入。"

    def safe(s, limit):
        if not (type(s) is str and 0 < len(s) <= limit and s == s.strip() and
                not re.search(r"[\x00-\x1f\x7f-\x9f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ud800-\udfff\ufeff]", s)):
            return False
        compact = re.sub(r"[\s·_()-]", "", unicodedata.normalize("NFKC", s.rstrip("？?")))
        return not PRIVATE_MARKER.search(compact) and not re.search(
            r"[\d零〇一二三四五六七八九壹贰叁肆伍陆柒捌玖幺]{6}", re.sub(r"[.,、/]", "", compact))

    def terms(items):
        return type(items) is list and 1 <= len(items) <= 8 and all(safe(s, 80) for s in items)

    if value == {}:
        return
    require(type(value) is dict and set(value) == {"terms", "done", "at", "records"} and terms(value["terms"])
            and type(value["done"]) is int and 0 <= value["done"] <= len(value["terms"])
            and type(value["at"]) is int and 0 <= value["at"] <= 8_640_000_000_000_000
            and type(value["records"]) is list and len(value["records"]) <= 1000, error)
    seen = set()
    for row in value["records"]:
        require(type(row) is dict and set(row) - {"contact"} == {"uid", "name", "titles", "links", "terms", "skipped"}
                and ("contact" not in row or row["contact"] in CONTACT_STATES), error)
        uid, titles, links = row["uid"], row["titles"], row["links"]
        require(type(uid) is str and re.fullmatch("[0-9a-f]{24}", uid) and uid not in seen
                and safe(row["name"], 48) and terms(row["terms"]) and type(row["skipped"]) is bool
                and type(titles) is list and len(titles) <= 3 and all(safe(s, 80) for s in titles)
                and type(links) is list and len(links) <= len(titles)
                and all(type(s) is str and PUBLIC_NOTE.fullmatch(s) for s in links), error)
        seen.add(uid)


def notebook(folder, req):
    key = req.get("key")
    if key == "habits":
        return habit_profile(folder, req)
    review = key == "findResults"
    writing = "value" in req
    fields = {"op", "project", "key"}
    if writing or not review:
        fields.update(("version", "value"))
    if review and writing:
        fields.add("scope")
    require(req.get("project") == folder.name and key in ("learning", "evidence", "findResults")
            and set(req) <= fields, "请核对本机资料的选题与类型。")
    error = "本机资料格式或权限有变化，请检查文件后再试。"
    cap = 12 * 1024 * 1024
    with project_lock(folder, write=writing):
        require(folder.is_dir(), "请重新打开选题。")
        path = notebook_path(folder, key)
        if review:
            scope = notebook_scope(folder)
            require(not folder.is_symlink() and not path.parent.parent.is_symlink(), error)
            if writing:
                require(req.get("scope") == scope, SEARCH_SCOPE_ERROR)
        if writing:
            path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        if path.parent.exists() or path.parent.is_symlink():
            meta = path.parent.lstat()
            require(stat.S_ISDIR(meta.st_mode) and meta.st_uid == os.getuid() and not meta.st_mode & 0o077, error)
        try:
            meta = path.lstat()
        except FileNotFoundError:
            value, version = {}, ""
        else:
            require(stat.S_ISREG(meta.st_mode) and meta.st_uid == os.getuid() and (not review or meta.st_nlink == 1)
                    and not meta.st_mode & 0o077 and meta.st_size <= cap, error)
            raw = path.read_bytes()
            version = hashlib.sha256(raw).hexdigest()
            try:
                value = json.loads(raw)
                require(isinstance(value, dict), error)
            except (RecursionError, ValueError):
                raise ValueError(error) from None
        if review and not writing:
            check_find_results(value)
        if writing:
            require(req.get("version") == version, "这份本机资料已在别处修改。请先保留手上的文字，重新打开核对。")
            value = req["value"]
            require(isinstance(value, dict), error)
            if review:
                check_find_results(value)
            try:
                size = len(json.dumps(value, ensure_ascii=False, allow_nan=False, indent=2).encode())
            except (RecursionError, ValueError):
                raise ValueError(error) from None
            require(size <= cap, "本机资料超过 12 MB，请精简摘录或对照样本。")
            if not value:
                if version:
                    path.unlink()
                version = ""
            else:
                save(path, value)
                version = hashlib.sha256(path.read_bytes()).hexdigest()
        result = dict(ok=True, project=folder.name, version=version)
        if not writing:
            result["value"] = value
            if review:
                result["scope"] = scope
        return result


def deep_layout(folder, req):
    """Which documents are open side by side. Geometry only, kept on this Mac, never synchronized."""
    directory = Path.home() / "Library/Application Support/InterviewDeskPlus/Deep"
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    meta = directory.lstat()
    require(stat.S_ISDIR(meta.st_mode) and meta.st_uid == os.getuid(), "请检查本机的窗口布局目录。")
    path = directory / (hashlib.sha256(os.fsencode(folder)).hexdigest() + ".json")
    if "look" in req:
        look = req["look"]
        require(isinstance(look, dict) and look.get("effect") in ("auto", "random", "off", "season", "spring", "summer",
                    "autumn", "winter", "night", "beach", "pond", "garden", "light", "stars", "cat", "doze", "claw",
                    "rain", "train", "seat", "laundry", "ocean", "forest", "ants", "plane", "spider", "vine", "windows",
                    "talk", "circus")
                and look.get("when") in ("idle", "always"), "请重新选择特效。")
        shade, where, plain = look.get("shade", 0), look.get("where", ""), look.get("plain", False)
        require(type(plain) is bool, "请重新选择色卡。")
        require(type(shade) is int and -5 <= shade <= 5, "请重新选择深浅。")
        require(isinstance(where, str) and len(where) <= 200 and where.isprintable(), "请重新选择特效放在哪一栏。")
        deck = look.get("deck", "bird")
        require(deck in ("bird", "mucha"), "请重新选择塔罗牌。")
        # The usual deck goes without saying.
        save(directory / "look.json", dict(effect=look["effect"], when=look["when"], shade=shade, where=where, plain=plain,
                                           **({} if deck == "bird" else {"deck": deck})))
        return dict(ok=True, project=folder.name)
    if "value" in req:
        value = req["value"]
        require(isinstance(value, dict) and set(value) <= {"docs", "cols", "rows"}
                and all(isinstance(v, list) and len(v) <= 5 for v in value.values())
                and len(json.dumps(value)) <= 4096, "窗口布局格式不正确。")
        save(path, value)
        return dict(ok=True, project=folder.name)
    def stored(item):
        # An unreadable arrangement is not worth an error. Start with a fresh one.
        try:
            info = item.lstat()
            require(stat.S_ISREG(info.st_mode) and info.st_uid == os.getuid() and info.st_size <= 8192, "")
            value = json.loads(item.read_text(encoding="utf-8"))
        except (OSError, ValueError, RecursionError):
            return None
        return value if isinstance(value, dict) else None
    look = stored(directory / "look.json") or {}
    # A retired, explicitly chosen effect should stay quiet, even on an older card.
    if look.get("effect") == "paw":
        look = {**look, "effect": "off", "plain": look.get("plain", False)}
    if "plain" not in look:  # Written before 1.31. What was switched off stays off, all others start with 自动.
        off = "off" in (look.get("season"), look.get("when"))
        look = {"effect": "off" if off else "auto", "shade": look.get("shade", 0)}
    return dict(ok=True, project=folder.name, value=stored(path), look=look)


def xhs_watch_check(folder, req):
    # Slow pages sometimes miss Chrome's initial load deadline. Only this read-only
    # operation gets one retry, with a fresh check of the switch, rev and recipient.
    result = _xhs_watch_once(folder, req)
    if result["code"] == "timeout":
        return _xhs_watch_once(folder, req)
    return result


def _xhs_watch_once(folder, req):
    """Read one eligible thread. Never take a message body or dispatch authorization."""
    import time
    import xhs_transport
    local = req.get("op") == "xhsLocalCheck"
    fields = {"op", "project", "id", "thread", "rev"}
    if local:
        require(set(req) == fields | {"mode"} and req["mode"] in ("once", "hourly"), "请确认本次检查方式。")
    else:
        require(set(req) <= fields, "仅接受已绑定的原会话。")
    pid = text(req, "id", required=True)
    with project_lock(folder, write=False):
        log, docs, _, rev = read(folder)
        require(req.get("rev", rev) == rev, "请重新读取待回复名单。")
        rows = build(log, docs)
        p = rows.get(pid)
        require(p and awaiting_xhs(p) and p["thread"] == req.get("thread")
                and sum(r["thread"] == p["thread"] for r in rows.values()) == 1,
                "请核对正在等回复的已发邀约和原会话。")
        uid = p["thread"].rsplit("/", 1)[1]
        body = p["drafts"].get("invite", "")
        # An explicitly recorded current nickname is useful for read-only matching only.
        aliases = re.findall(r"^现昵称「([^「」\x00-\x1f]{1,80})」｜小红书号[ \t]+\S+",
                             p["drafts"].get("channel", ""), re.MULTILINE)
        nickname = aliases[0].strip() if len(aliases) == 1 else p["name"]
        # Minimize what reaches the extension. A short or unmatched anchor cannot imply quiet.
        anchor = body.strip()[:96] if isinstance(body, str) else ""
        if local:
            require(not ai_routes({"op":"aiRoutes"})["manual"], "纯手动模式已暂停检查。")
            if req["mode"] == "hourly":
                require(assist_settings(folder)["localWatch"], "已暂停本机检查。")
        else:
            require(assist_settings(folder)["watch"], "此选题已暂停或未启用盯回复。")
    if len("".join(anchor.split())) < 12 or not nickname.strip():
        return dict(ok=True, code="review")
    try:
        account = xhs_account()
        if account == uid:
            return dict(ok=True, code="account")
        result = xhs_transport.request(dict(op="watch", account=account, name=nickname, uid=uid,
                                            body=anchor, expires=time.time()+22), timeout=24)
    except (xhs_transport.TransportError, ValueError):
        return dict(ok=True, code="offline")
    code = result.get("code") if isinstance(result, dict) else None
    if code not in ("quiet", "review", "invalid", "page", "verify", "login", "account",
                    "target", "blocked", "expired", "tab_changed", "unmatched", "offline",
                    "no_window", "busy", "timeout") or result.get("status", "not_sent") != "not_sent":
        code = "review"
    return dict(ok=True, code=code)


def xhs_receipt(folder, log, rows, req):
    """Write one verified event. Never connect to a browser or send a message."""
    pid = text(req, "id", required=True)
    thread = text(req, "thread", required=True)
    require(pid in rows and XHS_CHAT.fullmatch(thread), "请核对联系人和小红书会话。")
    row = rows[pid]
    require(not row["thread"] or row["thread"] == thread, "原记录绑定了另一会话，请核查。")
    require(not any(r["id"] != pid and r["thread"] == thread for r in rows.values()),
            "此会话已关联其他联系人，请先核对原记录。")
    uid = thread.rsplit("/", 1)[1]
    if req["op"] in ("xhsSent","xhsBind"):
        body = req.get("body")
        require(req.get("confirm") is True, "请先确认官网中已发出。")
        allowed = set(re.findall(r'https://(?:www\.)?xiaohongshu\.com/(?:user/profile|chat)/([a-fA-F0-9]{24})(?![a-fA-F0-9])',
                                 row["drafts"].get("channel","")+" "+row["via"]))
        require(not allowed or uid in {x.lower() for x in allowed}, "聊天和已存的主页账号不一致，请先核对。")
        if req["op"] == "xhsBind" and row["invite"] == "已发":
            require(not row["thread"] and not row["stop"] and not row["reply"] and
                    not row["pending"] and row["group"] == "wait" and row["drafts"].get("roster") != "deferred",
                    "只能关联尚未绑定且正在等回复的邀约。")
            commit(folder, log, rows, dict(id=pid, thread=thread, via="小红书私信", event="备注",
                    ref="xhs:"+uid+":linked",next="等小红书回复"))
            return
        if req["op"] == "xhsSent":
            require(isinstance(body, str) and body.strip() and body == row["drafts"].get("invite"),
                    "约访稿发生变化，请核对实际发送内容。")
        issue = check(row, "邀约")
        require(not issue and not row["follow"] and row["drafts"].get("roster") != "deferred",
                issue or "这位联系人已暂缓或有跟进记录。")
        item = dict(id=pid, thread=thread, via="小红书私信", event="邀约已发",
                    ref="xhs:"+uid+":confirmed:"+uuid4().hex,
                    next="等小红书回复")
    else:
        require(awaiting_xhs(row), "已暂停跟踪或更新过回复，请先核对原会话。")
        event = text(req, "event", required=True)
        require(event in ("收到回复","索要访纲","同意采访","拒访"), "请核对对方的实际回复。")
        mark = text(req, "message", 96, True)
        require(re.fullmatch(r"[A-Za-z0-9:_-]+", mark), "请用稳定的消息标识去重。")
        ref = "xhs:"+uid+":in:"+mark
        require(not any(e["item"].get("ref") == ref for e in log), "已同步这条回复。")
        item = dict(id=pid, thread=thread, via="小红书私信", event=event,
                    ref=ref, note=text(req, "note", 240, True))
    commit(folder, log, rows, item)


XHS_ID = re.compile(r'https://(?:www\.)?xiaohongshu\.com/(?:user/profile|chat)/([a-f0-9]{24})(?![\w/-])',re.I)


def xhs_ids(row, via=""):
    return {s.lower() for s in XHS_ID.findall("\n".join([via,row["via"],row["drafts"].get("channel",""),row["thread"]]))}


def xhs_account():
    config=Path.home()/"Library/Application Support/InterviewDeskPlus/小红书助手/account.txt"
    try:
        meta=config.lstat()
        require(stat.S_ISREG(meta.st_mode) and meta.st_uid==os.getuid() and not meta.st_mode&0o077, "请核对发件账号配置。")
        uid=config.read_text().strip()
        require(re.fullmatch("[a-f0-9]{24}",uid),"请先核对采访账号。")
        return uid
    except OSError:
        raise ValueError("没有找到已核对的小红书发件账号。") from None


def xhs_status():
    import xhs_transport
    try:
        xhs_account()
        reply=xhs_transport.request({"op":"ping"},timeout=2)
        ready=reply.get("connected") is True
        reader=ready and reply.get("publicReader") is True
    except (xhs_transport.TransportError,ValueError):
        ready=reader=False
    return dict(ok=True,connected=ready,publicReader=reader,reason="已连接 Chrome。发送前会核对登录账号。" if ready else
                "尚未连接。请打开常用 Chrome 窗口并启用「采访台增强版 · 小红书约访」扩展。")


def xhs_dispatch(folder, req):
    import xhs_transport
    from contextlib import ExitStack
    import time
    # Never persist an outbound queue. An expired, disconnected or ambiguous job cannot be retried.
    pid=text(req,"id",required=True)
    thread=text(req,"thread",required=True)
    body=req.get("body")
    require(req.get("confirm") is True and XHS_CHAT.fullmatch(thread),"请核对收件人并确认发送。")
    require(isinstance(body,str) and body.strip() and len(body)<=70000,"请核对邀约正文。")
    uid=thread.rsplit("/",1)[1]
    account=xhs_account()
    require(uid!=account,"不能向采访账号自己发邀约。")
    def validate():
        log,docs,_,rev=read(folder)
        require(rev==req.get("rev"),"记录或邀约已有更新，请刷新后再审核。")
        rows=build(log,docs)
        require(pid in rows,"没有找到收件人。")
        p=rows[pid]
        problem=check(p,"邀约")
        require(not problem and not p["follow"] and p["drafts"].get("roster")!="deferred",problem or "已有进展或暂缓联系。")
        require(p["drafts"].get("invite")==body,"请核对最新稿件。")
        require(not p["thread"] or p["thread"]==thread,"原记录已关联另一会话。")
        allowed=xhs_ids(p)
        require(not allowed or uid in allowed,"与已存小红书账号不符。")
        require(not any(uid in xhs_ids(r) for k,r in rows.items() if k!=pid),"小红书账号已在其他联系人记录中，先核对原会话。")
        return log,rows
    with project_lock(folder,write=False):
        _,first=validate()
        name=first[pid]["name"]
    reasons={"offline":"Chrome 扩展未连接。","login":"小红书登录已失效。","verify":"小红书要求安全验证。",
             "existing":"这个会话已有消息，已停止首次邀约。","draft":"会话已有草稿或输入框发生变化。",
             "account":"Chrome 中的登录账号与绑定账号不符。","target":"聊天页的昵称或账号与联系人不符。",
             "page":"未能核实页面、收件人或输入框。","no_window":"请先打开已登录的普通 Chrome 窗口。",
             "tab_changed":"后台标签被切换或关闭。","blocked":"当前不允许发送。","busy":"上一条仍在处理。",
             "timeout":"等待会话超时。","expired":"本次确认已过期。","stale":"最新资料或进度已变化。"}
    def result(status,code):
        return dict(ok=True,status=status,code=code,reason="" if status=="sent" else
                    "无法从原会话核实是否发出，已暂停，勿重发。" if status=="pending" else
                    reasons.get(code,"未能完成发信前核对。"))
    token="xhs:"+uid+":out:"+uuid4().hex
    expires=time.time()+38
    ledger=None
    denied=False
    with ExitStack() as locks:
        def authorize():
            nonlocal ledger,denied
            if ledger is not None or denied:return False
            denied=True
            locks.enter_context(project_lock(folder,write=True))
            log,rows=validate()
            if time.time()>=expires-2 or xhs_account()!=account:return False
            # A crash from here on leaves a visible, durable hold. No future action can replay this send.
            commit(folder,log,rows,dict(id=pid,event="发送待核",action="邀约",ref=token,
                                     via="小红书私信",thread=thread,next="先核对原会话，切勿重发"))
            ledger=log,rows
            denied=False
            return True
        try:
            response=xhs_transport.request(dict(op="dispatch",account=account,uid=uid,name=name,body=body,expires=expires),
                                           timeout=40,authorize=authorize)
        except xhs_transport.TransportError:
            response={"status":"pending","code":"unknown"} if ledger else {"status":"not_sent","code":"offline"}
        if denied:return result("not_sent","stale")
        status=response.get("status")
        code=response.get("code","unknown")
        if ledger is None:
            return result("not_sent",code if status=="not_sent" else "blocked")
        log,rows=ledger
        if status=="sent" and code=="verified":
            commit(folder,log,rows,dict(id=pid,event="邀约已发",thread=thread,ref=token+":verified",
                                      via="小红书私信",next="等小红书回复"))
            return result("sent","verified")
        if status=="not_sent" and code in {"draft","invalid","blocked","expired","target","account","login","verify","existing","tab_changed","loading"}:
            commit(folder,log,rows,dict(id=pid,event="已核未发",ref=token+":aborted",
                                      next="核对原对话后再决定是否联系"))
            return result("not_sent",code)
        return result("pending","unknown")




def ai_routes(req):
    """Local preferences only. Neither credentials nor prompts belong in this file."""
    defaults = dict(manual=False, rank="auto", draft="auto", outline="codex",
                    chat="codex", recording="codex")
    providers = {"codex", "claude", "deepseek", "kimi", "doubao", "qwen"}

    def valid(values):
        if type(values) is not dict or not values.keys() <= defaults.keys():
            return False
        for key, value in values.items():
            if key == "manual":
                if type(value) is not bool:
                    return False
            elif not (isinstance(value, str) and
                      (value in providers or key in ("rank", "draft") and value == "auto"
                       or key == "recording" and value == "none")):
                return False
        return True

    changes = {k: v for k, v in req.items() if k != "op"}
    require(valid(changes), "请重新选择工作模式和模型。")
    directory = Path.home()/"Library/Application Support/InterviewDeskPlus/Assist"
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    info = directory.lstat()
    require(stat.S_ISDIR(info.st_mode) and info.st_uid == os.getuid(), "请核对本机助手目录。")
    path = directory/"public-models.json"
    error = "无法读取本机工作模式，请核对模型设置文件。"
    with project_lock(directory, write=bool(changes)):
        routes = defaults.copy()
        if path.exists() or path.is_symlink():
            info = path.lstat()
            require(stat.S_ISREG(info.st_mode) and info.st_uid == os.getuid() and info.st_size <= 1024, error)
            try:
                old = json.loads(path.read_text(encoding="utf-8"))
            except (ValueError, RecursionError):
                raise ValueError(error) from None
            # Upgrade existing rank/draft preferences without rewriting on read.
            require(valid(old) and (old.keys() == {"rank", "draft"} or old.keys() == defaults.keys()), error)
            routes.update(old)
        if changes:
            routes.update(changes)
            save(path, routes)
        return dict(ok=True, **routes)


def public_lookup(folder, req):
    """Only read the official public search or profile with the already bound Chrome account."""
    import time, xhs_transport
    profile = req["op"]=="publicProfile"
    field="uid" if profile else "query"
    require(set(req)-{"scope"}=={"op","project",field}, "仅接受检索词或本人主页编号。")

    def check_scope():
        if "scope" in req:
            require(folder.is_dir() and not folder.is_symlink() and req["scope"] == notebook_scope(folder),
                    SEARCH_SCOPE_ERROR)

    check_scope()
    value = text(req,field,24 if profile else 80,True)
    if profile:
        require(re.fullmatch("[0-9a-f]{24}",value),"请填写本人小红书主页。")
    else:
        require(not re.search(r"[\x00-\x1f\x7f@?&=]|https?://|[0-9]{7,}",value,re.I),"请用简短的公开关键词，勿输入联系方式。")
    require(assist_settings(folder)["find"],"请在名单下方开启「帮我找人」。")
    account=xhs_account()
    require(value!=account,"请使用受访者的公开主页。")
    try:
        result=xhs_transport.request(dict(op=req["op"],account=account,expires=time.time()+25,**{field:value}),timeout=27)
    except xhs_transport.TransportError:
        raise ValueError("Chrome 未连接或检查超时。请先确认扩展已运行。") from None
    check_scope()
    require(isinstance(result,dict) and result.get("status")=="not_sent","没有收到只读结果。")
    code=result.get("code")
    messages={"invalid":"请检查搜索词，去掉联系方式或链接，或在 Chrome 重新加载小红书扩展。",
              "login":"请先在 Chrome 登录小红书。","account":"请核对当前 Chrome 使用的小红书账号。",
              "verify":"小红书需要你在 Chrome 完成验证。","no_window":"请先打开常用的 Chrome 窗口。",
              "target":"未核实本人账号，请手动检查该主页。","busy":"扩展正在执行其他任务，稍后再试。",
              "tab_changed":"小红书后台页被打开、移动或关闭，已停止读取。重试时请让新标签页留在后台。",
              "page_changed":"小红书跳转到了其他页面，已停止读取。请在 Chrome 核对页面后重试。",
              "blocked":"小红书页面有弹窗、笔记详情或私信窗口。请在 Chrome 关闭遮挡后重试。",
              "account_missing":"页面上没有找到可核对的「我」入口，请在 Chrome 检查小红书登录状态。",
              "profile_missing":"没有识别出作者主页的姓名，请在 Chrome 核对主页。",
              "cards_missing":"没有加载出搜索结果，请在 Chrome 确认小红书能正常显示笔记。",
              "authors_missing":"搜到了笔记，但没有可核实的作者和标题，请换一组搜索词。",
              "header_missing":"小红书页头结构有变化，无法确认页面是否被遮挡。",
              "page":"小红书页面读取中断，请检查扩展是否能访问该页面。",
              "expired":"本次读取超时，请检查小红书能否正常打开。",
              "timeout":"小红书页面加载超时，请稍后重试。"}
    if code in ("tab_changed","blocked"):
        # An already running Chrome worker may still use the old URL or overlay check.
        try:
            version=xhs_transport.request({"op":"ping"},timeout=2).get("version","")
        except (xhs_transport.TransportError,AttributeError):
            version=""
        if version in ("1.2.0","1.2.1") or (code=="blocked" and version=="1.2.2"):
            messages[code]="Chrome 仍在使用旧版扩展。请在 chrome://extensions 重新加载「采访台增强版 · 小红书约访」后再试。"
    require(code=="public_ok",messages.get(code,"没能读取可核实的公开信息。请检查登录状态或改用公开网页检索。"))
    items=result.get("items")
    require(isinstance(items,list) and (len(items)==1 if profile else len(items)<=8),"公开结果数量异常。")
    out=[]
    def clean(s,n):
        require(type(s) is str and len(s)<=n and not re.search(r"[\x00-\x1f\x7f@]|https?://|[0-9]{7,}|xsec_token",s,re.I),"返回内容疑似包含联系方式或额外字段，未导入。")
        return s.strip()
    seen=set()
    for item in items:
        require(type(item) is dict,"未能核实名单。")
        uid=item.get("uid")
        require(type(uid) is str and re.fullmatch("[0-9a-f]{24}",uid) and uid!=account and uid not in seen and (not profile or uid==value),"未能核实主页。")
        seen.add(uid)
        name=clean(item.get("name"),48)
        bio=clean(item.get("bio",""),160)
        titles=item.get("titles")
        links=item.get("links")
        require(name and isinstance(titles,list) and len(titles)<=(6 if profile else 3) and
                isinstance(links,list) and len(links)<=len(titles) and
                all(isinstance(s,str) and PUBLIC_NOTE.fullmatch(s) for s in links),"请直接核对原帖。")
        card=dict(uid=uid,name=name,bio=bio,links=links,titles=[clean(s,80) for s in titles])
        if "contact" in item:
            require(item["contact"] in CONTACT_STATES, "无法确认公开联系入口，请直接核对主页。")
            card["contact"]=item["contact"]
        out.append(card)
    require(assist_settings(folder)["find"], "已关闭找人，本次结果不再使用。")
    return dict(ok=True,items=out)


def project_names(root):
    return sorted(p.name for p in root.iterdir() if not p.name.startswith(".") and not p.is_symlink()
                  and p.is_dir() and ((p / LOG).is_file() or (p / CARD).is_file())) if root.is_dir() else []


def project_bin(root):
    folder = root / ".最近删除"
    if os.path.lexists(folder):
        info = folder.lstat()
        require(stat.S_ISDIR(info.st_mode) and info.st_uid == os.getuid() and not info.st_mode & 0o077,
                "请检查本机「最近删除」目录及其权限。")
    return folder


def deleted_version(folder):
    # Listing the bin never needs to read a deleted interview. Include the
    # directory change time so a later deletion gets a fresh restore token.
    stamps = [folder.name]
    for path in (folder, folder / LOG, folder / TEXT, folder / CARD):
        if not os.path.lexists(path):
            stamps.append(None)
            continue
        meta = path.lstat()
        require(stat.S_ISDIR(meta.st_mode) if path == folder else stat.S_ISREG(meta.st_mode),
                "选题文件类型异常，请检查原目录。")
        stamps.append((meta.st_dev, meta.st_ino, meta.st_size, meta.st_mtime_ns, meta.st_ctime_ns))
    return hashlib.sha256(repr(stamps).encode()).hexdigest()


def project_trash(root, req):
    require(req["op"] in ("deletedProjects", "trashProject", "restoreProject"), "请核对选题操作。")
    listing = req["op"] == "deletedProjects"
    if not root.is_dir():
        require(listing, "没有找到该选题，请刷新列表。")
        return dict(ok=True, deleted=[])
    # Match the root -> project lock order used by device sync. Both moves
    # stay on one volume and preserve drafts, history and auxiliary files.
    with project_lock(root, write=not listing):
        trash = project_bin(root)
        if listing:
            return dict(ok=True, deleted=[dict(project=name, rev=deleted_version(child(trash, name)))
                                          for name in project_names(trash)])
        name = text(req, "project", 100, True)
        require(req["project"] == name and set(req) == {"op", "project", "rev"}, "请明确选择要操作的选题。")
        removing = req["op"] == "trashProject"
        active, deleted = child(root, name), child(trash, name)
        source, target = (active, deleted) if removing else (deleted, active)
        require(name in project_names(source.parent), "选题列表已变化，请刷新后再试。")
        with project_lock(source, write=True):
            require(not os.path.lexists(target), "已有同名选题，未覆盖任何内容。")
            revision = read(source)[3] if removing else deleted_version(source)
            require(req["rev"] == revision, "选题已有更新，请刷新后重新确认。")
            if removing:
                trash.mkdir(mode=0o700, exist_ok=True)
                assist_settings(active, dict(find=False, watch=False, localWatch=False))
            source.rename(target)
            return dict(ok=True)


def run(root, req):
    require(isinstance(req,dict), "请输入一项操作")
    op = text(req, "op") or "plan"
    if op=="xhsStatus":return xhs_status()
    if op=="aiRoutes":return ai_routes(req)
    if op in ("deletedProjects", "trashProject", "restoreProject"):
        require(not root.expanduser().is_symlink(), "请检查采访工作目录。")
        return project_trash(root.expanduser().resolve(), req)
    require(op in EDIT + HISTORY + ("state", "plan", "xhsInbox", "xhsCatalog", "xhsDispatch", "xhsProbe", "assistSettings", "xhsWatchCheck", "xhsLocalCheck", "publicSearch", "publicProfile", "deepLayout", "deskLocal"), "不支持此操作，采访台不代发消息")
    root = root.expanduser().resolve()
    if op == "new":
        root.mkdir(mode=0o700, parents=True, exist_ok=True)
    projects = project_names(root)
    name = text(req,"project",100) or (projects[0] if projects and op != "new" else "")
    if not name and op in ("plan","state"):
        return dict(ok=True,projects=projects,project="",people=[],rev="",card="",links=[],categories=[],sticky="")
    folder = child(root, name)
    if op == "new":
        card = text(req,"card",50000) or "# " + name
        with project_lock(root, write=True):
            require(not os.path.lexists(folder), "已有同名选题，请换一个短名")
            require(not os.path.lexists(project_bin(root) / name), "同名选题仍在「最近删除」中，请恢复或更换短名。")
            folder.mkdir(mode=0o700)
            (folder/CARD).write_text(card + "\n", encoding="utf-8")
            projects.append(name)
    require(folder.is_dir() and name in projects, "没有找到该选题，请刷新列表")
    if op == "deskLocal":
        return notebook(folder, req)
    if op == "deepLayout":
        require(req.get("project") == name, "请指定选题。")
        return deep_layout(folder, req)
    if op in ("publicSearch","publicProfile"):
        require(req.get("project")==name,"请指定选题。")
        return public_lookup(folder,req)
    if op in ("assistSettings", "xhsWatchCheck", "xhsLocalCheck"):
        require(req.get("project") == name, "请指定选题。")
        if op == "assistSettings":
            with project_lock(folder, write=False):
                require(folder.is_dir(), "选题已变化，请刷新列表。")
                return assist_settings(folder, {k:v for k,v in req.items() if k not in ("op","project","rev")})
        # A check in the open app has a 30s bridge deadline. Do not retry it silently.
        if op == "xhsLocalCheck":
            return _xhs_watch_once(folder, req)
        return xhs_watch_check(folder, req)
    if op=="xhsProbe":
        import time,xhs_transport
        require(req.get("project")==name,"请指定选题。")
        with project_lock(folder,write=False):
            log,docs,_,_=read(folder)
            p=build(log,docs).get(text(req,"id",required=True))
            require(p and p["thread"]==req.get("thread") and XHS_CHAT.fullmatch(p["thread"]),"请确认原会话。")
        try:
            result=xhs_transport.request(dict(op="check",account=xhs_account(),uid=p["thread"].split("/")[-1],
                                            name=p["name"],body="",expires=time.time()+22),timeout=24)
        except (xhs_transport.TransportError,ValueError):
            result={"code":"offline"}
        code=result.get("code","unknown")
        ready=code in ("existing","ready","draft")
        reasons={"offline":"扩展未连接。请在常用 Chrome 中启用开发者模式，选择「加载已解压的扩展程序」，选中下方的 Chrome 文件夹。",
                 "login":"需要在 Chrome 重新登录小红书。","verify":"请在 Chrome 完成小红书验证。",
                 "account":"登录的账号有变化，请核对。","target":"请核对联系人姓名和小红书昵称是否一致。",
                 "no_window":"请打开常用 Chrome 窗口。"}
        return dict(ok=True,connected=ready,code=code,reason="已连接 Chrome，已核对本人账号和小红书会话。未发消息。" if ready
                    else reasons.get(code,"未能核对会话。请检查 Chrome 和小红书登录状态。"))
    if op=="xhsDispatch":
        require(req.get("project")==name,"请指定选题。")
        return xhs_dispatch(folder,req)
    with project_lock(folder, write=op in EDIT or op == "saveResearchHistory"):
        log, docs, card, revision = read(folder)
        rows = build(log, docs)
        if op == "xhsCatalog":
            require(req.get("project") == name, "请指定选题。")
            return dict(ok=True, project=name, rev=revision, title=title_of(card,name), categories=categories(docs))
        if op == "xhsInbox":
            require(req.get("project") == name, "请指定选题。")
            if not assist_settings(folder)["watch"]:
                return dict(ok=True,project=name,rev=revision,waiting=[],paused=True)
            waiting = [dict(id=p["id"],name=p["name"],thread=p["thread"],
                            sent=next(e["logged"] for e in reversed(p["history"]) if e["event"]=="邀约已发"))
                       for p in rows.values() if awaiting_xhs(p)]
            return dict(ok=True,project=name,rev=revision,waiting=waiting,paused=False)
        if op in HISTORY or op == "applyResearch":
            who = text(req, "id", required=True)
            require(req.get("project") == name and who in rows and req.get("id") == who,
                    "请核对研究记录的选题和受访者。")
            if op in HISTORY:
                return research_history(folder, rows[who], req)
        if op in EDIT and op != "new":
            require(req.get("project") == name and revision == req.get("rev"), "已有更新。请先保留手上的文字，再刷新查看新版。")
            if op == "xhsCandidate":
                who = xhs_candidate(folder, log, docs, rows, req)
            elif op in ("xhsSent", "xhsBind", "xhsReply"):
                xhs_receipt(folder, log, rows, req)
            elif op == "add":
                person = text(req, "name", 80, True)
                require(all(person.casefold()!=r["name"].casefold() for r in rows.values()),"已有人使用该姓名，请先核对。若为同名，请加机构区分。")
                who = "p" + uuid4().hex[:10]
                item = dict(id=who, name=person,event="候选")
                for k in ("role", "via", "note"):
                    if text(req,k,500):
                        item[k] = req[k].strip()
                cat = req.get("cat", "")
                if cat != "":
                    require(isinstance(cat, str) and cat.strip(), "分类名称不能为空白。")
                    edit_category(docs, {who: item}, "assign", cat, who=who)
                commit(folder, log, rows, item)
                if cat:
                    save(folder / TEXT, docs)
            elif op == "categories":
                action = text(req, "action", required=True)
                require(action != "assign" or "name" in req, "请选择分类或取消分类。")
                edit_category(docs, rows, action, req.get("name", ""), req.get("old", ""), text(req, "id"))
                save(folder / TEXT, docs)
            elif op == "material":
                key = TOPIC_DOCS.get(req.get("doc", "material"))
                require(key and key not in rows, "请核对选题文档的存储位置。")
                update_draft(docs.setdefault(key, {}), "research", req)
                save(folder / TEXT, docs)
            elif op == "leads":
                who = add_leads(folder, log, docs, rows, req)
            elif op == "profile":
                edit_profile(folder, log, docs, rows, req)
            elif op == "sticky":
                require(STICKY not in rows, "请核对便利贴存储位置。")
                require(isinstance(req.get("body"), str) and len(req["body"]) <= 20000, "便利贴最多可写两万字。")
                docs.setdefault(STICKY, {})["body"] = req["body"]
                save(folder / TEXT, docs)
            elif op == "record":
                add_event(folder,log,rows,req)
            elif op == "undoPhase":
                who = text(req, "id", required=True)
                require(who in rows, "请核对受访者")
                require(not rows[who]["stop"], "已停止联系，不能撤回进度")
                require(not rows[who]["pending"], "发送结果待核，先查已发送记录")
                correct_phase(log, who)
                build(log, docs)
                save(folder / LOG, log)
            elif op == "applyResearch":
                apply_research(folder, docs, rows[who], req.get("changes"))
            elif op == "write":
                who, tab = text(req,"id"), text(req,"tab")
                require(who in rows and tab in BODY, "请核对受访者和稿件类别")
                require(tab not in OUTGOING or not rows[who]["stop"], "已停止联系，只能补充内部材料")
                record = docs.setdefault(who, {})
                previous = record.get(tab)
                draft = update_draft(record, tab, req)
                save(folder/TEXT,docs)
                event = {"invite":"邀约草拟","outline":"访纲草拟"}.get(tab)
                if draft and event and record.get(tab) != previous and not any(
                        x["event"] == event for x in rows[who]["history"]):
                    commit(folder, log, rows,dict(id=who,event=event))
            elif op == "archive":
                token = text(req,"token",36,True)
                require(re.fullmatch(r"[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}", token), "建议编号无效")
                inbox = folder / ".suggestions"
                item = inbox / (token + ".json")
                require(not inbox.is_symlink() and item.is_file() and not item.is_symlink(), "找不到这条建议")
                os.replace(item, inbox / ("." + token + ".done"))
            elif op == "brief":
                new_card = text(req,"card",50000,True) + "\n"
                temp = folder/(".card-"+uuid4().hex)
                temp.write_text(new_card,encoding="utf-8")
                os.replace(temp,folder/CARD)
            log, docs, card, revision = read(folder)
            rows = build(log, docs)
            if op == "xhsCandidate":
                return dict(ok=True,project=name,rev=revision,added=who,name=rows[who]["name"],
                            label=rows[who]["label"],invite=rows[who]["drafts"].get("invite",""))
            if op == "xhsReply":
                return dict(ok=True, project=name, rev=revision, id=rows[req["id"]]["id"],
                            label=rows[req["id"]]["label"], reply=rows[req["id"]]["reply"])
        people = sorted(rows.values(),key=lambda r:r["priority"])
        if op == "plan":
            people = [{k:r[k] for k in ("id","name","label","task","time","next","group","tab")} for r in people]
            for p in people:
                if p["group"] == "closed":
                    p["next"] = ""
            return dict(ok=True,project=name,rev=revision,title=title_of(card,name),people=people)
        preview_stages(log, docs, rows)
        links = [{"label":n,"url":url} for n,url in re.findall(r"\[([^\]\n]+)\]\((https://[^\s\)]+)\)",card)]
        return dict(ok=True, projects=projects,project=name,rev=revision,people=people,card=card,
                    categories=categories(docs),sticky=docs.get(STICKY,{}).get("body",""),material=docs.get(TOPIC,{}),story=docs.get(STORY,{}),
                    title=title_of(card,name),links=links,added=who if op in ("add", "leads") else "",suggestions=pending_drafts(folder, rows), **notebook_flags(folder))


if __name__ == "__main__":
    os.umask(0o077)
    try:
        res = run(Path(sys.argv[1]),json.load(sys.stdin))
    except (OSError, ValueError, TypeError, KeyError, AttributeError, IndexError) as e:
        res = dict(ok=False, error=str(e))
    print(json.dumps(res,ensure_ascii=False))
