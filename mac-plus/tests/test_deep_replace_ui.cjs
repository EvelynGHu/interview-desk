// Exercise find, replace and selection counts using only the isolated, fictional project.
'use strict';
const assert=require('node:assert/strict');
const {setTimeout:pause}=require('node:timers/promises');
const offline=require('./offline.cjs');

offline('夜间图书馆（模拟选题）',{viewport:{width:1340,height:860}},async ({page,call,index,errors,bind})=>{
  let state,dirty=false,writing=false,image='';
  const dialogs=[],el=s=>page.locator(s);
  function setup(op,args={}){state=call({op,rev:state?.rev,...args});assert.ok(state.ok,state.error);return state.added}
  const first='馆员 看过整理稿。🌙',second='我的整理稿已存档。\n第二份整理稿也存档了。';
  const marks=end=>({mine:[[2,end,1]],comments:{mine:[[0,end,'核对版本']]}});
  setup('new');
  const a=setup('add',{name:'林夏',role:'馆员'}),b=setup('add',{name:'周远',role:'读者'});
  setup('write',{id:a,tab:'interview',body:first,origins:'m'});
  setup('write',{id:b,tab:'interview',body:second,origins:'ma',formats:JSON.stringify(marks(5)),expectedFormats:''});
  const c=setup('add',{name:'陈默',role:'前馆员'});
  setup('write',{id:c,tab:'outline',body:'归档整理稿'});
  setup('record',{id:c,event:'拒访',confirm:true});
  page.on('dialog',d=>{dialogs.push(d.message());d.dismiss()});
  await bind(async req=>{
    if(req.op==='appearance')return {ok:true,value:{theme:'plum',font:'default',image,shade:60,blur:0}};
    if(req.op==='dirty'){dirty=req.value;return {ok:true}}
    if(['phone','connect','stickyLayout','assistSettings','aiRoutes','xhsStatus','modelKey','deskLocal'].includes(req.op))return {ok:true};
    if(['plan','state'].includes(req.op))return state;
    if(req.op==='deepLayout'){const r=call(req);if(!r.ok)errors.push(r.error);return r}
    if(!['write','material'].includes(req.op)){errors.push(req.op);return {ok:false}}
    if(writing)errors.push('overlapping writes');
    writing=true;
    try{const result=call(req);if(result.ok)state=result;else errors.push(result.error);return result}finally{writing=false}
  });
  const drafts=id=>state.people.find(p=>p.id===id).drafts;
  const checkMarks=end=>{
    const {mine,comments}=JSON.parse(drafts(b).formats_interview);
    assert.deepEqual({mine,comments},marks(end));
  };
  async function saved(left=first,right=second){
    for(let i=0;i<200;i++){
      if(!dirty&&!writing&&drafts(a).interview===left&&drafts(b).interview===right)return;
      await pause(40);
    }
    assert.deepEqual(errors,[]);
    assert.deepEqual([drafts(a).interview,drafts(b).interview,dirty,writing],[left,right,false,false]);
  }
  const input=el('#dt-find input[type=search]'),scope=el('#dt-find select'),to=el('#dt-replace');
  const btn=id=>el('#dt-find [data-dt='+id+']');
  const has=s=>page.waitForFunction(t=>document.querySelector('.dt-result').textContent.includes(t),s);
  const body=i=>el('.deep-pane .lib-body').nth(i);
  const counted=(i,value)=>page.waitForFunction(([i,v])=>document.querySelectorAll('.deep-count')[i].textContent===v,[i,value]);
  const open=async i=>{
    await body(i).click();await page.keyboard.press('Meta+f');await input.waitFor();
    assert.equal(await scope.inputValue(),String(i),'find starts in the pane that has focus');
  };
  await page.goto(index);await el('.hero h1').waitFor();
  for(const id of [a,b])assert.ok(await page.evaluate(id=>!!window.deskDeep.reveal(id,'interview'),id));

  // Whitespace and line breaks are ignored, and a supplementary character counts once.
  await body(0).click();await page.keyboard.press('Meta+a');await counted(0,'已选 9 字 / 共 9 字');
  await body(1).click();await page.keyboard.press('Meta+a');await counted(1,'已选 20 字 / 共 20 字');
  await counted(0,'9 字');
  await page.keyboard.press('ArrowLeft');
  for(let i=0;i<6;i++)await page.keyboard.press('Shift+ArrowRight');
  await counted(1,'已选 6 字 / 共 20 字');

  await page.keyboard.press('ArrowRight');await counted(1,'20 字');
  await open(1);await input.fill('整理稿');await has('1 / 2');
  await to.fill('最终版本');await btn('one').click();
  await saved(first,second.replace('整理稿','最终版本'));checkMarks(6);await counted(1,'21 字');
  await btn('undo').click();await saved();checkMarks(5);await counted(1,'20 字');

  await to.fill('终稿');await btn('all').click();await saved(first,second.replaceAll('整理稿','终稿'));
  assert.equal(drafts(b).origins_interview,'ma','source ownership survives replacement');
  await btn('undo').click();await saved();checkMarks(5);
  await scope.selectOption('all');await has('1 / 3');

  await to.fill('');await btn('all').click();
  assert.equal(dialogs.length,1,'deleting all matches prompts for confirmation');
  assert.equal(await body(0).textContent(),first);assert.equal(await body(1).textContent(),second);
  await saved();

  await to.fill('终稿');await btn('all').click();
  await saved(first.replaceAll('整理稿','终稿'),second.replaceAll('整理稿','终稿'));
  await page.keyboard.press('Meta+z');await saved();checkMarks(5);
  assert.equal(drafts(b).origins_interview,'ma','source ownership survives undo');
  await page.keyboard.press('Escape');assert.ok(!await input.isVisible());
  await open(0);await input.fill('');await input.fill('整理稿');await has('1 / 1');
  await page.keyboard.press('Escape');
  await page.evaluate(id=>!!window.deskDeep.reveal(id,'outline'),c);
  await open(1);await scope.selectOption('all');await has('1 / 4');
  await to.fill('$&终稿');await btn('all').click();
  await saved(first.replaceAll('整理稿',()=>'$&终稿'),second.replaceAll('整理稿',()=>'$&终稿'));
  assert.equal(drafts(c).outline,'归档整理稿');assert.ok(await btn('all').isDisabled());
  await btn('undo').click();await saved();await has('共 4 处');
  assert.ok(await btn('undo').isDisabled());
  // A batch may not overwrite newer text, or partially undo unaffected panes.
  await to.fill('终稿');await btn('all').click();
  const left=first.replaceAll('整理稿','终稿'),right=second.replaceAll('整理稿','终稿');
  await saved(left,right);
  await body(0).click();await page.keyboard.press('Meta+a');await page.keyboard.press('ArrowRight');
  await page.keyboard.insertText('补记');await saved(left+'补记',right);
  await btn('undo').click();
  assert.equal(await body(0).textContent(),left+'补记');assert.equal(await body(1).textContent(),right);
  await body(0).click();await page.keyboard.press('Meta+z');await saved(left,right);
  await page.keyboard.press('Meta+z');await saved(first,right);
  // One pane was already undone directly. Finish the rest in the finder.
  await btn('undo').click();await saved();checkMarks(5);
  await scope.selectOption('1');await has('1 / 2');
  await to.fill('整理稿定稿');await page.keyboard.press('Enter');await has('2 / 2');
  await saved(first,second.replace('整理稿','整理稿定稿'));await btn('undo').click();await saved();
  await page.keyboard.press('Escape');await open(1);await has('共 2 处');
  await btn('one').click();await has('1 / 2');
  assert.equal(await body(1).textContent(),second,'locate first before replacing an unselected match');
  await page.setViewportSize({width:930,height:660});await page.keyboard.press('Escape');
  await body(1).click();await page.keyboard.press('Meta+a');await counted(1,'已选 20 字 / 共 20 字');
  assert.ok(await el('.deep-count.has-selection strong').isVisible());
  assert.ok(await el('.deep-head').evaluateAll(nodes=>nodes.every(n=>n.scrollWidth<=n.clientWidth)));
  // The selection count remains readable when the stacked header folds away.
  await page.keyboard.press('ArrowRight');
  await page.evaluate(()=>!!window.deskDeep.reveal('__desk_story__','story'));
  await body(1).click();await page.keyboard.press('Meta+a');await counted(1,'已选 20 字 / 共 20 字');
  const lane=el('.deep-stack .deep-pane').nth(1);
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('.deep-stack [data-selection]'),'::after').content.includes('已选 20 字'));

  const box=await lane.boundingBox();await page.mouse.move(box.x+box.width/2,box.y+9);
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('.deep-stack [data-selection] .deep-head')).opacity==='1');
  assert.equal(await page.evaluate(()=>getSelection().toString().replace(/\s/g,'')),second.replace(/\s/g,''));
  assert.equal(await lane.locator('.deep-count strong').textContent(),'已选 20 字');
  await page.mouse.move(4,4);await page.keyboard.press('ArrowRight');await counted(1,'20 字');
  assert.equal(await el('[data-selection]').count(),0);
  assert.equal(dialogs.length,1);assert.deepEqual(errors,[]);
  console.log('PASS Deep selection counts, replace one/all, current pane, cross-pane undo, readonly, attribution, styles, notes, autosave and cancel deletion.');
}).catch(error=>{console.error(error);process.exitCode=1});
