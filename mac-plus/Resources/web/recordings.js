'use strict';
// Keep the picker and results scoped to a single person, even when the worker outlives the dialog.
(()=>{
  const models={...window.deskRouting?.labels,codex:'GPT（Codex）',claude:'Claude Code',none:'只转写，先不整理'};
  const providers=Object.keys(models).filter(k=>k!=='none');
  const manual=()=>window.deskRouting?.manual?.()||false;
  const preferred=()=>{
    const choice=window.deskRouting?.preferred?.('recording')||'codex';
    return manual()||!Object.hasOwn(models,choice)?'none':choice;
  };
  const engines={local:'本机 Whisper',xfyun:'讯飞 · 中英文版',text:'已有转写稿'};
  const newID=()=>{
    if(crypto.randomUUID)return crypto.randomUUID();
    const bytes=crypto.getRandomValues(new Uint8Array(16));
    bytes[6]=bytes[6]&15|64;bytes[8]=bytes[8]&63|128;
    return Array.from(bytes,(v,i)=>([4,6,8,10].includes(i)?'-':'')+v.toString(16).padStart(2,'0')).join('');
  };
  const stages={upload:'正在转换并上传到讯飞',waiting:'讯飞正在转写',local:'Whisper 正在本机转写',writing:'正在整理采访',ready:'已完成',paused:'已暂停'};
  const btn=(a,title,cls='btn',icon='',disabled=false)=>'<button type="button" data-rec="'+a+'" class="'+cls+'" '+(disabled?'disabled':'')+'>'+(icon?ic(icon):'')+esc(title)+'</button>';
  const when=j=>j.created.slice(0,16).replace('T',' ');
  function modelSelect(choice,allowNone=true,paste=false){
    const items=allowNone?[...providers,'none']:providers;
    if(!items.includes(choice))choice=allowNone?'none':'';
    if(!choice)items.unshift('');
    return select('整理方式','provider',items,choice,{...models,'':'选择整理模型',none:paste?'只保存，不整理':models.none});
  }
  const bytes=n=>n<1048576?Math.ceil(n/1024)+' KB':(n/1048576).toFixed(1)+' MB';
  const pending=j=>['upload','waiting','local','writing'].includes(j.state);
  window.openRecordings=async()=>{
    const context={project:data.project,id:who,name:person().name};
    const send=(action,fields={})=>request({op:'recording',...context,action,...fields});
    popup((manual()?'转写稿':'录音转写/整理')+' · '+context.name,'<div id="audio-desk">正在读取本机记录…</div>','',null,true);
    modal.classList.add('rec-modal');
    const box=$('#audio-desk');
    const active=()=>modal.open&&box.isConnected&&context.project===data.project&&who===context.id&&person()?.name===context.name;
    const within=s=>box.querySelector(s);
    let index,chosen,engine,model=preferred(),item,view='',locked=false,timer;
    let pasted='',current='',sending=false,dropTarget='';
    function retryOptions(){
      if(manual()||!item||!['local','xfyun'].includes(item.engine))return;
      engine=item.engine;
      if(Object.hasOwn(models,item.provider))model=item.provider;
    }
    function useRecording(file){
      retryOptions();
      chosen=file;
      newTask();
    }
    function onDrop({detail}){
      if(manual()||!active()||!dropTarget||detail?.target!==dropTarget)return;
      box.classList.toggle('rec-dragging',detail.phase==='enter');
      if(detail.phase!=='drop'||sending||locked)return;
      const file=detail.file;
      if(!file?.ok){problem(Error(file?.error||'无法读取录音，请点击选择文件。'));return}
      useRecording(file);
    }
    if(!manual())window.addEventListener('desk-recording-drop',onDrop);
    function dirty(value){modal.dataset.change=value?'1':'0';signal()}
    function replace(html){
      if(!active())return;
      clearTimeout(timer);
      box.innerHTML=html;$('#error').textContent='';
      box.classList.remove('rec-dragging');
      // A delayed native drag must not land on a different person or task.
      if(dropTarget||within('.rec-file')){
        dropTarget=within('.rec-file')?newID():'';
        send('dropTarget',{token:dropTarget}).catch(()=>{if(active())problem(Error('拖入录音暂不可用，请点击选择文件。'))});
      }
      modal.scrollTop=0;
      dirty(false);
    }
    const note=text=>'<p class="hint rec-note">'+esc(text)+'</p>';
    const keyTools=()=>'<div class="row rec-key">'+ic('lock',14)+'<small>'+(index.configured?'密钥已存入钥匙串':'需填写讯飞开放平台的三项凭证')+'</small><div class="fill"></div>'+
      btn('console','讯飞控制台','rec-link','arrow')+btn('configure',index.configured?'更换密钥':'设置密钥','lite')+(index.configured?btn('removeKey','移除','rec-link'):'')+'</div>';
    function newTask(){
      item=null;current='';
      if(manual()){engine='text';model='none'}
      const paste=engine==='text';
      const file=chosen?esc(chosen.file)+' · '+bytes(chosen.size):'拖入录音，或点击选择文件';
      replace('<div class="row rec-nav">'+(manual()?'<h3>粘贴已有文字</h3>':btn('audio','录音文件',paste?'':'on','wave')+btn('paste','已有文字',paste?'on':'','doc'))+
        '<div class="fill"></div>'+btn('history','本机记录 · '+index.jobs.length,'rec-link','restore')+'</div>'+
        (paste?'<textarea id="rec-paste" aria-label="已有转写稿" placeholder="粘贴已有转写稿，可保留时间和说话人。" maxlength="500000"></textarea>':
        '<button type="button" data-rec="pick" class="rec-file">'+ic('wave',30)+'<strong aria-live="polite">'+file+'</strong><small>'+(chosen?'拖入或点击更换录音':'支持 M4A、MP3、WAV、FLAC 等格式')+'</small></button>')+
        (manual()?'':'<div class="rec-select">'+(paste?'':select('转写服务','engine',['local','xfyun'],engine,engines))+modelSelect(model,true,paste)+'</div>')+
        (engine==='xfyun'?keyTools():'')+'<div id="rec-scope"></div><div class="row rec-foot"><small>结果仅存本机，可另行追加到采访记录</small><div class="fill"></div><span id="rec-start"></span></div>');
      if(paste){within('#rec-paste').value=pasted;dirty(!!pasted)}
      updateScope();
    }
    function updateScope(){
      const cloud=engine==='xfyun',local=engine==='local';
      const description=cloud?'整段录音上传至讯飞，尝试区分说话人，消耗中英文版额度。最长 5 小时，转换后不超过 500 MB。':
        local?(index.local?'录音在本机转写，按中文识别，保留时间戳，不区分说话人。长录音可能需要较长时间。':'未找到本机 Whisper、模型文件或 FFmpeg。可选讯飞，或粘贴已有文字。'):'只使用上方文字。';
      const ai=model==='none'?'不发送给整理模型。':'将'+(engine==='text'?'所填文字':'完整转写稿')+'发给 '+models[model]+'，整理要点、候选原话、待核实项和追问。';
      within('#rec-scope').innerHTML=manual()?'':note(description+ai);
      const unavailable=(engine==='text'?!pasted.trim():!chosen)||(cloud&&!index.configured)||(local&&!index.local)||!!index.active;
      const label=engine==='text'?(model==='none'?'保存到本机':'提交文字并整理'):(cloud?'上传':'转写')+(model==='none'?(cloud?'并转写':'录音'):'并整理');
      within('#rec-start').innerHTML=btn('start',index.active?'另有录音处理中':label,'main',model==='none'?'check':'spark',unavailable);
    }
    function history(){
      item=null;current='';
      replace('<div class="row rec-nav"><h3>本机记录</h3><div class="fill"></div>'+btn('new',manual()?'粘贴文字':'新录音','lite','plus')+'</div>'+
        '<div class="rec-history">'+(index.jobs.map((j,i)=>{
          const state=index.active===j.job?(stages[j.state]||'处理中'):pending(j)?'已中断':j.state==='paused'?'待查看':j.hasNotes?'已整理':'已转写';
          return '<button type="button" data-rec="entry" data-index="'+i+'"><span><strong>'+esc(j.title)+'</strong><small>'+esc(when(j)+(manual()?'':' · '+engines[j.engine]))+'</small></span><b>'+state+'</b>'+ic('right')+'</button>';
        }).join('')||note('还没有本机记录。'))+'</div>'+note(manual()?'这里只显示当前受访者的记录。':'这里仅显示当前受访者的录音任务。原始音频仍在你选择的位置。'));
    }
    async function refresh(){
      const next=await send('list');
      if(!active())return false;
      index=next;
      return true;
    }
    async function details(job){
      current=job;
      const result=await send('get',{job});
      if(!active()||current!==job)return;
      item=result.item;
      view=item.notes?'notes':manual()&&item.draft?'draft':'transcript';
      display();
    }
    const head=()=>'<div class="row rec-head">'+btn('history','本机记录','rec-link','back')+'<div class="fill"></div><small>'+esc(when(item)+(manual()?'':' · '+engines[item.engine]))+'</small>'+btn('forget','移除','rec-link')+'</div><h3 class="rec-title">'+esc(item.title)+'</h3>';
    // source is the reporter’s submitted correction after successful processing.
    // draft is the same type of correction retained after an interrupted attempt.
    // The assistant's notes must never be treated as the interviewer's questions.
    function learningKind(){
      if(!item||item.job!==current||!window.deskFollow?.open||typeof item[view]!=='string'||!item[view].trim())return '';
      return view==='transcript'?'转写稿':view==='draft'||view==='source'?'校对稿':'';
    }
    async function learn(){
      const kind=learningKind();
      if(!kind||!active()||!within('#rec-result')||modal.dataset.change==='1')return;
      const recordingId=item.job,tab=view;
      // Leave the read-only recording dialog in place until the notebook opens.
      // A late reply must not reopen a closed dialog or replace a different one.
      await window.deskFollow.open({
        project:context.project,personId:context.id,recordingId,kind,
        transcript:item[tab],startLearning:true,
        isActive:()=>active()&&current===recordingId&&view===tab&&modal.dataset.change!=='1'
      });
    }
    function display(){
      const error=item.error||(pending(item)?(item.state==='upload'?'上次上传中断。请先在讯飞核对订单，避免重复付费。':'上次任务中断。'):'');
      const banner=error&&!manual()?'<p class="error">'+esc(error)+(item.draft?' 校对文字已保留，可再次整理。':'')+(item.notes?' 下方仍是上次成功的整理稿。':'')+'</p>':'';
      if(!item.transcript){
        if(manual()){replace(head()+note('这条记录还没有转写文字。'));return}
        const keyIssue=item.engine==='xfyun'&&!item.canResume&&/讯飞返回 (000002|100009)/.test(error);
        const fix=keyIssue?note('请核对「录音文件转写大模型」中英文版同一应用的 APPID、APIKey、APISecret。更换密钥不会自动重传。也可以重新选择录音，改用本机 Whisper。')+keyTools():'';
        replace(head()+banner+fix+(item.canResume?note('使用已保存的讯飞订单继续查询，不会重新上传。若选择整理模型，查询成功后会将完整转写稿提交给所选模型。')+keyTools()+modelSelect(item.provider)+
          '<div class="actions">'+btn('resume','继续查询','main','refresh',!index.configured||!!index.active)+'</div>':
          '<div class="rec-file rec-retry"><small>可直接拖入录音，确认后再开始</small>'+btn('new','重新选择录音','lite','wave')+'</div>'));
        return;
      }
      const tabs={transcript:'原始转写',...(item.draft?{draft:'校对稿'}:{}),...(item.source?{source:'整理依据'}:{}),...(item.notes?{notes:'整理稿'}:{})};
      const blocked=!manual()&&item.provider==='claude'&&error.includes('HTTP 403');
      const retry=blocked?'<div class="row rec-nav"><small>转写稿已保留。确认提交后才会发送给 GPT。</small><div class="fill"></div>'+
        btn('review-gpt','用 GPT 整理…','lite','spark',!!index.active)+'</div>':'';
      replace(head()+banner+retry+'<div class="row rec-nav">'+Object.entries(tabs).map(([k,v])=>btn(k,v,view===k?'on':'')).join('')+
        '<div class="fill"></div>'+btn('copy','复制','rec-link','copy')+'</div>'+
        '<textarea id="rec-result" readonly aria-label="'+tabs[view]+'"></textarea>'+
        note(manual()?'可校对后另存一份，原记录会保留。':view==='notes'?(models[item.author]||'助手')+' 整理。候选原话匹配'+(item.source?'校对后提交的文字':'原始转写稿')+'，引用前请回听。':view==='source'?'上次整理时实际提交给模型的文字。':'请核对时间、说话人和专有名词。可先校对或删去敏感内容再交给模型。')+
        '<div class="row rec-foot">'+(manual()?btn('edit-copy','校对并另存','lite','edit',!!index.active):btn('review',item.notes?'重新整理':'校对并整理','lite','spark',!!index.active))+
        (learningKind()?btn('learn','从这段学问法','lite'):'')+
        '<div class="fill"></div>'+btn('append','追加到我的采访','main','plus')+'</div>');
      within('#rec-result').value=item[view];
    }
    function review(choice){
      const initial=item.draft||item.source||item.transcript;
      // A failed first pass has a selected provider but no draft or author yet.
      const provider=choice||(providers.includes(item.provider)?item.provider:(item.author||preferred()));
      replace('<div class="row rec-nav">'+btn('return','返回','rec-link','back')+'<div class="fill"></div><small>保留原始转写</small></div>'+
        '<textarea id="rec-review" aria-label="提交给模型的转写稿"></textarea>'+
        modelSelect(provider,false)+note('只提交上方文字，可先校对或删减。提交后保留本机副本，按所选模型的账号计费或消耗额度。'+(item.notes?'成功后替换此任务的旧整理稿，已追加到采访的内容不变。':''))+
        '<div class="actions">'+btn('organize','提交文字并整理','main','spark')+'</div>');
      within('#rec-review').value=initial;within('#rec-review').focus();
    }
    function waitFor(job){
      current=job;
      replace('<div class="rec-wait">'+ic('wave',42)+'<h3 role="status">正在准备…</h3><p class="hint">可关闭此面板继续工作。请保持采访台运行。</p></div>'+
        '<div class="row">'+btn('stop','停止处理','lite')+'<div class="fill"></div>'+btn('hide','在后台继续','main')+'</div>');
      async function tick(){
        if(!active()||current!==job||!within('.rec-wait'))return;
        try{
          if(!await refresh()||current!==job||!within('.rec-wait'))return;
          const j=index.jobs.find(x=>x.job===job);
          if(!sending&&index.active!==job){
            if(j)await details(job);else history();
            return;
          }
          if(j)within('.rec-wait h3').textContent=(j.state==='writing'?models[j.provider]+' ':'')+(stages[j.state]||'处理中')+(j.progress?' · '+j.progress:'');
        }catch(err){if(active())problem(err)}
        if(active()&&current===job&&within('.rec-wait'))timer=setTimeout(tick,2500);
      }
      timer=setTimeout(tick,400);
    }
    async function launch(action){
      const job=action==='start'?newID():item.job;
      if(manual()&&(action!=='start'||engine!=='text'))return;
      const provider=manual()?'none':within('[name=provider]').value;
      if(!Object.hasOwn(models,provider)||(provider==='none'&&action==='organize'))throw Error('请先选择整理模型。');
      const args={job,confirm:true,provider};
      if(action==='start'){
        args.engine=engine;
        if(engine==='text')args.text=pasted;
        else args.token=chosen.token;
      }
      if(action==='organize'){
        args.text=within('#rec-review').value;
        if(!args.text.trim())throw Error('请先填写需要整理的文字。');
      }
      sending=true;
      const task=send(action,args);
      waitFor(job);
      let failure;
      try{await task}catch(err){failure=err}
      sending=false;
      if(!active()){
        if(!modal.open)notify(failure?failure.message:manual()?'已保存到本机转写稿。':'本次处理已结束，请到「录音转写/整理」查看结果。',4500);
        return;
      }
      if(current!==job||!within('.rec-wait'))return;
      clearTimeout(timer);
      if(!await refresh())return;
      if(index.jobs.some(x=>x.job===job))await details(job);
      else {chosen=null;newTask()}
      if(failure&&active())problem(failure);
    }
    async function append(){
      const kind=view==='notes'?(models[item.author]||'助手')+' 整理稿':view==='draft'?'校对稿':view==='source'?'整理依据':'转写稿';
      const header='【'+kind+' · '+when(item)+'】';
      const fragment=header+'\n'+item[view];
      const old=person().drafts.interview||'';
      const body=(old?old+'\n\n':'')+fragment;
      if(old.includes(fragment))throw Error('这份文字已经追加过了。');
      if(Array.from(body).length>300000)throw Error('追加后超过 30 万字，请复制需要的段落，或只追加整理稿。');
      if(!confirm('将当前'+kind+'追加到「'+context.name+'」的我的采访？原记录会保留，新增文字会按当前设置同步到其他设备。'))return;
      const d=await write({op:'write',tab:'interview',id:context.id,body,fromAI:view==='notes'||(view==='transcript'&&item.engine!=='text')});
      if(!active())return;
      if(d.people.find(p=>p.id===context.id)?.drafts.interview!==body)throw Error('保存结果未确认，请刷新后核对。');
      dismiss(true);bioMode='interview';adopt(d,context.id,'research');notify('已追加到我的采访');
      const pane=$('#bio');if(pane)pane.scrollTop=pane.scrollHeight;
    }
    async function act(a,el){
      if(manual()&&['pick','configure','removeKey','console','audio','review','review-gpt'].includes(a))return;
      if(a==='edit-copy'&&manual()){pasted=item[view];newTask();within('#rec-paste').focus();return}
      if(a==='pick'){
        const file=await send('pick');
        if(active()&&!file.cancelled)useRecording(file);
        return;
      }
      if(a==='configure'||a==='removeKey'){
        const result=await send(a);
        if(!active())return;
        index.configured=result.configured;
        if(item){item.provider=within('[name=provider]')?.value||item.provider;display()}else newTask();
        return;
      }
      if(a==='console')return request({op:'open',url:'https://console.xfyun.cn/services/new_lfasr'});
      if(a==='paste'&&engine==='text')return;
      if(['history','new','audio','paste','return'].includes(a)&&modal.dataset.change==='1'&&!confirm('放弃当前尚未提交的文字？'))return;
      if(a==='audio'&&engine!=='text')return;
      if(a==='audio'||a==='paste'||a==='new'){
        if(a==='new'){pasted='';chosen=null;model=preferred()}
        if(a==='audio')pasted='';
        engine=a==='paste'?'text':index.local?'local':'xfyun';
        if(a==='new')retryOptions();
        if(await refresh())newTask();
      }
      if(a==='history'){pasted='';if(await refresh())history()}
      if(a==='entry'){
        const j=index.jobs[Number(el.dataset.index)];
        if(await refresh()){
          if(index.active===j.job)waitFor(j.job);else await details(j.job);
        }
      }
      if(a==='hide')dismiss(true);
      if(a==='stop'&&confirm('停止本机处理？已提交的讯飞订单或模型请求可能仍会计费。已收到的转写稿会保留。')){
        await send('cancel',{job:current});
        el.disabled=true;el.textContent='正在停止…';
      }
      if(a==='forget'&&confirm('移除这条本机任务和其中的文字？原始录音、已追加的采访记录和云端订单不受影响。')){
        await send('forget',{job:item.job,confirm:true});
        if(await refresh())history();
      }
      if(['notes','source','transcript','draft'].includes(a)){view=a;display()}
      if(a==='copy'){await request({op:'copy',text:item[view]});el.textContent='已复制'}
      if(a==='learn')await learn();
      if(a==='append')await append();
      if(a==='review')review();
      if(a==='review-gpt')review('codex');
      if(a==='return')display();
    }
    box.onclick=e=>{
      e.stopPropagation();
      const el=e.target.closest('[data-rec]');
      if(!el||el.disabled||!active()||locked)return;
      const a=el.dataset.rec;
      $('#error').textContent='';
      if(['start','resume','organize'].includes(a)){
        if(!sending)launch(a).catch(err=>{if(active())problem(err)});
        return;
      }
      locked=true;
      act(a,el).catch(err=>{if(active())problem(err)}).finally(()=>{locked=false});
    };
    box.oninput=e=>{
      if(e.target.id==='rec-review')dirty(true);
      if(e.target.id==='rec-paste'){pasted=e.target.value;dirty(!!pasted);updateScope()}
    };
    box.onchange=e=>{
      if(e.target.name==='engine'){engine=e.target.value;newTask()}
      if(e.target.name==='provider'&&!item){model=e.target.value;updateScope()}
    };
    modal.addEventListener('close',()=>{
      clearTimeout(timer);
      window.removeEventListener('desk-recording-drop',onDrop);
      if(!manual())send('dropTarget').catch(()=>{});
    },{once:true});
    if(!await refresh())return;
    engine=manual()?'text':index.local?'local':'xfyun';
    if(index.active&&index.jobs.some(j=>j.job===index.active))waitFor(index.active);
    else newTask();
  };
})();
