// Progress: the heap (DESIGN 7.4). A tiny 2D falling-sand canvas: grains trickle from the
// top and pile up; total fallen = scroll progress x 600. Each chapter settles as its own
// stratum; strata alternate headlight / warm-white / dim sodium, the current one brightest.
// At the finale's gravity it tips its grains into the big pile.

const COLORS = [[230, 231, 238], [242, 226, 207], [242, 160, 79]]; // headlight, warm-white, sodium
const TOTAL = 600;

export function initHeap({ reduced, onJump }) {
  const nav = document.getElementById('heap');
  if (!nav) return null;
  const btn = nav.querySelector('.heap-btn');
  const canvas = nav.querySelector('.heap-canvas');
  const links = Array.from(nav.querySelectorAll('.heap-list a'));
  const ctx = canvas.getContext('2d');
  const CELL = 2;
  let S = 72, W = 36, H = 36, dpr = 1;
  let grid = new Int16Array(W * H);
  const grains = []; // {x, y, ch, alive}
  const ghosts = []; // removed grains rising and fading {x, y, a, ch}
  const spill = []; // tipped grains {x, y, vx, vy, a, ch}
  let target = 0, chapter = 0, dirty = true, tipped = false, lastChapter = -1, bounds = [0];
  // stratum of the k-th grain: the chapter whose share of the page it falls in
  const chOf = (k) => { const f = k / TOTAL; let c = 0; for (let i = 0; i < bounds.length; i++) if (f >= bounds[i]) c = i; return c; };

  function size() {
    S = canvas.clientWidth || 72;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(S * dpr);
    canvas.height = Math.round(S * dpr);
    const nW = Math.floor(S / CELL), nH = Math.floor(S / CELL);
    if (nW !== W || nH !== H) {
      W = nW; H = nH; grid = new Int16Array(W * H);
      // re-place grains from the bottom
      const keep = grains.splice(0);
      keep.forEach((g) => add(g.ch, true));
    }
    dirty = true;
  }

  const idx = (x, y) => y * W + x;
  function add(ch, instant = false) {
    const g = { x: (W >> 1) + Math.round((Math.random() - 0.5) * 3), y: 0, ch, alive: true };
    if (grid[idx(g.x, g.y)]) { g.x = Math.max(0, Math.min(W - 1, g.x + (Math.random() < 0.5 ? -2 : 2))); }
    grains.push(g);
    grid[idx(g.x, g.y)] = grains.length;
    if (instant) { for (let i = 0; i < H * 2 && step1(g, grains.length); i++); }
  }
  function step1(g, id) {
    if (g.y >= H - 1) return false;
    const below = idx(g.x, g.y + 1);
    let nx = g.x, ny = g.y + 1;
    if (grid[below]) {
      const d = Math.random() < 0.5 ? -1 : 1;
      const a = g.x + d, b = g.x - d;
      if (a >= 0 && a < W && !grid[idx(a, g.y + 1)]) nx = a;
      else if (b >= 0 && b < W && !grid[idx(b, g.y + 1)]) nx = b;
      else return false;
    }
    grid[idx(g.x, g.y)] = 0;
    g.x = nx; g.y = ny;
    grid[idx(g.x, g.y)] = id;
    return true;
  }
  function removeLast() {
    const g = grains.pop();
    if (!g) return;
    grid[idx(g.x, g.y)] = 0;
    if (!reduced) ghosts.push({ x: g.x, y: g.y, a: 1, ch: g.ch });
  }
  function simulate(n = 1) {
    let moved = false;
    for (let s = 0; s < n; s++) {
      for (let i = grains.length - 1; i >= 0; i--) if (step1(grains[i], i + 1)) moved = true;
    }
    return moved;
  }

  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, S, S);
    const r = CELL * 0.48;
    for (const g of grains) {
      const c = COLORS[g.ch % 3];
      const cur = g.ch === chapter;
      const a = cur ? 1 : g.ch % 3 === 2 ? 0.42 : 0.5;
      ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${a})`;
      ctx.beginPath();
      ctx.arc(g.x * CELL + CELL / 2, g.y * CELL + CELL / 2, r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const g of ghosts) {
      const c = COLORS[g.ch % 3];
      ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${g.a * 0.6})`;
      ctx.fillRect(g.x * CELL, g.y * CELL, CELL * 0.9, CELL * 0.9);
    }
    for (const g of spill) {
      const c = COLORS[g.ch % 3];
      ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${g.a})`;
      ctx.fillRect(g.x, g.y, CELL * 0.9, CELL * 0.9);
    }
  }

  function tick() {
    if (tipped) {
      if (!spill.length) return;
      for (const g of spill) { g.vy += 0.25; g.x += g.vx; g.y += g.vy; g.a *= 0.95; }
      for (let i = spill.length - 1; i >= 0; i--) if (spill[i].a < 0.03 || spill[i].y > S + 10) spill.splice(i, 1);
      draw();
      return;
    }
    let changed = dirty;
    if (reduced) {
      // steps on section change: place grains instantly
      while (grains.length < target) add(chOf(grains.length), true);
      while (grains.length > target) removeLast();
      if (changed) draw();
      dirty = false;
      return;
    }
    const gap = target - grains.length;
    const rate = Math.min(Math.abs(gap), Math.abs(gap) > 120 ? 12 : 3);
    if (gap > 0) for (let i = 0; i < rate; i++) add(chOf(grains.length));
    else if (gap < 0) for (let i = 0; i < rate; i++) removeLast();
    if (rate) changed = true;
    if (simulate(2)) changed = true;
    if (ghosts.length) {
      for (const g of ghosts) { g.y -= 0.6; g.a -= 0.06; }
      for (let i = ghosts.length - 1; i >= 0; i--) if (ghosts[i].a <= 0) ghosts.splice(i, 1);
      changed = true;
    }
    if (changed) draw();
    dirty = false;
  }

  function set(progress, ch, b) {
    if (b && b.length) bounds = b;
    target = Math.round(Math.max(0, Math.min(1, progress)) * TOTAL);
    if (ch !== chapter) { chapter = ch; dirty = true; }
    if (ch !== lastChapter) {
      lastChapter = ch;
      links.forEach((a, i) => (i === ch ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
    }
  }

  function tip(on) {
    if (on === tipped) return;
    tipped = on;
    nav.classList.toggle('is-tipped', on);
    if (on) {
      // tip everything out toward the big pile (down and to the left)
      for (const g of grains) spill.push({ x: g.x * CELL, y: g.y * CELL, vx: -1.2 - Math.random() * 1.6, vy: -0.4 + Math.random() * 0.8, a: 1, ch: g.ch });
      grains.length = 0; grid.fill(0); ghosts.length = 0;
      if (reduced) spill.length = 0;
      draw();
    } else {
      dirty = true;
    }
  }

  // The chapter list opens on a click, or when the pointer rests on the heap itself for a
  // moment while the page is still. It never opens just because the cursor crossed the
  // right edge mid-scroll, and any scroll that starts outside the list closes it.
  const list = nav.querySelector('.heap-list');
  let hoverT = 0, closeT = 0, lastWheel = 0, pinned = false;
  const setOpen = (open) => {
    nav.classList.toggle('is-open', open);
    btn.setAttribute('aria-expanded', String(open));
    if (!open) pinned = false;
  };
  btn.addEventListener('click', () => {
    const open = !nav.classList.contains('is-open') || !pinned;
    clearTimeout(hoverT);
    setOpen(open);
    pinned = open;
  });
  btn.addEventListener('pointerenter', (e) => {
    if (e.pointerType !== 'mouse') return;
    clearTimeout(closeT);
    clearTimeout(hoverT);
    hoverT = setTimeout(() => { if (performance.now() - lastWheel > 450) setOpen(true); }, 320);
  });
  nav.addEventListener('pointerenter', () => clearTimeout(closeT));
  nav.addEventListener('pointerleave', (e) => {
    if (e.pointerType !== 'mouse') return;
    clearTimeout(hoverT);
    if (!pinned) closeT = setTimeout(() => setOpen(false), 260);
  });
  window.addEventListener('wheel', (e) => {
    lastWheel = performance.now();
    clearTimeout(hoverT);
    if (nav.classList.contains('is-open') && !list.contains(e.target)) setOpen(false);
  }, { passive: true });
  document.addEventListener('pointerdown', (e) => {
    if (!nav.contains(e.target) && nav.classList.contains('is-open')) setOpen(false);
  });
  links.forEach((a) => a.addEventListener('click', () => { setOpen(false); a.blur(); }));

  size();
  window.addEventListener('resize', size);
  return { tick, set, tip, size };
}
