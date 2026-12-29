// Local suggestions only. The caller previews and validates the exact searches.
(() => {
  'use strict';
  const key = s => s.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ');
  const trim = s => s.replace(/^[，,、：:\s]+|[，,、：:\s]+$/g, '');
  const examples = /包括但不限于|不限于|比如说?|例如|诸如|包括|可以是|不管是|无论是|不论是|像是|尤其是|任何/;
  const intent = /^(?:(?:请|麻烦)?(?:帮我|帮忙)|我?想要?|我?希望|请)(?:找一找|寻找|找找|找|采访|约访|搜索|搜)(?:一下|一些|几个|几位|些|一位)?\s*/;
  const ending = /(?:[，,、]\s*)?(?:的)?(?:都可以|都行|都可|均可|不限|都好|都算)(?:的|了|吧|呀|啊)?$/;
  const role = /的\s*([A-Za-z0-9 \u4e00-\u9fff]{0,10}(?:用户|玩家|学生|朋友|家长|年轻人|上班族|博主|粉丝|居民|员|师|者)|人)$/;
  const list = /[、，,／/]|或者|或是|还是|以及|也可以是|还有|\s+[和或与及]\s+/;
  const topic = s => trim(s).replace(/^(?:正在使用|使用过|用过|玩过|体验过|写过|在用)\s*/,'').replace(/^ai\b/i,'AI');

  // A description of a paying audience is rarely how someone titles a
  // post. Keep the named product, then try a few ways to describe paying.
  const payment = /^(.*?)\s*(?:的\s*)?(付费过?|付过费|花[过了]?钱|充值过?|充过值|充过钱|充了钱|充钱|氪过金|氪金|(?:买过|买了|购买过?|开通过?|开了|开过|办过|续过)?(?:会员|VIP))\s*(?:的\s*)?(用户|玩家|消费者|使用者|朋友|人群|人)?$/i;
  function paidSearches(text) {
    const matches = text.split(list).map(s => payment.exec(s.trim().replace(/\s+/g, ' ')));
    // Extra actions can share this product, but two named products should
    // go through the ordinary list logic instead.
    if (matches.some((m, i) => !m || (i && m[1]))) return;
    let name = matches[0][1].trim().replace(/^(?:寻找|找)(?:一下|一些|几个|几位|一位|些|个)?\s*/, '');
    if (!matches.some(m => m[3] || /过|了|开通|购买/.test(m[2])) && !/^(?:买过|购买过|开通过)/.test(name)) return;
    if (/^.{2,}[和或].{2,}$/u.test(name) || /^(?:从未|从没|从不|没有|没|未|不|不想|不愿意?|打算|考虑|是否)\s*[给为在]/.test(name) ||
        /(?:没|没有|不|未|非|不曾|无需|不想|不愿意?|想要?|打算|考虑|是否|拒绝|免费)$/.test(name)) return;
    if (/过|了|付费的|充值的|花钱的|充钱的|氪金的/.test(text)) {
      name = name.replace(/^在\s*(.+?)(?:上|里)?$/, '$1')
        .replace(/^(?:曾经|曾)?(?:给|为|买过|购买过|开通过)\s*/, '');
    }
    name = topic(name).replace(/^(.{2,}?)(?:这款|这类|相关|类)?产品$/u, '$1').trim();
    if (!name || /^(?:给|为|在|产品|软件|平台|这款|这个|任何|曾经)$/.test(name)) return;
    const actions = matches.map(([, , verb]) => {
      if (/会员|VIP/i.test(verb)) return '会员';
      if (/充/.test(verb)) return '充值';
      if (/花/.test(verb)) return '花钱';
      if (/氪/.test(verb)) return '氪金';
      return '付费';
    });
    const related = {会员:['续费','付费'], 充值:['充钱','付费'], 花钱:['付费','充值'],
      氪金:['充值','付费'], 付费:['充值','会员']};
    const keywords = unique([...actions, ...related[actions[0]]]);
    // Keep every stated action. Add alternatives only up to three searches.
    return keywords.slice(0, Math.max(3, new Set(actions).size)).map(s => name + ' ' + s);
  }

  function expand(sentence) {
    let body = sentence.trim().replace(intent, '').replace(ending, '');
    const paid = paidSearches(body);
    if (paid) return paid;
    let subject = '';
    const preference = /[，,]\s*(?:最好是?|优先考虑|优先找|优先是|尤其希望是)\s*([^，,、]{2,15})$/.exec(body);
    if (preference) body = body.slice(0, preference.index);
    // A colon, an example marker or a lead-in followed by a list gives
    // us a common topic. A plain comma-separated list stays independent.
    const mark = /[：:]/.exec(body) || examples.exec(body);
    if (mark) {
      subject = trim(body.slice(0, mark.index));
      body = body.slice(mark.index + mark[0].length);
    } else {
      const lead = /^([^，,、]+)[，,](.+)$/.exec(body);
      if (lead && (/[、／/]|或者|以及/.test(lead[2]) || role.test(lead[1]))) {
        subject = lead[1];
        body = lead[2];
      }
    }
    body = trim(body);
    if (body.search(examples) === 0) body = body.replace(examples, '');
    const suffix = role.exec(body);
    if (suffix) body = body.slice(0, suffix.index);
    const parts = body.split(list).map(trim).filter(Boolean);
    // Avoid splitting 和 inside names or ordinary phrases without list cues.
    const pair = /^(.{2,}?)(和|或)(.{2,})$/u.exec(parts.at(-1) || '');
    if (pair && (pair[2] === '或' || parts.length > 1 || subject || suffix)) {
      parts.splice(-1, 1, pair[1], pair[3]);
    }
    if (parts.length < 2) return [sentence.trim()];
    const prefix = topic(subject.replace(/的(?:玩家|用户|使用者|体验者|人)$/, ''));
    const tail = suffix && suffix[1] !== '人' ? suffix[1].trim() : '';
    const extra = preference ? trim(preference[1]).replace(/的$/, '') : '';
    return parts.map(item => {
      const term = topic(item);
      const add = s => s && !key(term).includes(key(s)) ? s : '';
      return [add(prefix), term, add(tail), add(extra)].filter(Boolean).join(' ');
    });
  }

  function unique(terms) {
    const groups = new Map();
    for (const term of terms) {
      const value = term.trim();
      if (value && !groups.has(key(value))) groups.set(key(value), value);
    }
    return [...groups.values()];
  }

  function split(text) {
    const raw = String(text ?? '').trim();
    if (!raw) return [];
    const lines = raw.split(/[\r\n]+/).map(s => s.trim()).filter(Boolean);
    let terms = lines;
    // One line per search is an explicit override. Preserve URLs, contact
    // details and quoted titles containing punctuation as single strings.
    if (lines.length === 1 && !/https?:|www\.|[@＠?&=\x00-\x1f]|\d{7,}/i.test(raw)) {
      const titles = [];
      const masked = raw.replace(/《[^》]+》|「[^」]+」|“[^”]+”|"[^"]+"/g, s => '\0' + (titles.push(s)-1) + '\0');
      // A sentence that starts with “例如” continues the previous topic.
      terms = masked.replace(/[。！!？]\s*(?=比如|例如|包括|诸如)/g, '，')
        .split(/[。；;！!？]+/).filter(s => s.trim()).flatMap(expand)
        .map(s => s.replace(/\0(\d+)\0/g, (_, i) => titles[i]));
    }
    return unique(terms);
  }
  globalThis.deskSearchTerms = Object.freeze({split,unique});
})();
