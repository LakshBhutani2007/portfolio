/*
 * grains.js : MADE OF GRAINS particle engine (three r170, WebGL2, GPGPU). Built from DESIGN.md.
 * ---------------------------------------------------------------------------------------------
 * One persistent set of luminous grains (131K to 1M, never created or destroyed) springing between the
 * named forms of DESIGN.md Appendix A. Position and velocity live in ping-pong float textures
 * (GPUComputationRenderer, symplectic Euler, implicit damping). World units are CSS px at the focal
 * plane; camera FOV 35, D = (vh/2)/tan(17.5deg). Each form is a compact half-float texture indexed by
 * grain rank; grains a form does not use become the ambient dust (z -2400..-500, drifting 6 px/s),
 * computed in the shader, so 25 forms cost little GPU memory. Grains render additively into a HalfFloat
 * target, then one composite pass draws the deep field (domain-warped fog, light pool, floor glow,
 * dithered) and tone maps (1 - exp(-c * 1.35)); the foreground bokeh goes on top with normal blending.
 * Files: grains.js (engine + API), grains-forms.js (generators, FORMS, LIGHTS), shaders/grains-sim.js,
 * shaders/grains-render.js, grainimage.js (photo/video halftone material, separate module).
 *
 * API (matches the interface contract)
 *   const grains = await createGrains({ canvas, count, reducedMotion });   // null => no WebGL2 / float targets
 *     count: 'auto' (GPU check: 1024^2 discrete / Apple M, 512^2 Iris Xe / Radeon iGPU, 362^2 older Intel
 *            UHD and phones, 256^2 software)
 *            or a number of grains (snapped to 1M / 524K / 262K / 131K / 65K). Other options: size (texture
 *            side), loader (false = skip the loader), first (form shown first, default 'name'), adaptive
 *            (default true: if frames run > 24 ms for 2.5 s it lowers DPR, then silently draws a random 72% / 50%
 *            of the grains; never rebakes, never re-pours), resolve (default true), pixelRatio cap (1.75),
 *            maxDt, forms (extra or replacement FORMS entries), onDowngrade(stats).
 *   grains.tier / grains.count                    tier name and grain count
 *   grains.blend(a, b, t)                         scroll-scrubbed morph, t 0..1, reversible. Per grain stagger
 *                                                 (hash + the forms' order: text left to right, piles bottom up,
 *                                                 photos and crowds centre out, cubes by index), cubic bezier arcs
 *                                                 40-180 px off the straight path, shared swirl 4t(1-t)*0.9 rad,
 *                                                 60 px mid-flight turbulence. Moving grains turn sodium and streak.
 *                                                 When scrolling rests mid-morph for 0.3 s the blend resolves to the
 *                                                 nearer form (readable about 1 s after scroll stops; setResolve(false)
 *                                                 to hold mid-states). While many grains are in flight the grain
 *                                                 target renders at 60% resolution (75% on high tier), back to full at rest.
 *   grains.goTo(name, {duration})                 timed morph (ms if > 20, else s; default 1800) -> Promise
 *   grains.setPhase(name, key, value)             in-form scrubs (smoothed):
 *        'mock-users' lit 0..1 (word-of-mouth light-up order), dark 0..1 (go dark in reverse, 15% embers)
 *        'cubes-full' / 'cubes-empty' fill 0..1 (cube k full when fill > (k + 0.5) / 100; the frontier cube shimmers sodium)
 *        'heap-625' grow 0..1 (base heap swells 1.357x while the extra 150% lands from an orbit; default 1)
 *        'dcf' split 0..1 (the IPO column splits backward into 8 discounted bars; default 1)
 *        'crowd-2000' | 'crowd-1200' | 'crowd-1267' | 'crowd-40000' lit 0..1 (taillight grains; default 1)
 *        'village' walk 0..1 (six walkers along the path, households light as reached, trails draw)
 *        'portrait' turn 0..1 (yaw -18 to +18 deg, plus a slow drift)
 *        any form, 'gravity', 0|1 -> setGravity
 *   grains.setPointer(x, y, down, type?)          clientX/Y. Repel field 120 px (90 touch; touch only while down),
 *                                                 wind = pointer velocity * 0.035 * exp(-(d/160)^2) with curl swirl.
 *   grains.pointerLeave()
 *   grains.shock(x, y)                            ring 1400 px/s, 70 px thick, 1100 ms, +300 z kick; 250 ms cooldown, 3 rings
 *   grains.setScrollVelocity(v)                   px/s, positive = scrolling down. Call every frame while scrolling.
 *   grains.setGravity(on)                         letters crumble from the bottom and pile on the viewport bottom:
 *                                                 heightfield from the form's x histogram, 32 deg repose, 1D slot
 *                                                 transport so each letter keeps its mound, restitution 0.15,
 *                                                 friction 0.6, sodium-lit tops and teal shadow slopes. Wind stirs it.
 *   grains.rebuild()                              -> Promise. top of pile first, swirling columns, 2200 ms
 *   grains.onSettled(cb)                          cb('loaded' | 'pile' | 'rebuilt'); returns an unsubscribe fn
 *   grains.setCamera({yaw, pitch, dolly, truck})  ABSOLUTE per-key overrides (deg, x D, px). null for a key = back
 *                                                 to auto (each form's hold camera, blended by blend()). setCamera(null) clears all.
 *                                                 While an anchored form dominates, overrides fade out so it lands on its rect.
 *   grains.setRest(name, t)                       t 0..1, smoothed (~0.4 s). For photo forms at rest: half the grains step
 *                                                 aside and the rest dim to 40% (about 20% light), a faint living texture
 *                                                 over the real <img>. 0 = full grain picture. Wind and shocks still act.
 *   grains.setLight(chapterId)                    DESIGN 2.4 light (section ids: hero, intro, mocklytics, column-seven,
 *                                                 absolute, hisaab, venture, receipts, field, now, off-duty, portrait,
 *                                                 contact). null = auto (follows the forms being blended). Lerps.
 *   grains.setQuietRects([[x, y, w, h], ...])     up to 4 CSS px rects; grains inside (24 px feather) render at 30%
 *   grains.setAnchor(name, {x, y, w, h} | null)   glue a form to a viewport rect (getBoundingClientRect), contain fit
 *                                                 at the form's hold camera; pass fit:'cover' to cover. Cheap: call on scroll.
 *   grains.setLoaderProgress(p)                   0..1, eased, never backwards, never still > 400 ms, at most ~0.4/s so it
 *                                                 stays a thin stream. Nothing draws until the name's anchor arrives (or
 *                                                 1.2 s), so the 10% ghost mould appears at its final hero size; each fill
 *                                                 level drops straight down a 12 px column, then slides sideways into place.
 *   grains.resize(), pause(), resume(), dispose() (resize is also automatic via ResizeObserver)
 *   grains.ready                                  Promise: every form baked.  grains.bakeProgress 0..1
 *   grains.stats()                                { fps, ms, size, count, pixelRatio, forms, mode }
 *   extras: place(name, {x, y, w, h, fit}), addForm(name, spec), setReducedMotion(bool), setResolve(bool), snap()
 *   Also exported: FORMS, LIGHTS, fromText, fromImage, fromPoints.
 *
 * FORMS (grains-forms.js): name, city, mock-dash, mock-users, lattice, pillar, cubes-empty, cubes-full, vortex,
 *   heap-250, stands, heap-625, numerals, numeral-4, numeral-6, numeral-1, crowd-2000, crowd-1200, crowd-1267,
 *   crowd-40000, village, iit, dcf, suit, offduty, portrait, signoff, resume-band. Image paths are page-relative.
 *   numeral-4 / -6 / -1 share one place: blend('numeral-4', 'numeral-6', t) flips like a departure board (rows top
 *   to bottom: the old row falls away and fades, the new row drops in from above).
 *
 * DRIVING IT FROM SCROLL (main.js)
 *   const grains = await createGrains({ canvas, reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches });
 *   if (!grains) document.documentElement.classList.add('no-webgl');
 *   grains.setLoaderProgress(0.3); ... grains.setLoaderProgress(1);
 *   grains.onSettled((what) => { if (what === 'loaded') startHero(); if (what === 'pile') showRebuildButton(); });
 *   // a pinned chapter: hold, then morph across the last 30% of the pin and the first 15% of the next
 *   ScrollTrigger.create({ trigger: '#mocklytics', start: 'top top', end: '+=260%', pin: true, scrub: 0.8,
 *     onUpdate(s) {
 *       const p = s.progress;
 *       grains.blend('mock-dash', 'mock-users', clamp((p - 0.4) / 0.15));
 *       grains.setPhase('mock-users', 'lit', clamp((p - 0.45) / 0.3));
 *       grains.setPhase('mock-users', 'dark', clamp((p - 0.75) / 0.25));
 *     } });
 *   grains.setAnchor('city', cityFigure.getBoundingClientRect());   // on scroll + resize: photos, h1, sign-off
 *   grains.setQuietRects(textBlocks.map((el) => { const r = el.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; }));
 *   grains.setScrollVelocity(lenisVelocityPxPerSecond);
 *   addEventListener('pointermove', (e) => grains.setPointer(e.clientX, e.clientY, e.buttons > 0, e.pointerType));
 *   addEventListener('pointerdown', (e) => { if (!e.target.closest('a,button')) grains.shock(e.clientX, e.clientY); });
 *   finale: grains.setGravity(true); rebuildButton.onclick = () => grains.rebuild();
 */

import * as THREE from 'three';
import { GPUComputationRenderer } from 'three/addons/misc/GPUComputationRenderer.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { buildSimShaders } from './shaders/grains-sim.js';
import { pointsVertex, pointsFragment, compositeVertex, compositeFragment, bokehVertex, bokehFragment } from './shaders/grains-render.js';
import { FORMS, LIGHTS, mulberry32, hashU, clamp, loadGrainFont, fromText, fromImage, fromPoints, SL } from './grains-forms.js';

export { FORMS, LIGHTS, fromText, fromImage, fromPoints };

const SIZES = [1024, 724, 512, 362, 256];
const FOV = 35;
const TAN = Math.tan((FOV / 2) * Math.PI / 180);
const DEG = Math.PI / 180;

