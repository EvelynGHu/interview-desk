"""Use the same formatting scenarios on the local controller and the phone model."""
from copy import deepcopy
import json
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / p) for p in ("skills/interview-desk/scripts", "mobile/mac")]
import harness
import snapshots

BODY = " \r\n甲🌱\n乙 "  # Eight UTF-16 units after newline normalization.
VALID = '{"mine":[[0,2,1],[2,5,7]],"ai":[[5,8,39]],"unknown":[[0,2,9]]}'
UPDATE = '{"mine":[[0,1,8]]}'
ANNOTATED = json.dumps({
    "mine": [[0, 2, 64], [2, 5, 128], [6, 7, 256], [7, 8, 487]],
    "comments": {"mine": [[0, 2, '确认: "1.2e3" 及 \\ 路径。\n🌱'], [2, 5, "后续核对"]],
                 "ai": [[0, 1, "补证据"]], "unknown": [[2, 5, "查来源"]]},
}, ensure_ascii=False)


def fixture():
    log = [dict(logged="2026-01-01", item=dict(id=i, event="候选", name=i)) for i in ("A", "B")]
    drafts = dict(private=BODY, origins_private="mau", invite="保持原样")
    return dict(project="示例", card="", log=log, docs=dict(A=drafts, B=dict(private="另一份笔记")))


def changes():
    """Each request and the only permitted changes to A's drafts. None means reject."""
    base = dict(op="write", project="示例", id="A", tab="private", body=BODY)
    mark = dict(base, formatOnly=True, expectedFormats="", formats=VALID)
    for invalid in (None, {}, "null", "[]", "{", '{"a":[]}', '{"mine":[],"mine":[]}', '{"ai":{}}',
                    '{"mine":[]}' + " " * 120000, '{"ai":[[0,1,1.0]]}'):
        yield dict(mark, formats=invalid), None
    for ranges in ([[0, 9, 1]], [[0, 0, 1]], [[-1, 2, 1]], [[0, 2, 0]], [[0, 2, 40]], [[0, 2, True]],
                   [[0, 1, 104]], [[0, 1, 511]], [[0, 1, 512]],
                   [[0, 1, 2, 3]], [[0, 2.5, 1]], [[1, 4, 1], [2, 3, 2]], [[6, 7, 2], [1, 2, 3]]):
        yield dict(mark, formats=json.dumps({"mine": ranges})), None
    for bad in ('{"comments":null}', '{"comments":[]}', '{"comments":{"invite":[]}}',
                '{"comments":{"mine":[],"\\u006dine":[]}}', '{"comments":{},"comments":{}}',
                '{"comments":{"mine":[[0,1e0,"文字"]]}}', '{"comments":{"mine":{} }}'):
        yield dict(mark, formats=bad), None
    for ranges in ([[0, 2, " \n"]], [[0, 2, None]], [[0, 1, False]], [[0, 1, 1]], [[1, 2, "a\0"]],
                   [[False, 1, "a"]], [[2, 2, "b"]], [[1, 9, "c"]], [[0, 2, "📝" * 1001]],
                   [[0, 2, "a"], [1, 3, "b"]], [[2, 3, "a"], [0, 1, "b"]], [[0, 1, "\ud800"]]):
        yield dict(mark, formats=json.dumps({"comments": {"mine": ranges}})), None
    for tab in ("invite", "outline", "roster"):
        yield dict(mark, tab=tab, formatOnly=False, body="starred", formats=UPDATE), None
    yield dict(mark, formatOnly="true"), None
    yield dict(base, formats=VALID), None
    yield dict(base, expectedFormats=""), None
    yield dict(mark, body=BODY.strip()), None
    yield dict(mark, body=BODY.replace("\r\n", "\n")), None
    yield dict(mark, formats=ANNOTATED), dict(formats_private=ANNOTATED)
    yield dict(mark, formats=""), None
    yield dict(mark, expectedFormats=ANNOTATED, formats=""), dict(formats_private=None)
    yield dict(mark, origins="uuu"), dict(formats_private=VALID)
    yield dict(mark, formats=""), None  # Stale compare, including deletions.
    yield dict(base, body="变动", formats=UPDATE, expectedFormats=""), None
    yield base, {}  # A legacy no-op does not invalidate metadata.
    yield dict(mark, expectedFormats=VALID, formats=""), dict(formats_private=None)
    yield mark, dict(formats_private=VALID)
    yield dict(base, body="新稿", origins="m", formats=UPDATE, expectedFormats=VALID), dict(
        private="新稿", origins_private="m", formats_private=UPDATE)
    yield dict(base, body="外部修改"), dict(private="外部修改", origins_private=None, formats_private=None)
    for tab in ("research", "interview", "channel"):
        yield dict(base, tab=tab, origins="aum"), {tab: BODY, "origins_" + tab: "aum"}
        yield dict(mark, tab=tab), {"formats_" + tab: VALID}


