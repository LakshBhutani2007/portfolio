// The width axis is alive (DESIGN 3.2):
//  1. heading entrance: letters condense from wdth 125 / wght 300 to wdth 75 / wght 780
//  2. cursor wind: letters near the pointer blow open (pointer: fine only)
// Headings keep an sr-only copy of their text; the letter spans are aria-hidden.

const EASE = 'cubic-bezier(0.23, 1, 0.32, 1)';

export function initHeadings({ reduced }) {
  const heads = Array.from(document.querySelectorAll('[data-condense]')).map(split);

  function split(el) {
    const text = el.textContent.trim();
    el.textContent = '';
    const sr = document.createElement('span');
    sr.className = 'sr-only';
    sr.textContent = text;
    const vis = document.createElement('span');
    vis.setAttribute('aria-hidden', 'true');
    vis.className = 'h-vis';
    const letters = [];
    text.split(' ').forEach((word, wi, arr) => {
      const w = document.createElement('span');
      w.className = 'h-word';
      for (const ch of word) {
        const s = document.createElement('span');
        s.className = 'h-ch';
        s.textContent = ch;
        w.appendChild(s);
        letters.push({ el: s, wd: 75, wg: 780, vw: 0, vg: 0, cx: 0, cy: 0, f: 0 });
      }
      vis.appendChild(w);
      if (wi < arr.length - 1) vis.appendChild(document.createTextNode(' '));
    });
    el.append(sr, vis);
    return { el, letters, condensed: false, active: false, dirty: true, resting: true };
  }

  // 1. entrance, once per heading
  function enter(el) {
    const h = heads.find((q) => q.el === el);
    if (!h || h.condensed) return;
    h.condensed = true;
    if (reduced || typeof Element.prototype.animate !== 'function') return;
    h.animating = true;
    let done = 0;
    // 500 ms in total whatever the length: letters condense together with a short ripple,
    // no per-letter opacity (half-faded letters read as broken words)
    const n = h.letters.length;
    const stagger = n > 1 ? Math.min(14, 140 / (n - 1)) : 0;
    const dur = 500 - stagger * (n - 1);
    h.letters.forEach((L, i) => {
      const a = L.el.animate(
        [
          { fontStretch: '125%', fontWeight: 300, transform: 'translateY(12px)' },
          { fontStretch: '75%', fontWeight: 780, transform: 'translateY(0)' },
        ],
        { duration: dur, delay: i * stagger, easing: EASE, fill: 'backwards' }
      );
      a.onfinish = a.oncancel = () => { if (++done === h.letters.length) { h.animating = false; h.dirty = true; } };
    });
  }

  // 2. wind: call each frame with the pointer, for the heading currently in view
  let current = null;
  function setCurrent(el) {
    const h = el ? heads.find((q) => q.el === el) : null;
    if (h === current) return;
    if (current) relax(current);
    current = h;
    if (current) current.dirty = true;
  }
  function measure(h) {
    for (const L of h.letters) {
      const r = L.el.getBoundingClientRect();
      L.cx = r.left + r.width / 2;
      L.cy = r.top + r.height / 2;
    }
    h.dirty = false;
  }
  function relax(h) {
    for (const L of h.letters) {
      L.wd = 75; L.wg = 780; L.vw = 0; L.vg = 0; L.f = 0;
      L.el.style.fontStretch = '';
      L.el.style.fontWeight = '';
    }
    h.resting = true;
  }
  const smoothstep = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

  function wind(px, py, dt, enabled) {
    const h = current;
    if (!h || h.animating) return;
    if (!enabled || reduced) { if (!h.resting) relax(h); return; }
    if (h.dirty && h.resting) {
      // one rect read; the per-letter measure only when the pointer can reach a letter (220 px)
      const r = h.el.getBoundingClientRect();
      if (px < r.left - 230 || px > r.right + 230 || py < r.top - 230 || py > r.bottom + 230) return;
      measure(h);
    }
    dt = Math.min(dt, 1 / 30);
    const K = 170, C = 22;
    let moving = false;
    for (const L of h.letters) {
      const d = Math.hypot(px - L.cx, py - L.cy);
      const f = smoothstep(220, 0, d);
      const tw = 75 + 37 * f, tg = 780 - 320 * f;
      L.vw += ((tw - L.wd) * K - L.vw * C) * dt; L.wd += L.vw * dt;
      L.vg += ((tg - L.wg) * K - L.vg * C) * dt; L.wg += L.vg * dt;
      if (Math.abs(L.wd - 75) > 0.05 || Math.abs(L.vw) > 0.05 || f > 0) moving = true;
    }
    if (!moving) { if (!h.resting) relax(h); return; }
    h.resting = false;
    for (const L of h.letters) {
      L.el.style.fontStretch = `${Math.max(75, Math.min(125, L.wd)).toFixed(1)}%`;
      L.el.style.fontWeight = `${Math.max(300, Math.min(900, L.wg)).toFixed(0)}`;
    }
  }

  return {
    enter,
    setCurrent,
    wind,
    invalidate() { heads.forEach((h) => { h.dirty = true; }); },
  };
}
