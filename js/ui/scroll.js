// One scroller for the whole page: inertial wheel scrolling (Lenis 1.1.18, vendored) on screens with a
// mouse or trackpad, native scrolling under a finger, and every programmatic scroll (chapter jumps,
// the route's glides, keyboard, focus) going through the same instance so nothing teleports.
//
// Wiring is the standard Lenis + ScrollTrigger one: Lenis scrolls the window itself (so window.scrollY,
// the pins and every module that reads it stay valid), lenis.raf runs from gsap.ticker and each Lenis
// scroll calls ScrollTrigger.update. Touch-only screens get Lenis with no input listeners at all (a
// detached events target), so the browser keeps its own touch scrolling and no non-passive touchmove
// listener ever sits on the window; Lenis there only animates programmatic glides.
// Reduced motion: no Lenis, programmatic scrolls are instant.

import { easeInOut, isFine, prefersReduced } from './util.js';

const html = document.documentElement;
let lenis = null;
let wheel = false; // Lenis owns the wheel (fine pointer)
let lockN = 0;
let lastTo = null; // { onComplete } of the running programmatic scroll

export function initScroll() {
  const gsap = window.gsap, ST = window.ScrollTrigger, Lenis = window.Lenis;
  if (lenis || !gsap || !Lenis || prefersReduced() || !isFine()) return scroller; // a finger already scrolls smoothly
  wheel = true;
  try {
    lenis = new Lenis({
      lerp: 0.095,
      wheelMultiplier: 1,
      smoothWheel: true,
      syncTouch: false,
      // touch-only screens: Lenis hears no wheel or touch at all (native touch scrolling, passive)
      eventsTarget: wheel ? window : document.createElement('div'),
      // anything that scrolls by itself (the resume overlay, menus) keeps its own wheel
      prevent: (node) => node.classList.contains('overlay') || node.hasAttribute('data-lenis-prevent'),
    });
  } catch (e) {
    console.warn('scroll: Lenis failed, native scrolling', e);
    lenis = null;
    return scroller;
  }
  if (ST) {
    lenis.on('scroll', ST.update);
    // pins change the page height: keep Lenis's limit current without killing a glide in flight
    ST.addEventListener('refresh', () => { try { lenis.dimensions.resize(); } catch (e) { /* fine */ } });
  }
  gsap.ticker.add((time) => lenis.raf(time * 1000));
  gsap.ticker.lagSmoothing(0);
  // a key pressed while the wheel is still gliding was swallowed by the glide: the key wins
  window.addEventListener('keydown', (e) => { if (/^( |Home|End|PageUp|PageDown|ArrowUp|ArrowDown)$/.test(e.key)) scroller.halt(); }, { passive: true });
  // a finger always wins over a programmatic glide (touch screens: Lenis does not see touches)
  if (!wheel) {
    window.addEventListener('touchstart', () => { if (lenis.isScrolling === 'smooth') { lenis.reset(); lastTo = null; } }, { passive: true });
  }
  // the gate: no scrolling until its burn starts
  if (html.classList.contains('gate-on') || !html.classList.contains('gate-off')) {
    const g = window.__gate;
    if (g && g.burning && !html.classList.contains('gate-off')) {
      scroller.lock(true);
      const release = () => scroller.lock(false);
      g.burning.then(release, release);
      if (g.done) g.done.then(release, release);
    }
  }
  return scroller;
}

export const scroller = {
  get on() { return !!lenis; },
  get wheel() { return !!lenis && wheel; },
  get lenis() { return lenis; },
  // where the page is heading (a glide's destination, or where the wheel's inertia will land)
  get target() { return lenis ? lenis.targetScroll : window.scrollY; },
  get limit() { return lenis ? lenis.limit : Math.max(0, document.documentElement.scrollHeight - innerHeight); },
  get busy() { return !!lenis && lenis.isScrolling === 'smooth'; },
  // Programmatic scroll. duration in seconds; lerp instead of duration gives a wheel-like glide.
  to(y, { duration = 1.2, easing = easeInOut, lerp, immediate = false, force = true, onComplete } = {}) {
    y = Math.round(y);
    if (!lenis) {
      window.scrollTo(0, y);
      onComplete && onComplete();
      return;
    }
    const opts = { immediate, force, onComplete: () => { lastTo = null; onComplete && onComplete(); } };
    if (lerp) opts.lerp = lerp; else { opts.duration = duration; opts.easing = easing; }
    lastTo = opts;
    lenis.scrollTo(y, opts);
    if (immediate) { lastTo = null; }
  },
  // cancel a running glide where it is (the user took over)
  halt() { if (lenis && lenis.isScrolling === 'smooth') { lenis.reset(); } lastTo = null; },
  // overlays and the gate stop the page (nested locks)
  lock(on) {
    lockN = Math.max(0, lockN + (on ? 1 : -1));
    if (!lenis) return;
    if (lockN > 0) lenis.stop(); else lenis.start();
  },
  resize() { if (lenis) lenis.dimensions.resize(); },
};
