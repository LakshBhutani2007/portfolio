// Vision (round 4): the IIT Delhi film in the field chapter is shown as live ASCII until you look
// at it (hover, tap, keyboard focus, Play or Sound on). Then the glyphs wipe away cell by cell from
// where you came in, and a blob tracker runs over the real footage: connected components of the
// brightest pixels, matched frame to frame, boxes with measured position and size.
// films.js still owns the video, its buttons and its tap toggle; this module only reads the video
// (play/pause/volume events, the frame's is-open class) and draws two canvases under .film-ui.
// If anything here throws, the canvases are removed and the film is exactly as before.

const RAMP = [' ', '.', '·', ':', '-', '~', '=', '+', '*', 'x', 'o', '%', '#', 'L', '&', '@'];
const NG = RAMP.length;
const BAND = 0.045; // width of the front during a wipe, in threshold units
const TRK_W = 192; // tracker resolution (height follows the video's aspect)
// dev: ?vzslow=8 runs the wipe 8x slower so it can be checked in screenshots
const SLOW = Math.max(1, Math.min(20, +new URLSearchParams(location.search).get('vzslow') || 1));

export async function init(site) {
  const fig = document.querySelector('.film-teardown[data-film]');
  const frame = fig && fig.querySelector('.film-frame');
  const video = frame && frame.querySelector('video');
  if (!video) return;
  const S = (site && site.S) || {};
  const reduced = !!(site && site.reduced);

  const root = getComputedStyle(document.documentElement);
  const tok = (n, f) => root.getPropertyValue(n).trim() || f;
  const C = {
    night: tok('--night', '#060705'), ink: tok('--ink', '#EEF0EC'), ink2: tok('--ink-2', '#AEB1A6'),
    ink3: tok('--ink-3', '#7A7D72'), sodium: tok('--sodium', '#F2A04F'),
  };
  try { await document.fonts.load('600 12px "Mona Sans"'); } catch (e) { /* draw with whatever is there */ }

  // ---------------------------------------------------------------- DOM
  const ui = frame.querySelector('.film-ui');
  const ascii = document.createElement('canvas');
  ascii.className = 'vz-ascii';
  const hud = document.createElement('canvas');
  hud.className = 'vz-hud';
  for (const c of [ascii, hud]) { c.setAttribute('aria-hidden', 'true'); frame.insertBefore(c, ui); }
  frame.classList.add('vz');
  const actx = ascii.getContext('2d');
  const hctx = hud.getContext('2d');
  // video frames are scaled down on a GPU canvas first, then the tiny result is copied into a
  // CPU canvas for reading, so only a few thousand pixels ever come back from the GPU
  const samp = document.createElement('canvas');
  const sctx = samp.getContext('2d', { willReadFrequently: true });
  const sstg = document.createElement('canvas');
  const sgx = sstg.getContext('2d');
  const trk = document.createElement('canvas');
  const tctx = trk.getContext('2d', { willReadFrequently: true });
  const tstg = document.createElement('canvas');
  const tgx = tstg.getContext('2d');
  const atlas = document.createElement('canvas');
  const gctx = atlas.getContext('2d');

  const poster = new Image();
  const posterSrc = video.getAttribute('poster');
  if (posterSrc) { poster.onload = () => { dirty = true; kick(); }; poster.src = posterSrc; }

  // ---------------------------------------------------------------- layout
  let cssW = 0, cssH = 0, dpr = 1, W = 0, H = 0, phone = false;
  let cols = 0, rows = 0, cw = 0, ch = 0, gx = 0, gy = 0, SUB = 2;
  let val = new Float32Array(0), gi = new Uint8Array(0), tier = new Uint8Array(0), noise = new Float32Array(0), th = new Float32Array(0);
  const hist = new Uint32Array(256);

  function layout(w, h) {
    if (!w || !h) return false;
    if (Math.abs(w - cssW) < 0.5 && Math.abs(h - cssH) < 0.5 && W) return false;
    cssW = w; cssH = h;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    phone = cssW < 600 || S.bp === 'm';
    W = Math.round(cssW * dpr); H = Math.round(cssH * dpr);
    for (const c of [ascii, hud]) { c.width = W; c.height = H; }
    const cap = phone ? 56 : 96;
    // finer cells where the screen is sharp enough to hold them
    const cell = dpr >= 1.5 ? (phone ? 5.6 : 5.2) : 6.4;
    cols = Math.max(24, Math.min(cap, Math.round(cssW / cell)));
    cw = Math.max(4, Math.floor(W / cols));
    ch = Math.round(cw / 0.58);
    rows = Math.max(8, Math.floor(H / ch));
    gx = Math.floor((W - cols * cw) / 2); gy = Math.floor((H - rows * ch) / 2);
    const n = cols * rows;
    val = new Float32Array(n); gi = new Uint8Array(n); tier = new Uint8Array(n); th = new Float32Array(n);
    noise = new Float32Array(n);
    let seed = 1234567;
    for (let i = 0; i < n; i++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; noise[i] = seed / 0x7fffffff; }
    // phones and tablets read one sample per cell (a quarter of the pixels), desktop reads 2x2
    SUB = S.bp === 'd' ? 2 : 1;
    samp.width = sstg.width = cols * SUB; samp.height = sstg.height = rows * SUB;
    buildAtlas();
    hudFont();
    return true;
  }

  // glyph sprites: one row per colour tier (ink-3, ink-2, ink, sodium), drawn once per resize
  function buildAtlas() {
    atlas.width = cw * NG; atlas.height = ch * 4;
    gctx.clearRect(0, 0, atlas.width, atlas.height);
    gctx.textAlign = 'center'; gctx.textBaseline = 'middle';
    gctx.font = `600 ${Math.round(ch * 0.86)}px "Mona Sans", sans-serif`;
    [C.ink3, C.ink2, C.ink, C.sodium].forEach((col, t) => {
      gctx.fillStyle = col;
      for (let g = 1; g < NG; g++) gctx.fillText(RAMP[g], g * cw + cw / 2, t * ch + ch / 2 + ch * 0.04);
    });
  }

  // ---------------------------------------------------------------- sources
  const hasFrame = () => video.readyState >= 2 && video.videoWidth > 0;
  function source() {
    if (hasFrame()) return { el: video, w: video.videoWidth, h: video.videoHeight };
    if (poster.complete && poster.naturalWidth) return { el: poster, w: poster.naturalWidth, h: poster.naturalHeight };
    return null;
  }
  // the source rectangle that object-fit: cover puts under the glyph grid
  function coverRect(src) {
    const sc = Math.max(cssW / src.w, cssH / src.h);
    const ox = (cssW - src.w * sc) / 2, oy = (cssH - src.h * sc) / 2;
    let sx = (gx / dpr - ox) / sc, sy = (gy / dpr - oy) / sc;
    let sw = (cols * cw / dpr) / sc, sh = (rows * ch / dpr) / sc;
    sx = Math.max(0, sx); sy = Math.max(0, sy);
    sw = Math.min(src.w - sx, sw); sh = Math.min(src.h - sy, sh);
    return [sx, sy, sw, sh];
  }

  // ---------------------------------------------------------------- ASCII sampling
  let lo = -1, hi = -1;
  function sampleAscii(src) {
    const r = coverRect(src);
    sgx.imageSmoothingEnabled = true; sgx.imageSmoothingQuality = 'high';
    sgx.drawImage(src.el, r[0], r[1], r[2], r[3], 0, 0, sstg.width, sstg.height);
    sctx.clearRect(0, 0, samp.width, samp.height);
    sctx.drawImage(sstg, 0, 0);
    const d = sctx.getImageData(0, 0, samp.width, samp.height).data;
    const sw = samp.width;
    hist.fill(0);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        // 2x2 sub-samples per cell; part max, part mean, so thin wireframe lines survive
        let v;
        if (SUB === 1) { const p = (y * sw + x) * 4; v = (d[p] * 54 + d[p + 1] * 183 + d[p + 2] * 19) >> 8; }
        else {
          let mx = 0, sum = 0;
          for (let k = 0; k < 4; k++) {
            const p = (((y * 2 + (k >> 1)) * sw) + x * 2 + (k & 1)) * 4;
            const l = (d[p] * 54 + d[p + 1] * 183 + d[p + 2] * 19) >> 8;
            if (l > mx) mx = l; sum += l;
          }
          v = 0.55 * mx + 0.45 * (sum / 4);
        }
        val[y * cols + x] = v;
        hist[v | 0]++;
      }
    }
    // levels from this frame, eased so the picture does not pump
    const n = cols * rows;
    let acc = 0, p50 = 0, p99 = 255;
    for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= n * 0.62) { p50 = i; break; } }
    acc = 0;
    let pSod = 256;
    for (let i = 255; i >= 0; i--) {
      acc += hist[i];
      if (pSod > 255 && acc >= n * 0.003) pSod = i;
      if (acc >= n * 0.008) { p99 = i; break; }
    }
    if (lo < 0) { lo = p50; hi = p99; } else { lo += (p50 - lo) * 0.2; hi += (p99 - hi) * 0.2; }
    const span = Math.max(28, hi - lo);
    for (let i = 0; i < n; i++) {
      let v = (val[i] - lo - 5) / span;
      v = v <= 0 ? 0 : v >= 1 ? 1 : Math.pow(v, 0.8);
      const g = v < 0.05 ? 0 : Math.min(NG - 1, 1 + ((v * (NG - 1)) | 0));
      gi[i] = g;
      // a little sodium: only the brightest few cells of the frame
      tier[i] = v >= 0.9 && val[i] >= pSod ? 3 : g >= 9 ? 2 : g >= 4 ? 1 : 0;
    }
  }

  // ---------------------------------------------------------------- wipe state
  // q runs 0 -> 1 + BAND. 'in' (to the real film): cells with th < q - BAND are gone, the band is a
  // sodium front. 'out' (back to ASCII): cells with th < q - BAND are glyphs again.
  let mode = 'ascii'; // 'ascii' | 'real' | 'in' | 'out'
  let q = 0, origin = { x: 0.5, y: 0.5 };
  function fieldFrom(ox, oy) {
    const px = ox * W, py = oy * H;
    const md = Math.max(Math.hypot(px, py), Math.hypot(W - px, py), Math.hypot(px, H - py), Math.hypot(W - px, H - py)) || 1;
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      const d = Math.hypot(gx + (x + 0.5) * cw - px, gy + (y + 0.5) * ch - py) / md;
      th[i] = 0.95 * d + 0.05 * noise[i];
    }
  }
  function settle(m) {
    mode = m; q = 0;
    if (m === 'real') { actx.clearRect(0, 0, W, H); ascii.classList.add('is-off'); }
    else { ascii.classList.remove('is-off'); dirty = true; }
  }
  function goReal(on) {
    if (reduced) { if ((on ? 'real' : 'ascii') !== mode) settle(on ? 'real' : 'ascii'); return; }
    if (on && (mode === 'real' || mode === 'in')) return;
    if (!on && (mode === 'ascii' || mode === 'out')) return;
    if (mode === 'in' || mode === 'out') {
      // reversed mid-wipe: run the same front back toward where it started
      for (let i = 0; i < th.length; i++) th[i] = 1 - th[i];
      q = Math.max(0, Math.min(1 + BAND, 1 + 2 * BAND - q));
    } else {
      fieldFrom(origin.x, origin.y);
      q = 0;
    }
    mode = on ? 'in' : 'out';
    ascii.classList.remove('is-off');
  }

  // ---------------------------------------------------------------- ASCII drawing
  function drawAscii() {
    const ctx = actx;
    const n = cols * rows;
    if (mode === 'ascii') {
      ctx.fillStyle = C.night; ctx.fillRect(0, 0, W, H);
      for (let i = 0; i < n; i++) {
        const g = gi[i]; if (!g) continue;
        const x = gx + (i % cols) * cw, y = gy + ((i / cols) | 0) * ch;
        ctx.drawImage(atlas, g * cw, tier[i] * ch, cw, ch, x, y, cw, ch);
      }
      corners(ctx);
      return;
    }
    // mid-wipe: night only under the cells that still hold a glyph
    ctx.clearRect(0, 0, W, H);
    const inn = mode === 'in';
    const cut = q - BAND;
    ctx.fillStyle = C.night;
    for (let y = 0; y < rows; y++) {
      let run = -1;
      for (let x = 0; x <= cols; x++) {
        let solid = false;
        if (x < cols) { const t = th[y * cols + x]; solid = inn ? t >= cut : t < q; }
        if (solid && run < 0) run = x;
        else if (!solid && run >= 0) { ctx.fillRect(gx + run * cw, gy + y * ch, (x - run) * cw, ch); run = -1; }
      }
    }
    for (let i = 0; i < n; i++) {
      const t = th[i];
      const glyph = inn ? t >= cut : t < q;
      if (!glyph) continue;
      let g = gi[i], tr = tier[i];
      if (t >= cut) {
        // the front: cells thicken as it passes and burn sodium just before they go (or just
        // after they come back), so the edge reads as a line of type, not a fade
        let f = (q - t) / BAND;
        if (!inn) f = 1 - f;
        const fg = Math.round(4 + f * 11);
        if (fg > g) g = fg;
        tr = f > 0.55 ? 3 : 2;
      } else if (!g) continue;
      const x = gx + (i % cols) * cw, y = gy + ((i / cols) | 0) * ch;
      ctx.drawImage(atlas, g * cw, tr * ch, cw, ch, x, y, cw, ch);
    }
  }
  // viewfinder corners: the same bracket the tracker uses, so the two states read as one instrument
  function corners(ctx) {
    const lw = Math.max(1, Math.round(dpr));
    const L = Math.round(14 * dpr), m = Math.round(8 * dpr);
    ctx.fillStyle = C.ink3;
    bracket(ctx, m, m, W - 2 * m, H - 2 * m, L, lw);
  }
  function bracket(ctx, x, y, w, h, L, lw) {
    x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
    const lx = Math.min(L, w / 2) | 0, ly = Math.min(L, h / 2) | 0;
    ctx.fillRect(x, y, lx, lw); ctx.fillRect(x, y, lw, ly);
    ctx.fillRect(x + w - lx, y, lx, lw); ctx.fillRect(x + w - lw, y, lw, ly);
    ctx.fillRect(x, y + h - lw, lx, lw); ctx.fillRect(x, y + h - ly, lw, ly);
    ctx.fillRect(x + w - lx, y + h - lw, lx, lw); ctx.fillRect(x + w - lw, y + h - ly, lw, ly);
  }

  // ---------------------------------------------------------------- blob tracker
  let TW = TRK_W, TH = 108, TN = TW * TH;
  let lum = new Uint8Array(TN), mask = new Uint8Array(TN), dil = new Uint8Array(TN), lab = new Int32Array(TN), stack = new Int32Array(TN);
  const MAXC = 256;
  const cA = new Float32Array(MAXC), cX0 = new Float32Array(MAXC), cY0 = new Float32Array(MAXC), cX1 = new Float32Array(MAXC), cY1 = new Float32Array(MAXC);
  const det = []; // top detections, reused objects
  for (let i = 0; i < 6; i++) det.push({ a: 0, x0: 0, y0: 0, x1: 0, y1: 0, used: false });
  let nDet = 0;
  const tracks = [];
  let nextId = 1, sodiumId = 0, frameNo = 0, totalFrames = 0, fps = 24, minDt = 1;
  const trkHist = new Uint32Array(256);

  function trackerSize(src) {
    const th2 = Math.max(48, Math.round(TRK_W * src.h / src.w));
    if (th2 === TH && trk.width === TW) return;
    TH = th2; TN = TW * TH;
    trk.width = tstg.width = TW; trk.height = tstg.height = TH;
    lum = new Uint8Array(TN); mask = new Uint8Array(TN); dil = new Uint8Array(TN); lab = new Int32Array(TN); stack = new Int32Array(TN);
  }

  function detect() {
    const src = { el: video, w: video.videoWidth, h: video.videoHeight };
    trackerSize(src);
    tgx.imageSmoothingEnabled = true; tgx.imageSmoothingQuality = 'high';
    tgx.drawImage(video, 0, 0, TW, TH);
    tctx.clearRect(0, 0, TW, TH);
    tctx.drawImage(tstg, 0, 0);
    const d = tctx.getImageData(0, 0, TW, TH).data;
    trkHist.fill(0);
    for (let i = 0, p = 0; i < TN; i++, p += 4) {
      const l = (d[p] * 77 + d[p + 1] * 150 + d[p + 2] * 29) >> 8;
      lum[i] = l; trkHist[l]++;
    }
    let acc = 0, p995 = 255;
    for (let i = 255; i >= 0; i--) { acc += trkHist[i]; if (acc >= TN * 0.005) { p995 = i; break; } }
    const T = Math.min(125, Math.max(60, p995 * 0.9));
    for (let i = 0; i < TN; i++) mask[i] = lum[i] > T ? 1 : 0;
    // 3x3 dilation joins a part's outline into one blob
    dil.fill(0);
    for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
      if (!mask[y * TW + x]) continue;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy; if (yy < 0 || yy >= TH) continue;
        for (let dx = -1; dx <= 1; dx++) { const xx = x + dx; if (xx >= 0 && xx < TW) dil[yy * TW + xx] = 1; }
      }
    }
    // connected components, 8-neighbour flood fill
    lab.fill(0);
    let nc = 0;
    const minA = 30 * TN / (192 * 108);
    for (let s = 0; s < TN; s++) {
      if (!dil[s] || lab[s]) continue;
      const id = nc + 1;
      let sp = 0, area = 0, x0 = TW, y0 = TH, x1 = 0, y1 = 0;
      stack[sp++] = s; lab[s] = id;
      while (sp) {
        const p = stack[--sp];
        const x = p % TW, y = (p / TW) | 0;
        area++;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy; if (yy < 0 || yy >= TH) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx; if (xx < 0 || xx >= TW) continue;
            const qq = yy * TW + xx;
            if (dil[qq] && !lab[qq]) { lab[qq] = id; stack[sp++] = qq; }
          }
        }
      }
      if (area >= minA && nc < MAXC) { cA[nc] = area; cX0[nc] = x0; cY0[nc] = y0; cX1[nc] = x1 + 1; cY1[nc] = y1 + 1; nc++; }
    }
    // keep the six largest
    nDet = 0;
    for (let k = 0; k < det.length; k++) {
      let best = -1, ba = 0;
      for (let c = 0; c < nc; c++) if (cA[c] > ba) { ba = cA[c]; best = c; }
      if (best < 0) break;
      const o = det[nDet++];
      o.a = cA[best]; o.x0 = cX0[best]; o.y0 = cY0[best]; o.x1 = cX1[best]; o.y1 = cY1[best]; o.used = false;
      cA[best] = 0;
    }
  }

  function iou(t, o) {
    const ix = Math.max(0, Math.min(t.x1, o.x1) - Math.max(t.x0, o.x0));
    const iy = Math.max(0, Math.min(t.y1, o.y1) - Math.max(t.y0, o.y0));
    const i = ix * iy, u = (t.x1 - t.x0) * (t.y1 - t.y0) + (o.x1 - o.x0) * (o.y1 - o.y0) - i;
    return u > 0 ? i / u : 0;
  }
  function track() {
    detect();
    for (const t of tracks) t.hit = false;
    // greedy matching: best overlap first; near centres count when boxes barely overlap
    for (;;) {
      let bs = 0, bt = null, bo = null;
      for (const t of tracks) {
        if (t.hit) continue;
        for (let k = 0; k < nDet; k++) {
          const o = det[k]; if (o.used) continue;
          const dc = Math.abs(t.x0 + t.x1 - o.x0 - o.x1) / 2 + Math.abs(t.y0 + t.y1 - o.y0 - o.y1) / 2;
          const s = iou(t, o) + (dc < 8 ? 0.11 - dc * 0.01 : 0);
          if (s > 0.1 && s > bs) { bs = s; bt = t; bo = o; }
        }
      }
      if (!bt) break;
      bt.hit = true; bo.used = true;
      bt.x0 += (bo.x0 - bt.x0) * 0.5; bt.y0 += (bo.y0 - bt.y0) * 0.5;
      bt.x1 += (bo.x1 - bt.x1) * 0.5; bt.y1 += (bo.y1 - bt.y1) * 0.5;
      bt.hits++; bt.miss = 0;
    }
    for (let i = tracks.length - 1; i >= 0; i--) {
      const t = tracks[i];
      if (!t.hit) { t.miss++; if (t.miss >= 6) tracks.splice(i, 1); }
    }
    for (let k = 0; k < nDet; k++) {
      const o = det[k]; if (o.used || tracks.length >= 14) continue;
      tracks.push({ id: nextId++, x0: o.x0, y0: o.y0, x1: o.x1, y1: o.y1, hits: 1, miss: 0, hit: true, a: 0, lock: 0, shown: false, place: 0 });
    }
    for (const t of tracks) {
      const live = t.hits >= 3 && t.miss === 0;
      t.a += ((live ? 1 : 0) - t.a) * (live ? 0.45 : 0.35);
      if (live) t.lock = Math.min(1, t.lock + 1 / 6);
    }
  }

  // ---------------------------------------------------------------- HUD drawing
  let fs = 11, lh = 13;
  const wc = new Map();
  let digitW = 0;
  function hudFont() {
    fs = Math.round((phone ? 10 : 10.5) * dpr); lh = Math.round(fs * 1.22);
    hctx.font = `500 ${fs}px "Mona Sans", sans-serif`;
    hctx.textBaseline = 'top';
    wc.clear();
    digitW = 0;
    for (let i = 0; i < 10; i++) digitW = Math.max(digitW, hctx.measureText(String(i)).width);
  }
  const cwOf = (c) => { let w = wc.get(c); if (w === undefined) { w = hctx.measureText(c).width; wc.set(c, w); } return w; };
  // canvas has no tabular-nums: put each digit in a fixed slot so numbers do not jitter
  function tabW(s) { let w = 0; for (let i = 0; i < s.length; i++) { const c = s[i]; w += c >= '0' && c <= '9' ? digitW : cwOf(c); } return w; }
  function tabText(s, x, y) {
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c >= '0' && c <= '9') { hctx.fillText(c, x + (digitW - cwOf(c)) / 2, y); x += digitW; }
      else { if (c !== ' ') hctx.fillText(c, x, y); x += cwOf(c); }
    }
  }
  const pad2 = (n) => (n < 10 ? '0' + n : String(n));
  const cand = [];
  const spots = [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0]];
  const boxes = [];
  for (let i = 0; i < 6; i++) boxes.push({ x: 0, y: 0, w: 0, h: 0 });
  const placed = [];
  for (let i = 0; i < 6; i++) placed.push({ x: 0, y: 0, w: 0, h: 0 });

  function drawHud() {
    const ctx = hctx;
    ctx.clearRect(0, 0, W, H);
    const vw = video.videoWidth || 1, vh = video.videoHeight || 1;
    const sc = Math.max(cssW / vw, cssH / vh) * dpr;
    const ox = (W - vw * sc) / 2, oy = (H - vh * sc) / 2;
    const kx = vw / TW, ky = vh / TH;
    const lw = Math.max(1, Math.round(dpr));
    const maxB = cssW < 420 ? 3 : 4;

    // the boxes to draw: confirmed tracks, largest first, those already shown get a little hold
    cand.length = 0;
    for (const t of tracks) if (t.hits >= 3 && t.a > 0.02) cand.push(t);
    cand.sort((a, b) => (b.x1 - b.x0) * (b.y1 - b.y0) * (b.shown ? 1.3 : 1) - (a.x1 - a.x0) * (a.y1 - a.y0) * (a.shown ? 1.3 : 1));
    for (const t of tracks) t.shown = false;
    const n = Math.min(maxB, cand.length);
    // one sodium box for the largest blob, with hysteresis so it does not hop between equals
    let big = null, bigA = 0;
    for (let i = 0; i < n; i++) { const t = cand[i], a = (t.x1 - t.x0) * (t.y1 - t.y0); if (a > bigA) { bigA = a; big = t; } }
    let cur = null;
    for (let i = 0; i < n; i++) if (cand[i].id === sodiumId) cur = cand[i];
    if (cur && big && (big.x1 - big.x0) * (big.y1 - big.y0) < 1.25 * (cur.x1 - cur.x0) * (cur.y1 - cur.y0)) big = cur;
    sodiumId = big ? big.id : 0;

    for (let i = 0; i < n; i++) {
      const t = cand[i], b = boxes[i];
      const e = 1 - Math.pow(1 - t.lock, 3); // lock-on: the box closes in from 40% larger
      const grow = 1 + 0.4 * (1 - e);
      const cx = (t.x0 + t.x1) / 2, cy = (t.y0 + t.y1) / 2;
      b.w = (t.x1 - t.x0) * kx * sc * grow; b.h = (t.y1 - t.y0) * ky * sc * grow;
      b.x = ox + cx * kx * sc - b.w / 2; b.y = oy + cy * ky * sc - b.h / 2;
    }
    let np = 0;
    for (let i = 0; i < n; i++) {
      const t = cand[i];
      t.shown = true;
      const cx = (t.x0 + t.x1) / 2, cy = (t.y0 + t.y1) / 2;
      const bx = boxes[i].x, by = boxes[i].y, bw = boxes[i].w, bh = boxes[i].h;
      const col = t === big ? C.sodium : C.ink;
      ctx.globalAlpha = t.a;
      ctx.fillStyle = col;
      const L = Math.max(5 * dpr, Math.min(14 * dpr, Math.min(bw, bh) * 0.24));
      bracket(ctx, bx, by, bw, bh, L, lw);
      // centre tick
      const tx = Math.round(bx + bw / 2), ty = Math.round(by + bh / 2), arm = Math.round(3 * dpr);
      ctx.fillRect(tx - arm, ty, arm * 2 + lw, lw); ctx.fillRect(tx, ty - arm, lw, arm * 2 + lw);

      // label: id and measured size, then centre position, in video pixels
      const l1 = `${pad2(t.id)}  ${Math.round((t.x1 - t.x0) * kx)} × ${Math.round((t.y1 - t.y0) * ky)}`;
      const l2 = `${Math.round(cx * kx)}, ${Math.round(cy * ky)}`;
      const p = Math.round(3 * dpr);
      const w = Math.ceil(Math.max(tabW(l1), tabW(l2))) + p * 2, h = lh * 2 + p * 2 - Math.round(lh - fs);
      const gap = Math.round(3 * dpr);
      spots[0][0] = bx; spots[0][1] = by - h - gap;
      spots[1][0] = bx; spots[1][1] = by + bh + gap;
      spots[2][0] = bx + bw + gap; spots[2][1] = by;
      spots[3][0] = bx - w - gap; spots[3][1] = by;
      spots[4][0] = bx + bw - w; spots[4][1] = by - h - gap;
      // keep last frame's spot unless it now collides; first try to keep clear of other boxes too
      let pick = -1;
      for (let pass = 0; pass < 2 && pick < 0; pass++) {
        for (let k = 0; k < spots.length; k++) {
          const s = (t.place + k) % spots.length;
          const sx = spots[s][0], sy = spots[s][1];
          if (sx < 0 || sy < 0 || sx + w > W || sy + h > H) continue;
          let hitp = false;
          for (let m = 0; m < np && !hitp; m++) { const o = placed[m]; if (sx < o.x + o.w && sx + w > o.x && sy < o.y + o.h && sy + h > o.y) hitp = true; }
          if (corner && sx < corner.x + corner.w && sx + w > corner.x && sy < corner.y + corner.h && sy + h > corner.y) hitp = true;
          if (!hitp && pass === 0) {
            for (let m = 0; m < n && !hitp; m++) {
              if (m === i) continue;
              const b = boxes[m];
              if (sx < b.x + b.w && sx + w > b.x && sy < b.y + b.h && sy + h > b.y) hitp = true;
            }
          }
          if (!hitp) { pick = s; break; }
        }
      }
      if (pick >= 0) {
        t.place = pick;
        const sx = Math.round(spots[pick][0]), sy = Math.round(spots[pick][1]);
        const o = placed[np++]; o.x = sx; o.y = sy; o.w = w; o.h = h;
        ctx.globalAlpha = t.a * 0.86; ctx.fillStyle = C.night; ctx.fillRect(sx, sy, w, h);
        ctx.globalAlpha = t.a;
        ctx.fillStyle = col; tabText(pad2(t.id), sx + p, sy + p);
        ctx.fillStyle = C.ink; tabText(l1.slice(pad2(t.id).length), sx + p + tabW(pad2(t.id)), sy + p);
        ctx.fillStyle = C.ink2; tabText(l2, sx + p, sy + p + lh);
      }
    }
    ctx.globalAlpha = 1;
    drawReadout(n);
  }

  // top right: the frame counter and how many blobs are being followed
  let corner = null;
  function drawReadout(n) {
    const ctx = hctx;
    const r1 = `frame ${frameNo} / ${totalFrames || '?'}`;
    const r2 = `${n} tracked`;
    const p = Math.round(3 * dpr), m = Math.round(8 * dpr);
    const w = Math.ceil(Math.max(tabW(r1), tabW(r2))) + p * 2, h = lh * 2 + p * 2 - Math.round(lh - fs);
    const x = W - m - w, y = m;
    corner = { x, y, w, h };
    ctx.globalAlpha = 0.86; ctx.fillStyle = C.night; ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = 1;
    ctx.fillStyle = C.ink; tabText(r1, x + w - p - tabW(r1), y + p);
    ctx.fillStyle = C.ink2; tabText(r2, x + w - p - tabW(r2), y + p + lh);
  }

  // ---------------------------------------------------------------- frames from the video
  let newFrame = true, lastT = -1;
  const rvfc = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
  let rvfcOn = false, lastMT = -1;
  function onVF(now, meta) {
    rvfcOn = false;
    newFrame = true;
    const mt = meta && typeof meta.mediaTime === 'number' ? meta.mediaTime : video.currentTime;
    // frame rate from the smallest step between presented frames; dropped frames only make steps
    // longer, so anything slower than 20 fps is ignored and the default (24, this film) stands
    if (lastMT >= 0) { const dt = mt - lastMT; if (dt > 0.008 && dt < 0.05 && dt < minDt - 0.001) { minDt = dt; fps = Math.round(1 / dt); } }
    lastMT = mt;
    frameNo = Math.floor(mt * fps + 0.001);
    // between wipes the loop runs off the film's own frames, not the display's
    if (running) { armVF(); if (!raf && !dead) raf = requestAnimationFrame(tick); }
  }
  function armVF() { if (rvfc && !rvfcOn) { rvfcOn = true; video.requestVideoFrameCallback(onVF); } }
  function pollFrame() {
    if (rvfc) return;
    const t = video.currentTime;
    if (t !== lastT) { lastT = t; newFrame = true; frameNo = Math.floor(t * fps + 0.001); }
  }

  // ---------------------------------------------------------------- what the visitor is doing
  let hover = false, kb = false, hoverTimer = 0;
  // hover only counts where something can hover; a synthetic mouse event on a phone must not stick
  const canHover = matchMedia('(any-hover: hover)');
  const local = (e) => {
    const r = frame.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / (r.width || 1))), y: Math.min(1, Math.max(0, (e.clientY - r.top) / (r.height || 1))) };
  };
  frame.addEventListener('pointerenter', (e) => {
    if ((e.pointerType !== 'mouse' && e.pointerType !== 'pen') || !canHover.matches) return;
    origin = local(e);
    clearTimeout(hoverTimer);
    hoverTimer = setTimeout(() => { hover = true; kick(); }, 90);
  }, { passive: true });
  frame.addEventListener('pointerleave', (e) => {
    if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
    clearTimeout(hoverTimer);
    if (hover) { origin = local(e); hover = false; kick(); }
  }, { passive: true });
  frame.addEventListener('pointerdown', (e) => { origin = local(e); kick(); }, { passive: true });
  frame.addEventListener('focusin', (e) => {
    let fv = false;
    try { fv = e.target.matches(':focus-visible'); } catch (err) { fv = false; }
    if (fv) { kb = true; origin = { x: 0.5, y: 0.5 }; kick(); }
  });
  frame.addEventListener('focusout', (e) => { if (!frame.contains(e.relatedTarget)) { kb = false; kick(); } });
  ['play', 'playing', 'pause', 'seeked', 'loadeddata', 'volumechange', 'ended', 'emptied'].forEach((ev) => video.addEventListener(ev, () => { dirty = true; kick(); }));
  new MutationObserver(() => kick()).observe(frame, { attributes: true, attributeFilter: ['class'] });
  new MutationObserver(() => kick()).observe(fig, { attributes: true, attributeFilter: ['class', 'hidden'] });
  document.addEventListener('visibilitychange', () => kick());

  // a buffering stall (readyState drops for a moment) is still playing: no flicker back to ASCII
  const playing = () => !video.paused && !video.ended && (video.readyState >= 2 || mode !== 'ascii');
  const wantReal = () => playing() && (frame.classList.contains('is-open') || hover || kb || !video.muted);

  let inView = false;
  const io = new IntersectionObserver((es) => { for (const e of es) inView = e.isIntersecting; kick(); }, { threshold: 0 });
  io.observe(frame);
  const ro = new ResizeObserver((es) => {
    for (const e of es) { const b = e.contentRect; if (layout(b.width, b.height)) { dirty = true; lo = -1; } }
    kick();
  });
  ro.observe(frame);
  const visible = () => inView && !fig.hidden && !document.hidden && (fig.classList.contains('is-shown') || !!fig.closest('.after'));

  // ---------------------------------------------------------------- loop
  let raf = 0, running = false, dirty = true, last = 0, prevT = 0, hudOn = false, dead = false, lastSample = -1e9, vfSeen = 0;
  function kick() { if (dead || raf) return; running = true; armVF(); raf = requestAnimationFrame(tick); }
  // each viewing starts a fresh track list, so the ids count up from 01 and the boxes lock on again
  function setHud(on) { if (on !== hudOn) { hudOn = on; hud.classList.toggle('is-on', on); if (on) { tracks.length = 0; nextId = 1; sodiumId = 0; corner = null; } } }

  function tick(now) {
    raf = 0;
    try {
      if (!visible() || !W) { running = false; setHud(false); return; }
      if (now - last < 1000 / 30 - 2) { raf = requestAnimationFrame(tick); return; }
      const dt = Math.min(0.1, (now - (prevT || now)) / 1000);
      prevT = now; last = now;
      if (video.duration && isFinite(video.duration)) totalFrames = Math.round(video.duration * fps);
      pollFrame();
      if (!S.overlay) {
        goReal(wantReal());
        if (mode === 'in' || mode === 'out') {
          q += dt / ((mode === 'in' ? 0.5 : 0.42) * SLOW);
          if (q >= 1 + BAND) settle(mode === 'in' ? 'real' : 'ascii');
        }
        const src = source();
        let drew = !dirty;
        if (mode !== 'real' && src) {
          const animating = mode !== 'ascii';
          // the preview is low-res: every other new film frame, and at most every 70 ms (about 12 fps
          // from a 24 fps film); reading a video frame back is the expensive part on a slow machine
          if (newFrame) vfSeen++;
          const sample = dirty || (newFrame && (vfSeen & 1) === 0 && now - lastSample > 70);
          if (sample || animating) {
            if (sample) { sampleAscii(src); lastSample = now; }
            drawAscii();
          }
          drew = true;
        } else if (mode === 'real') drew = true;
        const hudWant = !reduced && mode === 'real' && playing();
        setHud(hudWant);
        if (hudWant && newFrame && hasFrame()) { track(); drawHud(); }
        newFrame = false;
        if (drew) dirty = false; // no picture yet: wait for the poster or the first frame
      }
      // static and nothing to animate: stop until an event kicks us
      if (video.paused && (mode === 'ascii' || mode === 'real')) { running = false; prevT = 0; return; }
      // playing and not wiping: the next video frame callback schedules the next tick
      if (rvfc && !dirty && mode !== 'in' && mode !== 'out') { armVF(); return; }
      raf = requestAnimationFrame(tick);
    } catch (err) {
      console.warn('vision: off', err);
      dead = true; running = false;
      ascii.remove(); hud.remove(); frame.classList.remove('vz');
    }
  }

  const r0 = frame.getBoundingClientRect();
  layout(r0.width, r0.height);
  kick();
}
