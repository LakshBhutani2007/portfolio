// grains-stub.js : same surface as grains.js, draws nothing, records calls.
// Used when grains.js is missing or fails to import, so the DOM layer and the
// scroll choreography can be tested on their own. window.__grainsCalls keeps the
// last 400 calls; set window.__grainsLog = true to also print them.

export async function createGrains({ canvas, count = 131072, reducedMotion = false } = {}) {
  const calls = (window.__grainsCalls = []);
  const settled = new Set();
  const record = (name) => (...args) => {
    calls.push([name, ...args]);
    if (calls.length > 400) calls.shift();
    if (window.__grainsLog) console.debug('[grains-stub]', name, ...args);
  };
  const emit = (what) => settled.forEach((cb) => { try { cb(what); } catch (e) { /* ignore */ } });
  let loader = 0;
  let gravity = false;

  const api = {
    isStub: true,
    tier: 'stub',
    count,
    reducedMotion,
    blend: record('blend'),
    goTo(name, opts = {}) {
      record('goTo')(name, opts);
      const d = opts.duration == null ? 1800 : opts.duration > 20 ? opts.duration : opts.duration * 1000;
      return new Promise((res) => setTimeout(res, d));
    },
    setPhase: record('setPhase'),
    setPointer: record('setPointer'),
    shock: record('shock'),
    setScrollVelocity: () => {},
    setGravity(on) {
      record('setGravity')(on);
      if (on && !gravity) { gravity = true; setTimeout(() => emit('pile'), 1600); }
      if (!on) gravity = false;
    },
    rebuild() {
      record('rebuild')();
      gravity = false;
      return new Promise((res) => setTimeout(() => { emit('rebuilt'); res(); }, 2200));
    },
    onSettled(cb) { settled.add(cb); return () => settled.delete(cb); },
    setCamera: record('setCamera'),
    setLight: record('setLight'),
    setAscii: record('setAscii'),
    setLens: record('setLens'),
    setQuietRects: record('setQuietRects'),
    setAnchor: record('setAnchor'),
    setLoaderProgress(p) {
      record('setLoaderProgress')(p);
      if (p >= 1 && loader < 1) setTimeout(() => emit('loaded'), 500);
      loader = p;
    },
    resize: record('resize'),
    pause: record('pause'),
    resume: record('resume'),
    dispose: record('dispose'),
  };
  if (canvas) canvas.dataset.engine = 'stub';
  return api;
}

export default createGrains;
