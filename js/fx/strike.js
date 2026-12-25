// Strike: the seam between the projects and the record. During the Hisaab to Receipts transition, glyph
// rain ("|" and ":" streaks in three depths) falls over the morph. On the forward arrival in Receipts one
// bolt, rasterised into a character grid, strikes the top of the heading twice; the heading burns in cell
// by cell from the impact, white-hot, cools to ink and hands back to the real DOM heading. Lightning picks
// out the edges of the heading and of "AIR 4" that face the bolt, glyph sparks fly, and the grains take one
// real shock ring. About 1.4 s, then nothing for at least 15 s.
//
// Layer: a viewport canvas right after #grains (z 0), so it sits over the grains and under all page text.
// Photosafety: the strike only ever darkens the page (a flat veil); the lit area (bolt, halo, sparks) stays
// small, there are two flashes inside 200 ms, then nothing.
// Reduced motion: the module does nothing at all.
//
// Dev: ?strikeat=<ms> freezes the strike timeline at that ms and replays it whenever the scroll sits at
//      Receipts u 0 to 0.08 (no cooldown). ?raint=<0..1> forces the rain density, frozen, anywhere.

const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const remap = (x, a, b) => clamp((x - a) / (b - a));
const smooth = (x) => x * x * (3 - 2 * x);

// timeline (ms from strike start)
const T_HIT = 220, T_DARK = 286, T_RE = 320, T_RE_END = 386, T_COOL_END = 836;
const T_HAND = 1120, T_HAND_END = 1370, T_END = 2600;
const BURN_SPREAD = 380, BURN_COOL = 500;
const COOLDOWN = 15000;

// rain layers: far, mid, near
const R_SIZE = [10, 13, 16];
const R_ALPHA = [0.35, 0.45, 0.55];
const R_SPEED = [900, 1300, 1800];
const R_SHARE = [0.45, 0.35, 0.2];
const R_SEQ = [
  [':|', '||', '|:', ':|'],
  [':||', '|||', '::|', ':|:'],
  [':|||', '::|||', ':||||', '|:||'],
];
const LEANS = [6, 7, 8, 9, 10];

// cell glyphs
const G_FULL = 0, G_DARK = 1, G_MED = 2, G_LIGHT = 3, G_VBAR = 4, G_SL = 5, G_BS = 6, G_DASH = 7, G_DOT = 8;
const CELL_GLYPHS = ['', '', '', '', '|', '/', '\\', '-', '·'];
const C_HEAD = 0, C_SOD = 1, C_INK = 2, C_INK2 = 3, C_INK3 = 4;
const SPARK_GLYPHS = ['.', "'", '+', '*'];

