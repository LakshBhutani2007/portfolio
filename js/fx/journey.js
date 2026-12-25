// Journey: a dot-matrix map of India in the corner that turns the scroll into his route.
// As chapters pass, the place they happened lights in sodium, the line draws on from the last
// place, and one plain line says what happened there. Tap the map for every stop; pick one to go.
//
// Outline: India's official boundary as published by the Survey of India (datameet/maps,
// Country/india-soi.geojson, "Survey of India State Map", CC BY-SA 2.5 / ODbL), including all of
// Jammu and Kashmir and Ladakh. Projected with India's NSF Lambert conformal conic (EPSG:7755),
// simplified to 5 km and baked in below as integer map units (0..870 x 0..1000, y down).
// No network at runtime.
import { createDialog } from '../ui/dialog.js';

const MAP_W = 870, MAP_H = 1000;
const OUTLINE = [509,603,496,621,490,628,485,628,489,629,472,639,461,654,443,664,433,673,431,678,434,680,434,675,435,678,434,688,432,687,431,689,433,689,428,692,429,689,428,692,414,698,409,695,401,696,391,716,389,715,391,716,389,717,387,714,388,717,386,718,383,712,375,713,368,719,366,724,363,723,365,725,361,735,360,735,361,748,365,756,362,758,365,757,363,771,370,800,364,827,355,841,351,852,355,902,343,901,346,900,343,899,335,902,333,907,334,910,324,922,321,929,327,935,331,936,320,937,300,945,298,944,300,946,297,950,298,954,293,967,275,977,267,975,256,966,241,948,219,870,210,851,203,842,199,841,188,812,184,794,184,791,186,793,186,791,184,791,183,785,187,785,184,782,184,785,183,777,179,773,177,763,180,764,177,763,175,755,177,756,175,753,173,754,173,752,177,751,172,751,171,747,166,745,172,742,167,743,161,735,163,732,157,724,162,723,157,722,159,721,157,721,157,716,148,702,145,691,149,690,145,690,144,685,144,683,147,684,144,682,143,673,145,671,143,668,145,667,141,660,143,659,141,656,140,642,134,629,135,618,131,604,132,591,129,577,131,575,128,574,130,570,132,572,130,566,137,550,134,539,136,537,133,538,133,531,130,533,131,528,129,526,134,517,131,518,130,516,137,513,128,513,132,504,128,506,128,503,131,495,136,497,141,493,136,495,129,493,127,495,124,489,125,494,123,493,123,497,121,495,120,504,120,500,121,498,119,501,117,500,119,503,117,502,120,505,120,510,117,507,121,514,114,525,114,528,92,538,81,541,74,540,73,542,61,536,51,527,19,485,23,479,23,482,27,481,25,485,27,487,36,485,36,482,38,486,43,481,45,483,51,479,57,479,64,468,68,462,63,467,59,465,58,466,57,464,57,467,46,468,43,472,41,470,28,467,12,455,10,453,14,451,8,444,9,439,17,432,12,432,10,435,10,433,14,430,11,428,17,429,20,418,21,421,24,418,26,421,43,420,47,424,56,425,59,421,73,418,73,424,78,425,90,419,86,418,86,413,90,410,84,394,78,386,79,376,67,375,63,367,66,346,55,344,47,338,50,325,64,313,68,305,76,298,82,299,86,308,90,309,120,303,122,297,130,289,136,277,153,269,163,252,168,239,184,232,182,226,185,223,184,222,188,220,203,203,206,203,206,201,203,202,201,200,202,195,206,190,201,181,205,175,214,170,224,169,227,165,226,161,221,159,220,156,208,156,207,151,209,144,207,147,199,146,188,138,183,138,179,134,180,130,177,124,180,119,178,116,179,107,174,90,176,84,182,84,185,77,193,74,196,66,185,62,187,52,173,48,169,44,169,39,157,40,153,37,154,27,167,19,170,14,170,11,192,12,187,4,196,9,207,3,211,4,211,1,214,0,220,6,232,1,235,10,239,12,243,18,266,32,271,37,268,40,271,44,286,48,289,55,285,55,286,57,296,57,296,55,303,58,302,52,307,55,309,50,315,47,330,43,335,45,337,40,342,40,343,43,351,46,359,45,362,50,367,53,368,57,361,83,352,86,353,91,345,91,347,99,343,107,335,105,328,108,334,120,328,120,329,128,333,131,343,132,340,141,348,150,343,157,339,155,330,163,325,160,324,151,315,155,313,157,317,160,315,166,319,167,319,170,324,175,322,182,326,188,322,191,327,199,332,192,342,207,347,210,355,209,366,216,365,222,376,225,389,233,389,235,385,234,380,242,370,250,371,255,366,260,367,268,363,272,361,281,374,290,375,285,385,293,394,296,397,304,401,302,414,313,420,310,431,319,439,317,440,324,453,326,457,330,459,325,465,325,473,329,473,325,478,325,481,323,486,327,496,328,498,332,496,338,506,340,508,344,513,343,514,347,517,347,526,343,533,352,538,349,547,350,559,356,569,350,570,355,578,358,581,354,585,356,594,352,598,356,602,344,600,335,595,331,596,318,600,308,598,303,606,302,612,296,619,300,621,305,618,315,619,320,623,322,618,329,622,330,622,335,623,333,627,335,630,339,637,337,649,342,660,339,662,336,668,334,677,337,706,334,711,330,716,331,718,328,715,321,715,318,717,317,714,311,703,311,700,307,702,302,699,299,707,300,710,303,718,298,721,300,729,298,733,292,731,287,746,279,745,276,749,269,766,266,773,251,779,246,782,246,784,241,789,247,795,246,809,249,812,241,826,233,831,240,835,239,828,246,830,251,840,244,839,247,844,254,835,267,839,269,846,264,856,268,859,266,869,270,867,275,870,276,870,281,866,281,856,291,857,297,866,308,857,306,857,303,852,300,847,304,838,305,817,327,809,330,807,336,812,348,807,354,809,359,805,366,798,372,797,379,802,381,802,387,792,408,789,425,782,422,778,423,776,421,769,424,763,419,767,433,768,451,765,456,760,455,761,472,765,480,763,483,760,483,759,490,758,489,756,492,755,488,750,485,747,491,742,468,737,460,737,450,732,435,731,437,728,434,725,438,722,435,724,443,718,451,720,456,714,462,707,451,708,458,706,458,704,449,698,441,700,430,704,428,704,424,710,424,712,419,715,422,714,419,720,422,720,415,727,412,729,399,728,395,735,396,733,391,721,386,709,390,697,388,673,392,654,388,655,377,652,371,654,367,648,358,645,360,647,363,645,366,638,365,632,361,629,353,626,351,624,353,629,358,624,357,623,359,621,357,617,358,619,355,609,347,607,352,611,352,613,355,603,363,602,375,606,374,615,384,623,383,624,388,630,391,627,394,613,394,612,403,610,405,607,402,604,403,605,406,601,413,611,421,623,424,623,430,625,434,619,438,619,445,627,450,625,458,633,459,629,466,633,471,634,479,631,485,628,481,628,483,625,482,631,485,632,488,630,488,634,492,631,490,633,494,632,491,632,493,630,493,630,490,631,494,628,493,629,491,625,493,625,489,624,496,623,494,624,503,622,501,623,503,621,504,622,499,620,504,619,500,618,504,617,501,618,507,616,503,616,505,614,504,614,510,611,505,611,495,607,494,608,491,606,494,604,493,601,487,603,492,611,497,607,500,604,498,607,501,600,511,588,517,586,516,588,518,582,518,574,524,571,531,576,543,570,545,576,544,577,545,574,546,578,545,568,554,571,559,563,564,558,572,526,586,509,603];
const ISLES = [[834,983,838,993,835,1000,834,997,829,992,828,988,834,983],[777,862,781,869,779,875,777,875,774,875,773,867,777,862],[779,816,783,823,780,831,782,827,783,828,781,836,783,836,782,842,780,841,774,830,776,827,777,829,779,816],[784,793,787,800,787,807,786,810,782,809,786,813,781,814,779,813,778,804,781,801,779,802,778,796,784,793],[786,770,787,777,789,778,784,778,788,780,788,787,786,789,784,787,785,791,783,791,783,794,780,791,781,776,782,772,786,770]];
const ISLETS = [816,961,821,959,810,951,807,950,823,944,822,941,791,920,818,811,827,770,160,864,86,839,99,902,98,852,93,864,90,824,121,964,145,903,112,886,147,879,97,876,117,864,125,855,116,848,109,878,633,514,636,511];

