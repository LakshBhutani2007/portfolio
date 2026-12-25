// The crimson eye gate: the first thing a visitor sees. Eye after @heidi.ascii ("Crimson Eye: Dragon, it
// burns the screen"), rebuilt from a frame-by-frame study of the reel; none of the artist's code is used.
//
// Everything is text on a character grid. Each frame the CPU decides one glyph, one ink colour and one cell
// tint per cell (skin, lids, sclera, lava iris, slit, fire, blast, burn, ash), then a single WebGL quad draws
// the grid from a glyph atlas, with a soft bloom made from a blurred copy of the grid. A small 2D canvas on
// top carries the arrow cursor, the poke ring and the cursor's ash.
//
// Contract: window.__gate = { burning, done, shown }. `burning` resolves when the flames start eating the gate (the
// page starts its name fill then), `done` when the gate is gone. Dev: ?gate=1 forces it, ?gatet=<s> freezes
// the clock on the idle timeline, add &gatereel=1 to use the reel's own beat sheet instead.

const html = document.documentElement;
const Q = new URLSearchParams(location.search);
let resB, resD;
const api = { burning: new Promise((r) => { resB = r; }), done: new Promise((r) => { resD = r; }) };
window.__gate = api;
function resolveBurning() { if (resB) { const r = resB; resB = null; r(); } }
function resolveDone() { resolveBurning(); if (resD) { const r = resD; resD = null; r(); } }

const FORCE = Q.get('gate') === '1';
const TFIX = Q.has('gatet') ? Math.max(0, parseFloat(Q.get('gatet')) || 0) : null;
const REEL = Q.get('gatereel') === '1';
const DBG = Q.has('gatedbg');
const REDUCED = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
let SEEN = false;
try { SEEN = sessionStorage.getItem('gate-seen') === '1'; } catch (e) { /* storage blocked */ }

// ---------------------------------------------------------------- the reel's beat sheet (130 BPM)
const BEAT = 60 / 130;
const IDLE = Q.has('gateidle') ? Math.max(0.5, parseFloat(Q.get('gateidle')) || 2.5) : 2.5;                       // seconds without a poke before the eye pokes itself
const GAPS = [0, BEAT * 2, BEAT * 4, BEAT]; // spacing before poke 1..4 (pokes 3, 4 are the hard clicks)
const HOLD_AFTER = 0.23, DROP_AFTER = 0.46, BURN_AFTER = 1.82, BURN_DUR = 1.6;

// ---------------------------------------------------------------- glyphs
const MONO = '"SF Mono", "JetBrains Mono", Menlo, Consolas, "DejaVu Sans Mono", "Liberation Mono", ui-monospace, monospace';
const GLYPHS = " .'`,:;-~_=+*/\\|()#%@8DOo0^!x<>&";
const G = {};
for (let i = 0; i < GLYPHS.length; i++) G[GLYPHS[i]] = i;
const IRAMP = [G[' '], G["'"], G['-'], G['~'], G[':'], G['+'], G['*'], G['#'], G['%'], G['@']];
const FIRE3 = [G['@'], G['#'], G['*']];
const EMBER = [G['#'], G['%'], G['*'], G['@'], G['&'], G['#']];
const ASHG = [G['.'], G[','], G['`'], G["'"], G['*'], G['.']];

// ---------------------------------------------------------------- small maths
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
const sstep = (a, b, x) => smooth((x - a) / (b - a));
const lerp = (a, b, k) => a + (b - a) * k;
const easeOutBack = (x) => { x = clamp01(x); const c1 = 2.2, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
const easeOut = (x) => 1 - Math.pow(1 - clamp01(x), 3);
function hash2(x, y) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy), c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
function mulberry(seed) {
  return function () {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = t + Math.imul(t ^ (t >>> 7), 61 | t) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- lava iris: 150 crust cells, glowing seams
const VN = 112;
const vSeam = new Float32Array(VN * VN);
const vCell = new Float32Array(VN * VN);
(function buildIris() {
  const rnd = mulberry(29);
  const sx = [], sy = [], sv = [];
  while (sx.length < 150) {
    const x = rnd() * 2 - 1, y = rnd() * 2 - 1;
    if (x * x + y * y < 1.08) { sx.push(x); sy.push(y * 1.05); sv.push(rnd()); }
  }
  for (let j = 0; j < VN; j++) {
    for (let i = 0; i < VN; i++) {
      const x = (i + 0.5) / VN * 2 - 1, y = (j + 0.5) / VN * 2 - 1;
      let d1 = 9, d2 = 9, id = 0;
      for (let s = 0; s < 150; s++) {
        const dx = x - sx[s], dy = y - sy[s];
        const d = dx * dx + dy * dy;
        if (d < d1) { d2 = d1; d1 = d; id = s; } else if (d < d2) d2 = d;
      }
      const gap = Math.sqrt(d2) - Math.sqrt(d1);
      vSeam[j * VN + i] = 1 - sstep(0.0, 0.055, gap);
      vCell[j * VN + i] = sv[id];
    }
  }
})();

// ---------------------------------------------------------------- shaders
const VS = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const FS = `precision mediump float;
uniform sampler2D uFg,uBg,uGlow,uAtlas;
uniform vec2 uGrid,uCell;uniform float uNG,uH,uGlowK;
void main(){
  vec2 p=vec2(gl_FragCoord.x,uH-gl_FragCoord.y);
  vec2 c=p/uCell; vec2 ci=floor(c); vec2 f=c-ci;
  vec4 fg=texture2D(uFg,(ci+0.5)/uGrid);
  vec4 bg=texture2D(uBg,c/uGrid);
  vec3 gl=texture2D(uGlow,c/uGrid).rgb;
  float g=floor(fg.a*255.+0.5);
  float cov=texture2D(uAtlas,vec2((g+f.x)/uNG,f.y)).a;
  vec3 col=bg.rgb*bg.a+fg.rgb*cov+gl*uGlowK;
  float a=max(bg.a+cov*(1.-bg.a),max(col.r,max(col.g,col.b)));
  gl_FragColor=vec4(min(col,vec3(1.)),min(a,1.));
}`;

// ---------------------------------------------------------------- boot
let gate = null, cv = null, fx = null, gl = null, fctx = null;
let hintEl = null, skipEl = null;
let touchy = false; // a touch screen: no mouse arrow, fingertip rings
let raf = 0, alive = false;
const listeners = [];
function on(el, ev, fn, opt) { el.addEventListener(ev, fn, opt); listeners.push([el, ev, fn, opt]); }

function teardown() {
  alive = false;
  cancelAnimationFrame(raf);
  for (const [el, ev, fn, opt] of listeners) el.removeEventListener(ev, fn, opt);
  listeners.length = 0;
  try { if (gl) { const ext = gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); } } catch (e) { /* fine */ }
  if (gate && gate.parentNode) gate.parentNode.removeChild(gate);
  gate = null; gl = null;
  html.classList.remove('gate-on', 'gate-burning');
  html.classList.add('gate-off');
}
function finish() {
  try { sessionStorage.setItem('gate-seen', '1'); } catch (e) { /* fine */ }
  teardown();
  resolveDone();
}
function fail(err) {
  if (err && window.console) console.warn('[eye gate] skipped:', err && err.message ? err.message : err);
  try { teardown(); } catch (e) { /* fine */ }
  resolveDone();
}

function start() {
  if (SEEN && !FORCE && TFIX === null) { html.classList.add('gate-off'); resolveDone(); return; }
  html.classList.add('gate-on');
  api.shown = true; // the gate really played (main.js times the hero copy off `done` only then)
  gate = document.createElement('div');
  gate.className = 'eye-gate';
  gate.setAttribute('aria-label', 'Intro');
  cv = document.createElement('canvas');
  cv.setAttribute('aria-hidden', 'true');
  fx = document.createElement('canvas');
  fx.className = 'eye-fx';
  fx.setAttribute('aria-hidden', 'true');
  gate.appendChild(cv);
  gate.appendChild(fx);
  (document.body || html).appendChild(gate);

  gl = cv.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
  if (!gl) throw new Error('no webgl');
  fctx = fx.getContext('2d');
  setupGL();
  layout();

  if (REDUCED && TFIX === null) { reducedRun(); return; }

  touchy = !(window.matchMedia && matchMedia('(hover: hover) and (pointer: fine)').matches);
  hintEl = document.createElement('p');
  hintEl.className = 'eye-ui eye-hint';
  hintEl.textContent = touchy ? 'Tap it.' : 'Poke it.';
  skipEl = document.createElement('button');
  skipEl.type = 'button';
  skipEl.className = 'eye-ui eye-skip';
  skipEl.textContent = 'Skip';
  gate.appendChild(hintEl);
  gate.appendChild(skipEl);

  bindInput();
  if (REEL) presetReel();
  alive = true;
  last = performance.now();
  raf = requestAnimationFrame(loop);
}

// ---------------------------------------------------------------- GL plumbing
let prog, texFg, texBg, texGlow, texAtlas, U = {};
function mkTex(filter) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}
function setupGL() {
  const sh = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('link');
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  for (const n of ['uFg', 'uBg', 'uGlow', 'uAtlas', 'uGrid', 'uCell', 'uNG', 'uH', 'uGlowK']) U[n] = gl.getUniformLocation(prog, n);
  texFg = mkTex(gl.NEAREST); texBg = mkTex(gl.LINEAR); texGlow = mkTex(gl.LINEAR); texAtlas = mkTex(gl.NEAREST);
  gl.uniform1i(U.uFg, 0); gl.uniform1i(U.uBg, 1); gl.uniform1i(U.uGlow, 2); gl.uniform1i(U.uAtlas, 3);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.disable(gl.BLEND);
  cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (alive) fail(new Error('context lost')); });
}

