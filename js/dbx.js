// Database helpers shared by the staff modules.
//  - write(): set with a timeout so a stuck write is reported instead of hanging silently
//  - migrate(): documents first created outside the page (by Claude's migration) never
//    accepted page writes, so the page copies them to new documents it creates itself.
(function (global) {
  'use strict';
  const timeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej({ code: 'timeout', message: 'ฐานข้อมูลไม่ตอบภายใน ' + (ms / 1000) + ' วินาที (อาจมีหน้าต่างขออนุญาตค้าง: ☰ → 🚪 ตั้งค่า → 🧹 ข้อมูล → 🔓)' }), ms))]);
  const DBX = {
    write(db, path, data, ms = 10000) { return timeout(db.doc(path).set(JSON.parse(JSON.stringify(data))), ms); },
    // read `path`; if missing, read `legacy`, copy it to `path` and return it
    async migrate(db, path, legacy) {
      const a = await timeout(db.doc(path).get(), 10000);
      if (a.exists) return a.data();
      const b = await timeout(db.doc(legacy).get(), 10000);
      if (!b.exists) return null;
      const d = b.data();
      try { await DBX.write(db, path, d); } catch (e) { /* keep using the copy in memory; next save retries */ }
      return d;
    },
    msg: e => (e && (e.code ? e.code + (e.message ? ': ' + e.message : '') : e.message)) || String(e),
  };
  global.DBX = DBX;
})(window);
