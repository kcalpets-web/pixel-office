// One-screen layout helpers: paged lists that shrink until the view fits
// without scrolling, and small segmented tabs.
(function (global) {
  'use strict';
  const START = 12;
  const UI = {
    per: {},      // rows per page, per list key
    pg: {},       // current page, per list key
    tab: {},      // selected tab, per tabs key
    used: [],
    begin() { this.used = []; this.per = {}; },
    // rows: array of HTML strings
    list(key, rows, empty) {
      if (!this.used.includes(key)) this.used.push(key);
      const n = rows.length, per = this.per[key] ?? START;
      const pages = Math.max(1, Math.ceil(n / per));
      const p = Math.min(this.pg[key] || 0, pages - 1); this.pg[key] = p;
      const body = n ? rows.slice(p * per, (p + 1) * per).join('') : '<div class="empty">' + (empty || 'ไม่มีรายการ') + '</div>';
      const pager = pages > 1 ? '<div class="pager"><button class="ic" data-pg="' + key + ':-1"' + (p ? '' : ' disabled') + '>◀</button><span>' + (p + 1) + ' / ' + pages + '</span><button class="ic" data-pg="' + key + ':1"' + (p < pages - 1 ? '' : ' disabled') + '>▶</button></div>' : '';
      return body + pager;
    },
    // tabs: [[value, label], ...] → segmented buttons
    tabs(key, items, def) {
      const cur = this.get(key, def != null ? def : items[0][0]);
      return '<div class="seg tabs">' + items.map(([v, l]) => '<button data-tab="' + key + ':' + v + '" class="' + (String(v) === String(cur) ? 'on' : '') + '">' + l + '</button>').join('') + '</div>';
    },
    get(key, def) { return this.tab[key] != null ? this.tab[key] : def; },
    // shrink paged lists until el fits its box
    fit(el, render) {
      for (let i = 0; i < 40 && el.scrollHeight > el.clientHeight + 1; i++) {
        // shrink only lists that still show more rows than fit; never below 1
        const keys = this.used.filter(k => (this.per[k] ?? START) > 1);
        if (!keys.length) break;
        keys.forEach(k => { this.per[k] = (this.per[k] ?? START) - 1; });
        render();
      }
    },
    // handle pager/tab clicks; returns true if handled
    click(ev) {
      const pg = ev.target.closest('[data-pg]');
      if (pg) { const [k, d] = pg.dataset.pg.split(':'); this.pg[k] = (this.pg[k] || 0) + Number(d); return true; }
      const tb = ev.target.closest('[data-tab]');
      if (tb) { const i = tb.dataset.tab.indexOf(':'); this.tab[tb.dataset.tab.slice(0, i)] = tb.dataset.tab.slice(i + 1); return true; }
      return false;
    },
  };
  global.UI = UI;
})(window);
