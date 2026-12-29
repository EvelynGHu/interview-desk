'use strict';
const assert=require('node:assert/strict');
const {setTimeout:pause}=require('node:timers/promises');
const offline=require('./offline.cjs');

offline('旧访纲恢复测试（模拟）',{viewport:{width:1400,height:860}},async ({page,call,index,errors,bind})=>{
  let state=call({op:'new'}),dirty=false;
  function setup(op,args){state=call({op,rev:state.rev,...args});return state.added}
  const name='阿禾',id=setup('add',{name,role:'插画师'});
  const old='因为新的月费安排到现在还没有完全确定。',changed=old.replace('。','， 。');
  const outline='第一次打开新软件时有什么感受？\n换了软件以后，'+old+'旧账号要留多久？\n有哪些东西没办法一起搬走？';
  const a='我把会员改成了每月续费，想再观察几个月。',b='那个月我同时付了两份钱。';
  const interview='[08:06] 记者：为什么还会续费？\n[08:12] 阿禾：'+a+'\n[14:05] 记者：后来呢？\n[14:09] 阿禾：'+b;
  function endpoint(tab,body,text,time){
    const start=body.indexOf(text),end=start+text.length;
    assert.ok(start>=0);
    return {person:id,tab,name,text,time,source:{start,left:body.slice(Math.max(0,start-32),start),right:body.slice(end,end+32),repeated:false}};
  }
  setup('write',{id,tab:'interview',body:interview,origins:'mmmm'});
  setup('record',{id,event:'初访已完成'});
  setup('write',{id,tab:'outline',body:outline});
  const links=[[a,'08:12'],[b,'14:09']].map(([text,time],i)=>({id:'old-'+i,
    a:endpoint('interview',interview,text,time),b:endpoint('outline',outline,old)}));
  const local={op:'deskLocal',key:'evidence'};
  call({...local,version:'',value:{links,questions:[],clips:[]}});
  // An old build saved the edited document while its two link anchors stayed at the old wording.
  setup('write',{id,tab:'outline',body:outline.replace(old,changed)});
  call({op:'deepLayout',look:{effect:'off',when:'idle',plain:true}});
  call({op:'deepLayout',value:{docs:[[id,'outline',0],[id,'interview',0]]}});
  function bridge(req){
    try{
      if(req.op==='dirty'){dirty=req.value;return {ok:true}}
      if(['appearance','phone','connect','stickyLayout','assistSettings','aiRoutes','xhsStatus','modelKey'].includes(req.op))return {ok:true};
      if(req.op==='state'||req.op==='plan')return state;
      if(req.op==='deepLayout'||req.op==='deskLocal')return call(req);
      if(req.op==='write'){state=call(req);return state}
      throw Error('Unexpected request '+req.op);
    }catch(error){errors.push(error.message);return {ok:false,error:error.message}}
  }
  await bind(bridge);
  const plan=page.locator('.deep-pane[aria-label="阿禾 · 访纲"]'),talk=page.locator('.deep-pane[aria-label="阿禾 · 采访"]');
  const rows=plan.locator('.ev-item:visible');
  async function open(){
    state=call({op:'state'});
    await page.goto(index);
    await page.locator('#top [data-do=deep]').click();
    await rows.nth(1).waitFor();
    assert.equal(await rows.count(),2);
    for(const [stamp,quote] of [['08:12',a],['14:09',b]]){
      const row=rows.filter({hasText:stamp});
      await row.locator('[data-ev-toggle]').click();
      await row.locator('.ev-quote').waitFor();
      if(state.people[0].drafts.interview===interview)assert.equal(await row.locator('.ev-quote').textContent(),quote);
    }
    assert.deepEqual(errors,[]);
  }
  async function marked(pane,value){
    await page.waitForFunction(([node,expected])=>{
      const ranges=Array.from(CSS.highlights.get('ev-linked')||[]).filter(r=>node.contains(r.startContainer));
      return ranges.length>0&&ranges.every(r=>r.toString()===expected);
    },[await pane.elementHandle(),value]);
  }
  async function edit(pane,tab,from,to,expected){
    await pane.locator('.lib-body').evaluate((node,word)=>{
      node.focus();
      const walk=document.createTreeWalker(node,NodeFilter.SHOW_TEXT);
      for(let t=walk.nextNode();t;t=walk.nextNode()){
        const i=t.data.indexOf(word);
        if(i!==-1){getSelection().setBaseAndExtent(t,i,t,i+word.length);return}
      }
      throw Error('Cannot select '+word);
    },from);
    await page.keyboard.insertText(to);
    for(let i=0;i<175&&(dirty||state.people[0].drafts[tab]!==expected);i++)await pause(45);
    assert.equal(state.people[0].drafts[tab],expected);
    await page.waitForFunction(()=>document.querySelector('#deep #lib-save')?.dataset.state==='saved');
    assert.deepEqual(errors,[]);
  }
  const revised=changed.replace('月费安排','扣费方案'),now=a.replace('再观察几个月','先试用三个月');
  const locate=async()=>{
    await rows.filter({hasText:'08:12'}).locator('[data-ev-original]').click();
    await page.waitForFunction(text=>Array.from(CSS.highlights.get('lib-locator')||[]).some(r=>r.toString()===text),now);
  };
  await open();await marked(plan,changed);
  await edit(plan,'outline','月费安排','扣费方案',outline.replace(old,revised));
  await marked(plan,revised);
  assert.deepEqual((await rows.locator('.ev-quote:visible').allTextContents()).sort(),[a,b].sort());
  await open();await marked(plan,revised);
  await edit(talk,'interview','再观察几个月','先试用三个月',interview.replace(a,now));
  await locate();
  await open();await marked(plan,revised);await locate();
  assert.deepEqual(call(local).value.links.map(l=>l.id).sort(),['old-0','old-1']);
  assert.deepEqual(errors,[]);
  console.log('PASS legacy outline punctuation recovery, two expandable sources, continued edits, reload, live interview location and reload');
}).catch(error=>{console.error(error);process.exitCode=1});
