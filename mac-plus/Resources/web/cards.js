// 色卡 for 深度. Every card holds the six colours of one picture. Each kind of document
// takes one of them as its page, and the text follows: dark on a light page, white on a
// dark one, with the marked words, notes and small print adjusted to the same page.
(()=>{
  'use strict';
  // The colours in the order of the picture. After the bar, by their place in that order:
  // the page of an interview, an outline, research, the topic's material and the article
  // (always the lightest one), then the title bar of the pane that is being written in.
  // A minus takes a middle tone darker and a plus lighter; without one, the nearer way.
  const cards={
    '莫兰迪·陶瓶':'8b7c7f bc966a ad9280 b2a193 ccc0b3 dbd1c7|4 -0 1 3 5 2',
    '莫兰迪·水壶':'3e3b33 778a95 ba7f40 d7ad7a afb3b6 ffffff|4 0 1 3 5 2',
    '莫兰迪·瓶花':'583e44 6c7185 8591b1 a9afc6 a57777 ffffff|3 0 2 -1 5 4',
    '慕夏·金':'44351e 8e6832 be9650 d7ba82 df7518 9b1211|2 0 -1 4 3 5',
    '慕夏·舞':'543d24 846953 bd886b d5b197 e8c774 706e6a|4 0 2 -5 3 1',
    '慕夏·梦':'292e2e 6d695f 9a8876 d4868c bb5d53 d5b484|3 0 2 -1 5 4',
    '慕夏·冠':'544c37 7d7a60 ccb282 246994 b45b43 ffffff|2 3 1 0 5 4',
    浮世绘:'26425d 5c7685 b7bcb1 ebc79b f1e8d1 fbf6dd|2 0 -1 3 5 4',
    神社:'413c40 6d686e 886662 394974 b4c8d4 932f26|+2 3 -1 0 4 5',
    朱阁:'3d3b39 ad3932 c48176 ccab9b 6d7370 365952|2 5 +4 0 3 1',
    春山:'353f36 537659 a33f3c c48d80 dbbba2 72818d|3 1 +5 0 4 2',
    琉璃瓦:'383532 6e8a8d 8aa8ac 845f44 c18a59 871935|4 0 -1 3 2 5',
    朱塔:'62392d 6c4e51 bb2e27 ecafac dcc9c7 adcce4|5 0 3 1 4 2',
    星夜:'0d1023 2c64a3 a2d8f8 59433f 696689 d3f6ff|2 0 1 3 5 4',
    纸船:'4ba4d6 7cbfe7 9dd1f4 efab00 f6d87a ffffff|2 4 0 1 5 3',
    绿墙:'215b2f 8ec6b3 f1b5ad e8bf6f ea4815 ffffff|1 0 3 2 5 4',
    粉屋顶:'99c1de eec9c0 bbe6ca bfd0cf 388aa2 f8f9fb|0 1 3 2 5 4',
    苔绿:'1f4d3c 6a8f63 a3c293 bfe3d2 eef3d6 c6dc5e|3 0 1 2 4 5',
    鸢尾:'4a3a73 9c84c6 c9b8ea ecc9dc f5effb edc458|2 0 1 3 4 5',
    马卡龙:'d9c9f9 ffe99a b8dffb aeeacb ffc5d3 ff9fb6|0 1 2 3 4 5'
  };
  const lin=c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4,gam=c=>c<=.0031308?c*12.92:1.055*c**(1/2.4)-.055;
  const parse=hex=>[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16));
  // Lightness, colourfulness and hue as the eye sees them (OKLCH).
  function lch(v){
    const [r,g,b]=v.map(x=>lin(x/255));
    const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b),m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b),s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
    const a=1.9779984951*l-2.428592205*m+.4505937099*s,q=.0259040371*l+.7827717662*m-.808675766*s;
    return [.2104542553*l+.793617785*m-.0040720468*s,Math.hypot(a,q),Math.atan2(q,a)];
  }
  function rgb(L,C,h){
    // Less colourful until it fits the screen; the hue and the lightness stay.
    for(;;C*=.94){
      const a=C*Math.cos(h),b=C*Math.sin(h),l=(L+.3963377774*a+.2158037573*b)**3,m=(L-.1055613458*a-.0638541728*b)**3,s=(L-.0894841775*a-1.291485548*b)**3;
      const v=[4.0767416621*l-3.3077115913*m+.2309699292*s,-1.2684380046*l+2.6097574011*m-.3413193965*s,-.0041960863*l-.7034186147*m+1.707614701*s];
      if(C<.002||v.every(x=>x>-.0005&&x<1.0005))return v.map(x=>Math.round(gam(Math.min(1,Math.max(0,x)))*255));
    }
  }
  const lum=v=>{const [r,g,b]=v.map(x=>lin(x/255));return .2126*r+.7152*g+.0722*b};
  const contrast=(a,b)=>{const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
  const far=(a,b)=>{const [L,C,h]=lch(a),[M,D,k]=lch(b);return Math.hypot(L-M,C*Math.cos(h)-D*Math.cos(k),C*Math.sin(h)-D*Math.sin(k))};
  const mix=(a,b,t)=>a.map((x,i)=>x*t+b[i]*(1-t));
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  // The clearer of nearly black and white, both with a touch of the colour itself.
  function letters(v){
    const [,C,h]=lch(v),black=rgb(.19,Math.min(C,.03),h),white=rgb(.985,Math.min(C,.008),h);
    const best=contrast(black,v)>=contrast(white,v)?black:white;
    return contrast(best,v)>=4.5?best:contrast([0,0,0],v)>contrast([255,255,255],v)?[0,0,0]:[255,255,255];
  }
  // The page keeps the colour of the card. Only a middle tone, on which neither black nor
  // white can be read for long, moves a little, and a glaring one calms down.
  function page(v,way){
    const [L,C0,h]=lch(v),C=C0>.13?.13+(C0-.13)*.45:C0,small=Math.min(C,.03);
    const reach=(text,step)=>{for(let l=L;l>0&&l<1;l+=step){const p=l===L&&C===C0?v:rgb(l,C,h);if(contrast(text,p)>=5.6)return {l,p,text}}return null};
    const up=reach(rgb(.19,small,h),.004),down=reach(rgb(.985,Math.min(C,.008),h),-.004);
    const dim=!up||!!down&&(way==='-'||way!=='+'&&L-down.l<up.l-L);
    return {...(dim?down:up),dim,h,c:C};
  }
  // The whole desk lighter or darker, from -5 (light) to 5 (dark). The hue of every colour
  // stays, and so do the differences between them, only smaller towards both ends.
  function shift(v,by){
    if(!by)return v;
    const [L,C,h]=lch(v),k=Math.abs(by)/5;
    return by<0?rgb(L+(.975-L)*k*.84,C*(1-.5*k),h):rgb(L-(L-.2)*k*.86,C*(1-.12*k),h);
  }
  // A colour for something that lies behind the text: as it is if the text can be read on
  // it, otherwise lighter under dark letters and darker under white ones.
  function tune(v,text,min=4.7){
    const [L,C,h]=lch(v),step=lum(text)<.18?.01:-.01;
    if(contrast(text,v)>=min)return v;
    for(let l=L;l>.04&&l<.995;l+=step){const p=rgb(l,C,h);if(contrast(text,p)>=min)return p}
    return step>0?[255,255,255]:[0,0,0];
  }
  // Coloured words keep their hue and become as light or dark as this page needs.
  function tint(p,dim,degrees,C){
    const h=degrees*Math.PI/180;
    for(let l=dim?.72:.5;l>.12&&l<.97;l+=dim?.01:-.01){const v=rgb(l,C,h);if(contrast(v,p)>=4.6)return v}
    return dim?[255,255,255]:[0,0,0];
  }
  // Tinted glass over the picture behind the desk. On average it looks like the page itself,
  // and it is as clear as the text allows.
  function glass(p,text,back){
    for(let a=.58;;a+=.02){
      const pane=p.map((x,i)=>clamp((x-(1-a)*back.mean[i])/a,0,255)),over=b=>pane.map((x,i)=>x*a+b[i]*(1-a));
      if(a>.93||Math.min(contrast(text,over(back.low)),contrast(text,over(back.high)))>=5&&far(over(back.mean),p)<(lch(p)[0]>.93?.05:.012))
        return `rgb(${pane.map(Math.round).join(' ')} / ${a.toFixed(2)})`;
    }
  }
  // The five pages of a card. Made lighter or darker, two of them can end up on the same
  // tone; then the later one steps aside, as long as its text stays just as clear.
  const sets=new Map();
  function pages(name,by){
    const key=name+by;
    if(sets.has(key))return sets.get(key);
    const [list,order]=cards[name].split('|'),all=list.split(' ').map(x=>shift(parse(x),by)),list5=[];
    for(const place of order.split(' ').slice(0,5)){
      const own=all[Number(place.at(-1))],way=place.length>1&&!(by>0&&place[0]==='+'||by<0&&place[0]==='-')?place[0]:'';
      const one=page(own,way),apart=p=>Math.min(9,...list5.map(x=>far(x.p,p)));
      if(apart(one.p)<.034){
        search:for(let d=.012;d<.2;d+=.012)for(const way of one.dim?[-1,1]:[1,-1]){
          const l=one.l+way*d,p=l>.06&&l<.992?rgb(l,one.c,one.h):null;
          if(p&&contrast(one.text,p)>=5.6&&apart(p)>=.034){Object.assign(one,{p,l});break search}
        }
      }
      list5.push({...one,own});
    }
    sets.set(key,{list5});
    return sets.get(key);
  }
  const css=v=>`rgb(${v.map(Math.round).join(' ')})`,made=new Map();
  // Everything one pane needs, as custom properties. `slot` is the kind of document.
  function dress(name,slot,back=null,by=0){
    const key=name+slot+'/'+by+(back?back.key:'');
    if(made.has(key))return made.get(key);
    const {list5}=pages(name,by),{own,p,text,dim,l,c,h}=list5[slot];
    // The title bar is the colour of the card where the page had to move away from it.
    const bar=far(own,p)>.035?own:rgb(clamp(l+(dim?.08:-.065),.05,.97),c,h);
    // The accent moves only half as far, so that it still stands out.
    const bright=cards[name].split('|')[0].split(' ').map(x=>shift(parse(x),by/2));
    let glow=bright[Number(cards[name].at(-1))];
    if(Math.min(far(glow,p),far(glow,bar))<.075)glow=bright.slice().sort((a,b)=>Math.min(far(b,p),far(b,bar))-Math.min(far(a,p),far(a,bar)))[0];
    let t=.62;
    while(t<1&&contrast(mix(text,p,t),p)<4.6)t+=.03;
    // A marker that stands out, on a yellow page as well.
    const marker=[[255,235,137],[255,255,255],[255,209,226]].find(m=>far(m,p)>.085)||[255,235,137];
    const value={dim,vars:{
      '--solid':css(p),'--page':back?glass(p,text,back):css(p),'--text':css(text),'--soft':css(mix(text,p,Math.min(1,t))),
      '--bar':css(bar),'--on-bar':css(letters(bar)),'--glow':css(glow),'--on-glow':css(letters(glow)),'--marker':css(marker),
      '--red':css(tint(p,dim,25,.15)),'--blue':css(tint(p,dim,252,.13)),'--green':css(tint(p,dim,155,.11)),'--violet':css(tint(p,dim,308,.14))
    }};
    if(made.size>900)made.clear();
    made.set(key,value);
    return value;
  }
  // No card: every pane is the paper of the app itself, in the colours of the chosen theme,
  // and the picture behind the desk shows through as far as the text allows. Darker means
  // more of the ink of that theme in the paper.
  function plain(theme,back=null,by=0){
    const [paper,side,mint,ink,pine]=['paper','side','mint','ink','pine'].map(k=>parse(theme[k].replace('#','')));
    const {p,l,c,h,dim,text:own}=page(by>0?mix(ink,paper,by*.18):mix([255,255,255],paper,by*-.18)),text=dim||contrast(ink,p)<7?own:ink;
    // How a colour looks as glass over that picture, as thin as the letters on it can bear.
    const thin=(v,letter,from,need)=>{
      for(let a=from;back&&a<.96;a+=.04){
        const over=b=>v.map((x,i)=>x*a+b[i]*(1-a));
        if(Math.min(contrast(letter,over(back.low)),contrast(letter,over(back.high)))>=need)return {css:`rgb(${v.map(Math.round).join(' ')} / ${a.toFixed(2)})`,seen:over(back.mean)};
      }
      return {css:css(v),seen:v};
    };
    const [,C,H]=lch(pine),way=dim?1:-1,on=v=>contrast(pine,v)>=5.5?pine:letters(v);
    const bar=by>0?rgb(clamp(l+way*.06,.05,.97),c,h):side,glow=by>0?rgb(clamp(l+way*.15,.05,.97),Math.min(C,.06),H):mint;
    const sheet=thin(p,text,.24+Math.abs(by)*.1,5.5),{seen}=sheet;
    let t=.62;
    while(t<1&&contrast(mix(text,seen,t),seen)<4.6)t+=.03;
    return {dim,vars:{
      '--solid':css(seen),'--page':sheet.css,'--text':css(text),'--soft':css(mix(text,seen,Math.min(1,t))),
      '--bar':thin(bar,on(bar),.6,4.8).css,'--on-bar':css(on(bar)),'--glow':thin(glow,on(glow),.8,4.8).css,'--on-glow':css(on(glow)),'--marker':'rgb(255 235 137)',
      '--red':css(tint(seen,dim,25,.15)),'--blue':css(tint(seen,dim,252,.13)),'--green':css(tint(seen,dim,155,.11)),'--violet':css(tint(seen,dim,308,.14)),
      '--edge':css(mix(text,seen,.17))}};
  }
  // What shines through the panes: the chosen picture under its veil of paper.
  function behind(img,paper){
    if(!img?.complete||!img.naturalWidth)return null;
    const c=document.createElement('canvas'),g=c.getContext('2d',{willReadFrequently:true});
    c.width=32;c.height=20;
    try{
      g.drawImage(img,0,0,32,20);
      const d=g.getImageData(0,0,32,20).data,clear=Number(getComputedStyle(img).opacity),dots=[];
      for(let i=0;i<d.length;i+=4)dots.push(mix([d[i],d[i+1],d[i+2]],paper,clear));
      dots.sort((a,b)=>lum(a)-lum(b));
      const mean=[0,1,2].map(k=>dots.reduce((n,v)=>n+v[k],0)/dots.length),low=dots[Math.floor(dots.length*.03)],high=dots[Math.floor(dots.length*.97)];
      return {mean,low,high,key:[mean,low,high].flat().map(Math.round).join()};
    }catch{return null}
  }
  window.deskCards=Object.freeze({names:Object.keys(cards),dress,plain,behind,contrast,tune,mix,far,lch,rgb,
    swatches:name=>cards[name].split('|')[0].split(' ').map(x=>'#'+x)});
})();
