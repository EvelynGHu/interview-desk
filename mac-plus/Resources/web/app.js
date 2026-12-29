'use strict';
const $ = (s)=>document.querySelector(s);
const esc = x=>String(x??'').replace(/[&<>"']/g,a=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[a]));
const isManual=()=>window.deskRouting?.manual()===true;
const icons={
 trash:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
 controls:'M3 6h18M3 17h18M9 3v6m7 5v6',
 wave:'M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4',
 chevrons:'m7 9 5-5 5 5M7 15l5 5 5-5',
 library:'M4 5h3v15H4zM10 3h3v17h-3zM15.5 6l3-.7 3 13.8-3 .7z',
 back:'M20 12H4m7-7-7 7 7 7',
 star:'M12 2.8 15 9l6.8 1-4.9 4.8 1.1 6.7-6-3.2-6 3.2 1.1-6.7L2.2 10 9 9Z',
 later:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM8 12h8',
 restore:'M3 10a9 9 0 1 1 2 8M3 4v6h6',
 brand:'M5 3h13a2 2 0 0 1 2 2v15H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm2 0v17M11 9h5m-5 4h3M3 7h3M3 12h3M3 17h3',
 plus:'M5 12h14M12 5v14',down:'m6 9 6 6 6-6',right:'m9 6 6 6-6 6',close:'M6 6l12 12M18 6 6 18',
 refresh:'M3 11a9 9 0 0 1 15-6l2 2M20 3v5h-5M21 13a9 9 0 0 1-15 6l-2-2m0 4v-5h5',
 story:'M5 3h14a1 1 0 0 1 1 1v16H6a2 2 0 0 1-2-2V4a1 1 0 0 1 1-1Zm15 13H6a2 2 0 0 0-2 2M8 7h8M8 11h5',
 search:'M17.5 10.5a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM16 16l5 5',
 doc:'M6 3h8l5 5v13H5V3h1Zm7 0v6h6M8 13h8M8 17h5',
 arrow:'M5 19 18 6M7 6h11v11',lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
 next:'M3 11 21 3l-7 18-3-8-8-2ZM11 13 21 3',check:'M4 12.5 9 18 20 6',
 copy:'M8 8h13v13H8zM4 16H3V3h13v1',
 spark:'m10 4 1.5 5.6L17 12l-5.5 2.3L10 20l-2-5.7L3 12l5-2.4L10 4ZM19 2v6m-3-3h6M19 16v5m-2.5-2.5h5',
 columns:'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1ZM9 4v16M15 4v16',
 palette:'M12 3a9 9 0 1 0 0 18c1.4 0 2-.9 2-1.9 0-1.3-1-1.6-1-2.7 0-1 .8-1.7 1.9-1.7H17a4 4 0 0 0 4-4.2C21 6.300 17 3 12 3ZM7.500 11.500v.1M10 7.500v.1M14.500 7.500v.1',
 tarot:'M6.500 3h11A1.500 1.500 0 0 1 19 4.500v15a1.500 1.500 0 0 1-1.500 1.500h-11A1.500 1.500 0 0 1 5 19.500v-15A1.500 1.500 0 0 1 6.500 3ZM12 7.200c.5 3 1.300 3.900 4 4.800-2.700.9-3.500 1.800-4 4.800-.5-3-1.300-3.900-4-4.800 2.700-.9 3.500-1.800 4-4.800Z',
 outline:'M4 6h2M10 6h10M4 12h2M10 12h10M4 18h2M10 18h10',
 edit:'M4 16 16 4a2.8 2.8 0 0 1 4 4L8 20l-5 1 1-5Zm10-10 4 4M3 21h18',
};
const ic=(key,size=16)=>`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24"><path d="${icons[key]||''}"/></svg>`;
const b=(action,label,icon='',cls='btn',title='')=>`<button type="button" data-do="${esc(action)}" class="${cls}" ${title?`title="${esc(title)}" aria-label="${esc(title)}"`:''}>${icon?ic(icon):''}${esc(label)}</button>`;
const doc=(label,url)=>`<button type="button" class="doc" data-url="${esc(url)}" title="${esc(label)}">${ic('doc')}<span>${esc(label)}</span>${ic('arrow',14)}</button>`;
let editingBio=false, category='', pendingAI=false, aiSerial=0;
let data, who='', tab='invite', expanded=false, search='', inFlight, draftEditor, toastTimer, modalSubmit, busy=false;
const person=()=>data?.people.find(p=>p.id===who);
const modal=$('#modal');
const groups={contacted:'已接触',starred:'星标受访者',todo:'待推进',booked:'已约时间',wait:'等回复',ref:'同行线索',closed:'已结束',pool:'可采访',deferred:'暂不考虑'};
// The event log gives progress priority over the original contact role.
// Split by role first so that a reply or a star cannot move a relay into interviews.
const rosterLabels={people:'受访者',relays:'中间人'};
let rosterScope='people';
const rosterLast=new Map();
function rosterOf(p){
  return p.group==='ref'||p.drafts.categoryRole==='ref'||['同行转介','同行线索','中间人','代转人'].includes(p.drafts.cat)||
    /同行|代转人|中间人/.test(p.role||'')?'relays':'people';
}
const rosterMembers=(scope=rosterScope)=>data.people.filter(p=>rosterOf(p)===scope);
function rosterGroup(p){
  const group=window.deskRoster.section(p);
  if(rosterOf(p)==='people'||group==='closed'||group==='deferred')return group;
  return p.drafts.roster==='starred'?'starred':'ref';
}
function rosterBuckets(people){
  if(rosterScope==='people')return window.deskRoster.buckets(people);
  const rows={starred:[],ref:[],closed:[],deferred:[]};
  for(const p of people)rows[rosterGroup(p)].push(p);
  return rows;
}
function rosterMatches(p,q){
  return !q||[p.name,p.role,p.via,p.drafts.cat,p.drafts.channel,p.drafts.aliases].join(' ').toLowerCase().includes(q);
}
// Appointments and work due (such as providing an outline) can coexist.
function rosterByProgress(people,key){
  if(key==='booked')return people.filter(p=>window.deskToday.active(p)&&p.time);
  return window.deskRoster.filter(people,key);
}
function rosterFirst(people){
  const rows=rosterBuckets(people);
  return rows.contacted?.[0]||rows.starred[0]||rows.ref?.[0]||people.find(p=>rosterGroup(p)!=='deferred')||people[0];
}
function rosterSwitch(scope){
  if(scope===rosterScope||!Object.hasOwn(rosterLabels,scope))return;
  rosterScope=scope;category='';
  const q=search.trim().toLowerCase();
  const rows=rosterMembers().filter(p=>rosterMatches(p,q));
  const next=rows.find(p=>p.id===rosterLast.get(scope))||rosterFirst(rows);
  pick(next?.id||'');
  if(next)collapsed.delete(rosterGroup(next));
  facets();list();view();
  $('#groups').scrollTop=0;
  $('#groups .person.active')?.scrollIntoView({block:'nearest'});
}
function rosterTabs(){
  const peerCount=rosterMembers('relays').length;
  for(const btn of document.querySelectorAll('#roster-tabs button')){
    btn.setAttribute('aria-pressed',String(btn.dataset.scope===rosterScope));
    btn.querySelector('span').textContent=btn.dataset.scope==='relays'?peerCount:data.people.length-peerCount;
  }
}
let collapsed=new Set(['deferred']);
const tabs={invite:'约访话术',outline:'访纲',research:'资料与采访',private:'私人笔记'};
const sent={'邀约已发':'邀约','访纲已发':'访纲','跟进已发':'跟进','已请代转':'代转'};
const closed=['暂停','拒访','已完成'];
const critical=[...Object.keys(sent),...closed,'已核未发','恢复','代转结束'];
const notify=(m,ms=2600)=>{
  clearTimeout(toastTimer);
  const e=$('#toast');e.textContent=m;e.classList.add('on');
  toastTimer=setTimeout(()=>e.classList.remove('on'),ms);
};
function problem(e){
  const msg=e.message||String(e);
  if(modal.open&&$('#error'))$('#error').textContent=msg;
  else notify(msg,5600);
}
async function request(payload){
  if(isManual()&&['publicAI','ask','saveResearchHistory','applyResearch','browse'].includes(payload.op))
    throw Error('请先在「工作模式」中关闭纯手动模式。');
  const res=await window.webkit.messageHandlers.desk.postMessage(payload);
  if(!res?.ok)throw new Error(res?.error||'本机未返回操作结果，请刷新进度。');
  return res;
}
async function saveWithRevision(p,base){
  const send=rev=>request({project:base?.project,rev,...p});
  try{return await send(base?.rev)}
  catch(err){
    // Rebase only an explicit revision rejection. Never repeat an ambiguous write.
    if((p.op==='add'&&p.cat)||!base?.project||!err.message.startsWith('已有更新。')||!['record','undoPhase','write','add','brief','leads','material'].includes(p.op))throw err;
  }
  const current=await request({op:'state',project:base.project});
  const before=id=>base.people.find(x=>x.id===id);
  const after=id=>current.people.find(x=>x.id===id);
  const stable=id=>{
    const a=before(id),b=after(id);
    return a&&b&&a.name===b.name&&a.role===b.role&&a.via===b.via&&
      a.stop===b.stop&&a.pending===b.pending&&JSON.stringify(a.history)===JSON.stringify(b.history);
  };
  const a=before(p.id),b=after(p.id);
  if(p.op==='material'){
    const field=p.doc||'material',[,{name}]=Object.entries(topicDocs).find(([,d])=>d.field===field);
    if(JSON.stringify(base[field])!==JSON.stringify(current[field]))throw Error(name+'已在别处修改。请先复制当前文字，再刷新核对。');
  }
  if(p.op==='brief'&&base.card!==current.card)throw Error('选题卡有新修改。请保留当前文字，再刷新查看。');
  if(p.op==='write'){
    if(!a||!b||a.name!==b.name||a.stop!==b.stop||a.pending!==b.pending)throw Error('受访者状态有变化。请先保留当前文字，刷新后核对。');
    if(p.tab==='roster'){
      if((a.drafts.roster||'')!==(b.drafts.roster||'')&&(b.drafts.roster||'')!==p.body)
        throw Error('名单标记已在别处修改，请刷新后重新选择。');
      const currentEditor=before(who)?.drafts[tab], latestEditor=after(who)?.drafts[tab];
      if(currentEditor!==latestEditor)throw Error('当前稿件已在别处修改，请刷新后重试。');
    }
    if(p.formatOnly||['research','channel','private','interview','invite','outline'].includes(p.tab)){
      const changed=['formats_','origins_'].some(prefix=>
        (a.drafts[prefix+p.tab]||'')!==(b.drafts[prefix+p.tab]||''));
      if(changed)throw Error('资料来源或标注已在别处修改，请刷新后核对。');
    }
    if(!p.formatOnly&&!Object.hasOwn(p,'formats')&&(b.drafts[p.tab]||'')===p.body)return current;
    if(a.drafts[p.tab]!==b.drafts[p.tab])throw Error('同一份文字已在别处修改。当前输入仍保留，请先复制，再刷新核对。');
  }
  if(p.op==='undoPhase'&&(!stable(p.id)||JSON.stringify(a.previousStage)!==JSON.stringify(b.previousStage)))
    throw Error('此人的进展已变化。请刷新后重新选择进展。');
  if(p.op==='record'){
    if(!a||!b||a.name!==b.name)throw Error('请先核实受访者。');
    const last=b.history.at(-1);
    if(!stable(p.id)&&last?.event===p.event&&['via','when','note','next'].every(k=>(p[k]||'').trim()===last[k])&&!sent[p.event])return current;
    if(!stable(p.id)||(p.intermediary&&!stable(p.intermediary))){
      if(b.stop||b.pending||critical.includes(p.event)||p.intermediary)
        throw Error('此人的进度刚更新为「'+b.label+'」。为避免重复操作，请保留备注并刷新核对。');
      if(!confirm(b.name+' 的最新记录是「'+last.event+'」。仍要追加「'+p.event+'」吗？取消会保留表单。'))
        throw Error('尚未记入，已保留当前表单。');
    }
    const field=p.event==='访纲已发'?'outline':p.event==='邀约已发'?'invite':'';
    if(field&&a.drafts[field]!==b.drafts[field])throw Error('对外稿件已变化，请先核实发出的版本。');
  }
  return send(current.rev);
}
async function write(p){
  p=window.deskLibraryWrite(p,data.people);
  const result=await saveWithRevision(p,data);
  window.queuePhoneSync?.();
  return result;
}
function pick(id,prefer=''){
  if(who!==id)bioMode="research";
  who=id;editingBio=false;
  const p=person();
  if(p){
    const scope=rosterOf(p);
    if(scope!==rosterScope){category='';rosterScope=scope}
    rosterLast.set(scope,p.id);
  }
  tab=p?.stop?(['research','chat'].includes(prefer)?prefer:'private'):(prefer||p?.tab||'invite');
  if(isManual()&&tab==='chat')tab='research';
  if(!prefer&&tab==='research'&&p?.label==='初访已完成')bioMode='interview';
  if(p&&rosterGroup(p)==='closed')expanded=true;
  if(p&&rosterGroup(p)!=='deferred')collapsed.delete(rosterGroup(p));
}
function adopt(d,target='',prefer=''){
  if(data?.project!==d.project){
    search='';category='';expanded=false;collapsed=new Set(['deferred']);library.reset();window.deskDeep?.reset();rosterLast.clear();
    rosterScope=d.people.length&&d.people.every(p=>rosterOf(p)==='relays')?'relays':'people';
  }
  data=d;
  const found=d.people.find(p=>p.id===target)||rosterFirst(rosterMembers());
  pick(found?.id||'',found?.id===target?prefer:'');
  render();
}
async function reload(project='',keep=true,guard=null){
  const d=await request({op:'state',project});
  if(guard&&(!guard()||document.activeElement?.matches('.lib-body')))return false;
  if(isDirty())throw Error('还有未保存的输入，请稍后刷新。');
  adopt(d,keep?who:'',keep?tab:'');
  return true;
}
function render(){
  $('#top').innerHTML=`<div class="brand">${ic('brand',33)}采访台</div><div class="divider"></div>
    <button type="button" class="story" data-do="switch"><span>${esc(data.title||'选择选题')}</span>${ic('down')}</button>
    <div class="fill"></div><div class="tools">
      ${data.project?b('deep','深度','columns','lite','并排打开几份文档，专心对照和写作'):''}
      <div class="tool-pair" id="sync-tools" role="group" aria-label="同步与刷新">
        ${b('refresh','','refresh','icon','刷新本机记录')}
      </div>
      <div class="tool-pair" id="desk-options" role="group" aria-label="手机访问与外观">${window.deskLook?.mount()||''}</div>
      ${!isManual()&&data.suggestions?.length?b('inbox','建议 '+data.suggestions.length,'spark','lite'):''}
      ${data.project?b('library','资料库','library','lite'):''}
      ${data.project?`<div class="tool-pair" role="group" aria-label="选题">
        ${b('brief','选题卡','story')}${b('new','','plus','icon','新选题')}
      </div>`:b('new','新选题','plus','lite')}
    </div>`;
  $('#names').innerHTML=`<div class="listTop"><h2>采访名单</h2><div class="fill"></div>${b('ai-routes','工作模式','controls','route-settings')}
    ${data.project?b('add','','plus','icon add','添加联系人'):''}</div>
    ${data.project?'<button type="button" id="today" data-do="today" aria-haspopup="dialog"></button>':''}
    ${data.project?`<div id="roster-tabs" role="group" aria-label="联系人身份">
      ${Object.entries(rosterLabels).map(([scope,label])=>
        `<button type="button" data-do="roster-switch" data-scope="${scope}" aria-controls="groups">${label} <span></span></button>`).join('')}
    </div>`:''}<div class="search">${ic('search')}
    <input id="search" placeholder="搜人名、团队或渠道" type="search" value="${esc(search)}" aria-label="搜人名、团队或渠道" aria-describedby="search-owner"><div id="facets"></div></div>
    <div id="search-owner" role="status" hidden></div>
    <div id="groups"></div>${data.project?'<div id="desk-assists" role="group" aria-label="选题工具"></div>':''}${data.links.length?`<div class="recfoot">${data.links.slice(0,3).map(l=>doc(l.label.includes('通讯录')?'约访通讯录':l.label.includes('采访准备')?'采访准备稿':l.label,l.url)).join('')}</div>`:''}`;
  $('#search').onkeydown=window.deskToday.searchKey;
  $('#search').oninput=e=>{
    search=e.target.value;
    if(!person()){
      const q=search.trim().toLowerCase();
      const found=rosterFirst(rosterMembers().filter(p=>rosterMatches(p,q)));
      if(found)pick(found.id);
      view();
    }
    list();
  };
  facets();list();view();
  deskAssists.mount(true);
  window.mountPhone?.();
  window.mountConnect?.();
  library.refresh();
  window.deskDeep?.refresh();
  window.deskSticky?.mount();
}
const moreButton=id=>[...document.querySelectorAll('[data-more]')].find(el=>el.dataset.more===id);
let menuAnchor=null,menuScrollTop=0;
const rosterMenu=document.createElement('div');
rosterMenu.className='roster-menu';
rosterMenu.id='roster-menu';
rosterMenu.hidden=true;
rosterMenu.setAttribute('role','menu');
document.body.append(rosterMenu);
function closeRosterMenu(refocus=false){
  if(!menuAnchor)return;
  const anchor=menuAnchor;
  menuAnchor=null;
  anchor.setAttribute('aria-expanded','false');
  rosterMenu.hidden=true;
  rosterMenu.replaceChildren();
  if(refocus&&anchor.isConnected)anchor.focus({preventScroll:true});
}
function openRosterMenu(id){
  const anchor=moreButton(id),p=data.people.find(item=>item.id===id);
  if(menuAnchor===anchor){closeRosterMenu(true);return}
  closeRosterMenu();
  if(!anchor||!p)return;
  menuAnchor=anchor;
  menuScrollTop=$('#groups').scrollTop;
  const mark=p.drafts.roster||'';
  const option=(value,icon,label)=>`<button type="button" role="menuitem" data-do="mark" data-id="${esc(id)}" data-before="${esc(mark)}" data-value="${value}">${ic(icon,17)}${label}</button>`;
  rosterMenu.setAttribute('aria-label',p.name+'的名单操作');
  rosterMenu.innerHTML=option(mark==='starred'?'':'starred','star',mark==='starred'?'取消星标':'星标'+rosterLabels[rosterOf(p)])+
    option(mark==='deferred'?'':'deferred',mark==='deferred'?'restore':'later',mark==='deferred'?'恢复考虑':'暂不考虑')+
      `<button type="button" role="menuitem" data-do="assign-cat" data-id="${esc(id)}">${ic('edit',17)}设置分类</button>`;
  anchor.setAttribute('aria-expanded','true');
  rosterMenu.hidden=false;
  const rect=anchor.getBoundingClientRect(),height=rosterMenu.offsetHeight;
  rosterMenu.style.left=Math.max(8,rect.right-rosterMenu.offsetWidth)+'px';
  rosterMenu.style.top=(rect.bottom+height+12<innerHeight?rect.bottom+4:rect.top-height-4)+'px';
  rosterMenu.firstElementChild.focus({preventScroll:true});
}
document.addEventListener('pointerdown',e=>{
  if(menuAnchor&&!menuAnchor.contains(e.target)&&!rosterMenu.contains(e.target))closeRosterMenu();
},true);
document.addEventListener('focusin',e=>{
  if(menuAnchor&&!menuAnchor.contains(e.target)&&!rosterMenu.contains(e.target))closeRosterMenu();
});
document.addEventListener('keydown',e=>{
  if(!menuAnchor)return;
  if(e.key==='Escape'){e.preventDefault();closeRosterMenu(true)}
  if(['ArrowUp','ArrowDown','Home','End'].includes(e.key)){
    e.preventDefault();
    const items=Array.from(rosterMenu.children),at=items.indexOf(document.activeElement);
    const index=e.key==='Home'?0:e.key==='End'?items.length-1:(at+(e.key==='ArrowDown'?1:-1)+items.length)%items.length;
    items[index].focus({preventScroll:true});
  }
  if(e.key==='Tab')closeRosterMenu(true);
});
window.addEventListener('resize',()=>closeRosterMenu());
window.addEventListener('blur',()=>closeRosterMenu());
document.addEventListener('scroll',e=>{if(menuAnchor&&e.target.id==='groups'&&e.target.scrollTop!==menuScrollTop)closeRosterMenu()},true);

function rosterIndicator(){
  const head=$('#work .hero h1'),mark=person()?.drafts.roster;
  if(!head)return;
  head.querySelector('.hero-mark')?.remove();
  if(mark==='starred'||mark==='deferred'){
    const star=mark==='starred';
    head.insertAdjacentHTML('beforeend',`<span class="hero-mark ${star?'starred':''}" aria-label="${star?'星标'+rosterLabels[rosterScope]:'暂不考虑'}">${star?ic('star',17):'暂不考虑'}</span>`);
  }
}

async function markPerson(el){
  const {id,value,before}=el.dataset;
  const target=data.people.find(item=>item.id===id);
  if(!target||(target.drafts.roster||'')!==before)throw Error('名单标记已变化，请刷新后重新选择。');
  const old=person();
  const result=await write({op:'write',tab:'roster',id,body:value,clear:!value});
  data=result;
  if(value!=='deferred'){
    const key=rosterGroup(data.people.find(p=>p.id===id));
    collapsed.delete(key);
    if(key==='closed')expanded=true;
  }
  facets();
  list();
  // A revision retry can include unrelated edits made on another device.
  const comparable=p=>p&&JSON.stringify({...p,drafts:{...p.drafts,roster:''}});
  if(comparable(old)!==comparable(person())&&!isDirty()&&!editingBio)view();
  window.deskToday.next(person());
  rosterIndicator();
  const next=moreButton(id)||$('#groups [data-fold="deferred"]');
  if(next&&document.activeElement===document.body){
    next.focus({preventScroll:true});
    if(value!=='deferred')next.scrollIntoView({block:'nearest'});
  }
  const msg=value==='starred'?'已加星标':value==='deferred'?'已移到名单底部的「暂不考虑」':before==='starred'?'已取消星标':'已恢复考虑';
  notify(target.name+' · '+msg);
}
function list(){
  closeRosterMenu();
  const q=search.trim().toLowerCase();
  const scrolly=$('#groups').scrollTop;
  const scope=progressKey(category);
  rosterTabs();
  const people=rosterMembers().filter(p=>(!category||scope||(p.drafts.cat||NO_CAT)===category)&&rosterMatches(p,q));
  const rows=scope?{[scope]:rosterByProgress(people,scope)}:rosterBuckets(people);
  $('#groups').innerHTML=Object.entries(groups).map(([g,groupName])=>{
    const title=g==='starred'?'星标'+rosterLabels[rosterScope]:groupName;
    const pool=rows[g];
    if(!pool?.length)return '';
    const hidden=(!q&&!category)&&(g==='closed'?!expanded:collapsed.has(g));
    const foldable=['contacted','closed','ref','pool','deferred'].includes(g)&&!q&&!category;
    return (foldable?`<button type="button" class="group ${g}" data-do="toggle" data-fold="${g}" aria-expanded="${!hidden}">${ic(hidden?'right':'down',13)} ${title} <span>${pool.length}</span></button>`:
        `<div class="group ${g}">${g==='starred'?ic('star',13):''}${title} <span>${pool.length}</span></div>`)+(hidden?'':pool.map(p=>{
      const info=p.role||p.via||'身份待补充';
      const label=p.label===groups[g]?(g==='pool'?p.drafts.cat||'':''):p.label;
      const star=p.drafts.roster==='starred'?`<span class="starred" role="img" aria-label="星标${rosterLabels[rosterScope]}">${ic('star',13)}</span>`:'';
      return `<div class="roster-row">
        <button type="button" data-person="${esc(p.id)}" data-group="${p.group}" data-color="${data.people.indexOf(p)%3}" class="person ${who===p.id?'active':''}" aria-pressed="${p.id===who}">
          <span class="letter">${esc([...p.name][0])}${star}</span><span class="desc"><strong title="${esc(p.name)}">${esc(p.name)}</strong><small title="${esc(info)}">${esc(info)}</small>
          ${label?`<span class="status" title="${esc(label)}">${esc(label)}</span>`:''}
          ${p.time&&window.deskToday.active(p)?`<span class="roster-time" title="${esc(p.time)}">${esc(p.time)}</span>`:''}</span>
        </button>
        <button type="button" class="roster-more" data-do="more" data-more="${esc(p.id)}" title="${esc(p.name)}的更多操作" aria-label="${esc(p.name)}的更多操作" aria-haspopup="menu" aria-controls="roster-menu" aria-expanded="false"><svg width="18" height="16" viewBox="0 0 18 16" aria-hidden="true"><circle cx="3" cy="8" r="1.5"/><circle cx="9" cy="8" r="1.5"/><circle cx="15" cy="8" r="1.5"/></svg></button>
      </div>`;
    }).join(''));
  }).join('')||`<div class="empty">${q||category?'没有找到匹配的人':'暂无'+rosterLabels[rosterScope]}</div>`;
  $('#groups').scrollTop=scrolly;
  window.deskToday.paint();
}
function view(){
  if(draftEditor?.dirty())throw Error('正在保存文字，请稍后再切换。');
  unmountDraft();
  if($('#library')||$('#deep')){$('#work').replaceChildren();return}
  const p=person();
  $('#context').innerHTML='';
  if(!p){
    context();
    if(data.project&&search.trim()){
      $('#work').innerHTML=`<div class="empty">${ic('search',34)}<h2>没有匹配的${rosterLabels[rosterScope]}</h2><p>可以更换关键词，或切换左侧名单。</p></div>`;
      return;
    }
    if(data.project&&rosterScope==='relays'){
      $('#work').innerHTML=`<div class="empty">${ic('story',34)}<h2>暂无中间人</h2>
        <p>在这里管理协助转介的同行和代转人。</p>${b('add','添加中间人','plus','main')}</div>`;
      return;
    }
    $('#work').innerHTML=`<div class="empty">${ic('story',34)}<h2>${data.project?'从第一位受访者开始':'为一篇稿子建个选题'}</h2>
        <p>${data.project?'加上姓名或昵称，就可以准备邀约、记录回复和整理访纲。':'每篇稿子的联系人、约访进度和工作稿分开保存。'}</p>
        <div class="tools">${data.project?b('add','添加联系人','plus','main')+(isManual()?'':b('assist-start','帮我找人','spark','lite')):b('new','新选题','plus','main')}</div></div>`;
    return;
  }
  const activeTab=tab==='private'?'research':tab;
  $('#work').innerHTML=`<div class="hero"><div class="hero-id"><h1>${esc(p.name)}${b('edit-person','','edit','icon hero-edit','编辑受访者信息')}</h1>
    <p class="role">${esc([p.role,p.via&&p.via.length<30?p.via:'',p.drafts.cat].filter(Boolean).join('　·　')||'身份待核实')}</p></div>
    ${b('recordings',isManual()?'转写稿':'录音转写/整理',isManual()?'doc':'wave','btn')}
    ${b('record',p.stop?'补充记录':'记进展','plus','lite')}</div>
    <div class="tabs">${['invite','outline','research'].map(k=>`<button type="button" data-tab="${k}" class="${k===activeTab?'active':''}" aria-pressed="${k===activeTab}">${tabs[k]}</button>`).join('')}${rosterOf(p)==='people'?b('follow-review','什么没问','','gap-launch','对照采访、访纲和选题，查看我的问法'):''}</div>
    <div id="draft"></div><div id="bar"></div>`;
  rosterIndicator();
  // The name and the role open the form; the pencil is its keyboard and screen reader entry.
  for(const part of document.querySelectorAll('#work .hero-id>*')){
    part.title='点击编辑姓名、身份、分类和渠道';
    part.onclick=e=>{
      if(e.target.closest('button')||String(getSelection()))return;
      const edit=$('#work .hero-edit');
      edit.dataset.focus=part.matches('.role')?'role':'name';
      edit.click();
    };
  }
  if(tab==='chat'&&window.mountConversation){context();$('#work').scrollTop=0;return}
  draft();context();$('#work').scrollTop=0;
}
function bodyText(row,body,runs,q='',comments=row.comments||[],offset=0){
  const styled=(value,pos)=>window.deskFormat.render(value,runs,offset+pos,q,comments);
  if(!body.includes('https://')||['invite','outline'].includes(row.tab))return styled(body,0);
  // Keep URLs literal in the document so selection offsets are lossless.
  let start=0,html='';
  for(const m of body.matchAll(/^https:\/\/[^\s<>"]+$/gm)){
    try{
      const url=new URL(m[0]);
      if(url.username||url.password)continue;
      html+=styled(body.slice(start,m.index),start);
      html+=`<span class="lib-url" data-url="${esc(m[0])}" title="按住 ⌘ 点按打开链接">${styled(m[0],m.index)}</span>`;
      start=m.index+m[0].length;
    }catch{}
  }
  return html+styled(body.slice(start),start);
}
// All speaker labels are visual. Keep every offset in the original text.
const speakers=window.deskSpeakers;
function turnText(row,body,runs,q,comments,start,stop,header){
  const paint=(a,b)=>bodyText(row,body.slice(a,b),runs,q,comments,a);
  if(!header)return paint(start,stop);
  const {stampEnd,end}=header;
  const crosses=at=>q.length>1&&body.slice(Math.max(start,at-q.length+1),
    Math.min(stop,at+q.length-1)).toLowerCase().includes(q);
  if((stampEnd&&crosses(start+stampEnd))||crosses(start+end))return '<span>'+paint(start,stop)+'</span>';
  return (stampEnd?'<span class="speaker-time">'+paint(start,start+stampEnd)+'</span>':'')+
    '<span class="speaker-label">'+paint(start+stampEnd,start+end)+'</span>'+paint(start+end,stop);
}
function libraryBody(row,body,runs,q='',comments=row.comments||[],asParts=false,paragraphs=false){
  const interview=row.tab==='interview';
  if(!body||(!interview&&!paragraphs))return bodyText(row,body,runs,q,comments);
  const lines=body.split('\n'),voices=new Map(),headings=new Set();
  // Headings and their colons never participate in dialogue detection.
  if(interview&&runs.some(r=>r[2]&384)){
    let at=0,r=0;
    for(let i=0;i<lines.length;i++){
      const end=at+lines[i].length;
      while(r<runs.length&&runs[r][1]<=at)r++;
      for(let k=r;k<runs.length&&runs[k][0]<end;k++)if(runs[k][2]&384){headings.add(i);break}
      at=end+1;
    }
  }
  const rows=interview?speakers.scan(lines,row.name||'',headings):[];
  const blocked=paragraphs||body.length>=1800&&lines.length>1;
  if(!blocked&&!rows.some(h=>h.key))return bodyText(row,body,runs,q,comments);
  const segments=[];
  let offset=0,voice=null;
  for(let i=0;i<lines.length;i++){
    const start=offset;
    const info=rows[i];
    let header=info?.key?info:null,id,hue;
    offset+=lines[i].length+1;
    if(header?.alone){
      if(rows[i+1]?.flow==='speech')offset+=lines[++i].length+1;
      else header=null;
    }
    if(header){
      if(!voices.has(header.key))voices.set(header.key,voices.size);
      id=voices.get(header.key);
      hue=[262,165,34,210,340,82][id]??Math.round(id*137.508%360);
    }
    const seg={start,stop:offset-1,header,id,hue};
    segments.push(seg);
    if(!interview)continue;
    if(header){voice=seg;continue}
    // Paragraphs right below a turn still belong to it. A blank line, a heading
    // or a marker line ends the turn, and an editor's note is nobody's voice.
    const flow=info.flow;
    if(flow==='end')voice=null;
    else if(flow==='speech'&&voice){seg.more=true;seg.id=voice.id;seg.hue=voice.hue}
  }
  // Runs are normalized and sorted. Pass only the runs that touch this
  // paragraph to the formatter, even on a structural edit or initial load.
  let first=0;
  const parts=segments.map(({start,stop,header,id,hue,more},i)=>{
    while(first<runs.length&&runs[first][1]<=start)first++;
    let limit=first;
    while(limit<runs.length&&runs[limit][0]<=stop)limit++;
    const local=runs.slice(first,limit);
    let text=turnText(row,body,local,q,comments,start,stop,header);
    const br=stop<body.length?bodyText(row,'\n',local,q,comments,stop):'';
    if(blocked)text+=br||(!text?'<br>':'');
    if(header||more){
      let style='--voice-hue:'+hue;
      const prev=segments[i-1],next=segments[i+1];
      if(prev?.hue!=null)style+=';--above-hue:'+prev.hue;
      if(next?.hue!=null)style+=';--below-hue:'+next.hue;
      text='<span class="'+(blocked?'paper-part ':'')+(more?'speaker-more':'speaker-turn')+'" data-speaker="'+id+'" style="'+style+'">'+text+'</span>';
    }else if(blocked)text='<span class="paper-part">'+text+'</span>';
    return blocked?text:text+br;
  });
  return blocked&&asParts?parts:parts.join('');
}
// One edit within a paragraph leaves the global voice palette intact unless
// the speaker identity, timestamp-only pairing, or a neighbour's role changes.
function libraryPart(row,body,runs,q,comments,{start,oldText,text,speaker}){
  if(row.tab!=='interview'){
    const stop=start+text.length;
    return bodyText(row,text,runs,q,comments,start)+(stop<body.length?bodyText(row,'\n',runs,q,comments,stop):!text?'<br>':'');
  }
  const owner=speakers.key(row.name||'');
  const oldLines=oldText.split('\n'),lines=text.split('\n');
  if(oldLines.length!==lines.length||lines.length>2)return;
  const now=speakers.line(lines[0],owner);
  // A changed name or boundary can promote/demote names elsewhere. Ordinary
  // typing inside a turn needs no transcript scan or replacement of its peers.
  for(let i=0;i<lines.length;i++){
    const prev=speakers.line(oldLines[i],owner),next=i?speakers.line(lines[i],owner):now;
    if(prev.key!==next.key||prev.explicit!==next.explicit||prev.alone!==next.alone||
       prev.role!==next.role||prev.asks!==next.asks||prev.flow!==next.flow||
       (prev.flow==='end'&&!prev.key&&!!oldLines[i].trim()!==!!lines[i].trim()))return;
  }
  if(speaker&&(!now.key||now.alone!==(lines.length===2)))return;
  const stop=start+text.length;
  const inner=turnText(row,body,runs,q,comments,start,stop,speaker?now:null);
  return inner+(stop<body.length?bodyText(row,'\n',runs,q,comments,stop):!inner?'<br>':'');
}
function unmountDraft(){
  draftEditor?.dispose();draftEditor=null;
}
function isDirty(){return !!(draftEditor?.dirty()||library.dirty()||window.deskDeep?.dirty())}
async function saveEdit(){
  await window.deskSticky?.flush();
  await library.flush();
  await window.deskDeep?.flush();
  await draftEditor?.flush();
  if(isDirty())throw Error('请先完成当前输入。');
}
function draft(){
  unmountDraft();
  const p=person(),mode=tab==='research'?bioMode:tab;
  const internal=mode!=='invite'&&mode!=='outline';
  const locked=p.stop&&(!internal||mode==='channel');
  const text=(p.drafts[mode]||'').replace(/\r\n?/g,'\n');
  const row={name:p.name,id:p.id,tab:mode,body:text,runs:window.deskDraftRuns(p.drafts,mode),
    comments:window.deskDraftComments(p.drafts,mode)};
  const label=sectionNames[mode]||tabs[mode];
  const hints={
    invite:isManual()?'在这里写给这位受访者的邀约。':'写给这位受访者的邀约，或交给助手起草。',outline:'在这里写访纲。只供自己看的追问，可以记在私人笔记里。',
    research:'写下公开资料或粘贴原文，把来源网址单独放一行。',channel:'记录公开主页、工作邮箱或转介人。',
    interview:isManual()?'在这里写采访记录，或从「转写稿」追加已有文字。':'在这里写采访记录，或从「录音转写/整理」追加转写稿或整理稿。',private:'记下需要核实的线索和下次要问的问题。'
  };
  // The four shared documents show their comments in the library only.
  // Keep the anchors in the editor state so edits here still move them.
  const paint=(row,body,runs,comments,asParts)=>libraryBody(row,body,runs,'',internal?[]:comments,asParts);
  const container=$('#draft');
  container.innerHTML=`${internal?profileSwitcher(mode):''}
    ${locked?'':window.deskPaper.toolbar}
    <div class="paper-pages" ${internal?'id="bio"':''}>
      <article data-row="0"><p class="lib-body${mode==='interview'?' interviewnote':''}" role="textbox" aria-multiline="true"
        aria-label="${esc(label)}正文" data-placeholder="${esc(locked?'本轮已停止联系。':hints[mode])}"
        contenteditable="${locked?'false':'plaintext-only'}" aria-readonly="${locked}" spellcheck="false" autocorrect="off">${paint(row,text,row.runs,row.comments)}</p></article>
    </div>
    <div class="paper-info"><small id="length"></small><div id="under"></div>${locked?'<small>已归档</small>':''}</div>`;
  $('#bar').innerHTML=mode==='invite'&&window.deskXHS?deskXHS.bar(p):locked||mode==='private'||mode==='interview'||isManual()&&internal?'':`<div class="bar">
    ${isManual()?'':b('assist','交给助手','spark','btn')}<div class="fill"></div>
    ${internal?'':b('copy',mode==='invite'?'复制邀约':'复制访纲','copy','main')}</div>`;
  function info(body){
    $('#length').textContent=[...body.replace(/\s/g,'')].length+' 字';
    const hint=$('#under'),copy=$('#bar [data-do=copy]');
    if(copy)copy.disabled=!body.trim()||!!person().pending;
    hint.textContent=locked?'本轮已停止联系。':internal?'':'复制后请自行发送，再记进展。';
    if(mode==='invite')window.deskXHS?.hint(person(),body);
    if(mode==='private')hint.textContent='笔记不会随邀约或访纲一起复制。';
    if(internal&&/^https:\/\/[^\s<>\x22]+$/m.test(body))hint.textContent='按住 ⌘ 点按网址打开来源。';
  }
  info(text);
  if(locked){
    if(!internal&&row.comments?.length)draftEditor=window.deskPaper.readOnly(container,row);
    return;
  }
  container.querySelector('.paper-info').append(container.querySelector('#lib-save'));
  const live=()=>container.isConnected&&!$('#library')&&!$('#deep')&&who===p.id&&mode===(tab==='research'?bioMode:tab);
  // Emptying a page saves like any other edit. Until new text arrives, remember who
  // wrote the old lines, so that an undo does not credit AI notes to the reporter.
  let emptied=null;
  async function persist(row,snapshot){
    await window.deskSticky?.flush();
    if(!live())throw Error('当前稿件已变化，请先保留修改。');
    const current=person(),base=data;
    const stored=current.drafts,expectedFormats=stored['formats_'+mode]||'';
    const empty=!snapshot.body.trim(),before=!stored[mode]&&emptied;
    if(empty&&!stored[mode])return;
    const change=empty?{body:'',clear:true,formats:'',expectedFormats}:
      window.deskDraftPatch(before||stored,mode,snapshot.body,snapshot.runs,snapshot.comments);
    if(before&&!empty){delete change.formatOnly;change.expectedFormats=expectedFormats}
    if(change.formatOnly&&change.formats===change.expectedFormats)return;
    inFlight=write({op:'write',id:row.id,tab:mode,...change});
    let d;
    try{d=await inFlight}finally{inFlight=null}
    const saved=d.people.find(x=>x.id===row.id)?.drafts;
    if(!live()||base!==data||d.project!==base.project||!saved||(saved[mode]||'')!==change.body)
      throw Error('保存结果有变化，请先保留修改，再刷新核对。');
    emptied=empty?stored:null;
    data=d;
    context();list();
  }
  draftEditor=window.deskPaper.mount({root:container,entries:[row],save:persist,onEdit:info,
    paintPart:(row,body,runs,comments,part)=>libraryPart(row,body,runs,'',internal?[]:comments,part),
    paint,showComments:!internal,showTidy:true,checkTidy:(row,next,whole)=>{
      // Every changed line would be credited to the reporter from here.
      if(whole&&internal&&/[au]/.test(person().drafts['origins_'+mode]||''))
        throw Error('这一栏混有 AI 资料，请到资料库里分别整理。');
    }});
}
function timeline(p,all=false){
  const records=p.history.slice().reverse();
  return `<div class="logList">${(all?records:records.slice(0,3)).map(h=>`<div class="logline"><div class="row"><span>${esc(h.event)}${h.via?' · '+esc(h.via):''}</span><time>${esc(h.logged.slice(5,10).replace('-','/'))}${all?' '+esc(h.logged.slice(11,16)):''}</time></div>
    ${h.note||h.when||h.next?`<p>${esc([h.when,h.note,all&&h.next?'下一步 · '+h.next:''].filter(Boolean).join('　'))}</p>`:''}</div>`).join('')}</div>`;
}
// Two documents belong to the topic instead of a person: its public material and the
// article itself. They are kept beside the drafts under reserved keys, so sync and
// backups carry them.
const topicDocs={
  topic:{id:'__desk_material__',field:'material',name:'选题公开资料',note:'和选题有关，不属于某位受访者',
    hint:'在这里写或直接粘贴：报道、数据、法规、论文，把来源网址单独放一行。Markdown 会自动整理成标题和列表。'},
  story:{id:'__desk_story__',field:'story',name:'稿子',note:'这个选题的稿子',hint:'在这里写稿。'}
};
const TOPIC=topicDocs.topic.id,topicName=topicDocs.topic.name;
function topicRow(from=data,tab='topic'){
  const {id,field,name}=topicDocs[tab],d=from[field]||{};
  return {id,tab,source:'mine',name,role:'',category:'',body:(d.research||'').replace(/\r\n?/g,'\n'),
    runs:window.deskDraftRuns(d,'research'),comments:window.deskDraftComments(d,'research')};
}
// Unlike a person's notes, these pages may start empty and may be emptied again.
// Resolves to true when something was written.
async function saveTopic(row,{body,runs,comments}){
  const base=data,{field}=topicDocs[row.tab],same=(a,b)=>['body','runs','comments'].every(k=>JSON.stringify(a[k])===JSON.stringify(b[k]));
  if(!same(topicRow(base,row.tab),row))throw Error('这份资料已在别处修改。请先复制当前文字，再刷新核对。');
  const next=body.trim(),lead=body.length-body.trimStart().length,stored=base[field]||{};
  const shift=list=>list.map(([a,b,v])=>[Math.max(0,a-lead),Math.min(next.length,b-lead),v]).filter(([a,b])=>a<b);
  if(!next&&!row.body)return false;
  const patch=next?window.deskDraftPatch(stored,'research',next,shift(runs),shift(comments)):
    {body:'',clear:true,formats:'',expectedFormats:stored.formats_research||''};
  if(patch.formatOnly&&patch.formats===patch.expectedFormats)return false;
  const result=await write({op:'material',doc:field,...patch}),saved=topicRow(result,row.tab);
  if(data!==base||result.project!==base.project||saved.body!==next)throw Error('保存结果有变化，请先保留当前文字，再刷新核对。');
  data=result;
  Object.assign(row,saved);
  return true;
}
// Every heading with its place in the text. One entry per paragraph, even when
// other styles split its title into separate runs.
function headingsOf(body,runs){
  const items=[];
  let from=0;
  for(const [a,b,mask] of runs){
    const level=(mask>>7)&3;
    if(!level)continue;
    for(let at=Math.max(from,a);at<b;at=from){
      const left=body.lastIndexOf('\n',at-1)+1,end=body.indexOf('\n',at);
      from=end<0?body.length+1:end+1;
      const line=body.slice(left,from-1),text=line.trim();
      if(!text)continue;
      const start=left+line.length-line.trimStart().length;
      items.push({level,start,end:start+text.length,label:text.length>160?text.slice(0,160)+'…':text});
    }
  }
  return items;
}
// A small page in the side column: what is in there, at a glance.
function topicCard(){
  const {body,runs}=topicRow(),lines=[];
  let at=0,titles=0;
  for(const raw of body.split('\n')){
    const start=at,text=raw.trim();
    at+=raw.length+1;
    if(!text)continue;
    const title=runs.some(([a,b,m])=>m&384&&a<start+raw.length&&b>start);
    if(title)titles++;
    lines.push({text:text.slice(0,60),title});
  }
  // With an outline of its own, the headings say more than the first paragraph.
  const shown=(titles>1?lines.filter(l=>l.title):lines).slice(0,4);
  const count=[...body.replace(/\s/g,'')].length,links=new Set(body.match(/https?:\/\/[^\s<>"）】)]+/g)||[]).size;
  return `<div class="action topic-card"><button type="button" data-do="lib-topic" title="打开${topicName}">
    <span class="topic-head">${ic('doc',16)}${topicName}<small>${shown.length?count.toLocaleString('zh-CN')+' 字'+(links?' · '+links+' 个链接':''):''}</small>${ic('arrow',15)}</span>
    <span class="topic-text ${shown.length?'':'blank'}">${shown.length?shown.map(l=>`<span class="${l.title?'title':''}">${esc(l.text)}</span>`).join(''):
      '放和选题有关的报道、数据…'}</span></button></div>`;
}
function context(){
  const p=person();
  if(!p){$('#context').innerHTML=data.project?topicCard():'';return}
  const row=(k,v,blank='未确认',confirmed=false)=>`<div><dt>${k}</dt><dd class="${!v?'off':confirmed?'yes':''}">${esc(v||blank)}</dd></div>`;
  const invite=p.invite==='已发'?(p.follow?'已发 · 已跟进':'已发'):p.invite==='已请代转'?'已请代转':(p.invite.includes('草稿')||p.drafts.invite)?'有草稿':'';
  $('#context').innerHTML=topicCard()+`
    <section class="sec"><h3>约访进度</h3><dl class="meter">${row('邀约',invite,'未登记',p.invite==='已发')}${p.phase?row('阶段',p.label,'',!p.stop):''}${!p.phase||p.reply?row('回复',p.reply,'未确认',!!p.reply&&p.reply!=='拒访'):''}${row('访纲',p.outline||(p.drafts.outline?'草稿':''),'未准备',p.outline==='已发')}${row(p.phase?'追访时间':'时间',p.time,'未约定',!!p.time)}</dl></section>
    <section class="sec timeline"><div class="row"><h3>最近记录</h3><div class="fill"></div>${b('history','全部 '+p.history.length,'right','')}</div>${timeline(p)}</section>`;
  if(!isManual())window.mountConversation?.(p);
  window.deskXHS?.mount(p);
  window.deskToday.next(p);
}

let dirtySent=false;
window.addEventListener('desk-format-change',()=>signal());
function signal(){
  const value=!!(window.googleDocsDirty?.()||window.deskSticky?.dirty()||isDirty()||modal.open&&modal.dataset.change==='1'||window.conversationDirty?.()||window.deskFormat?.dirty());
  if(value===dirtySent)return;
  dirtySent=value;
  window.webkit.messageHandlers.desk.postMessage({op:'dirty',value}).catch(()=>{});
}
function popup(title,body,accept='',fn=null,wide=false){
  modalSubmit=fn;
  modal.className=wide?'wide':'';
  modal.dataset.change='0';
  modal.innerHTML=`<form><div class="row heading"><h2 id="dialog-title">${esc(title)}</h2><div class="fill"></div>${b('cancel','','close','icon','关闭')}</div>${body}<p id="error" class="error" role="alert"></p>${accept?`<div class="actions">${b('cancel','取消')}<button type="submit" class="main">${esc(accept)}</button></div>`:''}</form>`;
  if(!modal.open)modal.showModal();
  const first=modal.querySelector('input:not([type=checkbox]),select');
  if(first)first.focus();
}
function dismiss(force=false){
  if(!force&&pendingAI){cancelAsk();return}
  if(!force&&modal.dataset.change==='1'&&!confirm('放弃这次还没有保存的修改？'))return;
  modal.close();modal.innerHTML='';modalSubmit=null;signal();
}
modal.oncancel=e=>{e.preventDefault();dismiss()};
modal.oninput=()=>{if(modalSubmit){modal.dataset.change='1';signal()}};
modal.onsubmit=async e=>{
  e.preventDefault();
  if(!modalSubmit||busy)return;
  const send=modal.querySelector('[type=submit]');send.disabled=true;busy=true;
  try{await modalSubmit(Object.fromEntries(new FormData(e.target)));dismiss(true)}
  catch(err){problem(err)}finally{send.disabled=false;busy=false}
};
const field=(label,name,placeholder='',required=false,limit=120)=>`<label>${esc(label)}<input name="${name}" maxlength="${limit}" placeholder="${esc(placeholder)}" ${required?'required':''}></label>`;
const area=(label,name,body='',rows=4,place='')=>`<label>${esc(label)}<textarea rows="${rows}" name="${name}" maxlength="50000" placeholder="${esc(place)}">${esc(body)}</textarea></label>`;
const opts=(arr,sel='',labels={})=>arr.map(v=>`<option value="${esc(v)}" ${v===sel?'selected':''}>${esc(Object.hasOwn(labels,v)?labels[v]:v)}</option>`).join('');
const select=(label,name,items,sel='',labels={})=>`<label>${esc(label)}<select name="${name}">${opts(items,sel,labels)}</select></label>`;
function openBrief(){
  const raw=data.card||'',name=data.project;
  const first=raw.match(/^# +([^\r\n]+)(?:\r?\n(?:\r?\n)?)?/);
  const initial=first?first[1].trim():data.title||name;
  const content=raw.slice(first?.[0].length||0).trimEnd();
  popup('编辑选题卡',`<label>选题标题<input name="title" required maxlength="100" value="${esc(initial)}"></label>
    <p class="hint">本机短名「${esc(name)}」保留不变，受访者和资料仍归在同一选题下。</p>
    ${area('选题与证据','card',content,11,'记录报道方向、待核实的问题和资料链接')}
    ${data.links.map(l=>doc(l.label,l.url)).join('')}`,'保存选题卡',async f=>{
      const title=f.title.trim();
      if(!title)throw Error('请填写选题标题。');
      if(title===initial&&f.card===content)return;
      const card='# '+title+(f.card.trim()?'\n\n'+f.card.trimEnd():'');
      if([...card].length>50000)throw Error('标题和正文合计最多 5 万字。');
      adopt(await write({op:'brief',card}),who,tab);notify('选题卡已保存');
    },true);
  const waiting=cardLeads().people.length;
  if(waiting)modal.querySelector('.heading').insertAdjacentHTML('afterend',
    '<div class="card-leads"><span>选题卡里有 '+waiting+' 位候选人还没进名单</span>'+b('card-leads','加入名单','plus','lite')+'</div>');
  modal.querySelector('.actions').insertAdjacentHTML('afterbegin',
    b('trash-project','删除选题','trash','btn project-danger')+'<div class="fill"></div>');
}
function openProjects(){
  popup('切换选题',data.projects.map((name,n)=>
    '<div class="row project-item">'+b('proj-'+n,name,data.project===name?'check':'story','entry')+
      b('edit-project-'+n,'','edit','icon','编辑选题「'+name+'」')+
      b('delete-project-'+n,'','trash','icon project-danger','删除选题「'+name+'」')+'</div>'
    ).join('')+'<div class="row project-tools">'+b('new','新选题','plus','btn')+
      '<div class="fill"></div>'+b('deleted-projects','最近删除','restore','btn')+'</div>');
}
async function showDeleted(){
  const result=await request({op:'deletedProjects'});
  popup('最近删除',result.deleted.length?
    '<p class="hint">恢复后会打开原选题。找人和盯回复保持关闭。</p>'+
    result.deleted.map(item=>`<div class="row project-item"><span class="fill">${esc(item.project)}</span>
      <button type="button" class="lite" data-do="restore-project" data-project="${esc(item.project)}" data-rev="${esc(item.rev)}">恢复</button></div>`).join(''):
    '<p class="hint">没有已删除的选题。</p>');
}
function confirmProjectTrash(d){
  if(pendingAI||window.conversationRunning?.())throw Error('请等待当前任务结束，再删除选题。');
  if(modal.dataset.change==='1'){
    if(!confirm('放弃选题卡里尚未保存的编辑，继续查看删除确认？'))return;
  }
  const {project,rev,title,people}=d;
  popup('删除选题？',`<p class="project-confirm">${esc(title||project)}</p>
    <p class="hint">${title&&title!==project?'本机短名「'+esc(project)+'」。':''}选题卡、${people.length} 位联系人、采访资料和进度将一起移入本机「最近删除」，可随时恢复。</p>
    <p class="hint">本机找人和盯回复会关闭。其他设备和云端的副本会保留，外部定时任务需单独管理。</p>`,
    '移到最近删除',async()=>{
      await request({op:'trashProject',project,rev});
      deskAssists.forget(project);
      const keep=data.project!==project;
      const next=await request({op:'state',project:keep?data.project:''});
      adopt(next,keep?who:'',keep?tab:'');
      notify('已移到「最近删除」，可从左上角选题菜单恢复。',4600);
    });
  modal.querySelector('[type=submit]').classList.add('project-remove');
  modal.querySelector('.actions [data-do=cancel]').focus();
  signal();
}
function openNew(){
  popup('新选题',field('选题短名','name','例如，年轻人的宠物保险',true,60)+area('核心问题','question','',3,'这篇报道最想弄清楚什么？')+field('媒体、篇幅或交稿时间','meta','可稍后补充'),'建立选题',async f=>{
    const d=await write({op:'new',project:f.name.trim(),card:['# '+f.name.trim(),f.meta,f.question].filter(Boolean).join('\n\n')});
    search='';expanded=false;adopt(d);notify('选题已建立，可以添加第一位受访者了');
  });
}
function openAdd(){
  const relay=rosterScope==='relays';
  popup(relay?'添加中间人':'添加联系人',field('姓名或公开昵称','name','姓名或昵称',true,80)+
    field('身份与机构','role',relay?'如媒体同行、代转人':'如产品负责人、媒体同行')+
    (relay?'<p class="hint">身份中保留「同行」「代转人」或「中间人」即可归入中间人名单。</p>':'')+
    categoryField(getCats().includes(category)?category:'')+field('联系渠道','via','小红书主页、分享链接、微信或邮箱',false,500)+
    area('为什么想找这位','note','',3,relay?'希望请对方协助转介谁？':'一句话记下对方能回答的问题'),'加入名单',async f=>{
    const d=await write({op:'add',name:f.name,role:f.role,via:f.via,note:f.note,cat:chosenCategory(f)});
    search='';category='';adopt(d,d.added);notify('已添加，仅登记为候选');
  });
  if(relay)modal.querySelector('[name=role]').value='代转人';
  setupCategory();
}
// Corrects the registration itself. No progress is recorded and nothing is sent.
function editPerson(focus='name'){
  const p=person();
  if(!p)return;
  const relay=rosterOf(p)==='relays',oldCat=p.drafts.cat||'';
  popup(relay?'编辑中间人':'编辑受访者',field('姓名或公开昵称','name','姓名或昵称',true,80)+
    area('身份与机构','role',p.role,2,relay?'如媒体同行、代转人':'如产品负责人、媒体同行')+
    categoryField(oldCat)+field('联系渠道','via','小红书主页、分享链接、微信或邮箱',false,500)+
    (p.thread?'<p class="hint">已关联小红书会话。盯回复按昵称核对，改名后请确认和对方现在的昵称一致。</p>':''),'保存',async f=>{
    const cat=chosenCategory(f),next={name:f.name.trim(),role:f.role.replace(/\s*\n\s*/g,' ').trim(),via:f.via.trim()};
    if(!next.name)throw Error('请填写姓名或昵称。');
    if(next.role.length>500)throw Error('身份与机构最多 500 字，更多内容可以记在公开资料或私人笔记里。');
    if(cat===oldCat&&['name','role','via'].every(k=>next[k]===(p[k]||'')))return;
    if(next.name!==p.name&&(pendingAI||window.conversationRunning?.()))throw Error('AI 正在处理这位受访者的资料，请等它结束再改名。');
    const d=await write({op:'profile',id:p.id,cat,...next});
    if(next.name!==p.name)window.dispatchEvent(new CustomEvent('desk-person-renamed',{detail:{id:p.id,from:p.name,to:next.name}}));
    if(category&&category!==cat)category='';
    adopt(d,p.id,tab);notify('已更新受访者信息');
  });
  setupCategory();
  modal.querySelector('[name=name]').value=p.name;
  modal.querySelector('[name=via]').value=p.via||'';
  const input=modal.querySelector('[name='+(focus==='role'?'role':'name')+']');
  input.focus();input.setSelectionRange(input.value.length,input.value.length);
}
function record(prefer=''){
  const p=person();
  const events=['收到回复','索要访纲','同意采访','时间已约','另约时间','初访已完成','准备追访','已加好友','已联系','邀约已发','访纲已发','跟进已发','已请代转','代转结束','备注','暂停','拒访','已完成','恢复','已核未发'].filter(ev=>{
    if(ev==='备注')return true;
    if(ev==='恢复')return p.stop==='暂停';
    if(ev==='已核未发')return !!p.pending;
    if(sent[ev])return p.pending?sent[ev]===p.pending:!p.checks[sent[ev]];
    if(p.stop)return false;
    if(ev==='代转结束')return p.invite==='已请代转';
    if(ev==='另约时间')return !!p.time||p.reply==='同意采访';
    return true;
  });
  const labels={'索要访纲':'对方想先看访纲','邀约已发':'我已发出邀约','访纲已发':'我已发出访纲','时间已约':'已确定采访时间','跟进已发':'我已发出跟进消息','已核未发':'已核实上次未发出','已完成':'采访已完成','恢复':'恢复跟进','备注':'只补充备注'};
  const prior=p.phase&&!p.stop&&!p.pending?p.previousStage:null;
  if(prior){
    labels.undoPhase='改回「'+prior.label+'」';
    labels['时间已约']='已确定追访时间';
    events.unshift('undoPhase');
  }
  popup(`记进展 · ${p.name}`,`<div class="hint">只记录实际发生的事。这里不会发送消息。</div>
    ${select('本次进展','event',events,prefer||'备注',labels)}<div id="extra"></div>
    <div id="record-fields">${field('渠道（可选）','via',p.via||'如微信、邮件、即刻')}
    ${area('简短记录','note','',3,'对方的要求或需要记住的细节，不必粘贴完整聊天')}
    <div id="later">${field('下一步（可选）','next','如周三核对对方方便的时间')}</div></div><div id="confirm"></div>`,'记入进度',async f=>{
      if(f.event==='undoPhase'&&prior){
        if([f.via,f.note,f.next].some(t=>t?.trim())&&!confirm('改回原阶段时不会写入刚填的渠道、备注和下一步。仍要更改吗？'))
          throw Error('已保留输入。选择其他进展可以继续编辑。');
        const d=await write({op:'undoPhase',id:p.id});
        adopt(d,p.id);
        notify('进展已改为「'+d.people.find(x=>x.id===p.id).label+'」');
        return;
      }
      const {learnOutline,...eventFields}=f;
      const d=await write({...eventFields,op:'record',id:who,confirm:f.confirm==='on'});
      adopt(d,who);
      const target=d.people.find(x=>x.id===p.id);
      if(f.event==='访纲已发'&&learnOutline==='on'&&p.drafts.outline){
        try{await window.deskFollow.capture(d.project,p.id,'sent',p.drafts.outline)}
        catch(err){notify('进度已保存，实发对照未保存。'+err.message,6500);return}
      }
      const tracked=f.event==='邀约已发'&&target?.thread?.startsWith('https://www.xiaohongshu.com/chat/');
      const unlinked=f.event==='邀约已发'&&!target?.thread&&window.deskXHS?.candidate(target);
      notify(tracked?'已记录发出并关联小红书会话。':unlinked?'已记录发出。请用「关联已发会话」补充原聊天地址，才能检查回复。':'已记入进度',4500);
    });
  const type=modal.querySelector('[name=event]');
  const change=()=>{
    const ev=type.value, peers=data.people.filter(r=>r.id!==p.id&&!r.checks['代转'])
      .sort((a,b)=>Number(rosterOf(b)==='relays')-Number(rosterOf(a)==='relays'));
    const correcting=ev==='undoPhase'&&!!prior;
    $('#record-fields').hidden=correcting;
    modal.querySelector('[type=submit]').textContent=correcting?'保存进展':'记入进度';
    const extra=correcting?`<p class="hint">将「${esc(p.phase)}」改为备注，保留其他记录。${prior.time?'约定时间为 '+esc(prior.time)+'。':''}</p>`:
      ev==='访纲已发'&&p.drafts.outline?
        '<label class="check"><input type="checkbox" name="learnOutline">我发的就是当前访纲，作为「我的问法」的实发对照，仅存本机</label><details><summary>核对当前访纲</summary><div class="preview">'+esc(p.drafts.outline)+'</div></details>':
      ev==='时间已约'?field('双方确认的时间','when','请写明日期、时区和时刻',true):
      ev==='已请代转'?select('代转人','intermediary',peers.map(r=>r.id),'',Object.fromEntries(peers.map(x=>[x.id,x.name+(rosterOf(x)==='relays'?' · 中间人':'')]))):
      ev==='初访已完成'?'<p class="hint">保留初访时间和记录，仍可继续追访。</p>':
      ev==='准备追访'?'<p class="hint">可在下方记下要补问的问题，追访时间另行登记。</p>':
      ev==='索要访纲'?'<p class="hint">只记为想看访纲，保留实际采访意向和时间。</p>':'';
    $('#extra').innerHTML=extra;
    $('#later').hidden=closed.includes(ev)||!!p.stop;
    const ack=ev==='拒访'?'确认停止本轮联系和同行代转':ev==='暂停'?'暂停跟进，直到我明确恢复':ev==='恢复'?'确认要恢复此人的跟进':ev==='已核未发'?'已经查清原消息未发出':ev==='代转结束'?'已核实代转未成':ev==='已完成'?'采访已完成，停止跟进':'我确认这条消息已经发出';
    $('#confirm').innerHTML=critical.includes(ev)?`<label class="check"><input type="checkbox" name="confirm" required>${ack}</label>`:'';
    const disabled=ev==='已请代转'&&!peers.length;
    modal.querySelector('[type=submit]').disabled=disabled;
    $('#error').textContent=disabled?'请先把代转人单独加入名单，或核对其联系状态。':'';
  };
  type.onchange=change;change();
}
async function action(a,el){
  if(isManual()&&(['askNow','assist','inbox','again'].includes(a)||el.dataset.tab==='chat'||a.startsWith('review-')))return;
  if(a==='appearance')return window.deskLook.open();
  if(a==='assist'&&window.conversationRunning?.()){notify('请先等待「追问 AI」的回答，或返回对话停止提问。');return}
  if(a==='cancel'){dismiss();return}
  if(a==='stopAsk'){cancelAsk();return}
  if(a==='askNow'){askNow().catch(problem);return}
  if(a==='watch-thread'){await request({op:'openChrome',url:el.dataset.thread});return}
  if(el.dataset.url){await request({op:'open',url:el.dataset.url});return}
  await saveEdit();signal();
  if(a==='today'||a==='today-open')return window.deskToday.act(a,el);
  if(a==='toggle'){const g=el.dataset.fold;if(g==='closed')expanded=!expanded;else if(collapsed.has(g))collapsed.delete(g);else collapsed.add(g);list();return}
  if(a==='mark')closeRosterMenu();
  if(['assist-start','assist-results','assist-find','assist-watch','assist-retry','assist-inbox','watch-once','watch-analyze','watch-submit'].includes(a))return deskAssists.act(a);
  if(a==='recordings')return window.openRecordings();
  if(a==='ai-routes')return deskRouting.settings();
  if(a==='library'||a.startsWith('lib-')){library.act(a,el);return}
  if(a==='deep'||a.startsWith('deep-'))return window.deskDeep.act(a,el);
  if(a==='roster-switch'){rosterSwitch(el.dataset.scope);return}
  if(a==='more'){openRosterMenu(el.dataset.more);return}
  if(a==='mark'){await markPerson(el);return}
  if(a==='assign-cat'){closeRosterMenu();assignCategory(el.dataset.id);return}
  if(a==='categories'){openCategoryList();return}
  if(el.dataset.person){pick(el.dataset.person);list();view();return}
  if(el.dataset.tab){if(el.dataset.tab==='research')bioMode='research';pick(who,el.dataset.tab);if(person().stop)tab=el.dataset.tab;view();return}
  if(a==='xhs-view'||a==='xhs-review'||a==='xhs-bind'||a==='xhs-probe')return deskXHS.open(a);
  if(plusAction(a))return;
  if(a.startsWith('edit-project-')||a.startsWith('delete-project-')){
    const name=data.projects[Number(a.split('-').at(-1))];
    if(!name)throw Error('请重新选择要编辑的选题。');
    const d=name===data.project?data:await request({op:'state',project:name});
    if(a.startsWith('delete-'))confirmProjectTrash(d);
    else{if(d!==data)adopt(d);openBrief()}
    return;
  }
  if(a.startsWith('proj-')){
    const idx=Number(a.slice(5)),d=await request({op:'state',project:data.projects[idx]});
    dismiss(true);search='';expanded=false;adopt(d);return;
  }
  switch(a){
    case 'refresh':await reload(data?.project||'');signal();notify('已读取最新记录');break;
    case 'switch':openProjects();break;
    case 'deleted-projects':await showDeleted();break;
    case 'trash-project':confirmProjectTrash(data);break;
    case 'restore-project':{
      const {project,rev}=el.dataset;
      await request({op:'restoreProject',project,rev});
      const next=await request({op:'state',project});
      dismiss(true);adopt(next);notify('选题和资料已恢复');break;
    }
    case 'new':openNew();break;
    case 'brief':openBrief();break;
    case 'add':openAdd();break;
    case 'edit-person':editPerson(el.dataset.focus);break;
    case 'record':record();break;
    case 'history':popup('进度记录 · '+person().name,'<p class="hint">显示本机登记时间，实际约定以记录内容为准。</p>'+timeline(person(),true));break;
    case 'follow-review':await window.deskFollow.open();break;
    case 'assist':await window.deskFollow.prepare();assist();break;
    case 'copy':{
      if(!['invite','outline'].includes(tab)||person().stop||person().pending)return;
      const text=person().drafts[tab]?.trim();
      if(!text)return;
      const latest=await request({op:'plan',project:data.project});
      if(latest.rev!==data.rev)throw new Error('进度或稿件有更新，请先刷新核对。');
      await request({op:'copy',text});notify('已复制'+(tab==='invite'?'邀约':'访纲')+'，尚未发送');break;
    }
  }
}
document.addEventListener('click',async e=>{
  const link=e.target.closest('.lib-url');
  if(link&&(e.metaKey||e.ctrlKey)){
    e.preventDefault();request({op:'open',url:link.dataset.url}).catch(problem);return;
  }
  const el=e.target.closest('button');
  if(!el||el.closest('#appearance,#format-editor,#google-docs')||el.getAttribute('type')==='submit'||el.disabled||busy)return;
  busy=true;
  try{await action(el.dataset.do||'',el)}catch(err){problem(err)}finally{busy=false}
});
document.addEventListener('keydown',e=>{
  if(modal.open||$('#google-docs')?.open||$('#appearance')?.open||$('#format-editor')||e.isComposing||e.defaultPrevented)return;
  if(e.key==='Escape'&&$('#library')&&!e.defaultPrevented&&!busy){
    if(e.target.id==='lib-search'&&e.target.value)return;
    e.preventDefault();$('[data-do=library]').click();return;
  }
  if(!(e.metaKey||e.ctrlKey))return;
  if($('#deep')){
    if(e.key.toLowerCase()==='s'){e.preventDefault();window.deskDeep.flush().catch(problem)}
    return;
  }
  if($('#lib-search')){
    if(e.key.toLowerCase()==='s'){e.preventDefault();library.flush().catch(problem)}
    if(e.key.toLowerCase()==='f'){e.preventDefault();library.find()}
    return;
  }
  if(e.key.toLowerCase()==='s'&&draftEditor){e.preventDefault();saveEdit().catch(problem)}
  if(e.key.toLowerCase()==='f'&&$('#search')){e.preventDefault();$('#search').focus();$('#search').select()}
});

document.addEventListener('DOMContentLoaded',()=>window.deskRouting.init().then(()=>reload()).catch(err=>{
  $('#work').innerHTML=`<div class="empty"><h2>暂时无法读取采访工作</h2><p>${esc(err.message)}</p>${b('refresh','重试','refresh','lite')}</div>`;
}));

// The library edits the original fields. Only navigation state survives a trip
// to a person's page. Rebuild the text from the latest drafts on return.
const library=(()=>{
  const types={all:'全部',topic:topicName,story:topicDocs.story.name,interview:'采访',private:'私人笔记',research:'公开资料',channel:'联系渠道'};
  const symbols={topic:'doc',story:'edit',interview:'brand',private:'lock',research:'doc',channel:'next'};
  const formats={all:'全部格式',comment:'批注',underline:'下划线',highlight:'高亮',bold:'加粗',italic:'斜体',
    red:'红色',blue:'蓝色',green:'绿色',purple:'紫色',h1:'大标题',h2:'中标题',h3:'小标题'};
  const flags={bold:1,italic:2,highlight:4,underline:64};
  const colors={red:1,blue:2,green:3,purple:4};
  let format='all',hits=[],hit=0;
  // Body matches of the current search, and the replacements that can be taken back.
  let finds=[],found=-1,swaps=[];
  // Folded outlines, by person or by heading. Folding never touches the reader.
  let folds=new Set();
  let source,kind,query,offset,entries,fromEntry,editor,navOffset,updated=false;
  const rootSelection=()=>({category:null,id:'',tab:''});
  let selected=rootSelection(),kindFolded=false;
  const catName=key=>key||'未分类';
  window.deskLibrarySelection=()=>panel()?{project:data.project,source,kind,query,format,...selected}:null;
  const dirty=()=>!!editor?.dirty();
  const flush=async()=>{await editor?.flush()};
  function unmount(){editor?.dispose();editor=null;hits=[];hit=0;finds=[];found=-1;swaps=[];clearLocator()}
  const panel=()=>$('#library');
  const trigger=()=>$('[data-do=library]');
  function reset(){
    unmount();updated=false;
    panel()?.remove();
    $('main').hidden=false;
    source='mine';kind='all';query='';offset=0;entries=[];fromEntry=false;
    selected=rootSelection();kindFolded=false;navOffset=0;format='all';folds.clear();
  }
  function updateButton(){
    const btn=trigger();
    if(!btn)return;
    btn.setAttribute('aria-pressed',String(!!panel()));
    btn.title=panel()?'返回采访台':fromEntry?'返回资料库':'选题资料库';
    btn.innerHTML=ic('library')+(fromEntry&&!panel()?'返回资料库':'资料库');
  }
  function leave(jump){
    offset=$('#lib-pages').scrollTop;
    navOffset=$('#library aside').scrollTop;
    unmount();
    panel().remove();
    $('main').hidden=false;
    if(updated){updated=false;render()}else if(!$('#work').children.length)view();
    entries=[];
    fromEntry=!!jump;
    updateButton();
    trigger().focus({preventScroll:true});
  }
  function openPerson(row){
    const p=data.people.find(x=>x.id===row.id);
    if(!p)return;
    leave(true);
    search='';category='';$('#search').value='';
    pick(p.id,row.tab==='private'?'private':'research');
    facets();
    if(tab==='research')bioMode=row.tab;
    collapsed.delete(rosterGroup(p));
    list();view();
    $('#groups .person.active')?.scrollIntoView({block:'nearest'});
    ($('#work .switcher .on')||$('#work .tabs .active'))?.focus({preventScroll:true});
  }
  function show(){
    if(typeof window.deskLibraryEntries!=='function')throw Error('资料库加载失败，请重新打开采访台。');
    const section=document.createElement('section');
    section.id='library';
    section.setAttribute('aria-labelledby','lib-title');
    section.innerHTML=`
      <aside>
        ${b('lib-close','返回采访台','back','lib-back')}
        <h1 id="lib-title">选题资料库</h1>
        <div id="lib-sources" role="group" aria-label="资料来源"></div>
        <button type="button" class="btn ev-open" data-ev-open>按问题看</button>
        <nav id="lib-index" aria-labelledby="lib-nav-title">
          <h3 id="lib-nav-title"></h3>
          <div id="lib-tree"></div>
        </nav>
        <small>${ic('lock',13)} 仅自己查看</small>
      </aside>
      <div class="lib-reader">
        <div class="lib-controls">
          <div><h2 id="lib-heading"></h2><small id="lib-count" role="status"></small></div>
          <button type="button" class="lib-google" data-do="lib-docs" title="打开本选题的 Google 文档">${ic('doc',16)}Google Docs</button>
          <select id="lib-format" aria-label="按文字格式筛选" title="按文字格式筛选">
            ${Object.entries(formats).map(([value,label])=>`<option value="${value}">${label}</option>`).join('')}
          </select>
          <div class="search">${ic('search')}
            <input id="lib-search" type="search" autocomplete="off" spellcheck="false" maxlength="160"
              placeholder="搜分类、人名、机构或正文" aria-label="在当前资料页搜分类、人名、机构或正文"></div>
          <div id="lib-find" role="group" aria-label="查找与替换" hidden>
            <span id="lib-find-count" role="status"></span>
            <button type="button" data-find="prev" class="icon" title="上一处 ⇧↩" aria-label="上一处">${ic('down')}</button>
            <button type="button" data-find="next" class="icon" title="下一处 ↩" aria-label="下一处">${ic('down')}</button>
            <input id="lib-replace" type="text" autocomplete="off" spellcheck="false" maxlength="500" placeholder="替换为…" aria-label="替换为">
            <button type="button" data-find="one" class="btn" title="替换当前这一处，再跳到下一处">替换</button>
            <button type="button" data-find="all" class="btn" title="替换当前页面显示的全部资料正文">全部替换</button>
            <button type="button" data-find="undo" class="btn" title="撤销上一次替换" hidden>撤销</button>
          </div>
        </div>
        <div id="lib-hits" hidden>
          <span id="lib-hit-count" role="status"></span>
          <span id="lib-hit-text"></span>
          ${b('lib-hit-prev','','down','icon','上一处')}${b('lib-hit-next','','down','icon','下一处')}
          ${b('lib-hit-clear','清除格式筛选','','btn')}
        </div>
        ${window.deskPaper.toolbar}
        <div id="lib-pages" tabindex="0" aria-labelledby="lib-heading"></div>
      </div>`;
    if($('#draft .paper-pages')){unmountDraft();$('#work').replaceChildren()}
    $('main').after(section);
    $('#lib-search').value=query;
    const input=$('#lib-search');
    const chooser=$('#lib-format');
    chooser.value=format;
    $('#lib-tree').onchange=async e=>{
      const add=e.target.closest('.lib-add-level');
      if(!add||!add.value)return;
      const i=Number(add.dataset.row),style=add.value,row=entries[i];
      add.value='';
      try{
        await saveEdit();
        if(!add.isConnected||row!==entries[i]||!row)return;
        const field=source==='mine'?'':row.tab;
        if(selected.id!==row.id||selected.tab!==field){
          selected={category:row.category,id:row.id,tab:field};filter();
        }
        editor.startHeading(i,style);
      }catch(err){problem(err)}
    };
    chooser.onchange=async()=>{
      const choice=chooser.value;
      try{
        await saveEdit();
        if(!chooser.isConnected||chooser.value!==choice)return;
        format=choice;filter();
      }catch(err){chooser.value=format;problem(err)}
    };
    let searchVersion=0;
    const runSearch=async()=>{
      const version=++searchVersion;
      try{
        if(dirty())await flush();
        if(!input.isConnected||version!==searchVersion||dirty())return;
        openFinder();
        if(input.value===query)return;
        query=input.value;selected=rootSelection();filter();
        // Jump straight to a hit in the text. When a name or category matches,
        // stay at the top so that the person is not scrolled out of view.
        if(finds.length&&format==='all'&&!named())seek(0);
      }catch(err){
        if(version===searchVersion)input.value=query;
        problem(err);
      }
    };
    // An IME marks every input event as composing, including the one that commits
    // the chosen words. Only compositionend says that Chinese text is ready.
    input.oninput=e=>{if(e.isComposing)searchVersion++;else runSearch()};
    input.addEventListener('compositionend',runSearch);
    input.onclick=openFinder;
    const finder=$('#lib-find'),replacement=$('#lib-replace');
    const near=el=>finder.contains(el)||input.parentNode.contains(el);
    // The finder is only there while the search is in use.
    for(const type of ['pointerdown','focusin'])section.addEventListener(type,e=>{if(!near(e.target))closeFinder()});
    // WebKit does not focus buttons on click. Keep the caret in the field.
    finder.onmousedown=e=>{if(e.target!==replacement)e.preventDefault()};
    finder.onclick=e=>{
      e.stopPropagation();
      const key=e.target.closest('button:enabled')?.dataset.find;
      if(!key)return;
      try{
        if(key==='one'||key==='all')swap(key==='all');
        else if(key==='undo')unswap();
        else step(key==='prev'?-1:1);
      }catch(err){problem(err)}
    };
    input.onkeydown=replacement.onkeydown=e=>{
      if(e.isComposing||e.keyCode===229)return;
      if(e.key==='Enter'){
        e.preventDefault();
        if(finder.hidden)openFinder();
        if(!finds.length||input.value!==query)return;
        if(e.target===replacement&&!e.shiftKey)swap(false);
        else step(e.shiftKey?-1:1);
      }else if(e.key==='Escape'&&!finder.hidden&&(e.target===replacement||!input.value)){
        e.preventDefault();closeFinder();input.focus({preventScroll:true});
      }
    };
    refresh();
    $('main').hidden=true;
    if(offset)$('#lib-pages').scrollTop=offset;
    $('#library aside').scrollTop=navOffset;
    $('#lib-search').focus({preventScroll:true});
  }
  function refresh(){
    updateButton();
    if(!panel()||dirty())return;
    const top=$('#lib-pages').scrollTop;
    const categories=new Map(data.people.map(p=>[p.id,p.drafts.cat||'']));
    // Private work never belongs in the AI view, even if legacy line tags say "a".
    // Keep original drafts and their tags intact for the person's own page.
    entries=[...Object.keys(topicDocs).map(tab=>topicRow(data,tab)),...window.deskLibraryEntries(data.people)
      .filter(row=>row.source!=='ai'||['research','channel','interview'].includes(row.tab))
      .map(row=>({...row,category:categories.get(row.id)||''}))];
    const sources=[['mine','我的资料','edit']];
    if(!isManual()||entries.some(r=>sectionFor(r)==='ai'))sources.push(['ai',referenceName(),isManual()?'doc':'spark']);
    else source='mine';
    $('#lib-sources').innerHTML=sources.map(([key,label,icon])=>
      `<button type="button" data-do="lib-source" data-source="${key}" aria-pressed="${source===key}">${ic(icon,17)}${label}</button>`
    ).join('');
    filter();
    if(top)$('#lib-pages').scrollTop=top;
  }
  function highlight(text,q){
    if(!q)return esc(text);
    const i=text.toLowerCase().indexOf(q);
    return i<0?esc(text):esc(text.slice(0,i))+'<mark>'+esc(text.slice(i,i+q.length))+'</mark>'+esc(text.slice(i+q.length));
  }
  const untidy=row=>window.deskTidy.needed(row.body,{transcript:row.tab==='interview',runs:row.runs});
  // Legacy source tags distinguish m/a/u. Display more detail only when the
  // recorded append header also identifies the kind of material.
  function sourceNote(row){
    if(row.source==='unknown')return '<em class="lib-attribution" title="历史记录没有来源标记">来源待确认</em>';
    if(row.tab!=='interview')return '';
    const labels=[];
    if(row.source==='ai'){
      if(/^【转写稿 · /m.test(row.body))labels.push('机器转写');
      if(/^【[^\n】]*整理稿 · /m.test(row.body))labels.push(isManual()?'整理稿':'AI 整理');
      if(!labels.length)labels.push(isManual()?'转写或整理':'机器转写或 AI 整理');
    }else if(/^【校对稿 · /m.test(row.body))labels.push('校对稿');
    return labels.length?'<em class="lib-attribution" title="仅显示在我的资料，引用前请核对原文">'+labels.join(' · ')+'</em>':'';
  }
  function article(row,i,q){
    const {id,tab,body,role,name}=row,topic=topicDocs[tab];
    return `<article data-lib-id="${esc(id)}" data-lib-tab="${esc(tab)}" data-lib-source="${esc(row.source)}" data-row="${i}">
      <div class="lib-meta">
        ${topic?(kind===tab?'':`<button type="button" data-do="lib-topic" data-kind="${tab}" title="只看${name}"><strong>${highlight(name,q)}</strong>${ic('arrow',15)}</button>`):
        `<button type="button" data-do="lib-person" data-row="${i}" title="打开${esc(name)}的${types[tab]}">
          <strong>${highlight(name,q)}</strong>${ic('arrow',15)}</button>`}
        ${sourceNote(row)}<small title="${esc(role)}">${topic?topic.note:highlight(role||'',q)}</small>
        <button type="button" class="lib-tidy" data-do="lib-tidy" data-row="${i}" title="把 Markdown 符号变成标题、加粗和列表，问答之间不留空行" ${untidy(row)?'':'hidden'}>整理格式</button>
        <span>${topic?'':ic(symbols[tab],14)+types[tab]}</span>
        <button type="button" class="lib-google" data-do="lib-docs" data-row="${i}" title="在 Google Docs 中打开" aria-label="打开${esc(name)}的${types[tab]} · Google Docs">${ic('doc',15)}</button>
      </div>
      <p class="lib-body" contenteditable="plaintext-only" role="textbox" aria-multiline="true" aria-label="${topic?name:esc(name)+'的'+types[tab]}正文" ${topic?`data-placeholder="${topic.hint}"`:''} spellcheck="false" autocorrect="off">${libraryBody(row,body,row.runs,q)}</p>
    </article>`;
  }
  // Every leaf points to its original projected row; never merge text from two sources.
  // Legacy notes without tags stay in the reporter's section, marked as unverified.
  const referenceName=()=>isManual()?'参考资料':'AI 资料';
  function sectionFor(row){
    // Transcripts remain private regardless of which engine produced the text.
    // Keep row.source intact for editing, annotations and document bindings.
    if(row.tab==='interview')return 'mine';
    if(row.source==='unknown')return ['research','channel'].includes(row.tab)?'ai':'mine';
    return row.source;
  }
  const foldKey=(row,title='')=>JSON.stringify([row.id,row.tab,row.source,title]);
  const foldLabel=(open,name)=>`title="${open?'收起':'展开'}${esc(name)}" aria-label="${open?'收起':'展开'}${esc(name)}" aria-expanded="${open}"`;
  function outline(i,q){
    const row=entries[i],items=headingsOf(row.body,row.runs),parts=[];
    let hidden=0;
    for(const [n,{level,start,end,label}] of items.entries()){
      if(hidden&&level>hidden)continue;
      hidden=0;
      const parent=items[n+1]?.level>level,open=!folds.has(foldKey(row,label));
      if(parent&&!open)hidden=level;
      const link=`<button type="button" data-do="lib-section" data-row="${i}" data-level="${level}" data-at="${start}" data-end="${end}"
          title="${esc(label)}" aria-label="${formats['h'+level]} · ${esc(label)}"><span>${highlight(label,q)}</span></button>`;
      parts.push(parent?`<div class="lib-section-row" data-level="${level}"><button type="button" class="lib-fold" data-do="lib-fold" data-row="${i}" data-title="${esc(label)}"
          ${foldLabel(open,'「'+label+'」下的小标题')}>${ic('right',12)}</button>${link}</div>`:link);
    }
    return parts.join('');
  }
  const branches=(indices,q)=>indices.map(i=>`<div class="lib-sections" data-outline="${i}" ${folds.has(foldKey(entries[i]))?'hidden':''}>${outline(i,q)}</div>`).join('');
  // One arrow in front of a name folds all the headings listed below it.
  function foldAll(indices){
    const row=entries[indices[0]],open=!folds.has(foldKey(row)),some=indices.some(i=>outline(i,''));
    return `<button type="button" class="lib-fold" data-do="lib-fold" data-row="${indices[0]}" ${foldLabel(open,row.name+'的小标题')} ${some?'':'hidden'}>${ic('right',14)}</button>`;
  }
  function addLevel(i){
    const row=entries[i],title=esc('在'+row.name+'的'+types[row.tab]+'末尾添加标题');
    return `<span class="lib-add" title="${title}">${ic('plus',15)}
      <select class="lib-add-level" data-row="${i}" aria-label="${title}">
        <option value="" disabled selected>添加标题</option>
        <option value="h1">大标题</option><option value="h2">中标题</option><option value="h3">小标题</option>
      </select></span>`;
  }
  function matches(row){
    if(format==='comment')return row.comments||[];
    const found=[];
    for(const [a,b,m] of row.runs){
      const ok=flags[format]?m&flags[format]:colors[format]?((m>>3)&7)===colors[format]:
        ((m>>7)&3)===Number(format[1]);
      if(!ok)continue;
      if(found.at(-1)?.[1]===a)found.at(-1)[1]=b;
      else found.push([a,b]);
    }
    return found.filter(([a,b])=>row.body.slice(a,b).trim());
  }
  function clearLocator(){
    window.CSS?.highlights?.delete('lib-locator');
    $('#lib-tree [aria-current="location"]')?.removeAttribute('aria-current');
  }
  // Resolve UTF-16 offsets through markup without touching document selection or undo history.
  function locate(i,a,b){
    clearLocator();
    const page=$(`#lib-pages article[data-row="${i}"] .lib-body`);
    if(!page)return;
    // The library trims outer padding on save while the editable DOM stays live.
    const text=page.textContent,leading=text.length-text.trimStart().length;
    a+=leading;b+=leading;
    const walk=document.createTreeWalker(page,NodeFilter.SHOW_TEXT),range=document.createRange();
    let pos=0;
    for(let node=walk.nextNode();node;node=walk.nextNode()){
      const end=pos+node.length;
      if(a>=pos&&a<end)range.setStart(node,a-pos);
      if(b<=end){
        range.setEnd(node,b-pos);
        const scroller=$('#lib-pages'),target=range.getBoundingClientRect();
        scroller.scrollTop+=target.top-scroller.getBoundingClientRect().top-Math.min(82,scroller.clientHeight*.22);
        if(window.CSS?.highlights&&window.Highlight)CSS.highlights.set('lib-locator',new Highlight(range));
        return;
      }
      pos=end;
    }
  }
  // Count with the same rule that paints the search results: what is marked is
  // what gets replaced. Offsets refer to the live text in the editor.
  function scan(){
    const q=query.trim().toLowerCase();
    finds=[];
    if(q&&editor){
      const pattern=new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'giu');
      for(const page of document.querySelectorAll('#lib-pages article[data-row]')){
        const i=Number(page.dataset.row);
        for(const m of editor.text(i).matchAll(pattern))finds.push([i,m.index,m.index+m[0].length]);
      }
    }
    found=Math.min(found,finds.length-1);
    paintFinder();
  }
  function named(){
    const q=query.trim().toLowerCase();
    return Array.from(document.querySelectorAll('#lib-pages article[data-row]'),page=>entries[page.dataset.row])
      .some(row=>[catName(row.category),row.name,row.role].some(value=>value?.toLowerCase().includes(q)));
  }
  function paintFinder(){
    const box=$('#lib-find');
    if(!box||box.hidden)return;
    const n=finds.length,rows=new Set(finds.map(f=>f[0])).size;
    $('#lib-find-count').textContent=!query.trim()?'先输入要找的文字':!n?'正文里没有':
      (found<0?'共 '+n+' 处':found+1+' / '+n)+(rows>1?' · '+rows+' 条资料':'');
    for(const button of box.querySelectorAll('button')){
      if(button.dataset.find==='undo')button.hidden=!swaps.length;
      else button.disabled=!n;
    }
  }
  function openFinder(){
    const box=$('#lib-find');
    if(!box?.hidden)return;
    panel().classList.add('finding');
    box.hidden=false;scan();
  }
  function closeFinder(){
    const box=$('#lib-find');
    if(box&&!box.hidden){
      box.hidden=true;found=-1;panel().classList.remove('finding');clearLocator();
    }
  }
  function find(){
    const input=$('#lib-search');
    input.focus({preventScroll:true});input.select();openFinder();
  }
  function seek(n){
    found=n;paintFinder();
    const [i,a,b]=finds[n],text=editor.text(i),lead=text.length-text.trimStart().length;
    locate(i,a-lead,b-lead);
  }
  function step(by){
    if(finds.length)seek(found<0?(by<0?finds.length-1:0):(found+by+finds.length)%finds.length);
  }
  function swap(all){
    const value=$('#lib-replace').value;
    if(!finds.length)return;
    // The first click only shows which one is about to change.
    if(!all&&found<0){seek(0);return}
    const targets=all?finds:[finds[found]],word=query.trim();
    if(all&&!value&&!confirm('「替换为」是空的，会删掉正文里的 '+targets.length+' 处「'+word+'」。继续？'))return;
    const pages=$('#lib-pages'),top=pages.scrollTop,rows=new Map(),batch=[];
    for(const [i,a,b] of targets){
      if(!rows.has(i))rows.set(i,[]);
      rows.get(i).push([a,b]);
    }
    for(const [i,ranges] of rows)batch.push([i,editor.replaceText(i,ranges,value)]);
    swaps.push(batch);
    if(all){
      found=-1;scan();pages.scrollTop=top;
      notify('已替换 '+targets.length+' 处'+(rows.size>1?'，涉及 '+rows.size+' 条资料':'')+'，可点「撤销」还原');
      return;
    }
    // Continue after the new words, even if they contain the search text again.
    const [i,a]=targets[0],order=Array.from(document.querySelectorAll('#lib-pages article[data-row]'),page=>Number(page.dataset.row));
    scan();
    const next=finds.findIndex(([row,at])=>row===i?at>=a+value.length:order.indexOf(row)>order.indexOf(i));
    if(finds.length)seek(Math.max(0,next));
    else{pages.scrollTop=top;notify('已全部替换完')}
  }
  function unswap(){
    const batch=swaps.pop(),pages=$('#lib-pages'),top=pages.scrollTop;
    if(!batch)return;
    const missed=batch.filter(([i,mark])=>!editor.revert(i,mark)).length;
    found=-1;scan();pages.scrollTop=top;
    notify(missed?'有 '+missed+' 条资料替换后又改过，请点进正文按 ⌘Z 逐步撤销':'已撤销替换');
  }
  function currentHit(jump){
    if(format==='all')return;
    const current=hits[hit];
    $('#lib-hit-count').textContent=formats[format]+' · '+(current?hit+1:0)+' / '+hits.length;
    $('#lib-hits [data-do=lib-hit-prev]').disabled=$('#lib-hits [data-do=lib-hit-next]').disabled=hits.length<2;
    const preview=$('#lib-hit-text');
    if(!current){preview.textContent='';return}
    const [i,a,b]=current,row=entries[i];
    const note=format==='comment'&&row.comments.find(c=>c[0]===a&&c[1]===b);
    preview.textContent=row.name+'　'+row.body.slice(a,Math.min(a+(note?28:120),b))+(note?' · '+note[2].slice(0,120):'');
    if(jump){
      locate(i,a,b);
      if(note)editor.showComment($('#lib-pages article[data-row="'+i+'"] .lib-body'),row.comments.indexOf(note));
    }
  }
  function indexHits(jump){
    $('#lib-hits').hidden=format==='all';
    if(format==='all')return;
    hits=[];
    for(const page of document.querySelectorAll('#lib-pages article[data-row]')){
      const i=Number(page.dataset.row);
      for(const [a,b] of matches(entries[i]))hits.push([i,a,b]);
    }
    hit=Math.min(hit,Math.max(0,hits.length-1));
    currentHit(jump);
  }
  function directory(ids,q,counts,topic){
    const mine=source==='mine';
    const ordered=new Map((data.categories||[]).map(name=>[name,new Map()]));
    for(const i of ids){
      const {id,category}=entries[i];
      if(!ordered.has(category))ordered.set(category,new Map());
      const people=ordered.get(category);
      if(!people.has(id))people.set(id,[]);
      people.get(id).push(i);
    }
    if(ordered.has('')){
      const rest=ordered.get('');ordered.delete('');ordered.set('',rest);
    }
    const groups=[...ordered].filter(([,people])=>people.size);
    const current=ordered.get(selected.category);
    // A filter with no match for the selected person must not silently open a sibling.
    if(format==='all'){
      if(!current?.size||mine&&kind==='all')selected=rootSelection();
      else if(!current.has(selected.id))selected={...rootSelection(),category:selected.category};
      else if(mine||!current.get(selected.id).some(i=>entries[i].tab===selected.tab))selected.tab='';
    }
    const parts=[],visible=[];
    for(const [key,people] of groups){
      const open=key===selected.category;
      const groupIndex=people.values().next().value[0];
      if(!mine||kind!=='all')parts.push(`<button type="button" data-do="lib-cat" data-row="${groupIndex}" aria-expanded="${open}"
        title="${esc(catName(key))}">${ic('right',14)}<span>${highlight(catName(key),q)}</span><small>${people.size}</small></button>`);
      if(!open&&selected.category!==null)continue;
      if(open)parts.push(`<div class="lib-branch" role="group" aria-label="${esc(catName(key))}">`);
      const rows=[];
      for(const [id,indices] of people){
        const row=entries[indices[0]],active=selected.id===id;
        if(open){
          const label=esc([row.name,row.role].filter(Boolean).join(' · '));
          // In the reporter's tree the enclosing folder already identifies the field.
          parts.push(`<div class="lib-leaf-row">${mine?foldAll(indices):''}<button type="button" data-do="lib-name" data-row="${indices[0]}" aria-${mine?'pressed':'expanded'}="${active}"
            title="${label}">${mine?'':ic('right',14)}<span>${highlight(row.name,q)}</span></button>${mine?addLevel(indices[0]):''}</div>`);
          if(mine)parts.push(branches(indices,q));
          if(!mine&&active){
            parts.push(`<div class="lib-branch" role="group" aria-label="${label}">`);
            for(const field of new Set(indices.map(i=>entries[i].tab))){
              const item=indices.find(i=>entries[i].tab===field);
              parts.push(`<div class="lib-leaf-row">${foldAll(indices.filter(i=>entries[i].tab===field))}<button type="button" data-do="lib-leaf" data-row="${item}" aria-pressed="${selected.tab===field}">
                ${ic(symbols[field],13)}<span>${types[field]}</span></button>${addLevel(item)}</div>`);
              parts.push(branches(indices.filter(i=>entries[i].tab===field),q));
            }
            parts.push('</div>');
          }
        }
        if(!selected.id||active)rows.push(...indices.filter(i=>!selected.tab||entries[i].tab===selected.tab));
      }
      if(open)parts.push('</div>');
      visible.push({key,rows});
    }
    // The topic's own document lists its headings where the others list people.
    const children=topicDocs[kind]&&mine?(topic==null?'':branches([topic],q))+'<p class="hint">分段加上标题后，会列在这里</p>':
      parts.join('')||'<p class="hint">暂无匹配的受访者</p>';
    $('#lib-nav-title').textContent=mine?'资料类型':'受访者类型';
    const total=mine?counts.all:groups.reduce((n,[,people])=>n+people.size,0);
    const all=`<button type="button" data-do="lib-root" aria-pressed="${mine?kind==='all':selected.category===null}">
      ${ic('library',14)}<span>全部</span><small>${total}</small></button>`;
    $('#lib-tree').innerHTML=all+(mine?Object.entries(types).filter(([k])=>k!=='all').map(([key,label])=>{
      const active=kind===key,open=active&&!kindFolded;
      return `<button type="button" data-do="lib-kind" data-kind="${key}" aria-pressed="${active}" aria-expanded="${open}" ${!counts[key]&&!active&&!topicDocs[key]?'disabled':''}>
        ${ic('right',14)}<span>${label}</span><small>${counts[key]||0}</small></button>`+
        (active?`<div class="lib-branch" role="group" aria-label="${label}" ${open?'':'hidden'}>${children}</div>`:'');
    }).join(''):children);
    return visible;
  }
  function filter(){
    const q=query.trim().toLowerCase(),mine=source==='mine';
    if(!mine)kind='all';
    const ids=entries.map((_,i)=>i).filter(i=>{
      const row=entries[i];
      if(topicDocs[row.tab]&&!row.body&&kind!==row.tab)return false;
      return source===sectionFor(row)&&(format==='all'||matches(row).length)&&(!q||[catName(row.category),row.name,row.role,row.body]
        .some(value=>value?.toLowerCase().includes(q)));
    });
    const counts={all:ids.length};
    for(const i of ids)counts[entries[i].tab]=(counts[entries[i].tab]||0)+1;
    const own=ids.filter(i=>topicDocs[entries[i].tab]&&(kind==='all'||entries[i].tab===kind));
    // The blank page is there to write on, but it is not a record yet.
    for(const i of own)if(!entries[i].body){counts.all--;counts[entries[i].tab]=0}
    const folders=directory(ids.filter(i=>!topicDocs[entries[i].tab]&&(kind==='all'||entries[i].tab===kind)),q,counts,topicDocs[kind]?own[0]:undefined);
    if(own.length&&selected.category===null)folders.unshift({topic:true,rows:own});
    const matched=folders.flatMap(f=>f.rows),people=new Set(matched.filter(i=>!topicDocs[entries[i].tab]).map(i=>entries[i].id)).size;
    const title=selected.id?data.people.find(p=>p.id===selected.id)?.name||'受访者':selected.category!==null?catName(selected.category):topicDocs[kind]?types[kind]:mine?'我的资料':referenceName();
    $('#lib-heading').textContent=title;
    $('#lib-heading').title=title;
    const subtitle=topicDocs[kind]?[data.title||data.project]:[selected.tab||kind!=='all'?types[selected.tab||kind]:'',
      selected.id?'':people+' 位受访者',matched.length+' 条',mine?'':'引用前请核对原文'];
    $('#lib-count').textContent=subtitle.filter(Boolean).join(' · ');
    let html=folders.map(({key,rows,topic})=>
      (topic?'':selected.category===null?`<h3>${highlight(catName(key),q)}<small>${new Set(rows.map(i=>entries[i].id)).size} 人</small></h3>`:'')+
      rows.map(i=>article(entries[i],i,q)).join('')
    ).join('');
    if(!html){
      const filtered=q||kind!=='all'||format!=='all';
      const other=entries.some(row=>source!==sectionFor(row));
      html=`<div class="empty">${ic(filtered?'search':'library',32)}
        <h2>${filtered?'没有符合条件的资料':mine?'还没有自己的记录':'还没有'+referenceName()}</h2>
        ${!filtered&&mine?'<p>在受访者页面添加采访记录、私人笔记或资料后，就可以在这里一起查看。</p>':''}
        <div class="tools">${filtered?b('lib-clear','清除筛选','','lite'):''}
         ${other?b('lib-other',mine?'查看'+referenceName():'查看我的资料','right','lite'):''}</div>
      </div>`;
    }
    unmount();
    $('#lib-pages').innerHTML=html;
    $('#lib-pages').scrollTop=0;
    editor=window.deskPaper.mount({root:panel(),entries,paint:(row,body,runs,comments,asParts)=>libraryBody(row,body,runs,q,comments,asParts),
      paintPart:(row,body,runs,comments,part)=>libraryPart(row,body,runs,q,comments,part),
      save:saveRow,onEdit:clearLocator,
      checkTidy:(row,next)=>{if(!topicDocs[row.tab])window.deskLibraryChange(row,data.people)(next.runs,next.body,next.comments)}});
    indexHits(true);
    scan();
  }
  async function saveRow(row,{body,runs,comments}){
    await window.deskSticky?.flush();
    if(topicDocs[row.tab]){
      if(await saveTopic(row,{body,runs,comments})){updated=true;settle(row)}
      return;
    }
    const base=data;
    const current=people=>window.deskLibraryEntries(people.filter(p=>p.id===row.id))
      .find(r=>r.tab===row.tab&&r.source===row.source);
    const original=current(base.people);
    // A revision rebase from a different row may have picked up outside edits.
    if(!original||original.name!==row.name||original.body!==row.body||JSON.stringify(original.runs)!==JSON.stringify(row.runs)
        ||JSON.stringify(original.comments||[])!==JSON.stringify(row.comments||[]))
      throw Error('这条资料已在别处修改。请先复制当前文字，再刷新核对。');
    const patch=window.deskLibraryChange(row,base.people)(runs,body,comments);
    if(patch.formatOnly&&patch.formats===patch.expectedFormats)return;
    const result=await write(patch);
    const saved=current(result.people);
    if(data!==base||result.project!==base.project||!saved||saved.body!==body.trim())
      throw Error('保存结果有变化，请先保留当前文字，再刷新核对。');
    // Do not redraw while typing. Refresh the hidden person view only on return.
    data=result;updated=true;
    Object.assign(row,saved);
    settle(row);
  }
  // After a save, refresh what the side of the page says about this document.
  function settle(row){
    if(topicDocs[row.tab]&&!query.trim()&&format==='all'){
      $(`#lib-tree [data-kind=${row.tab}] small`).textContent=row.body?1:0;
      $('#lib-tree [data-do=lib-root] small').textContent=entries.filter(r=>sectionFor(r)==='mine'&&(!topicDocs[r.tab]||r.body)).length;
    }
    const i=entries.indexOf(row),branch=$(`#lib-tree [data-outline="${i}"]`);
    if(branch){
      branch.innerHTML=outline(i,query.trim().toLowerCase());
      let head=branch;
      while(head?.classList.contains('lib-sections'))head=head.previousElementSibling;
      const siblings=[];
      for(let el=head?.nextElementSibling;el?.classList.contains('lib-sections');el=el.nextElementSibling)siblings.push(el);
      if(head)head.querySelector('.lib-fold').hidden=!siblings.some(el=>el.childElementCount);
    }
    const tidy=$(`#lib-pages article[data-row="${i}"] .lib-tidy`);
    if(tidy)tidy.hidden=!untidy(row);
    indexHits(false);
  }
  function act(a,el){
    if(isDirty())throw Error('还有文字正在保存，请稍后再打开资料库。');
    if(a==='ai-routes')return deskRouting.settings();
    if(a==='library'||a==='lib-close'){if(panel())leave(false);else show();return}
    if(a==='lib-topic'){
      source='mine';kind=topicDocs[el?.dataset.kind]?el.dataset.kind:'topic';kindFolded=false;query='';format='all';selected=rootSelection();offset=0;
      if(panel()){
        $('#lib-search').value='';$('#lib-format').value='all';refresh();
      }else show();
      const page=$('#lib-pages .lib-body');
      if(!entries.find(r=>r.tab===kind).body)page.focus({preventScroll:true});
      return;
    }
    if(!panel())return;
    if(a==='lib-section'&&!el.isConnected){
      // A blur-triggered save may just have refreshed this branch.
      const links=$(`#lib-tree [data-outline="${Number(el.dataset.row)}"]`)?.querySelectorAll('[data-do=lib-section]');
      const same=Array.from(links||[]).filter(b=>b.textContent===el.textContent&&b.dataset.level===el.dataset.level);
      el=same.length===1?same[0]:same.find(b=>b.dataset.at===el.dataset.at);
    }
    if(!el?.isConnected)return;
    if(a==='lib-docs'){
      const row=entries[el.dataset.row];
      if(el.hasAttribute('data-row')&&!row)throw Error('资料已经变化，请重新打开资料库。');
      if(topicDocs[row?.tab]){
        window.openGoogleDocs({project:data.project,id:row.id,tab:'mine.research',label:row.name+' · '+data.project,text:row.body});return;
      }
      window.openGoogleDocs({project:data.project,id:row?.id||'',tab:row?row.source+'.'+row.tab:'project',
        label:row?[row.name,types[row.tab],sectionFor(row)==='ai'?referenceName():'我的资料'].join(' · '):data.project,
        text:row?.body||''});
      return;
    }
    if(a==='lib-person'){openPerson(entries[el.dataset.row]);return}
    if(a==='lib-tidy'){editor.tidy(Number(el.dataset.row));return}
    if(a==='lib-hit-clear'){
      format=$('#lib-format').value='all';filter();$('#lib-format').focus({preventScroll:true});return;
    }
    if(a==='lib-hit-prev'||a==='lib-hit-next'){
      if(hits.length){hit=(hit+(a==='lib-hit-prev'?-1:1)+hits.length)%hits.length;currentHit(true)}
      return;
    }
    if(a==='lib-fold'){
      const i=Number(el.dataset.row),row=entries[i],title=el.dataset.title;
      if(!row)return;
      const key=foldKey(row,title),open=folds.has(key);
      if(open)folds.delete(key);else folds.add(key);
      if(title!=null){
        const branch=$(`#lib-tree [data-outline="${i}"]`);
        branch.innerHTML=outline(i,query.trim().toLowerCase());
        Array.from(branch.querySelectorAll('.lib-fold')).find(b=>b.dataset.title===title)?.focus({preventScroll:true});
        return;
      }
      const label=(open?'收起':'展开')+row.name+'的小标题';
      el.setAttribute('aria-expanded',String(open));el.title=label;el.setAttribute('aria-label',label);
      for(let next=el.parentNode.nextElementSibling;next?.classList.contains('lib-sections');next=next.nextElementSibling){
        next.hidden=!open;
        const other=foldKey(entries[next.dataset.outline]);
        if(open)folds.delete(other);else folds.add(other);
      }
      return;
    }
    if(a==='lib-section'){
      const i=Number(el.dataset.row),row=entries[i],at=Number(el.dataset.at),end=Number(el.dataset.end);
      const field=source==='mine'?'':row.tab;
      if(!topicDocs[row.tab]&&(selected.id!==row.id||selected.tab!==field)){
        selected={category:row.category,id:row.id,tab:field};
        filter();
      }
      locate(i,at,end);
      const btn=$(`#lib-tree [data-do=lib-section][data-row="${i}"][data-at="${at}"]`);
      btn?.setAttribute('aria-current','location');
      btn?.focus({preventScroll:true});
      btn?.scrollIntoView({block:'nearest'});
      return;
    }
    if(['lib-root','lib-kind','lib-cat','lib-name','lib-leaf'].includes(a)){
      const row=entries[el.dataset.row];
      const root=rootSelection();
      const y=el.getBoundingClientRect().top;
      if(a==='lib-root'){kind='all';selected=root}
      else if(a==='lib-kind'){
        if(source!=='mine'||!Object.hasOwn(types,el.dataset.kind))return;
        if(kind===el.dataset.kind){
          // Folding the directory must not change the filter or remount the reader.
          kindFolded=!kindFolded;
          el.setAttribute('aria-expanded',String(!kindFolded));
          el.nextElementSibling.hidden=kindFolded;
          return;
        }
        kind=el.dataset.kind;
        kindFolded=false;
        selected=root;
      }else if(!row||sectionFor(row)!==source||source==='mine'&&(row.tab!==kind||a==='lib-leaf'))return;
      else if(a==='lib-cat')selected={...root,category:selected.category===row.category?null:row.category};
      else if(a==='lib-name')selected={...root,category:row.category,id:selected.id===row.id?'':row.id};
      else selected={category:row.category,id:row.id,tab:selected.tab===row.tab?'':row.tab};
      filter();
      const attr=a==='lib-kind'?'[data-kind="'+el.dataset.kind+'"]':row?'[data-row="'+Number(el.dataset.row)+'"]':'';
      const next=$('#lib-tree [data-do="'+a+'"]'+attr);
      if(next){
        next.focus({preventScroll:true});
        $('#library aside').scrollTop+=next.getBoundingClientRect().top-y;
        next.scrollIntoView({block:'nearest'});
      }
      return;
    }
    selected=rootSelection();
    if(a==='lib-source'||a==='lib-other'){
      source=el.dataset.source||(source==='mine'?'ai':'mine');
      $('#lib-sources').querySelectorAll('button').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.source===source)));
      kind='all';
    }else if(a==='lib-clear'){kind='all';query='';$('#lib-search').value='';format=$('#lib-format').value='all'}
    filter();
    if(a==='lib-other'||a==='lib-clear')$('#lib-search').focus({preventScroll:true});
  }
  reset();
  return {act,refresh,reset,dirty,flush,find,close:()=>{if(panel())leave(false)}};
})();
