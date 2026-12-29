// Only the registered native host can request work. No page message listeners,
// cookie access, or storage of interview text. One operation owns one new tab.
'use strict';
// Share the output allowlist with the isolated, read-only public page reader.
if (typeof importScripts === 'function') importScripts('public.js');
const publicOp = op => op === 'publicSearch' || op === 'publicProfile';
const HOST = 'org.interviewdesk.plus';
const ALARM = 'desk-reconnect';
const UID = /^[a-f0-9]{24}$/;
const failure = code => ({status:'not_sent', code});
const unknown = () => ({status:'pending', code:'unknown'});
const completed = new Map(); // Only status codes, never the request.
const ownedTabs = new Map(); // Retain ownership checks through asynchronous cleanup.
let current = null;
let port = null, retryTimer, delay = 3000, nextAttempt = 0;

function sendToHost(p, message) {
  if (p !== port) return false;
  try { p.postMessage(message); return true; }
  catch { disconnected(p); return false; }
}
function disconnected(p) {
  if (p !== port) return;
  port = null;
  if (current?.port === p) cancel(current, 'disconnected');
  nextAttempt = Date.now() + delay;
  clearTimeout(retryTimer);
  retryTimer = setTimeout(connect, delay);
  delay = Math.min(60000, delay * 2);
}
function connect() {
  if (port || Date.now() < nextAttempt) return;
  try {
    const p = chrome.runtime.connectNative(HOST);
    port = p;
    p.onMessage.addListener(m => {
      if (p !== port) return;
      delay = 3000;
      handle(p, m);
    });
    p.onDisconnect.addListener(() => {
      void chrome.runtime.lastError;
      disconnected(p);
    });
  } catch { disconnected(port); }
}
function init() {
  // A timer alone won't wake a suspended MV3 worker.
  chrome.alarms.create(ALARM, {periodInMinutes: 1});
  connect();
}
chrome.alarms.onAlarm.addListener(alarm => { if (alarm.name === ALARM) connect(); });
chrome.runtime.onStartup.addListener(init);
chrome.runtime.onInstalled.addListener(init);

function cancel(job, code, taken = false) {
  if (taken) job.taken = true;
  if (job.stopped) return;
  job.stopped = code;
  job.interrupt();
}
function takeover(tabId) {
  const job = ownedTabs.get(tabId);
  if (job) cancel(job, 'tab_changed', true);
  else if (current && current.tabId === undefined) current.touched.add(tabId);
}
chrome.tabs.onActivated.addListener(({tabId}) => takeover(tabId));
chrome.tabs.onDetached.addListener(takeover);
chrome.tabs.onMoved.addListener(takeover);
chrome.tabs.onRemoved.addListener(takeover);
chrome.tabs.onReplaced.addListener((added, removed) => takeover(removed));
chrome.tabs.onUpdated.addListener((id, change) => {
  const job = ownedTabs.get(id);
  if (!job) return;
  if (change.pinned || change.discarded) return cancel(job,'tab_changed',true);
  if (!change.url || (job.isPublic && initialBlank(job,change.url))) return;
  const issue = navigationIssue(job,change.url);
  if (issue) cancel(job,issue,true);
  else if (job.isPublic) job.publicCommitted = true;
});

function initialBlank(job,url) {
  // Chrome can briefly expose about:blank before the requested URL commits.
  // A later navigation back to blank must never allow another injection.
  return !job.publicCommitted && (!url || url === 'about:blank');
}
function navigationIssue(job,url) {
  if (job.isPublic) return globalThis.deskPublic.navigationIssue(url,job.url);
  // Chat operations still require exact URLs, even for parameter-only changes.
  if (url === job.url) return '';
  if (/login|passport|signin/i.test(url || '')) return 'login';
  if (/verify|captcha|challenge/i.test(url || '')) return 'verify';
  return 'tab_changed';
}
function ensure(job) {
  if (job.stopped) throw Error(job.stopped);
  if (job.port !== port) throw Error('disconnected');
  if (Date.now() >= job.until) throw Error('expired');
}
function owned(job, tab) {
  return tab && !job.taken && tab.id === job.tabId && tab.windowId === job.windowId &&
    !tab.active && !tab.incognito && !tab.pinned && !tab.discarded && !tab.highlighted &&
    (tab.groupId === undefined || tab.groupId === -1);
}
async function closeOwned(job) {
  if (ownedTabs.get(job.tabId) !== job) return;
  try {
    if (job.taken) return;
    const t = await chrome.tabs.get(job.tabId);
    if (!owned(job, t) || ownedTabs.get(job.tabId) !== job) return;
    if (t.pendingUrl && navigationIssue(job,t.pendingUrl)) return;
    if (navigationIssue(job,t.url) && !(t.pendingUrl && initialBlank(job,t.url))) return;
    await chrome.tabs.remove(job.tabId);
  } catch { /* tab already gone */ }
  finally { if (ownedTabs.get(job.tabId) === job) ownedTabs.delete(job.tabId); }
}
async function snapshot(job, loading = false) {
  ensure(job);
  const t = await chrome.tabs.get(job.tabId);
  ensure(job);
  if (!owned(job, t)) {
    cancel(job, 'tab_changed', true);
    throw Error('tab_changed');
  }
  const pendingIssue = t.pendingUrl && navigationIssue(job,t.pendingUrl);
  if (pendingIssue) throw Error(pendingIssue);
  if (loading && initialBlank(job,t.url)) return false;
  const issue = navigationIssue(job,t.url);
  if (issue) throw Error(issue);
  if (job.isPublic) job.publicCommitted = true;
  // Images or tracking pixels can delay onload even after the chat is visible.
  // Only read-only work may start on the committed document, never on pending navigation.
  if (!t.pendingUrl && (t.status === 'complete' ||
      (job.reading && t.status === 'loading'))) return true;
  if (loading) return false;
  throw Error(job.isPublic ? 'page_changed' : 'tab_changed');
}

