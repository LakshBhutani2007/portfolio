/*
 * grainimage.js : any photo or video drawn in the grain material, resolving to the real picture
 * around the cursor or on focus (DESIGN.md 4.5, 4.6, 8.4). One shared offscreen WebGL2 context
 * draws every instance and blits into each instance's own 2D <canvas>, so the page never holds
 * more than one extra context no matter how many images use it.
 *
 *   import { grainImage } from './js/grainimage.js';
 *   const gi = grainImage(canvasEl, {
 *     src: 'media/iit-delhi.jpg',   // url, HTMLImageElement or HTMLVideoElement (playing, muted)
 *     fit: 'cover',                 // 'cover' | 'contain'
 *     cell: 6,                      // dot cell in CSS px
 *     keep: 0.18,                   // how much real colour the grains keep
 *     radius: 150,                  // cursor reveal radius (110 is used for touch automatically)
 *     focusTarget: figureEl,        // focus/blur on this element reveals fully (600 ms / 300 ms)
 *     reducedMotion: false,         // true: no shimmer, no cursor circle, 200 ms fades on focus/tap
 *   });
 *   if (!gi) showPlainImage();      // no WebGL2: keep the <img> (CSS halftone fallback)
 *   gi.reveal(true|false)           // force the full reveal (e.g. tap toggle, captions)
 *   gi.setPointer(clientX, clientY) / gi.leave()   // optional; it listens on the canvas by default
 *   gi.burst(clientX, clientY)      // ring that reveals outward, for clicks
 *   gi.dispose()
 *
 * Also exported: GRAIN_IMAGE_FRAG (the GLSL, ES 3.0 body) for use on a three.js plane via
 * grainImageMaterial(THREE, texture, opts) when a picture should live inside the grains scene.
 */

