// Column Seven: arrive at a drowned temple at night, walk its nave at human height, watch the seventh
// column ignite from the base up, stand under it, then go up through the inside of its light.
// All haze (moon shafts, red halo, lamp glow) is integrated in closed form inside every material, so it
// is noise free, correctly occluded and costs no overdraw.
const XR = 9, STEP = 11, TOP = 30; // right row x, column spacing, underside of the abacus
const colX = (i) => -6 + 6.5 * Math.pow(Math.max(0, i) / 6, 2.6), colZ = (i) => -i * STEP;

// natural cubic spline: C2, so the camera never jerks between keys
function spline(xs, ys) {
  const n = xs.length, h = [], a = new Array(n).fill(0), l = new Array(n).fill(1), m = new Array(n).fill(0), z = new Array(n).fill(0), c = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) h[i] = xs[i + 1] - xs[i];
  for (let i = 1; i < n - 1; i++) { a[i] = 3 * ((ys[i + 1] - ys[i]) / h[i] - (ys[i] - ys[i - 1]) / h[i - 1]); l[i] = 2 * (xs[i + 1] - xs[i - 1]) - h[i - 1] * m[i - 1]; m[i] = h[i] / l[i]; z[i] = (a[i] - h[i - 1] * z[i - 1]) / l[i]; }
  for (let i = n - 2; i >= 0; i--) c[i] = z[i] - m[i] * c[i + 1];
  return (x) => { let i = 0; while (i < n - 2 && x > xs[i + 1]) i++; const d = x - xs[i], b = (ys[i + 1] - ys[i]) / h[i] - h[i] * (c[i + 1] + 2 * c[i]) / 3, k = (c[i + 1] - c[i]) / (3 * h[i]); return ys[i] + d * (b + d * (c[i] + d * k)); };
}

/* ---- geometry: k = (flute coordinate, flute depth or -1, baked occlusion, edge wear) ---- */
class Build {
  constructor() { this.p = []; this.n = []; this.u = []; this.k = []; this.i = []; }
  v(p, n, u, k) { this.p.push(...p); this.n.push(...n); this.u.push(...u); this.k.push(...k); return this.p.length / 3 - 1; }
  // planar quad, a b c d counter-clockwise seen from outside; uv in metres
  quad(a, b, c, d, ao = [1, 1, 1, 1], e = 0) {
    const s = (p, q) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]], x = s(b, a), y = s(d, a); let n = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]]; const l = Math.hypot(...n) || 1; n = n.map((q) => q / l);
    const T = Math.abs(n[1]) > 0.99 ? [1, 0, 0] : ((q) => [n[2] / q, 0, -n[0] / q])(Math.hypot(n[0], n[2])), B = [n[1] * T[2] - n[2] * T[1], n[2] * T[0] - n[0] * T[2], n[0] * T[1] - n[1] * T[0]], dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
    const o = [a, b, c, d].map((p, j) => this.v(p, n, [dot(p, T), dot(p, B)], [0, -1, ao[j], e])); this.i.push(o[0], o[1], o[2], o[0], o[2], o[3]);
  }
  // bevelled block, centre base at (x,y,z)
  box(x, y, z, w, h, d, b = 0.06, aoB = 1, aoT = 1, ry = 0) {
    const c = Math.cos(ry), s = Math.sin(ry), W = w / 2, D = d / 2, P = (sx, sy, sz, ax) => { const X = sx * (W - (ax === 0 ? 0 : b)), Y = sy > 0 ? h - (ax === 1 ? 0 : b) : (ax === 1 ? 0 : b), Z = sz * (D - (ax === 2 ? 0 : b)); return [x + X * c + Z * s, y + Y, z - X * s + Z * c]; };
    const A = (p) => (p[1] > y + h / 2 ? aoT : aoB), q = (e, ...v) => this.quad(...v, v.map(A), e);
    q(0, P(-1, -1, 1, 2), P(1, -1, 1, 2), P(1, 1, 1, 2), P(-1, 1, 1, 2)); q(0, P(1, -1, -1, 2), P(-1, -1, -1, 2), P(-1, 1, -1, 2), P(1, 1, -1, 2));
    q(0, P(1, -1, 1, 0), P(1, -1, -1, 0), P(1, 1, -1, 0), P(1, 1, 1, 0)); q(0, P(-1, -1, -1, 0), P(-1, -1, 1, 0), P(-1, 1, 1, 0), P(-1, 1, -1, 0));
    q(0, P(-1, 1, 1, 1), P(1, 1, 1, 1), P(1, 1, -1, 1), P(-1, 1, -1, 1)); q(0, P(-1, -1, -1, 1), P(1, -1, -1, 1), P(1, -1, 1, 1), P(-1, -1, 1, 1));
    for (const X of [1, -1]) for (const Y of [1, -1]) for (const Z of [1, -1]) { const a = P(X, Y, Z, 0), b2 = P(X, Y, Z, 1), c2 = P(X, Y, Z, 2); if (X * Y * Z > 0) q(1, a, b2, c2, c2); else q(1, a, c2, b2, b2); }
    for (const t of [1, -1]) { // edges: 4 vertical, 4 along x, 4 along z
      q(1, P(t, -1, t, 2), P(t, -1, t, 0), P(t, 1, t, 0), P(t, 1, t, 2)); q(1, P(-t, -1, t, 0), P(-t, -1, t, 2), P(-t, 1, t, 2), P(-t, 1, t, 0));
      q(1, P(-t, 1, t, 2), P(t, 1, t, 2), P(t, 1, t, 1), P(-t, 1, t, 1)); q(1, P(-t, -1, t, 1), P(t, -1, t, 1), P(t, -1, t, 2), P(-t, -1, t, 2));
      q(1, P(t, 1, t, 0), P(t, 1, -t, 0), P(t, 1, -t, 1), P(t, 1, t, 1)); q(1, P(t, -1, t, 1), P(t, -1, -t, 1), P(t, -1, -t, 0), P(t, -1, t, 0));
    }
  }
  // turned moulding: runs of [radius, y, occlusion, wear]; each run is smooth, creases between runs
  lathe(runs, seg) {
    for (const r of runs) {
      const N = r.map((_, j) => { const a = r[Math.max(0, j - 1)], b = r[Math.min(r.length - 1, j + 1)], x = b[1] - a[1], y = -(b[0] - a[0]), l = Math.hypot(x, y) || 1; return [x / l, y / l]; }); let len = 0; const st = [];
      r.forEach((q, j) => { if (j) len += Math.hypot(q[0] - r[j - 1][0], q[1] - r[j - 1][1]); const row = []; for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); row.push(this.v([c * q[0], q[1], s * q[0]], [c * N[j][0], N[j][1], s * N[j][0]], [-a * 1.9, len + q[1]], [0, -1, q[2] ?? 1, q[3] ?? 0])); } st.push(row); });
      for (let j = 0; j < r.length - 1; j++) for (let i = 0; i < seg; i++) { const a = st[j][i], b = st[j + 1][i]; this.i.push(a, b, a + 1, a + 1, b, b + 1); }
    }
  }
  geo(THREE) { const g = new THREE.BufferGeometry(), F = (a, n) => new THREE.Float32BufferAttribute(a, n); g.setAttribute('position', F(this.p, 3)); g.setAttribute('normal', F(this.n, 3)); g.setAttribute('uv', F(this.u, 2)); g.setAttribute('k', F(this.k, 4)); g.setIndex(this.i); return g; }
}
const FL = 24, HW = 0.39, Q = [-0.5, -HW, -0.3, -0.16, 0, 0.16, 0.3, HW];
function shaft(rows, top = []) { // rows: [y, radius, flute depth 0..1, occlusion]
  const b = new Build(), n = FL * Q.length, all = rows.concat(top);
  all.forEach(([y, R, dep, ao], j) => { for (let i = 0; i <= n; i++) { const f = Math.floor(i / Q.length) + Q[i % Q.length], a = (f / FL) * Math.PI * 2, q = Q[i % Q.length] / HW, r = R * (1 - 0.077 * dep * Math.sqrt(Math.max(0, 1 - q * q))), c = Math.cos(a), s = Math.sin(a), up = j >= rows.length ? 1 : 0; b.v([c * r, y, s * r], up ? [0, 1, 0] : [c, 0, s], [-a * 1.9, y], [-f, up ? -2 : dep, ao, up]); } });
  for (let j = 0; j < all.length - 1; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, c = a + n + 1; b.i.push(a, c, a + 1, a + 1, c, c + 1); } return b;
}

