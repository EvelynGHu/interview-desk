// Two pictures made of one line each. 对话: the two sides of the desk grow into large faces that
// talk behind all panes, and a line in the middle draws what they talk about. It hangs free:
// words come towards it from the one who speaks, and it never reaches from mouth to mouth.
// The subjects are looked for in what is written on the desk; nothing is kept or leaves the page.
// 线条马戏: one ring for the whole desk, with a rope from side to side. The shapes are in strokes.js.
(()=>{
  'use strict';
  const {TAU,rnd,pick,clamp,ease}=window.deskSeason.kit,{set,paint}=window.deskCut,K=window.deskStrokes,ink=window.deskInk;
  const {sin,cos,abs,min,max,PI,hypot,floor,ceil,exp,sqrt}=Math,lerp=(a,b,u)=>a+(b-a)*u,to=(a,b,k)=>a+(b-a)*k;
  const spring=u=>u<=0?0:u>=1?1:1-2**(-8*u)*cos(u*9);

  // ---------- The pen: a line that is not quite the same width everywhere.
  let sight=null;
  function pen(g,p,w,from=0,till=1){
    const n=p.length-1,e=min(n,ceil(till*n));
    for(let i=max(0,floor(from*n));i<e;i+=13){const j=min(e,i+13);
      if(sight){const [x,y,X,Y]=sight,m=(i+j)>>1,q=[p[i],p[m],p[j]];if(q.every(a=>a[0]<x)||q.every(a=>a[0]>X)||q.every(a=>a[1]<y)||q.every(a=>a[1]>Y))continue}
      g.lineWidth=w*(1+.2*sin(i*.05)+.08*sin(i*.17+2));g.beginPath();g.moveTo(p[i][0],p[i][1]);for(let k=i+1;k<=j;k++)g.lineTo(p[k][0],p[k][1]);g.stroke()}
  }
  const seg=(g,x,y,X,Y,w)=>{g.lineWidth=w;g.beginPath();g.moveTo(x,y);g.lineTo(X,Y);g.stroke()};
  // Below the last word the line may be as dark as ink (or as light as chalk). Behind words it
  // is only a trace in the paper.
  function tones(v){
    const c=v.c;if(c.pen)return c;
    c.pen=v.dim?c.lift(.52,1.45):c.deep(.52,1.65);c.soft=v.dim?c.lift(.09,4.9):c.deep(.1,4.9);
    c.patch=[...c.dots,...c.card].filter((q,i,a)=>a.indexOf(q)===i);c.shade=v.dim?c.lift(.16,3):c.deep(.16,3);
    return c;
  }
  const alive=s=>[...s.views].filter(v=>v.w&&!v.leaving),reach=v=>clamp(ink.words(v),0,v.h);
  // Behind words a line is a trace in the paper; below the last one it turns to ink. Colour
  // begins where the words end.
  function inks(g,v,c){
    const end=v.y+reach(v),full=end>v.y+v.h-10,bare=end<=v.y+1,kept=v.own.inks?.end===end?v.own.inks:v.own.inks={end,m:new Map()};
    const fade=(colour,from)=>{
      if(bare)return colour;if(full)return from;
      const key=colour+from;let q=kept.m.get(key);
      if(!q){q=g.createLinearGradient(0,end+4,0,end+64);q.addColorStop(0,from);q.addColorStop(1,colour);kept.m.set(key,q)}
      return q;
    };
    return {end,full,line:fade(c.pen,c.soft),tint:colour=>fade(colour,`rgb(${colour.match(/[\d.]+/g).slice(0,3).join(' ')} / 0)`)};
  }
  // How much of a part of the desk is covered with words.
  const written=(s,x,y,X,Y)=>{let a=0;for(const v of alive(s))a+=max(0,min(X,v.x+v.w)-max(x,v.x))*max(0,min(Y,v.y+reach(v))-max(y,v.y));return a/((X-x)*(Y-y))};

  // ---------- 对话
  const IDEA=new Set(K.ideas),FONT='500 $px "PingFang SC","Noto Sans CJK SC","Noto Sans SC",sans-serif';
  function talk(s){
    let P=null,wait=.4,hand=null,recent=[],round=0;
    // What is on the desk, counted. Only while two people are looking for something to say.
    function subjects(){
      const text=[...document.querySelectorAll('.deep-pane .lib-body')].map(n=>n.textContent.slice(0,40000)).join('\n'),found={};
      for(const k of K.topics){const seen={};let n=0;for(const [w] of text.matchAll(K.words[k])){seen[w]=(seen[w]||0)+1;if(++n>60)break}if(n)found[k]={n,word:Object.keys(seen).sort((a,b)=>seen[b]-seen[a]||b.length-a.length)[0]}}
      return found;
    }
    function subject(){
      const now=P?.now,mates=new Set(K.NEAR.filter(q=>q.includes(now)).flat()),some=Object.keys(P.found).filter(k=>k!=='ask').length,w=[];
      const old=recent.slice(-min(12,max(5,some)));
      // From things to ideas: after two cups of coffee somebody says what it is really about.
      const deep=P.said.length>1&&!P.said.some(k=>IDEA.has(k));
      for(const k of K.topics){
        if(old.includes(k)||k===now||k==='ask'&&P.said.length)continue;
        const idea=IDEA.has(k),near=mates.has(k)?some?.7:2:0,q=((k==='ask'?0:3.2*sqrt(P.found[k]?.n||0))+near*(idea?1.7:1)+(now||some?0:1))*(deep?idea?3:.15:1);if(q)w.push([k,q]);
      }
      if(!w.length)return pick(K.topics.filter(k=>k!==now&&k!=='ask'));
      let r=Math.random()*w.reduce((a,q)=>a+q[1],0);for(const [k,q] of w)if((r-=q)<=0)return k;return w[0][0];
    }
    // One picture for the whole desk: the panes are windows. It is laid so that what they talk
    // about lies where there are no words, as far as there is such a place.
    function aim(){
      const W=s.w,H=s.h,k=clamp(min(H/212,W/400),.4,3.9),R=clamp(min(H*.42/62,(W-60*k)*.36/88,k*1.35),.4,4.5),over=(...q)=>written(s,...q);
      const lo=30*k+44*R+8,hi=max(lo,W-lo),top=min(130*k,H-62*k),low=max(top,H-62*k);let best=null;
      for(let i=0;i<=8;i++)for(let j=0;j<=8;j++){
        const x=W>2*lo?lerp(lo,hi,i/8):W/2,y=lerp(top,low,j/8);if(y+33*R+min(26,7*R)>H||y-33*R<0&&j<8)continue;
        const c=over(x-38*R,y-32*R,x+38*R,y+32*R)*1.6+(over(0,y-110*k,30*k,y+50*k)+over(W-30*k,y-110*k,W,y+50*k))*.35+abs(x-W/2)/W*.45+abs(y-H*.62)/H*.12;
        if(!best||c<best[0]-1e-6)best=[c,x,y];
      }
      return {k,R,x:best?best[1]:W/2,y:best?best[2]:min(low,H-33*R),w:W,h:H};
    }
    function meet(done){
      if(!s.w||!alive(s).length){wait=1;return}
      const a=pick(K.faces),b=pick(K.faces.filter(f=>f!==a)),who=k=>({k,open:0,talk:0,shut:0,nod:9,brow:0,lean:0,look:0,blink:rnd(1,4),hi:0});
      P={...aim(),who:[who(a),who(b)],up:0,state:'rise',t:0,turn:floor(rnd(2)),said:[],now:null,from:null,u:1,drawn:0,taken:0,left:4+floor(rnd(3)),colour:0,pluck:0,flow:0,hue:floor(rnd(9)),found:subjects(),cool:0,look:0};P.goal={...P};
      const first=Math.random()<.3&&P.found.ask?'ask':subject();say(first);P.from=null;P.u=1;round++;
      if(done){P.up=1;P.state='hold';P.drawn=1;P.colour=1}
    }
    function say(k){P.from=P.now;P.now=k;P.u=0;P.said.push(k);recent.push(k);if(recent.length>30)recent.shift();P.hue++}
    const go=(state,t=0)=>{P.state=state;P.t=t};
    function next(){P.turn=1-P.turn;P.left--;P.fresh=false;go('turn')}
    const LONG={rise:3,write:3.6,turn:3.4,take:2.3,sink:2.6};
    function live(dt){
      const p=P,[A,B]=p.who;p.t+=dt;p.cool-=dt;
      const speaks=p.who[p.turn],hears=p.who[1-p.turn];let talking=0;
      if(p.state==='rise'){p.up=ease(p.t/LONG.rise);if(p.t>LONG.rise+.5)go('write')}
      else if(p.state==='write'){
        const u=p.t/LONG.write;p.drawn=ease((p.t-1.1)/2.4);talking=p.t<1.5?1:0;if(u>.82&&hears.nod>8)hears.nod=0;
        if(u>=1){p.drawn=1;go('hold')}
      }
      else if(p.state==='turn'){
        // First the words travel along the thread, then the picture takes its new shape.
        talking=p.t<1.5?1:0;
        if(p.t>.9&&!p.fresh){p.fresh=true;say(subject())}
        if(p.from!==null&&p.u<1)p.u=min(1,p.u+dt/2);
        if(p.t>LONG.turn){p.u=1;hears.nod=0;go('hold')}
      }
      else if(p.state==='hold'){if(p.t>(p.stay||=rnd(3.4,5))){p.stay=0;if(p.left>0)next();else go('take')}}
      else if(p.state==='take'){p.taken=ease(p.t/LONG.take);if(p.t>LONG.take){p.taken=1;hears.nod=0;go('sink',-.7)}}
      else if(p.state==='sink'){p.up=1-ease(p.t/LONG.sink);if(p.t>LONG.sink){P=null;wait=rnd(2.5,5);return}}
      const drawn=p.state==='hold'||p.state==='turn'&&p.u>.96||p.state==='write'&&p.t>LONG.write*.93;
      // The colour goes before the line changes, and comes back when it is done.
      if(p.colour<=0){p.tint=p.now;p.shade=p.hue}
      p.colour=clamp(p.colour+(drawn&&p.tint===p.now?dt*1.1:-dt*2.6));
      p.flow+=dt*74*p.k*(p.turn?-1:1)*(talking?1:.25);p.pluck*=exp(-1.7*dt);
      for(const [i,q] of p.who.entries()){
        const on=talking&&q===speaks?1:0;q.talk=to(q.talk,on,1-exp(-dt*(on?7:2.2)));
        q.open=to(q.open,on?.25+.75*abs(sin(s.t*7.3+i))*abs(sin(s.t*3.1+1)):q.hi>0?.25:0,1-exp(-dt*16));
        q.nod+=dt;q.blink-=dt;if(q.blink<-.16)q.blink=rnd(2.2,6);q.hi=max(0,q.hi-dt);
        // Who speaks looks inside, who listens looks at the picture.
        const shut=q.blink<0?1:p.up<.9?1:on?.9:0;q.shut=to(q.shut,q.hi>0?0:shut,1-exp(-dt*(q.blink<0?40:6)));
        q.brow=to(q.brow,q.hi>0?1.6:on?1:p.state==='turn'&&p.u<1?1.2:0,1-exp(-dt*5));q.lean=to(q.lean,on?1:0,1-exp(-dt*3));
        const m=mouth(i);q.look=to(q.look,hand&&hand.t>s.t-2.5?clamp(((hand.x-m[0])*(i?-1:1))/(90*p.k),-1,1):.4,1-exp(-dt*6));q.high=to(q.high||0,hand&&hand.t>s.t-2.5?clamp((hand.y-m[1]+50*p.k)/(120*p.k),-1,1):.35,1-exp(-dt*6));
      }
    }
    const edge=i=>i?P.w-1.6:1.6,bow=q=>q.nod<1.1?sin(q.nod/1.1*TAU)*2.6*(1-q.nod/1.1):0;
    const mouth=i=>{const q=P.who[i];return [edge(i)+(i?-1:1)*(21+q.lean*1.8)*P.k,P.y+(-2+bow(q)+1.6*q.open)*P.k]};
    function face(g,i,c,w){
      const q=P.who[i],f=K.face(q.k),k=P.k,d=i?-1:1,X=edge(i),up=P.up,Y=P.y+bow(q)*k*up,fat=(1+.07*q.lean)*up;
      const at=([x,y])=>[X+d*x*k*fat,Y+y*k];
      const p=f.shut.map((a,n)=>{const b=f.open[n];return [X+d*lerp(a[0],b[0],q.open)*k*fat,Y+lerp(a[1],b[1],q.open)*k]});
      // Where it goes on as the plain edge.
      const top=p[0][1],low=p.at(-1)[1],a=g.globalAlpha;
      g.globalAlpha=a*min(1,up*2.2);
      if(top>0)seg(g,X,0,X,top,w);if(low<P.h)seg(g,X,low,X,P.h,w);pen(g,p,w);
      const o=clamp(up*2.4-1.4);
      if(o){
        g.globalAlpha=a*o;const [ex,ey]=f.eye,z=q.shut,L=(n,A,B)=>at([ex+lerp(A[0],B[0],z),ey+lerp(A[1],B[1],z)]);
        const e=[[[0,.8],[0,-1.2]],[[3.2,-3],[4,1.3]],[[7.6,-3.6],[8,2.1]],[[12.6,-.4],[12.6,.3]]].map(([A,B],n)=>L(n,A,B));
        g.lineWidth=w*.8;g.beginPath();g.moveTo(...e[0]);g.bezierCurveTo(...e[1],...e[2],...e[3]);g.stroke();
        if(z>.55){const h=at([ex+9.4,ey+4.2]);seg(g,...e[3],...h,w*.65)}
        else{const [x,y]=at([ex+7.4+q.look*2.2,ey-.7+q.high*.9]);g.fillStyle=g.strokeStyle;g.beginPath();g.ellipse(x,y,1.75*k,1.9*k*(1-z),0,0,TAU);g.fill()}
        const [bx,by,tilt]=f.brow,b=by-q.brow*2.4,B=[[0,tilt],[4,-2.2],[8.4,-2],[12,0]].map(([x,y])=>at([bx+x,b+y]));
        g.lineWidth=w*.85;g.beginPath();g.moveTo(...B[0]);g.bezierCurveTo(...B[1],...B[2],...B[3]);g.stroke();
        for(const m of f.more)pen(g,m.map(([x,y])=>at([x,y+(y>0?q.open*3:0)])),w*.7);
      }
      g.globalAlpha=a;
    }
    // The way from somebody to the picture. It begins well before the lips. What is said runs along it.
    function link(x,y,X,Y,loud,side,sag){
      const L=hypot(X-x,Y-y),n=max(14,ceil(L/2.2)),out=[],k=P.k,long=58*k,dir=X>x?1:-1;
      for(let i=0;i<=n;i++){
        const u=i/n,e=u*u*(3-2*u),end=min(1,sin(PI*u)*2.2);let a=lerp(x,X,u),b=lerp(y,Y,e)+sin(PI*u)*sag+sin(u*5.2+s.t*1.3+side*2)*1.7*k*sin(PI*u);
        b+=P.pluck*sin(PI*u*2+side)*sin(s.t*24)*end;
        if(loud>.01){
          const z=(a-P.flow)/long,word=floor(z),h=abs(sin(word*12.9898+4.1)*43758.5453)%1,q=z-word,f=.62+.2*h;
          if(q<f){const v=q/f,env=sin(PI*v)**1.15*1.12*loud*end,ph=v*(2+floor(h*3))*TAU*(P.turn?-1:1);a-=sin(ph)*6.6*k*env*(P.turn?-1:1)*dir;b-=(1-cos(ph))*(4.2+4.4*h)*k*env}
        }
        out.push([a,b]);
      }
      return out;
    }
    // Tall ones are drawn a little smaller.
    const big=t=>P.R*min(1,64/t.high),spot=(t,p)=>{const R=big(t);return [P.x+p[0]*R,P.y+(p[1]-t.mid)*R]};
    // The same for all panes in one frame.
    function thread(){if(P.made?.t!==s.t)P.made={t:s.t,...spin()};return P.made}
    function spin(){
      const t=K.topic(P.now),mid=t.p.map(p=>spot(t,p));let q=mid;
      if(P.from&&P.u<1){const f=K.topic(P.from),a=f.p.map(p=>spot(f,p));q=K.mix(a,mid,P.u,P.turn?-1:1);const loose=sin(PI*P.u)*2.6*P.R;q=q.map(([x,y],i)=>[x+sin(i*.13+s.t*5)*loose,y+cos(i*.17+s.t*4)*loose])}
      if(P.pluck>.05)q=q.map(([x,y],i)=>[x,y+P.pluck*.6*sin(s.t*24+i*.03)]);
      const off=26*P.k,[ax,ay]=mouth(0),[bx,by]=mouth(1),sag=5*P.k,one=link(ax+off,ay-3*P.k,...q[0],P.who[0].talk,0,sag),two=link(...q.at(-1),bx-off,by-3*P.k,P.who[1].talk,1,sag),n=floor(one.length*(1-TAIL)),m=ceil(two.length*TAIL);
      // Only a short end stays on either side, and it sways a little.
      const sway=(l,d)=>l.map(([x,y],i)=>{const u=d>0?i/l.length:1-i/l.length;return [x,y+sin(s.t*1.15+d+u*2)*5*P.k*u*u]});
      let line=[...sway(one.slice(n),-1),...q.slice(1,-1),...sway(two.slice(0,m),1)];
      // In the end it comes undone and drifts away.
      if(P.taken>0){const y0=line[0][1],b=P.taken,c=ease(b)*.85;line=line.map(([x,y],i)=>[x+sin(i*.021+s.t)*10*P.k*b,lerp(y,y0+sin(i*.03+s.t*1.6)*9*P.k,c)-b*b*58*P.k])}
      // What is said ends exactly where that end hangs right now.
      const said=P.turn?two.slice(m-1).reverse():one.slice(0,n+1),d=sin(s.t*1.15+(P.turn?3:1))*5*P.k,N=said.length-1;
      return {line,said:said.map(([x,y],i)=>[x,y+d*(i/N)**2])};
    }
    const TAIL=.3;
    // It is written from the side of the one who speaks.
    function span(){
      if(P.state==='rise'||P.state==='sink')return null;
      if(P.state==='write')return P.turn?[1-P.drawn,1]:[0,P.drawn];
      return [0,1];
    }
    // What is being said, on its way over: it leaves the one who speaks behind.
    function speech(){
      if(P.state!=='write'&&P.state!=='turn')return null;
      const h=ease(P.t/1.15),l=ease((P.t-1.05)/1.35);return l<.995?[l,h]:null;
    }
    return {paint(v){paint(v)},
      begin(part){if(part>.4)meet(true)},
      size(){if(P)Object.assign(P,P.goal=aim())},
      // More panes, or other ones: other words.
      layout(){if(P)P.look=0},
      point(x,y){
        hand={x,y,t:s.t};if(!P||P.up<1)return;
        for(let i=0;i<2;i++){const m=mouth(i);if(hypot(x-m[0]-(i?18:-18)*P.k,(y-m[1]+34*P.k)*.6)<44*P.k){if(P.who[i].hi<=0)P.who[i].nod=0;P.who[i].hi=1.6}}
        if(P.state==='hold'&&P.cool<=0&&s.life>1){
          const near=thread().line.some(([a,b],i)=>i%3===0&&abs(a-x)<18&&abs(b-y)<18);
          if(near){P.pluck=7*P.k;P.cool=2.6;P.stay=0;P.turn=x<P.x?1:0;P.left=max(P.left,1);next();P.t=.5}
        }
      },
      stir(){},
      step(dt){
        if(!s.w)return;
        if(!P){if((wait-=dt)<0)meet();return}
        // Somebody writes: the picture gives way, slowly, and only for a much better place.
        if((P.look-=dt)<0){P.look=2.5;const a=aim();if(hypot(a.x-P.goal.x,a.y-P.goal.y)>30*P.k||a.k!==P.goal.k)P.goal=a}
        const a=P.goal,k=1-exp(-dt*(P.up<.05?20:.9));P.k=to(P.k,a.k,k);P.y=to(P.y,a.y,k);P.R=to(P.R,a.R,k);P.x=to(P.x,a.x,k);
        live(dt);
      },
      draw(g,v){
        if(!P)return;
        const c=tones(v),show=ease(v.life/1.6),w=clamp(.95*P.k,1.5,3.4),part=span(),{end,full,line,tint}=inks(g,v,c);
        sight=[v.x-6,v.y-6,v.x+v.w+6,v.y+v.h+6];g.lineCap=g.lineJoin='round';
        if(part&&P.colour>.01&&!full){
          const t=K.topic(P.tint||P.now),q=c.patch[(P.shade??P.hue)%c.patch.length],Z=big(t),o=[P.x,P.y-t.mid*Z],A=show*P.colour;
          if(t.glow){const [x,y,r]=t.glow,R=r*Z,X=o[0]+x*Z,Y=o[1]+y*Z,m=g.createRadialGradient(X,Y,0,X,Y,R);m.addColorStop(0,c.glow(.45));m.addColorStop(1,c.glow(0));g.globalAlpha=A*(.8+.2*sin(s.t*7))*clamp((Y-end)/90);g.fillStyle=m;g.fillRect(X-R,Y-R,R*2,R*2)}
          // The gradient has to stay where it is, only the shape is moved.
          const M=new DOMMatrix([Z,0,0,Z,o[0]+1.7*Z,o[1]+1.7*Z]);g.fillStyle=tint(t.pale?c.shade:t.lamp?c.lamp:q);g.globalAlpha=A*.92;for(const f of t.fill){const z=new Path2D();z.addPath(f,M);g.fill(z)}
          // An idea has its word, the way it is written on the desk.
          if(t.name){
            const word=P.found[P.tint]?.word||t.name,size=clamp(5*P.R,11,22),below=t.mid<=6,y=o[1]+(below?max(0,t.low)*Z+size*1.6:min(0,t.top)*Z-size*.7);
            if(y<s.h-4){g.font=FONT.replace('$',size.toFixed(1));g.textAlign='center';g.textBaseline='alphabetic';g.fillStyle=tint(c.pen);g.globalAlpha=A*.8;g.fillText([...(word.length>10?t.name:word)].join(/[a-z]/i.test(word)?'':'\u200a'),P.x,y)}
          }
        }
        g.globalAlpha=show;g.strokeStyle=line;
        face(g,0,c,w);face(g,1,c,w);{const q=part&&speech();if(q)pen(g,thread().said,w*1.04,...q)}
        if(part){g.globalAlpha=show*(1-ease((P.taken-.35)/.65));pen(g,thread().line,w*1.04,part[0],part[1])}
        g.globalAlpha=1;sight=null;
      },
      test:{state:()=>P?{state:P.state,topic:P.now,said:[...P.said],faces:P.who.map(q=>q.k),found:P.found,x:P.x,y:P.y,k:P.k,R:P.R,colour:P.colour,w:P.w,h:P.h,mouths:[mouth(0),mouth(1)],ends:[thread().line[0],thread().line.at(-1)],round}:{state:'rest',round},
        // For pictures and tests: these two, now, about this.
        show(topic,{faces,turn=0}={}){meet(true);if(faces)faces.forEach((f,i)=>P.who[i].k=f);P.now=P.tint=topic;P.from=null;P.said=[topic];P.turn=turn;P.left=9;P.t=0;P.stay=99;P.who.forEach(q=>{q.shut=0;q.blink=9})},
        turn(k){P.stay=0;next();if(k){P.t=.9;P.fresh=true;say(k)}},end(){P.left=0;P.stay=.01;P.t=1}}
    };
  }

  // ---------- 线条马戏
  // One ring for the whole desk. A rope goes from the left pole to the right one, two swings
  // hang from the top, the floor is the lower edge. tall, wide: the size of an act on the floor.
  const ACTS={stand:[112,46],seal:[150,72],lift:[132,78],elephant:[126,80]},GROUND=Object.keys(ACTS);
  function circus(s){
    let M=null,acts=[],walker=null,flyer=null,bits=[],bag=[],hue=floor(rnd(9)),due=0,rest=.6,wait=1.2,full=false;
    function measure(){
      const W=s.w,H=s.h,small=H<230,kf=clamp(min(H*.272/128,W/330),.42,2.7),kr=clamp(small?H*.7/96:min(H*.18/92,W/430),.42,2.2),ka=clamp(min(H*.195/125,W/430),.4,1.9);
      const pole=max(48*kr+6,W*.045),rope=small?H-7:H*.695,gap=clamp(W*.1,80,190),two=W>=620,a=[W*(two?.345:.5),W*.655];
      // As wide as it takes to leave a gap for the flight.
      // The flight is over the middle of the desk: below the words there, if they leave room.
      const over=small?0:max(0,...alive(s).filter(v=>v.y<H*.2&&v.x<W*.6&&v.x+v.w>W*.4).map(v=>v.y+reach(v))),L=clamp(over<H*.42?(over+52+14*ka)*1.2:0,H*.29,H*.385);
      const angle=two?Math.asin(clamp((a[1]-a[0]-gap)/2/L,.12,.68)):clamp((W/2-40*ka)/(L+110*ka),.1,.42);
      return {W,H,small,kf,kr,ka,pole:[pole,W-pole],rope,sag:clamp(W*.024,5,H*.045),tie:9*kr,L,two,at:a,angle,turn:TAU/(2.5*sqrt(L/230)),fly:.62+.0022*gap};
    }
    // ---------- On the floor
    function enter(done){
      const {W,H,kf}=M,near=W>700?M.pole[0]+44*kf:46*kf;let best=null;
      if(!bag.length)bag=GROUND.slice().sort(()=>Math.random()-.5);
      const i=max(0,bag.findIndex(k=>!acts.some(a=>a.kind===k))),kind=bag[i],[tall,wide]=ACTS[kind],half=wide*kf;
      for(let x=max(half+4,near);x<=W-max(half+4,near)+1;x+=max(24,W/40)){
        if(acts.some(a=>abs(a.x-x)<half+ACTS[a.kind][1]*kf+10))continue;
        const q=written(s,x-half*.8,H-tall*.9*kf,x+half*.8,H)*2.4+rnd(.5);if(!best||q<best[0])best=[q,x];
      }
      if(!best&&acts.length)return false;
      bag.splice(i,1);acts.push({kind,x:best?best[1]:W/2,t:rnd(20),in:done?9:0,up:done?1:0,out:0,stay:rnd(36,66),cheer:0,cool:0,boost:0,dir:best&&best[1]>W/2?-1:1,hue:hue++});return true;
    }
    const many=()=>M.small?0:clamp(floor(M.W/(190*M.kf)),1,4);
    // ---------- On the rope: up one pole, over to the other side and down again. Or by wheel.
    const slack=(x,at)=>{const {pole:[l,r],rope,sag,tie}=M,u=clamp((x<at?(x-l)/max(1,at-l):(r-x)/max(1,r-at)));return rope-tie+(tie+sag*sin(PI*clamp((at-l)/(r-l),.06,.94)))*(1-(1-u)**1.35)};
    function begin(){
      const side=walker?1-walker.side:floor(rnd(2)),kind=walker?.kind==='walk'?'wheel':'walk';
      walker={kind,side,dir:side?-1:1,stage:kind==='walk'?'climb':'mount',x:M.pole[side],y:M.H-62*M.kr,up:0,out:0,t:rnd(9),trips:2,turn:1,roll:0,hop:0,cheer:0,cool:0,boost:0,hue:hue++,stop:rnd(5,9)};
      if(M.small)walker.stage='mount';
    }
    function rope(dt){
      const w=walker,{kr,pole,H}=M,[l,r]=pole;w.t+=dt;w.cool-=dt;w.cheer=max(0,w.cheer-dt);w.boost=to(w.boost,w.cheer>0?1:0,1-exp(-dt*4));
      const goal=w.dir>0?r:l,top=M.rope-M.tie+62*kr;
      if(w.stage==='climb'){w.up=min(1,w.up+dt/.9);w.y-=22*kr*(1+w.boost)*(.35+.65*abs(sin(w.t*2.3)))*dt;w.x=pole[w.side];if(w.y<=top){w.stage='mount';w.up=0}}
      else if(w.stage==='mount'){w.x=pole[w.side]+w.dir*16*kr;w.up+=dt/1.1;if(w.up>=1){w.up=1;w.stage='cross'}}
      else if(w.stage==='cross'){
        // Now and then a stop to find the balance.
        if(w.kind==='walk'){w.stop-=dt;if(w.stop<-2)w.stop=rnd(6,13)}
        const v=(w.kind==='walk'?w.stop<0&&w.cheer<=0?0:30:78)*kr*(1+w.boost*.7)*w.turn**2;w.pace=to(w.pace||0,v,1-exp(-dt*3));w.x+=w.dir*w.pace*dt;w.roll+=w.dir*w.pace*dt/(16*kr);
        if((goal-w.x)*w.dir<17*kr){
          if(w.kind==='walk'||--w.trips<=0){w.stage='leave';w.side=w.dir>0?1:0}
          else{w.dir*=-1;w.turn=-1}
        }
      }
      else if(w.stage==='leave'){w.up-=dt/.9;if(w.up<=0){w.up=0;if(w.kind==='walk'&&!M.small){w.stage='down';w.y=top}else w.stage='gone'}}
      else if(w.stage==='down'){w.up=min(1,w.up+dt/.6);w.x=pole[w.side];w.y+=26*kr*(.35+.65*abs(sin(w.t*2.3)))*dt;if(w.y>H-60*kr)w.stage='bow'}
      else if(w.stage==='bow'){w.up-=dt/.8;if(w.up<=0)w.stage='gone'}
      w.turn=to(w.turn,1,1-exp(-dt*7));w.hop=w.stage==='cross'&&w.kind==='walk'?w.boost*abs(sin(w.t*6))*15*kr:0;
    }
    // ---------- In the air. p: where each swing is on its way, 0 is as far to the other one as it goes.
    function air(dt){
      const f=flyer||={on:0,p:[PI,PI],free:0,u:1,count:0,flights:0,cheer:0,cool:0,up:0,hue:hue++,spin:1,next:2},w=M.turn;
      f.cool-=dt;f.cheer=max(0,f.cheer-dt);f.up=min(1,f.up+dt/1.4);
      if(!M.two){f.p[0]+=w*dt;f.on=0;f.free=0;return}
      const a=f.free?f.from:f.on,b=1-a;
      f.p[a]+=w*dt;
      // The empty one comes in time to be caught.
      const e=((f.p[b]-(f.p[a]-(f.free?w*f.u*M.fly:0)+(f.free?w*(f.u*M.fly):0)-w*M.fly))%TAU+TAU+PI)%TAU-PI;
      f.p[b]+=w*dt-(f.free?0:e*(1-exp(-dt*.9)));
      if(f.free){f.u+=dt/M.fly;if(f.u>=1){f.free=0;f.on=b;f.p[b]=0;f.count=0;f.flights++;f.next=f.cheer>0?1:2+floor(rnd(3))}}
      else if(f.p[a]>=TAU){f.p[a]-=TAU;f.count++;if(f.count>=f.next&&abs(e)<.16&&f.up>=1){f.free=1;f.from=a;f.u=0;f.spin=f.cheer>0?2:1;f.p[b]=-w*M.fly;if(f.spin>1)burst(...hands(a),14)}}
    }
    const lean=i=>(i?-1:1)*M.angle*cos(flyer.p[i])*(M.two?1:1),hands=i=>[M.at[i]+sin(lean(i))*M.L,cos(lean(i))*M.L];
    // Where the flyer is: the middle of the body and how it is turned.
    function body(){
      const f=flyer,k=M.ka,on=i=>{const [x,y]=hands(i),r=-lean(i)*1.18+.07*sin(f.p[i]*2);return [x-sin(r)*62*k,y+cos(r)*62*k,r]};
      if(!f.free)return [...on(f.on),0];
      const f0=f.p[1-f.from];f.p[1-f.from]=0;const b=on(1-f.from);f.p[1-f.from]=f0;const p0=f.p[f.from];f.p[f.from]=0;const a=on(f.from);f.p[f.from]=p0;
      const u=f.u,d=f.from?-1:1;return [lerp(a[0],b[0],u),lerp(a[1],b[1],u)-4*24*k*u*(1-u),lerp(a[2],b[2]+d*TAU*f.spin,ease(u)*.5+u*.5),sin(PI*u)**.55];
    }
    function burst(x,y,n,up=150){for(let i=0;i<n&&bits.length<110;i++)bits.push({x,y,vx:rnd(-90,90),vy:-rnd(up*.4,up),r:rnd(TAU),w:rnd(-7,7),z:rnd(3,6),c:floor(rnd(9)),life:0})}
    function stay(a,dt){
      a.t+=dt;a.in+=dt;a.cool-=dt;a.cheer=max(0,a.cheer-dt);a.boost=to(a.boost,a.cheer>0?1:0,1-exp(-dt*4));
      if(!a.out&&a.in>a.stay)a.out=.001;
      if(a.out){a.out+=dt/1.1;a.up=1-ease(a.out)}else a.up=spring(a.in/1.5);
      if(a.kind==='elephant'&&a.cheer>1.1&&(a.puff=(a.puff||0)-dt)<0){a.puff=.06;burst(a.x+62*M.kf*a.dir,M.H-108*M.kf,3,230)}
    }

    // ---------- Drawing. Everything is worked out in the places of the desk, so that the ink can
    // change where the words end.
    let G=null,I=null,C=null,A=1;
    const place=(p,x,y,k,{flip=1,squash=1,rot=0,mx=0,my=0}={})=>{const a=cos(rot),b=sin(rot);return p.map(([u,v])=>{const X=(u-mx)*k*flip,Y=(v-my)*k*squash;return [x+X*a-Y*b,y+X*b+Y*a]})};
    function patch(name,n,x,y,k,{flip=1,squash=1,rot=0,mx=0,my=0}={}){
      if(I.full)return;
      const d=1.9*k,m=new DOMMatrix().translateSelf(x+d*cos(rot),y+d).rotateSelf(rot*180/PI).scaleSelf(k*flip,k*squash).translateSelf(-mx,-my),q=new Path2D();q.addPath(K.dress(name),m);
      G.globalAlpha=A*.92;G.fillStyle=I.tint(C.patch[n%C.patch.length]);G.fill(q);G.globalAlpha=A;
    }
    function ball(x,y,r,n,turn){
      if(!I.full){G.fillStyle=I.tint(C.patch[n%C.patch.length]);G.beginPath();G.arc(x+r*.2,y+r*.2,r,0,TAU);G.fill()}
      G.lineWidth=C.wide*.85;G.beginPath();G.arc(x,y,r,0,TAU);G.stroke();if(turn){G.beginPath();G.ellipse(x,y,r*.4,r,turn,0,TAU);G.stroke()}
    }
    const mix=(a,b,u)=>K.mix(K.act(a),K.act(b),u),wide=k=>clamp(1.2*k,1.7,3);
    function onFloor(a){
      const k=M.kf,B=M.H-1.6,x=a.x,t=a.t,d=a.dir,up=max(.001,a.up),o={flip:d,squash:up};C.wide=wide(k);
      if(a.kind==='stand'){const u=(sin(t*(1.6+3*a.boost))+1)/2,q={...o,rot:sin(t*1.9)*.02};patch('stand',a.hue,x,B,k,q);pen(G,place(mix('stand','stand2',u),x,B,k,q),C.wide)}
      else if(a.kind==='seal'){const j=abs(sin(t*1.75)),high=(26+58*a.boost)*j,q={flip:d,squash:up*(1-.025*(1-j))};patch('seal',a.hue,x,B,k,q);pen(G,place(K.act('seal'),x,B,k,q),C.wide);if(up>.7)ball(x+d*(19+sin(t*1.75)*1.5)*k,B-(81+high)*k,10.5*k,a.hue+2,t*2*d)}
      else if(a.kind==='lift'){const u=a.cheer>0?1:clamp(sin(t*.8)*1.7+.5),q={squash:up},y=B-(u>.9?abs(sin(t*21))*.6:0);patch('lift',a.hue,x,y,k,q);pen(G,place(mix('lift','lift2',ease(u)),x,y,k,q),C.wide)}
      else{const u=a.cheer>0?0:(sin(t*1.3)+1)/2;patch('tub',a.hue+1,x,B,k,o);patch('elephant',a.hue,x,B,k,o);pen(G,place(mix('elephant','elephant2',u),x,B,k,o),C.wide);if(up>.7){G.fillStyle=G.strokeStyle;G.beginPath();G.arc(x+d*31*k,B-88*k,1.7*k,0,TAU);G.fill()}}
    }
    const ARM=K.walk('-15,-20 -8,-13 -5,-19 -1,-33');
    function onRope(){
      const {pole,rope,tie,kr:k,H,W}=M,w=walker,over=w&&(w.stage==='mount'||w.stage==='cross'||w.stage==='leave'),at=over?w.x:W/2,l=pole[0],r=pole[1],q=[];C.wide=wide(k);
      // The rope is tight when nobody is on it.
      const y=x=>over?lerp(rope-tie,slack(x,at),max(.35,w.up)):rope-tie+M.sag*.55*sin(PI*(x-l)/(r-l)),n=ceil((r-l)/14);for(let i=0;i<=n;i++){const x=lerp(l,r,i/n);q.push([x,y(x)])}
      pen(G,q,C.wide*.95);
      if(!M.small)for(const [i,x] of pole.entries()){const busy=w&&(w.stage==='climb'||w.stage==='down'||w.stage==='bow')&&w.side===i,top=rope-tie-12*k;
        if(busy){if(w.y-119*k>top)seg(G,x,top,x,w.y-119*k,C.wide);if(w.y+119*k<H)seg(G,x,w.y+119*k,x,H,C.wide)}else seg(G,x,top,x,H,C.wide);
        seg(G,x-11*k,rope-tie,x+11*k,rope-tie,C.wide);ball(x,top-3.6*k,3.6*k,i+1,0)}
      if(!w||w.stage==='gone')return;
      const up=max(.001,w.up),t=w.t;
      if(over){
        const Y=y(w.x)-w.hop,f=w.dir*(w.turn<0?min(-.12,w.turn):max(.12,w.turn));
        if(w.kind==='walk'){const o={flip:f,squash:up,rot:sin(t*2.6)*.05};patch('rope',w.hue,w.x,Y,k,o);pen(G,place(mix('rope','rope2',(sin(t*2.6)+1)/2),w.x,Y,k,o),C.wide)}
        else{
          const o={flip:f,squash:up,rot:sin(t*3.1)*.03};patch('uni',w.hue,w.x,Y,k,o);pen(G,place(K.act('uni'),w.x,Y,k,o),C.wide,.12,.88);
          if(up>.7){for(let i=0;i<5;i++){const b=w.roll+i*TAU/5;seg(G,w.x,Y-16*k,w.x+cos(b)*15.5*k*abs(f),Y-16*k+sin(b)*15.5*k,1.1)}
            const high=18+18*w.boost;for(let i=0;i<3;i++){const u=(t*(.86+.2*w.boost)+i/3)%1;ball(w.x+f*(25+sin(u*TAU)*13)*k,Y-(106+high*(1-cos(u*TAU))*.5+sin(u*TAU)*3)*k,4.4*k,w.hue+1+i,0)}}
        }
      }else{
        const u=(1-cos(t*4.6))/2,o={flip:w.side?-1:1},a=A;A*=w.stage==='climb'||w.stage==='bow'?ease(up):1;G.globalAlpha=A;patch('climb',w.hue,w.x,w.y,k,o);
        // The pole ends above the rope.
        pen(G,place(mix('climb','climb2',u),w.x,w.y,k,o).filter(p=>p[1]<H&&p[1]>rope-tie-12*k),C.wide);pen(G,place(ARM,w.x,w.y,k,o),C.wide);A=a;G.globalAlpha=A;
      }
    }
    function inAir(){
      const f=flyer;if(!f)return;const k=M.ka,B=46*k;C.wide=wide(k);
      for(const i of M.two?[0,1]:[0]){const a=lean(i),[x,y]=hands(i),q=B*cos(a),z=-B*sin(a);for(const d of [-1,1])seg(G,M.at[i]+d*B,0,x+d*q,y+d*z,1.3);seg(G,x-q*1.14,y-z*1.14,x+q*1.14,y+z*1.14,C.wide*1.3)}
      const [x,y,rot,roll]=body(),up=ease(f.up),d=f.free?f.from?-1:1:f.on?-1:1,o={rot,my:62,squash:up,flip:d};
      if(roll<.55)patch('hang',f.hue,x,y,k,o);
      pen(G,place(roll?mix('hang','tuck',min(1,roll*1.15)):K.act('hang'),x,y,k,o),C.wide,f.free?.042:.02,f.free?.958:.98);
    }
    const spots=()=>[...acts.filter(a=>!a.out&&a.in>1.2).map(a=>[a,a.x,M.H-56*M.kf,56*M.kf,66*M.kf]),...(walker&&walker.stage!=='gone'&&walker.stage!=='bow'?[[walker,walker.x,walker.stage==='climb'||walker.stage==='down'?walker.y:M.rope-50*M.kr,50*M.kr,60*M.kr]]:[]),...(flyer&&!M.small?[[flyer,...body().slice(0,2),50*M.ka,70*M.ka]]:[])];
    function fill(done){M=measure();acts=[];walker=null;flyer=null;const n=many();for(let i=0;i<n;i++)if(!enter(done))break;if(done){begin();Object.assign(walker,{stage:'cross',up:1,x:lerp(M.pole[0],M.pole[1],rnd(.3,.7))});if(!M.small){air(.01);flyer.up=1}}}
    return {paint(v){paint(v)},
      begin(part){full=part>.4;if(full&&s.w)fill(true)},
      size(){const was=M;M=measure();if(!was)return;
        // Everybody keeps their share of the desk.
        for(const a of acts)a.x*=M.W/was.W;if(walker){walker.x=lerp(M.pole[0],M.pole[1],clamp((walker.x-was.pole[0])/max(1,was.pole[1]-was.pole[0])));walker.y*=M.H/was.H}if(flyer&&!M.two){flyer.free=0;flyer.on=0}while(acts.length>max(0,many()))acts.pop()},
      // More panes: the words are known now.
      layout(){if(full&&s.w)fill(true)},
      point(x,y){
        if(!M||s.life<1)return;
        for(const [a,X,Y,w,h] of spots())if(a.cool<=0&&abs(x-X)<w&&abs(y-Y)<h){a.cheer=2.2;a.cool=3.4;if(a===walker)a.stop=max(a.stop,3);if(a===flyer)a.next=1;burst(X,Y-h*.7,14)}
      },
      stir(){},
      step(dt){
        if(!s.w)return;if(!M)M=measure();full=false;
        for(const a of acts)stay(a,dt);acts=acts.filter(a=>a.out<1);
        if((due-=dt)<=0){due=.4;if(!M.small){const m=measure();M.goal=abs(m.L-(M.goal??M.L))>12?m.L:M.goal??M.L}if(acts.length<many()&&(rest-=.4)<=0){enter(false);rest=rnd(.8,2)}
          // Whoever stands behind words now makes room for another place.
          for(const a of acts)if(!a.out&&a.in>3&&written(s,a.x-ACTS[a.kind][1]*M.kf*.7,M.H-100*M.kf,a.x+ACTS[a.kind][1]*M.kf*.7,M.H)>.7&&alive(s).some(v=>v.h-reach(v)>110*M.kf&&v.y+v.h>M.H-20&&v.w>150*M.kf))a.out=.001}
        if(walker&&walker.stage==='gone'){walker.stage='gone';if((wait-=dt)<0){begin();wait=rnd(2.5,5)}}
        else if(!walker){if((wait-=dt)<0){begin();wait=rnd(2.5,5)}}
        else rope(dt);
        if(M.goal!==undefined&&!flyer?.free&&abs(M.goal-M.L)>.5){M.L=to(M.L,M.goal,1-exp(-dt*.8));const d=M.at[1]-M.at[0]-clamp(M.W*.1,80,190);if(M.two)M.angle=Math.asin(clamp(d/2/M.L,.12,.68))}
        if(!M.small)air(dt);else flyer=null;
        for(const b of bits){b.life+=dt;b.vy+=200*dt;b.vx*=exp(-.9*dt);b.vy=min(b.vy,82);b.x+=(b.vx+sin(b.life*5+b.r)*16)*dt;b.y+=b.vy*dt;b.r+=b.w*dt}
        bits=bits.filter(b=>b.life<5&&b.y<M.H-2);
      },
      draw(g,v){
        if(!M)return;
        C=tones(v);G=g;I=inks(g,v,C);A=ease(v.life/1.4);sight=[v.x-8,v.y-8,v.x+v.w+8,v.y+v.h+8];
        g.lineCap=g.lineJoin='round';g.globalAlpha=A;g.strokeStyle=I.line;
        const sees=(x,w)=>x+w>v.x&&x-w<v.x+v.w;
        if(acts.length&&v.y+v.h>M.H-6){g.globalAlpha=A*min(1,max(...acts.map(a=>a.up))*1.5);seg(g,v.x,M.H-1.6,v.x+v.w,M.H-1.6,wide(M.kf));g.globalAlpha=A}
        onRope();inAir();for(const a of acts)if(sees(a.x,ACTS[a.kind][1]*M.kf*1.3))onFloor(a);
        for(const b of bits)if(b.y>I.end&&within(b,v)){g.globalAlpha=A*clamp((5-b.life)*1.5)*clamp((b.y-I.end)/40);g.fillStyle=C.patch[b.c%C.patch.length];g.save();g.translate(b.x,b.y);g.rotate(b.r);g.fillRect(-b.z/2,-b.z*.3,b.z,b.z*.6);g.restore()}
        g.globalAlpha=1;sight=null;G=I=C=null;
      },
      test:{state:()=>({ring:M&&{...M},acts:acts.map(a=>({kind:a.kind,x:a.x,up:a.up,out:a.out,cheer:a.cheer})),walker:walker&&{kind:walker.kind,stage:walker.stage,x:walker.x,y:walker.y,side:walker.side,up:walker.up},flyer:flyer&&{on:flyer.on,free:flyer.free,u:flyer.u,flights:flyer.flights,at:body()},spots:spots().map(q=>q.slice(1,3)),bits:bits.length}),
        // For pictures and tests: who is on the floor, and on the rope.
        cast(list,high){acts=[];for(const [kind,at,dir=1] of list)acts.push({kind,x:at*M.W,t:rnd(20),in:9,up:1,out:0,stay:99,cheer:0,cool:0,boost:0,dir,hue:hue++});if(high){walker=null;begin();Object.assign(walker,{stage:'cross',up:1},high);walker.x=(high.at||.5)*M.W}},
        jump(u){const f=flyer;f.p[f.on]=0;f.from=f.on;f.free=1;f.u=u;f.p[1-f.on]=M.turn*M.fly*(u-1);f.p[f.on]=M.turn*M.fly*u}}
    };
  }
  const within=(b,v)=>b.x>v.x-6&&b.x<v.x+v.w+6&&b.y>v.y-6&&b.y<v.y+v.h+6;
  set(talk,33);set(circus,33);
  window.deskSeason.add({talk,circus});
})();