const VERT = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() { vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;

export const GRAIN_IMAGE_FRAG = `
uniform sampler2D uMap;
uniform vec2 uSize;      // CSS px of the drawing
uniform vec4 uCrop;      // uv offset xy, uv scale zw (cover / contain)
uniform float uDpr;
uniform float uCell;
uniform float uTime;
uniform float uReveal;   // 0..1 full reveal
uniform float uRadius;
uniform vec3 uPtr;       // x, y (CSS px, y down), on 0..1
uniform vec4 uBurst;     // x, y, radius, strength
uniform float uKeep;
uniform float uShimmer;
uniform vec3 uInk;
uniform vec3 uGrain;
uniform vec3 uHot;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 sampleMap(vec2 uv, float lod) {
  vec2 q = uCrop.xy + uv * uCrop.zw;
  if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) return uInk;
  return textureLod(uMap, q, lod).rgb;
}
vec3 grainImage(vec2 uvTopLeft) {
  vec2 px = uvTopLeft * uSize;
  vec2 id = floor(px / uCell);
  vec2 jit = vec2(h21(id), h21(id + 7.3)) - 0.5;
  vec2 c = (id + 0.5 + jit * 0.55) * uCell;
  float lod = max(0.0, log2(uCell * uDpr * max(uCrop.z * float(textureSize(uMap, 0).x) / (uSize.x * uDpr), 1e-3)) - 0.5);
  vec3 src = sampleMap(c / uSize, lod);
  float lum = dot(src, vec3(0.2126, 0.7152, 0.0722));
  float sh = 1.0 + uShimmer * 0.09 * sin(uTime * 1.3 + h21(id + 3.1) * 6.2831);
  float r = uCell * 0.5 * sqrt(clamp(lum * 1.15, 0.0, 1.0)) * sh;
  // reveal mask: cursor circle with a soft, slightly ragged edge, a burst ring, or full focus
  float ragged = (h21(id + floor(uTime * 8.0)) - 0.5) * uCell * 1.2;
  float m = uPtr.z * smoothstep(uRadius, uRadius * 0.55, length(px - uPtr.xy) + ragged);
  float bd = length(px - uBurst.xy);
  m = max(m, uBurst.w * smoothstep(uBurst.z, uBurst.z - 60.0, bd));
  m = max(m, uReveal);
  m = m * m * (3.0 - 2.0 * m);
  float d = length(px - c);
  float aa = 0.75 / uDpr;
  float dotA = smoothstep(r + aa, r - aa, d);
  vec3 tone = uGrain * (0.55 + 0.45 * lum);
  vec3 grain = mix(uInk, mix(tone, src, uKeep), dotA);
  float grow = mix(r, uCell * 0.78, m);
  float k = smoothstep(grow + aa, grow - aa, d);
  vec3 real = sampleMap(uvTopLeft, 0.0);
  vec3 col = mix(grain, real, max(k * m, smoothstep(0.75, 1.0, m)));
  col += uHot * smoothstep(0.1, 0.0, abs(m - 0.45)) * dotA * 0.3 * (1.0 - uReveal);
  return col;
}`;

const FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
${GRAIN_IMAGE_FRAG}
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main() {
  vec3 col = grainImage(vec2(vUv.x, 1.0 - vUv.y));
  col += (ign(gl_FragCoord.xy) - 0.5) / 255.0;
  outColor = vec4(col, 1.0);
}`;

const INK = [6 / 255, 7 / 255, 5 / 255], GRAIN = [230 / 255, 231 / 255, 238 / 255], HOT = [242 / 255, 160 / 255, 79 / 255];

let shared = null;
function getShared() {
  if (shared) return shared.ok ? shared : null;
  shared = { ok: false, instances: new Set(), raf: 0 };
  try {
    const cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(2, 2) : document.createElement('canvas');
    const gl = cv.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: false, preserveDrawingBuffer: false });
    if (!gl) return null;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.bindAttribLocation(prog, 0, 'aPos');
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const U = {};
    for (const n of ['uMap', 'uSize', 'uCrop', 'uDpr', 'uCell', 'uTime', 'uReveal', 'uRadius', 'uPtr', 'uBurst', 'uKeep', 'uShimmer', 'uInk', 'uGrain', 'uHot']) U[n] = gl.getUniformLocation(prog, n);
    gl.useProgram(prog);
    gl.uniform1i(U.uMap, 0);
    Object.assign(shared, { ok: true, cv, gl, prog, U, t0: performance.now() });
    if (cv.addEventListener) {
      cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); shared.lost = true; });
      // after a loss each canvas keeps its last frame; instances stop redrawing (S.lost)
    }
    return shared;
  } catch (e) {
    console.warn('grainimage: no WebGL2', e);
    return null;
  }
}

function loop(now) {
  const S = shared;
  if (!S || !S.ok) return;
  S.raf = 0;
  let again = false;
  for (const inst of S.instances) if (inst.visible && inst.tick(now)) again = true;
  if (again) S.raf = requestAnimationFrame(loop);
}
function wake() { if (shared && shared.ok && !shared.raf) shared.raf = requestAnimationFrame(loop); }

export function grainImage(canvas, opts = {}) {
  const S = getShared();
  if (!S || !canvas) return null;
  const { gl, U } = S;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return null;
  const reduced = !!opts.reducedMotion;
  const inst = {
    visible: false, ready: false, tex: gl.createTexture(), src: null, isVideo: false,
    w: 1, h: 1, dpr: 1, iw: 1, ih: 1,
    reveal: 0, revealT: 0, forced: false,
    ptr: { x: -9999, y: -9999, on: 0, onT: 0, sx: -9999, sy: -9999 },
    burst: { x: 0, y: 0, t: -9 }, last: 0, lastDraw: 0, dirty: true,
  };
  gl.bindTexture(gl.TEXTURE_2D, inst.tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);

  function upload() {
    const el = inst.src;
    if (!el) return;
    gl.bindTexture(gl.TEXTURE_2D, inst.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, el); } catch (e) { return; }
    if (!inst.isVideo) { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); }
    inst.iw = el.videoWidth || el.naturalWidth || el.width || 1;
    inst.ih = el.videoHeight || el.naturalHeight || el.height || 1;
    inst.ready = true; inst.dirty = true;
  }
  function setSource(src) {
    if (typeof src === 'string') { const im = new Image(); im.decoding = 'async'; im.onload = () => { inst.src = im; inst.isVideo = false; upload(); wake(); }; im.src = src; }
    else if (src) { inst.src = src; inst.isVideo = src.tagName === 'VIDEO'; if (inst.isVideo ? src.readyState >= 2 : (src.complete && src.naturalWidth)) upload(); else src.addEventListener(inst.isVideo ? 'loadeddata' : 'load', () => { upload(); wake(); }, { once: true }); }
  }
  function measure() {
    const r = canvas.getBoundingClientRect();
    inst.rect = r;
    inst.w = Math.max(1, r.width); inst.h = Math.max(1, r.height);
    inst.dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    const W = Math.round(inst.w * inst.dpr), H = Math.round(inst.h * inst.dpr);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    inst.dirty = true;
  }
  function crop() {
    const ca = inst.w / inst.h, ia = inst.iw / inst.ih;
    const cover = (opts.fit || 'cover') === 'cover';
    let sx = 1, sy = 1;
    if (cover ? ia > ca : ia < ca) sx = ca / ia; else sy = ia / ca;
    return [(1 - sx) / 2, (1 - sy) / 2, sx, sy];
  }
  inst.tick = (now) => {
    if (!inst.ready || S.lost) return false;
    const dt = inst.last ? Math.min(0.05, (now - inst.last) / 1000) : 1 / 60;
    inst.last = now;
    const target = inst.forced ? 1 : 0;
    const speed = reduced ? 1 / 0.2 : target > inst.reveal ? 1 / 0.6 : 1 / 0.3;
    if (inst.reveal !== target) { inst.reveal += Math.sign(target - inst.reveal) * Math.min(Math.abs(target - inst.reveal), dt * speed); inst.dirty = true; }
    const P = inst.ptr;
    const k = 1 - Math.exp(-dt * 16);
    if (P.sx < -9000) { P.sx = P.x; P.sy = P.y; }
    P.sx += (P.x - P.sx) * k; P.sy += (P.y - P.sy) * k;
    const onT = reduced ? 0 : P.onT;
    P.on += (onT - P.on) * (1 - Math.exp(-dt * 10));
    const bAge = (now - inst.burst.t) / 1000;
    const animating = inst.isVideo || Math.abs(P.on - onT) > 0.002 || P.on > 0.01 || bAge < 1.2 || (inst.reveal !== target);
    const idleFps = reduced ? 0 : 24;
    const due = inst.dirty || animating || (idleFps && now - inst.lastDraw > 1000 / idleFps);
    if (due) draw(now, bAge);
    return animating || (!reduced && inst.visible);
  };
  function draw(now, bAge) {
    if (S.cv.width < canvas.width || S.cv.height < canvas.height) { S.cv.width = Math.max(S.cv.width, canvas.width); S.cv.height = Math.max(S.cv.height, canvas.height); }
    if (inst.isVideo) upload();
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(S.prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, inst.tex);
    const c = crop();
    gl.uniform2f(U.uSize, inst.w, inst.h);
    gl.uniform4f(U.uCrop, c[0], c[1], c[2], c[3]);
    gl.uniform1f(U.uDpr, inst.dpr);
    gl.uniform1f(U.uCell, opts.cell || 6);
    gl.uniform1f(U.uTime, reduced ? 0 : (now - S.t0) / 1000);
    gl.uniform1f(U.uReveal, inst.reveal);
    const touch = inst.ptrType === 'touch';
    gl.uniform1f(U.uRadius, touch ? 110 : (opts.radius || 150));
    gl.uniform3f(U.uPtr, inst.ptr.sx, inst.ptr.sy, inst.ptr.on);
    const bp = Math.min(1, Math.max(0, bAge / 1.2));
    gl.uniform4f(U.uBurst, inst.burst.x, inst.burst.y, bp * Math.hypot(inst.w, inst.h), bAge < 1.2 ? 1 - bp : 0);
    gl.uniform1f(U.uKeep, opts.keep != null ? opts.keep : 0.18);
    gl.uniform1f(U.uShimmer, reduced ? 0 : 1);
    gl.uniform3fv(U.uInk, opts.ink || INK);
    gl.uniform3fv(U.uGrain, opts.grain || GRAIN);
    gl.uniform3fv(U.uHot, opts.hot || HOT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    ctx.drawImage(S.cv, 0, S.cv.height - canvas.height, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
    inst.lastDraw = now; inst.dirty = false;
  }

  const local = (x, y) => { const r = inst.rect || canvas.getBoundingClientRect(); return [x - r.left, y - r.top]; };
  const api = {
    setPointer(x, y, type) { const [lx, ly] = local(x, y); inst.ptr.x = lx; inst.ptr.y = ly; inst.ptr.onT = 1; if (type) inst.ptrType = type; wake(); },
    leave() { inst.ptr.onT = 0; wake(); },
    reveal(on) { inst.forced = !!on; wake(); },
    burst(x, y) { const [lx, ly] = local(x, y); inst.burst = { x: lx, y: ly, t: performance.now() }; wake(); },
    resize() { measure(); wake(); },
    dispose() {
      S.instances.delete(inst); io && io.disconnect(); ro && ro.disconnect();
      canvas.removeEventListener('pointermove', onMove); canvas.removeEventListener('pointerleave', onLeave); canvas.removeEventListener('pointerdown', onDown);
      if (ft) { ft.removeEventListener('focusin', onFocus); ft.removeEventListener('focusout', onBlur); }
      gl.deleteTexture(inst.tex);
    },
  };
  // default wiring
  const onMove = (e) => { inst.rect = canvas.getBoundingClientRect(); api.setPointer(e.clientX, e.clientY, e.pointerType); };
  const onLeave = () => api.leave();
  const onDown = (e) => { if (e.pointerType === 'touch') api.reveal(!inst.forced); else api.burst(e.clientX, e.clientY); };
  if (opts.listen !== false) {
    canvas.addEventListener('pointermove', onMove, { passive: true });
    canvas.addEventListener('pointerleave', onLeave);
    canvas.addEventListener('pointerdown', onDown);
  }
  const ft = opts.focusTarget || null;
  const onFocus = () => api.reveal(true), onBlur = () => api.reveal(false);
  if (ft) { ft.addEventListener('focusin', onFocus); ft.addEventListener('focusout', onBlur); }
  let io = null, ro = null;
  if (typeof IntersectionObserver !== 'undefined') { io = new IntersectionObserver((es) => { for (const e of es) inst.visible = e.isIntersecting; if (inst.visible) { measure(); wake(); } }, { rootMargin: '100px' }); io.observe(canvas); }
  else inst.visible = true;
  if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(() => { measure(); wake(); }); ro.observe(canvas); }
  addEventListener('scroll', () => { inst.rect = null; }, { passive: true });
  measure();
  setSource(opts.src);
  S.instances.add(inst);
  wake();
  return api;
}

// three.js plane variant: same look inside the grains scene. uniforms mirror the canvas version.
export function grainImageMaterial(THREE, texture, opts = {}) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: 'out vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `in vec2 vUv; out vec4 outColor;\n${GRAIN_IMAGE_FRAG}\nvoid main(){ outColor = vec4(grainImage(vec2(vUv.x, 1.0 - vUv.y)), 1.0); }`,
    uniforms: {
      uMap: { value: texture }, uSize: { value: new THREE.Vector2(400, 300) }, uCrop: { value: new THREE.Vector4(0, 0, 1, 1) },
      uDpr: { value: 1 }, uCell: { value: opts.cell || 6 }, uTime: { value: 0 }, uReveal: { value: 0 }, uRadius: { value: opts.radius || 150 },
      uPtr: { value: new THREE.Vector3(-9999, -9999, 0) }, uBurst: { value: new THREE.Vector4(0, 0, 0, 0) }, uKeep: { value: opts.keep != null ? opts.keep : 0.18 },
      uShimmer: { value: 1 }, uInk: { value: new THREE.Vector3(...INK) }, uGrain: { value: new THREE.Vector3(...GRAIN) }, uHot: { value: new THREE.Vector3(...HOT) },
    },
    depthTest: false, depthWrite: false,
  });
}
