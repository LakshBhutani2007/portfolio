// Phone and tablet direction: inside each 3D chapter the story arrives in short beats, tied to scroll.
// The chapter name lands huge, then docks at the top while the first beat comes up out of the scene.
// Nothing flows below the pin, so the page is one unbroken ride. Beats reuse the page's own elements where
// they carry links, numbers or controls; the full-length text stays in the page for wide screens.
// Sizes and places live in css (w3.css for phones, w3-pad.css for tablets); this file only knows time.
import { clamp, remap, smooth, easeOut, $, $$ } from '../ui/util.js';

const P = (t, w) => ({ p: t, w });
const E = (sel, cls = '') => ({ el: sel, cls });
// w = how much scroll a beat gets, relative to the others. at = exact [in, out] on the chapter's own rail (0..1),
// used where the words must meet something the camera is doing. big = which figure of a facts row leads.
const PLAN = {
  // "I build" itself is the sign in the scene (build3d.js): the caption only finishes its sentence
  intro: { beats: [{ h: "I'm Laksh.", p: 'First year of IPM at IIM Jammu, with the online BBA at IIM Bangalore alongside it.', cls: 'beat-name' }, { ...P('small tools, mostly for students.'), sr: 'I build small tools, mostly for students.', cls: 'beat-sign' }, P('Long term, I want to work in investment banking and private equity.')], at: [[-0.16, 0.4], [0.62, 0.82], [0.82, 1]], drop: ['.intro-text'], pin: 3 },
  // the rods catch from one another from 0.05 to 0.7; the field is fully lit when the numbers land
  mocklytics: { title: '.mock-text', beats: [P('I was preparing for an IIM entrance exam, and no mock could tell me where I was losing marks.'), P('So I built a tool that could. While studying for the very same exam.'), P('50+ metrics on every attempt. Even a regression on my own score trend.'), P('A tracker for all 72 topics, and 200+ free resources to get through them.'), P('My friend Tarun joined in and took on most of the backend. It spread by word of mouth.'), { ...E('.facts-wrap'), big: 0 }], at: [[0.07, 0.2], [0.2, 0.325], [0.335, 0.475], [0.52, 0.655], [0.665, 0.795], [0.8, 1]], drop: ['.story'], pin: 4.4 },
  // the seventh column burns to its full height by 0.66
  'column-seven': { title: '.c7-text', lines: 3, beats: [P('A student team giving small companies private-equity-style analysis, pro bono.'), P("We're pitching companies and investors for our first mandates. No deals closed yet."), { ...P('The name is the seventh column of a model.'), also: '.facts-wrap' }], at: [[0.11, 0.35], [0.35, 0.61], [0.61, 1]], drop: ['.story'], pin: 2.4 },
  // the board settles, its cards fold into planes, the flock sets off
  tier: { title: '.tier-text', beats: [P('A student community I co-founded with a few friends. We run it ourselves.'), P('We post case competitions, internships and live projects, so nobody hears about one the day after it closes.'), P('There are 1,000 paper planes up here, one for each of the first 1,000 people who joined.'), { ...E('.facts-wrap'), big: 0 }], at: [[0.09, 0.28], [0.28, 0.5], [0.5, 0.73], [0.73, 1]], drop: ['.story'], pin: 2.9 },
  // towers rise from 0.03 to about 0.7; the city stands when the numbers land
  absolute: { title: '.abs-head', beats: [P('Excel was the course my whole batch was struggling with. Nobody was coming to fix that.'), P('So I built Absolute and gave it to everyone. Narrated lessons for every function.'), P('You write real formulas. A spreadsheet engine I wrote from scratch marks them the way an examiner would.'), { ...E('.facts-wrap'), big: 1 }], at: [[0.1, 0.29], [0.29, 0.47], [0.47, 0.67], [0.67, 1]], drop: ['.story'], pin: 2.7 },
  // the light on the stairs reaches the last step at 0.85, with the calculator in hand
  hisaab: { title: '.his-head', beats: [P('An IPM can mean a ₹30\u00a0lakh education loan, signed years before your first salary.'), P("Hisaab puts the bank offers on equal terms, throws out the ones you can't repay, and picks the cheapest that survives."), P('Then it fast-forwards to graduation: tax, the EMI, and living well in your city.'), { ...E('.ledger-wrap', 'beat-tall') }], at: [[0.1, 0.27], [0.27, 0.46], [0.46, 0.63], [0.63, 1]], drop: ['.story'], pin: 2.9 },
  receipts: { card: 'Receipts', head: '.rc-head', dock: [-0.05, 0.028], with: '.rz', beats: [], keepAfter: true, pin: 7 },
  // each piece of text is tied to the photograph the camera is standing in front of
  field: { title: '.fd-head', lines: 2, beats: [
    { h: 'IIM Ranchi Young Changemakers', r: '1.5% acceptance', p: "I led a team of six in Rasabeda village, where families were walking up to 10 km a day for water that wasn't clean." },
    { p: 'Our answer was Project Jaldharini, a ₹4,100 rolling water wheel. Four times the water per trip, in half the fetching time.' },
    { h: 'IIT Delhi Changemakers', r: '10% acceptance', p: 'Project lead. We co-developed a vehicular exhaust emission controller.' },
    { p: 'Our sponsorship proposals raised roughly ₹70,000 to pay for it.' },
    { h: 'BITS Pilani Young Entrepreneurs Bootcamp', r: '2.3% acceptance', p: 'Selected for the bootcamp.' }], at: [[0.09, 0.225], [0.225, 0.385], [0.41, 0.575], [0.59, 0.74], [0.77, 1]], drop: ['.entry', '.film', '.photo'], pin: 4 },
  now: { title: '.now-head', lines: 2, beats: [{ list: [0, 1] }, { list: [2] }, { list: [3, 4] }], at: [[0.11, 0.43], [0.43, 0.7], [0.7, 1]], drop: ['.now-list'], pin: 2.1 },
  beyond: { title: '.by-head', beats: [P('Investment banking and private equity first.'), P('Equity research, consulting or product if the problem is a good one.'), { el: '.by-facts', also: '.by-cta', cls: 'beat-next' }], at: [[0.12, 0.38], [0.38, 0.64], [0.64, 1]], drop: ['.by-body'], pin: 2.1 },
  // two photographs: standing still, then walking off. The words change hands with them, at 0.45
  'off-duty': { card: 'Off duty', lines: 2, beats: [P('Mostly cricket and esports, plus an hour at the gym.'), P("I'm usually halfway through a book.")], at: [[0.12, 0.47], [0.5, 1]], drop: ['.od-text'], pin: 2.2 },
  portrait: { beats: [], pin: 1.8 },
  hero: { beats: [], pin: 1.7 },
};

