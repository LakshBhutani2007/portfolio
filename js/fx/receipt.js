// Receipt: in phase c of Receipts the full list prints as a thermal till receipt.
// The rows are read from #receipts .receipts-all, so copy edits flow through. That list stays in
// the page for screen readers (clipped, not removed); the paper is its aria-hidden twin, plus a
// real "Save the receipt" button that draws the same receipt to a canvas and saves it as a PNG.
// Desktop: the receipt sits in the pinned stage. Narrow screens (where main.js moves the list below
// the pin): it rides a sticky layer in the section, held under the heading from phase c through the
// list's lane, and steps aside when the next chapter comes up.
// No rAF loop: visibility follows the classes main.js already sets (MutationObserver), and the feed is
// a stepped Web Animation on transform.

const EMAIL = 'contact@lakshbhutani.in';
const PAPER = '#F1EEE6';
const INK = '#151512';
const NIGHT = '#060705';
const FONT = '"Rcp Mona", "Mona Sans", "Arial Narrow", Arial, sans-serif';
const FONT_TIGHT = '"Rcp Mona Tight", "Mona Sans", "Arial Narrow", Arial, sans-serif';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/* ---------- Code 128 (set B): 103 symbol patterns + start codes + stop, as bar/space widths ---------- */
const C128 = (
  '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 ' +
  '123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 ' +
  '232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 ' +
  '313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 ' +
  '111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 ' +
  '111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 ' +
  '114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112'
).split(' ');

/** Code 128-B widths (alternating bar, space, bar...), start, data, checksum and stop. */
export function code128(text) {
  const vals = [104];
  for (const ch of text) {
    const c = ch.charCodeAt(0);
    if (c < 32 || c > 127) throw new Error('code128: char outside set B');
    vals.push(c - 32);
  }
  let sum = vals[0];
  for (let i = 1; i < vals.length; i++) sum += vals[i] * i;
  vals.push(sum % 103, 106);
  const widths = [];
  for (const v of vals) for (const d of C128[v]) widths.push(+d);
  return widths;
}
const BARS = code128(EMAIL);
const MODULES = BARS.reduce((a, b) => a + b, 0);

function drawBars(ctx, x0, y0, module, h) {
  let x = x0;
  ctx.fillStyle = INK;
  for (let i = 0; i < BARS.length; i++) {
    const w = BARS[i] * module;
    if (i % 2 === 0) ctx.fillRect(x, y0, w, h);
    x += w;
  }
  return x - x0;
}

/* ---------- small helpers ---------- */
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const pad2 = (n) => String(n).padStart(2, '0');
function stamp(d = new Date()) {
  return `Printed ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
// deterministic noise, so the paper speckle and the print rhythm look the same every visit
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function readModel(list) {
  const items = [...list.querySelectorAll('li')].map((li) => {
    const f = li.querySelector('.r-fig');
    const n = li.querySelector('.r-name');
    return { fig: (f ? f.textContent : '').trim(), name: (n ? n.textContent : li.textContent).trim() };
  }).filter((r) => r.name);
  return {
    name: 'Laksh Bhutani',
    sub: 'IIM Jammu and IIM Bangalore',
    items,
    count: `${items.length} ${items.length === 1 ? 'item' : 'items'}`,
    // the one joke: the page's own contact line asks "Hiring an intern, or starting something?"
    balance: ['Balance due', '1 internship'],
    scan: 'Scan to email me',
  };
}

/* zigzag tear, as a clip-path polygon in px (teeth about 8px wide, 5px deep) */
function tearPath(w, h, tooth = 8, depth = 5) {
  const n = Math.max(6, Math.round(w / tooth));
  const step = w / n;
  const pts = [];
  for (let i = 0; i <= n; i++) pts.push(`${(i * step).toFixed(1)}px ${i % 2 ? 0 : depth}px`);
  for (let i = n; i >= 0; i--) pts.push(`${(i * step).toFixed(1)}px ${(h - (i % 2 ? 0 : depth)).toFixed(1)}px`);
  return `polygon(${pts.join(',')})`;
}

function speckleURL() {
  const c = document.createElement('canvas');
  c.width = c.height = 120;
  const g = c.getContext('2d');
  const r = rng(250);
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(21,21,18,${(0.03 + r() * 0.07).toFixed(3)})`;
    const s = r() < 0.85 ? 1 : 2;
    g.fillRect(Math.floor(r() * 120), Math.floor(r() * 120), s, s);
  }
  // a few paper fibres
  g.strokeStyle = 'rgba(21,21,18,0.035)';
  for (let i = 0; i < 7; i++) {
    const x = r() * 120, y = r() * 120, a = r() * Math.PI;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * (6 + r() * 10), y + Math.sin(a) * (6 + r() * 10)); g.stroke();
  }
  return c.toDataURL('image/png');
}

