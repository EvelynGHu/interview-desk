// Local transcript labels. All offsets refer to the original UTF-16 text.
// Only the display uses context to promote unfamiliar names to speaker labels.
(()=>{
  'use strict';
  const key=s=>s.normalize('NFKC').replace(/\s+/g,'').toLowerCase();
  const qa=/^(提问|问|追问|发问|質問|q|question|答|回|回答|回应|作答|a|answer)(\d{0,3})$/;
  const ask=/^(?:提问|问|追问|发问|質問|q|question)$/;
  const hosts=/^(?:(?:记者|采访者|采访人|采访方|采访记者|提问者|提问人|访谈者|主持人|聞き手|インタビュアー|interviewer|host)\d{0,3}|我)$/;
  const guests=/^(?:受访者|受访人|被采访者|被访者|采访对象|回答者|回答人|答者|嘉宾|話し手|interviewee|guest)\d{0,3}$/;
  const numbered=/^(?:说话人|发言人|讲话人|说话者|发言者|speaker)[_-]?(\d{1,5}|[a-z甲乙丙丁一二三四五六七八九十])$/;
  const unknown=/^(?:(?:说话人|发言人|讲话人|speaker)?(?:未区分|未标注|未知|不明|unknown)|未知说话人|speaker|说话人)$/;
  const meta=/^(?:备注|笔记|要点|提纲|访纲|关键词|时间|地点|日期|时长|录音|场合|方式|来源|标题|标签|主题|姓名|职业|性别|年龄|身份|背景|内容|问题|问题描述|提问记录|回访|待核实|待核对|待补充|补充|小结|总结|说明|整理说明|整理稿|转写稿|校对稿|附录|注|注释|译注|记者注|编者注|整理者注|译者注|例如|比如|网址|链接|https?|ftp|date|time|note|notes|location|source|title|tags?)\d*$/;
  const language=/^(?:中|日|英|中文|日语|日文|英文|英语|原文|译文|翻译|中译|日译|英译|中文翻译|中文译文|日本語|zh|ja|jp|en)$/;
  const clock=/(?:\d{1,2}[:：])?\d{1,3}[:：][0-5]\d(?:[.,]\d{1,3})?/.source;
  const time='(?:[\\[【(（]\\s*('+clock+')\\s*[\\]】)）]|('+clock+')(?=\\s|[：:]|$))';
  const leading=new RegExp('^'+time);
  const trailing=new RegExp('^([^:：\\n]{1,32}?)(?:\\s+|(?=[\\[【(（]))'+time+'(?:\\s*[：:])?');
  const colon=/^([^:：\n]{1,32}?)[：:]/;
  const wrapped=/^[【\[]([^【】\[\]（）():：\n]{1,26})[】\]](?:\s*[：:])?/;
  const short=/^([QAＱＡ问答回](?:\s*\d{1,3})?)(?:[、.．](?!\d)|\s*[-—]\s+)/i;
  const nameLike=/^\p{L}[\p{L}\p{M} .·'’\-_0-9]{0,25}$/u;
  const prose=/(?:^第.+[章节目部分]|说|问道|告诉我|比如|举例|表示|这样|想到|觉得|回答道|解释|写道|补充道|总结道|原因|结果|如下)$/;
  const decorated=/^([^()]+)\(([^()]+)\)$/;
  const stop=Object.freeze({flow:'end'}),plain=Object.freeze({flow:'speech'}),note=Object.freeze({flow:'note'});
  function simpleRole(id){
    const pair=id.match(qa);
    if(pair)return ask.test(pair[1])?'q':'a';
    if(hosts.test(id))return 'q';
    if(guests.test(id))return 'a';
    return '';
  }
  function role(id){
    const parts=id.match(decorated);
    return parts?simpleRole(parts[1])||simpleRole(parts[2]):simpleRole(id);
  }
  function line(raw,person=''){
    const text=raw.trimStart();
    if(!text||/^[#•▎]|^【[^】]*(?:整理稿|转写稿|校对稿|整理依据)[^】]*】/.test(text))return stop;
    if(/^(?:〔(?!听不清)[^〕]*〕\s*$|[〔（(](?:(?:整理者|编者|译者|记者)注|注[：:]|原稿第))/.test(text))return note;
    const stamp=text.match(leading);
    const rest=stamp?text.slice(stamp[0].length).trimStart():text;
    const timed=!stamp&&rest.match(trailing);
    const mark=timed||rest.match(wrapped)||rest.match(short)||rest.match(colon);
    const time=stamp?.[1]||stamp?.[2]||timed?.[2]||timed?.[3]||'';
    const fallback=stamp?{flow:'end',time,end:raw.length-rest.length}:rest[0]==='【'?stop:plain;
    if(!mark&&rest.length>26)return fallback;
    const name=(mark?mark[1]:rest).trim().replace(/^\*\*|\*\*$/g,'').trim();
    const id=key(name);
    if(!id)return fallback;
    if(meta.test(id))return mark?stop:fallback;
    if(/^(?:笑|大笑|笑声|沉默|停顿|听不清|听不见|音乐|掌声)$/.test(id))return fallback;
    if(unknown.test(id))return {flow:'end',unknown:true,time,end:raw.length-rest.length+(mark?.[0].length||name.length)};
    if(language.test(id)&&mark)return {flow:'speech',translation:true};
    const number=id.match(numbered),who=role(id);
    // Without punctuation, accept a whole role line, never a fragment of prose.
    if(!mark&&!number&&!(who&&!/^(?:我|回)$/.test(id))&&!(stamp&&id===person))return fallback;
    if(!who&&!number&&id!==person){
      if(!nameLike.test(name)||prose.test(id)||/^\p{Script=Han}{7,}$/u.test(id))return fallback;
    }
    const suffix=mark&&rest.startsWith('**',mark[0].length)&&rest.startsWith('**')?2:0;
    const end=mark?raw.length-rest.length+mark[0].length+suffix:raw.length;
    const pair=id.match(qa);
    const parts=who&&id.match(decorated);
    // Q1/A1 and Q2/A2 index questions. Guest 1/2 and Speaker 1/2 identify people.
    let label=id;
    if(parts)label=simpleRole(parts[1])?parts[2]:parts[1];
    else if(pair)label=who;
    else if(number)label='speaker:'+number[1];
    return {name,key:label,role:who,time,stampEnd:stamp?raw.length-text.length+stamp[0].length:0,
      end,alone:!raw.slice(end).trim(),explicit:!!(who||number||time||id===person),flow:'end',
      asks:!who&&/[?？]/.test(raw.slice(end))};
  }

  // A repeated field on its own isn't enough. Look for alternating names,
  // a corresponding explicit Q or A, or the same name beside a timestamp.
  function scan(lines,person='',headings){
    const owner=key(person),known=new Set(),counts=new Map();
    const rows=lines.map((s,i)=>{
      const h=headings?.has(i)?stop:line(s,owner);
      if(h.key){
        counts.set(h.key,(counts.get(h.key)||0)+1);
        if(h.explicit)known.add(h.key);
      }
      return h;
    });
    let prior,previous;
    for(let i=0;i<rows.length;i++){
      const h=rows[i];
      if(!h.key){
        if(h.flow==='end'&&lines[i].trim())prior=previous=null;
        continue;
      }
      if(prior&&prior.key!==h.key){
        const repeat=counts.get(h.key)>1,prevRepeat=counts.get(prior.key)>1;
        const alternating=repeat&&prevRepeat||previous?.key===h.key;
        const alongside=repeat&&prior.explicit||prevRepeat&&h.explicit;
        const exchange=prior.role==='q'&&!h.role||h.role==='a'&&!prior.role||
          prior.asks&&!h.asks&&!h.alone&&h.role!=='q';
        if(alternating||alongside||exchange){
          known.add(prior.key);known.add(h.key);
        }
      }
      previous=prior;prior=h;
    }
    return rows.map(h=>h.key&&!known.has(h.key)?stop:h);
  }
  window.deskSpeakers=Object.freeze({key,line,scan,role});
})();
