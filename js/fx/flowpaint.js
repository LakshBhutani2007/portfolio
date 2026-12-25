// Flowpaint (round 4, Beyond): Monet's Water Lilies repainted as a few thousand short rounded
// strokes that slide along the painting's own brush field. Lines are traced offline
// (tools/fx/flowpaint-prep.py) and stored in media/fx/flowpaint-lines-{d,m}.json (base64) with a 64-colour
// palette and a palette-index map. Each frame, dashes slide along their lines and take the
// painting's colour under their midpoint. The CPU only places the dabs (sorted dark to light);
// WebGL draws them in one instanced call of capsule quads (round caps, 1 px soft edges and the
// impasto ridge in the fragment shader). Canvas 2D stroking is kept only as the fallback when WebGL
// is missing. While the strokes are fully shown and idle, the grain engine is paused (it sits
// hidden under the painting); it resumes the moment anything else happens.
// The canvas is the first child of the Monet figure, so the reveal lens (the real img, later in
// the DOM) still paints over it.
// Dev: ?fpfreeze=<s> freezes the stroke clock, ?fpwind=<0..1> freezes a wind front there,
// ?fpqa=1 draws flat colours by plane, ?fpq=<0..3> pins the quality step, ?fpgl=0 forces the
// canvas 2D renderer, ?fpdpr=<n> overrides the drawing-buffer DPR cap, ?fppause=0 keeps the
// engine running. canvas.dataset.fpMs is the draw-time EMA.

const Q = new URLSearchParams(location.search);
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const num = (k) => (Q.has(k) && Q.get(k) !== '' && Number.isFinite(+Q.get(k)) ? +Q.get(k) : null);
const FREEZE = num('fpfreeze');
const WINDQ = num('fpwind') == null ? null : clamp(num('fpwind'));
const QA = Q.get('fpqa') === '1';
const PINQ = num('fpq') == null ? null : clamp(Math.round(num('fpq')), 0, 3);
const NOGLQ = Q.get('fpgl') === '0';
const DPRQ = num('fpdpr');
const NOPAUSE = Q.get('fppause') === '0';
const FLOATS = 12; // per instance: ax ay bx by | r g b alpha | halfWidth ridgeRadius ridgeStart ridgeEnd

const NIGHT = '#060709';
const NL = 9; // brightness levels: 0 calm (35%), 1 calm edge (62%), 2 normal, 3..8 brighter in 5% steps
const LEVEL_F = [0.35, 0.62, 1, 1.05, 1.1, 1.15, 1.2, 1.27, 1.35];
const CALM_EDGE = 40; // painting px of half-calm around each text rect, so the calm has no hard box
const PAINT_MS = 1100, FADE_IN_MS = 500, OUT_MS = 350, IGNITE_GAP = 160;
const WIND_MS = 1100, RIPPLE_EVERY = 7, RIPPLE_S = 3.2;
const WATER = 0, PAD = 1, BLOSSOM = 2, REFL = 3;
const easeOut = (t) => 1 - (1 - t) * (1 - t) * (1 - t);
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
function hash(n) { n = (n ^ 61) ^ (n >>> 16); n = n + (n << 3); n ^= n >>> 4; n = Math.imul(n, 0x27d4eb2d); n ^= n >>> 15; return (n >>> 0) / 4294967296; }

function parse(buf) {
  const dv = new DataView(buf);
  const tag = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
  if (tag !== 'FPL1') throw new Error('flowpaint: bad line file');
  const W = dv.getUint16(4, true), H = dv.getUint16(6, true), MW = dv.getUint16(8, true), MH = dv.getUint16(10, true);
  const nLines = dv.getUint32(12, true), nPts = dv.getUint32(16, true);
  const nBl = dv.getUint8(20), nCol = dv.getUint8(21);
  let o = 24;
  const pal = new Uint8Array(buf, o, nCol * 3).slice(); o += nCol * 3;
  const palRank = new Uint8Array(buf, o, nCol).slice(); o += nCol;
  const bl = [];
  for (let i = 0; i < nBl; i++) { bl.push({ x: dv.getUint16(o, true), y: dv.getUint16(o + 2, true), r: dv.getUint16(o + 4, true) }); o += 6; }
  const map = new Uint8Array(buf, o, MW * MH).slice(); o += MW * MH;
  o += (4 - (o % 4)) % 4;
  const meta = new Uint32Array(buf.slice(o, o + nLines * 4)); o += nLines * 4;
  const first = new Int16Array(buf.slice(o, o + nLines * 4)); o += nLines * 4;
  const deltas = new Int8Array(buf, o, (nPts - nLines) * 2);
  const PX = new Float32Array(nPts), PY = new Float32Array(nPts);
  const LS = new Uint32Array(nLines + 1);
  const plane = new Uint8Array(nLines), bid = new Uint8Array(nLines), rank = new Float32Array(nLines), loops = new Uint8Array(nLines);
  let p = 0, d = 0;
  for (let l = 0; l < nLines; l++) {
    const m = meta[l];
    const n = m & 255;
    plane[l] = (m >>> 8) & 3; bid[l] = (m >>> 10) & 15; rank[l] = ((m >>> 16) & 255) / 255; loops[l] = (m >>> 24) & 15;
    LS[l] = p;
    let x = first[l * 2], y = first[l * 2 + 1];
    PX[p] = x / 8; PY[p] = y / 8; p++;
    for (let i = 1; i < n; i++) { x += deltas[d++]; y += deltas[d++]; PX[p] = x / 8; PY[p] = y / 8; p++; }
  }
  LS[nLines] = p;
  return { W, H, MW, MH, nLines, nPts, pal, palRank, bl, map, PX, PY, LS, plane, bid, rank, loops };
}

