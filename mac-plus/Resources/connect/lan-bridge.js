'use strict';
// This file is served only by the temporary LAN listener. No cloud or remote pairing.
(() => {
  window.deskSyncLabel = '同一 Wi-Fi';
  const pairing = document.getElementById('pairing');
  const key = 'desk-lan-session';
  const fragment = location.hash;
  if (fragment) history.replaceState(null, '', '/');
  let token;
  function clearSession() {
    token = null;
    try { sessionStorage.removeItem(key); } catch {}
  }
  function explain(message) {
    pairing.hidden = false;
    pairing.innerHTML = '<h1>采访台 · 同一 Wi-Fi</h1><p role="status"></p><p>请保持电脑上的采访台运行，手机和电脑连接同一个可信的私人 Wi-Fi。每个二维码只能使用一次。</p>';
    pairing.querySelector('p').textContent = message;
  }
  async function post(path, auth, payload) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 20000);
    try {
      const response = await fetch(path, {
        method: 'POST', mode: 'same-origin', cache: 'no-store', credentials: 'omit',
        redirect: 'error', referrerPolicy: 'same-origin', signal: ctl.signal,
        headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + auth},
        body: JSON.stringify(payload)
      });
      if (response.status === 401) clearSession();
      return await response.json();
    } catch {
      throw Error(path === '/api' && payload.op !== 'state'
        ? '暂时无法确认是否已保存。请先复制修改内容，恢复连接后刷新核实。'
        : '无法连接电脑，请检查 Wi-Fi 和电脑上的局域网访问设置。');
    } finally { clearTimeout(timer); }
  }
  async function connect() {
    const match = /^#pair=([A-Za-z0-9_-]{43})$/.exec(fragment);
    if (match) {
      explain('正在连接电脑上的采访台…');
      const result = await post('/claim', match[1], {});
      if (!result.ok) throw Error(result.error);
      token = result.session;
      try { sessionStorage.setItem(key, token); } catch {}
    } else {
      try { token = sessionStorage.getItem(key); } catch {}
    }
    if (!token) throw Error('请从电脑上的采访台生成二维码，再用手机相机扫描。');
    pairing.hidden = true;
    pairing.replaceChildren();
  }
  window.deskReady = connect().catch(err => {
    explain(err.message);
    return new Promise(() => {});
  });
  window.deskRequest = async (req, base) => {
    if (!token) throw Error('局域网访问已结束，请保留未保存的修改后重新扫码。');
    const result = await post('/api', token, req);
    // Only retry an explicit revision rejection. A timeout may mean the write succeeded.
    if (result.code !== 'stale' || !base || base.project !== req.project || base.rev !== req.rev)
      return result;
    // Category changes and project notes can affect more than one record.
    // Do not replay them against a newer version based on one person's ID.
    if (req.op === 'categories' || req.op === 'sticky' || (req.op === 'add' && req.cat))
      return result;
    const latest = await post('/api', token, {op: 'state', project: req.project});
    if (!latest.ok || latest.project !== req.project) return result;
    const person = (state, id) => state.people.find(p => p.id === id);
    const ids = [req.id, req.intermediary].filter(Boolean);
    const changed = ids.filter(id => !person(base, id) ||
      JSON.stringify(person(base, id)) !== JSON.stringify(person(latest, id)));
    if (changed.length) return {ok: false, code: 'changed', latest, changed};
    return post('/api', token, {...req, rev: latest.rev});
  };
  window.deskDisconnect = async () => {
    try { if (token) await post('/logout', token, {}); }
    finally {
      clearSession();
      document.getElementById('app').remove();
      explain('此标签页已退出。请在电脑上确认局域网访问已关闭。');
    }
  };
  window.addEventListener('pageshow',event=>{
    if(!event.persisted||window.deskFormat?.dirty())return;
    if(window.deskResume)window.deskResume();
    else location.reload();
  });
})();