// Places, in the same map units. Hiroshima is off the map: an arrow at the eastern edge.
// `go` is where a stop jumps to: a chapter, and optionally a point u inside its hold.
const RZ_U = (k) => 0.04 + (k + 0.3) * ((0.9 - 0.04) / 8); // receipts card k, settled
const STOPS = [
  { id: 'jaipur', place: 'Jaipur', x: 234, y: 343, what: 'School and Class 12, 96.8%',
    line: "School at St. Anselm's Pink City Sr. Sec. School. Class 12: 96.8%, and 100 in Economics.", go: ['receipts', RZ_U(7)], lab: [-1, 0.5] },
  { id: 'lucknow', place: 'Lucknow', x: 387, y: 347, what: 'Top 5 of 1,267 at IIM Lucknow',
    line: 'IIM Lucknow Business Simulation. Top 5 of 1,267 teams, and the on-campus final.', go: ['receipts', RZ_U(3)], lab: [1, 0.5] },
  { id: 'mumbai', place: 'Mumbai', x: 134, y: 600, what: 'National finals at IIT Bombay',
    line: 'Eureka! Junior 2025 at IIT Bombay. National finalists.', go: ['receipts', RZ_U(4)], lab: [-1, 0.5] },
  { id: 'hiroshima', place: 'Hiroshima', x: 858, y: 150, what: 'Agile COIL, taught live from Japan', online: true, edge: true,
    line: 'Agile COIL, Hiroshima University. Taught live online from Japan, so it sits off the map.', go: ['receipts', RZ_U(6)], lab: [-1, -1] },
  { id: 'ranchi', place: 'Ranchi', x: 521, y: 460, what: 'Project lead in Rasabeda village',
    line: 'IIM Ranchi Young Changemakers. Project lead for Project Jaldharini in Rasabeda village.', go: ['field', null], lab: [1, 0.5] },
  { id: 'delhi', place: 'New Delhi', x: 277, y: 287, what: 'An emission controller at IIT Delhi',
    line: 'IIT Delhi Changemakers. Project lead on a vehicle exhaust emission controller.', go: ['field', 0.72], lab: [1, 0.2] },
  { id: 'pilani', place: 'Pilani', x: 230, y: 294, what: 'Selected for the BITS bootcamp',
    line: 'BITS Pilani Young Entrepreneurs Bootcamp. Selected.', go: ['field', 0.93], lab: [-1, 0.2] },
  { id: 'jammu', place: 'Jammu', x: 213, y: 147, what: 'IPM at IIM Jammu, where I am now',
    line: "IIM Jammu, IPM, first year. This is where I am now.", go: ['now', null], lab: [-1, 0.5] },
  { id: 'bengaluru', place: 'Bengaluru', x: 279, y: 810, what: 'The online BBA at IIM Bangalore', online: true,
    line: 'IIM Bangalore, the BBA DBE. Online, so its line is dashed.', go: ['now', 0.42], lab: [1, 0.5] },
];
const N = STOPS.length;
// each leg starts from the last place he was actually at (online stops don't move the pen)
const FROM = STOPS.map((s, k) => { let f = k - 1; while (f > 0 && STOPS[f].online) f--; return Math.max(0, f); });

const TAU = Math.PI * 2;
const NO_DASH = [];
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const seg = (v, a, b) => clamp((v - a) / (b - a));
const smooth = (t) => t * t * (3 - 2 * t);
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

const COL = { ink: '#EEF0EC', ink2: '#AEB1A6', ink3: '#7A7D72', sodium: '#F2A04F', night: '#060705' };

/* ------------------------------------------------------------------ scroll -> route
   prog: how much of the route is drawn (0..N-1; stop k is reached at prog >= k; fractions
   are a leg drawing on). cur: the stop that pulses. */
function holdT(id, u, zoom, out) {
  let prog = 0, cur = 0;
  out.quiet = false;
  switch (id) {
    case 'receipts': {
      const z = zoom == null ? 0 : zoom;
      // a leg draws while the zoom pushes toward that card
      prog = seg(z, 2.45, 3) + seg(z, 3.45, 4) + seg(z, 5.45, 6);
      const c = Math.round(z);
      cur = c < 3 ? 0 : c === 3 ? 1 : c < 6 ? 2 : c === 6 ? 3 : 0; // card 7 is CBSE Class 12: Jaipur again
      // the olympiads (cards 0 to 2) and the ARSD round (card 5) have no place on this route: no caption
      if (c < 3 || c === 5) out.quiet = true;
      break;
    }
    case 'field':
      prog = 4 + seg(u, 0.56, 0.62) + seg(u, 0.81, 0.87);
      cur = u < 0.61 ? 4 : u < 0.86 ? 5 : 6;
      break;
    case 'now':
      prog = 7 + seg(u, 0.22, 0.3);
      cur = u < 0.29 ? 7 : u < 0.56 ? 8 : 7;
      break;
    case 'beyond': case 'off-duty': case 'portrait': case 'contact':
      prog = 8; cur = 7; break;
    default: prog = 0; cur = 0; out.quiet = true; // hero to hisaab: just the first dot, no caption
  }
  out.prog = prog; out.cur = cur;
  return out;
}
const tA = { prog: 0, cur: 0, quiet: true }, tB = { prog: 0, cur: 0, quiet: true };
function targetFrom(st, out) {
  if (st.kind === 'hold') { holdT(st.sec.id, st.u, st.zoom, out); return out; }
  holdT(st.from.id, 1, st.zoomFrom, tA);
  holdT(st.to.id, 0, st.zoomTo, tB);
  const t = smooth(clamp(st.t));
  out.prog = tA.prog + (tB.prog - tA.prog) * t;
  out.cur = st.t < 0.5 ? tA.cur : tB.cur;
  out.quiet = st.t < 0.5 ? tA.quiet : tB.quiet;
  return out;
}

