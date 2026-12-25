// main.js : interface layer and scroll choreography for MADE OF GRAINS.
// Native scroll only. ScrollTrigger pins each stage and a scrub(0.8) proxy gives the
// smoothed scroll position that drives the grains engine and the DOM states.

import { clamp, lerp, remap, smooth, easeInOut, $, $$, isFine, isCoarse, isPhone, isNarrow, prefersReduced, debounce, rectOf, param } from './ui/util.js';
import { wrapEngine } from './ui/engine.js';
import { initReveal } from './ui/reveal.js';
import { initHeadings } from './ui/headings.js';
import { initCursor } from './ui/cursor.js';
import { initHeap } from './ui/heap.js';
import { createDialog } from './ui/dialog.js';
import { initFilms } from './ui/films.js';
import { initScroll, scroller } from './ui/scroll.js';
import { setupBeats } from './w3/beats.js';

const html = document.documentElement;
html.classList.remove('no-js');
html.classList.add('js', 'instant');
const REDUCED = prefersReduced();
if (REDUCED) html.classList.add('reduced');
// the real-time world (js/w3): every chapter is a 3D scene the scroll flies through. Reduced motion or
// no WebGL2 gets the still renders instead (js/fx/world.js). Narrow screens also get the story in beats.
const W3 = !REDUCED && param('w3') !== '0' && param('nowebgl') !== '1' && webgl2();
// Device mode. A tablet (its first pointer is a finger, bigger than a phone; iPadOS calls itself a Mac, but no
// Mac has a touch screen) always gets the story in beats, in both orientations, so turning it never swaps the
// layout. A laptop with a touch screen has a fine first pointer and stays desktop.
//   html.cine  the story in beats (phones, tablets, narrow windows); decided once
//   html.tab   a beats page on something bigger than a phone: scenes pick their camera by the shape of the frame
//   html.pad   tablet type and placement (css/w3-pad.css); follows the window, so a slim split view reads as a phone
const TABLET = (() => { const n = navigator, touch = n.maxTouchPoints > 1, side = Math.min(screen.width, screen.height); return touch && side >= 600 && (/iPad|Macintosh/.test(n.userAgent) || matchMedia('(pointer: coarse)').matches); })();
const CINE = W3 && (TABLET || innerWidth < 1000);
const TAB = CINE && Math.min(screen.width, screen.height) >= 600;
let PAD = false; const padClass = () => { PAD = TAB && innerWidth >= 600 && innerHeight >= 500; html.classList.toggle('pad', PAD); };
// Android: the chrome bar, the gesture bar, forced dark mode and pull to refresh are answered in one small sheet, css/w3-android.css
const ANDROID = /Android/i.test(navigator.userAgent) || !!(navigator.userAgentData && navigator.userAgentData.platform === 'Android');
if (W3 && ANDROID) {
  html.classList.add('android'); const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = './css/w3-android.css'; document.head.appendChild(l);
  // the page is dark by itself: no browser needs to darken it, or worse, turn it round
  if (!document.querySelector('meta[name="color-scheme"]')) { const m = document.createElement('meta'); m.name = 'color-scheme'; m.content = 'dark'; document.head.appendChild(m); }
}
if (W3) html.classList.add('w3');
if (TAB) html.classList.add('tab');
if (CINE) { html.classList.add('cine'); padClass(); setupBeats(); }
const gsap = window.gsap;
const ScrollTrigger = window.ScrollTrigger;
if (gsap && ScrollTrigger) {
  gsap.registerPlugin(ScrollTrigger);
  ScrollTrigger.config({ ignoreMobileResize: true });
}

console.log("Reading the source? If you're hiring, the email is at the bottom.");

/* ------------------------------------------------------------------ copy */
const T = {
  hintMouse: 'Run your cursor through it.',
  hintTouch: 'Press and hold the name.',
  hintClick: 'Click anywhere.',
  hintScroll: 'Scroll.',
  eggShock: '',
  eggIdle: '',
  loadStart: 'Gathering grains',
  loadNear: 'Nearly there',
  loadFull: 'Settling',
  reduced: 'Reduced motion is on, so the shapes form without the flying.',
  copied: 'Copied.',
  copyLabel: 'Copy email',
  copyFail: "Couldn't copy. It's contact@lakshbhutani.in.",
  labelHero: "Laksh Bhutani's name, written in glowing grains that scatter when you move.",
  labelC7: 'A grid of grains with its seventh column lit.',
  labelPile: 'Every grain on the page, fallen into a pile at the bottom of the screen.',
};
const EMAIL = 'contact@lakshbhutani.in';

/* ------------------------------------------------------------------ choreography
   Each chapter: `forms` keyframes over its held window u (0..1) and `run(u)` returning
   camera overrides (scroll-driven moves only; everything else is the engine's auto
   camera per form), setPhase values, the DOM phase letter, and the current receipt row. */
const D_FACTOR = 1 / (2 * Math.tan((17.5 * Math.PI) / 180)); // camera distance D = vh * 1.586
const CAM0 = { yaw: 0, pitch: 0, dolly: 1, truck: 0 };
const CAMKEYS = ['yaw', 'pitch', 'dolly', 'truck'];
const OD_TRUCK = 40; // Off duty camera truck, px either side of centre
// Appendix A "camera at hold": used only to ease overrides back to auto across a transition
const REF = {
  city: { dolly: 0.94 }, 'mock-dash': { dolly: 0.8, pitch: -8 }, 'mock-users': { dolly: 2.6 },
  lattice: { pitch: -88 }, pillar: { pitch: -28, yaw: 18 }, 'cubes-full': { yaw: 35, pitch: -24 },
  vortex: { pitch: -10 }, tunnel: { dolly: 1.18 },
  village: { pitch: -80 }, dcf: { yaw: -25, pitch: -12 }, portrait: { dolly: 0.7, pitch: -4 },
};
const ref = (form, k) => (REF[form] && REF[form][k] != null ? REF[form][k] : CAM0[k]);

/* Receipts zoom: the tunnel form holds one figure per receipt; `p` counts figures passed.
   Each figure gets an equal slice of the pin: it holds (creeping a little closer) for the
   first 55%, then the push carries the reader through it to the next. */
const RZ = { n: 8, u0: 0.04, u1: CINE && !TAB ? 0.955 : 0.9 }; // on phones the list prints on the way out, so nothing waits for it
function rzPos(u) {
  const L = (RZ.u1 - RZ.u0) / RZ.n;
  const x = (u - RZ.u0) / L;
  if (x <= 0) return 0;
  const k = Math.min(RZ.n - 1, Math.floor(x));
  const v = x - k;
  if (k === RZ.n - 1) return k + 0.05 * Math.min(1, v);
  // it never stops dead: a slow creep all the way, with one long soft swell carrying it to the next figure
  const t = clamp((v - 0.06) / 0.94), e = t * t * (3 - 2 * t);
  return k + 0.16 * v + 0.84 * e;
}

const CH = {
  hero: { forms: [[0, 'name']], run: () => ({}) },
  // no camera override on anchored image forms: the engine fits anchors for the hold camera
  intro: { forms: [[0, 'city']], run: () => ({}) },
  // these four are rendered scenes (js/fx/world.js). One grain form each: it is only seen while the
  // scene condenses out of it or breaks back into it, so nothing blends under cover.
  mocklytics: { forms: [[0, 'mock-users']], run: (u) => ({ phase: u < 0.3 ? 'a' : 'b', phases: [['mock-users', 'lit', remap(u, 0.05, 0.8)]] }) },
  'column-seven': { forms: [[0, 'pillar']], run: (u) => ({ phase: u < 0.44 ? 'a' : 'b' }) },
  tier: { forms: [[0, 'dust']], run: (u) => ({ phase: u < 0.44 ? 'a' : 'b' }) },
  absolute: { forms: [[0, 'cubes-full']], run: (u) => ({ phases: [['cubes-full', 'fill', 0.905 * remap(u, 0.04, 0.9)]] }) },
  hisaab: { forms: [[0, 'vortex']], run: (u) => ({ phase: u < 0.4 ? 'a' : 'b' }) },
  receipts: {
    forms: [[0, 'tunnel']],
    run: (u) => {
      // after the last figure the push carries on straight through the 100, and the whole receipt prints
      // (desktop and tablets: on phones the list prints below the pin, so the 100 stays to keep it company)
      const p = rzPos(u) + (S.bp === 'd' || PAD ? 1.25 * smooth(remap(u, RZ.u1, RZ.u1 + 0.07)) : 0);
      return { zoom: p, phase: u < RZ.u1 + 0.035 ? 'a' : 'c', phases: [['tunnel', 'advance', REDUCED ? Math.round(p) : p]] };
    },
  },
  field: {
    forms: [[0, 'ranchi'], [0.52, 'ranchi'], [0.62, 'iit']],
    run: (u) => ({ phase: u < 0.57 ? 'b' : u < 0.84 ? 'c' : 'd' }),
  },
  now: { forms: [[0, 'suit']], run: () => ({ phase: 'b' }) },
  beyond: { forms: [[0, 'monet']], run: (u) => ({ phase: u < 0.3 ? 'a' : 'b', cam: { dolly: 1.06 - 0.08 * smooth(u), yaw: 6 * (u - 0.5) } }) },
  'off-duty': { forms: [[0, 'offduty']], run: (u) => ({ cam: { truck: 2 * OD_TRUCK * (u - 0.5) } }) },
  portrait: { forms: [[0, 'portrait']], run: (u) => ({ phases: [['portrait', 'turn', REDUCED ? 10 / 36 : u]] }) },
  contact: { forms: [[0, 'signoff']], run: () => ({}) },
};
if (W3) { // every chapter is the world's; the engine only draws the band behind the resume. His name is stone (js/w3/name3d.js) and everything between is the world
  for (const id in CH) { const run = CH[id].run; CH[id] = { forms: [[0, 'dust']], run: (u) => { const r = run(u); return { phase: r.phase, zoom: r.zoom }; } }; }
  CH.field.run = (u) => ({ phase: u < 0.36 ? 'b' : u < 0.73 ? 'c' : 'd' });
  if (!CINE) for (const [id, v] of [['hero', 1.7], ['intro', 3.2], ['mocklytics', 4.5], ['column-seven', 2.6], ['tier', 2.9], ['absolute', 2.7], ['hisaab', 2.9], ['receipts', 7.4], ['field', 4], ['now', 2.6], ['beyond', 2.6], ['off-duty', 2.2]]) { const e = document.getElementById(id); if (e) e.dataset.pin = String(v); }
}
const firstForm = (def) => def.forms[0][1];
const lastForm = (def) => def.forms[def.forms.length - 1][1];
function track(u, keys) {
  if (u <= keys[0][0]) return { a: keys[0][1], b: keys[0][1], t: 1 };
  for (let i = 0; i < keys.length - 1; i++) {
    const [u0, f0] = keys[i];
    const [u1, f1] = keys[i + 1];
    if (u <= u1) return f0 === f1 ? { a: f0, b: f0, t: 1 } : { a: f0, b: f1, t: remap(u, u0, u1) };
  }
  const f = keys[keys.length - 1][1];
  return { a: f, b: f, t: 1 };
}