// ---------------------------------------------------------------- layout: the grid
let W = 0, H = 0, dpr = 1, cw = 10, ch = 16.8, cwD = 10, chD = 17, cols = 0, rows = 0, N = 0, ox = 0, oy = 0;
let A0 = 300, ECX = 0, ECY = 0;
let fg, bg, gsrc, gtmp, glow, rA, rB, sclG, sclR, colFront, colJag;
// the bloom runs on a half-size grid (linear filtering scales it back up) and every other render
let gw = 1, gh = 1, hsrc, htmp, renderN = 0, glowFresh = false, glowT = -1, texW = 0, texH = 0;
let cov = new Float32Array(GLYPHS.length);
function layout() {
  W = Math.max(1, window.innerWidth); H = Math.max(1, window.innerHeight);
  dpr = Math.min(2, window.devicePixelRatio || 1);
  const cssCell = Math.min(10, W / 98);
  cwD = Math.max(4, Math.round(cssCell * dpr));
  chD = Math.max(7, Math.round(cwD * 1.68));
  cw = cwD / dpr; ch = chD / dpr;
  cols = Math.ceil(W / cw); rows = Math.ceil(H / ch); N = cols * rows;
  cv.width = cols * cwD; cv.height = rows * chD;
  const cssW = cv.width / dpr, cssH = cv.height / dpr;
  ox = Math.floor((W - cssW) / 2); oy = Math.floor((H - cssH) / 2);
  cv.style.width = cssW + 'px'; cv.style.height = cssH + 'px';
  cv.style.left = ox + 'px'; cv.style.top = oy + 'px';
  fx.width = Math.round(W * dpr); fx.height = Math.round(H * dpr);
  A0 = Math.min(0.43 * W, 0.46 * H);
  ECX = W / 2; ECY = H * 0.5;
  fg = new Uint8Array(N * 4); bg = new Uint8Array(N * 4);
  gsrc = new Float32Array(N * 3); gtmp = new Float32Array(N * 3);
  gw = Math.ceil(cols / 2); gh = Math.ceil(rows / 2);
  glow = new Uint8Array(gw * gh * 4); hsrc = new Float32Array(gw * gh * 3); htmp = new Float32Array(gw * gh * 3);
  renderN = 0;
  rA = new Float32Array(N); rB = new Float32Array(N);
  sclG = new Uint8Array(N); sclR = new Uint8Array(N);
  colFront = new Float32Array(cols); colJag = new Float32Array(cols);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { rA[j * cols + i] = hash2(i * 7 + 1, j * 13 + 5); rB[j * cols + i] = hash2(i * 31 + 9, j * 17 + 77); }
  for (let i = 0; i < cols; i++) colJag[i] = hash2(i, 991);
  buildSclera();
  buildAtlas();
  gl.viewport(0, 0, cv.width, cv.height);
  gl.uniform2f(U.uGrid, cols, rows);
  gl.uniform2f(U.uCell, cwD, chD);
  gl.uniform1f(U.uNG, GLYPHS.length);
  gl.uniform1f(U.uH, cv.height);
  gl.uniform1f(U.uGlowK, 1.0);
  dirty = true;
}
// The sclera's tight scale text: rows of "(@@@)(888)(DD8)" with a few red cells.
function buildSclera() {
  const rnd = mulberry(7);
  for (let j = 0; j < rows; j++) {
    const kind = j % 2;
    let s = '';
    while (s.length < cols + 12) {
      const r = rnd();
      let core;
      if (kind === 0) core = r < 0.62 ? '@@@' : r < 0.78 ? 'O@@' : r < 0.9 ? '@@O' : '0@@';
      else core = r < 0.5 ? '888' : r < 0.68 ? 'D88' : r < 0.84 ? 'DD8' : '8D8';
      const q = rnd();
      s += q < 0.7 ? '(' + core + ')' : q < 0.85 ? core + ')(' : '(' + core;
    }
    const off = Math.floor(rnd() * 5);
    for (let i = 0; i < cols; i++) {
      const c = s[i + off];
      sclG[j * cols + i] = G[c];
      sclR[j * cols + i] = rnd() < 0.075 ? 1 : 0;
    }
  }
}
function buildAtlas() {
  const n = GLYPHS.length;
  const a = document.createElement('canvas');
  a.width = n * cwD; a.height = chD;
  const c = a.getContext('2d');
  c.font = '600 100px ' + MONO;
  const adv = c.measureText('M').width / 100 || 0.6;
  const fs = Math.min(cwD * 1.0 / adv, chD * 0.98);
  const f6 = '600 ' + fs.toFixed(2) + 'px ' + MONO, f7 = '700 ' + fs.toFixed(2) + 'px ' + MONO;
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = '#fff';
  for (let i = 1; i < n; i++) {
    const ch0 = GLYPHS[i];
    c.font = '/\\-_=|'.indexOf(ch0) >= 0 ? f7 : f6;
    if (ch0 === '-' || ch0 === '=' || ch0 === '_') {
      c.save(); c.beginPath(); c.rect(i * cwD, 0, cwD, chD); c.clip();
      c.translate(i * cwD + cwD / 2, 0); c.scale(1.75, 1); c.fillText(ch0, 0, chD * 0.53); c.restore();
    } else c.fillText(ch0, i * cwD + cwD / 2, chD * 0.53);
  }
  const d = c.getImageData(0, 0, a.width, a.height).data;
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let y = 0; y < chD; y++) for (let x = 0; x < cwD; x++) s += d[(y * a.width + i * cwD + x) * 4 + 3];
    cov[i] = s / (255 * cwD * chD);
  }
  gl.activeTexture(gl.TEXTURE3);
  gl.bindTexture(gl.TEXTURE_2D, texAtlas);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, a);
}

// ---------------------------------------------------------------- the timeline
const SCH = { ev: [], hold: Infinity, drop: Infinity, burn0: Infinity, burnDur: BURN_DUR, auto: false, nextAuto: Infinity, lastAct: 0, end: Infinity };
function scheduleAfterLast(tl) {
  SCH.hold = tl + HOLD_AFTER; SCH.drop = tl + DROP_AFTER; SCH.burn0 = SCH.drop + BURN_AFTER;
  SCH.end = SCH.burn0 + SCH.burnDur + 0.55;
}
function addPoke(t, auto, x, y) {
  const ev = SCH.ev;
  if (ev.length >= 4 || t >= SCH.drop) return false;
  if (ev.length && t - ev[ev.length - 1].t < 0.15) return false;
  ev.push({ t, type: ev.length < 2 ? 'poke' : 'click', auto, x, y });
  if (ev.length === 4) scheduleAfterLast(t);
  return true;
}
function presetReel() {
  SCH.ev = [1.846, 2.769, 3.692, 4.615, 6.46, 6.92].map((t, i) => ({ t, type: i < 4 ? 'poke' : 'click', auto: true }));
  SCH.hold = 7.15; SCH.drop = 7.38; SCH.burn0 = 9.2; SCH.burnDur = 1.6; SCH.end = 9.2 + 1.6 + 0.55;
  SCH.reel = true;
}
// idle: the eye runs the remaining pokes itself on the reel's spacing
function autoRun(t) {
  if (SCH.reel || SCH.ev.length >= 4 || t >= SCH.drop) return;
  // moving the cursor counts as playing with it, so the eye waits; after 9 s it takes over anyway
  if (!SCH.auto && (t - Math.max(SCH.lastAct, ptr.moved) >= IDLE || t >= 9)) { SCH.auto = true; SCH.nextAuto = t; }
  while (SCH.auto && SCH.ev.length < 4 && t >= SCH.nextAuto) {
    const at = SCH.nextAuto;
    addPoke(at, true);
    SCH.nextAuto = SCH.ev.length < 4 ? at + GAPS[SCH.ev.length] : Infinity;
  }
}
function skipToBurn(t) {
  if (t >= SCH.burn0) return;
  if (t < SCH.drop) { SCH.drop = t; SCH.hold = t; SCH.burn0 = t + 0.4; SCH.burnDur = 1.1; }
  else { SCH.burn0 = t; SCH.burnDur = 1.2; }
  SCH.end = SCH.burn0 + SCH.burnDur + 0.55;
  SCH.skipped = true;
}

