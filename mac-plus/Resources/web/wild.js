// 剪纸, out of doors: water with a school of fish and now and then a whale, a wood with a
// deer in it, flowers that grow while nobody writes, and rain on a window that has misted
// over. The same rule as in papercut.js: the paper of the pane, and one colour of its card.
(()=>{
  'use strict';
  const {TAU,rnd,pick,clamp,ease,ripple,sheet,near,count}=window.deskSeason.kit;
  const {within,cut,disc,line,smooth,curve,limb,ridge,still,set,paint,seams,range,lerp}=window.deskCut;
  const {sin,cos,abs,min,max,hypot,PI,round,floor,exp,atan2,sign}=Math;

  // The panes that reach the lower edge. Above them, in a stack, there is only sky.
  const low=s=>{const all=s.rooms(),end=all.filter(r=>r.y+r.h>s.h-6);return end.length?end:all};

  // ---------- 水下世界
  // The whale swims to the right, its nose at 150. Bends towards the tail.
  const whale={
    body:curve([150,0],[151,-9,143,-19,128,-25],[104,-36,66,-41,30,-40],[-8,-39,-34,-32,-60,-22],[-88,-12,-112,-6,-131,-5],[-133,-2,-133,2,-131,5],[-108,7,-82,13,-54,22],[-20,33,30,41,74,38],[116,35,149,24,150,0]),
    belly:curve([150,3],[128,11,92,11,52,16],[14,20,-22,18,-54,22],[-20,33,30,41,74,38],[114,35,146,26,150,3]),
    back:curve([-34,-31],[-44,-35,-54,-41,-64,-41],[-61,-34,-61,-27,-62,-20],[-52,-24,-43,-28,-34,-31]),
    fluke:curve([-122,-5],[-138,-7,-148,-25,-178,-33],[-179,-18,-170,-6,-155,1],[-168,8,-176,18,-174,33],[-148,27,-138,8,-122,5],[-120,2,-120,-2,-122,-5]),
    fin:curve([66,24],[58,40,40,60,14,71],[14,58,24,38,42,22],[50,18,60,18,66,24])
  };
  function ocean(s){
    let fish=[],weed=[],bubbles=[],big=null,wait=rnd(5,12),k=1,hand=null,goal=[];
    const bed=ripple(),floor_=x=>s.h-s.h*(.045+.022*bed(x/s.w*2.1));
    const swim=(p,q)=>[p[0],p[1]+sin(big.t*.95-(150-p[0])*.0105)*((150-p[0])/300)**1.9*21*(q||1)];
    function whale_(g,c){
      const b=big;
      g.save();g.translate(b.x,b.y+sin(b.t*.21)*9);g.scale(b.to*b.k,b.k);g.rotate(sin(b.t*.17)*.035);
      const skin=c.deep(.052),pale=c.deep(.03);
      cut(g,skin,whale.fluke.map(p=>{const q=swim(p);const u=.62+.38*cos(b.t*.95-3.4);return [q[0],q[1]-p[1]*(1-u)]}));
      cut(g,skin,whale.back.map(p=>swim(p)));cut(g,skin,whale.body.map(p=>swim(p)));
      cut(g,pale,whale.belly.map(p=>swim(p)));
      for(let i=0;i<5;i++){g.strokeStyle=skin;g.lineWidth=1.1;g.beginPath();for(let x=134-i*4;x>-14+i*6;x-=12)g.lineTo(...swim([x,13+i*4.6-(x>90?(x-90)*.2:0)]));g.stroke()}
      const flap=sin(b.t*.6)*.16;
      g.save();g.translate(58,22);g.rotate(flap);g.translate(-58,-22);cut(g,c.deep(.075),whale.fin);g.restore();
      disc(g,c.deep(.17),118,3,2.3);g.restore();
    }
    return {paint,begin(part){if(part>.4){big={x:s.w*.56,y:s.h*.47,to:1,k:1.15*k*clamp(s.w/900,.42,1.05),t:rnd(9)};wait=1e9}},
      size(){
        k=clamp(s.h/800,.55,1.15);
        const n=count(s,11500,14,96);
        while(fish.length<n){const i=fish.length,school=i%5===4?1:0;fish.push({x:rnd(s.w),y:rnd(.3,.85)*s.h,vx:rnd(-20,20),vy:0,k:(school?rnd(.62,.8):rnd(.9,1.4)),school,tone:rnd(.11,.22),p:rnd(TAU),gold:!school&&i%13===6,q:rnd(.86,1.14),dx:rnd(-1,1),dy:rnd(-1,1)})}
        fish.length=n;
        goal=[0,1].map(i=>({p:rnd(TAU),q:rnd(TAU),f:rnd(.05,.07)*(i?1.25:1)}));
        weed=[];
        for(let x=rnd(10,60);x<s.w;x+=rnd(90,230)*k)for(let i=0,m=pick([2,3,4]);i<m;i++)weed.push({x:x+i*rnd(9,17)*k,l:rnd(.07,.2)*s.h*(1-i*.14),p:rnd(TAU),w:rnd(4,6.5)*k,t:pick([.07,.1,.13])});
        for(const f of fish){f.x=clamp(f.x,0,s.w);f.y=clamp(f.y,0,s.h)}
      },
      point(x,y){hand={x,y,t:s.t}},stir(x,y,vx,vy){hand={x,y,t:s.t,v:hypot(vx,vy)}},
      step(dt){
        const here=hand&&s.t-hand.t<1.6,wide=88*k,own=13*k,pace=[40*k,30*k];
        goal.forEach((q,i)=>{q.x=s.w*(.5+.4*sin(s.t*q.f+q.p));q.y=s.h*(.55+.2*sin(s.t*q.f*1.7+q.q)+(i?.09:0))});
        for(const f of fish){
          // Everybody keeps a little distance, and does what the neighbours do.
          let n=0,ax=0,ay=0,cx=0,cy=0,sx=0,sy=0;
          for(const o of fish){
            if(o===f||o.school!==f.school)continue;
            const dx=o.x-f.x,dy=o.y-f.y,d=dx*dx+dy*dy;
            if(d>wide*wide)continue;
            n++;ax+=o.vx;ay+=o.vy;cx+=dx;cy+=dy;
            const room=own*(f.k+o.k)*.92;
            if(d<room*room){const m=Math.sqrt(d)||1;sx-=dx/m*(room-m);sy-=dy/m*(room-m)}
          }
          const g=goal[f.school],gx=g.x+f.dx*min(190*k,s.w*.24)-f.x,gy=g.y+f.dy*74*k-f.y,to=max(60,hypot(gx,gy));
          let fx=gx/to*24*k,fy=gy/to*20*k;
          if(n){fx+=(ax/n-f.vx)*.85+cx/n*.07+sx*3.4;fy+=(ay/n-f.vy)*.85+cy/n*.07+sy*3.4}
          fx+=sin(s.t*.7+f.p)*4;fy+=cos(s.t*.9+f.p*2)*4;
          const bed=floor_(f.x)-20*k;
          if(f.y>bed)fy-=(f.y-bed)*2.2;if(f.y<s.h*.14)fy+=(s.h*.14-f.y)*1.2;
          f.fear=max(0,(f.fear||0)-dt*.8);
          if(here){const m=near(hand.x,hand.y,f,112*k);if(m){const d=hypot(f.x-hand.x,f.y-hand.y)||1;fx+=(f.x-hand.x)/d*430*m*k;fy+=(f.y-hand.y)/d*430*m*k;f.fear=max(f.fear,m)}}
          f.vx+=fx*dt;f.vy+=fy*dt*.9;
          // Too slow: a stroke of the tail, towards where it wants to go anyway. Too fast: drag.
          const v=hypot(f.vx,f.vy)||1,most=pace[f.school]*(1.15+f.fear*2.5)*f.q,slow=v>most?lerp(v,most,clamp(dt*3)):v;
          if(abs(f.vx)<pace[f.school]*.6)f.vx+=(sign(gx)||1)*46*k*dt;
          f.vx*=slow/v;f.vy*=slow/v;f.vy=clamp(f.vy,-abs(f.vx)*.9-26*f.fear*k,abs(f.vx)*.9+26*f.fear*k);
          f.x+=f.vx*dt;f.y+=f.vy*dt;f.p+=dt*(3.4+slow*.09);
          f.a=(f.a??0)+(clamp(atan2(f.vy,abs(f.vx))*.8,-.6,.6)-(f.a??0))*clamp(dt*4);
          f.side=(f.side??sign(f.vx))+(sign(f.vx)-(f.side??sign(f.vx)))*clamp(dt*5);
        }
        if(big){big.t+=dt;big.x+=big.to*17*k*dt;big.y-=2.2*k*dt;if(big.to>0?big.x>s.w+200*big.k:big.x<-200*big.k){big=null;wait=rnd(40,90)}}
        else if((wait-=dt)<0){const to=pick([-1,1]),q=1.15*k*clamp(s.w/900,.42,1.05);big={x:to>0?-180*q:s.w+180*q,y:s.h*rnd(.42,.62),to,k:q,t:rnd(9)}}
        if(Math.random()<dt*.5&&bubbles.length<16){const w=pick(weed);if(w)for(let i=0;i<pick([1,2,3]);i++)bubbles.push({x:w.x+rnd(-4,4),y:floor_(w.x)-rnd(20),r:rnd(1.3,3.4)*k,p:rnd(TAU),d:i*.35})}
        for(const b of bubbles){if((b.d-=dt)>0)continue;b.y-=(17+b.r*5)*dt;b.x+=sin(s.t*2+b.p)*6*dt}
        bubbles=bubbles.filter(b=>b.y>s.h*.1);
      },
      draw(g,v){
        const {c}=v,show=ease(v.life/5);
        // Light from above, in broad quiet bands.
        for(let i=0;i<4;i++){
          const x=s.w*(.1+i*.27)+sin(s.t*.07+i*2)*s.w*.05,w=s.w*(.035+.02*sin(i*5+1)),l=s.h*(.72+.16*sin(i*3)),lean=s.h*.34;
          if(x-lean-w*3>v.x+v.w||x+w<v.x)continue;
          const p=g.createLinearGradient(0,0,0,l);p.addColorStop(0,c.veil(.055,.75));p.addColorStop(1,c.veil(.055,0));
          g.globalAlpha=show*(.62+.38*sin(s.t*.19+i*1.7));cut(g,p,[[x,-4],[x+w,-4],[x+w*2.4-lean,l],[x-w*.8-lean,l]]);
        }
        g.globalAlpha=show;
        if(big&&within(v,big.x,big.y,200*big.k))whale_(g,c);
        for(const w of weed){
          if(!within(v,w.x,s.h,40*k))continue;
          const base=floor_(w.x)+6,n=9,L=[],R=[],l=w.l*ease(s.grown/14);
          for(let i=0;i<=n;i++){const u=i/n,x=w.x+sin(s.t*.6+w.p-u*2.4)*u*13*k+sin(u*9+w.p)*2.2*k,y=base-l*u,q=w.w*(1-u)**.6*(.72+.28*sin(u*14+w.p));L.push([x-q,y]);R.unshift([x+q,y])}
          smooth(g,c.deep(w.t),[...L,...R]);
        }
        ridge(g,c.deep(.085),s,x=>floor_(x)+8*k,14);
        g.fillStyle=c.lift(.1);g.beginPath();for(const b of bubbles)if(b.d<=0&&within(v,b.x,b.y,5)){g.moveTo(b.x+b.r,b.y);g.arc(b.x,b.y,b.r,0,TAU)}g.fill();
        for(const f of fish){
          if(!within(v,f.x,f.y,18*k))continue;
          const q=f.k*k,tail=sin(f.p)*2.1;
          g.save();g.translate(f.x,f.y);g.scale((f.side<0?-1:1)*max(.25,abs(f.side))*q,q);g.rotate(f.a*1);
          g.fillStyle=f.gold?c.dots[0]:c.deep(f.tone+(f.school?-.03:0));
          g.beginPath();g.moveTo(9.4,0);g.bezierCurveTo(5.4,-4.5,-2.4,-4.4,-7.2,-.7+tail*.16);g.lineTo(-12.6,-4+tail);g.quadraticCurveTo(-10.6,tail*.6,-12.6,4+tail);g.lineTo(-7.2,.7+tail*.16);g.bezierCurveTo(-2.4,4.4,5.4,4.5,9.4,0);g.fill();
          g.restore();
        }
      },
      test:{state:()=>({fish:fish.length,whale:!!big,mean:[fish.reduce((a,f)=>a+f.x,0)/fish.length,fish.reduce((a,f)=>a+f.y,0)/fish.length],close:(p,r)=>fish.filter(f=>hypot(f.x-p.x,f.y-p.y)<r*k).length})}};
  }

  // ---------- 林间日影: trunks one behind another, light between them, and a deer.
  function forest(s){
    let k=1,rows=[],ferns=[],deer=null,wait=2,hand=null,motes=[];
    const hill=[ripple(),ripple(),ripple()],ground=(i,x)=>s.h*([.8,.865,.935][i]-[.018,.02,.014][i]*hill[i](x/s.w*[2.2,2.9,2.1][i]));
    // The deer looks to the right. Feet at 0, back at about 62.
    function animal(g,ink,pale,d){
      const {graze,step,walk,look,tail,buck}=d,gait=step*TAU;
      g.save();g.translate(d.x,ground(1,d.x)+5*k);g.scale(d.to*k*1.18,k*1.18);
      const bob=walk*abs(sin(gait))*1.1;
      // Four legs, each with a knee. The far pair first.
      const leg=(x,y,p,hind,c)=>{
        const w=walk*sin(gait+p),lift=walk*max(0,cos(gait+p))*6.5,foot=x+w*9.5+(hind?-1.5:.5);
        if(hind)limb(g,c,[x,y,7],[x+3+w*4,y+13,3.6],[x-5+w*6-lift*.3,y+25-lift*.6,1.9],[x-5.4+w*7-lift*.3,y+28-lift*.6,1.6],[foot-1,-2-lift,1.15],[foot+1.2,-.7-lift,1.5]);
        else limb(g,c,[x,y,5],[x+.2+w*4.4+lift*.35,y+17-lift*.35,2.1],[x+.6+w*5+lift*.35,y+21-lift*.35,1.5],[foot-lift*.35,-2-lift,1.1],[foot+1.8,-.7-lift,1.5]);
      };
      leg(-23+3*walk,-44-bob,PI,true,pale);leg(24-2*walk+(1-walk)*-1,-42-bob,0,false,pale);
      g.translate(0,-bob);
      smooth(g,ink,[[-38,-55],[-33,-63],[-21,-65],[-6,-62.6],[10,-62],[23,-65],[33,-67.5],[41,-60],[40,-48],[33,-39],[19,-35],[2,-37.5],[-14,-42.5],[-27,-43],[-37,-46]]);
      smooth(g,ink,[[-38,-59],[-29,-64],[-17,-58],[-14,-46],[-21,-36],[-29,-29],[-35,-36],[-40,-48]]);
      smooth(g,ink,[[22,-58],[33,-65],[41,-55],[37,-42],[30,-32],[23,-39],[19,-49]]);
      // Tail, with its pale underside when it is raised.
      g.save();g.translate(-36,-58);g.rotate(.5+tail*1.5);smooth(g,tail>.4?pale:ink,[[1,-2],[-4,-1],[-7,7],[-4,11],[0,6],[3,2]]);g.restore();
      const a=lerp(-1.13,.62,graze),b=lerp(.2,1.28,graze)+look*.12,N=lerp(39,41,graze),px=33+cos(a)*N,py=-57+sin(a)*N;
      smooth(g,ink,[[20,-63],[lerp(34,34,graze),lerp(-70,-66,graze)],[lerp(41,48,graze),lerp(-80,-56,graze)],[px-lerp(3.6,-2.4,graze),py-3.6],[px+3.8,py+lerp(-2,1,graze)],[px+lerp(2,-1.4,graze),py+5],[lerp(47,50,graze),lerp(-74,-39,graze)],[lerp(43,43,graze),lerp(-60,-43,graze)],[36,-44],[26,-50]]);
      g.save();g.translate(px,py);g.rotate(b);g.scale(.84,.84);
      // Head: brow, muzzle, jaw. Then the ears, and antlers on a buck.
      if(buck){g.strokeStyle=ink;g.lineCap=g.lineJoin='round';for(const [q,z] of [[1,1.7],[.86,1.5]]){g.save();g.translate(q<1?-1.4:1,-4);g.scale(q,q);g.rotate(-b*.75+(q<1?-.12:.06));g.lineWidth=z;g.beginPath();g.moveTo(0,0);g.bezierCurveTo(-6,-7,-9,-17,-3,-29);g.moveTo(-3.4,-6);g.quadraticCurveTo(3,-10,4.4,-17);g.moveTo(-6.4,-14);g.quadraticCurveTo(1,-18,2.4,-26);g.moveTo(-6,-20);g.quadraticCurveTo(-11,-24,-12,-30);g.stroke();g.restore()}}
      smooth(g,ink,[[-5,-3.5],[0,-6],[7,-4.6],[14,-1.4],[20,.4],[22,3],[19.5,5.4],[12,5.6],[5,6.4],[-3,5]]);
      for(const [t,c] of [[-2.5+sin(d.t*.9)*.05+d.ear*.5,ink],[-2.05-d.ear*.35,ink]]){g.save();g.translate(-3,-3.6);g.rotate(t+look*.2);g.fillStyle=c;g.beginPath();g.moveTo(0,-2.2);g.bezierCurveTo(5,-5.4,11,-4,14.4,0);g.bezierCurveTo(10,2.6,4,3,0,1.8);g.fill();g.restore()}
      g.restore();
      g.translate(0,bob);
      leg(-30,-45-bob,0,true,ink);leg(32,-44-bob,PI,false,ink);
      g.restore();
    }
    function come(){
      const rooms=low(s).filter(r=>r.w>150),r=pick(rooms.length?rooms:low(s));
      if(!r)return;
      const to=pick([-1,1]);
      deer={room:r,to,x:to>0?-90*k:s.w+90*k,goal:r.x+r.w*rnd(.4,.62),mode:'walk',t:rnd(9),age:0,graze:0,step:0,walk:1,look:0,tail:0,ear:0,buck:Math.random()<.5,meals:pick([2,3])};
      // Not all the way from the edge if that is far.
      const far=abs(deer.goal-deer.x);if(far>r.w*1.2)deer.x=deer.goal-to*r.w*1.2;
      deer.see=0;
    }
    return {paint,
      begin(part){if(part>.4){come();if(deer){deer.x=deer.goal;deer.mode='eat';deer.see=1;deer.walk=0;deer.age=rnd(2,5)}}},
      size(){
        k=clamp(s.h/800,.5,1.15);const edges=seams(s);
        rows=[[.024,46,13,[8,17]],[.052,120,24,[14,25]],[.098,300,60,[24,40]]].map(([tone,gap,loose,w],i)=>{
          const list=[];
          for(let x=rnd(gap)*k;x<s.w+40;x+=(gap+rnd(-loose,loose*2))*k){
            if(i===2&&edges.some(e=>abs(e-x)<30*k))continue;
            const q=rnd(...w)*k,at=rnd(.16,.5);
            list.push({x,w:q,lean:rnd(-.022,.022)*s.h,twigs:range(pick(i?[1,2,3]:[0,1]),()=>({y:at+rnd(-.12,.22),to:pick([-1,1]),l:rnd(1.4,3.2)*q,up:rnd(.5,1)}))});
          }
          return {tone,list};
        });
        ferns=[];for(let x=rnd(30);x<s.w;x+=rnd(26,96)*k)ferns.push({x,r:rnd(15,36)*k,n:pick([5,7]),p:rnd(TAU),b:0,v:0});
        motes=range(count(s,34000,8,34),()=>({x:rnd(s.w),y:rnd(.15,.85)*s.h,r:rnd(.8,1.9),p:rnd(TAU)}));
        if(deer){deer=null;wait=3}
      },
      point(x,y){hand={x,y,t:s.t}},
      stir(x,y,vx,vy){
        hand={x,y,t:s.t,v:hypot(vx,vy)};
        for(const f of ferns)if(near(x,y,{x:f.x,y:ground(2,f.x)-f.r*.6},f.r+34*k))f.v=clamp(f.v+vx*.0012,-1.6,1.6);
      },
      step(dt){
        for(const f of ferns){f.v+=(-f.b*9-f.v*2.4)*dt;f.b=clamp(f.b+f.v*dt,-.5,.5)}
        if(!deer){if((wait-=dt)<0)come();return}
        const d=deer,to=(n,x,r)=>{d[n]+=(x-d[n])*clamp(dt*r)},close=hand&&s.t-hand.t<1.8&&hypot(hand.x-d.x,(hand.y-ground(1,d.x)+40*k)*1.1);
        d.t+=dt;d.age+=dt;d.see=min(1,(d.see??1)+dt*.7);
        d.ear=max(0,d.ear-dt*3);if(Math.random()<dt*.35)d.ear=1;
        // It has seen you. Come slowly and it stays.
        if(close&&d.mode!=='run'){
          if(close<230*k&&d.mode==='eat'&&d.graze>.4){d.mode='look';d.age=0}
          if(close<150*k&&(hand.v||0)>700){d.mode='run';d.age=0;d.to=hand.x<d.x?1:-1}
        }
        if(d.mode==='walk'){to('walk',1,3);to('graze',0,2);if((d.goal-d.x)*d.to<0){d.mode='eat';d.age=0}}
        else if(d.mode==='eat'){to('walk',0,3);to('graze',d.age>1.4&&d.age<11?1:0,1.5);to('tail',0,3);if(d.age>13){d.age=0;if(d.meals--<=0){d.mode='leave'}else if(Math.random()<.55){const r=d.room,x=r.x+r.w*rnd(.25,.75);d.to=x>d.x?1:-1;d.goal=x;d.mode='walk'}else d.mode='look'}}
        else if(d.mode==='look'){to('walk',0,4);to('graze',0,4);to('look',sin(d.age*.8)*.8,2);if(d.age>5){d.mode='eat';d.age=0}}
        else if(d.mode==='leave'){to('graze',0,2);to('walk',1,2)}
        else{to('graze',0,7);to('walk',1.45,6);to('tail',1,8)}
        const v=(d.mode==='run'?168:d.mode==='walk'||d.mode==='leave'?22:0)*k*(d.mode==='run'?1:d.walk);
        d.x+=d.to*v*dt;d.step+=dt*(d.mode==='run'?2.5:v>0?.62:0);
        if(d.x<-100*k||d.x>s.w+100*k){deer=null;wait=rnd(18,46)}
      },
      draw(g,v){
        const {c}=v,show=ease(v.life/5);
        g.globalAlpha=show;g.lineCap='round';
        const trunk=(g,t,tone,i)=>{
          const y=ground(i,t.x)+10*k,w=t.w/2,paper=c.deep(tone);
          g.fillStyle=paper;g.beginPath();g.moveTo(t.x+t.lean-w*.72,-4);g.lineTo(t.x+t.lean+w*.72,-4);g.quadraticCurveTo(t.x+w*.86,y*.6,t.x+w,y-w*1.6);g.quadraticCurveTo(t.x+w*1.05,y-w*.3,t.x+w*2,y);g.lineTo(t.x-w*2,y);g.quadraticCurveTo(t.x-w*1.05,y-w*.3,t.x-w,y-w*1.6);g.quadraticCurveTo(t.x-w*.86,y*.6,t.x+t.lean-w*.72,-4);g.fill();
          for(const q of t.twigs){const y=q.y*s.h,x=t.x+t.lean*(1-q.y),l=q.l*1.5;g.beginPath();g.moveTo(x,y+w*.7);g.quadraticCurveTo(x+q.to*l*.5,y-l*.1,x+q.to*l,y-l*q.up);g.quadraticCurveTo(x+q.to*l*.36,y-l*.26,x,y-w*.6);g.fill()}
        };
        const back=v.own.back||=sheet(v.w,v.h,s.scale,q=>{q.translate(-v.x,-v.y);for(const i of [0,1]){for(const t of rows[i].list)trunk(q,t,rows[i].tone,i);ridge(q,c.deep([.038,.074][i]),s,x=>ground(i,x))}});
        g.drawImage(back,v.x,v.y,v.w,v.h);
        // Sun between the trunks. It moves as slowly as the day.
        for(let i=0;i<3;i++){
          const x=s.w*(.34+i*.33)+sin(s.t*.045+i*2.2)*s.w*.06,w=s.w*[.05,.085,.04][i],l=s.h*.86,lean=s.h*.42;
          if(x-lean-w>v.x+v.w||x+w*1.6<v.x)continue;
          const p=g.createLinearGradient(0,0,0,l);p.addColorStop(0,c.veil(.075,.62));p.addColorStop(.7,c.veil(.075,.4));p.addColorStop(1,c.veil(.075,0));
          g.globalAlpha=show*(.66+.34*sin(s.t*.16+i*2.1));cut(g,p,[[x,-4],[x+w,-4],[x+w*1.7-lean,l],[x-w*.4-lean,l]]);
        }
        if(deer&&within(v,deer.x,ground(1,deer.x)-50*k,110*k)){g.globalAlpha=show*ease(deer.see);animal(g,c.deep(.27,4),c.deep(.2),deer)}
        g.globalAlpha=show;
        const front=v.own.front||=sheet(v.w,v.h,s.scale,q=>{q.translate(-v.x,-v.y);for(const t of rows[2].list)trunk(q,t,rows[2].tone,2);ridge(q,c.deep(.125),s,x=>ground(2,x))});
        g.drawImage(front,v.x,v.y,v.w,v.h);
        g.fillStyle=c.deep(.125);
        for(const f of ferns){
          if(!within(v,f.x,ground(2,f.x),f.r*1.4))continue;
          const y=ground(2,f.x)+3*k;
          for(let i=0;i<f.n;i++){
            const u=i/(f.n-1)*2-1,a=u*1.12+sin(s.t*.5+f.p+i)*.03+f.b*(1-abs(u)*.4),l=f.r*(1.15-.3*abs(u)),tx=f.x+sin(a)*l,ty=y-cos(a)*l*.95,mx=f.x+sin(a*.45)*l*.62,my=y-l*.72,q=l*.085;
            g.beginPath();g.moveTo(f.x-1.4*k,y);g.quadraticCurveTo(mx-q,my,tx,ty);g.quadraticCurveTo(mx+q*1.4,my+q*1.4,f.x+1.4*k,y);g.fill();
          }
        }
        g.fillStyle=c.lift(.12,4);
        for(const m of motes){const x=m.x+sin(s.t*.12+m.p)*22,y=m.y+cos(s.t*.09+m.p*2)*14;if(!within(v,x,y,3))continue;g.globalAlpha=show*max(0,sin(s.t*.3+m.p*3))*.9;g.beginPath();g.arc(x,y,m.r,0,TAU);g.fill()}
      },
      test:{state:()=>({deer:deer&&{x:deer.x,mode:deer.mode,graze:deer.graze}}),set(mode){deer.mode=mode;deer.age=0;if(mode==='walk')deer.goal=deer.x+deer.to*300}}};
  }

  // ---------- 长出植物: a strip of meadow. Grows for about three minutes.
  const leafy=(g,x,y,a,l,w)=>{g.save();g.translate(x,y);g.rotate(a);g.beginPath();g.moveTo(0,0);g.quadraticCurveTo(l*.42,-w,l,0);g.quadraticCurveTo(l*.42,w,0,0);g.fill();g.restore()};
  // Each flower: height, and what sits on the stem. `at(u)` is a place on it with its
  // direction, `u` runs from the ground to the top, `o` is how far it has opened.
  const flowers={
    poppy:{h:[.13,.21],w:1.5,draw(g,c,q){
      for(const [u,d,l] of [[.12,1,26],[.2,-1,23],[.31,1,17]]){const p=q.at(u);if(q.up>u)leafy(g,p.x,p.y,p.a+d*.75,l*ease((q.up-u)*5),3.2)}
      const p=q.at(1);g.translate(p.x,p.y);g.rotate(p.a+PI/2+(1-q.o)*.9);
      g.fillStyle=q.ink;const r=11.5*lerp(.36,1,q.o),z=lerp(.5,1,q.o);
      g.beginPath();g.moveTo(0,2);g.bezierCurveTo(-r*1.3*z,1,-r*1.25*z,-r*1.12,-r*.5*z,-r*1.02);g.quadraticCurveTo(0,-r*.72,r*.5*z,-r*1.02);g.bezierCurveTo(r*1.25*z,-r*1.12,r*1.3*z,1,0,2);g.fill();
      if(q.o>.5){g.globalAlpha*=ease((q.o-.5)*2);g.fillStyle=c.deep(.3,3.6);g.beginPath();g.ellipse(0,-r*.36,2.7,2.1,0,0,TAU);g.fill()}
    }},
    daisy:{h:[.09,.16],w:1.3,draw(g,c,q){
      for(const [u,d,l] of [[.08,-1,19],[.15,1,21],[.4,-1,11]]){const p=q.at(u);if(q.up>u)leafy(g,p.x,p.y,p.a+d*.6,l*ease((q.up-u)*5),3)}
      const p=q.at(1);g.translate(p.x,p.y);g.rotate(p.a+PI/2);g.fillStyle=c.lift(.13,4);
      const n=11,r=9.6*ease(q.o);for(let i=0;i<n;i++)leafy(g,0,0,i/n*TAU+.2,r,2.5);
      g.fillStyle=q.ink;g.beginPath();g.arc(0,0,3*lerp(.6,1,q.o),0,TAU);g.fill();
    }},
    umbel:{h:[.17,.27],w:1.4,draw(g,c,q){
      for(const [u,d] of [[.16,1],[.3,-1],[.46,1]]){const p=q.at(u),l=ease((q.up-u)*4);if(l>0)for(let i=0;i<4;i++)leafy(g,p.x+cos(p.a+d*.8)*i*5*l,p.y+sin(p.a+d*.8)*i*5*l,p.a+d*(.8+(i%2?.6:-.6)*(i<3)),(12-i*1.6)*l,2)}
      const p=q.at(1);g.translate(p.x,p.y);g.rotate(p.a+PI/2);g.strokeStyle=g.fillStyle;
      for(let i=-4;i<=4;i++){const a=i*.27*lerp(.3,1,q.o),l=lerp(6,19,q.o)*(1-abs(i)*.028),x=sin(a)*l,y=-cos(a)*l;g.lineWidth=.8;g.strokeStyle=c.deep(.2);g.beginPath();g.moveTo(0,0);g.quadraticCurveTo(x*.4,y*.7,x,y);g.stroke();g.fillStyle=c.lift(.13,4);for(const [a,b] of [[0,0],[2,.8],[-2,.8],[.9,-1.3],[-.9,-1.3]]){g.beginPath();g.arc(x+a*q.o,y+b*q.o,1.25*lerp(.5,1,q.o),0,TAU);g.fill()}}
    }},
    lavender:{h:[.11,.19],w:1.2,draw(g,c,q){
      for(const [u,d,l] of [[.05,1,24],[.09,-1,27],[.16,1,16]]){const p=q.at(u);if(q.up>u)leafy(g,p.x,p.y,p.a+d*.34,l*ease((q.up-u)*5),1.5)}
      g.fillStyle=q.ink2;for(let i=0;i<9;i++){const u=.66+i*.038,p=q.at(u),z=ease(q.o*2-i*.1);if(z<=0||q.up<u)continue;for(const d of [-1,1])leafy(g,p.x,p.y,p.a+d*.7,5.6*z*(1-i*.045),1.9)}
    }},
    grass:{h:[.07,.2],w:0,draw(g,c,q){
      for(let i=0;i<q.n;i++){const u=i/(q.n-1)*2-1,l=q.l*(1-.35*abs(u))*q.up,x=u*5,a=u*.42+q.b*1.1;g.beginPath();g.moveTo(q.x+x-1.4,q.y);g.quadraticCurveTo(q.x+x+sin(a*.4)*l*.6,q.y-l*.6,q.x+x+sin(a)*l,q.y-cos(a)*l);g.quadraticCurveTo(q.x+x+sin(a*.4)*l*.6+1.6,q.y-l*.55,q.x+x+1.8,q.y);g.fill()}
    }},
    clock:{h:[.1,.17],w:1.2,draw(g,c,q){
      for(const [d,l] of [[1,27],[-1,24],[.5,19]])leafy(g,q.x,q.y,-PI/2+d*1.05,l*ease(q.up*2),3.1);
      const p=q.at(1);g.translate(p.x,p.y);g.strokeStyle=c.lift(.12,4);g.lineWidth=.8;const r=10.5*ease(q.o);
      for(let i=0;i<22;i++){const a=i*2.399,d=r*(.62+.38*((i*7%11)/11));if(i<(q.blown||0))continue;g.beginPath();g.moveTo(cos(a)*2,sin(a)*2);g.lineTo(cos(a)*d,sin(a)*d);g.stroke();g.fillStyle=c.lift(.15,3.8);g.beginPath();g.arc(cos(a)*d,sin(a)*d,1.15,0,TAU);g.fill()}
      g.fillStyle=c.deep(.2);g.beginPath();g.arc(0,0,2.2,0,TAU);g.fill();
    }}
  };
  function vine(s){
    let k=1,plants=[],seeds=[],fly=null,wait=rnd(30,50);
    const soil=ripple(),ground=x=>s.h-(7+5*soil(x/s.w*3))*k,breeze=x=>sin(s.t*.5-x*.006)*.5+sin(s.t*.23-x*.002+1)*.5;
    const grown=p=>s.grown-p.at;
    function shape(p){
      const up=ease(grown(p)/p.long)**.8,o=ease((grown(p)-p.long*.72)/(p.long*.42)),l=p.h*up,b=p.b+breeze(p.x)*.05+p.lean,y=ground(p.x)+3*k;
      const at=u=>{const q=u*l/k,a=-PI/2+b*(.35+u*1.5);return {x:p.x/k+sin(b*(.3+u*.72))*q,y:y/k-cos(b*(.3+u*.72))*q,a}};
      return {up,o,at,x:p.x/k,y:y/k,l:p.h/k,b:b*2,n:p.n,blown:p.blown};
    }
    return {paint,begin(){},
      size(){
        k=clamp(s.h/760,.55,1.25);plants=[];seeds=[];fly=null;
        const edges=seams(s),kinds=['poppy','daisy','umbel','lavender','clock','poppy','umbel','daisy'];
        let i=floor(rnd(8));
        for(const r of low(s))for(let x=r.x+rnd(8,20)*k;x<r.x+r.w-8*k;){
          // Tall and dense towards both sides of a pane, low in the middle.
          const u=(x-r.x)/r.w,side=abs(2*u-1)**1.5,kind=Math.random()<.42?'grass':kinds[i++%kinds.length],f=flowers[kind];
          plants.push({kind,x,h:s.h*rnd(...f.h)*lerp(.62,1.22,side),at:rnd(0,1)**.8*(1-side*.6)*95+rnd(1,5),long:rnd(26,48),b:0,v:0,lean:rnd(-.05,.05)-(u-.5)*.06,n:pick([3,4,5]),c:i,blown:0,p:rnd(TAU)});
          x+=rnd(9,26)*k*lerp(1.9,.72,side);
        }
        plants.sort((a,b)=>(a.kind==='grass')-(b.kind==='grass')||b.h-a.h);
      },
      stir(x,y,vx,vy){
        const fast=hypot(vx,vy);
        for(const p of plants){
          const top=ground(p.x)-p.h;if(y<top-26*k)continue;
          const m=1-abs(x-p.x)/(40*k);if(m<=0)continue;
          p.v=clamp(p.v+vx*.0011*m,-1.5,1.5);
          if(p.kind==='clock'&&fast>200&&p.blown<20&&grown(p)>p.long&&abs(y-top)<34*k){
            for(let n=0;n<2;n++){p.blown++;seeds.push({x:p.x+rnd(-8,8)*k,y:top+rnd(-8,8)*k,vx:vx*.05+rnd(-8,8),vy:-rnd(10,26),p:rnd(TAU),t:0})}
          }
        }
        if(fly&&near(x,y,fly,70*k)){fly.stay=0;fly.vy-=6}
      },
      step(dt){
        for(const p of plants){p.v+=(-p.b*10-p.v*2.2)*dt;p.b=clamp(p.b+p.v*dt,-.42,.42);if(p.blown&&!p.back)p.back=s.t+70;if(p.back&&s.t>p.back){p.blown=0;p.back=0}}
        for(const q of seeds){q.t+=dt;q.vx+=(9+breeze(q.x)*8-q.vx)*dt*.7;q.vy+=(-5+sin(s.t+q.p)*7-q.vy)*dt*.6;q.x+=q.vx*dt;q.y+=q.vy*dt}
        seeds=seeds.filter(q=>q.t<16&&q.x<s.w+20&&q.x>-20);
        // A butterfly, once there is something to sit on.
        const open=plants.filter(p=>p.kind!=='grass'&&p.kind!=='clock'&&grown(p)>p.long*1.1);
        if(fly){
          fly.t+=dt;
          const q=shape(fly.to),p=q.at(1),tx=p.x*k,ty=p.y*k-3*k,d=hypot(tx-fly.x,ty-fly.y);
          if(fly.stay>0&&d<7*k){fly.x=tx;fly.y=ty;fly.sit=1;if((fly.stay-=dt)<=0){fly.to=fly.left--<=0?{...fly.to,x:fly.x<s.w/2?-160:s.w+160,h:s.h*.6}:pick(open.length?open:[fly.to]);fly.sit=0;fly.stay=fly.left<0?0:rnd(4,9);fly.vy=-30}}
          else{
            fly.sit=0;fly.vx+=((tx-fly.x)/max(1,d)*46*k-fly.vx)*dt*1.5;fly.vy+=((ty-fly.y)/max(1,d)*46*k-fly.vy)*dt*1.5;
            fly.x+=(fly.vx+sin(fly.t*2.3)*22*k*min(1,d/60))*dt;fly.y+=(fly.vy+sin(fly.t*5.1)*30*k*min(1,d/50))*dt;
            if(fly.stay<=0&&fly.left>=0)fly.stay=rnd(4,9);
            if(fly.x<-60||fly.x>s.w+60||fly.t>140){fly=null;wait=rnd(25,60)}
          }
        }else if((wait-=dt)<0&&open.length){const e=pick([-1,1]);fly={x:e<0?-30:s.w+30,y:s.h*rnd(.4,.6),vx:-e*30,vy:0,t:0,to:pick(open),stay:rnd(4,9),left:pick([3,4,5]),sit:0}}
      },
      draw(g,v){
        const {c}=v,show=ease(v.life/2);
        g.globalAlpha=show;g.lineCap=g.lineJoin='round';
        for(const p of plants){
          if(!within(v,p.x,s.h-p.h*.5,p.h+40*k)||grown(p)<=0)continue;
          const f=flowers[p.kind],q=shape(p);
          if(q.up<=0)continue;
          q.ink=c.dots[p.c%min(2,c.dots.length)];q.ink2=c.dots[(p.c+1)%c.dots.length];
          g.save();g.scale(k,k);
          const green=c.deep(p.kind==='grass'?.1:.17);
          if(f.w){g.strokeStyle=green;g.lineWidth=f.w;g.beginPath();for(let i=0;i<=10;i++){const m=q.at(i/10);g.lineTo(m.x,m.y)}g.stroke()}
          g.fillStyle=green;f.draw(g,c,q);g.restore();
        }
        ridge(g,c.deep(.1),s,ground,10);
        g.strokeStyle=c.lift(.13,4);g.lineWidth=.9;
        for(const q of seeds){if(!within(v,q.x,q.y,9))continue;g.globalAlpha=show*ease(q.t*2)*(1-ease((q.t-12)/4));g.save();g.translate(q.x,q.y);g.rotate(sin(s.t+q.p)*.4);g.beginPath();for(const a of [-.7,-.25,.25,.7]){g.moveTo(0,3);g.lineTo(sin(a)*6,-cos(a)*5)}g.moveTo(0,3);g.lineTo(0,7);g.stroke();g.restore()}
        if(fly&&within(v,fly.x,fly.y,20)){
          const w=fly.sit?.3+.55*abs(sin(fly.t*1.3)):.25+.75*abs(sin(fly.t*13));
          g.globalAlpha=show;g.save();g.translate(fly.x,fly.y-(fly.sit?4*k:0));g.scale(k,k);g.rotate(fly.sit?-.25:clamp(fly.vx*.008,-.4,.4));
          g.fillStyle=c.dots.at(-1);for(const d of [-1,1]){g.save();g.scale(d*w,1);g.beginPath();g.moveTo(0,0);g.bezierCurveTo(3,-10,12,-11,11.5,-5);g.bezierCurveTo(11,-1,5,1,0,1);g.bezierCurveTo(6,1,9,4,7,7.5);g.bezierCurveTo(5,9.500,1,6,0,1);g.fill();g.restore()}
          g.strokeStyle=c.deep(.34,3.6);g.lineWidth=1.5;g.beginPath();g.moveTo(0,-3);g.lineTo(0,5);g.stroke();g.restore();
        }
      },
      test:{state:()=>({plants:plants.length,open:plants.filter(p=>grown(p)>p.long).length,bend:max(0,...plants.map(p=>abs(p.b)))})}};
  }

  // ---------- 雨打玻璃: the page is glass that has misted over. Drops run down and leave a
  // clear track, a hand can wipe it, and now and then somebody draws on it with a finger.
  const doodles={
    cat:[[[.2,.42],[.17,.1],[.34,.24],[.5,.21],[.66,.24],[.83,.1],[.8,.42],[.86,.6],[.74,.84],[.5,.92],[.26,.84],[.14,.6],[.2,.42]],[[.36,.5],[.36,.57]],[[.64,.5],[.64,.57]],[[.42,.7],[.46,.75],[.5,.69],[.54,.75],[.58,.7]],[[.02,.6],[.18,.63]],[[.02,.75],[.18,.72]],[[.98,.6],[.82,.63]],[[.98,.75],[.82,.72]]],
    fish:[[[.98,.24],[.8,.48],[.62,.7],[.36,.76],[.14,.62],[.03,.49],[.14,.35],[.36,.22],[.62,.28],[.8,.48],[.98,.76],[.93,.5],[.98,.24]],[[.22,.44],[.235,.45]],[[.4,.36],[.45,.49],[.4,.62]]],
    umbrella:[[[.06,.5],[.1,.28],[.27,.12],[.5,.07],[.73,.12],[.9,.28],[.94,.5]],[[.06,.5],[.17,.42],[.28,.5],[.39,.42],[.5,.5],[.61,.42],[.72,.5],[.83,.42],[.94,.5]],[[.5,.5],[.5,.86],[.46,.95],[.38,.95],[.35,.86]]],
    smile:[[[.5,.06],[.24,.13],[.08,.34],[.07,.62],[.23,.86],[.5,.94],[.77,.86],[.93,.62],[.92,.34],[.76,.13],[.5,.06]],[[.35,.36],[.35,.46]],[[.65,.36],[.65,.46]],[[.28,.62],[.37,.73],[.5,.77],[.63,.73],[.72,.62]]],
    boat:[[[.08,.66],[.2,.9],[.8,.9],[.92,.66],[.08,.66]],[[.48,.66],[.48,.06],[.84,.54],[.48,.54]],[[.4,.2],[.2,.54],[.4,.54],[.4,.2]]],
    house:[[[.18,.46],[.18,.92],[.82,.92],[.82,.46]],[[.06,.52],[.5,.1],[.94,.52]],[[.42,.92],[.42,.66],[.58,.66],[.58,.92]],[[.7,.28],[.7,.12],[.79,.12],[.79,.37]]]
  };
  function rain(s){
    // Everything that is clear is kept as a line and closes again from its oldest end.
    let tracks=[],drops=[],beads=[],art=null,wait=15,used=[],k=1,marks=[],most=8,spill=1,swipe=null;
    const LONG=17;
    const drop=(x,y,r)=>({x,y,r,v:0,p:rnd(TAU),q:rnd(.55,1.5),rest:rnd(.2,1.4),left:0,sx:1});
    function start(){
      const rooms=s.rooms().filter(r=>r.w>150&&r.h>220);if(!rooms.length)return;
      // Where there are the fewest words.
      const free=rooms.map(r=>{const v=[...s.views].find(v=>abs(v.x-r.x)<4&&abs(v.y-r.y)<4);return {r,n:v?(v.host.querySelector('.lib-body')?.textContent.trim().length||0)/r.w/r.h:9}}).sort((a,b)=>a.n-b.n)[Math.random()<.75?0:floor(rnd(rooms.length))].r;
      const names=Object.keys(doodles),left=names.filter(n=>!used.includes(n)),name=pick(left.length?left:names);
      used=[...used,name].slice(-4);
      const size=clamp(min(free.w*.36,free.h*.26),58,168)*rnd(.86,1.08),x=free.x+rnd(.14,.86)*(free.w-size)*.9+free.w*.02,y=free.y+free.h*rnd(.48,.62),tilt=rnd(-.1,.1);
      const place=([a,b])=>{const u=(a-.5)*size+rnd(-.008,.008)*size,w=(b-.5)*size;return [x+size/2+u*cos(tilt)-w*sin(tilt),y+size/2+u*sin(tilt)+w*cos(tilt)]};
      // A finger rounds the corners.
      const round_=p=>p.length<4?p:p.flatMap((q,i)=>{if(!i||i===p.length-1)return [q];const a=p[i-1],b=p[i+1];return range(5,j=>{const u=j/4,w=1-u,m=.36,l=[lerp(q[0],a[0],m),lerp(q[1],a[1],m)],r=[lerp(q[0],b[0],m),lerp(q[1],b[1],m)];return [w*w*l[0]+2*w*u*q[0]+u*u*r[0],w*w*l[1]+2*w*u*q[1]+u*u*r[1]]})});
      art={strokes:doodles[name].map(p=>round_(p.map(place))),i:0,j:0,u:0,pause:.3,r:clamp(size*.03,2.4,4.8),speed:size*1.25,size,name,pic:{lines:[],r:clamp(size*.03,2.4,4.8),t:s.t}};
      marks.push(art.pic);
    }
    function sketch(dt){
      if((art.pause-=dt)>0)return;
      let far=art.speed*dt;
      while(far>0&&art){
        const p=art.strokes[art.i],a=p[art.j],b=p[art.j+1];
        if(!b){
          // Water gathers at the lowest point of a line and runs.
          const end=p.reduce((m,q)=>q[1]>m[1]?q:m);
          if(p.length>3||Math.random()<.3)drops.push(Object.assign(drop(end[0]+rnd(-3,3),end[1]+art.r,rnd(2.4,3.6)*k),{rest:rnd(1.2,7)}));
          art.i++;art.j=art.u=0;art.pause=rnd(.16,.34);if(art.i>=art.strokes.length)art=null;return;
        }
        const d=hypot(b[0]-a[0],b[1]-a[1])||.01,go=min(far,d-art.u),at=u=>[lerp(a[0],b[0],u/d),lerp(a[1],b[1],u/d)];
        // The drawing is kept as lines, not wiped out of the mist: that way it stays crisp.
        if(!art.j&&!art.u)art.pic.lines.push([a]);
        const l=art.pic.lines.at(-1),q=at(art.u+go);if(art.u&&l.length>1&&art.u+go<d-.01)l[l.length-1]=q;else l.push(q);art.pic.t=s.t;
        art.u+=go;far-=go+.001;if(art.u>=d-.01){art.j++;art.u=0}
      }
    }
    return {paint,
      begin(part){if(part>.3){for(let i=0;i<260;i++){this.step(.05);s.t+=.05}wait=1}},
      size(){
        k=clamp(s.h/760,.7,1.15);
        beads=range(count(s,3000,40,360),()=>({x:rnd(s.w),y:rnd(s.h),r:rnd(0,1)**3*2.1+.6,g:rnd(.002,.012)}));drops=[];art=null;marks=[];tracks=[];swipe=null;most=count(s,90000,2,15);
      },
      stir(x,y,vx,vy){
        if(!swipe||s.t-swipe.at>.2)tracks.push(swipe={r:10*k,pts:[],wide:true});
        swipe.at=s.t;swipe.pts.push([x,y,s.t]);
        beads=beads.filter(b=>hypot(b.x-x,b.y-y)>12*k);
        if(Math.random()<.035&&drops.length<40)drops.push(Object.assign(drop(x+rnd(-7,7),y+9*k,rnd(2.4,3.4)*k),{rest:rnd(.8,4)}));
      },
      step(dt){
        marks=marks.filter(m=>s.t-m.t<40);
        for(const q of tracks){let i=0;while(i<q.pts.length&&s.t-q.pts[i][2]>LONG)i++;if(i)q.pts.splice(0,i)}
        tracks=tracks.filter(q=>q.pts.length||q===swipe&&s.t-q.at<.3);
        // New ones settle all the time, the largest let go.
        if(beads.length<count(s,3000,40,360)&&Math.random()<dt*24)beads.push({x:rnd(s.w),y:rnd(s.h),r:rnd(.7,1.3),g:rnd(.002,.014)});
        if(drops.length<most&&(spill-=dt)<0){spill=rnd(.5,2.4)*13/most;const x=rnd(s.w),y=rnd(-10,s.h*.62);drops.push(Object.assign(drop(x,y,rnd(2.3,3.9)*k),{rest:0,born:0}))}
        for(const b of beads){b.r+=b.g*dt*k;if(b.r>3.5*k&&drops.length<most&&Math.random()<dt*.35){b.gone=true;drops.push(drop(b.x,b.y,b.r*1.05))}}
        for(const d of drops){
          if((d.rest-=dt)>0)continue;
          // It hesitates, slips, and leaves a little of itself behind.
          const want=(16+d.r*13)*(.55+.45*sin(s.t*1.7+d.p)+.3*sin(s.t*4.1+d.p*2));
          d.v+=(max(1,want)-d.v)*dt*2.6;
          if(!d.track)tracks.push(d.track={r:d.r*.62,pts:[[d.x,d.y,s.t]]});
          d.y+=d.v*dt;d.x+=(sin(d.y*.029*d.q+d.p)*.17*d.q+sin(d.y*.09/d.q+d.p*2)*.13)*d.v*dt;d.r-=d.v*dt*.0026;d.born=min(1,(d.born??1)+dt*2);d.left+=d.v*dt;
          const l=d.track.pts.at(-1);if(!l||hypot(d.x-l[0],d.y-l[1])>5)d.track.pts.push([d.x,d.y,s.t]);
          if(d.left>rnd(13,42)){d.left=0;beads.push({x:d.x+rnd(-.8,.8),y:d.y-d.r*2,r:rnd(.7,1.35)*k,g:.004})}
          for(const b of beads)if(!b.gone&&abs(b.x-d.x)<d.r+b.r&&abs(b.y-d.y)<d.r+b.r+1){b.gone=true;d.r=min(5.4*k,Math.cbrt(d.r**3+b.r**3*.8))}
          if(Math.random()<dt*.16)d.rest=rnd(.3,1.8);
          if(d.y>s.h+9||d.r<1.1)d.gone=true;
        }
        beads=beads.filter(b=>!b.gone);if(beads.length>520)beads.splice(0,beads.length-520);
        drops=drops.filter(d=>!d.gone);
        if(art)sketch(dt);else if((wait-=dt)<0){wait=rnd(45,80);if(s.grown>13)start()}
      },
      draw(g,v){
        const {c}=v,show=ease(v.life/6);
        g.lineCap=g.lineJoin='round';g.globalAlpha=show;
        // Six steps from clear to closed, each an opaque colour, so nothing adds up where
        // two pieces meet.
        const steps=v.own.steps||=range(6,i=>c.deep(.085*(i+1)/6));
        for(let i=0;i<6;i++){
          g.strokeStyle=steps[i];
          for(const q of tracks){
            const p=q.pts;
            if(p.length<2||!p.some(a=>within(v,a[0],a[1],q.r+30)))continue;
            g.lineWidth=q.r*2*(q.wide?1:.72+.28*(i+1)/6);g.beginPath();
            let on=false;
            for(let j=1;j<p.length;j++){
              const f=1-(s.t-p[j][2])/LONG,at=min(5,floor(f**.7*6));
              if(at!==i){on=false;continue}
              if(!on)g.moveTo(p[j-1][0],p[j-1][1]);on=true;g.lineTo(p[j][0],p[j][1]);
            }
            g.stroke();
          }
        }
        g.strokeStyle=c.deep(.085);
        for(const m of marks){g.globalAlpha=show*(1-ease((s.t-m.t-24)/16));g.lineWidth=m.r*2;g.beginPath();for(const l of m.lines){g.moveTo(...l[0]);if(l.length<3)g.lineTo(l.at(-1)[0]+.01,l.at(-1)[1]);else{for(let i=1;i<l.length-1;i++)g.quadraticCurveTo(l[i][0],l[i][1],(l[i][0]+l[i+1][0])/2,(l[i][1]+l[i+1][1])/2);g.lineTo(...l.at(-1))}}g.stroke()}
        const body=c.deep(.17),light=c.lift(.1,4);
        g.fillStyle=c.deep(.085);g.globalAlpha=show;g.beginPath();
        for(const b of beads)if(within(v,b.x,b.y,4)){g.moveTo(b.x+b.r,b.y);g.arc(b.x,b.y,b.r,0,TAU)}
        g.fill();
        g.globalAlpha=show;
        for(const d of drops){
          if(!within(v,d.x,d.y,16))continue;
          const long=1+clamp(d.v/120)*.65,r=d.r*ease(d.born??1);
          g.save();g.translate(d.x,d.y);
          g.fillStyle=body;g.beginPath();g.moveTo(0,-r*1.5*long);g.bezierCurveTo(r*.5,-r*.9*long,r,-r*.4,r,r*.12);g.arc(0,r*.12,r,0,PI);g.bezierCurveTo(-r,-r*.4,-r*.5,-r*.9*long,0,-r*1.5*long);g.fill();
          g.fillStyle=light;g.beginPath();g.arc(0,r*.14,r*.68,.35,PI-.35);g.quadraticCurveTo(0,r*.62,r*.64,r*.38);g.fill();
          g.beginPath();g.arc(-r*.3,-r*.22,r*.2,0,TAU);g.fill();g.restore();
        }
      },
      test:{state:()=>({drops:drops.length,beads:beads.length,art:art?.name||'',used})}};
  }

  set(ocean,36);set(forest,42);set(vine,42);set(rain,36);
  window.deskSeason.add({ocean,forest,vine,rain});
})();
