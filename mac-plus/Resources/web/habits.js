// Shared suggestions consist exclusively of keys in this local vocabulary.
// The original questions, speaker labels, contexts and custom notes stay in their topic.
(()=>{
'use strict';
const Q=window.deskQuestions;
const menu=[...Q.dimensions.map(([key,,text])=>({key,label:key,text})),
  ...Q.styles.map(([key,label,text])=>({key,label,text}))];
const byKey=new Map(menu.map(x=>[x.key,x]));
const sources={added:'访纲补问',edited:'改写',spoken:'现场提问',extra:'其中临场补问'};
const cleanCount=n=>Number.isSafeInteger(n)&&n>0?n:0;
// Derive conditional habits from adjacent turns. Only a pair of known
// identifiers may be saved, never the phrase that matched a trigger.
const triggers=[
  ['secondhand','对方转述别人的说法',/据说|听说|听别人|听人说|告诉我|转述|有人说|朋友说/],
  ['cost','对方提到付费或支出',/账单|付了|花了|付费|费用|工资|成本|充值|付款|块钱|开销/],
  ['emotion','对方说起感受',/难过|后悔|心疼|开心|害怕|伤心|心情|舍不得|生气|担心|高兴/],
  ['choice','对方提到一次决定',/决定|放弃|选择|犹豫|只好|不得不/],
  ['amount','对方给出一个数字',/(?:\d|[一二三四五六七八九十百千万几两])(?:[多余来]?[人次个家位元户块成条名件万倍份种]|%|％)|百分之|一半|占比/],
  ['vague','对方说得笼统',/很多|大家|不少|有些|总是|一般|经常|通常|大多数|几乎|常常|好像/],
  ['turn','对方说起变化',/以前|改成|变化|改变|不再|变得|不一样|原来|后来|转折/]
];
const targets=new Map([['核实','追问有什么记录、谁能证实'],['例外','请对方举一个例外'],['数字口径','追问具体有多少、怎么算的'],
  ['钱的去向','追问谁付了钱、钱去了哪里'],['选择','追问谁做了决定、还有哪些选择'],['对照','追问前后有什么不同'],
  ['经过','请对方还原一次亲历的场景'],['时间线','追问时间和先后顺序'],['感受','追问当时的感受']]);
function relation(trigger,target){
  const from=triggers.find(t=>t[0]===trigger);
  if(!from||!targets.has(target))return null;
  return {key:trigger+'-'+target,trigger,target,text:from[1]+'时，'+targets.get(target)+'。'};
}
function sequence(turns){
  const found=new Map();
  for(const row of turns){
    if(!row.before)continue;
    const trigger=triggers.find(t=>t[2].test(row.before))?.[0];
    const target=[...targets.keys()].find(key=>Q.dimensions.find(d=>d[0]===key)[1].test(row.q));
    const item=relation(trigger,target);
    if(!item)continue;
    if(!found.has(item.key))found.set(item.key,{...item,row,count:0});
    found.get(item.key).count++;
  }
  return [...found.values()].sort((a,b)=>b.count-a.count);
}
function profile(raw){
  const list=[];
  for(const item of menu){
    const stats=raw?.counts?.[item.key];
    if(!cleanCount(stats?.people))continue;
    const row={...item,people:cleanCount(stats.people),projects:cleanCount(stats.projects)};
    for(const k of Object.keys(sources))row[k]=cleanCount(stats[k]);
    list.push(row);
  }
  list.sort((a,b)=>b.projects-a.projects||b.people-a.people||b.extra-a.extra||b.spoken-a.spoken);
  const links=[];
  for(const link of raw?.links||[]){
    const pair=relation(link.trigger,link.target);
    if(pair&&cleanCount(link.people)>=2)links.push({...pair,people:link.people,projects:cleanCount(link.projects)});
  }
  links.sort((a,b)=>b.projects-a.projects||b.people-a.people);
  return {list,links,projects:cleanCount(raw?.projects),people:cleanCount(raw?.people)};
}
function local(book){
  const rows=Object.values(book.people||{}),selected=[];
  for(const item of menu){
    const count=rows.filter(x=>x.focus?.includes(item.key)).length;
    if(count)selected.push({...item,count});
  }
  return selected.sort((a,b)=>b.count-a.count);
}
function suggestions(book,shared){
  const here=local(book).map(x=>shared.list.find(y=>y.key===x.key&&y.projects>1)||x),keys=new Set(here.map(x=>x.key));
  const other=shared.list.filter(x=>!keys.has(x.key)).slice(0,6);
  return [...here,...other];
}
function prompt(items,rules,links){
  if(!items.length&&!rules.length)return [];
  const repeated=links.slice(0,3).map(x=>'· 多次观察到的追问习惯　'+x.text);
  const text=items.map(x=>{
    const tag=!x.projects?'本选题':x.projects>1?'多个选题都用过':'单个选题，供参考';
    return '· '+tag+(x.extra?'，现场补问过':'')+'　'+x.text;
  });
  return [['记者确认的提问习惯。只在本次材料支持时选一两条，优先照顾反复出现的习惯。不要引入其他选题的事实，不要把这些提示当作受访者的经历。',...repeated,...text,...rules.map(x=>'· 本选题备忘　'+x)].join('\n')].filter(Boolean);
}
function summary(shared){
  if(!shared)return '<div class="gp-profile hint">暂时无法统计跨选题问法。仍可核对本次材料。</div>';
  const title=shared.list.length?'跨选题问法 · '+shared.projects+' 个选题，'+shared.people+' 份人物对照':'跨选题问法';
  const top=shared.list.slice(0,3).map(x=>x.label).join('、');
  return '<details class="gp-profile"><summary>'+title+(top?'<small>'+esc(top)+'</small>':'')+'</summary>'+
    '<p class="hint">只汇总保存时允许跨选题使用的问法。同一受访者在同一选题中只计一份，多段录音不会把次数叠高。不同来源可以重叠。</p>'+
    (shared.links.length?'<h3>反复出现的追问习惯</h3>'+shared.links.map(x=>'<div class="gp-row">'+esc(x.text)+' <small>'+x.projects+' 个选题 · '+x.people+' 份对照</small></div>').join('')+'<h3>常用问法</h3>':'')+
    (shared.list.length?shared.list.map(x=>{
      const info=Object.keys(sources).filter(k=>x[k]).map(k=>sources[k]+' '+x[k]).join(' · ');
      return '<div class="gp-row"><strong>'+esc(x.label)+'</strong>　'+x.projects+' 个选题 · '+x.people+' 份对照'+
        '<p>'+esc(x.text)+'</p>'+(info?'<small>'+info+'</small>':'')+'</div>';
    }).join(''):'<p class="hint">还没有跨选题记录。下面勾选的通用问法保存后会出现在这里。旧版对照可以重新确认。</p>')+'</details>';
}
// Keep examples in memory only. Unselected questions cannot contribute evidence.
function infer(base,real,delta,turns){
  const sets={added:new Set(),edited:new Set(),spoken:new Set(),extra:new Set()},examples=new Map();
  function mark(key,source,row){
    if(!byKey.has(key))return;
    sets[source].add(key);
    if(source==='spoken'&&row.extra)sets.extra.add(key);
    if(!examples.has(key))examples.set(key,[]);
    const rows=examples.get(key);
    if(rows.length<3)rows.push({source,row});
  }
  for(const row of delta){
    if(row.kind!=='改写'&&row.kind!=='补问')continue;
    for(const [key,re] of Q.dimensions)if(re.test(row.q)&&!re.test(row.old))mark(key,row.kind==='改写'?'edited':'added',row);
  }
  if(base&&real&&Q.habits(base,real).includes('短问'))sets.edited.add('短问');
  for(const row of turns)for(const [key,re] of Q.dimensions)if(re.test(row.q))mark(key,'spoken',row);
  for(const {key,indexes} of Q.patterns(turns))for(const i of indexes)if(turns[i])mark(key,'spoken',turns[i]);
  const signals=Object.fromEntries(Object.entries(sets).map(([k,v])=>[k,[...v]]));
  const keys=new Set(Object.values(signals).flat());
  return {keys,signals,examples,links:sequence(turns)};
}
function evidence(inferred){
  if(!inferred.examples.size)return '';
  return '<details class="gp-evidence"><summary>为什么建议这些问法</summary>'+
    [...inferred.examples].map(([key,items])=>{
      const examples=items.map(({source,row})=>{
        const context=row.old||row.before;
        return '<div class="gp-example">'+(context?'<p>'+ (row.old?'原问　':'上文　')+esc(context)+'</p>':'')+
          '<small>'+sources[row.extra?'extra':source]+(row.time?' · '+esc(row.time):'')+'</small> '+esc(row.q)+'</div>';
      }).join('');
      return '<div class="gp-row"><strong>'+esc(byKey.get(key).label)+'</strong>'+examples+'</div>';
    }).join('')+'</details>';
}
// Track only approved technique ids per source. A correction to one recording
// replaces that contribution without losing the other interviews for this person.
function contribution(previous,recordKey,inferred,focus,updateClip,excluded){
  const allowed=pair=>Array.isArray(pair)&&pair.length===2&&focus.includes(pair[1])&&relation(...pair)&&!excluded.includes(pair.join('-'));
  const keep=x=>focus.includes(x)&&byKey.has(x);
  const clips=Object.create(null);
  for(const [key,old] of Object.entries(previous.clips||{})){
    if(!/^(?:text|job-[a-zA-Z0-9_-]{1,100})$/.test(key))continue;
    const spoken=old.spoken.filter(keep),extra=old.extra.filter(keep);
    if(spoken.length)clips[key]={spoken,extra,links:(old.links||[]).filter(allowed)};
  }
  const source=inferred.signals;
  if(updateClip){
    const spoken=source.spoken.filter(keep);
    const links=inferred.links.map(x=>[x.trigger,x.target]).filter(allowed);
    if(spoken.length)clips[recordKey]={spoken,extra:source.extra.filter(keep),links};
    else delete clips[recordKey];
  }
  const combine=k=>[...new Set(Object.values(clips).flatMap(c=>c[k]))];
  const links=[...new Map(Object.values(clips).flatMap(c=>c.links).map(pair=>[pair.join('-'),pair])).values()];
  return {clips,links,excluded,signals:{added:source.added.filter(keep),edited:source.edited.filter(keep),spoken:combine('spoken'),extra:combine('extra')}};
}
window.deskHabits=Object.freeze({menu,profile,local,suggestions,prompt,summary,infer,evidence,contribution});
})();
