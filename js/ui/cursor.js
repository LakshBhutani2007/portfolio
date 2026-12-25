// Cursor: seven grains (DESIGN 7.2), pointer: fine only.
// Grain 0 sits on the pointer; six trail on springs of decreasing stiffness (900 to 300).
// At rest they gather into a hexagon. Over a link they line up as a dotted underline,
// over a button they sit on its corners and midpoints, over a revealable photo they ride
// the reveal circle's edge, over the finale pile they scatter with the wind.

export function initCursor({ getPhotoHover, inPile }) {
  const root = document.getElementById('cursor');
  if (!root) return null;
  const dots = Array.from(root.children);
  const html = document.documentElement;
  html.classList.add('has-cursor');
  root.classList.add('is-hidden'); // nothing at (0, 0) until the mouse first moves

  const P = dots.map((el, i) => ({
    el,
    x: -100, y: -100, vx: 0, vy: 0,
    k: i === 0 ? 0 : 900 - (i - 1) * 120, // 900, 780, 660, 540, 420, 300
    c: 30,
    jx: 0, jy: 0,
  }));
  const ptr = { x: -100, y: -100, px: -100, py: -100, vx: 0, vy: 0, has: false };
  let target = null; // { type, el, rect }
  let last = performance.now();
  let t0 = last;

  function onMove(e) {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    ptr.x = e.clientX; ptr.y = e.clientY;
    if (!ptr.has) {
      ptr.has = true;
      P.forEach((p) => { p.x = ptr.x; p.y = ptr.y; });
      root.classList.remove('is-hidden');
    }
    const t = e.target instanceof Element ? e.target : null;
    const btn = t && t.closest('button, .btn');
    const link = !btn && t && t.closest('a[href]');
    if (btn) target = { type: 'button', el: btn };
    else if (link) target = { type: 'link', el: link };
    else target = null;
  }
  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerdown', onMove, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { ptr.has = false; root.classList.add('is-hidden'); });
  window.addEventListener('blur', () => root.classList.add('is-hidden'));

  // rest hexagon: centre + six at radius 5px
  const HEX = [[0, 0]].concat([0, 1, 2, 3, 4, 5].map((i) => [Math.cos(i * Math.PI / 3) * 5, Math.sin(i * Math.PI / 3) * 5]));

  function targets(now) {
    const out = [];
    const photo = getPhotoHover && getPhotoHover();
    // an overlay is up: a target left behind under it (inert, hidden) no longer counts
    if (target && html.classList.contains('has-overlay') && !target.el.closest('.overlay.is-open')) target = null;
    if (target && target.el && document.contains(target.el)) {
      const r = target.el.getBoundingClientRect();
      if (target.type === 'link') {
        // a link may wrap onto two lines: use its last line box
        const rects = target.el.getClientRects();
        const lr = rects.length ? rects[rects.length - 1] : r;
        out.push([ptr.x, ptr.y]);
        for (let i = 0; i < 6; i++) out.push([lr.left + ((i + 0.5) / 6) * lr.width, lr.bottom + 3]);
        return { pts: out, stiff: 260 };
      }
      if (target.type === 'button') {
        out.push([ptr.x, ptr.y]);
        const pts = [[r.left, r.top], [r.right, r.top], [r.right, r.bottom], [r.left, r.bottom], [(r.left + r.right) / 2, r.top], [(r.left + r.right) / 2, r.bottom]];
        pts.forEach((q) => out.push(q));
        return { pts: out, stiff: 320 };
      }
    }
    if (photo && photo.radius > 0) {
      const a0 = ((now - t0) / 8000) * Math.PI * 2;
      out.push([ptr.x, ptr.y]);
      for (let i = 0; i < 6; i++) {
        const a = a0 + i * Math.PI / 3;
        out.push([ptr.x + Math.cos(a) * photo.radius, ptr.y + Math.sin(a) * photo.radius]);
      }
      return { pts: out, stiff: 220 };
    }
    const pile = inPile && inPile(ptr.x, ptr.y);
    for (let i = 0; i < 7; i++) {
      let [hx, hy] = HEX[i];
      if (pile && i > 0) {
        const p = P[i];
        p.jx += (Math.random() - 0.5) * 2 - p.jx * 0.08 + ptr.vx * 0.004;
        p.jy += (Math.random() - 0.5) * 2 - p.jy * 0.08 + ptr.vy * 0.004;
        hx += p.jx; hy += p.jy;
      }
      out.push([ptr.x + hx, ptr.y + hy]);
    }
    return { pts: out, stiff: 0 };
  }

  function tick(now) {
    let dt = (now - last) / 1000; last = now;
    if (dt > 0.05) dt = 0.05;
    if (!ptr.has) return;
    ptr.vx = (ptr.x - ptr.px) / Math.max(dt, 1e-3); ptr.vy = (ptr.y - ptr.py) / Math.max(dt, 1e-3);
    ptr.px = ptr.x; ptr.py = ptr.y;
    const { pts, stiff } = targets(now);
    // sub-steps keep stiff springs stable
    const steps = 3, h = dt / steps;
    for (let i = 0; i < 7; i++) {
      const p = P[i];
      const [tx, ty] = pts[i];
      if (i === 0) { p.x = tx; p.y = ty; continue; }
      const k = stiff || p.k;
      for (let s = 0; s < steps; s++) {
        p.vx += ((tx - p.x) * k - p.vx * p.c) * h;
        p.vy += ((ty - p.y) * k - p.vy * p.c) * h;
        p.x += p.vx * h; p.y += p.vy * h;
      }
    }
    for (const p of P) p.el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0)`;
  }

  return {
    tick,
    reset() { target = null; },
    destroy() {
      html.classList.remove('has-cursor');
      window.removeEventListener('pointermove', onMove);
    },
  };
}
