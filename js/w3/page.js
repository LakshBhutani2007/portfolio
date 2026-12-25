// The world on the page: which scene belongs to which chapter, where the camera is on its rail,
// what the finger is doing, what is loaded and thrown away, and when the grain engine may sleep.
import { World, remap, smooth, damp, clamp, lerp } from './core.js';
import { bindBeats, tickBeats } from './beats.js';

const MAP = { hero: 'dunes', intro: 'ph-intro', mocklytics: 'rods', 'column-seven': 'colonnade', tier: 'planes', absolute: 'blocks', hisaab: 'stairs', receipts: 'numerals', field: 'ph-field', now: 'ph-now', beyond: 'pond', 'off-duty': 'ph-off', portrait: 'ph-hello', contact: 'dawn' };
const GRAINS = {}; // chapters the old grain engine still draws: none, it only waits behind the resume
// All fourteen chapters together own about 220 MB on a phone, so they are built once, behind the eye, and stay. Only weak Android
// phones, and a phone whose browser has already taken the GPU away once, keep just the chapters around them.
const FEW = 2, FIRST = 5; // FIRST: this many must stand before a swipe may open the eye
// where the idle pointer wanders: centre and reach in ndc, on a tall screen and on a wide one (text sits on the left there)
const GHOST = { dunes: [0, -0.32, 0.6, 0.2], dawn: [-0.1, -0.35, 0.6, 0.2], rods: [0, 0.12, 0.6, 0.34], colonnade: [0, 0.05, 0.5, 0.4], planes: [0, 0.1, 0.55, 0.36], blocks: [0, 0.05, 0.55, 0.4], stairs: [0, 0.05, 0.5, 0.42], numerals: [0, 0.22, 0.42, 0.34], pond: [0, 0, 0.55, 0.36], 'ph-field': [0, 0.1, 0.4, 0.3] };