async function install(job, previous) {
  const deadline = Math.min(job.until, Date.now() + (job.reading ? 13000 : 10000));
  while (Date.now() < deadline) {
    if (await snapshot(job, true)) {
      ensure(job);
      const [main] = await chrome.scripting.executeScript({
        target:{tabId:job.tabId, frameIds:[0]}, world:'ISOLATED', injectImmediately:!!job.reading,
        files:[job.isPublic ? 'public.js' : 'page.js']
      });
      ensure(job);
      if (!main?.documentId || main.frameId !== 0) throw Error('page');
      if (main.documentId !== previous) return main.documentId;
      // reload() may resolve a tick before the previous document disappears.
    }
    await new Promise(resolve => setTimeout(resolve, 180));
  }
  throw Error('timeout');
}
async function execute(job, request, doc, phase) {
  if (job.isPublic !== (phase === 'public') || job.isPublic !== publicOp(request.op)) throw Error('invalid');
  await snapshot(job);
  ensure(job);
  if (phase === 'send') {
    if (job.attempted || request.op !== 'dispatch' || !job.authorized) throw Error('invalid');
    job.attempted = true;
  }
  const [main] = await chrome.scripting.executeScript({
    target:{tabId:job.tabId, documentIds:[doc]}, world:'ISOLATED', injectImmediately:!!job.reading,
    func:job.isPublic ? (_step, req) => globalThis.deskPublic.read(req)
                      : (step, req) => globalThis.deskXHS(step, req),
    args:[phase,request]
  });
  ensure(job);
  if (main?.documentId !== doc || main.frameId !== 0) throw Error(job.isPublic ? 'page_changed' : 'tab_changed');
  await snapshot(job);
  const value = main.result;
  if (job.isPublic) return globalThis.deskPublic.validate(value,request);
  if (!value || typeof value.status !== 'string' || !/^[a-z_]{1,40}$/.test(value.status)) throw Error('page');
  const code = typeof value.code === 'string' && /^[a-z0-9_-]{0,64}$/i.test(value.code) ? value.code : '';
  return {status:value.status,code};
}

async function run(job, request) {
  ensure(job);
  const windows = (await chrome.windows.getAll({windowTypes:['normal']}))
    .filter(w => w.type === 'normal' && !w.incognito && Number.isInteger(w.id) && w.id >= 0);
  ensure(job);
  const win = windows.find(w => w.focused) || windows[0];
  if (!win) return failure('no_window');
  job.windowId = win.id;
  const created = await chrome.tabs.create({active:false, windowId:win.id, url:job.url});
  job.tabId = created.id;
  if (!Number.isInteger(job.tabId) || job.touched.has(job.tabId) || !owned(job,created)) {
    cancel(job,'tab_changed',true);
    return failure('tab_changed');
  }
  ownedTabs.set(job.tabId,job);
  // A disconnect can arrive while Chrome is still creating the tab.
  if (job.stopped) { await closeOwned(job); return failure(job.stopped); }
  const doc = await install(job);
  if (job.isPublic) return execute(job,request,doc,'public');
  // A watch job never prepares a draft, accepts a go signal or reloads to send.
  if (request.op === 'watch') {
    const result = await execute(job,request,doc,'watch');
    const codes = ['quiet','review','page','verify','login','account','target','blocked',
                   'invalid','expired','tab_changed','unmatched'];
    return result.status === 'not_sent' && codes.includes(result.code) ? result : failure('page');
  }
  const initial = await execute(job,request,doc,'prepare');
  if (request.op === 'check') return initial;
  if (initial.status !== 'ready') return initial.status === 'not_sent' ? initial : failure('page');

  // Arm the gate before posting readiness: even a synchronous reply cannot race it.
  ensure(job);
  const go = new Promise(resolve => { job.accept = resolve; });
  if (!sendToHost(job.port,{id:job.id,ready:true})) throw Error('disconnected');
  const guard = setTimeout(() => cancel(job,'timeout'),5000);
  try { await Promise.race([go,job.abort]); }
  finally { clearTimeout(guard); job.accept = null; }
  ensure(job);
  const ack = await execute(job,request,doc,'send');
  if (ack.status === 'not_sent') return ack;
  if (ack.status !== 'submitted') return unknown();
  await snapshot(job);
  ensure(job);
  await chrome.tabs.reload(job.tabId);
  const fresh = await install(job,doc);
  const result = await execute(job,request,fresh,'verify');
  return result.status === 'sent' ? result : unknown();
}

