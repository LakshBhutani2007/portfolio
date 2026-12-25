// Mocklytics: 700 lamps in black water, one bell curve. The first lamp is sodium orange; every other one is lit by a neighbour.
// Everything solid is an analytic impostor (one instanced draw, painter sorted), so edges, thin far rods and lens blur are all exact coverage.
const N = 700, OX = 0, OZ = 9;
const TAU = Math.PI * 2;

// s, x, y, z, yaw (deg, + turns left from -z), pitch, roll, focus distance, aperture
const PATH = [
  [-1.0, -5.5, 1.35, 35.5, -9, 3, 0, 24, 0.07],
  [-0.6, -3.7, 1.80, 28.4, -8, 4, 1, 18, 0.07],
  [-0.3, -1.6, 3.00, 21.8, -3.5, 4, -2, 12, 0.06],
  [0.0, 0.9, 6.40, 12.9, 11, 2, 2, 3.9, 0.045],
  [0.15, -1.1, 6.60, 8.0, 5, 2, -3, 6, 0.035],
  [0.3, -2.6, 6.70, 1.5, 6, -9, 2, 8, 0.035],
  [0.42, 2.4, 7.90, -4.0, 37, -21, -2, 10, 0.035],
  [0.53, 7.4, 9.80, -9.6, 70, -29, -4, 12, 0.03],
  [0.62, 10.8, 12.6, -14.6, 96, -32, -4, 18, 0.025],
  [0.72, 12.8, 15.4, -17.2, 120, -32, -2, 27, 0.02],
  [0.85, 11.8, 16.6, -16.0, 142, -31, 0, 28, 0.02],
  [1.0, 8.6, 15.0, -11.5, 153, -30, 1, 22, 0.025],
  [1.3, 3.5, 10.6, -1.5, 163, -28.3, 2, 12, 0.035], // from here the lens steers for the first lamp again, and flies into it: it is the moon of the next scene
  [1.45, 2.1, 9.3, 2.8, 165.3, -30.5, 0, 8, 0.05],
  [1.58, 1.0, 7.95, 6.6, 163, -29.5, -2, 6, 0.07],
  [1.8, -0.6, 4.80, 12.2, 170, -24, 1, 7, 0.05],
  [2.0, -1.6, 2.50, 16.8, 175, -18, 0, 6, 0.04],
];

// the corridor the field was grown around: x, y, z of the first flight. Kept apart so the lens can be re-timed without moving a single rod
const GROWN = [[-1, -7, 1.3, 46], [-0.6, -5.2, 1.25, 34.5], [-0.3, -2, 2.7, 24], [0, 0.9, 6.4, 12.9], [0.15, -1.1, 6.6, 8], [0.3, -2.6, 6.7, 1.5], [0.42, 2.4, 7.9, -4], [0.53, 7.4, 9.8, -9.6], [0.62, 10.8, 12.6, -14.6], [0.72, 12.8, 15.4, -17.2], [0.85, 11.8, 16.6, -16], [1, 8.6, 15, -11.5], [1.3, 3.5, 10.6, -1.5], [1.55, 1.2, 8.3, 5.6], [1.8, -0.6, 4.8, 12.2], [2, -1.6, 2.5, 16.8]];

// natural cubic spline through keys: continuous speed and acceleration, so the ride never jerks
function spline(keys) {
  const n = keys.length, m = keys[0].length - 1, X = keys.map((k) => k[0]), M = [];
  for (let c = 1; c <= m; c++) {
    const y = keys.map((k) => k[c]), u = new Float64Array(n), d = new Float64Array(n);
    for (let i = 1; i < n - 1; i++) { const h0 = X[i] - X[i - 1], h1 = X[i + 1] - X[i], sg = h0 / (h0 + h1), p = sg * d[i - 1] + 2; d[i] = (sg - 1) / p; u[i] = (6 * ((y[i + 1] - y[i]) / h1 - (y[i] - y[i - 1]) / h0) / (h0 + h1) - sg * u[i - 1]) / p; }
    for (let i = n - 2; i >= 0; i--) d[i] = d[i] * d[i + 1] + u[i];
    M.push([y, d]);
  }
  return (s, out) => {
    s = Math.min(X[n - 1], Math.max(X[0], s)); let i = 0; while (i < n - 2 && s > X[i + 1]) i++;
    const h = X[i + 1] - X[i], a = (X[i + 1] - s) / h, b = 1 - a, e = (a * a * a - a) * h * h / 6, f = (b * b * b - b) * h * h / 6;
    for (let c = 0; c < m; c++) { const [y, d] = M[c]; out[c] = a * y[i] + b * y[i + 1] + e * d[i] + f * d[i + 1]; }
    return out;
  };
}

