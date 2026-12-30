// One toolbar for all the visible drafts. Each editable has its own text, style
// runs, comments and undo history. Rich text never enters the plain text field.
(() => {
  'use strict';
  const {normalize,editRuns,styleRuns}=window.deskFormat;
  const bits={bold:1,italic:2,highlight:4,underline:64};
  const headings=['paragraph','h1','h2','h3'];
  const headingMask=384;
  const icon=path=>`<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"><path d="${path}"/></svg>`;
  const tool=(key,title,mark)=>`<button type="button" data-fmt="${key}" aria-label="${title}" title="${title}">${mark}</button>`;
  const sep='<span class="lib-sep"></span>';
  const toolbar=`
    <div id="lib-tools" role="group" aria-label="文档格式" hidden>
      ${tool('undo','撤销 ⌘Z',icon('M9 5 4 10l5 5M5 10h9a6 6 0 0 1 0 12h-3'))}
      ${tool('redo','重做 ⇧⌘Z',icon('m15 5 5 5-5 5M19 10h-9a6 6 0 0 0 0 12h3'))}
      ${sep}
      <select id="paper-level" aria-label="段落样式" title="设置当前段落或选中的段落">
        <option value="paragraph">正文</option><option value="h1">大标题</option>
        <option value="h2">中标题</option><option value="h3">小标题</option>
      </select>
      ${tool('comment','添加或查看批注 ⇧⌘M',icon('M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-8l-5 4v-4H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM12 8v6M9 11h6')+'批注')}
      ${sep}
      ${tool('bold','加粗 ⌘B','<b>B</b>')}
      ${tool('italic','斜体 ⌘I','<i>I</i>')}
      ${tool('underline','下划线 ⌘U','<u>U</u>')}
      ${tool('highlight','高亮','<strong>高亮</strong>')}
      <span class="paper-break"></span>
      ${sep}
      <span class="paper-group">
      ${['默认文字颜色','红色','蓝色','绿色','紫色'].map((title,i)=>`<button type="button" data-fmt-color="${i}" aria-label="${title}" title="${title}"><span>${i?'✓':'A'}</span></button>`).join('')}
      </span>
      ${sep}
      <span class="paper-group">
      ${tool('bullet','项目符号列表',icon('M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1'))}
      ${tool('number','编号列表',icon('M10 7h11M10 17h11M3 5l2-1v5M3 9h4M3 15c0-3 5-3 3 0l-3 4h4'))}
      ${tool('clear','清除格式',icon('M4 5h15M12 5 7 20m7-6 6 6m0-6-6 6'))}
      </span>
      <span class="fill"></span>
      <button type="button" data-fmt="tidy" class="paper-tidy" title="把 Markdown 符号变成标题、加粗和列表" hidden>整理格式</button>
      <span id="lib-save" role="status" title="修改会自动存到本机，也可按 ⌘S"></span>
    </div>
    <div id="paper-comment" hidden role="group" aria-labelledby="paper-note-title">
      <h2 id="paper-note-title">添加批注</h2>
      <blockquote></blockquote>
      <textarea aria-label="批注内容" placeholder="写下批注…" maxlength="2000" rows="3"></textarea>
      <div class="row">
        <button type="button" data-note="delete" class="btn">删除批注</button>
        <div class="fill"></div>
        <button type="button" data-note="cancel" class="btn">取消</button>
        <button type="button" data-note="save" class="main" title="⌘ Enter">添加批注</button>
      </div>
    </div>
    <div id="lib-issue" role="alert" hidden><span></span>
      <button type="button" data-recover="locate">定位</button>
      <button type="button" data-recover="retry">重试</button>
      <button type="button" data-recover="reset">放弃本条修改</button>
    </div>`;

  // Use text-node offsets everywhere, including search hits, mixed formats and emoji.
  function position(page){
    const selection=window.getSelection();
    if(!selection?.rangeCount)return;
    const r=selection.getRangeAt(0);
    if(!page.contains(r.startContainer)||!page.contains(r.endContainer))return;
    const before=document.createRange();
    before.setStart(page,0);before.setEnd(r.startContainer,r.startOffset);
    const start=before.toString().length;
    return [start,start+r.toString().length];
  }
  function segmented(page){return page.firstElementChild?.classList.contains('paper-part')}
  function textCursor(s){
    const walk=document.createTreeWalker(s.page,NodeFilter.SHOW_TEXT);
    let text=walk.nextNode(),start=0;
    return function point(i){
      while(text&&start+text.length<i){start+=text.length;text=walk.nextNode()}
      // A caret after a terminal newline belongs to the start of the next
      // block. Do not leave it after the invisible separator of the previous one.
      if(text&&i===start+text.length&&text.data.endsWith('\n')&&segmented(s.page)){
        if(i===s.body.length)return [s.page.lastElementChild,0];
        start+=text.length;text=walk.nextNode();
      }
      return text?[text,i-start]:[s.page,0];
    };
  }
  function textRange(s,a,b){
    const point=textCursor(s);
    const range=document.createRange();
    range.setStart(...point(a));range.setEnd(...point(b));
    return range;
  }
  // Resolve all decorations in one forward pass. Offsets can overlap or
  // repeat when several interviews belong to a single question.
  function textRanges(s,ranges){
    if(ranges.length===1)return [textRange(s,ranges[0].start,ranges[0].end)];
    const points=new Map(),point=textCursor(s);
    for(const {start,end} of ranges){points.set(start,null);points.set(end,null)}
    for(const i of [...points.keys()].sort((a,b)=>a-b))points.set(i,point(i));
    return ranges.map(({start,end})=>{
      const r=document.createRange();
      r.setStart(...points.get(start));r.setEnd(...points.get(end));
      return r;
    });
  }
  function setRange(s){
    const range=textRange(s,...s.sel);
    const selection=window.getSelection();
    selection.removeAllRanges();selection.addRange(range);
    return range;
  }
  function remember(s){
    if(!s||s.composing)return;
    const pos=position(s.page);
    if(pos&&(s.sel[0]!==pos[0]||s.sel[1]!==pos[1])){
      s.sel=pos;s.typing=null;
    }
  }
  function snapshot(s){
    s.refs=window.deskEvidence?.capture(s.page,s.body,s.refs);
    return {body:s.body,runs:s.runs,comments:s.comments,sel:s.sel,typing:s.typing,refs:s.refs,
      revision:s.revision,source:s.source?.body===s.body?s.source:null};
  }
  function restore(s,previous){
    // A link may have been created after the edit being undone. Its ID
    // won't be in that older snapshot. Carry it through the changed span.
    const extra=new Map();
    s.refs?.forEach((pos,key)=>{
      if(key[0]!=='t'&&!previous.refs?.has(key))extra.set(key,pos);
    });
    let refs=previous.refs;
    if(extra.size){
      const before=s.body,after=previous.body,limit=Math.min(before.length,after.length);
      let a=0,tail=0;
      while(a<limit&&before[a]===after[a])a++;
      while(tail<limit-a&&before.at(-tail-1)===after.at(-tail-1))tail++;
      if(a&&/[\uD800-\uDBFF]/.test(before[a-1]))a--;
      if(tail&&/[\uDC00-\uDFFF]/.test(before.at(-tail)))tail--;
      refs=new Map([...(refs||[]),...moveRefs(extra,a,before.length-tail,after.slice(a,after.length-tail))]);
    }
    Object.assign(s,previous,{refs});
  }
  function checkpoint(s){
    // Bound history for long transcripts, while keeping individual changes undoable after save.
    if(s.undo.length>=Math.min(80,Math.max(8,Math.floor(4000000/Math.max(1,s.body.length)))))s.undo.shift();
    s.undo.push(snapshot(s));s.revision=Symbol();s.redo.length=0;
  }
  // Runs are normalized and ordered. Long selections and frequent caret
  // updates should not allocate pieces for every styled paragraph.
  function firstRun(runs,pos){
    let lo=0,hi=runs.length;
    while(lo<hi){
      const mid=(lo+hi)>>>1;
      if(runs[mid][1]<=pos)lo=mid+1;else hi=mid;
    }
    return lo;
  }
  function caretStyle(s){
    const pos=s.sel[0];
    if(s.typing!=null)return s.typing;
    const char=pos===0||s.body[pos-1]==='\n'?pos:pos-1;
    const run=s.runs[firstRun(s.runs,char)];
    return run&&run[0]<=char?run[2]:0;
  }
  function selectionMasks(s){
    const [start,end]=s.sel;
    if(start===end)return [caretStyle(s)];
    const masks=new Set();
    let at=start;
    for(let i=firstRun(s.runs,start);i<s.runs.length&&s.runs[i][0]<end;i++){
      const [a,b,mask]=s.runs[i];
      if(at<a)masks.add(0);
      masks.add(mask);at=b;
    }
    if(at<end)masks.add(0);
    return [...masks];
  }
  function paragraphRange(s){
    const [a,b]=s.sel;
    const start=a?s.body.lastIndexOf('\n',a-1)+1:0;
    const stop=s.body.indexOf('\n',Math.max(a,b-1));
    return [start,stop<0?s.body.length:stop];
  }
  // Comments follow surviving text. Never attach a deleted sentence's note
  // to its neighbour, and never mutate a saved or undoable snapshot.
  // Replacing a word entirely inside a comment (including either edge)
  // keeps the replacement in the comment, whether typed or batch-replaced.
  function moveNotes(comments,a,b,length){
    if(!comments.length)return comments;
    const shift=length-(b-a),result=[];
    for(const [from,to,note] of comments){
      if(to<=a)result.push([from,to,note]);
      else if(from>=b)result.push([from+shift,to+shift,note]);
      else if(length&&from<=a&&to>=b)result.push([from,to+shift,note]);
      else if(from<a||to>b)result.push([from<a?from:a+length,to>b?to+shift:a,note]);
    }
    return result;
  }
  // Editing never unlinks a reference. Keep even a collapsed range so that
  // deleting a question and typing its replacement can be separate actions.
  function moveRefs(refs,a,b,value){
    if(!refs)return;
    const next=new Map(),delta=value.length-(b-a);
    for(const [key,pos] of refs){
      const {start,end}=pos;
      if(a===b&&a===end&&!value.includes('\n')){
        next.set(key,{start,end:end+value.length});
      }else if(a>=end)next.set(key,pos);
      else if(b<=start)next.set(key,{start:start+delta,end:end+delta});
      else next.set(key,{start:Math.min(start,a),end:Math.max(b,end)+delta});
    }
    return next;
  }
  function replace(s,a,b,value){
    let runs=editRuns(s.runs,a,b,value.length);
    s.refs=moveRefs(s.refs,a,b,value);
    s.comments=moveNotes(s.comments,a,b,value.length);
    let typing=s.typing??(a===b&&!value.includes('\n')?s.runs.find(r=>r[1]===a)?.[2]:null);
    if(typing==null&&value&&!value.includes('\n')){
      const heading=s.runs.find(([start,end,mask])=>start<=a&&a<end&&(mask&headingMask));
      if(heading&&(a===heading[0]||b>a))typing=heading[2]&headingMask;
    }
    if(value&&typing!=null){
      // Explicitly selected typing style takes priority over a surrounding run.
      const kept=[];
      for(const [left,right,m] of runs){
        if(left<a)kept.push([left,Math.min(a,right),m]);
        if(right>a+value.length)kept.push([Math.max(a+value.length,left),right,m]);
      }
      if(typing)kept.push([a,a+value.length,typing]);
      runs=normalize(s.body.slice(0,a)+value+s.body.slice(b),kept);
    }
    s.body=s.body.slice(0,a)+value+s.body.slice(b);
    s.runs=runs;
  }
  function list(s,fmt){
    const [left,right]=s.sel;
    const start=left?s.body.lastIndexOf('\n',left-1)+1:0;
    const end=s.body.indexOf('\n',Math.max(left,right-1));
    const lines=s.body.slice(start,end===-1?undefined:end).split('\n');
    const pattern=fmt==='number'?/^\d+[.、] /:/^• /;
    const remove=lines.every(line=>!line||pattern.test(line))&&lines.some(line=>pattern.test(line));
    let cursor=start,index=1;
    const changes=[];
    for(const line of lines){
      if(line||lines.length===1){
        const old=line.match(/^(?:\d+[.、]|•) /)?.[0]||'';
        const prefix=remove?'':fmt==='number'?(index++)+'. ':'• ';
        changes.push([cursor,cursor+old.length,prefix]);
      }
      cursor+=line.length+1;
    }
    checkpoint(s);s.typing=null;
    for(const [a,b,prefix] of changes.reverse()){
      replace(s,a,b,prefix);
      s.sel=s.sel.map(i=>i<a?i:Math.max(a,i-(b-a))+prefix.length);
    }
  }
  // Cards live outside the editable element, so copying, offsets, the IME and
  // undo all see exactly the same plain text with or without the margin.
  // Side by side, every document scrolls on its own.
  const scrollerOf=(page,pages)=>page.closest('.paper-scroll')||pages;
  const isFixed=page=>page.getAttribute('aria-readonly')==='true';
  function mountMargins(pages,onEdit){
    const rows=new Map(),events=new AbortController();
    let current,composer,frame;
    const listen=(el,name,fn)=>el.addEventListener(name,fn,{signal:events.signal});
    const markTop=anchor=>anchor?.getClientRects()[0]?.top;
    function layout(row){
      const {rail,items}=row;
      const origin=rail.getBoundingClientRect().top;
      // Read geometry together. Move earlier cards up if necessary to make
      // room for the selected one, then flow the rest down without overlap.
      const slots=items.map(({card,anchor})=>({
        card,top:Math.max(0,Math.round((markTop(anchor)??origin)-origin-7)),
        height:card.offsetHeight
      }));
      const pivot=slots.findIndex(slot=>slot.card===composer?.form||slot.card===current?.card);
      for(let i=pivot-1;i>=0;i--){
        const slot=slots[i];
        slot.top=Math.min(slot.top,slots[i+1].top-10-slot.height);
      }
      let bottom=0;
      for(const slot of slots){
        const top=Math.max(bottom,slot.top);
        slot.card.style.top=top+'px';
        bottom=top+slot.height+10;
      }
      rail.style.minHeight=bottom+'px';
    }
    function resize(){
      if(!frame)frame=requestAnimationFrame(()=>{
        frame=0;
        for(const row of rows.values())layout(row);
      });
    }
    const observer=new ResizeObserver(resize);
    observer.observe(pages);
    function reveal(row,card,preferCard){
      const slot=row.items.find(x=>x.card===card);
      if(!slot)return;
      const scroller=scrollerOf(row.rail,pages);
      const viewport=scroller.getBoundingClientRect(),rect=card.getBoundingClientRect();
      const anchor=markTop(slot.anchor)??rect.top;
      let top=Math.min(rect.top,anchor),bottom=Math.max(rect.bottom,anchor+25);
      if(bottom-top>viewport.height-20){
        top=preferCard?rect.top:anchor;
        bottom=preferCard?Math.min(rect.bottom,top+viewport.height-20):anchor+25;
      }
      if(top<viewport.top+10)scroller.scrollTop+=top-viewport.top-10;
      else if(bottom>viewport.bottom-10)scroller.scrollTop+=bottom-viewport.bottom+10;
    }
    function clear(){
      if(!current)return;
      current.card.classList.remove('is-current');
      for(const el of current.marks)el.classList.remove('is-current');
      current=null;
    }
    function activate(page,index,preferCard=true){
      const row=rows.get(page),item=row?.items.find(x=>x.index===index);
      if(!item||composer)return;
      clear();
      current=item;
      item.card.classList.add('is-current');
      for(const el of item.marks)el.classList.add('is-current');
      layout(row);
      reveal(row,item.card,preferCard);
    }
    function render(page,body,comments){
      let row=rows.get(page);
      const adding=composer?.page===page?composer:null;
      const article=page.closest('article');
      if(row?.items.includes(current))clear();
      if(!comments.length&&!adding){
        if(row){
          observer.unobserve(page);
          row.rail.remove();rows.delete(page);article.classList.remove('paper-annotated');
        }
        return;
      }
      if(!row){
        const rail=document.createElement('div');
        rail.className='paper-margin';
        rail.setAttribute('role','region');rail.setAttribute('aria-label','正文批注');
        article.classList.add('paper-annotated');
        article.append(rail);row={rail,items:[],cards:[]};
        rows.set(page,row);observer.observe(page);
      }
      const marks=comments.map(()=>[]);
      for(const el of page.querySelectorAll('.fmt-comment')){
        el.title='查看批注';
        marks[Number(el.dataset.comment)]?.push(el);
      }
      const previous=row.cards;
      row.items=comments.map(([left,right,note],index)=>{
        const card=previous[index]||document.createElement('div');
        card.hidden=false;
        card.className='paper-card';
        card.dataset.comment=index;
        if(!card.firstChild){
          card.innerHTML='<div class="paper-card-bar"><button type="button" data-note="locate" title="定位原句">'+
            icon('M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-8l-5 4v-4H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z')+
            '<span></span></button>'+(onEdit?'<button type="button" data-note="edit" title="编辑批注" aria-label="编辑批注">'+
            icon('m14 5 5 5M4 20l5-1L21 7a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0L5 15Z')+'</button>':'')+
            '</div><div class="paper-note-text"></div>';
          row.rail.append(card);
        }
        const quote=card.querySelector('span'),content=card.querySelector('.paper-note-text');
        const excerpt=body.slice(left,right).trim().slice(0,90).replace(/\s+/g,' ');
        if(quote.textContent!==excerpt)quote.textContent=excerpt;
        if(content.textContent!==note)content.textContent=note;
        return {index,card,marks:marks[index],anchor:marks[index][0],left};
      });
      for(const old of previous.slice(comments.length))old.remove();
      row.cards=row.items.map(x=>x.card);
      if(adding){
        const {form,left,index,range}=adding;
        const original=row.items[index];
        if(original){
          original.card.hidden=true;
          for(const el of original.marks)el.classList.add('is-current');
        }
        const at=original?index:row.items.filter(x=>x.left<left).length;
        row.rail.insertBefore(form,row.items[at]?.card||null);
        row.items.splice(at,original?1:0,{card:form,anchor:range});
        observer.observe(form);
      }
      layout(row);
    }
    function compose(page,body,comments,index,left,range,form){
      clear();composer={page,form,left,index,range};
      form.hidden=false;
      render(page,body,comments);
      if(index<0&&window.CSS?.highlights&&window.Highlight)CSS.highlights.set('paper-proposal',new Highlight(range));
      reveal(rows.get(page),form,true);
    }
    function finish(){
      const {form}=composer;
      observer.unobserve(form);
      form.hidden=true;
      window.CSS?.highlights?.delete('paper-proposal');
      composer=null;
    }
    listen(pages,'click',e=>{
      const card=e.target.closest('.paper-card');
      if(card){
        e.stopPropagation();
        if(composer)return;
        const page=card.closest('article').querySelector('.lib-body'),index=Number(card.dataset.comment);
        if(e.target.closest('[data-note=edit]'))onEdit?.(page,index);
        else activate(page,index,false);
      }else if(!composer&&!e.target.closest('.fmt-comment'))clear();
    });
    listen(window,'resize',resize);
    document.fonts?.ready.then(()=>{if(!events.signal.aborted)resize()});
    function dispose(){
      events.abort();observer.disconnect();cancelAnimationFrame(frame);
      if(composer)window.CSS?.highlights?.delete('paper-proposal');
      rows.clear();
    }
    // A text-only edit preserves the marks and cards. Update excerpts whose
    // text changed, then position all visible cards together on the next frame.
    function shift(page,body,comments){
      const row=rows.get(page);
      if(!row)return;
      for(const item of row.items){
        const [a,b]=comments[item.index];
        item.left=a;
        const quote=item.card.querySelector('.paper-card-bar span');
        const value=body.slice(a,b).trim().slice(0,90).replace(/\s+/g,' ');
        if(quote.textContent!==value)quote.textContent=value;
      }
      resize();
    }
    return {render,shift,activate,compose,finish,dispose};
  }
  function readOnly(root,row){
    const pages=root.querySelector('.paper-pages'),page=pages.querySelector('.lib-body');
    const margin=mountMargins(pages);
    margin.render(page,row.body,row.comments||[]);
    page.addEventListener('click',e=>{
      const mark=e.target.closest('.fmt-comment');
      if(mark)margin.activate(page,Number(mark.dataset.comment));
    });
    return {dirty:()=>false,flush:async()=>{},dispose:margin.dispose};
  }
  function mount({root,entries,paint,paintPart,save,onEdit,checkTidy,showTidy=false,showComments=true,fixedTools=false}){
    const tools=root.querySelector('#lib-tools'),issue=root.querySelector('#lib-issue');
    const pages=root.querySelector('#lib-pages,.paper-pages'),status=root.querySelector('#lib-save');
    const level=tools.querySelector('#paper-level'),composerBox=root.querySelector('#paper-comment');
    const field=composerBox.querySelector('textarea'),submit=composerBox.querySelector('[data-note=save]');
    if(!showComments)tools.querySelector('[data-fmt="comment"]').remove();
    const buttons=Array.from(tools.querySelectorAll('button'));
    const events=new AbortController(),listen=(el,key,fn)=>el.addEventListener(key,fn,{signal:events.signal});
    const states=new Map(),pending=new Set();
    let active,job,timer,failed,noteTarget;
    const margin=showComments?mountMargins(pages,(page,index)=>editNote(state(page),index)):null;
    const dirty=()=>!!(pending.size||job||noteTarget);
    function controls(){
      const s=active;
      const masks=s?selectionMasks(s):[],style=headings[(masks[0]>>7)&3];
      const disabled=!s||s.composing;
      if(level.disabled!==disabled)level.disabled=disabled;
      if(level.value!==style)level.value=style;
      for(const button of buttons){
        const {fmt,fmtColor}=button.dataset;
        if(fmt==='tidy'){
          const hidden=!showTidy||!s||!untidy(s);
          if(button.hidden!==hidden)button.hidden=hidden;
          continue;
        }
        const off=disabled||(fmt==='undo'&&!s.undo.length)||(fmt==='redo'&&!s.redo.length);
        if(button.disabled!==off)button.disabled=off;
        if(fmt in bits||fmtColor!==undefined){
          let count=0;
          for(const mask of masks)if(fmtColor!==undefined?((mask>>3)&7)===Number(fmtColor):mask&bits[fmt])count++;
          const pressed=!count?'false':count===masks.length?'true':'mixed';
          if(button.getAttribute('aria-pressed')!==pressed)button.setAttribute('aria-pressed',pressed);
        }
      }
    }
    function indicate(){
      status.textContent=failed?'未保存':noteTarget?'批注待确认':job?'保存中…':pending.size?'待保存':'已存到本机';
      status.dataset.state=failed?'error':dirty()?'pending':'saved';
      issue.hidden=!failed;
      if(failed)issue.querySelector('span').textContent=(failed.s.row.label||failed.s.row.name)+' · '+failed.message;
      signal();
    }
    // Writes share a project revision. Serialize them across rows, and only
    // acknowledge the snapshot that was sent, never keystrokes made in flight.
    async function drain(){
      while(pending.size){
        const s=pending.values().next().value;
        if(s.composing)throw Error('请先完成正在输入的文字。');
        const current=snapshot(s);
        try{
          if(current.body!==s.saved.body||JSON.stringify(current.runs)!==JSON.stringify(s.saved.runs)||
             JSON.stringify(current.comments)!==JSON.stringify(s.saved.comments))
            await save(s.row,current);
          if(current.body!==s.saved.body&&current.refs)s.positionsPending=true;
          // A retry after an attribution write error must not submit the
          // already saved document a second time or roll its content back.
          s.saved=current;
          if(s.positionsPending){
            await window.deskEvidence.storePositions(s.page,current);
            s.positionsPending=false;
          }
        }catch(error){
          failed={s,message:error.message||'无法保存修改，请重试。'};
          throw error;
        }
        if(!s.composing&&s.body===current.body&&s.runs===current.runs&&s.comments===current.comments)pending.delete(s);
        else{pending.delete(s);pending.add(s)}
      }
    }
    async function flush(){
      clearTimeout(timer);
      if(job)await job;
      if(failed)throw Error(failed.message);
      if(!pending.size)return;
      job=drain().finally(()=>{job=null;indicate()});
      indicate();await job;
    }
    function autosave(){flush().catch(()=>{})}
    function schedule(s){
      if(failed?.s===s)failed=null;
      pending.add(s);clearTimeout(timer);
      if(!s.composing)timer=setTimeout(autosave,650);
      indicate();
    }
    const markup=html=>html?.replaceAll(' title="查看批注"','');
    // Enter, paste, undo and speaker changes can affect adjacent turns.
    // Recompute their markup but retain unchanged nodes on both sides.
    function reconcile(page,parts){
      const existing=page.childNodes;
      let head=0,tail=existing.length,end=parts.length;
      while(head<tail&&head<end&&markup(existing[head].outerHTML)===parts[head])head++;
      while(tail>head&&end>head&&markup(existing[tail-1].outerHTML)===parts[end-1]){tail--;end--}
      if(head===tail&&head===end)return;
      const next=document.createElement('template');
      next.innerHTML=parts.slice(head,end).join('');
      const range=document.createRange();
      range.setStart(page,head);range.setEnd(page,tail);range.deleteContents();
      page.insertBefore(next.content,existing[head]||null);
    }
    function draw(s,focus=true){
      const scroller=scrollerOf(s.page,pages),top=scroller.scrollTop;
      const html=paint(s.row,s.body,s.runs,s.comments,true);
      if(Array.isArray(html))reconcile(s.page,html);
      else s.page.innerHTML=html;
      s.page.classList.toggle('paper-empty',!s.body);
      if(!s.body||s.body.endsWith('\n')&&!segmented(s.page))s.page.append(document.createElement('br'));
      margin?.render(s.page,s.body,s.comments);
      if(!focus)return;
      const {sel,typing}=s;
      s.page.focus({preventScroll:true});
      s.sel=sel;s.typing=typing;
      const range=setRange(s);
      scroller.scrollTop=top;
      if(range.collapsed){
        const caret=range.getBoundingClientRect(),box=scroller.getBoundingClientRect();
        if(caret.height&&caret.bottom>box.bottom-24)scroller.scrollTop+=caret.bottom-box.bottom+24;
        else if(caret.height&&caret.top<box.top+8)scroller.scrollTop-=box.top+8-caret.top;
      }
    }
    // Let the browser keep its native insertion and caret whenever the
    // projected paragraph already matches. Repaint only that paragraph if
    // typing changed its markup. A structural edit takes the full draw path.
    function patchInput(s,change){
      if(!paintPart||!segmented(s.page)||!change||s.sel[0]!==s.sel[1])return false;
      const {before,from,to,count}=change;
      if(count!==s.comments.length||before.slice(from,to).includes('\n'))return false;
      const selection=window.getSelection(),node=selection.anchorNode;
      const part=(node?.nodeType===1?node:node?.parentElement)?.closest('.paper-part');
      if(!part||part.parentNode!==s.page)return false;
      const local=position(part);
      if(!local)return false;
      const start=s.sel[0]-local[0],raw=part.textContent;
      const end=start+raw.length,stop=end-(part.nextSibling?1:0);
      const delta=s.body.length-before.length;
      if(from<start||to>stop-delta||from>stop||s.body.slice(from,to+delta).includes('\n')||
         (start>0&&s.body[start-1]!=='\n')||(part.nextSibling?!raw.endsWith('\n'):end!==s.body.length)||
         s.body.slice(start,end)!==raw)return false;
      const html=paintPart(s.row,s.body,s.runs,s.comments,{start,text:s.body.slice(start,stop),
        oldText:before.slice(start,stop-delta),speaker:part.classList.contains('speaker-turn')});
      if(html==null)return false;
      if(markup(part.innerHTML)===html){
        margin?.shift(s.page,s.body,s.comments);
      }else{
        part.innerHTML=html;
        margin?.render(s.page,s.body,s.comments);
        if(document.activeElement===s.page)setRange(s);
      }
      return true;
    }
    function changed(s,change){
      onEdit?.(s.body,s.row,s.runs);
      schedule(s);
      if(!patchInput(s,change))draw(s,document.activeElement===s.page||tools.contains(document.activeElement));
      window.deskEvidence?.changed(s.page);
      controls();
    }
    // Interviews also lose the blank lines between question and answer.
    const manner=s=>({transcript:s.row.tab==='interview'});
    function untidy(s){
      if(s.checked!==s.body||s.checkedRuns!==s.runs){
        s.checked=s.body;s.checkedRuns=s.runs;
        s.untidy=window.deskTidy.needed(s.body,{...manner(s),runs:s.runs});
      }
      return s.untidy;
    }
    function reshape(s,from,to,whole){
      const next=window.deskTidy.apply(s.body,{...manner(s),runs:s.runs,comments:s.comments,from,to});
      if(!next)return null;
      checkTidy?.(s.row,next,whole);
      checkpoint(s);
      if(s.refs)s.refs=new Map(Array.from(s.refs,([key,pos])=>{
        const a=next.caret(pos.start),b=next.caret(pos.end);
        return [key,{start:Math.min(a,b),end:Math.max(a,b)}];
      }));
      s.body=next.body;s.runs=normalize(next.body,next.runs);s.comments=next.comments;
      s.sel=s.sel.map(next.caret);s.typing=null;
      return next;
    }
    function announce(next){
      notify('已整理格式'+(next.moved?'，开头的说明挪到了文末':'')+'。按 ⌘Z 可还原');
    }
    function tidy(s){
      if(!s||s.composing)return;
      if(noteTarget){notify('请先保存或取消批注。');return}
      try{
        s.page.focus({preventScroll:true});
        const next=reshape(s,0,s.body.length,true);
        if(!next){notify('这份资料没有需要整理的格式。');return}
        changed(s);announce(next);
      }catch(error){notify(error.message,5600)}
    }
    function insert(s,value,pasted=false){
      if(s.composing)return;
      remember(s);
      const [a,b]=s.sel;
      value=value.replace(/\r\n?/g,'\n');
      checkpoint(s);replace(s,a,b,value);
      s.sel=[a+value.length,a+value.length];
      // Tidying is a step of its own: the first undo brings the pasted text
      // back exactly as it was, the next one removes it.
      let next;
      if(pasted)try{next=reshape(s,a,a+value.length,false)}catch{}
      changed(s);
      if(next)announce(next);
    }
    function lineBreak(s,continueList){
      const [a,b]=s.sel,start=a?s.body.lastIndexOf('\n',a-1)+1:0;
      const before=s.body.slice(start,a);
      const marker=continueList&&a===b&&before.match(/^(?:•|(\d{1,6})([.、])) /);
      s.typing=null;
      if(!marker)return insert(s,'\n');
      if(before===marker[0]&&(a===s.body.length||s.body[a]==='\n')){
        checkpoint(s);replace(s,start,a,'');s.sel=[start,start];changed(s);return;
      }
      insert(s,'\n'+(marker[1]?String(Number(marker[1])+1)+marker[2]+' ':'• '));
    }
    function readInput(s,event){
      if(s.composing)return;
      let next=s.page.textContent;
      const caret=position(s.page)||[next.length,next.length];
      // In an otherwise empty block the browser may consume the literal
      // newline as a placeholder when committing text (including IME). It
      // was outside the replacement range, so restore it before diffing.
      const [left,right]=s.sel,at=caret[0];
      const restoreBreak=segmented(s.page)&&s.body[right]==='\n'&&at>=left&&
        (event.type==='compositionend'||event.inputType?.startsWith('insert'))&&
        next.slice(at)===s.body.slice(right+1)&&next.slice(0,left)===s.body.slice(0,left);
      if(restoreBreak)next=next.slice(0,at)+'\n'+next.slice(at);
      if(s.body===next){s.sel=caret;if(restoreBreak)draw(s);controls();return}
      const limit=Math.min(s.body.length,next.length);
      let a=0,tail=0;
      while(a<limit&&a<caret[0]&&s.body[a]===next[a])a++;
      while(tail<limit-a&&tail<next.length-caret[0]&&s.body.at(-1-tail)===next.at(-1-tail))tail++;
      if(a&&/[\uD800-\uDBFF]/.test(s.body[a-1]))a--;
      if(tail&&/[\uDC00-\uDFFF]/.test(s.body.at(-tail)))tail--;
      const change={before:s.body,from:a,to:s.body.length-tail,count:s.comments.length};
      checkpoint(s);
      replace(s,a,change.to,next.slice(a,next.length-tail));
      s.sel=caret;changed(s,restoreBreak?null:change);
    }
    function editNote(s,index){
      if(!margin||noteTarget||s.composing)return;
      let [left,right]=s.sel;
      if(index==null){
        index=s.comments.findIndex(([a,b])=>a<=left&&right<=b&&(left!==right||left<b));
        if(index<0&&!s.body.slice(left,right).trim()){
          notify('先选中要批注的文字，再点「批注」。');return;
        }
        if(index<0&&s.comments.some(([a,b])=>a<right&&b>left)){
          notify('选区包含已有批注。点标记处可修改，或另选一段文字。');return;
        }
      }
      const existing=s.comments[index];
      if(existing)[left,right]=existing;
      const range=textRange(s,left,right);
      noteTarget={s,left,right,index,editable:s.page.contentEditable};
      // Freeze only the anchor's text while its unsaved comment is open.
      // The other cards, scroll position and full document remain visible.
      s.page.contentEditable='false';
      tools.inert=true;
      const label=existing?'保存批注':'添加批注';
      composerBox.querySelector('h2').textContent=existing?'编辑批注':label;
      composerBox.querySelector('blockquote').textContent=s.body.slice(left,right);
      composerBox.querySelector('[data-note=delete]').hidden=!existing;
      field.value=existing?.[2]||'';
      submit.textContent=label;submit.disabled=true;
      margin.compose(s.page,s.body,s.comments,index,left,range,composerBox);
      field.focus({preventScroll:true});field.setSelectionRange(field.value.length,field.value.length);
      indicate();
    }
    function closeNote(action){
      if(!noteTarget)return;
      const {s,left,right,index}=noteTarget;
      const save=action==='save',value=field.value.trim();
      if(save&&(submit.disabled||!value))return;
      if(action==='delete'&&!confirm('删除这条批注？正文会保留。'))return;
      if(save||action==='delete'){
        checkpoint(s);
        const next=s.comments.filter((_,i)=>i!==index);
        if(save)next.push([left,right,value]);
        s.comments=next.sort((a,b)=>a[0]-b[0]);
      }
      s.page.contentEditable=noteTarget.editable;
      noteTarget=null;tools.inert=false;
      margin.finish();tools.after(composerBox);field.value='';
      composerBox.querySelector('blockquote').textContent='';
      s.page.focus({preventScroll:true});s.sel=save?[right,right]:[left,right];
      if(save||action==='delete'){changed(s);autosave()}
      else{margin.render(s.page,s.body,s.comments);setRange(s);controls();indicate()}
      if(save||action==='cancel'&&index>=0){
        margin.activate(s.page,s.comments.findIndex(c=>c[0]===left&&c[1]===right));
      }
    }
    listen(composerBox,'click',e=>{
      e.stopPropagation();
      const button=e.target.closest('[data-note]');
      if(button)closeNote(button.dataset.note);
    });
    listen(composerBox,'input',()=>{
      if(!noteTarget)return;
      const {s,index}=noteTarget;
      submit.disabled=!field.value.trim()||field.value.trim()===s.comments[index]?.[2];
    });
    listen(composerBox,'keydown',e=>{
      e.stopPropagation();
      if(e.isComposing||e.keyCode===229)return;
      if(e.key==='Escape'){e.preventDefault();closeNote('cancel');return}
      if((e.metaKey||e.ctrlKey)&&(e.key==='Enter'||e.key.toLowerCase()==='s')){
        e.preventDefault();closeNote('save');
      }
    });
    function command(fmt,color){
      const s=active;
      if(!s||s.composing||noteTarget)return;
      if(document.activeElement===s.page)remember(s);
      if(fmt==='comment'){editNote(s);return}
      if(fmt==='tidy'){tidy(s);return}
      if(headings.includes(fmt)){
        const range=paragraphRange(s),style=headings.indexOf(fmt)<<7;
        if(range[0]!==range[1]){
          checkpoint(s);s.runs=styleRuns(s.body,s.runs,range,fmt);
        }
        s.typing=s.sel[0]===s.sel[1]?(caretStyle(s)&~headingMask)|style:null;
        if(range[0]===range[1]){
          const sel=s.sel,typing=s.typing;
          s.page.focus({preventScroll:true});s.sel=sel;s.typing=typing;setRange(s);controls();return;
        }
      }else if(fmt==='undo'||fmt==='redo'){
        const from=s[fmt],to=fmt==='undo'?s.redo:s.undo;
        if(!from.length)return;
        to.push(snapshot(s));restore(s,from.pop());
      }else if(fmt==='bullet'||fmt==='number'){
        list(s,fmt);
      }else if(s.sel[0]===s.sel[1]){
        const mask=caretStyle(s);
        s.typing=fmt==='clear'?0:color!=null?(mask&~56)|(Number(color)<<3):mask^bits[fmt];
        s.page.focus({preventScroll:true});setRange(s);controls();return;
      }else{
        const runs=styleRuns(s.body,s.runs,s.sel,fmt,color);
        if(JSON.stringify(s.runs)===JSON.stringify(runs))return;
        checkpoint(s);s.runs=runs;
      }
      changed(s);
    }
    function state(page){
      let s=states.get(page);
      if(!s){
        const row=entries[page.closest('article').dataset.row];
        s={page,row,body:row.body,runs:normalize(row.body,row.runs),comments:row.comments||[],sel:[0,0],typing:null,undo:[],redo:[],composing:false};
        s.saved=snapshot(s);states.set(page,s);
      }
      return s;
    }
    // A navigation shortcut only prepares an empty heading. No placeholder
    // or extra line is written to the source until the user types.
    function startHeading(i,style){
      const page=pages.querySelector('article[data-row="'+i+'"] .lib-body');
      if(!page||!headings.includes(style)||dirty())return;
      const s=state(page);
      pressing=false;page.focus({preventScroll:true});
      if(!s.body.endsWith('\n')){
        checkpoint(s);
        s.body+='\n';
      }
      s.sel=[s.body.length,s.body.length];s.typing=headings.indexOf(style)<<7;
      draw(s);controls();
      page.lastElementChild?.scrollIntoView({block:'nearest'});
      notify('在正文末尾输入'+level.selectedOptions[0].textContent+'，回车继续写正文。');
    }
    // Find and replace edits the live text through the same history, comments
    // and autosave as typing. One batch is one undo step per document.
    function stateAt(i){
      const page=pages.querySelector('article[data-row="'+i+'"] .lib-body');
      return page?state(page):null;
    }
    function editable(i){
      const s=stateAt(i);
      if(noteTarget)throw Error('请先保存或取消批注。');
      if(!s||s.composing)throw Error('请先完成正在输入的文字。');
      if(isFixed(s.page))throw Error('这一栏是只读的。');
      return s;
    }
    function replaceText(i,ranges,value){
      const s=editable(i);
      return applyReplacement(s,ranges,value);
    }
    function applyReplacement(s,ranges,value,origins){
      if(origins)s.source={body:s.body,origins};
      checkpoint(s);
      const mark=s.undo.at(-1);
      for(const [a,b] of [...ranges].reverse()){
        // An exact hit in a case-insensitive batch may already be correct.
        // Reapplying it would flatten mixed styles and swallow inner notes.
        if(s.body.slice(a,b)===value)continue;
        // Only replacements inherit the first replaced character's style.
        // Excerpts inserted between paragraphs always start as plain text.
        s.typing=a===b?0:(s.runs.find(r=>r[0]<=a&&a<r[1])?.[2]??0);
        replace(s,a,b,value);
      }
      s.typing=null;
      s.sel=[ranges[0][0]+value.length,ranges[0][0]+value.length];
      if(origins)s.source={body:s.body,origins};
      changed(s);
      return mark;
    }
    function revert(i,mark){
      const s=stateAt(i);
      if(!s||s.composing||noteTarget||s.undo.at(-1)!==mark)return false;
      s.redo.push(snapshot(s));restore(s,s.undo.pop());
      changed(s);
      return true;
    }
    // Revision IDs survive a pane's own undo/redo without retaining its text.
    // Check the entire group before changing any pane.
    function replaceBatch(edits,value){
      const rows=edits.map(([i])=>i),targets=rows.map(editable);
      const revisions=targets.map((s,k)=>{
        const before=s.revision;
        applyReplacement(s,edits[k][1],value,s.source?.body===s.body?s.source.origins:edits[k][2]);
        return {before,after:s.revision};
      });
      return {rows,revisions};
    }
    function revertBatch({rows,revisions}){
      const pending=[];
      for(const [k,i] of rows.entries()){
        const s=editable(i),{before,after}=revisions[k],head=s.undo.at(-1);
        if(s.revision===before)continue; // Already undone from this pane.
        if(!head||s.revision!==after||head.revision!==before)return false;
        pending.push([i,head]);
      }
      for(const [i,mark] of pending)revert(i,mark);
      return true;
    }
    function onPage(type,fn){
      listen(pages,type,e=>{
        const page=e.target.closest('.lib-body');
        if(!page||isFixed(page)&&!['copy','click','pointerdown'].includes(type))return;
        fn(state(page),e);
      });
    }
    // Browser focus changes on press, before the caret or drag selection is
    // placed. Keep the document still until release, including a double click.
    let pressing=false,reveal,scrollShift=0;
    function syncToolbar(){
      if(fixedTools||pressing||noteTarget||events.signal.aborted)return;
      const focus=document.activeElement;
      const show=!!active&&(focus===active.page||tools.contains(focus));
      if(tools.hidden===!show)return;
      const top=pages.scrollTop;
      if(!show){
        tools.hidden=true;
        pages.scrollTop=top-scrollShift;
        scrollShift=0;
        return;
      }
      const before=pages.getBoundingClientRect().top;
      tools.hidden=false;
      // Keep the clicked line in view even at the bottom of the viewport.
      const selection=window.getSelection();
      if(selection.rangeCount&&active.page.contains(selection.anchorNode)){
        const caret=selection.getRangeAt(0).getBoundingClientRect();
        const visible=pages.getBoundingClientRect();
        if(caret.height&&caret.height<=visible.height){
          const delta=top?visible.top-before:0;
          pages.scrollTop=top+Math.max(caret.bottom-visible.bottom,Math.min(delta,caret.top-visible.top));
          scrollShift=pages.scrollTop-top;
        }
      }
    }
    listen(document,'pointerdown',e=>{
      if(noteTarget&&!composerBox.contains(e.target)&&e.isPrimary){
        const {s,index}=noteTarget;
        if(field.value===(s.comments[index]?.[2]||''))closeNote('cancel');
        else if(pages.contains(e.target)){
          e.preventDefault();
          composerBox.scrollIntoView({block:'nearest'});
          field.focus({preventScroll:true});
          notify('请先保存或取消批注。');
          return;
        }
      }
      if(!e.isPrimary||e.target.closest('select')||(tools.hidden&&!pages.contains(e.target)))return;
      clearTimeout(reveal);pressing=true;
    });
    function released(e){
      if(!e.isPrimary||!pressing)return;
      pressing=false;
      reveal=setTimeout(syncToolbar,tools.hidden&&window.getSelection().isCollapsed?240:0);
    }
    listen(document,'pointerup',released);
    listen(document,'pointercancel',released);
    listen(root,'focusout',e=>{
      if(!tools.contains(e.relatedTarget))queueMicrotask(syncToolbar);
    });
    // Deep keeps the toolbar visible while its search field takes focus.
    // Don't show or apply the previous selection's formatting to a search.
    if(fixedTools)listen(root,'focusin',e=>{
      if(!active||tools.contains(e.target)||active.page.contains(e.target))return;
      active=undefined;controls();
    });
    onPage('focusin',s=>{active=s;remember(s);controls();syncToolbar()});
    let notePress;
    onPage('pointerdown',(s,e)=>{
      notePress=e.target.closest('.fmt-comment')?{x:e.clientX,y:e.clientY}:null;
    });
    onPage('click',(s,e)=>{
      const mark=e.target.closest('.fmt-comment');
      // Clicking inside an existing selection does not always collapse it.
      const tap=notePress&&Math.hypot(notePress.x-e.clientX,notePress.y-e.clientY)<5;
      if(margin&&mark&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&(tap||e.detail===0))margin.activate(s.page,Number(mark.dataset.comment));
      notePress=null;
    });
    onPage('focusout',s=>{if(!s.composing&&pending.has(s)&&!failed)autosave()});
    onPage('compositionstart',s=>{s.page.classList.remove('paper-empty');remember(s);s.composing=true;schedule(s);controls()});
    onPage('compositionend',(s,e)=>{s.composing=false;readInput(s,e);s.page.classList.toggle('paper-empty',!s.body);schedule(s);controls()});
    onPage('beforeinput',(s,e)=>{
      if(e.isComposing||s.composing)return;
      remember(s);
      if(!e.cancelable)return;
      if(segmented(s.page)){
        const [a,b]=s.sel;
        // Native deletion across block boundaries may only merge the wrappers,
        // leaving the literal newline behind. Keep a single source of truth.
        if(a!==b&&s.body.slice(a,b).includes('\n')){
          if(e.inputType.startsWith('delete')){e.preventDefault();insert(s,'');return}
          if(e.inputType==='insertText'&&typeof e.data==='string'){e.preventDefault();insert(s,e.data);return}
        }
        const back=e.inputType==='deleteContentBackward'&&s.body[a-1]==='\n';
        const forward=e.inputType==='deleteContentForward'&&s.body[a]==='\n';
        if(a===b&&(back||forward)){
          e.preventDefault();
          const pos=back?a-1:a;
          checkpoint(s);replace(s,pos,pos+1,'');s.sel=[pos,pos];s.typing=null;changed(s);return;
        }
      }
      if(e.inputType==='insertLineBreak'||e.inputType==='insertParagraph'){
        e.preventDefault();lineBreak(s,e.inputType==='insertParagraph');
      }else if(e.inputType==='historyUndo'||e.inputType==='historyRedo'){
        e.preventDefault();command(e.inputType==='historyUndo'?'undo':'redo');
      }else if(e.inputType.startsWith('format')||['insertFromPaste','insertFromDrop','deleteByDrag'].includes(e.inputType)){
        e.preventDefault();
      }
    });
    onPage('input',(s,e)=>{if(!e.isComposing)readInput(s,e)});
    // Visual block separators must never add newlines to copied text.
    for(const action of ['copy','cut'])onPage(action,(s,e)=>{
      if(!segmented(s.page)||s.composing||!e.clipboardData||noteTarget)return;
      const pos=position(s.page);
      if(!pos||pos[0]===pos[1])return;
      e.clipboardData.setData('text/plain',s.body.slice(...pos));e.preventDefault();
      if(action==='cut')insert(s,'');
    });
    onPage('drop',(s,e)=>e.preventDefault());
    onPage('paste',(s,e)=>{
      e.preventDefault();
      const plain=e.clipboardData?.getData('text/plain');
      if(plain)insert(s,plain,true);
    });
    onPage('keydown',(s,e)=>{
      if(e.isComposing||s.composing||e.keyCode===229)return;
      // Plaintext WebKit and Chromium may report Enter and Shift+Enter as the
      // same beforeinput type. Handle the actual key while modifiers are known.
      if(e.key==='Enter'&&!e.metaKey&&!e.ctrlKey){
        e.preventDefault();remember(s);lineBreak(s,!e.shiftKey&&!e.altKey);return;
      }
      if(!(e.metaKey||e.ctrlKey))return;
      if(e.altKey&&/^Digit[0123]$/.test(e.code)){
        e.preventDefault();command(headings[Number(e.code.at(-1))]);return;
      }
      if(e.altKey)return;
      const key=e.key.toLowerCase();
      const fmt=e.shiftKey?{z:'redo',m:'comment'}[key]:{b:'bold',i:'italic',u:'underline',z:'undo',y:'redo'}[key];
      if(fmt){e.preventDefault();command(fmt)}
      if(key==='a'){e.preventDefault();window.getSelection().selectAllChildren(s.page);remember(s);controls()}
    });
    listen(document,'selectionchange',()=>{
      if(!active||active.composing||document.activeElement!==active.page)return;
      remember(active);controls();
    });
    listen(tools,'mousedown',e=>{remember(active);if(!e.target.closest('select'))e.preventDefault()});
    listen(level,'change',()=>{pressing=false;command(level.value)});
    listen(tools,'click',e=>{
      e.stopPropagation();
      const button=e.target.closest('button');
      if(button&&!button.disabled)command(button.dataset.fmt,button.dataset.fmtColor);
    });
    listen(issue,'click',e=>{
      e.stopPropagation();
      if(noteTarget){notify('请先保存或取消批注。');return}
      if(!failed||job)return;
      const {s}=failed,key=e.target.dataset.recover;
      if(key==='retry'){failed=null;autosave()}
      if(key==='locate'){s.page.focus();s.page.scrollIntoView({block:'center'})}
      if(key==='reset'&&confirm('放弃这条资料未保存的修改？其他资料会保留。')){
        Object.assign(s,s.saved);s.redo.length=s.undo.length=0;
        pending.delete(s);failed=null;draw(s,false);window.deskEvidence?.changed(s.page);
        onEdit?.(s.body,s.row,s.runs);controls();indicate();autosave();
      }
    });
    listen(window,'blur',()=>{pressing=false;if(pending.size&&!failed)autosave()});
    function prepare(field){
      if(!isFixed(field)&&field.contentEditable!=='plaintext-only')field.contentEditable='true';
      const row=entries[field.closest('article').dataset.row];
      // Insert clean text through this editor's usual undo and autosave path.
      // References and question tags never become part of a document.
      window.deskEvidence?.attach(field,row,{
        refs:()=>states.get(field)?.refs,
        selection:()=>position(field),
        range:(a,b)=>textRange(state(field),a,b),
        ranges:items=>items.length?textRanges(state(field),items):[],
        insertExcerpt(value,expected,at){
          const s=state(field);
          if(events.signal.aborted||!field.isConnected||row.tab!=='story'||s.composing||dirty()||s.body!==expected)
            throw Error('稿子已变化，请核对后重新摘入。');
          field.focus({preventScroll:true});
          replaceText(field.closest('article').dataset.row,[[at,at]],value);
        }
      });
      if(row.comments?.length)margin?.render(field,row.body,row.comments);
      field.classList.toggle('paper-empty',!field.textContent);
      if(field.textContent.endsWith('\n')&&!segmented(field))field.append(document.createElement('br'));
    }
    pages.querySelectorAll('.lib-body').forEach(prepare);
    // A document that leaves the screen takes its history along. It must be saved first.
    function detach(page){
      const s=states.get(page);
      if(s&&(pending.has(s)||failed?.s===s||noteTarget?.s===s))throw Error('请先完成当前输入。');
      window.deskEvidence?.detach(page);
      margin?.render(page,'',[]);
      states.delete(page);
      if(active===s)active=undefined;
      controls();
    }
    tools.hidden=!fixedTools;
    indicate();controls();
    return {dirty,flush,attach:prepare,detach,startHeading,showComment:margin?.activate,
      text:i=>stateAt(i)?.body??'',replaceText,revert,replaceBatch,revertBatch,tidy:i=>tidy(stateAt(i)),
      dispose(){clearTimeout(timer);clearTimeout(reveal);events.abort();margin?.dispose()}};
  }
  window.deskPaper=Object.freeze({toolbar,mount,readOnly});
})();
