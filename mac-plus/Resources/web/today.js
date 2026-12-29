// Read-only view of this topic's log. No date inferred from relative words,
// no duplicated task list, reminders, messages, or changes to a person's stage.
(()=>{
  'use strict';
  const active=p=>!!p&&!p.stop&&p.group!=='closed'&&p.drafts.roster!=='deferred';
  const needs=p=>p.asked||['待给访纲','核对访纲'].includes(p.label);
  const asDay=d=>d.getFullYear()*10000+(d.getMonth()+1)*100+d.getDate();
  // Only explicit calendar dates. Weekdays, missing years and unrecognised
  // time zones stay as written. Compare explicit offsets in the Mac's zone.
  function schedule(text){
    if(!text)return null;
    let raw=text.trim(),beijing=raw.includes('北京时间');
    if(beijing)raw=raw.replace('北京时间',' ').trim()+' +0800';
    const m=/^(\d{4})(?:[-/.]|年)(\d{1,2})(?:[-/.]|月)(\d{1,2})(?:日(?:\s*|T)|\s+|T|$)(?:(\d{1,2})[:：](\d{2})(?::(\d{2}))?\s*(Z|[+-]\d{2}:?\d{2})?)?$/.exec(raw);
    if(!m)return null;
    const [y,month,date,h,min,sec]=m.slice(1,7).map(x=>Number(x||0));
    const t=new Date(y,month-1,date,h,min,sec);
    if(asDay(t)!==y*10000+month*100+date||h>23||min>59||sec>59)return null;
    let local='';
    if(m[7]){
      const offset=m[7].replace(':','');
      const zone=offset==='Z'?0:(+offset.slice(1,3)*60 + +offset.slice(-2))*(offset[0]==='-'?-1:1);
      if(Math.abs(zone)>14*60||+offset.slice(-2)>59)return null;
      t.setTime(Date.UTC(y,month-1,date,h,min,sec)-zone*60000);
      if(t.getTimezoneOffset()!==-zone)local=t.toLocaleString('zh-CN',{month:'long',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
    }
    return {day:asDay(t),order:t.getTime(),local};
  }
  function group(p,appointment,today){
    if(appointment?.day===today)return 'today';
    if(p.pending||needs(p))return 'due';
    if(p.time)return appointment?.day<today?'past':'booked';
    if(p.group==='wait')return 'wait';
    if(p.phase&&['初访已完成','准备追访'].includes(p.label))return 'after';
    if(p.next||p.reply||p.label==='已联系')return 'decide';
    return 'later';
  }
  // A booked interview and an outline request are independent facts.
  const names={today:'今天的采访',due:'待处理',booked:'其他已约时间',decide:'等我决定',wait:'等对方',after:'采访之后',past:'已过约定日期 · 待核进展',later:'有空再做'};
  function agenda(now){
    const sections=Object.fromEntries(Object.keys(names).map(k=>[k,[]]));
    for(const p of data.people){
      if(!active(p))continue;
      const appointment=schedule(p.time),bucket=group(p,appointment,asDay(now));
      // Don't suggest that relay leads themselves need to be interviewed.
      if(bucket==='later'&&rosterOf(p)==='relays')continue;
      sections[bucket].push({p,appointment});
    }
    const fallback=Number.MAX_SAFE_INTEGER;
    for(const items of Object.values(sections))items.sort((a,b)=>
      Number(!!b.p.pending)-Number(!!a.p.pending)||
      (a.appointment?.order??fallback)-(b.appointment?.order??fallback)||
      Number(b.p.drafts.roster==='starred')-Number(a.p.drafts.roster==='starred'));
    return sections;
  }
  const target=p=>p.pending?'private':needs(p)?'outline':p.time?'outline':
    ['初访已完成','准备追访'].includes(p.label)?'interview':p.tab||'research';
  function row({p,appointment}){
    const label=p.pending?'发送待核实':p.label;
    const role=[rosterOf(p)==='relays'?'中间人':'',p.role].filter(Boolean).join(' · ');
    const note=p.pending?'先核实上次的发送结果。':p.next?'下一步 · '+p.next:'';
    const local=appointment?.local?'本机时间 '+appointment.local:'';
    const mode=target(p);
    const desc=mode==='interview'?'我的采访':tabs[mode]||tabs.research;
    return '<button type="button" class="today-person" data-do="today-open" data-id="'+esc(p.id)+'">'+
      '<span class="today-name"><strong>'+esc(p.name)+'</strong><small>'+esc(role)+'</small></span>'+
      '<span class="today-detail"><span>'+esc([p.time,label].filter(Boolean).join(' · '))+'</span>'+
      [local,note].filter(Boolean).map(t=>'<small>'+esc(t)+'</small>').join('')+'</span><span class="today-link">'+esc(desc)+ic('right',13)+'</span></button>';
  }
  function show(){
    const now=new Date(),sections=agenda(now);
    const date=now.toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'short'});
    let body='<p class="today-heading">'+esc(data.title||data.project)+'</p>';
    if(!sections.today.length)body+='<p class="hint">今天暂无明确日期的采访。</p>';
    if(sections.booked.some(item=>!item.appointment))body+='<p class="hint">按本机日期分组，缺少年月日等信息的约定保留原文。</p>';
    for(const [key,items] of Object.entries(sections)){
      if(!items.length)continue;
      const fold=['later','wait'].includes(key);
      body+='<details data-today="'+key+'"'+(fold?'':' open')+'><summary>'+names[key]+' <span>'+items.length+'</span></summary>'+
        items.map(row).join('')+'</details>';
    }
    if(!Object.values(sections).some(rows=>rows.length))body+='<p class="hint">当前选题暂无要跟进的事项。</p>';
    popup('今日 · '+date,body,'',null,true);
    modal.classList.add('today-sheet');modal.dataset.todayProject=data.project;modal.scrollTop=0;
  }
  function act(a,el){
    if(a==='today'){if(data.project)show();return}
    if(!modal.open||!el.isConnected||!el.closest('.today-sheet')||modal.dataset.todayProject!==data.project)return;
    const p=data.people.find(p=>p.id===el.dataset.id);
    if(!active(p))throw Error('这条进展已变化，请重新打开「今日」。');
    dismiss(true);
    search='';category='';$('#search').value='';
    const to=target(p);
    pick(p.id,to==='interview'?'research':to);
    if(to==='interview'||to==='research')bioMode=to;
    facets();list();view();
    $('#groups .person.active')?.scrollIntoView({block:'nearest'});
    $('#work .tabs .active')?.focus({preventScroll:true});
  }
  // Keep a person's current next step visible without opening full history.
  function next(p){
    $('#today-next')?.remove();
    if(!active(p)||(!p.next&&!p.pending&&!needs(p)))return;
    const prompt=p.pending?'先核实上次的发送结果。':p.next||p.task||p.label;
    const line=document.createElement('div');
    line.id='today-next';
    const strong=document.createElement('strong');
    strong.textContent=p.pending?'待核实':p.next?'下一步':p.label;
    line.append(strong,document.createTextNode(prompt));
    $('#context').prepend(line);
  }
  function searchKey(e){
    if(e.key!=='Enter'||e.isComposing||e.keyCode===229||e.altKey||e.metaKey||e.ctrlKey||e.shiftKey||
      !search.trim()||busy||modal.open)return;
    e.preventDefault();
    const hits=document.querySelectorAll('#groups .person');
    if(hits.length===1){
      const button=hits[0];
      button.focus({preventScroll:true});
      if(button.dataset.person!==who)button.click();
    }
  }
  function paint(){
    const btn=$('#today');
    if(btn){
      const calendar='<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-13 5h4"/></svg>';
      const summary=new Date().toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'short'});
      btn.innerHTML=calendar+'今日<small>'+esc(summary)+'</small>'+ic('right',13);
    }
    const hint=$('#search-owner'),p=person();
    const filtered=!!(search.trim()||category);
    const offscreen=filtered&&p&&!$('#groups .person.active');
    hint.hidden=!offscreen;
    hint.textContent='';
    if(offscreen){
      const owner=document.createElement('span');
      owner.textContent='仍在查看 '+p.name;
      owner.title=owner.textContent;hint.append(owner);
      if(search.trim()&&document.querySelectorAll('#groups .person').length===1){
        const link=document.createElement('span');
        link.textContent='回车切换';hint.append(link);
      }
    }
  }
  window.addEventListener('focus',()=>{if($('#today'))paint()});
  window.deskToday=Object.freeze({active,paint,next,act,searchKey});
})();