// frame parameters
const P = {};
function state(t) {
  const ev = SCH.ev;
  let n = 0, nc = 0, fl = 0, flush = 0, lastT = -9, lvPrev = 0.4, lv = 0.4, c1 = Infinity, c2 = Infinity;
  for (let k = 0; k < ev.length; k++) {
    const e = ev[k];
    if (e.type === 'click') { if (c1 === Infinity) c1 = e.t; else if (c2 === Infinity) c2 = e.t; }
    if (e.t > t) continue;
    const dt = t - e.t;
    n++; if (e.type === 'click') nc++;
    const amp = e.type === 'click' ? 1.25 : 1;
    fl += amp * (dt < 0.04 ? dt / 0.04 : Math.exp(-(dt - 0.04) / 0.1));
    flush += amp * Math.min(1, dt / 0.04) * Math.exp(-dt / 0.22);
    lvPrev = lv; lv = 0.4 + 0.09 * Math.min(n, 4) + (nc > 0 ? 0.29 : 0); lastT = e.t;
  }
  const drop = SCH.drop, hold = SCH.hold;
  let o = n ? lvPrev + (lv - lvPrev) * easeOutBack((t - lastT - 0.05) / 0.42) : 0.4;
  fl = Math.min(fl, 1.3);
  // live feel (set by the loop's springs): a slow breath at rest, lids tense as the cursor nears
  const calm = M.calm, prox = M.prox;
  o += (0.008 + 0.018 * calm) * Math.sin(M.breath) - 0.1 * Math.min(1, fl) - 0.035 * prox * (1 - smooth((t - drop) / 0.1));
  if (t >= drop) o = lerp(o, 1.16, smooth((t - drop) / 0.12));
  P.o = o;
  // measured from the reel: sleepy, the upper lid is nearly flat and sits at the iris centre (the top half of
  // the iris is hidden), the lower lid is a deep bowl; opening lifts the upper lid and drops the eye a little
  const wr = Math.max(0, (o - 0.4) / 0.65), w = Math.min(1, wr);
  P.A = A0 * (1 + 0.14 * wr);
  // the lids follow the iris a little, like a real eye: look up and the upper lid lifts, look down and it drops
  const lidF = t < drop ? 1 : 0;
  P.yTop = (-0.25 - 0.32 * Math.pow(wr, 0.8) + 0.05 * M.gy * lidF) * A0;
  P.yBot = (0.55 + 0.04 * wr + 0.025 * M.gy * lidF - 0.03 * prox * lidF) * A0;
  P.yC = (P.yTop + 0.27 * (P.yBot - P.yTop)) * (1 - w);
  P.icy0 = 0.15 * A0 * (1 - w);
  P.kT = 3.0 - 0.8 * w; P.kB = 2.6 - 0.4 * w;
  // furnace: heat and the slit's lens open on the clicks, peak at HOLD, molten after DROP
  let heat = 0, lens = 0;
  if (t >= c1) { heat = 0.16 * smooth((t - c1) / 0.15); lens = 0.42 * easeOutBack((t - c1) / 0.3); }
  if (t >= c2) { heat = 0.16 + 0.44 * smooth((t - c2) / 0.15); lens = 0.42 + 0.3 * easeOutBack((t - c2) / 0.3); }
  if (t >= hold) { heat = 0.6 + 0.25 * smooth((t - hold) / 0.2); lens = 0.72 + 0.28 * smooth((t - hold) / 0.2); }
  const molten = t >= drop ? smooth((t - drop - 0.12) / 0.4) : 0;
  if (t >= drop) { heat = lerp(heat, 1, smooth((t - drop) / 0.2)); lens = lerp(1, 1.04, smooth((t - drop) / 0.3)); }
  P.heat = heat; P.lens = lens; P.molten = molten; P.fl = fl; P.flush = Math.min(1, flush);
  P.R = 0.68 * P.A * (1 + 0.05 * heat);
  // slit: pinches on a poke and on a flick, narrows as the cursor comes close, breathes when it rests
  const live = t < drop ? 1 : 0;
  const pinch = Math.min(0.85, 0.6 * Math.min(1, fl) + live * (0.5 * M.twitch + 0.3 * M.prox));
  P.ws0 = Math.max(1.4 * cw, 0.05 * P.A) * (1 - pinch) * (1 + live * 0.08 * M.calm * Math.sin(M.breath)) + 0.2 * cw;
  P.wl = lens * 0.27 * P.R;
  // camera: push from the first click to HOLD, punch on DROP, shake on the fire kicks
  let z = 1;
  if (t >= c1) z += 0.2 * smooth((t - c1) / Math.max(0.2, (hold < Infinity ? hold : c1 + 0.69) - c1));
  let shx = 0, shy = 0, blast = 0, bd = -1;
  if (t >= drop) {
    bd = t - drop;
    blast = Math.exp(-bd / 0.2);
    z += 0.42 * Math.exp(-bd / 0.2) - 0.1 * (1 - Math.exp(-bd / 0.6));
    const k = Math.floor(bd / BEAT), tk = bd - k * BEAT;
    const amp = (k === 0 ? 1.7 : 0.8) * A0 / 46 * Math.exp(-tk / 0.09);
    shx = (hash2(k, 3) - 0.5) * 2 * amp; shy = (hash2(k, 4) - 0.5) * 2 * amp;
  }
  P.z = z; P.shx = shx; P.shy = shy; P.blast = blast; P.bd = bd;
  P.fire = t >= drop ? Math.pow(clamp01((bd - 0.02) / 0.3), 1.4) : 0;
  P.pulse = t >= drop ? Math.exp(-((bd % BEAT) / 0.13)) : 0;
  P.burn = t >= SCH.burn0 ? clamp01((t - SCH.burn0) / SCH.burnDur) : -1;
  // gaze (set by the loop)
  // the iris travels up to about a third of its radius toward the cursor; the whole eye leans a few px
  P.icx = M.gx * 0.24 * P.A;
  P.icy = P.icy0 + M.gy * 0.09 * P.A;
  P.lx = M.gx * 0.03 * A0 + M.tj * M.twitch * 0.012 * A0;
  P.ly = M.gy * 0.018 * A0;
  P.glx = M.gx; P.gly = M.gy;
  P.t = t;
  if (DBG) window.__eyeP = Object.assign({ A0, ECX, ECY, cw, ch, cols, rows, ev: SCH.ev.length, tNow, M: Object.assign({}, M), ptr: Object.assign({}, ptr) }, P);
}

