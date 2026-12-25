// Laptop and desktop direction: the type is staged for the real-time scenes. A chapter's name lands as a
// film title while its scene arrives, then docks; the story comes in two to four steps as the camera moves;
// figures arrive with the event they describe. Every word of the page's copy stays, split at sentences.
// Only transform and opacity are written while scrolling, and everything is a function of the rail position,
// so the wheel, the keyboard and a jump from the menu all land on the same picture.
import { scroller } from '../ui/scroll.js';
import { clamp, remap, smooth, easeOut, $, $$ } from '../ui/util.js';

// side: where the column stands (the scene keeps its subject on the other side). dock: when the title settles.
// split: a beat starts where its phrase starts, so edits to the copy flow through. at: [arrive, leave] per beat.
const PLAN = {
  intro: { side: 'r', text: '.intro-text', cls: 'is-big', split: ['I build', 'Long term'], skip: 'I build ', at: [[0.03, 0.38], [0.6, 0.81], [0.83, 2]], hide: ['.intro-text', '.intro-cap', '.photo-city'] },
  mocklytics: { side: 'l', title: '.display', sub: '.title', text: '.story', split: ['So I built', 'Every attempt', 'All 72', 'My friend'], at: [[0.1, 0.205], [0.215, 0.325], [0.34, 0.475], [0.52, 0.655], [0.67, 2]], facts: { on: 4, a: 0.79, big: '700' }, hide: ['.mock-text', '.form-slot'] },
  'column-seven': { side: 'r', title: '.display', brk: 2, sub: '.title', text: '.story', split: ["We're pitching", 'The name'], at: [[0.13, 0.32], [0.34, 0.52], [0.55, 2]], big: [2], facts: { on: 2, a: 0.7 }, hide: ['.c7-text', '.form-slot'] },
  tier: { side: 'l', title: '.display', dock: [-0.1, 0.045], sub: '.title', text: '.story', split: ['We post', 'The members', 'There are'], at: [[0.09, 0.27], [0.29, 0.47], [0.49, 0.64], [0.66, 2]], facts: { on: 3, a: 0.72, big: '1,000+' }, hide: ['.tier-text', '.form-slot'] },
  absolute: { side: 'l', title: '.display', sub: '.title', text: '.story', split: ['It teaches', 'Every workbook'], at: [[0.13, 0.31], [0.33, 0.51], [0.53, 0.75]], facts: { at: [0.78, 2], a: 0.8, big: '100', side: 'r' }, hide: ['.abs-head', '.abs-body', '.form-slot'] },
  hisaab: { side: 'r', title: '.display', sub: '.title', text: '.story', split: ['Put in', 'Then it'], at: [[0.12, 0.27], [0.29, 0.44], [0.46, 0.63]], el: { sel: '.ledger-wrap', at: [0.66, 2] }, hide: ['.his-head', '.his-body', '.form-slot'] },
  receipts: { side: 'l', title: '.display', dock: [-0.2, -0.03], out: [0.88, 0.94] },
  field: { side: 'r', title: '.display', hide: ['.entry', '.photo', '.fd-head', '.film'], entries: [
    { sel: '.entry-ranchi', split: ['We came up'], at: [[0.1, 0.215], [0.235, 0.36]] },
    { sel: '.entry-iit', at: [[0.42, 0.71]], film: 0.52 },
    { sel: '.entry-bits', at: [[0.77, 2]] }] },
  now: { side: 'l', up: true, title: '.display', list: [[0, 1], [2], [3, 4]], at: [[0.2, 0.46], [0.48, 0.7], [0.72, 2]], hide: ['.now-list', '.photo', '.now-head', '.form-slot'] },
  beyond: { side: 'l', title: '.display', el: { sel: '.by-body', at: [0.34, 2], parts: [['.by-facts', 0.56], ['.by-cta', 0.64]] }, hide: ['.by-head', '.photo'] },
  'off-duty': { side: 'r', title: '.display', text: '.od-text .body', cls: 'is-big', split: ["I'm usually"], at: [[0.16, 0.54], [0.57, 2]], hide: ['.od-text', '.photo', '.form-slot'] },
};

