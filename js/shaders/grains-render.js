// Render shaders for grains.js: grains (points with streaks), deep field composite, foreground bokeh.
// Colours are display-space values straight from DESIGN.md 2 (no linear conversion).

export const pointsVertex = /* glsl */ `
uniform sampler2D tSeed;
uniform sampler2D tPos;
uniform sampler2D tVel;
uniform sampler2D tA;
uniform sampler2D tB;
uniform sampler2D xA;
uniform sampler2D xB;
uniform vec4 uA[7];
uniform vec4 uB[7];
uniform float uN;
uniform float uTime;
uniform float uReduced;
uniform float uDpr;
uniform float uRS;           // render scale of the grain target (dynamic resolution)
uniform float uRestA;        // image forms at rest: grains thin to a faint texture over the real photo
uniform float uRestB;
uniform float uFlip;
uniform float uThin;         // drawn fraction compensation (alpha boost when grains are thinned)
uniform float uDeepFade;     // 0..1: hide grains well behind the focal plane (receipts tunnel: one figure at a time)
uniform float uDeepGap;      // world px between tunnel figures
uniform float uTierSize;    // (1M / count)^0.25
uniform float uAlpha;       // base alpha 0.55 * sqrt(262144 / count), clamped
uniform float uD;           // D in px
uniform float uFocus;       // focal depth (camera to pivot)
uniform vec2 uRes;
uniform vec3 uMix;          // rest population: warm, sodium-dim, glint fractions
uniform vec3 cHead;
uniform vec3 cWarm;
uniform vec3 cSodium;
uniform vec3 cEmber;
uniform vec3 cTail;
uniform vec3 cGlint;
uniform vec3 cFogGlow;
uniform vec3 cTeal;
uniform vec4 uQuiet[4];     // CSS px rects x, y (top-left, y down), w, h
uniform float uQuietN;
uniform float uMode;
uniform float uFill;
uniform vec4 uLoad;
uniform float uGlobalAlpha;
uniform sampler2D tPile;
uniform vec4 uFloor;

varying vec3 vCol;
varying vec3 vHead;
varying vec3 vTail;
varying float vAlpha;
varying vec2 vDir;
varying vec2 vShape;        // streak length and width as fractions of the sprite

uvec3 pcg3d(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
vec3 hash3(uvec3 v) { return vec3(pcg3d(v)) * (1.0 / 4294967295.0); }

vec3 popColour(float r, out float pop) {
  // pop: 0 headlight, 1 warm, 2 sodium dim, 3 glint
  float g = uMix.z, s = uMix.y, w = uMix.x;
  if (r < g) { pop = 3.0; return cGlint; }
  if (r < g + s) { pop = 2.0; return cSodium * 0.45; }
  if (r < g + s + w) { pop = 1.0; return cWarm; }
  pop = 0.0; return cHead;
}

void look(sampler2D t, sampler2D x, vec4 F[7], float rank, vec3 h, vec3 h2, vec3 hs, out vec3 col, out float bri, out float sz, out float streak, out float dust) {
  streak = 0.0; dust = 0.0;
  float pop;
  vec3 pc = popColour(h.x, pop);
  float popSize = pop > 2.5 ? 2.6 + h.y : (h.y < 0.82 ? 1.0 + 0.6 * h.z : 1.6 + h.z);
  if (rank >= F[0].x) {
    dust = 1.0; col = cHead * (0.85 + 0.15 * h2.z); bri = 0.12 + 0.18 * h2.x; sz = 0.8 + 0.6 * h2.y;
    return;
  }
  float W = F[0].y;
  ivec2 c = ivec2(int(mod(rank, W)), int(floor(rank / W)));
  vec4 raw = texelFetch(t, c, 0);
  float tint = floor(raw.w);
  float b = fract(raw.w);
  bri = pow(b, 1.2) * F[5].w;
  sz = popSize * F[1].w;
  float eff = F[0].z;
  float base = tint > 3.5 ? tint - 4.0 : tint;
  if (base < 0.5) {
    col = (eff > 6.5 && pop < 2.5) ? cHead : pc;
    if (pop > 2.5) bri *= 0.75 + 0.25 * sin(uTime * 1.3 + h2.z * 6.2831853) * (1.0 - uReduced);
  } else if (base < 1.5) {
    col = cTail;
    if (eff > 4.5) { bri *= mix(0.1, 1.0, F[2].x) * 1.5; sz *= 1.7; }
  } else if (base < 2.5) {
    col = mix(cEmber, cSodium, h2.z);
  } else {
    vec4 ax = texelFetch(x, c, 0);
    col = mix(cHead, ax.rgb, F[5].z);
    sz = mix(1.0, 2.2, b) * F[1].w;
    float region = ax.a;
    if (region > 3.5 && region < 4.5) streak = 1.0;
    if (region > 4.5) bri *= 1.3 + 0.15 * sin(uTime * 0.7 + h.z * 3.0);
    if (region > 0.5 && region < 2.5 && uReduced < 0.5) {
      float ph = fract(uTime * 18.0 / 70.0 * (0.7 + 0.6 * hs.x) + hs.z);
      bri *= smoothstep(0.0, 0.18, ph) * smoothstep(1.0, 0.82, ph);
    }
  }
  if (tint > 3.5) {
    vec4 ax = texelFetch(x, c, 0);
    float f = smoothstep(ax.w - 0.004, ax.w + 0.004, F[0].w);
    float mid = clamp(f * (1.0 - f) * 4.0, 0.0, 1.0);
    bri *= mix(0.2, 1.0, f);
    col = mix(col, cSodium, mid);
    bri *= 1.0 + mid * (0.7 + 0.3 * sin(uTime * 9.0 + h.z * 30.0));
    sz *= mix(0.8, 1.0, f);
  }
  if (eff > 1.5 && eff < 2.5) {
    // mock-users: clusters light in word-of-mouth order, then go dark in reverse
    vec4 ax = texelFetch(x, c, 0);
    float o = ax.w;
    float lit = smoothstep(o - 0.015, o, F[2].x);
    float fresh = 1.0 - smoothstep(0.0, 0.35, F[2].x - o);
    float dark = smoothstep((1.0 - o) - 0.015, 1.0 - o, F[2].y);
    float hub = ax.x;
    bri *= mix(0.08 + hub, mix(0.5, 1.25, fresh), lit) * mix(1.0, 0.15, dark);
  } else if (eff > 3.5 && eff < 4.5) {
    vec4 ax = texelFetch(x, c, 0);
    float walk = F[2].x;
    if (ax.x > 0.5 && ax.x < 1.5) bri *= mix(0.32, 1.25, smoothstep(ax.w - 0.01, ax.w + 0.005, walk));
    else if (ax.x > 1.5 && ax.x < 2.5) bri *= smoothstep(ax.w + 0.004, ax.w - 0.004, walk) * 0.9;
    else if (ax.x > 2.5) { col = cGlint; bri = 1.0; sz *= 1.5; }
  }
}

void main() {
  int n = int(uN);
  ivec2 ij = ivec2(gl_VertexID % n, gl_VertexID / n);
  float rank = texelFetch(tSeed, ij, 0).r;
  vec4 P = texelFetch(tPos, ij, 0);
  vec4 V = texelFetch(tVel, ij, 0);
  float lt = floor(V.w) / 255.0;
  float att = fract(V.w) / 0.99;
  vec3 h = hash3(uvec3(ij, 911u));
  vec3 h2 = hash3(uvec3(ij, 313u));
  vec3 hs = hash3(uvec3(ij, 7u));
  vec3 hs2 = hash3(uvec3(ij, 131u));

  vec3 cA, cB; float bA, bB, sA, sB, stA, stB, dA, dB;
  look(tA, xA, uA, rank, h, h2, hs, cA, bA, sA, stA, dA);
  look(tB, xB, uB, rank, h, h2, hs, cB, bB, sB, stB, dB);
  // rest: half the grains step aside, the rest dim to about 40% (about 20% light overall)
  float hideA = (dA < 0.5 && hs2.x < 0.5 * uRestA) ? 1.0 : 0.0;
  float hideB = (dB < 0.5 && hs2.x < 0.5 * uRestB) ? 1.0 : 0.0;
  bA *= mix(1.0, 0.4, uRestA) * (1.0 - hideA);
  bB *= mix(1.0, 0.4, uRestB) * (1.0 - hideB);
  float m = uReduced > 0.5 ? step(0.5, lt) : lt;
  vec3 col = mix(cA, cB, m);
  float bri = mix(bA, bB, m);
  float sz = mix(sA, sB, m);
  float permStreak = mix(stA, stB, m);
  if ((uReduced > 0.5 || uFlip > 0.5) && dA * dB < 0.5) bri *= clamp(abs(lt * 2.0 - 1.0) * 1.4, 0.0, 1.0);

  // loader ghost: the unfilled part of the mould shows at 10%
  if (uMode > 0.5 && uMode < 1.5 && rank < uA[0].x) {
    float W = uA[0].y;
    vec4 raw = texelFetch(tA, ivec2(int(mod(rank, W)), int(floor(rank / W))), 0);
    float ny = clamp((raw.y - uLoad.z) / max(1e-4, uLoad.w - uLoad.z), 0.0, 1.0);
    if (uReduced > 0.5) bri *= uFill;
    else if (hs2.z < 0.16) bri *= (ny * 0.94 + hs.x * 0.06 < uFill) ? 1.0 : 0.25;
  }

  vec4 mv = modelViewMatrix * vec4(P.xyz, 1.0);
  vec4 clip = projectionMatrix * mv;
  gl_Position = clip;
  float depth = max(1.0, -mv.z);
  vec2 sp = (clip.xy / clip.w * 0.5 + 0.5) * uRes;

  // screen velocity -> heat and streak
  vec4 clip2 = projectionMatrix * (modelViewMatrix * vec4(P.xyz + V.xyz * (1.0 / 60.0), 1.0));
  vec2 sv = ((clip2.xy / clip2.w) - (clip.xy / clip.w)) * 0.5 * uRes * 60.0;
  float speed = length(sv);
  float heat = smoothstep(40.0, 600.0, speed) * (1.0 - uReduced);
  float fast = smoothstep(900.0, 1400.0, speed) * (1.0 - uReduced);

  // pile lighting: sodium key from upper left, shadow slopes fall into teal
  if (uMode > 1.5 && att < 0.6) {
    float e = 6.0;
    float hl = texture(tPile, vec2(clamp((P.x - e + uRes.x * 0.5) / uRes.x, 0.0, 1.0), 0.5)).r;
    float hr = texture(tPile, vec2(clamp((P.x + e + uRes.x * 0.5) / uRes.x, 0.0, 1.0), 0.5)).r;
    vec3 nrm = normalize(vec3(-(hr - hl) / (2.0 * e), 1.0, 0.0));
    float lit = clamp(dot(nrm, normalize(vec3(-0.75, 1.0, 0.0))) * 1.25 - 0.15, 0.0, 1.0);
    float surf = smoothstep(0.55, 1.0, hs2.x);
    vec3 pileCol = mix(cTeal * 1.6, mix(cWarm, cSodium, 0.7), lit);
    col = mix(col, pileCol, (1.0 - att) * mix(0.55, 0.95, surf));
    bri *= mix(0.7, 1.15, lit * surf + 0.3);
  }

  col = mix(col, cSodium, heat);
  bri *= 1.0 + 0.6 * heat;

  // size at the focal plane in CSS px, then perspective, tier and DPR
  float px = sz * uTierSize * uD / depth;
  // depth of field and fog relative to the focal plane
  float zf = depth - uFocus;
  float coc = abs(zf) / 400.0;
  float blur = 1.0 + 3.0 * coc;
  float alpha = uAlpha * bri / (blur * blur);
  px *= blur;
  float fogT = clamp(zf / 1800.0, 0.0, 1.0);
  col = mix(col, cFogGlow * 3.0, fogT * 0.5);
  alpha *= mix(1.0, 0.25, fogT);
  alpha *= smoothstep(30.0, 140.0, depth);
  alpha *= 1.0 - uDeepFade * smoothstep(0.3 * uDeepGap, 0.68 * uDeepGap, zf);

  // quiet rects: grains under text render at 30%
  vec2 spd = vec2(sp.x, uRes.y - sp.y);
  for (int i = 0; i < 4; i++) {
    if (float(i) >= uQuietN) break;
    vec4 r = uQuiet[i];
    vec2 q = max(r.xy - spd, spd - (r.xy + r.zw));
    float d = max(q.x, q.y);
    alpha *= mix(0.3, 1.0, smoothstep(-6.0, 24.0, d));
  }
  alpha *= uGlobalAlpha;

  // fill rate: part of the in-flight grains drop out (the rest carry their light), coverage stays flat
  float flight = uReduced > 0.5 ? 0.0 : max(clamp(sin(3.14159265 * lt) * 1.3, 0.0, 1.0), heat * 0.7);
  float cull = 0.38 * flight;
  if (hs2.y < cull) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  alpha *= uThin / (1.0 - cull);

  // streaks: ellipse along screen velocity, head hot, tail ember
  float dpr = uDpr * uRS;
  float w = max(px, 0.0);
  float len = w;
  vec2 dir = speed > 1e-3 ? sv / speed : vec2(1.0, 0.0);
  if (speed > 120.0 && uReduced < 0.5) len = w * clamp(speed * 0.018, 1.0, 6.0);
  if (permStreak > 0.5) { len = max(len, w * 4.0); if (speed < 120.0) dir = vec2(1.0, 0.0); }
  if (permStreak < 0.5) alpha *= pow(clamp(w / max(len, 1e-3), 0.3, 1.0), 0.35);
  float spritePx = max(len, w) * dpr;
  if (spritePx < 1.0) { alpha *= spritePx * spritePx; spritePx = 1.0; }
  float cap = 8.0 * min(uDpr, 1.5) * uRS;
  if (spritePx > cap) { float k = cap / spritePx; len *= k; w *= k; spritePx = cap; }
  gl_PointSize = spritePx;
  vShape = vec2(max(len * dpr, 1.0) / spritePx, max(w * dpr, 1.0) / spritePx);
  vDir = vec2(dir.x, -dir.y);
  vCol = col;
  vHead = mix(col, cGlint, fast);
  vTail = mix(col, cEmber, max(fast, heat * 0.6));
  vAlpha = alpha;
}
`;