// ---------------------------------------------------------------- the per-cell artwork
function render(t) {
  const { A, yTop, yBot, yC, kT, kB, R, ws0, wl, heat, molten, fl, flush, z, shx, shy, blast, bd, fire, pulse, burn, icx, icy, lens, lx, ly, glx, gly } = P;
  const band = 1.5 * ch;
  const sR = 6.0 * cw, sAsp = sR / (1.85 * ch), rowH = sR * 0.9, colW = sR * 1.85, lw = 0.64 * ch;
  const R2 = R * R;
  const scx = ECX + shx + (icx + lx) * z, scy = ECY + shy + (icy + ly) * z; // slit centre on screen
  const ringR = bd >= 0 ? (0.4 + bd * 5.5) * A0 * z : -1;
  const ringA = bd >= 0 ? 0.7 * clamp01(1 - bd / 0.4) : 0;
  const streakLen = bd >= 0 ? (0.25 + bd * 4.5) * A0 : 0;
  const blastR = 0.58 * A0 * z;
  const fireOn = fire > 0;
  const shiver = fl * 0.22 * cw;
  const tw0 = 1.6 * cw, tw1 = 3.2 * cw, tw2 = 6.5 * cw, th0 = 7 * ch, th1 = 12 * ch, th2 = 20 * ch;
  // burn front per column
  let fyMin = Infinity;
  if (burn >= 0) {
    const p = burn < 0.5 ? 2 * burn * burn : 1 - Math.pow(-2 * burn + 2, 2) / 2;
    const base = -0.14 * H + (0.55 * burn + 0.45 * p) * 1.34 * H;
    for (let i = 0; i < cols; i++) {
      const f = base + (vnoise(i * 0.11, t * 1.3) - 0.5) * 0.16 * H + (vnoise(i * 0.3 + 40, t * 3) - 0.5) * 6 * ch + (vnoise(i * 1.1 + 9, t * 5) - 0.5) * 2.4 * ch + (colJag[i] - 0.5) * 1.2 * ch;
      colFront[i] = f; if (f < fyMin) fyMin = f;
    }
  }
  const tShim = t * 0.35;
  for (let j = 0; j < rows; j++) {
    const Y = oy + (j + 0.5) * ch;
    const sy = (Y - ECY - shy) / z, ay = sy - ly;
    const yb = clamp01((H - Y) / H);
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i;
      const X = ox + (i + 0.5) * cw;
      const sx = (X - ECX - shx) / z, ax = sx - lx;
      let g = 0, fr = 0, fgc = 0, fb = 0, br = 0, bgc = 0, bb = 0, op = 1;
      let region = 0; // 0 skin, 1 lid band, 2 sclera, 3 iris
      // ---- almond
      const u = ax / A, au = u < 0 ? -u : u;
      let sd, sdT = -1e9, sdB = -1e9, slT = 0, slB = 0;
      if (au < 1) {
        const pT = Math.pow(au, kT), pB = Math.pow(au, kB);
        const yT = yC + (yTop - yC) * (1 - pT), yB = yC + (yBot - yC) * (1 - pB);
        const sg = u < 0 ? -1 : 1;
        slT = -(yTop - yC) * kT * (au > 1e-4 ? pT / au : 0) * sg / A;
        slB = -(yBot - yC) * kB * (au > 1e-4 ? pB / au : 0) * sg / A;
        sdT = (yT - ay) / Math.sqrt(1 + slT * slT);
        sdB = (ay - yB) / Math.sqrt(1 + slB * slB);
        sd = sdT > sdB ? sdT : sdB;
      } else {
        const dx = ax - (u < 0 ? -A : A), dy = ay - yC;
        sd = Math.sqrt(dx * dx + dy * dy);
      }
      const bandHere = (sdT >= sdB ? band : band * 0.9) * (au < 1 ? 1 - 0.55 * au * au * au * au : 0.45);
      if (sd > bandHere) region = 0; else if (sd > 0) region = 1;
      else {
        const dx = ax - icx, dy = ay - icy;
        region = dx * dx + dy * dy < R2 ? 3 : 2;
      }

      if (region === 0) {
        // ---- dragon skin: dotted field crossed by the lower arcs of big, flat, overlapping scales
        const dE = Math.sqrt((sx / A0) * (sx / A0) + (sy / (0.62 * A0)) * (sy / (0.62 * A0)));
        const wf = 0.7 + 0.3 * clamp01((dE - 1) / 1.4);
        const qx = sx * wf + (shiver ? Math.sin(sy * 0.21 + t * 70) * shiver : 0), qy = sy * wf * sAsp;
        const m0 = Math.floor(qy / rowH) - 1;
        let own = false, odx = 0, ody = 0, om = 0, on = 0, od = 0;
        for (let m = m0; m < m0 + 4; m++) {
          const ddy = qy - m * rowH;
          if (ddy > sR || ddy < -sR) continue;
          const off = (m & 1) * 0.5;
          const nn = Math.round(qx / colW - off);
          const ddx = qx - (nn + off) * colW;
          const d2 = ddx * ddx + ddy * ddy;
          if (d2 < sR * sR) { own = true; odx = ddx; ody = ddy; om = m; on = nn; od = Math.sqrt(d2); break; }
        }
        const shim = 0.75 + 0.25 * vnoise(qx * 0.012 + tShim, qy * 0.02 - tShim * 0.6);
        const wband = sstep(0.6, 0.82, vnoise(qx / (26 * cw) + t * 0.08 - glx * 0.9, qy / (30 * ch) - t * 0.05 - gly * 0.7)) * (1 - fire);
        const fireDim = 1 - 0.55 * fire;
        let nd = 1e9;
        if (own) {
          // normal distance (px) to the ellipse edge
          const gx = odx, gy = ody * sAsp;
          nd = (sR - od) * od / Math.max(1e-3, Math.sqrt(gx * gx + gy * gy));
        }
        if (own && nd < lw) {
          const slope = ody > 0.001 ? -(odx / ody) / sAsp : (odx < 0 ? 9 : -9);
          const v = (0.82 + 0.18 * hash2(om * 7 + 3, on * 13 + 1)) * (0.88 + 0.12 * shim) * fireDim;
          const glint = rA[k] < 0.06 * (0.4 + wband) && fire < 0.5;
          if (glint) { g = rB[k] < 0.7 ? G['='] : G['+']; fr = 0.85; fgc = 0.75; fb = 0.77; }
          else {
            g = slope > 0.34 ? G['\\'] : slope < -0.34 ? G['/'] : (rB[k] < 0.12 ? G['='] : G['-']);
            fr = lerp(0.86, 0.95, wband) * v; fgc = lerp(0.2, 0.78, wband) * v; fb = lerp(0.23, 0.8, wband) * v;
          }
        } else {
          const patch = vnoise(i * 0.23 + 11, j * 0.31 + 5);
          const rr = rA[k];
          if (fire > 0.5 && rr < 0.75) g = 0;
          else if (patch < 0.18 && rr < 0.75) g = 0;
          else g = rr < 0.55 ? G[':'] : rr < 0.7 ? G["'"] : rr < 0.78 ? G['.'] : rr < 0.786 ? G['+'] : 0;
          const v = (0.85 + 0.15 * shim) * fireDim * (1 + 0.5 * wband);
          if (g === G['+']) { fr = 0.9; fgc = 0.72; fb = 0.74; }
          else { fr = 0.38 * v; fgc = 0.3 * v; fb = 0.32 * v; }
        }
        // skin darkens a touch toward the frame's edges
        const ev = (0.8 + 0.2 * (1 - Math.abs(Y / H - 0.5) * 2)) * (0.6 + 0.4 * sstep(band, band + 2.5 * ch, sd));
        fr *= ev; fgc *= ev; fb *= ev;
        // ---- fire: three layers of tongues rising from the bottom and the sides
        if (fireOn) {
          const xs = Math.min(X, W - X) / (W * 0.5);
          const n0 = vnoise(X / tw0, Y / th0 + t * 2.6);
          const n1 = vnoise(X / tw1 + 17.3, Y / th1 + t * 1.9);
          const n2 = vnoise(X / tw2 + 41.7, Y / th2 + t * 1.3);
          const nn = 0.42 * n0 + 0.34 * n1 + 0.24 * n2;
          const reach = fire;                      // flames roll in from the bottom and the sides
          const front = (1 - yb) * 1.25 + (1 - xs) * 0.9;
          const grow = clamp01((front - (1 - reach) * 1.3) * 2.5);
          const base = (1 - yb) * 0.3 + (1 - xs) * 0.26 + 0.06 * pulse;
          let F = (nn * 1.6 + base - 1.07) * grow;
          // keep a black rim around the lids
          F -= clamp01(1 - (sd - band) / (3.5 * ch)) * 0.6;
          if (F > 0) {
            const v = clamp01(F * 2.2 + (1 - yb) * 0.08);
            const r2 = rB[k];
            g = v > 0.8 ? (r2 < 0.6 ? FIRE3[0] : FIRE3[1]) : FIRE3[r2 < 0.3 ? 0 : r2 < 0.68 ? 1 : 2];
            if (v > 0.8) { fr = 1.0; fgc = lerp(0.27, 0.42, (v - 0.8) / 0.2); fb = lerp(0.07, 0.13, (v - 0.8) / 0.2); }
            else { fr = lerp(0.8, 1.0, v / 0.8); fgc = lerp(0.07, 0.25, v / 0.8); fb = lerp(0.05, 0.08, v / 0.8); }
            const vv = 0.5 + 0.3 * v;
            fr *= vv; fgc *= vv; fb *= vv;
            br = 0.05 * v; bgc = 0.006 * v; bb = 0.002;
          }
        }
      } else if (region === 1) {
        // ---- the dark lid band
        g = 0;
      } else {
        // ---- inside the almond: the lid edge row first
        const inT = -sdT, inB = -sdB;
        const edgeT = inT < 0.95 * ch && inT <= inB;
        const edgeB = !edgeT && inB < 0.8 * ch;
        const dx = ax - icx, dy = ay - icy;
        const r = Math.sqrt(dx * dx + dy * dy);
        if (region === 2) {
          // ---- sclera: glossy scaled flesh in tight rows, a few red cells
          const gap = r - R;
          const inner = Math.min(inT, inB);
          if (gap < 0.6 * cw) { g = 0; br = 0.03; bgc = 0; bb = 0; }
          else {
            g = sclG[k];
            const s1 = sstep(0, 1.3 * ch, inner) * (1 - 0.35 * sstep(0.82, 1.0, au));
            const bri = (0.62 + 0.38 * s1) * (0.88 + 0.12 * rA[k]);
            const hot = Math.min(1, Math.max(flush * 0.9, heat * 1.3)) * (1 - molten);
            let cr = lerp(0.9, 1.0, hot), cg = lerp(0.77, 0.47, hot), cb = lerp(0.74, 0.46, hot);
            if (molten > 0) { cr = lerp(cr, 1.0, molten); cg = lerp(cg, 0.82, molten); cb = lerp(cb, 0.8, molten); }
            if (sclR[k]) { cr = 1.0; cg = 0.2; cb = 0.22; }
            const par = g === G['('] || g === G[')'] ? 0.86 : 1;
            const m = bri * par * (1 + 0.15 * molten + 0.2 * hot);
            fr = cr * m; fgc = cg * m; fb = cb * m;
            br = 0.12 * bri * (1 + hot); bgc = 0.035 * bri; bb = 0.035 * bri;
            if (edgeT || edgeB) {
              const sl = edgeT ? slT : slB;
              g = sl < -0.45 ? G['/'] : sl > 0.45 ? G['\\'] : G['-'];
              fr *= 0.8; fgc *= 0.8; fb *= 0.8;
            }
          }
        } else {
          // ---- iris: lava crust with glowing seams, the slit, a dark rim
          const rn = r / R;
          const adx = dx < 0 ? -dx : dx;
          const ry = dy / R, qy2 = Math.max(0, 1 - ry * ry), ls = dy / (0.7 * R), ql = Math.max(0, 1 - ls * ls);
          const ws = ws0 * Math.sqrt(ql) + wl * Math.pow(ql, 0.75);
          const lensHide = clamp01(blast * 1.5);
          const e = adx - ws * (1 - 0.94 * lensHide);
          const vig = sstep(1.0, 0.8, rn);
          if (rn > 0.955) { g = 0; br = 0.02; }
          else if (e < 0) {
            // inside the slit: near black, a furnace core when hot
            const core = (1 - adx / Math.max(ws, 1)) * Math.sqrt(ql);
            const hc = heat * core;
            br = 0.12 + 0.14 * core + 0.55 * hc * (1 - molten) * (1 - blast) + molten * (0.13 + 0.62 * core * core); bgc = 0.012 + 0.12 * hc * hc * (1 - molten) + molten * (0.01 + 0.22 * core * core * core * core); bb = 0.012 + 0.06 * hc * hc * (1 - molten) + molten * (0.01 + 0.2 * core * core * core * core);
            g = 0;
            if (molten > 0 && rA[k] < 0.4 * molten && ry > -0.1) { g = G['|']; fr = 1; fgc = 0.75; fb = 0.7; }
            else if (heat > 0.2 && rA[k] < 0.18) { g = G['~']; fr = 0.9; fgc = 0.3; fb = 0.25; }
          } else if (e < (2.7 + 1.1 * molten) * cw && ql > 0.02) {
            // the slit's edges: bright columns of @ % #
            const kk = e / cw;
            const r2 = rB[k];
            g = kk < 0.95 ? (r2 < 0.75 ? G['@'] : G['%']) : kk < 1.9 ? (r2 < 0.6 ? G['%'] : G['#']) : (r2 < 0.5 ? G['#'] : r2 < 0.8 ? G['*'] : G['+']);
            const bri = (kk < 0.95 ? 1 : kk < 1.9 ? 0.72 : 0.48) * (0.6 + 0.4 * Math.sqrt(ql));
            const pinkish = Math.min(1, lens) * 0.25 * (1 - molten);
            const bm = Math.max(bri, molten * (kk < 3.1 ? 0.97 : 0.75)) * (1 - 0.55 * lensHide);
            fr = 1.0 * bm; fgc = (0.93 - pinkish) * bm; fb = (0.86 - pinkish) * bm;
            br = 0.16 + 0.1 * Math.sqrt(qy2) + 0.25 * heat; bgc = 0.015; bb = 0.02;
          } else {
            // crust cells: sparse small glyphs, hotter toward the slit and along the seams
            const vi = Math.min(VN - 1, Math.max(0, ((dx / R + 1) * 0.5 * VN) | 0));
            const vj = Math.min(VN - 1, Math.max(0, ((dy / R + 1) * 0.5 * VN) | 0));
            const seam = vSeam[vj * VN + vi], cell = vCell[vj * VN + vi];
            const near = Math.exp(-e / (R * 0.08));
            const streak = vnoise(dx / (16 * cw) + t * 0.15, ay / (0.9 * ch));
            // seams light up in branching clusters, mostly near the slit
            const blot = sstep(0.35, 0.75, vnoise(dx / (0.11 * R) + 3.1, dy / (0.16 * R) + 7.3));
            const lit = seam * (0.3 + 0.7 * blot) * (0.45 + 0.55 * Math.exp(-adx / (0.35 * R))) * (1.3 + 0.6 * heat * (1 - molten));
            let I = 0.05 + 0.35 * near + lit * 0.85 + seam * 0.5 * heat * (1 - 0.8 * molten);
            I += (streak - 0.5) * (0.12 + 0.6 * heat) + (rA[k] - 0.5) * 0.16 + cell * 0.05;
            I += heat * 0.16 * (1 - 0.8 * molten) + flush * 0.05;
            I *= 0.3 + 0.7 * vig;
            if (I < 0) I = 0;
            const gi = I < 0.11 ? (rB[k] < 0.45 ? 1 + (rB[k] < 0.25 ? 1 : 0) : 0) : Math.min(9, Math.floor(1 + (I - 0.11) / 0.085));
            g = IRAMP[gi];
            // ink: dim rose to pink to warm white
            let cr, cg, cb;
            if (I < 0.45) { const q = I / 0.45; cr = lerp(0.3, 0.82, q); cg = lerp(0.1, 0.36, q); cb = lerp(0.11, 0.4, q); }
            else if (I < 0.75) { const q = (I - 0.45) / 0.3; cr = lerp(0.82, 1.0, q); cg = lerp(0.36, 0.72, q); cb = lerp(0.4, 0.72, q); }
            else { const q = clamp01((I - 0.75) / 0.25); cr = 1.0; cg = lerp(0.72, 0.94, q); cb = lerp(0.72, 0.88, q); }
            if (heat > 0) { const hh = heat * (1 - molten) * 0.45; cg *= 1 - hh * 0.5; cb *= 1 - hh * 0.45; }
            if (molten > 0 && (lit > 0.45 || (seam * (0.35 + 0.65 * blot) > 0.34 && adx < 0.6 * R && rn < 0.78))) { cr = 1; cg = lerp(cg, 0.92, molten); cb = lerp(cb, 0.88, molten); if (gi < 7) g = IRAMP[7 + ((rB[k] * 3) | 0)]; }
            const hs = Math.min(1, heat * 1.5 + 0.3 * blast + (heat > 0 ? flush * 1.1 : 0)) * (1 - molten);
            const smear = hs * sstep(0.32, 0.62, streak + 0.15 * blot);
            if (smear > 0.12 && rB[k] < 0.9) { g = rA[k] < 0.45 ? G['='] : rA[k] < 0.8 ? G['-'] : G['#']; cr = 1; cg = lerp(0.38, 0.62, smear); cb = lerp(0.4, 0.6, smear); cr *= 0.78 + 0.22 * smear; cg *= 0.78 + 0.22 * smear; cb *= 0.78 + 0.22 * smear; }
            fr = cr; fgc = cg; fb = cb;
            // the cell tint: deep blood red, a heated furnace glow, a molten white-hot middle
            const centre = Math.exp(-(r / (0.5 * R)) * (r / (0.5 * R)));
            const col = Math.exp(-(adx / (0.38 * R)) * (adx / (0.38 * R))) * (0.4 + 0.6 * Math.sqrt(qy2));
            br = (0.07 + 0.03 * (1 - rn) + 0.3 * col * (1 - 0.5 * molten)) * vig + heat * 0.22 * vig * (0.5 + 0.5 * centre) * (1 - molten) + molten * 0.12 * vig;
            bgc = 0.008 * vig + heat * 0.035 * vig * (1 - molten);
            bb = 0.012 * vig + heat * 0.035 * vig * (1 - molten);
            const sb = hs * sstep(0.28, 0.7, streak) * vig * (1 - 0.85 * blast);
            br += 0.34 * sb; bgc += 0.12 * sb; bb += 0.12 * sb;
          }
          if ((edgeT || edgeB) && g !== 0 && e > 0) {
            const sl = edgeT ? slT : slB;
            g = sl < -0.45 ? G['/'] : sl > 0.45 ? G['\\'] : G['-'];
            fr = 0.63; fgc = 0.56; fb = 0.57;
          } else if (edgeT && e > 0) { g = G['-']; fr = 0.55; fgc = 0.48; fb = 0.49; }
        }
      }

      // ---- the blast: white-hot burst out of the slit, 48 streaks, a shock ring, the frame tinted red
      if (bd >= 0 && blast > 0.01) {
        const ddx = X - scx, ddy = Y - scy;
        const rr = Math.sqrt(ddx * ddx + ddy * ddy);
        const gB = 0.85 * blast * Math.exp(-(rr / blastR) * (rr / blastR));
        if (region >= 2) { const dk = 1 - 0.85 * blast; br *= dk; bgc *= dk; bb *= dk; }
        const rc = rr / (0.2 * A0 * z), gC = blast * Math.exp(-rc * rc);
        br += 0.1 * blast + 0.42 * gB + 0.25 * gC; bgc += 0.012 * blast + 0.17 * gB + 0.22 * gC; bb += 0.012 * blast + 0.15 * gB + 0.2 * gC;
        const rq = rr / (0.36 * A0 * z), pg = Math.min(1, 0.95 * blast * Math.exp(-rq * rq)); fr = lerp(fr, 1, pg); fgc = lerp(fgc, 0.6, pg); fb = lerp(fb, 0.55, pg);
        if (region >= 2) { const pk = 0.7 * blast; fgc = lerp(fgc, fr * 0.66, pk); fb = lerp(fb, fr * 0.63, pk); }
        // streaks
        const ang = Math.atan2(ddy, ddx);
        const sec = Math.floor((ang + Math.PI) / (2 * Math.PI) * 48);
        const sa = (sec + 0.15 + 0.7 * hash2(sec, 77)) / 48 * 2 * Math.PI - Math.PI;
        const perp = Math.abs(Math.sin(ang - sa)) * rr;
        if (perp < 0.75 * cw && rr < streakLen && rr > 0.12 * A0) {
          const v = blast * (1 - rr / streakLen) * (0.6 + 0.4 * hash2(sec, 5));
          if (v > 0.06) {
            const ca = Math.abs(Math.cos(ang)), sa2 = Math.abs(Math.sin(ang));
            g = sa2 > 0.9 ? G['|'] : ca > 0.94 ? G['-'] : (Math.cos(ang) * Math.sin(ang) > 0 ? G['\\'] : G['/']);
            fr = 1; fgc = 0.6 + 0.32 * v; fb = 0.56 + 0.32 * v;
          }
        }
        // vertical sparks: the whole frame streaks upward for a beat
        if (colJag[i] < 0.5 && region !== 3) {
          const v = blast * (0.5 + 0.5 * vnoise(i * 0.7, Y / (6 * ch) + bd * 9));
          if (v > 0.3 && rA[k] < 0.85 && g !== FIRE3[0] && g !== FIRE3[1]) { g = G['|']; fr = 0.55 + 0.35 * v; fgc = 0.2 + 0.2 * v; fb = 0.18 + 0.17 * v; }
        }
        // shock ring
        if (ringA > 0 && Math.abs(rr - ringR) < 1.1 * ch) {
          if (rB[k] < 0.25) { g = G['*']; fr = 1; fgc = 0.6; fb = 0.55; }
          br += 0.18 * ringA; bgc += 0.05 * ringA; bb += 0.04 * ringA;
        }
      }

      // ---- the burn: the gate goes, top to bottom, behind a ragged ember edge
      if (burn >= 0) {
        const dY = Y < fyMin - 2 * ch ? -1e9 : Y - colFront[i];
        if (dY < -0.55 * ch) { op = 0; g = 0; fr = fgc = fb = 0; br = bgc = bb = 0; }
        else if (dY < 0.85 * ch) {
          g = EMBER[(rB[k] * 6) | 0];
          const v = 0.82 + 0.18 * rA[k];
          fr = 1 * v; fgc = (0.62 + 0.25 * rB[k]) * v; fb = 0.22 * v;
          br = 0.45; bgc = 0.06; bb = 0.0;
        } else if (dY < 3.4 * ch) {
          const q = (dY - 0.85 * ch) / (2.55 * ch);
          const m = 0.15 + 0.85 * q;
          if (rA[k] < 0.45 * (1 - q)) { g = rB[k] < 0.5 ? G[':'] : G['.']; fr = 0.85; fgc = 0.32; fb = 0.12; }
          else { fr *= m; fgc *= m; fb *= m; fr += 0.35 * (1 - q); fgc += 0.08 * (1 - q); }
          br = br * m + 0.22 * (1 - q); bgc = bgc * m + 0.02 * (1 - q); bb *= m;
        }
      }

      const k4 = k * 4;
      fg[k4] = fr <= 0 ? 0 : fr >= 1 ? 255 : fr * 255; fg[k4 + 1] = fgc <= 0 ? 0 : fgc >= 1 ? 255 : fgc * 255; fg[k4 + 2] = fb <= 0 ? 0 : fb >= 1 ? 255 : fb * 255; fg[k4 + 3] = g;
      bg[k4] = br <= 0 ? 0 : br >= 1 ? 255 : br * 255; bg[k4 + 1] = bgc <= 0 ? 0 : bgc >= 1 ? 255 : bgc * 255; bg[k4 + 2] = bb <= 0 ? 0 : bb >= 1 ? 255 : bb * 255; bg[k4 + 3] = op * 255;
      // bloom source: only bright things glow
      const cg2 = cov[g] * 1.7;
      const k3 = k * 3;
      gsrc[k3] = Math.max(0, fr * cg2 + br * 0.3 - 0.17);
      gsrc[k3 + 1] = Math.max(0, fgc * cg2 + bgc * 0.3 - 0.17);
      gsrc[k3 + 2] = Math.max(0, fb * cg2 + bb * 0.3 - 0.17);
    }
  }
  if (burn >= 0) drawAsh(t);
  // the bloom is soft: a frozen frame (dev) always gets its own, the live gate every other render
  if (TFIX !== null || t - glowT >= 0.03 || t < glowT) { blurGlow(); glowFresh = true; glowT = t; }
  renderN++;
}

