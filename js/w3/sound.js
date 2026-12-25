// The score. Everything you hear is computed here; there are no audio files.
//   Bank    makes the raw materials (a pad, wind, struck glass, stone, water...) in small slices of work.
//   Score   the graph and the composition. It runs on any BaseAudioContext, so it can be rendered offline.
//   initSound(site)  the "Sound" button, the gesture rules, and the 20 Hz loop that reads the page.
// Nothing exists until the visitor asks for it. Key: D minor all the way, G major at the pond, one held
// A at the portrait, and D major when the sun comes up.

const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const remap = (v, a, b) => clamp((v - a) / (b - a || 1e-9));
const smooth = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
const TAU = Math.PI * 2;
const rngOf = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/* ================================================================== materials
   Each generator returns its channels and yields often, so the page never drops a frame. */

function* ifft(re, im) { // in place, N a power of two
  const N = re.length;
  for (let i = 1, j = 0; i < N; i++) { let b = N >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  yield;
  const C = new Float32Array(N >> 1), S = new Float32Array(N >> 1); for (let i = 0; i < N >> 1; i++) { C[i] = Math.cos((TAU * i) / N); S[i] = Math.sin((TAU * i) / N); if (!(i & 16383)) yield; }
  yield;
  for (let n = 2; n <= N; n <<= 1) {
    const h = n >> 1, st = N / n; let work = 0;
    for (let i = 0; i < N; i += n) {
      for (let k = 0, q = 0; k < h; k++, q += st) { const a = i + k, b = a + h, c = C[q], s = S[q], x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; }
      if ((work += n) > 32768) { work = 0; yield; }
    }
    yield;
  }
}
function* level(chs, rms) { let s = 0; for (const c of chs) { for (let i = 0; i < c.length; i++) s += c[i] * c[i]; yield; } const g = rms / Math.sqrt(s / (chs.length * chs[0].length) + 1e-12); for (const c of chs) { for (let i = 0; i < c.length; i++) c[i] *= g; yield; } return chs; }
function* peak(chs, p) { let m = 1e-9; for (const c of chs) { for (let i = 0; i < c.length; i++) { const v = Math.abs(c[i]); if (v > m) m = v; } yield; } for (const c of chs) { for (let i = 0; i < c.length; i++) c[i] *= p / m; yield; } return chs; }

// a seamless stereo loop with any spectrum: mag(bin frequency) with random phases, left and right independent
function* spectral(sr, N, fill, rnd, rms) {
  const mag = new Float32Array(N >> 1), re = new Float32Array(N), im = new Float32Array(N); fill(mag, sr / N); yield;
  for (let k = 1; k < N >> 1; k++) {
    const m = mag[k]; if (m < 1e-6) continue; const p = rnd() * TAU, q = rnd() * TAU, a = m * Math.cos(p), b = m * Math.sin(p), c = m * Math.cos(q), d = m * Math.sin(q);
    re[k] = a - d; im[k] = b + c; re[N - k] = a + d; im[N - k] = c - b; if (!(k & 16383)) yield;
  }
  yield* ifft(re, im); return yield* level([re, im], rms);
}
// the ensemble: every partial is a narrow band of noise, as wide as a section of players is out of tune
const choir = (f0, parts, cents, wide = 1) => (mag, df) => {
  for (const [r, a] of parts) { const f = f0 * r, bw = Math.max(0.35, f * (Math.pow(2, (cents * Math.pow(r, wide - 1)) / 1200) - 1)), k0 = Math.max(1, Math.floor((f - bw * 3) / df)), k1 = Math.min(mag.length - 1, Math.ceil((f + bw * 3) / df)), g = a / Math.sqrt(bw); for (let k = k0; k <= k1; k++) { const x = (k * df - f) / bw; mag[k] += g * Math.exp(-0.5 * x * x); } }
};
const band = (f, c, w) => { const x = Math.log2(Math.max(f, 1) / c) / w; return Math.exp(-0.5 * x * x); };

// struck things: decaying partials [ratio, amp, seconds to -60 dB, attack ms]
function* struck(sr, sec, f0, parts, rnd, { stereo = 1, noise = 0, nHz = 2000, nDec = 0.02 } = {}) {
  const N = Math.ceil(sr * sec), out = stereo ? [new Float32Array(N), new Float32Array(N)] : [new Float32Array(N)];
  for (let c = 0; c < out.length; c++) {
    const o = out[c];
    for (const [r, a, t60, att = 1] of parts) {
      const f = f0 * r * (1 + (c ? 1 : -1) * 0.0004 * (0.5 + rnd())); if (f > sr * 0.45) continue;
      const w = (TAU * f) / sr, k = 2 * Math.cos(w), d = Math.exp(-6.9 / (t60 * sr)), n = Math.min(N, Math.ceil(t60 * sr * 1.3)), ph = rnd() * 0.6, at = 1 - Math.exp(-1000 / (att * sr)); let y1 = Math.sin(ph - w), y2 = Math.sin(ph - 2 * w), e = a, u = 0;
      for (let i = 0; i < n; i++) { const y = k * y1 - y2; y2 = y1; y1 = y; u += (1 - u) * at; o[i] += y * e * u; e *= d; }
      yield;
    }
    if (noise) { let l = 0, h = 0; const g = Math.min(0.9, (TAU * nHz) / sr), d = Math.exp(-6.9 / (nDec * sr)); let e = noise; for (let i = 0; i < Math.min(N, sr * nDec * 1.4); i++) { l += ((rnd() * 2 - 1) - l) * g; h += (l - h) * g * 0.2; o[i] += (l - h) * e * Math.min(1, i / (sr * 0.0008)); e *= d; } yield; }
    const f = Math.min(N, Math.floor(sr * 0.05)); for (let i = 0; i < f; i++) o[N - 1 - i] *= i / f;
  }
  return yield* peak(out, 0.7);
}
// add one tiny event into a looping buffer, wrapping at the seam
const addWrap = (o, at, n, fn) => { const N = o.length; for (let i = 0; i < n; i++) o[(at + i) % N] += fn(i); };
// a bubble closing under water: the note rises as it dies
const bubble = (sr, f, dec, rise) => { let ph = 0; return (i) => { const t = i / sr; ph += (TAU * f * (1 + rise * t / dec)) / sr; return Math.sin(ph) * Math.exp(-t / dec) * Math.min(1, t / 0.0012); }; };
// state variable filter over a buffer, run twice round so loops stay seamless
function* svf(sr, x, fc, q, kind, loop = true) { let l = 0, b = 0; const N = x.length; for (let r = loop ? 0 : 1; r < 2; r++) { for (let i = 0; i < N; i++) { const f = 2 * Math.sin((Math.PI * Math.min(fc.call ? fc(i / N) : fc, sr / 7)) / sr), inp = x[i]; l += f * b; const h = inp - l - b / q; b += f * h; if (r) x[i] = kind === 'lp' ? l : kind === 'hp' ? h : b; if (!(i & 32767)) yield; } } return x; }

const N17 = 1 << 17, N18 = 1 << 18, N16 = 1 << 16;
const MAKE = {
  // the bed: soft bowed ensemble at A3
  *pad(sr, r) { const p = []; for (let n = 1; n <= 26; n++) { const f = 220 * n; p.push([n, Math.pow(n, -1.25) * (1 + 1.1 * band(f, 620, 0.5) + 0.8 * band(f, 1500, 0.4)) * (n % 2 ? 1 : 0.8)]); } return yield* spectral(sr, N18, choir(220, p, 13, 1.15), r, 0.12); },
  // wet finger on a glass rim at A4
  *glass(sr, r) { return yield* spectral(sr, N18, choir(440, [[1, 1], [2, 0.22], [3, 0.1], [4, 0.1], [5.4, 0.04], [8.93, 0.018]], 3.2), r, 0.12); },
  // plate resonance: many close, unequal partials
  *metal(sr, r) { const p = [[1, 0.8], [1.5, 0.5], [2, 0.7]]; for (let i = 0; i < 34; i++) p.push([1.2 + 13 * Math.pow(r(), 1.7), 0.5 * Math.pow(r(), 1.5)]); return yield* spectral(sr, N17, choir(146.83, p, 5), r, 0.12); },
  *wind(sr, r) { return yield* spectral(sr, N18, (m, df) => { for (let k = 1; k < m.length; k++) { const f = k * df; m[k] = f < 40 ? 0 : 1 / Math.sqrt(f); } }, r, 0.16); },
  *room(sr, r) { return yield* spectral(sr, N17, (m, df) => { for (let k = 1; k < m.length; k++) { const f = k * df; m[k] = (band(f, 80, 0.7) * 0.22 + band(f, 185, 0.12) + 0.9 * band(f, 277, 0.1) + 0.55 * band(f, 415, 0.12) + 0.35 * band(f, 640, 0.3)) / Math.sqrt(f + 60); } }, r, 0.14); },
  *city(sr, r) { const c = yield* spectral(sr, N18, (m, df) => { for (let k = 1; k < m.length; k++) { const f = k * df; m[k] = (band(f, 130, 0.9) + 0.8 * band(f, 420, 0.8) + 0.16 * band(f, 1300, 0.8)) / Math.sqrt(f + 50); } }, r, 0.14); for (const o of c) { const a = r() * TAU, b = r() * TAU, N = o.length; for (let i = 0; i < N; i++) o[i] *= 0.75 + 0.18 * Math.sin((TAU * i) / N + a) + 0.12 * Math.sin((TAU * 3 * i) / N + b), i & 32767 || (yield); } return c; },
  // sand: thousands of dry grains, not a hiss
  *sand(sr, r) { const out = []; for (let c = 0; c < 2; c++) { const o = new Float32Array(N17); const a = r() * TAU; for (let i = 0; i < N17; i++) { const n = r() * 2 - 1, z = n * n; o[i] = n * z * z * z * (0.7 + 0.3 * Math.sin((TAU * 2 * i) / N17 + a)) + n * 0.05; if (!(i & 32767)) yield; } yield* svf(sr, o, 2900, 0.8, 'bp'); out.push(o); } return yield* level(out, 0.1); },
  *fire(sr, r) {
    const c = yield* spectral(sr, N18, (m, df) => { for (let k = 1; k < m.length; k++) { const f = k * df; m[k] = (band(f, 110, 0.8) + 0.75 * band(f, 330, 0.7) + 0.3 * band(f, 900, 0.8)) / Math.sqrt(f + 40); } }, r, 0.14);
    for (const o of c) { const N = o.length, a = [3, 7, 11, 17, 29].map((n) => [n, r() * TAU]); for (let i = 0; i < N; i++) { let g = 1; for (let j = 0; j < 5; j++) g += 0.16 * Math.sin((TAU * a[j][0] * i) / N + a[j][1]); o[i] *= g; if (!(i & 32767)) yield; } for (let j = 0; j < 70; j++) { const n = Math.floor(sr * (0.002 + 0.012 * r() * r())), g = 0.5 * Math.pow(r(), 3), k = 0.2 + 0.4 * r(); let l = 0; addWrap(o, Math.floor(r() * N), n, (i) => { l += (r() * 2 - 1 - l) * k; return l * g * (1 - i / n) * Math.min(1, i / 12); }); } yield; }
    return yield* level(c, 0.12);
  },
  *water(sr, r) {
    const c = yield* spectral(sr, N18, (m, df) => { for (let k = 1; k < m.length; k++) { const f = k * df; m[k] = (band(f, 330, 0.6) + 0.55 * band(f, 800, 0.5) + 0.12 * band(f, 2300, 0.6)) / Math.sqrt(f + 60); } }, r, 0.1);
    for (const o of c) { const N = o.length, a = r() * TAU, b = r() * TAU; for (let i = 0; i < N; i++) { const g = 0.5 + 0.5 * Math.sin((TAU * 2 * i) / N + a), h = 0.5 + 0.5 * Math.sin((TAU * 5 * i) / N + b); o[i] *= 0.18 + 0.5 * g * g + 0.3 * g * h; if (!(i & 32767)) yield; } for (let j = 0; j < 46; j++) { const f = 420 + 1100 * r() * r(), d = 0.012 + 0.03 * r(), fn = bubble(sr, f, d, 0.35), g = 0.12 * Math.pow(r(), 1.6); addWrap(o, Math.floor(r() * N), Math.floor(sr * d * 7), (i) => fn(i) * g); if (!(j & 7)) yield; } yield; }
    return yield* level(c, 0.1);
  },
  *hum(sr, r) { const N = Math.round(sr * 2), o = [new Float32Array(N), new Float32Array(N)]; for (const x of o) for (let n = 1; n <= 16; n++) { const f = 100 * n, a = (n % 2 ? 0.7 : 1) * Math.pow(n, -0.75) * (1 + band(f, 700, 0.4)), p = r() * TAU, q = r() * TAU, w = (TAU * f) / sr; for (let i = 0; i < N; i++) x[i] += Math.sin(w * i + p) * a * (0.8 + 0.2 * Math.sin((TAU * ((n % 3) + 1) * i) / N + q)); yield; } return yield* level(o, 0.1); },
  *crickets(sr, r) { const N = Math.round(sr * 6), o = [new Float32Array(N), new Float32Array(N)]; for (let j = 0; j < 5; j++) { const f = 3300 + 260 * j + 90 * r(), n = [7, 9, 8, 11, 6][j], g = 0.3 + 0.7 * r(), pan = r(), off = r() * N, L = Math.floor(sr * 0.021), pu = 3 + (j % 2); for (let k = 0; k < n; k++) for (let p = 0; p < pu; p++) { const at = Math.floor(off + (k * N) / n + p * sr * 0.034 + r() * sr * 0.002) % N; const fn = (i) => { const e = Math.sin((Math.PI * i) / L); return Math.sin((TAU * f * i) / sr) * e * e * g; }; addWrap(o[0], at, L, (i) => fn(i) * (1 - pan * 0.8)); addWrap(o[1], at, L, (i) => fn(i) * (0.2 + pan * 0.8)); } yield; } return yield* peak(o, 0.4); },
  // one-shots
  *ping(sr, r) { return yield* struck(sr, 3.4, 587.33, [[1, 1, 3.2, 4], [1.0035, 0.5, 2.6, 6], [2.756, 0.3, 1.5, 2], [5.404, 0.12, 0.7, 1], [8.93, 0.035, 0.3, 1]], r, { noise: 0.05, nHz: 5000, nDec: 0.012 }); },
  *bell(sr, r) { return yield* struck(sr, 5, 293.66, [[0.5, 0.45, 5.5, 9], [1, 0.8, 4.4, 4], [1.189, 0.28, 3.2, 4], [1.498, 0.3, 3, 4], [2, 0.7, 2.6, 2], [2.51, 0.2, 1.6, 2], [2.99, 0.28, 1.4, 1], [4.02, 0.2, 0.9, 1], [5.43, 0.1, 0.5, 1]], r, { noise: 0.05, nHz: 3000, nDec: 0.02 }); },
  *gong(sr, r) { const p = [[1, 0.7, 7, 30], [1.5, 0.5, 6, 40], [2, 0.8, 5.5, 25], [2.99, 0.55, 4.6, 40], [4.01, 0.5, 4, 60]]; for (let i = 0; i < 38; i++) { const x = 1.1 + 15 * Math.pow(r(), 1.5); p.push([x, 0.42 * Math.pow(r(), 1.2) / Math.pow(x, 0.15), 5.2 / Math.pow(x, 0.42), 12 + 190 * r()]); } return yield* struck(sr, 5.6, 146.83, p, r, { noise: 0.14, nHz: 900, nDec: 0.12 }); },
  *thud(sr, r) { return yield* struck(sr, 0.9, 100, [[0.72, 1, 0.5, 2], [1.15, 0.8, 0.42, 1], [1.9, 0.75, 0.3], [2.75, 0.6, 0.22], [4.1, 0.42, 0.16], [6.3, 0.25, 0.11], [9.7, 0.14, 0.07]], r, { noise: 0.9, nHz: 1100, nDec: 0.16 }); },
  *knock(sr, r) { return yield* struck(sr, 0.4, 410, [[1, 1, 0.16], [1.58, 0.75, 0.13], [2.63, 0.5, 0.09], [4.3, 0.28, 0.06], [6.9, 0.12, 0.04]], r, { noise: 0.8, nHz: 2600, nDec: 0.035 }); },
  *step(sr, r) { const N = Math.ceil(sr * 0.3), o = [new Float32Array(N), new Float32Array(N)]; for (const x of o) { for (const [at, g, k, d] of [[0, 1, 0.09, 0.022], [0.062, 0.55, 0.2, 0.03]]) { let l = 0, h = 0; const a = Math.floor(at * sr); for (let i = 0; i < sr * d * 6; i++) { l += (r() * 2 - 1 - l) * k; h += (l - h) * 0.03; x[a + i] += (l - h) * g * Math.exp(-i / (sr * d)) * Math.min(1, i / (sr * 0.0015)); } } yield; } return yield* peak(o, 0.7); },
  *drop(sr, r) { const N = Math.ceil(sr * 0.5), o = [new Float32Array(N), new Float32Array(N)]; for (const x of o) { const a = bubble(sr, 880, 0.034, 0.32), b = bubble(sr, 1330, 0.02, 0.4), k = bubble(sr, 2600, 0.004, 0); for (let i = 0; i < N; i++) { x[i] += a(i) + 0.12 * k(i); const j = i - Math.floor(sr * 0.047); if (j > 0) x[i] += 0.4 * b(j); } yield; } return yield* peak(o, 0.7); },
  *plop(sr, r) { const N = Math.ceil(sr * 0.9), o = [new Float32Array(N), new Float32Array(N)]; for (const x of o) { for (let j = 0; j < 11; j++) { const f = j ? 380 + 900 * r() : 330, d = j ? 0.014 + 0.03 * r() : 0.06, g = j ? 0.35 * r() : 1, fn = bubble(sr, f, d, 0.4), a = j ? Math.floor(sr * (0.05 + 0.4 * r() * r())) : 0; for (let i = 0; i < Math.min(N - a, sr * d * 8); i++) x[a + i] += fn(i) * g; } yield; } return yield* peak(o, 0.7); },
  *puff(sr, r) { const N = Math.ceil(sr * 1.1), o = [new Float32Array(N), new Float32Array(N)]; for (const x of o) { for (let i = 0; i < N; i++) { const t = i / sr, n = r() * 2 - 1, z = n * n; x[i] = (n * z * z * z + n * 0.12) * Math.min(1, t / 0.018) * Math.exp(-t / 0.2); } yield* svf(sr, x, (u) => 3000 - 1500 * u, 0.7, 'bp', false); for (let i = 0; i < 400; i++) x[N - 1 - i] *= i / 400; } return yield* peak(o, 0.6); },
  // a car a few streets away
  *car(sr, r) { const N = Math.ceil(sr * 5.2), x = new Float32Array(N); for (let i = 0; i < N; i++) { const u = i / N - 0.5; x[i] = (r() * 2 - 1) * Math.pow(Math.cos(Math.PI * u), 2) * (0.25 + 0.75 * Math.exp(-u * u * 40)); if (!(i & 32767)) yield; } yield* svf(sr, x, (u) => 560 + 260 * Math.tanh((0.5 - u) * 9), 1.1, 'bp', false); return yield* peak([x], 0.6); },
  // three small far-off phrases, one after another in a buffer (see birdAt)
  *birds(sr, r) { const N = Math.ceil(sr * 3.6), x = new Float32Array(N), say = (at, d, f0, f1, wob, g) => { let ph = 0; const a = Math.floor(at * sr), n = Math.floor(d * sr); for (let i = 0; i < n; i++) { const u = i / n, f = lerp(f0, f1, smooth(u)) * (1 + wob * Math.sin(TAU * u * 3.5)); ph += (TAU * f) / sr; const e = Math.sin(Math.PI * u); x[a + i] += (Math.sin(ph) + 0.12 * Math.sin(2 * ph)) * e * e * g; } }; say(0.02, 0.1, 2500, 3100, 0, 0.7); say(0.17, 0.09, 2900, 2600, 0, 0.8); say(0.3, 0.24, 3200, 2350, 0.03, 1); yield; for (let k = 0; k < 6; k++) say(1.25 + k * 0.085, 0.055, 3050 - k * 60, 2700 - k * 60, 0, 0.5 + 0.08 * k); yield; say(2.45, 0.32, 2150, 2480, 0.012, 0.8); say(2.86, 0.4, 2480, 2050, 0.02, 0.9); return yield* peak([x], 0.5); },
  *ir(sr, r) { const N = Math.ceil(sr * 3.6), o = [new Float32Array(N), new Float32Array(N)], pre = Math.floor(sr * 0.018); for (const x of o) { let l = 0, h = 0; for (let j = 0; j < 9; j++) x[pre + Math.floor(sr * 0.075 * r())] += (r() - 0.5) * 1.1; for (let i = pre; i < N; i++) { const t = (i - pre) / sr, k = 0.62 * Math.exp(-t * 1.35) + 0.07; l += (r() * 2 - 1 - l) * k; h += (l - h) * 0.018; x[i] += (l - h) * Math.exp(-t / 0.58) * Math.min(1, 0.25 + t / 0.05) * (0.45 / Math.sqrt(k)); if (!(i & 16383)) yield; } for (let i = 0; i < 3000; i++) x[N - 1 - i] *= i / 3000; } return o; },
};

class Bank {
  constructor(ac, seed = 7) { this.ac = ac; this.b = Object.create(null); this.q = []; this.job = null; this.name = ''; this.seed = seed; }
  want(...names) { for (const n of names) if (!this.b[n] && this.name !== n) { const i = this.q.indexOf(n); if (i >= 0) this.q.splice(i, 1); this.q.unshift(n); } }
  get(n) { const b = this.b[n]; if (!b && this.name !== n && this.q[0] !== n) this.want(n); return b || null; }
  has(n) { return !!this.b[n]; }
  pump(ms) { // spend at most about ms on making materials; true when there is nothing left to do
    const t0 = performance.now();
    while (performance.now() - t0 < ms) {
      if (!this.job) { this.name = ''; let n; do { n = this.q.shift(); } while (n && this.b[n]); if (!n) return true; this.name = n; let h = this.seed; for (let i = 0; i < n.length; i++) h = h * 31 + n.charCodeAt(i); this.job = MAKE[n](this.ac.sampleRate, rngOf(h)); }
      const s = this.job.next();
      if (s.done) { const c = s.value, buf = this.ac.createBuffer(c.length, c[0].length, this.ac.sampleRate); c.forEach((x, i) => buf.getChannelData(i).set(x)); this.b[this.name] = buf; this.job = null; this.name = ''; }
    }
    return false;
  }
}

/* ================================================================== composition */
// five bed voices as midi notes (0 = silent). Neighbouring chords share notes, so one voice moves at a time.
const Open = [50, 57, 62, 64, 69], Dm7 = [50, 57, 62, 65, 72], Bb = [46, 58, 62, 65, 69], F9 = [53, 57, 64, 67, 72], Gm9 = [55, 58, 62, 65, 69], Sus = [45, 57, 62, 64, 69], D5 = [50, 57, 62, 0, 0], B5 = [46, 58, 62, 0, 0], Lyd = [46, 58, 62, 64, 69], C2 = [48, 55, 62, 64, 67], DmC = [48, 57, 62, 65, 69], Fa = [57, 60, 65, 69, 72], Em11 = [52, 55, 62, 67, 69], G9 = [55, 62, 66, 69, 71], Dm11 = [50, 57, 60, 65, 67], One = [0, 0, 0, 69, 0], Wait = [57, 62, 64, 67, 69], Dmaj = [50, 57, 62, 66, 76];
const FIG = [Lyd, Lyd, C2, C2, Dm7, Dm7, Gm9, Sus, D5]; // the receipts climb a step every second figure
// cut: bed filter Hz, pad: bed level, send: room size
const LOOK = {
  dunes: { cut: 1050, pad: 0.8, send: 0.3 }, 'ph-intro': { cut: 1200, pad: 0.8, send: 0.3 }, rods: { cut: 1900, pad: 0.62, send: 0.62 }, colonnade: { cut: 820, pad: 0.7, send: 0.85 }, planes: { cut: 1700, pad: 0.86, send: 0.6 }, blocks: { cut: 1100, pad: 0.72, send: 0.38 }, stairs: { cut: 900, pad: 0.5, send: 0.8 },
  numerals: { cut: 1500, pad: 0.66, send: 0.7 }, 'ph-field': { cut: 1500, pad: 0.85, send: 0.4 }, 'ph-now': { cut: 1250, pad: 0.8, send: 0.35 }, pond: { cut: 2500, pad: 0.92, send: 0.5 }, 'ph-off': { cut: 1000, pad: 0.75, send: 0.42 }, portrait: { cut: 1600, pad: 0.7, send: 0.6 }, dawn: { cut: 1000, pad: 0.85, send: 0.5 },
};
const NEED = { dunes: ['wind', 'sand', 'puff'], 'ph-intro': ['city', 'car', 'sand', 'knock', 'ping'], rods: ['ping', 'glass', 'water', 'bell'], colonnade: ['room', 'drop', 'fire', 'knock'], planes: ['wind', 'step', 'puff', 'bell'], blocks: ['thud', 'hum', 'room', 'knock'], stairs: ['step', 'glass', 'water', 'drop'], numerals: ['gong', 'metal', 'bell'], 'ph-field': ['sand', 'puff'], 'ph-now': ['city', 'car', 'sand', 'ping'], pond: ['water', 'plop', 'drop', 'ping'], 'ph-off': ['crickets', 'sand', 'puff'], portrait: ['bell'], dawn: ['birds', 'wind', 'bell', 'sand'] };
const PENTA = [62, 65, 67, 69, 72, 74, 77, 79, 81, 84, 86]; // D minor pentatonic for touches
const RODS = [65, 69, 72, 67, 76, 74, 79, 72, 81, 77, 84, 79, 86, 88, 84, 91];
const GONG = [-4, -2, 5, 0, -5, -7, -5, -12]; // each figure is struck on the root it opens
// the tune: A D E and then a question. It is asked in every chapter and answered once, at sunrise (F sharp).
const TUNE = [69, 74, 76, 72], TUNE_G = [69, 74, 76, 71], TUNE_END = [69, 74, 76, 78], CAP = 5;
const DOWN = [0, 2, 4, 5, 7, 9, 10]; // D minor, going down
const STAIR_S = [0.03, 0.12, 0.22, 0.38, 0.47, 0.55, 0.64, 0.75, 0.85], STAIR_K = [0, 28, 58, 91, 99, 112, 131, 158, 179];
const stairAt = (s) => { if (s <= 0.03) return 0; for (let i = 0; i < 8; i++) if (s < STAIR_S[i + 1]) return lerp(STAIR_K[i], STAIR_K[i + 1], (s - STAIR_S[i]) / (STAIR_S[i + 1] - STAIR_S[i])); return 179; };
const hump = (s, a, b) => { const x = remap(s, a, b); return x <= 0 || x >= 1 ? 0 : Math.sqrt(Math.sin(Math.PI * x)); };
const LAYERS = { // name: [material, base playback rate, optional filter type, Hz, Q]
  city: ['city', 1], sand: ['sand', 1, 'lowpass', 5200, 0.4], water: ['water', 1], fire: ['fire', 1, 'lowpass', 900, 0.5], room: ['room', 1], hum: ['hum', 1, 'lowpass', 1500, 0.5], metal: ['metal', 1, 'bandpass', 700, 0.6], crickets: ['crickets', 1, 'lowpass', 5200, 0.3], glassA: ['glass', 1], glassB: ['glass', 1.498],
};
const LN = Object.keys(LAYERS), SH = 4, SHSPAN = SH * 12;

export class Score {
  constructor(ac, { seed = 7, bank } = {}) {
    this.ac = ac; this.rnd = rngOf(seed + 99); this.bank = bank || new Bank(ac); this.t = -1; this.pool = []; this.dom = ''; this.tune = null; this.tuneI = 0; this.nodes = 0;
    const g = (v = 1) => { const n = ac.createGain(); n.gain.value = v; return n; };
    // mix goes dry to the bus and through the room; far things only exist inside the room
    this.mix = g(1); this.send = g(0.4); this.out = g(0); this.full = 0.3; // full: the working level, about -24 LUFS
    this.comp = ac.createDynamicsCompressor(); this.comp.threshold.value = -20; this.comp.knee.value = 14; this.comp.ratio.value = 3.2; this.comp.attack.value = 0.012; this.comp.release.value = 0.32;
    this.soft = ac.createWaveShaper(); { const n = 1025, c = new Float32Array(n), k = 0.6; for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1, a = Math.abs(x); c[i] = Math.sign(x) * (a < k ? a : k + (1 - k) * 0.8 * Math.tanh((a - k) / ((1 - k) * 0.8))); } this.soft.curve = c; }
    this.rev = this.far = ac.createConvolver();
    this.mix.connect(this.out); this.mix.connect(this.send); this.send.connect(this.rev); this.rev.connect(this.out);
    this.side = ac.createStereoPanner ? [-0.55, 0.55].map((v) => { const p = ac.createStereoPanner(); p.pan.value = v; p.connect(this.mix); return p; }) : [this.mix, this.mix]; this.out.connect(this.comp); this.comp.connect(this.soft); this.end = this.soft;
    // the bed
    this.padF = ac.createBiquadFilter(); this.padF.type = 'lowpass'; this.padF.frequency.value = 500; this.padF.Q.value = 0.3; this.padG = g(0); this.padF.connect(this.padG); this.padG.connect(this.mix);
    this.v = [0, 1, 2, 3, 4].map((i) => ({ i, src: null, g: null, m: 0, want: 0, st: 0, at: 0, p: this.rnd() * 9, last: -1 }));
    this.wind = null; this.lay = Object.create(null); this.shep = null; this.shepOff = 0; this.lv = Object.create(null); for (const n of LN) this.lv[n] = 0;
    this.T = { pad: 0, cut: 900, send: 0.4, wind: 0, windF: 500, whis: 0, sandF: 4000, fireF: 700, humF: 900, metalF: 600, shep: 0, shepP: 0 }; this.last = Object.create(null); this.seen = Object.create(null); this.tim = { drip: 1.2, car: 0.8, bird: 1.5, plink: 2, bell: 4, gust: 0, tune: 3.2 }; this.gust = 0; this.gustT = 0.4; this.mv = 0; this.pv = 0; this.lastCue = -1; this.dens = 0; this.memo = new Map(); this.shepPos = 0;
    this.bank.q = ['gong', 'crickets', 'birds', 'metal', 'hum', 'fire', 'room', 'knock', 'thud', 'step', 'drop', 'plop', 'city', 'car', 'water', 'glass', 'bell', 'ping', 'puff', 'sand']; this.bank.want('wind', 'ir', 'pad'); // pad first
  }
  // write a parameter only when it really moved: keeps the automation lists short on Safari
  to(param, v, tau, now, eps = 0.0015) { const o = this.memo.get(param); if (o !== undefined && Math.abs(v - o) <= eps * Math.max(1, Math.abs(o)) && !(v === 0 && o !== 0)) return; this.memo.set(param, v); param.setTargetAtTime(v, now, tau); }
  loop(name, rate, dest, gain = 0) { const ac = this.ac, s = ac.createBufferSource(), g = ac.createGain(); s.buffer = this.bank.b[name]; s.loop = true; s.playbackRate.value = rate; g.gain.value = gain; s.connect(g); g.connect(dest); s.start(0, this.rnd() * s.buffer.duration); this.nodes += 2; return { s, g }; }
  fade(v, tau = 0.5) { this.to(this.out.gain, v * this.full, tau, this.ac.currentTime, 0); }
  shot(name, { m = null, base = 293.66, rate = 1, gain = 0.3, pan = 0, far = 0, at = 0, off = 0, dur = 0 } = {}) {
    const b = this.bank.get(name); if (!b) return; const ac = this.ac, now = ac.currentTime, t = now + at, P = this.pool;
    if (P.length >= CAP) { const o = P.shift(); o.g.gain.setTargetAtTime(0, now, 0.035); try { o.s.stop(now + 0.22); } catch (e) { /* ending anyway */ } } // the oldest one gives way
    const s = ac.createBufferSource(), g = ac.createGain(), me = { s, g };
    s.buffer = b; s.playbackRate.value = m != null ? hz(m) / base : rate; g.gain.value = gain; s.connect(g); g.connect(far ? this.far : pan < -0.15 ? this.side[0] : pan > 0.15 ? this.side[1] : this.mix);
    P.push(me); this.nodes += 2; s.onended = () => { const i = P.indexOf(me); if (i >= 0) P.splice(i, 1); this.nodes -= 2; s.disconnect(); g.disconnect(); }; if (dur) s.start(t, off, dur); else s.start(t);
  }
  // a sound caused by scrolling: when the scroll runs, the hits thin out and soften instead of piling up
  cue(name, o) { const now = this.ac.currentTime; if (now - this.lastCue < 0.065) return; this.lastCue = now; this.dens += 1; o.gain /= 1 + 0.42 * (this.dens - 1); this.shot(name, o); }
  // integer events: how many marks were passed since the last look (0 on arrival, so entering is silent)
  mark(key, n) { const o = this.last[key]; this.last[key] = n; return o == null || o === n ? 0 : n - o; }

  chord(id, s, z) {
    switch (id) {
      case 'dunes': return s < 0.3 ? Open : Dm7; case 'ph-intro': return s < 0.66 ? Bb : C2; case 'rods': return F9; case 'colonnade': return Gm9; case 'planes': return s < 0.42 ? Lyd : G9; case 'blocks': return s > 0.62 ? DmC : Sus; case 'stairs': return s > 0.38 && s < 0.78 ? B5 : D5;
      case 'numerals': return FIG[clamp(Math.floor((z || 0) + 0.45), 0, 8)]; case 'ph-field': return s < 0.38 ? Fa : s < 0.72 ? Em11 : DmC; case 'ph-now': return s < 0.5 ? Bb : Gm9; case 'pond': return s < 0.03 ? Fa : G9; case 'ph-off': return Dm11; case 'portrait': return One; case 'dawn': return s < 0.55 ? Wait : Dmaj; default: return Dm7;
    }
  }
  // what one scene asks for at rail position s, weighted by how present it is
  scene(id, s, w, f, now, dt) {
    const T = this.T, L = LOOK[id], lv = this.lv, mv = this.mv, t = this.t; if (!L) return; const e = Math.sqrt(w), here = w > 0.5; let pad = L.pad, cut = L.cut, send = L.send;
    switch (id) {
      case 'dunes': T.wind += e * (0.5 + 0.55 * this.gust); T.windF += w * (340 + 380 * this.gust + 260 * mv + 260 * clamp(s)); cut += 500 * clamp(s); T.whis += e * (0.06 + 0.1 * clamp(s) + 0.4 * this.gust * this.gust + 0.3 * mv); lv.sand += e * (0.05 + 0.16 * this.gust + 0.4 * this.pv + 0.18 * mv); T.sandF += w * 3600; break;
      case 'ph-intro': cut += 600 * clamp(s); lv.city += e * (0.5 - 0.14 * clamp(s)); lv.sand += e * (hump(s, -1, 0.05) + hump(s, 0.36, 0.62)) * (0.12 + 0.5 * mv) + e * 0.2 * this.pv; T.sandF += w * 4200; T.wind += e * 0.12; T.windF += w * 420; if (here && (this.tim.car -= dt) < 0) { this.tim.car = 3.4 + 5 * this.rnd(); this.car(0.3 + 0.2 * this.rnd()); } if (here) { // the sign: bolts while the plates land, then one small bell per row of bulbs
        const b = this.mark('sgB', Math.floor(remap(s, 0.43, 0.7) * 26)); if (b > 0) this.cue('knock', { rate: 1.2 + 0.7 * this.rnd(), gain: 0.3, pan: remap(s, 0.43, 0.7) * 1.2 - 0.6 + 0.2 * this.rnd() });
        const l = this.mark('sgL', Math.floor(remap(s, 0.56, 0.78) * 16)); if (l > 0) this.cue('ping', { m: [58, 62, 65, 70, 74, 77, 82][this.last.sgL % 7], base: 587.33, gain: 0.16, pan: remap(s, 0.56, 0.78) * 1.2 - 0.6 }); } break;
      case 'rods': { const u = smooth(remap(s, 0.05, 0.7)); lv.glassA += e * (0.05 + 0.24 * u); lv.glassB += e * 0.2 * smooth(remap(u, 0.25, 1)); lv.water += e * 0.22; T.wind += e * 0.07; T.windF += w * 500; cut += 1500 * u; pad += 0.16 * u; if (here) { const d = this.mark('rods', Math.floor(u * 22)); if (d) { const i = this.last.rods, n = this.dens < 1.5 ? Math.min(3, Math.abs(d)) : 1; for (let j = 0; j < n; j++) this[j ? 'shot' : 'cue']('ping', { m: RODS[(i + j * 3) % 16], base: 587.33, gain: 0.19 + 0.07 * this.rnd(), pan: this.rnd() * 1.4 - 0.7, at: j * 0.09 + this.rnd() * 0.03, far: j > 0 }); if (d > 0 && i % 5 === 0) this.shot('bell', { m: RODS[i % 16] - 12, gain: 0.1, far: 1 }); } } break; }
      case 'colonnade': { const b = remap(s, 0.06, 0.66), fire = smooth(b), gone = 1 - 0.55 * smooth(remap(s, 1.1, 1.8)); lv.room += e * (0.42 - 0.12 * fire); lv.fire += e * (0.02 + 0.62 * fire * fire) * gone; T.fireF += w * (380 + 1500 * fire); T.wind += e * 0.08; T.windF += w * 300; cut += 900 * fire; pad += 0.18 * fire; if (here) { if ((this.tim.drip -= dt) < 0) { this.tim.drip = 0.9 + 2.6 * this.rnd(); this.shot('drop', { rate: 0.8 + 0.5 * this.rnd(), gain: 0.34 + 0.3 * this.rnd(), pan: this.rnd() * 1.6 - 0.8, far: 1 }); } const d = this.mark('col', b > 0.02 ? 1 + Math.floor(b * 4) : 0); if (d > 0) this.shot('bell', { m: [50, 50, 57, 62, 65, 69][this.last.col], gain: 0.17, far: 1 }); } break; }
      case 'planes': { const fly = smooth(remap(s, 0.3, 0.6)); T.wind += e * (0.22 + 0.42 * fly + 0.3 * this.gust * fly + 0.2 * mv); T.windF += w * (480 + 420 * fly + 260 * mv); T.whis += e * (0.03 + 0.1 * fly); cut += 1200 * fly; pad += 0.1 * fly; if (here) { const d = this.mark('flap', s < 0.46 ? Math.floor(clamp(s + 0.4, 0, 0.86) * 52) : 45); if (d) { const n = this.dens < 1.5 ? 3 : 1; for (let j = 0; j < n; j++) this[j ? 'shot' : 'cue']('step', { rate: 1.9 + 0.7 * this.rnd(), gain: 0.1 + 0.06 * this.rnd(), pan: this.rnd() * 1.2 - 0.6, at: j * 0.035 + this.rnd() * 0.02 }); } if (this.mark('off', s > 0.36 ? 1 : 0) > 0) { this.shot('puff', { rate: 0.8, gain: 0.5 }); this.shot('bell', { m: 74, gain: 0.12, far: 1 }); } } break; }
      case 'blocks': { const k = clamp((s - 0.09) / 0.585) * 100, up = hump(s, 0.02, 0.74), on = smooth(remap(s, 0.08, 0.7)); lv.room += e * (0.18 + (0.25 + 0.5 * mv) * up); lv.hum += e * (0.03 + 0.24 * on); T.humF += w * (420 + 1100 * on); T.wind += e * 0.1; T.windF += w * 420; cut += 700 * on; pad += 0.12 * on; if (here) { const d = this.mark('blk', Math.floor(k / 4)); if (d) { const n = this.dens < 1.5 ? Math.min(3, Math.abs(d)) : 1; for (let j = 0; j < n; j++) this[j ? 'shot' : 'cue']('thud', { rate: 0.78 + 0.55 * this.rnd(), gain: 0.34 + 0.16 * this.rnd(), pan: this.rnd() * 1.5 - 0.75, at: j * 0.11 + this.rnd() * 0.05 }); } } break; }
      case 'stairs': { const k = stairAt(s), wet = smooth(remap(s, 0.8, 1.05)); T.shep += e * 0.75 * (1 - 0.45 * wet); const o = Math.floor(k / 6), oc = Math.floor(o / 7); this.shepPos = oc * 12 + DOWN[o - oc * 7] + clamp(s < 0 ? s * 3 : 0, -3, 0) + 5 * smooth(remap(s, 1, 2)); lv.room += e * 0.24; lv.water += e * 0.5 * wet; T.wind += e * (0.12 + 0.2 * mv); T.windF += w * 460; if (here) { const d = this.mark('stp', Math.floor(k / 5)); if (d && now - this.lastCue > 0.14) this.cue('step', { rate: 0.86 + 0.3 * this.rnd(), gain: 0.26 + 0.1 * this.rnd(), pan: (this.last.stp & 1 ? 0.24 : -0.24) }); if (this.mark('pool', s > 0.98 ? 1 : 0) > 0) this.shot('plop', { rate: 0.7, gain: 0.5 }); } break; }
      case 'numerals': { const P = f.z != null ? f.z : clamp(s) * 7, fr = P - Math.floor(P), near = Math.exp(-Math.pow((fr - 0.55) / 0.2, 2)) * (P > 0.05 && P < 8 ? 1 : 0); lv.metal += e * (0.3 + 0.55 * near); T.metalF += w * (420 + 1500 * near); lv.water += e * 0.12; T.wind += e * (0.1 + 0.3 * near * (0.3 + mv)); T.windF += w * (420 + 700 * near); cut += 900 * near; if (here) { const d = this.mark('num', Math.floor(P + 0.47)); if (d) this.cue('gong', { rate: Math.pow(2, GONG[clamp(this.last.num - (d > 0 ? 1 : 0), 0, 7)] / 12), gain: 0.62, pan: 0 }); } break; }
      case 'ph-field': { const as = hump(s, -1, 0.06) + 0.9 * hump(s, 0.05, 0.3) + 0.9 * hump(s, 0.28, 0.5) + hump(s, 0.45, 0.68) + 0.7 * smooth(remap(s, 0.62, 0.84)) * (1 - smooth(remap(s, 1.2, 1.9))); lv.sand += e * (Math.min(1, as) * (0.17 + 0.55 * mv) + 0.2 * this.pv); T.sandF += w * (3200 + 1800 * mv); lv.room += e * 0.22; T.wind += e * (0.14 + 0.2 * smooth(remap(s, 0.62, 0.84))); T.windF += w * 520; cut += 700 * smooth(remap(s, 0.6, 0.85)); break; }
      case 'ph-now': cut += 500 * clamp(s); lv.city += e * 0.32; lv.hum += e * 0.045; T.humF += w * 900; lv.sand += e * (hump(s, -1, 0.05) + hump(s, 0.96, 1.8)) * (0.12 + 0.5 * mv) + e * 0.2 * this.pv; T.sandF += w * 4200; T.wind += e * 0.1; T.windF += w * 380; if (here && (this.tim.car -= dt) < 0) { this.tim.car = 6 + 7 * this.rnd(); this.car(0.2); } break;
      case 'pond': { const open = smooth(remap(s, 0.02, 0.42)); lv.water += e * (0.16 + 0.4 * open); cut = 1000 + 2300 * open; pad = 0.6 + 0.36 * open; lv.glassA += e * 0.07 * open; T.wind += e * 0.1; T.windF += w * 640; if (here) { if ((this.tim.plink -= dt) < 0) { this.tim.plink = 1.6 + 3 * this.rnd(); this.shot('drop', { rate: 0.7 + 0.5 * this.rnd(), gain: 0.2, pan: this.rnd() * 1.4 - 0.7, far: this.rnd() < 0.6 }); } if (this.mark('lift', s > 0.05 ? 1 : 0) > 0) { this.shot('ping', { m: 71, base: 587.33, gain: 0.14, pan: -0.3 }); this.shot('ping', { m: 78, base: 587.33, gain: 0.1, pan: 0.35, at: 0.16 }); } } break; }
      case 'ph-off': lv.crickets += e * 0.085; lv.sand += e * (hump(s, -1, 0.02) + hump(s, 0.3, 0.68) + hump(s, 0.96, 1.7)) * (0.13 + 0.5 * mv) + e * 0.2 * this.pv; T.sandF += w * 3400; lv.water += e * 0.14; T.wind += e * (0.2 + 0.12 * this.gust); T.windF += w * 430; break;
      case 'portrait': T.wind += e * 0.05; T.windF += w * 380; if (here && (this.tim.bell -= dt) < 0) { this.tim.bell = 9 + 4 * this.rnd(); this.shot('bell', { m: 69, gain: 0.05, far: 1 }); } break;
      case 'dawn': { const sun = smooth(remap(s, 0.42, 0.64)), pre = smooth(remap(s, 0.05, 0.5)); T.wind += e * (0.34 - 0.16 * sun + 0.18 * this.gust); T.windF += w * (360 + 260 * sun + 200 * mv); T.whis += e * 0.05; lv.sand += e * (0.03 + 0.25 * this.pv + 0.1 * mv); T.sandF += w * 3600; lv.glassB += e * 0.07 * sun; cut = 780 + 520 * pre + 2200 * sun; pad = 0.62 + 0.12 * pre + 0.3 * sun; if (here) { if (s > 0.16 && (this.tim.bird -= dt) < 0) { this.tim.bird = 2.2 + 4.2 * this.rnd() - 1.2 * sun; const k = Math.floor(this.rnd() * 3); this.shot('birds', { rate: 0.86 + 0.24 * this.rnd(), gain: 0.09 + 0.07 * sun, pan: this.rnd() * 1.8 - 0.9, far: 1, off: [0, 1.22, 2.42][k], dur: [0.6, 0.62, 0.95][k] }); } if (this.mark('sun', s >= 0.55 ? 1 : 0) > 0) { this.shot('bell', { m: 50, gain: 0.3 }); this.tune = TUNE_END; this.tuneI = 0; this.tim.tune = 0.35; } } break; }
    }
    T.pad += e * pad; T.cut += w * cut; T.send += w * send;
  }
  car(gain) { const a = this.rnd() < 0.5 ? -1 : 1; this.shot('car', { rate: 0.82 + 0.4 * this.rnd(), gain, pan: a * (0.2 + 0.5 * this.rnd()) }); }

  // f: { a, sa, b, sb, k, z, vel, pv, on, down }  the whole state of the ride. Call about 20 times a second.
  tick(f) {
    const ac = this.ac, now = ac.currentTime, dt = this.t < 0 ? 0.05 : clamp(now - this.t, 0, 0.25), T = this.T, lv = this.lv; if (dt === 0 && this.t >= 0) return; this.t = now; const B = this.bank;
    // movement: quick to rise, slow to settle, like air
    const m = clamp(Math.abs(f.vel) / 1800), p = clamp(f.pv * (f.on || 0)); this.mv += (m - this.mv) * (1 - Math.exp(-dt / (m > this.mv ? 0.12 : 0.7))); this.pv += (p - this.pv) * (1 - Math.exp(-dt / (p > this.pv ? 0.1 : 0.6)));
    if ((this.dens *= Math.exp(-dt / 0.8), this.tim.gust -= dt) < 0) { this.tim.gust = 1.6 + 3.8 * this.rnd(); this.gustT = this.rnd() < 0.35 ? 0.75 + 0.25 * this.rnd() : 0.1 + 0.4 * this.rnd(); } this.gust += (clamp(this.gustT + 0.6 * this.mv + 0.5 * this.pv) - this.gust) * (1 - Math.exp(-dt / 0.9));
    T.pad = T.cut = T.send = T.wind = T.windF = T.whis = T.sandF = T.fireF = T.humF = T.metalF = T.shep = 0; for (let i = 0; i < LN.length; i++) lv[LN[i]] = 0;
    const k = f.b ? clamp(f.k) : 0, dom = k > 0.5 ? f.b : f.a, ds = k > 0.5 ? f.sb : f.sa; if (dom !== this.dom) { this.dom = dom; const n = NEED[dom]; if (n) B.want(...n); for (const q in this.last) this.last[q] = null; this.tim.car = Math.min(this.tim.car, 0.8); this.tim.bell = 2.5; if (this.tune && dom !== 'dawn') { this.tune = null; this.tim.tune = 2.5 + 2 * this.rnd(); } }
    if (k < 0.999) this.scene(f.a, f.sa, 1 - k, f, now, dt); if (k > 0.001) this.scene(f.b, f.sb, k, f, now, dt);
    if (B.b.ir && !this.rev.buffer) this.rev.buffer = B.b.ir;

    /* bed: when the harmony moves each voice breathes out, changes note in the silence and breathes in, never all at once */
    const ch = this.chord(dom, ds, f.z);
    if (B.b.pad) {
      for (let i = 0; i < 5; i++) {
        const v = this.v[i], want = ch[i]; if (!v.s) { const l = this.loop('pad', 1, this.padF); v.s = l.s; v.g = l.g; v.m = want; v.want = want; if (want) v.s.playbackRate.value = hz(want) / 220; v.st = 0; }
        if (want !== v.want) { v.want = want; if (v.st !== 1) v.at = now + 0.05 + 0.24 * ((i * 3) % 5); }
        if (v.st === 0 && v.want !== v.m && now >= v.at) { v.st = 1; v.sw = now + 0.62; }
        if (v.st === 1 && now >= v.sw) { v.st = 0; v.m = v.want; if (v.m) v.s.playbackRate.setValueAtTime(hz(v.m) / 220, now); v.at = now; }
        const br = 0.78 + 0.22 * Math.sin(now * (0.19 + 0.043 * i) + v.p) + 0.08 * Math.sin(now * (0.61 + 0.07 * i) + v.p * 2), g = v.st === 1 || !v.m ? 0 : [0.42, 0.36, 0.33, 0.27, 0.2][i] * br * (ch === One ? 2.3 : 1); this.to(v.g.gain, g, v.st === 1 ? 0.13 : 0.55, now, 0.004);
      }
      this.to(this.padF.frequency, clamp(T.cut * (1 + 0.55 * this.mv + 0.2 * (f.on || 0)), 200, 6000), 0.25, now, 0.01); this.to(this.padG.gain, T.pad, 0.35, now);
    }
    this.to(this.send.gain, T.send, 0.4, now, 0.004);
    /* the tune, far away and seldom, one note at a time */
    if (dom !== 'portrait' && B.b.bell && (this.tim.tune -= dt) < 0) {
      if (!this.tune) { this.tune = ch === G9 ? TUNE_G : ch === Dmaj ? TUNE_END : TUNE; this.tuneI = 0; }
      const end = this.tune === TUNE_END, i = this.tuneI++; this.shot('bell', { m: this.tune[i], gain: (end ? 0.3 : 0.45) * (i === 3 ? 1.15 : 1), far: end ? 0 : 1 });
      if (this.tuneI > 3 || (!end && i > 0 && this.rnd() < 0.16)) { this.tune = null; this.tim.tune = 9 + 7 * this.rnd(); } else this.tim.tune = [0.86, 0.6, 1.15][i];
    }

    /* wind is always there, however thin: it is what movement sounds like */
    if (B.b.wind) {
      if (!this.wind) { const s = ac.createBufferSource(); s.buffer = B.b.wind; s.loop = true; const mk = (fq, q) => { const b = ac.createBiquadFilter(), g = ac.createGain(); b.type = 'bandpass'; b.frequency.value = fq; b.Q.value = q; g.gain.value = 0; s.connect(b); b.connect(g); g.connect(this.mix); return { b, g }; }; this.wind = { lo: mk(400, 0.9), hi: mk(900, 6) }; s.start(0, this.rnd() * 4); this.nodes += 5; }
      const W = this.wind, sway = Math.sin(now * 0.37) * 0.5 + Math.sin(now * 0.83 + 2) * 0.3 + Math.sin(now * 1.71 + 4) * 0.2, F = Math.max(180, T.windF) * (1 + 0.16 * sway) + 520 * this.mv; this.to(W.lo.b.frequency, F, 0.3, now, 0.008); this.to(W.lo.g.gain, (T.wind + 0.42 * this.mv + 0.1 * this.pv) * 0.95, 0.22, now, 0.004); this.to(W.hi.b.frequency, F * 2.05 * (1 + 0.1 * sway), 0.35, now, 0.008); this.to(W.hi.g.gain, (T.whis + 0.2 * this.mv) * 0.9 * (0.75 + 0.25 * sway), 0.3, now, 0.004);
    }
    /* textures come and go with their scenes */
    for (let i = 0; i < LN.length; i++) {
      const n = LN[i], v = lv[n]; let l = this.lay[n];
      if (!l) { if (v < 0.004 || !B.get(LAYERS[n][0])) continue; const d = LAYERS[n]; l = this.lay[n] = { s: null, g: null, b: null, off: 0 }; let dest = this.mix; if (d[2]) { l.b = ac.createBiquadFilter(); l.b.type = d[2]; l.b.frequency.value = d[3]; l.b.Q.value = d[4]; l.b.connect(this.mix); dest = l.b; this.nodes++; } const x = this.loop(d[0], d[1], dest); l.s = x.s; l.g = x.g; }
      this.to(l.g.gain, v, 0.24, now, 0.004); if (l.b) { const F = n === 'sand' ? T.sandF : n === 'fire' ? T.fireF : n === 'hum' ? T.humF : n === 'metal' ? T.metalF : 0; if (F > 60) this.to(l.b.frequency, F, 0.25, now, 0.01); }
      if (v < 0.002) { if ((l.off += dt) > 1.4) { this.drop(l); this.lay[n] = null; } } else l.off = 0;
    }
    /* the endless stair: octaves that always go down and never arrive */
    if (T.shep > 0.004 && B.get('glass')) {
      if (!this.shep) { this.shep = []; for (let j = 0; j < SH; j++) { const l = this.loop('glass', 1, this.mix); l.x = -1; this.shep.push(l); } } this.shepOff = 0;
    }
    if (this.shep) {
      for (let j = 0; j < SH; j++) { const l = this.shep[j], x = (((j * 12 + 2 - this.shepPos) % SHSPAN) + SHSPAN) % SHSPAN, r = hz(48 + x) / 440, e = Math.sin((Math.PI * x) / SHSPAN); if (l.x < 0 || Math.abs(x - l.x) > 20) { l.s.playbackRate.setValueAtTime(r, now); this.memo.set(l.s.playbackRate, r); } else this.to(l.s.playbackRate, r, 0.16, now, 0.0004); l.x = x; this.to(l.g.gain, T.shep * 0.34 * e * e * (x > 36 ? 0.6 : 1), 0.2, now, 0.003); }
      if (T.shep < 0.002 && (this.shepOff += dt) > 1.4) { this.shep.forEach((l) => this.drop(l)); this.shep = null; }
    }
  }
  drop(l) { try { l.s.stop(); } catch (e) { /* already */ } l.s.disconnect(); l.g.disconnect(); this.memo.delete(l.g.gain); this.memo.delete(l.s.playbackRate); this.nodes -= 2; if (l.b) { l.b.disconnect(); this.memo.delete(l.b.frequency); this.nodes--; } }

  // a touch on the world: x, y from -1 to 1
  tap(id, x = 0, y = 0) {
    const r = this.rnd, pan = x * 0.7, note = PENTA[clamp(Math.floor((x * 0.5 + 0.5) * 6 + (y * 0.5 + 0.5) * 5), 0, 10)];
    switch (id) {
      case 'rods': this.shot('ping', { m: note + 12 > 88 ? note : note + 12, base: 587.33, gain: 0.36, pan }); this.shot('ping', { m: note, base: 587.33, gain: 0.12, pan: -pan, at: 0.22, far: 1 }); break;
      case 'colonnade': this.shot('knock', { rate: 0.8 + 0.25 * r(), gain: 0.8, pan }); this.shot('drop', { rate: 0.9 + 0.3 * r(), gain: 0.4, pan: -pan, at: 0.34, far: 1 }); break;
      case 'planes': this.shot('puff', { rate: 0.9 + 0.3 * r(), gain: 0.55, pan }); this.shot('ping', { m: note + 12 > 88 ? note : note + 12, base: 587.33, gain: 0.14, pan, at: 0.06 }); break;
      case 'blocks': this.shot('knock', { rate: 0.62 + 0.3 * r(), gain: 0.42, pan }); this.shot('thud', { rate: 0.8 + 0.3 * r(), gain: 0.5, pan, at: 0.16 }); break;
      case 'stairs': this.shot('knock', { rate: 1.05 + 0.3 * r(), gain: 0.36, pan }); this.shot('ping', { m: note, base: 587.33, gain: 0.16, pan, at: 0.05 }); break;
      case 'numerals': this.shot('bell', { m: note, gain: 0.42, pan }); break;
      case 'pond': this.shot('plop', { rate: 0.85 + 0.4 * r(), gain: 0.5, pan }); this.shot('ping', { m: [67, 71, 74, 78, 79, 83][clamp(Math.floor((x * 0.5 + 0.5) * 6), 0, 5)], base: 587.33, gain: 0.12, pan, at: 0.08 }); break;
      case 'ph-now': this.shot('puff', { gain: 0.5, pan }); this.shot('ping', { m: note, base: 587.33, gain: 0.2, pan }); break;
      case 'ph-hello': case 'portrait': this.shot('bell', { m: 69, gain: 0.26, pan }); break;
      case 'dawn': this.shot('puff', { rate: 0.9, gain: 0.34, pan }); this.shot('bell', { m: [62, 66, 69, 74, 76, 78][clamp(Math.floor((x * 0.5 + 0.5) * 6), 0, 5)], gain: 0.16, pan }); break;
      default: this.shot('puff', { rate: 0.8 + 0.4 * r(), gain: 0.66, pan }); this.shot('bell', { m: note - 12, gain: 0.1, pan, far: 1 });
    }
  }
}

