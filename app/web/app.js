'use strict';
const $ = (s)=>document.querySelector(s);
const esc = x=>String(x??'').replace(/[&<>"']/g,a=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[a]));
const icons={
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
 edit:'M4 16 16 4a2.8 2.8 0 0 1 4 4L8 20l-5 1 1-5Zm10-10 4 4M3 21h18',
};
const ic=(key,size=16)=>`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24"><path d="${icons[key]||''}"/></svg>`;
const b=(action,label,icon='',cls='btn',title='')=>`<button type="button" data-do="${esc(action)}" class="${cls}" ${title?`title="${esc(title)}" aria-label="${esc(title)}"`:''}>${icon?ic(icon):''}${esc(label)}</button>`;
const doc=(label,url)=>`<button type="button" class="doc" data-url="${esc(url)}" title="${esc(label)}">${ic('doc')}<span>${esc(label)}</span>${ic('arrow',14)}</button>`;
let editingBio=false, category='', pendingAI=false, aiSerial=0;
let data, who='', tab='invite', expanded=false, search='', inFlight, timer, toastTimer, modalSubmit, busy=false;
const person=()=>data?.people.find(p=>p.id===who);
const modal=$('#modal');
const groups={contacted:'已接触',starred:'星标受访者',todo:'待推进',booked:'已约时间',wait:'等回复',ref:'同行线索',closed:'已结束',pool:'可采访',deferred:'暂不考虑'};
const rosterGroup=p=>window.deskRoster.section(p);
let collapsed=new Set(['ref','deferred']);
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
  const res=await window.webkit.messageHandlers.desk.postMessage(payload);
  if(!res?.ok)throw new Error(res?.error||'本机未返回操作结果，请刷新进度。');
  return res;
}
async function saveWithRevision(p,base){
  const send=rev=>request({project:base?.project,rev,...p});
  try{return await send(base?.rev)}
  catch(err){
    // Rebase only an explicit revision rejection. Never repeat an ambiguous write.
    if((p.op==='add'&&p.cat)||!base?.project||!err.message.startsWith('已有更新。')||!['record','undoPhase','write','add','brief'].includes(p.op))throw err;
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
  if(p.op==='brief'&&base.card!==current.card)throw Error('选题卡有新修改。请保留当前文字，再刷新查看。');
  if(p.op==='write'){
    if(!a||!b||a.name!==b.name||a.stop!==b.stop||a.pending!==b.pending)throw Error('受访者状态有变化。请先保留当前文字，刷新后核对。');
    if(p.tab==='roster'){
      if((a.drafts.roster||'')!==(b.drafts.roster||'')&&(b.drafts.roster||'')!==p.body)
        throw Error('名单标记已在别处修改，请刷新后重新选择。');
      const currentEditor=before(who)?.drafts[tab], latestEditor=after(who)?.drafts[tab];
      if(currentEditor!==latestEditor)throw Error('当前稿件已在别处修改，请刷新后重试。');
    }
    if(p.formatOnly||['research','channel','private','interview'].includes(p.tab)){
      const changed=['formats_','origins_'].some(prefix=>
        (a.drafts[prefix+p.tab]||'')!==(b.drafts[prefix+p.tab]||''));
      if(changed)throw Error('资料来源或标注已在别处修改，请刷新后核对。');
    }
    if(!p.formatOnly&&!Object.hasOwn(p,'formats')&&(b.drafts[p.tab]||'')===p.body)return current;
    if(a.drafts[p.tab]!==b.drafts[p.tab])throw Error('同一份文字已在别处修改。当前输入仍保留，请先复制，再刷新核对。');
  }
  if(p.op==='undoPhase'&&!stable(p.id))throw Error('此人的进展已变化。请刷新后重新选择要撤回的记录。');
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
  tab=p?.stop?(['research','chat'].includes(prefer)?prefer:'private'):(prefer||p?.tab||'invite');
  if(!prefer&&tab==='research'&&p?.label==='初访已完成')bioMode='interview';
  if(p&&rosterGroup(p)==='closed')expanded=true;
  if(p&&rosterGroup(p)!=='deferred')collapsed.delete(rosterGroup(p));
}
function adopt(d,target='',prefer=''){
  if(data?.project!==d.project){category='';collapsed.add('deferred');library.reset()}
  data=d;
  const found=d.people.find(p=>p.id===target)||window.deskRoster.buckets(d.people).contacted[0]||
    d.people.find(p=>rosterGroup(p)==='starred')||d.people.find(p=>rosterGroup(p)!=='deferred')||d.people[0];
  pick(found?.id||'',found?.id===target?prefer:'');
  render();
}
async function reload(project='',keep=true,guard=null){
  const d=await request({op:'state',project});
  if(guard&&!guard())return false;
  adopt(d,keep?who:'',keep?tab:'');
  return true;
}
function render(){
  $('#top').innerHTML=`<div class="brand">${ic('brand',33)}采访台</div><div class="divider"></div>
    <button type="button" class="story" data-do="switch"><span>${esc(data.title||'选择选题')}</span>${ic('down')}</button>
    <div class="fill"></div><div class="tools">
      <div class="tool-pair" id="sync-tools" role="group" aria-label="同步与刷新">
        ${b('refresh','','refresh','icon','刷新本机记录')}
      </div>
      <div class="tool-pair" id="desk-options" role="group" aria-label="手机访问与外观">${window.deskLook?.mount()||''}</div>
      ${data.suggestions?.length?b('inbox','建议 '+data.suggestions.length,'spark','lite'):''}
      ${data.project?b('library','资料库','library','lite'):''}
      ${data.project?`<div class="tool-pair" role="group" aria-label="选题">
        ${b('brief','选题卡','story')}${b('new','','plus','icon','新选题')}
      </div>`:b('new','新选题','plus','lite')}
    </div>`;
  $('#names').innerHTML=`<div class="listTop"><h2>采访名单 <span class="count">${data.people.length}</span></h2>
    ${data.project?b('add','','plus','icon add','添加联系人'):''}</div><div class="search">${ic('search')}
    <input id="search" placeholder="搜人名、团队或渠道" type="search" value="${esc(search)}" aria-label="搜人名、团队或渠道"><div id="facets"></div></div>
    <div id="groups"></div>${data.links.length?`<div class="recfoot">${data.links.slice(0,3).map(l=>doc(l.label.includes('通讯录')?'约访通讯录':l.label.includes('采访准备')?'采访准备稿':l.label,l.url)).join('')}</div>`:''}`;
  $('#search').oninput=e=>{search=e.target.value;list()};
  facets();list();view();
  window.mountPhone?.();
  window.mountConnect?.();
  library.refresh();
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
  rosterMenu.innerHTML=option(mark==='starred'?'':'starred','star',mark==='starred'?'取消星标':'星标受访者')+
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
    head.insertAdjacentHTML('beforeend',`<span class="hero-mark ${star?'starred':''}" aria-label="${star?'星标受访者':'暂不考虑'}">${star?ic('star',17):'暂不考虑'}</span>`);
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
  const people=data.people.filter(p=>(!category||scope||(p.drafts.cat||NO_CAT)===category)&&[p.name,p.role,p.via,p.drafts.cat,p.drafts.channel,p.drafts.aliases].join(' ').toLowerCase().includes(q));
  const rows=scope?{[scope]:window.deskRoster.filter(people,scope)}:window.deskRoster.buckets(people);
  $('#groups').innerHTML=Object.entries(groups).map(([g,title])=>{
    const pool=rows[g];
    if(!pool?.length)return '';
    const hidden=(!q&&!category)&&(g==='closed'?!expanded:collapsed.has(g));
    const foldable=['contacted','closed','ref','pool','deferred'].includes(g)&&!q&&!category;
    return (foldable?`<button type="button" class="group ${g}" data-do="toggle" data-fold="${g}" aria-expanded="${!hidden}">${ic(hidden?'right':'down',13)} ${title} <span>${pool.length}</span></button>`:
        `<div class="group ${g}">${g==='starred'?ic('star',13):''}${title} <span>${pool.length}</span></div>`)+(hidden?'':pool.map(p=>{
      const info=p.role||p.via||'身份待补充';
      const label=p.label===groups[g]?(g==='pool'?p.drafts.cat||'':''):p.label;
      const star=p.drafts.roster==='starred'?`<span class="starred" role="img" aria-label="星标受访者">${ic('star',13)}</span>`:'';
      return `<div class="roster-row">
        <button type="button" data-person="${esc(p.id)}" data-group="${p.group}" data-color="${data.people.indexOf(p)%3}" class="person ${who===p.id?'active':''}" aria-pressed="${p.id===who}">
          <span class="letter">${esc([...p.name][0])}${star}</span><span class="desc"><strong title="${esc(p.name)}">${esc(p.name)}</strong><small title="${esc(info)}">${esc(info)}</small>
          ${label?`<span class="status" title="${esc(label)}">${esc(label)}</span>`:''}</span>
        </button>
        <button type="button" class="roster-more" data-do="more" data-more="${esc(p.id)}" title="${esc(p.name)}的更多操作" aria-label="${esc(p.name)}的更多操作" aria-haspopup="menu" aria-controls="roster-menu" aria-expanded="false"><svg width="18" height="16" viewBox="0 0 18 16" aria-hidden="true"><circle cx="3" cy="8" r="1.5"/><circle cx="9" cy="8" r="1.5"/><circle cx="15" cy="8" r="1.5"/></svg></button>
      </div>`;
    }).join(''));
  }).join('')||`<div class="empty">${q?'没有找到匹配的人':'暂无联系人'}</div>`;
  $('#groups').scrollTop=scrolly;
}
function view(){
  const p=person();
  $('#context').innerHTML='';
  if(!p){
    $('#work').innerHTML=`<div class="empty">${ic('story',34)}<h2>${data.project?'从第一位受访者开始':'为一篇稿子建个选题'}</h2>
        <p>${data.project?'加上姓名或昵称，就可以准备邀约、记录回复和整理访纲。':'每篇稿子的联系人、约访进度和工作稿分开保存。'}</p>
        <div class="tools">${data.project?b('add','添加联系人','plus','main')+b('assist','请 Codex 找人','spark','lite'):b('new','新选题','plus','main')}</div></div>`;
    return;
  }
  const activeTab=tab==='private'?'research':tab;
  $('#work').innerHTML=`<div class="hero"><div><h1>${esc(p.name)}</h1>
    <p class="role">${esc([p.role,p.via&&p.via.length<30?p.via:'',p.drafts.cat].filter(Boolean).join('　·　')||'身份待核实')}</p></div>
    ${b('record',p.stop?'补充记录':'记进展','plus','lite')}</div>
    <div class="tabs">${['invite','outline','research'].map(k=>`<button type="button" data-tab="${k}" class="${k===activeTab?'active':''}" aria-pressed="${k===activeTab}">${tabs[k]}</button>`).join('')}</div>
    <div id="draft"></div><div id="bar"></div>`;
  rosterIndicator();
  if(tab==='chat'&&window.mountConversation){context();$('#work').scrollTop=0;return}
  if(tab==='research'&&!editingBio)profile();else draft();context();$('#work').scrollTop=0;
}
function draft(){
  const p=person(), priv=tab==='private'||tab==='research', locked=!priv&&p.stop;
  const val=p.drafts[tab]||'';
  const hints={invite:'在这里写给这位受访者的邀约，或交给 Codex 先写一版。',outline:'在这里写对方可以看到的问题。个人追问放到私人笔记。',research:'用空行分隔不同的采访与资料。网址单独占一行，即可点击查看。',private:'记录上次沟通、采访依据和只供你看的追问…'};
  $('#draft').innerHTML=`${priv?profileSwitcher(tab):''}<div class="draftinfo"><span class="dot"></span><b>${tab==='research'?'编辑公开资料':priv?'仅自己可见':locked?'已归档':(tab==='invite'&&p.invite==='已发'||tab==='outline'&&p.outline==='已发')?'本地工作稿':'草稿'}</b>
      <span>·</span><span id="length"></span><div class="fill"></div><button type="button" class="saved" data-do="save" title="保存本地编辑 ⌘S">${ic('check',14)}${val?'已存到本机':'本地编辑'}</button></div>
      <textarea id="editor" autocomplete="off" autocorrect="off" spellcheck="false" class="${priv?'notes':''}" aria-label="${tabs[tab]}" placeholder="${locked?'本轮已结束':hints[tab]}" ${locked?'readonly':''}>${esc(val)}</textarea>
      <div class="under" id="under"></div>`;
  const e=$('#editor');e.oninput=()=>{
    clearTimeout(timer);updateDraft();
    if(e.value.trim())timer=setTimeout(()=>saveEdit().catch(problem),700);
  };
  $('#bar').innerHTML=`<div class="bar">${b('assist','交给 Codex','spark','btn')}<div class="fill"></div>
    ${tab==='research'?b('readBio','完成编辑','check','lite'):priv?b('save','保存笔记','check','lite'):locked?'':b('copy',tab==='invite'?'复制邀约':'复制访纲','copy','main')} </div>`;
  updateDraft();
}
function isDirty(){return $('#editor')&&$('#editor').value!==(person()?.drafts[tab]||'')}
function updateDraft(){
  const t=$('#editor').value;
  $('#length').textContent=[...t.replace(/\s/g,'')].length+' 字';
  if(isDirty())$('.saved').innerHTML=ic('edit',13)+'待保存';
  const links=[...new Set(t.match(/https:\/\/[^\s<>"）】]+/g)||[])].slice(0,6);
  if(tab==='research')$('#under').textContent='标题、摘要和链接各占一行。每份资料之间空一行。';
  else if(tab==='private')$('#under').innerHTML=links.length?links.map((url,n)=>`<button type="button" data-url="${esc(url)}">核对来源 ${n+1} ${ic('arrow',12)}</button>`).join(''):'笔记不会随邀约或访纲一起复制。';
  else $('#under').textContent=person().stop?'本轮已停止联系。':'复制后请自行发送，再点「记进展」确认。';
  const copy=$('[data-do="copy"]');if(copy)copy.disabled=!t.trim()||!!person().pending;
}
async function saveEdit(){
  clearTimeout(timer);
  await window.deskSticky?.flush();
  if(inFlight)await inFlight;
  if(!isDirty())return;
  const e=$('#editor'), body=e.value, target=who, mode=tab;
  if(!body.trim())throw new Error('不自动清空已有内容。可按 ⌘Z 撤回编辑，或点保存确认清空。');
  $('.saved').textContent='正在保存…';
  inFlight=write({op:'write',id:target,tab:mode,body}).then(d=>{
    data=d;
    if(e=== $('#editor') && e.value===body){
      $('.saved').innerHTML=ic('check',14)+'已存到本机';
      context();list();signal();
    }
  }).catch(err=>{if($('.saved'))$('.saved').textContent='未保存 · 重试';throw err}).finally(()=>{inFlight=null});
  await inFlight;
}
function timeline(p,all=false){
  const records=p.history.slice().reverse();
  return `<div class="logList">${(all?records:records.slice(0,3)).map(h=>`<div class="logline"><div class="row"><span>${esc(h.event)}${h.via?' · '+esc(h.via):''}</span><time>${esc(h.logged.slice(5,10).replace('-','/'))}${all?' '+esc(h.logged.slice(11,16)):''}</time></div>
    ${h.note||h.when||h.next?`<p>${esc([h.when,h.note,all&&h.next?'下一步 · '+h.next:''].filter(Boolean).join('　'))}</p>`:''}</div>`).join('')}</div>`;
}
function quickEvent(p,invite){
  if(p.stop)return p.stop==='暂停'?'恢复':'';
  if(p.pending||p.group==='pool')return '';
  if(p.asked&&p.outline!=='已发')return '访纲已发';
  if(p.time)return p.phase?'已完成':'初访已完成';
  if(p.label==='初访已完成')return '准备追访';
  if(p.label==='准备追访')return '时间已约';
  if(p.group==='wait')return '收到回复';
  if(p.group==='ref')return '备注';
  if(p.reply)return ['同意采访','另约时间'].includes(p.reply)?'时间已约':'备注';
  return invite==='有草稿'?'邀约已发':'已联系';
}
function context(){
  const p=person();if(!p)return;
  const row=(k,v,blank='未确认',confirmed=false)=>`<div><dt>${k}</dt><dd class="${!v?'off':confirmed?'yes':''}">${esc(v||blank)}</dd></div>`;
  const invite=p.invite==='已发'?(p.follow?'已发 · 已跟进':'已发'):p.invite==='已请代转'?'已请代转':(p.invite.includes('草稿')||p.drafts.invite)?'有草稿':'';
  const prompt=p.next&&p.history.at(-1)?.next&&!p.pending&&!p.stop?p.next:p.task;
  const quick=quickEvent(p,invite);
  const names={'邀约已发':'我已发出邀约','访纲已发':'我已发出访纲','收到回复':'记录回复','时间已约':p.phase?'登记追访时间':'登记采访时间','初访已完成':'初访已完成','准备追访':'准备追访','备注':'补充备注','恢复':'恢复跟进','已完成':'记录已完成','已联系':'记录已联系'};
  $('#context').innerHTML=`<div class="action" data-group="${p.group}"><h3>${ic('next',16)}${p.stop?esc(p.stop):'下一步'}</h3>
    <p>${esc(prompt)}</p>${p.group==='pool'?b('channels','查看联系渠道','arrow','lite'):quick?b('quick-'+quick,names[quick],'','lite'):''}</div>
    <section class="sec"><h3>约访进度</h3><dl class="meter">${row('邀约',invite,'未登记',p.invite==='已发')}${p.phase?row('阶段',p.label,'',!p.stop):''}${!p.phase||p.reply?row('回复',p.reply,'未确认',!!p.reply&&p.reply!=='拒访'):''}${row('访纲',p.outline||(p.drafts.outline?'草稿':''),'未准备',p.outline==='已发')}${row(p.phase?'追访时间':'时间',p.time,'未约定',!!p.time)}</dl></section>
    <section class="sec timeline"><div class="row"><h3>最近记录</h3><div class="fill"></div>${b('history','全部 '+p.history.length,'right','')}</div>${timeline(p)}
      ${p.phase&&!p.stop&&!p.pending?b('undoPhase','撤回误记「'+p.phase+'」','','lite'):''}</section>`;
  window.mountConversation?.(p);
}

let dirtySent=false;
window.addEventListener('desk-format-change',()=>signal());
function signal(){
  const value=!!(window.deskSticky?.dirty()||isDirty()||modal.open&&modal.dataset.change==='1'||window.conversationDirty?.()||window.deskFormat?.dirty());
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
  popup('选题卡',`<div class="hint">在本机编辑报道方向和已有材料。保留文档链接，方便从左侧打开。</div>${area('选题与证据','card',data.card,14)}${data.links.map(l=>doc(l.label,l.url)).join('')}`,'保存选题卡',async f=>{
    adopt(await write({op:'brief',card:f.card}),who,tab);notify('选题卡已保存');
  },true);
}
function openNew(){
  popup('新选题',field('选题短名','name','例如，年轻人的宠物保险',true,60)+area('核心问题','question','',3,'这篇报道最想弄清楚什么？')+field('媒体、篇幅或交稿时间','meta','可稍后补充'),'建立选题',async f=>{
    const d=await write({op:'new',project:f.name.trim(),card:['# '+f.name.trim(),f.meta,f.question].filter(Boolean).join('\n\n')});
    search='';expanded=false;adopt(d);notify('选题已建立，可以添加第一位受访者了');
  });
}
function openAdd(){
  popup('添加联系人',field('姓名或公开昵称','name','姓名或昵称',true,80)+field('身份与机构','role','如产品负责人、媒体同行')+categoryField(getCats().includes(category)?category:'')+field('联系渠道','via','如微信、公开主页或工作邮箱')+area('为什么想找这位','note','',3,'一句话记下对方能回答的问题'),'加入名单',async f=>{
    const d=await write({op:'add',name:f.name,role:f.role,via:f.via,note:f.note,cat:chosenCategory(f)});
    search='';category='';adopt(d,d.added);notify('已添加，仅登记为候选');
  });
  setupCategory();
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
  popup(`记进展 · ${p.name}`,`<div class="hint">只记录实际发生的事。这里不会发送消息。</div>
    ${select('本次进展','event',events,prefer||'备注',labels)}<div id="extra"></div>
    ${field('渠道（可选）','via',p.via||'如微信、邮件、即刻')}
    ${area('简短记录','note','',3,'对方的要求或需要记住的细节，不必粘贴完整聊天')}
    <div id="later">${field('下一步（可选）','next','如周三核对对方方便的时间')}</div><div id="confirm"></div>`,'记入进度',async f=>{
      const d=await write({...f,op:'record',id:who,confirm:f.confirm==='on'});
      adopt(d,who);notify('已记入进度');
    });
  const type=modal.querySelector('[name=event]');
  const change=()=>{
    const ev=type.value, peers=data.people.filter(r=>r.id!==p.id&&!r.checks['代转']);
    const extra=ev==='时间已约'?field('双方确认的时间','when','请写明日期、时区和时刻',true):
      ev==='已请代转'?select('代转人','intermediary',peers.map(r=>r.id),'',Object.fromEntries(peers.map(r=>[r.id,r.name]))):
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
  if(a==='appearance')return window.deskLook.open();
  if(a==='assist'&&window.conversationRunning?.()){notify('请先等待「追问 AI」的回答，或返回对话停止提问。');return}
  if(a==='cancel'){dismiss();return}
  if(a==='stopAsk'){cancelAsk();return}
  if(a==='askNow'){askNow().catch(problem);return}
  if(el.dataset.url){await request({op:'open',url:el.dataset.url});return}
  await window.deskSticky?.flush();
  if(!library.closeEditor())return;
  if(a==='toggle'){const g=el.dataset.fold;if(g==='closed')expanded=!expanded;else if(collapsed.has(g))collapsed.delete(g);else collapsed.add(g);list();return}
  if(a==='refresh'&&isDirty()&&!inFlight&& !confirm('仍有未保存的文字。确定放弃本地修改，读取最新内容？'))return;
  if(a==='refresh'&&!inFlight){clearTimeout(timer);await reload(data?.project||'');signal();notify('已读取最新记录');return}
  if(a==='save'&&isDirty()&&!$('#editor').value.trim()){
    if(inFlight)await inFlight;
    if(!confirm('确认清空当前这份文字？'))return;
    adopt(await write({op:'write',id:who,tab,body:'',clear:true}),who,tab);signal();return;
  }
  if(a==='mark')closeRosterMenu();
  await saveEdit();signal();
  if(a==='library'||a.startsWith('lib-')){library.act(a,el);return}
  if(a==='more'){openRosterMenu(el.dataset.more);return}
  if(a==='mark'){await markPerson(el);return}
  if(a==='assign-cat'){closeRosterMenu();assignCategory(el.dataset.id);return}
  if(a==='categories'){openCategoryList();return}
  if(el.dataset.person){pick(el.dataset.person);list();view();return}
  if(el.dataset.tab){if(el.dataset.tab==='research')bioMode='research';pick(who,el.dataset.tab);if(person().stop)tab=el.dataset.tab;view();return}
  if(plusAction(a))return;
  if(a.startsWith('quick-')){record(a.slice(6));return}
  if(a.startsWith('proj-')){
    const idx=Number(a.slice(5)),d=await request({op:'state',project:data.projects[idx]});
    dismiss(true);search='';expanded=false;adopt(d);return;
  }
  switch(a){
    case 'undoPhase':{
      const p=person();
      if(!p.phase||p.stop||p.pending)return;
      if(!confirm('撤回「'+p.name+'」的「'+p.phase+'」？其他进展和工作稿都会保留。'))return;
      adopt(await write({op:'undoPhase',id:p.id}),p.id);
      notify('已撤回误记，其他进展已保留');break;
    }
    case 'save':notify('已存到本机');break;
    case 'refresh':await reload(data.project);notify('已读取最新记录');break;
    case 'switch':popup('切换选题',data.projects.map((name,n)=>b('proj-'+n,name,data.project===name?'check':'story','entry')).join('')+b('new','新选题','plus','entry'));break;
    case 'new':openNew();break;
    case 'brief':openBrief();break;
    case 'add':openAdd();break;
    case 'record':record();break;
    case 'history':popup('进度记录 · '+person().name,'<p class="hint">显示本机登记时间，实际约定以记录内容为准。</p>'+timeline(person(),true));break;
    case 'assist':assist();break;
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
  const el=e.target.closest('button');
  if(!el||el.closest('#appearance,#format-editor')||el.getAttribute('type')==='submit'||el.disabled||busy)return;
  busy=true;
  try{await action(el.dataset.do||'',el)}catch(err){problem(err)}finally{busy=false}
});
document.addEventListener('keydown',e=>{
  if(modal.open||$('#appearance')?.open||$('#format-editor')||e.isComposing||e.defaultPrevented)return;
  if(e.key==='Escape'&&$('#library')&&!e.defaultPrevented&&!busy){
    if(e.target.id==='lib-search'&&e.target.value)return;
    e.preventDefault();$('[data-do=library]').click();return;
  }
  if(!(e.metaKey||e.ctrlKey))return;
  if($('#lib-search')){
    if(e.key.toLowerCase()==='f'){e.preventDefault();$('#lib-search').focus();$('#lib-search').select()}
    return;
  }
  if(e.key.toLowerCase()==='s'&&$('#editor')){e.preventDefault();$('.saved').click()}
  if(e.key.toLowerCase()==='f'&&$('#search')){e.preventDefault();$('#search').focus();$('#search').select()}
});
document.addEventListener('input',e=>{if(e.target.id==='editor')signal()});
document.addEventListener('DOMContentLoaded',()=>reload().catch(err=>{
  $('#work').innerHTML=`<div class="empty"><h2>暂时无法读取采访工作</h2><p>${esc(err.message)}</p>${b('refresh','重试','refresh','lite')}</div>`;
}));

// The library edits the original fields. Only navigation state survives a trip
// to a person's page. Rebuild the text from the latest drafts on return.
const library=(()=>{
  const types={all:'全部',interview:'采访',private:'私人笔记',research:'公开资料',channel:'联系渠道'};
  const symbols={interview:'brand',private:'lock',research:'doc',channel:'next'};
  let source,kind,query,offset,entries,expandedRows,fromEntry,editor;
  const closeEditor=()=>!editor||editor.close();
  const positions=new WeakMap();
  const panel=()=>$('#library');
  const trigger=()=>$('[data-do=library]');
  function reset(){
    panel()?.remove();
    $('main').hidden=false;
    source='mine';kind='all';query='';offset=0;entries=[];expandedRows=new Set();fromEntry=false;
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
    panel().remove();
    $('main').hidden=false;
    entries=[];
    fromEntry=!!jump;
    updateButton();
    trigger().focus({preventScroll:true});
  }
  function openPerson(row){
    const p=data.people.find(x=>x.id===row.id);
    if(!p)return;
    leave(true);
    if(search||category){search='';category='';$('#search').value='';facets()}
    pick(p.id,row.tab==='private'?'private':'research');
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
        <h3>资料类型</h3>
        <div id="lib-types" role="group" aria-label="资料类型"></div>
        <small>${ic('lock',13)} 仅自己查看</small>
      </aside>
      <div class="lib-reader">
        <div class="lib-controls">
          <div><h2 id="lib-heading"></h2><small id="lib-count" role="status"></small></div>
          <div class="search">${ic('search')}
            <input id="lib-search" type="search" autocomplete="off" spellcheck="false" maxlength="160"
              placeholder="搜人名、机构或正文" aria-label="在当前资料页搜人名、机构或正文"></div>
        </div>
        <div id="lib-pages" tabindex="0" aria-labelledby="lib-heading"></div>
      </div>`;
    $('main').after(section);
    $('#lib-search').value=query;
    $('#lib-search').oninput=e=>{
      if(e.isComposing)return;
      if(!closeEditor()){e.target.value=query;return}
      query=e.target.value;filter();
    };
    section.addEventListener('click',e=>{
      const text=e.target.closest('.lib-body');
      if(!text||e.target.closest('button')||busy)return;
      const selection=window.getSelection(),button=text.closest('article').querySelector('.lib-annotate');
      if(selection?.rangeCount&&text.contains(selection.focusNode)){
        if(!selection.isCollapsed)return; // Selecting text for copying must not open the editor.
        const range=selection.getRangeAt(0).cloneRange();
        range.setStart(text,0);
        const prefix=range.cloneContents();
        prefix.querySelectorAll('.lib-url').forEach(link=>{link.textContent=link.dataset.url});
        positions.set(button,Number(text.dataset.start)+prefix.textContent.length);
      }
      button.click();
    });
    refresh();
    $('main').hidden=true;
    $('#lib-pages').scrollTop=offset;
    $('#lib-search').focus({preventScroll:true});
  }
  function refresh(){
    updateButton();
    if(!panel()||editor)return;
    const top=$('#lib-pages').scrollTop;
    entries=window.deskLibraryEntries(data.people);
    const sources=[['mine','我的资料','edit'],['ai','AI 资料','spark']];
    $('#lib-sources').innerHTML=sources.map(([key,label,icon])=>
      `<button type="button" data-do="lib-source" data-source="${key}" aria-pressed="${source===key}">${ic(icon,17)}${label}</button>`
    ).join('');
    filter();
    $('#lib-pages').scrollTop=top;
  }
  function highlight(text,q){
    if(!q)return esc(text);
    const i=text.toLowerCase().indexOf(q);
    return i<0?esc(text):esc(text.slice(0,i))+'<mark>'+esc(text.slice(i,i+q.length))+'</mark>'+esc(text.slice(i+q.length));
  }
  function bodyText(excerpt,q,tab,runs,offset){
    const styled=(value,pos)=>window.deskFormat?.render(value,runs,pos,q)??highlight(value,q);
    if(!['research','channel'].includes(tab))return styled(excerpt,offset);
    let next=offset;
    return excerpt.split('\n').map(line=>{
      const pos=next;next+=line.length+1;
      const url=line.trim();
      if(/^https:\/\/[^\s<>"]+$/.test(url)&&!url.endsWith('…')){
        try{
          const parsed=new URL(url);
          if(!parsed.username&&!parsed.password){
            const annotated=runs.some(r=>r[1]>pos&&r[0]<pos+line.length);
            const label=annotated||q&&url.toLowerCase().includes(q)?styled(line,pos):esc(parsed.hostname.replace(/^www\./,''));
            return `<button type="button" class="lib-url" data-url="${esc(url)}" title="${esc(url)}">${ic('arrow',14)}${label}</button>`;
          }
        }catch{}
      }
      return styled(line,pos);
    }).join('\n');
  }
  function article(row,i,q){
    const {id,tab,body,role,name}=row;
    const key=JSON.stringify([id,tab,row.source,i]);
    const full=expandedRows.has(key);
    const truncate=body.length>360;
    const at=q?body.toLowerCase().indexOf(q):-1;
    const start=Math.max(0,Math.min(at-80,body.length-360));
    const cut=!full&&truncate;
    const excerpt=cut?body.slice(start,start+360):body;
    return `<article>
      <div class="lib-meta">
        <button type="button" data-do="lib-person" data-row="${i}" title="打开${esc(name)}的${types[tab]}">
          <strong>${highlight(name,q)}</strong>${ic('arrow',15)}</button>
        <small title="${esc(role)}">${highlight(role||'',q)}</small>
        <span>${ic(symbols[tab],14)}${types[tab]}</span>
        <button type="button" class="lib-annotate" data-do="lib-annotate" data-row="${i}" aria-label="编辑与标注${esc(name)}的${types[tab]}">${ic('edit',14)}编辑与标注</button>
      </div>
      <p class="lib-body" data-start="${cut&&start?start-1:0}" title="点击正文编辑">${cut&&start?'…':''}${bodyText(excerpt,q,tab,row.runs,cut?start:0)}${cut&&start+360<body.length?'…':''}</p>
      ${truncate?`<button type="button" class="lib-expand" data-do="lib-expand" data-item="${esc(key)}" data-row="${i}" aria-expanded="${full}">${full?'收起正文':'展开全文'}${ic('down',14)}</button>`:''}
    </article>`;
  }
  function filter(){
    const q=query.trim().toLowerCase();
    const mine=source==='mine';
    const ids=entries.map((_,i)=>i).filter(i=>{
      const row=entries[i];
      return mine===(row.source==='mine')&&(!q||[row.name,row.role,row.body].some(value=>value?.toLowerCase().includes(q)));
    });
    const counts={all:ids.length};
    for(const i of ids)counts[entries[i].tab]=(counts[entries[i].tab]||0)+1;
    $('#lib-types').innerHTML=Object.entries(types).map(([key,label])=>
      `<button type="button" data-do="lib-kind" data-kind="${key}" aria-pressed="${kind===key}">${label}<span>${counts[key]||0}</span></button>`
    ).join('');
    const matched=ids.filter(i=>kind==='all'||entries[i].tab===kind);
    $('#lib-heading').textContent=mine?'我的资料':'参考资料';
    $('#lib-count').textContent=`${new Set(matched.map(i=>entries[i].id)).size} 位受访者 · ${matched.length} 条`;
    let html='';
    for(const group of mine?['mine']:['ai','unknown']){
      const groupIds=matched.filter(i=>entries[i].source===group);
      if(!groupIds.length)continue;
      if(!mine)html+=group==='ai'?'<h3>AI 资料 <small>引用前请核对原文</small></h3>':
        '<h3>来源待确认 <small>这些旧资料没有来源标记</small></h3>';
      html+=groupIds.map(i=>article(entries[i],i,q)).join('');
    }
    if(!html){
      const filtered=q||kind!=='all';
      const other=entries.some(row=>mine!==(row.source==='mine'));
      html=`<div class="empty">${ic(filtered?'search':'library',32)}
        <h2>${filtered?'没有符合条件的资料':mine?'还没有自己的记录':'还没有参考资料'}</h2>
        ${!filtered&&mine?'<p>在受访者页面添加采访记录、私人笔记或资料后，就可以在这里一起查看。</p>':''}
        <div class="tools">${filtered?b('lib-clear','清除筛选','','lite'):''}
         ${other?b('lib-other',mine?'查看参考资料':'查看我的资料','right','lite'):''}</div>
      </div>`;
    }
    $('#lib-pages').innerHTML=html;
    $('#lib-pages').scrollTop=0;
  }
  function edit(el){
    const row=entries[el.dataset.row],base=data;
    if(!row||editor)return;
    let cursor=positions.get(el);
    positions.delete(el);
    const card=el.closest('article'),host=document.createElement('div');
    let updated;
    card.append(host);
    card.classList.add('lib-editing');
    function finish(saved){
      editor=null;
      host.remove();
      card.classList.remove('lib-editing');
      if(saved&&updated){
        adopt(updated,who,tab);
        notify('正文与标注已保存到'+row.name+'的'+types[row.tab]);
      }
      signal();
    }
    try{
      editor=window.deskLibraryAnnotate(row,base.people,types[row.tab],async req=>{
        await window.deskSticky?.flush();
        if(data!==base||!host.isConnected)throw Error('资料已在别处更新，请先保留修改，再刷新核对。');
        updated=await write(req);
      },{host,onClose:finish});
      const page=host.querySelector('#format-text');
      if(page&&cursor!=null){
        const walk=document.createTreeWalker(page,NodeFilter.SHOW_TEXT);
        for(let node=walk.nextNode();node;node=walk.nextNode()){
          if(cursor<=node.length){
            const selection=window.getSelection();
            selection.collapse(node,cursor);
            const rect=selection.getRangeAt(0).getBoundingClientRect();
            page.scrollTop+=rect.top-page.getBoundingClientRect().top-page.clientHeight/2;
            break;
          }
          cursor-=node.length;
        }
      }
      card.scrollIntoView({block:'start'});
    }catch(e){finish(false);throw e}
  }
  function act(a,el){
    if(isDirty())throw Error('还有文字正在保存，请稍后再打开资料库。');
    if(a==='library'||a==='lib-close'){if(panel())leave(false);else show();return}
    if(!panel()||!el.isConnected)return;
    if(a==='lib-person'){openPerson(entries[el.dataset.row]);return}
    if(a==='lib-annotate')return edit(el);
    if(a==='lib-expand'){
      const key=el.dataset.item,i=+el.dataset.row;
      if(expandedRows.has(key))expandedRows.delete(key);else expandedRows.add(key);
      const item=el.closest('article');
      item.outerHTML=article(entries[i],i,query.trim().toLowerCase());
      const next=$('#lib-pages .lib-expand[data-row="'+i+'"]');
      next.focus({preventScroll:true});
      if(next.getBoundingClientRect().top<$('#lib-pages').getBoundingClientRect().top)next.scrollIntoView({block:'nearest'});
      return;
    }
    if(a==='lib-source'||a==='lib-other'){
      source=el.dataset.source||(source==='mine'?'ai':'mine');
      $('#lib-sources').querySelectorAll('button').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.source===source)));
      kind='all';
    }else if(a==='lib-kind')kind=el.dataset.kind;
    else if(a==='lib-clear'){kind='all';query='';$('#lib-search').value=''}
    filter();
    if(a==='lib-kind')$('#lib-types [aria-pressed=true]').focus({preventScroll:true});
    if(a==='lib-other'||a==='lib-clear')$('#lib-search').focus({preventScroll:true});
  }
  reset();
  return {act,refresh,reset,closeEditor};
})();
