// Local project preferences. Opening a project or toggling a switch never runs a search.
(() => {
  'use strict';
  let current, serial=0, expiry;
  const valid = () => current && current.project===data?.project;
  const finding = () => valid() && current.find;
  const watchTitle='按你在本机配置的定时任务检查已发且已关联的会话。打开可能标为已读。';
  function count(){
    return data.people.filter(p=>/^https:\/\/www\.xiaohongshu\.com\/chat\/[a-f0-9]{24}$/.test(p.thread||'')&&
      p.invite==='已发'&&p.group==='wait'&&!p.reply&&!p.stop&&!p.pending&&!p.time&&!p.phase&&p.drafts.roster!=='deferred').length;
  }
  function paint(){
    const root=$('#desk-assists');
    if(!root||!valid())return;
    const {find,watch,scheduled,until}=current;
    const row=(key,label,on,detail,title,disabled=false)=>
       '<button type="button" data-do="assist-'+key+'" role="switch" aria-label="'+label+'" aria-checked="'+on+'" '+
       'aria-describedby="assist-'+key+'-info" title="'+esc(title)+'" '+(disabled?'disabled':'')+'>'+
       '<i aria-hidden="true"></i><strong>'+label+'</strong><small id="assist-'+key+'-info">'+detail+'</small></button>';
    if(isManual()){
      clearTimeout(expiry);
      root.innerHTML='<div>'+row('find','手动找人',find,find?'':'小红书','用 Chrome 查询公开主页，手动选择并保存。')+
        (find?b('assist-start','搜索','search','find-once','搜索小红书公开主页'):'')+'</div>';
      return;
    }
    root.innerHTML='<div>'+row('find','帮我找人',find,find?'':'按需检索','开启后可以预览并确认一批公开网页检索。不会定时搜索或自动发信。')+
      (find?b('assist-start','找一批','right','find-once','预览找人要求'):'')+'</div>'+
      row('watch','盯回复',watch,scheduled?(watch?count()+' 人 · 每小时':'已暂停'):(until?'已到期':'未设任务'),
        scheduled?watchTitle:'需先为本选题安排查信时间。',!scheduled);
    clearTimeout(expiry);
    if(scheduled && until){
      const left=Date.parse(until)+3600000-Date.now();
      if(left>0&&left<2147483000)expiry=setTimeout(()=>mount(true),left+50);
    }
  }
  async function refresh(changes={}){
    const project=data.project, ticket=++serial;
    const res=await request({op:'assistSettings',project,...changes});
    if(ticket!==serial||project!==data.project||res.project!==project)return false;
    current=res;paint();return true;
  }
  function mount(force=false){
    if(!$('#desk-assists')){current=null;serial++;clearTimeout(expiry);return}
    if(!force&&valid()){paint();return}
    current=null;
    const root=$('#desk-assists');
    refresh().catch(()=>{
      if(root.isConnected)root.innerHTML=b('assist-retry','重试读取助手设置','refresh','btn');
    });
  }
  async function act(action){
    if(action==='assist-retry'){await refresh();return}
    if(!valid())throw Error('请先刷新助手设置。');
    if(action==='assist-start'){
      if(window.conversationRunning?.()||pendingAI)throw Error('请先等当前 AI 任务完成。');
      if(await refresh()&&finding())await deskRouting.open();
      else notify('请先在名单下方开启「帮我找人」。');
      return;
    }
    const key=action==='assist-find'?'find':'watch';
    if(key==='watch'&&!current.scheduled)return;
    const next=!current[key];
    if(!await refresh({[key]:next}))return;
    const button=$('[data-do='+action+']');
    button?.focus({preventScroll:true});
    if(isManual()&&key==='find'){notify(next?'点击「搜索」输入关键词，查看小红书公开结果。':'已关闭手动找人。');return}
    notify(key==='find'?(next?'点击「找一批」可预览要求，确认后才检索公开网页。':'已关闭本选题的候选人检索。'):
      current.watch?watchTitle:'已暂停本选题的后续检查。已发邀约和原进度都保留。',4800);
  }
  async function ensureFind(){
    if(!await refresh()||!finding())throw Error('本选题的「帮我找人」已关闭，请先在左侧开启。');
  }
  window.deskAssists={mount,act,finding,ensureFind};
})();
