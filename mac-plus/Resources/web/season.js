// A pane quietly takes on the season: snow that piles up, fallen leaves, willow
// branches, a calm tide, or fireflies on a summer night. Everything starts from
// nothing and grows. Drawn on a canvas that never takes the pointer, so the text below
// stays readable, selectable and unchanged. More pictures come from scenes.js, and the
// cat, who walks from pane to pane, from cat.js. Some of them are one picture for all
// panes, each pane is a window to a part of it.
(()=>{
  'use strict';
  const live=new Map(),still=matchMedia('(prefers-reduced-motion: reduce)');
  const TAU=Math.PI*2,rnd=(a=1,b)=>b===undefined?Math.random()*a:a+Math.random()*(b-a);
  const pick=list=>list[Math.floor(Math.random()*list.length)],clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
  const ease=x=>{x=clamp(x);return x*x*(3-2*x)};
  let frame=0,last=0,resting=false;

  function season(date=new Date()){
    const m=date.getMonth()+1;
    return m===12||m<3?'winter':m<6?'spring':m<9?'summer':'autumn';
  }
  const dark=(date=new Date())=>date.getHours()<5||date.getHours()>=19;
  // A gentle, endless line: a few sine waves with random phases.
  function ripple(){
    const p=[rnd(TAU),rnd(TAU),rnd(TAU)];
    return x=>(Math.sin(x*2.1+p[0])+Math.sin(x*4.7+p[1])*.5+Math.sin(x*9.3+p[2])*.25)/1.75;
  }
  function sheet(w,h,scale,draw){
    const c=document.createElement('canvas');
    c.width=Math.max(1,Math.round(w*scale));c.height=Math.max(1,Math.round(h*scale));
    const g=c.getContext('2d');
    g.scale(scale,scale);draw?.(g);
    return c;
  }
  // A veil over the page, a shade of the page itself. Blue mist over a yellow page is khaki.
  function wash(g,s,stops,strength,v=s,deep=.2){
    const paint=g.createLinearGradient(0,0,0,s.h),ink=v.own.ink||=window.deskCut.palette(v);
    for(const [at,a] of stops)paint.addColorStop(at,ink.veil(-deep,a*strength));
    g.fillStyle=paint;g.fillRect(0,0,s.w,s.h);
  }
  // The colour of the page and of its text.
  function paper(host){
    const style=getComputedStyle(host),read=(name,other)=>(style.getPropertyValue(name).match(/[\d.]+/g)||other).slice(0,3).map(Number);
    return {page:read('--solid',[255,255,255]),text:read('--text',[30,30,30])};
  }
  // What lies on the ground, as heights in equal steps across the pane.
  function ground(s,step,limit){
    const line=ripple(),g={step,h:[],limit:0,
      size(){
        const n=Math.ceil(s.w/step)+1,old=g.h,scale=g.limit?limit(s)/g.limit:1;
        g.h=Array.from({length:n},(_,i)=>old.length?old[Math.round(i/(n-1)*(old.length-1))]*scale:0);
        g.limit=limit(s);
        // Deeper in the corners, like a drift against a wall.
        g.top=g.h.map((_,i)=>{const u=i/(n-1);return g.limit*clamp(.7+.2*line(u*2)+.32*Math.abs(2*u-1)**3,.35,1.1)});
      },
      at(x){const i=clamp(x/step,0,g.h.length-1),k=Math.floor(i);return g.h[k]+((g.h[k+1]??g.h[k])-g.h[k])*(i-k)},
      add(x,amount,spread){
        const c=Math.round(x/step),r=Math.ceil(spread*2.5);
        for(let k=-r;k<=r;k++){
          const i=c+k;
          if(g.h[i]!==undefined)g.h[i]+=amount*Math.exp(-k*k/(2*spread*spread))*clamp(1-g.h[i]/g.top[i]);
        }
      },
      // Loose material: small bumps even out, a steep edge slides down.
      settle(dt,steep=.8){
        const soft=clamp(dt*.7,0,.3),slide=clamp(dt*9),h=g.h,was=h.slice();
        for(let i=0;i<h.length;i++)h[i]+=((was[i-1]??was[i])+(was[i+1]??was[i])-2*was[i])*soft*.5;
        for(let i=0;i<h.length-1;i++){
          const d=h[i]-h[i+1],over=Math.abs(d)-step*steep;
          if(over>0){const move=over*.5*slide*Math.sign(d);h[i]-=move;h[i+1]+=move}
        }
      },
      // Take a bite out of the heap where the pointer passes. Returns how much came loose.
      scoop(x,y,width){
        let loose=0;
        for(let i=Math.max(0,Math.ceil((x-width)/step));i<=(x+width)/step&&i<g.h.length;i++){
          const u=(i*step-x)/width,floor=Math.max(0,s.h-y-9)+u*u*15,cut=Math.min(8,Math.max(0,g.h[i]-floor)*.6);
          g.h[i]-=cut;loose+=cut*step;
        }
        return loose;
      }};
    return g;
  }
  const count=(s,per,min,max)=>Math.round(clamp(s.w*s.h/per,min,max));

  // One quiet motif per season: few colours, plenty of air. It builds up with time,
  // and the pointer can sweep through it.
  const near=(x,y,p,r)=>{const d=Math.hypot(p.x-x,p.y-y);return d<r?1-d/r:0};
  // ---------- 冬: light snow and a smooth drift that can be swept
  function winter(s){
    const pile=ground(s,4,s=>Math.min(62,s.h*.13));
    let flakes=[],powder=[],gain=1;
    const flake=(y=-8)=>{const r=Math.random()**2*2.3+1.1;return {x:rnd(-20,s.w+20),y,r,v:8+r*5.6+rnd(3),a:rnd(6,16),f:rnd(.2,.5),p:rnd(TAU),ux:0,uy:0}};
    const drift=f=>f.x+Math.sin(s.t*f.f+f.p)*f.a;
    return {
      size(){
        pile.size();
        const n=count(s,7600,12,70);
        while(flakes.length<n)flakes.push(flake(rnd(-s.h,s.h*.6)));
        flakes.length=n;
        // About six minutes from bare ground to a full drift.
        gain=clamp(s.w*pile.limit*1.15/(n*20/s.h*330)/26,.2,14);
      },
      begin(part){pile.h=pile.top.map(x=>x*part);pile.settle(.2);for(const f of flakes)f.y=rnd(s.h)},
      stir(x,y,vx,vy){
        for(const f of flakes){const k=near(x,y,{x:drift(f),y:f.y},58);if(k){f.ux+=vx*.13*k;f.uy+=vy*.09*k}}
        if(s.busy||y<s.h-pile.at(x)-7)return;
        const loose=pile.scoop(x,y,24),speed=Math.hypot(vx,vy),to=Math.sign(vx);
        // Part of it is pushed ahead, part flies up as powder and settles again.
        if(to)for(let d=26;d<=44;d+=4){const i=Math.round((x+to*d)/4);if(pile.h[i]!==undefined&&pile.h[i]<pile.top[i]*1.35)pile.h[i]+=loose*.075/4*1.2}
        for(let n=Math.min(4,Math.round(loose/22+rnd(.6)));n>0&&powder.length<110;n--)
          powder.push({x:x+rnd(-14,14),y:s.h-pile.at(x)-2,r:rnd(.8,2.1),vx:vx*.13+rnd(-34,34),vy:-rnd(30,90)-Math.min(80,speed*.07)});
      },
      step(dt){
        const calm=Math.exp(-1.8*dt);
        for(const f of flakes){
          f.ux*=calm;f.uy*=calm;f.x+=f.ux*dt;f.y+=(f.v+f.uy)*dt;
          const x=drift(f);
          if(f.y>s.h-pile.at(x)){
            if(!s.leaving&&!s.busy&&x>=0&&x<=s.w)pile.add(x,f.r/1.9*gain,2.6);
            Object.assign(f,flake());
          }else if(f.y<-30)f.uy=0;
        }
        for(const q of powder){
          q.vy+=190*dt;q.vx*=Math.exp(-1.2*dt);q.x+=q.vx*dt;q.y+=q.vy*dt;
          if(q.vy>0&&q.y>s.h-pile.at(q.x)){q.done=true;if(q.x>0&&q.x<s.w)pile.add(q.x,q.r*.5,1.6)}
        }
        powder=powder.filter(q=>!q.done);
        if(s.busy)pile.h=pile.h.map(h=>h*Math.exp(-2.45*dt));
        pile.settle(dt);
      },
      draw(g){
        const fade=ease(s.life/6),gone=s.out*.64,deep=clamp(Math.max(...pile.h)/4);
        wash(g,s,[[0,.16],[.6,.1],[1,.26]],fade*s.tint);
        g.globalAlpha=fade;
        for(const [dx,dy,paint] of [[.6,.8,'rgba(128,158,202,.3)'],[0,0,'#fff']]){
          g.fillStyle=paint;g.beginPath();
          for(const f of flakes){const x=drift(f)+dx;g.moveTo(x+f.r,f.y+dy);g.arc(x,f.y+dy,f.r,0,TAU)}
          for(const q of powder){g.moveTo(q.x+dx+q.r,q.y+dy);g.arc(q.x+dx,q.y+dy,q.r,0,TAU)}
          g.fill();
        }
        if(!deep)return;
        g.globalAlpha=deep;
        g.save();g.translate(0,gone*(pile.limit+10));
        const snow=g.createLinearGradient(0,s.h-pile.limit,0,s.h);
        snow.addColorStop(0,'#fff');snow.addColorStop(1,'#e6eefa');
        for(const [dy,paint] of [[-1,'rgba(150,178,218,.42)'],[0,snow]]){
          g.beginPath();g.moveTo(-4,s.h+4);g.lineTo(-4,s.h-pile.h[0]+dy);
          for(let i=0;i<pile.h.length-1;i++)g.quadraticCurveTo(i*4,s.h-pile.h[i]+dy,i*4+2,s.h-(pile.h[i]+pile.h[i+1])/2+dy);
          g.lineTo(s.w+8,s.h-pile.h.at(-1)+dy);g.lineTo(s.w+8,s.h+4);g.fillStyle=paint;g.fill();
        }
        g.restore();
      }};
  }

  // ---------- 秋: the leaves of one tree. They lie where they fall until something moves them.
  const trees={
    ginkgo:{colours:['#f3c74f','#eebb3d','#f7d571'],draw(g){
      g.beginPath();g.moveTo(0,.5);g.bezierCurveTo(-.3,.22,-.85,.22,-1,-.22);g.bezierCurveTo(-.82,-.72,-.32,-.84,-.07,-.64);g.lineTo(0,-.4);g.lineTo(.07,-.64);
      g.bezierCurveTo(.32,-.84,.82,-.72,1,-.22);g.bezierCurveTo(.85,.22,.3,.22,0,.5);g.fill();
      return [0,.4,.05,1.05];
    }},
    maple:{colours:['#e27a52','#dc6a47','#ea9068'],draw(g){
      const half=[[.1,-.64],[.33,-.76],[.3,-.45],[.68,-.58],[.6,-.36],[1,-.24],[.7,-.02],[.8,.13],[.36,.2],[.42,.42],[.05,.33]];
      g.beginPath();g.moveTo(0,-1);for(const [x,y] of half)g.lineTo(x,y);for(const [x,y] of half.slice().reverse())g.lineTo(-x,y);g.closePath();g.fill();
      return [0,.3,.05,1];
    }}
  };
  const sprites=tree=>tree.sprites||=tree.colours.map(colour=>sheet(48,56,2,g=>{
    g.translate(24,26);g.scale(20,20);g.fillStyle=g.strokeStyle=colour;
    g.shadowColor='rgba(120,70,20,.3)';g.shadowBlur=3;g.shadowOffsetY=2;
    const [a,b,c,d]=tree.draw(g);
    g.lineWidth=.09;g.lineCap='round';g.beginPath();g.moveTo(a,b);g.lineTo(c,d);g.stroke();
  }));
  let tree;
  function autumn(s){
    // One kind of tree at a time, in every pane.
    if(!live.size||!tree)tree=pick(Object.values(trees));
    const pile=ground(s,8,s=>Math.min(32,s.h*.07)),images=sprites(tree);
    let air=[],lying=[],gain=1,n=0;
    // The breeze carries them to the right, so they start further left.
    const leaf=(y=-24)=>({x:rnd(-s.h*.16,s.w),y,r:rnd(8,12),v:rnd(13,21),a:rnd(6,15),f:rnd(.2,.42),p:rnd(TAU),q:rnd(TAU),w:rnd(.3,.65),spin:rnd(-.16,.16),img:pick(images),ux:0,uy:0});
    const sway=l=>l.x+Math.sin(s.t*l.f+l.p)*l.a;
    const lay=(x,r,img,sink=0)=>{
      lying.push({x,y:s.h-pile.at(x)+sink+rnd(-2,3),r,img,turn:rnd(TAU),flat:rnd(.7,1)});
      if(lying.length>s.w/3.2)lying.shift();
    };
    function cover(part){
      pile.h.fill(0);lying=[];
      for(let k=0,layers=Math.round(part*4);k<layers;k++){
        for(let x=rnd(20);x<s.w;x+=rnd(13,26))lay(x,rnd(8,12),pick(images),3);
        pile.h=pile.top.map(h=>h*(k+1)/4);
      }
    }
    return {begin(part){cover(part);for(const l of air)l.y=rnd(s.h*.85)},
      size(){
        const part=pile.limit?pile.h.reduce((a,b)=>a+b,0)/pile.h.length/(pile.limit*.78):0;
        pile.size();
        if(part>.05)cover(clamp(part));
        n=count(s,50000,3,9);
        while(air.length<n)air.push(leaf(rnd(-s.h,s.h*.4)));
        air.length=n;
        gain=clamp(s.w*pile.limit*1.2/(n*17/s.h*330)/34,1,14);
      },
      stir(x,y,vx,vy){
        const speed=Math.hypot(vx,vy);
        for(const l of air){const k=near(x,y,{x:sway(l),y:l.y},70);if(k){l.ux=clamp(l.ux+vx*.05*k,-110,110);l.uy=clamp(l.uy+(vy*.04-speed*.014)*k,-70,50)}}
        if(speed<25||s.busy||y<s.h-pile.limit-40)return;
        lying=lying.filter(l=>{
          const k=near(x,y,l,34);
          if(!k||Math.random()>.35+k)return true;
          // It lifts a little, drifts aside and comes down somewhere else.
          air.push({...leaf(l.y-2),x:l.x,a:rnd(2,7),r:l.r,img:l.img,ux:clamp(vx*rnd(.06,.16),-120,120)+rnd(-16,16),uy:-rnd(26,62)-Math.min(46,speed*.045),spare:true});
          pile.add(l.x,-gain*1.1,1.4);
          return false;
        });
        for(let i=0;i<pile.h.length;i++)pile.h[i]=Math.max(0,pile.h[i]);
      },
      step(dt){
        // Leaving is a gust of wind.
        const wind=3+3*Math.sin(s.t/9)+(s.leaving?65*s.out/s.exit:0),calm=Math.exp(-1.7*dt);
        for(const l of air){
          l.ux*=calm;l.uy*=calm;l.x+=(wind+l.ux)*dt;l.y+=(l.v+l.uy)*dt;
          // Swept leaves gather at the side of the pane instead of leaving it.
          if(l.spare&&!s.leaving&&(l.x>s.w-8&&l.ux>0||l.x<8&&l.ux<0)){l.x=clamp(l.x,8,s.w-8);l.ux*=-.15}
          if(l.spare&&!s.leaving)l.x-=wind*dt;
          const x=sway(l),away=l.x>s.w+60||l.x<-s.h*.2;
          if(away||!s.leaving&&l.v+l.uy>0&&l.y>s.h-pile.at(x)-2){
            if(!away&&!s.busy&&x>-6&&x<s.w+6){
              lay(x,l.r,l.img);
              if(!l.spare)for(let k=0;k<2;k++)lay(clamp(x+rnd(-26,26),0,s.w),l.r,pick(images),3);
              pile.add(x,gain,l.spare?1.4:2.6);
            }
            if(l.spare)l.done=true;else Object.assign(l,leaf());
          }
        }
        air=air.filter(l=>!l.done);
        if(!s.keep&&lying.length){lying=[];pile.h.fill(0)}
        pile.settle(dt*.25,1.1);
      },
      draw(g){
        const fade=ease(s.life/9);
        wash(g,s,[[0,.06],[.6,.02],[1,.12]],fade*s.tint);
        g.globalAlpha=ease(s.keep);
        for(const l of lying){
          g.save();g.translate(l.x+s.out*(16+l.r*2.8),l.y-s.out*l.r*.7);g.rotate(l.turn+s.out*l.r*.08);g.scale(1,l.flat);
          g.drawImage(l.img,-l.r*1.2,-l.r*1.3,l.r*2.4,l.r*2.8);g.restore();
        }
        g.globalAlpha=ease(s.life/3);
        for(const l of air){
          // A slow tilt, never a somersault.
          g.save();g.translate(sway(l),l.y);g.rotate(l.p+s.t*l.spin+Math.sin(s.t*l.f+l.p)*.2);
          g.scale(.7+.3*Math.cos(s.t*l.w+l.q),1);g.drawImage(l.img,-l.r*1.2,-l.r*1.3,l.r*2.4,l.r*2.8);g.restore();
        }
      }};
  }

  // ---------- 春: long, thin willow branches that grow down, and a little fluff in the air
  function spring(s){
    // Fresh green, unless the page itself is green: then deep green or a pale one.
    const greens=[['#a3cc6d','#93c05c','#b4d885','#a3b06a',[150,196,98]],['#3f7d4a','#4c8a52','#357043','#3d6b42',[66,128,76]],['#dcedb0','#cfe49c','#e6f3c4','#c4d694',[218,236,174]]];
    let twigs=[],fluff=[],n=0,green=greens[0];
    const down=(y=rnd(-40,s.h*.8))=>({x:rnd(-s.h*.3,s.w),y,r:rnd(1.3,2.3),v:rnd(5,9),a:rnd(6,16),f:rnd(.14,.32),p:rnd(TAU),ux:0,uy:0});
    const breeze=x=>Math.sin(s.t*.36+x*.004)*.7+Math.sin(s.t*.83+x*.009)*.3;
    const at=p=>p.x+Math.sin(s.t*p.f+p.p)*p.a;
    // The first leaves are there at once; the rest grows down in about four minutes.
    const reach=t=>(.16*ease((s.grown-t.d*.2)/4)+.84*(1-Math.exp(-Math.max(0,s.grown-t.d)/75)))*(1-.34*s.out);
    return {begin(){},
      paint(){
        const apart=x=>window.deskCards.far(x[4],s.page);
        green=apart(greens[0])>.18?greens[0]:greens.slice(1).sort((a,b)=>apart(b)-apart(a))[0];
      },
      size(){
        const k=Math.round(clamp(s.w/64,3,13));
        twigs=Array.from({length:k},(_,i)=>{
          // Long at both sides, short in the middle, like a curtain that is drawn back.
          const u=k>1?(i+rnd(.15,.85))/k:.9,side=Math.abs(2*u-1),l=s.h*clamp(.14+.6*side**1.5+rnd(-.04,.12),.1,.82),n=Math.round(clamp(l/14,8,40));
          return {x:u*s.w,l,n,p:rnd(TAU),q:rnd(TAU),d:rnd(0,14),bend:0,v:0,
            leaf:Array.from({length:n+1},()=>({c:Math.floor(rnd(3)),l:rnd(12,19),t:rnd(.2,.42)}))};
        });
        n=count(s,36000,3,12);
        while(fluff.length<n)fluff.push(down());
        fluff.length=n;
      },
      stir(x,y,vx,vy){
        // Branches give way a little and swing back.
        for(const t of twigs){
          const long=t.l*reach(t);
          if(y>long+12)continue;
          const k=1-Math.abs(x-(t.x-Math.sin(t.bend)*y))/40;
          if(k>0)t.v=clamp(t.v-clamp(vx*.0005*k,-.07,.07),-.24,.24);
        }
        for(const p of fluff){
          const k=near(x,y,{x:at(p),y:p.y},64);
          if(!k||Math.hypot(vx,vy)<20)continue;
          p.ux=clamp(p.ux+vx*.06*k,-70,70);p.uy=clamp(p.uy+(vy*.04-Math.hypot(vx,vy)*.02-6)*k,-46,26);
        }
      },
      step(dt){
        const calm=Math.exp(-1.5*dt);
        for(const t of twigs){t.v+=(-t.bend*5-t.v*3.4)*dt;t.bend=clamp(t.bend+t.v*dt,-.11,.11)}
        for(const p of fluff){
          p.ux*=calm;p.uy*=calm;p.x+=(3+breeze(p.x)*3+p.ux)*dt;p.y+=(p.v+p.uy)*dt;
          if(p.x>s.w+50||p.x<-s.h*.35||p.y<-60||p.y>s.h+10)Object.assign(p,down(-10));
        }
      },
      draw(g){
        const show=ease(s.life/9);
        wash(g,s,[[0,.08],[.5,.02],[1,.06]],show*s.tint);
        g.globalAlpha=.9;g.lineCap='round';
        for(const t of twigs){
          const long=reach(t),n=t.n,seg=t.l/n*long,w=breeze(t.x)*.036+t.bend;
          let x=t.x,y=-6;
          const path=[[x,y,0]];
          for(let k=1;k<=n;k++){
            const a=Math.PI/2-w*(k/n)**.8-Math.sin(s.t*.7+t.q-k*.24)*.011*k/n;
            x+=Math.cos(a)*seg;y+=Math.sin(a)*seg;path.push([x,y,a]);
          }
          g.lineWidth=.8;g.strokeStyle=green[3];
          g.beginPath();path.forEach(([a,b],i)=>i?g.lineTo(a,b):g.moveTo(a,b));g.stroke();
          path.forEach(([a,b,angle],k)=>{
            if(!k)return;
            const f=t.leaf[k],side=k%2?1:-1,l=f.l*(1-.35*k/n)*clamp(long*1.8);
            g.save();g.translate(a,b);g.rotate(angle+side*(f.t+Math.sin(s.t*.9+k+t.p)*.025));
            g.fillStyle=green[f.c];g.beginPath();g.moveTo(0,0);g.quadraticCurveTo(l*.4,-l*.12,l,0);g.quadraticCurveTo(l*.4,l*.12,0,0);g.fill();g.restore();
          });
        }
        for(const [more,paint] of [[.8,'rgba(150,170,120,.26)'],[0,'#fffffa']]){
          g.globalAlpha=show*.8;g.fillStyle=paint;g.beginPath();
          for(const p of fluff){const x=at(p);g.moveTo(x+p.r+more,p.y);g.arc(x,p.y,p.r+more,0,TAU)}
          g.fill();
        }
      }};
  }

  // A gull with both wings spread. It beats them a few times, then it glides.
  function gull(g,x,y,k,t,tilt,to,dim){
    const beat=Math.max(0,Math.sin(t*.55))**.6,f=.42+Math.sin(t*4.6)*beat*.62;
    g.save();g.translate(x,y-f*3);g.scale(k*to,k);g.rotate(tilt);g.lineJoin=g.lineCap='round';g.lineWidth=.9;g.strokeStyle=dim?'#7f93a5':'#7d93a4';
    for(const d of [1,-1]){
      const q=d>0?.9:1,ex=d*10*q,ey=-9*f-1,tx=d*25*q,ty=ey+6*(1-f)-1.5;
      const wing=()=>{g.beginPath();g.moveTo(d*1.5,-1.6);g.quadraticCurveTo(d*4.5*q,ey-1.600,ex,ey);g.quadraticCurveTo(d*17*q,ey-1.200,tx,ty);g.quadraticCurveTo(d*15*q,ey+3.6,d*8.500*q,ey+5.200);g.quadraticCurveTo(d*4*q,ey+7,d*1.2,1.4);g.closePath()};
      wing();g.fillStyle=dim?(d>0?'#b3c1cd':'#c6d1da'):(d>0?'#b7c6d2':'#c9d6df');g.fill();
      g.save();wing();g.clip();g.fillStyle='#5a6b7b';g.beginPath();g.moveTo(d*19*q,ey-6);g.lineTo(d*30*q,ey-6);g.lineTo(d*30*q,ty+8);g.lineTo(d*20.500*q,ty+8);g.closePath();g.fill();g.restore();
      wing();g.stroke();
    }
    g.beginPath();g.moveTo(-11.500,2.6);g.lineTo(-9.500,-.2);g.quadraticCurveTo(-3,-3.4,3.500,-3);g.quadraticCurveTo(9.600,-4,10,-.7);g.quadraticCurveTo(8,2.9,0,3.3);g.quadraticCurveTo(-6,3.6,-11.500,2.6);g.closePath();g.fillStyle=dim?'#e6ebef':'#fff';g.fill();g.stroke();
    g.beginPath();g.moveTo(9.800,-1.700);g.lineTo(13.200,-.4);g.lineTo(9.600,.2);g.closePath();g.fillStyle='#e6a549';g.fill();
    g.beginPath();g.arc(7.600,-1.600,.7,0,TAU);g.fillStyle='#3b4650';g.fill();
    g.restore();
  }
  // ---------- 夏: one or two clouds, and a calm tide that comes in and answers the pointer
  function summer(s){
    const sea=[[5,190,.42,'#bfe9f0','#4d9dbd',.55,.3],[6,150,.6,'#9adcea','#3a86aa',.55,.6],[5,210,.8,'#78cbe3','#2c6f95',.6,1]].map(([a,l,v,c,d,o,k])=>({a,l,v,c,d,o,k,p:rnd(TAU)}));
    const step=6;
    let clouds=[],full=0,surf=[],speed=[],drops=[],bird=null,wait=rnd(9,16);
    const puff=()=>sheet(170,70,2,g=>{
      g.fillStyle='#fff';g.beginPath();
      for(const [x,y,r] of [[42,48,17],[72,36,24],[106,40,20],[130,50,14]]){g.moveTo(x+r,y);g.arc(x,y,r,0,TAU)}
      g.rect(42,46,88,18);g.fill();g.clearRect(0,64,170,6);
    });
    // Where somebody writes the water goes down for a while, next door it stays.
    const tide=v=>full*(1-Math.exp(-v.grown/90))*(1-ease(v.out||0));
    const crest=(w,i,x,high)=>s.h-high*(1-i*.24)+clamp(high/26)*w.a*Math.sin(x/w.l*TAU+s.t*w.v+w.p)+(surf[Math.round(clamp(x/step,0,surf.length-1))]||0)*w.k;
    return {begin(){},
      size(){
        full=Math.min(100,s.h*.17);
        const n=s.w>900?4:s.w>420?2:1,k=Math.ceil(s.w/step)+1;
        while(clouds.length<n)clouds.push({img:puff(),u:(clouds.length+rnd(.15,.6))/n,y:rnd(8,s.h*.12),k:rnd(.6,.95),v:rnd(3,6),ux:0});
        clouds.length=n;
        surf=Array(k).fill(0);speed=Array(k).fill(0);
      },
      stir(x,y,vx,vy){
        for(const c of clouds)if(near(x,y,{x:c.u*s.w+80*c.k,y:c.y+35*c.k},80))c.ux+=vx*.03;
        if(bird&&near(x,y,bird,90))bird.up=clamp(bird.up+(y>=bird.y?-1:1)*3,-26,26);
        const top=crest(sea[0],0,x,tide(s)),fast=Math.hypot(vx,vy);
        if(y<top-16||fast<15)return;
        // A small wave runs ahead of the pointer, a hollow stays behind it.
        const i=Math.round(x/step),to=Math.sign(vx)||1,push=Math.min(58,Math.abs(vx)*.055+Math.abs(vy)*.07);
        for(let k=-3;k<=3;k++){
          const soft=1-Math.abs(k)/4;
          if(speed[i+to*3+k]!==undefined)speed[i+to*3+k]-=push*soft*.55;
          if(speed[i-to*3+k]!==undefined)speed[i-to*3+k]+=push*soft*.4;
        }
        if(fast>420&&y<top+34)for(let k=0;k<2&&drops.length<60;k++)drops.push({x:x+rnd(-8,8),y:crest(sea[2],2,x,tide(s))-2,r:rnd(1,2.2),vx:vx*.08+rnd(-28,28),vy:-rnd(40,110)});
      },
      step(dt){
        for(const c of clouds){c.ux*=Math.exp(-dt);c.u+=(c.v+c.ux)*dt/s.w;if(c.u*s.w>s.w+20)c.u=-170*c.k/s.w;else if(c.u*s.w<-175*c.k)c.u=1}
        // Now and then a gull comes by.
        if(bird){
          bird.x+=bird.to*bird.v*dt;bird.y+=(Math.sin(s.t*.5+bird.p)*3+bird.up)*dt;bird.up*=Math.exp(-.8*dt);bird.y=clamp(bird.y,18,s.h*.6);
          if(bird.x<-40||bird.x>s.w+40){bird=null;wait=rnd(35,90)}
        }else if((wait-=dt)<0){const to=pick([-1,1]);bird={x:to>0?-30:s.w+30,y:s.h*rnd(.14,.42),v:rnd(20,28),p:rnd(TAU),up:0,k:rnd(.9,1.2),to}}
        const small=dt/3;
        for(let r=0;r<3;r++){
          for(let i=0;i<surf.length;i++)speed[i]+=((surf[i-1]??surf[i])+(surf[i+1]??surf[i])-2*surf[i])*340*small-surf[i]*5*small-speed[i]*1.5*small;
          for(let i=0;i<surf.length;i++)surf[i]=clamp(surf[i]+speed[i]*small,-26,26);
        }
        for(const d of drops){d.vy+=260*dt;d.x+=d.vx*dt;d.y+=d.vy*dt;if(d.vy>0&&d.y>crest(sea[2],2,d.x,tide(s)))d.done=true}
        drops=drops.filter(d=>!d.done);
      },
      draw(g,v){
        const fade=ease(v.life/9),high=tide(v),left=Math.floor(v.x/6)*6-6,right=v.x+v.w+6;
        wash(g,s,[[0,.2],[.4,.08],[.75,.02],[1,.08]],fade*v.tint,v);
        // Clouds by day, only a trace of them on a dark page, and a deeper sea.
        g.globalAlpha=fade*(v.light<.5?.13:.58);
        for(const c of clouds)g.drawImage(c.img,c.u*s.w,c.y,170*c.k,70*c.k);
        if(bird){g.globalAlpha=.95;gull(g,bird.x,bird.y,bird.k,s.t+bird.p,Math.sin(s.t*.5+bird.p)*.06,bird.to,v.light<.5)}
        if(v.y+v.h<s.h-full-40)return;
        sea.forEach((w,i)=>{
          const line=()=>{for(let x=left;x<=right;x+=6)g.lineTo(x,crest(w,i,x,high))};
          g.globalAlpha=w.o;g.fillStyle=v.light<.5?w.d:w.c;g.beginPath();g.moveTo(left,s.h+4);line();g.lineTo(right,s.h+4);g.fill();
          g.globalAlpha=v.light<.5?.45:.75;g.strokeStyle='#fff';g.lineWidth=1.3;g.lineJoin='round';g.beginPath();line();g.stroke();
        });
        g.globalAlpha=1;g.fillStyle='#eafaff';g.beginPath();
        for(const d of drops){g.moveTo(d.x+d.r,d.y);g.arc(d.x,d.y,d.r,0,TAU)}
        g.fill();
      }};
  }
  summer.whole=true;
  // ---------- 夏夜: fireflies gather in the dusk, more with time. A quick hand scatters them.
  function fireflies(s){
    let flies=[];
    const glow=sheet(48,48,2,g=>{const p=g.createRadialGradient(24,24,0,24,24,24);p.addColorStop(0,'rgba(255,252,205,1)');p.addColorStop(.14,'rgba(255,240,130,.95)');p.addColorStop(.4,'rgba(255,228,100,.35)');p.addColorStop(1,'rgba(255,228,100,0)');g.fillStyle=p;g.fillRect(0,0,48,48)});
    const fly=()=>({u:Math.random(),w:rnd(.3,.98),a:rnd(18,60),b:rnd(14,46),f:rnd(.12,.3),q:rnd(.15,.36),p:rnd(TAU),k:rnd(.6,1),g:rnd(.5,1.1),x:0,y:0,vx:0,vy:0});
    const at=f=>({x:f.u*s.w+Math.sin(s.t*f.f+f.p)*f.a+f.x,y:f.w*s.h+Math.cos(s.t*f.q+f.p)*f.b+f.y});
    return {begin(){},
      size(){const n=count(s,20000,6,20);while(flies.length<n)flies.push(fly());flies.length=n},
      stir(x,y,vx,vy){
        const fast=Math.hypot(vx,vy);
        for(const f of flies){
          const p=at(f),k=near(x,y,p,110);
          if(!k)continue;
          const d=Math.hypot(p.x-x,p.y-y)||1,push=fast>120?Math.min(150,fast*.2)*k:-9*k;
          f.vx+=(p.x-x)/d*push;f.vy+=(p.y-y)/d*push;
        }
      },
      step(dt){for(const f of flies){f.vx+=(-f.x*.5-f.vx*1.5)*dt;f.vy+=(-f.y*.5-f.vy*1.5)*dt;f.x+=f.vx*dt;f.y+=f.vy*dt}},
      draw(g){
        const fade=ease(s.life/9);
        wash(g,s,[[0,.72],[.6,.5],[1,.8]],fade*ease((s.light-.4)/.5),s,.17);
        const many=1+(flies.length-1)*clamp(s.grown/240);
        for(const [i,f] of flies.entries()){
          const {x,y}=at(f),k=34*f.k,here=clamp(many-i);
          if(!here)break;
          g.globalAlpha=fade*here*(.1+.9*Math.max(0,Math.sin(s.t*f.g+f.p*3))**1.5);
          g.drawImage(glow,x-k/2,y-s.out*46-k/2,k,k);
        }
      }};
  }
  fireflies.under=true;
  const scenes={winter,autumn,spring,summer,night:fireflies};
  // What the other files need to add a picture: `under` puts it behind the text, `pace`
  // is the time between two drawings in milliseconds, `whole` means that all panes
  // together can show one picture.
  const kit=Object.freeze({TAU,rnd,pick,clamp,ease,ripple,sheet,wash,near,count,still});
  const add=more=>{Object.assign(scenes,more)};

  // `v` is one pane with its canvas and its colours, `s` is what happens there. Snow and
  // leaves belong to their pane: both are the same object. A `whole` picture lies behind
  // all panes like a view behind several windows: there is one `s` as large as all of them
  // together, and every `v` in `s.views` draws its own part of it, from `v.x` and `v.y` on.
  const worlds=new Set(),departing=new Map(),head=37;
  // At most one moving afterimage per pane. It no longer receives input, or
  // counts as an active scene. A new scene can start before the old one ends.
  const seconds=Object.freeze({work:1.85,change:1.35,off:1.8,timer:4.2});
  function fit(s){
    if(s.views.has(s)){
      const w=s.canvas.clientWidth,h=s.canvas.clientHeight;
      if(w<60||h<70){s.scene.rest?.(true);s.w=0;return false}
      if(w===s.w&&h===s.h)return true;
      s.w=w;s.h=h;
      s.canvas.width=Math.round(w*s.scale);s.canvas.height=Math.round(h*s.scale);
      s.scene.size();
      return true;
    }
    const all=s.box?.getBoundingClientRect();
    let w=all?.width,h=all&&all.height-head;
    for(const v of s.views){
      const b=v.canvas.getBoundingClientRect(),x=all?b.left-all.left:0,y=all?b.top-all.top-head:0,small=all?b.width<40||b.height<24:b.width<60||b.height<70;
      if(!all){w=b.width;h=b.height}
      if(small){v.w=0;continue}
      if(Math.abs(b.width-v.w)<.5&&Math.abs(b.height-v.h)<.5&&Math.abs(x-v.x)<.5&&Math.abs(y-v.y)<.5)continue;
      Object.assign(v,{x,y,w:b.width,h:b.height,own:{}});
      v.canvas.width=Math.round(v.w*s.scale);v.canvas.height=Math.round(v.h*s.scale);
    }
    const seen=[...s.views].some(v=>v.w);
    if(seen&&(Math.abs(w-s.w)>.5||Math.abs(h-s.h)>.5)){s.w=w;s.h=h;for(const v of s.views)v.own={};s.scene.size()}
    else if(seen)s.scene.layout?.();
    return seen;
  }
  function draw(v,s=v.world){
    if(!v.w)return;
    const g=v.canvas.getContext('2d'),k=s.scale,x=v.x||0,y=v.y||0;
    g.setTransform(k,0,0,k,-x*k,-y*k);g.globalAlpha=1;g.clearRect(x,y,v.w,v.h);
    s.scene.draw(g,v);
  }
  function release(v){
    if(!v)return;
    const s=v.world;
    v.watch.disconnect();v.canvas.remove();s.views.delete(v);
    if(live.get(v.host)===v)live.delete(v.host);
    if(departing.get(v.host)===v)departing.delete(v.host);
    if(!s.views.size){clearTimeout(s.later);s.scene?.dispose?.();worlds.delete(s)}
    else if(s.scene?.layout)s.scene.layout();
  }
  function drop(host){
    window.deskCat?.quit(host,true);
    release(live.get(host));release(departing.get(host));
  }
  function settle(){
    for(const v of departing.values())release(v);
    window.deskCat?.clearTail();
  }
  still.addEventListener('change',()=>{
    if(still.matches){
      settle();
      for(const s of worlds)s.scene.rest?.(true);
    }
    else{last=performance.now();run()}
  });
  // The colour card may change while it is snowing. White snow and pale fluff need a tint
  // on light paper; on a dark page they show by themselves and it would only dull the text.
  function look(v,now){
    const {page,text}=paper(v.host),key=page+'/'+text;
    v.looked=now;
    if(v.coat===key)return;
    v.coat=key;v.page=page;v.text=text;
    v.light=(page[0]*.299+page[1]*.587+page[2]*.114)/255;v.tint=ease((v.light-.42)/.5);
    // White letters: this is a dark page.
    v.dim=text[0]+text[1]+text[2]>380;
    // The page with some of another colour in it, never so that the text gets lost.
    v.mix=(rgb,share=1,min=4.7)=>window.deskCards.tune(window.deskCards.mix(rgb,v.page,share),v.text,min).map(Math.round);
    v.tone=(rgb,share,min)=>`rgb(${v.mix(rgb,share,min).join(' ')})`;
    v.own={};v.world.scene?.paint?.(v);
  }
  // Panes can change places without changing their size.
  function moved(s){
    const all=s.box?.getBoundingClientRect();
    return !!all&&[...s.views].some(v=>{const b=v.canvas.getBoundingClientRect();return v.w&&Math.abs(b.width-v.w)<.5&&Math.abs(b.height-v.h)<.5&&(Math.abs(b.left-all.left-v.x)>.5||Math.abs(b.top-all.top-head-v.y)>.5)});
  }
  // Thirty pictures a second are enough for snow, and kind to the battery.
  function tick(now){
    frame=0;
    if(!worlds.size||resting||still.matches)return;
    if(now-last>=31){
      const dt=Math.min(.12,(now-last)/1000);
      last=now;
      for(const s of [...worlds]){
        s.t+=dt;
        let ending=false,fresh=false;
        for(const v of [...s.views]){
          if(v.leaving){
            // One opacity for the composited image, including shadows, foam and
            // stars. Freeze growth but let the wind, water and animals keep moving.
            const progress=clamp((now-v.began)/(v.exit*1000));
            if(progress>=1||!v.host.isConnected){release(v);continue}
            ending=true;
            v.out=ease(progress);
            v.canvas.style.opacity=String((1-v.out)*(v.opacity??1));
            continue;
          }
          v.life+=dt;
          // While somebody works in this pane nothing may lie over the last lines:
          // what has gathered goes, only what is in the air stays.
          // What lies behind the text is in nobody's way.
          v.busy=!s.under&&now-v.worked<20000;
          // Dim only the busy part of a panorama. Retain this opacity during exit.
          if(s.reading){
            const active=now-v.worked<20000;
            const q=clamp((v.quiet||0)+dt*(active?1.1:-.44));
            if(q!==v.quiet){
              v.quiet=q;v.opacity=1-(1-s.reading)*ease(q);
              v.canvas.style.opacity=String(v.opacity);
            }
          }
          v.keep=v.busy?clamp(v.keep-dt/1.25):1;
          v.grown=v.busy?v.grown*Math.exp(-4*dt):v.grown+dt;
          if(now-v.looked>700)look(v,now);
          if(v.life<8)fresh=true;
        }
        if(!s.views.size)continue;
        if(!s.views.has(s)){
          if(!ending||[...s.views].some(v=>!v.leaving)){s.life+=dt;s.grown+=dt}
          if(now-s.placed>700){s.placed=now;if(moved(s))fit(s)}
        }
        if(!s.w||now<s.waitUntil)continue;
        // Slow pictures are drawn less often.
        s.due+=dt;
        if(s.pace&&!ending&&s.due*1000<s.pace-8)continue;
        const change=s.scene.step(s.due);
        if(s.scene.readyToMove)s.hiddenFor=s.scene.readyToMove()?(s.hiddenFor||0)+s.due:0;
        s.due=0;
        if(change!==false||ending||fresh)for(const v of s.views)draw(v,s);
      }
    }
    run();
  }
  function run(){if(!frame&&worlds.size&&!resting&&!still.matches){frame=requestAnimationFrame(tick)}}
  // By itself a summer day brings the sea and a summer night the fireflies. Chosen by
  // name, each of them is there at any hour. `part` starts with the ground covered that far.
  // `whole` is the box around all panes, for one picture behind all of them.
  function start(host,{name='',part=0,whole=null}={}){
    // The cat is one animal for all panes and has a canvas of its own.
    if((name==='cat'||name==='doze')&&window.deskCat){
      if(live.has(host))leave(host,'change');
      window.deskCat.start(host,name);return;
    }
    leave(host,'change');
    if(!scenes[name])name=season()==='summer'&&dark()?'night':season();
    const make=scenes[name],{under=false,pace=0,scale=0}=make,box=make.whole?whole:null,canvas=document.createElement('canvas');
    canvas.className=under?'deep-sky deep-under':'deep-sky';canvas.setAttribute('aria-hidden','true');canvas.dataset.season=name;
    host.append(canvas);
    if(still.matches)part=.8;
    const v={host,canvas,x:0,y:0,w:0,h:0,life:part?30:0,grown:240*part,keep:1,busy:false,worked:-1e9,out:0,leaving:false,own:{}};
    let s=box&&[...worlds].find(q=>q.name===name&&q.box===box&&[...q.views].some(view=>!view.leaving));
    const joins=!!s;
    if(!s){
      s=make.whole?{w:0,h:0,life:v.life,grown:v.grown,box}:v;
      // All panes there are, also those that do not show the picture yet.
      const rooms=()=>{const all=box?.getBoundingClientRect();return all?[...box.querySelectorAll('.deep-pane')].map(p=>{const b=p.getBoundingClientRect();return {x:b.left-all.left,y:b.top-all.top,w:b.width,h:b.height-head}}).filter(b=>b.w>40&&b.h>40):[{x:0,y:0,w:s.w,h:s.h}]};
      Object.assign(s,{name,under,reading:make.reading,pace,rooms,due:0,t:rnd(100),placed:0,scale:scale||Math.min(2,window.devicePixelRatio||1),views:new Set()});
      worlds.add(s);
    }
    v.world=s;s.views.add(v);
    look(v,performance.now());
    if(!joins){
      s.scene=make(s);s.scene.paint?.(v);
      // An outgoing visitor finishes its fade before a new one can descend.
      if(s.scene.readyToMove)for(const old of departing.values())if(old.world.scene.readyToMove)
        s.waitUntil=Math.max(s.waitUntil||0,old.began+old.exit*1000);
    }
    live.set(host,v);
    // While a divider is dragged the picture just stretches. It is laid out again afterwards.
    v.watch=new ResizeObserver(()=>{
      clearTimeout(s.later);
      s.later=setTimeout(()=>{if(worlds.has(s)&&fit(s))for(const q of s.views)draw(q,s)},90);
    });
    if(fit(s)){if(part&&!joins)s.scene.begin(part);draw(v,s)}
    v.watch.observe(canvas);
    if(!frame)last=performance.now();
    run();
  }
  function leave(host,reason='work'){
    window.deskCat?.quit(host,false,seconds[reason]);
    const v=live.get(host),previous=departing.get(host);
    if(still.matches){drop(host);return}
    if(!v){
      // Resuming work during a long timed exit shortens only its remaining
      // motion. Do not reset progress on each key press.
      if(previous&&reason==='work'&&previous.exit>seconds.work){
        const now=performance.now(),u=clamp((now-previous.began)/(previous.exit*1000));
        previous.exit=seconds.work;previous.began=now-u*previous.exit*1000;
      }
      return;
    }
    if(!host.isConnected||!v.w){release(v);return}
    // Rapidly sampling the menu should not replace a visible image with
    // the nearly transparent first frame of an intermediate selection.
    if(previous&&v.life<.32&&previous.out<.8){release(v);return}
    release(previous);
    live.delete(host);departing.set(host,v);
    v.leaving=true;v.began=performance.now();v.exit=seconds[reason];
    v.canvas.classList.replace('deep-sky','deep-sky-out');
    v.world.scene.leave?.();
    run();
  }
  // The pointer moves through the picture. A quick sweep is followed along its whole
  // way, so that it leaves a trace and not a row of dots.
  function stir(host,e){
    if(window.deskCat?.has(host)){window.deskCat.stir(host,e);return}
    const v=live.get(host),s=v?.world;
    if(!v||v.leaving||!v.w||still.matches)return;
    const box=v.canvas.getBoundingClientRect(),x=e.clientX-box.left+(v.x||0),y=e.clientY-box.top+(v.y||0),now=e.timeStamp,from=s.hand;
    if(e.clientY>=box.top&&e.clientY<=box.bottom)s.scene.point?.(x,y);
    s.hand={x,y,now};
    if(!from||now-from.now>160||e.clientY<box.top-4)return;
    const dt=Math.max(8,now-from.now)/1000,far=Math.hypot(x-from.x,y-from.y),n=Math.min(24,Math.ceil(far/9));
    const vx=clamp((x-from.x)/dt,-1500,1500),vy=clamp((y-from.y)/dt,-1500,1500);
    for(let k=1;k<=n;k++)s.scene.stir(from.x+(x-from.x)*k/n,from.y+(y-from.y)*k/n,vx/Math.sqrt(n),vy/Math.sqrt(n));
  }
  // Somebody clicks, types or scrolls in a pane that keeps its picture.
  function work(host){
    window.deskCat?.work(host);
    const v=live.get(host);
    if(!v||v.leaving)return;
    if(still.matches)drop(host);else{v.worked=performance.now();v.world.scene.work?.(v)}
  }
  // Is there a picture, and if it can be one for all panes: is it as large as wanted?
  function has(host,whole){
    if(window.deskCat?.has(host))return true;
    const v=live.get(host);
    return !!v&&!v.leaving&&(whole===undefined||v.world===v||v.world.box===(whole||null));
  }
  // Nobody is at the desk: keep the picture, stop the clock.
  function rest(on){
    window.deskCat?.rest(on);
    if(resting===on)return;
    resting=on;
    for(const s of worlds)s.scene.rest?.(on);
    if(!on){last=performance.now();run()}
  }
  const canMove=host=>(live.get(host)?.world.hiddenFor||0)>=10&&!still.matches;
  window.deskSeason=Object.freeze({kit,add,canMove,start,leave,work,stir,drop,rest,season,has,settle,seconds,test:{world:host=>live.get(host)?.world,view:host=>live.get(host),step(s){for(let q=0;q<s;q+=.1)for(const w of worlds){if(w.views.has(w)){w.t+=.1;w.life+=.1;w.grown+=.1}else{w.t+=.1;w.life+=.1;w.grown+=.1;for(const v of w.views){v.life+=.1;v.grown+=.1}}if(w.w)w.scene.step(.1)}for(const w of worlds)for(const v of w.views)draw(v,w)}}});
})();
