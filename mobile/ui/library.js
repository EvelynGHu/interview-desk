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
  function bodies(drafts,tab){
    const value=drafts?.[tab];
    if(typeof value!=='string'||!value.trim())return {};
    const text=lines(value),tags=origins(drafts,tab,text.length);
    const parts=new Map();
    let last='';
    text.forEach((line,i)=>{
      if(!line.trim()){
        if(last)parts.get(last).push('');
        return;
      }
      const tag=tags[i];
      if(!parts.has(tag))parts.set(tag,[]);
      const group=parts.get(tag);
      if(last!==tag&&group.length&&group[group.length-1])group.push('');
      group.push(line);
      last=tag;
    });
    return Object.fromEntries(Array.from(parts,([tag,group])=>[sources[tag],group.join('\n').trim()]));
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
  window.deskLibraryAnnotate=(row,people,label,save)=>{
    if(!window.deskFormat)throw Error('标注工具未加载，请重新打开采访台。');
    const {id,tab,source,body,name,runs}=row;
    const draft=people.find(p=>p.id===id)?.drafts;
    if(!draft||body!==bodies(draft,tab)[source])throw Error('资料已变化，请刷新后再标注。');
    const expectedFormats=draft['formats_'+tab]||'';
    const original=draft[tab];
    const prefix={mine:'我的资料',ai:'AI 资料',unknown:'来源待确认'}[source];
    window.deskFormat.open({name,label:prefix+' · '+label,body,runs,onSave:async spans=>{
      const groups=decode(expectedFormats);
      groups[source]=spans;
      await save({op:'write',formatOnly:true,id,tab,body:original,expectedFormats,formats:serialize(groups)});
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
    if(request.formatOnly||request.op!=='write'||!tabs.includes(request.tab))return request;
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