/* ---- shared light and air ---- */
const LIGHT = `
uniform vec3 uC, uLamp; uniform vec2 uBM[8]; uniform float uH, uRed, uPul, uLampK, uT;
const vec3 ML=vec3(.6186,.7423,.2577); const vec3 MC=vec3(.42,.55,.85), RC=vec3(1.,.030,.012), RE=vec3(1.,.014,.005), RH=vec3(1.,.145,.028), WC=vec3(1.,.43,.125);
float sq(float x){ return x*x; }
float zeta(vec3 p){ return p.z+(${XR}.-p.x)*.4167; }
float beam(int i,float x0){ vec2 b=uBM[i]; float u=(x0-b.x)/b.y; u*=u; return exp(-u*u*u)*(.72+.28*sin(x0*5.3+float(i)*2.1)*sin(x0*2.3+uT*.11+float(i))); }
float gap(float z){ float a=(z-5.5)*.5712; return clamp(.6+.62*cos(a)-.17*cos(2.*a)-.08*cos(3.*a),0.,1.); }
// everything the air adds between the eye and a surface, and what it takes away
vec3 air(vec3 ro, vec3 rd, float T, out float tr){
  tr=exp(-T*.0075); float side=max(0.,dot(rd,vec3(.45,.10,-.89))); vec3 c=(1.-tr)*mix(vec3(.0030,.0044,.0092),vec3(.015,.022,.042),side*side*side*side);
  float y0=max(ro.y,0.), y1=max(ro.y+rd.y*T,0.), dy=y1-y0; float lm=abs(dy)<.02? exp(-y0*.55) : (exp(-y0*.55)-exp(-y1*.55))/(.55*dy); c+=vec3(.016,.024,.045)*(1.-exp(-lm*T*.016));
  float z0=zeta(ro), dz=rd.z-rd.x*.4167; dz=(dz<0.?-1.:1.)*max(abs(dz),.45); float th=6.2/abs(dz), acc=0.;
  for(int i=0;i<8;i++){ float t=(5.5-float(i)*11.-z0)/dz; if(t<1.||t>T+1.2) continue; vec3 p=ro+rd*t; float v=smoothstep(1.,9.,t)*smoothstep(-1.2,1.2,T-t)*smoothstep(-.1,.6,p.y); acc+=v*beam(i,p.x-p.y*.8333)*(.30+.70*exp(-p.y*.07))*exp(-t*.013)*(i>4? 1.-.75*min(uRed,1.):1.); }
  c*=1.-.3*min(uRed,1.); c+=MC*acc*th*.0082*(.6+1.2*side);
  if(uRed>0.){ vec2 o=ro.xz-uC.xz; float A=max(dot(rd.xz,rd.xz),.004), sA=sqrt(A), tm=-dot(o,rd.xz)/A; float T2=rd.y>.001? min(T,(uH+3.-ro.y)/rd.y) : T; float tq=min(tm,max(T2,0.)); vec2 oq=o+rd.xz*tq; float a=sqrt(dot(oq,oq)+2.2); float I=(atan((T2-tm)*sA/a)+atan(tm*sA/a))/(sA*a); float yc=ro.y+rd.y*clamp(tq,0.,T);
    c+=RC*uRed*(1.+uPul)*max(I,0.)*smoothstep(-3.,1.,yc)*(.045+.085*exp(-max(yc,0.)*.08))*exp(-clamp(tm,0.,T)*.010); }
  if(uLampK>.001){ vec3 o=ro-uLamp; float tm=-dot(o,rd), a=sqrt(max(dot(o,o)-tm*tm,0.)+.02); c+=WC*uLampK*.034*(atan((T-tm)/a)+atan(tm/a))/a*exp(-a*.55); }
  return c; }
`;
const VS = `
in vec4 k; out vec3 w,n,tg; out vec2 uvm; out vec4 kk; flat out vec4 ia; uniform float uCut;
#ifdef USE_INSTANCING
in vec4 aI;
#endif
void main(){ vec3 p=position, N=normal; vec4 I=vec4(0.,.37,0.,0.);
#ifdef USE_INSTANCING
  I=aI;
#endif
#ifdef RUIN
  float a=atan(p.z,p.x); float y=p.y<=1.? p.y : mix(1.,I.z,min(1.,(p.y-1.)/10.)); float br=smoothstep(.75,1.,y/I.z);
  vec2 h=p.xz+I.y*17.; vec4 f=vec4(h.x*1.1+h.y*.6,h.y*2.1-h.x*1.4,h.x*3.7+h.y*2.3,h.y*5.3-h.x*3.9), A=vec4(.20,.12,.08,.05), s=sin(f)*A, g=cos(f)*A; vec2 tl=.30*vec2(sin(I.y*50.),cos(I.y*50.)); p.y=y+br*(s.x+s.y+s.z+s.w+dot(p.xz,tl));
  if(k.y<-1.5) N=normalize(vec3(-(tl.x+g.x*1.1-g.y*1.4+g.z*3.7-g.w*3.9)*.45,1.,-(tl.y+g.x*.6+g.y*2.1+g.z*2.3+g.w*5.3)*.45));
#endif
  mat4 M=modelMatrix;
#ifdef USE_INSTANCING
  M=modelMatrix*instanceMatrix;
#endif
  vec4 q=M*vec4(p,1.); w=q.xyz; mat3 R=mat3(M); n=normalize(R*N); vec3 t=abs(N.y)>.99? vec3(1.,0.,0.) : normalize(vec3(N.z,0.,-N.x)); tg=normalize(R*t);
  uvm=uv+vec2(I.y*7.3,I.y*3.1); 
#ifdef RUIN
  if(k.y<-1.5) uvm=p.xz+I.y*9.; else uvm.y+=p.y-position.y;
#endif
  kk=vec4(k.xyz,k.w); ia=I; gl_Position=projectionMatrix*viewMatrix*q; }`;