/* ------------------------------------------------------------------ the map */
function landPath() {
  const p = new Path2D();
  const ring = (a) => { p.moveTo(a[0], a[1]); for (let i = 2; i < a.length; i += 2) p.lineTo(a[i], a[i + 1]); p.closePath(); };
  ring(OUTLINE);
  ISLES.forEach(ring);
  return p;
}
let LAND = null;
const hash = (i, j) => { const s = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453; return s - Math.floor(s); };

class MapView {
  constructor(canvas, o) {
    this.c = canvas;
    this.ctx = canvas.getContext('2d');
    this.o = o; // { gap, dot, lw, visit, cur, ring, dash, labels, font, pad }
    this.base = document.createElement('canvas');
    this.w = 0; this.h = 0; this.dpr = 1; this.k = 1;
    this.P = new Float32Array(N * 2); // stop positions, px
    this.L = new Float32Array(N * 6); // legs: P0, ctrl, P2
    this.lights = []; // per stop: Float32Array [x, y, w, ...] of land dots near it
  }
  resize(cssW) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pad = this.o.pad || 0;
    const w = Math.round(cssW), h = Math.round((cssW - 2 * pad) * MAP_H / MAP_W + 2 * pad);
    if (w === this.w && h === this.h && dpr === this.dpr) return false;
    this.w = w; this.h = h; this.dpr = dpr; this.k = (w - 2 * pad) / MAP_W; this.pad = pad;
    this.c.width = Math.round(w * dpr); this.c.height = Math.round(h * dpr);
    this.build();
    return true;
  }
  build() {
    const { gap, dot } = this.o;
    const { w, h, k, pad, dpr } = this;
    if (!LAND) LAND = landPath();
    // the grid lives on whole device pixels: an even, crisp dot matrix with no moire
    const W = this.c.width, H = this.c.height, P = Math.round(pad * dpr);
    const gd = Math.max(2, Math.round(gap * dpr)), sd = Math.max(1, Math.round(dot * dpr));
    const cols = Math.floor((W - 2 * P - sd) / gd) + 1, rows = Math.floor((H - 2 * P - sd) / gd) + 1;
    const ox = Math.floor((W - (cols - 1) * gd - sd) / 2), oy = Math.floor((H - (rows - 1) * gd - sd) / 2);
    const cx = (i) => (ox + i * gd + sd / 2) / dpr, cy = (j) => (oy + j * gd + sd / 2) / dpr; // CSS px centres
    const test = document.createElement('canvas').getContext('2d');
    const land = new Uint8Array(cols * rows);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      if (test.isPointInPath(LAND, (cx(i) - pad) / k, (cy(j) - pad) / k)) land[j * cols + i] = 1;
    }
    // islands too small to catch a grid point still get one dot (Lakshadweep, Andaman and Nicobar)
    const snap = (x, y) => {
      const i = Math.round(((x * k + pad) * dpr - sd / 2 - ox) / gd), j = Math.round(((y * k + pad) * dpr - sd / 2 - oy) / gd);
      if (i >= 0 && j >= 0 && i < cols && j < rows && !land[j * cols + i]) land[j * cols + i] = 2;
    };
    for (let q = 0; q < ISLETS.length; q += 2) snap(ISLETS[q], ISLETS[q + 1]);
    ISLES.forEach((r) => { let sx = 0, sy = 0; const n = r.length / 2; for (let q = 0; q < r.length; q += 2) { sx += r[q]; sy += r[q + 1]; } snap(sx / n, sy / n); });
    this.cols = cols; this.rows = rows; this.land = land; this.sd = sd;

    // base layer: the land as dots. Edge dots a step brighter so the outline reads at any size.
    const b = this.base;
    b.width = W; b.height = H;
    const g = b.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, H);
    // a night plate in the shape of the country under the dots, so the map holds its own over busy grains
    if (this.o.plate) {
      g.setTransform(dpr * k, 0, 0, dpr * k, dpr * pad, dpr * pad);
      g.fillStyle = COL.night; g.strokeStyle = COL.night; g.globalAlpha = this.o.plate;
      g.lineJoin = 'round'; g.lineWidth = (gap * 0.8) / k;
      g.fill(LAND); g.stroke(LAND);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = 1;
    }
    const isLand = (i, j) => i >= 0 && j >= 0 && i < cols && j < rows && land[j * cols + i] > 0;
    const style = [[COL.ink3, 0.55], [COL.ink3, 0.8], [COL.ink3, 1], [COL.ink2, 0.95]];
    for (let q = 0; q < 4; q++) {
      g.fillStyle = style[q][0]; g.globalAlpha = style[q][1];
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        if (!land[j * cols + i]) continue;
        const edge = land[j * cols + i] === 2 || !isLand(i - 1, j) || !isLand(i + 1, j) || !isLand(i, j - 1) || !isLand(i, j + 1);
        const r = hash(i, j);
        if ((edge ? 3 : r < 0.33 ? 0 : r < 0.72 ? 1 : 2) === q) g.fillRect(ox + i * gd, oy + j * gd, sd, sd);
      }
    }
    g.globalAlpha = 1;

    // stops, legs (gentle arcs, like a flight path drawn by hand), lights around each stop
    for (let s = 0; s < N; s++) { this.P[s * 2] = STOPS[s].x * k + pad; this.P[s * 2 + 1] = STOPS[s].y * k + pad; }
    for (let s = 1; s < N; s++) {
      const f = FROM[s];
      const x0 = this.P[f * 2], y0 = this.P[f * 2 + 1], x2 = this.P[s * 2], y2 = this.P[s * 2 + 1];
      const dx = x2 - x0, dy = y2 - y0, len = Math.hypot(dx, dy) || 1;
      const bow = (STOPS[s].edge ? -0.09 : 0.09) * len;
      const L = this.L, o = s * 6;
      L[o] = x0; L[o + 1] = y0; L[o + 2] = (x0 + x2) / 2 + (dy / len) * bow; L[o + 3] = (y0 + y2) / 2 - (dx / len) * bow; L[o + 4] = x2; L[o + 5] = y2;
    }
    if (this.o.labels) { // label widths, measured once per size, for flipping names that would run off the edge
      const c2 = test; c2.font = this.o.font;
      this.lw = STOPS.map((s) => c2.measureText(s.place).width);
    }
    const R = gap * 2.8;
    this.lights = STOPS.map((s, q) => {
      const out = [];
      if (s.edge) return new Float32Array(0);
      const px = this.P[q * 2], py = this.P[q * 2 + 1];
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        if (!land[j * cols + i]) continue;
        const d = Math.hypot(cx(i) - px, cy(j) - py);
        if (d < R) out.push(ox + i * gd, oy + j * gd, (1 - d / R) * (1 - d / R));
      }
      return new Float32Array(out); // device px x, y, weight
    });
  }
  // point on leg s at t, written into this.pt
  at(s, t) {
    const L = this.L, o = s * 6, u = 1 - t;
    this.ptx = u * u * L[o] + 2 * u * t * L[o + 2] + t * t * L[o + 4];
    this.pty = u * u * L[o + 1] + 2 * u * t * L[o + 3] + t * t * L[o + 5];
  }
  leg(g, s, f, time, live) {
    const L = this.L, o = s * 6;
    // the part of the quadratic from 0 to f
    const ax = L[o] + (L[o + 2] - L[o]) * f, ay = L[o + 1] + (L[o + 3] - L[o + 1]) * f;
    this.at(s, f);
    g.beginPath();
    g.moveTo(L[o], L[o + 1]);
    g.quadraticCurveTo(ax, ay, this.ptx, this.pty);
    if (STOPS[s].online) {
      const d = this.o.dash;
      g.setLineDash(d);
      // online legs march toward the far end while they're the live stop
      g.lineDashOffset = live ? -(time * d[0] * 2.2) % (d[0] + d[1]) : 0;
    }
    g.stroke();
    if (STOPS[s].online) g.setLineDash(NO_DASH);
  }
  arrow(g, s, a) {
    // a small chevron at the eastern edge, pointing on toward Japan
    const L = this.L, o = s * 6;
    const x = L[o + 4], y = L[o + 5];
    let dx = x - L[o + 2], dy = y - L[o + 3];
    const len = Math.hypot(dx, dy) || 1; dx /= len; dy /= len;
    const z = this.o.arrow;
    g.globalAlpha = a;
    g.beginPath();
    g.moveTo(x - dx * z - dy * z * 0.75, y - dy * z + dx * z * 0.75);
    g.lineTo(x, y);
    g.lineTo(x - dx * z + dy * z * 0.75, y - dy * z - dx * z * 0.75);
    g.stroke();
  }
  draw(prog, cur, hover, time, reveal, baseAlpha, reduced) {
    const g = this.ctx, { w, h, dpr, o } = this;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.c.width, this.c.height);
    // the land sweeps in from the top when the map first appears
    g.globalAlpha = baseAlpha;
    if (reveal >= 1) g.drawImage(this.base, 0, 0);
    else if (reveal > 0) {
      const H = Math.max(1, Math.round(this.c.height * reveal));
      g.drawImage(this.base, 0, 0, this.c.width, H, 0, 0, this.c.width, H);
    }
    g.globalAlpha = 1;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (reveal <= 0) return;

    const settled = Math.abs(prog - Math.round(prog)) < 0.002;
    const pulse = reduced ? 0.5 : (time % 2.6) / 2.6;

    // warm the land dots around the current place
    if (cur >= 0 && settled) {
      const li = this.lights[cur], sd = this.sd;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = COL.sodium;
      const breathe = reduced ? 0.6 : 0.62 + 0.22 * Math.sin(time * TAU / 2.6 + 1.2);
      for (let q = 0; q < li.length; q += 3) {
        g.globalAlpha = li[q + 2] * breathe;
        g.fillRect(li[q], li[q + 1], sd, sd);
      }
      g.globalAlpha = 1;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    // legs
    g.strokeStyle = COL.sodium; g.lineWidth = o.lw; g.lineCap = 'round'; g.lineJoin = 'round';
    let head = -1, headF = 0;
    const latest = Math.max(1, Math.ceil(prog - 0.001));
    for (let s = 1; s < N; s++) {
      const f = clamp(prog - (s - 1));
      if (f <= 0) break;
      g.globalAlpha = s >= latest ? 0.95 : STOPS[s].online ? 0.42 : 0.5;
      this.leg(g, s, f, time, !reduced && settled && cur === s && STOPS[s].online);
      if (f < 1) { head = s; headF = f; }
      else if (STOPS[s].edge) this.arrow(g, s, cur === s ? 1 : 0.8);
    }
    // an edge stop not reached yet still shows where it will be, faintly
    for (let s = 1; s < N && o.labels; s++) {
      if (!STOPS[s].edge || prog >= s) continue;
      g.strokeStyle = COL.ink2; g.lineWidth = o.lw * 0.8;
      this.arrow(g, s, hover === s ? 1 : 0.55);
    }
    g.globalAlpha = 1;

    // places
    for (let s = 0; s < N; s++) {
      if (STOPS[s].edge) continue;
      const x = this.P[s * 2], y = this.P[s * 2 + 1];
      const reached = prog >= s - 0.001;
      if (s === cur && settled && reached) continue; // drawn last, on top
      if (reached) {
        g.fillStyle = COL.sodium; g.globalAlpha = 0.95;
        g.beginPath(); g.arc(x, y, o.visit, 0, TAU); g.fill();
      } else {
        g.strokeStyle = COL.ink2; g.globalAlpha = hover === s ? 1 : 0.6; g.lineWidth = o.lw * 0.8;
        g.beginPath(); g.arc(x, y, o.visit + 0.4, 0, TAU); g.stroke();
      }
    }
    g.globalAlpha = 1;
    if (head > 0) {
      this.at(head, headF);
      g.fillStyle = COL.sodium;
      g.beginPath(); g.arc(this.ptx, this.pty, o.cur, 0, TAU); g.fill();
    }
    if (cur >= 0 && settled && prog >= cur - 0.001 && !STOPS[cur].edge) {
      const x = this.P[cur * 2], y = this.P[cur * 2 + 1];
      g.strokeStyle = COL.sodium; g.lineWidth = o.lw;
      if (reduced) { g.globalAlpha = 0.6; g.beginPath(); g.arc(x, y, o.cur + o.ring * 0.4, 0, TAU); g.stroke(); }
      else {
        for (let q = 0; q < 2; q++) {
          const p = (pulse + q * 0.5) % 1;
          g.globalAlpha = 0.8 * (1 - p) * (1 - p);
          g.beginPath(); g.arc(x, y, o.cur + o.ring * easeOut(p), 0, TAU); g.stroke();
        }
      }
      g.globalAlpha = 1; g.fillStyle = COL.sodium;
      g.beginPath(); g.arc(x, y, o.cur, 0, TAU); g.fill();
    }
    if (hover >= 0 && !STOPS[hover].edge) {
      const x = this.P[hover * 2], y = this.P[hover * 2 + 1];
      g.strokeStyle = COL.ink; g.lineWidth = 1; g.globalAlpha = 0.9;
      g.beginPath(); g.arc(x, y, o.cur + 4, 0, TAU); g.stroke();
      g.globalAlpha = 1;
    }

    // names (the big map only)
    if (o.labels) {
      g.font = o.font; g.textBaseline = 'middle';
      for (let s = 0; s < N; s++) {
        const S = STOPS[s];
        const reached = prog >= s - 0.001;
        let x = this.P[s * 2], y = this.P[s * 2 + 1];
        const gapX = o.cur + 7;
        g.fillStyle = s === hover || (s === cur && settled) ? COL.ink : reached ? COL.ink2 : COL.ink3;
        // names get a hard night halo, the way printed maps keep labels clear of the terrain
        let side = S.lab[0];
        if (side < 0 && x - gapX - this.lw[s] < 2) side = 1;
        else if (side > 0 && x + gapX + this.lw[s] > w - 2) side = -1;
        g.textAlign = side < 0 ? 'right' : 'left';
        let tx = x + side * gapX, ty = y + (S.lab[1] - 0.5) * 14;
        if (S.edge) { g.textAlign = 'right'; tx = x - 2; ty = y - o.arrow - 9; }
        g.strokeStyle = COL.night; g.lineWidth = 4; g.lineJoin = 'round';
        g.strokeText(S.place, tx, ty);
        g.fillText(S.place, tx, ty);
      }
    }
  }
  hit(x, y) {
    let best = -1, bd = 22;
    for (let s = 0; s < N; s++) {
      const d = Math.hypot(this.P[s * 2] - x, this.P[s * 2 + 1] - y);
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }
}
const easeOut = (t) => 1 - (1 - t) * (1 - t) * (1 - t);

