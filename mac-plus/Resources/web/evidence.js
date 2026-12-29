// Excerpts live in a private, per-topic file. The manuscript receives only text.
// A range is trusted when we can identify it again, never by its old offset alone.
(()=>{
  'use strict';
  const pages=new WeakMap(),sources={interview:'采访',research:'公开资料',private:'私人笔记',topic:'选题公开资料',outline:'访纲'};
  const flags=['未标记','支持','相左','待核实','待补问','已核实'];
  const uid=()=>crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(36)).join('-');
  const story=()=>topicRow(data,'story');
  const current=id=>data.people.find(p=>p.id===id);
  const bodyOf=c=>Object.hasOwn(topicDocs,c.tab)?topicRow(data,c.tab).body:(current(c.person)?.drafts[c.tab]||'').replace(/\r\n?/g,'\n');
  const actor=c=>c.tab==='topic'?'选题':current(c.person)?.name||c.name;
  const label=c=>[c.tab==='topic'?sources.topic:actor(c)+' · '+sources[c.tab],c.time,c.machine?'机器生成 · 待核原文':''].filter(Boolean).join(' · ');
  let cache=null,project='',refreshTimer;
  const assertProject=p=>{if(!p||p!==data?.project)throw Error('选题已切换，请重新打开摘录。')};
  async function read(p){
    const db=await window.deskLocal.read('evidence',p);
    db.questions??=[];db.clips??=[];db.links??=[];
    if(!Array.isArray(db.questions)||!Array.isArray(db.clips)||!Array.isArray(db.links))throw Error('摘录无法读取，请检查本机资料。');
    return db;
  }
  async function load(p){
    const db=await read(p);
    assertProject(p);cache=db;project=p;return db;
  }
  async function save(db,p){
    assertProject(p);
    await window.deskLocal.save('evidence',db,p);
    assertProject(p);cache=db;project=p;refreshMarks();
  }

  function anchor(text,start,value,width=32){
    // Slicing by the DOM's UTF-16 offsets must not leave half an emoji in JSON.
    const left=text.slice(Math.max(0,start-width),start).replace(/^[\udc00-\udfff]/,'');
    const right=text.slice(start+value.length,start+value.length+width).replace(/[\ud800-\udbff]$/,'');
    return {start,left,right,
      repeated:text.indexOf(value)!==text.lastIndexOf(value)};
  }
  // Older versions stored just the original wording. Recover punctuation-only
  // changes between two unchanged boundaries, never by proximity or offset.
  function punctuationEdit(text,value,{left,right,repeated}){
    if(repeated||!value||value.includes('\n'))return;
    const words=s=>s.replace(/[\p{P}\p{Z}\t]/gu,'');
    const key=words(value);
    if(key.length<8||!left&&!right&&text.includes('\n'))return;
    const start=left?text.indexOf(left)+left.length:0;
    if(left&&(start<left.length||text.lastIndexOf(left)!==start-left.length))return;
    const end=right?text.indexOf(right,start):text.length;
    if(end<start||end-start>value.length+16||right&&text.lastIndexOf(right)!==end)return;
    if(words(text.slice(start,end))===key)return {start,end};
  }
  function locate(text,value,at,repair=false){
    if(!at)return;
    value=at.current??value;
    // A fully erased selection keeps a zero-width insertion point. Verify
    // both sides even when one of them is a document boundary.
    if(value===''){
      const {left,right}=at,context=left+right;
      const i=text.indexOf(context);
      if(i<0||i!==text.lastIndexOf(context)||!left&&i||!right&&i+context.length!==text.length)return;
      return {start:i+left.length,end:i+left.length};
    }
    if(!value)return;
    const first=text.indexOf(value);
    if(first<0)return repair?punctuationEdit(text,value,at):undefined;
    const range=start=>({start,end:start+value.length});
    if(!at.repeated&&first===text.lastIndexOf(value))return range(first);
    // If two people used the same phrase, conflicting or repeated contexts
    // must not silently redirect a source to the other occurrence.
    if(!at.left&&!at.right)return;
    let match=-1;
    for(let i=first;i>=0;i=text.indexOf(value,i+1)){
      if(at.left&&!text.endsWith(at.left,i))continue;
      if(at.right&&!text.startsWith(at.right,i+value.length))continue;
      if(match>=0)return;
      match=i;
    }
    return match<0?undefined:range(match);
  }
  const inStory=(c,text=story().body)=>locate(text,c.text,c.target,true);
  const targetKey=c=>'t'+(c.target.placement||c.id);
  const original=c=>locate(bodyOf(c),c.text,c.source,!c.groups);
  const linkedText=end=>end.source.current||end.text;

  // The immutable excerpt belongs to the source. Only the coordinates and
  // current wording of each end of the link travel with an editor snapshot.
  function eachEnd(db,row,visit){
    for(const link of db.links){
      for(const side of ['a','b']){
        if(inDoc(link[side],row))visit(side+link.id,link[side],'source');
      }
    }
    for(const c of db.clips){
      if(c.target&&row.tab==='story')visit(targetKey(c),c,'target');
      if(inDoc(c,row))visit('s'+c.id,c,'source');
    }
  }
  function capture(page,body,prior){
    const entry=pages.get(page);
    if(!entry?.full||!cache||project!==data.project)return prior;
    const refs=new Map();
    eachEnd(cache,entry.row,(key,end,field)=>{
      const at=prior?.get(key)??locate(body,end.text,end[field],key[0]!=='s');
      if(at)refs.set(key,at);
    });
    return refs.size?refs:undefined;
  }
  // The native bridge can return dictionary keys in a different order.
  const sameAnchor=(a,b)=>['start','left','right','repeated','current','placement'].every(k=>a?.[k]===b?.[k]);
  async function storePositions(page,{body,refs}){
    const entry=pages.get(page);
    if(!refs?.size||!entry?.full||!cache||project!==data.project)return;
    const p=project,{row}=entry;
    const saved=bodyOf({person:row.id,tab:row.tab});
    if(saved!==body&&saved!==body.trim())return;
    const lead=saved===body?0:body.length-body.trimStart().length;
    const clamp=n=>Math.min(saved.length,Math.max(0,n-lead));
    const changes=new Map();
    eachEnd(cache,row,(key,end,field)=>{
      const pos=refs.get(key);
      if(!pos)return;
      const start=clamp(pos.start),value=saved.slice(start,clamp(pos.end));
      const before=end[field];
      let next=anchor(saved,start,value);
      // A rewrite can create two identical passages. Extend the context
      // only when necessary to tell the occurrences apart after reopening.
      for(let width=64;next.repeated&&width<=1024&&!locate(saved,value,next);width*=2)
        next=anchor(saved,start,value,width);
      if(value!==end.text)next.current=value;
      if(before.placement)next.placement=before.placement;
      if(!sameAnchor(before,next))changes.set(key,{before,next});
    });
    if(!changes.size)return;
    // Merge into the newest revision. Undoing an edit never re-creates a
    // removed link, or overwrites a change made to its other end.
    const db=await read(p);
    let dirty=false;
    eachEnd(db,row,(key,end,field)=>{
      const change=changes.get(key);
      if(!change||!sameAnchor(change.before,end[field]))return;
      end[field]=change.next;dirty=true;
    });
    if(dirty)await save(db,p);
    else{assertProject(p);cache=db;refreshMarks()}
  }
  function interviewTime(full,start,name){
    const before=full.slice(0,start),lineStart=before.lastIndexOf('\n')+1;
    const prefix=full.slice(lineStart,lineStart+160).split('\n')[0];
    const prior=before.slice(0,Math.max(0,lineStart-1)).split('\n').at(-1)||'';
    const stamp=t=>t.match(/^\s*(?:(?:说话人|发言人|讲话人|speaker)\s*[_-]?\s*[a-z0-9甲乙丙丁一二三四五六七八九十]{1,5}\s+)?[(（\[【]?\s*((?:\d{1,2}:)?\d{1,3}:[0-5]\d)(?=[\]】)）\s.，,：:]|$)/i)?.[1];
    const byName=t=>name&&t.trimStart().startsWith(name)?stamp(t.trimStart().slice(name.length)):'';
    const lead=name&&prior.trimStart().startsWith(name)?prior.trimStart().slice(name.length):prior;
    return stamp(prefix)||byName(prefix)||(/^\s*[\[【(（]?[\d:.]+[)）\]】]?\s*$/.test(lead)?stamp(lead):'')||'';
  }
  function excerpt(row,value,start,text){
    if(!value||value.length>8000)throw Error('请选取一段不超过 8000 字的文字。');
    if(/^[\udc00-\udfff]|[\ud800-\udbff]$/.test(value))throw Error('请选取完整的文字和表情。');
    const c={id:uid(),person:row.id,tab:row.tab,name:row.name,text:value,groups:[],flag:flags[0],note:''};
    const full=bodyOf(c);
    if(full!==text){
      const hit=locate(full,value,anchor(text,start,value));
      if(!hit)throw Error('这段文字跨了来源，或在原文中重复。请到受访者页多选几个字再试。');
      start=hit.start;
    }
    if(full.slice(start,start+value.length)!==value)throw Error('原文已经改变，请重新选取。');
    c.source=anchor(full,start,value);
    const before=full.slice(0,start);
    const tags=current(c.person)?.drafts['origins_'+c.tab]||'',line=before.split('\n').length-1;
    c.machine=row.source==='ai'||tags.slice(line,line+value.split('\n').length).includes('a');
    if(c.tab==='interview')c.time=interviewTime(full,start,c.name);
    return c;
  }
  function resolve(db,clip){
    return db.clips.find(c=>c.person===clip.person&&c.tab===clip.tab&&c.text===clip.text&&
      (original(c)?.start===clip.source.start||c.id===clip.id))||clip;
  }
  const updated=(db,clip)=>({...db,clips:[clip,...db.clips.filter(c=>c.id!==clip.id)]});
  function jump(c,toStory=false){
    const dest=toStory?inStory(c):original(c);
    if(!dest)throw Error('文字已经修改或有多处重复，请人工核对。');
    const id=toStory?topicDocs.story.id:c.person,tab=toStory?'story':c.tab;
    const page=window.deskDeep.reveal(id,tab);
    const raw=page.textContent;
    const range=toStory?inStory(c,raw):locate(raw,c.text,c.source);
    if(!range)throw Error('无法唯一定位这段文字，请核对原文。');
    if(modal.open)dismiss(true);
    window.deskDeep.reveal(id,tab,range);
    // A source lookup should not steal the caret from the article beside it.
    if(toStory)page.focus({preventScroll:true});
  }
  async function append(db,clip,p,dest){
    if(!original(clip)||clip.source.current!==undefined)throw Error('原文已改动或有多处重复，请重新选择需要摘入的段落。');
    if(inStory(clip))return jump(clip,true);
    if((clip.tab==='private'||clip.machine)&&!confirm((clip.tab==='private'?'这段来自私人笔记。':'这段包含机器生成的内容，请核对原文。')+'确定把所选文字摘入稿子？稿子会按现有设置同步。'))return;
    const saved=story();
    // Keep the selected interview alongside the article when entering Deep.
    if(!$('#deep'))window.deskDeep.reveal(clip.person,clip.tab,original(clip));
    const page=dest?dest.page:window.deskDeep.reveal(saved.id,'story');
    const live=page.textContent,at=dest?dest.at:live.length;
    if(!page.isConnected||pages.get(page)?.row.tab!=='story'||live.trim()!==saved.body.trim()||
       (dest&&(live!==dest.body||!Number.isSafeInteger(at)||at<0||at>live.length||at<live.length&&live[at]!=='\n')))
      throw Error('稿子已变化，请先保存后再摘入。');
    // Insert before the existing line break. A blank line already has room.
    const prefix=dest?(at&&live[at-1]!=='\n'?'\n':''):(live.trim()?'\n\n':'');
    const insert=prefix+clip.text,raw=live.slice(0,at)+insert+live.slice(at),result=raw.trim();
    if([...result].length>70000)throw Error('摘入后稿子会超过 7 万字，请先缩短。');
    // saveTopic trims the document. Match its UTF-16 positions for attribution.
    const start=at+prefix.length-(raw.length-raw.trimStart().length);
    const target={...anchor(result,start,clip.text),placement:uid()};
    // Save provenance first. If the ordinary manuscript save fails we retain
    // the excerpt as unplaced, with the normal editor's retry/undo still usable.
    await save(updated(db,{...clip,target}),p);
    if(modal.open)dismiss(true);
    pages.get(page).insertExcerpt(insert,live,at);
    await saveEdit();assertProject(p);refreshMarks();
    notify((dest?'已摘入稿子。':'已摘到稿子末尾。')+'单击标注可回到原文。');
  }

  // Decorations belong to the presentation, never to the editable text.
  function refreshStory(){
    const page=Array.from(document.querySelectorAll('#deep .lib-body,#lib-pages .lib-body')).find(el=>pages.get(el)?.row.tab==='story');
    if(!page||!cache||project!==data.project){mark('ev-source',[]);return}
    const entry=pages.get(page),body=page.textContent;
    entry.excerpts=[];
    for(const c of cache.clips){
      const at=c.target&&(entry.refs()?.get(targetKey(c))??inStory(c,body));if(!at)continue;
      entry.excerpts.push({id:c.id,clip:true,there:c,range:at});
    }
    const ranges=resolveRanges(entry,entry.excerpts);
    if(entry.button){
      const title=ranges.length?'出处 '+ranges.length:'出处';
      if(entry.button.textContent!==title)entry.button.textContent=title;
    }
    mark('ev-source',ranges);
  }
  let loading;
  function refreshMarks(){
    clearTimeout(refreshTimer);
    refreshStory();refreshLinks();
  }
  function changed(page){
    if(!page.isConnected)return;
    cancelVisit();
    if(picking)cancelPick();
    if(panel)closePanel();
    if(!cache||project!==data.project)return;
    // draw() may replace text nodes. Restore valid ranges in this same input
    // event, before the next paint, and leave other panes' live ranges alone.
    const entry=pages.get(page);
    if(entry?.row.tab==='story')refreshStory();
    if(page.closest('#deep')&&(entry?.rows||entry?.row.tab==='story'||cache.links.length))refreshLinks(page);
  }
  function ensureMarks(){
    const p=data.project;
    if(project!==p){cache=null;project=p}
    if(cache){
      clearTimeout(refreshTimer);refreshTimer=setTimeout(refreshMarks,0);
    }else if(data.hasEvidence&&loading!==p){
      loading=p;
      read(p).then(db=>{
        if(!cache&&p===data.project&&project===p){cache=db;refreshMarks()}
      }).catch(()=>{}).finally(()=>{if(loading===p)loading=null});
    }
  }
  function attach(page,row,api){
    const full=row.body===bodyOf({person:row.id,tab:row.tab});
    const entry={...api,row,full};pages.set(page,entry);
    const head=page.closest('.deep-pane')?.querySelector('.deep-head');
    if(full||head||row.tab==='story')ensureMarks();
    if(head||row.tab!=='story')return;
    const button=entry.button=document.createElement('button');
    button.type='button';button.className='ev-story';button.dataset.evOpen='story';button.textContent='出处';
    button.title='稿子里的摘录和出处，单击标注可回到原文';
    page.closest('article').querySelector('.lib-meta')?.append(button);
  }

  // A non-editable selection menu. Do not move the insertion point, focus or IME.
  const tray=document.createElement('div');
  tray.id='ev-tray';tray.hidden=true;
  tray.innerHTML='<button type="button" data-ev-pick="group">归到问题</button><button type="button" data-ev-pick="story">摘入稿子</button>';
  document.body.append(tray);
  let press;
  function hide(){tray.hidden=true;press=null}
  function selected(){
    const sel=getSelection();
    if(!sel?.rangeCount||sel.isCollapsed||modal.open||$('#paper-comment:not([hidden])'))return;
    const range=sel.getRangeAt(0),node=range.startContainer;
    const page=(node.nodeType===1?node:node.parentElement)?.closest('.lib-body');
    const entry=page&&pages.get(page);
    if(!entry||!page.contains(range.endContainer)||(!page.closest('#deep')&&!Object.hasOwn(sources,entry.row.tab)))return;
    return {entry,page,range};
  }
  // Only a new click inside an existing selection opens the menu. A drag
  // also ends in a click, so hit-test before the browser moves the caret.
  const plainClick=e=>e.button===0&&e.detail===1&&!e.shiftKey&&!e.altKey&&!e.metaKey&&!e.ctrlKey;
  // A browser caret resolves to the nearest insertion point even over blank
  // space. Verify the character under the pointer on both sides of that point.
  // Only look at the live ranges we actually painted, never the user's styles.
  function hitsAt(page,e){
    const entry=pages.get(page);
    if(!entry||!entry.links?.length&&!entry.excerpts?.length||page.closest('.ev-clean,.shut'))return [];
    const {clientX:x,clientY:y}=e,caret=document.caretRangeFromPoint?.(x,y);
    const node=caret?.startContainer;
    if(node?.nodeType!==Node.TEXT_NODE||!page.contains(node))return [];
    const hits=[],offset=caret.startOffset,unit=document.createRange();
    for(const a of [offset,offset-1]){
      if(a<0||a>=node.length)continue;
      unit.setStart(node,a);unit.setEnd(node,a+1);
      if(!Array.from(unit.getClientRects()).some(r=>r.left<=x&&x<r.right&&r.top<=y&&y<r.bottom))continue;
      for(const list of [entry.links,entry.excerpts])for(const hit of list||[]){
        if(!hit.dom.collapsed&&hit.dom.isPointInRange(node,a)&&hit.dom.isPointInRange(node,a+1))hits.push(hit);
      }
      break;
    }
    return hits;
  }
  let tap,visitTimer,hoverPage,cursorFrame;
  function cursor(page){
    if(hoverPage===page)return;
    hoverPage?.classList.remove('ev-over');
    hoverPage=page;page?.classList.add('ev-over');
  }
  function cancelVisit(){
    clearTimeout(visitTimer);tap=null;
    cancelAnimationFrame(cursorFrame);cursor(null);
  }
  document.addEventListener('pointerdown',e=>{
    cancelVisit();
    const page=e.target.closest('.lib-body');
    if(!page||picking||modal.open||e.button!==0||e.shiftKey||e.altKey||e.target.closest('.lib-url')||$('#paper-comment:not([hidden])'))return;
    tap={page,x:e.clientX,y:e.clientY};
  },true);
  document.addEventListener('pointermove',e=>{
    if(tap&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>=4)tap=null;
    if(e.buttons||picking)return;
    cancelAnimationFrame(cursorFrame);
    const page=e.target.closest('.lib-body');
    if(!page||modal.open||e.target.closest('.lib-url,.fmt-comment')){cursor(null);return}
    cursorFrame=requestAnimationFrame(()=>cursor(hitsAt(page,e).length?page:null));
  },true);
  for(const type of ['pointercancel','keydown','beforeinput','compositionstart','scroll'])
    document.addEventListener(type,cancelVisit,true);
  window.addEventListener('blur',cancelVisit);
  document.addEventListener('pointerdown',e=>{if(!tray.contains(e.target))hide()},true);
  document.addEventListener('mousedown',e=>{
    if(picking||!plainClick(e)||!e.target.closest('.lib-body'))return;
    const choice=selected();
    if(!choice||!choice.page.contains(e.target))return;
    const {page,range}=choice,hit=range.cloneRange();
    // A fully selected paragraph's block rect includes empty space to the
    // right. Measure only its selected text, even in a very long transcript.
    const part=e.target.closest('.paper-part');
    if(part){
      if(!range.intersectsNode(part))return;
      if(!part.contains(range.startContainer))hit.setStart(part,0);
      if(!part.contains(range.endContainer))hit.setEnd(part,part.childNodes.length);
    }
    const {clientX:x,clientY:y}=e;
    const rect=Array.from(hit.getClientRects()).find(r=>x>=r.left&&x<r.right&&y>=r.top&&y<r.bottom);
    if(!rect||!hit.toString().trim())return;
    e.preventDefault();
    press={page,rect,x,y};
  },true);
  document.addEventListener('click',e=>{
    if(!press)return;
    const {page,rect,x,y}=press;press=null;
    if(!plainClick(e)||Math.hypot(e.clientX-x,e.clientY-y)>=5||selected()?.page!==page)return;
    e.preventDefault();e.stopPropagation();
    const viewport=page.closest('.deep-scroll,#lib-pages,.paper-pages').getBoundingClientRect();
    const inDeep=!!page.closest('#deep'),first=tray.firstElementChild;
    first.dataset.evPick=inDeep?'link':'group';
    first.textContent=inDeep?'关联段落':'归到问题';
    tray.lastElementChild.hidden=!Object.hasOwn(sources,pages.get(page).row.tab);
    tray.hidden=false;
    const top=rect.top-tray.offsetHeight-6;
    tray.style.top=Math.min(innerHeight-tray.offsetHeight-4,Math.max(4,top>viewport.top?top:rect.bottom+5))+'px';
    tray.style.left=Math.max(6,Math.min(innerWidth-tray.offsetWidth-6,x-tray.offsetWidth/2))+'px';
  },true);
  document.addEventListener('selectionchange',hide);
  document.addEventListener('pointercancel',hide,true);
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!e.isComposing&&(picking||panel||!tray.hidden)){
      e.preventDefault();e.stopPropagation();hide();cancelPick(true);closePanel();
    }
  },true);
  document.addEventListener('scroll',hide,true);
  window.addEventListener('blur',hide);
  window.addEventListener('resize',()=>{hide();closePanel()});
  tray.onmousedown=e=>e.preventDefault();
  async function run(thunk){
    if(busy)return;
    busy=true;hide();
    try{
      const p=data.project;
      await saveEdit();assertProject(p);
      const db=await load(p);
      if(isDirty())throw Error('请先完成当前输入。');
      await thunk(db,p);
    }catch(error){problem(error)}finally{busy=false;signal()}
  }
  document.addEventListener('click',e=>{
    const button=e.target.closest('[data-ev-open],[data-ev-pick]');
    if(button){
      e.preventDefault();e.stopPropagation();
      if(modal.open)return;
      if(button.hasAttribute('data-ev-open')){
        run((db,p)=>board(db,p,button.dataset.evOpen||'all'));return;
      }
      const choice=selected();
      if(!choice){notify('请在一段资料中选取文字。');hide();return}
      const {entry,page}=choice,pos=entry.selection(),body=page.textContent;
      const raw=body.slice(...pos),value=raw.trim(),start=pos[0]+raw.length-raw.trimStart().length;
      run((db,p)=>{
        const clip=excerpt(entry.row,value,start,body);
        if(page.closest('#deep'))return beginPick(db,p,page,clip,button.dataset.evPick);
        const saved=resolve(db,clip);
        if(button.dataset.evPick==='story')return append(db,saved,p);
        details(db,p,saved);
      });
      return;
    }
    const down=tap;tap=null;
    if(!down||e.defaultPrevented||picking||modal.open||!tray.hidden||!cache||project!==data.project)return;
    const {page,x,y}=down,shortcut=e.metaKey||e.ctrlKey;
    if(!page.contains(e.target)||Math.hypot(e.clientX-x,e.clientY-y)>=4||e.button!==0||e.shiftKey||e.altKey)return;
    if(!shortcut&&(!plainClick(e)||e.target.closest('.fmt-comment')||!getSelection().isCollapsed))return;
    const hits=hitsAt(page,e);
    if(!hits.length)return;
    e.preventDefault();e.stopPropagation();
    // Let a second press, typing or a drag win over ordinary navigation.
    // The caret remains at the click for further editing in the source pane.
    const visit=()=>{
      if(!page.isConnected||!pages.has(page)||busy||picking||modal.open||project!==data.project||
        (!shortcut&&!getSelection().isCollapsed))return;
      const follow=db=>{
        if(!page.isConnected)return;
        const list=hits.map(hit=>resolveHit(db,hit)).filter(Boolean);
        if(!list.length)return;
        if(list.length===1)jumpLink(list[0]);
        else if(page.closest('#deep'))showPanel(page,list);
        else board(db,data.project,'story');
      };
      if(isDirty())run(follow);
      else try{follow(cache)}catch(error){problem(error)}
    };
    if(shortcut)visit();else visitTimer=setTimeout(visit,205);
  },true);

  // A link joins two existing passages. Both endpoints are anchored to the
  // source text, not to the order of the panes or to a temporary DOM node.
  let picking,panel,hoverFrame;
  const deepPages=()=>Array.from(document.querySelectorAll('#deep .deep-pane .lib-body'));
  const inDoc=(end,row)=>end.person===row.id&&end.tab===row.tab;
  const endpoint=({person,tab,name,text,source,time})=>({person,tab,name,text,source,time});
  const docName=c=>topicDocs[c.tab]?.name||actor(c)+' · '+(sources[c.tab]||'约访话术');
  function resolveHit(db,hit){
    if(hit.clip){
      const there=db.clips.find(c=>c.id===hit.id&&c.target);
      return there&&{...hit,there};
    }
    const link=db.links.find(l=>l.id===hit.id);
    return link&&{...hit,there:link[hit.side],here:link[hit.side==='a'?'b':'a']};
  }
  function relations(db,page){
    const entry=pages.get(page),row=entry.row,list=[];
    if(!db.links.length)return list;
    const body=page.textContent;
    for(const {id,a,b} of db.links){
      const [here,there]=inDoc(a,row)?[a,b]:[b,a];
      if(!inDoc(here,row))continue;
      const range=entry.refs()?.get((here===a?'a':'b')+id)??locate(body,here.text,here.source,true);
      list.push({id,here,there,side:there===a?'a':'b',range,inline:row.tab==='outline'||row.tab==='story'||
        (here===b&&a.tab!=='outline'&&a.tab!=='story')});
    }
    return list;
  }
  function mark(name,ranges){
    if(!window.CSS?.highlights||!window.Highlight)return;
    if(!ranges.length){CSS.highlights.delete(name);return}
    const previous=CSS.highlights.get(name);
    if(previous&&previous.size===ranges.length&&Array.from(previous).every((r,i)=>{
      const next=ranges[i];
      return r.startContainer===next.startContainer&&r.startOffset===next.startOffset&&
        r.endContainer===next.endContainer&&r.endOffset===next.endOffset;
    }))return;
    CSS.highlights.set(name,new Highlight(...ranges));
  }
  // Controls are siblings of the editor. Reserve space at paragraph boundaries
  // with purely numeric CSS; never put a button, note or spacer inside the text.
  function sourceName(end){
    if(end.tab!=='interview')return docName(end);
    let time=end.time;
    if(!time){
      const pos=original(end);
      if(pos)time=interviewTime(bodyOf(end),pos.start,end.name);
    }
    return [actor(end),time].filter(Boolean).join(' · ')+' 原文';
  }
  function makeRows(page,head){
    const article=page.closest('article'),pane=page.closest('.deep-pane');
    const button=document.createElement('button'),host=document.createElement('div');
    const sheet=document.createElement('style');
    button.type='button';button.dataset.evPreview='';
    button.textContent='预览纯正文';button.setAttribute('aria-pressed','false');
    button.addEventListener('pointerdown',e=>e.stopPropagation());
    head.querySelector('.deep-count').before(button);
    host.className='ev-sources';
    article.append(sheet,host);
    const opened=new Set(),blocks=new Map();
    let hidden=false;
    function layout(){
      if(!page.isConnected||!page.offsetWidth)return;
      const groups=[...blocks.values()];
      const selector='#deep .deep-scroll>article[data-row="'+article.dataset.row+'"]>.lib-body';
      const rules=hidden?'':groups.map(({row,slot})=>
        selector+(slot?'>.paper-part:nth-child('+slot+')':'')+'{margin-bottom:'+row.offsetHeight+'px}').join('\n');
      if(sheet.textContent!==rules)sheet.textContent=rules;
      if(hidden)return;
      const top=article.getBoundingClientRect().top;
      const offsets=groups.map(({part})=>part.getBoundingClientRect().bottom-top);
      groups.forEach(({row},i)=>{row.style.top=offsets[i]+'px'});
    }
    const observer=new ResizeObserver(layout);
    observer.observe(page);
    function dispose(){
      observer.disconnect();
      pane.classList.remove('ev-clean');
      button.remove();host.remove();sheet.remove();
    }
    button.onclick=e=>{
      e.stopPropagation();hidden=!hidden;
      pane.classList.toggle('ev-clean',hidden);host.hidden=hidden;
      button.setAttribute('aria-pressed',String(hidden));
      button.textContent=hidden?'显示来源':'预览纯正文';
      layout();
    };
    function sourceItem(item,label){
      const {id}=item;
      const wrap=document.createElement('div');
      wrap.className='ev-item';
      wrap.innerHTML='<div class="ev-byline"><button type="button" data-ev-toggle>'+
        '<svg width="15" height="15" viewBox="0 0 20 20" aria-hidden="true"><path d="m7 3-5 5 5 5M3 8h10a5 5 0 0 1 0 10h-3"/></svg>'+
        '<span></span><svg width="12" height="12" viewBox="0 0 14 14" aria-hidden="true"><path d="m3 5 4 4 4-4"/></svg></button>'+
        '<button type="button" data-ev-remove title="移除这条来源关联" aria-label="移除来源「'+esc(label)+'」">'+ic('close',16)+'</button></div>'+
        '<div class="ev-excerpt" hidden><div class="ev-quote"></div><button type="button" data-ev-original>定位原文 ↗</button></div>';
      const toggle=wrap.querySelector('[data-ev-toggle]'),content=wrap.querySelector('.ev-excerpt');
      toggle.querySelector('span').textContent=label;
      toggle.title='展开或收起关联原文';
      const quote=wrap.querySelector('.ev-quote');
      const jumpButton=wrap.querySelector('[data-ev-original]');
      const sync=()=>{
        const show=opened.has(id),{there}=item;
        const text=item.clip?there.text:linkedText(there);
        if(quote.textContent!==text)quote.textContent=text;
        toggle.setAttribute('aria-expanded',String(show));content.hidden=!show;
        if(show){
          jumpButton.disabled=!original(there)||there.source.current==='';
          jumpButton.textContent=jumpButton.disabled?'原文已改动或有重复，以上为关联时的文字':
            item.clip&&there.source.current!==undefined?'以上为摘录时的文字，查看现文 ↗':'定位原文 ↗';
        }
      };
      sync();
      toggle.onclick=()=>{
        if(opened.has(id))opened.delete(id);else opened.add(id);
        sync();layout();
      };
      jumpButton.onclick=()=>run(db=>{
        const there=item.clip?db.clips.find(c=>c.id===id):db.links.find(l=>l.id===id)?.[item.side];
        if(!there)throw Error('关联已变化，请重新查看。');
        jumpLink({there});
      });
      wrap.querySelector('[data-ev-remove]').onclick=()=>{
        if(!confirm('只移除这条来源关联？两边的正文都会保留。'))return;
        run(async(db,p)=>{
          if(item.clip){
            const clips=db.clips.map(c=>{
              if(c.id!==id)return c;
              const {target,...keep}=c;return keep;
            });
            await save({...db,clips},p);
          }else await save({...db,links:db.links.filter(link=>link.id!==id)},p);
        });
      };
      return {wrap,update(next){
        if(item.there===next.there)return;
        item=next;sync();
      }};
    }
    host.addEventListener('click',e=>e.stopPropagation());
    function render(items){
      const byPart=new Map();
      for(const item of items){
        const node=item.dom.endContainer;
        const part=node===page&&!page.textContent?page:(node.nodeType===1?node:node.parentElement)?.closest('.paper-part');
        if(!part||part!==page&&part.parentElement!==page)continue;
        if(!byPart.has(part))byPart.set(part,[]);
        byPart.get(part).push(item);
      }
      const active=new Set();
      // Reuse open rows when typing above them, reflowing, or updating other links.
      for(const [part,list] of byPart){
        const key=list.map(x=>x.id).join('/');
        active.add(key);
        let block=blocks.get(key);
        if(!block){
          const row=document.createElement('div');
          const labels=list.map(item=>sourceName(item.there)),seen=new Map();
          row.className='ev-stack';
          const controls=list.map((item,i)=>{
            const label=labels[i],n=(seen.get(label)||0)+1;
            seen.set(label,n);
            const control=sourceItem(item,labels.indexOf(label)===labels.lastIndexOf(label)?label:label+' '+n);
            row.append(control.wrap);return control;
          });
          host.append(row);observer.observe(row);
          block={row,controls};blocks.set(key,block);
        }else list.forEach((item,i)=>block.controls[i].update(item));
        if(block.part!==part||page.children[block.slot-1]!==part){
          block.part=part;block.slot=part===page?0:Array.prototype.indexOf.call(page.children,part)+1;
        }
      }
      for(const [key,{row}] of blocks)if(!active.has(key)){
        observer.unobserve(row);row.remove();blocks.delete(key);
      }
      layout();
    }
    return {render,dispose};
  }
  function detach(page){
    cancelVisit();
    if(panel?.origin===page)closePanel();
    if(picking&&(page===picking.page||picking.targets.includes(page)))cancelPick();
    const entry=pages.get(page);
    entry?.rows?.dispose();pages.delete(page);
  }
  function resolveRanges(entry,items){
    const ranges=entry.ranges(items.map(item=>item.range));
    items.forEach((item,i)=>{item.dom=ranges[i]});
    return ranges.filter(range=>!range.collapsed);
  }
  function refreshLinks(only){
    if(!cache||project!==data.project||!$('#deep'))return;
    const marks=[];
    for(const page of deepPages()){
      const entry=pages.get(page);
      if(!entry)continue;
      if(only&&only!==page&&entry.marks){marks.push(...entry.marks);continue}
      const list=relations(cache,page).filter(hit=>hit.range);
      const head=page.closest('.deep-pane').querySelector('.deep-head');
      if(!head)continue;
      const items=[];
      entry.marks=resolveRanges(entry,list);
      entry.links=list;
      for(const hit of list)if(hit.inline)items.push(hit);
      marks.push(...entry.marks);
      if(entry.row.tab==='story')items.push(...(entry.excerpts||[]));
      if(items.length){
        entry.rows??=makeRows(page,head);
        entry.rows.render(items.reverse());
      }else if(entry.rows){
        entry.rows.dispose();entry.rows=null;
      }
    }
    mark('ev-linked',marks);
  }
  function jumpLink({here,there},both=false){
    if(!original(there))throw Error('关联的文字已经改动或有多处重复，请核对原文。');
    const page=window.deskDeep.reveal(there.person,there.tab);
    const at=locate(page.textContent,there.text,there.source,!there.groups);
    if(!at)throw Error('无法唯一定位这段文字，请核对原文。');
    if(both&&original(here)){
      const currentPage=window.deskDeep.reveal(here.person,here.tab);
      const source=locate(currentPage.textContent,here.text,here.source,true);
      if(source)window.deskDeep.reveal(here.person,here.tab,source);
    }
    window.deskDeep.reveal(there.person,there.tab,at);
  }
  function closePanel(){
    panel?.remove();panel=null;
  }
  function showPanel(page,list){
    closePanel();
    if(!list.length)return;
    const head=page.closest('.deep-pane').querySelector('.deep-head');
    const rect=head.getBoundingClientRect();
    const box=panel=document.createElement('section');
    box.origin=page;
    box.id='ev-links';box.setAttribute('aria-label','关联段落');
    const preview=end=>esc(linkedText(end).slice(0,120))+(linkedText(end).length>120?'…':'');
    box.innerHTML='<header><b>关联段落</b><span class="fill"></span><button type="button" aria-label="关闭" data-ev-dismiss>×</button></header>'+
      list.map(({there,clip},i)=>{
        const found=original(there);
        return '<article data-pair="'+i+'"><div><small>'+(clip?'摘录出处':'关联 '+(i+1))+'</small>'+
          (clip?'':'<button type="button" data-ev-unlink>解除关联</button>')+'</div>'+
          '<button type="button" data-ev-jump '+(found?'':'disabled')+'><b>'+esc(docName(there))+(found?'　↗':' · 原文已改动')+'</b><span>'+preview(there)+'</span></button></article>';
      }).join('')+'<footer>选择要查看的段落</footer>';
    $('#deep').append(box);
    box.style.left=Math.max(8,Math.min(innerWidth-box.offsetWidth-8,rect.right-box.offsetWidth-8))+'px';
    box.style.top=Math.max(8,Math.min(innerHeight-box.offsetHeight-8,rect.bottom+4))+'px';
    box.onclick=e=>{
      const button=e.target.closest('button');
      if(!button||busy)return;
      e.stopPropagation();
      if(button.hasAttribute('data-ev-dismiss')){closePanel();return}
      const hit=list[Number(button.closest('article').dataset.pair)];
      const unlink=button.hasAttribute('data-ev-unlink');
      if(unlink&&!confirm('解除这两段文字的关联？两边正文都会保留。'))return;
      closePanel();
      run(async(db,p)=>{
        const latest=resolveHit(db,hit);
        if(!latest)throw Error('关联已变化，请重新查看。');
        if(unlink){
          await save({...db,links:db.links.filter(x=>x.id!==hit.id)},p);
          notify('已解除关联。');
        }else jumpLink(latest);
      });
    };
  }

  function offsetAt(page,e){
    const caret=document.caretRangeFromPoint(e.clientX,e.clientY);
    if(!caret||!page.contains(caret.startContainer))return;
    const before=document.createRange();
    before.setStart(page,0);before.setEnd(caret.startContainer,caret.startOffset);
    return before.toString().length;
  }
  function paragraph(body,at){
    const start=at?body.lastIndexOf('\n',at-1)+1:0,end=body.indexOf('\n',at);
    return [start,end<0?body.length:end];
  }
  function cancelPick(restore=false){
    if(!picking)return;
    cancelAnimationFrame(hoverFrame);
    const {bar,page,clip,targets,insert}=picking;
    picking=null;
    bar.remove();
    page.classList.remove('ev-picking');
    targets.forEach(el=>el.closest('.deep-pane')?.classList.remove('ev-target'));
    // Release the live ranges as well as their paint. Leave saved highlights alone.
    const highlights=window.CSS?.highlights;
    for(const name of ['ev-pick','ev-hover']){
      highlights?.get(name)?.clear?.();
      highlights?.delete(name);
    }
    const at=restore&&page.isConnected&&pages.has(page)&&locate(page.textContent,clip.text,clip.source);
    if(at){
      page.focus({preventScroll:true});
      // A canceled excerpt must not leave the passage selected for replacement.
      // Keep the selection for a canceled link so another target can be chosen.
      const range=pages.get(page).range(insert?at.end:at.start,at.end);
      const sel=getSelection();sel.removeAllRanges();
      sel.addRange(range);
    }
  }
  function closeDeep(){
    for(const page of deepPages())detach(page);
    cancelPick();closePanel();hide();mark('ev-linked',[]);mark('ev-source',[]);
  }
  function reflow(){
    cancelVisit();closePanel();hide();refreshMarks();
  }
  function beginPick(db,p,page,clip,action){
    const insert=action==='story';
    if(insert){
      clip=resolve(db,clip);
      if(inStory(clip))return jump(clip,true);
    }
    const targets=insert?[window.deskDeep.reveal(topicDocs.story.id,'story')]:deepPages().filter(el=>el!==page);
    if(!targets.length)throw Error('先点右上角「栏目」并排打开另一份文档，再关联段落。');
    const at=locate(page.textContent,clip.text,clip.source);
    if(!at)throw Error('无法唯一定位选中的文字，请多选几个字再试。');
    const bar=document.createElement('div');
    bar.id='ev-choose';
    bar.innerHTML='<strong>'+(insert?'摘入稿子':'关联段落')+'</strong><span role="status">'+
      (insert?'点稿子里的段落，原文将插在它下方':'单击另一栏的段落，或拖选要关联的文字')+'</span><i class="fill"></i>'+
      (insert?'<button type="button" data-ev-end>放到稿末</button>':'')+
      '<button type="button" data-ev-cancel>取消 <kbd>Esc</kbd></button>';
    const tools=$('#deep .deep-bar');
    bar.style.height=tools.offsetHeight+'px';
    tools.append(bar);
    picking={p,page,clip,targets,bar,insert};
    page.classList.add('ev-picking');
    targets.forEach(el=>el.closest('.deep-pane').classList.add('ev-target'));
    mark('ev-pick',[pages.get(page).range(at.start,at.end)]);
    getSelection().removeAllRanges();
    bar.onclick=e=>{
      const button=e.target.closest('button');
      if(!button)return;
      e.stopPropagation();cancelPick(button.hasAttribute('data-ev-cancel'));
      if(button.hasAttribute('data-ev-end'))run((db,now)=>{
        assertProject(p);return append(db,resolve(db,clip),now);
      });
    };
  }
  async function pair(db,p,a,b){
    const left=original(a),right=original(b);
    if(!left||!right)throw Error('有一段文字已改动或有多处重复，请多选几个字再试。');
    const same=(x,y,at)=>x.person===y.person&&x.tab===y.tab&&(x.source.current??x.text)===y.text&&original(x)?.start===at.start;
    const matches=(x,y)=>same(x,a,left)&&same(y,b,right);
    if(db.links.some(l=>matches(l.a,l.b)||matches(l.b,l.a))){notify('这两段已经关联过了。');return}
    await save({...db,links:[{id:uid(),a:endpoint(a),b:endpoint(b)},...db.links]},p);
    notify('已关联到「'+docName(b)+'」。单击标注可跳转。',2300);
  }

  document.addEventListener('pointerdown',e=>{
    if(panel&&!panel.contains(e.target))closePanel();
    if(!picking||picking.bar.contains(e.target))return;
    const page=e.target.closest('.lib-body');
    if(!picking.targets.includes(page)){
      if(page||!e.target.closest('.deep-scroll,.shut,.deep-split'))cancelPick();
      return;
    }
    if(e.button!==0||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey){cancelPick();return}
    picking.down={page,x:e.clientX,y:e.clientY};
    mark('ev-hover',[]);
  },true);
  document.addEventListener('pointermove',e=>{
    if(!picking||picking.down)return;
    cancelAnimationFrame(hoverFrame);
    hoverFrame=requestAnimationFrame(()=>{
      if(!picking||picking.down)return;
      const page=e.target.closest('.lib-body');
      const at=picking.targets.includes(page)?offsetAt(page,e):undefined;
      if(at==null){mark('ev-hover',[]);return}
      const range=paragraphAt(page,at,e);
      mark('ev-hover',range?[range]:[]);
    });
  },true);
  // The blank space below the last line also resolves to the last caret.
  // It must not silently link a question the reader never pointed to.
  function paragraphAt(page,at,e){
    const [a,b]=paragraph(page.textContent,at);
    if(a===b)return;
    const range=pages.get(page).range(a,b);
    if(Array.from(range.getClientRects()).some(r=>r.height&&e.clientY>=r.top-4&&e.clientY<=r.bottom+4))return range;
  }
  document.addEventListener('pointercancel',()=>cancelPick(),true);
  document.addEventListener('mouseup',e=>{
    if(!picking?.down||e.button!==0)return;
    const {down,insert,p,clip}=picking,{page,x,y}=down;
    picking.down=null;
    if(!page.contains(e.target))return;
    const body=page.textContent,entry=pages.get(page);
    const dragged=Math.hypot(e.clientX-x,e.clientY-y)>=4;
    const at=offsetAt(page,e)??entry.selection()?.[0];
    if(at==null||dragged&&insert)return;
    if(!insert&&!dragged&&!paragraphAt(page,at,e))return;
    const pos=dragged?entry.selection():paragraph(body,at);
    if(!pos)return;
    const raw=body.slice(...pos),value=raw.trim(),start=pos[0]+raw.length-raw.trimStart().length;
    if(!insert&&!value){notify('请点有文字的段落，或拖选一段文字。');return}
    cancelPick();
    run((db,now)=>{
      assertProject(p);
      if(insert)return append(db,resolve(db,clip),now,{page,body,at:pos[1]});
      return pair(db,p,clip,excerpt(entry.row,value,start,body));
    });
  },true);

  // The modal uses the same dirty guard as the rest of the desk. Unpublished
  // topic questions and quote tags stay local even if article sync is enabled.
  const btn=(key,name,cls='btn')=>'<button type="button" data-ev="'+key+'" class="'+cls+'">'+esc(name)+'</button>';
  const status=c=>flags.includes(c.flag)?c.flag:flags[0];
  const addQuestion=(questions,title,note='')=>{
    title=title.trim();
    if(!title||title.length>200)throw Error('问题不能为空，最多 200 字。');
    const q=questions.find(x=>x.title===title);
    if(q)return q.id;
    const id=uid();questions.push({id,title,note});return id;
  };
  function viewModal(title,html,action,edit=false){
    popup(title,'<div class="ev-view">'+html+'</div>','',null,true);
    modal.classList.add('ev-modal');
    const box=modal.querySelector('.ev-view');
    box.oninput=()=>{if(edit){modal.dataset.change='1';signal()}};
    box.onclick=async e=>{
      e.stopPropagation();
      const el=e.target.closest('[data-ev]');
      if(!el||busy)return;
      const what=el.dataset.ev;
      if(what==='back'&&modal.dataset.change==='1'&&!confirm('放弃还没保存的修改？'))return;
      const error=$('#error');error.textContent='';busy=true;
      try{
        await action(what,el,box);
      }catch(e){problem(e)}finally{busy=false;signal()}
    };
    box.onkeydown=e=>{
      if(e.isComposing||e.keyCode===229||e.key!=='Enter'||e.target.matches('button,textarea,select'))return;
      e.preventDefault();box.querySelector('[data-ev=save]')?.click();
    };
    modal.scrollTop=0;signal();
    return box;
  }
  function details(db,p,c,scope){
    const had=db.clips.some(x=>x.id===c.id);
    const choices=db.questions.map((q,i)=>'<label class="check"><input type="checkbox" value="'+i+'" '+(c.groups.includes(q.id)?'checked':'')+'>'+esc(q.title)+'</label>').join('');
    const content='<div class="ev-label">'+esc(label(c))+'</div><blockquote>'+esc(c.text)+'</blockquote>'+
      (choices?'<div class="ev-checks">'+choices+'</div>':'')+
      '<label>新问题（可选，每行一个）<textarea rows="2" data-new maxlength="1000" placeholder="这段话回答了什么问题？"></textarea></label>'+
      '<label>与报道的关系<select data-status>'+opts(flags,status(c))+'</select></label>'+
      '<label>核实与追问（仅本机）<textarea rows="2" maxlength="2000" data-note placeholder="还缺什么证据？">'+esc(c.note)+'</textarea></label>'+
      '<div class="actions">'+(had?btn('delete','移除摘录','ev-delete'):'')+'<div class="fill"></div>'+btn('back',scope?'返回':'取消')+btn('save','保存摘录','main')+'</div>';
    const back=()=>scope?board(db,p,scope):dismiss(true);
    viewModal('归到问题 · 可多选',content,async(what,el,box)=>{
      assertProject(p);
      if(what==='back')return back();
      if(what==='delete'){
        if(!confirm('从所有问题和稿子出处里移除这条摘录？稿子正文和原文都会保留。'))return;
        db={...db,clips:db.clips.filter(x=>x.id!==c.id)};
      }else if(what==='save'){
        const questions=[...db.questions],keys=Array.from(box.querySelectorAll('input:checked'),e=>questions[Number(e.value)].id);
        const titles=box.querySelector('[data-new]').value.split('\n').map(s=>s.trim()).filter(Boolean);
        for(const title of titles)keys.push(addQuestion(questions,title));
        const clip={...c,groups:[...new Set(keys)],flag:box.querySelector('select').value,note:box.querySelector('[data-note]').value.trim()};
        db=updated({...db,questions},clip);
      }else return;
      await save(db,p);
      if(box.isConnected){back();if(!scope)notify('摘录已存到本机，打开「按问题看」可查看。')}
    },true);
  }
  function editQuestion(db,p,scope,q){
    const content='<label>问题<input maxlength="200" value="'+esc(q?.title||'')+'" placeholder="这篇稿子要弄清楚什么？"></label>'+
      '<label>还缺什么（可选）<textarea rows="3" maxlength="2000" placeholder="待核实的数字、反例或想找的人…">'+esc(q?.note||'')+'</textarea></label>'+
      '<div class="actions">'+(q?btn('delete','删除问题','ev-delete'):'')+'<div class="fill"></div>'+btn('back','返回')+btn('save','保存问题','main')+'</div>';
    viewModal(q?'编辑问题':'新建问题',content,async(what,el,box)=>{
      assertProject(p);
      if(what==='back')return board(db,p,scope);
      let next='all';
      if(what==='delete'){
        if(!confirm('删除这个问题？已有摘录仍会保留。'))return;
        db={...db,questions:db.questions.filter(x=>x.id!==q.id),clips:db.clips.map(c=>({...c,groups:c.groups.filter(k=>k!==q.id)}))};
      }else if(what==='save'){
        const title=box.querySelector('input').value.trim(),note=box.querySelector('textarea').value.trim();
        if(!title)throw Error('请填写问题。');
        if(db.questions.some(x=>x.title===title&&x.id!==q?.id))throw Error('已经有这个问题了。');
        const questions=db.questions.map(x=>x===q?{...x,title,note}:x);
        next=q?.id||addQuestion(questions,title,note);
        db={...db,questions};
      }else return;
      await save(db,p);
      if(box.isConnected)board(db,p,next);
    },true);
  }
  // The project overview keeps even unplaced links reachable after edits.
  function linkedPair({a,b},i){
    const valid=original(a)&&original(b);
    return '<article data-pair="'+i+'"><div class="ev-row"><b>'+esc(docName(a))+' ↔ '+esc(docName(b))+'</b></div>'+
      '<blockquote>'+esc(linkedText(a))+'</blockquote><blockquote>'+esc(linkedText(b))+'</blockquote>'+
      (valid?'':'<p class="ev-note">原文已有改动或重复，请核对两段文字。</p>')+
      '<div class="ev-ops"><button type="button" class="btn" data-ev="unlink" data-ev-unlink>解除关联</button>'+
      '<button type="button" class="btn lite" data-ev="pair" data-ev-jump '+(valid?'':'disabled')+'>定位两段</button></div></article>';
  }
  function board(db,p,scope='all'){
    assertProject(p);
    const text=story().body,items=db.clips.map(c=>({c,placed:inStory(c,text),at:original(c)}));
    const sections=[['all','全部摘录',items],['story','稿子出处',items.filter(x=>x.c.target).sort((a,b)=>(a.placed?.start??Infinity)-(b.placed?.start??Infinity))],
      ...($('#deep')&&db.links.length?[['links','段落关联',db.links]]:[]),
      ['open','待核实与补问',items.filter(x=>!x.at||x.c.source.current!==undefined||x.c.target&&!x.placed||['待补问','待核实'].includes(status(x.c)))],
      ['loose','未归类',items.filter(x=>!x.c.groups.length)],
      ...db.questions.map(q=>[q.id,q.title,items.filter(x=>x.c.groups.includes(q.id))])];
    const [key,title,shown]=sections.find(([id])=>id===scope)||sections[0],q=db.questions.find(x=>x.id===key);
    const nav=sections.map(([id,t,list],i)=>'<button type="button" data-ev="filter" data-ev-group="'+esc(id)+'" data-i="'+i+'" aria-pressed="'+(key===id)+'"><span>'+esc(t)+'</span><small>'+list.length+'</small></button>').join('');
    const clips=key==='links'?shown.map(linkedPair).join(''):shown.map(({c,placed,at},i)=>{
      const revised=c.source.current!==undefined;
      const note=[!at?'原文变化或重复，请核对':revised?'原文已修改，以上为摘录时的文字':'',!placed&&c.target?'稿中原句已改动、移除或重复':'',c.note].filter(Boolean).join('　·　');
      const tags=db.questions.filter(x=>c.groups.includes(x.id)&&x.id!==key).map(x=>esc(x.title)).join('　·　');
      return '<article data-clip="'+i+'"><div class="ev-row"><b>'+esc(label(c))+'</b><small>'+esc(status(c))+'</small></div>'+
        '<blockquote>'+esc(c.text)+'</blockquote>'+(note?'<p class="ev-note">'+esc(note)+'</p>':'')+
        (tags?'<small>'+tags+'</small>':'')+'<div class="ev-ops">'+btn('details','归类与备注')+
        (at?btn('source','回到原文','lite'):'')+(placed?btn('story','定位稿中','lite'):at&&!revised?btn('append',c.target?'重新摘入':'摘入稿子','lite'):'')+'</div></article>';
    }).join('');
    const empty=key==='story'?'还没有带出处的引语。选中一段采访，单击选区，再点「摘入稿子」。':key==='open'?'目前没有待核实或待补问的摘录。':$('#deep')?'要把两栏文字连起来，选中文字后单击选区，点「关联段落」。':'在采访、公开资料、笔记或访纲里选中文字，单击选区，再点「归到问题」。';
    const content='<div class="ev-grid"><nav aria-label="资料问题">'+btn('new','＋ 新建问题','lite')+nav+'</nav><section><div class="ev-row"><h3>'+esc(title)+'</h3>'+(q?btn('edit','编辑'):'')+'</div>'+
      (q?.note?'<p class="ev-note">还缺什么　'+esc(q.note)+'</p>':'')+(clips||'<p class="ev-blank">'+empty+'</p>')+'</section></div>'+
      '<div class="ev-foot">'+esc(p)+' · 问题和出处仅存本机。摘入时只把所选文字加到稿子末尾。</div>';
    const box=viewModal('按问题看',content,async(what,el)=>{
      assertProject(p);
      if(what==='filter'){
        const top=box.querySelector('nav').scrollTop;
        board(db,p,sections[Number(el.dataset.i)][0]).querySelector('nav').scrollTop=top;return;
      }
      if(what==='edit'||what==='new')return editQuestion(db,p,key,what==='edit'?q:null);
      if(key==='links'){
        const {id,a,b}=shown[Number(el.closest('article').dataset.pair)];
        if(what==='pair'){
          dismiss(true);jumpLink({here:b,there:a},true);return;
        }
        if(what==='unlink'&&confirm('解除这两段文字的关联？两边正文都会保留。')){
          const latest=await load(p);
          const next={...latest,links:latest.links.filter(link=>link.id!==id)};
          await save(next,p);
          if(box.isConnected)board(next,p,key);
        }
        return;
      }
      const c=shown[Number(el.closest('article').dataset.clip)].c;
      if(what==='details')return details(db,p,c,key);
      if(what==='append')return append(db,c,p);
      if(what==='story'||what==='source')jump(c,what==='story');
    });
    modal.classList.add('ev-board');return box;
  }
  window.deskEvidence=Object.freeze({attach,detach,changed,capture,storePositions,closeDeep,reflow,questions:async p=>(await read(p)).questions.map(q=>q.title)});
})();
