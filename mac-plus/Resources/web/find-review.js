// The local review list belongs to a project, not to the current form or person.
// Only deskLocal saves the public projection. No contact, draft or outreach actions here.
(() => {
 'use strict';
 const books=new Map();
 const sameAccount=(x,people)=>people.some(p=>[p.via,p.thread,p.drafts?.channel,p.note].join('\n').includes(x.uid));
 const existing=(x,people)=>sameAccount(x,people)||people.some(p=>p.name.trim().toLowerCase()===x.name.toLowerCase());
 const available=s=>books.get(s.project)===s;
 const current=s=>available(s)&&data?.project===s.project;
 const local=project=>({op:'deskLocal',key:'findResults',project});
 function load(project){
   if(books.has(project))return books.get(project).ready;
   const s={project,value:{},writes:Promise.resolve(),job:null,check:null,issue:'',session:null};
   books.set(project,s);
   s.ready=request(local(project)).then(reply=>{
     if(!available(s)||!reply.scope||reply.project!==project||typeof reply.version!=='string'||!reply.value)
       throw Error('未能读取这个选题的找人结果。');
     s.scope=reply.scope;s.version=reply.version;s.value=reply.value;
     return s;
   }).catch(err=>{if(available(s))books.delete(project);throw err});
   return s.ready;
 }
 // A new review session should see other windows' choices. Do not
 // replace an active job, or change the scope captured by an older form.
 async function reopen(project){
   if(!books.has(project))return load(project);
   const s=await load(project);
   if(s.job||s.check)return s;
   await s.writes;
   if(!current(s))throw Error('选题有变化，请重新打开。');
   if(s.job||s.check)return s;
   const r=await request(local(project));
   if(!current(s)||r.project!==project||!r.scope||typeof r.version!=='string'||!r.value)
     throw Error('找人结果有变化，请重新打开。');
   if(s.job||s.check)return s;
   if(r.scope!==s.scope||r.version!==s.version){
     const fresh={project,scope:r.scope,version:r.version,value:r.value,writes:Promise.resolve(),job:null,check:null,issue:'',session:null};
     fresh.ready=Promise.resolve(fresh);
     books.set(project,fresh);
     paint(fresh);
     return fresh;
   }
   return s;
 }
 const rows=s=>(s.value.records||[]).filter(x=>!existing(x,data.people));
 function paint(s){
   if(!current(s))return;
   const root=$('#desk-assists');
   if(!root)return;
   let slot=root.querySelector('[data-do=assist-results]');
   const {terms,done}=s.value;
   const search=root.querySelector('[data-do=assist-start]');
   if(search)search.disabled=!!(s.job||s.check);
   if(!terms){slot?.remove();return}
   if(!slot){
     slot=document.createElement('button');
     slot.type='button';slot.dataset.do='assist-results';slot.className='find-inbox';
     root.firstElementChild?.after(slot);
   }
   const count=rows(s).filter(x=>!x.skipped).length;
   const running=!!(s.job||s.check);
   const status=s.check?(s.check.stop?'正在停止':'核对主页 '+s.check.index+'/'+s.check.total):s.job?(s.job.stop?'正在停止':'后台搜索 '+Math.min(done+1,terms.length)+'/'+terms.length):
     done<terms.length?'搜索已暂停':'找人结果';
   slot.classList.toggle('is-running',running);
   slot.classList.toggle('has-pending',!!count);
   slot.innerHTML=ic(running?'search':'doc',15)+'<span>'+status+'</span><strong>'+(count?count+' 人待审':'查看')+'</strong>'+ic('right',13);
 }
 function mount(settings){
   const {project,find,hasFindResults}=settings;
   const s=books.get(project);
   if(s?.job&&!find)s.job.stop=true;
   if(s?.check&&!find)s.check.stop=true;
   if(!hasFindResults&&!s)return;
   load(project).then(paint).catch(()=>{
     const root=$('#desk-assists');
     if(data?.project===project&&root&&!root.querySelector('[data-do=assist-results]'))
       root.insertAdjacentHTML('beforeend',b('assist-results','重新读取找人结果','refresh','find-inbox'));
   });
 }
 function forget(project){
   const s=books.get(project);
   if(s?.job)s.job.stop=true;
   if(s?.check)s.check.stop=true;
   books.delete(project);
 }
 function changed(s){
   paint(s);
   // Only refresh an open results view. A draft, profile, or other project owns its own DOM.
   if(current(s))$('#find-list')?.refreshResults?.(s);
 }
 function write(s,change){
   // Serialize a background result and a deliberate review action, including revision updates.
   const op=s.writes.then(async()=>{
     if(!available(s))throw Error('选题已变化，请重新打开。');
     const value=change(JSON.parse(JSON.stringify(s.value)));
     if(!value)return;
     const r=await request({...local(s.project),scope:s.scope,version:s.version,value});
     if(!available(s)||r.project!==s.project||typeof r.version!=='string')throw Error('找人结果未能保存，请重新打开。');
     s.value=value;s.version=r.version;
   });
   s.writes=op.catch(()=>{});
   return op;
 }
 function mergeNotes(row,x,profile=false){
   const notes=[];
   for(const source of [row,x])source.titles.forEach((title,i)=>{
     const url=source.links[i]||'';
     const prior=notes.find(n=>n.title===title||(url&&url===n.url));
     if(!prior)notes.push({title,url});
     else if(!prior.url)prior.url=url;
   });
   const keep=notes.slice(0,3).sort((a,b)=>Number(!!b.url)-Number(!!a.url));
   row.titles=keep.map(n=>n.title);row.links=keep.map(n=>n.url).filter(Boolean);
   if(x.contact&&(x.contact==='declined'||(row.contact!=='declined'&&
      (profile||!row.contact||x.contact==='restricted'))))row.contact=x.contact;
 }
 function merge(v,items,term,job){
   for(const x of items){
     if(existing(x,job.people)||job.added.has(x.uid))continue;
     let row=v.records.find(a=>a.uid===x.uid);
     if(row&&row.name!==x.name)continue;
     if(!row){
       if(v.records.length>=1000)throw Error('待审结果已达 1000 人，请先清理旧结果。');
       row={uid:x.uid,name:x.name,terms:[],titles:[],links:[],skipped:false};
       v.records.push(row);
     }
     row.terms=[...row.terms.filter(t=>t!==term),term].slice(-8);
     mergeNotes(row,x);
     if(!row.skipped)job.matches.add(x.uid);
   }
   // Surface this search ahead of the existing backlog, keeping arrival order stable.
   v.records.sort((a,b)=>Number(job.matches.has(b.uid))-Number(job.matches.has(a.uid)));
   v.done++;
   return v;
 }
 async function run(s,job){
   const {terms}=s.value;
   try{
     while(available(s)&&!job.stop&&s.value.done<terms.length){
       const query=terms[s.value.done];
       const result=await request({op:'publicSearch',project:s.project,scope:s.scope,query});
       if(!available(s))return;
       await write(s,v=>merge(v,result.items,query,job));
       if(s.value.done<terms.length)changed(s);
     }
     if(s.value.done<terms.length)s.issue='已暂停，已完成的结果都留在这里。';
     else if(!job.matches.size)s.issue='本次没有找到新的待审作者。';
   }catch(e){
     s.issue='第 '+(s.value.done+1)+' 组「'+terms[s.value.done]+'」未完成。'+e.message;
   }finally{
     s.job=null;
     if(available(s)){
       changed(s);
       if(current(s)&&!modal.open)notify(s.value.done<terms.length?'找人已暂停，可在左侧查看原因。':
         s.issue||'搜索完成，点左侧「找人结果」审核。',4400);
     }
   }
 }
 async function start(s,terms,session,still){
   if(!current(s)||s.job||s.check||!still())throw Error('正在搜索或选题已改变，请稍后重试。');
   const job={people:data.people,stop:false,added:new Set(),matches:new Set()};
   s.job=job;
   try{
     if(terms){
       await write(s,v=>({terms,at:Date.now(),done:0,records:(v.records||[]).filter(x=>!sameAccount(x,job.people))}));
       s.session=session;s.checkIssue='';
     }
     s.issue='';
   }catch(e){s.job=null;paint(s);throw e}
   if(!available(s))return;
   changed(s);
   void run(s,job);
 }
 function stop(s){
   const task=s.job||s.check;
   if(task){task.stop=true;changed(s)}
 }
 // Only an explicit click checks this page. Never visit the rest of the queue.
 function checkPage(s,shown){
   if(!current(s)||s.job||s.check)throw Error('请等当前读取结束。');
   const targets=shown.filter(row=>!row.skipped&&!row.contact).slice(0,6);
   if(!targets.length)return;
   const check=s.check={index:1,total:targets.length,stop:false};
   s.checkIssue='';
   changed(s);
   void (async()=>{
     try{
       for(const row of targets){
         if(!available(s)||check.stop)break;
         if(s.value.records.some(x=>x.uid===row.uid&&!x.skipped&&!x.contact)){
           const result=await request({op:'publicProfile',project:s.project,scope:s.scope,uid:row.uid});
           const x=result.items[0];
           if(!available(s))return;
           if(!x||row.uid!==x.uid||row.name!==x.name)throw Error('作者资料有变化，请单独核对主页。');
           if(!x.contact)throw Error('请在 Chrome 扩展管理页重新加载「采访台增强版 · 小红书约访」后再核对。');
           await review(s,row.uid,'profile',x);
         }
         if(check.index<check.total){check.index++;changed(s)}
       }
     }catch(e){
       s.checkIssue='核对第 '+check.index+' 位时暂停。'+e.message;
     }finally{
       s.check=null;
       if(available(s))changed(s);
     }
   })();
 }
 async function review(s,uid,action,profile){
   if(action==='remove')s.job?.added.add(uid);
   await write(s,v=>{
     const row=v.records.find(x=>x.uid===uid);
     if(!row)return;
     if(action==='remove')v.records=v.records.filter(x=>x.uid!==uid);
     if(action==='skip'||action==='restore')row.skipped=action==='skip';
     if(action==='profile'&&profile.uid===uid&&profile.name===row.name)mergeNotes(row,profile,true);
     return v;
   });
   paint(s);
 }
 // Save a pasted profile as well as a profile opened from a search card.
 // Even if the sheet closes during the read, keep the result for this project.
 async function readProfile(s,uid,name){
   if(!current(s)||s.job||s.check)throw Error('请等后台读取结束。');
   const people=data.people;
   s.check={index:1,total:1,single:true};
   changed(s);
   try{
     const result=await request({op:'publicProfile',project:s.project,scope:s.scope,uid});
     const x=result.items[0];
     if(!x||x.uid!==uid||name&&name!==x.name)throw Error('主页与搜索结果不一致，已停止整理。');
     if(existing(x,people))throw Error('已在本选题名单中，请查看原记录。');
     const marker='本人主页',at=Date.now();
     await write(s,v=>{
       if(!v.terms)v={terms:[marker],at,done:1,records:[]};
       let row=v.records.find(y=>y.uid===uid);
       if(row&&row.name!==x.name)throw Error('作者昵称有变化，请重新核对。');
       if(!row){
         if(v.records.length>=1000)throw Error('待审结果已满，请先清理旧结果。');
         row={uid,name:x.name,terms:[marker],titles:[],links:[],skipped:false};
         v.records.unshift(row);
       }
       mergeNotes(row,x,true);
       return v;
     });
     const saved=s.value.records.find(y=>y.uid===uid);
     const notes={titles:[...saved.titles],links:[...saved.links]};
     const extra=x.titles.map((title,i)=>({title,url:x.links[i]})).filter(n=>!notes.titles.includes(n.title));
     const all=notes.titles.map((title,i)=>({title,url:notes.links[i]})).concat(extra)
       .sort((a,b)=>Number(!!b.url)-Number(!!a.url));
     if(current(s)&&!modal.open)notify('已核对主页，结果保存在左侧。');
     return {...x,terms:saved.terms,verified:true,contact:saved.contact,
       titles:all.map(n=>n.title),links:all.map(n=>n.url).filter(Boolean)};
   }catch(e){
     if(current(s)&&!modal.open)notify('核对主页未完成。'+e.message,6000);
     throw e;
   }finally{
     s.check=null;
     if(available(s))changed(s);
   }
 }
 async function clear(s){
   if(s.job||s.check)throw Error('请先停止后台读取。');
   await write(s,()=>({}));
   s.session=null;s.issue='';s.checkIssue='';paint(s);
 }
 window.deskFind=Object.freeze({mount,reopen,start,stop,readProfile,checkPage,forget,rows,review,clear});
})();
