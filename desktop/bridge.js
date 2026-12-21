// Browser equivalents of the local Mac bridge. Never send links or clipboard contents to Python.
(() => {
  'use strict';
  const key = 'interviewDeskSession';
  const ticket = location.hash.slice(1);
  if (location.hash) history.replaceState(null, '', '/');

  let dirty = false, writes = 0, session;
  window.addEventListener('beforeunload', e => {
    if (dirty || writes) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  async function post(path, token, request) {
    let reply;
    try {
      const res = await fetch(path, {
        method:'POST', mode:'same-origin', referrerPolicy:'same-origin', cache:'no-store', credentials:'omit', redirect:'error',
        headers:{'Content-Type':'application/json', Authorization:'Bearer ' + token},
        body:JSON.stringify(request)
      });
      reply = await res.json();
    } catch {
      throw new Error('无法连接本机采访台。请先保留手上的文字，检查启动窗口是否还在运行。');
    }
    if (!reply.ok) throw new Error(reply.error || '本机操作失败，请核对记录。');
    return reply;
  }

  async function signIn() {
    let code = ticket;
    if (!code) {
      try {
        const saved = sessionStorage.getItem(key);
        if (saved) return saved;
      } catch { /* Storage may be disabled. Keep the session in memory. */ }
      code = window.prompt('请输入启动窗口显示的一次性启动码。若未显示，请重新启动采访台。')?.trim();
    }
    if (!code || !/^[A-Za-z0-9_-]{43}$/.test(code)) throw new Error('请从本机启动器打开采访台。');
    const result = await post('/session', code, {});
    try { sessionStorage.setItem(key, result.session); } catch { /* This tab still works. */ }
    return result.session;
  }

  function openLink(raw) {
    let u;
    try { u = new URL(raw); } catch { /* Rejected below. */ }
    const host = u?.hostname.replace(/\.$/, '') || '';
    if (!u || u.protocol !== 'https:' || u.username || u.password || !host.includes('.') ||
        host.includes(':') || !/[a-z]/i.test(host) || /\.(local|localhost)$/i.test(host) ||
        /[\u0000-\u0020\\]/.test(raw)) {
      throw new Error('请使用完整的 HTTPS 公开网页链接。');
    }
    if (navigator.userActivation && !navigator.userActivation.isActive)
      throw new Error('请亲自点按链接打开网页。');
    window.open(u.href, '_blank', 'noopener,noreferrer');
  }

  async function postMessage(req) {
    if (req.op === 'dirty') {
      dirty = req.value === true;
    } else if (req.op === 'copy') {
      if (typeof req.text !== 'string' || !req.text.trim()) throw new Error('没有可复制的内容。');
      try { await navigator.clipboard.writeText(req.text); }
      catch { throw new Error('浏览器未允许写入剪贴板，请选中文字后手动复制。'); }
    } else if (req.op === 'open') {
      openLink(req.url);
    } else {
      const writing = req.op !== 'state' && req.op !== 'plan' &&
        !(['appearance','stickyLayout'].includes(req.op) && req.action === 'load');
      if (writing) writes++;
      try {
        if (!session) session = signIn().catch(err => { session = null; throw err; });
        const deep = req.deep || ['applyResearch','researchHistory','saveResearchHistory'].includes(req.op);
        return await post(req.op==='connect'?'/connect':deep?'/research':'/api', await session, req);
      } finally {
        if (writing) writes--;
      }
    }
    return {ok:true};
  }

  window.interviewDesktop = Object.freeze({postMessage});
})();