export default {
  id: 'rods',
  async create({ THREE, phone, reduced, rest, reflector, remap, smooth, lerp, noise }) {
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(phone ? 60 : 42, 1, 0.06, 400);
    const path = spline(PATH), K = new Float64Array(8);
    let sd = 7919; const rnd = () => { sd = (sd + 0x6d2b79f5) | 0; let t = Math.imul(sd ^ (sd >>> 15), 1 | sd); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

    /* ---- the field: exactly 700, jittered, a corridor kept clear for the lens ---- */
    const bell = (x, z) => Math.exp(-(x * x) / (2 * 56) - (z * z) / (2 * 84));
    const way = [], grown = spline(GROWN); for (let s = -1; s <= 2; s += 0.004) { grown(s, K); way.push(K[0], K[1], K[2]); }
    const RX = 20, RZ = 26, cell = 1.5, GW = 40, grid = Array.from({ length: GW * GW }, () => []);
    const px = new Float32Array(N), pz = new Float32Array(N), ph = new Float32Array(N); let n = 0;
    const add = (x, z, h) => { px[n] = x; pz[n] = z; ph[n] = h; grid[((x / cell + 20) | 0) + GW * ((z / cell + 20) | 0)].push(n++); };
    const OH = 7.2; add(OX, OZ, OH);
    for (let tries = 0, slack = 1; n < N; tries++) {
      if (tries % 9000 === 8999) slack *= 0.94; if (tries % 1200 === 1199) await rest();
      const a = rnd() * TAU, r = Math.sqrt(rnd()), x = Math.cos(a) * r * RX, z = Math.sin(a) * r * RZ, g = bell(x, z), md = (0.98 + 0.5 * (1 - g)) * slack;
      const gx = (x / cell + 20) | 0, gz = (z / cell + 20) | 0; let ok = true;
      for (let j = gz - 2; ok && j <= gz + 2; j++) for (let i = gx - 2; ok && i <= gx + 2; i++) { const c = grid[i + GW * j]; if (c) for (const q of c) if ((px[q] - x) ** 2 + (pz[q] - z) ** 2 < md * md) { ok = false; break; } }
      if (!ok) continue;
      let h = 0.75 + 9 * g * (0.8 + 0.36 * rnd()) + 0.5 * rnd();
      // from the crest you must be able to find the first lamp again
      { const lx = 12 - OX, lz = -16 - OZ, L = Math.hypot(lx, lz), k = ((x - OX) * lx + (z - OZ) * lz) / L, q = Math.abs((x - OX) * lz - (z - OZ) * lx) / L; if (k > 0 && k < L && q < 1.1) h = Math.min(h, OH - 0.7 + 9.2 * k / L); if (k <= 0 && k > -4 && q < 2) h = Math.min(h, OH - 1); }
      for (let i = 0; i < way.length; i += 3) if (way[i + 1] < h + 0.75) { const d2 = (way[i] - x) ** 2 + (way[i + 2] - z) ** 2; if (d2 < 0.42) { ok = false; break; } }
      if (ok) add(x, z, h);
    }
    await rest();

    /* ---- word of mouth: who told whom. Shortest path over neighbours with very uneven talkers ---- */
    const near = []; for (let i = 0; i < N; i++) { if (i % 140 === 139) await rest(); const l = []; for (let j = 0; j < N; j++) if (j !== i) { const d = (px[i] - px[j]) ** 2 + (pz[i] - pz[j]) ** 2; if (d < 16) l.push([d, j]); } l.sort((a, b) => a[0] - b[0]); near.push(l.slice(0, 7).map(([d, j]) => [j, Math.sqrt(d) * (0.3 + 2.8 * rnd() ** 3)])); }
    for (let i = 0; i < N; i++) for (const [j, c] of near[i]) if (!near[j].some((e) => e[0] === i)) near[j].push([i, c]);
    const T = new Float64Array(N).fill(1e9), par = new Int32Array(N).fill(-1), done = new Uint8Array(N); T[0] = 0; let Tm = 0;
    for (let k = 0; k < N; k++) { let b = -1; for (let i = 0; i < N; i++) if (!done[i] && (b < 0 || T[i] < T[b])) b = i; done[b] = 1; if (T[b] < 1e8) Tm = Math.max(Tm, T[b]); for (const [j, c] of near[b]) if (T[b] + c < T[j]) { T[j] = T[b] + c; par[j] = b; } }
    const ign = new Float32Array(N); for (let i = 0; i < N; i++) ign[i] = i ? 0.045 + 0.63 * Math.pow(Math.min(1, T[i] / Tm), 1.45) : -9;
    await rest();

    /* ---- data the GPU reads by rod id ---- */
    const stat = new Float32Array(N * 8), dyn = new Float32Array(N * 4), vel = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) { stat.set([px[i], pz[i], ph[i], ign[i]], i * 4); stat.set([rnd(), i ? 0.9 + 0.25 * rnd() : 1.5, i ? 0.8 * Math.exp(-T[i] / Tm * 4) : 1, 0], (N + i) * 4); }
    const ft = (a, h) => { const t = new THREE.DataTexture(a, N, h, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; };
    const tS = ft(stat, 2), tD = ft(dyn, 1);

    const EX = 27, EZ = 33; // light map half extents
    const lm = new THREE.WebGLRenderTarget(64, 80, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    const U = {
      tS: { value: tS }, tD: { value: tD }, tL: { value: lm.texture }, uS: { value: 0 }, uT: { value: 0 }, uPx: { value: 0.001 }, uFocus: { value: 8 }, uAp: { value: 0.04 }, uFwd: { value: new THREE.Vector3() }, uLit: { value: 0 },
      uTap: { value: [0, 1, 2].map(() => new THREE.Vector4(0, 0, 0, 0)) },
    };
    const COMMON = `
      uniform float uS,uT,uLit;
      const vec3 SOD=vec3(1.,.40,.085), COOL=vec3(.66,.84,1.16), MOON=vec3(.42,.55,.85); const vec3 MD=normalize(vec3(.34,.30,-.90));
      // rgb: light, a: strength. A lamp catches as an ember of the first one, flares, then settles to its own white.
      vec4 lamp(float ign,float warm,float glow,float seed,float tap){ float e=uS-ign; float on=smoothstep(0.,.012,e), fl=on*exp(-max(e,0.)/.06); float I=on*(.42+.55*seed*seed+2.5*fl)+glow; float dusk=smoothstep(-.12,-.55,uS), moon=smoothstep(1.34,1.52,uS); if(warm>.9) I=1.7+.12*sin(uT*1.7)+glow+1.5*dusk+.9*moon; vec3 c=mix(COOL*(1.+.12*vec3(seed-.5,0.,.5-seed)),SOD,max(warm*(1.-moon),clamp(fl*1.15,0.,1.))); c=mix(c,vec3(1.,.8,.55),clamp(glow*.5,0.,.7)*(1.-warm)); c=mix(c,SOD*1.25,clamp(tap*1.3,0.,1.)*.92); return vec4(c,I+tap*2.6); }
      vec3 sky(vec3 d){ float y=abs(d.y), m=max(0.,dot(normalize(d.xz+1e-5),normalize(MD.xz))); vec3 c=vec3(.0032,.0042,.0078); c+=vec3(.015,.021,.038)*exp(-y*6.5)*(.3+2.3*m*m*m)*(1.+1.1*smoothstep(-.05,-.5,uS)); c+=vec3(.007,.0095,.0155)*uLit*exp(-y*7.); return c; }`;

    /* ---- rods: shaft strip, halo, lamp, in one instance ---- */
    const seg = 9, vp = [], ix = []; const quad = (a) => ix.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    for (let j = 0; j <= seg; j++) vp.push(-1, j / seg, 0, 1, j / seg, 0); for (let j = 0; j < seg; j++) quad(j * 2);
    for (const p of [1, 2]) { const b = vp.length / 3; vp.push(-1, -1, p, 1, -1, p, -1, 1, p, 1, 1, p); quad(b); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(vp, 3)); g.setIndex(ix); g.instanceCount = N;
    const ids = new Float32Array(N), key = new Float64Array(N), idA = new THREE.InstancedBufferAttribute(ids, 1); idA.setUsage(THREE.DynamicDrawUsage); g.setAttribute('id', idA);
    const HEAD = `uniform highp sampler2D tS,tD; uniform sampler2D tL; ${COMMON}
      vec3 lmap(vec2 p){ return textureLod(tL,p/vec2(${EX * 2}.,${EZ * 2}.)+.5,0.).rgb; }
      vec3 bend(vec4 a,vec4 d,float y){ float k=clamp(y/a.z,0.,1.2); vec2 o=d.xy*k*k; return vec3(a.x+o.x,y-.55*dot(o,o)/a.z,a.y+o.y); }`;
    const prem = { transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide };
    const mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, uniforms: U, ...prem,
      vertexShader: `in float id; ${HEAD} uniform float uPx,uFocus,uAp; uniform vec3 uFwd;
      out vec2 vP; out vec3 vW,vR,vU,vE,vG; out vec4 vM,vX; flat out vec4 vL; flat out float part;
      void main(){ int i=int(id+.5); vec4 a=texelFetch(tS,ivec2(i,0),0), b=texelFetch(tS,ivec2(i,1),0), d=texelFetch(tD,ivec2(i,0),0); part=position.z; vL=lamp(a.w,b.z,d.z,b.x,d.w);
        float r=.052*b.y, rc=.105*b.y, len=.10*b.y; float y=part<.5? mix(-.03,a.z-len*.4,position.y) : a.z;
        vec3 P=bend(a,d,y), T=normalize(bend(a,d,y+.05)-bend(a,d,y-.05)); vec3 V=cameraPosition-P; float D=length(V); V/=D; float z=max(.05,dot(-V*D,uFwd));
        float blur=max(uAp*abs(z/uFocus-1.),uPx*z*.75); vec3 R=normalize(cross(T,V)+vec3(1e-5,0.,0.));
        vX=vec4(a.z-y,y,b.x,D); vR=R; vW=P; float l2=0.;
        if(part<.5){ vU=T; float w=r+blur; vP=vec2(position.x*w,0.); P+=R*vP.x; vM=vec4(blur,r,0.,b.z); }
        else { vec3 Up=cross(V,R); vU=Up; l2=max(0.,dot(T*len,Up)); vec2 w=part<1.5? vec2(rc*8.5+blur*1.5+(b.z>.9? D*.035 : 0.)) : vec2(rc+blur,rc+blur+l2); vP=position.xy*w; P+=R*vP.x+Up*vP.y; vM=vec4(blur,part<1.5? w.x : rc,l2,b.z); }
        // what the neighbours pour on this rod, and from which side
        vec2 e=vec2(1.1,0.); vec2 q=vec2(a.x,a.y); vec3 L0=lmap(q); vE=L0; float gx=dot(lmap(q+e.xy)-lmap(q-e.xy),vec3(.333)), gz=dot(lmap(q+e.yx)-lmap(q-e.yx),vec3(.333)); vG=vec3(gx,.1*dot(L0,vec3(.333)),gz)/(.15+dot(L0,vec3(.333)));
        gl_Position=projectionMatrix*viewMatrix*vec4(P,1.); }`,
      fragmentShader: `precision highp float; in vec2 vP; in vec3 vW,vR,vU,vE,vG; in vec4 vM,vX; flat in vec4 vL; flat in float part; out vec4 o; ${COMMON} ${noise}
      void main(){ float b=vM.x, r=vM.y, D=vX.w; vec3 V=normalize(cameraPosition-vW); float fog=1.-exp(-D*.016); float nearF=smoothstep(.12,.5,D);
        if(part>.5&&part<1.5){ float x=length(vP)/r; if(x>1.) discard; float k=1.-x*x; float h=k*k*(.16/(1.+x*x*26.)+.012); o=vec4(vL.rgb*vL.a*h*(1.-.55*fog)*smoothstep(.6,3.6,D),0.); return; }
        if(part<.5){ float ax=abs(vP.x), cov=(1.-smoothstep(abs(r-b),r+b,ax))*min(1.,r/b); float u=clamp(vP.x/(r+b*.6),-1.,1.); vec3 W=normalize(cross(vR,vU)); if(dot(W,V)<0.) W=-W; vec3 n=normalize(vR*u+W*sqrt(max(0.,1.-u*u)));
          float fr=pow(1.-max(0.,dot(n,V)),3.); float ang=u*2.6+vX.z*40.; float det=smoothstep(26.,5.,D); float br=mix(.5,n2(vec2(ang*7.,vX.y*.35))*.7+n2(vec2(ang*19.,vX.y*.8))*.3,det*(1.-smoothstep(.08,.4,b/r)));
          float so=smoothstep(.15,.8,b/r), prof=mix(.10+.62*pow(abs(u),3.)*(.72-.28*u)+.34*exp(-pow((u+.36)*4.2,2.)),.15,so);
          float dt=vX.x, y=vX.y;
          // dark glass under a low moon
          vec3 c=vec3(.004,.0055,.009)+MOON*(.05*pow(max(0.,dot(n,normalize(MD+vec3(0,.2,0)))),2.)+.055*fr)*(.35+1.1*br)*(.4+.6*smoothstep(0.,3.,y))*(1.+2.2*smoothstep(-.05,-.5,uS));
          // own lamp: light piped down the glass, gathering at the edges, with a bright head that runs down as it catches
          float pipe=1.5*exp(-dt*2.4)+.34*exp(-dt*.55)+.018; c+=vL.rgb*vL.a*pipe*prof*(.8+.45*br)*1.25;
          // neighbours
          float dif=clamp(.42+dot(n,vG)*.9,0.,1.6); c+=vE*(.012+.17*prof)*(.6+.8*br)*dif*(.22+.78*exp(-dt*.28));
          // collar under the lamp, and the dark line where it meets the water
          float col=smoothstep(.16,.13,dt); c=mix(c,c*.25+vec3(.02)*pow(max(0.,1.-abs(u+.35)*2.),3.)*(1.+vL.a*4.),col*.8); c*=.35+.65*smoothstep(0.,.35,y);
          vec3 hz=sky(vec3(-V.x,.02,-V.z))+vE*.018; c=mix(c,hz,fog); float al=cov*.96*nearF; o=vec4(c*al,al); return; }
        vec2 q=vP; q.y-=clamp(q.y,-vM.z,vM.z); float d=length(q), cov=(1.-smoothstep(abs(r-b),r+b,d))*min(1.,r/b)*min(1.,(r+vM.z)/b); float t=min(1.,d/(r+b*.4)), bk=smoothstep(.5,1.6,b/r);
        vec3 n=normalize(vR*q.x/(r+b*.4)+vU*q.y/(r+b*.4)+V*sqrt(max(0.,1.-t*t))); float fr=pow(1.-max(0.,dot(n,V)),3.); vec3 H=normalize(MD+V);
        vec3 c=vec3(.006,.008,.013)+MOON*(.13*fr+1.6*pow(max(0.,dot(n,H)),60.)+.10*pow(max(0.,dot(n,MD)),2.))+vE*(.04+.20*fr*clamp(.5+dot(n,vG),0.,1.5));
        fr*=1.-.8*bk; float core=exp(-t*t*4.2); vec3 lit=vL.rgb*(.30+1.0*core)*(1.-.25*vP.y/(r+vM.z))+mix(vec3(1.,.95,.88),vec3(1.,.60,.20),vM.w)*core*core*3.4; lit=mix(lit,vL.rgb*.85*(.82+.45*smoothstep(.62,.96,d/(r+b))),bk); c=c*(1.-.6*min(1.,vL.a))+lit*vL.a*1.15;
        c=mix(c,sky(vec3(-V.x,.02,-V.z)),fog*.9); float al=cov*nearF; o=vec4(c*al,al*mix(.95,.5,bk)); }`,
    });
    const rods = new THREE.Mesh(g, mat); rods.frustumCulled = false; rods.renderOrder = 3; scene.add(rods);

    /* ---- the word itself: a bead of light that crosses from one lamp to the next ---- */
    const sp = [], si = [], SS = 18; for (let j = 0; j <= SS; j++) sp.push(-1, j / SS, 0, 1, j / SS, 0); for (let j = 0; j < SS; j++) si.push(j * 2, j * 2 + 1, j * 2 + 2, j * 2 + 2, j * 2 + 1, j * 2 + 3);
    const sg = new THREE.InstancedBufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setIndex(si); const pair = new Float32Array((N - 1) * 2); for (let i = 1; i < N; i++) { pair[i * 2 - 2] = par[i]; pair[i * 2 - 1] = i; } sg.setAttribute('pair', new THREE.InstancedBufferAttribute(pair, 2)); sg.instanceCount = N - 1;
    const sm = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, uniforms: U, ...prem,
      vertexShader: `in vec2 pair; ${HEAD} uniform float uPx; out vec2 vQ; flat out float vH; flat out float vA;
      void main(){ int i=int(pair.x+.5), j=int(pair.y+.5); vec4 a=texelFetch(tS,ivec2(i,0),0), b=texelFetch(tS,ivec2(j,0),0); float dur=.055, h=(uS-(b.w-dur))/dur; vH=h; vA=smoothstep(0.,.15,h)*(1.-smoothstep(1.3,1.9,h)); vQ=position.xy;
        if(h<0.||h>1.9){ gl_Position=vec4(2.,2.,2.,1.); return; }
        vec3 A=bend(a,texelFetch(tD,ivec2(i,0),0),a.z+.06), B=bend(b,texelFetch(tD,ivec2(j,0),0),b.z+.06); float L=length(B-A); vec3 M=(A+B)*.5+vec3(0.,.25+L*.28,0.); float t=position.y; vec3 P=mix(mix(A,M,t),mix(M,B,t),t), T=normalize(mix(M-A,B-M,t)); vec3 V=normalize(cameraPosition-P); float D=length(cameraPosition-P);
        float w=max(.013*smoothstep(0.,1.,h-t+.25)+.004,uPx*D*1.1); vA*=min(1.,.013/(uPx*D*1.1)+.3)*smoothstep(1.,3.,D); P+=normalize(cross(T,V))*position.x*w; gl_Position=projectionMatrix*viewMatrix*vec4(P,1.); }`,
      fragmentShader: `precision highp float; in vec2 vQ; flat in float vH,vA; out vec4 o; void main(){ float x=vH-vQ.y; float tail=x<0.? exp(x*40.) : exp(-x*5.); float e=max(0.,1.-vQ.x*vQ.x); o=vec4(vec3(1.,.42,.10)*tail*e*e*vA*1.5+vec3(1.,.85,.6)*exp(-x*x*260.)*e*vA*4.,0.); }`,
    });
    const sparks = new THREE.Mesh(sg, sm); sparks.frustumCulled = false; sparks.renderOrder = 4; scene.add(sparks);

    /* ---- light map: every lamp splats its light on the plane of the field ---- */
    const lg = new THREE.InstancedBufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3)); lg.setIndex([0, 1, 2, 2, 1, 3]); const lid = new Float32Array(N); for (let i = 0; i < N; i++) lid[i] = i; lg.setAttribute('id', new THREE.InstancedBufferAttribute(lid, 1)); lg.instanceCount = N;
    const lmat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { tS: U.tS, tD: U.tD, uS: U.uS, uT: U.uT, uLit: U.uLit }, ...prem, vertexShader: `in float id; uniform highp sampler2D tS,tD; ${COMMON} out vec2 v; flat out vec3 c; void main(){ int i=int(id+.5); vec4 a=texelFetch(tS,ivec2(i,0),0), b=texelFetch(tS,ivec2(i,1),0), d=texelFetch(tD,ivec2(i,0),0); vec4 l=lamp(a.w,b.z,d.z,b.x,d.w); float R=b.z>.9?7.5:4.6; v=position.xy*R; c=l.rgb*l.a*(b.z>.9?2.1:1.); gl_Position=vec4((a.xy+v)/vec2(${EX}.,${EZ}.),0.,l.a>0.001?1.:0.); if(l.a<=.001) gl_Position=vec4(3.,3.,0.,1.); }`,
      fragmentShader: `precision highp float; in vec2 v; flat in vec3 c; out vec4 o; void main(){ float r2=dot(v,v); float k=max(0.,1.-r2/21.); o=vec4(c*k*k*.42/(.55+r2),0.); }` });
    const lmesh = new THREE.Mesh(lg, lmat); lmesh.frustumCulled = false; const ls = new THREE.Scene(); ls.add(lmesh); const lc = new THREE.Camera();

    /* ---- night ---- */
    const dome = new THREE.Mesh(new THREE.SphereGeometry(180, 32, 20), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { uS: U.uS, uT: U.uT, uLit: U.uLit }, side: THREE.BackSide, depthWrite: false, depthTest: false, vertexShader: 'out vec3 d; void main(){ d=position; gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }', fragmentShader: `precision highp float; in vec3 d; out vec4 o; ${COMMON} ${noise} void main(){ vec3 v=normalize(d); vec3 c=sky(v); vec2 p=v.xz/(abs(v.y)+.22); float f=fbm2(p*1.3+vec2(uT*.006,0.)+4.); float m=max(0.,dot(v,MD)); c*=.62+.9*f; c+=MOON*pow(m,9.)*.045*smoothstep(.25,.8,f); o=vec4(c,1.); }` }));
    dome.renderOrder = 0; dome.frustumCulled = false; scene.add(dome);

    /* ---- black water: core's mirror target, own surface ---- */
    const mir = reflector({ y: 0, size: [420, 420], res: phone ? 0.5 : 0.55 }); const mu = mir.uniforms;
    const wm = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { map: mu.map, m: mu.m, tL: U.tL, uS: U.uS, uT: U.uT, uLit: U.uLit, uTap: U.uTap },
      vertexShader: 'uniform mat4 m; out vec4 c; out vec3 w; void main(){ vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; c=m*p; gl_Position=projectionMatrix*viewMatrix*p; }',
      fragmentShader: `precision highp float; in vec4 c; in vec3 w; out vec4 o; uniform sampler2D map,tL; uniform vec4 uTap[3]; ${COMMON} ${noise}
      void main(){ vec3 V=cameraPosition-w; float D=length(V); V/=D; vec2 p=w.xz; float t=uT; float far=exp(-D*.03);
        float a=n2(p*1.1+vec2(t*.22,-t*.13))-.5, b=n2(p.yx*2.7-vec2(t*.21,t*.3))-.5, e=n2(p*.23+t*.05)-.5; vec2 N=vec2(a+.22*b+.8*e,b*.3-a*.6+e)*(.12+.75*smoothstep(.35,.75,fbm2(p*.12+5.)));
        float ringL=0.; for(int i=0;i<3;i++){ vec4 q=uTap[i]; if(q.w>.001){ vec2 dd=p-q.xy; float r=length(dd), x=r-q.z; float g=exp(-x*x*.9); N+=dd/(r+.01)*sin(x*6.)*g*q.w*.9; ringL+=exp(-x*x*.5)*q.w; } }
        vec2 uv=c.xy/c.w, d=N*vec2(.012,.045)*(.25+.75*far); float st=.009+.015*far; vec3 r=vec3(0.); float W=0.; for(int i=0;i<6;i++){ float k=(float(i)-2.5)/2.5, wt=1.-.55*k*k; vec2 u=uv+d*(1.+.35*k)+vec2(0.,k*st*(.4+2.*abs(N.x)+.6)); r+=textureLod(map,clamp(u,.002,.998),mix(1.45,.8,1.-far)+.8*abs(k)).rgb*wt; W+=wt; } r/=W;
        float F=.44+.56*pow(1.-clamp(V.y,0.,1.),3.2); vec3 L=textureLod(tL,p/vec2(${EX * 2}.,${EZ * 2}.)+.5,0.).rgb; float inside=smoothstep(1.,.8,max(abs(p.x)/${EX}.,abs(p.y)/${EZ}.)); L*=inside;
        vec3 col=vec3(.0012,.0016,.003)+r*F*.92+L*vec3(.0045,.0055,.009); col+=vec3(1.,.58,.26)*ringL*.05*(1.+1.2*(a+b));
        o=vec4(mix(col,sky(vec3(-V.x,.012,-V.z)),1.-exp(-max(0.,D-6.)*.012)),1.); }`,
    });
    mir.mesh.material = wm; mir.mesh.renderOrder = 1; scene.add(mir.mesh);

    /* ---- life ---- */
    const ray = new THREE.Raycaster(), nd = new THREE.Vector2(), fwd = U.uFwd.value, rings = [{ a: -1, x: 0, z: 0 }, { a: -1, x: 0, z: 0 }, { a: -1, x: 0, z: 0 }]; let ri = 0;
    const D2R = Math.PI / 180; let H = 664;
    return {
      scene, camera, bloom: 0.16, exposure: 1.2, cutIn: [0.55, 0.67], cutOut: [0.61, 0.71], glowOut: { p: [OX, 7.2, OZ], r: 0.17, c: [1.0, 0.72, 0.42] },
      resize(w, h) { H = h; },
      pre(r) {
        r.setRenderTarget(lm); const ca = r.autoClear; r.autoClear = true; r.render(ls, lc); r.autoClear = ca;
        const p = U.uPx.value; U.uPx.value = p * 1.9; mir.render(r, scene, camera); U.uPx.value = p;
      },
      tap(x, y) {
        nd.set(x, y); camera.updateMatrixWorld(); ray.setFromCamera(nd, camera); const o = ray.ray.origin, d = ray.ray.direction; let best = 1e9, bi = 0;
        for (let i = 0; i < N; i++) { const vx = px[i] - o.x, vy = ph[i] - o.y, vz = pz[i] - o.z, k = vx * d.x + vy * d.y + vz * d.z; if (k < 0.6) continue; const m = (vx * vx + vy * vy + vz * vz - k * k) / (k * k) + k * 0.00006; if (m < best) { best = m; bi = i; } }
        const q = rings[ri++ % 3]; q.a = 0; q.x = px[bi]; q.z = pz[bi];
      },
      update({ s, t, dt, ptr, aspect }) {
        path(s, K); const wide = aspect > 1; { const a = this.cutIn, b = this.cutOut; a[0] = wide ? 0.655 : 0.55; a[1] = wide ? 0.79 : 0.67; b[0] = wide ? 0.45 : 0.61; b[1] = wide ? 0.84 : 0.71; } const life = reduced ? 0 : 1;
        camera.position.set(K[0] + Math.sin(t * 0.31) * 0.03 * life, Math.max(0.5, K[1] + Math.sin(t * 0.43) * 0.03 * life), K[2]);
        camera.rotation.set((K[4] + ptr.sy * 1.2 * ptr.on) * D2R, (K[3] - ptr.sx * 1.6 * ptr.on) * D2R, K[5] * D2R, 'YXZ');
        const fov = wide ? 42 : 60; const tn = Math.tan(fov * D2R / 2), fo = wide ? -0.13 * 2 * tn * aspect * 35 : 0; if (camera.fov !== fov || Math.abs(camera.filmOffset - fo) > 1e-3) { camera.fov = fov; camera.filmOffset = fo; camera.updateProjectionMatrix(); }
        camera.updateMatrixWorld(); camera.getWorldDirection(fwd); dome.position.copy(camera.position);
        U.uS.value = s; U.uT.value = t; U.uPx.value = 2 * tn / H; U.uFocus.value = K[6]; U.uAp.value = K[7]; U.uLit.value = smooth(remap(s, 0.05, 0.7));
        // gust and rings, 700 damped reeds
        const h = Math.min(dt, 1 / 30); nd.set(ptr.sx, ptr.sy); ray.setFromCamera(nd, camera); const o = ray.ray.origin, d = ray.ray.direction, dl = Math.hypot(d.x, d.z) || 1e-3, dx = d.x / dl, dz = d.z / dl, on = ptr.on;
        for (let k = 0; k < 3; k++) { const q = rings[k], u = U.uTap.value[k]; if (q.a >= 0) { q.a += dt; const f = q.a / 2.6; if (f >= 1) q.a = -1; u.set(q.x, q.z, 1 + 34 * f * (1 - 0.35 * f), f >= 1 ? 0 : (1 - f) * (1 - f)); } else u.w = 0; }
        const cx = camera.position.x, cz = camera.position.z, push = Math.max(-1.5, Math.min(1.5, ptr.vx * 0.35));
        for (let i = 0; i < N; i++) {
          const j = i * 4, x = px[i], z = pz[i], hh = ph[i]; let tp = 0; let fx = Math.sin(t * 0.8 + x * 0.35 + z * 0.22) * 0.012 * hh * life, fz = Math.sin(t * 0.63 + z * 0.3) * 0.010 * hh * life, gl = 0;
          if (on > 0.01) {
            const vx = x - o.x, vz = z - o.z, k = vx * dx + vz * dz;
            if (k > 0) { const p = vx * -dz + vz * dx, yr = o.y + d.y / dl * k, rad = 0.9 + k * 0.07; let w = Math.exp(-(p * p) / (rad * rad)) * on; if (yr > hh) w *= Math.exp(-(yr - hh) * 0.9); if (yr < 0) w *= Math.exp(yr * 0.9); const sg = p < 0 ? -1 : 1, A = w * Math.min(1.7, 0.35 + hh * 0.16) * life; fx += A * (-dz * (sg * 0.55 + push) + dx * 0.5); fz += A * (dx * (sg * 0.55 + push) + dz * 0.5); gl += w * 1.3; }
          }
          for (let k = 0; k < 3; k++) { const u = U.uTap.value[k]; if (u.w > 0) { const ax = x - u.x, az = z - u.y, r = Math.hypot(ax, az) + 0.01, e = r - u.z, w = Math.exp(-e * e * 0.42) * Math.sqrt(u.w), A = w * 1.5 * Math.min(1, hh * 0.15) * life; tp = Math.max(tp, w); fx += ax / r * A; fz += az / r * A; } }
          const a = i * 2; vel[a] += ((fx - dyn[j]) * 70 - vel[a] * 4.2) * h; vel[a + 1] += ((fz - dyn[j + 1]) * 70 - vel[a + 1] * 4.2) * h; dyn[j] += vel[a] * h; dyn[j + 1] += vel[a + 1] * h; dyn[j + 2] += (gl - dyn[j + 2]) * (1 - Math.exp(-(gl > dyn[j + 2] ? 22 : 3.2) * h)); dyn[j + 3] += (tp - dyn[j + 3]) * (1 - Math.exp(-(tp > dyn[j + 3] ? 30 : 6) * h));
          const ex = x - cx, ez = z - cz; key[i] = Math.floor((4000 - (ex * ex + ez * ez)) * 256) * 1024 + i; // far first
        }
        tD.needsUpdate = true; key.sort(); for (let i = 0; i < N; i++) { const v = key[i]; ids[i] = v - Math.floor(v / 1024) * 1024; } idA.needsUpdate = true;
      },
    };
  },
};