export function init(site) {
  const S = site.S, html = document.documentElement, secs = site.secs, grains = document.getElementById('grains');
  const canvas = document.createElement('canvas'); canvas.id = 'world'; canvas.className = 'w3-canvas'; canvas.setAttribute('role', 'img'); grains.before(canvas);
  // the shade behind the words is as big as the picture and rides with the camera, not with a class
  const veil = document.createElement('div'), VEIL = { hero: 'hero', receipts: 'bare', hisaab: 'his', portrait: 'low', contact: 'end' }, shades = {}; veil.className = 'w3-veil'; veil.setAttribute('aria-hidden', 'true'); for (const n of ['main', 'hero', 'low', 'bare', 'his', 'end']) { const e = document.createElement('i'); e.className = `v-${n}`; e.style.visibility = 'hidden'; veil.appendChild(e); shades[n] = { e, o: 0 }; } grains.after(veil); if (html.classList.contains('cine')) html.classList.add('veiled');
  const shade = (st) => { const want = {}, add = (sec, k) => { const n = VEIL[sec.id] || 'main'; want[n] = Math.min(1, (want[n] || 0) + k); }; if (st.kind === 'hold') add(st.sec, 1); else { add(st.from, 1 - smooth(remap(st.t, 0.12, 0.44))); add(st.to, smooth(remap(st.t, 0.52, 0.84))); } for (const n in shades) { const v = want[n] || 0, c = shades[n]; if (Math.abs(v - c.o) > 0.004 || (v !== c.o && (v === 0 || v === 1))) { c.o = v; c.e.style.opacity = v.toFixed(3); c.e.style.visibility = v ? '' : 'hidden'; c.e.style.willChange = v ? 'opacity' : ''; } } };
  const q = new URLSearchParams(location.search), touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  const w = new World(canvas, { phone: innerWidth < 600, pad: innerWidth >= 600 && (/\b(pad|tab)\b/.test(html.className) || (touch && Math.min(screen.width, screen.height) < 600)), reduced: site.reduced, ...(q.get('perf') === '1' ? { fixed: false } : {}) }); w.base = './'; w.selfPump = false; bindBeats(secs);
  let keep = w.touch && (w.grade === 0 || (navigator.deviceMemory || 8) <= 3) ? FEW : 99;
  let loaded = new Map(), dirty = true, last = performance.now(), acc = 0;
  const tries = new Map(); // a dropped connection on a train is not the end: three more goes, further apart each time
  const load = (id, o) => { if (!loaded.has(id)) { const n = tries.get(id) || 0; loaded.set(id, import(`./${id}.js${n ? `?r=${n}` : ''}`).then((m) => { w.define(m.default); return w.ensure(id, o); }).catch((e) => { console.error('w3 load', id, e); return null; }).then((v) => { if (!v && n < 3) { tries.set(id, n + 1); setTimeout(() => { loaded.delete(id); dirty = true; }, 1200 * (n + 1) ** 2); } return v; })); } return loaded.get(id); };
  const size = () => { if (canvas.clientWidth || innerWidth) w.resize(canvas.clientWidth || innerWidth, canvas.clientHeight || innerHeight); }; new ResizeObserver(size).observe(canvas); if (!touch) addEventListener('resize', size); /* a window moved to a sharper screen */ size();

  /* what to have ready: this chapter, then the ones around it, in the direction of travel */
  let want = [], busy = null, mods = null, dir = 1, lastI = -1, rested = 0;
  const idAt = (i) => (secs[i] ? MAP[secs[i].id] : null);
  const order = (i) => {
    const far = []; if (keep > secs.length) for (let d = 2; d < secs.length; d++) far.push(i + (d + 1) * dir, i - d * dir); // everything, nearest first
    want = [i, i + dir, i - dir, i + 2 * dir, ...far].map(idAt).filter((id) => id && !w.ready(id) && !loaded.has(id));
    if (keep <= secs.length) for (const id of [...w.insts.keys()]) { let d = 99; secs.forEach((s, j) => { if (MAP[s.id] === id) d = Math.min(d, Math.abs(j - i)); }); if (d > keep) w.job(() => { if (Math.abs(secs.findIndex((s) => MAP[s.id] === id) - lastI) > keep && w.dispose(id)) loaded.delete(id); }); }
  };
  async function next(o) { const id = want.shift(); if (!id || busy) return; busy = id; try { await load(id, o); } finally { busy = null; dirty = true; w.mute(300); } }

  // a first visit: every file of every chapter is asked for at once, a few at a time, so that building never waits for the network
  const warm = () => { const js = ['photo-grains', 'build3d', ...Object.values(MAP)], pic = ['media/city-night.jpg', 'media/w3/ph-city-d.png', ...['colonnade-relief', 'colonnade-stone', 'colonnade-water', 'planes-puffs', 'numerals-patina', 'numerals-brush', 'numerals-marks', 'ph-paving', 'pond-map', 'hello-photo', 'hello-tone'].map((n) => `media/w3/${n}.webp`), 'media/w3/numerals-shapes.json', 'media/w3/hello-seed.json', 'media/w3/hello-relief.png', ...['stage', 'suit', 'campus', 'delhi', 'medal', 'forest', 'blur'].map((n) => `media/w3/ph-${n}-d.png`), 'media/ranchi-stage.jpg', 'media/suit-night.jpg', 'media/ranchi-campus-sm.jpg', 'media/iit-delhi.jpg', 'media/iitd-medal-sm.jpg', 'media/forest-night.jpg', 'media/motion-blur.jpg'];
    for (const n of new Set(js)) { const l = document.createElement('link'); l.rel = 'modulepreload'; l.href = new URL(`./${n}.js`, import.meta.url).href; document.head.appendChild(l); }
    let i = 0; const go = () => { const u = pic[i++]; if (u) fetch(u).then((r) => r.blob()).catch(() => {}).then(go); }; for (let k = 0; k < 4; k++) go(); };
  if (window.__w3hold && keep > secs.length && !(navigator.connection && navigator.connection.saveData)) warm();

  /* behind the eye: the page is covered, so nothing has to wait for a quiet moment. Three chapters at a time, because their downloads overlap */
  const all = [...new Set(secs.map((s) => MAP[s.id]).filter(Boolean))], first = () => all.slice(0, keep > secs.length ? all.length : keep + 1); let ahead = first(), lanes = 0, told = -1, run = 0;
  const report = () => { let n = 0, f = 0; ahead.forEach((id, j) => { if (w.ready(id) || (loaded.has(id) && tries.get(id) >= 3)) { n++; if (j < FIRST) f++; } }); if (n === told) return; told = n; window.__w3built = { p: n / ahead.length, may: f >= Math.min(FIRST, ahead.length), full: n === ahead.length }; dispatchEvent(new CustomEvent('w3:built', { detail: window.__w3built })); };
  const lane = async () => { const g = run; lanes++; try { for (;;) { const id = ahead.find((x) => !loaded.has(x)); if (g !== run || !id || !window.__w3hold) return; await load(id); if (g === run) report(); } } finally { if (g === run) lanes--; dirty = true; } }; // run: the GPU was lost and everything starts again
  const behind = () => { w.moving = false; while (lanes < 3 && ahead.some((id) => !loaded.has(id))) lane(); w.pump(window.__w3eyeHere ? 7 : 34); report(); }; // the eye has a thread of its own on most phones; where it has not, it keeps most of the frame

  /* finger, mouse, and a pointer of its own when nobody is there */
  const p = w.ptr; let down = null, tapped = 0, still = performance.now(), mx = 0, my = 0;
  const nx = (x) => (x / (w.cw || innerWidth)) * 2 - 1, ny = (y) => 1 - (y / (w.ch || innerHeight)) * 2;
  const set = (x, y) => { mx = nx(x); my = ny(y); p.x = mx; p.y = my; if (!p.has && (p.ghost || p.on < 0.35)) { p.sx = p.x; p.sy = p.y; } p.has = true; still = performance.now(); w.ghost.on = 0; };
  const ui = (t) => t && t.closest && t.closest('a,button,input,select,summary,video,label,textarea,[role=button],[role=slider],[role=dialog],.hs-ruler,.overlay,.nav');
  const lead = () => { const st = S.st; if (!st) return null; const sec = st.kind === 'hold' ? st.sec : st.t < 0.5 ? st.from : st.to; return sec ? MAP[sec.id] : null; };
  const tap = (x, y, t) => { if (ui(t) || S.overlay || html.classList.contains('ent')) return; const id = lead(), i = id && w.insts.get(id); if (!i) return; const X = nx(x), Y = ny(y); if (i.tap) { try { i.tap(X, Y); } catch (e) { /* the next one */ } } dispatchEvent(new CustomEvent('w3:tap', { detail: { scene: id, x: X, y: Y } })); };
  addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || e.pointerType === 'pen') { p.touch = false; set(e.clientX, e.clientY); } }, { passive: true });
  document.addEventListener('mouseleave', () => { p.has = false; still = performance.now(); });
  addEventListener('touchstart', (e) => { const t = e.touches[0]; down = e.touches.length === 1 ? { x: t.clientX, y: t.clientY, t: performance.now(), el: e.target, far: false } : null; if (ui(e.target)) return; p.touch = true; set(t.clientX, t.clientY); p.down = true; }, { passive: true });
  addEventListener('touchmove', (e) => { const t = e.touches[0]; if (down && Math.hypot(t.clientX - down.x, t.clientY - down.y) > 12) down.far = true; if (p.down) set(t.clientX, t.clientY); }, { passive: true });
  const up = () => { p.down = false; p.has = false; still = performance.now(); };
  addEventListener('touchend', () => { const d = down; down = null; up(); if (d && !d.far && performance.now() - d.t < 350) { tapped = performance.now(); tap(d.x, d.y, d.el); } }, { passive: true });
  addEventListener('touchcancel', () => { down = null; up(); }, { passive: true }); // the browser took the finger for scrolling: the light lingers, nothing is tapped
  addEventListener('click', (e) => { if (performance.now() - tapped > 800 && e.detail !== 0 && !(touch && e.pointerType === 'touch')) tap(e.clientX, e.clientY, e.target); });
  const wander = (now, dt, id, s) => {
    const g = w.ghost, t = now / 1000, idle = (now - still) / 1000, own = id && id.startsWith('ph-') && !(id === 'ph-field' && s > 0.78); // photographs already part their own sand, on the face
    if (p.has && !p.down && !w.touch) { const k = smooth(remap(idle, 4, 6)); p.x = mx + k * (0.10 * Math.sin(t * 0.47) + 0.05 * Math.sin(t * 1.03)); p.y = my + k * (0.08 * Math.sin(t * 0.61 + 1) + 0.04 * Math.sin(t * 0.83)); return; }
    const on = !p.has && idle > 4 && !own && GHOST[id] && !S.overlay ? 1 : 0; g.on = damp(g.on, on, on ? 1.2 : 4, dt); if (g.on < 1e-3) { g.on = on ? 2e-3 : 0; if (!on) return; }
    const G = GHOST[id]; if (!G) return; const wide = w.cw > w.ch * 1.2, cx = wide ? 0.3 : G[0], ax = wide ? 0.42 : G[2]; const X = cx + ax * (0.72 * Math.sin(t * 0.31) + 0.28 * Math.sin(t * 0.73 + 1.1)), Y = G[1] + G[3] * (0.7 * Math.sin(t * 0.43 + 0.8) + 0.3 * Math.sin(t * 0.97)); g.x = damp(g.x, X, 2, dt); g.y = damp(g.y, Y, 2, dt);
  };

  /* the tilt of the phone is a small extra parallax. Asked for only inside the tap that turns the sound on, silent when refused */
  let bx = null, by = 0, tiltOn = false;
  const onTilt = (e) => { if (e.gamma == null || e.beta == null) return; const a = (screen.orientation && screen.orientation.angle) || window.orientation || 0; let x = e.gamma, y = e.beta; if (a === 90) [x, y] = [y, -x]; else if (a === 270 || a === -90) [x, y] = [-y, x]; else if (a === 180) [x, y] = [-x, -y];
    if (bx == null || Math.abs(x - bx) > 60 || Math.abs(y - by) > 60) { bx = x; by = y; } bx += (x - bx) * 0.006; by += (y - by) * 0.006; w.tilt.x = clamp((x - bx) / 22, -1, 1); w.tilt.y = clamp((y - by) / 26, -1, 1); }; // the way the phone is held becomes level after a few seconds
  const listen = () => { if (!tiltOn) { tiltOn = true; addEventListener('deviceorientation', onTilt, { passive: true }); } };
  try { if (w.touch && !w.reduced && typeof DeviceOrientationEvent !== 'undefined') { if (typeof DeviceOrientationEvent.requestPermission === 'function') { let asked = false; const ask = () => { if (asked) return; asked = true; try { DeviceOrientationEvent.requestPermission().then((r) => { if (r === 'granted') listen(); }, () => {}); } catch (e) { /* blocked in this frame */ } }; addEventListener('w3:gesture', ask); addEventListener('click', (e) => { if (e.target.closest && e.target.closest('.nav-sound')) ask(); }); } else listen(); } } catch (e) { /* no tilt here */ }

  let asleep = false; const sleep = (v) => { const raw = site.engine && site.engine.raw; if (!raw || v === asleep) return; try { v ? raw.pause() : raw.resume(); asleep = v; } catch (e) { /* next frame */ } };
  document.addEventListener('visibilitychange', () => { asleep = false; last = performance.now(); w.mute(900); });
  const rcp = secs.find((s) => s.id === 'receipts'); let rcOpen = false; const cine = html.classList.contains('cine');
  let dead = false; // the browser may take the GPU away from a tab in the background, and give it back
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (w.touch && !document.hidden) keep = FEW; // too much for this one
    html.classList.remove('w3-live'); dead = true; sleep(false); grains.style.opacity = grains.style.visibility = gKey = ''; });
  canvas.addEventListener('webglcontextrestored', () => { try { w.reset(); loaded = new Map(); want = []; busy = null; run++; lanes = 0; told = -1; ahead = first(); lastI = -1; dirty = true; dead = false; w.mute(1500); } catch (e) { console.warn('w3 restore', e); } });
  let gOp = 1, gKey = '', idle = 0, ov = 0, label = '';
  const rail = (st) => {
    if (st.kind === 'hold') return { a: { id: MAP[st.sec.id], s: st.u }, b: null, k: 0, g: GRAINS[st.sec.id] ? 1 : 0, z: st.zoom };
    const A = st.from, B = st.to, t = st.t, ga = GRAINS[A.id] ? 1 - smooth(remap(t, 0.1, 0.5)) : 0, gb = GRAINS[B.id] ? smooth(remap(t, 0.45, 0.85)) : 0;
    return { a: { id: MAP[A.id], s: st.sa }, b: { id: MAP[B.id], s: st.sb }, k: smooth(remap(t, 0.12, 0.88)), g: GRAINS[A.id] && GRAINS[B.id] ? 1 : Math.max(ga, gb), z: st.zoomFrom != null ? st.zoomFrom : st.zoomTo };
  };
  // the waiting frame, handed to the eye: it must be the page's own picture, or the way in has a seam
  const WIDE = 0.5; let waits = 0, sw = 0, sh = 0;
  const photograph = () => { sw = canvas.width; sh = canvas.height; try { const k = Math.min(1, (w.phone ? 800 : 1500) / Math.min(sw, w.phone ? sw : Math.max(sw, 1))), c = document.createElement('canvas'); c.width = Math.max(2, Math.round(sw * k)); c.height = Math.max(2, Math.round(sh * k)); const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(canvas, 0, 0, c.width, c.height); window.__w3still = { w: c.width, h: c.height, data: new Uint8Array(g.getImageData(0, 0, c.width, c.height).data.buffer), rect: canvas.getBoundingClientRect() }; c.width = c.height = 0; dispatchEvent(new Event('w3:still')); } catch (e) { console.warn('w3 still', e); } };
  function frame(now) {
    requestAnimationFrame(frame); const ms = now - last; last = now; if (document.hidden || dead) return; acc += ms;
    if (window.__w3hold && html.classList.contains('w3-live')) { if (window.__w3peek && (canvas.width !== sw || canvas.height !== sh)) { waits = 2; html.classList.remove('w3-live'); return; } acc = 0; w.idle(ms); behind(); return; } // the eye still covers the page: one frame is drawn and waiting, the GPU is the eye's (js/w3/entrance.js)
    if (w.probe(ms, Math.abs(S.vel || 0) < 60 && !p.down)) return;
    if (!w.pace(ms, acc)) return; // a 120 Hz screen: the world, and the words that ride with it, take every second tick, cooler and steadier
    const step = acc, dt = Math.min(0.05, step / 1000); acc = 0; const st = S.st; if (!st) { w.idle(ms); return; }
    let i = st.i; if (S.jump && S.jump.to != null) { for (let j = 0; j < secs.length; j++) if (secs[j].start <= S.jump.to + 4) i = j; } // a menu jump: load the place we are going to, not the ones we pass
    if (i !== lastI || dirty) { if (lastI >= 0 && i !== lastI) dir = i > lastI ? 1 : -1; lastI = i; dirty = false; order(i); const sec = secs[st.i]; const l = [...sec.el.querySelectorAll('img[alt]')].map((x) => x.alt).filter(Boolean).slice(0, 2).join(' '); if (l !== label) { label = l; canvas.setAttribute('aria-label', l || 'Animated scene behind the text.'); } }
    const vel = Math.abs(S.vel || 0), r = rail(st), here = idAt(i) || r.a.id, need = here && !w.ready(here), calm = vel < 60 && !p.down; const soon = idAt(i + dir), near = !!soon && !w.ready(soon); rested = calm ? rested + step : 0; w.moving = !calm && !need && !near; // the next chapter is built even while the page moves: better a busy moment than an empty place
    // a chapter being built in the background holds its breath while the page moves
    const y = S.rawPrev ?? scrollY; // the position main.js read in this same frame: asking again would force a layout
    // building happens when the scroll is still, or at once when we are standing in an empty chapter
    if (!busy && want.length && (need || near || rested > 220)) next(need && !w.insts.size ? { fast: true } : undefined);
    if (need && busy && busy !== here && !loaded.has(here)) load(here, w.insts.size ? undefined : { fast: true }).then(() => { dirty = true; w.mute(300); }); // do not queue behind a neighbour
    if (w.jobs.length && (need || near || (rested > 120 && step < 40) || rested > 1200)) { w.pump(need ? 14 : 4); w.mute(120); }
    if (!busy && !want.length && rested > 1500 && !mods) { mods = Object.values(MAP).reduce((c, id) => c.then(() => import(`./${id}.js`)).catch(() => 0), Promise.resolve()); } // code only: a jump then waits for pictures, not scripts
    if (cine) for (const x of secs) { const u = y > x.start + (x.pinDist || 0) - S.vh * (x === rcp ? 0.35 : 0.12) && x !== secs[secs.length - 1]; if (u !== !!x._un) { x._un = u; x.el.classList.toggle('unshade', u); } } // the shade under the words fades before its sheet scrolls off, or its edge shows
    if (rcp) { const o = st.kind === 'hold' ? st.sec === rcp : st.from === rcp; if (o !== rcOpen) { rcOpen = o; rcp.el.classList.toggle('rc-open', o); } }
    // the way in: the pupil shows this very picture, small. It grows until it fills the screen (the canvas is scaled, eye3d.js says by how much), and from there the lens goes on at the same speed, until the page stands as it should
    { const d = window.__w3dive; if (d) { if (!d.open) { w.lens = WIDE; if (d.c >= 1) { d.open = true; d.x = Math.log(WIDE * d.c); canvas.style.transform = ''; w.lens = Math.min(1, WIDE * d.c); } else { const o = window.__w3stillAt || [0.5, 0.5]; canvas.style.transformOrigin = `${(o[0] * 100).toFixed(3)}% ${(o[1] * 100).toFixed(3)}%`; canvas.style.transform = `scale(${d.c.toFixed(5)})`; } }
      else { const W = 2.4, n = 4, h = dt / n; for (let q = 0; q < n; q++) { d.v += (-W * W * d.x - 2 * W * d.v) * h; d.x += d.v * h; } w.lens = Math.min(1, Math.exp(d.x)); if (d.x > -0.0004 && Math.abs(d.v) < 0.004) { window.__w3dive = null; w.lens = 1; } } } else w.lens = window.__w3hold && window.__w3peek ? WIDE : 1; }
    tickBeats(st); shade(st);
    ov = damp(ov, S.overlay ? 1 : 0, 7, dt); if (ov > 0.995 && S.overlay) { sleep(false); grains.style.opacity = '1'; grains.style.visibility = gKey = ''; w.idle(ms); return; }
    w.zoom = r.z; const g = Math.max(r.g, ov); gOp = Math.abs(g - gOp) < 0.004 ? g : damp(gOp, g, 14, dt); { const o = gOp.toFixed(3); if (o + !site.engine !== gKey) { gKey = o + !site.engine; grains.style.opacity = o; grains.style.visibility = gOp < 0.004 || !site.engine ? 'hidden' : ''; } } idle = gOp < 0.01 ? idle + dt : 0; sleep(idle > 0.2);
    wander(now, dt, lead(), r.a.s);
    w.render({ a: r.a.id ? r.a : null, b: r.b && r.b.id ? r.b : r.b ? { id: null, s: r.b.s } : null, k: r.k, alpha: 1 - ov, v: clamp((S.vel || 0) / 3000, -1.5, 1.5) }, dt); w.adapt(step);
    if (!html.classList.contains('w3-live') && w.drew && (!(window.__w3hold && window.__w3peek) || ++waits >= 4)) { if (window.__w3hold && window.__w3peek) photograph(); html.classList.add('w3-live'); } // a few frames, so that shadows and light have settled before the picture is taken
  }
  import('./sound.js').then((m) => { site.sound = m.initSound(site); }).catch((e) => console.warn('w3 sound:', e));
  site.w3 = { w, load, get asleep() { return asleep; }, get ready() { return [...w.insts.keys()]; }, map: MAP };
  requestAnimationFrame(frame);
}
