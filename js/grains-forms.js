// grains-forms.js : form generators and the FORMS config for grains.js (DESIGN.md Appendix A).
// Every generator returns a PB of exactly n points: xyz in local units + w = tint + brightness * 0.999.
// tint: 0 rest mix, 1 taillight, 2 sodium/ember, 3 image colour (aux rgb, aux a = region),
//       4..6 progressive versions of 0..2 (aux xyz = unfilled position, aux w = fill order 0..1).
// Local units are "design px" (px at a 1440 x 900 viewport) unless noted, so depths and sizes read like DESIGN.md.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hashU(i) {
  let x = (i | 0) + 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}
export function gauss(R) {
  let u = 0;
  while (u === 0) u = R();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.283185307 * R());
}
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// cooperative time slicing: long loops check SL.over() every few thousand iterations and await SL.yield(),
// so no task runs longer than about 5 ms and no frame carries more than about 8 ms of baking
const yieldTask = () => new Promise((r) => { const ch = new MessageChannel(); ch.port1.onmessage = () => { ch.port1.close(); r(); }; ch.port2.postMessage(0); });
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
export const SL = {
  budget: 5, frameBudget: 8, t0: performance.now(), frameWork: 0, frameId: 0,
  newFrame() { this.frameWork = 0; this.frameId++; },
  begin() { this.t0 = performance.now(); },
  over() { return performance.now() - this.t0 > this.budget; },
  maxSlice: 0,
  async yield() {
    const d = performance.now() - this.t0;
    if (d > this.maxSlice) this.maxSlice = d;
    this.frameWork += d;
    if (this.frameWork > this.frameBudget || document.hidden) { await (document.hidden ? yieldTask() : nextFrame()); this.frameWork = 0; }
    else await yieldTask();
    this.t0 = performance.now();
  },
};
const smooth = (t) => t * t * (3 - 2 * t);

export class PB {
  constructor(n, withAux) {
    this.n = n; this.i = 0;
    this.pos = new Float32Array(n * 4);
    this.aux = withAux ? new Float32Array(n * 4) : null;
  }
  push(x, y, z, tint, b) {
    if (this.i >= this.n) return -1;
    const k = this.i * 4;
    this.pos[k] = x; this.pos[k + 1] = y; this.pos[k + 2] = z;
    this.pos[k + 3] = tint + clamp(b, 0, 0.995);
    return this.i++;
  }
  setAux(idx, x, y, z, w) {
    if (idx < 0 || !this.aux) return;
    const k = idx * 4;
    this.aux[k] = x; this.aux[k + 1] = y; this.aux[k + 2] = z; this.aux[k + 3] = w;
  }
  fill(R) {
    const filled = this.i;
    while (this.i < this.n && filled > 0) {
      const s = Math.floor(R() * filled) * 4, k = this.i * 4;
      for (let j = 0; j < 4; j++) this.pos[k + j] = this.pos[s + j];
      this.pos[k] += (R() - 0.5) * 1.5; this.pos[k + 1] += (R() - 0.5) * 1.5;
      if (this.aux) for (let j = 0; j < 4; j++) this.aux[k + j] = this.aux[s + j];
      this.i++;
    }
    return this;
  }
}
export function split(n, shares) {
  const tot = shares.reduce((a, b) => a + b, 0);
  const out = shares.map((s) => Math.floor((n * s) / tot));
  out[out.length - 1] += n - out.reduce((a, b) => a + b, 0);
  return out;
}

// ------------------------------------------------------------------------------------
// fonts and rasters
// ------------------------------------------------------------------------------------
let fontReady = null;
export const GRAIN_FONT = '"Mona Grain Static", "Mona Grain", "Mona Sans", "Arial Narrow", Arial, sans-serif';
export function loadGrainFont(url = './fonts/mona-grain.woff2') {
  if (fontReady) return fontReady;
  fontReady = (async () => {
    try {
      if (typeof FontFace !== 'undefined' && document.fonts) {
        const ff = new FontFace('Mona Grain Static', `url(${url})`, { weight: '800', style: 'normal' });
        await ff.load();
        document.fonts.add(ff);
      }
    } catch (e) { /* fall back to the CSS "Mona Grain" face or the stack */ }
    try { await document.fonts.load(`800 200px ${GRAIN_FONT}`, 'Laksh Bhutani, out. 461'); } catch (e) { /* ignore */ }
  })();
  return fontReady;
}

