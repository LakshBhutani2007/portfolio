// The way in. index.html has already put black and a hair of light on the screen (html.ent, #ent); this file grows
// that line with real loading progress, hands it to the eye (eye3d.js, in a worker where the browser can), passes on
// what the hand does, and gets out of the way. It is also the loading screen: every chapter is built behind it (js/w3/page.js),
// with the count under it, and it plays with the finger until that is done. Then it dives by itself. A swipe opens it sooner,
// once the first chapters stand, and after WAIT seconds it opens whatever is missing.
// Fires 'w3:enter' on window and sets __w3entered when the desert should begin. Whatever goes wrong, the page opens.
const html = document.documentElement, box = document.getElementById('ent'), bar = box && box.firstElementChild, T0 = window.__entT0 || performance.now();
const LOAD = window.__entHard || 8000, HARD = window.__entHard || 22500, WAIT = 19; // LOAD: longest wait for the eye itself; HARD: longest it may stay once it is on screen
const EARLY = 9; // a swipe before every chapter stands opens only after this many seconds: sooner, and the ride would still be building under the finger
let fast = false, over = false, entered = false, w = null, eye = null, show = null, cv = null, opened = false, readyT = 0; const off = [];
try { fast = sessionStorage.getItem('eye-seen') === '1'; sessionStorage.setItem('eye-seen', '1'); } catch (e) { /* no storage: the long version */ }
const on = (t, ev, f, o = { passive: true }) => { t.addEventListener(ev, f, o); off.push(() => t.removeEventListener(ev, f, o)); };
const bump = (p) => { if (bar) bar.style.transform = `scaleX(${p})`; };
const send = (m) => { if (w) w.postMessage(m); else if (show) show.input(m); else held.push(m); }; const held = [];

function enter() { if (entered) return; entered = true; html.classList.remove('ent-wait'); window.__w3hold = false; window.__w3entered = true; window.__w3enterDetail = { fast }; if (box) { box.style.background = 'none'; box.style.pointerEvents = 'none'; } window.dispatchEvent(new CustomEvent('w3:enter', { detail: { fast } })); }
function end() { if (over) return; over = true; enter(); { const d = window.__w3dive; if (d) d.c = Math.max(1, d.c); } clearInterval(readyT); off.forEach((f) => f()); html.classList.remove('ent'); if (box) box.remove(); try { if (w) w.terminate(); if (eye) eye.free(); } catch (e) { /* gone */ } w = eye = show = null; }
// a soft way out when there is no eye to do it
function bail(e) { if (over) return; if (e) console.warn('entrance:', e); if (!window.__w3dive) window.__w3peek = false; enter(); if (cv) cv.style.display = 'none'; if (box) { if (!opened) box.style.background = '#000'; box.style.transition = 'opacity .45s ease'; requestAnimationFrame(() => { box.style.opacity = '0'; }); } setTimeout(end, 480); }
let hard = setTimeout(() => { if (!entered) bail('timeout'); }, Math.max(0, LOAD - (performance.now() - T0))); off.push(() => clearTimeout(hard));