/* deterministic noise, no allocation */
function hash1(i) {
  let h = Math.imul(i | 0, 0x27d4eb2d) ^ 0x165667b1;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13;
  return ((h >>> 0) / 4294967296) * 2 - 1;
}
function noise1(x) {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  return hash1(i) * (1 - u) + hash1(i + 1) * u;
}
function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export async function init(site) {
  if (site.reduced) return;
  const S = site.S;
  const html = document.documentElement;
  const HIS = site.secs.find((s) => s.id === 'hisaab');
  const REC = site.secs.find((s) => s.id === 'receipts');
  const grains = document.getElementById('grains');
  if (!HIS || !REC || !grains) return;
  const heading = REC.el.querySelector('.rc-head .display');
  if (!heading) return;

  const q = new URLSearchParams(location.search);
  const FREEZE = q.has('strikeat') ? Math.max(0, +q.get('strikeat') || 0) : null;
  const RAINT = q.has('raint') ? clamp(+q.get('raint') || 0) : null;
  const DBG = FREEZE != null || RAINT != null || q.has('strikedbg');
  const dbg = { strikes: 0, shocks: 0, ema: 0, level: 0 };
  if (DBG) window.__strike = dbg;

  // colours from the tokens
  const cs = getComputedStyle(html);
  const tok = (n, f) => (cs.getPropertyValue(n) || '').trim() || f;
  const COL = [tok('--headlight', '#E6E7EE'), tok('--sodium', '#F2A04F'), tok('--ink', '#EEF0EC'), tok('--ink-2', '#AEB1A6'), tok('--ink-3', '#7A7D72')];
  const NIGHT_RGB = '6,7,5';

  try {
    await Promise.all([
      document.fonts.load('800 16px "Mona Sans"'),
      document.fonts.load('700 16px "Mona Sans"'),
      document.fonts.load('250 40px "Mona Sans"'),
      document.fonts.load('800 40px "Mona Grain"'),
    ]);
  } catch (e) { /* draw with whatever is there */ }

  /* ------------------------------------------------------------ canvas */
  const cv = document.createElement('canvas');
  cv.className = 'fx-strike';
  cv.setAttribute('aria-hidden', 'true');
  grains.after(cv);
  const ctx = cv.getContext('2d');

  let vw = innerWidth, vh = innerHeight, needSize = true;
  let navH = 64;
  let level = 0; // quality ladder: 0 full, 1 DPR 1.5, 2 DPR 1, 3 fewer streaks
  const dprFor = () => Math.min(level === 0 ? 2 : level === 1 ? 1.5 : 1, window.devicePixelRatio || 1);
  let dpr = dprFor();
  let bp = '';
  let cw = 6, chh = 10;

  function readNav() {
    navH = parseFloat(getComputedStyle(html).getPropertyValue('--nav-h')) || 64;
  }
  readNav();

  /* ------------------------------------------------------------ atlases */
  let cellAtlas = null, cellW = 0, cellH = 0; // device px per cell sprite
  let sparkAtlas = null, spW = 0, spH = 0, spCss = 0;
  let rainAtlas = null;
  const rainRect = new Float32Array(3 * LEANS.length * 4 * 4); // sx, sy, sw, sh (device px)
  let atlasKey = '';

  function glyphCentered(g, ch, x0, y0, w, h, fontPx, weight, family) {
    g.font = `${weight} ${fontPx}px ${family}`;
    const m = g.measureText(ch);
    const gw = (m.actualBoundingBoxLeft || 0) + (m.actualBoundingBoxRight || m.width);
    const gh = (m.actualBoundingBoxAscent || fontPx * 0.7) + (m.actualBoundingBoxDescent || 0);
    const x = x0 + (w - gw) / 2 + (m.actualBoundingBoxLeft || 0);
    const y = y0 + (h - gh) / 2 + (m.actualBoundingBoxAscent || fontPx * 0.7);
    g.fillText(ch, x, y);
  }

  // cells: 9 glyphs x 5 colours, w x h css px each
  function makeCellAtlas(cwx, chx) {
    const W = Math.max(1, Math.round(cwx * dpr)), H = Math.max(1, Math.round(chx * dpr));
    const cvA = document.createElement('canvas');
    cvA.width = W * CELL_GLYPHS.length;
    cvA.height = H * COL.length;
    const g = cvA.getContext('2d');
    const px = Math.max(1, Math.round(dpr)); // one css pixel, in device px
    for (let c = 0; c < COL.length; c++) {
      g.fillStyle = COL[c];
      for (let k = 0; k < CELL_GLYPHS.length; k++) {
        const x0 = k * W, y0 = c * H;
        if (k <= G_LIGHT) {
          // block shades as pixel patterns, one css px gap right and bottom so the cells read as a grid
          const gap = cwx >= 5 ? px : 1;
          const w = W - gap, h = H - gap;
          if (k === G_FULL) { g.fillRect(x0, y0, w, h); continue; }
          for (let iy = 0, yy = 0; yy < h; iy++, yy += px) {
            for (let ix = 0, xx = 0; xx < w; ix++, xx += px) {
              const on = k === G_DARK ? !(ix % 2 === 1 && iy % 2 === 1) : k === G_MED ? (ix + iy) % 2 === 0 : (ix % 2 === 0 && iy % 2 === 0);
              if (on) g.fillRect(x0 + xx, y0 + yy, Math.min(px, w - xx), Math.min(px, h - yy));
            }
          }
        } else {
          glyphCentered(g, CELL_GLYPHS[k], x0, y0, W, H, chx * 1.08 * dpr, 800, '"Mona Sans"');
        }
      }
    }
    return { cv: cvA, W, H };
  }
  let burnAtlas = null, burnW = 0, burnH = 0, burnKey = '', bw = 6, bh = 10;
  function ensureBurnAtlas() {
    const key = `${dpr}|${bw}x${bh}`;
    if (key === burnKey) return;
    burnKey = key;
    const A = makeCellAtlas(bw, bh);
    burnAtlas = A.cv; burnW = A.W; burnH = A.H;
  }

  function buildAtlases() {
    const key = `${dpr}|${cw}x${chh}`;
    if (key === atlasKey) return;
    atlasKey = key;
    const A = makeCellAtlas(cw, chh);
    cellAtlas = A.cv; cellW = A.W; cellH = A.H;
    burnKey = ''; ensureBurnAtlas();
    // sparks: 4 glyphs x 2 colours (headlight, sodium)
    spCss = Math.round(chh * 1.7);
    spW = Math.round(spCss * 0.8 * dpr); spH = Math.round(spCss * dpr);
    sparkAtlas = document.createElement('canvas');
    sparkAtlas.width = spW * SPARK_GLYPHS.length;
    sparkAtlas.height = spH * 2;
    const sg = sparkAtlas.getContext('2d');
    for (let c = 0; c < 2; c++) {
      sg.fillStyle = COL[c];
      for (let k = 0; k < SPARK_GLYPHS.length; k++) glyphCentered(sg, SPARK_GLYPHS[k], k * spW, c * spH, spW, spH, spCss * dpr, 800, '"Mona Sans"');
    }
    // rain: 3 layers x 5 leans x 4 variants, packed in rows
    const pad = 2;
    const entries = [];
    let aw = 0, ah = 0;
    for (let L = 0; L < 3; L++) {
      const size = R_SIZE[L], step = size * 0.92;
      for (let b = 0; b < LEANS.length; b++) {
        const tl = Math.tan((LEANS[b] * Math.PI) / 180);
        for (let v = 0; v < 4; v++) {
          const seq = R_SEQ[L][v];
          const n = seq.length;
          const wCss = size * 0.45 + (n - 1) * step * tl + pad * 2;
          const hCss = n * step + pad * 2;
          entries.push({ L, b, v, seq, size, step, tl, w: Math.ceil(wCss * dpr), h: Math.ceil(hCss * dpr) });
        }
      }
    }
    // simple shelf packing, 512 device px wide
    const AW = Math.max(512, Math.ceil(64 * dpr));
    let sx = 0, sy = 0, rowH = 0;
    for (const e of entries) {
      if (sx + e.w > AW) { sx = 0; sy += rowH + 1; rowH = 0; }
      e.sx = sx; e.sy = sy;
      sx += e.w + 1; rowH = Math.max(rowH, e.h);
      aw = Math.max(aw, sx); ah = Math.max(ah, sy + rowH);
    }
    rainAtlas = document.createElement('canvas');
    rainAtlas.width = Math.max(1, aw); rainAtlas.height = Math.max(1, ah);
    const rg = rainAtlas.getContext('2d');
    rg.textBaseline = 'alphabetic';
    for (const e of entries) {
      const n = e.seq.length;
      rg.fillStyle = COL[[C_INK3, C_INK2, C_INK][e.L]];
      rg.font = `700 ${e.size * dpr}px "Mona Sans"`;
      for (let i = 0; i < n; i++) {
        // tail glyphs (top) a fill level dimmer than the head
        rg.globalAlpha = i === n - 1 ? 1 : i === 0 ? 0.5 : 0.8;
        const x = e.sx + (pad + i * e.step * e.tl) * dpr;
        const y = e.sy + (pad + (i + 1) * e.step - e.size * 0.12) * dpr;
        rg.fillText(e.seq[i], x, y);
      }
      rg.globalAlpha = 1;
      const o = ((e.L * LEANS.length + e.b) * 4 + e.v) * 4;
      rainRect[o] = e.sx; rainRect[o + 1] = e.sy; rainRect[o + 2] = e.w; rainRect[o + 3] = e.h;
    }
  }

  /* ------------------------------------------------------------ rain state */
  const RMAX = 700;
  const rx = new Float32Array(RMAX), ry = new Float32Array(RMAX), rr = new Float32Array(RMAX);
  const rl = new Uint8Array(RMAX), rv = new Uint8Array(RMAX);
  let rN = 0, rCountKey = '';
  let lcg = 0x9e3779b9;
  const rnd = () => ((lcg = (Math.imul(lcg, 1664525) + 1013904223) >>> 0) / 4294967296);
  function setupRain() {
    const base = bp === 'm' ? 260 : bp === 't' ? 450 : 700;
    const n = level >= 3 ? Math.round(base * 0.6) : base;
    const key = `${n}|${vw}x${vh}`;
    if (key === rCountKey) return;
    rCountKey = key;
    rN = n;
    let k = 0;
    for (let L = 0; L < 3; L++) {
      const m = L === 2 ? n - k : Math.round(n * R_SHARE[L]);
      for (let j = 0; j < m && k < n; j++, k++) {
        rl[k] = L; rv[k] = (rnd() * 4) | 0; rr[k] = rnd();
        rx[k] = rnd() * (vw + vh * 0.18) - vh * 0.18;
        ry[k] = rnd() * (vh + 80) - 80;
      }
    }
  }

  /* ------------------------------------------------------------ text rects (dims rain to 30%) */
  const tr = new Float32Array(4 * 24);
  let trN = 0;
  function readRects() {
    trN = 0;
    const els = [
      ...HIS.el.querySelectorAll('.stage [data-in].is-shown'),
      ...REC.el.querySelectorAll('.stage [data-in].is-shown'),
      heading,
      ...REC.el.querySelectorAll('.rz-card.is-vis'),
    ];
    for (const el of els) {
      if (trN >= 24) break;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) continue;
      const o = trN * 4;
      tr[o] = r.left - 6; tr[o + 1] = r.top - 6; tr[o + 2] = r.right + 6; tr[o + 3] = r.bottom + 6;
      trN++;
    }
  }
  function inText(x, y) {
    for (let i = 0; i < trN; i++) {
      const o = i * 4;
      if (x >= tr[o] && x <= tr[o + 2] && y >= tr[o + 1] && y <= tr[o + 3]) return true;
    }
    return false;
  }

  /* ------------------------------------------------------------ strike geometry */
  const K = {
    on: false, t0: 0, shocked: false, handed: false, cols: 0, rows: 0,
    // bolt cells
    bN: 0, bIdx: null, bKind: null, bGl: null, bFade: null,
    // burn cells
    uN: 0, uX: null, uY: null, uIgn: null,
    // edge flash cells
    eN: 0, eX: null, eY: null, eGl: null, eS: null,
    // sparks
    sN: 0, sVx: null, sVy: null, sLife: null, sGl: null,
    ix: 0, iy: 0, gx: -1, gy: -1, sOrg: null,
  };

  function dirGlyph(dx, dy) {
    const ax = Math.abs(dx), ay = Math.abs(dy);
    if (ax < ay * 0.41) return G_VBAR;
    if (ay < ax * 0.41) return G_DASH;
    return dx * dy > 0 ? G_BS : G_SL;
  }

  // midpoint displacement from a to b, 2^levels segments, lateral offsets only
  function mpd(ax, ay, bx, by, levels, amp0, R) {
    const n = 1 << levels;
    const xs = new Float32Array(n + 1), ys = new Float32Array(n + 1);
    xs[0] = ax; ys[0] = ay; xs[n] = bx; ys[n] = by;
    const len = Math.hypot(bx - ax, by - ay) || 1;
    const nx = -(by - ay) / len, ny = (bx - ax) / len;
    let amp = amp0;
    for (let step = n; step > 1; step >>= 1) {
      const h = step >> 1;
      for (let i = h; i < n; i += step) {
        const o = (R() * 2 - 1) * amp;
        xs[i] = (xs[i - h] + xs[i + h]) / 2 + nx * o;
        ys[i] = (ys[i - h] + ys[i + h]) / 2 + ny * o;
      }
      amp *= 0.56;
    }
    return { xs, ys, n };
  }

  // rasterise a polyline into cells: returns visited cells in order with their direction glyph
  function raster(path, out) {
    const { xs, ys, n } = path;
    const stepLen = Math.min(cw, chh) * 0.45;
    let last = -1;
    for (let i = 0; i < n; i++) {
      const dx = xs[i + 1] - xs[i], dy = ys[i + 1] - ys[i];
      const L = Math.hypot(dx, dy);
      const m = Math.max(1, Math.ceil(L / stepLen));
      const gl = dirGlyph(dx, dy);
      for (let j = 0; j <= m; j++) {
        const x = xs[i] + (dx * j) / m, y = ys[i] + (dy * j) / m;
        const c = Math.floor(x / cw), r = Math.floor(y / chh);
        if (c < 0 || r < 0 || c >= K.cols || r >= K.rows) continue;
        const idx = r * K.cols + c;
        if (idx === last) continue;
        last = idx;
        out.push(idx, gl, i / n);
      }
    }
  }

  // text mask into a coverage grid (cells), drawn from the real letter rects
  function maskFrom(drawList, x0c, y0c, nc, nr, cw, chh) {
    const mc = document.createElement('canvas');
    mc.width = nc * cw; mc.height = nr * chh;
    const g = mc.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff';
    g.textBaseline = 'alphabetic';
    const ox = x0c * cw, oy = y0c * chh;
    for (const d of drawList) {
      g.font = d.font;
      const adv = g.measureText(d.ch).width || 1;
      const sx = clamp(d.w / adv, 0.5, 2);
      g.save();
      g.translate(d.x - ox, d.base - oy);
      g.scale(sx, 1);
      g.fillText(d.ch, 0, 0);
      g.restore();
    }
    const img = g.getImageData(0, 0, mc.width, mc.height).data;
    const cov = new Float32Array(nc * nr);
    const W = mc.width;
    for (let r = 0; r < nr; r++) {
      for (let c = 0; c < nc; c++) {
        let s = 0;
        for (let y = r * chh; y < (r + 1) * chh; y++) {
          let p = (y * W + c * cw) * 4 + 3;
          for (let x = 0; x < cw; x++, p += 4) if (img[p] > 127) s++;
        }
        cov[r * nc + c] = s / (cw * chh);
      }
    }
    return cov;
  }

  function fontMetrics(font) {
    const g = (fontMetrics.g ||= document.createElement('canvas').getContext('2d'));
    g.font = font;
    const m = g.measureText('Hg');
    return { A: m.fontBoundingBoxAscent || 0, D: m.fontBoundingBoxDescent || 0 };
  }

  function buildStrike() {
    K.cols = Math.ceil(vw / cw) + 1;
    K.rows = Math.ceil(vh / chh) + 1;
    const seed = (Date.now() / 1000) | 0;
    const R = mulberry(FREEZE != null ? 7 : seed);

    // heading mask from its letter spans (inline-blocks: baseline = top + (h + A - D) / 2)
    const hcs = getComputedStyle(heading);
    const fs = parseFloat(hcs.fontSize) || 100;
    const ls = parseFloat(hcs.letterSpacing) || 0;
    const hFont = `800 ${fs}px "Mona Grain"`;
    const hm = fontMetrics(hFont);
    const letters = [...heading.querySelectorAll('.h-ch')];
    const list = [];
    let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
    for (const el of letters) {
      const r = el.getBoundingClientRect();
      if (r.width < 1) continue;
      const base = r.top + (r.height + hm.A - hm.D) / 2;
      list.push({ ch: el.textContent, x: r.left, w: r.width - ls, base, font: hFont });
      bx0 = Math.min(bx0, r.left); bx1 = Math.max(bx1, r.right);
      by0 = Math.min(by0, base - hm.A); by1 = Math.max(by1, base + hm.D);
    }
    if (!list.length || bx1 < 0 || bx0 > vw || by1 < 0 || by0 > vh) return false;
    // the burn has its own lattice, about a fourteenth of the heading size (5x9 on desktop, 3x4 on a phone),
    // so the word stays legible as cells at every heading size
    bh = Math.round(clamp(fs / 14, 4, chh)); bw = Math.max(3, Math.round(bh * 0.6));
    ensureBurnAtlas();
    const hx0 = Math.max(0, Math.floor(bx0 / bw) - 1), hy0 = Math.max(0, Math.floor(by0 / bh) - 1);
    const hnc = Math.ceil(bx1 / bw) + 2 - hx0, hnr = Math.ceil(by1 / bh) + 2 - hy0;
    const hcov = maskFrom(list, hx0, hy0, hnc, hnr, bw, bh);
    const TH = 0.5;

    // impact: the top of the letters at 60% of the word's width
    const ixCss = bx0 + 0.6 * (bx1 - bx0);
    let icol = Math.floor(ixCss / bw) - hx0, irow = -1;
    for (let dc = 0; dc < hnc && irow < 0; dc++) {
      for (const c of [icol + dc, icol - dc]) {
        if (c < 0 || c >= hnc) continue;
        for (let r = 0; r < hnr; r++) if (hcov[r * hnc + c] >= TH) { irow = r; icol = c; break; }
        if (irow >= 0) break;
      }
    }
    if (irow < 0) irow = 1;
    K.ix = (hx0 + icol + 0.5) * bw;
    K.iy = (hy0 + irow) * bh;

    // burn cells, ordered by distance from the impact
    const burn = [];
    let dmax = 1;
    for (let r = 0; r < hnr; r++) for (let c = 0; c < hnc; c++) {
      if (hcov[r * hnc + c] < TH) continue;
      const x = (hx0 + c + 0.5) * bw, y = (hy0 + r + 0.5) * bh;
      const d = Math.hypot(x - K.ix, (y - K.iy) * 0.8);
      dmax = Math.max(dmax, d);
      burn.push((hx0 + c) * bw, d, (hy0 + r) * bh, c * 7919 + r);
    }
    K.uN = burn.length / 4;
    K.uX = new Float32Array(K.uN); K.uY = new Float32Array(K.uN);
    K.uIgn = new Float32Array(K.uN);
    for (let i = 0; i < K.uN; i++) {
      K.uX[i] = burn[i * 4]; K.uY[i] = burn[i * 4 + 2];
      // a ragged front: the distance order plus a small per-cell jitter
      K.uIgn[i] = BURN_SPREAD * (burn[i * 4 + 1] / dmax) + 18 * hash1(burn[i * 4 + 3]);
    }

    // the first figure ("AIR 4"): its mask grounds the bolt and takes the edge flash
    let fg = null;
    const fig = REC.el.querySelector('.rz-card .rz-fig');
    if (fig && fig.firstChild) {
      const fcs = getComputedStyle(fig);
      const ffs = parseFloat(fcs.fontSize) || 60;
      const fls = parseFloat(fcs.letterSpacing) || 0;
      const fFont = `250 ${ffs}px "Mona Sans"`;
      const fm = fontMetrics(fFont);
      const range = document.createRange();
      const text = fig.firstChild.textContent || '';
      const fl = [];
      let fx0 = Infinity, fy0 = Infinity, fx1 = -Infinity, fy1 = -Infinity;
      for (let i = 0; i < text.length; i++) {
        if (text[i] === ' ') continue;
        range.setStart(fig.firstChild, i); range.setEnd(fig.firstChild, i + 1);
        const r = range.getBoundingClientRect();
        if (r.width < 1) continue;
        const base = r.top + fm.A * (r.height / Math.max(1, fm.A + fm.D));
        fl.push({ ch: text[i], x: r.left, w: r.width - fls, base, font: fFont });
        fx0 = Math.min(fx0, r.left); fx1 = Math.max(fx1, r.right); fy0 = Math.min(fy0, r.top); fy1 = Math.max(fy1, r.bottom);
      }
      const op = parseFloat(getComputedStyle(fig.closest('.rz-card')).opacity);
      if (fl.length && op > 0.5 && fy0 > by1 + 4 * chh && fy1 < vh) {
        const x0c = Math.max(0, Math.floor(fx0 / cw) - 1), y0c = Math.max(0, Math.floor(fy0 / chh) - 1);
        const nc = Math.min(K.cols - x0c, Math.ceil(fx1 / cw) + 2 - x0c), nr = Math.min(K.rows - y0c, Math.ceil(fy1 / chh) + 2 - y0c);
        if (nc > 0 && nr > 0) fg = { cov: maskFrom(fl, x0c, y0c, nc, nr, cw, chh), x0c, y0c, nc, nr };
      }
    }

    // the bolt. Leg 1: from just under the nav (x between the heading's left edge and the centre, to the
    // right of the impact so it slants in) to the top of the letters. On every layout the heading sits
    // right under the nav, so leg 1 is short; the strike carries on through the word (the burn) and
    // grounds on the top of the first figure, "AIR 4", which is the long leg.
    const xa = Math.min(bx0, vw / 2), xb = Math.max(bx0, vw / 2);
    const sx = clamp(K.ix + (bp === 'm' ? 14 + 22 * R() : 36 + 50 * R()), xa, Math.max(xa, xb));
    const sy = navH + 2 + R() * 12;
    const parts = [];
    const l1 = Math.hypot(K.ix - sx, K.iy - sy);
    parts.push(mpd(sx, sy, K.ix, K.iy, 5, l1 * 0.16, R));
    // through the word: the exit is the bottom of the letters near the impact column
    let ecol = icol, erow = irow;
    for (let r = hnr - 1; r >= irow; r--) if (hcov[r * hnc + icol] >= TH) { erow = r; break; }
    const ex = (hx0 + ecol + 0.5) * bw, ey = (hy0 + erow + 1) * bh;
    parts.push(mpd(K.ix, K.iy, ex, ey, 2, chh * 0.4, R));
    K.gx = -1; K.gy = -1;
    if (fg) {
      // ground: the top of the figure's ink in the column nearest the exit
      let best = -1, bestD = Infinity, gr = 0;
      for (let c = 0; c < fg.nc; c++) for (let r = 0; r < fg.nr; r++) {
        if (fg.cov[r * fg.nc + c] < 0.18) continue;
        const d = Math.abs((fg.x0c + c + 0.5) * cw - ex) + r * chh * 0.6;
        if (d < bestD) { bestD = d; best = c; gr = r; }
        break;
      }
      if (best >= 0) {
        K.gx = (fg.x0c + best + 0.5) * cw; K.gy = (fg.y0c + gr) * chh;
        const l2 = Math.hypot(K.gx - ex, K.gy - ey);
        parts.push(mpd(ex, ey, K.gx, K.gy, 6, l2 * 0.14, R));
      }
    }
    // join the legs into one polyline
    let tn = 0;
    for (const p of parts) tn += p.n;
    const trunk = { xs: new Float32Array(tn + 1), ys: new Float32Array(tn + 1), n: tn };
    let o = 0;
    for (const p of parts) {
      for (let i = 0; i <= p.n; i++) { trunk.xs[o + i] = p.xs[i]; trunk.ys[o + i] = Math.max(navH - 2, p.ys[i]); }
      o += p.n;
    }
    const n1 = parts[0].n, n2 = parts[0].n + parts[1].n; // leg 1 ends at n1, the word ends at n2
    const len = Math.max(l1, K.gy > 0 ? K.gy - ey : 0);
    const cells = [];
    raster(trunk, cells);
    const kind = new Uint8Array(K.cols * K.rows); // 0 none, 1 far halo, 2 near halo, 3 line, 4 core
    const gl = new Uint8Array(K.cols * K.rows);
    const fade = new Uint8Array(K.cols * K.rows); // branch decay step 0..2
    const order = [];
    const mark = (idx, k, g, f) => {
      if (kind[idx] > k || (kind[idx] === k && f >= fade[idx] && kind[idx])) return;
      if (!kind[idx]) order.push(idx);
      kind[idx] = k; gl[idx] = g; fade[idx] = f;
    };
    for (let i = 0; i < cells.length; i += 3) {
      const idx = cells[i], g = cells[i + 1];
      const c = idx % K.cols, r = (idx / K.cols) | 0;
      mark(idx, 4, G_FULL, 0);
      // a line glyph either side of the core, then a one to two cell halo
      for (const s of [-1, 1]) {
        if (c + s >= 0 && c + s < K.cols) mark(r * K.cols + c + s, 3, g, 0);
        if (c + 2 * s >= 0 && c + 2 * s < K.cols) mark(r * K.cols + c + 2 * s, 2, G_MED, 0);
        if (c + 3 * s >= 0 && c + 3 * s < K.cols) mark(r * K.cols + c + 3 * s, 1, (r + c) % 3 === 0 ? G_DOT : G_LIGHT, 0);
      }
    }
    // 2 or 3 branches that thin and die, off the long leg (or leg 1 when there is no ground leg)
    const nb = 2 + (R() < 0.5 ? 1 : 0);
    const lo = K.gy > 0 ? n2 : 0, hi = K.gy > 0 ? tn : n1;
    for (let b = 0; b < nb && hi - lo > 8; b++) {
      const at = Math.round(lo + (hi - lo) * (0.08 + 0.62 * ((b + R() * 0.8) / nb)));
      const ax = trunk.xs[at], ay = trunk.ys[at];
      const j = Math.min(tn, at + 6);
      const base = Math.atan2(trunk.ys[j] - ay, trunk.xs[j] - ax);
      const side = b % 2 === 0 ? 1 : -1;
      const ang = base + side * (0.4 + R() * 0.5);
      const bl = len * (0.2 + R() * 0.2);
      const bx = ax + Math.cos(ang) * bl, by = ay + Math.sin(ang) * bl;
      if (by <= ay + chh) continue;
      const br = mpd(ax, ay, bx, by, 5, bl * 0.24, R);
      const bc = [];
      raster(br, bc);
      for (let i = 0; i < bc.length; i += 3) {
        const f = bc[i + 2], idx = bc[i];
        mark(idx, 3, f > 0.8 ? G_DOT : bc[i + 1], f < 0.45 ? 0 : f < 0.8 ? 1 : 2);
        if (f < 0.35 && (idx % K.cols) + 1 < K.cols) mark(idx + 1, 1, G_DOT, 1);
      }
    }
    K.bN = order.length;
    K.bIdx = new Int32Array(K.bN);
    K.bKind = new Uint8Array(K.bN); K.bGl = new Uint8Array(K.bN); K.bFade = new Uint8Array(K.bN);
    // draw order: halo, lines, core
    const sorted = order.slice().sort((a, b) => kind[a] - kind[b]);
    for (let i = 0; i < K.bN; i++) {
      const idx = sorted[i];
      K.bIdx[i] = idx; K.bKind[i] = kind[idx]; K.bGl[i] = gl[idx]; K.bFade[i] = fade[idx];
    }

    // edge flash: outline cells facing the bolt (normal . direction to the bolt > 0.3)
    const edges = [];
    const edgeScan = (cov, x0c, y0c, nc, nr, th, tx, ty, cw, chh, sz) => {
      for (let r = 0; r < nr; r++) for (let c = 0; c < nc; c++) {
        const v = cov[r * nc + c];
        if (v < th) continue;
        const L = c > 0 ? cov[r * nc + c - 1] : 0, Rr = c < nc - 1 ? cov[r * nc + c + 1] : 0;
        const U = r > 0 ? cov[(r - 1) * nc + c] : 0, D = r < nr - 1 ? cov[(r + 1) * nc + c] : 0;
        if (L >= th && Rr >= th && U >= th && D >= th) continue;
        let nx = L - Rr, ny = U - D; // outward normal: toward less ink
        const nl = Math.hypot(nx, ny);
        if (nl < 1e-3) continue;
        nx /= nl; ny /= nl;
        const x = (x0c + c + 0.5) * cw, y = (y0c + r + 0.5) * chh;
        const bxv = tx - x, byv = ty - y, bl = Math.hypot(bxv, byv) || 1;
        if ((nx * bxv + ny * byv) / bl <= 0.3) continue;
        edges.push((x0c + c) * cw, (y0c + r) * chh, dirGlyph(-ny, nx), sz);
      }
    };
    const m1 = Math.round(n1 * 0.5);
    edgeScan(hcov, hx0, hy0, hnc, hnr, TH, trunk.xs[m1], Math.min(trunk.ys[m1], K.iy - 3 * chh), bw, bh, 1);
    if (fg && K.gy > 0) {
      const m2 = Math.round(n2 + (tn - n2) * 0.7);
      edgeScan(fg.cov, fg.x0c, fg.y0c, fg.nc, fg.nr, 0.18, trunk.xs[m2], trunk.ys[m2], cw, chh, 0);
    }
    K.eN = edges.length / 4;
    K.eX = new Float32Array(K.eN); K.eY = new Float32Array(K.eN); K.eGl = new Uint8Array(K.eN); K.eS = new Uint8Array(K.eN);
    for (let i = 0; i < K.eN; i++) { K.eX[i] = edges[i * 4]; K.eY[i] = edges[i * 4 + 1]; K.eGl[i] = edges[i * 4 + 2]; K.eS[i] = edges[i * 4 + 3]; }

    // sparks: most from the impact on the heading, a third from the ground on the figure
    const ns = bp === 'm' ? 50 : 90;
    const sp = bp === 'm' ? 0.72 : 1;
    K.sN = ns;
    K.sVx = new Float32Array(ns); K.sVy = new Float32Array(ns); K.sLife = new Float32Array(ns);
    K.sGl = new Uint8Array(ns); K.sOrg = new Uint8Array(ns);
    for (let i = 0; i < ns; i++) {
      const g = K.gy > 0 && i % 3 === 2;
      const a = -Math.PI / 2 + (R() * 2 - 1) * (g ? 1.15 : 1.35);
      const v = (140 + R() * R() * 520) * sp * (g ? 0.7 : 1);
      K.sVx[i] = Math.cos(a) * v; K.sVy[i] = Math.sin(a) * v;
      K.sLife[i] = 700 * (0.7 + R() * 0.45);
      K.sGl[i] = (R() * 4) | 0;
      K.sOrg[i] = g ? 1 : 0;
      // a spark that would come to rest on the page's text (the AIR 4 card, the body line) is dropped
      const se = (K.sLife[i] * 0.78) / 1000;
      const ex = (g ? K.gx : K.ix) + K.sVx[i] * se, ey = (g ? K.gy : K.iy) + K.sVy[i] * se + 750 * se * se;
      if (inText(ex, ey)) K.sLife[i] = 0;
    }
    return true;
  }

  /* ------------------------------------------------------------ heading hide / hand back */
  let hidden = false, handT = 0;
  function hide() {
    if (hidden) return;
    hidden = true;
    REC.el.classList.remove('fx-strike-hand');
    REC.el.classList.add('fx-strike-burn');
  }
  function show(fade) {
    if (!hidden) return;
    hidden = false;
    REC.el.classList.remove('fx-strike-burn');
    if (fade) {
      REC.el.classList.add('fx-strike-hand');
      clearTimeout(handT);
      handT = setTimeout(() => REC.el.classList.remove('fx-strike-hand'), 400);
    }
  }
  function finishEntrance() {
    // headings.js condenses the letters in (500 ms); the heading is hidden now, so land it at once
    for (const el of heading.querySelectorAll('.h-ch')) {
      if (!el.getAnimations) continue;
      for (const a of el.getAnimations()) { try { a.finish(); } catch (e) { /* infinite or idle */ } }
    }
  }

  /* ------------------------------------------------------------ state machine */
  let lastStrike = -Infinity;
  let key = '', prevKey = '';
  let fwd = false; // the current Hisaab to Receipts transition was entered from Hisaab, without a jump
  let dens = 0, parkT = 0, lastT = -1, crossed = false;
  let rainTime = 0;
  let dirty = false;
  let fresh = true;

  const keyOf = (st) => (!st ? '' : st.kind === 'hold' ? `h:${st.sec.id}` : `t:${st.from.id}>${st.to.id}`);
  const K_TR = 't:hisaab>receipts';
  const gatesOK = () => S.loaded && !S.overlay && html.classList.contains('grains-on');

  let drewStrike = false, guardT = 0;
  function fire(now) {
    hide();
    finishEntrance();
    readRects();
    if (!buildStrike()) { show(false); return; }
    K.on = true; K.t0 = now; K.shocked = false; K.handed = false;
    // a slow device that hasn't drawn the burn 300 ms after the heading went: give the heading back
    drewStrike = false;
    clearTimeout(guardT);
    guardT = setTimeout(() => { if (!drewStrike) show(true); }, 300);
    lastStrike = now;
    dbg.strikes++;
  }
  function endStrike(restore) {
    K.on = false;
    if (restore) show(true);
  }

  function step(now, dt) {
    const st = S.st;
    const k = keyOf(st);
    const ok = gatesOK();
    if (fresh) { fresh = false; key = k; prevKey = k; }
    if (k !== key) {
      prevKey = key; key = k;
      if (k === K_TR) {
        fwd = prevKey === 'h:hisaab' && !S.jump;
        readRects();
        lastT = st.t; parkT = now; crossed = st.t >= 0.6;
      }
      if (k === 'h:hisaab' && hidden && !K.on) show(false);
      if (k === 'h:receipts') {
        const u = st.u;
        const forward = (prevKey === K_TR && fwd) || prevKey === 'h:hisaab';
        const can = FREEZE == null && forward && !S.jump && now - lastStrike > COOLDOWN && u < (prevKey === K_TR ? 0.15 : 0.08);
        if (ok && can && !K.on) fire(now);
        else if (hidden && !K.on) show(true);
      }
    }
    if (S.jump) fwd = false;
    // dev freeze: replay whenever the scroll sits at Receipts u 0 to 0.08
    if (FREEZE != null && !K.on && ok && k === 'h:receipts' && st.u <= 0.08) fire(now);

    // during the forward transition, keep the heading for the burn (it would otherwise appear at t 0.6)
    if (k === K_TR && !K.on) {
      const eligible = ok && fwd && (FREEZE != null || now - lastStrike > COOLDOWN);
      if (st.t !== lastT) { lastT = st.t; parkT = now; }
      // the Receipts text shows from t 0.6: dim the rain under it from then
      if ((st.t >= 0.62) !== crossed) { crossed = st.t >= 0.62; readRects(); }
      if (eligible && st.t >= 0.35 && now - parkT < 2500) hide();
      else if (hidden && (!eligible || now - parkT >= 2500)) show(true);
    }

    // strike timeline
    let tau = -1;
    if (K.on) {
      tau = FREEZE != null ? FREEZE : now - K.t0;
      const inPlace = st && st.kind === 'hold' && st.sec === REC && (FREEZE == null || st.u <= 0.08);
      if (!ok || !inPlace) { endStrike(true); tau = -1; }
      else {
        if (tau >= T_HIT && !K.shocked) {
          K.shocked = true;
          if (site.engine && site.engine.shock) { site.engine.shock(K.ix, K.iy); dbg.shocks++; }
        }
        if (tau >= T_HAND && !K.handed) { K.handed = true; show(true); }
        if (FREEZE == null && tau >= T_END) { endStrike(false); tau = -1; }
      }
    }

    // rain density
    let target = 0, landed = false;
    if (ok && st && k === K_TR) {
      target = smooth(remap(st.t, 0.1, 0.55));
      if (now - parkT > 4000) target *= 0.3;
      // resting on the seam with Receipts already up (the AIR 4 card shows from t 0.6): clear the rain
      if (S.parked && st.t > 0.95) { target = 0; landed = true; }
    }
    if (RAINT != null) dens = RAINT;
    else if (tau >= 0) {
      const m = tau < T_HIT ? 1 - 0.6 * (tau / T_HIT) : tau < 400 ? 0.4 : 0.4 * (1 - remap(tau, 400, 1600));
      dens = m;
    } else {
      // thins out slower than it gathers; once Receipts has arrived it clears fast, off the AIR 4 card
      const tc = target > dens ? 0.12 : k === 'h:receipts' || landed ? 0.18 : 0.5;
      dens += (target - dens) * (1 - Math.exp(-dt / tc));
      if (dens < 0.003 && target === 0) dens = 0;
    }

    const visible = dens > 0 || tau >= 0;
    if (visible) draw(now, dt, tau);
    else if (dirty) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); dirty = false; cv.classList.remove('is-on'); }

    // keep running while near the seam and moving, or while anything of ours is on screen
    const inWindow = st && ((k === 'h:hisaab' && st.u > 0.8) || k === K_TR || (k === 'h:receipts' && st.u < 0.15));
    return visible || RAINT != null || (inWindow && !S.parked);
  }

  /* ------------------------------------------------------------ draw */
  function sizeCanvas() {
    const nbp = S.bp || 'd';
    const ncw = nbp === 'm' ? 5 : 6, nch = nbp === 'm' ? 8 : 10;
    const ndpr = dprFor();
    if (!needSize && nbp === bp && ndpr === dpr) return;
    needSize = false; bp = nbp; cw = ncw; chh = nch; dpr = ndpr;
    cv.width = Math.round(vw * dpr);
    cv.height = Math.round(vh * dpr);
    cv.style.width = `${vw}px`;
    cv.style.height = `${vh}px`;
    buildAtlases();
    setupRain();
  }

  function drawCell(idx, g, c, alpha) {
    const x = (idx % K.cols) * cw, y = ((idx / K.cols) | 0) * chh;
    if (alpha !== 1) ctx.globalAlpha = alpha;
    ctx.drawImage(cellAtlas, g * cellW, c * cellH, cellW, cellH, x, y, cw, chh);
    if (alpha !== 1) ctx.globalAlpha = 1;
  }

  let ema = 0, overN = 0;
  function draw(now, dt, tau) {
    if (tau > 0) drewStrike = true; // a frame after the one that fired
    const t0 = performance.now();
    sizeCanvas();
    cv.classList.add('is-on');
    dirty = true;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // veil: darker, never lighter
    if (tau >= 0) {
      const va = tau < 120 ? 0.12 * (tau / 120) : tau < T_DARK ? 0.12 : tau < T_RE ? 0.18 : tau < 700 ? 0.12 : 0.12 * (1 - remap(tau, 700, 1300));
      if (va > 0.002) { ctx.fillStyle = `rgba(${NIGHT_RGB},${va.toFixed(3)})`; ctx.fillRect(0, 0, vw, vh); }
    }

    // rain
    if (dens > 0.001) {
      const frozen = RAINT != null;
      if (!frozen) rainTime += dt;
      const time = frozen ? 3.7 : rainTime;
      const leanDeg = 8 + 2 * noise1(time * 0.35);
      const tl = Math.tan((leanDeg * Math.PI) / 180);
      const b = Math.max(0, Math.min(LEANS.length - 1, Math.round(leanDeg - 6)));
      let lastA = -1;
      for (let i = 0; i < rN; i++) {
        const L = rl[i];
        if (!frozen) {
          const v = R_SPEED[L] * dt;
          ry[i] += v; rx[i] += v * tl;
          if (ry[i] > vh + 10) {
            ry[i] = -80 - rnd() * 120;
            rx[i] = rnd() * (vw + vh * 0.18) - vh * 0.18;
            rr[i] = rnd();
          }
        }
        const x = rx[i], y = ry[i];
        // sheets: a moving noise band modulates how many streaks are drawn
        const sheet = clamp(0.72 + 0.55 * noise1(x * 0.0032 - y * 0.0011 - time * 0.55));
        if (rr[i] > dens * sheet) continue;
        const o = ((L * LEANS.length + b) * 4 + rv[i]) * 4;
        const sw = rainRect[o + 2], sh = rainRect[o + 3];
        const w = sw / dpr, h = sh / dpr;
        const a = R_ALPHA[L] * (inText(x + w * 0.5, y + h * 0.5) ? 0.3 : 1);
        if (a !== lastA) { ctx.globalAlpha = a; lastA = a; }
        ctx.drawImage(rainAtlas, rainRect[o], rainRect[o + 1], sw, sh, x, y, w, h);
      }
      ctx.globalAlpha = 1;
    }

    if (tau >= T_HIT) {
      const boltOn = (tau >= T_HIT && tau < T_DARK) || (tau >= T_RE && tau < T_RE_END);
      // bolt
      if (boltOn || (tau >= T_RE_END && tau < T_COOL_END)) {
        const cool = boltOn ? 0 : tau < 520 ? 1 : tau < 680 ? 2 : 3;
        for (let i = 0; i < K.bN; i++) {
          const kd = K.bKind[i], f = K.bFade[i];
          let g = K.bGl[i], c;
          if (cool === 0) {
            if (kd === 4) c = C_HEAD;
            else if (kd === 3) c = f === 0 ? C_HEAD : f === 1 ? C_INK2 : C_INK3;
            else c = kd === 2 ? C_INK2 : C_INK3;
          } else {
            if (kd <= 2) continue; // the halo goes with the light
            if (kd === 3 && f > 0) continue;
            if (cool === 1) { c = kd === 4 ? C_HEAD : C_SOD; if (kd === 4) g = G_DARK; }
            else if (cool === 2) { c = C_SOD; if (kd === 4) g = G_MED; }
            else { c = C_INK3; if (kd === 4) g = G_LIGHT; else if (kd === 3) continue; }
          }
          drawCell(K.bIdx[i], g, c, 1);
        }
      }

      // burn: white-hot blocks, cooling through the shades to solid ink
      const la = tau < T_HAND ? 1 : 1 - remap(tau, T_HAND, T_HAND_END);
      if (la > 0) {
        const age0 = tau - T_HIT;
        for (let i = 0; i < K.uN; i++) {
          const a = age0 - K.uIgn[i];
          if (a < 0) continue;
          let g, c;
          if (a < 90) { g = G_FULL; c = C_HEAD; }
          else if (a < 210) { g = G_DARK; c = C_HEAD; }
          else if (a < 340) { g = G_MED; c = C_SOD; }
          else if (a < BURN_COOL) { g = G_DARK; c = C_INK; }
          else { g = G_FULL; c = C_INK; }
          if (la !== 1) ctx.globalAlpha = la;
          ctx.drawImage(burnAtlas, g * burnW, c * burnH, burnW, burnH, K.uX[i], K.uY[i], bw, bh);
        }
      }

      // edge flash on the sides facing the bolt
      const ea = boltOn ? 1 : tau >= T_RE_END ? Math.round((1 - remap(tau, T_RE_END, T_RE_END + 300)) * 4) / 4 : 0;
      ctx.globalAlpha = 1;
      if (ea > 0) {
        ctx.globalAlpha = ea;
        for (let i = 0; i < K.eN; i++) {
          if (K.eS[i]) ctx.drawImage(burnAtlas, K.eGl[i] * burnW, C_INK * burnH, burnW, burnH, K.eX[i], K.eY[i], bw, bh);
          else ctx.drawImage(cellAtlas, K.eGl[i] * cellW, C_INK * cellH, cellW, cellH, K.eX[i], K.eY[i], cw, chh);
        }
        ctx.globalAlpha = 1;
      }

      // sparks: ballistic glyphs, headlight cooling to sodium, then gone
      const sa = tau - T_HIT;
      if (sa < 1000) {
        const s = sa / 1000;
        const hw = spW / dpr / 2, hh = spH / dpr / 2;
        for (let i = 0; i < K.sN; i++) {
          const life = K.sLife[i];
          if (sa > life || life === 0) continue;
          const fr = sa / life;
          if (fr > 0.78) continue;
          const g = K.sOrg[i] === 1;
          const x = (g ? K.gx : K.ix) + K.sVx[i] * s;
          const y = (g ? K.gy : K.iy) + K.sVy[i] * s + 0.5 * 1500 * s * s;
          const c = fr < 0.32 ? 0 : 1;
          ctx.drawImage(sparkAtlas, K.sGl[i] * spW, c * spH, spW, spH, x - hw, y - hh, hw * 2, hh * 2);
        }
      }
    }

    // self-timing: EMA over ~30 frames, step down the ladder if over budget (never to nothing)
    const ms = performance.now() - t0;
    ema += (ms - ema) / 30;
    dbg.ema = ema; dbg.level = level;
    const budget = tau >= 0 ? 3 : 2.5;
    if (ema > budget * 1.3) overN++; else overN = 0;
    if (overN > 45 && level < 3 && FREEZE == null && RAINT == null) {
      level++; overN = 0; ema = budget; needSize = true; rCountKey = '';
    }
  }

  /* ------------------------------------------------------------ loop */
  let raf = 0, last = 0;
  function loop(now) {
    raf = 0;
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    let keep = false;
    try { keep = step(now, dt); } catch (e) {
      console.warn('strike:', e);
      K.on = false; show(false);
      keep = false;
    }
    if (keep) raf = requestAnimationFrame(loop);
    else {
      // asleep near the seam: keep the last key, so the next wake still sees Hisaab to Receipts
      const st = S.st;
      fresh = !(st && st.i >= HIS.i - 1 && st.i <= REC.i + 1);
    }
  }
  function wake() {
    if (raf) return;
    const st = S.st;
    if (RAINT == null && !(st && st.i >= HIS.i - 1 && st.i <= REC.i + 1)) return;
    last = performance.now();
    raf = requestAnimationFrame(loop);
  }

  let endT = 0;
  addEventListener('scroll', () => {
    wake();
    clearTimeout(endT);
    endT = setTimeout(() => { if (key === K_TR || key === 'h:receipts') readRects(); wake(); }, 160);
  }, { passive: true });
  addEventListener('resize', () => {
    vw = innerWidth; vh = innerHeight; needSize = true; rCountKey = '';
    readNav();
    if (K.on) endStrike(true);
    wake();
  }, { passive: true });
  // main.js eases the scroll (about 0.3 s), so S.st keeps moving after the last scroll event: a cheap
  // poll (no layout, no drawing) wakes the loop when the eased state comes within one chapter of the seam
  setInterval(() => { if (!document.hidden) wake(); }, 250);
  wake();
}
