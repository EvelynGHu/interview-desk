// 夜行列车: one long journey. The train stays in sight and the country goes by: valleys,
// fields, the coast, woods and towns in ever new order, with tunnels, bridges and stations
// where people get on and off. The weather has its own mind. The moon is the moon of the
// day; it rises behind the hills, crosses the page and sets.
// Everything is measured in units of the drawing, `k` pixels each, so a window may change
// its size without the train losing its way.
(()=>{
  'use strict';
  const {TAU,rnd,pick,clamp,ease,ripple}=window.deskSeason.kit;
  const {cut,disc,box,line,set,paint,lerp,range}=window.deskCut;
  const {sin,cos,abs,min,max,PI,floor,sqrt}=Math,people=window.deskInk;
  const V=56,NEVER=1e9;

  // Heights over the rails: how high each row of hills stands and how much it goes up and
  // down. `sea` lets the water up to the horizon.
  const lands={
    valley:{far:128,fr:58,mid:74,mr:27,near:24,nr:13,edge:31,sea:0},
    field:{far:50,fr:13,mid:35,mr:8,near:13,nr:5,edge:25,sea:0},
    coast:{far:12,fr:10,mid:-46,mr:6,near:-60,nr:4,edge:-14,sea:1},
    forest:{far:84,fr:28,mid:54,mr:13,near:19,nr:7,edge:33,sea:0},
    town:{far:60,fr:17,mid:33,mr:7,near:11,nr:3,edge:22,sea:0}
  };
  const stops={valley:['青石','松针','云脚','半山'],field:['十里','麦田','白杨','稻香'],coast:['听潮','白鹭','灯塔','南澳'],forest:['鹿鸣','雾里','林场','蘑菇溪'],town:['南塘','柳河','杏花','月牙桥']};

  function train(s){
    let k=1,W=600,H=500,D=400,C=300;
    let cam=0,v=V,slow=1,hand=null,stop=null,stopAt=0;
    let legs=[],plan=[],bag=[],cars=[],long=0,puffs=[],guard={p:120,to:1,wait:3};
    let stars=[],clouds=[],glints=[],drops=[],flakes=[],banks=[];
    let night=.015,moon=window.deskMoon(),look=60;
    const sky={rain:0,snow:0,fog:0,cloud:.12,cover:0};let want={cloud:.12},turn=rnd(46,64),kinds=[];
    const wave=[ripple(),ripple(),ripple()];
    const rows={mid:{f:.2,list:[],next:null},near:{f:.45,list:[],next:null},wire:{f:1,list:[],next:null},fore:{f:1.55,list:[],next:null}};

    // ---------- The way
    function extend(){
      while(!legs.length||legs.at(-1).to<cam+5200){
        if(!bag.length){bag=Object.keys(lands).sort(()=>Math.random()-.5);if(bag[0]===legs.at(-1)?.kind)bag.push(bag.shift())}
        const first=!legs.length,kind=bag.shift(),from=first?-3000:legs.at(-1).to,start=first?0:from,L=rnd(3500,4700),to=start+L;
        legs.push({kind,from,to});
        const put=(type,at,w,more)=>plan.push({type,x:start+at,w,...more});
        if(kind==='valley'){put('tunnel',L*.16,rnd(720,980),{firs:range(16,()=>[rnd(.09,.91),rnd(6,12)]),bump:rnd(TAU)});put('bridge',L*.45,rnd(560,820))}
        if(kind==='forest'&&Math.random()<.7)put('bridge',L*.2,rnd(420,640));
        if(kind==='coast')put('bridge',L*.1,L*.42);
        if(kind==='field'||kind==='town')put('crossing',L*rnd(.2,.3),90,{bike:Math.random()<.5});
        if(first||kind==='town'||Math.random()<.72)station(kind,start+L*(first?.5:.76));
      }
      const gone=cam-2400;
      plan=plan.filter(p=>p.x+p.w>gone);while(legs[1]&&legs[0].to<gone-4000)legs.shift();
    }
    function station(kind,x){
      const w=max(long+190,430),big=kind==='town'||kind==='coast'&&Math.random()<.5,wet=()=>sky.rain>.3||sky.snow>.3;
      const p={type:'station',kind,x,w,big,name:pick(stops[kind]),done:false,signs:[rnd(.1,.16),rnd(.8,.86)],cat:Math.random()<.4?rnd(.3,.7):0,people:[]};
      const n=big?pick([5,6,7]):pick([2,3,4]);
      for(let i=0;i<n;i++)p.people.push({x:w*rnd(.14,.86),to:pick([-1,1]),p:rnd(TAU),state:'wait',a:1,go:rnd(.8,5),bag:Math.random()<.45,hue:floor(rnd(4)),scarf:Math.random()<.5,tall:rnd(.9,1.08),wet});
      // One is only here to say goodbye.
      Object.assign(p.people[0],{state:'stay',bag:false,x:w*rnd(.38,.62)});
      p.leave=pick([1,2,3]);
      plan.push(p);
    }
    const legAt=at=>{for(const l of legs)if(at<l.to)return l;return legs.at(-1)};
    // Between two stretches of country the land changes over some distance.
    function land(at,key,soft=330){
      let i=0;while(i<legs.length-1&&at>=legs[i].to)i++;
      const l=legs[i],here=lands[l.kind][key],a=at-l.from,b=l.to-at;
      if(i&&a<soft)return lerp(lands[legs[i-1].kind][key],here,ease(.5+a/soft/2));
      if(legs[i+1]&&b<soft)return lerp(here,lands[legs[i+1].kind][key],ease(.5-b/soft/2));
      return here;
    }
    const at=(X,f)=>(X-C)/f;
    const farY=X=>D-land(cam,'far',900)-land(cam,'fr',900)*(wave[0](X/170)+.35*wave[1](X/60));
    const midY=X=>{const a=at(X,.2);return D-land(a,'mid')-land(a,'mr')*wave[1](X/150)};
    const nearY=X=>{const a=at(X,.45);return D-land(a,'near')-land(a,'nr')*wave[2](X/190)};
    const edgeY=X=>H-land(at(X,1.3),'edge')-6*wave[0](X/130);
    const shore=()=>D-78*ease(land(cam,'sea',900));

    // ---------- What stands along it
    const roof=()=>pick([0,0,1]);
    const grow={
      mid:{
        valley:()=>Math.random()<.9?[{t:'fir',r:rnd(5,10)},rnd(6,34)]:[{t:'house',r:rnd(6,8),lit:1},46],
        field:()=>{const q=Math.random();return q<.2?[{t:'mill',r:rnd(48,66),p:rnd(TAU)},rnd(70,130)]:q<.42?[{t:'house',r:rnd(5,7.5),lit:Math.random()<.7},rnd(18,40)]:[{t:'tree',r:rnd(4,8)},rnd(12,60)]},
        coast:()=>[null,60],
        forest:()=>[{t:'fir',r:rnd(6,12)},rnd(4,13)],
        town:()=>{if(Math.random()<.1)return [{t:'church'},44];const w=rnd(18,44);return [{t:'block',w,h:rnd(16,58),lit:range(5,()=>[rnd(.1,.8),rnd(.12,.85)])},w+rnd(-2,8)]}
      },
      near:{
        valley:()=>Math.random()<.86?[{t:'fir',r:rnd(13,25)},rnd(20,120)]:[{t:'house',r:rnd(14,19),lit:1},rnd(90,150)],
        field:()=>{const q=Math.random();return q<.24?[{t:'farm',r:rnd(17,22)},rnd(190,330)]:q<.5?[{t:'bale',r:rnd(6,9),n:pick([1,2,3])},rnd(60,150)]:q<.72?[{t:'poplars',n:pick([3,4,5,6]),r:rnd(20,30)},rnd(130,240)]:[{t:'tree',r:rnd(13,22)},rnd(80,200)]},
        coast:()=>{const q=Math.random();return q<.24?[{t:'light',p:rnd(TAU)},rnd(700,950)]:q<.72?[{t:'boat',y:rnd(20,44),r:rnd(.8,1.25),to:pick([-1,1]),p:rnd(TAU)},rnd(160,320)]:[{t:'rock',r:rnd(12,26)},rnd(110,220)]},
        forest:()=>[{t:'fir',r:rnd(20,42)},rnd(12,44)],
        town:()=>{if(Math.random()<.2)return [{t:'tree',r:rnd(13,19)},rnd(34,60)];const w=pick([44,56,68,82]),n=pick([2,2,3,3,4]);return [{t:'flat',w,n,roof:roof(),lit:range(n*floor(w/13),()=>Math.random()<.3),chim:rnd(.2,.8)},w+(Math.random()<.4?rnd(16,50):2)]}
      },
      wire:{valley:()=>[{t:'pole'},236],field:()=>[{t:'pole'},236],coast:()=>[null,236],forest:()=>[null,236],town:()=>[{t:'pole'},236]},
      fore:{
        valley:()=>Math.random()<.5?[{t:'fir',r:rnd(15,27)},rnd(70,260)]:[{t:'bush',r:rnd(14,34)},rnd(60,220)],
        field:()=>[{t:'grass',n:pick([5,7,9]),r:rnd(18,38)},rnd(24,110)],
        coast:()=>Math.random()<.5?[{t:'reed',n:pick([4,6,8]),r:rnd(30,54)},rnd(90,300)]:[{t:'bush',r:rnd(10,20)},rnd(140,360)],
        forest:()=>Math.random()<.62?[{t:'fir',r:rnd(17,31)},rnd(50,190)]:[{t:'bush',r:rnd(14,30)},rnd(50,160)],
        town:()=>[{t:'bush',r:rnd(12,24)},rnd(60,240)]
      }
    };
    const base={mid:midY,near:nearY};
    function populate(){
      for(const [name,r] of Object.entries(rows)){
        const o=cam*r.f,end=o+W+(name==='near'?420:240);
        r.next??=o-260;
        while(r.next<end){
          const [it,gap]=grow[name][legAt(at(r.next,r.f)).kind]();
          if(it&&!(name==='wire'&&plan.some(p=>p.type!=='bridge'&&r.next>p.x-50&&r.next<p.x+p.w+50)))r.list.push(Object.assign(it,{x:r.next}));
          r.next+=max(3,gap);
        }
        while(r.list.length&&r.list[0].x<o-460)r.list.shift();
      }
    }

    // ---------- The train. Places are counted backwards from the nose.
    function couple(){
      const n=clamp(floor((W*.76-98)/109),1,7),order=n<2?['tail']:n<3?['seats','tail']:n<4?['diner','seats','tail']:['goods','seats','diner','sleeper','seats','sleeper'].slice(n>4?0:1,n>4?n-1:n).concat('tail');
      cars=order.map((type,i)=>{
        const c={type,at:101+i*109,win:[]};
        const add=(x,w,who,on=true)=>c.win.push({x,w,who,on,a:on?1:0,p:rnd(TAU)});
        if(type==='seats')for(let q=0;q<8;q++)add(6+q*11.8,8.6,pick(['read','sleep','look','look',null,null]),Math.random()<.82);
        if(type==='diner')for(let q=0;q<4;q++)add(7+q*23.4,19,pick(['pair','pair','one']),true);
        if(type==='sleeper')for(let q=0;q<6;q++)add(8+q*15.6,10,pick(['read','bunk','bunk',null]),Math.random()<.55);
        if(type==='goods'){add(9,8.6,'cat');add(87,8.6,null,Math.random()<.5)}
        if(type==='tail')for(let q=0;q<5;q++)add(34+q*13.6,10,pick(['look','read','sleep',null]),Math.random()<.8);
        return c;
      });
      long=cars.at(-1).at+104;
    }
    const nose=()=>C+long/2+sin(s.t*.05)*min(16,W*.02);
    const busy=(c,x)=>c.win.find(w=>x>w.x-1&&x<w.x+w.w+1);

    function dress(type){
      want={clear:{cloud:pick([.06,.2])},cloudy:{cloud:.72},rain:{rain:1,cloud:.92,fog:.18},snow:{snow:1,cloud:.66,fog:.1},fog:{fog:1,cloud:.2}}[type];want.type=type;
    }
    dress('clear');
    function weather(){
      // Clear in between, and no snow in summer.
      if(want.type!=='clear'&&Math.random()<.6){dress('clear');turn=rnd(35,65);return}
      const m=new Date().getMonth(),all=['rain','fog','cloudy',...(m>3&&m<10?['rain']:['snow','snow'])];
      if(!kinds.length)kinds=all.sort(()=>Math.random()-.5);
      dress(kinds.shift());turn=rnd(60,105);
    }

    // ---------- Pieces
    const fir=(g,c,x,y,r)=>cut(g,c,[[x,y-r*2.7],[x+r*.6,y-r*1.3],[x+r*.34,y-r*1.36],[x+r*.86,y-r*.1],[x+r*.12,y-r*.14],[x+r*.12,y+3],[x-r*.12,y+3],[x-r*.12,y-r*.14],[x-r*.86,y-r*.1],[x-r*.34,y-r*1.36],[x-r*.6,y-r*1.3]]);
    const capped=(g,white,x,y,r)=>cut(g,white,[[x,y-r*2.72],[x+r*.5,y-r*1.56],[x+r*.2,y-r*1.74],[x,y-r*1.5],[x-r*.22,y-r*1.78],[x-r*.5,y-r*1.56]]);
    function home_(g,wall,c,x,y,r,lit,cover,white){
      box(g,wall,x-r,y-r*.98,r*2,r*1.1+4);box(g,wall,x+r*.34,y-r*1.98,r*.3,r*.8);
      cut(g,wall,[[x-r*1.24,y-r*.88],[x,y-r*1.86],[x+r*1.24,y-r*.88]]);
      if(cover>.02){g.save();g.globalAlpha*=cover;cut(g,white,[[x-r*1.24,y-r*.88],[x,y-r*1.86],[x+r*1.24,y-r*.88],[x+r*1.02,y-r*.88],[x,y-r*1.66],[x-r*1.02,y-r*.88]]);g.restore()}
      if(lit){g.fillStyle=c.lamp;g.fillRect(x-r*.58,y-r*.68,r*.42,r*.42);g.fillRect(x+r*.14,y-r*.68,r*.42,r*.42)}
    }
    // Things are drawn at x, y on the ground, in the tone of their row.
    const thing={
      fir(g,c,q,x,y,tone,snow,white){fir(g,c.deep(tone),x,y+2,q.r);if(snow>.02){g.save();g.globalAlpha*=snow;capped(g,white,x,y+2,q.r);g.restore()}},
      tree(g,c,q,x,y,tone,snow,white){const p=c.deep(tone);box(g,p,x-q.r*.09,y-q.r,q.r*.18,q.r+3);disc(g,p,x,y-q.r*1.5,q.r*.86,q.r);if(snow>.02){g.save();g.globalAlpha*=snow;g.beginPath();g.ellipse(x,y-q.r*1.5,q.r*.86,q.r,0,PI*1.12,PI*1.88);g.fillStyle=white;g.fill();g.restore()}},
      bush(g,c,q,x,y,tone,snow,white){const p=c.deep(tone);disc(g,p,x,y,q.r,q.r*.8);disc(g,p,x+q.r*.8,y+q.r*.1,q.r*.66,q.r*.56);if(snow>.02){g.save();g.globalAlpha*=snow;g.beginPath();g.ellipse(x,y,q.r,q.r*.8,0,PI*1.1,PI*1.8);g.fillStyle=white;g.fill();g.restore()}},
      house(g,c,q,x,y,tone,snow,white){home_(g,c.deep(tone+.06),c,x,y+2,q.r,q.lit,snow,white)},
      farm(g,c,q,x,y,tone,snow,white){
        const p=c.deep(tone+.05),r=q.r;
        g.fillStyle=p;g.beginPath();g.roundRect(x+r*1.5,y-r*2.1,r*.8,r*2.3,[r*.4,r*.4,0,0]);g.fill();
        cut(g,p,[[x+r*2.5,y+3],[x+r*2.5,y-r*.9],[x+r*2.8,y-r*1.4],[x+r*3.6,y-r*1.7],[x+r*4.4,y-r*1.4],[x+r*4.7,y-r*.9],[x+r*4.7,y+3]]);
        home_(g,p,c,x,y+2,r,1,snow,white);
        for(let i=-3;i<9;i++)line(g,p,1,x-r*2.2+i*r*.0+i*r*.62-r*1.2,y+2,x-r*2.2+i*r*.62-r*1.2,y-r*.34);
      },
      bale(g,c,q,x,y,tone){for(let i=0;i<q.n;i++)disc(g,c.deep(tone+.05),x+i*q.r*2.3,y-q.r*.72,q.r,q.r*.92)},
      poplars(g,c,q,x,y,tone){const p=c.deep(tone+.02);for(let i=0;i<q.n;i++){const r=q.r*(.82+.18*sin(i*2.3+q.x)),X=x+i*q.r*.92;box(g,p,X-.9,y-r*.5,1.8,r*.6);disc(g,p,X,y-r*1.32,r*.25,r*1.05,.02*sin(s.t*.6+i))}},
      mill(g,c,q,x,y,tone){
        const p=c.deep(tone),top=y-q.r;
        cut(g,p,[[x-1.7,y+3],[x-.7,top],[x+.7,top],[x+1.7,y+3]]);
        for(let i=0;i<3;i++){const a=s.t*.42+q.p+i*TAU/3,n=q.r*.52;cut(g,p,[[x,top],[x+cos(a+.16)*n*.24,top+sin(a+.16)*n*.24],[x+cos(a)*n,top+sin(a)*n],[x+cos(a-.05)*n*.2,top+sin(a-.05)*n*.2]])}
        disc(g,p,x,top,1.9);
      },
      church(g,c,q,x,y,tone){const p=c.deep(tone+.03);box(g,p,x,y-18,26,22);cut(g,p,[[x-1,y-17],[x+13,y-28],[x+27,y-17]]);box(g,p,x-10,y-36,11,40);cut(g,p,[[x-12,y-35],[x-4.5,y-62],[x+3,y-35]]);g.fillStyle=c.lamp;g.beginPath();g.arc(x-4.5,y-27,1.9,PI,0);g.rect(x-6.4,y-27,3.8,5);g.fill()},
      block(g,c,q,x,y,tone){box(g,c.deep(tone+.012),x,y-q.h,q.w,q.h+6);g.fillStyle=c.lamp;for(const [a,b] of q.lit)g.fillRect(x+a*q.w,y-q.h*b-2,2.6,3)},
      flat(g,c,q,x,y,tone,snow,white){
        const p=c.deep(tone+.05),dark=c.deep(tone+.1),h=q.n*20+9,cols=floor(q.w/13),pad=(q.w-cols*13)/2;
        box(g,p,x,y-h,q.w,h+5);
        if(q.roof)cut(g,p,[[x-3,y-h+1],[x+7,y-h-13],[x+q.w-7,y-h-13],[x+q.w+3,y-h+1]]);else box(g,p,x-2,y-h-3,q.w+4,5);
        box(g,p,x+q.w*q.chim,y-h-(q.roof?22:13),6,14);
        if(snow>.02){g.save();g.globalAlpha*=snow;if(q.roof)cut(g,white,[[x-3,y-h+1],[x+7,y-h-13],[x+q.w-7,y-h-13],[x+q.w+3,y-h+1],[x+q.w-9,y-h-9],[x+9,y-h-9]]);else box(g,white,x-2,y-h-4.5,q.w+4,2.6);g.restore()}
        for(let f=0;f<q.n;f++)for(let i=0;i<cols;i++){g.fillStyle=q.lit[f*cols+i]?c.lamp:dark;g.fillRect(x+pad+i*13+3,y-h+6+f*20,7,10)}
      },
      rock(g,c,q,x,y,tone){const Y=D+6,r=q.r;cut(g,c.deep(tone+.03),[[x-r*1.5,Y],[x-r*.9,Y-r*.9],[x-r*.2,Y-r*1.5],[x+r*.5,Y-r*1.1],[x+r*1.1,Y-r*.4],[x+r*1.7,Y]])},
      boat(g,c,q,x,y,tone){
        const Y=shore()+q.y+sin(s.t*.8+q.p)*.8,r=q.r;
        g.save();g.translate(x,Y);g.rotate(sin(s.t*.62+q.p)*.03);g.scale(q.to*r,r);const p=c.deep(tone+.12,4);
        cut(g,p,[[-17,-5],[19,-6.4],[13,2.6],[-13,2.6]]);cut(g,p,[[-9,-5],[-9,-13],[2,-13],[4,-5]]);line(g,p,1.2,7,-5,7,-31);cut(g,c.deep(tone+.05),[[8.4,-30],[8.4,-8],[17.5,-8.6]]);
        g.fillStyle=c.lamp;g.fillRect(-6.6,-11,3.4,3.6);g.fillRect(-1.6,-11,3.4,3.6);disc(g,c.lamp,7,-32,1.5);g.restore();
        g.fillStyle=c.lamp;for(let i=0;i<3;i++){const w=(5-i)*r*(.7+.3*sin(s.t*1.7+i*2+q.p));g.globalAlpha*=.72;g.fillRect(x+7*r*q.to-w/2,Y+5+i*4.4,w,1.1)}
      },
      light(g,c,q,x,y,tone){
        const p=c.deep(tone+.05),Y=D+6,a=g.globalAlpha,b=Y-52,turn=s.t*.44+q.p,L=cos(turn)*260,w=9+30*abs(cos(turn));
        for(const d of [-1,1]){const m=g.createLinearGradient(x,0,x+d*L,0);m.addColorStop(0,c.glow(.5));m.addColorStop(1,c.glow(0));g.globalAlpha=a*(.25+.6*abs(cos(turn)));cut(g,m,[[x,b-65],[x+d*L,b-63-w],[x+d*L,b-63+w],[x,b-61]])}
        g.globalAlpha=a;
        cut(g,p,[[x-96,Y],[x-70,Y-17],[x-40,Y-24],[x-19,Y-52],[x+16,Y-55],[x+34,Y-34],[x+62,Y-25],[x+88,Y-7],[x+112,Y]]);
        cut(g,c.deep(tone+.09),[[x-8.6,b+3],[x-5.6,b-55],[x+5.6,b-55],[x+8.6,b+3]]);
        cut(g,c.dots[0],[[x-7.7,b-15],[x-6.9,b-29],[x+6.9,b-29],[x+7.7,b-15]]);
        box(g,c.deep(tone+.14),x-8,b-57,16,2.8);box(g,c.lamp,x-4,b-67,8,10);cut(g,c.deep(tone+.14),[[x-6,b-66.500],[x,b-75],[x+6,b-66.5]]);
        home_(g,c.deep(tone+.09),c,x+26,b+9,9,1,0,p);
      },
      pole(g,c,q,x){const p=c.deep(.2);box(g,p,x-1.3,D-82,2.6,92);box(g,p,x-11,D-77,22,2);box(g,p,x-8,D-70,16,1.8)},
      grass(g,c,q,x,y,tone){g.fillStyle=c.deep(tone);for(let i=0;i<q.n;i++){const u=i/(q.n-1)*2-1,a=u*.5+sin(s.t*.9+q.x*.02+i)*.06-.12*v/V,l=q.r*(1-.36*abs(u)),b=x+u*9;g.beginPath();g.moveTo(b-2,y+4);g.quadraticCurveTo(b+sin(a*.4)*l*.6,y-l*.6,b+sin(a)*l,y-cos(a)*l);g.quadraticCurveTo(b+sin(a*.4)*l*.6+2.4,y-l*.5,b+2.4,y+4);g.fill()}},
      reed(g,c,q,x,y,tone){const p=c.deep(tone);for(let i=0;i<q.n;i++){const l=q.r*(.66+.34*abs(sin(i*7.1+q.x))),b=x+i*6,a=sin(s.t*.7+i+q.x*.01)*.07-.1*v/V,X=b+sin(a)*l,Y=y-cos(a)*l;g.strokeStyle=p;g.lineWidth=1.3;g.beginPath();g.moveTo(b,y+4);g.quadraticCurveTo(b,y-l*.5,X,Y);g.stroke();if(i%2)disc(g,p,X,Y+4,1.9,6,a)}}
    };

    // A traveller, about twenty-four units tall. The people are the ones of ink.js.
    const LOOKS=['wind','lady','man','bun','pony'];
    function person(g,c,q,x,y,walk,wavy){
      q.look||=q.tall<.8?'kid':LOOKS[floor((q.p*7.3+(q.hue||0))%5)];
      const o={look:q.look,to:q.to,tall:q.look==='kid'?1.05:q.tall||1,p:q.p,hue:q.hue,with:q.bag?'case':'',open:q.wet?.()&&!wavy&&q.look!=='kid',hi:wavy?1:0,salute:q.salute,lift:q.lift};
      g.save();g.translate(x,y);g.scale(.235,.235);people.person(g,c,o,{walk,t:s.t,free:c.free,flat:true});g.restore();q.lift=o.lift;
    }
    function kitty(g,ink,x,y,r=1){
      g.save();g.translate(x,y);g.scale(r,r);g.fillStyle=ink;g.beginPath();g.moveTo(-3.6,0);g.bezierCurveTo(-4.4,-4,-2.6,-6,-1.4,-7);g.lineTo(-1.8,-10.4);g.lineTo(.1,-9);g.lineTo(2.2,-10.4);g.lineTo(2.2,-7);g.bezierCurveTo(3.6,-5,4,-3,3.6,0);g.fill();
      g.strokeStyle=ink;g.lineWidth=1.3;g.beginPath();g.moveTo(3,-.7);g.bezierCurveTo(7,-.6,6.6+sin(s.t*1.4),-4,6+sin(s.t*1.4)*1.4,-6);g.stroke();g.restore();
    }

    // ---------- In the windows. y -28 to -17 over the rails.
    function sitter(g,c,w,x,t){
      const k=people.colours(c,c.free),m=x+w.w/2,sit=(who,X,n=.205,to=1)=>{g.save();g.translate(X,-16.9);g.scale(n*to,n);people.seen(g,who,k.ink,k.coat,c.dots[0],t+w.p);g.restore()};
      if(w.who==='look')sit(w.p<3?'lean':'hat',m-.3+sin(t*.2+w.p)*.5);
      if(w.who==='read')sit('read',m-1.2);
      if(w.who==='sleep')sit('sleep',m);
      if(w.who==='bunk'){box(g,k.ink,x,-22.6,w.w,.9);g.save();g.translate(x+1.6,-22.8);g.rotate(-PI/2);g.scale(.15,.15);people.seen(g,'lean',k.ink,k.coat,c.dots[0],t);g.restore()}
      if(w.who==='cat')sit('cat',m-.6,.3);
      if(w.who==='pair'||w.who==='one'){
        sit('tea',x+3.6);if(w.who==='pair')sit('lean',x+w.w-3.6,.205,-1);
        box(g,k.ink,x+7,-18.6,w.w-14,1);line(g,k.ink,.7,m,-18.4,m,-21.4);cut(g,c.dots[0],[[m-2.3,-20.7],[m-1,-23.4],[m+1,-23.4],[m+2.3,-20.7]]);
      }
    }
    function wheels(g,c,xs,turn){
      const ink=c.ink,rim=c.deep(.22);
      for(const x of xs){disc(g,ink,x,-3.3,3.3);line(g,rim,.8,x-cos(turn)*2.1,-3.3-sin(turn)*2.1,x+cos(turn)*2.1,-3.3+sin(turn)*2.1)}
    }
    function engine(g,c,x,turn,white){
      const body=c.deep(.36,3.4);
      g.save();g.translate(x-98,D+4);
      const beam=g.createLinearGradient(98,0,300,0);beam.addColorStop(0,c.glow(.62));beam.addColorStop(1,c.glow(0));
      cut(g,beam,[[95,-20.4],[300,-46],[300,2],[95,-16.6]]);
      box(g,c.ink,5,-8.6,86,3.4);wheels(g,c,[13,23.5,34,63,73.5,84],turn);
      g.fillStyle=body;g.beginPath();g.moveTo(0,-7.6);g.lineTo(0,-29);g.quadraticCurveTo(0,-32,3,-32);g.lineTo(58,-32);g.lineTo(60.5,-36.4);g.lineTo(79,-36.4);g.quadraticCurveTo(82.4,-36.4,84,-33);g.lineTo(87.6,-25.4);g.bezierCurveTo(95,-24.4,98,-18,98,-7.6);g.closePath();g.fill();
      box(g,body,18,-35.4,9,4);box(g,c.deep(.29),34,-34,16,2.4);
      for(let i=0;i<6;i++)box(g,c.deep(.28),8+i*6.4,-27,3.6,8);
      g.fillStyle=c.dots[0];g.beginPath();g.moveTo(0,-15);g.lineTo(90,-15);g.quadraticCurveTo(95.6,-14.6,97.4,-12.2);g.lineTo(97.8,-9.9);g.quadraticCurveTo(94,-12.6,89,-12.7);g.lineTo(0,-12.7);g.fill();
      g.fillStyle=c.lamp;g.beginPath();g.rect(64.500,-33.6,11,8);g.moveTo(78.6,-33.6);g.lineTo(81.2,-33.6);g.lineTo(84.8,-25.6);g.lineTo(78.6,-25.6);g.fill();
      {const k=people.colours(c,c.free);g.save();g.beginPath();g.rect(64.5,-33.6,11,8);g.clip();g.translate(70,-25.4);g.scale(.18,.18);people.seen(g,'hat',k.ink,k.coat,c.dots[0],s.t);g.restore()}
      disc(g,c.lamp,95,-18.5,2.3);
      if(sky.cover>.02){g.save();g.globalAlpha*=sky.cover;box(g,white,2,-33.6,14,2.2);box(g,white,28,-33.6,29,2.2);box(g,white,61.5,-38,17,2.2);g.restore()}
      g.restore();
    }
    function carriage(g,c,q,x,turn,white){
      const body=c.deep(.36,3.4),tail=q.type==='tail',l=tail?25:0;
      g.save();g.translate(x-104,D+4);
      box(g,c.ink,103,-10.5,6.6,2);box(g,c.ink,8,-8.6,88,2.6);wheels(g,c,[14,24.5,79.5,90],turn);
      g.fillStyle=body;g.beginPath();g.roundRect(l,-33,104-l,25.4,[4,4,1.5,1.5]);g.fill();
      box(g,body,l-(tail?21:-3),-35,98-l+(tail?21:0),2.8);
      for(const u of [.3,.55,.8])box(g,body,l+(104-l)*u,-36.6,7,2);
      if(tail){
        // The open platform at the end, and somebody who likes the wind.
        box(g,body,3,-10.6,24,2.6);line(g,c.ink,1.3,4.4,-10,4.4,-35);for(const y of [-14.4,-18.2])line(g,c.ink,1.1,4.4,y,l,y);line(g,c.ink,1,11,-10,11,-18);line(g,c.ink,1,18,-10,18,-18);
        if(sky.rain<.3&&sky.snow<.5){
          const b=sin(s.t*.5)*.4,n=clamp(v/V),k=people.colours(c,c.free);
          g.save();g.translate(13+b,-10.6);g.scale(-.2,.2);people.person(g,c,{look:'wind',to:1,p:2,tall:1},{t:s.t,free:c.free,flat:true});g.restore();
          g.fillStyle=k.a;g.beginPath();g.moveTo(11+b,-28);for(let i=1;i<=5;i++)g.lineTo(11+b-i*2.4*n,-28+(1-n)*i*1.7+sin(s.t*5-i*1.1)*i*.26*n);for(let i=5;i>=0;i--)g.lineTo(11+b-i*2.4*n-(1-n)*1.7,-26.4+(1-n)*i*1.7+sin(s.t*5-i*1.1)*i*.26*n);g.fill();
        }
      }
      box(g,c.dots[0],l,-15,104-l,2.3);
      if(q.type==='goods'){g.fillStyle=c.deep(.3);g.fillRect(27,-29.500,46,13);line(g,body,1.4,50,-29.5,50,-16.5);for(const X of [34,42,58,66])line(g,body,.8,X,-29.5,X,-16.5)}
      for(const w of q.win){box(g,c.deep(.26),w.x,-28,w.w,11);if(w.a>0){const a=g.globalAlpha;g.globalAlpha=a*w.a;box(g,c.lamp,w.x,-28,w.w,11);g.globalAlpha=a}}
      g.save();g.beginPath();for(const w of q.win)g.rect(w.x,-28,w.w,11);g.clip();
      for(const w of q.win)if(w.a>.3&&w.who){g.save();g.globalAlpha*=w.a;sitter(g,c,w,w.x,s.t);g.restore()}
      // The guard walks through the train.
      const gx=104-(guard.p-q.at);
      if(gx>l-6&&gx<110&&busy(q,gx)?.a>.5){const k=people.colours(c,c.free);g.save();g.translate(gx,-16.4);g.scale(-.2,.2);people.seen(g,'hat',k.ink,k.coat,c.dots[0],s.t);g.restore()}
      g.restore();
      if(sky.cover>.02){g.save();g.globalAlpha*=sky.cover;box(g,white,l-(tail?21:-3),-36.8,98-l+(tail?21:0),2.3);g.restore()}
      g.restore();
    }

    // ---------- Along the rails
    const seen=(v_,x,w)=>x<(v_.x+v_.w)/k+30&&x+w>v_.x/k-30;
    function behind(g,c,p,x,white){
      if(p.type==='crossing'){
        const near_=nose()-x>-520&&nose()-long-x<130,wall=c.deep(.24),blink=near_&&sin(s.t*5)>0;
        const X=x+20;
        g.fillStyle=wall;g.beginPath();g.roundRect(X+30,D-17,30,17,[8,8,2,2]);g.fill();cut(g,c.deep(.12),[[X+35,D-10],[X+37,D-15],[X+53,D-15],[X+55,D-10]]);
        for(const d of [35,55]){const m=g.createRadialGradient(X+d,D-6,0,X+d,D-6,13);m.addColorStop(0,c.glow(.8));m.addColorStop(1,c.glow(0));g.fillStyle=m;g.fillRect(X+d-13,D-19,26,26);disc(g,c.lamp,X+d,D-6,2.4)}
        if(p.bike)person(g,c,{to:1,p:1,hue:1,scarf:true,tall:1},X+78,D+1,false,false);
        for(const d of [8,96]){box(g,wall,X+d-1.2,D-44,2.4,50);g.save();g.translate(X+d,D-41);for(const a of [.7,-.7]){g.rotate(a);box(g,c.lift(.12,4),-9,-1.5,18,3);g.rotate(-a)}g.restore();disc(g,near_&&(blink===(d<50))?c.dots[0]:wall,X+d,D-30,3)}
        p.bar=clamp((p.bar??(near_?1:0))+(near_?.02:-.02));
        g.save();g.translate(X+10,D-11);g.rotate(-1.35*(1-ease(p.bar)));box(g,c.lift(.12,4),0,-1.3,84,2.6);for(let i=0;i<5;i++)box(g,c.dots[0],8+i*17,-1.3,8,2.6);g.restore();
      }
      if(p.type==='station'){
        const wall=c.deep(.22),m=x+p.w/2;
        if(p.big){
          box(g,wall,m-125,D-66,250,72);cut(g,wall,[[m-132,D-65],[m-118,D-80],[m+118,D-80],[m+132,D-65]]);
          box(g,wall,m-19,D-108,38,60);cut(g,wall,[[m-24,D-107],[m,D-132],[m+24,D-107]]);
          if(sky.cover>.02){g.save();g.globalAlpha*=sky.cover;cut(g,white,[[m-132,D-65],[m-118,D-80],[m-19,D-80],[m-19,D-76],[m-115,D-76],[m-126,D-65]]);cut(g,white,[[m+132,D-65],[m+118,D-80],[m+19,D-80],[m+19,D-76],[m+115,D-76],[m+126,D-65]]);cut(g,white,[[m-24,D-107],[m,D-132],[m+24,D-107],[m+18,D-107],[m,D-126],[m-18,D-107]]);g.restore()}
          g.fillStyle=c.lamp;for(let i=-4;i<=4;i++)if(i){g.beginPath();g.arc(m+i*26,D-52,6.4,PI,0);g.rect(m+i*26-6.4,D-52.2,12.8,16);g.fill()}
          clockFace(g,c,m,D-91,9);
        }else{
          const X=x+p.w*.3;box(g,wall,X-42,D-52,84,58);cut(g,wall,[[X-54,D-50],[X-34,D-72],[X+34,D-72],[X+54,D-50]]);
          if(sky.cover>.02){g.save();g.globalAlpha*=sky.cover;cut(g,white,[[X-54,D-50],[X-34,D-72],[X+34,D-72],[X+54,D-50],[X+47,D-50],[X+31,D-68],[X-31,D-68],[X-47,D-50]]);g.restore()}
          g.fillStyle=c.lamp;g.fillRect(X-28,D-45,14,10);g.fillRect(X+14,D-45,14,10);
        }
      }
    }
    // A clock that is right.
    function clockFace(g,c,x,y,r){
      const d=new Date(),h=(d.getHours()%12+d.getMinutes()/60)/12*TAU,m=d.getMinutes()/60*TAU;
      disc(g,c.lamp,x,y,r);line(g,c.ink,1.7,x,y,x+sin(h)*r*.5,y-cos(h)*r*.5);line(g,c.ink,1.2,x,y,x+sin(m)*r*.78,y-cos(m)*r*.78);
    }
    function front(g,c,p,x,white){
      if(p.type==='tunnel'){
        const n=22,pts=[],hill=c.deep(.2),y=u=>D-54-58*sin(PI*u)**.55-9*sin(u*9+p.bump);
        for(let i=0;i<=n;i++)pts.push([x+p.w*i/n,y(i/n)]);
        for(const [u,r] of p.firs)thing.fir(g,c,{r},x+p.w*u,y(u)+2,.2,sky.cover,white);
        cut(g,hill,[[x-34,H+6],[x-6,D-30],...pts,[x+p.w+6,D-30],[x+p.w+34,H+6]]);
        if(sky.cover>.02){g.save();g.globalAlpha*=sky.cover;g.strokeStyle=white;g.lineWidth=3;g.beginPath();for(const q of pts)g.lineTo(q[0],q[1]+1);g.stroke();g.restore()}
        for(const [X,d] of [[x,1],[x+p.w,-1]]){box(g,c.deep(.27),X-(d>0?10:4),D-50,14,58);box(g,c.deep(.27),X-(d>0?13:7),D-54,20,6)}
      }
      if(p.type==='station'){
        const top=D-3,slab=c.deep(.24),edge=c.lift(.1,4);
        g.fillStyle=slab;g.beginPath();g.moveTo(x-22,D+14);g.lineTo(x,top);g.lineTo(x+p.w,top);g.lineTo(x+p.w+22,D+14);g.fill();
        box(g,sky.cover>.5?white:edge,x,top,p.w,1.7);
        const post=c.deep(.3,4);
        if(p.big){
          for(let i=0;i<=4;i++){const X=x+p.w*(.1+.2*i);box(g,post,X-1.5,D-57,3,54);cut(g,post,[[X-10,D-56],[X+10,D-56],[X,D-46]])}
          g.fillStyle=post;g.beginPath();g.moveTo(x+p.w*.03,D-57);g.lineTo(x+p.w*.05,D-62);g.lineTo(x+p.w*.95,D-62);g.lineTo(x+p.w*.97,D-57);g.fill();
          if(sky.cover>.02){g.save();g.globalAlpha*=sky.cover;box(g,white,x+p.w*.05,D-64,p.w*.9,2.8);g.restore()}
          for(let i=0;i<4;i++)lampGlow(g,c,x+p.w*(.2+.2*i),D-55,false,post);
        }else for(const u of [.08,.5,.92])lampGlow(g,c,x+p.w*u,D-50,true,post);
        // The name of the place, and a bench.
        g.font='600 9.500px "PingFang SC","Hiragino Sans GB","Noto Sans CJK SC",sans-serif';g.textAlign='center';g.textBaseline='middle';
        for(const u of p.signs){const X=x+p.w*u,w=20+p.name.length*11.5;box(g,post,X-w*.34,D-26,1.8,23);box(g,post,X+w*.34-1.8,D-26,1.8,23);g.fillStyle=c.lift(.14,4);g.beginPath();g.roundRect(X-w/2,D-36,w,14,2);g.fill();box(g,c.dots[0],X-w/2+2,D-24.6,w-4,1.4);g.fillStyle=v0.dim?'#fff':c.ink;g.fillText([...p.name].join('\u2009'),X,D-29.8)}
        const B=x+p.w*.27;box(g,post,B-15,D-10,30,1.8);box(g,post,B-15,D-16,30,1.6);for(const d of [-12,12])box(g,post,B+d-.8,D-16,1.6,13);
        if(p.cat)kitty(g,c.ink,B+5,D-10,.95);
        const a=g.globalAlpha;
        for(const q of p.people)if(q.a>.01){g.globalAlpha=a*q.a;person(g,c,q,x+q.x,D-3,q.walk,q.state==='stay'&&p.bye)}
        g.globalAlpha=a;
      }
    }
    let v0=null;
    function lampGlow(g,c,x,y,tall,post){
      if(tall){box(g,post,x-1.1,y,2.2,D-3-y);box(g,post,x-1.1,y-1,11,1.6)}
      const X=tall?x+8:x,m=g.createLinearGradient(0,y,0,D-3);m.addColorStop(0,c.glow(.5));m.addColorStop(1,c.glow(.04));
      cut(g,m,[[X-3,y+3],[X+3,y+3],[X+17,D-3],[X-17,D-3]]);cut(g,post,[[X-5,y+3.4],[X-2,y-.6],[X+2,y-.6],[X+5,y+3.4]]);disc(g,c.lamp,X,y+3.6,2.3,1.7);
    }

    // ---------- Time
    function crowd(p,dt){
      // Where the doors are now, in places of the platform.
      const doors=()=>cars.flatMap(c=>[nose()-c.at-4,nose()-c.at-100]).map(X=>X+cam-p.x).filter(X=>X>20&&X<p.w-20);
      for(const q of p.people){
        q.walk=false;
        if(stop===p&&q.state==='wait'&&stopAt>q.go){const d=doors();if(d.length){q.state='board';q.goal=d.reduce((a,b)=>abs(a-q.x)<abs(b-q.x)?a:b)}else q.state='stay'}
        if(q.state==='board'){
          if(abs(q.goal-q.x)>1.2){q.to=q.goal>q.x?1:-1;q.x+=q.to*min(13*dt,abs(q.goal-q.x));q.p+=dt*7;q.walk=true}else{q.a-=dt*1.5;if(q.a<=0)q.state='in'}
        }
        if(q.state==='off'){
          if(q.a<1)q.a=min(1,q.a+dt*1.4);else{q.x+=q.to*10.500*dt;q.p+=dt*6.2;q.walk=true;if(q.x<8||q.x>p.w-8){q.state='gone'}}
        }
        if(q.state==='gone')q.a=max(0,q.a-dt*1.2);
      }
      if(stop===p){
        if(p.leave>0&&stopAt>1.4+p.leave*1.3){const d=doors();p.leave--;if(d.length){const X=pick(d);p.people.push({x:X,to:X<p.w/2?-1:1,p:rnd(TAU),state:'off',a:0,bag:Math.random()<.6,hue:floor(rnd(4)),scarf:Math.random()<.5,tall:rnd(.9,1.08),wet:p.people[0].wet})}}
      }
      p.bye=p.done||stop===p&&stopAt>p.stay-3.5;
    }
    function drive(dt){
      const here=hand&&s.t-hand.t<2.4&&abs(hand.y-(D-15)*k)<44*k&&hand.x<(nose()+20)*k&&hand.x>(nose()-long)*k;
      slow+=((here?.34:1)-slow)*clamp(dt*1.2);
      let to=V*slow;
      if(stop){
        stopAt+=dt;to=0;v=0;
        const late=stop.people.some(q=>q.state==='board');
        if(stopAt>stop.stay&&!late||stopAt>stop.stay+14){stop.done=true;stop=null}
        else return;
      }
      const next=plan.find(p=>p.type==='station'&&!p.done);
      const acc=V/7;
      if(next){
        const d=next.x+next.w/2-(nose()-long/2)-cam;
        if(d<-60)next.done=true;
        else{
          to=min(to,sqrt(max(0,2*acc*.8*d))+.7);
          if(d<.6){stop=next;stopAt=0;next.stay=rnd(12,16);v=0;return}
        }
      }
      v+=clamp(to-v,-acc*1.3*dt,acc*dt*.8);cam+=max(0,v)*dt;
    }
    return {paint(v_){paint(v_)},
      begin(part){if(part>.3)night=.3},
      size(){
        const was=W;
        k=clamp(s.h/800,.5,1.12)*clamp(s.w/560,.62,1);W=s.w/k;H=s.h/k;D=H-clamp(H*.138,72,108);C=W/2;
        if(!cars.length||abs(was-W)>1){couple();for(const p of plan)if(p.type==='station'&&!p.done&&p!==stop)p.w=max(long+190,430)}
        extend();populate();
        stars=range(clamp(floor(s.w*s.h/16000),12,80),()=>({x:rnd(W),y:rnd(0,1)**1.2*(D-120),r:rnd(.7,1.5),p:rnd(TAU),f:rnd(.3,.8)}));
        clouds=range(clamp(floor(W/170),3,9),i=>({x:rnd(W*1.4),y:rnd(.05,.42)*H,r:rnd(26,58),f:rnd(.6,1.5),i:i/8,p:range(pick([4,5,6]),()=>[rnd(-1.6,1.6),rnd(.4,1)])}));
        glints=range(clamp(floor(W/11),26,120),()=>({u:Math.random(),d:rnd(0,1)**1.5,p:rnd(TAU),w:rnd(5,17)}));
        drops=range(clamp(floor(W*H/6800),40,190),()=>[rnd(W),rnd(H),rnd(.75,1.2)]);
        flakes=range(clamp(floor(W*H/6000),50,210),()=>[rnd(W),rnd(H),rnd(.8,2.3),rnd(TAU)]);
        banks=range(6,i=>({x:rnd(W*1.5),y:rnd(-64,4),w:rnd(160,330),h:rnd(7,15),f:rnd(.3,.9)}));
      },
      stir(x,y){hand={x,y,t:s.t}},point(x,y){hand={x,y,t:s.t}},
      step(dt){
        drive(dt);extend();populate();
        for(const p of plan)if(p.type==='station')crowd(p,dt);
        night+=dt/430;if(night>1.2)night=0;
        if((look-=dt)<0){look=60;moon=window.deskMoon()}
        if((turn-=dt)<0)weather();
        for(const n of ['rain','snow','fog','cloud'])sky[n]+=clamp((want[n]||0)-sky[n],-dt*.09,dt*.09);
        sky.cover=clamp(sky.cover+dt*(sky.snow>.4?.028:-.011));
        // Lights go out in the compartments, and on again.
        for(const c of cars)for(const w of c.win){if(c.type!=='diner'&&w.who!=='cat'&&Math.random()<dt*.006)w.on=!w.on;w.a=clamp(w.a+(w.on?dt:-dt)*1.4)}
        if((guard.wait-=dt)<0){guard.p+=guard.to*10*dt;if(guard.p>long-34||guard.p<112){guard.to*=-1;guard.p=clamp(guard.p,112,long-34);guard.wait=rnd(6,20)}else if(Math.random()<dt*.1)guard.wait=rnd(1.5,4)}
        if(v>3&&Math.random()<dt*3.4&&puffs.length<14)puffs.push({x:nose()-76,y:D-34,r:rnd(2.4,3.6),t:0,p:rnd(TAU)});
        for(const q of puffs){q.t+=dt;q.x-=(v*.86+3)*dt;q.y-=(11-q.t*1.8)*dt;q.r+=dt*2.7}
        puffs=puffs.filter(q=>q.t<4.4);
        const wind=v/V;
        for(const q of drops){q[1]+=250*q[2]*dt;q[0]-=(34+62*wind)*q[2]*dt;if(q[1]>H){q[1]-=H+20;q[0]=rnd(W*1.3)}if(q[0]<-9)q[0]+=W+18}
        for(const q of flakes){q[1]+=(15+q[2]*8)*dt;q[0]-=(6+34*wind+sin(s.t*.8+q[3])*9)*dt;if(q[1]>H){q[1]-=H+9;q[0]=rnd(W)}if(q[0]<-6)q[0]+=W+12}
        for(const q of clouds){q.x-=(q.f*2.2+v*.022)*dt;if(q.x<-130){q.x=W+rnd(120,260);q.y=rnd(.05,.42)*H}}
        for(const q of banks){q.x-=(3+v*q.f*.4)*dt;if(q.x<-q.w)q.x=W+q.w+rnd(120)}
      },
      draw(g,view){
        const {c}=view,show=ease(view.life/5),a=view.x/k-12,b=(view.x+view.w)/k+12,white=c.lift(.17,3.8);
        v0=view;c.free=view.y+people.words(view)<(D-44)*k;
        g.scale(k,k);g.lineCap=g.lineJoin='round';
        const slope=(paper,f,y,step,cap)=>{
          const o=cam*f,from=floor((a+o)/step)*step,draw=close=>{g.beginPath();if(close)g.moveTo(from-o,H+8);let X=from;for(;X<=b+o+step;X+=step)g.lineTo(X-o,y(X)+(close?0:cap*.3));if(close){g.lineTo(X-step-o,H+8);g.closePath()}};
          draw(true);g.fillStyle=paper;g.fill();
          if(cap&&sky.cover>.02){const q=g.globalAlpha;g.globalAlpha=q*sky.cover;draw(false);g.strokeStyle=white;g.lineWidth=cap;g.stroke();g.globalAlpha=q}
        };
        const mist=(y,h,n)=>{if(sky.fog<.02)return;const m=g.createLinearGradient(0,y-h,0,y+h*.6);m.addColorStop(0,c.veil(.03,0));m.addColorStop(.5,c.veil(.03,n*sky.fog));m.addColorStop(1,c.veil(.03,n*sky.fog));g.fillStyle=m;g.fillRect(a,y-h,b-a,H-y+h)};
        const row=(name,tone)=>{const r=rows[name],o=cam*r.f;for(const q of r.list){const x=q.x-o;if(x>b+130||x<a-(q.t==='light'?300:210)&&x<a-60-(q.w||0))continue;thing[q.t](g,c,q,x,base[name]?base[name](q.x):H+3,tone,sky.cover,white)}};
        g.globalAlpha=show;

        // The sky.
        const up=night<1?clamp(sin(PI*night)*3):0,clear=1-sky.cloud*.92;
        g.fillStyle=c.night?c.lift(.5,2):c.lift(.14,3);
        if(clear>.05)for(const q of stars){if(q.x<a||q.x>b)continue;g.globalAlpha=show*clear*(.8-.35*up*moon.lit)*(.62+.38*sin(s.t*q.f+q.p));g.beginPath();g.arc(q.x,q.y,q.r,0,TAU);g.fill()}
        const mr=clamp(W*.026,17,31)*(1.24-.24*clamp(sin(PI*clamp(night))*2)),mx=W*(.09+.82*clamp(night)),my=D-14-(D-14-H*.17)*sin(PI*clamp(night))**.72,low=1-clamp(sin(PI*clamp(night))*2.4);
        if(night<1&&mx>a-90&&mx<b+90){
          g.globalAlpha=show*(1-sky.fog*.45);
          disc(g,c.veil(.07,.6*moon.lit*clear),mx,my,mr*1.7);
          window.deskMoon.draw(g,{shade:c.glow(.24),moon:c.moon,gold:c.moon,sea:c.veil(-.3,.17)},mx,my,mr,moon);
          // Warm when it is low.
          if(low>.02){g.globalAlpha*=low*.6;const q=c.dots.find((_,i)=>c.warm[i])||c.lamp;g.save();window.deskMoon.draw(g,{shade:'transparent',moon:q,gold:q,sea:'transparent'},mx,my,mr,moon);g.restore()}
        }
        const thick=sky.cloud;
        for(const q of clouds){
          const n=clamp((thick-q.i*.8)*3.4);
          if(n<=0||q.x<a-110||q.x>b+110)continue;
          g.globalAlpha=show*n*.92;g.fillStyle=c.deep(.032);g.beginPath();
          for(const [d,r] of q.p){const R=q.r*r*.62,X=q.x+d*q.r*.86;g.moveTo(X+R*1.5,q.y);g.ellipse(X,q.y,R*1.5,R*.86,0,PI,TAU)}
          g.roundRect(q.x-q.r*2.3,q.y-2,q.r*4.6,q.r*.24,q.r*.12);g.fill();
        }
        g.globalAlpha=show;

        // The country, from far to near.
        slope(c.deep(.04),.05,farY,8,land(cam,'far',900)>90?3:1.8);mist(D-70,90,.42);
        const sea=shore();
        if(sea<D-2){
          box(g,c.deep(.058),a,sea,b-a,H-sea+6);
          g.fillStyle=c.lift(.055,4);
          for(const q of glints){const y=sea+4+q.d*(H-sea-8),x=((q.u*W*1.4-cam*(.05+q.d*.62))%(W*1.4)+W*1.4)%(W*1.4)-W*.2;if(x<a-20||x>b)continue;g.globalAlpha=show*max(0,sin(s.t*.8+q.p))*.85;g.fillRect(x,y,q.w*(.5+q.d),.8+q.d)}
          if(night<1&&moon.lit>.03&&clear>.1&&my<sea+4){g.fillStyle=c.moon;for(let i=0;i<15;i++){const u=i/15,y=sea+3+u*u*(H-sea),w=mr*(.5+u*1.5)*(.55+.45*sin(s.t*1.3+i*1.9)),x=mx+sin(s.t*.7+i*2.4)*mr*.25*(1+u);if(x+w<a||x-w>b)continue;g.globalAlpha=show*clear*(.25+.6*moon.lit)*(1-u*.55);g.fillRect(x-w,y,w*2,1.1+u*1.6)}}
          g.globalAlpha=show;
        }
        row('mid',.075);slope(c.deep(.075),.2,midY,10,3);mist(D-34,60,.4);
        row('near',.112);slope(c.deep(.112),.45,nearY,12,3.4);
        if(sky.fog>.02)for(const q of banks){if(q.x+q.w<a||q.x-q.w>b)continue;g.globalAlpha=show*sky.fog*.62;disc(g,c.lift(.05),q.x,D+q.y,q.w,q.h)}
        g.globalAlpha=show;

        // The line itself: a bank, or arches over water.
        const bridges=plan.filter(p=>p.type==='bridge'),bank=c.deep(.165);
        for(const p of bridges){const x=p.x-cam;if(!seen(view,x,p.w)||sea<D-40)continue;box(g,c.deep(.055),x+4,D+56,p.w-8,H);g.fillStyle=c.lift(.06,4);for(let i=0;i<p.w/38;i++){g.globalAlpha=show*max(0,sin(s.t*.9+i*2.7));g.fillRect(x+14+i*37,D+63+(i*31%36),14,1.3)}g.globalAlpha=show}
        g.fillStyle=bank;g.beginPath();g.rect(a,D+5,b-a,H-D+4);
        for(const p of bridges){
          const x=p.x-cam;if(!seen(view,x,p.w))continue;
          const n=floor(p.w/82),pitch=p.w/n;
          for(let i=0;i<n;i++){const m=x+pitch*(i+.5),r=pitch*.4,top=D+16+r;if(m+r<a-2||m-r>b+2)continue;g.moveTo(m-r,H+9);g.lineTo(m-r,top);g.arc(m,top,r,PI,0,false);g.lineTo(m+r,H+9);g.closePath()}
        }
        g.fill('evenodd');
        for(const p of plan)if(p.type!=='tunnel'&&seen(view,p.x-cam-140,p.w+280))behind(g,c,p,p.x-cam,white);
        // Poles and their wire.
        const poles=rows.wire.list;
        for(const q of poles){const x=q.x-cam;if(x>a-20&&x<b+20)thing.pole(g,c,q,x)}
        g.strokeStyle=c.deep(.17);g.lineWidth=.8;g.beginPath();
        for(let i=1;i<poles.length;i++){const p=poles[i-1].x-cam,q=poles[i].x-cam;if(q-p>300||q<a||p>b)continue;for(const [d,y] of [[-9,D-78],[9,D-78]]){g.moveTo(p+d,y);g.quadraticCurveTo((p+q)/2+d,y+18,q+d,y)}}
        g.stroke();
        g.fillStyle=c.deep(.26,4);const o=cam%11;for(let x=floor((a+o)/11)*11-o;x<b;x+=11)g.fillRect(x,D+4.6,5,2.6);
        box(g,c.deep(.3,4),a,D+3.4,b-a,1.5);
        if(sky.cover>.02){g.globalAlpha=show*sky.cover;box(g,white,a,D+7,b-a,2.6);g.globalAlpha=show}

        // The train.
        g.fillStyle=c.lift(.085,4);for(const q of puffs){if(q.x<a-14||q.x>b+14)continue;g.globalAlpha=show*.8*ease(q.t*3)*(1-ease((q.t-1.4)/3));g.beginPath();g.arc(q.x,q.y+sin(q.p+q.t)*1.4,q.r,0,TAU);g.arc(q.x+q.r*.9,q.y+q.r*.3,q.r*.7,0,TAU);g.fill()}
        g.globalAlpha=show;
        const X=nose(),wheel=cam/3.3;
        for(const q of cars){const x=X-q.at;if(x>a-6&&x-104<b+6)carriage(g,c,q,x,wheel,white)}
        if(X>a-6&&X-98<b+210)engine(g,c,X,wheel,white);
        for(const p of plan)if(p.type!=='bridge'&&seen(view,p.x-cam-40,p.w+80))front(g,c,p,p.x-cam,white);
        mist(D+34,34,.3);
        slope(c.deep(.205),1.3,edgeY,14,3.4);
        row('fore',.25);
        // And what falls from the sky.
        if(sky.rain>.02){g.globalAlpha=show*sky.rain*.75;g.strokeStyle=view.dim?c.lift(.24,3.4):c.lift(.13,3.8);g.lineWidth=1.05;g.beginPath();const lean=(34+62*v/V)/250*13;for(const [x,y,q] of drops)if(x>a&&x<b){g.moveTo(x,y);g.lineTo(x-lean*q,y+13*q)}g.stroke()}
        if(sky.snow>.02){g.globalAlpha=show*sky.snow*.95;g.fillStyle=view.dim?c.lift(.34,2.6):c.lift(.17,3.4);g.beginPath();for(const [x,y,r] of flakes)if(x>a&&x<b){g.moveTo(x+r,y);g.arc(x,y,r,0,TAU)}g.fill()}
      },
      test:{
        state:()=>({v,cam,slow,kind:legAt(cam).kind,sky:{...sky},want:want.type,stop:stop?.name||'',next:plan.find(p=>p.type==='station'&&!p.done)?.name,people:stop?.people.map(q=>q.state)||[],cars:cars.length+1,night,moon:{...moon,x:(.09+.82*clamp(night))*s.w,up:night<1},train:[(nose()-long)*k,nose()*k,(D-15)*k],kinds:legs.map(l=>l.kind),objects:Object.values(rows).reduce((n,r)=>n+r.list.length,0)}),
        weather(t,now){dress(t);turn=NEVER;if(now){for(const n of ['rain','snow','fog','cloud'])sky[n]=want[n]||0;sky.cover=t==='snow'?1:0}},
        night(u,at){night=u;if(at)moon=window.deskMoon(at),look=NEVER},
        // Put the train somewhere: the middle of a stretch, or in front of a feature of it.
        go(kind,feature){
          for(let i=0;i<60;i++){
            const p=feature&&plan.find(p=>p.type===feature&&legAt(p.x+30).kind===kind&&!p.done&&p.x>cam);
            const l=legs.find(l=>l.kind===kind&&l.from>=cam-10);
            if(feature?p:l){cam=feature?p.x+p.w/2-C-(feature==='station'?420:0):l.from+(l.to-l.from)*.6;break}
            cam+=2500;extend();
          }
          for(const p of plan)if(p.type==='station'&&p.x+p.w/2-(nose()-long/2)<cam-1)p.done=true;
          stop=null;v=V;for(const r of Object.values(rows)){r.list=[];r.next=null}extend();populate();
        }
      }};
  }
  set(train,36);
  window.deskSeason.add({train});
})();
