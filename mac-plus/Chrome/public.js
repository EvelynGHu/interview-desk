// Public pages only. This isolated reader has no chat, click, input or storage APIs.
(() => {
  'use strict';
  const site='https://www.xiaohongshu.com';
  const id=v=>typeof v==='string'&&/^[a-f0-9]{24}$/.test(v);
  const reply=(code,items)=>items?{status:'not_sent',code,items}:{status:'not_sent',code};
  const validNote=/^https:\/\/www\.xiaohongshu\.com\/explore\/[0-9a-f]{24}$/;
  const control=/[\x00-\x1f\x7f-\x9f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/;
  function sensitive(s) {
    const folded=s.normalize('NFKC').replace(/[\s·_()-]/g,'');
    return control.test(s) || /[@＠✉📧📩📮☎📞📱💌🛰🧣🔗]|https?:|www\.|[a-z0-9]\.(?:com|cn|io|net|org|co|me|xyz|app)\b|(?:xsec|access|auth)?token|xsec|sessionid|cookie|bearer|[?&=]|[a-z0-9]{24,}/i.test(folded) ||
      /微[信芯❤]|加[我v薇微]|私信|私聊|私我|邮箱|邮件|电邮|联系|电话|手机[号码]|小红书号|红薯号|公众号|商务|加群|企微|wechat|e?mail:|(?:qq|vx|wx|v信|v号|薇信|绿泡泡|小绿书)(?:[:a-z0-9]|$)/i.test(folded) ||
      /[0-9零〇一二三四五六七八九壹贰叁肆伍陆柒捌玖幺]{6}/.test(folded.replace(/[.、,，/]/g,''));
  }
  function brief(text,max) {
    if(typeof text!=='string'||text.length>2048||sensitive(text))return '';
    const s=text.trim().replace(/\s+/g,' ');
    return Array.from(s).slice(0,max).join('');
  }
  function url(r) {
    if(!r||!id(r.account)||!Number.isFinite(r.expires))return '';
    const search=r.op==='publicSearch';
    const allow=['op','account','expires',search?'query':'uid'];
    if(Object.keys(r).some(k=>!allow.includes(k)))return '';
    if(!search)return r.op==='publicProfile'&&id(r.uid)&&r.uid!==r.account?site+'/user/profile/'+r.uid:'';
    if(typeof r.query!=='string'||!r.query.trim()||Array.from(r.query).length>80||sensitive(r.query))return '';
    try {
      return site+'/search_result?keyword='+encodeURIComponent(r.query.trim()).replace(/'/g,'%27')+'&source=web_search_result_notes';
    } catch {return '';}
  }

  // Recheck in the worker. Only validated fields can cross the native bridge.
  function validate(value,r) {
    if(!url(r)||value?.status!=='not_sent')return reply('invalid');
    if(Date.now()>=r.expires*1000)return reply('expired');
    if(value.code!=='public_ok'){
      return reply(['invalid','login','account','verify','target','blocked','expired','tab_changed','timeout'].includes(value.code)?value.code:'page');
    }
    const profile=r.op==='publicProfile',items=[],seen=new Set();
    if(!Array.isArray(value.items)||(profile?value.items.length!==1:value.items.length>8))return reply('page');
    for(const x of value.items){
      if(!id(x?.uid)||x.uid===r.account||seen.has(x.uid)||(profile&&x.uid!==r.uid))return reply('target');
      seen.add(x.uid);
      const cap=profile?6:3;
      if(!x.name||brief(x.name,48)!==x.name||brief(x.bio,160)!==x.bio||(!profile&&x.bio!=='')||
         !Array.isArray(x.titles)||x.titles.length>cap||(!profile&&!x.titles.length)||
         !x.titles.every(t=>t&&brief(t,80)===t)||
         !Array.isArray(x.links)||x.links.length>x.titles.length||
         !x.links.every(t=>typeof t==='string'&&validNote.test(t)))return reply('page');
      items.push({uid:x.uid,name:x.name,titles:[...x.titles],bio:x.bio,links:[...x.links]});
    }
    return reply('public_ok',items);
  }
  function visible(el) {
    if(!el||el.closest('[hidden],[inert],[aria-hidden="true"],[class*="xhs-im-"],.chat-item'))return false;
    const rect=el.getBoundingClientRect(),css=getComputedStyle(el);
    return rect.width>0&&rect.height>0&&css.visibility==='visible'&&css.display!=='none'&&css.opacity!=='0';
  }
  const all=(root,selector)=>[...root.querySelectorAll(selector)].filter(visible);
  function one(root,selector) {
    const nodes=all(root,selector);
    return nodes.length===1?nodes[0]:null;
  }
  function publicPath(a) {
    // Never return href, query strings or tracking credentials.
    return a.origin===site&&!a.username&&!a.password?a.pathname:'';
  }
  function owner(a) {
    return /^\/user\/profile\/([0-9a-f]{24})\/?$/.exec(publicPath(a))?.[1];
  }
  function note(card,profile) {
    const authors=all(card,'a.author[href],.author-wrapper a[href*="/user/profile/"],.author a[href*="/user/profile/"]');
    if(authors.length>1||(!authors.length&&!profile))return;
    const author=authors[0],uid=author?owner(author):profile.uid;
    if(!uid||(profile&&uid!==profile.uid))return;
    const name=author?brief((one(author,'.name,.nickname,.author-name')||author).innerText,48):profile.name;
    if(!name||(profile&&name!==profile.name))return;
    const heading=one(card,'.title');
    const title=brief(heading?.innerText,80);
    if(!title)return;
    const ids=new Set();
    let owned=false;
    for(const a of all(card,'a[href]')) {
      const path=publicPath(a);
      const canonical=/^\/(?:explore|search_result)\/([a-f0-9]{24})\/?$/.exec(path);
      const scoped=/^\/user\/profile\/([a-f0-9]{24})\/([a-f0-9]{24})\/?$/.exec(path);
      if(scoped&&scoped[1]!==uid)return;
      if(scoped)owned=true;
      if(owner(a)&&owner(a)!==uid)return;
      if(canonical||scoped)ids.add(canonical?.[1]||scoped[2]);
    }
    // Profile grids may omit repeated author labels. Require an explicit
    // /user/profile/<owner>/<note> link before attributing any such row.
    if(ids.size>1||(!author&&!owned))return;
    const link=ids.size===1?site+'/explore/'+[...ids][0]:'';
    return {uid,name,title,link};
  }
  function profileInfo(uid) {
    const label=one(document,'.user-info .user-name,.user-info .user-nickname,.user-info .nickname,'+
      '.user-page .user .user-name,.user-page .user-content .user-name,.user .info .user-name');
    const root=label?.closest('.user-info,.user .info,.user-page .user-content,.user-page .user');
    if(!root)return null;
    const name=brief(label.innerText,48);
    if(!name)return null;
    // A visible profile link on the name must agree with the requested UID.
    const linked=label.closest('a[href]');
    if(linked&&owner(linked)!==uid)return null;
    const lines=(one(root,'.user-desc,.user-description,.desc')?.innerText||'').split(/\r?\n/);
    const parts=[];
    for(const line of lines) {
      if(!line.trim())continue;
      const text=brief(line,160);
      if(!text)break;
      parts.push(text);
    }
    return {uid,name,bio:brief(parts.join(' '),160),titles:[],links:[]};
  }
  function snapshot(r,expected) {
    if(Date.now()>=r.expires*1000)return reply('expired');
    if(document.visibilityState!=='hidden')return reply('tab_changed');
    if(location.href!==expected)return reply('target');
    if(all(document,'iframe[src*="captcha"],[class*="captcha"],.verify-container').length)return reply('verify');
    if(all(document,'.login-container,.login-modal,[class*="login-box"],input[placeholder*="手机号"]').length)return reply('login');
    if(document.querySelector('.xhs-im-chat-window,.xhs-im-msg-list,.chat-item')||
       all(document,'[role="dialog"],.mask-paper,.note-detail-mask,.note-detail-modal').length)return reply('blocked');
    if(!['interactive','complete'].includes(document.readyState))return reply('loading');
    const me=all(document,'a[href*="/user/profile/"]').filter(a=>
      !a.closest('.note-item,.user-info,.user-content,.author-wrapper')&&a.innerText.trim()==='我');
    if(!me.length)return reply('loading');
    if(me.some(a=>owner(a)!==r.account))return reply('account');
    const isProfile=r.op==='publicProfile';
    const profile=isProfile?profileInfo(r.uid):null;
    if(isProfile&&!profile)return reply('loading');
    const entries=new Map(),ambiguous=new Set();
    if(profile)entries.set(profile.uid,profile);
    for(const card of all(document,'section.note-item,.note-item').slice(0,48)) {
      if(card.closest('aside,.recommend-container,.recommended,.related-notes,.advertisement,.ad-item'))continue;
      const data=note(card,profile);
      if(!data||data.uid===r.account||ambiguous.has(data.uid))continue;
      const {uid,name,title,link}=data;
      const entry=entries.get(uid)||{uid,name,bio:'',titles:[],links:[]};
      if(entry.name!==name){entries.delete(uid);ambiguous.add(uid);continue;}
      if(entry.titles.length>=(profile?6:3)||entry.titles.includes(title)||(link&&entry.links.includes(link)))continue;
      // Titles with verified links occupy the front in the same order.
      if(link){
        entry.titles.splice(entry.links.length,0,title);
        entry.links.push(link);
      }else entry.titles.push(title);
      entries.set(uid,entry);
    }
    if(!entries.size&&!all(document,'.search-empty,.search-result-empty,.no-result').some(el=>/暂无|没有找到|无结果/.test(el.innerText)))return reply('loading');
    return validate(reply('public_ok',[...entries.values()].slice(0,8)),r);
  }
  async function read(r) {
    const expected=url(r);
    if(!expected)return reply('invalid');
    const end=Math.min(r.expires*1000-400,Date.now()+14500);
    let previous='';
    do {
      const s=snapshot(r,expected);
      if(s.code==='public_ok'){
        const state=JSON.stringify(s.items);
        if(previous===state)return s;
        previous=state;
      }else if(s.code==='loading')previous='';
      else return s;
      await new Promise(resolve=>setTimeout(resolve,500));
    }while(Date.now()<end);
    return reply('page');
  }
  globalThis.deskPublic=Object.freeze({url,read,validate});
})();
