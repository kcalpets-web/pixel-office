// Thai date helpers + a small parser for quick notes like
// "พรุ่งนี้ บ่าย 2 ประชุมทีม" or "ส่งรายงาน 15/12 17:00".
(function (global) {
  'use strict';

  const DOW = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
  const DOW_FULL = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
  const MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  const MON_FULL = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];

  const pad = n => String(n).padStart(2, '0');
  const iso = dt => dt.getFullYear() + '-' + pad(dt.getMonth() + 1) + '-' + pad(dt.getDate());
  const fromIso = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (dt, n) => { const x = new Date(dt); x.setDate(x.getDate() + n); return x; };

  function nice(s, withDow = true) {
    const dt = fromIso(s);
    return (withDow ? DOW[dt.getDay()] + ' ' : '') + dt.getDate() + ' ' + MON[dt.getMonth()];
  }
  function rel(s, today = new Date()) {
    const diff = Math.round((fromIso(s) - fromIso(iso(today))) / 864e5);
    if (diff === 0) return 'วันนี้';
    if (diff === 1) return 'พรุ่งนี้';
    if (diff === 2) return 'มะรืนนี้';
    if (diff === -1) return 'เมื่อวาน';
    return nice(s);
  }
  function remindLabel(min) {
    if (min === 0) return 'ตรงเวลา';
    if (min < 60) return min + ' นาที';
    if (min < 1440) return (min / 60) + ' ชม.';
    return (min / 1440) + ' วัน';
  }

  // returns {title, date, time, kind} (date/time may be '')
  function parse(text, now = new Date()) {
    let s = ' ' + text.replace(/\s+/g, ' ').trim() + ' ';
    let date = '', time = '';
    const take = (re, fn) => { const m = s.match(re); if (m) { fn(m); s = s.replace(m[0], ' '); return true; } return false; };

    // ---- date ----
    take(/วันนี้/, () => { date = iso(now); }) ||
    take(/มะรืน(นี้)?/, () => { date = iso(addDays(now, 2)); }) ||
    take(/พรุ่งนี้/, () => { date = iso(addDays(now, 1)); }) ||
    take(/(\d{1,2})\s*[\/\-]\s*(\d{1,2})(?:\s*[\/\-]\s*(\d{2,4}))?/, m => {
      let y = m[3] ? Number(m[3]) : now.getFullYear();
      if (y < 100) y += 2000;
      if (y > 2400) y -= 543;               // Buddhist year
      let dt = new Date(y, Number(m[2]) - 1, Number(m[1]));
      if (!m[3] && dt < fromIso(iso(now))) dt = new Date(y + 1, Number(m[2]) - 1, Number(m[1]));
      date = iso(dt);
    }) ||
    take(new RegExp('(\\d{1,2})\\s*(' + MON_FULL.join('|') + '|' + MON.map(x => x.replace(/\./g, '\\.')).join('|') + ')'), m => {
      let mi = MON_FULL.indexOf(m[2]); if (mi < 0) mi = MON.indexOf(m[2]);
      let dt = new Date(now.getFullYear(), mi, Number(m[1]));
      if (dt < fromIso(iso(now))) dt.setFullYear(dt.getFullYear() + 1);
      date = iso(dt);
    }) ||
    take(/(?:วัน)?(อาทิตย์|จันทร์|อังคาร|พุธ|พฤหัส(?:บดี)?|ศุกร์|เสาร์)(\s*หน้า)?/, m => {
      const want = DOW_FULL.findIndex(d => d.startsWith(m[1]));
      let diff = (want - now.getDay() + 7) % 7;
      if (m[2]) diff += diff === 0 ? 7 : 7;
      date = iso(addDays(now, diff));
    });

    // ---- time ----
    take(/(\d{1,2})[:.](\d{2})\s*(น\.|นาฬิกา)?/, m => { time = pad(Math.min(23, m[1])) + ':' + m[2]; }) ||
    take(/เที่ยง(คืน)?/, m => { time = m[1] ? '00:00' : '12:00'; }) ||
    take(/บ่าย\s*(\d{1,2})?(\s*โมง)?(\s*ครึ่ง)?/, m => { const h = m[1] ? Number(m[1]) : 1; time = pad(12 + h) + (m[3] ? ':30' : ':00'); }) ||
    take(/(\d{1,2})\s*ทุ่ม(\s*ครึ่ง)?/, m => { time = pad(Math.min(23, 18 + Number(m[1]))) + (m[2] ? ':30' : ':00'); }) ||
    take(/ตี\s*(\d{1,2})(\s*ครึ่ง)?/, m => { time = pad(Number(m[1])) + (m[2] ? ':30' : ':00'); }) ||
    take(/(\d{1,2})\s*โมง(เช้า|เย็น)?(\s*ครึ่ง)?/, m => {
      let h = Number(m[1]);
      if (m[2] === 'เย็น' && h < 12) h += 12;
      time = pad(h) + (m[3] ? ':30' : ':00');
    });

    const kind = /เดดไลน์|deadline|กำหนดส่ง|ส่งงาน|ส่ง|ภายใน|ต้องเสร็จ/i.test(text) ? 'due' : 'meet';
    let title = s.replace(/\s+/g, ' ').replace(/^ ?(นัด|เดดไลน์)\s*/, '').replace(/\s(ตอน|เวลา|วันที่)\s/g, ' ').trim();
    return { title, date, time, kind };
  }

  global.Thai = { DOW, DOW_FULL, MON, MON_FULL, pad, iso, fromIso, addDays, nice, rel, remindLabel, parse };
})(window);
