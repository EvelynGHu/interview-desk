/* Turn pasted Markdown and transcripts into the desk's own headings, bold, lists
 * and speaker lines. Pure text in, text out. Every surviving character keeps a
 * map back to where it came from, so that styles and comments move with it. */
(() => {
  'use strict';
  const BOLD=1,ITALIC=2,MARK=4,UNDER=64,LEVELS=[0,128,256,384],HEADING=384;
  const HOLE='\uE000';
  const role=/^(?:采访者|采访人|采访方|提问者|记者|主持人|受访者|受访人|被采访者|嘉宾|问|答|Q|A|Interviewer|Interviewee|Host|Guest|(?:说话人|发言人|讲话人|speaker)(?:\s*[_-]?\s*[a-z甲乙丙丁一二三四五六七八九十])?)$/i;
  const stamp=/^(?:\[[\d:.,]+\]|【[\d:]+】|\d{1,3}:[0-5]\d(?::[0-5]\d)?)\s*/;
  const names={title:'标题',date:'日期',tags:'标签',tag:'标签',source:'来源',author:'作者'};
  const meta=/^(?:[-*+•]\s*)?(?:\*\*)?(?:场合|形式|受访者|采访者|说明|整理说明|标题|日期|标签|来源|时间|地点|title|date|tags|source)(?:\*\*)?\s*[：:]/i;
  const appendix='附：整理说明';

  function split(text){
    const out=[];
    let at=0;
    for(const raw of text.split('\n')){out.push({raw,at,end:at+raw.length});at+=raw.length+1}
    return out;
  }
  // 「**[00:03] 问**：」,「**问：**」and「问：」all name the same speaker.
  function speaker(raw){
    const bold=/^\s*(?:\[[\d:.,]+\]\s*)?\*\*/.test(raw);
    const text=raw.trim().replace(/\*\*/g,'').replace(stamp,'');
    const m=text.match(/^([^：:]{1,24}?)\s*[：:]/);
    if(!m)return null;
    return {label:m[1].trim().replace(/[\s_-]*\d{1,5}$/,'')||m[1].trim(),bold};
  }
  // Strong signs only. A lone * or _ in ordinary writing is never Markdown.
  function marked(text){
    if(text.includes('```'))text=text.replace(/^[ \t]*```[^]*?(?:^[ \t]*```[^\n]*$|$(?![^]))/gm,'');
    return /^---\n(?:[^\n]*\n){1,20}?---(?:\n|$)/.test(text.trimStart())||
      /^ {0,3}#{1,6}[ \t]+\S/m.test(text)||/\*\*\S(?:[^\n]*?\S)?\*\*/.test(text)||
      /^[ \t]*>[ \t]?\S/m.test(text)||
      /\[[^\]\n]+\]\(https?:\/\/[^)\s]+\)/.test(text)||/\[\[[^\]\n]+\]\]/.test(text)||
      /==\S(?:[^=\n]*\S)?==/.test(text)||/^[ \t]*\|(?:[ \t]*:?-{3,}:?[ \t]*\|)+[ \t]*$/m.test(text)||
      (text.match(/^[ \t]*[-*+][ \t]+\S/gm)||[]).length>1;
  }

  // Work on one line. Matched or literal characters turn into holes, so no
  // later rule can see a marker inside code, a link or an address.
  function inline(text,line,cut,style,put,plainBold){
    let w=line.text;
    const base=line.from;
    const hole=(a,b)=>{w=w.slice(0,a)+HOLE.repeat(b-a)+w.slice(b)};
    const drop=(a,b)=>{cut.fill(1,base+a,base+b);hole(a,b)};
    const each=(pattern,fn)=>{for(const m of [...w.matchAll(pattern)])fn(m,m.index)};
    each(/(`+)([^`]+)\1/g,(m,i)=>{
      const n=m[1].length;drop(i,i+n);drop(i+m[0].length-n,i+m[0].length);hole(i,i+m[0].length);
    });
    each(/\\([\\`*_{}\[\]()#+\-.!|>~=])/g,(m,i)=>{drop(i,i+1);hole(i,i+2)});
    each(/!?\[([^\]\uE000]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g,(m,i)=>{
      const start=i+m[0].indexOf('[')+1,close=start+m[1].length,url=close+2,stop=url+m[2].length;
      drop(i,start);
      if(m[1]===m[2]||m[2][0]==='#')drop(close,i+m[0].length);
      else{
        drop(close,url);if(m[1])put(base+url,' ');
        hole(url,stop);drop(stop,i+m[0].length);
      }
    });
    each(/!?\[\[(?:[^\]|\n]*\|)?([^\]|\n]+)\]\]/g,(m,i)=>{
      const start=i+m[0].lastIndexOf(m[1]);
      drop(i,start);drop(start+m[1].length,i+m[0].length);
    });
    each(/<(https?:\/\/[^>\s]+)>/g,(m,i)=>{drop(i,i+1);drop(i+m[0].length-1,i+m[0].length)});
    each(/https?:\/\/[^\s<>"）】」]+/g,(m,i)=>hole(i,i+m[0].length));
    const wrap=(open,close,bits,guard)=>{
      const literal=s=>s.replace(/[*+^$.?|()[\]{}\\]/g,'\\$&');
      each(new RegExp(literal(open)+'(?!\\s)((?:(?!'+literal(open)+').)+?)'+literal(close),'g'),(m,i)=>{
        const end=i+m[0].length;
        if(guard&&(guard.test(w[i-1]||'')||guard.test(w[end]||'')))return;
        if(/\s$/.test(m[1]))return;
        drop(i,i+open.length);drop(end-close.length,end);
        const mask=bits(i,m[1]);
        for(let k=base+i+open.length;k<base+end-close.length;k++)style[k]|=mask;
      });
    };
    wrap('***','***',()=>BOLD|ITALIC);
    wrap('**','**',plainBold);
    wrap('__','__',()=>BOLD,/[\p{L}\p{N}_]/u);
    wrap('==','==',()=>MARK);
    wrap('<u>','</u>',()=>UNDER);
    wrap('*','*',()=>ITALIC,/[A-Za-z0-9*]/);
    wrap('_','_',()=>ITALIC,/[\p{L}\p{N}_]/u);
  }

  // runs tells headings that are already formatted from ordinary lines.
  function plan(text,{transcript=false,runs=[]}={}){
    const lines=split(text),markdown=marked(text);
    let first=lines.findIndex(l=>l.raw.trim());
    if(first<0)return null;
    // Classify the block of every line before touching a character.
    let fence=false,k=first;
    if(markdown&&lines[first].raw.trim()==='---'){
      const close=lines.findIndex((l,i)=>i>first&&i<=first+21&&l.raw.trim()==='---');
      if(close>first+1&&lines.slice(first+1,close).every(l=>!l.raw.trim()||/^\s*(?:-\s|[\w\u4e00-\u9fff-]+\s*:)/.test(l.raw))){
        lines[first].kind=lines[close].kind='gone';
        for(let i=first+1;i<close;i++)lines[i].kind='front';
        k=close+1;
      }
    }
    for(let i=k;i<lines.length;i++){
      const l=lines[i],s=l.raw;
      if(markdown&&/^\s*```/.test(s)){l.kind='code';fence=!fence;continue}
      if(fence){l.kind='code';continue}
      if(!s.trim())l.kind='blank';
      else if(markdown&&/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(s))l.kind='rule';
      else if(markdown&&/^ {0,3}#{1,6}[ \t]+\S/.test(s))l.kind='heading';
      else if(markdown&&/^\s*\|(?:\s*:?-{3,}:?\s*\|)+\s*$/.test(s))l.kind='gone';
      else if(markdown&&/^\s*\|.*\|\s*$/.test(s))l.kind='table';
      else if(markdown&&/^\s*>/.test(s))l.kind='quote';
      else if(/^\s*(?:[-*+]|•)[ \t]+\S/.test(s))l.kind='item';
      else l.kind='text';
    }
    let r=0;
    for(const l of lines){
      while(r<runs.length&&runs[r][1]<=l.at)r++;
      l.titled=l.kind==='text'&&l.end>l.at&&r<runs.length&&runs[r][0]<l.end&&!!(runs[r][2]&HEADING);
    }

    // A speaker is a label that keeps coming back at the start of a line.
    let turns=0,gaps=0,start=0;
    if(transcript){
      const count=new Map();
      for(const l of lines){
        if(l.kind!=='text'||l.titled)continue;
        const who=l.who=speaker(l.raw);
        if(who)count.set(who.label,(count.get(who.label)||0)+1);
      }
      let previous='';
      for(const [i,l] of lines.entries()){
        const n=l.who&&count.get(l.who.label);
        l.turn=!!l.who&&(role.test(l.who.label)?n>1:l.who.bold&&n>2);
        if(l.turn){if(turns++&&previous==='blank')gaps++}
        if(l.kind!=='gone')previous=l.kind;
      }
      transcript=turns>2;
      // Everything above the first question describes the transcript.
      if(transcript){
        start=lines.findIndex((l,i)=>l.turn||l.titled||l.kind==='heading'&&!/^ {0,3}#[ \t]/.test(l.raw));
        const head=lines.slice(0,start);
        if(!head.some(l=>['front','rule','heading'].includes(l.kind))&&head.filter(l=>meta.test(l.raw.trim())).length<2)start=0;
      }
    }
    const compact=transcript&&gaps*2>=turns-1&&gaps>1;
    if(!markdown&&!compact&&!start)return null;

    const cut=new Uint8Array(text.length),style=new Uint16Array(text.length),puts=new Map();
    const put=(at,value)=>puts.set(at,(puts.get(at)||'')+value);
    for(const [i,l] of lines.entries()){
      if(['gone','rule','blank','code'].includes(l.kind))continue;
      const trailing=l.raw.length-l.raw.trimEnd().length;
      if(trailing)cut.fill(1,l.end-trailing,l.end);
      if(!markdown)continue;
      let from=l.at,to=l.end-trailing,m,level=0;
      const skip=n=>{cut.fill(1,from,from+n);from+=n};
      if(l.kind==='front'){
        m=l.raw.match(/^(\s*)([\w-]+)(\s*:\s*)/);
        if(m){
          const label=names[m[2].toLowerCase()];
          if(label){skip(m[0].length);put(from,label+'：')}
          else from+=m[0].length;
          const value=text.slice(from,to),box=value.match(/^\[(.*)\]$/),quote=value.match(/^(["'])(.*)\1$/);
          if(box||quote){cut[from]=1;cut[to-1]=1}
          if(box)for(const comma of value.matchAll(/,\s*/g)){
            cut.fill(1,from+comma.index,from+comma.index+comma[0].length);put(from+comma.index,'、');
          }
        }
        continue;
      }
      if(l.kind==='heading'){
        m=l.raw.match(/^ {0,3}(#{1,6})[ \t]+/);level=Math.min(3,m[1].length);skip(m[0].length);
        const tail=text.slice(from,to).match(/[ \t]+#+$/);
        if(tail){cut.fill(1,to-tail[0].length,to);to-=tail[0].length}
      }
      if(l.kind==='quote'){
        m=l.raw.match(/^\s*(?:>[ \t]?)+/);skip(m[0].length);
        if(!text.slice(from,to).trim()){l.kind='blank';continue}
        if(!/^\s*[-*+][ \t]+\S/.test(text.slice(from,to)))put(from,'▎');
      }
      if(l.kind==='table'){
        for(const bar of l.raw.matchAll(/\s*\|\s*/g)){
          const a=l.at+bar.index,b=a+bar[0].length;
          cut.fill(1,a,b);
          if(bar.index&&b<to)put(b,' ｜ ');
        }
      }
      if((m=text.slice(from,to).match(/^(\s*)([-*+][ \t]+)(\[[ xX]\][ \t]+)?(?=\S)/))){
        from+=m[1].length;skip(m[2].length+(m[3]?.length||0));
        put(from,m[3]?(m[3][1]===' '?'☐ ':'☑ '):'• ');
      }
      const line={from,text:text.slice(from,to)};
      // A speaker's name has its own look, and a heading is bold already.
      const name=l.turn?line.text.match(/^(?:\*\*)?(?:\[[\d:.,]+\]|【[\d:]+】|\d{1,3}:[0-5]\d(?::[0-5]\d)?)?[^：:]*[：:]/)?.[0].length||0:0;
      inline(text,line,cut,style,put,at=>level||at<name?0:BOLD);
      if(level)for(let c=from;c<to;c++)style[c]=style[c]&~BOLD|LEVELS[level];
      if(level===1&&i<start)for(let c=from;c<to;c++)style[c]=BOLD;
    }

    // Put the lines together again and remember where each character went.
    const map=new Int32Array(text.length+1).fill(-1),pieces=[],masks=[];
    let length=0,last='',any=false;
    const add=(value,mask=0)=>{pieces.push(value);masks.push([length,length+value.length,mask]);length+=value.length};
    function emit(l){
      if(any)add('\n');
      any=true;
      let from=-1;
      const flush=to=>{if(from>=0)add(text.slice(from,to));from=-1};
      const begin=length;
      for(let c=l.at;c<=l.end;c++){
        const extra=puts.get(c);
        if(extra){flush(c);add(extra)}
        if(c===l.end)break;
        if(cut[c])flush(c);
        else{
          if(from<0){from=c}
          map[c]=length+c-from;
        }
      }
      flush(l.end);
      if(l.end<text.length)map[l.end]=length;
      return length>begin;
    }
    const blank=()=>{if(any&&last!=='blank'){add('\n');last='blank'}};
    for(const l of lines.slice(start)){
      if(l.kind==='gone')continue;
      const title=l.kind==='heading'||l.titled||/^【[^】]{1,60}】$/.test(l.raw.trim());
      if(l.kind==='blank'||l.kind==='rule'){if(!compact)blank();continue}
      if(compact&&title)blank();
      emit(l);last=l.kind;
    }
    const head=lines.slice(0,start).filter(l=>!['gone','blank','rule'].includes(l.kind));
    if(head.length){
      if(last!=='blank')blank();
      add('\n');add(appendix,LEVELS[3]);
      for(const l of head)emit(l);
    }
    const result=pieces.join('');
    for(let c=0;c<map.length;c++)if(map[c]>=result.length)map[c]=-1;
    const added=new Uint16Array(result.length);
    for(let c=0;c<text.length;c++)if(style[c]&&map[c]>=0&&!cut[c])added[map[c]]=style[c];
    for(const [a,b,mask] of masks)if(mask)added.fill(mask,a,b);
    if(result===text&&!added.some(Boolean))return null;
    return {text:result,map,added,cut,moved:!!head.length,compact};
  }

  // Carry the styles and comments of the original over to the new text.
  function apply(text,{runs=[],comments=[],from=0,to=text.length,transcript=false}={}){
    const local=runs.filter(([a,b])=>b>from&&a<to).map(([a,b,m])=>[Math.max(a,from)-from,Math.min(b,to)-from,m]);
    const p=plan(text.slice(from,to),{transcript,runs:local});
    if(!p)return null;
    const body=text.slice(0,from)+p.text+text.slice(to),shift=body.length-text.length;
    const at=c=>c<from?c:c>=to?c+shift:p.map[c-from]<0||p.cut[c-from]?-1:from+p.map[c-from];
    const masks=new Uint16Array(body.length);
    for(const [a,b,m] of runs)for(let c=a;c<b;c++){const n=at(c);if(n>=0)masks[n]=m}
    for(let c=0;c<p.added.length;c++){
      const more=p.added[c],n=from+c;
      if(more)masks[n]=more&HEADING?masks[n]&~HEADING|more:masks[n]|more;
    }
    const next=[];
    for(let c=0;c<masks.length;){
      const begin=c,mask=masks[c++];
      while(c<masks.length&&masks[c]===mask)c++;
      if(mask)next.push([begin,c,mask]);
    }
    const notes=[];
    for(const [a,b,note] of comments){
      let left=-1,right=-1;
      for(let c=a;c<b;c++){const n=at(c);if(n<0||n<right)continue;if(left<0)left=n;right=n+1}
      // Never lose a comment quietly, even one attached to a bare marker.
      if(left<0)throw Error('有一条批注只标在格式符号上，请先移动或删除它，再整理格式。');
      notes.push([left,right,note]);
    }
    notes.sort((x,y)=>x[0]-y[0]);
    const caret=c=>{
      if(c<=from)return c;
      if(c>=to)return c+shift;
      for(let i=c;i<to;i++){const n=at(i);if(n>=0)return n}
      return from+p.text.length;
    };
    return {body,runs:next,comments:notes,caret,moved:p.moved,compact:p.compact};
  }
  // Cheap enough for every save: is there anything to tidy?
  const needed=(text,options)=>!!plan(text,options);
  window.deskTidy=Object.freeze({apply,needed});
})();
