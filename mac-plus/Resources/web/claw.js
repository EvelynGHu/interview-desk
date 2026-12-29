// 夹字机: a claw on a rail takes single characters out of the documents of 深度 and drops them
// into an empty pane, or into the one that nobody has written in for longest. It is only a
// picture. A taken character stays in its document, it is just painted transparent, so
// saving, copying and searching always see the whole text. A double-click on the claw sends
// everything home, and so does writing: the pane that is being written in is complete again.
// When it comes and which panes it may use is decided in effects.js.
(()=>{
  'use strict';
  const {TAU,rnd,pick,clamp,ease}=window.deskSeason.kit,lerp=(a,b,t)=>a+(b-a)*t;
  // grab: from its hub to the character it holds. wing: half the width of its own small canvas,
  // so that the large one can rest while it moves. head: the title bar of a pane.
  const most=70,grab=19,wing=52,head=37;
  // Plain steel: dark on a light page, light on a dark one.
  const steel={day:{rod:'#4d545b',body:'#343a40',edge:'#7d858d',bolt:'#c3c9cf'},night:{rod:'#b4bbc2',body:'#8b939b',edge:'#d7dce1',bolt:'#3c4248'}};
  const holes=window.CSS?.highlights&&window.Highlight?new Highlight():null;
  if(holes)holes.priority=20;
  // desk is 深度 itself, stage the part of it that the claw moves over: all panes, or the page
  // of a single one (alone). up: how deep it hangs while it travels.
  let list=()=>[],free=()=>true,into=()=>null,desk=null,alone=null,up=54,stage=null,box=null,sky=null,arm=null,g=null,h=null,grip=null,frame=0,doze=0,last=0,size='',looked=0,checked=0,heap='',pose='',resting=false,wide=0,tall=0,dpr=1;
  let S=null,script=null,chars=[],places=new Map(),target=null,hand=null;

  // ---------- Where things are, in pixels of the stage
  const area=()=>{const b=stage.getBoundingClientRect(),cut=alone?head:0;return {left:b.left,top:b.top+cut,width:b.width,height:b.height-cut}};
  function layout(){
    const b=area(),q=desk.getBoundingClientRect(),key=[b.width,b.height,window.devicePixelRatio,b.left-q.left,b.top-q.top].map(v=>Math.round(v*4)).join();
    if(key!==size){
      size=key;heap=pose='';dpr=Math.min(2,window.devicePixelRatio||1);wide=b.width;tall=b.height;
      Object.assign(box.style,{left:b.left-q.left+'px',top:b.top-q.top+'px',width:wide+'px',height:tall+'px'});
      sky.width=Math.round(wide*dpr);sky.height=arm.height=Math.round(tall*dpr);arm.width=Math.round(wing*2*dpr);
      S.x=clamp(S.x,20,Math.max(20,wide-20));
    }
    const seen=new Set();
    for(const pane of list()){
      const r=pane.el.getBoundingClientRect(),css=getComputedStyle(pane.el),was=places.get(pane.el),read=(name,other)=>css.getPropertyValue(name).trim()||other;
      const now={pane,x:r.left-b.left,w:r.width,head:r.top-b.top,floor:r.bottom-b.top-3,open:r.width>=70&&r.height>=110&&!pane.el.closest('.shut'),ink:read('--text','#222'),solid:read('--solid','#fff'),dim:false};
      now.dim=(now.ink.match(/[\d.]+/g)||[0,0,0]).slice(0,3).reduce((a,b)=>a+Number(b),0)>380;
      seen.add(pane.el);places.set(pane.el,now);
      if(!was||was.open!==now.open||was.ink+was.solid!==now.ink+now.solid)heap=pose='';
      // The heap keeps the shape of the pane it fell into, until that is open again.
      now.heap=now.open||!was?now:was.heap;
      const old=was?.heap;
      if(now.open&&old&&(Math.abs(old.x-now.x)>1||Math.abs(old.w-now.w)>1||Math.abs(old.floor-now.floor)>1))
        for(const c of chars)if(c.in===pane.el&&(c.state==='lie'||c.state==='fall')){
          c.x=now.x+(c.x-old.x)/Math.max(1,old.w)*now.w;c.y+=now.floor-old.floor;
          if(c.state==='lie')drop(c);
        }
    }
    for(const el of places.keys())if(!seen.has(el))places.delete(el);
    for(const c of chars)if(c.in&&!places.has(c.in))home(c);
  }
  const roomAt=(x,y)=>{for(const p of places.values())if(p.open&&x>=p.x&&x<=p.x+p.w&&y>=p.head&&y<=p.floor+6)return p};
  const words=pane=>pane.page.textContent.trim().length,wrote=pane=>pane.wrote||0;
  // At the start of a line WebKit also counts an empty box at the end of the line before.
  const frameOf=range=>[...range.getClientRects()].find(r=>r.width>.5);
  // Where a character belongs right now, or null if that place is gone or folded away.
  function seat(c){
    const p=places.get(c.pane.el);
    if(!p?.open||!c.range.startContainer.isConnected)return null;
    const b=area(),r=frameOf(c.range),s=c.pane.scroll.getBoundingClientRect();
    if(!r)return null;
    const x=r.left-b.left+r.width/2,y=r.top-b.top+r.height/2;
    return {x,y,top:s.top-b.top,low:s.bottom-b.top,seen:r.top>=s.top+2&&r.bottom<=s.bottom-2&&x>p.x+4&&x<p.x+p.w-4};
  }
  function choose(pane){
    const s=pane.scroll.getBoundingClientRect(),own=pane.page.getBoundingClientRect(),low=Math.min(s.bottom,own.bottom)-8,high=Math.max(s.top,own.top)+8;
    if(low<=high)return null;
    for(let k=0;k<40;k++){
      const x=rnd(own.left+3,own.right-3),y=rnd(high,low),at=document.caretRangeFromPoint?.(x,y),node=at?.startContainer;
      if(node?.nodeType!==3||!pane.page.contains(node))continue;
      for(const i of [at.startOffset,at.startOffset-1]){
        const ch=node.data[i];
        if(!ch||!/[\p{L}\p{N}]/u.test(ch)||chars.some(c=>c.range.startContainer===node&&c.range.startOffset===i))continue;
        const range=document.createRange();range.setStart(node,i);range.setEnd(node,i+1);
        const r=frameOf(range);
        if(!r||x<r.left-2||x>r.right+2||y<r.top-2||y>r.bottom+2||r.top<s.top+4||r.bottom>s.bottom-4)continue;
        const css=getComputedStyle(node.parentElement),px=parseFloat(css.fontSize)||15,font=`${css.fontStyle} ${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
        g.font=font;
        const m=g.measureText(ch);
        // base: from the middle of its place in the line down to the line it stands on
        return {ch,range,pane,font,size:px,r:clamp(r.width,px*.62,px*1.2)*.52,base:((m.fontBoundingBoxAscent||px*.95)-(m.fontBoundingBoxDescent||px*.25))/2,state:'home',in:null,x:0,y:0,a:0,vx:0,vy:0,va:0,calm:0,from:null};
      }
    }
    return null;
  }
  function aim(){
    const now=Date.now(),fit=[...places.values()].filter(p=>p.open&&free(p.pane)&&now-wrote(p.pane)>45000),wish=into(),held=fit.find(p=>p.pane.el===(wish||target));
    if(wish){target=held?wish:null;return held||null}
    // One heap, not one in every pane, unless an empty page turns up.
    if(held&&(!words(held.pane)||fit.every(p=>words(p.pane))))return held;
    fit.sort((a,b)=>!!words(a.pane)-!!words(b.pane)||wrote(a.pane)-wrote(b.pane)||words(a.pane)-words(b.pane));
    target=fit[0]?.pane.el||null;
    return fit[0]||null;
  }
  function source(to){
    const now=Date.now(),fit=[...places.values()].filter(p=>{
      const n=words(p.pane);
      p.much=Math.sqrt(Math.min(n,1200));
      return p.open&&n>12&&free(p.pane)&&now-wrote(p.pane)>20000&&chars.filter(c=>c.pane===p.pane).length<n*.25;
    }),others=fit.filter(p=>p!==to),from=others.length?others:fit;
    let at=rnd(from.reduce((n,p)=>n+p.much,0));
    return from.find(p=>(at-=p.much)<=0)||from[0]||null;
  }

  // ---------- The work, as one script that waits for the next moment
  function* wait(s){while(s>0)s-=yield}
  // Along the rail, gently off and gently on.
  function* slide(to,speed=165){
    for(;;){
      const dt=yield,x=to();
      if(x===null)return false;
      const d=x-S.x,want=Math.sign(d)*Math.min(speed,16+Math.abs(d)*1.3),was=S.v;
      S.v+=clamp(want-S.v,-170*dt,170*dt);S.push=(S.v-was)/dt;S.x+=S.v*dt;
      if(Math.abs(x-S.x)<1.2){S.x=x;S.push=-S.v*2;S.v=0;return true}
    }
  }
  function* rope(to,speed=140){
    for(;;){
      const dt=yield,y=to();
      if(y===null)return false;
      const d=y-S.y,way=Math.min(speed,20+Math.abs(d)*2.4)*dt;
      if(Math.abs(d)<=Math.max(.6,way)){S.y=y;return true}
      S.y+=Math.sign(d)*way;
    }
  }
  // The fingers close on the sides of the character, and no further.
  const grasp=c=>clamp((c.size*.5-3.2)/13,.12,.62);
  function* labour(){
    yield* rope(()=>up,60);yield* wait(.6);
    for(let idle=0;;){
      const to=aim(),from=chars.length<most&&to?source(to):null,c=from&&choose(from.pane);
      if(!c){
        // Nothing to take: it hangs around.
        if(++idle%5===0&&to)yield* slide(()=>clamp(to.x+to.w*.5,30,wide-30),45);
        yield* wait(rnd(2,4));continue;
      }
      idle=0;
      // Scrolled away, or somebody began to work there: it lets this one be.
      const over=()=>{const q=free(c.pane)&&Date.now()-wrote(c.pane)>20000?seat(c):null;return q?.seen?q:null};
      if(!(yield* slide(()=>over()?.x??null)))continue;
      yield* wait(.35);S.want=1;yield* wait(.45);
      if(!(yield* rope(()=>{const q=over();if(!q)return null;S.x=q.x;return q.y-grab}))){S.want=.2;yield* rope(()=>up);continue}
      S.want=grasp(c);yield* wait(.5);
      if(!over()){S.want=.2;yield* rope(()=>up);continue}
      take(c);
      if(Math.random()<.12&&S.y>up+70){
        // As with every claw machine: sometimes it lets go halfway.
        const half=lerp(up,S.y,rnd(.35,.7));
        yield* rope(()=>half,80);S.want=.7;home(c,.1);yield* wait(.9);S.want=.2;yield* rope(()=>up);yield* wait(rnd(1,2));continue;
      }
      yield* rope(()=>up);yield* wait(.2);
      if(!aim()||S.held!==c){if(S.held===c)home(c);S.want=.2;continue}
      const u=clamp(.5+(Math.random()+Math.random()-1)*.85,.05,.95),room=()=>places.get(target);
      yield* slide(()=>{const p=room();return p?p.x+p.w*u:null});
      // A pane further down: not from the ceiling of the one above it.
      yield* rope(()=>Math.max(up,(room()?.head||0)+31));
      if(S.held!==c||!room()){if(S.held===c)home(c);S.want=.2;yield* rope(()=>up);continue}
      yield* wait(.4);S.want=1;yield* wait(.16);
      if(S.held===c){Object.assign(c,{in:target,vx:S.sv*.4+rnd(-10,10),vy:0,va:rnd(-2.4,2.4)});drop(c);S.held=null}
      yield* wait(.8);S.want=.2;yield* rope(()=>up);yield* wait(rnd(1.2,3.6));
    }
  }
  function* pack(){
    // Everything home, the top of the heap first, then the claw leaves over the edge.
    S.held=null;S.want=1;
    const gone=chars.filter(c=>c.state!=='back'&&c.state!=='fade').sort((a,b)=>a.y-b.y||a.x-b.x);
    gone.forEach((c,i)=>home(c,.15+i*Math.min(.05,2.4/gone.length)));
    for(let s=0;chars.length&&s<12;s+=yield)S.push=Math.sin(s*9)*60*Math.exp(-s*2);
    S.want=.1;yield* wait(.2);
    // The letters are home. Dim just the mechanism as it reels up.
    S.reeling=true;yield* rope(()=>-52,108);
    stop();
  }
  function take(c){
    S.held=c;c.state='held';chars.push(c);
    if(holes){holes.add(c.range);CSS.highlights.set('claw-taken',holes)}
  }
  function home(c,delay=0){
    if(c.state==='back'||c.state==='fade')return;
    if(S.held===c)S.held=null;
    const lay=c.state==='lie'||c.state==='fall';
    c.state='back';
    if(lay)loosen(c);
    Object.assign(c,{wait:delay,go:0,from:null,in:null});
  }
  // It does not find its way back, because the text has changed: the page is complete anyway.
  function vanish(c){
    if(S.held===c)S.held=null;
    const lay=c.state==='lie'||c.state==='fall';
    holes?.delete(c.range);c.state='fade';c.left=.8;
    if(lay)loosen(c);
  }

  // ---------- The heap: round pieces that roll off each other until something holds them
  const drop=c=>Object.assign(c,{state:'fall',calm:0,age:0,px:c.x,py:c.y});
  function loosen(c,x=c.x,y=c.y){
    for(const o of chars)if(o!==c&&o.in===c.in&&o.state==='lie'&&o.y<y+1&&Math.hypot(o.x-x,o.y-y)<(o.r+c.r)*1.3){drop(o);o.hung=true}
  }
  function fall(c,dt){
    const p=places.get(c.in);
    if(!p?.open)return;
    c.age+=dt;c.vy=Math.min(340,c.vy+430*dt);c.vx*=Math.exp(-.8*dt);
    const n=Math.max(1,Math.ceil(Math.hypot(c.vx,c.vy)*dt/(c.r*.6))),q=dt/n,l=p.x+c.r+1,r=p.x+p.w-c.r-1,low=p.floor-c.r;
    let touch=false,firm=false,tight=0;
    for(let k=0;k<n+1;k++){
      // The last round only sorts out what is still too close.
      if(k<n){c.x+=c.vx*q;c.y+=c.vy*q}
      tight=0;firm=false;
      for(const o of chars){
        // Those that are moving themselves: each keeps clear of the ones before it.
        if(o===c||o.in!==c.in||o.state!=='lie'&&(o.state!=='fall'||o.turn>=c.turn))continue;
        let nx=c.x-o.x,ny=c.y-o.y;
        const room=c.r+o.r,d=Math.hypot(nx,ny),gap=room-d;
        if(o.state==='lie'&&gap>-1&&ny<-d*.05)firm=true;
        if(gap<=.02)continue;
        // Exactly on a tip it has to choose a side. Squeezed in beside or under another one,
        // there is only one way out: up.
        if(d<room*.25){nx=pick([-.35,.35]);ny=-.94}
        else if(Math.abs(nx)<d*.05){nx=pick([-.08,.08]);ny=Math.sign(ny||-1)}
        else{nx/=d;ny/=d;if(gap>1.2&&ny>-.3){nx=Math.sign(nx)*.8;ny=-.6}}
        c.x+=nx*gap;c.y+=ny*gap;touch=true;tight=Math.max(tight,gap);
        const v=c.vx*nx+c.vy*ny;
        if(v<0){
          c.vx-=v*nx*1.12;c.vy-=v*ny*1.12;
          // A hard landing costs it most of its speed, or everything would end up in the corners.
          if(v<-60){c.vx*=.45;c.vy*=.45}
        }
      }
      if(c.x<l){c.x=l;c.vx=Math.abs(c.vx)*.35}
      if(c.x>r){c.x=r;c.vx=-Math.abs(c.vx)*.35}
      if(c.y>=low){c.y=low;c.vy=c.vy>130?c.vy*-.22:0;c.vx*=Math.exp(-7*q);touch=firm=true}
    }
    if(touch)c.va=clamp(c.vx/c.r,-4,4);
    c.a+=c.va*dt;
    if(Math.hypot(c.x-c.px,c.y-c.py)<.7)c.calm+=dt;
    else{
      // It moved on, so what lay on it moves as well.
      if(c.hung){c.hung=false;loosen(c,c.px,c.py)}
      c.calm=0;c.px=c.x;c.py=c.y;
    }
    // It may only stay where something that lies still carries it.
    if(firm&&(c.calm>.2&&tight<1.5||c.age>9))Object.assign(c,{state:'lie',vx:0,vy:0,va:0,hung:false});
  }
  function fly(c,dt){
    if((c.wait-=dt)>0)return;
    const q=seat(c);
    if(!q){vanish(c);return}
    // If its line is scrolled out of sight it goes to the edge behind which it is.
    const y=clamp(q.y,q.top-6,q.low+6);
    if(!c.from)c.from={x:c.x,y:c.y,a:c.a-Math.round(c.a/TAU)*TAU,long:clamp(.75+Math.hypot(q.x-c.x,y-c.y)/900,.8,1.7),lift:rnd(30,110),side:rnd(-40,40)};
    c.go=Math.min(1,c.go+dt/c.from.long);
    const u=ease(c.go),arc=4*u*(1-u);
    c.x=lerp(c.from.x,q.x,u)+c.from.side*arc;c.y=lerp(c.from.y,y,u)-c.from.lift*arc;c.a=c.from.a*(1-u);
    if(c.go>=1){holes?.delete(c.range);c.state='done'}
  }

  // ---------- One moment
  function step(dt){
    const now=performance.now();
    if(now-looked>250){looked=now;layout()}
    if(now-checked>400){
      checked=now;
      for(const c of chars)if(c.state!=='fade'&&(!c.range.startContainer.isConnected||c.range.toString()!==c.ch))vanish(c);
    }
    // A hand on the claw stops it, so that it can be clicked.
    if(S.packing||now>S.still){if(script.next(dt).done&&box)script=labour()}
    else{S.v*=Math.exp(-8*dt);S.push=0}
    if(!box)return;
    S.open+=(S.want-S.open)*(1-Math.exp(-dt*7));
    S.sv+=(-S.sway*11-S.sv*1.9-(S.push||0)*.5)*dt;S.sway=clamp(S.sway+S.sv*dt,-22,22);S.push=0;
    chars.forEach((c,i)=>{c.turn=i});
    for(const c of chars){
      if(c.state==='held'){const a=-S.sway*.012;c.x=S.x+S.sway-Math.sin(a)*grab;c.y=S.y+Math.cos(a)*grab;c.a=a}
      else if(c.state==='fall')fall(c,dt);
      else if(c.state==='back')fly(c,dt);
      else if(c.state==='fade'&&(c.left-=dt)<=0)c.state='done';
    }
    if(chars.some(c=>c.state==='done')){chars=chars.filter(c=>c.state!=='done');heap=''}
    if(S.reeling)arm.style.opacity=String(ease((S.y+45)/110));
    grip.style.transform=`translate(${(S.x+S.sway-28).toFixed(1)}px,${(S.y-16).toFixed(1)}px)`;
  }
  // What did not move is not painted again. Tells whether anything did.
  function paint(){
    const busy=!holes||chars.some(c=>c.state==='fall'?places.get(c.in)?.open:c.state!=='lie'&&c.state!=='held'),n=chars.length+'',at=[S.x,S.y,S.sway,S.open*20].map(v=>Math.round(v*4)).join()+S.held?.ch+roomAt(S.x,S.y)?.dim;
    if(busy||heap!==n){
      heap=busy?'':n;
      g.setTransform(dpr,0,0,dpr,0,0);g.globalAlpha=1;g.clearRect(0,0,wide,tall);
      if(!holes)for(const c of chars){
        // An old system cannot hide a character in the text, so a patch of the page covers it.
        const q=c.state!=='fade'&&seat(c);
        if(q?.seen){g.fillStyle=places.get(c.pane.el).solid;g.fillRect(q.x-c.size*.55,q.y-c.size*.62,c.size*1.1,c.size*1.24)}
      }
      for(const c of chars)if(c.state!=='held'&&(!c.in||places.get(c.in)?.open))letter(g,c,(roomAt(c.x,c.y)||places.get(c.in))?.ink||'#333');
    }
    if(pose===at)return busy;
    pose=at;
    const left=Math.round(S.x)-wing,c=S.held;
    arm.style.transform=`translateX(${left}px)`;
    h.setTransform(dpr,0,0,dpr,0,0);h.globalAlpha=1;h.clearRect(0,0,wing*2,tall);h.translate(-left,0);
    if(c){
      // A little of the page goes along with it, or it could not be read above other lines.
      const p=roomAt(c.x,c.y);
      if(p){
        const r=c.size*.5+9,soft=h.createRadialGradient(c.x,c.y,c.size*.32,c.x,c.y,r),clear=p.solid.replace(/^rgb\(([^/]+)\)$/,'rgb($1 / 0)');
        soft.addColorStop(0,p.solid);soft.addColorStop(1,clear===p.solid?'transparent':clear);h.globalAlpha=.9;h.fillStyle=soft;h.fillRect(c.x-r,c.y-r,r*2,r*2);h.globalAlpha=1;
      }
      letter(h,c,p?.ink||'#333');
    }
    claw(h,S.x,S.y,S.sway,clamp(S.open),roomAt(S.x,S.y)?.dim?steel.night:steel.day);
    return true;
  }
  function letter(g,c,ink){
    g.save();g.textAlign='center';g.textBaseline='alphabetic';g.globalAlpha=c.state==='fade'?ease(c.left/.8):1;g.translate(c.x,c.y);g.rotate(c.a);g.font=c.font;g.fillStyle=ink;g.fillText(c.ch,0,c.base);g.restore();
  }
  // A carriage on the upper edge, one rope, a gripper with two jointed fingers.
  function claw(g,x,y,sway,open,c){
    const hx=x+sway;
    g.save();g.lineCap='butt';g.lineJoin='miter';
    g.strokeStyle=c.rod;g.lineWidth=1;g.beginPath();g.moveTo(x,5);g.lineTo(hx,y-10);g.stroke();
    g.fillStyle=c.body;g.fillRect(x-11,1,22,4);g.fillStyle=c.edge;g.fillRect(x-11,1,22,1);
    g.translate(hx,y);g.rotate(-sway*.012);
    // the fingers: an upper link, a joint, a lower link with a short inward tip
    for(const d of [-1,1]){
      const kx=d*(9.5+8*open),ky=9-1.5*open,tx=d*(4.2+12.5*open),ty=24-3*open;
      g.strokeStyle=c.rod;g.lineWidth=2.2;g.beginPath();g.moveTo(d*3.2,-1);g.lineTo(kx,ky);g.lineTo(tx+d*1.6,ty-2.5);g.lineTo(tx-d*1.2,ty);g.stroke();
      g.fillStyle=c.body;g.beginPath();g.arc(kx,ky,1.9,0,TAU);g.fill();g.fillStyle=c.bolt;g.beginPath();g.arc(kx,ky,.7,0,TAU);g.fill();
    }
    // the housing with its piston
    g.fillStyle=c.edge;g.fillRect(-.8,0,1.6,5.5-2*open);
    g.fillStyle=c.body;g.fillRect(-4,-10,8,9);g.fillRect(-6.5,-2.5,13,3);
    g.fillStyle=c.edge;g.fillRect(-4,-10,8,1);g.fillRect(-4,-6.2,8,.8);
    g.restore();
  }
  function tick(time){
    frame=0;
    if(!box||resting)return;
    // Its only pane was closed or folded away.
    if(!stage.isConnected||alone?.closest('.shut')){stop();return}
    let calm=false;
    if(time-last>=31){
      const dt=clamp((time-last)/1000,0,.1);last=time;
      // Whatever goes wrong here: every character is back in its place at once.
      try{step(dt);calm=!!box&&!paint()}catch(e){window.reportError?.(e);stop();return}
    }
    run(calm);
  }
  // While it only waits, a glance now and then is enough.
  function run(calm=false){
    if(!box||frame||doze||resting)return;
    if(calm)doze=setTimeout(()=>{doze=0;run()},80);else frame=requestAnimationFrame(tick);
  }

  // ---------- On and off
  // `panes` are all it knows. `free` tells whether it may use one of them just now. `into` names
  // the pane that gets the characters, or none: then it finds one by itself. `room` is a pane
  // that it has for itself, and `sent` hears about a double-click.
  function start(root,{panes,free:may=()=>true,into:goal=()=>null,room=null,sent=null}){
    stop();
    desk=root;alone=room;stage=room||root.querySelector('.deep-cols');list=panes;free=may;into=goal;up=room?30:54;
    box=document.createElement('div');box.className='deep-claw-box';
    [sky,arm]=[0,1].map(()=>{const c=document.createElement('canvas');c.setAttribute('aria-hidden','true');return c});g=sky.getContext('2d');h=arm.getContext('2d');
    grip=document.createElement('div');grip.className='deep-claw';grip.title='双击：字都回到原位，抓夹收起';box.append(sky,arm,grip);
    let sx=NaN,sy=NaN;
    // The claw may pass under a pointer that lies still. Only a hand that moves stops it.
    grip.addEventListener('pointermove',e=>{if(e.screenX===sx&&e.screenY===sy)return;const first=isNaN(sx);sx=e.screenX;sy=e.screenY;if(!first||e.movementX||e.movementY)S.still=performance.now()+1500});
    grip.addEventListener('pointerdown',()=>{S.still=performance.now()+1500});
    grip.addEventListener('mousedown',e=>e.preventDefault());
    grip.addEventListener('dblclick',e=>{e.preventDefault();sent?.();leave()});
    desk.append(box);stage.classList.add('clawing');
    S={x:stage.clientWidth/2,y:-50,v:0,sway:0,sv:0,open:.2,want:.2,held:null,still:0};
    layout();script=labour();last=performance.now();checked=0;looked=last;resting=false;
    run();
  }
  function leave(){
    if(!box||S.packing)return;
    S.packing=true;grip.style.pointerEvents='none';script=pack();resting=false;run();
  }
  function stop(){
    cancelAnimationFrame(frame);clearTimeout(doze);
    box?.remove();stage?.classList.remove('clawing');
    frame=doze=0;box=sky=arm=g=h=grip=desk=alone=stage=S=script=target=hand=null;chars=[];places.clear();size=heap=pose='';
    holes?.clear();window.CSS?.highlights?.delete('claw-taken');
  }
  // The pointer sweeps through the heap.
  function stir(el,e){
    if(!box||!places.has(el))return;
    const b=area(),x=e.clientX-b.left,y=e.clientY-b.top,from=hand;
    hand={x,y,at:e.timeStamp};
    if(!from||e.timeStamp-from.at>120)return;
    const dt=Math.max(8,e.timeStamp-from.at)/1000,vx=clamp((x-from.x)/dt,-1200,1200),vy=clamp((y-from.y)/dt,-1200,1200),speed=Math.hypot(vx,vy);
    if(speed<60)return;
    for(const c of chars){
      const k=c.in===el&&c.state==='lie'?1-Math.hypot(c.x-x,c.y-y)/26:0;
      if(k<=0)continue;
      drop(c);loosen(c);
      Object.assign(c,{vx:clamp(vx*.16,-150,150)*k+rnd(-24,24),vy:-rnd(50,130)*k-Math.min(90,speed*.08),va:rnd(-4,4)});
    }
  }
  // Somebody works in this pane: what was taken from it goes home, and so does what lies in it.
  function clear(el){
    if(!box)return;
    let n=0;
    for(const c of chars)if((c.pane.el===el||c.in===el)&&c.state!=='back')home(c,n++*.02);
    if(target===el)target=null;
  }
  window.deskClaw=Object.freeze({start,leave,stop,stir,clear,on:()=>!!box,
    rest(on){if(resting===on||!box)return;resting=on;last=performance.now();run()},
    test:{state:()=>({S,chars,target,places,holes:holes?.size??-1}),run(s){for(let k=0;k<s*30&&box;k++)step(1/30);if(box)paint()}}});
})();