/* ---------- the PNG: the same receipt drawn on a canvas ---------- */
function drawReceiptPNG(model, printed) {
  const S = 3, PW = 384, PAD = 26, M = 44, GAP = 14;
  const cw = PW - 2 * PAD;
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  const F = {
    name: `800 40px ${FONT_TIGHT}`,
    sub: `480 13px ${FONT}`,
    label: `520 12px ${FONT}`,
    row: `500 14.5px ${FONT}`,
    fig: `650 14.5px ${FONT}`,
    small: `500 12.5px ${FONT}`,
  };
  // tabular figures by hand: every digit gets the widest digit's cell
  const cells = {};
  function cell(font) {
    if (cells[font] == null) {
      g.font = font;
      let m = 0;
      for (let d = 0; d < 10; d++) m = Math.max(m, g.measureText(String(d)).width);
      cells[font] = m;
    }
    return cells[font];
  }
  function tw(text, font) {
    g.font = font;
    const cw0 = cell(font);
    let w = 0;
    for (const ch of text) w += ch >= '0' && ch <= '9' ? cw0 : g.measureText(ch).width;
    return w;
  }
  function tnum(text, font, x, y, draw) {
    g.font = font;
    const cw0 = cell(font);
    let cx = x;
    for (const ch of text) {
      const isD = ch >= '0' && ch <= '9';
      const w = isD ? cw0 : g.measureText(ch).width;
      if (draw) g.fillText(ch, isD ? cx + (cw0 - g.measureText(ch).width) / 2 : cx, y);
      cx += w;
    }
  }
  function wrap(text, font, max) {
    const words = text.split(' ');
    const lines = [];
    let cur = '';
    for (const w of words) {
      const t = cur ? `${cur} ${w}` : w;
      if (cur && tw(t, font) > max) { lines.push(cur); cur = w; } else cur = t;
    }
    if (cur) lines.push(cur);
    return lines;
  }
  function rule(y, draw) {
    if (draw) {
      g.fillStyle = INK;
      for (let x = 0; x < cw; x += 6) g.fillRect(PAD + x, y, 3, 1);
    }
    return y + 1;
  }

  function run(draw) {
    let y = 30;
    const L = (text, font, size, lh, align = 'left') => {
      const w = tw(text, font);
      const x = align === 'center' ? PAD + (cw - w) / 2 : align === 'right' ? PAD + cw - w : PAD;
      if (draw) { g.fillStyle = INK; tnum(text, font, x, y + size * 0.78 + (lh - size) / 2, true); }
      y += lh;
    };
    L(model.name, F.name, 40, 40, 'center');
    y += 4;
    L(model.sub, F.sub, 13, 18, 'center');
    y += 14; y = rule(y, draw); y += 10;
    // column heads
    if (draw) {
      g.fillStyle = INK;
      tnum('Item', F.label, PAD, y + 12, true);
      tnum('Result', F.label, PAD + cw - tw('Result', F.label), y + 12, true);
    }
    y += 16 + 8;
    for (const it of model.items) {
      const nw = tw(it.name, F.row), fw = tw(it.fig, F.fig);
      if (nw + GAP + fw <= cw) {
        if (draw) {
          g.fillStyle = INK;
          tnum(it.name, F.row, PAD, y + 14, true);
          tnum(it.fig, F.fig, PAD + cw - fw, y + 14, true);
        }
        y += 19;
      } else {
        for (const line of wrap(it.name, F.row, cw)) { if (draw) { g.fillStyle = INK; tnum(line, F.row, PAD, y + 14, true); } y += 19; }
        for (const line of wrap(it.fig, F.fig, cw)) { if (draw) { g.fillStyle = INK; tnum(line, F.fig, PAD + cw - tw(line, F.fig), y + 14, true); } y += 19; }
      }
      y += 6;
    }
    y += 4; y = rule(y, draw); y += 12;
    L(model.count, F.row, 14.5, 20);
    if (draw) {
      g.fillStyle = INK;
      tnum(model.balance[0], F.row, PAD, y + 14, true);
      tnum(model.balance[1], F.fig, PAD + cw - tw(model.balance[1], F.fig), y + 14, true);
    }
    y += 20;
    L(printed, F.row, 14.5, 20);
    y += 12; y = rule(y, draw); y += 16;
    L(model.scan, F.small, 12.5, 18, 'center');
    y += 6;
    // bars: whole device pixels per module so the code stays scannable
    const mod = Math.max(1, Math.floor((cw * S) / (MODULES + 8))) / S;
    const bw = MODULES * mod;
    if (draw) drawBars(g, PAD + (cw - bw) / 2, y, mod, 56);
    y += 56 + 8;
    L(EMAIL, F.small, 12.5, 18, 'center');
    y += 30;
    return y;
  }

  const ph = run(false);
  c.width = (PW + 2 * M) * S;
  c.height = (ph + 2 * M) * S;
  g.scale(S, S);
  g.fillStyle = NIGHT;
  g.fillRect(0, 0, PW + 2 * M, ph + 2 * M);
  g.translate(M, M);
  // paper with torn top and bottom edges
  const n = Math.round(PW / 8), st = PW / n, dp = 5;
  g.beginPath();
  for (let i = 0; i <= n; i++) g.lineTo(i * st, i % 2 ? 0 : dp);
  for (let i = n; i >= 0; i--) g.lineTo(i * st, ph - (i % 2 ? 0 : dp));
  g.closePath();
  g.fillStyle = PAPER;
  g.fill();
  g.save();
  g.clip();
  const r = rng(250);
  for (let i = 0; i < PW * ph / 90; i++) {
    g.fillStyle = `rgba(21,21,18,${(0.03 + r() * 0.06).toFixed(3)})`;
    g.fillRect(r() * PW, r() * ph, 0.6, 0.6);
  }
  g.restore();
  g.textBaseline = 'alphabetic';
  run(true);
  return c;
}