/* ------------------------------------------------------------------ state */
const S = {
  E: null, mode: 'boot', loaded: false, wind: false, overlay: false, pins: !!(gsap && ScrollTrigger),
  vw: innerWidth, vh: innerHeight, max: 1, bp: '', secs: [], smooth: { y: scrollY }, smoothTween: null,
  jump: null, lastY: -1, vel: 0, st: null, dominant: 0, quietTick: 0, frame: 0,
  ptr: { x: -9999, y: -9999, has: false, down: false, last: 0 },
};
const sent = { a: null, b: null, t: -1, cam: {}, phases: new Map(), anchors: new Map(), quiet: '' };
function resetSent() { sent.a = null; sent.b = null; sent.t = -1; sent.cam = {}; sent.phases.clear(); sent.anchors.clear(); sent.quiet = ''; }

const canvas = $('#grains');
const main = $('#main');
const secs = $$('.chapter').map((el, i) => ({
  el, id: el.id, i, def: CH[el.id] || CH.hero,
  stage: $('.stage', el), after: $('.after', el),
  pin: parseFloat(el.dataset.pin) || 1, pinM: parseFloat(el.dataset.pinM) || parseFloat(el.dataset.pin) || 1,
  blocks: [], on: false, past: false, phase: '', entered: false, st: null,
  start: 0, span: 1, tin: 0, tout: 0, arriveY: 0, departY: Infinity, phaseEndY: 1, pinDist: 0,
}));
S.secs = secs;
const secById = (id) => secs.find((s) => s.id === id);
const contact = secById('contact');

/* ------------------------------------------------------------------ UI modules */
const headings = initHeadings({ reduced: REDUCED });
const reveal = initReveal({
  reduced: REDUCED,
  grainsOn: () => html.classList.contains('grains-on'),
  isActive: (fig) => {
    const card = fig.closest('.rz-card');
    if (card) return card.classList.contains('is-live');
    if (fig.closest('.after')) return true; // flowed below the pin (phones): it's simply on the page
    const sec = fig.closest('.chapter');
    if (!sec || !sec.classList.contains('is-on')) return !!fig.closest('.after');
    return !fig.hasAttribute('data-in') || fig.classList.contains('is-shown');
  },
});
const heap = initHeap({ reduced: REDUCED });
const films = initFilms({ reduced: REDUCED, onLayoutChange: () => refreshSoon() });
let cursor = null;
if (isFine() && !REDUCED) {
  cursor = initCursor({
    getPhotoHover: () => reveal.hover,
    inPile: (x, y) => !W3 && finale.state === 'pile' && S.dominant === contact.i && y > S.vh * 0.64,
  });
}

/* ------------------------------------------------------------------ corner notes */
const corner = { box: $('#corner'), line: $('#corner-line'), timer: 0, swap: 0, text: T.loadStart, idle: false };
function cornerSay(text, ms = 0) {
  clearTimeout(corner.timer);
  clearTimeout(corner.swap);
  if (corner.text === text && !corner.line.classList.contains('is-out')) {
    if (ms) corner.timer = setTimeout(cornerHide, ms);
    return;
  }
  corner.line.classList.add('is-out');
  corner.swap = setTimeout(() => {
    corner.line.textContent = text;
    corner.text = text;
    corner.line.classList.remove('is-out');
    if (ms) corner.timer = setTimeout(cornerHide, ms);
  }, 180);
}
function cornerHide() {
  clearTimeout(corner.timer);
  corner.line.classList.add('is-out');
  corner.idle = false;
}

/* ------------------------------------------------------------------ hero hint and eggs */
const hint = { el: $('#hero-hint'), stage: 0, windTime: 0, clicks: [], egg: 0, text: '' };
function setHint(text) {
  if (!hint.el || hint.text === text) return;
  hint.text = text;
  hint.el.classList.add('swap');
  setTimeout(() => { hint.el.textContent = text; hint.el.classList.remove('swap'); }, 180);
}
if (W3 && !CINE && hint.el) { hint.el.remove(); hint.el = null; } // the stone answers the cursor by itself
hint.text = hint.el ? hint.el.textContent : '';
if (isCoarse() && hint.el) { hint.el.textContent = T.hintTouch; hint.text = T.hintTouch; }
function hintBase() { return hint.stage === 0 ? (isCoarse() ? T.hintTouch : T.hintMouse) : hint.stage === 1 ? (isCoarse() ? 'Tap anywhere.' : T.hintClick) : T.hintScroll; }

