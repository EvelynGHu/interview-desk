// Two silent visitors to 深度. The text is always drawn on top of them.
// No text is sampled, no event is consumed, and even the paper is imaginary.
(()=>{
  'use strict';
  const {TAU,rnd,clamp,ease}=window.deskSeason.kit;
  const mix=(a,b,t)=>a+(b-a)*t,sin=Math.sin,cos=Math.cos;
  function shape(g,fill,stroke,width=1){
    if(fill){g.fillStyle=fill;g.fill()}
    if(stroke){g.lineWidth=width;g.strokeStyle=stroke;g.stroke()}
  }
  function oval(g,x,y,a,b,fill,stroke,width,angle=0){
    g.beginPath();g.ellipse(x,y,a,b,angle,0,TAU);shape(g,fill,stroke,width);
  }
  function line(g,pts,stroke,width=1,fill){
    g.beginPath();for(const p of pts)g.lineTo(...p);if(fill)g.closePath();shape(g,fill,stroke,width);
  }
  // In always-on mode an occupied pane fades independently. All the motion
  // continues outside that pane, including the rest of a shared flight.
  function hush(s,dt){
    const now=performance.now();
    for(const v of s.views){
      const active=now-v.worked<20000;
      v.visitor=clamp((v.visitor??1)+dt*(active?-1.28:.68));
    }
  }
  function ink(g,v){
    g.save();
    g.lineJoin=g.lineCap='round';
    g.globalAlpha=ease(v.visitor??1)*ease(v.life/.75);
  }

  // ----- 小蜘蛛. The web, spinnerets and eight foot contacts live in one
  // corner coordinate system. Resizing the column never unpins a foot.
  function spider(s){
    const hub=[53,54],rim=[[56,-2],[92,-2],[169,-2],[126,49],[92,86],[54,121],
      [-2,164],[-2,91],[-2,55],[-2,22],[9,-2],[33,-2]];
    const phase=rnd(TAU),duration=30,joins=3*rim.length,guides=2*rim.length;
    const silk=[],lines=[],anchors=[],feet=[];
    let peepX=.28,peepY=.28,nod=0,handX=0,handY=0,seen=-1e5;
    let side=1,scale=1,x,y,anchor,mode='weave',age=0,lay=0,wait=0,
      gait=0,next=0,last=-1,pose,origin,retreat,angle=0,reach=0;
    const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
    const shift=(p,u,v)=>[p.at[0]+p.fx*u-p.fy*v,p.at[1]+p.fy*u+p.fx*v];
    const spin=(at,theta)=>({at,theta,fx:cos(theta),fy:sin(theta)});
    const bend=(p,t)=>along(along(p.a,p.c,t),along(p.c,p.b,t),t);
    // Dry guide turns and radial threads carry the feet. The capture thread
    // is then paid out in a single inward spiral between successive guides.
    function strand(a,b,pull,kind){
      const c=along(along(a,b,.5),hub,pull);
      if(pull)c[1]+=.44;
      const p={a,b,c,kind};
      lines.push(p);
      // Pre-divide the curves just once for the nearest-foot search.
      const n=pull?5:1;
      let prev=a;
      for(let j=1;j<=n;j++){
        const end=bend(p,j/n),dx=end[0]-prev[0],dy=end[1]-prev[1];
        anchors.push({p,prev,dx,dy,len:dx*dx+dy*dy,i:j-1,n});prev=end;
      }
      return p;
    }
    function knot(i,offset=0){
      if(i>joins)return hub;
      const r=rim[i%rim.length],d=dist(hub,r);
      const angle=Math.atan2(r[1]-hub[1],r[0]-hub[0]);
      const radius=46+6*cos(angle-.74)+1.6*sin(2*angle);
      const length=radius*(1-.82*i/joins)+.56*sin(i*1.5+phase)+offset;
      return along(hub,r,Math.min(d-.5,length)/d);
    }
    for(const r of rim)strand(hub,r,0,'spoke');
    for(let i=2;i<6;i++)strand(rim[i],rim[i+1],.091,'bridge');
    // Close the dry frame. The last span must meet its first spoke.
    const outside=i=>knot(i%rim.length,7.8);
    for(let i=0;i<rim.length;i++)strand(outside(i),outside(i+1),.047,'frame');
    let total=0,clock=0;
    function guide(i){return along(hub,knot(i%rim.length),i/guides)}
    // A sparse auxiliary spiral runs outwards. The denser capture
    // spiral comes back in, dismantling the supports as it passes.
    for(let i=-guides;i<=joins;i++){
      const dry=i<0,j=i+guides;
      const a=dry?guide(j):knot(i),b=dry?guide(j+1):knot(i+1),length=dist(a,b);
      const p=strand(a,b,.055+.022*sin(i*1.37),dry?'guide':'catch');
      const travel=(dry?.032:.026)*length*(1+.13*cos(i*1.91+phase));
      const tie=(dry?.115:.084)+.076*(.5+.5*sin(i*1.61))+(i%7===4?.14:0);
      Object.assign(p,{start:clock,travel,tie,d:total,length,hand:i%2?1:-1,dry});
      silk.push(p);total+=length;clock+=travel+tie;
    }
    for(let j=0;j<guides;j++){
      const a=silk[j];
      const next=silk.find((b,i)=>!b.dry&&(i-j)%rim.length===0&&dist(b.a,hub)<=dist(a.a,hub));
      a.retire=next?next.d+next.length:total-15;
    }
    // The small first whorl is already present when the visitor appears.
    const startAt=duration*silk[10].start/clock;
    function onSilk(d){
      const p=silk.find(q=>q.d+q.length>=d)||silk.at(-1);
      return bend(p,clamp((d-p.d)/p.length));
    }
    // The centre of mass follows a short chord. Its front swings into
    // the turn before the abdomen reaches the attachment point.
    function walk(seconds){
      const t=Math.min(duration,seconds)*clock/duration;
      const seg=silk.find(q=>q.start+q.travel+q.tie>=t)||silk.at(-1);
      const u=clamp((t-seg.start)/seg.travel),pause=clamp((t-seg.start-seg.travel)/seg.tie);
      const f=mix(u,ease(u),.67),d=seg.d+seg.length*f;
      const tip=bend(seg,f),end=onSilk(d+10.1);
      const forward=d>total-1.2?hub:end;
      const back=d>total-1.2?onSilk(total-1.2):tip;
      const theta=Math.atan2(forward[1]-back[1],forward[0]-back[0]);
      const at=along(tip,end,.54),p=spin(at,theta);
      const lean=ease((f-.77)/.23)*(1-ease(pause));
      const target=shift(spin(tip,theta),6.36,.91*seg.hand);
      p.at=along(shift(p,.12*sin(d*.66),.19*cos(d*.57)),target,lean);
      p.roll=.143*seg.hand*lean;
      return Object.assign(p,{tip,d,seg,f,pause});
    }
    // Forelegs feel along the next spoke. Middle legs take the weight.
    // The last pair has the reach to feed silk beneath the abdomen.
    const span=[16.9,14.1,13.2,16.2];
    for(const sign of [-1,1])for(let i=0;i<4;i++){
      feet.push({i,sign,span:span[i],forward:[10.5,4.8,-3.1,-9.6][i],
        out:[7.1,10.1,9.5,8.1][i],offset:rnd(TAU),air:0,held:0});
    }
    function goal(p,l,lead=0){
      const feel=l.i===0?1.5*sin(gait*5.8+l.offset):0;
      return shift(p,l.forward+lead+feel,l.sign*l.out);
    }
    function support(p,l,aim){
      let best=Infinity,foot;
      for(const z of anchors){
        if(z.p.d!==undefined&&z.p.d+z.p.length>pose.d||z.p.retire<=pose.d+4)continue;
        const dx=aim[0]-z.prev[0],dy=aim[1]-z.prev[1];
        const u=clamp((dx*z.dx+dy*z.dy)/z.len);
        const x=z.prev[0]+u*z.dx,y=z.prev[1]+u*z.dy;
        let cost=(x-aim[0])**2+(y-aim[1])**2;
        if(cost>=best)continue;
        const a=x-p.at[0],b=y-p.at[1],r=Math.hypot(a,b);
        const lateral=l.sign*(p.fx*b-p.fy*a);
        cost+=5*Math.max(0,r-l.span*.89)**2+4*Math.max(0,2-lateral)**2;
        if(l.toe)cost+=.23*((x-l.toe[0])**2+(y-l.toe[1])**2);
        if(cost>=best)continue;
        for(const other of feet){
          const q=other.land||other.toe;
          if(q&&other!==l&&(q[0]-x)**2+(q[1]-y)**2<5)cost+=12;
        }
        if(cost<best){best=cost;foot=bend(z.p,(z.i+u)/z.n)}
      }
      return foot;
    }
    function setFeet(){
      for(const l of feet){l.toe=l.land=null;l.air=l.held=l.lift=0}
      for(const l of feet)l.toe=support(pose,l,goal(pose,l));
      next=0;last=-1;
    }
    function footholds(dt){
      let moving=0,pick=-1,best=.69;
      next-=dt;
      for(const [j,l] of feet.entries()){
        if(l.air>0){
          // Once planted, the end of each tarsus stays at exactly the same
          // point in the web until the next release, including in a turn.
          l.air=Math.max(0,l.air-dt);
          const t=1-l.air/l.time,f=ease(t),curve=sin(Math.PI*t);
          l.lift=curve;
          const a=along(l.take,l.land,f);
          l.toe=along(a,pose.at,curve*(l.i===0?.068:.17));
          if(l.i===0){
            const probe=curve*(2.3+sin(4*t+l.offset));
            const sweep=l.sign*cos(t*Math.PI)*1.6;
            l.toe[0]+=(pose.fx-pose.fy*sweep)*probe;
            l.toe[1]+=(pose.fy+pose.fx*sweep)*probe;
          }
          if(l.air){moving++;continue}
          l.toe=l.land;l.land=null;l.held=0;l.lift=0;
        }
        l.held+=dt;
        if(next>0||l.held<.095)continue;
        const err=dist(goal(pose,l),l.toe);
        const taut=dist(pose.at,l.toe)-l.span*.82;
        const front=l.i===0&&l.sign===pose.seg.hand&&pose.f>.36&&l.held>.18;
        const score=err/7.8+Math.max(0,taut)*.68+(front?.74:0)
          +Math.min(.35,l.held*.47)-(last===j?.36:0);
        if(score>best&&!(taut<1.1&&l.i<2&&feet.some(f=>f!==l&&f.i<2&&f.sign===l.sign&&f.air>.059))){
          pick=j;best=score
        }
      }
      if(pick<0||moving>=(best>2.65?4:3))return;
      const l=feet[pick],look=walk(lay+(l.i===0?.206:.17));
      const target=support(look,l,goal(look,l,.39));
      if(dist(target,l.toe)<1.2){l.held=.03;return}
      l.take=l.toe;l.land=target;l.time=l.air=Math.max(.095+.021*sin(gait*3.2+l.offset)+(l.i===0?.025:0),dist(l.toe,target)/125);
      next=.018+.008*(1+sin(gait*7+l.offset));last=pick;
    }
    function frame(g,c){
      const alpha=g.globalAlpha*(mode==='gone'?1-ease((age-1.1)/3.1):1);
      if(alpha<.001)return;
      g.save();
      const w=clamp(scale*.36+.36,.49,.74)/scale;
      const sheen=g.createLinearGradient(0,0,130,128),p=.5+.21*sin(s.t*.46+phase);
      sheen.addColorStop(0,c.thread);sheen.addColorStop(p-.18,c.thread);
      sheen.addColorStop(p,c.silver);sheen.addColorStop(p+.18,c.thread);sheen.addColorStop(1,c.thread);
      for(const [kind,amount] of [['spoke',.57],['bridge',.62],['frame',.48],['catch',.74]]){
        g.globalAlpha=alpha*amount;
        g.beginPath();
        for(const q of lines){
          if(q.kind!==kind)continue;
          if(kind==='catch'&&q.d+q.length>reach)break;
          g.moveTo(...q.a);g.quadraticCurveTo(...q.c,...q.b);
        }
        shape(g,null,sheen,w);
      }
      for(let j=0;j<guides;j++){
        const q=silk[j],remain=1-ease((reach-q.retire)/14);
        if(q.d+q.length>reach)break;
        if(remain<=0)continue;
        g.globalAlpha=alpha*.46*remain;g.beginPath();
        g.moveTo(...q.a);g.quadraticCurveTo(...q.c,...q.b);shape(g,null,sheen,w*.9);
      }
      g.globalAlpha=alpha*.71;
      if(mode==='weave'){
        // The working end stays under tension between the previous spoke,
        // the rear comb and the spinnerets until the next knot is fastened.
        const {seg,f,tip}=pose;
        const end=shift(pose,-6.4*cos(pose.roll),-6.4*sin(pose.roll));
        const q=along(seg.a,seg.c,f);
        g.beginPath();g.moveTo(...seg.a);
        g.quadraticCurveTo(...q,...tip);g.lineTo(...end);
        shape(g,null,c.thread,w);
      }
      g.restore();
    }
    function depart(kind){
      if(mode!=='weave'&&mode!=='survey')return;
      origin=pose.at;angle=pose.theta;
      retreat=feet.map(l=>l.toe);mode=kind;age=0;
    }
    function withdraw(){depart('rush')}
    function point(a,b){
      const d=Math.hypot(a-x,b-y);
      if(d<155){handX=(a-x)*-side/(1+d);handY=(b-y)/(1+d);seen=gait}
      if(y>=0&&d<Math.max(30,45*scale))withdraw();
    }
    function place(){
      x=side>0?s.w-pose.at[0]*scale:pose.at[0]*scale;y=pose.at[1]*scale;
      anchor=mode==='survey'?(side>0?s.w-hub[0]*scale:hub[0]*scale):x;
    }
    function suspended(drop){
      // A spider hanging from a single dragline curls its legs. On climbing
      // back, its forelegs alternately gather short lengths of thread.
      const rising=mode!=='survey',t=age*(mode==='rush'?19:8.1);
      for(const [j,l] of feet.entries()){
        const grip=rising&&l.i<2,beat=sin(t+l.offset+l.sign*1.5);
        const a=grip?l.forward*.7+beat*2.1:l.forward*.69+.73*sin(t*.69+l.offset);
        const b=grip?1.4+beat:l.out*(.59+.16*cos(t*.54+l.offset));
        const p=shift(pose,a,b*l.sign);
        l.toe=along(retreat[j],p,ease(drop));l.lift=0;
      }
    }
    function advance(dt){
      gait+=dt;age+=dt;
      if(mode==='weave'){
        lay=Math.min(duration,lay+dt);pose=walk(lay);reach=pose.d;
        footholds(dt);
        if(lay>=duration){
          mode='survey';age=0;wait=rnd(10,15);angle=pose.theta;
          retreat=feet.map(l=>l.toe);
        }
      }else if(mode==='survey'){
        const drop=ease((age-3)/4.8);
        const at=[hub[0]+drop*(3.6*sin(age*1.34+phase)+1.5*sin(age*.61)),
          hub[1]+drop*(99+2*sin(age*2.1+phase))];
        pose=spin(at,angle+Math.atan2(cos(angle),sin(angle))*ease((age-1.8)/2.3));
        suspended((age-1.8)/2.3);
        if(age>wait)depart('climb');
      }else if(mode==='climb'||mode==='rush'){
        const rush=mode==='rush',t=clamp(age/(rush?.55:3.35));
        const turn=Math.atan2(-cos(angle),-sin(angle));
        pose=spin([origin[0],mix(origin[1],-22,ease(t))],angle+turn*ease(t*3.6));
        suspended(t*8.35);
        if(t>=1){mode='gone';wait=rnd(13,21);age=0}
      }
      const watch=gait-seen<1.44;
      const u=watch?handX:.77*pose.fx+.17*sin(gait*1.81);
      const v=watch?handY:.58*pose.fy+.31*sin(gait*1.3);
      peepX+=(u-peepX)*(1-Math.exp(-dt*12));
      peepY+=(v-peepY)*(1-Math.exp(-dt*9));
      nod+=(peepX-nod)*(1-Math.exp(-dt*6.8));
      place();
    }
    function begin(part=0){
      mode='weave';age=part?1.5:0;lay=part?duration*clamp(part):startAt;
      pose=walk(lay);reach=pose.d;setFeet();place();
    }
    function step(dt){
      hush(s,dt);
      if(mode==='gone'){
        age+=dt;
        if(age<wait||performance.now()-s.worked<20000)return age<4.5;
        begin();
      }
      for(let r=dt;r>1e-6;r-=1/60)advance(Math.min(r,1/60));
    }
    function leg(g,c,l){
      const {sign:d,i,span:L}=l;
      const root=shift(pose,2-i*1.28,d*2.1);
      let toe=l.toe;
      if(i===3&&mode==='weave'&&pose.seg.hand===d){
        const {dry}=pose.seg;
        const grab=ease(dry?(pose.f-.09)/.65:(pose.f-.61)/.31)*(1-ease(pose.pause));
        toe=along(toe,pose.tip,grab);
      }
      // The sleeve rolls smoothly around a bent joint. The point of
      // contact with a strand still stays pinned until the foot lifts.
      const len=Math.max(.01,dist(root,toe)),dx=(toe[0]-root[0])/len,dy=(toe[1]-root[1])/len;
      const h=(i<2?d:-d)*(.27+.096*l.lift)*L*Math.sqrt(clamp(1.36-(len/L)**2,.26,1.18));
      const joint=(u,v)=>[root[0]+dx*len*u-dy*v,root[1]+dy*len*u+dx*v];
      const knee=joint(.52,h),a=joint(.45,h*1.16),b=joint(.68,h*.92),u=joint(.86,-h*.047);
      const w=clamp(.77+.23/scale,.93,1.39);
      g.beginPath();g.moveTo(...root);g.bezierCurveTo(...joint(.18,h*.36),...a,...knee);
      g.bezierCurveTo(...b,...u,...toe);shape(g,null,c.ink,.92*w);
      g.beginPath();g.moveTo(...root);
      g.bezierCurveTo(...joint(.18,h*.33),...a,...knee);shape(g,null,c.ink,1.3*w);
    }
    // Two round pieces of paper and two eyes that follow the pointer.
    function body(g,c){
      const beat=gait%7.57,blink=t=>ease((beat-t)/.068)*(1-ease((beat-t-.115)/.135)),open=1-Math.max(blink(.87),blink(4.53),blink(4.89)*.89);
      for(const l of feet)leg(g,c,l);
      const [ax,ay]=shift(pose,-4.6,0),[hx,hy]=shift(pose,3.1,0);
      oval(g,ax,ay,6.5,5.7,c.ink,null,0,pose.theta);
      oval(g,hx,hy,4.4,4.2,c.ink);
      for(const [u,v,r] of [[-6.6,0,1.35],[-3.6,1.7,.8],[-3.6,-1.7,.8]])oval(g,...shift(pose,u,v),r,r,c.mark);
      for(const d of [-1,1]){
        const x=hx+d*1.75,y=hy-.5;
        oval(g,x,y,1.45,1.45*Math.max(.12,open),c.white);
        if(open>.3)oval(g,x+peepX*.55,y+peepY*.5,.72,.72*open,c.pupil);
      }
    }
    function draw(g,v){
      ink(g,v);g.translate(side>0?s.w:0,0);g.scale(-side*scale,scale);
      if(mode==='weave')g.globalAlpha*=ease(age/1.4);
      frame(g,v.c);
      if(mode!=='gone'){
        if(mode!=='weave'){
          const start=mode==='survey'||mode==='climb'&&pose.at[1]>hub[1]?hub:[pose.at[0],-1];
          g.save();g.globalAlpha*=.6;line(g,[start,pose.at],v.c.thread,.65/scale);g.restore();
        }
        body(g,v.c);
      }
      g.restore();
    }
    return {
      size(){
        scale=Math.min(clamp(Math.min(s.w/472,s.h/395),.32,1.06),s.w/190,s.h/184);
        if(!pose)begin();else place();
      },
      begin,
      paint(v){
        const c=window.deskCut.palette(v);
        v.c={thread:c.deep(.24,3.6),silver:c.deep(.12,3.6),ink:c.deep(.46,2.4),mark:c.dots[0],white:c.night?c.lift(.8,1):c.lift(.2,2),pupil:c.night?c.deep(.03,1):c.deep(.62,1)};
      },
      readyToMove:()=>mode==='gone'&&!deskSeason.kit.still.matches,
      work:withdraw,step,draw,point,stir(x,y){point(x,y)},
      test:{state:()=>({x,y,mode,k:scale,anchor,woven:lay/duration,count:mode==='gone'?0:1})}
    };
  }

  // ----- 纸飞机. A blank slip folds twice on either side of its centre
  // crease. The glass of each pane is a window on one continuous flight.
  const H=26,L=H*(1+Math.SQRT2)*.5;
  const along=(p,q,u)=>[mix(p[0],q[0],u),mix(p[1],q[1],u)];
  function fold(g,c,t){
    const nose=[L,0],cut=L-H;
    const front=t<1.6;
    // Seen face-on a point turning around the crease travels out and back
    // as a cosine. At 90 degrees the flap is a single edge.
    for(const sign of [-1,1]){
      const a=sign*H,p=[-L,a],q=[cut,a],z=[-L,0];
      const sec=front?0:ease((t-1.6-(sign>0?.32:0))/.82);
      const first=ease((t-.14-(sign>0?.53:0))/.85);
      const amt=front?first:sec,tilt=(1-cos(Math.PI*amt))*.5;
      line(g,[z,p,...(front?[q]:[]),nose],c.edge,.92,c.paper);
      if(front){
        g.save();g.globalAlpha*=1-ease((t-1.11)/.45);
        for(let i=1;i<=3;i++){
          const v=i*a/4;line(g,[[-L+5,v],[cut-2,v]],c.rule,.6);
        }
        g.restore();
      }
      const e=front?q:p,tip=along(front?[L,a]:q,[front?cut:L-H*Math.SQRT2,0],tilt);
      const height=sin(Math.PI*amt);tip[1]-=height*2;
      if(height>.05){
        g.save();g.globalAlpha*=height*.35;
        line(g,[nose,e,[tip[0],tip[1]+height*6]],null,0,c.shade);g.restore();
      }
      line(g,[nose,e,tip],c.edge,.9,amt>.5?c.cool:c.paper);
      if(amt>.52){
        g.save();g.globalAlpha*=ease((amt-.52)/.23)*(front?1-ease((t-1.28)/.32):1);
        g.restore();
      }
    }
    line(g,[[-L,0],[L,0]],c.rule,.8);
  }
  function flyer(g,c,fold,bank){
    const nose=[L,0],p=(y,x2,y2)=>[mix(-L,x2,fold),mix(y,y2,fold)];
    const far=p(-H,-L+1,-H*(.68+bank*.21)),near=p(H,-L-2,H*(.67-bank*.22));
    const ridge=p(-8,-L+12,-4+bank*2),edge=p(8,-L+12,1+bank*2);
    const keel=p(0,-L+15,12+bank*2);
    line(g,[far,ridge,nose],c.edge,1,c.cool);
    line(g,[ridge,keel,nose],c.edge,.92,c.shade);
    line(g,[edge,keel,nose],c.edge,.85,c.rule);
    line(g,[edge,near,nose],c.edge,1,c.paper);
  }
  function plane(s){
    let mode='fold',age=0,a,b,k=1,x=0,y=0,angle=0,d=1,progress=0,
      path=[],route='',span=0,lift=0,horizon=0,lap=0,gust=0,puff=0,fly=5,wait=0,bank=0;
    function map(){
      const rooms=[...s.views].filter(v=>!v.leaving&&v.w>=40&&v.h>=24);
      if(!rooms.length)return;
      const key=rooms.map(v=>[v.x,v.y,v.w,v.h].join()).join('/');
      if(key===route)return;
      route=key;
      const mid=r=>r.x+r.w*.5,high=r=>r.y+r.h*.5;
      const rank=r=>(d>0?mid(r):s.w-mid(r))+high(r);
      rooms.sort((l,r)=>rank(l)-rank(r));
      const left=rooms[0],right=rooms.at(-1);
      d=left!==right&&Math.abs(mid(left)-mid(right))>50?Math.sign(mid(right)-mid(left)):d;
      k=clamp(Math.min(left.w/144,right.w/144,left.h/106,right.h/106),.26,1.14);
      function where(r,end){
        const pad=Math.min(41*k,r.w*.26),near=(d>0)!==end;
        return [r.x+(near?pad:r.w-pad),r.y+(end?r.h-21*k:clamp(r.h*.68,32*k,r.h-31*k))];
      }
      a=where(left,false);b=where(right,true);
      span=Math.hypot(a[0]-b[0],a[1]-b[1]);horizon=clamp(Math.min(left.h,right.h)*.17,6,108);
      fly=clamp(span/165,3.4,10.4);
      lift=Math.min(s.h*.32,span*.54,Math.max(0,Math.min(a[1],b[1])-29*k));
      path=[];
    }
    function at(u){
      const arch=sin(Math.PI*u),bend=sin(u*TAU+.23)*arch*arch;
      return [mix(a[0],b[0],u),mix(a[1],b[1],ease(u))-lift*arch**1.6+bend*Math.min(lift*.45,horizon)+puff*arch*arch];
    }
    function place(){
      if(!a)return;
      if(mode==='fold'){
        const arrive=ease(age/.78);
        x=a[0]-d*(1-arrive)*62*k;y=a[1]+(1-arrive)*11*k;
        angle=(-.17+.17*arrive)-.13*ease((age-2.8)/.64);
        bank=0;
      }else if(mode==='fly'){
        const u=progress,p=at(u),f=at(clamp(u+.01)),r=at(clamp(u-.01));
        x=p[0];y=p[1];
        const axis=Math.atan2(f[1]-r[1],Math.max(.1,Math.abs(f[0]-r[0])));
        angle=mix(-.13,clamp(axis,-.86,1.06),ease(u*7))*(1-ease((u-.82)/.18));
        bank=sin(u*TAU*1.62)*sin(Math.PI*u)*.85+gust*.12;
      }else{
        x=b[0];y=b[1]-Math.abs(sin(age*12))*5*k*Math.exp(-age*5);
        angle=sin(age*11)*.12*Math.exp(-age*5);bank=0;
      }
    }
    function point(u,v){
      if(mode==='land'&&age>1.5&&Math.hypot(u-x,v-y)<56*k)wait=Math.min(wait,age+.35);
    }
    function step(dt){
      hush(s,dt);map();if(!a)return false;
      age+=dt;
      if(mode==='fold'&&age>3.58){mode='fly';age=progress=0}
      if(mode==='fly'){
        gust*=Math.exp(-dt*4.3);
        puff=clamp(puff*Math.exp(-dt*1.6)+gust*dt*28,-horizon*.55,horizon*.55);
        progress=clamp(progress+dt/fly);
        if(progress>=1){mode='land';age=0;wait=rnd(5,10);puff=gust=0}
      }
      if(mode==='land'&&age>wait+1.3){
        mode='fold';d=-d;lap++;age=progress=0;route='';map();
      }
      place();
      path=path.filter(p=>s.t-p.t<1.6);
      if(mode==='fly'&&(!path.length||Math.hypot(x-path.at(-1).x,y-path.at(-1).y)>6*k))path.push({x,y,t:s.t});
    }
    function draw(g,v){
      if(!a)return;
      const c=v.c;
      ink(g,v);
      if(path.length){
        g.save();
        for(let i=0;i<path.length;i++){
          const p=path[i],age=s.t-p.t;
          if(age<.15||age>1.6)continue;
          g.save();g.globalAlpha*=.6*ease((1.6-age)/1.3);
          oval(g,p.x,p.y,k*1.3,k*1.3,c.trail);g.restore();
        }
        g.restore();
      }
      if(mode==='land')g.globalAlpha*=1-ease((age-wait)/1.3);
      const lift=mode==='fly'?sin(progress*Math.PI):0;
      g.translate(x,y);g.scale(d*k,k);g.rotate(angle);
      g.save();g.globalAlpha*=.28;
      const offset=4+9*lift;
      line(g,[[L+3,offset],[-L+4,-15+offset],[-L+11,offset],[-L+2,offset+16]],null,0,c.shade);
      g.restore();
      if(mode==='fold'&&age<2.88)fold(g,c,age);
      if(mode!=='fold'||age>2.61){
        if(mode==='fold')g.globalAlpha*=ease((age-2.61)/.27);
        flyer(g,c,mode==='fold'?ease((age-2.86)/.64):1,bank);
      }
      g.restore();
    }
    return {
      size(){map();place()},
      begin(){mode='land';age=1.1;progress=1;wait=7;map();place()},
      paint(v){const c=window.deskCut.palette(v);v.c=v.dim?{paper:c.lift(.42,2.4),edge:c.lift(.22,2.6),rule:c.lift(.2,2.6),cool:c.lift(.26,2.6),shade:c.lift(.08,2.6),trail:c.lift(.4,2.2)}
        :{paper:c.lift(.17,4),edge:c.deep(.1),rule:c.deep(.09),cool:c.deep(.035),shade:c.deep(.15),trail:c.deep(.2)}},
      point,step,draw,
      stir(x0,y0,vx,vy){
        if(mode==='fly'&&Math.hypot(x-x0,y-y0)<95*k)gust=clamp(gust+vy*.0016,-4,4);
      },
      test:{state:()=>({mode,age,x,y,progress,lap,a,b,angle})}
    };
  }
  plane.whole=true;
  spider.under=plane.under=true;
  window.deskSeason.add({spider,plane});
})();
