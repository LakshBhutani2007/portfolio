// GPGPU simulation shaders for grains.js. World units are CSS px at the focal plane (DESIGN.md 6).
// Two passes per frame (symplectic Euler): velocity first, then position using the NEW velocity.
//
// textures
//   tSeed            r = rank of this grain (0..N*N-1), a random permutation fixed per tier
//   texturePosition  xyz world position
//   textureVelocity  xyz velocity (px/s); w = floor(lt*255) + attach*0.99   (lt = this grain's morph progress)
//   tA / tB          form targets indexed by rank (only `count` entries): xyz local, w = tint + brightness*0.999
//                    tint 0 rest mix, 1 taillight, 2 sodium/ember, 3 image colour (aux rgb, aux a = region),
//                    4..6 progressive versions of 0..2 (aux xyz = unfilled position, aux w = fill order)
//   xA / xB          aux for those forms (or effect data in aux.w)
// per-slot uniform arrays uA[7] / uB[7]
//   [0] count, texWidth, effect, fill
//   [1] altSpin, pxToLocal, volumeSigmaPx, sizeMult
//   [2] phase0..3
//   [3] order axis xyz (local), axis weight
//   [4] radial weight, index weight, stagger hash weight, stagger order weight
//   [5] axis kMin, axis kMax, image colour keep, brightness mult
//   [6] local centre xyz, local radius
// effects: 0 none, 1 image regions, 2 mock-users lighting, 3 pillar stream, 4 village, 5 crowd

export const common = /* glsl */ `
uvec3 pcg3d(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
vec3 hash3(uvec3 v) { return vec3(pcg3d(v)) * (1.0 / 4294967295.0); }

uniform float uTime;
uniform float uDt;
uniform mat4 uDustMat;     // base camera world matrix (no pointer parallax)
uniform vec4 uView;        // tanHalf, aspect, camera distance to pivot, D
uniform vec4 uFloor;       // y at z=0 of the bottom view edge, slope dy/dz, enabled, unused
uniform vec2 uRes;         // CSS px viewport
uniform sampler2D tPile;   // 1D pile heightfield (world px at focal plane), u = (x + w/2) / w
uniform float uCA;
uniform float uCB;

// ambient dust: every grain the current forms do not use, z = -2400..-500 behind the focal plane,
// drifting 6 px/s left to right and slightly up. Defined in the base camera frame so it always fills the view.
vec3 dustTarget(vec3 h, float t) {
  float depth = uView.z + 500.0 + h.z * 1900.0;
  float hh = uView.x * depth * 1.12;
  float hw = hh * uView.y;
  float speed = 6.0 * depth / uView.w;
  float u = fract(h.x + t * speed / (2.0 * hw));
  float v = fract(h.y + t * speed * 0.22 / (2.0 * hh));
  return (uDustMat * vec4((u * 2.0 - 1.0) * hw, (v * 2.0 - 1.0) * hh, -depth, 1.0)).xyz;
}
vec2 dustWrap(vec3 h, float t) {
  float depth = uView.z + 500.0 + h.z * 1900.0;
  float hh = uView.x * depth * 1.12;
  float hw = hh * uView.y;
  float speed = 6.0 * depth / uView.w;
  return vec2(floor(h.x + t * speed / (2.0 * hw)), floor(h.y + t * speed * 0.22 / (2.0 * hh)));
}

float pileH(float x) { return texture(tPile, vec2(clamp((x + uRes.x * 0.5) / uRes.x, 0.0, 1.0), 0.5)).r; }
float pileSlot(float x) { return texture(tPile, vec2(clamp((x + uRes.x * 0.5) / uRes.x, 0.0, 1.0), 0.5)).g; }
float floorAt(vec3 p, float hp) {
  float base = uFloor.x + uFloor.y * p.z;
  float near = 1.0 - smoothstep(160.0, 420.0, abs(p.z));
  return base + pileH(p.x) * near * pow(hp, 0.75);
}
`;

