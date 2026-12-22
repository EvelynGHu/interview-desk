// File picker only. The mobile page has no service endpoints, API keys or cookies.
(() => {
  'use strict';
  const $ = id=>document.getElementById(id);
  async function digest(file){
    const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer()));
    return Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
  }
  let parent,preparedId,password,base,snapshot,prepared,revision=0,dirty=false,ready,offered=false;
  window.deskReady=new Promise(resolve=>{ready=resolve});
  window.deskSyncLabel='我的网盘';
  function report(msg){$('summary').textContent=msg}
  function disable(value){$('download').disabled=$('save').disabled=value}
  $('unlock').onsubmit=async e=>{
    e.preventDefault();
    const btn=e.target.querySelector('button');
    btn.disabled=true;
    $('failure').textContent='正在解锁…';
    try{
      const file=$('file').files[0];
      if(!file||file.size>deskEnvelope.maxBytes)throw Error('请选择不超过 16 MB 的加密文件。');
      const phrase=$('password').value;
      const opened=await deskEnvelope.open(await file.text(),phrase);
      if(!Array.isArray(opened.seen)||opened.base)throw Error('请选择电脑生成的 InterviewDesk.idesk 主文件。');
      window.deskModel(opened.snapshot,{op:'state'},'0');
      parent=await digest(file);
      password=phrase;
      base=opened.snapshot;
      snapshot=structuredClone(base);
      e.target.reset();
      $('pairing').hidden=true;
      document.body.classList.add('drive-open');
      $('return').hidden=false;
      if(window.ResizeObserver)new ResizeObserver(()=>{
        document.body.style.setProperty('--return-height',$('return').offsetHeight+'px');
      }).observe($('return'));
      report('已打开网盘副本。修改后请在这里存回。');
      ready();
    }catch(err){$('failure').textContent=err.message}
    finally{btn.disabled=false}
  };
  window.deskRequest=async req=>{
    if(req.op==='state'||req.op==='plan')return window.deskModel(snapshot,req,String(revision));
    if(offered) {
      if(!confirm('上一次的回传文件已经存入网盘了吗？确定后将以该文件为基础继续编辑。')) {
        throw Error('请保留当前输入，确认上一个文件已存回，再试一次。');
      }
      $('done').click();
    }
    const next=structuredClone(snapshot),rev=revision;
    const result=window.deskModel(next,req,String(rev));
    const blob=await deskEnvelope.seal({snapshot:next,base,parent},password);
    if(revision!==rev)throw Error('记录已变化，请核对后再试。');
    const file=new File([blob],'InterviewDesk-'+crypto.randomUUID()+'.idesk',{type:'application/octet-stream'});
    const hash=await digest(file);
    if(revision!==rev)throw Error('记录已变化，请先核对。');
    preparedId=hash;
    prepared=file;
    snapshot=next;
    result.rev=String(++revision);
    dirty=true;offered=false;
    $('done').hidden=true;
    disable(false);
    report('修改暂存在本页。请把回传文件存入电脑主文件所在的网盘文件夹。');
    return result;
  };
  function instructions() {
    offered=true;
    $('done').hidden=false;
    report('确认新文件已在同一网盘文件夹，再点「已存好」。请保留原文件。');
  }
  $('download').onclick=()=>{
    if(!prepared)return;
    const a=document.createElement('a');
    a.href=URL.createObjectURL(prepared);a.download=prepared.name;
    document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),60000);
    instructions();
  };
  $('save').onclick=async()=>{
    const f=prepared;
    if(!f)return;
    try {
      if(!navigator.canShare?.({files:[f]}))return $('download').click();
      await navigator.share({files:[f]});
      if(f===prepared)instructions();
    }catch(e){
      if(e.name!=='AbortError')report('请改用「下载文件」，再将下载的文件移到网盘同一文件夹。');
    }
  };
  $('done').onclick=()=>{
    if(!offered)return;
    dirty=false;offered=false;
    // Each additional phone edit is based on the copy the user just returned.
    parent=preparedId;
    base=structuredClone(snapshot);
    prepared=null;
    disable(true);$('done').hidden=true;
    report('等待电脑合并。下次请重新选择电脑同步后的主文件。');
  };
  window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
  window.deskDisconnect=async()=>{
    if(dirty&&!confirm('本页还有未确认存回的修改，确定放弃吗？'))return;
    dirty=false;
    location.reload();
  };
})();
