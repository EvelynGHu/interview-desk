// 剪纸. Pictures cut from the page they lie behind. Nothing here brings a colour of
// its own: every shape is the paper of its pane, a step deeper or lighter, and at most one
// or two colours from the same card. The page itself is never washed over, the pictures
// stand on its lower edge, and the upper part is left to the words.
(()=>{
  'use strict';
  const {TAU,rnd,pick,clamp,ease,ripple,sheet,near,count}=window.deskSeason.kit;
  const {sin,cos,abs,min,max,hypot,PI,round,floor,ceil,exp,atan2}=Math,lerp=(a,b,u)=>a+(b-a)*u,RAD=PI/180;
  const range=(n,f)=>Array.from({length:max(0,n)},(_,i)=>f(i));
  const within=(v,x,y,r=0)=>x>v.x-r&&x<v.x+v.w+r&&y>v.y-r&&y<v.y+v.h+r;

  // ---------- Colour
  // Darker yellow made by a machine is khaki. Painters let it turn to amber, and blue to
  // indigo: a shade moves towards a warmer or a cooler neighbour as well as down.
  function bend(h,d){
    const a=((h/RAD)%360+360)%360,to=a>58&&a<=112?54:a>112&&a<150?146:a>=190&&a<266?266:a;
    return (a+clamp(to-a,-190*d,190*d))*RAD;
  }
  function palette(v){
    const {lch,rgb,tune,far}=window.deskCards,[L,C,h]=lch(v.page),night=v.dim&&L<.36;
    const css=p=>`rgb(${p.map(round).join(' ')})`,clear=(p,a)=>`rgb(${p.map(round).join(' ')} / ${a})`;
    const read=el=>['--glow','--solid'].map(k=>(getComputedStyle(el).getPropertyValue(k).match(/[\d.]+/g)||[]).slice(0,3).map(Number)).filter(x=>x.length===3);
    // The other colours of this card, those that stand out here, the most colourful first.
    const all=[...document.querySelectorAll('.deep-pane')].sort((a,b)=>(b===v.host)-(a===v.host)).flatMap(read);
    const own=[];
    for(const c of [...all,rgb(.72,.13,32*RAD),rgb(.8,.12,78*RAD),rgb(.72,.09,232*RAD)])
      if(lch(c)[1]>.05&&far(c,v.page)>.12&&own.every(o=>far(o,c)>.09))own.push(c);
    // Pale paper hardly has a colour to deepen, so its trace of one gets stronger. White and
    // grey have none: their shadows take the hue of another page of the card, but not yellow.
    const other=own.map(c=>lch(c)[2]).find(a=>{const d=(a/RAD+360)%360;return d<55||d>125})??h,hue=C<.006?other:h;
    // Orange may glow, a deep blue or green should not.
    const deg=(h/RAD+360)%360,most=deg<110||deg>330?.17:max(C,.105);
    const tint=d=>C<.012?[C+d*.22,bend(hue,d)]:[min(C*(1+d*.9)+d*clamp(C/.07)*.09+(C<.032?d*.1:0),most),bend(h,d*clamp(C/.07,.35))];
    // On a page that is nearly black already the paper can only get lighter.
    const deep=(d,least=4.6)=>tune(night?rgb(L+d*.95,C+min(.05,C*.4+.012),h):v.dim?rgb(max(min(L,.13),L-d*.8),C*(1-d*.9),bend(h,d*.5)):rgb(L-d,...tint(d)),v.text,least);
    const lift=(d,least=4.6)=>tune(rgb(min(.99,L+d),v.dim?C*(1+d):C*(1-min(.62,d*(L>.82?6.5:3))),h),v.text,least);
    const card=own.slice(0,4).map(c=>css(tune(c,v.text,4.4))),dots=own.slice(0,4).map(c=>css(tune(c,v.text,3)));
    const yellow=C>.055&&h/RAD>60&&h/RAD<118;
    const lamp=v.dim?tune(rgb(.75,.135,76*RAD),v.text,2.5):yellow?rgb(.99,.035,98*RAD):rgb(.935,.1,90*RAD);
    // Asked for many times in every frame, worked out once.
    const kept=new Map(),keep=(name,make)=>(d,m)=>{const key=name+d+'/'+m;let x=kept.get(key);if(x===undefined){if(kept.size>400)kept.clear();kept.set(key,x=make(d,m))}return x};
    const warm=own.slice(0,4).map(c=>{const a=(lch(c)[2]/RAD+360)%360;return a<80||a>345});
    return {deep:keep('d',(d,m)=>css(deep(d,m))),lift:keep('l',(d,m)=>css(lift(d,m))),veil:keep('v',(d,a)=>clear(d<0?deep(-d):lift(d),a)),card,dots,warm,moon:css(v.dim?tune(rgb(.92,.065,88*RAD),v.text,1.9):rgb(.965,.05,yellow?98*RAD:90*RAD)),lamp:css(lamp),ink:css(v.dim?rgb(.15,min(C,.04),h):deep(.4,3)),glow:a=>clear(lamp,a),night};
  }

  // ---------- Scissors
  const path=(g,pts)=>{g.beginPath();for(const p of pts)g.lineTo(p[0],p[1]);g.closePath()};
  const cut=(g,c,pts)=>{path(g,pts);g.fillStyle=c;g.fill()};
  const disc=(g,c,x,y,a,b=a,t=0)=>{g.fillStyle=c;g.beginPath();g.ellipse(x,y,max(0,a),max(0,b),t,0,TAU);g.fill()};
  const box=(g,c,x,y,w,h)=>{g.fillStyle=c;g.fillRect(x,y,w,h)};
  function line(g,c,w,...p){g.strokeStyle=c;g.lineWidth=w;g.beginPath();for(let i=0;i<p.length;i+=2)g.lineTo(p[i],p[i+1]);g.stroke()}
  // A smooth closed line through points.
  function smooth(g,c,pts){
    const n=pts.length,mid=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
    g.beginPath();g.moveTo(...mid(pts[n-1],pts[0]));
    for(let i=0;i<n;i++)g.quadraticCurveTo(pts[i][0],pts[i][1],...mid(pts[i],pts[(i+1)%n]));
    g.closePath();g.fillStyle=c;g.fill();
  }
  // Curves as points, so that cloth and skin can move. [x,y] starts, then six numbers each.
  function curve(start,...parts){
    let [x,y]=start;const out=[[x,y]];
    for(const [a,b,c,d,e,f] of parts){
      for(let i=1;i<=9;i++){const u=i/9,w=1-u;out.push([w*w*w*x+3*w*w*u*a+3*w*u*u*c+u*u*u*e,w*w*w*y+3*w*w*u*b+3*w*u*u*d+u*u*u*f])}
      x=e;y=f;
    }
    return out;
  }
  // A limb that gets thinner: points with a width each.
  function limb(g,c,...p){
    g.fillStyle=c;g.beginPath();
    for(let i=0;i<p.length-1;i++){
      const [x,y,r]=p[i],[X,Y,R]=p[i+1],a=atan2(Y-y,X-x)+PI/2,q=cos(a),z=sin(a);
      g.moveTo(x-q*r,y-z*r);g.lineTo(X-q*R,Y-z*R);g.lineTo(X+q*R,Y+z*R);g.lineTo(x+q*r,y+z*r);g.closePath();
      g.moveTo(x+r,y);g.arc(x,y,r,0,TAU);g.moveTo(X+R,Y);g.arc(X,Y,R,0,TAU);
    }
    g.fill();
  }
  // The outline of hills, from the left edge of the world to the right one.
  function ridge(g,c,s,at,step=8){
    g.beginPath();g.moveTo(-8,s.h+8);
    for(let x=-8;x<=s.w+step;x+=step)g.lineTo(x,at(x));
    g.lineTo(s.w+8,s.h+8);g.closePath();g.fillStyle=c;g.fill();
  }
  const still=(s,v,draw)=>v.own.still||=sheet(v.w,v.h,s.scale,q=>{q.translate(-v.x,-v.y);q.lineCap=q.lineJoin='round';draw(q)});
  const set=(make,pace,more)=>Object.assign(make,{under:true,whole:true,pace,reading:.36},more);
  const paint=v=>{v.c=palette(v)};
  // Where panes meet. Small things keep clear of these lines.
  const seams=s=>s.rooms().flatMap(r=>[r.x,r.x+r.w]).filter(x=>x>4&&x<s.w-4);

  // ---------- 对面那栋楼: one evening. Lights come on, people do what people do at
  // home, and go to bed. One of them is still writing.
  const jobs=['desk','plant','cat','cook','read','table','dance','lamp','hang'];
  function windows(s){
    const CYCLE=260;
    let k=1,blocks=[],panes=[],lit=[],writer=null,clock=rnd(6),hand=null,round_=0;
    const W=46,H=58;
    function plan(){
      k=clamp(s.h/800,.5,1.1);
      const rooms=s.rooms(),edges=seams(s),floor_=94*k,step=80*k;
      blocks=[];panes=[];
      let x=-rnd(20,70)*k,i=floor(rnd(4));
      while(x<s.w){
        const n=pick([2,3,3,4]),w=n*step+30*k,h=max(1.42,[2.5,3.5,1.6,3,4.1,2.1][i%6]+rnd(-.15,.15))*floor_;
        blocks.push({x,w,h:min(h,s.h*.52),tone:[.075,.125,.1,.15][i%4],roof:i%5,n});x+=w;i++;
      }
      for(const b of blocks)for(let f=0;(f+1)*floor_<b.h-8*k;f++)for(let q=0;q<b.n;q++){
        const x=b.x+15*k+q*step+(step-W*k)/2,y=s.h-b.h+(26+f*94)*k;
        if(y+H*k>s.h+20*k||edges.some(e=>e>x-7*k&&e<x+W*k+7*k)||x<4||x+W*k>s.w-4)continue;
        panes.push({x,y,w:W*k,h:H*k,b,seed:Math.random(),curtain:Math.random()<.4,job:'lamp',on:1e9,off:1e9,a:0,call:0});
      }
      choose();
      evening();
    }
    function choose(){
      // The desk stands where it can be seen: a pane with an empty lower half, low down.
      const words=new Map([...s.views].map(v=>[v,(v.host.querySelector('.lib-body')?.textContent.trim().length||0)/max(1,v.w)]));
      const quiet=[...words].sort((a,b)=>a[1]-b[1])[0]?.[0],inside=p=>quiet&&p.x>=quiet.x&&p.x+p.w<=quiet.x+quiet.w&&p.y+p.h<=quiet.y+quiet.h;
      const full=panes.filter(p=>p.y+p.h<s.h-3),good=full.filter(inside),mid=quiet?quiet.x+quiet.w/2:s.w/2;
      writer=(good.length?good:full.length?full:panes).slice().sort((p,q)=>abs(p.x-mid)-abs(q.x-mid)+(q.y-p.y)*.5)[0]||null;
    }
    function evening(){
      for(const p of panes){p.on=p.off=1e9;p.job='lamp'}
      if(writer){writer.on=6;writer.off=CYCLE-9;writer.job='desk'}
      // A quiet street: never more than five lights, and three people with the one at the
      // desk. When somebody goes to bed, a lamp comes on somewhere else.
      const rest=panes.filter(p=>p!==writer).sort(()=>Math.random()-.5),used=[],rooms=s.rooms();
      // A small pane has room for one of them, or the light would lie behind every line.
      const room=p=>rooms.find(r=>p.x>=r.x-1&&p.x<r.x+r.w&&p.y+p.h>r.y&&p.y<r.y+r.h),full=(p,now)=>{const r=room(p);return !r||[...now,writer].filter(q=>q&&room(q)===r).length>=clamp(floor(r.w*r.h/62000),1,4)};
      for(let at=2,i=floor(rnd(8));at<206&&rest.length;at+=rnd(5,13)){
        const now=used.filter(p=>p.off>at-2),people=now.filter(home).length+1;
        if(now.length>=4)continue;
        const k=rest.findIndex(p=>!full(p,now));
        if(k<0)continue;
        const [p]=rest.splice(k,1);
        p.on=at;p.off=min(at+rnd(38,86),CYCLE-26-rnd(12));
        p.job=people<3?range(8,j=>jobs[1+(i+j)%8]).find(j=>home({job:j})&&now.every(q=>q.job!==j))||'lamp':Math.random()<.45&&now.every(q=>q.job!=='cat')?'cat':'lamp';
        i+=1+floor(rnd(3));used.push(p);
      }
    }
    const home=p=>p.job!=='lamp'&&p.job!=='cat';
    const live=p=>clock>p.on&&clock<p.off;
    // Everybody is a few pieces of paper. The window is 46 by 58, the floor is at 58.
    function person(g,ink,x,y,lean=0,arm=null,arm2=null){
      g.fillStyle=ink;g.beginPath();g.arc(x+lean*1.4,y-31,4.6,0,TAU);g.fill();
      g.beginPath();g.moveTo(x-6.4,y);g.bezierCurveTo(x-7.6,y-12,x-7+lean,y-25,x-1.4+lean,y-25.6);g.bezierCurveTo(x+6.4+lean,y-25.6,x+7,y-12,x+6.6,y);g.fill();
      g.strokeStyle=ink;g.lineWidth=2.9;
      for(const p of [arm,arm2])if(p){g.beginPath();g.moveTo(x+lean+(p[0]>x?3:-3),y-21.5);g.quadraticCurveTo(p[2]??(x+p[0])/2,p[3]??(y-17),p[0],p[1]);g.stroke()}
    }
    const acts={
      desk(g,ink,c,t){
        // Typing, a sip of tea now and then, and sometimes a long look out.
        const u=t%46,sip=ease((u-24)/1.4)*(1-ease((u-29)/1.4)),rest=ease((u-37)/1.6)*(1-ease((u-42)/1.4)),tap=(1-sip)*(1-rest)*sin(t*9)*.7;
        box(g,ink,3,44,40,2.6);line(g,ink,2,7,46,7,60);line(g,ink,2,40,46,40,60);
        g.save();g.translate(0,rest*.8);person(g,ink,18,58,1.6-rest*2.4,[lerp(30,26,sip),lerp(41.5+tap,29,sip),25,40]);g.restore();
        cut(g,ink,[[29,43],[40,43],[42.6,32.4],[41,32],[38.4,41.6],[29,41.6]]);
        if(sip>.05){box(g,ink,25,26.6,3.6,4)}else box(g,ink,8,40.4,3.6,3.8);
        // The lamp.
        line(g,ink,1.3,11,44,6,30,13,21);cut(g,ink,[[10,24],[14.5,17],[19,21.5]]);
      },
      plant(g,ink,c,t){
        const u=t%19,pour=ease((u-3)/1.6)*(1-ease((u-9)/1.6));
        box(g,ink,24,49,20,2);
        for(const [x,r] of [[29,1],[39,.8]]){cut(g,ink,[[x-3.4*r,43.4],[x+3.4*r,43.4],[x+2.4*r,49],[x-2.4*r,49]]);for(const a of [-.8,-.25,.3,.85]){g.save();g.translate(x,43.6);g.rotate(a+sin(t*.8+x)*.04);disc(g,ink,0,-6*r,1.8*r,6*r);g.restore()}}
        person(g,ink,11,60,.6,[22,lerp(42,33,pour)]);
        g.save();g.translate(23.4,lerp(42,33,pour));g.rotate(pour*.55);box(g,ink,-2,-3,6,5);line(g,ink,1.2,4,1,8.4,-2.6);g.restore();
      },
      cat(g,ink,c,t){
        // On the sill, watching the street.
        box(g,ink,0,52,46,2.4);
        const w=sin(t*1.1)*3;
        g.fillStyle=ink;g.beginPath();g.moveTo(17,52);g.bezierCurveTo(15,42,19,36,22.4,34);g.bezierCurveTo(28,37,31.6,43,31,52);g.fill();
        const turn=sin(t*.31)*1.8;
        disc(g,ink,22.6+turn,30.4,5.4,4.7);cut(g,ink,[[18+turn,29],[18.2+turn,22.8],[22+turn,26.4]]);cut(g,ink,[[23.4+turn,26.4],[27.2+turn,22.8],[27.4+turn,29]]);
        g.strokeStyle=ink;g.lineWidth=2.4;g.beginPath();g.moveTo(29,50.6);g.bezierCurveTo(38,51.6,38+w*.3,44,36+w,40);g.stroke();
      },
      cook(g,ink,c,t){
        box(g,ink,22,43,24,2.4);box(g,ink,30,38.6,11,4.6);line(g,ink,1.6,41,40,45.4,39);
        person(g,ink,14,60,1.4,[31+sin(t*3.4)*2,37.6,24,37]);line(g,ink,1.3,31+sin(t*3.4)*2,37.6,34+sin(t*3.4)*3,32);
        g.strokeStyle=ink;g.lineWidth=1.1;const a=g.globalAlpha;
        for(const i of [0,1]){const u=(t*.32+i*.5)%1;g.globalAlpha=a*.5*sin(u*PI);g.beginPath();for(let q=0;q<=6;q++)g.lineTo(34+i*4+sin(q*1.1+t*1.6+i)*1.7,36-u*13-q*1.7);g.stroke()}
        g.globalAlpha=a;
      },
      read(g,ink,c,t){
        // An armchair under a lamp.
        g.fillStyle=ink;g.beginPath();g.roundRect(7,33,9,27,4);g.roundRect(7,46,27,14,4);g.fill();
        disc(g,ink,19,29.6+sin(t*.4)*.3,4.5);cut(g,ink,[[14.4,48],[14.8,37],[19,34.6],[23.4,37],[26,48]]);
        const page=ease((t%15-13)/.7)*(1-ease((t%15-13.9)/.7));
        cut(g,ink,[[24,44],[30,38.6],[31.4,40],[26,46]]);cut(g,ink,[[24,44],[lerp(20.6,28,page),lerp(37.6,37,page)],[lerp(22.4,29,page),lerp(37,38,page)],[26,45]]);
        line(g,ink,1.3,39,60,39,18);cut(g,ink,[[33,24],[36,14.6],[42,14.6],[45,24]]);
      },
      table(g,ink,c,t){
        line(g,ink,1.1,23,0,23,13);cut(g,ink,[[17,19.4],[20.4,12.4],[25.6,12.4],[29,19.4]]);
        box(g,ink,8,45.6,30,2.4);line(g,ink,2,23,46,23,60);
        const n=sin(t*.9)*.9,m=sin(t*.7+2)*.9;
        person(g,ink,7,61,1.2+n*.4,[17,44+max(0,sin(t*1.3))*-7]);person(g,ink,39,61,-1.2+m*.4,[29,44+max(0,sin(t*1.1+2.4))*-7]);
        cut(g,ink,[[19.6,42.8],[26.4,42.8],[25,45.8],[21,45.8]]);
      },
      dance(g,ink,c,t){
        const b=sin(t*2.6),q=abs(sin(t*2.6));
        g.save();g.translate(23,60);g.rotate(b*.07);g.translate(-23,-60);
        person(g,ink,23,58-q*1.6,b*1.6,[35+b*2,24-b*5,31,40],[11+b*2,27+b*5,15,41]);g.restore();
      },
      hang(g,ink,c,t){
        // Shirts to dry on the balcony.
        line(g,ink,1,0,17,46,17);
        for(const [x,p] of [[27,0],[38.6,1.4]]){const w=sin(t*1.2+p)*1.2;cut(g,ink,[[x-2,17.6],[x+2,17.6],[x+5.6,21.4],[x+4,24],[x+3+w,23],[x+3+w*1.6,34],[x-3+w*1.6,34],[x-3+w,23],[x-4,24],[x-5.6,21.4]])}
        person(g,ink,11,60,1,[17+sin(t*.7)*1.5,20,16,30],[14,21]);
        for(let x=3;x<46;x+=6.6)line(g,ink,1.1,x,49,x,60);box(g,ink,0,47.6,46,1.9);
      },
      lamp(g,ink,c,t,p){
        line(g,ink,1.1,p.seed*18+14,0,p.seed*18+14,12);const x=p.seed*18+14;cut(g,ink,[[x-6,18.6],[x-3,11.6],[x+3,11.6],[x+6,18.6]]);
        if(p.seed>.4){box(g,ink,p.seed*8,46,17,14);disc(g,ink,p.seed*8+7,42.6,2.5,4.4)}
      }
    };
    // Whoever is at home looks out when you come close, and waves.
    function hello(g,ink,t,k){
      g.globalAlpha*=k;person(g,ink,23,60,0,[36,24+sin(t*8)*2,34+sin(t*8)*2.4,36],[15,46,14,38]);
    }
    function roof(g,c,b){
      const y=s.h-b.h,x=b.x;
      box(g,c,x-3*k,y-4*k,b.w+6*k,7*k);
      if(b.roof===1){const q=x+b.w*.68;box(g,c,q-13*k,y-33*k,26*k,20*k);cut(g,c,[[q-15*k,y-32*k],[q,y-43*k],[q+15*k,y-32*k]]);for(const d of [-10,0,10])box(g,c,q+d*k-1,y-14*k,2,12*k)}
      if(b.roof===2){const q=x+b.w*.3;line(g,c,1.6*k,q,y,q,y-37*k);for(const [d,l] of [[36,11],[29,8],[22,5]])line(g,c,1.3*k,q-l*k,y-d*k,q+l*k,y-d*k)}
      if(b.roof===4){box(g,c,x+b.w*.52,y-23*k,38*k,20*k);box(g,c,x+b.w*.52-2*k,y-26*k,42*k,4*k)}
    }
    return {paint,
      size:plan,layout(){
        const now=s.rooms().map(r=>[r.x,r.w].map(round)).join(),old=writer;
        if(now!==s.lay){s.lay=now;plan();for(const v of s.views)v.own={}}else choose();
        if(writer!==old||now!==s.lay)evening();
        for(const p of panes)p.a=live(p)?1:0;
      },
      begin(part){clock=part*245;for(const p of panes)p.a=live(p)?1:0},
      point(x,y){hand={x,y,t:s.t}},stir(x,y){hand={x,y,t:s.t}},
      step(dt){
        clock+=dt;
        if(clock>CYCLE){clock=0;round_++;evening()}
        for(const p of panes){
          const here=hand&&s.t-hand.t<2.2&&hand.x>p.x-9*k&&hand.x<p.x+p.w+9*k&&hand.y>p.y-9*k&&hand.y<p.y+p.h+9*k;
          if(here&&!p.here&&!live(p))p.guest=5.5;
          p.here=here;p.guest=max(0,(p.guest||0)-dt);
          p.a=clamp(p.a+(live(p)||p.guest>0?dt*2.6:-dt*1.8));
          p.call=clamp(p.call+(here&&p.a>.8&&p.job!=='cat'?dt*2.4:-dt*1.6));
        }
      },
      draw(g,v){
        const {c}=v,show=ease(v.life/5);
        g.translate(0,(1-ease(v.life/4))*30*k);g.globalAlpha=show;g.lineCap=g.lineJoin='round';
        g.drawImage(still(s,v,g=>{
          // A second row of roofs far behind, one tone only.
          const far=c.deep(.032);
          for(let i=0,x=-30*k;x<s.w;i++){const w=[74,112,58,96,136][i%5]*k,h=[.47,.38,.53,.42,.35][(i*3)%5]*s.h;box(g,far,x,s.h-h,w+1,h);x+=w}
          for(const b of blocks){const wall=c.deep(b.tone);roof(g,wall,b);box(g,wall,b.x,s.h-b.h,b.w,b.h+4)}
          for(const p of panes){
            const dark=c.deep(p.b.tone+.05);
            box(g,dark,p.x,p.y,p.w,p.h);box(g,c.deep(p.b.tone-.035),p.x-3*k,p.y+p.h,p.w+6*k,3.4*k);
          }
        }),v.x,v.y,v.w,v.h);
        const ink=c.ink;
        for(const p of panes){
          if(p.a<=0||!within(v,p.x+p.w/2,p.y+p.h/2,p.w))continue;
          g.save();g.globalAlpha=show*ease(p.a);
          box(g,c.lamp,p.x,p.y,p.w,p.h);
          g.beginPath();g.rect(p.x,p.y,p.w,p.h);g.clip();g.translate(p.x,p.y);g.scale(k,k);
          const t=s.t+p.seed*40,call=ease(p.call);
          if(p.curtain&&p.job!=='hang'){g.fillStyle=c.deep(max(.04,p.b.tone-.045));for(const d of [0,1]){g.beginPath();g.moveTo(d*46,0);g.lineTo(d?35:11,0);g.quadraticCurveTo(d?38:8,34,d?42:4,60);g.lineTo(d*46,60);g.fill()}}
          if(p.job==='desk'||call<1){g.save();if(p.job!=='desk')g.globalAlpha*=1-call;acts[p.job](g,ink,c,t,p);g.restore()}
          if(call>0&&p.job!=='desk'){g.save();hello(g,ink,s.t,call);g.restore()}
          g.restore();
        }
      },
      test:{state(){const on=panes.filter(live);return {people:on.filter(home).length,lights:on.length,clock,windows:panes.length,writer:writer&&{x:writer.x,y:writer.y,w:writer.w,h:writer.h,job:writer.job}}}}};
  }

  // ---------- 晾衣绳: each pane has a line from side to side, and the washing on it is
  // cut from the other colours of the card.
  const cloth={
    shirt:{w:96,h:92,pegs:[-20,20],cut:[[-19,0],[-8,5],[8,5],[19,0],[48,20],[38,40],[25,33],[26,92],[-26,92],[-25,33],[-38,40],[-48,20]],fold:[[26,92],[12,92],[17,40],[25,33]]},
    stripe:{w:84,h:80,pegs:[-18,18],cut:[[-17,0],[-7,5],[7,5],[17,0],[42,17],[34,33],[23,28],[24,80],[-24,80],[-23,28],[-34,33],[-42,17]],bars:[34,46,58,70],half:23},
    trousers:{w:52,h:122,pegs:[-20,20],cut:[[-23,0],[23,0],[26,122],[6,122],[0,40],[-6,122],[-26,122]],fold:[[23,0],[26,122],[17,122],[14,10]]},
    dress:{w:92,h:128,pegs:[-13,13],cut:[[-17,0],[-10,0],[-7,15],[7,15],[10,0],[17,0],[18,44],[46,122],[24,128],[0,125],[-24,128],[-46,122],[-18,44]],fold:[[18,44],[46,122],[26,128],[9,48]]},
    towel:{w:58,h:86,pegs:[-24,24],cut:[[-29,0],[29,0],[29,86],[-29,86]],bars:[68,75],half:29},
    sheet:{w:148,h:112,pegs:[-66,0,66],cut:[[-74,0],[0,3],[74,0],[74,110],[24,113],[-28,110],[-74,112]],fold:[[74,0],[74,110],[46,112],[52,2]]},
    skirt:{w:78,h:66,pegs:[-15,15],cut:[[-18,0],[18,0],[39,62],[18,66],[0,64],[-18,66],[-39,62]],fold:[[18,0],[39,62],[22,66],[9,2]]},
    sock:{w:22,h:42,pegs:[-2],cut:[[-7,0],[6,0],[6,24],[18,31],[17,40],[4,41],[-7,31]],bars:[6],half:6.5}
  };
  // More points along every edge, so that cloth can bend.
  for(const q of Object.values(cloth))for(const key of ['cut','fold'])if(q[key])q[key]=q[key].flatMap((p,i,all)=>{const n=all[(i+1)%all.length],m=max(1,round(hypot(n[0]-p[0],n[1]-p[1])/11));return range(m,j=>[lerp(p[0],n[0],j/m),lerp(p[1],n[1],j/m)])});
  function laundry(s){
    let lines=[],birds=[],k=1,wait=rnd(8,16),gust=0;
    const sag=(l,x)=>{const u=(x-l.x)/l.w;return l.y+l.d*4*u*(1-u)};
    const wind=x=>.5+.5*sin(s.t*.43+x*.0021)*sin(s.t*.19+1.3)+.25*sin(s.t*.9+x*.004);
    function hangUp(){
      lines=[];birds=[];
      s.rooms().forEach((r,i)=>{
        const q=clamp(min(r.w/470,r.h/760),.42,1.06),l={x:r.x,w:r.w,y:r.y+r.h*(r.h>420?.54:.4),d:clamp(r.w*.042,8,26),k:q,things:[]};
        const bag=['shirt','trousers','dress','towel','stripe','skirt','sheet','sock'].sort(()=>Math.random()-.5);
        let x=r.x+rnd(26,50)*q,j=i;
        for(let turn=0;turn<14&&bag.length;turn++){
          const kind=bag.shift(),c=cloth[kind],n=kind==='sock'?pick([2,3]):1,need=(c.w*n+(n-1)*6)*q;
          if(x+need>r.x+r.w-24*q)continue;
          for(let a=0;a<n;a++){l.things.push({kind,x:x+c.w*q/2,c:j%4,p:rnd(TAU),b:0,v:0});x+=(c.w+6)*q}
          j++;x+=rnd(14,34)*q;
        }
        // Centre what there is.
        const last=l.things.at(-1);
        if(last){const spare=r.x+r.w-26*q-(last.x+cloth[last.kind].w*q/2);for(const t of l.things)t.x+=spare/2}
        lines.push(l);
      });
      k=lines.length?lines.reduce((a,l)=>a+l.k,0)/lines.length:1;
    }
    const still_=()=>{const l=pick(lines.filter(l=>l.things.length&&l.w>130));if(!l)return null;const t=l.things,gaps=[[l.x+8,t[0].x-cloth[t[0].kind].w*l.k/2],...t.slice(1).map((q,i)=>[t[i].x+cloth[t[i].kind].w*l.k/2,q.x-cloth[q.kind].w*l.k/2]),[t.at(-1).x+cloth[t.at(-1).kind].w*l.k/2,l.x+l.w-8]].filter(([a,b])=>b-a>16*l.k),q=pick(gaps);return q&&{l,x:(q[0]+q[1])/2}};
    function sparrow(g,c,b){
      const {l}=b,q=l.k*1.15,u=b.state==='sit'?1:b.state==='come'?ease(b.t/1.6):1-ease(b.t/1.5),y=sag(l,b.x)-1,air=1-u,flap=sin(b.t*22);
      g.save();g.translate(b.x+b.to*-air*150*q,y-air*(120+30*air)*q-(b.state==='sit'?max(0,sin(b.t*1.7+b.p)-.965)*60:0));g.scale(b.to*q,q);g.rotate(-air*.35);
      g.fillStyle=c;g.beginPath();g.moveTo(-17,-1);g.quadraticCurveTo(-10,-9,-3,-12);g.bezierCurveTo(-1,-19,8,-20,10,-14);g.lineTo(14.4,-12.4);g.lineTo(10,-11);g.bezierCurveTo(10,-4,3,-.6,-4,-1);g.lineTo(-17,2.4);g.closePath();g.fill();
      if(air>.04){g.beginPath();g.moveTo(3,-9);g.quadraticCurveTo(-3,-14-flap*13,-13,-9-flap*17);g.quadraticCurveTo(-7,-5,-1,-5);g.fill()}
      g.restore();
    }
    return {paint,size:hangUp,layout(){const now=s.rooms().map(r=>[r.x,r.w,r.y,r.h].map(round)).join();if(now!==s.lay){s.lay=now;hangUp()}},begin(){},
      stir(x,y,vx){
        for(const l of lines)for(const t of l.things){const h=cloth[t.kind].h*l.k,m=near(x,y,{x:t.x,y:sag(l,t.x)+h*.6},70*l.k+h*.5);if(m)t.v=clamp(t.v+vx*.0016*m,-3.2,3.2)}
        for(const b of birds)if(b.state==='sit'&&near(x,y,{x:b.x,y:sag(b.l,b.x)-10},70)){b.state='go';b.t=0;b.to=x<b.x?1:-1}
      },
      step(dt){
        for(const l of lines)for(const t of l.things){t.v+=(-t.b*7-t.v*1.9)*dt;t.b=clamp(t.b+t.v*dt,-.85,.85)}
        for(const b of birds){b.t+=dt;if(b.state==='come'&&b.t>1.6){b.state='sit';b.t=0}else if(b.state==='sit'&&b.t>b.long){b.state='go';b.t=0}}
        birds=birds.filter(b=>b.state!=='go'||b.t<1.5);
        if((wait-=dt)<0){
          wait=rnd(16,34);
          const p=birds.length<3&&still_();
          if(p&&birds.every(b=>abs(b.x-p.x)>14))birds.push({...p,state:'come',t:0,long:rnd(14,30),to:pick([-1,1]),p:rnd(TAU)});
        }
      },
      draw(g,v){
        const {c}=v,show=ease(v.life/2.5);
        g.lineCap=g.lineJoin='round';
        for(const l of lines){
          if(l.x>v.x+v.w||l.x+l.w<v.x)continue;
          const q=l.k;
          g.globalAlpha=show;g.strokeStyle=c.deep(.3);g.lineWidth=max(1,1.2*q);g.beginPath();for(let i=0;i<=24;i++)g.lineTo(l.x+l.w*i/24,sag(l,l.x+l.w*i/24));g.stroke();
          l.things.forEach((t,i)=>{
            const d=cloth[t.kind],arrive=ease((v.life-.4-i*.45)/1.3);
            if(arrive<=0)return;
            const w=wind(t.x),side=(w-.45)*.2+t.b*.55+sin(s.t*.8+t.p)*.018,wave=3.2+abs(t.b)*5+w*2,slope=atan2(sag(l,t.x+4)-sag(l,t.x-4),8);
            // Pinned at the top. The further down, the more it follows the wind.
            const move=([x,y])=>{const u=y/d.h;return [x+side*y*u*.9+sin(s.t*1.5+t.p-u*2.6)*wave*.42*u,y*(1-abs(side)*.16*u)+sin(s.t*1.25+t.p+x*.05)*wave*.3*u*u]};
            g.save();g.globalAlpha=show*arrive;g.translate(t.x,sag(l,t.x)+1);g.rotate(slope*.8);g.scale(q,q*lerp(.7,1,arrive));
            const paint_=c.card[t.c%c.card.length];
            cut(g,paint_,d.cut.map(move));
            g.save();path(g,d.cut.map(move));g.clip();
            if(d.fold){g.globalAlpha*=v.dim?.22:.13;cut(g,v.dim?'#000':c.deep(.5,1),d.fold.map(move))}
            if(d.bars){g.strokeStyle=c.lift(.2,4.4);g.lineWidth=t.kind==='stripe'?5:3.4;g.globalAlpha*=.8;for(const y of d.bars){g.beginPath();for(let x=-d.half-9;x<=d.half+9;x+=6)g.lineTo(...move([x,y]));g.stroke()}}
            g.restore();
            for(const x of d.pegs)box(g,c.deep(.34,3.6),x-1.5,-4.5,3,9);
            g.restore();
          });
          g.globalAlpha=show;
          for(const b of birds)if(b.l===l){g.globalAlpha=show*(b.state==='sit'?1:b.state==='come'?ease(b.t/.5):1-ease((b.t-.9)/.6));sparrow(g,c.deep(.4,3),b)}
        }
      },
      test:{state:()=>({lines:lines.length,things:lines.flatMap(l=>l.things).length,sway:max(0,...lines.flatMap(l=>l.things.map(t=>abs(t.b))))})}};
  }

  set(windows,50);set(laundry,42);
  window.deskCut=Object.freeze({palette,within,cut,disc,box,line,smooth,curve,limb,ridge,still,set,paint,seams,range,lerp,path});
  window.deskSeason.add({windows,laundry});
})();
