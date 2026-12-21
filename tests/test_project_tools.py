"""Metadata lives in the synchronized project, outside contacts and outward drafts."""
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'skills/interview-desk/scripts'))
import harness


class ProjectTools(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.call("new", card="# 测试")

    def call(self, op, **extra):
        req = dict(op=op, project="测试", rev=getattr(self, "rev", ""))
        state = harness.run(self.root, {**req, **extra})
        self.rev = state["rev"]
        return state

    def test_manage(self):
        first = self.call("add", name="甲", cat="测试分类")
        self.assertEqual(first["categories"], ["测试分类"])
        who = first["added"]
        second = self.call("add", name="乙", cat="测试分类")
        self.assertEqual(second["categories"], ["测试分类"])
        self.call("categories", action="add", name="A")
        self.call("categories", action="assign", id=who, name="a")
        self.call("categories", action="rename", old="A", name="测试部门")
        state = self.call("state")
        self.assertEqual(state["categories"], ["测试分类", "测试部门"])
        self.assertEqual(next(p for p in state["people"] if p['id']==who)["drafts"]["cat"], "测试部门")
        self.call("write", tab="private", id=who, body="保留", origins="m")
        state = self.call("categories", action="delete", old="测试部门")
        self.assertEqual(len(state["people"]), 2)
        target = next(p for p in state["people"] if p["id"] == who)
        self.assertNotIn("cat", target["drafts"])
        self.assertEqual(target["drafts"]["private"], "保留")
        self.assertEqual(target["group"], first["people"][0]["group"])
        self.assertEqual(target["history"], first["people"][0]["history"])

    def test_old_candidates(self):
        old = self.call("add", name="甲")
        who = old["added"]
        for cat, group in [("同行转介", "ref"), ("其他", "pool")]:
            harness.save(self.root / "测试" / harness.TEXT, {who:dict(cat=cat, roster="starred")})
            state = self.call("state")
            self.assertEqual(state["categories"], [cat])
            renamed = self.call("categories", action="rename", old=cat, name="新名")
            self.assertEqual(renamed["people"][0]["group"], group)
            cleared = self.call("categories", action="delete", old="新名")
            self.assertEqual(cleared["people"][0]["group"], group)
            self.assertEqual(cleared["people"][0]["drafts"]["roster"], "starred")

    def test_conflicts(self):
        before = self.rev
        self.call("categories", action="add", name="A")
        with self.assertRaises(ValueError):
            self.call("categories", action="delete", old="A", rev=before)
        for name in ["a", "A", "  ", "超"*37, "新\n名"]:
            with self.assertRaises(ValueError):
                self.call("categories", action="add", name=name)
        with self.assertRaises(ValueError):
            self.call("add", name="模拟", cat="3"*37)
        self.assertEqual(self.call("state")["people"], [])

    def test_sticky(self):
        before = self.rev
        self.call("sticky", body="核实日期\n  保留空格  ")
        self.call("add", name="甲")
        self.call("add", name="乙", cat="待约")
        other = self.call("new", project="其他选题")
        self.assertEqual(other["sticky"], "")
        with self.assertRaises(ValueError):
            self.call("sticky", rev=before, body="过期写入")
        s = self.call("state")
        self.assertEqual(s["sticky"], "核实日期\n  保留空格  ")
        for row in s["people"]:
            self.assertNotIn("核实日期", str(row))
        self.assertNotIn("sticky", self.call("plan"))
        self.assertEqual(self.call("sticky", body="")["sticky"], "")
