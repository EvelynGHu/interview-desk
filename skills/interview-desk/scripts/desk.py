#!/usr/bin/env python3
"""Local interview log. No mail, network, or scheduler. All dates are recording dates."""
import argparse
from desk_lock import project_lock
import json
import os
import sys
import tempfile
from datetime import datetime
from pathlib import Path

SENT = {"邀约已发": "邀约", "已请代转": "代转", "跟进已发": "跟进", "访纲已发": "访纲"}
REPLY = {"收到回复", "索要访纲", "同意采访", "时间已约", "另约时间", "拒访"}
STOP = {"暂停", "拒访", "已完成"}
PHASES = {"初访已完成", "准备追访"}
EVENTS = set(SENT) | REPLY | STOP | PHASES | {
    "候选", "已联系", "已加好友", "邀约草拟", "访纲草拟", "备注", "恢复", "发送待核", "已核未发", "代转结束"
}
FIELDS = set("id name event role via thread ref action when next note".split())


def check(row, action):
    if not row:
        return "先核实身份并登记候选"
    if row["stop"]:
        return row["stop"] + "，停止所有路径"
    if row["pending"]:
        return row["pending"] + "发送结果待核，先查已发送记录"
    if row.get("phase") and action in ("邀约", "代转", "跟进"):
        return "已进入访后阶段，先核对原采访记录和追访安排"
    if action in ("邀约", "代转") and (row["invite"] in ("已发", "已请代转") or
                                   row["reply"] or row["time"] or row["outline"] == "已发"):
        return "已发起联系、收到回应或已有安排，先查原对话"
    if action == "访纲" and row["outline"] == "已发":
        return "已发过访纲，先核实是否明确要求修订或重发"
    if action == "跟进" and (row["follow"] or row["invite"] != "已发" or row["reply"]):
        return "未处于首次邀约等待回复阶段，先查原对话"
    return ""


def apply(rows, item):
    if not isinstance(item, dict) or not set(item) <= FIELDS:
        raise ValueError("事件格式或字段名有误")
    if any(not isinstance(v, str) or not v.strip() for v in item.values()):
        raise ValueError("字段应为非空字符串，可省略无值字段")
    who, event = item.get("id"), item.get("event")
    ref = item.get("ref", "")
    if not who or event not in EVENTS:
        raise ValueError("需要稳定的 id 和有效的 event")
    if who not in rows:
        if not item.get("name"):
            raise ValueError("第一次登记需要 name")
        rows[who] = dict(name=item["name"], role="", via="", thread="", invite="", reply="",
                         outline="", time="", next="", note="", stop="", pending="", follow=False, phase="")
    r = rows[who]
    if item.get("name", r["name"]) != r["name"]:
        raise ValueError("此 id 已对应另一姓名，先核实身份。别名可写进 role")
    settling = r["pending"] and (event == "已核未发" or SENT.get(event) == r["pending"])
    if r["stop"] in ("拒访", "已完成") and event in STOP and event != r["stop"]:
        raise ValueError("本轮已结束，不能用其他状态覆盖记录")
    if r["stop"] and event not in STOP | {"恢复", "备注"} and not settling:
        raise ValueError("当前已停止。仅在记者明确重开后登记恢复")
    if event in set(SENT) | {"恢复", "已核未发", "代转结束"} and not ref:
        raise ValueError("请提供回执、本人确认或核查依据 ref")
    if event == "时间已约" and not item.get("when"):
        raise ValueError("缺少双方已确定的时间 when")
    if "when" in item and event != "时间已约":
        raise ValueError("暂定时间请记在 note")
    if event in STOP:
        r["stop"] = event
    elif event in PHASES:
        # The old appointment and reply remain in the log, not on the active agenda.
        r.update(phase=event, time="", reply="", next="")
        if r["outline"] == "对方索要":
            r["outline"] = ""
    elif event == "恢复":
        if not r["stop"]:
            raise ValueError("当前没有暂停项")
        r["stop"] = ""
    elif event == "发送待核":
        if item.get("action") not in SENT.values() or r["pending"]:
            raise ValueError("需要有效的 action，已有待核记录时先处理原记录")
        r["pending"] = item["action"]
    elif event == "已核未发":
        if not r["pending"]:
            raise ValueError("没有待核记录")
        r["pending"] = ""
    elif event == "代转结束":
        if r["invite"] != "已请代转":
            raise ValueError("没有待处理的代转")
        r["invite"] = ""
    elif event in SENT:
        action = SENT[event]
        if r["pending"] and r["pending"] != action:
            raise ValueError("先核对上一条待核消息")
        r["pending"] = ""
        if action in ("邀约", "代转"):
            r["invite"] = "已发" if action == "邀约" else "已请代转"
        elif action == "跟进":
            r["follow"] = True
        else:
            r["outline"] = "已发"
    elif event in ("已联系", "已加好友") and r["invite"] not in ("已发", "已请代转"):
        r["invite"] = event + ("，有草稿" if "草稿" in r["invite"] else "")
    elif event == "邀约草拟" and r["invite"] not in ("已发", "已请代转"):
        r["invite"] = r["invite"].split("，")[0] + "，有草稿" if r["invite"].startswith("已") else "草稿"
    elif event == "访纲草拟" and r["outline"] != "已发":
        r["outline"] = "草稿"
    if event in REPLY:
        if event in ("拒访", "时间已约", "同意采访", "另约时间") or r["reply"] not in ("时间已约", "同意采访", "另约时间"):
            r["reply"] = event
        if event == "索要访纲" and not r["outline"]:
            r["outline"] = "对方索要"
        if event == "时间已约":
            r["time"] = item["when"]
        elif event in ("另约时间", "拒访"):
            r["time"] = ""
    if event in REPLY | set(SENT) | {"发送待核", "恢复", "代转结束", "已核未发"}:
        r["next"] = ""
    for k in ("role", "via", "thread", "note", "next"):
        if k in item:
            r[k] = item[k]
    if r["stop"]:
        r["next"] = ""


