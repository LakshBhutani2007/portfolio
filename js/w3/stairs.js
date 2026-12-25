// Hisaab: 180 steps, one for every monthly payment of a fifteen year loan, spiralling down a stone shaft.
// Each step carries a warm light under its nosing while it is still owed. As we fall the front of paid steps
// falls with us: warm goes out, moonlight takes the stone. At the bottom, one last warm step, then clear water.
// World: pool surface at y = 0, terrace at y = Y0. Past the surface the whole world is flipped, so the camera
// falls into the reflection and flies up towards the moon in it.
const N = 180, PER = 24, DA = (Math.PI * 2) / PER, H = 0.23, T = 0.065, TURN = PER * H, Y0 = N * H + 0.16, RB = 2.7, RG = 1.5, WID = 3.3, K0 = 6, TEXW = 192;
const riAt = (y) => RB + RG * Math.min(1, Math.max(0, y / Y0)), RT = RB + RG + WID;
const PHI_END = -1.62 * Math.PI * 2, A0 = PHI_END + Math.PI + 179.5 * DA + 0.16;
const MT = 0.075, MAZ = PHI_END + 0.35; // moon: almost at the zenith, so it hangs inside the eye of the spiral
const pitchK = (k) => (k <= -2 ? -1 : k >= 0 ? k : -1 + (k + 2) * (k + 2) / 4);

// natural cubic spline through (s, value): velocity and acceleration are continuous everywhere
function spline(xs, ys) {
  const n = xs.length, m = new Float64Array(n), u = new Float64Array(n);
  for (let i = 1; i < n - 1; i++) { const a = (xs[i] - xs[i - 1]) / (xs[i + 1] - xs[i - 1]), p = a * m[i - 1] + 2; m[i] = (a - 1) / p; const d = (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]) - (ys[i] - ys[i - 1]) / (xs[i] - xs[i - 1]); u[i] = ((6 * d) / (xs[i + 1] - xs[i - 1]) - a * u[i - 1]) / p; }
  for (let i = n - 2; i > 0; i--) m[i] = m[i] * m[i + 1] + u[i];
  return (x) => { let i = 0; while (i < n - 2 && x > xs[i + 1]) i++; const h = xs[i + 1] - xs[i], b = (x - xs[i]) / h, a = 1 - b; return a * ys[i] + b * ys[i + 1] + (((a * a * a - a) * m[i] + (b * b * b - b) * m[i + 1]) * h * h) / 6; };
}

// s, height, radius from the axis, orbit (turns), look azimuth away from straight across (turns), pitch, roll, vertical fov
// One even spiral: half a turn on the way down, and the gaze lifts from straight down to across the coil and
// back only once, slowly. Turning never goes much over a hundred degrees for a screen of scroll.
const PATH_M = [
  [-1.00, Y0 + 9.0, 15.5, -0.98, 0.00, -35, 0, 60],
  [-0.60, Y0 + 7.0, 8.80, -1.00, 0.00, -46, 1, 64],
  [-0.30, Y0 + 6.0, 4.40, -1.04, 0.00, -64, 1, 69],
  [0.00, Y0 + 3.6, 1.30, -1.10, 0.00, -80, 0, 73],
  [0.20, 36.0, 1.35, -1.19, 0.01, -78, -3, 74],
  [0.38, 27.4, 1.70, -1.29, 0.02, -63, -5, 74],
  [0.55, 18.9, 1.95, -1.39, 0.03, -44, -5, 75],
  [0.68, 12.9, 2.00, -1.46, 0.03, -36, -2, 75],
  [0.82, 7.30, 1.95, -1.54, 0.01, -41, 1, 77],
  [1.00, 2.60, 2.00, -1.62, 0.00, -54, 0, 80],
  [1.30, 0.00, 0.60, -1.72, 0.00, -84, 0, 70],
  [1.60, -5.0, 0.25, -1.80, 0.00, -90, 0, 62],
  [2.00, -17., 0.10, -1.89, 0.00, -90, 0, 58],
];
const PATH_D = PATH_M.map((r) => r.slice());
[52, 54, 58, 63, 64, 63, 63, 64, 67, 72, 62, 54, 50].forEach((f, i) => { PATH_D[i][7] = f; }); PATH_D[7][5] = -42; PATH_D[8][5] = -50; PATH_D[9][5] = -61;

const COMMON = (noise) => `precision highp float; precision highp sampler2D;
#define DA ${DA.toFixed(7)}
#define H ${H.toFixed(4)}
#define T ${T.toFixed(4)}
#define TURN ${TURN.toFixed(4)}
#define Y0 ${Y0.toFixed(4)}
#define A0 ${A0.toFixed(6)}
#define WID ${WID.toFixed(3)}
const vec3 ML=vec3(${(MT * Math.cos(MAZ)).toFixed(6)},1.,${(MT * Math.sin(MAZ)).toFixed(6)});
const vec3 MOON=vec3(.46,.60,.95);
uniform sampler2D uLed,uNoi; uniform vec3 uLamp; uniform float uLampK,uT,uFlip,uGlow;
float riAt(float y){ return ${RB.toFixed(2)}+${RG.toFixed(2)}*clamp(y/Y0,0.,1.); }
vec4 led(float k){ return texelFetch(uLed,ivec2(clamp(int(floor(k+.5))+${K0},0,${TEXW - 1}),0),0); }
vec4 soft(float k){ float x=clamp(k+${K0.toFixed(1)},0.,${(TEXW - 2).toFixed(1)}); int i=int(x); return mix(texelFetch(uLed,ivec2(i,1),0),texelFetch(uLed,ivec2(i+1,1),0),fract(x)); }`;
const FRAG = `
vec3 lamp(vec3 P,vec3 N){ vec3 l=uLamp-P; float d2=dot(l,l); return vec3(1.,.66,.36)*uLampK*(.25+.75*max(0.,dot(N,l)/sqrt(d2+1e-4)))*2.6/(.35+d2); }
// direct moonlight: the ray only has to clear the inner edge of the coil above
float moonVis(vec3 P,float k,float dh,float fw){ vec2 q=P.xz+ML.xz*dh; float dk=(atan(P.z,P.x)-atan(q.y,q.x))/DA; if(dk>12.) dk-=24.; if(dk<-12.) dk+=24.; float ka=k-24.+dk; float pen=.05+fw; float open=1.-smoothstep(-pen,pen,length(q)-riAt(P.y+dh)-.03); return max(open,1.-step(-6.,ka)); }
vec3 caus(vec3 P,vec3 N){ float g=exp(-P.y*.42); if(g<.02) return vec3(0); vec2 q=vec2(atan(P.z,P.x)*.96876,P.y*.22+length(P.xz)*.16); float a=texture(uNoi,q*1.15+vec2(uT*.010,uT*.013)).r, b=texture(uNoi,q*1.15+vec2(.37-uT*.012,uT*.009)).r; float c=smoothstep(.35,1.,1.-abs(a-b)*1.5); return (MOON*.10*soft(172.).a+led(179.).rgb*.05)*g*(.34+.14*c)*(.55-.45*N.y); }
float skyVis(float y,float r){ float d=(Y0-y)/7.5; return 1./(1.+d*d); }
// haze: warm where steps are still owed, moon blue where they are paid
vec3 haze(vec3 c,vec3 P,vec3 C){ float z=length(C-P); float ym=mix(C.y,P.y,.7); float k=(Y0-ym)/H; vec4 s=soft(k); vec3 f=s.rgb*vec3(.050,.040,.036)+vec3(.010,.0155,.029)*(.35+.65*s.a); float up=step(Y0-1.,P.y); f=mix(f,vec3(.0085,.0125,.023),up); c=mix(c,f,1.-exp(-z*mix(.017,.028,up)));
  vec3 d=(P-C)/max(z,1e-3); float a=dot(d.xz,d.xz)+1e-4,b=dot(C.xz,d.xz),q=b*b-a*(dot(C.xz,C.xz)-6.2); if(q>0.){ q=sqrt(q); float t0=max(0.,(-b-q)/a),t1=min(z,(-b+q)/a); c+=(MOON*.020*s.a+s.rgb*vec3(.016,.012,.008))*(1.-up)*(1.-exp(-max(0.,t1-t0)*.055)); } return c; }
// light standing in the night air above the opening
vec3 beam(vec3 C,vec3 D,float tmax){ float a=dot(D.xz,D.xz)+1e-4, t=clamp(-dot(C.xz,D.xz)/a,0.,tmax); vec3 p=C+D*t; float r=length(p.xz); float g=exp(-r*r/38.)*exp(-max(0.,p.y-Y0)*.16)*smoothstep(Y0-3.,Y0+.4,p.y)*smoothstep(Y0-4.,Y0+1.5,C.y); return vec3(1.,.50,.19)*g*.15*uGlow; }
`;