function heard(m) { // from the eye
  if (over) return; if (m.k === 'p') bump(0.25 + 0.75 * m.p); else if (m.k === 'dive') { window.__w3hold = false; window.__w3peek = !!m.thru; if (m.thru) { window.__w3dive = { t: performance.now(), d: m.dur * 1000, c: 0.72, v: 0, open: false }; box.style.background = 'none'; html.style.setProperty('--thru', `${(m.dur * 0.6).toFixed(2)}s`); html.classList.add('thru'); setTimeout(() => html.classList.remove('thru'), 3200); } if (num) num.className = ''; } else if (m.k === 'z') { const d = window.__w3dive; if (d) { d.c = m.c; d.v = m.v; } } else if (m.k === 'num') { inside = true; if (num) { num.remove(); num = null; } } else if (m.k === 'enter') { opened = true; enter(); } else if (m.k === 'end') end(); else if (m.k === 'err') bail(m.m);
  else if (m.k === 'first') { clearTimeout(hard); hard = setTimeout(() => { if (!entered) bail('timeout'); }, HARD); cv.style.opacity = '1'; if (bar) bar.style.opacity = '0'; setTimeout(count, 2600); }
  if (m.k === 'p' && m.p >= 1) setTimeout(play, fast ? 40 : 110); // the line reaches the other side
}
// how much of the page stands, small and quiet under the eye
// the count stands in the pupil (eye3d.js). Its digits are drawn here, where the site's own font is, and handed over as pixels; without them the small line under the eye does the counting
let inside = false, sheet = null, shot = null; // sheet: kept, because the eye may be built after it, or built again on this thread when the worker cannot draw
const give = () => { if (!sheet) return; if (w) w.postMessage(sheet); else if (eye) { eye.digits(sheet); inside = true; } }; // whoever comes second, the digits or the eye, brings them together
// the page as it stands behind the eye (page.js photographs its waiting frame): what the pupil shows is what the visitor is about to stand in
const look = () => { const p = window.__w3still; if (!p || over || !box) return; const a = box.getBoundingClientRect(), b = p.rect; shot = { k: 'still', w: p.w, h: p.h, data: p.data, r: [(a.left - b.left) / b.width, (a.top - b.top) / b.height, a.width / b.width, a.height / b.height] }; window.__w3stillAt = [shot.r[0] + shot.r[2] / 2, shot.r[1] + shot.r[3] / 2]; show2(); };
const show2 = () => { if (!shot) return; if (w) w.postMessage(shot); else if (eye) eye.still(shot); };
async function digits() {
  try {
    const face = new FontFace('Mona Count', `url(${new URL('../../fonts/mona-sans-latin-standard-normal.woff2', import.meta.url).href})`, { weight: '200 900', stretch: '118%' });
    await Promise.race([face.load(), new Promise((r, x) => setTimeout(x, 2500))]); document.fonts.add(face); if (over) return;
    const lv = 8, cw = 168, ch = 176, cap = 128, c = document.createElement('canvas'); c.width = cw * 11; c.height = ch * lv; const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#fff'; g.textAlign = 'center'; const adv = [], tab = [];
    for (let l = 0; l < lv; l++) { const wt = Math.round(210 + (680 - 210) * l / (lv - 1)), F = (px) => `${wt} ${px}px "Mona Count"`; g.font = F(176); const px = 176 * cap / (g.measureText('0').actualBoundingBoxAscent || 128); g.font = F(px); const a = [...'0123456789'].map((d) => g.measureText(d).width / cap); adv.push(a); tab.push(Math.max(...a)); [...'0123456789%'].forEach((d, i) => g.fillText(d, (i + 0.5) * cw, (l + 0.5) * ch + cap / 2)); }
    const msg = { k: 'num', w: c.width, h: c.height, cw, ch, cap, lv, adv, tab, data: new Uint8Array(g.getImageData(0, 0, c.width, c.height).data.buffer) }; sheet = msg; give();
  } catch (e) { /* the line under the eye counts instead */ }
}
let num = null, shown = 0, seen = 0; const B = () => window.__w3built || { p: 0 };
function count() { if (num || over || inside) return; num = document.createElement('b'); num.textContent = '0%'; box.appendChild(num); requestAnimationFrame(() => { if (num) num.className = 'on'; });
  const t = setInterval(() => { const b = B(); shown = Math.min(100, Math.max(shown, shown + (b.p * 100 - shown) * 0.22 + (b.p * 100 > shown ? 0.6 : 0))); if (shown > b.p * 100) shown = Math.max(seen, b.p * 100); seen = shown; if (num) num.textContent = `${Math.round(shown)}%`; }, 60); off.push(() => clearInterval(t)); }
let lp = -1; const mayGo = () => { const b = B(); return !!b.may && (b.full || (performance.now() - T0) / 1000 > EARLY); };
const built = () => { const b = B(); if (b.p !== lp) { lp = b.p; send({ k: 'load', p: b.p }); } if (mayGo()) { send({ k: 'may' }); } if (b.full) send({ k: 'full' }); };
function play() { if (over) return; const o = { fast, born: Math.min(1.2, (performance.now() - T0) / 1000), cap: WAIT }; box.style.cursor = 'none';
  if (w) { w.postMessage({ k: 'play', ...o }); built(); return; }
  eye.onlost = () => bail('lost'); show = new mod.Show(eye, { ...o, post: heard }); held.splice(0).forEach((m) => show.input(m)); built(); let last = performance.now(), first = true;
  const tick = (now) => { if (over) return; try { const ms = now - last; last = now; const go = show.step(Math.min(0.05, Math.max(0.001, ms / 1000)), ms); if (first) { first = false; heard({ k: 'first' }); } if (go) requestAnimationFrame(tick); else end(); } catch (e) { bail(e); } }; requestAnimationFrame(tick); }

