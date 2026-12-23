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

  // Each source owns independent style and comment ranges. Note text is
  // metadata only, never written into the draft, clipboard or rendered spans.
  const sourceKeys=Object.values(sources);
  function validComments(notes,limit=300000){
    let end=0;
    return Array.isArray(notes)&&notes.every(note=>{
      if(!Array.isArray(note)||note.length!==3)return false;
      const [a,b,text]=note;
      if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<end||a>=b||b>limit||
         typeof text!=='string'||!text.trim()||text.length>2000||
         /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ud800-\udfff]/u.test(text))return false;
      end=b;return true;
    });
  }
  function decode(raw){
    const result={comments:{}};
    if(!raw||typeof raw!=='string'||raw.length>120000)return result;
    try{
      const parsed=JSON.parse(raw);
      for(const key of sourceKeys){
        const comments=parsed?.comments?.[key];
        if(validComments(comments))result.comments[key]=comments;
        const runs=parsed?.[key];
        let end=0;
        if(Array.isArray(runs)&&runs.every(r=>{
          if(!Array.isArray(r)||r.length!==3||!r.every(Number.isInteger))return false;
          if(r[0]<end||r[0]>=r[1]||r[1]>300000||r[2]<1||r[2]>511||((r[2]>>3)&7)>4)return false;
          end=r[1];return true;
        }))result[key]=runs;
      }
    }catch{}
    return result;
  }
  function serialize(groups,comments=groups.comments||{}){
    const populated=values=>Object.fromEntries(sourceKeys.filter(k=>values[k]?.length).map(k=>[k,values[k]]));
    const value=populated(groups),notes=populated(comments);
    if(Object.keys(notes).length){
      if(!Object.values(notes).every(n=>validComments(n)))throw Error('请检查批注选区和内容，每条批注最多 2000 字。');
      value.comments=notes;
    }
    const encoded=Object.keys(value).length?JSON.stringify(value):'';
    if(encoded.length>120000)throw Error('本篇格式和批注过多，请精简后再保存。');
    return encoded;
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
        const comments=(marks.comments[source]||[]).filter(r=>r[1]<=body.length);
        entries.push({id,name,role,tab,source,body,runs,comments});
      }
    }
    return entries;
  };
  // Derive one atomic patch for the displayed source. Desktop autosave and
  // the phone's explicit save must enforce exactly the same source boundaries.
  window.deskLibraryChange=(row,people)=>{
    const {id,tab,source,body}=row;
    const draft=people.find(p=>p.id===id)?.drafts;
    if(!draft||body!==bodies(draft,tab)[source])throw Error('资料已变化，请刷新后再编辑。');
    const expectedFormats=draft['formats_'+tab]||'';
    const original=draft[tab];
    return (spans,edited=body,comments)=>{
      const next=edited.trim();
      if(!next)throw Error('请保留正文。需要清空整份资料时请到受访者页核对。');
      const groups=decode(expectedFormats);
      const offset=edited.length-edited.trimStart().length;
      groups[source]=spans.map(([a,b,m])=>[Math.max(0,a-offset),Math.min(next.length,b-offset),m])
        .filter(([a,b])=>a<b);
      const change=next===body?{formatOnly:true,body:original}:replaceSource(draft,tab,source,next);
      if(change.body.length>(tab==='interview'?300000:70000))throw Error('正文超过本栏字数上限，请缩短后再保存。');
      const notes=comments===undefined?rebaseComments(body,edited,groups.comments[source]):comments;
      groups.comments[source]=notes.map(([a,b,t])=>[Math.max(0,a-offset),Math.min(next.length,b-offset),t]);
      if(notes.length){
        const updated={...draft,[tab]:change.body};
        if(change.origins)updated['origins_'+tab]=change.origins;
        // A projected gap may hide another author's words in the full draft.
        mapComments(updated,tab,{[source]:groups.comments[source]},true);
      }
      return {op:'write',id,tab,...change,expectedFormats,formats:serialize(groups)};
    };
  };
  window.deskLibraryAnnotate=(row,people,label,save,{host,onClose}={})=>{
    if(!window.deskFormat)throw Error('标注工具未加载，请重新打开采访台。');
    const {source,body,name,runs}=row;
    const patch=window.deskLibraryChange(row,people);
    const prefix={mine:'我的资料',ai:'AI 资料',unknown:'来源待确认'}[source];
    return window.deskFormat.open({host,onClose,name,label:prefix+' · '+label,body,runs,
      onSave:async (spans,edited)=>save(patch(spans,edited))});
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

  // Callers without live selections (e.g. append/import) still need to keep
  // the old notes attached. Never guess when all of an anchor changed.
  function rebaseComments(before,after,notes=[]){
    if(!notes.length||before===after)return notes;
    const numbered=notes.map(([a,b],i)=>[a,b,i+1]),moved=[];
    for(const [a,b,n] of rebase(before,after,numbered)){
      if(moved[n-1])moved[n-1][1]=b;
      else moved[n-1]=[a,b,notes[n-1][2]];
    }
    if(notes.some((_,i)=>!moved[i]))throw Error('修改涉及已批注的原文，请在受访者页核对批注后再编辑。');
    return moved;
  }

  function editedOrigins(drafts,tab,body,fromAI=false){
    const original=drafts[tab]?lines(drafts[tab]):[],updated=lines(body||'');
    const oldTags=origins(drafts,tab,original.length);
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
    return tags.join('');
  }

  // Use one 16-bit mask per UTF-16 code unit during conversion. Each source has its
  // own coordinates, including synthetic gaps that have no editable counterpart.
  function masks(length,runs){
    const result=new Uint16Array(length);
    for(const [a,b,m] of runs||[])if(b<=length)result.fill(m,a,b);
    return result;
  }
  function spans(values){
    const result=[];
    for(let i=0;i<values.length;){
      const start=i,mask=values[i++];
      while(i<values.length&&values[i]===mask)i++;
      if(mask)result.push([start,i,mask]);
    }
    return result;
  }
  // Visit visible runs of a projected paragraph. Skip only indentation,
  // whitespace on blank lines and synthetic gaps, consistently for all marks.
  function coordinates(drafts,tab){
    const rows=lines(drafts[tab]||'');
    let offset=0;
    const starts=rows.map(row=>{const at=offset;offset+=row.length+1;return at});
    function visit(block,fn){
      let pos=block.at-block.text.length;
      for(let i=block.start;i<=block.end;i++){
        const first=rows[i].trim()?(i===block.start?block.leading.length:0):rows[i].length;
        const stop=starts[i]+rows[i].length+(i===block.end?-block.trailing.length:1);
        for(let at=starts[i]+first;at<stop;at++,pos++)fn(at,pos);
      }
    }
    return {length:offset-1,visit};
  }
  // Unlike formatting, a single comment cannot be split across sources.
  // Each contiguous block has a monotonic local -> draft offset mapping.
  function mapComments(drafts,tab,notes,fromGroups,strict=true){
    const result=fromGroups?[]:{};
    let remaining=fromGroups?sourceKeys.reduce((n,k)=>n+(notes[k]?.length||0),0):notes.length;
    if(!remaining)return result;
    const {visit}=coordinates(drafts,tab);
    const text=fromGroups?'':lines(drafts[tab]).join('\n');
    for(const [key,{body,blocks}] of Object.entries(project(drafts,tab))){
      const input=fromGroups?notes[key]:notes;
      if(!input?.length)continue;
      const whole=new Uint32Array(body.length);
      let i=0;
      for(const block of blocks){
        visit(block,(at,pos)=>{whole[pos]=at});
        let pos=block.at-block.text.length;
        const start=fromGroups?pos:whole[pos],end=fromGroups?block.at:whole[block.at-1]+1;
        while(i<input.length&&input[i][1]<=start)i++;
        for(;i<input.length&&input[i][0]<end;i++){
          let [a,b,t]=input[i];
          // Selecting all can include a leading indent or final LF hidden by
          // the projection. Clip only such whitespace, never another source.
          if(!fromGroups){
            if(a<start&&!text.slice(a,start).trim())a=start;
            if(b>end&&!text.slice(end,b).trim())b=end;
          }
          if(a<start||b>end||a>=b)continue;
          if(fromGroups)result.push([whole[a],whole[b-1]+1,t]);
          else{
            while(pos<block.at&&whole[pos]<a)pos++;
            const first=pos;
            while(pos<block.at&&whole[pos]<b)pos++;
            if(first===pos)continue;
            (result[key]??=[]).push([first,pos,t]);
          }
          remaining--;
        }
      }
    }
    if(remaining&&strict)throw Error('请在同一来源的连续正文内添加批注，不要跨过其他来源或空白分隔。');
    return fromGroups?result.sort((a,b)=>a[0]-b[0]):result;
  }
  function mapDraft(drafts,tab,edited,previous){
    const groups=decode(drafts['formats_'+tab]),{length,visit}=coordinates(drafts,tab);
    const whole=masks(length,edited),result={};
    for(const [key,{body,blocks}] of Object.entries(project(drafts,tab))){
      const local=masks(body.length,groups[key]);
      let changed=previous&&previous[key]!==body;
      for(const block of blocks){
        visit(block,(at,pos)=>{
          if(!edited)whole[at]=local[pos];
          else if(local[pos]!==whole[at]){local[pos]=whole[at];changed=true}
        });
        if(edited&&block.gap)local.fill(0,block.at,block.at+block.gap.length);
      }
      // Keep the exact existing runs (even across synthetic paragraph gaps)
      // when only a different source was edited.
      if(edited)result[key]=changed?spans(local):groups[key];
    }
    return edited?result:spans(whole);
  }
  window.deskDraftRuns=(drafts,tab)=>{
    if(!drafts?.[tab]||!drafts['formats_'+tab])return [];
    if(tabs.includes(tab))return mapDraft(drafts,tab);
    const length=drafts[tab].replace(/\r\n?/g,'\n').length;
    return (decode(drafts['formats_'+tab]).mine||[]).filter(r=>r[1]<=length);
  };
  window.deskDraftComments=(drafts,tab)=>{
    if(!drafts?.[tab]||!drafts['formats_'+tab])return [];
    const {comments}=decode(drafts['formats_'+tab]);
    if(tabs.includes(tab))return mapComments(drafts,tab,comments,true,false);
    const length=drafts[tab].replace(/\r\n?/g,'\n').length;
    return (comments.mine||[]).filter(r=>r[1]<=length);
  };
  window.deskDraftPatch=(drafts,tab,body,runs,comments)=>{
    const original=drafts[tab],expectedFormats=drafts['formats_'+tab]||'';
    body=body.replace(/\r\n?/g,'\n');
    const same=typeof original==='string'&&original.replace(/\r\n?/g,'\n')===body;
    const patch={body:same?original:body,expectedFormats};
    if(same)patch.formatOnly=true;
    if(comments===undefined)comments=rebaseComments((original||'').replace(/\r\n?/g,'\n'),body,window.deskDraftComments(drafts,tab));
    if(!validComments(comments,body.length))throw Error('请检查批注选区和内容，每条批注最多 2000 字。');
    if(!tabs.includes(tab)){
      patch.formats=serialize({mine:runs},{mine:comments});
      return patch;
    }
    patch.origins=same?origins(drafts,tab,lines(body).length):editedOrigins(drafts,tab,body);
    const next={...drafts,[tab]:body,['origins_'+tab]:patch.origins};
    const before=!same&&expectedFormats?bodies(drafts,tab):null;
    patch.formats=serialize(runs.length?mapDraft(next,tab,runs,before):{},mapComments(next,tab,comments,false));
    return patch;
  };

  window.deskLibraryWrite=(request,people)=>{
    if(request.formatOnly||request.op!=='write'||!tabs.includes(request.tab)||
       (request.origins!==undefined&&request.expectedFormats!==undefined))return request;
    const {fromAI,...payload}=request;
    const drafts=people.find(p=>p.id===request.id)?.drafts||{};
    const result={...payload,origins:editedOrigins(drafts,request.tab,request.body,fromAI)};
    const tab=request.tab,expectedFormats=drafts['formats_'+tab]||'';
    if(expectedFormats){
      const next={...drafts,[tab]:request.body,['origins_'+tab]:result.origins};
      const before=bodies(drafts,tab),after=bodies(next,tab),groups=decode(expectedFormats);
      for(const source of sourceKeys)groups[source]=rebase(before[source],after[source],groups[source]);
      const oldComments=mapComments(drafts,tab,groups.comments,true);
      if(oldComments.length){
        const moved=rebaseComments(lines(drafts[tab]).join('\n'),lines(request.body).join('\n'),oldComments);
        groups.comments=mapComments(next,tab,moved,false);
      }
      result.expectedFormats=expectedFormats;
      result.formats=serialize(groups);
    }
    return result;
  };
})();