/* ---------- module ---------- */
export async function init(site) {
  const S = site.S;
  const sec = document.getElementById('receipts');
  const list = sec && sec.querySelector('.receipts-all');
  const rcAll = list && list.closest('.rc-all');
  const stage = sec && sec.querySelector('.stage');
  const head = sec && sec.querySelector('.rc-head .display');
  if (!sec || !list || !rcAll || !stage) return;
  const reduced = !!site.reduced;
  const html = document.documentElement;
  const model = readModel(list);
  if (!model.items.length) return;

  // fonts for the canvas: faces clamped to a width, so the PNG is condensed without ctx.fontStretch
  if (document.fonts && document.fonts.load) {
    Promise.all([
      document.fonts.load(`500 14px ${FONT}`), document.fonts.load(`650 14px ${FONT}`),
      document.fonts.load(`800 40px ${FONT_TIGHT}`),
    ]).catch(() => {});
  }

  /* DOM */
  const unit = el('div', 'rcp');
  unit.dataset.state = 'off';
  const win = el('div', 'rcp-win');
  win.setAttribute('aria-hidden', 'true');
  const feed = el('div', 'rcp-feed');
  const paper = el('div', 'rcp-paper');
  paper.style.backgroundImage = `url(${speckleURL()})`;
  const hd = el('div', 'rcp-hd');
  hd.append(el('p', 'rcp-name', model.name), el('p', 'rcp-sub', model.sub));
  const cols = el('p', 'rcp-cols');
  cols.append(el('span', '', 'Item'), el('span', '', 'Result'));
  const ol = el('ol', 'rcp-items');
  for (const it of model.items) {
    const li = el('li');
    li.append(el('span', 'rcp-n', it.name), el('span', 'rcp-f', it.fig));
    ol.append(li);
  }
  const tot = el('div', 'rcp-tot');
  const bal = el('p', 'rcp-line rcp-split');
  bal.append(el('span', '', model.balance[0]), el('span', 'rcp-f', model.balance[1]));
  const when = el('p', 'rcp-line rcp-when', stamp());
  tot.append(el('p', 'rcp-line', model.count), bal, when);
  const code = el('div', 'rcp-code');
  const bars = el('canvas', 'rcp-bars');
  code.append(el('p', 'rcp-small', model.scan), bars, el('p', 'rcp-small rcp-hri', EMAIL));
  paper.append(hd, el('hr', 'rcp-rule'), cols, ol, el('hr', 'rcp-rule'), tot, el('hr', 'rcp-rule'), code);
  feed.append(paper);
  win.append(feed);
  const slot = el('div', 'rcp-slot');
  slot.setAttribute('aria-hidden', 'true');
  const save = el('button', 'rcp-save dots', 'Save the receipt');
  save.type = 'button';
  unit.append(win, slot, save);

  // narrow screens: a sticky layer in the section, so the receipt can hold under the heading
  const hold = el('div', 'rcp-hold');

  /* layout */
  let mode = '';
  let paperH = 0;
  const HOP = 10;
  function place() {
    const after = !!rcAll.closest('.after');
    // without WebGL nothing is pinned: on narrow screens the plain list simply stays
    const want = after ? (html.classList.contains('no-webgl') ? 'none' : 'hold') : 'stage';
    if (want !== mode) {
      mode = want;
      unit.dataset.mode = mode;
      sec.classList.toggle('rcp-ready', mode !== 'none');
      if (mode === 'stage') { stage.appendChild(unit); hold.remove(); }
      else if (mode === 'hold') hold.appendChild(unit);
      else { unit.remove(); hold.remove(); }
    }
    // last child of the section: the layer's natural place is the section's end, so it holds the receipt
    // under the heading through the whole after-flow (the list's lane) and never slides under the nav
    if (mode === 'hold' && sec.lastElementChild !== hold) sec.appendChild(hold);
    if (mode !== 'none') fit();
  }
  function fit() {
    const vw = innerWidth, vh = innerHeight;
    const phone = vw < 600;
    const navH = parseFloat(getComputedStyle(html).getPropertyValue('--nav-h')) || 64;
    const m = parseFloat(getComputedStyle(html).getPropertyValue('--m')) || 16;
    const sr = stage.getBoundingClientRect();
    const hb = head ? head.getBoundingClientRect().bottom - sr.top : navH + 80;
    let w, avail, top, saveTop = false;
    const SLOT = 6, SAVE = phone ? 34 : 40; // slot line, and the save line under it (16 px gap, then the line)
    if (mode === 'stage') {
      const pad = html.classList.contains('pad'); // tablets: a slip you can read at arm's length
      w = Math.round(pad ? Math.min(500, Math.max(400, vw * (vw < vh ? 0.56 : 0.34))) : Math.min(392, Math.max(330, vw * 0.265)));
      top = navH + 14 + HOP;
      avail = sr.height - top - 26 - SLOT - SAVE;
    } else {
      // phones: keep clear of the heap (bottom right) by width, and of the heading by height
      w = phone ? Math.round(Math.min(292, vw - 2 * m - 72 - 14)) : Math.round(Math.min(380, vw * 0.46));
      // the heading's descenders hang below its box; on a phone the paper tucks in closer, so the save
      // line still fits under it
      top = Math.round(hb + (phone ? 8 : 32) + HOP);
      avail = vh - top - (phone ? 6 : 24) - SLOT - SAVE;
    }
    unit.style.setProperty('--rcp-w', `${w}px`);
    // type size: start from the width, shrink until the paper fits the height
    const fitTo = (room) => {
      let fs = Math.min(w > 392 ? 21 : 15.5, Math.max(12, w / 24));
      for (let k = 0; k < 5; k++) {
        unit.style.setProperty('--rcp-fs', `${fs.toFixed(2)}px`);
        unit.dataset.tight = fs < 12.6 ? '1' : '';
        paperH = paper.offsetHeight;
        if (paperH <= room || fs <= 10.8) break;
        fs = Math.max(10.8, fs * Math.pow(room / paperH, 0.85) - 0.1);
      }
    };
    fitTo(avail);
    // (never on a phone: there the action always sits under the thing it saves)
    if (mode === 'hold' && !phone && paperH > avail) {
      // short phone screens: the save line moves up beside the heading, the paper gets its room
      saveTop = true;
      fitTo(avail + SAVE);
    }
    unit.dataset.save = saveTop ? 'top' : 'below';
    drawScreenBars();
    paper.style.clipPath = tearPath(paper.offsetWidth, paperH);
    unit.style.setProperty('--rcp-h', `${paperH}px`);
    if (mode === 'hold') hold.style.setProperty('--rcp-y0', `${top}px`);
  }

  function drawScreenBars() {
    // up to 3x here (not the usual 2): one small static canvas, and whole device pixels per bar keep it scannable
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const cs = parseFloat(getComputedStyle(paper).paddingLeft) || 18;
    const avail = paper.clientWidth - 2 * cs;
    const devMod = Math.max(1, Math.floor((avail * dpr) / MODULES));
    const h = Math.round(Math.max(34, Math.min(52, avail * 0.17)));
    bars.width = MODULES * devMod;
    bars.height = Math.round(h * dpr);
    bars.style.width = `${(MODULES * devMod) / dpr}px`;
    bars.style.height = `${h}px`;
    const g = bars.getContext('2d');
    g.clearRect(0, 0, bars.width, bars.height);
    drawBars(g, 0, 0, devMod, bars.height);
  }

  /* print state */
  let state = 'off'; // off | feeding | printed | hidden (printed, faded out going forward) | retracting
  let anims = [];
  const A0 = -0.25, A1 = -0.6; // degrees: skew while feeding, after the tear
  const stopAnims = () => { anims.forEach((a) => a.cancel()); anims = []; };
  const setState = (s) => { state = s; unit.dataset.state = s; };
  function currentY() {
    const t = getComputedStyle(feed).transform;
    if (!t || t === 'none') return 0;
    const mm = t.match(/matrix\(([^)]+)\)/);
    return mm ? parseFloat(mm[1].split(',')[5]) || 0 : 0;
  }
  const tf = (y, a) => `translate3d(0, ${y.toFixed(1)}px, 0) rotate(${a}deg)`;

  function feedFrames(fromY) {
    // a thermal head prints a few lines, pauses, prints a few more: short steps in bursts
    const r = rng(1267);
    const stepPx = 15;
    const n = Math.max(6, Math.ceil(fromY / stepPx));
    const frames = [];
    let t = 0;
    const times = [];
    for (let i = 0; i < n; i++) {
      t += 18 + r() * 7;
      if (i % 4 === 3) t += 30 + r() * 34;
      times.push(t);
    }
    const total = t + 30;
    frames.push({ offset: 0, transform: tf(fromY, A0), easing: 'steps(1, end)' });
    for (let i = 0; i < n; i++) {
      const y = Math.max(0, fromY - (i + 1) * (fromY / n));
      frames.push({ offset: times[i] / total, transform: tf(y, A0), easing: 'steps(1, end)' });
    }
    frames.push({ offset: 1, transform: tf(0, A0) });
    return { frames, total };
  }

  function show() {
    if (state === 'printed' || state === 'feeding') return;
    if (state === 'hidden') { setState('printed'); return; }
    when.textContent = stamp();
    if (reduced) {
      stopAnims();
      feed.style.transform = tf(-HOP, A1);
      setState('printed');
      return;
    }
    // reversing mid-retract: carry on from where the paper is now
    const fromY = state === 'retracting' ? Math.max(0, currentY()) : paperH + 8;
    stopAnims();
    setState('feeding');
    const { frames, total } = feedFrames(fromY);
    feed.style.transform = tf(fromY, A0);
    const a = feed.animate(frames, { duration: total, fill: 'forwards' });
    anims.push(a);
    a.finished.then(() => {
      if (state !== 'feeding') return;
      // the tear: the paper comes free with a little hop and settles at a slight angle
      const b = feed.animate([
        { transform: tf(0, A0) },
        { transform: tf(-HOP - 5, A1 - 0.25), offset: 0.38 },
        { transform: tf(-HOP + 1.5, A1 + 0.1), offset: 0.7 },
        { transform: tf(-HOP, A1) },
      ], { duration: 420, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'forwards' });
      anims.push(b);
      feed.style.transform = tf(-HOP, A1);
      setState('printed');
      b.finished.then(() => { if (state === 'printed' && anims.includes(b)) stopAnims(); }).catch(() => {});
    }).catch(() => {});
  }

  function retract() {
    if (state === 'off' || state === 'retracting') return;
    if (reduced || state === 'hidden') { stopAnims(); feed.style.transform = tf(paperH + 8, A0); setState('off'); return; }
    const y0 = currentY();
    stopAnims();
    feed.style.transform = tf(y0, A0);
    setState('retracting');
    const to = paperH + 8;
    const n = Math.max(4, Math.ceil((to - y0) / 26));
    const frames = [];
    for (let i = 0; i <= n; i++) frames.push({ offset: i / n, transform: tf(y0 + (to - y0) * (i / n), A0), easing: 'steps(1, end)' });
    const a = feed.animate(frames, { duration: Math.min(520, 40 + n * 22), fill: 'forwards' });
    anims.push(a);
    a.finished.then(() => {
      if (state !== 'retracting') return;
      feed.style.transform = tf(to, A0);
      stopAnims();
      setState('off');
    }).catch(() => {});
  }

  function fadeAway() {
    // going forward: the receipt stays printed and leaves with its stage
    if (state === 'off' || state === 'hidden') return;
    if (state === 'feeding' || state === 'retracting') { stopAnims(); feed.style.transform = tf(-HOP, A1); }
    setState('hidden');
  }

  /* what main.js says about the chapter */
  let seen = !html.classList.contains('no-webgl');
  let nextNear = false;
  function sync() {
    const phase = sec.dataset.phase || 'a';
    if (mode === 'stage' && !html.classList.contains('no-webgl')) {
      if (rcAll.classList.contains('is-shown')) show();
      else if (phase === 'c') fadeAway();
      else retract();
    } else if (mode === 'hold') {
      if (phase !== 'c') retract();
      else if (nextNear) fadeAway(); // the next chapter is coming up: the receipt steps aside
      else show();
    } else if (mode === 'stage') {
      // no WebGL: everything is static; print once it scrolls into view
      if (seen) show();
    }
  }

  place();
  feed.style.transform = tf(paperH + 8, A0);
  sync();

  const mo = new MutationObserver(sync);
  mo.observe(rcAll, { attributes: true, attributeFilter: ['class'] });
  mo.observe(sec, { attributes: true, attributeFilter: ['data-phase', 'class'] });
  mo.observe(html, { attributes: true, attributeFilter: ['class'] });

  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((es) => {
      for (const e of es) if (e.isIntersecting && html.classList.contains('no-webgl')) { seen = true; sync(); }
    }, { threshold: 0.3 });
    io.observe(unit);
    const next = sec.nextElementSibling;
    if (next) {
      const io2 = new IntersectionObserver((es) => {
        // near, or already past (top above the line): either way the receipt stays out of the way
        for (const e of es) nextNear = e.boundingClientRect.top < innerHeight * 0.88;
        sync();
      }, { rootMargin: '0px 0px -12% 0px', threshold: 0 });
      io2.observe(next);
    }
  }

  let rt = 0;
  const relayout = () => {
    clearTimeout(rt);
    rt = setTimeout(() => {
      place();
      if (state === 'off') feed.style.transform = tf(paperH + 8, A0);
      sync();
    }, 260);
  };
  let rw = innerWidth; window.addEventListener('resize', (e) => { if (e.isTrusted && innerWidth < 600 && innerWidth === rw) return; rw = innerWidth; relayout(); }, { passive: true }); // on a phone only the browser's bar moved
  if (window.ScrollTrigger && window.ScrollTrigger.addEventListener) window.ScrollTrigger.addEventListener('refresh', relayout);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(relayout);

  /* save */
  let preview = null;
  save.addEventListener('click', async () => {
    try { await document.fonts.load(`800 40px ${FONT_TIGHT}`); } catch (e) { /* draw with what we have */ }
    const txt = stamp();
    when.textContent = txt;
    const c = drawReceiptPNG(model, txt);
    c.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'laksh-bhutani-receipt.png';
      document.body.appendChild(a);
      a.click();
      a.remove();
      // framed pages (the artifact viewer) refuse downloads: show the picture so it can be saved by hand
      let framed = false;
      try { framed = window.self !== window.top; } catch (e) { framed = true; }
      if (framed) openPreview(url);
      else setTimeout(() => URL.revokeObjectURL(url), 60000);
    }, 'image/png');
  });

  function openPreview(url) {
    closePreview();
    site.cursor && site.cursor.reset(); // the grain cursor lets go of the save button under the preview
    const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
    preview = el('div', 'rcp-view');
    preview.setAttribute('role', 'dialog');
    preview.setAttribute('aria-modal', 'true');
    preview.setAttribute('aria-label', 'Your copy of the receipt');
    const img = el('img', 'rcp-view-img');
    img.src = url;
    img.alt = `Receipt for ${model.name}: ${model.items.map((r) => `${r.name}, ${r.fig}`).join('; ')}. ${EMAIL}.`;
    const note = el('p', 'rcp-view-note', fine ? 'Right-click the receipt and save the image.' : 'Press and hold the receipt to save it.');
    const close = el('button', 'rcp-view-close dots', 'Close');
    close.type = 'button';
    const bar = el('div', 'rcp-view-bar');
    bar.append(note, close);
    preview.append(img, bar);
    document.body.appendChild(preview);
    const prevFocus = document.activeElement;
    close.focus({ preventScroll: true });
    const done = () => { closePreview(); URL.revokeObjectURL(url); if (prevFocus && prevFocus.focus) prevFocus.focus({ preventScroll: true }); };
    close.addEventListener('click', done);
    preview.addEventListener('click', (e) => { if (e.target === preview) done(); });
    preview._key = (e) => { if (e.key === 'Escape') done(); else if (e.key === 'Tab') { e.preventDefault(); close.focus(); } };
    document.addEventListener('keydown', preview._key);
    requestAnimationFrame(() => preview && preview.classList.add('is-on'));
  }
  function closePreview() {
    if (!preview) return;
    site.cursor && site.cursor.reset();
    document.removeEventListener('keydown', preview._key);
    preview.remove();
    preview = null;
  }

  // test hook
  site.receipt = {
    code128, model, png: () => drawReceiptPNG(model, stamp()), get state() { return state; },
    preview: () => drawReceiptPNG(model, stamp()).toBlob((b) => b && openPreview(URL.createObjectURL(b))),
  };
}
