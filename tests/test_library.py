"""Check the actual desktop draft writer and the phone projection on synthetic data."""
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / p) for p in ("skills/interview-desk/scripts", "examples")]
import harness
import demo


class Library(unittest.TestCase):
    def test_desktop_store(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            demo.create(root)
            first = harness.run(root, dict(op="state"))
            req = dict(project=first["project"], op="write", rev=first["rev"], id="demo01",
                       tab="private", body="原有资料\r\n\n补充内容", origins="amm")
            saved = harness.run(root, req)
            def drafts(state):
                return next(p["drafts"] for p in state["people"] if p["id"] == req["id"])
            self.assertEqual(drafts(saved)["origins_private"], "amm")
            self.assertEqual(drafts(saved)["private"], req["body"])
            self.assertEqual(drafts(saved)["research"], drafts(first)["research"])
            req.update(rev=saved["rev"])
            for invalid in ("a", "ma!", {}):
                with self.assertRaises(ValueError):
                    harness.run(root, dict(req, origins=invalid))
            req.pop("origins")
            self.assertNotIn("origins_private", drafts(harness.run(root, dict(req, body="外部修订"))))

    @unittest.skipUnless(shutil.which("node"), "Requires Node for the browser-side model")
    def test_phone_and_shared_view(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = demo.create(Path(tmp))
            log, docs, card, _ = harness.read(folder)
            snap = dict(v=1, projects=[dict(project=folder.name, card=card, log=log, docs=docs)])
            script = r"""
const assert = require('node:assert/strict');
global.window=global;
require('./library.js');
require('./model.js');
const snap=JSON.parse(require('fs').readFileSync(0,'utf-8'));
const state=deskModel(snap,{op:'state'},'1');
const entry=state.people.find(p=>p.id==='demo01');
const old=entry.drafts.research;
const edit={op:'write',project:state.project,id:entry.id,tab:'research',rev:'1',body:old+'\n\n现场补记'};
const req=deskLibraryWrite(edit,state.people);
const saved=deskModel(snap,req,'1');
const ai=deskLibraryWrite({...edit,fromAI:true,body:edit.body+'\n助手补充'},saved.people);
const final=deskModel(snap,ai,'1');
const rows=deskLibraryEntries(final.people).filter(e=>e.id===entry.id&&e.tab==='research');
assert.equal(rows.find(e=>e.source==='mine').body,'现场补记');
assert.equal(rows.find(e=>e.source==='ai').body,old.trim()+'\n\n助手补充');
assert.throws(()=>deskModel(snap,{...req,origins:'x'},'1'));
const legacy=deskLibraryEntries([{drafts:{research:'未标明',interview:'采访',invite:'外发稿',outline:'提纲'}}]);
assert.deepEqual(legacy.map(e=>e.source),['mine','unknown']);
const repeat=[{id:'r',drafts:{private:'甲\n甲\n乙',origins_private:'aam'}}];
const moved=deskLibraryWrite({op:'write',id:'r',tab:'private',body:'乙\n甲\n甲\n甲'},repeat);
assert.equal(moved.origins,'maam');
assert.deepEqual(deskLibraryEntries([]),[]);
const annotated=[{id:'r',drafts:{private:'甲\n原文\n乙',origins_private:'mmm',
  formats_private:'{"mine":[[2,4,15]]}'}}];
const change=body=>deskLibraryWrite({op:'write',id:'r',tab:'private',body},annotated).formats;
assert.equal(change('前言\n甲\n原文\n乙\n附录'),'{"mine":[[5,7,15]]}');
assert.equal(change('新开头\n原文\n新结尾'),'{"mine":[[4,6,15]]}');
assert.equal(change('甲\n替换\n乙'),'');
const mixed=[{id:'r',drafts:{private:'AI 内容\n我的备注',origins_private:'am',
  formats_private:'{"mine":[[0,2,17]],"ai":[[0,1,12]]}'}}];
const views=deskLibraryEntries(mixed);
assert.deepEqual(views.map(e=>e.runs),[[[0,1,12]],[[0,2,17]]]);
let payload;
window.deskFormat={open:({onSave})=>onSave([])};
deskLibraryAnnotate(views[0],mixed,'私人笔记',req=>{payload=req});
assert.equal(payload.body,mixed[0].drafts.private);
assert.equal(payload.formats,'{"mine":[[0,2,17]]}');
assert.equal(payload.formatOnly,true);
assert.equal(deskLibraryWrite(payload,mixed),payload);
"""
            subprocess.run(["node", "-e", script], input=json.dumps(snap).encode(),
                           cwd=ROOT / "mobile/ui", check=True, timeout=15)
