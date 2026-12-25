// Receipts: eight results cast as 30 metre metal numerals, standing in black water. The camera flies through each one to find the next.
// Rail: P = figures passed. P=k is the hold on figure k, k+.55 is the instant the lens is inside it, k+1 the next hold.
const H = 30, UP = 721, SC = H / UP, DEP = 9, BEV = 1.05, RND = 0.32;
const FIGS = [
  { t: '4', m: 'steel', gate: [224, 338], az: 2, yaw: -19 },
  { t: '6', m: 'bronze', gate: [247, 238], az: -6, yaw: 17 },
  { t: '1', m: 'gold', gate: [84, 300], az: 5, yaw: -22 },
  { t: '5', m: 'alu', gate: [512, 250], az: -9, yaw: 18 },
  { t: '80', m: 'black', split: 1, gy: 11, az: 4, yaw: -15 },
  { t: '2', m: 'copper', gate: [98, 398], az: -5, yaw: 19 },
  { t: '15', m: 'alu', split: 1, gy: 13, az: 6, yaw: -16 },
  { t: '100', m: 'steel', gate: [240, 359.5], of: 1, az: -4, yaw: 11 } // straight through the middle zero,
];
// f0, face roughness, anisotropy, patina, bevel polish
const METAL = {
  steel: { f0: [0.40, 0.42, 0.46], r: 0.15, an: 2.6, pat: 0.85, tilt: 0.055 },
  bronze: { f0: [0.70, 0.38, 0.18], r: 0.17, an: 1.9, pat: 1.0, tilt: 0.045 },
  gold: { f0: [1.05, 0.70, 0.26], r: 0.13, an: 2.4, pat: 0.45, tilt: 0.045 },
  alu: { f0: [0.64, 0.66, 0.69], r: 0.20, an: 3.4, pat: 0.4, tilt: 0.085 },
  black: { f0: [0.27, 0.29, 0.34], r: 0.09, an: 1.6, pat: 0.7, tilt: 0.028 },
  copper: { f0: [0.82, 0.40, 0.25], r: 0.16, an: 2.4, pat: 0.8, tilt: 0.05 },
};