export const noise = /* glsl */ `
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 10.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
vec3 snoiseGrad(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.5 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  vec4 m2 = m * m;
  vec4 m4 = m2 * m2;
  vec4 pdotx = vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3));
  vec4 temp = m2 * m * pdotx;
  vec3 grad = -8.0 * (temp.x * x0 + temp.y * x1 + temp.z * x2 + temp.w * x3);
  grad += m4.x * p0 + m4.y * p1 + m4.z * p2 + m4.w * p3;
  return 105.0 * grad;
}
// divergence-free noise (cross of two gradients), roughly unit amplitude
vec3 flowNoise(vec3 p) {
  return cross(snoiseGrad(p), snoiseGrad(p + vec3(31.416, -47.853, 12.679))) * 0.12;
}
`;

export const velocityShader = /* glsl */ `
uniform sampler2D tSeed;
uniform sampler2D tA;
uniform sampler2D tB;
uniform sampler2D xA;
uniform sampler2D xB;
uniform vec4 uA[7];
uniform vec4 uB[7];
uniform mat4 uMatA;
uniform mat4 uMatB;
uniform float uBlend;
uniform float uReduced;
uniform mat4 uVP;          // view projection (actual camera)
uniform vec3 uCamPos;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform vec3 uCamBack;     // unit vector from pivot toward camera
uniform vec3 uPivot;
uniform vec4 uPtr;         // x, y (CSS px, y up), active 0..1, radius px
uniform vec2 uPtrVel;      // px/s screen, y up
uniform float uWindOn;
uniform vec4 uShock[3];    // x, y (CSS px, y up), start time, strength
uniform float uScrollV;
uniform float uPxScale;    // viewport height / 900
// modes: 0 live, 1 loader, 2 gravity/rebuild
uniform float uMode;
uniform float uFill;
uniform vec4 uLoad;        // stream x (world), reservoir y (world), A local minY, A local maxY
uniform sampler2D tRelease; // 256 x 1: time each fill level was released (1e9 = not yet)
uniform float uMorphTime;  // advances only while the blend moves, so a parked morph stops churning
uniform float uFlip;       // 1: departure-board flip between two digit forms
uniform float uAttach;
uniform float uKeyMode;
uniform float uGravity;
uniform float uSnap;      // 1: jump to target this step, 2: zero velocity

${'__COMMON__'}
${'__NOISE__'}

vec3 resolve(sampler2D t, sampler2D x, vec4 F[7], mat4 M, float rank, vec3 h, out vec4 raw, out vec3 local, out float dust) {
  raw = vec4(0.0); local = vec3(0.0); dust = 0.0;
  if (rank >= F[0].x) { dust = 1.0; return dustTarget(h, uTime); }
  float W = F[0].y;
  ivec2 c = ivec2(int(mod(rank, W)), int(floor(rank / W)));
  raw = texelFetch(t, c, 0);
  vec3 p = raw.xyz;
  float tint = floor(raw.w);
  float eff = F[0].z;
  if (tint >= 3.5) {
    vec4 ax = texelFetch(x, c, 0);
    float f = smoothstep(ax.w - 0.004, ax.w + 0.004, F[0].w);
    vec3 alt = ax.xyz;
    if (F[1].x != 0.0) {
      float a = uTime * F[1].x * (0.55 + 0.9 * h.y);
      float cs = cos(a), sn = sin(a);
      alt.xz = mat2(cs, sn, -sn, cs) * alt.xz;
    }
    p = mix(alt, p, f);
  } else if (eff > 0.5 && eff < 6.5) {
    vec4 ax = texelFetch(x, c, 0);
    if (eff < 1.5 && tint > 2.5) {
      float region = ax.a;
      float pl = F[1].y; // local units per px
      if (region > 0.5 && region < 2.5) {
        // traffic: red grains flow to the vanishing point, white grains toward the viewer, wrapping
        vec2 vp = F[2].zw;
        vec2 dir = normalize(vp - p.xy + 1e-4) * (region < 1.5 ? 1.0 : -1.0);
        float ph = fract(uTime * 18.0 / 70.0 * (0.7 + 0.6 * h.x) + h.z);
        p.xy += dir * (ph - 0.5) * 70.0 * pl;
      } else if (region > 2.5 && region < 3.5) {
        p.x += sin(uTime * 1.885 + p.x / pl * 0.012 + p.y / pl * 0.004) * 4.0 * pl;
      }
    } else if (eff > 2.5 && eff < 3.5 && ax.w > 0.5) {
      // pillar top: grains keep rising into it and falling back
      float ph = fract(uTime * 0.32 * (0.6 + 0.8 * h.x) + h.z);
      p.y += sin(ph * 3.14159265) * ax.x * (0.4 + 0.6 * h.y);
      p.xz += (h.yx - 0.5) * ax.x * 0.25 * sin(ph * 3.14159265);
    } else if (eff > 5.5 && eff < 6.5 && rank >= F[2].w) {
      // venture growth: the base heap swells to 1.357x while the extra grains land
      float k = mix(1.0 / 1.357, 1.0, F[2].x);
      p *= k;
    } else if (eff > 3.5 && eff < 4.5 && ax.x > 2.5) {
      // village walkers: ax.y walker id, path parameter = phase0 - id * gap
      float s = clamp(F[2].x - ax.y * 0.012, 0.0, 1.0);
      p.x = mix(-1.0, 1.0, s) * F[2].z;
      p.z = (0.32 * sin(s * 7.2 + 0.4) + 0.12 * sin(s * 17.0)) * F[2].z + ax.z;
      p.y = ax.w;
    }
  }
  local = p;
  return (M * vec4(p, 1.0)).xyz;
}

float orderKey(vec3 lp, float rank, vec4 F[7]) {
  float wa = F[3].w, wr = F[4].x, wi = F[4].y;
  float ka = clamp((dot(lp, F[3].xyz) - F[5].x) / max(1e-4, F[5].y - F[5].x), 0.0, 1.0);
  float kr = clamp(length(lp - F[6].xyz) / max(1e-4, F[6].w), 0.0, 1.0);
  float ki = rank / max(1.0, F[0].x);
  return (wa * ka + wr * kr + wi * ki) / max(1e-4, wa + wr + wi);
}

float zJitter(vec3 h2, float sigma) {
  if (sigma <= 0.0) return 0.0;
  if (h2.x < 0.55) return (h2.y - 0.5) * 12.0;
  return sqrt(-2.0 * log(max(1e-4, h2.y))) * cos(6.2831853 * h2.z) * sigma;
}

void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  float rank = texelFetch(tSeed, ij, 0).r;
  vec4 P = texelFetch(texturePosition, ij, 0);
  vec4 V = texelFetch(textureVelocity, ij, 0);
  vec3 p = P.xyz;
  vec3 v = V.xyz;
  vec3 h = hash3(uvec3(ij, 7u));
  vec3 h2 = hash3(uvec3(ij, 131u));
  vec3 h3 = hash3(uvec3(ij, 977u));

  vec4 rawA, rawB; vec3 locA, locB; float dA, dB;
  vec3 TA = resolve(tA, xA, uA, uMatA, rank, h, rawA, locA, dA);
  vec3 TB = resolve(tB, xB, uB, uMatB, rank, h, rawB, locB, dB);
  TA += uCamBack * zJitter(h2, uA[1].z);
  TB += uCamBack * zJitter(h2, uB[1].z);

  // stagger: delay from the destination form's order (DESIGN 5.5)
  // order: half from where the grain leaves, half from where it lands (text leaves left to right, piles land bottom up)
  float ordA = dA > 0.5 ? h.y : orderKey(locA, rank, uA);
  float ordB = dB > 0.5 ? h.y : orderKey(locB, rank, uB);
  ordB = mix(ordA, ordB, 0.55);
  float hw = uB[4].z, ow = uB[4].w;
  float delay = hw * h.x + ow * ordB;
  float win = max(0.04, 1.0 - hw - ow);
  float lt = clamp((uBlend - delay) / win, 0.0, 1.0);
  lt = lt * lt * lt * (lt * (lt * 6.0 - 15.0) + 10.0);

  vec3 T;
  float flowGrain = 0.0;
  float flipJump = 0.0;
  if (uReduced > 0.5) {
    T = lt < 0.5 ? TA : TB;
  } else if (uFlip > 0.5) {
    // split-flap: the old row falls away and fades, the new row drops in from above
    float drop = 90.0 * uPxScale;
    if (lt < 0.5) { float u = lt * 2.0; T = TA - uCamUp * u * u * drop; }
    else { float u = (lt - 0.5) * 2.0; float e = 1.0 - (1.0 - u) * (1.0 - u); T = TB + uCamUp * (1.0 - e) * drop; }
    flipJump = (lt > 0.3 && lt < 0.7) ? 1.0 : 0.0;
  } else {
    vec3 d = TB - TA;
    float L = length(d);
    T = mix(TA, TB, lt);
    if (L > 0.5 && lt > 0.0 && lt < 1.0) {
      vec3 dn = d / L;
      vec3 perp = normalize(cross(dn, uCamBack) + 1e-5);
      float ang = h3.x * 6.2831853;
      perp = perp * cos(ang * 0.35) + cross(dn, perp) * sin(ang * 0.35);
      float off = (40.0 + 140.0 * h3.y) * uPxScale * smoothstep(0.0, 60.0, L);
      vec3 c1 = TA + d / 3.0 + perp * off;
      vec3 c2 = TA + d * (2.0 / 3.0) + perp * off;
      float u = lt, iu = 1.0 - lt;
      T = iu * iu * iu * TA + 3.0 * iu * iu * u * c1 + 3.0 * iu * u * u * c2 + u * u * u * TB;
      // shared swirl around the view axis through the pivot
      float sw = 4.0 * lt * (1.0 - lt) * 0.9 * smoothstep(0.0, 120.0, L);
      vec3 rel = T - uPivot;
      float rx = dot(rel, uCamRight), ry = dot(rel, uCamUp);
      float cs = cos(sw), sn = sin(sw);
      T += uCamRight * (cs * rx - sn * ry - rx) + uCamUp * (sn * rx + cs * ry - ry);
      T += flowNoise(T * 0.004 + vec3(0.0, 0.0, uMorphTime * 0.3)) * 60.0 * uPxScale * sin(3.14159265 * lt);
    }
    // idle breath: 0.8 px curl at 0.15 Hz, text stays crisp
    T += flowNoise(T * 0.006 + vec3(uTime * 0.15, 0.0, 0.0)) * 0.8;
  }

  // loader: name fills like a mould from a single stream (DESIGN 6.0)
  if (uMode > 0.5 && uMode < 1.5 && dA < 0.5 && uReduced < 0.5) {
    float ny = clamp((locA.y - uLoad.z) / max(1e-4, uLoad.w - uLoad.z), 0.0, 1.0);
    if (h2.z >= 0.16) {
      // a thin stream from top centre: each fill level is released at a recorded time, its grains drop
      // straight down the 12 px column to their height, then slide sideways into the mould
      float key = ny * 0.94 + h.x * 0.06;
      float tRel = texelFetch(tRelease, ivec2(int(clamp(key, 0.0, 1.0) * 255.0), 0), 0).r;
      float s = clamp((uTime - tRel) / 0.7, 0.0, 1.0);
      float sx = uLoad.x + (h.y - 0.5) * 12.0 * uPxScale;
      vec3 res = vec3(sx, uLoad.y + 30.0 + h.z * 500.0, 0.0);
      if (s <= 0.0) T = res;
      else if (s < 0.55) {
        float u = s / 0.55;
        T = vec3(sx, mix(res.y, TA.y, u * u), 0.0);
      } else {
        float u = (s - 0.55) / 0.45;
        u = u * u * (3.0 - 2.0 * u);
        T = vec3(mix(sx, TA.x, u), TA.y, mix(0.0, TA.z, u));
      }
      flowGrain = s < 1.0 ? 1.0 : 0.0;
    }
  }

  // attachment (gravity collapse / rebuild)
  float a = 1.0;
  if (uMode > 1.5) {
    float ny = clamp(dot(mix(locA, locB, lt) - mix(uA[6].xyz, uB[6].xyz, lt), vec3(0.0, 1.0, 0.0)) / max(1.0, mix(uA[6].w, uB[6].w, lt)) * 0.5 + 0.5, 0.0, 1.0);
    if (dA > 0.5 && dB > 0.5) ny = h.y;
    float key = uKeyMode < 0.5 ? (1.0 - ny) * 0.8 + h.x * 0.2 : (1.0 - h2.x) * 0.82 + h.x * 0.18;
    float w = 0.22;
    a = clamp((uAttach * (1.0 + w) - key) / w, 0.0, 1.0);
    a = a * a * (3.0 - 2.0 * a);
    if (uKeyMode > 0.5 && a > 0.0 && a < 1.0 && uReduced < 0.5) {
      float th = a * 7.0 + h.z * 6.2831853;
      float r = 70.0 * uPxScale * (1.0 - a);
      T += vec3(cos(th) * r, 0.0, sin(th) * r);
    }
  }

  // springs: k 38 with per grain 26..52, c 7.5, stiffer beyond 220 px
  float k = 38.0 * (0.684 + 0.684 * h.y);
  float c = 7.5;
  if (flowGrain > 0.5) { k *= 5.0; c *= 2.2; }
  if (flipJump > 0.5) { k *= 9.0; c *= 3.0; }
  vec3 disp = T - p;
  if (dot(disp, disp) > 48400.0 * uPxScale * uPxScale) k *= 3.0;
  if (uReduced > 0.5) { k = 420.0; c = 41.0; }
  // damping is applied implicitly below (stable at any dt)
  vec3 accS = disp * k;
  vec3 accF = vec3(0.0, -uGravity, 0.0);
  accF.z += -p.z * 1.5;
  vec3 dampF = vec3(0.35, 0.35, 2.4);
  float near = 1.0 - smoothstep(160.0, 420.0, abs(p.z));
  float slot = pileSlot(mix(TA, TB, lt).x);
  if (uFloor.z > 0.5) {
    // funnel toward this grain's slot column while falling (pile keeps letter mounds, no bright columns)
    accF.x += (slot - p.x) * 30.0 * near;
    dampF.x = 0.35 + 10.0 * near;
  }
  vec3 acc = mix(accF, accS, a);
  vec3 damp = mix(dampF, vec3(c), a);
  // screen-space interaction
  vec4 clip = uVP * vec4(p, 1.0);
  float depth = max(1.0, clip.w);
  vec2 sp = (clip.xy / clip.w * 0.5 + 0.5) * uRes;
  float pxw = depth / uView.w; // world units per CSS px at this depth
  float alive = 1.0 - uReduced;

  if (alive > 0.0 && uWindOn > 0.0 && clip.w > 0.0) {
    vec2 dv = sp - uPtr.xy;
    float d = length(dv);
    vec2 dir = dv / max(1e-3, d);
    // repel field keeps a hole open while the cursor rests
    if (uPtr.z > 0.0 && d < uPtr.w) {
      float f = 2600.0 * pow(1.0 - d / uPtr.w, 2.0) * uPtr.z;
      acc += (uCamRight * dir.x + uCamUp * dir.y) * f * pxw;
    }
    // wind along the pointer's motion, with turbulence so grains swirl
    float wf = exp(-pow(d / 160.0, 2.0)) * uPtr.z;
    if (wf > 0.003) {
      vec2 imp = uPtrVel * 0.035 * 60.0 * wf;
      acc += (uCamRight * imp.x + uCamUp * imp.y) * pxw;
      acc += flowNoise(p * 0.01 + vec3(uTime * 0.7)) * length(imp) * 0.8 * pxw;
    }
    // shock rings: 1400 px/s, 70 px thick, 1100 ms, impulse ~1100 px/s and +300 toward camera
    for (int i = 0; i < 3; i++) {
      vec4 s = uShock[i];
      float age = uTime - s.z;
      if (age > 0.0 && age < 1.1) {
        vec2 sd = sp - s.xy;
        float dd = length(sd);
        float band = exp(-pow((dd - age * 1400.0) / 35.0, 2.0));
        float fade = (1.0 - age / 1.1); fade *= fade;
        vec2 sdir = sd / max(1e-3, dd);
        acc += (uCamRight * sdir.x + uCamUp * sdir.y) * 22000.0 * band * fade * s.w * pxw * (0.7 + 0.6 * h3.z);
        acc += uCamBack * 6800.0 * band * fade * s.w * pxw * (0.5 + h.z);
      }
    }
    // scroll wind: fast scrolling throws dust
    float sv = clamp(uScrollV, -900.0, 900.0);
    acc += uCamUp * sv * 0.15 * 7.0 * pxw * (dA * dB * 1.6 + 0.4);
    if (abs(sv) > 4.0) acc += flowNoise(p * 0.005 + vec3(0.0, uTime * 0.4, 0.0)) * abs(sv) * 0.3 * pxw;
  }
  // near-plane repel: fly through clouds of light
  if (alive > 0.0 && depth < 420.0) {
    vec2 rd = sp - uRes * 0.5;
    vec2 rn = rd / max(1.0, length(rd));
    acc += (uCamRight * rn.x + uCamUp * rn.y) * 5200.0 * pow(1.0 - depth / 420.0, 2.0);
  }

  v = (v + acc * uDt) / (1.0 + damp * uDt);
  float s2 = dot(v, v);
  if (s2 > 36.0e6) v *= 6000.0 / sqrt(s2);

  // floor contact (pile): restitution 0.15, friction 0.6
  if (uFloor.z > 0.5 && a < 0.98) {
    float fl = floorAt(p, h2.x);
    if (p.y + v.y * uDt < fl && v.y < 0.0) {
      float impact = -v.y;
      float e = 4.0;
      float slope = (pileH(p.x + e) - pileH(p.x - e)) / (2.0 * e) * pow(h2.x, 0.75);
      v.y = impact * 0.15 * (0.5 + h.z);
      if (v.y < 40.0) v.y = 0.0;
      v.x += ((h.x - 0.5) * 0.35 - slope * 0.4) * impact;
      v.z += (h3.y - 0.5) * 0.2 * impact;
      v.xz *= 0.6;
    }
    if (p.y <= fl + 1.0) { v.xz *= pow(0.01, uDt); v.x += clamp(slot - p.x, -80.0, 80.0) * 2.5 * near; }
  }

  if (!(abs(v.x) < 1e5 && abs(v.y) < 1e5 && abs(v.z) < 1e5)) v = vec3(0.0);
  if (uSnap > 1.5) v = vec3(0.0);
  else if (uSnap > 0.5 && a > 0.5) v = (T - p) / uDt;
  gl_FragColor = vec4(v, floor(lt * 255.0 + 0.5) + a * 0.99);
}
`;

