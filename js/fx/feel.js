// Feel: physical micro-interactions (squash and stretch, magnetic targets, origin-aware links,
// a secondary burst when something succeeds). Pointer-fine devices only for the magnet.
export function init(site) {
  if (site.reduced) return;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;

  // squash on press, overshoot on release
  document.addEventListener('pointerdown', (e) => {
    const b = e.target.closest && e.target.closest('.btn');
    if (!b) return;
    b.classList.remove('fx-pop');
    b.classList.add('fx-press');
  });
  const release = (e) => {
    document.querySelectorAll('.btn.fx-press').forEach((b) => {
      b.classList.remove('fx-press');
      void b.offsetWidth;
      b.classList.add('fx-pop');
    });
  };
  document.addEventListener('pointerup', release);
  document.addEventListener('pointercancel', release);
  document.addEventListener('animationend', (e) => { if (e.animationName === 'fx-pop') e.target.classList.remove('fx-pop'); });

  // dotted links march away from the side the cursor came in from
  if (fine) {
    document.addEventListener('pointerover', (e) => {
      const a = e.target.closest && e.target.closest('.dots, .nav-links a');
      if (!a || a.contains(e.relatedTarget)) return;
      const r = a.getBoundingClientRect();
      a.style.setProperty('--dir', e.clientX < r.left + r.width / 2 ? '1' : '-1');
    });
  }

  // magnetic targets: pulled a few px toward the cursor when it comes close, sprung back when it leaves.
  // The rects are cached and re-read only outside the frame loop (scroll end, resize, and at most every
  // 250 ms from the pointermove handler, where the last frame's layout is still clean), so the rAF tick
  // only does arithmetic and style writes: no rect is read in a frame that writes styles.
  if (fine) {
    const sel = '.btn, .nav-links a, .contact-actions .dots, .email a, #hero .links a';
    let mx = -1e4, my = -1e4, raf = 0;
    const active = new Map(); // el -> [tx, ty] currently applied
    let els = [], rs = new Float32Array(0), elsT = -1e9, rectT = -1e9, scrolling = false;
    function measure() {
      const now = performance.now();
      if (now - elsT > 1500) { els = Array.from(document.querySelectorAll(sel)); elsT = now; if (rs.length !== els.length * 4) rs = new Float32Array(els.length * 4); }
      for (let i = 0; i < els.length; i++) {
        const r = els[i].getBoundingClientRect();
        // the box without our own pull, so the cache never chases the magnet
        const m = active.get(els[i]);
        const ox = m ? m[0] : 0, oy = m ? m[1] : 0;
        const o = i * 4;
        rs[o] = r.left - ox; rs[o + 1] = r.top - oy; rs[o + 2] = r.width; rs[o + 3] = r.height;
      }
      rectT = now;
    }
    let scrollT = 0;
    window.addEventListener('scroll', () => {
      scrolling = true;
      clearTimeout(scrollT);
      scrollT = setTimeout(() => { scrolling = false; measure(); }, 150);
    }, { passive: true });
    let rzT = 0;
    window.addEventListener('resize', () => { clearTimeout(rzT); rzT = setTimeout(() => { elsT = -1e9; measure(); }, 150); }, { passive: true });
    window.addEventListener('pointermove', (e) => {
      mx = e.clientX; my = e.clientY;
      if (!scrolling && performance.now() - rectT > 250) measure();
      if (!raf) raf = requestAnimationFrame(tick);
    }, { passive: true });
    const release = (el) => {
      el.style.setProperty('--mag', 'translate(0px, 0px)');
      active.delete(el);
      setTimeout(() => { if (!active.has(el)) el.classList.remove('fx-mag'); }, 450);
    };
    function tick() {
      raf = 0;
      const vh = innerHeight;
      for (let i = 0; i < els.length; i++) {
        const el = els[i], o = i * 4;
        const l = rs[o], t = rs[o + 1], w = rs[o + 2], h = rs[o + 3];
        // while the page scrolls the cache is stale: let go of everything until it settles
        if (scrolling || w === 0 || t + h < 0 || t > vh) { if (active.has(el)) release(el); continue; }
        const cx = l + w / 2, cy = t + h / 2;
        const dx = mx - cx, dy = my - cy;
        const reach = Math.max(w, h) / 2 + 36;
        if (Math.abs(dx) > reach || Math.abs(dy) > reach) { if (active.has(el)) release(el); continue; }
        const d = Math.hypot(dx, dy);
        if (d < reach) {
          const k = 0.22 * (1 - d / reach);
          const tx = Math.max(-8, Math.min(8, dx * k)), ty = Math.max(-6, Math.min(6, dy * k));
          el.style.setProperty('--mag', `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px)`);
          el.classList.add('fx-mag');
          const m = active.get(el);
          if (m) { m[0] = tx; m[1] = ty; } else active.set(el, [tx, ty]);
        } else if (active.has(el)) release(el);
      }
    }
  }

  // secondary action: copying the email throws a ring of grains off the button
  const copy = document.getElementById('copy-email');
  if (copy) copy.addEventListener('click', () => {
    const E = site.engine;
    if (!E || !E.shock) return;
    const r = copy.getBoundingClientRect();
    setTimeout(() => { try { E.shock(r.left + r.width / 2, r.top + r.height / 2); } catch (err) { /* engine busy */ } }, 60);
  });
}