// ash falling over the burnt area
const NASH = 220;
function drawAsh(t) {
  const b0 = SCH.burn0, dur = SCH.burnDur;
  for (let a = 0; a < NASH; a++) {
    const ts = b0 + (a / NASH) * dur * 1.05;
    if (t < ts) continue;
    const age = t - ts, life = 0.7 + 0.7 * hash2(a, 2);
    if (age > life) continue;
    const ci = Math.min(cols - 1, (hash2(a, 1) * cols) | 0);
    // where the front was when this flake broke off
    const x = ox + (ci + 0.5) * cw + Math.sin(age * 3 + a) * 1.2 * cw + (hash2(a, 3) - 0.5) * 30 * age;
    const y0 = -0.14 * H + (0.55 * ((ts - b0) / dur) + 0.45 * ((ts - b0) / dur)) * 1.34 * H;
    const y = y0 - 1.5 * ch + (25 + 45 * hash2(a, 4)) * age;
    const i = Math.floor((x - ox) / cw), j = Math.floor((y - oy) / ch);
    if (i < 0 || j < 0 || i >= cols || j >= rows) continue;
    const k = j * cols + i, k4 = k * 4;
    if (bg[k4 + 3] > 10) continue;
    const q = age / life;
    const v = 1 - q;
    fg[k4] = 255 * lerp(1, 0.45, q) * v; fg[k4 + 1] = 255 * lerp(0.5, 0.36, q) * v; fg[k4 + 2] = 255 * lerp(0.16, 0.33, q) * v;
    fg[k4 + 3] = ASHG[(hash2(a, 9) * 6) | 0];
  }
}

