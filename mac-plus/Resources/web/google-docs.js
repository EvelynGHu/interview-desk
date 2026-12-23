// Standalone editor. Local material is sent only by the confirmed create action.
(() => {
  'use strict';
  let active;
  window.googleDocsDirty=()=>!!active?.dirty();
  const button=(action,label,style='btn')=>'<button type="button" class="'+style+'" data-gdoc="'+action+'">'+label+'</button>';
  const short=(s,n=90)=>s.length>n?s.slice(0,n)+'…':s;
  const mark='<svg width="30" height="36" viewBox="0 0 30 36" aria-hidden="true"><path d="M5 2h13l8 8v21q0 3-3 3H5q-2 0-2-3V5q0-3 2-3Z"/><path d="M18 2v8h8M9 16h11M9 21h11M9 26h7"/></svg>';
  window.openGoogleDocs=async({project,id,tab,label,text})=>{
    if(active){active.focus();return}
    const blank=tab==="project"&&!id;
    const source={project,id,tab}, opener=document.activeElement;
    const root=document.createElement('dialog');
    root.id='google-docs';
    root.setAttribute('aria-labelledby','gd-title');
    root.innerHTML='<div class="gd-head">'+mark+'<div class="gd-meta"><small>Google Docs</small><h2 id="gd-title"></h2></div>'+
      '<span id="gd-state" role="status"></span><div id="gd-tools"></div>'+
      '<button type="button" data-gdoc="close" class="icon" aria-label="关闭文档" title="关闭文档">'+ic('close',18)+'</button></div>'+
      '<div id="gd-alert" role="alert" hidden></div><div id="gd-view"></div>';
    const get=selector=>root.querySelector(selector), action=name=>get('[data-gdoc="'+name+'"]');
    const view=get('#gd-view'), tools=get('#gd-tools'), status=get('#gd-state'), alert=get('#gd-alert');
    const live=()=>active===handle&&root.open;
    const call=(action,fields={})=>request({...source,op:'googleDocs',action,...fields});
    let state, doc, current, editor, composing=false, anchor=null, working='', refreshing=false;
    let saveTimer, interval, paused=false, generation=0;
    const dirty=()=>!!editor&&editor.value!==current.text;
    const note=()=>get('#gd-note')?.value||'';
    const bytes=()=>new TextEncoder().encode(note().trim()).length;
    const unsaved=()=>dirty()||!!note()||['save','create'].includes(working);
    const tell=()=>{if(typeof signal==='function')signal()};
    const handle=active={dirty:unsaved,focus:()=>{(editor||action('connect')||action('close'))?.focus()}};
    const title=value=>{get('#gd-title').textContent=value||'未命名文档';get('#gd-title').title=value||''};
    title(label);
    function warning(message=''){
      alert.hidden=!message;
      alert.textContent=message;
    }
    function controls(){
      if(!live())return;
      const locked=!!working;
      root.setAttribute('aria-busy',String(locked));
      root.querySelectorAll('button:not([data-gdoc="close"]),input,select').forEach(el=>el.disabled=locked);
      if(!editor)return;
      editor.readOnly=!current.editable||!!anchor||(locked&&working!=='save');
      if(get('#gd-note'))get('#gd-note').readOnly=locked;
      action('save').disabled=locked||!!anchor||!dirty()||composing||!current.editable;
      action('annotate').disabled=locked||!!anchor||!current.editable||composing;
      if(action('publish')){
        const size=bytes();
        get('#gd-limit').textContent=size>2048?'批注超出 '+(size-2048)+' 字节，请缩短。':size+' / 2048 字节';
        action('publish').disabled=locked||!size||size>2048||action('publish').dataset.uncertain==='yes';
      }
      get('#gd-length').textContent=editor.value.length.toLocaleString('zh-CN')+' 字符';
    }
    function hint(){
      if(working||!editor)return;
      status.textContent=paused?(dirty()?'未保存':'同步已暂停'):dirty()?'等待保存':note()?'批注待提交':current.editable?'已与 Drive 同步':'只读';
    }
    function clearView(){
      clearTimeout(saveTimer);generation++;
      doc=current=editor=anchor=null;paused=composing=false;
      tools.replaceChildren();view.replaceChildren();root.classList.remove('gd-open');
      tell();
    }
    function account(){
      clearView();
      title(label);
      const linked=!!state.docId;
      tools.innerHTML=(linked?button('unbind','解除关联'):'')+(state.connected?button('disconnect','断开连接'):'');
      status.textContent=state.connected?'已连接':'';
      view.innerHTML='<div class="gd-welcome"><div><div class="gd-eyebrow">'+esc(project)+'</div>'+
        (!state.connected?
          '<h3>连接 Google Drive</h3><p>采访台使用这台电脑上 Codex 已连接的 Google Drive。读取、编辑和批注都不调用 AI 模型，也不需要填写 API Key。</p>'+
          (!state.configured?'<p>请先在 Codex 中连接 Google Drive，并确认使用自己的 Google 账号。完成后回到这里继续。</p>':'')+
          button('connect','连接 Google Drive','main')+
          '<small>连接不会上传本机资料。之后可关联已有文档，或选择一份资料新建文档。</small>':
          linked?'<h3>重新打开关联的文档</h3><p>请确认当前 Google 账号有权访问这份文档。也可以解除关联后重新选择。</p>'+
            button('read','重新读取','main')+button('connect','重新连接'):
          '<h3>为'+(blank?'此选题':'这份资料')+'关联文档</h3><p>在采访台编辑的文档直接保存到你的 Google Drive。本机原稿单独保留。</p>'+
          '<label for="gd-url">已有 Google 文档</label><div class="gd-row"><input type="text" autocomplete="off" id="gd-url" placeholder="粘贴 Google Docs 链接或文档 ID">'+button('bind','关联并打开','main')+'</div>'+
          '<div class="gd-divider">或</div><label for="gd-name">在 Drive 新建一份</label><input type="text" id="gd-name" maxlength="180" value="'+esc(short(String(label||'采访资料'),178))+'">'+
          (blank?'<p></p>'+button('create','新建空白文档','lite')+'<small>只创建空白文档，不上传选题资料。</small>':
            '<details><summary>预览本机原稿 · '+String(text??'').length+' 字符</summary><pre>'+esc(text||'空白文档')+'</pre></details>'+
            button('create','用这份资料新建','lite')+'<small>只上传预览中的这一份内容。新建前会再次确认。</small>'))+'</div></div>';
    }
    const located=c=>Number.isInteger(c.start)&&Number.isInteger(c.end)&&c.start>=0&&c.end>c.start&&c.end<=current.text.length;
    function highlight(){
      if(!editor)return;
      const layer=get('#gd-marks'),body=editor.value;
      const spans=anchor?[anchor]:dirty()?[]:(current.comments||[]).filter(c=>!c.resolved&&located(c)).sort((a,b)=>a.start-b.start);
      layer.replaceChildren();
      let offset=0;
      for(const c of spans){
        if(c.end<=offset)continue;
        const start=Math.max(c.start,offset);
        layer.append(body.slice(offset,start));
        const el=document.createElement('mark');el.textContent=body.slice(start,c.end);
        layer.append(el);offset=c.end;
      }
      layer.append(body.slice(offset)+'\n');
      layer.style.width=editor.clientWidth+'px';
      layer.scrollTop=editor.scrollTop;
    }
    function list(){
      const items=current.comments||[];
      get('#gd-count').textContent=String(items.length);
      get('#gd-comments').innerHTML=items.map((c,i)=>{
        const ok=located(c);
        return '<article><div class="gd-author"><strong>'+esc(c.author||'批注')+'</strong>'+(c.resolved?'<small>已解决</small>':'')+'</div>'+
          (ok?'<button class="gd-quote" type="button" data-gdoc="jump" data-index="'+i+'" title="定位到原句">'+esc(short(current.text.slice(c.start,c.end)))+'</button>':'<small>未定位原文</small>')+
          '<p>'+esc(c.body)+'</p></article>';
      }).join('')||'<p class="gd-empty">还没有批注。选中正文中的句子，再点「添加批注」。</p>';
    }
    function draw(next,tabId,focus=false){
      if(!next||!Array.isArray(next.tabs)||!next.tabs.length)throw Error('文档没有可显示的正文，请检查文档权限。');
      const target=next.tabs.find(t=>t.id===tabId)||next.tabs[0];
      if(typeof target.text!=='string')throw Error('暂时无法读取这份文档的正文。');
      const same=editor&&current.id===target.id;
      doc=next;current=target;state.docId=doc.docId;paused=false;
      title(doc.title);root.classList.add('gd-open');
      if(!editor){
        tools.innerHTML=button('refresh','刷新')+button('save','保存','main')+button('manage','管理');
        view.innerHTML='<div id="gd-manage" hidden><span>本机原稿与云端文档分别保存。</span>'+
          button('connect','重新连接')+button('unbind','解除关联')+button('disconnect','断开连接')+'</div>'+
          '<div class="gd-ribbon"><select id="gd-tab" aria-label="文档标签页"></select><small id="gd-length"></small><small id="gd-mode"></small></div>'+
          '<div class="gd-desk"><div class="gd-page"><pre id="gd-marks" aria-hidden="true"></pre><textarea id="gd-editor" aria-label="Google 文档正文" spellcheck="false" placeholder="从这里开始写作…"></textarea></div>'+
          '<section class="gd-aside"><div class="gd-row"><h3>批注 <small id="gd-count"></small></h3>'+button('annotate','添加批注','lite')+'</div><div id="gd-compose"></div><div id="gd-comments"></div></section></div>';
        editor=get('#gd-editor');
        editor.oninput=()=>{
          generation++;tell();controls();hint();
          if(get('#gd-marks').childNodes.length>1)get('#gd-marks').replaceChildren();
          if(!dirty())highlight();
          schedule();
        };
        editor.oncompositionstart=()=>{composing=true;clearTimeout(saveTimer)};
        editor.oncompositionend=()=>{composing=false;controls();schedule()};
        editor.onscroll=()=>{get('#gd-marks').scrollTop=editor.scrollTop};
        get('#gd-tab').onchange=e=>{
          const id=e.target.value;e.target.value=current.id;
          if(canDiscard('切换标签页')){resetNote();draw(doc,id,true)}
        };
      }
      const picker=get('#gd-tab');
      picker.innerHTML=doc.tabs.map((t,i)=>'<option value="'+esc(t.id)+'">'+esc(t.title||'第 '+(i+1)+' 页')+'</option>').join('');
      picker.value=target.id;picker.hidden=doc.tabs.length<2;
      const top=editor.scrollTop,start=editor.selectionStart,end=editor.selectionEnd;
      if(editor.value!==target.text)editor.value=target.text;
      const clip=v=>Math.min(v,target.text.length);
      editor.setSelectionRange(same?clip(start):0,same?clip(end):0);
      editor.scrollTop=same?top:0;
      get('#gd-mode').textContent=target.editable?'自动保存到 Google Drive':(target.reason||'此标签页仅供查看');
      list();highlight();controls();hint();tell();
      if(focus)editor.focus({preventScroll:true});
    }
    function schedule(){
      clearTimeout(saveTimer);
      if(!working&&!paused&&!composing&&!anchor&&dirty()&&current.editable)
        saveTimer=setTimeout(()=>perform('save'),1300);
    }
    function resetNote(){
      anchor=null;
      get('#gd-compose')?.replaceChildren();
      controls();highlight();hint();tell();
    }
    function addNote(){
      const start=editor.selectionStart,end=editor.selectionEnd;
      if(!editor.value.slice(start,end).trim()){
        warning('请先在正文中选中要批注的句子。');editor.focus();return;
      }
      clearTimeout(saveTimer);generation++;warning();anchor={start,end};
      get('#gd-compose').innerHTML='<blockquote>'+esc(short(editor.value.slice(start,end),130))+'</blockquote>'+
        '<textarea rows="4" maxlength="2048" id="gd-note" placeholder="写下批注…" aria-label="批注内容"></textarea>'+
        '<small id="gd-limit" role="status"></small><div class="gd-row">'+button('cancelNote','取消')+button('publish','提交批注','main')+'</div>';
      const box=get('#gd-note');
      box.oninput=()=>{controls();hint();tell()};
      controls();highlight();box.focus();
    }
    function canDiscard(action){
      return !unsaved()||confirm(action+'将放弃尚未保存的正文或批注。确定继续吗？');
    }
    function close(){
      if(['save','bind','unbind','create','disconnect','connect'].includes(working)){warning('操作正在进行，请稍后关闭。');return}
      if(!canDiscard('关闭'))return;
      clearInterval(interval);clearTimeout(saveTimer);
      window.removeEventListener('resize',highlight);
      root.close();root.remove();active=null;tell();
      if(opener?.isConnected)opener.focus({preventScroll:true});
    }
    async function perform(type,fields={}){
      if(!live()||working)return;
      clearTimeout(saveTimer);generation++;
      const tabId=current?.id;
      let args=fields,sent,wasNote;
      if(type==='save'){
        if(!editor||!current.editable||composing||(anchor&&!fields.comment)||(!dirty()&&!fields.comment))return;
        sent=editor.value;wasNote=!!fields.comment;
        args={docId:doc.docId,tabId,revision:doc.revision,oldText:current.text,newText:sent,...fields};
      }
      working=type;
      warning();controls();tell();
      status.textContent=type==='save'?'正在保存…':type==='connect'?'正在连接…':'正在处理…';
      try{
        const res=await call(type,args);
        if(!live())return;
        if(['status','connect','disconnect','unbind'].includes(type)){
          state=res;account();
          if(res.connected&&res.docId&&type!=='unbind'){
            const result=await call('read');
            if(live())draw(result.doc,null,true);
          }
        }else if(type==='save'){
          const updated=res.doc?.tabs?.find(t=>t.id===tabId);
          if(res.doc?.docId!==doc.docId||!updated||updated.text!==sent)throw Error('未能核对已保存的版本。请先复制保留修改，再刷新查看云端内容。');
          if(wasNote)resetNote();
          if(editor.value!==sent||composing){
            doc=res.doc;current=updated;list();paused=false;
          }else draw(res.doc,tabId);
        }else{
          if(editor)resetNote();
          draw(res.doc,tabId,true);
        }
      }catch(e){
        if(!live())return;
        if(editor)paused=true;
        if(wasNote&&action('publish'))action('publish').dataset.uncertain='yes';
        if(!editor&&!state)view.innerHTML='<div class="gd-welcome">'+button('status','重新检查连接','lite')+'</div>';
        warning((e.message||'操作未完成。')+(wasNote?' 正文与批注可能只保存了一项。':'')+(type==='save'?' 自动保存已暂停。请保留修改并核对云端版本，避免重复提交。':''));
      }finally{
        if(live()){
          working='';status.textContent=state?.connected?'已连接':'';
          controls();hint();tell();schedule();
        }
      }
    }
    async function poll(){
      if(!live()||!doc||document.hidden||!document.hasFocus()||working||refreshing||paused||composing||anchor||dirty())return;
      const before=generation,visible=doc,tabId=current.id;
      refreshing=true;
      const valid=()=>live()&&generation===before&&doc===visible&&!working&&!composing&&!anchor&&!dirty();
      try{
        const res=await call('read');
        if(!valid())return;
        if(res.doc?.docId!==doc.docId)throw Error('关联文档已变化，请关闭后重新打开。');
        if(res.doc.revision!==doc.revision||JSON.stringify(res.doc.tabs.map(t=>t.comments))!==JSON.stringify(doc.tabs.map(t=>t.comments)))
          draw(res.doc,tabId);
      }catch(e){
        if(valid()){paused=true;warning((e.message||'未能更新云端内容。')+' 自动刷新已暂停，请手动刷新。')}
      }finally{refreshing=false}
    }
    root.addEventListener('click',e=>{
      e.stopPropagation();
      const btn=e.target.closest('[data-gdoc]'), a=btn?.dataset.gdoc;
      if(!a||btn.disabled)return;
      if(a==='close')return close();
      if(working)return;
      if(a==='manage'){get('#gd-manage').hidden=!get('#gd-manage').hidden;return}
      if(a==='create'){
        const name=get('#gd-name').value.trim();
        if(!name)return warning('请填写文档标题。');
        const body=blank?'':String(text??'');
        if(confirm(blank?'在 Google Drive 新建空白文档《'+name+'》？':'在 Google Drive 新建《'+name+'》并上传这份资料的 '+body.length+' 个字符？其他资料不会上传。'))
          perform('create',{title:name,text:body});
        return;
      }
      if(a==='bind'){
        const url=get('#gd-url').value.trim();
        if(!url)return warning('请粘贴 Google Docs 链接或文档 ID。');
        return perform('bind',{url});
      }
      if(a==='annotate')return addNote();
      if(a==='cancelNote'){
        if(!note().trim()||confirm('放弃这条还没有提交的批注吗？')){resetNote();editor.focus();schedule()}
        return;
      }
      if(a==='publish'&&anchor&&note().trim()&&bytes()<=2048)return perform('save',{comment:{...anchor,body:note().trim()}});
      if(a==='jump'){
        const c=current.comments[+btn.dataset.index];
        if(!located(c)||dirty()||anchor)return warning('请先保存正文并完成当前批注，再定位到原句。');
        editor.focus();editor.setSelectionRange(c.start,c.end);
        const layer=get('#gd-marks'),part=layer.cloneNode(false);
        part.removeAttribute('id');part.className='gd-measure';part.textContent=editor.value.slice(0,c.start);
        const marker=document.createElement('span');marker.textContent=editor.value.slice(c.start,c.end);
        part.append(marker,editor.value.slice(c.end));layer.parentNode.append(part);
        editor.scrollTop=Math.max(0,marker.offsetTop-editor.clientHeight/3);part.remove();
        return;
      }
      if(a==='refresh'){
        if(canDiscard('重新读取'))perform('read');
        return;
      }
      if(['disconnect','unbind'].includes(a)){
        if(unsaved())return warning('请先保存正文并完成批注。');
        if(!confirm((a==='unbind'?'解除这份资料与文档的关联？':'断开采访台与 Google Drive 的连接？')+' Drive 中的文件会保留。'))return;
      }
      if(a==='connect'&&unsaved())return warning('请先保留未保存的正文和批注。');
      if(['save','connect','disconnect','unbind','status','read'].includes(a))perform(a);
    });
    root.addEventListener('keydown',e=>{
      e.stopPropagation();
      if(e.isComposing||composing)return;
      if(e.key==='Escape'){e.preventDefault();close();return}
      if(e.metaKey||e.ctrlKey){
        if(e.key.toLowerCase()==='s'){e.preventDefault();perform('save')}
        if(e.key==='Enter'&&e.target.id==='gd-note'){e.preventDefault();action('publish')?.click()}
      }
    });
    root.oncancel=e=>{e.preventDefault();if(!composing)close()};
    document.body.append(root);root.showModal();
    window.addEventListener('resize',highlight);
    interval=setInterval(poll,30000);
    await perform('status');
  };
})();
