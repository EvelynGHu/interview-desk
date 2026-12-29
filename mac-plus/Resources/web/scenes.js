// More pictures for a pane of 深度: a beach seen from the air, a goldfish pond, a raked
// garden, the light from a window, and a starry sky. All of them lie behind the text, in
// colours that the text can always be read on. They are flat and slow, they begin with
// an empty page, and the pointer can touch them. `s` is the whole picture, `v` the pane
// that is drawn right now: its part of the picture (v.x, v.y, v.w, v.h) and its colours.
// What a pane paints only once is kept in `v.own`.
(()=>{
  'use strict';
  const {TAU,rnd,pick,clamp,ease,ripple,sheet,near,count}=window.deskSeason.kit;
  const within=(v,x,y,r)=>x>v.x-r&&x<v.x+v.w+r&&y>v.y-r&&y<v.y+v.h+r;
  const lerp=(a,b,t)=>a+(b-a)*t,line=(g,pts)=>{pts.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y))};
  // A soft closed line through some points.
  function blob(g,pts){
    const mid=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2],n=pts.length,start=mid(pts[n-1],pts[0]);
    g.beginPath();g.moveTo(...start);
    for(let i=0;i<n;i++)g.quadraticCurveTo(...pts[i],...mid(pts[i],pts[(i+1)%n]));
    g.closePath();
  }

  // ---------- 海滩: the sea from above. Every wave leaves wet sand, a line of foam, and
  // now and then something that it brought along. The pointer draws in the sand until a
  // wave takes it back.
  const finds={
    scallop(g,c){
      const top=[];for(let i=0;i<=6;i++){const a=Math.PI*(1.13+.74*i/6);top.push([Math.cos(a)*10,Math.sin(a)*10+3])}
      g.beginPath();g.moveTo(0,8);g.lineTo(-3.6,7);g.lineTo(-3,4.6);g.quadraticCurveTo(-9,2,...top[0]);
      for(let i=1;i<top.length;i++){const m=[(top[i-1][0]+top[i][0])/2*1.12,(top[i-1][1]+top[i][1]-6)/2*1.12+3];g.quadraticCurveTo(...m,...top[i])}
      g.quadraticCurveTo(9,2,3,4.6);g.lineTo(3.6,7);g.closePath();g.fillStyle=c[0];g.fill();
      g.strokeStyle=c[1];g.lineWidth=1;g.beginPath();for(let i=1;i<6;i++){g.moveTo(0,6);g.lineTo(top[i][0]*.86,top[i][1]*.86)}g.stroke();
    },
    auger(g,c){
      for(let i=0;i<6;i++){g.beginPath();g.ellipse(-8+i*3.4,0,3.6-i*.25,5.2-i*.82,.18,0,TAU);g.fillStyle=c[i%2];g.fill()}
    },
    star(g,c){
      g.beginPath();for(let i=0;i<=60;i++){const a=i/60*TAU,r=6.4+3.7*Math.cos(5*a);g.lineTo(Math.cos(a-1.57)*r,Math.sin(a-1.57)*r)}g.closePath();g.fillStyle=c[0];g.fill();
      g.fillStyle=c[1];for(let k=0;k<5;k++)for(const r of [2.6,5,7.2]){const a=k/5*TAU-1.57;g.beginPath();g.arc(Math.cos(a)*r,Math.sin(a)*r,.75,0,TAU);g.fill()}
    },
    pebbles(g,c){
      for(const [x,y,a,b,r,k] of [[-4,1,5.4,3.9,.3,0],[4.4,-1.6,4.2,3.2,-.4,1],[3,4.2,2.6,2,.1,0]]){g.beginPath();g.ellipse(x,y,a,b,r,0,TAU);g.fillStyle=c[k];g.fill()}
    },
    weed(g,c){
      g.strokeStyle=c[0];g.lineCap='round';g.lineWidth=2.4;
      for(const [a,b,x,y] of [[-6,-6,-9,3],[1,-9,3,-1],[7,-4,10,4]]){g.beginPath();g.moveTo(0,8);g.bezierCurveTo(a,b+8,x-a,y,x,y-7);g.stroke()}
    },
    bottle(g,c){
      const glass=()=>{g.beginPath();g.moveTo(-15,-4.600);g.quadraticCurveTo(-17,0,-15,4.600);g.lineTo(3,5.2);g.quadraticCurveTo(7.6,5,8.4,2.2);g.lineTo(13.5,2);g.lineTo(13.5,-2);g.lineTo(8.4,-2.2);g.quadraticCurveTo(7.6,-5,3,-5.2);g.closePath()};
      glass();g.fillStyle=c[0];g.fill();
      g.fillStyle='#f6ead0';g.beginPath();g.moveTo(-11.500,-2.4);g.lineTo(1.5,-2.8);g.lineTo(1.8,2);g.lineTo(-11.300,2.4);g.closePath();g.fill();
      g.strokeStyle='#d4695a';g.lineWidth=1.3;g.beginPath();g.moveTo(-5,-2.5);g.lineTo(-4.8,2.1);g.stroke();
      glass();g.globalAlpha*=.42;g.fillStyle=c[0];g.fill();g.globalAlpha/=.42;g.strokeStyle=c[1];g.lineWidth=.9;g.stroke();
      g.fillStyle='#c29a63';g.fillRect(13,-1.900,3.6,3.8);
      g.strokeStyle='rgba(255,255,255,.75)';g.lineCap='round';g.lineWidth=1;g.beginPath();g.moveTo(-12.500,-3.600);g.lineTo(-1,-3.900);g.stroke();
    }
  };
  function beach(s){
    const bay=ripple(),step=7,turn=rnd(.05,.11)*pick([-1,1]);
    let base=0,run=0,slope=0,lobe=15,waves=[],wet=[],things=[],trail=[],ribs=[],gull=null,wait=rnd(24,40),dry=rnd(6,12),tide=0,last=null;
    const shore=x=>s.h-base-(x-s.w/2)*slope-bay(x/190)*9;
    const go=w=>w.t<0?0:w.t<w.up?1-(1-w.t/w.up)**2.4:w.t<w.up+w.stay?1:1-1.12*ease((w.t-w.up-w.stay)/w.down);
    // Where the edge of a wave is right now. Before it breaks it is a line out at sea.
    const front=(w,x,k=go(w))=>shore(x)+(w.t<0?base*.95*(-w.t/w.come)**1.2:0)-w.reach*k-(7+lobe*clamp(k))*w.line(x/165)-2.2*Math.sin(x/13+w.q);
    const edge=w=>{const pts=[],k=go(w);for(let x=-step;x<=s.w+step;x+=step)pts.push([x,front(w,x,k)]);return pts};
    const roll=(first=false)=>({t:first?-1.500:-4.500,come:4.5,up:rnd(5.6,7),stay:.6,down:rnd(8,10.5),reach:run*(first?.72:rnd(.4,1)),line:ripple(),q:rnd(TAU),pts:[],
      dash:[0,1,2].map(()=>Array.from({length:8},(_,i)=>i%2?rnd(7,20):rnd(12,46)))});
    const at=x=>Math.round(clamp(x,0,s.w)/step)+1,apart=(x,y,r)=>!things.some(t=>Math.hypot(t.x-x,t.y-y)<r)&&s.rooms().some(b=>x>b.x+16&&x<b.x+b.w-16&&y>b.y+14&&y<b.y+b.h-10);
    const lay=(kind,x,y,more)=>things.push({kind,x,y,k:rnd(.85,1.15),a:kind==='crab'?0:rnd(-.6,.6),see:0,c:Math.floor(rnd(3)),to:pick([-1,1]),shy:0,walk:0,rest:rnd(2,4),p:rnd(TAU),old:0,...more});
    const crabs=()=>things.filter(t=>t.kind==='crab').length;
    // Something new comes ashore with this wave.
    function bring(w){
      const here=things.filter(t=>!t.high).length;
      if(here>=Math.min(Math.round(clamp(s.w/70,4,14)),2+s.grown/(s.w>700?22:40))||Math.random()>.62)return;
      const crab=!crabs()&&s.grown>45&&Math.random()<.42,bottle=!things.some(t=>t.kind==='bottle')&&s.grown>70&&Math.random()<.3;
      const kind=crab?'crab':bottle?'bottle':pick(['scallop','scallop','auger','star','pebbles','weed']);
      for(let k=0;k<8;k++){const x=rnd(.04,.96)*s.w,y=front(w,x,1)+rnd(5,28);if(apart(x,y,46)){lay(kind,x,y);return}}
    }
    // High up, where no wave comes, single things lie about for a while.
    function strew(){
      const low=s.h-base-run*1.25,most=Math.round(clamp(s.w*low/95000,low>120?1:0,8));
      if(things.filter(t=>t.high).length>=most)return;
      const kind=s.w>700&&crabs()<2&&s.grown>60&&Math.random()<.25?'crab':pick(['scallop','auger','star','pebbles','pebbles','scallop']);
      for(let k=0;k<12;k++){const x=rnd(.03,.97)*s.w,y=rnd(24,low);if(apart(x,y,150)){lay(kind,x,y,{high:true,seen:true,stay:rnd(150,300)});return}}
    }
    return {
      paint(v){
        // The page is the sand. Only the sea brings a colour.
        const deep=v.dim?.8:1,own=window.deskCut.palette(v);
        v.c={sand:own.deep(.03),grain:own.deep(.17),wet:own.deep(.085),
          sea:[[164,224,222],[112,204,212],[74,178,200]].map((q,i)=>v.tone(v.dim?[[40,108,122],[28,88,108],[20,70,94]][i]:q,deep*.92)),
          foam:v.dim?'#cfe3e8':'#ffffff',
          things:{scallop:[['#f7c9b8','#e39a86'],['#fbe6c4','#dcb27c'],['#e9c3d6','#c68fae']],auger:[['#ecd5ae','#c99f6c'],['#f3dfd2','#cda18e'],['#d9cdb8','#a08f74']],
            star:[['#ee8f66','#fbd2b4'],['#e9a94e','#fbe3ac'],['#dd7f7b','#f7c6bd']],pebbles:[['#a9b1b8','#cfd3d6'],['#b8a998','#ddd0c0'],['#8fa3a5','#c3d0cf']],
            weed:[['#7fa35f'],['#5f9270'],['#a8934e']],bottle:[['#a9d8bd','#4f8f72'],['#b3dbe0','#4c8794'],['#d9dfa6','#8a9447']]}};
      },
      begin(part){for(let i=0;i<240*part*4;i++)this.step(.25)},
      size(){
        base=clamp(s.h*.1,34,84);run=clamp(s.h*.23,46,180);slope=turn*Math.min(1,560/s.w);lobe=15+9*clamp((s.w-500)/600);
        if(!waves.length)waves=[roll(true)];
        for(const w of waves)w.pts=edge(w);
        for(const w of wet)w.pts=w.pts.filter(q=>q[0]<=s.w+step);
        for(const t of things){t.x=clamp(t.x,10,s.w-10);t.y=Math.min(t.y,s.h-10)}
        // The wind has drawn a few lines in the dry sand.
        const low=s.h-base-run*1.5,wind=rnd(-.16,.16);
        ribs=Array.from({length:Math.round(clamp(s.w*low/42000,0,18))},()=>({x:rnd(s.w),y:rnd(10,low),a:wind+rnd(-.08,.08),p:rnd(TAU),n:Math.round(rnd(3,5)),l:rnd(38,84)}));
      },
      stir(x,y,vx,vy){
        const speed=Math.hypot(vx,vy);
        for(const t of things)if(t.kind==='crab'&&near(x,y,t,58)&&speed>30)t.shy=rnd(3,5);
        const water=Math.min(...waves.map(w=>w.t>0?w.pts[at(x)]?.[1]??1e4:1e4),shore(x));
        if(y>water-4||speed<20){last=null;return}
        if(last&&Math.hypot(x-last.x,y-last.y)<5)return;
        last={x,y,a:1,go:!!last&&s.t-last.at<.25,at:s.t};
        trail.push(last);
        if(trail.length>260)trail.shift();
      },
      step(dt){
        tide+=dt;
        for(const w of waves){
          const was=w.t;w.t+=dt;w.pts=edge(w);
          const full=w.up+w.stay;
          if(was<full&&w.t>=full){wet.push({pts:w.pts,a:1,dash:w.dash[1]});bring(w)}
        }
        const lead=waves.at(-1);
        if(lead.t>lead.up+lead.stay+lead.down*.45){const w=roll();w.pts=edge(w);waves.push(w)}
        waves=waves.filter(w=>w.t<w.up+w.stay+w.down||w===waves.at(-1));
        for(const w of wet)w.a-=dt/15;
        wet=wet.filter(w=>w.a>0);
        if((dry-=dt)<0){dry=rnd(9,18);strew()}
        const top=x=>{let y=1e4;for(const w of waves)if(w.t>0)y=Math.min(y,w.pts[at(x)][1]);return y};
        for(const t of things){
          t.old+=dt;
          const water=top(t.x),far=water-t.y;
          // The water has gone back: there it is.
          if(!t.seen){if(far>2)t.seen=true}else t.see=Math.min(1,t.see+dt*(t.high?.35:1.2));
          if(t.gone){t.see-=dt*(t.high?.45:.9)+(t.high?dt*.35:dt*1.2);if(!t.high)t.y+=dt*9;continue}
          if(t.high?t.old>t.stay:t.seen&&far<-16&&t.old>50&&Math.random()<dt*.05)t.gone=true;
          if(far<0&&t.kind!=='crab')t.a+=Math.sin(s.t*1.6+t.p)*.05*dt*4;
          if(t.kind!=='crab'||!t.seen)continue;
          // The hermit crab hides from water and from hands, otherwise it takes small walks.
          if(far<8)t.shy=Math.max(t.shy,1.2);
          t.shy=Math.max(0,t.shy-dt);t.out=clamp((t.out||0)+(t.shy?-4:1.1)*dt);
          if(t.shy||t.out<1)continue;
          if(t.walk>0){
            t.walk-=dt;t.x+=t.to*8.5*dt;t.y-=(far<70?2.4:t.high?0:.2)*dt;
            if(t.x<14&&t.to<0||t.x>s.w-14&&t.to>0)t.to*=-1;
          }else if((t.rest-=dt)<0){t.walk=rnd(2,6);t.rest=rnd(3,9);if(Math.random()<.3)t.to*=-1}
        }
        things=things.filter(t=>t.see>=0);
        // What the hand drew closes again within seconds, a wave takes it at once.
        for(const q of trail)if(q.y>top(q.x)-1)q.a=0;else q.a-=dt/8;
        while(trail.length&&trail[0].a<=0)trail.shift();
        // One gull for the whole beach.
        if(gull){gull.x+=Math.cos(gull.a)*gull.v*dt;gull.y+=Math.sin(gull.a)*gull.v*dt;gull.a+=Math.sin(s.t*.3)*.02*dt;gull.far+=gull.v*dt;if(gull.far>s.w+s.h*.4+160)gull=null}
        else if((wait-=dt)<0){const to=Math.random()<.5;gull={x:to?-50:s.w+50,y:rnd(.15,.62)*s.h,a:to?rnd(-.3,.16):Math.PI+rnd(-.16,.3),far:0,v:s.w>700?38:30,k:s.w>700?1.1:.9};wait=rnd(50,110)}
      },
      draw(g,v){
        const c=v.c,show=ease(v.life/4),fade=show,deep=y=>clamp(.34+.66*(y/(s.h-base*.6))**1.6);
        // Sand everywhere, more of it towards the water.
        v.own.sand||=sheet(v.w,v.h,Math.min(2,s.scale),q=>{
          q.translate(-v.x,-v.y);
          const end=s.h-base*.6,p=q.createLinearGradient(0,0,0,end);
          for(const u of [0,.25,.5,.75,1])p.addColorStop(u,c.sand.replace(')',` / ${deep(u*end).toFixed(2)})`));
          q.fillStyle=p;q.fillRect(v.x,v.y,v.w,v.h);
          q.lineCap='round';q.lineWidth=1.5;
          for(const r of ribs){
            if(!within(v,r.x,r.y,90))continue;
            q.save();q.translate(r.x,r.y);q.rotate(r.a);
            for(const [dy,paint,a] of [[1.4,c.foam,v.dim?.05:.34],[0,c.wet,v.dim?.4:.3]])for(let i=0;i<r.n;i++){
              const l=r.l*(1-.16*Math.abs(i-(r.n-1)/2)),x0=-l/2+Math.sin(r.p+i*2)*9;
              q.globalAlpha=a*deep(r.y);q.strokeStyle=paint;q.beginPath();for(let x=0;x<=l;x+=5)q.lineTo(x0+x,i*7+dy+2*Math.sin(x/11+r.p+i*.7));q.stroke();
            }
            q.restore();
          }
          for(let i=0,n=v.w*v.h/420;i<n;i++){const y=v.y+rnd(v.h);q.globalAlpha=.5*deep(y)*(y/s.h);q.fillStyle=i%4?c.grain:c.foam;q.beginPath();q.arc(v.x+rnd(v.w),y,rnd(.4,.95),0,TAU);q.fill()}
        });
        g.globalAlpha=show;g.drawImage(v.own.sand,v.x,v.y,v.w,v.h);
        // Only the points of a line that lie in this pane.
        const i0=Math.max(0,Math.floor(v.x/step)),i1=Math.ceil((v.x+v.w)/step)+3,part=pts=>pts.slice(i0,i1),left=v.x-step,right=v.x+v.w+step*2;
        const low=()=>{g.lineTo(right,s.h+4);g.lineTo(left,s.h+4);g.closePath()};
        const sea=v.y+v.h>s.h-base-run-60;
        if(sea)for(const w of wet){
          const pts=part(w.pts);
          g.globalAlpha=fade*ease(w.a*1.4)*.8;g.fillStyle=c.wet;g.beginPath();line(g,pts);low();g.fill();
          g.globalAlpha=fade*ease(w.a)*(v.dim?.3:.75);g.strokeStyle=c.foam;g.lineWidth=1.8;g.lineCap='round';g.setLineDash(w.dash);g.lineDashOffset=pts[0]?.[0]||0;g.beginPath();line(g,pts);g.stroke();g.setLineDash([]);g.lineDashOffset=0;
        }
        // What was drawn in the sand: a furrow with a little rim, shallow where there is less sand.
        g.lineCap=g.lineJoin='round';
        for(const [dy,w,paint,a] of [[1.4,5,c.foam,v.dim?.1:.5],[0,4.2,c.wet,.85]]){
          g.strokeStyle=paint;
          for(let i=1;i<trail.length;i++){
            const p=trail[i-1],q=trail[i];
            if(!q.go||p.a<=0||q.a<=0||!within(v,q.x,q.y,60))continue;
            g.globalAlpha=fade*a*ease(q.a*1.15)*deep(q.y);g.lineWidth=w*(.45+.55*q.a);g.beginPath();g.moveTo(p.x,p.y+dy);g.lineTo(q.x,q.y+dy);g.stroke();
          }
        }
        for(const t of things){
          if(t.see<=0||!within(v,t.x,t.y,24))continue;
          g.save();g.translate(t.x,t.y);g.scale(t.k,t.k);g.globalAlpha=fade*ease(t.see)*(v.dim?.8:1);
          g.fillStyle=v.dim?'rgba(0,0,0,.3)':'rgba(110,76,36,.2)';g.beginPath();g.ellipse(2.5,t.kind==='crab'?7:4,t.kind==='bottle'?17:10,t.kind==='bottle'?6:5,t.a,0,TAU);g.fill();
          if(t.kind==='crab')crab(g,s,t);else{g.rotate(t.a);finds[t.kind](g,c.things[t.kind][t.c])}
          g.restore();
        }
        if(sea){
          // The waves, the later ones above.
          for(const w of waves){
            const pts=part(w.pts),k=go(w),back=w.t>w.up+w.stay?clamp((w.t-w.up-w.stay)/w.down):0,far=clamp(1+w.t/w.come);
            if(w.t>=0){
              const tip=shore(s.w/2)-w.reach*Math.max(0,k),p=g.createLinearGradient(0,tip-12,0,s.h-base*.7);
              p.addColorStop(0,c.sea[0].replace(')',' / .34)'));p.addColorStop(.5,c.sea[0].replace(')',' / .7)'));p.addColorStop(1,c.sea[1].replace(')',' / .9)'));
              g.globalAlpha=fade*(1-back*.35);g.fillStyle=p;g.beginPath();line(g,pts);low();g.fill();
            }
            g.strokeStyle=c.foam;g.lineJoin='round';g.lineCap='round';
            g.globalAlpha=fade*(w.t<0?far*.75:(1-back*.72)*.96)*(v.dim?.6:1);g.lineWidth=w.t<0?1+2.4*far:lerp(5.2,2,back);g.beginPath();line(g,pts);g.stroke();
            if(w.t>0){
              for(const [i,by,width,a] of [[0,9+7*k,2.4,.8],[1,20+16*k,1.700,.6],[2,34+26*k,1.3,.42]]){
                g.globalAlpha=fade*a*(1-back*.6)*(v.dim?.6:1)*clamp(k*3);g.lineWidth=width;g.setLineDash(w.dash[i]);g.lineDashOffset=w.q*9+(pts[0]?.[0]||0);
                g.beginPath();line(g,pts.map(([x,y],j)=>[x,y+by+3*Math.sin((j+i0)*.9+w.q+i*2)]));g.stroke();
              }
              g.setLineDash([]);g.lineDashOffset=0;
            }
          }
          // Deep water never leaves.
          for(let i=1;i<3;i++){
            g.globalAlpha=fade*.94;g.fillStyle=c.sea[i];g.beginPath();
            for(let k=i0-1;k<=i1;k++){const x=k*step;g.lineTo(x,shore(x)+base*(i*.42-.12)+4.5*Math.sin(tide*.45+i*2+x/75)+2*Math.sin(x/29-tide*.3+i))}
            low();g.fill();
          }
        }
        if(gull&&within(v,gull.x,gull.y,90)){
          const open=.86+.14*Math.sin(s.t*2.1)*clamp(Math.sin(s.t*.35)*3),k=gull.k;
          const bird=()=>{g.beginPath();g.moveTo(11,0);g.quadraticCurveTo(7,-2.6,3,-2.4);g.quadraticCurveTo(1,-13*open,-6,-23*open);g.quadraticCurveTo(-4,-11*open,-4,-2.2);g.lineTo(-11,-3);g.lineTo(-9.500,0);g.lineTo(-11,3);g.lineTo(-4,2.2);g.quadraticCurveTo(-4,11*open,-6,23*open);g.quadraticCurveTo(1,13*open,3,2.4);g.quadraticCurveTo(7,2.6,11,0);g.closePath()};
          g.save();g.translate(gull.x+26*k,gull.y+44*k);g.rotate(gull.a);g.scale(k,k);g.globalAlpha=fade*(v.dim?.24:.13);g.fillStyle='#22303c';bird();g.fill();g.restore();
          g.save();g.translate(gull.x,gull.y);g.rotate(gull.a);g.scale(k,k);g.globalAlpha=fade*.95;g.fillStyle=v.dim?'#c9d3da':'#fdfefe';bird();g.fill();g.strokeStyle=v.dim?'#8496a2':'#a5b5c0';g.lineWidth=.8;g.stroke();
          g.strokeStyle='#5d6d79';g.lineWidth=1.6;g.lineCap='round';for(const d of [-1,1]){g.beginPath();g.moveTo(-5.700,d*22*open);g.lineTo(-3.800,d*17.500*open);g.stroke()}
          g.fillStyle='#e6a549';g.beginPath();g.arc(11,0,1.1,0,TAU);g.fill();g.restore();
        }
      },
      test:{state:()=>({waves,wet,things,trail,gull,ribs,base,run}),gull(){wait=0;gull=null}}};
  }
  function crab(g,s,t){
    const out=ease(t.out||0),step=t.walk>0?s.t*9:0;
    g.scale(t.to,1);g.lineCap='round';
    if(out>.02){
      g.save();g.scale(.4+.6*out,.4+.6*out);g.strokeStyle='#d9683f';g.lineWidth=1.7;
      for(let i=0;i<3;i++){const x=-3+i*3.4,l=Math.sin(step+i*2.1)*1.2;g.beginPath();g.moveTo(x,3.5);g.quadraticCurveTo(x+2.6,4.6,x+3+l,8);g.stroke()}
      g.fillStyle='#e67a4e';g.beginPath();g.ellipse(6.5,3.2,4,3.1,.1,0,TAU);g.fill();
      g.beginPath();g.ellipse(11.2,4.8+Math.sin(step)*.4,3,2.1,.5,0,TAU);g.fill();
      g.strokeStyle='#e67a4e';g.lineWidth=1.1;for(const x of [7.4,9.4]){g.beginPath();g.moveTo(x-.6,1.4);g.lineTo(x+.6,-2.4);g.stroke();}
      g.fillStyle='#3a2a26';for(const x of [8,10]){g.beginPath();g.arc(x,-2.8,1.15,0,TAU);g.fill()}
      g.restore();
    }
    g.fillStyle='#efdcb9';g.beginPath();g.moveTo(6,5);g.quadraticCurveTo(8,-5,-1,-8);g.quadraticCurveTo(-11,-8.5,-10.500,1);g.quadraticCurveTo(-9.500,5.6,-3,5.8);g.closePath();g.fill();
    g.strokeStyle='#c49a68';g.lineWidth=1.3;g.beginPath();g.arc(-3,-1.2,4.600,-.4,3.6);g.stroke();g.beginPath();g.arc(-3.800,-1.300,1.900,0,4.4);g.stroke();
  }
  beach.under=beach.whole=true;

  // ---------- 金鱼池: still water. Rings now and then, duckweed that drifts in, lotus
  // leaves that open, a goldfish or two. The fish keep away from a quick hand; when it
  // rests, they come to look. Sometimes a leaf comes down from a tree. It drifts to the
  // bank, and there, all around the page, they gather over time.
  const fallen=[
    g=>{g.beginPath();g.moveTo(-1.05,0);g.quadraticCurveTo(-.35,-.72,1.1,0);g.quadraticCurveTo(-.35,.72,-1.05,0);g.closePath()},
    g=>{g.beginPath();g.moveTo(-.8,0);g.quadraticCurveTo(-.1,-.25,.35,-.86);g.quadraticCurveTo(.95,-.55,1,-.1);g.quadraticCurveTo(.72,-.03,.62,0);g.quadraticCurveTo(.72,.03,1,.1);g.quadraticCurveTo(.95,.55,.35,.86);g.quadraticCurveTo(-.1,.25,-.8,0);g.closePath()},
    g=>{g.beginPath();g.moveTo(-1.25,0);g.quadraticCurveTo(0,-.42,1.3,.04);g.quadraticCurveTo(0,.38,-1.25,0);g.closePath()}
  ];
  function pond(s){
    let rings=[],leaves=[],weed=[],fish=[],bloom=null,wait=1.5,hand=null,quiet=0,last=null,most=2,litter=[],next=rnd(5,9);
    const large=()=>s.w>700,bank=(x,y)=>{const d=[x,s.w-x,y,s.h-y],i=d.indexOf(Math.min(...d));return [d[i],i===0?-1:i===1?1:0,i===2?-1:i===3?1:0]};
    const fall=()=>litter.push({x:rnd(.06,.94)*s.w,y:rnd(.08,.92)*s.h,r:rnd(6.6,10),kind:pick([0,0,1,2]),c:Math.floor(rnd(5)),a:rnd(TAU),va:rnd(-.25,.25),p:rnd(TAU),t:0,long:rnd(2.8,3.8),ux:0,uy:0,rim:0,slow:0,rest:false,out:0});
    const ring=(x,y,r=rnd(34,62),a=1)=>{rings.push({x,y,r,a,t:0,long:rnd(4,5.5)});if(rings.length>34)rings.shift()};
    // A fish is a head and a spine that follows it.
    const N=13,wide=[.66,.88,.99,1,.98,.9,.78,.64,.5,.37,.27,.2,.16];
    function koi(i){
      const side=pick([0,1,2,3]),x=side===0?-60:side===1?s.w+60:rnd(s.w),y=side===2?-60:side===3?s.h+60:rnd(s.h*.2,s.h*.9),long=rnd(3.500,4.500);
      return {x,y,a:Math.atan2(s.h*.55-y,s.w/2-x),v:0,go:rnd(15,22),k:long,to:null,p:rnd(TAU),rush:0,coat:(i+Math.floor(s.seed*3))%3,spine:Array.from({length:N},()=>[x,y]),pts:[],turn:0,rest:0};
    }
    function aim(f){
      for(let k=0;k<6;k++){f.to=[rnd(.08,.92)*s.w,rnd(.1,.95)*s.h];if(Math.hypot(f.to[0]-f.x,f.to[1]-f.y)>130)break}
      f.late=s.t+rnd(10,22)*(s.w>700?1.6:1);
    }
    s.seed=Math.random();
    return {
      paint(v){
        // The water is the page, a shade deeper towards the lower edge.
        const own=window.deskCut.palette(v);
        v.c={water:own.deep(.085).match(/[\d.]+/g).slice(0,3),line:v.dim?'225,240,245':v.light>.8?'70,140,150':'255,255,255',
          leaf:v.dim?v.tone([46,104,72],.94):v.tone([134,190,128],.95),vein:v.dim?v.tone([84,142,104],.95,4.2):v.tone([176,216,160],.95),rim:v.dim?v.tone([68,126,90],.95,4.2):v.tone([112,170,112],.95,4.2),
          weed:v.dim?[v.tone([104,146,72],.95,3.6),v.tone([84,128,66],.95,4)]:[v.tone([168,206,104],.95),v.tone([146,192,96],.95)],
          fall:[[214,170,92],[224,142,84],[192,108,78],[176,170,100],[170,134,98]].map(q=>[v.tone(v.dim?q.map(n=>n*.62):q,.94,4.3),v.tone(v.dim?q.map(n=>n*.45):q.map(n=>n*.76),.94,3.4)]),
          fish:[['#ec6a41','#f7a27a','#fff1e2'],['#fff4e8','#f4c9a8','#e9603c'],['#f0a03c','#f7c581','#fff3dc']].map(q=>q.map((x,i)=>v.tone(x.match(/\w\w/g).map(n=>parseInt(n,16)),1,v.dim?i===2?1.9:3.4:4.5)))};
      },
      size(){
        most=s.w>1000?5:s.w>700?4:s.w>560?3:2;
        // Two or three leaves, half of them outside. The middle belongs to the water.
        const spots=(s.w>700?[[.012,.985,1],[.985,.86,.8],[.955,.02,.5]]:[[.02,.985,1],[.985,.06,.56]]),big=clamp(Math.min(s.w,s.h)*.135,34,74);
        leaves=spots.map(([u,v,k],i)=>{const old=leaves[i];return {x:u*s.w+(old?old.dx:rnd(-12,12)),y:v*s.h+(old?old.dy:rnd(-12,12)),dx:old?.dx||0,dy:old?.dy||0,r:big*k*(old?.k||rnd(.88,1.12)),k:old?.k||1,a:old?.a??rnd(TAU),p:old?.p??rnd(TAU),at:[4,50,110][i],ux:0,uy:0}});
        for(const w of weed){w.x=clamp(w.x,0,s.w);w.y=clamp(w.y,0,s.h)}
        for(const q of litter){q.x=clamp(q.x,4,s.w-4);q.y=clamp(q.y,4,s.h-4);q.rest=false;q.slow=q.rim=0}
      },
      begin(part){for(let i=0;i<240*part*4;i++)this.step(.25)},
      stir(x,y,vx,vy){
        const speed=Math.hypot(vx,vy);
        hand={x,y};quiet=0;
        if(speed>25&&(!last||Math.hypot(x-last[0],y-last[1])>30)){last=[x,y];ring(x,y,clamp(18+speed*.05,20,52),.8)}
        for(const w of weed){const k=near(x,y,w,46);if(k){w.ux=clamp(w.ux+vx*.05*k+(w.x-x)*.5*k,-60,60);w.uy=clamp(w.uy+vy*.05*k+(w.y-y)*.5*k,-60,60)}}
        for(const l of leaves){const k=near(x,y,l,l.r+14);if(k){l.ux+=vx*.004*k;l.uy+=vy*.004*k}}
        for(const q of litter){const k=q.t>=q.long?near(x,y,q,40):0;if(k&&speed>20){q.ux=clamp(q.ux+vx*.045*k+(q.x-x)*.4*k,-52,52);q.uy=clamp(q.uy+vy*.045*k+(q.y-y)*.4*k,-52,52);q.va+=rnd(-.5,.5)*k;q.rest=false;q.slow=q.rim=0}}
        if(speed>70)for(const f of fish)if(near(x,y,f,96)&&!f.rush){f.rush=1;const a=Math.atan2(f.y-y,f.x-x)+rnd(-.5,.5);f.to=[f.x+Math.cos(a)*220,f.y+Math.sin(a)*220];f.late=s.t+4}
      },
      step(dt){
        quiet+=dt;
        if((wait-=dt)<0){wait=s.w>700?rnd(2,5):rnd(3.5,9);ring(rnd(.06,.94)*s.w,rnd(.08,.94)*s.h)}
        for(const r of rings)r.t+=dt;
        rings=rings.filter(r=>r.t<r.long);
        // Duckweed comes in over the edge, piece by piece, for about six minutes.
        const full=Math.round(count(s,52000,5,s.w>700?20:10)*clamp(s.grown/330));
        if(weed.length<full&&Math.random()<dt*.3){
          const l=pick(leaves),a=rnd(TAU),d=l.r+rnd(6,54)**.94;
          let x=l.x+Math.cos(a)*d,y=l.y+Math.sin(a)*d*.9;
          if(x>4&&x<s.w-4&&y>4&&y<s.h-4)weed.push({x,y,r:rnd(3.2,5.4),a:rnd(TAU),p:rnd(TAU),c:Math.random()<.5?0:1,n:Math.random()<.25?2:3,see:0,ux:rnd(-3,3),uy:rnd(-3,3)});
        }
        for(const w of weed){
          w.see=Math.min(1,w.see+dt*.35);w.ux*=Math.exp(-1.1*dt);w.uy*=Math.exp(-1.1*dt);
          w.x=clamp(w.x+(w.ux+Math.sin(s.t*.11+w.p)*.7)*dt,3,s.w-3);w.y=clamp(w.y+(w.uy+Math.cos(s.t*.09+w.p)*.6)*dt,3,s.h-3);
          for(const l of leaves){const d=Math.hypot(w.x-l.x,w.y-l.y),r=l.r*l.open+w.r;if(d<r&&d>1){w.x=l.x+(w.x-l.x)/d*r;w.y=l.y+(w.y-l.y)/d*r}}
        }
        for(const l of leaves){
          l.open=ease((s.grown-l.at)/70);l.ux*=Math.exp(-1.4*dt);l.uy*=Math.exp(-1.4*dt);
          l.dx=clamp((l.dx||0)+l.ux*dt*9-(l.dx||0)*.25*dt,-16,16);l.dy=clamp((l.dy||0)+l.uy*dt*9-(l.dy||0)*.25*dt,-16,16);
        }
        // Leaves: down through the air, then very slowly to the nearest bank and along it,
        // until the ones that are there already stop them.
        if((next-=dt)<0){next=large()?rnd(13,26):rnd(22,40);fall()}
        const many=Math.round(clamp((s.w+s.h)*2/110,6,38));
        if(litter.length>many){const old=litter.find(q=>q.rest&&!q.out);if(old)old.out=.01}
        for(const q of litter){
          if(q.out)q.out+=dt/6;
          if(q.t<q.long){q.t+=dt;if(q.t>=q.long)ring(q.x,q.y,rnd(14,24),.6);continue}
          if(q.rest)continue;
          const [d,nx,ny]=bank(q.x,q.y),calm=Math.exp(-1.2*dt),gust=Math.sin(s.t*.09+q.p+q.x/170)*1.8,close=d<q.r*1.5;
          if(close)q.rim+=dt;
          const go=close?0:3.4+1.5*Math.sin(q.p*3),side=(close?3.2*Math.exp(-q.rim/9):2.2)+gust*.5;
          q.ux*=calm;q.uy*=calm;q.a+=q.va*dt;q.va*=Math.exp(-.25*dt);
          const x=q.x,y=q.y;
          q.x+=(q.ux+nx*go-ny*side+(close?0:gust*.6*ny))*dt;q.y+=(q.uy+ny*go+nx*side+(close?0:gust*.6*nx))*dt;
          q.x=clamp(q.x,q.r*.62,s.w-q.r*.62);q.y=clamp(q.y,q.r*.62,s.h-q.r*.62);
          for(const o of litter)if(o!==q&&o.t>=o.long){const m=Math.hypot(q.x-o.x,q.y-o.y),r=(q.r+o.r)*.7;if(m<r){const k=m>.1?1/m:1,ax=m>.1?q.x-o.x:rnd(-1,1),ay=m>.1?q.y-o.y:rnd(-1,1),f=o.rest?.5:.25;q.x+=ax*k*(r-m)*f;q.y+=ay*k*(r-m)*f}}
          for(const l of leaves){const m=Math.hypot(q.x-l.x,q.y-l.y),r=l.r*(l.open||0)+q.r*.5;if(m<r&&m>1){q.x=l.x+(q.x-l.x)/m*r;q.y=l.y+(q.y-l.y)/m*r}}
          q.x=clamp(q.x,q.r*.62,s.w-q.r*.62);q.y=clamp(q.y,q.r*.62,s.h-q.r*.62);
          // It lies still if it has hardly moved for a while, and only near a bank.
          q.slow=Math.hypot(q.x-x,q.y-y)<1.1*dt?q.slow+dt:Math.max(0,q.slow-dt*2);
          if(q.slow>4&&d<90||q.rim>40)q.rest=true;
        }
        litter=litter.filter(q=>q.out<1);
        if(!bloom&&s.grown>210)bloom={l:leaves[1]||leaves[0],t:0};
        if(bloom)bloom.t+=dt;
        const want=s.grown<5?0:s.grown<100?1:s.grown<240?2:most;
        while(fish.length<Math.min(most,want))fish.push(koi(fish.length));
        for(const [i,f] of fish.entries()){
          if(!f.to||s.t>f.late||Math.hypot(f.to[0]-f.x,f.to[1]-f.y)<26){if(!f.rest&&Math.random()<.35&&!f.rush)f.rest=rnd(2,5);aim(f)}
          // A hand that keeps still makes them curious.
          const curious=i===0&&hand&&quiet>2.5&&quiet<16&&!f.rush;
          const [tx,ty]=curious?[hand.x+Math.cos(s.t*.35)*34,hand.y+Math.sin(s.t*.35)*28]:f.to;
          f.rest=Math.max(0,f.rest-dt);f.rush=Math.max(0,f.rush-dt*.55);
          const speed=f.rest&&!curious?5:f.go+f.rush*62;
          f.v+=(speed-f.v)*clamp(dt*1.6);
          let d=Math.atan2(ty-f.y,tx-f.x)-f.a;d=Math.atan2(Math.sin(d),Math.cos(d));
          f.turn+=(clamp(d,-1,1)*(.62+f.rush*1.5)-f.turn)*clamp(dt*2.2);
          f.a+=f.turn*dt;f.p+=dt*(1.5+f.v*.085);
          f.x+=Math.cos(f.a)*f.v*dt;f.y+=Math.sin(f.a)*f.v*dt;
          let [px,py]=[f.x,f.y];
          f.spine[0]=[px,py];
          for(let k=1;k<N;k++){const q=f.spine[k];let dx=q[0]-px,dy=q[1]-py;const m=Math.hypot(dx,dy)||1;q[0]=px+dx/m*f.k;q[1]=py+dy/m*f.k;[px,py]=q}
          const L=f.k*(N-1);
          f.pts=f.spine.map(([x,y],i)=>{
            const a=i?Math.atan2(f.spine[i-1][1]-y,f.spine[i-1][0]-x):f.a,sway=Math.sin(f.p*1.0-i*.5)*(i/N)**1.6*L*.085;
            return {x:x-Math.sin(a)*sway,y:y+Math.cos(a)*sway,a};
          });
          if(f.v>12&&Math.random()<dt*.07)ring(f.x,f.y,rnd(18,30),.6);
        }
      },
      draw(g,v){
        const c=v.c,show=ease(v.life/5),w=g.createLinearGradient(0,0,0,s.h),paint=c.water.join(',');
        w.addColorStop(0,`rgba(${paint},.2)`);w.addColorStop(.5,`rgba(${paint},.42)`);w.addColorStop(1,`rgba(${paint},.8)`);
        g.globalAlpha=show;g.fillStyle=w;g.fillRect(v.x,v.y,v.w,v.h);
        const shade=v.dim?'#05161c':'#2d5a60';
        // fish and their shadows on the bottom
        const near2=fish.filter(f=>f.pts.length&&within(v,f.x,f.y,110));
        for(const f of near2)fishy(g,v,f,show,shade,true);
        for(const f of near2)fishy(g,v,f,show*(v.dim?.86:.94),shade,false);
        g.lineWidth=1.3;
        for(const r of rings)if(within(v,r.x,r.y,r.r+4))for(const [k,a] of [[1,1],[.6,.75],[.26,.5]]){
          const u=r.t/r.long,size=r.r*k*(1-(1-u)**1.8);
          g.strokeStyle=`rgba(${c.line},${r.a*a*(1-u)**1.4*(v.dim?.42:v.light>.8?.6:.85)})`;g.beginPath();g.ellipse(r.x,r.y,size,size*.92,0,0,TAU);g.stroke();
        }
        for(const l of leaves)if(l.open>.01&&within(v,l.x,l.y,l.r+34)){
          const x=l.x+(l.dx||0),y=l.y+(l.dy||0),r=l.r*l.open,a=l.a+Math.sin(s.t*.13+l.p)*.05;
          const disc=()=>{g.beginPath();g.moveTo(0,0);for(let i=0;i<=44;i++){const b=.13+(TAU-.26)*i/44,q=r*(1+.018*Math.sin(b*7+l.p)+.012*Math.sin(b*3));g.lineTo(Math.cos(b)*q,Math.sin(b)*q)}g.closePath()};
          g.save();g.translate(x+7,y+10);g.rotate(a);g.globalAlpha=show*(v.dim?.34:.13);g.fillStyle=shade;disc();g.fill();g.restore();
          g.save();g.translate(x,y);g.rotate(a);g.globalAlpha=show*.97;g.fillStyle=c.leaf;disc();g.fill();g.strokeStyle=c.rim;g.lineWidth=1.4;g.stroke();
          g.strokeStyle=c.vein;g.lineCap='round';g.lineWidth=1.3;g.beginPath();
          for(let i=0;i<11;i++){const b=.36+(TAU-.72)*i/10;g.moveTo(Math.cos(b)*r*.07,Math.sin(b)*r*.07);g.lineTo(Math.cos(b)*r*.8,Math.sin(b)*r*.8)}
          g.stroke();g.fillStyle=c.vein;g.beginPath();g.arc(0,0,r*.06+.8,0,TAU);g.fill();g.restore();
        }
        for(const w of weed){
          if(!within(v,w.x,w.y,14))continue;
          g.save();g.translate(w.x,w.y);g.rotate(w.a+Math.sin(s.t*.2+w.p)*.12);g.scale(ease(w.see),ease(w.see));g.globalAlpha=show*.95;g.fillStyle=c.weed[w.c];
          for(let i=0;i<w.n;i++){g.save();g.rotate(i*TAU/3);g.beginPath();g.ellipse(w.r*.86,0,w.r,w.r*.76,0,0,TAU);g.fill();g.restore()}
          g.restore();
        }
        for(const q of litter){
          if(!within(v,q.x,q.y,70))continue;
          const high=q.t<q.long?1-ease(q.t/q.long):0,x=q.x+Math.sin(q.t*2.1+q.p)*17*high,y=q.y-58*high,k=q.r*(1+.55*high),a=q.a+Math.sin(q.t*1.7+q.p)*high*1.1+(high?0:Math.sin(s.t*.42+q.p)*.05),lift=1.6+16*high;
          const see=show*(1-ease(q.out))*clamp(q.t*2);
          g.save();g.translate(x+lift,y+lift*1.35+58*high*.35);g.rotate(a);g.scale(k,k*(1-.35*high*Math.abs(Math.sin(q.t*2.6))));g.globalAlpha=see*(v.dim?.3:.14)*(1-.4*high);g.fillStyle=shade;fallen[q.kind](g);g.fill();g.restore();
          g.save();g.translate(x,y);g.rotate(a);g.scale(k,k*(1-.35*high*Math.abs(Math.sin(q.t*2.6))));g.globalAlpha=see*.96;g.fillStyle=c.fall[q.c][0];fallen[q.kind](g);g.fill();
          g.strokeStyle=c.fall[q.c][1];g.lineCap='round';g.lineWidth=.13;g.beginPath();g.moveTo(-1.45,.03);g.lineTo(q.kind===1?.35:.72,0);if(q.kind===1){g.moveTo(-.5,0);g.lineTo(.42,-.5);g.moveTo(-.5,0);g.lineTo(.42,.5)}g.stroke();g.restore();
        }
        if(bloom&&within(v,bloom.l.x,bloom.l.y,bloom.l.r*1.3+40)){
          const k=ease(bloom.t/60),l=bloom.l,x=l.x+(l.dx||0)-l.r*.78,y=l.y+(l.dy||0)-l.r*.66;
          g.save();g.translate(x,y);g.rotate(.3+Math.sin(s.t*.12)*.04);g.globalAlpha=show*(v.dim?.86:.96);
          for(const [n,r,w,paint,o] of [[8,19,6.6,'#f2a9bd',0],[8,14.5,5.8,'#f8c6d2',.39],[6,9,4.4,'#fde4ea',0]])for(let i=0;i<n;i++){
            g.save();g.rotate(o+i/n*TAU);g.beginPath();const q=r*(.45+.55*k)*k;g.moveTo(1,0);g.quadraticCurveTo(q*.5,-w*k,q,0);g.quadraticCurveTo(q*.5,w*k,1,0);g.fillStyle=paint;g.fill();g.restore();
          }
          g.fillStyle='#f3cf6b';g.beginPath();g.arc(0,0,3.4*k,0,TAU);g.fill();g.restore();
        }
      },
      test:{state:()=>({fish,leaves,weed,litter,rings})}};
    function fishy(g,v,f,show,shade,under){
      const [skin,fin,spot]=v.c.fish[f.coat],n=N,L=f.k*(n-1),half=L*.158,pts=f.pts;
      const side=(i,k)=>{const p=pts[i],w=wide[i]*half*k;return [p.x-Math.sin(p.a)*w,p.y+Math.cos(p.a)*w]};
      const body=()=>{
        const ahead=(x,y)=>[pts[0].x+Math.cos(pts[0].a)*half*x-Math.sin(pts[0].a)*half*y,pts[0].y+Math.sin(pts[0].a)*half*x+Math.cos(pts[0].a)*half*y],all=[ahead(.82,-.3),ahead(.82,.3)];
        for(let i=0;i<n;i++)all.push(side(i,1));for(let i=n-1;i>=0;i--)all.push(side(i,-1));
        blob(g,all);
      };
      const tail=(k)=>{
        const e=pts[n-1],wave=Math.sin(f.p-n*.5-.7)*.34,back=e.a+Math.PI;
        for(const [turn,long] of [[-.5,.44],[.5,.44],[0,.36]]){
          const a=back+turn*k+wave*(1-Math.abs(turn)*.4),r=L*long,x=e.x+Math.cos(a)*r,y=e.y+Math.sin(a)*r;
          const m=(d,q)=>[e.x+Math.cos(a+d)*r*q,e.y+Math.sin(a+d)*r*q];
          g.beginPath();g.moveTo(e.x,e.y);g.quadraticCurveTo(...m(-.44,.72),x,y);g.quadraticCurveTo(...m(.44,.72),e.x,e.y);g.fill();
        }
      };
      const fins=()=>{for(const d of [-1,1]){
        const p=pts[3],a=p.a+d*(2.05+Math.sin(f.p*.8)*.16),x=p.x-Math.sin(p.a)*half*.7*d*-1,y=p.y+Math.cos(p.a)*half*.7*d*-1,r=L*.23;
        const bx=p.x+Math.sin(p.a)*half*.75*-d,by=p.y-Math.cos(p.a)*half*.75*-d;
        g.beginPath();g.ellipse(bx+Math.cos(a)*r*.5,by+Math.sin(a)*r*.5,r*.56,r*.27,a,0,TAU);g.fill();
      }};
      if(under){g.save();g.translate(9,13);g.globalAlpha=show*(v.dim?.3:.12);g.fillStyle=shade;tail(1);fins();body();g.fill();g.restore();return}
      g.save();g.fillStyle=fin;g.globalAlpha=show*.72;tail(1);fins();
      g.globalAlpha=show;g.fillStyle=skin;body();g.fill();
      g.clip();g.fillStyle=spot;
      const mark=(i,r,q=0)=>{const p=pts[i];g.beginPath();g.ellipse(p.x-Math.sin(p.a)*q,p.y+Math.cos(p.a)*q,r,r*.8,p.a,0,TAU);g.fill()};
      if(f.coat===0){mark(8,half*.62,half*.3);mark(5,half*.42,-half*.5)}
      if(f.coat===1){mark(0,half*1.05);mark(6,half*.7,half*.35);mark(9,half*.5,-half*.2)}
      g.restore();
      g.save();g.globalAlpha=show;g.fillStyle='#33261f';for(const d of [-1,1]){const p=pts[0];g.beginPath();g.arc(p.x+Math.cos(p.a)*half*.16-Math.sin(p.a)*half*.62*d,p.y+Math.sin(p.a)*half*.16+Math.cos(p.a)*half*.62*d,1.2,0,TAU);g.fill()}
      g.restore();
    }
  }
  pond.under=pond.whole=true;

  // ---------- 枯山水: rings around a few stones, then the lines between them, raked by
  // nobody. The pointer is a rake too; what it draws is smoothed again after a while.
  // No two groups of stones are alike.
  const settings=[
    // [x, y, size, flatness, sides] of each stone, in the size of the group; moss under it
    {name:'pair',of:[[0,0,1,.72,9],[-1.35,.42,.46,.8,8]],moss:0},
    {name:'low',of:[[0,0,1.18,.46,10]],moss:0},
    {name:'three',of:[[.05,-.1,.86,1.04,8],[-1.12,.34,.5,.7,8],[1.16,.4,.42,.62,7]],moss:0},
    {name:'isle',of:[[-.34,-.16,.62,.92,8],[.62,.1,.36,.7,7]],moss:1.45},
    {name:'one',of:[[0,0,.66,.8,8]],moss:0},
    {name:'steps',of:[[-1.5,.5,.4,.62,8],[-.5,.1,.52,.62,9],[.72,-.3,.66,.64,9]],moss:0},
    {name:'moss',of:[[.3,-.1,.4,.8,7]],moss:1.1}
  ];
  function garden(s){
    const gap=9.5,teeth=4;
    let stones=[],jobs=[],job=0,strokes=[],hand=null,moved=true,leaf=null,order=[];
    s.seed=Math.random();
    // Long, slow bends, so that the lines run differently everywhere.
    const bend=[rnd(TAU),rnd(TAU),rnd(TAU)];
    const waveY=(y,x)=>y+3*Math.sin(x/58+s.seed*9)+1.4*Math.sin(x/23+s.seed*5)+(s.w>700?13*Math.sin(x/250+y/420+bend[0])+7*Math.sin(x/118-y/260+bend[1]):0);
    const oval=(n,r,flat)=>{const turn=rnd(TAU);return Array.from({length:n},(_,j)=>{const a=j/n*TAU+turn,q=r*rnd(.86,1.1);return [Math.cos(a)*q*1.1,Math.sin(a)*q*flat*1.05]})};
    function group(x,y,size,kind){
      const set=settings.find(q=>q.name===kind),flip=pick([-1,1]),one=set.of.map(([u,v,k,flat,n])=>({x:u*size*flip,y:v*size,r:k*size,flat,shape:oval(n,k*size,flat)})).sort((a,b)=>a.y+a.r*a.flat-b.y-b.r*b.flat);
      // The rings go around all of them, and around the moss.
      const l=Math.min(...one.map(q=>q.x-q.r*1.12),-(set.moss*size||0)),r=Math.max(...one.map(q=>q.x+q.r*1.12),set.moss*size||0),up=Math.min(...one.map(q=>q.y-q.r*q.flat*1.08),-(set.moss*size*.52||0)),low=Math.max(...one.map(q=>q.y+q.r*q.flat*1.08),set.moss*size*.52||0);
      const rx=(r-l)/2+gap*.7,ry=(low-up)/2+gap*.7;
      return {x,y,size,kind,one,cx:(l+r)/2,cy:(up+low)/2,rx,ry,rings:kind==='one'||kind==='moss'?pick([3,4]):pick([4,5,6]),
        isle:set.moss?{shape:Array.from({length:16},(_,j)=>{const a=j/16*TAU,q=set.moss*size*rnd(.9,1.06);return [Math.cos(a)*q,Math.sin(a)*q*.52]}),tufts:Array.from({length:14},()=>{const a=rnd(TAU),q=Math.sqrt(Math.random())*set.moss*size*.82;return [Math.cos(a)*q,Math.sin(a)*q*.5,rnd(2.4,5.4)]})}:null,
        moss:one.flatMap(q=>Array.from({length:Math.round(3+q.r/7)},()=>[q.x+rnd(-1.05,1.05)*q.r,q.y+q.r*q.flat*rnd(.45,.98),rnd(2,4.6)*clamp(q.r/26,.6,1.1)]))};
    }
    const outer=q=>[q.rx+gap*(q.rings-1)+gap*.8,q.ry+gap*(q.rings-1)+gap*.8];
    function plan(){
      const w=s.w,h=s.h,big=clamp(Math.min(w,h)*.085,20,40);
      if(!order.length)order=settings.map(q=>q.name).sort(()=>Math.random()-.5);
      stones=[];
      if(w>700){
        // One garden behind all panes: the stones keep their distance from each other, and
        // if possible none of them is cut in two by the edge of a pane.
        const want=Math.round(clamp(w*h/125000,3,9)),rooms=s.rooms();
        for(let n=0,k=0;n<want&&k<700;k++){
          const size=big*rnd(.62,1.12),q=group(rnd(.04,.96)*w,rnd(.08,.95)*h,size,order[n%order.length]),[ox,oy]=outer(q),far=k<450?1.3:1;
          const X=q.x+q.cx,Y=q.y+q.cy;
          if(stones.some(p=>Math.abs(p.x+p.cx-X)<(outer(p)[0]+ox)*far&&Math.abs(p.y+p.cy-Y)<(outer(p)[1]+oy)*far))continue;
          if(k<600&&!rooms.some(v=>X-q.rx>v.x+6&&X+q.rx<v.x+v.w-6&&Y-q.ry>v.y+6&&Y+q.ry<v.y+v.h-6))continue;
          // Every pane gets one before any of them gets a second.
          if(k<450){const count=v=>stones.filter(p=>p.x>v.x&&p.x<v.x+v.w&&p.y>v.y&&p.y<v.y+v.h).length,mine=rooms.find(v=>X>v.x&&X<v.x+v.w&&Y>v.y&&Y<v.y+v.h);if(mine&&rooms.some(v=>v!==mine&&v.w*v.h>60000&&count(v)<count(mine)))continue}
          stones.push(q);n++;
        }
      }else{
        const spots=w<330?[[rnd(.45,.72),rnd(.62,.86),1]]:pick([[[.71,.79,1],[.2,.9,.62],[.9,.24,.5]],[[.3,.74,1],[.8,.88,.6],[.84,.34,.62]],[[.62,.62,1],[.18,.84,.7],[.86,.9,.5]],[[.76,.58,.9],[.36,.88,.8],[.14,.4,.5]]]).slice(0,h<380?1:3);
        stones=spots.map(([u,v,k],n)=>group(clamp(u*w+rnd(-14,14),big*1.4,w-big*1.4),clamp(v*h+rnd(-10,10),big,h-big),big*k,order[n%order.length]));
      }
      jobs=[];
      stones.forEach((q,i)=>{for(let k=0;k<q.rings;k+=2)jobs.push({kind:'ring',q,from:k,to:Math.min(q.rings,k+2),t:0,long:5+k*.7,at:rnd(TAU),way:i%2?-1:1})});
      const extra=w>700?22:0,rows=Math.ceil((h+20+extra*2)/gap/teeth);
      for(let r=0;r<rows;r++)jobs.push({kind:'row',y:h+4+extra-r*gap*teeth,t:0,long:clamp(w/72,4,13),way:r%2?-1:1});
      job=0;strokes=[];moved=true;leaf=null;
    }
    // One furrow: a dark side and a light side.
    function furrow(g,c,path,a=1){
      g.lineCap='butt';g.lineJoin='round';
      for(const [dy,paint,w] of [[1.3,c.high,1.5],[0,c.low,1.6]]){g.save();g.translate(0,dy);g.strokeStyle=paint;g.lineWidth=w;g.globalAlpha=a;g.beginPath();path();g.stroke();g.restore()}
    }
    function trace(g,v,j,u){
      if(j.kind==='ring'){
        const {q}=j,[ox,oy]=outer(q);
        if(!within(v,q.x+q.cx,q.y+q.cy,Math.max(ox,oy)))return;
        for(let k=j.from;k<j.to;k++)furrow(g,v.c,()=>g.ellipse(q.x+q.cx,q.y+q.cy,q.rx+gap*k,q.ry+gap*k,0,j.at,j.at+j.way*TAU*u,j.way<0));
        return;
      }
      if(j.y<v.y-30||j.y-gap*teeth>v.y+v.h+30)return;
      g.save();g.beginPath();g.rect(v.x,v.y,v.w,v.h);
      for(const q of stones){const [rx,ry]=outer(q);g.moveTo(q.x+q.cx+rx,q.y+q.cy);g.ellipse(q.x+q.cx,q.y+q.cy,rx,ry,0,0,TAU)}
      g.clip('evenodd');
      const from=j.way>0?-4:s.w+4,to=from+j.way*(s.w+8)*u,a=Math.max(Math.min(from,to),v.x-9),b=Math.min(Math.max(from,to),v.x+v.w+9);
      if(b>a)for(let k=0;k<teeth;k++){const y=j.y-k*gap;furrow(g,v.c,()=>{for(let x=a;x<b;x+=9)x===a?g.moveTo(x,waveY(y,x)):g.lineTo(x,waveY(y,x));g.lineTo(b,waveY(y,b))})}
      g.restore();
    }
    // What is raked for good is kept as a picture, for every pane its own part.
    function raked(v){
      if(!v.own.raked){v.own.raked=sheet(v.w,v.h,s.scale,g=>{g.translate(-v.x,-v.y);for(let i=0;i<job;i++)trace(g,v,jobs[i],1)});v.own.upto=job}
      for(const g=v.own.raked.getContext('2d');v.own.upto<job;v.own.upto++)trace(g,v,jobs[v.own.upto],1);
      return v.own.raked;
    }
    return {
      paint(v){
        v.c={low:v.dim?'rgba(0,0,0,.27)':'rgba(70,52,30,.14)',high:v.dim?'rgba(255,255,255,.085)':`rgba(255,255,255,${v.light>.85?.7:.4})`,tint:v.dim?[70,66,60]:[226,216,198],
          stone:v.dim?v.tone([86,92,98],.95):v.tone([142,148,152],.96,4.4),light:v.dim?v.tone([110,116,122],.95,4.3):v.tone([178,183,186],.96),dark:v.dim?v.tone([60,65,70],.95):v.tone([112,119,124],.96,3.4),
          moss:v.dim?v.tone([74,104,58],.95):v.tone([132,164,92],.95,4.2),turf:v.dim?v.tone([62,88,52],.95):v.tone([158,184,116],.94,4.4)};
        moved=true;
      },
      size(){plan()},
      begin(part){job=Math.round(jobs.length*clamp(part*1.1));moved=true;if(part>.9)leaf={t:99,x:s.w*.36,y:s.h*.66,a:.6}},
      stir(x,y,vx,vy){
        if(Math.hypot(vx,vy)<12)return;
        const now=s.t;
        if(!hand||now-hand.at>.35||Math.hypot(x-hand.x,y-hand.y)>60){strokes.push({pts:[[x,y]],born:now});if(strokes.length>12)strokes.shift()}
        else{
          const line=strokes.at(-1);
          if(!line||line.pts.length>90||now-line.born>5)strokes.push({pts:[[hand.x,hand.y],[x,y]],born:now});
          else if(Math.hypot(x-line.pts.at(-1)[0],y-line.pts.at(-1)[1])>6)line.pts.push([x,y]);
        }
        hand={x,y,at:now};moved=true;
      },
      step(dt){
        const was=moved;moved=false;
        if(job<jobs.length&&s.life>2.5){
          const j=jobs[job];j.t+=dt;moved=true;
          if(j.t>=j.long)job++;
        }
        // Drawn furrows close again within half a minute.
        strokes=strokes.filter(l=>s.t-l.born<26);
        if(strokes.some(l=>s.t-l.born>8))moved=true;
        // At the end one red leaf comes down.
        if(!leaf&&(job>=jobs.length||s.grown>200)&&s.w>200)leaf={t:0,x:s.w*rnd(.2,.8),y:s.h*rnd(.4,.8),a:rnd(-.6,.6)};
        if(leaf&&leaf.t<16){leaf.t+=dt;moved=true}
        return moved||was;
      },
      draw(g,v){
        const c=v.c,show=ease(v.life/5);
        const p=g.createLinearGradient(0,0,0,s.h),tint=c.tint.join(',');p.addColorStop(0,`rgba(${tint},${v.dim?.12:.16})`);p.addColorStop(1,`rgba(${tint},${v.dim?.26:.42})`);
        g.globalAlpha=show;g.fillStyle=p;g.fillRect(v.x,v.y,v.w,v.h);
        g.drawImage(raked(v),v.x,v.y,v.w,v.h);
        if(job<jobs.length&&jobs[job].t>0){g.save();g.globalAlpha=show;trace(g,v,jobs[job],clamp(jobs[job].t/jobs[job].long));g.restore()}
        for(const l of strokes){
          if(l.pts.length<3||!l.pts.some(([x,y])=>within(v,x,y,30)))continue;
          const old=s.t-l.born,a=1-ease((old-8)/18),pts=smooth(l.pts);
          // Smooth the sand under the rake first.
          g.save();g.globalAlpha=show*a;g.globalCompositeOperation='destination-out';g.lineCap=g.lineJoin='round';g.lineWidth=gap*teeth*.98;g.beginPath();line(g,pts);g.stroke();
          g.globalCompositeOperation='destination-over';g.strokeStyle=p;g.stroke();g.restore();
          const side=k=>pts.map(([x,y],i)=>{const q=pts[Math.min(pts.length-1,i+1)],o=pts[Math.max(0,i-1)],m=Math.hypot(q[0]-o[0],q[1]-o[1])||1;return [x-(q[1]-o[1])/m*k,y+(q[0]-o[0])/m*k]});
          for(let k=0;k<teeth;k++){const row=side((k-(teeth-1)/2)*gap);furrow(g,c,()=>line(g,row),show*a)}
        }
        stones.forEach((q,n)=>{
          const rise=ease((s.life-.4-n*.5)/2.2);
          if(rise<=0||!within(v,q.x+q.cx,q.y+q.cy,Math.max(q.rx,q.ry)+20))return;
          g.save();g.translate(q.x,q.y);g.globalAlpha=show*rise;
          // Moss creeps up while time goes by.
          const green=ease((s.grown-20-n*12)/170);
          if(q.isle){
            const k=.35+.65*green;
            g.save();g.globalAlpha=show*rise*clamp(green*3+.15);g.scale(k,k);
            g.save();g.translate(3,4);g.fillStyle=v.dim?'rgba(0,0,0,.24)':'rgba(60,46,30,.13)';blob(g,q.isle.shape);g.fill();g.restore();
            g.fillStyle=c.turf;blob(g,q.isle.shape);g.fill();
            g.fillStyle=c.moss;for(const [x,y,r] of q.isle.tufts){g.beginPath();g.ellipse(x,y,r*1.7,r*.9,0,0,TAU);g.fill()}
            g.restore();
          }
          const one=(shape,r)=>{
            g.save();g.translate(r*.16,r*.2);g.fillStyle=v.dim?'rgba(0,0,0,.32)':'rgba(60,46,30,.18)';blob(g,shape);g.fill();g.restore();
            g.fillStyle=c.dark;blob(g,shape);g.fill();
            g.save();blob(g,shape);g.clip();
            g.fillStyle=c.stone;g.save();g.translate(-r*.06,-r*.15);blob(g,shape);g.fill();g.restore();
            g.fillStyle=c.light;g.save();g.translate(-r*.2,-r*.34);g.scale(.8,.66);blob(g,shape);g.fill();g.restore();
            g.restore();
          };
          for(const o of q.one){g.save();g.translate(o.x,o.y);one(o.shape,o.r);g.restore()}
          if(green>0){g.fillStyle=c.moss;g.globalAlpha=show*rise*green;for(const [x,y,r] of q.moss){g.beginPath();g.ellipse(x,y,r*1.5*green,r*.8*green,0,0,TAU);g.fill()}}
          g.restore();
        });
        if(leaf&&within(v,leaf.x,leaf.y,s.h)){
          const u=ease(leaf.t/14),x=leaf.x+Math.sin(leaf.t*.8)*(1-u)*26,y=lerp(-20,leaf.y,u);
          g.save();g.translate(x,y);g.rotate(leaf.a+(1-u)*2.4);g.scale(1.25,1.25);g.globalAlpha=show*clamp(leaf.t*2);
          const shape=()=>{const half=[[1,-6.4],[3.300,-7.6],[3,-4.5],[6.8,-5.8],[6,-3.600],[10,-2.4],[7,-.2],[8,1.3],[3.600,2],[4.2,4.2],[.5,3.3]];g.beginPath();g.moveTo(0,-10);for(const [a,b] of half)g.lineTo(a,b);for(const [a,b] of half.slice().reverse())g.lineTo(-a,b);g.closePath()};
          g.save();g.translate(2+6*(1-u),3+12*(1-u));g.fillStyle='rgba(60,30,10,.16)';shape();g.fill();g.restore();
          g.fillStyle=v.dim?v.tone([190,74,52],1,3.6):v.tone([216,92,62],1,4.2);shape();g.fill();g.strokeStyle=g.fillStyle;g.lineWidth=1.1;g.lineCap='round';g.beginPath();g.moveTo(0,3);g.lineTo(.8,9);g.stroke();g.restore();
        }
      },
      test:{state:()=>({stones,jobs,job,strokes,leaf})}};
    function smooth(pts){
      return pts.map(([x,y],i)=>{let a=0,b=0,n=0;for(let k=-2;k<=2;k++){const q=pts[i+k];if(q){a+=q[0];b+=q[1];n++}}return [a/n,b/n]});
    }
  }
  garden.under=garden.whole=true;

  // ---------- 窗影: the light of a window on the page, with the shadow of a tree in it. It
  // follows the clock: pale in the morning, golden later, and moonlight after dark.
  function light(s){
    let mask=null,glow=null,leaves=[],dust=[],bird=null,wait=rnd(40,80),f=null,strong=1;
    const cell=4;
    s.p=rnd(TAU);
    function clock(){
      const d=new Date(),h=d.getHours()+d.getMinutes()/60,day=h>=6&&h<18.5,p=day?(h-6)/12.5:((h-18.5+24)%24)/11.5;
      return {day,p};
    }
    // The window as it falls on the page: u and v run from 0 to 1 over the glass.
    function frame(){
      const {day,p}=clock(),W=clamp(s.w*.56,140,s.w>700?720:420),H=clamp(s.h*(s.w>700?.68:.56),150,s.w>700?560:450)*(1+.3*Math.abs(p-.5)),lean=lerp(.5,-.5,p),x=lerp(.4,.6,p)*s.w-W/2,y=s.h*.53-H/2;
      return {W,H,lean,x,y,day,p,to:(u,v)=>[x+u*W+(v-.5)*H*lean,y+v*H+u*W*lean*-.05]};
    }
    const cols=[[0,.47],[.53,1]],rows=[[0,.3],[.345,.65],[.695,1]];
    return {
      paint(){},
      size(){
        mask=sheet(s.w,s.h,1/cell);glow=sheet(s.w,s.h,1/cell);
        if(!leaves.length){
          // Three twigs hang in from the upper right corner of the window.
          for(const [u0,v0,u1,v1,bend,n,late] of [[1.1,-.04,.18,.2,.1,13,0],[1.12,.1,.5,.62,-.12,12,40],[1.1,.34,.72,.98,.08,8,95]]){
            const at=k=>[lerp(u0,u1,k)+Math.sin(k*Math.PI)*bend*.4,lerp(v0,v1,k)+Math.sin(k*Math.PI)*bend],twig={stem:Array.from({length:15},(_,i)=>at(i/14)),late,leaves:[]};
            for(let i=0;i<n;i++){
              const k=.1+.9*i/(n-1),[u,v]=at(k),[a,b]=at(k-.05),along=Math.atan2((v-b)*s.h,(u-a)*s.w),side=i%2?1:-1;
              twig.leaves.push({u,v,r:rnd(.062,.088)*(1-.25*k),a:along+side*rnd(.5,.95),p:rnd(TAU),at:late+rnd(6,14)+k*70});
            }
            leaves.push(twig);
          }
        }
      },
      begin(){},
      stir(x,y,vx,vy){
        const speed=Math.hypot(vx,vy);
        for(const d of dust){const k=near(x,y,d,60);if(k){d.vx=clamp(d.vx+vx*.05*k,-40,40);d.vy=clamp(d.vy+vy*.05*k-3*k,-34,30)}}
        if(speed>60&&dust.length<54&&Math.random()<.22)dust.push({x:x+rnd(-16,16),y:y+rnd(-14,14),r:rnd(1.1,2.3),vx:vx*.02+rnd(-6,6),vy:rnd(-9,2),p:rnd(TAU),t:0,long:rnd(16,30)});
      },
      step(dt){
        if(dust.length<(s.w>700?26:14)&&Math.random()<dt*(s.w>700?1:.5))dust.push({x:rnd(s.w),y:rnd(s.h*.15,s.h*.9),r:rnd(1,2),vx:0,vy:0,p:rnd(TAU),t:0,long:rnd(18,34)});
        for(const d of dust){d.t+=dt;d.vx*=Math.exp(-.9*dt);d.vy*=Math.exp(-.9*dt);d.x+=(d.vx+Math.sin(s.t*.3+d.p)*2.6)*dt;d.y+=(d.vy+1.5+Math.cos(s.t*.23+d.p)*2)*dt}
        dust=dust.filter(d=>d.t<d.long);
        // Now and then a small bird sits down on the window bar.
        if(bird){bird.t+=dt;if(bird.t>bird.long+2){bird=null;wait=rnd(60,130)}}
        else if((wait-=dt)<0)bird={t:0,long:rnd(12,22),u:rnd(.12,.4),to:pick([-1,1])};
        // Light and shade are worked out once, every pane gives them its own colours.
        f=frame();
        const cloud=.74+.26*Math.sin(s.t*.11+s.p)*Math.sin(s.t*.047+1),low=Math.abs(f.p-.5)*2,edge=f.day?clamp((1-low)*5):1,m=mask.getContext('2d'),l=glow.getContext('2d');
        strong=lerp(.45,1,edge)*cloud;
        for(const q of [m,l]){q.setTransform(1/cell,0,0,1/cell,0,0);q.globalCompositeOperation='source-over';q.globalAlpha=1;q.clearRect(0,0,s.w,s.h)}
        // The page in the shade, cut out where the light falls.
        m.fillStyle='#000';m.fillRect(0,0,s.w,s.h);m.globalCompositeOperation='destination-out';l.fillStyle='#000';
        for(const q of [m,l]){
          q.beginPath();
          for(const [u0,u1] of cols)for(const [v0,v1] of rows){q.moveTo(...f.to(u0,v0));q.lineTo(...f.to(u1,v0));q.lineTo(...f.to(u1,v1));q.lineTo(...f.to(u0,v1));q.closePath()}
          q.fill();
        }
        // The tree, and sometimes the bird, are shadow again.
        m.globalCompositeOperation='source-over';l.globalCompositeOperation='destination-out';
        const breeze=Math.sin(s.t*.5)*.6+Math.sin(s.t*.21+2)*.4;
        for(const q of [m,l]){
          q.fillStyle=q.strokeStyle='#000';
          for(const twig of leaves){
            const long=clamp((s.grown-twig.late)/84),move=(u,v)=>f.to(u+breeze*.014*(1.15-u),v+Math.sin(s.t*.6+twig.late)*.005*(1.15-u));
            if(long<=0)continue;
            q.globalAlpha=.85;q.lineWidth=f.W*.011;q.lineCap='round';q.beginPath();
            twig.stem.slice(0,2+Math.floor(long*13)).forEach(([u,v],i)=>i?q.lineTo(...move(u,v)):q.moveTo(...move(u,v)));q.stroke();
            for(const e of twig.leaves){
              const k=ease((s.grown-e.at)/22);
              if(k<=0)continue;
              const [x,y]=move(e.u,e.v),r=e.r*f.W*k;
              q.save();q.globalAlpha=.85*k;q.translate(x,y);q.rotate(e.a+breeze*.06+Math.sin(s.t*.7+e.p)*.05);q.translate(r,0);
              q.beginPath();q.moveTo(-r,0);q.quadraticCurveTo(-r*.1,-r*.66,r,0);q.quadraticCurveTo(-r*.1,r*.66,-r,0);q.fill();q.restore();
            }
          }
          if(bird){
            const inn=ease(bird.t/1.4),out=ease((bird.t-bird.long)/1.4),[x,y]=f.to(bird.u-(1-inn)*.5*bird.to+out*.6*bird.to,.65-(1-inn)*.24-out*.34),k=f.W/300,hop=Math.max(0,Math.sin(bird.t*2.1)-.92)*30;
            q.save();q.globalAlpha=.92;q.translate(x,y-hop*k);q.transform(1,0,f.lean*.5,1,0,0);q.scale(bird.to*k*1.25,k*1.25);
            q.beginPath();q.moveTo(-26,-6);q.quadraticCurveTo(-10,-22,6,-21);q.quadraticCurveTo(12,-31,20,-25);q.lineTo(27,-22);q.lineTo(20,-19);q.quadraticCurveTo(19,-3,2,-1);q.quadraticCurveTo(-8,-1,-26,-6);q.fill();q.restore();
          }
        }
      },
      draw(g,v){
        if(!f)this.step(0);
        const show=ease(v.life/7);
        // Shade and light are the page itself, a step deeper and a step lighter.
        const own=v.own.ink||=window.deskCut.palette(v),dark=v.dim?.5:f.day?.34:.46;
        const part=v.own.part||=sheet(v.w,v.h,1/cell),put=(from,paint,a)=>{
          const q=part.getContext('2d');q.save();q.setTransform(1,0,0,1,0,0);q.globalCompositeOperation='copy';q.globalAlpha=1;q.imageSmoothingEnabled=true;
          q.drawImage(from,v.x/cell,v.y/cell,v.w/cell,v.h/cell,0,0,part.width,part.height);
          q.globalCompositeOperation='source-in';q.fillStyle=paint;q.fillRect(0,0,part.width,part.height);q.restore();
          g.globalAlpha=a;g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';g.drawImage(part,v.x,v.y,v.w,v.h);
        };
        put(mask,own.deep(.13),show*dark*(.35+.65*strong));
        put(glow,v.dim?own.lift(.09,4.8):own.lift(.075,6),show*strong*.95);
        for(const d of dust){
          // Dust is only seen where the light is.
          if(!within(v,d.x,d.y,4))continue;
          const down=(d.y-f.y)/f.H,u=(d.x-f.x-(down-.5)*f.H*f.lean)/f.W,lit=cols.some(([a,b])=>u>a&&u<b)&&rows.some(([a,b])=>down>a&&down<b);
          d.lit=clamp((d.lit||0)+(lit?.08:-.08));
          g.globalAlpha=show*d.lit*strong*ease(d.t/3)*ease((d.long-d.t)/3)*(v.dim?.7:.8);g.fillStyle=v.dim?own.lift(.4,2.4):v.light>.8?own.deep(.14):own.lift(.2,3);g.beginPath();g.arc(d.x,d.y,d.r,0,TAU);g.fill();
        }
      }};
  }
  // Soft all over, so half the pixels will do.
  light.under=light.whole=true;light.pace=48;light.scale=.5;

  // The moon as it is at a moment: how far it has moved on from the sun, 0 to 360 degrees,
  // and how much of it is lit. The largest terms of Meeus, good to a small part of a percent.
  function moonAt(when=Date.now()){
    const T=(when/86400000+2440587.5-2451545)/36525,R=Math.PI/180,S=x=>Math.sin(x*R);
    const D=297.8501921+445267.1114034*T,M=357.5291092+35999.0502909*T,A=134.9633964+477198.8675055*T;
    const e=(((D+6.289*S(A)-2.1*S(M)+1.274*S(2*D-A)+.658*S(2*D)+.214*S(2*A)+.11*S(D))%360)+360)%360;
    const name=e<8||e>352?'新月':e<84?'蛾眉月':e<=96?'上弦月':e<172?'盈凸月':e<=188?'满月':e<264?'亏凸月':e<=276?'下弦月':'残月';
    return {e,lit:(1-Math.cos(e*R))/2,growing:e<180,name};
  }
  // Lit from the right while it grows, from the left while it shrinks, a little from below.
  const seas=[[-.34,-.36,.27,.21,-.4],[.1,-.47,.19,.15,.2],[.33,-.14,.2,.24,.5],[-.5,.08,.17,.25,.1],[-.16,.42,.22,.15,-.2],[.44,.3,.1,.09,0]];
  function moon(g,c,x,y,r,m){
    const a=g.globalAlpha,side=m.growing?1:-1,e=(m.growing?m.e:360-m.e)*Math.PI/180,k=Math.cos(e);
    g.save();g.translate(x,y);
    g.fillStyle=c.shade;g.beginPath();g.arc(0,0,r,0,TAU);g.fill();
    if(m.lit>.004){
      g.scale(side,1);g.rotate(.36);g.beginPath();g.arc(0,0,r,-Math.PI/2,Math.PI/2);g.ellipse(0,0,Math.abs(k)*r,r,0,Math.PI/2,-Math.PI/2,k>0);g.closePath();
      g.fillStyle=c.moon;g.fill();g.clip();g.rotate(-.36);g.scale(side,1);
      g.fillStyle=c.sea;for(const [u,w,p,q,t] of seas){g.beginPath();g.ellipse(u*r,w*r,p*r,q*r,t,0,TAU);g.fill()}
    }
    g.restore();g.globalAlpha=a;
  }

  // ---------- 星空: stars come out one by one, under the moon of that night. Soon some of
  // them join up, and now and then one falls. Near the pointer they are brighter.
  const figures=[
    {p:[[0,.62],[.16,.42],[.3,.36],[.47,.36],[.53,.6],[.82,.6],[.86,.32]],l:[[0,1],[1,2],[2,3],[3,4],[4,5],[5,6],[6,3]]}, // 北斗
    {p:[[0,.22],[.22,.66],[.47,.38],[.7,.78],[1,.44]],l:[[0,1],[1,2],[2,3],[3,4]]}, // 仙后
    {p:[[.22,.04],[.74,.12],[.4,.47],[.5,.51],[.6,.55],[.2,.92],[.8,.96]],l:[[0,2],[2,3],[3,4],[4,1],[2,5],[4,6],[0,1],[5,6]]}, // 猎户
    {p:[[.5,0],[.48,.3],[.45,.62],[.42,1],[.06,.18],[.94,.5],[.24,.22],[.74,.4]],l:[[0,1],[1,2],[2,3],[4,6],[6,1],[1,7],[7,5]]}, // 天鹅
    {p:[[0,.5],[.3,.34],[.34,.05],[.56,0],[.62,.2],[.44,.4],[1,.62],[.92,.34]],l:[[0,1],[1,5],[5,4],[4,3],[3,2],[5,7],[7,6],[6,0]]}  // 狮子
  ];
  function stars(s){
    let dots=[],band=[],sets=[],fall=null,wait=rnd(28,50),hand=null,used=[],tonight=moonAt(),look=60;
    s.seed=Math.random();
    const star=(x,y,k)=>({x,y,k,p:rnd(TAU),f:rnd(.25,.8),at:rnd(0,1)**1.5*330,glow:0});
    function group(){
      // Every figure once before the first one comes again.
      const left=figures.map((_,i)=>i).filter(i=>!used.includes(i)),i=pick(left.length?left:figures.map((_,i)=>i));
      used=[...used,i].slice(-(figures.length-1));
      const turn=rnd(-.45,.45),shape=figures[i];
      // Whole in one pane, where the colours are the same, and first where there are few words.
      const words=r=>{const v=[...s.views].find(v=>Math.abs(v.x-r.x)<4&&Math.abs(v.y-r.y)<4);return (v?.host?.querySelector('.lib-body')?.textContent.trim().length||0)/(r.w*r.h)};
      const rooms=s.rooms().filter(r=>r.w>130&&r.h>130).map(r=>({r,n:words(r)+sets.filter(q=>q.cx>r.x&&q.cx<r.x+r.w&&q.cy>r.y&&q.cy<r.y+r.h).length*.0012+rnd(.0004)})).sort((a,b)=>a.n-b.n).map(q=>q.r);
      for(let k=0;k<36;k++){
        const r=rooms[Math.min(rooms.length-1,Math.floor(k/12))]||{x:0,y:0,w:s.w,h:s.h},size=clamp(Math.min(r.w*.56,r.h*.42),84,200);
        const cx=r.x+rnd(size*.62,Math.max(size*.63,r.w-size*.62)),cy=r.y+rnd(Math.max(size*.6,r.h*.24),Math.max(size*.61,r.h-size*.6));
        if(sets.some(q=>Math.hypot(q.cx-cx,q.cy-cy)<size*1.3)||Math.hypot(cx-(s.w-70),cy-60)<size*.8)continue;
        const pts=shape.p.map(([x,y])=>{const a=(x-.5)*size,b=(y-.5)*size;return {...star(cx+a*Math.cos(turn)-b*Math.sin(turn),cy+a*Math.sin(turn)+b*Math.cos(turn),rnd(1.8,2.5)),at:0}});
        sets.push({cx,cy,pts,l:shape.l,t:0,long:rnd(100,150)});return;
      }
    }
    return {
      paint(v){
        // Dusk in the colour of the page, and stars cut from lighter paper. On a pale page
        // the dusk has to reach all the way down, or they would be white on white.
        const own=window.deskCut.palette(v),rgb=x=>x.match(/[\d.]+/g).slice(0,3).map(Number),pale=!v.dim&&v.light>.6;
        const star=v.dim?'rgb(255 255 255)':own.lift(.26,3.4),gold=v.dim?'#ffe7ae':own.moon;
        v.c={star,gold,moon:own.moon,line:`rgba(${rgb(star).join(',')},`,shade:`rgb(${rgb(v.dim?'255 231 174':gold).join(' ')} / ${v.dim?.2:.3})`,sea:own.veil(-.3,v.dim?.2:.16),
          top:[...rgb(own.deep(v.dim&&!own.night?.14:pale?.145:.15)),own.night?0:pale?.92:.82],low:[...rgb(own.deep(pale?.115:.12)),own.night?0:pale?.8:.16]};
      },
      size(){
        const n=count(s,5200,26,s.w>700?210:120);
        dots=Array.from({length:n},(_,i)=>{const d=dots[i];return d?Object.assign(d,{x:d.u*s.w,y:d.v*s.h}):(()=>{const u=Math.random(),v=Math.random()**1.25,q=Math.random();return {...star(u*s.w,v*s.h,q<.66?rnd(.75,1.15):q<.9?rnd(1.15,1.500):rnd(1.7,2.4)),u,v}})()});
        sets=[];
        band=Array.from({length:Math.round(clamp(s.w*s.h/700,60,1700))},()=>{const u=Math.random(),off=(Math.random()+Math.random()+Math.random()-1.5)*.26;return [u*s.w,(.86-.72*u+off+.05*Math.sin(u*7+s.seed*6))*s.h,rnd(.3,.75),rnd(.12,.42)*(1-Math.abs(off)*2)]});
      },
      begin(part){if(part>.4){group();if(sets[0])sets[0].t=60}},
      test:{state:()=>({moon:tonight,sets:sets.map(q=>({x:q.cx,y:q.cy,t:q.t}))}),moon(at){tonight=moonAt(at);look=1e9}},
      stir(x,y){hand={x,y,t:s.t}},
      step(dt){
        const here=hand&&s.t-hand.t<6;
        for(const d of [...dots,...sets.flatMap(q=>q.pts)]){const to=here?near(hand.x,hand.y,d,130):0;d.glow+=(to-d.glow)*clamp(dt*3)}
        for(const q of sets)q.t+=dt;
        if((look-=dt)<0){look=60;tonight=moonAt()}
        sets=sets.filter(q=>q.t<q.long+12);
        // The first one within seconds, the others take their time.
        if(s.grown>3&&!sets.length&&!used.length||s.grown>24&&sets.length<(s.w>1000?4:s.w>620?2:1)&&Math.random()<dt*(s.w>1000?.2:.12))group();
        if(fall){fall.t+=dt;if(fall.t>fall.long){fall=null;wait=s.w>700?rnd(30,80):rnd(45,110)}}
        else if((wait-=dt)<0){const to=pick([-1,1]);fall={x:s.w*rnd(.25,.75)-to*s.w*.2,y:s.h*rnd(.06,.4),a:to>0?rnd(.3,.6):Math.PI-rnd(.3,.6),t:0,long:1.9,far:clamp(s.w*.5,140,420)}}
      },
      draw(g,v){
        const c=v.c,show=ease(v.life/5),sky=g.createLinearGradient(0,0,0,s.h);
        sky.addColorStop(0,`rgba(${c.top.join(',')})`);sky.addColorStop(1,`rgba(${c.low.join(',')})`);
        g.globalAlpha=show;g.fillStyle=sky;g.fillRect(v.x,v.y,v.w,v.h);
        // The milky way comes last.
        const milk=ease((s.grown-150)/160);
        if(milk>0){
          v.own.band||=sheet(v.w,v.h,s.scale,q=>{
            q.translate(-v.x,-v.y);q.fillStyle=c.star;
            for(const [x,y,r,a] of band)if(within(v,x,y,2)){q.globalAlpha=a;q.beginPath();q.arc(x,y,r,0,TAU);q.fill()}
          });
          g.globalAlpha=show*milk;g.drawImage(v.own.band,v.x,v.y,v.w,v.h);
        }
        // The moon is there from the start, so that an empty sky is a sky.
        const r=clamp(s.w*.034,17,29),mx=s.w-r-clamp(s.w*.05,20,46),my=r+34;
        if(within(v,mx,my,r+2)){g.globalAlpha=show*ease((s.life-1)/6);moon(g,c,mx,my,r,tonight)}
        const spark=(d,a,gold)=>{
          if(!within(v,d.x,d.y,9))return;
          const k=d.k*(1+d.glow*.6);
          g.globalAlpha=show*clamp(a*(.72+.28*Math.sin(s.t*d.f*2+d.p)+d.glow*.5));g.fillStyle=gold?c.gold:c.star;g.beginPath();
          if(d.k>1.45){const q=k*2.5;g.moveTo(d.x,d.y-q);g.quadraticCurveTo(d.x,d.y,d.x+q,d.y);g.quadraticCurveTo(d.x,d.y,d.x,d.y+q);g.quadraticCurveTo(d.x,d.y,d.x-q,d.y);g.quadraticCurveTo(d.x,d.y,d.x,d.y-q);g.moveTo(d.x+k*.9,d.y);g.arc(d.x,d.y,k*.9,0,TAU)}
          else g.arc(d.x,d.y,k,0,TAU);
          g.fill();
        };
        dots.forEach((d,i)=>{const on=ease((s.grown-d.at)/5);if(on>0)spark(d,on*(.6+.35*Math.min(1,d.k-.6)),i%4===0)});
        g.lineCap='round';
        for(const q of sets){
          const end=1-ease((q.t-q.long)/10);
          q.pts.forEach((d,i)=>{const on=ease((q.t-i*.6)/2.4);if(on>0)spark(d,on*end,true)});
          g.lineWidth=1.15;
          q.l.forEach(([a,b],i)=>{
            const u=ease((q.t-5-i*1.5)/2);
            if(u<=0)return;
            const p=q.pts[a],r=q.pts[b],m=Math.hypot(r.x-p.x,r.y-p.y)||1,gap=6/m;
            g.globalAlpha=show*end;g.strokeStyle=c.line+(v.dim?.42:.8)+')';g.beginPath();g.moveTo(lerp(p.x,r.x,gap),lerp(p.y,r.y,gap));g.lineTo(lerp(p.x,r.x,lerp(gap,1-gap,u)),lerp(p.y,r.y,lerp(gap,1-gap,u)));g.stroke();
          });
        }
        // The stars around the pointer hold hands for a moment.
        if(hand&&s.t-hand.t<6){
          const close=dots.filter(d=>d.glow>.12&&s.grown>d.at+3).sort((a,b)=>b.glow-a.glow).slice(0,5);
          for(let i=0;i<close.length-1;i++){const a=close[i],b=close[i+1];g.globalAlpha=show*Math.min(a.glow,b.glow)*1.2*clamp((6-(s.t-hand.t))/2);g.strokeStyle=c.line+'.5)';g.lineWidth=.9;g.beginPath();g.moveTo(a.x,a.y);g.lineTo(b.x,b.y);g.stroke()}
        }
        if(fall){
          const u=fall.t/fall.long,d=ease(u)*fall.far,x=fall.x+Math.cos(fall.a)*d,y=fall.y+Math.sin(fall.a)*d,tail=70*Math.sin(Math.PI*clamp(u*1.05)),p=g.createLinearGradient(x,y,x-Math.cos(fall.a)*tail,y-Math.sin(fall.a)*tail);
          p.addColorStop(0,c.line+'.9)');p.addColorStop(1,c.line+'0)');g.globalAlpha=show*Math.sin(Math.PI*clamp(u))*.9;g.strokeStyle=p;g.lineWidth=1.7;g.beginPath();g.moveTo(x,y);g.lineTo(x-Math.cos(fall.a)*tail,y-Math.sin(fall.a)*tail);g.stroke();
        }
      }};
  }
  stars.under=stars.whole=true;stars.pace=48;

  window.deskMoon=Object.assign(moonAt,{draw:moon});
  window.deskSeason.add({beach,pond,garden,light,stars});
})();