// idle egg: armed only once the visitor has scrolled (someone reading the hero is not idle),
// then 45 s without input or scrolling
let idleTimer = 0;
const IDLE_MS = 45000;
const idleEl = $('#idle-note');
function activity() {
  if (corner.idle) { corner.idle = false; idleEl.classList.remove('is-on'); }
  clearTimeout(idleTimer);
  if (!S.scrolled) return;
  idleTimer = setTimeout(() => {
    if (!S.loaded || S.overlay || document.hidden || !T.eggIdle) return;
    corner.idle = true;
    idleEl.textContent = T.eggIdle;
    idleEl.classList.add('is-on');
  }, IDLE_MS);
}
['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((ev) => window.addEventListener(ev, activity, { passive: true }));
window.addEventListener('scroll', () => {
  if (!S.loaded) return; // deep-link jumps during load do not count
  if (!S.scrolled) { S.scrolled = true; activity(); return; }
  activityThrottled();
}, { passive: true });

/* ------------------------------------------------------------------ layout: blocks that move after the pin */
const movers = $$('[data-after]').map((el) => {
  const mark = document.createComment('after-slot');
  el.parentNode.insertBefore(mark, el);
  return { el, mark, sec: el.closest('.chapter'), when: el.dataset.after };
});
function currentBP() { return isPhone() ? 'm' : isNarrow() || CINE ? 't' : 'd'; }
function placeAfterBlocks() {
  const bp = currentBP();
  for (const m of movers) {
    let wantAfter = m.when === 't' ? bp !== 'd' : bp === 'm';
    if (m.el.dataset.anchor === 'suit' && S.bp === 'm' && innerHeight >= 700 && html.classList.contains('grains-on')) wantAfter = false; // tall phones: the photo fits under the list
    if (m.el.dataset.afterGl === 'stay' && html.classList.contains('grains-on')) wantAfter = false;
    if (PAD && m.sec.id === 'receipts') wantAfter = false; // a tablet has room to print the receipt on the stage
    const after = $('.after', m.sec);
    if (wantAfter && m.el.parentNode !== after) after.appendChild(m.el);
    else if (!wantAfter && m.el.parentNode === after) m.mark.parentNode.insertBefore(m.el, m.mark.nextSibling);
  }
  // keep document order inside each .after
  for (const s of secs) {
    if (!s.after) continue;
    const kids = Array.from(s.after.children);
    kids.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    const fixed = kids.filter((k) => !movers.some((m) => m.el === k));
    const moved = movers.filter((m) => m.el.parentNode === s.after).map((m) => m.el);
    [...moved, ...fixed].forEach((k) => s.after.appendChild(k));
  }
  for (const s of secs) s.blocks = $$('[data-in]', s.stage);
}

/* fit the name and sign-off to the content width */
function fitNames() {
  const avail = innerWidth - 2 * parseFloat(getComputedStyle(html).getPropertyValue('--m') || 32);
  for (const [el, prop] of [[$('#name'), '--name-fit'], [$('#signoff'), '--signoff-fit']]) {
    if (!el) continue;
    el.style.removeProperty(prop);
    const fs = parseFloat(getComputedStyle(el).fontSize);
    const lines = $$('.name-line', el);
    const stacked = lines.length > 1 && lines[1].getBoundingClientRect().top > lines[0].getBoundingClientRect().bottom - 4;
    const w = stacked ? Math.max(...lines.map((l) => l.getBoundingClientRect().width)) : el.getBoundingClientRect().width;
    if (w > avail && w > 0) el.style.setProperty(prop, `${Math.floor(fs * (avail / w) * 0.995)}px`);
  }
}

/* ------------------------------------------------------------------ pins and measurement */
// Phones fold the address bar away while you scroll, and innerHeight changes with it. Everything the page is built from is
// measured in the small viewport (100svh, which never changes), so the ride keeps its length and nothing jumps under the thumb.
const ruler = W3 ? document.body.appendChild(Object.assign(document.createElement('div'), { ariaHidden: 'true' })) : null;
if (ruler) ruler.style.cssText = 'position:fixed;top:0;left:0;width:0;height:100vh;height:100svh;visibility:hidden;pointer-events:none';
const tall = W3 ? document.body.appendChild(Object.assign(document.createElement('div'), { ariaHidden: 'true' })) : null; // the same screen with the bar folded away
if (tall) tall.style.cssText = 'position:fixed;top:0;left:0;width:0;height:100vh;height:100lvh;visibility:hidden;pointer-events:none';
// inside its own frame (html.steady, see index.html) the page is built once for a width. Some of those browsers change what 100svh means while their bars slide, and
// a page rebuilt at that moment jumps: a taller window only shows more of the picture, a shorter one is measured again.
const STEADY = html.classList.contains('steady'); let steadyW = 0;
let VH = 0, LVH = 0; const pageH = (fresh) => {
  if (!fresh && VH) return VH;
  const h = (ruler && ruler.offsetHeight) || innerHeight; LVH = (tall && tall.offsetHeight) || innerHeight;
  if (!STEADY) VH = h;
  else if (!VH || innerWidth !== steadyW || h < VH - 2) { VH = h; steadyW = innerWidth; html.style.setProperty('--H', `${h}px`); }
  return VH;
};
let pinTriggers = [];
function killPins() { pinTriggers.forEach((t) => t.kill(true)); pinTriggers = []; }
const hasAfterContent = (s) => !!(s && s.after && s.after.children.length);
function pinLen(s) {
  const pin = isPhone() ? s.pinM : s.pin;
  // narrow sections whose reading continues after the stage: the form keeps holding while the
  // story scrolls over it, so the pin itself can be shorter
  if (currentBP() !== 'd' && hasAfterContent(s)) return Math.max(0.5, pin - 1) * pageH();
  return pin * pageH();
}
// a section overlaps the previous one by a viewport so it pins exactly when that one unpins;
// the outgoing stage then slides away underneath with its text already gone.
function applyOverlap() {
  secs.forEach((s, k) => s.el.classList.toggle('overlap', S.pins && k > 0 && !hasAfterContent(secs[k - 1])));
}
// In the 3D page the browser holds the stages itself (position: sticky): under a finger the page scrolls on another thread, and a pin set
// from script arrives a frame late, which reads as a jolt at every chapter. Same geometry as the ScrollTrigger pins below.
const STICKY = W3 && !!(window.CSS && CSS.supports && CSS.supports('position', 'sticky'));
function createPins() {
  secs.forEach((s, k) => {
    if (STICKY) {
      if (!s.box) { s.box = document.createElement('div'); s.box.className = 'pin-box'; s.stage.before(s.box); s.box.appendChild(s.stage); s.stage.style.position = 'sticky'; s.stage.style.top = '0'; }
      s.box.style.height = `calc(${pageH()}px + ${pinLen(s).toFixed(1)}px)`; return;
    }
    pinTriggers.push(ScrollTrigger.create({
      trigger: s.el, start: 'top top', end: () => `+=${pinLen(s)}`,
      pin: s.stage, pinSpacing: true, invalidateOnRefresh: true, anticipatePin: 1,
    }));
  });
}
function buildLayout() {
  pageH(true);
  S.bp = currentBP(); S.padBuilt = PAD;
  placeAfterBlocks();
  applyOverlap();
  fitNames();
  if (S.pins && gsap) {
    killPins();
    createPins();
    if (!S.smoothTween && !W3) {
      S.smoothTween = gsap.to(S.smooth, {
        y: () => ScrollTrigger.maxScroll(window), ease: 'none',
        scrollTrigger: { start: 0, end: 'max', scrub: REDUCED ? true : scroller.wheel ? 0.4 : W3 ? 1 : 0.8, invalidateOnRefresh: true },
      });
    }
    ScrollTrigger.refresh();
  }
  measure();
}
const refreshSoon = debounce(() => { if (S.pins && ScrollTrigger) ScrollTrigger.refresh(); measure(); }, 120);

function docTop(el) { return el.getBoundingClientRect().top + window.scrollY; }
function measure() {
  if (S.noteTurn) S.noteTurn(); // before the old measurements go
  S.vw = innerWidth; S.vh = innerHeight;
  // media and style values read once per layout change, never per frame
  S.navH = parseFloat(getComputedStyle(html).getPropertyValue('--nav-h')) || 64;
  S.coarse = isCoarse(); S.fine = isFine();
  S.max = Math.max(1, (S.pins && ScrollTrigger) ? ScrollTrigger.maxScroll(window) : document.documentElement.scrollHeight - innerHeight);
  const vh = W3 ? pageH() : S.vh;
  if (CINE) S.max = Math.max(1, document.documentElement.scrollHeight - LVH); // the end of the ride is where the page ends with the bar folded: the same place whatever the bar is doing
  secs.forEach((s) => { s.start = docTop(s.el); });
  secs.forEach((s, k) => {
    const next = secs[k + 1];
    s.span = next ? next.start - s.start : Math.max(1, S.max - s.start);
    const F = (isPhone() ? s.pinM : s.pin) * vh;
    s.pinDist = S.pins ? pinLen(s) : 0;
    // hold zones: the morph in takes the first 10% of the pin, the morph out the last 15%,
    // so a form and its text stand for 75% of every pin
    // in the 3D world a change of chapter always gets a good stretch of scroll, however short the chapter
    s.tin = k === 0 ? 0 : W3 ? clamp(0.1 * F, 0.42 * vh, 0.5 * vh) : 0.1 * F;
    s.tout = W3 ? clamp(0.15 * F, 0.72 * vh, 0.8 * vh) : 0.15 * F;
    s.arriveY = s.start + s.tin;
    s.departY = next ? next.start - s.tout : Infinity;
    const hasAfter = hasAfterContent(s) && s.after.offsetHeight > 0;
    let pe = next ? s.departY : S.max;
    if (hasAfter) pe = Math.min(pe, s.start + s.pinDist);
    s.phaseEndY = Math.max(pe, s.arriveY + 0.2 * vh);
  });
  S.bounds = secs.map((s) => clamp(s.start / S.max));
  if (contact) {
    const span = Math.max(1, S.max - contact.start);
    contact.gravityY = contact.start + 0.55 * span;
    contact.gravityOffY = contact.start + 0.45 * span;
  }
  headings.invalidate();
  resetAnchors();
  S.lastY = -1; // force a DOM pass
}
if (ScrollTrigger) ScrollTrigger.addEventListener('refresh', () => measure());

/* ------------------------------------------------------------------ state at scroll y */
function holdState(sec, u) {
  const tr = track(u, sec.def.forms);
  const r = sec.def.run(u) || {};
  return { kind: 'hold', sec, i: sec.i, u, a: tr.a, b: tr.b, t: tr.t, cam: r.cam || {}, phases: r.phases || [], phase: r.phase || 'a', zoom: r.zoom, ascii: r.ascii || 0 };
}
// The camera runs along one rail through the whole page. A chapter and the change after it take different
// amounts of scroll, so the change starts and ends at the speed of the chapter it touches: no step in the ride.
const railEase = (t, r) => t + (r - 1) * t * (1 - t) * (1 - 2 * t);
const railRate = (s, len) => clamp(len / Math.max(1, s.phaseEndY - s.arriveY), 0.3, 1.9);
function transState(P, N, t) {
  const rp = P.def.run(1) || {};
  const rn = N.def.run(0) || {};
  const a = lastForm(P.def), b = firstForm(N.def);
  const cam = {}, cam0 = {}, cam1 = {};
  const st = smooth(t);
  const pc = rp.cam || {}, nc = rn.cam || {};
  for (const k of new Set([...Object.keys(pc), ...Object.keys(nc)])) {
    const v0 = pc[k] != null ? pc[k] : ref(a, k);
    const v1 = nc[k] != null ? nc[k] : ref(b, k);
    cam[k] = lerp(v0, v1, st);
    cam0[k] = v0; cam1[k] = v1;
  }
  return {
    kind: 'trans', from: P, to: N, sec: t < 0.5 ? P : N, i: t < 0.5 ? P.i : N.i, t, a, b, cam, cam0, cam1,
    sa: 1 + railEase(t, railRate(P, N.arriveY - P.departY)), sb: railEase(t, railRate(N, N.arriveY - P.departY)) - 1,
    phases: [...(rp.phases || []), ...(rn.phases || [])],
    phaseFrom: rp.phase || 'a', phaseTo: rn.phase || 'a', zoomFrom: rp.zoom, zoomTo: rn.zoom,
  };
}
function stateAt(y) {
  let i = 0;
  for (let k = 0; k < secs.length; k++) if (y >= secs[k].start - 0.5) i = k;
  const s = secs[i];
  if (i > 0 && y < s.arriveY) { const P = secs[i - 1]; return transState(P, s, remap(y, P.departY, s.arriveY)); }
  if (i < secs.length - 1 && y > s.departY) { const N = secs[i + 1]; return transState(s, N, remap(y, s.departY, N.arriveY)); }
  return holdState(s, remap(y, s.arriveY, s.phaseEndY));
}

/* ------------------------------------------------------------------ engine output */
function sendEngine(st) {
  const E = S.E;
  if (!E) return;
  const tt = Math.round(st.t * 10000) / 10000;
  if (st.a !== sent.a || st.b !== sent.b || Math.abs(tt - sent.t) > 0.0004) {
    E.blend(st.a, st.b, tt);
    sent.a = st.a; sent.b = st.b; sent.t = tt;
  }
  // parked mid-transition: the engine resolves to the nearer form, so the camera goes there too
  const pk = parkedSec(st);
  const cam = REDUCED ? {} : pk ? (pk === st.from ? st.cam0 : st.cam1) : st.cam;
  const out = {};
  let changed = false;
  for (const k of CAMKEYS) {
    const v = cam[k] != null ? cam[k] : null;
    const pv = k in sent.cam ? sent.cam[k] : undefined;
    const same = v === null ? pv === null : (pv != null && Math.abs(v - pv) < 0.0008);
    if (!same) { out[k] = v; sent.cam[k] = v; changed = true; }
  }
  if (changed) E.setCamera(out);
  for (const [f, k, v] of st.phases) {
    const key = `${f}|${k}`;
    const pv = sent.phases.get(key);
    if (pv === undefined || Math.abs(pv - v) > 0.0005) { E.setPhase(f, k, v); sent.phases.set(key, v); }
  }
  // mid-morph, the grains resolve into glyph cells for a beat, then settle back into grains
  const bt = pk ? 0 : st.t;
  const pulse = st.a !== st.b ? Math.pow(Math.max(0, 4 * bt * (1 - bt)), 1.6) * 0.8 : 0;
  const asc = Math.round(Math.max(pulse, st.ascii || 0) * 100) / 100;
  if (asc !== sent.ascii) { E.setAscii(asc); sent.ascii = asc; }
}

/* anchors: image forms glued to their figures, procedural forms to their slots,
   name and sign-off to their DOM twins (viewport css px). */
let anchorEls = [];
function resetAnchors() {
  anchorEls = [];
  for (const s of secs) {
    const list = [];
    $$('[data-anchor]', s.el).forEach((fig) => { if (!fig.dataset.part) list.push({ kind: 'photo', name: fig.dataset.anchor, el: fig.querySelector('.photo-box') || fig }); });
    $$('.form-slot[data-forms]', s.el).forEach((slot) => list.push({ kind: 'slot', names: slot.dataset.forms.split(/\s+/), el: slot }));
    if (s.id === 'hero' && !W3) list.push({ kind: 'text', name: 'name', el: $('#name') });
    if (s.id === 'contact') list.push({ kind: 'text', name: 'signoff', el: $('#signoff') });
    anchorEls[s.i] = list;
  }
  sent.anchors.clear();
}
const rkey = (r) => `${r.x.toFixed(1)},${r.y.toFixed(1)},${r.w.toFixed(1)},${r.h.toFixed(1)}`;
function sendAnchor(name, r) {
  const k = rkey(r) + (r.lines ? `|${r.lines.length}` : '');
  if (sent.anchors.get(name) === k) return;
  sent.anchors.set(name, k);
  S.E.setAnchor(name, r);
}
function sendAnchors(i) {
  if (!S.E) return;
  let od = false;
  for (let k = Math.max(0, i - 1); k <= Math.min(secs.length - 1, i + 1); k++) {
    const list = anchorEls[k] || [];
    for (const a of list) {
      const r = rectOf(a.el);
      if (r.w < 1 || r.h < 1) continue;
      if (a.kind === 'slot') {
        for (const n of a.names) {
          sendAnchor(n, r);
        }
        continue;
      }
      if (a.kind === 'text') {
        const ink = inkRect(a.el);
        if (ink) sendAnchor(a.name, ink);
        continue;
      }
      sendAnchor(a.name, r);
    }
    if (secs[k] === odSec) od = true;
  }
  // writes last, after every rect read above (no forced layout inside the loop);
  // the truck is the one actually sent (parked passes differ from st.cam)
  if (od) layoutOffDuty(REDUCED ? 0 : sent.cam.truck || 0);
}

/* ink bounds of a DOM twin (h1 or sign-off): the engine fits its glyph ink to the anchor,
   so passing the ink rect lines the grain letters up with the masked DOM letters. */
const inkCtx = document.createElement('canvas').getContext('2d');
const inkCache = new Map();
function glyphMetrics(text, F) {
  const key = `${text}|${F}`;
  if (inkCache.has(key)) return inkCache.get(key);
  inkCtx.font = `800 ${F}px "Mona Grain", "Mona Sans", sans-serif`;
  const m = inkCtx.measureText(text);
  const first = inkCtx.measureText(text[0]);
  const last = inkCtx.measureText(text[text.length - 1]);
  const v = {
    asc: m.actualBoundingBoxAscent, desc: m.actualBoundingBoxDescent,
    lb: first.actualBoundingBoxLeft, // ink left of the pen origin (positive = beyond)
    rb: last.width - last.actualBoundingBoxRight, // right side bearing of the last glyph
  };
  inkCache.set(key, v);
  return v;
}
function inkRect(el) {
  const F = parseFloat(getComputedStyle(el).fontSize);
  if (!F) return null;
  const ls = -0.01 * F;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const line of $$('.name-line', el)) {
    const text = line.textContent;
    const probe = $('.bl', line);
    if (!text || !probe) continue;
    const lr = line.getBoundingClientRect();
    const base = probe.getBoundingClientRect().top;
    const g = glyphMetrics(text, F);
    x0 = Math.min(x0, lr.left - g.lb);
    x1 = Math.max(x1, lr.right - ls - g.rb);
    y0 = Math.min(y0, base - g.asc);
    y1 = Math.max(y1, base + g.desc);
  }
  if (!isFinite(x0)) return null;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
$$('.name-line').forEach((l) => { const b = document.createElement('span'); b.className = 'bl'; b.setAttribute('aria-hidden', 'true'); l.appendChild(b); });

/* Off duty: the engine lays out both photos itself (forest near, motion-blur 500px deep),
   so in grains mode the DOM figures follow the engine's projection for the cursor reveal.
   Geometry mirrors offdutyGen() in grains-forms.js. */
const OD = {
  desk: [{ x: -330, y: 20, z: 0, h: 640, dz: 20 }, { x: 330, y: -96, z: -500, h: 600, dz: 15 }],
  narrow: [{ x: 0, y: 260, z: 0, h: 560, dz: 20 }, { x: 120, y: -360, z: -500, h: 520, dz: 15 }],
};
function odProject(A, truck) {
  const imgs = (S.vw < 761 ? OD.narrow : OD.desk).map((q) => ({ ...q, w: q.h * 0.75 }));
  let bx0 = Infinity, bx1 = -Infinity, by0 = Infinity, by1 = -Infinity, bz0 = Infinity, bz1 = -Infinity;
  for (const q of imgs) {
    bx0 = Math.min(bx0, q.x - q.w / 2); bx1 = Math.max(bx1, q.x + q.w / 2);
    by0 = Math.min(by0, q.y - q.h / 2); by1 = Math.max(by1, q.y + q.h / 2);
    bz0 = Math.min(bz0, q.z - q.dz); bz1 = Math.max(bz1, q.z + q.dz);
  }
  const cx = (bx0 + bx1) / 2, cy = (by0 + by1) / 2, cz = (bz0 + bz1) / 2;
  const s = Math.min(A.w / (bx1 - bx0), A.h / (by1 - by0));
  const ox = A.x + A.w / 2 - S.vw / 2, oy = S.vh / 2 - (A.y + A.h / 2);
  const D = S.vh * D_FACTOR;
  return imgs.map((q) => {
    const wx = (q.x - cx) * s + ox, wy = (q.y - cy) * s + oy, wz = (q.z - cz) * s;
    const k = D / (D - wz);
    const sx = S.vw / 2 + (wx - truck) * k, sy = S.vh / 2 - wy * k;
    return { x: sx - (q.w * s * k) / 2, y: sy - (q.h * s * k) / 2, w: q.w * s * k, h: q.h * s * k };
  });
}
// pick the anchor so the projected pair fills the slot (perspective makes the near photo bigger)
function odAnchorFor(R) {
  let A = { ...R };
  for (let it = 0; it < 3; it++) {
    const [f, b] = odProject(A, 0);
    const ux0 = Math.min(f.x, b.x), uy0 = Math.min(f.y, b.y), ux1 = Math.max(f.x + f.w, b.x + b.w), uy1 = Math.max(f.y + f.h, b.y + b.h);
    const k = Math.min(R.w / (ux1 - ux0), R.h / (uy1 - uy0));
    const nw = A.w * k, nh = A.h * k;
    A = { x: A.x + (A.w - nw) / 2, y: A.y + (A.h - nh) / 2, w: nw, h: nh };
    const [f2, b2] = odProject(A, 0);
    const cxu = (Math.min(f2.x, b2.x) + Math.max(f2.x + f2.w, b2.x + b2.w)) / 2;
    const cyu = (Math.min(f2.y, b2.y) + Math.max(f2.y + f2.h, b2.y + b2.h)) / 2;
    A.x += R.x + R.w / 2 - cxu; A.y += R.y + R.h / 2 - cyu;
  }
  return A;
}
const odSec = secById('off-duty');
const odSlot = odSec ? $('.od-slot', odSec.el) : null;
const odFigs = odSec ? [$('.photo-forest', odSec.el), $('.photo-blur', odSec.el)] : [];
function layoutOffDuty(truck) {
  if (!odSlot || !html.classList.contains('grains-on')) return;
  const R0 = rectOf(odSlot);
  if (R0.w < 10 || R0.h < 10) return;
  // the camera trucks +-OD_TRUCK px across the pin: inset the fit by that travel (x1.15 for the near
  // photo's perspective) so neither photo nor its caption leaves the slot at either end
  const ins = REDUCED ? 0 : Math.min(OD_TRUCK * 1.15, R0.w * 0.08);
  const R = { x: R0.x + ins, y: R0.y, w: R0.w - 2 * ins, h: R0.h };
  const A = odAnchorFor(R);
  sendAnchor('offduty', A);
  const stageR = odSec.stage.getBoundingClientRect();
  odProject(A, truck).forEach((q, i) => {
    const fig = odFigs[i];
    if (!fig) return;
    fig.classList.add('is-placed');
    fig.style.left = `${(q.x - stageR.left).toFixed(1)}px`;
    fig.style.top = `${(q.y - stageR.top).toFixed(1)}px`;
    fig.style.width = `${q.w.toFixed(1)}px`;
    fig.style.setProperty('--x', `${(q.x - stageR.left).toFixed(1)}px`);
    const box = $('.photo-box', fig);
    box.style.height = `${q.h.toFixed(1)}px`;
  });
}

/* quiet rects: the nav plus the three largest visible text blocks */
function sendQuiet(i) {
  if (!S.E) return;
  const navH = S.navH || 64; // cached in measure(): a computed-style read here forced a style recalc per frame
  const rects = [[0, 0, S.vw, navH]];
  const cands = [];
  for (let k = Math.max(0, i - 1); k <= Math.min(secs.length - 1, i + 1); k++) {
    const s = secs[k];
    for (const el of $$('[data-quiet]', s.el)) {
      const inAfter = !!el.closest('.after');
      let shown = inAfter || el.classList.contains('is-shown') || (el.closest('[data-in]') && el.closest('[data-in]').classList.contains('is-shown')) || !!el.closest('.rz-card.is-live');
      if (el.dataset.quiet === 'live') { const cs = getComputedStyle(el); shown = cs.visibility === 'visible' && parseFloat(cs.opacity) > 0.5; }
      if (!shown) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.bottom < 0 || r.top > S.vh || r.right < 0 || r.left > S.vw) continue;
      const x = Math.max(0, r.left - 10), y = Math.max(0, r.top - 10);
      const w = Math.min(S.vw, r.right + 10) - x, h = Math.min(S.vh, r.bottom + 10) - y;
      cands.push([x, y, w, h]);
    }
  }
  // merge blocks that overlap or touch, then keep the biggest three
  const merged = [];
  for (const c of cands.sort((p, q) => p[1] - q[1])) {
    const m = merged.find((q) => !(c[0] > q[0] + q[2] + 16 || c[0] + c[2] < q[0] - 16 || c[1] > q[1] + q[3] + 16 || c[1] + c[3] < q[1] - 16));
    if (m) {
      const x0 = Math.min(m[0], c[0]), y0 = Math.min(m[1], c[1]);
      const x1 = Math.max(m[0] + m[2], c[0] + c[2]), y1 = Math.max(m[1] + m[3], c[1] + c[3]);
      m[0] = x0; m[1] = y0; m[2] = x1 - x0; m[3] = y1 - y0;
    } else merged.push(c.slice());
  }
  merged.sort((p, q) => q[2] * q[3] - p[2] * p[3]);
  rects.push(...merged.slice(0, 3).map((r) => r.map((v) => Math.round(v))));
  const key = JSON.stringify(rects);
  if (key !== sent.quiet) { sent.quiet = key; S.E.setQuietRects(rects); }
}