def save(path, data):
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, encoding="utf-8", delete=False) as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")
        f.flush()
        os.fsync(f.fileno())
    os.replace(f.name, path)


def table(rows):
    print("| 编号 | 人物 | 渠道 | 邀约 | 回复 | 访纲 | 采访时间 | 进度或下一步 | 备注 |")
    print("|---|---|---|---|---|---|---|---|---|")
    for who, r in rows.items():
        pending = r["pending"] + "发送待核" if r["pending"] else ""
        phase = "已约追访" if r["phase"] and r["time"] else r["phase"]
        state = "，".join(filter(None, (r["stop"], pending))) or "，".join(filter(None, (phase, r["next"])))
        invite = r["invite"] + ("，已跟进" if r["follow"] else "")
        cells = [who, (r["name"] + " " + r["role"]).strip(), r["via"], invite, r["reply"],
                 r["outline"], r["time"], state, r["note"]]
        print("| " + " | ".join((v or "—").replace("|", "\\|").replace("\n", " ") for v in cells) + " |")


def run():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("project", type=Path)
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("record", help="从标准输入读一个 JSON 事件或事件列表")
    sub.add_parser("show", help="显示当前状态")
    c = sub.add_parser("check", help="仅检查本地冲突，不代表获准发送")
    c.add_argument("id")
    c.add_argument("action", choices=list(SENT.values()))
    c.add_argument("--intermediary", help="代转时同时检查中间人的编号")
    a = p.parse_args()
    path = a.project / "进度.json"
    if a.cmd == "record":
        a.project.mkdir(mode=0o700, parents=True, exist_ok=True)
    elif not path.is_file():
        raise ValueError("本选题没有进度记录，请核对工作目录")
    with project_lock(a.project, write=a.cmd == "record"):
        data = json.loads(path.read_text(encoding="utf-8")) if path.exists() else []
        if not isinstance(data, list):
            raise ValueError("进度文件格式有误，请检查原件")
        rows, seen = {}, set()
        for entry in data:
            item = entry["item"]
            apply(rows, item)
            if item.get("ref"):
                seen.add((item["id"], item["event"], item["ref"]))
        if a.cmd == "check":
            issue = check(rows.get(a.id), a.action)
            if not issue and a.action == "代转":
                if not a.intermediary or a.id == a.intermediary:
                    issue = "请用 --intermediary 指定另一位代转人的编号"
                else:
                    other = check(rows.get(a.intermediary), "代转")
                    if other:
                        issue = "代转人需核查，" + other
            print(issue or "本地未见冲突。仍需核实授权、最新对话、目标与正文。")
            return 1 if issue else 0
        if a.cmd == "record":
            items = json.load(sys.stdin)
            changed = False
            for item in items if isinstance(items, list) else [items]:
                if not isinstance(item, dict):
                    raise ValueError("需要 JSON 对象")
                key = (item.get("id"), item.get("event"), item.get("ref"))
                if key in seen:
                    continue
                apply(rows, item)
                if item.get("ref"):
                    seen.add(key)
                data.append(dict(logged=datetime.now().astimezone().isoformat(timespec="seconds"), item=item))
                changed = True
            if changed:
                save(path, data)
        table(rows)
        return 0


if __name__ == "__main__":
    try:
        sys.exit(run())
    except (OSError, ValueError, KeyError, TypeError) as exc:
        sys.exit("请核查进度记录：" + str(exc))
