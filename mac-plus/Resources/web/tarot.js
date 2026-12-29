// 抽一张塔罗牌: one card floats over 深度, small, like a pet on the desk. Drag it anywhere,
// click it to turn it over: it comes closer, so that its back can be read, and another click
// (or one beside it) puts it back. Double-click to put it away. The pictures are
// works by Alphonse Mucha himself (1860–1939), who never drew a tarot deck; which picture
// stands for which card is our own choice. The other deck, 飞出画框的鸟, has 78 famous
// pictures by many hands, each with one reading and a question.
(()=>{
  'use strict';
  const deck=window.deskTarotText.map(c=>({name:c.name,mark:c.mark,art:c.art,up:c.up.keywords,down:c.down.keywords,more:c}));
  const decks={bird:window.deskTarotBird,mucha:deck},names={bird:'飞出画框的鸟',mucha:'穆夏'};
  // Optional local reproductions. Set data-local-art="bird mucha" on the
  // tarot.js script tag to enable either or both folders in a local build.
  const enabled=new Set((document.currentScript?.dataset.localArt||'').split(/\s+/));
  const two=i=>String(i).padStart(2,'0'),images=new Map();
  const file=i=>images.get('mucha'+i)?.[0]||plate('mucha',i);
  const front=i=>images.get('bird'+i)?.[0]||plate('bird',i);
  const whole=i=>images.get('bird'+i)?.[1]||plate('bird',i);
  const pick=n=>{const a=new Uint32Array(1);crypto.getRandomValues(a);return a[0]%n};
  // The card that lies on the desk, and where: shares of the free room, so that it stays
  // in sight when the window changes. It is kept until it is put away or the app is quit.
  let held=null,el=null,turn=0,settled;
  // Turned over, the card is this many times as large, or as large as there is room for.
  const near=2.75,hint='拖动换位置，点一下看解释，双击收起';
  // The old signs of the four elements.
  const signs={火:'M12 3.500L21.500 20h-19z',风:'M12 3.500L21.500 20h-19zM5.700 14.500h12.600',水:'M12 20.500L2.500 4h19z',土:'M12 20.500L2.500 4h19zM5.700 9.500h12.600'};
  const sign=e=>signs[e]?`<svg class="is-${{火:'fire',风:'air',水:'water',土:'earth'}[e]}" viewBox="0 0 24 24" aria-hidden="true"><path d="${signs[e]}"/></svg>`:'';

  // ---------- 飞出画框的鸟
  // The bird, cut from paper, heading up to the right, about 40 units long.
  const bird='<path class="far" d="M3-1C6-9 12-16 21-19 20-11 16-4 9 2Z"/><path d="M-21 13C-15 9-10 6-5 3-9-4-12-13-11-23-3-18 3-11 7-4 10-6 13-7 16-6L20-5.500 16.500-3C15 1 11 5 5 6.500-1 8-7 9-12 12L-19 17-16.500 13Z"/>';
  const feather='<path d="M-6 3C-3-2 2-4 7-4 5 0 0 3-6 3ZM-8 4.500L-4 1.500"/>';
  // Self-contained bookplates use the work's title, the card's number,
  // and the same paper bird or elemental sign as the rest of the deck.
  function plate(kind,i){
    const card=decks[kind][i],flying=kind==='bird',element=card.more?.tag?.[0];
    const hue=flying?{权杖:'#844538',圣杯:'#285567',宝剑:'#425074',星币:'#355947'}[card.suit]||'#24505a':
      {火:'#733c38',水:'#24465a',风:'#414360',土:'#37564e'}[element];
    const gold='#dfbb74',paper='#fff2ce',title=card.art.split('》')[0].slice(1);
    const n=Math.ceil(title.length/2),lines=title.length<=8?[title]:[title.slice(0,n),title.slice(n)];
    const label=card.mark||card.name;
    const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
    const sigil=flying?
      `<g transform="translate(139 157) rotate(-7) scale(2.7)" fill="${paper}" stroke="${hue}" stroke-width=".55">${bird}</g>
       <g transform="translate(118 202) rotate(-20) scale(1.5)" fill="${gold}">${feather}</g>`:
      `<circle cx="132" cy="161" r="51" fill="none" stroke="${gold}" stroke-dasharray="2 5"/>
       <path d="${signs[element]}" transform="translate(90 119) scale(3.5)" fill="none" stroke="${paper}" stroke-linejoin="round" stroke-width="1.1"/>`;
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="264" height="398" viewBox="0 0 264 398">
      <rect width="264" height="398" fill="${hue}"/>
      <g fill="none" stroke="${gold}">
        <rect x="9" y="9" width="246" height="380" rx="6"/>
        <path d="M36 17H228Q228 36 247 36V362Q228 362 228 381H36Q36 362 17 362V36Q36 36 36 17Z" stroke-width="2"/>
        <path d="M42 248V161a90 90 0 0 1 180 0V248M48 235V161a84 84 0 0 1 168 0V235" opacity=".7"/>
        <circle cx="132" cy="161" r="65"/><circle cx="132" cy="161" r="72" stroke-dasharray="1 6" stroke-width="5"/>
        <path d="M42 260H116L132 252 148 260H222M42 260H116L132 268 148 260H222M85 350H179"/>
      </g>
      ${sigil}
      <g text-anchor="middle" font-family="Georgia, Songti SC, serif" fill="${paper}">
        <text x="132" y="55" font-size="26" letter-spacing="2">${escape(label)}</text>
        ${lines.map((s,j)=>`<text x="132" y="${lines.length===1?318:302+31*j}" font-size="23" font-weight="600">${escape(s)}</text>`).join('')}
        <text x="132" y="372" font-size="16" letter-spacing="3" fill="${gold}">${names[kind]}</text>
      </g></svg>`;
    return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
  }
  const link=(what,at)=>at?`<a href="${at[1].replaceAll('&','&amp;').replaceAll('"','&quot;')}" target="_blank" rel="noopener noreferrer" tabindex="-1" title="在浏览器里打开"><i>${what}</i>${at[0]}</a>`:'';
  function about(i){
    const {name,mark,art,by,picture,meaning,ask,see,more}=decks.bird[i],part=(title,text)=>`<section><h4>${title}</h4><p>${text}</p></section>`;
    const hasArt=images.has('bird'+i),ratio=hasArt?decks.bird[i].ratio:264/398;
    // The whole picture: a wide one above the words, a tall one beside them.
    const title=`<strong>${name}</strong><em>${mark?`<i>${mark}</i>`:''}</em>`,work=`<p class="tarot-work"><b>${art}</b><span>${by}</span></p>`,img=`<img src="${whole(i)}" alt="" draggable="false">`;
    const high=hasArt?Math.min(212,150/ratio):172;
    const head=ratio>1.05?`<div class="tarot-wide" style="flex-basis:${Math.round(294/ratio)}px">${img}</div><div class="tarot-head wide"><div>${title}</div>${work}</div>`
      :`<div class="tarot-head tall"><span class="tarot-tall" style="width:${Math.round(high*ratio)}px;height:${Math.round(high)}px">${img}</span><div>${title}${work}</div></div>`;
    return head+part('画中',picture)+part('牌意',meaning)+part('问题',ask)+`<nav>${link('看画',see)}${link('资料',more)}</nav>`;
  }

  function face(){
    const plain=held.kind==='bird';
    el.classList.toggle('bird',plain);
    // There are links on the back of this one, which a picture could not have.
    el.setAttribute('role',plain?'group':'img');
    if(plain){
      const {name,mark,art,by,picture,meaning,ask}=decks.bird[held.i];
      el.classList.remove('reversed');
      el.setAttribute('aria-label',`塔罗牌：${name}。${art}，${by}。${picture}牌意：${meaning}问题：${ask}`);
      el.querySelector('.tarot-front').innerHTML=`<span class="tarot-art"><img src="${front(held.i)}" alt="" draggable="false"></span><span class="tarot-name">${mark?`<i>${mark}</i>`:''}${name}</span>`;
      el.querySelector('.tarot-text').innerHTML=about(held.i);
      return;
    }
    const {name,art,mark,more}=deck[held.i],side=held.down?'逆位':'正位',key=held.down?'down':'up';
    const r=more[key];
    el.classList.toggle('reversed',held.down);
    el.setAttribute('aria-label',`塔罗牌：${name}，${side}。${r.keywords}。${more.tag}。穆夏${art}年。${more.picture}牌意：${r.meaning}状态：${r.state}建议：${r.advice}`);
    el.querySelector('.tarot-front').innerHTML=`<span class="tarot-art"><img src="${file(held.i)}" alt="" draggable="false"></span>
      <span class="tarot-name">${mark?`<i>${mark}</i>`:''}${name}${held.down?'<small>逆位</small>':''}</span>`;
    el.querySelector('.tarot-text').innerHTML=back(held.i,key);
  }
  function back(i,key){
    const {name,mark,art,more}=deck[i],r=more[key],tag=more.tag;
    const elements=[...new Set(tag.includes('中之')?[tag[0],tag.at(-1)]:[tag[0]])];
    const part=(title,text)=>`<section><h4>${title}</h4><p>${text}</p></section>`;
    // Keep the artwork upright beside its caption, even on reversed cards.
    return `<div class="tarot-head"><img src="${file(i)}" alt="" draggable="false"><div>
      <strong>${name}</strong><em>${mark?`<i>${mark}</i>`:''}${key==='down'?'逆位':'正位'}</em>
      <p>${r.keywords.split('，').map(x=>`<span>${x}</span>`).join('')}</p>
      <span class="tarot-element">${elements.map(sign).join('')}${tag.replace('·',' · ')}</span>
      <small>穆夏${art.replace('》','》<br>')} 年</small></div></div>`+
      part('画中',more.picture)+part('牌意',r.meaning)+part('状态',r.state)+part('一句建议',r.advice);
  }
  function place(){
    const box=el.parentElement.getBoundingClientRect(),w=el.offsetWidth,h=el.offsetHeight,pad=8,keep=(v,all,own,k)=>{const more=(k-1)*own/2,low=pad+more,high=all-own-pad-more;return low>high?(all-own)/2:Math.max(low,Math.min(high,v))};
    let k=1;
    if(el.classList.contains('open')){k=Math.max(1,Math.min(near,(box.width-2*pad)/w,(box.height-2*pad)/h));el.style.setProperty('--near',k)}
    el.style.transform=`translate(${Math.round(keep(pad+(box.width-w-2*pad)*held.x,box.width,w,k))}px,${Math.round(keep(pad+(box.height-h-2*pad)*held.y,box.height,h,k))}px)`;
  }
  // Over it goes, and closer, but never over the edge of the desk.
  function over(on){
    if(!el||el.classList.contains('open')===on)return;
    el.classList.add('turning');el.classList.toggle('open',on);
    // No tooltip over the words.
    el.title=on?'':hint;
    place();clearTimeout(settled);settled=setTimeout(()=>el?.classList.remove('turning'),660);
  }
  // The side of 飞出画框的鸟 that lies up while it is shuffled.
  const cover=`<svg viewBox="0 0 330 572"><rect class="gold" x="62" y="120" width="206" height="332" rx="3"/><rect class="line" x="71" y="129" width="188" height="314"/><rect class="bare" x="82" y="140" width="166" height="292"/><g class="bird" transform="translate(226 138) rotate(-8) scale(3.300)">${bird}</g><g class="feather" transform="translate(150 384) rotate(16) scale(2.600)">${feather}</g></svg>`;
  function build(host){
    el=document.createElement('div');
    el.className='tarot';el.setAttribute('role','img');el.title=hint;
    el.innerHTML='<div class="tarot-float"><div class="tarot-card"><div class="tarot-front"></div><div class="tarot-back"><div class="tarot-text"></div><div class="tarot-cover" aria-hidden="true">'+cover+'</div></div></div></div>';
    host.append(el);
    let from=null,moved=false,later;
    // The caret stays where it is, and nothing gets selected.
    el.addEventListener('mousedown',e=>e.preventDefault());
    el.addEventListener('pointerdown',e=>{
      // A link is only a link.
      if(!e.isPrimary||e.button!==0||e.target.closest('a'))return;
      const a=el.getBoundingClientRect();
      from={dx:e.clientX-a.left,dy:e.clientY-a.top,x:e.clientX,y:e.clientY};moved=false;
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove',e=>{
      if(!from||!moved&&Math.hypot(e.clientX-from.x,e.clientY-from.y)<4)return;
      moved=true;el.classList.remove('turning');el.classList.add('held');
      const box=el.parentElement.getBoundingClientRect(),room=(all,own)=>Math.max(1,all-own-16);
      held.x=Math.max(0,Math.min(1,(e.clientX-from.dx-box.left-8)/room(box.width,el.offsetWidth)));
      held.y=Math.max(0,Math.min(1,(e.clientY-from.dy-box.top-8)/room(box.height,el.offsetHeight)));
      place();
    });
    for(const type of ['pointerup','pointercancel'])el.addEventListener(type,()=>{from=null;el.classList.remove('held')});
    el.addEventListener('click',e=>{
      if(moved||e.target.closest('a'))return;
      clearTimeout(later);
      // Wait a moment: it may become a double-click.
      later=setTimeout(()=>el&&over(!el.classList.contains('open')),230);
    });
    el.addEventListener('dblclick',e=>{clearTimeout(later);if(!moved&&!e.target.closest('a'))close()});
    const watch=new ResizeObserver(()=>{if(el?.isConnected)place();else watch.disconnect()});
    watch.observe(host);
  }
  // Back to work: a click anywhere else puts it back as well.
  addEventListener('pointerdown',e=>{if(el?.isConnected&&!el.contains(e.target))over(false)},true);
  function prepare(kind,i){
    if(!enabled.has(kind)||location.protocol!=='file:'||images.has(kind+i))return;
    const urls=kind==='bird'?[`tarot-bird/${two(i)}.jpg`,`tarot-bird/${two(i)}-whole.jpg`]:[`tarot/${two(i)}.jpg`];
    const load=src=>new Promise(resolve=>{
      const img=new Image();
      img.onload=()=>resolve(true);img.onerror=()=>resolve(false);img.src=src;
    });
    Promise.all(urls.map(load)).then(ok=>{if(ok.every(Boolean))images.set(kind+i,urls)});
  }
  async function draw(host,kind='bird'){
    if(!host||!decks[kind])return;
    const mine=++turn,last=held?.kind===kind?held.i:-1;
    let i=pick(decks[kind].length-(last<0?0:1));
    if(last>=0&&i>=last)i++;
    const next={kind,i,down:kind==='mucha'&&pick(2)===1,x:held?.x??1,y:held?.y??1};
    const fresh=!el?.isConnected;
    if(fresh){held=next;build(host);el.classList.add('dealt','hidden','covered');el.classList.toggle('bird',kind==='bird');place()}
    // Face down while it is shuffled, then it turns over.
    over(false);el.classList.add('hidden','covered');
    prepare(kind,i);
    await new Promise(r=>setTimeout(r,fresh?520:430));
    if(mine!==turn||!el?.isConnected)return;
    held=next;face();
    el.classList.remove('hidden','dealt');
    // The pattern stays on the back until the card has turned all the way.
    setTimeout(()=>{if(mine===turn)el?.classList.remove('covered')},700);
  }
  // Another deck was chosen: the card on the desk is dealt again from that one.
  function change(host,kind){if(held&&held.kind!==kind)draw(host,kind)}
  function show(host){
    if(!held)return;
    build(host);face();place();
  }
  function close(){
    const old=el;
    turn++;held=el=null;
    if(!old)return;
    old.classList.add('gone');
    setTimeout(()=>old.remove(),260);
  }
  window.deskTarot=Object.freeze({draw,change,show,close,deck,back,decks,names,about});
})();
