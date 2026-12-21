#!/usr/bin/env python3
"""Small local controller over desk.py. Accepts one JSON request, no network or sending."""
from desk_lock import project_lock
import hashlib
import json
import os
import re
import sys
from datetime import datetime
from pathlib import Path
from uuid import uuid4

from desk import apply, save, check, SENT, STOP, PHASES

BODY = ("invite", "outline", "private", "research", "channel", "interview", "roster")
MATERIAL = ("private", "research", "channel", "interview")
LOG, TEXT, CARD = "进度.json", "工作稿.json", "选题卡.md"
EDIT = ("new", "add", "record", "write", "brief", "archive", "undoPhase")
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


def check_formats(raw, body):
    error = "文字格式无效，请重新选择标记范围。"
    require(isinstance(raw, str) and len(raw) <= 120000, error)
    if not raw:
        return
    try:
        groups = json.loads(raw)
    except (ValueError, RecursionError):
        raise ValueError(error) from None
    # Only the three source names may be strings. Counting separators rejects
    # duplicate source keys that JSON decoders would silently overwrite.
    require(isinstance(groups, dict) and raw.count(":") == len(groups)
            and set(groups) <= {"mine", "ai", "unknown"}, error)
    # DOM selection offsets count UTF-16 code units after newline normalization.
    normalized = body.replace("\r\n", "\n").replace("\r", "\n")
    limit = len(normalized.encode("utf-16-le")) // 2
    for ranges in groups.values():
        require(isinstance(ranges, list), error)
        previous = 0
        for span in ranges:
            require(isinstance(span, list) and len(span) == 3 and all(type(n) is int for n in span), error)
            start, end, style = span
            require(previous <= start < end <= limit and 1 <= style <= 39, error)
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
    if "同行" in r["role"] or "代转人" in r["role"] or r["drafts"].get("cat")=="同行转介":
        return stage(9, "ref", "同行线索", "先核对是否还需要转介，避免重复联系。", "private")
    if r["drafts"].get("cat") and not r["invite"]:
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
    if event == "恢复":
        require(r["stop"] == "暂停", "拒访及完成记录需先在对话中核实重开依据")
    commit(folder, log, rows, i)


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


def run(root, req):
    require(isinstance(req,dict), "请输入一项操作")
    op = text(req, "op") or "plan"
    require(op in EDIT + ("state", "plan"), "不支持此操作，采访台不代发消息")
    root = root.expanduser().resolve()
    if op == "new":
        root.mkdir(mode=0o700, parents=True, exist_ok=True)
    projects = sorted(p.name for p in root.iterdir() if not p.is_symlink() and p.is_dir()
                      and not p.name.startswith(".") and ((p / LOG).is_file() or (p / CARD).is_file())) if root.is_dir() else []
    name = text(req,"project",100) or (projects[0] if projects and op != "new" else "")
    if not name and op in ("plan","state"):
        return dict(ok=True,projects=projects,project="",people=[],rev="",card="",links=[])
    folder = child(root, name)
    if op == "new":
        card = text(req,"card",50000) or "# " + name
        require(not folder.exists(), "已有同名选题，请换一个短名")
        folder.mkdir(mode=0o700)
        (folder/CARD).write_text(card + "\n", encoding="utf-8")
        projects.append(name)
    require(folder.is_dir() and name in projects, "没有找到该选题，请刷新列表")
    with project_lock(folder, write=op in EDIT):
        log, docs, card, revision = read(folder)
        rows = build(log, docs)
        if op in EDIT and op != "new":
            require(req.get("project") == name and revision == req.get("rev"), "已有更新。请先保留手上的文字，再刷新查看新版。")
            if op == "add":
                person = text(req, "name", 80, True)
                require(all(person.casefold()!=r["name"].casefold() for r in rows.values()),"已有人使用该姓名，请先核对。若为同名，请加机构区分。")
                who = "p" + uuid4().hex[:10]
                item = dict(id=who, name=person,event="候选")
                for k in ("role", "via", "note"):
                    if text(req,k,500):
                        item[k] = req[k].strip()
                commit(folder, log, rows, item)
            elif op == "record":
                add_event(folder,log,rows,req)
            elif op == "undoPhase":
                who = text(req, "id", required=True)
                require(who in rows, "请核对受访者")
                require(not rows[who]["stop"], "已停止联系，不能撤回进度")
                require(not rows[who]["pending"], "发送结果待核，先查已发送记录")
                item = next((e["item"] for e in reversed(log)
                             if e["item"]["id"] == who and e["item"]["event"] in PHASES), None)
                require(item is not None, "没有可撤回的初访或追访记录")
                item["note"] = "已撤回误记「" + item["event"] + "」" + ("。" + item["note"] if item.get("note") else "")
                item["event"] = "备注"
                item.pop("next", None)
                build(log, docs)
                save(folder / LOG, log)
            elif op == "write":
                who, tab = text(req,"id"), text(req,"tab")
                require(who in rows and tab in BODY, "请核对受访者和稿件类别")
                require(tab not in ("invite", "outline") or not rows[who]["stop"], "已停止联系，只能补充内部材料")
                draft = text(req, "body", 300000 if tab == "interview" else 70000)
                if tab == "roster":
                    require(req.get("body") in ("starred", "deferred", ""), "请核对名单标记")
                only = req.get("formatOnly", False)
                require(isinstance(only, bool), "请核对文字格式操作。")
                require(only or draft or req.get("clear") is True, "清空稿件需再次确认")
                record = docs.setdefault(who, {})
                if only:
                    require("body" in req and req["body"] == record.get(tab), "资料正文已有变化，请刷新后重新标记。")
                value = req["body"] if draft or only else ""
                key = "formats_" + tab
                if only or "formats" in req or "expectedFormats" in req:
                    require(tab in MATERIAL, "只能为内部资料设置文字格式。")
                    require(isinstance(req.get("expectedFormats"), str)
                            and req["expectedFormats"] == record.get(key, ""),
                            "文字格式已有变化，请刷新后重新标记。")
                    check_formats(req.get("formats"), value)
                    if req["formats"]:
                        record[key] = req["formats"]
                    else:
                        record.pop(key, None)
                elif tab in MATERIAL and value != record.get(tab):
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
                save(folder/TEXT,docs)
                event = {"invite":"邀约草拟","outline":"访纲草拟"}.get(tab)
                if draft and event and not any(x["event"] == event for x in rows[who]["history"]):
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
        people = sorted(rows.values(),key=lambda r:r["priority"])
        if op == "plan":
            people = [{k:r[k] for k in ("id","name","label","task","time","next","group","tab")} for r in people]
            for p in people:
                if p["group"] == "closed":
                    p["next"] = ""
            return dict(ok=True,project=name,rev=revision,title=title_of(card,name),people=people)
        links = [{"label":n,"url":url} for n,url in re.findall(r"\[([^\]\n]+)\]\((https://[^\s\)]+)\)",card)]
        return dict(ok=True, projects=projects,project=name,rev=revision,people=people,card=card,
                    title=title_of(card,name),links=links,added=who if op=="add" else "",suggestions=pending_drafts(folder, rows))


if __name__ == "__main__":
    os.umask(0o077)
    try:
        res = run(Path(sys.argv[1]),json.load(sys.stdin))
    except (OSError, ValueError, TypeError, KeyError, AttributeError, IndexError) as e:
        res = dict(ok=False, error=str(e))
    print(json.dumps(res,ensure_ascii=False))
