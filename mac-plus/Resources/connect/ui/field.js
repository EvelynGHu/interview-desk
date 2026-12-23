/* The live question list is a private working copy. Only an explicit save
 * appends to 我的采访. No changes to the outline or contact status. */
(() => {
  'use strict';
  let session, size=21;
  const icon=path=>`<svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
  const back=icon('m15 6-6 6 6 6'),next=icon('m9 6 6 6-6 6');
  const question=(text='',extra=false)=>({text,extra,answer:'',asked:false,follow:false});
  const used=q=>q.asked||q.follow||!!q.answer.trim()||q.extra&&!!q.text.trim();

  function questions(outline) {
    const lines=outline.trim().split(/\r\n?|\n/).map(s=>s.trim()).filter(Boolean);
    if(!lines.length)return [question('',true)];
    // Keep multi-line numbered questions together. Never break a question
    // into separate cards just because it contains several question marks.
    const marker=/^(?:[（(][0-9一二三四五六七八九十]+[)）]|(?:\d{1,3}|[一二三四五六七八九十]+)(?:[、．)）]|\.(?!\d))|[①-⑳]|[Qq问]\s*\d*\s*[:：、.]|[-*•]\s+)/;
    const numbered=lines.some(line=>marker.test(line));
    const result=[];
    for(const line of lines){
      if(!numbered||marker.test(line)||!result.length)result.push(question(line));
      else result.at(-1).text+='\n'+line;
    }
    return result;
  }

  function notes(rows,started) {
    const stamp=started.toLocaleString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
    const entries=rows.filter(used).map(q=>{
      const tags=[q.extra?'临时问题':'',q.asked?'已问':'',q.follow?'待追问':''].filter(Boolean);
      const title=(tags.length?'【'+tags.join(' · ')+'】':'')+q.text.trim();
      return [title,q.answer.trim()].filter(Boolean).join('\n');
    });
    return ['采访记录 · '+stamp,...entries].join('\n\n');
  }

  function open({person,save,onClose}){
    if(session)return;
    const before=person.drafts.interview||'', started=new Date();
    const rows=questions(person.drafts.outline||'');
    let index=0, saving=false;
    const panel=document.createElement('dialog');
    panel.id='field-session';
    panel.setAttribute('aria-labelledby','field-name');
    const $=sel=>panel.querySelector(sel);
    panel.innerHTML=`
      <header>
        <button type="button" id="field-exit" class="link" aria-label="退出采访">${back}退出</button>
        <h2 id="field-name" class="truncate"></h2>
        <button type="button" id="field-smaller" aria-label="缩小字号">A−</button>
        <button type="button" id="field-larger" aria-label="放大字号">A+</button>
      </header>
      <div class="field-index">
        <label><span id="field-current"></span>${icon('m6 9 6 6 6-6')}
          <select id="field-jump" aria-label="跳到其他问题"></select>
        </label>
        <span id="field-count" class="muted" role="status"></span>
      </div>
      <div class="field-body">
        <h3 id="field-prompt" aria-live="polite"></h3>
        <textarea id="field-extra" rows="2" aria-label="临时问题" placeholder="记下临时想到的问题…" spellcheck="false" autocorrect="off"></textarea>
        <div class="field-marks">
          <button type="button" id="field-asked">${icon('M5 12.5 9.5 17 19 7')}已问</button>
          <button type="button" id="field-follow">${icon('M5 21V4c5-4 9 4 15 0v10c-6 4-10-4-15 0')}待追问</button>
          <button type="button" id="field-remove" aria-label="删除临时问题" hidden>删除临时题</button>
        </div>
        <textarea id="field-answer" aria-label="本题回答" rows="5" placeholder="记下回答、关键词或需要核实的细节…" spellcheck="false" autocorrect="off"></textarea>
        <div class="field-add">
          <button type="button" id="field-add" class="link">${icon('M5 12h14M12 5v14')}临时加题</button>
          <span class="muted" id="field-state"></span>
        </div>
      </div>
      <div class="field-recovery" hidden>
        <p id="field-error" class="error" role="alert"></p>
        <details><summary>查看本次记录，长按复制</summary>
          <textarea aria-label="本次采访记录" rows="3" readonly></textarea>
        </details>
      </div>
      <footer>
        <button type="button" id="field-prev" class="link">${back}上一题</button>
        <button type="button" id="field-next" class="link">下一题${next}</button>
        <button type="button" id="field-save" class="primary">存入我的采访</button>
      </footer>`;
    const wallpaper=document.querySelector('#desk-wall img');
    if(wallpaper)panel.prepend(wallpaper.cloneNode());
    const answer=$('#field-answer'), extra=$('#field-extra'), jump=$('#field-jump');
    const submit=$('#field-save'), recovery=$('.field-recovery');
    const dirty=()=>rows.some(used);
    const current=()=>rows[index];
    $('#field-name').textContent=person.name;

    function finish(saved) {
      window.visualViewport?.removeEventListener('resize',fit);
      window.visualViewport?.removeEventListener('scroll',fit);
      panel.close();panel.remove();session=null;
      onClose?.(saved);
    }
    function close(){
      if(saving||dirty()&&!confirm('采访记录还没有保存。确定放弃本次记录并退出吗？'))return false;
      finish(false);
      return true;
    }
    // A fixed-height dialog on iOS would hide the bottom controls behind
    // the software keyboard. Let only its central reading pane scroll.
    function fit(){
      const view=window.visualViewport;
      if(!view||view.scale!==1)return;
      panel.style.height=view.height+'px';
      panel.style.top=view.offsetTop+'px';
      panel.classList.toggle('field-short',view.height<460);
    }
    function font(delta){
      size=Math.max(17,Math.min(31,size+delta));
      panel.style.setProperty('--question',size+'px');
      $('#field-smaller').disabled=size===17;
      $('#field-larger').disabled=size===31;
    }
    function option(q,i){
      return (i+1)+'. '+(q.asked?'✓ ':'')+(q.follow?'待追问 · ':'')+(q.text.trim().slice(0,55)||'临时问题');
    }
    function changed(){
      const q=current();
      submit.disabled=saving||!dirty();
      $('#field-state').textContent=submit.disabled?'仅自己可见':'未保存';
      jump.options[index].text=option(q,index);
      if(!recovery.hidden&&$('details').open)preview();
    }
    function preview(){$('.field-recovery textarea').value=notes(rows,started);}
    function failed(message){
      $('#field-error').textContent=message;
      recovery.hidden=false;
      preview();
    }
    function marks(){
      const q=current();
      $('#field-asked').setAttribute('aria-pressed',String(q.asked));
      $('#field-follow').setAttribute('aria-pressed',String(q.follow));
      $('#field-count').textContent='已问 '+rows.filter(r=>r.asked).length+' 题';
      changed();
    }
    function updateMenu(){
      jump.replaceChildren();
      rows.forEach((q,i)=>jump.add(new Option(option(q,i),String(i))));
    }
    function go(to){
      if(saving||!rows[to])return;
      index=to;
      const q=current();
      $('#field-current').textContent='第 '+(index+1)+' 题 / 共 '+rows.length+' 题';
      jump.selectedIndex=index;
      $('#field-prev').disabled=index===0;
      $('#field-next').disabled=index===rows.length-1;
      $('#field-prompt').hidden=q.extra;
      $('#field-prompt').textContent=q.extra?'':q.text;
      $('#field-remove').hidden=!q.extra||rows.length===1;
      extra.hidden=!q.extra;
      extra.value=q.extra?q.text:'';
      answer.value=q.answer;
      answer.scrollTop=extra.scrollTop=$('.field-body').scrollTop=0;
      marks();
    }
    $('#field-exit').onclick=close;
    $('details').ontoggle=preview;
    $('.field-recovery textarea').onfocus=e=>e.target.select();
    panel.oncancel=e=>{e.preventDefault();close();};
    $('#field-smaller').onclick=()=>font(-2);
    $('#field-larger').onclick=()=>font(2);
    $('#field-prev').onclick=()=>go(index-1);
    $('#field-next').onclick=()=>go(index+1);
    jump.onchange=()=>go(jump.selectedIndex);
    $('#field-asked').onclick=()=>{current().asked=!current().asked;marks();};
    $('#field-follow').onclick=()=>{current().follow=!current().follow;marks();};
    extra.oninput=()=>{current().text=extra.value;changed();};
    answer.oninput=()=>{current().answer=answer.value;changed();};
    $('#field-add').onclick=()=>{
      if(!current().extra||used(current())){
        rows.splice(index+1,0,question('',true));
        updateMenu();go(index+1);
      }
      extra.focus();
    };
    $('#field-remove').onclick=()=>{
      if(used(current())&&!confirm('删除这道临时问题和它的回答吗？'))return;
      rows.splice(index,1);
      updateMenu();go(Math.max(0,index-1));
    };
    submit.onclick=async()=>{
      if(saving||!dirty())return;
      recovery.hidden=true;
      const body=before+(before?'\n\n':'')+notes(rows,started);
      if(body.length>300000){
        failed('加上原有记录后超过 30 万字。请先复制留存，再缩短内容。');
        return;
      }
      saving=true;
      panel.inert=true;
      submit.disabled=true;
      submit.textContent='正在保存…';
      try{await save(body);}
      catch(e){
        saving=false;panel.inert=false;
        submit.disabled=false;submit.textContent='存入我的采访';
        failed(e.message||'暂时无法保存，请检查连接后重试。');
        return;
      }
      finish(true);
    };
    document.body.append(panel);
    session={close,dirty};
    updateMenu();go(0);font(0);
    panel.showModal();fit();
    window.visualViewport?.addEventListener('resize',fit);
    window.visualViewport?.addEventListener('scroll',fit);
  }
  window.deskField={open,active:()=>!!session,dirty:()=>!!session?.dirty(),close:()=>session?session.close():true};
})();
