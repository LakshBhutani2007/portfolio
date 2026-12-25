// Cursor reveals (DESIGN 4.6 and 6.1): the real photo shows through a circle at the
// cursor or finger; only keyboard focus reveals the whole image. The hero h1 and the sign-off
// twin use the same mask so the page opens and closes with one trick.
// Only the element under the cursor is written to; --mx/--my live on that element.

import { $$, isCoarse } from './util.js';

export function initReveal({ reduced, grainsOn, isActive }) {
  const photos = $$('.photo[data-reveal]').map((fig) => ({
    fig,
    img: fig.querySelector('img:not(.ht)') || fig.querySelector('img'),
    box: fig.querySelector('.photo-box') || fig,
    near: false,
    open: false,
    hint: fig.hasAttribute('data-hint'),
  }));
  const twins = $$('.name, .signoff').map((el) => ({ el, near: false, enabled: false }));
  const hintEl = document.getElementById('reveal-hint');
  let hintDone = false;
  try { hintDone = sessionStorage.getItem('grains-hint') === '1'; } catch (e) { /* sandbox */ }
  if (hintDone && hintEl) hintEl.classList.add('is-done');

  const R = () => (isCoarse() ? 110 : 150);
  const TWIN_R = 120;
  let hover = null; // the photo currently under the pointer

  function markHint() {
    if (hintDone) return;
    hintDone = true;
    if (hintEl) hintEl.classList.add('is-done');
    try { sessionStorage.setItem('grains-hint', '1'); } catch (e) { /* sandbox */ }
  }

  function setFull(p, on) {
    if (p.open === on) return;
    p.open = on;
    p.fig.classList.toggle('is-open', on);
    if (!grainsOn() || reduced) return;
    const r = p.img.getBoundingClientRect();
    if (on) {
      const diag = Math.hypot(r.width, r.height);
      p.img.classList.remove('is-closing', 'is-near');
      p.img.classList.add('is-full');
      // grow from the centre if the pointer is not over it
      if (!p.near) { p.img.style.setProperty('--mx', `${r.width / 2}px`); p.img.style.setProperty('--my', `${r.height / 2}px`); }
      p.img.style.setProperty('--r', `${diag}px`);
      markHint();
    } else {
      p.img.classList.remove('is-full');
      p.img.classList.add('is-closing');
      p.img.style.setProperty('--r', p.near ? `${R()}px` : '0px');
    }
  }

  // pointer at (x, y) css px, `down` for touch drags
  function pointer(x, y, { down = false, touch = false } = {}) {
    clearTimeout(leaveT);
    // photos
    let found = null;
    if (!reduced && grainsOn()) {
      for (const p of photos) {
        if (!isActive(p.fig)) continue;
        const b = p.box.getBoundingClientRect();
        if (b.width < 2 || x < b.left || x > b.right || y < b.top || y > b.bottom) continue;
        if (touch && !down) continue;
        found = p;
        break;
      }
    }
    if (hover && hover !== found) {
      hover.near = false;
      hover.img.classList.remove('is-near');
      if (!hover.open) hover.img.style.setProperty('--r', '0px');
    }
    if (found) {
      const r = found.img.getBoundingClientRect();
      found.img.style.setProperty('--mx', `${x - r.left}px`);
      found.img.style.setProperty('--my', `${y - r.top}px`);
      if (!found.near) {
        found.near = true;
        if (!found.open) { found.img.classList.add('is-near'); found.img.style.setProperty('--r', `${R()}px`); }
        if (found.hint) setTimeout(markHint, 1600);
      }
    }
    hover = found;

    // twins (h1 and sign-off)
    for (const t of twins) {
      if (!t.enabled || reduced || !grainsOn()) continue;
      const r = t.el.getBoundingClientRect();
      const inside = x > r.left - TWIN_R && x < r.right + TWIN_R && y > r.top - TWIN_R && y < r.bottom + TWIN_R && (!touch || down);
      if (inside) {
        t.el.style.setProperty('--mx', `${x - r.left}px`);
        t.el.style.setProperty('--my', `${y - r.top}px`);
      }
      if (inside !== t.near) {
        t.near = inside;
        t.el.classList.toggle('is-near', inside);
        t.el.style.setProperty('--r', inside ? `${TWIN_R}px` : '0px');
      }
    }
  }

  let leaveT = 0;
  function leave(delay = 0) {
    clearTimeout(leaveT);
    if (delay) { leaveT = setTimeout(() => leave(0), delay); return; }
    if (hover) { hover.near = false; hover.img.classList.remove('is-near'); if (!hover.open) hover.img.style.setProperty('--r', '0px'); hover = null; }
    for (const t of twins) if (t.near) { t.near = false; t.el.classList.remove('is-near'); t.el.style.setProperty('--r', '0px'); }
  }

  function setTwinEnabled(el, on) {
    const t = twins.find((q) => q.el === el);
    if (!t || t.enabled === on) return;
    t.enabled = on;
    if (!on && t.near) { t.near = false; t.el.classList.remove('is-near'); t.el.style.setProperty('--r', '0px'); }
  }

  // keyboard focus and taps reveal the whole image
  for (const p of photos) {
    p.fig.addEventListener('focusin', () => {
      let kb = true;
      try { kb = p.fig.matches(':focus-visible'); } catch (e) { /* old engines */ }
      if (kb) setFull(p, true);
    });
    p.fig.addEventListener('focusout', () => setFull(p, false));
    p.fig.addEventListener('click', (e) => {
      // mouse and touch only ever uncover the part under the pointer (client's call);
      // a keyboard activation (detail 0) or the grains-off fallback opens the whole photo
      if (e.detail !== 0 && !reduced && grainsOn()) return;
      e.preventDefault();
      const willOpen = !p.open;
      setFull(p, willOpen);
      if (!willOpen && document.activeElement === p.fig) p.fig.blur();
    });
  }

  return {
    pointer,
    leave,
    setTwinEnabled,
    get hover() {
      if (!hover) return null;
      return { fig: hover.fig, radius: hover.open ? 0 : R() };
    },
    closeAll() { photos.forEach((p) => setFull(p, false)); },
  };
}
