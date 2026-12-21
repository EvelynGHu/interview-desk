// One scratchpad per story. Keep it outside the person editor and the AI context.
(() => {
  'use strict';
  let note;
  const pending = new Map();
  const changed = n => n.input.value !== n.base;
  const dirty = () => pending.size > 0;

  // Device preferences contain geometry only. Story text stays in the project.
  const key = 'interview-desk.sticky-layout.v1';
  const layout = {floating:false, folded:false, x:0, y:0};
  let touched = false, gesture, writes = Promise.resolve();

  function saveLayout() {
    touched = true;
    if (layout.floating) {
      layout.x = Math.round(parseFloat(note.root.style.left));
      layout.y = Math.round(parseFloat(note.root.style.top));
    }
    const value = {...layout};
    try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
    writes = writes.then(() => request({op:'stickyLayout', action:'save', value})).catch(() => {});
  }

  async function loadLayout() {
    let v;
    try { v = (await request({op:'stickyLayout', action:'load'})).value; }
    catch { try { v = JSON.parse(localStorage.getItem(key)); } catch {} }
    if (!v || touched || gesture || typeof v.floating !== 'boolean' || typeof v.folded !== 'boolean' ||
        !Number.isSafeInteger(v.x) || !Number.isSafeInteger(v.y)) return;
    Object.assign(layout, {floating:v.floating, folded:v.folded, x:v.x, y:v.y});
    place();
  }

  function constrain() {
    if (!note || !layout.floating) return;
    const {root} = note, viewport = window.visualViewport;
    const width = viewport?.width || window.innerWidth, height = viewport?.height || window.innerHeight;
    const left = (viewport?.offsetLeft || 0) + 8, top = (viewport?.offsetTop || 0) + 8;
    const bar = document.getElementById('top')?.getBoundingClientRect().bottom || 0;
    const minY = Math.max(top, Math.min(bar + 8, top + height - 100));
    root.style.maxWidth = Math.max(0, width - 16) + 'px';
    root.style.maxHeight = Math.max(0, top + height - minY - 16) + 'px';
    root.style.left = Math.max(left, Math.min(layout.x, left + width - root.offsetWidth - 16)) + 'px';
    root.style.top = Math.max(minY, Math.min(layout.y, top + height - root.offsetHeight - 16)) + 'px';
  }

  function place() {
    if (!note) return;
    const {root, grip, fold, pin} = note;
    const sidebar = document.querySelector('#library > aside');
    const parent = layout.floating ? document.body : sidebar || document.getElementById('sticky-host');
    if (root.parentNode !== parent) {
      const editing = document.activeElement === note.input;
      parent.insertBefore(root, parent === sidebar ? sidebar.querySelector(':scope > small') : null);
      if (editing && !layout.folded) note.input.focus({preventScroll:true});
    }
    root.classList.toggle('sticky-floating', layout.floating);
    root.classList.toggle('sticky-folded', layout.folded);
    const action = layout.folded ? '展开便利贴' : '收起便利贴';
    grip.title = action + ' · 拖动可悬浮';
    grip.setAttribute('aria-expanded', String(!layout.folded));
    fold.setAttribute('aria-label', fold.title = action);
    pin.setAttribute('aria-label', pin.title = !layout.floating ? '悬浮便利贴' : sidebar ? '放回资料库侧栏' : '放回右栏');
    if (!layout.floating) root.style.cssText = '';
    constrain();
  }

  function enableMoving(n) {
    const heading = n.root.querySelector('.sticky-heading');
    const grip = n.grip = heading.querySelector('.sticky-grip');
    const pin = n.pin = heading.querySelector('.sticky-pin');
    const fold = n.fold = heading.querySelector('.sticky-fold');
    let dragged = false;
    grip.onclick = fold.onclick = e => {
      if (e.currentTarget === grip && dragged && e.detail) return;
      layout.folded = !layout.folded;
      place();
      saveLayout();
    };
    pin.onclick = () => {
      const rect = n.root.getBoundingClientRect();
      if (!layout.floating) {
        layout.x = Math.round(rect.left);
        layout.y = Math.round(rect.top);
      }
      layout.floating = !layout.floating;
      place();
      saveLayout();
    };
    heading.onpointerdown = e => {
      if (gesture || !e.isPrimary || e.button !== 0 || e.target.closest('button:not(.sticky-grip)')) return;
      dragged = false;
      const rect = n.root.getBoundingClientRect(), start = {...layout};
      gesture = {id:e.pointerId, n};
      const move = ev => {
        if (ev.pointerId !== e.pointerId || note !== n) return;
        const dx = ev.clientX - e.clientX, dy = ev.clientY - e.clientY;
        if (!dragged && Math.hypot(dx, dy) < (e.pointerType === 'touch' ? 10 : 5)) return;
        layout.x = Math.round(rect.left + dx);
        layout.y = Math.round(rect.top + dy);
        if (!dragged) {
          dragged = true;
          layout.floating = true;
          place();
          n.root.classList.add('sticky-dragging');
          try { heading.setPointerCapture(e.pointerId); } catch {}
        } else constrain();
      };
      const end = ev => {
        if (ev.pointerId != null && ev.pointerId !== e.pointerId) return;
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', end);
        window.removeEventListener('pointercancel', end);
        window.removeEventListener('blur', end);
        gesture = null;
        if (!dragged) return;
        n.root.classList.remove('sticky-dragging');
        if (ev.type === 'pointercancel' || note !== n) Object.assign(layout, start);
        else saveLayout();
        place();
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', end);
      window.addEventListener('pointercancel', end);
      window.addEventListener('blur', end);
    };
  }

  function status(n) {
    const unsaved = n.saving || n.composing || n.conflict || changed(n);
    if (unsaved) pending.set(n.project, n);
    else pending.delete(n.project);
    n.label.textContent = n.conflict ? '需核对' : n.saving ? '保存中…' :
      n.error && unsaved ? '未保存' : unsaved ? '待保存' : n.base ? '已保存' : '自动保存';
    n.retry.hidden = !(n.error && unsaved && !n.saving && !n.conflict);
    n.retry.title = n.error || '';
    n.review.hidden = !n.conflict;
    n.preview.textContent = n.conflict ? n.conflict.sticky || '（空白）' : '';
    n.root.classList.toggle('attention', !!(n.conflict || (n.error && unsaved)));
    if (note === n) {
      if ((n.conflict || n.error) && layout.folded) {
        layout.folded = false;
        place();
      } else constrain();
    }
    signal();
  }

  function remember(n, result, sentRev) {
    const previous = n.base;
    n.base = result.sticky;
    n.rev = result.rev;
    if (data?.project !== n.project) return;
    // Never advance a person's working revision on a rebase. Another window
    // may have edited the open draft, including while this request was in flight.
    if (data.rev === sentRev) data.rev = result.rev;
    else if (data.rev !== result.rev && data.sticky !== previous) return;
    data.sticky = n.base;
  }

  async function persist(n) {
    const body = n.input.value;
    if ([...body].length > 20000) throw Error('便利贴最多可写两万字。请缩短后再保存。');
    const project = n.project;
    const send = rev => request({op: 'sticky', project, rev, body});
    let rev = data?.project === project && data.sticky === n.base ? data.rev : n.rev;
    let result;
    try {
      result = await send(rev);
    } catch (err) {
      if (!err.message.startsWith('已有更新。')) throw err;
      const latest = await request({op: 'state', project});
      if (latest.project !== project) throw Error('选题已变化，请先复制便利贴内容。');
      if (latest.sticky === body) {
        remember(n, latest);
        return;
      }
      if (latest.sticky !== n.base) {
        n.conflict = latest;
        throw Error('便利贴在别处也有修改，请核对两个版本。');
      }
      rev = latest.rev;
      result = await send(rev);
    }
    if (result.project !== project || result.sticky !== body) throw Error('未确认便利贴保存结果，请重试。');
    remember(n, result, rev);
    window.queuePhoneSync?.();
  }

  async function flush(n = note) {
    if (!n) return;
    clearTimeout(n.timer);
    while (n.saving) await n.saving;
    if (n.composing) throw Error('请先完成便利贴里的输入。');
    if (n.conflict) throw Error('请先核对便利贴的两个版本。');
    if (!changed(n)) return;
    n.error = '';
    n.saving = persist(n);
    status(n);
    try {
      await n.saving;
    } catch (err) {
      n.error = err.message;
      throw err;
    } finally {
      n.saving = null;
      status(n);
    }
    if (changed(n) && !n.composing) await flush(n);
  }

  function build(project, rev, base) {
    const root = document.createElement('section');
    root.className = 'desk-sticky';
    root.innerHTML = `
      <div class="sticky-heading">
        <button type="button" class="sticky-grip" aria-controls="sticky-note"><svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
          <path d="M3 4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v8l-5 5H4a1 1 0 0 1-1-1Z M12 17v-5h5 M6.5 7h7 M6.5 10h3"/>
        </svg>便利贴</button>
        <span role="status"></span><button type="button" class="sticky-retry" hidden>重试</button>
        <button type="button" class="sticky-pin"><svg width="15" height="15" viewBox="0 0 20 20" aria-hidden="true">
          <path d="M8 4H4v12h12v-4M10 10l7-7m-6 0h6v6"/>
          <path d="M3 4h14v12H3z M11 4v12 M5 10h4m-2-2 2 2-2 2"/>
        </svg></button>
        <button type="button" class="sticky-fold"><svg width="15" height="15" viewBox="0 0 20 20" aria-hidden="true">
          <path d="M4 10h12"/><path d="M10 4v12"/>
        </svg></button>
      </div>
      <textarea id="sticky-note" rows="3" aria-label="便利贴" placeholder="记下新想法、待落实的事…" aria-description="当前选题共用，自动保存，不会附给 AI" spellcheck="false"></textarea>
      <div class="sticky-review" hidden>别处保存的新版
        <p tabindex="0"></p>
        <div><button type="button">采用新版</button><button type="button">保留我的</button></div>
      </div>`;
    const input = root.querySelector('textarea');
    const review = root.querySelector('.sticky-review');
    const retry = root.querySelector('.sticky-retry');
    const [useOther, keepMine] = review.querySelectorAll('button');
    const n = {project, rev, base, root, input, retry, review,
      label: root.querySelector('span'), preview: review.querySelector('p')};
    input.value = base;
    enableMoving(n);
    const save = () => flush(n).catch(err => { if (note === n) problem(err); });
    const edited = () => {
      clearTimeout(n.timer);
      n.error = '';
      status(n);
      if (!n.composing && !n.conflict && changed(n)) n.timer = setTimeout(save, 600);
    };
    input.addEventListener('compositionstart', () => { n.composing = true; edited(); });
    input.addEventListener('compositionend', () => { n.composing = false; edited(); });
    input.oninput = edited;
    input.onblur = () => { if (!n.composing && !n.conflict && !n.error) save(); };
    input.onkeydown = e => {
      if (!e.isComposing && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        save();
      }
    };
    // Keep local controls out of the interview action dispatcher.
    root.onclick = e => e.stopPropagation();
    retry.onclick = save;
    useOther.onclick = keepMine.onclick = e => {
      if (!n.conflict || n.saving || n.composing) return;
      const take = e.currentTarget === useOther;
      if (!confirm(take ? '采用新版并放弃这次未保存的内容？' : '用上方编辑框里的文字替换别处保存的版本？')) return;
      remember(n, n.conflict);
      n.conflict = null;
      n.error = '';
      if (take) input.value = n.base;
      status(n);
      input.focus();
      if (!take) save();
    };
    return n;
  }

  function mount() {
    const host = document.getElementById('sticky-host');
    if (!host) return;
    if (note?.project !== data?.project) {
      note?.root.remove();
      note = null;
    }
    if (!data?.project) return;
    const {project, rev, sticky = ''} = data;
    if (note?.project !== project) note = pending.get(project) || build(project, rev, sticky);
    if (!pending.has(project)) {
      note.rev = rev;
      note.base = sticky;
      if (note.input.value !== sticky) note.input.value = sticky;
    }
    place();
    status(note);
  }

  const main = document.querySelector('main');
  if (main) new MutationObserver(place).observe(main, {attributes:true, attributeFilter:['hidden']});
  window.addEventListener('resize', constrain);
  window.visualViewport?.addEventListener('resize', constrain);
  window.visualViewport?.addEventListener('scroll', constrain);
  loadLayout();
  window.addEventListener('beforeunload', e => {
    if (dirty()) { e.preventDefault(); e.returnValue = ''; }
  });
  window.deskSticky = {mount, dirty, flush: () => flush()};
})();
