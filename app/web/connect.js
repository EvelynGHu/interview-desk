// Optional local transports live beside the existing remote phone pairing.
(() => {
  'use strict';
  const call=(action,fields={})=>request({op:'connect',action,...fields});
  const panel=()=>$('#connect-panel');
  const button=(act,label,cls='lite')=>`<button type="button" data-link="${act}" class="${cls}">${label}</button>`;
  const unsafe=()=>window.deskSticky?.dirty()||!data||busy||inFlight||pendingAI||editingBio||isDirty()||!!$('#format-editor');
  let active=false,session=null,last='',issue='',lan=false,watch,section='drive',refreshNeeded=false;
  const msg=(el,text)=>{if(el)el.textContent=text};
  const age=seconds=>seconds>60?Math.ceil(seconds/60)+' 分钟':seconds+' 秒';
  function status(){
    const el=$('#connect-access');
    if(!el)return;
    el.classList.toggle('connected',!!session||lan);
    el.classList.toggle('attention',!!issue||refreshNeeded);
    el.title='设备同步 · '+(issue||(refreshNeeded?'请刷新查看新记录':[session?'网盘已解锁':'',lan?'同一 Wi-Fi 已开启':''].filter(Boolean).join(' · ')||'我的网盘和同一 Wi-Fi'));
  }
  let refreshing=false;
  async function refresh(){
    if(refreshing||!refreshNeeded||unsafe()||modal.open||document.activeElement?.matches('input,select,textarea'))return;
    const before=data,id=who,mode=tab;
    refreshing=true;
    const ok=await reload(before.project,true,()=>!unsafe()&&!modal.open&&data===before&&id===who&&mode===tab&&
      !document.activeElement?.matches('input,select,textarea')).finally(()=>{refreshing=false});
    if(ok){refreshNeeded=false;status()}
  }
  function guard(root,mode){
    return root===panel()&&modal.open&&section===mode;
  }
  async function preview(password,folder,background){
    const read=await call('cloudRead');
    if(read.folder!==folder)throw Error('同步文件夹已变更。请重新选择并解锁。');
    const files=[];
    for(const entry of read.files){
      const payload=await deskEnvelope.open(entry.blob,password);
      if(entry.mobile?!payload.base:!Array.isArray(payload.seen))throw Error('电脑和手机文件不匹配，请检查文件名。');
      files.push({...payload,id:entry.id});
    }
    if(background&&!files.length)throw Error('没有找到上次使用的网盘文件，请检查网盘状态。');
    const plan=await call('cloudMerge',{ticket:read.ticket,files});
    if(!files.length&&!plan.needsWrite)throw Error('请先创建一个选题，或等网盘下载 InterviewDesk.idesk。');
    return {...plan,first:!files.length};
  }
  async function commit(plan,password){
    const blob=plan.needsWrite?await deskEnvelope.seal({snapshot:plan.snapshot,seen:plan.seen},password):'';
    const result=await call('cloudCommit',{ticket:plan.ticket,blob});
    if(result.localChanged)refreshNeeded=true;
    last=new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'});
    issue='';
    status();
    return result;
  }
  async function automatic(){
    if(!session?.auto||active||unsafe()||modal.open)return;
    const current=session;
    active=true;
    try{
      if(refreshNeeded){await refresh();return}
      const plan=await preview(current.password,current.folder,true);
      if(session!==current||unsafe()||modal.open)return;
      await commit(plan,current.password);
      if(refreshNeeded)await refresh();
    }catch(e){
      session=null;issue=e.message;
      notify('网盘同步已暂停。'+issue,5500);
    }finally{active=false;status()}
  }
  async function drive(root){
    const {folder}=await call('cloudStatus');
    if(!guard(root,'drive'))return;
    if(session?.folder!==folder)session=null;
    const target=$('#link-content');
    target.innerHTML=`<p>选择网盘客户端已同步到这台电脑的专用文件夹。先看合并结果，再决定是否写入。</p>
      <p class="hint">范围包含所有选题、联系方式、采访记录和私人笔记。原件留在电脑，网盘只保存加密文件。</p>
      <label for="drive-folder">同步文件夹</label>
      <div class="link-row"><input type="text" autocomplete="off" id="drive-folder" placeholder="输入完整路径或选择文件夹" value="${esc(folder)}">${button('pick','选择…')}</div>
      ${session?`<div class="link-note">本次已解锁 · ${session.auto?'每分钟自动检查':'手动同步'} · 上次检查 ${esc(last)}</div>`:
      `<label>同步口令<input type="password" autocomplete="off" id="drive-secret" maxlength="512" placeholder="至少 12 个字符，请单独保管"></label>
       <p class="hint">首次使用请设置新口令，其他设备输入相同口令。关闭窗口后要重新解锁。口令丢失无法恢复网盘副本。</p>`}
      <label class="check"><input type="checkbox" id="drive-auto" ${session?.auto?'checked':''}>本次打开期间，每分钟自动同步</label>
      <div id="link-plan"></div>
      <div class="actions">
        ${folder?button('unlink','停用网盘','btn'):''}${session?button('lock','锁定','lite'):''}
        ${button('preview',session?'立即同步':'预览同步','main')}
      </div>
      <details><summary>手机如何通过网盘打开？</summary>
        <p>按仓库里的说明自行开启 GitHub Pages，在手机上打开网盘页，选择 InterviewDesk.idesk。修改后点「存回网盘」，把新文件保存到同一文件夹，电脑下次同步会合并。</p>
        ${button('guide','查看开通说明 ↗','btn')}
      </details>`;
    if(session)$('#drive-folder').readOnly=true;
    msg($('#error'),issue);
    target.oninput=e=>{
      if(e.target.id!=='drive-repeat'&&e.target.id!=='drive-auto'){
        $('#link-plan').replaceChildren();
        msg($('[data-link="preview"]'),'预览同步');
        root.nextPlan=null;
      }
    };
  }
  async function sync(root){
    const path=$('#drive-folder').value.trim(),pass=session?.password||$('#drive-secret')?.value;
    const auto=$('#drive-auto').checked;
    if(!path)throw Error('请先选择一个同步文件夹。');
    if(!pass||pass.trim().length<12)throw Error('请设置至少 12 个字符的同步口令。');
    let plan=root.nextPlan;
    if(plan?.first&&$('#drive-repeat')?.value!==pass)throw Error('两次口令不一致，请重新确认。');
    if(!plan){
      const {folder}=await call('cloudSet',{folder:path});
      if(!guard(root,'drive'))return;
      plan=await preview(pass,folder,false);
      if(!guard(root,'drive'))return;
      plan.folder=folder;
      if(!session||plan.localChanged||plan.first){
        root.nextPlan=plan;
        $('#link-plan').innerHTML=`<div class="link-note">合并后共 ${plan.snapshot.projects.length} 个选题。${plan.localChanged?'将更新本机资料。':'本机资料没有变化。'}${plan.needsWrite?'将写入网盘加密文件。':'网盘文件无需改动。'}</div>${plan.first?'<label>首次创建网盘文件，请再次输入同步口令<input type="password" id="drive-repeat" autocomplete="off" maxlength="512"></label>':''}`;
        msg($('[data-link="preview"]'),plan.first?'确认创建':'确认同步');
        $('#drive-repeat')?.focus();
        return;
      }
    }
    if(!guard(root,'drive'))return;
    root.nextPlan=null;
    const result=await commit(plan,pass);
    session={password:pass,folder:plan.folder,auto};
    if(guard(root,'drive')){
      await drive(root);
      if(guard(root,'drive'))msg($('#link-state'),result.written?'已写入同步文件夹，等网盘客户端完成上传。':result.localChanged?'已合并手机或其他电脑的更新。':'已检查，两端一致。');
    }
  }
  async function wifi(root,action='lanStatus',address=''){
    const info=await call(action,{address});
    lan=info.running;status();
    if(!guard(root,'wifi'))return;
    const value=info.running?info.address:address;
    $('#link-content').innerHTML=`<p>手机和电脑连同一个私人 Wi-Fi，保持采访台运行。扫码后可以查看和编辑全部选题。</p>
      <p class="link-warning">局域网使用 HTTP 明文传输。仅在可信网络开启，勿在公共或访客 Wi-Fi 下使用。</p>
      ${info.running?`<div class="link-note">${esc(value)} · ${info.paired?'手机已连接，剩余':'用手机相机扫码，有效期'} ${age(info.seconds)}</div>
        ${info.paired?'<p>手机修改直接存到这台电脑。点击顶栏刷新查看最新记录。</p>':`<img alt="一次性配对二维码" class="link-qr" src="${esc(info.qr)}">`}`:
        info.addresses.length?`<label>电脑的局域网地址<select id="lan-address">${opts(info.addresses,value)}</select></label>`:
        '<p>还没有找到局域网地址。请检查 Wi-Fi 连接和局域网权限。</p>'}
      <div class="actions">${info.running?button('stop','关闭访问','lite'):button('rescan','刷新地址','btn')}
      ${info.addresses.length?button('start',info.running?'换码并断开旧连接':'开启并生成二维码','main'):''}</div>
      <p class="hint">二维码 5 分钟内可用一次，配对最长 4 小时。退出电脑程序或关闭访问会断开手机。请勿转发二维码。</p>`;
    clearTimeout(watch);
    if(lan)watch=setTimeout(()=>{if(guard(root,'wifi')&&!active)operate(root,'rescan')},3000);
  }
  async function show(root,mode){
    section=mode;
    clearTimeout(watch);
    root.nextPlan=null;
    for(const el of root.querySelectorAll('.link-sections button'))el.setAttribute('aria-pressed',String(el.dataset.link===mode));
    $('#link-content').replaceChildren();
    if(mode==='wifi')await wifi(root);else await drive(root);
  }
  async function operate(root,action){
    if(active||root!==panel())return;
    active=true;
    msg($('#error'),'');msg($('#link-state'),action==='rescan'?'':'正在处理…');
    root.querySelectorAll('button,input,select').forEach(el=>el.disabled=true);
    try{
      if(['drive','wifi'].includes(action))await show(root,action);
      else if(action==='guide')await request({op:'open',url:'https://github.com/EvelynGHu/interview-desk/blob/main/connect/README.md'});
      else if(action==='start'||action==='stop'||action==='rescan'){
        clearTimeout(watch);
        await wifi(root,action==='start'?'lanStart':action==='stop'?'lanStop':'lanStatus',$('#lan-address')?.value||'');
      }else if(action==='pick'){
        if(session){session=null;await drive(root)}
        const chosen=await call('chooseFolder');
        if(chosen.folder&&guard(root,'drive')){
          $('#drive-folder').value=chosen.folder;
          $('#drive-folder').dispatchEvent(new Event('input',{bubbles:true}));
        }
      }else if(action==='preview')await sync(root);
      else if(action==='lock'||action==='unlink'){
        if(action==='unlink'&&!confirm('停用后会保留电脑原件和网盘文件。继续吗？'))return;
        session=null;issue='';last='';
        if(action==='unlink')await call('cloudSet',{folder:''});
        await drive(root);
      }
    }catch(e){
      if(root===panel())msg($('#error'),e.message);
      if(action==='preview'&&!root.nextPlan&&root===panel()){
        $('#link-plan')?.replaceChildren();
        msg($('[data-link="preview"]'),'重新预览');
      }
    }finally{
      active=false;status();
      if(root===panel()){
        root.querySelectorAll('button,input,select').forEach(el=>el.disabled=false);
        if($('#link-state').textContent==='正在处理…')msg($('#link-state'),'');
      }
    }
  }
  function open(event){
    event.stopPropagation();
    if(modal.open)return;
    if(unsafe()||active)return notify('请等当前操作完成并保存文字，再打开设备同步。');
    popup('设备同步',`<div id="connect-panel">
      <div class="link-sections">${button('drive','我的网盘','btn')}${button('wifi','同一 Wi-Fi','btn')}</div>
      <div id="link-content"></div><p role="status" id="link-state"></p>
    </div>`);
    const root=panel();
    root.onclick=e=>{
      e.stopPropagation();
      const el=e.target.closest('[data-link]');
      if(el&&!el.disabled)operate(root,el.dataset.link);
    };
    operate(root,section);
  }
  window.mountConnect=()=>{
    const target=$('#sync-tools');
    if(!target||$('#connect-access'))return;
    const btn=document.createElement('button');
    btn.className='btn';btn.id='connect-access';btn.type='button';
    btn.setAttribute('aria-label','设备同步');
    btn.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 18a5 5 0 0 1-.5-10A7 7 0 0 1 19 10a4 4 0 0 1 0 8h-2M12 21V11m-4 4 4-4 4 4"/></svg><span>设备同步</span>';
    btn.onclick=open;
    target.prepend(btn);status();
  };
  modal.addEventListener('close',()=>{clearTimeout(watch);refresh().catch(problem)});
  document.addEventListener('focusout',()=>{if(refreshNeeded)setTimeout(()=>refresh().catch(problem),150)});
  setInterval(automatic,60000);
})();