async function start(p,id,request) {
  const isPublic = publicOp(request.op);
  const job = {port:p,id,isPublic,reading:isPublic||request.op==='watch', url:isPublic ? globalThis.deskPublic.url(request) :
    'https://www.xiaohongshu.com/chat/'+request.uid,
    until:Math.min(request.expires*1000,Date.now()+37500),touched:new Set()};
  current = job;
  job.abort = new Promise(resolve => { job.interrupt = resolve; });
  const timeout = setTimeout(() => cancel(job,'expired'), Math.max(1,job.until-Date.now()));
  let result;
  try {
    result = await Promise.race([run(job,request),job.abort]);
    ensure(job);
  } catch (e) {
    const code = job.stopped || (['expired','timeout','tab_changed','page_changed','login','verify','disconnected'].includes(e?.message)
      ? e.message : 'page');
    result = job.attempted ? unknown() : failure(code);
  } finally {
    clearTimeout(timeout);
    cancel(job,'finished');
  }
  // An in-page challenge or takeover can precede Chrome's tab event. Leave the
  // page intact for the user even if the URL still looks like our search.
  if (isPublic && ['tab_changed','page_changed','login','verify','account','blocked'].includes(result?.code)) {
    job.taken = true;
  }
  // Retain a replay guard only. Public cards must never enter the cache.
  completed.set(id, {until:job.until+5*60000,result:isPublic ? failure('invalid') : result});
  // Discard stale work before handling any immediate response to the result.
  if (current === job) current = null;
  sendToHost(p,{id,result});
  await closeOwned(job);
}

function handle(p, m) {
  const id = m?.id;
  if (typeof id !== 'string' || !id.length || id.length > 160 || /[\x00-\x1f]/.test(id)) return;
  if (Object.hasOwn(m,'go')) {
    if (current?.port === p && current.id === id && current.accept && !current.stopped) {
      if (m.go !== true || Date.now() >= current.until) return cancel(current,'expired');
      current.authorized = true;
      current.accept();
      current.accept = null;
    }
    return;
  }
  const request = m.request;
  if (request?.op === 'ping') return sendToHost(p,{id,result:{connected:true,publicReader:true,version:'1.2.4'}});
  for (const [key,item] of completed) if (item.until <= Date.now()) completed.delete(key);
  if (completed.has(id)) return sendToHost(p,{id,result:publicOp(request?.op) ? failure('invalid') : completed.get(id).result});
  if (current) {
    if (current.id !== id) sendToHost(p,{id,result:failure('busy')});
    return;
  }
  if (publicOp(request?.op)) {
    if (!globalThis.deskPublic?.url(request)) return sendToHost(p,{id,result:failure('invalid')});
    if (request.expires * 1000 <= Date.now()) return sendToHost(p,{id,result:failure('expired')});
    return void start(p,id,request);
  }
  if (!request || !['check','dispatch','watch'].includes(request.op) ||
      typeof request.uid !== 'string' || !UID.test(request.uid) ||
      typeof request.account !== 'string' || !UID.test(request.account) || request.account === request.uid ||
      typeof request.name !== 'string' || !request.name.trim() || request.name.length > 512 ||
      typeof request.body !== 'string' || request.body.length > 70000 ||
      (request.op !== 'check' && !request.body.trim()) ||
      !Number.isFinite(request.expires)) return sendToHost(p,{id,result:failure('invalid')});
  if (request.expires * 1000 <= Date.now()) return sendToHost(p,{id,result:failure('expired')});
  const {op,uid,name,body,expires,account} = request;
  void start(p,id,{op,uid,name,body,expires,account});
}

init();
