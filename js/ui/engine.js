// Engine adapter: exposes the agreed contract (DESIGN + producer notes) on top of
// whatever the loaded engine provides. Missing methods become no-ops; known older
// names are mapped (setLoad -> setLoaderProgress, setProgress -> setPhase,
// pointerLeave). Every call is guarded so one engine error cannot stop the page.

export function wrapEngine(raw) {
  const warned = new Set();
  const fn = (k) => raw && typeof raw[k] === 'function';
  const guard = (name, f) => (...args) => {
    try { return f(...args); } catch (e) {
      if (!warned.has(name)) { warned.add(name); console.warn(`grains.${name} failed:`, e); }
      return undefined;
    }
  };
  const settledCbs = new Set();
  let nativeSettled = false;

  const api = {
    raw,
    isStub: !!(raw && raw.isStub),
    get tier() { return raw.tier ?? (raw.info && raw.info.tier) ?? 'unknown'; },
    get count() { return raw.count ?? (raw.info && raw.info.count) ?? 0; },

    blend: guard('blend', (a, b, t) => fn('blend') && raw.blend(a, b, t)),
    goTo: guard('goTo', (name, opts = {}) => (fn('goTo') ? raw.goTo(name, opts) : Promise.resolve())),
    setPhase: guard('setPhase', (form, key, value) => {
      if (fn('setPhase')) return raw.setPhase(form, key, value);
      if (fn('setProgress')) return raw.setProgress(form, value);
      return undefined;
    }),
    setPointer: guard('setPointer', (x, y, down) => fn('setPointer') && raw.setPointer(x, y, !!down)),
    pointerLeave: guard('pointerLeave', () => {
      if (fn('pointerLeave')) return raw.pointerLeave();
      if (fn('setPointer')) return raw.setPointer(-99999, -99999, false);
      return undefined;
    }),
    shock: guard('shock', (x, y, s) => fn('shock') && raw.shock(x, y, s)),
    setScrollVelocity: guard('setScrollVelocity', (v) => fn('setScrollVelocity') && raw.setScrollVelocity(v)),
    setGravity: guard('setGravity', (on) => fn('setGravity') && raw.setGravity(!!on)),
    rebuild: guard('rebuild', () => (fn('rebuild') ? raw.rebuild() : Promise.resolve())),
    setCamera: guard('setCamera', (c) => fn('setCamera') && raw.setCamera(c)),
    setLight: guard('setLight', (n) => fn('setLight') && raw.setLight(n)),
    setAscii: guard('setAscii', (v) => fn('setAscii') && raw.setAscii(v)),
    setLens: guard('setLens', (v) => fn('setLens') && raw.setLens(v)),
    setQuietRects: guard('setQuietRects', (r) => fn('setQuietRects') && raw.setQuietRects(r)),
    setAnchor: guard('setAnchor', (n, r) => fn('setAnchor') && raw.setAnchor(n, r)),
    setRest: guard('setRest', (n, t) => fn('setRest') && raw.setRest(n, t)),
    setLoaderProgress: guard('setLoaderProgress', (p) => {
      if (fn('setLoaderProgress')) return raw.setLoaderProgress(p);
      if (fn('setLoad')) return raw.setLoad(p);
      return undefined;
    }),
    resize: guard('resize', () => fn('resize') && raw.resize()),
    pause: guard('pause', () => fn('pause') && raw.pause()),
    resume: guard('resume', () => fn('resume') && raw.resume()),
    dispose: guard('dispose', () => fn('dispose') && raw.dispose()),
    onSettled(cb) {
      settledCbs.add(cb);
      if (!nativeSettled && fn('onSettled')) {
        nativeSettled = true;
        try { raw.onSettled((what) => settledCbs.forEach((f) => { try { f(what); } catch (e) { console.warn(e); } })); } catch (e) { /* ignore */ }
      }
      return () => settledCbs.delete(cb);
    },
    get hasSettled() { return fn('onSettled'); },
  };
  return api;
}
