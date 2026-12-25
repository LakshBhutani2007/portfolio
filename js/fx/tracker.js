// Tracker (round 4): an analyst's instrument over the Mocklytics word-of-mouth network.
// From u 0.56 of the Mocklytics hold, brackets lock onto clusters of the 700-node mock-users form
// as word of mouth lights them, each with a live reading (projected x and y in viewport
// units, depth in the form), hairline links that run along the form's own word-of-mouth edges,
// and one count line. As Mocklytics retires and the clusters go dark, the locks let go.
// It only reads the grain engine (site.engine.raw._state); it never drives it.
// One fixed canvas just above #grains and below main, so the page text always sits on top.
// Brackets are the same proportions as vision.js, so the site has one instrument.
// Dev: ?trkdbg=1 draws all 700 projected centres; ?trku=0.7 pretends the hold is at u 0.7;
//      ?trkslow=8 runs the snap and release animations 8x slower.

import { mulberry32 } from '../grains-forms.js';

const K = 700;
const SEC = 'mocklytics';
const FORM = 'mock-users';
const U_ON = 0.56; // the blend to mock-users completes here (main.js CH.mocklytics)
const Q_MAX = 0.8; // locks are chosen from word-of-mouth order 0..0.8, so all are on by u 0.69
const MINUS = '−';
const DEG = Math.PI / 180;

const qs = new URLSearchParams(location.search);
const DBG = qs.get('trkdbg') === '1';
const FAKE_U = qs.has('trku') ? Math.max(0, Math.min(1, +qs.get('trku') || 0)) : null;
const SLOW = Math.max(1, Math.min(20, +qs.get('trkslow') || 1));

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const remap = (v, a, b) => clamp01((v - a) / (b - a));
// --ease-out cubic-bezier(0.23, 1, 0.32, 1), close enough for 160 ms
const easeOut = (p) => 1 - Math.pow(1 - p, 4);
// a slight overshoot for the snap (dips about 4% under its final size)
const backOut = (p) => { const s = 1.1, q = p - 1; return 1 + (s + 1) * q * q * q + s * q * q; };

