// Hisaab, live. The ledger in the Hisaab chapter becomes a working copy of Laksh's workbook
// (Hisaab_education_loan_planner.xlsx): package to in-hand pay (Savings), the offer check and pick
// (Plan, Compare), the EMI (Repayment) and the healthy living cost per city (Cost Data, Savings).
// Every rounding step follows the workbook's own ROUND calls, so the default case lands on its exact figures.

/* ------------------------------------------------------------------ the workbook, as data */
const WB = {
  // Savings C6:C11, Plan C25:C28
  ctc: 1647000, varShare: 0.1, oneTime: 100000, employerPF: 60000, ownPF: 21600, profTax: 2500,
  other: 5000, buffer: 10000, emiCap: 0.4, studyBudget: 25000,
  // Savings F24:H30, L24:L27 (new regime, FY 2026-27)
  stdDed: 75000, rebate: 1200000, cess: 0.04,
  slabFrom: [0, 400000, 800000, 1200000, 1600000, 2000000, 2400000],
  slabRate: [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3],
  // Plan C15:C19, C42:D51 (₹3 lakh at the start of each semester), Dashboard H5
  course: 60, reqMonths: 180, capitalise: true, collateral: false, coBorrower: true,
  draws: [1, 7, 13, 19, 25, 31, 37, 43, 49, 55].map((m) => [m, 300000]),
  extra: 4000,
  // Banks B6:J9
  banks: [
    { name: 'SBI Scholar Loan', include: true, rate: 0.085, fees: 0, months: 180, holiday: 12, maxLoan: 5000000, collateral: false, co: true },
    { name: 'Central Bank of India', include: true, rate: 0.0825, fees: 5000, months: 180, holiday: 12, maxLoan: 4000000, collateral: true, co: true },
    { name: 'J&K Bank', include: true, rate: 0.0875, fees: 0, months: 144, holiday: 12, maxLoan: 4000000, collateral: false, co: true },
    { name: 'Other bank', include: false, rate: 0.09, fees: 0, months: 180, holiday: 12, maxLoan: 5000000, collateral: false, co: true },
  ],
  // Cost Data: MoSPI top 5% urban spend, CPI to 2026, spend shares per budget line, city price index,
  // ANAROCK 2BHK rent quotes (low, high). Savings G6:G8: healthy lifestyle (1.0x), 2 people in the flat.
  top5: 20310, cpi: [0.041, 0.024], flatmates: 2, lifestyle: 1,
  shares: [[0.3968], [0.0559], [0.0846], [0.0585], [0.0566, 0.0687], [0.0692], [0.0572, 0.0926, -0.0658]],
  cities: ['Mumbai', 'Bengaluru', 'Delhi NCR', 'Hyderabad', 'Pune'],
  index: [25.8, 21.5, 22.5, 21.1, 22.4],
  rents: [
    [[50000, 83000], [50000, 87000], [42000, 65000], [28000, 40000]],
    [[30000, 46000], [33000, 46500], [20000, 31000], [28000, 42000]],
    [[25500, 37000], [22000, 35000], [23500, 35000]],
    [[32000, 43000], [28700, 34000]],
    [[23500, 34000], [25000, 33000], [19000, 30000]],
  ],
  city: 'Delhi NCR',
};

/* Excel's ROUND: half away from zero, on the 15-digit decimal value */
function xr(x, d = 0) {
  const m = 10 ** Math.abs(d);
  const a = Math.abs(x);
  const v = Math.round(+(d >= 0 ? a * m : a / m).toPrecision(15));
  const r = d >= 0 ? v / m : v * m;
  return x < 0 ? -r : r;
}
function pmt(r, n, pv) { return r === 0 ? -pv / n : -(pv * (1 + r) ** n) * r / ((1 + r) ** n - 1); }

