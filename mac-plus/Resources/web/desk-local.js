'use strict';
// Project-scoped Mac storage, separate from documents, sync and assistant prompts.
// A stale window cannot silently replace another window's amendments.
(()=>{
  const revisions=new Map(),versions=new WeakMap();
  async function read(key,project=data.project){
    const reply=await request({op:'deskLocal',key,project});
    if(reply.project!==project||typeof reply.version!=='string'||!reply.value||Array.isArray(reply.value))
      throw Error('未能读取本机的资料。请刷新后再试。');
    const slot=JSON.stringify([project,key]);
    revisions.set(slot,reply.version);
    versions.set(reply.value,{slot,version:reply.version});
    return reply.value;
  }
  async function save(key,value,project=data.project){
    const slot=JSON.stringify([project,key]),known=versions.get(value);
    if(known&&known.slot!==slot)throw Error('本机资料所属的选题有变化，请重新打开。');
    const version=known?.version??revisions.get(slot);
    if(typeof version!=='string')throw Error('请先读取本机资料。');
    const reply=await request({op:'deskLocal',project,key,value,version});
    if(reply.project!==project||typeof reply.version!=='string')throw Error('未能确认保存。请刷新核对。');
    revisions.set(slot,reply.version);
    versions.set(value,{slot,version:reply.version});
    if(data?.project===project)data[key==='learning'?'hasLearning':'hasEvidence']=!!reply.version;
    return value;
  }
  window.deskLocal=Object.freeze({read,save});
})();
