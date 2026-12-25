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
function end() { if (over) return; over = true; enter(); clearInterval(readyT); off.forEach((f) => f()); html.classList.remove('ent'); if (box) box.remove(); try { if (w) w.terminate(); if (eye) eye.free(); } catch (e) { /* gone */ } w = eye = show = null; }
// a soft way out when there is no eye to do it
function bail(e) { if (over) return; if (e) console.warn('entrance:', e); enter(); if (cv) cv.style.display = 'none'; if (box) { if (!opened) box.style.background = '#000'; box.style.transition = 'opacity .45s ease'; requestAnimationFrame(() => { box.style.opacity = '0'; }); } setTimeout(end, 480); }
let hard = setTimeout(() => { if (!entered) bail('timeout'); }, Math.max(0, LOAD - (performance.now() - T0))); off.push(() => clearTimeout(hard));

function heard(m) { // from the eye
  if (over) return; if (m.k === 'p') bump(0.25 + 0.75 * m.p); else if (m.k === 'dive') { window.__w3hold = false; if (num) num.className = ''; } else if (m.k === 'enter') { opened = true; enter(); } else if (m.k === 'end') end(); else if (m.k === 'err') bail(m.m);
  else if (m.k === 'first') { clearTimeout(hard); hard = setTimeout(() => { if (!entered) bail('timeout'); }, HARD); cv.style.opacity = '1'; if (bar) bar.style.opacity = '0'; count(); }
  if (m.k === 'p' && m.p >= 1) setTimeout(play, fast ? 40 : 110); // the line reaches the other side
}
// what is being built right now, in words, and how much of it stands. The words come into focus the way an eye does, one line at a time
const DOING = { dunes: 'Pouring the sand', 'ph-intro': 'Switching on the city', rods: 'Wiring up the lights', colonnade: 'Raising the columns', planes: 'Folding paper planes', blocks: 'Stacking the blocks', stairs: 'Counting the stairs. Twice.', numerals: 'Polishing the gold', 'ph-field': 'Finding the medal', 'ph-now': 'Ironing the suit', pond: 'Filling the pond', 'ph-off': 'Dimming the streetlights', 'ph-hello': 'Fixing my hair', dawn: 'Holding back the sunrise' };
const HOLD = 1500; // ms a line stands, so it can be read: chapters that finish faster than that go by without one
let num = null, shown = 0, seen = 0; const B = () => window.__w3built || { p: 0, left: ['dunes'] };
function count() {
  if (num || over) return; num = document.createElement('b'); const pc = document.createElement('small'); const told = new Set(); let line = null, said = '', at = -1e9; num.appendChild(pc); box.appendChild(num); requestAnimationFrame(() => { if (num) num.className = 'on'; });
  const say = (text) => { const old = line; said = text; at = performance.now(); line = document.createElement('span'); line.textContent = text; num.insertBefore(line, pc); void line.offsetWidth; line.className = 'on'; if (old) { old.className = 'off'; setTimeout(() => old.remove(), 500); } };
  const tick = () => { const b = B(); shown = Math.min(100, Math.max(shown, shown + (b.p * 100 - shown) * 0.22 + (b.p * 100 > shown ? 0.6 : 0))); if (shown > b.p * 100) shown = Math.max(seen, b.p * 100); seen = shown; const t = `Loading ${Math.round(shown)}%`; if (pc.textContent !== t) pc.textContent = t;
    if (b.full) { if (said !== 'Come in.') { say('Come in.'); pc.className = 'done'; } return; }
    if (performance.now() - at < HOLD) return; const id = (b.left || []).find((x) => DOING[x] && !told.has(x)); if (id) { told.add(id); say(DOING[id]); } }; // the next one that is still being built and has not had its turn
  tick(); const t = setInterval(tick, 60); off.push(() => clearInterval(t)); }
let lp = -1; const mayGo = () => { const b = B(); return !!b.may && (b.full || (performance.now() - T0) / 1000 > EARLY); };
const built = () => { const b = B(); if (b.p !== lp) { lp = b.p; send({ k: 'load', p: b.p }); } if (mayGo()) { send({ k: 'may' }); } if (b.full) send({ k: 'full' }); };
function play() { if (over) return; const o = { fast, born: Math.min(1.2, (performance.now() - T0) / 1000), cap: WAIT }; box.style.cursor = 'none';
  if (w) { w.postMessage({ k: 'play', ...o }); built(); return; }
  show = new mod.Show(eye, { ...o, post: heard }); held.splice(0).forEach((m) => show.input(m)); built(); let last = performance.now(), first = true;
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
async function here(o) { window.__w3eyeHere = true; mod = await import('./eye3d.js'); if (over) return; w = null; eye = new mod.Eye(canvas(), o); eye.size(o.w, o.h); for (const p of eye.load()) { heard({ k: 'p', p }); await new Promise((r) => setTimeout(r)); if (over) return; } }
async function start() {
  const touch = matchMedia('(pointer: coarse)').matches, o = { dpr: Math.min(devicePixelRatio || 1, touch ? 2 : 1.6), small: Math.min(screen.width, screen.height) < 600, w: box.clientWidth || innerWidth, h: box.clientHeight || innerHeight }; bump(0.25);
  if (!HTMLCanvasElement.prototype.transferControlToOffscreen || typeof Worker === 'undefined') return here(o);
  let alive = false; const back = (why) => { if (alive || over) return; alive = true; try { w && w.terminate(); } catch (e) { /* never started */ } w = null; here(o).catch(bail); }; // no worker allowed here: same eye, on the page's own thread
  try { w = new Worker(new URL('./eye3d.js', import.meta.url), { type: 'module' }); w.onerror = back; w.onmessage = ({ data }) => { if (data.k === 'err' && !alive) return back(data.m); alive = true; heard(data); }; const c = canvas().transferControlToOffscreen(); w.postMessage({ k: 'start', cv: c, ...o }, [c]); setTimeout(back, 4000); } catch (e) { back(e); }
}
if (box && html.classList.contains('ent')) {
  window.__w3hold = true; html.classList.add('ent-wait'); off.push(() => html.classList.remove('ent-wait')); addEventListener('w3:built', built); off.push(() => removeEventListener('w3:built', built)); hands(); on(box, 'wheel', (e) => { if (html.classList.contains('ent-wait')) { e.preventDefault(); e.stopPropagation(); } }, { passive: false }); readyT = setInterval(() => { if (html.classList.contains('w3-live')) { clearInterval(readyT); send({ k: 'ready' }); } }, 50); { const early = setTimeout(built, Math.max(0, EARLY * 1000 + 60 - (performance.now() - T0))); off.push(() => clearTimeout(early)); } off.push(() => clearInterval(readyT));
  start().catch(bail);
} else window.__w3entered = true;
