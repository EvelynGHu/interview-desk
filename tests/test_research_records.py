"""Research review and on-device history contracts, using only temporary fixtures."""
from concurrent.futures import ThreadPoolExecutor
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / p) for p in ("skills/interview-desk/scripts", "mobile/mac")]
import harness
import snapshots


MARKS = '{"mine":[[0,1,5]]}'
TURN = dict(question="测试问题", answer="本机研究回答", sections={"outline": "测试问题一"}, saved=False)


class ResearchRecords(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.folder = self.root / "甲选题"
        self.folder.mkdir()
        self.history = self.folder / ".research-history"
        harness.save(self.folder / harness.LOG, [
            dict(logged="2030-01-01", item=dict(id=who, name="测试对象" + who, event="候选"))
            for who in ("a", "b")])
        harness.save(self.folder / harness.TEXT, {
            "a": dict(research="旧资料", origins_research="m", formats_research=MARKS,
                      interview="原始采访", roster="starred", invite="旧稿"),
            "b": dict(private="另一份笔记")})
        self.rev = self.call("state")["rev"]

    def call(self, op, **kw):
        req = dict(op=op, id="a", project=self.folder.name)
        if op in harness.EDIT:
            req["rev"] = self.rev
        req.update(kw)
        return harness.run(self.root, req)

    def test_five_fields_share_one_atomic_save(self):
        before = self.call("state")
        changes = dict(
            invite=dict(body="邀约草稿\n"), outline=dict(body="对外访纲"),
            research=dict(body="旧资料\r\n\n补充", origins="maa",
                          expectedFormats=MARKS, formats=MARKS),
            channel=dict(body="公开主页\nhttps://example.org", origins="aa"),
            private=dict(body="仅记者可见", origins="a"))
        with patch.object(harness, "save", wraps=harness.save) as save:
            after = self.call("applyResearch", changes=changes)
        self.assertEqual(save.call_count, 1)
        self.assertEqual(save.call_args.args[0], self.folder / harness.TEXT)
        self.assertNotEqual(self.rev, after["rev"])
        self.assertEqual(after, self.call("state"))
        self.assertEqual(after["people"][1], before["people"][1])
        target = after["people"][0]
        self.assertEqual(target["history"], before["people"][0]["history"])
        self.assertEqual(target["label"], "待约访")
        self.assertEqual(target["drafts"], dict(
            research="旧资料\r\n\n补充", origins_research="maa", formats_research=MARKS,
            channel="公开主页\nhttps://example.org", origins_channel="aa",
            private="仅记者可见", origins_private="a", interview="原始采访",
            roster="starred", invite="邀约草稿\n", outline="对外访纲"))
        self.assertNotIn("仅记者可见", str(self.call("plan")))

    def test_bad_last_field_does_not_save_earlier_fields(self):
        before = self.call("state")
        good = {"invite": {"body": "新稿"}}
        for invalid in (
            {"interview": {"body": "模拟内容", "origins": "a"}},
            {"roster": {"body": "deferred"}},
            {"outline": {"body": "  "}},
            {"outline": {"body": "稿", "event": "访纲已发"}},
            {"outline": {"body": "稿" * 70001}},
            {"private": {"body": "只改正文"}},
            {"private": {"body": "清空", "origins": "a", "clear": True}},
            {"private": {"body": "第一行\n第二行", "origins": "a"}},
            {"research": {"body": "新", "origins": "a"}},
            {"research": {"body": "新", "origins": "a", "formats": "", "expectedFormats": ""}},
            {"research": {"body": "新", "origins": "a", "formats": "[]", "expectedFormats": MARKS}},
        ):
            with self.subTest(invalid=list(invalid)), self.assertRaises(ValueError):
                self.call("applyResearch", changes={**good, **invalid})
            self.assertEqual(self.call("state"), before)
        for kw in (dict(changes={}), dict(changes=[]), dict(id="x", changes=good),
                   dict(project="", changes=good), dict(rev="", changes=good)):
            with self.assertRaises(ValueError):
                self.call("applyResearch", **kw)
        self.assertEqual(self.call("state"), before)

    def test_concurrent_confirmations_cannot_mix_drafts(self):
        def apply(value):
            try:
                self.call("applyResearch", changes={key: dict(body=value) for key in ("invite", "outline")})
                return value
            except ValueError as e:
                self.assertIn("已有更新", str(e))
                return None

        with ThreadPoolExecutor(max_workers=2) as pool:
            saved = [s for s in pool.map(apply, ("第一稿", "第二稿")) if s]
        self.assertEqual(len(saved), 1)
        draft = self.call("state")["people"][0]["drafts"]
        self.assertEqual((draft["invite"], draft["outline"]), (saved[0], saved[0]))

    def test_closed_and_pending_only_accept_internal_material(self):
        log, _, _, _ = harness.read(self.folder)
        for item in (dict(event="拒访"), dict(event="暂停"), dict(event="已完成"),
                     dict(event="发送待核", action="邀约")):
            harness.save(self.folder / harness.LOG, log + [
                dict(logged="2030-01-03", item=dict(id="a", **item))])
            self.rev = self.call("state")["rev"]
            note = dict(private=dict(body="仅供参考", origins="a"))
            for key in ("invite", "outline"):
                with self.assertRaises(ValueError):
                    self.call("applyResearch", changes={**note, key: dict(body="不能写入")})
                self.assertEqual(self.call("state")["rev"], self.rev)
            self.assertTrue(self.call("applyResearch", changes=note)["ok"])

    def test_history_is_local_bounded_and_separate_per_person_and_project(self):
        self.assertEqual(self.call("researchHistory"), dict(ok=True, turns=[]))
        self.assertFalse(self.history.exists())
        other = self.root / "乙选题"
        other.mkdir()
        harness.save(other / harness.LOG, harness.read(self.folder)[0])
        before = self.call("state")
        if os.name != "nt":
            snapshot = snapshots.capture(self.root)
        turns = [dict(TURN, question=f"问题 {i}", saved=i == 30) for i in range(31)]
        self.assertEqual(self.call("saveResearchHistory", turns=turns), dict(ok=True))
        self.assertEqual(self.call("researchHistory")["turns"], turns[1:])
        self.assertEqual(self.call("researchHistory", id="b")["turns"], [])
        self.assertEqual(self.call("researchHistory", project=other.name)["turns"], [])
        self.assertEqual(self.call("state"), before)
        if os.name != "nt":
            self.assertEqual(snapshots.capture(self.root), snapshot)
            self.assertFalse(self.history.stat().st_mode & 0o077)
            self.assertFalse(next(self.history.glob("*.json")).stat().st_mode & 0o077)
        self.call("saveResearchHistory", id="b", turns=[TURN])
        self.call("saveResearchHistory", turns=[])
        self.assertEqual(self.call("researchHistory")["turns"], [])
        self.assertEqual(self.call("researchHistory", id="b")["turns"], [TURN])
        self.assertEqual(self.call("state"), before)

    def test_history_rejects_request_packets_and_unrelated_targets(self):
        self.call("saveResearchHistory", turns=[TURN])
        for invalid in (dict(TURN, images=["image"]), dict(TURN, saved=1),
                        dict(TURN, answer="data:image/jpeg;base64,abc"),
                        dict(TURN, sections={"interview": "不应保存"}), dict(TURN, answer=[])):
            with self.assertRaises(ValueError):
                self.call("saveResearchHistory", turns=[invalid])
        for kw in (dict(id="b/../a"), dict(id=""), dict(id=" a "), dict(project="")):
            for op in harness.HISTORY:
                with self.assertRaises(ValueError):
                    self.call(op, turns=[], **kw)
        self.assertEqual(self.call("researchHistory")["turns"], [TURN])

    @unittest.skipIf(os.name == "nt", "Windows symlink creation needs additional privileges")
    def test_history_rejects_file_and_directory_links(self):
        self.call("saveResearchHistory", turns=[TURN])
        history_file = next(self.history.glob("*.json"))
        outside = self.root / "另一位置"
        history_file.rename(outside)
        history_file.symlink_to(outside)
        for op in harness.HISTORY:
            with self.assertRaises(ValueError):
                self.call(op, turns=[])
        self.assertTrue(outside.exists())
        original = self.history.rename(self.root / "测试目录")
        self.history.symlink_to(original, target_is_directory=True)
        for op in harness.HISTORY:
            with self.assertRaises(ValueError):
                self.call(op, turns=[TURN])
