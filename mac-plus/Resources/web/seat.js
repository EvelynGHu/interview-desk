// 火车窗外: the same kind of journey as 夜行列车, seen from a seat inside. The whole desk is
// one long window with one table under it, however many panes there are. Whatever stands beside the rails rushes past, the hills hardly
// move, and the moon of the day keeps pace with the train.
// The country is a plane seen from the eye: `f` is how near a thing is, 0 at the horizon and
// 1 beside the rails. It gives the place on the ground, the size and the speed at once.
// Things are drawn in metres, everything else in units of `k` pixels. People, houses and
// trees are painted in ink.js.
(()=>{
  'use strict';
  const {TAU,rnd,pick,clamp,ease,ripple}=window.deskSeason.kit;
  const {cut,disc,box,line,limb,set,paint,lerp,range}=window.deskCut;
  const {sin,cos,abs,min,max,PI,floor,sqrt,hypot}=Math,ink=window.deskInk;
  // M: how tall somebody on a platform is. A little taller than life, so that one can see them.
  const V=150,EYE=2.6,NEVER=1e9,M=2.3;
  const KINDS=['valley','field','coast','forest','town'];
  // How high the mountains and the hills before them stand over the horizon.
  const lands={
    valley:{peak:150,rough:.52,hill:58},field:{peak:27,rough:.4,hill:9},coast:{peak:9,rough:.9,hill:-16},
    forest:{peak:78,rough:.4,hill:34},town:{peak:44,rough:.42,hill:13}
  };
  const stops={valley:['青石','松针','云脚','半山'],field:['十里','麦田','白杨','稻香'],coast:['听潮','白鹭','灯塔','南澳'],forest:['鹿鸣','雾里','林场','蘑菇溪'],town:['南塘','柳河','杏花','月牙桥']};

  function seat(s){
    let k=1,W=600,H=500,C=300,B=440,G=140,Y0=300,u=54;
    let cam=0,v=V,slow=1,hand=null,stop=null,stopAt=0,push=0;
    let legs=[],plan=[],bag=[],rooms=[],traffic=[],beside=null,meet=rnd(38,60);
    let stars=[],clouds=[],glints=[],beads=[],runs=[],flakes=[],banks=[],steam=[];
    let night=.03,moon=window.deskMoon(),look=60,seated=false;
    const sky={rain:0,snow:0,fog:0,cloud:.12,cover:0};let want={cloud:.12},turn=rnd(46,64),kinds=[];
    const wave=[ripple(),ripple(),ripple(),ripple()];
    // The distance belongs to the kind of country and changes with it, what is near belongs
    // to a place.
    const deepRows={far:{f:.045},field:{f:.16}},nearRows={near:{f:.42,list:[],next:null},side:{f:1,list:[],next:null}};
    for(const r of Object.values(deepRows))r.of=Object.fromEntries(KINDS.map(n=>[n,{list:[],next:null}]));
    const w={valley:0,field:0,coast:0,forest:0,town:0};
    const X_=(at,f)=>C+(at-cam)*f,ground=f=>Y0+f*G;
    // A platform is a metre above the rails, so it is seen flatter.
    const RISE=1,flat=f=>Y0+f*G*(EYE-RISE)/EYE,HOUSES=()=>u*.0062;
    const mix=key=>KINDS.reduce((n,q)=>n+w[q]*lands[q][key],0);

    // ---------- The way
    function extend(){
      while(!legs.length||legs.at(-1).to<cam+W*3+9000){
        if(!bag.length){bag=KINDS.slice().sort(()=>Math.random()-.5);if(bag[0]===legs.at(-1)?.kind)bag.push(bag.shift())}
        const first=!legs.length,kind=bag.shift(),from=first?-9000:legs.at(-1).to,start=first?0:from,L=rnd(8800,11500),to=start+L;
        legs.push({kind,from,to});
        const put=(type,at,wide,more)=>plan.push({type,x:start+at,w:wide,...more});
        if(kind==='valley')put('tunnel',L*(first?.2:.12),rnd(1500,2000)+W*.4,{bump:rnd(TAU)});
        if(kind==='field'||kind==='town')put('crossing',L*rnd(.2,.27),330,{who:pick(['scooter','bike','family'])});
        if(kind==='coast'||kind==='valley')put('rail',L*(kind==='coast'?.2:.5),rnd(1700,2300));
        if(first||kind==='town'||Math.random()<.72)station(kind,start+L*(first?.56:.74));
      }
      const gone=cam-W*2-4200;
      plan=plan.filter(p=>p.x+p.w>gone);while(legs[1]&&legs[0].to<gone-3000)legs.shift();
    }
    const legAt=at=>{for(const l of legs)if(at<l.to)return l;return legs.at(-1)};
    function weigh(){
      const i=legs.findIndex(l=>cam<l.to),l=legs[i],soft=1500,a=cam-l.from,b=l.to-cam;
      for(const q of KINDS)w[q]=0;
      if(legs[i+1]&&b<soft){const n=ease(.5-b/soft/2);w[legs[i+1].kind]+=n;w[l.kind]+=1-n}
      else if(legs[i-1]&&a<soft){const n=ease(.5+a/soft/2);w[l.kind]+=n;w[legs[i-1].kind]+=1-n}
      else w[l.kind]=1;
    }
    const wet=()=>sky.rain>.3||sky.snow>.3;
    const traveller=more=>({f:rnd(.6,.86),to:pick([-1,1]),p:rnd(TAU),state:'wait',a:1,go:rnd(.6,5),tall:rnd(.94,1.05),look:pick(['lady','man','bun','wind','pony','wind']),hue:floor(rnd(2)),with:pick(['','case','','case','']),does:pick(['','phone','','read','']),hi:0,...more});
    function station(kind,x){
      const wide=W/.5+500,big=kind==='town'||kind==='coast'&&Math.random()<.5;
      const p={type:'station',kind,x,w:wide,big,name:pick(stops[kind]),done:false,people:[],off:pick([1,2,2,3])};
      // Only as many as there is room for, and nobody in front of anybody else.
      const n=clamp(floor(W/(big?185:260)),2,big?8:5),half=W/.72/2,stay=floor(n*.4),kid=n>2&&Math.random()<.6;
      for(let i=0;i<n;i++)p.people.push(traveller({x:wide/2+((i+.5)/n*2-1)*half*.92+rnd(-50,50)}));
      Object.assign(p.people[stay],{state:'stay',look:'bun',to:1,with:'',does:'',kid});
      if(kid)p.people.push(traveller({x:p.people[stay].x+27*M*u/100,f:p.people[stay].f+.004,tall:p.people[stay].tall,to:1,look:'kid',state:'stay',with:'',does:''}));
      // Two who cannot let go of each other, and one who has all the time in the world.
      const others=p.people.filter(q=>q.state==='wait');
      if(others.length>1)Object.assign(others[0],{look:'hug',state:'hug',with:'',does:'',go:rnd(4.500,6.500)});
      if(others.length>3)Object.assign(others.at(-1),{look:'sit',state:'sit',with:'',does:''});
      p.people.push(traveller({x:wide/2+half*.3,f:.66,state:'chief',look:'chief',with:'',does:'',to:-1,tall:1}));
      p.cat=Math.random()<.5?wide/2+rnd(-.8,.8)*half:0;p.stall=big&&Math.random()<.7?wide/2-half*rnd(.3,.62):0;
      // The houses across the way, in units of the drawing.
      p.town=[];let at=-300;while(at<(W+700)/HOUSES()+600){if(!big&&(p.town.length||at<0)){at+=big?0:rnd(500,1100);p.town.push({t:pick(['tree','fir','poplar']),v:floor(rnd(3)),h:rnd(230,420),x:at});if(p.town.length>9)break;continue}
        if(Math.random()<.24){p.town.push({t:'tree',v:floor(rnd(3)),h:rnd(220,330),x:at+90});at+=190}
        const name=pick(['mansard','gable','flat','tower','low','mansard'].filter(q=>q!==p.town.findLast(o=>o.b)?.b.name)),b=ink.block(name,.6,.5);p.town.push({b,x:at});at+=ink.HOUSE[name].w+rnd(2,34)}
      plan.push(p);
    }

    // ---------- What there is to see. Sizes in metres.
    const windows=(cols,rows_,n)=>range(cols*rows_,()=>Math.random()<n);
    const grow={
      far:{
        valley:()=>Math.random()<.82?[{t:'fir',h:rnd(7,13),v:floor(rnd(3))},rnd(4,22)]:[{t:'light'},rnd(20,60)],
        field:()=>{const q=Math.random();return q<.16?[{t:'mill',h:rnd(34,46),p:rnd(TAU)},rnd(80,170)]:q<.4?[{t:'light'},rnd(16,50)]:[{t:'tree',h:rnd(6,11),v:floor(rnd(3))},rnd(12,54)]},
        coast:()=>[{t:'ship',p:rnd(TAU),to:pick([-1,1])},rnd(240,460)],
        forest:()=>[{t:'fir',h:rnd(9,17),v:floor(rnd(3))},rnd(3,10)],
        town:()=>{const h=rnd(14,46),n=rnd(9,16);return [{t:'tower',h,n,lit:range(6,()=>[rnd(.12,.8),rnd(.1,.86)])},n*2.45+rnd(-1,9)]}
      },
      field:{
        valley:()=>Math.random()<.8?[{t:'fir',h:rnd(6,12),v:floor(rnd(3))},rnd(20,110)]:[{t:'house',h:rnd(3.4,4.4),b:ink.block('hut',.9,0)},rnd(130,260)],
        field:()=>{const q=Math.random();return q<.28?[{t:'farm',h:rnd(3.6,4.4),b:ink.block('hut',.9,0)},rnd(260,460)]:q<.6?[{t:'poplars',h:rnd(9,13),n:pick([3,4,5,6])},rnd(170,340)]:[{t:'tree',h:rnd(5,9),v:floor(rnd(3))},rnd(90,260)]},
        coast:()=>{const q=Math.random();return q<.3?[{t:'beacon',p:rnd(TAU)},rnd(900,1300)]:[{t:'boat',p:rnd(TAU),to:pick([-1,1]),far:rnd(-9,14)},rnd(230,460)]},
        forest:()=>[{t:'fir',h:rnd(10,18),v:floor(rnd(3))},rnd(18,62)],
        town:()=>{return [{t:'block',b:ink.block(pick(['mansard','gable','flat','tower','low']),.42,0),size:.033},rnd(70,120)]}
      },
      near:{
        valley:()=>{const q=Math.random();return q<.72?[{t:'fir',h:rnd(5,9.5),v:floor(rnd(3))},rnd(260,900)]:q<.88?[{t:'rock',h:rnd(1,2.2)},rnd(400,900)]:[{t:'house',h:rnd(3.4,4.2),near:1,b:ink.block('hut',.9,.8)},rnd(1100,1700)]},
        field:()=>{const q=Math.random();return q<.2?[{t:'heron'},rnd(900,1800)]:q<.34?[{t:'crow'},rnd(1300,2400)]:q<.6?[{t:'bale',n:pick([1,2])},rnd(600,1100)]:[{t:'tree',h:rnd(3.4,5.4),v:floor(rnd(3))},rnd(900,1700)]},
        coast:()=>{const q=Math.random();return q<.4?[{t:'reeds',n:pick([6,8,10])},rnd(300,900)]:q<.56?[{t:'angler'},rnd(1500,2600)]:q<.76?[{t:'hull'},rnd(1100,2000)]:[{t:'rock',h:rnd(.6,1.4)},rnd(500,1100)]},
        forest:()=>{const q=Math.random();return q<.09?[{t:'deer',p:rnd(TAU)},rnd(420,700)]:[{t:'fir',h:rnd(9,15),v:floor(rnd(3))},rnd(150,520)]},
        town:()=>{const q=Math.random();return q<.24?[{t:'shop',i:floor(rnd(4))},rnd(560,760)]:q<.8?[{t:'block',b:ink.block(pick(['low','gable','mansard','flat','tower']),.5,.6),size:.0175,near:1},rnd(620,1300)]:[{t:'tree',h:rnd(4,6),v:floor(rnd(3))},rnd(300,700)]}
      },
      side:{
        valley:()=>[{t:'bush',h:rnd(.5,1.2),v:floor(rnd(3))},rnd(420,1300)],
        field:()=>[{t:'grass',n:pick([5,7,9]),h:rnd(.6,1.1)},rnd(260,900)],
        coast:()=>[{t:'grass',n:pick([5,7,9]),h:rnd(.7,1.3)},rnd(300,1100)],
        forest:()=>Math.random()<.5?[{t:'trunk',r:rnd(.15,.27)},rnd(560,1500)]:[{t:'bush',h:rnd(.6,1.3),v:floor(rnd(3))},rnd(300,900)],
        town:()=>[{t:'bush',h:rnd(.4,.9),v:floor(rnd(3))},rnd(500,1500)]
      }
    };
    function populate(){
      for(const [name,r] of Object.entries(deepRows)){
        const o=cam*r.f,end=o+W+320;
        for(const kind of KINDS){
          const q=r.of[kind];q.next??=o-300;
          while(q.next<end){const [it,gap]=grow[name][kind]();it.x=q.next;q.list.push(it);q.next+=max(2,gap)}
          while(q.list.length&&q.list[0].x<o-360)q.list.shift();
        }
      }
      for(const [name,r] of Object.entries(nearRows)){
        const reach=(W/2+420)/r.f;
        r.next??=cam-reach;
        while(r.next<cam+reach){
          const [it,gap]=grow[name][legAt(r.next).kind](),x=r.next,size=name==='near'?620:60;
          if(!plan.some(p=>(p.type==='station'?x>p.x-size&&x<p.x+p.w+240:p.type==='tunnel'?x>p.x-160&&x<p.x+p.w+160:p.type==='crossing'?x>p.x-size&&x<p.x+p.w+200:false)))r.list.push(Object.assign(it,{x}));
          r.next+=max(8,gap);
        }
        while(r.list.length&&r.list[0].x<cam-reach-900)r.list.shift();
      }
    }

    // ---------- Weather
    function dress(type){
      want={clear:{cloud:pick([.06,.2])},cloudy:{cloud:.72},rain:{rain:1,cloud:.92,fog:.2},snow:{snow:1,cloud:.66,fog:.12},fog:{fog:1,cloud:.2}}[type];want.type=type;
    }
    dress('clear');
    function weather(){
      if(want.type!=='clear'&&Math.random()<.6){dress('clear');turn=rnd(35,65);return}
      const m=new Date().getMonth(),all=['rain','fog','cloudy',...(m>3&&m<10?['rain']:['snow','snow'])];
      if(!kinds.length)kinds=all.sort(()=>Math.random()-.5);
      dress(kinds.shift());turn=rnd(60,105);
    }

    // ---------- Pieces, in metres, standing at 0, 0
    let metre=1;
    const plant=(g,c,kind,q,tone,snow,white)=>{g.save();g.scale(1/metre,1/metre);ink.tree(g,c,kind,q.h*metre,q.v||0,tone,{snow,white});g.restore()};
    // Whatever does not move by itself is painted once, like the houses.
    const inked=(g,c,key,area,draw,top=90)=>{
      const r=min(top,[6,12,24,48,90].find(x=>x>=metre*1.3)||90),e=ink.sheet(ink.id(c)+key+r,area,r,()=>[{paint:draw,z:.8/r,rough:2,soft:7,pool:.5,rim:.45,shade:.08,dir:'h'}]);
      if(e)ink.lay(g,e);else draw(g);
    };
    const thing={
      fir(g,c,q,tone,snow,white){plant(g,c,'fir',q,tone,snow,white)},
      tree(g,c,q,tone,snow,white){plant(g,c,'tree',q,tone,snow,white)},
      bush(g,c,q,tone,snow,white){plant(g,c,'bush',{h:q.h*1.500,v:q.v},tone,snow,white)},
      trunk(g,c,q){const r=Math.round(q.r*25)/25;inked(g,c,'trunk'+r,[-r*1.8,-16.2,1.7,.4],g=>{const p=c.deep(.09,5),q={r};cut(g,p,[[-q.r*1.6,.3],[-q.r,-1.2],[-q.r*.8,-16],[q.r*.8,-16],[q.r,-1.2],[q.r*1.7,.3]]);cut(g,p,[[q.r*.6,-5],[1.5,-6.1],[1.55,-5.95],[q.r*.6,-4.7]])},48)},
      light(g,c){g.fillStyle=c.lamp;g.fillRect(-.9,-3.2,1.7,1.7);g.fillRect(2.6,-2.9,1.5,1.5)},
      house(g,c,q,tone,snow,white){const n=q.h/215;g.save();g.translate(-165*n,0);g.scale(n,n);ink.building(g,c,q.b,{tone:tone+.045,t:s.t,free:!!q.near&&c.freeHigh,roof:q.near?0:tone+.12,snow,white,size:n*metre,near:n*metre});g.restore()},
      farm(g,c,q,tone,snow,white){
        thing.house(g,c,q,tone,snow,white);const p=c.deep(tone+.04),h=q.h;
        g.fillStyle=p;g.beginPath();g.roundRect(h*1.3,-h*1.5,h*.5,h*1.52,[h*.25,h*.25,0,0]);g.fill();
        plant(g,c,'tree',{h:h*1.7,v:1},tone+.02,snow,white);
      },
      poplars(g,c,q,tone){for(let i=0;i<q.n;i++){g.save();g.translate(i*2.3,0);g.rotate(.012*sin(s.t*.6+i));plant(g,c,'poplar',{h:q.h*(.84+.16*sin(i*2.3+q.x)),v:i%3},tone+.01,0);g.restore()}},
      mill(g,c,q,tone){
        const p=c.deep(tone),h=q.h;cut(g,p,[[-.9,.4],[-.4,-h],[.4,-h],[.9,.4]]);
        for(let i=0;i<3;i++){const a=s.t*.4+q.p+i*TAU/3,n=h*.5;cut(g,p,[[0,-h],[cos(a+.16)*n*.22,-h+sin(a+.16)*n*.22],[cos(a)*n,-h+sin(a)*n],[cos(a-.05)*n*.18,-h+sin(a-.05)*n*.18]])}
      },
      tower(g,c,q,tone){box(g,c.deep(tone),0,-q.h,q.n,q.h+1);g.fillStyle=c.lamp;for(const [a,b] of q.lit)g.fillRect(a*q.n,-q.h*b-1.4,1.3,1.5)},
      block(g,c,q,tone,snow,white){g.save();g.scale(q.size,q.size);ink.building(g,c,q.b,{tone:q.near?tone:tone*.72,t:s.t,free:q.near&&c.freeHigh,roof:q.near?0:tone*1.35,snow,white,size:q.size*metre,near:q.near?q.size*metre*1.6:0});g.restore()},
      shop(g,c,q,tone,snow,white){
        const p=c.deep(tone+.03),dark=c.deep(tone+.1),n=9.6,h=3.5,sign=(c.card.length?c.card:c.dots)[q.i%max(1,c.card.length||c.dots.length)];
        box(g,p,0,-h,n,h+.5);box(g,sign,-.1,-h-.1,n+.2,.62);
        if(snow>.02){const a=g.globalAlpha;g.globalAlpha=a*snow;box(g,white,-.1,-h-.25,n+.2,.24);g.globalAlpha=a}
        box(g,c.lit,.5,-2.6,6.2,2.3);box(g,c.lit,7.2,-2.5,1.5,2.6);
        // Shelves, somebody who cannot decide, and the light on the pavement.
        for(const y of [-2.05,-1.4,-.75]){box(g,dark,.8,y,3.5,.07);for(let i=0;i<8;i++)box(g,i%3?p:sign,.95+i*.42,y-.34+(i%2)*.06,.26,.34-(i%2)*.06)}
        g.save();g.translate(5.3,-.28);g.scale(.0155,.0155);person(g,c,{look:'bun',to:-1,p:q.x,tall:1},0);g.restore();
        for(const X of [2.55,4.6])box(g,p,X,-2.6,.09,2.3);
        const m=g.createLinearGradient(0,0,0,1.7);m.addColorStop(0,c.glow(.42));m.addColorStop(1,c.glow(0));cut(g,m,[[.4,.05],[8.9,.05],[10.6,1.7],[-1.2,1.7]]);
      },
      rock(g,c,q,tone){const was=metre;g.scale(q.h,q.h);metre*=q.h;inked(g,c,'rock'+tone,[-1.8,-1.15,1.9,.35],g=>{ink.stroke(g,c.deep(tone+.03,5),[[-1.6,.16,.06],[-.8,-.28,.3],[-.1,-.52,.46],[.7,-.3,.32],[1.6,.16,.06]]);ink.stroke(g,c.deep(tone+.05,5),[[-.7,.02,.1],[.2,-.12,.16],[1.2,.1,.08]])});metre=was},
      bale(g,c,q,tone){for(let i=0;i<q.n;i++){disc(g,c.deep(tone+.05),i*2.1,-.68,.72);g.strokeStyle=c.deep(tone);g.lineWidth=.07;g.beginPath();g.arc(i*2.1,-.68,.4,0,TAU);g.stroke()}},
      heron(g,c,q,tone){
        // It stands on one leg and thinks.
        const p=c.lift(.12,4),b=sin(s.t*.3+q.x)*.05;line(g,c.deep(tone+.14),.045,0,0,0,-.72);line(g,c.deep(tone+.14),.045,.05,-.72,.24,-.42,.1,-.3);
        disc(g,p,-.08,-.86,.38,.17,-.25);g.strokeStyle=p;g.lineWidth=.1;g.beginPath();g.moveTo(.2,-.95);g.bezierCurveTo(.5,-1.05,.12,-1.35,.34,-1.52+b);g.stroke();disc(g,p,.38,-1.54+b,.09,.075);cut(g,c.dots[0],[[.45,-1.58+b],[.78,-1.5+b],[.45,-1.5+b]]);
      },
      crow(g,c,q,tone){
        const p=c.deep(tone+.13,4);line(g,p,.08,0,.1,0,-1.5);line(g,p,.07,-.75,-1.18,.75,-1.24);disc(g,p,0,-1.62,.17);cut(g,c.dots[0],[[-.36,-1.7],[0,-2.02],[.36,-1.7]]);
        cut(g,p,[[-.7,-1.22],[.7,-1.28],[.72,-1.02],[.26,-1],[.3,-.55],[-.3,-.5],[-.24,-.98],[-.72,-.96]]);
      },
      reeds(g,c,q,tone){const p=c.deep(tone+.04);g.strokeStyle=p;for(let i=0;i<q.n;i++){const l=1.7+.7*sin(i*7.1+q.x),b=i*.24,a=sin(s.t*.8+i+q.x)*.07-.1;g.lineWidth=.045;g.beginPath();g.moveTo(b,.1);g.quadraticCurveTo(b,-l*.5,b+sin(a)*l,-cos(a)*l);g.stroke();if(i%2)disc(g,p,b+sin(a)*l,-cos(a)*l+.14,.07,.22,a)}},
      hull(g,c,q,tone){inked(g,c,'hull'+tone,[-2.6,-2.8,2.8,.4],g=>{const p=c.deep(tone+.09);cut(g,p,[[-2.3,-.95],[2.5,-1.15],[1.7,.1],[-1.6,.1]]);cut(g,c.dots[1%c.dots.length],[[-2.24,-.84],[2.44,-1.04],[2.3,-.82],[-2.12,-.62]]);line(g,p,.08,.3,-1,.3,-2.6)})},
      angler(g,c,q,tone){
        g.save();g.scale(.0168,.0168);person(g,c,{look:'man',to:1,p:q.x,does:'rod',tall:1},0);g.restore();
        const m=g.createRadialGradient(-.75,-.25,0,-.75,-.25,1.3);m.addColorStop(0,c.glow(.75));m.addColorStop(1,c.glow(0));g.fillStyle=m;g.fillRect(-2.1,-1.6,2.7,2.7);disc(g,c.lamp,-.75,-.25,.12,.17);
      },
      deer(g,c,q,tone){
        const p=c.deep(tone+.12,4),n=clamp(sin(s.t*.35+q.p)*2),X=1.02-.06*n,Y=-1.7-.05*n;
        limb(g,p,[-.62,-1.02,.09],[-.66,-.5,.045],[-.6,.02,.035]);limb(g,p,[-.48,-1,.08],[-.42,-.5,.045],[-.47,.02,.035]);limb(g,p,[.5,-1,.08],[.5,-.5,.04],[.47,.02,.034]);limb(g,p,[.62,-1,.07],[.66,-.5,.04],[.66,.02,.034]);
        limb(g,p,[-.6,-1.12,.23],[0,-1.08,.22],[.56,-1.16,.25]);limb(g,p,[.62,-1.24,.17],[X-.1,Y+.05,.09]);limb(g,p,[X-.12,Y,.095],[X+.22,Y+.08,.045]);
        cut(g,p,[[X-.16,Y-.04],[X-.34,Y-.17],[X-.1,Y-.1]]);
        g.strokeStyle=p;g.lineWidth=.045;for(const d of [-1,1]){g.beginPath();g.moveTo(X-.08,Y-.08);g.quadraticCurveTo(X-.1+d*.24,Y-.24,X+d*.2,Y-.55);g.moveTo(X-.06+d*.15,Y-.28);g.lineTo(X+d*.34,Y-.42);g.stroke()}
        disc(g,c.lamp,X+.02,Y-.01,.022);
      },
      grass(g,c,q,tone){g.fillStyle=c.deep(tone);const n=v/V;for(let i=0;i<q.n;i++){const e=i/(q.n-1)*2-1,a=e*.45+sin(s.t*1.1+q.x*.02+i)*.07-.2*n,l=q.h*(1-.36*abs(e)),b=e*.24;g.beginPath();g.moveTo(b-.04,.1);g.quadraticCurveTo(b+sin(a*.4)*l*.6,-l*.6,b+sin(a)*l,-cos(a)*l);g.quadraticCurveTo(b+sin(a*.4)*l*.6+.06,-l*.5,b+.05,.1);g.fill()}},
      ship(g,c,q,tone){const p=c.deep(tone+.05);g.save();g.scale(q.to,1);cut(g,p,[[-13,-2.4],[15,-2.8],[11,.6],[-11,.6]]);box(g,p,-10,-6,7,4);g.fillStyle=c.lamp;for(let i=0;i<3;i++)g.fillRect(-9.2+i*2.2,-5,1.2,1.2);g.restore()},
      boat(g,c,q,tone){
        const p=c.deep(tone+.09,4),b=sin(s.t*.8+q.p)*.12;
        g.save();g.translate(0,q.far*.12+b);g.rotate(sin(s.t*.62+q.p)*.03);g.save();g.scale(q.to,1);inked(g,c,'boat'+tone,[-4,-6.8,4.5,.8],g=>{cut(g,p,[[-3.6,-1],[4.1,-1.35],[2.9,.45],[-2.9,.45]]);cut(g,p,[[-2,-1],[-2,-2.8],[.4,-2.8],[.9,-1]]);line(g,p,.18,1.5,-1,1.5,-6);cut(g,c.lift(.1,4),[[1.75,-5.8],[1.75,-1.6],[3.9,-1.7]]);g.fillStyle=c.lamp;g.fillRect(-1.5,-2.35,.7,.75);g.fillRect(-.4,-2.35,.7,.75);disc(g,c.lamp,1.5,-6.2,.24);});g.restore();
        g.fillStyle=c.lamp;const a=g.globalAlpha;for(let i=0;i<3;i++){const n=(1.2-i*.24)*(.7+.3*sin(s.t*1.7+i*2+q.p));g.globalAlpha*=.62;g.fillRect(1.5*q.to-n/2,.8+i*.55,n,.16)}g.globalAlpha=a;g.restore();
      },
      beacon(g,c,q,tone){
        const p=c.deep(tone+.02),a=g.globalAlpha,e=s.t*.44+q.p,L=cos(e)*46,n=1.4+4.5*abs(cos(e)),t=-15.4;
        for(const d of [-1,1]){const m=g.createLinearGradient(0,0,d*L,0);m.addColorStop(0,c.glow(.5));m.addColorStop(1,c.glow(0));g.globalAlpha=a*(.25+.6*abs(cos(e)));cut(g,m,[[0,t-.3],[d*L,t-n],[d*L,t+n],[0,t+.3]])}
        g.globalAlpha=a;inked(g,c,'beacon'+tone,[-20,-18,23,2],g=>{
        cut(g,p,[[-19,1.4],[-14,-1.6],[-7,-2.6],[-3.4,-4.6],[4,-4.4],[8,-2.4],[15,-1.2],[22,1.4]]);
        cut(g,c.deep(tone+.07),[[-1.35,-4.2],[-.85,-14.4],[.85,-14.4],[1.35,-4.2]]);cut(g,c.dots[0],[[-1.17,-8],[-1.03,-10.6],[1.03,-10.6],[1.17,-8]]);box(g,c.deep(tone+.1),-1.3,-14.6,2.6,.42);box(g,c.lamp,-.62,-16.2,1.24,1.6);cut(g,c.deep(tone+.1),[[-1,-16.2],[0,-17.5],[1,-16.2]]);
        });
      }
    };
    const person=(g,c,q,walk,big)=>ink.person(g,c,q,{walk:!!walk,t:s.t,free:c.freeLow,flat:!big});
    function kitty(g,ink,to=1){
      g.save();g.scale(to,1);g.fillStyle=ink;g.beginPath();g.moveTo(-9,0);g.bezierCurveTo(-11,-10,-6.500,-15,-3.5,-17.5);g.lineTo(-4.5,-26);g.lineTo(.2,-22.5);g.lineTo(5.5,-26);g.lineTo(5.5,-17.5);g.bezierCurveTo(9,-12,10,-7,9,0);g.fill();
      g.strokeStyle=ink;g.lineWidth=3.1;g.beginPath();g.moveTo(7,-1.7);g.bezierCurveTo(17,-1.5,16+sin(s.t*1.4)*2.5,-10,15+sin(s.t*1.4)*3.4,-15);g.stroke();g.restore();
    }
    // A clock that is right.
    function clockFace(g,c,x,y,r){
      const d=new Date(),h=(d.getHours()%12+d.getMinutes()/60)/12*TAU,m=d.getMinutes()/60*TAU;
      disc(g,c.deep(.3,3.6),x,y,r*1.16);disc(g,c.lamp,x,y,r);line(g,c.ink,r*.17,x,y,x+sin(h)*r*.5,y-cos(h)*r*.5);line(g,c.ink,r*.12,x,y,x+sin(m)*r*.78,y-cos(m)*r*.78);
    }

    // ---------- Beside the line
    const font=n=>`600 ${n}px "PingFang SC","Hiragino Sans GB","Noto Sans CJK SC",sans-serif`;
    function platform(g,c,p,a,b,white,dim){
      const x=(at,f)=>X_(p.x+at,f),far=.5,post=c.deep(.24,3.8),h=(m,f)=>flat(f)-m*u*f,left=x(0,1.75),right=x(p.w,1.75),near_=(X,m=80)=>X>a-m&&X<b+m;
      if(right<a-300||x(0,far)>b+300)return;
      // The town, or a hut between trees.
      const S=HOUSES(),X0=x(p.w*.5,far)-(W+500)/2;
      for(const q of p.town){
        const X=X0+q.x*S;if(X>b+20||X<a-150)continue;
        g.save();g.translate(X,flat(far)+3);
        if(q.b){g.scale(S,S);ink.building(g,c,q.b,{tone:.092,t:s.t,free:c.freeHigh,snow:sky.cover,white,size:S,near:1})}else ink.tree(g,c,q.t,q.h*S*1.15,q.v,.1,{snow:sky.cover,white});
        g.restore();
      }
      g.strokeStyle=c.deep(.13);g.lineWidth=1.1;g.beginPath();for(const m of [.4,.8]){g.moveTo(max(a,x(0,far)),h(m,far));g.lineTo(min(b,x(p.w,far)),h(m,far))}g.stroke();
      for(let i=0;i<p.w/110;i++){const q=x(i*110,far);if(q>a&&q<b)box(g,c.deep(.13),q-.9,h(.95,far),1.8,.95*u*far+2)}
      const floor_=[[x(0,far),flat(far)],[x(p.w,far),flat(far)],[right,flat(1.75)+30],[left,flat(1.75)+30]];
      cut(g,c.deep(.078),floor_);{const A=g.globalAlpha;g.globalAlpha=A*.7;g.fillStyle=ink.wash(g,c,x(0,.9),flat(far));g.beginPath();for(const [X,Y] of floor_)g.lineTo(X,Y);g.fill();g.globalAlpha=A}
      if(sky.cover>.02){const q=g.globalAlpha;g.globalAlpha=q*sky.cover*.6;cut(g,white,[[x(0,far),flat(far)],[x(p.w,far),flat(far)],[x(p.w,.74),flat(.74)],[x(0,.74),flat(.74)]]);g.globalAlpha=q}
      // Do not step over the line.
      box(g,c.dots[0],max(a,x(0,1.16)),flat(1.16),min(b,x(p.w,1.16))-max(a,x(0,1.16)),3.4);
      g.fillStyle=c.deep(.12);for(let i=0;i<p.w/64;i++){const q=x(i*64,1.05);if(q>a-20&&q<b)g.fillRect(q,flat(1.05)-1,24,2)}
      for(let i=0;i<p.w/760;i++)lampAt(g,c,x(300+i*760,.62),h(p.big?3.9:3.6,.62),flat(.62),a,b,post);
      // The name of the place, from top to bottom.
      for(let i=0;i<p.w/980;i++){
        const f=.6,X=x(p.w/2-floor(p.w/1960)*980+i*980+190,f),z=.56*u*f,n=z*1.42,Y=h(2.62,f)-p.name.length*z*1.16,t=p.name.length*z*1.16+z*.5;if(!near_(X,60))continue;
        ink.stroke(g,post,[[X,flat(f)+2,2.200],[X+.8,h(1.6,f),1.500],[X-.4,Y-7,1.300]]);
        box(g,c.lift(.15,4),X-n/2,Y,n,t);g.font=`700 ${z}px "Songti SC","STSong","Noto Serif CJK SC",serif`;g.textAlign='center';g.textBaseline='middle';g.fillStyle=dim?'#fff':c.ink;
        [...p.name].forEach((q,k)=>g.fillText(q,X,Y+z*.34+z*1.16*(k+.5)));box(g,c.dots[0],X+n/2-z*.36,Y+t-z*.34,z*.27,z*.25);
      }
      if(p.big){const f=.62,X=x(p.w/2-90,f);if(near_(X)){ink.stroke(g,post,[[X,flat(f)+2,2.600],[X-.6,h(1.7,f),1.700],[X,h(3.1,f),1.600]]);clockFace(g,c,X,h(3.4,f),.36*u*f)}}
      for(const d of [-.22,.3]){const f=.57,X=x(p.w/2+d*W/f,f),q=u*f;if(!near_(X))continue;box(g,post,X-.95*q,h(.5,f),1.9*q,3);box(g,post,X-.95*q,h(.9,f),1.9*q,2.6);for(const e of [-.8,.75])box(g,post,X+e*q,h(.9,f),2.6,.9*q)}
      if(p.cat){const f=.66,X=x(p.cat,f);if(near_(X)){g.save();g.translate(X,flat(f));g.scale(1.1*f*u/54,1.1*f*u/54);kitty(g,ink.colours(c,c.freeLow).ink);g.restore()}}
      if(p.stall){
        // Steamed buns, the best thing about a long stop.
        const f=.64,X=x(p.stall,f),q=u*f*1.24;if(near_(X,140)){
          g.save();g.translate(X,flat(f));g.scale(q,q);const d=c.deep(.26,3.8);
          box(g,d,-.9,-.92,1.8,.72);disc(g,c.ink,-.55,-.13,.16);disc(g,c.ink,.55,-.13,.16);line(g,d,.05,-.8,-.9,-.8,-2.2);line(g,d,.05,.8,-.9,.8,-2.2);
          for(let i=0;i<6;i++)cut(g,i%2?c.lift(.14,4):c.dots[0],[[-1.05+i*.35,-2.1],[-.9+i*.3,-2.42],[-.6+i*.3,-2.42],[-.7+i*.35,-2.1]]);
          for(let i=0;i<3;i++){g.fillStyle=i%2?c.deep(.17):c.deep(.13);g.beginPath();g.roundRect(-.62,-1.13-i*.2,.8,.19,.04);g.fill()}
          const m=g.createRadialGradient(.35,-1.7,0,.35,-1.7,.95);m.addColorStop(0,c.glow(.8));m.addColorStop(1,c.glow(0));g.fillStyle=m;g.fillRect(-.6,-2.65,1.9,1.9);disc(g,c.lamp,.35,-1.78,.09);
          const A=g.globalAlpha;for(let i=0;i<4;i++){const t=(s.t*.24+i/4)%1;g.globalAlpha=A*.7*sin(PI*t);disc(g,c.lift(.12,3.8),-.22+sin(t*5+i)*.12,-1.6-t*.9,.07+t*.17)}g.globalAlpha=A;g.restore();
        }
      }
      const A=g.globalAlpha;
      for(const q of p.people.slice().sort((m,n)=>m.f-n.f)){
        const X=x(q.x,q.f);if(q.a<.01||!near_(X))continue;const e=M*u*q.f/100;g.save();g.translate(X,flat(q.f));g.scale(e,e);
        // The light behind them throws a soft shadow.
        g.globalAlpha=A*q.a*.5;disc(g,c.deep(.15),4,1.500,q.look==='hug'?36:q.look==='kid'?15:24,2.600);g.globalAlpha=A*q.a;person(g,c,q,q.walk,true);g.restore();
      }
      g.globalAlpha=A;
    }
    function lampAt(g,c,X,y,floor_,a,b,post){
      if(X<a-60||X>b+60)return;
      const x=X-15,m=g.createLinearGradient(0,y,0,floor_);m.addColorStop(0,c.glow(.5));m.addColorStop(1,c.glow(.02));
      cut(g,m,[[x-6,y+6],[x+6,y+6],[x+44,floor_],[x-44,floor_]]);
      ink.stroke(g,post,[[X,floor_+2,2.600],[X+.8,floor_-(floor_-y)*.4,1.600],[X-.6,y+4,1.400],[X-6,y-6,1.200],[x,y-1,1.100]]);cut(g,post,[[x-9,y+6],[x-3.4,y-1],[x+3.4,y-1],[x+9,y+6]]);disc(g,c.lamp,x,y+6.4,4.6,3);
    }
    function crossing(g,c,p,a,b){
      const x=(at,f)=>X_(p.x+at,f),f=.8,q=u*f,Y=ground(f),wall=c.deep(.24,3.8);
      cut(g,c.lift(.022,4.4),[[C,Y0+1],[C,Y0+1],[x(p.w,1.4),ground(1.4)],[x(0,1.4),ground(1.4)]].map(([X,y],i)=>i<2?[x(i?p.w:0,.03),ground(.03)]:[X,y]));
      if(x(p.w,f)<a-260||x(0,f)>b+260)return;
      const blink=sin(s.t*5)>0,X=x(p.w*.5,f*.86),F=f*.86,Q=u*F,yy=ground(F);
      const glow=(gx,gy,r)=>{const m=g.createRadialGradient(gx,gy,0,gx,gy,r);m.addColorStop(0,c.glow(.8));m.addColorStop(1,c.glow(0));g.fillStyle=m;g.fillRect(gx-r,gy-r,r*2,r*2)};
      // They wait for us.
      const who=(dx,more)=>{g.save();g.translate(X+dx*Q,yy);const e=1.7*Q/100;g.scale(e,e);person(g,c,{to:1,p:p.x,look:'wind',tall:1,hi:0,...more},0);g.restore()};
      if(p.who==='family'){who(-.7,{look:'bun',kid:true});who(-.24,{look:'kid',hi:1});glow(X+1.4*Q,yy-.75*Q,.7*Q);disc(g,c.lamp,X+1.4*Q,yy-.75*Q,.09*Q)}
      else{
        g.save();g.translate(X,yy);g.scale(Q,Q);const ink=c.ink,body=c.dots[1%c.dots.length];
        for(const e of [-.62,.62]){g.strokeStyle=ink;g.lineWidth=p.who==='bike'?.05:.13;g.beginPath();g.arc(e,-.3,.27,0,TAU);g.stroke()}
        if(p.who==='scooter'){g.fillStyle=body;g.beginPath();g.moveTo(-.95,-.42);g.quadraticCurveTo(-.8,-.8,-.2,-.78);g.lineTo(-.1,-.42);g.lineTo(.3,-.42);g.lineTo(.42,-1);g.lineTo(.58,-1);g.lineTo(.74,-.34);g.lineTo(-.3,-.26);g.closePath();g.fill()}
        else line(g,body,.06,-.62,-.3,-.2,-.85,.42,-.85,0,-.3,-.62,-.3);
        limb(g,ink,[-.25,-.86,.12],[.16,-.7,.09],[.14,-.24,.06]);limb(g,c.deep(.28,3.8),[-.25,-.86,.17],[-.1,-1.36,.15]);limb(g,c.deep(.34,3.6),[-.08,-1.32,.07],[.2,-1.1,.055],[.46,-1.02,.05]);disc(g,ink,.02,-1.63,.16,.17);if(p.who==='scooter'){g.beginPath();g.arc(.02,-1.65,.2,PI*.95,PI*1.95);g.fillStyle=c.dots[0];g.fill()}
        disc(g,c.lamp,.62,-.86,.08);g.restore();glow(X+.62*Q,yy-.86*Q,.9*Q);
      }
      for(const at of [-60,p.w+60]){
        const P=x(at,f),side=at<0;
        box(g,wall,P-2,Y-2.9*q,4,2.9*q);for(const t of [.7,-.7]){g.save();g.translate(P,Y-2.75*q);g.rotate(t);box(g,c.lift(.12,4),-.6*q,-3,1.2*q,6);g.restore()}
        for(const d of [-1,1])disc(g,(blink===(d<0))?c.dots[0]:wall,P+d*.22*q,Y-1.95*q,.12*q);
        const l=(x(p.w*.5,f)-P)*.96;box(g,c.lift(.12,4),min(P,P+l),Y-1.06*q,abs(l),5);for(let i=0;i<4;i++)box(g,c.dots[0],min(P,P+l)+abs(l)*(i+.15)/4,Y-1.06*q,abs(l)/8,5);
      }
    }
    // Another train on the next track, a little faster or slower than ours.
    const CAR=20.500;
    // Painted as a whole, with holes for the windows: whoever sits there is behind the paper.
    const carriage=(g,c,nose)=>{
      const body=c.deep(.17),d=c.ink;g.fillStyle=body;g.beginPath();g.roundRect(0,-3.95,CAR,3.2,nose?[.3,1.6,.3,.2]:[.3,.3,.15,.15]);g.fill();
      ink.stroke(g,d,[[-.1,-3.9,.03],[CAR*.4,-4,.12],[CAR*(nose?.9:1),nose?-3.86:-3.92,.05]]);ink.stroke(g,c.card[0]||c.dots[0],[[-.05,-1.52,.06],[CAR*.5,-1.5,.12],[CAR,-1.52,.05]]);
      for(const e of [2.4,4.4,CAR-4.4,CAR-2.4])disc(g,d,e,-.44,.43);ink.stroke(g,d,[[1.2,-.68,.08],[CAR*.5,-.66,.17],[CAR-1.2,-.68,.08]]);
      g.globalCompositeOperation='destination-out';g.fillStyle='#000';for(let i=0;i<8;i++){g.beginPath();g.roundRect(1.5+i*2.24,-3.25,1.75,1.3,.32);g.fill()}g.globalCompositeOperation='source-over';
    };
    function neighbour(g,c,a,b){
      const f=.7,q=u*f,Y=ground(f),n=beside.cars.length,k_=ink.colours(c,false),res=Math.round(q*1.3);
      box(g,c.deep(.2,4),a,Y-1,b-a,2);
      for(let i=0;i<n;i++){
        const X=beside.x+i*(CAR+.7)*q;if(X>b+20||X+CAR*q<a-20)continue;
        g.save();g.translate(X,Y);g.scale(q,q);const end=i===(beside.to>0?n-1:0);
        g.fillStyle=c.deep(.17);g.beginPath();g.roundRect(.12,-3.82,CAR-.24-(end?.5:0),2.95,end?[.2,1.5,.3,.1]:.2);g.fill();
        beside.cars[i].forEach((w_,j)=>{
          g.fillStyle=w_.on?c.lit:c.deep(.13);g.beginPath();g.roundRect(w_.x,-3.25,1.75,1.3,.32);g.fill();if(!w_.on||!w_.who)return;
          const hi=w_.who==='child'&&abs(X+w_.x*q-hello())<W*.4;g.save();g.beginPath();g.roundRect(w_.x,-3.25,1.75,1.3,.32);g.clip();g.translate(w_.x+.84,-1.95);g.scale(.0305,.0305);ink.seen(g,w_.who,k_.ink,k_.coat,c.dots[0],s.t*(hi?3:1)+j);g.restore();
        });
        const e=ink.sheet(ink.id(c)+'car'+end+res,[-.3,-4.35,CAR+.3,.2],res,()=>[{paint:p=>carriage(p,c,end),z:1/92,rough:4,soft:9,pool:.5,rim:.4,dir:'h',shade:.2}]);
        if(e)ink.lay(g,e);else{const body=c.deep(.17);box(g,body,0,-3.95,CAR,.7);box(g,body,0,-1.95,CAR,1.2);for(let j=0;j<9;j++)box(g,body,j?1.5+(j-1)*2.24+1.75:0,-3.3,j?j>7?CAR-18.93:.49:1.5,1.4)}
        g.restore();
      }
      const nose_=beside.to>0?beside.x+n*(CAR+.7)*q-.7*q:beside.x,m=g.createLinearGradient(nose_,0,nose_+beside.to*200,0);m.addColorStop(0,c.glow(.42));m.addColorStop(1,c.glow(0));
      cut(g,m,[[nose_,Y-1.6*q],[nose_+beside.to*200,Y-3*q],[nose_+beside.to*200,Y+4],[nose_,Y-1.1*q]]);
    }
    const hello=()=>hand&&s.t-hand.t<5?hand.x/k:C;
    function tunnel(g,c,p,a,b){
      const l=X_(p.x,1),r=X_(p.x+p.w,1);
      if(l>b+520||r<a-520)return;
      const wall=c.deep(.135),rock=c.deep(.1);
      // The cutting before it and after it.
      const slope=(x,d)=>cut(g,rock,[[x,-9],[x-d*46,H*.1],[x-d*120,H*.3+8*sin(p.bump)],[x-d*230,H*.47],[x-d*330,Y0-20],[x-d*470,B+9],[x,B+9]]);
      if(l<b+500&&l>a)slope(l,1);if(r>a-500&&r<b)slope(r,-1);
      const A=max(l,a),Z=min(r,b);if(Z<=A)return;
      box(g,wall,A,-9,Z-A,B+18);
      if(l>a-30&&l<b)box(g,c.deep(.17,4),l-5,-9,16,B+18);if(r<b+30&&r>a)box(g,c.deep(.17,4),r-11,-9,16,B+18);
      box(g,c.deep(.16,4),A,Y0+G*.42,Z-A,3);box(g,c.deep(.16,4),A,Y0+G*.5,Z-A,2);
      const first=floor((cam+(A-C)-p.x)/760);
      for(let i=max(0,first-1);i<p.w/760;i++){
        const X=X_(p.x+380+i*760,1);if(X<a-150||X>b+150||X<l+20||X>r-20)continue;
        const y=Y0-G*.62,n=34+80*v/V,m=g.createRadialGradient(0,0,0,0,0,1);m.addColorStop(0,c.glow(.75));m.addColorStop(1,c.glow(0));
        g.save();g.beginPath();g.rect(A,-9,Z-A,B+18);g.clip();g.translate(X,y);g.scale(n,34);g.fillStyle=m;g.fillRect(-1,-1,2,2);g.restore();g.fillStyle=c.lamp;g.beginPath();g.roundRect(X-6-12*v/V,y-2.6,12+24*v/V,5.2,2.6);g.fill();
      }
    }

    // ---------- Inside
    const goods={
      tea(g,c,o){
        const p=c.deep(.3,3.6);
        // Tea in a glass. It shows how the train is doing.
        const lean=clamp(push*.9,-4,4)+sin(s.t*3.1+o.p)*.35*v/V;
        const brew=c.dots.find((_,i)=>c.warm[i])||c.dots[0];cut(g,brew,[[-9.2,-28-lean],[9.2,-28+lean],[8.4,-1],[-8.4,-1]]);
        g.strokeStyle=c.lift(.14,3.8);g.lineWidth=1.3;g.beginPath();g.moveTo(-9.6,-35);g.lineTo(-8.6,-1);g.moveTo(9.6,-35);g.lineTo(8.6,-1);g.moveTo(-9.6,-35);g.lineTo(9.6,-35);g.stroke();line(g,c.deep(.2,4),.7,5,-34,14,-30);box(g,c.lift(.14,4),12,-31,5.4,6);
        g.strokeStyle=p;g.lineWidth=1.8;g.beginPath();g.moveTo(-9.4,-19);g.lineTo(9.4,-19);g.moveTo(-9,-8);g.lineTo(9,-8);for(const x of [-6,0,6]){g.moveTo(x,-19);g.lineTo(x*.94,-1)}g.stroke();g.beginPath();g.arc(12.6,-13,6,-PI*.5,PI*.5);g.stroke();box(g,p,-9.6,-2.4,19.2,3);
      },
      mug(g,c){const p=c.dots[0],q=c.lift(.15,3.8);g.strokeStyle=q;g.lineWidth=2.8;g.beginPath();g.arc(12,-12.5,6.6,-PI*.5,PI*.5);g.stroke();g.fillStyle=q;g.beginPath();g.roundRect(-12,-24,24,24,[0,0,3,3]);g.fill();box(g,p,-13,-25.5,26,2.6);g.fillStyle=p;g.beginPath();for(let i=0;i<10;i++){const e=-PI/2+i*PI/5,r=i%2?2:4.7;g.lineTo(cos(e)*r,-11.5+sin(e)*r)}g.fill()},
      notes(g,c,o){
        const p=c.lift(.13,4),d=c.deep(.24,3.8);cut(g,d,[[-34,1],[34,1],[31,-2.4],[-31,-2.4]]);cut(g,p,[[-31,-2],[-27,-10],[-1,-7.5],[0,-1.6]]);cut(g,p,[[31,-2],[27,-10],[1,-7.5],[0,-1.6]]);
        g.strokeStyle=c.deep(.17);g.lineWidth=.8;g.beginPath();for(let i=0;i<3;i++){g.moveTo(-25+i,-8+i*2);g.lineTo(-6,-6.400+i*1.7);if(i<2){g.moveTo(6,-6.4+i*1.7);g.lineTo(24-i*5,-8+i*2)}}g.stroke();
        g.save();g.translate(17,-9);g.rotate(-.42);box(g,c.dots[1%c.dots.length],-15,-1.500,27,3);cut(g,c.ink,[[-15,-1.5],[-19,0],[-15,1.5]]);g.restore();
      },
      fruit(g,c){const o=c.dots.find((_,i)=>c.warm[i])||c.dots[0];disc(g,o,-9,-9.4,9.8,9.4);disc(g,o,10,-8.6,9,8.6);const p=c.deep(.28,3.8);cut(g,p,[[-9,-18],[-5,-22.5],[1,-22],[-3,-18.500]]);line(g,p,1.5,-9,-17,-8.6,-20.500);disc(g,p,10,-16.6,1.1)},
      noodles(g,c){cut(g,c.dots[0],[[-13,-29],[13,-29],[10,0],[-10,0]]);cut(g,c.lift(.13,4),[[-12,-20],[12,-20],[11.200,-12.500],[-11.2,-12.5]]);cut(g,c.lift(.1,4),[[-14,-31],[14,-31],[13.600,-28],[-13.6,-28]]);cut(g,c.lift(.07,4),[[2,-31],[14,-31],[17,-38]]);line(g,c.deep(.28,3.8),2,-7,-30,-2,-39)},
      lamp(g,c){
        const p=c.deep(.3,3.6),m=g.createRadialGradient(0,-40,0,0,-40,62);m.addColorStop(0,c.glow(.62));m.addColorStop(1,c.glow(0));g.fillStyle=m;g.fillRect(-62,-102,124,104);
        box(g,p,-1.4,-34,2.8,33);disc(g,p,0,-1.5,10,2.8);cut(g,c.lamp,[[-9,-57],[9,-57],[17,-34],[-17,-34]]);box(g,c.dots[0],-17,-36.4,34,2.6);
      },
      vase(g,c,o){const p=c.deep(.27,3.8);g.fillStyle=p;g.beginPath();g.moveTo(-5,-21);g.bezierCurveTo(-13,-13,-11,-2,-7,0);g.lineTo(7,0);g.bezierCurveTo(11,-2,13,-13,5,-21);g.fill();const a=sin(s.t*1.1+o.p)*.04*(.4+v/V)+push*.012;g.save();g.translate(0,-20);g.rotate(a);line(g,p,1.6,0,0,3,-24);limb(g,p,[1.6,-9,.8],[10,-15,2.4]);for(let i=0;i<6;i++){const e=i*TAU/6;disc(g,c.dots[0],3+cos(e)*5,-26+sin(e)*5,4)}disc(g,c.lamp,3,-26,3.2);g.restore()},
      cat(g,c,o){
        // As long as four glasses are high. It breathes, and the tip of its tail dreams.
        const p=c.deep(.36,3.4),d=c.lift(.08,4),b=sin(s.t*1.3+o.p)*1.2,w=sin(s.t*.8+o.p);
        g.lineCap='round';g.strokeStyle=p;g.lineWidth=8.5;g.beginPath();g.moveTo(-50,-5);g.bezierCurveTo(-64,-2,-66,14,-60+w*2,26);g.quadraticCurveTo(-57+w*3,34,-52+w*5,35);g.stroke();
        g.fillStyle=p;g.beginPath();g.moveTo(-58,0);g.bezierCurveTo(-64,-30-b,-36,-50-b,-4,-45-b);g.bezierCurveTo(18,-42-b*.6,36,-34,46,-20);g.bezierCurveTo(56,-12,58,-4,54,0);g.closePath();g.fill();
        disc(g,p,40,-22,20,17.5,.12);cut(g,p,[[24,-31],[25.5,-49],[38,-37]]);cut(g,p,[[41,-38],[54,-48],[57,-29]]);
        g.strokeStyle=d;g.lineWidth=1.5;g.beginPath();g.moveTo(-50,-3);g.bezierCurveTo(-52,-24-b,-26,-30-b,-14,-12);g.moveTo(2,-3);g.quadraticCurveTo(10,-10,24,-8);
        g.moveTo(30,-21);g.quadraticCurveTo(33.5,-17.5,37,-21);g.moveTo(45,-20);g.quadraticCurveTo(48.5,-16.500,52,-20);g.moveTo(40,-14.500);g.quadraticCurveTo(41.500,-12.500,43,-14.300);g.moveTo(29,-13.500);g.lineTo(20,-12);g.moveTo(29,-11);g.lineTo(21,-8);g.stroke();disc(g,c.dots[0],41.500,-15.600,1.900,1.300);
      },
      ticket(g,c){g.save();g.rotate(-.05);box(g,c.lift(.14,4),-19,-3.6,38,4.2);box(g,c.dots[0],-19,-3.6,8,4.2);g.restore()}
    };
    // As in the old green carriages: a small table under the window, a bench on either side, and
    // somebody who looks out, reads or eats noodles. Further along there is one more table.
    const turns=['gaze','read','eat'],guest={act:pick(['gaze','gaze','read','eat']),was:'',t:rnd(26,46),n:1};
    function furnish(){
      const mix=a=>a.sort(()=>Math.random()-.5),wide={notes:36,cat:68,fruit:24};
      rooms=s.rooms().filter(r=>r.w>50).map(r=>({x:r.x/k,y:r.y/k,w:r.w/k,h:r.h/k,low:r.y+r.h>s.h-6,on:[]}));
      // You sit where there are the fewest words.
      const words=r=>{const v=[...s.views].find(v=>abs(v.x/k-r.x)<4&&abs(v.y/k-r.y)<4);return v?(v.host.querySelector('.lib-body')?.textContent.trim().length||0)/r.w:9},low=rooms.filter(r=>r.low&&(r.h*k>230||s.h<300)).map(r=>[words(r),r]).sort((a,b)=>a[0]-b[0]).map(q=>q[1]);
      if(!low.length)return;
      const lay=(r,at,e,half)=>{const x=r.x+clamp(r.w*at,half*e+10,r.w-half*e-10);r.table={x,e,half};return x},put=(r,what,x)=>r.on.push({what,x,e:r.table.e,p:rnd(TAU)});
      const seat=low[0],far=mix(['cat','lamp','vase','mug']),rest=low.slice(1).sort((a,b)=>abs(b.x-seat.x)-abs(a.x-seat.x)),size=r=>clamp(min(G/112,r.w/400),.62,1.35);
      seat.who='you';
      {const e=clamp(min(G/112,seat.w/492),.6,1.35),x=lay(seat,seat.w>760?.3:.5,e,90);put(seat,'tea',x+58*e);put(seat,'fruit',x+(seat.w>240?13:-30)*e);seat.sits=seat.w>300&&seat.h>330}
      if(!rest.length&&seat.w>900){seat.on.push({what:far[0],x:seat.x+seat.w*.8,e:size(seat),p:rnd(TAU)});seat.more={x:seat.x+seat.w*.8,e:size(seat),half:84}}
      for(const [r,what] of [[rest[0],far[0]],[rest.length>2?rest[2]:null,far[1]]])if(r){const e=size(r),q=what==='cat'&&r.w<200?'mug':what,x=lay(r,pick([.3,.7]),e,84);put(r,q,x+(q==='cat'?4:rnd(-34,34))*e)}
      if(rest.length>1)rest[0].who='nap';
    }
    const window_=()=>{const m=max(9,W*.034),y=clamp(H*.045,12,40);return [m,y,W-m*2,B-9-y,clamp(min(W,H)*.075,16,46)]};
    function interior(g,c,view,white,dim){
      const r={x:view.x/k,y:view.y/k,w:view.w/k,h:view.h/k},who=rooms.find(q=>abs(q.x-r.x)<2&&q.low)?.who;
      // Dark glass is a mirror: the lamp of the compartment and somebody who looks out.
      const p=plan.find(p=>p.type==='tunnel'&&X_(p.x,1)<r.x+r.w&&X_(p.x+p.w,1)>r.x);
      if(p&&who&&r.w>150){
        const l=X_(p.x,1),z=X_(p.x+p.w,1),m=r.x+r.w*.62,seen=clamp((m-l)/160)*clamp((z-m)/160);
        if(seen>.01){
          const A=g.globalAlpha,sway=sin(s.t*1.9)*.8*v/V,e=min(1.5,r.w/330,G/92);g.globalAlpha=A*seen;
          g.save();g.beginPath();g.rect(r.x-2,r.y,r.w+4,B-r.y);g.clip();
          const q=g.createRadialGradient(m-120*e,B-150*e,0,m-120*e,B-150*e,150*e);q.addColorStop(0,c.glow(.42));q.addColorStop(1,c.glow(0));g.fillStyle=q;g.fillRect(m-270*e,B-300*e,300*e,300*e);
          g.translate(m+sway,B+4);g.scale(e,e);
          // Only a little lighter than the wall of the tunnel. That is you, and further along
          // somebody sleeps.
          const tone=n=>c.deep(c.night?.135+n:.135-n,4.4);
          {
            const nap=who==='nap',b=sin(s.t*(nap?1:.5)+1)*1.1,coat=tone(.036),skin=tone(.062),hair=tone(-.045);
            g.fillStyle=tone(.018);g.beginPath();g.roundRect(-52,-126,108,140,[26,26,0,0]);g.fill();
            g.fillStyle=coat;g.beginPath();g.moveTo(-50,12);g.bezierCurveTo(-52,-30,-44,-47+b,-14,-53+b);g.lineTo(18,-53+b);g.bezierCurveTo(48,-47+b,56,-30,54,12);g.fill();
            g.save();g.translate(2,-56+b);g.rotate(nap?.3:-.05);
            if(!nap){g.fillStyle=hair;g.beginPath();g.roundRect(-23,-56,46,55,[23,23,9,9]);g.fill();disc(g,hair,3,-60,9.5,8.5)}
            g.fillStyle=skin;g.beginPath();g.roundRect(-7,-14,14,20,6);g.fill();g.beginPath();g.ellipse(0,-29,16,19.500,0,0,TAU);g.fill();
            g.fillStyle=hair;g.beginPath();if(nap){g.moveTo(-17,-30);g.bezierCurveTo(-21,-60,22,-60,17,-31);g.quadraticCurveTo(9,-42,-3,-41);g.quadraticCurveTo(-12,-40,-17,-30)}else{g.moveTo(-17,-24);g.bezierCurveTo(-19,-54,19,-54,17,-24);g.quadraticCurveTo(14,-39,2,-42);g.quadraticCurveTo(-13,-40,-17,-24)}g.fill();
            g.strokeStyle=hair;g.lineWidth=1.5;g.beginPath();for(const X of [-6.500,6.5])if(nap){g.moveTo(X+2.8,-28);g.arc(X,-28,2.8,0,PI)}else{g.moveTo(X+1.2,-28);g.arc(X,-28,1.2,0,TAU)}g.stroke();
            g.restore();
            if(!nap){
              // A cup in both hands.
              limb(g,coat,[-40,-22,10],[-30,2,9],[-10,-8,6.5]);limb(g,coat,[46,-22,10],[36,2,9],[14,-8,6.500]);g.fillStyle=tone(.075);g.beginPath();g.roundRect(-9,-25,21,23,3);g.fill();disc(g,skin,-9,-10,5.5);disc(g,skin,12,-10,5.5);
            }
          }
          g.restore();g.globalAlpha=A;
        }
      }
      // One window for the whole desk. It keeps its place and its size, wherever the panes meet.
      {const [x,y,w_,h,R]=window_(),A=g.globalAlpha,rim=()=>{g.beginPath();g.roundRect(x,y,w_,h,R)};
        const wall=()=>{g.beginPath();g.rect(r.x-4,r.y-4,r.w+8,min(B,r.y+r.h+4)-r.y+4);g.roundRect(x,y,w_,h,R)};
        wall();g.fillStyle=c.deep(.085);g.fill('evenodd');wall();g.globalAlpha=A*.4;g.fillStyle=ink.wash(g,c);g.fill('evenodd');g.globalAlpha=A;
        rim();g.strokeStyle=c.deep(.17,4);g.lineWidth=4.600;g.stroke();g.beginPath();g.roundRect(x-3.4,y-3.4,w_+6.800,h+6.800,R+3.400);g.strokeStyle=c.lift(.07,4.2);g.lineWidth=1.600;g.stroke()}
      if(view.y+view.h<=s.h-6)return;
      // Snow settles along the foot of the glass, higher towards the two ends.
      if(sky.cover>.02){const [x,y,w_,h,R]=window_(),A=g.globalAlpha,F=y+h-2,l=max(r.x-2,x+2),z=min(r.x+r.w+12,x+w_-2);if(z>l){g.globalAlpha=A*.9;g.fillStyle=white;g.beginPath();for(let X=l;X<=z;X+=6){const e=min(X-x,x+w_-X)/110,q=e*110<R?R-sqrt(max(0,R*R-(R-e*110)**2)):0;g.lineTo(X,F-q-sky.cover*(5+3*wave[1](X/92)+2*wave[2](X/37)+(e<1?26*(1-e)**2:0)))}for(let X=z;X>=l;X-=6){const e=min(X-x,x+w_-X);g.lineTo(X,F-(e<R?R-sqrt(max(0,R*R-(R-e)**2)):0))}g.fill();g.globalAlpha=A}}
      // The table runs on from one end to the other.
      box(g,c.lift(.05,4.4),r.x-2,B-1.6,r.w+4,2.4);box(g,c.deep(.18,4),r.x-2,B+.8,r.w+4,6);box(g,c.deep(.135),r.x-2,B+6.8,r.w+4,H-B);
    }
    // ---------- The table, the benches and the one who sits there. A glass is 35 high.
    const board=(g,c,{x,e,half})=>{
      const n=half*e,y=B+3,h=13*e;
      cut(g,c.deep(.2,4.4),[[x-n*.94,y+h],[x+n*.94,y+h],[x+n*.62,H+4],[x-n*.62,H+4]]);
      ink.stroke(g,c.deep(.24,4),[[x,y+h,4*e],[x-1,(y+h+H)/2,3.400*e],[x,H+6,3.400*e]]);
      cut(g,c.lift(.045,4.6),[[x-n+3*e,y],[x+n-3*e,y],[x+n+6*e,y+h],[x-n-6*e,y+h]]);
      g.fillStyle=c.lift(.13,4.2);g.beginPath();g.roundRect(x-n-8*e,y+h-1,n*2+16*e,5*e,2.4*e);g.fill();g.fillStyle=c.deep(.16,4.4);g.fillRect(x-n-5*e,y+h+1.700*e,n*2+10*e,1);
    };
    const PEOPLE={
      // Everything looks to the right; the edge of the table is at 0.
      trunk:'-84,64* -88,14 -86,-34 -80,-66 -66,-86 -50,-93 -36,-90 -24,-76 -17,-46 -14,-12 -10,64*',
      gaze(g,k){
        // From behind: chin in hand, far away.
        ink.sh(g,k.coat,'-86,64* -92,10 -88,-36 -78,-68 -58,-84 -38,-85 -20,-74 -10,-48 -6,-10 0,64*');ink.sh(g,k.b,'-60,-88 -44,-93 -26,-88 -20,-79 -32,-72 -48,-71 -62,-78');
        ink.sh(g,k.ink,'-54,-84 -53,-98 -35,-98 -33,-84');disc(g,k.ink,-42,-117,20,22.500,.12);ink.sh(g,k.ink,'-30,-128 -20,-118 -18.500,-108 -21,-99 -29,-95 -38,-98');disc(g,k.ink,-54,-134,10.500,9.500);
        ink.sh(g,k.arm,'-22,-70 -8,-46 6,-16 22,-3* 30,-9 20,-22 10,-44 -4,-70 -14,-80');ink.sh(g,k.arm,'28,-2* 14,-3* 8,-14 0,-46 -10,-84* -2,-88 8,-60 20,-26 30,-10');ink.sh(g,k.ink,'-11,-82 -16,-94 -20,-102 -13,-104 -4,-97 -1,-87');
      },
      read(g,k){
        ink.sh(g,k.coat,PEOPLE.trunk);ink.head(g,k.ink,-44,-88,2.900,.42,'bun');ink.sh(g,k.b,'-62,-92 -44,-97 -28,-90 -25,-81 -40,-76 -58,-80');
        ink.sh(g,k.arm,'-52,-80 -40,-50 -22,-22 6,-13 26,-20* 28,-28 8,-26 -10,-36 -24,-60 -34,-80');ink.sh(g,k.ink,'22,-20 34,-24 37,-31 28,-32 21,-28');
        ink.sh(g,k.lift,'10,-20* 36,-14* 42,-54* 15,-61*');ink.sh(g,k.a,'36,-14* 40,-13* 46,-53* 42,-54*');
      },
      eat(g,k){
        ink.sh(g,k.coat,PEOPLE.trunk);ink.head(g,k.ink,-42,-88,2.900,.3,'short');ink.sh(g,k.b,'-60,-92 -42,-97 -26,-90 -23,-81 -38,-76 -56,-80');
        ink.sh(g,k.arm,'-54,-78 -44,-44 -24,-14 4,-6* 14,-10 6,-20 -14,-30 -28,-56 -36,-78');
      }
    };
    function sitter(g,c,r,view){
      // Nobody sits before the words: whoever is there gets up when you write that far.
      const T=r.table,e=T.e,free=view.y+ink.words(view)<(B-170*e)*k,n=view.sits=clamp((view.sits??(free?1:0))+(free?.03:-.05));
      const A=g.globalAlpha,left=T.x-T.half*e,right=T.x+T.half*e;
      g.globalAlpha=A*(.35+.65*n);
      for(const [x,d] of [[left,1],[right,-1]]){
        g.save();g.translate(x,B+4);g.scale(e*d,e);
        const bench=()=>[
          {paint:p=>{const b=c.deep(.15,4.6),d=c.deep(.22,4.4);
            ink.sh(p,d,'-104,22* -30,20 -14,24 -10,36 -16,48* -104,50*');ink.sh(p,b,'-104,14* -34,12 -16,16 -13,27 -20,33* -104,34*');
            ink.sh(p,b,'-150,80* -147,-30 -144,-84 -136,-104 -120,-111 -104,-105 -96,-88 -92,-30 -90,80*');ink.sh(p,d,'-150,80* -147,-30 -144,-84 -137,-103 -132,-107 -135,-84 -138,-30 -139,80*')},z:.62,rough:1.800,soft:9,pool:.34,rim:.3,shade:.08},
          // A white cloth where the head rests, with the stripe of the railway.
          {paint:p=>{ink.sh(p,c.lift(.12,4.4),'-148.500,-58* -146.500,-86 -138,-107 -120,-115 -103,-108.500 -94,-89 -91.500,-57* -100,-54 -109,-57.500 -118,-54.500 -127,-58 -138,-55*');ink.ln(p,c.dots[1%c.dots.length],2.600,'-147,-66 -120,-64.500 -93,-65.500')},z:.62,rough:.8,soft:7,pool:.16,rim:.2,shade:.05}],q=ink.sheet(ink.id(c)+'bench',[-158,-124,8,76],1.600,bench);
        if(q)ink.lay(g,q);else for(const {paint} of bench())paint(g);g.restore();
      }
      g.globalAlpha=A;board(g,c,T);
      if(n<=0||!r.sits)return;
      const one=(act,a)=>{
        if(a<=.01||!act)return;const kk=ink.colours(c,true),b=sin(s.t*.8)*.8,sway=sin(s.t*1.9)*.5*v/V;
        g.save();g.globalAlpha=A*n*a;g.translate(left+sway,B+7);g.scale(e,e*(1+b*.004));
        const q=ink.sheet(kk.id+'guest'+act,[-104,-162,56,68],1.700,()=>[
          // A breath of light around whoever sits here, so that nobody outside runs into him.
          {paint:p=>{const m=c.night?c.deep(.13,4.2):c.deep(.07),o={ink:m,coat:m,arm:m,a:m,b:m,lift:m,lamp:m};for(const [x,y] of [[-4,-2],[4,-2],[0,-4.500],[3,2],[-3,2]]){p.save();p.translate(x,y);PEOPLE[act](p,o);p.restore()}},alpha:.8,z:.62,rough:2,soft:9,pool:.2,rim:0,shade:0,dry:(x,y)=>.6*clamp((y+30)/60)},
          {paint:p=>PEOPLE[act](p,kk),z:.62,rough:3,soft:10,pool:.24,rim:.35,shade:.1,dry:(x,y)=>.5*clamp((y-6)/60)}]);
        if(q)ink.lay(g,q);else PEOPLE[act](g,kk);
        if(act==='eat'){
          // The cup, and what goes up and down between it and him.
          const u=max(0,sin(s.t*.9))**.7,hx=lerp(22,-4,u),hy=lerp(-50,-86,u),tx=lerp(34,-19,u),ty=lerp(-27,-99,u);
          g.save();g.translate(37,4);goods.noodles(g,c,{open:1});g.restore();
          if(u>.12){g.strokeStyle=c.lamp;g.lineWidth=1.300;g.beginPath();for(let i=0;i<4;i++){g.moveTo(tx+i*1.800-2,ty);g.quadraticCurveTo(tx+i*1.800+3*u,(ty-27)/2,lerp(34,30,u)+i*2.400,-26)}g.globalAlpha*=.9;g.stroke();g.globalAlpha=A*n*a}
          limb(g,kk.arm,[-38,-74,9],[-14,-44+u*4,7],[hx-4,hy+5,5]);disc(g,kk.ink,hx,hy,5.400,4.800);line(g,kk.ink,1.700,hx-7,hy-6,tx,ty);line(g,kk.ink,1.700,hx-3,hy-9,tx+3.500,ty+.6);
        }
        if(act==='gaze'){g.save();g.translate(47,3);goods.notes(g,c,{});g.restore()}
        g.restore();
      };
      one(guest.was,1-guest.n);one(guest.act,guest.n);
    }
    function table(g,c,view){
      const a=view.x/k,b=(view.x+view.w)/k,jolt=max(0,sin(cam/420*TAU))**40*v/V;
      for(const r of rooms)if(r.table&&r.table.x>a-4&&r.table.x<b+4){if(r.who==='you'&&r.w>300)sitter(g,c,r,view)}
      for(const r of rooms)for(const T of [r.who==='you'&&r.w>300?null:r.table,r.more])if(T&&T.x+T.half*T.e>a-20&&T.x-T.half*T.e<b+20)board(g,c,T);
      for(const r of rooms)for(const o of r.on){
        if(o.x<a-20||o.x>b+20)continue;
        g.save();g.translate(o.x,B+12*o.e-jolt*1.1);g.scale(o.e,o.e);goods[o.what](g,c,o);g.restore();
      }
      const A=g.globalAlpha;g.fillStyle=c.lift(.1,4);
      for(const q of steam){if(q.x<a||q.x>b)continue;g.globalAlpha=A*.6*sin(PI*clamp(q.t/q.l));g.beginPath();g.arc(q.x,q.y,q.r,0,TAU);g.fill()}
      g.globalAlpha=A;
    }

    // ---------- Time
    function crowd(p,dt){
      const here=stop===p,late=p.done||here&&stopAt>p.stay-3.6;
      for(const q of p.people){
        q.walk=false;q.open=wet()&&!['chief','kid','hug','sit'].includes(q.look);
        // Whoever is pointed at waves, and so does the one who stays behind.
        const X=X_(p.x+q.x,q.f)*k,Y=(flat(q.f)-M*u*q.f*.55)*k;
        if(hand&&s.t-hand.t<1.2&&abs(hand.x-X)<34*k&&abs(hand.y-Y)<80*k&&!['chief','hug','sit'].includes(q.look))q.hi=2.2;
        q.hi=max(0,q.hi-dt);if(q.state==='stay'&&late)q.hi=max(q.hi,.3);
        if(q.state==='chief'){q.salute=late;continue}
        if(q.state==='hug'&&here&&stopAt>q.go){
          // One of them has to go.
          q.state='gone';q.f=min(q.f,.84);p.people.push(traveller({x:q.x+9,f:q.f+.01,look:'wind',with:'case',does:'',state:'wait',a:.01,go:stopAt+.7,to:1,tall:1}),traveller({x:q.x-12,f:q.f,look:'pony',with:'',does:'',state:'stay',a:.01,to:1,tall:.98}));continue;
        }
        if(q.a<1&&(q.state==='wait'||q.state==='stay'))q.a=min(1,q.a+dt*1.6);
        if(here&&q.state==='wait'&&stopAt>q.go){q.state='board';q.goal=q.x+rnd(-150,150);q.does=''}
        if(q.state==='board'){
          const far=abs(q.goal-q.x);q.walk=true;q.p+=dt*6.4;
          if(far>4){q.to=q.goal>q.x?1:-1;q.x+=q.to*min(62*dt,far)}
          q.f+=dt*.085;if(q.f>1.05)q.a-=dt*1.1;if(q.a<=0){q.a=0;q.state='in'}
        }
        if(q.state==='off'){q.a=min(1,q.a+dt*1.2);q.walk=true;q.p+=dt*6;if(q.f>q.deep)q.f-=dt*.09;else q.x+=q.to*58*dt;if(q.x<60||q.x>p.w-60)q.state='gone'}
        if(q.state==='gone')q.a=max(0,q.a-dt*1.500);
      }
      p.people=p.people.filter(q=>q.a>0||q.state!=='gone');
      if(here&&p.off>0&&stopAt>1.6+p.off*1.5){p.off--;p.people.push(traveller({x:p.w/2+rnd(-.42,.42)*W/.8,f:1.12,deep:rnd(.6,.78),state:'off',a:0,does:''}))}
    }
    function drive(dt){
      const here=hand&&s.t-hand.t<2.4&&hand.y>(Y0-60)*k&&hand.y<B*k,was=v;
      slow+=((here?.42:1)-slow)*clamp(dt*1.2);
      let to=V*slow;const acc=V/7.5;
      if(stop){
        stopAt+=dt;v=0;push+=(0-push)*clamp(dt*3);
        if(stopAt>stop.stay&&(!stop.people.some(q=>q.state==='board')||stopAt>stop.stay+9)){stop.done=true;stop=null}else return;
      }
      const next=plan.find(p=>p.type==='station'&&!p.done);
      if(next){
        const d=next.x+next.w/2-cam;
        if(d<-90)next.done=true;
        else{to=min(to,sqrt(max(0,2*acc*.8*d))+1.6);if(d<1.4){stop=next;stopAt=0;next.stay=rnd(13,17);v=0;return}}
      }
      v+=clamp(to-v,-acc*1.3*dt,acc*dt*.8);cam+=max(0,v)*dt;push+=((v-was)/dt*.16-push)*clamp(dt*2.4);
    }
    // On the road that runs beside the line for a while.
    function roads(dt){
      const n=max(w.town,w.field*.8);
      if(Math.random()<dt*(w.town*.3+w.field*.12)&&traffic.length<5&&n>.6){
        const type=w.town>.5?pick(['car','car','bus','bike']):pick(['bike','car','bike']),with_=Math.random()<.6,speed=(type==='bike'?.34:rnd(.72,1.24))*V;
        const from=with_&&speed>v*.95||!with_&&Math.random()<.0?-1:1;
        traffic.push({type,to:with_?1:-1,speed,x:from<0?-90:W+90,p:rnd(TAU),i:floor(rnd(4))});
      }
      for(const q of traffic)q.x+=(q.to*q.speed-v)*.3*dt;
      traffic=traffic.filter(q=>q.x>-140&&q.x<W+140);
      // The other train.
      if(beside){beside.x+=beside.speed*dt;const long_=beside.cars.length*(CAR+.7)*u*.7;if(beside.speed>0?beside.x>W+240:beside.x+long_<-240)beside=null}
      else if((meet-=dt)<0){
        meet=rnd(90,150);
        const clear=!plan.some(p=>p.type!=='rail'&&p.x-cam<V*30+W&&p.x+p.w-cam>-W);
        if(clear&&!stop&&w.coast<.05)join();else meet=9;
      }
    }
    function join(to=pick([-1,1])){
      const n=clamp(floor(W/(CAR*u*.7))+1,2,3),long_=n*(CAR+.7)*u*.7;
      beside={to:1,speed:to*rnd(120,150),x:to>0?-long_-220:W+220,cars:range(n,()=>range(8,i=>({x:1.5+i*2.24,on:Math.random()<.86,who:pick(['lean','read','child','pair','hat','tea','sleep','','',''])})))};
    }
    return {paint(v_){paint(v_)},
      begin(part){if(part>.3)night=.34},
      size(){
        k=clamp(s.h/800,.5,1.12)*clamp(s.w/560,.62,1);W=s.w/k;H=s.h/k;C=W/2;
        const sill=clamp(H*.075,34,58);B=H-sill;G=clamp(H*.2,92,166);Y0=B-G;u=G/EYE;
        for(const p of plan)if(p.type==='station'&&!p.done&&p!==stop&&p.x>cam+W)p.w=W/.5+500;
        extend();weigh();for(const r of [...Object.values(deepRows).flatMap(r=>Object.values(r.of)),...Object.values(nearRows)]){r.list=[];r.next=null}populate();furnish();seated=false;
        stars=range(clamp(floor(s.w*s.h/16000),12,80),()=>({x:rnd(W),y:rnd(0,1)**1.2*(Y0-50),r:rnd(.7,1.5),p:rnd(TAU),f:rnd(.3,.8)}));
        clouds=range(clamp(floor(W/190),3,8),i=>({x:rnd(W*1.4),y:rnd(.06,.46)*H,r:rnd(30,64),f:rnd(.6,1.5),i:i/7,v:i%3}));
        glints=range(clamp(floor(W/11),26,120),()=>({u:Math.random(),d:rnd(0,1)**1.5,p:rnd(TAU),w:rnd(6,20)}));
        beads=range(clamp(floor(W*H/5200),40,230),()=>({x:rnd(W),y:rnd(B),r:rnd(0,1)**3*1.7+.7,p:Math.random()}));runs=[];
        flakes=range(clamp(floor(W*H/6200),50,200),()=>[rnd(W),rnd(H),rnd(.9,2.9),rnd(TAU)]);
        banks=range(6,()=>({x:rnd(W*1.5),d:rnd(-.1,.5),w:rnd(180,360),h:rnd(8,18),f:rnd(.03,.3)}));steam=[];
      },
      stir(x,y){hand={x,y,t:s.t}},point(x,y){hand={x,y,t:s.t}},
      step(dt){
        // The panes come a moment later than their places, and only they know their words.
        if(!seated&&[...s.views].length>=rooms.length){seated=true;furnish()}
        if(guest.n<1)guest.n=min(1,guest.n+dt/2.4);else if((guest.t-=dt)<0){guest.was=guest.act;guest.act=pick(turns.filter(q=>q!==guest.act));guest.n=0;guest.t=rnd(34,60)}
        ink.work();drive(dt);extend();weigh();populate();roads(dt);
        for(const p of plan)if(p.type==='station'&&abs(p.x+p.w/2-cam)<p.w+W*2)crowd(p,dt);
        night+=dt/430;if(night>1.2)night=0;
        if((look-=dt)<0){look=60;moon=window.deskMoon()}
        if((turn-=dt)<0)weather();
        for(const n of ['rain','snow','fog','cloud'])sky[n]+=clamp((want[n]||0)-sky[n],-dt*.09,dt*.09);
        sky.cover=clamp(sky.cover+dt*(sky.snow>.4?.028:-.011));
        const wind=v/V;
        // Rain on the glass: it hangs, lets go, and the wind of the train draws it backwards.
        if(sky.rain>.05&&runs.length<clamp(W/26,8,54)*sky.rain&&Math.random()<dt*(5+W/60))runs.push({x:rnd(W*1.12),y:rnd(-10,B*.86),r:rnd(1.3,2.7),p:rnd(TAU),trail:[],rest:rnd(.1,.9)});
        for(const q of runs){
          if((q.rest-=dt)>0)continue;
          const go=(22+q.r*24)*(.6+.4*sin(s.t*2.3+q.p));q.x-=go*wind*2.1*dt;q.y+=go*(1-.45*wind)*dt+sin(s.t*5+q.p)*.1;q.r-=dt*.16;
          const l=q.trail.at(-1);if(!l||hypot(l[0]-q.x,l[1]-q.y)>5)q.trail.push([q.x,q.y]);if(q.trail.length>11)q.trail.shift();
          if(Math.random()<dt*.22)q.rest=rnd(.2,.8);
        }
        runs=runs.filter(q=>q.r>.6&&q.x>-20&&q.y<B+9);
        for(const q of flakes){q[1]+=(17+q[2]*9)*dt;q[0]-=(5+(60+q[2]*46)*wind+sin(s.t*.8+q[3])*9)*dt;if(q[1]>B){q[1]-=B+9;q[0]=rnd(W)}if(q[0]<-6)q[0]+=W+12}
        for(const q of clouds){q.x-=(q.f*2+v*.012)*dt;if(q.x<-150){q.x=W+rnd(130,280);q.y=rnd(.06,.46)*H}}
        for(const q of banks){q.x-=(3+v*q.f)*dt;if(q.x<-q.w)q.x=W+q.w+rnd(120)}
        // Whatever is hot on the table.
        for(const r of rooms)for(const o of r.on)if(['tea','mug','noodles'].includes(o.what)&&Math.random()<dt*2.4)steam.push({x:o.x+rnd(-3,3),y:B-30*o.e,r:rnd(1.6,2.6),t:0,l:rnd(2.4,3.8),p:rnd(TAU)});
        for(const q of steam){q.t+=dt;q.y-=11*dt;q.x+=(sin(s.t*1.3+q.p+q.y*.06)*5-push*2)*dt;q.r+=dt*1.5}
        steam=steam.filter(q=>q.t<q.l);if(steam.length>90)steam.splice(0,steam.length-90);
      },
      draw(g,view){
        const {c}=view,show=ease(view.life/5),a=view.x/k-6,b=(view.x+view.w)/k+6,white=c.lift(.17,3.8);
        // Large bright windows are turned down where the letters are white.
        c.lit=view.dim?c.glow(.5):c.lamp;c.tight=view.h<230;
        {const end=view.y+ink.words(view);c.freeLow=end<(Y0-46)*k;c.freeHigh=end<(Y0-190)*k}
        g.scale(k,k);g.lineCap=g.lineJoin='round';g.globalAlpha=show;
        const shake=(sin(s.t*2.3)*.5+sin(s.t*5.1)*.25)*v/V;
        // Wide washes: darker along the ridge, thinner towards the foot, never quite even.
        const slope=(d,f,y,step,cap,top=null,end=top===null?B+9:Y0+16)=>{
          const o=cam*f,from=floor((a+o)/step)*step,go=close=>{g.beginPath();if(close)g.moveTo(from-o,end);let X=from;for(;X<=b+o+step;X+=step)g.lineTo(X-o,y(X)+(top===null?0:.9*sin(X*.31)*sin(X*.083)));if(close){g.lineTo(X-step-o,end);g.closePath()}},A=g.globalAlpha;
          go(true);if(top===null)g.fillStyle=c.deep(d);else{const m=g.createLinearGradient(0,top,0,Y0+6);m.addColorStop(0,c.deep(d*1.7));m.addColorStop(.75,c.deep(d*.8));m.addColorStop(1,c.deep(d*.6));g.fillStyle=m}g.fill();
          if(top!==null||f===1){g.globalAlpha=A*(top===null?.5:d<.04?.3:.38);g.fillStyle=ink.wash(g,c,-o,top||0);g.fill()}
          if(top!==null){go(false);g.globalAlpha=A*.5;g.strokeStyle=c.deep(d+.045);g.lineWidth=1.8;g.stroke()}
          if(cap&&sky.cover>.02){g.globalAlpha=A*sky.cover;go(false);g.strokeStyle=white;g.lineWidth=cap;g.stroke()}
          g.globalAlpha=A;
        };
        const mist=(y,h,n)=>{if(sky.fog<.02)return;const m=g.createLinearGradient(0,y-h,0,y+h*.6);m.addColorStop(0,c.veil(.03,0));m.addColorStop(.5,c.veil(.03,n*sky.fog));m.addColorStop(1,c.veil(.03,n*sky.fog));g.fillStyle=m;g.fillRect(a,y-h,b-a,B-y+h)};
        const stand=(q,x,y,f,tone)=>{metre=u*f;g.save();g.translate(x,y);g.scale(metre,metre);thing[q.t](g,c,q,tone,sky.cover,white);g.restore()};
        const far=(name,tone,lift=0)=>{const r=deepRows[name],o=cam*r.f;for(const kind of KINDS){if(w[kind]<.02)continue;g.globalAlpha=show*ease(w[kind]);for(const q of r.of[kind].list){const x=q.x-o;if(x<a-(q.t==='beacon'?460:150)||x>b+(q.t==='beacon'?460:60))continue;stand(q,x,ground(r.f)+(kind==='coast'?2:-lift*(mix('hill')>0?mix('hill')*.35:0))+3,r.f,tone)}}g.globalAlpha=show};

        g.save();g.translate(0,shake);
        // The sky.
        const up=night<1?clamp(sin(PI*night)*3):0,clear=1-sky.cloud*.92,n_=clamp(night);
        g.fillStyle=c.night?c.lift(.5,2):c.lift(.14,3);
        if(clear>.05)for(const q of stars){if(q.x<a||q.x>b)continue;g.globalAlpha=show*clear*(.8-.35*up*moon.lit)*(.62+.38*sin(s.t*q.f+q.p));g.beginPath();g.arc(q.x,q.y,q.r,0,TAU);g.fill()}
        const mr=clamp(W*.028,18,34)*(1.24-.24*clamp(sin(PI*n_)*2)),mx=W*(.09+.82*n_),my=Y0-10-(Y0-10-H*.17)*sin(PI*n_)**.72,low=1-clamp(sin(PI*n_)*2.4);
        if(night<1&&mx>a-90&&mx<b+90){
          g.globalAlpha=show*(1-sky.fog*.45);
          disc(g,c.veil(.07,.6*moon.lit*clear),mx,my,mr*1.7);
          window.deskMoon.draw(g,{shade:c.glow(.24),moon:c.moon,gold:c.moon,sea:c.veil(-.3,.17)},mx,my,mr,moon);
          if(low>.02){g.globalAlpha*=low*.6;const q=c.dots.find((_,i)=>c.warm[i])||c.lamp;g.save();window.deskMoon.draw(g,{shade:'transparent',moon:q,gold:q,sea:'transparent'},mx,my,mr,moon);g.restore()}
        }
        for(const q of clouds){
          const n=clamp((sky.cloud-q.i*.8)*3.4);if(n<=0||q.x<a-150||q.x>b+150)continue;
          g.globalAlpha=show*n*.9;g.save();g.translate(q.x,q.y);g.scale(q.r/52,q.r/52);ink.cloud(g,c,q,.04);g.restore();
        }
        g.globalAlpha=show;

        // The country.
        const peak=mix('peak')*G/140,rough=mix('rough'),hill=mix('hill')*G/140;
        slope(.032,.012,X=>Y0+2-max(0,peak*(1-rough*.5+rough*(.72*wave[0](X/190)+.34*wave[1](X/71)))),8,2.4,Y0-peak*1.25-4);
        mist(Y0-40,90,.4);
        slope(.05,.045,X=>Y0+3-hill*(.8+.5*wave[1](X/240)+.16*wave[2](X/66)),9,2.2,Y0-max(8,hill*1.4));
        far('far',.062,1);mist(Y0-6,54,.42);
        slope(.062,.1,X=>Y0+3-2.4*wave[2](X/150),12,0);
        const water=[];
        if(w.coast>.01){
          // The land draws back and the sea comes up to the rails.
          const shore=X=>ground(.5*ease(w.coast))+4*wave[3]((X+cam*.4)/210)-4;
          g.beginPath();g.moveTo(a,Y0);for(let X=a;X<=b+12;X+=12)g.lineTo(X,shore(X));g.lineTo(b+12,Y0);g.closePath();g.fillStyle=c.deep(.066);g.fill();
          g.save();g.clip();shine(Y0,ground(.52),1);g.restore();
          const foam=2.2*sin(s.t*.55);g.strokeStyle=white;g.lineWidth=2.4;g.globalAlpha=show*w.coast*.85;g.beginPath();for(let X=a;X<=b+12;X+=12)g.lineTo(X,shore(X)+foam);g.stroke();g.lineWidth=1.2;g.globalAlpha*=.55;g.beginPath();for(let X=a;X<=b+12;X+=12)g.lineTo(X,shore(X)-9+foam*.4);g.stroke();g.globalAlpha=show;
        }
        if(w.valley>.01){
          // A river goes along with us.
          const y=X=>ground(.27)+5*wave[3]((X+cam*.27)/260),n=9*ease(w.valley);
          g.beginPath();for(let X=a;X<=b+14;X+=14)g.lineTo(X,y(X)-n);for(let X=b+14;X>=a;X-=14)g.lineTo(X,y(X)+n*1.2);g.closePath();g.fillStyle=c.lift(.03,4.4);g.fill();g.save();g.clip();shine(ground(.18),ground(.36),w.valley*.9);g.restore();
        }
        function shine(y0,y1,n){
          g.fillStyle=c.lift(.06,4);
          for(const q of glints){const y=y0+3+q.d*(y1-y0),f=.02+q.d*.42,x=((q.u*W*1.4-cam*f)%(W*1.4)+W*1.4)%(W*1.4)-W*.2;if(x<a-20||x>b)continue;g.globalAlpha=show*n*max(0,sin(s.t*.8+q.p))*.85;g.fillRect(x,y,q.w*(.5+q.d),.8+q.d)}
          if(night<1&&moon.lit>.03&&clear>.1){g.fillStyle=c.moon;for(let i=0;i<13;i++){const e=i/13,y=y0+2+e*e*(y1-y0),h=mr*(.5+e*1.3)*(.55+.45*sin(s.t*1.3+i*1.9)),x=mx+sin(s.t*.7+i*2.4)*mr*.25*(1+e);if(x+h<a||x-h>b)continue;g.globalAlpha=show*n*clear*(.25+.6*moon.lit)*(1-e*.5);g.fillRect(x-h,y,h*2,1.1+e*1.8)}}
          g.globalAlpha=show;
        }
        if(w.field>.01){
          // Rice fields under water, and the sky in them.
          const A=show*ease(w.field),each=1050;
          g.beginPath();
          for(const [f1,f2] of [[.07,.115],[.13,.2],[.36,.47],[.5,.68]]){
            const first=floor((cam+(a-C)/f1)/each)-1,last=(cam+(b-C)/f1)/each+1;
            for(let i=first;i<=last;i++){const x=i*each+(f1*700%each),l=x+42,r=x+each-42-(i*7919%5+5)%5*34;g.moveTo(X_(l,f1),ground(f1));g.lineTo(X_(r,f1),ground(f1));g.lineTo(X_(r,f2),ground(f2));g.lineTo(X_(l,f2),ground(f2));g.closePath()}
          }
          g.globalAlpha=A;g.fillStyle=c.lift(.028,4.4);g.fill();g.save();g.clip();shine(Y0,ground(.7),w.field);g.restore();g.globalAlpha=show;
        }
        far('field',.085);
        mist(ground(.14),46,.34);
        // The road, with whoever is on it.
        const road=max(w.town,w.field*.8);
        if(road>.02){
          g.globalAlpha=show*ease(road);box(g,c.lift(.012,4.4),a,ground(.27),b-a,ground(.33)-ground(.27));
          if(w.town>.02){g.globalAlpha=show*ease(w.town);const f=.27,each=560;for(let i=floor((cam+(a-C)/f)/each);i<=(cam+(b-C)/f)/each+1;i++){const x=X_(i*each,f),q=u*f,y=ground(f);box(g,c.deep(.17,4),x-.8,y-6*q,1.6,6*q);box(g,c.deep(.17,4),x-.8,y-6*q,9,1.4);const m=g.createRadialGradient(x+8,y-5.8*q,0,x+8,y-5.8*q,20);m.addColorStop(0,c.glow(.7));m.addColorStop(1,c.glow(0));g.fillStyle=m;g.fillRect(x-12,y-5.8*q-20,40,40);disc(g,c.lamp,x+8,y-5.8*q,2)}}
          g.globalAlpha=show*ease(road);for(const q of traffic)if(q.x>a-70&&q.x<b+70)vehicle(q);
          g.globalAlpha=show;
        }
        function vehicle(q){
          const e=u*.3;g.save();g.translate(q.x,ground(.312));g.scale(q.to*e,e);const paper=[c.deep(.24,3.8),c.dots[0],c.deep(.17,4),c.dots[1%c.dots.length]][q.i];
          const beam=(x,y,l)=>{const m=g.createLinearGradient(x,0,x+l,0);m.addColorStop(0,c.glow(.6));m.addColorStop(1,c.glow(0));cut(g,m,[[x,y-.12],[x+l,y-.8],[x+l,y+.7],[x,y+.12]]);disc(g,c.lamp,x,y,.13)};
          if(q.type==='car'){beam(2.05,-.68,6);cut(g,paper,[[-2.1,-.3],[-2.1,-.95],[-1.3,-1.02],[-.8,-1.55],[.6,-1.55],[1.2,-1],[2.1,-.86],[2.1,-.3]]);cut(g,c.lamp,[[-.95,-1.02],[-.65,-1.42],[-.12,-1.42],[-.12,-1.02]]);cut(g,c.lamp,[[.05,-1.02],[.05,-1.42],[.5,-1.42],[.92,-1.02]]);for(const x of [-1.25,1.25])disc(g,c.ink,x,-.32,.34)}
          if(q.type==='bus'){beam(4.5,-.8,7);g.fillStyle=paper;g.beginPath();g.roundRect(-4.6,-3,9.2,2.65,.3);g.fill();for(let i=0;i<6;i++)box(g,c.lamp,-4.2+i*1.42,-2.6,1.16,.95);for(const i of [1,3,4]){disc(g,c.ink,-3.6+i*1.42,-1.98,.2);box(g,c.ink,-3.9+i*1.42,-1.8,.6,.16)}for(const x of [-2.8,2.8])disc(g,c.ink,x,-.42,.44)}
          if(q.type==='bike'){beam(.8,-.95,4.4);g.strokeStyle=c.ink;g.lineWidth=.07;for(const x of [-.55,.55]){g.beginPath();g.arc(x,-.34,.33,0,TAU);g.stroke()}line(g,paper,.08,-.55,-.34,-.16,-.86,.4,-.86,0,-.34,-.55,-.34);const n=s.t*4+q.p;limb(g,c.ink,[-.2,-.95,.1],[.1+cos(n)*.08,-.62+sin(n)*.05,.07],[.02+cos(n)*.14,-.24+sin(n)*.14,.05]);limb(g,paper,[-.2,-.98,.15],[.1,-1.46,.13]);limb(g,c.ink,[.1,-1.4,.06],[.46,-1.05,.05]);disc(g,c.ink,.24,-1.72,.15,.17)}
          g.restore();
        }
        slope(.078,.34,X=>ground(.36+.16*ease(w.coast)+.34*ease(w.field))-3*wave[3](X/170),12,1.6);
        const plat=plan.filter(p=>p.type==='station'),near_=nearRows.near;
        for(const p of plan)if(p.type==='crossing'&&X_(p.x+p.w,1.4)>a-300&&X_(p.x,.03)<b+300&&abs(p.x-cam)<W*2.4)crossing(g,c,p,a,b);
        for(const q of near_.list){const x=X_(q.x,near_.f);if(x>a-230&&x<b+90)stand(q,x,ground(near_.f)+2,near_.f,.098)}
        mist(ground(.5),40,.28);
        if(beside)neighbour(g,c,a,b);
        if(sky.fog>.02)for(const q of banks){if(q.x+q.w<a||q.x-q.w>b)continue;g.globalAlpha=show*sky.fog*.55;disc(g,c.lift(.05),q.x,ground(q.d),q.w,q.h)}
        g.globalAlpha=show;
        // The bank of the line rushes by.
        slope(.112,1,X=>ground(.9)-4*wave[2](X/210)-2*wave[0](X/60),14,2.6);
        g.strokeStyle=c.deep(.145);g.lineWidth=1.5;g.beginPath();for(let i=0;i<4;i++){const f=1.05+i*.13,each=430,y=ground(.94+i*.022);for(let j=floor((cam+(a-C)/f)/each);j<=(cam+(b-C)/f)/each+1;j++){const x=X_(j*each+i*171,f),l=(26+46*v/V)*(1+(j*31%7+7)%7/9);g.moveTo(x,y);g.lineTo(x+l,y)}}g.stroke();
        for(const p of plat)platform(g,c,p,a,b,white,view.dim);
        for(const p of plan)if(p.type==='rail'){
          // A low bridge: only its railing shows.
          const f=.93,l=max(a,X_(p.x,f)),r=min(b,X_(p.x+p.w,f));if(r<=l)continue;const y=ground(f),t=c.deep(.17,4);box(g,t,l,y-1.02*u*f,r-l,3.4);box(g,t,l,y-.55*u*f,r-l,2);box(g,t,l,y-6,r-l,8);
          for(let i=0;i<=p.w/210;i++){const x=X_(p.x+i*210,f);if(x>a-4&&x<b+4)box(g,t,x-1.8,y-1.02*u*f,3.6,1.02*u*f)}
        }
        // Poles, and the wires that go up and down between them.
        const F=.86,each=640,top=ground(F)-7.4*u*F,free=x=>!plan.some(p=>p.type!=='rail'&&p.type!=='crossing'&&x>p.x-90&&x<p.x+p.w+90),first=floor((cam+(a-C)/F)/each)-1,last=(cam+(b-C)/F)/each+1,q_=c.deep(.082);
        g.strokeStyle=c.deep(.07);g.lineWidth=1;
        for(let i=first;i<=last;i++){
          const at=i*each+90,x=X_(at,F),x2=X_(at+each,F),A=1-.8*w.forest;g.globalAlpha=show*A;if(!free(at))continue;
          if(x>a-30&&x<b+30){box(g,q_,x-2.6,top-8,5.2,ground(F)-top+12);box(g,q_,x-25,top+3,50,3.6);box(g,q_,x-18,top+20,36,3)}
          if(free(at+each)){g.beginPath();for(const [d,y] of [[-22,3],[22,3],[-15,20]]){g.moveTo(x+d,top+y);g.quadraticCurveTo((x+x2)/2+d,top+y+66,x2+d,top+y)}g.stroke()}
        }
        g.globalAlpha=show;
        for(const q of nearRows.side.list){const x=X_(q.x,1);if(x>a-90&&x<b+90)stand(q,x,q.t==='trunk'?B+4:ground(1.02),1,q.t==='bush'?.135:.15)}
        for(const p of plan)if(p.type==='tunnel')tunnel(g,c,p,a,b);
        // What falls outside.
        const outside=x=>!plan.some(p=>p.type==='tunnel'&&x>X_(p.x,1)&&x<X_(p.x+p.w,1));
        if(sky.snow>.02){g.globalAlpha=show*sky.snow*.95;g.fillStyle=view.dim?c.lift(.34,2.6):c.lift(.17,3.4);g.beginPath();for(const [x,y,r] of flakes)if(x>a&&x<b&&outside(x)){const l=r*2.2*v/V;g.moveTo(x+r,y);g.ellipse(x,y,r+l*.6,r*(1-.16*v/V),.12*v/V,0,TAU)}g.fill()}
        g.restore();
        // And on the glass.
        if(sky.rain>.02){
          const wetness=view.dim?c.lift(.26,3.2):c.lift(.13,3.6);g.fillStyle=wetness;g.strokeStyle=wetness;g.globalAlpha=show*sky.rain*.8;g.beginPath();
          for(const q of beads)if(q.x>a&&q.x<b&&q.p<sky.rain){g.moveTo(q.x+q.r,q.y);g.arc(q.x,q.y,q.r,0,TAU)}g.fill();
          for(const q of runs){if(q.x<a-60||q.x>b+60)continue;g.globalAlpha=show*sky.rain*.38;if(q.trail.length>1){g.lineWidth=q.r*.7;g.beginPath();for(const [x,y] of q.trail)g.lineTo(x,y);g.lineTo(q.x,q.y);g.stroke()}g.globalAlpha=show*sky.rain;disc(g,wetness,q.x,q.y,q.r*1.15,q.r*1.35)}
        }
        g.globalAlpha=show;
        interior(g,c,view,white,view.dim);
        if(view.y+view.h>s.h-6)table(g,c,view);
      },
      test:{
        state:()=>({v,cam,slow,kind:legAt(cam).kind,sky:{...sky},want:want.type,stop:stop?.name||'',next:plan.find(p=>p.type==='station'&&!p.done)?.name,people:stop?.people.map(q=>q.state)||[],hi:stop?.people.filter(q=>q.hi>0).length||0,spots:stop?.people.map(q=>[X_(stop.x+q.x,q.f)*k,(flat(q.f)-M*u*q.f*.55)*k,q.state])||[],night,moon:{...moon,x:(.09+.82*clamp(night))*s.w,up:night<1},view:[Y0*k,B*k],guest:guest.act,window:window_().map(x=>Math.round(x*k)),goods:rooms.map(r=>r.on.map(o=>o.what)),you:rooms.findIndex(r=>r.who==='you'),beside:!!beside,tunnel:plan.some(p=>p.type==='tunnel'&&X_(p.x,1)<C&&X_(p.x+p.w,1)>C),kinds:legs.map(l=>l.kind),objects:Object.values(deepRows).reduce((n,r)=>n+Object.values(r.of).reduce((m,q)=>m+q.list.length,0),0)+nearRows.near.list.length+nearRows.side.list.length+steam.length+runs.length}),
        weather(t,now){dress(t);turn=NEVER;if(now){for(const n of ['rain','snow','fog','cloud'])sky[n]=want[n]||0;sky.cover=t==='snow'?1:0}},
        night(n,at){night=n;if(at)moon=window.deskMoon(at),look=NEVER},
        join,
        guest(act){Object.assign(guest,{act,was:'',n:1,t:NEVER})},
        // The middle of a stretch of country, or right before a feature of it.
        go(kind,feature,lead=0){
          for(let i=0;i<80;i++){
            const p=feature&&plan.find(p=>p.type===feature&&legAt(p.x+30).kind===kind&&!p.done&&p.x>cam-W);
            const l=legs.find(l=>l.kind===kind&&l.from>=cam-10);
            if(feature?p:l){cam=feature?p.x+p.w/2-(feature==='station'?560:0)-lead:l.from+(l.to-l.from)*.42-lead;break}
            cam+=5000;extend();
          }
          for(const p of plan)if(p.type==='station'&&p.x+p.w/2<cam-1)p.done=true;
          stop=null;beside=null;meet=NEVER;v=V;traffic=[];for(const r of [...Object.values(deepRows).flatMap(r=>Object.values(r.of)),...Object.values(nearRows)]){r.list=[];r.next=null}extend();weigh();populate();
        }
      }};
  }
  // Ink is soft: it does not need every pixel of a fine screen.
  set(seat,36,{get scale(){return Math.min(1.6,window.devicePixelRatio||1)}});
  window.deskSeason.add({seat});
})();
