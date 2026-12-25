// Nameplate: the "Laksh" in the nav picks up a short, true suffix for the chapter you're in
// ("Laksh, co-founder", "Laksh, AIR 4") and types it in with the same glyph ramp the grains use.
const BY_CHAPTER = {
  intro: 'IPM, IIM Jammu',
  mocklytics: 'built it mid-prep',
  'column-seven': 'co-founder',
  tier: 'one of 1,000+',
  absolute: 'wrote the engine',
  hisaab: 'does the maths',
  field: 'project lead',
  now: 'first year',
  beyond: 'next: IB or PE',
  'off-duty': 'off duty',
  portrait: 'Bhutani',
  contact: 'out.',
};
// what each chapter is about, for the email subject (the chapter they lingered on longest)
const ABOUT = {
  mocklytics: 'Mocklytics', 'column-seven': 'Column Seven Capital', tier: 'Peerbound', absolute: 'Absolute', hisaab: 'Hisaab',
  receipts: 'your receipts', field: 'Project Jaldharini', now: 'IIM Jammu', beyond: "what's next",
};
const RECEIPTS = ['AIR 4', 'AIR 6', 'gold medal', 'top 5', 'national finalist', 'runner-up', 'one of 15', '100 in Economics'];
const RAMP = '.·:-~=+*xo%#&@';

export function init(site) {
  const home = document.querySelector('#nav .nav-home');
  if (!home) return;
  const S = site.S;
  home.classList.add('np');
  const base = document.createElement('span');
  base.className = 'np-base';
  base.textContent = home.textContent.trim();
  const suf = document.createElement('span');
  suf.className = 'np-suf';
  suf.setAttribute('aria-hidden', 'true');
  home.textContent = '';
  home.append(base, suf);
  const cards = Array.from(document.querySelectorAll('#receipts .rz-card'));

  let shown = '', target = '', anim = 0, t0 = 0, from = '';
  function want() {
    const st = S.st;
    if (!st || !S.loaded || S.overlay) return shown;
    const sec = st.kind === 'hold' ? st.sec : (st.t < 0.5 ? st.from : st.to);
    if (!sec) return '';
    if (sec.id === 'receipts') {
      const i = cards.findIndex((c) => c.classList.contains('is-live'));
      return i >= 0 ? RECEIPTS[i] || '' : '';
    }
    return BY_CHAPTER[sec.id] || '';
  }
  function render(now) {
    const p = Math.min(1, (now - t0) / (site.reduced ? 1 : 340));
    const n = target.length;
    let out = '';
    for (let i = 0; i < n; i++) {
      const k = (i + 1) / n;
      if (p >= k * 0.85 || target[i] === ' ') out += target[i];
      else if (p > k * 0.85 - 0.45) out += RAMP[(Math.random() * RAMP.length) | 0];
    }
    suf.textContent = target ? (target === 'Bhutani' ? ' ' : ', ') + out : '';
    if (p < 1) anim = requestAnimationFrame(render);
    else { anim = 0; shown = target; suf.textContent = target ? (target === 'Bhutani' ? ' ' : ', ') + target : ''; }
  }
  function tick() {
    const w = want();
    if (w !== target) {
      from = shown; target = w; t0 = performance.now();
      cancelAnimationFrame(anim);
      if (!target) { suf.textContent = ''; shown = ''; }
      else anim = requestAnimationFrame(render);
      home.setAttribute('aria-label', target ? `Laksh, ${target}. Back to the top` : 'Laksh. Back to the top');
    }
  }
  // dwell time per chapter, in memory only; when Contact arrives the email links carry it as the subject
  const dwell = {};
  let curId = null, since = performance.now(), subjSet = '';
  const mails = Array.from(document.querySelectorAll('a[href^="mailto:"]'));
  const baseHref = mails.map((a) => a.getAttribute('href').split('?')[0]);
  function track() {
    const now = performance.now();
    // the time since the last check belongs to the chapter he was holding on then
    if (curId && ABOUT[curId]) dwell[curId] = (dwell[curId] || 0) + (now - since);
    const st = S.st;
    curId = st && S.loaded && !document.hidden && st.kind === 'hold' ? st.sec.id : null;
    since = now;
    if (curId === 'contact' || curId === 'portrait') {
      let best = '', bt = 4000;
      for (const k in dwell) if (dwell[k] > bt) { bt = dwell[k]; best = k; }
      if (best && best !== subjSet) {
        subjSet = best;
        const subj = encodeURIComponent('About ' + ABOUT[best]);
        mails.forEach((a, i) => a.setAttribute('href', `${baseHref[i]}?subject=${subj}`));
      }
    }
  }
  // no timer: check on scroll, then once more 400 ms after it stops (again while main.js's eased
  // state is still arriving), and when the intro ends or the tab comes back
  let trailT = 0, seenSt = null;
  const trail = () => {
    trailT = 0;
    tick(); track();
    if (S.st !== seenSt) { seenSt = S.st; trailT = setTimeout(trail, 400); }
  };
  addEventListener('scroll', () => {
    tick();
    clearTimeout(trailT);
    seenSt = null;
    trailT = setTimeout(trail, 400);
  }, { passive: true });
  document.addEventListener('visibilitychange', () => { track(); });
  document.addEventListener('click', () => { clearTimeout(trailT); seenSt = null; trailT = setTimeout(trail, 400); }, { passive: true });
  const untilLoaded = () => { if (S.loaded) trail(); else setTimeout(untilLoaded, 400); };
  untilLoaded();
}
