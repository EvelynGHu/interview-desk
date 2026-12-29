// 特效 of 深度: which picture is where, and when. The pictures themselves are in the scene
// modules loaded by index.html. One of them can be chosen by name. Otherwise chance decides:
// with 自动 a pane that nobody has touched for a while gets one, like a screen saver, and
// with 随机 they come and go by themselves, now in one pane, now over the whole desk.
(()=>{
  'use strict';
  const modes={auto:'自动',random:'随机',off:'关闭特效'};
  const names={
    season:'跟着季节',spring:'垂柳',summer:'海浪',autumn:'落叶',winter:'积雪',rain:'雨打玻璃',
    beach:'海滩',pond:'金鱼池',ocean:'水下世界',garden:'枯山水',forest:'林间日影',vine:'长出植物',
    light:'窗影',laundry:'晾衣绳',train:'夜行列车',seat:'火车窗外',windows:'对面那栋楼',stars:'星空',night:'萤火虫',
    talk:'对话',circus:'线条马戏',cat:'窗前的猫',doze:'睡着的猫',spider:'小蜘蛛',plane:'纸飞机',ants:'偷字的蚂蚁',claw:'夹字机'
  };
  const hints={
    season:'随月份换景，夏夜还会有萤火虫。',winter:'用鼠标扫扫栏底的积雪。',autumn:'把落叶扫到页边，看看风往哪儿吹。',
    spring:'把鼠标从柳条间穿过去。',summer:'在浪尖上划一下，溅起一点水花。',beach:'潮水漫上沙滩，留意偶尔经过的海鸥。',
    pond:'轻轻靠近池面，快划会惊动金鱼。',garden:'留一方安静的砂石庭院。',light:'看光影慢慢移过书页。',
    get stars(){return `月亮跟着日期走，今天是${window.deskMoon().name}。星座约半分钟连好。`},night:'轻移鼠标，让萤火虫跟着你。',cat:'摸摸它，别把它惹毛了。',
    doze:'安静一会儿，看看它在梦里追什么。',claw:'双击抓夹，让字回到原位。原稿始终不变。',
    rain:'鼠标能擦开雾气。等一会儿，有人会在玻璃上画画。',train:'一路上会换风景、停站、变天，月亮是今天的月相。鼠标靠近，车会慢下来。',seat:'整个桌面是一扇车窗。进站时指一指站台上的人，他会跟你挥手。',
    ocean:'鱼群会绕开鼠标。偶尔有一头鲸经过。',laundry:'衣服用的是这张色卡里的颜色。划过去，它们会荡起来。',
    forest:'有时会来一头鹿。慢慢靠近，别惊动它。',vine:'野花约三分钟长齐。蒲公英可以吹散。',
    windows:'鼠标停在窗边，屋里的人会跟你招手。最后一盏灯是写稿的人。',
    spider:'它在右上角结网。鼠标靠近，它就躲开。',plane:'选「每一栏」，纸飞机会飞到隔壁。',
    talk:'桌子两边的人隔着所有栏目聊天，话题从你写的字里找。碰一下那根线，就换个话题。',circus:'一根钢丝从桌子左边拉到右边，空中飞人在两副秋千之间飞。鼠标碰到谁，谁就多露一手。',
    ants:'全桌只有一队蚂蚁。靠近它们，标点就会归位。'
  };
  const sounds={rain:['rain','雨声'],train:['train','列车声'],seat:['train','列车声'],ocean:['sea','潮声'],beach:['sea','潮声'],summer:['sea','潮声']};
  const times={idle:'放着不动时',always:'一直都有'};
  const season=window.deskSeason,claw=window.deskClaw,{rnd,still}=season.kit;
  // Each of these is one picture behind all panes. Behind some of them it would have holes.
  const wide=new Set(['summer','beach','pond','garden','light','stars','claw','rain','train','seat','ocean','forest','plane','windows','vine','laundry','talk','circus']);
  // desk: what 深度 lends us. show: what chance has chosen, until when, and the panes for it
  // (null means all of them). next: when it may choose again. was: the pane that had the last
  // one to itself. away: until when the claw stays away after it was sent home. bag: what has
  // not had its turn yet.
  let desk=null,active=0,show=null,next=0,away=0,bag=[],last='',was=null;
  const byChance=effect=>Object.hasOwn(modes,effect);
  const idle=(p,now=Date.now())=>now-p.seen>desk.idle(),open=p=>!p.el.closest('.shut'),words=p=>p.page.textContent.trim().length;
  const chosen=()=>desk.panes().find(p=>desk.spot(p)===desk.look().where);
  const shuffle=list=>{for(let i=list.length-1;i>0;i--){const k=Math.floor(Math.random()*(i+1));[list[i],list[k]]=[list[k],list[i]]}return list};

  // One spider or one team of ants for the whole desk. It can only change panes between visits.
  const solitary=name=>name==='ants'||name==='spider';
  function visit(p,now){
    const eligible=desk.panes().filter(q=>open(q)&&p.meant(q)&&(!p.clears||idle(q,now))
      &&q.el.clientWidth>=60&&q.el.clientHeight>=107);
    let current=null;
    for(const pane of desk.panes()){
      if(!season.has(pane.el))continue;
      if(eligible.includes(pane))current=pane;
      else season.leave(pane.el,'change');
    }
    if(!eligible.length)return;
    if(current&&(eligible.length===1||!season.canMove(current.el)))return;
    const choices=eligible.filter(q=>q!==current);
    // Avoid a pane in active use. The spider prefers clear margins, while
    // the ant needs a page containing text for its punctuation trick.
    function score(q){
      const {el,scroll}=q;
      const hasText=!q.page.classList.contains('paper-empty')&&q.page.textContent.trim().length>0;
      const suitable=p.name==='ants'?hasText:scroll.scrollHeight<=scroll.clientHeight+1;
      return (now-(q.wrote||0)>20000?10:0)+(suitable?4:0)+(now-q.seen>20000?2:0)
        +Math.min(1,el.clientWidth*el.clientHeight/350000);
    }
    const target=choices.map(q=>({q,score:score(q)})).sort((a,b)=>b.score-a.score)[0]?.q;
    if(!target)return;
    if(current)season.drop(current.el);
    season.start(target.el,{name:p.name});
  }

  // What is wanted right now: the picture, the panes it is meant for, the box around all panes
  // if they share it, a pane that has it alone, and whether working in a pane sends it away.
  function plan(){
    const {effect,when}=desk.look();
    if(effect==='off')return null;
    if(byChance(effect)){
      if(!show)return null;
      const {name,els}=show;
      return {name,meant:p=>!els||els.has(p.el),whole:els?null:desk.stage(),room:els?.size===1?[...els][0]:null,clears:effect==='auto'};
    }
    const one=effect==='claw'?null:chosen();
    return {name:effect,meant:p=>!one||p===one,whole:one?null:desk.stage(),room:null,clears:when==='idle'};
  }
  // Put it where it is wanted and not there yet.
  function fill(now=Date.now()){
    const p=plan();
    if(!p)return;
    if(p.name==='claw'){machine(p,now);return}
    if(solitary(p.name)){visit(p,now);return}
    for(const pane of desk.panes())if(open(pane)&&p.meant(pane)&&(!p.clears||idle(pane,now))&&!season.has(pane.el,p.whole))
      season.start(pane.el,{name:p.name==='season'?'':p.name,whole:p.whole});
  }
  // The claw is one machine for all panes, unless chance gives it a single one. It keeps out
  // of those that are not free, and drops everything into the chosen one.
  const free=pane=>{const p=plan();return p?.name==='claw'&&p.meant(pane)&&(!p.clears||idle(pane))};
  const heap=()=>byChance(desk.look().effect)?null:chosen()?.el||null;
  function machine({room},now){
    const usable=desk.panes().filter(p=>open(p)&&free(p)),to=heap(),any=usable.some(p=>words(p)>12)&&(!to||usable.some(p=>p.el===to));
    if(claw.on()){if(!any)claw.leave();return}
    if(!any||now<away)return;
    claw.start(desk.root(),{room,free,into:heap,panes:()=>desk.panes().filter(p=>!room||p.el===room),
      // A double-click on it: enough for now.
      sent:()=>{away=Date.now()+desk.idle()}});
  }

  // ---------- Left to chance
  // Each of them has its turn before one comes again.
  function draw(fits){
    for(let k=0;k<2;k++){
      const i=bag.findIndex(fits);
      if(i>=0)return last=bag.splice(i,1)[0];
      bag=shuffle(Object.keys(names).filter(n=>n!=='season'));
      if(bag[0]===last)bag.push(bag.shift());
    }
    return last='winter';
  }
  const small=p=>{const r=p.el.getBoundingClientRect();return Math.min(r.width,r.height-37)<150};
  function begin(now,auto,at=false){
    let rooms=desk.panes().filter(p=>open(p)&&(at||!auto||idle(p,now)));
    if(rooms.some(p=>!small(p)))rooms=rooms.filter(p=>!small(p));
    if(!rooms.length)return;
    let list=null;
    if(auto){
      // The one that has been left alone for longest, and the next time another one.
      rooms.sort((a,b)=>a.seen-b.seen);
      list=[rooms.find(p=>p.el!==was)||rooms[0]];
      if(at)list[0].seen=0;
    }else{
      const q=Math.random(),quiet=rooms.filter(p=>now-(p.wrote||0)>60000&&p.el!==was);
      if(q<.45)list=shuffle(quiet.length?quiet:rooms).slice(0,1);
      else if(q<.65&&rooms.length>2)list=shuffle(rooms).slice(0,2+Math.floor(Math.random()*(rooms.length-2)));
    }
    const where=list||rooms,name=draw(n=>n!=='claw'||!still.matches&&where.some(p=>words(p)>40)&&(list?.length!==1||list[0].el.offsetHeight>240));
    if(solitary(name)&&list?.length!==1){
      const quiet=where.filter(p=>now-(p.wrote||0)>20000&&p.el!==was);
      list=shuffle(quiet.length?quiet:where.slice()).slice(0,1);
    }
    if(list?.length>1&&wide.has(name))list=null;
    was=list?.length===1?list[0].el:null;
    show={name,els:list&&new Set(list.map(p=>p.el)),until:now+(auto?rnd(6,10):rnd(4,8))*60000};
    // It may still be packing up from the last time.
    if(name==='claw')claw.stop();
    window.deskCat?.retire(season.seconds.change);
    fill(now);
  }
  function chance(now){
    const auto=desk.look().effect==='auto';
    if(!show){if(now>=next)begin(now,auto);return}
    const p=plan(),there=p.name==='claw'?claw.on():desk.panes().some(q=>p.meant(q)&&season.has(q.el));
    if(there&&now<show.until){if(!auto)fill(now);return}
    // Its time is over, or somebody went to work there. A little quiet before the next one.
    leave();
    show=null;next=now+(auto?rnd(12,30):rnd(30,150))*1000;
  }
  function leave(){
    window.deskCat?.finish(season.seconds.timer);
    for(const p of desk.panes())season.leave(p.el,'timer');
    claw.leave();
  }

  // ---------- What 深度 calls
  function start(lent){desk=lent;rest(false);active=Date.now();show=was=null;away=0;next=active+rnd(4,12)*1000}
  function stop(){
    if(!desk)return;
    for(const p of desk.panes())season.drop(p.el);
    season.settle();claw.stop();desk=show=was=null;
  }
  function rest(on){season.rest(on);claw.rest(on)}
  function watch(){
    if(!desk)return;
    const now=Date.now();
    // Away from the desk for a quarter of an hour: the picture stays, the clock stops.
    if(now-active>900000){rest(true);return}
    const {effect}=desk.look();
    if(effect==='off'||desk.busy())return;
    if(byChance(effect))chance(now);else fill(now);
  }
  // The pointer can sweep through a picture. Working in the pane (a click, typing, scrolling)
  // sends it away, or, if it is meant to stay, only clears what lies on the ground.
  function touch(pane,e){
    if(!desk)return;
    active=Date.now();rest(false);
    if(!pane)return;
    // The claw never takes from, or drops into, a page that is being written on.
    if(e.type==='input'){pane.wrote=active;claw.clear(pane.el)}
    if(e.type==='pointermove'){
      claw.stir(pane.el,e);
      if(season.has(pane.el)){season.stir(pane.el,e);return}
      if(claw.on()&&free(pane))return;
      pane.seen=active;return;
    }
    const p=plan();
    pane.seen=active;
    if(!p?.clears){season.work(pane.el);return}
    season.leave(pane.el);
    if(p.name==='claw'&&p.meant(pane)){if(p.room)claw.leave();else claw.clear(pane.el)}
  }
  // Something was chosen: `what` is effect, where or when. The picture shows at once and from
  // the start. Only another time leaves it as it is.
  function choose(what){
    if(!desk)return;
    const now=Date.now(),{effect}=desk.look();
    active=now;rest(false);
    if(what==='effect'){
      const reason=effect==='off'?'off':'change';
      window.deskCat?.retire(season.seconds[reason]);
      for(const p of desk.panes())season.leave(p.el,reason);
      if(effect==='claw')claw.stop();else claw.leave();
      show=null;next=away=0;
      if(effect==='off')return;
      if(byChance(effect)){begin(now,effect==='auto',true);return}
    }
    const p=plan();
    if(!p)return;
    if(what==='where'&&p.name==='claw')claw.stop();
    for(const pane of desk.panes()){
      if(!p.meant(pane))season.leave(pane.el,'change');
      if(p.clears)pane.seen=0;
    }
    fill(now);
  }
  window.deskEffects=Object.freeze({modes,names,times,hints,sounds,solitary,start,stop,watch,touch,choose,
    test:{state:()=>({show,next,away,bag,last,was,active}),plan,queue(...list){bag.unshift(...list)},later(ms){if(show)show.until-=ms;next-=ms;away-=ms}}});
})();