// ------------------------------------------------------------------ WebGL renderer
const VS = `
precision highp float;
attribute vec2 aCorner;
attribute vec4 iAB;
attribute vec4 iCol;
attribute vec4 iPar;
uniform vec2 uRes;
uniform vec2 uOff;
varying vec2 vP;
varying float vLen;
varying vec4 vCol;
varying vec4 vPar;
varying vec2 vOff;
void main() {
  vec2 a = iAB.xy, d = iAB.zw - iAB.xy;
  float L = length(d);
  vec2 t = L > 1e-4 ? d / L : vec2(1.0, 0.0);
  vec2 n = vec2(-t.y, t.x);
  float r = iPar.x + 1.0;
  float along = mix(-r, L + r, aCorner.x * 0.5 + 0.5);
  float across = aCorner.y * r;
  vec2 pos = a + t * along + n * across;
  vP = vec2(along, across);
  vLen = L; vCol = iCol; vPar = iPar;
  vOff = vec2(dot(uOff, t), dot(uOff, n));
  vec2 c = pos / uRes * 2.0 - 1.0;
  gl_Position = vec4(c.x, -c.y, 0.0, 1.0);
}`;
const FS = `
precision highp float;
varying vec2 vP;
varying float vLen;
varying vec4 vCol;
varying vec4 vPar;
varying vec2 vOff;
void main() {
  // capsule: distance to the dab's centre segment, 1 px soft edge
  float d = length(vec2(vP.x - clamp(vP.x, 0.0, vLen), vP.y));
  float cov = clamp(vPar.x - d + 0.5, 0.0, 1.0);
  if (cov <= 0.0) discard;
  vec3 col = vCol.rgb;
  if (vPar.y > 0.0) {
    // impasto: a shorter, thinner lit ridge offset up-left inside the dab
    vec2 q = vP - vOff;
    float dr = length(vec2(q.x - clamp(q.x, vPar.z * vLen, vPar.w * vLen), q.y));
    float rc = clamp(vPar.y - dr + 0.5, 0.0, 1.0);
    col = mix(col, col + (1.0 - col) * vec3(0.42, 0.42, 0.40), rc);
  }
  float al = cov * vCol.a;
  gl_FragColor = vec4(col * al, al);
}`;

function createGL(cv, cap) {
  const attrs = { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false };
  let gl = null, v2 = false, ext = null;
  try { gl = cv.getContext('webgl2', attrs); v2 = !!gl; } catch (e) { gl = null; }
  if (!gl) {
    try { gl = cv.getContext('webgl', attrs); } catch (e) { gl = null; }
    if (!gl) return null;
    ext = gl.getExtension('ANGLE_instanced_arrays');
    if (!ext) return null;
  }
  const sh = (type, src) => {
    const o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o);
    if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error('flowpaint shader: ' + gl.getShaderInfoLog(o));
    return o;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('flowpaint link: ' + gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const aCorner = gl.getAttribLocation(prog, 'aCorner');
  gl.enableVertexAttribArray(aCorner);
  gl.vertexAttribPointer(aCorner, 2, gl.FLOAT, false, 0, 0);
  const inst = gl.createBuffer();
  const div = (loc, n) => (v2 ? gl.vertexAttribDivisor(loc, n) : ext.vertexAttribDivisorANGLE(loc, n));
  const locs = ['iAB', 'iCol', 'iPar'].map((n) => gl.getAttribLocation(prog, n));
  let capacity = 0, data = null;
  function ensure(n) {
    if (n <= capacity) return;
    capacity = n;
    data = new Float32Array(n * FLOATS);
    gl.bindBuffer(gl.ARRAY_BUFFER, inst);
    gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
  }
  ensure(cap);
  gl.bindBuffer(gl.ARRAY_BUFFER, inst);
  locs.forEach((loc, i) => {
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, FLOATS * 4, i * 16);
    div(loc, 1);
  });
  const uRes = gl.getUniformLocation(prog, 'uRes');
  const uOff = gl.getUniformLocation(prog, 'uOff');
  gl.disable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  return {
    gl, v2,
    get data() { return data; },
    get capacity() { return capacity; },
    ensure,
    // draw n instances from data; night ground, opaque
    render(n, w, h, ox, oy) {
      gl.viewport(0, 0, w, h);
      gl.clearColor(6 / 255, 7 / 255, 9 / 255, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (!n) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, inst);
      if (v2) gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, n * FLOATS);
      else gl.bufferSubData(gl.ARRAY_BUFFER, 0, data.subarray(0, n * FLOATS));
      gl.uniform2f(uRes, w, h);
      gl.uniform2f(uOff, ox, oy);
      if (v2) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
      else ext.drawArraysInstancedANGLE(gl.TRIANGLE_STRIP, 0, 4, n);
    },
  };
}

