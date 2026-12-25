// Nightprint: Off duty's two night photos re-printed as a 1-bit glyph-and-Bayer print.
// Only light makes marks; the darks are true Void. A train of light slats sweeps both photos (the
// forest first, the far photo 180 ms later) and the print appears in its wake, then the glow he stood
// under breathes as an ordered Bayer halo and a few motes drift in the lit parts. On the way out the
// print dissolves in Bayer order and the grains come back.
// The tone/material maps are baked offline (media/fx/nightprint-*.png: R tone, G material, B figure
// mask) from the real photos; this module only averages them into cells and dithers.
// Dev: ?npfreeze=<ms> freezes the strobe at ms, ?npqa=1 draws the material polygons and the halo box.

const NIGHT_FALLBACK = '#060705';
const FLOOR = 0.08; // tone floor: below it a cell is Void
const CELL = { d: 6, m: 5 };
const STROBE_MS = 1200;
const LAG_MS = 180; // the light reaches the far photo later
const SLATS = 9, SLAT_W = 0.07, SLAT_GAP = 0.03;
const STREAK_MS = 120;
const SLAT_EXPO = 0.35, STREAK_EXPO = 0.12;
const EXIT_MS = 300;
const HALO_AMP = 0.06, HALO_PERIOD = 5000, HALO_BOOST = 0.16;
const BUDGET_MS = 4;

// materials (G channel / 32), as baked by the prep script
// 0 chrome noise, 1 chrome Bayer, 2 bone noise, 3 bone Bayer, 4 sodium, 5 chrome bright, 6 bone smear
const CHROME = 0, BONE = 1, SODIUM = 2, VOID_ROW = 48;
const MAT_FAM = [CHROME, CHROME, BONE, BONE, SODIUM, CHROME, BONE];
const MAT_BAY = [0, 1, 0, 1, 1, 1, 1];
const MAT_SMEAR = 6;
const MAT_W = [1, 1, 2.2, 2.2, 3, 3, 2]; // small warm features win their cells

// atlas columns: 0-7 glyph levels 1-8, 8-15 smear levels 1-8, 16-19 rim | - / \, 20 mote '
const NG = 21;
const LEVEL_GLYPHS = ['·', ':', '+', 'x', '#'];
const RIM_GLYPHS = ['|', '-', '/', '\\'];

const FAMILIES = [
  ['#2a2f37', '#ffffff'],
  ['#2e2922', '#fffbf2'],
  ['#3a2410', '#F2A04F', '#FFE2B8'],
];

const PHOTOS = [
  {
    key: 'forest', sel: '.photo-forest', map: 'media/fx/nightprint-forest.png', lag: 0,
    light: [-0.86, -0.51], halo: { x: 0.37, y: 0.5, rx: 0.26, ry: 0.17 },
    qa: {
      'glow (rule: bright, blue over red)': null,
      tee: [[0.505, 0.575], [0.685, 0.575], [0.685, 0.735], [0.505, 0.735]],
      sign: [[0.24, 0.69], [0.345, 0.69], [0.345, 0.8], [0.24, 0.8]],
      phone: [[0.43, 0.775], [0.485, 0.775], [0.485, 0.835], [0.43, 0.835]],
      sky: [[0.62, 0], [1, 0], [1, 0.32], [0.62, 0.32]],
      head: [[0.5, 0.42], [0.66, 0.42], [0.66, 0.535], [0.5, 0.535]],
    },
  },
  {
    key: 'blur', sel: '.photo-blur', map: 'media/fx/nightprint-blur.png', lag: LAG_MS,
    light: [-0.35, -0.94], halo: null,
    qa: {
      sky: [[0, 0], [1, 0], [1, 0.555], [0, 0.555]],
      lamps: [[0.28, 0.42], [0.75, 0.42], [0.75, 0.52], [0.28, 0.52]],
      tee: [[0.54, 0.62], [0.85, 0.62], [0.85, 0.92], [0.54, 0.92]],
      wall: [[0.8, 0.32], [1, 0.32], [1, 0.55], [0.8, 0.55]],
      phone: [[0.89, 0.88], [1, 0.88], [1, 1], [0.89, 1]],
    },
  },
];

