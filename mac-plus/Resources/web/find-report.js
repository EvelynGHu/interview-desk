// Summaries use literal, attributable public evidence. The topic card stays on the Mac.
(() => {
 'use strict';
 const clean=s=>s.normalize('NFKC').toLowerCase().replace(/\s+/g,'');
 const omit=/^(?:我|本人|用户|玩家|朋友|的人|产品|这个|一个|使用|一些|有人|可以|正在|没有|怎么|为什么|哪些|什么|是否|可能|以及|或者|自己|他们|我们|文章|现在|就是|采访|报道|问题|选题|关于|需要|如何|本人主页|公开|测试|主要|都是|真的|觉得|还是|已经|之前|开始|之后|时候|分享|进行|了解|选择|经历|想要|相关|想找|作者|这种|大家)$/;
 const segment=typeof Intl.Segmenter==='function'?new Intl.Segmenter('zh',{granularity:'word'}):null;
 function words(text){
   const parts=text.replace(/https?:\/\/\S+/ig,' ').split(/[^a-zA-Z0-9\u3400-\u9fff.]+/u).filter(Boolean);
   const result=new Set();
   for(const p of parts){
     if(p.length<=16)result.add(p);
     for(const m of p.matchAll(/续费|付费|充值|会员|订阅|氪金|用户体验|记忆|陪伴|月卡|年卡|开发者|创作者|受访者/g))result.add(m[0]);
     if(segment)for(const item of segment.segment(p))if(item.isWordLike)result.add(item.segment);
   }
   return [...result].filter(w=>w.length>1&&w.length<=16&&!omit.test(w)&&!/^\.|\d{5}|^[\d.]+$/.test(w)).sort((a,b)=>b.length-a.length);
 }
 function hits(candidates,evidence){
   const found=[];
   for(const word of candidates){
     const w=clean(word);
     if(evidence.includes(w)&&!found.some(x=>clean(x).includes(w)))found.push(word);
     if(found.length===3)break;
   }
   return found;
 }
 const purchase=/付费|付过费|付了费|花钱|花了|充值|充钱|充了|氪金|氪了|会员|订阅|续费|月卡|年卡|买过|消费|花过|[0-9.]+\s*(?:元|块)/i;
 const negative=/白嫖|零氪|0氪|一直免费|只用免费|免费版|免费用|免费使用|不想.{0,5}(?:付费|充值|花钱)|(?:没|从不|未|无须|无需|不)(?:有|再)?(?:花钱|付费|充值|氪金|开会员)/;
 const outreach={
   entry:'可尝试站内直联。公开页有私信入口，能否送达仍待确认。',
   restricted:'公开页显示私信受限，暂不能确认可直联。',
   declined:'作者公开表示不接受相关联系，请勿打扰。',
   none:'核对主页时未见私信入口，无法确认可直联。'
 };
 const quote=xs=>xs.map(w=>'「'+w+'」').join('、');
 function reports(project){
   const topicWords=words([project.title||'',(project.card||'').slice(0,2400)].join(' '));
   return function report(x){
     const terms=x.terms||[],keywords=words(terms.join(' ')),pay=terms.some(t=>purchase.test(t))||purchase.test(project.title||'');
     const titles=x.titles||[];
     const ranked=titles.map((title,i)=>{
       const text=clean(title),match=hits(keywords,text),topic=hits(topicWords,text).filter(w=>!match.some(q=>clean(q).includes(clean(w))));
       const counter=pay&&(negative.test(title)||(/免费/.test(title)&&!purchase.test(title)));
       const financial=pay&&purchase.test(title)&&!counter;
       return {title,i,match,topic,counter,financial,score:match.length*3+topic.length+(financial||counter?4:0)};
     }).sort((a,b)=>b.score-a.score);
     const best=ranked[0],lines=[];
     let label='待核实',ask='先核对这篇笔记讲的是作者自己的经历，还是转述他人。';
     if(best?.match.length)lines.push('标题提到'+quote(best.match)+'，与检索词相符。');
     if(best?.topic.length)lines.push('标题和选题卡都提到'+quote(best.topic.slice(0,2))+'。');
     if(best?.score)label='标题相关';
     if(!lines.length&&!best?.financial&&!best?.counter)lines.push(terms[0]&&terms[0]!=='本人主页'?'搜索「'+terms[0]+'」时出现，标题与选题的直接关联还不明确。':'仅有作者主页，尚无明确的选题线索。');
     if(best?.counter){
       label='可能的反例';lines.push('标题出现免费或不付费的表述，不能据此归为付费用户。');
       ask='可先核实是否一直免费使用，以及什么情况下才愿意付费。';
     }else if(best?.financial){
       label='付费线索';
       if(/不再续|没续|不续|停止续|取消订阅|退订|退款|弃坑/.test(best.title)){
         lines.push('标题提到停止付费，可以追问从购买到放弃的过程，尚不能确认是本人自费。');
         ask='先确认谁付了钱。最初为什么买，后来是哪件事让人决定停掉？';
       }else if(/记忆|忘记|忘了|失忆/.test(best.title)){
         lines.push('标题把消费和记忆体验放在一起，尚不能确认两者有因果关系。');
         ask='先核实是否本人购买，再问记忆功能有没有影响付费决定。';
       }else{
         const clue=best.title.match(/(?:[0-9.]+\s*(?:元|块)|会员|月卡|年卡|订阅|续费|氪金|充值|付费)/)?.[0];
         lines.push((clue?'「'+clue+'」是消费线索':'有消费相关表述')+'，尚不能确认是本人自费。');
         ask='核实为哪款产品付过钱、买了什么，以及后来有没有续费。';
       }
     }else if(pay){
       lines.push('暂未看到本人付费的明确证据。');
       ask='先确认是否本人付费，再问第一次购买的原因。';
     }else if(best?.score){
       ask='核实作者是否亲历过'+quote([...best.match,...best.topic].slice(0,1))+'相关的事情，以及具体时间。';
     }
     if(/招募|招聘|代理|官方|推广|代充|教程|测评|评测/.test(best?.title||'')){
       label='身份待核';ask='先分清是使用者、评测者还是推广方，不把介绍产品当成个人体验。';
     }
     if(!best)ask='先核对主页和原帖，确认作者本人是否有相关经历。';
     if(x.contact==='declined')ask='仅作公开材料参考，不发起约访。';
     return {label,match:lines.join(''),contact:outreach[x.contact]||(x.verified?'未收到私信入口信息。请在 Chrome 重新加载小红书扩展。':'能否私信待核实。可点「核对主页」查看。'),ask,
       evidence:ranked.map(({title,i})=>({title,url:x.links[i]}))};
   };
 }
 window.deskReports=reports;
})();
