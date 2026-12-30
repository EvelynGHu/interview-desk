// 深度: several documents side by side, to read against each other while writing.
// Every pane edits the original field through the shared editor. No text is copied.
(()=>{
  'use strict';
  const limit=5,snap=60,strip={x:32,y:37};
  const kinds={interview:'采访',research:'公开资料',outline:'访纲',invite:'约访话术',private:'私人笔记'};
  const hints={interview:'在这里写或粘贴采访记录。',research:'写下公开资料或粘贴原文，把来源网址单独放一行。',
    outline:'在这里写访纲。',invite:'写给这位受访者的邀约。',private:'记下需要核实的线索和下次要问的问题。'};
  // Every visit draws another colour card from cards.js. Each kind of document has its own
  // place on the card. A second one of the same kind takes a colour that is free, so no
  // two panes on screen look alike.
  const slots=['interview','outline','research','topic','story'];
  let card='',back=null;
  const fx=window.deskEffects,idle=()=>(Number(document.documentElement.dataset.deepIdle)||120)*1000;
  // `effect` is a picture, or 自动, 随机 or nothing at all. `when` and `where` belong to a single
  // picture: one pane, or empty for all of them. `shade` makes all pages lighter (down to -5)
  // or darker (up to 5), and `plain` leaves them without a colour card. `deck` is the tarot
  // deck that the next card comes from.
  const lookOf=x=>({effect:[fx.modes,fx.names].some(list=>Object.hasOwn(list,x?.effect))?x.effect:'auto',when:Object.hasOwn(fx.times,x?.when)?x.when:'idle',
    shade:Number.isInteger(x?.shade)?Math.max(-5,Math.min(5,x.shade)):0,where:typeof x?.where==='string'?x.where:'',plain:x?.plain===true,deck:x?.deck==='mucha'?'mucha':'bird'});
  let look=lookOf(),watching,tools,sourceVisit=false;
  // Left to right, then the stack in the first column. Sizes are shares of the open space.
  let panes=[],cols=[],rows=[],entries=[],editor,updated=false,timer,last='';
  const root=()=>$('#deep'),stage=()=>$('#deep .deep-cols');
  const personOf=(id,from=data)=>from.people.find(p=>p.id===id);
  const same=(pane,id,tab)=>pane.id===id&&pane.tab===tab;
  const fields=(d,tab)=>[tab,'formats_'+tab,'origins_'+tab].map(k=>d?.[k]||'');
  const dirty=()=>!!editor?.dirty();
  const flush=async()=>{await editor?.flush()};

  function rowOf(id,tab){
    if(Object.hasOwn(topicDocs,tab)){
      if(topicDocs[tab].id!==id)return null;
      const row=topicRow(data,tab);
      return {...row,label:row.name};
    }
    const p=personOf(id);
    if(!p||!Object.hasOwn(kinds,tab))return null;
    return {id,tab,name:p.name,label:p.name+' · '+kinds[tab],locked:!!p.stop&&(tab==='outline'||tab==='invite'),
      body:(p.drafts[tab]||'').replace(/\r\n?/g,'\n'),runs:window.deskDraftRuns(p.drafts,tab),
      comments:window.deskDraftComments(p.drafts,tab),stored:fields(p.drafts,tab)};
  }
  // Find/replace never adds or removes line breaks. Keep per-line attribution
  // even if an assistant's passage is renamed or shares text with another line.
  function replacementOrigins(row,body){
    const {tab,stored}=row;
    if(!stored||!['interview','private','research'].includes(tab))return;
    const [prior,,tags]=stored;
    if(tags&&!/[au]/.test(tags))return;
    return window.deskDraftPatch({[tab]:prior,['origins_'+tab]:tags},tab,body,[],[]).origins;
  }
  async function save(row,snapshot){
    await window.deskSticky?.flush();
    if(topicDocs[row.tab]){if(await saveTopic(row,snapshot))updated=true;return}
    const {id,tab}=row,base=data,stored=personOf(id)?.drafts;
    if(!stored||JSON.stringify(fields(stored,tab))!==JSON.stringify(row.stored))
      throw Error('这份文档已在别处修改。请先复制当前文字，再返回采访台核对。');
    // As on the person's page: emptying saves like any other edit, and an undo
    // must not credit lines from the assistant to the reporter.
    const empty=!snapshot.body.trim(),before=!stored[tab]&&row.emptied,expectedFormats=stored['formats_'+tab]||'';
    if(empty&&!stored[tab])return;
    // Project formatting and comments against the preserved sources, while
    // still checking the real stored revision above and expected formats below.
    const source=snapshot.source;
    const basis=source?{[tab]:source.body,['origins_'+tab]:source.origins}:before||stored;
    const change=empty?{body:'',clear:true,formats:'',expectedFormats}:
      window.deskDraftPatch(basis,tab,snapshot.body,snapshot.runs,snapshot.comments);
    if((before||source)&&!empty){delete change.formatOnly;change.expectedFormats=expectedFormats}
    if(change.formatOnly&&change.formats===change.expectedFormats)return;
    const result=await write({op:'write',id,tab,...change}),saved=personOf(id,result)?.drafts;
    if(data!==base||result.project!==base.project||!saved||(saved[tab]||'')!==change.body)
      throw Error('保存结果有变化，请先保留当前文字，再返回采访台核对。');
    row.emptied=empty?stored:null;
    data=result;updated=true;row.stored=fields(saved,tab);
  }

  // Give every paragraph its own box. Source controls can sit below it
  // without ever becoming editable text or part of a copied passage.
  const paint=(row,body,runs,comments,asParts)=>libraryBody(row,body,runs,'',comments,asParts,true);
  function build(id,tab,at=0){
    const row=rowOf(id,tab);
    if(!row)return null;
    const el=document.createElement('section'),index=entries.push(row)-1;
    el.className='deep-pane';
    el.setAttribute('aria-label',row.label);
    el.innerHTML=`<div class="deep-head">
        <button type="button" class="deep-name" data-do="deep-swap"><span>${esc(row.label)}</span>${ic('down',13)}</button>
        <div class="fill"></div>${row.locked?'<small>已归档</small>':''}<small class="deep-count"><strong></strong><span></span></small>
        <span class="deep-outline" title="跳到小标题">${ic('outline',15)}<select aria-label="跳到${esc(row.label)}的小标题"></select></span>
        ${b('deep-drop','','close','icon','关掉这一栏')}
      </div>
      <div class="deep-scroll paper-scroll"><article data-row="${index}"><p class="lib-body" role="textbox" aria-multiline="true"
        aria-label="${esc(row.label)}正文" data-placeholder="${esc(row.locked?'本轮已停止联系。':topicDocs[tab]?.hint||hints[tab])}"
        contenteditable="${row.locked?'false':'plaintext-only'}" aria-readonly="${!!row.locked}" spellcheck="false" autocorrect="off">${paint(row,row.body,row.runs,row.comments)}</p></article></div>`;
    const pane={id,tab,row,el,page:el.querySelector('.lib-body'),scroll:el.querySelector('.deep-scroll'),at,by:0,fresh:true,seen:Date.now()};
    describe(pane,row.body,row.runs);
    return pane;
  }
  // Use the same non-whitespace Unicode character count for both numbers.
  const lengthOf=text=>[...text.replace(/\s/g,'')].length;
  function showCount(pane,selected=null){
    const label=pane.el.querySelector('.deep-count'),total=pane.total;
    pane.selected=selected;
    label.classList.toggle('has-selection',selected!==null);
    label.firstElementChild.textContent=selected===null?'':'已选 '+selected.toLocaleString('zh-CN')+' 字';
    label.lastElementChild.textContent=selected===null?(total?total+' 字':''):' / 共 '+(total||'0')+' 字';
    label.title=label.textContent;
    if(selected===null)delete pane.el.dataset.selection;
    else pane.el.dataset.selection=label.firstElementChild.textContent;
  }
  function countSelection(){
    const selection=getSelection();
    const range=selection?.rangeCount&&!selection.isCollapsed&&!document.activeElement?.matches('input,textarea,select')
      ?selection.getRangeAt(0):null;
    for(const pane of panes){
      const count=range&&pane.page.contains(range.commonAncestorContainer)?lengthOf(range.toString()):null;
      if(count!==pane.selected)showCount(pane,count);
    }
  }
  // The length and the outline in a pane's title bar.
  function describe(pane,body,runs){
    const items=headingsOf(body,runs),key=JSON.stringify(items),count=lengthOf(body);
    pane.total=count?count.toLocaleString('zh-CN'):'';
    showCount(pane);
    if(pane.outline===key)return;
    pane.outline=key;
    const menu=pane.el.querySelector('.deep-outline');
    menu.hidden=!items.length;
    menu.lastElementChild.innerHTML='<option value="" disabled selected>跳到小标题</option>'+items.map((t,i)=>
      `<option value="${i}">${'　'.repeat(t.level-1)}${esc(t.label.slice(0,40))}</option>`).join('');
  }

  // ----- Reading position: the character at the top of a pane, not a number of pixels,
  // so that the same line stays there when a drag wraps the text differently.
  function point(page,at){
    const walk=document.createTreeWalker(page,NodeFilter.SHOW_TEXT);
    let from=0,node;
    while((node=walk.nextNode())){
      if(at<from+node.length)return [node,at-from];
      from+=node.length;
    }
  }
  function lineTop(node,offset){
    const range=document.createRange();
    range.setStart(node,offset);range.setEnd(node,Math.min(node.length,offset+1));
    return Array.from(range.getClientRects()).find(r=>r.height)?.top;
  }
  function mark(pane){
    const {scroll,page}=pane;
    if(!scroll.isConnected||!scroll.clientHeight||!scroll.clientWidth)return;
    if(scroll.scrollTop<8){pane.at=pane.by=0;return}
    const box=scroll.getBoundingClientRect(),x=page.getBoundingClientRect().left+4;
    for(let dy=6;dy<Math.min(box.height,220);dy+=12){
      const found=document.caretRangeFromPoint(x,box.top+dy),node=found?.startContainer;
      if(node?.nodeType!==3||!page.contains(node))continue;
      const before=document.createRange();
      before.setStart(page,0);before.setEnd(node,found.startOffset);
      const top=lineTop(node,found.startOffset);
      if(top===undefined)continue;
      pane.at=before.toString().length;pane.by=top-box.top;
      return;
    }
  }
  function settle(pane){
    const {scroll,page,at,by}=pane;
    if(!scroll.clientHeight)return;
    // A line break may have no box of its own. Then the next character will do.
    let top;
    for(let k=0;at&&k<40&&top===undefined;k++){
      const target=point(page,at+k);
      if(!target)break;
      top=lineTop(...target);
    }
    if(top===undefined)scroll.scrollTop=0;
    else scroll.scrollTop+=top-scroll.getBoundingClientRect().top-by;
  }
  let locatorTimer;
  function jump(pane,item){
    const from=point(pane.page,item.start),to=point(pane.page,item.end-1);
    if(!from||!to)return;
    const range=document.createRange();
    range.setStart(...from);range.setEnd(to[0],to[1]+1);
    const top=lineTop(...from);
    if(top!==undefined)pane.scroll.scrollTop+=top-pane.scroll.getBoundingClientRect().top-Math.min(80,pane.scroll.clientHeight*.18);
    if(window.CSS?.highlights&&window.Highlight){
      const locator=new Highlight(range);
      if('priority' in locator)locator.priority=1;
      CSS.highlights.set('lib-locator',locator);
      clearTimeout(locatorTimer);
      locatorTimer=setTimeout(()=>{
        if(CSS.highlights.get('lib-locator')===locator)CSS.highlights.delete('lib-locator');
      },3200);
    }
    else tools?.highlight(pane,range);
    remember();
  }

  // ----- Sizes
  const equal=n=>Array.from({length:n},()=>({size:1/n,shut:false,was:0,from:-1}));
  function level(items){
    const total=items.reduce((n,x)=>n+(x.shut?0:x.size),0);
    if(total>0)for(const x of items)if(!x.shut)x.size/=total;
  }
  const groups=()=>{
    const columns=[...stage().querySelectorAll(':scope>.deep-col')];
    return {x:{items:cols,els:columns},y:{items:rows,els:[...columns[0].querySelectorAll(':scope>.deep-pane')]}};
  };
  function size(){
    for(const [axis,{items,els}] of Object.entries(groups()))items.forEach((item,i)=>{
      els[i].classList.toggle('shut',item.shut);
      els[i].style.flex=item.shut?`0 0 ${strip[axis]}px`:`${item.size*100} 1 0px`;
    });
    for(const {el} of panes){
      const shut=!!el.closest('.shut'),name=el.querySelector('.deep-name'),label=el.getAttribute('aria-label');
      name.title=shut?'展开 '+label:label+'　点击换成别的文档，拖动可以换位置';
      if(shut)name.setAttribute('aria-expanded','false');else name.removeAttribute('aria-expanded');
    }
  }
  // Open a folded pane at the width it had, and take the space back from the
  // neighbour that received it.
  function expand(items,i){
    panes.forEach(mark);
    const item=items[i],least=1/(items.length*2),want=Math.max(item.was||0,least),other=items[item.from];
    if(other&&!other.shut&&other.size-want>least/2)other.size-=want;
    else for(const x of items)if(!x.shut)x.size*=1-want;
    item.shut=false;item.size=want;
    level(items);size();panes.forEach(settle);remember();
  }
  function unfold(pane){
    const {x,y}=groups(),col=pane.el.closest('.deep-col.shut');
    if(col)expand(cols,x.els.indexOf(col));
    if(pane.el.classList.contains('shut'))expand(rows,y.els.indexOf(pane.el));
    fx.touch(pane,{type:'keydown'});
  }
  // Open a source from an excerpt without replacing a writer's other panes.
  function reveal(id,tab,range){
    if(isDirty())throw Error('请先完成当前输入。');
    if(!rowOf(id,tab))throw Error('找不到这份文档。');
    if(!root()){
      // A quick jump from outside Deep shouldn't replace yesterday's layout.
      // Keep the new one if there wasn't a layout yet, or if the user picks one.
      open([[id,tab]]);
      sourceVisit=true;
      const section=root(),before=JSON.stringify(look),oldCard=card;
      request({op:'deepLayout',project:data.project}).then(reply=>{
        if(section!==root())return;
        if(!reply.value?.docs?.length){sourceVisit=false;remember()}
        if(reply.look&&before===JSON.stringify(look)&&oldCard===card&&!modal.open){
          look=lookOf(reply.look);draw(card);fx.watch();
        }
      }).catch(()=>{});
    }
    let pane=panes.find(p=>same(p,id,tab));
    if(!pane){
      if(panes.length>=limit)throw Error('已经打开五份文档，请先关闭一栏。');
      place([...panes.map(p=>[p.id,p.tab]),[id,tab]]);
      pane=panes.find(p=>same(p,id,tab));
    }
    tools?.closeFind(false);
    unfold(pane);
    if(range&&range.end>range.start&&range.start>=0&&range.end<=pane.page.textContent.length)jump(pane,range);
    remember();
    return pane.page;
  }
  function colour(){
    const used=new Set(),rest=[];
    for(const pane of panes){
      const slot=slots.indexOf(pane.tab);
      if(slot<0||used.has(slot))rest.push(pane);else{used.add(slot);pane.slot=slot}
    }
    for(const pane of rest){
      // Keep the colour it already had, if nobody else needs it.
      if(pane.slot===undefined||used.has(pane.slot))pane.slot=[2,3,0,1,4].find(x=>!used.has(x));
      used.add(pane.slot);
    }
    const bare=look.plain?window.deskCards.plain(theme(),back,look.shade):null;
    stage().classList.toggle('plain',!!bare);
    stage().style.setProperty('--edge',bare?.vars['--edge']||'');
    for(const {el,slot} of panes){
      const {dim,vars}=bare||window.deskCards.dress(card,slot,back,look.shade);
      el.classList.toggle('dim',dim);
      for(const [key,value] of Object.entries(vars))el.style.setProperty(key,value);
    }
  }
  const theme=()=>{const css=getComputedStyle(document.documentElement);return Object.fromEntries(['paper','side','mint','ink','pine'].map(k=>[k,css.getPropertyValue('--'+k).trim()]))};
  function draw(name=''){
    const others=window.deskCards.names.filter(x=>x!==card);
    card=look.plain?'':name||others[Math.floor(Math.random()*others.length)];
    if(panes.length)colour();
  }
  // The picture behind the desk shines through, so the colours have to know it.
  function behind(){
    const wall=$('#desk-wall'),img=wall?.querySelector('img');
    back=null;
    if(!img)return;
    const look=()=>{back=window.deskCards.behind(img,getComputedStyle(wall).backgroundColor.match(/\d+/g).slice(0,3).map(Number))};
    if(img.complete)look();
    else img.addEventListener('load',()=>{if(root()){look();colour()}},{once:true});
  }
  // Up to three documents share the width. From the fourth on, the first
  // column is a stack and the last two documents keep a full column each.
  const shape=n=>({c:Math.min(n,3),r:Math.max(1,n-2)});
  function arrange(){
    const {c,r}=shape(panes.length),box=stage();
    if(cols.length!==c)cols=equal(c);
    if(rows.length!==r)rows=equal(r);
    const split=(axis,i)=>{
      const el=document.createElement('div');
      el.className='deep-split';el.dataset.axis=axis;el.dataset.i=i;el.tabIndex=0;
      el.setAttribute('role','separator');
      el.setAttribute('aria-orientation',axis==='x'?'vertical':'horizontal');
      el.title='拖动调整大小，拖到底收起，双击恢复平均';
      el.setAttribute('aria-label',el.title);
      return el;
    };
    const parts=[];
    for(let i=0;i<c;i++){
      const col=document.createElement('div');
      col.className=!i&&r>1?'deep-col deep-stack':'deep-col';
      for(const [k,pane] of (i?[panes[r+i-1]]:panes.slice(0,r)).entries()){
        if(k)col.append(split('y',k-1));
        pane.el.style.flex='';
        pane.el.classList.remove('shut');
        col.append(pane.el);
      }
      if(i)parts.push(split('x',i-1));
      parts.push(col);
    }
    box.replaceChildren(...parts);
    box.classList.toggle('deep-one',panes.length===1);
    colour();size();
    for(const pane of panes)if(pane.fresh){editor.attach(pane.page);pane.fresh=false}
    // Moving a pane collapses its old DOM ranges, including the marks in
    // neighbouring documents when a column was closed. Rebind before scrolling.
    window.CSS?.highlights?.delete('lib-locator');
    window.deskEvidence?.reflow();
    panes.forEach(settle);
    tools?.changed(true);
  }
  function place(list){
    const next=[];
    for(const [id,tab,at] of list){
      if(next.some(p=>same(p,id,tab)))continue;
      const pane=panes.find(p=>same(p,id,tab))||build(id,tab,at);
      if(pane)next.push(pane);
    }
    if(!next.length)throw Error('先选一份文档。');
    panes.forEach(mark);
    replace(next);
  }
  function replace(next){
    for(const pane of panes)if(!next.includes(pane)){window.deskSeason?.drop(pane.el);editor.detach(pane.page);pane.el.remove()}
    // A document that was just added must not hide in a folded column.
    if(panes.length&&next.length!==panes.length)for(const items of [cols,rows]){
      for(const x of items)if(x.shut){x.shut=false;x.size=x.was||1/items.length}
      level(items);
    }
    panes=next;
    arrange();
  }

  // ----- Dragging a divider. There is no smallest width: a pane that is dragged
  // to its end folds into a strip with its name.
  function resize(split,e){
    const axis=split.dataset.axis,i=Number(split.dataset.i),{items,els}=groups()[axis];
    const start=axis==='x'?e.clientX:e.clientY,edge=strip[axis];
    const px=els.map(el=>el.getBoundingClientRect()[axis==='x'?'width':'height']),was=items.map(x=>({...x}));
    let frame=0,delta=0;
    panes.forEach(mark);
    function update(){
      frame=0;
      items.forEach((x,k)=>Object.assign(x,was[k]));
      const right=delta>0,grow=right?i:i+1;
      let give=right?i+1:i;
      while(items[give]?.shut)give+=right?1:-1;
      if(delta&&items[give]){
        const by=Math.min(Math.abs(delta),px[give]-edge),now=px.slice();
        now[grow]+=by;now[give]-=by;
        if(!was[grow].shut||now[grow]>=snap){
          items[grow].shut=false;
          if(now[give]<snap){
            now[grow]+=now[give]-edge;
            Object.assign(items[give],{shut:true,was:was[give].size,from:grow});
          }
          items.forEach((x,k)=>{if(!x.shut)x.size=now[k]});
          level(items);
        }
      }
      size();panes.forEach(settle);
    }
    follow(split,e,ev=>{
      delta=(axis==='x'?ev.clientX:ev.clientY)-start;
      if(!frame)frame=requestAnimationFrame(update);
    },()=>{
      if(frame){cancelAnimationFrame(frame);update()}
      split.classList.remove('on');document.body.classList.remove('deep-resizing-'+axis);
      remember();
    });
    split.classList.add('on');document.body.classList.add('deep-resizing-'+axis);
  }
  function follow(el,e,move,done){
    const stop=new AbortController(),on=(type,fn)=>el.addEventListener(type,fn,{signal:stop.signal});
    el.setPointerCapture(e.pointerId);
    on('pointermove',move);
    for(const type of ['pointerup','pointercancel','lostpointercapture'])on(type,ev=>{stop.abort();done(ev)});
  }
  function average(axis){
    panes.forEach(mark);
    if(axis==='x')cols=equal(cols.length);else rows=equal(rows.length);
    size();panes.forEach(settle);remember();
  }
  // ----- Dragging a title bar onto another pane swaps the two.
  function carry(pane,e){
    const head=pane.el.querySelector('.deep-head'),stop=new AbortController();
    let ghost,target;
    const aim=next=>{target?.el.classList.remove('deep-target');target=next;target?.el.classList.add('deep-target')};
    const on=(type,fn)=>window.addEventListener(type,fn,{signal:stop.signal});
    function end(){
      stop.abort();ghost?.remove();pane.el.classList.remove('deep-moving');
      document.body.classList.remove('deep-carrying');
      const to=target;aim(null);
      return to;
    }
    on('pointermove',ev=>{
      if(!ghost){
        if(Math.hypot(ev.clientX-e.clientX,ev.clientY-e.clientY)<7)return;
        ghost=document.createElement('div');
        ghost.className='deep-ghost';ghost.textContent=pane.row.label;
        document.body.append(ghost);
        pane.el.classList.add('deep-moving');document.body.classList.add('deep-carrying');
      }
      ghost.style.transform=`translate(${ev.clientX+12}px,${ev.clientY+10}px)`;
      const over=document.elementFromPoint(ev.clientX,ev.clientY)?.closest('.deep-pane');
      const next=panes.find(p=>p.el===over);
      if(next!==target)aim(next===pane?null:next);
    });
    on('pointercancel',end);
    on('pointerup',()=>{
      const moved=!!ghost,to=end();
      if(!moved)return;
      // Releasing over the same title bar would otherwise count as a click on it.
      const block=ev=>{ev.stopPropagation();ev.preventDefault()};
      window.addEventListener('click',block,{capture:true,once:true});
      setTimeout(()=>window.removeEventListener('click',block,{capture:true}),0);
      if(!to)return;
      flush().then(()=>{swap(pane,to);remember()}).catch(problem);
    });
  }
  function swap(one,two){
    panes.forEach(mark);
    const i=panes.indexOf(one),j=panes.indexOf(two);
    [panes[i],panes[j]]=[two,one];
    arrange();
  }

  // ----- The palette: colour cards and effects.
  const spot=pane=>pane.id+'/'+pane.tab,only=()=>panes.find(p=>spot(p)===look.where);
  function decorate(){
    const dots=name=>window.deskCards.swatches(name).map(c=>`<i style="background:${c}"></i>`).join('');
    const chip=(kind,key,label)=>`<button type="button" class="deep-chip" data-${kind}="${esc(key)}">${esc(label)}</button>`;
    const chips=(kind,list)=>list.map(([key,label])=>chip(kind,key,label)).join('');
    popup('色卡和特效',`<p class="deep-label">色卡<small id="deep-card"></small><span>${chip('plain','on','关闭色卡')}</span></p>
      <div class="deep-cards">${window.deskCards.names.map(name=>`<button type="button" data-card="${name}"><span>${dots(name)}</span>${name}</button>`).join('')}</div>
      <div class="deep-shade"><strong>深浅</strong><span>浅</span><input type="range" min="-5" max="5" step="1" value="${look.shade}" aria-label="整体深浅"><span>深</span><small id="deep-shade"></small></div>
      <p class="deep-label">特效<small id="deep-mode"></small><span>${chips('effect',Object.entries(fx.modes))}</span></p>
      <div class="deep-chips fx-grid" role="group" aria-label="选择特效">${chips('effect',Object.entries(fx.names))}</div>
      <div id="fx-note" hidden><small id="fx-hint"></small><button type="button" id="fx-sound" hidden></button></div>
      <div class="deep-single">${panes.length>1?`<p class="deep-label" id="deep-where"></p><div class="deep-chips">${chips('where',[['',' '],...panes.map(p=>[spot(p),p.row.label])])}</div>`:''}
      <p class="deep-label">什么时候出现<small id="deep-when"></small></p>
      <div class="deep-chips">${chips('when',Object.entries(fx.times))}</div></div>
      <p class="deep-label">塔罗牌<small>从哪副牌里抽</small><span>${chips('deck',Object.entries(window.deskTarot.names))}</span></p>`,'',null,true);
    // Beside the pages instead of over them, and without a veil: the colours are the point.
    modal.classList.add('deep-decor');
    const q=s=>modal.querySelector(s),range=q('.deep-shade input');
    const sound=q('#fx-sound');
    const caption=()=>{
      const match=fx.sounds[look.effect],playing=match&&tools?.playing()===match[0];
      sound.hidden=!match||!tools;
      if(!sound.hidden){
        sound.textContent=(playing?'暂停':'播放')+match[1];
        sound.setAttribute('aria-pressed',String(playing));
      }
    };
    sound.addEventListener('sync',caption);
    sound.onclick=()=>{const pair=fx.sounds[look.effect];if(pair)tools?.pair(pair[0])};
    for(const el of q('.fx-grid').children)el.title=fx.hints[el.dataset.effect]||'';
    const mark=()=>{
      const {effect,when,shade,plain,deck}=look,claw=effect==='claw',now={card,effect,when,deck,where:only()?look.where:'',plain:plain?'on':''};
      for(const kind of Object.keys(now))for(const el of modal.querySelectorAll(`[data-${kind}]`))
        el.setAttribute('aria-pressed',String(el.dataset[kind]===now[kind]));
      q('.deep-cards').classList.toggle('off',plain);
      q('#deep-card').textContent=plain?'用采访台自己的纸色':'每次打开「深度」随机换一张';
      q('#deep-shade').textContent=shade?(shade<0?'调浅 ':'调深 ')+Math.abs(shade):'原色';
      q('#deep-mode').textContent={auto:'2 分钟没碰的一栏，随机来一个',random:'隔几分钟来一个，在哪也随机',off:''}[effect]??'';
      q('#fx-note').hidden=!fx.hints[effect];
      q('#fx-hint').textContent=fx.hints[effect]||'';
      caption();
      q('.deep-single').hidden=Object.hasOwn(fx.modes,effect);
      if(q('#deep-where')){q('#deep-where').textContent=claw?'字丢到哪一栏':'放在哪一栏';q('[data-where=""]').textContent=claw?'空着的那一栏':fx.solitary(effect)?'一次一栏':'每一栏'}
      q('#deep-when').textContent=(fx.solitary(effect)?{idle:'栏目闲置 2 分钟后才来，动笔就离开',always:'偶尔来访，收起后休息一阵再出现'}:claw?{idle:'只抓 2 分钟没碰的栏目，点进去字就回来',always:'一直在抓，正在写的那一栏除外'}:{idle:'2 分钟没碰的栏目才有，点进去慢慢淡出',always:'一直都在，正在写的地方不会被盖住'})[when];
    };
    const keep=()=>{request({op:'deepLayout',project:data.project,look}).catch(()=>{});mark()};
    range.oninput=()=>{look.shade=Number(range.value);colour();mark()};
    range.onchange=keep;
    range.ondblclick=()=>{range.value=look.shade=0;colour();keep()};
    q('form').onclick=e=>{
      const el=e.target.closest('[data-card],[data-plain],[data-effect],[data-when],[data-where],[data-deck]');
      if(!el)return;
      e.stopPropagation();
      const {card:name,plain,effect,where,when,deck}=el.dataset;
      if(deck){look.deck=deck;window.deskTarot.change(root(),deck);keep();return}
      if(name||plain){
        const was=look.plain;
        look.plain=!!plain&&!was;draw(name);
        if(look.plain===was)mark();else keep();
        return;
      }
      // Pressed once more, the switch brings back the usual one.
      if(effect)look.effect=effect==='off'&&look.effect==='off'?'auto':effect;
      if(where!==undefined)look.where=where;
      if(when)look.when=when;
      fx.choose(effect?'effect':when?'when':'where');
      keep();
    };
    mark();
  }
  // A click beside this one dialog closes it.
  modal.addEventListener('pointerdown',e=>{
    if(e.target!==modal||!modal.classList.contains('deep-decor'))return;
    const r=modal.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dismiss(true);
  });

  // ----- The arrangement is remembered per topic, on this Mac only.
  function store(){
    clearTimeout(timer);
    if(!root()||!panes.length||sourceVisit)return;
    panes.forEach(mark);
    const plain=items=>items.map(x=>[Number(x.size.toFixed(4)),x.shut?1:0,Number((x.was||0).toFixed(4)),x.from]);
    const value={docs:panes.map(p=>[p.id,p.tab,p.at]),cols:plain(cols),rows:plain(rows)},text=JSON.stringify(value);
    if(text===last)return;
    last=text;
    return request({op:'deepLayout',project:data.project,value}).catch(()=>{});
  }
  function remember(wait=900){clearTimeout(timer);timer=setTimeout(store,wait)}
  function sizesFrom(list,n){
    if(!Array.isArray(list)||list.length!==n||!list.every(x=>Array.isArray(x)&&x[0]>=0&&x[0]<=1))return equal(n);
    const items=list.map(([value,shut,was,from])=>({size:value,shut:!!shut,was:Number(was)||0,from:Number.isInteger(from)?from:-1}));
    if(items.every(x=>x.shut||!x.size))return equal(n);
    level(items);
    return items;
  }

  function open(list,saved){
    sourceVisit=false;
    library.close();
    if($('#draft .paper-pages')){unmountDraft();$('#work').replaceChildren()}
    const section=document.createElement('section');
    section.id='deep';
    section.setAttribute('aria-label','深度');
    section.innerHTML=`<div class="deep-bar">
        <button type="button" class="btn deep-back" data-do="deep-close" title="返回采访台" aria-label="返回采访台">${ic('back',17)}<span>${esc(data.title||data.project)}</span></button>
        ${window.deskPaper.toolbar}
        ${window.deskEvidence?'<button type="button" class="btn deep-look ev-open" data-ev-open aria-label="按问题看摘录与稿子出处" title="按问题看摘录与稿子出处">'+ic('library')+'</button>':''}
        ${b('deep-look','','palette','btn deep-look','色卡和特效')}
        ${b('deep-tarot','','tarot','btn deep-look','抽一张塔罗牌')}
        ${b('deep-pick','栏目','columns','btn deep-more','选要并排打开的文档')}
      </div>
      <div class="deep-cols paper-pages"></div>`;
    $('main').after(section);
    $('main').hidden=true;
    editor=window.deskPaper.mount({root:section,entries,paint,save,showTidy:true,fixedTools:true,
      paintPart:(row,body,runs,comments,part)=>libraryPart(row,body,runs,'',comments,part),
      onEdit:(body,row,runs)=>{
        window.CSS?.highlights?.delete('lib-locator');
        const pane=panes.find(p=>p.row===row);
        if(pane)describe(pane,body,runs);
        tools?.changed();
      },
      checkTidy:(row,next,whole)=>{
        // Every changed line would be credited to the reporter from here.
        if(whole&&/[au]/.test(row.stored?.[2]||''))throw Error('这一栏混有 AI 资料，请到资料库里分别整理。');
      }});
    listen(section);
    const n=list.length,{c,r}=shape(n);
    cols=sizesFrom(saved?.cols,c);rows=sizesFrom(saved?.rows,r);
    behind();draw();
    try{place(list)}catch(error){close();throw error}
    tools=window.deskDeepTools?.mount({section,panes:()=>panes,point,unfold,editor,replacementOrigins});
    fx.start({panes:()=>panes,look:()=>look,spot,stage,root,idle,busy:()=>modal.open||document.hidden});
    watching=setInterval(fx.watch,Math.min(4000,idle()/4));
    setTimeout(fx.watch,60);
    last='';
    window.deskTarot?.show(section);
  }
  function listen(section){
    const box=stage(),paneAt=el=>panes.find(p=>p.el===el?.closest('.deep-pane'));
    document.addEventListener('selectionchange',countSelection);
    section.addEventListener('focusin',countSelection);
    // A folded pane is one big button: any click on it opens it again.
    box.addEventListener('click',e=>{
      const col=e.target.closest('.deep-col.shut'),pane=e.target.closest('.deep-pane.shut');
      if(!col&&!pane)return;
      e.stopPropagation();e.preventDefault();
      const {x,y}=groups();
      if(col)expand(cols,x.els.indexOf(col));else expand(rows,y.els.indexOf(pane));
    },true);
    box.addEventListener('pointerdown',e=>{
      if(!e.isPrimary||e.button!==0)return;
      const split=e.target.closest('.deep-split');
      if(split){e.preventDefault();resize(split,e);return}
      const head=e.target.closest('.deep-head');
      if(head&&!e.target.closest('.deep-outline,[data-do=deep-drop]'))carry(paneAt(head),e);
    });
    // Neither a divider nor a title bar may take the caret away or start a selection.
    box.addEventListener('mousedown',e=>{
      if(e.target.closest('.deep-split,.deep-head')&&!e.target.closest('select'))e.preventDefault();
    });
    box.addEventListener('dblclick',e=>{
      const split=e.target.closest('.deep-split');
      if(split)average(split.dataset.axis);
    });
    box.addEventListener('keydown',e=>{
      const split=e.target.closest?.('.deep-split');
      if(!split)return;
      const {axis,i}=split.dataset,by={x:{ArrowLeft:-1,ArrowRight:1},y:{ArrowUp:-1,ArrowDown:1}}[axis][e.key];
      if(e.key==='Enter'){e.preventDefault();average(axis);return}
      if(!by)return;
      e.preventDefault();
      const items=axis==='x'?cols:rows,grow=Number(i)+(by>0?0:1),give=Number(i)+(by>0?1:0);
      if(items[grow].shut){expand(items,grow);return}
      if(items[give].shut)return;
      panes.forEach(mark);
      const step=Math.min(.04,items[give].size);
      items[grow].size+=step;items[give].size-=step;
      if(items[give].size<.05)Object.assign(items[give],{shut:true,was:0,from:grow});
      level(items);size();panes.forEach(settle);remember();
    });
    box.addEventListener('change',e=>{
      const menu=e.target.closest('.deep-outline select'),pane=paneAt(menu);
      if(!pane)return;
      const item=JSON.parse(pane.outline)[Number(menu.value)];
      menu.value='';
      if(item)jump(pane,item);
    });
    box.addEventListener('focusin',e=>{
      const pane=paneAt(e.target);
      if(pane&&e.target===pane.page)for(const p of panes)p.el.classList.toggle('on',p===pane);
    });
    box.addEventListener('scroll',()=>remember(4000),true);
    // Scrolling by hand arrives as wheel or pointer events. A pane that is only
    // resized next to another one was not touched.
    for(const type of ['pointermove','pointerdown','wheel','keydown','input','compositionupdate'])
      section.addEventListener(type,e=>fx.touch(paneAt(e.target),e),{passive:true,capture:true});
  }
  function close(){
    document.removeEventListener('selectionchange',countSelection);
    clearTimeout(locatorTimer);
    window.deskEvidence?.closeDeep();
    tools?.dispose();tools=null;
    clearTimeout(timer);clearInterval(watching);fx.stop();
    editor?.dispose();editor=null;
    window.CSS?.highlights?.delete('lib-locator');
    root()?.remove();
    panes=[];cols=[];rows=[];entries=[];
    $('main').hidden=false;
  }
  function reset(){if(root())close();updated=false}
  function leave(){
    store();close();
    if(updated){updated=false;render()}else if(!$('#work').children.length)view();
    $('[data-do=deep]')?.focus({preventScroll:true});
  }
  // The records were read again. Repaint only the documents that really changed.
  function refresh(){
    if(!root()||dirty())return;
    panes.forEach(mark);
    const plain=row=>JSON.stringify([row.label,!!row.locked,row.stored||[row.body,row.runs,row.comments]]);
    const next=panes.map(pane=>{
      const row=rowOf(pane.id,pane.tab);
      if(!row)return null;
      if(plain(row)===plain(pane.row))return pane;
      const fresh=build(pane.id,pane.tab,pane.at);
      fresh.by=pane.by;
      return fresh;
    }).filter(Boolean);
    if(!next.length){close();return}
    if(next.length!==panes.length||next.some((p,i)=>p!==panes[i]))replace(next);
  }

  // ----- Choosing documents
  function mini(n){
    const {c,r}=shape(n),cell=i=>`<i>${i+1}</i>`;
    return Array.from({length:c},(_,k)=>`<span>${k?cell(r+k-1):Array.from({length:r},(_,i)=>cell(i)).join('')}</span>`).join('');
  }
  function pick(pane){
    panes.forEach(mark);
    let chosen=panes.map(p=>[p.id,p.tab]);
    const filled=(p,tab)=>!!(p.drafts[tab]||'').trim();
    const rank=p=>p.id===who?0:Object.keys(kinds).some(tab=>filled(p,tab))?1:2;
    const people=[...data.people].sort((a,b)=>rank(a)-rank(b));
    const chip=(id,tab,label,full)=>`<button type="button" class="deep-chip${full?'':' blank'}" data-id="${esc(id)}" data-tab="${tab}" ${full?'':'title="还没有内容"'}><i></i>${label}</button>`;
    const line=(name,note,chips)=>`<div class="deep-who" data-find="${esc((name+' '+note).toLowerCase())}"><div><strong>${esc(name)}</strong><small title="${esc(note)}">${esc(note)}</small></div><div>${chips}</div></div>`;
    const body=`${people.length>6?'<input type="search" class="deep-find" placeholder="搜人名或身份" aria-label="搜人名或身份" autocomplete="off" spellcheck="false">':''}
      <div class="deep-list">
        ${line('选题','',Object.entries(topicDocs).map(([tab,d])=>chip(d.id,tab,d.name,!!topicRow(data,tab).body)).join(''))}
        ${people.map(p=>line(p.name,p.role||'',Object.entries(kinds).map(([tab,label])=>chip(p.id,tab,label,filled(p,tab))).join(''))).join('')}
      </div>
      ${pane?'':'<div class="deep-plan"><div class="deep-mini" aria-hidden="true"></div><small role="status"></small></div>'}`;
    popup(pane?'把「'+pane.row.label+'」换成':'选要并排打开的文档',body,pane?'':root()?'完成':'打开',pane?null:async()=>{
      if(!chosen.length)throw Error('先选一份文档。');
      if(root()){await saveEdit();place(chosen);sourceVisit=false;remember()}
      else{open(chosen);remember()}
    },true);
    const list=modal.querySelector('.deep-list'),find=modal.querySelector('.deep-find');
    function show(){
      for(const el of list.querySelectorAll('.deep-chip')){
        const i=chosen.findIndex(([id,tab])=>id===el.dataset.id&&tab===el.dataset.tab);
        const on=pane?same(pane,el.dataset.id,el.dataset.tab):i>=0;
        el.setAttribute('aria-pressed',String(on));
        el.classList.toggle('open',!!pane&&i>=0&&!on);
        el.firstElementChild.textContent=pane||i<0?'':i+1;
      }
      if(pane)return;
      modal.querySelector('.deep-mini').innerHTML=mini(chosen.length);
      modal.querySelector('.deep-plan small').textContent=!chosen.length?'点几份就并排几栏，按点的顺序从左往右':
        chosen.length+' 栏'+(chosen.length>3?'，左边一列上下叠放':'')+(chosen.length>1?'，打开后可以拖动调整':'');
    }
    list.onclick=async e=>{
      const el=e.target.closest('.deep-chip');
      if(!el)return;
      e.stopPropagation();
      const {id,tab}=el.dataset,at=chosen.findIndex(x=>x[0]===id&&x[1]===tab);
      $('#error').textContent='';
      if(!pane){
        if(at>=0)chosen.splice(at,1);
        else if(chosen.length>=limit)$('#error').textContent='最多同时放 '+limit+' 份，先取消一份再选。';
        else chosen.push([id,tab]);
        show();return;
      }
      if(busy)return;
      busy=true;
      try{
        const other=panes.find(p=>same(p,id,tab));
        if(other!==pane){
          await saveEdit();
          if(other)swap(pane,other);
          else place(panes.map(p=>p===pane?[id,tab]:[p.id,p.tab]));
          sourceVisit=false;
          remember();
        }
        dismiss(true);
      }catch(error){problem(error)}finally{busy=false}
    };
    if(find){
      find.oninput=e=>{
        e.stopPropagation();
        const q=find.value.trim().toLowerCase();
        for(const el of list.children)el.hidden=!!q&&!el.dataset.find.includes(q);
      };
      find.onkeydown=e=>{if(e.key==='Enter')e.preventDefault()};
    }
    show();
  }
  async function act(a,el){
    if(a==='deep-tarot'){window.deskTarot?.draw(root(),look.deck);return}
    if(isDirty())throw Error('还有文字正在保存，请稍后再试。');
    if(a==='deep'){
      const {project}=data;
      let value;
      try{
        const reply=await request({op:'deepLayout',project});
        value=reply.value;look=lookOf(reply.look);
      }catch{}
      if(root()||data.project!==project)return;
      const list=(Array.isArray(value?.docs)?value.docs:[]).filter(x=>Array.isArray(x)&&rowOf(x[0],x[1]))
        .map(([id,tab,at])=>[id,tab,Number.isSafeInteger(at)&&at>0?at:0]);
      if(list.length)open(list,value);else pick();
      return;
    }
    if(!root())return;
    const pane=panes.find(p=>p.el===el.closest('.deep-pane'));
    if(a==='deep-close')leave();
    else if(a==='deep-pick')pick();
    else if(a==='deep-look')decorate();
    else if(a==='deep-swap'&&pane)pick(pane);
    else if(a==='deep-drop'&&pane&&panes.length>1){place(panes.filter(p=>p!==pane).map(p=>[p.id,p.tab]));remember()}
  }
  window.deskDeep=Object.freeze({act,refresh,reset,dirty,flush,reveal});
})();
