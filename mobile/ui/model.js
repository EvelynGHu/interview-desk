/* Offline port of desk.py + harness.py. Only the caller decrypts, saves and advances rev. */
(() => {
  "use strict";

  const sent = new Map([["邀约已发", "邀约"], ["已请代转", "代转"], ["跟进已发", "跟进"], ["访纲已发", "访纲"]]);
  const actions = new Set(sent.values());
  const stop = new Set(["暂停", "拒访", "已完成"]);
  const phases = new Set(["初访已完成", "准备追访"]);
  const reply = new Set(["收到回复", "索要访纲", "同意采访", "时间已约", "另约时间", "拒访"]);
  const booked = new Set(["同意采访", "时间已约", "另约时间"]);
  const confirm = new Set([...sent.keys(), ...stop, "恢复", "已核未发", "代转结束"]);
  const bridge = new Set([...confirm, ...reply, ...phases, "已加好友", "已联系", "备注"]);
  const events = new Set([...bridge, "候选", "邀约草拟", "访纲草拟", "发送待核"]);
  const fields = new Set("id name event role via thread ref action when next note".split(" "));
  const tabs = new Set(["invite", "outline", "private", "research", "channel", "interview", "roster"]);
  const material = new Set(["interview", "research", "channel", "private"]);
  const edits = new Set(["new", "add", "record", "write", "brief", "undoPhase", "categories", "sticky"]);
  const categoryKey = "__desk_categories__", stickyKey = "__desk_sticky__";
  const stale = "已有更新。请先保留手上的文字，再刷新查看新版。";
  const badData = "请检查进度或工作稿的文件格式";
  const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
  const object = obj => obj !== null && typeof obj === "object" && !Array.isArray(obj);
  const whitespace = /[\p{White_Space}\x1c-\x1f]/u;
  // Scan once even when a pasted transcript contains very long runs of spaces.
  function strip(s) {
    let start = 0, end = s.length;
    while (start < end && whitespace.test(s[start])) start++;
    while (end > start && whitespace.test(s[end - 1])) end--;
    return s.slice(start, end);
  }
  const uuid = () => crypto.randomUUID().replace(/-/g, "");
  const delivered = invite => invite === "已发" || invite === "已请代转";
  const fold = s => Array.from(s, c => c === "ı" ? c : c.toUpperCase().toLowerCase().replace("ß", "ss")).join("");

  function requireThat(ok, error) {
    if (!ok) throw new Error(error);
  }

  function text(req, key, limit = 120, required = false) {
    const s = own(req, key) ? req[key] : "";
    requireThat(typeof s === "string" && (s.length <= limit || Array.from(s).length <= limit),
      key + " 需要 " + limit + " 字以内的文字");
    const val = strip(s);
    if (required) requireThat(val, "请填写必要信息");
    return val;
  }

  function checkFormats(raw, body) {
    const error = "文字格式无效，请重新选择标记范围。";
    requireThat(typeof raw === "string" && raw.length <= 120000, error);
    if (!raw) return;
    let groups;
    try { groups = JSON.parse(raw); } catch { throw new Error(error); }
    // Ignore quoted text (including escaped quotes) when counting keys
    // and rejecting decimal or exponent notation, as in harness.py.
    requireThat(object(groups), error);
    const comments = own(groups, "comments") ? groups.comments : {};
    requireThat(object(comments), error);
    const tokens = raw.replace(/"(?:[^"\\]|\\.)*"/g, "");
    requireThat(!/\d[.eE]/.test(tokens) &&
      (tokens.match(/:/g) || []).length === Object.keys(groups).length + Object.keys(comments).length, error);
    delete groups.comments;
    const limit = body.replace(/\r\n?/g, "\n").length;
    for (const layer of [groups, comments]) {
      for (const [source, ranges] of Object.entries(layer)) {
        requireThat(["mine", "ai", "unknown"].includes(source) && Array.isArray(ranges), error);
        let previous = 0;
        for (const span of ranges) {
          requireThat(Array.isArray(span) && span.length === 3, error);
          const [start, end, value] = span;
          requireThat(Number.isInteger(start) && Number.isInteger(end) &&
            previous <= start && start < end && end <= limit, error);
          if (layer === comments) {
            requireThat(typeof value === "string" && value.length <= 2000 && strip(value) &&
              !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ud800-\udfff]/u.test(value), error);
          } else {
            requireThat(Number.isInteger(value) && value >= 1 && value <= 511 && ((value >> 3) & 7) <= 4, error);
          }
          previous = end;
        }
      }
    }
  }

  function timestamp() {
    const now = new Date();
    const offset = -now.getTimezoneOffset();
    const pad = n => String(n).padStart(2, "0");
    const local = new Date(now.getTime() + offset * 60000).toISOString().slice(0, 19);
    return local + (offset < 0 ? "-" : "+") + pad(Math.floor(Math.abs(offset) / 60)) + ":" + pad(Math.abs(offset) % 60);
  }

  function check(r, action) {
    if (!r) return "先核实身份并登记候选";
    if (r.stop) return r.stop + "，停止所有路径";
    if (r.pending) return r.pending + "发送结果待核，先查已发送记录";
    if (r.phase && action !== "访纲") return "已进入访后阶段，先核对原采访记录和追访安排";
    if ((action === "邀约" || action === "代转") && (delivered(r.invite) || r.reply || r.time || r.outline === "已发"))
      return "已发起联系、收到回应或已有安排，先查原对话";
    if (action === "访纲" && r.outline === "已发") return "已发过访纲，先核实是否明确要求修订或重发";
    if (action === "跟进" && (r.follow || r.invite !== "已发" || r.reply))
      return "未处于首次邀约等待回复阶段，先查原对话";
    return "";
  }

  // Replay the full Mac event vocabulary, including events unavailable in the phone editor.
  function apply(rows, i) {
    requireThat(object(i) && Object.keys(i).every(k => fields.has(k)), "事件格式或字段名有误");
    requireThat(Object.values(i).every(v => typeof v === "string" && strip(v)), "字段应为非空字符串，可省略无值字段");
    const {id, event} = i;
    requireThat(id && events.has(event), "需要稳定的 id 和有效的 event");
    if (!rows.has(id)) {
      requireThat(i.name, "第一次登记需要 name");
      rows.set(id, {
        id, name: i.name, role: "", via: "", thread: "", invite: "", reply: "", outline: "",
        time: "", next: "", note: "", stop: "", pending: "", follow: false, phase: "", history: [], asked: false,
      });
    }
    const r = rows.get(id);
    requireThat(!i.name || i.name === r.name, "此 id 已对应另一姓名，先核实身份。别名可写进 role");
    const action = sent.get(event);
    const settling = r.pending && (event === "已核未发" || action === r.pending);
    if ((r.stop === "拒访" || r.stop === "已完成") && stop.has(event) && event !== r.stop)
      throw new Error("本轮已结束，不能用其他状态覆盖记录");
    if (r.stop && !stop.has(event) && event !== "恢复" && event !== "备注" && !settling)
      throw new Error("当前已停止。仅在记者明确重开后登记恢复");
    if (confirm.has(event) && !stop.has(event)) requireThat(i.ref, "请提供回执、本人确认或核查依据 ref");
    if (event === "时间已约") requireThat(i.when, "缺少双方已确定的时间 when");
    else requireThat(!i.when, "暂定时间请记在 note");

    if (stop.has(event)) {
      r.stop = event;
    } else if (phases.has(event)) {
      r.phase = event;
      r.time = r.reply = r.next = "";
      if (r.outline === "对方索要") r.outline = "";
    } else if (event === "恢复") {
      requireThat(r.stop, "当前没有暂停项");
      r.stop = "";
    } else if (event === "发送待核") {
      requireThat(actions.has(i.action) && !r.pending, "需要有效的 action，已有待核记录时先处理原记录");
      r.pending = i.action;
    } else if (event === "已核未发") {
      requireThat(r.pending, "没有待核记录");
      r.pending = "";
    } else if (event === "代转结束") {
      requireThat(r.invite === "已请代转", "没有待处理的代转");
      r.invite = "";
    } else if (action) {
      requireThat(!r.pending || r.pending === action, "先核对上一条待核消息");
      r.pending = "";
      if (action === "邀约" || action === "代转") r.invite = action === "邀约" ? "已发" : "已请代转";
      else if (action === "跟进") r.follow = true;
      else r.outline = "已发";
    } else if ((event === "已联系" || event === "已加好友") && !delivered(r.invite)) {
      r.invite = event + (r.invite.includes("草稿") ? "，有草稿" : "");
    } else if (event === "邀约草拟" && !delivered(r.invite)) {
      r.invite = r.invite.startsWith("已") ? r.invite.split("，")[0] + "，有草稿" : "草稿";
    } else if (event === "访纲草拟" && r.outline !== "已发") {
      r.outline = "草稿";
    }
    if (reply.has(event)) {
      if (event === "拒访" || booked.has(event) || !booked.has(r.reply)) r.reply = event;
      if (event === "索要访纲" && !r.outline) r.outline = "对方索要";
      if (event === "时间已约") r.time = i.when;
      else if (event === "另约时间" || event === "拒访") r.time = "";
    }
    if (reply.has(event) || action || ["发送待核", "恢复", "代转结束", "已核未发"].includes(event)) r.next = "";
    for (const k of ["role", "via", "thread", "note", "next"]) if (own(i, k)) r[k] = i[k];
    if (r.stop) r.next = "";
    return r;
  }

  function stage(priority, group, label, task, tab = "invite") {
    return {priority, group, label, task, tab};
  }

  function agenda(r) {
    if (r.stop) return stage(99, "closed", r.stop, "本轮不再联系，也不请同行代转。", "private");
    if (r.pending) return stage(0, "todo", "待核实", "查清上一次发送结果，再决定是否继续。", "private");
    if (r.asked) {
      if (r.outline === "已发") return stage(1, "todo", "核对访纲", "对方再次提到访纲，先核实是否收到原版。", "outline");
      return stage(1, "todo", "待给访纲", "对方想先看访纲。核对对外版，发出后再登记。", "outline");
    }
    if (r.time) {
      if (r.phase) return stage(2, "booked", "已约追访", "对照初访记录，列好这次要补问和核实的细节。", "private");
      return stage(2, "booked", "已约时间", "按约定时间准备采访，提前核对引语和数字。", "private");
    }
    if (booked.has(r.reply)) return stage(3, "todo", "待约时间", "确认双方方便的时间和采访方式。", "outline");
    let last = "";
    for (let k = r.history.length - 1; k >= 0; --k) {
      const event = r.history[k].event;
      if (phases.has(event) || ["访纲已发", "收到回复", "索要访纲"].includes(event)) {
        last = event;
        break;
      }
    }
    if (last === "初访已完成") return stage(5, "todo", last, "整理初访记录。需要补问时选「准备追访」，无需补问时可记为「采访已完成」。", "research");
    if (last === "准备追访") return stage(3, "todo", last, "对照初访记录，列出待核实的问题。双方确认时间后再登记。", "private");
    if (r.reply && last !== "访纲已发") return stage(4, "todo", "已回复", "按对方最新回复确定下一步。", "private");
    if (r.outline === "已发") return stage(8, "wait", "已发访纲", "等对方反馈提纲，未确认前保留时间空档。", "outline");
    if (r.invite === "已请代转") return stage(8, "wait", "等代转", "先等代转结果，暂缓其他渠道的邀约。", "private");
    if (r.invite === "已发") return stage(8, "wait", "等回复", r.follow ? "已跟进过，等待对方回复。" : "查看原会话是否有回信，避免重复邀约。", "private");
    const group = categoryRole(r);
    if (r.role.includes("同行") || r.role.includes("代转人") || group === "ref")
      return stage(9, "ref", "同行线索", "先核对是否还需要转介，避免重复联系。", "private");
    if (group === "pool" && !r.invite && !r.drafts.invite) return stage(10, "pool", "可采访", "先核对资料和联系渠道，再决定是否约访。", "research");
    if (r.invite.startsWith("已")) return stage(5, "todo", "已联系", "核对上次沟通，确认是否已发过邀约。");
    if (r.invite === "草稿" || r.drafts.invite) return stage(6, "todo", "待约访", "确认联系渠道和称谓，再用最新邀约联系。");
    return stage(7, "todo", "候选", "核实身份和直联渠道，准备一段有针对性的邀约。");
  }

  function build({log, docs, card}) {
    requireThat(Array.isArray(log) && object(docs) && typeof card === "string", badData);
    const rows = new Map();
    for (const rec of log) {
      requireThat(object(rec) && typeof rec.logged === "string", badData);
      const i = rec.item;
      const r = apply(rows, i);
      const {event, note = "", when = "", via = "", next = ""} = i;
      r.history.push({logged: rec.logged, event, note, when, via, next});
      if (phases.has(event) || event === "索要访纲" || event === "访纲已发") r.asked = event === "索要访纲";
    }
    for (const [id, r] of rows) {
      requireThat(!own(docs, id) || object(docs[id]), badData);
      r.drafts = own(docs, id) ? {...docs[id]} : {};
      Object.assign(r, agenda(r));
      r.checks = Object.fromEntries(Array.from(actions, a => [a, check(r, a)]));
    }
    return rows;
  }

  function commit(p, rows, item) {
    apply(rows, item);
    p.log.push({logged: timestamp(), item});
  }

  function record(p, rows, req) {
    const event = text(req, "event", 120, true);
    const id = text(req, "id", 120, true);
    const r = rows.get(id);
    requireThat(r && bridge.has(event), "请核对受访者和事件");
    const item = {id, event};
    for (const k of ["via", "note", "next", "when"]) {
      const val = text(req, k, k === "note" ? 1200 : 180);
      if (val) item[k] = val;
    }
    if (event === "备注") requireThat(Object.keys(item).length > 2, "请填写这次的进展、联系渠道或下一步");
    if (confirm.has(event)) {
      requireThat(req.confirm === true, "需要本人明确确认这项记录");
      item.ref = "手动确认-" + uuid();
    }
    if (sent.has(event) && sent.get(event) !== r.pending) {
      const issue = check(r, sent.get(event));
      requireThat(!issue, issue);
      if (event === "已请代转") {
        const other = text(req, "intermediary", 120, true);
        requireThat(rows.has(other) && other !== id, "请指定另一位代转人");
        const relay = rows.get(other);
        const problem = check(relay, "代转");
        requireThat(!problem, "请核实代转人。" + problem);
        item.note = "经 " + relay.name + " 代转。" + (item.note || "");
      }
    }
    if (event === "恢复") requireThat(r.stop === "暂停", "拒访及完成记录需先在对话中核实重开依据");
    commit(p, rows, item);
  }

  // Legacy imports used their category as a workflow hint. Preserve that
  // hint independently of the editable label, without adding progress events.
  function categoryRole(r) {
    return r.drafts.categoryRole || (r.drafts.cat === "同行转介" ? "ref" : r.drafts.cat ? "pool" : "todo");
  }

  function categoryList(p) {
    let names;
    try { names = JSON.parse(p.docs[categoryKey]?.names ?? "[]"); }
    catch { throw Error("请核对分类列表。"); }
    requireThat(Array.isArray(names) && names.every(n => typeof n === "string"), "请核对分类列表。");
    return [...new Set(names.concat(Object.values(p.docs).map(doc => doc.cat)).filter(Boolean))];
  }

  function categoryName(raw, allowEmpty=false) {
    requireThat(typeof raw === "string" && !/[\u0000-\u001f\u007f\u0085\u2028\u2029]/.test(raw),
      "分类名称不能包含换行或控制字符。");
    const name = strip(raw);
    requireThat((name || allowEmpty) && Array.from(name).length <= 36, "分类名称请填写 1 至 36 个字。");
    return name;
  }

  function changeCategories(p, rows, req, newRow=null) {
    const action = req.action;
    requireThat(!rows.has(categoryKey) && ["add", "rename", "delete", "assign"].includes(action), "请核对分类操作。");
    const names = categoryList(p);
    const index = name => names.findIndex(c => fold(c) === fold(name));
    const name = action === "delete" ? "" : categoryName(req.name, action === "assign");
    function assign(row, next) {
      const fields = {...row.drafts, categoryRole: categoryRole(row)};
      if (next) fields.cat = next;
      else delete fields.cat;
      Object.defineProperty(p.docs, row.id, {
        value: fields, enumerable: true, writable: true, configurable: true,
      });
    }
    if (action === "assign") {
      const row = newRow || rows.get(text(req, "id", 120, true));
      requireThat(row, "请核对受访者。");
      const existing = index(name);
      if (name && existing < 0) names.push(name);
      assign(row, existing < 0 ? name : names[existing]);
    } else if (action === "add") {
      requireThat(index(name) < 0, "已有同名分类。");
      names.push(name);
    } else {
      const old = req.old, pos = names.indexOf(old);
      requireThat(pos !== -1, "原分类已变化，请先刷新。");
      if (action === "rename") {
        requireThat(index(name) < 0 || index(name) === pos, "已有同名分类。");
        names[pos] = name;
      } else names.splice(pos, 1);
      for (const row of rows.values()) if (row.drafts.cat === old)
        assign(row, name);
    }
    p.docs[categoryKey] = {...p.docs[categoryKey], names: JSON.stringify(names)};
  }

  function edit(p, rows, op, req) {
    if (op === "categories") changeCategories(p, rows, req);
    if (op === "sticky") {
      requireThat(!rows.has(stickyKey) && own(req, "body"), "请核对便利贴内容。");
      text(req, "body", 20000);
      p.docs[stickyKey] = {...p.docs[stickyKey], body:req.body};
    }
    if (op === "undoPhase") {
      const id = text(req, "id", 120, true);
      const r = rows.get(id);
      requireThat(r, "请核对受访者");
      requireThat(!r.stop, "已停止联系，不能撤回进度");
      requireThat(!r.pending, "发送结果待核，先查已发送记录");
      requireThat(r.phase, "没有可撤回的初访或追访记录");
      for (let k = p.log.length - 1; k >= 0; --k) {
        const {item} = p.log[k];
        if (item.id !== id || !phases.has(item.event)) continue;
        item.note = "已撤回误记「" + item.event + "」" + (item.note ? "。" + item.note : "");
        item.event = "备注";
        delete item.next;
        break;
      }
    }
    if (op === "add") {
      const name = text(req, "name", 80, true);
      const key = fold(name);
      for (const r of rows.values())
        requireThat(key !== fold(r.name), "已有人使用该姓名，请先核对。若为同名，请加机构区分。");
      const id = "p" + uuid().slice(0, 10);
      requireThat(!rows.has(id) && !own(p.docs, id), "编号冲突，请重试");
      const item = {id, name, event: "候选"};
      for (const k of ["role", "via", "note"]) {
        const val = text(req, k, 500);
        if (val) item[k] = val;
      }
      const cat = own(req, "cat") && req.cat !== "" ? categoryName(req.cat) : "";
      if (cat) changeCategories(p, rows, {action:"assign", name:cat}, {id,drafts:{}});
      commit(p, rows, item);
      return id;
    }
    if (op === "record") record(p, rows, req);
    if (op === "brief") p.card = text(req, "card", 50000, true).replace(/\r\n?/g, "\n") + "\n";
    if (op === "write") {
      const id = text(req, "id");
      const tab = text(req, "tab");
      const r = rows.get(id);
      requireThat(r && tabs.has(tab), "请核对受访者和稿件类别");
      const event = tab === "invite" ? "邀约草拟" : tab === "outline" ? "访纲草拟" : "";
      requireThat(!event || !r.stop, "已停止联系，只能补充内部材料");
      const draft = text(req, "body", tab === "interview" ? 300000 : 70000);
      if (tab === "roster") requireThat(["starred", "deferred", ""].includes(req.body), "请核对名单标记");
      const only = own(req, "formatOnly") ? req.formatOnly : false;
      requireThat(typeof only === "boolean", "请核对文字格式操作。");
      requireThat(only || draft || req.clear === true, "清空稿件需再次确认");
      if (only) requireThat(own(req, "body") && req.body === r.drafts[tab], "资料正文已有变化，请刷新后重新标记。");
      const fields = {...r.drafts};
      if (!only) fields[tab] = draft ? req.body : "";
      const key = "formats_" + tab;
      if (only || own(req, "formats") || own(req, "expectedFormats")) {
        requireThat(material.has(tab), "只能为内部资料设置文字格式。");
        requireThat(typeof req.expectedFormats === "string" &&
          req.expectedFormats === (own(r.drafts, key) ? r.drafts[key] : ""), "文字格式已有变化，请刷新后重新标记。");
        checkFormats(req.formats, fields[tab]);
        if (req.formats) fields[key] = req.formats;
        else delete fields[key];
      } else if ((material.has(tab) || event) && fields[tab] !== r.drafts[tab]) delete fields[key];
      if (!only && material.has(tab)) {
        const field = "origins_" + tab;
        if (own(req, "origins") && draft) {
          const count = req.body.replace(/\r\n?/g, "\n").split("\n").length;
          requireThat(typeof req.origins === "string" && req.origins.length === count && /^[mau]+$/.test(req.origins),
            "资料来源与正文不匹配，请刷新重试");
          fields[field] = req.origins;
        } else if (fields[tab] !== r.drafts[tab]) delete fields[field];
      }
      // Define a data property even if an imported Mac identifier is "__proto__".
      Object.defineProperty(p.docs, id, {
        value: fields, enumerable: true, writable: true, configurable: true,
      });
      if (draft && event && !r.history.some(h => h.event === event)) commit(p, rows, {id, event});
    }
    return "";
  }

  function compareNames(a, b) {
    const left = Array.from(a), right = Array.from(b);
    for (let i = 0; i < Math.min(left.length, right.length); ++i) {
      if (left[i] !== right[i]) return left[i].codePointAt(0) - right[i].codePointAt(0);
    }
    return left.length - right.length;
  }

  function cardLinks(card) {
    const links = [];
    const url = /\]\((https:\/\/[^\p{White_Space}\x1c-\x1f)]+)\)/uy;
    // A second '[' inside a label belongs to that same label. Don't retry
    // every opening bracket when a long pasted fragment has no closing ']'.
    for (let i = 0; i < card.length; ++i) {
      if (card[i] !== "[") continue;
      const start = ++i;
      while (i < card.length && card[i] !== "]" && card[i] !== "\n") ++i;
      if (i === start || card[i] !== "]") continue;
      url.lastIndex = i;
      const match = url.exec(card);
      if (match) {
        links.push({label: card.slice(start, i), url: match[1]});
        i = url.lastIndex - 1;
      }
    }
    return links;
  }

  window.deskModel = function deskModel(snapshot, req, rev) {
    requireThat(object(req), "请输入一项操作");
    const op = text(req, "op") || "plan";
    const editing = edits.has(op);
    requireThat(editing || op === "state" || op === "plan", "不支持此操作，采访台不代发消息");
    requireThat(object(snapshot) && snapshot.v === 1 && Array.isArray(snapshot.projects), badData);
    if (editing) requireThat(typeof rev === "string" && own(req, "rev") && req.rev === rev, stale);
    const byName = new Map();
    for (const p of snapshot.projects) {
      requireThat(object(p) && typeof p.project === "string" && !byName.has(p.project), badData);
      if (!p.project.startsWith(".")) byName.set(p.project, p);
    }
    const projects = Array.from(byName.keys()).sort(compareNames);
    const name = text(req, "project", 100) || (op === "new" ? "" : projects[0] || "");
    if (!name && !editing)
      return {ok: true, projects, project: "", title: "", links: [], people: [], card: "", rev, added: "", suggestions: [], categories: [], sticky: ""};
    requireThat(name && !/^[.]|[\x00-\x1f:\\/]/.test(name), "请用不带路径符号的选题短名");
    let p = byName.get(name);
    if (op === "new") {
      const card = (text(req, "card", 50000) || "# " + name).replace(/\r\n?/g, "\n") + "\n";
      const key = name.normalize("NFC").toLowerCase();
      requireThat(!projects.some(n => n.normalize("NFC").toLowerCase() === key), "已有同名选题，请换一个短名");
      p = {project: name, card, log: [], docs: {}};
      snapshot.projects.push(p);
      projects.push(name);
    }
    requireThat(p, "没有找到该选题，请刷新列表");
    let rows = build(p);
    let added = "";
    if (editing && op !== "new") {
      requireThat(req.project === name, stale);
      added = edit(p, rows, op, req);
      rows = build(p);
    }
    const {card} = p;
    const heading = /^# +(.+)$/m.exec(card);
    const title = heading ? Array.from(strip(heading[1])).slice(0, 100).join("") : name;
    const people = Array.from(rows.values()).sort((a, b) => a.priority - b.priority);
    if (op === "plan") {
      return {ok: true, project: name, rev, title,
        people: people.map(({id, name, label, task, time, next, group, tab}) =>
          ({id, name, label, task, time, next: group === "closed" ? "" : next, group, tab}))};
    }
    const links = cardLinks(card);
    return {ok: true, projects, project: name, rev, people, card, title, links, added, suggestions: [],
      categories: categoryList(p), sticky: p.docs[stickyKey]?.body || ""};
  };
})();
