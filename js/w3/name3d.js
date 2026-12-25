// His name, for real: twelve stone letters, tens of metres tall, that come up out of the dune.
// Everything is a pure function of the reveal clock (seconds since it began), so it can be scrubbed, tested or skipped.
// Outlines: Mona Sans condensed heavy (media/w3/name3d-shapes.json), bevelled here, one mesh, one draw call.
const CAP = 10, UP = 729, SC = CAP / UP, DEP = 2.3, BEV = 0.36, RND = 0.1, NL = 12;
const WORDS = ['Laksh', 'Bhutani'];
export const DUR = 2.4; // the whole reveal, seconds
const T0 = (w, j) => (w ? 0.34 + j * 0.068 : 0.14 + j * 0.078), RISE = 1.12;

/* ---- outlines to bevelled solids (the method of numerals.js, lighter: no backs, they are never seen) ---- */
function contours(d, sub) {
  const cs = []; let r, x = 0, y = 0;
  for (const c of d) {
    if (c[0] === 'M') cs.push(r = [[x = c[1], y = c[2]]]);
    else if (c[0] === 'L') r.push([x = c[1], y = c[2]]);
    else { const n = Math.hypot(c[3] - x, c[4] - y) < 40 ? Math.min(3, sub) : sub; for (let i = 1; i <= n; i++) { const t = i / n, a = (1 - t) * (1 - t), b = 2 * t * (1 - t); r.push([a * x + b * c[1] + t * t * c[3], a * y + b * c[2] + t * t * c[4]]); } x = c[3]; y = c[4]; }
  }
  return cs.map((q) => { q = q.map((p) => [p[0] * SC, p[1] * SC]); const f = q[0], l = q[q.length - 1]; if (Math.hypot(f[0] - l[0], f[1] - l[1]) < 1e-3) q.pop(); return q; }); // material on the left, so (dy,-dx) points out of the stone
}
function solid(THREE, cs, out) {
  const hyp = Math.hypot, turn = (r, i) => { const n = r.length, a = r[(i + n - 1) % n], b = r[i], c = r[(i + 1) % n]; const ax = b[0] - a[0], ay = b[1] - a[1], bx = c[0] - b[0], by = c[1] - b[1]; return Math.atan2(ax * by - ay * bx, ax * bx + ay * by); };
  const prof = [], ro = 0.34 * BEV, N1 = 3; for (let i = 0; i <= N1; i++) { const a = (i / N1) * 0.72; prof.push([ro * (1 - Math.cos(a)) * (0.293 / (1 - Math.cos(0.72))), ro * Math.sin(a) * (0.707 / Math.sin(0.72)), a]); }
  for (let i = 0; i <= N1; i++) { const a = 0.85 + (i / N1) * (Math.PI / 2 - 0.85), u = i / N1; prof.push([BEV - ro * 0.707 * (1 - Math.sin(u * 1.5708)), BEV - ro * 0.293 * Math.cos(u * 1.5708) ** 2, a]); }
  const all = cs.map((r0) => {
    const r = r0.slice(); for (let i = 0; i < r.length; i++) { const j = (i + 1) % r.length; if (hyp(r[i][0] - r[j][0], r[i][1] - r[j][1]) < 0.18 && Math.abs(turn(r, i)) > 0.44 && Math.abs(turn(r, j)) > 0.44) { r[i] = [(r[i][0] + r[j][0]) / 2, (r[i][1] + r[j][1]) / 2]; r.splice(j, 1); i--; } }
    const cor = r.map((p, i) => { const t = turn(r, i); return Math.abs(t) > 0.44 ? { p, k: Math.max(BEV * Math.tan(Math.min(1.3, Math.max(0, t) / 2)), RND * Math.tan(Math.min(1.36, Math.abs(t) / 2))) + 0.04 } : null; });
    const cl = cor.filter(Boolean), q = []; r.forEach((p, i) => { if (cor[i] || !cl.some((c) => hyp(c.p[0] - p[0], c.p[1] - p[1]) < c.k)) q.push({ p, c: !!cor[i], k: cor[i] ? cor[i].k : 0 }); });
    const o = []; q.forEach((a, i) => { const b = q[(i + 1) % q.length]; o.push(a); const l = hyp(b.p[0] - a.p[0], b.p[1] - a.p[1]), s = a.k, e = l - b.k, n = Math.floor((e - s) / 1.1); for (let j = 1; j <= n; j++) { const u = (s + ((e - s) * j) / (n + 1)) / l; o.push({ p: [a.p[0] + (b.p[0] - a.p[0]) * u, a.p[1] + (b.p[1] - a.p[1]) * u] }); } });
    return o;
  });
  const segs = []; all.forEach((o) => o.forEach((a, i) => segs.push([a.p, o[(i + 1) % o.length].p])));
  const open = (x, y, nx, ny) => { let s = 0, w = 0; for (let k = -4; k <= 4; k++) { const a = k * 0.33, dx = nx * Math.cos(a) - ny * Math.sin(a), dy = ny * Math.cos(a) + nx * Math.sin(a); let best = 99; for (const [A, B] of segs) { const ex = B[0] - A[0], ey = B[1] - A[1], den = dx * ey - dy * ex; if (Math.abs(den) < 1e-6) continue; const qx = A[0] - x, qy = A[1] - y, t = (qx * ey - qy * ex) / den, u = (qx * dy - qy * dx) / den; if (t > 0.01 && t < best && u >= 0 && u <= 1) best = t; } const c = Math.cos(a); s += c * (best > 20 ? 1 : 1 - Math.exp(-best / 3.6)); w += c; } return s / w; };
  const zs = DEP / 2, face = [], tops = [], { pos, nor, att, idx, fl } = out;
  all.forEach((o) => {
    const n = o.length, ring = []; let len = 0;
    o.forEach((a, i) => {
      const A = o[(i + n - 1) % n].p, B = a.p, C = o[(i + 1) % n].p; let x0 = B[0] - A[0], y0 = B[1] - A[1], x1 = C[0] - B[0], y1 = C[1] - B[1]; const l0 = hyp(x0, y0), l1 = hyp(x1, y1); x0 /= l0; y0 /= l0; x1 /= l1; y1 /= l1;
      if (-x1 > 0.5) tops.push([B[0], B[1], C[0], C[1], l1]); // edges that look at the sky: the sand sits here
      const n0 = [y0, -x0], n1 = [y1, -x1], dt = Math.max(-0.96, n0[0] * n1[0] + n0[1] * n1[1]), m = [(n0[0] + n1[0]) / (1 + dt), (n0[1] + n1[1]) / (1 + dt)], t = Math.atan2(x0 * y1 - y0 * x1, x0 * x1 + y0 * y1), l = hyp(...m), ao = open(B[0], B[1], m[0] / l, m[1] / l);
      if (!a.c) ring.push({ P: B, m, n: [m[0] / l, m[1] / l], ao, T: 0 });
      else { const K = Math.max(3, Math.ceil(Math.abs(t) / 0.35)), a0 = Math.atan2(n0[1], n0[0]); for (let k = 0; k <= K; k++) { const b = a0 + (t * k) / K; ring.push({ P: B, m, n: [Math.cos(b), Math.sin(b)], ao, T: Math.sign(t) }); } }
      len += l1;
    });
    ring.push({ ...ring[0] });
    const put = (q, d) => (!q.T ? [q.P[0] - q.m[0] * d, q.P[1] - q.m[1] * d] : q.T > 0 ? (d < RND ? [q.P[0] - q.m[0] * RND + q.n[0] * (RND - d), q.P[1] - q.m[1] * RND + q.n[1] * (RND - d)] : [q.P[0] - q.m[0] * d, q.P[1] - q.m[1] * d]) : [q.P[0] + q.m[0] * RND - q.n[0] * (RND + d), q.P[1] + q.m[1] * RND - q.n[1] * (RND + d)]);
    const rows = [[0, -zs, 0], [0, -zs * 0.2, 0], [0, zs * 0.5, 0]]; for (const p of prof) rows.push([p[0], zs - BEV + p[1], p[2]]);
    const base = pos.length / 3, w = ring.length;
    for (const [d, z, a] of rows) for (const q of ring) { const p = put(q, d), c = Math.cos(a); pos.push(p[0], p[1], z); nor.push(q.n[0] * c, q.n[1] * c, Math.sin(a)); const g = Math.max(0, z) / zs; att.push(q.ao + (1 - q.ao) * g ** 5 * 0.8, d / BEV, 0); }
    for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < w - 1; i++) { const p = base + j * w + i, q = p + w; idx.push(p, p + 1, q, p + 1, q + 1, q); }
    const loop = []; for (let i = 0; i < w - 1; i++) { const p = put(ring[i], BEV), z = loop[loop.length - 1]; if (!z || hyp(z[0] - p[0], z[1] - p[1]) > 1e-3) loop.push(p); } face.push(loop);
  });
  const area = (l) => l.reduce((a, p, i) => { const q = l[(i + 1) % l.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0), outer = face.filter((l) => area(l) > 0), holes = face.filter((l) => area(l) <= 0);
  outer.forEach((F, fi) => { const hs = fi ? [] : holes, v = [F, ...hs].map((l) => l.map((p) => new THREE.Vector2(p[0], p[1]))), tri = THREE.ShapeUtils.triangulateShape(v[0], v.slice(1)), b = pos.length / 3; // only the first solid of a letter has holes here
    for (const p of [F, ...hs].flat()) { pos.push(p[0], p[1], zs); nor.push(0, 0, 1); att.push(1, 2, 0); } for (const t of tri) { idx.push(b + t[0], b + t[1], b + t[2]); fl.push(b + t[0], b + t[1], b + t[2]); } });
  return { tops };
}

// the sand under the letters receives their shadow: these go into the land shader through its hooks
export const SHADE = {
  decl: `uniform vec4 uWA[2],uWB[2]; uniform sampler2D uMask; uniform vec4 uSw; uniform vec4 uCalm,uGateL;
float nameSh(vec3 P,vec3 L){ float s=0.; for(int k=0;k<2;k++){ vec4 A=uWA[k],B=uWB[k]; vec2 n=vec2(-B.y,B.x); float den=dot(L.xz,n); if(abs(den)<.02) continue; float t=dot(A.xz-P.xz,n)/den, h=B.w*.5/abs(den); if(t+h<=0.) continue;
  vec3 q=P+L*t; vec2 uv=vec2(dot(q.xz-A.xz,B.xy)/A.w,max((q.y-A.y)/B.z,.04)); if(uv.x<0.||uv.x>1.||uv.y>.98) continue; uv.y=(uv.y+float(k))*.5; s=max(s,smoothstep(.1,.75,textureLod(uMask,uv,clamp(log2(1.+max(t,0.)*.07),0.,3.5)).r)*smoothstep(-h,-h*.6,t)); } return s; }`,
  shadeA: ` if(s1>.004) s1*=1.-.93*nameSh(w,uL1);\n  float swp=smoothstep(uSw.x+uSw.y,uSw.x-uSw.y,w.x+(w.z+80.)*.25), kc=smoothstep(uCalm.x,uCalm.y,z); s1*=swp; ao*=mix(.5,1.,kc);\n`,
  shadeB: ` { float rn=texture(nz,vec2(c.y*.34+.6*n1,c.x*.012-uT*.025)).b*.5+texture(nz,vec2(c.y*1.1+n1,c.x*.03-uT*.07)).b*.5; float fl=smoothstep(.28,.78,rn)*lee; col*=1.+(.55*fl-.2*lee)*uCalm.w; if(uGateL.w>.001){ vec3 l=uGateL.xyz-w; float dd=dot(l,l); col+=alb*uLc*uGateL.w*(max(0.,dot(Nn,l/sqrt(dd)))+.12)*(.86+.32*fl)*26./(26.+dd)*smoothstep(1500.,300.,dd); } }\n  col*=mix(uSw.z,1.,swp)*mix(uCalm.z,1.,kc);\n`,
};

export async function makeName(ctx, L, data) {
  const { THREE, renderer, phone, noise } = ctx; const V4 = () => new THREE.Vector4(), V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const wait = ctx.rest;
  /* geometry */
  const TALL = phone ? [1.17, 1.05] : [1.2, 1.2]; // set a little taller than the font, for a monument
  const out = { pos: [], nor: [], att: [], idx: [], fl: [] }, lets = [], cache = {}; const words = WORDS.map((w, wi) => { let x = 0; const l = [...w].map((ch, j) => { const g = data.glyphs[ch], a = g.adv * SC; const o = { ch, w: wi, j, i: lets.length, cx: x + a / 2, half: a / 2, t0: T0(wi, j), tapT: -99 }; x += a * 0.992; lets.push(o); return o; }); return { l, W: x }; });
  for (const o of lets) {
    const ck = o.ch + TALL[o.w]; let c = cache[ck]; const b0 = out.pos.length / 3;
    if (!c) { const i0 = out.idx.length, f0 = out.fl.length; const { tops } = solid(THREE, contours(data.glyphs[o.ch].d, phone ? 4 : 6).map((r) => r.map((p) => [p[0] - o.half, p[1] * TALL[o.w]])), out); let hi = 0, x0 = 9, x1 = -9; for (let i = b0; i < out.pos.length / 3; i++) { hi = Math.max(hi, out.pos[i * 3 + 1]); x0 = Math.min(x0, out.pos[i * 3]); x1 = Math.max(x1, out.pos[i * 3]); } c = cache[ck] = { b0, n: out.pos.length / 3 - b0, i0, i1: out.idx.length, f0, f1: out.fl.length, tops, hi, x0, x1 }; await wait(); }
    else { for (let i = c.b0; i < c.b0 + c.n; i++) { for (const [k, m] of [['pos', 3], ['nor', 3], ['att', 3]]) for (let q = 0; q < m; q++) out[k].push(out[k][i * m + q]); } for (let i = c.i0; i < c.i1; i++) out.idx.push(out.idx[i] - c.b0 + b0); for (let i = c.f0; i < c.f1; i++) out.fl.push(out.fl[i] - c.b0 + b0); }
    for (let i = b0; i < out.pos.length / 3; i++) out.att[i * 3 + 2] = o.i; Object.assign(o, { hi: c.hi, x0: c.x0, x1: c.x1, tops: c.tops });
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(out.nor, 3)); g.setAttribute('aE', new THREE.Float32BufferAttribute(out.att, 3)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(out.idx), 1));
  const gf = new THREE.InstancedBufferGeometry(); gf.instanceCount = 11; gf.setAttribute('position', g.attributes.position); gf.setAttribute('aE', g.attributes.aE); gf.setIndex(new THREE.BufferAttribute(new Uint32Array(out.fl), 1));
  /* uniforms */
  const rt = new THREE.WebGLRenderTarget(phone ? 512 : 1024, phone ? 256 : 512, { type: THREE.UnsignedByteType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: false });
  const U = L.U; Object.assign(U, { uWA: { value: [V4(), V4()] }, uWB: { value: [V4(), V4()] }, uMask: { value: rt.texture }, uSw: { value: new THREE.Vector4(400, 14, 0, 0) }, uCalm: { value: new THREE.Vector4(3, 40, 0.5, 0) },
    uA: { value: lets.map(V4) }, uB: { value: lets.map(V4) }, uC: { value: lets.map(V4) }, uKd: { value: V3(-0.55, 0.52, 0.65).normalize() }, uKc: { value: V3() }, uRm: { value: V3(-0.76, 0.3, -0.5).normalize() }, uGateL: { value: V4() }, uFill: { value: V3() }, uNl: { value: new THREE.Vector4(0, 0, 0, 0) }, uGl: U.uGl, uGlint: { value: new THREE.Vector2(-999, 0) }, uTau: { value: 0 }, uStone: { value: V3(0.165, 0.17, 0.182) }, uPol: { value: 1 }, uGate: { value: new THREE.Vector2(0, 0) }, uPour: { value: 0 } });
  const VX = `uniform vec4 uA[${NL}],uB[${NL}]; vec3 put(vec3 p,int i){ vec4 A=uA[i],B=uB[i]; p*=B.x; float c=cos(B.z),s=sin(B.z); p.xy=mat2(c,s,-s,c)*p.xy; float cy=cos(A.w),sy=sin(A.w); return A.xyz+vec3(cy*p.x+sy*p.z,p.y-B.y,-sy*p.x+cy*p.z); }`;
  const FALL = `// metres a letter is below its place, by the age of its burst (C.x: how deep, C.y: 0 the rise, 1 a knock)
float sinkAt(vec4 C,float a){ if(C.y<.5){ float x=clamp(a/${RISE.toFixed(2)},0.,1.); float e=1.-pow(1.-x*x*(1.7-.7*x),3.); return C.x*(1.-e)-C.x*.012*sin(3.1416*clamp((x-.72)/.28,0.,1.)); } float d=a<.13? smoothstep(0.,.13,a) : exp(-(a-.13)*3.2)*(1.+.9*(a-.13)); return C.x*d; }`;
  /* stone */
  const mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, vertexShader: `in vec3 aE; ${VX} uniform vec4 uC[${NL}]; out vec3 w,n,lp; out vec4 e; flat out vec2 id; void main(){ int i=int(aE.z+.5); w=put(position,i); float cy=cos(uA[i].w),sy=sin(uA[i].w); n=vec3(cy*normal.x+sy*normal.z,normal.y,-sy*normal.x+cy*normal.z); lp=position*uB[i].x; e=vec4(aE.xy,lp.y-uB[i].y,uB[i].w); id=vec2(aE.z,uB[i].x); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
    fragmentShader: `precision highp float; in vec3 w,n,lp; in vec4 e; flat in vec2 id; out vec4 o; uniform sampler2D nz; uniform float uT,uTau,uPol; uniform vec3 uRm,uC1,uL2,uC2,uAmb,uAmb2,uAlb,uFc,uRim,uLc,uKd,uKc,uFill,uStone; uniform vec4 uFog,uNl,uSw; uniform vec2 uGlint; ${noise} ${L.SKY}
void main(){ vec3 N=normalize(n), V=cameraPosition-w; float z=length(V); V/=z; float k=e.y, face=smoothstep(.97,1.1,k), bev=smoothstep(.02,.25,k)*(1.-face), hG=e.z; float px=z*.0016;
  vec2 uv=abs(N.z)>.6? lp.xy : (abs(N.y)>.7? lp.xz : vec2(lp.z,lp.y)); uv+=id.x*vec2(7.3,3.1);
  float a=texture(nz,uv*.031).r, b=texture(nz,uv*.12+.3).g, c=texture(nz,uv*vec2(.05,.36)+.7).r, d=texture(nz,uv*.55).b; float fine=1.-smoothstep(.06,.3,px);
  // stone: bedding, worn arrises, a grain that only exists close to the lens
  float bed=(c-.5)*.5+(a-.5)*.8+(b-.5)*.35, g3=texture(nz,uv*2.3).a-.5, g4=texture(nz,uv*.9+.4).b-.5, nr1=1.-smoothstep(.01,.05,px); vec3 alb=uStone*max(.25,1.+bed*(1.1-.3*uPol))*(1.+(g3*.22+g4*.5)*nr1)*mix(vec3(1.),vec3(1.05,.98,.9),smoothstep(.4,.7,a));
  N=normalize(N+(vec3((b-.5)*.12+g4*.22*nr1,(c-.5)*.14+g3*.12*nr1,0.)+vec3((d-.5)*.16*fine,0.,0.))*(1.-.6*bev)*(1.-.75*uPol));
  // sand that has not finished falling: it sheds from the top down, in tongues
  float age=e.w, cov=1.25-age*1.05; float ton=texture(nz,vec2(lp.x*.17+id.x*.37,lp.y*.018+uT*.32)).r*.62+texture(nz,vec2(lp.x*.6+id.x,lp.y*.05+uT*.75)).b*.38; float H=9.*id.y*.1; float shed=smoothstep(-.02,.14,cov-.62*clamp(lp.y/(10.*id.y),0.,1.)-(ton-.25)*1.15);
  float lie=smoothstep(.45,.85,N.y+(b-.5)*.7+(d-.5)*.3)*(.75+.25*face), foot=smoothstep(.5,-.05,hG/id.y-(b*1.0+a*.8-.55));
  float sand=clamp(max(shed,max(lie,foot)),0.,1.); vec3 sa=uAlb*(.8+.5*(ton-.5)*shed)*(.9+.35*(d-.3)); alb=mix(alb,sa,sand); 
  float ao=e.x*mix(.42,1.,smoothstep(-.2,2.6*id.y*.5,hG)); 
  // the moon, cheated forward a little for the faces and true for the edges
  float sw=smoothstep(uSw.x+uSw.y,uSw.x-uSw.y,w.x+(w.z+80.)*.25); float nk=max(0.,dot(N,uKd)), nr=max(0.,dot(N,uRm)), nw=max(0.,dot(N,uL2)); float fall=mix(.12,1.32,smoothstep(-.5*id.y,11.*id.y,hG))*mix(1.25,.7,smoothstep(-.6,.6,lp.x/(4.*id.y))); vec3 col=alb*uKc*nk*mix(1.,ao,.9)*fall*sw*mix(1.,2.3,face)*(1.+.35*(c-.5)+.3*(b-.5)); col+=alb*uC1*nr*ao*ao*sw*(1.+1.2*bev); col+=alb*uC2*nw*ao; col+=alb*mix(uAmb2,uAmb,.5+.5*N.y)*1.3*ao+alb*uFill*ao*(.35+.65*sw);
  // polished arrises, and a faint sheen of sky on the faces of the dark stone
  float gl=(1.-sand)*mix(bev*.55+.03*face,bev+.22*face,uPol); vec3 h1v=normalize(uKd+V), h2v=normalize(uRm+V); float fr=pow(1.-max(0.,dot(N,V)),4.); col+=(uKc*(pow(max(0.,dot(N,h1v)),mix(24.,60.,uPol))*1.5)+uC1*(pow(max(0.,dot(N,h2v)),26.)*1.9+fr*.35*step(0.,dot(N,uRm)+.35)))*gl*ao*sw;
  if(uPol>.5){ vec3 R=reflect(-V,N); col+=(1.-sand)*(face*.5+bev)*ao*sw*(uKc*.11*smoothstep(-.2,.9,R.y-.35*R.x+(a-.5)*.5)+uC1*.5*smoothstep(.72,1.,dot(R,normalize(vec3(-.8,.45,.35))))); }
  // sodium: a glint that walks along the edges, and the finger
  float gx=(w.x-uGlint.x)/(5.+.5*id.y); col+=uLc*exp(-gx*gx*1.6)*uGlint.y*(bev*(1.-.6*sand)*(.35+.65*smoothstep(-.4,.8,N.y-N.x*.3))*2.2+.05*face)*ao;
  if(uNl.w>.001){ vec3 l=uNl.xyz-w; float dd=dot(l,l), R=6.+dd*.045; l/=sqrt(dd); float q=max(0.,dot(N,l)); col+=uLc*uNl.w*(alb*(q*1.0+.06)+gl*pow(max(0.,dot(N,normalize(l+V))),20.)*1.6)*mix(1.,ao,.6)*40./(R*R); }
  float f=1.-exp(-z*uFog.x); vec3 fd=-V; fd.y=max(.012,fd.y*.35); col=mix(col,skyB(normalize(fd),0.)*uFog.w+uFc,f); o=vec4(max(col,0.),1.); }` });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = -1;
  /* shadow mask: the letters seen straight on, only the part above the sand */
  const ms = new THREE.Scene(), mc = new THREE.Camera(), mm = new THREE.Mesh(gf, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, depthTest: false, depthWrite: false, side: THREE.DoubleSide, vertexShader: `in vec3 aE; ${VX} uniform vec4 uWA[2],uWB[2]; uniform vec3 uL1; out float v; void main(){ int i=int(aE.z+.5), k=i<${WORDS[0].length}?0:1; vec3 p=put(position,i); vec4 A=uWA[k],B=uWB[k]; float dl=(float(gl_InstanceID)/10.-.5)*B.w/max(.05,abs(dot(uL1.xz,vec2(-B.y,B.x)))); v=(p.y-A.y)/B.z; float u=(dot(p.xz-A.xz,B.xy)-dl*dot(uL1.xz,B.xy))/A.w, vv=v-dl*uL1.y/B.z; gl_Position=vec4(u*2.-1.,clamp(vv,-.02,.97)+float(k)-1.+(vv<0.?0.:0.),0.,1.); }`, fragmentShader: 'precision highp float; in float v; out vec4 o; void main(){ if(v<0.) discard; o=vec4(1.); }' })); mm.frustumCulled = false; ms.add(mm); let mkey = '';
  const drawMask = () => { const pr = renderer.getRenderTarget(), ac = renderer.autoClear; renderer.autoClear = true; renderer.setRenderTarget(rt); renderer.render(ms, mc); renderer.setRenderTarget(pr); renderer.autoClear = ac; };
  /* sand in the air: pouring off the tops, curtains, dust at the feet, the low wave */
  const NS = phone ? 2000 : 2800, NC = 130, NP = NL * 5, NW = phone ? 16 : 22; const rnd = L.rnd;
  const quad = new THREE.InstancedBufferGeometry(); quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); quad.setIndex([0, 1, 2, 0, 2, 3]);
  const gs = quad, sa = new Float32Array((NS + NC) * 4), sb = new Float32Array((NS + NC) * 4); { const tot = lets.map((o) => o.tops.reduce((s, t) => s + t[4], 0)); const sum = tot.reduce((x, y) => x + y, 0); for (let i = 0; i < NS + NC; i++) { let q = rnd() * sum, li = 0; while (q > tot[li] && li < NL - 1) q -= tot[li++]; const o = lets[li]; let t = o.tops[0]; for (const e of o.tops) { t = e; if (q <= e[4]) break; q -= e[4]; } const u = rnd(); sa.set([t[0] + (t[2] - t[0]) * u, t[1] + (t[3] - t[1]) * u, li, i >= NS ? 1 : 0], i * 4); sb.set([rnd(), rnd(), rnd(), rnd()], i * 4); } }
  gs.setAttribute('a', new THREE.InstancedBufferAttribute(sa, 4)); gs.setAttribute('b', new THREE.InstancedBufferAttribute(sb, 4)); gs.instanceCount = NS + NC;
  const premul = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
  const falls = new THREE.Mesh(gs, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, ...premul, vertexShader: `in vec4 a,b; ${VX} uniform vec4 uC[${NL}]; uniform float uT,uPx; uniform vec4 uNl,uSw; uniform vec2 uGate; uniform float uPour; uniform vec3 uKc,uC1,uLc,uAmb; out vec2 q; out vec4 c; out vec2 sd; ${FALL}
void main(){ int i=int(a.z+.5); vec4 A=uA[i],B=uB[i],C=uC[i]; float age=B.w, big=a.w; q=position.xy; gl_Position=vec4(9.); c=vec4(0.); sd=vec2(big,b.w);
  float cy=cos(A.w),sy=sin(A.w); vec3 rt=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);
  float bt=mix(.12,2.3,pow(b.x,1.6)), t=age-bt, on=1., sink=0.; bool burst=age<4.6&&t>=0.; float life=1.1+1.1*b.y;
  if(burst&&t<life) sink=sinkAt(C,bt);
  else { if(big>.5) return; float P=2.6+3.6*b.y; float ph=uT/P+b.z, cyc=floor(ph); t=(ph-cyc)*P; float h=fract(sin(cyc*12.9898+b.w*78.233)*43758.5453); vec2 pp=A.xy+a.xy*B.x-uNl.xy; float nr=uNl.w*exp(-dot(pp,pp)/(16.*B.x)); on=step(h,.035+.6*nr+uPour*exp(-pow((A.x+a.x*B.x-uGate.x)*.35,2.))); if(on<.5||t>life||age<1.5) return; }
  float v0=.25+.5*b.z, fall=v0*t+3.6*t*t, vy=v0+7.2*t; vec3 p=vec3(a.xy*B.x,${(DEP / 2).toFixed(2)}*B.x+.12+(.25+.7*b.w)*t); vec3 w=A.xyz+vec3(cy*p.x+sy*p.z,p.y-sink-fall,-sy*p.x+cy*p.z); if(p.y-sink<.2) return;
  vec2 wd=vec2(uNl.xy-w.xy); float lift=uNl.w*exp(-dot(wd,wd)/(30.*B.x)); w.x+=(.5+1.2*b.x)*t*t*.5+lift*t*5.*(.4+b.w); w.y+=lift*t*3.4*b.z; 
  float z=distance(cameraPosition,w); float ww=big>.5? (.5+1.5*b.w)*B.x*.8 : max(.018+.03*b.w,z*1.05/uPx), ll=big>.5? (2.2+3.*b.x)*B.x*.8 : .08+vy*.034; if(big>.5) w.y-=ll*.6;
  w+=rt*q.x*ww+vec3(0.,1.,0.)*q.y*ll; float f=t/life, al=smoothstep(0.,.1,f)*(1.-f)*(1.-f*f); float sw=smoothstep(uSw.x+uSw.y,uSw.x-uSw.y,w.x+(w.z+80.)*.25); vec3 li=(uKc*.55+uC1*.32)*vec3(.72,.62,.54)*sw+uAmb*.9+uLc*uNl.w*exp(-dot(wd,wd)/60.)*1.4; float cvg=big>.5? .42 : min(1.,(.05+.06*b.w)/ww)*.34; al*=cvg; c=vec4(li*al,al*.8); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
    fragmentShader: `precision highp float; in vec2 q; in vec4 c; in vec2 sd; out vec4 o; uniform sampler2D nz; uniform float uT; void main(){ float e=1.-q.x*q.x; float m; if(sd.x>.5){ float s=texture(nz,vec2(q.x*.21+sd.y*9.,q.y*.045+uT*.55)).r*texture(nz,vec2(q.x*.55+sd.y*3.,q.y*.07+uT*.8)).b; m=smoothstep(.12,.46,s)*e*e*smoothstep(1.,.3,q.y)*smoothstep(-1.,.2,q.y); } else m=exp(-3.2*q.x*q.x)*exp(-3.*q.y*q.y)*smoothstep(1.,.8,max(abs(q.x),abs(q.y)))*1.25; o=c*m; }` })); falls.frustumCulled = false; falls.renderOrder = 7.5;
  const gp = new THREE.InstancedBufferGeometry(); gp.setAttribute('position', quad.attributes.position); gp.setIndex(quad.index); const pa = new Float32Array((NP + NW) * 4); for (let i = 0; i < NP + NW; i++) pa.set([rnd(), rnd(), rnd(), i < NP ? i % NL : -1 - (i - NP + 0.5) / NW], i * 4); gp.setAttribute('a', new THREE.InstancedBufferAttribute(pa, 4)); gp.instanceCount = NP + NW; U.uWv = { value: V4() }; U.uWind = { value: new THREE.Vector2() };
  const puffs = new THREE.Mesh(gp, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, ...premul, vertexShader: `in vec4 a; ${VX} uniform vec4 uC[${NL}]; uniform float uTau; uniform vec4 uSw,uWv; uniform vec2 uWind; uniform vec3 uKc,uC1,uAmb; out vec2 q; out vec4 c; out float sd; void main(){ q=position.xy; sd=a.x*7.+a.y*3.; gl_Position=vec4(9.); c=vec4(0.); vec3 w; float s,al; vec3 rt=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);
  if(a.w>=-.01){ int i=int(a.w+.5); vec4 A=uA[i],B=uB[i]; float t=B.w-.1*a.y-.02, life=1.2+1.3*a.z; if(t<0.||t>life) return; float f=t/life, amp=min(1.,uC[i].x/(5.*B.x)+.25); w=A.xyz+vec3((a.x-.5)*7.*B.x,0.,1.6*B.x+3.*f*a.y); s=B.x*(1.2+4.6*pow(f,.55)*(.6+.6*a.y)); w.y+=s*.42*.6+f*1.6*B.x-uA[i].w*0.; al=smoothstep(0.,.07,f)*pow(1.-f,2.1)*.55*amp*(i<${WORDS[0].length}?1.:.42); }
  else { float u=-a.w-1., t=uTau-.35-.5*a.y, life=1.7+.5*a.z; if(t<0.||t>life) return; float f=t/life, e=1.-pow(1.-f,1.7); w=vec3(uWv.x+(u-.5)*2.*uWv.y*(1.-.35*e),0.,mix(uWv.z,uWv.w,e)); s=(3.2+3.6*a.y)*(1.+1.1*e); w.y=uWind.x+s*.34; al=smoothstep(0.,.16,f)*pow(1.-f,1.5)*.2; }
  float z=distance(cameraPosition,w); al*=smoothstep(3.,14.,z); float sw=smoothstep(uSw.x+uSw.y,uSw.x-uSw.y,w.x+(w.z+80.)*.25); vec3 li=(uKc*.42+uC1*.36)*vec3(.7,.62,.56)*sw+uAmb*.8; c=vec4(li*al,al*.85); w+=rt*q.x*s*1.35; w.y+=q.y*s*.62; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
    fragmentShader: `precision highp float; in vec2 q; in vec4 c; in float sd; out vec4 o; uniform sampler2D nz; uniform float uT; void main(){ float r=dot(q,q); if(r>1.) discard; float n=texture(nz,q*.16+sd+vec2(uT*.018,-uT*.03)).r*.65+texture(nz,q*.42+sd*2.-vec2(0.,uT*.05)).g*.35; float e=(1.-r); float m=e*e*smoothstep(.30,.72,n+.22*e-.1+q.y*-.06); o=c*m*smoothstep(-1.,-.35,q.y); }` })); puffs.frustumCulled = false; puffs.renderOrder = 7.8;
  const BU = 150, BV = 9, bpos = new Float32Array(2 * (BU + 1) * (BV + 1) * 3), bex = new Float32Array(2 * (BU + 1) * (BV + 1) * 3), bix = []; for (let k = 0; k < 2; k++) for (let j = 0; j < BV; j++) for (let i = 0; i < BU; i++) { const q = k * (BU + 1) * (BV + 1) + j * (BU + 1) + i; bix.push(q, q + BU + 1, q + 1, q + 1, q + BU + 1, q + BU + 2); }
  const gb = new THREE.BufferGeometry(); gb.setAttribute('position', new THREE.BufferAttribute(bpos, 3)); gb.setAttribute('b', new THREE.BufferAttribute(bex, 3)); const bn = new Float32Array(bpos.length); gb.setAttribute('normal', new THREE.BufferAttribute(bn, 3)); gb.setIndex(bix); U.uBank = { value: 1 };
  const bank = new THREE.Mesh(gb, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, side: THREE.DoubleSide, ...premul, depthWrite: true, vertexShader: 'in vec3 b; uniform float uBank; out vec3 w,n; out vec2 h; void main(){ w=position; n=normal; w.y+=b.x*uBank-.25*(1.-uBank); h=b.xy; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }',
    fragmentShader: `precision highp float; in vec3 w,n; in vec2 h; out vec4 o; uniform sampler2D nz; uniform vec3 uL1,uC1,uL2,uC2,uAmb,uAmb2,uAlb,uAlb2,uFc,uLc,uKd,uKc; uniform vec4 uFog,uNl,uSw,uLamp; ${L.SKY}
void main(){ vec3 V=cameraPosition-w; float z=length(V); V/=z; vec3 N=normalize(n); float a=texture(nz,w.xz*.09).r, d=texture(nz,vec2(w.x*.55,w.y*.12+w.z*.1)).b, g=texture(nz,w.xz*.9+w.y*.4).a-.5; N=normalize(N+vec3((d-.5)*.5,(a-.5)*.2,g*.25*(1.-smoothstep(10.,40.,z)))); 
  float sw=smoothstep(uSw.x+uSw.y,uSw.x-uSw.y,w.x+(w.z+80.)*.25); vec3 alb=mix(uAlb,uAlb2,.25+.5*(a-.3))*(.8+.5*(d-.4))*(1.+.25*(texture(nz,vec2(w.x*.12,w.z*.9)).b-.5)); vec3 col=alb*(uKc*max(0.,dot(N,uKd))*.42*mix(.45,1.,smoothstep(0.,.35,h.y))*(1.-smoothstep(.45,1.,h.y))+uC1*max(0.,dot(N,uL1))*.35)*sw+alb*uC2*max(0.,dot(N,uL2))+alb*mix(uAmb2,uAmb,.5+.5*N.y)*mix(.7,1.,h.y);
  if(uNl.w>.001){ vec3 l=uNl.xyz-w; float dd=dot(l,l), R=6.+dd*.045; col+=uLc*uNl.w*alb*max(0.,dot(N,l/sqrt(dd)))*40./(R*R); }
  float f=1.-exp(-z*uFog.x); vec3 fd=-V; fd.y=max(.012,fd.y*.35); float al=1.-smoothstep(.55,.98,h.y+(a-.5)*.25); o=vec4(max(mix(col,skyB(normalize(fd),0.)*uFog.w+uFc,f),0.)*al,al); }` })); bank.frustumCulled = false; bank.renderOrder = 5.5;
  const nx1 = (x) => { const i = Math.floor(x), f = x - i, h = (n) => { const v = Math.sin(n * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); }, q = f * f * (3 - 2 * f); return h(i) + (h(i + 1) - h(i)) * q; }, sst = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  const buildBank = (gx) => { let q = 0; for (let k = 0; k < 2; k++) { const A = U.uWA.value[k], B = U.uWB.value[k], s = B.w / DEP, nx = -B.y, nz = B.x, sg = nz > 0 ? 1 : -1, W = words[k].l.map((o) => { const P = U.uA.value[o.i]; return [(P.x - A.x) * B.x + (P.z - A.z) * B.y, ((P.x - A.x) * nx + (P.z - A.z) * nz) * sg]; });
    for (let j = 0; j <= BV; j++) for (let i = 0; i <= BU; i++, q++) {
      const u = (i / BU) * A.w, x0 = A.x + B.x * u, z0 = A.z + B.y * u; let e = 0; while (e < W.length - 2 && u > W[e + 1][0]) e++; const [u0, f0] = W[e], [u1, f1] = W[e + 1], oz = f0 + (f1 - f0) * Math.min(1, Math.max(0, (u - u0) / (u1 - u0)));
      const n = nx1(u * 0.21 + k * 31), n2 = nx1(u * 0.5 + k * 77), amp = (0.25 + 1.7 * n * n + 0.45 * n2) * (0.6 + 0.35 * s) * sst(1, 6, Math.min(u, A.w - u) / s) * (gx == null ? 1 : 0.12 + 0.88 * sst(1.2, 5, Math.abs(x0 - gx))), wd = amp * 2.4 + 0.6, v = j / BV, gt = gx == null ? 0 : 1 - sst(2.2, 5.5, Math.abs(x0 - gx)), f = j === 0 ? -DEP * s - 2.2 : j < 3 ? -DEP * s * (1 - (j - 1) / 2) : wd * ((j - 3) / (BV - 3)), fr = oz + (DEP * s) / 2 + f, x = x0 + nx * sg * fr, z = z0 + nz * sg * fr, r = Math.max(0, 1 - Math.max(0, f) / wd);
      bpos[q * 3] = x; bpos[q * 3 + 1] = L.H(x, z) - (j === BV ? 0.25 : 0); bpos[q * 3 + 2] = z; bex[q * 3] = j ? amp * r * r * (1.5 - 0.5 * r) : -0.3; bex[q * 3 + 1] = j ? Math.max(gt, Math.min(1, Math.max(0, f / wd))) : 1; } }
    // smooth normals of the finished pile, over the smooth height field
    const p = (i) => [bpos[i * 3], bpos[i * 3 + 1] + bex[i * 3], bpos[i * 3 + 2]], M = BU + 1; for (let k = 0; k < 2; k++) for (let j = 0; j <= BV; j++) for (let i = 0; i <= BU; i++) { const o = k * M * (BV + 1), a = p(o + j * M + Math.max(0, i - 1)), b = p(o + j * M + Math.min(BU, i + 1)), c = p(o + Math.max(0, j - 1) * M + i), d = p(o + Math.min(BV, j + 1) * M + i), ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - c[0], vy = d[1] - c[1], vz = d[2] - c[2]; let X = uz * vy - uy * vz, Y = ux * vz - uz * vx, Z = uy * vx - ux * vy; if (Y < 0) { X = -X; Y = -Y; Z = -Z; } const l = Math.hypot(X, Y, Z) || 1, w = o + j * M + i; bn[w * 3] = X / l; bn[w * 3 + 1] = Y / l; bn[w * 3 + 2] = Z / l; }
    for (const t of ['position', 'b', 'normal']) gb.attributes[t].needsUpdate = true; };
  const group = new THREE.Group(); group.add(mesh, bank, falls, puffs);

  /* placing: x along the word, y of the baseline and depth come from the caller, who knows the camera */
    const sinkJs = (deep, a) => { const x = Math.min(1, Math.max(0, a / RISE)), e = 1 - Math.pow(1 - x * x * (1.7 - 0.7 * x), 3); return deep * (1 - e) - deep * 0.012 * Math.sin(Math.PI * Math.min(1, Math.max(0, (x - 0.72) / 0.28))); };
  const tapJs = (a) => (a < 0.13 ? (a / 0.13) ** 2 * (3 - (2 * a) / 0.13) : Math.exp(-(a - 0.13) * 3.2) * (1 + 0.9 * (a - 0.13)));
  return {
    group, mesh, falls, puffs, lets, words, U, V4,
    // spec[w] = { x0, s, at(x) -> [y, z, yaw] }
    place(spec, gx) {
      words.forEach((W, k) => { const S = spec[k]; for (const o of W.l) { const x = S.x0 + o.cx * S.s, [y, z, yaw] = S.at(x, o); U.uA.value[o.i].set(x, y, z, yaw || 0); U.uB.value[o.i].x = S.s; o.deep = o.hi * S.s + 1.5; o.x = x; }
        const a = U.uA.value[W.l[0].i], b = U.uA.value[W.l[W.l.length - 1].i], ux = b.x - a.x, uz = b.z - a.z, l = Math.hypot(ux, uz), m = 7 * S.s, lo = Math.min(...W.l.map((o) => U.uA.value[o.i].y)); U.uWA.value[k].set(a.x - (ux / l) * m, lo - 0.3, a.z - (uz / l) * m, l + 2 * m); U.uWB.value[k].set(ux / l, uz / l, Math.max(...W.l.map((o) => o.hi)) * 1.12 * S.s, DEP * S.s); }); mkey = ''; buildBank(gx);
    },
    // tau: seconds into the reveal, t: world clock
    update(tau, t) {
      U.uTau.value = tau; const bk = Math.min(1, Math.max(0, (tau - 0.45) / 1.5)); U.uBank.value = bk * bk * (3 - 2 * bk); let key = '';
      for (const o of lets) { const B = U.uB.value[o.i], C = U.uC.value[o.i], a = tau - o.t0, ka = t - o.tapT; if (a > RISE && ka < 5) { C.set(o.hi * B.x * 0.1, 1, 0, 0); B.y = C.x * tapJs(ka); B.w = ka; B.z = 0.02 * Math.sin(ka * 17) * Math.exp(-ka * 5) * (o.i % 2 ? 1 : -1); } else { C.set(o.deep, 0, 0, 0); B.y = sinkJs(o.deep, a); B.w = Math.max(-1, a); B.z = 0.03 * (o.i % 2 ? 1 : -1) * Math.pow(Math.max(0, 1 - Math.max(0, a) / RISE), 2); } key += B.y.toFixed(2); }
      puffs.visible = tau < 5 || lets.some((o) => t - o.tapT < 4); if (key !== mkey) { mkey = key; return true; } return false;
    },
    drawMask,
    knock(i, t) { if (i >= 0 && t - lets[i].tapT > 0.35) lets[i].tapT = t; },
    // which letter is under a ray, and where
    pick(O, d) { let best = null; for (const o of lets) { const A = U.uA.value[o.i], s = U.uB.value[o.i].x, cy = Math.cos(A.w), sy = Math.sin(A.w), nz = d.x * sy + d.z * cy; if (nz > -1e-3) continue; const zf = (DEP / 2) * s, k = (zf - ((O.x - A.x) * sy + (O.z - A.z) * cy)) / nz; if (k <= 0) continue; const x = O.x + d.x * k, y = O.y + d.y * k, z = O.z + d.z * k, lx = (x - A.x) * cy - (z - A.z) * sy, ly = y - A.y; if (lx > o.x0 * s - 0.8 && lx < o.x1 * s + 0.8 && ly > -0.5 && ly < o.hi * s + 1 && (!best || k < best.k)) best = { i: o.i, k, x, y, z, nx: sy, nz: cy }; } return best; },
      };
}