/* ---- outlines to bevelled solids ---- */
function contours(d, sub) {
  const cs = []; let r, x = 0, y = 0;
  for (const c of d) {
    if (c[0] === 'M') cs.push(r = [[x = c[1], y = c[2]]]);
    else if (c[0] === 'L') r.push([x = c[1], y = c[2]]);
    else { for (let i = 1; i <= sub; i++) { const t = i / sub, a = (1 - t) * (1 - t), b = 2 * t * (1 - t); r.push([a * x + b * c[1] + t * t * c[3], a * y + b * c[2] + t * t * c[4]]); } x = c[3]; y = c[4]; }
  }
  return cs.map((q) => { q = q.map((p) => [p[0] * SC, p[1] * SC]); const f = q[0], l = q[q.length - 1]; if (Math.hypot(f[0] - l[0], f[1] - l[1]) < 1e-4) q.pop(); return q.reverse(); }); // material on the left, so (dy,-dx) points out of the metal
}
function solid(THREE, cs, depth = DEP, bev = BEV) {
  const hyp = Math.hypot, turn = (r, i) => { const n = r.length, a = r[(i + n - 1) % n], b = r[i], c = r[(i + 1) % n]; const ax = b[0] - a[0], ay = b[1] - a[1], bx = c[0] - b[0], by = c[1] - b[1]; return Math.atan2(ax * by - ay * bx, ax * bx + ay * by); };
  // bevel profile: a chamfer with rolled edges [inset, height, normal angle]
  const prof = [], ro = 0.34 * bev, L = bev - ro; const N1 = 4; for (let i = 0; i <= N1; i++) { const a = (i / N1) * 0.72; prof.push([ro * (1 - Math.cos(a)) * (0.293 / (1 - Math.cos(0.72))), ro * Math.sin(a) * (0.707 / Math.sin(0.72)), a]); }
  for (let i = 0; i <= N1; i++) { const a = 0.85 + (i / N1) * (Math.PI / 2 - 0.85), u = i / N1; prof.push([bev - ro * 0.707 * (1 - Math.sin(u * 1.5708)), bev - ro * 0.293 * Math.cos(u * 1.5708) ** 2, a]); }
  const pos = [], nor = [], att = [], idx = [], lens = [0, 1, 1], rims = [], face = [];
  const all = cs.map((r0) => {
    let r = r0.slice(); // fold tiny edges between two corners into one corner
    for (let i = 0; i < r.length; i++) { const j = (i + 1) % r.length; if (hyp(r[i][0] - r[j][0], r[i][1] - r[j][1]) < 0.55 && Math.abs(turn(r, i)) > 0.44 && Math.abs(turn(r, j)) > 0.44) { r[i] = [(r[i][0] + r[j][0]) / 2, (r[i][1] + r[j][1]) / 2]; r.splice(j, 1); i--; } }
    const cor = r.map((p, i) => { const t = turn(r, i); return Math.abs(t) > 0.44 ? { p, k: Math.max(bev * Math.tan(Math.min(1.3, Math.max(0, t) / 2)), RND * Math.tan(Math.min(1.36, Math.abs(t) / 2))) + 0.12 } : null; });
    const cl = cor.filter(Boolean); let q = []; r.forEach((p, i) => { if (cor[i] || !cl.some((c) => hyp(c.p[0] - p[0], c.p[1] - p[1]) < c.k)) q.push({ p, c: !!cor[i], k: cor[i] ? cor[i].k : 0 }); });
    const o = []; q.forEach((a, i) => { const b = q[(i + 1) % q.length]; o.push(a); const l = hyp(b.p[0] - a.p[0], b.p[1] - a.p[1]), s = a.k, e = l - b.k, n = Math.floor((e - s) / 1.6); for (let j = 1; j <= n; j++) { const u = (s + ((e - s) * j) / (n + 1)) / l; o.push({ p: [a.p[0] + (b.p[0] - a.p[0]) * u, a.p[1] + (b.p[1] - a.p[1]) * u] }); } });
    return o;
  });
  const segs = []; all.forEach((o) => o.forEach((a, i) => segs.push([a.p, o[(i + 1) % o.length].p])));
  const open = (x, y, nx, ny) => { let s = 0, w = 0; for (let k = -5; k <= 5; k++) { const a = k * 0.27, dx = nx * Math.cos(a) - ny * Math.sin(a), dy = ny * Math.cos(a) + nx * Math.sin(a); let best = 99; for (const [A, B] of segs) { const ex = B[0] - A[0], ey = B[1] - A[1], den = dx * ey - dy * ex; if (Math.abs(den) < 1e-6) continue; const qx = A[0] - x, qy = A[1] - y, t = (qx * ey - qy * ex) / den, u = (qx * dy - qy * dx) / den; if (t > 0.03 && t < best && u >= 0 && u <= 1) best = t; } const c = Math.cos(a); s += c * (best > 60 ? 1 : 1 - Math.exp(-best / 13)); w += c; } return s / w; };
  const zs = depth / 2;
  all.forEach((o, ci) => {
    const n = o.length, ring = []; let len = 0;
    o.forEach((a, i) => {
      const A = o[(i + n - 1) % n].p, B = a.p, C = o[(i + 1) % n].p; let x0 = B[0] - A[0], y0 = B[1] - A[1], x1 = C[0] - B[0], y1 = C[1] - B[1]; const l0 = hyp(x0, y0), l1 = hyp(x1, y1); x0 /= l0; y0 /= l0; x1 /= l1; y1 /= l1;
      const n0 = [y0, -x0], n1 = [y1, -x1], dt = Math.max(-0.96, n0[0] * n1[0] + n0[1] * n1[1]), m = [(n0[0] + n1[0]) / (1 + dt), (n0[1] + n1[1]) / (1 + dt)], t = Math.atan2(x0 * y1 - y0 * x1, x0 * x1 + y0 * y1), l = hyp(...m), ao = open(B[0], B[1], m[0] / l, m[1] / l);
      if (!a.c) ring.push({ P: B, m, n: [m[0] / l, m[1] / l], s: len, ao, T: 0 });
      else { const K = Math.max(4, Math.ceil(Math.abs(t) / 0.25)), a0 = Math.atan2(n0[1], n0[0]); for (let k = 0; k <= K; k++) { const b = a0 + (t * k) / K; ring.push({ P: B, m, n: [Math.cos(b), Math.sin(b)], s: len + (k / K - 0.5) * 0.2, ao, T: Math.sign(t) }); } }
      len += l1;
    });
    ring.push({ ...ring[0], s: ring[0].s + len }); lens[ci] = len; rims.push(ring.map((q) => [q.P[0], q.P[1], q.s / len]));
    const put = (q, d) => (!q.T ? [q.P[0] - q.m[0] * d, q.P[1] - q.m[1] * d] : q.T > 0 ? (d < RND ? [q.P[0] - q.m[0] * RND + q.n[0] * (RND - d), q.P[1] - q.m[1] * RND + q.n[1] * (RND - d)] : [q.P[0] - q.m[0] * d, q.P[1] - q.m[1] * d]) : [q.P[0] + q.m[0] * RND - q.n[0] * (RND + d), q.P[1] + q.m[1] * RND - q.n[1] * (RND + d)]);
    const rows = []; for (let i = prof.length - 1; i >= 0; i--) rows.push([prof[i][0], -(zs - bev + prof[i][1]), -prof[i][2]]); for (const z of [-0.42, 0, 0.42]) rows.push([0, z * depth * 0.6, 0]); for (const p of prof) rows.push([p[0], zs - bev + p[1], p[2]]);
    const base = pos.length / 3, w = ring.length;
    for (const [d, z, a] of rows) for (const q of ring) { const p = put(q, d), c = Math.cos(a); pos.push(p[0], p[1], z); nor.push(q.n[0] * c, q.n[1] * c, Math.sin(a)); const g = Math.abs(z) / zs; att.push(q.s / len, ci, q.ao + (1 - q.ao) * g ** 5 * 0.8, d / bev); }
    for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < w - 1; i++) { const p = base + j * w + i, q = p + w; idx.push(p, p + 1, q, p + 1, q + 1, q); }
    const loop = []; for (let i = 0; i < w - 1; i++) { const p = put(ring[i], bev), z = loop[loop.length - 1]; if (!z || hyp(z[0] - p[0], z[1] - p[1]) > 1e-3) loop.push(p); } face.push(loop);
  });
  const v = face.map((l) => l.map((p) => new THREE.Vector2(p[0], p[1]))); const tri = THREE.ShapeUtils.triangulateShape(v[0], v.slice(1)); const flat = face.flat();
  for (const s of [1, -1]) { const b = pos.length / 3; for (const p of flat) { pos.push(p[0], p[1], zs * s); nor.push(0, 0, s); att.push(0, 0, 1, 2); } for (const t of tri) s > 0 ? idx.push(b + t[0], b + t[1], b + t[2]) : idx.push(b + t[0], b + t[2], b + t[1]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aE', new THREE.Float32BufferAttribute(att, 4)); g.setIndex(idx); g.computeBoundingSphere(); g.computeBoundingBox(); g.boundingSphere.radius += 2;
  return { g, lens, rims };
}

/* ---- shared air: haze with the light of the far lamps scattered into it ---- */
const AIR = `
uniform vec3 uGP[6]; uniform vec3 uGC[6]; uniform float uSig;
vec3 air(vec3 o,vec3 d,float D){ vec3 s=vec3(.0040,.0052,.0092)*(1.-exp(-D*uSig))*(1.+1.6*exp(-max(d.y,0.)*7.));
  for(int i=0;i<6;i++){ vec3 q=o-uGP[i]; float b=dot(d,q), c2=max(dot(q,q)-b*b,0.)+45., c=sqrt(c2); s+=uGC[i]*atan(D*c,c2+b*(D+b))/c; } return s; }
vec3 haze(vec3 c,vec3 w){ vec3 d=w-cameraPosition; float D=length(d); return c*exp(-D*uSig)+air(cameraPosition,d/D,D); }`;

export default {
  id: 'numerals',
  async create({ THREE, phone, rest, tex, base, reflector, remap, smooth, lerp, noise }) {
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 1, 0.12, 900);
    const [data, patina, brush, marks] = await Promise.all([fetch(new URL('media/w3/numerals-shapes.json', new URL(base || './', location.href))).then((r) => r.json()), ...['patina', 'brush', 'marks'].map((n) => tex(`media/w3/numerals-${n}.webp`, { repeat: true, aniso: phone ? 4 : 8 }))]);
    const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), U = (v) => ({ value: v });
    const geo = {}; for (const ch of Object.keys(data.glyphs)) { geo[ch] = solid(THREE, contours(data.glyphs[ch].d, phone ? 5 : 7)); await rest(); }

    /* the studio, in each figure's own frame: softboxes [centre, looks at, half width, half height, colour] */
    const NB = 9, STUDIO = [
      [[-34, 58, 74], [0, 10, 0], 30, 7.5, [6.6, 6.3, 6.0]], // overhead key, behind the lens
      [[46, 20, 58], [0, 14, 0], 2.2, 30, [4.2, 5.6, 8.4]], // cool strip
      [[33, 11, -30], [0, 12, 0], 5, 22, [30, 13.5, 4.6]], // sodium kicker, behind
      [[-38, 24, -26], [0, 14, 0], 4, 30, [5, 7.4, 12]], // cold rim
      [[-62, 15, 14], [0, 14, 0], 1.5, 20, [17, 7.4, 2.4]], // low warm strip
      [[0, 20, 60], [0, 15, 0], 9, 5, [0, 0, 0]], // the finger's softbox
      [[64, 17, 9], [0, 15, 0], 1.3, 27, [9, 11, 15]], // side strip: the long line down every right bevel
      [[0, 76, 10], [0, 12, 0], 30, 1.6, [9, 10.5, 13]], // top strip: the line along every upper bevel
      [[0, 44, 92], [0, 12, 0], 2.0, 60, [9.5, 9.8, 10.4], 0.62], // the leaning tube that sweeps across the faces as you travel
    ];
    const C = { uGP: U(Array.from({ length: 6 }, () => V3())), uGC: U(Array.from({ length: 6 }, () => V3())), uSig: U(0.0052), uBC: U([]), uBU: U([]), uBV: U([]), uBN: U([]), uBH: U([]), uBL: U([]), uPat: U(patina), uBr: U(brush), uMk: U(marks), uMir: U(0) };
    const aim = (i, c, at) => { const tl = STUDIO[i][5] || 0; const n = C.uBN.value[i].subVectors(at, c).normalize(), u = C.uBU.value[i].set(0, 1, 0).cross(n).normalize(); C.uBV.value[i].crossVectors(n, u); if (tl) { u.applyAxisAngle(n, tl); C.uBV.value[i].applyAxisAngle(n, tl); } C.uBC.value[i].copy(c); };
    STUDIO.forEach(([c, at, w, h, l], i) => { for (const k of ['uBC', 'uBU', 'uBV', 'uBN']) C[k].value.push(V3()); C.uBH.value.push(new THREE.Vector2(w, h)); C.uBL.value.push(V3(...l)); aim(i, V3(...c), V3(...at)); });

    const vs = `in vec4 aE; centroid out vec3 vW,vL,vN,vO,vV; centroid out vec4 vE; uniform vec4 uFr; uniform float uBell;
      void main(){ vec3 p=position; vE=aE; vO=p; p.z+=uBell*sin(p.y*.21)*1.6; vec4 f=uFr; mat4 M=modelMatrix;
      #ifdef USE_INSTANCING
        M=modelMatrix*instanceMatrix; float sc=length(M[0].xyz); f=vec4(M[3].x,M[3].z,M[0].x/sc,M[2].x/sc); vO+=vec3(M[3].x,0.,M[3].z)*.37;
      #endif
        vec4 w=M*vec4(p,1.); vW=w.xyz; mat3 R=mat3(f.z,0.,f.w, 0.,1.,0., -f.w,0.,f.z); vL=R*(w.xyz-vec3(f.x,0.,f.y)); vV=R*(cameraPosition-w.xyz); vN=normal; gl_Position=projectionMatrix*viewMatrix*w; }`;
    const fs = `precision highp float; centroid in vec3 vW,vL,vN,vO,vV; centroid in vec4 vE; out vec4 o; ${AIR}
      uniform vec3 uBC[${NB}],uBU[${NB}],uBV[${NB}],uBN[${NB}],uBL[${NB}]; uniform vec2 uBH[${NB}]; uniform vec3 uF0; uniform vec4 uM; uniform vec3 uLen,uHit; uniform vec4 uRing; uniform float uMir,uLit; uniform sampler2D uPat,uBr,uMk;
      float F(float z){ return z/sqrt(1.+z*z)*.5; }
      vec3 studio(vec3 P,vec3 R,vec3 T,vec3 B,vec2 r){ vec3 s=vec3(0);
        for(int i=0;i<${NB};i++){ vec3 n=uBN[i]; float dn=-dot(R,n); if(dn<.03) continue; vec3 d=uBC[i]-P; float t=-dot(d,n)/dn; if(t<=0.) continue; vec3 q=R*t-d; float x=dot(q,uBU[i]), y=dot(q,uBV[i]);
          float wx=t*(r.x*abs(dot(T,uBU[i]))+r.y*abs(dot(B,uBU[i])))+.3, wy=t*(r.x*abs(dot(T,uBV[i]))+r.y*abs(dot(B,uBV[i])))+.3; vec2 h=uBH[i];
          s+=uBL[i]*(F((x+h.x)/wx)-F((x-h.x)/wx))*(F((y+h.y)/wy)-F((y-h.y)/wy))*smoothstep(.03,.3,dn); }
        float g=max(r.x,r.y); float up=smoothstep(-.12-g*.5,.1+g*.5,R.y); // horizon over black water, cold sky, warm side
        s+=mix(vec3(.004,.005,.008),vec3(.030,.042,.070)*(.35+1.5*exp(-max(R.y,0.)*3.5))+vec3(.16,.066,.022)*exp(-max(R.y,0.)*5.)*max(0.,R.x*.8-R.z*.5),up); return s; }
      void main(){ vec3 N=normalize(vN), V=normalize(vV); float D=length(cameraPosition-vW); float k=vE.w; float face=smoothstep(.97,1.05,k), bev=smoothstep(.02,.2,k)*(1.-face), side=1.-smoothstep(.0,.2,k);
        vec2 uv=face>.5||abs(N.z)>.75? vO.xy : vec2(vO.z*1.3+vO.x*.2,vO.y+vO.x*.6);
        vec3 T=face>.5? vec3(1,0,0) : bev>.5? normalize(vec3(-N.y,N.x,1e-4)) : vec3(0,0,1); T=normalize(T-N*dot(T,N)); vec3 B=cross(N,T);
        float p1=texture(uPat,uv*.021+.13).r, p2=texture(uPat,uv*.087).r, pat=clamp((p1*.62+p2*.38-.5)*2.1+.5,0.,1.);
        float b1=.5,b2=.5,mk=0.; if(uMir<.5){ b1=texture(uBr,uv*vec2(.017,.034)).r; b2=texture(uBr,uv*vec2(.06,.17)).r; mk=texture(uMk,uv*.083).r; mk=max(mk,texture(uMk,uv.yx*.031+.4).r*.7); }
        float tilt=((b1-.5)*.9+(b2-.5))*uM.w*(face+side*.7);
        vec2 un=vec2(sin(vO.x*.33+vO.y*.21+1.),sin(vO.y*.27-vO.x*.19))*.009+vec2(sin(vO.y*.83+vO.x*.4),sin(vO.x*.71+vO.y*.63+2.))*.004; // cast plates are never quite flat
        N=normalize(N+B*tilt+(T*un.x+B*un.y)*(face+side)+(T-B)*mk*.03*face+T*(p2-.5)*.03*bev);
        float R0=mix(uM.x,.055,bev); R0+=(1.-pat)*uM.z*.11*(1.-bev*.7)+mk*.10; vec3 dn=fwidth(normalize(vN)); float thin=min(dot(dn,dn),.6); R0=sqrt(R0*R0+thin*.12); vec2 r=vec2(R0,R0*mix(1.+(uM.y-1.)*.55,1.3,bev))*.48;
        vec3 R=reflect(-V,N); float nv=max(dot(N,V),0.); float fr=pow(1.-nv,5.);
        vec3 f0=uF0*mix(1.,.50+.62*pat,uM.z*(1.-bev)); f0*=1.+bev*.35; vec3 Fz=f0+(1.-f0)*fr*.7;
        float ao=vE.z, occ=mix(1.,ao*ao,side+bev*.5); float gr=smoothstep(-.35,.25,R.y+vW.y*.06); occ*=mix(.25,1.,gr)*mix(.45,1.,smoothstep(0.,3.5,vW.y));
        vec3 c=studio(vL,R,T,B,r)*Fz*occ; c+=uF0*uF0*(1.-ao)*side*vec3(.10,.05,.022)*(.3+.7*pat); c*=uLit; // light trapped between walls
        c+=f0*mk*face*.012;
        if(uRing.x<4.){ float L=vE.y<.5?uLen.x:vE.y<1.5?uLen.y:uLen.z, f=vE.y<.5?uRing.y:vE.y<1.5?uRing.z:uRing.w; float q=abs(vE.x-f); q=min(q,1.-q)*L; float hd=uRing.x*46., x=q-hd; float on=exp(-uRing.x*1.15);
          float run=(x>0.?exp(-x*x*1.2):exp(x*.16))*step(q,hd+3.); c+=(uF0*vec3(1.5,1.2,.95)+.12)*run*(bev+side*.12)*on*5.5;
          float w=length(vO-uHit)-uRing.x*46.; c+=uF0*vec3(1.2,.95,.75)*exp(-w*w*.12)*face*on*.55; }
        c/=1.+max(c.r,max(c.g,c.b))*(.10+thin*1.3); o=vec4(haze(c,vW),1.); }`;
    const mats = []; const metal = (m) => { const k = METAL[m]; const x = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: vs, fragmentShader: fs, uniforms: { ...C, uFr: U(new THREE.Vector4(0, 0, 1, 0)), uBell: U(0), uLit: U(1), uF0: U(V3(...k.f0)), uM: U(new THREE.Vector4(k.r, k.an, k.pat, k.tilt)), uLen: U(V3(1, 1, 1)), uHit: U(V3()), uRing: U(new THREE.Vector4(9, 0, 0, 0)) } }); mats.push(x); return x; };

    /* figures */
    const digits = []; FIGS.forEach((F, i) => {
      let x = 0; const ds = [...F.t].map((ch) => { const d = { ch, i, x, age: 9, amp: 0, ...geo[ch] }; x += data.glyphs[ch].adv * SC * (F.t.length > 2 ? 0.985 : 1); return d; });
      let lo = 1e9, hi = -1e9; for (const d of ds) { lo = Math.min(lo, d.x + d.g.boundingBox.min.x); hi = Math.max(hi, d.x + d.g.boundingBox.max.x); } F.w = hi - lo; const mid = (lo + hi) / 2;
      ds.forEach((d, j) => { d.x -= mid; d.side = F.split ? (j < F.split ? -1 : 1) : 0; d.mesh = new THREE.Mesh(d.g, metal(F.m)); d.mesh.matrixAutoUpdate = false; d.u = d.mesh.material.uniforms; d.u.uLen.value.set(...d.lens); scene.add(d.mesh); digits.push(d); });
      F.ds = ds; if (F.split) { const a = ds[F.split - 1], b = ds[F.split]; F.gx = (a.x + a.g.boundingBox.max.x + b.x + b.g.boundingBox.min.x) / 2; F.gp = b.x + b.g.boundingBox.min.x - a.x - a.g.boundingBox.max.x; } else { F.gx = F.gate[0] * SC + (F.of ? ds[F.of].x : -mid); F.gy = F.gate[1] * SC; }
    });
    // raw ingots lying in the dark beside the route: scale and depth, and something to skim over
    const NBIL = 18, ingot = metal('black'), bil = new THREE.InstancedMesh(solid(THREE, [[[-4.4, -0.3], [4.4, -0.3], [3.5, 4.4], [-3.5, 4.4]]], 26, 0.55).g, ingot, NBIL); bil.frustumCulled = false; scene.add(bil); ingot.uniforms.uF0.value.set(0.075, 0.075, 0.085); ingot.uniforms.uM.value.set(0.3, 1.6, 1, 0.05);

    await rest();
    /* floor: black water over stone */
    const ref = reflector({ y: 0, res: phone ? 0.5 : 0.55, size: [4, 4] });
    const flMat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ...C, map: ref.uniforms.map, m: ref.uniforms.m, t: U(0), uRip: U(new THREE.Vector4(0, 0, 9, 0)) }, vertexShader: 'uniform mat4 m; out vec4 c; out vec3 w; void main(){ vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; c=m*p; gl_Position=projectionMatrix*viewMatrix*p; }',
      fragmentShader: `precision highp float; in vec4 c; in vec3 w; out vec4 o; uniform sampler2D map,uPat; uniform float t; uniform vec4 uRip; ${noise} ${AIR}
      void main(){ vec3 V=cameraPosition-w; float D=length(V); V/=D; vec2 p=w.xz; float fd=1./(1.+D*.02);
        vec2 N=vec2(n2(p*.55+vec2(t*.30,-t*.2))-.5,n2(p*.62-vec2(t*.25,t*.4)+9.)-.5)*.55+vec2(n2(p*1.9-vec2(t*.5,t*.1))-.5,n2(p*2.1+vec2(t*.2,t*.6)+5.)-.5)*.5*fd;
        float pd=smoothstep(.30,.62,texture(uPat,p*.0071+.3).r*.6+texture(uPat,p*.031).r*.4); N*=mix(.45,1.,1.-pd);
        if(uRip.z<5.){ vec2 q=p-uRip.xy; float r=length(q), h=uRip.z*17., x=r-h; float a=exp(-x*x*.018)*uRip.w*exp(-uRip.z*.7)/(1.+r*.02); N+=q/max(r,.1)*sin(x*1.1)*a*5.5; }
        vec2 q=c.xy/c.w+N*vec2(.035,.10)*(.35+.65*fd); float lod=mix(3.4,.6,pd); vec3 r=textureLod(map,clamp(q,.001,.999),lod).rgb*.6+textureLod(map,clamp(q+vec2(0.,.012),.001,.999),lod+1.6).rgb*.4;
        float F=mix(.10,.22,pd)+.78*pow(1.-clamp(V.y,0.,1.),4.); vec3 col=vec3(.0022,.0027,.0042)*(1.4-pd)+r*F;
        o=vec4(haze(col,w),1.); }` });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(1800, 1800), flMat); floor.rotation.x = -Math.PI / 2; floor.frustumCulled = false; scene.add(floor); ref.mesh = floor;
    /* sky */
    const sky = new THREE.Mesh(new THREE.SphereGeometry(800, 24, 16), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.BackSide, depthWrite: false, uniforms: { ...C, t: U(0), uMoon: U(new THREE.Vector4(0, 0, -1, 0)) }, vertexShader: 'out vec3 w; void main(){ vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }',
      fragmentShader: `precision highp float; in vec3 w; out vec4 o; uniform float t; uniform vec4 uMoon; ${noise} ${AIR} void main(){ vec3 d=normalize(w-cameraPosition); float a=atan(d.x,-d.z)*5.; float n=n2(vec2(a*1.3+t*.02,d.y*7.-t*.03))*.6+n2(vec2(a*3.1-t*.03,d.y*15.))*.4; vec3 c=air(cameraPosition,d,700.)*(.62+.76*n); if(uMoon.w>0.){ float m=acos(clamp(dot(d,uMoon.xyz),-1.,1.)), e=fwidth(m)*1.2+.0005; vec2 q=(d.xy-uMoon.xy)*26.; c+=uMoon.w*(vec3(1.25,1.45,1.8)*(1.-smoothstep(.050-e,.050+e,m))*(.55+.7*n2(q+3.)+.3*n2(q*2.7))+vec3(.42,.55,.85)*(.30*exp(-m*16.)+.035*exp(-m*4.))*(.6+.8*n)); } o=vec4(c,1.); }` })); sky.frustumCulled = false; sky.renderOrder = 5; scene.add(sky);

    // the way out: a tall slit of light that opens as the lens comes for it
    const slit = new THREE.Mesh(new THREE.PlaneGeometry(60, 68), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uSig: C.uSig, op: U(0) }, vertexShader: 'out vec3 w; out vec2 p; void main(){ p=position.xy; vec4 q=modelMatrix*vec4(position,1.); w=q.xyz; gl_Position=projectionMatrix*viewMatrix*q; }',
      fragmentShader: `precision highp float; in vec3 w; in vec2 p; out vec4 o; uniform float uSig,op; void main(){ float hw=mix(2.4,17.,op), x=abs(p.x); float a=smoothstep(hw+.6,hw-hw*.3,x)*smoothstep(34.,4.,p.y); float g=exp(-max(x-hw,0.)*.22)*.10*smoothstep(34.,10.,p.y)*smoothstep(30.,18.,x); o=vec4((vec3(1.05,1.35,1.95)*a+vec3(.5,.7,1.1)*g)*exp(-length(cameraPosition-w)*uSig),1.); }` })); slit.renderOrder = 7; scene.add(slit);

    /* light shafts: soft ribbons from the rig, hung in each figure's air */
    const NS = 4 * 9, sA = new Float32Array(NS * 4), sB = new Float32Array(NS * 4), sC = new Float32Array(NS * 4), pg = new THREE.PlaneGeometry(1, 1, 1, 1), sg = new THREE.InstancedBufferGeometry(); sg.index = pg.index; sg.setAttribute('position', pg.attributes.position); sg.setAttribute('A', new THREE.InstancedBufferAttribute(sA, 4)); sg.setAttribute('B', new THREE.InstancedBufferAttribute(sB, 4)); sg.setAttribute('K', new THREE.InstancedBufferAttribute(sC, 4)); sg.instanceCount = NS;
    const shafts = new THREE.Mesh(sg, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { t: U(0), uSig: C.uSig }, vertexShader: `in vec4 A,B,K; out vec2 q; out vec3 c; out float d,s; void main(){ float v=position.y+.5; vec3 p=mix(B.xyz,A.xyz,v); vec3 x=normalize(cross(A.xyz-B.xyz,cameraPosition-p)); p+=x*position.x*mix(B.w,A.w,v); q=vec2(position.x*2.,v); c=K.rgb; s=K.w; d=length(cameraPosition-p); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: `precision highp float; in vec2 q; in vec3 c; in float d,s; out vec4 o; uniform float t,uSig; ${noise} void main(){ float e=1.-q.x*q.x; e*=e; float n=n2(vec2(q.x*4.+s*9.,q.y*2.+t*.05))*.55+n2(vec2(q.x*9.-s*5.,q.y*3.5-t*.07))*.45; float y=clamp(q.y,0.,1.), f=smoothstep(0.,.35,y)*sqrt(y)*smoothstep(1.,.85,y); o=vec4(c*e*(.35+1.1*n)*f*smoothstep(8.,45.,d)*exp(-d*uSig),1.); }` })); shafts.frustumCulled = false; shafts.renderOrder = 8; scene.add(shafts);

    /* falling metal dust and the odd live spark, in a box that travels with the lens */
    const ND = phone ? 260 : 420, dp = new Float32Array(ND * 3), dq = new Float32Array(ND * 4); { let s = 11; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < ND; i++) { dp.set([rnd(), rnd(), rnd()], i * 3); dq.set([rnd(), rnd(), rnd(), rnd() < 0.09 ? 1 : 0], i * 4); } }
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dp, 3)); dg.setAttribute('q', new THREE.BufferAttribute(dq, 4));
    const dust = new THREE.Points(dg, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: U(0), px: U(600) }, vertexShader: `in vec4 q; out vec3 c; uniform float t,px; void main(){ vec3 S=vec3(46.,34.,60.); float sp=mix(.5,1.5,q.x)+q.w*5.; vec3 p=position*S; p.y-=t*sp; p.x+=sin(t*(.3+q.y)+q.z*40.)*.6; vec3 b=vec3(cameraPosition.x-23.,0.,cameraPosition.z-30.); p.xz=mod(p.xz-b.xz,S.xz)+b.xz; p.y=mod(p.y,S.y); vec4 v=viewMatrix*vec4(p,1.); float d=-v.z; gl_Position=projectionMatrix*v;
      float tw=pow(.5+.5*sin(t*(1.5+4.*q.y)+q.z*60.),6.); float e=smoothstep(30.,20.,length(p.xz-cameraPosition.xz))*smoothstep(1.2,5.,d)*smoothstep(0.,1.,p.y)*smoothstep(34.,29.,p.y); c=mix(vec3(.30,.36,.48)*(.12+1.3*tw),vec3(5.5,2.3,.6)*(.6+.8*tw),q.w)*e; float z=px*mix(.035,.085,q.z)*(1.+q.w*.4)/max(d,.5); c*=min(1.,z*z*.5+.12); gl_PointSize=clamp(z,1.4,px*.02); }`,
      fragmentShader: 'precision highp float; in vec3 c; out vec4 o; void main(){ vec2 p=gl_PointCoord*2.-1.; float a=max(0.,1.-dot(p,p)); o=vec4(c*a*a,1.); }' })); dust.frustumCulled = false; dust.renderOrder = 9; scene.add(dust);

    /* ---- the route ---- */
    const rad = Math.PI / 180, R = []; const Kt = [], Kp = []; let fov0 = 50, tx = 0, ty = 0.2;
    const loc = (F, x, y, z, o) => o.set(F.X + F.c * x + F.s * z, y, F.Z - F.s * x + F.c * z);
    const glow = []; // world lamps in the haze
    function layout(aspect) {
      const tall = aspect < 0.85; fov0 = tall ? 50 : 38; tx = tall ? 0 : 0.37; ty = tall ? 0.235 : 0.06; const th = Math.tan(fov0 * rad / 2), hf = tall ? 0.45 : 0.64, wf = tall ? 0.9 : 0.5;
      Kt.length = Kp.length = 0; glow.length = 0; let hx = 0, hz = 0;
      FIGS.forEach((F, i) => {
        F.d = Math.max(H / (hf * 2 * th), F.w * Math.cos(F.yaw * rad) / (wf * 2 * th * aspect)); const a = F.az * rad; F.X = hx - Math.sin(a) * F.d; F.Z = hz - Math.cos(a) * F.d; const y = (F.az + F.yaw) * rad; F.c = Math.cos(y); F.s = Math.sin(y); F.q = y;
        const y0 = [5.5, 4.2, 6.5, 4.5, 6, 5, 7, 5.5][i], pre = loc(F, F.gx, F.gy, 16, V3()), out = loc(F, F.gx, F.gy, -18, V3());
        if (!i) { Kt.push(-1.35, -1, -0.5); Kp.push(V3(hx + 13, 2.3, hz + 112), V3(hx + 10, 2.0, hz + 76), V3(hx + 4, 3.2, hz + 34)); }
        if (!i) { const m = loc(F, F.gx - 7.5, F.gy + 8.5, 0, V3()).sub(V3(hx + 4, 3.4, hz + 32)).normalize(); sky.material.uniforms.uMoon.value.set(m.x, m.y, m.z, 1); } // the moon from the bottom of the stairs, hung on the shoulder of the first figure
        const st = V3(hx, y0, hz); Kt.push(i, i + 0.1, i + 0.46, i + 0.55, i + 0.64); Kp.push(st, st.clone().lerp(pre, 0.085).setY(y0 + 0.25), pre, loc(F, F.gx, F.gy, 0, V3()), out); if (i < 7) { Kt.push(i + 0.8); Kp.push(loc(F, F.gx, 2.6, -25.5, V3())); }
        const n = loc(F, F.gx, 0, -30, V3()); hx = n.x; hz = n.z;
      });
      FIGS.end = { X: hx - 6, Z: hz - 125, c: 1, s: 0, d: 125 }; slit.position.set(FIGS.end.X, 34, FIGS.end.Z); Kt.push(8, 8.5, 9.5, 10.5); const e = FIGS.end; Kp.push(V3(hx, 7, hz), V3(lerp(hx, e.X, 0.25), 6, lerp(hz, e.Z, 0.25)), V3(lerp(hx, e.X, 0.75), 5, lerp(hz, e.Z, 0.75)), V3(e.X, 5, e.Z - 40));
      [...FIGS, FIGS.end].forEach((F, i) => { glow.push([F === FIGS.end ? V3(F.X, 24, F.Z - 6) : loc(F, F.c * -9, 27, -44, V3()), F === FIGS.end ? [0.55, 0.72, 1.1] : [0.115, 0.175, 0.34]], [loc(F, F.yaw < 0 ? 27 : 30, 7, -30, V3()), F === FIGS.end ? [0, 0, 0] : [0.18, 0.068, 0.017]]);
        const S = [[-34, 84, -34, 0, 0, -22, 10, 24], [-4, 88, -52, 30, 0, -40, 14, 30], [-70, 88, -62, -36, 0, -50, 12, 30], [-52, 80, 8, -24, 0, 14, 6, 15]]; S.forEach((q, j) => { const n = i * 4 + j, a = loc(F, q[0], q[1], q[2], V3()), b = loc(F, q[3], q[4], q[5], V3()); sA.set([a.x, a.y, a.z, q[6]], n * 4); sB.set([b.x, b.y, b.z, q[7]], n * 4); const I = [0.055, 0.045, 0.04, 0.03][j]; sC.set([I * 0.62, I * 0.78, I, n * 0.37], n * 4); }); });
      for (const k of ['A', 'B', 'K']) sg.attributes[k].needsUpdate = true;
      const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = V3(0, 1, 0), p = V3(); let n = 0; const put = (F, x, z, sc, r) => { loc(F, x, 0, z, p); M.compose(p, Q.setFromAxisAngle(Y, (F.q || 0) + r), V3(sc, sc, sc)); bil.setMatrixAt(n++, M); };
      const f0 = FIGS[0]; put(f0, -7, f0.d + 56, 1, 0.1); put(f0, 23, f0.d + 38, 1, -0.2); put(f0, -24, f0.d + 6, 1, 0.5); put(f0, 27, 12, 1, 1.2);
      FIGS.forEach((F, i) => { const s = i % 2 ? 1 : -1; put(F, s * (F.w / 2 + 17 + (i % 3) * 4), -20 - (i % 3) * 8, 1, 0.5 * s + (i % 3) * 0.5); }); while (n < NBIL) { const j = n - 12; put(FIGS.end, (j % 2 ? 1 : -1) * (12 + j * 2), 104 - j * 19, 1, (j % 2 ? -1 : 1) * (0.15 + j * 0.06)); } bil.instanceMatrix.needsUpdate = true;
    }
    const at = (P, o) => { let i = 1; while (i < Kt.length - 3 && Kt[i + 1] <= P) i++; const t0 = Kt[i - 1], t1 = Kt[i], t2 = Kt[i + 1], t3 = Kt[i + 2], h = t2 - t1, u = (P - t1) / h, u2 = u * u, u3 = u2 * u; const a = Kp[i - 1], b = Kp[i], c = Kp[i + 1], d = Kp[i + 2];
      for (const k of ['x', 'y', 'z']) { const s0 = (b[k] - a[k]) / (t1 - t0), s1 = (c[k] - b[k]) / h, s2 = (d[k] - c[k]) / (t3 - t2), m1 = (s0 * h + s1 * (t1 - t0)) / (t2 - t0), m2 = (s1 * (t3 - t2) + s2 * h) / (t3 - t1); o[k] = (2 * u3 - 3 * u2 + 1) * b[k] + (u3 - 2 * u2 + u) * h * m1 + (3 * u2 - 2 * u3) * c[k] + (u3 - u2) * h * m2; } return o; };
    let asp = phone ? 0.587 : 1.6; layout(asp);

    const pos = V3(), v = V3(), w = V3(), m4 = new THREE.Matrix4(), up = V3(0, 1, 0), qA = new THREE.Quaternion(), qB = new THREE.Quaternion(), qG = new THREE.Quaternion(), qr = new THREE.Quaternion(), eu = new THREE.Euler(0, 0, 0, 'YXZ'), nd = new THREE.Vector2(), ray = new THREE.Raycaster(), fing = V3(), ftgt = V3(), box = new THREE.Box3(), hitP = V3(), im = new THREE.Matrix4(), lr = new THREE.Ray();
    const lookQ = (x, y, z, q, ox = 0, oy = 0) => { m4.lookAt(pos, v.set(x, y, z), up); q.setFromRotationMatrix(m4); if (ox || oy) { const th = Math.tan(camera.fov * rad / 2); eu.set(-Math.atan(oy * th), Math.atan(ox * th * asp), 0); q.multiply(qr.setFromEuler(eu)); } return q; };
    const frame = (k, q) => { const F = FIGS[k] || FIGS.end; return F === FIGS.end ? lookQ(F.X, 20, F.Z, q, tx * 0.5, asp < 0.85 ? 0.16 : 0) : lookQ(F.X, H / 2, F.Z, q, tx, ty); };
    const light = (x) => smooth(remap(x, -0.8, -0.4)); // each figure's lamps strike as the lens nears the one before it
    let P = 0, hero = 0; const rip = flMat.uniforms.uRip.value; rip.z = 9; fing.set(0, 20, 60);
    const tint = V3();
    return {
      scene, camera, bloom: 0.2, exposure: 1.2, cutIn: [0.46, 0.64], cutOut: [0.5, 0.6], glowIn: { d: [0, 0, -1], r: 0.050, c: [0.80, 0.90, 1.0] }, glowOut: { disc: 0, p: [0, 0, 0], r: 3, c: [0.74, 0.86, 1.0] },
      portal: { on: false, gate: 0, o: V3(), u: V3(), v: V3(0, 1, 0), n: V3(), hx: 61 * SC, hy: 237 * SC, r: 61 * SC, depth: DEP, from: 60, color: [0.7, 0.85, 1], rim: 2 },
      resize(W, h, a) { if (Math.abs(a - asp) > 0.01) { asp = a; layout(a); } },
      pre(r) { shafts.visible = dust.visible = false; C.uMir.value = 1; ref.render(r, scene, camera); C.uMir.value = 0; shafts.visible = dust.visible = true; },
      update({ s, t, dt, ptr, zoom, h, reduced }) {
        this.cutIn[0] = asp < 0.85 ? 0.46 : 0.6; P = zoom != null ? zoom + Math.min(0, s) + Math.max(0, s - 1) * (zoom < 7.6 ? 0.3 + 0.6 * Math.max(0, s - 1) : 0.4) : s < 1 ? (s < 0 ? s : s * 7) : 7 + (s - 1) * 1.3; P = Math.max(-1, Math.min(9.4, P)); { const L = FIGS[7], q = this.portal, e = FIGS.end, m = sky.material.uniforms.uMoon.value; if (s <= 1) q.on = false; else if (zoom == null || zoom < 7.6) q.on = true; loc(L, L.gx, L.gy, DEP / 2, q.o); q.u.set(L.c, 0, -L.s); q.n.set(L.s, 0, L.c); q.gate = smooth(remap(s, 1.12, 1.3)); const g = this.glowOut.p; g[0] = e.X; g[1] = 14; g[2] = e.Z; const d = this.glowIn.d; d[0] = m.x; d[1] = m.y; d[2] = m.z; }
        const k = Math.max(0, Math.min(8, Math.floor(P))), f = P - k, F = FIGS[k]; hero = Math.min(7, f > 0.6 ? k + 1 : k);
        at(P, pos); const near = F && P > 0 ? smooth(remap(f, 0.12, 0.5)) * (1 - smooth(remap(f, 0.55, 0.76))) : 0, past = F && k < 7 && P > 0 ? smooth(remap(f, 0.42, 0.54)) * (1 - smooth(remap(f, 0.78, 1))) : 0; C.uSig.value = 0.0052 * (1 - 0.5 * past); sky.material.uniforms.uMoon.value.w = 1 - smooth(remap(P, 0.47, 0.58)); // just past a figure the air clears and the next one is struck harder
        pos.x += ptr.sx * ptr.on * 0.9 * (1 - near * 0.7); pos.y += ptr.sy * ptr.on * 0.5 * (1 - near * 0.6); if (!reduced) { pos.x += Math.sin(t * 0.31) * 0.35 * (1 - near); pos.y += Math.sin(t * 0.23 + 1) * 0.2 * (1 - near); }
        const fov = lerp(fov0, asp < 0.85 ? 70 : 60, near); if (Math.abs(fov - camera.fov) > 1e-3) { camera.fov = fov; camera.updateProjectionMatrix(); }
        frame(k, qA); if (F && f > 0.1) { loc(F, F.gx, F.gy + 2.5, -70, w); { const G = FIGS[k + 1] || FIGS.end; w.lerp(v.set(G.X, 13, G.Z), 0.5); } lookQ(w.x, w.y, w.z, qG); qA.slerp(qG, smooth(remap(f, 0.1, 0.46))); frame(k + 1, qB); qA.slerp(qB, smooth(remap(f, 0.5, 0.92))); }
        const turn = F ? -Math.sign(F.yaw) : 0; if (F && f > 0.1) { const b = Math.sin(Math.PI * remap(f, 0.1, 1)); eu.set(0, 0, turn * (k === 7 ? 0.09 : 0.21) * b * b); qA.multiply(qr.setFromEuler(eu)); }
        camera.position.copy(pos); camera.quaternion.copy(qA); camera.updateMatrixWorld(); sky.position.copy(pos); floor.position.set(pos.x, 0, pos.z);
        for (const m of [flMat, sky.material, shafts.material, dust.material]) m.uniforms.t.value = reduced ? 4 : t; dust.material.uniforms.px.value = h || 664;
        // lamps in the haze of the hero, the next and the one after, handed over by distance so nothing pops
        for (let j = 0; j < 3; j++) { const i = k + j, on = i > 8 ? 0 : j === 2 ? 0.12 * smooth(remap(f, 0.5, 1)) : j === 0 ? 1 - smooth(remap(f, 0.6, 0.97)) : 0.12 + 0.88 * light(P - i); for (let l = 0; l < 2; l++) { const q = j * 2 + l, g = glow[Math.min(i, 8) * 2 + l]; C.uGP.value[q].copy(g[0]); C.uGC.value[q].set(...g[1]).multiplyScalar(on * Math.exp(-pos.distanceTo(g[0]) * 0.0045)); } }
        // digits: doors part before the lens arrives; a struck one rings
        for (const d of digits) {
          const G = FIGS[d.i]; d.mesh.visible = d.i >= k - 1 && d.i <= P + 2.7; d.age += dt; const o = d.side ? d.side * smooth(remap(P - d.i, 0.14, 0.47)) * (6.6 - G.gp) / 2 : 0; const a = d.age < 4 ? d.amp * Math.exp(-d.age * 1.7) : 0, vib = reduced ? 0 : a * Math.sin(d.age * 41), y = G.q + vib * 0.011;
          const c = Math.cos(y), n = Math.sin(y), x = d.x + o, e = d.mesh.matrix.elements; e[0] = c; e[1] = 0; e[2] = -n; e[4] = 0; e[5] = 1; e[6] = 0; e[8] = n; e[9] = 0; e[10] = c; e[12] = G.X + G.c * x; e[13] = 0; e[14] = G.Z - G.s * x; d.mesh.matrixWorldNeedsUpdate = true;
          d.u.uFr.value.set(G.X, G.Z, G.c, G.s); d.u.uRing.value.x = d.age; d.u.uLit.value = 0.035 + 0.965 * (d.i ? light(P - d.i) : 0.3 + 0.7 * smooth(remap(P, -1, -0.55))) * (d.i === k + 1 ? 1 + 1.1 * past : 1); d.u.uBell.value = vib * 0.06;
        }
        slit.visible = P > 6.2; slit.material.uniforms.op.value = smooth(remap(P, 7.22, 8.35));
        rip.z += dt;
        // the finger carries a softbox: it is placed so that its reflection sits under the finger
        const G = FIGS[hero], T = reduced ? 0 : t; aim(0, v.set(-34 + Math.sin(T * 0.21) * 9 + ptr.sx * ptr.on * 26, 58 + ptr.sy * ptr.on * 14, 74), w.set(0, 10, 0)); aim(8, v.set(36 * Math.cos(P * 6.2832 + 0.75) + ptr.sx * ptr.on * 14 + Math.sin(T * 0.13) * 5, 44, 92), w.set(0, 12, 0)); aim(1, v.set(46 + Math.sin(T * 0.17 + 1) * 8, 20, 58), w.set(0, 14, 0));
        if (ptr.on > 0.01) { ray.setFromCamera(nd.set(ptr.sx, ptr.sy), camera); const O = ray.ray.origin, D = ray.ray.direction, ox = O.x - G.X, oz = O.z - G.Z, lx = G.c * ox - G.s * oz, lz = G.s * ox + G.c * oz, dx = G.c * D.x - G.s * D.z, dz = G.s * D.x + G.c * D.z, q = dz < -0.05 ? Math.min(160, (lz - DEP / 2) / -dz) : 60; ftgt.set(lx + dx * q, O.y + D.y * q, DEP / 2); fing.set(dx, D.y, -dz).multiplyScalar(58).add(ftgt); aim(5, fing, ftgt); }
        C.uBL.value[5].set(17, 10.5, 5.6).multiplyScalar(ptr.on);
      },
      tap(x, y) {
        ray.setFromCamera(nd.set(x, y), camera); let best = null, bd = 1e9; for (const d of digits) { if (!d.mesh.visible) continue; im.copy(d.mesh.matrix).invert(); lr.copy(ray.ray).applyMatrix4(im); const q = lr.intersectBox(d.g.boundingBox, w); if (q) { const l = q.distanceTo(lr.origin); if (l < bd) { bd = l; best = d; hitP.copy(q); } } }
        if (!best) { best = FIGS[hero].ds[0]; hitP.set(best.g.boundingBox.max.x * 0.5, 14, DEP / 2); }
        best.age = 0; best.amp = 1; best.u.uHit.value.copy(hitP); const fr = [0, 0, 0]; best.rims.forEach((r, i) => { let m = 1e9; for (const p of r) { const l = (p[0] - hitP.x) ** 2 + (p[1] - hitP.y) ** 2; if (l < m) { m = l; fr[i] = p[2]; } } }); best.u.uRing.value.set(0, ...fr);
        const e = best.mesh.matrix.elements, bx = (best.g.boundingBox.min.x + best.g.boundingBox.max.x) / 2; rip.set(e[12] + e[0] * bx, e[14] + e[2] * bx, 0, 1);
      },
    };
  },
};
