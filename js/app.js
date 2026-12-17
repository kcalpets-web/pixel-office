// Pixel Office app: scene animation, staff jobs, and the panel views.
(function () {
  'use strict';

  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const IO = IsoOffice, T = Thai;
  const cv = $('#cv'), g = cv.getContext('2d');
  const nm = id => Store.name(id, IO.STAFF[id].name);
  const today = () => T.iso(new Date());
  // speech endings per staff member
  const END = { secretary: 'ค่ะ', archivist: 'ครับ', notifier: 'จ้า', reporter: 'ครับ', accountant: 'ค่ะ' };

  // ================= agents =================
  const A = {};
  Object.keys(IO.STAFF).forEach(id => {
    const [x, y] = IO.DESKS[id].seat;
    A[id] = { x, y, dir: 'down', sit: true, talk: false, walking: false, path: [], busy: Promise.resolve(), back: [] };
  });

  const ROUTES = {
    secretary: { calendar: [[3.6, 3.0], [0.7, 3.0], [0.7, 3.55]], door: [[3.6, 3.0], [0.7, 3.0], [0.7, 1.7]] },
    archivist: { cabinet: [[7.9, 1.2], [7.9, 0.95]] },
    notifier: { clock: [[1.7, 5.4], [5.0, 5.4], [5.0, 2.5], [4.6, 2.5], [4.6, 0.8], [4.25, 0.8]] },
    reporter: { door: [[6.9, 3.4], [5.9, 3.4], [5.9, 1.0], [0.7, 1.0], [0.7, 1.7]], board: [[6.9, 3.4], [5.9, 3.4], [5.9, 0.8]] },
    accountant: { cooler: [[7.7, 6.45], [3.2, 6.45], [3.2, 8.7], [1.0, 8.7], [1.0, 8.4]], board: [[7.7, 6.45], [8.6, 6.45], [8.6, 3.4], [5.9, 3.4], [5.9, 0.8]] },
  };
  const SPEED = 2.4; // tiles per second

  function walk(id, pts) {
    return new Promise(res => {
      const a = A[id];
      a.sit = false; a.path = pts.map(p => p.slice()); a.done = res;
    });
  }
  function goTo(id, place) {
    const pts = ROUTES[id][place];
    A[id].back = pts.slice(0, -1).reverse().concat([IO.DESKS[id].seat]);
    return walk(id, pts);
  }
  async function goHome(id) {
    const a = A[id];
    if (!a.back.length) return;
    await walk(id, a.back);
    a.back = []; a.sit = true; a.dir = 'down';
  }
  // run a job for one staff member: walk there, do it, walk back (one job at a time each)
  function job(id, place, fn) {
    const a = A[id];
    a.jobs = (a.jobs || 0) + 1;
    const run = a.busy.then(async () => {
      if (place) await goTo(id, place);
      try { return await fn(); } finally { if (place) await goHome(id); a.jobs--; }
    });
    a.busy = run.catch(() => {});
    return run;
  }

  function step(dt) {
    Object.values(A).forEach(a => {
      if (!a.path.length) { a.walking = false; return; }
      const [tx, ty] = a.path[0];
      const dx = tx - a.x, dy = ty - a.y, dist = Math.hypot(dx, dy), mv = SPEED * dt;
      a.walking = true;
      a.dir = (dx + dy) >= 0 ? 'down' : 'up';
      if (dist <= mv) {
        a.x = tx; a.y = ty; a.path.shift();
        if (!a.path.length) {
          a.walking = false; a.dir = 'up';
          const d = a.done; a.done = null; if (d) d();
        }
      } else { a.x += dx / dist * mv; a.y += dy / dist * mv; }
    });
  }

  // ================= scene =================
  let last = performance.now(), acc = 0, camY = 0;
  const tagsEl = $('#tags');
  const tagEls = {};
  Object.keys(IO.STAFF).forEach(id => {
    const el = document.createElement('div');
    el.className = 'tag'; tagsEl.appendChild(el); tagEls[id] = el;
  });
  let speaker = '';

  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now; acc += dt;
    step(dt);
    if (acc >= 1 / 24) {               // pixel animation doesn't need 60fps
      acc = 0;
      IO.drawScene(g, { t: now, now: new Date(), agents: A, kpi: Report.kpi ? Report.kpi() : null });
      Object.keys(A).forEach(id => {
        const [x, y] = IO.headPos(id, A[id]);
        const el = tagEls[id];
        el.style.left = (x / IO.W * 100) + '%';
        el.style.top = (y / IO.H * 100) + '%';
        const n = nm(id);
        if (el.textContent !== n) el.textContent = n;
        el.classList.toggle('on', speaker === id);
      });
      // strip mode: pan the room so the speaker stays in view
      const sc = $('#scene'), st = $('#stage');
      if (sc.classList.contains('strip')) {
        const full = cv.clientHeight, view = sc.clientHeight;
        const who = A[speaker] ? speaker : 'secretary';
        const [, hy] = IO.headPos(who, A[who]);
        const want = Math.max(0, Math.min(full - view, hy / IO.H * full - view * 0.25));
        camY += (want - camY) * 0.2;
        st.style.transform = 'translateY(' + (-Math.round(camY)) + 'px)';
      } else if (camY) { camY = 0; st.style.transform = ''; }
    }
    requestAnimationFrame(frame);
  }

  function tickClock() {
    const d = new Date();
    $('#clock').textContent = T.DOW[d.getDay()] + ' ' + d.getDate() + ' ' + T.MON[d.getMonth()] + ' · ' + T.pad(d.getHours()) + ':' + T.pad(d.getMinutes());
    $('#cloud').textContent = GCal.connected() ? '☁ Google' : '';
  }

  // taps on the scene
  function scenePoint(ev) {
    const r = cv.getBoundingClientRect();
    return [(ev.clientX - r.left) / r.width * IO.W, (ev.clientY - r.top) / r.height * IO.H];
  }
  function hitAgent(x, y) {
    return Object.keys(A).find(id => {
      const [hx, hy] = IO.headPos(id, A[id]);
      return x > hx - 10 && x < hx + 10 && y > hy && y < hy + 30;
    });
  }
  function hitObject(x, y) {
    return Object.keys(IO.HOT).find(k => { const b = IO.HOT[k]; return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h; });
  }
  let pressT = null, longFired = false;
  cv.addEventListener('pointerdown', ev => {
    longFired = false;
    const [x, y] = scenePoint(ev), id = hitAgent(x, y);
    if (id) pressT = setTimeout(() => { longFired = true; show('settings', { rename: id }); }, 550);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(t => cv.addEventListener(t, () => clearTimeout(pressT)));
  cv.addEventListener('click', ev => {
    if (longFired) return;
    if ($('#scene').classList.contains('strip')) return show('today');
    const [x, y] = scenePoint(ev);
    const id = hitAgent(x, y);
    if (id === 'secretary') return show('add');
    if (id === 'archivist') return show('backup');
    if (id === 'notifier') { show('today'); return summary(); }
    if (id === 'accountant') { show('money'); return say('accountant', 'จดรายจ่ายได้เลยค่ะ 💰'); }
    if (id === 'reporter') { Report.open('today'); show('report'); return say('reporter', 'เช็กอินงานวันนี้ได้เลยครับ แตะชื่อลูกค้าหรือคลาสที่สอน 📊'); }
    const o = hitObject(x, y);
    if (o === 'calendar') return show('month');
    if (o === 'cabinet') return show('backup');
    if (o === 'board') { Report.open('goal'); show('report'); return say('reporter', 'กระดานเป้าเดือนนี้ครับ 📈'); }
    if (o === 'clock') return show('remind');
    if (o === 'door') return show('settings');
    if (o === 'window') return say('notifier', 'อากาศดีนะวันนี้ พักสายตาบ้างนะ' + END.notifier + ' 🌤️');
  });

  // ================= bubble =================
  let sayToken = 0;
  function say(id, html, buttons) {
    const my = ++sayToken;
    lastTalk = Date.now();
    speaker = id;
    const who = $('#who');
    who.className = 'who ' + id;
    who.textContent = { secretary: '👩‍💼 ', archivist: '🤓 ', notifier: '🧡 ', reporter: '📊 ', accountant: '💰 ' }[id] + nm(id) + ' · ' + IO.STAFF[id].role;
    $('#say').innerHTML = html;
    // a bottom sheet is open: mirror the message on top of it so it is not hidden
    const sh = document.querySelector('#rsheet.open .sheet');
    if (sh) {
      let t = document.getElementById('toast');
      if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }
      t.innerHTML = $('#say').innerHTML; t.className = 'show ' + id;
      clearTimeout(t._h); t._h = setTimeout(() => { t.className = ''; }, 5000);
      t.onclick = () => { t.className = ''; };
    }
    Object.values(A).forEach(a => { a.talk = false; });
    A[id].talk = true;
    const plain = $('#say').textContent.length;
    setTimeout(() => { if (my === sayToken) A[id].talk = false; }, Math.min(4000, 600 + plain * 45));
    const ask = $('#ask');
    ask.innerHTML = '';
    requestAnimationFrame(refit);
    if (!buttons || !buttons.length) return Promise.resolve(null);
    return new Promise(res => {
      buttons.forEach(b => {
        const el = document.createElement('button');
        el.className = 'btn ' + (b.c || ''); el.textContent = b.t;
        el.onclick = () => { if (my !== sayToken) return; ask.innerHTML = ''; requestAnimationFrame(refit); res(b.v); };
        ask.appendChild(el);
      });
      requestAnimationFrame(refit);
    });
  }
  const YES = [{ t: '✔ ยืนยัน', c: 'y', v: 'yes' }, { t: '✖ ยกเลิก', c: 'n', v: 'no' }];
  const auto = () => Store.data.settings.auto !== false;
  const APPVER = '1.0.0';   // staff act first, report after

  // ================= Google helpers =================
  let remote = [];   // events read from Google (not created by this app)
  async function pullGoogle() {
    if (!GCal.connected()) { remote = []; return; }
    try {
      const from = T.iso(T.addDays(new Date(), -40)), to = T.iso(T.addDays(new Date(), 70));
      const items = await GCal.list(from, to);
      const mine = new Set(Store.data.events.map(e => e.gid).filter(Boolean));
      remote = items.filter(it => !it.poId && !mine.has(it.gid) && it.gid !== Store.data.gcal.morningId && !(it.recurring && it.title.includes('Pixel Office')));
    } catch (e) { remote = []; }
  }
  async function needGoogle(id) {
    if (GCal.connected()) return true;
    if (!Store.data.settings.clientId) {
      await say(id, 'ยังไม่ได้ตั้งค่า Google Calendar ' + END[id] + ' ไปที่ 🚪 ตั้งค่า เพื่อใส่ Client ID ก่อนนะ' + END[id], [{ t: 'ไปตั้งค่า', c: 'b', v: 1 }]);
      show('settings'); return false;
    }
    const v = await say(id, 'ต้องเชื่อม Google ก่อน' + END[id] + ' กดปุ่มด้านล่างเพื่อล็อกอินนะ' + END[id], [{ t: '🔑 เชื่อม Google', c: 'b', v: 'go' }, { t: 'ไว้ก่อน', v: 'no' }]);
    if (v !== 'go') return false;
    return connectGoogle(id);
  }
  async function connectGoogle(id = 'secretary') {
    try {
      await GCal.connect(Store.data.settings.clientId);
      try { Store.data.gcal.email = await GCal.whoami(); Store.save(); } catch (e) { /* optional */ }
      await pullGoogle();
      tickClock();
      say(id, 'เชื่อม Google Calendar แล้ว' + END[id] + ' ✨');
      return true;
    } catch (e) {
      say(id, 'เชื่อม Google ไม่สำเร็จ' + END[id] + ' 😢<br><small>' + esc(e.message) + '</small>');
      return false;
    }
  }

  // ================= event flows =================
  function describe(e) {
    return (e.kind === 'due' ? '⏰ เดดไลน์ ' : '📅 ') + '<b>' + esc(e.title) + '</b><br>' +
      '🗓️ ' + T.rel(e.date) + (T.rel(e.date) !== T.nice(e.date) ? ' (' + T.nice(e.date) + ')' : '') + (e.time ? ' เวลา ' + e.time : ' (ทั้งวัน)') +
      (e.remind && e.remind.length ? '<br>🔔 เตือนก่อน ' + e.remind.map(T.remindLabel).join(', ') : '<br>🔕 ไม่ตั้งเตือน') +
      (e.note ? '<br>📝 ' + esc(e.note) : '');
  }

  function saveFlow(draft) {
    return job('secretary', 'calendar', async () => {
      const isEdit = !!draft.id;
      const google = GCal.connected();
      const v = auto() ? 'yes' : await say('secretary', (isEdit ? 'ขอแก้รายการนี้นะคะ' : 'ขอลงรายการนี้นะคะ') +
        (google ? ' (ลง Google Calendar ด้วย)' : ' (เก็บในเครื่อง)') + '<br>' + describe(draft),
        [{ t: '✔ ยืนยัน', c: 'y', v: 'yes' }, { t: '✏ แก้', v: 'edit' }, { t: '✖ ยกเลิก', c: 'n', v: 'no' }]);
      if (v === 'edit') { show('add', draft); return say('secretary', 'แก้ได้เลยค่ะ แล้วกดส่งมาใหม่นะคะ'); }
      if (v !== 'yes') { show('today'); return say('secretary', 'ยกเลิกแล้วค่ะ'); }
      const e = isEdit ? Store.update(draft.id, draft) : Store.add(draft);
      let msg = 'บันทึกแล้วค่ะ ✨';
      if (google) {
        try {
          const r = await GCal.save(e);
          if (r && r.id) Store.update(e.id, { gid: r.id });
          msg = 'ลง Google Calendar แล้วค่ะ ✨ เดี๋ยวมือถือจะเด้งเตือนตามเวลานะคะ';
        } catch (err) { msg = 'บันทึกในเครื่องแล้ว แต่ลง Google ไม่สำเร็จค่ะ<br><small>' + esc(err.message) + '</small>'; }
      }
      show('today');
      say('secretary', msg);
    });
  }

  function deleteFlow(id) {
    const e = Store.find(id); if (!e) return;
    return job('secretary', 'calendar', async () => {
      const v = await say('secretary', 'ลบรายการนี้ไหมคะ' + (e.gid && GCal.connected() ? ' (ลบจาก Google Calendar ด้วย)' : '') + '<br>' + describe(e), YES);
      if (v !== 'yes') return say('secretary', 'ไม่ลบค่ะ');
      if (e.gid && GCal.connected()) {
        try { await GCal.remove(e.gid); } catch (err) { /* keep going: local delete still wanted */ }
      }
      Store.remove(id); refresh();
      say('secretary', 'ลบแล้วค่ะ 🗑️');
    });
  }

  async function syncAll() {
    if (!(await needGoogle('secretary'))) return;
    const pending = Store.data.events.filter(e => !e.gid && e.date >= today());
    if (!pending.length) return say('secretary', 'ทุกรายการลง Google ครบแล้วค่ะ ✅');
    return job('secretary', 'calendar', async () => {
      const v = auto() ? 'yes' : await say('secretary', 'มี <b>' + pending.length + '</b> รายการที่ยังไม่ได้ลง Google ค่ะ<br>' +
        pending.slice(0, 5).map(e => '• ' + esc(e.title) + ' (' + T.rel(e.date) + ')').join('<br>') + (pending.length > 5 ? '<br>…' : '') + '<br>ลงทั้งหมดเลยไหมคะ?', YES);
      if (v !== 'yes') return say('secretary', 'ไว้ก่อนค่ะ');
      let ok = 0;
      for (const e of pending) {
        try { const r = await GCal.save(e); if (r && r.id) { Store.update(e.id, { gid: r.id }); ok++; } } catch (err) { /* count only */ }
      }
      refresh();
      say('secretary', 'ลงแล้ว ' + ok + '/' + pending.length + ' รายการค่ะ ✨');
    });
  }

  // ================= summary (notifier) =================
  function counts() {
    const t = today();
    const ev = Store.events();
    return {
      today: ev.filter(e => e.date === t).concat(remote.filter(r => r.date === t)),
      late: ev.filter(e => e.kind === 'due' && !e.done && e.date < t),
      soonDue: ev.filter(e => e.kind === 'due' && !e.done && e.date > t && e.date <= T.iso(T.addDays(new Date(), 3))),
    };
  }
  function summary() {
    const c = counts();
    const h = new Date().getHours();
    const hi = h < 5 ? 'ดึกแล้วนะ พักผ่อนบ้าง' : h < 11 ? 'อรุณสวัสดิ์' : h < 17 ? 'สวัสดีตอนบ่าย' : h < 21 ? 'สวัสดีตอนเย็น' : 'สวัสดีตอนค่ำ';
    let s = hi + 'จ้า ' + (h < 5 || h >= 19 ? '🌙' : '☀️') + ' ';
    s += c.today.length ? 'วันนี้มี <b>' + c.today.length + '</b> รายการ' : 'วันนี้ว่าง ไม่มีนัดเลย';
    if (c.late.length) s += '<br>⚠️ เลยกำหนด <b>' + c.late.length + '</b> งาน';
    if (c.soonDue.length) s += '<br>⏰ เดดไลน์ใน 3 วัน <b>' + c.soonDue.length + '</b> งาน';
    const ca = Report.alerts ? Report.alerts() : [];
    if (ca.length) s += '<br>⚠️ ลูกค้าชั่วโมง/แพ็กเกจใกล้หมด <b>' + ca.length + '</b> คน (ดูที่ 📊 → 📈 เป้า)';
    const cl = checkConflicts();
    if (cl.length) s += '<br>⚠️ ' + nm('secretary') + 'เจอนัดชน/นอกกะ <b>' + cl.length + '</b> รายการ (แท็บ ⚠️ เช็ก)';
    if (autoSnapped) s += '<br>🗄️ ' + nm('archivist') + 'สำรองข้อมูลประจำสัปดาห์ให้แล้ว';
    const lb = Store.data.lastBackup;
    if (Store.data.events.length && (!lb || (Date.now() - new Date(lb)) > 7 * 864e5)) s += '<br>🗄️ ไม่ได้สำรองมา' + (lb ? 'เกิน 7 วันแล้ว' : 'เลย') + ' ให้' + nm('archivist') + 'เก็บแฟ้มไหม?';
    return say('notifier', s);
  }

  // ================= Excel (archivist) =================
  const COLS = ['วันที่', 'เวลา', 'ประเภท', 'หัวข้อ', 'รายละเอียด', 'เตือนล่วงหน้า', 'เตือน(นาที)', 'สถานะ', 'Google', 'id'];
  function exportXlsx() {
    return job('archivist', 'cabinet', async () => {
      if (!window.XLSX) return say('archivist', 'ยังโหลดตัวทำ Excel ไม่เสร็จครับ ลองใหม่อีกทีนะครับ');
      await say('archivist', 'กำลังจัดแฟ้มลง Excel ครับ… 📁');
      await new Promise(r => setTimeout(r, 900));
      const ev = Store.events();
      const rows = ev.map(e => ({
        'วันที่': e.date, 'เวลา': e.time, 'ประเภท': e.kind === 'due' ? 'เดดไลน์' : 'นัดหมาย', 'หัวข้อ': e.title,
        'รายละเอียด': e.note, 'เตือนล่วงหน้า': (e.remind || []).map(T.remindLabel).join(', '), 'เตือน(นาที)': (e.remind || []).join(','),
        'สถานะ': e.done ? 'เสร็จแล้ว' : '', 'Google': e.gid ? 'ลงแล้ว' : '', 'id': e.id,
      }));
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(rows, { header: COLS });
      ws['!cols'] = [12, 7, 9, 30, 30, 18, 10, 10, 8, 14].map(w => ({ wch: w }));
      XLSX.utils.book_append_sheet(wb, ws, 'นัดและเดดไลน์');
      const sum = XLSX.utils.aoa_to_sheet([
        ['สำรองเมื่อ', new Date().toLocaleString('th-TH')],
        ['ทั้งหมด', ev.length],
        ['นัดหมาย', ev.filter(e => e.kind === 'meet').length],
        ['เดดไลน์', ev.filter(e => e.kind === 'due').length],
        ['เดดไลน์ที่เสร็จแล้ว', ev.filter(e => e.kind === 'due' && e.done).length],
      ]);
      sum['!cols'] = [{ wch: 20 }, { wch: 24 }];
      XLSX.utils.book_append_sheet(wb, sum, 'สรุป');
      const cr = Report.clientRows();
      const mr = Money.sheetRows();
      if (mr.length) { const ms = XLSX.utils.json_to_sheet(mr); ms['!cols'] = [{ wch: 12 }, { wch: 12 }, { wch: 24 }, { wch: 10 }]; XLSX.utils.book_append_sheet(wb, ms, 'รายจ่าย'); }
      if (cr.length) { const cs = XLSX.utils.json_to_sheet(cr); cs['!cols'] = [{ wch: 18 }, { wch: 14 }, { wch: 10 }, { wch: 12 }]; XLSX.utils.book_append_sheet(wb, cs, 'ลูกค้า'); }
      const name = 'pixel-office-backup-' + today() + '.xlsx';
      if (Platform.dl) {
        try { await Platform.dl.save({ filename: name, data: new Blob([XLSX.write(wb, { type: 'array', bookType: 'xlsx' })]) }); }
        catch (e) { return say('archivist', 'ยังไม่ได้บันทึกไฟล์ครับ' + (e && e.code === 'declined' ? ' (กดยกเลิกไว้)' : '') ); }
      } else XLSX.writeFile(wb, name);
      Store.data.lastBackup = new Date().toISOString(); Store.save();
      refresh();
      say('archivist', 'เก็บแฟ้มเรียบร้อยครับ ✅<br><small>' + name + ' · ' + ev.length + ' รายการ</small>');
    });
  }

  function normDate(v) {
    if (v == null || v === '') return '';
    if (typeof v === 'number') { const d = XLSX.SSF.parse_date_code(v); return d ? d.y + '-' + T.pad(d.m) + '-' + T.pad(d.d) : ''; }
    if (v instanceof Date) return T.iso(v);
    const s = String(v).trim();
    let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return m[1] + '-' + T.pad(m[2]) + '-' + T.pad(m[3]);
    m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/);
    if (m) { let y = Number(m[3]); if (y < 100) y += 2000; if (y > 2400) y -= 543; return y + '-' + T.pad(m[2]) + '-' + T.pad(m[1]); }
    return '';
  }
  function normTime(v) {
    if (v == null || v === '') return '';
    if (typeof v === 'number') { const mins = Math.round((v % 1) * 1440); return T.pad(Math.floor(mins / 60)) + ':' + T.pad(mins % 60); }
    const m = String(v).match(/(\d{1,2})[:.](\d{2})/);
    return m ? T.pad(m[1]) + ':' + m[2] : '';
  }

  function importXlsx(file) {
    return job('archivist', 'cabinet', async () => {
      try {
        const wb = XLSX.read(await file.arrayBuffer());
        const ws = wb.Sheets['นัดและเดดไลน์'] || wb.Sheets[wb.SheetNames[0]];
        const raw = XLSX.utils.sheet_to_json(ws, { defval: '' });
        const rows = raw.map(r => ({
          id: String(r.id || '').trim() || undefined,
          date: normDate(r['วันที่']), time: normTime(r['เวลา']),
          kind: /เดด|due/i.test(r['ประเภท']) ? 'due' : 'meet',
          title: String(r['หัวข้อ'] || '').trim(), note: String(r['รายละเอียด'] || ''),
          remind: String(r['เตือน(นาที)'] || '').split(',').map(Number).filter(n => !isNaN(n) && String(n) !== ''),
          done: /เสร็จ/.test(r['สถานะ']),
        })).filter(r => r.title && r.date);
        rows.forEach(r => { if (!r.id) delete r.id; });
        if (!rows.length) return say('archivist', 'ไม่พบรายการในไฟล์นี้ครับ 🤔<br><small>ต้องมีคอลัมน์ วันที่ และ หัวข้อ</small>');
        const v = await say('archivist', 'เจอ <b>' + rows.length + '</b> รายการในไฟล์ <small>' + esc(file.name) + '</small><br>รายการที่ซ้ำจะอัปเดตทับ ที่ไม่ซ้ำจะเพิ่มใหม่ นำเข้าเลยไหมครับ?', YES);
        if (v !== 'yes') return say('archivist', 'ไม่นำเข้าครับ');
        const r = Store.merge(rows);
        refresh();
        say('archivist', 'นำเข้าเรียบร้อยครับ ✅ เพิ่มใหม่ ' + r.added + ' · อัปเดต ' + r.changed);
      } catch (e) { say('archivist', 'อ่านไฟล์ไม่ได้ครับ 😢<br><small>' + esc(e.message) + '</small>'); }
    });
  }
  $('#file').addEventListener('change', ev => { const f = ev.target.files[0]; ev.target.value = ''; if (f) importXlsx(f); });

  // ================= views =================
  let current = 'today', currentArg = null;
  let monthCursor = new Date(); monthCursor.setDate(1);
  let selDay = today();

  function row(e, remoteItem) {
    const t = today();
    const late = !remoteItem && e.kind === 'due' && !e.done && e.date < t;
    const cls = 'row' + (e.done ? ' done' : '') + (late ? ' late' : '');
    const chip = remoteItem ? '<span class="chip">☁ Google</span>' : e.kind === 'due' ? '<span class="chip due">เดดไลน์</span>' : '';
    const sub = remoteItem ? T.rel(e.date) : T.rel(e.date) + (e.remind && e.remind.length ? ' · 🔔' + e.remind.map(T.remindLabel).join(',') : '') + (e.gid ? ' · ☁' : ' · 📱');
    const acts = remoteItem ? '' :
      (e.kind === 'due' ? '<button class="ic" data-act="done" data-id="' + e.id + '" title="เสร็จ">' + (e.done ? '☑️' : '⬜') + '</button>' : '') +
      '<button class="ic" data-act="edit" data-id="' + e.id + '" title="แก้">✏️</button>' +
      '<button class="ic" data-act="del" data-id="' + e.id + '" title="ลบ">🗑️</button>';
    return '<div class="' + cls + '"><div class="t">' + (e.time || 'ทั้งวัน') + '</div><div class="x"><span>' + esc(e.title) + '</span>' + chip + '<small>' + sub + '</small></div>' + acts + '</div>';
  }
  const listCard = (title, items, right = '') => '<div class="card"><h3><span>' + title + '</span>' + right + '</h3>' +
    (items.length ? items.join('') : '<div class="empty">ไม่มีรายการ</div>') + '</div>';

  const V = {};

  V.today = () => {
    const t = today(), wk = T.iso(T.addDays(new Date(), 7));
    const ev = Store.events();
    const late = ev.filter(e => e.kind === 'due' && !e.done && e.date < t);
    const tod = ev.filter(e => e.date === t).map(e => [e, 0]).concat(remote.filter(r => r.date === t).map(r => [r, 1]))
      .sort((a, b) => (a[0].time || '99').localeCompare(b[0].time || '99'));
    const next = ev.filter(e => e.date > t && e.date <= wk).map(e => [e, 0]).concat(remote.filter(r => r.date > t && r.date <= wk).map(r => [r, 1]))
      .sort((a, b) => (a[0].date + (a[0].time || '99')).localeCompare(b[0].date + (b[0].time || '99')));
    const pending = ev.filter(e => !e.gid && e.date >= t).length;
    const clash = checkConflicts();
    const tabs = [['tod', '📋 วันนี้ ' + tod.length], ['next', '🗓️ 7 วัน ' + next.length]].concat(late.length ? [['late', '⏰ เลย ' + late.length]] : []).concat(clash.length ? [['clash', '⚠️ เช็ก ' + clash.length]] : []);
    let tab = UI.get('today', 'tod'); if ((tab === 'late' && !late.length) || (tab === 'clash' && !clash.length)) tab = 'tod';
    const rows = tab === 'clash' ? clash.map(x => '<div class="row"><div class="x">' + x + '</div></div>') : tab === 'late' ? late.map(e => row(e)) : (tab === 'next' ? next : tod).map(([e, r]) => row(e, r));
    return '<div class="card fill">' + UI.tabs('today', tabs, tab) + UI.list('today-' + tab, rows) + '</div>' +
      (pending && Store.data.settings.clientId ? '<button class="btn b" data-act="sync" style="width:100%">☁ ลงรายการที่ค้าง (' + pending + ') ใน Google</button>' : '');
  };

  const REMINDS = [[0, 'ตรงเวลา'], [10, '10 นาที'], [60, '1 ชม.'], [1440, '1 วัน'], [10080, '1 สัปดาห์']];
  V.add = (draft) => {
    const d = Object.assign({ title: '', kind: 'meet', date: selDay >= today() ? selDay : today(), time: '', note: '', remind: Store.data.settings.remind.slice() }, draft || {});
    return '<div class="card"><div class="body compact">' +
      (d.id ? '' : '<div class="two"><input class="in" id="q" placeholder="พิมพ์สั้นๆ เช่น พรุ่งนี้ บ่าย 2 ประชุม" style="flex:3"><button class="btn" data-act="parse" style="flex:1">✨ กรอก</button></div>') +
      '<label class="f">หัวข้อ</label><input class="in" id="f-title" value="' + esc(d.title) + '" maxlength="120">' +
      '<label class="f">ประเภท</label><div class="seg" id="f-kind"><button data-k="meet" class="' + (d.kind === 'meet' ? 'on' : '') + '">📅 นัดหมาย</button><button data-k="due" class="' + (d.kind === 'due' ? 'on' : '') + '">⏰ เดดไลน์</button></div>' +
      '<div class="two"><div><label class="f">วันที่</label><input class="in" type="date" id="f-date" value="' + d.date + '"></div>' +
      '<div><label class="f">เวลา (เว้นว่าง = ทั้งวัน)</label><input class="in" type="time" id="f-time" value="' + d.time + '"></div></div>' +
      '<details class="fold"><summary>⚙️ เตือนล่วงหน้า · รายละเอียด</summary><label class="f">เตือนล่วงหน้า</label><div class="seg" id="f-rem">' +
      REMINDS.map(([m, l]) => '<button data-m="' + m + '" class="' + (d.remind.includes(m) ? 'on' : '') + '">' + l + '</button>').join('') + '</div>' +
      '<label class="f">รายละเอียด</label><input class="in" id="f-note" maxlength="500" value="' + esc(d.note) + '"></details>' +
      '<div class="btns"><button class="btn y" data-act="submit">📨 ส่งให้' + esc(nm('secretary')) + '</button>' + (d.id ? '<button class="btn" data-act="cancel">ยกเลิก</button>' : '') + '</div>' +
      '<input type="hidden" id="f-id" value="' + (d.id || '') + '"></div></div>';
  };

  V.month = () => {
    const y = monthCursor.getFullYear(), m = monthCursor.getMonth();
    const first = new Date(y, m, 1), start = T.addDays(first, -first.getDay());
    const ev = Store.events(), t = today();
    const byDay = {};
    ev.concat(remote).forEach(e => { (byDay[e.date] = byDay[e.date] || []).push(e); });
    let cells = T.DOW.map(d => '<div class="h">' + d + '</div>').join('');
    for (let i = 0; i < 42; i++) {
      const dt = T.addDays(start, i), s = T.iso(dt), items = byDay[s] || [];
      if (i >= 35 && dt.getMonth() !== m) break;
      const dots = items.slice(0, 3).map(e => '<i class="' + (e.kind === 'due' ? 'due' : '') + '"></i>').join('');
      cells += '<div class="d' + (dt.getMonth() !== m ? ' o' : '') + (s === t ? ' today' : '') + (s === selDay ? ' sel' : '') + '" data-day="' + s + '">' + dt.getDate() + '<div class="dots">' + dots + '</div></div>';
    }
    const list = (byDay[selDay] || []).slice().sort((a, b) => (a.time || '99').localeCompare(b.time || '99')).map(e => row(e, !e.id));
    return '<div class="card"><h3><button class="ic" data-act="prev">◀</button><span>' + T.MON_FULL[m] + ' ' + (y + 543) + '</span><button class="ic" data-act="next">▶</button></h3><div class="month">' + cells + '</div></div>' +
      '<div class="card fill"><h3><span>🗓️ ' + T.rel(selDay) + (T.rel(selDay) !== T.nice(selDay) ? ' · ' + T.nice(selDay) : '') + '</span><button class="ic" data-act="addday" title="เพิ่ม">➕</button></h3>' + UI.list('day', list) + '</div>';
  };

  V.backup = () => {
    const lb = Store.data.lastBackup;
    return '<div class="card"><h3><span>🗄️ ตู้เอกสารของ' + esc(nm('archivist')) + '</span></h3><div class="body">' +
      '<div>มีทั้งหมด <b>' + Store.data.events.length + '</b> รายการ</div>' +
      '<div class="hint">สำรองล่าสุด: ' + (lb ? new Date(lb).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }) : 'ยังไม่เคย') + '</div>' +
      '<div class="btns"><button class="btn y" data-act="export">⬇ ดาวน์โหลด Excel</button><button class="btn" data-act="import">⬆ นำเข้า Excel</button></div>' +
      '<div class="hint">ไฟล์ .xlsx เปิดได้ทั้ง Excel และ Google Sheets · แก้ในไฟล์แล้วนำเข้ากลับได้ (อย่าลบคอลัมน์ id)</div></div></div>' +
      (Platform.db ? '<div class="card fill"><h3><span>🗂️ สำเนาอัตโนมัติ (ทุกสัปดาห์)</span></h3>' +
        UI.list('snaps', snapIds.slice().reverse().map(id => '<div class="row"><div class="x"><span>' + T.nice(id) + '</span><small>' + T.rel(id) + '</small></div><button class="btn sm" data-act="restore" data-id="' + id + '">↩️ กู้คืน</button></div>'), 'ยังไม่มีสำเนา') + '</div>' : '');
  };

  V.remind = () => {
    const s = Store.data.settings, gc = Store.data.gcal;
    return '<div class="card"><h3><span>🔔 โต๊ะของ' + esc(nm('notifier')) + '</span></h3><div class="body">' +
      '<label class="f">☀️ เวลาสรุปงานทุกเช้า</label><div class="two"><input class="in" type="time" id="r-morning" value="' + s.morning + '"><button class="btn b" data-act="morning">' + (gc.morningId ? 'อัปเดตใน Google' : 'ตั้งใน Google') + '</button></div>' +
      '<div class="hint">' + (gc.morningId ? '✅ ตั้งแล้ว: Google Calendar จะเด้งเตือนทุกวันเวลานี้' : 'ยังไม่ได้ตั้ง · Google Calendar จะสร้างนัดซ้ำทุกวัน และเด้งเตือนบนมือถือ') + '</div>' +
      '<label class="f">เตือนล่วงหน้า (ค่าเริ่มต้นของรายการใหม่)</label><div class="seg" id="r-rem">' +
      REMINDS.map(([m, l]) => '<button data-m="' + m + '" class="' + (s.remind.includes(m) ? 'on' : '') + '">' + l + '</button>').join('') + '</div>' +
      '<div class="btns"><button class="btn" data-act="summary">💬 ให้' + esc(nm('notifier')) + 'สรุปงานตอนนี้</button></div>' +
      '<div class="hint">ต้องมีแอป Google Calendar ในมือถือ และเปิดการแจ้งเตือนไว้ จึงจะเด้งเตือนตรงเวลา</div></div></div>';
  };

  V.settings = (arg) => {
    const s = Store.data.settings, gc = Store.data.gcal, on = GCal.connected();
    const gcard = GCal.viaClaude
      ? '<div class="card"><h3><span>☁ Google Calendar</span><span>🟢</span></h3><div class="body"><div>เชื่อมผ่าน connector ของ Claude แล้ว ไม่ต้องตั้งค่าเพิ่ม</div><div class="btns"><button class="btn" data-act="gpull">🔄 ดึงข้อมูล</button></div><div class="hint">ถ้าเรียกไม่ได้ ให้ตรวจ claude.ai → Settings → Connectors และเมนูสิทธิ์ของหน้านี้</div></div></div>'
      : null;
    const tab = arg && arg.rename ? 'names' : UI.get('set', 'g');
    const head = UI.tabs('set', [['g', '☁ Google'], ['names', '👥 ชื่อ'], ['data', '🧹 ข้อมูล']], tab);
    if (tab !== 'g') return head + V.settingsRest(arg, tab);
    if (gcard) return head + gcard;
    return head + gcardWeb();
  };
  const gcardWeb = () => {
    const s = Store.data.settings, gc = Store.data.gcal, on = GCal.connected();
    return '<div class="card"><h3><span>☁ Google Calendar</span><span>' + (on ? '🟢' : '⚪') + '</span></h3><div class="body">' +
      (on ? '<div>เชื่อมแล้ว' + (gc.email ? ': <b>' + esc(gc.email) + '</b>' : '') + '</div>' : '<div>ยังไม่ได้เชื่อม</div>') +
      '<label class="f">OAuth Client ID</label><input class="in" id="s-cid" value="' + esc(s.clientId) + '" placeholder="xxxx.apps.googleusercontent.com" autocomplete="off">' +
      '<div class="btns">' + (on ? '<button class="btn" data-act="gpull">🔄 ดึงข้อมูล</button><button class="btn n" data-act="gout">ออกจากระบบ</button>' : '<button class="btn b" data-act="gin">🔑 เชื่อม Google</button>') + '</div>' +
      '<div class="hint">ทำ Client ID ครั้งเดียว ดูวิธีใน SETUP-GOOGLE.md · แอปขอสิทธิ์แค่ "จัดการนัดในปฏิทิน" · ต้องกดเชื่อมใหม่ทุกครั้งที่เปิดแอป</div></div></div>';
  };
  V.settingsRest = (arg, tab) => {
    if (tab === 'data') return '<div class="card"><h3><span>🔐 สิทธิ์ของออฟฟิศ</span></h3><div class="body"><div id="perm-state" class="hint">กำลังตรวจ…</div>' +
      '<div class="btns"><button class="btn b sm" data-act="perm-ask">🔓 ขออนุญาตทั้งหมด</button><button class="btn sm" data-act="perm-panel">⚙️ เมนูสิทธิ์</button><button class="btn sm" data-act="db-test">🧪 ทดสอบบันทึก</button></div></div></div>' +
      '<div class="card"><h3><span>📦 ย้าย/สำรองข้อมูลทั้งหมด</span></h3><div class="body"><div class="btns"><button class="btn y sm" data-act="full-export">⬇ สำรองทั้งหมด (.json)</button><button class="btn sm" data-act="full-import">⬆ นำเข้า (.json)</button></div>' +
      '<div class="hint">ใช้ย้ายข้อมูลข้ามเครื่องหรือเก็บสำรอง · การนำเข้าจะแทนที่ข้อมูลเดิมในเครื่องนี้</div></div></div>' +
      '<div class="card"><div class="body"><div class="hint">เวอร์ชัน ' + APPVER + ' · ' + (Platform.mode === 'claude' ? '☁ claude.ai (ฐานข้อมูล' + (Platform.db ? 'พร้อม' : 'ใช้ไม่ได้') + ')' : '📱 เว็บ (เก็บในเครื่อง)') + '</div><label class="f"><input type="checkbox" id="s-auto"' + (auto() ? ' checked' : '') + '> 🤖 ให้พนักงานทำเองเลย แล้วแจ้งทีหลัง (ไม่ถามยืนยันก่อน ยกเว้นการลบ)</label></div></div>' + V.backup() + '<div class="card"><h3><span>🧹 ล้างข้อมูล</span></h3><div class="body"><div class="hint">สำรองเป็น Excel ก่อนล้างนะ</div>' +
      '<div class="btns"><button class="btn n" data-act="reset">ล้างข้อมูลทั้งหมด</button></div></div></div>';
    return '' +
      '<div class="card"><div class="body compact">' +
      Object.keys(IO.STAFF).map(id => '<label class="f">' + IO.STAFF[id].role + '</label><input class="in" data-name="' + id + '" value="' + esc(nm(id)) + '" maxlength="16"' + (arg && arg.rename === id ? ' autofocus' : '') + '>').join('') +
      '<div class="btns"><button class="btn y" data-act="names">💾 บันทึกชื่อ</button></div></div></div>';
  };

  V.money = () => Money.view();
  V.report = () => Report.view();
  V.clients = () => Report.clientsView();

  function show(v, arg) {
    current = v; currentArg = arg;
    const main = v === 'report' && ['goal', 'clients'].includes(Report.tab) ? Report.tab : v;
    const inNav = ['today', 'report', 'money'].includes(main);
    document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.v === main || (!inNav && b.dataset.v === 'more')));
    document.querySelectorAll('#drawer button').forEach(b => b.classList.toggle('on', b.dataset.v === main));
    closeDrawer();
    $('#scene').classList.toggle('strip', v !== 'today');
    const el = $('#view');
    const render = () => { el.innerHTML = V[v](arg); };
    $('#app').classList.remove('tight');
    UI.begin(); render(); UI.fit(el, render);
    if (el.scrollHeight > el.clientHeight + 1) { $('#app').classList.add('tight'); UI.begin(); render(); UI.fit(el, render); }
    const af = $('#view [autofocus]'); if (af) { af.focus(); af.select(); }
    if (v === 'settings') fillPerms();
  }
  function refresh() { if (current !== 'add') show(current, currentArg); }
  const claudeUse = n => (window.claude && claude.use) ? claude.use(n).catch(() => null) : Promise.resolve(null);
  async function fillPerms() {
    const el = document.getElementById('perm-state'); if (!el) return;
    const pm = await claudeUse('permissions');
    if (!pm) { el.textContent = 'โหมดเว็บ · ไม่มีระบบสิทธิ์'; return; }
    try { const st = await pm.state(); const L = { granted: '✅', prompt: '❔ รอถาม', denied: '⛔ ปฏิเสธ', unavailable: '—' };
      el.innerHTML = Object.keys(st).map(k => esc(k) + ': ' + (L[st[k]] || esc(st[k]))).join(' · ') || 'ไม่มีข้อมูล'; }
    catch (e) { el.textContent = 'อ่านสิทธิ์ไม่ได้'; }
  }
  // bubble size changed: re-fit the current view if it no longer fits (or now has spare room)
  let lastBubbleH = 0;
  function refit() {
    const h = $('#bubble').offsetHeight;
    if (h === lastBubbleH) return;
    lastBubbleH = h;
    if (current !== 'add') show(current, currentArg);
  }

  // ---------- view events (delegated) ----------
  $('#view').addEventListener('click', ev => {
    if (UI.click(ev)) { ev.stopImmediatePropagation(); refresh(); }
  }, true);
  window.addEventListener('resize', () => { clearTimeout(window.__rz); window.__rz = setTimeout(refresh, 200); });
  $('#view').addEventListener('click', async ev => {
    const seg = ev.target.closest('#f-kind button, #f-rem button, #r-rem button');
    if (seg) {
      const box = seg.parentElement;
      if (box.id === 'f-kind') box.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === seg));
      else seg.classList.toggle('on');
      if (box.id === 'r-rem') {
        Store.data.settings.remind = [...box.querySelectorAll('.on')].map(b => Number(b.dataset.m)); Store.save();
      }
      return;
    }
    const day = ev.target.closest('[data-day]');
    if (day) { selDay = day.dataset.day; return show('month'); }
    const b = ev.target.closest('[data-act]'); if (!b) return;
    const id = b.dataset.id;
    switch (b.dataset.act) {
      case 'done': { const e = Store.find(id); Store.update(id, { done: !e.done }); refresh();
        if (!e.done) say('secretary', 'เก่งมากค่ะ 🎉 ปิดงาน "' + esc(e.title) + '" แล้ว'); break; }
      case 'edit': show('add', Object.assign({}, Store.find(id))); break;
      case 'del': deleteFlow(id); break;
      case 'sync': syncAll(); break;
      case 'parse': {
        const q = $('#q').value.trim(); if (!q) return;
        const p = T.parse(q);
        if (p.title) $('#f-title').value = p.title;
        if (p.date) $('#f-date').value = p.date;
        $('#f-time').value = p.time;
        $('#f-kind').querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.k === p.kind));
        say('secretary', 'กรอกให้แล้วค่ะ ✍️ ตรวจดูอีกทีแล้วกดส่งนะคะ' + (!p.date ? '<br><small>ไม่เจอวันที่ ใส่วันนี้ไว้ก่อนค่ะ</small>' : ''));
        break;
      }
      case 'submit': {
        const draft = {
          title: $('#f-title').value.trim(),
          kind: $('#f-kind .on') ? $('#f-kind .on').dataset.k : 'meet',
          date: $('#f-date').value, time: $('#f-time').value,
          remind: [...document.querySelectorAll('#f-rem .on')].map(x => Number(x.dataset.m)),
          note: $('#f-note').value.trim(),
        };
        const fid = $('#f-id').value; if (fid) draft.id = fid;
        if (!draft.title) return say('secretary', 'ขอหัวข้อด้วยค่ะ 🙏');
        if (!draft.date) return say('secretary', 'ขอวันที่ด้วยค่ะ 🙏');
        saveFlow(draft); break;
      }
      case 'cancel': show('today'); break;
      case 'prev': monthCursor.setMonth(monthCursor.getMonth() - 1); show('month'); break;
      case 'next': monthCursor.setMonth(monthCursor.getMonth() + 1); show('month'); break;
      case 'addday': show('add', { date: selDay }); break;
      case 'perm-ask': { const pm = await claudeUse('permissions'); if (!pm) return say('secretary', 'ตรวจสิทธิ์ไม่ได้ในหน้านี้ค่ะ'); await pm.request(); return refresh(); }
      case 'perm-panel': { const pm = await claudeUse('permissions'); try { await pm.manage(); } catch (e) { say('secretary', 'เปิดเมนูสิทธิ์ไม่ได้ค่ะ ลองกด ••• มุมขวาบนของหน้า แล้วหาเมนูสิทธิ์ (Permissions)'); } return refresh(); }
      case 'db-test': {
        if (!Platform.db) return say('secretary', 'ฐานข้อมูลใช้ไม่ได้ในหน้านี้ค่ะ');
        const t0 = Date.now();
        try { await DBX.write(Platform.db, 'office/ping', { at: new Date().toISOString() }); say('secretary', '✅ บันทึกได้ค่ะ (' + (Date.now() - t0) + ' ms)'); }
        catch (e) { say('secretary', '⚠️ บันทึกไม่ได้ค่ะ: ' + esc(DBX.msg(e)) + '<br>ถ้ามีหน้าต่างขออนุญาตค้าง ให้กดอนุญาตก่อน แล้วลองใหม่'); }
        return;
      }
      case 'full-export': {
        const data = { kind: 'pixel-office', ver: 1, at: new Date().toISOString(), local: {} };
        try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith('po_')) data.local[k] = localStorage.getItem(k); } } catch (e) { /* ignore */ }
        const name = 'pixel-office-all-' + today() + '.json', text = JSON.stringify(data);
        if (Platform.dl) { try { await Platform.dl.save({ filename: name, data: text }); } catch (e) { return; } }
        else { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); }
        say('archivist', 'สำรองข้อมูลทั้งหมดแล้วครับ 📦 เก็บไฟล์ไว้ในที่ปลอดภัยนะครับ');
        break;
      }
      case 'full-import': {
        const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json'; inp.hidden = true; document.body.appendChild(inp); inp.addEventListener('change', () => setTimeout(() => inp.remove(), 1000));
        inp.onchange = async () => {
          const f = inp.files[0]; if (!f) return;
          let d; try { d = JSON.parse(await f.text()); } catch (e) { return say('archivist', 'ไฟล์นี้อ่านไม่ได้ครับ'); }
          if (!d || d.kind !== 'pixel-office' || !d.local) return say('archivist', 'ไฟล์นี้ไม่ใช่ข้อมูลของออฟฟิศครับ');
          const n = Object.keys(d.local).length;
          const v = await say('archivist', 'นำเข้าข้อมูล ' + n + ' ชุด จากไฟล์ <small>' + esc(f.name) + '</small> ไหมครับ? ข้อมูลเดิมในเครื่องนี้จะถูกแทนที่', [{ t: '⬆ นำเข้า', c: 'n', v: 'yes' }, { t: 'ไม่', v: 'no' }]);
          if (v !== 'yes') return;
          try {
            Object.keys(localStorage).filter(k => k.startsWith('po_')).forEach(k => localStorage.removeItem(k));
            Object.keys(d.local).forEach(k => { if (k.startsWith('po_')) localStorage.setItem(k, d.local[k]); });
          } catch (e) { return say('archivist', 'บันทึกในเครื่องไม่ได้ครับ<br><small>' + esc(e.message) + '</small>'); }
          say('archivist', 'นำเข้าแล้วครับ ✅ กำลังโหลดใหม่…'); setTimeout(() => location.reload(), 900);
        };
        inp.click();
        break;
      }
      case 'export': exportXlsx(); break;
      case 'restore': {
        const v = await say('archivist', 'กู้คืนข้อมูลกลับไปเป็นของวันที่ <b>' + T.nice(id) + '</b> ไหมครับ? ข้อมูลหลังจากนั้นจะหายนะครับ', [{ t: '↩️ กู้คืน', c: 'n', v: 'yes' }, { t: 'ไม่', v: 'no' }]);
        if (v !== 'yes') return;
        try {
          const snap = await Platform.db.doc('backups/' + id).get(); const d = snap.data() || {};
          for (const k of Object.keys(d.office || {})) await Platform.db.doc('office/' + k).set(d.office[k]);
          for (const k of Object.keys(d.money || {})) await Platform.db.doc('money/' + k).set(d.money[k]);
          say('archivist', 'กู้คืนแล้วครับ กำลังโหลดใหม่…'); setTimeout(() => location.reload(), 900);
        } catch (e) { say('archivist', 'กู้คืนไม่สำเร็จครับ<br><small>' + esc(e.message || '') + '</small>'); }
        break;
      }
      case 'import': $('#file').click(); break;
      case 'summary': summary(); break;
      case 'morning': {
        const t = $('#r-morning').value || '07:30';
        Store.data.settings.morning = t; Store.save();
        if (!(await needGoogle('notifier'))) return;
        job('notifier', 'clock', async () => {
          const v = auto() ? 'yes' : await say('notifier', (Store.data.gcal.morningId ? 'ขอย้ายเวลา' : 'ขอสร้าง') + 'นัด "☀️ สรุปงานวันนี้" ใน Google Calendar<br>ทุกวัน เวลา <b>' + t + '</b> พร้อมเด้งเตือนนะจ้า ตกลงไหม?', YES);
          if (v !== 'yes') return say('notifier', 'ไว้ก่อนนะจ้า');
          try {
            const url = location.href.split('#')[0];
            let r;
            try { r = await GCal.morning(Store.data.gcal.morningId, t, url); }
            catch (e) { if (!Store.data.gcal.morningId) throw e; r = await GCal.morning('', t, url); }
            Store.data.gcal.morningId = r.id; Store.save(); refresh();
            say('notifier', 'ตั้งแล้วจ้า ⏰ ทุกเช้า ' + t + ' มือถือจะเด้งเตือน');
          } catch (e) { say('notifier', 'ตั้งไม่สำเร็จจ้า 😢<br><small>' + esc(e.message) + '</small>'); }
        });
        break;
      }
      case 'gin': {
        Store.data.settings.clientId = $('#s-cid').value.trim(); Store.save();
        if (!Store.data.settings.clientId) return say('secretary', 'ใส่ Client ID ก่อนนะคะ ดูวิธีทำใน SETUP-GOOGLE.md ค่ะ');
        job('secretary', 'door', () => connectGoogle('secretary')).then(() => refresh());
        break;
      }
      case 'gout': GCal.disconnect(); remote = []; tickClock(); refresh(); say('secretary', 'ออกจาก Google แล้วค่ะ 👋 ข้อมูลในเครื่องยังอยู่ครบ'); break;
      case 'gpull': await pullGoogle(); refresh(); say('secretary', 'ดึงนัดจาก Google แล้วค่ะ (' + remote.length + ' รายการที่ไม่ได้มาจากออฟฟิศ)'); break;
      case 'names': {
        document.querySelectorAll('[data-name]').forEach(i => Store.setName(i.dataset.name, i.value.trim() === IO.STAFF[i.dataset.name].name ? '' : i.value.trim()));
        say('secretary', 'เปลี่ยนป้ายชื่อแล้วค่ะ 🏷️'); refresh(); break;
      }
      case 'reset': {
        const v = await say('secretary', 'ล้างข้อมูลทั้งหมดในเครื่องจริงๆ ไหมคะ? <b>ย้อนกลับไม่ได้</b> (นัดใน Google ไม่ถูกลบ)', [{ t: '🗑️ ล้างเลย', c: 'n', v: 'yes' }, { t: 'ไม่ล้าง', v: 'no' }]);
        if (v === 'yes') Store.reset();
        break;
      }
    }
  });
  $('#view').addEventListener('change', ev => { if (ev.target.id === 's-auto') { Store.data.settings.auto = ev.target.checked; Store.save(); say('secretary', ev.target.checked ? 'ต่อไปพวกเราจะทำเองแล้วแจ้งทีหลังนะคะ 🤖' : 'ต่อไปจะถามก่อนทุกครั้งค่ะ'); } });
  $('#view').addEventListener('click', ev => Report.onClick(ev));
  $('#view').addEventListener('click', ev => Money.onClick(ev));
  $('#view').addEventListener('change', ev => Money.onInput(ev));
  $('#view').addEventListener('keydown', ev => Money.onInput(ev));
  $('#view').addEventListener('change', ev => Report.onInput(ev));
  $('#view').addEventListener('input', ev => { if (ev.target.id === 'c-new') Report.onInput(ev); });
  $('#view').addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.id === 'q') { ev.preventDefault(); $('[data-act="parse"]').click(); } });

  // ---------- nav + drawer ----------
  const drawer = $('#drawer');
  function closeDrawer() { drawer.hidden = true; }
  document.addEventListener('click', ev => { if (!drawer.hidden && !ev.target.closest('#drawer') && !ev.target.closest('[data-v="more"]')) closeDrawer(); });
  document.querySelectorAll('#nav button, #drawer button').forEach(b => b.addEventListener('click', () => {
    const v = b.dataset.v;
    if (v === 'more') { drawer.hidden = !drawer.hidden; return; }
    if (v === 'goal' || v === 'clients') { Report.open(v); show('report'); return say('reporter', v === 'goal' ? 'เป้าเดือนนี้ครับ 📈' : 'รายชื่อเมมเบอร์และชั่วโมงคงเหลือครับ 👥 กด + เพิ่มเมมเบอร์ได้เลย'); }
    if (v === 'report') { Report.open('today'); Report.autoPrefill(); }
    show(v);
    const hi = {
      add: ['secretary', 'มีนัดหรือเดดไลน์อะไร บอก' + nm('secretary') + 'ได้เลยค่ะ ✍️'],
      month: ['secretary', 'นี่ปฏิทินของเดือนนี้ค่ะ แตะวันที่เพื่อดูรายการนะคะ'],
      backup: ['archivist', 'ตู้เอกสารพร้อมครับ จะสำรองหรือนำเข้าไฟล์ Excel ดีครับ? 📁'],
      remind: ['notifier', 'ตั้งเวลาเตือนได้ที่นี่เลยจ้า 🔔'],
      settings: ['secretary', 'ตั้งค่าการเชื่อม Google และชื่อพนักงานได้ที่นี่ค่ะ'],
      money: ['accountant', 'วันนี้ใช้จ่ายอะไรไปบ้างคะ? จดได้เลยค่ะ 💰'],
      report: ['reporter', 'เช็กอินงานวันนี้ได้เลยครับ 📊 เสร็จแล้วไปที่ “สรุป/ส่ง”'],
    }[v];
    if (hi) say(hi[0], hi[1]); else summary();
  }));

  // ================= office life =================
  // idle walks: a free staff member wanders to one of their spots now and then
  let lastTalk = Date.now();
  const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  setInterval(() => {
    if (calm || document.hidden || Date.now() - lastTalk < 8000 || Math.random() < 0.2) return;
    const free = Object.keys(ROUTES).filter(id => !A[id].jobs && A[id].sit && !A[id].path.length);
    if (!free.length) return;
    const id = free[Math.floor(Math.random() * free.length)], places = Object.keys(ROUTES[id]);
    job(id, places[Math.floor(Math.random() * places.length)], () => new Promise(r => setTimeout(r, 1500 + Math.random() * 2500)));
  }, 9000);

  // กฐิน: overlapping appointments and work outside the shift (next 7 days)
  function checkConflicts() {
    const t = today(), end = T.iso(T.addDays(new Date(), 7));
    const toMin = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
    const all = remote.concat(Store.data.events).filter(e => e.time && e.date >= t && e.date <= end);
    const byDay = {}, out = [];
    all.forEach(e => { (byDay[e.date] = byDay[e.date] || []).push(e); });
    Object.keys(byDay).sort().forEach(d => {
      const list = byDay[d], shift = list.find(e => /^Shift\s/i.test(e.title));
      const sm = shift && shift.title.match(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/);
      const items = list.filter(e => e !== shift).map(e => ({ e, s: toMin(e.time), f: e.end ? toMin(e.end) : toMin(e.time) + 60 })).sort((a, b) => a.s - b.s);
      for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length && items[j].s < items[i].f; j++)
        out.push('⚠️ ' + T.rel(d) + ' ' + items[i].e.time + ' ' + esc(items[i].e.title) + ' <b>ชน</b> ' + items[j].e.time + ' ' + esc(items[j].e.title));
      if (sm) {
        const a = +sm[1] * 60 + +sm[2], b = +sm[3] * 60 + +sm[4];
        items.filter(x => /^(PT|5ST|RA|คลาส|FW)/i.test(x.e.title)).forEach(x => {
          if (x.s < a || x.s >= b) out.push('🕘 ' + T.rel(d) + ' ' + x.e.time + ' ' + esc(x.e.title) + ' <b>นอกกะ</b> (' + sm[0] + ')');
        });
      }
    });
    return out;
  }

  // มะยม: weekly snapshot of the office data inside the database
  let snapIds = [], autoSnapped = false;
  async function weeklySnapshot() {
    const db = Platform.db; if (!db) return;
    try {
      snapIds = (await db.collection('backups').get()).docs.map(d => d.id).sort();
      const last = snapIds[snapIds.length - 1];
      if (last && Date.now() - T.fromIso(last) < 7 * 864e5) return;
      const data = { at: new Date().toISOString(), office: {}, money: {} };
      (await db.collection('office').get()).docs.forEach(d => { data.office[d.id] = d.data(); });
      (await db.collection('money').get()).docs.forEach(d => { data.money[d.id] = d.data(); });
      await db.doc('backups/' + today()).set(data);
      snapIds.push(today());
      while (snapIds.length > 8) await db.doc('backups/' + snapIds.shift()).delete().catch(() => {});
      Store.data.lastBackup = new Date().toISOString(); Store.save();
      autoSnapped = true;
      job('archivist', 'cabinet', () => new Promise(r => setTimeout(r, 1800)));
    } catch (e) { /* try again next time */ }
  }

  // ================= boot =================
  tickClock(); setInterval(tickClock, 15e3);
  show('today');
  requestAnimationFrame(frame);
  (async () => {
    await Platform.ready;
    if (Platform.mcp) { GCalMCP.attach(Platform.mcp); Object.assign(GCal, GCalMCP); }
    if (Platform.db) await Store.attachDb(Platform.db);
    await Report.init({ say, job, show, refresh, esc, YES, nm, auto }, Platform.db);
    const recur = await Money.init({ say, show, refresh, esc, YES }, Platform.db);
    tickClock(); show(current, currentArg);
    if (recur && recur.length) say('accountant', 'ถึงกำหนดรายจ่ายประจำ จดให้แล้วค่ะ: ' + recur.map(r => esc(r.name)).join(', '));
    await weeklySnapshot();
    if (Money.pending) await Money.ask();
    summary();
    if (GCal.connected()) { await pullGoogle(); refresh(); summary(); }
  })();
  // re-render today list at midnight / when returning to the app
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { tickClock(); refresh(); if (Money.pending) Money.ask(); } });

  // test hook
  window.__po = { A, say, show, job, goTo, goHome, Store, saveFlow, exportXlsx, Report };
})();
