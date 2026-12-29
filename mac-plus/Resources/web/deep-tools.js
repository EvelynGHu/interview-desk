// Search never marks up, selects, or replaces the editor's own text. The sound
// engine plays self-contained ambiences and never reads the interview.
(()=>{
  'use strict';
  const scenes={rain:'窗边小雨',train:'夜班列车',sea:'海边潮汐',cafe:'街角咖啡馆'};
  const speaker='<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24"><path d="M11 4 5.5 9H2.5v6h3l5.5 5zM15 9a4 4 0 0 1 0 6M18 5.8a8 8 0 0 1 0 12.4"/></svg>';
  const tool=(id,title,picture)=>'<button type="button" data-dt="'+id+'" class="btn deep-look" aria-label="'+title+'" title="'+title+'" aria-controls="dt-'+id+'" aria-expanded="false">'+picture+'</button>';
  const button=(id,title,picture)=>'<button type="button" data-dt="'+id+'" class="icon" aria-label="'+title+'" title="'+title+'">'+picture+'</button>';
  function mount({section,panes,point,unfold}){
    const q=s=>section.querySelector(s),by=id=>q('[data-dt="'+id+'"]');
    const bar=q('.deep-bar'),events=new AbortController();
    const on=(el,type,fn,capture=false)=>el.addEventListener(type,fn,{capture,signal:events.signal});
    bar.querySelector('[data-do=deep-look]').insertAdjacentHTML('beforebegin',
      tool('find','查找正文 ⌘F',ic('search'))+tool('sound','写作环境音',speaker));
    bar.insertAdjacentHTML('afterend',
      '<div id="dt-find" hidden role="search" aria-label="在打开的栏目中查找">'+
        '<label>'+ic('search',15)+'<input type="search" maxlength="160" autocomplete="off" spellcheck="false" placeholder="查找正文" aria-label="查找正文"></label>'+
        '<select aria-label="查找范围"></select><span role="status" class="dt-result"></span>'+
        button('prev','上一处 ⇧↩',ic('down'))+button('next','下一处 ↩',ic('down'))+button('done','关闭查找 Esc',ic('close'))+
      '</div>'+
      '<div id="dt-sound" hidden role="group" aria-label="写作环境音">'+
        '<div class="row"><h3>写作环境音</h3><span class="fill"></span>'+button('hide','收起环境音',ic('close'))+'</div>'+
        '<div class="dt-scene">'+Object.entries(scenes).map(([id,label])=>'<button type="button" class="btn" data-scene="'+id+'" aria-pressed="'+(id==='rain')+'">'+label+'</button>').join('')+'</div>'+
        '<div class="row"><button type="button" class="main" data-dt="play">播放</button>'+
        '<label>'+speaker+'<input type="range" min="0" max="100" value="24" aria-label="环境音音量"><output>24%</output></label></div>'+
        '<small role="status">离线播放，退出深度时停止</small></div>');
    const find=q('#dt-find'),input=find.querySelector('input'),scope=find.querySelector('select'),count=q('.dt-result');
    const sound=q('#dt-sound'),volume=sound.querySelector('input'),status=sound.querySelector('small');
    let previous,scopePane,sets=[],total=0,selected=-1,timer,composing=false,activeRange,frameId;
    const current=()=>panes().find(p=>p.el.classList.contains('on')&&!p.el.closest('.shut'))||panes().find(p=>!p.el.closest('.shut'))||panes()[0];
    // A range is retained only until the next focus in a document. In particular
    // jumping to a result in a different document leaves the writing caret alone.
    function preserve(){
      const s=getSelection();
      if(!s.rangeCount)return;
      const range=s.getRangeAt(0),p=panes().find(p=>p.page.contains(range.startContainer)&&p.page.contains(range.endContainer));
      if(p)previous={page:p.page,range:range.cloneRange()};
    }
    const overlay=document.createElement('div');
    overlay.className='dt-fallback';section.append(overlay);
    function updateFallback(){
      overlay.replaceChildren();
      if(!activeRange||!activeRange.pane.page.isConnected)return;
      const {range,pane}=activeRange,frame=section.getBoundingClientRect(),clip=pane.scroll.getBoundingClientRect();
      overlay.classList.toggle('is-dim',!!pane.page.closest('.dim'));
      for(const box of range.getClientRects()){
        const left=Math.max(box.left,clip.left),right=Math.min(box.right,clip.right);
        const top=Math.max(box.top,clip.top),bottom=Math.min(box.bottom,clip.bottom);
        if(top>=bottom||left>=right)continue;
        const rect=document.createElement('i');
        Object.assign(rect.style,{left:left-frame.left+'px',top:top-frame.top+'px',width:right-left+'px',height:bottom-top+'px'});
        overlay.append(rect);
      }
    }
    const fallback=!(window.CSS?.highlights&&window.Highlight);
    function scheduleFallback(){
      if(!activeRange||frameId)return;
      frameId=requestAnimationFrame(()=>{frameId=0;updateFallback()});
    }
    if(fallback){on(section,'scroll',scheduleFallback,true);on(window,'resize',scheduleFallback)}
    function clear(){
      if(fallback){cancelAnimationFrame(frameId);frameId=0;activeRange=null;updateFallback()}
      else CSS.highlights.delete('deep-match');
    }
    function choices(){
      if(!panes().includes(scopePane))scopePane=null;
      const here=current();
      scope.replaceChildren(new Option('全部已开栏','all'),...panes().map((p,i)=>new Option((p===here?'当前栏 · ':'')+p.row.label,String(i))));
      scope.value=scopePane?String(panes().indexOf(scopePane)):'all';
      scope.title=scope.selectedOptions[0].textContent;
    }
    function highlight(pane,range){
      if(fallback){activeRange={range,pane};updateFallback()}
      else{
        const hit=new Highlight(range);
        if('priority' in hit)hit.priority=1;
        CSS.highlights.set('deep-match',hit);
      }
    }
    // A result may cross style or comment boundaries. From its first text
    // node walk only the query length, not the whole transcript a second time.
    function resultRange(page,start,length){
      const from=point(page,start);
      if(!from)return;
      let [node,end]=from;
      end+=length;
      if(end>node.length){
        const walk=document.createTreeWalker(page,NodeFilter.SHOW_TEXT);
        walk.currentNode=node;
        while(end>node.length){
          end-=node.length;node=walk.nextNode();
          if(!node)return;
        }
      }
      const range=document.createRange();
      range.setStart(...from);range.setEnd(node,end);
      return range;
    }
    function show(index){
      clear();
      by('next').disabled=by('prev').disabled=!total;
      if(!total){count.textContent=input.value?'没找到':'输入关键词';count.title='';return}
      selected=(index+total)%total;
      const {pane,hits,base}=sets.find(x=>selected<x.base+x.hits.length),start=hits[selected-base];
      count.textContent=(selected+1)+' / '+total+'　'+pane.row.label;
      count.title=count.textContent;
      const range=resultRange(pane.page,start,input.value.length);
      if(!range)return;
      unfold(pane);
      const clip=pane.scroll.getBoundingClientRect(),box=range.getBoundingClientRect();
      if(box.top<clip.top+5||box.bottom>clip.bottom-6)pane.scroll.scrollTop+=box.top-clip.top-clip.height*.3;
      highlight(pane,range);
    }
    function scan(navigate=true,reverse=false,origin=null){
      clearTimeout(timer);timer=0;
      if(find.hidden||composing)return;
      sets=[];total=0;selected=-1;
      const query=input.value;
      // Only literal text. RegExp unicode folding preserves source offsets.
      if(query){
        const re=new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'igu');
        for(const pane of (scopePane?[scopePane]:panes())){
          const hits=[],body=pane.page.textContent;
          let m;
          while((m=re.exec(body)))hits.push(m.index);
          if(hits.length)sets.push({pane,hits,base:total});
          total+=hits.length;
        }
      }
      if(!total||navigate){
        // ⌘F on a selection should stay on that occurrence even when the
        // same sentence appears much earlier in a different pane.
        const set=origin&&sets.find(x=>x.pane.page===origin.page);
        let index=reverse?total-1:0;
        if(set&&origin.page.contains(origin.range.startContainer)){
          const before=document.createRange();
          before.setStart(origin.page,0);before.setEnd(origin.range.startContainer,origin.range.startOffset);
          const i=set.hits.indexOf(before.toString().length);
          if(i>=0)index=set.base+i;
        }
        show(index);
      }
      else{clear();count.textContent='共 '+total+' 处';count.title='';by('next').disabled=by('prev').disabled=false}
    }
    function changed(layout=false){
      if(find.hidden){if(activeRange)clear();return}
      clear();
      if(layout){previous=null;choices()}
      clearTimeout(timer);
      // Edits invalidate all DOM offsets. Count again once typing stops but never
      // scroll to another pane while the journalist is typing.
      timer=setTimeout(()=>scan(false),160);
    }
    function step(back){
      if(composing)return;
      if(timer){scan(true,back);return}
      if(total)show(selected<0?(back?total-1:0):selected+(back?-1:1));
    }
    function closeFind(restore=true){
      if(find.hidden)return;
      clearTimeout(timer);timer=0;clear();find.hidden=true;
      by('find').setAttribute('aria-expanded','false');
      composing=false;sets=[];total=0;selected=-1;
      const prior=previous;previous=null;
      if(!restore)return;
      if(prior?.page.isConnected&&prior.page.contains(prior.range.startContainer)&&!prior.page.closest('.shut')){
        const {page,range}=prior;
        page.focus({preventScroll:true});
        const s=getSelection();s.removeAllRanges();s.addRange(range);
      }else by('find').focus({preventScroll:true});
    }
    function openFind(){
      if(!find.hidden&&find.contains(document.activeElement)){
        input.focus({preventScroll:true});input.select();return;
      }
      preserve();hideSound();window.CSS?.highlights?.delete('lib-locator');
      find.hidden=false;by('find').setAttribute('aria-expanded','true');
      if(scopePane)scopePane=current();
      choices();
      const phrase=previous?.range?.toString()||'';
      if(phrase&&phrase.length<=160&&!/[\r\n]/.test(phrase))input.value=phrase;
      input.focus({preventScroll:true});input.select();
      scan(!!phrase&&input.value===phrase,false,previous);
    }
    function lookup(){
      if(composing||find.hidden)return;
      clearTimeout(timer);clear();
      if(!input.value)scan();
      else{by('next').disabled=by('prev').disabled=false;count.textContent='查找中…';count.title='';timer=setTimeout(scan,90)}
    }
    for(const el of [by('find'),by('sound')])on(el,'mousedown',e=>e.preventDefault());
    on(section,'focusin',e=>{
      if(find.hidden||!e.target.closest('.lib-body'))return;
      previous=null;choices();
      // A debounced lookup must not unexpectedly scroll the writer away
      // from a caret they have just placed.
      if(timer){
        clearTimeout(timer);
        timer=setTimeout(()=>scan(false),160);
      }
    });
    on(input,'compositionstart',()=>{
      composing=true;clearTimeout(timer);timer=0;clear();
      count.textContent='';count.title='';by('next').disabled=by('prev').disabled=true;
    });
    on(input,'compositionend',()=>{composing=false;lookup()});
    on(input,'input',e=>{if(!e.isComposing)lookup()});
    on(scope,'change',()=>{
      scopePane=scope.value==='all'?null:panes()[Number(scope.value)];
      choices();scan();input.focus({preventScroll:true});
    });
    on(document,'keydown',e=>{
      if(e.defaultPrevented||e.isComposing||e.keyCode===229||e.altKey||composing||document.querySelector('dialog[open],#format-editor')||e.target.closest?.('#paper-comment'))return;
      const mod=e.metaKey||e.ctrlKey;
      if(mod&&e.key.toLowerCase()==='f'){e.preventDefault();openFind();return}
      if(!sound.hidden&&e.key==='Escape'){e.preventDefault();hideSound(true);return}
      if(find.hidden)return;
      if(e.key==='Escape'){e.preventDefault();closeFind(find.contains(document.activeElement));return}
      if(e.target===input&&e.key==='Enter'||mod&&e.key.toLowerCase()==='g'){
        e.preventDefault();step(e.shiftKey);
      }
    });
    let engine=null,scene='rain';
    function hideSound(focus=false){
      sound.hidden=true;by('sound').setAttribute('aria-expanded','false');
      if(focus)by('sound').focus({preventScroll:true});
    }
    function indicate(message){
      document.querySelector('#fx-sound')?.dispatchEvent(new Event('sync'));
      by('sound').classList.toggle('dt-live',!!engine);
      by('sound').title=engine?'正在播放 · '+scenes[scene]:'写作环境音';
      by('play').textContent=engine?'暂停':'播放';
      status.textContent=message||(engine?'正在播放 · '+scenes[scene]:'离线播放，退出深度时停止');
    }
    function stop(){
      engine?.stop();engine=null;indicate();
    }
    function start(){
      engine?.stop(true);engine=null;
      try{
        const session=ambient(scene,Number(volume.value));
        engine=session;indicate();
        session.ready.catch(()=>{if(engine===session){stop();indicate('播放失败，请检查本机音频后重试')}});
      }catch{indicate('当前无法播放环境音，请检查本机音频')}
    }
    on(volume,'input',()=>{
      sound.querySelector('output').textContent=volume.value+'%';
      engine?.volume(Number(volume.value));
    });
    on(document,'pointerdown',e=>{
      if(!sound.hidden&&!sound.contains(e.target)&&!by('sound').contains(e.target))hideSound();
    },true);
    on(section,'click',e=>{
      const el=e.target.closest('[data-dt],[data-scene]');
      if(!el)return;
      e.stopPropagation();
      switch(el.dataset.dt){
        case 'find':if(find.hidden)openFind();else closeFind();break;
        case 'sound':
          if(!sound.hidden){hideSound();break}
          sound.hidden=false;by('sound').setAttribute('aria-expanded','true');
          if(!e.detail)sound.querySelector('[aria-pressed=true]').focus();
          break;
        case 'prev':case 'next':step(el.dataset.dt==='prev');input.focus({preventScroll:true});break;
        case 'done':closeFind();break;
        case 'hide':hideSound(true);break;
        case 'play':if(engine)stop();else start();break;
        default:
          if(!Object.hasOwn(scenes,el.dataset.scene)||el.dataset.scene===scene)return;
          scene=el.dataset.scene;
          for(const choice of sound.querySelectorAll('[data-scene]'))choice.setAttribute('aria-pressed',String(choice===el));
          if(engine)start();
      }
    });
    on(window,'pagehide',stop);
    // The palette may offer matching ambience. Merely choosing a scene is silent.
    function pair(name){
      if(!Object.hasOwn(scenes,name))return;
      if(engine&&scene===name){stop();return}
      scene=name;
      for(const choice of sound.querySelectorAll('[data-scene]'))choice.setAttribute('aria-pressed',String(choice.dataset.scene===scene));
      start();
    }
    return {changed,closeFind,highlight,pair,playing:()=>engine?scene:'',dispose(){events.abort();closeFind(false);stop()}};
  }

  // Decode only after an explicit play command. The compressed audio stays in
  // the app bundle even when the computer is offline. No local file fetches.
  async function decode(ctx,key){
    const data=atob(window.deskAmbience[key]),bytes=new Uint8Array(data.length);
    for(let i=0;i<data.length;i++)bytes[i]=data.charCodeAt(i);
    return ctx.decodeAudioData(bytes.buffer);
  }
  // Overlap the two ends of the recording at equal power. Rotate the result
  // so sample zero is inside a continuous sound, away from MP3 padding.
  function loop(ctx,raw,seconds){
    const n=Math.min(Math.round(seconds*raw.sampleRate),Math.floor(raw.length/3));
    const end=raw.length-n;
    const result=ctx.createBuffer(raw.numberOfChannels,end,raw.sampleRate);
    for(let k=0;k<raw.numberOfChannels;k++){
      const input=raw.getChannelData(k),out=result.getChannelData(k);
      out.set(input.subarray(n,end));
      for(let i=0;i<n;i++){
        const a=i/(n-1)*Math.PI/2;
        out[end-n+i]=Math.cos(a)*input[end+i]+Math.sin(a)*input[i];
      }
    }
    return result;
  }
  function ambient(scene,level){
    const Audio=window.AudioContext||window.webkitAudioContext;
    const ctx=new Audio(),master=ctx.createGain();
    let stopped=false,started=false;
    master.gain.value=0;master.connect(ctx.destination);
    const volume=value=>{
      level=value;
      if(!started||stopped)return;
      master.gain.setTargetAtTime(value/100,ctx.currentTime,.06);
    };
    function stop(switching=false){
      if(stopped)return;
      stopped=true;
      const tail=switching?.76:.32;
      if(started)master.gain.setTargetAtTime(0,ctx.currentTime,tail/6);
      setTimeout(()=>ctx.close().catch(()=>{}),started?tail*1000:0);
    }
    const ready=(async()=>{
      const [,bed,gull]=await Promise.all([ctx.resume(),decode(ctx,scene),scene==='sea'?decode(ctx,'gull'):null]);
      if(stopped)return;
      const source=ctx.createBufferSource();
      source.buffer=loop(ctx,bed,scene==='train'?3.2:1.85);
      source.loop=true;source.connect(master);
      // Start already moving, near the first run of track joints.
      source.start(0,scene==='train'?4.7:0);
      started=true;
      master.gain.setTargetAtTime(level/100,ctx.currentTime,.32);
      // The gull has its own clock. It drifts out of sync with the tide.
      if(gull){
        const fly=delay=>{
          if(stopped||ctx.state==='closed')return;
          const bird=ctx.createBufferSource();
          bird.buffer=gull;bird.connect(master);bird.playbackRate.value=.94+Math.random()*.1;
          bird.onended=()=>{bird.onended=null;fly(38+Math.random()*34)};
          bird.start(ctx.currentTime+delay);
        };
        fly(5+Math.random()*2);
      }
    })();
    return {ready,volume,stop};
  }
  window.deskDeepTools=Object.freeze({mount});
})();