/* Savings H11:L19 and M11:M19 (the "Your pick" column at the healthy level) */
export function livingCost(city) {
  const i = WB.cities.indexOf(city);
  if (i < 0) return NaN;
  const top = xr(WB.top5 * ((1 + WB.cpi[0]) * (1 + WB.cpi[1])), 0); // Cost Data C11
  const avg = WB.index.reduce((s, v) => s + v, 0) / WB.index.length;
  const f = WB.index[i] / avg; // Cost Data E32:I32
  const mids = WB.rents[i].map(([lo, hi]) => (lo + hi) / 2);
  const rentAvg = xr(mids.reduce((s, v) => s + v, 0) / mids.length, 0); // Cost Data E54:I54
  let total = xr(xr(rentAvg / WB.flatmates, -2), -2); // H11 then M11
  for (const parts of WB.shares) {
    const share = parts.reduce((s, v) => s + v, 0); // SUMIFS over the lines that feed this budget line
    total += xr(xr(top * f * share, -2) * WB.lifestyle, -2);
  }
  return total;
}

/* the chain that ends in Savings D34:D39 */
export function model({ ctc = WB.ctc, city = WB.city, extra = WB.extra } = {}) {
  // Savings: CTC to in-hand pay
  const variable = xr(ctc * WB.varShare, 0); // C20
  const gross = ctc - variable - WB.oneTime - WB.employerPF; // C24
  const grossUsed = gross - xr(gross * 0, 0); // C26 (normal scenario: no salary cut)
  const taxable = Math.max(0, grossUsed - WB.stdDed); // L28
  let slab = 0;
  for (let k = 0; k < WB.slabFrom.length; k++) {
    if (taxable > WB.slabFrom[k]) slab += (taxable - WB.slabFrom[k]) * (WB.slabRate[k] - (k ? WB.slabRate[k - 1] : 0));
  }
  slab = xr(slab, 0); // L29
  const tax = xr((taxable <= WB.rebate ? 0 : Math.min(slab, taxable - WB.rebate)) * (1 + WB.cess), 0); // L26
  const pf = WB.ownPF + WB.profTax; // C28
  const inHand = xr((grossUsed - tax - pf) / 12, 0); // D29 = D34
  const living = livingCost(city); // M19 = D37

  // Plan: take-home and the largest EMI you can afford
  const grossMonth = xr(gross / 12, 0); // C22 = Savings D24
  const share = grossUsed === 0 ? 0 : (tax + pf) / grossUsed; // C23 = Savings C30
  const takeHome = grossMonth * (1 - 0) * (1 - share); // C35, C37
  const ready = takeHome > 0; // C55 (the other checks hold for the fixed draws)
  const maxEmi = Math.max(0, Math.min(takeHome * WB.emiCap, takeHome - living - WB.other - WB.buffer)); // C38

  // Compare: every offer on equal terms, drop what fails a check, keep the cheapest
  const loan = WB.draws.reduce((s, d) => s + d[1], 0); // D52
  const offers = WB.banks.map((b) => {
    const rate = b.rate + 0; // D (no rate add-on in the normal scenario)
    const months = Math.min(WB.reqMonths, b.months); // E
    const first = WB.course + b.holiday; // F
    let sp = 0;
    for (const [m, amt] of WB.draws) sp += amt * ((first - m + 1) * (m >= 1 ? 1 : 0));
    const study = xr(sp * rate / 12, 2); // G
    const balance = loan + (WB.capitalise ? study : 0); // H
    const emi = xr(pmt(rate / 12, months, -balance), 2); // I
    const cost = xr(emi * months - loan + b.fees + (WB.capitalise ? 0 : study), 2); // J
    const studyMonthly = WB.capitalise ? 0 : xr(loan * rate / 12, 2); // K
    const result = !b.include ? 'Not included'
      : !ready ? 'Check inputs'
        : loan > b.maxLoan ? 'Loan limit too low'
          : b.collateral && !WB.collateral ? 'Collateral needed'
            : b.co && !WB.coBorrower ? 'Co-borrower needed'
              : studyMonthly > WB.studyBudget ? 'Study budget too low'
                : emi > maxEmi ? 'EMI above your limit' : 'Fits'; // M
    return { name: b.name, months, emi, cost, result };
  });
  const fits = offers.filter((o) => o.result === 'Fits'); // C13
  let pick = null;
  for (const o of fits) if (!pick || o.cost < pick.cost) pick = o; // C14, C15 (first on a tie)
  const shown = pick || offers[0]; // Repayment C6
  const emi = ready ? shown.emi : 0; // Repayment C11 = Savings D35

  const left = inHand - emi - extra - living - WB.other; // D39
  let verdict; // Savings B40
  if (!fits.length) verdict = `No offer passes every check, so these figures use ${shown.name}, which fails on: ${shown.result}.`;
  else if (left < 0) verdict = 'Short every month: EMI and living costs take more than the whole salary.';
  else if (left >= WB.buffer) verdict = 'Comfortable: more than your cash buffer is left over.';
  else if (left + extra >= WB.buffer) verdict = `Below your ₹${en(WB.buffer)} buffer only because of the extra EMI. Keep it at ₹${en(xr(extra - (WB.buffer - left), 0))} or less to stay above it.`;
  else verdict = `Below your ₹${en(WB.buffer)} buffer even without the extra EMI.`;

  return {
    inHand, emi, extra, emiPlus: emi + extra, living, other: WB.other, left,
    bank: shown.name, months: shown.months, fits: fits.length, maxEmi, takeHome, tax, verdict,
    shown: { inHand, emiPlus: xr(emi + extra, 0), living, other: WB.other, left: xr(left, 0) },
  };
}
function en(n) { return Math.round(n).toLocaleString('en-US'); }