const STONE = `precision highp float; precision highp sampler2D;
in vec3 w,n,tg; in vec2 uvm; in vec4 kk; flat in vec4 ia; out vec4 o; uniform sampler2D tR,tS,tW; uniform float uEmb;
${LIGHT}
void main(){ vec3 V=cameraPosition-w; float D=length(V); V/=D; vec3 N=normalize(n), T=normalize(tg-N*dot(tg,N)), B=cross(N,T); bool sh=kk.y>-.5, top=kk.y<-1.5; float dep=max(kk.y,0.), own=ia.x>29.? .16 : ia.x>9.? .50 : ia.x>5.5? .55 : 1.;
  vec3 r1=texture(tR,uvm*.21).xyz, r2=texture(tR,uvm*.83+.37).xyz, s1=texture(tS,uvm*.083+ia.y).rgb, s2=texture(tS,uvm*vec2(.31,.23)+.5).rgb; float st=texture(tS,vec2(uvm.x*.21,uvm.y*.018)+ia.y*3.).g;
  float cav=r1.z*mix(1.,r2.z,.7); vec2 bm=(r1.xy-.5)*2.3+(r2.xy-.5)*1.5; float alb=mix(s1.r,s2.r,.45); alb=.36*pow(alb*1.45,2.3)*(.62+.75*st)*mix(.6,1.,s1.g)*mix(.35,1.,cav);
  float ao=kk.z, flAO=1., t=0., inC=0., fw=0., edge=0.; vec3 Ns=N;
  if(sh){ // fluting: exact circular channels with their own cast shadow, melted to their average once too fine
    fw=fwidth(kk.x); float q=fract(kk.x)-.5; q=fract(kk.x+.5)-.5; t=clamp(q/${HW},-1.,1.); inC=(1.-smoothstep(${HW}-fw*.8-.012,${HW}+fw*.8+.004,abs(q)))*dep; float fine=1.-smoothstep(.22,.6,fw);
    N=normalize(mix(N,N*sqrt(1.02-t*t)-T*t*.92,inC*fine)); flAO=1.-inC*.62*(1.-t*t*.55); edge=(1.-smoothstep(.0,.045+fw,abs(abs(q)-${HW})))*dep*fine;
    float jy=uvm.y/3.7+ia.y*5., jf=fwidth(jy), jd=abs(fract(jy)-.5)*-1.+.5, jn=(1.-smoothstep(.004,.010+jf*1.2,jd))*min(1.,.012/(jf+.004)); float dr=fract(sin(floor(jy)*12.7+ia.y*91.)*437.5); alb*=.80+.42*dr; alb*=1.-.75*jn; ao*=1.-.5*jn; bm.y+=(jd<.02? sign(fract(jy)-.5)*-.5*jn:0.); edge=max(edge,.6*(1.-smoothstep(.0,.02,jd))*fine); }
  else edge=kk.w*(top?.25:1.);
  float chip=smoothstep(.52,.66,s2.b*.6+(1.-r1.z)*.3+edge*.16)*edge; alb=mix(alb,alb*1.25+.055,edge*.55); alb=mix(alb,.30,chip*.55); bm+=chip*(r2.yx-.5)*5.; if(top) bm*=1.1; 
  float dfade=1.-smoothstep(12.,60.,D); N=normalize(N+(T*bm.x+B*bm.y)*mix(.35,1.,dfade));
  float wet=1.-smoothstep(.15,.75+s2.b*.5,w.y); alb*=1.-.62*wet; float occ=ao*flAO*(.5+.5*smoothstep(-.2,1.6,w.y));
  // moon
  float ln=dot(ML,Ns), lt=dot(ML,T), c2=(ln*ln-lt*lt)/(ln*ln+lt*lt+1e-3), cs=mix(1.,smoothstep(-.10,.16,c2-t*sign(lt)),inC); float z=zeta(w); int gi=int(clamp(floor((11.-z)/11.),0.,7.)); float band=.42+.58*smoothstep(.38,.6,textureGrad(tW,vec2((w.x-w.y*.8333)*.021,float(gi)*.37),vec2(dFdx((w.x-w.y*.8333)*.021),0.),vec2(dFdy((w.x-w.y*.8333)*.021),0.)).b);
  float mo=max(0.,dot(N,ML)); float ms=gap(z)*band*cs*smoothstep(-.05,.12,ln)*(ao*.6+.4)*(sh? smoothstep(${TOP}.2,${TOP - 1}.0,w.y):1.)*(ia.x>29.? .35:1.)*(1.-.45*min(uRed,1.)); ms=max(ms,(w.x>${XR + 1}.? .34:0.));
  vec3 H=normalize(ML+V); float gl=mix(18.,90.,wet); vec3 c=alb*MC*(mo*ms*2.7) + MC*ms*pow(max(0.,dot(N,H)),gl)*mix(.06,.5,wet)*cav;
  // sky and water bounce
  float fr=pow(1.-max(0.,dot(N,V)),4.); c+=alb*occ*(vec3(.018,.026,.050)*(.55+.45*N.y)+vec3(.006,.008,.014)) + MC*fr*.030*occ;
  // the seventh column as a line of fire
  if(uRed>0.){ vec2 h=uC.xz-w.xz; float hl=length(h); h=h/max(hl,.001); vec2 src=uC.xz-h*min(1.75,hl*.98); vec3 rd=vec3(h.x,0.,h.y); float rn=dot(rd,Ns), rt=dot(rd,T), r2c=(rn*rn-rt*rt)/(rn*rn+rt*rt+1e-3), rs=mix(1.,smoothstep(-.2,.25,r2c-t*sign(rt)),inC); vec3 E=vec3(0.); float hh=max(uH,0.5), e=0.;
    for(int i=0;i<3;i++){ vec3 l=vec3(src.x,1.2+hh*(.10+.38*float(i)),src.y)-w; float d2=dot(l,l); e+=max(0.,(dot(N,l)/sqrt(d2)+.16)/1.16)/(d2*.045+1.+hl*.06); }
    e*=hh*.33; e=e/(1.+e*.16); c+=own*alb*RC*uRed*(1.+uPul)*e*mix(rs,1.,.25)*mix(occ,1.,.35)*1.15; c+=own*RC*uRed*fr*occ*.5/(1.+hl*.12)*max(0.,.4+dot(N,rd)); }
  // lamp in the visitor's hand
  if(uLampK>.001){ vec3 l=uLamp-w; float d2=dot(l,l); l/=sqrt(d2); float a=dot(l,Ns), b=dot(l,T), c3=(a*a-b*b)/(a*a+b*b+1e-3); float s=mix(1.,smoothstep(-.15,.2,c3-t*sign(b)),inC); c+=WC*uLampK*s*(alb*max(0.,dot(N,l))*(.35+.65*occ)*7.+pow(max(0.,dot(N,normalize(l+V))),24.)*.35*cav)/(.6+d2*.42); }
  // ignition: light fills the channels from the base, each at its own pace
  if(ia.x>5.5 && ia.x<6.5){ float fi=floor(kk.x+.5); float hf=uH+ (sh? sin(fi*2.4)*1.1+sin(fi*5.1)*.7 : 0.)+(texture(tW,uvm*vec2(.10,.05)).b-.5)*3.; float y=w.y, on=smoothstep(hf+.15,hf-.9,y); float lead=exp(-sq((hf-.5-y)*.55))*step(.01,uRed)*smoothstep(34.,30.,uH);
    float s3=texture(tW,vec2(uvm.x*.30,y*.045-uT*.16)).b, s4=texture(tW,vec2(uvm.x*.9+.3,y*.11-uT*.33)).b; float s5=texture(tW,vec2(uvm.x*2.6+.7,y*.17-uT*.5)).b; float fl=.25+1.5*smoothstep(.25,.85,s3)*(.30+.75*s4+.55*s5), pu=1.+uPul*(1.2+1.6*exp(-sq((y-uT*0.)*.0)));
    if(sh){ float core=inC*(.30+.70*(1.-t*t)); vec3 hot=RE*(.75*inC+.10)+RE*core*fl*2.5+RH*core*pow(fl*.66,4.)*2.3; float cr=smoothstep(.93,.6,cav)*(1.-inC); hot+=RE*cr*1.2; hot*=(1.-.6*(1.-ao))*(.45+1.1*s5)*mix(.30,1.,smoothstep(1.,11.,D)); vec3 av=RE*(.75+1.5*fl)+RH*pow(fl*.66,4.)*1.1; hot=mix(hot,av,smoothstep(.25,.7,fw)); c=mix(c,hot*pu,on); c+=(RE*3.+RH*4.)*lead*(.12+.88*inC); }
    else { c+=RE*pu*on*(smoothstep(.75,.4,cav)*2.4+pow(1.-ao,2.)*2.2*fl); }
    float em=uEmb*exp(-max(0.,y-1.6)*1.3)*(1.-on); c+=RC*em*(sh?inC*1.4:(1.-ao)*1.6+.05)*(.5+s4); }
  float tr; vec3 a=air(cameraPosition,-V,D,tr); o=vec4(c*tr+a,1.); }`;