export async function init(site) {
  const S = site && site.S;
  const fig = document.querySelector('#beyond .photo-monet');
  const sec = site && site.secs && site.secs.find((s) => s.id === 'beyond');
  if (!S || !fig || !sec) return;
  const img = fig.querySelector('img');
  const secEl = document.getElementById('beyond');
  const headEl = document.querySelector('#beyond .by-head .display');
  const bodyEl = document.querySelector('#beyond .by-body');
  const html = document.documentElement;
  const reduced = !!site.reduced;
  const idx = (id) => { const s = site.secs.find((q) => q.id === id); return s ? s.i : -1; };
  const B = sec.i, NOW = idx('now');

  // ---------------------------------------------------------------- DOM
  let canvas = null, ctx = null, glr = null;
  function makeCanvas(tryGL) {
    const cv = document.createElement('canvas');
    cv.className = 'fp-canvas';
    cv.setAttribute('aria-hidden', 'true');
    let g = null, c = null;
    if (tryGL) { try { g = createGL(cv, 4096); } catch (e) { console.warn('flowpaint: WebGL off', e); g = null; } }
    if (!g) {
      // a context type is fixed per element, so the fallback always gets a fresh canvas
      const c2 = document.createElement('canvas');
      c2.className = 'fp-canvas'; c2.setAttribute('aria-hidden', 'true');
      c = c2.getContext('2d');
      if (!c) return false;
      if (canvas) canvas.replaceWith(c2); else fig.insertBefore(c2, fig.firstChild);
      canvas = c2; ctx = c; glr = null;
    } else {
      if (canvas) canvas.replaceWith(cv); else fig.insertBefore(cv, fig.firstChild);
      canvas = cv; glr = g; ctx = null;
      cv.addEventListener('webglcontextlost', (ev) => { ev.preventDefault(); lostGL(); }, false);
    }
    canvas.dataset.fpRenderer = glr ? (glr.v2 ? 'webgl2' : 'webgl') : '2d';
    canvas.width = Math.max(1, Math.round(cssW * dpr)) || 1;
    canvas.height = Math.max(1, Math.round(cssH * dpr)) || 1;
    opSent = -1; pushSent = -1; dirty = true;
    return true;
  }
  function lostGL() {
    // the GPU took the context back: carry on with canvas 2D
    console.warn('flowpaint: WebGL context lost, using canvas 2D');
    makeCanvas(false);
    canvas.dataset.fpLoop = String(looping);
    wake();
  }
  fig.classList.add('fp');

  // ---------------------------------------------------------------- data
  const sets = {}; // 'd' | 'm' -> prepared set
  const loading = {};
  function load(tag) {
    if (sets[tag] || loading[tag]) return loading[tag];
    loading[tag] = fetch(`media/fx/flowpaint-lines-${tag}.json`)
      .then((r) => { if (!r.ok) throw new Error(`flowpaint: ${r.status}`); return r.json(); })
      .then((j) => { const s = atob(j.b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; })
      .then((buf) => { sets[tag] = prepare(parse(buf), tag); dirty = true; wake(); return sets[tag]; })
      .catch((e) => { console.warn('flowpaint: load failed', e); });
    return loading[tag];
  }

  function shade(c, f) {
    if (f < 1) return Math.round(c * f);
    return Math.min(255, Math.round(c * (1 + (f - 1) * 0.6) + 255 * (f - 1) * 0.55));
  }

  function prepare(D, tag) {
    const unit = tag === 'm' ? 1.5 : 1;
    const n = D.nLines;
    const per = new Float32Array(n), dlen = new Float32Array(n), spd = new Float32Array(n), ph = new Float32Array(n);
    const wc = new Uint8Array(n), len = new Float32Array(n);
    let maxD = 0;
    for (let l = 0; l < n; l++) {
      // the brightest strokes (pads, lit water) are longer swipes; the rest short dabs
      const lit = D.rank[l] >= 0.7 || D.plane[l] === PAD;
      const P = (22 + 10 * hash(l * 3 + 1)) * unit / 2 * (lit ? 1.4 : 1); // in point steps (2 px)
      per[l] = P;
      dlen[l] = P * (lit ? 0.74 + 0.1 * hash(l * 3 + 2) : 0.6 + 0.15 * hash(l * 3 + 2));
      ph[l] = hash(l * 3 + 3) * P;
      spd[l] = (D.loops[l] * P * 2) / 8 / 2; // loops per 8 s cycle, in point steps per second
      len[l] = D.LS[l + 1] - D.LS[l] - 1;
      const r = D.rank[l];
      wc[l] = r < 0.25 ? 0 : r < 0.62 ? 1 : 2;
      maxD += Math.ceil((len[l] + P * 1.5) / P) + 2;
    }
    // colour order: darks first so brights sit on top
    const nc = D.pal.length / 3;
    const ord = Array.from({ length: nc }, (_, i) => i).sort((a, b) => D.palRank[a] - D.palRank[b]);
    const lumOrd = new Uint8Array(nc);
    ord.forEach((c, i) => { lumOrd[c] = i; });
    const STR = [], STRL = [];
    const COLF = new Float32Array(NL * nc * 3);
    for (let lv = 0; lv < NL; lv++) {
      for (let i = 0; i < nc; i++) {
        const c = ord[i];
        const r = D.pal[c * 3], g = D.pal[c * 3 + 1], b = D.pal[c * 3 + 2];
        const f = LEVEL_F[lv];
        const rr = shade(r, f), gg = shade(g, f), bb = shade(b, f);
        const k = (lv * nc + i) * 3;
        COLF[k] = rr / 255; COLF[k + 1] = gg / 255; COLF[k + 2] = bb / 255;
        STR.push(`rgb(${rr},${gg},${bb})`);
        // impasto: the lit edge of a thick stroke
        STRL.push(`rgb(${Math.round(rr + (255 - rr) * 0.42)},${Math.round(gg + (255 - gg) * 0.42)},${Math.round(bb + (255 - bb) * 0.4)})`);
      }
    }
    // the ring colour: the warmest light colour among the blossom entries (the last six)
    let ring = nc - 1, best = -1e9;
    for (let c = Math.max(0, nc - 6); c < nc; c++) { const sc = D.pal[c * 3] - D.pal[c * 3 + 2] + D.pal[c * 3 + 1] * 0.3; if (sc > best) { best = sc; ring = c; } }
    const rc = [D.pal[ring * 3], D.pal[ring * 3 + 1], D.pal[ring * 3 + 2]].map((v) => shade(v, 1.2));
    const NK = 3 * NL * nc;
    return {
      D, tag, unit, per, dlen, spd, ph, wc, len, lumOrd, STR, STRL, COLF, NK, nc,
      ringF: rc.map((v) => v / 255),
      WID: [3 * unit, 5.2 * unit, 8 * unit],
      ringStr: `rgb(${rc[0]},${rc[1]},${rc[2]})`,
      dl: new Uint32Array(maxD), da0: new Float32Array(maxD), da1: new Float32Array(maxD), dk: new Uint16Array(maxD),
      order: new Uint32Array(maxD), cnt: new Uint32Array(NK + 1), run: new Uint32Array(NK), maxD,
      logged: false,
    };
  }

  // ---------------------------------------------------------------- state
  let on = false;           // strokes wanted
  let mode = 'off';         // off | in | idle | out
  let t0 = 0;               // start of the current paint-in or withdraw
  let restSent = -1;
  let fullK = 0;            // keyboard focus fade
  let lensK = 0;            // parting strength
  let lensX = 0, lensY = 0;
  let windT0 = -1e9, windArmed = true, lastPhase = 'a';
  let push = 1, pushSent = -1;
  let opSent = -1;
  let raf = 0, lastDraw = 0, lastT = 0, looping = -1, lastScrollT = 0, pollT = 0, wcOn = false;
  // near Beyond with nothing on screen: a cheap 250 ms check instead of a frame loop
  const poll = () => { if (!pollT) pollT = setTimeout(() => { pollT = 0; wake(); }, 250); };
  let dirty = true, staticDone = false;
  const igT = new Float32Array(16);
  let ema = 0, emaN = 0, step = PINQ == null ? 0 : PINQ, sinceStep = 0;
  const clock0 = performance.now();

  // ---------------------------------------------------------------- layout (cached, never read in rAF)
  let cssW = 0, cssH = 0, dpr = 1, phone = false;
  const fr = { left: 0, top: 0, w: 1, h: 1 }; // figure rect (client px)
  const calm = []; // [x0, y0, x1, y1, which] in painting px
  const vis = { x0: 0, y0: 0, x1: 1400, y1: 920 };
  function measure() {
    const r = fig.getBoundingClientRect();
    fr.left = r.left; fr.top = r.top; fr.w = r.width || 1; fr.h = r.height || 1;
    const k = 1400 / fr.w; // painting px per css px
    calm.length = 0;
    for (const [el, which] of [[headEl, 0], [bodyEl, 1]]) {
      if (!el) continue;
      const q = el.getBoundingClientRect();
      if (q.width < 2) continue;
      const pad = 12;
      calm.push([(q.left - pad - r.left) * k, (q.top - pad - r.top) * k, (q.right + pad - r.left) * k, (q.bottom + pad - r.top) * k, which]);
    }
    // the fixed nav reads over the painting too: its name, links and Menu get calm strokes
    for (const el of document.querySelectorAll('#nav .nav-home, #nav .nav-links, #nav .nav-menu')) {
      const q = el.getBoundingClientRect();
      if (q.width < 2 || q.height < 2) continue;
      const pad = 12;
      calm.push([(q.left - pad - r.left) * k, (q.top - pad - r.top) * k, (q.right + pad - r.left) * k, (q.bottom + pad - r.top) * k, 0]);
    }
    const vw = innerWidth, vh = innerHeight;
    vis.x0 = (0 - r.left) * k - 20; vis.x1 = (vw - r.left) * k + 20;
    vis.y0 = (0 - r.top) * k - 20; vis.y1 = (vh - r.top) * k + 20;
  }
  function layout() {
    const w = fig.clientWidth, h = fig.clientHeight;
    if (!w || !h) return;
    phone = w < 600 || S.bp === 'm';
    const want = phone ? 'm' : 'd';
    if (want !== baseTag) { baseTag = want; }
    const d = Math.min(DPRQ || (phone ? 1.5 : 1.25), window.devicePixelRatio || 1);
    if (Math.abs(w - cssW) > 0.5 || Math.abs(h - cssH) > 0.5 || d !== dpr) {
      cssW = w; cssH = h; dpr = d;
      canvas.width = Math.max(1, Math.round(cssW * dpr));
      canvas.height = Math.max(1, Math.round(cssH * dpr));
      dirty = true;
    }
    measure();
  }
  let baseTag = 'd';
  let measureT = 0;
  if (!makeCanvas(!NOGLQ)) { fig.classList.remove('fp'); return; }
  const ro = new ResizeObserver(() => { layout(); wake(); });
  ro.observe(fig);
  addEventListener('resize', () => { layout(); wake(); }, { passive: true });
  addEventListener('scroll', () => {
    lastScrollT = performance.now();
    wake();
    clearTimeout(measureT);
    measureT = setTimeout(() => { measure(); dirty = true; }, 140);
  }, { passive: true });
  layout();

  // no WebGL at all: no pins, no S.st worth trusting; the strokes are the fallback painting
  let ioVisible = false;
  const io = new IntersectionObserver((es) => { for (const e of es) ioVisible = e.isIntersecting; wake(); }, { rootMargin: '10% 0px' });
  io.observe(fig);


  function noGL() { return html.classList.contains('no-webgl'); }
  function grainsOn() { return html.classList.contains('grains-on'); }

  let wWant = false, wZone = false, wU = 0;
  function wanted() {
    wWant = false; wZone = false; wU = 0;
    if (noGL()) { wWant = wZone = ioVisible; wU = 0.3; return; }
    const st = S.st;
    if (!st || !S.loaded) return;
    if (st.kind === 'hold') {
      if (st.sec.id === 'beyond') { wWant = st.u <= 0.9; wZone = true; wU = st.u; return; }
      wZone = Math.abs(st.sec.i - B) <= 1;
      return;
    }
    if (st.to && st.to.id === 'beyond') { wWant = st.t >= 0.85; wZone = true; return; }
    if (st.from && st.from.id === 'beyond') { wZone = true; wU = 1; return; }
    wZone = Math.abs((st.t < 0.5 ? st.from.i : st.to.i) - B) <= 1;
  }

  function wantLoad() {
    if (noGL()) return ioVisible;
    const st = S.st;
    if (!st) return false;
    const i = st.kind === 'hold' ? st.sec.i : Math.max(st.from.i, st.to.i);
    return i >= NOW && i <= B + 1;
  }

  function setRest(v) {
    if (!grainsOn() || noGL()) return;
    const E = site.engine;
    if (!E || typeof E.setRest !== 'function') return;
    try { E.setRest('monet', v); } catch (e) { /* engine gone */ }
    restSent = v;
  }

  // the grain engine sits hidden under the painting while it is fully shown and idle: pause it to
  // free the GPU, and resume it the moment anything else happens (fade, leave, overlay, error, hide)
  let enginePaused = false, failed = false;
  function engineRaw() { const E = site.engine; return E && E.raw && typeof E.raw.pause === 'function' && typeof E.raw.resume === 'function' ? E.raw : null; }
  function pauseEngine() {
    const raw = engineRaw();
    if (!raw) return;
    const running = !raw._state || raw._state.running !== false;
    if (enginePaused && !running) return;
    try { raw.pause(); enginePaused = true; canvas.dataset.fpEngine = 'paused'; } catch (e) { enginePaused = false; }
  }
  function resumeEngine() {
    if (!enginePaused) return;
    enginePaused = false;
    const raw = engineRaw();
    try { raw && raw.resume(); } catch (e) { /* engine gone */ }
    if (canvas) canvas.dataset.fpEngine = 'running';
  }
  addEventListener('pagehide', resumeEngine);
  document.addEventListener('visibilitychange', () => { if (document.hidden) resumeEngine(); else wake(); });
  function fail(e) {
    console.warn('flowpaint: stopped', e);
    failed = true;
    resumeEngine();
    try { setRest(0); } catch (x) { /* engine gone */ }
    if (canvas) canvas.style.opacity = '0';
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
  }

  function wake() {
    if (failed) return;
    if (!raf) { raf = requestAnimationFrame(tick); if (looping !== 1) { looping = 1; canvas.dataset.fpLoop = '1'; } }
  }

  // ---------------------------------------------------------------- frame
  function tick(now) {
    raf = 0;
    if (failed) return;
    try { frame(now); } catch (e) { fail(e); }
  }
  function frame(now) {
    const dt = Math.min(0.1, Math.max(0, (now - (lastT || now)) / 1000));
    lastT = now;
    if (S.overlay) { resumeEngine(); if (wZone || on) poll(); return; } // hold still behind the overlay

    wanted();
    const want = wWant, zone = wZone, u = wU;
    if (zone || want) {
      const tag = step >= 2 ? 'm' : baseTag;
      if (wantLoad() || want) load(tag);
    }
    const set = sets[step >= 2 ? 'm' : baseTag] || sets[baseTag] || sets.d || sets.m;

    // transitions of intent
    if (want && !on && set) {
      on = true; mode = 'in'; t0 = now; staticDone = false;
      fig.classList.add('fp-ready');
    } else if (!want && on) {
      on = false; mode = 'out'; t0 = now; staticDone = false;
      resumeEngine();
      setRest(0);
    }
    if (on) setRest(1);
    else if (restSent !== 0 && restSent !== -1) setRest(0);

    // keyboard focus shows the whole real painting
    const full = !!(img && img.classList.contains('is-full'));
    fullK += ((full ? 1 : 0) - fullK) * (1 - Math.exp(-dt / 0.1));
    if (Math.abs(fullK - (full ? 1 : 0)) < 0.01) fullK = full ? 1 : 0;

    // opacity
    let op = 0;
    const e = now - t0;
    if (mode === 'in') {
      op = clamp(e / (reduced ? 300 : FADE_IN_MS));
      if (e >= (reduced ? 300 : PAINT_MS + IGNITE_GAP * 5 + 900)) mode = 'idle';
    } else if (mode === 'idle') op = 1;
    else if (mode === 'out') {
      op = 1 - clamp((e - OUT_MS * 0.35) / (OUT_MS * 0.65));
      if (e >= OUT_MS) { mode = 'off'; op = 0; }
    }
    op *= 1 - fullK;
    const opR = Math.round(op * 1000) / 1000;
    // the compositor hint only while the painting is up (or fading)
    const wc = mode !== 'off';
    if (wc !== wcOn) { wcOn = wc; canvas.classList.toggle('fp-live', wc); }
    if (opR !== opSent) { canvas.style.opacity = String(opR); opSent = opR; }
    if (!NOPAUSE && !reduced && set && mode === 'idle' && opR >= 1 && grainsOn() && !noGL() && !document.hidden) pauseEngine();
    else resumeEngine();

    // the slow push, matching the grains' dolly
    const pu = reduced ? 1 : 1 + 0.04 * clamp(u);
    if (Math.abs(pu - pushSent) > 0.0004) { canvas.style.transform = `scale(${pu.toFixed(4)})`; pushSent = pu; push = pu; }

    // phase b: one wind front; re-arms when the phase goes back to a
    const phase = secEl.dataset.phase || 'a';
    if (phase !== lastPhase) {
      if (phase === 'b' && windArmed && mode !== 'off') { windT0 = now; windArmed = false; }
      if (phase === 'a') windArmed = true;
      lastPhase = phase;
    }

    // lens parting (Atelier's push brush): open while the reveal lens is
    const lensOpen = !reduced && !!(img && img.classList.contains('is-near')) && S.ptr && S.ptr.has;
    lensK += ((lensOpen ? 1 : 0) - lensK) * (1 - Math.exp(-dt / (lensOpen ? 0.08 : 0.2)));
    if (lensK < 0.002) lensK = 0;
    if (lensOpen) { lensX = S.ptr.x; lensY = S.ptr.y; }

    const visible = mode !== 'off' && op > 0.001 && set;
    if (visible) {
      const fps = step >= 3 ? 20 : 30;
      const animating = !reduced || mode === 'in' || mode === 'out' || dirty;
      const due = now - lastDraw >= 1000 / fps - 4;
      if (animating && due && !(reduced && staticDone && !dirty)) {
        lastDraw = now;
        const ta = performance.now();
        draw(set, now, e);
        const ms = performance.now() - ta;
        dirty = false;
        if (reduced) staticDone = true;
        // self-timing: EMA over 30 draws, step down the ladder when over budget
        ema = emaN === 0 ? ms : ema + (ms - ema) / 30; emaN++;
        sinceStep++;
        if ((sinceStep & 15) === 0) canvas.dataset.fpMs = ema.toFixed(2);
        const budget = phone ? 5 : 4;
        if (PINQ == null && step < 3 && sinceStep > 45 && emaN > 30 && ema > budget * 1.15 && mode === 'idle') {
          step++; sinceStep = 0; emaN = 0;
          if (step === 2 && baseTag === 'm') { step = 3; }
          canvas.dataset.fpStep = String(step);
        }
      }
    }

    // keep running while near Beyond or while something still moves; reduced motion stops once
    // the static frame is down (scroll and resize wake it again)
    const busy = mode === 'in' || mode === 'out' || fullK !== (full ? 1 : 0) || (lensK > 0 && lensK < 1);
    let keep = busy || !!visible || (zone && now - lastScrollT < 600);
    if (reduced && !busy && !dirty && (staticDone || mode === 'off')) keep = false;
    if (keep) raf = requestAnimationFrame(tick);
    else {
      if (looping !== 0) { looping = 0; canvas.dataset.fpLoop = '0'; } // dev check: the loop is parked
      if (!S.loaded) setTimeout(wake, 400); // the intro is still running
      else if (zone && !reduced) poll(); // main.js eases S.st after the last scroll: keep checking
    }
  }

  // ---------------------------------------------------------------- draw
  // per-draw state shared with the helpers, hoisted so nothing is allocated per frame
  let cur = null, csc = 1, stepPts = 1, lk = 0, lx = 0, ly = 0, R1 = 0, R1sq = 0, inner = 0;
  let qx = 0, qy = 0; // out-params of at()
  // lens parting: monotone push, what lay under the lens is pushed out to its rim
  function part(X, Y) {
    if (lk > 0) {
      const dx = X - lx, dy = Y - ly, d2 = dx * dx + dy * dy;
      if (d2 < R1sq) {
        const d = Math.sqrt(d2) || 0.001;
        const t = 1 - d / R1;
        const nd = d + lk * inner * t * t;
        X = lx + (dx / d) * nd; Y = ly + (dy / d) * nd;
      }
    }
    qx = X; qy = Y;
  }
  // device-px point at arc position a (in point steps) on line l, parted around the lens
  function at(D, l, a) {
    const s = D.LS[l], L = cur.len[l];
    let i = a | 0;
    if (i >= L) i = L - 1;
    if (i < 0) i = 0;
    const f = a - i;
    part((D.PX[s + i] + (D.PX[s + i + 1] - D.PX[s + i]) * f) * csc, (D.PY[s + i] + (D.PY[s + i + 1] - D.PY[s + i]) * f) * csc);
  }
  function pt(X, Y, move) {
    part(X, Y);
    if (move) ctx.moveTo(qx, qy); else ctx.lineTo(qx, qy);
  }
  function path(i) {
    const P = cur, D = P.D, PX = D.PX, PY = D.PY, sc = csc;
    const l = P.dl[i], s = D.LS[l];
    const a0 = P.da0[i], a1 = P.da1[i];
    let i0 = a0 | 0, i1 = Math.ceil(a1);
    if (i1 === i0) i1 = i0 + 1;
    const Lmax = P.len[l];
    if (i1 > Lmax) { i1 = Lmax; if (i0 >= i1) i0 = i1 - 1; }
    let f = a0 - i0;
    let x = PX[s + i0] + (PX[s + i0 + 1] - PX[s + i0]) * f;
    let y = PY[s + i0] + (PY[s + i0 + 1] - PY[s + i0]) * f;
    pt(x * sc, y * sc, true);
    for (let j = i0 + stepPts; j < i1; j += stepPts) pt(PX[s + j] * sc, PY[s + j] * sc, false);
    f = a1 - (i1 - 1);
    x = PX[s + i1 - 1] + (PX[s + i1] - PX[s + i1 - 1]) * f;
    y = PY[s + i1 - 1] + (PY[s + i1] - PY[s + i1 - 1]) * f;
    pt(x * sc, y * sc, false);
  }

  function draw(P, now, e) {
    const nd = build(P, now, e);
    if (glr) renderGL(P, nd); else render2D(P, nd);
    if (!P.logged && mode === 'idle') {
      P.logged = true;
      console.info(`flowpaint: ${P.tag} set, ${nd} strokes on ${P.D.nLines} lines, ${canvas.dataset.fpRenderer}`);
    }
    canvas.dataset.fpCount = String(nd);
  }

  // places every dab for this frame (CPU, light): fills dl/da0/da1/dk sorted by key into order[]
  // and returns the count; shared by both renderers
  function build(P, now, e) {
    const D = P.D;
    const { PX, PY, LS, plane, bid, rank, map, MW, MH } = D;
    const W = canvas.width;
    const sc = W / D.W; // device px per painting px

    const clock = reduced ? 0 : FREEZE != null ? FREEZE : (now - clock0) / 1000;
    const mx = MW / D.W, my = MH / D.H;

    // growth: in = darks first (an underpainting, then the lights); out = highlights first
    let growMode = 0, gt = 1;
    if (mode === 'in' && !reduced) { growMode = 1; gt = e / PAINT_MS; }
    else if (mode === 'out' && !reduced) { growMode = 2; gt = e / OUT_MS; }

    // blossoms ignite one by one at the end of the paint-in
    const nb = D.bl.length;
    const sinceIn = mode === 'idle' ? 1e9 : mode === 'in' ? e : 1e9;
    for (let k = 0; k < nb; k++) {
      const tau = reduced ? 10 : (sinceIn - PAINT_MS - k * IGNITE_GAP) / 1000;
      igT[k] = tau;
    }

    // wind front (phase b) and the 7 s ripple, positions in painting px
    let windF = -1e9, windOn = false;
    if (!reduced) {
      if (WINDQ != null) { windOn = true; windF = WINDQ; }
      else { const wt = (now - windT0) / WIND_MS; if (wt >= 0 && wt < 1.6) { windOn = true; windF = -0.1 + 1.2 * wt; } }
    }
    let rippleU = -9;
    if (!reduced) { const rp = (clock % RIPPLE_EVERY) / RIPPLE_S; if (rp < 1) rippleU = -0.08 + 1.16 * rp; }
    // map normalised positions to the visible part of the painting
    const vx0 = Math.max(0, vis.x0), vx1 = Math.min(D.W, vis.x1);
    const vspan = Math.max(1, vx1 - vx0);

    // lens in device px (canvas scaled by the push about its centre)
    lk = lensK; lx = 0; ly = 0; R1 = 0;
    let R0 = 0;
    if (lk > 0) {
      const R = (S.ptrTouch ? 110 : 150);
      lx = ((lensX - fr.left - fr.w / 2) / push + fr.w / 2) * dpr;
      ly = ((lensY - fr.top - fr.h / 2) / push + fr.h / 2) * dpr;
      R0 = (R * dpr) / push;
      R1 = R0 + (60 * dpr) / push;
    }
    R1sq = R1 * R1;
    inner = 0.62 * R1; // radius everything inside is pushed out to, at full strength
    cur = P; csc = sc;

    const calmOn = calm.length > 0;
    const bodyShown = noGL() || (bodyEl && bodyEl.classList.contains('is-shown'));

    const { per, dlen, spd, ph, wc, len, lumOrd, dl, da0, da1, dk, order, cnt, NK, nc, maxD } = P;
    cnt.fill(0);
    let nd = 0;
    const nl = D.nLines;
    for (let l = 0; l < nl; l++) {
      const s = LS[l];
      const L = len[l];
      const pl = plane[l];
      // growth factor for this line
      let g = 1;
      const r = rank[l];
      if (growMode === 1) g = easeOut(clamp((gt - r * 0.6) / 0.4));
      else if (growMode === 2) g = 1 - easeInOut(clamp((gt - (1 - r) * 0.5) / 0.5));
      // blossom ignite: lengthen and brighten
      let igS = 0, igB = 0;
      if (pl === BLOSSOM && bid[l] > 0) {
        const tau = igT[bid[l] - 1];
        if (tau > 0) {
          const pop = tau < 0.22 ? tau / 0.22 : 1 - 0.4 * clamp((tau - 0.22) / 0.7);
          igS = 0.55 * pop; igB = 0.3 * pop;
        }
      }
      const Pd = per[l];
      const half = dlen[l] * 0.5;
      const off = (ph[l] + clock * spd[l]) % Pd;
      const kMin = Math.floor((-half * 2.2 - off) / Pd), kMax = Math.ceil((L + half * 2.2 - off) / Pd);
      for (let k = kMin; k <= kMax; k++) {
        const c = off + k * Pd;
        if (c < -half * 2.2 || c > L + half * 2.2) continue;
        const ci = c < 0 ? 0 : c > L ? L : c;
        const pi = s + (ci | 0);
        const x = PX[pi], y = PY[pi];
        if (x < vis.x0 || x > vis.x1 || y < vis.y0 || y > vis.y1) continue;
        let stretch = 1 + igS, bright = igB, lv = -1;
        // calm rects under the text
        if (calmOn) {
          for (let q = 0; q < calm.length; q++) {
            const cr = calm[q];
            if (cr[4] === 1 && !bodyShown) continue;
            if (x > cr[0] - CALM_EDGE && x < cr[2] + CALM_EDGE && y > cr[1] - CALM_EDGE && y < cr[3] + CALM_EDGE) {
              if (x > cr[0] && x < cr[2] && y > cr[1] && y < cr[3]) { lv = 0; stretch *= 0.6; break; }
              lv = 1; stretch *= 0.8;
            }
          }
        }
        if (lv < 0) {
          const ux = (x - vx0) / vspan;
          if (windOn) {
            const bh = windF - ux;
            if (bh > 0) {
              const ew = bh < 0.035 ? bh / 0.035 : Math.exp(-(bh - 0.035) / 0.16);
              stretch *= 1 + ew; bright += 0.15 * ew;
            }
          }
          if (rippleU > -1) {
            const dr = Math.abs(ux - rippleU);
            if (dr < 0.07) { const er = 1 - dr / 0.07; const e2 = er * er * (3 - 2 * er); stretch *= 1 + 0.4 * e2; bright += 0.08 * e2; }
          }
          lv = bright <= 0.012 ? 2 : Math.min(NL - 1, 2 + Math.round(bright / 0.05));
        }
        const h = half * stretch * g;
        let a0 = c - h, a1 = c + h;
        if (a0 < 0) a0 = 0;
        if (a1 > L) a1 = L;
        if (a1 - a0 < 0.02) { if (c < 0 || c > L) continue; a0 = ci; a1 = Math.min(L, ci + 0.02); if (a1 <= a0) a0 = a1 - 0.02; if (a0 < 0) continue; }
        if (nd >= maxD) break;
        const col = map[((y * my) | 0) * MW + ((x * mx) | 0)];
        const key = (wc[l] * NL + lv) * nc + lumOrd[col];
        dl[nd] = l; da0[nd] = a0; da1[nd] = a1; dk[nd] = key;
        cnt[key + 1]++;
        nd++;
      }
    }
    // counting sort by key
    for (let k = 1; k <= NK; k++) cnt[k] += cnt[k - 1];
    const startOf = cnt; // cnt[k] = start of bucket k
    // place (use a temporary running copy)
    const run = P.run;
    run.set(startOf.subarray(0, NK));
    for (let i = 0; i < nd; i++) order[run[dk[i]]++] = i;
    return nd;
  }

  // blossom rings: a ring of short dashes expands from each as it ignites. No glow.
  // calls seg(x0, y0, x1, y1, alpha) per dash, in device px
  function rings(P, seg) {
    if (reduced || QA) return;
    const D = P.D, sc = csc;
    for (let k = 0; k < D.bl.length; k++) {
      const tau = igT[k];
      if (tau <= 0 || tau > 0.95) continue;
      const b = D.bl[k];
      const p = easeOut(tau / 0.95);
      const rad = (b.r + 6 + 70 * p) * sc;
      const span = 0.1 + 0.06 * (1 - p);
      const al = (1 - p) * 0.95;
      const cx = b.x * sc, cy = b.y * sc;
      for (let j = 0; j < 18; j++) {
        const an = (j / 18) * Math.PI * 2 + k * 0.7 + hash(k * 31 + j) * 0.12;
        seg(cx + Math.cos(an - span) * rad, cy + Math.sin(an - span) * rad * 0.62, cx + Math.cos(an + span) * rad, cy + Math.sin(an + span) * rad * 0.62, al);
      }
    }
  }

  const QAF = [[0.18, 0.42, 0.66], [0.94, 0.89, 0.96], [1, 0.24, 0.18], [0.48, 0.25, 0.54]];
  let gN = 0, gData = null, gRing = 0, gRF = null;
  function ringSegGL(x0, y0, x1, y1, al) {
    if (gN >= glr.capacity) return;
    const o = gN * FLOATS;
    gData[o] = x0; gData[o + 1] = y0; gData[o + 2] = x1; gData[o + 3] = y1;
    gData[o + 4] = gRF[0]; gData[o + 5] = gRF[1]; gData[o + 6] = gRF[2]; gData[o + 7] = al;
    gData[o + 8] = gRing; gData[o + 9] = 0; gData[o + 10] = 0; gData[o + 11] = 0;
    gN++;
  }

  function renderGL(P, nd) {
    const D = P.D, u = P.unit, sc = csc, WID = P.WID;
    const { dl, da0, da1, dk, order, wc, COLF, nc } = P;
    const nbk = NL * nc;
    glr.ensure(nd * 2 + 128);
    const data = glr.data, cap = glr.capacity;
    const ridgeOn = step < 1 && !QA;
    let n = 0;
    for (let o = 0; o < nd; o++) {
      const i = order[o];
      const l = dl[i], key = dk[i];
      const w = (key / nbk) | 0;
      const rest = key - w * nbk; // lv * nc + colour order
      const hw = WID[w] * sc * 0.5;
      // the lit ridge: thick strokes outside the calm zones, a 0.72-long inner segment
      const rr = ridgeOn && w === 2 && rest >= 2 * nc ? WID[2] * 0.18 * sc : 0;
      let cr, cg, cb;
      if (QA) { const q = QAF[D.plane[l]]; cr = q[0]; cg = q[1]; cb = q[2]; }
      else { cr = COLF[rest * 3]; cg = COLF[rest * 3 + 1]; cb = COLF[rest * 3 + 2]; }
      const a0 = da0[i], a1 = da1[i], span = a1 - a0;
      // short dabs are one straight capsule; long ones (lit swipes, wind streaks) bend in pieces
      let ns = span > 9 ? Math.min(4, Math.ceil(span / 9)) : 1;
      if (lk > 0) {
        // dabs wrapped round the lens rim bend in finer pieces, so the rim stays a circle
        const pm = D.LS[l] + (((a0 + a1) * 0.5) | 0);
        const dx = D.PX[pm] * sc - lx, dy = D.PY[pm] * sc - ly, rr2 = R1 + 30 * sc;
        if (dx * dx + dy * dy < rr2 * rr2) ns = Math.min(8, Math.max(ns, Math.ceil(span / 2)));
      }
      if (n + ns > cap - 96) ns = 1;
      if (n + ns > cap - 96) break;
      at(D, l, a0);
      let px = qx, py = qy;
      for (let k = 1; k <= ns; k++) {
        at(D, l, a0 + (span * k) / ns);
        const off = n * FLOATS;
        data[off] = px; data[off + 1] = py; data[off + 2] = qx; data[off + 3] = qy;
        data[off + 4] = cr; data[off + 5] = cg; data[off + 6] = cb; data[off + 7] = 1;
        data[off + 8] = hw;
        if (rr > 0 && span > 0.05) {
          const s0 = (k - 1) / ns, s1 = k / ns;
          const rs = clamp((0.14 - s0) * ns), re = clamp((0.86 - s0) * ns);
          data[off + 9] = re > rs ? rr : 0; data[off + 10] = rs; data[off + 11] = re;
          if (s1 < 0) data[off + 9] = 0;
        } else { data[off + 9] = 0; data[off + 10] = 0; data[off + 11] = 0; }
        n++;
        px = qx; py = qy;
      }
    }
    gN = n; gData = data; gRing = Math.max(0.5, 1.1 * u * sc); gRF = P.ringF;
    rings(P, ringSegGL);
    glr.render(gN, canvas.width, canvas.height, -0.9 * sc * u, -1.2 * sc * u);
  }

  function ringSeg2D(x0, y0, x1, y1, al) {
    ctx.globalAlpha = al;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  }
  function render2D(P, nd) {
    const D = P.D, u = P.unit, sc = csc, WID = P.WID;
    const { dl, da0, da1, wc, NK, nc } = P;
    const startOf = P.cnt, order = P.order;
    const W = canvas.width, H = canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = NIGHT;
    ctx.fillRect(0, 0, W, H);
    stepPts = Math.max(1, Math.floor(2.6 / (2 * sc)));
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const nbk = NL * nc;
    if (QA) {
      const QC = ['#2f6aa8', '#efe2f4', '#ff3d2e', '#7a3f8a'];
      for (let p = 0; p < 4; p++) {
        for (let w = 0; w < 3; w++) {
          ctx.beginPath();
          let any = false;
          for (let i = 0; i < nd; i++) { if (D.plane[dl[i]] !== p || wc[dl[i]] !== w) continue; path(i); any = true; }
          if (any) { ctx.strokeStyle = QC[p]; ctx.lineWidth = WID[w] * sc; ctx.stroke(); }
        }
      }
      return;
    }
    for (let key = 0; key < NK; key++) {
      const a = startOf[key], b = startOf[key + 1];
      if (a === b) continue;
      const w = (key / nbk) | 0;
      ctx.strokeStyle = P.STR[key - w * nbk];
      ctx.lineWidth = WID[w] * sc;
      ctx.beginPath();
      for (let o = a; o < b; o++) path(order[o]);
      ctx.stroke();
    }
    // impasto: a lighter, thinner edge offset up-left on the brightest strokes
    if (step < 1) {
      ctx.setTransform(1, 0, 0, 1, -0.9 * sc * u, -1.2 * sc * u);
      ctx.lineWidth = WID[2] * 0.36 * sc;
      for (let key = 2 * nbk + 2 * nc; key < NK; key++) { // skip the calm levels
        const a = startOf[key], b = startOf[key + 1];
        if (a === b) continue;
        ctx.strokeStyle = P.STRL[key - 2 * nbk];
        ctx.beginPath();
        for (let o = a; o < b; o++) {
          const i = order[o];
          // shorten the lit edge so it reads as a ridge, not an outline
          const m = (da0[i] + da1[i]) * 0.5, hh = (da1[i] - da0[i]) * 0.36;
          const s0 = da0[i], s1 = da1[i];
          da0[i] = m - hh; da1[i] = m + hh;
          if (da1[i] - da0[i] > 0.05) path(i);
          da0[i] = s0; da1[i] = s1;
        }
        ctx.stroke();
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
    ctx.strokeStyle = P.ringStr;
    ctx.lineWidth = Math.max(1, 2.2 * u * sc);
    rings(P, ringSeg2D);
    ctx.globalAlpha = 1;
  }

  wake();
}
