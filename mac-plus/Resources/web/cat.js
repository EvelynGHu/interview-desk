// The cat of 深度. In one pane it lives at a window: it looks out, washes, sleeps, and
// sometimes goes after a bird. If several panes are its home, it walks along their lower
// edges, jumps from one to the next, plays and naps. Or it only sleeps: then it looks for
// a quiet corner, and the longer it lies there, the more room it takes. It is drawn on one
// canvas over the panes that never takes the pointer. Everything is slow, and most of the
// time it rests.
(()=>{
  'use strict';
  const {TAU,rnd,pick,clamp,ease,near,still}=window.deskSeason.kit;
  const lerp=(a,b,t)=>a+(b-a)*t;

  // ---------- Drawing. The cat is made of thick round strokes: first all of them in the
  // colour of the outline and a little wider, then in the colour of the fur. So the limbs
  // can move freely and it still has one clean outline. Its origin is the ground below the
  // middle of the body, and it looks to the right.
  const poses={
    // hip, shoulder, arch of the back, head, tilt, face (1 profile, 0 towards us),
    // front paws, hind paws, tail: direction at the root and two bends, eyes (1 open)
    stand:{hx:-15,hy:-19,sx:12,sy:-20,arch:1,fat:18.6,cx:22,cy:-31,tilt:0,face:1,f1x:14,f1y:0,f2x:9,f2y:0,b1x:-13,b1y:0,b2x:-18,b2y:0,t0:-2.3,t1:-.45,t2:.8,eye:1,haunch:0,ear:0},
    sit:{hx:-8,hy:-10.5,sx:5,sy:-24,arch:-1,fat:18.6,cx:10,cy:-38,tilt:0,face:.55,f1x:9.5,f1y:0,f2x:12,f2y:0,b1x:4,b1y:0,b2x:0,b2y:0,t0:-3.05,t1:.5,t2:.9,eye:1,haunch:1,ear:0},
    loaf:{hx:-10,hy:-11.500,sx:8,sy:-12,arch:3,fat:21.500,cx:16,cy:-23,tilt:.05,face:.5,f1x:13,f1y:-1.5,f2x:9,f2y:-1.5,b1x:-3,b1y:-1,b2x:-8,b2y:-1,t0:-3.5,t1:-.32,t2:-.2,eye:.35,haunch:.75,ear:0},
    crouch:{hx:-13,hy:-14,sx:10,sy:-10.500,arch:1.5,fat:18.6,cx:21,cy:-14.500,tilt:.12,face:1,f1x:18,f1y:0,f2x:13,f2y:0,b1x:-8,b1y:0,b2x:-13,b2y:0,t0:-3.25,t1:.1,t2:.35,eye:1,haunch:.8,ear:-.25},
    stretch:{hx:-12,hy:-22,sx:9,sy:-9.500,arch:-4,fat:18,cx:20,cy:-12,tilt:-.1,face:.8,f1x:30,f1y:0,f2x:26,f2y:0,b1x:-11,b1y:0,b2x:-16,b2y:0,t0:-1.9,t1:-.3,t2:-.5,eye:.1,haunch:0,ear:-.2},
    leap:{hx:-17,hy:-17,sx:13,sy:-21,arch:-1,fat:17.5,cx:24,cy:-29,tilt:-.1,face:1,f1x:30,f1y:-17,f2x:27,f2y:-13,b1x:-31,b1y:-9,b2x:-33,b2y:-4,t0:-3.0,t1:.1,t2:-.2,eye:1,haunch:0,ear:-.3},
    pat:{hx:-9,hy:-10.500,sx:6,sy:-22,arch:-1,fat:18.6,cx:13,cy:-34,tilt:.2,face:1,f1x:22,f1y:-12,f2x:10.5,f2y:0,b1x:3,b1y:0,b2x:0,b2y:0,t0:-3.05,t1:.5,t2:.8,eye:1,haunch:1,ear:0},
    wash:{hx:-8,hy:-10.500,sx:5,sy:-23,arch:-2,fat:18.6,cx:12,cy:-33,tilt:.5,face:.5,f1x:17,f1y:-25,f2x:10,f2y:0,b1x:4,b1y:0,b2x:0,b2y:0,t0:-3.05,t1:.5,t2:.9,eye:0,haunch:1,ear:-.1},
    climb:{hx:-3,hy:-13,sx:7,sy:-34,arch:-2,fat:18,cx:8,cy:-46,tilt:-.45,face:1,f1x:19,f1y:-50,f2x:19,f2y:-42,b1x:3,b1y:0,b2x:-2,b2y:0,t0:-3.5,t1:.2,t2:.5,eye:1,haunch:.45,ear:-.1},
    nod:{hx:-10,hy:-11,sx:8,sy:-11.500,arch:3,fat:21.500,cx:16.500,cy:-19.500,tilt:.22,face:.5,f1x:13,f1y:-1.5,f2x:9,f2y:-1.5,b1x:-3,b1y:-1,b2x:-8,b2y:-1,t0:-3.5,t1:-.32,t2:-.2,eye:0,haunch:.75,ear:-.05},
    run:{hx:-17,hy:-17,sx:12,sy:-18.500,arch:.5,fat:18,cx:24,cy:-27.500,tilt:.04,face:1,f1x:16,f1y:0,f2x:11,f2y:0,b1x:-14,b1y:0,b2x:-19,b2y:0,t0:-2.75,t1:-.12,t2:.25,eye:1,haunch:0,ear:-.15},
    reach:{hx:-5,hy:-13,sx:4,sy:-35,arch:-2,fat:18,cx:8,cy:-47,tilt:-.5,face:.85,f1x:19,f1y:-60,f2x:12,f2y:-54,b1x:2,b1y:0,b2x:-4,b2y:0,t0:-3.4,t1:.15,t2:.4,eye:1,haunch:.45,ear:-.1},
    hold:{hx:-13,hy:-14.500,sx:9,sy:-11,arch:1.5,fat:18.6,cx:18,cy:-17.500,tilt:.18,face:.8,f1x:24,f1y:-1,f2x:20.500,f2y:-1,b1x:-8,b1y:0,b2x:-13,b2y:0,t0:-2.6,t1:-.3,t2:.6,eye:1,haunch:.8,ear:0},
    cello:{hx:-7,hy:-9.500,sx:3,sy:-19,arch:-2.500,fat:18.6,cx:9,cy:-21.500,tilt:.85,face:.6,f1x:9,f1y:0,f2x:12,f2y:0,b1x:15,b1y:-37,b2x:4,b2y:0,t0:-3.05,t1:.5,t2:.9,eye:0,haunch:1,ear:-.1},
    side:{hx:-8,hy:-10.500,sx:5,sy:-22,arch:-1,fat:18.6,cx:-4,cy:-27.500,tilt:-.6,face:-.7,f1x:9.500,f1y:0,f2x:12,f2y:0,b1x:4,b1y:0,b2x:0,b2y:0,t0:-3.05,t1:.5,t2:.9,eye:0,haunch:1,ear:-.1},
    strut:{hx:-14,hy:-19.500,sx:11,sy:-21.500,arch:-.5,fat:18.6,cx:19.500,cy:-35.500,tilt:-.26,face:.95,f1x:14,f1y:0,f2x:9,f2y:0,b1x:-13,b1y:0,b2x:-18,b2y:0,t0:-2.05,t1:.12,t2:.95,eye:0,haunch:0,ear:.05},
    pride:{hx:-8,hy:-10.500,sx:5,sy:-25,arch:-1.5,fat:18.6,cx:10,cy:-40,tilt:-.22,face:.6,f1x:9.500,f1y:0,f2x:12,f2y:0,b1x:4,b1y:0,b2x:0,b2y:0,t0:-3.05,t1:.5,t2:.9,eye:0,haunch:1,ear:.05},
    sprawl:{hx:-13,hy:-8.500,sx:11,sy:-8.500,arch:.5,fat:17.5,cx:22,cy:-9,tilt:.45,face:.45,f1x:31,f1y:-2,f2x:28,f2y:-1,b1x:3,b1y:-1.5,b2x:-2,b2y:-1,t0:-3.2,t1:-.2,t2:-.35,eye:0,haunch:.8,ear:0}
  };
  const keys=Object.keys(poses.stand);
  const coat={line:'#51434a',fur:'#fffdf7',shade:'#eee4d8',patch:'#eba65c',deep:'#dc8f45',pink:'#e79a94'};
  const dusk={line:'#2a2428',fur:'#d8d0c5',shade:'#bfb5a9',patch:'#c98a4a',deep:'#b57839',pink:'#c98781'};
  function tint(dim){
    if(dim<=0)return coat;if(dim>=1)return dusk;
    const hex=(a,b)=>'#'+[1,3,5].map(i=>Math.round(lerp(parseInt(a.slice(i,i+2),16),parseInt(b.slice(i,i+2),16),dim)).toString(16).padStart(2,'0')).join('');
    return Object.fromEntries(Object.keys(coat).map(k=>[k,hex(coat[k],dusk[k])]));
  }
  const O=1.35; // half the difference between fur and outline
  function inked(g,c,parts){
    g.lineCap=g.lineJoin='round';
    g.strokeStyle=c.line;g.fillStyle=c.line;
    for(const p of parts){if(p.w){g.lineWidth=p.w+O*2;g.stroke(p.path)}else{g.lineWidth=O*2;g.fill(p.path);g.stroke(p.path)}}
    for(const p of parts){if(p.w){g.strokeStyle=p.c;g.lineWidth=p.w;g.stroke(p.path)}else{g.fillStyle=p.c;g.fill(p.path)}}
  }
  function limb(x0,y0,x1,y1,bend,paw=true){
    const path=new Path2D(),mx=(x0+x1)/2+bend,my=(y0+y1)/2;
    path.moveTo(x0,y0);path.quadraticCurveTo(mx,my,x1,y1-2.6);
    if(paw)path.lineTo(x1+2.2,y1-2.6);
    return path;
  }
  function earPath(x,y,a,k=1){
    const path=new Path2D(),c=Math.cos(a),s=Math.sin(a),at=(u,v)=>[x+(u*c-v*s)*k,y+(u*s+v*c)*k];
    path.moveTo(...at(-4.4,1.5));path.quadraticCurveTo(...at(-3.2,-5),...at(-.4,-7.6));path.quadraticCurveTo(...at(3.4,-4.5),...at(4.4,1.5));path.closePath();
    return path;
  }
  // The last part of the tail is a little darker.
  function tip(g,c,points,w){
    g.save();g.lineCap=g.lineJoin='round';g.strokeStyle=c.deep;g.lineWidth=w;g.beginPath();points.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.stroke();g.restore();
  }
  // `look` moves the head and eyes: x and y between -1 and 1.
  function headOf(g,c,cx,cy,tilt,face,flat,open,look,twitch=0,mood=''){
    const fx=face*4.300,co=Math.cos(tilt),si=Math.sin(tilt);
    const head=new Path2D();head.ellipse(cx,cy,11.4,9.9,tilt,0,TAU);
    const muzzle=new Path2D();muzzle.ellipse(cx+fx*1.32*co-3.2*si,cy+3.2*co+fx*1.32*si,5.6+Math.abs(face)*.6,4.2,tilt,0,TAU);
    const ear=(d,k=1,drop=0)=>{const a=tilt+d*.44-face*.16+flat*d*.7+(d>0?twitch*.35:0),b=tilt+d*.62-face*.14;return earPath(cx+Math.sin(b)*9.4,cy-Math.cos(b)*8.1-drop,a,k)};
    inked(g,c,[{path:ear(-1),c:c.patch},{path:ear(1),c:c.fur},{path:head,c:c.fur},{path:muzzle,c:c.fur}]);
    g.save();g.clip(head);g.fillStyle=c.patch;g.beginPath();g.ellipse(cx-7.5-fx*.35,cy-6.5,9.2,8.4,tilt-.35,0,TAU);g.fill();g.restore();
    g.fillStyle=c.patch;g.fill(ear(-1));
    g.save();g.globalAlpha*=.8;g.fillStyle=c.pink;if(face<.75)g.fill(ear(-1,.46,.2));g.fill(ear(1,.46,.2));g.restore();
    features(g,c,cx,cy,tilt,face,open,look,mood);
  }
  function cat(g,p,{c=coat,sway=0,look={x:0,y:0},blink=0,breath=0,purr=0,twitch=0,mood='',prey='',t=0}={}){
    const up=breath*.5,hx=p.hx,hy=p.hy-up*.4,sx=p.sx,sy=p.sy-up,cx=p.cx+look.x*1.4,cy=p.cy-up+look.y*1.2;
    const bx=(hx+sx)/2-(hy-sy)*.12,by=(hy+sy)/2-p.arch*1.6,spine=new Path2D();spine.moveTo(hx,hy);spine.quadraticCurveTo(bx,by,sx,sy);
    const far=[{path:limb(sx,sy+3,p.f2x,p.f2y,-1.2),w:5.2,c:c.shade}];
    if(p.haunch<.6)far.unshift({path:limb(hx+2,hy+3,p.b2x,p.b2y,3*(1-p.haunch)),w:5.6,c:c.shade});
    inked(g,c,far);
    const tail=[[hx-7,hy-2]];
    for(let i=0,a=p.t0+sway*.3,[x,y]=tail[0];i<9;i++){a+=(i<4.5?p.t1:p.t2)*.42+sway*.13*i/9;x+=Math.cos(a)*4.1;y=Math.min(y+Math.sin(a)*4.1,-2.4);tail.push([x,y])}
    const along=new Path2D(),neck=new Path2D();tail.forEach(([x,y],i)=>i?along.lineTo(x,y):along.moveTo(x,y));
    neck.moveTo(sx,sy);neck.lineTo(lerp(sx,cx,.72),lerp(sy,cy,.72));
    const parts=[{path:along,w:5.4,c:c.patch},{path:spine,w:p.fat,c:c.fur},{path:neck,w:12.5,c:c.fur}];
    if(p.haunch>.05){const haunch=new Path2D();haunch.ellipse(hx+1.5,hy+2,9.6,9.2,0,0,TAU);parts.push({path:haunch,c:c.fur})}
    parts.push({path:limb(hx+(p.haunch>.5?6:1),hy+(p.haunch>.5?7:4),p.b1x,p.b1y,3.2*(1-p.haunch)),w:6,c:c.fur},{path:limb(sx+1,sy+4,p.f1x,p.f1y,-1.2),w:5.6,c:c.fur});
    inked(g,c,parts);
    tip(g,c,tail.slice(-3),5.4);
    // a patch on the back
    const at=(t,o)=>{const u=1-t,x=u*u*hx+2*u*t*bx+t*t*sx,y=u*u*hy+2*u*t*by+t*t*sy,dx=2*u*(bx-hx)+2*t*(sx-bx),dy=2*u*(by-hy)+2*t*(sy-by),m=Math.hypot(dx,dy)||1;return [x+dy/m*o,y-dx/m*o]};
    g.fillStyle=c.patch;
    for(const [t,r] of [[-.02,3.4],[.1,4.6],[.22,5.4],[.34,5.4],[.46,4.7],[.56,3.5]]){const [x,y]=at(t,p.fat/2-r+.05);g.beginPath();g.arc(x,y,r,0,TAU);g.fill()}
    if(p.haunch>.05){g.save();g.globalAlpha*=p.haunch*.5;g.strokeStyle=c.line;g.lineWidth=1.1;g.lineCap='round';g.beginPath();g.arc(hx+1.5,hy+2,9,-1.15,.62);g.stroke();g.restore()}
    headOf(g,c,cx,cy,p.tilt+look.y*.12,clamp(p.face+look.x*.3*(1-p.face),-1,1),p.ear,Math.min(p.eye,1-blink)*(1-purr),look,twitch,mood);
    if(prey){
      // Across its mouth, and it hangs down a little.
      const f=clamp(p.face+look.x*.3*(1-p.face),-1,1),a=p.tilt+look.y*.12,mx=f*8.4,my=6.7;
      g.save();g.translate(cx+Math.cos(a)*mx-Math.sin(a)*my,cy+Math.sin(a)*mx+Math.cos(a)*my);g.rotate(a*.5+.12);g.scale(.86,.86);catches[prey](g,c,t,true);g.restore();
    }
  }
  function features(g,c,cx,cy,tilt,face,open,look,mood=''){
    g.save();g.translate(cx,cy);g.rotate(tilt);g.lineCap='round';
    const fx=face*4.300;
    for(const d of [-1,1]){
      const x=fx+d*4.300*(1-Math.abs(face)*.34)+look.x*.9;
      if(face>.62&&d<0||face<-.62&&d>0)continue;
      g.strokeStyle=g.fillStyle=c.line;
      if(mood==='hiss'){g.fillStyle='#fff';g.beginPath();g.ellipse(x,-1.400,2.700,2.900,0,0,TAU);g.fill();g.lineWidth=1;g.stroke();g.fillStyle=c.line;g.beginPath();g.ellipse(x+.3,-1.300,1.300,1.900,0,0,TAU);g.fill();g.lineWidth=1.200;g.beginPath();g.moveTo(x-d*3.200,-5.600);g.lineTo(x+d*-.2+(d<0?1.800:-1.800),-4);g.stroke()}
      else if(mood==='glad'){g.lineWidth=1.250;g.beginPath();g.arc(x,.2,2.100,Math.PI+.4,-.4);g.stroke()}
      else if(open>.3){g.beginPath();g.ellipse(x,-.9+look.y*.6,1.35,1.75*Math.min(1,open*1.1),0,0,TAU);g.fill();g.fillStyle='#ffffffcc';g.beginPath();g.arc(x+.45,-1.55+look.y*.6,.45,0,TAU);g.fill()}
      else{g.lineWidth=1.15;g.beginPath();g.arc(x,-1.6,1.9,.35,Math.PI-.35);g.stroke()}
    }
    const nx=fx*1.62;
    g.fillStyle=c.pink;g.beginPath();g.moveTo(nx-1.35,1.7);g.lineTo(nx+1.35,1.7);g.quadraticCurveTo(nx+.6,3.1,nx,3.2);g.quadraticCurveTo(nx-.6,3.1,nx-1.35,1.7);g.fill();
    if(mood==='hiss'){
      g.fillStyle='#9c4b4b';g.strokeStyle=c.line;g.lineWidth=.9;g.beginPath();g.ellipse(nx-.2,5.600,2.700,2.300,0,0,TAU);g.fill();g.stroke();
      g.fillStyle='#fff';for(const d of [-1,1]){g.beginPath();g.moveTo(nx-.2+d*2.100-.6,4.100);g.lineTo(nx-.2+d*2.100+.6,4.100);g.lineTo(nx-.2+d*1.900,5.900);g.closePath();g.fill()}
    }else{
    g.strokeStyle=c.line;g.lineWidth=.9;g.beginPath();g.moveTo(nx,3.2);g.quadraticCurveTo(nx-.3,4.900,nx-2.100,4.700);if(face<.8){g.moveTo(nx,3.2);g.quadraticCurveTo(nx+.3,4.900,nx+2.100,4.700)}g.stroke();
    }
    g.globalAlpha*=.45;g.lineWidth=.7;g.beginPath();
    for(const d of [-1,1]){if(face>.7&&d<0)continue;for(const [a,b] of [[1.2,.5],[3,2.6]]){g.moveTo(nx+d*3.400,a+1.2);g.lineTo(nx+d*9.400,b+(b>1?1.2:-1))}}
    g.stroke();g.restore();
  }
  // Asleep, rolled up. `k` is the breath from 0 to 1.
  function curled(g,c,k,twitch=0){
    const body=new Path2D(),h=13.2+k*.9;
    body.moveTo(-20,-6);body.bezierCurveTo(-22,-h-7,-8,-h*1.86,3,-h*1.8);body.bezierCurveTo(16,-h*1.76,23,-h*.9,21,-5.500);body.bezierCurveTo(19.500,-1,10,-.8,0,-.8);body.bezierCurveTo(-10,-.8,-19,-.8,-20,-6);body.closePath();
    const head=new Path2D();head.ellipse(11.500,-8.8-k*.25,10.6,8.4,.3,0,TAU);
    const e1=earPath(5.4,-15.800-k*.3,-.5,.95),e2=earPath(16.400,-14.300-k*.3,.72+twitch*.4,.9),tail=new Path2D();
    tail.moveTo(-17.500,-7);tail.bezierCurveTo(-15,-1.500,-4,-2.6,3,-3.300);tail.quadraticCurveTo(7,-3.7,9.500,-2.8);
    inked(g,c,[{path:body,c:c.fur}]);
    g.save();g.clip(body);g.fillStyle=c.patch;g.beginPath();g.ellipse(-9,-22-k,13,11,-.3,0,TAU);g.fill();g.restore();
    inked(g,c,[{path:e1,c:c.patch},{path:e2,c:c.fur},{path:head,c:c.fur}]);
    g.save();g.clip(head);g.fillStyle=c.patch;g.beginPath();g.ellipse(4.5,-15.500,8,6.6,-.2,0,TAU);g.fill();g.restore();g.fillStyle=c.patch;g.fill(e1);
    g.save();g.globalAlpha*=.8;g.fillStyle=c.pink;g.fill(earPath(16.600,-14.300-k*.3,.72+twitch*.4,.42));g.restore();
    features(g,c,11.500,-8.8-k*.25,.34,.12,0,{x:0,y:0});
    inked(g,c,[{path:tail,w:5.6,c:c.patch}]);tip(g,c,[[3.5,-3.35],[7,-3.5],[9.5,-2.8]],5.6);
  }
  // Every hair on end: a high arch, a tail like a brush. `k` runs from 0 to 1.
  function puffed(g,c,k,t){
    const shake=Math.sin(t*31)*.35*k,spiky=(at,n,amp)=>{const out=[];for(let i=0;i<=n;i++){const u=i/n,[x,y,nx,ny]=at(u),q=i%2?amp*(.8+.4*Math.sin(i*2.3)):0;out.push([x+nx*q,y+ny*q])}return out};
    const top=lerp(27,39,k),body=new Path2D(),tail=new Path2D(),legs=[[-13.500,-9.500],[12.500,15.500]];
    // tail
    const root=[-15,-20],bend=u=>{const x=root[0]-9*Math.sin(u*2.2)*(1-.2*k)-1*u,y=root[1]-u*lerp(18,33,k);return [x,y]},w=u=>lerp(2.6,5.4*Math.sin(Math.PI*clamp(.18+u*.8))+1.200,k);
    const edge=d=>spiky(u=>{const [x,y]=bend(u),[a,b]=bend(u+.02),m=Math.hypot(a-x,b-y)||1,nx=(b-y)/m*d,ny=-(a-x)/m*d;return [x+nx*w(u),y+ny*w(u),nx,ny-.35]},15,3.200*k);
    const l=edge(-1),r=edge(1);[...l,...r.reverse()].forEach(([x,y],i)=>i?tail.lineTo(x,y):tail.moveTo(x,y));tail.closePath();
    inked(g,c,[{path:tail,c:c.patch}]);
    const leg=(x0,x1,paint)=>({path:limb(x0,-15,x1,0,0),w:5.4,c:paint});
    inked(g,c,[leg(-10,-9.500+shake,c.shade),leg(11,10.500+shake,c.shade)]);
    const arch=spiky(u=>{const a=Math.PI*(1.04-u*1.08),nx=Math.cos(a),ny=-Math.sin(a);return [-.5+nx*18.500,-13+ny*(top-13),nx*.7,ny*.9-.25]},26,3.100*k);
    arch.forEach(([x,y],i)=>i?body.lineTo(x,y):body.moveTo(x,y));body.quadraticCurveTo(15,-9,9.500,-10.500);body.quadraticCurveTo(-1,-10.500-9*k,-11,-10.500);body.quadraticCurveTo(-17,-9,arch[0][0],arch[0][1]);body.closePath();
    inked(g,c,[{path:body,c:c.fur},leg(-14,-14+shake,c.fur),leg(14.500,15+shake,c.fur)]);
    g.save();g.clip(body);g.fillStyle=c.patch;g.beginPath();g.ellipse(-6,-top+2,12,9.500,-.35,0,TAU);g.fill();g.restore();
    headOf(g,c,20.500+shake,-22-2*k,.06,.62,.95*k,1,{x:.4,y:0},0,'hiss');
    // the hiss
    g.save();g.globalAlpha*=.75*k;g.strokeStyle=c.line;g.lineWidth=1.300;g.lineCap='round';
    for(const a of [-.42,-.04,.34]){const q=.5+.5*Math.sin(t*17+a*9);g.beginPath();g.moveTo(35+Math.cos(a)*q*2,-18+Math.sin(a)*9);g.lineTo(35+Math.cos(a)*(6+q*2),-18+Math.sin(a)*15);g.stroke()}
    g.restore();
  }
  // Small game. At the origin, looking to the right; `held` when it hangs from the mouth.
  const catches={
    cicada(g,c,t,held){
      const buzz=held?Math.max(0,Math.sin(t*.9)-.55)*Math.sin(t*60)*.22:0;
      g.save();g.lineJoin=g.lineCap='round';g.strokeStyle=c.line;g.lineWidth=1;
      g.fillStyle='#7c7154';g.beginPath();g.ellipse(-.5,0,6.6,3.3,0,0,TAU);g.fill();g.stroke();
      g.fillStyle='#5f7d63';g.beginPath();g.ellipse(5.600,0,2.500,3.300,0,0,TAU);g.fill();g.stroke();
      g.fillStyle='#c9523f';for(const d of [-1,1]){g.beginPath();g.arc(6.700,d*2.700,1.100,0,TAU);g.fill()}
      g.fillStyle='rgba(222,236,232,.86)';for(const d of [-1,1]){g.save();g.translate(3,d*.8);g.rotate(d*(.16+Math.abs(buzz)));g.beginPath();g.moveTo(0,0);g.quadraticCurveTo(-5,d*4.600,-13.500,d*2.300);g.quadraticCurveTo(-8,-d*.8,0,0);g.fill();g.lineWidth=.8;g.stroke();g.beginPath();g.moveTo(-1,d*.6);g.lineTo(-10.500,d*1.700);g.stroke();g.restore()}
      g.restore();
    },
    hopper(g,c,t,held){
      const kick=held?Math.sin(t*2.2)*.25:0;
      g.save();g.lineJoin=g.lineCap='round';g.strokeStyle=c.line;
      g.lineWidth=1;g.fillStyle='#8dbb62';g.beginPath();g.moveTo(-9,-1);g.quadraticCurveTo(-1,-4.400,6.500,-3);g.quadraticCurveTo(9.300,-1.600,7.500,1.400);g.quadraticCurveTo(0,3.200,-9,-1);g.closePath();g.fill();g.stroke();
      for(const [w,paint] of [[2.600,c.line],[1.200,'#76a651']]){g.lineWidth=w;g.strokeStyle=paint;g.beginPath();g.moveTo(1,1);g.lineTo(-6,-6.800+kick*8);g.lineTo(-9.500,3.200+kick*4);g.stroke()}
      g.strokeStyle=c.line;g.lineWidth=.9;g.beginPath();g.moveTo(3,1.800);g.lineTo(4.400,4);g.moveTo(5.500,1.600);g.lineTo(7,3.800);g.moveTo(7.500,-2.400);g.quadraticCurveTo(10.500,-6.500,14,-6);g.stroke();
      g.fillStyle=c.line;g.beginPath();g.arc(6.400,-1.500,.8,0,TAU);g.fill();g.restore();
    },
    mouse(g,c,t,held){
      const tail=Math.sin(t*2.1)*(held?2.500:1.500);
      g.save();g.lineJoin=g.lineCap='round';g.strokeStyle=c.line;
      for(const [w,paint] of [[2.700,c.line],[1.300,'#e3aaa4']]){g.lineWidth=w;g.strokeStyle=paint;g.beginPath();g.moveTo(-6,held?1:1.500);g.quadraticCurveTo(-10,held?4:-1,-14,held?7+tail:1.500+tail*.6);g.stroke()}
      g.strokeStyle=c.line;g.lineWidth=1.100;g.fillStyle='#a9a3ab';g.beginPath();g.moveTo(-7.500,2.800);g.quadraticCurveTo(-8,-4.500,0,-4.500);g.quadraticCurveTo(6,-4.400,9.500,1.400);g.quadraticCurveTo(8.500,3,6,2.900);g.closePath();g.fill();g.stroke();
      g.fillStyle='#e8c1bd';g.beginPath();g.arc(2.200,-4.100,2.400,0,TAU);g.fill();g.stroke();
      g.fillStyle=c.line;g.beginPath();g.arc(5.900,-1,.8,0,TAU);g.arc(9.400,1.300,.9,0,TAU);g.fill();g.restore();
    },
    feather(g,c,t,held){
      g.save();g.lineJoin=g.lineCap='round';g.rotate(held?.5+Math.sin(t*1.3)*.08:0);g.strokeStyle=c.line;g.lineWidth=1;g.fillStyle='#8fb0cc';g.beginPath();g.moveTo(-3,0);g.quadraticCurveTo(4,-5.500,15,-2);g.quadraticCurveTo(7,4.200,-3,0);g.closePath();g.fill();g.stroke();g.beginPath();g.moveTo(-6,.6);g.lineTo(12,-1.500);g.stroke();g.restore();
    }
  };
  // Fast asleep on its back. `kick` moves the paws, as in a dream.
  function flat(g,c,k,kick=0,twitch=0){
    const up=k*.9,tail=new Path2D(),body=new Path2D(),hind=new Path2D(),far=new Path2D(),near2=new Path2D(),arm=new Path2D(),arm2=new Path2D();
    tail.moveTo(-22,-5);tail.bezierCurveTo(-29,-1.8,-35,-2.6,-39,-3.4);tail.quadraticCurveTo(-43.500,-4.4,-44,-8.500);
    // The far legs first: they are a little darker.
    far.moveTo(-15,-11);far.quadraticCurveTo(-23,-17-up,-20.500,-22.500-up+kick*1.6);far.lineTo(-18.800,-23.600-up+kick*1.6);
    arm2.moveTo(8,-13);arm2.quadraticCurveTo(5.500,-19-up,9.500,-21.500-up-kick*1.2);arm2.lineTo(12,-20.600-up-kick*1.2);
    inked(g,c,[{path:tail,w:5.4,c:c.patch},{path:far,w:5.6,c:c.shade},{path:arm2,w:5,c:c.shade}]);
    tip(g,c,[[-39.500,-3.500],[-42.500,-4.900],[-44,-8.500]],5.4);
    body.moveTo(-25,-6.500);body.bezierCurveTo(-25.500,-14,-17,-17.200-up,-7,-17.400-up*1.4);body.bezierCurveTo(4,-17.600-up*1.3,14,-16.500-up*.5,17,-10.500);body.bezierCurveTo(18.500,-5,14,-.8,5,-.8);body.lineTo(-17,-.8);body.bezierCurveTo(-22,-.8,-24.800,-2.4,-25,-6.500);body.closePath();
    // the near hind leg lies open, the paw in the air
    hind.moveTo(-17,-6.500);hind.quadraticCurveTo(-30,-9.500,-30.500,-15.500-kick*2);hind.lineTo(-29.300,-17.400-kick*2);
    const head=new Path2D();head.ellipse(23.500,-9.200,10.8,9.4,.5,0,TAU);
    // Upside down: the ears touch the ground.
    const e1=earPath(17.200,-4.600,4.150-twitch*.3,.88),e2=earPath(31.300,-4.700,2.350+twitch*.3,.95);
    inked(g,c,[{path:body,c:c.fur}]);
    g.save();g.clip(body);
    g.fillStyle=c.patch;g.beginPath();g.ellipse(-21,-1.500,13,7,.1,0,TAU);g.fill();g.beginPath();g.ellipse(8,1.500,9,5.500,0,0,TAU);g.fill();
    g.globalAlpha*=.55;g.fillStyle=c.shade;g.beginPath();g.ellipse(-5,-15.500-up,13,5.200,-.03,0,TAU);g.fill();g.restore();
    inked(g,c,[{path:hind,w:6,c:c.fur}]);
    inked(g,c,[{path:e1,c:c.fur},{path:e2,c:c.patch},{path:head,c:c.fur}]);
    g.save();g.clip(head);g.fillStyle=c.patch;g.beginPath();g.ellipse(31,-3.500,8,6.6,.4,0,TAU);g.fill();g.restore();g.fillStyle=c.patch;g.fill(e2);
    g.save();g.globalAlpha*=.8;g.fillStyle=c.pink;g.fill(earPath(17.200,-4.600,4.150-twitch*.3,.4));g.restore();
    features(g,c,23.500,-9.200,3.500,.1,0,{x:0,y:0});
    // the near front paw hangs over the chest
    arm.moveTo(12.500,-11.500);arm.quadraticCurveTo(11,-20-up,15.500,-21.500-up+kick*1.4);arm.lineTo(17.800,-20-up+kick*1.4);
    inked(g,c,[{path:arm,w:5.4,c:c.fur}]);
  }
  // From behind, on a window sill: `turn` moves the head to the left or right, `low` is
  // how far it crouches, `wag` the hips before a jump.
  function behind(g,c,{turn=0,up=0,low=0,wag=0,sway=0,breath=0,twitch=0}={}){
    const pts=[[8,-4]],tail=new Path2D();
    for(let i=0,a=1.45+sway*.2,[x,y]=pts[0];i<9;i++){a+=sway*.09+(i>5?-.2-sway*.05:.03);x+=Math.cos(a)*4.3;y+=Math.sin(a)*4.3;pts.push([x,y])}
    pts.forEach(([x,y],i)=>i?tail.lineTo(x,y):tail.moveTo(x,y));
    inked(g,c,[{path:tail,w:5.6,c:c.patch}]);tip(g,c,pts.slice(-3),5.6);
    const h=33-low*9+breath*.6,w=15.500+low*2.500,body=new Path2D(),q=wag*2.2;
    body.moveTo(-w+q,-5);body.bezierCurveTo(-w-2+q,-h*.52,-9.500,-h*.82,-6.500,-h);body.lineTo(6.500,-h);body.bezierCurveTo(9.500,-h*.82,w+2+q,-h*.52,w+q,-5);body.quadraticCurveTo(w-1+q,-.4,w*.55+q,-.4);body.lineTo(-w*.55+q,-.4);body.quadraticCurveTo(-w+1+q,-.4,-w+q,-5);body.closePath();
    const cx=turn*3.6,cy=-h-5.500-up*1.2+low*1.5,tilt=turn*.2,head=new Path2D();head.ellipse(cx,cy,11.600,10,tilt,0,TAU);
    const e=d=>earPath(cx+Math.sin(tilt+d*.64)*9.6,cy-Math.cos(tilt+d*.64)*8.4,tilt+d*.42+(d>0?twitch*.35:0),1);
    const e1=e(-1),e2=e(1);
    inked(g,c,[{path:body,c:c.fur},{path:e1,c:c.patch},{path:e2,c:c.fur},{path:head,c:c.fur}]);
    g.save();g.clip(body);g.fillStyle=c.patch;g.beginPath();g.ellipse(7+q,-h*.5,8.500,11,.25,0,TAU);g.fill();g.restore();
    g.save();g.clip(head);g.fillStyle=c.patch;g.beginPath();g.ellipse(cx-6.500,cy-5,8.800,8.5,-.3,0,TAU);g.fill();g.restore();g.fillStyle=c.patch;g.fill(e1);
    // the haunches
    g.save();g.globalAlpha*=.4;g.strokeStyle=c.line;g.lineWidth=1.1;g.lineCap='round';g.beginPath();g.arc(-w*.62+q,-7.500,7,-1.9,.5);g.stroke();g.beginPath();g.arc(w*.62+q,-7.500,7,2.65,5.05);g.stroke();g.restore();
    // a cheek and a few whiskers when it looks to the side
    if(Math.abs(turn)>.35){const d=Math.sign(turn);g.save();g.globalAlpha*=(Math.abs(turn)-.35)*.8;g.strokeStyle=c.line;g.lineWidth=.7;g.beginPath();for(const [u,v] of [[1.5,.5],[3.6,3.6]]){g.moveTo(cx+d*10.500,cy+u);g.lineTo(cx+d*16.500,cy+v)}g.stroke();g.restore()}
  }
  // What it dreams of: a small z now and then, and rarely a bubble with a fish, a bird or a ball in it.
  function dreams(g,c,list,x,y,to,paint){
    for(const d of list){
      const u=d.t/d.long,a=Math.sin(Math.PI*clamp(u))**.7;
      if(d.kind==='z'){
        const k=.7+u*.8,px=x+to*(8+u*17+Math.sin(u*5+d.p)*3),py=y-7-u*34;
        g.save();g.globalAlpha*=a*.72;g.translate(px,py);g.rotate(.16*Math.sin(u*4+d.p));g.scale(k,k);g.lineCap=g.lineJoin='round';
        for(const [w,s] of [[3.6,c.fur],[1.500,c.line]]){g.lineWidth=w;g.strokeStyle=s;g.beginPath();g.moveTo(-3,-3.2);g.lineTo(3,-3.2);g.lineTo(-3,3.2);g.lineTo(3,3.2);g.stroke()}
        g.restore();continue;
      }
      const k=ease(d.t/1.2)*ease((d.long-d.t)/1.2),bx=x+to*44,by=y-46-Math.sin(d.t*.8)*1.5;
      g.save();g.globalAlpha*=k*.94;g.lineWidth=1.300;g.strokeStyle=c.line;g.fillStyle=c.fur;
      for(const [px,py,r] of [[x+to*13,y-13,2],[x+to*22,y-22,3.2]]){g.beginPath();g.arc(px,py,r*k,0,TAU);g.fill();g.stroke()}
      g.translate(bx,by);g.scale(k,k);
      const cloud=()=>{g.beginPath();for(const [a,b,r] of [[-13,2,9],[-5,-6,10.500],[7,-5,10],[15,2,8.500],[3,5,10],[-7,6,8]]){g.moveTo(a+r,b);g.arc(a,b,r,0,TAU)}};
      cloud();g.lineWidth=2.8;g.stroke();cloud();g.fill();
      if(d.of==='fish'){
        g.save();g.translate(Math.sin(d.t*1.1)*2.500,0);g.fillStyle='#8fb0cc';g.beginPath();g.moveTo(-7,0);g.lineTo(-13,-4.5-Math.sin(d.t*6));g.lineTo(-13,4.5+Math.sin(d.t*6));g.closePath();g.fill();g.stroke();
        g.beginPath();g.ellipse(1,0,9,5.400,0,0,TAU);g.fill();g.stroke();g.fillStyle=c.line;g.beginPath();g.arc(5.500,-1.200,1,0,TAU);g.fill();g.restore();
      }else if(d.of==='bird'){g.save();g.scale(.86,.86);birdie(g,c,{x:0,y:8,to:to,k:1,nod:Math.max(0,Math.sin(d.t*2.6)-.5)*3},d.t);g.restore()}
      else{g.save();g.rotate(Math.sin(d.t*.9)*1.4);g.fillStyle=paint;g.beginPath();g.arc(0,0,8,0,TAU);g.fill();g.stroke();g.lineWidth=1;g.globalAlpha*=.6;for(const r of [-.6,.5]){g.beginPath();g.ellipse(0,0,8,3,r,0,TAU);g.stroke()}g.restore()}
      g.restore();
    }
  }
  // ---------- A small bird: it hops, looks around and flies away in good time.
  function birdie(g,c,b,t){
    const fly=b.fly,flap=fly?Math.sin(t*13.5):0;
    g.save();g.translate(b.x,b.y-(b.hop||0));g.scale(b.to*(b.k||1),b.k||1);g.lineJoin=g.lineCap='round';g.lineWidth=1.1;g.strokeStyle=c.line;
    if(!fly){g.beginPath();g.moveTo(-1,-1.500);g.lineTo(-1,0);g.moveTo(2,-1.500);g.lineTo(2,0);g.stroke()}
    g.fillStyle='#6f8fae';g.beginPath();g.moveTo(-5,-6);g.lineTo(-13,-8.500+(b.nod||0));g.lineTo(-12,-5);g.lineTo(-5,-3.500);g.closePath();g.fill();g.stroke();
    g.fillStyle='#8fb0cc';g.beginPath();g.ellipse(0,-6.200,7.200,5.200,-.16,0,TAU);g.fill();g.stroke();
    g.fillStyle='#f6e7c8';g.beginPath();g.ellipse(1.800,-4.600,4.900,3.100,-.1,0,TAU);g.fill();
    g.fillStyle='#8fb0cc';g.beginPath();g.arc(6,-10+(b.nod||0),4.100,0,TAU);g.fill();g.stroke();
    g.fillStyle='#e9a548';g.beginPath();g.moveTo(9.600,-10.700+(b.nod||0));g.lineTo(13.200,-9.400+(b.nod||0));g.lineTo(9.500,-8.500+(b.nod||0));g.closePath();g.fill();
    g.fillStyle=c.line;g.beginPath();g.arc(7.400,-10.800+(b.nod||0),.8,0,TAU);g.fill();
    g.fillStyle='#6f8fae';g.beginPath();g.moveTo(3,-8);if(fly){g.quadraticCurveTo(-3,-9-flap*12,-9,-7.500-flap*13);g.quadraticCurveTo(-6,-4.500-flap*3,-1,-4.500)}else{g.quadraticCurveTo(-3,-10,-8.500,-6.500);g.quadraticCurveTo(-4,-3.500,1.500,-4.500)}g.closePath();g.fill();g.stroke();
    g.restore();
  }
  // ---------- The window: a frame, a curtain in the accent of the colour card, a plant
  // that grows on the sill, and outside the time of day and the season.
  const skies={day:['#b9dcef','#e9f5f4','#b4d1c2','#8fbd97'],dusk:['#b9a3cb','#fbd3a8','#b99aa9','#8f8296'],night:['#273459','#4c5d8f','#31466a','#263a52']};
  function hour(){const d=new Date(),h=d.getHours()+d.getMinutes()/60;return h>=7&&h<17?'day':h>=5&&h<19?'dusk':'night'}
  function outside(g,w,t,grown,bird,cc){
    // Clipped to the opening. The origin is its lower left corner.
    const time=hour(),[top,low,far,near2]=skies[time],{W,H}=w,season=window.deskSeason.season(),cold=season==='winter';
    const sky=g.createLinearGradient(0,-H,0,0);sky.addColorStop(0,top);sky.addColorStop(1,low);g.fillStyle=sky;g.fillRect(0,-H,W,H);
    if(time==='night'){
      g.fillStyle='#ffe9b3';g.beginPath();g.arc(W*.24,-H*.76,9,0,TAU);g.fill();g.fillStyle=top;g.beginPath();g.arc(W*.24-5,-H*.76-2.500,8,0,TAU);g.fill();
      g.fillStyle='#fff';for(let i=0;i<9;i++){g.globalAlpha=w.fade*(.45+.4*Math.sin(t*.7+i*2.3));g.beginPath();g.arc(W*((i*.37+.09)%1),-H*(.5+.46*((i*.61)%1)),.9+(i%3)*.3,0,TAU);g.fill()}g.globalAlpha=w.fade;
    }else{
      if(time==='dusk'){g.fillStyle='#ffe3b0';g.beginPath();g.arc(W*.3,-H*.42,12,0,TAU);g.fill()}
      g.fillStyle='#fff';g.globalAlpha=w.fade*.8;
      for(const [u,y,k] of [[.1,.8,1],[.72,.64,.7]]){const x=((u*W+t*1.7*k)%(W+90))-45;g.beginPath();for(const [a,b,r] of [[0,0,8],[10,-5,10],[22,-1,8],[32,2,5.500]]){g.moveTo(x+(a+r)*k,-H*y+b*k);g.arc(x+a*k,-H*y+b*k,r*k,0,TAU)}g.fill()}
      g.globalAlpha=w.fade;
    }
    const snow=time==='night'?'#8e9dc2':'#f4f8fb';
    for(const [y,a,l,p,paint] of [[.3,9,86,.5,far],[.17,7,61,2.6,near2]]){
      const path=()=>{g.beginPath();g.moveTo(0,0);for(let x=0;x<=W+6;x+=6)g.lineTo(x,-H*y-a*Math.sin(x/l*3+p)-a*.4*Math.sin(x/l*7+p));g.lineTo(W+6,0);g.closePath()};
      path();g.fillStyle=cold?snow:paint;g.globalAlpha=w.fade*(cold&&y>.2?.7:1);g.fill();g.globalAlpha=w.fade;
    }
    // One branch, dressed for the season.
    const sway=Math.sin(t*.42)*1.6,arm=[[W+4,-H*.86],[W*.8,-H*.72+sway*.3],[W*.6,-H*.63+sway*.7],[W*.44,-H*.6+sway]],wood=time==='night'?'#2f2c3c':'#8b6a55';
    g.strokeStyle=wood;g.lineCap='round';g.lineJoin='round';
    for(const [pts,k] of [[arm,3.400],[[arm[1],[W*.72,-H*.88+sway*.6]],2],[[arm[2],[W*.52,-H*.76+sway]],1.700],[[arm[2],[W*.55,-H*.5+sway]],1.600]]){g.lineWidth=k;g.beginPath();pts.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.stroke()}
    const spots=[[.94,.86],[.86,.78],[.79,.81],[.72,.89],[.74,.67],[.66,.69],[.6,.6],[.52,.77],[.55,.49],[.45,.63],[.48,.56]],dressed={spring:['#f6bfcd','#f3aec0','#fbdbe2'],summer:['#7fb07a','#6aa069','#98c48c'],autumn:['#e59a53','#d9794a','#efc065'],winter:['#ffffff','#eef4fa','#ffffff']}[season];
    spots.forEach(([u,v],i)=>{
      g.fillStyle=dressed[i%3];g.save();g.translate(u*W,-H*v+sway*(1.2-u));
      if(season==='spring'){for(let k=0;k<5;k++){g.beginPath();g.arc(Math.cos(k/5*TAU+i)*2.500,Math.sin(k/5*TAU+i)*2.500,2.200,0,TAU);g.fill()}}
      else if(cold){g.globalAlpha=w.fade*.9;g.beginPath();g.ellipse(0,-2,5.500,2.100,i%2?.2:-.2,0,TAU);g.fill()}
      else{g.rotate(i*1.7+sway*.03);g.beginPath();g.moveTo(-7,0);g.quadraticCurveTo(0,-5.500,7,0);g.quadraticCurveTo(0,5.500,-7,0);g.fill()}
      g.restore();
    });
    if(cold){g.fillStyle='#fff';g.globalAlpha=w.fade*.9;g.beginPath();for(let i=0;i<20;i++){const y=((i*.618+t*(.016+.007*(i%3)))%1),x=((i*.377+.02*Math.sin(t*.4+i))%1)*W,r=1+(i%3)*.45;g.moveTo(x+r,-H*(1-y));g.arc(x,-H*(1-y),r,0,TAU)}g.fill();g.globalAlpha=w.fade}
    if(bird)birdie(g,cc,bird,t);
  }
  function frameOf(g,w,t,grown,c,accent){
    const {W,H}=w,b=7;
    g.lineJoin='round';g.lineWidth=1.500;g.strokeStyle=c.line;g.fillStyle=c.fur;
    g.beginPath();g.rect(-b,-H-b,W+2*b,H+b);g.rect(0,-H,W,H);g.fill('evenodd');
    g.save();g.globalAlpha=w.fade*.75;g.strokeRect(-b,-H-b,W+2*b,H+b);g.strokeRect(0,-H,W,H);g.restore();
    // Curtains, drawn back.
    const drift=Math.sin(t*.5)*1.6+Math.sin(t*.23)*1.4;
    for(const side of [0,1]){
      g.save();if(side){g.translate(W,0);g.scale(-1,1)}
      g.beginPath();g.moveTo(-b-2,-H-b+3);g.lineTo(W*.27,-H-b+3);g.bezierCurveTo(W*.24+drift,-H*.74,W*.1+drift*.6,-H*.56,2+drift*.3,-H*.44);g.lineTo(-b-3,-H*.44);g.closePath();
      g.fillStyle=accent;g.globalAlpha=w.fade;g.fill();g.globalAlpha=w.fade*.7;g.lineWidth=1.200;g.stroke();
      g.globalAlpha=w.fade*.3;g.beginPath();for(const u of [.07,.14,.2]){g.moveTo(W*u,-H-b+5);g.quadraticCurveTo(W*u*.95+drift*.5,-H*.78,W*u*.2+1,-H*.5)}g.stroke();g.restore();
    }
    g.save();g.globalAlpha=w.fade;g.fillStyle=wood(c);g.strokeStyle=c.line;g.beginPath();g.moveTo(-b-6,-H-b+3);g.lineTo(W+b+6,-H-b+3);g.lineWidth=3.200;g.stroke();g.restore();
  }
  const wood=c=>c===coat?'#c99f78':'#8a6b52';
  function sillOf(g,w,t,grown,c,accent){
    const {W}=w,b=7;
    g.save();g.fillStyle=c.shade;g.strokeStyle=c.line;g.lineWidth=1.500;g.lineJoin='round';
    g.beginPath();g.moveTo(-b-7,0);g.lineTo(W+b+7,0);g.lineTo(W+b+7,7);g.lineTo(-b-7,7);g.closePath();g.fill();g.globalAlpha=w.fade*.8;g.stroke();g.restore();
    // The plant: a sprout, leaves, then a flower, in about six minutes.
    const x=W-19,k=clamp(grown/330),sway=Math.sin(t*.6)*.03;
    g.save();g.translate(x,0);g.lineJoin=g.lineCap='round';
    const h=6+30*ease(k*1.15);
    g.save();g.translate(0,-13);g.rotate(sway);
    g.strokeStyle='#5f8f5a';g.lineWidth=2;g.beginPath();g.moveTo(0,0);g.quadraticCurveTo(-2,-h*.5,0,-h);g.stroke();
    [[.2,-1],[.38,1],[.56,-1],[.74,1]].forEach(([v,d],i)=>{const l=ease((k-.05-i*.16)/.16)*(11-i*1.5);if(l<=0)return;g.save();g.translate(-1,-h*v);g.rotate(d>0?-.5:Math.PI+.5);g.fillStyle=i%2?'#8cbd78':'#79ad6b';g.beginPath();g.moveTo(0,0);g.quadraticCurveTo(l*.5,-l*.42,l,0);g.quadraticCurveTo(l*.5,l*.36,0,0);g.fill();g.restore()});
    const f=ease((k-.8)/.2);
    if(f>0){g.translate(0,-h);g.fillStyle='#f2a7b5';for(let i=0;i<6;i++){g.beginPath();g.ellipse(Math.cos(i/6*TAU)*3.600*f,Math.sin(i/6*TAU)*3.600*f,3*f,2.600*f,i/6*TAU,0,TAU);g.fill()}g.fillStyle='#f6d470';g.beginPath();g.arc(0,0,2.300*f,0,TAU);g.fill()}
    g.restore();
    g.fillStyle=accent;g.strokeStyle=c.line;g.lineWidth=1.300;g.beginPath();g.moveTo(-8.500,-14);g.lineTo(8.500,-14);g.lineTo(6.500,0);g.lineTo(-6.500,0);g.closePath();g.fill();g.save();g.globalAlpha=w.fade*.8;g.stroke();g.restore();
    g.restore();
  }

  // ---------- The stage: which panes the cat may use, and one canvas over all of them.
  const rooms=new Map(),dt0=1/30;
  let box=null,canvas=null,g=null,size='',frame=0,last=0,due=0,resting=false,t=0,age=0,fade=0,ending=false,looked=0;
  let A=null,script=null,ball=null,bird=null,view=null,hand=null,alone=false,kind='cat',visions=[],game=null,gift=null,marks=[],bits=[];
  const K=1.12;
  const fresh=()=>({x:-60,y:0,dir:1,flip:1,rot:0,mode:'side',p:{...poses.stand},want:poses.stand,speed:7,squash:1,turn:1,gait:0,walk:0,sway:0,swing:1,look:{x:0,y:0},see:null,blink:0,wink:rnd(2,5),twitch:0,purr:0,pet:0,dim:0,room:null,inside:true,
    back:{turn:0,up:0,low:0,wag:0},aim:{turn:0,up:0,low:0,wag:0},offset:0,peek:0,busy:false,mood:'',prey:'',puff:0,bored:4,calm:0,shock:12,tempt:0});
  function layout(){
    if(!box?.isConnected)return;
    const b=box.getBoundingClientRect(),parent=canvas.parentElement.getBoundingClientRect(),dpr=Math.min(2,window.devicePixelRatio||1),key=[b.width,b.height,dpr,b.left-parent.left,b.top-parent.top].map(Math.round).join();
    if(key!==size){
      size=key;
      Object.assign(canvas.style,{left:b.left-parent.left+'px',top:b.top-parent.top+'px',width:b.width+'px',height:b.height+'px'});
      canvas.width=Math.round(b.width*dpr);canvas.height=Math.round(b.height*dpr);
    }
    let moved=false;
    for(const [host,r] of rooms){
      const q=host.getBoundingClientRect(),now={x:q.left-b.left,w:q.width,top:q.top-b.top+37,floor:q.bottom-b.top-1.500,open:q.width>=96&&q.height>=140};
      if(['x','w','floor','open'].some(k=>Math.abs(Number(now[k])-Number(r[k]??-1e4))>.6)){
        if(A?.room===r&&r.w){A.x=now.x+(A.x-r.x)/r.w*now.w;A.y=now.floor-(r.floor-A.y)}
        moved=true;Object.assign(r,now);
      }
      const css=getComputedStyle(host),text=(css.getPropertyValue('--text').match(/[\d.]+/g)||[0,0,0]).slice(0,3).map(Number);
      r.dim=text[0]+text[1]+text[2]>380;r.accent=css.getPropertyValue('--glow').trim()||'#e08a6a';
    }
    if(!moved||!A)return;
    if(alone&&view&&A.room?.open){
      // The window moves along with its pane, and so does the cat on the sill.
      Object.assign(view,{...windowIn(A.room),fade:view.fade});
      if(A.at==='sill'){A.x=seat();A.y=view.y}
      return;
    }
    if(!A.room&&A.hangs)land();
    view=ball=bird=game=gift=null;marks=[];act(A.room?.open?settle():null);
  }
  const open=()=>[...rooms.values()].filter(r=>r.open),now=()=>performance.now();
  const free=()=>open().filter(r=>now()-r.worked>20000);
  const roomAt=(x,y)=>open().find(r=>x>=r.x&&x<=r.x+r.w&&Math.abs(y-r.floor)<9);
  // Panes side by side share a divider.
  const beside=(a,b)=>a!==b&&(Math.abs(a.x+a.w-b.x)<9||Math.abs(b.x+b.w-a.x)<9);

  // On its way up a divider it is in no pane at all. Called away from there, it comes down
  // in the nearest one.
  function land(){
    const off=r=>Math.abs(clamp(A.x,r.x,r.x+r.w)-A.x)+Math.abs(clamp(A.y,r.top,r.floor)-A.y),r=open().reduce((a,b)=>!a||off(b)<off(a)?b:a,null);
    A.hangs=false;
    if(r)Object.assign(A,{room:r,at:'',rot:0,y:r.floor,x:clamp(A.x,r.x+Math.min(26,r.w*.4),r.x+r.w-Math.min(26,r.w*.4))});
  }

  // ---------- What it can do. Every action is a small script that waits for the next moment.
  // A new script starts from a clean state, whatever was interrupted.
  function act(next){
    if(!A.room&&A.hangs)land();
    if(A.mode==='peek')A.mode='side';
    if(A.mode==='puff')A.mode='side';
    // In the middle of a jump or of a climb: down on its feet.
    if(A.rot){A.rot=0;if(A.room&&A.at!=='sill')A.y=A.room.floor}
    if(game&&!game.off)flee(game);
    Object.assign(A,{away:false,inside:true,small:1,peek:0,nod:0,peep:null,busy:false,mood:'',prey:'',puff:0,strut:false,trot:false,shine:0,walk:0,turn:1,squash:1,offset:0,claw:0,lick:0,see:null,swing:1,aim:{turn:0,up:0,low:0,wag:0}});
    script=next;
  }
  // What the hand sets off begins at once, also while it is still being stroked.
  const react=next=>{act(next);A.busy=true};
  function* wait(s){while(s>0)s-=yield}
  function* rise(){if(A.mode==='curl'||A.mode==='flat')yield* change('side');else if(A.mode==='back')yield* turnTo('side')}
  const pose=(name,speed=7)=>{A.want=poses[name];A.speed=speed};
  function* face(dir){if(A.dir!==dir){A.dir=dir;yield* wait(.26)}}
  function* walk(x,v=30,crawl=false){
    yield* rise();
    const to=Math.sign(x-A.x)||1;
    yield* face(to);
    pose(crawl?'crouch':'stand');A.walk=1;
    while((x-A.x)*to>1){const dt=yield,step=Math.min(v*dt,Math.abs(x-A.x));A.x+=to*step;A.gait+=step/K*(crawl?.05:.0365);A.room=roomAt(A.x,A.y)||A.room}
    A.walk=0;
  }
  // `h` is how high the arc goes over the straight line.
  function* leap(x,y,h=26,wiggle=.5){
    yield* rise();
    yield* face(Math.sign(x-A.x)||A.dir);
    pose('crouch',9);A.swing=2;
    for(let s=0;s<wiggle;){s+=yield;A.offset=Math.sin(s*15)*1.1*clamp(s*4)*(wiggle>.4?1:0)}
    A.offset=0;
    const x0=A.x,y0=A.y,far=Math.hypot(x-x0,(y-y0)*.7),long=clamp(.42+far/330,.55,1.35);
    pose('leap',13);
    for(let s=0;s<long;){
      s+=yield;
      const u=clamp(s/long),was=[A.x,A.y];
      A.x=lerp(x0,x,u);A.y=lerp(y0,y,u*u*(y>y0+40?1:0)+u*(y>y0+40?0:1))-4*h*u*(1-u);
      const a=Math.atan2(A.y-was[1],Math.abs(A.x-was[0])+.01);A.rot=lerp(A.rot,clamp(a,-1,1)*.62*A.dir,.3);
      if(u>.72)pose('stand',9);
    }
    A.x=x;A.y=y;A.rot=0;A.swing=1;A.room=roomAt(x,y)||A.room;
    pose('crouch',14);yield* wait(.16);pose('stand',7);yield* wait(.25);
  }
  // Up a divider, paw over paw.
  function* climb(x,y,side){
    yield* walk(x-side*17);
    yield* face(side);
    pose('climb');yield* wait(.7);
    A.walk=1;pose('stand',9);A.room=null;A.hangs=true;
    for(let u=0;u<1;){u+=(yield)*3;A.rot=-side*Math.PI/2*ease(u);A.x=lerp(x-side*17,x-side*1.500,ease(u))}
    A.y-=16;
    while(A.y>y+8){const dt=yield;A.y-=36*dt;A.gait+=36*dt/K*.0365}
    A.walk=0;
  }
  function* glance(s){
    for(let next=0;s>0;){const dt=yield;s-=dt;if((next-=dt)<0){next=rnd(1.6,4);A.see=Math.random()<.25?null:{x:A.x+pick([-1,1,1])*A.dir*rnd(60,260),y:A.y-rnd(-10,150)}}}
    A.see=null;
  }
  function* sit(s=rnd(10,26)){yield* rise();pose('sit');yield* wait(.5);yield* glance(s)}
  // Paw and face, the flank, or a hind leg high in the air.
  function* wash(s=rnd(6,10),how=pick(['paw','paw','side','cello'])){
    yield* rise();
    pose('sit');yield* wait(.4);
    const name={paw:'wash',side:'side',cello:'cello'}[how],beat=how==='paw'?6.500:5.200;
    for(;s>0;){
      pose(name,how==='cello'?5:8);yield* wait(.35);
      const n=rnd(1.8,3.2);for(let q=0;q<n;){const dt=yield;q+=dt;s-=dt;A.lick=Math.sin(q*beat)}
      A.lick=0;
      if(how==='paw'||s<=0||Math.random()<.4)pose('sit');
      yield* wait(rnd(.5,1.2));s-=.8;
    }
    pose('sit');yield* wait(.3);
  }
  // From one drawing to another: a small squash hides the change.
  function* change(mode){
    if(A.mode===mode)return;
    for(let u=0;u<1;){u+=(yield)*8;A.squash=1-.13*clamp(u)}
    A.mode=mode;
    for(let u=0;u<1;){u+=(yield)*5;A.squash=.87+.13*ease(u)}
    A.squash=1;
  }
  function* turnTo(mode){
    if(A.mode===mode)return;
    for(let u=0;u<1;){u+=(yield)*6;A.turn=1-.62*ease(u)}
    A.mode=mode;
    for(let u=0;u<1;){u+=(yield)*5;A.turn=.38+.62*ease(u)}
    A.turn=1;
  }
  function* wake(){
    if(A.mode==='curl'||A.mode==='flat'){pose('loaf');yield* change('side');yield* wait(.8)}
    pose('stand');yield* wait(.5);
  }
  function* nap(long=rnd(50,130)){
    yield* rise();
    pose('loaf',4);A.swing=.4;yield* glance(rnd(5,12));
    if(Math.random()<.72||A.y!==A.room?.floor)yield* change('curl');
    else{pose('sprawl',3);A.swing=.25}
    yield* wait(long);
    if(A.mode==='curl')yield* change('side');
    pose('loaf',5);yield* wait(1.2);
    A.swing=1;pose('stretch',4);yield* wait(2.4);pose('stand',5);yield* wait(.7);
  }
  // The upright edges of the panes make good scratching posts.
  function* scratch(){
    yield* rise();
    const r=A.room,sides=[[r.x+r.w,1],[r.x,-1]].filter(([x])=>x>12&&x<canvas.clientWidth-12),[x,side]=sides.length>1&&Math.random()<.7?sides.reduce((a,b)=>Math.abs(a[0]-A.x)<Math.abs(b[0]-A.x)?a:b):pick(sides.length?sides:[[r.x+r.w,1],[r.x,-1]]);
    yield* walk(x-side*21,34);yield* face(side);
    // First a good stretch, then both paws in turn. It leaves its mark.
    pose('reach',5);yield* wait(1);pose('climb',6);yield* wait(.4);
    for(let s=0,next=.35;s<4.600;){
      const dt=yield;s+=dt;A.claw=Math.sin(s*8.500);
      if((next-=dt)<0){
        next=rnd(.45,.75);
        marks.push({x:x-side*rnd(2.5,5),y:A.y-rnd(38,58),side,l:rnd(11,19),n:3+Math.round(rnd()),t:0});if(marks.length>16)marks.shift();
        for(let k=0;k<2;k++)bits.push({x:x-side*rnd(3,8),y:A.y-rnd(30,56),vx:-side*rnd(4,22),vy:-rnd(4,24),a:rnd(TAU),va:rnd(-5,5),t:0,low:r.floor-1,l:rnd(2.5,5)});
      }
    }
    A.claw=0;pose('stand');yield* wait(.6);
  }
  const spot=(r,pad=46)=>r.x+rnd(Math.min(pad,r.w*.4),r.w-Math.min(pad,r.w*.4));
  function* visit(to){
    const r=A.room;
    if(!to){const near2=free().filter(q=>beside(r,q)||q!==r&&Math.abs(q.x-r.x)<9);to=near2.length?pick(near2):null}
    if(!to||to===r){yield* walk(spot(r));return}
    if(beside(r,to)){
      const side=to.x>r.x?1:-1,edge=side>0?r.x+r.w:r.x,land=edge+side*Math.min(44,to.w*.4);
      if(to.floor<r.floor-60){yield* climb(edge,to.floor,side);yield* hopUp(edge,to,side)}
      else{yield* walk(edge-side*30);A.see={x:land,y:to.floor-20};yield* wait(.5);A.see=null;yield* leap(land,to.floor,to.floor>r.floor+60?20:24,.55)}
    }else if(to.floor<r.floor){
      // The pane above in the same column: along its side.
      const side=r.x<8?1:-1,edge=side>0?r.x+r.w:r.x;yield* climb(edge,to.floor,side);yield* hopUp(edge,to,-side);
    }else{const x=clamp(A.x+A.dir*70,to.x+36,to.x+to.w-36);yield* leap(x,to.floor,18,.5)}
  }
  function* hopUp(edge,to,side){
    const x0=A.x,y0=A.y,x=edge+side*Math.min(40,to.w*.4);pose('leap',12);
    const rot=A.rot;
    for(let u=0;u<1;){u=Math.min(1,u+(yield)*1.700);A.x=lerp(x0,x,ease(u));A.y=lerp(y0,to.floor,u)-34*4*u*(1-u)*.5;A.rot=rot*(1-ease(u*1.6));if(u>.5){A.dir=side;pose('stand',9)}}
    A.rot=0;A.y=to.floor;A.room=to;A.hangs=false;yield* wait(.4);
  }
  function* play(){
    yield* rise();
    const r=A.room,from=A.x>r.x+r.w/2?-1:1;
    ball={x:from>0?r.x+r.w-6:r.x+6,y:r.floor-6.500,v:-from*clamp(r.w*.42,70,150),a:0,life:0,room:r,paint:r.accent};
    A.see=ball;pose('sit');
    yield* wait(1.4);
    for(let n=Math.round(rnd(3,5));n>0&&ball;n--){
      const side=Math.sign(ball.x-A.x)||1;
      yield* face(side);
      if(Math.abs(ball.x-A.x)>90)yield* walk(ball.x-side*62,46);
      A.see=ball;pose('crouch',8);
      for(let s=0;s<.8;){s+=yield;A.offset=Math.sin(s*15)*1.1}
      A.offset=0;
      if(!ball)break;
      const to=clamp(ball.x-side*24,r.x+26,r.x+r.w-26);
      if(Math.abs(to-A.x)>16)yield* leap(to,r.floor,12,.1);
      pose('pat',12);A.see=ball;yield* wait(.28);
      if(!ball)break;
      const way=ball.x>r.x+r.w-70?-1:ball.x<r.x+70?1:side;
      ball.v=way*rnd(70,125);ball.vy=-rnd(20,60);pose('sit');yield* wait(rnd(1.1,1.9));
    }
    A.see=null;if(ball)ball.gone=true;
    pose('loaf',4);yield* glance(rnd(6,12));
  }
  function* flight(b,x,y,v=76){
    b.fly=true;b.to=Math.sign(x-b.x)||1;
    for(;;){
      const dt=yield,dx=x-b.x,dy=y-b.y,d=Math.hypot(dx,dy);
      if(d<v*dt+1){b.x=x;b.y=y;break}
      const q=Math.min(v,24+d*1.500);b.x+=dx/d*q*dt;b.y+=dy/d*q*dt+Math.sin(t*7)*.3;
    }
    b.fly=false;
  }
  function away(b){b.off=b.to*rnd(58,78);b.fly=true;b.up=rnd(42,56)}
  function* chase(){
    yield* rise();
    const r=A.room,side=A.x<r.x+r.w/2?1:-1,x=clamp(A.x+side*rnd(110,190),r.x+34,r.x+r.w-34);
    if(Math.abs(x-A.x)<80){yield* walk(side>0?r.x+44:r.x+r.w-44);return}
    pose('sit');
    bird={x:x+side*170,y:r.floor-190,to:-side,k:1,life:0};
    const b=bird,come=flight(b,x,r.floor-.5);
    A.see=b;
    for(let d=0;;){const q=come.next(d);if(q.done)break;d=yield}
    b.idle=rnd(TAU);
    yield* wait(rnd(1.5,3));
    // Closer, very slowly.
    yield* face(side);pose('crouch',4);yield* wait(.8);
    const near2=x-side*66;
    if((near2-A.x)*side>6)yield* walk(near2,15,true);
    pose('crouch');A.see=b;
    for(let s=0;s<1.3;){s+=yield;A.offset=Math.sin(s*16)*1.300*clamp(s*2)}
    A.offset=0;b.to=side;away(b);
    yield* leap(clamp(x-side*6,r.x+28,r.x+r.w-28),r.floor,30,.05);
    A.see=b;pose('sit');yield* wait(2.6);A.see=null;
    if(Math.random()<.6)yield* wash(rnd(4,6));
  }
  // ---------- The pointer is the best toy: it runs after it, jumps for it, holds it down.
  const fresh2=()=>hand&&t-hand.t<2.600,inRoom=r=>hand&&hand.x>r.x-6&&hand.x<r.x+r.w+6;
  function* trot(goal,v=96,far=3){
    yield* rise();pose('run',9);A.walk=1;A.trot=true;
    for(let s=0;s<far;){
      const dt=yield;s+=dt;
      const d=goal()-A.x,to=Math.sign(d)||1,q=Math.min(v*dt,Math.abs(d));
      if(Math.abs(d)<5)break;
      A.dir=to;A.x+=to*q;A.gait+=q/K*.026;
    }
    A.walk=0;A.trot=false;
  }
  // Straight up after something in the air, one paw first.
  function* swat(high,dx){
    pose('crouch',12);yield* wait(.16);
    const x0=A.x,y0=A.y,x=clamp(x0+dx,A.room.x+18,A.room.x+A.room.w-18);
    pose('reach',16);
    for(let u=0;u<1;){u=Math.min(1,u+(yield)*1.750);A.x=lerp(x0,x,ease(u));A.y=y0-high*4*u*(1-u);A.offset=Math.sin(u*22)*.8;if(u>.72)pose('stand',9)}
    A.y=y0;A.offset=0;pose('crouch',14);yield* wait(.12);
  }
  function* tease(){
    A.busy=true;
    let fun=rnd(15,26),up2=0,held=0;
    const r=()=>A.room,low=()=>r().floor-hand.y,goal=()=>clamp(hand.x,r().x+20,r().x+r().w-20);
    if(A.at==='sill'){
      // From the sill it first only follows it with its eyes and one paw.
      yield* turnTo('side');pose('sit');A.see=hand;yield* wait(.7);
      for(let n=0;n<3&&fresh2()&&Math.hypot(hand.x-A.x,hand.y-A.y+22)<64;n++){yield* face(Math.sign(hand.x-A.x)||1);pose('pat',13);yield* wait(.26);pose('sit',9);yield* wait(rnd(.3,.6))}
      if(!fresh2()){A.busy=false;A.bored=rnd(4,8);return}
      yield* leap(clamp(hand.x-30*A.dir,r().x+30,r().x+r().w-30),r().floor,16,.3);A.at='floor';
    }else yield* rise();
    while(fun>0&&fresh2()){
      A.see=hand;
      const was=t;
      if(!inRoom(r())){
        // Next door? Over the edge and after it.
        const next=free().find(q=>q!==r()&&inRoom(q)&&beside(q,r())&&Math.abs(q.floor-r().floor)<70);
        if(!next||low()>210)break;
        yield* visit(next);fun-=t-was;continue;
      }
      const d=goal()-A.x,side=Math.sign(d)||A.dir;
      if(low()>176){
        // Too high up. It sits down and looks.
        yield* face(side);pose('sit');yield* wait(.35);up2+=.35;fun-=.35;if(up2>2.800)break;continue;
      }
      up2=0;
      if(Math.abs(d)>112){yield* trot(()=>goal()-Math.sign(goal()-A.x)*46,Math.min(150,84+Math.abs(d)*.12),1.600);fun-=t-was;continue}
      if(low()>50){
        if(Math.abs(d)>12)yield* face(side);
        yield* swat(clamp(low()-40,14,96),clamp(d,-46,46));pose('sit',8);yield* wait(rnd(.15,.45));fun-=t-was;continue;
      }
      if(Math.abs(d)>40){
        // Down, hips from side to side, and off.
        yield* face(side);pose('crouch',10);
        for(let s=rnd(.35,.8);s>0;){s-=yield;A.offset=Math.sin(t*17)*1.200}
        A.offset=0;
        yield* leap(goal()-side*22,r().floor,rnd(12,26),.02);
      }else if(Math.abs(d)<14&&low()<44&&A.want===poses.hold){yield* face(-A.dir)}
      if(!fresh2()||!inRoom(r()))break;
      if(Math.abs(goal()-A.x-A.dir*22)<20&&low()<34){
        // Got it. For as long as it keeps still.
        pose('hold',12);A.mood='glad';held++;
        const at=[hand.x,hand.y];
        for(let s=0;s<1.700&&Math.hypot(hand.x-at[0],hand.y-at[1])<16;)s+=yield;
        A.mood='';
      }else{yield* face(Math.sign(goal()-A.x)||A.dir);pose('pat',14);yield* wait(.2);pose('sit',9);yield* wait(rnd(.12,.4))}
      fun-=t-was;
    }
    A.see=null;A.mood='';pose('sit');yield* glance(1.5);
    A.busy=false;A.bored=rnd(9,20);A.pet=0;
    yield* wash(rnd(3,5),'paw');
  }
  // Woken by a toy: one eye, both eyes, and then it cannot help it.
  function* roused(){
    A.busy=true;yield* wait(.3);
    if(A.mode==='curl')yield* change('side');
    pose('loaf',4);A.see=hand;A.blink=1;yield* wait(.9);
    if(fresh2())yield* tease();else{A.see=null;A.busy=false;A.bored=2;yield* nap()}
  }
  // It lies still on the ground: a careful nose.
  function* sniff(){
    A.busy=true;
    const r=A.room,x=clamp(hand.x,r.x+24,r.x+r.w-24),side=Math.sign(x-A.x)||1;
    A.see=hand;yield* wait(.5);
    if(Math.abs(x-A.x)>34)yield* walk(x-side*30,20);
    pose('hold',3);A.p.f1x=Math.min(A.p.f1x,16);yield* wait(.5);
    for(let s=0;s<2.200;){s+=yield;A.offset=Math.sin(s*9)*.5}
    A.offset=0;A.blink=1;pose('sit',4);A.mood='glad';yield* wait(1.200);A.mood='';A.see=null;
    A.busy=false;A.bored=rnd(3,7);yield* glance(rnd(3,6));
  }
  // Stroked for too long. First the ears say so, then every hair does.
  function* bristle(){
    A.busy=true;A.purr=0;A.pet=0;
    const from=hand?Math.sign(hand.x-A.x)||A.dir:A.dir,sill=A.at==='sill',r=A.room;
    if(A.mode==='curl'||A.mode==='flat'||A.mode==='back'){A.mode='side';A.p={...poses.crouch}}
    A.rot=0;A.dir=A.flip=from;A.mode='puff';A.puff=0;
    const x0=A.x,y0=A.y,x=sill?x0:clamp(x0-from*58,r.x+26,r.x+r.w-26);
    for(let u=0;u<1;){u=Math.min(1,u+(yield)*2.500);A.puff=clamp(u*2.200);A.x=lerp(x0,x,ease(u));A.y=y0-(sill?12:22)*4*u*(1-u)}
    A.y=y0;
    for(let s=rnd(2.200,3);s>0;)s-=yield;
    for(let u=0;u<1;){u+=(yield)*1.400;A.puff=1-ease(u)}
    A.mode='side';A.p={...poses.stand};pose('stand');A.puff=0;A.bored=rnd(14,24);A.calm=20;yield* wait(.3);
    if(sill){yield* leap(clamp(x0-40,r.x+40,r.x+r.w-40),r.floor,14,.15);A.at='floor'}
    // Away from that hand, and then it has to put its fur in order again.
    const next=alone?null:free().find(q=>beside(q,r));
    if(next&&Math.random()<.5)yield* visit(next);
    else yield* walk(from>0?Math.max(r.x+34,A.x-rnd(90,190)):Math.min(r.x+r.w-34,A.x+rnd(90,190)),46);
    A.dir=-A.dir;yield* wait(.4);A.busy=false;
    yield* wash(rnd(6,9),pick(['side','cello','paw']));
  }
  // Something rushed past. Straight up, all four paws in the air.
  function* fright(){
    A.busy=true;const y0=A.y,mode=A.mode;A.purr=0;
    if(mode!=='side'){A.mode='side';A.p={...poses.loaf}}
    A.mode='puff';
    for(let u=0;u<1;){u=Math.min(1,u+(yield)*2.300);A.puff=clamp(u*4)*(1-.3*u);A.y=y0-24*4*u*(1-u)}
    A.y=y0;for(let u=0;u<1;){u+=(yield)*2;A.puff=.7*(1-ease(u))}
    A.mode='side';A.p={...poses.crouch};pose('crouch');A.puff=0;yield* wait(.6);A.busy=false;A.bored=3;
    pose('sit');yield* glance(3);
  }
  // ---------- Small game: a cicada on the edge of a pane, a grasshopper, a mouse.
  function flee(q){
    if(q.off)return;
    q.off=.01;q.to=q.to||1;
  }
  function* arrive(q,x,y,v){
    // The way each of them moves.
    for(let s=0;s<9;){
      const dt=yield;s+=dt;
      const dx=x-q.x,dy=y-q.y,d=Math.hypot(dx,dy);
      if(q.kind==='cicada'){
        if(d<v*dt+1){q.x=x;q.y=y;break}
        const m=Math.min(v,30+d*1.600);q.x+=dx/d*m*dt+Math.sin(t*11)*.5;q.y+=dy/d*m*dt+Math.cos(t*9)*.4;q.a=Math.atan2(dy,dx)*.4;q.fly=true;
      }else{
        q.to=Math.sign(dx)||q.to;
        if(Math.abs(dx)<2){q.y=y;q.hop=0;break}
        if(q.kind==='hopper'){q.beat=(q.beat||0)+dt;const u=(q.beat%1.150)/.5;if(u<1){q.x+=Math.sign(dx)*Math.min(Math.abs(dx),62*dt);q.hop=16*4*u*(1-u)}else q.hop=0}
        else{const run2=Math.sin(s*2.300)>-.35;if(run2)q.x+=Math.sign(dx)*Math.min(Math.abs(dx),v*dt)}
      }
    }
    q.fly=false;q.here=true;
  }
  function* hunt(what){
    yield* rise();
    const r=A.room,side=A.x<r.x+r.w/2?1:-1,edge=side>0?r.x+r.w:r.x,kind2=what||pick(['cicada','cicada','hopper','mouse']);
    const q=game={kind:kind2,x:edge+side*14,y:r.floor-3,to:-side,a:0,life:0,room:r,hop:0};
    const x=kind2==='cicada'?edge-side*5:clamp(A.x+side*rnd(110,210),r.x+44,r.x+r.w-44);
    if(kind2!=='cicada'&&Math.abs(x-A.x)<70){game=null;yield* walk(side>0?r.x+44:r.x+r.w-44);return}
    if(kind2==='cicada')Object.assign(q,{x:edge-side*rnd(60,130),y:r.floor-rnd(190,250)});
    pose('sit');
    const come=arrive(q,x,kind2==='cicada'?r.floor-rnd(50,72):r.floor-3,kind2==='mouse'?86:92);
    A.see=q;
    for(let d=0;;){if(come.next(d).done)break;d=yield;if(!game)return}
    if(kind2==='cicada'){q.a=-side*Math.PI/2;q.sings=true}
    yield* wait(rnd(1.200,2.600));
    if(!game)return;
    // Low, slowly, every paw on its own.
    yield* face(Math.sign(q.x-A.x)||side);pose('crouch',4);yield* wait(.7);
    const near2=q.x-side*(kind2==='cicada'?44:62);
    if((near2-A.x)*side>6)yield* walk(near2,22,true);
    pose('crouch');A.see=q;
    for(let s=0;s<1.500;){s+=yield;A.offset=Math.sin(s*16)*1.300*clamp(s*2)}
    A.offset=0;
    if(!game)return;
    q.sings=false;
    const won=Math.random()<.7;
    if(!won){q.to=kind2==='cicada'?-side:side;flee(q)}
    if(kind2==='cicada')yield* swat(clamp(r.floor-q.y-24,16,60),side*16);
    else yield* leap(clamp(q.x-side*14,r.x+26,r.x+r.w-26),r.floor,26,.04);
    if(!won){
      A.see=q;pose('sit');yield* wait(2.200);A.see=null;
      // That was exactly what it had in mind.
      yield* wash(rnd(4,6),'paw');return;
    }
    game=null;pose('hold',14);A.see=null;yield* wait(.5);
    yield* triumph(kind2);
  }
  // Head up, tail up: everybody shall see it. It brings it to the hand, if there is one.
  function* triumph(what){
    A.prey=what;A.mood='glad';A.strut=true;pose('strut',6);yield* wait(.7);
    const r=A.room,near2=()=>hand&&t-hand.t<45&&inRoom(A.room);
    if(near2()){const x=clamp(hand.x,A.room.x+34,A.room.x+A.room.w-34),side=Math.sign(x-A.x)||1;if(Math.abs(x-A.x)>30)yield* parade(x-side*24)}
    else{
      const next=alone?null:free().find(q=>beside(q,r)&&Math.abs(q.floor-r.floor)<70);
      yield* parade(A.x<r.x+r.w/2?r.x+r.w-52:r.x+52);
      if(next&&Math.random()<.6){const side=next.x>r.x?1:-1;yield* parade(side>0?r.x+r.w-30:r.x+30);A.strut=false;yield* leap(side>0?next.x+Math.min(44,next.w*.4):next.x+next.w-Math.min(44,next.w*.4),next.floor,22,.3);A.strut=true;yield* parade(A.x+side*50)}
    }
    A.strut=false;pose('pride',5);A.shine=1;yield* wait(rnd(4,6));
    // It lays it down. A cicada may not be as dead as it looked.
    pose('hold',6);yield* wait(.5);
    gift={kind:what,x:A.x+A.dir*30,y:A.room.floor-3,to:A.dir,t:0,room:A.room};A.prey='';A.mood='';A.shine=0;yield* wait(.3);
    pose('sit');A.see=gift;yield* wait(rnd(1.200,2.200));
    if(what!=='feather'&&Math.random()<.45){
      const g2=gift;gift=null;game={kind:what,x:g2.x,y:g2.y,to:g2.to,a:0,life:1,room:g2.room,hop:0};flee(game);A.see=game;A.twitch=1;yield* wait(1.800);A.see=null;
      yield* wash(rnd(4,6),'paw');return;
    }
    A.see=null;A.mood='glad';yield* wait(1.200);A.mood='';
    yield* glance(rnd(3,6));
  }
  function* parade(x){
    const to=Math.sign(x-A.x)||1,r=A.room;x=clamp(x,r.x+26,r.x+r.w-26);
    yield* face(to);pose('strut',7);A.walk=1;
    while((x-A.x)*to>1){const dt=yield,step=Math.min(27*dt,Math.abs(x-A.x));A.x+=to*step;A.gait+=step/K*.0365}
    A.walk=0;
  }
  function* settle(){A.mode='side';A.rot=0;A.at='';if(A.room){A.y=A.room.floor;A.x=clamp(A.x,A.room.x+20,A.room.x+A.room.w-20)}pose('sit');yield* glance(3)}
  // Several panes: around the house.
  function* roam(){
    const all=free(),first=all.length?all.reduce((a,b)=>a.x<b.x?a:b):null;
    if(!first){yield* wait(1);return}
    if(!A.room||!rooms.has(A.room.host)){
      A.room=first;A.mode='side';A.rot=0;A.y=first.floor;A.x=first.x<6?-46:first.x-20;
      yield* walk(first.x+Math.min(first.w*.42,150));yield* sit(3.5);
      yield* visit();yield* sit(4);
    }
    for(;;){
      if(now()-A.room.worked<20000||!A.room.open){
        const away2=free();
        if(!away2.length){yield* wait(1);continue}
        yield* wake();yield* visit(away2.find(q=>beside(A.room,q)||Math.abs(q.x-A.room.x)<9));continue;
      }
      const tired=clamp((age-80)/260),wide=A.room.w>230;
      const what=[['visit',2.7-.9*tired],['walk',1.5-.8*tired],['sit',1.7],['wash',1],['scratch',1.15-.4*tired],['play',wide&&!ball?.9-.6*tired:0],['chase',wide?.6-.35*tired:0],['hunt',wide&&!game?1.1-.6*tired:0],['nap',.35+1.7*tired]];
      let q=rnd(what.reduce((n,x)=>n+x[1],0)),name='sit';
      for(const [k,w] of what)if((q-=w)<0){name=k;break}
      if(name===A.did&&name!=='visit')continue;
      A.did=name;
      yield* ({visit,sit,wash,scratch,play,chase,hunt,nap,walk:function*(){yield* walk(spot(A.room));yield* glance(rnd(1.5,4))}})[name]();
      yield* glance(rnd(2.5,7));
      // After a nap it likes to be somewhere else.
      if(name==='nap'&&Math.random()<.6)yield* visit();
    }
  }
  // It only sleeps. First it nods, then it rolls up, later it lies on its side, and in
  // the end flat on its back. Whoever strokes it for long enough makes it look for another
  // place. If somebody works in its pane, it moves over to a quiet one.
  const wordy=r=>(r.host.querySelector('.lib-body')?.textContent||'').trim().length;
  function* doze(){
    const all=free();
    if(!A.room||!rooms.has(A.room.host)){
      if(!all.length){yield* wait(1);return}
      const blank=all.filter(r=>wordy(r)<40&&r.w>150),r=pick(blank.length&&Math.random()<.75?blank:all),side=r.x<6?1:r.x+r.w>canvas.clientWidth-6?-1:pick([-1,1]);
      Object.assign(A,{room:r,mode:'side',rot:0,at:'',y:r.floor,x:side>0?r.x-46:r.x+r.w+46,peep:r});A.dir=A.flip=side;
      yield* walk(corner(r,side),32);A.peep=null;yield* glance(2);
    }
    const busy=()=>now()-A.room.worked<20000||!A.room.open,away2=()=>busy()&&free().some(q=>q!==A.room);
    if(busy()){
      if(!away2()){yield* wait(1);return}
      yield* wake();yield* visit();yield* walk(corner(A.room,A.dir),30);return;
    }
    const rest=function*(s){for(;s>0;){s-=yield;if(away2())return false}return true};
    A.slept=0;pose('loaf',3);A.swing=.4;
    if(!(yield* rest(rnd(5,8))))return;
    pose('nod',1.2);A.nod=1;
    if(!(yield* rest(rnd(14,22))))return;
    A.nod=0;yield* change('curl');
    if(!(yield* rest(rnd(95,130))))return;
    A.want=poses.sprawl;A.p={...poses.sprawl};A.speed=4;A.swing=.25;yield* change('side');
    if(!(yield* rest(rnd(110,150))))return;
    for(;;){
      yield* change('flat');
      if(!(yield* rest(rnd(150,280))))return;
      // Over to the other side for a while.
      A.want=poses.sprawl;A.p={...poses.sprawl};A.swing=.25;yield* change('side');if(Math.random()<.5)yield* flipOver();
      if(!(yield* rest(rnd(40,80))))return;
    }
  }
  function* flipOver(){for(let u=0;u<1;){u+=(yield)*2.2;A.squash=1-.3*Math.sin(Math.PI*clamp(u));if(u>.5&&!A.over){A.over=true;A.dir*=-1;A.flip=A.dir}}A.over=false;A.squash=1}
  // Near one of the lower corners, where the lines are seldom full.
  const corner=(r,side)=>{const pad=Math.min(rnd(58,120),r.w*.5);return side<0||r.w>260&&Math.random()<.6?r.x+r.w-pad:r.x+pad};
  // One pane: the window.
  function windowIn(r){
    const W=clamp(r.w*.5,118,214),H=clamp(Math.min(W*.86,(r.floor-r.top)*.4),86,184);
    return {W,H,x:r.w<300?r.x+(r.w-W)/2:r.x+r.w-W-34,y:r.floor-40,fade:0,born:t};
  }
  const seat=()=>view.x+view.W*.42;
  function* gaze(s){
    pose('sit');yield* turnTo('back');
    for(let next=1.5;s>0;){const dt=yield;s-=dt;if((next-=dt)<0){next=rnd(3,7);A.aim={turn:pick([-1,-.5,0,0,.5,1])*rnd(.6,1),up:rnd(0,.6),low:0,wag:0};if(Math.random()<.4)A.twitch=1}}
    A.aim={turn:0,up:0,low:0,wag:0};
  }
  function* birdwatch(){
    // It comes to the branch; the cat cannot take its eyes off it.
    const w=view,b=bird={x:-30,y:-w.H*rnd(.7,.95),to:1,k:.8,life:0,out:true};
    const see=()=>{A.aim={...A.aim,turn:clamp((b.x-w.W*.42)/(w.W*.42),-1,1),up:clamp(-b.y/w.H*1.3)}};
    for(const [goal,v,stay] of [[[w.W*.62,-w.H*.65],52,rnd(4,7)],[[w.W*.48,-w.H*.62],46,rnd(3,5)]]){
      const go=flight(b,...goal,v);
      for(let d=0;;){const q=go.next(d);if(q.done)break;d=yield;see();if(!view)return}
      b.idle=rnd(TAU);
      for(let s=stay;s>0;){s-=yield;see();if(!view)return}
    }
    if(Math.random()<.42){b.to=-1;away(b);b.up=26;for(let s=3;s>0;){s-=yield;see();if(!view)return}return}
    // That is too much. Out it goes.
    A.aim={...A.aim,low:1,wag:1};yield* wait(1.7);
    if(!view)return;
    b.to=Math.random()<.5?-1:1;away(b);b.up=20;A.aim={turn:0,up:0,low:0,wag:0};
    const side=b.to;
    A.mode='side';A.dir=A.flip=side;pose('leap',30);A.p={...poses.leap};
    const x0=seat(),y0=w.y;
    for(let u=0;u<1;){u=Math.min(1,u+(yield)*1.500);A.inside=u<.35;A.x=x0+side*26*u;A.y=y0-26*4*u*(1-u)+13*u;A.small=1-.16*u;if(!view)return}
    // Only its back shows above the sill.
    pose('stand',12);A.walk=1;
    while(A.x>w.x-60&&A.x<w.x+w.W+60){const dt=yield;A.x+=side*74*dt;A.gait+=74*dt/K*.03;if(!view)return}
    A.walk=0;A.away=true;yield* wait(rnd(4,9));
    if(!view)return;
    // Back again, as if nothing had happened. Or with something in its mouth.
    const got=Math.random()<.6?pick(['cicada','cicada','hopper','mouse','feather']):'';
    A.away=false;A.mode='peek';A.x=seat();A.y=w.y;A.dir=1;A.flip=1;A.small=1;A.prey=got;A.mood=got?'glad':'';
    for(let u=0;u<1;){u+=(yield)*1.600;A.peek=ease(u)}
    yield* wait(2.4);
    A.mode='side';A.inside=true;pose('crouch',30);A.p={...poses.crouch};A.peek=0;
    if(got){pose('pride',5);A.shine=1;yield* wait(rnd(3,4.5));A.shine=0;if(!view)return;const r=A.room;yield* leap(clamp(w.x-34,r.x+40,r.x+r.w-40),r.floor,14,.3);A.at='floor';yield* triumph(got);return 'floor'}
    pose('stand');yield* wait(.8);yield* sit(2);yield* wash(rnd(4,7));
  }
  function* home(){
    const r=free()[0];
    if(!r){yield* wait(.5);return}
    if(!view||view.gone)view=windowIn(r);
    const w=view;
    if(A.room!==r){A.room=r;A.mode='side';A.rot=0;A.y=r.floor;const near2=w.x-r.x<r.x+r.w-w.x-w.W;A.x=near2?r.x-44:r.x+r.w+44;A.dir=A.flip=near2?1:-1}
    const under=()=>w.x>r.x+90?w.x-18:w.x+w.W*.3,floor=()=>clamp(w.x-40,r.x+40,r.x+r.w-40),up3=function*(){yield* walk(under(),32);yield* leap(seat(),w.y,34,.6);A.at='sill'};
    if(A.at==='sill'&&Math.abs(A.y-w.y)<3){yield* wait(.3)}
    else{
      A.at='';A.y=r.floor;
      yield* wait(1.2);
      yield* walk(under(),34);
      A.see={x:w.x+w.W/2,y:w.y-w.H*.6};pose('sit');yield* wait(2);A.see=null;
      yield* leap(seat(),w.y,34,.6);
      A.at='sill';
    }
    let next=rnd(16,28);
    for(;;){
      const s=rnd(12,24);yield* gaze(s);next-=s;
      const tired=clamp((age-100)/260);
      if(next<0){next=rnd(45,100);if((yield* birdwatch())==='floor')yield* up3();continue}
      const q=Math.random();
      if(q<.2+.3*tired){yield* turnTo('side');yield* nap(rnd(45,110))}
      else if(q<.44){yield* turnTo('side');yield* wash()}
      else if(q<.86){
        // Down to the floor: the edge of the pane has to be scratched, or something moves there.
        yield* turnTo('side');yield* leap(floor(),r.floor,14,.35);A.at='floor';
        if(q<.62)yield* scratch();
        else if(q<.78&&r.w>250)yield* hunt();
        else{yield* walk(spot(r));yield* sit(rnd(4,9))}
        yield* up3();
      }
    }
  }

  // ---------- One moment
  function step(dt){
    t+=dt;age+=dt;
    if(now()-looked>300){looked=now();layout()}
    const list=open(),all=free(),one=rooms.size===1;
    // Somebody writes in its only pane: it leaves the last lines free for a while.
    fade=clamp(fade+(ending||!list.length||!all.length?-dt/(ending||1.55):dt*.8));
    if(ending&&fade<=0)return stop();
    if(!list.length)return;
    if(one!==alone&&kind==='doze')alone=one;
    if(one!==alone){
      alone=one;bird=ball=null;
      if(!one&&view){
        // More room to live in: down from the sill, and the window goes.
        const w=view,r=A.room,sill=A.at==='sill';w.gone=true;A.at='';
        if(A.away||!A.inside||A.mode==='peek')Object.assign(A,{mode:'side',rot:0,x:w.x+w.W*.42,y:w.y,p:{...poses.sit},want:poses.sit});
        act(sill&&r?(function*(){yield* leap(clamp(w.x-30,r.x+30,r.x+r.w-30),r.floor,14,.35);yield* glance(2)})():null);
      }else act(A.mode==='curl'?wake():A.rot?settle():null);
    }
    if(A.room&&!rooms.has(A.room.host)){
      // Its pane is needed for work: over to the next one.
      const old=A.room,next=all.find(q=>beside(old,q))||all[0];
      ball=bird=null;A.mode='side';A.rot=0;A.at='';
      if(!next){A.room=null;act(null)}
      else{
        const side=next.x>=old.x?1:-1,x=clamp(side>0?next.x+44:next.x+next.w-44,next.x+24,next.x+next.w-24);
        A.room=next;act((function*(){yield* leap(x,next.floor,30,.12);yield* sit(3)})());
      }
    }
    const h=hand&&t-hand.t<.35?hand:null,a0=A;
    a0.bored=Math.max(0,a0.bored-dt);a0.calm=Math.max(0,a0.calm-dt);a0.shock=Math.max(0,a0.shock-dt);
    if(kind==='cat'&&!a0.busy&&!a0.away&&a0.inside&&a0.mode!=='peek'&&!a0.rot&&!a0.prey&&a0.room&&(a0.at==='sill'||Math.abs(a0.y-a0.room.floor)<2)&&all.includes(a0.room)&&fade>.9){
      const asleep=a0.mode==='curl'||a0.want===poses.sprawl,x=h?(h.x-a0.x)*(a0.mode==='back'?Math.sign(h.x-a0.x)||1:a0.dir):0,up=h?a0.y-h.y:0,body=h&&Math.abs(h.x-a0.x)<30&&up>-6&&up<58;
      if(h&&h.v>2300&&a0.shock<=0&&Math.hypot(h.x-a0.x,up-24)<84){a0.shock=rnd(30,60);if(Math.random()<.6)react(fright())}
      // A hand on its way to the cat may stroke it. One that dances about in front of it is a toy.
      const dances=h&&!body&&!a0.bored&&h.v>24&&Math.abs(x)<(a0.at==='sill'?140:178)&&up>-46&&up<132;
      // Behind its back it takes a moment longer, and longer still while it sleeps.
      a0.tempt=dances?a0.tempt+dt*(asleep?.38:x>-34?1:.6):Math.max(0,a0.tempt-dt*.6);
      if(a0.busy);
      else if(dances){if(a0.tempt>.5+a0.pet*.3){a0.tempt=0;react(asleep?roused():tease())}}
      else if(hand&&!a0.bored&&!asleep&&a0.at!=='sill'&&t-hand.t>1.400&&t-hand.t<4&&(hand.x-a0.x)*a0.dir>26&&(hand.x-a0.x)*a0.dir<190&&a0.y-hand.y<64&&a0.y-hand.y>-8&&inRoom(a0.room)&&hand.sniffed!==true){hand.sniffed=true;react(sniff())}
    }
    if(!script)script=kind==='doze'?doze():one?home():roam();
    // While it is being stroked it stays where it is.
    if(kind==='cat'&&!A.busy&&!A.walk&&!A.rot&&A.inside&&t-(A.stroked??-9)<.8);
    else if(script.next(dt).done)script=null;
    const a=A,k=1-Math.exp(-dt*a.speed);
    for(const key of keys)a.p[key]+=(a.want[key]-a.p[key])*k;
    a.flip+=(a.dir-a.flip)*(1-Math.exp(-dt*13));
    a.sway=Math.sin(t*1.15)*.75*a.swing+Math.sin(t*.47)*.35*a.swing;
    // Eyes and head follow what it is interested in: the bird, the ball or a hand.
    let see=a.see;
    const close=hand&&t-hand.t<4&&Math.hypot(hand.x-a.x,hand.y-(a.y-24))<130&&!a.walk;
    if(!see&&close&&a.mode==='side'&&a.want.eye>.2)see=hand;
    // In the hand it holds: chin up. Its tail says when it has had enough.
    if(a.pet>2.300&&!a.busy&&kind==='cat'){a.sway=Math.sin(t*7.500)*1.700;a.ear2=clamp((a.ear2||0)+dt*3)}else a.ear2=clamp((a.ear2||0)-dt*2);
    const lx=see?clamp((see.x-a.x)*a.dir/110,-1,1):0,ly=see?clamp((see.y-(a.y-34))/120,-1,1):0;
    a.look.x+=(lx-a.look.x)*(1-Math.exp(-dt*4));a.look.y+=(ly-a.look.y)*(1-Math.exp(-dt*4));
    if(see&&(see.x-a.x)*a.dir<-60&&!a.walk&&a.mode==='side'&&a.want===poses.sit)a.dir*=-1;
    for(const key of ['turn','up','low','wag'])a.back[key]+=((a.aim[key]||0)-a.back[key])*(1-Math.exp(-dt*(key==='turn'?3:4)));
    if((a.wink-=dt)<0){a.wink=rnd(2.5,7);a.blink=1}
    a.blink=Math.max(0,a.blink-dt*6);a.twitch=Math.max(0,a.twitch-dt*3);a.purr=clamp(a.purr-dt*.35);a.pet=Math.max(0,a.pet-dt*.13);
    if(a.room)a.dim+=((a.room.dim?1:0)-a.dim)*(1-Math.exp(-dt*3));
    if(view){view.fade=clamp(view.fade+(view.gone?-dt*.8:dt*.7));view.grown=(view.grown||0)+dt;if(view.gone&&!view.fade)view=null}
    // What it hunts, what it brought, and what its claws left behind.
    if(game){
      const q=game,r=q.room;q.life+=dt;
      if(q.off){
        q.off+=dt;q.sings=false;
        if(q.kind==='cicada'||q.kind==='feather'){q.fly=true;q.a*=Math.exp(-4*dt);q.x+=q.to*(70+30*q.off)*dt;q.y-=(74-10*q.off)*dt+Math.sin(t*12)*.6}
        else if(q.kind==='hopper'){const u=(q.off%.62)/.46;if(u<1){q.x+=q.to*150*dt;q.hop=30*4*u*(1-u)}else q.hop=0}
        else q.x+=q.to*150*dt;
        if(q.x<r.x-22||q.x>r.x+r.w+22||q.y<Math.max(-20,r.top-30)||q.off>7)game=null;
      }
    }
    if(gift&&((gift.t+=dt)>75||!rooms.has(gift.room.host)||!gift.room.open))gift=null;
    for(const m of marks)m.t+=dt;
    if(marks.length&&marks[0].t>80)marks.shift();
    for(const q of bits){q.t+=dt;if(q.y<q.low){q.vy+=70*dt;q.vx*=Math.exp(-1.5*dt);q.x+=q.vx*dt;q.y=Math.min(q.low,q.y+q.vy*dt);q.a+=q.va*dt}}
    bits=bits.filter(q=>q.t<7);
    // Asleep: breath, a z, a dream, a paw that runs after something.
    const asleep=kind==='doze'&&!a.walk&&(a.mode==='curl'||a.mode==='flat'||a.want===poses.sprawl||a.nod);
    a.slept=asleep?(a.slept||0)+dt:0;a.kick=Math.max(0,(a.kick||0)-dt*.45);
    if(asleep&&a.slept>12){
      if((a.nextZ=(a.nextZ??4)-dt)<0){a.nextZ=a.runs>0?1.3:rnd(7,15);a.runs=a.runs>0?a.runs-1:Math.floor(rnd(3));visions.push({kind:'z',t:0,long:3.8,p:rnd(TAU)})}
      if((a.nextDream=(a.nextDream??rnd(50,90))-dt)<0){a.nextDream=rnd(90,170);visions.push({kind:'dream',t:0,long:9,of:pick(['fish','bird','ball'])});a.kick=1}
      if(Math.random()<dt*.035)a.kick=1;
      if(Math.random()<dt*.05)a.twitch=1;
    }
    for(const d of visions)d.t+=asleep?dt:dt*4;
    visions=visions.filter(d=>d.t<d.long);
    if(ball){
      ball.life+=dt;ball.v*=Math.exp(-dt*(Math.abs(ball.v)>30?.75:1.500));ball.vy=(ball.vy||0)+260*dt;ball.x+=ball.v*dt;ball.y+=ball.vy*dt;ball.a+=ball.v*dt/6.500;
      const r=ball.room,low=r.floor-6.500;if(ball.y>low){ball.y=low;ball.vy*=-.35}
      if(ball.x<r.x+7&&ball.v<0||ball.x>r.x+r.w-7&&ball.v>0)ball.v*=-.6;
      if(ball.gone&&(ball.end=(ball.end||0)+dt)>5)ball=null;
    }
    if(bird){
      const b=bird;b.life+=dt;
      if(b.off){b.x+=b.off*dt;b.y-=(b.up||50)*dt;b.off*=1+dt*.25;const w=b.out?view:null;if(!b.out&&(b.y<-20||b.x<-40||b.x>canvas.clientWidth+40)||b.out&&(!w||b.x<-40||b.x>w.W+40||b.y<-w.H-30))bird=null}
      else if(!b.fly&&b.idle!==undefined){const q=t*1.300+b.idle,hop=Math.sin(q*1.7);b.hop=Math.max(0,hop-.8)*22;b.nod=Math.max(0,Math.sin(q*2.3)-.6)*4;if(Math.random()<dt*.18)b.to*=-1}
    }
  }
  function paint(){
    // Fade the finished picture, not every whisker, path and shadow separately.
    // Otherwise overlapping opaque shapes shine through one another at the end.
    canvas.style.opacity=String(ease(fade));
    const dpr=canvas.width/Math.max(1,canvas.clientWidth),c=tint(Math.round(A.dim*12)/12);
    g.setTransform(dpr,0,0,dpr,0,0);g.globalAlpha=1;g.clearRect(0,0,canvas.clientWidth,canvas.clientHeight);
    const shadow=(x,y,w)=>{g.save();g.globalAlpha*=.13;g.fillStyle='#2a1a20';g.beginPath();g.ellipse(x,y,w,2.2,0,0,TAU);g.fill();g.restore()};
    if(view){
      const w=view,all=ease(w.fade);
      g.save();g.translate(w.x,w.y);w.fade2=all;g.globalAlpha=all;
      const v={...w,fade:all};
      g.save();g.beginPath();g.rect(0,-w.H,w.W,w.H);g.clip();outside(g,v,t,w.grown||0,bird?.out?bird:null,c);
      if(!A.inside&&!A.away&&A.mode==='side'){g.save();g.translate(A.x-w.x,A.y-w.y+8);one(c);g.restore()}
      g.restore();
      frameOf(g,v,t,w.grown||0,c,A.room?.accent||'#e08a6a');
      if(A.mode==='peek'){
        g.save();g.beginPath();g.rect(-20,-w.H,w.W+40,w.H+.500);g.clip();g.translate(A.x-w.x,0);g.scale(K,K);const hy=lerp(16,-9.500,A.peek);headOf(g,c,0,hy,0,0,0,1-A.blink,A.look,0,A.mood);if(A.prey){g.save();g.translate(0,hy+7);g.scale(.9,.9);catches[A.prey](g,c,t,true);g.restore()}g.restore();
      }
      sillOf(g,v,t,w.grown||0,c,A.room?.accent||'#e08a6a');
      if(A.mode==='peek'){g.save();g.beginPath();g.rect(-20,-40,w.W+40,44);g.clip();g.translate(A.x-w.x,lerp(10,.5,ease(A.peek*1.4)));g.scale(K,K);for(const d of [-1,1]){const paw=new Path2D();paw.ellipse(d*9,-.500,3.800,3.200,0,0,TAU);inked(g,c,[{path:paw,c:c.fur}])}g.restore()}
      g.restore();
    }
    g.globalAlpha=1;
    // Its only pane has walls: it comes in from behind the edge.
    g.save();const wall=A.peep||alone&&A.room;if(wall){g.beginPath();g.rect(wall.x,wall.top,wall.w,wall.floor-wall.top+6);g.clip()}
    actors(c,shadow);
    g.restore();
  }
  function actors(c,shadow){
    g.lineCap='round';
    for(const m of marks){
      const a=ease(m.t*3)*(1-ease((m.t-55)/25)),dark=A.room?.dim;
      for(let i=0;i<m.n;i++)for(const [dx,paint,w,k] of [[.8,dark?'#ffffff':'#ffffff',1.100,.42],[0,c.line,1.300,.5]]){
        g.globalAlpha=a*k;g.strokeStyle=paint;g.lineWidth=w;g.beginPath();const x=m.x-m.side*(i*3.100)+dx,y=m.y+i*1.600;g.moveTo(x,y);g.quadraticCurveTo(x-m.side*1.200,y+m.l*.5,x+m.side*.4,y+m.l-i*1.500);g.stroke();
      }
    }
    g.globalAlpha=1;
    for(const q of bits){g.save();g.globalAlpha*=(1-ease((q.t-4.500)/2.500))*.8;g.translate(q.x,q.y);g.rotate(q.a);g.strokeStyle=A.room?.accent||c.patch;g.lineWidth=1.400;g.beginPath();g.moveTo(-q.l/2,0);g.quadraticCurveTo(0,-1.800,q.l/2,0);g.stroke();g.restore()}
    if(gift){g.save();g.globalAlpha*=ease(gift.t*4)*(1-ease((gift.t-66)/9));shadow(gift.x,gift.room.floor,8);g.translate(gift.x,gift.y);g.scale(gift.to,1);if(gift.kind==='mouse'||gift.kind==='hopper'){g.translate(0,-1);g.scale(1,-.9)}catches[gift.kind](g,c,0,false);g.restore()}
    if(game){
      const q=game;g.save();g.globalAlpha*=ease(q.life*3);
      if(q.kind!=='cicada')shadow(q.x,q.room.floor,7*(1-q.hop/60));
      g.translate(q.x,q.y-q.hop);
      if(q.kind==='cicada'){g.scale(q.here&&!q.off?1:q.to,1);g.rotate(q.here&&!q.off?q.a:(q.a||0)*q.to);if(q.fly)g.scale(1,.8+.2*Math.sin(t*70))}else{g.scale(q.to,1);if(q.kind==='mouse'&&!q.here)g.rotate(Math.sin(t*22)*.05)}
      g.scale(1.18,1.18);catches[q.kind](g,c,t,false);g.restore();
      if(q.sings){
        // It sings.
        g.save();g.strokeStyle=c.line;g.lineWidth=1.100;for(let i=0;i<3;i++){const u=(t*1.100+i/3)%1;g.globalAlpha=Math.sin(u*Math.PI)*.42;g.beginPath();g.arc(q.x+q.to*7,q.y,6+u*13,q.to>0?-.75:Math.PI-.75,q.to>0?.75:Math.PI+.75);g.stroke()}g.restore();
      }
    }
    if(ball){
      const a=ball.gone?1-ease((ball.end||0)-3.500):ease(ball.life*3);
      g.save();g.globalAlpha*=a;shadow(ball.x,ball.room.floor,6);g.translate(ball.x,ball.y);g.rotate(ball.a);g.fillStyle=ball.paint;g.strokeStyle=c.line;g.lineWidth=1.300;g.beginPath();g.arc(0,0,6.500,0,TAU);g.fill();g.stroke();g.globalAlpha*=.5;g.lineWidth=1;g.beginPath();g.arc(-3,-3.500,6,.1,1.5);g.moveTo(3.500,-5);g.arc(5,3,6.500,3,4.300);g.stroke();g.restore();
    }
    if(bird&&!bird.out){if(!bird.fly)shadow(bird.x,A.room?.floor??bird.y,7);birdie(g,c,bird,t)}
    if(A.away||A.mode==='peek'||!A.inside)return;
    if(!A.rot){const base=A.at==='sill'?null:A.room?.floor;if(base&&base-A.y<90){g.save();g.globalAlpha*=clamp(1-(base-A.y)/90);shadow(A.x,base,A.mode==='flat'?31:A.mode==='curl'?22:23);g.restore()}}
    g.save();g.translate(A.x+A.offset,A.y);one(c);g.restore();
    if(A.shine){
      const x=A.x+A.dir*12,y=A.y-54;g.save();g.fillStyle='#f0b843';
      for(const [dx,dy,r,f] of [[-17,-3,4.600,0],[14,-8,3.600,2.1],[25,8,2.800,4.1]]){const k=Math.max(0,Math.sin(t*2.300+f));if(!k)continue;g.globalAlpha=k;g.beginPath();const px=x+dx,py=y+dy,q=r*(.6+.4*k)*K;g.moveTo(px,py-q);g.quadraticCurveTo(px,py,px+q,py);g.quadraticCurveTo(px,py,px,py+q);g.quadraticCurveTo(px,py,px-q,py);g.quadraticCurveTo(px,py,px,py-q);g.fill()}
      g.restore();
    }
    if(visions.length){
      const to=A.dir,[hx,hy]=A.mode==='curl'?[12,-20]:A.mode==='flat'?[26,-20]:[A.p.cx+4,A.p.cy-10];
      g.save();g.globalAlpha=1;dreams(g,c,visions,A.x+to*hx*K,A.y+hy*K,A.x+to*78>(A.room?.x??0)+(A.room?.w??1e4)||A.x+to*78<(A.room?.x??0)?-to:to,A.room?.accent||'#e08a6a');g.restore();
    }
    if(A.purr>.35){
      // Purring.
      g.save();g.globalAlpha=ease((A.purr-.35)*2)*.6;g.strokeStyle=c.line;g.lineWidth=1.200;g.lineCap='round';
      const side=A.dir,x=A.x+side*(A.mode==='curl'?34:30),y=A.y-(A.mode==='curl'?24:46);
      for(let i=0;i<2;i++){const q=(t*.7+i*.5)%1;g.globalAlpha=Math.sin(q*Math.PI)*.55;g.beginPath();g.arc(x,y-i*2,4+q*7,side>0?-.7:Math.PI-.7,side>0?.5:Math.PI+.5);g.stroke()}
      g.restore();
    }
  }
  // The cat itself, at the origin.
  function one(c){
    const a=A,breath=.5+.5*Math.sin(t*(a.mode==='curl'||a.mode==='flat'||a.want===poses.sprawl||a.nod?1.150:1.9)),k=K*(a.small||1);
    g.rotate(a.rot);g.scale(k*(a.mode==='back'?1:a.flip)*a.turn,k*a.squash);
    if(a.mode==='curl'){curled(g,c,breath,a.twitch);return}
    if(a.mode==='flat'){flat(g,c,breath,Math.sin(t*9)*ease(a.kick||0),a.twitch);return}
    if(a.mode==='puff'){puffed(g,c,a.puff,t);return}
    if(a.mode==='back'){behind(g,c,{...a.back,wag:a.back.wag*Math.sin(t*15),sway:a.sway,breath,twitch:a.twitch});return}
    const p={...a.p};
    // The head gets heavier and heavier, then it jerks up a little.
    if(a.nod){const u=(t*.16)%1,q=u<.82?ease(u/.82):1-ease((u-.82)/.18);p.cy+=q*3.4;p.tilt+=q*.16}
    if(a.kick&&a.want===poses.sprawl){const q=Math.sin(t*9)*ease(a.kick)*1.6;p.f1x+=q;p.f2x-=q*.7;p.b1x+=q*.8}
    if(a.walk){
      // Four paws, one after the other; each stands still on the ground while the body passes.
      const S=a.trot?25:17,lift=a.trot?6.500:a.strut?7.200:4.4,at=f=>{const u=((a.gait+f)%1+1)%1;return u<.62?[S*(.5-u/.62),0]:[S*(-.5+(u-.62)/.38),-lift*Math.sin((u-.62)/.38*Math.PI)]};
      for(const [x,y,f,base] of [['b1x','b1y',0,-14],['f1x','f1y',.25,12],['b2x','b2y',.5,-15],['f2x','f2y',.75,11]]){const [dx,dy]=at(f);p[x]=base+dx+(a.want===poses.crouch?(x[0]==='f'?3:3):0);p[y]=dy}
      p.hy+=Math.sin(a.gait*TAU*2)*.5;p.sy+=Math.sin(a.gait*TAU*2+1.600)*.5;p.cy+=Math.sin(a.gait*TAU*2+.8)*.6;
      if(a.trot){const q=Math.sin(a.gait*TAU*2)*1.500;p.hy+=q;p.sy-=q;p.cy-=q*.8}
    }
    if(a.claw){p.f1y+=a.claw*5;p.f2y-=a.claw*5}
    if(a.lick){if(a.want===poses.wash)p.f1y+=a.lick*1.600;p.cy+=a.lick*1.200;if(a.want===poses.side)p.cx-=a.lick*1.100}
    if(a.ear2)p.ear+=a.ear2*.85;
    cat(g,p,{c,sway:a.sway,look:a.look,blink:a.blink,breath,purr:a.purr>.3&&!a.mood?1:0,twitch:a.twitch,mood:a.mood,prey:a.prey,t});
  }
  function tick(time){
    frame=0;
    if(!canvas||resting)return;
    const gap=time-last;
    // Asleep, it only breathes: a third of the pictures will do.
    const quiet=!ending&&fade===1&&(A.mode==='curl'||A.mode==='flat')&&!ball&&!bird&&!view&&!visions.length&&!A.kick;
    if(gap>=(quiet?82:31)){
      last=time;const dt=Math.min(.1,gap/1000);
      // If one thing it does should fail, it goes on with the next.
      try{step(dt);if(canvas)paint()}catch(e){window.reportError?.(e);script=null;if(A&&!A.room)A.hangs=false}
    }
    run();
  }
  function run(){if(!frame&&canvas&&!resting&&!still.matches)frame=requestAnimationFrame(tick)}
  function stop(){
    if(frame)cancelAnimationFrame(frame);
    frame=0;canvas?.remove();canvas=null;g=null;box=null;A=null;script=null;ball=bird=view=game=gift=null;visions=[];marks=[];bits=[];size='';ending=false;fade=0;age=0;rooms.clear();
  }
  // ---------- The same words as in season.js, for one pane each
  function start(host,what='cat'){
    const stage=host.closest('.deep-cols');
    if(!stage)return;
    if(box&&(box!==stage||what!==kind))stop();
    kind=what;
    if(!canvas){
      box=stage;canvas=document.createElement('canvas');canvas.className='deep-cat';canvas.setAttribute('aria-hidden','true');
      stage.parentElement.append(canvas);g=canvas.getContext('2d');A=fresh();last=performance.now();t=rnd(50);alone=false;looked=0;
    }
    ending=false;
    const old=rooms.get(host);
    rooms.set(host,Object.assign(old||{},{host,worked:-1e9}));
    layout();
    if(still.matches){
      // No motion wanted: it sleeps in the first pane.
      const r=open()[0];if(r){fade=1;A.room=r;A.mode='curl';A.x=r.x+r.w-60;A.y=r.floor;paint()}
    }
    run();
  }
  function finish(seconds){
    if(!canvas||ending)return;
    if(still.matches||fade<=0){stop();return}
    ending=seconds;run();
  }
  // During normal exits it carries on breathing. Only a new choice needs
  // the singleton stage immediately. Let the previous canvas dissolve in place.
  let tail=null;
  function clearTail(){
    if(tail){tail.animation.cancel();tail.picture.remove();tail=null}
    if(still.matches&&ending)stop();
  }
  function retire(seconds){
    if(!canvas)return;
    if(still.matches||fade<=0||!canvas.isConnected||!canvas.animate){stop();return}
    if(tail&&fade<.12){stop();return}
    clearTail();
    const picture=canvas;
    picture.className='deep-cat-out';
    const animation=picture.animate([{opacity:ease(fade)},{opacity:0}],{duration:seconds*1000,easing:'ease-in-out',fill:'forwards'});
    tail={picture,animation};
    animation.onfinish=()=>{picture.remove();if(tail?.picture===picture)tail=null};
    canvas=null;stop();
  }
  function quit(host,at=false,seconds=1.85){
    if(!rooms.has(host))return;
    if(rooms.size===1){if(at)stop();else finish(seconds);return}
    if(at||!ending)rooms.delete(host);
  }
  function stir(host,e){
    if(!canvas||!A)return;
    const b=canvas.getBoundingClientRect(),x=e.clientX-b.left,y=e.clientY-b.top,was=hand,far=was?Math.hypot(x-was.x,y-was.y):0,gap=was?(e.timeStamp-was.e)/1000:9;
    hand={x,y,t,e:e.timeStamp,v:gap<.2?lerp(was.v,far/Math.max(.006,gap),.55):0};
    // Close by, the ears hear it.
    if(kind==='doze'&&far>2&&t-(A.heard||0)>1.6&&Math.hypot(x-A.x,y-A.y+12)<96){A.heard=t;A.twitch=1}
    const low=A.mode==='curl'||A.mode==='flat'||A.want===poses.sprawl;
    if(A.away||A.walk||A.busy||A.prey||A.mode==='puff'||Math.abs(x-A.x)>(low&&A.mode!=='curl'?40:30)||y>A.y+4||y<A.y-(low?30:56))return;
    // Being stroked. It purrs, and after enough of it moves to another place. The cat
    // that is awake first lays back its ears, then every hair stands on end.
    if(far>1)A.stroked=t;
    A.pet+=Math.min(far,60)*.0035;A.purr=A.pet>2.300&&kind==='cat'?0:clamp(A.purr+far*.012);
    if(low&&far>3)A.twitch=Math.max(A.twitch,.7);
    if(A.mode==='flat'&&far>3)A.kick=Math.max(A.kick||0,.5);
    if(A.rot||!A.inside)return;
    if(kind==='cat'){if(A.pet>4&&A.calm<=0)react(bristle())}
    else if(A.pet>2.600){A.pet=0;act((function*(){yield* wait(.6);yield* wake();pose('stretch',4);yield* wait(1.8);pose('stand');yield* wait(.4);if(A.room){const r=A.room;if(alone)yield* walk(A.x>r.x+r.w/2?r.x+rnd(50,110):r.x+r.w-rnd(50,110),30);else yield* visit()}})())}
  }
  window.deskCat=Object.freeze({start,stir,quit,finish,retire,clearTail,work:host=>{const r=rooms.get(host);if(r)r.worked=now()},has:host=>rooms.has(host)&&!ending,
    rest(on){if(resting===on)return;resting=on;if(!on){last=performance.now();run()}},
    test:{poses,cat,curled,flat,puffed,catches,behind,coat,dusk,tint,state:()=>({A,rooms,view,ball,bird,fade,age,alone,kind,visions,game,gift,marks,hand}),
      play(name,arg){act(({play,chase,scratch,nap,sit,visit,hunt,tease,sniff,bristle,fright,triumph,wash:()=>wash(rnd(6,10),arg),birdwatch:function*(){yield* birdwatch();yield* gaze(20)}})[name](arg))},
      run(s){for(let k=0;k<s*30&&canvas;k++)step(dt0);if(canvas)paint()}}});
})();