let secs = [], on = false, ride = null, hint = null, rideKey = -1, hero = [], heroKey = '0.000';
const html = document.documentElement;
const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
// words light up one by one for the eye; a reader gets the plain sentence. The last two words never part.
const words = (t, sr = t) => { const w = t.split(' '); return `<span class="sr-only">${esc(sr)}</span><span aria-hidden="true">${w.map((x, i) => `<span class="bw">${esc(x)}</span>${i === w.length - 1 ? '' : i === w.length - 2 && x.length + w[i + 1].length < 15 ? '\u00a0' : ' '}`).join('')}</span>`; };
const unset = (e) => ['data-in', 'data-only', 'data-show', 'data-after'].forEach((a) => e.removeAttribute(a));

// Runs before the page measures anything: moves nodes, sets pin lengths.
export function setupBeats() {
  on = true;
  for (const id in PLAN) {
    const sec = document.getElementById(id), pl = PLAN[id]; if (!sec) continue;
    const stage = $('.stage', sec); sec.dataset.pin = sec.dataset.pinM = String(pl.pin);
    if (!pl.keepAfter && id !== 'portrait') $$('[data-after]', sec).forEach((e) => { e.removeAttribute('data-after'); });
    const box = document.createElement('div'); box.className = 'beats'; const items = [];
    let q = 0; const W = pl.beats.map((b) => b.w || 1), tot = W.reduce((a, b) => a + b, 0) || 1; const T0 = pl.title || pl.card ? 0.1 : -0.12;
    pl.beats.forEach((b, i) => {
      const d = document.createElement('div'); d.className = `beat ${b.cls || ''}`;
      if (b.h) d.insertAdjacentHTML('beforeend', `<h3 class="beat-h">${b.h}</h3>${b.r ? `<p class="beat-r small">${b.r}</p>` : ''}`);
      if (b.p) d.insertAdjacentHTML('beforeend', `<p class="beat-p${b.h ? ' is-long' : ''}">${words(b.p, b.sr)}</p>`);
      if (b.list) { const ul = document.createElement('ul'); ul.className = 'beat-list'; $$('.now-list li', sec).filter((_, k) => b.list.includes(k)).forEach((li) => ul.appendChild(li.cloneNode(true))); d.appendChild(ul); }
      for (const s of [b.el, b.also]) if (s) { const e = $(s, stage); if (e) { unset(e); d.appendChild(e); } }
      const a = pl.at ? pl.at[i][0] : T0 + (1 - T0) * (q / tot); q += W[i]; const z = pl.at ? pl.at[i][1] : T0 + (1 - T0) * (q / tot);
      // things that land one after another: figures, then the small print, then the button
      const figs = $$('.facts > div', d), tail = figs.length ? $$('.aside,.nolink,.cta', d) : b.list ? $$('.beat-list > li', d) : [];
      if (b.big != null && figs[b.big]) figs[b.big].classList.add('is-big');
      box.appendChild(d); items.push({ el: d, a, z, L: z - a, last: i === pl.beats.length - 1, ws: $$('.bw', d), figs, parts: [...figs, ...tail], wrap: d.classList.contains('beat-tall') ? $('.ledger-wrap', d) : null, key: '' });
    });
    if (pl.beats.length) stage.appendChild(box);
    for (const s of pl.drop || []) $$(s, stage).forEach((e) => { if (!box.contains(e)) e.classList.add('cine-off'); });
    let title = pl.title && $(pl.title, stage);
    if (pl.card) { // a chapter whose own heading is laid out for something else: a card of its own
      title = document.createElement('div'); title.innerHTML = `<h2 class="display">${pl.card}</h2>`; if (pl.head) { title.setAttribute('aria-hidden', 'true'); const h = $(pl.head, stage); if (h) h.classList.add('cine-ghost'); } stage.prepend(title);
    }
    if (title) {
      title.classList.add('beat-title'); if (pl.lines) title.classList.add(`lines-${pl.lines}`); unset(title); $$('[data-in]', title).forEach(unset);
      const h = $('.display', title), t = h.textContent.trim().split(' '); h.removeAttribute('data-condense');
      const L = pl.lines === 3 || pl.lines === 2 && t.length === 2 ? t : pl.lines === 2 ? [t.slice(0, -1).join(' '), t[t.length - 1]] : [t.join(' ')]; h.innerHTML = L.map((x) => `<span class="tl">${esc(x)}</span>`).join(' ');
    }
    const h = title && $('.display', title); sec._beats = { items, title, h, rows: h ? $$('.tl', h) : [], sub: title && $('.title', title), dock: pl.dock || [0.03, 0.1], with: pl.with ? $(pl.with, stage) : null, key: '', wkey: '' };
  }
  // hero: one hint, gone after the first touch, and a trickle of sand that says which way is down
  const hh = $('#hero-hint'); if (hh) {
    let seen = false; try { seen = sessionStorage.getItem('sand') === '1'; } catch (e) { /* private window */ }
    hh.id = 'touch-hint'; hh.removeAttribute('aria-live'); hh.textContent = 'Touch the sand.'; if (seen) hh.classList.add('is-done'); hint = hh;
    const cue = document.createElement('div'); cue.className = 'sand-cue'; cue.setAttribute('data-in', ''); cue.setAttribute('aria-hidden', 'true'); cue.innerHTML = '<i></i>'.repeat(9); hh.after(cue);
  }
  // contact: the ask, the address, one big button
  const lead = $('#contact .contact-block .lead'), act = $('#contact .contact-actions');
  if (lead) { const m = lead.textContent.trim().match(/^(.*\?)\s+(.*)$/); if (m) lead.innerHTML = `<span class="ct-ask">${esc(m[1])}</span> <span class="ct-big">${esc(m[2])}</span>`; }
  if (act) act.insertAdjacentHTML('afterbegin', '<a class="btn btn-accent ct-mail" href="mailto:contact@lakshbhutani.in"><span class="btn-label">Email me</span></a>');
}

