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
  const standalone=!!navigator.standalone || !!window.matchMedia?.('(display-mode: standalone)').matches;
  const linkPattern=/^link=([A-Za-z0-9_-]{43})\.([A-Za-z0-9_-]{43})$/;
  let decoder;
  function loadReader(){
    if(window.jsQR)return Promise.resolve();
    if(!decoder)decoder=new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src='./jsQR.js';
      script.onload=resolve;
      script.onerror=()=>{decoder=null;script.remove();reject(Error('扫码工具未加载，请检查网络后重试。'))};
      document.head.append(script);
    });
    return decoder;
  }
  async function claim(link){
    const raw=unbase64(link[2].replace(/-/g,'+').replace(/_/g,'/')+'=');
    const next=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
    raw.fill(0);
    // A Home Screen app can inherit Safari's cookie without its IndexedDB key.
    // Give it a separate session and leave the original browser signed in.
    const request={op:'claim',code:link[1]};
    if(standalone&&!key)request.independent=true;
    await api(request);
    key=next;
    await openBox(await api({op:'read'}));
    await store('put',key);
  }
  function askToPair(reason=''){
    return new Promise(resolve=>{
      pairing.hidden=false;
      pairing.innerHTML=`<div class="pair-title"><img src="./icon.png?v=2" width="52" height="52" alt=""><h1>采访台</h1></div>
        <h2>${standalone?'连接主屏幕版':'连接你的采访台'}</h2>
        <p>${standalone?'主屏幕版需要单独配对一次。配对后，点桌面图标就能打开采访台。':'想从主屏幕打开？请先在 Safari 的分享菜单里选「添加到主屏幕」，再从新图标进入配对。'}</p>
        <p class="pair-how">在 Mac 采访台的「手机访问」里生成新配对码，然后在这里扫码。每张码限用一次，10 分钟内有效。</p>
        <p role="alert" hidden></p>
        <div id="pair-preview" hidden><video id="pair-camera" muted autoplay playsinline></video>
          <button type="button" id="cancel-scan">取消扫码</button></div>
        <div id="pair-actions"><button type="button" id="scan-pair">扫码配对</button>
          <label class="pair-file">拍照识别配对码<input type="file" id="pair-photo" accept="image/*" capture="environment"></label></div>
        <p class="pair-status" role="status"></p>
        <p class="pair-foot">只扫描自己电脑生成的配对码。画面仅在本机识别，不上传照片。</p>`;
      const el=s=>pairing.querySelector(s), camera=el('#pair-camera'), photo=el('#pair-photo');
      const message=el('[role=alert]'),status=el('.pair-status'),preview=el('#pair-preview'),actions=el('#pair-actions');
      const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
      let cycle=0,stream,timer,timeout,busy=false;
      function warn(text=''){message.textContent=text;message.hidden=!text}
      function stop(){
        cycle++;
        clearTimeout(timer);clearTimeout(timeout);
        stream?.getTracks().forEach(t=>t.stop());stream=null;
        camera.srcObject=null;canvas.width=canvas.height=0;
        preview.hidden=true;actions.hidden=busy;
        if(!busy)status.textContent='';
      }
      function hide(){if(document.hidden)stop()}
      function cleanup(){
        stop();document.removeEventListener('visibilitychange',hide);window.removeEventListener('pagehide',stop);
      }
      document.addEventListener('visibilitychange',hide);
      window.addEventListener('pagehide',stop);
      el('#cancel-scan').onclick=()=>{stop();el('#scan-pair').focus()};
      function decode(img,w,h){
        if(!w||!h)return '';
        const scale=Math.min(1,1000/Math.max(w,h));
        canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
        ctx.drawImage(img,0,0,canvas.width,canvas.height);
        const frame=ctx.getImageData(0,0,canvas.width,canvas.height);
        return window.jsQR(frame.data,frame.width,frame.height,{inversionAttempts:'dontInvert'})?.data||'';
      }
      async function accept(value){
        if(busy)return;
        stop();
        // Do not navigate to a scanned address or send a key or image to the server.
        const prefix=location.origin+'/#';
        const link=value.startsWith(prefix)&&linkPattern.exec(value.slice(prefix.length));
        if(!link){warn('请扫描本站「手机访问」生成的配对码。');return}
        busy=true;actions.hidden=true;status.textContent='正在连接…';
        try{
          await claim(link);
          cleanup();resolve();
        }catch(e){
          busy=false;stop();warn(e.message||'配对未完成，请生成新码重试。');
        }
      }
      el('#scan-pair').onclick=async()=>{
        if(busy)return;
        stop();warn();
        const run=cycle;
        actions.hidden=true;preview.hidden=false;status.textContent='请对准电脑上的配对码';
        timeout=setTimeout(()=>{stop();warn('扫码已暂停，请重试或拍照识别。')},90000);
        try{
          if(!navigator.mediaDevices?.getUserMedia)throw Error();
          const result=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1280}}});
          if(run!==cycle){result.getTracks().forEach(t=>t.stop());return}
          stream=result;
          camera.muted=true;camera.srcObject=stream;
          await Promise.all([camera.play(),loadReader()]);
          function tick(){
            if(run!==cycle)return;
            try{
              const found=camera.readyState>=2&&decode(camera,camera.videoWidth,camera.videoHeight);
              if(found){accept(found);return}
              timer=setTimeout(tick,180);
            }catch{stop();warn('无法识别画面，请改用拍照识别。')}
          }
          tick();
        }catch{
          if(run===cycle){stop();warn('未能开启扫码，请允许使用相机，或点「拍照识别配对码」。')}
        }
      };
      photo.onchange=async()=>{
        const file=photo.files[0];photo.value='';
        if(!file||busy)return;
        stop();warn();const run=cycle;
        actions.hidden=true;status.textContent='正在本机识别…';
        try{
          if(file.size>25*1024*1024)throw Error();
          const image=new Image();
          await Promise.all([loadReader(),new Promise((done,fail)=>{
            const reader=new FileReader();
            image.onload=done;image.onerror=fail;
            reader.onload=()=>{image.src=reader.result};reader.onerror=fail;reader.readAsDataURL(file);
          })]);
          if(run!==cycle)return;
          const value=decode(image,image.naturalWidth,image.naturalHeight);
          if(!value)throw Error();
          await accept(value);
        }catch{
          if(run===cycle){stop();warn('没能读出配对码，请让完整的二维码占据画面中央后重拍。')}
        }
      };
      warn(reason);
    });
  }
  async function connect(){
    pairing.hidden=false;pairing.textContent='正在连接你的采访台…';
    if(!window.isSecureContext||!crypto.subtle)throw Error('请用 Safari 通过 HTTPS 打开采访台。');
    db=await database();
    key=await store('get');
    const link=linkPattern.exec(initial);
    let error='';
    if(link){
      try{await claim(link)}
      catch(e){error=e.message}
    }else if(key){
      try{await api({op:'head'})}catch(e){
        if(e.code!=='auth')throw e;
        await store('delete');key=null;error='配对已失效，请生成新码。';
      }
    }
    if(!key||error)await askToPair(error);
    pairing.hidden=true;pairing.replaceChildren();
  }
  window.deskReady=connect().catch(e=>{
    pairing.textContent=e.message;
    const retry=document.createElement('button');retry.textContent='重新连接';retry.onclick=()=>location.reload();pairing.append(retry);
    return new Promise(()=>{});
  });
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
    if((req.op==='add'&&!req.cat)||(req.op==='brief'&&before.card===after.card))return;
    // Never silently replay a category change or a sticky note over newer data.
    if(req.op==='categories'||req.op==='sticky'||(req.op==='add'&&req.cat))
      throw Error('选题已有更新。请先保留填写的内容，刷新后核对分类或便利贴。');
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
  window.addEventListener('pageshow',event=>{
    // A restored Safari tab can still contain text being edited in the library.
    if(event.persisted&&!window.deskFormat?.dirty())location.reload();
  });
})();