/* ================================================================== the page */
const KEY = 'laksh-sound';
const recall = () => { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } };
const store = (v) => { try { localStorage.setItem(KEY, v ? '1' : '0'); } catch (e) { /* private mode */ } };
const MAP = { hero: 'dunes', intro: 'ph-intro', mocklytics: 'rods', 'column-seven': 'colonnade', tier: 'planes', absolute: 'blocks', hisaab: 'stairs', receipts: 'numerals', field: 'ph-field', now: 'ph-now', beyond: 'pond', 'off-duty': 'ph-off', portrait: 'portrait', contact: 'dawn' };

export function initSound(site) {
  const AC = window.AudioContext || window.webkitAudioContext, nav = document.querySelector('.nav'); if (!AC || !nav || nav.querySelector('.nav-sound')) return null;
  const S = site.S, btn = document.createElement('button'); btn.type = 'button'; btn.className = 'nav-sound'; btn.setAttribute('aria-pressed', 'false'); btn.innerHTML = '<span>Sound</span><i class="ns-lv" aria-hidden="true"><b></b><b></b><b></b></i>';
  const before = nav.querySelector('.nav-main') || nav.querySelector('.nav-menu'); nav.insertBefore(btn, before);
  const bars = [...btn.querySelectorAll('b')], SCALE = Array.from({ length: 25 }, (_, i) => `scaleY(${(0.14 + (0.86 * i) / 24).toFixed(3)})`), shown = [-1, -1, -1], REST = [0.22, 0.52, 0.12], lvl = [0, 0, 0];
  const touch = matchMedia('(pointer: coarse)').matches; // a phone or a tablet: sound starts only from the button there, because it now plays with the silent switch on, and nobody should be surprised by it in a quiet room
  let ac = null, score = null, an = null, bins = null, on = false, armed = !touch && recall(), loop = 0, stopT = 0, film = false, warm = false, busy = true;
  const f = { a: 'dunes', sa: 0, b: null, sb: 0, k: 0, z: null, vel: 0, pv: 0, on: 0, down: false };

  const bar = (i, v) => { const n = Math.round(clamp(v) * 24); if (n !== shown[i]) { shown[i] = n; bars[i].style.transform = SCALE[n]; } };
  const still = () => { for (let i = 0; i < 3; i++) { lvl[i] = 0; bar(i, REST[i]); } };
  const quiet = () => !!S.overlay || film; // a dialog or a film with its own sound has the floor
  const read = () => {
    const st = S.st, w = site.w3 && site.w3.w, p = w && w.ptr; if (!st) return;
    if (st.kind === 'trans') { f.a = MAP[st.from.id] || 'portrait'; f.sa = st.sa; f.b = MAP[st.to.id] || 'portrait'; f.sb = st.sb; f.k = smooth(remap(st.t, 0.15, 0.85)); f.z = f.b === 'numerals' ? st.zoomTo : f.a === 'numerals' ? st.zoomFrom : null; } else { f.a = MAP[st.sec.id] || 'portrait'; f.sa = st.u; f.b = null; f.k = 0; f.z = st.zoom; }
    if (f.z === undefined) f.z = null; f.vel = S.jump ? 0 : S.vel || 0; if (p) { f.pv = Math.min(1, Math.hypot(p.vx, p.vy) * 0.42); f.on = p.on; f.down = p.down; }
  };
  const meter = () => { an.getByteFrequencyData(bins); let lo = 0, mi = 0, hi = 0; for (let i = 1; i < 4; i++) lo += bins[i]; for (let i = 4; i < 10; i++) mi += bins[i]; for (let i = 10; i < 34; i++) hi += bins[i]; lo = clamp((lo / 3 - 95) / 110); mi = clamp((mi / 6 - 75) / 110); hi = clamp((hi / 24 - 40) / 100); lvl[0] += (mi - lvl[0]) * 0.45; lvl[1] += (lo - lvl[1]) * 0.45; lvl[2] += (hi - lvl[2]) * 0.45; bar(0, lvl[0]); bar(1, lvl[1]); bar(2, lvl[2]); };
  let hush = 0, prev = 0;
  const step = () => {
    if (!on || !ac) return; const pn = performance.now(), gap = pn - prev; prev = pn; if (busy) busy = !score.bank.pump(!warm ? 14 : clamp(gap * 0.12, 4, 12)); else if (score.bank.q.length) busy = true; if (!warm && score.bank.has('pad')) { warm = true; score.fade(1, 1.1); }
    const q = quiet(); if (q && !hush) { hush = 1; score.fade(0, 0.22); clearTimeout(stopT); stopT = setTimeout(() => { if (hush && ac.state === 'running') ac.suspend().catch(() => {}); }, 1300); still(); } else if (!q && hush) { hush = 0; clearTimeout(stopT); wake(); score.fade(1, 0.5); }
    if (ac.state !== 'running') { if (!q) still(); return; } if (q) return; read(); score.tick(f); meter();
  };
  const run = (v) => { clearInterval(loop); loop = v ? setInterval(step, 50) : 0; };
  const wake = () => { if (ac && ac.state !== 'running' && ac.state !== 'closed') { const p = ac.resume(); if (p && p.catch) p.catch(() => {}); } };
  const session = (t) => { try { if (navigator.audioSession) navigator.audioSession.type = t; } catch (e) { /* older Safari */ } };

  // iPhone and iPad: web audio counts as a ringer sound, so the silent switch mutes it. Pressing "Sound" means wanting to hear it: the page asks to be treated like a
  // music player ('playback'), and for browsers without that API a silent <audio> loop, played inside the same tap, moves the page to the media channel
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1); let mute = null;
  const channel = (v) => {
    session(v ? 'playback' : 'auto'); if (!ios) return;
    if (v && !mute) { const n = 4000, b = new Uint8Array(44 + n).fill(128), d = new DataView(b.buffer), w = (o, s) => { for (let i = 0; i < s.length; i++) b[o + i] = s.charCodeAt(i); }; w(0, 'RIFF'); d.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, 8000, true); d.setUint32(28, 8000, true); d.setUint16(32, 1, true); d.setUint16(34, 8, true); w(36, 'data'); d.setUint32(40, n, true);
      mute = document.createElement('audio'); mute.loop = true; mute.preload = 'auto'; mute.setAttribute('playsinline', ''); mute.setAttribute('x-webkit-airplay', 'deny'); mute.disableRemotePlayback = true; mute.src = URL.createObjectURL(new Blob([b], { type: 'audio/wav' })); }
    if (v) { const p = mute.play(); if (p && p.catch) p.catch(() => {}); } else if (mute) mute.pause();
  };
  // the answer to the tap itself: two struck notes, there at once, while the score is still being made
  const chime = () => { const t = ac.currentTime + 0.03; [[587.33, 0, 0.16], [880, 0.11, 0.12], [1174.66, 0.2, 0.05]].forEach(([fq, d, g]) => { const o = ac.createOscillator(), e = ac.createGain(); o.type = 'sine'; o.frequency.value = fq; e.gain.setValueAtTime(0, t + d); e.gain.linearRampToValueAtTime(g, t + d + 0.012); e.gain.exponentialRampToValueAtTime(0.0004, t + d + 1.5); o.connect(e); e.connect(ac.destination); e.connect(an); o.start(t + d); o.stop(t + d + 1.6); }); };

  function start() { // always inside a gesture
    armed = false; on = true; clearTimeout(stopT); hush = 0; channel(true);
    if (!ac) {
      try { ac = new AC({ latencyHint: 'balanced' }); } catch (e) { ac = new AC(); }
      const b = ac.createBufferSource(); b.buffer = ac.createBuffer(1, 1, ac.sampleRate); b.connect(ac.destination); b.start(0); // opens the output on older iOS
      score = new Score(ac, { seed: (Math.random() * 1e6) | 0 }); an = ac.createAnalyser(); an.fftSize = 256; an.smoothingTimeConstant = 0.55; an.minDecibels = -95; an.maxDecibels = -25; bins = new Uint8Array(an.frequencyBinCount); if (touch) score.full = 0.55; score.end.connect(ac.destination); score.end.connect(an); // a phone's speaker is small and the street is loud
      ac.onstatechange = () => { if (on && ac.state !== 'running') still(); };
    }
    wake(); chime(); if (warm) score.fade(1, 0.5); btn.setAttribute('aria-pressed', 'true'); btn.classList.add('is-on'); run(true); step();
  }
  function stop() { on = false; armed = false; btn.setAttribute('aria-pressed', 'false'); btn.classList.remove('is-on'); still(); run(false); if (!ac) return; score.fade(0, 0.14); clearTimeout(stopT); stopT = setTimeout(() => { if (!on) { ac.suspend().catch(() => {}); channel(false); } }, 800); }
  btn.addEventListener('click', () => { if (on && ac && ac.state !== 'running' && !quiet()) { channel(true); wake(); return; } if (on) stop(); else start(); store(on); });

  // a returning visitor who left it on gets it back at their first touch; any touch also revives a context
  // that a phone call or the lock screen interrupted
  const gesture = (e) => { if (document.hidden || (e.target && e.target.closest && e.target.closest('.nav-sound'))) return; if (armed && !on) { start(); } else if (on && ac && (ac.state !== 'running' || (mute && mute.paused)) && !quiet()) { channel(true); wake(); } };
  for (const t of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(t, gesture, { passive: true, capture: true });
  document.addEventListener('visibilitychange', () => { if (!on || !ac) return; clearTimeout(stopT); if (document.hidden) { run(false); if (mute) mute.pause(); score.fade(0, 0.03); stopT = setTimeout(() => { if (document.hidden) ac.suspend().catch(() => {}); }, 140); still(); } else { hush = quiet() ? 1 : 0; if (!hush) { channel(true); wake(); score.fade(1, 0.6); } run(true); } });
  const films = () => { film = [...document.querySelectorAll('video')].some((v) => !v.paused && !v.ended && !v.muted && v.volume > 0); }; for (const t of ['play', 'pause', 'ended', 'volumechange']) document.addEventListener(t, films, true);
  addEventListener('w3:tap', (e) => { if (!on || !ac || ac.state !== 'running' || quiet()) return; const d = e.detail || {}; score.tap(d.scene || f.a, clamp(d.x || 0, -1, 1), clamp(d.y || 0, -1, 1)); });
  still();
  return { get level() { if (!an) return 0; const b = new Float32Array(an.fftSize); an.getFloatTimeDomainData(b); return Math.max(...b.map(Math.abs)); }, get mute() { return mute; }, get on() { return on; }, get context() { return ac; }, get score() { return score; }, start, stop, button: btn };
}
