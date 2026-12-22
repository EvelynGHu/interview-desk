// Optional UI smoke test. Run with Node and Playwright Chromium installed.
// Uses only the simulated project and intercepts every browser request.
'use strict';
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),ui=path.join(root,'mobile/ui');
const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'desk-phone-'));
async function run(){
  const project=execFileSync(process.env.PYTHON||'python3',['-B',path.join(root,'examples/demo.py'),scratch],{encoding:'utf8'}).trim();
  const read=name=>fs.readFileSync(path.join(project,name),'utf8');
  const data={project:path.basename(project),log:JSON.parse(read('进度.json')),docs:JSON.parse(read('工作稿.json')),card:read('选题卡.md')};
  const browser=await chromium.launch({headless:true});
  const errors=[];
  try{
    const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'zh-CN',offline:true,serviceWorkers:'block'});
    const mock=`const snapshot={v:1,projects:[${JSON.stringify(data)}]};let version=1;
      window.deskReady=Promise.resolve();window.changes=[];
      window.deskRequest=async req=>{
        const result=window.deskModel(snapshot,req,String(version));
        if(req.op!=='state'){window.changes.push(req);result.rev=String(++version)}
        return result;
      };`;
    await context.route('**/*',r=>{
      const url=new URL(r.request().url()),file=url.pathname.slice(1)||'index.html';
      if(url.origin!=='https://desk.invalid'||!/^[-a-zA-Z0-9.]+\.(css|js|png|html|webmanifest)$/.test(file))return r.abort();
      const mime={js:'application/javascript',css:'text/css',html:'text/html',png:'image/png',webmanifest:'application/manifest+json'};
      return r.fulfill({contentType:mime[file.split('.').pop()],headers:{'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'none'"},
        body:file==='bridge.js'?mock:fs.readFileSync(path.join(ui,file))});
    });
    const p=await context.newPage();
    p.setDefaultTimeout(3500);
    p.on('pageerror',e=>errors.push(e.message));
    p.on('dialog',d=>d.accept());
    await p.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async v=>{window.copied=v}}}));
    const el=s=>p.locator(s),tap=s=>el(s).tap(),action=k=>tap('[data-do="'+k+'"]:visible');
    const view=async name=>{
      assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Overflow '+name);
      if(process.env.DESK_PREVIEWS)await p.screenshot({path:path.join(process.env.DESK_PREVIEWS,name+'.png')});
    };
    const submit=async()=>{
      await tap('#sheet [type=submit]');
      await el('#sheet').waitFor({state:'hidden'});
    };
    await p.goto('https://desk.invalid/');
    await el('.contacted').waitFor();
    await view('roster');
    assert(await el('[data-do="add"]').evaluate(b=>b.offsetHeight<=48));
    const firstRow=el('.contacted .row-wrap').first();
    await firstRow.evaluate(row=>{
      const t=x=>new Touch({identifier:1,target:row,clientX:x,clientY:250});
      row.dispatchEvent(new TouchEvent('touchstart',{bubbles:true,touches:[t(234)]}));
      row.dispatchEvent(new TouchEvent('touchend',{bubbles:true,changedTouches:[t(110)]}));
    });
    assert(await firstRow.locator('.swipe').isVisible());
    assert.equal(await p.evaluate(()=>changes.length),0);
    assert.equal(await el('.contacted .person').count(),4);
    assert.equal(await el('.contacted .person').first().getAttribute('data-person'),'demo03');
    await tap('[data-group="contacted"]');
    assert.equal(await el('#list .person').count(),4);
    await tap('[data-group=""]');
    await tap('#list [data-person="demo02"]');
    await action('copy');
    assert.equal(await p.evaluate(()=>changes.length),0);
    await view('copy');
    await action('copied-skip');
    await action('copy');
    await action('copied-sent');
    assert.deepEqual(await p.evaluate(()=>changes.map(c=>c.event)),['邀约已发']);
    await action('back');
    await el('#list').waitFor();
    assert.equal(await el('.contacted .person').count(),5);
    assert.equal(await el('#list [data-person="demo02"]').count(),1);
    await tap('[data-more="demo02"]');
    await action('starred');
    assert.equal(await el('.contacted .person').first().getAttribute('data-person'),'demo02');
    await tap('[data-group="starred"]');
    assert.equal(await el('#list .person').count(),1);
    await tap('[data-group=""]');
    await tap('[data-more="demo02"]');
    await action('deferred');
    assert.equal(await el('.contacted .person').count(),4);
    await action('more-groups');
    await tap('[data-group="deferred"]');
    await tap('[data-more="demo02"]');
    await action('deferred');
    await tap('[data-group=""]');
    await tap('#list [data-person="demo01"]');
    await tap('[data-tab="outline"]');
    const outline=await el('.draft').textContent();
    await view('outline');
    await action('jot');
    assert(await el('#sheet textarea[name="body"]').evaluate(b=>b===document.activeElement),
      'Quick notes should open ready for typing');
    await el('#sheet [name="body"]').fill('模拟私人追问');
    await submit();
    await action('copy');
    assert.equal(await p.evaluate(()=>window.copied),outline);
    await action('copied-skip');
    await action('field');
    await tap('#field-asked');
    await tap('#field-follow');
    await el('#field-answer').fill('模拟回答');
    await view('interview');
    await tap('#field-add');
    await el('#field-extra').fill('临时补问');
    await tap('#field-save');
    assert.match(await el('.draft').innerText(),/模拟回答[\s\S]*临时补问/);
    assert.deepEqual(await p.evaluate(()=>changes.slice(-2).map(c=>c.tab)),['private','interview']);
    await tap('[data-tab="outline"]');
    assert.equal(await el('.draft').textContent(),outline);
    await action('back');
    await el('#list').waitFor();
    await view('recent');
    await tap('#recent [data-person="demo01"]');
    assert.equal(await el('[data-tab="outline"]').getAttribute('aria-pressed'),'true');
    await action('back');
    await action('library');
    await el('.library').waitFor();
    await action('sticky');
    await el('[name="body"]').fill('模拟便利贴');
    await submit();
    assert.equal(await p.evaluate(()=>changes.at(-1).op),'sticky');
    await action('roster');
    await el('#list').waitFor();
    await p.setViewportSize({width:320,height:568});
    await view('compact');
    await tap('#list [data-person="demo01"]');
    await view('compact-outline');
    await action('field');
    await view('compact-field');

    // Recreate a busy wallpaper without loading any images or personal contacts.
    await p.evaluate(()=>{
      const canvas=document.createElement('canvas');
      canvas.width=430;canvas.height=932;
      const c=canvas.getContext('2d');
      const gradient=c.createLinearGradient(0,0,430,235);
      for(const [at,color] of [[0,'#191628'],[.25,'#ea90ce'],[.42,'#452447'],[.68,'#868ada'],[1,'#141329']])
        gradient.addColorStop(at,color);
      c.fillStyle=gradient;c.fillRect(0,0,430,932);
      localStorage.setItem('interview-desk.look.v1:'+location.pathname,JSON.stringify({
        theme:'plum',font:'default',shade:55,blur:2,image:canvas.toDataURL('image/jpeg')
      }));
    });
    await p.reload();
    await el('html[data-theme=plum][data-wallpaper] #desk-wall img').evaluate(img=>img.decode());
    await p.evaluate(()=>{
      const project=snapshot.projects[0];
      project.log.find(r=>r.item.id==='demo06'&&r.item.name).item.name='社区调解与公益法律服务志愿者（模拟采访超长昵称）';
      project.docs.demo04.roster='starred';
    });
    await action('options');
    assert(await el('#sheet [data-do="appearance"]').isVisible());
    assert(await el('#sheet [data-do="exit"]').isVisible());
    await action('refresh');
    await tap('#list [data-person="demo01"]');
    await action('back');
    await tap('#list [data-person="demo06"]');
    await action('back');
    const recent=el('#recent [data-person="demo06"]');
    await recent.waitFor();
    await el('#notice').waitFor({state:'hidden'});
    for(const [width,height] of [[320,568],[390,844],[430,932]]){
      await p.setViewportSize({width,height});
      await p.evaluate(()=>scrollTo(0,0));
      assert(await recent.evaluate(b=>b.scrollWidth<=b.clientWidth+1&&b.getBoundingClientRect().right<=innerWidth+1),
        'Long recent name overflows at '+width);
      await view('plum-'+width);
    }
    await tap('[data-group="wait"]');
    for(const menu of ['options','more-groups']){
      await action(menu);
      const close=el('#sheet [data-do="dismiss"]');
      assert(await el('#sheet-title').evaluate(t=>t===document.activeElement&&getComputedStyle(t).outlineStyle==='none'),
        'A tapped menu should focus its heading without painting an outline');
      assert(await close.evaluate(b=>b.offsetWidth>=44&&b.offsetHeight>=44&&getComputedStyle(b).outlineStyle==='none'),
        'Close must retain a large hit target without a focus box on open');
      if(menu==='options'){
        await el('#sheet').evaluate(d=>Promise.all(d.getAnimations().map(a=>a.finished)));
        await view('plum-options');
        await p.keyboard.press('Tab');
        assert(await close.evaluate(b=>b.matches(':focus-visible')&&getComputedStyle(b).outlineStyle!=='none'),
          'Tab should visibly focus the close button');
        await p.keyboard.press('Enter');
      }else await close.tap();
      await el('#sheet').waitFor({state:'hidden'});
      assert.equal(await el('[data-group="wait"]').getAttribute('aria-pressed'),'true');
    }
    const only=el('#list .person');
    assert.equal(await only.count(),1);
    // Safari can leave :hover on a touched row. Exercise the pseudo-class in a
    // touch viewport and check that it does not paint a solid rectangle.
    await only.hover();
    assert(await only.evaluate(async b=>{
      await Promise.all(b.getAnimations().filter(a=>a instanceof CSSTransition).map(a=>a.finished));
      const c=document.createElement('canvas').getContext('2d');
      c.fillStyle=getComputedStyle(b).backgroundColor;c.fillRect(0,0,1,1);
      return b.matches(':hover')&&c.getImageData(0,0,1,1).data[3]<255;
    }),'Touch hover left an opaque row over the wallpaper');
    await view('plum-single');
    await action('options');
    await action('appearance');
    await tap('#look-cancel');
    assert.equal(await el('[data-group="wait"]').getAttribute('aria-pressed'),'true');
    await tap('[data-group=""]');
    await action('more-groups');
    await tap('#sheet [data-group="booked"]');
    assert.equal(await el('#list .person').count(),1);
    await tap('[data-group=""]');
    await tap('#list [data-person="demo01"]');
    await tap('[data-tab="outline"]');
    await view('plum-outline');
    await action('field');
    await view('plum-field');
    await tap('#field-exit');
    await action('back');
    await action('library');
    await tap('[data-source="ai"]');
    await view('plum-library');
    assert.deepEqual(errors,[]);
    console.log('PASS offline phone roster, copy confirmation, progress, interview, private notes and library');
  } finally {await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(scratch,{recursive:true,force:true}));
