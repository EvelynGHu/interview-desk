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

  window.deskLibraryEntries=people=>{
    const entries=[];
    for(const tab of tabs)for(const {id,name,role,drafts} of people){
      const value=drafts?.[tab];
      if(typeof value!=='string'||!value.trim())continue;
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
      for(const [tag,group] of parts){
        entries.push({id,name,role,tab,source:sources[tag],body:group.join('\n').trim()});
      }
    }
    return entries;
  };

  window.deskLibraryWrite=(request,people)=>{
    if(request.op!=='write'||!tabs.includes(request.tab))return request;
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
    return {...payload,origins:tags.join('')};
  };
})();