class Formats(unittest.TestCase):
    def test_concurrent_text_and_formatting(self):
        for tab in ("private", "research", "channel", "interview"):
            with self.subTest(tab=tab):
                base = dict(v=1, projects=[fixture()])
                original = base["projects"][0]["docs"]["A"]
                key, origin = "formats_" + tab, "origins_" + tab
                original.update({tab: BODY, origin: "mau"})
                local, remote = deepcopy(base), deepcopy(base)
                local["projects"][0]["docs"]["A"][key] = VALID
                remote["projects"][0]["docs"]["A"].update({tab: "新稿", origin: "m"})
                with self.assertRaises(snapshots.Conflict):
                    snapshots.merge(base, local, remote)
                self.assertEqual(snapshots.merge(base, local, remote, "local"), local)
                self.assertEqual(snapshots.merge(base, local, remote, "remote"), remote)
                # Deleting all formatting on both sides still requires a choice
                # when one side has rewritten the text since the common base.
                original[key] = VALID
                local["projects"][0]["docs"]["A"].pop(key)
                with self.assertRaises(snapshots.Conflict):
                    snapshots.merge(base, local, remote)
                # A different source layout changes the meaning of offsets.
                remote = deepcopy(base)
                remote["projects"][0]["docs"]["A"][origin] = "aaa"
                with self.assertRaises(snapshots.Conflict):
                    snapshots.merge(base, local, remote)

    def test_independent_edits_merge(self):
        base = dict(v=1, projects=[fixture()])
        local, remote = deepcopy(base), deepcopy(base)
        remote["projects"][0]["docs"]["A"]["formats_private"] = VALID
        local["projects"][0]["docs"]["A"]["research"] = "另一栏"
        local["projects"][0]["docs"]["B"]["private"] = "另一个人"
        merged = snapshots.merge(base, local, remote)
        local["projects"][0]["docs"]["A"]["formats_private"] = VALID
        self.assertEqual(merged, local)

    def test_desktop(self):
        project = fixture()
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            folder = root / project["project"]
            folder.mkdir()
            harness.save(folder / harness.LOG, project["log"])
            harness.save(folder / harness.TEXT, project["docs"])
            wanted = deepcopy(project["docs"])
            for index, (req, patch) in enumerate(changes()):
                with self.subTest(index=index):
                    req["rev"] = harness.read(folder)[3]
                    if patch is None:
                        with self.assertRaises(ValueError):
                            harness.run(root, req)
                    else:
                        harness.run(root, req)
                        for k, v in patch.items():
                            if v is None:
                                wanted["A"].pop(k)
                            else:
                                wanted["A"][k] = v
                    log, docs, _, _ = harness.read(folder)
                    self.assertEqual(log, project["log"])
                    self.assertEqual(docs, wanted)

    @unittest.skipUnless(shutil.which("node"), "Requires Node for the browser-side model")
    def test_mobile(self):
        script = r"""
const assert=require('node:assert/strict');
global.window=global;
require('./model.js');
const {project, steps}=JSON.parse(require('fs').readFileSync(0,'utf8'));
const snap={v:1,projects:[project]}, expected=JSON.parse(JSON.stringify(project));
for (const [index,[req,patch]] of steps.entries()){
  const write=()=>deskModel(snap,{...req,rev:'1'},'1');
  if (patch===null) assert.throws(write,undefined,'rejection at '+index);
  else {
    write();
    for (const [k,v] of Object.entries(patch)){
      if(v===null)delete expected.docs.A[k];
      else expected.docs.A[k]=v;
    }
  }
  assert.deepEqual(project,expected,'step '+index);
}
"""
        payload = json.dumps(dict(project=fixture(), steps=list(changes())))
        subprocess.run(["node", "-e", script], input=payload.encode(), cwd=ROOT / "mobile/ui",
                       check=True, timeout=15)
