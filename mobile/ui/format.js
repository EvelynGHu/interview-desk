/* Formatting never changes the source text. All offsets count UTF-16 code units. */
(() => {
  'use strict';
  const bits={bold:1,italic:2,highlight:4};
  const colors=['','red','blue','green','purple'];
  const names=['默认文字颜色','红色','蓝色','绿色','紫色'];
  const escape=s=>s.replace(/[&<>"'\r]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','\r':'&#13;'}[c]));
  const classes=mask=>[mask&1?'fmt-bold':'',mask&2?'fmt-italic':'',mask&4?'fmt-highlight':'',
    mask>>3?'fmt-'+colors[mask>>3]:''].filter(Boolean).join(' ');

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
      r[2]>0&&r[2]<=39&&r[1]>r[0]&&r[1]>offset&&r[0]<offset+text.length);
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
  function render(text,runs,offset=0,q='') {
    const pattern=q?new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'giu'):null;
    let match=pattern?.exec(text),html='';
    for(const [a,b,mask] of pieces(text.length,normalize(text,runs,offset))){
      let i=a;
      while(i<b){
        if(match&&match.index===i)html+='<mark>';
        const stop=match?Math.min(b,match.index+(i<match.index?0:match[0].length)):b;
        const part=escape(text.slice(i,stop));
        html+=mask?'<span class="'+classes(mask)+'">'+part+'</span>':part;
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
  function open({body,name,label,runs:initial,onSave}) {
    if(document.getElementById('format-editor'))return;
    const dialog=document.createElement('dialog');
    dialog.id='format-editor';dialog.setAttribute('aria-labelledby','fmt-title');
    dialog.innerHTML=`
      <div class="fmt-head"><h2 id="fmt-title">文字格式</h2><span></span></div>
      <div class="fmt-tools" role="group" aria-label="标记所选文字">
        <button type="button" data-fmt="bold" aria-label="加粗" title="加粗" aria-keyshortcuts="Control+B Meta+B"><b>B</b><span>加粗</span></button>
        <button type="button" data-fmt="italic" aria-label="斜体" title="斜体" aria-keyshortcuts="Control+I Meta+I"><i>I</i><span>斜体</span></button>
        <button type="button" data-fmt="highlight" aria-label="高亮" title="高亮"><strong>高亮</strong></button>
        <div class="fmt-sep"></div>
        ${names.map((caption,i)=>`<button type="button" data-fmt-color="${i}" aria-label="${caption}" title="${caption}"><span aria-hidden="true">${i?'✓':'A'}</span></button>`).join('')}
      </div>
      <div class="fmt-info" role="status" id="fmt-info"></div>
      <article id="format-text" aria-describedby="fmt-info" tabindex="0"></article>
      <div class="fmt-error" role="alert" hidden></div>
      <div class="fmt-foot">
        <button type="button" data-fmt="undo" aria-keyshortcuts="Control+Z Meta+Z">撤销</button>
        <button type="button" data-fmt="clear">清除格式</button>
        <button type="button" data-fmt="cancel">取消</button>
        <button type="button" data-fmt="save" aria-keyshortcuts="Control+S Meta+S">保存</button>
      </div>`;
    const $=s=>dialog.querySelector(s);
    const page=$('#format-text'),info=$('.fmt-info'),error=$('.fmt-error');
    const buttons=[...dialog.querySelectorAll('button')];
    $('.fmt-head span').textContent=[name,label].filter(Boolean).join(' · ');
    page.setAttribute('aria-label',label||'正文');
    const history=[];
    let runs=normalize(body,initial),selected=null,nodes=[],offsets,saving=false;
    const original=JSON.stringify(runs);

    function controls(){
      const all=selected?[...pieces(body.length,runs)].filter(([a,b])=>b>selected[0]&&a<selected[1]):[];
      for(const button of buttons){
        const {fmt,fmtColor}=button.dataset;
        if(fmt in bits||fmtColor!==undefined){
          const matches=all.filter(([, ,mask])=>fmtColor!==undefined?(mask>>3)===Number(fmtColor):mask&bits[fmt]).length;
          button.setAttribute('aria-pressed',!matches?'false':matches===all.length?'true':'mixed');
          button.disabled=saving||!all.length;
        }else{
          button.disabled=saving||(fmt==='undo'&&!history.length)||(fmt==='clear'&&!all.some(r=>r[2]))||(fmt==='save'&&!dirty);
        }
      }
      $('[data-fmt=save]').textContent=saving?'保存中…':'保存';
      if(selected){
        const length=selected[1]-selected[0];
        info.textContent=(length>4000?'已选中文字':'已选 '+[...body.slice(...selected)].length+' 字')+'，可叠加格式。';
      }else{
        info.textContent=matchMedia('(pointer: coarse)').matches?'长按正文选中文字，再点上方样式。':'选中正文中的文字，再点上方样式。';
      }
    }
    function draw(){
      const fragment=document.createDocumentFragment(),top=page.scrollTop;
      offsets=new WeakMap();nodes=[];
      for(const [a,b,mask] of pieces(body.length,runs)){
        const text=document.createTextNode(body.slice(a,b));
        offsets.set(text,a);nodes.push({text,a,b});
        if(mask){
          const span=document.createElement('span');
          span.className=classes(mask);span.append(text);
          offsets.set(span,a);fragment.append(span);
        }else fragment.append(text);
      }
      page.replaceChildren(fragment);
      if(selected){
        const [start,end]=selected;
        const first=nodes.find(n=>n.b>start),last=nodes.find(n=>n.b>=end);
        const range=document.createRange();
        range.setStart(first.text,start-first.a);range.setEnd(last.text,end-last.a);
        const selection=window.getSelection();
        selection.removeAllRanges();selection.addRange(range);
      }
      page.scrollTop=top;
      controls();
    }
    function point(node,index){
      if(node===page)return nodes[index]?.a??body.length;
      return offsets.get(node)+(node.nodeType===3?index:index?node.textContent.length:0);
    }
    // Keep offsets when WebKit dismisses its selection handles on a toolbar tap.
    function remember(){
      const selection=window.getSelection();
      if(saving||!selection?.rangeCount||selection.isCollapsed)return;
      const r=selection.getRangeAt(0);
      if(!page.contains(r.startContainer)||!page.contains(r.endContainer))return;
      const a=point(r.startContainer,r.startOffset),b=point(r.endContainer,r.endOffset);
      if(a<b&&(selected?.[0]!==a||selected[1]!==b)){selected=[a,b];controls()}
    }
    function change(fmt,color){
      if(!selected)return;
      const [left,right]=selected,all=[...pieces(body.length,runs)],flag=bits[fmt];
      const remove=flag&&all.every(([a,b,mask])=>a>=right||b<=left||mask&flag);
      const next=[];
      for(const [a,b,mask] of all){
        if(a>=right||b<=left){add(next,a,b,mask);continue}
        const value=fmt==='clear'?0:color!==undefined?(mask&7)|(Number(color)<<3):remove?mask&~flag:mask|flag;
        add(next,a,left,mask);
        add(next,Math.max(a,left),Math.min(b,right),value);
        add(next,right,b,mask);
      }
      if(JSON.stringify(next)===JSON.stringify(runs))return;
      if(history.length===50)history.shift();
      history.push({runs,selected});runs=next;
      changed();
    }
    function changed(){
      error.hidden=true;
      notify(JSON.stringify(runs)!==original);
      draw();
    }
    async function save(){
      if(saving||!dirty)return;
      error.hidden=true;saving=true;controls();
      try{
        await onSave(runs.map(row=>row.slice()));
        dialog.close();
      }catch(err){
        saving=false;controls();
        error.textContent=err?.message||'格式未保存，请重试。';
        error.hidden=false;
      }
    }
    page.onpointerdown=()=>{if(selected&&!saving){selected=null;controls()}};
    dialog.onpointerdown=e=>{if(e.target.closest('button'))remember()};
    dialog.onmousedown=e=>{if(e.target.closest('button'))e.preventDefault()};
    dialog.onclick=e=>{
      e.stopPropagation();
      const button=e.target.closest('button');
      if(!button||button.disabled||saving)return;
      const {fmt,fmtColor}=button.dataset;
      if(fmt==='cancel')return dialog.close();
      if(fmt==='save')return save();
      if(fmt==='undo'){
        if(history.length){({runs,selected}=history.pop());changed()}
        return;
      }
      remember();change(fmt,fmtColor);
    };
    dialog.onkeydown=e=>{
      e.stopPropagation();
      if(!(e.ctrlKey||e.metaKey)||e.altKey||e.shiftKey)return;
      const key=e.key.toLowerCase();
      const fmt={b:'bold',i:'italic',s:'save',z:'undo'}[key];
      if(fmt){e.preventDefault();remember();$('[data-fmt='+fmt+']').click()}
      if(key==='a'&&!saving){
        e.preventDefault();window.getSelection().selectAllChildren(page);remember();
      }
    };
    dialog.oncancel=e=>{if(saving)e.preventDefault()};
    dialog.onclose=()=>{
      document.removeEventListener('selectionchange',remember);
      dialog.remove();notify(false);
    };
    document.body.append(dialog);
    draw();
    document.addEventListener('selectionchange',remember);
    dialog.showModal();page.focus({preventScroll:true});
  }
  window.deskFormat=Object.freeze({open,render,dirty:()=>dirty});
})();
