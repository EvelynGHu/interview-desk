'use strict';
(() => {
  const $ = (selector, parent=document) => parent.querySelector(selector);
  const app = $('#app'), sheet = $('#sheet'), notice = $('#notice');
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  }[c]));
  const icons = {
    more:'M5 12h.01M12 12h.01M19 12h.01',
    options:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM7.8 12h.45m3.5 0h.5m3.5 0h.45',
    mic:'M8.5 5.5a3.5 3.5 0 0 1 7 0V11a3.5 3.5 0 0 1-7 0ZM5 10.5V11a7 7 0 0 0 14 0v-.5M12 18v4m-3.5 0h7',
    clock:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 2.5',
    contacts:'M2 6.5h.1M2 12h.1M2 17.5h.1M6 6.5h16M6 12h16M6 17.5h16',
    star:'M12 2.5 15 9l7 .8-5.2 4.9 1.4 7-6.2-3.5-6.2 3.5 1.4-7L2 9.8 9 9Z',
    aside:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M8 12h8',
    down:'m6 9 6 6 6-6',right:'m9 6 6 6-6 6',back:'m15 6-6 6 6 6',close:'M6 6l12 12M18 6 6 18',
    plus:'M5 12h14M12 5v14',check:'M4 12.5 9 18 20 6',edit:'M4 16 16 4a2.8 2.8 0 0 1 4 4L8 20l-5 1 1-5Zm10-10 4 4M3 21h18',
    refresh:'M3 11a9 9 0 0 1 15-6l2 2M20 3v5h-5M21 13a9 9 0 0 1-15 6l-2-2m0 4v-5h5',
    search:'M17.5 10.5a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM16 16l5 5',
    story:'M5 3h14a1 1 0 0 1 1 1v16H6a2 2 0 0 1-2-2V4a1 1 0 0 1 1-1Zm15 13H6a2 2 0 0 0-2 2M8 7h8M8 11h5',
    folder:'M3 7V5a1 1 0 0 1 1-1h6l2 3h8a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7Zm0 3h18',
    chevrons:'m7 9 5-5 5 5M7 15l5 5 5-5',
    sticky:'M5 3h14a2 2 0 0 1 2 2v10l-6 6H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm10 18v-6h6M8 8h8M8 12h5',
    exit:'M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5',copy:'M8 8h13v13H8zM4 16H3V3h13v1',
    lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3'
  };
  const icon = (name,size=18) => `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24"><path d="${icons[name]}"/></svg>`;
  function button(action,label,glyph='',kind='link') {
    const iconOnly=kind.split(' ').includes('icon');
    return `<button type="button" class="${kind}" data-do="${action}" aria-label="${esc(label)}">${glyph?icon(glyph,iconOnly?20:17):''}${iconOnly?'':esc(label)}</button>`;
  }
  const options = (items, selected, names={}) => items.map(k =>
    `<option value="${esc(k)}"${k===selected?' selected':''}>${esc(Object.hasOwn(names,k)?names[k]:k)}</option>`).join('');
  const field = (name,title,placeholder='',maxlength=180,required=false) =>
    `<label>${title}<input name="${name}" maxlength="${maxlength}" placeholder="${esc(placeholder)}"${required?' required':''}></label>`;
  const note = placeholder => `<label>简短记录<textarea name="note" rows="3" maxlength="1200" placeholder="${placeholder}"></textarea></label>`;
  const groups = {contacted:'已接触',starred:'星标受访者',todo:'待推进',booked:'已约时间',wait:'等回复',ref:'同行线索',pool:'可采访',closed:'已结束',deferred:'暂不考虑'};
  const primaryGroups=['','contacted','starred','wait'];
  const {section,buckets,filter:byGroup}=window.deskRoster;
  const tabs = {invite:'约访话术',outline:'访纲',research:'资料与采访'};
  const sub = {research:'公开资料',channel:'联系渠道',interview:'我的采访',private:'私人笔记'};
  const labels = {...tabs,...sub,roster:'名单标记'};
  const libraryTypes = {all:'全部',interview:'采访',private:'私人笔记',research:'公开资料',channel:'联系渠道'};
  const sent = {'邀约已发':'邀约','访纲已发':'访纲','跟进已发':'跟进','已请代转':'代转'};
  const stop = ['暂停','拒访','已完成'];
  const profile = key => Object.hasOwn(sub,key);
  let state, focusId='', tab='', search='', category='', filter='', listScroll=0;
  let library=null,libraryEditor=null;
  // Session-only. No names, drafts, or source IDs in URLs, storage or history.
  const visited=new Map();
  let copied=null;
  function rememberPosition() {
    if(!current())return;
    visited.delete(focusId);
    visited.set(focusId,{tab,scroll:window.scrollY});
    if(visited.size>8)visited.delete(visited.keys().next().value);
  }
  function dock(active){
    const item=(action,label,glyph)=>`<button type="button" data-do="${action}" ${action===active?'aria-current="page"':''}>${icon(glyph,23)}<span>${label}</span></button>`;
    return `<nav class="dock main-dock" aria-label="主导航">${item('roster','名单','contacts')}${item('library','资料库','folder')}${item('sticky','随手记','sticky')}</nav>`;
  }
  const closeEditor=()=>!libraryEditor||libraryEditor.close();
  const folded = new Set(['closed','ref','deferred']);
  let busy=false, dirty=false, submitHandler, toastTimer, review;
  const current = () => state?.people.find(p=>p.id===focusId);
  const title = () => state?.title||state?.project||'选择选题';
  function notify(message,fail=false) {
    clearTimeout(toastTimer);
    if (sheet.open) {
      const out=$('#sheet-error');
      out.textContent=message;
      out.classList.toggle('success',!fail);
      return;
    }
    notice.hidden=false;notice.textContent=message;
    notice.classList.toggle('failure',fail);
    toastTimer=setTimeout(()=>{notice.hidden=true},fail?6000:2300);
  }
  async function request(req) {
    const result=await window.deskRequest(req,state);
    if(result?.code==='changed'&&result.latest) {
      if(req.tab==='roster'){
        updateList(result.latest);
        throw Error('这位受访者的记录已有更新。已刷新名单，请核对后重新选择。');
      }
      if(window.deskField.active())throw Error('记录有更新。请先复制本次采访内容，退出后刷新核对。');
      if(req.formatOnly||libraryEditor)throw Error('这份资料已在别处修改。请先复制保留你的文字，关闭编辑后刷新核对。');
      if(req.op==='record'&&!sheet.open){
        copied=null;updateList(result.latest);
        throw Error('进展有更新，请核对最新记录后再登记。');
      }
      showUpdate(req,result);
      throw Error(req.op==='undoPhase'?'已显示最新记录，本次没有撤回。请核对后再操作。':'有新记录。你的内容还在，核对后再保存。');
    }
    if(!result?.ok) throw new Error(result?.error || '没有收到保存确认，请检查连接。');
    return result;
  }
  async function write(payload) {
    if(review) {
      const p=current();
      if(!p||p.id!==payload.id||review.blocked)throw Error('请先保留填写的内容，关闭后核对最新记录。');
      let question='确认用编辑框中的内容替换这份最新稿件吗？';
      if(payload.op==='record'){
        if(!allowedEvents(p).includes(payload.event))throw Error('当前进度不支持这项操作。请保留填写的内容，重新选择进展。');
        if(payload.event==='已请代转'&&!p.pending){
          const peer=state.people.find(r=>r.id===payload.intermediary);
          if(!peer||peer.id===p.id||peer.checks['代转'])throw Error('代转人的状态已变化，请重新核对代转渠道。');
        }
        question='请核对最新记录。确认「'+payload.event+'」是另一条尚未登记的进展吗？';
      }
      if(!confirm(question))throw Error('未提交，填写的内容仍在。');
    }
    payload=window.deskLibraryWrite(payload,state.people);
    return request({project:state.project,rev:state.rev,...payload});
  }
  function showUpdate(req,{latest,changed}) {
    const previous=current(),oldPeers=state.people;
    state=latest;
    choose(req.id,tab);
    render();
    if(!sheet.open)return; // Undo requires a new tap and confirmation against the latest phase.
    const p=current(),editing=req.op==='write',outbound=['invite','outline'].includes(req.tab);
    const blocked=!p||p.name!==previous?.name||!!(editing&&p.stop&&(outbound||req.tab==='channel'));
    review={blocked};
    dirty=true;
    const confirmBox=$('[name=confirm]',sheet);
    if(confirmBox)confirmBox.checked=false;
    const copy=$('[data-do=copy-edit]',sheet);
    if(copy)copy.hidden=blocked||!!(outbound&&p.pending);
    const save=$('[type=submit]',sheet);
    save.hidden=blocked;
    save.textContent=editing?'核对后保存':'核对后登记';
    $('#latest-update',sheet)?.remove();
    const view=document.createElement('section');
    view.id='latest-update';
    const rows=changed.map(id=>{
      const row=latest.people.find(x=>x.id===id),old=oldPeers.find(x=>x.id===id);
      if(!row)return '<p class="error">原联系人已不在名单中。</p>';
      const updated=Object.keys(labels).filter(k=>old?.drafts[k]!==row.drafts[k]).map(k=>labels[k]);
      return '<h3>'+esc(row.name)+' · '+esc(row.label)+'</h3>'
        +(updated.length?'<p class="hint">有更新的内容包括'+esc(updated.join('、'))+'。</p>':'')+historyList(row);
    });
    view.innerHTML='<h2>其他设备上的最新记录</h2>'+rows.join('');
    if(editing&&p&&!blocked&&p.drafts[req.tab]!==previous?.drafts[req.tab]){
      const label=document.createElement('label'),area=document.createElement('textarea');
      label.textContent='最新版 · '+labels[req.tab];
      area.readOnly=true;area.rows=5;area.value=p.drafts[req.tab]||'';
      area.placeholder='这份内容已清空';
      label.append(area);view.append(label);
    }
    const tip=document.createElement('p');
    tip.className='hint';
    tip.textContent=blocked?'当前记录已不能修改。请先保留下面的内容，再关闭窗口。':
      editing?'下方编辑框保留了你的修改。请先合并需要保留的内容。':'请对照下方表单，避免重复登记。需要确认的进展请重新勾选。';
    view.append(tip);
    if(!editing)view.insertAdjacentHTML('beforeend',button('copy-progress','复制已填内容','copy'));
    const body=$('.sheet-body',sheet);
    body.prepend(view);body.scrollTop=0;
  }
  async function perform(fn) {
    if (busy) return;
    busy=true;
    const busyOn=sheet.open ? sheet : app;
    busyOn.setAttribute('aria-busy','true');
    const spinner=$('[data-do=options] svg')||$('[data-do=refresh] svg');
    if(spinner) spinner.classList.add('busy');
    const controls=sheet.open ? [...sheet.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled)')] : [];
    for (const el of controls) el.disabled=true;
    try { await fn(); }
    catch (e) { notify(e.message||'连接中断，未能确认操作结果。请保留修改再刷新。',true); }
    finally {
      busy=false;
      busyOn.removeAttribute('aria-busy');
      spinner?.classList.remove('busy');
      for (const el of controls) el.disabled=false;
    }
  }
  function top(detail=false) {
    if(detail&&current())return `<header class="top"><div class="topbar detail-top">
      ${button('back',library?'资料库':'名单','back','link back')}
      <h1 class="grow truncate">${esc(current().name)}</h1>
      ${button('refresh','刷新','refresh','icon')}
      <button type="button" class="icon roster-more" data-more="${esc(focusId)}" aria-label="更多操作">${icon('more')}</button>
    </div></header>`;
    if(detail)return `<header class="top"><div class="topbar">
      ${button('back','名单','back','link back')}<div class="grow top-project truncate">${esc(title())}</div>
      ${window.deskLook?.mount()||''}${button('refresh','刷新','refresh','icon')}
    </div></header>`;
    return `<header class="top"><div class="topbar">
      <div class="brand grow">${icon('mic',21)}采访台</div>
      ${state?.project?button('brief','选题卡')+button('add','添加联系人','plus','icon add-contact'):''}
      ${button('options','更多选项','options','icon')}
    </div></header>`;
  }
  function showOptions(){
    openSheet('采访台',`<div class="roster-menu preferences">
      ${button('refresh','刷新','refresh','')}
      ${window.deskLook?.mount()||''}
      ${button('exit','退出此设备','exit','')}
    </div><p class="hint">${esc(window.deskSyncLabel||'加密同步')}</p>`);
  }
  // Only add a blurred navigation surface once content moves underneath it.
  window.addEventListener('scroll',()=>app.classList.toggle('scrolled',window.scrollY>6),{passive:true});
  function choose(id,page='') {
    focusId=id;
    const p=current();
    if(!p) { focusId='';return; }
    tab=page || (p.stop?'private':p.label==='初访已完成'?'interview':p.tab||'invite');
    if(!library&&section(p)!=='deferred')folded.delete(section(p));
  }
  function resetFilters() { category='';filter='';search='';listScroll=0;library=null; }
  async function reload(project=state?.project||'') {
    const data=await request({op:'state',project});
    const same=state?.project===data.project;
    state=data;
    if(!same){resetFilters();visited.clear();copied=null;}
    choose(same?focusId:'',same?tab:'');
    render();
    if(!same) window.scrollTo(0,0);
  }
  function render() {
    app.classList.toggle('scrolled',window.scrollY>6);
    if(current()) return detail();
    if(library) return renderLibrary();
    const cats=categoryNames();
    if(category!==null&&!cats.includes(category))category='';
    const scope=category===null?'未分类':category;
    app.innerHTML=top()+`<main class="people">
      <button type="button" data-do="projects" class="topic" aria-label="切换选题"><span>${esc(title())}</span>${icon('down',17)}</button>
      ${!state.project ? '<div class="empty"><h2>还没有选题</h2><p>请先在电脑上新建选题并同步。</p></div>' : `
      <div class="filters roster-tools">
        <div class="search">${icon('search',19)}
          <input type="search" id="search" autocomplete="off" placeholder="${scope?'在「'+esc(scope)+'」中搜索':'搜姓名、机构或渠道'}" aria-label="搜索采访名单" value="${esc(search)}">
          <button type="button" id="category" class="${scope?'filtered':''}" data-do="categories" aria-label="按分类筛选，${esc(scope||'全部分类')}" aria-haspopup="dialog" aria-controls="sheet">${icon('chevrons',17)}</button>
        </div>
      </div>
      <div id="recent"></div><nav class="chips" aria-label="按进度筛选"></nav><div id="list" aria-label="采访名单"></div>`}
      </main>${state.project?dock('roster'):""}`;
    if(!state.project)return;
    $('#search').oninput=e=>{search=e.target.value;list()};
    list();
  }
  function moreGroups(){
    const shown=matchingPeople();
    openSheet('按进度筛选',Object.entries(groups).map(([key,label])=>{
      if(primaryGroups.includes(key))return '';
      const n=byGroup(shown,key).length;
      if(!n&&key!==filter)return '';
      return `<button type="button" class="entry" data-group="${key}" aria-pressed="${key===filter}">
        <span>${label}<span class="count">${n}</span></span>${key===filter?icon('check'):''}
      </button>`;
    }).join(''));
  }
  function matchingPeople() {
    const q=search.trim().toLowerCase();
    return state.people.filter(p=>(category===null?!p.drafts.cat:!category||p.drafts.cat===category)&&
      [p.name,p.role,p.via,p.drafts.cat,p.drafts.channel,p.drafts.aliases].join(' ').toLowerCase().includes(q));
  }
  function list() {
    const shown=matchingPeople(),chips=$('.chips');
    const rowsByGroup=buckets(shown);
    const counts=Object.entries(groups).map(([group,label])=>[group,label,group==='contacted'?rowsByGroup.contacted:byGroup(shown,group)]);
    const filtered=filter||search.trim()||category!=='';
    const recent=filtered?[]:[...visited.keys()].reverse().map(id=>shown.find(p=>p.id===id)).filter(p=>p&&!p.stop&&section(p)!=='deferred');
    $('#recent').innerHTML=recent.length?`
      <span class="recent-label">${icon('clock',15)}最近</span>
      <div class="recent-names">${recent.map(p=>`<button type="button" data-person="${esc(p.id)}"><span class="truncate">${esc(p.name)}</span></button>`).join('')}</div>`:'';
    const secondary=!primaryGroups.includes(filter);
    const more=secondary||counts.some(([key,,rows])=>!primaryGroups.includes(key)&&rows.length);
    const choices=[['','全部',shown],...counts.filter(([key])=>primaryGroups.includes(key))];
    chips.innerHTML=choices.map(([key,label,rows])=>
      `<button type="button" data-group="${key}" aria-pressed="${key===filter}" aria-label="${label}，${rows.length} 人">${key==='starred'?'星标':label}${!key?'<span>'+rows.length+'</span>':''}</button>`).join('')+
      (more?`<button type="button" data-do="more-groups" aria-haspopup="dialog" aria-pressed="${secondary}">${secondary?groups[filter]:'更多'}${icon('down',13)}</button>`:'');
    $('#list').innerHTML=counts.map(([key,label,all])=>{
      const rows=filter?all:rowsByGroup[key];
      if(!rows.length || filter && filter!==key)return '';
      const hidden=folded.has(key)&&!filtered;
      return `<section class="group ${key}">${filter?'':filtered?`<h2 class="group-title">${label}<span>${rows.length}</span></h2>`:`<button type="button" class="group-title" data-fold="${key}" aria-expanded="${!hidden}">${label}<span>${rows.length}</span>${icon(hidden?'right':'down',16)}</button>`}${hidden?'':rows.map(p=>{
        const desc=p.role||p.via||p.drafts.cat||'身份待核实';
        const status=p.group==='pool'&&p.drafts.cat?p.drafts.cat:p.label;
        const starred=p.drafts.roster==='starred',deferred=p.drafts.roster==='deferred';
        return `<div class="row-wrap"><div class="person-row">
          <button type="button" class="person" data-person="${esc(p.id)}">
            <span class="avatar c${state.people.indexOf(p)%4}">${esc([...p.name][0])}${starred?icon('star',17):''}</span>
            <span class="grow"><strong class="truncate">${esc(p.name)}</strong><small class="truncate">${esc(p.time&&!p.stop?p.time+' · ':'')}${esc(desc)}</small></span>
            <span class="badge truncate ${esc(p.group)}">${esc(status)}</span>
          </button>
          <button type="button" class="icon roster-more" data-more="${esc(p.id)}" aria-label="${esc(p.name)}的更多操作">${icon('more')}</button>
        </div><div class="swipe" data-id="${esc(p.id)}" hidden>
          ${button('row-record','记进展')}${button('starred',starred?'取消星标':'星标')}${button('deferred',deferred?'恢复考虑':'暂不考虑')}
        </div></div>`;
      }).join('')}</section>`;
    }).join('')||`<div class="empty">${icon('search',28)}<h2>没有符合条件的人</h2>${button('clear','清除筛选')}</div>`;
  }
  // Swiping reveals buttons only. A gesture alone never changes a record.
  let touch=null;
  function reveal(row){
    const old=$('.row-wrap.revealed');
    if(old){old.classList.remove('revealed');$('.swipe',old).hidden=true}
    if(row){row.classList.add('revealed');$('.swipe',row).hidden=false}
  }
  app.addEventListener('touchstart',e=>{
    const row=e.target.closest('.row-wrap'),point=e.touches[0];
    if(!row?.classList.contains('revealed'))reveal(null);
    touch=row&&point.clientX>24&&e.touches.length===1?{row,x:point.clientX,y:point.clientY}:null;
  },{passive:true});
  app.addEventListener('touchend',e=>{
    if(!touch)return;
    const {row,x,y}=touch,point=e.changedTouches[0];
    touch=null;
    const dx=point.clientX-x;
    if(Math.abs(dx)>48&&Math.abs(dx)>Math.abs(point.clientY-y)*1.6)reveal(dx<0?row:null);
  },{passive:true});
  app.addEventListener('touchcancel',()=>{touch=null});
  function libraryCard(entry,q,index) {
    const {id,tab:key,name,role,body}=entry;
    const match=q?body.toLowerCase().indexOf(q):-1;
    if(q&&match<0&&![name,role].some(text=>text?.toLowerCase().includes(q)))return '';
    const start=Math.max(0,match-10),end=start+120;
    const excerpt=body.slice(start,end);
    const preview=window.deskFormat?.render(excerpt,entry.runs,start,q)??esc(excerpt);
    return `<div class="library-item"><button type="button" class="library-card" data-person="${esc(id)}" data-page="${esc(key)}">
      <span class="flex"><strong class="truncate">${esc(name)}</strong>
        <span class="grow muted truncate">${esc(role)}</span>
        <span class="library-type">${key==='private'?icon('lock',13):''}${libraryTypes[key]}</span>${icon('right',15)}
      </span>
    </button>
      <button type="button" class="library-preview" data-do="annotate" data-row="${index}">${start?'…':''}${preview}${end<body.length?'…':''}</button>
      <button type="button" class="lib-annotate" data-do="annotate" data-row="${index}" aria-label="编辑与标注${esc(name)}的${libraryTypes[key]}">${icon('edit',14)}编辑与标注</button>
    </div>`;
  }
  function editInLibrary(el){
    const base=state,row=window.deskLibraryEntries(base.people)[Number(el.dataset.row)];
    if(!row||!library||libraryEditor)return;
    const card=el.closest('.library-item'),host=document.createElement('div');
    let updated;
    card.append(host);
    card.classList.add('editing');
    function finish(saved){
      libraryEditor=null;
      host.remove();
      card.classList.remove('editing');
      if(saved&&updated){
        const top=window.scrollY;
        state=updated;
        renderLibrary();
        window.scrollTo(0,top);
        notify(window.deskSyncLabel==='我的网盘'?'正文与标注已暂存，请存回网盘':'正文与标注已保存到'+row.name+'的'+libraryTypes[row.tab]);
      }
    }
    try{
      libraryEditor=window.deskLibraryAnnotate(row,base.people,libraryTypes[row.tab],async req=>{
        if(state!==base||!library||!host.isConnected)throw Error('选题或资料有更新，请先保留修改，再刷新核对。');
        updated=await write(req);
      },{host,onClose:finish});
      card.scrollIntoView({block:'start'});
    }catch(e){finish(false);throw e}
  }
  function renderLibrary() {
    const entries=window.deskLibraryEntries(state.people);
    const mine=library.source==='mine';
    app.innerHTML=top(true)+`<main class="library">
      <h1>资料库<span class="count">${entries.length} 份</span></h1>
      <nav class="tabs" aria-label="资料来源">
        <button type="button" data-source="mine" aria-pressed="${mine}">我的资料</button>
        <button type="button" data-source="ai" aria-pressed="${!mine}">AI 资料</button>
      </nav>
      <div class="filters">
        <label class="search">${icon('search',19)}<input type="search" id="library-search" autocomplete="off" spellcheck="false" autocorrect="off" aria-label="搜索姓名、身份或正文" placeholder="搜姓名或正文" value="${esc(library.query)}"></label>
        <select id="library-type" aria-label="按资料类型筛选">${options(Object.keys(libraryTypes),library.type,libraryTypes)}</select>
      </div>
      <div id="library-results"></div>
    </main>${dock('library')}`;
    function results() {
      const q=library.query.trim().toLowerCase();
      const sections={mine:[],ai:[],unknown:[]};
      for(const [index,entry] of entries.entries()) {
        if(mine!==(entry.source==='mine'))continue;
        if(library.type!=='all'&&library.type!==entry.tab)continue;
        const card=libraryCard(entry,q,index);
        if(card)sections[entry.source].push(card);
      }
      const group=(source,title)=>{
        const rows=sections[source];
        if(!rows.length)return '';
        return `<section class="library-section">
          <h2>${title}<span class="count">${rows.length} 份</span></h2>
          ${source==='unknown'?'<p class="hint">这些历史资料没有来源标记，请核实后使用。</p>':''}
          ${rows.join('')}
        </section>`;
      };
      const filtered=q||library.type!=='all';
      const message=filtered?'没有符合条件的资料':mine?'还没有你记录的资料':'还没有预填资料';
      $('#library-results').innerHTML=group('mine','我的资料')+group('ai','AI 整理')+group('unknown','来源待确认')||
        `<div class="empty">${icon('folder',30)}<h2>${message}</h2>
          ${filtered?button('library-clear','清除筛选'):mine?'<p>在受访者页写下采访记录或私人笔记，保存后就能在这里查看。</p>':''}
          ${mine&&entries.some(e=>e.source!=='mine')?'<button type="button" data-source="ai" class="outline">查看预填资料</button>':''}
        </div>`;
    }
    $('#library-search').oninput=e=>{
      if(e.isComposing)return;
      if(!closeEditor()){e.target.value=library.query;return}
      library.query=e.target.value;results();
    };
    $('#library-type').onchange=e=>{
      if(!closeEditor()){e.target.value=library.type;return}
      library.type=e.target.value;results();
    };
    results();
  }
  function rosterMenu(id) {
    const p=state.people.find(row=>row.id===id);
    if(!p)return;
    const starred=p.drafts.roster==='starred',deferred=section(p)==='deferred';
    openSheet(p.name,`<div class="roster-menu" data-id="${esc(id)}">
      ${button('row-record',p.stop?'补充记录':'记进展','plus')}
      ${button('starred',starred?'取消星标':'星标受访者','star',starred?'marked':'')}
      <button type="button" data-do="choose-category">${icon('folder',17)}设置分类<span class="truncate muted">${esc(p.drafts.cat||'未分类')}</span></button>
      ${button('deferred',deferred?'恢复考虑':'暂不考虑',deferred?'back':'aside','')}
    </div>`);
  }
  function updateList(latest) {
    const top=window.scrollY;
    dismiss(true);
    state=latest;
    render();
    window.scrollTo(0,top);
  }
  async function setRoster(mark,id) {
    const p=state.people.find(row=>row.id===id);
    if(!p)return;
    const body=p.drafts.roster===mark?'':mark;
    const result=await write({op:'write',id,tab:'roster',body,clear:!body});
    updateList(result);
    const message=body==='starred'?'已加星标':body?'已移至「'+groups[body]+'」':mark==='starred'?'已取消星标':'已恢复考虑';
    notify(message+(window.deskSyncLabel==='我的网盘'?'，请存回网盘':''));
  }
  function historyList(p,all=false) {
    let rows=p.history.slice().reverse();
    if(!all) rows=rows.slice(0,3);
    return `<ol class="timeline">${rows.map(r=>{
      const date=r.logged.slice(all?0:5,10).replaceAll('-','/')+' '+r.logged.slice(11,16);
      const text=[r.when,r.note,r.next?'下一步 · '+r.next:''].filter(Boolean).join('\n');
      return `<li><div class="flex"><strong class="grow">${esc(r.event)}${r.via?' · '+esc(r.via):''}</strong><time>${esc(date)}</time></div>${text?`<p>${esc(text)}</p>`:''}</li>`;
    }).join('')}</ol>`;
  }
  function detail() {
    const p=current();
    const prompt=!p.stop&&!p.pending&&p.history.at(-1)?.next?p.next:p.task;
    const status=[
      ['邀约',p.invite|| (p.drafts.invite?'有草稿':'未登记')],['回复',p.reply||'未确认'],
      ['访纲',p.outline||(p.drafts.outline?'草稿':'未准备')],[p.phase?'追访时间':'采访时间',p.time||'未约定'],
      ['联系渠道',p.via||'未登记']
    ];
    app.innerHTML=top(true)+`<main class="detail">
      <div class="flex identity">
        <p class="grow muted">${esc(p.role||p.via||'身份待核实')}</p>
        <button type="button" class="category-tag" data-do="choose-category" aria-label="设置受访者分类">
          <span class="truncate">${esc(p.drafts.cat||'设置分类')}</span>${icon('down',13)}
        </button>
      </div>
      <section class="progress">
        <div class="flex">
          <button type="button" data-do="progress" class="link grow" aria-expanded="false" aria-controls="details">
            <span class="badge">${esc(p.label)}</span><span class="hint truncate">${esc(p.time&&!p.stop?p.time:'约访进度')}</span>${icon('down',15)}
          </button>
          ${p.phase&&!p.stop&&!p.pending?button('undoPhase','撤回误记'):button('history','记录 '+p.history.length,'story')}
        </div>
        <div id="details" hidden><p>${esc(prompt)}</p>
          <dl>${status.map(([label,value])=>`<dt>${label}</dt><dd>${esc(value)}</dd>`).join('')}</dl>
        </div>
      </section>
      <section id="document"></section>
      <section><div class="flex history-head"><h2 class="grow">最近记录</h2>${button('history','全部 '+p.history.length,'story')}</div>
        ${historyList(p)}</section>
    </main>`;
    showTab();
  }
  function tabButtons(map,selected){
    return Object.entries(map).map(([k,t])=>`<button type="button" data-tab="${k}" aria-pressed="${k===selected}">${k==='private'?icon('lock',13):''}${t}</button>`).join('');
  }
  function safeLink(url,title) {
    try {
      const link=new URL(url);
      if(link.protocol==='https:'&&!link.username&&!link.password)
        return `<a href="${esc(link.href)}" target="_blank" rel="noreferrer noopener">↗ ${esc(title||link.hostname)}</a>`;
    } catch {}
    return esc(url);
  }
  function material(text) {
    return `<div class="material">${text.trim().split(/\n\s*\n/).map(part=>`<article>${part.split('\n').map((line,i)=>{
      if(/^https:\/\/\S+$/i.test(line.trim()))return safeLink(line.trim());
      return !i&&line.length<80?`<h3>${esc(line)}</h3>`:`<p>${esc(line)}</p>`;
    }).join('')}</article>`).join('')}</div>`;
  }
  const hints={
    invite:'说明报道缘由和采访方式，写下希望了解的事。',
    outline:'记录给受访者看的问题，个人追问放在私人笔记里。',
    research:'记下资料来源与过往采访，网址单独放一行。',
    channel:'记录公开联系方式、本人主页或转介渠道。',
    interview:'记录采访日期、方式、对方的表述和待核实的问题。',
    private:'记下沟通细节和只供自己看的追问。'
  };
  function showTab() {
    const p=current(),body=p.drafts[tab]||'',outbound=['invite','outline'].includes(tab);
    const locked=!!p.stop&&(outbound||tab==='channel');
    const copyable=body.trim()&&!locked&&!(outbound&&p.pending);
    const count=body.replace(/\s/g,'').length;
    const desc=locked?'已归档':(tab==='private'||tab==='interview')?'仅自己可见':outbound&&p.pending?'发送结果待核':count+' 字';
    $('#document').innerHTML=`<nav class="tabs" aria-label="工作稿">${tabButtons(tabs,profile(tab)?'research':tab)}</nav>
      ${profile(tab)?`<nav class="subtabs" aria-label="资料分类">${tabButtons(sub,tab)}</nav>`:''}
      <div class="doc-info muted">${desc}</div>
      ${!body?`<p class="doc-empty">${locked?'本轮已结束。':hints[tab]}</p>`:
        tab==='research'||tab==='channel'?material(body):`<div class="draft">${esc(body)}</div>`}
      <div class="dock action-dock">
        <div id="sent-prompt" hidden></div>
        <nav aria-label="当前受访者操作">
          ${locked?'':button('edit','编辑','edit')}
          ${copyable?button('copy',tab==='invite'?'复制邀约':tab==='outline'?'复制访纲':'复制','copy'):''}
          ${button('jot','随手记','sticky','icon')}
          ${tab==='outline'&&!locked?button('field','开始采访','','primary'):button('record',p.stop?'补充记录':'记进展','plus','primary')}
        </nav>
      </div>`;
    showCopyPrompt();
  }

  function showCopyPrompt(){
    const box=$('#sent-prompt'),p=current();
    if(!box||!p)return;
    box.hidden=true;
    if(!copied||copied.id!==p.id||p.pending||p.stop||!allowedEvents(p).includes(copied.event))return;
    box.innerHTML=`<span class="grow truncate">已复制${sent[copied.event]}</span>
      ${button('copied-sent','我已发送，记入进度')}${button('copied-skip','暂不登记','close','icon')}`;
    box.hidden=false;
  }

  async function copyDraft(value) {
    const id=focusId,event={invite:'邀约已发',outline:'访纲已发'}[tab];
    const done=await copyText(value);
    if(!done)return;
    copied=event?{id,event}:null;
    showCopyPrompt();
    if($('#sent-prompt')&&!$('#sent-prompt').hidden)notice.hidden=true;
  }

  function startInterview(p) {
    const base=state,scroll=window.scrollY;
    window.deskField.open({person:p,project:base.project,
      save:async body=>{
        if(state!==base||current()!==p)throw Error('受访者资料有变动，请先保留本次记录。');
        state=await write({op:'write',id:p.id,tab:'interview',body});
      },
      onClose:saved=>{
        if(saved){
          choose(p.id,'interview');render();
          $('.draft')?.scrollIntoView({block:'end'});
          notify(savedTip('已存入我的采访'));
        }else window.scrollTo(0,scroll);
      }
    });
  }

  function openSheet(title,content,accept='',submit=null,allowCopy=false) {
    dirty=false; review=null; submitHandler=submit; notice.hidden=true;
    sheet.innerHTML=`<form autocomplete="off">
      <div class="flex sheet-top"><h2 id="sheet-title" class="grow" tabindex="-1">${esc(title)}</h2>${button('dismiss','关闭','close','icon')}</div>
      <div class="sheet-body">${content}</div>
      <p id="sheet-error" class="error" role="alert"></p>
      ${submit?`<div class="sheet-actions">${allowCopy?button('copy-edit','复制修改','copy'):''}
        <button type="submit" class="primary">${esc(accept)}</button></div>`:''}
    </form>`;
    // Start on the heading, leaving the close button as the first Tab stop.
    // An editor that explicitly requests focus (e.g. quick notes) takes priority.
    if(!$('[autofocus]',sheet))$('#sheet-title',sheet).autofocus=true;
    sheet.showModal();
  }
  function dismiss(force=false) {
    if(!force && dirty && !confirm('还有未保存的修改。确定放弃吗？'))return;
    dirty=false;review=null;submitHandler=null;sheet.close();sheet.replaceChildren();
  }
  sheet.oncancel=e=>{e.preventDefault();if(!busy)dismiss()};
  sheet.oninput=()=>{if(submitHandler)dirty=true};
  sheet.onsubmit=e=>{
    e.preventDefault();
    if(!submitHandler||busy)return;
    const values=Object.fromEntries(new FormData(e.target));
    perform(()=>submitHandler(values));
  };
  window.addEventListener('beforeunload',e=>{
    if(dirty||window.deskFormat?.dirty()||window.deskField.dirty()) { e.preventDefault(); e.returnValue=''; }
  });
  function switcher() {
    openSheet('切换选题',state.projects.map((name,i)=>
      `<button type="button" data-project="${i}" class="entry" aria-pressed="${state.project===name}"><span>${esc(name)}</span>${icon(state.project===name?'check':'right')}</button>`).join('')||'<p class="hint">暂无选题。</p>');
  }
  function brief() {
    const card=state.card.split('\n').map(line=>{
      const match=line.match(/^\[([^\]]+)\]\((https:\/\/[^\s)]+)\)$/);
      if(match) return safeLink(match[2],match[1]);
      return line.startsWith('# ')?`<h2>${esc(line.slice(2))}</h2>`:line.startsWith('## ')?`<h3>${esc(line.slice(3))}</h3>`:esc(line);
    });
    openSheet('选题卡',`<div class="brief">${card.join('\n')||'还没有填写选题卡。'}</div>`);
  }
  function openLibrary() {
    if(typeof window.deskLibraryEntries!=='function')return notify('资料库加载失败，请重新打开采访台。',true);
    listScroll=window.scrollY;
    library={source:'mine',query:'',type:'all',scroll:0};
    history.pushState({library:true},'');
    render();window.scrollTo(0,0);
  }
  function enter(id,page) {
    if(library)library.scroll=window.scrollY;
    else listScroll=window.scrollY;
    const previous=!page&&visited.get(id);
    choose(id,page||previous?.tab);
    if(!current())return;
    history.pushState({person:true},'');
    render();window.scrollTo(0,previous?.scroll||0);
  }
  function back() {
    rememberPosition();
    if(!focusId)library=null;
    choose('');render();
    window.scrollTo(0,library?.scroll??listScroll);
  }
  // Never put interview data, search text, or identifiers into a URL or browser history.
  history.scrollRestoration='manual';
  window.addEventListener('popstate',()=>{
    if(!focusId&&!library)return;
    if(window.deskField.active()){
      history.pushState({person:true},'');
      window.deskField.close();return;
    }
    const overlay=document.querySelector('#appearance[open],#format-editor[open]');
    if(overlay||sheet.open||busy) {
      history.pushState(focusId?{person:true}:{library:true},'');
      if(overlay){if(overlay.dispatchEvent(new Event('cancel',{cancelable:true})))overlay.close()}
      else if(!busy)dismiss();
      return;
    }
    if(libraryEditor){
      history.pushState({library:true},'');
      closeEditor();
      return;
    }
    back();
  });
  function categoryNames() {
    return state.categories||[...new Set(state.people.map(p=>p.drafts.cat).filter(Boolean))];
  }
  function categoryPicker(selected) {
    return `<label>受访者分类<select name="cat" aria-label="受访者分类">
      <option value="">未分类</option>${options(categoryNames(),selected)}
      <option value="" data-create>＋ 新建分类</option>
    </select></label>
    <label hidden id="category-new">新分类名称<input name="newCat" placeholder="1 至 36 个字" disabled required></label>`;
  }
  function bindCategoryPicker() {
    const select=$('[name=cat]',sheet),label=$('#category-new',sheet),input=$('input',label);
    select.onchange=()=>{
      input.disabled=label.hidden=!select.selectedOptions[0].hasAttribute('data-create');
      if(!input.disabled)input.focus();
    };
  }
  function selectedCategory({cat,newCat}) {
    if(newCat===undefined)return cat;
    const name=newCat.trim();
    if(!name)throw Error('请填写新分类名称。');
    if(categoryNames().some(n=>n.toLowerCase()===name.toLowerCase()))
      throw Error('已有同名分类，请在列表中直接选择。');
    return name;
  }
  function savedTip(text) {
    return text+(window.deskSyncLabel==='我的网盘'?'，请存回网盘':'');
  }
  function chooseCategory() {
    const id=$('.roster-menu',sheet)?.dataset.id||focusId;
    const p=state.people.find(row=>row.id===id);
    if(!p)return;
    const initial=p.drafts.cat||'';
    if(sheet.open)dismiss(true);
    openSheet('设置分类 · '+p.name,categoryPicker(initial),'保存分类',async f=>{
      const name=selectedCategory(f);
      if(name===initial){dismiss(true);return}
      const d=await write({op:'categories',action:'assign',id,name});
      if(focusId){state=d;dismiss(true);render()}
      else updateList(d);
      notify(savedTip(name?'已移到「'+name+'」':'已移到未分类'));
    });
    bindCategoryPicker();
  }
  function filterCategories(scroll=0) {
    const names=categoryNames();
    const counts=new Map();
    const choices=['',null,...names];
    for(const {drafts} of state.people){
      const key=drafts.cat||null;
      counts.set(key,(counts.get(key)||0)+1);
    }
    openSheet('受访者分类',`<div class="category-picker">
      <p class="hint" id="category-help">点按筛选，双击或长按分类名可改名。</p>
      ${choices.map((name,i)=>`<div class="category-row flex">
        <button type="button" class="category-choice grow" aria-pressed="${name===category}" ${i>=2?'aria-describedby="category-help"':''}>
          <span>${esc(name===null?'未分类':name||'全部分类')}<small class="count">${i===0?state.people.length:counts.get(name)||0} 人</small></span>
          ${name===category?icon('check',16):''}
        </button>
        ${i>=2?`<button type="button" class="category-remove" aria-label="删除分类「${esc(name)}」">×</button>`:''}
      </div>`).join('')}
      <div class="category-row flex">${button('category-new','新增分类','plus')}</div>
    </div>`);
    const panel=$('.category-picker',sheet),body=$('.sheet-body',sheet);
    body.scrollTop=scroll;
    let clickTimer,holdTimer,pending=null;
    const active=()=>!busy&&sheet.open&&panel.isConnected&&!submitHandler;
    function cancelTimers(){
      clearTimeout(clickTimer);clearTimeout(holdTimer);pending=null;
    }
    function rerender(result,message){
      const y=body.scrollTop;
      result?updateList(result):dismiss(true);
      filterCategories(y);
      if(message)notify(savedTip(message));
    }
    function editRow(row,old){
      if(!active())return;
      cancelTimers();
      for(const b of panel.querySelectorAll('button'))b.disabled=true;
      row.innerHTML=`<input class="grow" name="name" aria-label="分类名称" placeholder="1 至 36 个字" required>
        <button type="submit" class="link">保存</button><button type="button" class="muted">取消</button>`;
      const input=$('input',row);
      input.value=old||'';
      $('button[type=button]',row).onclick=()=>{if(!busy)rerender()};
      submitHandler=async f=>{
        const name=f.name.trim();
        if(name===old)return rerender();
        const result=await write({op:'categories',action:old?'rename':'add',name,old});
        if(old&&category===old)category=name;
        rerender(result,old?'已修改分类名称':'已新建分类');
      };
      input.focus();input.select();input.scrollIntoView({block:'nearest'});
    }
    // Handle this sheet locally so the shared button dispatcher doesn't
    // disable a row while its second tap is pending.
    panel.onclick=e=>e.stopPropagation();
    const rows=panel.querySelectorAll('.category-row');
    choices.forEach((name,i)=>{
      const row=rows[i],choice=$('.category-choice',row);
      function select(){
        if(!active())return;
        cancelTimers();category=name;dismiss(true);render();
      }
      if(i<2){choice.onclick=select;return}
      const edit=()=>editRow(row,name);
      choice.oncontextmenu=e=>e.preventDefault();
      choice.onpointerdown=e=>{
        if(e.button!==0)return;
        if(pending!==choice)cancelTimers();
        else clearTimeout(clickTimer);
        const {clientX:x,clientY:y}=e;
        holdTimer=setTimeout(edit,490);
        choice.onpointermove=ev=>{if(Math.hypot(ev.clientX-x,ev.clientY-y)>10)cancelTimers()};
      };
      choice.onpointerup=choice.onpointerleave=()=>{clearTimeout(holdTimer);choice.onpointermove=null};
      choice.onpointercancel=cancelTimers;
      choice.onkeydown=e=>{if(e.key==='F2'){e.preventDefault();edit()}};
      choice.ondblclick=edit;
      choice.onclick=e=>{
        if(pending===choice||e.detail===2)return edit();
        cancelTimers();pending=choice;
        clickTimer=setTimeout(select,310);
      };
      $('.category-remove',row).onclick=()=>{
        if(!active())return;
        cancelTimers();
        const n=counts.get(name)||0;
        if(!confirm('删除分类「'+name+'」？'+(n?n+' 位受访者将移到未分类，保留所有资料和进度。':'')))return;
        perform(async()=>{
          const result=await write({op:'categories',action:'delete',old:name});
          if(category===name)category='';
          rerender(result,'已删除分类');
        });
      };
    });
    $('[data-do=category-new]',panel).onclick=()=>editRow(rows[choices.length]);
  }
  function jot(p){
    const y=window.scrollY;
    const initialTarget=tab==='interview'?'interview':'private';
    openSheet('随手记',`<label>追加到<select name="target">
        ${options(['private','interview','sticky'],initialTarget,{private:p.name+' · 私人笔记',interview:p.name+' · 我的采访',sticky:'选题便利贴'})}
      </select></label>
      <textarea name="body" required aria-label="随手记" placeholder="记下想法或需要追问的细节…" autofocus></textarea>`,
      '保存',async f=>{
        if(!f.body.trim())throw Error('请填写要记下的内容。');
        const project=f.target==='sticky';
        const original=project?state.sticky:current()?.drafts[f.target];
        const body=(original?original+'\n\n':'')+f.body.trim();
        const d=await write(project?{op:'sticky',body}:{op:'write',id:p.id,tab:f.target,body});
        state=d;dismiss(true);render();window.scrollTo(0,y);
        notify(savedTip('已追加到'+(project?'选题便利贴':sub[f.target])));
      });
  }
  function stickyNote() {
    const initial=state.sticky||'';
    openSheet('随手记 · 选题便利贴',
      '<p class="hint">这张便利贴属于当前选题，随选题同步。</p><label>内容<textarea name="body" placeholder="记下待核实的线索、采访安排或灵感"></textarea></label>',
      '保存',async f=>{
        if(f.body===initial){dismiss(true);return}
        if(initial.trim()&&!f.body.trim()&&!confirm('要清空这个选题的便利贴吗？'))return;
        const result=await write({op:'sticky',body:f.body});
        updateList(result);notify(savedTip('便利贴已保存'));
      },true);
    const area=$('[name=body]',sheet);
    area.value=initial;area.focus();area.setSelectionRange(initial.length,initial.length);area.scrollTop=area.scrollHeight;
  }
  function add() {
    openSheet('添加联系人',
      field('name','姓名或公开昵称','姓名或昵称',80,true)+field('role','身份与机构','可选',120)
      +categoryPicker(category||'')
      +field('via','联系渠道','如工作邮箱或公开主页',120)+note('为什么想采访这位？'),
      '加入名单',async f=>{
        const cat=selectedCategory(f);
        delete f.newCat;
        const d=await write({op:'add',...f,cat});
        state=d;resetFilters();dismiss(true);
        enter(d.added);notify(savedTip('已添加，尚未联系'));
      });
    bindCategoryPicker();
  }
  function allowedEvents(p) {
    return ['收到回复','索要访纲','同意采访','时间已约','另约时间','初访已完成','准备追访',
      '已加好友','已联系','邀约已发','访纲已发','跟进已发','已请代转','代转结束','备注','暂停','拒访','已完成','恢复','已核未发'].filter(event=>{
        if(event==='备注')return true;
        if(event==='恢复')return p.stop==='暂停';
        if(event==='已核未发')return !!p.pending;
        if(sent[event])return p.pending ? sent[event]===p.pending : !p.checks[sent[event]];
        if(p.stop)return false;
        if(event==='代转结束')return p.invite==='已请代转';
        if(event==='另约时间')return !!p.time||p.reply==='同意采访';
        return true;
      });
  }
  function record(p) {
    const events=allowedEvents(p);
    const names={'索要访纲':'对方想先看访纲','邀约已发':'我已发出邀约','访纲已发':'我已发出访纲',
      '时间已约':p.phase?'已确定追访时间':'已确定采访时间','跟进已发':'我已发出跟进消息','已核未发':'已核实上次未发出',
      '已完成':'采访已完成','恢复':'恢复跟进','备注':'只补充备注'};
    const peers=state.people.filter(r=>r.id!==p.id&&!r.checks['代转']);
    const form=`<p class="hint">只记录已经发生的事，不会向对方发送消息。</p>
      <label>本次进展<select name="event">${options(events,'备注',names)}</select></label>
      <div id="extra"></div>${field('via','渠道（可选）',p.via||'如电话、微信、邮件')}
      ${note('对方的要求或需要记住的细节')}<div id="later">${field('next','下一步（可选）','如周三补问一个细节')}</div>
      <div id="ack"></div>`;
    openSheet('记进展 · '+p.name,form,'记入进度',async f=>{
      const d=await write({op:'record',id:p.id,...f,confirm:f.confirm==='on'});
      if(copied?.id===p.id&&copied.event===f.event)copied=null;
      state=d;dismiss(true);choose(p.id);render();window.scrollTo(0,0);notify(savedTip('已记入进度'));
    });
    const select=$('[name=event]',sheet);
    const change=()=>{
      const ev=select.value;
      const messages={'初访已完成':'保留初访时间和记录，之后仍可追访。','准备追访':'补记要核实的问题，追访时间另行登记。','索要访纲':'只记为想看访纲，保留已确认的意向和时间。'};
      $('#extra').innerHTML=ev==='时间已约'?field('when','双方确认的时间','请注明日期、时刻和时区',180,true)
        : ev==='已请代转'?`<label>代转人<select name="intermediary" required>${options(peers.map(x=>x.id),'',Object.fromEntries(peers.map(x=>[x.id,x.name])))}</select></label>`
        : messages[ev]?`<p class="hint">${messages[ev]}</p>`:'';
      const hide=stop.includes(ev)||!!p.stop;
      $('#later').hidden=hide;$('#later input').disabled=hide;
      const ack={'拒访':'确认停止本轮联系和代转','暂停':'暂停联系直到我明确恢复','恢复':'确认恢复此人的跟进',
        '已核未发':'已经查清原消息未发出','代转结束':'已核实代转未成','已完成':'采访已完成，停止跟进'}[ev] ||
        (sent[ev]?'我确认这条消息已经发出':'');
      $('#ack').innerHTML=ack?`<label class="check"><input type="checkbox" name="confirm" required>${ack}</label>`:'';
      const disabled=ev==='已请代转'&&!peers.length;
      $('[type=submit]',sheet).disabled=disabled;
      notify(disabled?'请先把代转人加入名单，或核对其联系状态。':'',true);
    };
    select.onchange=change;change();
  }
  function editor(p) {
    const key=tab;
    const initial=p.drafts[key]||'';
    const tip=key==='interview'||key==='private'?'仅供自己查看。':hints[key];
    openSheet(labels[key]+' · '+p.name,
      `<p class="hint">${tip}</p><textarea name="body" aria-label="${labels[key]}" spellcheck="false" autocorrect="off" maxlength="${key==='interview'?300000:70000}"></textarea>`,
      '保存',async f=>{
        if(f.body===(review?(current()?.drafts[key]||''):initial)){dismiss(true);return;}
        const clear=!f.body.trim();
        if(clear&&!confirm('确认清空这份内容吗？'))return;
        const d=await write({op:'write',id:p.id,tab:key,body:f.body,clear});
        state=d;dismiss(true);choose(p.id,key);render();notify(window.deskSyncLabel==='我的网盘'?'修改已暂存，请存回网盘':'已保存');
      }, !(p.pending&&['invite','outline'].includes(key)));
    $('[name=body]',sheet).value=initial;
  }
  async function copyText(value) {
    if(!value.trim())return notify('这份内容还是空的。',true);
    if(navigator.clipboard?.writeText) {
      try {await navigator.clipboard.writeText(value);notify('已复制，未发送');return true;} catch {}
    }
    // iOS may deny clipboard writes on a local network. Keep the text selectable.
    const active=sheet.open;
    if(!active) openSheet('复制'+labels[tab],'<p class="hint">长按下方文字，选择「全选」和「复制」。</p><textarea readonly aria-label="待复制文字" id="sheet-copyarea"></textarea>');
    let area=active?$('[name=body]',sheet):$('#sheet-copyarea');
    if(!area){
      area=$('#sheet-copyarea',sheet)||document.createElement('textarea');
      area.id='sheet-copyarea';area.readOnly=true;area.value=value;
      area.setAttribute('aria-label','待复制的进展');
      $('#latest-update',sheet).append(area);
    }
    if(!active)area.value=value;
    area.focus();area.select();area.setSelectionRange(0,value.length);
    let success=false;
    try {success=document.execCommand('copy');} catch {}
    if(success&&!active)dismiss(true);
    notify(success?'已复制，未发送':'请长按已选文字进行复制。',!success);
    return success;
  }
  async function act(el) {
    const d=el.dataset;
    if(el.closest('.preferences'))dismiss(true);
    if(libraryEditor&&d.do!=='appearance'){
      if(!closeEditor()||d.do==='back')return;
    }
    if(d.more)return rosterMenu(d.more);
    if(d.do==='starred'||d.do==='deferred')return setRoster(d.do,el.closest('[data-id]').dataset.id);
    if(d.do==='row-record'){
      const id=el.closest('[data-id]').dataset.id;
      if(sheet.open)dismiss(true);
      if(!current())enter(id);
      return record(current());
    }
    if(d.person)return enter(d.person,d.page);
    if(d.source){library.source=d.source;return renderLibrary();}
    if(d.project!==undefined){await reload(state.projects[Number(d.project)]);dismiss(true);return;}
    if(d.tab){tab=d.tab;showTab();return;}
    if(d.group!==undefined){
      if(sheet.open)dismiss(true);
      filter=d.group;list();return;
    }
    if(d.fold){if(folded.has(d.fold)) folded.delete(d.fold);else folded.add(d.fold);list();return;}
    const p=current();
    switch(d.do) {
      case 'back':if(history.state?.person||history.state?.library)history.back();else back();break;
      case 'appearance':await window.deskLook.open();break;
      case 'annotate':return editInLibrary(el);
      case 'roster':if(library)history.back();else window.scrollTo(0,0);break;
      case 'library':if(library)window.scrollTo(0,0);else openLibrary();break;
      case 'library-clear':library.query='';library.type='all';renderLibrary();break;
      case 'dismiss':dismiss();break;
      case 'options':showOptions();break;
      case 'more-groups':moreGroups();break;
      case 'projects':switcher();break;
      case 'brief':brief();break;
      case 'refresh':await reload();notify(window.deskSyncLabel==='我的网盘'?'已重新读取当前副本，查看新版请重新选择主文件':'已刷新');break;
      case 'clear':resetFilters();render();break;
      case 'add':add();break;
      case 'sticky':stickyNote();break;
      case 'field':startInterview(p);break;
      case 'jot':jot(p);break;
      case 'copied-skip':copied=null;showCopyPrompt();break;
      case 'copied-sent':{
        if(copied?.id!==p.id||p.pending||p.stop||!allowedEvents(p).includes(copied.event))return;
        const event=copied.event;
        if(!confirm('确认已经向「'+p.name+'」发出'+sent[event]+'？只登记进度。'))return;
        state=await write({op:'record',id:p.id,event,confirm:true});
        copied=null;render();notify(savedTip('已记入进度'));break;
      }
      case 'categories':filterCategories();break;
      case 'choose-category':chooseCategory();break;
      case 'history':openSheet('进度记录 · '+p.name,historyList(p,true));break;
      case 'record':record(p);break;
      case 'undoPhase':{
        if(!p.phase||p.stop||p.pending)break;
        if(!confirm('撤回「'+p.name+'」最近一次「'+p.phase+'」？原记录会转为备注，其他进展保留。'))break;
        state=await write({op:'undoPhase',id:p.id});
        choose(p.id);render();notify('已撤回误记，原记录已转为备注');break;
      }
      case 'edit':editor(p);break;
      case 'copy':await copyDraft(p.drafts[tab]||'');break;
      case 'progress':{
        const box=$('#details');box.hidden=!box.hidden;
        el.setAttribute('aria-expanded',String(!box.hidden));break;
      }
      case 'exit':if(confirm('退出这台手机上的采访台？'))await window.deskDisconnect();break;
    }
  }
  function click(e) {
    const el=e.target.closest('button[type=button]');
    if(!el||el.closest('#format-editor')||busy)return;
    if(el.closest('.revealed .person-row')){reveal(null);return;}
    if(el.dataset.do==='copy-progress'){
      const f=Object.fromEntries(new FormData($('form',sheet)));
      const peer=$('[name=intermediary]',sheet)?.selectedOptions[0]?.textContent;
      copyText([f.event,f.when,peer,f.via,f.note,f.next].filter(Boolean).join('\n')).catch(err=>notify(err.message,true));return;
    }
    if(el.dataset.do==='copy-edit'){(focusId?copyDraft:copyText)($('[name=body]',sheet).value).catch(err=>notify(err.message,true));return;}
    perform(()=>act(el));
  }
  app.addEventListener('click',click);
  sheet.addEventListener('click',click);
  // Keep the actual editor, scroll position and active tab on a bfcache return.
  // When no sheet is open, reconcile against the same project before re-rendering.
  window.deskResume=()=>{
    if(!state||busy||sheet.open||libraryEditor||window.deskField.active()||document.querySelector('dialog[open]'))return;
    const y=window.scrollY;
    perform(async()=>{await reload();window.scrollTo(0,y)});
  };
  (async()=>{
    await window.deskReady;
    window.deskLook?.mount();
    app.innerHTML=top()+'<main><div class="empty" role="status">正在读取采访名单…</div></main>';
    try { await reload(); }
    catch (e) {
      app.innerHTML=top()+`<main><div class="empty"><h2>暂时无法读取采访名单</h2><p>${esc(e.message||'请检查连接。')}</p>${button('refresh','重新读取','refresh','outline')}</div></main>`;
    }
  })().catch(()=>{if($('#pairing').hidden)notify('请重新连接采访台。',true)});
})();
