'use strict';
const assert=require('node:assert/strict');
const {setTimeout:pause}=require('node:timers/promises');
const offline=require('./offline.cjs');

offline('换软件之后（模拟）',{viewport:{width:1450,height:760},deviceScaleFactor:2},async ({page,call,index,errors,bind})=>{
  const edits=[];
  let state=call({op:'new'}),dirty=false,layout=null;
  function setup(op,args){state=call({op,rev:state.rev,...args});return state.added}
  const one=setup('add',{name:'阿禾',role:'插画师'}),two=setup('add',{name:'乔乔',role:'编辑'});
  const phrase='新的月费安排还没确定。',question='换了软件以后，'+phrase+'旧账号要留多久？';
  const outline=['第一次打开新软件是什么时候？',question,'有哪些东西没办法一起搬走？','决定续费的那天发生了什么？'].join('\n');
  const a='我把会员改成了每月续费，想再观察几个月。';
  const b='我留着旧账号，舍不得那些和它商量过的事。';
  const c='那个月我同时付了两份钱。月底翻账单才发现，两边扣款只隔了一天。';
  const talkA=['[08:06] 记者：现在还会续费吗？','[08:12] 阿禾：'+a,'[14:05] 记者：后来呢？','[14:09] 阿禾：'+c].join('\n');
  const talkB=['[17:35] 记者：你已经搬完了吗？','乔乔 17:42',b].join('\n');
  const middle='搬家没花太多时间。',last='到了月底，她开始重新算这笔账。';
  const story=['三月，她第一次注册了新的账号。',middle,last].join('\n');
  setup('write',{id:one,tab:'outline',body:outline});
  for(const [id,body] of [[one,talkA],[two,talkB]]){
    setup('write',{id,tab:'interview',body,origins:'m'.repeat(body.split('\n').length)});
    setup('record',{id,event:'初访已完成'});
  }
  setup('material',{doc:'story',body:story,origins:'mmm',formats:'',expectedFormats:''});
  call({op:'deepLayout',look:{effect:'off',when:'idle',plain:true}});
  const local=()=>call({op:'deskLocal',key:'evidence'}).value;
  let evidence=local();
  const links=()=>evidence.links||[];
  function bridge(req){
    try{
      if(req.op==='dirty'){dirty=req.value;return {ok:true}}
      if(['appearance','phone','connect','stickyLayout','assistSettings','aiRoutes','xhsStatus','modelKey'].includes(req.op))return {ok:true};
      if(req.op==='state'||req.op==='plan')return state;
      if(req.op==='deepLayout'){
        const reply=call(req);if(req.value)layout=req.value;return reply;
      }
      if(req.op==='deskLocal'){
        const reply=call(req);
        if(req.key==='evidence'&&req.value)evidence=req.value;
        return reply;
      }
      if(req.op==='write'||req.op==='material'){edits.push([req.op,req.tab]);state=call(req);return state}
      throw Error('Unexpected request '+req.op);
    }catch(error){errors.push(error.message);return {ok:false,error:error.message}}
  }
  const el=s=>page.locator(s),pane=name=>el('.deep-pane[aria-label="'+name+'"]'),paper=name=>pane(name).locator('.lib-body');
  const plan='阿禾 · 访纲',draft='稿子',onePane='阿禾 · 采访',twoPane='乔乔 · 采访';
  const tags=name=>pane(name).locator('[data-ev-toggle]:visible');
  const tag=(name,time)=>tags(name).filter({hasText:time});
  const quotes=name=>pane(name).locator('.ev-quote:visible');
  const wait=async(test,what)=>{
    for(let i=0;i<175;i++){
      assert.deepEqual(errors,[]);
      if(!dirty&&await test())return;
      await pause(45);
    }
    assert.fail('Timeout: '+what);
  };
  const stable=async()=>{
    await page.waitForFunction(()=>!busy);
    assert.equal(await el('#modal').isVisible(),false,'Deep must stay on the original panes');
    assert.deepEqual(errors,[]);
  };
  async function intact(document=story,planText=outline){
    await stable();
    const saved=id=>state.people.find(p=>p.id===id).drafts;
    for(const [name,body] of [[onePane,talkA],[twoPane,talkB],[plan,planText],[draft,document]])
      assert.equal(await paper(name).textContent(),body,'clean editor text in '+name);
    assert.deepEqual([saved(one).interview,saved(two).interview,saved(one).outline,state.story.research],[talkA,talkB,planText,document]);
  }
  // Reuse the browser's real selection, typing and undo paths, including text nodes
  // split by styles. Verify both what is painted now and what survives a reload.
  const paint=(name,kind)=>paper(name).evaluate((node,key)=>
    Array.from(CSS.highlights.get(key)||[]).filter(r=>node.contains(r.startContainer)).map(r=>r.toString()),kind);
  async function verify(name,value,body,labels){
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
    assert.deepEqual(errors,[]);
    assert.equal(await paper(name).textContent(),body,'visible text in '+name);
    assert.deepEqual(await tags(name).allTextContents(),labels,'source labels in '+name);
    const ranges=await paint(name,name===plan?'ev-linked':'ev-source');
    assert.deepEqual([...new Set(ranges)],[value],'exact highlight in '+name);
  }
  async function saved(body,text){
    await wait(()=>state.people.find(p=>p.id===one).drafts.outline===text&&state.story.research===body,'saved document text');
    await page.waitForFunction(()=>document.querySelector('#deep #lib-save')?.dataset.state==='saved');
    await intact(body,text);
  }
  async function reload(count=2){
    state=call({op:'state'});
    await page.reload();await el('#top [data-do=deep]').click();
    await paper(plan).waitFor();await wait(async()=>await tags(plan).count()===count,count+' sources after reopening');
    await stable();
  }
  async function select(name,value,placement='replace'){
    await rect(name,value,true);
    if(placement==='before')await paper(name).evaluate(()=>getSelection().collapseToStart());
    if(placement==='after')await paper(name).evaluate(()=>getSelection().collapseToEnd());
  }
  // Resolve a short, unwrapped substring through speaker and formatting spans.
  async function rect(name,value,select=false){
    return paper(name).evaluate((node,[value,select])=>{
      const start=node.textContent.indexOf(value);if(start<0)throw Error('Missing '+value);
      const range=document.createRange(),walk=document.createTreeWalker(node,NodeFilter.SHOW_TEXT);
      let at=0;
      for(let text=walk.nextNode();text;text=walk.nextNode()){
        const end=at+text.length;
        if(at<=start&&start<end)range.setStart(text,start-at);
        if(at<start+value.length&&start+value.length<=end){range.setEnd(text,start+value.length-at);break}
        at=end;
      }
      if(range.toString()!==value)throw Error('Wrong range');
      if(select){node.focus({preventScroll:true});const sel=getSelection();sel.removeAllRanges();sel.addRange(range)}
      const r=Array.from(range.getClientRects()).find(r=>r.width>3&&r.height);
      return {x:r.left+r.width/2,y:r.top+r.height/2,left:r.left+1,right:r.right-1};
    },[value,select]);
  }
  async function add(from,value,to,paragraph,action='link'){
    const {x,y}=await rect(from,value,true);
    await pause(180);assert.equal(await el('#ev-tray').isVisible(),false);
    await page.mouse.click(x,y);await el('[data-ev-pick='+action+']').click();
    await stable();
    const at=await rect(to,paragraph);
    if(action==='link'){
      await page.mouse.move(at.left,at.y);await page.mouse.down();
      await page.mouse.move(at.right,at.y,{steps:12});await page.mouse.up();
    }else await page.mouse.click(at.x,at.y);
    await stable();
  }
  async function toggle(name,time,expected){
    await tag(name,time).click();
    await wait(async()=>await tag(name,time).getAttribute('aria-expanded')===String(expected),time+' toggle');
    await pause(150);
  }
  const located=value=>page.waitForFunction(text=>Array.from(CSS.highlights.get('lib-locator')||[]).some(r=>r.toString()===text),value);
  page.on('dialog',d=>d.accept());
  await bind(bridge);
  await page.goto(index);
  await el('#top [data-do=deep]').click();
  for(const [tab,id] of [['interview',one],['interview',two],['outline',one],['story',null]]){
    await el('.deep-chip[data-tab='+tab+']'+(id?'[data-id="'+id+'"]':'')).click();
  }
  await el('#modal [type=submit]').click();await paper(plan).waitFor();await intact();
  for(const [i,[name,value]] of [[onePane,a],[twoPane,b]].entries()){
    await add(name,value,plan,phrase);
    await wait(async()=>links().length===i+1&&await tags(plan).count()===i+1,'link '+(i+1));await intact();
  }
  await wait(()=>layout?.docs?.length===4,'saved four panes');
  const before=local().links;
  assert.ok(before.every(link=>link.b.text===phrase),'only the dragged phrase should be linked');
  const ids=before.map(link=>link.id).sort(),labels=await tags(plan).allTextContents();
  assert.equal(labels.length,2);assert.ok(labels.some(t=>t.includes('阿禾'))&&labels.some(t=>t.includes('乔乔')));
  let prefix='',value=phrase;
  const text=()=>outline.replace(question,prefix+question.replace(phrase,value));
  const check=()=>verify(plan,value,text(),labels);
  await check();await toggle(plan,'17:42',true);
  assert.deepEqual(await quotes(plan).allTextContents(),[b]);
  await select(plan,'确定','after');
  await page.keyboard.insertText('，');value=value.replace('。','，。');
  await check();
  for(const char of '需要核对'){
    await page.keyboard.insertText(char);value=value.replace('。',char+'。');await check();
  }
  await page.keyboard.press('Backspace');value=value.replace('核对','核');await check();
  await page.keyboard.insertText('实');value=value.replace('核。','核实。');await check();
  await saved(story,text());
  const prior=value;
  await select(plan,'月费安排');await page.keyboard.insertText('扣费方案');
  const revised=value.replace('月费安排','扣费方案');value=revised;await check();
  await page.keyboard.press('Meta+z');value=prior;await check();
  await page.keyboard.press('Meta+Shift+z');value=revised;await check();
  await select(plan,'换了软件','before');
  prefix='补问：';await page.keyboard.insertText(prefix);await check();
  assert.deepEqual(await quotes(plan).allTextContents(),[b],'open quote survives edits');
  await saved(story,text());
  await reload();await check();await intact(story,text());
  assert.deepEqual(local().links.map(l=>l.id).sort(),ids);
  assert.deepEqual(await paint(onePane,'ev-linked'),[a]);
  assert.deepEqual(await paint(twoPane,'ev-linked'),[b]);
  await toggle(plan,'17:42',true);
  assert.deepEqual(await quotes(plan).allTextContents(),[b]);
  await pane(plan).locator('[data-ev-original]:visible').click();await located(b);await stable();
  await add(onePane,a,draft,middle,'story');
  await wait(async()=>state.story.research.includes(a)&&await tags(draft).count()===1,'excerpt with source');
  const manuscript=state.story.research,sourceLabels=await tags(draft).allTextContents();
  assert.equal(manuscript,story.replace(middle,middle+'\n'+a));
  await verify(draft,a,manuscript,sourceLabels);
  await select(draft,'再观察几个月');await page.keyboard.insertText('先试用三个月');
  const revisedQuote=a.replace('再观察几个月','先试用三个月');
  const edited=manuscript.replace(a,revisedQuote);
  await verify(draft,revisedQuote,edited,sourceLabels);await saved(edited,text());
  await toggle(draft,'08:12',true);assert.deepEqual(await quotes(draft).allTextContents(),[a]);
  await reload();
  await wait(async()=>await tags(draft).count()===1,'edited manuscript attribution after reload');
  await verify(draft,revisedQuote,edited,sourceLabels);await check();await intact(edited,text());
  await toggle(plan,'17:42',true);await toggle(draft,'08:12',true);
  assert.deepEqual(await quotes(draft).allTextContents(),[a],'manuscript source must remain verbatim');
  assert.deepEqual(await quotes(plan).allTextContents(),[b]);
  await pane(draft).locator('[data-ev-original]:visible').click();await located(a);await stable();
  assert.deepEqual(local().links.map(l=>l.id).sort(),ids);
  assert.ok(edits.every(([op,tab])=>op==='material'||tab==='outline'),'no interview writes');
  assert.deepEqual(errors,[]);
  // Erasing the entire linked selection leaves its sources in place, even
  // across a save/reopen before any replacement has been typed.
  await select(plan,value);await page.keyboard.press('Backspace');value='';
  const empty=async()=>{
    assert.equal(await paper(plan).textContent(),text());
    assert.deepEqual(await tags(plan).allTextContents(),labels,'sources survive an empty selection');
    assert.ok((await paint(plan,'ev-linked')).every(s=>!s),'do not highlight adjacent text');
  };
  await empty();await saved(edited,text());await reload();await intact(edited,text());
  await empty();assert.deepEqual(local().links.map(l=>l.id).sort(),ids);
  await select(plan,'旧账号要留多久','before');
  for(const char of '换一款软件会更省钱吗？'){
    await page.keyboard.insertText(char);value+=char;
    assert.deepEqual(await tags(plan).allTextContents(),labels,'sources while retyping '+value);
  }
  await check();await saved(edited,text());await reload();await check();await intact(edited,text());
  assert.deepEqual(local().links.map(l=>l.id).sort(),ids);
  // Removing a source explicitly must survive subsequent document undo.
  const remove=pane(plan).locator('[data-ev-remove]:visible').first();
  if(!await remove.isVisible())await toggle(plan,labels[0].includes('08:12')?'08:12':'17:42',true);
  await remove.click();
  await wait(async()=>links().length===1&&await tags(plan).count()===1,'remove exactly one source');
  const retained=labels.slice(1),retainedText=retained[0].includes('08:12')?a:b;
  const retainedId=before.find(l=>l.a.text===retainedText).id;
  const checkRemaining=async()=>{
    await verify(plan,value,text(),retained);
    assert.deepEqual(local().links.map(l=>l.id),[retainedId],'a removed link must stay removed');
    assert.deepEqual(await tags(draft).allTextContents(),sourceLabels,'independent manuscript source');
  };
  await checkRemaining();const rewritten=value;
  await select(plan,'更省钱','after');await page.keyboard.insertText('些');
  value=value.replace('更省钱','更省钱些');await checkRemaining();await saved(edited,text());
  await page.keyboard.press('Meta+z');value=rewritten;await checkRemaining();
  await saved(edited,text());await reload(1);await checkRemaining();await intact(edited,text());
  assert.ok(edits.every(([op,tab])=>op==='material'||tab==='outline'),'no interview writes');
  assert.deepEqual(errors,[]);
  console.log('PASS edited links: comma, typing, deletion, replacement, undo/redo, prefix, two sources, editable manuscript with verbatim quote, reload, locate, erase and rewrite across reload, explicit removal survives edit/undo and reload');
}).catch(error=>{console.error(error);process.exitCode=1});