export async function init(site) {
  const S = (site && site.S) || {};
  const html = document.documentElement;
  const grains = document.getElementById('grains');
  const sec = site && site.secs && site.secs.find((s) => s.id === SEC);
  if (!grains || !sec) return;
  const reduced = !!(site && site.reduced);

  const root = getComputedStyle(html);
  const tok = (n, f) => root.getPropertyValue(n).trim() || f;
  const C = {
    night: tok('--night', '#060705'), ink: tok('--ink', '#EEF0EC'), ink2: tok('--ink-2', '#AEB1A6'),
    ink3: tok('--ink-3', '#7A7D72'), sodium: tok('--sodium', '#F2A04F'),
  };
  try { await document.fonts.load('600 13px "Mona Sans"'); } catch (e) { /* draw with whatever is there */ }

  // ---------------------------------------------------------------- the network (mirrors grains-forms.js)
  // This mirrors mockUsers() in js/grains-forms.js draw for draw (seed 700, K 700, RAD 1500, rejection
  // spacing, 2 or 3 nearest neighbours, BFS from node 0). If that function changes, change this too;
  // ?trkdbg=1 shows the projected centres over the grains to check by eye.
  const CX = new Float32Array(K), CY = new Float32Array(K), CZ = new Float32Array(K);
  const ORD = new Float32Array(K);
  const PAR = new Int16Array(K).fill(-1);
  const DEP = new Int16Array(K);
  const SORTED = new Float32Array(K); // ord values ascending, for the count line
  let ready = false;

  function buildGraph() {
    return new Promise((resolve) => {
      const R = mulberry32(700);
      const RAD = 1500;
      const cl = [];
      cl.push([0, 0, 0]);
      while (cl.length < K) {
        const r = RAD * Math.sqrt(R()) * (0.12 + 0.88 * R());
        const a = R() * Math.PI * 2;
        const x = Math.cos(a) * r, y = Math.sin(a) * r * 0.62;
        let ok = true;
        for (let j = Math.max(0, cl.length - 60); j < cl.length; j++) { const dx = cl[j][0] - x, dy = cl[j][1] - y; if (dx * dx + dy * dy < 900) { ok = false; break; } }
        if (ok) cl.push([x, y, (R() - 0.5) * 300]);
      }
      const nb = cl.map(() => []);
      let i = 0;
      // grains-forms.js sorts all 699 distances per node and takes the first 2 or 3; keeping the three
      // smallest in one pass gives the same neighbours in the same order (ties keep the lower index,
      // like the stable sort) at a fraction of the cost. 4 ms slices on plain timeouts, so it finishes
      // during the intro too (idle callbacks hardly ever come while the grains bake).
      const PX = new Float64Array(K), PY = new Float64Array(K);
      for (let j = 0; j < K; j++) { PX[j] = cl[j][0]; PY[j] = cl[j][1]; }
      const step = () => {
        const t0 = performance.now();
        do {
          const xi = PX[i], yi = PY[i];
          let d0 = Infinity, d1 = Infinity, d2 = Infinity, j0 = -1, j1 = -1, j2 = -1;
          for (let j = 0; j < K; j++) {
            if (j === i) continue;
            const dx = PX[j] - xi, dy = PY[j] - yi, d = dx * dx + dy * dy;
            if (d < d2) {
              if (d < d1) {
                d2 = d1; j2 = j1;
                if (d < d0) { d1 = d0; j1 = j0; d0 = d; j0 = j; } else { d1 = d; j1 = j; }
              } else { d2 = d; j2 = j; }
            }
          }
          const m = 2 + Math.floor(R() * 2);
          const near3 = [j0, j1, j2];
          for (let k = 0; k < m; k++) { nb[i].push(near3[k]); nb[near3[k]].push(i); }
          i++;
        } while (i < K && performance.now() - t0 < 4);
        if (i < K) { setTimeout(step, 0); return; }
        ORD.fill(-1);
        const q = [0]; ORD[0] = 0; let cnt = 0;
        const seen = new Uint8Array(K); seen[0] = 1;
        while (q.length) {
          const a = q.shift(); ORD[a] = cnt++ / (K - 1);
          for (const j of nb[a]) if (!seen[j]) { seen[j] = 1; q.push(j); PAR[j] = a; DEP[j] = DEP[a] + 1; }
        }
        for (let k = 0; k < K; k++) {
          if (ORD[k] < 0) ORD[k] = 1;
          CX[k] = cl[k][0]; CY[k] = cl[k][1]; CZ[k] = cl[k][2];
        }
        SORTED.set(ORD); SORTED.sort();
        RANK = Array.from({ length: K }, (_, k) => k).sort((a, b) => ORD[a] - ORD[b]);
        ready = true;
        resolve();
      };
      setTimeout(step, 0);
    });
  }
  let RANK = null; // node ids in word-of-mouth order

  // ---------------------------------------------------------------- DOM
  const cv = document.createElement('canvas');
  cv.className = 'trk trk-off';
  cv.setAttribute('aria-hidden', 'true');
  grains.insertAdjacentElement('afterend', cv);
  const ctx = cv.getContext('2d');
  const atlas = document.createElement('canvas');
  const actx = atlas.getContext('2d');

  // ---------------------------------------------------------------- layout and type
  let vw = 0, vh = 0, dpr = 1, W = 0, H = 0, phone = false, nLocks = 18;
  // type: two sizes in one atlas. 0 = readings (rows ink, ink-2, ink-3), 1 = count (rows ink, ink-2)
  const CHARS = '0123456789+' + MINUS + '.';
  const T = [
    { fs: 12, rows: 3, y0: 0, cw: 0, ch: 0, pad: 0, adv: new Float32Array(13), digitW: 0, signW: 0, dotW: 0, asc: 0 },
    { fs: 15, rows: 2, y0: 0, cw: 0, ch: 0, pad: 0, adv: new Float32Array(13), digitW: 0, signW: 0, dotW: 0, asc: 0 },
  ];
  // the count plate carries the one legend for the readings: " of 700 lit. Readings: x, y, depth."
  let countFont = '', restW = 0, litW = 0;
  const REST = ' of 700 lit.';
  let LEGEND = ' Readings: x, y, depth.';

  function buildAtlas() {
    T[0].fs = phone ? 14 : 12.5;
    T[1].fs = phone ? 14 : 15;
    let y = 0, maxW = 0;
    for (const t of T) {
      const px = Math.round(t.fs * dpr);
      actx.font = `560 ${px}px "Mona Sans", sans-serif`;
      let mw = 0;
      for (let c = 0; c < CHARS.length; c++) { t.adv[c] = actx.measureText(CHARS[c]).width; mw = Math.max(mw, t.adv[c]); }
      t.digitW = 0; for (let c = 0; c < 10; c++) t.digitW = Math.max(t.digitW, t.adv[c]);
      t.signW = Math.max(t.adv[10], t.adv[11]); t.dotW = t.adv[12];
      t.pad = Math.ceil(2 * dpr);
      t.cw = Math.ceil(mw) + t.pad * 2;
      t.ch = Math.ceil(px * 1.3);
      t.asc = Math.round(px * 0.98);
      t.y0 = y; y += t.ch * t.rows;
      maxW = Math.max(maxW, t.cw * CHARS.length);
    }
    atlas.width = maxW; atlas.height = y;
    actx.clearRect(0, 0, atlas.width, atlas.height);
    actx.textBaseline = 'alphabetic';
    for (const t of T) {
      const px = Math.round(t.fs * dpr);
      actx.font = `560 ${px}px "Mona Sans", sans-serif`;
      const cols = t.rows === 3 ? [C.ink, C.ink2, C.ink3] : [C.ink, C.ink2];
      cols.forEach((col, r) => {
        actx.fillStyle = col;
        for (let c = 0; c < CHARS.length; c++) actx.fillText(CHARS[c], c * t.cw + t.pad, t.y0 + r * t.ch + t.asc);
      });
    }
    countFont = `560 ${Math.round(T[1].fs * dpr)}px "Mona Sans", sans-serif`;
    ctx.font = countFont;
    LEGEND = phone ? ' Readings: x, y.' : ' Readings: x, y, depth.';
    litW = ctx.measureText(REST).width;
    restW = litW + ctx.measureText(LEGEND).width;
  }
  // one glyph from the atlas; digits sit centred in a fixed slot (canvas has no tabular-nums)
  function glyph(t, row, c, x, y) {
    const w = t.adv[c];
    const slot = c < 10 ? t.digitW : c < 12 ? t.signW : t.dotW;
    const dx = Math.round(x + (slot - w) / 2) - t.pad;
    ctx.drawImage(atlas, c * t.cw, t.y0 + row * t.ch, t.cw, t.ch, dx, Math.round(y), t.cw, t.ch);
    return slot;
  }

  // reading layout (device px): 3 numbers on desktop (x, y, depth) or 2 on the phone, no index
  let nf = 3, gapW = 0, numW = 0, readW = 0, readH = 0, readPad = 0, nSlots = 0;
  function readingMetrics() {
    const t = T[0];
    nf = phone ? 2 : 3;
    gapW = Math.round(t.digitW * (phone ? 0.75 : 1.15));
    numW = t.signW + t.digitW + t.dotW + t.digitW * 2;
    readPad = Math.round((phone ? 3 : 4) * dpr);
    readW = Math.ceil(nf * numW + (nf - 1) * gapW) + readPad * 2;
    readH = t.ch + Math.round(2 * dpr);
    nSlots = nf * 5;
  }

  function layout() {
    const nw = Math.max(1, grains.clientWidth || innerWidth), nh = Math.max(1, grains.clientHeight || innerHeight);
    // 1.5 is plenty for hairlines and 12 px figures, and the full-viewport store is half the size of 2x
    const nd = Math.min(1.5, window.devicePixelRatio || 1);
    if (nw === vw && nh === vh && nd === dpr && W) return false;
    vw = nw; vh = nh; dpr = nd;
    phone = vw < 600 || S.bp === 'm';
    nLocks = phone ? 5 : 8; // a few clear readings, not a cloud of numbers
    W = Math.round(vw * dpr); H = Math.round(vh * dpr);
    cv.width = W; cv.height = H;
    buildAtlas();
    readingMetrics();
    return true;
  }

  // ---------------------------------------------------------------- projection (mirrors grains.js / editorial.js)
  const SX = new Float32Array(K), SY = new Float32Array(K); // live, css px
  const RX = new Float32Array(K), RY = new Float32Array(K); // the hold's rest pose, css px
  let halfLong = 1;
  function eng() {
    const E = site.engine;
    const raw = E && E.raw;
    const st = raw && !raw.isStub && raw._state;
    if (!st || !html.classList.contains('grains-on')) return null;
    const f = st.forms && st.forms.get && st.forms.get(FORM);
    if (!f || !f.offset || !f.pivotLocal || !st.cam || !st.cam.yaw || !st.D) return null;
    return { st, f };
  }
  // F: form (yaw 0), C: camera. Writes viewport px into OX, OY.
  function project(f, C, OX, OY) {
    const s = f.scale, pv = f.pivotLocal;
    const ca = Math.cos(C.yaw), sa = Math.sin(C.yaw), cb = Math.cos(C.pitch), sb = Math.sin(C.pitch);
    const ox = f.offset.x - C.truck, oy = f.offset.y, oz = f.offset.z, dist = C.dist, D = C.D, hw = C.vw / 2, hh = C.vh / 2;
    const kx = vw / C.vw, ky = vh / C.vh;
    for (let i = 0; i < K; i++) {
      const wx = (CX[i] - pv.x) * s + ox, wy = (CY[i] - pv.y) * s + oy, wz = (CZ[i] - pv.z) * s + oz;
      const x1 = ca * wx - sa * wz, z1 = sa * wx + ca * wz;
      const y2 = cb * wy + sb * z1, z2 = -sb * wy + cb * z1 - dist;
      const k = D / -z2;
      OX[i] = (hw + x1 * k) * kx; OY[i] = (hh - y2 * k) * ky;
    }
  }
  const CL = { yaw: 0, pitch: 0, truck: 0, dist: 1, D: 1, vw: 1, vh: 1 };
  function liveCam(st) {
    const t = st.time || 0;
    const breath = st.reduced || reduced ? 0 : 1;
    const cam = st.cam, par = st.par || { yaw: { x: 0 }, pitch: { x: 0 } };
    CL.yaw = (cam.yaw.x + par.yaw.x) * DEG + Math.sin(t * 0.13 + 1) * 0.0016 * breath;
    CL.pitch = (cam.pitch.x + par.pitch.x) * DEG + Math.sin(t * 0.17) * 0.0012 * breath;
    CL.truck = cam.truck.x;
    CL.dist = st.D * cam.dolly.x * (1 + Math.sin(t * 0.21) * 0.002 * breath);
    CL.D = st.D; CL.vw = st.vw; CL.vh = st.vh;
    return CL;
  }
  const CR = { yaw: 0, pitch: 0, truck: 0, dist: 1, D: 1, vw: 1, vh: 1 };
  function restCam(st, f) {
    const c = (f.cfg && f.cfg.camera) || {};
    CR.yaw = (c.yaw || 0) * DEG; CR.pitch = (c.pitch || 0) * DEG; CR.truck = c.truck || 0;
    CR.dist = st.D * (c.dolly != null ? c.dolly : 1); CR.D = st.D; CR.vw = st.vw; CR.vh = st.vh;
    return CR;
  }

  // ---------------------------------------------------------------- what to keep clear of (css px)
  const excl = [];
  function readRects() {
    excl.length = 0;
    const add = (el, inf) => {
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return;
      excl.push({ x0: r.left - inf, y0: r.top - inf, x1: r.right + inf, y1: r.bottom + inf });
    };
    sec.el.querySelectorAll('.mock-text > *').forEach((el) => {
      // facts and lines that are hidden for this phase still count: they appear during the hold
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > vh) return;
      add(el, 24);
    });
    add(document.getElementById('nav'), 8);
    const ci = phone ? 12 : 24; // the corner furniture on a phone: clear, but not a 24 px moat
    add(document.querySelector('#heap .heap-btn') || document.getElementById('heap'), ci);
    // the journey map; its one-line label only while it is actually showing
    add(document.querySelector('.jy-map'), ci);
    const jl = document.querySelector('.jy.is-on:not(.is-quiet) .jy-label');
    if (jl && getComputedStyle(jl).visibility !== 'hidden') add(jl, 16);
  }
  // the visible width without the scrollbar (here it sits on body, so html.clientWidth still counts it)
  const visW = () => Math.min(vw, html.clientWidth || vw, (document.body && document.body.clientWidth) || vw);
  // the page's own outer margin (--m: 32 / 24 / 16)
  const pageM = () => (phone ? 16 : visW() < 1200 ? 24 : 32);
  const hits = (a, x0, y0, x1, y1) => x0 < a.x1 && x1 > a.x0 && y0 < a.y1 && y1 > a.y0;

  // ---------------------------------------------------------------- locks and links
  const locks = []; // { node, id, side, on, ts, hot, hub }
  const links = []; // { a, b, path: Int16Array of nodes from a to b, on, ts, from }
  let chosen = false, cxForm = 0, cyForm = 0;
  const count = { x: 0, y: 0, ok: false, n: 0, sn: -1, s: '0' };
  const placed = [];

  function treePath(a, b) {
    const up = [], dn = [];
    let x = a, y = b;
    while (DEP[x] > DEP[y]) { up.push(x); x = PAR[x]; }
    while (DEP[y] > DEP[x]) { dn.push(y); y = PAR[y]; }
    while (x !== y && x >= 0 && y >= 0) { up.push(x); dn.push(y); x = PAR[x]; y = PAR[y]; }
    if (x < 0 || y < 0) return null;
    up.push(x);
    for (let i = dn.length - 1; i >= 0; i--) up.push(dn[i]);
    return up;
  }

  // the bracket box half-size and the reading box for a node at (x, y), css px
  const bHalf = (hub) => (hub ? (phone ? 15 : 17) : (phone ? 10 : 11));
  function readBox(x, y, side, hub, out) {
    const w = readW / dpr, h = readH / dpr, g = bHalf(hub) + 6;
    // side 1 right, -1 left (set outward); 2 below, -2 above (phone only, hung off the bracket's outer corner)
    if (side === 1 || side === -1) { out.x0 = side > 0 ? x + g : x - g - w; out.y0 = y - h / 2; }
    else {
      const bh = bHalf(hub);
      out.x0 = x >= cxForm ? x - bh : x + bh - w;
      out.y0 = side > 0 ? y + bh + 4 : y - bh - 4 - h;
    }
    out.x1 = out.x0 + w; out.y1 = out.y0 + h;
    return out;
  }
  const rb = { x0: 0, y0: 0, x1: 0, y1: 0 };
  function fits(node, side, hub) {
    const x = RX[node], y = RY[node];
    const m = pageM(), bh = bHalf(hub);
    const vr = visW();
    if (x < m || x > vr - m || y < m || y > vh - m) return false;
    readBox(x, y, side, hub, rb);
    if (rb.x0 < m || rb.x1 > vr - m || rb.y0 < m || rb.y1 > vh - m) return false;
    const P = phone ? 4 : 6;
    for (const e of excl) {
      if (hits(e, x - bh, y - bh, x + bh, y + bh)) return false;
      if (hits(e, rb.x0, rb.y0, rb.x1, rb.y1)) return false;
    }
    for (const p of placed) {
      if (hits(p, x - bh - P, y - bh - P, x + bh + P, y + bh + P)) return false;
      if (hits(p, rb.x0 - P, rb.y0 - P, rb.x1 + P, rb.y1 + P)) return false;
    }
    return true;
  }
  function place(node, side, hub) {
    const x = RX[node], y = RY[node], bh = bHalf(hub);
    placed.push({ x0: x - bh, y0: y - bh, x1: x + bh, y1: y + bh });
    const r = readBox(x, y, side, hub, { x0: 0, y0: 0, x1: 0, y1: 0 });
    placed.push(r);
  }

  function choose(g) {
    project(g.f, restCam(g.st, g.f), RX, RY);
    const b = g.f.bounds;
    // depth reads against the form's own depth (z extent), so it spans -1..1 like x and y
    halfLong = b ? Math.max(1, (b[5] - b[4]) / 2) : 150;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = 0; i < K; i++) { x0 = Math.min(x0, RX[i]); x1 = Math.max(x1, RX[i]); y0 = Math.min(y0, RY[i]); y1 = Math.max(y1, RY[i]); }
    cxForm = RX[0]; cyForm = RY[0];
    readRects();
    placed.length = 0;
    locks.length = 0; links.length = 0;
    const away = (n) => (RX[n] >= cxForm ? 1 : -1);
    // the hub is always 00
    const hs = fits(0, 1, true) ? 1 : fits(0, -1, true) ? -1 : 1;
    place(0, hs, true);
    locks.push({ node: 0, id: 0, side: hs, on: false, ts: -1e9, hot: -1e9, hub: true, v: new Int16Array(3).fill(-9999) });
    const taken = new Uint8Array(K); taken[0] = 1;
    const want = nLocks - 1;
    for (let k = 1; k <= want; k++) {
      const idx = Math.round((Q_MAX * k / want) * (K - 1));
      let got = -1, side = 1;
      for (let o = 0; o < K && got < 0; o++) {
        for (const sgn of o ? [1, -1] : [1]) {
          const j = idx + sgn * o;
          if (j < 1 || j >= K) continue;
          const n = RANK[j];
          if (taken[n] || ORD[n] > Q_MAX + 0.04) continue;
          const s = away(n);
          if (!phone && fits(n, s, false)) { got = n; side = s; break; }
          // near the right edge the reading may go on the bracket's inner side instead
          if (!phone && fits(n, -s, false)) { got = n; side = -s; break; }
          if (phone) {
            if (fits(n, s, false)) { got = n; side = s; break; }
            const vs = RY[n] >= cyForm ? 2 : -2;
            if (fits(n, vs, false)) { got = n; side = vs; break; }
            if (fits(n, -vs, false)) { got = n; side = -vs; break; }
            if (fits(n, -s, false)) { got = n; side = -s; break; }
          }
        }
      }
      if (got < 0) continue;
      taken[got] = 1;
      place(got, side, false);
      locks.push({ node: got, id: 0, side, on: false, ts: -1e9, hot: -1e9, hub: false, v: new Int16Array(3).fill(-9999) });
    }
    // ids in word-of-mouth order
    locks.sort((a, b) => ORD[a.node] - ORD[b.node]);
    locks.forEach((l, i) => { l.id = i; });
    // links: each lock to its two nearest, a path along the form's own edges counts as nearer
    const seen = new Set();
    for (let i = 0; i < locks.length; i++) {
      let b1 = -1, b2 = -1, c1 = 1e9, c2 = 1e9;
      const pi = [];
      for (let j = 0; j < locks.length; j++) {
        if (j === i) continue;
        const a = locks[i].node, bb = locks[j].node;
        const d = Math.hypot(RX[a] - RX[bb], RY[a] - RY[bb]);
        const p = treePath(a, bb);
        // a short path along the form's own edges counts as nearer; a detour does not
        let pl = 0;
        if (p) for (let k = 1; k < p.length; k++) pl += Math.hypot(RX[p[k]] - RX[p[k - 1]], RY[p[k]] - RY[p[k - 1]]);
        const real = p && p.length <= 7 && pl <= d * 1.45 + 12;
        const c = d * (real ? 0.6 : 1);
        if (!real) pi[j] = null; else pi[j] = p;
        if (c < c1) { b2 = b1; c2 = c1; b1 = j; c1 = c; } else if (c < c2) { b2 = j; c2 = c; }
      }
      for (const j of [b1, b2]) {
        if (j < 0) continue;
        const key = i < j ? i * 64 + j : j * 64 + i;
        if (seen.has(key)) continue;
        seen.add(key);
        const p = pi[j];
        const a = Math.min(i, j), bj = Math.max(i, j);
        let path = p || [locks[i].node, locks[j].node];
        if (path[0] !== locks[a].node) path = path.slice().reverse();
        links.push({ a, b: bj, path: Int16Array.from(path), on: false, ts: -1e9, from: 0 });
      }
    }
    // the count line: just outside the form's lower right, else above it, else inside the corner
    ctx.font = countFont;
    const cw = (T[1].digitW * 3 + restW) / dpr, chh = T[1].ch / dpr, m = pageM();
    const right = Math.min(x1, visW() - m);
    const cands = [[right - cw, y1 + 12], [right - cw, y0 - 12 - chh], [right - cw, vh - m - chh]];
    count.ok = false;
    for (const c of cands) {
      let cx = c[0];
      const cy = c[1];
      // slide left past whatever sits in the way (the journey map, the heap)
      for (let k = 0; k < 4; k++) {
        let hit = null;
        for (const e of excl) if (hits(e, cx, cy, cx + cw, cy + chh)) { hit = e; break; }
        if (!hit) break;
        cx = hit.x0 - cw - 1;
      }
      if (cx < m || cy < m || cx + cw > visW() - m || cy + chh > vh - m) continue;
      let bad = false;
      for (const e of excl) if (hits(e, cx, cy, cx + cw, cy + chh)) { bad = true; break; }
      for (const p of placed) if (hits(p, cx - 6, cy - 6, cx + cw + 6, cy + chh + 6)) { bad = true; break; }
      if (bad) continue;
      count.x = cx; count.y = cy; count.ok = true; break;
    }
    chosen = true;
  }

  // ---------------------------------------------------------------- drawing
  function bracket(x, y, w, h, L, lw) {
    x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
    const lx = Math.min(L, w / 2) | 0, ly = Math.min(L, h / 2) | 0;
    ctx.fillRect(x, y, lx, lw); ctx.fillRect(x, y, lw, ly);
    ctx.fillRect(x + w - lx, y, lx, lw); ctx.fillRect(x + w - lw, y, lw, ly);
    ctx.fillRect(x, y + h - lw, lx, lw); ctx.fillRect(x, y + h - ly, lw, ly);
    ctx.fillRect(x + w - lx, y + h - lw, lx, lw); ctx.fillRect(x + w - lw, y + h - ly, lw, ly);
  }

  // a two-decimal number from the atlas: sign, digit, point, two digits; returns the advance
  function num(t, row, n, x, y, slots) {
    const neg = n < 0;
    let a = Math.abs(n); if (a > 999) a = 999;
    const ds = [neg ? 11 : 10, (a / 100) | 0, 12, ((a / 10) | 0) % 10, a % 10];
    let dx = 0;
    for (let k = 0; k < 5 && k < slots; k++) dx += glyph(t, row, ds[k], x + dx, y);
    return t.signW + t.digitW + t.dotW + t.digitW * 2;
  }

  function drawReading(l, x, y, alpha, chars) {
    const t = T[0];
    const bx = Math.round(x), by = Math.round(y);
    ctx.globalAlpha = alpha * 0.8;
    ctx.fillStyle = C.night;
    const vis = Math.min(1, chars / nSlots);
    // the backing grows with the type, so the reading is set left to right
    const bw = Math.round((readW - readPad * 2) * vis) + readPad * 2;
    ctx.fillRect(bx, by, bw, readH);
    ctx.globalAlpha = alpha;
    const hot = l.hotNow;
    let cx = bx + readPad, left = chars;
    const ty = by + Math.round((readH - t.ch) / 2);
    for (let f = 0; f < nf && left > 0; f++) {
      if (f) cx += gapW;
      const row = hot ? 0 : f < 2 ? 1 : 2;
      cx += num(t, row, l.v[f], cx, ty, left);
      left -= 5;
    }
  }

  const LX = new Float32Array(16), LY = new Float32Array(16);
  const DX = new Float32Array(32), DY = new Float32Array(32); // this frame's reading boxes (css px)
  function drawLink(lk, frac, col) {
    const p = lk.path, n = p.length;
    let tot = 0;
    for (let i = 0; i < n; i++) {
      const k = lk.from === 0 ? p[i] : p[n - 1 - i];
      LX[i] = SX[k] * dpr; LY[i] = SY[k] * dpr;
      if (i) tot += Math.hypot(LX[i] - LX[i - 1], LY[i] - LY[i - 1]);
    }
    // stop short of the brackets at both ends, so the line meets the corner, not the cluster
    const la = locks[lk.from === 0 ? lk.a : lk.b], lb = locks[lk.from === 0 ? lk.b : lk.a];
    const s0 = (bHalf(la.hub) + 3) * dpr, s1 = (bHalf(lb.hub) + 3) * dpr;
    const avail = tot - s0 - s1;
    if (avail <= 2) return;
    const end = s0 + avail * frac;
    ctx.strokeStyle = col;
    ctx.beginPath();
    let acc = 0, started = false;
    for (let i = 1; i < n; i++) {
      const sx = LX[i - 1], sy = LY[i - 1], ex = LX[i], ey = LY[i];
      const sl = Math.hypot(ex - sx, ey - sy);
      if (sl < 1e-3) continue;
      const a0 = Math.max(acc, s0), a1 = Math.min(acc + sl, end);
      if (a1 > a0) {
        const u0 = (a0 - acc) / sl, u1 = (a1 - acc) / sl;
        if (!started) { ctx.moveTo(sx + (ex - sx) * u0, sy + (ey - sy) * u0); started = true; }
        ctx.lineTo(sx + (ex - sx) * u1, sy + (ey - sy) * u1);
      }
      acc += sl;
      if (acc >= end) break;
    }
    ctx.stroke();
  }

  function countAt(v) { // how many ord values are <= v
    let lo = 0, hi = K;
    while (lo < hi) { const m = (lo + hi) >> 1; if (SORTED[m] <= v + 1e-6) lo = m + 1; else hi = m; }
    return lo;
  }
  function countBelow(v) { // how many ord values are < v
    let lo = 0, hi = K;
    while (lo < hi) { const m = (lo + hi) >> 1; if (SORTED[m] < v - 1e-6) lo = m + 1; else hi = m; }
    return lo;
  }

  // ---------------------------------------------------------------- dirty box (device px)
  const bb = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 };
  let oddFrame = false;
  function ext(x0, y0, x1, y1) {
    const p = 3 * dpr;
    if (x0 - p < bb.x0) bb.x0 = Math.max(0, Math.floor(x0 - p));
    if (y0 - p < bb.y0) bb.y0 = Math.max(0, Math.floor(y0 - p));
    if (x1 + p > bb.x1) bb.x1 = Math.min(W, Math.ceil(x1 + p));
    if (y1 + p > bb.y1) bb.y1 = Math.min(H, Math.ceil(y1 + p));
  }

  // ---------------------------------------------------------------- state
  let layerA = 0, wasShow = false, enterAt = 0;
  let quality = 0, ema = 0, emaN = 0;
  const DUR_ON = 160 * SLOW, DUR_TYPE = 120 * SLOW, DUR_OFF = 200 * SLOW, DUR_LINK = 260 * SLOW, DUR_UNLINK = 200 * SLOW;

  function gate() { return S.loaded && !S.overlay && html.classList.contains('grains-on') && !document.hidden; }
  function near() {
    const st = S.st; if (!st) return false;
    const i = sec.i;
    if (st.kind === 'trans') return st.from === sec || st.to === sec || Math.abs(st.from.i - i) <= 1 || Math.abs(st.to.i - i) <= 1;
    return st.sec && Math.abs(st.sec.i - i) <= 1;
  }
  // the hold progress the layer reads, and whether it shows at all
  function view() {
    const st = S.st;
    if (!st) return null;
    if (st.kind === 'hold' && st.sec === sec) {
      const u = FAKE_U != null ? FAKE_U : st.u;
      if (u < U_ON) return null;
      // the end of the hold: on a phone the story keeps scrolling past the pin at u 1, so let go
      if (FAKE_U == null && u >= 0.995) return null;
      if (FAKE_U == null && st.a !== st.b) return null;
      return u;
    }
    return null;
  }

  function frame(now, dt) {
    const g = eng();
    const u = g ? view() : null;
    const show = u != null;
    if (show && !chosen) choose(g);
    if (!show && !near()) chosen = false; // a fresh choice next time the hold starts
    const entering = show && !wasShow;
    if (entering) enterAt = now;
    wasShow = show;
    layerA = reduced ? (show ? 1 : 0) : clamp01(layerA + (show ? 1 : -1) * dt / (0.2 * SLOW));

    const lit = show ? remap(u, 0.45, 0.75) : 0;
    const dark = show ? remap(u, 0.78, 1) : 0;

    // lock states
    let rank = 0, anim = false;
    for (const l of locks) {
      const o = ORD[l.node];
      const want = show && lit >= o && !(dark >= 1 - o);
      if (want && !l.on) {
        l.on = true;
        // on entering the hold, the grains get a beat to land before the first lock, then 30 ms apart
        l.ts = reduced ? now - 1e6 : entering || now - enterAt < 40 ? now + (200 + rank * 30) * SLOW : now;
      } else if (!want && l.on) { l.on = false; l.ts = reduced ? now - 1e6 : now; }
      if (want) rank++;
      const tt = now - l.ts;
      if (l.on ? tt < DUR_ON + DUR_TYPE : tt < DUR_OFF) anim = true;
    }
    for (const lk of links) {
      const A = locks[lk.a], B = locks[lk.b];
      const want = A.on && B.on && A.ts <= now && B.ts <= now;
      if (want && !lk.on) { lk.on = true; lk.ts = reduced ? now - 1e6 : now; lk.from = A.ts <= B.ts ? 0 : 1; }
      else if (!want && lk.on) { lk.on = false; lk.ts = reduced ? now - 1e6 : now; lk.from = A.on ? 0 : B.on ? 1 : lk.from; }
      const tt = now - lk.ts;
      if (lk.on ? tt < DUR_LINK : tt < DUR_UNLINK) anim = true;
    }

    const any = layerA > 0 || anim;
    if (!any || !g || !chosen) { if (drawn) { ctx.clearRect(0, 0, W, H); drawn = false; cv.classList.add('trk-off'); } return false; }

    // nothing snapping, typing, linking or fading: the breath alone runs at 30 fps
    oddFrame = !oddFrame;
    if (!anim && !entering && (layerA === 0 || layerA === 1) && oddFrame && drawn && !DBG) return show || anim;

    const t0 = performance.now();
    project(g.f, liveCam(g.st), SX, SY);
    // clear only what the last frame drew (its bounding box), not the whole viewport
    if (!drawn || DBG || bb.x1 < bb.x0) ctx.clearRect(0, 0, W, H);
    else ctx.clearRect(bb.x0, bb.y0, bb.x1 - bb.x0, bb.y1 - bb.y0);
    bb.x0 = bb.y0 = 1e9; bb.x1 = bb.y1 = -1e9;
    drawn = true; cv.classList.remove('trk-off');
    const lw = Math.max(1, Math.round(dpr));

    if (DBG) {
      ctx.globalAlpha = 1; ctx.fillStyle = C.ink;
      const d = Math.max(2, Math.round(2 * dpr));
      for (let i = 0; i < K; i++) ctx.fillRect(Math.round(SX[i] * dpr - d / 2), Math.round(SY[i] * dpr - d / 2), d, d);
    }

    // pointer: a lock near the cursor brightens for 400 ms (desktop decoration only)
    const P = S.ptr;
    const ptrOn = !phone && !reduced && P && P.has && !S.ptrTouch;
    let fresh = null;
    for (const l of locks) {
      if (ptrOn && l.on && Math.hypot(P.x - SX[l.node], P.y - SY[l.node]) < 60) l.hot = now;
      l.hotNow = now - l.hot < 400;
      if (l.on && l.ts <= now && (!fresh || l.ts > fresh.ts)) fresh = l;
      // readings: projected x, y in -1..1 and depth in the form, two decimals
      const n = l.node;
      l.v[0] = Math.round(((SX[n] / vw) * 2 - 1) * 100);
      l.v[1] = Math.round((1 - (SY[n] / vh) * 2) * 100);
      l.v[2] = Math.round(((CZ[n] - g.f.pivotLocal.z) / halfLong) * 100);
    }

    // links under everything
    ctx.lineWidth = Math.max(1, dpr * 0.75);
    ctx.lineJoin = 'round';
    for (const lk of links) {
      const tt = now - lk.ts;
      let fr;
      if (lk.on) fr = reduced ? 1 : easeOut(clamp01(tt / DUR_LINK));
      else fr = reduced ? 0 : 1 - easeOut(clamp01(tt / DUR_UNLINK));
      if (fr <= 0.001) continue;
      for (let i = 0; i < lk.path.length; i++) { const k = lk.path[i]; const px = SX[k] * dpr, py = SY[k] * dpr; ext(px, py, px, py); }
      const hot = locks[lk.a].hotNow || locks[lk.b].hotNow;
      ctx.globalAlpha = layerA * (hot ? 1 : 0.85);
      if (quality >= 1) {
        // straight lines only
        const p0 = lk.path[0], p1 = lk.path[lk.path.length - 1];
        const ax = SX[lk.from === 0 ? p0 : p1] * dpr, ay = SY[lk.from === 0 ? p0 : p1] * dpr;
        const bx = SX[lk.from === 0 ? p1 : p0] * dpr, by = SY[lk.from === 0 ? p1 : p0] * dpr;
        ctx.strokeStyle = hot ? C.sodium : C.ink3;
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ax + (bx - ax) * fr, ay + (by - ay) * fr); ctx.stroke();
      } else drawLink(lk, fr, hot ? C.sodium : C.ink3);
    }

    // brackets and readings. Each reading's own box first (css px), so one that the live pose
    // pushes past the right margin can check whether its other side is clear before it flips
    const mR = pageM(), vr = visW(), rw = readW / dpr, rh = readH / dpr;
    for (let i = 0; i < locks.length; i++) { const l = locks[i]; readBox(SX[l.node], SY[l.node], l.side, l.hub, rb); DX[i] = rb.x0; DY[i] = rb.y0; }
    for (let i = 0; i < locks.length; i++) {
      const l = locks[i];
      const tt = now - l.ts;
      let a, sc, chars;
      if (l.on) {
        if (tt < 0) continue;
        const p = reduced ? 1 : clamp01(tt / DUR_ON);
        sc = 1.6 - 0.6 * backOut(p);
        a = reduced ? 1 : Math.min(1, p * 2.5);
        chars = reduced ? nSlots : Math.ceil(clamp01(tt / DUR_TYPE) * nSlots);
      } else {
        if (reduced || tt >= DUR_OFF) continue;
        const p = easeOut(clamp01(tt / DUR_OFF));
        sc = 1 + 0.6 * p; a = 1 - p; chars = nSlots;
      }
      const x = SX[l.node] * dpr, y = SY[l.node] * dpr;
      const hb = bHalf(l.hub) * dpr * sc;
      ctx.globalAlpha = a;
      ctx.fillStyle = l.hotNow ? C.ink : l.hub ? C.ink : C.ink2;
      const L = Math.round((l.hub ? 7 : 5) * dpr);
      bracket(x - hb, y - hb, hb * 2, hb * 2, L, lw);
      ext(x - hb, y - hb, x + hb, y + hb);
      if (l === fresh && l.on) {
        // the newest lock gets the one sodium mark
        const arm = Math.round(4 * dpr);
        ctx.fillStyle = C.sodium;
        const cx = Math.round(x), cy = Math.round(y);
        ctx.fillRect(cx - arm, cy, arm * 2 + lw, lw); ctx.fillRect(cx, cy - arm, lw, arm * 2 + lw);
      }
      // reading, set outward on its side. If the live pose pushes it past the page margin on the right
      // (never under the scrollbar), it flips to the bracket's left side when that side is clear,
      // else it is held inside the margin
      let bx = DX[i], by = DY[i];
      if (l.side === 1 && bx + rw > vr - mR) {
        readBox(SX[l.node], SY[l.node], -1, l.hub, rb);
        let clear = rb.x0 >= mR;
        for (let j = 0; j < locks.length && clear; j++) {
          if (j === i) continue;
          const o = locks[j], ob = bHalf(o.hub) + 4, ox = SX[o.node], oy = SY[o.node];
          if (rb.x0 < DX[j] + rw + 4 && rb.x1 > DX[j] - 4 && rb.y0 < DY[j] + rh + 4 && rb.y1 > DY[j] - 4) clear = false;
          else if (rb.x0 < ox + ob && rb.x1 > ox - ob && rb.y0 < oy + ob && rb.y1 > oy - ob) clear = false;
        }
        if (clear) { bx = rb.x0; by = rb.y0; }
      }
      let rx = bx * dpr, ry = by * dpr;
      const m = mR * dpr;
      rx = Math.max(m, Math.min(Math.round(visW() * dpr) - m - readW, rx)); ry = Math.max(m, Math.min(H - m - readH, ry));
      drawReading(l, rx, ry, a, chars);
      ext(rx, ry, rx + readW, ry + readH);
    }

    // the count line
    // clusters on: lit, and (once Mocklytics retires) not yet gone dark
    if (show) count.n = dark > 0 ? Math.min(countAt(lit), countBelow(1 - dark)) : countAt(lit);
    if (count.ok && count.n > 0) {
      const on = Math.max(0, count.n);
      if (on !== count.sn) { count.sn = on; count.s = String(on); }
      const t = T[1];
      ctx.globalAlpha = layerA;
      const s = count.s;
      const x = Math.round(count.x * dpr), y = Math.round(count.y * dpr);
      const numW = t.digitW * s.length;
      const x0 = x + t.digitW * 3 - numW; // right-aligned number in a 3-digit slot
      ctx.globalAlpha = layerA * 0.8; ctx.fillStyle = C.night;
      const p = Math.round(4 * dpr);
      ctx.fillRect(x0 - p, y - Math.round(1 * dpr), Math.ceil(numW + restW) + p * 2, t.ch + Math.round(2 * dpr));
      ext(x0 - p, y - dpr, x0 + numW + restW + p * 2, y + t.ch + 2 * dpr);
      ctx.globalAlpha = layerA;
      for (let i = 0; i < s.length; i++) glyph(t, 0, s.charCodeAt(i) - 48, x0 + i * t.digitW, y);
      ctx.font = countFont; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = C.ink2;
      ctx.fillText(REST, x0 + numW, y + t.asc);
      ctx.fillStyle = C.ink3;
      ctx.fillText(LEGEND, x0 + numW + litW, y + t.asc);
    }
    ctx.globalAlpha = 1;

    // self-timing: step down if the draw runs over budget, never to nothing
    const dtm = performance.now() - t0;
    ema = emaN < 30 ? (ema * emaN + dtm) / ++emaN : ema + (dtm - ema) / 30;
    if (emaN >= 30 && ema > 2 && quality < 1) { quality++; emaN = 0; ema = 0; }
    return show || anim;
  }

  // ---------------------------------------------------------------- loop
  let raf = 0, last = 0, drawn = false, dead = false, settleFrames = 0;
  function kick() {
    if (dead || raf || !ready) return;
    if (!gate()) { if (drawn) { ctx.clearRect(0, 0, W, H); drawn = false; cv.classList.add('trk-off'); } wasShow = false; for (const l of locks) l.on = false; for (const lk of links) lk.on = false; if (S.overlay) setTimeout(kick, 500); return; }
    if (!near() && !drawn) return;
    last = 0;
    raf = requestAnimationFrame(tick);
  }
  let nFrames = 0;
  function tick(now) {
    raf = 0;
    nFrames++;
    try {
      if (!gate()) { kick(); return; }
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
      last = now;
      const busy = frame(now, dt);
      if (reduced) {
        // redraw on scroll only: a couple of frames to catch main.js's state, then stop
        if (settleFrames-- > 0) raf = requestAnimationFrame(tick);
        return;
      }
      if (busy || (near() && drawn)) raf = requestAnimationFrame(tick);
      else if (!near()) { if (drawn) { ctx.clearRect(0, 0, W, H); drawn = false; cv.classList.add('trk-off'); } }
    } catch (err) {
      console.warn('tracker: off', err);
      dead = true;
      cv.remove();
    }
  }
  // main.js eases its scroll state, so S.st arrives a little after the scroll events stop:
  // keep looking for a moment after the last one (a cheap timer, no frames)
  let watchUntil = 0, watchT = 0;
  // (on a slow device that can take seconds, so the watch lasts as long as S.st keeps changing)
  let seenSt = null;
  const watch = () => {
    watchT = 0;
    if (S.st !== seenSt) { seenSt = S.st; watchUntil = Math.max(watchUntil, performance.now() + 700); }
    kick();
    if (performance.now() < watchUntil) watchT = setTimeout(watch, 120);
  };
  const onScroll = () => {
    settleFrames = 3; watchUntil = performance.now() + 1400;
    kick();
    if (!watchT) watchT = setTimeout(watch, 120);
  };
  addEventListener('scroll', onScroll, { passive: true });
  let rT = 0;
  addEventListener('resize', () => {
    clearTimeout(rT);
    rT = setTimeout(() => { if (layout()) { chosen = false; drawn = true; cv.classList.remove('trk-off'); } settleFrames = 3; kick(); }, 120);
  }, { passive: true });
  document.addEventListener('visibilitychange', () => kick());

  if (DBG || qs.has("trku") || qs.has("trkst")) window.__trk = () => ({ frames: nFrames, excl: excl.map((e) => [e.x0, e.y0, e.x1, e.y1].map(Math.round)), ready, chosen, locks: locks.length, links: links.length, layerA, drawn, raf, dead, eng: !!eng(), view: view(), near: near(), gate: gate(), st: S.st && { kind: S.st.kind, id: S.st.sec && S.st.sec.id, u: S.st.u, a: S.st.a, b: S.st.b } });
  layout();
  // the graph is built straight away (a few 4 ms slices), so a quick first visit still finds it
  buildGraph().then(() => { if (!dead) { settleFrames = 3; kick(); } });
}
