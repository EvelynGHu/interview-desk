'use strict';
(() => {
  const pairing = document.querySelector('#pairing');
  const initial = location.hash.slice(1);
  if (location.hash || location.search) history.replaceState(null,'',location.pathname);
  const encoder=new TextEncoder();
  let key, db;
  function base64(b) {
    let out='';
    for(let i=0;i<b.length;i+=16384)out+=String.fromCharCode(...b.subarray(i,i+16384));
    return btoa(out);
  }
  const unbase64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
  const meta=(iv,rev)=>({name:'AES-GCM',iv,additionalData:encoder.encode('InterviewDesk-v1/'+rev)});
  async function seal(data,rev) {
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const cipher=new Uint8Array(await crypto.subtle.encrypt(meta(iv,rev),key,encoder.encode(JSON.stringify(data))));
    const out=new Uint8Array(12+cipher.length);out.set(iv);out.set(cipher,12);
    return base64(out);
  }
  async function openBox({rev,blob}) {
    if(!rev||!blob) throw Error('请先打开 Mac 上的采访台，完成首次同步。');
    try {
      const b=unbase64(blob);
      const clear=await crypto.subtle.decrypt(meta(b.subarray(0,12),rev),key,b.subarray(12));
      const snapshot=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(clear));
      if(snapshot.v!==1||!Array.isArray(snapshot.projects))throw Error();
      return snapshot;
    } catch {throw Error('无法读取这份加密资料，请从 Mac 重新配对。')}
  }
  async function api(body) {
    const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),20000);
    let r;
    try{
      const response=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},
        credentials:'same-origin',referrerPolicy:'same-origin',cache:'no-store',redirect:'error',
        signal:ctl.signal,body:JSON.stringify(body)});
      r=await response.json();
    } catch {
      throw Error(body.op==='write'?'暂时无法确认是否已保存。请先复制修改的内容，恢复网络后刷新核实。':'连接中断。请检查网络后重试。');
    } finally {clearTimeout(timer)}
    if(!r.ok)throw Object.assign(new Error(r.error||'请求未完成。'),{code:r.code});
    return r;
  }
  function database() {
    return new Promise((resolve,reject)=>{
      const req=indexedDB.open('desk-device',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('keys');
      req.onsuccess=()=>resolve(req.result);
      req.onerror=req.onblocked=()=>reject(Error('请在 Safari 普通浏览窗口打开，并允许保存网站数据。'));
    });
  }
  function store(op,value) {
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('keys',op==='get'?'readonly':'readwrite'),s=tx.objectStore('keys');
      const r=op==='get'?s.get('sync'):op==='put'?s.put(value,'sync'):s.delete('sync');
      tx.oncomplete=()=>resolve(r.result);
      tx.onabort=tx.onerror=()=>reject(Error('无法保存配对，请检查 Safari 的网站数据设置。'));
    });
  }
  function explain(error='',busy=false){
    pairing.hidden=false;
    pairing.innerHTML='<img src="./icon.png" width="64" height="64" alt=""><h1>采访台</h1><p></p><p></p>';
    const [first,second]=pairing.querySelectorAll('p');
    first.textContent=busy?'正在连接你的采访台…':'在 Mac 上打开采访台，点「手机访问」生成配对码。';
    if (!busy)second.textContent='用 iPhone 相机扫码，在 Safari 中打开。配对后可以收藏本页，外出时直接访问。二维码只给你自己的设备使用。';
    if(error){
      const line=document.createElement('p');line.setAttribute('role','alert');line.textContent=error;pairing.append(line);
      const reload=document.createElement('button');reload.type='button';reload.textContent='重新连接';reload.onclick=()=>location.reload();pairing.append(reload);
    }
  }
  async function connect(){
    explain('',true);
    if(!window.isSecureContext||!crypto.subtle)throw Error('请用 Safari 通过 HTTPS 打开采访台。');
    db=await database();
    const link=/^link=([A-Za-z0-9_-]{43})\.([A-Za-z0-9_-]{43})$/.exec(initial);
    if(link){
      const data=unbase64(link[2].replace(/-/g,'+').replace(/_/g,'/')+'=');
      key=await crypto.subtle.importKey('raw',data,'AES-GCM',false,['encrypt','decrypt']);
      data.fill(0);
      await api({op:'claim',code:link[1]});
      await openBox(await api({op:'read'}));
      await store('put',key);
    }else{
      key=await store('get');
      if(!key){explain();return new Promise(()=>{});}
      try{await api({op:'head'})}catch(err){if(err.code==='auth'){await store('delete');key=null}throw err}
    }
    pairing.hidden=true;pairing.replaceChildren();
  }
  window.deskReady=connect().catch(e=>{explain(e.message);return new Promise(()=>{});});
  // Associate a displayed state with its source. Keep it in memory only. The
  // display's history omits receipts and thread IDs, so compare the raw rows.
  const views=new WeakMap();
  let displayed;
  function remember(result,data){
    const project=data.projects.find(p=>p.project===result.project);
    views.set(result,{project,rev:result.rev});
    displayed=result;
    return result;
  }
  function equal(a,b){
    if(a===b)return true;
    if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
    const keys=Object.keys(a);
    return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&equal(a[k],b[k]));
  }
  function changedPeople(before,after,req){
    const ids=[req.id];
    if(req.op==='record'&&req.event==='已请代转'&&req.intermediary)ids.push(req.intermediary);
    return ids.filter(id=>{
      const events=p=>p.log.filter(e=>e.item.id===id);
      const drafts=p=>Object.hasOwn(p.docs,id)?p.docs[id]:{};
      const old=events(before);
      return !old.length||!equal(old,events(after))||!equal(drafts(before),drafts(after));
    });
  }
  function reconcile(req,base,data,rev){
    const original=views.get(base);
    if(!original||original.rev!==req.rev||!original.project||original.project.project!==req.project)
      throw Error('没有找到原始版本，请保留内容后刷新。');
    const before=original.project,after=data.projects.find(p=>p.project===req.project);
    if(!after)throw Error('原选题已不在名单中。请先复制填写的内容，再刷新。');
    // The latest model still validates uniqueness for a new contact.
    if(req.op==='add'||(req.op==='brief'&&before.card===after.card))return;
    if(!['record','undoPhase','write'].includes(req.op))throw Error('已有更新，请保留内容后刷新。');
    const changed=changedPeople(before,after,req);
    if(!changed.length)return;
    const latest=remember(window.deskModel(data,{op:'state',project:req.project},rev),data);
    return {ok:false,code:'changed',latest,changed,error:'这位受访者的资料有更新，本次修改尚未保存。'};
  }
  window.deskRequest=async(req,base=displayed)=>{
    try{
      if(!key)throw Error('请先配对设备。');
      for(let attempt=0;attempt<2;attempt++){
        const r=await api({op:'read'}),data=await openBox(r),rev=String(r.rev);
        if(req.op==='plan')return window.deskModel(data,req,rev);
        if(req.op==='state')return remember(window.deskModel(data,req,rev),data);
        if(req.rev!==rev){
          const conflict=reconcile(req,base,data,rev);
          if(conflict)return conflict;
        }
        const result=window.deskModel(data,{...req,rev},rev);
        if(!result.ok)throw Error('请保留草稿并刷新后重试。');
        try{
          const saved=await api({op:'write',rev:r.rev,blob:await seal(data,r.rev+1)});
          result.rev=String(saved.rev);
          return remember(result,data);
        }catch(e){
          // A revision conflict guarantees the server rejected this write.
          // A timeout does not. Never automatically resend an uncertain event.
          if(e.code!=='conflict'||attempt)throw e;
        }
      }
    }catch(e){return {ok:false,error:e.code==='auth'?'配对已失效，请保留未保存内容并从 Mac 重新扫码。':e.message};}
  };
  window.deskDisconnect=async()=>{
    try{await api({op:'logout'})}catch(e){if(e.code!=='auth')throw e}
    await store('delete');key=null;location.replace('/');
  };
  window.addEventListener('pageshow',event=>{if(event.persisted)location.reload()});
})();