const COLORS = {
  headlight: '#E6E7EE', warm: '#F2E2CF', sodium: '#F2A04F', ember: '#B8582A', glint: '#FFFFFF',
  taillight: '#FF3D2E', bokeh: '#FFE6C8', tealGlow: '#16313A', floor: '#24190C',
};

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const idle = () => new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(() => r(), { timeout: 200 }) : setTimeout(r, 30)));
function hexVec(c) {
  if (Array.isArray(c)) return new THREE.Vector3(c[0], c[1], c[2]);
  const s = String(c).replace('#', '');
  const n = parseInt(s.length === 3 ? s.split('').map((x) => x + x).join('') : s, 16);
  return new THREE.Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

async function countingSort(keys, inIdx, outIdx, bins) {
  const cnt = new Uint32Array(bins);
  const n = inIdx.length;
  for (let i = 0; i < n; i++) { if ((i & 32767) === 0 && SL.over()) await SL.yield(); cnt[keys[inIdx[i]]]++; }
  let s = 0;
  for (let b = 0; b < bins; b++) { const c = cnt[b]; cnt[b] = s; s += c; }
  for (let i = 0; i < n; i++) { if ((i & 32767) === 0 && SL.over()) await SL.yield(); const id = inIdx[i]; outIdx[cnt[keys[id]]++] = id; }
}
// sort points into equal-count x columns, then by y inside each column: rank j lands at the same
// (x, y) quantile in every coherent form, so morphs flow instead of exploding. Time-sliced.
async function coherentOrder(pos, C) {
  const buckets = Math.max(8, Math.round(Math.sqrt(C) / 10));
  let minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
  for (let i = 0; i < C; i++) {
    if ((i & 32767) === 0 && SL.over()) await SL.yield();
    const x = pos[i * 4], y = pos[i * 4 + 1];
    if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y;
  }
  const sx = 65535 / Math.max(1e-6, maxx - minx), sy = 65535 / Math.max(1e-6, maxy - miny);
  const kx = new Uint16Array(C), ky = new Uint16Array(C);
  for (let i = 0; i < C; i++) { if ((i & 32767) === 0 && SL.over()) await SL.yield(); kx[i] = ((pos[i * 4] - minx) * sx) | 0; ky[i] = ((pos[i * 4 + 1] - miny) * sy) | 0; }
  const idx = new Uint32Array(C), tmp = new Uint32Array(C);
  for (let i = 0; i < C; i++) { if ((i & 65535) === 0 && SL.over()) await SL.yield(); idx[i] = i; }
  await countingSort(kx, idx, tmp, 65536);
  const bk = new Uint16Array(C);
  for (let r = 0; r < C; r++) { if ((r & 32767) === 0 && SL.over()) await SL.yield(); bk[tmp[r]] = Math.min(buckets - 1, Math.floor((r * buckets) / C)); }
  for (let i = 0; i < C; i++) { if ((i & 65535) === 0 && SL.over()) await SL.yield(); idx[i] = i; }
  await countingSort(ky, idx, tmp, 65536);
  await countingSort(bk, tmp, idx, buckets);
  return idx;
}

function detectTier(gl) {
  let name = '';
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || '');
  } catch (e) { /* ignore */ }
  const ua = navigator.userAgent || '';
  const touchMac = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || touchMac || Math.min(screen.width, screen.height) < 560;
  let tier = 'mid', size = 512;
  if (/SwiftShader|llvmpipe|Software|Basic Render/i.test(name)) { tier = 'software'; size = 256; }
  else if (mobile) { tier = 'mobile'; size = /Apple GPU|Adreno \(TM\) (7[3-9]\d|8\d\d)|Mali-G7[1-9]|Mali-G[7-9]\d\d|Immortalis/i.test(name) && devicePixelRatio >= 3 ? 512 : 362; }
  else if (/Apple M\d|RTX|GTX (9[6-9]0|10[6-8]0|16\d0)|Radeon RX|Radeon Pro|Quadro|Arc A[5-7]|RX \d{4}|Apple GPU/i.test(name)) { tier = 'high'; size = 1024; }
  else if (/Iris\(R\) Xe|Iris Xe|Radeon\(TM\)|Radeon Graphics|Vega|Arc|GeForce MX/i.test(name)) { tier = 'mid'; size = 512; }
  else if (/Intel|UHD|HD Graphics/i.test(name)) { tier = 'low'; size = 362; }
  return { tier, size, name, mobile };
}
function sizeFromCount(count) {
  let best = SIZES[0], bd = Infinity;
  for (const s of SIZES) { const d = Math.abs(s * s - count); if (d < bd) { bd = d; best = s; } }
  return best;
}
function floatTargetsWork(renderer) {
  try {
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.FloatType, depthBuffer: false });
    const q = new FullScreenQuad(new THREE.ShaderMaterial({
      vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'void main(){ gl_FragColor = vec4(1.5, -2.0, 0.25, 1.0); }',
    }));
    renderer.setRenderTarget(rt);
    q.render(renderer);
    const out = new Float32Array(4);
    renderer.readRenderTargetPixels(rt, 0, 0, 1, 1, out);
    renderer.setRenderTarget(null);
    q.material.dispose(); q.dispose(); rt.dispose();
    return Math.abs(out[0] - 1.5) < 0.01 && Math.abs(out[1] + 2) < 0.01;
  } catch (e) { return false; }
}
function makeNoiseTexture() {
  const S = 128, data = new Uint8Array(S * S * 4);
  const R = mulberry32(11);
  const layer = (cells) => {
    const g = new Float32Array(cells * cells);
    for (let i = 0; i < g.length; i++) g[i] = R();
    const sm = (t) => t * t * (3 - 2 * t);
    return (x, y) => {
      const fx = (x / S) * cells, fy = (y / S) * cells, ix = Math.floor(fx), iy = Math.floor(fy);
      const tx = sm(fx - ix), ty = sm(fy - iy);
      const at = (a, b) => g[(((b % cells) + cells) % cells) * cells + (((a % cells) + cells) % cells)];
      const a = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * tx;
      const b = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * tx;
      return a + (b - a) * ty;
    };
  };
  const L = [layer(2), layer(4), layer(8), layer(16), layer(32)];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = (y * S + x) * 4;
    const f = (o) => L[o](x, y) * 0.6 + L[o + 1](x, y) * 0.3 + L[Math.min(4, o + 2)](x, y) * 0.1;
    data[k] = f(0) * 255; data[k + 1] = f(1) * 255; data[k + 2] = f(2) * 255; data[k + 3] = 255;
  }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
// glyphs from empty to dense; drawn once into a one-row atlas for the ASCII pass
const GLYPHS = [' ', '.', '\u00b7', ':', '-', '~', '=', '+', '*', 'x', 'o', '%', '#', 'L', '&', '@'];
function glyphAtlas() {
  const gw = 32, gh = 48, c = document.createElement('canvas');
  c.width = gw * GLYPHS.length; c.height = gh;
  const g = c.getContext('2d');
  const draw = () => {
    g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '600 40px "Mona Sans", ui-monospace, monospace';
    GLYPHS.forEach((ch, i) => g.fillText(ch, i * gw + gw / 2, gh / 2 + 2));
    t.needsUpdate = true;
  };
  const t = new THREE.CanvasTexture(c);
  t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = false;
  draw();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(draw).catch(() => {});
  return t;
}

