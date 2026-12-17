// ออมสิน · ฝ่ายบัญชี — daily expenses, monthly budget, recurring bills,
// and spending vs. estimated income. Data lives in the database only:
//   office/money        {budget, catBudget:{cat:n}, recurring:[{id,name,amt,cat,day}]}
//   money/<YYYY-MM>     {items:[{id,d,amt,cat,note}], skip:[date], recur:[recurringId]}
(function (global) {
  'use strict';

  const T = Thai;
  const CATS = [
    ['food', '🍚 อาหาร'], ['drink', '🧋 เครื่องดื่ม'], ['travel', '🛵 เดินทาง'], ['shop', '🛍️ ช้อปปิ้ง'],
    ['bill', '🏠 บิล/ค่าบ้าน'], ['health', '💊 สุขภาพ'], ['fun', '🎬 บันเทิง'], ['other', '📦 อื่นๆ'],
  ];
  const CAT = Object.fromEntries(CATS);
  const KEYS = [
    ['bill', /ค่าไฟ|ค่าน้ำ|ค่าเช่า|ค่าห้อง|ค่าเน็ต|เน็ต|อินเทอร์เน็ต|ค่าโทร|โทรศัพท์|บิล|ผ่อน|ประกัน|ค่าส่วนกลาง/i],
    ['drink', /กาแฟ|ชา|ชานม|โกโก้|นม|น้ำ|เครื่องดื่ม|starbucks|amazon|cafe|คาเฟ่|สมูท/i],
    ['travel', /รถ|แท็กซี่|taxi|grab|bolt|bts|mrt|น้ำมัน|ทางด่วน|วิน|จอด|เรือ|ตั๋ว|เครื่องบิน|lineman/i],
    ['health', /ยา|หมอ|คลินิก|โรงพยาบาล|โปรตีน|whey|วิตามิน|นวด|ฟิตเนส|อาหารเสริม/i],
    ['fun', /หนัง|เกม|netflix|spotify|youtube|คอนเสิร์ต|เหล้า|เบียร์|ปาร์ตี้|ดูหนัง/i],
    ['shop', /เสื้อ|กางเกง|รองเท้า|shopee|lazada|ช้อป|ของใช้|เครื่องสำอาง|สบู่|แชมพู|ของขวัญ/i],
    ['food', /ข้าว|ก๋วยเตี๋ยว|อาหาร|มื้อ|ส้มตำ|หมู|ไก่|ขนม|ผลไม้|kfc|mk|pizza|บุฟเฟ่ต์|ชาบู|ปิ้งย่าง|กับข้าว|เช้า|เที่ยง|เย็น/i],
  ];
  const guess = text => (KEYS.find(([, re]) => re.test(text)) || ['other'])[0];

  let api = null, db = null;
  let CFG = { budget: 0, catBudget: {}, recurring: [] };
  const MONTH = {};   // 'YYYY-MM' -> {items, skip, recur}
  let day = T.iso(new Date());
  let pickCat = 'food', catsOpen = false;

  const lsGet = (k, d) => { try { const r = localStorage.getItem(k); return r ? JSON.parse(r) : d; } catch (e) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const fmt = n => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
  const ym = d => d.slice(0, 7);
  const esc = s => api.esc(s);

  async function loadMonth(m) {
    if (MONTH[m]) return MONTH[m];
    let d = null;
    if (db) { try { const s = await db.doc('money/' + m).get(); if (s.exists) d = s.data(); } catch (e) { d = null; } }
    else d = lsGet('po_money_' + m, null);
    MONTH[m] = Object.assign({ items: [], skip: [], recur: [] }, d || {});
    return MONTH[m];
  }
  const fail = e => { if (api) api.say('accountant', '⚠️ บันทึกไม่สำเร็จค่ะ<br><small>' + esc((e && (e.code || e.message)) || '') + '</small>'); };
  const saveMonth = m => db ? db.doc('money/' + m).set(JSON.parse(JSON.stringify(MONTH[m]))).catch(fail) : lsSet('po_money_' + m, MONTH[m]);
  const saveCfg = () => db ? db.doc('office/money').set(JSON.parse(JSON.stringify(CFG))).catch(fail) : lsSet('po_money', CFG);

  // add this month's recurring bills whose day has come
  async function applyRecurring() {
    const today = T.iso(new Date()), m = ym(today), mo = await loadMonth(m), added = [];
    const dim = new Date(Number(m.slice(0, 4)), Number(m.slice(5)), 0).getDate();
    CFG.recurring.forEach(r => {
      if (mo.recur.includes(r.id)) return;
      const d = Math.min(Number(r.day) || 1, dim);
      const date = m + '-' + T.pad(d);
      if (date > today) return;
      mo.items.push({ id: uid(), d: date, amt: Number(r.amt) || 0, cat: r.cat || 'bill', note: r.name + ' (ประจำ)' });
      mo.recur.push(r.id); added.push(r);
    });
    if (added.length) await saveMonth(m);
    return added;
  }

  // ---------- numbers ----------
  const dayItems = d => (MONTH[ym(d)] || { items: [] }).items.filter(i => i.d === d);
  const done = d => { const mo = MONTH[ym(d)]; return !!mo && (mo.items.some(i => i.d === d) || mo.skip.includes(d)); };
  function monthStats(m) {
    const items = (MONTH[m] || { items: [] }).items;
    const byCat = {}; let total = 0;
    items.forEach(i => { byCat[i.cat] = (byCat[i.cat] || 0) + Number(i.amt || 0); total += Number(i.amt || 0); });
    return { total, byCat, n: items.length };
  }

  // ---------- parse "ข้าว 60 กาแฟ 45" ----------
  function parse(text) {
    const out = [], re = /([^\d,]+?)\s*(\d[\d,]*(?:\.\d+)?)\s*(?:บาท|฿)?/g;
    let m;
    while ((m = re.exec(text))) {
      const note = m[1].replace(/[,+]/g, ' ').trim(), amt = Number(m[2].replace(/,/g, ''));
      if (amt > 0) out.push({ note: note || 'ไม่ระบุ', amt, cat: guess(note) });
    }
    if (!out.length) { const n = Number(String(text).replace(/[^\d.]/g, '')); if (n > 0) out.push({ note: 'ไม่ระบุ', amt: n, cat: pickCat }); }
    return out;
  }

  // ---------- views ----------
  const card = (title, body, cls) => '<div class="card' + (cls ? ' ' + cls : '') + '"><h3><span>' + title + '</span></h3><div class="body">' + body + '</div></div>';
  function bar(label, used, cap) {
    const pct = cap ? used / cap * 100 : 0, over = cap && used > cap;
    return '<div class="kpi"><div class="kh"><span>' + label + '</span><b>' + fmt(used) + (cap ? ' / ' + fmt(cap) : '') + '</b></div>' +
      (cap ? '<div class="kbar m' + (over ? ' over' : '') + '"><i style="width:' + Math.min(100, pct).toFixed(1) + '%"></i></div>' : '') + '</div>';
  }

  function view() {
    const tab = UI.get('money', 'day');
    const tabs = UI.tabs('money', [['day', '📝 จด'], ['month', '📊 เดือนนี้'], ['budget', '🎯 งบ'], ['recur', '🔁 ประจำ']], tab);
    if (tab === 'month') return tabs + monthView();
    if (tab === 'budget') return tabs + budgetView();
    if (tab === 'recur') return tabs + recurView();
    const items = dayItems(day), total = items.reduce((s, i) => s + Number(i.amt || 0), 0), skipped = (MONTH[ym(day)] || { skip: [] }).skip.includes(day);
    return tabs + '<div class="card"><div class="body compact">' +
      '<div class="two"><input class="in" type="date" id="mo-day" value="' + day + '"><span class="tot">รวม <b>' + fmt(total) + '</b> ฿</span></div>' +
      '<div class="two"><input class="in" id="mo-q" placeholder="เช่น ข้าว 60 กาแฟ 45 grab 120" style="flex:3"><button class="btn y" data-mo="quick" style="flex:1">+ จด</button></div>' +
      '<button class="fold-btn" data-mo="cats">🏷️ หมวดถ้าพิมพ์แค่ตัวเลข: ' + CAT[pickCat] + (catsOpen ? ' ▴' : ' ▾') + '</button>' +
      (catsOpen ? '<div class="chips cats">' + CATS.map(([k, l]) => '<button class="chip' + (k === pickCat ? ' on' : '') + '" data-mo="cat" data-v="' + k + '">' + l + '</button>').join('') + '</div>' : '') +
      '</div></div>' +
      '<div class="card fill"><h3><span>🧾 ' + T.rel(day) + (skipped && !items.length ? ' · ไม่ได้ใช้จ่าย' : '') + '</span></h3>' +
      UI.list('mo-day', items.map(i => '<div class="row"><div class="x"><span>' + esc(i.note) + '</span><small>' + (CAT[i.cat] || CAT.other) + '</small></div><b>' + fmt(i.amt) + '</b>' +
        '<button class="ic" data-mo="recat" data-v="' + i.id + '" title="เปลี่ยนหมวด">🏷️</button><button class="ic" data-mo="del" data-v="' + i.id + '">🗑️</button></div>'),
        skipped ? 'วันนี้ไม่ได้ใช้จ่าย 👍' : 'ยังไม่ได้จด') + '</div>';
  }

  function monthView() {
    const m = ym(day), st = monthStats(m), [y, mm] = m.split('-').map(Number);
    let income = null;
    try { if (global.Progress) { const inc = Progress.income(Progress.totals(m)); if (inc.total) income = inc.total; } } catch (e) { income = null; }
    const now = new Date(), cur = m === ym(T.iso(now)), dim = new Date(y, mm, 0).getDate(), dd = cur ? now.getDate() : dim;
    const left = CFG.budget ? CFG.budget - st.total : null;
    const perDay = left != null && cur && dim - dd + 1 > 0 ? left / (dim - dd + 1) : null;
    const cats = CATS.filter(([k]) => st.byCat[k] || CFG.catBudget[k]).map(([k, l]) => bar(l, st.byCat[k] || 0, CFG.catBudget[k]));
    return '<div class="card"><h3><button class="ic" data-mo="pm" data-v="-1">◀</button><span>💰 ' + T.MON_FULL[mm - 1] + ' ' + (y + 543) + '</span><button class="ic" data-mo="pm" data-v="1">▶</button></h3><div class="body">' +
      bar('ใช้ไปทั้งหมด', st.total, CFG.budget) +
      '<div class="minis"><div><span>เฉลี่ย/วัน</span><b>' + fmt(Math.round(st.total / Math.max(1, dd))) + '</b></div>' +
      '<div><span>เหลืองบ</span><b class="' + (left < 0 ? 'neg' : '') + '">' + (left == null ? '-' : fmt(Math.round(left))) + '</b></div>' +
      '<div><span>ใช้ได้/วัน</span><b>' + (perDay == null ? '-' : fmt(Math.max(0, Math.round(perDay)))) + '</b></div>' +
      '<div><span>รายได้ประมาณ</span><b>' + (income == null ? '-' : fmt(Math.round(income))) + '</b></div></div>' +
      (income != null ? '<div class="hint">💡 รายได้ประมาณ − รายจ่าย = <b>' + fmt(Math.round(income - st.total)) + '</b> บาท' + (income - st.total < 0 ? ' (ใช้เกินรายได้)' : ' (เหลือเก็บ)') + '</div>' : '<div class="hint">ตั้งอัตรารายได้ที่ 📊 รายงาน → 📈 เป้า → ⚙️ เพื่อเทียบกับรายได้</div>') +
      '</div></div><div class="card fill"><h3><span>แยกหมวด</span></h3>' + UI.list('mo-cats', cats, 'ยังไม่มีรายจ่าย') + '</div>';
  }

  function budgetView() {
    const inp = (id, label, v) => '<div><label class="f">' + label + '</label><input class="in" type="number" inputmode="decimal" step="any" data-mb="' + id + '" value="' + (v || '') + '"></div>';
    return '<div class="card"><div class="body compact">' + inp('total', '🎯 งบทั้งเดือน (บาท)', CFG.budget) +
      '<label class="f">งบแต่ละหมวด (เว้นว่างได้)</label><div class="grid2">' + CATS.map(([k, l]) => inp(k, l, CFG.catBudget[k])).join('') + '</div>' +
      '<div class="btns"><button class="btn y" data-mo="savebudget">💾 บันทึกงบ</button></div></div></div>';
  }

  function recurView() {
    const rows = CFG.recurring.map(r => '<div class="row"><div class="x"><span>' + esc(r.name) + '</span><small>ทุกวันที่ ' + r.day + ' · ' + (CAT[r.cat] || CAT.other) + '</small></div><b>' + fmt(r.amt) + '</b><button class="ic" data-mo="delrec" data-v="' + r.id + '">🗑️</button></div>');
    return '<div class="card"><div class="body compact"><div class="two"><input class="in" id="rc-name" placeholder="เช่น ค่าเช่าห้อง" style="flex:2"><input class="in" id="rc-amt" type="number" inputmode="decimal" step="any" placeholder="บาท"></div>' +
      '<div class="two"><select class="in" id="rc-cat">' + CATS.map(([k, l]) => '<option value="' + k + '"' + (k === 'bill' ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>' +
      '<input class="in" id="rc-day" type="number" inputmode="numeric" min="1" max="31" placeholder="วันที่"><button class="btn y" data-mo="addrec">+ เพิ่ม</button></div>' +
      '<div class="hint">ถึงวันที่กำหนด ออมสินจะจดให้อัตโนมัติเดือนละครั้ง</div></div></div>' +
      '<div class="card fill"><h3><span>🔁 รายจ่ายประจำ · รวม ' + fmt(CFG.recurring.reduce((s, r) => s + Number(r.amt || 0), 0)) + '/เดือน</span></h3>' + UI.list('mo-rec', rows, 'ยังไม่มีรายจ่ายประจำ') + '</div>';
  }

  // ---------- actions ----------
  async function addItems(list) {
    const m = ym(day), mo = await loadMonth(m);
    list.forEach(x => mo.items.push({ id: uid(), d: day, amt: x.amt, cat: x.cat, note: x.note }));
    mo.skip = mo.skip.filter(s => s !== day);
    await saveMonth(m);
  }

  async function onClick(ev) {
    const b = ev.target.closest('[data-mo]'); if (!b) return;
    const v = b.dataset.mo, m = ym(day);
    if (v === 'cats') { catsOpen = !catsOpen; return api.refresh(); }
    if (v === 'cat') { pickCat = b.dataset.v; catsOpen = false; return api.refresh(); }
    if (v === 'quick') {
      const q = document.getElementById('mo-q').value.trim(); if (!q) return api.say('accountant', 'พิมพ์รายการกับจำนวนเงินก่อนนะคะ เช่น ข้าว 60');
      const list = parse(q);
      if (!list.length) return api.say('accountant', 'ไม่เจอจำนวนเงินค่ะ ลองพิมพ์แบบ "ข้าว 60" นะคะ');
      await addItems(list); api.refresh();
      const st = monthStats(m);
      return api.say('accountant', 'จดแล้วค่ะ ✍️ ' + list.map(x => esc(x.note) + ' ' + fmt(x.amt) + ' (' + CAT[x.cat] + ')').join(', ') +
        (CFG.budget ? '<br>เดือนนี้ใช้ไป ' + fmt(st.total) + ' / ' + fmt(CFG.budget) + ' บาท' : ''));
    }
    if (v === 'del') { const mo = await loadMonth(m); mo.items = mo.items.filter(i => i.id !== b.dataset.v); await saveMonth(m); return api.refresh(); }
    if (v === 'recat') {
      const mo = await loadMonth(m), it = mo.items.find(i => i.id === b.dataset.v); if (!it) return;
      const k = await api.say('accountant', 'ย้าย "' + esc(it.note) + '" ไปหมวดไหนคะ?', CATS.map(([k2, l]) => ({ t: l, v: k2 })));
      if (k) { it.cat = k; await saveMonth(m); api.refresh(); }
      return;
    }
    if (v === 'pm') { const d = new Date(Number(m.slice(0, 4)), Number(m.slice(5)) - 1 + Number(b.dataset.v), 1); day = T.iso(d); await loadMonth(ym(day)); return api.refresh(); }
    if (v === 'savebudget') {
      document.querySelectorAll('[data-mb]').forEach(i => { const n = Number(i.value) || 0; if (i.dataset.mb === 'total') CFG.budget = n; else if (n) CFG.catBudget[i.dataset.mb] = n; else delete CFG.catBudget[i.dataset.mb]; });
      await saveCfg(); api.refresh(); return api.say('accountant', 'บันทึกงบแล้วค่ะ 🎯');
    }
    if (v === 'addrec') {
      const name = document.getElementById('rc-name').value.trim(), amt = Number(document.getElementById('rc-amt').value), dd = Number(document.getElementById('rc-day').value);
      if (!name || !(amt > 0) || !(dd >= 1 && dd <= 31)) return api.say('accountant', 'ใส่ชื่อ จำนวนเงิน และวันที่ (1–31) ให้ครบนะคะ');
      CFG.recurring.push({ id: uid(), name, amt, cat: document.getElementById('rc-cat').value, day: dd });
      await saveCfg();
      const added = await applyRecurring();
      api.refresh();
      return api.say('accountant', 'เพิ่มรายจ่ายประจำแล้วค่ะ 🔁' + (added.length ? ' เดือนนี้ถึงกำหนดแล้ว จดให้เลยนะคะ' : ''));
    }
    if (v === 'delrec') {
      const r = CFG.recurring.find(x => x.id === b.dataset.v); if (!r) return;
      const ok = await api.say('accountant', 'เลิกจด "' + esc(r.name) + '" ทุกเดือนไหมคะ? (ที่จดไปแล้วยังอยู่)', api.YES);
      if (ok === 'yes') { CFG.recurring = CFG.recurring.filter(x => x !== r); await saveCfg(); api.refresh(); }
    }
  }
  async function onInput(ev) {
    if (ev.target.id === 'mo-day') { day = ev.target.value || T.iso(new Date()); await loadMonth(ym(day)); api.refresh(); }
    if (ev.target.id === 'mo-q' && ev.key === 'Enter') { ev.preventDefault(); document.querySelector('[data-mo="quick"]').click(); }
  }

  // ---------- daily question ----------
  // morning: ask about yesterday (if not done); otherwise about today
  function askDay() {
    const now = new Date(), t = T.iso(now), y = T.iso(T.addDays(now, -1));
    if (now.getHours() < 12 && !done(y)) return y;
    return done(t) ? null : t;
  }
  async function ask() {
    const d = askDay(); if (!d) return false;
    const v = await api.say('accountant', (d === T.iso(new Date()) ? 'วันนี้' : 'เมื่อวาน') + 'ใช้จ่ายอะไรไปบ้างคะ? 💰 จดสั้นๆ ก็ได้ค่ะ',
      [{ t: '📝 จดเลย', c: 'y', v: 'rec' }, { t: 'ไม่ได้ใช้', v: 'none' }, { t: 'ข้าม', c: 'n', v: 'skip' }]);
    if (v === 'rec') { day = d; UI.tab.money = 'day'; api.show('money'); setTimeout(() => { const q = document.getElementById('mo-q'); if (q) q.focus(); }, 50); api.say('accountant', 'พิมพ์รายการได้เลยค่ะ เช่น "ข้าว 60 กาแฟ 45"'); return true; }
    if (v === 'none') { const mo = await loadMonth(ym(d)); if (!mo.skip.includes(d)) mo.skip.push(d); await saveMonth(ym(d)); api.say('accountant', 'เยี่ยมเลยค่ะ ไม่ได้ใช้เงินเลย 👏'); return true; }
    if (v === 'skip') { api.say('accountant', 'ได้ค่ะ เดี๋ยวเปิดแอปครั้งหน้าจะถามใหม่นะคะ'); return true; }
    return false;
  }

  function sheetRows() {
    const rows = [];
    Object.keys(MONTH).sort().forEach(m => MONTH[m].items.slice().sort((a, b) => a.d.localeCompare(b.d)).forEach(i =>
      rows.push({ 'วันที่': i.d, 'หมวด': (CAT[i.cat] || CAT.other).replace(/^\S+\s/, ''), 'รายการ': i.note, 'จำนวนเงิน': Number(i.amt) })));
    return rows;
  }

  global.Money = {
    async init(a, theDb) {
      api = a; db = theDb || null;
      if (db) { try { const s = await db.doc('office/money').get(); if (s.exists) CFG = Object.assign(CFG, s.data()); } catch (e) { /* defaults */ } }
      else CFG = Object.assign(CFG, lsGet('po_money', {}));
      CFG.catBudget = CFG.catBudget || {}; CFG.recurring = CFG.recurring || [];
      const now = new Date();
      await loadMonth(ym(T.iso(now))); await loadMonth(ym(T.iso(T.addDays(now, -1))));
      return applyRecurring();
    },
    view, onClick, onInput, ask, sheetRows, parse,
    get pending() { return !!askDay(); },
  };
})(window);