export function bindBeats(list) {
  secs = list; if (!on) return;
  // the title card fills the width of the screen; docked it is a small lockup. Tablets keep their own type size and only grow it.
  const fit = () => {
    const pad = html.classList.contains('pad');
    for (const s of secs) {
      const B = s.el._beats; if (!B || !B.h) continue; const t = B.title, st = s.stage.clientHeight, cs = getComputedStyle(t), num = (k, d) => parseFloat(cs.getPropertyValue(k)) || d;
      t.style.removeProperty('--card'); const W = t.clientWidth, fs = parseFloat(getComputedStyle(B.h).fontSize); let w = 0;
      if (pad) { const r = document.createRange(); r.selectNodeContents(B.h); const k = new DOMMatrix(cs.transform).a || 1; w = r.getBoundingClientRect().width / k; if (w > 10) t.style.setProperty('--grow', clamp(W / w - 1, 0, 1.5).toFixed(3)); continue; }
      for (const l of B.rows) w = Math.max(w, l.offsetWidth); if (w < 10) continue;
      const card = Math.min(fs * W / w * num('--card-w', 1), st * num('--card-h', 0.56) / (B.rows.length * 0.84), innerHeight * 0.4);
      t.style.setProperty('--card', `${card.toFixed(1)}px`); t.style.setProperty('--k', (Math.max(26, W * num('--dock-w', 0.094)) / card).toFixed(4));
      t.style.setProperty('--drop', `${Math.max(0, st - t.offsetTop - t.offsetHeight - num('--foot-in', 26)).toFixed(0)}px`);
    }
  };
  fit(); if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit); let w = innerWidth, tm = 0; addEventListener('resize', () => { if (innerWidth !== w) { w = innerWidth; clearTimeout(tm); tm = setTimeout(fit, 250); } });
  hero = $$('.hero-copy, #touch-hint, .sand-cue', secs[0].el);
  // how far along the ride you are: a hairline on the top edge, every chapter an equal step
  ride = document.createElement('div'); ride.className = 'ride'; ride.setAttribute('aria-hidden', 'true'); document.body.appendChild(ride);
  if (hint) addEventListener('touchstart', (e) => { if (hint.classList.contains('is-done') || (e.target.closest && e.target.closest('a,button,.nav,.overlay'))) return; hint.classList.add('is-done'); try { sessionStorage.setItem('sand', '1'); } catch (x) { /* fine */ } }, { passive: true });
  // keyboard and switch control: focus inside a beat that is not on screen scrolls the ride to it
  document.getElementById('main').addEventListener('focusin', (e) => {
    const d = e.target.closest && e.target.closest('.beat'); if (!d || d.classList.contains('is-live')) return;
    for (const s of secs) { const B = s.el._beats, it = B && B.items.find((q) => q.el === d); if (it) { const y = s.arriveY + (it.a + it.L * 0.6) * (s.phaseEndY - s.arriveY); setTimeout(() => scrollTo(0, y)); return; } }
  });
}