// separable box blur, twice: a soft gaussian-ish bloom on the cell grid
function blurPass(src, dst, w, h, rad, horiz) {
  const inv = 1 / (2 * rad + 1);
  if (horiz) {
    for (let y = 0; y < h; y++) {
      for (let c = 0; c < 3; c++) {
        let s = 0;
        const row = y * w;
        for (let x = -rad; x <= rad; x++) s += src[(row + Math.min(w - 1, Math.max(0, x))) * 3 + c];
        for (let x = 0; x < w; x++) {
          dst[(row + x) * 3 + c] = s * inv;
          s += src[(row + Math.min(w - 1, x + rad + 1)) * 3 + c] - src[(row + Math.max(0, x - rad)) * 3 + c];
        }
      }
    }
  } else {
    for (let x = 0; x < w; x++) {
      for (let c = 0; c < 3; c++) {
        let s = 0;
        for (let y = -rad; y <= rad; y++) s += src[(Math.min(h - 1, Math.max(0, y)) * w + x) * 3 + c];
        for (let y = 0; y < h; y++) {
          dst[(y * w + x) * 3 + c] = s * inv;
          s += src[(Math.min(h - 1, y + rad + 1) * w + x) * 3 + c] - src[(Math.max(0, y - rad) * w + x) * 3 + c];
        }
      }
    }
  }
}
function blurGlow() {
  // 2x2 average down to the half grid (edge cells repeat), then the same two box passes each way
  // at half the radius: a quarter of the cells, about the same spread once it is scaled back up
  for (let y = 0; y < gh; y++) {
    const y0 = Math.min(rows - 1, y * 2), y1 = Math.min(rows - 1, y * 2 + 1);
    for (let x = 0; x < gw; x++) {
      const x0 = Math.min(cols - 1, x * 2), x1 = Math.min(cols - 1, x * 2 + 1);
      const a = (y0 * cols + x0) * 3, b = (y0 * cols + x1) * 3, c = (y1 * cols + x0) * 3, d = (y1 * cols + x1) * 3, o = (y * gw + x) * 3;
      hsrc[o] = (gsrc[a] + gsrc[b] + gsrc[c] + gsrc[d]) * 0.25;
      hsrc[o + 1] = (gsrc[a + 1] + gsrc[b + 1] + gsrc[c + 1] + gsrc[d + 1]) * 0.25;
      hsrc[o + 2] = (gsrc[a + 2] + gsrc[b + 2] + gsrc[c + 2] + gsrc[d + 2]) * 0.25;
    }
  }
  blurPass(hsrc, htmp, gw, gh, 2, true);
  blurPass(htmp, hsrc, gw, gh, 1, false);
  blurPass(hsrc, htmp, gw, gh, 1, true);
  blurPass(htmp, hsrc, gw, gh, 1, false);
  const n = gw * gh;
  for (let k = 0; k < n; k++) {
    const k3 = k * 3, k4 = k * 4;
    const r = hsrc[k3] * 0.7, g = hsrc[k3 + 1] * 0.7, b = hsrc[k3 + 2] * 0.7;
    glow[k4] = r > 1 ? 255 : r * 255; glow[k4 + 1] = g > 1 ? 255 : g * 255; glow[k4 + 2] = b > 1 ? 255 : b * 255; glow[k4 + 3] = 255;
  }
}

