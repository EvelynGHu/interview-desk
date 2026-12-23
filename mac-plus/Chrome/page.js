// Runs only in Chrome's extension-isolated world on an owned background tab.
(() => {
  'use strict';
  if (globalThis.deskXHS) return;
  const fail = code => ({status:'not_sent',code});
  const uncertain = () => ({status:'pending',code:'unknown'});
  const wait = n => new Promise(resolve => setTimeout(resolve,n));
  const clean = text => String(text??'').replace(/\r\n?/g,'\n').replace(/\u00a0/g,' ').trim();
  const label = text => clean(text).normalize('NFC');
  const visible = el => el && el.getBoundingClientRect().width>0 && el.getBoundingClientRect().height>0 &&
    getComputedStyle(el).visibility!=='hidden';
  const field = '.xhs-im-input-bar-editor[contenteditable="true"]';
  let armed = '', attempted = false;
  const stamp = r => JSON.stringify([r.op,r.uid,r.account,r.name,r.body,r.expires]);
  function inspect(r, writing=false) {
    if(!Number.isFinite(r.expires)||Date.now()>=r.expires*1000)return fail('expired');
    if(document.visibilityState!=='hidden')return fail('tab_changed');
    if(!/^[0-9a-f]{24}$/.test(r.uid)||r.uid===r.account||
       location.href!=='https://www.xiaohongshu.com/chat/'+r.uid)return fail('target');
    if([...document.querySelectorAll('iframe[src*="captcha"],[class*="captcha"],.verify-container')].some(visible))
      return fail('verify');
    if([...document.querySelectorAll('.login-container,.login-modal,[class*="login-box"],input[placeholder*="手机号"]')].some(visible))return fail('login');
    const accounts=new Set([...document.links].filter(el=>clean(el.innerText)==='我').map(el=>el.pathname));
    if(!accounts.size)return fail('loading');
    if(accounts.size!==1||!accounts.has('/user/profile/'+r.account))return fail('account');
    const windows=document.querySelectorAll('.xhs-im-chat-window');
    if(windows.length!==1||!visible(windows[0]))return fail('loading');
    const root=windows[0],header=root.querySelector('.xhs-im-chat-window__header-name');
    if(!visible(header)||!label(header.innerText))return fail('loading');
    if(label(header.innerText)!==label(r.name))return fail('target');
    const avatar=root.querySelector('.xhs-im-chat-window__header-avatar');
    if(avatar?.alt&&label(avatar.alt)!==label(r.name))return fail('target');
    const list=root.querySelector('.xhs-im-msg-list');
    if(!list||root.querySelector('[aria-busy="true"],.xhs-im-msg-list__loading'))return fail('loading');
    const items=[...list.querySelectorAll('.chat-item')];
    const error=root.querySelector('[class*="--failed"],[class*="__retry"],[class*="--sending"],[title*="发送失败"]');
    if(error)return fail('blocked');
    if(r.op==='watch'){
      if(root.querySelectorAll('.xhs-im-chat-window__header-name').length!==1||
         root.querySelectorAll('.xhs-im-msg-list').length!==1||
         [...document.querySelectorAll('[role="dialog"],.mask-paper')].some(visible))return fail('blocked');
      return watchList(list,items,r.body);
    }
    if(items.length) {
      const own=items.filter(e=>e.querySelector('img[alt="我的头像"]')&&e.querySelector('.chat-item__bubble--me .xhs-im-bubble__text'));
      const match=own.filter(e=>clean(e.querySelector('.chat-item__bubble--me .xhs-im-bubble__text').innerText)===clean(r.body));
      return {status:'not_sent',code:'existing',matched:match.length===1&&own.length===1};
    }
    const boxes=root.querySelectorAll(field);
    if(boxes.length!==1||!visible(boxes[0]))return fail('loading');
    const box=boxes[0];
    if(box.getAttribute('aria-disabled')==='true'||[...document.querySelectorAll('[role="dialog"],.mask-paper')].some(visible))
      return fail('blocked');
    if(!writing&&(box.textContent||box.querySelector('img,video,audio,[contenteditable=false]')))return fail('draft');
    return {status:'ready',root,box};
  }
  function watchList(list,items,body) {
    if(!items.length||!visible(list)||!['interactive','complete'].includes(document.readyState))return fail('loading');
    // Treat an incomplete timeline or unfamiliar message type as needing inspection.
    if(getComputedStyle(list).flexDirection==='column-reverse'||
       list.scrollTop<0||list.scrollHeight-list.clientHeight-list.scrollTop>4)return fail('review');
    const needle=clean(body);
    const mine=items.map(item=>{
      const text=item.querySelectorAll('.chat-item__bubble--me .xhs-im-bubble__text');
      if(!visible(item)||text.length!==1||!visible(text[0])||!item.querySelector('img[alt="我的头像"]')||
         item.querySelectorAll('.xhs-im-bubble__text').length!==1||item.querySelector('.chat-item'))return '';
      return clean(text[0].innerText);
    });
    const matches=mine.flatMap((msg,index)=>msg.includes(needle)?[index]:[]);
    if(!matches.length)return fail('unmatched');
    if(matches.length!==1||mine.slice(matches[0]+1).some(msg=>!msg))return fail('review');
    // Unknown content outside chat rows may indicate a changed site layout.
    if([...list.querySelectorAll('.xhs-im-bubble__text,img,video,audio')].some(el=>!el.closest('.chat-item')))return fail('review');
    return {code:'candidate',anchor:items[matches[0]],tail:items.at(-1),count:items.length};
  }
  async function watch(r) {
    const validId=s=>typeof s==='string'&&/^[0-9a-f]{24}$/.test(s);
    if(!validId(r.uid)||!validId(r.account)||r.account===r.uid||
       typeof r.name!=='string'||!label(r.name)||r.name.length>512||
       typeof r.body!=='string'||!clean(r.body)||r.body.length>70000)return fail('invalid');
    const limit=Math.min(r.expires*1000-400,Date.now()+14500);
    let prior,stable=0;
    do {
      const s=inspect(r);
      if(s.code==='candidate'){
        stable=prior?.anchor===s.anchor&&prior.tail===s.tail&&prior.count===s.count?stable+1:1;
        if(stable>=(document.readyState==='complete'?3:5))return fail('quiet');
      }else if(!['loading','unmatched'].includes(s.code))return fail(s.code||'page');
      prior=s;
      await wait(500);
    }while(Date.now()<limit);
    return fail(prior?.code==='unmatched'?'unmatched':'page');
  }
  async function read(r,confirm) {
    const limit=Date.now()+5200;
    let good=0;
    do {
      const s=inspect(r);
      if(s.status==='ready'&&!confirm){
        if(++good>=2)return s;
      } else {
        good=0;
        if(s.code==='existing')return confirm&&s.matched?{status:'sent',code:'verified'}:fail('existing');
        if(s.status!=='ready'&&s.code!=='loading')return s;
      }
      await wait(450);
    }while(Date.now()<limit);
    return fail('page');
  }
  globalThis.deskXHS=async(step,r)=>{
    if(r?.op==='watch'||step==='watch'){
      armed='';
      return r?.op==='watch'&&step==='watch'?watch(r):fail('invalid');
    }
    if(!r||!['check','dispatch'].includes(r.op)||!r.name||typeof r.body!=='string')return fail('invalid');
    if(step==='prepare'){
      armed='';
      const state=await read(r,false);
      if(state.status!=='ready')return fail(state.code);
      if(r.op==='dispatch'&&!attempted&&r.body.trim())armed=stamp(r);
      return {status:'ready',code:'ready'};
    }
    if(r.op!=='dispatch'||!r.body.trim())return fail('invalid');
    if(step==='verify'){
      const result=await read(r,true);
      return result.status==='sent'?result:uncertain();
    }
    if(step!=='send'||attempted||!armed||armed!==stamp(r))return fail('invalid');
    armed='';
    attempted=true;
    const state=inspect(r);
    if(state.status!=='ready')return fail(state.code);
    const {box,root}=state;
    box.focus({preventScroll:true});
    if(document.activeElement!==box||inspect(r).box!==box)return fail('draft');
    box.innerText=r.body;
    box.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:r.body}));
    await wait(180);
    if(inspect(r,true).box!==box||document.activeElement!==box||clean(box.innerText)!==clean(r.body))return fail('draft');
    const buttons=[...root.querySelectorAll('.xhs-im-input-bar button')].filter(b=>visible(b)&&
      [clean(b.innerText),b.title,b.getAttribute('aria-label')].includes('发送'));
    if(buttons.length>1||buttons.some(b=>b.disabled||b.getAttribute('aria-disabled')==='true'))return fail('blocked');
    // Exactly one gesture. Only a second read in a freshly loaded document can confirm it.
    if(buttons.length===1)buttons[0].click();
    else box.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true,cancelable:true}));
    const end=Date.now()+3400;
    do{
      await wait(250);
      const after=inspect(r,true);
      if(after.matched)return {status:'submitted',code:'submitted'};
      if(after.code&&after.code!=='loading')return uncertain();
    }while(Date.now()<end);
    return uncertain();
  };
})();
