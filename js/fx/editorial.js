// Editorial: two poster moves.
// 1. "Hello again" becomes a poster. Giant type is drawn on a canvas laid over the portrait stage.
//    "Hello" is a masthead his head stands in front of: its letters are cut by his silhouette, projected
//    with the grain engine's own numbers (form offset, scale and pivot, the turn yaw, the camera), so
//    the cut stays on the grains while the head turns. "again." stays in front of him. Without the
//    engine the cut is the flat cutout on the figure, which is what the page shows then.
// 2. Data strips: a few rows made of facts already on the page (plus measured ones: the photo's pixel
//    size and its figure number) set beside or under two Field photos, like a poster's caption block.
// Reads window.__site; never drives the engine.

const DEG = Math.PI / 180;
const TAN = Math.tan(17.5 * DEG);
const EDBUG = /[?&]edbug/.test(location.search);

export async function init(site) {
  try { strips(site); } catch (e) { console.warn('editorial strips failed:', e); }
  try { await poster(site); } catch (e) { console.warn('editorial poster failed:', e); }
}

/* ------------------------------------------------------------------ helpers */
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const easeOut = (t) => 1 - Math.pow(1 - t, 4);
function cssVar(name, fb) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fb;
}
function boxBlur(src, W, H, r) {
  const tmp = new Float32Array(W * H), out = new Float32Array(W * H);
  const inv = 1 / (2 * r + 1);
  for (let y = 0; y < H; y++) {
    let acc = 0; const row = y * W;
    for (let x = -r; x <= r; x++) acc += src[row + clamp(x, 0, W - 1)];
    for (let x = 0; x < W; x++) {
      tmp[row + x] = acc * inv;
      acc += src[row + Math.min(W - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < W; x++) {
    let acc = 0;
    for (let y = -r; y <= r; y++) acc += tmp[clamp(y, 0, H - 1) * W + x];
    for (let y = 0; y < H; y++) {
      out[y * W + x] = acc * inv;
      acc += tmp[Math.min(H - 1, y + r + 1) * W + x] - tmp[Math.max(0, y - r) * W + x];
    }
  }
  return out;
}
function loadImg(src) {
  return new Promise((res, rej) => { const im = new Image(); im.decoding = 'async'; im.onload = () => res(im); im.onerror = rej; im.src = src; });
}

/* The silhouette, sampled the way grains-forms.js imagePoints() samples the portrait:
   maxDim 360, height 800 units, z = (L - 0.5) * depth + sqrt(dome) * domePx. Keeps the opaque
   pixels, and the bounds of every pixel the engine can put a grain on (alpha > 0). */
const PORTRAIT = { src: './media/headshot-cutout.png', maxDim: 360, height: 800, depth: 220, dome: 160, dolly: 0.7 };
async function sampleSilhouette() {
  const im = await loadImg(PORTRAIT.src);
  const iw = im.naturalWidth, ih = im.naturalHeight;
  const s = Math.min(1, PORTRAIT.maxDim / Math.max(iw, ih));
  const W = Math.max(2, Math.round(iw * s)), H = Math.max(2, Math.round(ih * s));
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  let bmp = null;
  try { if (typeof createImageBitmap === 'function') bmp = await createImageBitmap(im, 0, 0, iw, ih, { resizeWidth: W, resizeHeight: H, resizeQuality: 'medium' }); } catch (e) { bmp = null; }
  if (bmp && bmp.width === W && bmp.height === H) { ctx.drawImage(bmp, 0, 0); bmp.close && bmp.close(); }
  else ctx.drawImage(im, 0, 0, W, H);
  const d = ctx.getImageData(0, 0, W, H).data;
  const N = W * H;
  const L = new Float32Array(N), A = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    L[i] = (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) / 255;
    A[i] = d[i * 4 + 3] / 255;
  }
  const dome = boxBlur(boxBlur(A, W, H, Math.round(Math.max(W, H) * 0.05)), W, H, Math.round(Math.max(W, H) * 0.04));
  const unit = PORTRAIT.height / H;
  // wispy hair leaves gaps in the alpha that would let letters show through his crown: close them
  // (dilate 4, erode 4, separable square), then fill any hole not open to the edge of the image
  const sol = new Uint8Array(N);
  for (let i = 0; i < N; i++) sol[i] = A[i] >= 0.5 ? 1 : 0;
  const pass = (src, grow, R, horiz) => {
    const out = new Uint8Array(N);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let v = grow ? 0 : 1;
      for (let d = -R; d <= R; d++) {
        const xx = horiz ? x + d : x, yy = horiz ? y : y + d;
        const on = xx >= 0 && xx < W && yy >= 0 && yy < H ? src[yy * W + xx] : grow ? 0 : 1;
        if (grow ? on : !on) { v = grow ? 1 : 0; break; }
      }
      out[y * W + x] = v;
    }
    return out;
  };
  const R = 4;
  let closed = pass(pass(sol, true, R, true), true, R, false);
  closed = pass(pass(closed, false, R, true), false, R, false);
  const outside = new Uint8Array(N), stack = [];
  for (let x = 0; x < W; x++) { stack.push(x, (H - 1) * W + x); }
  for (let y = 0; y < H; y++) { stack.push(y * W, y * W + W - 1); }
  while (stack.length) {
    const i = stack.pop();
    if (outside[i] || closed[i]) continue;
    outside[i] = 1;
    const x = i % W, y = (i / W) | 0;
    if (x > 0) stack.push(i - 1); if (x < W - 1) stack.push(i + 1);
    if (y > 0) stack.push(i - W); if (y < H - 1) stack.push(i + W);
  }
  const inside = (i) => !outside[i];
  const zOf = (i) => (L[i] - 0.5) * PORTRAIT.depth + Math.sqrt(clamp(dome[i], 0, 1)) * PORTRAIT.dome;
  // for the cut: the same relief with luminance smoothed (alpha weighted), so a turned head projects
  // as one clean solid instead of scattering like the grains at its edge do
  const LA = new Float32Array(N);
  for (let i = 0; i < N; i++) LA[i] = L[i] * A[i];
  const rB = Math.max(2, Math.round(Math.max(W, H) * 0.016));
  const LAb = boxBlur(LA, W, H, rB), Ab2 = boxBlur(A, W, H, rB);
  const zCut = (i) => ((Ab2[i] > 1e-3 ? LAb[i] / Ab2[i] : L[i]) - 0.5) * PORTRAIT.depth + Math.sqrt(clamp(dome[i], 0, 1)) * PORTRAIT.dome;
  let n = 0;
  const B = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < N; i++) {
    if (A[i] <= 0) continue;
    const px = i % W, py = (i / W) | 0, z = zOf(i);
    B[0] = Math.min(B[0], (px - W / 2) * unit); B[1] = Math.max(B[1], (px + 1 - W / 2) * unit);
    B[2] = Math.min(B[2], -(py + 1 - H / 2) * unit); B[3] = Math.max(B[3], -(py - H / 2) * unit);
    B[4] = Math.min(B[4], z); B[5] = Math.max(B[5], z);
  }
  for (let i = 0; i < N; i++) if (inside(i)) n++;
  const X = new Float32Array(n), Y = new Float32Array(n), Z = new Float32Array(n), V = new Float32Array(n);
  let k = 0;
  for (let i = 0; i < N; i++) {
    if (!inside(i)) continue;
    const px = i % W, py = (i / W) | 0;
    X[k] = (px + 0.5 - W / 2) * unit;
    Y[k] = -(py + 0.5 - H / 2) * unit;
    Z[k] = zCut(i);
    V[k] = (py + 0.5) / H;
    k++;
  }
  const center = { x: (B[0] + B[1]) / 2, y: (B[2] + B[3]) / 2, z: (B[4] + B[5]) / 2 };
  // the head runs from the crown to the chin, where the outline narrows into the neck (half way down)
  return { im, W, H, unit, n, X, Y, Z, V, B, center, chin: 0.5, SX: new Float32Array(n), SY: new Float32Array(n) };
}

