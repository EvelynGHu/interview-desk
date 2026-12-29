// 水墨. People, houses and trees painted with a brush, for the pictures seen from a train.
// Each is painted once on a small sheet, then the water does its work: soft pools, a darker
// rim, rough edges, and a hem where the brush runs dry. That takes time, so it is done a few
// lines at a time between two frames. Until a sheet is dry the plain shape stands in for it.
(()=>{
  'use strict';
  const {TAU,rnd,clamp,ease,still}=window.deskSeason.kit,{disc,limb}=window.deskCut;
  const {sin,cos,abs,min,max,hypot,floor,ceil,round,PI}=Math,lerp=(a,b,t)=>a+(b-a)*t;

  // ---------- Shapes. "x,y x,y* …" is a smooth outline, * is a corner.
  const kept=new Map();
  const points=s=>s.trim().split(/\s+/).map(q=>{const c=q.endsWith('*'),[x,y]=q.replace('*','').split(',').map(Number);return {x,y,c}});
  function shape(s,open=false){
    const key=open?'~'+s:s;let p=kept.get(key);if(p)return p;
    p=new Path2D();const q=points(s),n=q.length;
    const way=i=>{if(q[i].c)return [0,0];const a=q[open?max(0,i-1):(i-1+n)%n],b=q[open?min(n-1,i+1):(i+1)%n],l=hypot(b.x-a.x,b.y-a.y)||1;return [(b.x-a.x)/l,(b.y-a.y)/l]};
    p.moveTo(q[0].x,q[0].y);
    for(let i=0;i<(open?n-1:n);i++){const a=q[i],b=q[(i+1)%n],l=hypot(b.x-a.x,b.y-a.y)*.36,t=way(i),u=way((i+1)%n);p.bezierCurveTo(a.x+t[0]*l,a.y+t[1]*l,b.x-u[0]*l,b.y-u[1]*l,b.x,b.y)}
    if(!open)p.closePath();
    if(kept.size>600)kept.clear();
    kept.set(key,p);return p;
  }
  const sh=(g,c,...all)=>{if(!c)return;g.fillStyle=c;for(const s of all)g.fill(shape(s))};
  const ln=(g,c,w,s)=>{if(!c)return;g.strokeStyle=c;g.lineWidth=w;g.lineCap=g.lineJoin='round';g.stroke(shape(s,true))};
  const put=(g,x,y,f,sx=1,sy=sx,r=0)=>{g.save();g.translate(x,y);if(r)g.rotate(r);g.scale(sx,sy);f();g.restore()};
  // One stroke of the brush: points with half a width each.
  function stroke(g,c,p){
    const out=[],back=[],n=p.length;
    const at=(k,t)=>{const a=p[max(0,k-1)],b=p[k],d=p[min(n-1,k+1)],e=p[min(n-1,k+2)];return [0,1].map(i=>.5*(2*b[i]+(d[i]-a[i])*t+(2*a[i]-5*b[i]+4*d[i]-e[i])*t*t+(3*b[i]-a[i]-3*d[i]+e[i])*t*t*t)).concat(lerp(b[2],d[2],t*t*(3-2*t)))};
    const q=[];for(let k=0;k<n-1;k++)for(let i=0;i<8;i++)q.push(at(k,i/8));q.push(p[n-1]);
    q.forEach(([x,y,r],i)=>{const a=q[max(0,i-1)],b=q[min(q.length-1,i+1)],l=hypot(b[0]-a[0],b[1]-a[1])||1,X=-(b[1]-a[1])/l*r,Y=(b[0]-a[0])/l*r;out.push([x+X,y+Y]);back.push([x-X,y-Y])});
    g.fillStyle=c;g.beginPath();for(const [x,y] of out)g.lineTo(x,y);for(const [x,y] of back.reverse())g.lineTo(x,y);g.closePath();g.fill();
  }

  // ---------- Water
  const table=Float32Array.from({length:65536},Math.random);
  function grain(x,y){
    const X=floor(x),Y=floor(y),a=x-X,b=y-Y,u=a*a*(3-2*a),v=b*b*(3-2*b),i=X&255,j=(Y&255)*256,I=(X+1)&255,J=((Y+1)&255)*256;
    const p=table[i+j]+(table[I+j]-table[i+j])*u,q=table[i+J]+(table[I+J]-table[i+J])*u;return p+(q-p)*v;
  }
  function soften(A,w,h,r){
    // Three passes of a running mean are as good as a real blur.
    const B=new Float32Array(A.length),n=2*r+1;
    for(let k=0;k<2;k++){
      for(let y=0;y<h;y++){let t=0,o=y*w;for(let x=-r;x<=r;x++)t+=x>=0&&x<w?A[o+x]:0;for(let x=0;x<w;x++){B[o+x]=t/n;t+=(x+r+1<w?A[o+x+r+1]:0)-(x-r>=0?A[o+x-r]:0)}}
      for(let x=0;x<w;x++){let t=0;for(let y=-r;y<=r;y++)t+=y>=0&&y<h?B[y*w+x]:0;for(let y=0;y<h;y++){A[y*w+x]=t/n;t+=(y+r+1<h?B[(y+r+1)*w+x]:0)-(y-r>=0?B[(y-r)*w+x]:0)}}
    }
    return A;
  }
  // z: how many pixels one unit of the grain has. dry(x,y): 0 wet … 1 hardly any ink.
  function* soak(g,w,h,z,{rough=4.5,pool=.44,rim=.4,soft=9,dir='v',dry=null,shade=.16}={}){
    const S=g.getImageData(0,0,w,h),D=S.data,s=new Uint8ClampedArray(D),A=new Float32Array(w*h),seed=rnd(200);
    for(let i=0;i<A.length;i++)A[i]=s[i*4+3]/255;
    yield;soften(A,w,h,max(1,round(soft*z*.55)));yield;
    for(let y=0;y<h;y++){
      for(let x=0;x<w;x++){
        const i=y*w+x,o=i*4;if(A[i]<.006){D[o+3]=0;continue}
        const X=x/z+seed,Y=y/z,dx=((grain(X/26,Y/26)-.5)*2.6+(grain(X/7,Y/7+50)-.5)*.55)*rough*z,dy=((grain(X/26+90,Y/26)-.5)*2.6+(grain(X/7+70,Y/7)-.5)*.55)*rough*z;
        const fx=min(w-1.001,max(0,x+dx)),fy=min(h-1.001,max(0,y+dy)),x0=fx|0,y0=fy|0,a=fx-x0,b=fy-y0,p=(y0*w+x0)*4,q=p+w*4;
        const v=(s[p+3]*(1-a)*(1-b)+s[p+7]*a*(1-b)+s[q+3]*(1-a)*b+s[q+7]*a*b)/255;
        if(v<.01){D[o+3]=0;continue}
        const near=(a<.5?0:4)+(b<.5?0:w*4),c=s[p+near+3]?p+near:s[p+3]?p:s[p+7]?p+4:s[q+3]?q:q+4;
        const U=dir==='h'?Y:X,V=dir==='h'?X:Y,edge=max(0,1-A[i]-.18),t=grain(U*.2+V*.012,V*.011)*.5+grain(U*.62,V*.02+9)*.34+grain(X*.05,Y*.05+31)*.16,m=grain(X/46,Y/46+7)*.6+grain(X/17,Y/17)*.4;
        let k=(1-pool)+pool*m*1.5+rim*edge*1.2;if(dry)k*=min(1,max(0,(t-dry(x,y)*.8+.07)*6.5));
        const e=1-shade*min(1,edge*1.6)*(.5+m);
        D[o]=s[c]*e;D[o+1]=s[c+1]*e;D[o+2]=s[c+2]*e;D[o+3]=255*min(1,v*k);
      }
      if(y%10===9)yield;
    }
    g.putImageData(S,0,0);
  }

  // ---------- Sheets
  const sheets=new Map(),jobs=[];
  function* make(e,[x0,y0,x1,y1],res,passes){
    const w=max(2,ceil((x1-x0)*res)),h=max(2,ceil((y1-y0)*res)),all=document.createElement('canvas');all.width=w;all.height=h;const G=all.getContext('2d');
    for(const {paint,alpha=1,z=1,dry,...more} of passes){
      const one=document.createElement('canvas');one.width=w;one.height=h;const g=one.getContext('2d',{willReadFrequently:true});
      g.scale(res,res);g.translate(-x0,-y0);g.lineCap=g.lineJoin='round';paint(g);
      yield* soak(g,w,h,z*res,{...more,dry:dry&&((x,y)=>dry(x/res+x0,y/res+y0))});
      G.globalAlpha=alpha;G.drawImage(one,0,0);one.width=0;yield;
    }
    e.sheet=all;
  }
  // The dry sheet of that name, or nothing while it is still wet.
  function sheet(key,area,res,passes){
    let e=sheets.get(key);
    if(!e){
      e={area,sheet:null,job:null};e.job=make(e,area,res,passes());sheets.set(key,e);jobs.push(e);
      if(still.matches)work(1e9);
      if(sheets.size>190)for(const [k,q] of sheets){if(q.sheet){q.sheet.width=0;sheets.delete(k);break}}
    }else if(e.sheet){sheets.delete(key);sheets.set(key,e)}
    return e.sheet?e:null;
  }
  function work(ms=jobs.length>24?9:5){const end=performance.now()+ms;while(jobs.length){if(jobs[0].job.next().done)jobs.shift().job=null;if(performance.now()>end)return}}
  const lay=(g,e)=>g.drawImage(e.sheet,e.area[0],e.area[1],e.area[2]-e.area[0],e.area[3]-e.area[1]);
  const number=new WeakMap();let count=0;
  const id=c=>{let n=number.get(c);if(!n)number.set(c,n=++count);return n};

  // ---------- A face from the side, as in the old cut portraits
  const FACE='-2,-2.5 -2.5,-5.5 -4.9,-8.5 -5,-12.5 -2,-15.8 1.6,-15.7 3.9,-13.6 4.1,-11.7 4.7,-10.3 6.3,-8.5* 4.7,-7.9 5.2,-6.9 4.7,-6.3 5,-5.5 4.3,-3.9 2.6,-3.5 1.8,-2';
  const HAIR={
    low:['-2,-5 -5.8,-8.5 -5.6,-13.5 -1.6,-16.9 2.4,-16.5 4.3,-13 .8,-13 -.6,-9',[-5,-5,2.7,2.5]],
    bun:['-3,-6 -5.8,-9 -5.2,-13.8 -1.6,-17 2.4,-16.6 4.5,-13.2 1.2,-13.4 -1,-10.5',[-6.6,-13,2.9]],
    bob:['-4.4,-2* -6.6,-7 -6.2,-13.5 -2,-17.3 3,-16.6 5,-13* 1.4,-13 .8,-8 .4,-4.2*'],
    short:['-2.6,-5 -5.6,-9 -5.2,-14 -1,-17.6 4,-17 5.6,-14.3 3.4,-13.4 .4,-13 -.6,-10.4 -1.6,-8'],
    long:['-1.5,-8 .4,-12.8 4.2,-13.2 2.4,-16.8 -2,-17.2 -6.2,-13.5 -7,-6 -8.4,2 -12.5,9* -5,7 -2,1 -2,-4'],
    pony:['-2.6,-6 -.6,-12 4.2,-13.2 2.4,-16.8 -2,-17 -5,-14.5 -10,-15 -13.5,-9 -13,-2* -10.5,-7 -7.5,-10.5 -5,-9'],
    beard:['-2.6,-5 -5.6,-9 -5.2,-14 -1,-17 3.4,-16 4,-13.6 .4,-13 -.4,-9 1.6,-6.8 5,-6.6 5.8,-3 3.4,1.5 .6,-2'],
    brim:['-13.5,-10.8* -5.4,-13.8 -4.8,-19.5 1,-20.5 4.4,-18 5,-14.2 13.5,-13.8* 5,-11.6 -4,-11.4'],
    felt:['-8.6,-12.6* -5.2,-13.8 -4.6,-20 -.8,-19.2 3.6,-20.4 5,-14.2 10.2,-11.8* 3.5,-12.2 -4,-11.6'],
    peak:['-5.6,-11.5 -7,-16.5 -1,-19 6.2,-17.5 5,-13.4 9.2,-11.6* 4,-11.8'],
    wool:['-5.8,-9.5 -6,-14.5 -2,-19 2.5,-18.5 5.4,-13*',[-2,-20,2.3]]
  };
  function head(g,c,x,y,s,tilt=0,hair='',flip=1,hc=c){
    g.save();g.translate(x,y);g.scale(s*flip,s);sh(g,c,'-2.3,2 -2.2,-2 -2,-5 2,-4.5 1.9,-1.5 2.6,2');
    g.translate(0,-3);g.rotate(tilt);g.translate(0,3);sh(g,c,FACE);
    for(const name of hair.split(' '))if(HAIR[name]){const [s_,d]=HAIR[name];sh(g,hc,s_);if(d)disc(g,hc,...d)}
    g.restore();
  }
  const collar=(g,c,x,y)=>put(g,x,y,()=>sh(g,c,'-5.5,3.5 -4.6,-2.5* -1.5,-.5 .6,3* 2.6,-.6 4.2,-2.8* 5.4,3.5 0,7'));

  // ---------- People, a hundred units tall, looking to the right. What moves is not here.
  const FOLK={
    lady(g,k){
      sh(g,k.coat,'-1.6,-88 -6.6,-83 -9.4,-73 -5.6,-59.5 -9.4,-45 -14,-28 -24,-10.5* -15,-11 -7,-6.5 3,-9.5 11,-7* 8.6,-28 6.4,-46 4,-59.5 7.6,-71 5.8,-82 1.8,-88');
      head(g,k.ink,.2,-86.5,.9,.02,'low');head(g,k.ink,.2,-86.5,.9,-.06,'brim');collar(g,k.coat,.2,-84.5);ln(g,k.a,1.5,'-3.6,-100.8 .4,-101.7 4.4,-101.4');
    },
    man(g,k){
      sh(g,k.ink,'-3,-84 0,-88 5,-84 2,-74');sh(g,k.coat,'-3.2,-90* -5.8,-86.5 -11.4,-82 -13.4,-71 -15.8,-58.5 -11.6,-49 -11.8,-35 -14,-19* -4,-17.5 10.5,-20* 9.4,-36 9.4,-50 12.2,-59 10.4,-72 8.8,-82 4.4,-87 4.8,-91* .8,-86');
      head(g,k.ink,.6,-86.5,.94,.26,'felt');sh(g,k.coat,'-5.8,-83 -4.6,-92* -1.4,-86 1.2,-82* 3.8,-86 5.8,-90.5* 6.8,-82 1,-78');
    },
    bun(g,k){
      sh(g,k.coat,'-1.5,-86 -7,-81 -9.4,-70 -7.6,-58 -11.5,-40 -16.5,-9* -6,-6.5 5,-9 13.5,-7.5* 9.6,-36 6,-58 8,-70 6.4,-80 2,-86');
      sh(g,k.b,'-5,-82 -11,-76 -13.5,-66 -18.5,-62* -10.6,-60.6 -5.4,-68 -2,-79');head(g,k.ink,.6,-85,.9,.2,'bun');sh(g,k.b,'-3.6,-88 4,-88 6.6,-84.5 4,-80.5 -2.6,-80.5 -5.6,-84');
    },
    wind(g,k){
      sh(g,k.coat,'-1,-87 -8,-83 -12,-72 -11.5,-56 -15.5,-40 -25,-21* -13,-20 0,-15.5 9.5,-18.5* 8.4,-38 8,-56 9,-72 7,-83 3,-87');
      head(g,k.ink,1.4,-85,.94,.2,'short');sh(g,k.b,'-3.6,-88.5 4,-88.5 6.4,-85 4.5,-81.5 -2.5,-81.5 -5,-85');sh(g,k.b,'-3,-86 -14,-84 -22,-88.5 -33,-85* -22,-82 -12,-79 -2,-81.5');
    },
    pony(g,k){
      sh(g,k.coat,'0,-86 -7,-81 -10,-68 -10,-50 -14,-34 -21,-17* -12,-16.5 -2,-14 9.5,-16* 8,-44 9,-68 6,-81 3,-86');
      head(g,k.ink,1,-85,1,-.05,'pony');sh(g,k.a,'-4,-88 4.6,-88 7,-84.5 5,-80.5 -2.4,-80.5 -5.4,-84');sh(g,k.a,'-4,-83 -8,-74 -12,-60* -6.5,-61 -3,-72 0,-81');
    },
    chief(g,k){
      sh(g,k.ink,'-3,-87 -9.4,-83 -10.4,-70 -8,-57 -9.6,-40 -11,-27* 0,-25.5 11,-27.5* 9.4,-42 7.6,-57 9.6,-70 8.6,-83 3.4,-87');
      head(g,k.ink,.4,-86,.92,-.05,'beard peak');ln(g,k.a,1.7,'-5.2,-97.5 0,-98.2 5,-98.8');
    },
    kid(g,k){
      sh(g,k.a,'-1,-41 -5.6,-37 -9,-20 -11,-9* 0,-7.5 10.6,-9.5* 7.6,-22 5.6,-37 2,-41');head(g,k.ink,.8,-39.5,.94,-.1,'wool');
      sh(g,k.b,'-4.6,-42.4 0,-39.6 5.4,-42 5.2,-38 0,-36.4 -4.6,-38.6');sh(g,k.b,'3,-40 9,-36 13.6,-37.5 17,-34* 11,-32 5,-34.5');
    },
    // Two who say goodbye. He bends down to her, she stands on her toes.
    hug(g,k){
      sh(g,k.ink,'1,-24 3,-10 3.4,-2.6 1.6,0* 11,0* 7.2,-3 8,-24','9,-24 12,-12 13.6,-3 12.2,0* 21,0* 17.2,-3 16.4,-24');
      sh(g,k.coat,'2,-91 8.8,-88 14.5,-79 16.6,-64 15.4,-48 18.4,-30 21.6,-15.5* 9,-13 -2,-16* -1,-38 -2.4,-56 -3.4,-74 -2.2,-84');head(g,k.ink,3.4,-87,.94,.34,'short',-1);
      sh(g,k.ink,'-11,-12 -10,-6 -13.5,-5.5* -11,-3.6 -5.6,0* -6.6,-6 -6.4,-14','-16,-14 -18,-9 -22.5,-9.4* -23.4,-6.4* -17,-4.6* -13.6,-9 -12,-15');
      sh(g,k.b,'-4,-86 -9.6,-82 -12.4,-73 -9.4,-60 -13.5,-44 -18.5,-26 -21,-10* -11,-7.5 -1.5,-11* -1,-30 -1.6,-50 -.4,-64 1.4,-76 -.6,-85');head(g,k.ink,-6,-83.5,.88,-.12,'long');
      sh(g,k.b,'-5.4,-83 2,-88.6 9.4,-87* 9.6,-84.6 3,-83.4 -3.4,-77');sh(g,k.coat,'8,-76 1,-66 -9.6,-63* -10.4,-59.4 1,-59.6 11.5,-68');disc(g,k.ink,9.6,-85.6,1.6,1.3);disc(g,k.ink,-10.6,-61,1.8,1.5);
    },
    // On the case, with a letter.
    sit(g,k){
      sh(g,k.a,'-16,-25* 7,-26* 7.4,0* -15.6,0*');g.fillStyle=k.ink;g.fillRect(-16,-17,23.2,1.3);
      sh(g,k.ink,'2,-32 18,-33 20.5,-28 18.6,-12 18.4,-3 17,0* 26,0* 22.4,-3.4 23.4,-20 25,-33 19,-38 4,-39');
      sh(g,k.coat,'-3,-70 -9.4,-66 -13.5,-54 -14.5,-38 -18,-20 -21,-9* -10,-11 -6,-24 6,-25 17,-28* 16,-36 8,-40 4.6,-50 4,-62 1.4,-69');
      head(g,k.ink,-.2,-67.5,.92,.42,'bob');collar(g,k.coat,-.4,-66);sh(g,k.arm,'-4,-64 1,-52 10,-49 17,-54* 18,-51.5 11,-45 -1,-46 -7,-60');sh(g,k.lamp,'14,-60* 23,-63* 25,-52* 16,-49*');
    }
  };
  const SIZE={hug:[-34,-116,36,7],sit:[-34,-98,38,7],kid:[-20,-68,28,2],wind:[-46,-114,26,4]},HEM={hug:.5,sit:.35,chief:.3,kid:.5};
  const ROOF='-27,-97.5* -20,-114 -2,-124.5 15,-121.5 32,-110 39,-91.5* 31,-97.5 23,-96* 14,-102.5 6,-99* -3,-105 -12,-101* -19,-103';
  // Where no words lie before the picture, the ink may be as black as ink.
  function colours(c,free){
    const name=free?'inkFree':'inkSafe';if(c[name])return c[name];
    const a=c.dots.find((_,i)=>c.warm[i])||c.dots[0],b=c.dots.find((q,i)=>q!==a&&!c.warm[i])||c.dots.find(q=>q!==a)||a,night=c.night,dark=free&&!night?c.deep(.6,1.5):c.ink;
    return c[name]={id:id(c)+name,ink:dark,coat:night?c.ink:free?c.deep(.5,1.7):c.deep(.36,3.2),arm:night?c.ink:free?c.deep(.55,1.6):c.deep(.38,3.1),a,b,lamp:c.lamp,pale:c.deep(.17,3.8),lift:c.lift(.15,3.8)};
  }
  const thin=(k,c)=>({ink:c,coat:c,arm:c,a:c,b:c,lamp:null});
  function body(g,k,name,flat){
    const area=SIZE[name]||[-32,-114,26,4],e=flat?null:sheet(k.id+name,area,2.2,()=>[
      {paint:q=>{q.translate(-4,1);q.scale(1.05,1.05);FOLK[name](q,thin(k,k.pale))},alpha:.4,z:1/4.25,rough:10,soft:12,pool:.7,rim:.6,dry:(x,y)=>.1+.85*clamp((y+88)/88)},
      {paint:q=>FOLK[name](q,k),z:1/4.25,dry:(x,y)=>(HEM[name]||.6)*clamp((y+46)/40)**1.4}]);
    if(e)lay(g,e);else FOLK[name](g,k);
  }
  const shoe=(g,c,x,y,a=0)=>put(g,x,y,()=>sh(g,c,'-2.2,-4 -2.8,0* 1,-.5 7.4,.4* 3,-2.6 1.4,-4.4'),1,1,a);
  function legs(g,k,walk,p,bob){
    for(const d of [1,-1]){
      const a=walk?sin(p+(d>0?0:PI)):0,up=walk?max(0,cos(p+(d>0?0:PI)))*4.5:0,x=d*3.4+a*11,y=bob-up;
      limb(g,k.ink,[d*2.8,-34,3.7],[d*3+a*6+up*.8,-17-up*.4,2.7],[x,y-3.6,1.8]);shoe(g,k.ink,x,y,a<0?-a*.4:-a*.25);
    }
  }
  const hand=(g,c,x,y)=>disc(g,c,x,y,1.7,1.9);
  // q: look, to, tall, p, with, does, open, hi, salute, kid. t: the time. flat: too small for a brush.
  const LOOK={bun:'bun',cap:'wind',short:'wind',long:'pony',chief:'chief'};
  function person(g,c,q,{walk=false,t=0,free=false,flat=false}={}){
    const k=colours(c,free),look=q.look||LOOK[q.hair]||'wind',tall=q.tall||1,bob=walk?abs(cos(q.p))*1.8:sin(t*.9+q.p)*.35;
    g.save();g.scale((q.to||1)*tall,tall);
    if(look==='hug'||look==='sit'){g.rotate(sin(t*.7+q.p)*.008);body(g,k,look,flat);g.restore();return}
    if(q.with==='case')put(g,-21-(walk?sin(q.p)*2:0),-1-(walk?7:0),()=>{sh(g,k.a,'-8,-20* 8.4,-21* 8.8,0* -7.8,0*');g.fillStyle=k.ink;g.fillRect(-7.8,-12.5,16.6,1.1);ln(g,k.ink,1.2,'-3.4,-20.4* -2.6,-24 3,-24.2 3.4,-20.6*')},1,1,.03);
    g.translate(0,-bob);if(walk)g.rotate(.03);
    if(look==='kid'){for(const d of [-1,1]){const a=walk?sin(q.p*1.3+(d>0?0:PI))*6:0;limb(g,k.ink,[d*3,-12,2.2],[d*3.4+a,bob-3,1.7]);shoe(g,k.ink,d*3.4+a,bob)}body(g,k,look,flat);
      if(q.hi>0){const a=sin(t*8)*.3;limb(g,k.a,[4,-35,2.2],[11,-42,2],[13+sin(a)*9,-42-cos(a)*9,1.5]);hand(g,k.ink,13+sin(a)*10.5,-42-cos(a)*10.5)}g.restore();return}
    legs(g,k,walk,q.p,bob);
    if(q.with==='sack')sh(g,k.a,'-9,-80 -17,-78 -20,-66 -18,-53 -9,-52');
    body(g,k,look,flat);
    const arm=k.arm,s=walk?sin(q.p)*3:0;
    if(q.hi>0){const a=sin(t*7)*.3;limb(g,arm,[5,-79,3.6],[15,-86,3],[17.5+sin(a)*16,-87-cos(a)*16,2.1]);hand(g,k.ink,17.5+sin(a)*18.5,-87-cos(a)*18.5)}
    else if(look==='chief'){
      // He lifts his lantern when we may go.
      const n=q.lift=lerp(q.lift??0,q.salute?1:0,.08),hx=lerp(17,21+sin(t*2.6)*1.5,n),hy=lerp(-55,-103,n);limb(g,arm,[6,-80,3.6],[lerp(12,17,n),lerp(-66,-80,n),3],[hx,hy,2]);
      const m=g.createRadialGradient(hx,hy+(n>.5?-8:12),0,hx,hy+(n>.5?-8:12),30);m.addColorStop(0,c.glow(.8));m.addColorStop(1,c.glow(0));g.fillStyle=m;g.fillRect(hx-30,hy-42,60,84);
      put(g,hx,hy+(n>.5?0:18),()=>{sh(g,c.lamp,'-3.4,-2* 3.4,-2* 2.8,-12* -2.8,-12*');sh(g,k.ink,'-4,-11.6* 4,-11.6* 0,-16.4*');g.fillStyle=k.ink;g.fillRect(-3.6,-2.4,7.2,1.6)});
      for(let i=0;i<4;i++)disc(g,c.lamp,3.6,-77+i*8,1.1);
    }
    else if(q.open){ln(g,k.ink,1.5,'17.5,-66 11,-100 6.4,-127');limb(g,arm,[5,-79,3.6],[11,-69,3],[17.4,-67.500,2]);const e=flat?null:sheet(k.id+(q.hue?'roofb':'roof'),[-32,-130,44,-86],2.2,()=>[{paint:p=>sh(p,q.hue?k.b:k.a,ROOF),z:1/4.25,pool:.5,rim:.6,dry:x=>.4*clamp((x-4)/36)}]);if(e)lay(g,e);else sh(g,q.hue?k.b:k.a,ROOF)}
    else if(q.does==='phone'){limb(g,arm,[5,-78,3.6],[12,-65,3],[18,-72,2]);put(g,19.5,-75,()=>{g.fillStyle=k.ink;g.fillRect(-1.6,-6,3.2,11);g.fillStyle=c.lamp;g.fillRect(-2.4,-5,1.6,9)},1,1,.3)}
    else if(q.does==='read'){limb(g,arm,[5,-78,3.6],[11,-64,3],[18,-67,2]);sh(g,k.lift,'14,-76* 23,-79* 26,-66* 17,-62.500*')}
    else if(q.does==='rod'){limb(g,arm,[5,-78,3.6],[14,-66,3],[22,-69,2]);ln(g,k.ink,1.5,'16,-63 92,-122');ln(g,k.ink,.7,'92,-122 100,-60 104,14')}
    else if(q.kid){limb(g,arm,[5,-79,3.4],[13,-64,2.7],[20.5,-51,1.7])}
    else if(q.with==='case')limb(g,arm,[-6,-79,3.4],[-13+s*.3,-58,2.7],[-20.5,-33-(walk?5:0),1.7]);
    else if(look!=='man')limb(g,arm,[3,-79,3.5],[6-s*.6,-62,2.9],[7-s*1.6,-47,1.9]);
    g.restore();
  }

  // ---------- Those behind glass, cut off by the sill at 0. A window is about 60 units wide.
  const SEEN={
    lean(g,i){sh(g,i,'14,2* 11,-14 4,-24 -5,-28 -12,-22 -17,-8 -18,2*');head(g,i,1,-26,1.12,.5,'low')},
    read(g,i,j,p){sh(g,i,'-16,2* -16,-14 -10,-25 -3,-27.5 5,-24 9,-12 10,2*');head(g,i,-2.4,-25.5,1.12,.3,'short');sh(g,i,'2,-20 10,-10 17,-13* 18,-10 10,-4 -1,-10');sh(g,p,'12,-22* 24,-24.5* 26,-9* 14,-6*')},
    pair(g,i,j){sh(g,i,'-22,2* -21,-13 -14,-24 -7,-26 0,-22 4,-10 5,2*');head(g,i,-6,-24.5,1.1,.3,'short');sh(g,j,'2,2* 2,-10 6,-20 13,-22 19,-17 22,2*');head(g,j,10.5,-20,1.04,.42,'low',-1)},
    child(g,i,j,p,t){const a=sin(t*3)*.18;sh(g,i,'-9,2* -8,-9 -3,-14 4,-14 9,-8 10,2*');head(g,i,.6,-12.5,.98,-.1,'wool');for(const d of [-1,1])limb(g,i,[d*6,-8,2],[d*(13.5+a*4),-19,1.4],[d*14.5,-21-a*4,1.9])},
    tea(g,i,j,p){sh(g,i,'-15,2* -15,-14 -9,-25 -1,-27.5 6,-23 9,-9 9,2*');head(g,i,-1.2,-25.5,1.12,.08,'bun');sh(g,i,'2,-20 11,-13 15,-24* 17.5,-23 14.5,-8 2,-10');sh(g,p,'14,-29* 20,-29* 19,-22* 15,-22*')},
    hat(g,i){sh(g,i,'-17,2* -16,-14 -10,-24 -2,-27 7,-24 13,-14 14,2*');head(g,i,-1,-25,1.12,.02,'beard felt')},
    violin(g,i,j,p,t){const a=sin(t*2.4)*5;sh(g,i,'-13,2* -13,-14 -8,-24 -1,-27 6,-23 9,-9 9,2*');head(g,i,-.4,-25,1.1,.36,'short');sh(g,j,'5,-29* 8,-33 13,-31.5 17,-34 18,-29.5 13,-27 9,-25.5');ln(g,i,1.3,'17,-32 27,-35.5');limb(g,i,[5,-17,2.6],[14,-14+a*.3,2.2],[21-a*.4,-26+a,1.5]);g.strokeStyle=i;g.lineWidth=.9;g.beginPath();g.moveTo(2-a*.5,-20+a);g.lineTo(27-a*.4,-38+a*.6);g.stroke()},
    cat(g,i,j,p,t){sh(g,i,'-8,2* -9.5,-7 -6,-15 -3,-18.5 -4,-26* .5,-23 5,-26* 5.5,-18.5 8,-10 8,2*');g.strokeStyle=i;g.lineWidth=2.4;g.beginPath();g.moveTo(7,0);g.bezierCurveTo(16,0,16+sin(t*1.4)*2,-9,13.5+sin(t*1.4)*2.6,-13);g.stroke()},
    sleep(g,i,j,p,t){const b=sin(t*.9)*.5;g.translate(0,b);sh(g,i,'-18,4* -17,-9 -10,-18 0,-21 9,-17 14,-6 15,4*');head(g,i,6,-17,1.1,.95,'short')}
  };
  const seen=(g,who,i,j,p,t=0)=>{if(SEEN[who]){g.save();SEEN[who](g,i,j,p,t);g.restore()}};

  // ---------- Houses across the way. Units as in a drawing: a person would be 425 tall.
  const HOUSE={
    mansard:{w:300,h:392,c:4,n:4},gable:{w:196,h:505,c:2,n:5},flat:{w:330,h:350,c:4,n:3},tower:{w:214,h:470,c:2,n:4},low:{w:320,h:300,c:4,n:2},hut:{w:330,h:150,c:2,n:1}
  };
  for(const [name,q] of Object.entries(HOUSE)){
    const cw=(q.w-46)/q.c,rh=(q.h-(name==='hut'?20:56))/q.n;q.at=[];
    for(let y=0;y<q.n;y++)for(let x=0;x<q.c;x++)q.at.push([23+cw*(x+.5),-q.h+(name==='hut'?46:40)+rh*y,min(name==='hut'?60:46,cw*.62),min(name==='hut'?62:68,rh*.72)]);
  }
  const arch=(g,x,y,w,h)=>{const r=w/2;g.moveTo(x-r,y+h);g.lineTo(x-r,y+r);g.arc(x,y+r,r,PI,0);g.lineTo(x+r,y+h);g.closePath()};
  const house={
    wall(g,name,c){const {w,h}=HOUSE[name];sh(g,c,`4,4* 8,${-h*.5} 6,${-h}* ${w-6},${-h+3}* ${w-7},${-h*.5} ${w-3},4*`)},
    dark(g,name,c,mark){g.fillStyle=c;g.beginPath();for(const [x,y,w,h] of HOUSE[name].at)arch(g,x,y,w,h);g.fill()},
    roof(g,name,c){
      const {w,h}=HOUSE[name],t=-h;
      if(name==='gable'){stroke(g,c,[[w*.5,t-122,3],[w*.36,t-76,9],[w*.2,t-32,9],[-18,t+8,2]]);stroke(g,c,[[w*.48,t-122,3],[w*.66,t-72,9],[w*.82,t-30,9],[w+20,t+6,2]]);sh(g,c,`${w*.5-5},${t-112}* ${w*.5},${t-150}* ${w*.5+5},${t-112}*`)}
      else if(name==='tower'){stroke(g,c,[[-10,t+4,2],[w*.2,t-34,13],[w*.5,t-92,19],[w*.8,t-34,13],[w+12,t+4,2]]);stroke(g,c,[[w*.5,t-92,9],[w*.5,t-126,3],[w*.5,t-176,.8]])}
      else if(name==='flat'){stroke(g,c,[[-12,t,2],[w*.3,t-6,6],[w*.7,t-7,5],[w+14,t+2,1.500]]);for(const x of [36,w-42])stroke(g,c,[[x,t-4,1.800],[x-1,t-82,1.300]]);stroke(g,c,[[30,t-78,1.200],[w*.5,t-62,1.200],[w-34,t-76,1.200]])}
      else if(name==='hut'){stroke(g,c,[[-34,t+14,2],[w*.12,t-36,15],[w*.5,t-62,22],[w*.86,t-40,15],[w+36,t+12,2]]);stroke(g,c,[[w*.74,t-44,8],[w*.735,t-96,9]])}
      else{stroke(g,c,[[-16,t,3],[w*.18,t-28,17],[w*.5,t-42,20],[w*.82,t-30,17],[w+16,t,3]]);stroke(g,c,[[w*.24,t-44,7],[w*.235,t-98,8]]);if(name==='mansard')stroke(g,c,[[w*.76,t-44,6],[w*.765,t-86,7]])}
    }
  };
  function caps(g,name,white){const {w,h}=HOUSE[name],T=-h;stroke(g,white,name==='gable'?[[-16,T+2,1],[w*.24,T-44,5],[w*.5,T-128,4],[w*.78,T-44,5],[w+18,T,1]]:name==='flat'?[[-8,T-6,1],[w*.5,T-13,5],[w+10,T-5,1]]:name==='tower'?[[-8,T-2,1],[w*.24,T-48,5],[w*.5,T-108,5],[w*.78,T-48,5],[w+10,T-2,1]]:name==='hut'?[[-30,T+8,1],[w*.14,T-50,7],[w*.5,T-82,8],[w*.86,T-54,7],[w+30,T+6,1]]:[[-12,T-4,1],[w*.2,T-44,6],[w*.5,T-60,7],[w*.82,T-46,6],[w+12,T-4,1]])}
  // lit: which windows are bright. who: somebody in some of them.
  const block=(name,p=.5,crowd=.4)=>({name,lit:HOUSE[name].at.map(()=>Math.random()<p),who:HOUSE[name].at.map(()=>Math.random()<crowd?['lean','read','pair','child','tea','hat','violin','cat','tea','read'][floor(rnd(10))]:''),cloth:Math.random()<.8,p:rnd(TAU)});
  function building(g,c,q,{tone=.1,t=0,free=false,snow=0,white='',size=1,near=1,roof=0}={}){
    const {w,h,at}=HOUSE[q.name],k=colours(c,free),wall=c.deep(tone,free?4.2:5),dark=c.deep(tone+.09,free?4:4.7),top=roof?c.deep(roof,5):free&&!c.night?c.deep(.42,2):c.deep(tone+.16,4.6),shade=free?.22:.06;
    const e=sheet(id(c)+q.name+tone.toFixed(3)+free+roof.toFixed(3)+(size>.55?'L':''),[-44,-h-184,w+48,8],size>.55?1:.62,()=>[
      {paint:p=>house.wall(p,q.name,wall),z:1,rough:5,soft:12,pool:.62,rim:.7,shade,dry:(x,y)=>.72*clamp((y+h*.3)/(h*.3))**1.5},
      {paint:p=>house.dark(p,q.name,dark),alpha:.8,z:1,rough:1.7,soft:6,pool:.6,rim:.3,shade:.05},
      {paint:p=>house.roof(p,q.name,top),z:1,rough:4.5,soft:7,pool:.4,rim:.35,shade:shade*.6,dir:'h',dry:x=>.75*clamp((x-w*.45)/(w*.62))}]);
    if(e)lay(g,e);else{house.wall(g,q.name,wall);house.dark(g,q.name,dark);house.roof(g,q.name,top)}
    if(snow>.02){
      const s=sheet(id(c)+q.name+white+(size>.55?'L':''),[-44,-h-184,w+48,8],size>.55?1:.62,()=>[{paint:p=>caps(p,q.name,white),z:1,rough:3,soft:6,pool:.2,rim:.2,shade:0}]);
      if(s){const A=g.globalAlpha;g.globalAlpha=A*snow;lay(g,s);g.globalAlpha=A}
    }
    g.fillStyle=c.lit||c.lamp;g.beginPath();at.forEach(([x,y,a,b],i)=>{if(q.lit[i])arch(g,x,y,a,b)});g.fill();
    if(near>.55)at.forEach(([x,y,a,b],i)=>{
      if(!q.lit[i])return;
      if(q.who[i]){g.save();g.beginPath();arch(g,x,y,a,b);g.clip();g.translate(x-1,y+b+1);g.scale(a/47,a/47);seen(g,q.who[i],k.ink,k.coat,k.a,t+q.p+i);g.restore()}
      else{g.fillStyle=wall;g.fillRect(x-1,y,2,b);g.fillRect(x-a/2,y+b*.5,a,1.8)}
    });
    if(q.name==='flat'&&q.cloth){
      // The washing on the roof.
      const T=-h,s=sin(t*.9+q.p)*.06;for(const [x,y,a,b,col] of [[62,T-71,34,46,k.a],[112,T-65,40,36,k.lift],[212,T-65,26,50,k.b]])put(g,x,y,()=>sh(g,col,`0,0* ${a},2* ${a+3},${b*.6} ${a+1},${b} ${a*.5},${b-5} 1,${b+2}*`),1,1,s);
    }
  }

  // ---------- Trees. One unit is a hundredth of their height.
  const TREE={
    fir(g,c,v){stroke(g,c,[[0,3,1.600],[.6,-40,1.200],[0,-101,.3]]);for(let i=0;i<8;i++){const y=-94+i*11.500,r=2.200+i*2.700+(v*7+i*5)%3*min(1,i*.4),n=min(2.900,1+i*.55);stroke(g,c,[[0,y-3,n*.55],[-r*.5,y+1.500,n],[-r,y+6+(i*3+v)%4,.5]]);stroke(g,c,[[0,y-3,n*.55],[r*.5,y+1,n],[r*(.86+.1*((i+v)%3)),y+5+(i*5+v)%4,.5]])}},
    tree(g,c,v){stroke(g,c,[[0,3,2.600],[1.500,-22,1.700],[-1,-46,1.100],[2,-66,.5]]);stroke(g,c,[[.8,-26,1.300],[9,-42,.9],[16,-54,.4]]);stroke(g,c,[[.4,-30,1.200],[-9,-46,.8],[-17,-56,.4]]);disc(g,c,-3+v*2,-68,17,15);disc(g,c,6-v*3,-60,16,11);for(let i=0;i<14;i++){const a=i*2.4+v,r=14+12*((i*.618+v*.3)%1);disc(g,c,cos(a)*r*1.100,-66+sin(a)*r*.86,9-r*.16,7.500-r*.12,a)}},
    poplar(g,c,v){stroke(g,c,[[0,3,1.100],[.3,-24,1],[0,-60,.6]]);stroke(g,c,[[.4,-13,.8],[-.6+v*.4,-34,5.200],[.5,-60,5.600],[-.3,-82,3.300],[.3,-101,.3]]);for(let i=0;i<8;i++){const d=i%2?1:-1,y=-24-i*8.400;stroke(g,c,[[d*1.500,y+5,.8],[d*(5.400-i*.35),y-1,1.900],[d*(4.600-i*.3),y-9,.3]])}},
    bush(g,c,v){for(let i=0;i<9;i++)disc(g,c,-44+i*12,-22-20*sin((i+.5)/9*PI)+((i*7+v)%4)*3,15,20,i*.5);stroke(g,c,[[-58,0,2],[0,-6,9],[60,0,2]])}
  };
  function cover(g,kind,white){if(kind==='fir')for(let i=0;i<4;i++){const y=-92+i*22,r=3+i*5;stroke(g,white,[[-r,y+8,.4],[-r*.4,y+1.500,1.900],[1,y-2,1.600],[r*.5,y+2.500,1.700],[r*.9,y+8,.4]])}else if(kind==='tree')stroke(g,white,[[-23,-70,.5],[-14,-82,2.400],[0,-87,3.200],[14,-82,2.500],[24,-68,.5]]);else if(kind==='bush')stroke(g,white,[[-46,-28,1],[-20,-46,4],[8,-50,5],[34,-40,4],[52,-22,1]])}
  const WIDE={fir:30,tree:40,poplar:14,bush:76};
  function tree(g,c,kind,h,v,tone,{snow=0,white=''}={}){
    const big=h>110,n=WIDE[kind],e=sheet(id(c)+kind+v%3+tone+big,[-n,-112,n,6],big?2.6:.9,()=>[{paint:q=>TREE[kind](q,c.deep(tone,5),v%3),z:big?.5:1.1,rough:kind==='poplar'?.9:big?3:1.4,soft:4,pool:.55,rim:.4,shade:.05,dir:'h',dry:(x,y)=>.5*clamp(abs(x)/n*1.2)}]);
    g.save();g.scale(h/100,h/100);if(e)lay(g,e);else TREE[kind](g,c.deep(tone,5),v%3);
    if(snow>.02&&kind!=='poplar'){
      const s=sheet(id(c)+kind+white+big,[-n,-112,n,6],big?2.6:.9,()=>[{paint:q=>cover(q,kind,white),z:big?.5:1.1,rough:2,soft:3,pool:.15,rim:.2,shade:0}]);
      if(s){const A=g.globalAlpha;g.globalAlpha=A*snow*.9;lay(g,s);g.globalAlpha=A}
    }
    g.restore();
  }

  // ---------- Clouds, and the grain of wide washes
  function cloud(g,c,q,tone){
    const e=sheet(id(c)+'cloud'+q.v+tone,[-150,-50,150,34],.8,()=>[{paint:p=>{const s=q.v*1.7;stroke(p,c.deep(tone,4.4),[[-130,8,2],[-70,-8-6*sin(s),16],[-10,-14+5*sin(s*2),24],[60,-2,15],[132,10,2]]);stroke(p,c.deep(tone,4.4),[[-60,14,2],[20,12,9],[104,18,2]])},z:.55,rough:14,soft:18,pool:.8,rim:.45,shade:.05,dir:'h',dry:x=>.75*clamp((x+10)/140)}]);
    if(e)lay(g,e);else stroke(g,c.deep(tone,4.4),[[-130,8,2],[-70,-8,14],[-10,-14,20],[60,-2,13],[132,10,2]]);
  }
  let tile=null;const tints=new Map(),SIDE=512;
  // A tile that repeats. It is laid down pixel on pixel, which is quick, with its corner at x, y.
  function wash(g,c,x=0,y=0){
    if(!tile){
      const n=SIDE,at=(x,y,m)=>{const X=x/n*m,Y=y/n*m*1.4,i=floor(X),j=floor(Y),a=X-i,b=Y-j,M=round(m*1.4),u=a*a*(3-2*a),v=b*b*(3-2*b),f=(p,q)=>table[(p%m)+(q%M)*256+m];return lerp(lerp(f(i,j),f(i+1,j),u),lerp(f(i,j+1),f(i+1,j+1),u),v)};
      tile=new Uint8ClampedArray(n*n);for(let y=0;y<n;y++)for(let x=0;x<n;x++)tile[y*n+x]=255*clamp((at(x,y,5)*.55+at(x,y,15)*.3+at(x,y,50)*.15-.42)*2.3);
    }
    const colour=c.deep(.12);let q=tints.get(colour);
    if(!q){
      const m=/([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)/.exec(colour).slice(1).map(Number),s=document.createElement('canvas');s.width=s.height=SIDE;const p=s.getContext('2d'),I=p.createImageData(SIDE,SIDE);
      for(let i=0;i<tile.length;i++){I.data[i*4]=m[0];I.data[i*4+1]=m[1];I.data[i*4+2]=m[2];I.data[i*4+3]=tile[i]}
      p.putImageData(I,0,0);q=g.createPattern(s,'repeat');if(tints.size>12)tints.clear();tints.set(colour,q);
    }
    const T=g.getTransform(),n=1/T.a;q.setTransform?.(new DOMMatrix([n,0,0,n,(round(x*T.a+T.e)-T.e)*n,(round(y*T.a+T.f)-T.f)*n]));
    return q;
  }

  // How far down the words of a pane reach, in its own pixels.
  const range=document.createRange();
  function words(v){
    const now=performance.now();if(v.readAt&&now-v.readAt<900)return v.reach;
    v.readAt=now;const text=v.host.querySelector('.lib-body');v.reach=0;
    if(text&&text.textContent.trim()){range.selectNodeContents(text);v.reach=range.getBoundingClientRect().bottom-v.canvas.getBoundingClientRect().top}
    return v.reach;
  }
  const paint=(key,area,res,passes)=>sheet(key,area,res,passes);
  window.deskInk=Object.freeze({person,seen,block,building,tree,cloud,wash,words,work,colours,sheet:paint,lay,sh,ln,stroke,put,head,id,HOUSE,test:{waiting:()=>jobs.length,sheets:()=>sheets.size}});
})();
