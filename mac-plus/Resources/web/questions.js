// Offline comparison. Similar wording is evidence to inspect, never proof of an answer.
(()=>{
'use strict';
const lineStart=/^\s*(?:(?:[■•*#>-]+|[（(]?[0-9一二三四五六七八九十]+[)）.、．:：]|Q\d*[:：])\s*)+/i;
const clean=s=>String(s||'').replace(lineStart,'').replace(/\*\*/g,'').trim();
const norm=s=>clean(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const unique=a=>[...new Map(a.map(x=>[norm(x),x])).values()].filter(t=>norm(t));
function questions(text){
  const lines=String(text||'').split(/\r?\n/).map(clean).filter(x=>x&&!/^(?:https?:|【|.{1,20}[：:]$)/.test(x));
  return unique(lines.flatMap(x=>(x.match(/[^？?]+[？?]?/gu)||[])).map(clean).filter(x=>x.length>=2)).slice(0,120);
}
const dimensions=[
 ['经过',/那天|当时|那一刻|那次|经历|第一次|上一次|最近一次|最后一次|当晚|场景|还记得|从头|具体.*[事例]|能举|举个/,'从最近一次具体经历问起，让当事人还原过程。','能从最近一次说起吗？当时具体发生了什么？'],
 ['时间线',/哪[时天年月]|什么时候|多久|后来|之前|之后|哪一次|几点|前后|那一周|当天|多长时间/,'问清时间、顺序和变化发生的节点。','这件事发生在什么时候？前后还有什么变化？'],
 ['钱的去向',/支付|加班费|付[给款费]|花了|花费|扣[费钱款]|充[值钱]|订阅|会员费|收入|利润|账单|开销|成本|价钱|定价|每月|月费|多少钱/,'沿最近一笔钱追问谁付给谁，买到什么。','能讲讲最近一笔实际付款吗？钱付给了谁，换来了什么？'],
 ['数字口径',/多少|具体数字|比例|几[个位次成倍万家]|区间|分母|统计|算的|怎么算|样本|口径|占比|平均|总量/,'追问数字的时间范围、口径和分母。','这个数对应哪段时间？具体是怎么算出来的？'],
 ['例外',/有没有.*(?:没|不|例外|失败|相反)|例外|反例|不成立|失败|相反|没能|不一样的|反过来|如果不|放弃/,'找一个不符合前面说法的具体例子。','有没有哪一次结果跟你刚才说的不一样？'],
 ['核实',/原始|凭证|发票|截图|记录|账单|证据|佐证|核实|确认|合同|数据来源|怎么知道|怎么证明|留存/,'追问可供复核的原始记录或另一位在场人。','当时有没有留下能核对的记录，或者还有谁在场？'],
 ['选择',/决定|谁定|谁[来做]|选择|为什么|权衡|考虑过|放弃|犹豫|拍板|动机|原因/,'追到具体做决定的人、当时的备选和取舍。','最后是谁做的决定？当时还考虑过哪种办法？'],
 ['感受',/感受|心情|在意|害怕|难过|开心|舍不得|担心|反应|怎么想|感觉|意味着/,'从当事人的感受进入，保留对方自己的说法。','那一刻你最在意的是什么？'],
 ['对照',/相比|区别|对比|相较|差别|变化|改了|不同|原来|以前|从.{1,50}到|对照/,'把同一件事放在改变前后对照。','如果拿以前的一次作对照，具体差在哪里？']
];
function tokens(s){
  const str=norm(s.slice(0,640)).replace(/能不能|可不可以|请问|能否|你们|您的|一下|这个|那个|有没有|什么|怎么|为什么|如何|觉得|可以|具体|能说说|当时/g,'');
  const keys=new Set();
  for(let i=1;i<str.length;i++)keys.add(str.slice(i-1,i+1));
  return {keys,s:norm(s),tags:dimensions.map(d=>d[1].test(s))};
}
function similarity(a,b){
  if(!a.s||!b.s)return 0;
  if(a.s===b.s)return 1;
  if(a.s.length>3&&b.s.includes(a.s))return .98;
  let n=0;
  const small=a.keys.size<b.keys.size?a:b,large=small===a?b:a;
  for(const t of small.keys)if(large.keys.has(t))n++;
  const shared=a.tags.filter((v,i)=>v&&b.tags[i]).length;
  const overlap=n/Math.max(1,a.keys.size);
  return n?Math.min(.97,overlap*.55+.45*2*n/(a.keys.size+b.keys.size)+Math.min(.14,.07*shared)):0;
}
function compare(first,second){
  const a=questions(first),b=questions(second),before=a.map(tokens),after=b.map(tokens);
  const pairs=[];
  before.forEach((v,i)=>after.forEach((w,j)=>{
    const score=Math.max(similarity(v,w),similarity(w,v));
    if(score>=.4)pairs.push({i,j,score});
  }));
  const seen=new Set(),keep=new Map();
  for(const {i,j} of pairs.sort((x,y)=>y.score-x.score))if(!seen.has(i)&&!keep.has(j)){seen.add(i);keep.set(j,i)}
  const result=b.map((q,j)=>{
    const old=a[keep.get(j)]||'';
    return {q,old,kind:!old?'补问':norm(old)===norm(q)?'保留':'改写'};
  });
  a.forEach((q,i)=>{if(!seen.has(i))result.push({q,old:q,kind:'未采用'})});
  return result;
}
// Transcript roles are assigned from explicit headers only. A new timestamp
// with no speaker is common in Whisper, and must not inherit a preceding role.
const {line:parseLabel,key,role:labelRole}=window.deskSpeakers;
function heading(line){
  const h=parseLabel(line);
  const rest=line.slice(h.end||0).trimStart();
  return {name:h.name||'',time:h.time||'',tagged:!!(h.key||h.time||h.unknown),
    skip:h.translation||h.flow==='note'||h.flow==='end'&&!h.key&&!h.time&&!h.unknown,
    len:line.length-rest.length,rest};
}
const hasAsk=s=>/[?？]/.test(s)||(!/^(?:(?:我|我们|他|她|他们|大家)?(?:也|都|其实)?(?:不知道|不清楚|没什么|没想到|不确定|还没|不记得)|我(?:当时|刚才)?问)/.test(s)&&
  /能否|怎么|如何|什么|为什么|有没有|是否|能不能|多少|哪[里天个一次些]|谁[来做说是的]|能讲|能说|能回忆|能举|请(?:你|您)?(?:讲|说|举|描述|回忆|介绍)|吗[。！!]?$/u.test(s));
const endsInQuestion=s=>/(?:[?？]|(?:吗|可不可以|行不行)[。！!]?)\s*[”」』"]?$/.test(s);
function segments(raw,speaker){
  const turns=[],names=new Map(),selected=new Set((Array.isArray(speaker)?speaker:[speaker]).filter(Boolean).map(key));
  let pending=null,skip=false,section=0;
  for(const match of raw.matchAll(/[^\n\r]+/g)){
    const line=match[0];
    if(/^\s*【[^】]*(?:·|整理稿|转写稿|校对稿|整理依据)[^】]*】/.test(line)){
      skip=/整理稿/.test(line);pending=null;section++;continue;
    }
    if(/^\s*采访要点（AI 转述）\s*$/.test(line))skip=true;
    if(skip)continue;
    const head=heading(line);
    if(head.skip){
      pending=null;section++;continue;
    }
    // Only an explicit, standalone header may label the following line.
    // No other continuation can safely be attributed to the prior speaker.
    if(pending&&/^(?:\r\n|\r|\n)$/.test(raw.slice(pending.end,match.index))){
      if(!head.tagged){
        head.name=pending.name;head.time=pending.time;
      }else if(!pending.name&&head.name&&!head.time)head.time=pending.time;
    }
    pending=null;
    const {name,time,rest,len}=head;
    if(!rest.trim()){
      if(name||time)pending={name,time,end:match.index+line.length};
      continue;
    }
    const k=key(name);
    if(name){
      if(!names.has(k))names.set(k,{name,count:0});
      names.get(k).count++;
    }
    // If the reporter chooses a numbered voice, a different known reporter
    // still cannot supply an interviewee's answer.
    const reporter=labelRole(k)==='q';
    const role=!name?'n':(selected.size?selected.has(k):reporter)?'q':reporter?'other':'a';
    // Split consecutive questions even when the ASR puts them in one turn.
    // Keep answer context together, bounded for the local matching pass.
    const pieces=role==='q'||role==='n'
      ? /[^。！？!?]{1,400}[。！？!?]*[”」』"]?/gu
      : /.{1,185}(?:[。！？!?]|$)|.{1,185}/gu;
    for(const part of rest.matchAll(pieces)){
      const body=part[0].trim();
      if(!body)continue;
      const start=match.index+len+part.index+part[0].indexOf(body);
      turns.push({role,section,name,time,body,start,end:start+body.length,t:tokens(body)});
    }
  }
  return {turns,names:[...names.values()].sort((a,b)=>b.count-a.count).slice(0,35).map(x=>x.name)};
}
const answerTurn=(t,question)=>t?.role==='a'&&t.section===question.section&&!endsInQuestion(t.body);
function analyse(raw,outline,topics=[],speaker=''){
  const {turns,names}=segments(raw,speaker),qs=questions(outline);
  const items=qs.map(q=>({q,from:'访纲'}));
  const seen=new Set(qs.map(norm));
  for(const q of unique(topics))if(!seen.has(norm(q)))items.push({q,from:'选题'});
  const indexed=turns.map((t,i)=>({...t,i}));
  const actual=indexed.filter(x=>x.role==='q'&&hasAsk(x.body));
  const asked=actual.map(t=>t.body).join('\n');
  // Without an outline there is no baseline to infer an extra question.
  const extras=qs.length?compare(outline,asked).filter(x=>x.kind==='补问').map(x=>x.q):[];
  const extraKeys=new Set(extras.map(norm));
  const makeQuestion=(t,extra)=>{
    const prev=indexed[t.i-1];
    const before=t.role==='q'&&answerTurn(prev,t)?prev.body:'';
    return {q:t.body,before,name:t.name,start:t.start,end:t.end,time:t.time,extra};
  };
  const interview=actual.map(t=>makeQuestion(t,extraKeys.has(norm(t.body))));
  const candidates=indexed.filter(t=>t.role==='n'&&hasAsk(t.body)).map(t=>makeQuestion(t,false));
  const rows=items.map(row=>{
    const tok=tokens(row.q);let score=0,hit=null;
    for(const t of indexed){
      const value=similarity(tok,t.t);
      if(value>score){score=value;hit=t}
      if(score===1)break;
    }
    let label='未找到对应段落',answer=null;
    if(score>=.3&&hit){
      if(hit.role==='q'){
        const next=indexed[hit.i+1];
        if(answerTurn(next,hit))answer=next;
        label=!answer||norm(answer.body).length<8||/不清楚|记不清|不知道|说不好|不方便|没统计|回头再/.test(answer.body)?'问过，回答待核':'问答可核对';
      }else label='有相关表述';
    }else hit=null;
    return {...row,hit,answer,label};
  });
  return {rows,extras,names,asked,actual:actual.length,interview,candidates};
}
// Closed vocabulary. Examples remain in this transcript and never become
// a rule string. Match neighbouring explicit turns, not inferred dialogue.
const styles=[
  ['sceneOpen','从经历开场','开场先请对方还原亲历的一幕，再谈看法。'],
  ['echo','接住对方原话','抓住受访者刚说的一个关键词，请对方解释它指的是什么。'],
  ['clarify','追问含糊说法','听到笼统判断时，追问最近一个具体例子。'],
  ['probeNumber','追问数字口径','对方提到数量时，问清怎么算的、覆盖哪些人和哪段时间。'],
  ['contrast','追问转折','对方说到变化时，追问转折发生在哪一刻，前后差在哪里。'],
  ['verify','追问核实线索','沿着刚才的回答，问有没有可核对的记录或在场人。'],
  ['shortFollow','短句追问','对方回答后，用一句短问接着往下问，一次只追一个细节。']
];
function patterns(interview){
  const hits=new Map(styles.map(([k])=>[k,[]]));
  interview.forEach(({q,before=''},i)=>{
    const add=k=>hits.get(k).push(i);
    if(!i&&/第一次|最初|最近一次|上一次|那[天晚次]|当[时晚]|那一刻|经历|一幕|还记得|从头|讲讲.{0,12}过程/.test(q))add('sceneOpen');
    if(!before)return;
    const quoted=[...q.matchAll(/[“「『"]([^”」』"]{2,30})[”」』"]/gu)];
    if(quoted.some(m=>before.includes(m[1]))||/(?:刚才|刚刚|前面|方才).{0,4}(?:说|讲|提到|提过|用了)|(?:你|您)(?:刚说|刚提到|说的|提到的|用了|所说的)/.test(q))add('echo');
    if(/很多|不少|好些|大[家多]|大概|一些|有人|经常|常常|有时|一般|通常|总是|几乎|好像|不太|都[是说有会]|很[多少好难大]/.test(before)&&
        /具体|哪个|哪一|哪次|比如|举.{0,3}例|最近|一次|指[的什]|比方|多少|几[位个次人]/.test(q))add('clarify');
    if(/\d|[一二三四五六七八九十百千万两几多]+[余多来万亿千百十]?[户个次位块人元倍名家种成天所份]|[几百千万]分之|很多|不少|大多数|一半|比例|占比|统计|数量/.test(before)&&
        /多少|几[位个次人户家]|口径|怎么[算统来得]|统计|分母|分子|样本|范围|从哪|哪段|哪些|算[进上在]|包括|每[天地年月周]|数据来源/.test(q))add('probeNumber');
    if(/原[来先]|以前|曾经|但是|后来|直到|现在|开始|变化|改变|不再|转折|放弃|变得|不一样|不同|改成/.test(before)&&
        /什么时候|哪[个天一]|转折|变化|改变|前后|后来|之前|以后|相比|差别|不一样|不同|怎么[会变]|为什么|从.{1,24}到/.test(q))add('contrast');
    if(/凭证|截图|原件|原始|证据|记录|账单|发票|核[对实]|谁.{0,6}在场|在场.{0,6}谁|谁.{0,6}(?:证实|看到|见过|知道)|怎么(?:确认|证明|知道)|留[下存]|查[到看]/.test(q))add('verify');
    const length=norm(q).length;
    if(length&&length<=12)add('shortFollow');
  });
  return [...hits].filter(([,v])=>v.length).map(([key,indexes])=>({key,indexes}));
}
// Only the names of general interviewing techniques can cross into another prompt.
function habits(ai,real,extra=[]){
  const changed=ai?compare(ai,real).filter(r=>r.kind==='补问'||r.kind==='改写'):[];
  const focus=dimensions.filter(([,re])=>changed.some(r=>re.test(r.q)&&!re.test(r.old))||extra.some(s=>re.test(s))).map(([name])=>name);
  const first=questions(ai),last=questions(real);
  const median=qs=>qs.map(x=>norm(x).length).sort((a,b)=>a-b)[Math.floor(qs.length/2)];
  if(first.length>=3&&last.length>=3&&median(last)<.7*median(first))focus.push('短问');
  return focus;
}
dimensions.push(['短问',/(?!)/,'用短句，只问一件事。','能举一个例子吗？']);
window.deskQuestions=Object.freeze({analyse,compare,questions,habits,dimensions,patterns,styles});
})();