// st: page state. s for a section: -1..0 arriving, 0..1 held, 1..2 leaving
const railOf = (st, sec) => (st.kind === 'hold' ? (st.sec === sec ? st.u : null) : st.from === sec ? st.sa : st.to === sec ? st.sb : null);
export function tickBeats(st) {
  if (!on || !st) return;
  for (const sec of secs) {
    const B = sec.el._beats; if (!B) continue; const s = railOf(st, sec);
    for (const it of B.items) {
      // a beat comes up out of the distance, stands still to be read, and is flown past
      let o = 0, k = 1, z = 1;
      if (s != null) {
        const d = Math.min(0.085, it.L * 0.32), inn = remap(s, it.a - 0.006, it.a - 0.006 + d), out = it.last ? remap(s, 1.0, 1.26) : remap(s, it.z - d * 0.72, it.z + 0.004);
        o = smooth(inn) * Math.pow(1 - out, 1.6); z = 0.94 + 0.06 * easeOut(inn) + 0.2 * out * out; k = remap(s, it.a, it.a + it.L * 0.36);
      }
      const key = o < 0.01 ? 'h' : `${o.toFixed(3)}|${k.toFixed(3)}|${z.toFixed(4)}|${it.parts.length ? s.toFixed(4) : ''}`; if (key === it.key) continue; it.key = key;
      if (key === 'h') { it.el.classList.remove('is-live'); it.el.style.opacity = '0'; if (it.wrap) it.wrap.classList.remove('is-shown'); for (const p of it.parts) { p._o = null; p.classList.remove('is-in'); } continue; }
      it.el.classList.add('is-live'); it.el.style.opacity = o.toFixed(3); it.el.style.transform = `scale(${z.toFixed(4)})`; if (it.wrap && o > 0.3) it.wrap.classList.add('is-shown');
      const n = it.ws.length; if (n) { const p = k * (n + 5); for (let i = 0; i < n; i++) { const v = clamp((p - i) / 5), c = v.toFixed(2); if (it.ws[i]._c !== c) { it.ws[i]._c = c; it.ws[i].style.opacity = (0.28 + 0.72 * v).toFixed(3); } } }
      // figures drop in from in front of the lens, one after another, and set as they land
      const m = it.parts.length; for (let j = 0; j < m; j++) {
        const p = it.parts[j], fig = j < it.figs.length, t0 = it.a + it.L * (fig ? 0.02 + 0.13 * j : it.figs.length ? 0.02 + 0.13 * it.figs.length + 0.05 * (j - it.figs.length) : 0.16 * j), v = remap(s, t0, t0 + it.L * (fig ? 0.12 : 0.1)), c = v.toFixed(3); if (p._o === c) continue; p._o = c;
        p.style.opacity = smooth(clamp(v * 1.6)).toFixed(3); p.style.transform = fig ? `scale(${(1 + 0.75 * Math.pow(1 - v, 3)).toFixed(4)})` : `translate3d(0,${(18 * (1 - easeOut(v))).toFixed(1)}px,0)`; p.classList.toggle('is-in', v > 0.35);
      }
    }
    if (B.title) {
      // the title card: comes up out of the picture, never wider than the screen, stands at full width, then docks at the top
      let o = 0, d = 0, l = 1, sub = 0; if (s != null) { const a = remap(s, -0.5, -0.16); o = s < 0 ? smooth(remap(s, -0.5, -0.32)) : 1 - smooth(remap(s, 1.0, 1.2)); l = 1 - 0.09 * Math.pow(1 - a, 3) - 0.008 * Math.sin(Math.PI * remap(s, -0.24, -0.1)); d = smooth(remap(s, B.dock[0], B.dock[1])); sub = remap(s, -0.22, -0.1) * (1 - remap(d, 0, 0.45)); }
      const key = `${o.toFixed(3)}|${d.toFixed(4)}|${l.toFixed(4)}|${sub.toFixed(2)}`; if (key !== B.key) { B.key = key; const t = B.title; t.style.opacity = o.toFixed(3); t.style.setProperty('--dock', d.toFixed(4)); t.style.setProperty('--land', l.toFixed(4)); t.classList.toggle('is-live', o > 0.02); if (B.sub) B.sub.style.opacity = sub.toFixed(3); }
      if (B.with) { const c = s == null ? '1' : smooth(remap(d, 0.55, 1)).toFixed(3); if (c !== B.wkey) { B.wkey = c; B.with.style.opacity = c; } }
    }
  }
  // the hero's words are flown past like any other beat
  const h = railOf(st, secs[0]), out = h == null ? (st.i > 0 ? 1 : 0) : remap(h, 1.0, 1.28), hk = out.toFixed(3); if (hk !== heroKey && hero.length) { heroKey = hk; for (const e of hero) { if (out > 0) { e.style.transition = 'none'; e.style.opacity = Math.pow(1 - out, 1.6).toFixed(3); e.style.transform = `scale(${(1 + 0.2 * out * out).toFixed(4)})`; } else { e.style.opacity = e.style.transform = ''; requestAnimationFrame(() => { if (heroKey === '0.000') e.style.transition = ''; }); } } }
  const n = secs.length, p = st.kind === 'hold' ? st.i + 0.1 + 0.8 * st.u : st.from.i + 0.9 + 0.2 * st.t, r = Math.round(clamp((p - 0.1) / (n - 0.2)) * 2000) / 2000;
  if (ride && r !== rideKey) { rideKey = r; ride.style.transform = `scaleX(${r})`; }
}