function halfTex(data, W) {
  const t = new THREE.DataTexture(data, W, W, THREE.RGBAFormat, data instanceof Uint16Array ? THREE.HalfFloatType : THREE.FloatType);
  t.internalFormat = 'RGBA16F';
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

// critically damped spring helper
function spring(state, target, omega, dt) {
  const x = state.x - target;
  const v = state.v;
  const exp = Math.exp(-omega * dt);
  state.x = target + (x + (v + omega * x) * dt) * exp;
  state.v = (v - omega * (v + omega * x) * dt) * exp;
}

// ------------------------------------------------------------------------------------------------
export async function createGrains(options = {}) {
  const canvas = options.canvas;
  if (!canvas || typeof WebGL2RenderingContext === 'undefined') return null;
  const _T = [['start', performance.now()]];
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!options.preserveDrawingBuffer });
  } catch (e) { return null; }
  const gl = renderer.getContext();
  if (!(gl instanceof WebGL2RenderingContext)) { renderer.dispose(); return null; }
  if (!renderer.extensions.get('EXT_color_buffer_float') || !floatTargetsWork(renderer)) { renderer.dispose(); return null; }
  renderer.autoClear = false;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  _T.push(['renderer+floatcheck', performance.now()]);

  const det = detectTier(gl);
  const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  let N = options.size ? sizeFromCount(options.size * options.size) : (typeof options.count === 'number' ? sizeFromCount(options.count) : det.size);
  while (N > maxTex) N = SIZES[SIZES.indexOf(N) + 1] || 256;
  const pointMax = (gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE) || [1, 64])[1];
  const tallName = () => S.vw < 761 || (document.documentElement.classList.contains('pad') && S.vw <= S.vh);
  const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

  const cfgs = Object.assign({}, FORMS, options.forms || {});
  const S = {
    reduced: !!options.reducedMotion, maxDt: options.maxDt || 1 / 30,
    // laptop iGPUs: soft grains look the same at DPR 1 and the fill-rate saving is large; discrete GPUs keep up to 1.75
    prCap: options.pixelRatio || ((det.tier === 'mid' || det.tier === 'low') ? 1 : 1.5), pr: 1,
    adaptive: options.adaptive !== false,
    time: 0, last: 0, raf: 0, running: false, disposed: false, lost: false, userPaused: false,
    vw: 1, vh: 1, D: 1000, narrow: false, // narrow: two-line name (phones, and tablets held upright)
    forms: new Map(), baking: new Map(), order: options.only || Object.keys(cfgs).filter((n) => !cfgs[n].world), bakeQ: Promise.resolve(), baked: 0,
    anchors: {}, places: {}, phases: {},
    slotA: 'name', slotB: 'name', t: 0, tScroll: 0, tween: null, lastBlend: -9, morphClock: 0, resolve: options.resolve !== false,
    rs: 1, motionT: 1, thin: 1, rest: {}, restS: {}, loaderReady: options.loader === false, anchorWaitT: 0,
    mode: 'load', fill: 0, fillTarget: 0, fillStill: 0, settleT: 0, windOn: 0, windDelay: 0,
    attach: 1, keyMode: 0, gravityT: 0, settledCbs: [], rebuildRes: null, pileSettleFired: false, globalAlpha: 1,
    cam: { yaw: { x: 0, v: 0 }, pitch: { x: 0, v: 0 }, dolly: { x: 1, v: 0 }, truck: { x: 0, v: 0 } },
    camOver: {}, par: { yaw: { x: 0, v: 0 }, pitch: { x: 0, v: 0 } },
    light: null, lightCur: null,
    lens: { s: 0, target: 0, x: 0, y: 0, fresh: true },
    ptr: { active: 0, target: 0, x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0, down: false, type: coarse ? 'touch' : 'mouse', seen: false, last: 0, ndcX: 0, ndcY: 0 },
    shocks: [], shockI: 0, lastShock: -1,
    scrollV: 0, scrollSet: false, scrollOff: 0,
    quiet: [],
    perf: { acc: 0, frames: 0, ema: 16.7, slowFor: 0, actions: 0, cooldown: 4, fps: 60, ms: 16.7 },
  };

  const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 40000);
  const baseCam = new THREE.PerspectiveCamera(FOV, 1, 1, 40000);
  const scene = new THREE.Scene();
  const bokehScene = new THREE.Scene();
  const noiseTex = makeNoiseTexture();
  _T.push(['noise', performance.now()]);
  const dummy = new THREE.DataTexture(new Float32Array(4), 1, 1, THREE.RGBAFormat, THREE.FloatType);
  dummy.needsUpdate = true;
  // pile heightfield (r, world px) and slot x (g) per column; half float so linear filtering is core WebGL2
  const pileData = new Float32Array(512 * 2);
  const pileTex = new THREE.DataTexture(pileData, 512, 1, THREE.RGFormat, THREE.FloatType);
  pileTex.internalFormat = 'RG16F';
  pileTex.minFilter = pileTex.magFilter = THREE.LinearFilter;
  pileTex.needsUpdate = true;
  const sim = buildSimShaders();
  // loader release times per fill level (the stream drops each level at its own time)
  const relData = new Float32Array(256).fill(1e9);
  const relTex = new THREE.DataTexture(relData, 256, 1, THREE.RedFormat, THREE.FloatType);
  relTex.minFilter = relTex.magFilter = THREE.NearestFilter;
  relTex.needsUpdate = true;

  // uniforms shared by sim and render
  const SU = {
    uTime: { value: 0 }, uDt: { value: 1 / 60 },
    uDustMat: { value: new THREE.Matrix4() }, uView: { value: new THREE.Vector4(TAN, 1, 1000, 1000) },
    uFloor: { value: new THREE.Vector4(-500, TAN, 0, 0) }, uRes: { value: new THREE.Vector2(1, 1) },
    tPile: { value: pileTex }, uCA: { value: 0 }, uCB: { value: 0 }, tRelease: { value: relTex }, uFlip: { value: 0 },
    tA: { value: dummy }, tB: { value: dummy }, xA: { value: dummy }, xB: { value: dummy },
    uA: { value: Array.from({ length: 7 }, () => new THREE.Vector4()) },
    uB: { value: Array.from({ length: 7 }, () => new THREE.Vector4()) },
    uMatA: { value: new THREE.Matrix4() }, uMatB: { value: new THREE.Matrix4() },
    uReduced: { value: 0 }, uMode: { value: 1 }, uFill: { value: 0 }, uLoad: { value: new THREE.Vector4() },
    uMorphTime: { value: 0 },
  };

  let G = null;
  // CPU side of a tier (rank permutation, start positions), time-sliced
  async function prepareGPU(size) {
    const total = size * size;
    const R = mulberry32(1234);
    const ranks = new Float32Array(total);
    const pos = new Float32Array(total * 4);
    SL.begin();
    for (let i = 0; i < total; i++) { if ((i & 65535) === 0 && SL.over()) await SL.yield(); ranks[i] = i; }
    for (let i = total - 1; i > 0; i--) {
      if ((i & 32767) === 0 && SL.over()) await SL.yield();
      const j = Math.floor(R() * (i + 1)); const t = ranks[i]; ranks[i] = ranks[j]; ranks[j] = t;
    }
    // start: every grain somewhere in the dust volume or the stream reservoir (springs pull them in)
    for (let i = 0; i < total; i++) {
      if ((i & 32767) === 0 && SL.over()) await SL.yield();
      pos[i * 4] = (R() - 0.5) * S.vw * 2.5;
      pos[i * 4 + 1] = S.vh * 0.5 * (0.6 + R() * 2) * (R() < 0.5 ? 1 : -1);
      pos[i * 4 + 2] = -500 - R() * 1900;
      pos[i * 4 + 3] = 1;
    }
    return { size, ranks, pos };
  }
  function buildGPU(size, pre) {
    const total = size * size;
    const gpu = new GPUComputationRenderer(size, size, renderer);
    const pos0 = gpu.createTexture(), vel0 = gpu.createTexture();
    const ranks = pre.ranks;
    const seed = new THREE.DataTexture(ranks, size, size, THREE.RedFormat, THREE.FloatType);
    seed.minFilter = seed.magFilter = THREE.NearestFilter;
    seed.needsUpdate = true;
    pos0.image.data.set(pre.pos);
    const velVar = gpu.addVariable('textureVelocity', sim.velocity, vel0);
    const posVar = gpu.addVariable('texturePosition', sim.position, pos0);
    gpu.setVariableDependencies(velVar, [velVar, posVar]);
    gpu.setVariableDependencies(posVar, [velVar, posVar]);
    const vu = velVar.material.uniforms;
    Object.assign(vu, SU, {
      tSeed: { value: seed }, uBlend: { value: 0 },
      uVP: { value: new THREE.Matrix4() }, uCamPos: { value: new THREE.Vector3() }, uCamRight: { value: new THREE.Vector3(1, 0, 0) },
      uCamUp: { value: new THREE.Vector3(0, 1, 0) }, uCamBack: { value: new THREE.Vector3(0, 0, 1) }, uPivot: { value: new THREE.Vector3() },
      uPtr: { value: new THREE.Vector4(-9999, -9999, 0, 120) }, uPtrVel: { value: new THREE.Vector2() }, uWindOn: { value: 0 },
      uShock: { value: [0, 1, 2].map(() => new THREE.Vector4(0, 0, -99, 0)) },
      uScrollV: { value: 0 }, uPxScale: { value: 1 }, uAttach: { value: 1 }, uKeyMode: { value: 0 }, uGravity: { value: 2400 }, uSnap: { value: 0 },
    });
    const pu = posVar.material.uniforms;
    Object.assign(pu, { tSeed: vu.tSeed, uTime: SU.uTime, uDt: SU.uDt, uDustMat: SU.uDustMat, uView: SU.uView, uFloor: SU.uFloor, uRes: SU.uRes, tPile: SU.tPile, uCA: SU.uCA, uCB: SU.uCB, uMode: SU.uMode });
    const err = gpu.init();
    if (err) throw new Error(err);
    pos0.dispose(); vel0.dispose();
    velVar.initialValueTexture = null; posVar.initialValueTexture = null;

    const geo = new THREE.BufferGeometry();
    geo.setDrawRange(0, total);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const pmat = new THREE.ShaderMaterial({
      vertexShader: pointsVertex, fragmentShader: pointsFragment,
      uniforms: {
        tSeed: vu.tSeed, tPos: { value: null }, tVel: { value: null },
        tA: SU.tA, tB: SU.tB, xA: SU.xA, xB: SU.xB, uA: SU.uA, uB: SU.uB,
        uN: { value: size }, uTime: SU.uTime, uReduced: SU.uReduced, uDpr: { value: 1 },
        uTierSize: { value: Math.pow(1048576 / total, 0.25) }, uRS: { value: 1 }, uThin: { value: 1 }, uDeepFade: { value: 0 }, uDeepGap: { value: 2400 }, uRestA: { value: 0 }, uRestB: { value: 0 }, uFlip: SU.uFlip,
        uAlpha: { value: clamp(0.55 * Math.sqrt(262144 / total), 0.18, 0.8) },
        uD: { value: 1000 }, uFocus: { value: 1000 }, uRes: SU.uRes,
        uMix: { value: new THREE.Vector3(0.06, 0.0, 0.02) },
        cHead: { value: hexVec(COLORS.headlight) }, cWarm: { value: hexVec(COLORS.warm) }, cSodium: { value: hexVec(COLORS.sodium) },
        cEmber: { value: hexVec(COLORS.ember) }, cTail: { value: hexVec(COLORS.taillight) }, cGlint: { value: hexVec(COLORS.glint) },
        cFogGlow: { value: hexVec('#121417') }, cTeal: { value: hexVec(COLORS.tealGlow) },
        uQuiet: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) }, uQuietN: { value: 0 },
        uMode: SU.uMode, uFill: SU.uFill, uLoad: SU.uLoad, uGlobalAlpha: { value: 1 }, tPile: SU.tPile, uFloor: SU.uFloor,
      },
      transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
    });
    const points = new THREE.Points(geo, pmat);
    points.frustumCulled = false;
    scene.add(points);
    return { size, total, gpu, velVar, posVar, vu, pu, points, pmat, geo, seed };
  }
  function disposeGPU() {
    if (!G) return;
    scene.remove(G.points);
    G.geo.dispose(); G.pmat.dispose(); G.seed.dispose(); G.gpu.dispose();
    for (const f of S.forms.values()) { f.tex.dispose(); f.aux && f.aux.dispose(); }
    S.forms.clear(); S.baking.clear(); S.baked = 0;
    G = null;
  }

  // ---------- bokeh (screen space, after tone mapping, normal blending)
  const bokehCount = det.mobile ? 3 : 5;
  const bseed = new Float32Array(bokehCount * 4);
  { const R = mulberry32(42); for (let i = 0; i < bokehCount * 4; i++) bseed[i] = R(); }
  const bgeo = new THREE.BufferGeometry();
  bgeo.setAttribute('aSeed', new THREE.BufferAttribute(bseed, 4));
  bgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bokehCount * 3), 3));
  const bmat = new THREE.ShaderMaterial({
    vertexShader: bokehVertex, fragmentShader: bokehFragment,
    uniforms: { uTime: { value: 0 }, uRes: SU.uRes, uPtr: { value: new THREE.Vector2() }, uScroll: { value: 0 }, uDpr: { value: 1 }, uAlpha: { value: 1 }, uQuiet: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) }, uQuietN: { value: 0 }, cA: { value: hexVec(COLORS.bokeh) }, cB: { value: hexVec(COLORS.sodium) } },
    transparent: true, depthTest: false, depthWrite: false,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
  const bokeh = new THREE.Points(bgeo, bmat);
  bokeh.frustumCulled = false;
  bokehScene.add(bokeh);
  const bokehCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  // ---------- HDR target + composite
  const hdr = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false });
  hdr.texture.minFilter = hdr.texture.magFilter = THREE.LinearFilter;
  const cmat = new THREE.ShaderMaterial({
    vertexShader: compositeVertex, fragmentShader: compositeFragment,
    uniforms: {
      tScene: { value: hdr.texture }, tNoise: { value: noiseTex },
      cTop: { value: hexVec('#050607') }, cGlow: { value: hexVec('#121417') }, cFloor: { value: hexVec(COLORS.floor) },
      uFloorGlow: { value: 0 }, uPool: { value: new THREE.Vector4(0.5, 0.35, 0.35, 0.4) },
      uTime: { value: 0 }, uRes: SU.uRes, uExposure: { value: 1 }, uScale: { value: new THREE.Vector2(1, 1) },
      uAscii: { value: 0 }, tGlyph: { value: glyphAtlas() }, uGlyphN: { value: GLYPHS.length }, uCell: { value: new THREE.Vector2(10, 16) }, uPR: { value: 1 }, uLens: { value: new THREE.Vector4() }, uQuiet: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) }, uQuietN: { value: 0 },
    },
    depthTest: false, depthWrite: false,
  });
  const quad = new FullScreenQuad(cmat);

  // ---------- light
  const light = { top: hexVec('#050607'), glow: hexVec('#121417'), mix: new THREE.Vector3(0.06, 0.0, 0.02) };
  const lightT = { top: light.top.clone(), glow: light.glow.clone(), mix: light.mix.clone() };
  function lightOf(ch) { return LIGHTS[ch] || LIGHTS.hero; }
  function updateLight(dt) {
    let tgt;
    if (S.light) tgt = lightOf(S.light);
    if (tgt) { lightT.top.copy(hexVec(tgt.top)); lightT.glow.copy(hexVec(tgt.glow)); lightT.mix.set(tgt.mix[0], tgt.mix[1], tgt.mix[2]); }
    else {
      const a = lightOf(cfgs[S.slotA] && cfgs[S.slotA].chapter), b = lightOf(cfgs[S.slotB] && cfgs[S.slotB].chapter);
      lightT.top.copy(hexVec(a.top)).lerp(hexVec(b.top), S.t);
      lightT.glow.copy(hexVec(a.glow)).lerp(hexVec(b.glow), S.t);
      lightT.mix.set(a.mix[0], a.mix[1], a.mix[2]).lerp(new THREE.Vector3(b.mix[0], b.mix[1], b.mix[2]), S.t);
    }
    const k = 1 - Math.exp(-dt * 2.5);
    light.top.lerp(lightT.top, k); light.glow.lerp(lightT.glow, k); light.mix.lerp(lightT.mix, k);
    cmat.uniforms.cTop.value.copy(light.top);
    cmat.uniforms.cGlow.value.copy(light.glow);
    G.pmat.uniforms.cFogGlow.value.copy(light.glow);
    G.pmat.uniforms.uMix.value.copy(light.mix);
  }

  // ---------- view, camera, placement
  function computeView() {
    const r = canvas.getBoundingClientRect();
    S.rect = r;
    S.vw = Math.max(1, canvas.clientWidth || r.width || innerWidth);
    S.vh = Math.max(1, canvas.clientHeight || r.height || innerHeight);
    S.D = (S.vh / 2) / TAN;
    S.aspect = S.vw / S.vh;
  }
  const _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _v = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _m = new THREE.Matrix4(), _t = new THREE.Matrix4(), _t2 = new THREE.Vector3();
  function holdCamera(name) {
    const c = (cfgs[name] && cfgs[name].camera) || {};
    const cfg = cfgs[name] || {};
    const crowdD = cfg.crowd ? 2.2 * Math.sqrt(cfg.crowd / 40000) : null;
    return { yaw: c.yaw || 0, pitch: c.pitch || 0, dolly: c.dolly != null ? c.dolly : (crowdD || 1), truck: c.truck || 0 };
  }
  function placeFor(name) {
    const cfg = cfgs[name] || {};
    const base = (S.narrow ? cfg.place && cfg.place.narrow : cfg.place && cfg.place.desk) || { x: 0, y: 0, w: 0.8, h: 0.8 };
    const p = Object.assign({}, base, S.places[name] || {});
    const a = S.anchors[name];
    if (a) {
      p.x = ((a.x + a.w / 2) / S.vw) * 2 - 1; p.y = 1 - ((a.y + a.h / 2) / S.vh) * 2;
      p.w = a.w / S.vw; p.h = a.h / S.vh; p.fit = a.fit || 'contain';
    }
    return p;
  }
  function fitForm(f) {
    const cam = holdCamera(f.name);
    _e.set(cam.pitch * DEG, cam.yaw * DEG, 0, 'YXZ');
    _q.setFromEuler(_e);
    const qi = _q.clone().invert();
    const ref = (f.cfg.fitRef && S.forms.get(f.cfg.fitRef)) || f;
    const b = ref.bounds, c = ref.center;
    let mnx = Infinity, mxx = -Infinity, mny = Infinity, mxy = -Infinity;
    for (let i = 0; i < 8; i++) {
      _v.set((i & 1 ? b[1] : b[0]) - c.x, (i & 2 ? b[3] : b[2]) - c.y, (i & 4 ? b[5] : b[4]) - c.z).applyQuaternion(qi);
      mnx = Math.min(mnx, _v.x); mxx = Math.max(mxx, _v.x); mny = Math.min(mny, _v.y); mxy = Math.max(mxy, _v.y);
    }
    const p = placeFor(f.name);
    const d = cam.dolly;
    let s;
    if (f.cfg.fixed) s = (S.vh / 900) * (S.narrow ? Math.min(1, S.vw / 600) : 1);
    else {
      const sx = (p.w * S.vw * d) / Math.max(1e-3, mxx - mnx), sy = (p.h * S.vh * d) / Math.max(1e-3, mxy - mny);
      s = p.fit === 'cover' ? Math.max(sx, sy) : Math.min(sx, sy);
    }
    _r.set(1, 0, 0).applyQuaternion(_q); _u.set(0, 1, 0).applyQuaternion(_q);
    f.offset = new THREE.Vector3(cam.truck, 0, 0).addScaledVector(_r, (p.x || 0) * S.vw * 0.5 * d).addScaledVector(_u, (p.y || 0) * S.vh * 0.5 * d);
    f.scale = s;
    f.pxToLocal = 1 / s;
    // the form's own centre for this layout (fitRef forms share a reference centre)
    f.pivotLocal = c.clone();
    if (f.cfg.pivot) { const pv = f.cfg.pivot; if (pv[0] != null) f.pivotLocal.x = pv[0]; if (pv[1] != null) f.pivotLocal.y = pv[1]; if (pv[2] != null) f.pivotLocal.z = pv[2]; }
  }
  function formMatrix(f, out) {
    let yaw = 0;
    if (f.cfg.turn) {
      const turn = S.phases[f.name] && S.phases[f.name].turn != null ? S.phases[f.name].turn : 0.5;
      yaw = (-18 + 36 * turn) * DEG + (S.reduced ? 0 : Math.sin(S.time * 0.33) * 0.12);
      if (S.reduced) yaw = -8 * DEG;
    }
    _q.setFromAxisAngle(_v.set(0, 1, 0), yaw);
    // tunnel forms slide toward the camera by `advance` figures (receipts zoom); the camera stays put
    let off = f.offset;
    if (f.cfg.tunnel) {
      const adv = S.phases[f.name] && S.phases[f.name].advance != null ? S.phases[f.name].advance : 0;
      off = _t2.copy(f.offset); off.z += adv * f.cfg.tunnel * f.scale;
    }
    out.compose(off, _q, _v.set(f.scale, f.scale, f.scale));
    out.multiply(_t.makeTranslation(-f.pivotLocal.x, -f.pivotLocal.y, -f.pivotLocal.z));
    return out;
  }

  function updateCamera(dt) {
    const ha = holdCamera(S.slotA), hb = holdCamera(S.slotB);
    const t = S.t;
    const tgt = {};
    // anchored forms are fitted at their hold camera; overrides fade out while one dominates, so photos land on their figures
    const lock = (S.anchors[S.slotA] ? 1 - t : 0) + (S.anchors[S.slotB] ? t : 0);
    for (const k of ['yaw', 'pitch', 'dolly', 'truck']) {
      const auto = ha[k] + (hb[k] - ha[k]) * t;
      tgt[k] = S.camOver[k] != null ? S.camOver[k] + (auto - S.camOver[k]) * lock : auto;
      if (S.reduced) { const h = t < 0.5 ? ha : hb; tgt[k] = S.camOver[k] != null ? S.camOver[k] : h[k]; }
    }
    const om = S.reduced ? 30 : 5;
    for (const k of ['yaw', 'pitch', 'dolly', 'truck']) spring(S.cam[k], tgt[k], om, dt);
    // pointer parallax +-1.5 deg, springed (k 60, c 14)
    const P = S.ptr;
    const live = !S.reduced && P.type !== 'touch' && P.seen ? 1 : 0;
    for (const [k, target] of [['yaw', -P.ndcX * 1.5 * live], ['pitch', P.ndcY * 1.5 * live]]) {
      const st = S.par[k];
      const a = 60 * (target - st.x) - 14 * st.v;
      st.v += a * dt; st.x += st.v * dt;
    }
    const breath = S.reduced ? 0 : 1;
    const yaw = S.cam.yaw.x * DEG, pitch = S.cam.pitch.x * DEG;
    const dist = S.D * S.cam.dolly.x * (1 + Math.sin(S.time * 0.21) * 0.002 * breath);
    const pivot = _v.set(S.cam.truck.x, 0, 0);
    // base camera (dust frame, no parallax)
    _e.set(pitch, yaw, 0, 'YXZ');
    baseCam.quaternion.setFromEuler(_e);
    baseCam.position.set(0, 0, dist).applyQuaternion(baseCam.quaternion).add(pivot);
    baseCam.updateMatrixWorld();
    _e.set(pitch + S.par.pitch.x * DEG + Math.sin(S.time * 0.17) * 0.0012 * breath, yaw + S.par.yaw.x * DEG + Math.sin(S.time * 0.13 + 1) * 0.0016 * breath, 0, 'YXZ');
    camera.quaternion.setFromEuler(_e);
    camera.position.set(0, 0, dist).applyQuaternion(camera.quaternion).add(pivot);
    camera.updateMatrixWorld();
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    const vu = G.vu;
    SU.uDustMat.value.copy(baseCam.matrixWorld);
    SU.uView.value.set(TAN, S.aspect, Math.abs(dist), S.D);
    vu.uVP.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    vu.uCamPos.value.copy(camera.position);
    vu.uCamRight.value.set(1, 0, 0).applyQuaternion(camera.quaternion);
    vu.uCamUp.value.set(0, 1, 0).applyQuaternion(camera.quaternion);
    vu.uCamBack.value.set(0, 0, 1).applyQuaternion(camera.quaternion);
    vu.uPivot.value.copy(pivot);
    G.pmat.uniforms.uFocus.value = Math.max(50, Math.abs(dist));
    G.pmat.uniforms.uD.value = S.D;
  }

  // ---------- baking
  const uploads = [];
  function upload(tex) { return new Promise((res) => { uploads.push({ tex, res }); if (!S.running) setTimeout(pumpUploads, 0); }); }
  function pumpUploads() {
    const u = uploads.shift();
    if (!u) return;
    try { renderer.initTexture(u.tex); } catch (e) { console.warn('grains: upload failed', e); }
    u.tex.image.data = null;
    u.res();
  }
  async function bake(name) {
    const cfg = cfgs[name];
    if (!cfg || !G) return null;
    const size = G.size, total = G.total;
    let C = cfg.exact ? Math.min(cfg.exact, total) : Math.floor(total * (cfg.share || 0.5));
    if (cfg.cap) C = Math.min(C, cfg.cap);
    const R = mulberry32(Math.floor(hashU(name.length * 977 + C) * 4294967296));
    const ctx = { narrow: S.narrow, vw: S.vw, vh: S.vh, total };
    SL.begin();
    const _ms0 = SL.maxSlice; SL.maxSlice = 0;
    const pb = await cfg.gen(C, R, ctx);
    const _genMax = SL.maxSlice;
    if (!G || G.size !== size) return null;
    const pos = pb.pos, aux = pb.aux;
    const bounds = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < C; i++) {
      if ((i & 16383) === 0 && SL.over()) await SL.yield();
      const x = pos[i * 4], y = pos[i * 4 + 1], z = pos[i * 4 + 2];
      if (x < bounds[0]) bounds[0] = x; if (x > bounds[1]) bounds[1] = x;
      if (y < bounds[2]) bounds[2] = y; if (y > bounds[3]) bounds[3] = y;
      if (z < bounds[4]) bounds[4] = z; if (z > bounds[5]) bounds[5] = z;
    }
    const center = new THREE.Vector3((bounds[0] + bounds[1]) / 2, (bounds[2] + bounds[3]) / 2, (bounds[4] + bounds[5]) / 2);
    const radius = 0.5 * Math.hypot(bounds[1] - bounds[0], bounds[3] - bounds[2], bounds[5] - bounds[4]);
    const order = cfg.order === 'coherent' ? await coherentOrder(pos, C) : null;
    const W = Math.max(1, Math.ceil(Math.sqrt(C)));
    // half floats packed here, time-sliced, so the upload is a plain copy (the driver otherwise
    // converts 32-bit floats on the GPU thread, a visible hitch on laptop GPUs)
    const HF = THREE.DataUtils.toHalfFloat;
    const td = new Uint16Array(W * W * 4), ad = aux ? new Uint16Array(W * W * 4) : null;
    const hist = new Float32Array(256);
    const hx = 255.999 / Math.max(1e-3, bounds[1] - bounds[0]);
    for (let j = 0; j < C; j++) {
      if ((j & 4095) === 0 && SL.over()) await SL.yield();
      const s = (order ? order[j] : j) * 4, d = j * 4;
      td[d] = HF(pos[s]); td[d + 1] = HF(pos[s + 1]); td[d + 2] = HF(pos[s + 2]); td[d + 3] = HF(pos[s + 3]);
      if (ad) { ad[d] = HF(aux[s]); ad[d + 1] = HF(aux[s + 1]); ad[d + 2] = HF(aux[s + 2]); ad[d + 3] = HF(aux[s + 3]); }
      hist[Math.floor((pos[s] - bounds[0]) * hx)]++;
    }
    const tex = halfTex(td, W);
    const auxTex = ad ? halfTex(ad, W) : null;
    S.bakeStats = S.bakeStats || {};
    S.bakeStats[name] = { gen: +_genMax.toFixed(1), all: +SL.maxSlice.toFixed(1) };
    SL.maxSlice = Math.max(SL.maxSlice, _ms0);
    // GPU uploads go one texture per frame, at the start of a frame
    await upload(tex);
    if (auxTex) await upload(auxTex);
    if (!G || G.size !== size) { tex.dispose(); auxTex && auxTex.dispose(); return null; }
    // order axis range over the bbox
    const ax = cfg.axis || [0, 0, 0];
    const al = Math.hypot(ax[0], ax[1], ax[2]) || 1;
    let kMin = Infinity, kMax = -Infinity;
    for (let i = 0; i < 8; i++) {
      const k = ((i & 1 ? bounds[1] : bounds[0]) * ax[0] + (i & 2 ? bounds[3] : bounds[2]) * ax[1] + (i & 4 ? bounds[5] : bounds[4]) * ax[2]) / al;
      kMin = Math.min(kMin, k); kMax = Math.max(kMax, k);
    }
    const tier = Math.pow(1048576 / total, 0.25);
    let sizeMult = cfg.sizeMult || 1;
    if (cfg.crowd) {
      const px = Math.exp(Math.log(5) + (Math.log(1.6) - Math.log(5)) * (Math.log(cfg.crowd / 1200) / Math.log(40000 / 1200)));
      sizeMult = (px * holdCamera(name).dolly) / (1.3 * tier);
    }
    const f = {
      name, cfg, C, W, tex, aux: auxTex, bounds, center, radius, hist, meta: pb.meta || null,
      axis: [ax[0] / al, ax[1] / al, ax[2] / al], axisW: al > 0 && (ax[0] || ax[1] || ax[2]) ? 1 : 0, kMin, kMax, sizeMult,
      offset: new THREE.Vector3(), scale: 1, pxToLocal: 1, pivotLocal: center.clone(),
    };
    // city vanishing point in local coords
    if (cfg.vp) {
      const iw = bounds[1] - bounds[0], ih = bounds[3] - bounds[2];
      f.vpLocal = [bounds[0] + cfg.vp[0] * iw, bounds[3] - cfg.vp[1] * ih];
    }
    return f;
  }
  function pendingCheck() {
    const p = S.pendingBlend;
    if (p && S.forms.has(p[0]) && S.forms.has(p[1])) { S.pendingBlend = null; S.slotA = p[0]; S.slotB = p[1]; S.t = S.tScroll = clamp(p[2], 0, 1); S.lastBlend = S.time; }
  }
  function enqueue(name, priority, force) {
    if (!cfgs[name]) return Promise.resolve();
    if (S.forms.has(name) && !force) return Promise.resolve();
    if (S.baking.has(name) && !priority && !force) return S.baking.get(name);
    const run = async () => {
      if (!G || (S.forms.has(name) && !force)) return;
      try {
        const f = await bake(name);
        if (f && G) {
          const old = S.forms.get(name);
          S.forms.set(name, f);
          if (old) { old.tex.dispose(); old.aux && old.aux.dispose(); }
          fitForm(f);
          for (const g of S.forms.values()) if (g.cfg.fitRef === name) fitForm(g);
          S.baked = S.forms.size;
          pendingCheck();
        }
      } catch (e) { console.warn('grains: form failed', name, e); }
    };
    const p = (S.bakeQ = S.bakeQ.then(priority ? run : () => idle().then(run)));
    S.baking.set(name, p);
    return p;
  }

  function fillSlot(arr, f, which) {
    const cfg = f.cfg;
    const ph = Object.assign({}, S.phases[f.name] || {});
    const phases = (cfg.phases || [0, 0, 0, 0]).slice();
    const eff = cfg.effect || 0;
    if (eff === 2) { if (ph.lit != null) phases[0] = ph.lit; if (ph.dark != null) phases[1] = ph.dark; }
    if (eff === 5 && ph.lit != null) phases[0] = ph.lit;
    if (eff === 4 && ph.walk != null) phases[0] = ph.walk;
    if (eff === 6) { if (ph.grow != null) phases[0] = ph.grow; phases[3] = f.meta && f.meta.tableN || 0; }
    if (f.vpLocal) { phases[2] = f.vpLocal[0]; phases[3] = f.vpLocal[1]; }
    let fill = cfg.fill != null ? cfg.fill : 1;
    if (ph.fill != null) fill = ph.fill;
    if (ph.split != null) fill = ph.split;
    if (eff === 6 && ph.grow != null) fill = ph.grow;
    f.fillS = f.fillS == null ? fill : f.fillS;
    f.fillS += (fill - f.fillS) * which;
    const st = cfg.stagger || [0.25, 0.15];
    arr[0].set(f.C, f.W, eff, f.fillS);
    arr[1].set(cfg.altSpin || 0, f.pxToLocal, cfg.vol || 0, f.sizeMult);
    arr[2].set(phases[0], phases[1], phases[2], phases[3]);
    arr[3].set(f.axis[0], f.axis[1], f.axis[2], f.axisW);
    arr[4].set(cfg.radial || 0, cfg.idx || 0, st[0], st[1]);
    arr[5].set(f.kMin, f.kMax, cfg.keep != null ? cfg.keep : 0.6, cfg.bright || 1);
    arr[6].set(f.center.x, f.center.y, f.center.z, f.radius);
  }

  function applySlots(dt) {
    const A = S.forms.get(S.slotA), B = S.forms.get(S.slotB);
    if (!A || !B) return false;
    const k = 1 - Math.exp(-dt * 6);
    SU.tA.value = A.tex; SU.tB.value = B.tex;
    SU.xA.value = A.aux || dummy; SU.xB.value = B.aux || dummy;
    fillSlot(SU.uA.value, A, k);
    fillSlot(SU.uB.value, B, k);
    formMatrix(A, SU.uMatA.value);
    formMatrix(B, SU.uMatB.value);
    SU.uCA.value = A.C; SU.uCB.value = B.C;
    // rest (photos settle under a faint grain texture), smoothed about 0.4 s
    const kr = 1 - Math.exp(-dt * 5);
    for (const n of new Set([S.slotA, S.slotB, ...Object.keys(S.rest)])) {
      const tr = S.rest[n] || 0; S.restS[n] = (S.restS[n] || 0) + (tr - (S.restS[n] || 0)) * kr;
    }
    G.pmat.uniforms.uRestA.value = S.restS[S.slotA] || 0;
    G.pmat.uniforms.uRestB.value = S.restS[S.slotB] || 0;
    SU.uFlip.value = A.cfg.flip && B.cfg.flip && A !== B ? 1 : 0;
    G.vu.uBlend.value = S.t;
    // light pool behind the dominant form
    const F = S.t < 0.5 ? A : B;
    _v.copy(F.offset).project(camera);
    cmat.uniforms.uPool.value.set(_v.x * 0.5 + 0.5, _v.y * 0.5 + 0.5 - 0.06, 0.38, 0.45);
    return true;
  }

  // ---------- modes: loader, live, gravity, rebuild
  function fire(what) { for (const cb of S.settledCbs) { try { cb(what); } catch (e) { console.warn(e); } } }
  function updateBlend(dt) {
    // follow the scroll; once it rests mid-morph for 0.3 s, resolve to the nearer form so the page
    // is readable about a second after scrolling stops
    const prev = S.t;
    if (!S.tween) {
      const idle = S.time - S.lastBlend > 0.3;
      let target = S.tScroll;
      if (S.resolve && idle && target > 0 && target < 1) target = target < 0.5 ? 0 : 1;
      const rate = idle ? 1.6 : 3.0;
      S.t += clamp(target - S.t, -dt * rate, dt * rate);
      if (!idle && Math.abs(target - S.t) < 0.02) S.t = target;
    }
    const moving = Math.abs(S.t - prev) > 1e-5;
    if (moving) S.morphClock += dt;
    SU.uMorphTime.value = S.morphClock;
    // dynamic resolution: render grains smaller while lots of them streak, full res at rest
    const P = S.ptr;
    void P;
    if (moving || S.tween || S.mode === 'rebuild' || (S.mode === 'gravity' && S.gravityT < 3) || Math.abs(S.scrollV) > 600 || S.time - (S.lastShock || -9) < 1.3) S.motionT = 0.7;
    else S.motionT = Math.max(0, S.motionT - dt);
    const lo = det.tier === 'high' ? 0.75 : det.tier === 'mid' ? 0.55 : 0.5;
    const tgt = S.motionT > 0 && !S.reduced ? lo : 1;
    S.rs += (tgt - S.rs) * (1 - Math.exp(-dt * (tgt < S.rs ? 10 : 3)));
    if (Math.abs(S.rs - tgt) < 0.004) S.rs = tgt;
  }

  function updateModes(dt) {
    const vu = G.vu;
    if (S.mode === 'load') {
      // wait for the name's anchor (or 1.2 s) so the mould appears at its final size and place
      if (!S.loaderReady) {
        S.anchorWaitT += dt;
        if (S.anchors[S.slotA] || S.anchorWaitT > 0.5) { S.loaderReady = true; S.needSnap = true; S.loadFade = 0; }
      }
      // eased fill: never backwards, never still longer than 400 ms, never faster than a thin stream
      const gap = S.fillTarget - S.fill;
      if (!S.loaderReady || !S.forms.has(S.slotA)) { /* hold */ }
      else if (gap > 0.002) { S.fill += Math.min(gap, (S.dtReal || dt) * Math.min(1.0, 0.45 + gap)); S.fillStill = 0; }
      else {
        S.fillStill += dt;
        if (S.fillStill > 0.4 && S.fill < Math.min(0.97, S.fillTarget + 0.08)) S.fill += dt * 0.02;
      }
      if (S.fillTarget >= 1 && S.fill >= 0.999) { S.fill = 1; S.mode = 'settle'; S.settleT = 0; }
      const A = S.forms.get(S.slotA);
      if (A) SU.uLoad.value.set(A.offset.x, S.vh * 0.5 * holdCamera(S.slotA).dolly + 10, A.bounds[2], A.bounds[3]);
      SU.uMode.value = 1;
      SU.uFill.value = S.fill;
      // record when each fill level was released
      let changed = false;
      const top = Math.min(255, Math.floor(S.fill * 255));
      for (let b = 0; b <= top; b++) if (relData[b] > 1e8) { relData[b] = S.time; changed = true; }
      if (changed) relTex.needsUpdate = true;
      if (S.forms.has(S.slotA)) S.loadFade = Math.min(1, (S.loadFade || 0) + dt / 0.35);
    } else if (S.mode === 'settle') {
      S.settleT += dt;
      SU.uMode.value = S.settleT < 0.65 ? 1 : 0;
      SU.uFill.value = 1.2;
      S.loadFade = 1;
      if (S.settleT > 0.65 && !S.loadedFired) { S.loadedFired = true; S.windDelay = 0.4; fire('loaded'); }
      if (S.settleT > 0.65) S.mode = 'live';
    } else if (S.mode === 'gravity') {
      S.gravityT += dt;
      S.attach = Math.max(0, 1 - S.gravityT / 1.4);
      SU.uMode.value = 2;
      if (!S.pileSettleFired && S.gravityT > 3.0) { S.pileSettleFired = true; fire('pile'); }
    } else if (S.mode === 'rebuild') {
      S.gravityT += dt;
      const u = clamp(S.gravityT / 2.2, 0, 1);
      S.attach = easeInOut(u);
      SU.uMode.value = 2;
      if (u >= 1) {
        S.mode = 'live'; SU.uMode.value = 0;
        SU.uFloor.value.z = 0;
        const r = S.rebuildRes; S.rebuildRes = null; if (r) r();
        fire('rebuilt');
      }
    } else SU.uMode.value = 0;
    if (S.mode === 'live' || S.mode === 'settle') { SU.uFloor.value.z = 0; }
    // floor glow fades up with the pile
    const fg = cmat.uniforms.uFloorGlow;
    fg.value += (((S.mode === 'gravity' || S.mode === 'rebuild') ? (1 - S.attach) : 0) - fg.value) * (1 - Math.exp(-dt * 2));
    // reduced motion: settled pile appears with a fade instead of falling
    if (S.reduced && (S.mode === 'gravity' || S.mode === 'rebuild')) {
      const tt = S.gravityT;
      S.globalAlpha = S.mode === 'gravity' ? (tt < 0.25 ? 1 - tt / 0.25 : tt < 0.9 ? 0 : Math.min(1, (tt - 0.9) / 0.6)) : (tt < 0.25 ? 1 - tt / 0.25 : Math.min(1, Math.max(0, (tt - 0.5) / 0.6)));
      if (S.mode === 'gravity') S.attach = tt < 0.25 ? 1 : 0;
      if (S.mode === 'rebuild') S.attach = tt < 0.5 ? 0 : 1;
      vu.uGravity.value = 2400 * 4;
    } else { S.globalAlpha += (1 - S.globalAlpha) * Math.min(1, dt * 4); vu.uGravity.value = 2400; }
    let ga = S.globalAlpha;
    if (S.mode === 'load') ga *= S.loaderReady ? (S.loadFade || 0) : 0;
    G.pmat.uniforms.uGlobalAlpha.value = ga;
    bmat.uniforms.uAlpha.value = (S.mode === 'load' && !S.loaderReady) ? 0 : 1;
    vu.uAttach.value = S.attach;
    vu.uKeyMode.value = S.keyMode;
    if (S.windDelay > 0) { S.windDelay -= dt; if (S.windDelay <= 0) S.windOn = 1; }
    vu.uWindOn.value = S.reduced ? 0 : (S.mode === 'load' ? 0 : S.windOn);
    // goTo tween
    if (S.tween) {
      S.tween.e += dt;
      const u = clamp(S.tween.e / S.tween.d, 0, 1);
      S.t = S.tScroll = u; S.lastBlend = S.time;
      if (u >= 1) { const r = S.tween.res; S.tween = null; S.slotA = S.slotB; S.t = S.tScroll = 0; r && r(); }
    }
  }

  function buildPile() {
    // heightfield in world x across the viewport (focal plane), from the dominant form's x histogram
    const F = S.forms.get(S.t < 0.5 ? S.slotA : S.slotB);
    const bins = 512, w = S.vw, col = w / bins;
    const H = new Float32Array(bins);
    if (F) {
      const m = formMatrix(F, new THREE.Matrix4());
      const b = F.bounds;
      for (let i = 0; i < 256; i++) {
        const lx = b[0] + ((i + 0.5) / 256) * (b[1] - b[0]);
        _v.set(lx, F.center.y, F.center.z).applyMatrix4(m);
        const bi = Math.floor((_v.x + w / 2) / col);
        const spread = Math.max(1, Math.round(((b[1] - b[0]) / 256) * F.scale / col));
        for (let k = 0; k < spread; k++) { const j = bi + k - (spread >> 1); if (j >= 0 && j < bins) H[j] += F.hist[i] / spread; }
      }
    }
    const raw = H.slice();
    let tot = 0, occ = 0;
    for (let i = 0; i < bins; i++) { tot += H[i]; if (H[i] > 0) occ++; }
    // soften first so each letter keeps its own mound, then scale to the target mean height
    let Hs = H;
    for (let pass = 0; pass < 3; pass++) {
      const o = new Float32Array(bins);
      for (let i = 0; i < bins; i++) { let a = 0, n = 0; for (let k = -3; k <= 3; k++) { const j = i + k; if (j >= 0 && j < bins) { a += Hs[j]; n++; } } o[i] = a / n; }
      Hs = o;
    }
    let occ2 = 0, tot2 = 0;
    for (let i = 0; i < bins; i++) { tot2 += Hs[i]; if (Hs[i] > tot2 * 0 + 1e-6) occ2++; }
    const target = S.vh * 0.15;
    const k = occ2 ? (target * occ2) / Math.max(1e-6, tot2) : 0;
    for (let i = 0; i < bins; i++) H[i] = Hs[i] * k;
    // angle of repose 32 deg: topple sand until slopes hold
    const maxD = Math.tan(32 * DEG) * col;
    for (let it = 0; it < 800; it++) {
      let moved = false;
      for (let i = 0; i < bins - 1; i++) {
        const d = H[i] - H[i + 1];
        if (d > maxD) { const m = (d - maxD) / 2; H[i] -= m; H[i + 1] += m; moved = true; }
        else if (-d > maxD) { const m = (-d - maxD) / 2; H[i] += m; H[i + 1] -= m; moved = true; }
      }
      if (!moved) break;
    }
    const cap = S.vh * 0.3;
    for (let i = 0; i < bins; i++) H[i] = Math.min(cap, H[i]);
    // slot map: grains keep their order in x but redistribute like the pile (1D transport), so no bright columns
    const cr = new Float64Array(bins + 1), cp = new Float64Array(bins + 1);
    for (let i = 0; i < bins; i++) { cr[i + 1] = cr[i] + raw[i] + 1e-6; cp[i + 1] = cp[i] + H[i] + 1e-6; }
    let j = 0;
    for (let i = 0; i < bins; i++) {
      const f = ((cr[i] + cr[i + 1]) / 2) / cr[bins] * cp[bins];
      while (j < bins - 1 && cp[j + 1] < f) j++;
      const frac = (f - cp[j]) / Math.max(1e-9, cp[j + 1] - cp[j]);
      pileData[i * 2] = H[i];
      pileData[i * 2 + 1] = (j + frac) * col - w / 2;
    }
    pileTex.needsUpdate = true;
    // floor = bottom edge of the view at each depth
    const cy = camera.position.y, cz = camera.position.z;
    SU.uFloor.value.set(cy - TAN * cz + S.vh * 0.012, TAN, 1, 0);
  }

  function updatePointer(dt) {
    const P = S.ptr, vu = G.vu;
    const touch = P.type === 'touch';
    P.target = P.seen && (!touch || P.down) ? 1 : 0;
    P.active += (P.target - P.active) * (1 - Math.exp(-dt * 10));
    const ivx = (P.x - P.px) / Math.max(dt, 1 / 240), ivy = (P.y - P.py) / Math.max(dt, 1 / 240);
    P.px = P.x; P.py = P.y;
    const k = 1 - Math.exp(-dt * 14);
    P.vx += (clamp(ivx, -6000, 6000) - P.vx) * k;
    P.vy += (clamp(ivy, -6000, 6000) - P.vy) * k;
    vu.uPtr.value.set(P.x, P.y, P.active, touch ? 90 : 120);
    vu.uPtrVel.value.set(P.vx, P.vy);
    // shocks
    for (let i = 0; i < 3; i++) { const s = S.shocks[i]; if (s) vu.uShock.value[i].set(s.x, s.y, s.t, 1); }
    // scroll wind decays when not fed
    if (!S.scrollSet) S.scrollV *= Math.exp(-dt * 5);
    S.scrollSet = false;
    vu.uScrollV.value = S.reduced ? 0 : S.scrollV;
    S.scrollOff += S.scrollV * dt;
    vu.uPxScale.value = S.vh / 900;
  }

  function applyQuiet() {
    const u = G.pmat.uniforms;
    const n = Math.min(4, S.quiet.length);
    for (let i = 0; i < 4; i++) { const r = S.quiet[i]; if (r) u.uQuiet.value[i].set(r[0], r[1], r[2], r[3]); }
    u.uQuietN.value = n;
    bmat.uniforms.uQuiet.value = u.uQuiet.value;
    bmat.uniforms.uQuietN.value = n;
    cmat.uniforms.uQuiet.value = u.uQuiet.value;
    cmat.uniforms.uQuietN.value = n;
  }

  function simScissor() {
    const rows = Math.min(G.size, Math.ceil((G.total * S.thin) / G.size) + 1);
    for (const v of [G.posVar, G.velVar]) for (const rt of v.renderTargets) { rt.scissor.set(0, 0, G.size, rows); rt.scissorTest = rows < G.size; }
  }
  function step() {
    const { gpu, velVar, posVar } = G;
    const cur = gpu.currentTextureIndex, nxt = cur === 0 ? 1 : 0;
    const vm = velVar.material.uniforms, pm = posVar.material.uniforms;
    vm.texturePosition.value = posVar.renderTargets[cur].texture;
    vm.textureVelocity.value = velVar.renderTargets[cur].texture;
    gpu.doRenderTarget(velVar.material, velVar.renderTargets[nxt]);
    pm.texturePosition.value = posVar.renderTargets[cur].texture;
    pm.textureVelocity.value = velVar.renderTargets[nxt].texture;
    gpu.doRenderTarget(posVar.material, posVar.renderTargets[nxt]);
    gpu.currentTextureIndex = nxt;
  }

  function camTarget(k) {
    const ha = holdCamera(S.slotA), hb = holdCamera(S.slotB), t = S.t;
    const lock = (S.anchors[S.slotA] ? 1 - t : 0) + (S.anchors[S.slotB] ? t : 0);
    const auto = ha[k] + (hb[k] - ha[k]) * t;
    return S.camOver[k] != null ? S.camOver[k] + (auto - S.camOver[k]) * lock : auto;
  }
  function snapNow() {
    if (!G) return;
    for (const k of ['yaw', 'pitch', 'dolly', 'truck']) { S.cam[k].x = camTarget(k); S.cam[k].v = 0; }
    updateCamera(1 / 60);
    G.vu.uSnap.value = 1; step();
    G.vu.uSnap.value = 2; step();
    G.vu.uSnap.value = 0;
  }
  // teleport every grain onto its current target (start, tier change, tests)
  function snap() {
    if (!G) return;
    const dt = 1 / 60;
    SU.uTime.value = S.time; SU.uDt.value = dt;
    if (!applySlots(dt)) return;
    updateModes(dt);
    for (const k of ['yaw', 'pitch', 'dolly', 'truck']) { S.cam[k].x = camTarget(k); S.cam[k].v = 0; }
    updateCamera(dt); updatePointer(dt);
    G.vu.uSnap.value = 1; step();
    G.vu.uSnap.value = 2; step();
    G.vu.uSnap.value = 0;
  }

  function renderOnce(dt) {
    SL.newFrame();
    pumpUploads();
    SU.uTime.value = S.time; SU.uDt.value = dt;
    SU.uReduced.value = S.reduced ? 1 : 0;
    updateBlend(dt);
    const ok = applySlots(dt);
    updateModes(dt);
    if (S.needSnap && ok) { S.needSnap = false; snapNow(); }
    updateCamera(dt);
    updatePointer(dt);
    updateLight(dt);
    if (ok) step();
    G.pmat.uniforms.tPos.value = G.posVar.renderTargets[G.gpu.currentTextureIndex].texture;
    G.pmat.uniforms.tVel.value = G.velVar.renderTargets[G.gpu.currentTextureIndex].texture;
    G.points.visible = ok;
    cmat.uniforms.uTime.value = S.reduced ? 0 : S.time;
    {
      const ua = cmat.uniforms.uAscii, tgt = S.reduced ? 0 : S.ascii || 0;
      ua.value += (tgt - ua.value) * (1 - Math.exp(-dt * 9));
      if (Math.abs(tgt - ua.value) < 0.002) ua.value = tgt;
      cmat.uniforms.uCell.value.set(Math.round(9 * S.pr), Math.round(15 * S.pr));
      cmat.uniforms.uPR.value = S.pr;
      // glyph lens: a loupe that follows the pointer and shows the grains under it as type
      const L = S.lens, P = S.ptr;
      const want = S.reduced || !P.seen ? 0 : L.target;
      L.s += (want - L.s) * (1 - Math.exp(-dt * (want > L.s ? 6 : 4)));
      if (L.s < 0.003 && want === 0) L.s = 0;
      const kf = 1 - Math.exp(-dt * 7);
      if (L.fresh) { L.x = P.x; L.y = P.y; L.fresh = false; } else { L.x += (P.x - L.x) * kf; L.y += (P.y - L.y) * kf; }
      if (!P.seen) L.fresh = true;
      const lr = P.type === 'touch' ? 120 : 175;
      cmat.uniforms.uLens.value.set(L.x * S.pr, L.y * S.pr, lr * S.pr, L.s);
    }
    bmat.uniforms.uTime.value = S.reduced ? 0 : S.time;
    bmat.uniforms.uPtr.value.set(S.ptr.ndcX, S.ptr.ndcY).multiplyScalar(S.reduced ? 0 : 1);
    bmat.uniforms.uScroll.value = S.reduced ? 0 : S.scrollOff;
    const W = hdr.width, H = hdr.height;
    const vw = Math.max(1, Math.round(W * S.rs)), vh = Math.max(1, Math.round(H * S.rs));
    hdr.viewport.set(0, 0, vw, vh);
    G.pmat.uniforms.uRS.value = vw / W;
    G.pmat.uniforms.uThin.value = 1 / Math.max(0.3, S.thin);
    // tunnel forms show one figure at a time: the ones queued behind stay hidden until the push reaches them
    {
      const A = S.forms.get(S.slotA), B = S.forms.get(S.slotB);
      const tw = (A && A.cfg.tunnel ? 1 - S.t : 0) + (B && B.cfg.tunnel ? S.t : 0);
      G.pmat.uniforms.uDeepFade.value = tw * (S.reduced ? 0.5 : 1);
      const T = A && A.cfg.tunnel ? A : B && B.cfg.tunnel ? B : null;
      if (T) G.pmat.uniforms.uDeepGap.value = T.cfg.tunnel * T.scale;
    }
    cmat.uniforms.uScale.value.set(vw / W, vh / H);
    renderer.setRenderTarget(hdr);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, false, false);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    quad.render(renderer);
    renderer.render(bokehScene, bokehCam);
  }

  function frame(now) {
    if (!S.running) return;
    S.raf = requestAnimationFrame(frame);
    if (S.lost || !G) return;
    let dt = S.last ? (now - S.last) / 1000 : 1 / 60;
    S.last = now;
    if (dt <= 0) return;
    perfMonitor(Math.min(dt, 0.25));
    S.dtReal = Math.min(dt, 0.1);
    dt = Math.min(dt, S.maxDt);
    S.time += dt;
    renderOnce(dt);
  }

  function perfMonitor(dt) {
    const p = S.perf, ms = dt * 1000;
    p.ema += (ms - p.ema) * 0.05;
    p.acc += ms; p.frames++;
    if (p.acc > 500) { p.ms = p.acc / p.frames; p.fps = 1000 / p.ms; p.acc = 0; p.frames = 0; }
    if (!S.adaptive || S.time < 3 || document.hidden) return;
    // Background baking makes early frames slow on purpose; don't let it trigger a permanent step-down.
    if (S.order.length && S.forms.size < S.order.length) { S.bakeDoneAt = S.time; p.slowFor = 0; return; }
    if (S.time - (S.bakeDoneAt || 0) < 2.5) { p.slowFor = 0; return; }
    p.cooldown -= dt;
    if (p.ema > 18.5 && ms < 120) p.slowFor += dt; else p.slowFor = Math.max(0, p.slowFor - dt * 0.5);
    if (p.slowFor > 1.6 && p.cooldown <= 0 && p.actions < 6) {
      p.slowFor = 0; p.cooldown = 3; p.actions++;
      if (S.pr > 1.01) { S.prCap = Math.max(1, S.pr - 0.4); resize(true); }
      else if (S.thin > 0.36) {
        // silent step down: draw a random subset of grains (ranks are a random permutation, so every form thins evenly)
        S.thin = S.thin > 0.8 ? 0.72 : S.thin > 0.6 ? 0.5 : 0.36;
        G.geo.setDrawRange(0, Math.floor(G.total * S.thin));
        simScissor();
      }
      api.count = Math.floor(G.total * S.thin);
      if (options.onDowngrade) options.onDowngrade(api.stats());
    }
  }

  async function rebuildAll(size) {
    const pre = await prepareGPU(size);
    disposeGPU();
    G = buildGPU(size, pre);
    if (S.thin < 1) { G.geo.setDrawRange(0, Math.floor(G.total * S.thin)); simScissor(); }
    resize(true);
    const first = [S.slotA, S.slotB];
    for (const n of first) enqueue(n, true);
    for (const n of S.order) if (!first.includes(n)) enqueue(n, false);
  }

  function resize(force) {
    if (!G) return;
    const wasNarrow = S.narrow, oldW = S.vw, oldH = S.vh, oldPr = S.pr;
    computeView();
    S.narrow = tallName();
    S.pr = Math.min(window.devicePixelRatio || 1, S.prCap);
    // ResizeObserver and window resize both fire; skip when nothing changed (no target reallocation)
    if (force !== true && S.sized && oldW === S.vw && oldH === S.vh && oldPr === S.pr) return;
    S.sized = true;
    renderer.setPixelRatio(S.pr);
    renderer.setSize(S.vw, S.vh, false);
    camera.aspect = baseCam.aspect = S.aspect;
    camera.near = baseCam.near = Math.max(1, S.D * 0.02);
    camera.far = baseCam.far = S.D * 10 + 6000;
    camera.updateProjectionMatrix(); baseCam.updateProjectionMatrix();
    hdr.setSize(Math.round(S.vw * S.pr), Math.round(S.vh * S.pr));
    SU.uRes.value.set(S.vw, S.vh);
    G.pmat.uniforms.uDpr.value = S.pr;
    bmat.uniforms.uDpr.value = S.pr;
    for (const f of S.forms.values()) fitForm(f);
    if (S.mode === 'load' || S.mode === 'settle') S.needSnap = true;
    // forms whose layout depends on the breakpoint get rebaked
    if (S.started) {
      for (const f of [...S.forms.values()]) {
        const rb = f.cfg.rebake;
        const crossed = (rb === 'text' || rb === 'narrow') ? wasNarrow !== S.narrow : rb === 'width' ? (oldW < 600) !== (S.vw < 600) : false;
        if (crossed) enqueue(f.name, true, true);
      }
    }
  }

  // lifecycle
  function start() { if (S.running || S.disposed) return; S.running = true; S.last = 0; S.raf = requestAnimationFrame(frame); }
  function stop() { S.running = false; cancelAnimationFrame(S.raf); }
  const onVis = () => { if (document.hidden) stop(); else if (!S.userPaused) start(); };
  document.addEventListener('visibilitychange', onVis);
  const onLost = (e) => { e.preventDefault(); S.lost = true; stop(); };
  const onRestored = () => {
    S.lost = false;
    try { noiseTex.needsUpdate = true; dummy.needsUpdate = true; pileTex.needsUpdate = true; relTex.needsUpdate = true; rebuildAll(G ? G.size : N).then(() => start(), (e) => console.warn('grains: restore failed', e)); } catch (e) { console.warn('grains: restore failed', e); }
  };
  canvas.addEventListener('webglcontextlost', onLost, false);
  canvas.addEventListener('webglcontextrestored', onRestored, false);
  let ro = null;
  if (options.autoResize !== false) {
    if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(() => resize()); ro.observe(canvas); }
    window.addEventListener('resize', resize);
  }

  function toScreen(x, y) {
    const r = S.rect || canvas.getBoundingClientRect();
    return [x - r.left, S.vh - (y - r.top)];
  }

  // ---------- public API
  const api = {
    tier: det.tier, count: N * N, renderer: det.name,
    get bakeProgress() { return S.order.length ? S.forms.size / S.order.length : 1; },
    ready: null,
    blend(a, b, t) {
      if (S.tween) { const r = S.tween.res; S.tween = null; r && r(); }
      if (!S.forms.has(a)) enqueue(a, true);
      if (!S.forms.has(b)) enqueue(b, true);
      t = clamp(+t || 0, 0, 1);
      if (S.forms.has(a) && S.forms.has(b)) {
        const swap = a !== S.slotA || b !== S.slotB;
        if (swap || Math.abs(t - S.tScroll) > 1e-4) S.lastBlend = S.time;
        if (swap) { S.slotA = a; S.slotB = b; S.t = t; }
        S.tScroll = t;
      } else S.pendingBlend = [a, b, t];
    },
    goTo(name, o = {}) {
      let d = o.duration != null ? o.duration : 1800;
      if (d > 20) d /= 1000;
      if (S.reduced) d = Math.min(d, 0.8);
      const cur = S.t < 0.5 ? S.slotA : S.slotB;
      if (S.tween) { const r = S.tween.res; S.tween = null; r && r(); }
      return enqueue(name, true).then(() => new Promise((res) => {
        if (!S.forms.has(name)) return res();
        if (cur === name) { S.slotA = S.slotB = name; S.t = S.tScroll = 0; return res(); }
        S.slotA = cur; S.slotB = name; S.t = S.tScroll = 0;
        S.tween = { e: 0, d, res };
      }));
    },
    get current() { return { a: S.slotA, b: S.slotB, t: S.t }; },
    setPhase(name, key, value) {
      if (key === 'gravity') { api.setGravity(value >= 0.5); return; }
      S.phases[name] = Object.assign(S.phases[name] || {}, { [key]: value });
    },
    setPointer(x, y, down, type) {
      const [sx, sy] = toScreen(x, y);
      const P = S.ptr;
      if (!P.seen) { P.px = sx; P.py = sy; }
      P.x = sx; P.y = sy; P.down = !!down; P.seen = true;
      if (type) P.type = type === 'touch' || type === 'pen' ? 'touch' : 'mouse';
      P.ndcX = (sx / S.vw) * 2 - 1; P.ndcY = (sy / S.vh) * 2 - 1;
    },
    pointerLeave() { S.ptr.seen = false; S.ptr.down = false; },
    shock(x, y) {
      if (S.reduced || !G) return;
      if (S.time - S.lastShock < 0.25) return;
      S.lastShock = S.time;
      const [sx, sy] = toScreen(x, y);
      S.shocks[S.shockI++ % 3] = { x: sx, y: sy, t: S.time };
    },
    setScrollVelocity(v) { S.scrollV = clamp(+v || 0, -4000, 4000); S.scrollSet = true; },
    setGravity(on) {
      if (on) {
        if (S.mode === 'gravity') return Promise.resolve();
        if (S.mode === 'load' || S.mode === 'settle') { S.fill = 1; S.mode = 'live'; }
        buildPile();
        S.mode = 'gravity'; S.gravityT = 0; S.keyMode = 0; S.pileSettleFired = false;
        return Promise.resolve();
      }
      return api.rebuild();
    },
    rebuild() {
      if (S.mode !== 'gravity') return Promise.resolve();
      S.mode = 'rebuild'; S.gravityT = 0; S.keyMode = 1; S.attach = 0;
      return new Promise((r) => (S.rebuildRes = r));
    },
    get gravity() { return S.mode === 'gravity'; },
    onSettled(cb) { if (typeof cb === 'function') S.settledCbs.push(cb); return () => { S.settledCbs = S.settledCbs.filter((c) => c !== cb); }; },
    setCamera(c) {
      if (c === null) { S.camOver = {}; return; }
      for (const k of ['yaw', 'pitch', 'dolly', 'truck']) if (k in c) S.camOver[k] = c[k] == null ? null : +c[k];
    },
    setLight(ch) { S.light = ch && LIGHTS[ch] ? ch : null; },
    setAscii(v) { S.ascii = Math.max(0, Math.min(1, +v || 0)); },
    setLens(v) { S.lens.target = Math.max(0, Math.min(1, +v || 0)); },
    setQuietRects(rects) { S.quiet = (rects || []).slice(0, 4).map((r) => (Array.isArray(r) ? r : [r.x, r.y, r.width != null ? r.width : r.w, r.height != null ? r.height : r.h])); if (G) applyQuiet(); },
    setAnchor(name, rect) {
      if (!rect) delete S.anchors[name];
      else S.anchors[name] = { x: rect.x != null ? rect.x : rect.left, y: rect.y != null ? rect.y : rect.top, w: rect.w != null ? rect.w : rect.width, h: rect.h != null ? rect.h : rect.height, fit: rect.fit };
      const f = S.forms.get(name); if (f) fitForm(f);
      if (rect && (S.mode === 'load' || S.mode === 'settle') && name === S.slotA) S.needSnap = true;
    },
    place(name, p) { S.places[name] = Object.assign(S.places[name] || {}, p); const f = S.forms.get(name); if (f) fitForm(f); },
    setLoaderProgress(p) { S.fillTarget = Math.max(S.fillTarget, clamp(+p || 0, 0, 1)); },
    addForm(name, spec) { cfgs[name] = spec; if (!S.order.includes(name)) S.order.push(name); const old = S.forms.get(name); if (old) { S.forms.delete(name); old.tex.dispose(); old.aux && old.aux.dispose(); } return enqueue(name, true); },
    setReducedMotion(on) { S.reduced = !!on; },
    setResolve(on) { S.resolve = !!on; },
    setRest(name, t) { S.rest[name] = clamp(+t || 0, 0, 1); },
    resize,
    pause() { S.userPaused = true; stop(); },
    resume() { S.userPaused = false; if (!document.hidden) start(); },
    stats() { return { fps: S.perf.fps, ms: S.perf.ms, ema: S.perf.ema, size: G ? G.size : 0, count: G ? Math.floor(G.total * S.thin) : 0, pixelRatio: S.pr, renderScale: S.rs, forms: S.forms.size, mode: S.mode }; },
    snap,
    renderFrame(dt = 1 / 60) { if (G) { S.time += dt; renderOnce(dt); } },
    dispose() {
      S.disposed = true; stop();
      document.removeEventListener('visibilitychange', onVis);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      if (ro) ro.disconnect();
      window.removeEventListener('resize', resize);
      disposeGPU();
      bgeo.dispose(); bmat.dispose(); cmat.dispose(); quad.dispose(); hdr.dispose(); noiseTex.dispose(); dummy.dispose(); pileTex.dispose();
      renderer.dispose();
    },
    _state: S,
    _slicer: SL,
  };

  // compile every program up front, on the driver's worker thread where KHR_parallel_shader_compile exists,
  // so neither the loader nor the first morph pays a compile hitch
  async function warmShaders() {
    try {
      const cam = new THREE.Camera();
      const geo = new THREE.PlaneGeometry(2, 2);
      const simScene = new THREE.Scene();
      simScene.add(new THREE.Mesh(geo, G.velVar.material), new THREE.Mesh(geo, G.posVar.material));
      const cs = new THREE.Scene();
      cs.add(new THREE.Mesh(geo, cmat));
      const prev = renderer.getRenderTarget();
      renderer.setRenderTarget(G.velVar.renderTargets[0]);
      const p1 = renderer.compileAsync(simScene, cam);
      renderer.setRenderTarget(hdr);
      const p2 = renderer.compileAsync(scene, camera);
      renderer.setRenderTarget(null);
      const p3 = renderer.compileAsync(cs, cam);
      const p4 = renderer.compileAsync(bokehScene, bokehCam);
      renderer.setRenderTarget(prev);
      await Promise.race([Promise.all([p1, p2, p3, p4]), new Promise((r) => setTimeout(r, 1200))]);
      geo.dispose();
    } catch (e) { /* first frame compiles instead */ }
  }

  _T.push(['setup', performance.now()]);
  try { computeView(); S.narrow = tallName(); G = buildGPU(N, await prepareGPU(N)); } catch (e) { console.warn('grains: GPU build failed', e); renderer.dispose(); return null; }
  _T.push(['buildGPU', performance.now()]);
  resize();
  if (options.loader === false) { S.mode = 'live'; S.fill = 1; S.windOn = 1; S.loadedFired = true; }
  await Promise.all([warmShaders(), loadGrainFont()]);
  _T.push(['warm', performance.now()]);
  // the loop runs from here (it also pumps texture uploads, one per frame); nothing draws until the name is ready
  if (options.autoStart !== false) start();
  const first = options.first || 'name';
  S.slotA = S.slotB = first;
  await enqueue(first, true);
  S.started = true;
  snap();
  _T.push(['name+snap', performance.now()]);
  S.initTimes = _T.map((x, i) => [x[0], i ? +(x[1] - _T[i - 1][1]).toFixed(1) : 0]);
  api.ready = (async () => {
    for (const n of S.order) { if (n !== first) { await enqueue(n, false); pendingCheck(); } }
    pendingCheck();
  })();
  return api;
}

export default createGrains;