/* the hand */
const N = (x, y) => ({ x: (x / innerWidth) * 2 - 1, y: 1 - (y / innerHeight) * 2 }); let td = null, went = false;
const go = () => { if (mayGo() && !went) { went = true; send({ k: 'go' }); } }, tap = () => { if (mayGo() && !went) { went = true; send({ k: 'tap' }); } else send({ k: 'wink' }); };
function hands() {
  on(window, 'pointermove', (e) => { if (e.pointerType !== 'touch') send({ k: 'p', ...N(e.clientX, e.clientY) }); }); on(document, 'mouseleave', () => send({ k: 'up' }));
  on(window, 'touchstart', (e) => { const t = e.touches[0]; td = [t.clientX, t.clientY, performance.now()]; send({ k: 'p', down: 1, ...N(t.clientX, t.clientY) }); });
  on(window, 'touchmove', (e) => { const t = e.touches[0]; send({ k: 'p', down: 1, ...N(t.clientX, t.clientY) }); if (td && Math.abs(t.clientY - td[1]) > 12 && Math.abs(t.clientY - td[1]) > Math.abs(t.clientX - td[0])) go(); }); // sideways plays with it, up or down goes in
  on(window, 'touchend', (e) => { const t = e.changedTouches[0]; send({ k: 'up' }); if (td && performance.now() - td[2] < 450 && Math.hypot(t.clientX - td[0], t.clientY - td[1]) < 12) tap(); td = null; }); on(window, 'touchcancel', () => { send({ k: 'up' }); td = null; });
  on(window, 'pointerdown', (e) => { if (e.pointerType !== 'touch') { send({ k: 'p', ...N(e.clientX, e.clientY) }); tap(); } });
  on(window, 'wheel', go); const y0 = scrollY; on(window, 'scroll', () => { if (Math.abs(scrollY - y0) > 24) go(); }); on(window, 'keydown', (e) => { if (html.classList.contains('ent-wait') && /^( |End|Home|PageUp|PageDown|ArrowUp|ArrowDown)$/.test(e.key)) e.preventDefault(); if (!/^(Shift|Control|Alt|Meta|CapsLock)$/.test(e.key)) go(); }, { passive: false });
  on(window, 'resize', () => { if (w) w.postMessage({ k: 'size', w: box.clientWidth, h: box.clientHeight }); else if (eye) eye.size(box.clientWidth, box.clientHeight); });
}

let mod = null;
const canvas = () => { if (cv) cv.remove(); cv = document.createElement('canvas'); cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;opacity:0;display:block'; box.appendChild(cv); return cv; };
async function here(o) { window.__w3eyeHere = true; mod = await import('./eye3d.js'); if (over) return; w = null; eye = new mod.Eye(canvas(), o); give(); show2(); eye.size(o.w, o.h); for (const p of eye.load()) { heard({ k: 'p', p }); await new Promise((r) => setTimeout(r)); if (over) return; } }
async function start() {
  const touch = matchMedia('(pointer: coarse)').matches, o = { dpr: Math.min(devicePixelRatio || 1, touch ? 2 : 1.6), small: Math.min(screen.width, screen.height) < 600, w: box.clientWidth || innerWidth, h: box.clientHeight || innerHeight }; bump(0.25);
  if (!HTMLCanvasElement.prototype.transferControlToOffscreen || typeof Worker === 'undefined') return here(o);
  let alive = false; const back = (why) => { if (alive || over) return; alive = true; try { w && w.terminate(); } catch (e) { /* never started */ } w = null; here(o).catch(bail); }; // no worker allowed here: same eye, on the page's own thread
  try { w = new Worker(new URL('./eye3d.js', import.meta.url), { type: 'module' }); w.onerror = back; w.onmessage = ({ data }) => { if (data.k === 'err' && !alive) return back(data.m); alive = true; heard(data); }; const c = canvas().transferControlToOffscreen(); w.postMessage({ k: 'start', cv: c, ...o }, [c]); give(); show2(); setTimeout(back, 4000); } catch (e) { back(e); }
}
if (box && html.classList.contains('ent')) {
  window.__w3hold = window.__w3peek = true; html.classList.add('ent-wait'); addEventListener('w3:still', look); off.push(() => removeEventListener('w3:still', look)); look(); setTimeout(digits); off.push(() => html.classList.remove('ent-wait')); addEventListener('w3:built', built); off.push(() => removeEventListener('w3:built', built)); hands(); on(box, 'wheel', (e) => { if (html.classList.contains('ent-wait')) { e.preventDefault(); e.stopPropagation(); } }, { passive: false }); readyT = setInterval(() => { if (html.classList.contains('w3-live')) { clearInterval(readyT); send({ k: 'ready' }); } }, 50); { const early = setTimeout(built, Math.max(0, EARLY * 1000 + 60 - (performance.now() - T0))); off.push(() => clearTimeout(early)); } off.push(() => clearInterval(readyT));
  start().catch(bail);
} else window.__w3entered = true;