export const pointsFragment = /* glsl */ `
varying vec3 vCol;
varying vec3 vHead;
varying vec3 vTail;
varying float vAlpha;
varying vec2 vDir;
varying vec2 vShape;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float al = dot(c, vDir) / (0.5 * vShape.x);
  float ac = dot(c, vec2(-vDir.y, vDir.x)) / (0.5 * vShape.y);
  float r2 = al * al + ac * ac;
  if (r2 > 1.0) discard;
  float a = vAlpha * exp(-r2 * 5.5) * 1.6;
  vec3 col = vCol;
  if (vShape.x > vShape.y * 1.3) col = al > 0.0 ? mix(vCol, vHead, al) : mix(vCol, vTail, -al);
  gl_FragColor = vec4(col * a, a);
}
`;

export const compositeVertex = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

export const compositeFragment = /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tNoise;
uniform vec3 cTop;
uniform vec3 cGlow;
uniform vec3 cFloor;
uniform float uFloorGlow;
uniform vec4 uPool;        // x, y (uv), radius (fraction of height), strength
uniform float uTime;
uniform vec2 uRes;
uniform float uExposure;
uniform vec2 uScale;       // used part of the grain target (dynamic resolution)
uniform float uAscii;      // 0..1: the frame resolves into glyph cells
uniform sampler2D tGlyph;  // glyph atlas, one row, dark to dense
uniform float uGlyphN;
uniform vec2 uCell;        // glyph cell size in device px
uniform float uPR;         // device pixel ratio (gl_FragCoord is in device px, uRes in css px)
uniform vec4 uLens;        // glyph lens: x, y (device px, GL origin), radius (device px), strength
uniform vec4 uQuiet[4];    // text rects (css px, top-left, y down): no glyph cells over words
uniform float uQuietN;
varying vec2 vUv;