const BAYER8 = new Float32Array([
  0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38,
  60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25,
  15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21,
].map((v) => (v + 0.5) / 64));
const ign = (x, y) => { const f = (0.06711056 * x + 0.00583715 * y) % 1; return (52.9829189 * f) % 1; };
const stepOf = (t) => { const s = Math.round(4 + 11 * Math.sqrt(t < 0 ? 0 : t > 1 ? 1 : t)); return s < 0 ? 0 : s > 15 ? 15 : s; };
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

function hex(h) { return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); }
function ramp(stops) {
  const out = [];
  for (let i = 0; i < 16; i++) {
    const x = (i / 15) * (stops.length - 1), k = Math.min(Math.floor(x), stops.length - 2), f = x - k;
    const a = hex(stops[k]), b = hex(stops[k + 1]);
    out.push(`rgb(${a.map((v, j) => Math.round(v * (1 - f) + b[j] * f)).join(',')})`);
  }
  return out;
}

function idle(fn) {
  return new Promise((res) => {
    const run = (dl) => res(fn(dl));
    if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 40 });
    else setTimeout(() => run({ timeRemaining: () => 8 }), 16);
  });
}

function loadMap(url) {
  return new Promise((res, rej) => {
    const im = new Image();
    im.decoding = 'async';
    im.onload = () => {
      const c = document.createElement('canvas');
      c.width = im.naturalWidth; c.height = im.naturalHeight;
      const x = c.getContext('2d', { willReadFrequently: true });
      x.drawImage(im, 0, 0);
      res({ w: c.width, h: c.height, d: x.getImageData(0, 0, c.width, c.height).data });
    };
    im.onerror = rej;
    im.src = url;
  });
}

