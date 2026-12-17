// Local data store (localStorage). Everything stays on this device unless the
// user confirms a sync to Google Calendar.
(function (global) {
  'use strict';

  const KEY = 'po_v1';
  const DEF = {
    ver: 1,
    events: [],          // {id,title,kind:'meet'|'due',date:'YYYY-MM-DD',time:'HH:MM'|'',note,remind:[min],done,gid,updated}
    names: {},           // staffId -> custom name
    settings: { morning: '07:30', remind: [60, 1440], clientId: '', auto: true },
    gcal: { morningId: '', email: '' },
    lastBackup: '',
  };

  let d;
  try { d = JSON.parse(localStorage.getItem(KEY)); } catch (e) { d = null; }
  d = Object.assign(JSON.parse(JSON.stringify(DEF)), d || {});
  d.settings = Object.assign({}, DEF.settings, d.settings);
  d.gcal = Object.assign({}, DEF.gcal, d.gcal);

  // optional shared database (claude.ai artifact): doc office/state mirrors d
  let db = null, dbTimer = null;
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { /* storage full or blocked */ }
    if (db) {
      clearTimeout(dbTimer);
      dbTimer = setTimeout(() => { db.doc('office/state').set(JSON.parse(JSON.stringify(d))).catch(() => {}); }, 600);
    }
  }
  async function attachDb(theDb) {
    db = theDb;
    try {
      const snap = await db.doc('office/state').get();
      if (snap.exists) {
        const r = snap.data() || {};
        ['events', 'names', 'lastBackup'].forEach(k => { if (r[k] !== undefined) d[k] = r[k]; });
        d.settings = Object.assign({}, DEF.settings, r.settings || {});
        d.gcal = Object.assign({}, DEF.gcal, r.gcal || {});
        try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { /* ignore */ }
      } else { save(); }
    } catch (e) { /* stay local */ }
  }
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  const sortKey = e => e.date + ' ' + (e.time || '99:99');

  const Store = {
    get data() { return d; },
    save, attachDb,
    events() { return d.events.slice().sort((a, b) => sortKey(a).localeCompare(sortKey(b))); },
    find(id) { return d.events.find(e => e.id === id); },
    add(ev) {
      const e = Object.assign({ id: uid(), title: '', kind: 'meet', date: '', time: '', note: '', remind: d.settings.remind.slice(), done: false, gid: '' }, ev);
      e.updated = new Date().toISOString();
      d.events.push(e); save(); return e;
    },
    update(id, patch) {
      const e = Store.find(id); if (!e) return null;
      Object.assign(e, patch, { updated: new Date().toISOString() }); save(); return e;
    },
    remove(id) { d.events = d.events.filter(e => e.id !== id); save(); },
    // merge imported rows by id (or by title+date+time when id missing)
    merge(rows) {
      let added = 0, changed = 0;
      rows.forEach(r => {
        const hit = d.events.find(e => (r.id && e.id === r.id) || (!r.id && e.title === r.title && e.date === r.date && e.time === r.time));
        if (hit) { Object.assign(hit, r, { id: hit.id }); changed++; }
        else { d.events.push(Object.assign({ id: uid(), remind: d.settings.remind.slice(), done: false, gid: '', note: '' }, r)); added++; }
      });
      save(); return { added, changed };
    },
    name(id, fallback) { return d.names[id] || fallback; },
    setName(id, n) { if (n) d.names[id] = n; else delete d.names[id]; save(); },
    reset() {
      localStorage.removeItem(KEY);
      if (db) db.doc('office/state').delete().catch(() => {}).then(() => location.reload()); else location.reload();
    },
  };

  global.Store = Store;
})(window);