export default {
  id: 'stairs',
  async create({ THREE, phone, rest, reflector, noise, remap, smooth, damp, clamp }) {
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, 0.06, 150), root = new THREE.Group(); scene.add(root); scene.background = new THREE.Color(0.004, 0.005, 0.009);
    const F32 = (a, n) => new THREE.Float32BufferAttribute(a, n);

    // ---- a small tileable stone texture: r cloud, gb normal, a pits and grain ----
    const S = 256, hgt = new Float32Array(S * S), px = new Uint8Array(S * S * 4); { let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; const cloud = new Float32Array(S * S), oct = [];
      for (const [f, a, b] of [[4, .5, .1], [8, .27, .16], [16, .15, .22], [32, .1, .25], [64, .06, .3], [128, .0, .3]]) { const g = new Float32Array(f * f); for (let i = 0; i < f * f; i++) g[i] = rnd(); oct.push([f, a, b, g]); }
      for (const [f, a, b, g] of oct) for (let y = 0; y < S; y++) { const v = (y * f) / S, j = v | 0, fy = v - j, wy = fy * fy * (3 - 2 * fy), j0 = j * f, j1 = ((j + 1) % f) * f; for (let x = 0; x < S; x++) { const u = (x * f) / S, i = u | 0, fx = u - i, wx = fx * fx * (3 - 2 * fx), i1 = (i + 1) % f; const p = g[j0 + i], q = g[j1 + i], n = p + (g[j0 + i1] - p) * wx, m = q + (g[j1 + i1] - q) * wx, h = n + (m - n) * wy; cloud[y * S + x] += h * a; hgt[y * S + x] += h * b; } }
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = y * S + x, h = hgt[i], dx = hgt[y * S + ((x + 1) % S)] - h, dy = hgt[((y + 1) % S) * S + x] - h; px[i * 4] = clamp((cloud[i] - .54) * 2.1 + .5) * 255; px[i * 4 + 1] = clamp(.5 + dx * 1.8) * 255; px[i * 4 + 2] = clamp(.5 + dy * 1.8) * 255; px[i * 4 + 3] = clamp((h - .66) * 2.4 + .5) * 255; } }
    const noi = new THREE.DataTexture(px, S, S); noi.wrapS = noi.wrapT = THREE.RepeatWrapping; noi.magFilter = THREE.LinearFilter; noi.minFilter = THREE.LinearMipmapLinearFilter; noi.generateMipmaps = true; noi.anisotropy = 4; noi.needsUpdate = true;
    await rest();

    // ---- the ledger: one texel per step. row 0 its light and its ring, row 1 the light around it and how far it is paid ----
    const ld = new Float32Array(TEXW * 2 * 4), ledT = new THREE.DataTexture(ld, TEXW, 2, THREE.RGBAFormat, THREE.FloatType); ledT.minFilter = ledT.magFilter = THREE.NearestFilter; ledT.needsUpdate = true;
    const U = { uLed: { value: ledT }, uNoi: { value: noi }, uLamp: { value: new THREE.Vector3(0, -99, 0) }, uLampK: { value: 0 }, uT: { value: 0 }, uFlip: { value: 1 }, uGlow: { value: 1 }, uPx: { value: 0.002 }, uCam: { value: new THREE.Vector3() }, uLast: { value: 1 } };
    const mat = (vert, frag, extra = {}) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ...U, ...(extra.u || {}) }, side: THREE.DoubleSide, vertexShader: COMMON() + vert, fragmentShader: COMMON() + FRAG + 'out vec4 o;\n#define CAM (cameraPosition*vec3(1.,uFlip,1.))\n' + frag, ...(extra.p || {}) });
    const add = (g, m, order = 0) => { const x = new THREE.Mesh(g, m); x.frustumCulled = false; x.renderOrder = order; root.add(x); return x; };

    // ---- steps: bevelled tread + riser body, instanced along the helix ----
    { const P = [], O = [], NN = [], K = [], I = []; const b = 0.02, sub = phone ? 6 : 8, prof = [];
      prof.push([0, -.06, -T, 0, -1], [0, -.06, 0, 0, 1]); for (let i = 1; i < sub; i++) prof.push([i / sub, 0, 0, 0, 1]);
      for (let i = 0; i <= 3; i++) { const a = (i / 3) * Math.PI / 2; prof.push([1, -b + Math.sin(a) * b, -b + Math.cos(a) * b, Math.sin(a), Math.cos(a)]); }
      for (let i = 0; i <= 2; i++) { const a = (i / 2) * Math.PI / 2, c = .012; prof.push([1, -c + Math.cos(a) * c, -T + c - Math.sin(a) * c, Math.cos(a), -Math.sin(a)]); }
      for (let i = sub - 1; i > 0; i--) prof.push([i / sub, 0, -T, 0, -1]);
      const n = prof.length, rows = [[0, b, .02, -1, 0], [0, .006, .006, -.7, .7], [0, 0, 0, 0, 0]]; // inset of the profile, radial offset
      const ring = (u, du, ins, nr, nt) => { const s = P.length / 3; for (const q of prof) { const y = q[2] < -T / 2 ? q[2] + ins : q[2] - ins; P.push(q[0], u, y); O.push(q[1] - (q[0] === 1 ? ins : 0), du); NN.push(q[3] * nt, q[4] * nt, nr); K.push(0); } return s; };
      const r0 = ring(0, 0, .014, -1, 0), r0b = ring(0, 0, .014, -.8, .6), r1 = ring(0, .014, 0, -.35, .94), r1b = ring(0, .03, 0, 0, 1), r2 = ring(1, .2, 0, 0, 1);
      const join = (a, c) => { for (let i = 0; i < n; i++) { const j = (i + 1) % n; I.push(a + i, c + i, a + j, a + j, c + i, c + j); } }; join(r0b, r1); join(r1, r1b); join(r1b, r2);
      // inner end cap: strip between the top and bottom runs of the profile
      const top = [], bot = []; prof.forEach((q, i) => (q[2] > -T / 2 ? top : bot).push(i)); bot.reverse(); const m = Math.max(top.length, bot.length); for (let i = 0; i < m - 1; i++) { const a = top[Math.min(i, top.length - 1)], a2 = top[Math.min(i + 1, top.length - 1)], c = bot[Math.min(i, bot.length - 1)], c2 = bot[Math.min(i + 1, bot.length - 1)]; I.push(r0 + a, r0 + c, r0 + a2, r0 + a2, r0 + c, r0 + c2); }
      // riser face and the stone cheek behind it
      const q = (v, dx, y, u, du, nx, nr, k) => { P.push(v, u, y); O.push(dx, du); NN.push(nx, 0, nr); K.push(k); return P.length / 3 - 1; };
      { const a = q(1, -.055, -T + .045, 0, .055, 1, 0, 1), c = q(1, -.055, -H - T - .08, 0, .055, 1, 0, 1), d = q(1, -.055, -T + .045, 1, .2, 1, 0, 1), e = q(1, -.055, -H - T - .08, 1, .2, 1, 0, 1); I.push(a, c, d, d, c, e); }
      let pa = -1, pb = -1; for (let i = 0; i <= sub; i++) { const v = i / sub, a = q(v, -.055, -T + .045, 0, .055, 0, -1, 2), c = q(v, -.055, -H * v - T - .08, 0, .055, 0, -1, 2); if (i) I.push(pa, pb, a, a, pb, c); pa = a; pb = c; }
      const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', F32(P, 3)); g.setAttribute('off', F32(O, 2)); g.setAttribute('normal', F32(NN, 3)); g.setAttribute('kind', F32(K, 1)); g.setIndex(I); g.instanceCount = N + K0;
      add(g, mat(`in vec2 off; in float kind; out vec3 P,Nw,L; out vec2 A; flat out float k; out float kd; void main(){ k=float(gl_InstanceID)-${K0.toFixed(1)}; float y0=Y0-H*(max(k,-1.)+1.); float ri=riAt(y0); float r=ri+position.y*WID+off.y; float y=y0+position.z; if(k<-1.&&kind>.5) y=max(y,y0-T-.12); if(kind<.5) y+=led(k).a; float a=A0-(k+position.x)*DA-off.x/r; vec2 e=vec2(cos(a),sin(a)); P=vec3(e.x*r,max(y,-.02),e.y*r); Nw=vec3(e.y,0,-e.x)*normal.x+vec3(0,1,0)*normal.y+vec3(e.x,0,e.y)*normal.z; L=normal; A=vec2(position.x*DA*r+off.x,position.z); kd=kind; gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(P,1.); }`,
        `in vec3 P,Nw,L; in vec2 A; flat in float k; in float kd; void main(){ vec3 C=CAM,V=C-P; float z=length(V); V/=z; vec3 N=normalize(Nw); float r=length(P.xz),ri=riAt(P.y); float a=atan(P.z,P.x);
        vec2 uv=(kd>.5&&kd<1.5)?vec2(r*.5+k*.37,P.y*.5):(kd>1.5||abs(L.z)>.8)?vec2(A.x*.6+k*.31,P.y*.6):vec2(r,A.x)*.42+vec2(k*.377,k*.619); vec4 t=texture(uNoi,uv), t2=texture(uNoi,uv*5.3+.3); vec2 bp=(t.gb-.5)*.45+(t2.gb-.5)*.22; vec3 tg=normalize(vec3(-P.z,0,P.x)); N=normalize(N+(tg*bp.x+vec3(P.x/r,0,P.z/r)*bp.y)*.55*smoothstep(.0,.5,abs(N.y))+vec3(0,bp.y,0)*.25*(1.-abs(N.y)));
        vec3 alb=vec3(.52,.505,.49)*(.62+.55*t.r)*(.86+.28*t2.a); alb*=1.+.10*(fract(sin(k*12.9898)*43758.5)-.5);
        vec4 up=led(k-1.), me=led(k), s=soft(k), sb=soft(k+18.); float ends=.45+.55*smoothstep(.0,.35,r-ri), topf=smoothstep(.55,.9,L.y), pw=fwidth(A.x);
        vec3 E=vec3(0); float ao=1.;
        if(kd<.5){ float x=max(0.,A.x+.055), hl=.15+pw; float e=hl*hl/pow(x*x*.72+hl*hl,1.5)*.40; e+=.13/(1.+x*x*13.)*(1.-.4*x); E+=up.rgb*e*ends*topf*1.25; ao=mix(1.,.30+.70*smoothstep(-.02,.42,x),topf);
          E+=me.rgb*(1.-topf)*(L.x>.3?.10:.16); }
        else if(kd<1.5){ float dy=max(0.,-T-A.y)+.012; float d2=dy*dy+.0032; E+=me.rgb*(.056*dy/pow(d2,1.)*.62+.30)*ends*1.15; ao=.55+.45*smoothstep(H,.0,dy); }
        else { float d=length(vec2(DA*r-A.x-.03,(A.y+T)*1.0)); E+=me.rgb*.55*exp(-d*7.); }
        // the well: sky light falls down it, warm bounce rises from the coils below
        float inner=1.-smoothstep(0.,WID,r-ri); float paid=s.a, gate=max(paid,1.-smoothstep(0.,34.,k)); float sv=skyVis(P.y,r);
        vec3 cool=MOON*(.016+.26*paid+.10*sv)*(.35+.65*inner*inner)*(.45+.55*N.y+.25*max(0.,-dot(N.xz,P.xz/r)));
        float fwr=fwidth(r), mv=N.y>.2?moonVis(P,k,TURN-T-.27,fwr)*gate:0.; vec3 h=normalize(V+normalize(ML)); float gl=mix(26.,70.,t.r);
        E+=s.rgb*vec3(.075,.06,.05)*(.4+.6*inner)+sb.rgb*.030*max(0.,.4-N.y)*vec3(1.,.9,.8);
        vec3 c=alb*(E*1.18+(cool+MOON*mv*(.27+.48*paid)*max(0.,N.y))*ao+lamp(P,N)*ao);
        c+=MOON*mv*pow(max(0.,dot(N,h)),gl)*.20*(.4+t.r)*ao;
        float fr=pow(1.-max(0.,dot(N,V)),5.); c+=fr*(up.rgb*.05*topf+MOON*.05*(.2+paid))*ao;
        // nosing: a hairline of light where the bevel turns
        float bev=(1.-abs(2.*smoothstep(.0,1.,L.x)-1.))*step(.02,L.x)*step(0.,L.y)*step(kd,.5); c+=alb*caus(P,N); c+=alb*bev*(MOON*(.10+.55*gate*(sv+.35*paid)+.8*mv)+me.rgb*.05)/(1.+pw*30.);
        // the strip itself, let into the underside of the nosing
        if(kd<.5&&L.y<-.6){ float xe=DA*r-A.x; float st=smoothstep(.010-pw,.016,xe)*(1.-smoothstep(.040,.046+pw,xe))*smoothstep(.05,.09,r-ri); c+=me.rgb*st*7.*exp(-z*.02); }
        o=vec4(haze(c,P,C),1.); }`)); }

    await rest();
    // ---- soffit: one continuous plaster ribbon with a rounded inner edge and a cove into the wall ----
    { const pr = [[.4, -T], [.045, -T]], q = .115; for (let i = 0; i <= 5; i++) { const a = (i / 5) * Math.PI / 2; pr.push([.045 + q - Math.cos(a) * q, -T - .10 - Math.sin(a) * q]); } pr.push([1.1, -T - .205], [2.1, -T - .215]); for (let i = 0; i <= 5; i++) { const a = (i / 5) * Math.PI / 2; pr.push([WID - .75 + Math.sin(a) * .80, -T - .22 - (1 - Math.cos(a)) * .55]); }
      const n = pr.length, seg = phone ? 5 : 6, k1 = -K0, k2 = N + 3, M = (k2 - k1) * seg, P = [], A = [], I = [], NN = [], nr = pr.map((p, i) => { const a = pr[Math.max(0, i - 1)], b = pr[Math.min(n - 1, i + 1)]; let x = b[1] - a[1], y = -(b[0] - a[0]); const l = Math.hypot(x, y) || 1; return [x / l, y / l]; }); nr[0] = [0, 1]; nr[1] = [-1, 0]; nr[2] = [-1, 0];
      for (let j = 0; j <= M; j++) { const k = k1 + j / seg, y0 = Y0 - H * (pitchK(k) + 1), ri = riAt(y0), a = A0 - k * DA, c = Math.cos(a), s = Math.sin(a); for (let i = 0; i < n; i++) { const r = ri + pr[i][0]; P.push(c * r, y0 + pr[i][1], s * r); NN.push(c * nr[i][0], nr[i][1], s * nr[i][0]); A.push(k, pr[i][0]); } }
      for (let j = 0; j < M; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + n; I.push(a, b, a + 1, a + 1, b, b + 1); } for (let i = 1; i < n - 1; i++) I.push(0, i, i + 1); // end of the landing
      const g = new THREE.BufferGeometry(); g.setAttribute('position', F32(P, 3)); g.setAttribute('normal', F32(NN, 3)); g.setAttribute('ku', F32(A, 2)); g.setIndex(I);
      add(g, mat('in vec2 ku; out vec3 P,Nw; out vec2 A; void main(){ P=position; P.y=max(P.y,-.02); Nw=normal; A=ku; gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(P,1.); }',
        `in vec3 P,Nw; in vec2 A; void main(){ vec3 C=CAM,V=C-P; float z=length(V); V/=z; vec3 N=normalize(Nw); float r=length(P.xz); vec4 t=texture(uNoi,vec2(A.x*.11,A.y*.31)), t2=texture(uNoi,vec2(A.x*.55,A.y*1.3)); vec3 rd=vec3(P.x/r,0,P.z/r); N=normalize(N+(rd*(t.g-.5)+vec3(-rd.z,0,rd.x)*(t.b-.5))*.16+rd*(t2.g-.5)*.08);
        vec3 alb=vec3(.60,.585,.565)*(.80+.28*t.r)*(.95+.10*t2.a); vec4 s=soft(A.x), b=soft(A.x+24.), m=soft(A.x+13.); float dn=max(0.,-N.y), in_=max(0.,-dot(N,rd)), edge=1.-smoothstep(0.,2.6,A.y), cove=smoothstep(WID-1.1,WID,A.y);
        // lit from the treads a turn below: strongest mid span, soft into the cove
        vec3 E=b.rgb*dn*(.20*exp(-pow((A.y-1.9)/1.15,2.))+.035)+m.rgb*in_*.14; float under=step(24.,${N.toFixed(1)}-A.x); E*=mix(.4,1.,under);
        float sv=skyVis(P.y,r); E+=MOON*((.018+.17*b.a)*dn*(.10+1.0*edge*edge*edge+.20*smoothstep(.8,2.2,A.y))*mix(1.,.35,cove)+in_*(.030+.24*s.a+.34*sv)*(.75+.25*N.y));
        float rim=pow(1.-max(0.,dot(N,V)),3.)*(1.-smoothstep(.0,.4,A.y)); E+=MOON*rim*(.05+.25*s.a+.3*sv);
        vec3 c=alb*(E*1.25+caus(P,N)+lamp(P,N)); o=vec4(haze(c,P,C),1.); }`)); }

    await rest();
    // ---- outer wall ----
    { const g = new THREE.CylinderGeometry(RT, RB + WID, Y0 + .02, 128, 1, true); g.translate(0, (Y0 + .02) / 2, 0);
      add(g, mat('out vec3 P; void main(){ P=position; gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(P,1.); }',
        `in vec3 P; void main(){ vec3 C=CAM,V=C-P; float z=length(V); V/=z; float r=length(P.xz), a=atan(P.z,P.x); vec3 rd=vec3(P.x/r,0,P.z/r), tg=vec3(-rd.z,0,rd.x);
        float kc=mod((A0-a)/DA,24.), n=ceil(((Y0-P.y)/H-1.-kc)/24.), k=kc+24.*n, hg=P.y-(Y0-H*(k+1.)); vec2 uv=vec2(a*r,P.y);
        vec4 t=texture(uNoi,vec2(a*3./6.2831853*2.,P.y*.17)), t2=texture(uNoi,vec2(a*18./6.2831853*2.,P.y*.83)); vec3 N=normalize(-rd+(tg*(t.g-.5)+vec3(0,1,0)*(t.b-.5))*.5+(tg*(t2.g-.5)+vec3(0,1,0)*(t2.b-.5))*.5);
        // big blocks, two steps long, courses at a sixth of a turn
        float cy=P.y/(TURN/4.), row=floor(cy), cx=kc/3.+.5*mod(row,2.); vec2 f=abs(fract(vec2(cx,cy))-.5), w=fwidth(vec2(cy,cy)); vec2 dm=(.5-f)*vec2(3.*DA*r,TURN/4.); float pw=max(fwidth(P.y),.002); float j=1.-smoothstep(.004,.012+pw,min(dm.x,dm.y)); j*=.012/(.012+pw); float blk=fract(sin(floor(cx)*7.13+row*31.7+floor(mod(cx,8.))*3.1)*4375.5);
        vec3 alb=vec3(.46,.445,.43)*(.62+.52*t.r)*(.88+.22*t2.a)*(.94+.12*blk)*(1.-.45*j);
        vec3 E=vec3(0); float k0=floor(k); for(int i=-1;i<2;i++){ float kj=k0+float(i); float sx=(kj+1.-k)*DA*r, dy=Y0-H*(kj+1.)-T-P.y; float d2=sx*sx+dy*dy+.012; E+=led(kj).rgb*(smoothstep(-.03,.12,dy)*max(dy,0.)*.62/d2+.035/(.25+d2)); }
        vec4 s=soft(k); float hh=hg/TURN; E+=s.rgb*(.36*exp(-hg*.8)+.075*(1.-hh)); vec4 b=soft(k-2.);
        float top=1.-smoothstep(TURN-1.4,TURN-.5,hg)*step(18.,k), base=smoothstep(-.05,.5,hg); float sv=skyVis(P.y,r);
        E+=MOON*(.012+.125*s.a*(1.-.75*hh)+.13*sv)*(.55+.45*base)*mix(.55,1.,top);
        E*=mix(.45,1.,top);
        // the slanted patch of moon that clears the first coil
        vec3 c=alb*(E*1.35+caus(P,N)+lamp(P,N)); o=vec4(haze(c,P,C),1.); }`)); }

    // ---- terrace and kerb ----
    { const p = [[RT - .02, -.8], [RT, -.02]]; for (let i = 0; i <= 4; i++) { const a = (i / 4) * Math.PI / 2; p.push([RT + .07 - Math.cos(a) * .07, .09 + Math.sin(a) * .07]); } for (let i = 0; i <= 3; i++) { const a = (i / 3) * Math.PI / 2; p.push([RT + .48 + Math.sin(a) * .05, .11 + Math.cos(a) * .05]); } p.push([RT + .53, 0], [RT + .54, 0], [20, 0], [90, 0]);
      const g = new THREE.LatheGeometry(p.map((q) => new THREE.Vector2(q[0], q[1] + Y0)), 128);
      add(g, mat('out vec3 P,Nw; void main(){ P=position; Nw=normal; gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(P,1.); }',
        `in vec3 P,Nw; void main(){ vec3 C=CAM,V=C-P; float z=length(V); V/=z; vec3 N=normalize(Nw); if(N.y<0.) N=-N; float r=length(P.xz), a=atan(P.z,P.x); vec4 t=texture(uNoi,P.xz*.11), t2=texture(uNoi,P.xz*.71); 
        float rr=(r-RT0)/1.7, ring=floor(rr), cnt=48.; float ca=a/6.2831853*cnt+.5*mod(ring,2.); vec2 dm=(.5-abs(fract(vec2(ca,rr))-.5))*vec2(6.2831853*r/cnt,1.7); float pw=fwidth(r)+fwidth(P.x)*.0+.002; float flat_=step(RT0,r); float j=(1.-smoothstep(.006,.014+pw,min(dm.x,dm.y)))*.014/(.014+pw)*flat_; float blk=fract(sin(floor(ca)*17.13+ring*31.7)*4375.5)*flat_;
        N=normalize(N+vec3(t2.g-.5,0,t2.b-.5)*.35+vec3(t.g-.5,0,t.b-.5)*.2); vec3 alb=vec3(.34,.34,.35)*(.55+.6*t.r)*(.85+.25*t2.a)*(.82+.36*blk)*(1.-.6*j);
        vec3 E=MOON*(.10+.52*max(0.,N.y)); float ao=mix(1.,.45+.55*smoothstep(0.,.5,r-RT0-.02),flat_); vec3 c=alb*E*ao; vec3 h=normalize(V+normalize(ML)); 
        // light climbing out of the shaft: over the kerb, and in a sheen on the paving
        float inw=max(0.,-dot(N.xz,P.xz/r)); c+=alb*vec3(1.,.47,.15)*uGlow*(inw*2.4+.10*exp(-(r-RT0)*.8)*flat_+.22*(1.-flat_));
        float F=.04+.96*pow(1.-max(0.,dot(N,V)),5.); vec3 R=reflect(-V,N); c+=F*(beam(P,R,60.)*3.+vec3(.010,.015,.028))*(.4+.9*t.r)*ao*(1.-j);
        c+=alb*lamp(P,N); c=haze(c,P,C); c+=beam(C,-V,z); o=vec4(c,1.); }`.replaceAll('RT0', (RT + .53).toFixed(3)))); }
    await rest();

    // ---- bronze: a single handrail from the terrace, across the landing, down 180 steps; slim balusters ----
    const railY = (k) => Y0 - H * pitchK(k) + .72, B = [];
    { const pts = [], ks = []; const push = (r, a, y, k) => { pts.push([Math.cos(a) * r, y, Math.sin(a) * r]); ks.push(k); }; const rr = RT + .27, ya = Y0 + .16 + .84;
      const AL = (k) => A0 - k * DA; for (let i = 0; i <= 90; i++) push(rr, AL(24 - i / 5), ya + (railY(-K0) - ya) * smooth(remap(i, 70, 90)), -1); // ring from step 24 round to the landing, seen from above
      for (let i = 1; i < 12; i++) { const u = i / 12; push(rr + (riAt(Y0) + .1 - rr) * u, AL(6), railY(-K0), -1); }
      // the ring runs k = 24 .. 6 the long way; the landing sits at k = -6 .. 0, which is the same angle as 18 .. 24
      pts.length = 0; ks.length = 0;
      for (let i = 0; i <= 90; i++) push(rr, AL(i / 5), ya, -1);
      for (let i = 1; i < 14; i++) { const u = i / 14; push(rr + (riAt(Y0) + .1 - rr) * smooth(u), AL(18 + .06 * Math.sin(u * Math.PI)), ya + (railY(-K0) - ya) * smooth(u), -1); }
      const q = phone ? 4 : 5; for (let i = 0; i <= (N + K0 - .4) * q; i++) { const k = -K0 + i / q; push(riAt(Y0 - H * (pitchK(k) + 1)) + .10, AL(k), railY(k), k); }
      { const k = N - .4, r = riAt(0) + .10, y = railY(k); for (let i = 1; i <= 6; i++) push(r + .0, AL(k + i * .06), y - .1 * i * i * .16 - .02 * i, k); }
      const m = 8, P = [], NN = [], A = [], I = [], rad = .026, a = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), s = new THREE.Vector3(), n = new THREE.Vector3();
      for (let j = 0; j < pts.length; j++) { const p0 = pts[Math.max(0, j - 1)], p1 = pts[Math.min(pts.length - 1, j + 1)]; a.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]).normalize(); s.crossVectors(a, up).normalize(); n.crossVectors(s, a); for (let i = 0; i <= m; i++) { const t = (i / m) * Math.PI * 2, c = Math.cos(t), d = Math.sin(t); P.push(...pts[j]); NN.push(s.x * c + n.x * d, s.y * c + n.y * d, s.z * c + n.z * d); A.push(ks[j], rad); } }
      for (let j = 0; j < pts.length - 1; j++) for (let i = 0; i < m; i++) { const x = j * (m + 1) + i, y = x + m + 1; I.push(x, y, x + 1, x + 1, y, y + 1); }
      for (let i = 0; i <= 54; i++) { const a2 = AL(i / 3); B.push(Math.cos(a2) * rr, Y0 + .14, Math.sin(a2) * rr, ya - Y0 - .14, -1); }
      for (let i = 1; i < 9; i++) { const r = rr + (riAt(Y0) + .1 - rr) * (i / 9), a2 = AL(18.02); B.push(Math.cos(a2) * r, Y0 - .01, Math.sin(a2) * r, railY(-K0) - Y0, -1); }
      for (let i = 0; i < (N + K0) * 2; i++) { const k = -K0 + .25 + i / 2, r = riAt(Y0 - H * (pitchK(k) + 1)) + .10, a2 = AL(k), yb = Y0 - H * (Math.max(-1, Math.floor(k)) + 1) - .01; B.push(Math.cos(a2) * r, yb, Math.sin(a2) * r, railY(k) - yb, k); }
      // thin things never get thinner than a pixel: they get fainter instead, so nothing crawls
      const VS = (body) => `in vec2 kr; uniform float uPx; out vec3 P,Nw; out float k,al,tt; void main(){ vec3 c; float rad; ${body} vec4 w=modelMatrix*vec4(c,1.); float d=length(w.xyz-cameraPosition)*uPx; float R=max(rad,d*.62); al=min(1.,rad/R*1.15); P=c+Nw*R; gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(P,1.); }`;
      const FS = `in vec3 P,Nw; in float k,al,tt; void main(){ if(P.y<0.) discard; vec3 C=CAM,V=C-P; float z=length(V); V/=z; vec3 N=normalize(Nw), R=reflect(-V,N); float kk=(Y0-P.y+.8)/H; vec4 s=soft(max(k,kk*step(k,-.5))), m=soft(kk+10.); float sv=skyVis(min(P.y,Y0),0.);
        vec3 F0=vec3(.86,.62,.39); vec3 env=m.rgb*(.10+.75*smoothstep(.25,-.75,R.y))+s.rgb*.35*exp(-tt*3.5); env+=MOON*(.05+.16*s.a+.35*sv)*(.35+.65*smoothstep(-.2,.9,R.y))+MOON*1.8*(.18*s.a+.7*sv+.10)*smoothstep(.86,.985,R.y)+vec3(1.,.5,.2)*uGlow*.5*step(k,-.5)*smoothstep(.2,-.6,dot(R.xz,P.xz)/length(P.xz)-.3*R.y);
        vec3 c=F0*env*(.35+.65*smoothstep(26.,3.,z))*.95+F0*lamp(P,N)*.8+F0*.004; o=vec4(haze(c,P,C),al); }`;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', F32(P, 3)); g.setAttribute('normal', F32(NN, 3)); g.setAttribute('kr', F32(A, 2)); g.setIndex(I);
      const tr = { p: { transparent: true, side: THREE.FrontSide } }; tr.p.side = THREE.DoubleSide; add(g, mat(VS('c=position; Nw=normal; k=kr.x; rad=kr.y; tt=1.;'), FS, tr), 3);
      const cy = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true), bg = new THREE.InstancedBufferGeometry(); bg.setAttribute('position', cy.attributes.position); bg.setAttribute('normal', cy.attributes.normal); bg.setIndex(cy.index); const b1 = [], b2 = []; for (let i = 0; i < B.length; i += 5) { b1.push(B[i], B[i + 1], B[i + 2], B[i + 3]); b2.push(B[i + 4], .0085); } bg.setAttribute('ba', new THREE.InstancedBufferAttribute(new Float32Array(b1), 4)); bg.setAttribute('kr', new THREE.InstancedBufferAttribute(new Float32Array(b2), 2)); bg.instanceCount = b1.length / 4;
      add(bg, mat('in vec4 ba;' + VS('tt=position.y+.5; c=ba.xyz+vec3(0,tt*ba.w,0); Nw=vec3(normal.x,0,normal.z); k=kr.x; rad=kr.y;'), FS, tr), 2); }

    await rest();
    // ---- sky: stars, thin cloud, the moon ----
    const sky = add(new THREE.SphereGeometry(100, 24, 16), mat('out vec3 D; void main(){ vec4 w=modelMatrix*vec4(position,1.); D=(w.xyz-cameraPosition)*vec3(1.,uFlip,1.); gl_Position=projectionMatrix*viewMatrix*w; gl_Position.z=gl_Position.w*.99999; }',
      `in vec3 D; float h1(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); } void main(){ vec3 d=normalize(D), C=CAM; float y=max(d.y,0.); vec2 q=d.xz/(d.y+.35); 
      vec3 c=mix(vec3(.0085,.0125,.023),vec3(.012,.021,.048),smoothstep(0.,.5,y)); vec3 ml=normalize(ML); float ca=dot(d,ml), an=acos(clamp(ca,-1.,1.));
      float cl=texture(uNoi,q*.55+vec2(uT*.0022,0.)).r*.65+texture(uNoi,q*1.7-vec2(uT*.003,uT*.001)).r*.35; cl=smoothstep(.42,.85,cl)*smoothstep(-.02,.25,d.y);
      c+=MOON*(.30*exp(-an*13.)+.085*exp(-an*3.2))*(.55+1.1*cl); c+=vec3(.020,.028,.045)*cl;
      vec2 g=q*95., id=floor(g), f=fract(g)-.5; float h=h1(id); vec2 of=vec2(h1(id+7.3),h1(id+3.1))-.5; float pw=length(fwidth(g))*.55+.015; float dd=length(f-of*.6); float st=step(.86,h)*(1.-smoothstep(pw*.3,pw*1.1,dd))*pow(max(0.,(h-.86)*7.1),2.5)*1.3*min(1.,.10/pw)*smoothstep(.0,.2,d.y); c+=vec3(.75,.85,1.)*st*(.9+.5*sin(uT*1.7+h*90.))*(1.-.8*cl)*(1.-smoothstep(.1,.03,an));
      float R=.030, e=fwidth(an)+.0006; vec2 mq=(d.xz/d.y-ML.xz)/R; float m=1.-smoothstep(R-e,R+e,an); float mar=texture(uNoi,mq*.16+.37).r; c=mix(c,vec3(1.,.97,.90)*(2.2-1.05*smoothstep(.35,.75,mar))*(1.-.35*pow(an/R,3.))*(1.-.25*cl),m);
      c+=beam(C,d,200.); o=vec4(c,1.); }`, { p: { depthWrite: false } }), -5);

    await rest();
    // ---- pool ----
    const ref = reflector({ y: 0, res: phone ? 0.6 : 0.6, every: 1 }); /* still water, a true mirror: every frame */ ref.rt.samples = 4; const RIP = [new THREE.Vector4(0, 0, -1, 0), new THREE.Vector4(0, 0, -1, 0), new THREE.Vector4(0, 0, -1, 0)]; const PU = { map: ref.uniforms.map, m: ref.uniforms.m, uMir: { value: 0 }, uRip: { value: RIP }, uStill: { value: 1 } };
    const poolG = new THREE.RingGeometry(.001, RB + WID + .02, 96, 1); poolG.rotateX(-Math.PI / 2); ref.mesh.geometry = poolG; ref.mesh.rotation.set(0, 0, 0); ref.mesh.frustumCulled = false; const aL = A0 - N * DA;
    ref.mesh.material = mat('uniform mat4 m; out vec4 c; out vec3 P; void main(){ P=position; c=m*vec4(position,1.); gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }',
      `in vec4 c; in vec3 P; uniform sampler2D map; uniform float uMir,uStill; uniform vec4 uRip[3]; void main(){ vec3 C=cameraPosition,V=C-P; float z=length(V); V/=z; vec2 n=vec2(0); n+=(vec2(sin(P.x*1.3+P.z*.7+uT*.5),cos(P.z*1.5-P.x*.5+uT*.43))+.6*vec2(cos(P.x*2.9-P.z*1.7-uT*.8),sin(P.z*3.1+P.x*1.3-uT*.7)))*.0036/(1.+z*.08); float crest=0.;
      for(int i=0;i<3;i++){ vec4 q=uRip[i]; if(q.z<0.) continue; vec2 d=P.xz-q.xy; float r=length(d)+1e-3, fr=q.z*1.35, w=r-fr; float e=exp(-w*w*(9./(1.+q.z*1.2)))*exp(-q.z*.75)*q.w*smoothstep(0.,.25,fr+.1)*smoothstep(26.,8.,z); float ph=w*13.; n+=d/r*cos(ph)*e*.10; crest+=max(0.,sin(ph))*e; }
      n*=uStill; vec2 q=c.xy/c.w+n*vec2(.55,.55)/(1.+z*.10); vec3 r=textureLod(map,clamp(q,.001,.999),clamp(z*.04-.1,0.,1.)).rgb; vec3 N=normalize(vec3(-n.x,1.,-n.y));
      vec3 R=reflect(-V,N); vec3 far=vec3(.006,.011,.024)+soft(176.).rgb*vec3(.03,.012,.004)*smoothstep(1.4,2.8,length(P.xz)); float an=length(R.xz/max(R.y,.01)-ML.xz); an=length(P.xz-ML.xz*7.-n*14.); far+=vec3(1.,.97,.90)*1.7*(1.-smoothstep(.40,.47+fwidth(an),an))+MOON*.30*exp(-an*1.7); r=mix(far,r,uMir);
      float F=mix(.68+.32*pow(1.-max(0.,V.y),4.),1.,1.-smoothstep(.0,.9,C.y));
      // clear water: the stone floor a metre and a half down, under a net of light
      vec3 rf=refract(-V,N,.75); vec2 fp=P.xz+rf.xz/max(-rf.y,.2)*1.5; float fr=length(fp); vec4 t=texture(uNoi,fp*.23), t2=texture(uNoi,fp*.62+vec2(uT*.012,uT*.008)), t3=texture(uNoi,fp*.55-vec2(uT*.010,-uT*.011)); float ca=smoothstep(.2,1.,1.-abs(t2.r-t3.r)*1.6)*.35; float jr=1.-smoothstep(.008,.03+fwidth(fr),abs(fract(fr/.9)-.5)*.9); 
      vec2 el=vec2(cos(${aL.toFixed(5)}),sin(${aL.toFixed(5)})); float al=clamp(dot(P.xz,el),${(RB + .1).toFixed(2)},${(RB + WID).toFixed(2)}); float dl=length(P.xz-el*al), dl2=length(fp-el*clamp(dot(fp,el),${(RB + .1).toFixed(2)},${(RB + WID).toFixed(2)})); vec3 L=led(179.).rgb;
      vec3 fl=vec3(.30,.36,.36)*(.6+.6*t.r)*(1.-.4*jr)*(MOON*(.02+.05*ca*soft(170.).a)*exp(-fr*.12)+L*(.38+.10*ca)*.9/(.5+dl2*dl2*1.6)); vec3 col=r*F+fl*(1.-F)*1.6+vec3(.0012,.0030,.0042)*(1.-F)*3.;
      col+=L*.16*exp(-dl*3.2)+vec3(.5,.6,.8)*crest*.05*(L+.3); vec3 l=uLamp-P; float d2=dot(l,l); col+=vec3(1.,.66,.36)*uLampK*(pow(max(0.,dot(N,normalize(l/sqrt(d2)+V))),90.)*1.4/(1.+d2*.3)+.02/(.4+d2)); float e=smoothstep(${(RB + WID).toFixed(2)},${(RB + WID - .35).toFixed(2)},length(P.xz)); col*=.55+.45*e; o=vec4(mix(col,haze(col,P,C),.35),1.); }`, { u: PU });
    scene.add(ref.mesh);

    // ---- dust ----
    { const n = phone ? 420 : 700, P = [], I = [], pos = []; let sd = 11; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647; for (let i = 0; i < n; i++) { P.push(rnd(), rnd(), rnd(), rnd()); pos.push(0, 0, 0); } const g = new THREE.BufferGeometry(); g.setAttribute('position', F32(pos, 3)); g.setAttribute('sd', F32(P, 4));
      const m = mat(`in vec4 sd; uniform float uPx; uniform vec3 uCam; out vec4 col; void main(){ const float SP=16.; float y=mod(sd.x*SP-uT*(.02+.05*sd.w)-uCam.y,SP)-SP*.5+uCam.y; float ri=riAt(y)+.5; float r=sqrt(sd.y)*ri, a=sd.z*6.2831853+uT*.03*(sd.w-.5)+sin(uT*.2+sd.x*40.)*.05; vec3 P=vec3(cos(a)*r,y,sin(a)*r); vec4 s=soft((Y0-y)/H); vec4 w=modelMatrix*vec4(P,1.); gl_Position=projectionMatrix*viewMatrix*w; float d=length(w.xyz-cameraPosition); float px=(.0035+.006*sd.w*sd.w)/(d*uPx); float R=max(px,.8); float in_=step(.02,y)*smoothstep(Y0+7.,Y0,y); vec3 l=uLamp-P; col=vec4(s.rgb*.42+MOON*(.10+.42*s.a)+vec3(1.,.66,.36)*uLampK*1.2/(.3+dot(l,l)),min(1.,px*px/(R*R)*1.2)*smoothstep(SP*.5,SP*.3,abs(y-uCam.y))*smoothstep(.12,.7,d)*in_*(.35+.65*pow(.5+.5*sin(uT*.7+sd.z*80.),2.))); if(px>5.) col.a*=25./(px*px)*.7+.035; gl_PointSize=min(R*2.6,26.); }`,
        'in vec4 col; void main(){ vec2 q=gl_PointCoord*2.-1.; float d=dot(q,q); if(d>1.) discard; o=vec4(col.rgb*col.a*(1.-d)*(1.-d)*1.5,0.); }', { p: { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor } });
      const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 6; root.add(p); }

    // ---- path ----
    const TAB = document.documentElement.classList.contains('tab'), isTall = (a) => (TAB ? a <= 1 : phone); // tablets pick their framing by the shape of the frame, live
    const xs = PATH_M.map((k) => k[0]), rail = (keys) => [1, 2, 3, 4, 5, 6, 7].map((i) => spline(xs, keys.map((k) => k[i]))), chM = phone || TAB ? rail(PATH_M) : null, chD = !phone || TAB ? rail(PATH_D) : null; let ch = phone ? chM : chD; const D2R = Math.PI / 180, TAU = Math.PI * 2;
    camera.rotation.order = 'YXZ'; camera.view = { enabled: true, fullWidth: 1, fullHeight: 1, offsetX: 0, offsetY: 0, width: 1, height: 1 };

    // where a ray meets the building: 1 stairs, 2 wall, 3 pool, 0 nothing. hit = { t, k }
    const hit = { t: 0, k: 0 }; const cast = (o, d) => {
      let pn = null, pr = 0; for (let t = 0; t < 70; t += .22) { const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t, r = Math.hypot(x, z), ri = riAt(y); hit.t = t; if (y <= 0) { hit.k = N; return 3; }
        let kc = ((A0 - Math.atan2(z, x)) / DA) % PER; if (kc < 0) kc += PER; const g = ((Y0 - y) / H - 1 - kc) / PER, n = Math.floor(g); if (y < Y0 && r > ri + WID) { hit.k = kc + PER * Math.ceil(g); return 2; }
        if (y > Y0 - .1 && r > ri + WID && d.y < 0 && y < Y0 + .15) { hit.k = -1; return 2; }
        if (pn !== null && r > ri && pr > ri && Math.abs(n - pn) === 1) { const k = kc + PER * Math.max(n, pn); if (k > -K0 && k < N) { hit.k = k; return 1; } } pn = n; pr = r; } return 0; };

    const pulses = [{ k: 0, t0: -99 }, { k: 0, t0: -99 }]; let now = 0, pi = 0, ri_ = 0, lampT = 8, nextDrip = 3, front = 0; const V0 = 15, AC = 24, tOf = (d) => (-V0 + Math.sqrt(V0 * V0 + 2 * AC * d)) / AC; const landed = [true, true];
    const ro = new THREE.Vector3(), rd = new THREE.Vector3(); const ray = (nx, ny) => { ro.setFromMatrixPosition(camera.matrixWorld); rd.set(nx, ny, .5).applyMatrix4(camera.projectionMatrixInverse).applyMatrix4(camera.matrixWorld).sub(ro).normalize(); if (U.uFlip.value < 0) { ro.y = -ro.y; rd.y = -rd.y; } };
    const ripple = (x, z, a) => { const r = RIP[ri_++ % 3]; r.set(x, z, 0, a); };
    const lx = Math.cos(aL) * (RB + .9), lz = Math.sin(aL) * (RB + .9);

    const fsp = spline([0.03, .12, .22, .38, .47, .55, .64, .75, .85], [-.6, 28, 58, 91, 99, 112, 131, 158, 178.5]); const frontAt = (s) => (s <= .03 ? -.6 : s >= .85 ? 178.5 : Math.min(178.5, Math.max(-.6, fsp(s))));
    const ledger = (s) => {
      front = frontAt(s); const last = 1 - smooth(remap(s, 1.06, 1.24)); U.uLast.value = last;
      for (let i = 0; i < TEXW; i++) { const k = i - K0; let r = 0, g = 0, b = 0, a = 0, paid = 0; if (k >= -1 && k < N) {
          const x = k - front; paid = k >= N - 2 ? 1 - last : 1 - smooth(clamp((x + .2) / 1.4)); const w = 1 - paid; const shine = 1 + .5 * Math.exp(-((x - 1.6) * (x - 1.6)) / 3) * (s > 0.03 ? 1 : 0) + (k >= N - 2 ? .7 * smooth(remap(s, .8, .9)) : 0);
          r = w * shine; g = .41 * w * shine; b = .098 * w * shine; r += .050 * paid; g += .070 * paid; b += .120 * paid;
          const fl = Math.exp(-((x + .5) * (x + .5)) / 1.1) * smooth(remap(s, .03, .06)) * smooth(remap(s, .86, .84)); r += .50 * fl; g += .62 * fl; b += .85 * fl; // the payment itself
          for (let j = 0; j < 2; j++) { const p = pulses[j], d = k - p.k; if (d < 0) continue; const tau = now - p.t0 - tOf(d); if (tau < 0 || tau > 1.4) continue; const e = Math.exp(-tau * 6.5) * Math.min(1, tau * 30), q = e * (2.8 + .8 * Math.sin(tau * 34) * Math.exp(-tau * 2)); r += q; g += q * .68; b += q * .40; a += .034 * Math.exp(-tau * 4.5) * Math.sin(tau * 26) ** 2; } }
        const o = i * 4; ld[o] = r; ld[o + 1] = g; ld[o + 2] = b; ld[o + 3] = a; ld[TEXW * 4 + o + 3] = k < 0 ? 1 - smooth(clamp((-1 - front + .5) / 2)) : k >= N ? 1 - last * 1 : paid; }
      // running mean over eleven steps
      const W = 5, base = TEXW * 4; for (let c = 0; c < 3; c++) { let sum = 0; for (let i = -W; i < TEXW; i++) { const inn = i + W, out = i - W - 1; if (inn < TEXW) sum += ld[inn * 4 + c]; if (out >= 0) sum -= ld[out * 4 + c]; if (i >= 0) ld[base + i * 4 + c] = Math.max(0, sum) / (2 * W + 1); } }
      { let pv = ld[base + 3]; for (let i = 1; i < TEXW; i++) { const o = base + i * 4 + 3, v = ld[o]; pv = pv + (v - pv) * .35; ld[o] = pv; } }
      ledT.needsUpdate = true;
    };

    const inst = {
      scene, camera, bloom: 0.17, exposure: 1.3, cutIn: [0.5, 0.5], cutOut: [0.43, 0.6], glowOut: { d: [MT * Math.cos(MAZ), -1, MT * Math.sin(MAZ)], r: 0.030, c: [0.86, 0.93, 1.0] },
      pre(r) { const y = camera.position.y; if (ref.mesh.visible && y < 24 && y > 0) ref.render(r, scene, camera); },
      tap(nx, ny) { camera.updateMatrixWorld(); ray(nx, ny); const h = cast(ro, rd); if (h === 3 && camera.position.y > 0) { ripple(ro.x + rd.x * hit.t, ro.z + rd.z * hit.t, 1); } let k = h ? hit.k : (Y0 - Math.min(Y0, Math.abs(camera.position.y))) / H; if (h === 3) k = N - 30; const j = pi++ % 2; pulses[j].k = Math.floor(clamp(k, -1, N - 2)); pulses[j].t0 = now; landed[j] = false; },
      update({ s, t, dt, ptr, aspect, reduced, h: ph }) {
        now = reduced ? now + dt : t; const A = ptr.on, tall = isTall(aspect); ch = tall ? chM : chD; this.cutOut[0] = tall ? 0.43 : 0.36; this.cutOut[1] = tall ? 0.6 : 0.52;
        for (let j = 0; j < 2; j++) if (!landed[j] && now - pulses[j].t0 > tOf(N - 1 - pulses[j].k)) { landed[j] = true; ripple(lx, lz, 1.2); }
        if (!reduced && t > nextDrip) { nextDrip = t + 4.5; const q = t * 12.9898 % TAU; ripple(Math.cos(q) * 1.1, Math.sin(q) * 1.1, .35); }
        for (const r of RIP) if (r.z >= 0) { r.z += dt; if (r.z > 7) r.z = -1; }
        const y = ch[0](s), rc = ch[1](s), or = ch[2](s) * TAU + ptr.sx * A * .16 * smooth(remap(s, -.5, 0)), look = or + Math.PI + ch[3](s) * TAU; const life = reduced ? 0 : 1;
        camera.position.set(Math.cos(or) * rc, y, Math.sin(or) * rc);
        camera.rotation.set((ch[4](s) + ptr.sy * A * 3) * D2R + life * Math.sin(t * .31) * .004, -Math.PI / 2 - look + life * Math.sin(t * .23) * .005, (ch[5](s) + ptr.sx * A * 1.5) * D2R + life * Math.sin(t * .27) * .006);
        const fov = ch[6](s); camera.fov = fov; camera.view.offsetX = tall ? 0 : (TAB ? -.15 : .13) * smooth(remap(s, -1, -.2)) * smooth(remap(s, 2, 1.1)); camera.view.offsetY = tall ? .09 : .02; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
        const under = y < .07; root.scale.y = under ? -1 : 1; U.uFlip.value = under ? -1 : 1; ref.mesh.visible = !under; root.updateMatrixWorld(true);
        sky.position.set(camera.position.x, camera.position.y * U.uFlip.value, camera.position.z); U.uCam.value.set(camera.position.x, Math.abs(y), camera.position.z);
        PU.uMir.value = smooth(remap(y, 23, 15)); PU.uStill.value = smooth(remap(y, .05, .9)); U.uT.value = t; U.uPx.value = 2 * Math.tan(fov * D2R / 2) / Math.max(2, ph); U.uGlow.value = 1 - .9 * smooth(remap(s, .05, .8));
        ledger(s);
        U.uLampK.value = A; if (A > .01) { ray(ptr.sx, ptr.sy); const h = cast(ro, rd); const want = h ? Math.max(.6, hit.t - .75) : 9; lampT = damp(lampT, want, dt > 0 ? 9 : 1e3, dt || 1); U.uLamp.value.copy(rd).multiplyScalar(lampT).add(ro); }
      },
    };
    return inst;
  },
};