export const positionShader = /* glsl */ `
uniform sampler2D tSeed;
uniform float uMode;
${'__COMMON__'}
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec4 P = texelFetch(texturePosition, ij, 0);
  vec4 V = texelFetch(textureVelocity, ij, 0);
  vec3 p = P.xyz + V.xyz * uDt;
  float a = fract(V.w) / 0.99;
  float rank = texelFetch(tSeed, ij, 0).r;
  // pure dust wraps around its drift volume: carry the grain across with its target
  if (a > 0.98 && rank >= max(uCA, uCB)) {
    vec3 h = hash3(uvec3(ij, 7u));
    vec2 w0 = dustWrap(h, uTime - uDt), w1 = dustWrap(h, uTime);
    if (w0 != w1) p += dustTarget(h, uTime) - dustTarget(h, uTime - uDt);
  }
  if (uFloor.z > 0.5 && a < 0.98) {
    vec3 h2 = hash3(uvec3(ij, 131u));
    float fl = floorAt(p, h2.x);
    if (p.y < fl) p.y = fl;
  }
  if (!(abs(p.x) < 1e6 && abs(p.y) < 1e6 && abs(p.z) < 1e6)) p = vec3(0.0, 0.0, -1500.0);
  gl_FragColor = vec4(p, 1.0);
}
`;

export function buildSimShaders() {
  return {
    velocity: velocityShader.replace('__COMMON__', common).replace('__NOISE__', noise),
    position: positionShader.replace('__COMMON__', common),
  };
}
