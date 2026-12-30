// Exercise real pointer hits on linked text, including whitespace and selections.
'use strict';
const assert=require('node:assert/strict');
const {setTimeout:pause}=require('node:timers/promises');
const offline=require('./offline.cjs');

offline('图书馆夜班（模拟）',{viewport:{width:1460,height:880}},async ({page,call,index,errors,bind})=>{
  const writes=[];
  let state=call({op:'new'});
  function setup(op,args){state=call({op,rev:state.rev,...args});return state.added}
  const name='林夏',id=setup('add',{name,role:'馆员'});
  const q='最后谁来关灯？',a='我负责一楼的灯。',b='二楼是同事负责。',c='最后还要查一遍门窗。';
  const outline='换班时间是几点？\n'+q+'\n下一个问题。';
  const ordinary='核对时间',manual='先核对日期';
  const interview='记者：闭馆前怎么分工？\n林夏：'+a+'\n林夏：'+b+'\n林夏：'+c+'\n'+manual+'，再'+ordinary+'。';
  const story='图书馆要闭馆了。\n'+c+'\n馆员这才下班。';
  const runs=[[interview.indexOf(manual),interview.indexOf(manual)+manual.length,68]];
  const formats=JSON.stringify({mine:runs});
  function anchor(body,text){
    const start=body.indexOf(text),end=start+text.length;assert.ok(start>=0);
    return {start,left:body.slice(Math.max(0,start-32),start),right:body.slice(end,end+32),repeated:false};
  }
  function endpoint(tab,text){
    return {person:id,tab,name,text,time:'',source:anchor(tab==='interview'?interview:outline,text)};
  }
  setup('write',{id,tab:'interview',body:interview,origins:'mmmmm',formats,expectedFormats:''});
  setup('record',{id,event:'初访已完成'});
  setup('write',{id,tab:'outline',body:outline});
  setup('material',{doc:'story',body:story,origins:'mmm',formats:'',expectedFormats:''});
  const links=[a,b].map((t,i)=>({id:'pair'+i,a:endpoint('interview',t),b:endpoint('outline',q)}));
  const clip={...endpoint('interview',c),id:'clip',groups:[],flag:'未标记',note:'',target:anchor(story,c)};
  const local={op:'deskLocal',key:'evidence'};
  call({...local,version:'',value:{links,questions:[],clips:[clip]}});
  call({op:'deepLayout',look:{effect:'off',when:'idle',plain:true}});
  call({op:'deepLayout',value:{docs:[[id,'outline',0],[id,'interview',0],['__desk_story__','story',0]]}});
  state=call({op:'state'});
  function bridge(req){
    try{
      if(['dirty','appearance','phone','connect','stickyLayout','assistSettings','aiRoutes','xhsStatus','modelKey'].includes(req.op))return {ok:true};
      if(req.op==='state'||req.op==='plan')return state;
      if(req.op==='deepLayout'||req.op==='deskLocal')return call(req);
      if(req.op==='write'||req.op==='material'){writes.push(req.tab);return state=call(req)}
      throw Error('Unexpected request '+req.op);
    }catch(error){errors.push(error.message);return {ok:false,error:error.message}}
  }
  const el=sel=>page.locator(sel);
  const pane=name=>el('.deep-pane[aria-label="'+name+'"]');
  const plan=pane('林夏 · 访纲'),talk=pane('林夏 · 采访'),draft=pane('稿子');
  const paper=p=>p.locator('.lib-body'),tray=el('#ev-tray'),panel=el('#ev-links');
  async function rect(p,value){
    return paper(p).evaluate((node,text)=>{
      const i=node.textContent.indexOf(text),end=i+text.length,range=document.createRange();
      if(i<0)throw Error('Missing '+text);
      const walk=document.createTreeWalker(node,NodeFilter.SHOW_TEXT);
      let n=0;
      for(let t=walk.nextNode();t;t=walk.nextNode()){
        if(i>=n&&i<n+t.length)range.setStart(t,i-n);
        if(end>n&&end<=n+t.length){range.setEnd(t,end-n);break}
        n+=t.length;
      }
      if(range.toString()!==text)throw Error('Invalid test range');
      const box=range.getBoundingClientRect();
      return {x:box.left+box.width/2,y:box.top+box.height/2,left:box.left+1,right:box.right-1,blank:node.getBoundingClientRect().right-8};
    },value);
  }
  async function click(p,value){const {x,y}=await rect(p,value);await page.mouse.click(x,y)}
  async function stable(){
    await page.waitForFunction(()=>!busy);
    assert.deepEqual(errors,[]);
    assert.equal(await el('#modal').isVisible(),false);
  }
  async function located(p,value){
    await page.waitForFunction(([pane,text])=>Array.from(CSS.highlights.get('lib-locator')||[])
      .some(r=>pane.contains(r.startContainer)&&r.toString()===text),[await p.elementHandle(),value]);
    await stable();
    assert.equal(await panel.isVisible(),false);
  }
  async function noJump(why){
    await pause(400);await stable();
    assert.equal(await page.evaluate(()=>!!CSS.highlights.get('lib-locator')?.size),false,why);
    assert.equal(await panel.isVisible(),false,why);
  }
  const intact=async()=>{
    assert.deepEqual(await Promise.all([plan,talk,draft].map(p=>paper(p).textContent())),[outline,interview,story]);
    assert.deepEqual(JSON.parse(state.people[0].drafts.formats_interview).mine,runs,'manual highlight and underline are preserved');
    assert.equal(state.people[0].drafts.interview,interview);
    assert.deepEqual(errors,[]);
  };
  await bind(bridge);
  await page.goto(index);
  await el('#top [data-do=deep]').click();
  await plan.locator('[data-ev-toggle]').nth(1).waitFor();
  await draft.locator('[data-ev-toggle]').waitFor();
  await stable();await intact();
  await click(talk,manual);await noJump('hand-applied formatting is not a link');
  // A search must neither inherit nor change the format of the selection.
  const authored=paper(talk).locator('.fmt-highlight.fmt-underline');
  await authored.evaluate(n=>{
    n.closest('.lib-body').focus();
    const range=document.createRange();range.selectNodeContents(n);
    const s=getSelection();s.removeAllRanges();s.addRange(range);
  });
  const formatting=async(active)=>{
    await page.waitForFunction(expected=>['highlight','underline'].every(key=>{
      const b=document.querySelector('#deep #lib-tools [data-fmt="'+key+'"]');
      return b.disabled!==expected&&b.getAttribute('aria-pressed')===String(expected);
    }),active);
  };
  await formatting(true);await page.keyboard.press('Meta+f');await formatting(false);
  await page.waitForFunction(word=>[...CSS.highlights.get('deep-match')||[]].some(r=>r.toString()===word),manual);
  await page.keyboard.press('Escape');await formatting(true);
  assert.equal(await page.evaluate(()=>getSelection().toString()),manual);
  await page.keyboard.press('ArrowRight');
  await intact();
  const r=await rect(talk,a);
  await page.mouse.click(r.blank,r.y);await noJump('whitespace after the final linked character');
  await page.mouse.move(r.left,r.y);await page.mouse.down();
  await page.mouse.move(r.right,r.y,{steps:10});await page.mouse.up();
  await noJump('selecting linked text');
  assert.equal(await tray.isVisible(),false);
  assert.equal(await page.evaluate(()=>getSelection().toString()),a);
  assert.equal(await talk.locator('.deep-count strong').textContent(),'已选 '+[...a].length+' 字');
  await click(talk,'一楼');await tray.waitFor();await noJump('click inside a prior selection opens the action tray only');
  await page.keyboard.press('Escape');await tray.waitFor({state:'hidden'});
  await page.keyboard.press('ArrowRight');
  const preview=plan.locator('[data-ev-preview]');
  await preview.click();await click(plan,'谁来');await noJump('preview has no interactive marks');
  await preview.click();
  await page.setViewportSize({width:930,height:660});
  await paper(plan).click();await page.keyboard.press('Meta+a');
  await plan.locator('.deep-count.has-selection strong').waitFor();
  assert.ok(await plan.locator('.deep-head').evaluate(n=>n.scrollWidth<=n.clientWidth));
  await page.keyboard.press('ArrowRight');await page.setViewportSize({width:1460,height:880});
  // Searching and dismissing never alters persistent style runs or the evidence under them.
  await el('[data-dt=find]').click();
  await el('#dt-find select').selectOption('all');
  await el('#dt-find input[type=search]').fill('一楼');
  await page.waitForFunction(()=>[...CSS.highlights.get('deep-match')||[]].some(r=>r.toString()==='一楼'));
  await page.keyboard.press('Escape');
  await el('#dt-find').waitFor({state:'hidden'});
  assert.equal(await page.evaluate(()=>!!CSS.highlights.get('deep-match')?.size),false);
  assert.equal(await authored.textContent(),manual);
  assert.equal(await paper(talk).locator('.fmt-underline,.fmt-highlight').count(),1);
  assert.ok(await page.evaluate(t=>[...CSS.highlights.get('ev-linked')||[]].some(r=>r.toString()===t),a));
  await intact();
  await click(talk,'一楼');await located(plan,q);
  await click(plan,'谁来');await panel.waitFor();
  assert.equal(await panel.locator('[data-ev-jump]').count(),2);
  await panel.locator('[data-ev-jump]').filter({hasText:b}).click();
  await located(talk,b);
  await click(draft,'门窗');await located(talk,c);
  await plan.locator('[data-do=deep-drop]').click();await plan.waitFor({state:'detached'});
  await pause(280);
  assert.deepEqual(await paper(talk).evaluate(n=>[...CSS.highlights.get('ev-linked')].filter(r=>n.contains(r.startContainer)).map(r=>r.toString()).sort()),[a,b].sort());
  await click(talk,'一楼');await plan.waitFor();
  await located(plan,q);await intact();
  assert.deepEqual(writes,[],'navigation never edits either document');
  // An edit after searching and jumping must not inherit any temporary mark.
  await click(talk,'时间。');
  const point=await paper(talk).evaluate(node=>{
    const sel=getSelection(),range=document.createRange();
    range.setStart(node,0);range.setEnd(sel.focusNode,sel.focusOffset);return range.toString().length;
  });
  assert.ok(point>=interview.indexOf(ordinary));
  for(const ch of '与地点')await page.keyboard.insertText(ch);
  await page.waitForFunction(()=>document.querySelector('#deep #lib-save')?.dataset.state==='saved');
  assert.equal(state.people[0].drafts.interview,interview.slice(0,point)+'与地点'+interview.slice(point));
  assert.deepEqual(JSON.parse(state.people[0].drafts.formats_interview).mine,runs);
  for(let i=0;i<3;i++)await page.keyboard.press('Meta+z');
  await page.waitForFunction(()=>document.querySelector('#deep #lib-save')?.dataset.state==='saved');
  await intact();
  assert.equal(call(local).value.links.length,2);
  assert.ok(writes.every(tab=>tab==='interview'));
  console.log('PASS plain click, multiple destinations, closed pane, story excerpt, blank margins, manual formatting, clean preview, drag selection, search dismissal, typing and undo');
}).catch(error=>{console.error(error);process.exitCode=1});
