/* Native editing and plain text storage. All offsets count UTF-16 code units. */
(() => {
  'use strict';
  const bits={bold:1,italic:2,highlight:4,underline:64};
  const headings={paragraph:0,h1:128,h2:256,h3:384};
  const colors=['','red','blue','green','purple'];
  const names=['默认文字颜色','红色','蓝色','绿色','紫色'];
  const escape=s=>s.replace(/[&<>"'\r]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','\r':'&#13;'}[c]));
  const classes=mask=>[mask&1?'fmt-bold':'',mask&2?'fmt-italic':'',mask&4?'fmt-highlight':'',
    mask&56?'fmt-'+colors[(mask>>3)&7]:'',mask&64?'fmt-underline':'',
    mask&384?'fmt-h'+(mask>>7):''].filter(Boolean).join(' ');

  function add(out,start,end,mask) {
    if(!mask||start>=end)return;
    const last=out[out.length-1];
    if(last&&last[1]===start&&last[2]===mask)last[1]=end;
    else out.push([start,end,mask]);
  }
  // Reject nonsensical runs and clip any partial intersections to this excerpt.
  function normalize(text,runs,offset=0) {
    if(!Array.isArray(runs)||!runs.length)return [];
    const out=[];
    const visible=runs.filter(r=>Array.isArray(r)&&r.length===3&&r.every(Number.isSafeInteger)&&
      r[2]>0&&r[2]<=511&&((r[2]>>3)&7)<=4&&r[1]>r[0]&&r[1]>offset&&r[0]<offset+text.length);
    for(const [a,b,mask] of visible.sort((x,y)=>x[0]-y[0])){
      const start=Math.max(a-offset,out.at(-1)?.[1]||0),end=Math.min(b-offset,text.length);
      add(out,start,end,mask);
    }
    return out;
  }
  function* pieces(length,runs) {
    let at=0;
    for(const row of runs){
      if(row[0]>at)yield [at,row[0],0];
      yield row;at=row[1];
    }
    if(at<length)yield [at,length,0];
  }
  // A matching phrase can cross multiple spans. Keep one <mark> per match
  // and escape every bit of user text, including literal markup and URLs.
  function render(text,runs,offset=0,q='',comments=[]) {
    const pattern=q?new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'giu'):null;
    let match=pattern?.exec(text),html='',index=0;
    for(const [a,b,mask] of pieces(text.length,normalize(text,runs,offset))){
      let i=a;
      while(i<b){
        if(match&&match.index===i)html+='<mark>';
        let stop=match?Math.min(b,match.index+(i<match.index?0:match[0].length)):b;
        // Split the mark at either boundary, keeping the original comment index
        // even when this render covers a URL or a search hit within the range.
        while(index<comments.length){
          const c=comments[index];
          if(Array.isArray(c)&&Number.isSafeInteger(c[0])&&Number.isSafeInteger(c[1])&&
             c[0]>=0&&c[1]>c[0]&&c[1]>offset+i)break;
          index++;
        }
        const note=comments[index],inside=note&&note[0]<=i+offset;
        if(note)stop=Math.min(stop,note[inside?1:0]-offset);
        const part=escape(text.slice(i,stop));
        if(inside)html+='<span class="fmt-comment" data-comment="'+index+'">';
        html+=mask?'<span class="'+classes(mask)+'">'+part+'</span>':part;
        if(inside)html+='</span>';
        i=stop;
        if(match&&i===match.index+match[0].length){html+='</mark>';match=pattern.exec(text)}
      }
    }
    return html;
  }

  let dirty=false;
  function notify(value){
    dirty=value;
    window.dispatchEvent(new Event('desk-format-change'));
  }
  // Move the unaffected parts of each annotation past one edit. When typing
  // inside a marked phrase, extend it. Replacements don't inherit old marks.
  function editRuns(runs,start,end,length){
    const out=[],shift=length-(end-start);
    for(const [a,b,mask] of runs){
      if(a<start)add(out,a,Math.min(b,start),mask);
      if(start===end&&a<start&&start<b)add(out,start,start+length,mask);
      if(b>end)add(out,Math.max(a,end)+shift,b+shift,mask);
    }
    return out;
  }
  function styleRuns(body,runs,selected,fmt,color){
    const [left,right]=selected,all=[...pieces(body.length,runs)],flag=bits[fmt];
    const remove=flag&&all.every(([a,b,mask])=>a>=right||b<=left||mask&flag);
    const next=[];
    for(const [a,b,mask] of all){
      if(a>=right||b<=left){add(next,a,b,mask);continue}
      const value=fmt==='clear'?0:color!==undefined?(mask&~56)|(Number(color)<<3):
        Object.hasOwn(headings,fmt)?(mask&~384)|headings[fmt]:remove?mask&~flag:mask|flag;
      add(next,a,left,mask);
      add(next,Math.max(a,left),Math.min(b,right),value);
      add(next,right,b,mask);
    }
    return next;
  }
  function open({body,name,label,runs:initial,onSave,host,onClose}) {
    if(document.getElementById('format-editor'))return;
    const dialog=document.createElement(host?'section':'dialog');
    if(host)dialog.className='fmt-inline';
    dialog.id='format-editor';dialog.setAttribute('aria-labelledby','fmt-title');
    dialog.innerHTML=`
      <div class="fmt-head"><h2 id="fmt-title">编辑与标注</h2><span></span></div>
      <div class="fmt-tools" role="group" aria-label="标记所选文字">
        <button type="button" data-fmt="bold" aria-label="加粗" title="加粗" aria-keyshortcuts="Control+B Meta+B"><b>B</b><span>加粗</span></button>
        <button type="button" data-fmt="italic" aria-label="斜体" title="斜体" aria-keyshortcuts="Control+I Meta+I"><i>I</i><span>斜体</span></button>
        <button type="button" data-fmt="highlight" aria-label="高亮" title="高亮"><strong>高亮</strong></button>
        <div class="fmt-sep"></div>
        ${names.map((caption,i)=>`<button type="button" data-fmt-color="${i}" aria-label="${caption}" title="${caption}"><span aria-hidden="true">${i?'✓':'A'}</span></button>`).join('')}
      </div>
      <div class="fmt-info" role="status" id="fmt-info"></div>
      <article id="format-text" contenteditable="plaintext-only" role="textbox" aria-multiline="true" aria-describedby="fmt-info" tabindex="0"></article>
      <div class="fmt-error" role="alert" hidden></div>
      <div class="fmt-foot">
        <button type="button" data-fmt="undo" aria-keyshortcuts="Control+Z Meta+Z">撤销</button>
        <button type="button" data-fmt="redo" aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z">重做</button>
        <button type="button" data-fmt="clear">清除格式</button>
        <button type="button" data-fmt="cancel">取消</button>
        <button type="button" data-fmt="save" aria-keyshortcuts="Control+S Meta+S">保存</button>
      </div>`;
    const $=s=>dialog.querySelector(s);
    const page=$('#format-text'),info=$('.fmt-info'),error=$('.fmt-error');
    const buttons=[...dialog.querySelectorAll('button')];
    $('.fmt-head span').textContent=[name,label].filter(Boolean).join(' · ');
    page.setAttribute('aria-label',label||'正文');
    const history=[],redo=[];
    let runs=normalize(body,initial),selected=[0,0],saving=false,composing=false,closed=false;
    const original=JSON.stringify(runs),originalBody=body;
    const editable=page.contentEditable==='plaintext-only'?'plaintext-only':'true';
    page.contentEditable=editable;

    function controls(){
      const highlight=selected[0]!==selected[1];
      const all=highlight?[...pieces(body.length,runs)].filter(([a,b])=>b>selected[0]&&a<selected[1]):[];
      for(const button of buttons){
        const {fmt,fmtColor}=button.dataset;
        if(fmt in bits||fmtColor!==undefined){
          const matches=all.filter(([, ,mask])=>fmtColor!==undefined?((mask>>3)&7)===Number(fmtColor):mask&bits[fmt]).length;
          button.setAttribute('aria-pressed',!matches?'false':matches===all.length?'true':'mixed');
          button.disabled=saving||composing||!all.length;
        }else{
          button.disabled=saving||composing||(fmt==='undo'&&!history.length)||(fmt==='redo'&&!redo.length)||
            (fmt==='clear'&&!all.some(r=>r[2]))||(fmt==='save'&&!dirty);
        }
      }
      $('[data-fmt=save]').textContent=saving?'保存中…':'保存';
      if(highlight){
        const length=selected[1]-selected[0];
        info.textContent=(length>4000?'已选中文字':'已选 '+[...body.slice(...selected)].length+' 字')+'，可叠加格式。';
      }else{
        info.textContent=dirty?'有未保存的修改 · 正文和标注将一起保存':'直接编辑正文，选中文字后可标注。';
      }
    }
    function draw(restore=true){
      const fragment=document.createDocumentFragment(),top=page.scrollTop;
      const nodes=[];
      for(const [a,b,mask] of pieces(body.length,runs)){
        const text=document.createTextNode(body.slice(a,b));
        nodes.push({text,a,b});
        if(mask){
          const span=document.createElement('span');
          span.className=classes(mask);span.append(text);
          fragment.append(span);
        }else fragment.append(text);
      }
      if(!body||body.endsWith('\n'))fragment.append(document.createElement('br'));
      page.replaceChildren(fragment);
      if(restore){
        page.focus({preventScroll:true});
        const [start,end]=selected;
        const first=nodes.find(n=>n.b>=start),last=nodes.find(n=>n.b>=end);
        const range=document.createRange();
        if(first&&last){
          range.setStart(first.text,start-first.a);range.setEnd(last.text,end-last.a);
        }else range.setStart(page,0);
        const selection=window.getSelection();
        selection.removeAllRanges();selection.addRange(range);
        page.scrollTop=top;
        const caret=range.getBoundingClientRect(),box=page.getBoundingClientRect();
        if(caret.height&&start===end){
          if(caret.bottom>box.bottom-12)page.scrollTop+=caret.bottom-box.bottom+12;
          else if(caret.top<box.top+8)page.scrollTop-=box.top+8-caret.top;
        }
      }
      controls();
    }
    function position(){
      const selection=window.getSelection();
      if(!selection?.rangeCount)return;
      const r=selection.getRangeAt(0);
      if(!page.contains(r.startContainer)||!page.contains(r.endContainer))return;
      const prior=document.createRange();
      prior.setStart(page,0);prior.setEnd(r.startContainer,r.startOffset);
      const start=prior.toString().length;
      return [start,start+r.toString().length];
    }
    function remember(){
      if(saving||composing||closed)return;
      const p=position();
      if(p&&(p[0]!==selected[0]||p[1]!==selected[1])){selected=p;controls()}
    }
    function snapshot(){return {body,runs,selected}}
    function checkpoint(){
      if(history.length===50)history.shift();
      history.push(snapshot());redo.length=0;
    }
    function restore(back){
      const [from,to]=back?[history,redo]:[redo,history];
      if(from.length){to.push(snapshot());({body,runs,selected}=from.pop());changed()}
    }
    function insert(value){
      if(saving||composing)return;
      remember();
      const [a,b]=selected;
      value=value.replace(/\r\n?/g,'\n');
      checkpoint();
      body=body.slice(0,a)+value+body.slice(b);
      runs=editRuns(runs,a,b,value.length);
      selected=[a+value.length,a+value.length];changed();
    }
    function readInput(){
      if(composing||saving||closed)return;
      const next=page.textContent,caret=position()||[next.length,next.length];
      if(body===next){notify(isChanged());controls();return}
      const limit=Math.min(body.length,next.length);
      let start=0,tail=0;
      // Use the post-edit caret to disambiguate insertion among repeated letters.
      while(start<limit&&start<caret[0]&&body[start]===next[start])start++;
      while(tail<limit-start&&tail<next.length-caret[0]&&body[body.length-1-tail]===next[next.length-1-tail])tail++;
      if(start&&/[\uD800-\uDBFF]/.test(body[start-1]))start--;
      if(tail&&/[\uDC00-\uDFFF]/.test(body[body.length-tail]))tail--;
      checkpoint();
      runs=editRuns(runs,start,body.length-tail,next.length-tail-start);
      body=next;selected=caret;changed();
    }
    function change(fmt,color){
      if(selected[0]===selected[1])return;
      const next=styleRuns(body,runs,selected,fmt,color);
      if(JSON.stringify(next)===JSON.stringify(runs))return;
      checkpoint();runs=next;
      changed();
    }
    const isChanged=()=>body!==originalBody||JSON.stringify(runs)!==original;
    function changed(){
      error.hidden=true;
      notify(isChanged());
      draw();
    }
    function close(saved=false){
      if(closed)return true;
      if(composing||(!saved&&saving))return false;
      if(!saved&&dirty&&!confirm('放弃这次正文和标注的修改吗？'))return false;
      closed=true;
      document.removeEventListener('selectionchange',remember);
      if(dialog.open)dialog.close();
      dialog.remove();notify(false);
      onClose?.(saved);
      return true;
    }
    async function save(){
      if(saving||composing||!dirty)return;
      error.hidden=true;saving=true;page.contentEditable='false';controls();
      try{
        await onSave(runs.map(row=>row.slice()),body);
        close(true);
      }catch(err){
        saving=false;page.contentEditable=editable;controls();
        error.textContent=err?.message||'正文和标注未保存，请重试。';
        error.hidden=false;
      }
    }
    // Do not rebuild DOM, move the caret or segment a Chinese IME composition.
    page.addEventListener('compositionstart',()=>{remember();composing=true;notify(true);controls()});
    page.addEventListener('compositionend',()=>{composing=false;readInput()});
    page.oninput=e=>{e.stopPropagation();if(!e.isComposing)readInput()};
    page.onpaste=e=>{
      e.preventDefault();
      const text=e.clipboardData?.getData('text/plain');
      if(text)insert(text);
    };
    page.ondrop=e=>e.preventDefault();
    page.onbeforeinput=e=>{
      if(saving){e.preventDefault();return}
      if(e.isComposing||composing)return;
      remember();
      if(!e.cancelable)return;
      if(['insertLineBreak','insertParagraph'].includes(e.inputType)){
        e.preventDefault();insert('\n');
      }else if(['historyUndo','historyRedo'].includes(e.inputType)){
        e.preventDefault();restore(e.inputType==='historyUndo');
      }else if(e.inputType.startsWith('format')||['insertFromPaste','insertFromDrop'].includes(e.inputType)){
        e.preventDefault();
      }
    };
    dialog.onpointerdown=e=>{if(e.target.closest('button'))remember()};
    dialog.onmousedown=e=>{if(e.target.closest('button'))e.preventDefault()};
    dialog.onclick=e=>{
      e.stopPropagation();
      const button=e.target.closest('button');
      if(!button||button.disabled||saving)return;
      const {fmt,fmtColor}=button.dataset;
      if(fmt==='cancel')return close();
      if(fmt==='save')return save();
      if(fmt==='undo'||fmt==='redo')return restore(fmt==='undo');
      remember();change(fmt,fmtColor);
    };
    dialog.onkeydown=e=>{
      e.stopPropagation();
      if(e.isComposing||composing||saving)return;
      if(e.key==='Escape'){e.preventDefault();close();return}
      if(!(e.ctrlKey||e.metaKey)||e.altKey)return;
      const key=e.key.toLowerCase();
      const fmt=e.shiftKey?(key==='z'?'redo':null):{b:'bold',i:'italic',s:'save',z:'undo',y:'redo'}[key];
      if(fmt){e.preventDefault();remember();$('[data-fmt='+fmt+']').click()}
      if(key==='a'&&!saving){
        e.preventDefault();window.getSelection().selectAllChildren(page);remember();
      }
    };
    dialog.oncancel=e=>{e.preventDefault();close()};
    (host||document.body).append(dialog);
    draw(false);
    document.addEventListener('selectionchange',remember);
    if(!host)dialog.showModal();
    page.focus({preventScroll:true});
    return {dirty:()=>!closed&&(dirty||saving||composing),close:()=>close()};
  }
  window.deskFormat=Object.freeze({open,render,dirty:()=>dirty,normalize,pieces,styleRuns,editRuns});
})();