/* ₹ in the Indian grouping: 1,04,084 */
export function inr(n) {
  const s = String(Math.round(Math.abs(n)));
  if (s.length <= 3) return s;
  return s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + s.slice(-3);
}
const money = (n) => (n < 0 ? '−' : '') + '₹' + inr(n);
const lakh = (v) => (v / 1e5).toFixed(2);

export const DEFAULTS = { ctc: WB.ctc, city: WB.city, extra: WB.extra };
export const CITIES = WB.cities.slice();

/* ------------------------------------------------------------------ the page */
const PKG = { min: 800000, max: 3200000, step: 1000, key: 10000, page: 100000 }; // Stress sheet range, as a CTC
const EXTRA = { min: 0, max: 20000, step: 500, perPx: 100 };

function h(tag, cls, attrs) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (attrs) for (const k in attrs) {
    if (k === 'text') el.textContent = attrs[k];
    else el.setAttribute(k, attrs[k]);
  }
  return el;
}

/* rolling figure: one clipped slot per character, digits ride a 0 to 9 column (transform only) */
class Odo {
  constructor(el) { this.el = el; this.slots = []; this.str = null; }
  set(str, instant) {
    if (str === this.str) return;
    const prev = this.str;
    this.str = str;
    const chars = Array.from(str).reverse();
    for (let i = 0; i < chars.length; i++) {
      const c = chars[i];
      const dig = c >= '0' && c <= '9';
      let s = this.slots[i];
      if (s && s.dig !== dig) { s.el.remove(); s = null; }
      if (!s) {
        const el = h('span', dig ? 'od od-d' : 'od od-s');
        const col = h('span', 'od-c');
        if (dig) for (let d = 0; d < 10; d++) col.appendChild(h('span', '', { text: String(d) }));
        else col.textContent = c;
        el.appendChild(col);
        // slots run right to left: slot 0 is the last child, slot i sits just left of slot i - 1
        if (i > 0) this.el.insertBefore(el, this.slots[i - 1].el); else this.el.appendChild(el);
        s = { el, col, dig, c: null };
        this.slots[i] = s;
        if (prev !== null && !instant) el.classList.add('od-new'); // a new place value fades up (CSS animation)
      }
      if (dig) {
        const d = +c;
        if (s.c !== d) { s.c = d; s.col.style.setProperty('--d', String(d)); }
      } else if (s.c !== c) { s.c = c; s.col.textContent = c; }
    }
    for (let i = chars.length; i < this.slots.length; i++) this.slots[i].el.remove();
    this.slots.length = chars.length;
  }
}

/* words that change slide up and out while the new word slides in (transform and opacity) */
class Swap {
  constructor(el, text) { this.el = el; this.text = text; this.cur = h('span', 'sw-i', { text }); el.appendChild(this.cur); }
  set(text, instant) {
    if (text === this.text) return;
    this.text = text;
    const old = this.cur;
    const nu = h('span', 'sw-i' + (instant ? '' : ' sw-from'), { text });
    this.el.appendChild(nu);
    this.cur = nu;
    if (instant) { old.remove(); return; }
    old.classList.add('sw-out');
    old.setAttribute('aria-hidden', 'true');
    requestAnimationFrame(() => requestAnimationFrame(() => nu.classList.remove('sw-from')));
    setTimeout(() => old.remove(), 420);
  }
}

