"""Direct library edits save one draft field on both desktop and mobile."""
from pathlib import Path
import json
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'skills/interview-desk/scripts'))
import harness


@unittest.skipUnless(shutil.which("node"), "Requires Node for the shared library projection")
class Editor(unittest.TestCase):
    def test_edit_one_source_in_place(self):
        log = [dict(logged="2030-01-01", item=dict(id="demo", event="候选", name="示例"))]
        docs = {"demo": dict(
            private="  甲  \r\n参考一\r\n乙\r\n参考二\r\n旧稿\r\n",
            origins_private="mamaum",
            formats_private='{"mine":[[0,1,1]],"ai":[[0,2,12]],"unknown":[[0,2,5]]}',
            interview="原有采访", invite="另一份稿件")}
        script = r"""
const assert=require('node:assert/strict');
global.window=global;
require('./library.js');
require('./model.js');
require('./format.js');
const {log,docs}=JSON.parse(require('fs').readFileSync(0,'utf8'));
const snapshot={v:1,projects:[{project:'示例',log,docs,card:''}]};
const people=deskModel(snapshot,{op:'state'},'1').people;
const rows=deskLibraryEntries(people);
const mine=rows.find(r=>r.tab==='private'&&r.source==='mine');
assert.equal(mine.body,'甲  \n\n乙');
assert.equal(deskFormat.render('<b>甲',[[3,4,1]]),'&lt;b&gt;<span class="fmt-bold">甲</span>');
let request;
const controller={dirty:()=>false};
let edit;
window.deskFormat={open:args=>{edit=args;return controller}};
assert.equal(deskLibraryAnnotate(mine,people,'笔记',r=>{request=r}),controller);
(async()=>{
  await assert.rejects(edit.onSave([],'甲乙'),/分段空行/);
  await assert.rejects(edit.onSave([],'  '),/保留正文/);
  await assert.rejects(edit.onSave([],'甲'.repeat(71000)+'\n\n乙'),/上限/);
  assert.equal(request,undefined);
  await edit.onSave([[1,3,19],[5,6,4]],' 🌱甲\n\n乙改 ');
  assert.equal(request.body,'  🌱甲\r\n参考一\r\n乙改\r\n参考二\r\n旧稿\r\n');
  assert.equal(request.origins,'mamaum');
  assert.equal(request.expectedFormats,docs.demo.formats_private);
  assert.deepEqual(JSON.parse(request.formats),{mine:[[0,2,19],[4,5,4]],ai:[[0,2,12]],unknown:[[0,2,5]]});
  assert.equal(deskLibraryWrite(request,people),request);
  const payload={project:'示例',rev:'1',...request};
  assert.throws(()=>deskModel(snapshot,payload,'2'));
  const result=deskModel(snapshot,payload,'1');
  const views=deskLibraryEntries(result.people);
  for(const r of rows){
    const next=views.find(v=>v.tab===r.tab&&v.source===r.source);
    if(r!==mine)assert.deepEqual(next,r);
    else assert.equal(next.body,'🌱甲\n\n乙改');
  }
  assert.throws(()=>deskLibraryAnnotate(mine,result.people,'笔记',()=>{}));
  process.stdout.write(JSON.stringify({request,expected:result.people[0].drafts}));
})().catch(e=>{console.error(e);process.exitCode=1});
"""
        reply = subprocess.run(["node", "-e", script], check=True, timeout=15, cwd=ROOT / "mobile/ui",
                               input=json.dumps(dict(log=log, docs=docs)).encode(), stdout=subprocess.PIPE)
        result = json.loads(reply.stdout)
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            folder = root / "示例"
            folder.mkdir()
            harness.save(folder/harness.LOG, log)
            harness.save(folder/harness.TEXT, docs)
            req = dict(project=folder.name, rev=harness.read(folder)[3], **result["request"])
            after = harness.run(root, req)
            self.assertEqual(after["people"][0]["drafts"], result["expected"])
            self.assertEqual(harness.read(folder)[0], log)
            with self.assertRaises(ValueError):
                harness.run(root, req)

    def test_add_paragraphs_without_moving_other_sources(self):
        script = r"""
const assert=require('node:assert/strict');
global.window=global;
require('./library.js');
let opts;
global.deskFormat={open:o=>opts=o};
(async()=>{
  const cases=[
    ['一\n参考\n二','mam','一\n新增\n\n二','一\n新增\n参考\n二','mmam'],
    ['一\n参考\n二','mam','一\n\n二\n\n新增','一\n参考\n二\n\n新增','mammm'],
    ['跟进\n\n参考\n\n结论','mmaam','进展\n\n总结','进展\n\n参考\n\n总结','mmaam'],
    ['参考\n一\n二\n参考','amma','剩一行','参考\n剩一行\n参考','ama'],
    ['一\n相同\n一','mam','相同\n\n一','相同\n相同\n一','mam'],
    ['一','m','<b>原样</b>','<b>原样</b>','m']
  ];
  for(const [body,tags,edited,expected,expectedTags] of cases){
    const people=[{name:'测试',id:'x',drafts:{research:body,origins_research:tags}}];
    const mine=deskLibraryEntries(people).find(r=>r.source==='mine');
    let request;
    deskLibraryAnnotate(mine,people,'资料',r=>{request=r});
    await opts.onSave([],edited);
    assert.equal(request.body,expected);
    assert.equal(request.origins,expectedTags);
    assert.equal(request.expectedFormats,'');
    assert.equal(request.formats,'');
  }
})().catch(e=>{console.error(e);process.exitCode=1});
"""
        subprocess.run(["node", "-e", script], check=True, timeout=15, cwd=ROOT / "mobile/ui")
