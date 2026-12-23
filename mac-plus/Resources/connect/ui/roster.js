// Shared view of the event log. Do not change categories, plans, or the underlying records.
(() => {
  'use strict';
  const contactEvents = new Set([
    '已加好友','已联系','邀约已发','跟进已发','访纲已发','收到回复','索要访纲',
    '同意采访','时间已约','另约时间','初访已完成','准备追访'
  ]);
  function lastContact(p) {
    // A withdrawn phase becomes a note. Later notes and draft edits do not bump a row.
    for (let i = p.history.length - 1; i >= 0; --i) {
      if (contactEvents.has(p.history[i].event)) return p.history[i];
    }
  }
  const starred = p => p.drafts.roster === 'starred';
  function section(p) {
    if (p.drafts.roster === 'deferred') return 'deferred';
    if (p.stop || p.group === 'closed') return 'closed';
    if (lastContact(p)) return 'contacted';
    return starred(p) ? 'starred' : p.group;
  }

  function buckets(people) {
    const rows = {contacted:[], starred:[], todo:[], booked:[], wait:[], ref:[], pool:[], closed:[], deferred:[]};
    for (const p of people) rows[section(p)].push(p);
    const recent = new Map(rows.contacted.map(p => [p, Date.parse(lastContact(p).logged) || 0]));
    // Appointment text may be free-form. Sort on confirmed presence, not a guessed date.
    rows.contacted.sort((a,b) => starred(b) - starred(a) || !!b.time - !!a.time || recent.get(b) - recent.get(a));
    return rows;
  }

  // A person occupies one row in the unfiltered list. Explicit filters still find
  // stars and the original progress group across the automatic section boundary.
  function filter(people, key) {
    if (!key) return people.slice();
    if (key === 'contacted') return buckets(people).contacted;
    if (key === 'starred') return people.filter(starred);
    if (key === 'deferred') return people.filter(p => p.drafts.roster === key);
    return people.filter(p => p.drafts.roster !== 'deferred' && p.group === key);
  }
  window.deskRoster = {section, buckets, filter};
})();