export function init(site) {
  const wrap = document.querySelector('#hisaab .ledger-wrap');
  const old = wrap && wrap.querySelector('dl.ledger');
  const cap = wrap && wrap.querySelector('.ledger-cap');
  if (!wrap || !old) return;
  const reduced = !!(site && site.reduced);
  const st = { ctc: WB.ctc, city: WB.city, extra: WB.extra };
  let m = model(st);
  if (m.shown.inHand !== 104084 || m.shown.emiPlus !== 42959 || m.shown.living !== 33600 || m.shown.left !== 22525) {
    console.warn('hisaab-live: default case does not match the workbook; leaving the static ledger');
    return;
  }

  /* ---------- caption: what this is, and a way back to the workbook's case */
  const capEl = h('p', 'small muted ledger-cap hl-cap');
  capEl.appendChild(h('span', 'hl-cap-t', { text: 'Same maths as the workbook.' }));
  const reset = h('button', 'hl-reset', { type: 'button', text: 'Reset', 'aria-label': 'Reset to the workbook’s default case', tabindex: '-1' });
  capEl.appendChild(reset);

  /* ---------- package: a tape you drag under a fixed needle */
  const pkg = h('div', 'hl-pkg');
  const row = h('div', 'hl-pkg-row');
  const pkgLab = h('label', 'hl-pkg-l', { for: 'hl-ctc', text: 'Yearly package' });
  const pkgVal = h('span', 'hl-pkg-v', { 'aria-hidden': 'true' });
  pkgVal.appendChild(h('span', 'hl-cur', { text: '₹' }));
  const pkgOdoEl = h('span', 'odo');
  pkgVal.appendChild(pkgOdoEl);
  pkgVal.appendChild(h('span', 'hl-unit', { text: ' lakh' }));
  row.append(pkgLab, pkgVal);
  const ctcIn = h('input', 'hl-in', {
    id: 'hl-ctc', type: 'range', min: PKG.min, max: PKG.max, step: PKG.step, value: st.ctc,
    'aria-describedby': 'hl-help',
  });
  const ruler = h('div', 'hl-ruler', { 'aria-hidden': 'true' });
  const tape = h('div', 'hl-tape');
  ruler.append(tape, h('i', 'hl-needle'));
  pkg.append(row, ruler, ctcIn);
  const help = h('p', 'sr-only', { id: 'hl-help', text: 'Arrow keys change the package by ₹10,000, Page Up and Page Down by ₹1 lakh.' });
  pkg.appendChild(help);

  /* ---------- the ledger */
  const dl = h('dl', 'ledger hl-ledger');
  const odos = {};
  function line(cls, dtNodes, key) {
    const div = h('div', cls);
    const dt = h('dt');
    dtNodes.forEach((n) => dt.append(n));
    const dd = h('dd');
    const sr = h('span', 'sr-only');
    const vis = h('span', 'odo', { 'aria-hidden': 'true' });
    dd.append(sr, vis);
    div.append(dt, dd);
    dl.appendChild(div);
    odos[key] = { odo: new Odo(vis), sr };
    return div;
  }
  line('', ['In hand after tax'], 'inHand');

  const xLab = h('label', 'hl-x', { for: 'hl-extra' });
  xLab.appendChild(h('span', 'hl-cur', { text: '₹' }));
  const xOdoEl = h('span', 'odo');
  xLab.appendChild(xOdoEl);
  const xIn = h('input', 'hl-in', { id: 'hl-extra', type: 'range', min: EXTRA.min, max: EXTRA.max, step: EXTRA.step, value: st.extra, 'aria-label': 'Extra paid towards the loan each month' });
  const emiRow = line('minus hl-emi', ['EMI, plus ', xLab, ' extra', xIn], 'emiPlus');
  const note = h('dd', 'hl-note');
  const noteSw = new Swap(note, '');
  emiRow.appendChild(note);

  // the city word is the picker: a real select laid over it (the wheel on iPhone, a menu on desktop)
  const cityW = h('span', 'hl-cw');
  const cityName = h('span', 'sw', { 'aria-hidden': 'true' });
  const citySw = new Swap(cityName, st.city);
  const sel = h('select', 'hl-sel', { 'aria-label': 'City' });
  for (const c of WB.cities) {
    const o = h('option', '', { value: c, text: c });
    if (c === st.city) o.selected = true;
    sel.appendChild(o);
  }
  cityW.append(cityName, sel);
  line('minus hl-city', ['Living well in ', cityW], 'living');

  line('minus', ['Other commitments'], 'other');
  const totLab = h('span', 'sw');
  const totSw = new Swap(totLab, 'Still yours to save');
  const totRow = line('total hl-total', [totLab], 'left');

  const live = h('p', 'sr-only', { 'aria-live': 'polite' });

  /* ---------- tape drawing: ticks every ₹25,000, longer each lakh, longest every 5 lakh */
  const PPL = 34; // px per lakh
  const RH = 24; // ruler height
  const span = (PKG.max - PKG.min) / 1e5;
  const W = Math.round(span * PPL) + 2;
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('width', W); svg.setAttribute('height', RH); svg.setAttribute('viewBox', `0 0 ${W} ${RH}`);
  let dMinor = `M1 0.5H${W - 1}`, dMajor = '';
  const labels = [];
  for (let k = 0; k <= span * 4; k++) {
    const x = Math.round(1 + k * PPL / 4) + 0.5;
    const v = PKG.min / 1e5 + k / 4;
    const end = k === 0 || k === span * 4;
    const len = end ? 12 : v % 2 === 0 ? 9 : v % 1 === 0 ? 6 : 3;
    const seg = `M${x} 0V${len}`;
    if (len >= 6) dMajor += seg; else dMinor += seg;
    if (v % 2 === 0) {
      const t = document.createElementNS(NS, 'text');
      t.setAttribute('x', x); t.setAttribute('y', RH - 2); t.setAttribute('class', 'hl-tl');
      t.textContent = String(v);
      svg.appendChild(t);
      labels.push({ t, x, on: true });
    }
  }
  for (const [d, c] of [[dMinor, 'hl-t1'], [dMajor, 'hl-t2']]) {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d); p.setAttribute('class', c);
    svg.appendChild(p);
  }
  const def = document.createElementNS(NS, 'rect'); // the workbook's default package
  def.setAttribute('class', 'hl-def');
  def.setAttribute('x', (Math.round(1 + (WB.ctc - PKG.min) / 1e5 * PPL) - 1).toFixed(1));
  def.setAttribute('y', 4); def.setAttribute('width', 3); def.setAttribute('height', 3);
  svg.appendChild(def);
  tape.appendChild(svg);

  /* ---------- swap the static ledger for the live one */
  const oldCap = cap;
  try {
    if (oldCap) oldCap.replaceWith(capEl); else wrap.prepend(capEl);
    capEl.after(pkg);
    old.replaceWith(dl);
    dl.after(live);
    wrap.classList.add('hl-on');
  } catch (e) {
    if (oldCap && !oldCap.isConnected) capEl.replaceWith(oldCap);
    if (!old.isConnected) dl.replaceWith(old);
    pkg.remove(); live.remove();
    throw e;
  }
  const more = wrap.querySelector('.ledger-more');
  if (more && !more.querySelector('.hl-more-a')) {
    const txt = more.textContent;
    const cut = txt.indexOf('Group project');
    if (cut > 0) {
      more.textContent = '';
      more.append(h('span', 'hl-more-a', { text: txt.slice(0, cut) }), h('span', 'hl-more-b', { text: txt.slice(cut) }));
    }
  }
  const pkgOdo = new Odo(pkgOdoEl);
  const xOdo = new Odo(xOdoEl);

  /* ---------- render */
  let needleX = 0, rulerW = 0;
  let tapeX = 0, over = 0;
  function measure() { rulerW = ruler.clientWidth; needleX = rulerW / 2; }
  let first = true;
  let nudging = false;
  function render() {
    m = model(st);
    const inst = first || reduced;
    pkgOdo.set(lakh(st.ctc), inst);
    xOdo.set(inr(st.extra), inst);
    for (const k of ['inHand', 'emiPlus', 'living', 'other', 'left']) {
      const v = m.shown[k];
      const o = odos[k];
      const s = k === 'left' ? money(v) : '₹' + inr(v);
      o.odo.set(s, inst);
      o.sr.textContent = s;
    }
    const short = m.shown.left < 0;
    totRow.classList.toggle('is-short', short);
    totSw.set(short ? 'Short every month' : 'Still yours to save', inst);
    citySw.set(st.city, inst);
    const yrs = m.months % 12 === 0 ? `${m.months / 12} years` : `${m.months} months`;
    noteSw.set(m.fits ? `${m.bank}, over ${yrs}` : `No offer fits this pay; showing ${m.bank}`, inst);
    note.classList.toggle('is-warn', !m.fits);
    ctcIn.value = String(st.ctc);
    ctcIn.setAttribute('aria-valuetext', `₹${lakh(st.ctc)} lakh a year`);
    xIn.value = String(st.extra);
    xIn.setAttribute('aria-valuetext', `₹${inr(st.extra)} extra a month`);
    if (sel.value !== st.city) sel.value = st.city;
    const dirty = !nudging && (st.ctc !== WB.ctc || st.city !== WB.city || st.extra !== WB.extra);
    capEl.classList.toggle('is-dirty', dirty);
    reset.tabIndex = dirty ? 0 : -1;
    placeTape();
    first = false;
    announce();
  }
  function placeTape() {
    tapeX = needleX - 1 - (st.ctc - PKG.min) / 1e5 * PPL + over;
    tape.style.transform = `translate3d(${tapeX.toFixed(1)}px,0,0)`;
    // a number cut in half by the edge reads as a different number, so labels near the edges step out
    for (const L of labels) {
      const sx = tapeX + L.x;
      const on = sx > 10 && sx < rulerW - 10;
      if (on !== L.on) { L.on = on; L.t.classList.toggle('is-off', !on); }
    }
  }
  let raf = 0;
  function schedule() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; render(); }); }
  let liveT = 0;
  function announce() {
    clearTimeout(liveT);
    liveT = setTimeout(() => {
      const l = m.shown.left;
      live.textContent = l < 0
        ? `Short by ₹${inr(l)} every month, on ₹${lakh(st.ctc)} lakh in ${st.city}.`
        : `₹${inr(l)} left to save each month, on ₹${lakh(st.ctc)} lakh in ${st.city}, with ${m.bank}.`;
    }, 700);
  }

  const clampCtc = (v) => Math.min(PKG.max, Math.max(PKG.min, Math.round(v / PKG.step) * PKG.step));
  const clampX = (v) => Math.min(EXTRA.max, Math.max(EXTRA.min, Math.round(v / EXTRA.step) * EXTRA.step));
  let touched = false;
  function setCtc(v) { const c = clampCtc(v); if (c !== st.ctc) { st.ctc = c; schedule(); } }
  function setExtra(v) { const c = clampX(v); if (c !== st.extra) { st.extra = c; schedule(); } }

  /* ---------- tape drag, flick and tap */
  let drag = null, coast = 0;
  function stopCoast() { if (coast) cancelAnimationFrame(coast); coast = 0; }
  pkg.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target === ctcIn) return;
    touched = true; stopNudge(); stopCoast();
    measure();
    drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, v0: st.ctc, raw: st.ctc, on: false, vx: 0, lx: e.clientX, lt: e.timeStamp, onRuler: ruler.contains(e.target) };
    try { pkg.setPointerCapture(e.pointerId); } catch (err) { /* old browsers */ }
  });
  pkg.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x0;
    if (!drag.on) {
      if (Math.abs(dx) < 4) return;
      drag.on = true; pkg.classList.add('is-drag');
    }
    const dt = Math.max(1, e.timeStamp - drag.lt);
    drag.vx = 0.8 * ((e.clientX - drag.lx) / dt) + 0.2 * drag.vx;
    drag.lx = e.clientX; drag.lt = e.timeStamp;
    drag.raw = drag.v0 - dx / PPL * 1e5;
    const c = Math.min(PKG.max, Math.max(PKG.min, drag.raw));
    over = (c - drag.raw) / 1e5 * PPL * 0.35; // rubber band past either end
    if (reduced) over = 0;
    setCtc(c);
    placeTape();
  });
  function endDrag(e, cancelled) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null;
    pkg.classList.remove('is-drag');
    if (!d.on) {
      if (cancelled) return;
      if (d.onRuler) { // tap on the tape: glide to the tick you touched
        const r = ruler.getBoundingClientRect();
        glideTo(st.ctc + (e.clientX - (r.left + needleX)) / PPL * 1e5);
      } else ctcIn.focus({ preventScroll: true });
      return;
    }
    let v = reduced ? 0 : -d.vx / PPL * 1e5; // ₹ per ms
    if (e.timeStamp - d.lt > 120) v = 0; // the finger had stopped before it lifted
    let last = performance.now();
    const step = (now) => {
      const dt = Math.min(32, now - last); last = now;
      if (over) { over *= Math.pow(0.82, dt / 16); if (Math.abs(over) < 0.3) over = 0; }
      if (Math.abs(v) > 0.4) {
        const nv = st.ctc + v * dt;
        if (nv <= PKG.min || nv >= PKG.max) v = 0;
        setCtc(nv);
        v *= Math.pow(0.93, dt / 16);
      } else v = 0;
      placeTape();
      coast = v || over ? requestAnimationFrame(step) : 0;
    };
    coast = requestAnimationFrame(step);
  }
  pkg.addEventListener('pointerup', (e) => endDrag(e, false));
  pkg.addEventListener('pointercancel', (e) => { over = 0; endDrag(e, true); placeTape(); });
  pkg.addEventListener('click', (e) => { if (e.target !== ctcIn && e.target !== pkgLab) e.stopPropagation(); });

  function glideTo(target, dur = 520) {
    stopCoast();
    const a = st.ctc, b = clampCtc(target);
    if (reduced || a === b) { setCtc(b); return; }
    const t0 = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - t0) / dur);
      const k = 1 - Math.pow(1 - t, 3);
      setCtc(a + (b - a) * k);
      coast = t < 1 ? requestAnimationFrame(step) : 0;
    };
    coast = requestAnimationFrame(step);
  }

  /* ---------- keyboard on the real inputs underneath */
  ctcIn.addEventListener('keydown', (e) => {
    const big = e.shiftKey ? PKG.page : PKG.key;
    const k = e.key;
    let v = null;
    if (k === 'ArrowRight' || k === 'ArrowUp') v = st.ctc + big;
    else if (k === 'ArrowLeft' || k === 'ArrowDown') v = st.ctc - big;
    else if (k === 'PageUp') v = st.ctc + PKG.page;
    else if (k === 'PageDown') v = st.ctc - PKG.page;
    else if (k === 'Home') v = PKG.min;
    else if (k === 'End') v = PKG.max;
    if (v === null) return;
    e.preventDefault(); touched = true; stopNudge(); stopCoast(); measure();
    setCtc(v);
  });
  ctcIn.addEventListener('input', () => { touched = true; stopNudge(); setCtc(+ctcIn.value); });
  xIn.addEventListener('keydown', (e) => {
    const k = e.key;
    let v = null;
    if (k === 'ArrowRight' || k === 'ArrowUp') v = st.extra + EXTRA.step * (e.shiftKey ? 4 : 1);
    else if (k === 'ArrowLeft' || k === 'ArrowDown') v = st.extra - EXTRA.step * (e.shiftKey ? 4 : 1);
    else if (k === 'PageUp') v = st.extra + 2000;
    else if (k === 'PageDown') v = st.extra - 2000;
    else if (k === 'Home') v = EXTRA.min;
    else if (k === 'End') v = EXTRA.max;
    if (v === null) return;
    e.preventDefault(); touched = true; stopNudge();
    setExtra(v);
  });
  xIn.addEventListener('input', () => { touched = true; setExtra(+xIn.value); });
  const fv = (el) => { try { return el.matches(':focus-visible'); } catch (e) { return true; } };
  ctcIn.addEventListener('focus', () => pkg.classList.toggle('is-focus', fv(ctcIn)));
  ctcIn.addEventListener('blur', () => pkg.classList.remove('is-focus'));
  xIn.addEventListener('focus', () => xLab.classList.toggle('is-focus', fv(xIn)));
  xIn.addEventListener('blur', () => xLab.classList.remove('is-focus'));

  /* ---------- extra prepayment: scrub the figure itself */
  let xd = null;
  xLab.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    touched = true; stopNudge();
    xd = { id: e.pointerId, x0: e.clientX, v0: st.extra, on: false };
    try { xLab.setPointerCapture(e.pointerId); } catch (err) { /* old browsers */ }
  });
  xLab.addEventListener('pointermove', (e) => {
    if (!xd || e.pointerId !== xd.id) return;
    const dx = e.clientX - xd.x0;
    if (!xd.on) { if (Math.abs(dx) < 4) return; xd.on = true; xLab.classList.add('is-drag'); }
    setExtra(xd.v0 + dx * EXTRA.perPx);
  });
  const xEnd = (e) => {
    if (!xd || e.pointerId !== xd.id) return;
    const was = xd.on; xd = null; xLab.classList.remove('is-drag');
    if (was) xLab.addEventListener('click', (c) => c.preventDefault(), { once: true, capture: true });
  };
  xLab.addEventListener('pointerup', xEnd);
  xLab.addEventListener('pointercancel', xEnd);

  /* ---------- city */
  const onCity = () => { if (sel.value !== st.city) { touched = true; stopNudge(); st.city = sel.value; schedule(); } };
  sel.addEventListener('change', onCity);
  sel.addEventListener('input', onCity);
  sel.addEventListener('focus', () => cityW.classList.toggle('is-focus', fv(sel)));
  sel.addEventListener('blur', () => cityW.classList.remove('is-focus'));
  sel.addEventListener('pointerdown', () => { touched = true; stopNudge(); });

  reset.addEventListener('click', (e) => {
    e.stopPropagation();
    st.city = WB.city; st.extra = WB.extra;
    glideTo(WB.ctc, 700);
    schedule();
  });

  /* ---------- a one-time nudge when the ledger first shows, so it reads as live */
  let nudged = false, nudgeRaf = 0;
  function stopNudge() { if (nudgeRaf) { cancelAnimationFrame(nudgeRaf); nudgeRaf = 0; } if (nudging) { nudging = false; schedule(); } }
  function nudge() {
    if (nudged || touched || reduced) return;
    nudged = true;
    const a = st.ctc, amp = 50000, dur = 1700;
    setTimeout(() => {
      if (touched) return;
      measure();
      nudging = true;
      const t0 = performance.now();
      const step = (now) => {
        const t = Math.min(1, (now - t0) / dur);
        const k = Math.sin(Math.PI * t);
        setCtc(a + amp * k * k);
        placeTape();
        nudgeRaf = t < 1 ? requestAnimationFrame(step) : 0;
        if (t >= 1) { nudging = false; setCtc(a); schedule(); }
      };
      nudgeRaf = requestAnimationFrame(step);
    }, 900);
  }
  function visibleNow() {
    if (!wrap.isConnected) return false;
    const inAfter = !!wrap.closest('.after');
    if (!inAfter && !wrap.classList.contains('is-shown')) return false;
    const r = wrap.getBoundingClientRect();
    return r.top < innerHeight * 0.8 && r.bottom > innerHeight * 0.2;
  }
  const check = () => { if (!nudged && visibleNow()) nudge(); };
  new MutationObserver(check).observe(wrap, { attributes: true, attributeFilter: ['class'] });
  if ('IntersectionObserver' in window) new IntersectionObserver(check, { threshold: [0, 0.5, 1] }).observe(wrap);

  /* tight layouts: when the live ledger would push the chapter heading down (short desktop
     windows) or on phones, the paragraph under it keeps only its last sentence */
  const stage = wrap.closest('#hisaab') && wrap.closest('#hisaab').querySelector('.stage');
  const head = stage && stage.querySelector('.his-head');
  function fit() {
    const inAfter = !!wrap.closest('.after');
    if (inAfter || !stage || !head) { wrap.classList.toggle('hl-tight', inAfter && innerWidth < 600); return; }
    wrap.classList.remove('hl-tight');
    const sr = stage.getBoundingClientRect();
    const pb = parseFloat(getComputedStyle(stage).paddingBottom) || 0;
    const hb = head.getBoundingClientRect().bottom;
    if (hb > sr.bottom - pb + 1) wrap.classList.add('hl-tight');
  }
  let rt = 0;
  let rw = innerWidth; window.addEventListener('resize', (e) => { if (e.isTrusted && innerWidth < 600 && innerWidth === rw) return; rw = innerWidth; clearTimeout(rt); rt = setTimeout(() => { fit(); measure(); placeTape(); }, 180); }, { passive: true });
  measure();
  render();
  fit();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { fit(); measure(); placeTape(); });
}
