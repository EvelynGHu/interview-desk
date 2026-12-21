"""Regression checks for the local interview desk. Run: python3 -B scripts/selftest.py

Fixtures are synthetic. All writes go to temporary directories removed after each case.
No live contacts, mail, or third-party services are used.
"""
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest


SCRIPTS = Path(__file__).resolve().parent


def run_json(script, args, payload):
    return subprocess.run(
        [sys.executable, "-B", str(SCRIPTS / script), *map(str, args)],
        input=json.dumps(payload, ensure_ascii=False), text=True,
        check=True, capture_output=True, timeout=20
    ).stdout


class Desk(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory(prefix="interview-test-")
        self.addCleanup(temp.cleanup)
        self.work = Path(temp.name) / "采访工作"
        self.project = "试验甲"
        self.state = {}

    def call(self, op, **params):
        return json.loads(run_json("harness.py", (self.work,), dict(op=op, **params)))

    def edit(self, op, expect=True, **params):
        req = dict(project=self.project, rev=self.state.get("rev", ""))
        req.update(params)
        reply = self.call(op, **req)
        self.assertEqual(reply.get("ok"), expect, (op, params, reply.get("error", "意外成功")))
        if expect:
            self.state = reply
        else:
            self.assertTrue(reply["error"])
        return reply

    def event(self, person, event, expect=True, **details):
        return self.edit("record", expect=expect, id=person, event=event, **details)

    def start(self):
        self.edit("new")
        return self.edit("add", name="受访者甲", role="产品负责人", via="微信")["added"]

    def person(self, who):
        return next(p for p in self.state["people"] if p["id"] == who)

    def raw_event(self, who, event, **details):
        run_json("desk.py", (self.work/self.project, "record"),
                 dict(id=who, event=event, **details))

    def test_roster_marks_are_not_progress(self):
        a = self.start()
        self.edit("write", id=a, tab="research", body="模拟资料")
        b = self.edit("add", name="受访者乙")["added"]
        self.event(a, "初访已完成")
        original = self.person(a)
        old_log = (self.work / self.project / "进度.json").read_bytes()
        revision = self.state["rev"]
        for value in ("starred", "deferred", ""):
            self.edit("write", id=a, tab="roster", body=value, clear=not value)
            self.state = self.call("state", project=self.project)
            row = self.person(a)
            self.assertEqual(row["drafts"], dict(original["drafts"], roster=value))
            for key in ("label", "tab", "group", "history", "checks", "phase"):
                self.assertEqual(row[key], original[key])
            self.assertNotIn("roster", self.person(b)["drafts"])
        self.assertEqual(old_log, (self.work / self.project / "进度.json").read_bytes())
        self.edit("write", False, id=a, tab="roster", body="starred", rev=revision)
        for invalid in ("", "unknown", " starred "):
            self.edit("write", False, id=a, tab="roster", body=invalid)
        self.event(a, "拒访", confirm=True)
        self.edit("write", id=a, tab="roster", body="starred")
        self.assertEqual(self.person(a)["stop"], "拒访")
        self.edit("write", False, id=a, tab="invite", body="模拟邀约")

    def test_project_and_brief(self):
        self.assertEqual(self.call("state")["projects"], [])
        self.edit("new")
        self.edit("new", expect=False)
        self.assertEqual(self.state["people"], [])
        self.edit("brief", card="# 订阅如何定价？\n[采访稿](https://example.org/record)\n内部")
        self.assertEqual(self.state["title"], "订阅如何定价？")
        self.assertEqual(self.state["links"], [{"label":"采访稿", "url":"https://example.org/record"}])
        self.edit("brief", expect=False, card="  ")
        self.assertIn("内部", self.edit("state")["card"])

    def test_isolation_and_duplicate_names(self):
        person = self.start()
        self.edit("write", id=person, tab="private", body="仅甲选题可见")
        self.edit("add", name=" 受访者甲 ", expect=False)
        self.project = "试验乙"
        self.edit("new")
        self.assertEqual(self.state["people"], [])
        new_id = self.edit("add", name="受访者甲")["added"]
        self.assertNotEqual(new_id, person)
        self.edit("write", id=person, tab="invite", body="无权限的跨项目修改", expect=False)
        self.assertNotIn("仅甲选题可见", json.dumps(self.state, ensure_ascii=False))
        self.project = "试验甲"
        self.edit("state")
        self.assertEqual(self.person(person)["drafts"]["private"], "仅甲选题可见")
        self.assertNotIn("仅甲选题可见", json.dumps(self.call("plan", project=self.project), ensure_ascii=False))

    def test_drafts_and_visibility(self):
        person = self.start()
        for tab, value in (("invite", "约访甲"), ("outline", "访纲甲"), ("private", "备注甲"), ("invite", "约访乙")):
            self.edit("write", id=person, tab=tab, body=value)
        r = self.person(person)
        self.assertEqual(r["drafts"], dict(invite="约访乙", outline="访纲甲", private="备注甲"))
        self.assertEqual(sum(x["event"]=="邀约草拟" for x in r["history"]), 1)
        self.assertNotEqual(r["invite"], "已发")
        self.assertNotEqual(r["outline"], "已发")
        self.edit("write", id=person, tab="invite", body="", expect=False)
        self.edit("write", id=person, tab="invite", body="", clear=True)
        self.assertFalse(self.person(person)["drafts"].get("invite"))
        self.assertEqual(self.person(person)["drafts"]["outline"], "访纲甲")

    def test_wechat_outline_not_consent(self):
        p = self.start()
        self.event(p, "已加好友")
        self.event(p, "索要访纲", note="先发来看看，时间另说")
        self.edit("write", id=p, tab="outline", body="第一笔钱花在哪儿？")
        r = self.person(p)
        self.assertTrue(r["asked"])
        self.assertFalse(r["time"])
        self.assertNotEqual(r["reply"], "同意采访")
        self.assertEqual(r["tab"], "outline")
        self.event(p, "访纲已发", expect=False)
        self.event(p, "访纲已发", confirm=True)
        self.assertEqual(self.person(p)["group"], "wait", "发出访纲后旧请求不能再算成新回复")
        self.assertFalse(self.person(p)["time"])
        self.event(p, "访纲已发", confirm=True, expect=False)
        self.event(p, "收到回复", note="还想先看看背景")
        self.assertEqual(self.person(p)["group"], "todo")

    def test_preserve_editing_whitespace(self):
        p = self.start()
        value = "开头一段。\n\n"
        self.edit("write", id=p, tab="invite", body=value)
        self.assertEqual(self.person(p)["drafts"]["invite"], value)

    def test_booking_and_rescheduling(self):
        p = self.start()
        self.event(p, "同意采访")
        self.assertFalse(self.person(p)["time"])
        self.event(p, "时间已约", expect=False)
        when = "2031-05-16 14:00 北京时间"
        self.event(p, "时间已约", when=when)
        self.assertEqual(self.person(p)["group"], "booked")
        self.event(p, "索要访纲")
        self.event(p, "访纲已发", confirm=True)
        self.assertEqual(self.person(p)["time"], when)
        self.assertEqual(self.person(p)["group"], "booked")
        self.event(p, "另约时间")
        self.assertFalse(self.person(p)["time"])
        self.assertEqual(self.person(p)["group"], "todo")

    def test_first_interview_and_followup(self):
        p = self.start()
        self.event(p, "时间已约", when="周一 10:00")
        self.event(p, "索要访纲", next="发送初访访纲")
        self.edit("write", id=p, tab="interview", body="只给自己看的初访记录")
        original = self.person(p)["history"]
        for stage, tab in [("初访已完成", "research"), ("准备追访", "private")]:
            self.event(p, stage)
            self.edit("state")
            row = self.person(p)
            self.assertEqual((row["label"], row["group"], row["tab"]), (stage, "todo", tab))
            self.assertFalse(any(row[k] for k in ("time", "asked", "next", "stop")))
            self.assertEqual(row["history"][:len(original)], original)
            self.assertTrue(row["checks"]["邀约"])
            self.assertEqual(row["drafts"]["interview"], "只给自己看的初访记录")
            plan = self.call("plan", project=self.project)["people"][0]
            self.assertEqual(plan["label"], stage)
            self.assertNotIn("只给自己看的初访记录", str(plan))
        self.event(p, "备注", note="核实费用")
        self.assertEqual(self.person(p)["label"], "准备追访")
        self.event(p, "时间已约", when="周三 14:00")
        self.assertEqual(self.person(p)["group"], "booked")
        self.assertEqual(self.person(p)["time"], "周三 14:00")
        self.assertEqual(self.person(p)["label"], "已约追访")
        self.event(p, "已完成", confirm=True)
        for stage in ("初访已完成", "准备追访"):
            self.event(p, stage, expect=False)
        self.assertEqual(self.person(p)["group"], "closed")

    def test_followup_after_sent_outline_and_pause(self):
        p = self.start()
        self.event(p, "访纲已发", confirm=True)
        self.raw_event(p, "准备追访", next="核对补充材料")
        self.edit("state")
        self.assertEqual(self.person(p)["label"], "准备追访")
        self.assertEqual(self.person(p)["next"], "核对补充材料")
        self.event(p, "访纲已发", confirm=True, expect=False)
        self.event(p, "暂停", confirm=True)
        self.event(p, "准备追访", expect=False)
        self.event(p, "恢复", confirm=True)
        self.assertEqual(self.person(p)["label"], "准备追访")
        self.event(p, "拒访", confirm=True)
        self.event(p, "初访已完成", expect=False)
        self.event(p, "准备追访", expect=False)

    def test_undo_only_mistaken_phase(self):
        p = self.start()
        self.event(p, "时间已约", when="周一 10:00")
        self.event(p, "初访已完成")
        self.event(p, "准备追访")
        self.event(p, "已加好友")
        self.edit("undoPhase", id=p)
        self.assertEqual(self.person(p)["phase"], "初访已完成")
        self.edit("undoPhase", id=p)
        self.assertEqual(self.person(p)["time"], "周一 10:00")
        self.assertEqual(self.person(p)["invite"], "已加好友")
        self.assertEqual(self.person(p)["phase"], "")
        self.edit("undoPhase", id=p, expect=False)
        self.event(p, "初访已完成")
        self.event(p, "拒访", confirm=True)
        self.edit("undoPhase", id=p, expect=False)

    def test_send_receipts_and_followups(self):
        p = self.start()
        self.event(p, "邀约已发", expect=False)
        self.event(p, "邀约已发", confirm=True)
        self.assertEqual(self.person(p)["group"], "wait")
        self.event(p, "邀约已发", confirm=True, expect=False)
        self.event(p, "跟进已发", confirm=True)
        self.event(p, "跟进已发", confirm=True, expect=False)
        self.event(p, "收到回复", note="想先了解选题")
        self.assertEqual(self.person(p)["group"], "todo")
        self.event(p, "跟进已发", confirm=True, expect=False)

    def test_decline_and_intermediary(self):
        p = self.start()
        other = self.edit("add", name="记者乙", role="同行")["added"]
        self.event(p, "拒访", expect=False)
        self.event(p, "拒访", confirm=True)
        self.assertEqual(self.person(p)["group"], "closed")
        self.assertTrue(all(self.person(p)["checks"].values()))
        self.event(p, "邀约已发", confirm=True, expect=False)
        self.event(p, "已请代转", intermediary=other, confirm=True, expect=False)
        self.event(other, "已请代转", intermediary=p, confirm=True, expect=False)
        self.edit("write", id=p, tab="invite", body="不应重新约访", expect=False)
        self.edit("write", id=p, tab="private", body="本轮停联")
        self.event(p, "恢复", confirm=True, expect=False)

    def test_pause_must_not_reopen_decline(self):
        p = self.start()
        self.event(p, "暂停", confirm=True)
        self.event(p, "恢复", confirm=True)
        self.event(p, "拒访", confirm=True)
        for e in ("暂停", "恢复"):
            r = self.call("record", id=p, event=e, project=self.project, rev=self.state["rev"], confirm=True)
            if r["ok"]:
                self.state = r
        self.assertEqual(self.person(p)["stop"], "拒访", "拒访不能经暂停、恢复重开")
        self.assertEqual(self.person(p)["group"], "closed")

    def test_pending_from_skill_and_settlement(self):
        p = self.start()
        self.raw_event(p, "发送待核", action="邀约")
        self.edit("state")
        self.assertEqual(self.person(p)["pending"], "邀约")
        self.assertTrue(all(self.person(p)["checks"].values()))
        self.event(p, "访纲已发", confirm=True, expect=False)
        self.event(p, "已核未发", confirm=True)
        self.assertFalse(self.person(p)["pending"])
        self.raw_event(p, "发送待核", action="邀约")
        self.edit("state")
        self.event(p, "拒访", confirm=True)
        self.event(p, "邀约已发", confirm=True)
        self.assertFalse(self.person(p)["pending"])
        self.assertEqual(self.person(p)["group"], "closed")

    def test_concurrent_writers_and_external_cli(self):
        p = self.start()
        rev = self.state["rev"]
        def write(payload):
            return self.call("write", project=self.project, rev=rev, id=p, tab="invite", body=payload)
        versions = ["甲稿", "乙稿", "丙稿"]
        with ThreadPoolExecutor(max_workers=3) as pool:
            results = list(pool.map(write, versions))
        self.assertEqual(sum(r["ok"] for r in results), 1)
        winner = versions[next(i for i,r in enumerate(results) if r["ok"])]
        self.edit("state")
        self.assertEqual(self.person(p)["drafts"]["invite"], winner)
        self.raw_event(p, "备注", note="来自技能的修改")
        self.edit("brief", card="陈旧页面中的选题", expect=False)
        self.edit("state")
        self.assertEqual(self.person(p)["note"], "来自技能的修改")
        self.assertNotIn("陈旧页面中的选题", self.state["card"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