export async function boxBlur(src, W, H, r) {
  if (r < 1) return src.slice();
  const tmp = new Float32Array(W * H), out = new Float32Array(W * H);
  const inv = 1 / (2 * r + 1);
  for (let y = 0; y < H; y++) {
    if ((y & 15) === 0 && SL.over()) await SL.yield();
    let acc = 0; const row = y * W;
    for (let x = -r; x <= r; x++) acc += src[row + clamp(x, 0, W - 1)];
    for (let x = 0; x < W; x++) {
      tmp[row + x] = acc * inv;
      acc += src[row + Math.min(W - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < W; x++) {
    if ((x & 15) === 0 && SL.over()) await SL.yield();
    let acc = 0;
    for (let y = -r; y <= r; y++) acc += tmp[clamp(y, 0, H - 1) * W + x];
    for (let y = 0; y < H; y++) {
      out[y * W + x] = acc * inv;
      acc += tmp[Math.min(H - 1, y + r + 1) * W + x] - tmp[Math.max(0, y - r) * W + x];
    }
  }
  return out;
}

export async function rasterText(lines, o = {}) {
  const size = o.size || 220;
  const family = o.font || GRAIN_FONT;
  const font = `${o.style || 'normal'} ${o.weight || 800} ${size}px ${family}`;
  if (!o.font) await loadGrainFont();
  try { await document.fonts.load(font, lines.join('')); } catch (e) { /* ignore */ }
  SL.begin();
  const c = document.createElement('canvas');
  let ctx = c.getContext('2d', { willReadFrequently: true });
  const setup = () => {
    ctx.font = font;
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${(o.letterSpacing != null ? o.letterSpacing : -0.01) * size}px`;
    if ('fontStretch' in ctx && o.stretch) ctx.fontStretch = o.stretch;
    ctx.textBaseline = 'alphabetic';
  };
  setup();
  const widths = lines.map((l) => ctx.measureText(l).width);
  const m = ctx.measureText('Hg');
  const asc = m.actualBoundingBoxAscent || size * 0.75, desc = m.actualBoundingBoxDescent || size * 0.2;
  const lh = size * (o.lineHeight || 0.82);
  const pad = Math.ceil(size * 0.15);
  const W = Math.ceil(Math.max(...widths) + pad * 2);
  const H = Math.ceil(lh * (lines.length - 1) + asc + desc + pad * 2);
  c.width = W; c.height = H;
  ctx = c.getContext('2d', { willReadFrequently: true });
  setup();
  ctx.fillStyle = '#ff0000';
  const align = o.align || 'center';
  lines.forEach((l, i) => {
    const x = align === 'left' ? pad : align === 'right' ? W - pad - widths[i] : (W - widths[i]) / 2;
    ctx.fillText(l, x, pad + asc + i * lh);
  });
  return { img: ctx.getImageData(0, 0, W, H).data, W, H, size };
}

async function maskList(img, W, H, threshold = 12) {
  const idx = [];
  for (let i = 0, n = W * H; i < n; i++) {
    if ((i & 2047) === 0 && SL.over()) await SL.yield();
    if ((i & 8191) === 0 && SL.over()) await SL.yield();
    if (img[i * 4] > threshold) idx.push(i);
  }
  return Uint32Array.from(idx);
}
function sampleMask(list, img, R) {
  for (let t = 0; t < 8; t++) {
    const p = list[Math.floor(R() * list.length)];
    if (R() * 255 <= img[p * 4]) return p;
  }
  return list[Math.floor(R() * list.length)];
}

// text grains, local units = raster px (y up), centred
export async function textPoints(pb, count, lines, o, R, xform) {
  const { img, W, H, size } = await rasterText(lines, o);
  const red = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) { if ((i & 16383) === 0 && SL.over()) await SL.yield(); red[i] = img[i * 4] / 255; }
  const blur = await boxBlur(red, W, H, Math.max(1, Math.round(size * 0.03)));
  const list = await maskList(img, W, H);
  if (!list.length) return;
  const k = o.scale || 1;
  for (let i = 0; i < count; i++) {
    if ((i & 2047) === 0 && SL.over()) await SL.yield();
    const p = sampleMask(list, img, R);
    const px = p % W, py = (p / W) | 0;
    const edge = clamp((1 - blur[p]) * 2.4, 0, 1);
    let x = (px + R() - W / 2) * k, y = -(py + R() - H / 2) * k, z = 0;
    if (xform) [x, y, z] = xform(x, y, z);
    pb.push(x, y, z, o.tint || 0, 0.84 + 0.15 * edge * (0.7 + 0.3 * R()));
  }
}

export function fromText(str, o = {}) {
  return {
    share: 0.6, order: 'coherent', axis: [1, 0, 0], vol: 40, effect: 7, ...o,
    gen: async (n, R, ctx) => {
      const lines = (ctx && ctx.narrow && o.narrowLines) ? o.narrowLines : (o.lines || String(str).split('\n'));
      const pb = new PB(n);
      await textPoints(pb, n, lines, o, R);
      return pb.fill(R);
    },
  };
}

// ------------------------------------------------------------------------------------
// images
// ------------------------------------------------------------------------------------
const imageCache = new Map();
export function loadImage(src) {
  if (typeof src !== 'string') return Promise.resolve(src);
  if (imageCache.has(src)) return imageCache.get(src);
  const p = new Promise((res, rej) => {
    const im = new Image();
    im.decoding = 'async';
    // QA: decode off the main thread before drawImage, which otherwise decodes synchronously
    // inside this load handler (35-45 ms per photo on a fast CPU, a long frame on an iGPU laptop)
    im.onload = () => { if (im.decode) im.decode().then(() => res(im), () => res(im)); else res(im); };
    im.onerror = () => rej(new Error('grains: image failed ' + src));
    im.src = src;
  });
  imageCache.set(src, p);
  return p;
}

// sample an image into pb. local units: image height = o.height (default 800), centred at o.at
export async function imagePoints(pb, count, src, o, R) {
  const im = await loadImage(src);
  SL.begin();
  const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height;
  const cr = o.crop || [0, 0, 1, 1];
  const sx = cr[0] * iw, sy = cr[1] * ih, sw = (cr[2] - cr[0]) * iw, sh = (cr[3] - cr[1]) * ih;
  const maxDim = o.maxDim || 360;
  const s = Math.min(1, maxDim / Math.max(sw, sh));
  const W = Math.max(2, Math.round(sw * s)), H = Math.max(2, Math.round(sh * s));
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  // decode and resample off the main thread where createImageBitmap supports resizing
  let bmp = null;
  try { if (typeof createImageBitmap === 'function') bmp = await createImageBitmap(im, sx, sy, sw, sh, { resizeWidth: W, resizeHeight: H, resizeQuality: 'medium' }); } catch (e) { bmp = null; }
  SL.begin();
  if (bmp && bmp.width === W && bmp.height === H) { ctx.drawImage(bmp, 0, 0); bmp.close && bmp.close(); }
  else ctx.drawImage(im, sx, sy, sw, sh, 0, 0, W, H);
  const d = ctx.getImageData(0, 0, W, H).data;
  const N = W * H;
  const L = new Float32Array(N), A = new Float32Array(N);
  let transparent = 0;
  for (let i = 0; i < N; i++) {
    if ((i & 2047) === 0 && SL.over()) await SL.yield();
    L[i] = (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) / 255;
    A[i] = d[i * 4 + 3] / 255;
    if (A[i] < 0.5) transparent++;
  }
  const cutout = transparent > N * 0.03;
  const dome = cutout ? await boxBlur(await boxBlur(A, W, H, Math.round(Math.max(W, H) * 0.05)), W, H, Math.round(Math.max(W, H) * 0.04)) : null;
  const rimB = cutout ? await boxBlur(A, W, H, Math.max(1, Math.round(Math.max(W, H) * 0.008))) : null;
  const wts = new Float64Array(N);
  let tot = 0;
  const floor = o.floor != null ? o.floor : 0.08;
  for (let i = 0; i < N; i++) {
    if ((i & 2047) === 0 && SL.over()) await SL.yield();
    tot += A[i] * (floor + (1 - floor) * Math.pow(L[i], o.gamma || 1.2));
    wts[i] = tot;
  }
  const height = o.height || 800;
  const unit = height / H;
  const at = o.at || [0, 0, 0];
  const depthPx = o.depth != null ? o.depth : 40;
  const domePx = o.dome != null ? o.dome : depthPx * 0.9;
  for (let i = 0; i < count; i++) {
    if ((i & 2047) === 0 && SL.over()) await SL.yield();
    const r = R() * tot;
    let lo = 0, hi = N - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (wts[mid] < r) lo = mid + 1; else hi = mid; }
    const p = lo;
    const px = p % W, py = (p / W) | 0;
    const x = (px + R() - W / 2) * unit + at[0];
    const y = -(py + R() - H / 2) * unit + at[1];
    let z = (L[p] - 0.5) * depthPx + at[2];
    if (cutout) z += Math.sqrt(clamp(dome[p], 0, 1)) * domePx;
    const rim = cutout ? clamp((1 - rimB[p]) * 2.5, 0, 1) * A[p] : 0;
    const k = p * 4;
    const u = (px + 0.5) / W, v = (py + 0.5) / H;
    const region = o.region ? o.region(u, v, d[k] / 255, d[k + 1] / 255, d[k + 2] / 255, L[p]) : 0;
    const idx = pb.push(x, y, z, 3, clamp(0.05 + 0.95 * Math.pow(L[p], o.contrast || 1.35) + rim * 0.35, 0, 0.99));
    pb.setAux(idx, d[k] / 255, d[k + 1] / 255, d[k + 2] / 255, region);
  }
  return { W, H, unit, aspect: sw / sh };
}

export function fromImage(src, o = {}) {
  return {
    share: 0.6, order: 'coherent', radial: 1, vol: 0, aux: true, effect: 1, ...o,
    gen: async (n, R) => {
      const pb = new PB(n, true);
      await imagePoints(pb, n, src, o, R);
      return pb.fill(R);
    },
  };
}

export function fromPoints(arr, o = {}) {
  return {
    share: 0.5, order: 'coherent', axis: [1, 0, 0], ...o,
    gen: async (n, R) => {
      const stride = o.stride || 3, m = Math.floor(arr.length / stride);
      const pb = new PB(n);
      for (let i = 0; i < n && m; i++) {
        const j = n <= m ? Math.floor((i / n) * m) : Math.floor(R() * m);
        const k = j * stride;
        pb.push(arr[k] + (n > m ? (R() - 0.5) * 2 : 0), arr[k + 1] + (n > m ? (R() - 0.5) * 2 : 0), arr[k + 2], o.tint || 0, stride > 3 ? arr[k + 3] : 0.85);
      }
      return pb.fill(R);
    },
  };
}

function inPoly(u, v, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > v) !== (yj > v) && u < ((xj - xi) * (v - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// ------------------------------------------------------------------------------------
// procedural forms
// ------------------------------------------------------------------------------------
function mockDash(o = {}) {
  return {
    share: 0.55, order: 'coherent', axis: [1, 0, 0], ...o,
    gen: async (n) => {
      const R = mulberry32(31);
      const pb = new PB(n);
      const [nLine, nArea, nAxis, nCells, nBars, nTracks] = split(n, [0.12, 0.15, 0.04, 0.43, 0.2, 0.06]);
      const X0 = -500, X1 = 170, Yb = 50, Yt = 300;
      const pts = [];
      let s = 0.28;
      for (let i = 0; i <= 40; i++) { s += (R() - 0.32) * 0.07; s = clamp(s, 0.15, 0.95); pts.push(s); }
      for (let i = 0; i <= 40; i++) pts[i] = clamp(pts[i] * 0.6 + (0.22 + 0.62 * smooth(i / 40)) * 0.4 + (i === 0 ? 0 : 0), 0.1, 0.96);
      const score = (u) => { const f = u * 40, i = Math.min(39, Math.floor(f)), t = f - i; return pts[i] + (pts[i + 1] - pts[i]) * t; };
      for (let i = 0; i < nLine; i++) {
        if ((i & 2047) === 0 && SL.over()) await SL.yield();
        const u = R();
        pb.push(X0 + u * (X1 - X0), Yb + score(u) * (Yt - Yb) + gauss(R) * 1.4, 0, 0, 0.95);
      }
      for (let i = 0; i < nArea; i++) {
        if ((i & 2047) === 0 && SL.over()) await SL.yield();
        const u = R();
        const top = Yb + score(u) * (Yt - Yb);
        const y = Yb + Math.pow(R(), 0.8) * (top - Yb);
        pb.push(X0 + u * (X1 - X0), y, 0, 0, 0.12 + 0.12 * ((y - Yb) / (top - Yb + 1)));
      }
      for (let i = 0; i < nAxis; i++) {
        if ((i & 2047) === 0 && SL.over()) await SL.yield();
        if (R() < 0.45) pb.push(X0 + R() * (X1 - X0), Yb, 0, 0, 0.35);
        else { const lv = 1 + Math.floor(R() * 3); const dot = Math.floor(R() * 90); pb.push(X0 + (dot + 0.5) * ((X1 - X0) / 90), Yb + lv * (Yt - Yb) / 3.4, 0, 0, 0.16); }
      }
      // 9 x 8 syllabus tracker
      const cw = (X1 - X0) / 9, chh = 300 / 8;
      const mast = []; for (let i = 0; i < 72; i++) mast.push(0.12 + 0.85 * Math.pow(R(), 0.8));
      for (let i = 0; i < nCells; i++) {
        if ((i & 2047) === 0 && SL.over()) await SL.yield();
        const cell = Math.floor(R() * 72), cx = cell % 9, cy = Math.floor(cell / 9);
        const x = X0 + cx * cw + 4 + R() * (cw - 8), y = -10 - cy * chh - 4 - R() * (chh - 8);
        pb.push(x, y, 0, 0, mast[cell]);
      }
      // 12 metric bars
      const lens = []; for (let i = 0; i < 12; i++) lens.push(70 + R() * 200);
      const BX = 230;
      for (let i = 0; i < nBars; i++) {
        if ((i & 2047) === 0 && SL.over()) await SL.yield();
        const b = Math.floor(R() * 12);
        pb.push(BX + R() * lens[b], 280 - b * 48 - R() * 14, 0, 0, 0.8);
      }
      for (let i = 0; i < nTracks; i++) {
        if ((i & 2047) === 0 && SL.over()) await SL.yield();
        const b = Math.floor(R() * 12);
        pb.push(BX + R() * 280, 280 - b * 48 - 7 + gauss(R) * 0.8, 0, 0, 0.14);
      }
      return pb;
    },
  };
}

function mockUsers(o = {}) {
  return {
    share: 0.35, order: 'given', radial: 1, aux: true, effect: 2, phases: [1, 0, 0, 0], ...o,
    gen: async (n) => {
      const R = mulberry32(700);
      const K = 700, RAD = 1500;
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
      // nearest-neighbour graph, BFS from the hub = word-of-mouth order
      const nb = cl.map(() => []);
      for (let i = 0; i < K; i++) {
        if (SL.over()) await SL.yield();
        const ds = [];
        for (let j = 0; j < K; j++) if (j !== i) { const dx = cl[j][0] - cl[i][0], dy = cl[j][1] - cl[i][1]; ds.push([dx * dx + dy * dy, j]); }
        ds.sort((a, b) => a[0] - b[0]);
        const m = 2 + Math.floor(R() * 2);
        for (let k = 0; k < m; k++) { nb[i].push(ds[k][1]); nb[ds[k][1]].push(i); }
      }
      const ord = new Float32Array(K).fill(-1);
      const q = [0]; ord[0] = 0; let cnt = 0;
      const seen = new Uint8Array(K); seen[0] = 1;
      const edges = [];
      while (q.length) {
        const i = q.shift(); ord[i] = cnt++ / (K - 1);
        for (const j of nb[i]) if (!seen[j]) { seen[j] = 1; q.push(j); edges.push([i, j]); }
      }
      for (let i = 0; i < K; i++) if (ord[i] < 0) ord[i] = 1;
      const pb = new PB(n, true);
      const [nHub, nCl, nTh] = split(n, [0.06, 0.74, 0.2]);
      for (let i = 0; i < nHub; i++) {
        if ((i & 2047) === 0 && SL.over()) await SL.yield();
        const r = Math.abs(gauss(R)) * 22;
        const a = R() * 6.283, b = Math.acos(2 * R() - 1);
        const idx = pb.push(Math.sin(b) * Math.cos(a) * r, Math.cos(b) * r, Math.sin(b) * Math.sin(a) * r, 0, 0.95);
        pb.setAux(idx, 0.84, 0, 0, 0);
      }
      const order = Array.from({ length: K - 1 }, (_, i) => i + 1).sort((a, b) => ord[a] - ord[b]);
      for (let i = 0; i < nCl; i++) {
        if ((i & 2047) === 0 && SL.over()) await SL.yield();
        const j = order[Math.floor((i / nCl) * (K - 1))];
        const c = cl[j], r = 7 + 6 * hashU(j);
        const idx = pb.push(c[0] + gauss(R) * r, c[1] + gauss(R) * r, c[2] + gauss(R) * r, 0, 0.7 + 0.3 * hashU(j + 7));
        pb.setAux(idx, 0, 0, 0, ord[j]);
      }
      for (let i = 0; i < nTh; i++) {
        if ((i & 2047) === 0 && SL.over()) await SL.yield();
        const e = edges[Math.floor(R() * edges.length)];
        const a = cl[e[0]], b = cl[e[1]], t = R();
        const idx = pb.push(a[0] + (b[0] - a[0]) * t + gauss(R) * 1.2, a[1] + (b[1] - a[1]) * t + gauss(R) * 1.2, a[2] + (b[2] - a[2]) * t, 0, 0.22);
        pb.setAux(idx, 0, 0, 0, Math.max(ord[e[0]], ord[e[1]]) * (0.7 + 0.3 * t));
      }
      return pb;
    },
  };
}

// spreadsheet lattice on the ground plane (xz), seen from above. pillar = same grains, column G stood up.
function latticeGen(pillar) {
  return async (n, Rx, ctx) => {
    const R = mulberry32(77);
    const narrow = ctx && ctx.vw < 600;
    const COLS = narrow ? 8 : 12, ROWS = 30, G = 6;
    const cw = narrow ? 150 : 110, ch = 34;
    const W = COLS * cw, H = (ROWS + 1) * ch;
    const x0 = -W / 2, z0 = -H / 2;
    const pb = new PB(n, true);
    const [nEdge, nLet, nVal, nGlow] = split(n, [0.34, 0.08, 0.38, 0.2]);
    const gx0 = x0 + G * cw, gx1 = gx0 + cw;
    // pillar geometry
    const PW = 150, PH = 720, prow = 21;
    const pcx = (gx0 + gx1) / 2, pcz = z0 + (prow + 0.5) * ch;
    const pillarPoint = (kind) => {
      const u = R();
      if (kind === 0 || u < 0.3) { // vertical edges
        const e = Math.floor(R() * 4);
        return [[pcx + (e & 1 ? 1 : -1) * PW / 2, R() * PH, pcz + (e & 2 ? 1 : -1) * PW / 2], 0.95];
      }
      if (u < 0.62) { // stacked cell rings every ch
        const lv = Math.floor(R() * (PH / ch)) * ch;
        const t = R() * 4, s = (t % 1) * PW - PW / 2, side = Math.floor(t);
        const p = side === 0 ? [s, PW / 2] : side === 1 ? [PW / 2, -s] : side === 2 ? [-s, -PW / 2] : [-PW / 2, s];
        return [[pcx + p[0], lv, pcz + p[1]], 0.7];
      }
      const face = Math.floor(R() * 4), s = (R() - 0.5) * PW, y = Math.pow(R(), 0.9) * PH;
      const p = face === 0 ? [s, PW / 2] : face === 1 ? [PW / 2, s] : face === 2 ? [s, -PW / 2] : [-PW / 2, s];
      return [[pcx + p[0], y, pcz + p[1]], 0.3];
    };
    const pushG = (x, y, z, b, kind) => {
      if (!pillar) return pb.push(x, y, z, 1, b);
      if (kind <= 1) return pb.push(x, y, z, 1, b * 0.45);
      const [p, pb2] = pillarPoint(kind);
      const top = R() < 0.12;
      const idx = pb.push(p[0], top ? PH + R() * 30 : p[1], p[2], 1, top ? 0.6 : pb2);
      if (top) pb.setAux(idx, 140 + R() * 120, 0, 0, 1);
      return idx;
    };
    const vlen = H, hlen = W, totLen = (COLS + 1) * vlen + (ROWS + 2) * hlen;
    for (let i = 0; i < nEdge; i++) {
      if ((i & 2047) === 0 && SL.over()) await SL.yield();
      const u = R() * totLen;
      if (u < (COLS + 1) * vlen) {
        const k = Math.floor(u / vlen), z = z0 + R() * H, x = x0 + k * cw + gauss(R) * 0.6;
        if (k === G || k === G + 1) pushG(x, 0, z, 0.9, 0); else pb.push(x, 0, z, 0, 0.3 + 0.06 * R());
      } else {
        const k = Math.floor((u - (COLS + 1) * vlen) / hlen) % (ROWS + 2);
        const x = x0 + R() * W, z = z0 + k * ch + gauss(R) * 0.6;
        if (x > gx0 && x < gx1) pushG(x, 0, z, 0.8, 1); else pb.push(x, 0, z, 0, k <= 1 ? 0.42 : 0.24 + 0.06 * R());
      }
    }
    // column letters A.. along the header row, lying flat
    const lets = [];
    for (let c = 0; c < COLS; c++) {
      const { img, W: LW, H: LH, size } = await rasterText([String.fromCharCode(65 + c)], { size: 90, letterSpacing: 0 });
      const list = []; for (let p = 0; p < LW * LH; p++) { if ((p & 16383) === 0 && SL.over()) await SL.yield(); if (img[p * 4] > 60) list.push(p); }
      lets.push({ list, LW, LH, size });
    }
    for (let i = 0; i < nLet; i++) {
      if ((i & 2047) === 0 && SL.over()) await SL.yield();
      const c = Math.floor(R() * COLS);
      const L = lets[c]; if (!L.list.length) continue;
      const p = L.list[Math.floor(R() * L.list.length)];
      const k = 26 / L.size;
      const x = x0 + (c + 0.5) * cw + ((p % L.LW) + R() - L.LW / 2) * k, z = z0 + 0.5 * ch + (((p / L.LW) | 0) + R() - L.LH / 2) * k;
      if (c === G) pushG(x, 0, z, 0.99, 2); else pb.push(x, 0, z, 0, 0.7);
    }
    // values in cells: right aligned digit groups, every G cell filled
    const cells = [];
    for (let r = 1; r <= ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (c !== G && R() < 0.42) continue;
      const digits = 2 + Math.floor(R() * 5), segs = [];
      let x = x0 + (c + 1) * cw - 10;
      for (let dd = digits - 1; dd >= 0; dd--) { segs.push([x - 7, x]); x -= 7 + (dd % 3 === 0 && dd > 0 ? 7 : 2.5); }
      cells.push({ c, zc: z0 + (r + 0.5) * ch, segs });
    }
    const segList = [];
    for (const cell of cells) for (const s of cell.segs) segList.push([cell, s]);
    for (let i = 0; i < nVal; i++) {
      if ((i & 2047) === 0 && SL.over()) await SL.yield();
      const [cell, s] = segList[Math.floor(R() * segList.length)];
      const x = s[0] + R() * (s[1] - s[0]), z = cell.zc + (R() - 0.5) * 12;
      if (cell.c === G) pushG(x, 0, z, 0.85, 3); else pb.push(x, 0, z, 0, 0.3 + 0.2 * R());
    }
    for (let i = 0; i < nGlow; i++) {
      if ((i & 2047) === 0 && SL.over()) await SL.yield();
      const x = gx0 + R() * cw, z = z0 + ch + R() * (H - ch);
      pushG(x, R() * 2, z, 0.16 + 0.08 * R(), 4);
    }
    return pb.fill(Rx);
  };
}

function cubesGen() {
  return async (n) => {
    const R = mulberry32(100);
    const NC = 10, s = 52, step = 64, half = s / 2, off = ((NC - 1) * step) / 2;
    const pb = new PB(n, true);
    const edgePoint = (sc) => {
      const e = Math.floor(R() * 12), t = (R() * 2 - 1) * half * sc;
      const a = (e & 1 ? 1 : -1) * half * sc, b = (e & 2 ? 1 : -1) * half * sc;
      const ax = Math.floor(e / 4);
      return ax === 0 ? [t, a, b] : ax === 1 ? [a, t, b] : [a, b, t];
    };
    const per = n / (NC * NC);
    for (let i = 0; i < n; i++) {
      if ((i & 2047) === 0 && SL.over()) await SL.yield();
      const cell = Math.min(NC * NC - 1, Math.floor(i / per)); // grains grouped by cube index (reading order)
      const row = Math.floor(cell / NC), col = cell % NC;
      const cx = col * step - off, cy = off - row * step;
      let p, b;
      const u = R();
      if (u < 0.42) { p = edgePoint(1); b = 0.95; }
      else {
        const f = R(), a1 = (R() * 2 - 1) * half, a2 = (R() * 2 - 1) * half;
        if (f < 0.4) p = [a1, a2, half];
        else if (f < 0.52) p = [a1, a2, -half];
        else if (f < 0.68) p = [half * (R() < 0.5 ? -1 : 1), a1, a2];
        else if (f < 0.84) p = [a1, half * (R() < 0.5 ? -1 : 1), a2];
        else p = [a1 * 0.92, a2 * 0.92, (R() * 2 - 1) * half * 0.92];
        b = 0.5 + 0.25 * R();
      }
      const q = edgePoint(0.94);
      const idx = pb.push(cx + p[0], cy + p[1], p[2], 4, b);
      pb.setAux(idx, cx + q[0] + gauss(R) * 0.5, cy + q[1] + gauss(R) * 0.5, q[2], (cell + 0.5) / (NC * NC));
    }
    return pb;
  };
}

function vortexGen() {
  return async (n) => {
    const R = mulberry32(120);
    const months = 120, rate = 0.095 / 12, g = Math.pow(1 + rate, months);
    const bal = (m) => (g - Math.pow(1 + rate, m)) / (g - 1);
    const emi = (rate * g) / (g - 1);
    const perTurn = 24, dTh = (Math.PI * 2) / perTurn, H = 640;
    const pb = new PB(n);
    const [nSlab, nGhost, nAxis] = split(n, [0.88, 0.07, 0.05]);
    // weight steps by slab area so density is even
    const areas = []; let tot = 0;
    for (let m = 0; m < months; m++) { const r = 30 + 430 * bal(m); tot += r; areas.push(tot); }
    const pickStep = () => { const r = R() * tot; let lo = 0, hi = months - 1; while (lo < hi) { const mid = (lo + hi) >> 1; if (areas[mid] < r) lo = mid + 1; else hi = mid; } return lo; };
    const steps = [];
    for (let i = 0; i < nSlab; i++) { if ((i & 2047) === 0 && SL.over()) await SL.yield(); steps.push(pickStep()); }
    { const cnt = new Uint32Array(months); for (const s of steps) cnt[s]++; let k = 0; for (let m = 0; m < months; m++) for (let c = 0; c < cnt[m]; c++) steps[k++] = m; } // index order = step order
    for (let i = 0; i < nSlab; i++) {
      if ((i & 2047) === 0 && SL.over()) await SL.yield();
      const m = steps[i];
      const r = 30 + 430 * bal(m), th0 = m * dTh, y = H / 2 - (m / months) * H;
      const share = (rate * bal(Math.max(0, m - 1))) / emi;
      const u = R();
      const th = th0 + u * dTh * 0.84;
      const rr = r + (R() - 0.5) * 64 * (0.3 + 0.7 * r / 460);
      const yy = y + (R() < 0.75 ? 0 : -R() * 6);
      const interest = u < share;
      pb.push(Math.cos(th) * rr, yy, Math.sin(th) * rr, interest ? 2 : 0, interest ? 0.75 + 0.2 * R() : 0.8 + 0.18 * R());
    }
    for (let i = 0; i < nGhost; i++) {
      if ((i & 2047) === 0 && SL.over()) await SL.yield();
      const t = R();
      const m = 24 + t * 50;
      const r = (30 + 430 * bal(24)) * (1 - t * 0.15) + t * 120;
      const th = m * dTh + 0.3 * t, y = H / 2 - (24 / months) * H - t * 260;
      pb.push(Math.cos(th) * r + gauss(R) * 4, y, Math.sin(th) * r + gauss(R) * 4, 0, 0.32 * (1 - t));
    }
    for (let i = 0; i < nAxis; i++) pb.push(gauss(R) * 1.5, H / 2 - R() * H * 1.05, gauss(R) * 1.5, 0, 0.22);
    return pb;
  };
}

// --- the Rs 250 venture on a tabletop: heap, five standees, heap of 2.5x volume
const TABLE_SHARE = 0.03;
async function tablePoints(pb, nT) {
  const R = mulberry32(611);
  for (let i = 0; i < nT; i++) {
    if ((i & 2047) === 0 && SL.over()) await SL.yield();
    const a = R() * Math.PI * 2, r = 560 * Math.sqrt(R());
    pb.push(Math.cos(a) * r, 0, Math.sin(a) * r * 0.7, 0, 0.1 + 0.16 * Math.pow(1 - r / 560, 1.5));
  }
}
function conePoint(R, rad, hgt) {
  const a = R() * Math.PI * 2, rn = Math.sqrt(R());
  const hs = hgt * (1 - rn) * (1 - 0.22 * Math.exp(-rn * rn / 0.025)) * (1 + 0.05 * Math.sin(a * 3 + 1.3)) / 0.78 * 0.78;
  const surf = R() < 0.6;
  const y = surf ? Math.max(0, hs - Math.abs(gauss(R)) * 3) : hs * Math.pow(R(), 0.7);
  return [Math.cos(a) * rn * rad, y, Math.sin(a) * rn * rad, surf];
}
function heapGen(scale) {
  // heap-625's first grains are heap-250's grains (same grains, grown x1.357); the rest are the extra 150%.
  // The extras are progressive: setPhase('heap-625', 'grow', g) lands them from an orbit while the base swells.
  return async (n, Rx, ctx) => {
    const grow = scale !== 1;
    const pb = new PB(n, grow);
    const nT = Math.floor(ctx.total * TABLE_SHARE);
    await tablePoints(pb, nT);
    if (grow) for (let i = 0; i < nT; i++) pb.setAux(i, pb.pos[i * 4], pb.pos[i * 4 + 1], pb.pos[i * 4 + 2], 0);
    const R = mulberry32(250);
    const base = Math.floor(ctx.total * 0.09);
    const RAD = 205, HGT = 150;
    const nExtra = Math.max(1, n - nT - base);
    for (let i = nT; i < n; i++) {
      if ((i & 2047) === 0 && SL.over()) await SL.yield();
      const isBase = i - nT < base;
      const [x, y, z, surf] = conePoint(R, RAD * scale, HGT * scale);
      const b = surf ? 0.8 + 0.18 * R() : 0.5;
      if (!grow || isBase) { const idx = pb.push(x, y, z, 0, b); if (grow) pb.setAux(idx, x, y, z, 0); continue; }
      const idx = pb.push(x, y, z, 4, b);
      const ra = R() * Math.PI * 2, rr = RAD * scale * (1.32 + R() * 0.22);
      const sMin = Math.hypot(x, z) / (RAD * scale) + y / (HGT * scale);
      pb.setAux(idx, Math.cos(ra) * rr, HGT * scale * (1.05 + gauss(R) * 0.06), Math.sin(ra) * rr, clamp((sMin - 0.737) / 0.263, 0.02, 0.99) * 0.85 + 0.12 * R());
    }
    pb.meta = { tableN: nT };
    return pb.fill(Rx);
  };
}
function standsGen() {
  // five acrylic anime phone holders: base, leaning back plate with a printed character, a phone resting on it
  return async (n, Rx, ctx) => {
    const pb = new PB(n);
    const nT = Math.floor(ctx.total * TABLE_SHARE);
    await tablePoints(pb, nT);
    const R = mulberry32(5);
    const tilt = (14 * Math.PI) / 180;
    const inChar = (hx, hy) => {
      const head = hx * hx + (hy - 112) * (hy - 112) < 23 * 23;
      const ear = (ex) => hy > 122 && hy < 150 && Math.abs(hx - ex) < (150 - hy) * 0.38;
      const hair = hy > 118 && hy < 136 && Math.abs(hx) < 28 && Math.sin(hx * 0.45) > -0.2;
      const body = hy > 46 && hy < 92 && Math.abs(hx) < 16 + (92 - hy) * 0.38;
      return head || ear(-15) || ear(15) || hair || body;
    };
    for (let i = nT; i < n; i++) {
      if ((i & 2047) === 0 && SL.over()) await SL.yield();
      const s = Math.floor(R() * 5);
      const ox = (s - 2) * 170, yaw = (s - 2) * 0.1;
      const u = R();
      let x, y, z, b;
      if (u < 0.16) { // base plate 120 x 64 x 8
        x = (R() - 0.5) * 120; z = (R() - 0.5) * 64; y = R() * 8; b = 0.4;
        if (R() < 0.5) { const e = Math.floor(R() * 4); if (e < 2) x = (e ? 1 : -1) * 60; else z = (e === 2 ? 1 : -1) * 32; b = 0.85; }
      } else if (u < 0.76) { // back plate 116 x 168, character printed on it
        let px = (R() - 0.5) * 116, py = R() * 168;
        const r = R();
        if (r < 0.45) { // character fill
          let t = 0; do { px = (R() - 0.5) * 70; py = 40 + R() * 112; t++; } while (!inChar(px, py) && t < 20);
          b = inChar(px, py) ? 0.85 : 0.1;
        } else if (r < 0.75) { const e = Math.floor(R() * 4); if (e < 2) px = (e ? 1 : -1) * 58; else py = e === 2 ? 168 : 0; b = 0.9; }
        else b = 0.1;
        x = px; y = 8 + py * Math.cos(tilt); z = -26 - py * Math.sin(tilt);
      } else { // phone resting low on the plate: 54 x 98, bright frame, dim glass
        const px = (R() - 0.5) * 54, py = R() * 98;
        const edge = R() < 0.55;
        let qx = px, qy = py;
        if (edge) { const e = Math.floor(R() * 4); if (e < 2) qx = (e ? 1 : -1) * 27; else qy = e === 2 ? 98 : 0; }
        b = edge ? 0.95 : 0.22;
        x = qx; y = 12 + qy * Math.cos(tilt * 1.3); z = 8 - qy * Math.sin(tilt * 1.3);
      }
      const cs = Math.cos(yaw), sn = Math.sin(yaw);
      pb.push(ox + x * cs + z * sn, y, -x * sn + z * cs, 0, b * (0.85 + 0.15 * R()));
    }
    return pb;
  };
}

// Receipts: one figure per receipt, each GAP local px further down the z axis. The page
// slides the whole form toward the camera (setPhase('tunnel', 'advance', p)), so the reader
// zooms through the 4 into the 6 into the 1 and on, one continuous push.
export const TUNNEL = ['4', '6', '1', '5', '80', '2', '15', '100'];
export const TUNNEL_GAP = 2400;
const TUNNEL_X = [-40, 60, -30, 50, -60, 40, -40, 0];
function tunnelGen() {
  return async (n, Rx) => {
    const R = mulberry32(461);
    const pb = new PB(n);
    const per = split(n, TUNNEL.map((c) => 0.8 + 0.35 * c.length));
    for (let d = 0; d < TUNNEL.length; d++) {
      await textPoints(pb, per[d], [TUNNEL[d]], { size: 220, scale: 560 / 220 / 0.9 }, R,
        (x, y, z) => [x + TUNNEL_X[d], y, z - d * TUNNEL_GAP + (R() < 0.8 ? (R() - 0.5) * 10 : gauss(R) * 26)]);
    }
    return pb.fill(Rx);
  };
}

function crowdGen(N, litFn) {
  return async (n) => {
    const pb = new PB(n);
    const c = 3.8;
    const R = mulberry32(N);
    for (let i = 0; i < n; i++) {
      if ((i & 2047) === 0 && SL.over()) await SL.yield();
      const r = c * Math.sqrt(i + 0.5), th = i * 2.399963229728653;
      const lit = litFn(i);
      pb.push(Math.cos(th) * r, Math.sin(th) * r, gauss(R) * 1.5, lit === 1 ? 1 : 0, lit === -1 ? 0.3 : 0.88 - 0.25 * (i / n));
    }
    return pb;
  };
}

function villageGen() {
  return async (n) => {
    const R = mulberry32(25);
    const HL = 650;
    const path = (s) => [(s * 2 - 1) * HL, (0.32 * Math.sin(s * 7.2 + 0.4) + 0.12 * Math.sin(s * 17.0)) * HL];
    const pb = new PB(n, true);
    const [nHouse, nTrail, nField, nWalk, nPathBase] = split(n, [0.3, 0.2, 0.4, 0.04, 0.06]);
    const houses = [];
    for (let i = 0; i < 25; i++) {
      const s = (i + 0.5) / 25;
      const [px, pz] = path(s), [qx, qz] = path(s + 0.004);
      let nx = -(qz - pz), nz = qx - px; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
      const side = i % 2 ? 1 : -1, off = 62 + R() * 30;
      houses.push({ s, x: px + nx * off * side, z: pz + nz * off * side, ang: Math.atan2(nz, nx) + (R() - 0.5) * 0.4 });
    }
    for (let i = 0; i < nHouse; i++) {
      if ((i & 2047) === 0 && SL.over()) await SL.yield();
      const hh = houses[i % 25];
      const ridge = R() < 0.3;
      let lx, lz, b;
      if (ridge) { lx = (R() - 0.5) * 54; lz = gauss(R) * 0.8; b = 0.95; }
      else if (R() < 0.5) { const e = Math.floor(R() * 4); lx = e < 2 ? (e ? 27 : -27) : (R() - 0.5) * 54; lz = e >= 2 ? (e === 2 ? 19 : -19) : (R() - 0.5) * 38; b = 0.75; }
      else { lx = (R() - 0.5) * 54; lz = (R() - 0.5) * 38; b = 0.4; }
      const cs = Math.cos(hh.ang), sn = Math.sin(hh.ang);
      const idx = pb.push(hh.x + lx * cs - lz * sn, ridge ? 6 : 0, hh.z + lx * sn + lz * cs, 0, b);
      pb.setAux(idx, 1, 0, 0, hh.s);
    }
    for (let i = 0; i < nTrail; i++) {
      if ((i & 2047) === 0 && SL.over()) await SL.yield();
      const s = R(); const [x, z] = path(s);
      const idx = pb.push(x + gauss(R) * 2, 1, z + gauss(R) * 2, 0, 0.55);
      pb.setAux(idx, 2, 0, 0, s);
    }
    for (let i = 0; i < nPathBase; i++) {
      if ((i & 2047) === 0 && SL.over()) await SL.yield();
      const s = R(); const [x, z] = path(s);
      const idx = pb.push(x + gauss(R) * 6, 0, z + gauss(R) * 6, 0, 0.12);
      pb.setAux(idx, 0, 0, 0, 0);
    }
    // fields: patches of faint parallel rows
    const patches = [];
    for (let i = 0; i < 9; i++) patches.push({ x: (R() * 2 - 1) * HL * 0.95, z: (R() * 2 - 1) * 420, w: 140 + R() * 160, d: 90 + R() * 120, a: R() * Math.PI });
    for (let i = 0; i < nField; i++) {
      if ((i & 2047) === 0 && SL.over()) await SL.yield();
      const p = patches[Math.floor(R() * patches.length)];
      const row = Math.floor(R() * Math.floor(p.d / 12));
      const lx = (R() - 0.5) * p.w, lz = -p.d / 2 + row * 12 + gauss(R) * 0.8;
      const cs = Math.cos(p.a), sn = Math.sin(p.a);
      const x = p.x + lx * cs - lz * sn, z = p.z + lx * sn + lz * cs;
      const [px, pz] = path(clamp((x / HL + 1) / 2, 0, 1));
      if (Math.abs(z - pz) < 40) { i--; continue; }
      const idx = pb.push(x, 0, z, 0, 0.13 + 0.07 * R());
      pb.setAux(idx, 0, 0, 0, 0);
    }
    for (let i = 0; i < nWalk; i++) {
      if ((i & 2047) === 0 && SL.over()) await SL.yield();
      const id = Math.floor(R() * 6);
      const idx = pb.push(0, 4, 0, 0, 0.99);
      pb.setAux(idx, 3, id, gauss(R) * 3 + (id - 2.5) * 3, 4 + gauss(R) * 2);
    }
    return pb;
  };
}

function dcfGen() {
  return async (n) => {
    const R = mulberry32(9);
    const pb = new PB(n, true);
    const [nCol, nBars] = split(n, [0.38, 0.62]);
    const box = (cx, cy, cz, w, h, d) => {
      const u = R();
      if (u < 0.35) { // edges
        const e = Math.floor(R() * 12), t = R() - 0.5;
        const a = e & 1 ? 0.5 : -0.5, b = e & 2 ? 0.5 : -0.5, ax = Math.floor(e / 4);
        const p = ax === 0 ? [t, a, b] : ax === 1 ? [a, t, b] : [a, b, t];
        return [[cx + p[0] * w, cy + (p[1] + 0.5) * h, cz + p[2] * d], 0.95];
      }
      const f = Math.floor(R() * 5), s1 = R() - 0.5, s2 = R() - 0.5;
      const p = f === 0 ? [s1, s2, 0.5] : f === 1 ? [0.5, s1, s2] : f === 2 ? [-0.5, s1, s2] : f === 3 ? [s1, 0.5, s2] : [s1, s2, -0.5];
      return [[cx + p[0] * w, cy + (p[1] + 0.5) * h, cz + p[2] * d], 0.5];
    };
    const CX = 260, CH = 560;
    for (let i = 0; i < nCol; i++) { if ((i & 2047) === 0 && SL.over()) await SL.yield(); const [p, b] = box(CX, -CH / 2, 0, 84, CH, 84); pb.push(p[0], p[1], p[2], 0, b); }
    const bars = [];
    let tot = 0;
    for (let k = 1; k <= 8; k++) { const h = CH * 0.52 * Math.pow(0.86, k); tot += h + 60; bars.push({ k, h, x: CX - k * 74, z: -k * 95, w: 46, t: tot }); }
    for (let i = 0; i < nBars; i++) {
      if ((i & 2047) === 0 && SL.over()) await SL.yield();
      const r = R() * tot; const bar = bars.find((b) => b.t >= r) || bars[7];
      const [p, b] = box(bar.x, -CH / 2, bar.z, bar.w, bar.h, bar.w);
      const [q] = box(CX, -CH / 2, 0, 84, CH, 84);
      const idx = pb.push(p[0], p[1], p[2], 4, b * Math.pow(0.9, bar.k));
      pb.setAux(idx, q[0], q[1], q[2], bar.k / 9);
    }
    return pb;
  };
}

function offdutyGen() {
  return async (n, Rx, ctx) => {
    const R = mulberry32(17);
    const pb = new PB(n, true);
    const [nF, nM] = split(n, [0.64, 0.36]);
    const narrow = ctx && ctx.vw < 761;
    const forestAt = narrow ? [0, 260, 0] : [-330, 20, 0];
    const blurAt = narrow ? [120, -360, -500] : [330, -96, -500];
    await imagePoints(pb, nF, './media/forest-night-sm.jpg', { height: narrow ? 560 : 640, at: forestAt, depth: 40, contrast: 0.62, region: (u, v) => (v < 0.45 ? 3 : 0) }, R);
    await imagePoints(pb, nM, './media/motion-blur-sm.jpg', { height: narrow ? 520 : 600, at: blurAt, depth: 30, contrast: 0.62, region: () => 4 }, R);
    return pb.fill(Rx);
  };
}

function bandGen() {
  return async (n) => {
    const R = mulberry32(18);
    const pb = new PB(n);
    for (let i = 0; i < n; i++) {
      if ((i & 2047) === 0 && SL.over()) await SL.yield();
      const x = (R() - 0.5) * 260 + gauss(R) * 18, y = (R() - 0.5) * 900;
      pb.push(x, y, gauss(R) * 120, 0, 0.25 + 0.5 * Math.pow(R(), 3));
    }
    return pb;
  };
}

// loose sand hanging in the dark: nothing to read in it. In the 3D page the portrait gathers out of this
function dustGen() {
  return async (n) => {
    const R = mulberry32(41), pb = new PB(n);
    for (let i = 0; i < n; i++) {
      if ((i & 2047) === 0 && SL.over()) await SL.yield();
      const a = R() * 6.2832, r = 260 + 620 * Math.sqrt(R()), w = Math.sin(a * 3 + r * 0.011) * 60; // long torn ribbons around an empty middle
      pb.push(Math.cos(a) * r * 1.1 + gauss(R) * 60, Math.sin(a) * r * 0.8 + w + gauss(R) * 46, gauss(R) * 300 - 80, 0, 0.12 + 0.4 * Math.pow(R(), 3));
    }
    return pb;
  };
}

// ------------------------------------------------------------------------------------
// FORMS: the full list from DESIGN.md Appendix A. Edit paths or placements here.
//   share/cap/exact: grains used (rest go to the ambient dust)
//   order: 'coherent' (spatially sorted, smooth morphs) or 'given' (generator order is meaningful)
//   axis/radial/idx: stagger order weights. stagger: [hash weight, order weight]
//   camera: hold camera {yaw, pitch (deg), dolly (x D), truck (px)}
//   place: default box per breakpoint in viewport units {x, y (centre, -1..1, y up), w, h (fractions)}, fit 'contain'|'cover'
//   chapter: section id for the light table (setLight)
// ------------------------------------------------------------------------------------
const nameLines = { lines: ['Laksh Bhutani'], narrowLines: ['Laksh', 'Bhutani'] };

export const FORMS = {
  name: { ...fromText('Laksh Bhutani', { ...nameLines, size: 200 }), share: 0.66, bright: 1.3, chapter: 'hero', rebake: 'text',
    place: { desk: { x: 0, y: -0.02, w: 0.955, h: 0.42 }, narrow: { x: 0, y: 0.33, w: 0.92, h: 0.36 } } },
  city: { ...fromImage('./media/city-night-sm.jpg', { depth: 40, maxDim: 420, region: (u, v, r, g, b, L) => {
      if (!inPoly(u, v, [[0.5, 0.62], [1, 0.58], [1, 1], [0.55, 1]])) return 0;
      if (r > g * 1.3 && r > 0.25) return 1;
      return L > 0.5 ? 2 : 0;
    } }), share: 0.8, keep: 0.72, bright: 0.62, chapter: 'intro', camera: { dolly: 0.94 }, vp: [0.7, 0.6],
    place: { desk: { x: 0, y: 0, w: 1, h: 1, fit: 'cover' }, narrow: { x: 0, y: 0.45, w: 1, h: 0.5 } } },
  'mock-dash': { ...mockDash(), chapter: 'mocklytics', camera: { dolly: 0.8, pitch: -8 },
    place: { desk: { x: 0.28, y: 0, w: 0.55, h: 0.62 }, narrow: { x: 0, y: -0.42, w: 0.92, h: 0.46 } } },
  'mock-users': { ...mockUsers(), sizeMult: 1.5, chapter: 'mocklytics', camera: { dolly: 2.6 },
    place: { desk: { x: 0.28, y: 0, w: 0.62, h: 0.8 }, narrow: { x: 0, y: -0.4, w: 0.95, h: 0.5 } } },
  lattice: { share: 0.5, order: 'given', axis: [0, 0, 1], aux: true, gen: latticeGen(false), chapter: 'column-seven', rebake: 'width', camera: { pitch: -88 },
    place: { desk: { x: -0.22, y: 0, w: 0.6, h: 0.92 }, narrow: { x: 0, y: -0.3, w: 0.95, h: 0.58 } } },
  pillar: { share: 0.5, order: 'given', axis: [0, 1, 0], aux: true, effect: 3, gen: latticeGen(true), chapter: 'column-seven', rebake: 'width', camera: { pitch: -28, yaw: 18 },
    place: { desk: { x: -0.22, y: -0.05, w: 0.6, h: 0.92 }, narrow: { x: 0, y: -0.3, w: 0.95, h: 0.58 } }, fitRef: 'lattice' },
  'cubes-full': { share: 0.5, order: 'given', idx: 1, stagger: [0.03, 0.9], aux: true, fill: 0.905, gen: cubesGen(), chapter: 'absolute', camera: { yaw: 35, pitch: -24 },
    place: { desk: { x: 0, y: 0, w: 0.46, h: 0.72 }, narrow: { x: 0, y: -0.05, w: 0.85, h: 0.48 } } },
  vortex: { share: 0.5, order: 'given', idx: 1, gen: vortexGen(), chapter: 'hisaab', camera: { pitch: -10 },
    place: { desk: { x: 0.12, y: 0.04, w: 0.5, h: 0.8 }, narrow: { x: 0, y: -0.2, w: 0.8, h: 0.55 } } },
  tunnel: { share: 0.78, order: 'coherent', axis: [0, 0, -1], gen: tunnelGen(), chapter: 'receipts', fixed: true, pivot: [null, null, 0], tunnel: TUNNEL_GAP,
    bright: 1.7, camera: { dolly: 1.18 }, place: { desk: { x: 0.44, y: 0.02 }, narrow: { x: 0, y: 0.22 } } },
  village: { share: 0.4, order: 'given', axis: [1, 0, 0], aux: true, effect: 4, phases: [1, 0, 650, 0], gen: villageGen(), chapter: 'field', camera: { pitch: -80 },
    place: { desk: { x: -0.12, y: -0.04, w: 0.62, h: 0.85 }, narrow: { x: 0, y: -0.1, w: 0.95, h: 0.5 } } },
  ranchi: { ...fromImage('./media/ranchi-stage-sm.jpg', { depth: 40, maxDim: 400, contrast: 1.5 }), share: 0.5, keep: 0.4, bright: 0.8, chapter: 'field',
    place: { desk: { x: -0.3, y: 0, w: 0.5, h: 0.6 }, narrow: { x: 0, y: 0.1, w: 0.95, h: 0.4 } } },
  iit: { ...fromImage('./media/iit-delhi-sm.jpg', { crop: [0, 0.08, 850 / 1012, 0.92], depth: 40, maxDim: 380 }), share: 0.5, keep: 0.35, bright: 0.75, chapter: 'field',
    place: { desk: { x: -0.3, y: 0, w: 0.3, h: 0.86 }, narrow: { x: 0, y: 0.1, w: 0.8, h: 0.6 } } },
  dcf: { share: 0.35, order: 'coherent', axis: [-1, 0, 0], aux: true, fill: 1, gen: dcfGen(), chapter: 'now', camera: { yaw: -25, pitch: -12 },
    place: { desk: { x: 0.42, y: 0, w: 0.42, h: 0.7 }, narrow: { x: 0, y: 0.15, w: 0.8, h: 0.42 } } },
  suit: { ...fromImage('./media/suit-night-sm.jpg', { crop: [160 / 1350, 40 / 1800, 1, 1060 / 1800], depth: 40, maxDim: 400, contrast: 1.8, region: (u, v, r, g, b, L) => (L > 0.86 && v < 0.62 ? 5 : 0) }),
    share: 0.5, keep: 0.45, bright: 0.72, chapter: 'now', place: { desk: { x: 0.45, y: 0, w: 0.45, h: 0.86 }, narrow: { x: 0, y: 0.1, w: 0.95, h: 0.55 } } },
  monet: { ...fromImage('./media/water-lilies-sm.jpg', { depth: 60, maxDim: 440, gamma: 0.55, floor: 0.4, contrast: 0.7 }), share: 1, keep: 1, bright: 1.6, chapter: 'beyond',
    place: { desk: { x: 0, y: 0, w: 1, h: 1 }, narrow: { x: 0, y: 0.15, w: 1, h: 0.4 } } },
  offduty: { share: 0.6, order: 'coherent', radial: 1, aux: true, effect: 1, keep: 0.55, bright: 2.4, gen: offdutyGen(), chapter: 'off-duty', rebake: 'narrow', camera: {},
    place: { desk: { x: 0, y: 0, w: 0.92, h: 0.86 }, narrow: { x: 0, y: 0, w: 0.95, h: 0.9 } } },
  portrait: { ...fromImage('./media/headshot-cutout.png', { depth: 220, dome: 160, maxDim: 360, floor: 0.08 }), share: 0.6, keep: 0.3, chapter: 'portrait', camera: { dolly: 0.7 }, turn: true,
    place: { desk: { x: 0.3, y: 0, w: 0.36, h: 0.86 }, narrow: { x: 0, y: 0.25, w: 0.7, h: 0.55 } } },
  signoff: { ...fromText('Laksh, out.', { lines: ['Laksh, out.'], narrowLines: ['Laksh,', 'out.'], size: 200 }), share: 0.62, bright: 1.25, chapter: 'contact', rebake: 'text',
    place: { desk: { x: 0, y: -0.25, w: 0.72, h: 0.32 }, narrow: { x: 0, y: -0.2, w: 0.85, h: 0.34 } } },
  dust: { world: true, share: 0.7, order: 'given', bright: 0.55, stagger: [0.45, 0], gen: dustGen(), chapter: 'portrait', place: { desk: { x: 0, y: 0, w: 1.5, h: 1.5 }, narrow: { x: 0, y: 0.1, w: 2.2, h: 1.3 } } },
  'resume-band': { share: 0.3, order: 'coherent', axis: [0, -1, 0], gen: bandGen(), chapter: null,
    place: { desk: { x: -0.82, y: 0, w: 0.18, h: 1 }, narrow: { x: -0.82, y: 0, w: 0.18, h: 1 } } },
};

// light per chapter (DESIGN 2.4): field top, field glow, rest mix [warm, sodium-dim, glint]
export const LIGHTS = {
  // near-black, neutral with a slight cool; haze tints at about half the DESIGN saturation; no sodium at rest
  hero: { top: '#050607', glow: '#121417', mix: [0.06, 0.0, 0.02] },
  intro: { top: '#050607', glow: '#1D1C17', mix: [0.06, 0.0, 0.02] },
  mocklytics: { top: '#05070A', glow: '#121820', mix: [0.04, 0.0, 0.02] },
  'column-seven': { top: '#060708', glow: '#121315', mix: [0.03, 0.0, 0.02] },
  absolute: { top: '#050607', glow: '#131512', mix: [0.06, 0.0, 0.02] },
  hisaab: { top: '#050607', glow: '#161614', mix: [0.05, 0.0, 0.02] },
  receipts: { top: '#04050A', glow: '#0E1220', mix: [0.03, 0.0, 0.02] },
  field: { top: '#060707', glow: '#151714', mix: [0.06, 0.0, 0.02] },
  now: { top: '#050607', glow: '#141517', mix: [0.06, 0.0, 0.02] },
  beyond: { top: '#06080F', glow: '#141A2E', mix: [0.05, 0.0, 0.03] },
  'off-duty': { top: '#0A1316', glow: '#182A30', mix: [0.05, 0.0, 0.02] },
  portrait: { top: '#040507', glow: '#0E0F11', mix: [0.03, 0.0, 0.02] },
  contact: { top: '#050607', glow: '#141517', mix: [0.06, 0.0, 0.02] },
};