float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
vec3 scene(vec2 u) { return texture2D(tScene, min(u * uScale, uScale - 0.5 / uRes)).rgb; }

void main() {
  vec2 uv = vUv;
  float aspect = uRes.x / uRes.y;
  vec2 q = vec2(uv.x * aspect, uv.y);
  float t = uTime * 0.012;
  // domain-warped fog from a tiling noise texture
  vec2 w1 = texture2D(tNoise, q * 0.31 + vec2(t, t * 0.6)).rg - 0.5;
  vec2 w2 = texture2D(tNoise, q * 0.73 + w1 * 0.6 - vec2(t * 1.3, -t)).gb - 0.5;
  float f = texture2D(tNoise, q * 0.52 + w2 * 0.5 + vec2(-t * 0.7, t * 0.9)).r;
  f = smoothstep(0.2, 0.8, f);
  // field: top colour, lifting toward glow near the bottom and in the fog
  float lift = smoothstep(0.85, 0.0, uv.y) * 0.75 + f * 0.35;
  vec2 pd = (uv - uPool.xy) * vec2(aspect, 1.0);
  float pool = exp(-dot(pd, pd) / max(1e-4, uPool.z * uPool.z)) * uPool.w;
  vec3 field = mix(cTop, cGlow, clamp(lift * 0.6 + pool, 0.0, 1.0));
  field = mix(field, cFloor, uFloorGlow * smoothstep(0.42, 0.0, uv.y));

  vec3 g = scene(uv);
  vec3 tm = 1.0 - exp(-g * 1.35 * uExposure);
  vec3 col = field + tm * (1.0 - field);
  // glyph cells either everywhere (uAscii, mid-morph and the Absolute chapter) or inside the cursor lens
  vec2 cell = floor(gl_FragCoord.xy / uCell);
  float lk = 0.0;
  if (uLens.w > 0.002) {
    // cell-quantised, ragged edge: each cell is type or grain, never a blur of both
    float ld = length((cell + 0.5) * uCell - uLens.xy) / max(1.0, uLens.z);
    float edge = 0.78 + 0.3 * (ign(cell * 1.31 + 5.0) - 0.5);
    lk = step(ld, edge * uLens.w);
  }
  float ak = max(uAscii, lk);
  if (ak > 0.002 && uQuietN > 0.5) {
    vec2 cp = (cell + 0.5) * uCell / uPR;
    cp.y = uRes.y - cp.y;
    for (int i = 0; i < 4; i++) {
      if (float(i) >= uQuietN) break;
      vec4 r = uQuiet[i];
      vec2 qd = max(r.xy - cp, cp - (r.xy + r.zw));
      ak *= smoothstep(4.0, 22.0, max(qd.x, qd.y));
    }
  }
  if (ak > 0.002) {
    // glyph cells: average the grains under each cell, pick a glyph by brightness, tint it with their colour
    vec2 px = uRes * uPR;
    vec2 c0 = (cell + 0.5) * uCell / px, o = uCell / px * 0.3;
    vec3 a = scene(c0) + scene(c0 + vec2(o.x, o.y)) + scene(c0 + vec2(-o.x, o.y)) + scene(c0 + vec2(o.x, -o.y)) + scene(c0 + vec2(-o.x, -o.y));
    vec3 at = 1.0 - exp(-a * 0.2 * 1.35 * uExposure * (uAscii >= lk ? 5.0 : 2.8));
    float b = clamp(pow(dot(at, vec3(0.3, 0.55, 0.15)), 0.7) * 1.2, 0.0, 1.0);
    // per-cell dither and a little flicker so the glyphs feel typed, not stamped
    float jit = ign(cell * 1.7 + floor(uTime * 9.0)) - 0.5;
    float dith = ign(cell * 0.93 + 17.0) - 0.5;
    float gi = floor(clamp(b + dith * 0.16 * b + jit * 0.08 * ak, 0.0, 0.999) * uGlyphN);
    vec2 gu = fract(gl_FragCoord.xy / uCell);
    float m = texture2D(tGlyph, vec2((gi + gu.x) / uGlyphN, gu.y)).r;  // CanvasTexture is flipped already
    vec3 tint = at / max(1e-3, max(at.r, max(at.g, at.b)));
    vec3 asc = field + m * mix(vec3(0.95, 0.93, 0.88), tint, 0.55) * (0.35 + 0.9 * b);
    col = mix(col, asc, ak);
  }
  col += (ign(gl_FragCoord.xy + fract(uTime * 7.0) * 61.0) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}
`;

export const bokehVertex = /* glsl */ `
attribute vec4 aSeed;     // x, y (0..1), size seed, colour seed
uniform float uTime;
uniform vec2 uRes;
uniform vec2 uPtr;        // smoothed pointer ndc
uniform float uScroll;    // integrated scroll offset px
uniform float uDpr;
uniform float uAlpha;
uniform vec4 uQuiet[4];
uniform float uQuietN;
uniform vec3 cA;
uniform vec3 cB;
varying vec3 vCol;
varying float vAlpha;
void main() {
  float d = 16.0 + 32.0 * aSeed.z;               // diameter CSS px
  float near = aSeed.z;
  float x = aSeed.x * (uRes.x + 120.0) - 60.0 + uTime * (1.2 + 2.4 * near) + uPtr.x * 3.0 * 6.0 * (0.4 + near);
  float y = aSeed.y * (uRes.y + 120.0) - 60.0 + uScroll * 1.6 * (0.5 + near) * 0.1 + uPtr.y * 3.0 * 4.0 * (0.4 + near) + sin(uTime * 0.07 + aSeed.w * 9.0) * 10.0;
  x = mod(x + 60.0, uRes.x + 120.0) - 60.0;
  y = mod(y + 60.0, uRes.y + 120.0) - 60.0;
  gl_Position = vec4(x / uRes.x * 2.0 - 1.0, y / uRes.y * 2.0 - 1.0, 0.0, 1.0);
  gl_PointSize = d * uDpr;
  float a = uAlpha * (0.03 + 0.03 * fract(aSeed.w * 7.31));
  vec2 spd = vec2(x, uRes.y - y);
  for (int i = 0; i < 4; i++) {
    if (float(i) >= uQuietN) break;
    vec4 r = uQuiet[i];
    vec2 q = max(r.xy - spd, spd - (r.xy + r.zw));
    a *= smoothstep(0.0, d * 0.5 + 24.0, max(q.x, q.y));
  }
  vAlpha = a;
  vCol = fract(aSeed.w * 13.7) < 0.2 ? cB : cA;
}
`;

export const bokehFragment = /* glsl */ `
varying vec3 vCol;
varying float vAlpha;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  if (r > 1.0) discard;
  float a = vAlpha * (1.0 - smoothstep(0.55, 1.0, r));
  gl_FragColor = vec4(vCol * a, a);
}
`;
