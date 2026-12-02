// 2.5D isometric pixel office. Shapes are rasterised by hand (no anti-aliasing)
// on a small logical canvas, then scaled up with smoothing off.
(function (global) {
  'use strict';

  const W = 232, H = 176;
  const N = 9;                 // room is N x N tiles
  const TW = 24, TH = 12, ZU = 10; // tile width/height, px per height unit
  const OX = W / 2, OY = 58;   // screen position of the back corner (0,0,0)

  const C = {
    ol: '#2b2134', bg: '#2b2134',
    wallL: '#7fb7b0', wallL2: '#6aa29b', wallR: '#f0b27a', wallR2: '#de9c63', wallTop: '#f7efe2',
    floorA: '#cfe3d9', floorB: '#b4d2c6',
    wood: '#e8c48f', wood2: '#c99a62', wood3: '#a97a46',
    metal: '#b7c0cc', metal2: '#8d97a6', metal3: '#dfe5ec', screen: '#5ad0c0', screen2: '#2f8f9a',
    chair: '#4a4c66', chair2: '#5f6283', chair3: '#383a52',
    sky: '#a9def4', sky2: '#d8f2fb', frame: '#ffffff',
    green: '#5fae5a', green2: '#3f8a45', green3: '#8ccf7e', pot: '#e7e1d6', pot2: '#c9c0b0',
    red: '#e0575b', gold: '#f2c14e', paper: '#fffdf4',
    rug: '#7a6fb0', rug2: '#978cc9',
    skin: '#f6cfa8', skin2: '#e0a985', eye: '#2b2134', blush: '#f29a9a', mouth: '#b4505c', shoe: '#3a2a30',
  };

  // ---------- low level pixel drawing ----------
  const P = (x, y, z = 0) => [OX + (x - y) * TW / 2, OY + (x + y) * TH / 2 - z * ZU];

  function fillPoly(g, pts, col) {
    g.fillStyle = col;
    let y0 = Infinity, y1 = -Infinity;
    pts.forEach(p => { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); });
    for (let y = Math.floor(y0); y < Math.ceil(y1); y++) {
      const sy = y + 0.5, xs = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        if ((a[1] <= sy && b[1] > sy) || (b[1] <= sy && a[1] > sy)) xs.push(a[0] + (sy - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
      }
      xs.sort((p, q) => p - q);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const xa = Math.round(xs[i]), xb = Math.round(xs[i + 1]);
        if (xb > xa) g.fillRect(xa, y, xb - xa, 1);
      }
    }
  }

  function line(g, a, b, col) {
    g.fillStyle = col;
    let x0 = Math.round(a[0]), y0 = Math.round(a[1]);
    const x1 = Math.round(b[0]), y1 = Math.round(b[1]);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let e = dx + dy;
    for (;;) {
      g.fillRect(x0, y0, 1, 1);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * e;
      if (e2 >= dy) { e += dy; x0 += sx; }
      if (e2 <= dx) { e += dx; y0 += sy; }
    }
  }

  // box at (x,y,z) with size (w,d,h); col = {t, l, r} top / +y face / +x face
  function box(g, x, y, z, w, d, h, col, outline = true) {
    const top = [P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h)];
    const left = [P(x, y + d, z + h), P(x + w, y + d, z + h), P(x + w, y + d, z), P(x, y + d, z)];
    const right = [P(x + w, y, z + h), P(x + w, y + d, z + h), P(x + w, y + d, z), P(x + w, y, z)];
    if (h > 0) { fillPoly(g, left, col.l); fillPoly(g, right, col.r); }
    fillPoly(g, top, col.t);
    if (!outline) return;
    if (h > 0) {
      line(g, P(x + w, y + d, z + h), P(x + w, y + d, z), col.e || shade(col.l));
      line(g, P(x, y + d, z + h), P(x + w, y + d, z + h), col.e || shade(col.t));
      line(g, P(x + w, y + d, z + h), P(x + w, y, z + h), col.e || shade(col.t));
    }
    const hex = [P(x, y, z + h), P(x + w, y, z + h), P(x + w, y, z), P(x + w, y + d, z), P(x, y + d, z), P(x, y + d, z + h)];
    for (let i = 0; i < hex.length; i++) line(g, hex[i], hex[(i + 1) % hex.length], C.ol);
  }

  // flat quad on the floor plane (z) – rugs, shadows
  function floorQuad(g, x, y, w, d, col, z = 0) {
    fillPoly(g, [P(x, y, z), P(x + w, y, z), P(x + w, y + d, z), P(x, y + d, z)], col);
  }
  // rect on the right-back wall (plane y=0), from x0..x1, z0..z1
  function wallY(g, x0, x1, z0, z1, col, ol) {
    const q = [P(x0, 0, z1), P(x1, 0, z1), P(x1, 0, z0), P(x0, 0, z0)];
    fillPoly(g, q, col);
    if (ol) for (let i = 0; i < 4; i++) line(g, q[i], q[(i + 1) % 4], ol);
  }
  // rect on the left-back wall (plane x=0), from y0..y1, z0..z1
  function wallX(g, y0, y1, z0, z1, col, ol) {
    const q = [P(0, y0, z1), P(0, y1, z1), P(0, y1, z0), P(0, y0, z0)];
    fillPoly(g, q, col);
    if (ol) for (let i = 0; i < 4; i++) line(g, q[i], q[(i + 1) % 4], ol);
  }

  function shade(hex) {
    const n = parseInt(hex.slice(1), 16);
    const f = v => Math.max(0, Math.round(v * 0.82)).toString(16).padStart(2, '0');
    return '#' + f(n >> 16) + f((n >> 8) & 255) + f(n & 255);
  }

  // ---------- character sprites ----------
  function mk(w, h) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'); x.imageSmoothingEnabled = false; return [c, x];
  }
  function sprite(w, h, draw) {
    const [c, x] = mk(w + 2, h + 2);
    const r = (px, py, pw, ph, col) => { x.fillStyle = col; x.fillRect(px + 1, py + 1, pw, ph); };
    draw(r);
    const d = x.getImageData(0, 0, w + 2, h + 2).data;
    const a = (i, j) => (i < 0 || j < 0 || i >= w + 2 || j >= h + 2) ? 0 : d[(j * (w + 2) + i) * 4 + 3];
    x.fillStyle = C.ol;
    const out = [];
    for (let j = 0; j < h + 2; j++) for (let i = 0; i < w + 2; i++)
      if (!a(i, j) && (a(i - 1, j) || a(i + 1, j) || a(i, j - 1) || a(i, j + 1))) out.push([i, j]);
    out.forEach(([i, j]) => x.fillRect(i, j, 1, 1));
    return c;
  }
  function flip(src) {
    const [c, x] = mk(src.width, src.height);
    x.translate(src.width, 0); x.scale(-1, 1); x.drawImage(src, 0, 0); return c;
  }
  const rr = (r, x, y, w, h, col) => { r(x + 1, y, w - 2, h, col); r(x, y + 1, w, h - 2, col); };

  // look: {hair, hair2, top, top2, bun, glasses, short}
  function personFront(L, step, blink, talk) {
    return sprite(16, 24, (r) => {
      if (L.bun) { rr(r, 5, 0, 6, 4, L.hair); r(6, 1, 2, 1, L.hair2); }
      rr(r, 1, 3, 14, L.short ? 10 : 13, L.hair);
      rr(r, 3, 6, 10, 9, C.skin);
      r(3, 5, 10, 3, L.hair); r(4, 4, 3, 1, L.hair2);
      r(3, 8, 1, 1, L.hair); r(12, 8, 1, 1, L.hair); r(7, 8, 2, 1, L.hair);
      if (!L.short) { r(1, 7, 2, 10, L.hair); r(13, 7, 2, 10, L.hair); }
      else { r(2, 7, 1, 4, L.hair); r(13, 7, 1, 4, L.hair); }
      if (blink) { r(5, 11, 2, 1, C.eye); r(9, 11, 2, 1, C.eye); }
      else { r(5, 9, 2, 3, C.eye); r(9, 9, 2, 3, C.eye); r(5, 9, 1, 1, '#fff'); r(9, 9, 1, 1, '#fff'); }
      if (L.glasses) { r(4, 9, 4, 1, C.ol); r(8, 9, 4, 1, C.ol); r(4, 11, 1, 1, C.ol); r(11, 11, 1, 1, C.ol); }
      r(4, 12, 1, 1, C.blush); r(11, 12, 1, 1, C.blush);
      r(7, 13, 2, talk ? 2 : 1, C.mouth);
      rr(r, 4, 15, 8, 6, L.top);
      r(7, 15, 2, 2, '#ffffff');
      if (L.badge) r(10, 17, 1, 1, C.gold);
      const sw = step === 1 ? 1 : step === 3 ? -1 : 0;
      r(3, 16 + sw, 1, 4, L.top2); r(12, 16 - sw, 1, 4, L.top2);
      r(3, 20 + sw, 1, 1, C.skin); r(12, 20 - sw, 1, 1, C.skin);
      r(5, 20, 6, 1, L.top2);
      const l = step === 1 ? 1 : 0, rt = step === 3 ? 1 : 0;
      r(5, 21, 2, 2 - l, L.legs || C.skin); r(9, 21, 2, 2 - rt, L.legs || C.skin);
      r(5, 23 - l, 2, 1, C.shoe); r(9, 23 - rt, 2, 1, C.shoe);
    });
  }
  function personBack(L, step) {
    return sprite(16, 24, (r) => {
      if (L.bun) { rr(r, 5, 0, 6, 4, L.hair); r(6, 1, 2, 1, L.hair2); }
      rr(r, 1, 3, 14, L.short ? 11 : 14, L.hair);
      r(4, 5, 4, 1, L.hair2); r(3, 7, 1, 5, L.hair2);
      if (L.short) rr(r, 4, 12, 8, 3, C.skin2);
      rr(r, 4, 15, 8, 6, L.top); r(4, 15, 8, 1, L.top2);
      const sw = step === 1 ? 1 : step === 3 ? -1 : 0;
      r(3, 16 + sw, 1, 4, L.top2); r(12, 16 - sw, 1, 4, L.top2);
      r(5, 20, 6, 1, L.top2);
      const l = step === 1 ? 1 : 0, rt = step === 3 ? 1 : 0;
      r(5, 21, 2, 2 - l, L.legs || C.skin); r(9, 21, 2, 2 - rt, L.legs || C.skin);
      r(5, 23 - l, 2, 1, C.shoe); r(9, 23 - rt, 2, 1, C.shoe);
    });
  }

  const cache = new Map();
  function cached(key, fn) { if (!cache.has(key)) cache.set(key, fn()); return cache.get(key); }

  // ---------- staff (AI agents) ----------
  const STAFF = {
    secretary: { name: 'กฐิน', role: 'เลขา', look: { hair: '#5b3a2c', hair2: '#7d5440', top: '#4b6fa8', top2: '#38568a', bun: 1, badge: 1 } },
    archivist: { name: 'มะยม', role: 'ฝ่ายเอกสาร', look: { hair: '#2e2a3a', hair2: '#4a4560', top: '#5fae5a', top2: '#3f8a45', glasses: 1, short: 1, legs: '#4a4c66' } },
    notifier:  { name: 'เป็นสุข', role: 'ฝ่ายแจ้งเตือน', look: { hair: '#c96a3a', hair2: '#e08a55', top: '#f2a03d', top2: '#d0802a', short: 1, legs: '#4a4c66' } },
    accountant: { name: 'ออมสิน', role: 'ฝ่ายบัญชี', look: { hair: '#e9a7b8', hair2: '#f6c6d2', top: '#3fb0a0', top2: '#2c8a7d', bun: 1, legs: '#4a4c66' } },
    reporter:  { name: 'บังเอิญ', role: 'ฝ่ายรายงาน', look: { hair: '#1f1b2b', hair2: '#3b3550', top: '#9b6fd1', top2: '#7a52b0', glasses: 1, legs: '#4a4c66' } },
  };

  // desks: desk box, seat spot (feet, where the agent sits), facing down toward viewer
  const DESKS = {
    secretary: { x: 2.6, y: 3.4, w: 2.0, d: 0.9, seat: [3.6, 2.85] },
    archivist: { x: 6.4, y: 1.7, w: 1.8, d: 0.9, seat: [7.3, 1.2] },
    notifier:  { x: 0.8, y: 6.2, w: 1.8, d: 0.9, seat: [1.7, 5.65] },
    reporter:  { x: 6.0, y: 5.0, w: 1.8, d: 0.9, seat: [6.9, 4.45] },
    accountant: { x: 6.9, y: 6.95, w: 1.6, d: 0.85, seat: [7.7, 6.42], piggy: 1 },
  };

  // where agents walk to for each job
  const SPOTS = {
    calendar: [0.7, 3.6], cabinet: [7.9, 0.95], door: [0.7, 1.6], board: [5.9, 0.75], cooler: [0.8, 8.3],
  };

  // ---------- scene ----------
  const wood = { t: C.wood, l: C.wood2, r: C.wood3 };
  const metal = { t: C.metal3, l: C.metal, r: C.metal2 };
  const chairC = { t: C.chair2, l: C.chair, r: C.chair3 };

  function drawRoom(g, now) {
    g.fillStyle = C.bg; g.fillRect(0, 0, W, H);
    // floor
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) floorQuad(g, i, j, 1, 1, (i + j) % 2 ? C.floorA : C.floorB);
    // walls (thin boxes behind the floor edge)
    const WH = 4.6;
    box(g, -0.25, -0.25, 0, 0.25, N + 0.25, WH, { t: C.wallTop, l: C.wallL, r: C.wallL }, false);
    box(g, 0, -0.25, 0, N, 0.25, WH, { t: C.wallTop, l: C.wallR, r: C.wallR }, false);
    // wall faces: x=0 plane (left), y=0 plane (right)
    wallX(g, 0, N, 0, WH, C.wallL); wallY(g, 0, N, 0, WH, C.wallR);
    // skirting
    wallX(g, 0, N, 0, 0.35, C.wallL2); wallY(g, 0, N, 0, 0.35, C.wallR2);
    // wall edges
    line(g, P(0, 0, 0), P(0, 0, WH), shade(C.wallR));
    [[P(-0.25, -0.25, WH), P(-0.25, N, WH)], [P(-0.25, -0.25, WH), P(N, -0.25, WH)],
     [P(-0.25, N, WH), P(-0.25, N, 0)], [P(N, -0.25, WH), P(N, -0.25, 0)],
     [P(-0.25, N, 0), P(0, N, 0)], [P(N, -0.25, 0), P(N, 0, 0)],
     [P(-0.25, N, WH), P(0, N, WH)], [P(N, -0.25, WH), P(N, 0, WH)],
     [P(0, N, WH), P(0, N, 0)], [P(N, 0, WH), P(N, 0, 0)],
     [P(0, N, 0), P(N, N, 0)], [P(N, 0, 0), P(N, N, 0)]].forEach(([a, b]) => line(g, a, b, C.ol));

    // right wall: window, clock, picture
    wallY(g, 1.2, 3.4, 1.8, 3.9, C.frame, C.ol);
    wallY(g, 1.35, 3.25, 1.95, 3.75, C.sky);
    wallY(g, 1.35, 3.25, 3.2, 3.75, C.sky2);
    wallY(g, 2.25, 2.35, 1.95, 3.75, C.frame); wallY(g, 1.35, 3.25, 2.8, 2.9, C.frame);
    wallY(g, 3.9, 4.6, 3.0, 3.8, C.paper, C.ol);
    // KPI board (reporter): three bars from this month's progress
    wallY(g, 4.9, 6.9, 1.7, 3.8, C.wood3, C.ol);
    wallY(g, 5.0, 6.8, 1.8, 3.7, C.paper);
    wallY(g, 5.0, 6.8, 3.45, 3.7, '#9b6fd1');
    const kpi = (kpiNow || [0.62, 0.45, 0.7]).map(v => Math.max(0.03, Math.min(1, v || 0)));
    [C.gold, '#9b6fd1', C.green].forEach((col, i) => {
      const x0 = 5.25 + i * 0.52;
      wallY(g, x0, x0 + 0.36, 1.95, 1.95 + 1.35 * kpi[i], col, C.ol);
    });
    wallY(g, 5.0, 6.8, 3.0, 3.03, C.red);
    // second window
    wallY(g, 7.3, 8.6, 1.8, 3.9, C.frame, C.ol);
    wallY(g, 7.45, 8.45, 1.95, 3.75, C.sky);
    wallY(g, 7.45, 8.45, 3.2, 3.75, C.sky2);
    wallY(g, 7.9, 8.0, 1.95, 3.75, C.frame);
    const hand = (frac, len, col) => {
      const a = frac * Math.PI * 2;
      line(g, P(4.25, 0, 3.4), P(4.25 + Math.sin(a) * len, 0, 3.4 + Math.cos(a) * len), col);
    };
    hand(((now.getHours() % 12) + now.getMinutes() / 60) / 12, 0.2, C.ol);
    hand(now.getMinutes() / 60, 0.32, C.red);
    // left wall: door, calendar, picture
    wallX(g, 1.0, 2.2, 0, 3.0, C.wood2, C.ol);
    wallX(g, 1.15, 2.05, 0.15, 2.85, C.wood);
    wallX(g, 1.85, 1.95, 1.4, 1.6, C.gold);
    wallX(g, 3.0, 4.2, 1.8, 3.6, C.paper, C.ol);
    wallX(g, 3.0, 4.2, 3.2, 3.6, C.red);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
      const y = 3.12 + i * 0.27, z = 2.1 + j * 0.33;
      const mark = (i === 1 && j === 2) ? C.red : (i === 3 && j === 1) ? C.gold : (i === 2 && j === 0) ? C.green : '#d9cfc0';
      wallX(g, y, y + 0.16, z, z + 0.18, (i === now.getDay() % 4 && j === 1) ? C.ol : mark);
    }
    wallX(g, 5.0, 6.2, 2.2, 3.4, C.wallTop, C.ol); wallX(g, 5.15, 6.05, 2.35, 3.25, C.rug2);
    wallX(g, 5.15, 5.6, 2.35, 2.8, C.gold);
    wallX(g, 7.0, 8.4, 2.0, 3.6, C.wallTop, C.ol); wallX(g, 7.15, 8.25, 2.15, 3.45, '#bfe3f2');
    wallX(g, 7.15, 8.25, 2.15, 2.6, C.green3); wallX(g, 7.6, 8.0, 2.6, 3.0, C.green);
    // rug
    floorQuad(g, 5.5, 4.0, 2.9, 2.6, C.rug); floorQuad(g, 5.7, 4.2, 2.5, 2.2, C.rug2);
    floorQuad(g, 3.6, 6.9, 3.6, 2.0, '#e8c48f'); floorQuad(g, 3.75, 7.05, 3.3, 1.7, '#f3dcae');
  }

  // returns list of drawables with depth key
  function furniture(g) {
    const L = [];
    const add = (key, fn) => L.push({ key, fn });
    // filing cabinet against right wall
    add(0.6 + 8.4, () => {
      box(g, 7.3, 0.05, 0, 1.2, 0.55, 2.4, metal);
      for (let k = 0; k < 3; k++) {
        const z = 0.25 + k * 0.72;
        const q = [P(7.42, 0.6, z + 0.6), P(8.38, 0.6, z + 0.6), P(8.38, 0.6, z), P(7.42, 0.6, z)];
        fillPoly(g, q, C.metal3); line(g, q[0], q[1], C.metal2); line(g, q[3], q[2], C.metal2);
        line(g, P(7.75, 0.6, z + 0.35), P(8.05, 0.6, z + 0.35), C.ol);
      }
      box(g, 7.4, 0.1, 2.4, 0.3, 0.35, 0.3, { t: C.gold, l: C.gold, r: shade(C.gold) });
      box(g, 7.8, 0.1, 2.4, 0.25, 0.35, 0.45, { t: C.red, l: C.red, r: shade(C.red) });
    });
    // water cooler near door
    add(0.1 + 8.5, () => {
      box(g, 0.15, 8.0, 0, 0.6, 0.6, 1.6, metal);
      box(g, 0.25, 8.1, 1.6, 0.4, 0.4, 0.6, { t: '#d9f1fb', l: '#8fd0f0', r: '#6bb6e0' });
    });
    // big plant back corner + front
    const plant = (x, y, s) => add(x + y + 0.5, () => {
      box(g, x, y, 0, 0.6 * s, 0.6 * s, 0.7 * s, { t: C.pot2, l: C.pot, r: C.pot2 });
      const [cx, cy] = P(x + 0.3 * s, y + 0.3 * s, 0.7 * s);
      const disc = (dx, dy, rad, col) => {
        g.fillStyle = col;
        for (let j = -rad; j <= rad; j++) {
          const hw = Math.round(Math.sqrt(rad * rad - j * j));
          g.fillRect(Math.round(cx + dx - hw), Math.round(cy + dy + j), hw * 2 + 1, 1);
        }
      };
      const blobs = [[-4, -9, 5], [4, -9, 5], [0, -15, 5], [-1, -6, 5]].map(([a, b, c]) => [a * s, b * s, Math.round(c * s)]);
      blobs.forEach(([a, b, c]) => disc(a, b, c + 1, C.ol));
      blobs.forEach(([a, b, c]) => disc(a, b, c, C.green));
      blobs.forEach(([a, b, c]) => disc(a + 1, b + 1, c - 2, C.green2));
      blobs.forEach(([a, b, c]) => disc(a - 1, b - 2, Math.max(1, c - 4), C.green3));
    });
    plant(0.15, 0.15, 1.3);
    plant(8.3, 3.3, 1);
    plant(8.3, 8.25, 0.9);
    // meeting corner: round-ish table + stools
    add(4.4 + 7.3 + 1, () => {
      box(g, 4.4, 7.3, 0, 1.6, 1.0, 1.0, { t: C.wood, l: C.wood2, r: C.wood3 });
      box(g, 4.75, 7.55, 1.0, 0.5, 0.35, 0.02, { t: C.paper, l: C.paper, r: C.paper });
      box(g, 5.45, 7.5, 1.0, 0.2, 0.2, 0.25, { t: '#6b4228', l: C.paper, r: C.pot2 });
    });
    [[3.95, 7.6], [6.2, 7.6], [5.0, 8.5]].forEach(([x, y]) => add(x + y + 0.4, () =>
      box(g, x, y, 0, 0.38, 0.38, 0.6, { t: C.gold, l: '#d9a23a', r: '#b9862b' })));
    // desks
    Object.values(DESKS).forEach((d) => {
      // chair behind desk (drawn before the agent)
      add(d.seat[0] + d.seat[1] - 0.3, () => {
        box(g, d.seat[0] - 0.35, d.seat[1] - 0.45, 0, 0.7, 0.2, 1.9, chairC);
      });
      add(d.x + d.y + d.w + d.d - 0.2, () => {
        box(g, d.x, d.y, 0, d.w, d.d, 1.1, wood);
        // monitor (back side), facing the agent
        box(g, d.x + 0.3, d.y + 0.25, 1.1, 0.9, 0.1, 0.9, { t: C.metal2, l: C.metal, r: C.metal2 });
        box(g, d.x + 0.65, d.y + 0.35, 1.1, 0.2, 0.15, 0.25, metal);
        // papers / mug
        box(g, d.x + d.w - 0.55, d.y + 0.35, 1.1, 0.4, 0.35, 0.05, { t: C.paper, l: C.paper, r: C.pot2 });
        box(g, d.x + d.w - 0.3, d.y + 0.1, 1.1, 0.18, 0.18, 0.25, { t: '#6b4228', l: C.paper, r: C.pot2 });
        if (d.piggy) {   // pink piggy bank
          const pk = { t: '#f7b6c8', l: '#ef93ad', r: '#d97391' };
          box(g, d.x + 1.05, d.y + 0.5, 1.1, 0.42, 0.3, 0.3, pk);
          box(g, d.x + 1.47, d.y + 0.58, 1.18, 0.07, 0.14, 0.12, { t: '#ef93ad', l: '#d97391', r: '#c45f7e' });
          box(g, d.x + 1.15, d.y + 0.55, 1.4, 0.08, 0.08, 0.06, pk);
          box(g, d.x + 1.17, d.y + 0.62, 1.4, 0.14, 0.03, 0.005, { t: C.ol, l: C.ol, r: C.ol }, false);
        }
      });
    });
    return L;
  }

  let roomCv = null, roomKey = '', kpiNow = null;
  // state: {t, now, agents:{id:{x,y,dir,walking,sit,talk}}}
  function drawScene(g, state = {}) {
    const t = state.t || 0, now = state.now || new Date();
    g.imageSmoothingEnabled = false;
    kpiNow = state.kpi || null;
    const key = now.getDate() + ':' + now.getHours() + ':' + now.getMinutes() + ':' + JSON.stringify(kpiNow);
    if (roomKey !== key) {
      if (!roomCv) { roomCv = document.createElement('canvas'); roomCv.width = W; roomCv.height = H; }
      drawRoom(roomCv.getContext('2d'), now); roomKey = key;
    }
    g.drawImage(roomCv, 0, 0);
    const L = furniture(g);
    Object.entries(STAFF).forEach(([id, s], idx) => {
      const a = (state.agents && state.agents[id]) || { x: DESKS[id].seat[0], y: DESKS[id].seat[1], dir: 'down', sit: true };
      const blink = (Math.floor(t / 100 + idx * 13) % 40) === 39;
      const talk = a.talk && (Math.floor(t / 140) % 2) === 0;
      const step = a.walking ? Math.floor(t / 150) % 4 : 0;
      const bob = a.sit && !a.talk ? (Math.floor(t / 600 + idx) % 2) : 0;
      let spr;
      if (a.dir === 'up') spr = cached(id + 'b' + step, () => personBack(s.look, step));
      else spr = cached(id + 'f' + step + blink + talk, () => personFront(s.look, step, blink, talk));
      if (a.dir === 'left') spr = cached(id + 'fl' + step + blink + talk, () => flip(spr));
      L.push({ key: a.x + a.y, fn: () => {
        const [sx, sy] = P(a.x, a.y, a.sit ? 0.7 : 0);
        g.drawImage(spr, Math.round(sx - 9), Math.round(sy - 25 + bob));
      } });
    });
    L.sort((p, q) => p.key - q.key).forEach(i => i.fn());
  }

  // screen position (logical px) above an agent's head, for HTML labels
  function headPos(id, a) {
    a = a || { x: DESKS[id].seat[0], y: DESKS[id].seat[1], sit: true };
    const [sx, sy] = P(a.x, a.y, a.sit ? 0.7 : 0);
    return [sx, sy - 27];
  }

  // tap targets in logical px: wall objects + furniture
  function bbox(pts) {
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    const x = Math.min(...xs), y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }
  const HOT = {
    calendar: bbox([P(0, 3.0, 3.6), P(0, 4.2, 3.6), P(0, 3.0, 1.8), P(0, 4.2, 1.8)]),
    door: bbox([P(0, 1.0, 3.0), P(0, 2.2, 3.0), P(0, 1.0, 0), P(0, 2.2, 0)]),
    clock: bbox([P(3.9, 0, 3.8), P(4.6, 0, 3.8), P(3.9, 0, 3.0), P(4.6, 0, 3.0)]),
    cabinet: bbox([P(7.3, 0.05, 2.9), P(8.5, 0.05, 2.9), P(8.5, 0.6, 0), P(7.3, 0.6, 0)]),
    board: bbox([P(4.9, 0, 3.8), P(6.9, 0, 3.8), P(4.9, 0, 1.7), P(6.9, 0, 1.7)]),
    window: bbox([P(1.2, 0, 3.9), P(3.4, 0, 3.9), P(1.2, 0, 1.8), P(3.4, 0, 1.8)]),
  };

  global.IsoOffice = { W, H, C, P, STAFF, DESKS, SPOTS, HOT, drawScene, headPos };
})(window);
