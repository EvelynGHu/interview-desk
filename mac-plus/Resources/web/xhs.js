// This page talks only to the local native bridge. Never embed a remote page here.
(() => {
  'use strict';
  const chat = /^https:\/\/www\.xiaohongshu\.com\/chat\/[a-f0-9]{24}$/;
  const linked = p => chat.test(p.thread || '');
  const pendingLog = new Set();
  const key = p => JSON.stringify([data.project,p.id]);
  function sourceURLs(value) {
    const urls = [];
    for (const raw of String(value||'').match(/https?:\/\/[^\s<>"'【】「」《》、，。！？；：…（）()\]\\]+/gi)||[]) {
      try {
        const url = new URL(raw.replace(/[,.;!]+$/,''));
        if (url.username || url.password || url.port || url.href.length>4096) continue;
        const path = url.pathname.replace(/\/$/,'');
        if (['xhslink.com','www.xhslink.com'].includes(url.hostname)) {
          if(!/^\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+$/.test(path))continue;
        } else {
          if (!['www.xiaohongshu.com','xiaohongshu.com'].includes(url.hostname) ||
              !/^\/(?:user\/profile|chat|explore|discovery\/item)\/[a-f0-9]{24}$/.test(path))continue;
          url.hostname='www.xiaohongshu.com';
          if(path.startsWith('/chat/'))url.search='';
        }
        url.protocol='https:';
        url.pathname=path;
        url.hash='';
        urls.push(url.href);
      } catch {}
    }
    return [...new Set(urls)];
  }
  function accounts(p) {
    return sourceURLs([p.drafts.channel,p.via].join('\n'))
      .filter(u=>/^https:\/\/www\.xiaohongshu\.com\/(chat|user\/profile)\//.test(u));
  }
  function targets(p) {
    if(linked(p))return [p.thread];
    const saved=accounts(p);
    if(saved.length)return saved;
    return sourceURLs([p.drafts.channel,p.via,p.note,...p.history.filter(h=>h.event==='候选').map(h=>h.note)].join('\n'));
  }
  const candidate = p => !!(linked(p)||/小红书/.test([p.via,p.drafts.channel].join(' '))||targets(p).length);
  function blocked(p) {
    return !!((p.thread&&!linked(p))||p.stop||p.pending||p.phase||p.reply||p.time||p.follow||p.checks?.['邀约']||p.outline==='已发'||
      ['已发','已请代转'].includes(p.invite)||p.drafts.roster==='deferred'||pendingLog.has(key(p)));
  }
  function bar(p) {
    const open = candidate(p) && !blocked(p);
    const assistLabel = open ? '起草邀约' : '交给助手';
    const copy = p.stop?'':b('copy','复制邀约','copy',open?'lite':'main');
    const entry = open ? b('xhs-review','小红书约访','next','main') : '';
    return '<div class="bar xhs-tools">'+(isManual()?'':b('assist',assistLabel,'spark','btn'))+'<div class="fill"></div>'+copy+entry+'</div>';
  }
  function hint(p,text) {
    const el=$('#under');
    if(p.stop||!candidate(p))return;
    if(p.pending){
      el.textContent='发送结果待核实。请先查看原会话，再到「记进展」确认是否已发。';return;
    }
    if(pendingLog.has(key(p)) && p.invite!=='已发'){
      el.textContent=linked(p)?'请先核对原会话，确认已发后到「记进展」补记，勿重发。':
        '发送记录待核。请先核对原会话，再点「关联已发会话」补记，勿重复发送。';return;
    }
    if(blocked(p)){
      if(linked(p))el.textContent='已关联小红书会话，请在右侧查看原消息。';
      return;
    }
    el.textContent=text.trim()?'点「小红书约访」预览，确认后通过 Chrome 发送。':isManual()?'写好邀约后点「小红书约访」预览。':'点「小红书约访」可先请 AI 起草，审核后再发。';
  }
  function mount(p) {
    if(!linked(p)){
      if(!p.thread && !p.stop && !p.pending && !p.reply && !p.phase && !p.time &&
         p.invite!=='已请代转' && p.drafts.roster!=='deferred' && candidate(p)){
        $('#context .action').insertAdjacentHTML('afterend','<div class="xhs-thread">'+
          b('xhs-bind','关联已发会话','arrow','btn','已在小红书发出邀约？关联原对话，避免重复发送')+(p.invite==='已发'?'<span>待关联</span>':'')+'</div>');
      }
      return;
    }
    const label=p.stop || (p.drafts.roster==='deferred' && '暂不考虑') || (p.pending && '待核实') || p.reply ||
      (p.phase && p.label) || (p.invite==='已发'&&p.group==='wait'?'等回复':'已关联');
    const anchor=$('#context .action');
    anchor.insertAdjacentHTML('afterend','<div class="xhs-thread">'+
      b('xhs-view','小红书会话','arrow','btn','在 Chrome 查看 '+p.name+' 的小红书会话')+
      b('xhs-probe','检查连接','','btn','只读检查 Chrome 与当前会话，不发送消息')+'<span title="采访台本地进度">'+esc(label)+'</span></div>');
  }
  async function current(snapshot,p,body) {
    const latest=await request({op:'plan',project:snapshot.project});
    if(data!==snapshot || latest.rev!==snapshot.rev || (latest.project&&latest.project!==snapshot.project) ||
        who!==p.id || person()!==p || tab!=='invite' || inFlight || pendingAI ||
        blocked(p)||isDirty()||body!==p.drafts.invite)throw Error('邀约或进度已有变化，请刷新后重新核对。');
  }
  function assertTarget(p,url){
    const uid=direct(url);
    const peerLinks=accounts(p);
    if(peerLinks.length && (!uid||!peerLinks.some(u=>new URL(u).pathname.endsWith('/'+uid))))
      throw Error('请用已保存在联系渠道里的本人主页或对应的会话，避免发错人。');
    if(!uid)throw Error('请填写本人主页或原会话地址。');
    const thread=threadURL(uid);
    if(linked(p)&&p.thread!==thread)throw Error('链接与已关联的会话不一致，请核对收件人。');
    const existing=data.people.find(x=>x.id!==p.id&&x.thread===thread);
    if(existing)throw Error('此会话已经关联「'+existing.name+'」，请查原记录，避免重复邀约。');
  }
  async function open(action) {
    const p=person();
    if(!p)return;
    if(action==='xhs-bind'){
      const snapshot=data;
      popup('关联已发会话 · '+p.name,
        '<p class="hint">仅用于已经发出的小红书邀约。打开电脑端的原聊天，复制浏览器地址栏里的链接。此操作不会发消息。</p>'+
        field('小红书会话链接','thread','https://www.xiaohongshu.com/chat/…',true,4096)+
        '<label class="xhs-ack"><input type="checkbox" name="checked" required>我已在原对话核对收件人和发出的邀约'+
        (p.invite==='已发'?'，只补关联。':'，确认登记为已发。')+'</label>',
        '确认关联',async f=>{
          const urls=sourceURLs(f.thread);
          if(!f.checked||urls.length!==1||!chat.test(urls[0]))throw Error('请填写原聊天的完整链接并核实发送记录。');
          if(data!==snapshot||who!==p.id||isDirty())throw Error('当前记录有更新，请先核对。');
          assertTarget(p,urls[0]);
          const d=await write({op:'xhsBind',id:p.id,thread:urls[0],confirm:true});
          pendingLog.delete(key(p));adopt(d,p.id,'invite');notify('已关联原会话，没有发送消息。');
        });
      return;
    }
    if(action==='xhs-probe'&&linked(p)){
      notify('正在只读检查 Chrome，仅核对账号和会话…',5000);
      const state=await request({op:'xhsProbe',project:data.project,id:p.id,thread:p.thread});
      if(state.connected)notify(state.reason,4400);
      else {
        popup('检查小红书连接','<p class="hint">'+esc(state.reason)+'</p>'+toolsFor(state.code,p.thread));
        wireTools(p.thread);
      }
      return;
    }
    if(action==='xhs-view'){
      if(!linked(p))return;
      await request({op:'openChrome',url:p.thread});
      return;
    }
    if(action!=='xhs-review'||tab!=='invite'||blocked(p))return;
    const body=p.drafts.invite || '';
    if(!body.trim()){
      if(isManual()){notify('请先填写邀约正文。');$('#draft .lib-body')?.focus();return}
      if(window.conversationRunning?.())throw Error('请先等「追问 AI」完成，再起草邀约。');
      assist('xhs');return;
    }
    review(p,body);
  }
  const direct = url => url.match(/^https:\/\/www\.xiaohongshu\.com\/(?:chat|user\/profile)\/([a-f0-9]{24})(?:\?|$)/)?.[1];
  const threadURL = uid => 'https://www.xiaohongshu.com/chat/'+uid;
  function recipient(p,value){
    const urls=sourceURLs(value);
    if(urls.length!==1||!direct(urls[0]))
      throw Error('请从 Chrome 复制本人的小红书主页或会话地址。短链和笔记不能确定收件人。');
    assertTarget(p,urls[0]);
    return threadURL(direct(urls[0]));
  }
  // These are ordinary buttons, never submit controls. In particular a form
  // submission (including an implicit Return) cannot reach xhsDispatch.
  function control(id,label,css='lite'){
    return '<button id="xhs-'+id+'" class="'+css+'" type="button">'+esc(label)+'</button>';
  }
  function localClick(button,fn){
    button.onclick=async event=>{
      event.preventDefault();
      event.stopPropagation();
      if(busy||!modal.open||button.disabled||!button.isConnected)return;
      try{await fn(event)}catch(err){problem(err)}
    };
  }
  function toolsFor(code,thread){
    const setup=code==='offline'?control('setup','显示扩展文件夹'):'';
    const view=chat.test(thread)?control('chat','在 Chrome 核对会话'):'';
    return '<div class="actions xhs-actions">'+setup+view+b('cancel','关闭','','main')+'</div>';
  }
  function wireTools(thread){
    const setup=$('#xhs-setup'),chatButton=$('#xhs-chat');
    if(setup)localClick(setup,()=>request({op:'xhsSetup'}));
    if(chatButton&&chat.test(thread))localClick(chatButton,()=>request({op:'openChrome',url:thread}));
  }
  function showResult(p,result,thread,updated,storedPending){
    const sent=result.status==='sent',pending=result.status!=='not_sent'&&!sent;
    const steps={
      offline:'打开 Chrome 并启用采访台扩展，再用「检查连接」确认。',
      login:'请在 Chrome 登录小红书，核对登录账号。',
      verify:'请在 Chrome 完成小红书验证，再核对原会话。',
      account:'请切换至用于采访的小红书账号，再核对原会话。',
      existing:'请先查看已有对话。如果邀约已发，使用「关联已发会话」补记，勿重复发送。',
      target:'请核实收件人，在「联系渠道」中更正小红书主页。',
      draft:'请检查 Chrome 会话里保留的草稿，核对后自行处理。',
      blocked:'请检查小红书私信限制和采访台进展，勿重复尝试。',
      stale:'请核对最新资料和邀约正文。'
    };
    const heading=sent?'已发送，本地记录待核对':pending?'发送结果待核实':'未发送';
    const help=sent?'请刷新进度，核对原会话。若仍未记录，请补记已发，勿重复发送。':
      pending?'不要重发。请在 Chrome 查看原会话。'+(storedPending?
      '在「记进展」里按实际情况选「我已发出邀约」或「已核实上次未发出」。':
      '请刷新进度，确认已发后再补记。'):
      (steps[result.code]||'请核对原会话及本地进展。')+(!updated?' 请先刷新本地记录。':'');
    popup(heading+' · '+p.name,
      (result.reason?'<p class="xhs-reason">'+esc(result.reason)+'</p>':'')+
      '<p class="hint">'+esc(help)+' 采访台不会自动重试。</p>'+toolsFor(result.code,thread));
    wireTools(thread);
  }
  async function dispatch(snapshot,p,body,thread){
    const lockKey=key(p);
    let result,requested=false;
    try{
      await current(snapshot,p,body);
      if(!modal.open)return;
      assertTarget(p,thread);
      pendingLog.add(lockKey);
      requested=true;
      result=await request({op:'xhsDispatch',project:snapshot.project,rev:snapshot.rev,id:p.id,thread,body,confirm:true});
    }catch(err){
      // A transport failure after handing off could mean the receipt was lost.
      result={status:requested?'pending':'not_sent',reason:err.message,code:requested?'unknown':'stale'};
    }
    if(result.status==='not_sent')pendingLog.delete(lockKey);
    let updated=false,registered=false,storedPending=false;
    try{
      const latest=await request({op:'state',project:snapshot.project});
      if(latest.project===snapshot.project&&data===snapshot&&who===p.id&&!isDirty()){
        const row=latest.people.find(x=>x.id===p.id);
        registered=row?.thread===thread&&row.invite==='已发';
        storedPending=!!row?.pending;
        if(registered||storedPending)pendingLog.delete(lockKey);
        if(storedPending&&result.status==='not_sent')result={...result,status:'pending'};
        adopt(latest,p.id,'invite');
        updated=true;
      }
    }catch{ /* Leave the local send lock intact if a receipt is missing. */ }
    if(!updated&&data===snapshot&&who===p.id&&!isDirty())view();
    if(registered&&updated){
      dismiss(true);
      notify('「'+p.name+'」的小红书邀约已发，已关联会话。',4000);
    }else{
      showResult(p,result,thread,updated,storedPending);
    }
    if(updated&&requested&&(registered||storedPending))window.queuePhoneSync?.();
  }
  function review(p,body){
    const snapshot=data;
    const urls=[...new Map(targets(p).filter(direct).map(u=>[direct(u),u.split('?')[0]])).values()];
    const initial=urls.length===1?urls[0]:'';
    const choices=urls.length>1?'<div class="xhs-links">'+urls.map((url,i)=>
      '<button type="button" data-choice="'+i+'">'+ic('arrow',13)+'<span>'+esc(url)+'</span></button>').join('')+'</div>':'';
    const identity=[p.role,p.via].filter(s=>s&&!s.includes('://')&&s.length<=70).join('　·　');
    const fixed=accounts(p).length>0&&urls.length===1;
    const form=(identity?'<p class="hint">'+esc(identity)+'</p>':'')+
      '<label>收件人主页或会话<input type="text" name="link" autocomplete="off" spellcheck="false" maxlength="8192" '+
      'aria-describedby="xhs-target" value="'+esc(initial)+'" placeholder="粘贴本人主页或会话链接" '+(fixed?'readonly':'')+'></label>'+choices+
      '<p class="hint" role="status" id="xhs-target"></p>'+
      '<div class="xhs-preview-title"><b>邀约正文</b><small>'+[...body.trim()].length+' 字</small></div>'+
      '<div class="preview xhs-preview" tabindex="0">'+esc(body)+'</div>'+
      '<p class="hint">请核对收件人和正文。确认后将通过 Chrome 已登录的小红书账号直接发送。</p>'+
      '<p class="hint" id="xhs-status" role="status"></p>'+
      '<div class="actions xhs-actions">'+control('check','检查连接','btn')+
      '<div class="fill"></div>'+b('cancel','返回修改','','lite')+control('send','确认发送','main')+'</div>';
    popup('预览小红书邀约 · '+p.name,form,'',null,true);
    const input=modal.querySelector('[name=link]'),status=$('#xhs-status'),target=$('#xhs-target');
    const check=$('#xhs-check'),send=$('#xhs-send');
    let checking=false,locked=false;
    function validate(){
      let thread='';
      try{
        thread=recipient(p,input.value);
        target.textContent='目标账号 ID　'+direct(thread)+(fixed?'　如有误，请返回「联系渠道」更正。':'');
      }catch(err){target.textContent=err.message}
      target.classList.toggle('xhs-warning',!thread);
      send.disabled=!thread||checking||locked;
      return thread;
    }
    send.onkeydown=e=>{if(e.key==='Enter')e.preventDefault()};
    input.oninput=validate;
    validate();
    modal.querySelectorAll('[data-choice]').forEach(btn=>localClick(btn,()=>{
      input.value=urls[+btn.dataset.choice];validate();input.focus();
    }));
    localClick(check,async()=>{
      checking=true;check.disabled=true;validate();status.textContent='正在检查 Chrome 连接…';
      try{
        const state=await request({op:'xhsStatus'});
        if(!status.isConnected)return;
        status.textContent=state.reason||(state.connected?'Chrome 扩展已连接。':'Chrome 扩展尚未连接。');
        if(!state.connected){
          status.insertAdjacentHTML('beforeend',control('setup','显示扩展文件夹','btn'));
          wireTools('');
        }
      }catch(err){
        if(status.isConnected)status.textContent=err.message||'未能检查连接，请先确认扩展已启用。';
      }finally{
        checking=false;check.disabled=false;validate();
      }
    });
    localClick(send,async event=>{
      if(!event.isTrusted||event.detail!==1||locked||checking)return;
      const thread=validate();
      if(!thread)return;
      locked=true;
      busy=true;
      const hold=e=>{e.preventDefault();e.stopImmediatePropagation()};
      modal.addEventListener('cancel',hold,true);
      modal.querySelectorAll('button,input').forEach(el=>{el.disabled=true});
      send.textContent='正在发送…';
      status.textContent='正在核对收件人和发送结果，请勿重复操作。';
      modal.dataset.change='1';signal();
      try{await dispatch(snapshot,p,body,thread)}
      finally{
        modal.removeEventListener('cancel',hold,true);
        busy=false;
        modal.dataset.change='0';signal();
        if(send.isConnected){
          modal.querySelectorAll('[data-do=cancel]').forEach(btn=>{btn.disabled=false});
          send.textContent='请核对会话';
        }
      }
    });
  }
  // Refresh the local log only. The scheduled check is separate from this view.
  let refreshing=false;
  const idle=()=>!!data?.project&&!document.hidden&&!busy&&!inFlight&&!pendingAI&&!editingBio&&
    !menuAnchor&&!modal.open&&!$('#library')&&!$('#deep')&&!$('#appearance')?.open&&!$('#format-editor')&&
    !isDirty()&&!window.conversationRunning?.()&&!window.conversationDirty?.()&&!window.deskSticky?.dirty()&&
    !window.deskFormat?.dirty()&&tab!=='chat'&&!document.activeElement?.matches('textarea,input,select,[contenteditable]')&&
    !window.getSelection()?.toString();
  async function refresh() {
    if(refreshing||!idle())return;
    const before=data,id=who,mode=tab,scope=category,section=bioMode;
    const unchanged=()=>idle()&&data===before&&id===who&&mode===tab&&scope===category&&section===bioMode;
    refreshing=true;
    try{
      const latest=await request({op:'plan',project:before.project});
      if(latest.rev===before.rev||!unchanged())return;
      const d=await request({op:'state',project:before.project});
      if(!unchanged()||d.project!==before.project)return;
      const prior=new Map(before.people.map(x=>[x.id,x]));
      const changed=d.people.some(x=>linked(x)&&JSON.stringify(x.history)!==JSON.stringify(prior.get(x.id)?.history));
      const added=d.people.some(x=>!prior.has(x.id)&&candidate(x));
      if(!changed&&!added)return;
      const positions=['#groups','#work','#editor','#context','#bio'].map(sel=>[sel,$(sel)?.scrollTop]);
      adopt(d,id,mode);
      for(const [sel,top] of positions)if(top&&$(sel))$(sel).scrollTop=top;
    }catch{ /* Explicit refresh reports errors without interrupting typing. */ }
    finally{refreshing=false}
  }
  window.addEventListener('focus',refresh);
  document.addEventListener('visibilitychange',refresh);
  setInterval(refresh,120000);
  window.deskXHS={bar,hint,mount,open,candidate};
})();
