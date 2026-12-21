/* Local projection of current drafts. No separate copies of notes or outbound text.
 * A one-character attribution per line travels with that field in encrypted sync.
 * Blank lines separate paragraphs but never generate their own entry. */
(() => {
  'use strict';
  const tabs=['interview','private','research','channel'];
  const sources={m:'mine',a:'ai',u:'unknown'};
  const lines=text=>text.replace(/\r\n?/g,'\n').split('\n');
  function origins(drafts,tab,count){
    const saved=drafts['origins_'+tab];
    if(typeof saved==='string'&&saved.length===count&&/^[mau]+$/.test(saved))return saved;
    // The old "我的采访" editor was reserved for the reporter.
    return (tab==='interview'?'m':'u').repeat(count);
  }

  // Annotation coordinates belong to a single projected body. Storing only
  // ranges and style bits keeps user text out of both CSS and HTML metadata.
  const sourceKeys=Object.values(sources);
  function decode(raw){
    const result={};
    if(!raw||typeof raw!=='string'||raw.length>120000)return result;
    try{
      const parsed=JSON.parse(raw);
      for(const key of sourceKeys){
        const runs=parsed?.[key];
        let end=0;
        if(Array.isArray(runs)&&runs.every(r=>{
          if(!Array.isArray(r)||r.length!==3||!r.every(Number.isInteger))return false;
          if(r[0]<end||r[0]>=r[1]||r[1]>300000||r[2]<1||r[2]>39)return false;
          end=r[1];return true;
        }))result[key]=runs;
      }
    }catch{}
    return result;
  }
  function serialize(groups){
    const populated=sourceKeys.filter(key=>groups[key]?.length);
    return populated.length?JSON.stringify(Object.fromEntries(populated.map(k=>[k,groups[k]]))):'';
  }
  // A source may appear repeatedly, interleaved with another source. Keep its
  // physical line ranges so editing a filtered entry never moves other notes.
  function project(drafts,tab){
    const value=drafts?.[tab];
    if(typeof value!=='string'||!value.trim())return {};
    const text=lines(value),tags=origins(drafts,tab,text.length);
    const parts=new Map();
    let last;
    text.forEach((line,i)=>{
      if(!line.trim()){
        if(last)last.blanks++;
        return;
      }
      const tag=tags[i];
      if(last?.tag!==tag){
        if(!parts.has(tag))parts.set(tag,[]);
        last={tag,start:i,end:i,blanks:0};
        parts.get(tag).push(last);
      }
      last.end=i;last.blanks=0;
    });
    return Object.fromEntries(Array.from(parts,([tag,blocks])=>{
      let body='';
      for(const [i,b] of blocks.entries()){
        const raw=text.slice(b.start,b.end+1).map(line=>line.trim()?line:'').join('\n');
        b.leading=i===0?raw.match(/^\s*/)[0]:'';
        b.trailing=i===blocks.length-1?raw.match(/\s*$/)[0]:'';
        b.text=raw.slice(b.leading.length,raw.length-b.trailing.length);
        body+=b.text;
        b.at=body.length;
        b.gap=i<blocks.length-1?'\n'.repeat(Math.max(2,b.blanks+1)):'';
        body+=b.gap;
      }
      return [sources[tag],{body,blocks}];
    }));
  }
  function bodies(drafts,tab){
    return Object.fromEntries(Object.entries(project(drafts,tab)).map(([key,item])=>[key,item.body]));
  }

  function replaceSource(draft,tab,source,body){
    const views=project(draft,tab),{blocks,body:before}=views[source];
    const error='这份资料与其他来源交错。请保留分段空行，或到受访者页编辑完整正文。';
    const value=draft[tab],raw=lines(value),rowTags=origins(draft,tab,raw.length);
    const endings=value.match(/\r\n?|\n/g)||[];
    let left=0,right=0;
    const limit=Math.min(before.length,body.length);
    while(left<limit&&before[left]===body[left])left++;
    while(right<limit-left&&before[before.length-1-right]===body[body.length-1-right])right++;
    const oldGaps=[...before.matchAll(/\n{2,}/g)],newGaps=[...body.matchAll(/\n{2,}/g)];
    const ordinal=new Map(oldGaps.map((gap,i)=>[gap.index,i]));
    let from=0,pos=0;
    const parts=[],tags=[];
    function unchanged(to){
      while(pos<to){
        parts.push(raw[pos],endings[pos]||'');tags.push(rowTags[pos]);pos++;
      }
    }
    for(const block of blocks){
      const {start,end,gap,at,tag}=block;
      let cut=body.length;
      if(gap){
        // Preserve exact boundaries on either side of a local edit. With
        // multiple edits only use paragraph order when the count still fits.
        if(at+gap.length<=left)cut=at;
        else if(at>=before.length-right)cut=at+body.length-before.length;
        else if(oldGaps.length===newGaps.length)cut=newGaps[ordinal.get(at)]?.index;
        if(cut==null||!body.startsWith(gap,cut))throw Error(error);
      }
      const portion=body.slice(from,cut);
      if(!portion.trim())throw Error(error);
      unchanged(start);
      if(portion===block.text)unchanged(end+1);
      else{
        const replacement=lines(block.leading+portion+block.trailing);
        replacement.forEach((line,i)=>{
          const newline=i===replacement.length-1?endings[end]||'':endings[start+i]||'\n';
          parts.push(line,newline);tags.push(tag);
        });
        pos=end+1;
      }
      from=cut+gap.length;
    }
    unchanged(raw.length);
    const result={body:parts.join(''),origins:tags.join('')};
    const after=bodies({[tab]:result.body,['origins_'+tab]:result.origins},tab);
    if(sourceKeys.some(k=>after[k]!== (k===source?body:views[k]?.body)))throw Error(error);
    return result;
  }
  window.deskLibraryEntries=people=>{
    const entries=[];
    for(const tab of tabs)for(const {id,name,role,drafts} of people){
      const marks=decode(drafts?.['formats_'+tab]);
      for(const [source,body] of Object.entries(bodies(drafts,tab))){
        const runs=(marks[source]||[]).filter(r=>r[1]<=body.length);
        entries.push({id,name,role,tab,source,body,runs});
      }
    }
    return entries;
  };
  window.deskLibraryAnnotate=(row,people,label,save,{host,onClose}={})=>{
    if(!window.deskFormat)throw Error('标注工具未加载，请重新打开采访台。');
    const {id,tab,source,body,name,runs}=row;
    const draft=people.find(p=>p.id===id)?.drafts;
    if(!draft||body!==bodies(draft,tab)[source])throw Error('资料已变化，请刷新后再编辑。');
    const expectedFormats=draft['formats_'+tab]||'';
    const original=draft[tab];
    const prefix={mine:'我的资料',ai:'AI 资料',unknown:'来源待确认'}[source];
    return window.deskFormat.open({host,onClose,name,label:prefix+' · '+label,body,runs,onSave:async (spans,edited=body)=>{
      const next=edited.trim();
      if(!next)throw Error('请保留正文。需要清空整份资料时请到受访者页核对。');
      const groups=decode(expectedFormats);
      const offset=edited.length-edited.trimStart().length;
      groups[source]=spans.map(([a,b,m])=>[Math.max(0,a-offset),Math.min(next.length,b-offset),m])
        .filter(([a,b])=>a<b);
      const change=next===body?{formatOnly:true,body:original}:replaceSource(draft,tab,source,next);
      if(change.body.length>(tab==='interview'?300000:70000))throw Error('正文超过本栏字数上限，请缩短后再保存。');
      await save({op:'write',id,tab,...change,expectedFormats,formats:serialize(groups)});
    }});
  };

  // Preserve styles on unchanged portions of the text. A new sentence should
  // never silently inherit emphasis intended for a sentence it replaced.
  function rebase(oldText,newText,runs){
    if(!oldText||!newText||!runs?.length)return [];
    if(oldText===newText)return runs;
    const insert=newText.indexOf(oldText);
    if(insert>=0&&newText.lastIndexOf(oldText)===insert)
      return runs.map(([start,end,style])=>[start+insert,end+insert,style]);
    const a=oldText.length,b=newText.length,limit=Math.min(a,b);
    let prefix=0,suffix=0;
    while(prefix<limit&&oldText[prefix]===newText[prefix])prefix++;
    while(suffix<limit-prefix&&oldText[a-1-suffix]===newText[b-1-suffix])suffix++;
    // Keep a pair of UTF-16 surrogate halves together.
    if(prefix&&/[\uD800-\uDBFF]/.test(oldText[prefix-1]))prefix--;
    if(suffix&&/[\uDC00-\uDFFF]/.test(oldText[a-suffix]))suffix--;
    const out=[];
    function add(start,end,style){
      if(start>=end)return;
      const last=out[out.length-1];
      if(last&&last[1]===start&&last[2]===style)last[1]=end;
      else out.push([start,end,style]);
    }
    const blocks=[[0,prefix,0]];
    // When several lines changed in one edit, also match whole unchanged,
    // unambiguous lines in the middle. Never guess among duplicates.
    if(a>prefix+suffix&&b>prefix+suffix){
      const uniqueLines=(text,end)=>{
        const map=new Map();
        let pos=0;
        for(const line of text.split('\n')){
          if(line&&pos>=prefix&&pos+line.length<=end)
            map.set(line,map.has(line)?-1:pos);
          pos+=line.length+1;
        }
        return map;
      };
      const oldLines=uniqueLines(oldText,a-suffix),newLines=uniqueLines(newText,b-suffix);
      let next=prefix;
      for(const [line,start] of oldLines){
        const pos=newLines.get(line);
        if(start>=0&&pos>=next){
          blocks.push([start,start+line.length,pos-start]);
          next=pos+line.length;
        }
      }
    }
    blocks.push([a-suffix,a,b-a]);
    let i=0;
    for(const [left,right,shift] of blocks){
      while(i<runs.length&&runs[i][1]<=left)i++;
      for(let j=i;j<runs.length&&runs[j][0]<right;j++){
        const [start,end,style]=runs[j];
        if(end<=a)add(Math.max(start,left)+shift,Math.min(end,right)+shift,style);
      }
    }
    return out;
  }

  window.deskLibraryWrite=(request,people)=>{
    if(request.formatOnly||request.op!=='write'||!tabs.includes(request.tab)||
       (request.origins!==undefined&&request.expectedFormats!==undefined))return request;
    const {fromAI,...payload}=request;
    const drafts=people.find(p=>p.id===request.id)?.drafts||{};
    const original=lines(drafts[request.tab]||''),updated=lines(request.body||'');
    const oldTags=origins(drafts,request.tab,original.length);
    // Preserve unchanged lines even after reordering. Consume each match once,
    // including repeated lines, so adding text never reclassifies a whole page.
    const previous=new Map();
    original.forEach((line,i)=>{
      const key=line.trim();
      if(!previous.has(key))previous.set(key,{tags:[],index:0});
      previous.get(key).tags.push(oldTags[i]);
    });
    const fresh=fromAI?'a':'m';
    const tags=updated.map(line=>{
      const match=previous.get(line.trim());
      return match?.tags[match.index++]||fresh;
    });
    const result={...payload,origins:tags.join('')};
    const tab=request.tab,expectedFormats=drafts['formats_'+tab]||'';
    if(expectedFormats){
      const next={...drafts,[tab]:request.body,['origins_'+tab]:result.origins};
      const before=bodies(drafts,tab),after=bodies(next,tab),groups=decode(expectedFormats);
      for(const source of sourceKeys)groups[source]=rebase(before[source],after[source],groups[source]);
      result.expectedFormats=expectedFormats;
      result.formats=serialize(groups);
    }
    return result;
  };
})();