export default {
  id: 'colonnade',
  async create({ THREE, phone, rest, reflector, remap, smooth, lerp, clamp, tex }) {
    const TAB = document.documentElement.classList.contains('tab'), isTall = (a) => (TAB ? a <= 1 : phone); // tablets pick their framing by the shape of the frame, live
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(phone ? 66 : 50, 1, 0.08, 700); const V3 = THREE.Vector3, yieldNow = rest;
    const [tR, tS, tW] = await Promise.all(['relief', 'stone', 'water'].map((n) => tex(`media/w3/colonnade-${n}.webp`, { repeat: true, aniso: n === 'stone' ? 2 : 4 })));
    const BM = [[2.5, 1.9], [-2.2, 1.5], [3.6, 1.6], [0.2, 2.1], [4.4, 1.2], [-1.4, 1.7], [3.0, 1.5], [6.0, 2.2]].map((a) => new THREE.Vector2(...a));
    const u = (v) => ({ value: v }), C = new V3(colX(6), 0, colZ(6));
    const U = { uC: u(C), uLamp: u(new V3()), uBM: u(BM), uH: u(-4), uRed: u(0), uPul: u(0), uLampK: u(0), uT: u(0), uEmb: u(0), tR: u(tR), tS: u(tS), tW: u(tW), uPx: u(600), uIn: u(0) };
    const stone = (d = {}) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, vertexShader: VS, fragmentShader: STONE, defines: d }); const mat = stone(), matR = stone({ RUIN: 1 });

    /* columns */
    const rad = (y) => 1.9 - 0.27 * Math.pow(y / 28, 1.7) + 0.035 * Math.sin((y / 28) * Math.PI), Y0 = 2.0, L = TOP - 1.55 - Y0;
    const rows = [[0, rad(0) + 0.09, 0, 0.45], [0.14, rad(0.1) + 0.02, 0, 0.75], [0.3, rad(0.3), 0.02, 0.9], [0.36, rad(0.3), 0.55, 0.95], [0.48, rad(0.5), 0.88, 1], [0.66, rad(0.7), 1, 1]]; for (const f of [0.2, 0.4, 0.6, 0.8]) rows.push([L * f, rad(L * f), 1, 1]); for (const [d, k, a] of [[0.66, 1, 0.9], [0.48, 0.88, 0.8], [0.36, 0.55, 0.7], [0.3, 0.02, 0.65], [0, 0, 0.4]]) rows.push([L - d, rad(L - d) + (d ? 0 : 0.03), k, a]);
    const gShaft = shaft(rows).geo(THREE), rr = [[0, 1.98, 0, 0.45], [0.3, 1.9, 0.02, 0.9], [0.48, 1.9, 0.88, 1], [0.7, 1.9, 1, 1], [4, 1.88, 1, 1], [8, 1.85, 1, 1], [11, 1.83, 1, 1]], gRuin = shaft(rr, [[11, 1.83, 1, 1], [11.01, 1.62, 0.5, 0.9], [11.02, 1.35, 0.1, 0.9], [11.03, 1.05, 0, 0.9], [11.04, 0.72, 0, 0.9], [11.05, 0.36, 0, 0.9], [11.06, 0.01, 0, 0.9]]).geo(THREE);
    await yieldNow();
    const arc = (r, y, a, b, x0, y0, n, ao0 = 1, ao1 = 1, e = 0) => Array.from({ length: n + 1 }, (_, i) => { const q = a + ((b - a) * i) / n; return [x0 + Math.cos(q) * r, y0 + Math.sin(q) * y, ao0 + (ao1 - ao0) * (i / n), e]; }), H = Math.PI / 2, seg = phone ? 44 : 56;
    const base = new Build(); base.box(0, -0.4, 0, 5.3, 1.05, 5.3, 0.09, 0.7, 0.8); base.box(0, 0.65, 0, 4.7, 0.34, 4.7, 0.05, 0.45, 0.8);
    base.lathe([arc(0.24, 0.24, -H, H, 2.05, 1.23, 6, 0.3, 0.75), [[2.03, 1.47, 0.6], [2.03, 1.53, 0.5]], arc(-0.13, 0.13, -H, H, 2.03, 1.66, 4, 0.35, 0.5), [[2.03, 1.79, 0.5], [2.03, 1.84, 0.7]], arc(0.11, 0.1, -H, H, 1.96, 1.93, 4, 0.55, 0.6)], seg); const gBase = base.geo(THREE);
    await yieldNow(); const cap = new Build(), rt = rad(L), ct = TOP - 1.55; cap.lathe([arc(0.09, 0.08, -H, H, rt + 0.02, ct + 0.05, 3, 0.7, 0.8, 0.5), [[rt, ct + 0.13, 0.6], [rt, ct + 0.52, 0.85]], arc(0.06, 0.05, -H, H, rt + 0.03, ct + 0.57, 3, 0.8, 0.8, 0.6), arc(0.05, 0.045, -H, H, rt + 0.05, ct + 0.67, 3, 0.8, 0.8, 0.6), [[rt + 0.06, ct + 0.72, 0.6], [rt + 0.3, ct + 0.85, 0.8], [rt + 0.58, ct + 1.03, 0.85], [rt + 0.78, ct + 1.24, 0.75], [rt + 0.83, ct + 1.42, 0.5], [rt + 0.76, ct + 1.54, 0.3]]], seg);
    cap.box(0, TOP, 0, 5.3, 0.62, 5.3, 0.06, 0.62, 0.8); cap.box(0, TOP + 0.62, 0, 5.7, 0.26, 5.7, 0.05, 0.7, 0.9); const gCap = cap.geo(THREE);

    await yieldNow(); const M = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e3 = new THREE.Euler(), one = new V3(1, 1, 1), inst = (g, m, list) => { const G = g.clone(); G.setAttribute('aI', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((a) => a.i)), 4)); const o = new THREE.InstancedMesh(G, m, list.length); list.forEach((a, j) => { M.compose(new V3(...a.p), q4.setFromEuler(e3.set(...(a.r || [0, 0, 0]))), a.s ? new V3(a.s, a.s, a.s) : one); o.setMatrixAt(j, M); }); o.frustumCulled = false; scene.add(o); return o; };
    const left = [], right = []; for (let i = 0; i < 7; i++) left.push({ p: [colX(i), 0, colZ(i)], i: [i, (i * 0.377 + 0.11) % 1, 0, 0] });
    const cuts = { 0: 13.5, 2: 21, 3: 6.2, 5: 16.5, 6: 9.5 }; for (let i = 0; i < 7; i++) right.push({ p: [XR, 0, colZ(i)], i: [10 + i, (i * 0.291 + 0.53) % 1, cuts[i] || 0, 0] });
    const full = left.concat(right.filter((a) => !a.i[2])), up = (a, y) => ({ ...a, p: [a.p[0], y, a.p[2]] });
    inst(gShaft, mat, full.map((a) => up(a, Y0))); inst(gBase, mat, left.concat(right)); inst(gCap, mat, full);
    inst(gRuin, matR, right.filter((a) => a.i[2]).map((a) => up(a, Y0)).concat([ // stumps, then drums lying in the water (broken end towards us)
      { p: [6.2, 1.0, -14], r: [1.5, 0.35, 0], i: [20, 0.2, 5.5, 0] }, { p: [6.4, 0.75, 10.5], r: [1.5, -0.3, 0], i: [20, 0.71, 3.6, 0] }, { p: [15, 0.9, -34], r: [1.52, 0.9, 0], i: [20, 0.43, 8, 0] }, { p: [6.6, 0.5, -41], r: [1.45, -0.2, 0.1], i: [20, 0.9, 3.4, 0] }]));
    await yieldNow();
    // outer row, only silhouettes in the mist: plain cylinders, the shader still flutes them
    const far = new Build(); far.lathe([[[1.9, 0], [1.85, 14], [1.66, 31]]], 28); const fg = far.geo(THREE), fk = fg.attributes.k, fp = fg.attributes.position; for (let i = 0; i < fk.count; i++) { fk.setXYZW(i, -((i % 29) / 28) * FL, 1, fp.getY(i) > 20 ? 0.7 : 1, 0); }
    const outer = []; for (let i = 0; i < 9; i++) outer.push({ p: [-19 + 5 * Math.pow(i / 8, 2.4), 0, 4 - i * STEP], i: [30, (i * 0.417) % 1, 0, 0] }); [[24, -52], [31, -70], [22, -88], [40, -60]].forEach(([x, z], i) => outer.push({ p: [x, -8 - 6 * (i % 3), z], i: [30, 0.1 + i * 0.2, 0, 0] })); inst(fg, mat, outer);
    await yieldNow();

    /* entablature on the left row, following its sweep, and one surviving lintel on the right */
    const ent = new Build(), y0 = TOP + 0.88, prof = [[1.75, 0], [1.75, 0.95], [1.88, 0.98], [1.88, 1.95], [2.02, 1.99], [2.02, 2.35], [1.86, 2.4], [1.86, 3.9], [2.25, 3.98], [2.25, 4.35], [2.95, 4.5], [2.95, 5.0], [3.12, 5.35], [3.12, 5.6], [0, 6.3]], pao = [0.8, 0.95, 0.7, 0.95, 0.8, 1, 0.55, 0.45, 0.4, 0.5, 0.45, 1, 1, 1, 1];
    const line = (pts, outerSides) => { const nn = pts.map((p, j) => { const a = pts[Math.max(0, j - 1)], b = pts[Math.min(pts.length - 1, j + 1)], x = b[0] - a[0], z = b[1] - a[1], l = Math.hypot(x, z); return [-z / l, x / l]; }), P = (j, o, y, s) => [pts[j][0] + nn[j][0] * o * s, y0 + y, pts[j][1] + nn[j][1] * o * s];
      for (let j = 0; j < pts.length - 1; j++) { ent.quad(P(j, 1.75, 0, -1), P(j, 1.75, 0, 1), P(j + 1, 1.75, 0, 1), P(j + 1, 1.75, 0, -1), [0.6, 0.6, 0.6, 0.6]);
        for (const s of outerSides) for (let m = 0; m < prof.length - 1; m++) { const a = P(j, prof[m][0], prof[m][1], s), b = P(j + 1, prof[m][0], prof[m][1], s), c = P(j + 1, prof[m + 1][0], prof[m + 1][1], s), d = P(j, prof[m + 1][0], prof[m + 1][1], s), ao = [pao[m], pao[m], pao[m + 1], pao[m + 1]], e = Math.hypot(prof[m + 1][0] - prof[m][0], prof[m + 1][1] - prof[m][1]) < 0.2 ? 0.8 : 0; if (s > 0) ent.quad(a, b, c, d, ao, e); else ent.quad(b, a, d, c, ao, e); }
        const l = Math.hypot(pts[j + 1][0] - pts[j][0], pts[j + 1][1] - pts[j][1]), n = Math.round(l / 1.0), ry = Math.atan2(-(pts[j + 1][1] - pts[j][1]), pts[j + 1][0] - pts[j][0]); for (let d = 0; d < n; d++) { const f = (d + 0.5) / n; ent.box(lerp(pts[j][0], pts[j + 1][0], f) + lerp(nn[j][0], nn[j + 1][0], f) * 2.3, y0 + 3.98, lerp(pts[j][1], pts[j + 1][1], f) + lerp(nn[j][1], nn[j + 1][1], f) * 2.3, 0.56, 0.44, 0.7, 0.04, 0.8, 0.4, ry); } }
      for (const [j, s] of [[0, 1], [pts.length - 1, -1]]) for (let m = 0; m < prof.length - 1; m++) { const a = P(j, prof[m][0], prof[m][1], -s), b = P(j, prof[m][0], prof[m][1], s), c = P(j, prof[m + 1][0], prof[m + 1][1], s), d = P(j, prof[m + 1][0], prof[m + 1][1], -s); ent.quad(a, b, c, d); if (!outerSides.length) for (let j = 0; j < pts.length - 1; j++) ent.quad(P(j, 2.2, 0, 1), P(j + 1, 2.2, 0, 1), P(j + 1, 2.2, 5, 1), P(j, 2.2, 5, 1), [0.6, 0.6, 1, 1]); } };
    const pl = []; for (let i = 0; i < 7; i++) pl.push([colX(i), colZ(i)]); pl[0] = [colX(0), 2.4]; pl[6] = [colX(6) + 0.4, colZ(6) - 2.2]; line(pl, [1, -1]); line(Array.from({ length: 9 }, (_, i) => [-19 + 5 * Math.pow(i / 8, 2.4), 4 - i * STEP]), []);
    const entM = new THREE.Mesh(ent.geo(THREE), mat); entM.frustumCulled = false; scene.add(entM);
    await yieldNow();

    /* water */
    const floor = reflector({ y: 0, size: [420, 420], pos: [0, -90], res: phone ? 0.5 : 0.55 }); const rings = [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, -1, 0)); Object.assign(floor.uniforms, U, { uRing: u(rings) });
    floor.material.vertexShader = 'uniform mat4 m; out vec4 c; out vec3 w; void main(){ vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; c=m*p; gl_Position=projectionMatrix*viewMatrix*p; }';
    floor.material.fragmentShader = `precision highp float; in vec4 c; in vec3 w; out vec4 o; uniform sampler2D map,tW; uniform vec4 uRing[4]; ${LIGHT}
      void main(){ vec3 V=cameraPosition-w; float D=length(V); V/=D; vec2 p=w.xz; vec3 a=texture(tW,p*.085+vec2(uT*.012,-uT*.020)).rgb, b=texture(tW,p.yx*.21-vec2(uT*.030,uT*.014)).rgb; vec2 N=(a.xy-.5)*.75+(b.xy-.5)*.45; float calm=smoothstep(.25,.75,texture(tW,p*.013+.2).b); N*=mix(.35,1.25,calm); float cr=0.;
        for(int i=0;i<4;i++){ vec4 r=uRing[i]; if(r.z<0.) continue; vec2 d=p-r.xy; float l=length(d)+1e-3, R=r.z*5.2, x=l-R, k=exp(-x*x*.55)*exp(-r.z*1.05)/(1.+R*.06); float s=sin(x*4.2); N+=d/l*s*k*2.6; cr+=max(0.,s)*k; }
        vec2 q=c.xy/c.w; float sc=1./(1.+D*.035); q+=N*vec2(.035,.15)*sc; float lod=1.1+1.6*(1.-calm); vec3 r=textureLod(map,clamp(q,.002,.998),lod).rgb*.4+textureLod(map,clamp(q+vec2(N.y*.004,.018+N.x*.03)*sc,.002,.998),lod+.8).rgb*.35+textureLod(map,clamp(q-vec2(N.x*.004,.030-N.y*.04)*sc,.002,.998),lod+1.4).rgb*.25;
        vec3 n=normalize(vec3(N.x*.35,1.,N.y*.35)); float F=.06+.94*pow(1.-max(0.,dot(V,n)),3.6); F=clamp(F,.0,1.)*.92; vec3 col=vec3(.0016,.0022,.0040)*(1.-F)+r*(F+.10);
        // moon pools: the shafts land here
        float z=zeta(w); int gi=int(clamp(floor((11.-z)/11.),0.,7.)); float pool=gap(z)*beam(gi,w.x)*step(-77.,z); float sp=pow(max(0.,dot(n,normalize(ML+V))),60.); col+=MC*pool*(.010+.020*b.b+sp*.9);
        // red glitter and lamp glitter
        if(uRed>0.){ vec2 h=uC.xz-p; float hl=length(h); vec3 l=normalize(vec3(h.x,clamp(uH*.4,.5,9.),h.y)); col+=RC*uRed*(1.+uPul)*(pow(max(0.,dot(n,normalize(l+V))),50.)*.5+.030)/(1.+hl*.10)*(1.+cr*6.); }
        col+=MC*cr*.05;
        if(uLampK>.001){ vec3 l=uLamp-w; float d2=dot(l,l); l/=sqrt(d2); col+=WC*uLampK*(pow(max(0.,dot(n,normalize(l+V))),70.)*2.2+.03+cr*.4)/(1.+d2*.35); }
        float tr; vec3 ai=air(cameraPosition,-V,D,tr); o=vec4(col*tr+ai,1.); }`;
    floor.material.needsUpdate = true; scene.add(floor.mesh);

    /* sky: moonlit haze over a far ridge, then stars */
    const skyM = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, side: THREE.BackSide, depthWrite: false, vertexShader: 'out vec3 d; void main(){ d=position; vec4 p=projectionMatrix*viewMatrix*vec4(cameraPosition+position*400.,1.); gl_Position=p.xyww; gl_Position.z*=.99999; }',
      fragmentShader: `precision highp float; in vec3 d; out vec4 o; uniform sampler2D tW; ${LIGHT} void main(){ vec3 r=normalize(d); float y=abs(r.y), a=atan(r.x,-r.z); float g=exp(-sq((a-.42)*1.5)), hz=exp(-y*5.5); vec3 c=vec3(.0022,.0032,.0070)+vec3(.010,.015,.030)*hz+vec3(.040,.056,.092)*hz*g*(.6+.4*g);
        float cl=texture(tW,vec2(a*.22+uT*.0006,y*.55)).b*.6+texture(tW,vec2(a*.5-uT*.0011,y*1.5+.3)).b*.4; c*=.55+.95*smoothstep(.2,.8,cl);
        { const vec3 MN=vec3(.0780,.4969,-.8643); float md=acos(clamp(dot(r,MN),-1.,1.)), mp=fwidth(md)*1.2+.0005; vec2 mq=vec2(r.x-MN.x,r.y-MN.y); float mar=texture(tW,mq*2.1+.37).b*.65+texture(tW,mq*6.+.1).b*.35; float hold=1.-.7*min(uRed,1.); c+=vec3(.70,.82,1.)*(1.-smoothstep(.052-mp,.052+mp,md))*(.55+1.9*smoothstep(.2,.8,mar))*(.75+.25*cl)*hold+vec3(.42,.55,.85)*(.16*exp(-md*15.)+.030*exp(-md*4.))*hold; } // the moon: the last lamp of the scene before this one
        float rg=.040+.055*texture(tW,vec2(a*.13+.1,.31)).b+.018*texture(tW,vec2(a*.7,.71)).b, rg2=.02+.05*texture(tW,vec2(a*.21+.6,.11)).b; float e=fwidth(y)+.0015; c=mix(c,vec3(.0050,.0072,.0135)*(1.+2.*g),smoothstep(rg+e,rg-e,y)); c=mix(c,vec3(.0034,.0048,.0090)*(1.+1.2*g),smoothstep(rg2+e,rg2-e,y));
        float tr; vec3 ai=air(cameraPosition,r,190.,tr); o=vec4(c*.8+ai*.75,1.); }` });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), skyM); sky.frustumCulled = false; sky.renderOrder = 5; scene.add(sky);
    const rnd = ((s) => () => ((s = (s * 16807) % 2147483647) / 2147483647))(4711), pts = (n, fill, vs, fs, order) => { const g = new THREE.BufferGeometry(), a = new Float32Array(n * 4), z = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(fill(i), i * 4); g.setAttribute('position', new THREE.BufferAttribute(z, 3)); g.setAttribute('a', new THREE.BufferAttribute(a, 4)); const o = new THREE.Points(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, vertexShader: vs, fragmentShader: fs })); o.frustumCulled = false; o.renderOrder = order; scene.add(o); return o; };
    pts(phone ? 700 : 1100, () => { const y = Math.pow(rnd(), 1.3) * 0.96 + 0.06, a = rnd() * 6.283, r = Math.sqrt(1 - Math.min(1, y * y)); return [Math.cos(a) * r, y, Math.sin(a) * r, Math.pow(rnd(), 7)]; }, 'in vec4 a; uniform float uPx,uT; out vec3 c; void main(){ vec4 p=projectionMatrix*viewMatrix*vec4(cameraPosition+a.xyz*400.,1.); gl_Position=p.xyww; gl_Position.z*=.99998; float s=uPx*(.0016+.0024*a.w); gl_PointSize=max(1.5,s); float tw=.8+.2*sin(uT*(1.+a.w*3.)+a.x*90.); c=mix(vec3(.75,.85,1.),vec3(1.,.86,.7),fract(a.x*57.))*(.16+2.2*a.w)*tw*smoothstep(.03,.30,a.y); }', 'precision highp float; in vec3 c; out vec4 o; void main(){ float d=length(gl_PointCoord-.5)*2.; o=vec4(c*exp(-d*d*3.5)*(1.-smoothstep(.8,1.,d)),0.); }', 6);
    // embers: born on the burning column, carried up and down the nave
    pts(phone ? 420 : 640, (i) => [rnd(), rnd(), rnd(), i % 4 === 0 ? -rnd() : rnd()], `in vec4 a; uniform float uPx,uT,uH,uRed,uIn,uPul; uniform vec3 uC; out vec4 c; void main(){ float ph=fract(a.x+uT*(.030+.05*a.y)), th=a.z*6.283+sin(uT*.35+a.x*30.)*.5; float r=a.w<0.? 1.45*sqrt(-a.w) : 1.9+pow(ph,1.2)*(1.+13.*a.w*a.w)+.3*a.y; float y=.4+ph*(12.+24.*a.y);
      vec3 p=vec3(uC.x+cos(th)*r,y,uC.z+sin(th)*r); p.x+=sin(y*.6+a.y*40.+uT*.7)*.5*ph; p.z+=ph*ph*26.*a.w*a.w*step(0.,a.w)+cos(y*.5+a.z*30.+uT*.6)*.5*ph; vec4 v=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*v; float D=max(.2,-v.z), s=uPx*(.035+.075*a.y*a.y)*projectionMatrix[1][1]*.5/D; float S=clamp(s,1.6,uPx*.035); gl_PointSize=S;
      float k=min(1.,s*s/(S*S))*smoothstep(0.,.05,ph)*smoothstep(1.,.55,ph)*uRed*smoothstep(uH+7.,uH,y)*(a.w<0.?uIn:1.)*(.65+.35*sin(uT*(5.+9.*a.z)+a.y*50.)); c=vec4((vec3(1.,.10,.02)*9.+vec3(1.,.42,.10)*6.*a.y)*k*(1.+uPul)*exp(-D*.012),0.); if(k<.002) gl_Position=vec4(2.,2.,2.,1.); }`, 'precision highp float; in vec4 c; out vec4 o; void main(){ float d=length(gl_PointCoord-.5)*2.; o=vec4(c.rgb*exp(-d*d*4.)*(1.-smoothstep(.75,1.,d)),0.); }', 7);

    /* the inside of the light: only exists while we are about to enter it */
    const inG = new THREE.CylinderGeometry(1.6, 1.72, 28.5, 72, 1, true), inM = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, side: THREE.BackSide, vertexShader: 'out vec3 w; out float f; void main(){ vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; f=uv.x*24.; gl_Position=projectionMatrix*viewMatrix*p; }',
      fragmentShader: `precision highp float; in vec3 w; in float f; out vec4 o; uniform sampler2D tW,tR; uniform float uT,uPul; void main(){ float D=length(cameraPosition-w), fw=fwidth(f), q=abs(fract(f)-.5), rib=smoothstep(.36-fw*.7,.43+fw*.7,q); float s=texture(tW,vec2(f*.125,w.y*.030-uT*.22)).b, g=texture(tW,vec2(f*.375+.4,w.y*.075-uT*.5)).b; float g2=texture(tW,vec2(f*1.4+.1,w.y*.11-uT*.8)).b; float fl=smoothstep(.25,.85,s)*(.25+.75*g+.75*g2*g2);
        float jy=w.y/3.7, jd=.5-abs(fract(jy)-.5), jn=1.-smoothstep(.012,.05+fwidth(jy),jd); vec3 RC=vec3(1.,.012,.004), hot=RC*(.10+.35*g2+2.2*fl)+vec3(1.,.15,.03)*pow(fl,5.)*3.2*(1.-q*1.8); vec3 rc=RC*.05*(.5+s); vec3 c=mix(hot,rc,rib); c*=1.-.72*jn; c+=RC*jn*.10; c*=mix(.22,1.,exp(-D*.055))*(1.+uPul); o=vec4(c+RC*.10*(1.-exp(-D*.12)),1.); }` });
    const inner = new THREE.Mesh(inG, inM); inner.position.set(C.x, 1.9 + 14.25, C.z); const eye = new THREE.Mesh(new THREE.CircleGeometry(1.75, 48), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, vertexShader: 'out vec2 p; void main(){ p=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'precision highp float; in vec2 p; out vec4 o; void main(){ float r=length(p)/1.6; vec3 c=vec3(.020,.030,.055)*(1.-.7*r*r)+vec3(1.,.016,.006)*(3.4*pow(clamp(r,0.,1.),9.)+.12*r*r); o=vec4(c,1.); }' })); eye.rotation.x = Math.PI / 2; eye.position.set(C.x, 29.96, C.z); inner.visible = eye.visible = false; scene.add(inner, eye);
    // the falling drop
    const drop = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, vertexShader: 'void main(){ gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'precision highp float; out vec4 o; uniform float uRed; void main(){ o=vec4(mix(vec3(.5,.65,1.),vec3(2.,.35,.15),uRed*.6)*1.6,1.); }' })); drop.visible = false; drop.frustumCulled = false; scene.add(drop);

    /* the walk */
    const K = [-1, -0.5, 0, 0.32, 0.7, 1, 1.2, 1.37, 1.55, 2];
    const X = spline(K, [3.4, 3.0, 1.2, -3.0, 2.2, 1.9, C.x + 0.5, C.x + 0.1, C.x, C.x]), Y = spline(K, [0.9, 1.2, 1.7, 1.95, 1.6, 1.9, 4.6, 10, 21.5, 46]), Z = spline(K, [36, 18.5, -1, -20.5, -40, -54.5, -60.6, -64.1, -65.8, -66]);
    const PITM = spline(K, [15, 15, 13, 15, 23, 45, 63, 76, 84, 87]), PITD = spline(K, [14, 13, 10, 12, 17, 40, 60, 75, 84, 87]);
    const FOVM = spline(K, TAB ? [56, 58, 60, 62, 62, 74, 80, 83, 84, 80] : [62, 64, 66, 68, 68, 78, 82, 84, 84, 80]), FOVD = spline(K, [46, 48, 50, 52, 52, 64, 72, 76, 78, 74]), ROLL = spline(K, [0, -1.5, 0, 3.5, -2.5, 0, -1, -4, -10, -32]), SIDEM = spline(K, [0.1, 0.05, -0.05, -0.05, 0.05, 0, 0, 0, 0, 0]), SIDED = spline(K, TAB ? [-0.2, -0.26, -0.3, -0.26, -0.32, -0.3, -0.16, -0.04, 0, 0] : [0.3, 0.34, 0.36, 0.3, 0.36, 0.34, 0.2, 0.05, 0, 0]);
    const rad1 = Math.PI / 180, ray = new THREE.Raycaster(), nd = new THREE.Vector2(), look = new THREE.Euler(0, 0, 0, 'YXZ'), queue = []; let clock = 0, pulse = 0, inside = 0;
    const hit = (x, y, out) => { nd.set(x, y); camera.updateMatrixWorld(); ray.setFromCamera(nd, camera); const o = ray.ray.origin, d = ray.ray.direction; let t = 15; if (d.y < -0.01) t = Math.min(t, (0.7 - o.y) / d.y); const far = Math.abs(d.x) > 0.02 ? (d.x < 0 ? (-3.2 - o.x) / d.x : (6.4 - o.x) / d.x) : 99; if (far > 0) t = Math.min(t, Math.max(3, far)); return out.copy(d).multiplyScalar(Math.max(1.5, t)).add(o); };
    const tp = new V3();
    return {
      scene, camera, bloom: 0.17, exposure: 1.35, cutIn: [0.61, 0.71], cutOut: [0.5, 0.53], glowIn: { d: [0.0780, 0.4969, -0.8643], r: 0.052, c: [0.80, 0.90, 1.0] },
      // the shaft of the seventh column is open at the top, and that opening is the way into the next chapter
      portal: { on: false, gate: 0, o: new V3(C.x, 29.9, C.z), u: new V3(1, 0, 0), v: new V3(0, 0, 1), n: new V3(0, -1, 0), hx: 1.5, hy: 1.5, r: 1.5, depth: 0.03, from: 22, color: [1, 0.22, 0.06], rim: 7 },
      pre(r) { if (!inside) floor.render(r, scene, camera); },
      tap(x, y) {
        hit(x, y, tp); const o = ray.ray.origin, d = ray.ray.direction; if (d.y < -0.02) { const t = Math.min(40, -o.y / d.y); tp.copy(d).multiplyScalar(t).add(o); }
        if (queue.length > 3) queue.shift(); queue.push({ x: tp.x, z: tp.z, t0: clock });
      },
      update({ s, t: time, dt, ptr, h, reduced }) {
        clock += Math.min(dt || 0, 0.05); const life = reduced ? 0 : 1; s = clamp(s, -1.2, 2.05); const tall = isTall(camera.aspect), PIT = tall ? PITM : PITD, FOV = tall ? FOVM : FOVD, SIDE = tall ? SIDEM : SIDED;
        this.cutIn[0] = camera.aspect > 1 ? 0.43 : 0.61; this.cutIn[1] = camera.aspect > 1 ? 0.86 : 0.71; const lift = smooth(remap(s, -1, -0.72)) * (1 - smooth(remap(s, -0.42, 0))), cx = X(s) - 1.8 * lift, cy = Y(s) + 2.1 * lift, cz = Z(s), free = 1 - smooth(remap(s, 1.0, 1.3)), fov = FOV(s); if (Math.abs(camera.fov - fov) > 1e-3) { camera.fov = fov; camera.updateProjectionMatrix(); }
        camera.position.set(cx + (ptr.sx * 0.45 * ptr.on + Math.sin(time * 0.31) * 0.06 * life) * free, cy + (ptr.sy * 0.25 * ptr.on + Math.sin(time * 0.47) * 0.035 * life) * free, cz);
        // keep the seventh column on its mark in the frame until we are under it
        const half = Math.atan(Math.tan((fov * rad1) / 2) * camera.aspect), aim = Math.atan2(-(C.x - cx), Math.max(3, -(C.z - cz))) * (1 - smooth(remap(s, 0.95, 1.35)));
        look.set(PIT(s) * rad1 + ptr.sy * 0.02 * ptr.on, aim - Math.atan(SIDE(s) * Math.tan(half)) - ptr.sx * 0.03 * ptr.on, ROLL(s) * rad1 + Math.sin(time * 0.37) * 0.003 * life); camera.quaternion.setFromEuler(look);
        const fire = remap(s, 0.06, 0.66); U.uH.value = lerp(-3, 40, fire * fire * (1.6 - 0.6 * fire)); U.uRed.value = smooth(remap(s, 0.05, 0.42)) * (1 + 0.04 * Math.sin(time * 2.3) * life); U.uEmb.value = smooth(remap(s, -0.6, 0.05)); U.uT.value = time; U.uPx.value = h; U.uIn.value = smooth(remap(s, 1.1, 1.3));
        inside = s > 1.36 ? 1 : 0; this.portal.on = s > 1; this.portal.gate = smooth(remap(s, 1.42, 1.52)); inner.visible = eye.visible = s > 1.02; floor.mesh.visible = s < 1.45;
        U.uLampK.value = ptr.on * (1 - 0.8 * U.uIn.value); hit(ptr.sx, ptr.sy, U.uLamp.value);
        // drops: fall for 0.45 s, then a ring travels out and the column answers once
        pulse = 0; drop.visible = false; for (let i = 0; i < 4; i++) { const q = queue[i], r = rings[i]; if (!q) { r.z = -1; continue; } const a = clock - q.t0; if (a < 0.45) { r.z = -1; const f = a / 0.45; drop.visible = true; drop.position.set(q.x, 0.05 + 7 * (1 - f * f), q.z); drop.scale.set(1, 3 + 6 * f, 1); } else { r.set(q.x, q.z, a - 0.45, 1); const b = a - 0.45; pulse += (1 - Math.exp(-b * 14)) * Math.exp(-b * 2.1) * 1.3; } }
        while (queue.length && clock - queue[0].t0 > 4.2) queue.shift(); U.uPul.value = Math.min(1.6, pulse);
      },
    };
  },
};