export async function init(site) {
  const { S } = site;
  const html = document.documentElement;
  const q = new URLSearchParams(location.search);
  const FREEZE = q.has('npfreeze') ? Math.max(0, +q.get('npfreeze') || 0) : null;
  const QA = q.get('npqa') === '1';
  const reduced = !!site.reduced;
  const sec = site.secs.find((s) => s.id === 'off-duty');
  if (!sec) return;
  const secIdx = site.secs.indexOf(sec);
  if (html.classList.contains('no-webgl')) return;

  const NIGHT = (getComputedStyle(html).getPropertyValue('--night') || '').trim() || NIGHT_FALLBACK;
  const COLORS = FAMILIES.map(ramp);

  const photos = PHOTOS.map((cfg) => {
    const fig = sec.el.querySelector(cfg.sel);
    const box = fig && fig.querySelector('.photo-box');
    return box ? { cfg, fig, box, map: null, grid: null } : null;
  }).filter(Boolean);
  if (!photos.length) return;

  /* ---------- DOM ---------- */
  for (const P of photos) {
    P.cv = document.createElement('canvas');
    P.cv.className = 'np-print';
    P.cv.setAttribute('aria-hidden', 'true');
    P.mc = document.createElement('canvas');
    P.mc.className = 'np-motes';
    P.mc.setAttribute('aria-hidden', 'true');
    // first children of the box: the real <img> comes later, so the reveal lens paints over us
    P.box.insertBefore(P.mc, P.box.firstChild);
    P.box.insertBefore(P.cv, P.box.firstChild);
    P.ctx = P.cv.getContext('2d');
    P.mctx = P.mc.getContext('2d');
    if (QA) {
      P.qc = document.createElement('canvas');
      P.qc.className = 'np-qa';
      P.qc.setAttribute('aria-hidden', 'true');
      P.box.insertBefore(P.qc, P.mc.nextSibling);
    }
  }
  html.classList.add('np-ready');
  if (reduced) html.classList.add('np-reduced');

  /* ---------- atlas (Mona Sans 800, built once per cell size) ---------- */
  let atlas = null, atlasCd = 0;
  async function buildAtlas(cd) {
    if (atlas && atlasCd === cd) return;
    const px = Math.max(6, Math.round(cd * 1.2));
    const font = `800 ${px}px "Mona Sans"`;
    try { await document.fonts.load(font, '·:+x#|-/\\\''); } catch (e) { /* fall back to whatever is loaded */ }
    // white mask strip
    const strip = document.createElement('canvas');
    strip.width = NG * cd; strip.height = cd;
    const s = strip.getContext('2d');
    s.font = font; s.textAlign = 'center'; s.textBaseline = 'alphabetic'; s.fillStyle = '#fff';
    const glyph = (ch, gx) => {
      const m = s.measureText(ch);
      const asc = m.actualBoundingBoxAscent || px * 0.5, desc = m.actualBoundingBoxDescent || 0;
      s.fillText(ch, gx * cd + cd / 2, Math.round(cd / 2 + (asc - desc) / 2));
    };
    const u = cd / 12, bh = Math.max(1, Math.round(1.5 * u));
    const bar = (gx, x0, x1, y) => s.fillRect(gx * cd + Math.round(x0 * u), Math.round(y * u), Math.max(1, Math.round((x1 - x0) * u)), bh);
    // levels 1-5: positive glyphs; 6-8: negative tiles (lit cell with + then · cut out, then solid)
    for (let l = 1; l <= 8; l++) {
      const gx = l - 1;
      if (l <= 5) glyph(LEVEL_GLYPHS[l - 1], gx);
      else {
        s.fillRect(gx * cd, 0, cd, cd);
        if (l < 8) {
          s.globalCompositeOperation = 'destination-out';
          glyph(l === 6 ? '+' : '·', gx);
          s.globalCompositeOperation = 'source-over';
        }
      }
    }
    // smear set: the same coverage ladder in horizontal marks (motion smear, speed streaks)
    const SM = { 1: [[4, 7, 6]], 2: [[2, 9, 5]], 3: [[1, 7, 3], [5, 11, 8]], 4: [[0, 11, 3], [3, 11, 8]], 5: [[0, 11, 1], [2, 12, 5], [0, 10, 9]] };
    for (let l = 1; l <= 8; l++) {
      const gx = 7 + l;
      if (l <= 5) for (const [a, b, y] of SM[l]) bar(gx, a, b, y);
      else {
        s.fillRect(gx * cd, 0, cd, cd);
        if (l < 8) {
          s.globalCompositeOperation = 'destination-out';
          if (l === 6) { bar(gx, 1, 11, 3); bar(gx, 1, 11, 8); } else bar(gx, 2, 10, 5);
          s.globalCompositeOperation = 'source-over';
        }
      }
    }
    RIM_GLYPHS.forEach((ch, k) => glyph(ch, 16 + k));
    glyph('\'', 20);
    // colour rows: 3 families x 16 steps, plus one Void row for motes over bright cells
    const a = document.createElement('canvas');
    a.width = NG * cd; a.height = (VOID_ROW + 1) * cd;
    const x = a.getContext('2d');
    for (let f = 0; f < 3; f++) for (let st = 0; st < 16; st++) {
      const row = f * 16 + st;
      x.globalCompositeOperation = 'source-over';
      x.drawImage(strip, 0, row * cd);
      x.globalCompositeOperation = 'source-atop';
      x.fillStyle = COLORS[f][st];
      x.fillRect(0, row * cd, a.width, cd);
    }
    x.globalCompositeOperation = 'source-over';
    x.drawImage(strip, 0, VOID_ROW * cd);
    x.globalCompositeOperation = 'source-atop';
    x.fillStyle = NIGHT;
    x.fillRect(0, VOID_ROW * cd, a.width, cd);
    x.globalCompositeOperation = 'source-over';
    atlas = a; atlasCd = cd;
  }
  // tile id: 0 = Void, else 1 + row * NG + col
  const tid = (fam, step, col) => 1 + (fam * 16 + step) * NG + col;

  /* ---------- grid from the baked map ---------- */
  function cellSize() { return S.bp === 'm' ? CELL.m : CELL.d; }
  function dpr() { return Math.min(2, window.devicePixelRatio || 1); }

  function buildGrid(P) {
    const r = P.box.getBoundingClientRect();
    if (r.width < 40 || r.height < 40) return false;
    const cell = cellSize(), cd = Math.max(3, Math.round(cell * dpr()));
    const cols = Math.max(8, Math.round(r.width / cell)), rows = Math.max(8, Math.round(r.height / cell));
    const n = cols * rows, M = P.map;
    const T = new Float32Array(n), F = new Float32Array(n), Hw = new Float32Array(n);
    const mat = new Uint8Array(n), rim = new Int8Array(n).fill(-1), rimT = new Float32Array(n);
    const cnt = new Float32Array(7);
    for (let cy = 0; cy < rows; cy++) {
      const y0 = Math.floor((cy / rows) * M.h), y1 = Math.max(y0 + 1, Math.floor(((cy + 1) / rows) * M.h));
      for (let cx = 0; cx < cols; cx++) {
        const x0 = Math.floor((cx / cols) * M.w), x1 = Math.max(x0 + 1, Math.floor(((cx + 1) / cols) * M.w));
        let st = 0, sf = 0, k = 0;
        cnt.fill(0);
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
          const o = (y * M.w + x) * 4;
          st += M.d[o]; sf += M.d[o + 2]; k++;
          const m = Math.min(6, Math.round(M.d[o + 1] / 32));
          cnt[m] += MAT_W[m];
        }
        const i = cy * cols + cx;
        T[i] = st / k / 255; F[i] = sf / k / 255;
        let best = 0;
        for (let m = 1; m < 7; m++) if (cnt[m] > cnt[best]) best = m;
        mat[i] = best;
      }
    }
    // the contour rim: cells the figure only partly covers get a directional glyph, lit on the side
    // that faces the light (the Night Train figure treatment)
    const [lx, ly] = P.cfg.light;
    const Fat = (x, y) => F[Math.min(rows - 1, Math.max(0, y)) * cols + Math.min(cols - 1, Math.max(0, x))];
    for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) {
      const i = cy * cols + cx, f = F[i];
      if (f <= 0.12 || f >= 0.88) continue;
      const gx = Fat(cx + 1, cy) - Fat(cx - 1, cy), gy = Fat(cx, cy + 1) - Fat(cx, cy - 1);
      const gl = Math.hypot(gx, gy);
      if (gl < 0.15) continue;
      const nx = -gx / gl, ny = -gy / gl;
      const lam = Math.max(0, nx * lx + ny * ly);
      rimT[i] = 0.35 + 0.6 * lam;
      const a = ((Math.atan2(gy, gx) * 180) / Math.PI + 180) % 180;
      rim[i] = a < 22.5 || a >= 157.5 ? 0 : a >= 67.5 && a < 112.5 ? 1 : a < 67.5 ? 2 : 3;
    }
    // halo weight around the light he stood under
    let hb = null;
    const H = P.cfg.halo;
    if (H) {
      const list = [];
      for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) {
        const i = cy * cols + cx;
        const d = Math.hypot(((cx + 0.5) / cols - H.x) / H.rx, ((cy + 0.5) / rows - H.y) / H.ry);
        if (d < 1 && F[i] < 0.5) { Hw[i] = (1 - d) * (1 - d); list.push(i); }
      }
      hb = Uint32Array.from(list);
    }
    P.grid = { cols, rows, cell, cd, n, T, F, Hw, mat, rim, rimT, halo: hb, w: r.width, h: r.height, bp: S.bp,
      tiles: new Uint16Array(n), base: new Uint16Array(n) };
    return true;
  }

  // the dither: tone (+ exposure) -> coverage level, family and colour step -> atlas tile
  // mode 0 print, 1 slat (bone tint), 2 speed streak (horizontal marks)
  function tileAt(G, i, expo, mode, breath) {
    const cx = i % G.cols, cy = (i / G.cols) | 0;
    const hw = G.Hw[i];
    let t = G.T[i] + expo;
    if (hw > 0 && G.T[i] > 0.02) t += hw * (HALO_BOOST + breath);
    const r = G.rim[i];
    if (r >= 0 && t < 0.32) return tid(mode === 1 ? BONE : CHROME, stepOf(G.rimT[i] + expo), 16 + r);
    if (t < FLOOR) return 0;
    const m = G.mat[i];
    const bay = MAT_BAY[m] || mode === 1 || (hw > 0 && MAT_FAM[m] === CHROME); // slats are projected light: ordered
    const thr = bay ? BAYER8[((cy & 7) << 3) | (cx & 7)] : ign(cx, cy);
    const L = Math.min(8, Math.floor(((t - FLOOR) / (1 - FLOOR)) * 8 + thr));
    if (L <= 0) return 0;
    let fam = MAT_FAM[m];
    if (mode === 1 && fam === CHROME) fam = BONE;
    const smear = m === MAT_SMEAR || mode === 2;
    return tid(fam, stepOf(t), (smear ? 8 : 0) + L - 1);
  }

  function drawTile(ctx, cd, cols, i, id) {
    const x = (i % cols) * cd, y = ((i / cols) | 0) * cd;
    ctx.fillRect(x, y, cd, cd);
    if (id) {
      const k = id - 1, col = k % NG, row = (k / NG) | 0;
      ctx.drawImage(atlas, col * cd, row * cd, cd, cd, x, y, cd, cd);
    }
  }

  // render a full variant into an offscreen canvas, in idle chunks
  async function renderVariant(P, mode, expo, out) {
    const G = P.grid;
    const c = document.createElement('canvas');
    c.width = G.cols * G.cd; c.height = G.rows * G.cd;
    const x = c.getContext('2d');
    x.fillStyle = NIGHT;
    x.fillRect(0, 0, c.width, c.height);
    let i = 0;
    while (i < G.n) {
      await idle((dl) => {
        const t0 = performance.now();
        do {
          const end = Math.min(G.n, i + G.cols * 4);
          for (; i < end; i++) {
            const id = tileAt(G, i, expo, mode, 0);
            if (out) out[i] = id;
            if (id) {
              const k = id - 1, col = k % NG, row = (k / NG) | 0;
              x.drawImage(atlas, col * G.cd, row * G.cd, G.cd, G.cd, (i % G.cols) * G.cd, ((i / G.cols) | 0) * G.cd, G.cd, G.cd);
            }
          }
        } while (i < G.n && (dl.timeRemaining() > 2 || performance.now() - t0 < 8));
      });
      if (P.gen !== P.genWant) return null; // a rebuild started meanwhile
    }
    return c;
  }

  /* ---------- precompute ---------- */
  let preparing = null;
  function prepare() {
    if (preparing) return preparing;
    preparing = (async () => {
      const maps = await Promise.all(photos.map((P) => P.map || loadMap(P.cfg.map)));
      photos.forEach((P, k) => { P.map = maps[k]; });
      for (const P of photos) await rebuild(P);
    })().catch((e) => { console.warn('nightprint: prepare failed', e); preparing = null; });
    return preparing;
  }

  async function rebuild(P) {
    P.genWant = (P.genWant || 0) + 1;
    const gen = P.genWant;
    P.gen = gen;
    P.ready = false;
    if (!buildGrid(P)) return;
    const G = P.grid;
    await buildAtlas(G.cd);
    const base = await renderVariant(P, 0, 0, G.base);
    if (!base) return;
    const slat = reduced ? null : await renderVariant(P, 1, SLAT_EXPO, null);
    const streak = reduced ? null : await renderVariant(P, 2, STREAK_EXPO, null);
    if (P.gen !== gen) return;
    P.base = base; P.slat = slat; P.streak = streak;
    for (const c of [P.cv, P.mc]) { c.width = base.width; c.height = base.height; }
    if (P.qc) { P.qc.width = base.width; P.qc.height = base.height; drawQA(P); }
    P.colSrc = new Int8Array(G.cols).fill(-2);
    G.tiles.set(G.base);
    P.ready = true;
    P.motes = null;
    // a rebuild while the print is showing: put the static print straight back (no second strobe)
    if (state === 'rest' || state === 'still') { P.ctx.drawImage(base, 0, 0); P.cv.classList.add('is-on'); }
  }

  function drawQA(P) {
    const x = P.qc.getContext('2d'), w = P.qc.width, h = P.qc.height;
    x.clearRect(0, 0, w, h);
    x.lineWidth = Math.max(1, P.grid.cd / 6);
    x.strokeStyle = '#F2A04F';
    x.fillStyle = '#F2A04F';
    x.font = `600 ${Math.round(P.grid.cd * 1.4)}px "Mona Sans"`;
    for (const [name, poly] of Object.entries(P.cfg.qa)) {
      if (!poly) continue;
      x.beginPath();
      poly.forEach(([u, v], k) => (k ? x.lineTo(u * w, v * h) : x.moveTo(u * w, v * h)));
      x.closePath(); x.stroke();
      x.fillText(name, poly[0][0] * w + 4, poly[0][1] * h - 4);
    }
    const H = P.cfg.halo;
    if (H) {
      x.strokeStyle = '#E6E7EE';
      x.strokeRect((H.x - H.rx) * w, (H.y - H.ry) * h, 2 * H.rx * w, 2 * H.ry * h);
      x.beginPath(); x.ellipse(H.x * w, H.y * h, H.rx * w, H.ry * h, 0, 0, Math.PI * 2); x.stroke();
      x.fillStyle = '#E6E7EE'; x.fillText('halo', (H.x - H.rx) * w + 4, (H.y - H.ry) * h - 4);
    }
  }

  /* ---------- the strobe ---------- */
  // lead edge position in photo widths, at ms since this photo's strobe start
  const TRAIN = SLATS * SLAT_W + (SLATS - 1) * SLAT_GAP;
  const SPEED = (1 + TRAIN) / (STROBE_MS - STREAK_MS) * 1; // widths per ms; the tail streak clears at STROBE_MS
  const TRAIL = SPEED * STREAK_MS;
  // per column: -1 ahead (grains), 0 print, 1 slat, 2 streak
  function columnSource(xc, lead) {
    if (xc > lead) return -1;
    const back = lead - xc; // distance behind the lead edge
    const pitch = SLAT_W + SLAT_GAP;
    const k = Math.floor(back / pitch);
    if (k < SLATS) {
      const inSlat = back - k * pitch;
      if (inSlat <= SLAT_W) return 1;
      return 2; // a gap is inside the trailing streak of the slat ahead of it
    }
    const tail = back - (SLATS - 1) * pitch - SLAT_W;
    return tail < TRAIL ? 2 : 0;
  }
  const SRC_OF = (P, s) => (s === 1 ? P.slat : s === 2 ? P.streak : P.base);

  function drawStrobe(P, ms) {
    const G = P.grid;
    const lead = (ms - P.cfg.lag) * SPEED;
    const cw = G.cd, H = P.cv.height;
    let c = 0;
    while (c < G.cols) {
      const s = columnSource((c + 0.5) / G.cols, lead);
      let e = c + 1;
      while (e < G.cols && columnSource((e + 0.5) / G.cols, lead) === s) e++;
      // redraw only the runs whose source changed
      let dirty = false;
      for (let k = c; k < e; k++) if (P.colSrc[k] !== s) { dirty = true; P.colSrc[k] = s; }
      if (dirty) {
        if (s === -1) P.ctx.clearRect(c * cw, 0, (e - c) * cw, H);
        else P.ctx.drawImage(SRC_OF(P, s), c * cw, 0, (e - c) * cw, H, c * cw, 0, (e - c) * cw, H);
      }
      c = e;
    }
    return lead - TRAIN - TRAIL > 1; // done
  }

  /* ---------- halo breathing ---------- */
  function breathe(P, now, half) {
    const G = P.grid;
    if (!G.halo) return;
    const b = HALO_AMP * Math.sin((now / HALO_PERIOD) * Math.PI * 2);
    P.ctx.fillStyle = NIGHT;
    for (let j = half; j < G.halo.length; j += 2) {
      const i = G.halo[j];
      const id = tileAt(G, i, 0, 0, b);
      if (id !== G.tiles[i]) { G.tiles[i] = id; drawTile(P.ctx, G.cd, G.cols, i, id); }
    }
  }

  /* ---------- motes: dust in the light ---------- */
  const MOTE_N = 24;
  function seedMotes(P) {
    const G = P.grid, lit = [];
    for (let i = 0; i < G.n; i++) if (G.T[i] > 0.34 && G.mat[i] !== 4) lit.push(i);
    P.lit = lit;
    P.motes = [];
    let seed = 7 + P.cfg.key.length * 13;
    P.rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    for (let k = 0; k < MOTE_N; k++) P.motes.push(spawnMote(P, {}, true));
  }
  function spawnMote(P, m, first) {
    const G = P.grid, R = P.rnd;
    if (!P.lit.length) { m.dead = true; return m; }
    const i = P.lit[Math.floor(R() * P.lit.length)];
    m.x = (i % G.cols) + R(); m.y = ((i / G.cols) | 0) + R();
    m.vx = (R() - 0.5) * 0.5; m.vy = -0.15 - R() * 0.35; // cells per second, a slow rise
    m.g = R() < 0.5 ? 0 : R() < 0.6 ? 20 : 2; // · ' +
    m.life = 3 + R() * 5; m.age = first ? R() * m.life : 0;
    m.dead = false;
    return m;
  }
  function drawMotes(P, dt) {
    const G = P.grid, x = P.mctx, cd = G.cd;
    x.clearRect(0, 0, P.mc.width, P.mc.height);
    for (const m of P.motes) {
      if (m.dead) continue;
      m.age += dt; m.x += m.vx * dt; m.y += m.vy * dt;
      const cx = Math.floor(m.x), cy = Math.floor(m.y);
      if (m.age > m.life || cx < 0 || cy < 0 || cx >= G.cols || cy >= G.rows) { spawnMote(P, m); continue; }
      const i = cy * G.cols + cx, t = G.T[i];
      if (t < 0.2) { spawnMote(P, m); continue; } // left the light
      // blink in and out rather than fade: first and last 0.4 s it shows every other 120 ms
      const edge = Math.min(m.age, m.life - m.age);
      if (edge < 0.4 && Math.floor(m.age * 8) % 2) continue;
      // over bright cells a mote is cut out in Void (the flake inversion)
      const row = G.tiles[i] && t > 0.55 ? VOID_ROW : stepOf(Math.min(1, t + 0.35));
      x.drawImage(atlas, m.g * cd, row * cd, cd, cd, Math.round(m.x * cd - cd / 2), Math.round(m.y * cd - cd / 2), cd, cd);
    }
  }

  /* ---------- exit: Bayer-order dissolve ---------- */
  function dissolve(P, p) {
    const G = P.grid, cd = G.cd;
    const lim = 64 * (1 - p); // cells whose Bayer rank is above lim are gone
    const prev = P.dissolveLim == null ? 64 : P.dissolveLim;
    if (lim >= prev) return;
    for (let cy = 0; cy < G.rows; cy++) for (let cx = 0; cx < G.cols; cx++) {
      const r = BAYER8[((cy & 7) << 3) | (cx & 7)] * 64;
      if (r >= lim && r < prev) P.ctx.clearRect(cx * cd, cy * cd, cd, cd);
    }
    P.dissolveLim = lim;
  }

  /* ---------- state ---------- */
  let state = 'off'; // off | strobe | rest | still (reduced/frozen) | exit
  let t0 = 0, exitT0 = 0, holdT0 = 0, lastHold = false, lastHalo = 0, haloHalf = 0, lastMote = 0;
  let restOn = false;
  const ema = { v: 0, n: 0 };
  let quality = 0; // 0 full, 1 no motes, 2 no breathing, 3 strobe at half rate
  let frameOdd = false;

  function engineRest(v) {
    if (!site.engine) return;
    site.engine.setRest('offduty', v);
    restOn = v > 0;
  }

  function gated() {
    return S.loaded && !S.overlay && html.classList.contains('grains-on');
  }
  function holding(now) {
    const st = S.st;
    const h = !!st && st.kind === 'hold' && st.sec && st.sec.id === 'off-duty';
    if (h && !lastHold) holdT0 = now;
    lastHold = h;
    return h ? st : null;
  }
  function eligible(now) {
    const st = holding(now);
    if (!st || !gated()) return false;
    if (st.u > 0.94) return false;
    const age = now - holdT0;
    return age >= 350 || (st.u > 0.04 && age >= 120);
  }
  function near() {
    const st = S.st;
    if (!st) return false;
    if (st.kind === 'trans') return [st.from.i, st.to.i].some((i) => Math.abs(i - secIdx) <= 1);
    return Math.abs(st.i - secIdx) <= 1;
  }
  const allReady = () => photos.every((P) => P.ready);

  function show(on) {
    for (const P of photos) {
      if (!on || reduced) P.box.classList.toggle('np-rest', on);
      P.cv.classList.toggle('is-on', on);
      P.mc.classList.toggle('is-on', on && !reduced && S.bp !== 'm');
    }
  }

  function enter(now) {
    for (const P of photos) {
      P.colSrc.fill(-2);
      P.dissolveLim = null;
      P.grid.tiles.set(P.grid.base);
      P.mctx.clearRect(0, 0, P.mc.width, P.mc.height);
      if (reduced) { P.ctx.drawImage(P.base, 0, 0); }
      else P.ctx.clearRect(0, 0, P.cv.width, P.cv.height);
    }
    show(true);
    engineRest(1);
    t0 = now;
    state = reduced ? 'still' : 'strobe';
  }
  function leave(now) {
    if (state === 'off' || state === 'exit') return;
    engineRest(0);
    if (reduced) { show(false); state = 'off'; return; }
    for (const P of photos) { P.dissolveLim = null; P.mc.classList.remove('is-on'); P.box.classList.remove('np-rest'); }
    exitT0 = now;
    state = 'exit';
  }

  function frame(now) {
    const want = eligible(now) && allReady();
    if (want && (state === 'off' || state === 'exit')) enter(now);
    else if (!want && state !== 'off' && state !== 'exit') leave(now);
    if (restOn && state !== 'off' && state !== 'exit') engineRest(1); // idempotent, re-assert

    const d0 = performance.now();
    if (state === 'strobe') {
      const ms = FREEZE != null ? FREEZE : now - t0;
      frameOdd = !frameOdd;
      if (quality < 3 || frameOdd || FREEZE != null) {
        let done = true;
        for (const P of photos) done = drawStrobe(P, ms) && done;
        if (done && FREEZE == null) {
          state = 'rest';
          for (const P of photos) { P.ctx.drawImage(P.base, 0, 0); P.grid.tiles.set(P.grid.base); P.box.classList.add('np-rest'); }
          lastHalo = now; lastMote = now;
        }
      }
    } else if (state === 'rest') {
      const step = S.bp === 'm' ? 200 : 100;
      if (quality < 2 && now - lastHalo >= step) {
        lastHalo = now; haloHalf ^= 1;
        for (const P of photos) {
          if (S.bp === 'm') { breathe(P, now, 0); breathe(P, now, 1); } // phone: whole halo every 200 ms
          else breathe(P, now, haloHalf); // desktop: alternate rows every 100 ms
        }
      }
      if (quality < 1 && S.bp !== 'm' && now - lastMote >= 33) {
        const dt = Math.min(0.1, (now - lastMote) / 1000);
        lastMote = now;
        for (const P of photos) { if (!P.motes) seedMotes(P); drawMotes(P, dt); }
      }
    } else if (state === 'exit') {
      const p = clamp01((now - exitT0) / EXIT_MS);
      for (const P of photos) dissolve(P, p);
      if (p >= 1) { show(false); state = 'off'; }
    }
    const spent = performance.now() - d0;
    if (state === 'strobe' || state === 'rest') {
      ema.v = ema.n < 30 ? (ema.v * ema.n + spent) / (ema.n + 1) : ema.v + (spent - ema.v) / 30;
      ema.n++;
      if (ema.n > 30 && ema.v > BUDGET_MS && quality < 3) { quality++; ema.n = 0; ema.v = 0; if (quality >= 1) for (const P of photos) P.mctx.clearRect(0, 0, P.mc.width, P.mc.height); }
    }
  }

  /* ---------- loop management: run only near Off duty ---------- */
  let raf = 0;
  function tick(now) {
    raf = 0;
    try {
      if (near() || state !== 'off') {
        if (!preparing) prepare();
        frame(now);
      } else if (restOn) engineRest(0);
    } catch (e) {
      console.warn('nightprint frame failed', e);
      engineRest(0); show(false); state = 'off';
      return;
    }
    // keep looping while a print is up; near but off, only while the scroll state settles (the
    // 500 ms check below catches anything that changes S without a scroll)
    if (state !== 'off' || (near() && performance.now() - lastScrollT < 600)) {
      if (reduced && (state === 'still' || state === 'off')) return; // woken by scroll
      raf = requestAnimationFrame(tick);
    }
  }
  let lastScrollT = 0;
  function wake() { if (!raf) raf = requestAnimationFrame(tick); }
  window.addEventListener('scroll', () => { lastScrollT = performance.now(); wake(); }, { passive: true });
  window.addEventListener('resize', wake, { passive: true });
  // overlay open/close and the intro finishing change S without a scroll
  setInterval(() => {
    if (raf || !(near() || state !== 'off')) return;
    if (reduced) tick(performance.now()); // reduced motion: no rAF once the print is shown
    else wake();
  }, 500);
  wake();
  // read-only handle for checks
  site.nightprint = { get state() { return state; }, get quality() { return quality; }, get ready() { return photos.map((P) => !!P.ready); }, get prep() { return !!preparing; } };

  /* ---------- resize: rebuild only on a real layout change (not main's ±3% truck) ---------- */
  let rzT = 0;
  const ro = new ResizeObserver(() => {
    clearTimeout(rzT);
    rzT = setTimeout(() => {
      for (const P of photos) {
        if (!P.grid || !P.map) continue;
        const r = P.box.getBoundingClientRect();
        if (Math.abs(r.width - P.grid.w) / P.grid.w > 0.06 || S.bp !== P.grid.bp) rebuild(P).then(wake);
      }
    }, 300);
  });
  photos.forEach((P) => ro.observe(P.box));
}