const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const words = (t) => t.trim().split(/\s+/).map((w) => `<span class="bw">${esc(w)}</span>`).join(' ');
const mk = (cls, tag = 'div') => { const e = document.createElement(tag); e.className = cls; return e; };
function cut(text, marks = []) {
  const t = text.trim(), at = [0]; for (const m of marks) { const i = t.indexOf(m, at[at.length - 1] + 1); if (i > 0) at.push(i); }
  return at.map((a, i) => t.slice(a, at[i + 1]).trim());
}
const bare = (e) => { for (const k of ['data-in', 'data-only', 'data-show', 'data-after']) { e.removeAttribute(k); $$(`[${k}]`, e).forEach((q) => q.removeAttribute(k)); } e.classList.remove('is-shown', 'is-past'); return e; };

function build(id, pl) {
  const el = document.getElementById(id), stage = el && $('.stage', el); if (!stage) return null;
  el.classList.add('dk-on', `dk-${pl.side}`); if (pl.up) el.classList.add('dk-up');
  const box = mk('dk'), low = mk('dk-low'), top = mk('dk-top'), alt = pl.facts && pl.facts.side ? mk('dk-alt') : null, layer = mk('dk-layer'), beats = mk('dk-beats'); low.setAttribute('aria-hidden', 'true'); top.setAttribute('aria-hidden', 'true');
  box.append(low, top, layer); if (alt) { alt.setAttribute('aria-hidden', 'true'); top.after(alt); } const items = [];
  const put = (d, a, z, extra = {}) => { beats.appendChild(d); items.push({ el: d, a, z, ws: $$('.bw', d), parts: [], key: '', ...extra }); return items[items.length - 1]; };
  const P = (t, cls = '') => { const p = mk(`dk-p ${cls}`, 'p'); p.innerHTML = words(t); return p; };

  let title = null, sub = null, h = pl.title && $(pl.title, stage);
  if (h) {
    title = mk('dk-title'); title.appendChild(h); layer.appendChild(title);
    if (pl.brk) { const w = $$('.h-word', h)[pl.brk]; if (w) w.before(document.createElement('br')); }
    const s = pl.sub && $(pl.sub, stage); if (s) { sub = bare(s); sub.classList.add('dk-sub'); layer.appendChild(sub); }
  }
  if (pl.text) {
    const src = $(pl.text, stage); cut(src.textContent, pl.split).forEach((t, i, all) => { // skip: words that stand in the scene as a sign; readers still get them
      const own = pl.skip && t.startsWith(pl.skip), d = mk('dk-beat'); if (own) { d.innerHTML = `<span class="sr-only">${esc(pl.skip)}</span>`; t = t.slice(pl.skip.length); } d.appendChild(P(t, pl.cls || ((pl.big || []).includes(i) ? 'is-big' : ''))); const [a] = pl.at[i] || pl.at[pl.at.length - 1], z = i === all.length - 1 ? pl.at[pl.at.length - 1][1] : pl.at[i][1];
      put(d, a, z);
    });
  }
  if (pl.facts) {
    const f = bare($('.facts-wrap', stage)), F = pl.facts; f.classList.add('dk-facts'); let it;
    for (const dd of $$('.facts-big dd', f)) { // figures rise digit by digit
      const t = dd.textContent.trim(); if (t === F.big) dd.parentNode.classList.add('is-hero');
      dd.innerHTML = `<span class="sr-only">${esc(t)}</span><span aria-hidden="true">${[...t].map((c) => `<span class="dg"><i>${esc(c)}</i></span>`).join('')}</span>`;
    }
    if (F.at) { const d = mk(`dk-beat dk-wide${F.side ? ` dk-at-${F.side}` : ''}`); d.appendChild(f); it = put(d, F.at[0], F.at[1], { alt: !!alt }); } else { it = items[F.on]; it.el.appendChild(f); }
    it.parts.push({ el: f, a: F.a, dg: $$('.dg i', f), key: '' });
  }
  if (pl.el) {
    const e = bare($(pl.el.sel, stage)), d = mk('dk-beat'); d.appendChild(e); const lead = $('.lead', e); if (lead) lead.innerHTML = words(lead.textContent);
    const it = put(d, pl.el.at[0], pl.el.at[1]); for (const [s, a] of pl.el.parts || []) it.parts.push({ el: $(s, e), a, key: '' });
  }
  for (const E of pl.entries || []) {
    const src = $(E.sel, stage), name = $('.lead', src).textContent, rate = $('.rate', src).textContent.trim().split(/\s+/);
    cut($('.body', src).textContent, E.split).forEach((t, i) => {
      const d = mk('dk-beat dk-entry');
      if (!i) d.innerHTML = `<h3 class="dk-h">${esc(name)}</h3><p class="dk-rate"><span class="dk-fig">${esc(rate[0])}</span> <span class="small">${esc(rate.slice(1).join(' '))}</span></p>`;
      d.appendChild(P(t)); const it = put(d, E.at[i][0], E.at[i][1]);
      if (E.film) { const f = bare($('.film', stage)); f.classList.add('dk-film'); d.appendChild(f); it.parts.push({ el: f, a: E.film, key: '' }); }
    });
  }
  if (pl.list) { const li = $$('.now-list li', stage); pl.list.forEach((ks, i) => { const d = mk('dk-beat'), ul = mk('dk-list', 'ul'); ks.forEach((k) => li[k] && ul.appendChild(li[k].cloneNode(true))); d.appendChild(ul); put(d, pl.at[i][0], pl.at[i][1]); }); }
  if (items.length) layer.appendChild(beats);
  for (const s of pl.hide || []) $$(s, stage).forEach((e) => { if (!box.contains(e)) e.classList.add('dk-gone'); });
  stage.prepend(box); // first in reading order too: hidden originals follow it
  return { id, pl, el, stage, box, low, top, alt, layer, title, sub, h, items, dock: pl.dock || [0.015, 0.125], out: pl.out || [1.02, 1.26], key: '', lk: '', tk: '', pk: '', on: false };
}

