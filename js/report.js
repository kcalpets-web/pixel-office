// บังเอิญ · ฝ่ายรายงาน — daily check-in (PT / class / BF-BS / sales), Fluke form,
// client package hours, and the confirmed follow-up on Google Calendar.
// Client names, packages and prices live only in the database (never in this file).
(function (global) {
  'use strict';

  const T = Thai;
  let api = null;              // {say, job, show, refresh, esc, YES, nm}
  const $ = s => document.querySelector(s);

  // ---------- reference data (db: office/clients) ----------
  const DEF_REF = {
    list: [],                  // [{name, pkgs:[{name,left,expires}], usual:{dow:'HH:MM'}}]
    classes: { BP: 'BodyPump', LMP: 'LesMills Pilates', RPM: 'RPM', EM: 'Easy Move' },
    classMin: { LMP: 45 },
    usualClass: {},            // {dow:{BP:'20:15'}}
    tiers: ['Value', 'Freedom', 'Freedom Plus'],
    prices: {},                // {hrs:[v,f,fp]}
    quick: ['06:00', '07:00', '07:30', '08:00', '09:00', '10:00', '10:30', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00', '20:00', '21:00'],
  };
  let REF = JSON.parse(JSON.stringify(DEF_REF));
  let db = null;

  const fresh = () => ({ today: { pt: [], cls: [], bf: [0, 0, 0], bs: [0, 0], sold: [], other: [] }, tmr: { pt: [], cls: [], other: [] }, pre: false });
  let date = T.iso(new Date());
  let S = fresh();
  let tab = 'today';

  const lsGet = (k, def) => { try { const r = localStorage.getItem(k); return r ? JSON.parse(r) : def; } catch (e) { return def; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } };

  async function loadRef() {
    if (db) {
      try {
        const d = await DBX.migrate(db, 'office/members', 'office/clients');
        if (d) REF = Object.assign(JSON.parse(JSON.stringify(DEF_REF)), d);
        return;
      } catch (e) { /* fall back to local */ }
    }
    REF = Object.assign(JSON.parse(JSON.stringify(DEF_REF)), lsGet('po_clients', {}));
  }
  // show write failures instead of hiding them
  const dbFail = (what) => e => { if (api) api.say('reporter', '⚠️ บันทึก' + what + 'ไม่สำเร็จครับ<br><small>' + esc((e && (e.code || e.message)) || 'ไม่ทราบสาเหตุ') + '</small>'); throw e; };
  const saveRef = () => db ? DBX.write(db, 'office/members', REF).catch(dbFail('ข้อมูลเมมเบอร์')).catch(() => {}) : lsSet('po_clients', REF);

  const dkey = () => 'po_report_' + date;
  const load = () => {
    const local = lsGet(dkey(), null);
    if (local) { S = Object.assign(fresh(), local); return; }
    S = fresh();
    const sent = Progress.report(date);           // already sent from another device
    if (sent) { S.today = Object.assign(S.today, JSON.parse(JSON.stringify(sent))); delete S.today.tmr; if (sent.tmr) S.tmr = Object.assign(S.tmr, sent.tmr); S.pre = true; }
  };
  const save = () => lsSet(dkey(), S);

  // ---------- helpers ----------
  const esc = s => api.esc(s);
  const hm = t => { if (!t) return '?'; const [h, m] = t.split(':'); return Number(h) + ':' + m; };
  const fmt = n => Number(n || 0).toLocaleString('en-US');
  const dow = (add = 0) => T.addDays(T.fromIso(date), add).getDay();
  const ddmmyy = (add = 0) => { const d = T.addDays(T.fromIso(date), add); return T.pad(d.getDate()) + '/' + T.pad(d.getMonth() + 1) + '/' + String(d.getFullYear()).slice(2); };
  const ddmmyyyy = () => { const [y, m, d] = date.split('-'); return d + '/' + m + '/' + y; };
  const byTime = (a, b) => (a.time || '99:99').localeCompare(b.time || '99:99');
  const client = n => REF.list.find(c => c.name === n);
  const names = () => REF.list.map(c => c.name);
  const clsName = t => REF.classes[t] || t;

  // active packages, earliest expiry first
  function activePkgs(c) {
    return (c && c.pkgs || []).filter(p => p.left == null || p.left > 0)
      .sort((a, b) => (a.expires || '9999').localeCompare(b.expires || '9999'));
  }
  function hoursText(c) {
    const act = (c && c.pkgs || []).filter(p => p.left != null);
    if (!act.length) return '';
    const left = act.reduce((s, p) => s + Math.max(0, p.left), 0);
    const exp = activePkgs(c).map(p => p.expires).filter(Boolean)[0] || '';
    return 'เหลือ ' + left + ' ชม.' + (exp ? ' · หมดอายุแพ็กเกจ ' + exp : '');
  }

  // ---------- text outputs (same format as the old check-in page) ----------
  function buildText() {
    const A = S.today, M = S.tmr, L = [ddmmyy()];
    const grp = (arr, k) => arr.filter(p => p.kind === k).sort(byTime);
    ['PT', '5ST', 'RA'].forEach(k => { const a = grp(A.pt, k); if (a.length) L.push('', k, ...a.map(p => p.name + ' ' + hm(p.time) + (p.pkg ? ' [' + p.pkg + ']' : ''))); });
    if (A.bf.some(x => x)) L.push('', 'BF ' + A.bf.join('/'));
    if (A.bs.some(x => x)) L.push('', 'BS ' + A.bs.join('/'));
    if (A.cls.length) L.push('', 'Class', ...A.cls.slice().sort(byTime).map(c => c.type + ' ' + hm(c.time)));
    if (A.sold.length) L.push('', 'Sold', ...A.sold.map(s => s.name + ' ' + s.tier + ' ' + s.hrs + ' sessions (' + (s.disc && s.list != null ? fmt(s.list) + '-' + fmt(s.disc) : fmt(s.final)) + ')'));
    if (A.other.length) L.push('', ...A.other.slice().sort(byTime).map(o => o.label + ' ' + hm(o.time)));
    L.push('', 'Bk tmr');
    ['PT', '5ST', 'RA'].forEach(k => { const a = grp(M.pt, k); if (a.length) L.push(k, ...a.map(p => p.name + ' ' + hm(p.time) + (p.pkg ? ' [' + p.pkg + ']' : ''))); });
    if (M.cls.length) L.push('Class', ...M.cls.slice().sort(byTime).map(c => c.type + ' ' + hm(c.time)));
    if (M.other.length) L.push(...M.other.slice().sort(byTime).map(o => o.label + ' ' + hm(o.time)));
    if (!M.pt.length && !M.cls.length && !M.other.length) L.push('(ไม่มี)');
    return L.join('\n');
  }
  function nums() {
    const A = S.today, M = S.tmr;
    return { con: A.pt.filter(p => p.kind !== 'RA').length, ra: A.pt.filter(p => p.kind === 'RA').length,
      bk: M.pt.filter(p => p.kind !== 'RA').length, sold: A.sold.reduce((a, x) => a + (x.final || 0), 0) };
  }
  function mtd() {
    const n = nums(), A = S.today;
    return Progress.totals(date.slice(0, 7), { date, today: A });
  }
  function buildFluke() {
    const n = nums(), A = S.today, m = mtd(), b = Progress.bg(date.slice(0, 7));
    return [ddmmyyyy(), '', 'Fluke', '',
      'Con BG : ' + b.bgCon, 'Con today : ' + n.con, 'BF : ' + A.bf.join('/'), 'BS : ' + A.bs.join('/'), 'RA : ' + (n.ra || ''), '',
      'MTD Con : ' + m.con, 'BF : ' + m.bf.join('/'), 'BS : ' + m.bs.join('/'), 'RA : ' + m.ra, '',
      '————————————————', '',
      'Sold BG : ' + b.bgSold, 'Sold today : ' + (n.sold ? fmt(n.sold) : ''), 'MTD : ' + fmt(m.sold), '',
      'Booking tomorrow : ' + n.bk].join('\n');
  }

  // ---------- calendar prefill ----------
  function parseCal(ev) {
    const t = ev.title.trim();
    let m;
    if ((m = t.match(/^(PT|5ST|RA)\s*:\s*(.+)$/i))) return { kind: 'pt', row: { name: m[2].trim(), kind: m[1].toUpperCase(), time: ev.time, pkg: '' } };
    if ((m = t.match(/^คลาส\s*:\s*([A-Za-z]+)/))) return { kind: 'cls', row: { type: m[1].toUpperCase(), time: ev.time } };
    if (/^FW\b/i.test(t)) return { kind: 'other', row: { label: 'FW', time: ev.time } };
    return null;
  }
  async function prefill(force) {
    if (!global.GCal || !GCal.connected() || (!force && S.pre)) return 0;
    const evs = await GCal.list(date, T.iso(T.addDays(T.fromIso(date), 2)));
    let n = 0;
    evs.forEach(ev => {
      const p = parseCal(ev); if (!p || !ev.time) return;
      const scope = ev.date === date ? 'today' : 'tmr';
      const list = S[scope][p.kind];
      const same = p.kind === 'pt' ? list.find(x => x.name === p.row.name) : p.kind === 'cls' ? list.find(x => x.type === p.row.type) : list.find(x => x.label === p.row.label);
      if (same) return;
      if (p.kind === 'pt') { const c = client(p.row.name); if (!c) { REF.list.push({ name: p.row.name, pkgs: [] }); saveRef(); } }
      list.push(p.row); n++;
    });
    S.pre = true; save();
    return n;
  }

  // ---------- sheet (bottom dialog) ----------
  function sheet(html) {
    let el = $('#rsheet');
    if (!el) { el = document.createElement('div'); el.id = 'rsheet'; el.className = 'scrim'; document.body.appendChild(el);
      el.addEventListener('click', e => { if (e.target === el) closeSheet(); }); }
    el.innerHTML = '<div class="sheet">' + html + '</div>'; el.classList.add('open');
    return el.firstChild;
  }
  const closeSheet = () => { const el = $('#rsheet'); if (el) { el.classList.remove('open'); el.innerHTML = ''; } };
  const quickRow = sel => '<div class="quick">' + REF.quick.map(t => '<button type="button" data-t="' + t + '" class="' + (t === sel ? 'on' : '') + '">' + hm(t) + '</button>').join('') + '</div>';
  function wireQuick(box) {
    const q = box.querySelector('.quick'); if (!q) return;
    q.addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (!b) return; box.querySelector('#f-time').value = b.dataset.t; q.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); });
  }
  const done = () => { save(); closeSheet(); api.refresh(); };

  // ---------- member card: page 1 profile · page 2 package / book / train ----------
  const photoUrl = c => c.photo ? '/_blob/' + c.photo : (c.photoData || '');
  function avatar(c, name, big) {
    const u = photoUrl(c);
    return '<span class="mav' + (big ? ' big' : '') + '">' + (u ? '<img src="' + esc(u) + '" alt="">' : esc(name.slice(0, 1))) + '</span>';
  }
  let pkgEdit = { who: '', j: -1, del: -1 };   // which package box is being edited / confirming delete
  function pkgBoxes(c) {
    const now = T.iso(new Date()), soon = T.iso(T.addDays(new Date(), 7)), mine = pkgEdit.who === c.name;
    const pk = (c.pkgs || []).map((p, j) => {
      if (mine && pkgEdit.j === j) return '<div class="mpk edit"><input class="in" id="pe-name" value="' + esc(p.name) + '" placeholder="ชื่อแพ็กเกจ">' +
        '<input class="in" id="pe-left" type="number" inputmode="decimal" step="any" value="' + (p.left == null ? '' : p.left) + '" placeholder="เหลือ ชม.">' +
        '<input class="in" id="pe-exp" type="date" value="' + esc(p.expires || '') + '"><div class="mpk-act"><button class="btn sm" data-m="pcancel">✖</button><button class="btn sm y" data-m="psave" data-j="' + j + '">💾 บันทึก</button></div></div>';
      const warn = (p.left != null && p.left <= 2) || (p.expires && p.expires <= soon);
      return '<div class="mpk' + (warn ? ' warn' : '') + '"><b>' + esc(p.name || 'แพ็กเกจ') + '</b><span>' + (p.left == null ? '? ชม.' : p.left + ' ชม.') + '</span><small>' +
        (p.expires ? (p.expires < now ? 'หมดอายุแล้ว ' : 'หมด ') + T.nice(p.expires) : 'ไม่ระบุวันหมด') + '</small>' +
        '<div class="mpk-act"><button class="ic" data-m="pedit" data-j="' + j + '" title="แก้ไข">✏️</button>' +
        (mine && pkgEdit.del === j ? '<button class="btn sm n" data-m="pdel" data-j="' + j + '">ยืนยันลบ</button>' : '<button class="ic" data-m="pdel" data-j="' + j + '" title="ลบ">🗑️</button>') + '</div></div>';
    }).join('');
    return pk ? '<div class="mpks">' + pk + '</div>' : '<div class="hint">ยังไม่มีแพ็กเกจ · กด ✏️ ที่หน้าโปรไฟล์เพื่อเพิ่ม</div>';
  }
  function pickPkg(c, pkgName) { return (pkgName && (c.pkgs || []).find(x => x.name === pkgName)) || activePkgs(c)[0]; }

  async function choosePhoto(c) {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.hidden = true; document.body.appendChild(inp); inp.addEventListener('change', () => setTimeout(() => inp.remove(), 1000));
    inp.onchange = async () => {
      const f = inp.files[0]; if (!f) return;
      try {
        const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(f); });
        const S2 = 256, cv = document.createElement('canvas'); cv.width = cv.height = S2;
        const k = Math.min(img.width, img.height), g = cv.getContext('2d');
        g.drawImage(img, (img.width - k) / 2, (img.height - k) / 2, k, k, 0, 0, S2, S2);
        const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.82));
        if (Platform.assets) {
          const r = await Platform.assets.upload(blob);
          if (c.photo) Platform.assets.delete(c.photo).catch(() => {});
          c.photo = r.id; delete c.photoData;
        } else c.photoData = cv.toDataURL('image/jpeg', 0.7);
        await saveRef(); api.say('reporter', 'ใส่รูป ' + esc(c.name) + ' แล้วครับ 📷');
        const s = $('#rsheet'); if (s && s.classList.contains('open')) personSheet(sheetScope, c.name, 0);
      } catch (e) { api.say('reporter', 'ใส่รูปไม่สำเร็จครับ<br><small>' + esc((e && (e.code || e.message)) || '') + '</small>'); }
    };
    inp.click();
  }

  async function bookSession(name, kind, dateStr, time) {
    if (!dateStr || !time) return api.say('reporter', 'เลือกวันและเวลาที่จองก่อนนะครับ');
    const title = kind + ': ' + name, tm = T.iso(T.addDays(T.fromIso(date), 1));
    let where = '';
    if (GCal.connected() && GCal.createRaw) {
      const [h, m] = time.split(':').map(Number), e = T.fromIso(dateStr); e.setHours(h + 1, m, 0, 0);
      try { await GCal.createRaw({ summary: title, startTime: dateStr + 'T' + time + ':00', endTime: T.iso(e) + 'T' + T.pad(e.getHours()) + ':' + T.pad(e.getMinutes()) + ':00' }); where = 'ลง Google Calendar แล้ว'; }
      catch (err) { return api.say('reporter', 'จองไม่สำเร็จครับ<br><small>' + esc(err.message) + '</small>'); }
    } else { Store.add({ title, kind: 'meet', date: dateStr, time }); where = 'บันทึกในออฟฟิศแล้ว'; }
    const scope = dateStr === date ? 'today' : dateStr === tm ? 'tmr' : null;
    if (scope && !S[scope].pt.some(p => p.name === name)) { S[scope].pt.push({ name, kind, time, pkg: '' }); save(); }
    api.refresh();
    api.say('reporter', '📅 จอง ' + esc(title) + ' · ' + T.rel(dateStr) + ' ' + time + ' ' + where + 'ครับ');
  }

  let sheetScope = 'today';
  function personSheet(scope, name, page) {
    sheetScope = scope;
    const list = S[scope].pt, idx = list.findIndex(p => p.name === name), cur = idx >= 0 ? list[idx] : null;
    const known = !!client(name), c = client(name) || { name, pkgs: [] };
    const h = Progress.history(name, date);
    const suggest = cur ? cur.time : ((c.usual || {})[dow(scope === 'today' ? 0 : 1)] || '');
    let kind = cur ? cur.kind : 'PT', pkg = cur && cur.pkg ? cur.pkg : '';
    const pkNames = (c.pkgs || []).map(p => p.name).filter(Boolean);
    const isToday = scope === 'today';

    // page 1: profile
    const p1 = '<div class="mpage"><div class="mprof">' + avatar(c, name, true) +
      '<div class="mname"><b>' + esc(name) + '</b>' + (c.code ? '<small>#' + esc(c.code) + '</small>' : '') +
      (known ? '<div class="mbtns">' + (Platform.assets || Platform.mode === 'web' ? '<button class="btn sm" data-m="photo">📷 รูป</button>' : '') + '<button class="btn sm" data-m="edit">✏️ แก้ไข</button></div>' : '') + '</div></div>' +
      '<div class="mdet"><div><small>เทรนเดือนนี้</small><b>' + h.month + '</b></div><div><small>ล่าสุด</small><b>' + (h.last ? T.rel(h.last) : '-') + '</b></div>' +
      '<div><small>ชั่วโมงเหลือ</small><b>' + ((c.pkgs || []).some(p => p.left != null) ? (c.pkgs || []).reduce((s2, p) => s2 + Math.max(0, p.left || 0), 0) : '-') + '</b></div></div>' +
      (c.note ? '<div class="mnote">📝 ' + esc(c.note) + '</div>' : '<div class="hint">ยังไม่มีโน้ต (เป้าหมาย/อาการบาดเจ็บ) · กด ✏️ แก้ไข</div>') +
      '<div class="btns"><button class="btn b" data-m="next">แพ็กเกจ / เทรน ▶</button></div></div>';

    // page 2: package · book · train
    const trainBlock = !isToday ? '' : cur && cur.charged
      ? '<div class="mtrain done">🏋️ เทรนแล้ว ' + hm(cur.time) + ' · หัก ' + esc(cur.charged.pkg) + ' (' + cur.charged.from + ' → ' + cur.charged.to + ')<button class="btn sm n" data-m="undo">↩️ ยกเลิก</button></div>'
      : '<div class="mtrain"><span>วันนี้เทรนไหม?</span><button class="btn y" data-m="yes">✔ Yes</button><button class="btn n" data-m="no">✖ No</button></div>';
    const hrsOpts = Object.keys(REF.prices).length ? Object.keys(REF.prices) : ['10', '20', '30', '50'];
    const addPkg = !known ? '' : '<details class="fold" id="addpkg"><summary>➕ เพิ่มแพ็กเกจ</summary>' +
      '<div class="seg" id="ap-tier">' + REF.tiers.map((t2, i) => '<button type="button" data-v="' + esc(t2) + '" class="' + (i === 0 ? 'on' : '') + '">' + esc(t2) + '</button>').join('') + '</div>' +
      '<div class="seg" id="ap-hrs">' + hrsOpts.map((h2, i) => '<button type="button" data-v="' + h2 + '" class="' + (i === 2 || (hrsOpts.length < 3 && i === 0) ? 'on' : '') + '">' + h2 + '</button>').join('') + '</div>' +
      '<div class="two"><div><label class="f">หมดอายุ</label><input class="in" type="date" id="ap-exp"></div><div><label class="f">ราคาขายจริง</label><input class="in" type="number" inputmode="decimal" step="any" id="ap-price"></div></div>' +
      '<label class="f"><input type="checkbox" id="ap-sold" checked> นับเป็นยอดขายวันนี้</label>' +
      '<div class="btns"><button class="btn y" data-m="addpkg">💾 บันทึกแพ็กเกจ</button></div></details>';
    const p2 = '<div class="mpage"><h4>📦 แพ็กเกจ</h4>' + pkgBoxes(c) + addPkg +
      '<div class="seg" id="kind">' + ['PT', '5ST', 'RA'].map(k => '<button type="button" data-k="' + k + '" class="' + (k === kind ? 'on' : '') + '">' + k + '</button>').join('') + '</div>' +
      (pkNames.length ? '<div class="seg" id="pkgseg">' + [''].concat(pkNames).map(x => '<button type="button" data-p="' + esc(x) + '" class="' + (x === pkg ? 'on' : '') + '">' + (esc(x) || 'หักอัตโนมัติ') + '</button>').join('') + '</div>' : '') +
      '<h4>📅 Book</h4><div class="two"><input class="in" type="date" id="b-date" value="' + (scope === 'tmr' ? T.iso(T.addDays(T.fromIso(date), 1)) : T.iso(T.addDays(T.fromIso(date), 1))) + '"><input class="in" type="time" id="b-time" value="' + (suggest || '') + '"><button class="btn" data-m="book">จอง</button></div>' +
      (isToday ? '<h4>🏋️ Train</h4>' + trainBlock : '<div class="btns"><button class="btn y" data-m="plan">✔ นัดพรุ่งนี้</button>' + (cur ? '<button class="btn n" data-m="del">เอาออก</button>' : '') + '</div>') +
      '</div>';

    const box = sheet('<div class="mtop"><button class="ic" data-m="prev">◀</button><span class="dots"><i class="on"></i><i></i></span><button class="ic" data-m="next">▶</button><button class="ic" data-m="close">✖</button></div>' +
      '<div class="mpages" id="mpages">' + p1 + p2 + '</div>');
    const pages = box.querySelector('#mpages');
    const go = n => pages.scrollTo({ left: n * pages.clientWidth, behavior: 'smooth' });
    pages.addEventListener('scroll', () => { const n = Math.round(pages.scrollLeft / Math.max(1, pages.clientWidth)); box.querySelectorAll('.dots i').forEach((d, i) => d.classList.toggle('on', i === n)); });
    if (page === 1) requestAnimationFrame(() => { pages.scrollLeft = pages.clientWidth; });
    box.querySelector('#kind').onclick = e => { const t = e.target.closest('button'); if (!t) return; kind = t.dataset.k;
      if (kind === '5ST' && pkNames.includes('5ST')) pkg = '5ST'; else if (kind === 'PT' && pkg === '5ST') pkg = '';
      box.querySelectorAll('#kind button').forEach(x => x.classList.toggle('on', x === t)); box.querySelectorAll('#pkgseg button').forEach(x => x.classList.toggle('on', x.dataset.p === pkg)); };
    // add-package form: pick tier + hours, list price fills in
    const apPrice = () => { const t2 = box.querySelector('#ap-tier .on'), h2 = box.querySelector('#ap-hrs .on'), inp = box.querySelector('#ap-price');
      if (!t2 || !h2 || !inp) return; const r = REF.prices[h2.dataset.v]; const v = r ? r[REF.tiers.indexOf(t2.dataset.v)] : null; inp.value = v == null ? '' : v; };
    ['#ap-tier', '#ap-hrs'].forEach(id => { const el = box.querySelector(id); if (el) el.onclick = e => { const t2 = e.target.closest('button'); if (!t2) return; el.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === t2)); apPrice(); }; });
    apPrice();
    const apd = box.querySelector('#addpkg');
    if (apd) apd.addEventListener('toggle', () => { if (apd.open) setTimeout(() => apd.querySelector('[data-m="addpkg"]').scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 60); });
    const ps = box.querySelector('#pkgseg');
    if (ps) ps.onclick = e => { const t = e.target.closest('button'); if (!t) return; pkg = t.dataset.p; ps.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === t)); };

    box.addEventListener('click', async e => {
      const t = e.target.closest('[data-m]'); if (!t) return;
      const m = t.dataset.m;
      if (m === 'close') return closeSheet();
      if (m === 'prev') return go(0);
      if (m === 'next') return go(1);
      if (m === 'edit') { const i = REF.list.indexOf(c); closeSheet(); return clientSheet(i); }
      if (m === 'photo') return choosePhoto(c);
      if (m === 'pedit') { pkgEdit = { who: name, j: Number(t.dataset.j), del: -1 }; return personSheet(scope, name, 1); }
      if (m === 'pcancel') { pkgEdit = { who: '', j: -1, del: -1 }; return personSheet(scope, name, 1); }
      if (m === 'psave' || m === 'pdel') {
        const j = Number(t.dataset.j), before = JSON.stringify(c.pkgs);
        if (m === 'pdel' && !(pkgEdit.who === name && pkgEdit.del === j)) { pkgEdit = { who: name, j: -1, del: j }; return personSheet(scope, name, 1); }
        let msg;
        if (m === 'psave') {
          const p = c.pkgs[j], lv = box.querySelector('#pe-left').value;
          p.name = box.querySelector('#pe-name').value.trim() || p.name; p.left = lv === '' ? null : Number(lv); p.expires = box.querySelector('#pe-exp').value;
          msg = '✏️ แก้แพ็กเกจ ' + esc(p.name) + ' แล้วครับ';
        } else { msg = '🗑️ ลบแพ็กเกจ ' + esc(c.pkgs[j].name) + ' แล้วครับ'; c.pkgs.splice(j, 1); }
        pkgEdit = { who: '', j: -1, del: -1 };
        if (db) { try { await DBX.write(db, 'office/members', REF); } catch (err) { c.pkgs = JSON.parse(before); personSheet(scope, name, 1); return api.say('reporter', '⚠️ บันทึกไม่สำเร็จครับ<br><small>' + esc(DBX.msg(err)) + '</small>'); } }
        else lsSet('po_clients', REF);
        api.refresh(); personSheet(scope, name, 1); return api.say('reporter', msg);
      }
      if (m === 'addpkg') {
        const tier = box.querySelector('#ap-tier .on').dataset.v, hrs = Number(box.querySelector('#ap-hrs .on').dataset.v);
        const exp = box.querySelector('#ap-exp').value, price = Number(box.querySelector('#ap-price').value) || 0;
        let pname = tier + ' ' + hrs; if ((c.pkgs || []).some(p => p.name === pname)) pname += ' (' + T.nice(date, false) + ')';
        c.pkgs = c.pkgs || []; c.pkgs.push({ name: pname, left: hrs, expires: exp });
        if (db) { try { await DBX.write(db, 'office/members', REF); } catch (err) { c.pkgs.pop(); return api.say('reporter', '⚠️ บันทึกแพ็กเกจไม่สำเร็จครับ<br><small>' + esc(DBX.msg(err)) + '</small>'); } }
        else lsSet('po_clients', REF);
        if (box.querySelector('#ap-sold').checked) {
          const lp = (REF.prices[hrs] || [])[REF.tiers.indexOf(tier)];
          S.today.sold.push({ name, tier, hrs, disc: lp != null && price ? Math.max(0, lp - price) : 0, list: lp == null ? null : lp, final: price || lp || 0, addPkg: false });
          save();
        }
        api.refresh(); personSheet(scope, name, 1);
        return api.say('reporter', '➕ เพิ่มแพ็กเกจ ' + esc(pname) + ' (' + hrs + ' ชม.) ให้ ' + esc(name) + ' แล้วครับ' + (box.querySelector('#ap-sold') && price ? ' · ยอดขาย ' + fmt(price) + ' บาท' : ''));
      }
      if (m === 'book') return bookSession(name, kind, box.querySelector('#b-date').value, box.querySelector('#b-time').value);
      if (m === 'plan') { const row = { name, kind, time: box.querySelector('#b-time').value || suggest, pkg: kind === 'RA' ? '' : pkg }; if (idx >= 0) list[idx] = row; else list.push(row); return done(); }
      if (m === 'del') { list.splice(idx, 1); return done(); }
      if (m === 'undo') {
        const pk = (c.pkgs || []).find(x => x.name === cur.charged.pkg); if (pk && pk.left != null) pk.left += 1;
        delete cur.charged; await saveRef(); done(); return api.say('reporter', 'คืนชั่วโมงให้ ' + esc(name) + ' แล้วครับ ↩️');
      }
      if (m === 'no') {
        if (idx >= 0) list.splice(idx, 1);
        done(); return api.say('reporter', 'บันทึกว่าวันนี้ ' + esc(name) + ' ไม่ได้เทรนครับ ไม่หักชั่วโมง');
      }
      if (m === 'yes') {   // trained = deduct the real hour right now
        const d = new Date(), row = { name, kind, time: (cur && cur.time) || T.pad(d.getHours()) + ':' + T.pad(d.getMinutes()), pkg: kind === 'RA' ? '' : pkg };
        let msg;
        if (kind === 'RA') msg = 'บันทึก RA ' + esc(name) + ' แล้วครับ (RA ไม่หักชั่วโมง)';
        else {
          const pk = known && pickPkg(c, pkg);
          if (pk && pk.left != null) {
            row.charged = { pkg: pk.name, from: pk.left, to: pk.left - 1 }; pk.left -= 1; await saveRef();
            msg = '🏋️ หัก ' + esc(name) + ' · ' + esc(pk.name) + ': ' + row.charged.from + ' → <b>' + pk.left + '</b> ชม.' + (pk.left <= 2 ? '<br>⚠️ ใกล้หมดแล้ว ชวนต่อแพ็กเกจได้เลยครับ' : '');
          } else msg = 'บันทึกว่าเทรนแล้ว แต่ ' + esc(name) + ' ยังไม่มียอดชั่วโมงให้หักครับ (กด ✏️ แก้ไข เพื่อใส่)';
        }
        if (idx >= 0) list[idx] = row; else list.push(row);
        done(); return api.say('reporter', msg);
      }
    });
  }

  function classSheet(scope, type) {
    const list = S[scope].cls, idx = list.findIndex(c => c.type === type), cur = idx >= 0 ? list[idx] : null;
    const suggest = cur ? cur.time : ((REF.usualClass[dow(scope === 'today' ? 0 : 1)] || {})[type] || '');
    const box = sheet('<h3>' + esc(type) + ' · ' + esc(clsName(type)) + '</h3><label class="f">เริ่มกี่โมง</label><input class="in" id="f-time" type="time" value="' + suggest + '">' + quickRow(suggest) +
      '<div class="btns">' + (cur ? '<button class="btn n" id="del">เอาออก</button>' : '<button class="btn" id="cancel">ยกเลิก</button>') + '<button class="btn y" id="ok">✔ ยืนยัน</button></div>');
    wireQuick(box);
    box.querySelector('#ok').onclick = () => { const row = { type, time: box.querySelector('#f-time').value }; if (idx >= 0) list[idx] = row; else list.push(row); done(); };
    if (cur) box.querySelector('#del').onclick = () => { list.splice(idx, 1); done(); }; else box.querySelector('#cancel').onclick = closeSheet;
  }

  function otherSheet(scope, label) {
    const list = S[scope].other, idx = list.findIndex(o => o.label === label), cur = idx >= 0 ? list[idx] : null;
    const box = sheet('<h3>' + esc(label === 'FW' ? 'FW (ยืนต้อนรับ)' : label) + '</h3>' + (label === 'อื่นๆ' ? '<label class="f">ชื่อกิจกรรม</label><input class="in" id="f-label" placeholder="เช่น ประชุม">' : '') +
      '<label class="f">กี่โมง</label><input class="in" id="f-time" type="time" value="' + (cur ? cur.time : '') + '">' + quickRow(cur ? cur.time : '') +
      '<div class="btns">' + (cur ? '<button class="btn n" id="del">เอาออก</button>' : '<button class="btn" id="cancel">ยกเลิก</button>') + '<button class="btn y" id="ok">✔ ยืนยัน</button></div>');
    wireQuick(box);
    box.querySelector('#ok').onclick = () => {
      const lb = label === 'อื่นๆ' ? (box.querySelector('#f-label').value.trim() || 'อื่นๆ') : label;
      const row = { label: lb, time: box.querySelector('#f-time').value }; if (idx >= 0) list[idx] = row; else list.push(row); done();
    };
    if (cur) box.querySelector('#del').onclick = () => { list.splice(idx, 1); done(); }; else box.querySelector('#cancel').onclick = closeSheet;
  }

  function newNameSheet(scope) {
    const box = sheet('<h3>เพิ่มเมมเบอร์</h3><input class="in" id="f-name" autocomplete="off"><div class="btns"><button class="btn" id="cancel">ยกเลิก</button><button class="btn y" id="ok">ต่อไป</button></div>');
    box.querySelector('#cancel').onclick = closeSheet;
    box.querySelector('#ok').onclick = () => { const n = box.querySelector('#f-name').value.trim(); if (!n) return;
      if (!client(n)) { REF.list.push({ name: n, pkgs: [] }); saveRef(); } closeSheet(); personSheet(scope, n); };
  }

  function saleSheet(idx) {
    const cur = idx >= 0 ? S.today.sold[idx] : null;
    const st = cur ? Object.assign({}, cur) : { name: '', tier: REF.tiers[0] || 'Value', hrs: Number(Object.keys(REF.prices)[0] || 10), disc: 0, final: null };
    const listPrice = () => { const r = REF.prices[st.hrs]; const v = r ? r[REF.tiers.indexOf(st.tier)] : null; return v == null ? null : v; };
    const draw = () => {
      const lp = listPrice(), fin = st.final != null ? st.final : (lp != null ? lp - (st.disc || 0) : 0);
      const box = sheet('<h3>' + (cur ? 'แก้ไขยอดขาย' : 'ยอดขายวันนี้') + '</h3><label class="f">ลูกค้า</label><div class="chips" id="sn">' +
        names().map(n => '<button type="button" class="chip ' + (n === st.name ? 'on' : '') + '" data-n="' + esc(n) + '">' + esc(n) + '</button>').join('') + '</div>' +
        '<label class="f">แพ็กเกจ</label><div class="seg" id="st">' + REF.tiers.map(t => '<button type="button" data-t="' + esc(t) + '" class="' + (t === st.tier ? 'on' : '') + '">' + esc(t) + '</button>').join('') + '</div>' +
        '<label class="f">จำนวนครั้ง</label><div class="seg" id="sh">' + Object.keys(REF.prices).map(h => '<button type="button" data-h="' + h + '" class="' + (Number(h) === st.hrs ? 'on' : '') + '">' + h + '</button>').join('') + '</div>' +
        '<div class="pricebox"><span>ราคาตั้ง</span><b>' + (lp != null ? fmt(lp) : 'ไม่มีราคานี้') + '</b></div>' +
        '<div class="two"><div><label class="f">ส่วนลด (บาท)</label><input class="in" id="f-disc" type="number" inputmode="decimal" step="any" value="' + (st.disc || 0) + '"></div>' +
        '<div><label class="f">ราคาขายจริง</label><input class="in" id="f-final" type="number" inputmode="decimal" step="any" value="' + fin + '"></div></div>' +
        '<label class="f"><input type="checkbox" id="f-addpkg" ' + (cur ? '' : 'checked') + '> เพิ่มแพ็กเกจนี้ให้ลูกค้า (นับชั่วโมงต่อ)</label>' +
        '<div class="btns">' + (cur ? '<button class="btn n" id="del">ลบ</button>' : '<button class="btn" id="cancel">ยกเลิก</button>') + '<button class="btn y" id="ok">✔ ยืนยัน</button></div>');
      const keep = () => { st.disc = Number(box.querySelector('#f-disc').value) || 0; };
      box.querySelector('#sn').onclick = e => { const b = e.target.closest('button'); if (!b) return; keep(); st.name = b.dataset.n; draw(); };
      box.querySelector('#st').onclick = e => { const b = e.target.closest('button'); if (!b) return; keep(); st.tier = b.dataset.t; st.final = null; draw(); };
      box.querySelector('#sh').onclick = e => { const b = e.target.closest('button'); if (!b) return; keep(); st.hrs = Number(b.dataset.h); st.final = null; draw(); };
      box.querySelector('#f-disc').onchange = () => { keep(); st.final = null; draw(); };
      box.querySelector('#f-final').onchange = () => { st.final = Number(box.querySelector('#f-final').value) || 0; };
      box.querySelector('#ok').onclick = () => {
        keep(); if (!st.name) return api.say('reporter', 'เลือกลูกค้าก่อนนะครับ');
        const lp2 = listPrice();
        const row = { name: st.name, tier: st.tier, hrs: st.hrs, disc: st.disc || 0, list: lp2, final: st.final != null ? st.final : (lp2 != null ? lp2 - (st.disc || 0) : 0),
          addPkg: box.querySelector('#f-addpkg').checked };
        if (idx >= 0) S.today.sold[idx] = row; else S.today.sold.push(row); done();
      };
      if (cur) box.querySelector('#del').onclick = () => { S.today.sold.splice(idx, 1); done(); }; else box.querySelector('#cancel').onclick = closeSheet;
    };
    draw();
  }

  // ---------- views ----------
  function personChips(scope) {
    const list = S[scope].pt;
    const all = names().concat(list.map(p => p.name).filter(n => !client(n)));
    return '<div class="chips">' + all.map(n => { const p = list.find(x => x.name === n);
      return '<button type="button" class="chip ' + (p ? 'on' : '') + (p && p.charged ? ' trained' : '') + '" data-r="person" data-v="' + esc(n) + '">' + (p ? (p.charged ? '🏋️ ' : '📅 ') : '') + esc(n) +
        (p ? '<span class="tm">' + (p.kind !== 'PT' ? p.kind + ' ' : '') + hm(p.time) + (p.pkg && p.pkg !== p.kind ? ' · ' + esc(p.pkg) : '') + '</span>' : '') + '</button>'; }).join('') +
      '<button type="button" class="chip add" data-r="newperson">+ ชื่ออื่น</button></div>';
  }
  function classChips(scope) {
    const list = S[scope].cls;
    return '<div class="chips">' + Object.keys(REF.classes).map(c => { const x = list.find(y => y.type === c);
      return '<button type="button" class="chip ' + (x ? 'on' : '') + '" data-r="class" data-v="' + esc(c) + '">' + (x ? '✅ ' : '') + esc(c) + (x ? '<span class="tm">' + hm(x.time) + '</span>' : '') + '</button>'; }).join('') + '</div>';
  }
  function otherChips(scope) {
    const list = S[scope].other;
    const lbl = ['FW'].concat(list.filter(o => o.label !== 'FW' && o.label !== 'อื่นๆ').map(o => o.label), ['อื่นๆ']);
    return '<div class="chips">' + lbl.map(n => { const x = list.find(y => y.label === n);
      return '<button type="button" class="chip ' + (x ? 'on' : '') + '" data-r="other" data-v="' + esc(n) + '">' + (x ? '✅ ' : '') + (n === 'FW' ? 'FW (ยืนต้อนรับ)' : esc(n)) + (x ? '<span class="tm">' + hm(x.time) + '</span>' : '') + '</button>'; }).join('') + '</div>';
  }
  const stepper = (g, i, label) => '<div class="row"><div class="x">' + label + '</div><button class="ic" data-r="step" data-v="' + g + ':' + i + ':-1">➖</button><b class="num">' + S.today[g][i] + '</b><button class="ic" data-r="step" data-v="' + g + ':' + i + ':1">➕</button></div>';
  const card = (title, body) => '<div class="card"><h3><span>' + title + '</span></h3><div class="body">' + body + '</div></div>';

  const STEPS = [['today', '🏋️ PT'], ['cls', '🎵 คลาส'], ['extra', '💰 ขาย'], ['tmr', '📅 พรุ่งนี้'], ['send', '📨 ส่ง']];
  function view() {
    const head = '<div class="rhead"><input class="in" type="date" id="r-date" value="' + date + '"><button class="btn sm" data-r="prefill" title="ดึงจากปฏิทิน">📅 ดึงนัด</button></div>';
    if (tab === 'goal') return Progress.view({ date, today: S.today }, esc, alertsCard(), UI.get('goal', 'sum'));
    if (tab === 'clients') return clientsView();
    const si = Math.max(0, STEPS.findIndex(x => x[0] === tab));
    const steps = '<div class="steps">' + STEPS.map(([k, l], i) => '<button data-r="tab" data-v="' + k + '" class="' + (i === si ? 'on' : i < si ? 'done' : '') + '">' + l + '</button>').join('') + '</div>';
    let body = '';
    if (tab === 'today') {
      body = card('🏋️ PT / 5ST / RA วันนี้ · แตะชื่อที่สอน', personChips('today'));
    } else if (tab === 'cls') {
      body = card('🎵 คลาสวันนี้', classChips('today')) + card('📌 กิจกรรมอื่นวันนี้', otherChips('today'));
    } else if (tab === 'extra') {
      const soldTotal = S.today.sold.reduce((a, s) => a + (s.final || 0), 0);
      body = card('⏱️ BF / BS (ชั่วโมง)', '<div class="steppers">' + stepper('bf', 0, 'BF1') + stepper('bf', 1, 'BF2') + stepper('bf', 2, 'BF3') + stepper('bs', 0, 'BS1') + stepper('bs', 1, 'BS2') + '</div>') +
        card('💰 ยอดขายวันนี้' + (soldTotal ? ' · ' + fmt(soldTotal) + ' บาท' : ''), UI.list('sold', S.today.sold.map((s, i) => '<div class="row"><div class="x">' + esc(s.name) + ' · ' + esc(s.tier) + ' ' + s.hrs + '</div><b>' + fmt(s.final) + '</b><button class="ic" data-r="sale" data-v="' + i + '">✏️</button></div>'), 'ไม่มียอดขาย ข้ามได้เลย') +
          '<div class="chips" style="margin-top:6px"><button class="chip add" data-r="sale" data-v="-1">+ เพิ่มยอดขาย</button></div>');
    } else if (tab === 'tmr') {
      body = card('🏋️ นัด PT พรุ่งนี้ (' + ddmmyy(1) + ')', personChips('tmr')) + card('🎵 คลาส / 📌 อื่นๆ พรุ่งนี้', classChips('tmr') + '<div style="height:6px"></div>' + otherChips('tmr'));
    } else {
      const A = S.today, M = S.tmr, n = nums(), m = mtd(), tg = Progress.targets(date.slice(0, 7));
      const missing = [...A.pt, ...A.cls, ...A.other, ...M.pt, ...M.cls, ...M.other].filter(x => !x.time).length;
      body = (missing ? '<div class="card warn"><div class="body">⚠️ มี ' + missing + ' รายการที่ยังไม่ใส่เวลา</div></div>' : '') +
        card('📋 สรุปวันที่ ' + ddmmyy(), '<div class="minis"><div><span>สอน</span><b>' + n.con + '</b></div><div><span>RA</span><b>' + n.ra + '</b></div><div><span>ขาย</span><b>' + fmt(n.sold) + '</b></div><div><span>นัดพรุ่งนี้</span><b>' + n.bk + '</b></div></div>' +
          '<div class="hint">เดือนนี้: Con ' + m.con + (tg.ptcond ? '/' + tg.ptcond : '') + ' · ขาย ' + fmt(m.sold) + ' · คลาส ' + Progress.classTotal(m) + '</div>' +
          '<button class="btn y big" data-r="send">📨 ส่งรายงาน + อัปเดตปฏิทิน/ชั่วโมง</button>' +
          '<div class="btns"><button class="btn" data-r="copy" data-v="out1">📋 ฟอร์ม Fluke</button><button class="btn" data-r="copy" data-v="out2">📋 รายละเอียด</button><button class="btn" data-r="peek">👁 ดู</button></div>' +
          '<div class="btns"><button class="btn n sm" data-r="reset">ล้างเช็กอินวันนี้</button></div>');
    }
    const nav = '<div class="wiz">' + (si > 0 ? '<button class="btn" data-r="tab" data-v="' + STEPS[si - 1][0] + '">◀ ย้อน</button>' : '<span></span>') +
      (si < STEPS.length - 1 ? '<button class="btn b" data-r="tab" data-v="' + STEPS[si + 1][0] + '">ถัดไป ▶</button>' : '<span></span>') + '</div>';
    return head + steps + '<div class="wbody">' + body + '</div>' + nav;
  }

  function alerts() {
    const soon = T.iso(T.addDays(new Date(), 7)), out = [];
    REF.list.forEach(c => (c.pkgs || []).forEach(p => {
      if (p.left != null && p.left <= 2) out.push({ name: c.name, text: esc(p.name) + ' เหลือ ' + p.left + ' ชม.' });
      else if (p.expires && p.expires <= soon && (p.left == null || p.left > 0)) out.push({ name: c.name, text: esc(p.name) + (p.expires < T.iso(new Date()) ? ' หมดอายุแล้ว ' : ' หมดอายุ ') + T.nice(p.expires) });
    }));
    return out;
  }
  function alertsCard() {
    const a = alerts(); if (!a.length) return null;
    return { n: a.length, html: '<div class="card warn"><h3><span>⚠️ ลูกค้าใกล้หมด ' + a.length + ' รายการ</span></h3>' + UI.list('alerts', a.map(x => '<div class="row"><div class="x">' + esc(x.name) + ': ' + x.text + '</div></div>')) + '</div>' };
  }

  // ---------- clients (packages & hours) ----------
  let memberQ = '';
  function clientsView() {
    const now = T.iso(new Date()), soon = T.iso(T.addDays(new Date(), 7)), q = memberQ.trim().toLowerCase();
    const list = REF.list.map((c, i) => ({ c, i })).filter(x => !q || x.c.name.toLowerCase().includes(q) || String(x.c.code || '').includes(q))
      .sort((x, y) => x.c.name.localeCompare(y.c.name));
    const tile = ({ c, i }) => {
      const act = (c.pkgs || []).filter(p => p.left != null);
      const left = act.reduce((s2, p) => s2 + Math.max(0, p.left), 0);
      const exp = activePkgs(c).map(p => p.expires).filter(Boolean)[0] || '';
      const warn = (act.length && left <= 2) || (exp && exp <= soon);
      return '<button class="mtile' + (warn ? ' warn' : '') + '" data-r="cedit" data-v="' + i + '">' + avatar(c, c.name) +
        '<span class="mt"><b>' + esc(c.name) + '</b><small>' + (act.length ? left + ' ชม.' : 'ไม่มีชม.') + (exp ? ' · ' + (exp < now ? 'หมดแล้ว' : T.nice(exp, false)) : '') + '</small></span></button>';
    };
    return '<div class="card"><div class="body compact"><div class="two"><input class="in" id="c-new" placeholder="🔎 ค้นหา / ชื่อเมมเบอร์ใหม่" value="' + esc(memberQ) + '" autocomplete="off"><button class="btn y" data-r="addclient" style="flex:none">+ เพิ่ม</button></div></div></div>' +
      '<div class="card fill"><h3><span>👥 เมมเบอร์ ' + (q ? list.length + '/' : '') + REF.list.length + ' คน</span><button class="btn sm" data-r="tab" data-v="today">← เช็กอิน</button></h3>' +
      '<div class="mgrid">' + UI.list('clients', list.map(tile), q ? 'ไม่พบชื่อนี้ · กด + เพิ่ม เพื่อเพิ่มเป็นเมมเบอร์ใหม่' : 'ยังไม่มีเมมเบอร์') + '</div></div>';
  }
  function clientSheet(i) {
    const c = REF.list[i]; if (!c) return;
    c.pkgs = c.pkgs || [];
    const box = sheet('<h3>' + esc(c.name) + '</h3><div class="two"><div><label class="f">รหัสสมาชิก</label><input class="in" id="m-code" value="' + esc(c.code || '') + '"></div>' +
      '<div style="flex:2"><label class="f">โน้ต (เป้าหมาย/อาการบาดเจ็บ)</label><input class="in" id="m-note" value="' + esc(c.note || '') + '"></div></div><div class="hint">แพ็กเกจ · เหลือ (ชม.) · หมดอายุ</div>' +
      c.pkgs.map((p, j) => '<div class="two pk"><input class="in" data-c="' + i + ':' + j + ':name" value="' + esc(p.name) + '" placeholder="แพ็กเกจ">' +
        '<input class="in" type="number" inputmode="decimal" step="any" data-c="' + i + ':' + j + ':left" value="' + (p.left == null ? '' : p.left) + '" placeholder="เหลือ">' +
        '<input class="in" type="date" data-c="' + i + ':' + j + ':expires" value="' + esc(p.expires || '') + '"><button class="ic" data-k="del" data-j="' + j + '">🗑️</button></div>').join('') +
      '<div class="btns"><button class="btn" data-k="add">+ แพ็กเกจ</button><button class="btn n" data-k="rm">ลบเมมเบอร์</button></div>' +
      '<div class="btns"><button class="btn" data-k="close">ปิด</button><button class="btn y" data-k="save">💾 บันทึก</button></div>');
    box.addEventListener('click', async e => {
      const b = e.target.closest('[data-k]'); if (!b) return;
      const k = b.dataset.k;
      if (k === 'close') return closeSheet();
      readClients();
      const mc = document.getElementById('m-code'), mn = document.getElementById('m-note');
      if (mc) c.code = mc.value.trim(); if (mn) c.note = mn.value.trim();
      if (k === 'add') { c.pkgs.push({ name: '', left: null, expires: '' }); clientSheet(i); const last = document.querySelectorAll('#rsheet .pk'); if (last.length) { last[last.length - 1].querySelector('input').focus(); } return api.say('reporter', 'กรอกแพ็กเกจใหม่ แล้วกด 💾 บันทึก ด้านล่างนะครับ'); }
      if (k === 'del') { c.pkgs.splice(Number(b.dataset.j), 1); return clientSheet(i); }
      if (k === 'save') { await saveRef(); closeSheet(); api.refresh(); return api.say('reporter', 'บันทึกข้อมูล ' + esc(c.name) + ' แล้วครับ 💾'); }
      if (k === 'rm') {
        closeSheet();
        const r = await api.say('reporter', 'ลบลูกค้า ' + esc(c.name) + ' ออกจากรายชื่อไหมครับ?', api.YES);
        if (r === 'yes') { REF.list.splice(i, 1); await saveRef(); api.refresh(); }
      }
    });
  }

  // ---------- send + follow-up ----------
  async function sendFlow() {
    const job = api.job, say = api.say;
    return job('reporter', 'board', async () => {
      // members still only "scheduled": did they actually train?
      const planned = S.today.pt.filter(p => p.kind !== 'RA' && !p.charged);
      if (planned.length) {
        const pv = await say('reporter', 'ยังมี <b>' + planned.length + '</b> คนที่ยังไม่ได้กด 🏋️ เทรนแล้ว: ' + planned.map(p => esc(p.name)).join(', ') + '<br>เขาเทรนจริงไหมครับ?',
          [{ t: '🏋️ เทรนครบทุกคน', c: 'y', v: 'all' }, { t: 'ไม่ได้เทรน (เอาออก)', c: 'n', v: 'drop' }]);
        if (pv === 'drop') { S.today.pt = S.today.pt.filter(p => !planned.includes(p)); save(); api.refresh(); }
      }
      const n = nums();
      const auto = api.auto();
      let v = auto ? 'yes' : await say('reporter', 'ส่งรายงานวันที่ <b>' + ddmmyy() + '</b> นะครับ<br>สอน ' + n.con + ' · RA ' + n.ra + ' · ขาย ' + fmt(n.sold) + ' บาท · นัดพรุ่งนี้ ' + n.bk, api.YES);
      if (v !== 'yes') return say('reporter', 'ยังไม่ส่งครับ');
      let prev = null;
      if (db) {
        try { const s = await db.doc('reports/' + date).get(); prev = s.exists ? s.data() : null; } catch (e) { prev = null; }
        await db.doc('reports/' + date).set({ date, fluke: buildFluke(), detail: buildText(), data: JSON.stringify({ today: S.today, tmr: S.tmr, mtd: mtd() }),
          sentAt: new Date().toISOString(), status: 'new', applied: prev && prev.applied ? prev.applied : null });
      } else {
        prev = lsGet('po_sent_' + date, null);
        lsSet('po_sent_' + date, { fluke: buildFluke(), detail: buildText(), sentAt: new Date().toISOString(), applied: prev && prev.applied ? prev.applied : null });
      }
      Progress.putDay(date, Object.assign({ tmr: S.tmr }, S.today));
      // ---- plan the follow-up ----
      const already = prev && prev.applied;
      const deduct = [];
      if (!already) {
        S.today.pt.filter(p => p.kind !== 'RA' && !p.charged).forEach(p => {
          const c = client(p.name); if (!c) return;
          const pk = (p.pkg && (c.pkgs || []).find(x => x.name === p.pkg)) || activePkgs(c)[0];
          if (!pk || pk.left == null) return deduct.push({ name: p.name, pkg: pk ? pk.name : '', skip: true });
          deduct.push({ name: p.name, pkg: pk.name, from: pk.left, to: pk.left - 1 });
        });
      }
      const addPkgs = already ? [] : S.today.sold.filter(s => s.addPkg).map(s => ({ name: s.name, pkg: s.tier + ' ' + s.hrs, hrs: s.hrs }));
      let calPlan = { create: [], desc: [] }, calErr = '';
      if (GCal.connected()) {
        try { calPlan = await planCalendar(deduct, addPkgs); } catch (e) { calErr = e.message; }
      }
      const lines = [];
      deduct.forEach(d => lines.push(d.skip ? '⚪ ' + esc(d.name) + ': ยังไม่มียอดชั่วโมง (ข้าม)' : '➖ ' + esc(d.name) + ' · ' + esc(d.pkg) + ': ' + d.from + ' → <b>' + d.to + '</b> ชม.'));
      addPkgs.forEach(a => lines.push('➕ ' + esc(a.name) + ': แพ็กเกจใหม่ ' + esc(a.pkg) + ' (' + a.hrs + ' ชม.)'));
      calPlan.create.forEach(c => lines.push('📅 ลงปฏิทิน: ' + esc(c.summary) + ' · ' + T.rel(c.date) + ' ' + c.time));
      calPlan.desc.forEach(c => lines.push('📝 แก้ข้อความนัด ' + esc(c.title) + ': ' + esc(c.text)));
      if (already) lines.unshift('ℹ️ วันนี้หักชั่วโมงไปแล้ว จะไม่หักซ้ำ');
      if (calErr) lines.push('⚠️ อ่านปฏิทินไม่ได้: ' + esc(calErr));
      if (!GCal.connected()) lines.push('⚪ ยังไม่ได้เชื่อม Google Calendar: ข้ามส่วนปฏิทิน');
      if (!lines.filter(l => !l.startsWith('⚪') && !l.startsWith('ℹ️') && !l.startsWith('⚠️')).length) {
        if (db) await db.doc('reports/' + date).update({ status: 'done' }).catch(() => {});
        return say('reporter', 'ส่งรายงานแล้วครับ ✅<br>' + (lines.join('<br>') || 'ไม่มีอะไรต้องแก้ในปฏิทิน'));
      }
      if (auto) say('reporter', 'ส่งรายงานแล้วครับ ✅ กำลังอัปเดตให้…<div class="plan">' + lines.join('<br>') + '</div>');
      v = auto ? 'yes' : await say('reporter', 'ส่งรายงานแล้วครับ ✅ ต่อไปผมจะทำตามนี้:<br><div class="plan">' + lines.join('<br>') + '</div>ยืนยันไหมครับ?', api.YES);
      if (v !== 'yes') return say('reporter', 'รายงานส่งแล้ว แต่ยังไม่แก้ปฏิทิน/ชั่วโมงครับ กดส่งใหม่ได้ทุกเมื่อ');
      // ---- apply ----
      const errs = [];
      deduct.filter(d => !d.skip).forEach(d => { const c = client(d.name); const pk = c.pkgs.find(x => x.name === d.pkg); if (pk) pk.left = d.to; });
      addPkgs.forEach(a => { let c = client(a.name); if (!c) { c = { name: a.name, pkgs: [] }; REF.list.push(c); } c.pkgs = c.pkgs || []; c.pkgs.push({ name: a.pkg, left: a.hrs, expires: '' }); });
      if (deduct.length || addPkgs.length) await saveRef();
      for (const c of calPlan.create) {
        try { await GCal.createRaw({ summary: c.summary, startTime: c.date + 'T' + c.time + ':00', endTime: c.end, description: c.desc || undefined }); }
        catch (e) { errs.push(c.summary + ': ' + e.message); }
      }
      for (const c of calPlan.desc) {
        try { await GCal.updateRaw(c.id, { description: c.text }); } catch (e) { errs.push(c.title + ': ' + e.message); }
      }
      if (db) await db.doc('reports/' + date).update({ status: 'done', applied: already || { at: new Date().toISOString(), deduct: deduct.filter(d => !d.skip) } }).catch(() => {});
      else { const ls = lsGet('po_sent_' + date, {}); ls.applied = already || { at: new Date().toISOString() }; lsSet('po_sent_' + date, ls); }
      api.refresh();
      say('reporter', (errs.length ? 'ทำเสร็จบางส่วนครับ ⚠️<br><small>' + errs.map(esc).join('<br>') + '</small>' : 'เรียบร้อยครับ ✨ เลิกงานได้เลย 🙌') + (auto ? '<div class="plan">ที่ทำให้แล้ว:<br>' + lines.join('<br>') + '</div>' : ''));
    });
  }

  async function planCalendar(deduct, addPkgs) {
    const from = date, to = T.iso(T.addDays(T.fromIso(date), 60));
    const evs = await GCal.list(from, to);
    const create = [], desc = [];
    const exists = (d, re) => evs.some(e => e.date === d && re.test(e.title));
    const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const plusMin = (d, t, m) => { const [h, mi] = t.split(':').map(Number); const x = T.fromIso(d); x.setHours(h, mi + m, 0, 0); return T.iso(x) + 'T' + T.pad(x.getHours()) + ':' + T.pad(x.getMinutes()) + ':00'; };
    // simulate hours after deduction
    const after = JSON.parse(JSON.stringify(REF.list));
    deduct.filter(d => !d.skip).forEach(d => { const c = after.find(x => x.name === d.name); const pk = c && c.pkgs.find(x => x.name === d.pkg); if (pk) pk.left = d.to; });
    addPkgs.forEach(a => { let c = after.find(x => x.name === a.name); if (!c) { c = { name: a.name, pkgs: [] }; after.push(c); } c.pkgs.push({ name: a.pkg, left: a.hrs, expires: '' }); });
    const textFor = n => hoursText(after.find(x => x.name === n));
    [['today', date], ['tmr', T.iso(T.addDays(T.fromIso(date), 1))]].forEach(([scope, d]) => {
      S[scope].pt.filter(p => p.time).forEach(p => {
        if (!exists(d, new RegExp('^\\s*(PT|5ST|RA)\\s*:\\s*' + reEsc(p.name) + '\\s*$', 'i')))
          create.push({ summary: p.kind + ': ' + p.name, date: d, time: p.time, end: plusMin(d, p.time, 60), desc: p.kind !== 'RA' ? textFor(p.name) : '' });
      });
      S[scope].cls.filter(c => c.time).forEach(c => {
        if (!exists(d, new RegExp('^\\s*คลาส\\s*:\\s*' + reEsc(c.type) + '\\b', 'i')))
          create.push({ summary: 'คลาส: ' + c.type + ' (' + clsName(c.type) + ')', date: d, time: c.time, end: plusMin(d, c.time, REF.classMin[c.type] || 60) });
      });
      S[scope].other.filter(o => o.time).forEach(o => {
        const title = o.label === 'FW' ? 'FW (Fitness Welcome)' : o.label;
        if (!exists(d, new RegExp('^\\s*' + reEsc(o.label === 'FW' ? 'FW' : o.label), 'i')))
          create.push({ summary: title, date: d, time: o.time, end: plusMin(d, o.time, 60) });
      });
    });
    // description of upcoming events for clients whose hours changed
    const changed = new Set(deduct.filter(d => !d.skip).map(d => d.name).concat(addPkgs.map(a => a.name), S.today.pt.filter(p => p.charged).map(p => p.name)));
    const seen = new Set();
    evs.forEach(e => {
      const m = e.title.match(/^\s*(PT|5ST)\s*:\s*(.+?)\s*$/i); if (!m || !changed.has(m[2])) return;
      const text = textFor(m[2]); if (!text) return;
      const id = e.seriesId || e.gid; if (seen.has(id)) return; seen.add(id);
      if ((e.description || '').trim() === text) return;
      desc.push({ id, title: e.title + (e.seriesId ? ' (ทุกนัดในชุด)' : ' · ' + T.rel(e.date)), text });
    });
    return { create, desc };
  }

  // ---------- events ----------
  async function onClick(ev) {
    const b = ev.target.closest('[data-r]'); if (!b) return;
    const scope = tab === 'tmr' ? 'tmr' : 'today', v = b.dataset.v;
    switch (b.dataset.r) {
      case 'tab': tab = v; api.show('report'); break;
      case 'cedit': { const c = REF.list[Number(v)]; if (c) personSheet('today', c.name, 0); break; }
      case 'peek': { const box = sheet('<h3>ฟอร์ม Fluke</h3><textarea class="in out" readonly rows="16">' + esc(buildFluke()) + '</textarea><div class="btns"><button class="btn" id="pk-x">ปิด</button></div>'); box.querySelector('#pk-x').onclick = closeSheet; break; }
      case 'person': personSheet(scope, v); break;
      case 'newperson': newNameSheet(scope); break;
      case 'class': classSheet(scope, v); break;
      case 'other': otherSheet(scope, v); break;
      case 'sale': saleSheet(Number(v)); break;
      case 'step': { const [g, i, d] = v.split(':'); S.today[g][i] = Math.max(0, S.today[g][i] + Number(d)); save(); api.refresh(); break; }
      case 'copy': {
        const text = v === 'out1' ? buildFluke() : buildText();
        let ok = false;
        try { await navigator.clipboard.writeText(text); ok = true; } catch (e) { ok = false; }
        if (ok) api.say('reporter', 'คัดลอกแล้วครับ วางส่งต่อได้เลย 📋');
        else { const box = sheet('<h3>กดค้างแล้วเลือกคัดลอก</h3><textarea class="in out" readonly rows="16">' + esc(text) + '</textarea><div class="btns"><button class="btn" id="pk-x">ปิด</button></div>'); const ta = box.querySelector('textarea'); ta.focus(); ta.select(); box.querySelector('#pk-x').onclick = closeSheet; }
        break;
      }
      case 'prefill': {
        if (!GCal.connected()) return api.say('reporter', 'ยังไม่ได้เชื่อม Google Calendar ครับ');
        try { const n = await prefill(true); api.refresh(); api.say('reporter', n ? 'ดึงจากปฏิทินมา ' + n + ' รายการครับ ตรวจเวลาและแพ็กเกจอีกทีนะครับ' : 'ในปฏิทินไม่มีรายการใหม่ครับ'); }
        catch (e) { api.say('reporter', 'อ่านปฏิทินไม่ได้ครับ<br><small>' + esc(e.message) + '</small>'); }
        break;
      }
      case 'send': sendFlow(); break;
      case 'pm': Progress.shiftMonth(Number(v)); api.refresh(); break;
      case 'psave': await Progress.readMonthForm(); api.refresh(); api.say('reporter', 'บันทึกเป้าเดือนนี้แล้วครับ 🎯'); break;
      case 'paysave': await Progress.readPayForm(); api.refresh(); api.say('reporter', 'บันทึกอัตรารายได้แล้วครับ 💵'); break;
      case 'pimport': {
        const raw = ($('#p-import') || {}).value || '';
        if (!raw.trim()) return api.say('reporter', 'วางข้อมูลสำรองจาก Fluke Tracker ก่อนนะครับ');
        let plan;
        try { plan = Progress.planImport(raw, REF.list); } catch (e) { return api.say('reporter', 'อ่านข้อมูลไม่ได้ครับ 😢<br><small>' + esc(e.message) + '</small>'); }
        const r = await api.say('reporter', 'เจอข้อมูลตามนี้ครับ:<div class="plan">' + plan.text.map(esc).join('<br>') + '</div>ยอดเดือนจะตั้งเป็น "ยอดยกมา" และชั่วโมงลูกค้าจะทับของเดิม นำเข้าไหมครับ?', api.YES);
        if (r !== 'yes') return api.say('reporter', 'ยังไม่นำเข้าครับ');
        await Progress.applyImport(plan);
        plan.clients.forEach(pc => {
          let c = client(pc.name); if (!c) { c = { name: pc.name, pkgs: [] }; REF.list.push(c); }
          c.pkgs = c.pkgs || [];
          pc.pkgs.forEach(p => { const hit = c.pkgs.find(x => x.name === p.name); if (hit) Object.assign(hit, p); else c.pkgs.push(p); });
        });
        if (plan.clients.length) await saveRef();
        api.refresh(); api.say('reporter', 'นำเข้าเรียบร้อยครับ ✅ เลิกใช้ Fluke Tracker ได้แล้ว');
        break;
      }
      case 'reset': {
        const r = await api.say('reporter', 'ล้างข้อมูลเช็กอินวันที่ ' + ddmmyy() + ' ไหมครับ?', api.YES);
        if (r === 'yes') { S = fresh(); save(); api.refresh(); }
        break;
      }
      case 'addclient': { const n = $('#c-new').value.trim(); if (!n) return api.say('reporter', 'พิมพ์ชื่อเมมเบอร์ใหม่ในช่องก่อนนะครับ'); memberQ = ''; if (client(n)) return api.say('reporter', 'มี ' + esc(n) + ' อยู่แล้วครับ'); REF.list.push({ name: n, pkgs: [{ name: '', left: null, expires: '' }] }); await saveRef(); api.refresh(); clientSheet(REF.list.length - 1); api.say('reporter', 'ใส่รหัส แพ็กเกจ ชั่วโมง และวันหมดอายุของ ' + esc(n) + ' แล้วกดบันทึกนะครับ'); break; }
      case 'addpkg': { readClients(); REF.list[Number(v)].pkgs = REF.list[Number(v)].pkgs || []; REF.list[Number(v)].pkgs.push({ name: '', left: null, expires: '' }); api.refresh(); break; }
      case 'delpkg': { readClients(); const [i, j] = v.split(':').map(Number); REF.list[i].pkgs.splice(j, 1); api.refresh(); break; }
      case 'delclient': {
        const c = REF.list[Number(v)];
        const r = await api.say('reporter', 'ลบลูกค้า ' + esc(c.name) + ' ออกจากรายชื่อไหมครับ?', api.YES);
        if (r === 'yes') { REF.list.splice(Number(v), 1); await saveRef(); api.refresh(); }
        break;
      }
      case 'saveclients': readClients(); await saveRef(); api.refresh(); api.say('reporter', 'บันทึกข้อมูลลูกค้าแล้วครับ 💾'); break;
    }
  }
  function readClients() {
    document.querySelectorAll('[data-c]').forEach(inp => {
      const [i, j, f] = inp.dataset.c.split(':'); const p = REF.list[i] && REF.list[i].pkgs[j]; if (!p) return;
      if (f === 'left') p.left = inp.value === '' ? null : Number(inp.value); else p[f] = inp.value.trim();
    });
  }
  function onInput(ev) {
    const t = ev.target;
    if (t.id === 'c-new') { memberQ = t.value; const pos = t.selectionStart; UI.pg.clients = 0; api.refresh(); const n = document.getElementById('c-new'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) { /* ignore */ } } return; }
    if (t.id === 'r-date') { date = t.value || T.iso(new Date()); load(); api.refresh(); autoPrefill(); return; }
  }
  // a draft prepared by the background task (drafts/<date>) wins over a fresh calendar read
  async function loadDraft() {
    if (!db || S.pre || S.today.pt.length || S.today.cls.length) return false;
    try {
      const snap = await db.doc('drafts/' + date).get(); if (!snap.exists) return false;
      const d = snap.data() || {};
      ['today', 'tmr'].forEach(sc => ['pt', 'cls', 'other'].forEach(k => { if (d[sc] && Array.isArray(d[sc][k])) S[sc][k] = d[sc][k]; }));
      S.pre = true; save(); return true;
    } catch (e) { return false; }
  }
  async function autoPrefill() {
    if (await loadDraft()) { api.refresh(); return api.say('reporter', 'ผมเตรียมรายงานวันนี้ไว้ให้แล้วครับ 📋 ตรวจทีละขั้นแล้วกดส่งได้เลย'); }
    if (S.pre || !GCal.connected()) return;
    try { const n = await prefill(false); if (n) { api.refresh(); api.say('reporter', 'ดึงนัดจากปฏิทินมาให้ ' + n + ' รายการแล้วครับ ตรวจแล้วแก้ได้เลย'); } } catch (e) { /* manual button still works */ }
  }

  // ---------- Excel rows for the archivist ----------
  function clientRows() {
    const rows = [];
    REF.list.forEach(c => { const p = c.pkgs && c.pkgs.length ? c.pkgs : [{}]; p.forEach(k => rows.push({ 'ลูกค้า': c.name, 'แพ็กเกจ': k.name || '', 'เหลือ (ชม.)': k.left == null ? '' : k.left, 'หมดอายุ': k.expires || '' })); });
    return rows;
  }

  global.Report = {
    async init(a, theDb) { api = a; db = theDb || null; await loadRef(); await Progress.init(db); load(); },
    alerts,
    kpi() {
      try { const m = date.slice(0, 7), t = mtd(), tg = Progress.targets(m);
        return [tg.ptsold ? t.sold / tg.ptsold : 0, tg.ptcond ? t.con / tg.ptcond : 0, tg.classtotal ? Progress.classTotal(t) / tg.classtotal : 0].map(v => Math.round(v * 20) / 20);
      } catch (e) { return null; } },
    view, clientsView, onClick, onInput, autoPrefill, clientRows,
    open(t) { if (t) tab = t; },
    get tab() { return tab; },
    get hasClients() { return REF.list.length > 0; },
  };
})(window);
