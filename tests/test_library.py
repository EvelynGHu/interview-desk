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
    @unittest.skipUnless(shutil.which("node"), "Requires Node for the desktop writer")
    def test_rebase_checks_formats_and_sources_on_equal_text(self):
        script = r"""
const assert=require('node:assert/strict');
const ui={setAttribute(){},remove(){}};
const ctx={
  document:{querySelector:()=>ui,addEventListener(){},createElement:()=>ui,body:{append(){}}},
  window:{addEventListener(){},webkit:{messageHandlers:{desk:{postMessage}}}}
};
require('node:vm').runInNewContext(require('node:fs').readFileSync('app/web/app.js','utf8'),ctx);
const state=(rev,drafts)=>({ok:true,project:'演练',rev,people:[{id:'p',name:'甲',drafts}]});
const drafts={private:'补充',origins_private:'m'};
const base=state('1',drafts);
const edit={op:'write',id:'p',tab:'private',body:'补充',origins:'m',
  formats:'{"mine":[[0,1,4]]}',expectedFormats:''};
const writes=[];
let latest=state('2',drafts);
async function postMessage(req){
  if(req.op==='state')return latest;
  if(req.rev==='1')return {ok:false,error:'已有更新。'};
  writes.push(req);
  return {ok:true};
}
(async()=>{
  // A different contact changed. The format change must still reach the store.
  await ctx.saveWithRevision(edit,base);
  assert.equal(writes.length,1);
  assert.equal(writes[0].rev,'2');
  assert.equal(writes[0].formats,edit.formats);
  for(const changed of [{origins_private:'a'},{formats_private:'{"mine":[[0,1,1]]}'}]){
    latest=state('3',{...drafts,...changed});
    await assert.rejects(ctx.saveWithRevision(edit,base),/来源或标注/);
  }
  latest=state('4',{...drafts,private:'另一台设备的修改'});
  await assert.rejects(ctx.saveWithRevision(edit,base),/同一份文字/);
  assert.equal(writes.length,1);
})().catch(e=>{console.error(e);process.exitCode=1});
"""
        subprocess.run(["node", "-e", script], cwd=ROOT, check=True, timeout=15)

    @unittest.skipUnless(shutil.which("node"), "Requires Node for the mobile bridge")
    def test_restored_phone_tab_keeps_pending_library_edits(self):
        script = r"""
const assert=require('node:assert/strict');
let dirty=true,reloads=0;
const events={};
const ctx={
  window:{addEventListener:(name,fn)=>{events[name]=fn},deskFormat:{dirty:()=>dirty}},
  document:{querySelector:()=>({append(){}}),createElement:()=>({})},
  location:{hash:'',reload:()=>reloads++},navigator:{},TextEncoder
};
require('node:vm').runInNewContext(require('node:fs').readFileSync('mobile/ui/bridge.js','utf8'),ctx);
events.pageshow({persisted:true});
assert.equal(reloads,0);
dirty=false;
events.pageshow({persisted:false});
assert.equal(reloads,0);
events.pageshow({persisted:true});
assert.equal(reloads,1);
"""
        subprocess.run(["node", "-e", script], cwd=ROOT, check=True, timeout=15)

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