function upload() {
  const fresh = texW !== cols || texH !== rows;
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texFg);
  if (fresh) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, fg);
  else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, cols, rows, gl.RGBA, gl.UNSIGNED_BYTE, fg);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texBg);
  if (fresh) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, bg);
  else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, cols, rows, gl.RGBA, gl.UNSIGNED_BYTE, bg);
  if (fresh) { texW = cols; texH = rows; glowFresh = true; }
  if (glowFresh) {
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, texGlow);
    if (fresh) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gw, gh, 0, gl.RGBA, gl.UNSIGNED_BYTE, glow);
    else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gw, gh, gl.RGBA, gl.UNSIGNED_BYTE, glow);
    glowFresh = false;
  }
  gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, texAtlas);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

// ---------------------------------------------------------------- the cursor layer: arrow, poke ring, ash
const ARROW = [[0, 0], [0, 17], [4.2, 13.2], [7, 19.6], [9.6, 18.5], [6.9, 12.3], [12.2, 12.3]];
const ptr = { x: -1, y: -1, has: false, mouse: false, overSkip: false, spd: 0, vx: 0, lt: 0, lx: 0, ly: 0, moved: -9 };
let ashFrom = null; // where the cursor was at DROP
let fxDirty = true, fxBox = null;
function arrowPath(c, x, y, s) {
  c.beginPath();
  for (let i = 0; i < ARROW.length; i++) { const p = ARROW[i]; if (i) c.lineTo(x + p[0] * s, y + p[1] * s); else c.moveTo(x + p[0] * s, y + p[1] * s); }
  c.closePath();
}
function inArrow(px, py) {
  let ins = false;
  for (let i = 0, j = ARROW.length - 1; i < ARROW.length; j = i++) {
    const [xi, yi] = ARROW[i], [xj, yj] = ARROW[j];
    if ((yi > py) !== (yj > py) && px < (xj - xi) * (py - yi) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}
const ASHP = [];
for (let y = 0.8; y < 19.5; y += 1.6) for (let x = 0.8; x < 12; x += 1.6) if (inArrow(x, y)) ASHP.push([x, y]);
function drawFx(t, cursorPos) {
  const c = fctx;
  const s = dpr;
  if (fxBox) c.clearRect(fxBox[0], fxBox[1], fxBox[2], fxBox[3]);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const grow = (x, y, r) => { x0 = Math.min(x0, x - r); y0 = Math.min(y0, y - r); x1 = Math.max(x1, x + r); y1 = Math.max(y1, y + r); };
  c.save();
  c.scale(s, s);
  // poke rings
  for (const e of SCH.ev) {
    const dt = t - e.t;
    if (dt < 0 || dt > 0.5) continue;
    let ex = e.x, ey = e.y;
    if (ex == null) { ex = ECX + (P.icx + P.lx) * P.z + 0.3 * P.R * P.z; ey = ECY + (P.icy + P.ly) * P.z + 0.14 * P.R * P.z; }
    const touchRing = touchy || (!e.auto && e.x != null && !ptr.mouse);
    const rad = (touchRing ? 16 : 10) + 6 * easeOut(dt / 0.5);
    c.globalAlpha = (1 - dt / 0.5) * 0.95;
    c.strokeStyle = e.type === 'click' ? '#ff5a4e' : '#ff4b4b';
    c.lineWidth = (e.type === 'click' ? 2 : 1.5) + (touchRing ? 0.75 : 0);
    c.beginPath(); c.arc(ex, ey, rad, 0, Math.PI * 2); c.stroke();
    grow(ex, ey, rad + 3);
  }
  c.globalAlpha = 1;
  // the arrow, until DROP (never on a touch screen: there the pokes show as fingertip rings)
  if (cursorPos && t < SCH.drop && !touchy) {
    arrowPath(c, cursorPos[0], cursorPos[1], 1);
    c.fillStyle = '#fff'; c.fill();
    c.lineWidth = 1; c.strokeStyle = '#111'; c.stroke();
    grow(cursorPos[0] + 6, cursorPos[1] + 10, 14);
  }
  // ...then ash, drifting up and right, red hot and cooling
  if (ashFrom && t >= SCH.drop) {
    const bd = t - SCH.drop;
    for (let p = 0; p < ASHP.length; p++) {
      const life = 0.9 + 0.8 * hash2(p, 11);
      if (bd > life) continue;
      const q = bd / life;
      const sp = 0.6 + 0.8 * hash2(p, 12);
      const x = ashFrom[0] + ASHP[p][0] + (40 * sp + (hash2(p, 13) - 0.5) * 40) * bd + Math.sin(bd * 5 + p) * 2;
      const y = ashFrom[1] + ASHP[p][1] + (-90 * sp + (hash2(p, 14) - 0.5) * 30) * bd;
      const hot = q < 0.12 ? 1 : 1 - (q - 0.12) / 0.88;
      const r = 255, g2 = Math.round(80 + 170 * Math.max(0, 1 - q * 6) + 40 * hot), b2 = Math.round(40 + 200 * Math.max(0, 1 - q * 8));
      c.globalAlpha = Math.max(0, 1 - q * q);
      c.fillStyle = `rgb(${Math.round(r * (0.35 + 0.65 * hot))},${Math.round(g2 * (0.3 + 0.7 * hot))},${Math.round(b2 * (0.3 + 0.7 * hot))})`;
      c.fillRect(x - 1.5, y - 1.5, 3, 3);
      grow(x, y, 4);
    }
    c.globalAlpha = 1;
  }
  c.restore();
  fxBox = x0 < Infinity ? [Math.floor(x0 * s) - 2, Math.floor(y0 * s) - 2, Math.ceil((x1 - x0) * s) + 4, Math.ceil((y1 - y0) * s) + 4] : null;
}

// ---------------------------------------------------------------- input
let tNow = 0;
function bindInput() {
  let swipe = null;
  on(gate, 'pointermove', (e) => {
    // every sample the browser has, so a fast flick is not missed between frames
    const list = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
    const n = list && list.length ? list.length : 0;
    for (let q = 0; q <= n; q++) {
      const ev = q < n ? list[q] : e;
      if (q === n && n) break;
      const ts = ev.timeStamp || performance.now();
      const dtp = (ts - ptr.lt) / 1000;
      if (ptr.lt && dtp > 0.0005 && dtp < 0.1) {
        const vx = (ev.clientX - ptr.lx) / dtp, vy = (ev.clientY - ptr.ly) / dtp;
        const sp = Math.sqrt(vx * vx + vy * vy);
        if (sp > ptr.spd) { ptr.spd = sp; ptr.vx = vx; }
      }
      ptr.lt = ts; ptr.lx = ev.clientX; ptr.ly = ev.clientY;
    }
    ptr.x = e.clientX; ptr.y = e.clientY; ptr.has = true; ptr.moved = tNow;
    ptr.mouse = e.pointerType === 'mouse';
    ptr.overSkip = e.target === skipEl;
    // a quick vertical flick skips (like trying to scroll); a slower drag just steers the gaze
    if (swipe && e.pointerType !== 'mouse') {
      const dy = Math.abs(e.clientY - swipe[1]), dx = Math.abs(e.clientX - swipe[0]);
      if (performance.now() - swipe[2] > 350) swipe = null;
      else if (dy > 60 && dy > 1.5 * dx) { swipe = null; skipToBurn(tNow); }
    }
  }, { passive: true });
  on(gate, 'pointerdown', (e) => {
    if (e.target === skipEl) return;
    if (e.button && e.button !== 0) return;
    ptr.x = e.clientX; ptr.y = e.clientY; ptr.has = true; ptr.mouse = e.pointerType === 'mouse'; ptr.moved = tNow;
    ptr.lt = e.timeStamp || performance.now(); ptr.lx = e.clientX; ptr.ly = e.clientY;
    if (e.pointerType !== 'mouse') swipe = [e.clientX, e.clientY, performance.now()];
    poke(e.clientX, e.clientY);
  });
  // a lifted finger lets the gaze drift slowly back to the middle
  const lift = (e) => { swipe = null; if (e.pointerType !== 'mouse') { ptr.has = false; ptr.lt = 0; } };
  on(gate, 'pointerup', lift, { passive: true });
  on(gate, 'pointercancel', lift, { passive: true });
  on(gate, 'pointerleave', (e) => { if (e.pointerType === 'mouse') { ptr.has = false; ptr.lt = 0; } }, { passive: true });
  on(gate, 'wheel', (e) => { e.preventDefault(); skipToBurn(tNow); }, { passive: false });
  on(gate, 'touchmove', (e) => { e.preventDefault(); }, { passive: false });
  on(gate, 'contextmenu', (e) => { e.preventDefault(); });
  on(window, 'keydown', (e) => {
    if (!gate || gate.classList.contains('is-burning')) return;
    const k = e.key;
    if (k === 'Escape' || (k === 'Enter' && e.target !== skipEl)) { e.preventDefault(); e.stopPropagation(); skipToBurn(tNow); }
    else if (k === ' ' && e.target !== skipEl) { e.preventDefault(); poke(null, null); }
    else if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(k)) e.preventDefault();
  }, true);
  on(skipEl, 'click', (e) => { e.stopPropagation(); skipToBurn(tNow); });
  on(window, 'resize', () => { clearTimeout(rsT); rsT = setTimeout(() => { try { layout(); } catch (err) { fail(err); } }, 120); }, { passive: true });
}
let rsT = 0;
function poke(x, y) {
  if (TFIX !== null || SCH.reel) return;
  SCH.lastAct = tNow;
  userPoked = true;
  if (addPoke(tNow, false, x, y)) {
    if (SCH.auto && SCH.ev.length < 4) SCH.nextAuto = tNow + GAPS[SCH.ev.length];
    if (hintEl) hintEl.classList.remove('is-on');
    hintGone = true;
  }
}

// ---------------------------------------------------------------- the loop
let userPoked = false;
let last = 0, clock = 0, lastRender = -1, dirty = true, burnFired = false, hintGone = false;
function simPointer(t, g0 = 0, gd = 1.4) {
  // the reel's cursor: wanders in from the lower right, then sits on the iris for the pokes
  const ex = ECX + 0.24 * A0, ey = ECY + 0.12 * A0;
  if (t < g0 + gd) { const q = smooth((t - g0) / gd); return [lerp(W * 0.82, ex, q), lerp(H * 0.86, ey, q)]; }
  const c1 = SCH.ev.find((e) => e.type === 'click');
  if (c1 && t > c1.t - 0.6) { const q = smooth((t - c1.t + 0.6) / 0.5); return [lerp(ex, ECX + 0.02 * A0, q), lerp(ey, ECY + 0.04 * A0, q)]; }
  return [ex, ey];
}
// the eye's live state: a gaze spring (critically damped, a hair of overshoot), proximity, twitch, calm, breath
const M = { gx: 0, gy: 0, vx: 0, vy: 0, prox: 0, calm: 1, twitch: 0, tj: 0, breath: 0, lastTw: -9 };
function springTo(tx, ty, dt, w, zeta) {
  // semi-implicit Euler in small steps: stable and frame-rate independent
  let rem = dt;
  while (rem > 1e-6) {
    const h = Math.min(rem, 1 / 240);
    M.vx += (w * w * (tx - M.gx) - 2 * zeta * w * M.vx) * h;
    M.vy += (w * w * (ty - M.gy) - 2 * zeta * w * M.vy) * h;
    M.gx += M.vx * h; M.gy += M.vy * h;
    rem -= h;
  }
}
function gazeTarget(px, py) {
  // soft-saturating: the eye tracks closely near itself and stops short of rolling out of its socket
  const dx = (px - ECX) / (1.05 * A0), dy = (py - ECY) / (0.75 * A0);
  return [dx / Math.sqrt(1 + dx * dx), dy / Math.sqrt(1 + dy * dy)];
}
function proxOf(px, py) {
  const dx = (px - ECX) / A0, dy = (py - ECY) / (0.7 * A0);
  return 1 - sstep(0.3, 1.35, Math.sqrt(dx * dx + dy * dy));
}
function loop(now) {
  if (!alive) return;
  raf = requestAnimationFrame(loop);
  try {
    const j0 = DBG ? performance.now() : 0;
    const dt = Math.min(0.2, Math.max(0, (now - last) / 1000));
    last = now;
    if (TFIX !== null) {
      // frozen clock: simulate the idle (or reel) timeline up to TFIX
      if (clock !== TFIX) {
        clock = TFIX;
        if (!SCH.reel) { SCH.ev = []; SCH.auto = false; SCH.drop = SCH.hold = SCH.burn0 = SCH.end = Infinity; SCH.burnDur = BURN_DUR; for (let s = 0; s <= TFIX + 1e-6; s += 0.01) autoRun(s); }
        dirty = true;
      }
    } else clock += dt;
    const t = clock;
    tNow = t;
    if (TFIX === null) autoRun(t);
    // gaze: follows the pointer with a 0.2 s lag, stops at DROP
    let cur = null;
    if (TFIX !== null) cur = simPointer(t);
    else if (ptr.has && ptr.mouse && !ptr.overSkip) cur = [ptr.x, ptr.y];
    else if (!ptr.mouse && !userPoked && t < SCH.drop && t >= IDLE - 0.7) cur = simPointer(t, IDLE - 0.7, 0.7); // the idle ghost: the reel's arrow does the poking, until a real tap
    const gpt = TFIX !== null || (cur && !ptr.has) ? cur : (ptr.has ? [ptr.x, ptr.y] : null);
    if (cur) for (let q = 0; q < SCH.ev.length; q++) { const e = SCH.ev[q]; if (e.auto && e.x == null && t - e.t < 0.05) { e.x = cur[0]; e.y = cur[1]; } }
    if (t < SCH.drop) {
      let tx, ty;
      if (gpt) [tx, ty] = gazeTarget(gpt[0], gpt[1]);
      else if (ptr.mouse || !touchy) { tx = Math.sin(t * 0.7) * 0.35; ty = Math.sin(t * 0.43) * 0.3; }
      else { tx = 0; ty = 0; } // finger lifted: back to the middle
      const proxT = gpt ? proxOf(gpt[0], gpt[1]) : 0;
      const tracking = !!(gpt && (ptr.has || TFIX !== null || cur));
      if (TFIX !== null) {
        M.gx = tx; M.gy = ty; M.vx = M.vy = 0; M.prox = proxT; M.calm = 1; M.twitch = 0; M.tj = 0; M.breath = t * 2 * Math.PI / 3.4;
      } else {
        // tracking: about 0.07 s behind the cursor with a slight overshoot; released: a slow drift home
        if (tracking) springTo(tx, ty, dt, 24, 0.72); else springTo(tx, ty, dt, 5, 0.95);
        M.prox += (proxT - M.prox) * (1 - Math.exp(-dt / 0.14));
        // a fast flick makes it twitch; when the cursor stops it relaxes into a slow breath
        const flick = ptr.spd / Math.max(600, Math.min(W, H));
        M.twitch *= Math.exp(-dt / 0.085);
        if (flick > 2.4 && t - M.lastTw > 0.28) { M.twitch = 1; M.lastTw = t; M.tj = ptr.vx > 0 ? 1 : -1; }
        const still = ptr.has && ptr.mouse ? t - ptr.moved : 9;
        M.calm += ((still > 0.6 ? 1 : 0) - M.calm) * (1 - Math.exp(-dt / (still > 0.6 ? 0.9 : 0.12)));
        M.breath += dt * 2 * Math.PI / 3.4;
      }
      ashFrom = cur;
    } else {
      // after DROP the glare stops following; the springs just settle
      if (TFIX === null) { springTo(M.gx, M.gy, dt, 24, 1); M.prox *= Math.exp(-dt / 0.2); M.twitch *= Math.exp(-dt / 0.085); }
    }
    ptr.spd = 0;
    P.gx = M.gx; P.gy = M.gy;
    // hint
    if (hintEl && !hintGone) {
      if (t > 0.7 && t < SCH.drop) hintEl.classList.add('is-on');
      if (t >= SCH.drop) { hintEl.classList.remove('is-on'); hintGone = true; }
    }
    if (t >= SCH.burn0 && !burnFired) {
      burnFired = true;
      gate.classList.add('is-burning', 'is-out');
      html.classList.add('gate-burning');
      resolveBurning();
    }
    // glyph grid every display frame (the bloom refreshes at about 30 Hz inside render)
    if (TFIX === null || dirty) {
      state(t);
      render(t);
      upload();
      lastRender = t; dirty = false;
    }
    drawFx(t, cur);
    if (TFIX === null && t >= SCH.end) finish();
    if (DBG) (window.__eyeMs = window.__eyeMs || []).push(performance.now() - j0);
  } catch (err) { fail(err); }
}

// reduced motion: a still sleepy eye for a moment, then a plain fade
function reducedRun() {
  P.gx = 0; P.gy = 0;
  state(0.6); render(0.6); upload();
  setTimeout(() => {
    if (!gate) return;
    gate.classList.add('is-fading');
    resolveBurning();
    setTimeout(finish, 420);
  }, 900);
}

try { start(); } catch (err) { fail(err); }
if (DBG) window.__eyeFrame = (t, n) => { const a = performance.now(); for (let i = 0; i < n; i++) { state(t); render(t); upload(); } gl.finish(); return { ms: (performance.now() - a) / n, cols, rows }; };
if (DBG) window.__eyeBench = (t, n) => { const a = performance.now(); for (let i = 0; i < n; i++) { state(t); render(t); } const b = performance.now(); upload(); return { ms: (b - a) / n, cols, rows }; };
