/* Per-device visual preferences. The original file and the rendered JPEG never
 * enter the interview model, assistant prompts, or a synchronization request. */
(() => {
  'use strict';
  const root=document.documentElement;
  const phone=!!document.getElementById('app');
  const key='interview-desk.look.v1:'+location.pathname;
  const themes={pine:'松绿',ocean:'海蓝',sand:'茶褐',plum:'藤紫'};
  const fonts={default:'默认',serif:'宋体',sans:'黑体'};
  const defaults={theme:'pine',font:'default',image:'',shade:77,blur:0};
  const jpg='data:image/jpeg;base64,';
  const limit=1200000;
  const icon=path=>'<svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+path+'</svg>';
  const palette=icon('<path d="M12 3C6.1 3 2 7.1 2 12.3S6.2 21 11.4 21c1.8 0 2.5-1.4 1.7-2.8-.9-1.7.1-3.2 2-3.2h2.1c3.1 0 4.8-2.2 4.8-5.1C22 5.9 17.4 3 12 3Z"/><g fill="currentColor" stroke="none"><circle cx="6.7" cy="12.3" r="1.28"/><circle cx="9" cy="8" r="1.28"/><circle cx="13.5" cy="6.9" r="1.28"/><circle cx="17.6" cy="9.4" r="1.28"/></g>');
  const imageIcon=icon('<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.3" cy="9" r="1.5"/><path d="m4 17 5-4 3 2 4-5 5 6"/>');
  const check=icon('<path d="m5 12 4 4 10-10"/>');
  const trigger='<button type="button" data-appearance data-do="appearance" aria-label="外观" aria-haspopup="dialog" title="外观与背景">'+palette+'<span>外观</span></button>';
  let saved={...defaults},loading,wall,loadFailed=false;
  function valid(value) {
    return value && Object.hasOwn(themes,value.theme) && Object.hasOwn(fonts,value.font) &&
      Number.isInteger(value.shade)&&value.shade>=55&&value.shade<=94&&
      Number.isInteger(value.blur)&&value.blur>=0&&value.blur<=12&&
      typeof value.image==='string'&&value.image.length<=limit&&
      (!value.image||value.image.startsWith(jpg+'/9j/')&&/^[a-zA-Z0-9+/]+=*$/.test(value.image.slice(jpg.length)));
  }
  async function store(action,value){
    if(phone){
      if(action==='load')return JSON.parse(localStorage.getItem(key)||'null');
      if(action==='reset')localStorage.removeItem(key);
      else localStorage.setItem(key,JSON.stringify(value));
      return;
    }
    const bridge=window.interviewDesktop||window.webkit?.messageHandlers?.desk;
    const payload={op:'appearance',action};
    if(action==='save')payload.value=value;
    const reply=await bridge.postMessage(payload);
    if(!reply?.ok)throw Error('不能保存外观');
    return reply.value;
  }
  function apply(v) {
    root.dataset.theme=v.theme;
    root.dataset.typography=v.font;
    root.toggleAttribute('data-wallpaper',!!v.image);
    if(v.image){
      if(!wall){
        wall=document.createElement('div');
        wall.id='desk-wall';wall.setAttribute('aria-hidden','true');
        wall.append(new Image());wall.firstChild.alt='';
        document.body.prepend(wall);
      }
      if(wall.firstChild.getAttribute('src')!==v.image)wall.firstChild.src=v.image;
      wall.firstChild.style.opacity=String((100-v.shade)/100);
      wall.firstChild.style.filter='blur('+v.blur+'px)';
    }else{wall?.remove();wall=null}
    const bar=document.querySelector('meta[name="theme-color"]');
    if(bar)bar.content=getComputedStyle(root).getPropertyValue('--paper').trim();
  }
  function mount(){
    if(!loading)loading=store('load').then(value=>{
      if(value!=null&&!valid(value))loadFailed=true;
      if(valid(value))saved=value;
    }).catch(()=>{loadFailed=true}).then(()=>apply(saved));
    return trigger;
  }

  // Re-encode the first frame only. Never use the file name, its EXIF metadata
  // or an arbitrary user-provided URL as a CSS value or network request.
  async function picture(file) {
    if(!file.size||file.size>25*1024*1024)throw Error('请选择 25 MB 以内的图片。');
    if(!/^image\/(jpeg|png|webp|heic|heif|avif)$/i.test(file.type))throw Error('请选择照片或 PNG、JPEG、WebP 图片。');
    const img=new Image();
    await new Promise((resolve,reject)=>{
      const failed=()=>reject(Error('无法读取这张照片，请尝试 JPEG 或 PNG 格式。'));
      const reader=new FileReader();
      img.onload=resolve;img.onerror=failed;
      reader.onload=()=>{img.src=reader.result};reader.onerror=reader.onabort=failed;
      reader.readAsDataURL(file);
    });
    const w=img.naturalWidth,h=img.naturalHeight;
    if(!w||!h||w*h>65000000)throw Error('这张照片的尺寸过大，请缩小后重试。');
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
    try{
      for(const [size,quality] of [[2200,.87],[1850,.8],[1500,.75],[1152,.68],[850,.65]]){
        const factor=Math.min(1,size/Math.max(w,h));
        canvas.width=Math.max(1,Math.round(w*factor));canvas.height=Math.max(1,Math.round(h*factor));
        ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.drawImage(img,0,0,canvas.width,canvas.height);
        const data=canvas.toDataURL('image/jpeg',quality);
        if(data.startsWith(jpg+'/9j/')&&data.length<=limit)return data;
      }
      throw Error('无法生成背景图，请换一张照片。');
    }finally{canvas.width=canvas.height=0}
  }

  async function open(){
    await loading;
    if(document.getElementById('appearance'))return;
    const dialog=document.createElement('dialog');
    dialog.id='appearance';dialog.setAttribute('aria-labelledby','look-title');
    const $=sel=>dialog.querySelector(sel);
    let draft={...saved},writing=false,job=0;
    dialog.innerHTML=`
      <div class="look-head"><h2 id="look-title">外观</h2><button type="button" id="look-close" aria-label="关闭外观">${icon('<path d="m6 6 12 12M18 6 6 18"/>')}</button></div>
      <div class="look-body">
        <div class="look-sample" aria-hidden="true">
          <img alt="" hidden>
          <div><strong>采访手记</strong><p>记录现场的声音和细节。</p></div>
        </div>
        <h3 id="look-colors">主题配色</h3>
        <div class="look-colors" role="group" aria-labelledby="look-colors">
          ${Object.entries(themes).map(([id,label])=>`<button type="button" data-theme-choice="${id}"><i>${check}</i>${label}</button>`).join('')}
        </div>
        <div class="look-type">
          <h3 id="look-typeface">文字样式</h3>
          <div role="group" aria-labelledby="look-typeface">${Object.entries(fonts).map(([id,label])=>`<button type="button" data-font-choice="${id}">${label}</button>`).join('')}</div>
        </div>
        <div class="look-line">
          <h3>背景图片</h3>
          <button type="button" id="look-remove" hidden>移除</button>
          <button type="button" id="look-choose">${imageIcon}<span>选择图片</span></button>
          <input id="look-photo" type="file" accept="image/*" hidden>
        </div>
        <div id="look-adjust" hidden>
          <label for="look-shade">淡化</label><input id="look-shade" type="range" min="55" max="94"><output for="look-shade"></output>
          <label for="look-blur">模糊</label><input id="look-blur" type="range" min="0" max="12"><output for="look-blur"></output>
        </div>
        <p class="look-note">${phone?'外观保存在当前浏览器或主屏幕应用中。':'外观只保存在这台电脑上。'}图片不会随采访资料同步。</p>
        <p id="look-status" role="status" aria-live="polite"></p>
      </div>
      <div class="look-buttons">
        <button type="button" id="look-reset">恢复默认</button>
        <button type="button" id="look-cancel">取消</button>
        <button type="button" id="look-save">保存</button>
      </div>`;
    document.body.append(dialog);
    const msg=text=>{$('#look-status').textContent=text};
    function preview(){
      apply(draft);
      for(const el of dialog.querySelectorAll('[data-theme-choice]'))
        el.setAttribute('aria-pressed',String(el.dataset.themeChoice===draft.theme));
      for(const el of dialog.querySelectorAll('[data-font-choice]'))
        el.setAttribute('aria-pressed',String(el.dataset.fontChoice===draft.font));
      $('#look-adjust').hidden=$('#look-remove').hidden=!draft.image;
      $('#look-choose span').textContent=draft.image?'更换图片':'选择图片';
      const image=$('.look-sample img');
      image.hidden=!draft.image;
      if(draft.image){
        if(image.getAttribute('src')!==draft.image)image.src=draft.image;
        image.style.opacity=String((100-draft.shade)/100);
        image.style.filter='blur('+draft.blur+'px)';
      }else image.removeAttribute('src');
      for(const [key,unit] of [['shade','%'],['blur',' px']]){
        $('#look-'+key).value=draft[key];
        $('output[for=look-'+key+']').value=draft[key]+unit;
      }
    }
    function cancel(){
      if(writing)return;
      job++;apply(saved);dialog.close();
    }
    function processing(flag){
      for(const el of dialog.querySelectorAll('button,input'))
        if(!['look-close','look-cancel'].includes(el.id))el.disabled=flag;
    }
    async function save(){
      if(writing||!valid(draft))return;
      writing=true;processing(true);msg('');
      try{
        const reset=Object.keys(defaults).every(k=>draft[k]===defaults[k]);
        await store(reset?'reset':'save',draft);
        saved={...draft};loadFailed=false;dialog.close();
      }catch{
        msg('暂时无法保存，请检查本机存储空间或网站数据权限。');
      }finally{writing=false;processing(false)}
    }
    dialog.oncancel=e=>{e.preventDefault();cancel()};
    dialog.onclose=()=>dialog.remove();
    dialog.onclick=e=>{
      e.stopPropagation();
      const btn=e.target.closest('button');
      if(!btn||btn.disabled||writing)return;
      const {themeChoice,fontChoice}=btn.dataset;
      if(btn.id==='look-close'||btn.id==='look-cancel')return cancel();
      if(btn.id==='look-save')return save();
      if(btn.id==='look-choose')return $('#look-photo').click();
      if(btn.id==='look-reset')draft={...defaults};
      if(btn.id==='look-remove')draft.image='';
      if(themeChoice)draft.theme=themeChoice;
      if(fontChoice)draft.font=fontChoice;
      msg('');preview();
    };
    $('#look-photo').onchange=async e=>{
      const file=e.target.files[0];e.target.value='';
      if(!file)return;
      const run=++job;processing(true);msg('正在本机处理图片…');
      try{
        const photo=await picture(file);
        if(run!==job||!dialog.open)return;
        draft.image=photo;msg('');preview();
      }catch(err){if(job===run)msg(err.message||'未能载入图片，请重试。')}
      finally{if(job===run)processing(false)}
    };
    for(const field of ['shade','blur']){
      $('#look-'+field).oninput=e=>{draft[field]=Number(e.target.value);preview()};
    }
    preview();
    if(loadFailed)msg('未能读取上次的外观，当前显示默认样式。');
    dialog.showModal();
    $('button[aria-pressed=true]').focus({preventScroll:true});
  }
  window.deskLook=Object.freeze({mount,open});
})();