/* ------------------------------------------------------------------ 1. the portrait poster */
async function poster(site) {
  const S = site.S;
  const sec = site.secs.find((s) => s.id === 'portrait');
  if (!sec) return;
  const stage = sec.el.querySelector('.stage');
  const fig = sec.el.querySelector('.photo-face');
  const box = fig && (fig.querySelector('.photo-box') || fig);
  const hint = sec.el.querySelector('.pt-text');
  if (!stage || !box) return;
  const html = document.documentElement;
  const reduced = !!site.reduced;

  // fonts first: the canvas has to measure the real Mona Sans
  try {
    await Promise.all([document.fonts.load('800 100px "Mona Sans"'), document.fonts.load('300 100px "Mona Sans"')]);
    await document.fonts.ready;
  } catch (e) { /* measure whatever is there */ }
  const sil = await sampleSilhouette();

  // two layers: the masthead under the figure (cut by his silhouette), the second line over it
  const mk = (cls) => {
    const w = document.createElement('div');
    w.className = `ed-poster ${cls}`;
    w.setAttribute('aria-hidden', 'true');
    const c = document.createElement('canvas');
    c.className = 'ed-type';
    w.appendChild(c);
    return { w, c, x: c.getContext('2d') };
  };
  const back = mk('ed-back'), front = mk('ed-front');
  stage.insertBefore(back.w, stage.firstChild);
  stage.appendChild(front.w);
  const wraps = [back.w, front.w];
  sec.el.classList.add('ed-on');

  /* ---- the engine's live numbers (read only). null when there is no grain portrait to follow. */
  function eng() {
    const E = site.engine;
    const raw = E && E.raw;
    const st = raw && !raw.isStub && raw._state;
    if (!st || !html.classList.contains('grains-on')) return null;
    const f = st.forms && st.forms.get && st.forms.get('portrait');
    if (!f || !f.offset || !f.pivotLocal || !st.cam || !st.cam.yaw || !st.D) return null;
    return { st, f };
  }

  /* project every silhouette pixel to viewport px with a form matrix and a camera.
     Mirrors formMatrix() and updateCamera() in grains.js. */
  function projectWith(F, C) {
    const { n, X, Y, Z, SX, SY } = sil;
    const cy = Math.cos(F.yaw), sy = Math.sin(F.yaw);
    const s = F.s, pv = F.pivot;
    const ca = Math.cos(C.yaw), sa = Math.sin(C.yaw), cb = Math.cos(C.pitch), sb = Math.sin(C.pitch);
    const ox = F.ox - C.truck, oy = F.oy, oz = F.oz, dist = C.dist, D = C.D, hw = C.vw / 2, hh = C.vh / 2;
    for (let i = 0; i < n; i++) {
      const lx = (X[i] - pv.x) * s, ly = (Y[i] - pv.y) * s, lz = (Z[i] - pv.z) * s;
      const wx = cy * lx + sy * lz + ox, wy = ly + oy, wz = -sy * lx + cy * lz + oz;
      // inverse camera rotation (Euler YXZ: R = Ry(a) Rx(b), so R^T = Rx(-b) Ry(-a))
      const x1 = ca * wx - sa * wz, z1 = sa * wx + ca * wz;
      const y2 = cb * wy + sb * z1, z2 = -sb * wy + cb * z1 - dist;
      const k = D / -z2;
      SX[i] = hw + x1 * k; SY[i] = hh - y2 * k;
    }
  }
  // the hold pose for an anchor rect (viewport px): fitForm() at the hold camera, yaw 0
  function restPose(r) {
    const g = eng();
    const vw = g ? g.st.vw : innerWidth, vh = g ? g.st.vh : innerHeight;
    const d = (g && g.f.cfg && g.f.cfg.camera && g.f.cfg.camera.dolly) || PORTRAIT.dolly;
    const B = sil.B;
    const s = Math.min((r.w * d) / (B[1] - B[0]), (r.h * d) / (B[3] - B[2]));
    const D = (vh / 2) / TAN;
    return {
      F: { yaw: 0, s, pivot: sil.center, ox: (r.x + r.w / 2 - vw / 2) * d, oy: (vh / 2 - (r.y + r.h / 2)) * d, oz: 0 },
      C: { yaw: 0, pitch: 0, truck: 0, dist: D * d, D, vw, vh },
    };
  }
  // the live pose, read from the engine every frame it matters
  function livePose(g) {
    const { st, f } = g;
    const t = st.time || 0;
    const still = reduced || st.reduced;
    const turn = st.phases && st.phases.portrait && st.phases.portrait.turn != null ? st.phases.portrait.turn : 0.5;
    const yaw = st.reduced ? -8 * DEG : (-18 + 36 * turn) * DEG + Math.sin(t * 0.33) * 0.12;
    const breath = still ? 0 : 1;
    const cam = st.cam, par = st.par || { yaw: { x: 0 }, pitch: { x: 0 } };
    return {
      F: { yaw, s: f.scale, pivot: f.pivotLocal, ox: f.offset.x, oy: f.offset.y, oz: f.offset.z },
      C: {
        yaw: (cam.yaw.x + par.yaw.x) * DEG + Math.sin(t * 0.13 + 1) * 0.0016 * breath,
        pitch: (cam.pitch.x + par.pitch.x) * DEG + Math.sin(t * 0.17) * 0.0012 * breath,
        truck: cam.truck.x,
        dist: st.D * cam.dolly.x * (1 + Math.sin(t * 0.21) * 0.002 * breath),
        D: st.D, vw: st.vw, vh: st.vh,
      },
    };
  }
  // no engine: the cutout drawn contain-fit in the figure's box, as the page shows it
  function projectFlat(r) {
    const { n, X, Y, SX, SY } = sil;
    const sc = Math.min(r.w / sil.im.naturalWidth, r.h / sil.im.naturalHeight) * (sil.im.naturalHeight / PORTRAIT.height);
    const ox = r.x + r.w / 2, oy = r.y + r.h / 2;
    for (let i = 0; i < n; i++) { SX[i] = ox + X[i] * sc; SY[i] = oy - Y[i] * sc; }
    return sc * sil.unit;
  }

  /* ---- type */
  const fx = document.createElement('canvas').getContext('2d');
  function setFont(c, w, size = w.size) {
    c.font = `${w.weight} ${size}px "Mona Sans", "Arial Narrow", Arial, sans-serif`;
    if ('fontStretch' in c) c.fontStretch = w.stretch;
    if ('letterSpacing' in c) c.letterSpacing = `${(w.track * size).toFixed(2)}px`;
    if ('fontKerning' in c) c.fontKerning = 'normal';
  }
  function metrics(w, size = w.size) {
    setFont(fx, w, size);
    const m = fx.measureText(w.text);
    // per-letter pen positions with kerning: x_i = width(text[0..i]) - width(text[i])
    const xs = [];
    for (let i = 0; i < w.text.length; i++) xs.push(fx.measureText(w.text.slice(0, i + 1)).width - fx.measureText(w.text[i]).width);
    return {
      left: m.actualBoundingBoxLeft, right: m.actualBoundingBoxRight, asc: m.actualBoundingBoxAscent, desc: m.actualBoundingBoxDescent,
      cap: fx.measureText('H').actualBoundingBoxAscent, xh: fx.measureText('x').actualBoundingBoxAscent, xs,
    };
  }
  const words = {
    hello: { text: 'Hello', stretch: 'condensed', weight: 800, track: -0.012 },
    again: { text: 'again.', stretch: 'expanded', weight: 300, track: -0.03 },
  };
  for (const w of Object.values(words)) w.u = metrics(w, 100); // per 100 px

  /* ---- layout: figure rect, word boxes, hint, mask raster. Runs on resize and refresh only. */
  const L = { ready: false };
  const M = { c: null, x: null, img: null, a: null, b: null };
  function layout() {
    const sr = stage.getBoundingClientRect();
    const vw = sr.width, vh = sr.height;
    if (vw < 10 || vh < 10) return false;
    L.vw = vw; L.vh = vh;
    const m = parseFloat(getComputedStyle(stage).paddingLeft) || 32;
    const navH = parseFloat(cssVar('--nav-h', '64')) || 64;
    const bp = vw >= 1000 ? 'd' : vw >= 600 ? 't' : 'm';
    const H = words.hello, A = words.again;
    const innerW = vw - 2 * m;
    const heap = parseFloat(cssVar('--heap-clear', '120')) || 120;
    const aspect = sil.im.naturalWidth / sil.im.naturalHeight;
    const headFrac = (sil.chin - 0.155) / 0.845; // head share of the form's height (crown at 15.5% of the png)
    let fh, fy, capTop;
    if (bp === 'd') {
      // portrait low and large, shoulders running off the bottom; the masthead above, his head into it
      fh = vh * 0.86;
      fy = vh * 0.27;
      capTop = Math.max(navH + 52, vh * 0.12); // clear of the nav's fade (112 px)
    } else {
      // stacked: the masthead at full measure, the head pushed up into its lower third
      H.size = (innerW / (H.u.left + H.u.right)) * 100;
      const cap = (H.u.cap * H.size) / 100;
      capTop = Math.max(navH + 20, 118); // clear of the nav's fade (112 px)
      fh = Math.min(vh * (bp === 'm' ? 0.64 : 0.6), (vw - 2 * m) / aspect / 0.92);
      const headTop = capTop + cap - 0.3 * headFrac * 0.845 * fh * 1.08;
      fy = headTop - 0.0775 * fh;
    }
    const fw = fh * aspect;
    let px, ax0, ax1, ay0, ay1;
    // stacked: place, project, then nudge the figure so the masthead's cap line lands on capTop
    for (let pass = 0; pass < 3; pass++) {
      sec.el.style.setProperty('--ed-fx', `${((vw - fw) / 2).toFixed(1)}px`);
      sec.el.style.setProperty('--ed-fy', `${fy.toFixed(1)}px`);
      sec.el.style.setProperty('--ed-fh', `${fh.toFixed(1)}px`);
      sec.el.classList.add('ed-placed');
      // layout offsets, not rects: free of any transform the page puts on the figure
      L.fig = { x: fig.offsetLeft + (box === fig ? 0 : box.offsetLeft), y: fig.offsetTop + (box === fig ? 0 : box.offsetTop), w: box.offsetWidth, h: box.offsetHeight };
      L.stageX = sr.left; L.stageY = sr.top;
      // the head at rest, exactly where the engine will put it for this rect
      const fv = { x: sr.left + L.fig.x, y: sr.top + L.fig.y, w: L.fig.w, h: L.fig.h };
      if (eng()) { const p = restPose(fv); projectWith(p.F, p.C); px = sil.unit * p.F.s / PORTRAIT.dolly; }
      else px = projectFlat(fv);
      let hx0 = 1e9, hx1 = -1e9, hy0 = 1e9, hy1 = -1e9;
      ax0 = 1e9; ax1 = -1e9; ay0 = 1e9; ay1 = -1e9;
      const { n, SX, SY, V } = sil;
      for (let i = 0; i < n; i++) {
        const x = SX[i] - sr.left, y = SY[i] - sr.top;
        if (x < ax0) ax0 = x; if (x > ax1) ax1 = x; if (y < ay0) ay0 = y; if (y > ay1) ay1 = y;
        if (V[i] > sil.chin) continue;
        if (x < hx0) hx0 = x; if (x > hx1) hx1 = x; if (y < hy0) hy0 = y; if (y > hy1) hy1 = y;
      }
      L.head = { x: hx0, y: hy0, w: hx1 - hx0, h: hy1 - hy0 };
      if (bp === 'd') break;
      const miss = L.head.y + L.head.h * 0.3 - (H.u.cap * H.size) / 100 - capTop;
      if (Math.abs(miss) < 1.5) break;
      fy -= miss;
    }
    L.all = { x: ax0, y: ay0, w: ax1 - ax0, h: ay1 - ay0 };

    // Hello: its baseline a third of the way down his head, so the crown and brow stand in front of it
    const base = L.head.y + L.head.h * 0.3;
    if (bp === 'd') {
      const byCap = ((base - capTop) / H.u.cap) * 100;
      const byW = (innerW / (H.u.left + H.u.right)) * 100;
      H.size = Math.min(byCap, byW);
    }
    H.m = metrics(H);
    H.x = vw / 2 - (H.m.right - H.m.left) / 2;
    H.base = base;
    // again.: the second line, wide and light, in front of his chest. Desktop: right-aligned to the
    // masthead's last letter, near the bottom; stacked: full measure on his chest
    const chin = L.head.y + L.head.h;
    const bottom = vh - (bp === 'd' ? m + 6 : Math.max(m, vh - (L.fig.y + L.fig.h) + 4));
    const hInk = H.m.left + H.m.right;
    // stacked: the Chapters pile sits in the bottom-right corner, so the line stops short of it
    const pileW = (vw < 600 ? 56 : 72) + 10;
    const maxW = bp === 'd' ? Math.min(hInk * 0.84, innerW - 2 * heap) : innerW - pileW;
    const byW = (maxW / (A.u.left + A.u.right)) * 100;
    const byH = ((bottom - chin - 24) / (A.u.xh + A.u.desc)) * 100;
    A.size = Math.max(24, Math.min(byW, byH));
    A.m = metrics(A);
    A.x = bp === 'd' ? H.x + H.m.right - A.m.right : m + A.m.left; // stacked: set flush left
    A.base = bottom - A.m.desc;
    for (const w of [H, A]) {
      w.top = w.base - w.m.asc - 6;
      w.bottom = w.base + w.m.desc + 6;
      w.left = w.x - w.m.left - 10;
      w.right = w.x + w.m.right + 10;
      w.rise = (w.text === w.text.toLowerCase() ? w.m.xh : w.m.cap) * 0.92;
    }
    // the hint: a small caption under the masthead's first letter (desktop), under the poster (stacked)
    if (hint) {
      const hx = bp === 'd' ? H.x - H.m.left : m;
      const hy = bp === 'd' ? H.base + Math.max(16, H.m.cap * 0.07) : Math.min(vh - m - 24, L.fig.y + L.fig.h + 14);
      sec.el.style.setProperty('--ed-hx', `${hx.toFixed(1)}px`);
      sec.el.style.setProperty('--ed-hy', `${hy.toFixed(1)}px`);
    }

    // backing store: dpr up to 2, kept modest on big screens
    L.dpr = Math.min(Math.min(2, window.devicePixelRatio || 1), Math.sqrt(4.2e6 / Math.max(1, vw * vh)));
    const bw = Math.round(vw * L.dpr), bh = Math.round(vh * L.dpr);
    for (const l of [back, front]) if (l.c.width !== bw || l.c.height !== bh) { l.c.width = bw; l.c.height = bh; }
    // mask raster: the silhouette's box with room for the turn, about one mask px per sample
    const padX = L.all.w * 0.32, padY = L.all.h * 0.06;
    L.mr = { x: Math.floor(ax0 - padX), y: Math.floor(ay0 - padY), w: Math.ceil(L.all.w + 2 * padX), h: Math.ceil(L.all.h + 2 * padY) };
    // about 1.6 mask px per sample, at most one per css px and about 320k in all (phones)
    L.ms = Math.min(1.6 / Math.max(0.3, px), 1, Math.sqrt(3.2e5 / Math.max(1, L.mr.w * L.mr.h)));
    const mw = Math.max(8, Math.round(L.mr.w * L.ms)), mh = Math.max(8, Math.round(L.mr.h * L.ms));
    if (!M.c || M.c.width !== mw || M.c.height !== mh) {
      M.c = M.c || document.createElement('canvas');
      M.c.width = mw; M.c.height = mh;
      M.x = M.c.getContext('2d');
      M.img = M.x.createImageData(mw, mh);
      M.a = new Uint8Array(mw * mh);
      M.b = new Uint8Array(mw * mh);
    }
    L.ready = true;
    L.full = true;
    L.key = '';
    return true;
  }

  /* ---- mask: splat the projected samples (4x4 at about 1.6 mask px per sample: no gaps, about a
     css pixel of air round him) */
  function rasterMask() {
    const { n, SX, SY } = sil;
    const mw = M.c.width, mh = M.c.height, ms = L.ms;
    const a = M.a, b = M.b, data = M.img.data;
    a.fill(0);
    const ox = L.stageX + L.mr.x, oy = L.stageY + L.mr.y;
    for (let i = 0; i < n; i++) {
      const x = ((SX[i] - ox) * ms) | 0, y = ((SY[i] - oy) * ms) | 0;
      if (x < 2 || y < 2 || x >= mw - 3 || y >= mh - 3) continue;
      let r = (y - 1) * mw + x - 1;
      a[r] = 255; a[r + 1] = 255; a[r + 2] = 255; a[r + 3] = 255; r += mw;
      a[r] = 255; a[r + 1] = 255; a[r + 2] = 255; a[r + 3] = 255; r += mw;
      a[r] = 255; a[r + 1] = 255; a[r + 2] = 255; a[r + 3] = 255; r += mw;
      a[r] = 255; a[r + 1] = 255; a[r + 2] = 255; a[r + 3] = 255;
    }
    // [1 2 1] blur both ways: the blocky splat edge becomes an antialiased one
    for (let y = 0; y < mh; y++) {
      const row = y * mw;
      for (let x = 1; x < mw - 1; x++) { const i = row + x; b[i] = (a[i - 1] + 2 * a[i] + a[i + 1]) >> 2; }
    }
    for (let y = 1; y < mh - 1; y++) {
      const row = y * mw;
      for (let x = 0; x < mw; x++) { const i = row + x; data[i * 4 + 3] = (b[i - mw] + 2 * b[i] + b[i + mw]) >> 2; }
    }
    M.x.putImageData(M.img, 0, 0);
  }

  /* ---- drawing */
  const ink = cssVar('--ink', '#EEF0EC');
  const STAGGER = 70, DUR = 1000, A_DELAY = 380;
  const ENTRY = A_DELAY + (words.again.text.length - 1) * STAGGER + DUR + 40;
  function drawWord(ctx, w, p, delay) {
    setFont(ctx, w);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    ctx.save();
    ctx.beginPath();
    ctx.rect(w.left, w.top, w.right - w.left, w.bottom - w.top);
    ctx.clip();
    const xs = w.m.xs;
    for (let i = 0; i < w.text.length; i++) {
      const t = clamp((p - delay - i * STAGGER) / DUR);
      if (t <= 0) continue;
      const e = easeOut(t);
      ctx.globalAlpha = clamp(t * 2.2);
      ctx.fillText(w.text[i], w.x + xs[i], w.base + (1 - e) * w.rise);
    }
    ctx.restore();
  }
  // back layer: the masthead, then the cut. clipR: a stage rect to redraw, or null for all of it
  function drawBack(p, clipR) {
    const ctx = back.x;
    ctx.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
    ctx.save();
    if (clipR) { ctx.beginPath(); ctx.rect(clipR.x, clipR.y, clipR.w, clipR.h); ctx.clip(); ctx.clearRect(clipR.x, clipR.y, clipR.w, clipR.h); }
    else ctx.clearRect(0, 0, L.vw, L.vh);
    ctx.fillStyle = ink;
    ctx.textBaseline = 'alphabetic';
    drawWord(ctx, words.hello, p, 0);
    // the cut fades in with the form: nothing until the hold has started and the grains have had
    // half a second to land, then 900 ms in. A feathered edge, so the 360 px cutout never stair-steps
    ctx.globalAlpha = Math.min(clamp((p - 120) / 420), cutA);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
    if (ctx.globalAlpha > 0) {
      if ('filter' in ctx) ctx.filter = 'blur(3px)';
      ctx.drawImage(M.c, L.mr.x, L.mr.y, M.c.width / L.ms, M.c.height / L.ms);
      if ('filter' in ctx) ctx.filter = 'none';
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    if (EDBUG) {
      ctx.globalAlpha = 0.6; ctx.strokeStyle = '#0f0'; ctx.lineWidth = 1;
      ctx.strokeRect(L.head.x, L.head.y, L.head.w, L.head.h);
      ctx.strokeStyle = '#f0f'; ctx.strokeRect(L.mr.x, L.mr.y, L.mr.w, L.mr.h);
      ctx.globalAlpha = 0.3; ctx.drawImage(M.c, L.mr.x, L.mr.y, M.c.width / L.ms, M.c.height / L.ms);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }
  // front layer: the second line, only redrawn while it enters
  function drawFront(p) {
    const ctx = front.x;
    ctx.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
    ctx.clearRect(0, 0, L.vw, L.vh);
    ctx.fillStyle = ink;
    ctx.textBaseline = 'alphabetic';
    drawWord(ctx, words.again, p, A_DELAY);
  }

  /* ---- state: in on arrival, out on departure, a loop only while the chapter is near */
  let raf = 0, shown = false, t0 = 0, entering = false, dirty = true;
  // the cut's strength: 0 until the portrait hold starts, then in over 900 ms after a 500 ms beat
  let arriveT = -1, cutA = 0, cutClock = 0;
  const smooth = (t) => t * t * (3 - 2 * t);
  const DONE = 1e9;
  const isNear = (st) => !!st && (st.kind === 'hold' ? st.sec === sec : st.from === sec || st.to === sec);
  function wantShown(st) {
    if (S.mode === 'nowebgl') return true;
    if (!st) return false;
    if (st.kind === 'hold') return st.sec === sec;
    if (st.to === sec) return st.t > 0.82;
    if (st.from === sec) return st.t < 0.06;
    return false;
  }
  function liveKey(g) {
    if (!g) return `flat|${L.stageX.toFixed(1)}|${L.stageY.toFixed(1)}`;
    const { st, f } = g;
    const turn = st.phases && st.phases.portrait && st.phases.portrait.turn != null ? st.phases.portrait.turn : 0.5;
    const yaw = -18 + 36 * turn + (st.reduced ? 0 : (Math.sin((st.time || 0) * 0.33) * 0.12) / DEG);
    const c = st.cam, pr = st.par || { yaw: { x: 0 }, pitch: { x: 0 } };
    const q = (v, k) => Math.round(v / k);
    // coarse on purpose: the idle breath and the pointer parallax only redraw the cut every half degree
    return `${q(yaw, 0.5)}|${q(c.yaw.x + pr.yaw.x, 0.15)}|${q(c.pitch.x + pr.pitch.x, 0.15)}|${q(c.dolly.x, 0.001)}|${q(c.truck.x, 0.5)}|${q(f.offset.x, 0.5)}|${q(f.offset.y, 0.5)}|${q(f.scale, 0.0005)}|${L.stageX | 0}|${L.stageY | 0}`;
  }
  let lastScroll = performance.now();
  // idle: nothing moved for a few frames, so the loop drops to a slow poll (the breath is slow)
  let idle = 0, idleT = 0, hideAt = 0, freed = false;
  const later = () => { idleT = 0; if (!raf) raf = requestAnimationFrame(frame); };
  // far from the portrait: give the two full-stage backing stores back (layout() rebuilds them)
  function free() {
    freed = true; L.ready = false;
    for (const l of [back, front]) { l.c.width = 0; l.c.height = 0; }
  }
  function frame() {
    raf = 0;
    const st = S.st;
    const near = isNear(st) || S.mode === 'nowebgl';
    if (!near) {
      arriveT = -1; cutA = 0;
      if (shown) hide();
      if (!freed && !shown && performance.now() - hideAt > 450) free();
      // main.js eases its scroll state, so it trails the scroll event: keep polling for a moment
      if (performance.now() - lastScroll < 2500) raf = requestAnimationFrame(frame);
      return;
    }
    if (!L.ready || dirty) { dirty = false; freed = false; if (!layout()) { raf = requestAnimationFrame(frame); return; } }
    const want = wantShown(st);
    if (want && !shown) show();
    else if (!want && shown) hide();
    if (shown) {
      const g = eng();
      // the stage moves with its pin: follow it through the figure's live anchor (no layout read)
      if (g && g.st.anchors && g.st.anchors.portrait) { const a = g.st.anchors.portrait; L.stageX = a.x - L.fig.x; L.stageY = a.y - L.fig.y; }
      const p = reduced ? DONE : performance.now() - t0;
      // the cut waits for the head: with the engine, until the morph into the portrait has finished
      // (engine time, so a slow device waits as long as its grains take), then 300 ms for the
      // staggered grains to land and 900 ms in; without it, 500 ms after the hold starts
      const inHold = !!st && st.kind === 'hold' && st.sec === sec;
      const leaving = !!st && st.kind === 'trans' && st.from === sec;
      let clock = performance.now() / 1000, formed = inHold;
      if (g) {
        const e = g.st;
        const w = e.slotA === 'portrait' && e.slotB === 'portrait' ? 1 : e.slotB === 'portrait' ? e.t : e.slotA === 'portrait' ? 1 - e.t : 0;
        clock = e.time || clock; formed = inHold && w >= 0.999;
      } else if (html.classList.contains('grains-on')) formed = false; // the portrait form isn't baked yet
      if (formed && arriveT < 0) arriveT = clock + (g ? 0.6 : 0.5);
      else if (!formed && !leaving) arriveT = -1;
      const cutWas = cutA;
      const cutT = reduced || S.mode === 'nowebgl' ? 1 : arriveT < 0 ? (leaving ? cutA : 0) : smooth(clamp((clock - arriveT) / 0.9));
      // in at the eased rate; out (the head leaving mid-hold) over about 400 ms, never a snap
      const cdt = Math.max(0, Math.min(0.1, clock - (cutClock || clock)));
      cutClock = clock;
      cutA = cutT >= cutA ? cutT : Math.max(cutT, cutA - cdt * 2.5);
      const animating = p < ENTRY || cutA !== cutWas;
      const k = liveKey(g);
      const moved = k !== L.key;
      if (moved) {
        L.key = k;
        if (g) { const lp = livePose(g); projectWith(lp.F, lp.C); }
        else projectFlat({ x: L.stageX + L.fig.x, y: L.stageY + L.fig.y, w: L.fig.w, h: L.fig.h });
        rasterMask();
      }
      const busy = animating || entering || L.full;
      if (busy) { drawBack(p, null); drawFront(p); entering = animating; L.full = false; }
      else if (moved) drawBack(DONE, L.mr);
      idle = busy || moved ? 0 : idle + 1;
    } else idle++;
    // reduced motion: nothing moves once drawn, so only poll while the scroll state settles
    if (reduced && performance.now() - lastScroll > 2500) return;
    // at rest the cut only has the slow breath to follow: poll every 120 ms, not every frame
    // (a scroll or a pointer move brings the full-rate loop straight back)
    if (idle >= 8 && performance.now() - lastScroll > 600) { if (!idleT) idleT = setTimeout(later, 120); return; }
    raf = requestAnimationFrame(frame);
  }
  function show() {
    shown = true; entering = true; L.key = '';
    t0 = performance.now();
    for (const w of wraps) { w.classList.add('is-in'); w.classList.remove('is-out'); }
  }
  function hide() {
    shown = false; hideAt = performance.now();
    for (const w of wraps) { w.classList.remove('is-in'); w.classList.add('is-out'); }
  }
  const kick = () => { lastScroll = performance.now(); if (!raf) raf = requestAnimationFrame(frame); };
  if (EDBUG) window.__ed = { L, M, words, sil, eng, get shown() { return shown; } };
  addEventListener('scroll', kick, { passive: true });
  // the pointer parallax moves the head: wake the loop, but only while the poster is up
  addEventListener('pointermove', () => { if (shown && !raf) { idle = 0; raf = requestAnimationFrame(frame); } }, { passive: true });
  addEventListener('resize', () => { dirty = true; kick(); }, { passive: true });
  if (window.ScrollTrigger) window.ScrollTrigger.addEventListener('refresh', () => { dirty = true; kick(); });
  if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', () => { for (const w of Object.values(words)) w.u = metrics(w, 100); dirty = true; kick(); });
  kick();
}

/* ------------------------------------------------------------------ 2. poster data strips */
// Rows of facts that are already on the page, plus two measured ones (figure number, pixel size).
const STRIPS = [
  {
    sel: '#field .photo-ranchi', kind: 'under',
    rows: [['Team', 'Six, in Rasabeda village'], ['Project', 'Jaldharini, a ₹4,100 water wheel']],
  },
  {
    // under the IIT Delhi story in the right-hand column (it used to float beside the photo, cut off
    // from both the text and the caption)
    sel: '#field .photo-iit', kind: 'side', into: '#field .entry-iit',
    rows: [['Project', 'Emission controller'], ['Raised', 'Roughly ₹70,000', 'num']],
  },
];
function strips(site) {
  const figs = [...document.querySelectorAll('main figure')];
  const made = [];
  for (const def of STRIPS) {
    const fig = document.querySelector(def.sel);
    if (!fig) continue;
    const img = fig.querySelector('.photo-box img:not(.ht)') || fig.querySelector('img');
    const el = document.createElement('dl');
    el.className = `ed-strip ed-strip-${def.kind}`;
    el.setAttribute('aria-label', 'Photo details');
    def.rows.forEach(([k, v, num], i) => {
      const row = document.createElement('div');
      row.className = 'ed-row';
      row.style.setProperty('--k', String(i));
      const dt = document.createElement('dt');
      dt.textContent = k;
      const dd = document.createElement('dd');
      if (num || v[0] === '#') dd.className = 'ed-num';
      if (v === '#fig') dd.textContent = `${figs.indexOf(fig) + 1} of ${figs.length}`;
      else if (v === '#px') {
        const put = () => { if (img && img.naturalWidth) dd.textContent = `${img.naturalWidth} \u00d7 ${img.naturalHeight}`; };
        put();
        if (img && !img.naturalWidth) { img.addEventListener('load', put, { once: true }); row.classList.add('ed-wait'); img.addEventListener('load', () => row.classList.remove('ed-wait'), { once: true }); }
      } else dd.textContent = v;
      row.append(dt, dd);
      el.appendChild(row);
    });
    const cap = fig.querySelector('figcaption');
    const into = def.into && document.querySelector(def.into);
    if (def.kind === 'under' && cap) cap.after(el);
    else if (into) { into.appendChild(el); el.classList.add('ed-strip-entry'); }
    else fig.appendChild(el);
    fig.classList.add('ed-has-strip', `ed-has-${def.kind}`);
    made.push({ fig, el, def });
  }
  // the side strip lives in the gap right of a tall photo: measure the gap on resize only
  const fit = () => {
    for (const s of made) {
      if (s.def.kind !== 'side') continue;
      const stage = s.fig.closest('.stage');
      const box = s.fig.querySelector('.photo-box') || s.fig;
      const next = stage && stage.querySelector('.entry-iit, .entry-bits, .fd-head');
      if (!stage || !next) continue;
      const b = box.getBoundingClientRect(), n = next.getBoundingClientRect();
      const gap = n.left - b.right;
      s.fig.style.setProperty('--ed-gap', `${Math.max(0, gap - 56).toFixed(0)}px`);
      s.fig.classList.toggle('ed-side-off', gap < 200);
    }
  };
  if (made.some((s) => s.def.kind === 'side' && !s.def.into)) {
    let t = 0;
    const later = () => { clearTimeout(t); t = setTimeout(fit, 120); };
    addEventListener('resize', later, { passive: true });
    if (window.ScrollTrigger) window.ScrollTrigger.addEventListener('refresh', later);
    later();
  }
}