/* ------------------------------------------------------------------ module */
export function init(site) {
  const S = site.S;
  const reduced = !!site.reduced;
  const html = document.documentElement;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;

  /* HUD */
  const root = document.createElement('div');
  root.className = 'jy';
  root.dataset.at = 'br';
  root.innerHTML = `
    <button class="jy-map" type="button" aria-haspopup="dialog" aria-controls="jy-full"><canvas class="jy-canvas" aria-hidden="true"></canvas></button>
    <p class="jy-label" aria-hidden="true"><span class="jy-line"><span class="jy-place"></span> <span class="jy-what"></span></span></p>`;
  document.body.appendChild(root);
  const btn = root.querySelector('.jy-map');
  const label = root.querySelector('.jy-label');
  const line = root.querySelector('.jy-line');
  const lPlace = root.querySelector('.jy-place');
  const lWhat = root.querySelector('.jy-what');
  const small = new MapView(root.querySelector('.jy-canvas'), { gap: 3.5, dot: 1, lw: 1, visit: 1.6, cur: 2.2, ring: 7, dash: [2.2, 2.4], arrow: 3.5, pad: 5, plate: 0.8 });

  /* full route overlay (shares the site's overlay look and its dialog behaviour) */
  const full = document.createElement('div');
  full.className = 'overlay jy-full';
  full.id = 'jy-full';
  full.hidden = true;
  full.setAttribute('role', 'dialog');
  full.setAttribute('aria-modal', 'true');
  full.setAttribute('aria-labelledby', 'jy-title');
  full.innerHTML = `
    <div class="jy-inner">
      <div class="jy-top"><span class="small faint esc-hint">Esc to close</span><button class="close small" type="button" data-close>Close</button></div>
      <div class="jy-body">
        <div class="jy-big"><canvas class="jy-big-canvas" aria-hidden="true"></canvas></div>
        <div class="jy-side">
          <h2 class="jy-title" id="jy-title">The route</h2>
          <p class="small jy-sub">Nine places, in the order this page passes them. Dashed lines were online. Pick one to go there.</p>
          <ol class="jy-stops">${STOPS.map((s, i) => `<li style="--i:${i}"><button class="jy-stop" type="button" data-i="${i}"><span class="jy-dot" aria-hidden="true"></span><span class="jy-sp">${s.place}</span><span class="jy-sl">${s.line}</span></button></li>`).join('')}</ol>
          <p class="small faint jy-credit">India boundary: Survey of India, via DataMeet (CC BY-SA 2.5).</p>
        </div>
      </div>
    </div>`;
  document.body.appendChild(full);
  const bigWrap = full.querySelector('.jy-big');
  const bigCanvas = full.querySelector('.jy-big-canvas');
  const big = new MapView(bigCanvas, { gap: 6, dot: 1.5, lw: 1.4, visit: 2.6, cur: 3.4, ring: 15, dash: [3.5, 4], arrow: 7, pad: 18, labels: true, font: '520 14px "Mona Sans", Arial, sans-serif' });
  const stopBtns = Array.from(full.querySelectorAll('.jy-stop'));

  let wasOverlay = false, jumping = false;
  const dlg = createDialog(full, {
    reduced,
    onOpen() {
      wasOverlay = S.overlay; S.overlay = true;
      site.cursor && site.cursor.reset(); // the grain cursor lets go of the map button under the overlay
      openFull();
    },
    onClose() {
      S.overlay = wasOverlay;
      site.cursor && site.cursor.reset();
      closeFull();
      // closed without picking a stop: the corner map comes straight back and takes the focus again
      if (!jumping) {
        on = true; onSince = performance.now(); root.classList.add('is-on');
        btn.focus({ preventScroll: true });
      }
      jumping = false;
    },
  });

  /* geometry: JS owns the HUD's sizes so the collision check and the CSS agree */
  const G = { e: 24, heap: 72, gap: 14, mw: 140, mh: 0, lw: 330, m: 32, vw: 0, vh: 0, bp: 'd' };
  function layout() {
    const vw = document.documentElement.clientWidth || innerWidth, vh = innerHeight;
    G.vw = vw; G.vh = vh;
    G.bp = vw < 600 ? 'm' : vw < 1000 ? 't' : 'd';
    G.e = G.bp === 'm' ? 16 : 24;
    G.heap = G.bp === 'm' ? 56 : 72;
    G.gap = G.bp === 'm' ? 10 : 14;
    G.m = G.bp === 'm' ? 16 : G.bp === 't' ? 24 : 32;
    G.mw = G.bp === 'm' ? 84 : G.bp === 't' ? 124 : 150;
    G.cw = G.bp === 'm' ? 62 : G.bp === 't' ? 92 : 104; // the compact map, tucked beside the heap
    const hOf = (w) => Math.round((w - 10) * MAP_H / MAP_W + 10);
    G.mh = hOf(G.mw); G.ch = hOf(G.cw);
    G.top = 108;
    G.lw = G.bp === 'm' ? vw - 2 * G.e - G.heap - G.cw - 2 * G.gap : Math.min(380, vw * 0.4);
    root.style.setProperty('--jy-e', G.e + 'px');
    root.style.setProperty('--jy-m', G.m + 'px');
    root.style.setProperty('--jy-heap', G.heap + 'px');
    root.style.setProperty('--jy-mb', G.e + G.heap + G.gap + 'px');
    root.style.setProperty('--jy-lw', Math.round(G.lw) + 'px');
    root.style.setProperty('--jy-gap', G.gap + 'px');
    root.style.setProperty('--jy-top', G.top + 'px');
    sizeFor(at);
    measureLabel();
  }
  // the corner map is redrawn at its real size for each anchor (crisp dots, never a scaled bitmap)
  const compact = (a) => a === 'bc' || (a === 'tr' && G.bp === 'm');
  function sizeFor(a) {
    const w = compact(a) ? G.cw : G.mw;
    const f = clamp(w / 150, 0.6, 1);
    Object.assign(small.o, { gap: w >= 110 ? 3.5 : 3, visit: 0.3 + 1.3 * f, cur: 0.5 + 1.7 * f, ring: 7 * f, lw: f > 0.8 ? 1 : 0.85, arrow: 1 + 2.5 * f });
    small.resize(w);
    root.style.setProperty('--jy-w', w + 'px');
    root.style.setProperty('--jy-h', small.h + 'px');
  }
  const LB = { w: 0, h: 0 };
  function measureLabel() { LB.w = line.offsetWidth; LB.h = line.offsetHeight; }
  // boxes [l, t, r, b] for an anchor: the map, then the label
  function boxes(at, out) {
    const { vw, vh, e, heap, gap, m } = G;
    const c = compact(at), mw = c ? G.cw : G.mw, mh = c ? G.ch : G.mh;
    if (at === 'br') {
      const mb = vh - (e + heap + gap);
      out[0] = vw - e - mw; out[1] = mb - mh; out[2] = vw - e; out[3] = mb;
      out[4] = out[0] - gap - LB.w; out[5] = mb - LB.h; out[6] = out[0] - gap; out[7] = mb;
    } else if (at === 'bl') {
      const mb = vh - e;
      out[0] = m; out[1] = mb - mh; out[2] = m + mw; out[3] = mb;
      out[4] = out[2] + gap; out[5] = mb - LB.h; out[6] = out[4] + LB.w; out[7] = mb;
    } else if (at === 'bc') {
      const mb = vh - e, mr = vw - e - heap - gap;
      out[0] = mr - mw; out[1] = mb - mh; out[2] = mr; out[3] = mb;
      out[4] = out[0] - gap - LB.w; out[5] = mb - LB.h; out[6] = out[0] - gap; out[7] = mb;
    } else { // 'tr': below the nav's shade, label under the map
      const mt = G.top;
      out[0] = vw - e - mw; out[1] = mt; out[2] = vw - e; out[3] = mt + mh;
      out[4] = vw - e - LB.w; out[5] = out[3] + 8; out[6] = vw - e; out[7] = out[5] + LB.h;
    }
    return out;
  }

  /* what's on screen right now: text line boxes and pictures of the chapter(s) that are on.
     Read only when the chapter, phase or receipt card changes, at scroll-end and on resize. */
  const rects = [];
  const range = document.createRange();
  function addRect(r) {
    if (r.width < 1 || r.height < 1 || r.bottom <= 0 || r.top >= G.vh || r.right <= 0 || r.left >= G.vw) return;
    rects.push(r.left, r.top, r.right, r.bottom);
  }
  // only what a reader can actually see counts: hidden elements and text clipped away by an
  // overflow box (rolling digit strips, masks) don't. Opacity is ignored on purpose: blocks are
  // read the moment they start fading in.
  const seen = new Map(), clips = new Map();
  const canSee = (e) => {
    let v = seen.get(e);
    if (v === undefined) {
      if (e.checkVisibility) v = e.checkVisibility({ visibilityProperty: true });
      else v = getComputedStyle(e).visibility !== 'hidden';
      seen.set(e, v);
    }
    return v;
  };
  function clipOf(e, stop) {
    if (!e || e === stop) return null;
    if (clips.has(e)) return clips.get(e);
    let c = clipOf(e.parentElement, stop);
    const cs = getComputedStyle(e);
    if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') {
      const r = e.getBoundingClientRect();
      c = c ? [Math.max(c[0], r.left), Math.max(c[1], r.top), Math.min(c[2], r.right), Math.min(c[3], r.bottom)] : [r.left, r.top, r.right, r.bottom];
    }
    clips.set(e, c);
    return c;
  }
  function addClipped(r, c) {
    if (!c) { addRect(r); return; }
    const l = Math.max(r.left, c[0]), t = Math.max(r.top, c[1]), rr = Math.min(r.right, c[2]), b = Math.min(r.bottom, c[3]);
    if (rr - l < 1 || b - t < 1) return;
    if (b <= 0 || t >= G.vh || rr <= 0 || l >= G.vw) return;
    rects.push(l, t, rr, b);
  }
  // walk a stage: blocks that main.js has shown count from the moment they start fading in;
  // anything else (another module's type, captions) counts once it's actually visible
  const BOX = '.photo-box, .film-frame, .btn';
  const SKIP = '[data-in]:not(.is-shown), .rz-card:not(.is-vis), .sr-only, .form-slot, .is-under-nav, canvas, svg, video';
  let walkStop = null;
  const walkFilter = {
    acceptNode(n) {
      if (n.nodeType === 3) return n.nodeValue.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      if (n.matches(SKIP) || !canSee(n)) return NodeFilter.FILTER_REJECT;
      if (!n.matches('[data-in], .rz-card') && parseFloat(getComputedStyle(n).opacity) < 0.05) return NodeFilter.FILTER_REJECT;
      // a picture, film or button counts as its whole box; no need to look inside
      if (n.matches(BOX)) { addClipped(n.getBoundingClientRect(), clipOf(n.parentElement, walkStop)); return NodeFilter.FILTER_REJECT; }
      return NodeFilter.FILTER_SKIP;
    },
  };
  function collect(el) {
    if (el.closest('.is-under-nav')) return;
    walkStop = el.parentElement;
    if (el.matches(BOX)) { addClipped(el.getBoundingClientRect(), null); return; }
    const tw = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, walkFilter);
    let n;
    while ((n = tw.nextNode())) {
      const c = clipOf(n.parentElement, walkStop);
      range.selectNodeContents(n);
      const list = range.getClientRects();
      for (let q = 0; q < list.length; q++) addClipped(list[q], c);
    }
  }
  function contentRects() {
    rects.length = 0;
    seen.clear(); clips.clear();
    if (S.mode === 'nowebgl' || !S.pins) {
      // the plain page: everything is shown and scrolls, so read whatever chapter is in view
      site.secs.forEach((q) => { const r = q.el.getBoundingClientRect(); if (r.bottom > 0 && r.top < G.vh) collect(q.el); });
      return;
    }
    document.querySelectorAll('.chapter.is-on').forEach((ch) => {
      const stage = ch.querySelector('.stage');
      if (stage) collect(stage);
      const after = ch.querySelector('.after');
      if (after) { const r = after.getBoundingClientRect(); if (r.top < G.vh && r.bottom > 0) collect(after); }
    });
    const corner = document.getElementById('corner-line');
    if (corner && corner.textContent.trim() && !corner.classList.contains('is-out')) addRect(corner.getBoundingClientRect());
  }
  const B = new Float32Array(8);
  function free(at) {
    boxes(at, B);
    const pad = 14;
    for (let q = 0; q < rects.length; q += 4) {
      const l = rects[q] - pad, t = rects[q + 1] - pad, r = rects[q + 2] + pad, b = rects[q + 3] + pad;
      if (l < B[2] && r > B[0] && t < B[3] && b > B[1]) return false;
      if (!quiet && LB.w > 0 && l < B[6] && r > B[4] && t < B[7] && b > B[5]) return false;
    }
    return true;
  }
  let spot = 'br'; // where the HUD is wanted: 'br', 'bl', or '' (no clean corner right now)
  function decide() {
    cacheAfter();
    contentRects();
    spot = free('br') ? 'br' : free('bl') ? 'bl' : free('tr') ? 'tr' : free('bc') ? 'bc' : '';
  }

  /* state */
  const T = { prog: 0, cur: 0, quiet: true };
  let quiet = null;
  let progD = 0; // drawn progress, eased toward T.prog
  let curShown = -1;
  let on = false, onSince = 0, offSince = -1e9, revealT0 = -1e9;
  let at = 'br';
  let forceKey = true, remeasureAt = 0;
  let lastY = -1, lastMoveT = 0, measuredAtRest = true;
  let raf = 0, lastT = 0;
  let fullOpen = false, replay = 0, bigHover = -1;
  let glide = null, pendingGlide = null;

  function setLabel(i, animate) {
    const s = STOPS[i];
    btn.setAttribute('aria-label', `Map of the places on this page. Now: ${s.place}. Open the full route.`);
    const apply = () => { lPlace.textContent = s.place; lWhat.textContent = s.what; measureLabel(); };
    const tok = (setLabel.tok = (setLabel.tok || 0) + 1); // a newer label always wins over a pending swap
    if (!animate || reduced || !line.animate) { line.getAnimations && line.getAnimations().forEach((x) => x.cancel()); apply(); return; }
    line.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translate3d(0,-6px,0)' }], { duration: 150, easing: 'ease-in', fill: 'forwards' }).finished
      .then(() => {
        if (tok !== setLabel.tok) return;
        apply();
        line.animate([{ opacity: 0, transform: 'translate3d(0,7px,0)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(0.23,1,0.32,1)', fill: 'forwards' });
      }).catch(() => { if (tok === setLabel.tok) apply(); });
  }

  // what decides the layout underneath: chapter, phase, receipt card and which side of a
  // transition we're on. Compared field by field (no strings built per frame).
  const K = { sec: null, ph: '', z: -1, side: 0 };
  function keyChanged(st) {
    const tr = st.kind === 'trans', inb = !tr || st.t >= 0.5;
    const ph = !tr ? st.phase : inb ? st.phaseTo : st.phaseFrom;
    const zz = !tr ? st.zoom : inb ? st.zoomTo : st.zoomFrom;
    const z = zz == null ? -1 : Math.round(zz);
    const side = !tr ? 0 : inb ? 2 : 1;
    if (st.sec === K.sec && ph === K.ph && z === K.z && side === K.side) return false;
    K.sec = st.sec; K.ph = ph; K.z = z; K.side = side;
    return true;
  }
  // chapters whose extra content scrolls in after the pin releases (cached: read on layout changes only)
  const hasAfter = new Set();
  function cacheAfter() {
    hasAfter.clear();
    site.secs.forEach((q) => { if (q.after && q.after.offsetHeight > 0) hasAfter.add(q.id); });
  }
  function inAfter(y, st) {
    if (!st || st.kind !== 'hold') return false;
    const s = st.sec;
    return hasAfter.has(s.id) && typeof s.pinDist === 'number' && y > s.start + s.pinDist + 2;
  }

  function tick(now) {
    raf = 0;
    const dt = Math.min(0.1, Math.max(0.001, (now - (lastT || now)) / 1000));
    lastT = now;
    const time = now / 1000;
    const st = S.st;
    const y = window.scrollY;
    if (y !== lastY) { lastY = y; lastMoveT = now; measuredAtRest = false; }

    // second leg of a stop jump: once the site's jump lands, glide to the exact card or phase
    if (pendingGlide && !S.jump) {
      const p = pendingGlide; pendingGlide = null;
      const to = Math.round(p.sec.arriveY + p.u * (p.sec.phaseEndY - p.sec.arriveY));
      const from = window.scrollY;
      if (reduced || Math.abs(to - from) < 3) window.scrollTo(0, to);
      else glide = { from, to, t0: now, dur: clamp(Math.abs(to - from) / G.vh * 300, 600, 1500) };
    }
    if (glide) {
      const p = clamp((now - glide.t0) / glide.dur);
      window.scrollTo(0, Math.round(glide.from + (glide.to - glide.from) * easeInOut(p)));
      if (p >= 1) glide = null;
    }

    // where are we on the route
    let show = false;
    if (st && S.loaded) {
      targetFrom(st, T);
      if (T.quiet !== quiet) { quiet = T.quiet; root.classList.toggle('is-quiet', quiet); forceKey = true; }
      // the route only belongs where it has places: Receipts, the field and Right now. Anywhere else
      // the page underneath is never measured (forceKey makes the first frame back measure it)
      const ROUTE = { receipts: 1, field: 1, now: 1 };
      const inRoute = !!ROUTE[st.sec.id];
      const kc = keyChanged(st);
      if (!inRoute) { if (kc) forceKey = true; remeasureAt = 0; measuredAtRest = true; }
      else if (kc || forceKey) { forceKey = false; decide(); remeasureAt = now + 950; }
      else if (remeasureAt && now > remeasureAt) { remeasureAt = 0; decide(); }
      else if (!measuredAtRest && now - lastMoveT > 240) { measuredAtRest = true; decide(); }
      // the finale's falling pile is the last word: the map steps out for it
      const pile = st.sec.id === 'contact' && site.finale && site.finale.state !== 'formed';
      show = !!ROUTE[st.sec.id] && !pile && !S.overlay && !html.classList.contains('has-overlay') && !heapOpen() && !document.hidden;
      // where text scrolls freely under the corner (after a pin, or the plain no-WebGL page), the map
      // waits for the scroll to settle and checks again
      const flowing = S.mode === 'nowebgl' || !S.pins || inAfter(y, st);
      if (show && flowing && now - lastMoveT < 240) show = false;
      // the receipt prints in Receipts phase c (on a phone it sits outside the stage, where the
      // collision check can't see it): the map steps out for it
      if (st.kind === 'hold' && st.sec.id === 'receipts' && st.phase === 'c') show = false;
      // Right now: the DCF glyph form (a canvas, so the collision check reads it as empty) fills the
      // right side. On a phone there's no clean corner, so the map steps out; wider, it takes the
      // empty bottom left under the list
      if (st.sec.id === 'now') { if (S.bp === 'm') show = false; else spot = 'bl'; }
      if (!spot) show = false;
    }
    if (fullOpen) show = false;

    // ease the drawn route toward the target: quick for a short step, a fast trip for a long jump
    const diff = T.prog - progD;
    if (reduced) progD = T.prog;
    else if (Math.abs(diff) > 0.0005) {
      const v = Math.max(Math.abs(diff) * 4.5, 0.9) * dt;
      progD += Math.sign(diff) * Math.min(Math.abs(diff), Math.min(v, 4.5 * dt));
    } else progD = T.prog;

    if (T.cur !== curShown && st && S.loaded) { setLabel(T.cur, curShown >= 0 && on); curShown = T.cur; }

    // anchor: move only while hidden
    if (show && spot && spot !== at) {
      if (on) show = false; // fade out first, then reappear in the new corner
      else { if (compact(spot) !== compact(at)) sizeFor(spot); at = spot; root.dataset.at = at; }
    }
    if (show !== on) {
      on = show;
      root.classList.toggle('is-on', on);
      if (on) { if (now - offSince > 3500) revealT0 = now; onSince = now; }
      else offSince = now;
    }
    const visible = on || now - offSince < 450;
    const settled = Math.abs(T.prog - progD) <= 0.0005 && now - revealT0 > 900 && now - onSince > 1000 && on && !fullOpen;
    if (visible && (!settled || now - lastDraw >= 48 || hoverHud !== drewHover)) {
      lastDraw = now; drewHover = hoverHud;
      const reveal = reduced ? 1 : clamp((now - revealT0) / 900);
      small.draw(progD, T.cur, -1, time, reveal, hoverHud ? 1 : 0.85, reduced);
    }
    if (fullOpen) {
      if (replay < 1 && !reduced) replay = Math.min(1, replay + dt / Math.max(0.6, 0.16 * T.prog + 0.45));
      const p = reduced ? T.prog : Math.min(T.prog, replay * T.prog);
      big.draw(p, replay >= 1 || reduced ? T.cur : -1, bigHover, time, 1, 1, reduced);
    }

    const animating = Math.abs(T.prog - progD) > 0.0005 || glide || pendingGlide || remeasureAt || (fullOpen && !reduced) || now - lastMoveT < 400;
    // only the current stop's pulse is moving: 20 fps on a timer instead of every display frame
    if (visible && !reduced && settled && !animating) { if (!pulseT) pulseT = setTimeout(() => { pulseT = 0; wake(); }, 50); }
    else if ((visible && !reduced) || animating || (visible && now - onSince < 1000)) raf = requestAnimationFrame(tick);
    else if (!S.loaded) setTimeout(wake, 400);
  }
  let lastDraw = 0, drewHover = false, pulseT = 0;
  function wake() { if (!raf) { lastT = 0; raf = requestAnimationFrame(tick); } }

  /* the heap's chapter list opens over the bottom-right corner */
  const heap = document.getElementById('heap');
  const heapOpen = () => { if (!heap) return false; if (heap.classList.contains('is-open')) return true; try { return heap.matches(':has(:focus-visible)'); } catch (e) { return false; } };
  let hoverHud = false;

  window.addEventListener('scroll', wake, { passive: true });
  let rz = 0;
  window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { layout(); forceKey = true; wake(); }, 120); }, { passive: true });
  document.addEventListener('visibilitychange', wake);
  document.addEventListener('click', () => setTimeout(wake, 50), { passive: true });
  const mo = new MutationObserver(wake);
  mo.observe(html, { attributes: true, attributeFilter: ['class'] });
  if (heap) { mo.observe(heap, { attributes: true, attributeFilter: ['class'] }); heap.addEventListener('focusin', wake); heap.addEventListener('focusout', () => setTimeout(wake, 0)); }
  ['wheel', 'touchstart', 'keydown'].forEach((ev) => window.addEventListener(ev, (e) => {
    if (!glide && !pendingGlide) return;
    if (ev === 'keydown' && !['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key)) return;
    glide = null; pendingGlide = null;
  }, { passive: true }));
  if (fine) {
    btn.addEventListener('pointerenter', () => { hoverHud = true; wake(); });
    btn.addEventListener('pointerleave', () => { hoverHud = false; wake(); });
  }
  btn.addEventListener('focus', () => { hoverHud = true; wake(); });
  btn.addEventListener('blur', () => { hoverHud = false; wake(); });
  btn.addEventListener('click', () => dlg.open(btn));

  /* overlay: the corner map grows into the big one (FLIP), the route replays, stops list */
  function syncList() {
    stopBtns.forEach((b, i) => {
      b.classList.toggle('is-here', i === T.cur);
      b.classList.toggle('is-ahead', T.prog < i - 0.001);
      b.setAttribute('aria-current', i === T.cur ? 'location' : 'false');
    });
  }
  function openFull() {
    fullOpen = true;
    replay = 0;
    bigHover = -1;
    syncList();
    const r1w = bigWrap.clientWidth;
    const f = r1w < 380 ? '520 12px "Mona Sans", Arial, sans-serif' : '520 14px "Mona Sans", Arial, sans-serif';
    if (f !== big.o.font) { big.o.font = f; big.w = 0; }
    big.o.pad = r1w < 380 ? 10 : 18;
    big.o.gap = r1w < 380 ? 4.5 : 6;
    big.o.dot = r1w < 380 ? 1.2 : 1.5;
    big.resize(r1w);
    bigWrap.style.height = big.h + 'px';
    if (!reduced) {
      const r0 = btn.getBoundingClientRect(), r1 = bigWrap.getBoundingClientRect();
      if (r0.width > 0 && r1.width > 0) {
        const s = r0.width / r1.width;
        bigWrap.style.transition = 'none';
        bigWrap.style.transform = `translate3d(${r0.left - r1.left}px, ${r0.top - r1.top}px, 0) scale(${s})`;
        void bigWrap.offsetWidth;
        requestAnimationFrame(() => requestAnimationFrame(() => {
          bigWrap.style.transition = 'transform 820ms cubic-bezier(0.23, 1, 0.32, 1)';
          bigWrap.style.transform = 'none';
        }));
      }
    }
    wake();
  }
  function closeFull() {
    fullOpen = false;
    if (!reduced) {
      const r0 = btn.getBoundingClientRect();
      bigWrap.style.transition = 'none';
      bigWrap.style.transform = 'none';
      const r1 = bigWrap.getBoundingClientRect();
      if (r0.width > 0 && r1.width > 0) {
        void bigWrap.offsetWidth;
        bigWrap.style.transition = 'transform 260ms cubic-bezier(0.55, 0, 0.75, 0.2)';
        bigWrap.style.transform = `translate3d(${r0.left - r1.left}px, ${r0.top - r1.top}px, 0) scale(${r0.width / r1.width})`;
      }
    }
    setTimeout(() => { bigWrap.style.transition = 'none'; bigWrap.style.transform = ''; }, 300);
    wake();
  }
  function go(i, keyboard) {
    const s = STOPS[i];
    const sec = site.secs.find((q) => q.id === s.go[0]);
    if (!sec) return;
    if (dlg.isOpen) { jumping = true; dlg.close(); }
    glide = null;
    site.jumpTo(s.go[0], { keyboard });
    if (s.go[1] != null) pendingGlide = { sec, u: s.go[1] };
    wake();
  }
  stopBtns.forEach((b) => {
    const i = Number(b.dataset.i);
    b.addEventListener('click', (e) => go(i, e.detail === 0));
    b.addEventListener('pointerenter', () => { bigHover = i; });
    b.addEventListener('pointerleave', () => { if (bigHover === i) bigHover = -1; });
    b.addEventListener('focus', () => { bigHover = i; });
    b.addEventListener('blur', () => { if (bigHover === i) bigHover = -1; });
  });
  const local = (e) => { const r = bigCanvas.getBoundingClientRect(); return [(e.clientX - r.left) * (big.w / r.width), (e.clientY - r.top) * (big.h / r.height)]; };
  bigCanvas.addEventListener('click', (e) => { const [x, y] = local(e); const i = big.hit(x, y); if (i >= 0) go(i, false); });
  if (fine) bigCanvas.addEventListener('pointermove', (e) => {
    const [x, y] = local(e); const i = big.hit(x, y);
    bigHover = i; bigCanvas.style.cursor = i >= 0 ? 'pointer' : '';
    stopBtns.forEach((b, q) => b.classList.toggle('is-hot', q === i));
  });
  bigCanvas.addEventListener('pointerleave', () => { bigHover = -1; stopBtns.forEach((b) => b.classList.remove('is-hot')); });

  layout();
  setLabel(0, false);
  curShown = 0;
  if (/[?&]jydebug/.test(location.search)) window.__jy = { get T() { return { ...T }; }, get progD() { return progD; }, get spot() { return spot; }, get at() { return at; }, get on() { return on; }, get key() { return K.sec ? `${K.sec.id}|${K.ph}|${K.z}|${K.side}` : ''; }, rects: () => rects.slice(), label: () => line.textContent, G };
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { measureLabel(); forceKey = true; wake(); });
  wake();
  return { open: () => dlg.open(btn) };
}
