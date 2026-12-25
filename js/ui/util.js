// Small shared helpers for the interface layer.

export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const remap = (v, a, b) => clamp((v - a) / (b - a || 1e-9));
export const smooth = (t) => t * t * (3 - 2 * t);
export const smoother = (t) => t * t * t * (t * (t * 6 - 15) + 10);
// cubic-bezier(0.77, 0, 0.175, 1) approximated: strong ease-in-out
export const easeInOut = (t) => (t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2);
export const easeOut = (t) => 1 - Math.pow(1 - t, 4);

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export const mq = (q) => window.matchMedia(q);
export const isFine = () => mq('(hover: hover) and (pointer: fine)').matches;
export const isCoarse = () => mq('(pointer: coarse)').matches || !mq('(hover: hover)').matches;
export const isPhone = () => mq('(max-width: 599px)').matches;
export const isNarrow = () => mq('(max-width: 999px)').matches;

export function prefersReduced() {
  try {
    if (/[?&]reduced=1/.test(location.search)) return true;
  } catch (e) { /* sandboxed location */ }
  return mq('(prefers-reduced-motion: reduce)').matches;
}

export function debounce(fn, ms = 150) {
  let t = 0;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

// rect helpers (viewport CSS px)
export function rectOf(el) {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
}
export function visibleIn(r, vw, vh, pad = 0) {
  return r.x + r.w > -pad && r.y + r.h > -pad && r.x < vw + pad && r.y < vh + pad;
}

// critically damped-ish spring for scalars: returns a stepper
export function spring(k = 170, c = 22) {
  return { x: 0, v: 0, step(target, dt) { const a = (target - this.x) * k - this.v * c; this.v += a * dt; this.x += this.v * dt; return this.x; } };
}

// URL params that work in sandboxed iframes too
export function param(name) {
  try { return new URLSearchParams(location.search).get(name); } catch (e) { return null; }
}