// a chapter's position on the rail: -1..0 arriving, 0..1 held, 1..2 leaving, null when it is off screen
const railOf = (st, id) => (st.kind === 'hold' ? (st.sec.id === id ? st.u : null) : st.from.id === id ? st.sa : st.to.id === id ? st.sb : null);

export function initDesk(site) {
  const html = document.documentElement, S = site.S; html.classList.add('desk');
  const list = []; for (const id in PLAN) { try { const c = build(id, PLAN[id]); if (c) list.push(c); } catch (e) { console.warn('desk', id, e); } }

  /* chapter lights: the menu of chapters becomes a string of small lamps on the right edge */
  $$('#heap .heap-list a').forEach((a) => { const s = mk('', 'span'); s.textContent = a.textContent; a.textContent = ''; a.appendChild(s); });

  /* the title card: measured once per window size, never while scrolling */
  function fit() {
    const vw = innerWidth, vh = innerHeight, cs = getComputedStyle(html), m = parseFloat(cs.getPropertyValue('--m')) || 32, probe = mk('display dk-probe'); document.body.appendChild(probe);
    for (const c of list) {
      if (!c.title) continue;
      const t = $('.sr-only', c.h).textContent.split(' '), n = c.pl.brk || t.length, lines = [t.slice(0, n).join(' '), t.slice(n).join(' ')].filter(Boolean);
      let em = 0; for (const l of lines) { probe.textContent = l; em = Math.max(em, probe.getBoundingClientRect().width / 100); }
      const lh = 0.84, big = Math.min((vw - 2 * m - 40) / em, (vh * (lines.length > 1 ? 0.52 : 0.4)) / (lines.length * lh)), small = clamp(Math.min(vw * 0.074, vh * 0.13), 56, 144) * (lines.length > 1 ? 0.86 : 1);
      c.title.style.fontSize = `${big.toFixed(1)}px`; c.title.style.width = `${Math.ceil(em * big * 1.06)}px`;
      const x = c.title.offsetLeft, y = c.title.offsetTop; c.k = small / big; c.dx = -small * 0.035; c.bx = m - big * 0.02 - x; c.by = vh - m * 1.1 - (lines.length * lh + (/[gjpqy]/.test(lines[lines.length - 1]) ? 0.1 : 0)) * big - y; c.key = '';
      if (c.pl.up) $('.dk-beats', c.box).style.top = `${(y + small * lh * lines.length + Math.max(22, vh * 0.04)).toFixed(0)}px`;
      if (c.sub) c.sub.style.top = `${(y + small * lh * lines.length + Math.max(10, vh * 0.018)).toFixed(0)}px`;
    }
    probe.remove();
  }
  fit(); if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
  let rt = 0; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => {
    // a window dragged narrower than a laptop gets the narrow direction, in the same chapter
    if (innerWidth < 1000) { try { if (S.st) history.replaceState(null, '', `#${S.st.sec.id}`); } catch (e) { /* sandboxed */ } location.reload(); return; }
    fit(); }, 260); });

  const put = (e, o, t) => { e.style.opacity = o; if (t != null) e.style.transform = t; };
  function tick() {
    requestAnimationFrame(tick); const st = S.st; if (!st || document.hidden) return;
    for (const c of list) {
      const s = railOf(st, c.id), on = s != null && s > -0.5 && s < 1.5;
      if (on !== c.on) { c.on = on; c.box.classList.toggle('is-live', on); if (!on) for (const it of c.items) { it.key = 'h'; it.el.classList.remove('is-live'); it.el.style.opacity = '0'; } } if (!on) continue;
      let low = 0, top = 0, alt = 0;
      if (c.title) {
        const o = smooth(remap(s, -0.44, -0.2)) * (1 - smooth(remap(s, c.out[0], c.out[1]))), d = smooth(remap(s, c.dock[0], c.dock[1])), key = `${o.toFixed(3)}|${d.toFixed(4)}|${s < 0 ? s.toFixed(3) : 0}`;
        low = o * (1 - d); top = o * d;
        if (key !== c.key) {
          c.key = key; const rise = (1 - easeOut(remap(s, -0.44, -0.05))) * innerHeight * 0.12;
          put(c.title, o.toFixed(3), `translate3d(${(c.bx * (1 - d) + c.dx * d).toFixed(2)}px,${(c.by * (1 - d) + rise).toFixed(2)}px,0) scale(${(1 + (c.k - 1) * d).toFixed(5)})`);
        }
        if (c.sub) { const q = smooth(remap(s, c.dock[1] - 0.03, c.dock[1] + 0.03)) * (1 - smooth(remap(s, c.out[0], c.out[1]))), k = q.toFixed(3); if (k !== c.sk) { c.sk = k; put(c.sub, k, `translate3d(0,${((1 - q) * 14).toFixed(1)}px,0)`); } }
      }
      for (const it of c.items) {
        const L = Math.min(it.z, 1.02) - it.a, inn = remap(s, it.a, it.a + Math.min(0.085, L * 0.4)), out = it.z > 1 ? remap(s, 1.02, 1.26) : remap(s, it.z - 0.045, it.z + 0.008), o = smooth(inn) * (1 - smooth(out));
        if (it.alt) alt = o; else if (c.pl.up) top = Math.max(top, o); else low = Math.max(low, o); const k = remap(s, it.a + 0.004, it.a + L * 0.42), key = o < 0.01 ? 'h' : `${o.toFixed(3)}|${s.toFixed(4)}`; if (key === it.key) continue; it.key = key;
        if (key === 'h') { it.el.classList.remove('is-live'); it.el.style.opacity = '0'; continue; }
        it.el.classList.add('is-live'); // it keeps drifting up a little for as long as it stands, like the camera
        put(it.el, o.toFixed(3), `translate3d(0,${((1 - easeOut(inn)) * 46 - smooth(out) * 34 + (0.5 - remap(s, it.a, it.a + L)) * 16).toFixed(1)}px,0)`);
        const n = it.ws.length, p = k * (n + 6); for (let i = 0; i < n; i++) { const v = clamp((p - i) / 6), q = (0.2 + 0.8 * v).toFixed(2); if (it.ws[i]._c !== q) { it.ws[i]._c = q; it.ws[i].style.opacity = q; } }
        for (const pt of it.parts) {
          const q = remap(s, pt.a, pt.a + 0.07), kk = q.toFixed(3); if (kk === pt.key) continue; pt.key = kk; pt.el.style.opacity = smooth(clamp(q * 1.6)).toFixed(3); pt.el.style.visibility = q > 0.01 ? '' : 'hidden';
          if (pt.dg) { const N = pt.dg.length; pt.dg.forEach((g, i) => { g.style.transform = `translate3d(0,${((1 - easeOut(clamp(q * (1 + N * 0.12) - i * 0.12))) * 104).toFixed(1)}%,0)`; }); } else pt.el.style.transform = `translate3d(0,${((1 - easeOut(q)) * 22).toFixed(1)}px,0)`;
        }
      }
      const lk = low.toFixed(3), tk = top.toFixed(3); if (lk !== c.lk) { c.lk = lk; c.low.style.opacity = lk; } if (tk !== c.tk) { c.tk = tk; c.top.style.opacity = tk; } if (c.alt) { const ak = alt.toFixed(3); if (ak !== c.ak) { c.ak = ak; c.alt.style.opacity = ak; } }
      // the type hangs a little in front of the scene: it slides against the pointer by a few pixels
      const p = site.w3 && site.w3.w.ptr; if (p) { const pk = `translate3d(${(-(p.sx || 0) * 6 * (p.on || 0)).toFixed(1)}px,${((p.sy || 0) * 4 * (p.on || 0)).toFixed(1)}px,0)`; if (pk !== c.pk) { c.pk = pk; c.layer.style.transform = pk; } }
    }
  }
  requestAnimationFrame(tick);

  /* keyboard: tabbing to something that is not on stage yet brings its moment up */
  document.getElementById('main').addEventListener('focusin', (e) => {
    const b = e.target.closest('.dk-beat'); if (!b || S.jump) return; const c = list.find((q) => q.box.contains(b)), it = c && c.items.find((q) => q.el === b), s = c && site.secs.find((q) => q.id === c.id); if (!it) return;
    const a = Math.max(it.a, ...it.parts.filter((q) => q.el.contains(e.target)).map((q) => q.a)), r = S.st ? railOf(S.st, c.id) : null; if (r != null && r >= a + 0.06 && r <= Math.min(it.z, 1)) return;
    scroller.halt(); window.scrollTo(0, Math.round(s.arriveY + Math.min(0.98, a + 0.1) * (s.phaseEndY - s.arriveY)));
  });

  lamp();
}

/* the cursor is a lamp: a warm point with a small halo. Over reading text it narrows to a caret,
   over anything you can press it opens; pressing makes it flare. cursor.js still moves it. */
function lamp() {
  const c = document.getElementById('cursor'); if (!c) return; let mode = '';
  const set = (m) => { if (m === mode) return; mode = m; c.dataset.on = m; };
  addEventListener('pointerover', (e) => { const t = e.target; if (!(t instanceof Element)) return; set(t.closest('a,button,select,input,[role=button],[role=slider],.hl-pkg,.hl-x') ? 'act' : t.closest('p,li,dt,dd,h1,h2,h3') ? 'text' : ''); }, { passive: true });
  addEventListener('pointerdown', () => c.classList.add('is-down'), { passive: true }); for (const n of ['pointerup', 'pointercancel', 'blur']) addEventListener(n, () => c.classList.remove('is-down'), { passive: true });
}
