// Use an isolated project with the real local controller. Only serve the bundled UI.
'use strict';
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {fileURLToPath,pathToFileURL}=require('node:url');
const {chromium}=require('playwright');

module.exports=async function offline(project,options,test){
  const resources=process.argv[2]?path.resolve(process.argv[2],'Contents/Resources'):path.resolve(__dirname,'../Resources');
  const web=fs.realpathSync(path.join(resources,'web'));
  const script=fs.realpathSync(path.join(resources,'scripts/harness.py'));
  const index=pathToFileURL(path.join(web,'index.html')).href;
  const allowed=new Set([web,path.join(web,'tarot'),path.join(web,'tarot-bird')]);
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'interview-links-'));
  const env={HOME:home,TMPDIR:home,PATH:process.env.PATH,PYTHONUTF8:'1',PYTHONNOUSERSITE:'1'};
  const projects=path.join(home,'projects'),errors=[];
  function call(req){
    const reply=JSON.parse(execFileSync(process.env.PYTHON||'python3',['-B','-S',script,projects],
      {input:JSON.stringify({...req,project}),cwd:home,env,encoding:'utf8',timeout:15000}));
    assert.ok(reply.ok,reply.error);
    return reply;
  }
  let browser;
  try{
    browser=await chromium.launch({headless:true});
    const page=await browser.newPage({...options,offline:true,serviceWorkers:'block'});
    page.setDefaultTimeout(15000);
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/*',route=>{
      const url=route.request().url();
      if(url.startsWith('file:')&&allowed.has(path.dirname(fileURLToPath(url))))return route.continue();
      return route.abort();
    });
    async function bind(bridge){
      await page.exposeFunction('mock',bridge);
      await page.addInitScript(()=>Object.defineProperty(window,'webkit',{value:{messageHandlers:{desk:{postMessage:r=>window.mock(r)}}}}));
    }
    await test({page,call,index,errors,bind});
    assert.deepEqual(errors,[]);
  }finally{
    try{await browser?.close()}
    finally{fs.rmSync(home,{recursive:true,force:true})}
  }
};
