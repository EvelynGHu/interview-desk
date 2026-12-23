// Loaded after app.js and deskplus.js. All network access stays in the native bridge.
(() => {
  'use strict';
  let started = false, disabled = false, active = '', queued = false, queueTimer, refreshing = false;
  let needsRead = false, alerted = false, devices = null, lastSync = '', problemText = '';
  let conflict = false, choiceToken = '', note = '', expires = 0, clock, watch;

  const panel = () => $('#phone-panel');
  const unsafe = () => window.deskSticky?.dirty() || !data || busy || inFlight || pendingAI || editingBio || isDirty() || !!$('#format-editor');
  const snapshot = () => ({ data, project: data?.project, who, tab, category, search, bioMode });
  const safeToAdopt = s => !unsafe() && !modal.open && !conflict && !active &&
    !document.activeElement?.matches('textarea,input,select,[contenteditable]') &&
    s.data === data && s.project === data.project && s.who === who && s.tab === tab &&
    s.category === category && s.search === search && s.bioMode === bioMode;

  function remind() {
    if (!alerted && !modal.open) {
      notify('手机有更新。请先保存并结束编辑，稍后刷新本机记录。', 5000);
      alerted = true;
    }
  }

  // Check again *after* state is read. A user can begin typing during either await.
  async function readChanges(s = snapshot()) {
    if (!needsRead || refreshing || active || conflict) return;
    if (!safeToAdopt(s)) { remind(); paint(); return; }
    refreshing = true;
    const scroll = ['#groups', '#work', '#editor', '#context'].map(id => [id, $(id)?.scrollTop]);
    try {
      const accepted = await reload(s.project, true, () => safeToAdopt(s));
      if (accepted === false) { remind(); return; }
      needsRead = alerted = false;
      if (s.who === who && s.tab === tab) {
        for (const [id, top] of scroll) if (top && $(id)) $(id).scrollTop = top;
      }
    } catch {
      remind();
    } finally {
      refreshing = false;
      paint();
      if (queued) schedule();
    }
  }

  function paint() {
    const button = $('#phone-access');
    if (button) {
      const hint = disabled ? '手机同步未启用' : conflict ? '两端都改了相同内容，请选择保留的版本' : problemText ? '同步未完成，点击重试' :
        needsRead ? '手机有更新，等待刷新' : devices ? '已配对 ' + devices + ' 台设备' : '配对 iPhone';
      button.title = '手机访问 · ' + hint;
      button.setAttribute('aria-label', '手机访问，' + hint);
      button.classList.toggle('phone-attention', conflict || !!problemText || needsRead);
    }
    const root = panel();
    if (!root) return;
    const progress = { sync:'正在同步…', pair:'正在生成配对码…', revoke:'正在取消配对…',
      preferMac:'正在保留 Mac 版…', preferPhone:'正在保留手机版…' };
    $('#phone-status').textContent = progress[active] || (disabled ? '手机同步未启用' : devices == null ? '设备状态待确认' :
      '已配对 ' + devices + ' 台设备' + (lastSync ? ' · 上次同步 ' + lastSync : ''));
    $('#phone-message').textContent = note || (needsRead && !conflict ? '手机有更新，关闭窗口后刷新。' : '');
    $('#phone-error').textContent = problemText;
    $('#phone-conflict').hidden = !conflict;
    $('#phone-guide').hidden = conflict || disabled;
    $('#phone-setup').hidden = !disabled;
    $('#phone-panel .phone-footer').hidden = disabled;
    $('#phone-pair').hidden = conflict || disabled;
    $('#phone-pair').textContent = expires ? '换一张配对码' : '生成配对码';
    $('#phone-sync').textContent = disabled ? '重新检查' : problemText ? '重试同步' : '立即同步';
    for (const el of root.querySelectorAll('button')) {
      el.disabled = !!active || refreshing || (el.dataset.phone.startsWith('prefer') && !choiceToken);
    }
  }

  function clearCode() {
    clearInterval(clock);
    clearInterval(watch);
    expires = 0;
    $('#phone-code')?.removeAttribute('src');
    if ($('#phone-qr')) $('#phone-qr').hidden = true;
  }

  function showCode(res) {
    if (!/^data:image\/png;base64,[a-zA-Z0-9+/]+=*$/.test(res.qr) || !Number.isFinite(res.expires))
      throw new Error('配对码无法显示，请重新生成。');
    expires = res.expires;
    $('#phone-code').src = res.qr;
    $('#phone-qr').hidden = false;
    const tick = () => {
      if (!panel() || !modal.open) { clearCode(); return; }
      const left = Math.ceil(expires - Date.now() / 1000);
      if (left <= 0) {
        clearCode();
        note = '配对码已过期，请重新生成。';
        paint();
      } else {
        $('#phone-timer').textContent = '剩余 ' + Math.floor(left / 60) + ' 分 ' + (left % 60) + ' 秒';
      }
    };
    clock = setInterval(tick, 1000);
    watch = setInterval(() => { if (!active && !problemText) schedule(); }, 6000);
    tick();
  }

  function schedule(delay = 500) {
    if (!started || conflict || disabled) return;
    clearTimeout(queueTimer);
    queueTimer = setTimeout(() => run('sync', true), delay);
  }

  async function run(action, auto = false) {
    if (!data || (auto && conflict)) return;
    if (active || refreshing) { if (auto) queued = true; return; }
    if (unsafe() || (modal.open && !panel())) {
      if (!auto) notify('请先完成当前编辑并保存，再试一次。');
      queued = true;
      return;
    }
    const resolving = action === 'preferMac' || action === 'preferPhone';
    if (resolving && (!conflict || !choiceToken)) return;
    if (resolving && !confirm('发生冲突的字段都保留' + (action === 'preferMac' ? ' Mac 版' : '手机版') +
        '吗？其他改动会自动合并，替换前会自动备份。')) return;
    if (action === 'revoke' && !confirm('取消所有设备的配对，并让当前配对码立即失效？以后需要重新扫码。')) return;
    const s = snapshot(), owner = panel();
    active = action;
    if (action === 'sync') queued = false;
    if (!auto) note = '';
    if (action === 'pair' || action === 'revoke') clearCode();
    paint();
    try {
      const reply = await request({op:'phone', action, ...(resolving ? {token:choiceToken} : {})});
      problemText = '';
      disabled = !!reply.disabled;
      if (disabled) {
        clearCode();
        devices = null;
        queued = conflict = false;
        choiceToken = note = '';
        return;
      }
      const count = reply.devices ?? reply.device;
      if (expires && count > devices) { clearCode(); note = '新设备已配对。'; }
      if (Number.isInteger(count)) devices = count;
      if (reply.conflict) {
        clearCode();
        if (!conflict && !modal.open) notify('两端都改了相同内容，请点「手机访问」处理冲突。', 6000);
        conflict = true;
        choiceToken = typeof reply.token === 'string' ? reply.token : '';
        note = '';
      } else if (action === 'revoke') {
        devices = 0;
        note = '已取消所有配对，原配对码已失效。';
      } else {
        conflict = false;
        choiceToken = '';
        lastSync = new Date().toLocaleTimeString('zh-CN', {hour:'2-digit',minute:'2-digit'});
        if (reply.changed || action === 'preferPhone') needsRead = true;
        if (resolving) note = '冲突字段已保留' + (action === 'preferMac' ? ' Mac 版' : '手机版') + '，其他改动已合并。';
        if (action === 'pair' && owner && panel() === owner && modal.open) showCode(reply);
      }
    } catch (err) {
      problemText = (err.message || '手机同步未完成。') + ' 本机仍可使用。';
    } finally {
      active = '';
      paint();
      await readChanges(s);
      if (queued) schedule();
    }
  }

  function openPanel(e) {
    e.stopPropagation();
    if (modal.open) return;
    if (unsafe()) { notify('请先完成当前编辑并保存，再打开手机访问。'); return; }
    note = '';
    popup('手机访问', `<div id="phone-panel">
      <div class="phone-row"><b id="phone-status" role="status"></b>
        <button type="button" class="btn" id="phone-sync" data-phone="sync">立即同步</button></div>
      <div id="phone-setup" hidden>
        <p>手机访问需要你自己的 HTTPS 站点。请按源码中的 mobile/README.md 初始化并启用同步，再点「重新检查」。</p>
        <p class="phone-warning">启用后会同步指定工作目录内的所有选题，包括私人笔记。未启用时不连接服务器。</p>
      </div>
      <div id="phone-guide">
        <p>从主屏幕打开「采访台」，点「扫码配对」对准新码。仅在 Safari 使用可直接用系统相机。配对码 10 分钟内有效，限用一次。</p>
        <p class="phone-warning">扫码后可读写所有选题，包括私人笔记。请勿分享二维码。</p>
        <div id="phone-qr" hidden><img id="phone-code" alt="采访台一次性配对二维码" draggable="false">
          <small id="phone-timer"></small></div>
      </div>
      <div id="phone-conflict" hidden>
        <h3>Mac 和手机都改了相同内容</h3>
        <p>两份内容都已保留，自动同步已暂停。请选择冲突字段保留哪一端的版本。其他改动会自动合并，替换前会自动备份。</p>
        <div class="phone-row">
          <button type="button" class="lite" data-phone="preferMac">保留 Mac 版</button>
          <button type="button" class="lite" data-phone="preferPhone">保留手机版</button>
        </div>
      </div>
      <p id="phone-message" role="status"></p><p id="phone-error" role="alert"></p>
      <div class="phone-row phone-footer">
        <button type="button" class="btn" data-phone="revoke">取消所有配对</button>
        <button type="button" class="main" id="phone-pair" data-phone="pair">生成配对码</button>
      </div></div>`);
    panel().onclick = event => {
      event.stopPropagation();
      const el = event.target.closest('button[data-phone]');
      if (el && !el.disabled) run(el.dataset.phone);
    };
    $('#phone-code').oncontextmenu = event => event.preventDefault();
    paint();
    if (!active && !conflict) schedule(0);
  }

  window.mountPhone = () => {
    const tools = $('#desk-options');
    if (!tools) return;
    if (!$('#phone-access')) {
      const el = document.createElement('button');
      el.id = 'phone-access';
      el.type = 'button';
      el.className = 'btn';
      el.innerHTML = `<svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="5" y="2" width="14" height="20" rx="3"/><path d="M10.5 18.5h3"/></svg>`;
      el.onclick = openPanel;
      tools.prepend(el);
    }
    paint();
    if (started) return;
    started = true;
    if(data.showPairing) {
      openPanel({stopPropagation(){}});
      clearTimeout(queueTimer);
      run('pair');
    } else schedule(0);
    setInterval(() => schedule(), 35000);
    window.addEventListener('focus', () => schedule());
    window.addEventListener('online', () => schedule());
    const resume = () => setTimeout(() => {
      if (queued) schedule();
      if (needsRead) readChanges();
    }, 250);
    document.addEventListener('focusout', resume);
    modal.addEventListener('close', () => {
      clearCode();
      resume();
    });
  };
  window.queuePhoneSync = () => schedule();
})();
