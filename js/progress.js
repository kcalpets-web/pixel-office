// บังเอิญ · ความคืบหน้ารายเดือน (replaces the old Fluke Tracker).
// MTD = month offset (carried in from the old app) + every daily report of the month.
// Targets, rates and offsets live in the database (office/months, office/pay), never in this file.
(function (global) {
  'use strict';

  const T = Thai;
  let db = null;
  let MONTHS = {};            // {"YYYY-MM": {targets:{ptsold,ptcond,classtotal}, bgCon, bgSold, offset:{...}}}
  let PAY = { rate: { pt: 0, fivestar: 0, bf3: 0 }, classTarget: 16, classAdj: 0, commission: {} };
  let REPORTS = {};           // date -> parsed day {pt:[], cls:[], bf, bs, sold:[]}
  const CLASSES = ['BP', 'LMP', 'RPM', 'EM'];

  const lsGet = (k, def) => { try { const r = localStorage.getItem(k); return r ? JSON.parse(r) : def; } catch (e) { return def; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } };
  const num = s => Number(String(s).replace(/,/g, '')) || 0;
  const ym = d => d.slice(0, 7);

  // ---------- parse a report document into the day's numbers ----------
  function parseDetail(text) {
    const day = { pt: [], cls: [], bf: [0, 0, 0], bs: [0, 0], sold: [], other: [] };
    let sec = '';
    for (const raw of String(text || '').split('\n').slice(1)) {
      const l = raw.trim();
      if (!l) continue;
      if (/^Bk tmr/i.test(l)) break;
      let m;
      if (/^(PT|5ST|RA)$/i.test(l)) { sec = l.toUpperCase(); continue; }
      if (/^Class$/i.test(l)) { sec = 'CLS'; continue; }
      if (/^Sold$/i.test(l)) { sec = 'SOLD'; continue; }
      if ((m = l.match(/^BF\s+(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/i))) { day.bf = [num(m[1]), num(m[2]), num(m[3])]; sec = ''; continue; }
      if ((m = l.match(/^BS\s+(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/i))) { day.bs = [num(m[1]), num(m[2])]; sec = ''; continue; }
      if (sec === 'PT' || sec === '5ST' || sec === 'RA') {
        if ((m = l.match(/^(.+?)\s+(\d{1,2}:\d{2}|\?)(?:\s+\[(.+)\])?$/))) day.pt.push({ name: m[1], kind: sec, time: m[2], pkg: m[3] || '' });
      } else if (sec === 'CLS') {
        if ((m = l.match(/^([A-Za-z]+)\s/))) day.cls.push({ type: m[1].toUpperCase() });
      } else if (sec === 'SOLD') {
        if ((m = l.match(/^(.+?)\s+(Freedom Plus|Freedom|Value)\s+(\d+)\s+sessions\s+\(([\d,]+)(?:-([\d,]+))?\)/i)))
          day.sold.push({ name: m[1], tier: m[2], hrs: Number(m[3]), final: num(m[4]) - (m[5] ? num(m[5]) : 0) });
      }
    }
    return day;
  }
  function parseDoc(d) {
    if (!d) return null;
    let data = d.data;
    if (typeof data === 'string') { try { data = JSON.parse(data); } catch (e) { data = null; } }
    if (data && data.today && Array.isArray(data.today.pt)) return Object.assign({ tmr: data.tmr }, data.today);
    return d.detail ? parseDetail(d.detail) : null;
  }

  // ---------- load / save ----------
  async function init(theDb) {
    db = theDb || null;
    if (db) {
      try {
        const [m, p] = await Promise.all([db.doc('office/months').get(), db.doc('office/pay').get()]);
        if (m.exists) MONTHS = m.data() || {};
        if (p.exists) PAY = Object.assign(PAY, p.data());
      } catch (e) { /* stay with defaults */ }
      await loadReports();
    } else {
      MONTHS = lsGet('po_months', {}); PAY = Object.assign(PAY, lsGet('po_pay', {}));
      const local = lsGet('po_days', {});
      Object.keys(local).forEach(k => { REPORTS[k] = local[k]; });
    }
  }
  async function loadReports() {
    if (!db) return;
    try {
      const snap = await db.collection('reports').get();
      REPORTS = {};
      snap.docs.forEach(s => { const d = s.data(); const p = parseDoc(d); if (p) REPORTS[s.id] = p; });
    } catch (e) { /* keep what we have */ }
  }
  const saveMonths = () => db ? db.doc('office/months').set(JSON.parse(JSON.stringify(MONTHS))).catch(() => {}) : lsSet('po_months', MONTHS);
  const savePay = () => db ? db.doc('office/pay').set(JSON.parse(JSON.stringify(PAY))).catch(() => {}) : lsSet('po_pay', PAY);
  // record a sent day (also used in local mode)
  function putDay(date, today) {
    REPORTS[date] = JSON.parse(JSON.stringify(today));
    if (!db) { const l = lsGet('po_days', {}); l[date] = REPORTS[date]; lsSet('po_days', l); }
  }

  // ---------- numbers ----------
  const zero = () => ({ con: 0, fivestar: 0, ra: 0, bf: [0, 0, 0], bs: [0, 0], sold: 0, comm: 0, cls: { BP: 0, LMP: 0, RPM: 0, EM: 0 }, days: 0 });
  function addDay(t, day) {
    const pt = day.pt || [];
    t.con += pt.filter(p => p.kind !== 'RA').length;
    t.fivestar += pt.filter(p => p.kind === '5ST').length;
    t.ra += pt.filter(p => p.kind === 'RA').length;
    (day.bf || []).forEach((v, i) => { t.bf[i] += Number(v) || 0; });
    (day.bs || []).forEach((v, i) => { t.bs[i] += Number(v) || 0; });
    (day.sold || []).forEach(s => { t.sold += Number(s.final) || 0; t.comm += Number((PAY.commission || {})[s.hrs]) || 0; });
    (day.cls || []).forEach(c => { t.cls[c.type] = (t.cls[c.type] || 0) + 1; });
    t.days++;
    return t;
  }
  function addOffset(t, o) {
    if (!o) return t;
    ['con', 'fivestar', 'ra', 'sold', 'comm'].forEach(k => { t[k] += Number(o[k]) || 0; });
    (o.bf || []).forEach((v, i) => { t.bf[i] += Number(v) || 0; });
    (o.bs || []).forEach((v, i) => { t.bs[i] += Number(v) || 0; });
    Object.keys(o.cls || {}).forEach(k => { t.cls[k] = (t.cls[k] || 0) + (Number(o.cls[k]) || 0); });
    return t;
  }
  // month totals; `live` = {date, today} replaces the stored report of that date
  function totals(month, live, withOffset = true) {
    const t = zero();
    Object.keys(REPORTS).sort().forEach(d => { if (ym(d) === month && !(live && d === live.date)) addDay(t, REPORTS[d]); });
    if (live && ym(live.date) === month) addDay(t, live.today);
    return withOffset ? addOffset(t, (MONTHS[month] || {}).offset) : t;
  }
  const classTotal = t => CLASSES.reduce((s, k) => s + (t.cls[k] || 0), 0);
  function targets(month) {
    const own = (MONTHS[month] || {}).targets;
    if (own) return own;
    const prev = Object.keys(MONTHS).filter(k => k < month && MONTHS[k].targets).sort().pop();
    return prev ? Object.assign({ inherited: prev }, MONTHS[prev].targets) : {};
  }
  function income(t) {
    const r = PAY.rate || {};
    const fs = Math.min(t.fivestar, t.con);
    const clsAdj = (classTotal(t) - (Number(PAY.classTarget) || 0)) * (Number(PAY.classAdj) || 0);
    const parts = { comm: t.comm, pt: (t.con - fs) * (r.pt || 0), fivestar: fs * (r.fivestar || 0), bf3: t.bf[2] * (r.bf3 || 0), cls: clsAdj };
    parts.total = parts.comm + parts.pt + parts.fivestar + parts.bf3 + parts.cls;
    return parts;
  }
  function bg(month) {
    const m = MONTHS[month] || {};
    if (m.bgCon || m.bgSold) return { bgCon: m.bgCon || '', bgSold: m.bgSold || '' };
    const prev = Object.keys(MONTHS).filter(k => k < month && (MONTHS[k].bgCon || MONTHS[k].bgSold)).sort().pop();
    return prev ? { bgCon: MONTHS[prev].bgCon || '', bgSold: MONTHS[prev].bgSold || '' } : { bgCon: '', bgSold: '' };
  }

  // ---------- view ----------
  let viewMonth = ym(T.iso(new Date()));
  const fmt = (n, d = 0) => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
  function bar(label, done, tgt, unit, isMoney, current) {
    const pct = tgt ? done / tgt * 100 : 0;
    let pace = '';
    if (tgt && current) {
      const now = new Date(), dim = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate(), day = now.getDate();
      const e = day / dim * 100, left = dim - day, need = Math.max(0, tgt - done);
      pace = '<div class="hint">' + (pct >= e ? '🟢 เร็วกว่ากำหนด ' : '🟠 ช้ากว่ากำหนด ') + fmt(Math.abs(done - tgt * e / 100), isMoney ? 0 : 1) + ' ' + unit +
        (need ? ' · ต้องทำอีก ' + fmt(need, isMoney ? 0 : 1) + ' ' + unit + (left ? ' (วันละ ' + fmt(need / left, isMoney ? 0 : 1) + ')' : '') : ' · ถึงเป้าแล้ว 🎉') + '</div>';
    }
    return '<div class="kpi"><div class="kh"><span>' + label + '</span><b>' + fmt(done, isMoney ? 0 : 1).replace(/\.0$/, '') + (tgt ? ' / ' + fmt(tgt) : '') + ' ' + unit + '</b></div>' +
      (tgt ? '<div class="kbar"><i style="width:' + Math.min(100, pct).toFixed(1) + '%"></i></div><div class="kp">' + pct.toFixed(1) + '%</div>' : '') + pace + '</div>';
  }
  function view(live, esc, alerts) {
    const month = viewMonth, current = month === ym(T.iso(new Date()));
    const t = totals(month, current ? live : null), base = totals(month, current ? live : null, false);
    const tg = targets(month), ct = classTotal(t), inc = income(t), mo = MONTHS[month] || {}, b = bg(month);
    const [y, m] = month.split('-').map(Number);
    const pcts = [[t.sold, tg.ptsold], [t.con, tg.ptcond], [ct, tg.classtotal]].filter(x => x[1]).map(x => Math.min(100, x[0] / x[1] * 100));
    const overall = pcts.length ? pcts.reduce((a, c) => a + c, 0) / pcts.length : 0;
    const inp = (id, label, v, type) => '<div><label class="f">' + label + '</label><input class="in" data-p="' + id + '" ' + (type === 'text' ? '' : 'type="number" inputmode="decimal"') + ' value="' + esc(v == null ? '' : v) + '"></div>';
    const off = mo.offset || {};
    const hasPay = PAY.rate && (PAY.rate.pt || PAY.rate.fivestar);
    return '<div class="card"><h3><button class="ic" data-r="pm" data-v="-1">◀</button><span>📈 ' + T.MON_FULL[m - 1] + ' ' + (y + 543) + (pcts.length ? ' · ' + overall.toFixed(0) + '%' : '') + '</span><button class="ic" data-r="pm" data-v="1">▶</button></h3><div class="body">' +
      (tg.inherited ? '<div class="hint">⚠️ ยังไม่ได้ตั้งเป้าเดือนนี้ ใช้เป้าของ ' + esc(tg.inherited) + ' ไปก่อน</div>' : '') +
      bar('💰 ยอดขาย PT', t.sold, tg.ptsold, 'บาท', true, current) +
      bar('🏋️ ชั่วโมงสอน (Con)', t.con, tg.ptcond, 'ชม.', false, current) +
      bar('🎵 คลาส', ct, tg.classtotal, 'คลาส', false, current) +
      '<div class="minis">' + [['RA', t.ra], ['5ST', t.fivestar], ['BF', t.bf.join('/')], ['BS', t.bs.join('/')], ['BP', t.cls.BP || 0], ['LMP', t.cls.LMP || 0], ['RPM', t.cls.RPM || 0], ['EM', t.cls.EM || 0]]
        .map(([k, v]) => '<div><span>' + k + '</span><b>' + v + '</b></div>').join('') + '</div>' +
      '<div class="hint">รายงานในออฟฟิศ ' + base.days + ' วัน' + (Object.keys(off).length ? ' + ยอดยกมาจากแอปเดิม' : '') + '</div></div></div>' +
      (hasPay ? '<div class="card"><h3><span>💵 ประมาณรายได้</span><b>' + fmt(inc.total, 2) + '</b></h3><div class="body">' +
        [['ค่าคอมขาย', inc.comm], ['ค่าสอน PT', inc.pt], ['5ST', inc.fivestar], ['BF3', inc.bf3], ['คลาส ' + (ct - (PAY.classTarget || 0) >= 0 ? 'เกิน' : 'ขาด') + 'เป้า ' + Math.abs(ct - (PAY.classTarget || 0)), inc.cls]]
          .map(([k, v]) => '<div class="row"><div class="x">' + k + '</div><b>' + fmt(v, 2) + '</b></div>').join('') + '<div class="hint">ประมาณการเท่านั้น</div></div></div>'
        : '<div class="card"><div class="body hint">💵 ยังไม่ได้ตั้งอัตรารายได้ ตั้งได้ในหัวข้อ "ตั้งค่า" ด้านล่าง</div></div>') +
      (alerts ? alerts : '') +
      '<div class="card"><h3><span>🎯 เป้าและ BG เดือนนี้</span></h3><div class="body"><div class="two">' + inp('t-ptsold', 'เป้ายอดขาย (บาท)', (mo.targets || {}).ptsold) + inp('t-ptcond', 'เป้าชั่วโมงสอน', (mo.targets || {}).ptcond) + inp('t-classtotal', 'เป้าคลาส', (mo.targets || {}).classtotal) + '</div>' +
      '<div class="two">' + inp('bgCon', 'Con BG (ในฟอร์ม Fluke)', b.bgCon, 'text') + inp('bgSold', 'Sold BG', b.bgSold, 'text') + '</div>' +
      '<details><summary>ยอดยกมา (ปรับยอดให้ตรง)</summary><div class="hint">บวกเพิ่มจากรายงานรายวัน ใช้กับยอดที่เกิดก่อนเริ่มใช้ออฟฟิศ</div><div class="two">' +
      inp('o-con', 'Con', off.con) + inp('o-fivestar', '5ST', off.fivestar) + inp('o-ra', 'RA', off.ra) + '</div><div class="two">' + inp('o-sold', 'ยอดขาย', off.sold) + inp('o-comm', 'ค่าคอม', off.comm) + '</div><div class="two">' +
      CLASSES.map(k => inp('o-cls-' + k, k, (off.cls || {})[k])).join('') + '</div><div class="two">' + [0, 1, 2].map(i => inp('o-bf-' + i, 'BF' + (i + 1), (off.bf || [])[i])).join('') + [0, 1].map(i => inp('o-bs-' + i, 'BS' + (i + 1), (off.bs || [])[i])).join('') + '</div></details>' +
      '<div class="btns"><button class="btn y" data-r="psave">💾 บันทึกเดือนนี้</button></div></div></div>' +
      '<div class="card"><h3><span>⬇ ย้ายข้อมูลจาก Fluke Tracker</span></h3><div class="body"><div class="hint">เปิด Fluke Tracker → แท็บ สำรอง → คัดลอก แล้ววางที่นี่ (ยอดรายเดือน + ชั่วโมงลูกค้า)</div>' +
      '<textarea class="in out" id="p-import" rows="3" placeholder="วางข้อมูลสำรองที่นี่"></textarea><div class="btns"><button class="btn b" data-r="pimport">ตรวจและนำเข้า</button></div></div></div>' +
      '<details class="card"><summary>⚙️ ตั้งค่าอัตรารายได้</summary><div class="body"><div class="two">' + inp('r-pt', 'PT ต่อ ชม.', PAY.rate.pt) + inp('r-fivestar', '5ST ต่อ ชม.', PAY.rate.fivestar) + inp('r-bf3', 'BF3 ต่อ ชม.', PAY.rate.bf3) + '</div>' +
      '<div class="two">' + inp('r-classTarget', 'คลาสขั้นต่ำ', PAY.classTarget) + inp('r-classAdj', '± ต่อคลาส', PAY.classAdj) + '</div><div class="two">' +
      ['10', '20', '30', '50', '75', '100'].map(h => inp('c-' + h, 'คอม ' + h + ' ชม.', (PAY.commission || {})[h])).join('') + '</div>' +
      '<div class="btns"><button class="btn y" data-r="paysave">💾 บันทึกอัตรา</button></div></div></details>';
  }

  function readMonthForm() {
    const v = id => { const el = document.querySelector('[data-p="' + id + '"]'); return el ? el.value.trim() : ''; };
    const n = id => v(id) === '' ? undefined : Number(v(id));
    const mo = MONTHS[viewMonth] = MONTHS[viewMonth] || {};
    const tg = { ptsold: n('t-ptsold'), ptcond: n('t-ptcond'), classtotal: n('t-classtotal') };
    Object.keys(tg).forEach(k => tg[k] === undefined && delete tg[k]);
    if (Object.keys(tg).length) mo.targets = tg; else delete mo.targets;
    mo.bgCon = v('bgCon'); mo.bgSold = v('bgSold');
    const off = { con: n('o-con'), fivestar: n('o-fivestar'), ra: n('o-ra'), sold: n('o-sold'), comm: n('o-comm'),
      cls: {}, bf: [0, 1, 2].map(i => n('o-bf-' + i) || 0), bs: [0, 1].map(i => n('o-bs-' + i) || 0) };
    CLASSES.forEach(k => { const x = n('o-cls-' + k); if (x) off.cls[k] = x; });
    ['con', 'fivestar', 'ra', 'sold', 'comm'].forEach(k => { if (!off[k]) delete off[k]; });
    if (!Object.keys(off.cls).length) delete off.cls;
    if (!off.bf.some(x => x)) delete off.bf;
    if (!off.bs.some(x => x)) delete off.bs;
    if (Object.keys(off).length) mo.offset = off; else delete mo.offset;
    return saveMonths();
  }
  function readPayForm() {
    const n = id => { const el = document.querySelector('[data-p="' + id + '"]'); return el && el.value !== '' ? Number(el.value) : 0; };
    PAY.rate = { pt: n('r-pt'), fivestar: n('r-fivestar'), bf3: n('r-bf3') };
    PAY.classTarget = n('r-classTarget'); PAY.classAdj = n('r-classAdj');
    PAY.commission = {};
    ['10', '20', '30', '50', '75', '100'].forEach(h => { const x = n('c-' + h); if (x) PAY.commission[h] = x; });
    return savePay();
  }

  // ---------- import from the old Fluke Tracker backup ----------
  // returns {months:[{month, from, offset}], clients:[{name, pkgs}], text:[]}
  function planImport(raw, refList) {
    let j;
    try { j = JSON.parse(raw); } catch (e) { const m = String(raw).match(/\{[\s\S]*\}/); if (!m) throw new Error('ไม่ใช่ข้อมูลสำรองของ Fluke Tracker'); j = JSON.parse(m[0]); }
    if (!j || !j.months) throw new Error('ไม่พบยอดรายเดือนในข้อมูลนี้');
    const out = { months: [], clients: [], text: [] };
    Object.keys(j.months).sort().forEach(month => {
      const v = j.months[month] || {};
      const imp = { con: num(v.ptcond), fivestar: num(v.fivestar), ra: num(v.ra), sold: num(v.ptsold), comm: num(v.ptcomm),
        bf: [num(v.bf1), num(v.bf2), num(v.bf3)], bs: [num(v.bs1), num(v.bs2)], cls: { BP: num(v.bp), LMP: num(v.lmp), RPM: num(v.rpm), EM: num(v.em) } };
      const rep = totals(month, null, false);
      // a field the old app left at 0 was simply not tracked there: keep the office's own count
      const d = (a, b) => a ? a - b : 0;
      const offset = { con: d(imp.con, rep.con), fivestar: d(imp.fivestar, rep.fivestar), ra: d(imp.ra, rep.ra), sold: d(imp.sold, rep.sold), comm: d(imp.comm, rep.comm),
        bf: imp.bf.map((x, i) => d(x, rep.bf[i])), bs: imp.bs.map((x, i) => d(x, rep.bs[i])), cls: {} };
      CLASSES.forEach(k => { offset.cls[k] = d(imp.cls[k], rep.cls[k] || 0); });
      out.months.push({ month, offset });
      out.text.push('📈 ' + month + ': สอน ' + imp.con + ' · ขาย ' + fmt(imp.sold) + ' · คลาส ' + CLASSES.reduce((s, k) => s + imp.cls[k], 0) + (rep.days ? ' (มีรายงานในออฟฟิศแล้ว ' + rep.days + ' วัน จะไม่นับซ้ำ)' : ''));
    });
    (j.clients || []).forEach(c => {
      const pk = (c.packages || (c.hours != null ? [{ hours: c.hours, used: c.used, expiry: c.expiry }] : []))
        .map(p => ({ hours: num(p.hours), left: Math.max(0, num(p.hours) - num(p.used)), expires: p.expiry || '' }));
      if (!c.name || !pk.length) return;
      const ref = refList.find(r => r.name.trim().toLowerCase() === String(c.name).trim().toLowerCase());
      const pkgs = pk.map(p => {
        const named = ref && (ref.pkgs || []).find(x => new RegExp('\\b' + p.hours + '\\b').test(x.name));
        return { name: named ? named.name : ((c.code ? c.code + ' ' : 'แพ็กเกจ ') + p.hours), left: p.left, expires: p.expires };
      });
      out.clients.push({ name: ref ? ref.name : String(c.name).trim(), pkgs });
      out.text.push('👤 ' + (ref ? ref.name : c.name) + ': ' + pkgs.map(p => p.name + ' เหลือ ' + p.left + (p.expires ? ' (หมด ' + p.expires + ')' : '')).join(', '));
    });
    return out;
  }
  function applyImport(plan) {
    plan.months.forEach(p => { MONTHS[p.month] = MONTHS[p.month] || {}; MONTHS[p.month].offset = p.offset; });
    return saveMonths();
  }

  global.Progress = {
    init, loadReports, putDay, totals, targets, bg, income, classTotal, view, readMonthForm, readPayForm, planImport, applyImport, parseDoc,
    shiftMonth(d) { const [y, m] = viewMonth.split('-').map(Number); const x = new Date(y, m - 1 + d, 1); viewMonth = x.getFullYear() + '-' + T.pad(x.getMonth() + 1); },
    report: date => REPORTS[date],
  };
})(window);