/* ------------------------------------------------------------------ DOM states */
const ORDER = { a: 0, b: 1, c: 2, d: 3 };
function phaseOK(el, phase) {
  if (el.dataset.only) return el.dataset.only.split(' ').includes(phase);
  if (el.dataset.show) return (ORDER[phase] || 0) >= (ORDER[el.dataset.show] || 0);
  return true;
}
const NAVMAP = { mocklytics: 'work', 'column-seven': 'work', tier: 'work', absolute: 'work', hisaab: 'work', receipts: 'receipts', now: 'now', contact: 'contact' };
const navLinks = $$('.nav-links a[data-nav]');
let lastNav = '';
let lastLabel = '';
function setCanvasLabel(text) {
  if (!canvas || text === lastLabel) return;
  lastLabel = text;
  if (text) { canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', text); canvas.removeAttribute('aria-hidden'); }
  else { canvas.removeAttribute('role'); canvas.removeAttribute('aria-label'); canvas.setAttribute('aria-hidden', 'true'); }
}
/* receipts cards ride the zoom: each one grows in as its figure arrives and blows past the
   reader with it. Only the two cards near the camera are ever written to. */
const rzCards = $$('#receipts .rz-card').map((el) => ({ el, key: '' }));
const easeOut = (x) => 1 - (1 - x) * (1 - x) * (1 - x);
function rzApply(p) {
  for (let j = 0; j < rzCards.length; j++) {
    const c = rzCards[j];
    let a = 0, sc = 1, ty = 0;
    if (p != null) {
      const q = p - j;
      if (q < 0) { a = clamp(1 + q / 0.5); sc = 0.78 + 0.22 * easeOut(a); ty = (1 - a) * 18; }
      else { a = clamp(1 - (q - 0.1) / 0.4); sc = 1 + 0.5 * (1 - a) * (1 - a) + 0.12 * (1 - a); ty = -(1 - a) * 10; }
    }
    const key = a < 0.01 ? 'h' : `${a.toFixed(3)}|${sc.toFixed(3)}`;
    if (key === c.key) continue;
    c.key = key;
    if (key === 'h') { c.el.classList.remove('is-live', 'is-vis'); c.el.style.opacity = '0'; continue; }
    c.el.classList.add('is-vis');
    c.el.classList.toggle('is-live', a > 0.7);
    c.el.style.opacity = (a * a * (3 - 2 * a)).toFixed(3);
    c.el.style.transform = `translate3d(0, ${ty.toFixed(1)}px, 0) scale(${sc.toFixed(3)})`;
  }
}
const rzSec = secById('receipts');

/* The engine resolves a blend that rests mid-morph for 0.3 s to the nearer form (grains.js
   updateBlend). When the scroll is parked inside a transition window, the section whose form wins
   shows its text too, so a fully formed picture never stands without its words. */
const PARK_MS = 320;
// outgoing text holds until the incoming form has mostly landed, then the two cross-fade
const XFADE = 0.6;
function parkedSec(st) {
  if (!S.parked || !st || st.kind !== 'trans') return null;
  return st.t < 0.5 ? st.from : st.to;
}

// receipts zoom cards
function rzCardsAt(st, pk, noGL) {
  if (!rzSec) return;
  let z = null;
  if (!noGL && rzSec.on && rzSec.phase === 'a') {
    if (pk === rzSec) z = st.kind === 'trans' ? (st.from === rzSec ? st.zoomFrom : st.zoomTo) : null;
    else if (st.kind === 'hold' && st.sec === rzSec) z = st.zoom;
    else if (st.kind === 'trans') z = st.to === rzSec ? st.zoomTo : st.from === rzSec ? st.zoomFrom : null;
  }
  rzApply(z);
}
/* The ride through the receipts has weight: however hard the flick, the camera passes the figures
   one after another at a speed the eye can follow, then settles where the scroll is. */
const RZ_TOP = 2.4; // figures per second
const zoomKey = (st) => (st.kind === 'hold' ? 'zoom' : st.zoomFrom != null ? 'zoomFrom' : 'zoomTo');
function rzGlide(st, dt, fresh) {
  if (!W3 || !st) return false;
  const k = zoomKey(st); if (fresh) S.zT = st[k];
  if (S.zT == null) { S.zL = null; return false; }
  if (S.zL == null || S.jump || REDUCED) S.zL = S.zT;
  const d = S.zT - S.zL, was = S.zL, top = RZ_TOP * dt * (1 + Math.max(0, Math.abs(d) - 2) * 0.6);
  S.zL = Math.abs(d) < 0.0008 ? S.zT : was + clamp(d * (1 - Math.exp(-dt * 7)), -top, top);
  st[k] = S.zL; return S.zL !== was;
}

function applyDom(y, st) {
  const noGL = S.mode === 'nowebgl';
  const pk = parkedSec(st);
  for (const s of secs) {
    let on;
    if (noGL) on = true;
    else if (st.kind === 'trans' && (st.from === s || st.to === s)) on = st.from === s ? st.t < XFADE : st.t >= XFADE;
    else on = (s.i === 0 || y >= s.arriveY - 1) && y <= s.departY;
    let past = !noGL && !on && y > s.departY;
    if (pk) { on = s === pk; past = !on && s.i < pk.i; }
    let phase = s.phase || 'a';
    if (st.kind === 'hold' && st.sec === s) phase = st.phase;
    else if (st.kind === 'trans' && st.from === s) phase = st.phaseFrom;
    else if (st.kind === 'trans' && st.to === s) phase = st.phaseTo;
    else if (s.i < st.i) phase = (s.def.run(1) || {}).phase || 'a';
    else if (s.i > st.i) phase = (s.def.run(0) || {}).phase || 'a';
    if (noGL) phase = 'c';
    if (phase !== s.phase) { s.phase = phase; s.el.dataset.phase = phase; }
    // its words belong to the picture now on screen (phones and tablets: the stages are fixed layers, css/w3.css, and only the ones in use are painted)
    const near = noGL || s === pk || (st.kind === 'trans' ? st.from === s || st.to === s : st.sec === s);
    if (near !== s.near) { s.near = near; s.el.classList.toggle('is-near', near); }
    if (on !== s.on) {
      s.on = on;
      s.el.classList.toggle('is-on', on);
    }
    if (!s.entered && !noGL) {
      const P = secs[s.i - 1];
      const early = P ? s.arriveY - 0.5 * (s.arriveY - P.departY) : 0;
      if (y >= early && y <= s.departY) { s.entered = true; const hd = $('[data-condense]', s.stage); if (hd) headings.enter(hd); }
    }
    if (past !== s.past) { s.past = past; s.el.classList.toggle('is-past', past); }
    let n = 0;
    for (const b of s.blocks) {
      let show = on && phaseOK(b, phase);
      if (b === hint.el && !S.loaded) show = false;
      if (s.i === 0 && !S.heroReady) show = false; // the name pours in first; its words follow
      const was = b.classList.contains('is-shown');
      if (show !== was) {
        if (show) { b.style.setProperty('--i', String(n++)); b.classList.add('is-shown'); if (b.hasAttribute('data-condense')) headings.enter(b); }
        else b.classList.remove('is-shown');
      }
      b.classList.toggle('is-past', !show && past);
    }
  }

  rzCardsAt(st, pk, noGL);

  // nav current, heap, canvas label
  const dom = st.sec;
  S.dominant = dom.i;
  const nav = NAVMAP[dom.id] || '';
  if (nav !== lastNav) {
    lastNav = nav;
    navLinks.forEach((a) => (a.dataset.nav === nav ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
  }
  if (finale.state !== 'formed' && dom === contact) setCanvasLabel(T.labelPile);
  else if (dom.id === 'hero' && !W3) setCanvasLabel(T.labelHero);
  else if (dom.id === 'column-seven') setCanvasLabel(T.labelC7);
  else setCanvasLabel('');

  // twins: the h1 only while the name is the form; the sign-off while it stands
  reveal.setTwinEnabled($('#name'), W3 ? false : pk ? pk.id === 'hero' : st.kind === 'hold' ? st.sec.id === 'hero' : st.from && st.from.id === 'hero' && st.t < 0.2);
  reveal.setTwinEnabled($('#signoff'), (st.kind === 'hold' || pk) && (pk || st.sec) === contact && (finale.state === 'formed' || finale.state === 'rebuilt'));

  // heading wind target: the heading of the held chapter
  const h = pk ? $('[data-condense]', pk.stage) : st.kind === 'hold' ? $('[data-condense]', st.sec.stage) : null;
  headings.setCurrent(h && h.classList.contains('is-shown') ? h : null);
}

/* Photos rest as photos (round 3): after 300 ms without scrolling on a photo form's hold (or a
   parked transition that resolved to one), the engine's grains step aside (setRest) and the real
   picture fades in at full colour. Any scroll movement puts the grains back. Portrait excluded. */
const REST_FORMS = { city: ['.photo-city:not(.photo-monet)'], monet: ['.photo-monet'], iit: ['.photo-iit'], suit: ['.photo-suit'], offduty: ['.photo-forest', '.photo-blur'] };
const restFigs = {};
for (const k in REST_FORMS) restFigs[k] = REST_FORMS[k].map((sel) => $(sel)).filter(Boolean);
const REST_MS = 300;
// Photos stay made of grains at rest; only the cursor uncovers the part of the photo under it (client's call, 7 Dec).
const PHOTO_REST = false;
let restForm = null;
function restingForm(st) {
  if (!st) return null;
  let f = null;
  if (st.kind === 'hold') f = st.a === st.b || st.t >= 1 ? st.b : S.parked ? (st.t < 0.5 ? st.a : st.b) : null;
  else if (S.parked) f = st.t < 0.5 ? st.a : st.b;
  if (!f || !REST_FORMS[f]) return null;
  // only while its figure is actually on screen (iit and suit appear with their phase)
  return restFigs[f].some((fig) => !fig.hasAttribute('data-in') || fig.classList.contains('is-shown') || fig.closest('.after')) ? f : null;
}
function setRestForm(f) {
  if (f === restForm) return;
  if (restForm) {
    S.E && S.E.setRest(restForm, 0);
    restFigs[restForm].forEach((fig) => fig.classList.remove('is-rest'));
  }
  restForm = f;
  if (f) {
    S.E && S.E.setRest(f, 1);
    restFigs[f].forEach((fig) => fig.classList.add('is-rest'));
    reveal.leave();
  }
}

/* 7. text that scrolls up toward the nav (narrow after-flow, a stage sliding away) fades out
   before it reaches the logo. Stages pinned at the top never trigger it. */
function underNav(i) {
  const marks = [];
  for (let k = Math.max(0, i - 1); k <= Math.min(secs.length - 1, i + 1); k++) {
    const s = secs[k];
    const out = S.rawPrev - s.start - s.pinDist; if (W3 && out < -S.vh) continue; // still pinned, nothing of it is near the top: no need to ask the layout
    const moved = W3 ? out > 2 : s.stage.getBoundingClientRect().top < -2;
    const els = moved ? s.blocks.slice() : [];
    if (s.after) els.push(...s.after.children);
    for (const el of els) {
      const r = el.getBoundingClientRect();
      marks.push([el, r.height > 0 && r.top < 96 && r.bottom > 0]);
    }
    if (!moved) for (const b of s.blocks) if (b.classList.contains('is-under-nav')) marks.push([b, false]);
  }
  for (const [el, on] of marks) el.classList.toggle('is-under-nav', on);
}

/* films in pinned stages play ahead: from the last 40% of the previous section's hold (a calm
   moment, no morph in flight) until the next section arrives, so the video's start-up cost never
   lands inside a transition. Films in normal flow (.after, no WebGL) use films.js' observer. */
const filmSecs = $$('[data-film]').map((fig) => ({ fig, sec: secs.find((s) => s.el.contains(fig)) }));
function updateFilms(y) {
  for (const f of filmSecs) {
    if (!f.sec) continue;
    const pinned = S.pins && S.mode !== 'nowebgl' && !f.fig.closest('.after');
    if (!pinned) { films.want(f.fig, null); continue; }
    const s = f.sec, P = secs[s.i - 1], N = secs[s.i + 1];
    const from = P ? P.departY - 0.4 * Math.max(0, P.departY - P.arriveY) : -1;
    const to = N ? N.arriveY : Infinity;
    films.want(f.fig, y >= from && y <= to);
  }
}

/* ------------------------------------------------------------------ finale (6.13) */
const finale = { state: 'formed', timer: 0 };
const contactEl = $('#contact');
function finaleClasses() {
  contactEl.classList.toggle('is-gravity', finale.state === 'falling' || finale.state === 'pile' || finale.state === 'rebuilding');
  contactEl.classList.toggle('is-pile', finale.state === 'pile');
  contactEl.classList.toggle('is-rebuilt', finale.state === 'rebuilt');
}
function finaleDrop() {
  if (W3) return;
  if (finale.state !== 'formed' && finale.state !== 'rebuilt') return;
  finale.state = 'falling';
  S.E && S.E.setGravity(true);
  heap && heap.tip(true);
  finaleClasses();
  clearTimeout(finale.timer);
  finale.timer = setTimeout(() => finalePile(), S.E && S.E.hasSettled ? 4200 : 2400);
}
function finalePile() {
  if (finale.state !== 'falling') return;
  finale.state = 'pile';
  finaleClasses();
}
function finaleRebuild(fromScroll) {
  if (finale.state === 'rebuilt' && fromScroll) { finale.state = 'formed'; finaleClasses(); return; }
  if (finale.state !== 'falling' && finale.state !== 'pile') return;
  finale.state = 'rebuilding';
  finale.fromScroll = !!fromScroll;
  finaleClasses();
  heap && heap.tip(false);
  if (S.E) { const p = S.E.rebuild(); if (p && p.then) p.then(() => finaleRebuilt()); }
  clearTimeout(finale.timer);
  finale.timer = setTimeout(finaleRebuilt, S.E && S.E.hasSettled ? 6500 : 2600);
}
function finaleRebuilt() {
  if (finale.state !== 'rebuilding') return;
  finale.state = finale.fromScroll ? 'formed' : 'rebuilt';
  finaleClasses();
  if (!finale.fromScroll) {
    // put the button back once the pile settles again: handled by finaleDrop on the next click
  }
}
$('#rebuild').addEventListener('click', () => finaleRebuild(false));
function finaleScroll(y, st) {
  if (!contact || S.mode === 'nowebgl') return;
  if (y >= contact.gravityY && st.sec === contact && finale.state === 'formed' && S.loaded) finaleDrop();
  else if (y < contact.gravityOffY) finaleRebuild(true);
}

/* ------------------------------------------------------------------ copy email */
const copyBtn = $('#copy-email');
const toast = $('#toast');
let copyTimer = 0;
copyBtn.addEventListener('click', async () => {
  let ok = false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(EMAIL); ok = true; }
  } catch (e) { ok = false; }
  if (!ok) {
    try {
      const sel = window.getSelection();
      const r = document.createRange();
      r.selectNodeContents($('#email-link'));
      sel.removeAllRanges(); sel.addRange(r);
      ok = document.execCommand && document.execCommand('copy');
      if (ok) sel.removeAllRanges();
    } catch (e) { ok = false; }
  }
  const label = copyBtn.querySelector('.btn-label');
  clearTimeout(copyTimer);
  if (ok) {
    label.textContent = T.copied;
    toast.classList.add('sr-only');
    toast.textContent = T.copied;
    copyTimer = setTimeout(() => { label.textContent = T.copyLabel; toast.textContent = ''; }, 2400);
  } else {
    toast.classList.remove('sr-only');
    toast.textContent = T.copyFail;
    try { const sel = window.getSelection(); const r = document.createRange(); r.selectNodeContents($('#email-link')); sel.removeAllRanges(); sel.addRange(r); } catch (e) { /* ignore */ }
    copyTimer = setTimeout(() => { toast.textContent = ''; }, 6000);
  }
});

/* ------------------------------------------------------------------ dialogs */
function setHash(h) {
  try { history.replaceState(null, '', h || (location.pathname + location.search)); }
  catch (e) { try { if (h) location.hash = h; } catch (e2) { /* sandbox */ } }
}
const resumeDlg = createDialog($('#resume'), {
  reduced: REDUCED,
  onOpen() {
    S.overlay = true; scroller.lock(true);
    cursor && cursor.reset();
    if (S.E) { S.E.pointerLeave(); S.E.goTo('resume-band', { duration: 1200 }); } else if (S.wantEngine) S.wantEngine();
    reveal.leave();
    if (location.hash !== '#resume') setHash('#resume');
  },
  onClose() {
    S.overlay = false; scroller.lock(false);
    resetSent();
    S.lastY = -1;
    if (location.hash === '#resume') setHash('');
  },
});
const menuDlg = createDialog($('#menu'), { reduced: REDUCED, onOpen() { S.overlay = true; scroller.lock(true); cursor && cursor.reset(); $('[data-menu-open]').setAttribute('aria-expanded', 'true'); }, onClose() { S.overlay = resumeDlg.isOpen; scroller.lock(false); $('[data-menu-open]').setAttribute('aria-expanded', 'false'); } });
$('[data-menu-open]').addEventListener('click', (e) => menuDlg.open(e.currentTarget));
window.addEventListener('hashchange', () => {
  if (location.hash === '#resume' && !resumeDlg.isOpen) resumeDlg.open();
  else if (location.hash !== '#resume' && resumeDlg.isOpen) resumeDlg.close();
});

/* ------------------------------------------------------------------ in-page links and jumps */
document.addEventListener('click', (e) => {
  const a = e.target.closest && e.target.closest('a[href^="#"]');
  if (!a) return;
  const id = a.getAttribute('href').slice(1);
  if (id === 'resume') {
    e.preventDefault();
    const opener = menuDlg.isOpen ? $('[data-menu-open]') : a;
    if (menuDlg.isOpen) menuDlg.close();
    resumeDlg.open(opener);
    return;
  }
  if (id === 'main') return;
  const s = secById(id);
  if (!s) return;
  e.preventDefault();
  if (menuDlg.isOpen) menuDlg.close();
  if (resumeDlg.isOpen) resumeDlg.close();
  jumpTo(id, { keyboard: e.detail === 0 });
});

function targetY(s) {
  if (s.i === 0) return 0;
  return clamp(Math.round(s.arriveY + 4), 0, S.max);
}
function jumpTo(id, { instant = false, keyboard = false } = {}) {
  const s = secById(id);
  if (!s) return;
  const to = targetY(s);
  const from = window.scrollY;
  if (finale.state !== 'formed' && finale.state !== 'rebuilding' && s !== contact) { finale.state = 'pile'; finaleRebuild(true); }
  const done = () => {
    afterJump(to, Math.abs(to - from) > 1.5 * S.vh);
    if (keyboard) {
      const h = $('h1, h2, h3, .lead', s.stage) || s.el;
      if (!h.hasAttribute('tabindex')) h.setAttribute('tabindex', '-1');
      h.focus({ preventScroll: true });
    }
  };
  scroller.halt();
  if (REDUCED || instant || Math.abs(to - from) < 2) { window.scrollTo(0, to); done(); return; }
  S.jump = { from, to, t0: performance.now(), dur: 1200, big: Math.abs(to - from) > 1.5 * S.vh, done };
}
function afterJump(y, big) {
  S.jump = null;
  if (S.smoothTween && S.smoothTween.scrollTrigger) {
    const tw = S.smoothTween.scrollTrigger.getTween && S.smoothTween.scrollTrigger.getTween();
    if (tw) tw.progress(1);
  }
  S.smooth.y = y; S.smooth.v = 0;
  if (big && S.E) {
    const st = stateAt(y);
    const form = st.t < 0.5 ? st.a : st.b;
    S.E.goTo(form, { duration: 1800 });
    sent.a = st.a; sent.b = st.b; sent.t = Math.round(st.t * 10000) / 10000;
  }
  S.lastY = -1;
}
['wheel', 'touchstart', 'keydown'].forEach((ev) => window.addEventListener(ev, (e) => {
  if (!S.jump) return;
  if (ev === 'keydown' && !['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key)) return;
  const j = S.jump; S.jump = null; afterJump(window.scrollY, j.big);
}, { passive: true }));

/* keyboard focus inside a section that is not on screen: bring it into view */
main.addEventListener('focusin', (e) => {
  if (S.mode === 'nowebgl' || S.jump) return;
  const t = e.target;
  const s = secs.find((q) => q.el.contains(t));
  if (!s || t === s.el || t.closest('.after')) return;
  const block = t.closest('[data-in]');
  if (block && block.classList.contains('is-shown') && s.on) return;
  if (!block && s.on) return;
  let y = targetY(s);
  if (block && (block.dataset.show === 'b')) y = Math.round(s.arriveY + (s.phaseEndY - s.arriveY) * 0.66);
  scroller.halt();
  window.scrollTo(0, y);
  afterJump(y, true);
});

/* ------------------------------------------------------------------ pointer */
function windOn() { return S.E && S.loaded && !S.overlay && !REDUCED; }
window.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') return;
  S.ptrTouch = false;
  const now = performance.now();
  const dt = Math.min(0.1, (now - S.ptr.last) / 1000);
  S.ptr.x = e.clientX; S.ptr.y = e.clientY; S.ptr.has = true; S.ptr.down = e.buttons > 0; S.ptr.last = now;
  if (windOn()) S.E.setPointer(e.clientX, e.clientY, S.ptr.down);
  if (!S.overlay) reveal.pointer(e.clientX, e.clientY, { down: S.ptr.down });
  if (S.loaded && S.dominant === 0 && hint.stage === 0) {
    hint.windTime += dt;
    if (hint.windTime > 4) { hint.stage = 1; if (!hint.egg) setHint(T.hintClick); }
  }
  if (corner.idle) { corner.idle = false; idleEl.classList.remove('is-on'); }
  activityThrottled();
}, { passive: true });
let actT = 0;
function activityThrottled() { const n = performance.now(); if (n - actT > 1000) { actT = n; activity(); } }
document.documentElement.addEventListener('pointerleave', () => { S.ptr.has = false; S.E && S.E.pointerLeave(); reveal.leave(); });

/* On touch, a finger that is scrolling must never uncover photos. The real photo shows only
   under a finger that has rested still for a moment (press and hold), or briefly after a tap. */
const TP = { x: 0, y: 0, t: 0, moved: false, hold: false, timer: 0 };
function onTouch(e) {
  const t = e.touches[0];
  if (!t) return;
  S.ptrTouch = true;
  S.ptr.x = t.clientX; S.ptr.y = t.clientY; S.ptr.has = true; S.ptr.down = true;
  if (windOn()) S.E.setPointer(t.clientX, t.clientY, true);
  if (e.type === 'touchstart') {
    clearTimeout(TP.timer);
    Object.assign(TP, { x: t.clientX, y: t.clientY, t: performance.now(), moved: false, hold: false });
    TP.timer = setTimeout(() => {
      if (TP.moved || S.overlay) return;
      TP.hold = true;
      reveal.pointer(S.ptr.x, S.ptr.y, { down: true, touch: true });
    }, 260);
  } else if (!TP.moved && Math.hypot(t.clientX - TP.x, t.clientY - TP.y) > 9) {
    TP.moved = true;
    if (!TP.hold) clearTimeout(TP.timer);
  }
  if (TP.hold && !S.overlay) reveal.pointer(t.clientX, t.clientY, { down: true, touch: true });
  if (S.loaded && S.dominant === 0 && hint.stage === 0 && e.type === 'touchmove') {
    hint.windTime += 1 / 60;
    if (hint.windTime > 4) { hint.stage = 1; setHint(T.hintClick); }
  }
}
window.addEventListener('touchstart', onTouch, { passive: true });
window.addEventListener('touchmove', onTouch, { passive: true });
window.addEventListener('touchend', () => {
  S.ptr.down = false; S.ptr.has = false; S.E && S.E.pointerLeave();
  clearTimeout(TP.timer);
  const tap = !TP.moved && !TP.hold && performance.now() - TP.t < 260;
  if (tap && !S.overlay) { reveal.pointer(TP.x, TP.y, { down: true, touch: true }); reveal.leave(1200); }
  else reveal.leave(TP.hold ? 600 : 0);
  TP.hold = false;
}, { passive: true });
// finale: once the page has ended, drags over the pile stir it instead of bouncing the page
contactEl.addEventListener('touchmove', (e) => {
  if (finale.state !== 'pile' && finale.state !== 'falling') return;
  const t = e.touches[0];
  if (t && t.clientY > S.vh * 0.62 && window.scrollY >= S.max - 2 && e.cancelable) e.preventDefault();
}, { passive: W3 }); // the 3D page has no pile to stir, and a listener that may stop the scroll makes the browser wait for it on every move

/* clicks and taps on empty canvas send a shockwave */
document.addEventListener('click', (e) => {
  if (!S.loaded || S.overlay || REDUCED || !S.E) return;
  const t = e.target;
  if (!(t instanceof Element)) return;
  if (t.closest('a, button, input, textarea, select, label, video, .photo, .film, .heap, .overlay, .nav, [tabindex]:not([tabindex="-1"])')) return;
  const sel = window.getSelection && window.getSelection();
  if (sel && !sel.isCollapsed && String(sel).trim()) return;
  S.E.shock(e.clientX, e.clientY);
  // hero: hints and the shockwave egg
  if (S.dominant === 0) {
    const now = performance.now();
    hint.clicks = hint.clicks.filter((c) => now - c < 5000);
    hint.clicks.push(now);
    if (hint.stage < 2) { hint.stage = 2; if (!hint.egg) setHint(T.hintScroll); }
    if (hint.clicks.length >= 10 && !hint.egg && T.eggShock) {
      hint.clicks = [];
      setHint(T.eggShock);
      hint.egg = setTimeout(() => { hint.egg = 0; setHint(hintBase()); }, 3000);
    }
  }
  // finale: a click on the rebuilt words drops them again
  if (S.dominant === contact.i && finale.state === 'rebuilt') {
    const r = $('#signoff').getBoundingClientRect();
    if (e.clientX > r.left - 20 && e.clientX < r.right + 20 && e.clientY > r.top - 20 && e.clientY < r.bottom + 20) finaleDrop();
  }
});

/* ------------------------------------------------------------------ loader (6.0) */
// bake: the engine bakes every remaining form in idle callbacks after createGrains resolves; the
// photo forms decode and sample their images on the main thread. Waiting for that here (inside
// the 6 s cap) keeps those long tasks inside the loader instead of the visitor's first scroll.
const L = { t0: performance.now(), shown: 0, parts: { fonts: 0, engine: 0, image: 0, bake: 0 }, still: 0, done: false, settled: false, sentP: -1 };
const W8 = { fonts: 0.3, engine: 0.45, image: 0.15, bake: 0.1 }; // baking may continue during the hero
const LOADER_CAP = 2.5; // seconds
function loaderTarget() {
  if (S.E && S.E.raw) {
    const bp = S.E.raw.bakeProgress;
    L.parts.bake = typeof bp === 'number' ? Math.min(1, bp) : 1;
  } else if (S.mode === 'nowebgl' || L.parts.engine >= 1) L.parts.bake = 1;
  return Object.keys(W8).reduce((a, k) => a + W8[k] * L.parts[k], 0);
}
Promise.all([
  document.fonts ? document.fonts.load('800 100px "Mona Sans"') : null,
  document.fonts ? document.fonts.load('780 100px "Mona Sans"') : null,
  document.fonts ? document.fonts.load('430 24px "Mona Sans"') : null,
  document.fonts ? document.fonts.load('800 100px "Mona Grain"') : null,
]).catch(() => {}).then(() => {
  L.parts.fonts = 1;
  fitNames();
  refreshSoon();
});
(() => {
  const im = new Image();
  im.onload = im.onerror = () => { L.parts.image = 1; };
  if (W3) L.parts.image = 1; else im.src = 'media/city-night.jpg'; // the 3D hero waits for no photograph
})();
// The entrance (js/w3/entrance.js) covers the first seconds and never holds the loader; the old eye gate is gone.
const gate = null;
if (gate && gate.burning) gate.burning.then(() => { S.gateBurning = true; }, () => { S.gateBurning = true; });
function gateHold() { return !!gate && !S.gateBurning && html.classList.contains('gate-on'); }
function loaderTick(dt) {
  if (L.done) return;
  if (gateHold()) { L.t0 += dt * 1000; return; }
  const el = (performance.now() - L.t0) / 1000;
  const target = loaderTarget();
  const prev = L.shown;
  let next = Math.max(L.shown, Math.min(target, L.shown + dt * 0.9));
  if (next - prev < 0.0005) {
    L.still += dt;
    if (L.still > 0.38 && next < 0.95) { next += 0.012; L.still = 0; }
  } else L.still = 0;
  const allDone = target >= 0.999;
  const minT = W3 ? 0.2 : S.mode === 'nowebgl' ? 0.6 : 1.6;
  if (!(allDone && el >= minT) && el < LOADER_CAP) next = Math.min(next, 0.97);
  if (el >= LOADER_CAP || (allDone && el >= minT)) next = Math.min(1, Math.max(next, L.shown + dt * 2.5));
  if (!W3 && !S.heroReady && L.shown >= 0.9 && !(S.E && S.E.hasSettled && !S.E.isStub)) heroWords();
  L.shown = next;
  if (S.E && Math.abs(L.shown - L.sentP) > 0.002) { S.E.setLoaderProgress(L.shown); L.sentP = L.shown; }
  if (!corner.idle && !W3) {
    const text = L.shown >= 1 ? T.loadFull : L.shown >= 0.75 ? T.loadNear : T.loadStart;
    if (text !== corner.text && text !== L.lastText) { L.lastText = text; (L.log = L.log || []).push([Math.round(el * 1000), text, +target.toFixed(2)]); cornerSay(text); }
  }
  if (L.shown >= 1) {
    L.done = true;
    if (S.E) S.E.setLoaderProgress(1);
    const finish = () => { if (!L.settled) { L.settled = true; onLoaded(); } };
    if (S.E && S.E.hasSettled) setTimeout(finish, 2000); else setTimeout(finish, S.E ? 700 : 200);
    L.finish = finish;
  }
}
function heroWords() {
  if (S.heroReady) return;
  S.heroReady = true;
  S.lastY = -1;
}
function onLoaded() {
  // With a live engine the words wait for its 'loaded' event (the name has visibly filled);
  // a 2.5 s safety net covers an engine that is slow to report. After the gate, the sentence and
  // links also come 1.2 s after the gate is gone, so nobody watches a bare name on a slow phone.
  if (W3) setTimeout(heroWords, 9000); // normally the stone name calls them (frame loop)
  else if (S.E && S.E.hasSettled && !S.E.isStub) setTimeout(heroWords, 2500); else heroWords();
  if (gate && gate.shown && gate.done && gate.done.then) gate.done.then(() => setTimeout(heroWords, 1200));
  main.setAttribute('aria-busy', 'false');
  corner.box.removeAttribute('aria-label');
  films.start();
  setTimeout(() => {
    S.loaded = true;
    S.lastY = -1;
    if (REDUCED) cornerSay(T.reduced, 5000);
    else cornerHide();
    activity();
  }, 400);
  if (location.hash === '#resume' && !resumeDlg.isOpen) resumeDlg.open();
}

/* ------------------------------------------------------------------ engine boot */
function webgl2() {
  try { const c = document.createElement('canvas'); const g = c.getContext('webgl2'); if (!g || !(g.getExtension('EXT_color_buffer_float') || g.getExtension('EXT_color_buffer_half_float'))) return false; const ext = g.getExtension('WEBGL_lose_context'); ext && ext.loseContext(); return true; } catch (e) { return false; }
}
async function bootEngine() {
  if (param('nowebgl') === '1' || !webgl2()) return null;
  let mod = null;
  if (param('stub') !== '1') {
    try { mod = await import('./grains.js'); } catch (e) { console.warn('grains.js did not load, using the stub:', e); }
  }
  if (!mod || typeof (mod.createGrains || mod.default) !== 'function') mod = await import('./grains-stub.js');
  L.parts.engine = 0.4;
  const create = mod.createGrains || mod.default;
  const countParam = param('count');
  let raw = null;
  try {
    raw = await Promise.resolve(create({ canvas, count: countParam ? Number(countParam) : 'auto', reducedMotion: REDUCED, ...(W3 ? { first: 'dust', only: ['dust', 'resume-band'], loader: false } : {}) }));
  } catch (e) { console.warn('createGrains failed:', e); raw = null; }
  return raw ? wrapEngine(raw) : null;
}
function enterNoWebGL() {
  S.mode = 'nowebgl';
  S.E = null;
  html.classList.remove('grains-on');
  html.classList.add('grains-off', 'no-webgl');
  if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
  S.pins = false;
  killPins();
  applyOverlap();
  $('#fallback-line').hidden = false;
  odFigs.forEach((f) => { if (f) { f.classList.remove('is-placed'); f.removeAttribute('style'); const b = $('.photo-box', f); if (b) b.removeAttribute('style'); } });
  placeAfterBlocks();
  if (cursor) { /* keep the grain cursor: it is DOM */ }
  measure();
  if (ScrollTrigger) ScrollTrigger.refresh();
  S.lastY = -1;
}

/* ------------------------------------------------------------------ frame loop */
let lastT = performance.now();
let firstFrame = true;
function frame(now) {
  const dt = Math.min(0.1, Math.max(0.001, (now - lastT) / 1000));
  lastT = now;
  S.frame++;

  // programmatic jump: drive native scroll, freeze the engine for long jumps
  if (S.jump) {
    const j = S.jump;
    const p = clamp((now - j.t0) / j.dur);
    window.scrollTo(0, Math.round(lerp(j.from, j.to, easeInOut(p))));
    if (p >= 1) j.done();
  }

  const raw = window.scrollY;
  const iw = innerWidth;
  if (iw !== S.lastW && S.noteTurn) S.noteTurn(); // iPadOS can report the new width after its resize event
  if (S.st && !S.jump && !S.turn && iw === S.vw) { // where the reader is, for the next turn of the screen
    let i = S.st.i; while (i > 0 && raw < secs[i].start) i--; while (i < secs.length - 1 && raw >= secs[i + 1].start) i++;
    (S.keep = S.keep || {}).i = i; S.keep.f = (raw - secs[i].start) / secs[i].span;
  }
  // The camera hangs on the scroll by a critically damped spring, solved exactly for the time that passed. A tween that starts again with every scroll event
  // changes speed in steps; a spring has none, so a thumb's jitter and the whole pixels of the scroll never reach the picture.
  if (S.jump) { S.smooth.y = raw; S.smooth.v = 0; }
  else if (!S.smoothTween) { const w = scroller.wheel ? 20 : 8.5, d = S.smooth.y - raw; if (REDUCED || (Math.abs(d) < 0.05 && Math.abs(S.smooth.v || 0) < 1)) { S.smooth.y = raw; S.smooth.v = 0; } else { const q = ((S.smooth.v || 0) + w * d) * dt, e = Math.exp(-w * dt); S.smooth.y = raw + (d + q) * e; S.smooth.v = (S.smooth.v - w * q) * e || 0; } }
  const y = S.jump ? raw : S.smooth.y;
  const v = (raw - (S.rawPrev ?? raw)) / dt;
  S.rawPrev = raw;
  // past the end of its pin a stage leaves upwards with the page, as it always did: the printed receipt has to be gone when the next title comes
  if (CINE && !STEADY) for (const s of secs) { const up = s.near ? Math.max(0, Math.round(raw - s.start - s.pinDist)) : 0; if (up !== (s.up || 0)) { s.up = up; s.stage.style.transform = up ? `translate3d(0,${-up}px,0)` : ''; } }
  S.vel += (v - S.vel) * (1 - Math.exp(-dt * 13.4)); // 0.2 at 60 Hz, the same feel at 90 and 120

  loaderTick(dt);
  // the sentence follows the name: when the letters stand, or at once if the visitor is already elsewhere
  if (W3 && !S.heroReady) { const d = S.w3dunes || (S.w3dunes = window.__site && window.__site.w3 && window.__site.w3.w.insts.get('dunes')); if ((d && d.reveal > 0.6) || (S.st && S.st.i > 0)) heroWords(); }

  const changed = Math.abs(y - S.lastY) > 0.25;
  if (changed) {
    S.lastY = y;
    S.lastMove = now;
    S.parked = false;
    if (restForm) setRestForm(null);
    const st = stateAt(y);
    S.st = st;
    rzGlide(st, dt, true);
    applyDom(y, st);
    updateFilms(y);
    if (S.E && !S.overlay && !(S.jump && S.jump.big)) {
      sendEngine(st);
      finaleScroll(y, st);
    }
    heap && heap.set(S.max > 1 ? y / S.max : 0, st.sec.i, S.bounds);
    headings.invalidate();
  } else if (rzGlide(S.st, dt, false)) {
    S.lastMove = now; rzCardsAt(S.st, null, false);
  } else if (!S.parked && S.st && !S.jump && now - S.lastMove > PARK_MS) {
    // the scroll has come to rest: mirror the engine's resolve (text and camera of the nearer form)
    S.parked = true;
    if (S.st.kind === 'trans') {
      applyDom(S.lastY, S.st);
      if (S.E && !S.overlay) sendEngine(S.st);
    }
  }
  // hero glyph lens: under the pointer (or a resting finger) the name turns into type
  if (S.E && S.st) {
    const st = S.st;
    const inHero = st.kind === 'hold' ? st.sec.id === 'hero' : (st.from && st.from.id === 'hero' && st.t < 0.2);
    const lensWant = !W3 && inHero && S.loaded && !S.overlay && !REDUCED && (S.ptrTouch ? TP.hold : S.ptr.has) ? 1 : 0;
    if (lensWant !== S.lensSent) { S.E.setLens(lensWant); S.lensSent = lensWant; }
  }
  // the scroll has rested on a photo form: let the real picture through
  if (PHOTO_REST && !changed && S.E && S.st && S.loaded && !S.overlay && !S.jump && html.classList.contains('grains-on') && now - S.lastMove > REST_MS) {
    setRestForm(restingForm(S.st));
  }
  // DOM reads after the state writes above: one layout per frame, not one per loop step
  if (S.E && !S.overlay) {
    if (S.st) {
      const near = !W3; // in the 3D page the grains never share the screen with a chapter
      if (near && ((changed && S.frame % 2 === 0) || S.frame % 12 === 0)) sendQuiet(S.st.i); // 30 Hz is plenty for dimming grains under text
      if (near && (changed || S.frame % 20 === 0)) sendAnchors(S.st.i);
      if (changed && S.pins) underNav(S.st.i);
    }
    S.E.setScrollVelocity(S.jump ? 0 : clamp(S.vel, -4000, 4000));
  }
  if (changed && S.ptr.has && !S.overlay) reveal.pointer(S.ptr.x, S.ptr.y, { down: S.ptr.down, touch: S.coarse });
  headings.wind(S.ptr.x, S.ptr.y, dt, S.fine && S.loaded && !S.overlay && S.ptr.has);
  cursor && cursor.tick(now);
  heap && !CINE && heap.tick(); // not on screen on phones and tablets
  if (firstFrame) { firstFrame = false; requestAnimationFrame(() => html.classList.remove('instant')); }
  requestAnimationFrame(frame);
}

/* ------------------------------------------------------------------ boot */
function boot() {
  if (webgl2() && param('nowebgl') !== '1') html.classList.add('grains-on'); // optimistic: the name fills from grains
  else html.classList.add('grains-off');
  buildLayout();
  requestAnimationFrame(frame);

  // In the 3D page the engine is only needed behind the resume: it boots the first time that is opened, so the
  // ride down the page never shares the phone with a second renderer.
  const later = W3 ? new Promise((ok) => { L.parts.engine = 1; S.wantEngine = () => { S.wantEngine = null; setTimeout(ok, 700); }; }) : Promise.resolve();
  later.then(bootEngine).then((E) => {
    if (!E && W3) return; // the world goes on without it
    if (!E) { L.parts.engine = 1; enterNoWebGL(); heroWords(); return; }
    S.E = E;
    S.mode = E.isStub ? 'stub' : 'grains';
    html.dataset.engine = S.mode;
    if (E.isStub) { html.classList.remove('grains-on'); html.classList.add('grains-off', 'grains-stub'); buildLayout(); }
    E.onSettled((what) => {
      if (what === 'loaded') { heroWords(); if (L.finish) L.finish(); }
      if (what === 'pile') finalePile();
      if (what === 'rebuilt') finaleRebuilt();
    });
    if (canvas) canvas.addEventListener('webglcontextlost', () => { if (W3) { S.E = null; canvas.style.visibility = 'hidden'; } else if (S.mode === 'grains') enterNoWebGL(); });
    L.parts.engine = 1;
    // A slow engine boot can arrive after the page loader has already finished: hand it the progress it missed,
    // otherwise its name fill waits forever at the first few percent.
    E.setLoaderProgress(L.done ? 1 : (L.shown || 0));
    if (L.done) L.sentP = 1;
    if (W3 && resumeDlg.isOpen) E.goTo('resume-band', { duration: 1200 });
    resetSent();
    S.lastY = -1;
  });

  const onResize = debounce(() => {
    const was = VH, now = pageH(true), bar = W3 && !S.refit && innerWidth === S.vw && Math.abs(now - was) < 2; S.refit = false; // always measured again: a turned tablet used to skip it when this ran before ScrollTrigger's own refresh
    if (bar) { S.vh = innerHeight; return; } // only the browser's own bar moved: nothing on the page has changed size, so nothing is measured or placed again
    const bp = currentBP(), keep = S.turn; // set when the tablet was turned, or its split changed
    padClass();
    if (bp !== S.bp || PAD !== S.padBuilt) buildLayout();
    else { fitNames(); if (STICKY && S.pins) createPins(); if (S.pins && ScrollTrigger) ScrollTrigger.refresh(); measure(); }
    if (keep) { // same chapter, same moment in it. Said three times: ScrollTrigger refreshes on its own a little later and puts the old pixel back
      const back = () => {
        if (S.turn !== keep) return;
        const s = secs[keep.i], y = clamp(Math.round(s.start + keep.f * s.span), 0, S.max);
        if (Math.abs(window.scrollY - y) > 2 || Math.abs(S.smooth.y - y) > 2) { scroller.halt(); window.scrollTo(0, y); ScrollTrigger && ScrollTrigger.update(); afterJump(y, false); }
      };
      clearTimeout(S.turnT); back(); setTimeout(back, 150); setTimeout(back, 350); S.turnT = setTimeout(() => { back(); S.turn = null; }, 650);
    }
    S.E && S.E.resize();
    heap && heap.size();
    html.classList.remove('turning');
  }, 180);
  S.lastW = innerWidth;
  S.noteTurn = () => {
    if (innerWidth === S.lastW) return;
    S.lastW = innerWidth;
    if (S.loaded && S.keep && !S.turn) S.turn = { ...S.keep };
    if (TAB) { html.classList.add('turning'); padClass(); } // the right type at once, behind the fade
    onResize();
  };
  window.addEventListener('resize', (e) => { if (!e.isTrusted) S.refit = true; S.noteTurn(); onResize(); });
  if (CINE && !TABLET && matchMedia('(pointer: fine)').matches) { let wt = 0; window.addEventListener('resize', (e) => { if (!e.isTrusted) return; clearTimeout(wt); wt = setTimeout(() => { if (innerWidth < 1000) return; try { if (S.st) history.replaceState(null, '', `#${S.st.sec.id}`); } catch (err) { /* sandboxed */ } location.reload(); }, 300); }); } // a small window that was made wide gets the wide layout
  for (const ev of ['touchstart', 'wheel']) window.addEventListener(ev, () => { if (S.turn && !html.classList.contains('turning')) S.turn = null; }, { passive: true }); // the reader moved on
  document.addEventListener('visibilitychange', () => { if (!S.E) return; if (document.hidden) S.E.pause(); else S.E.resume(); });

  // deep links
  const h = (location.hash || '').slice(1);
  if (h && h !== 'resume' && secById(h)) setTimeout(() => jumpTo(h, { instant: true }), 60);
}

initScroll();
boot();

// test hooks (harmless in production)
window.__site = { S, secs, stateAt, jumpTo, finale, L, reduced: REDUCED, cursor, get engine() { return S.E; } };

/* add-on modules (js/fx/*): each one owns its own DOM, CSS and loop and reads window.__site.
   A module that throws is skipped; the page never depends on them. */
import('./fx/index.js').then((m) => m.start(window.__site)).catch((e) => console.warn('fx', e));

/* Producer debug overlay: add #fps to the URL to show engine stats, plus a session log of
   janky frames per chapter (frames over 34 ms and over 70 ms, the worst frame, long tasks). */
if (location.hash === '#fps') {
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:9999;font:12px/1.3 monospace;color:#0f0;background:rgba(0,0,0,.8);padding:6px 8px;pointer-events:none;white-space:pre';
  document.body.appendChild(box);
  let n = 0, t0 = performance.now(), fps = 0, last = 0, frames = 0, lt = 0, ltMax = 0;
  const per = {};
  try { new PerformanceObserver((l) => l.getEntries().forEach((e) => { lt++; ltMax = Math.max(ltMax, e.duration); })).observe({ type: 'longtask' }); } catch (e) { /* no longtask */ }
  // long animation frames: where the time went (script by source, style and layout, render)
  const loaf = [];
  try {
    new PerformanceObserver((l) => l.getEntries().forEach((e) => {
      if (e.duration < 60) return;
      const sc = (e.scripts || []).slice().sort((a, b) => b.duration - a.duration)[0];
      const st = e.styleAndLayoutStart ? Math.round(e.startTime + e.duration - e.styleAndLayoutStart) : 0;
      const rs = e.renderStart ? Math.round(e.startTime + e.duration - e.renderStart) : 0;
      loaf.push(`${Math.round(e.startTime / 1000)}s ${Math.round(e.duration)}ms ${S.st ? S.st.sec.id : '-'} render${rs} style${st}` + (sc ? ` js${Math.round(sc.duration)} ${(sc.invoker || '').slice(0, 26)} ${(sc.sourceURL || '').split('/').pop()}:${sc.sourceCharPosition}` : ''));
      if (loaf.length > 7) loaf.shift();
    })).observe({ type: 'long-animation-frame', buffered: true });
  } catch (e) { /* no LoAF */ }
  const tick = (t) => {
    n++;
    if (last && S.loaded) {
      const d = t - last, id = S.st ? S.st.sec.id : '-';
      const r = per[id] || (per[id] = { f: 0, j: 0, k: 0, max: 0 });
      r.f++; frames++;
      if (d > 34) r.j++;
      if (d > 70) r.k++;
      if (d > r.max) r.max = d;
    }
    last = t;
    if (t - t0 > 1000) {
      fps = Math.round(n * 1000 / (t - t0)); n = 0; t0 = t;
      let s = {}; try { s = window.__site?.engine?.raw?.stats?.() || {}; } catch (e) { /* none */ }
      const worst = Object.entries(per).sort((a, b) => b[1].j - a[1].j).slice(0, 6)
        .map(([k, r]) => `${k.padEnd(12)} ${String(r.j).padStart(3)}>34 ${String(r.k).padStart(3)}>70 max ${Math.round(r.max)} /${r.f}`).join('\n');
      box.textContent = `raf ${fps} fps  frames ${frames}  longtasks ${lt} (max ${Math.round(ltMax)})\nengine ${Math.round(s.fps || 0)} fps  ${(s.ms || 0).toFixed?.(1)} ms  count ${s.count} (${s.size}^2)  pr ${s.pixelRatio}  tier ${window.__site?.engine?.tier}\n${worst}\n${loaf.join('\n')}`;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
