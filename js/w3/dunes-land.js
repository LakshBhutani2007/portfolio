// The desert shared by `dunes` (opening) and `dawn` (ending).
// The land lives in its own coordinates (a: along the crests, v: across them), so every crest is a mesh edge and a texel
// row: razor sharp at any distance with no swimming. Height, slope and horizon angles are baked once on the GPU, which makes
// self shadowing for a moving sun a single comparison per pixel.
const TAU = Math.PI * 2;
export function makeLand(ctx, opt) {
  const { THREE, renderer, phone, noise } = ctx;
  const o = { D: [0.62, 0.785], center: [0, -95], lam: 54, S: 4, seed: 0, L1: [-0.9, -0.43], L2: [0.95, -0.3], steps: 0, foot: false, amp: 0.17, bump: null, stars: 2600, wind: 900, ...opt }; // the opening also uses: warpK, und (0..1 calmer plan and floor), k0 [base, wave] (height of the dune the name stands on), amp1 (height of the dunes on the near side), decl/shadeA/shadeB (GLSL hooks)
  const WK = o.warpK ?? 1, UN = o.und ?? 1, K0 = o.k0, A1 = o.amp1;
  const dl = Math.hypot(...o.D), D = [o.D[0] / dl, o.D[1] / dl], C = [D[1], -D[0]];
  const PER = 16, TPP = 128, TC = 76.5 / TPP, NV = PER * TPP, NU = 1024, SA = 62, BA = 3.0, K = o.S * o.lam, sd = o.seed;
  const n3 = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); }; const L1h = n3(o.L1), L2h = n3(o.L2);
  const F = (v) => { const s = String(+v.toFixed(6)); return /[.e]/.test(s) ? s : s + '.'; };
  // ---- the height function, once in JS (camera, touch) and once in GLSL (bake). Only sines, so both agree.
  const sm = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  const warp = (a, d) => WK * (15 * Math.sin(a * 0.021 + 0.6 + sd + d * 0.004) + 7.5 * Math.sin(a * 0.047 - d * 0.011 + 2.1 + sd * 1.7) + 2.2 * Math.sin(a * 0.113 + d * 0.021 + 4 + sd * 2.3) + 42 * Math.sin(a * 0.0068 + 1.7 + sd) * sm(130, 430, Math.abs(d)));
  const lamN = (n) => o.lam * Math.cosh((n + 0.5) / o.S);
  const kA = (n, a) => { const q = (a * o.lam) / lamN(n); if (K0 && n === 0) return K0[0] + K0[1] * Math.sin(a * 0.05 + 1); return Math.min(1.08, Math.max(0.12, 0.66 + 0.3 * Math.sin(q * 0.031 + n * 2.39 + sd) + 0.13 * Math.sin(q * 0.083 + n * 4.1 + sd))); };
  const B = o.bump || [0, 0, 0, 1];
  const H = (x, z) => {
    x -= o.center[0]; z -= o.center[1]; const d = x * D[0] + z * D[1], a = x * C[0] + z * C[1], dp = d + warp(a, d), ph = o.S * Math.asinh(dp / K), n = Math.floor(ph), t = ph - n, k = kA(n, a), c = 1 - 0.34 * k;
    let p; if (t < c) { const u = t / c; p = u * u * (1.7 - 0.7 * u); } else p = Math.pow(1 - (t - c) / (1 - c), 1.2);
    let h = p * k * lamN(n) * o.amp * (A1 != null && n > 0 ? A1 : 1); h += UN * 3.2 * Math.sin(x * 0.0125 + 1.3 + sd) * Math.cos(z * 0.0101 + 0.4) + 0.34 * Math.sin(x * 0.21 + z * 0.29 + 1.8 * Math.sin(a * 0.06)) * (0.5 + 0.5 * Math.sin(a * 0.05 + d * 0.03));
    const bx = x - B[0], bz = z - B[1]; return h + B[2] * Math.exp(-(bx * bx + bz * bz) / (B[3] * B[3]));
  };
  const GH = `
const vec2 DD=vec2(${F(D[0])},${F(D[1])}), CC=vec2(${F(C[0])},${F(C[1])}), CEN=vec2(${F(o.center[0])},${F(o.center[1])}); const float KK=${F(K)}, SS=${F(o.S)}, LAM=${F(o.lam)}, SD=${F(sd)}, TC=${F(TC)};
float aOf(float u){ return ${F(SA)}*sinh((u*2.-1.)*${F(BA)}); }
float warpF(float a,float d){ return ${WK === 1 ? '' : F(WK) + '*('}15.*sin(a*.021+.6+SD+d*.004)+7.5*sin(a*.047-d*.011+2.1+SD*1.7)+2.2*sin(a*.113+d*.021+4.+SD*2.3)+42.*sin(a*.0068+1.7+SD)*smoothstep(130.,430.,abs(d))${WK === 1 ? '' : ')'}; }
float lamN(float n){ return LAM*cosh((n+.5)/SS); }
float kA(float n,float a){ ${K0 ? `if(abs(n)<.5) return ${F(K0[0])}+${F(K0[1])}*sin(a*.05+1.); ` : ''}float q=a*LAM/lamN(n); return clamp(.66+.3*sin(q*.031+n*2.39+SD)+.13*sin(q*.083+n*4.1+SD),.12,1.08); }
float base(vec2 x,float a,float d){ vec2 b=x-vec2(${F(B[0])},${F(B[1])}); return ${UN === 1 ? '' : F(UN) + '*'}3.2*sin(x.x*.0125+1.3+SD)*cos(x.y*.0101+.4)+.34*sin(x.x*.21+x.y*.29+1.8*sin(a*.06))*(.5+.5*sin(a*.05+d*.03))+${F(B[2])}*exp(-dot(b,b)/${F(B[3] * B[3])}); }
float HH(vec2 x){ float d=dot(x,DD),a=dot(x,CC),ph=SS*asinh((d+warpF(a,d))/KK),n=floor(ph),t=ph-n,k=kA(n,a),c=1.-.34*k,p; if(t<c){ float u=t/c; p=u*u*(1.7-.7*u); } else p=pow(max(0.,1.-(t-c)/(1.-c)),1.2); return p*k*lamN(n)*${F(o.amp)}${A1 != null ? `*(n>.5?${F(A1)}:1.)` : ''}+base(x,a,d); }
// texture v -> phase, dense around the crest
float phOf(float v,float a){ float q=v*${F(PER)}, n=floor(q), T=q-n; n-=${F(PER / 2)}; float c=1.-.34*kA(n,a); float t= T<TC? c*(1.-pow(1.-T/TC,1.25)) : c+(1.-c)*(T-TC)/(1.-TC); return n+t; }
`;
  // ---- bakes
  const hf = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, colorSpace: THREE.LinearSRGBColorSpace, magFilter: THREE.LinearFilter, depthBuffer: false };
  const m0 = new THREE.WebGLRenderTarget(NU, NV, { ...hf, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 4 }), m1 = new THREE.WebGLRenderTarget(NU / 2, NV / 2, { ...hf, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true });
  const RT = 512, rip = new THREE.WebGLRenderTarget(RT, RT, { ...hf, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8 }), noi = new THREE.WebGLRenderTarget(256, 256, { type: THREE.UnsignedByteType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, depthBuffer: false });
  const qs = new THREE.Scene(), qc = new THREE.Camera(), qm = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); qm.frustumCulled = false; qs.add(qm);
  const bakeMat = (f) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, vertexShader: 'out vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: `precision highp float; in vec2 v; out vec4 o;\n${f}` });
  const wait = ctx.rest;
  const bake = async (rt, frag, slices = 1) => {
    const m = bakeMat(frag); const gm = rt.texture.generateMipmaps;
    for (let i = 0; i < slices; i++) { const pr = renderer.getRenderTarget(), ac = renderer.autoClear; qm.material = m; renderer.autoClear = false; rt.texture.generateMipmaps = gm && i === slices - 1; const y0 = Math.floor((rt.height * i) / slices), y1 = Math.floor((rt.height * (i + 1)) / slices); rt.scissorTest = true; rt.scissor.set(0, y0, rt.width, y1 - y0); renderer.setRenderTarget(rt); renderer.render(qs, qc); renderer.setRenderTarget(pr); renderer.autoClear = ac; if (slices > 1) await wait(); }
    rt.texture.generateMipmaps = gm; m.dispose();
  };
  const ready = (async () => {
    await bake(m0, `${GH} void main(){ float a=aOf(v.x), ph=phOf(v.y,a), dp=KK*sinh(ph/SS), w=0.; for(int i=0;i<14;i++) w=warpF(a,dp-w); vec2 x=a*CC+(dp-w)*DD; float e=.1+.0012*length(x); o=vec4(w,HH(x),(HH(x+vec2(e,0))-HH(x-vec2(e,0)))/(2.*e),(HH(x+vec2(0,e))-HH(x-vec2(0,e)))/(2.*e)); }`, 4);
    // horizon tangent toward each light, plus sky visibility and height above the valley floor
    await bake(m1, `${GH}
float hor(vec2 x,vec2 l,float h){ float b=-.3,bd=1.; float s=.5; for(int i=0;i<60;i++){ float q=(HH(x+l*s)-h)/s; if(q>b){ b=q; bd=s; } s*=1.108; } float w=bd*.09; for(int i=0;i<4;i++){ float q=max((HH(x+l*(bd-w))-h)/(bd-w),(HH(x+l*(bd+w))-h)/(bd+w)); b=max(b,q); w*=.5; } return b; }
void main(){ float a=aOf(v.x), ph=phOf(v.y,a), dp=KK*sinh(ph/SS), w=0.; for(int i=0;i<14;i++) w=warpF(a,dp-w); vec2 x=a*CC+(dp-w)*DD; float h=HH(x)+.03; float ao=0.; for(int i=0;i<8;i++){ float t=float(i)*.7854+.2; vec2 l=vec2(cos(t),sin(t)); float m=0.; for(int j=0;j<4;j++){ float s=1.2*pow(2.6,float(j)); m=max(m,(HH(x+l*s)-h)/s); } ao+=1./(1.+m*m*2.2)*(1.-.35*min(1.,m)); }
 o=vec4(hor(x,vec2(${F(L1h[0])},${F(L1h[1])}),h),hor(x,vec2(${F(L2h[0])},${F(L2h[1])}),h),ao/8.,h-base(x,a,dot(x,DD))); }`, 8);
    // phasor noise: wind ripples with real Y junctions. u runs downwind, 22 ripples per tile
    await bake(rip, `${noise} vec2 hh(vec2 p){ return vec2(h1(p+3.1),h1(p*1.7+11.3)); }
float rp(vec2 p){ const float G=11.,FR=22.; vec2 c0=floor(p*G),s=vec2(0); for(int j=-2;j<=2;j++) for(int i=-2;i<=2;i++){ vec2 c=c0+vec2(i,j), m=mod(c,G), r=hh(m), q=(c+r)/G, dl=p-q; float w=exp(-dot(dl,dl)*G*G*1.5), th=(h1(m+7.7)-.5)*.4, f=6.28318*(FR*q.x)+ (h1(m+23.)-.5)*2.1 + 6.28318*FR*(dl.x*cos(th)+dl.y*sin(th)); s+=w*vec2(cos(f),sin(f)); } float A=length(s), f=atan(s.y,s.x); float h=.5+.5*sin(f+.62*cos(f)); return pow(h,1.25)*smoothstep(.02,.5,A); }
void main(){ float e=1./700.; float h=rp(v); o=vec4((rp(v+vec2(e,0))-rp(v-vec2(e,0)))/(2.*e*22.),(rp(v+vec2(0,e))-rp(v-vec2(0,e)))/(2.*e*22.),h,h1(floor(v*512.))); }`);
    await bake(noi, `${noise} float pn(vec2 p,float n){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h1(mod(i,n)),h1(mod(i+vec2(1,0),n)),f.x),mix(h1(mod(i+vec2(0,1),n)),h1(mod(i+1.,n)),f.x),f.y); }
float fb(vec2 p,float n,float s){ float a=.52,r=0.; for(int i=0;i<5;i++){ r+=a*pn(p*n+s,n); n*=2.; a*=.5; s+=0.; } return r; } void main(){ o=vec4(fb(v,4.,0.),fb(v.yx,6.,0.),fb(v,16.,0.),pn(v*64.,64.)); }`);
  })();
  // ---- shared light and sky
  const V3 = (x = 0, y = 0, z = 0) => ({ value: new THREE.Vector3(x, y, z) }), V4 = (a = 0, b = 0, c = 0, d = 0) => ({ value: new THREE.Vector4(a, b, c, d) }), N = (v = 0) => ({ value: v });
  const TR = 12;
  const U = {
    m0: { value: m0.texture }, m1: { value: m1.texture }, rp: { value: rip.texture }, nz: { value: noi.texture }, uT: N(), uPx: N(600), uAs: N(0.6),
    uL1: V3(-0.9, 0.24, -0.43), uC1: V3(), uL2: V3(0.9, 0.12, -0.3), uC2: V3(), uSoft: { value: new THREE.Vector2(0.03, 0.05) }, uAmb: V3(), uAmb2: V3(), uAlb: V3(0.5, 0.45, 0.42), uAlb2: V3(0.3, 0.26, 0.25),
    uZen: V3(), uMid: V3(), uHor: V3(), uGa: V3(), uGd: V3(0, 0, -1), uSky: V4(7, 0.25, 0.9, 0), uSun: V3(0, 0.1, -1), uSg: V3(), uSd: V3(), uCl: V3(), uClK: N(0), uMw: N(0), uFog: V4(0.0035, 0.02, 9, 0), uFc: V3(), uRim: V3(), uRip: N(1), uStream: N(0.3), uGl: N(1),
    uTrOn: N(0), uLamp: V4(0, -99, 0, 0), uLc: V3(1, 0.62, 0.28), uTr: { value: Array.from({ length: TR }, () => new THREE.Vector4(0, 0, -99, 0.2)) }, uName: V4(0, 0, 0, 0), uStar: N(1), uVeil: V3(), uVeil2: V3(), uVk: N(1), uNear: V3(1, 3, 30),
  };
  const SKY = `uniform vec3 uZen,uMid,uHor,uGa,uGd,uSun,uSg; uniform vec4 uSky;
vec3 skyB(vec3 d,float tight){ float y=max(d.y,0.); vec3 c=mix(uHor,uMid,1.-exp(-y*uSky.x)); c=mix(c,uZen,smoothstep(uSky.y,uSky.z,y)); vec2 h=normalize(d.xz+1e-5); float m=.5+.5*dot(h,uGd.xz); c+=uGa*exp(-y*uGd.y)*pow(m,uSky.w); float s=max(0.,1.-dot(d,uSun)); c+=uSg*(.48*exp(-s*22.)+tight*(.7*exp(-s*150.)+1.3*exp(-s*1100.))); return c; } vec3 skyBase(vec3 d){ return skyB(d,1.); }`;
  const D3 = `vec3 DW=vec3(${F(D[0])},0.,${F(D[1])});`;
  const PLACE = `const vec2 DD=vec2(${F(D[0])},${F(D[1])}), CC=vec2(${F(C[0])},${F(C[1])}), CEN=vec2(${F(o.center[0])},${F(o.center[1])}); uniform sampler2D m0;
float kAp(float n,float a){ ${K0 ? `if(abs(n)<.5) return ${F(K0[0])}+${F(K0[1])}*sin(a*.05+1.); ` : ''}float q=a*${F(o.lam)}/(${F(o.lam)}*cosh((n+.5)/${F(o.S)})); return clamp(.66+.3*sin(q*.031+n*2.39+${F(sd)})+.13*sin(q*.083+n*4.1+${F(sd)}),.12,1.08); }
vec3 place(vec2 q){ float a=${F(SA)}*sinh((q.x*2.-1.)*${F(BA)}), r=q.y*${F(PER)}, n=floor(r), T=r-n; n-=${F(PER / 2)}; float c=1.-.34*kAp(n,a), t= T<${F(TC)}? c*(1.-pow(1.-T/${F(TC)},1.25)) : c+(1.-c)*(T-${F(TC)})/(1.-${F(TC)}); vec4 m=textureLod(m0,q,0.); float d=${F(K)}*sinh((n+t)/${F(o.S)})-m.x; vec2 x=a*CC+d*DD+CEN; return vec3(x.x,m.y,x.y); }`;
  // ---- terrain
  const landMat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, vertexShader: `${PLACE} out vec2 q; out vec3 w; void main(){ q=uv; w=place(uv); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
    fragmentShader: `precision highp float; precision highp sampler2D; in vec2 q; in vec3 w; out vec4 o; uniform sampler2D m0,m1,rp,nz; uniform float uTrOn,uT,uRip,uStream,uGl,uVk; uniform vec3 uNear,uL1,uC1,uL2,uC2,uAmb,uAmb2,uAlb,uAlb2,uFc,uRim,uLc; uniform vec2 uSoft; uniform vec4 uFog,uLamp,uTr[${TR}]; ${noise} ${SKY}${o.decl || ''}
const vec2 DD=vec2(${F(D[0])},${F(D[1])}), CC=vec2(${F(C[0])},${F(C[1])}); const float TC=${F(TC)};
${o.foot ? `const float SS=${F(o.S)}, LAM=${F(o.lam)}, SD=${F(sd)};` : ''}
${o.foot ? GH.slice(GH.indexOf('float aOf'), GH.indexOf('float warpF')) + GH.slice(GH.indexOf('float lamN'), GH.indexOf('float base')) : ''}
void main(){ vec3 V=cameraPosition-w; float z=length(V); V/=z; vec4 A=texture(m0,q), M=texture(m1,q); vec2 g=A.zw; float sl=length(g), lee=smoothstep(.34,.5,sl)*step(0.,-dot(g,DD));
  vec2 c=vec2(dot(w.xz,DD),dot(w.xz,CC)); float n1=texture(nz,w.xz*.021).r, n2t=texture(nz,w.xz*.0063+.3).g;
  // ripples: a fine set near the lens and a broad set that carries to the far dunes
  vec2 c1=c+vec2(0.,.0)+(n1-.5)*vec2(1.6,0.); vec4 r1=texture(rp,c1/4.9), r2=texture(rp,(mat2(.985,.174,-.174,.985)*c1)/23.+.37);
  float k1=mix(.45,1.1,smoothstep(.3,.62,n2t)), T=fract(q.y*16.), cr=T<TC? smoothstep(.006,.05,1.-T/TC) : smoothstep(.12,.5,(T-TC)/(1.-TC)), calm=(1.-.8*lee)*uRip*cr; float far=smoothstep(5.,34.,z); vec2 rs=(r1.xy*.105*k1+r2.xy*mix(.012,.085,far)*(1.3-.5*k1))*calm; float rh=mix(r1.z,.5*r1.z+.5*r2.z,far);
  // slip faces: smooth avalanche tongues running down the slope
  float tongue=texture(nz,vec2(c.y*.16,c.x*.022)).b-.5, tg2=texture(nz,vec2(c.y*.7,c.x*.05)).b-.5; vec2 ls=CC*(tongue*.2+tg2*.07)*lee; 
  g+=DD*rs.x+CC*rs.y+ls;
  // grain, only where a grain is wider than a pixel
  float px=z*.0016; vec2 gp=w.xz*95.; float gk=1.-smoothstep(.25,1.1,fwidth(gp.x)+fwidth(gp.y)); float gr=h1(floor(gp))-.5, g3=texture(rp,w.xz*1.9).w-.5; g+=vec2(gr,g3)*.22*gk;
  // the finger's furrow: a groove with raised lips, filled in again by the wind
  float fur=0.; if(uTrOn>0.) for(int i=0;i<${TR};i++){ vec4 T=uTr[i]; float age=uT-T.z; if(age>5.) continue; vec2 e=(w.xz-T.xy)/T.w; float d2=dot(e,e); if(d2>9.) continue; float s=(1.-age/5.)*exp(-d2); g+=e*s*(1.-.55*d2)*1.15; fur+=s; }
${o.foot ? `  // one walker's footprints, keeping just windward of the crest line all the way to the horizon
  if(floor(q.y*16.)==${F(o.foot)}&&T<TC+.01){ float a=aOf(q.x), dc=(1.-kA(${F(o.foot - PER / 2)},a)*.34)*lamN(${F(o.foot - PER / 2)})*pow(max(0.,1.-T/TC),1.25); float st=a/.56, id=floor(st), ff=1.-smoothstep(.3,.9,fwidth(st)); float lat=dc*.86-1.15-.42*sin(a*.11+1.)-.16*sin(a*.37), sd=mod(id,2.)*2.-1.; vec2 e=vec2((lat-sd*.13-.05*sin(id*7.3))/.1,((fract(st)-.5)*.56*1.15+.03*sin(id*5.1))/.17); float r=dot(e,e), pit=smoothstep(1.7,.5,r); vec2 dg=e*exp(-r*r*.6)*vec2(1.5,1.); g+=(CC*dg.y-DD*dg.x)*ff*.9; float tr=exp(-pow(lat/.3,2.)); fur+=pit*ff*1.1+tr*(1.-ff)*.55+tr*.1; g-=DD*lat*tr*.25; }` : ''}
  vec3 Nn=normalize(vec3(-g.x,1.,-g.y)); float ao=M.z;
  float t1=uL1.y/length(uL1.xz), t2=uL2.y/length(uL2.xz); float s1=smoothstep(M.x-uSoft.x*.4,M.x+uSoft.x,t1), s2=smoothstep(M.y-uSoft.y*.4,M.y+uSoft.y,t2);
${o.shadeA || ''}  float tone=.82+.36*n1+.1*(r1.z-.5)*calm+.12*tongue*lee; vec3 alb=mix(uAlb,uAlb2,clamp(.15+.7*(1.-rh)*calm*.6+.35*n2t-.1,0.,1.))*tone*(1.+gr*.35*gk)*(1.-.35*min(1.,fur));
  // rough sand: Oren Nayar flavoured, flatter than Lambert and brighter against the light
  float nl1=dot(Nn,uL1), nl2=dot(Nn,uL2), nv=max(0.,dot(Nn,V)); float b1=max(0.,-dot(V,uL1)), b2=max(0.,-dot(V,uL2)), gz=pow(1.-nv,3.);
  float d1=max(0.,nl1)*(1.+.9*b1*gz)+.05*gz*b1*smoothstep(-.12,.2,nl1), d2=max(0.,nl2)*(1.+.9*b2*gz);
  vec3 col=alb*(uC1*d1*s1+uC2*d2*s2); float up=.5+.5*Nn.y; col+=alb*(mix(uAmb2,uAmb,up)*ao*(.72+.28*rh)); 
  col+=uRim*gz*b1*s1*(.25+.75*smoothstep(.0,.3,nl1+.12))*(.4+.6*rh);
${o.shadeB || ''}  { float cm=fwidth(q.y*16.)+1e-6, cd=(T<TC? pow(1.-T/TC,1.25)*50. : (T-TC)*34.), cw=.035+z*.0013; col+=uRim*uVk*exp(-cd*cd/(cw*cw))*(.2+1.3*n1)*1.6*smoothstep(4.,42.,z)*smoothstep(170.,60.,z)*smoothstep(.15,.4,M.w*.2); }
  col*=mix(uNear.x,1.,smoothstep(uNear.y,uNear.z,z));
  // glints: a few grains turn a facet to the lens
  { float lv=log2(max(z,1.)*.34), l0=floor(lv), lf=lv-l0; float gs=0.; for(int i=0;i<2;i++){ float S=46./exp2(l0+float(i)); vec2 ip=floor(w.xz*S), fp=fract(w.xz*S)-.5; float h=h1(ip+l0*7.+float(i)*7.), hb=h1(ip.yx+31.7+l0+float(i)); vec3 fn=normalize(vec3(h-.5,.55,hb-.5)); float sp=smoothstep(.9975,1.,dot(reflect(-V,fn),uL1)*.5+.5+(hb-.5)*.002)+smoothstep(.9978,1.,h)*(.5+.5*sin(uT*1.7+hb*40.+dot(V,vec3(90.,40.,70.)))); gs+=sp*smoothstep(.2,.05,length(fp+vec2(hb-.5,h-.5)*.5))*(i==0?1.-lf:lf); } col+=uC1*gs*s1*uGl*smoothstep(90.,20.,z)*(.25+max(0.,nl1)); }
  // sand snakes racing over the surface
  { vec2 f=vec2(c.x*.028-uT*.34,c.y*.13+.35*n1); float s=texture(nz,f).r*texture(nz,f*vec2(2.3,1.9)-vec2(uT*.31,.2)).g; s=smoothstep(.27,.5,s)*uStream*(1.-.6*lee); vec3 sc=alb*(uC1*s1*.5+uC2*s2*.3+mix(uAmb,uAmb2,.6)*.9); col=mix(col,sc*(1.+2.*b1*s1),s*smoothstep(2.,14.,z)*.6); }
  // the finger is a small warm lamp
  if(uLamp.w>.001){ vec3 l=uLamp.xyz-w; float d=dot(l,l); col+=alb*uLc*uLamp.w*(max(0.,dot(Nn,l/sqrt(d)))*.9+.1)/(1.+d*.32); }
  // air: distance haze plus mist lying in the valleys
  vec3 fd=-V; fd.y=max(.012,fd.y*.35); vec3 fc=skyB(normalize(fd),0.)*uFog.w+uFc; float low=exp(-max(0.,M.w)/uFog.z)*(.6+.8*texture(nz,w.xz*.004-uT*.0025).r); float f=1.-exp(-z*uFog.x-max(0.,z-14.)*uFog.y*low*.2); col=mix(col,fc,clamp(f,0.,1.)); o=vec4(max(col,0.),1.); }` });
  const group = new THREE.Group(); const chunks = [];
  const invert = (u, v) => { const a = SA * Math.sinh((u * 2 - 1) * BA), r = v * PER, n0 = Math.floor(Math.min(r, PER - 1e-6)), T = r - n0, n = n0 - PER / 2, c = 1 - 0.34 * kA(n, a), t = T < TC ? c * (1 - Math.pow(1 - T / TC, 1.25)) : c + ((1 - c) * (T - TC)) / (1 - TC); const dp = K * Math.sinh((n + t) / o.S); let w = 0; for (let i = 0; i < 10; i++) w = warp(a, dp - w); const d = dp - w, x = a * C[0] + d * D[0] + o.center[0], z = a * C[1] + d * D[1] + o.center[1]; return [x, H(x, z), z]; };
  {
    const rows = []; const W = phone ? 15 : 18, L = phone ? 8 : 10; // rows per dune: windward, slip face; both share the crest row
    for (let p = 0; p < PER; p++) { for (let i = 0; i < W; i++) rows.push((p * TPP + 0.5 + (76 * i) / W) / NV); for (let i = 0; i < L; i++) rows.push((p * TPP + 76.5 + (51.4 * i) / L) / NV); } rows.push(1 - 0.5 / NV);
    const per = W + L, cu = 6, cols = phone ? 40 : 48;
    for (let p = 0; p < PER; p++) for (let q = 0; q < cu; q++) {
      const uv = new Float32Array((per + 1) * (cols + 1) * 2), idx = new Uint16Array(per * cols * 6); let k = 0;
      for (let j = 0; j <= per; j++) for (let i = 0; i <= cols; i++) { uv[k++] = (q + i / cols) / cu; uv[k++] = rows[p * per + j]; } k = 0;
      for (let j = 0; j < per; j++) for (let i = 0; i < cols; i++) { const a = j * (cols + 1) + i, b = a + cols + 1; idx[k++] = a; idx[k++] = a + 1; idx[k++] = b; idx[k++] = a + 1; idx[k++] = b + 1; idx[k++] = b; }
      const g = new THREE.BufferGeometry(); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((uv.length / 2) * 3), 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
      const bx = new THREE.Box3(), vv = new THREE.Vector3(); for (let j = 0; j <= 4; j++) for (let i = 0; i <= 4; i++) bx.expandByPoint(vv.set(...invert((q + i / 4) / cu, rows[p * per + Math.round((j * per) / 4)]))); bx.expandByScalar(4 + bx.getSize(vv).length() * 0.06); g.boundingBox = bx; g.boundingSphere = bx.getBoundingSphere(new THREE.Sphere());
      const m = new THREE.Mesh(g, landMat); m.matrixAutoUpdate = false; chunks.push(m); group.add(m);
    }
    landMat.side = THREE.DoubleSide;
  }
  // ---- sky
  const FULL = new THREE.BufferGeometry(); FULL.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const mw = n3(o.mw || [0.62, 0.42, 0.55]);
  const skyMat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, depthWrite: false, vertexShader: `out vec3 d; void main(){ d=transpose(mat3(viewMatrix))*vec3(position.x/projectionMatrix[0][0],position.y/projectionMatrix[1][1],-1.); gl_Position=vec4(position.xy,1.,1.); }`,
    fragmentShader: `precision highp float; in vec3 d; out vec4 o; uniform sampler2D nz; uniform vec3 uSd,uCl,uMwC; uniform float uMw,uClK,uT; uniform vec4 uFog; uniform vec3 uFc; ${noise} ${SKY}
void main(){ vec3 r=normalize(d); vec3 c=skyBase(r); float y=max(r.y,0.);
  if(uMw>.001){ vec3 n=vec3(${mw.map(F).join(',')}), e=normalize(cross(n,vec3(0,0,-1))), b=cross(e,n); float la=dot(r,n), lo=atan(dot(r,b),dot(r,e)); float w=texture(nz,vec2(lo*.33,la*.5)+.1).r-.5; float a=la+w*.16; float band=exp(-a*a*26.), core=exp(-a*a*120.); float cl=texture(nz,vec2(lo*.5,a*1.1)).r, cd=texture(nz,vec2(lo*1.4+.4,a*3.)).g, fi=texture(nz,vec2(lo*4.,a*8.)).b; float dust=smoothstep(.42,.72,cd*.6+cl*.5+.22*exp(-a*a*600.)); float dots=pow(texture(nz,vec2(lo*7.,a*14.)).a,9.); vec3 mc=mix(vec3(.36,.45,.8),vec3(.95,.78,.62),core*.65); c+=mc*uMw*(band*(.2+1.1*cl*cl)+core*1.5*cl)*(1.-.78*dust*exp(-a*a*70.))*(.7+.6*fi+dots*1.2)*smoothstep(.02,.3,y); }
  if(uClK>.001&&r.y>.004){ vec2 p=r.xz/(r.y+.09); vec2 q1=p*vec2(.035,.115)+vec2(uT*.0012,.13); float a=texture(nz,q1).r, b=texture(nz,q1*vec2(2.7,3.4)+vec2(.3,a*.22)).g, e=texture(nz,q1*vec2(9.,7.)+a*.3).b; float k=smoothstep(.47,.86,a*.62+b*.46+(e-.5)*.12); float s=max(0.,dot(r,uSun)); vec3 cc=uCl*(.45+2.2*pow(s,9.)+3.*pow(s,60.)); c=mix(c,cc+c*.55,k*uClK*smoothstep(.015,.09,y)*(1.-smoothstep(.34,.62,y))); }
  float sd=acos(clamp(dot(r,uSun),-1.,1.)); float R=${F(o.sunR || 0.032)}; if(uSd.r>.001){ float aa=fwidth(sd)*1.2; float k=1.-smoothstep(R-aa,R+aa,sd); float mu=sqrt(max(0.,1.-sd*sd/(R*R))); c+=uSd*k*(.55+.45*mu)*vec3(1.,.86+.14*mu,.62+.38*mu); }
  float hz=exp(-y*46.); c=mix(c,skyBase(normalize(vec3(r.x,max(.012,r.y),r.z)))*uFog.w+uFc,hz*.75); o=vec4(c,1.); }` });
  const sky = new THREE.Mesh(FULL, skyMat); sky.frustumCulled = false; sky.renderOrder = 5; group.add(sky);
  let rs = 1234567 + Math.round(sd * 1000); const rnd = () => { rs = (rs * 1664525 + 1013904223) >>> 0; return rs / 4294967296; };
  const add = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor };
  // ---- stars: points with a real magnitude law and black body tints
  let stars = null;
  if (o.stars) {
    const n = o.stars, p = new Float32Array(n * 3), c = new Float32Array(n * 4); let i = 0;
    while (i < n) { const az = (rnd() - 0.5) * 2.7, y = -0.02 + 1.0 * rnd(), h = Math.sqrt(Math.max(0, 1 - y * y)), x = Math.sin(az) * h, z = -Math.cos(az) * h, la = x * mw[0] + y * mw[1] + z * mw[2]; if (rnd() > 0.42 + 0.58 * Math.exp(-la * la * 18)) continue;
      const m = Math.pow(rnd(), -0.72) * 0.55; const F0 = Math.min(17, m); const T = rnd(); const col = T < 0.16 ? [1, 0.68, 0.44] : T < 0.34 ? [1, 0.88, 0.72] : T < 0.62 ? [0.97, 0.98, 1] : [0.66, 0.79, 1]; p.set([x, y, z], i * 3); c.set([...col, F0], i * 4); i++; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('col', new THREE.BufferAttribute(c, 4));
    stars = new THREE.Points(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, ...add, vertexShader: `in vec4 col; out vec3 c; uniform float uT,uPx,uStar; uniform vec4 uName; void main(){ vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); p.z=p.w*.999999; gl_Position=p; float f=col.a, tw=1.+.33*sin(uT*(2.1+fract(f*7.31)*4.)+f*91.)*(1.2-position.y); float ex=smoothstep(.0,.26,position.y); float y=p.y/p.w; float nm=1.-uName.z*smoothstep(uName.x-.1,uName.x+.06,y)*smoothstep(uName.y+.1,uName.y-.06,y); float s=uPx/664.; gl_PointSize=s*(1.5+.5*pow(f,.6)); c=col.rgb*uStar*tw*ex*nm*(.1*f+.07); c=mix(c,c*vec3(1.2,.85,.6),(1.-ex)*.7); }`,
      fragmentShader: `precision highp float; in vec3 c; out vec4 o; void main(){ vec2 q=gl_PointCoord*2.-1.; float r=dot(q,q); o=vec4(c*(exp(-r*5.5)*1.9+.12*max(0.,1.-r)),1.); }` })); stars.frustumCulled = false; stars.renderOrder = 6; group.add(stars);
  }
  // ---- veils of sand streaming off the crests
  {
    const n = 200, r = 7, lo = 3, hi = 12, uv = [], pr = [], id = []; let b = 0;
    for (let k = lo; k < hi; k++) for (let sh = 0; sh < 2; sh++) { for (let j = 0; j <= r; j++) for (let i = 0; i <= n; i++) { uv.push(0.13 + (0.74 * i) / n, (k * TPP + 76.5) / NV); pr.push(j / r, sh, k); if (j < r && i < n) { const a = b + j * (n + 1) + i; id.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1); } } b += (r + 1) * (n + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('position', new THREE.Float32BufferAttribute(pr, 3)); g.setIndex(id);
    const veil = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, ...add, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide, vertexShader: `${PLACE} ${D3} uniform float uT; out vec3 w; out vec3 k; out float aa,amp; void main(){ float a=${F(SA)}*sinh((uv.x*2.-1.)*${F(BA)}); vec3 p=place(uv); float t=position.x, sh=position.y, n=position.z-${F(PER / 2)}, sc=cosh((n+.5)/${F(o.S)}); amp=kAp(n,a); float fl=sin(a*.31/sc-uT*1.5+n)*.5+sin(a*.13/sc-uT*.9+2.*n)*.5; float len=mix(4.6,8.5,sh)*sc, ri=mix(1.15,.35,sh)*sc; p+=DW*len*t*(1.+.25*fl)+vec3(0.,1.,0.)*(ri*t*(1.+.4*fl)*(1.-.35*t*sh)-sh*1.1*sc*t*t-.05); k=vec3(t,sh,sc); aa=a+n*37.; w=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: `precision highp float; in vec3 w,k; in float aa,amp; out vec4 o; uniform sampler2D nz; uniform float uT,uVk; uniform vec3 uVeil,uVeil2,uL1,uFc; uniform vec4 uFog; ${SKY}
void main(){ vec3 V=cameraPosition-w; float z=length(V); V/=z; float t=k.x, s=k.z; float gust=texture(nz,vec2(aa*.0052/s-uT*.021,.37+k.y*.2)).r; gust=smoothstep(.40,.68,gust); vec2 p=vec2(t*.34*(1.+k.y)-uT*.42/s,(aa+t*3.)*.034/s); float a=texture(nz,p).r, b=texture(nz,p*vec2(1.9,4.2)-vec2(uT*.22,0.)).b; float d=smoothstep(.3,.95,a*.8+b*.42+.1*(1.-t)); float al=d*gust*pow(1.-t,1.5)*smoothstep(0.,.05,t+.02)*smoothstep(.3,.7,amp)*uVk; al*=smoothstep(1.5,9.,z)*mix(.8,.5,k.y); float f=exp(-z*uFog.x*1.1); vec3 fn=normalize(cross(dFdx(w),dFdy(w))); al*=smoothstep(.03,.3,abs(dot(fn,V))); float bk=pow(max(0.,-dot(V,uL1)),3.); vec3 c=uVeil*(.35+2.6*bk)+uVeil2; al=clamp(al,0.,.85); o=vec4(c*al*f,al*.35*f); }` }));
    veil.frustumCulled = false; veil.renderOrder = 7; group.add(veil);
  }
  // ---- airborne grains around the lens
  if (o.wind) {
    const n = phone ? Math.round(o.wind * 0.7) : o.wind, p = new Float32Array(n * 4); for (let i = 0; i < n * 4; i++) p[i] = rnd(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('r', new THREE.BufferAttribute(p, 4));
    const m = new THREE.Points(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, ...add, vertexShader: `in vec4 r; out vec3 c; uniform float uT,uPx; uniform vec3 uVeil,uVeil2,uL1; ${D3} void main(){ vec3 S=vec3(34.,7.,34.); vec3 q=r.xyz*S+DW*uT*(1.6+2.*r.w)+vec3(0.,.35*sin(uT*.8+r.w*40.),0.); vec3 b=cameraPosition-S*vec3(.5,.62,.5); q=mod(q-b,S)+b; vec4 v=viewMatrix*vec4(q,1.); gl_Position=projectionMatrix*v; float z=length(v.xyz); float px=uPx*.011*(.5+r.w)/max(z,.4); gl_PointSize=clamp(px,1.4,uPx*.012); float e=min(1.,px/1.4); float bk=pow(max(0.,dot(normalize(q-cameraPosition),uL1)),3.); c=(uVeil*(.5+4.*bk)+uVeil2)*e*e*smoothstep(17.,8.,z)*smoothstep(.5,2.2,z)*(.3+1.4*r.w*r.w)*1.5; }`,
      fragmentShader: `precision highp float; in vec3 c; out vec4 o; void main(){ vec2 q=gl_PointCoord*2.-1.; float a=max(0.,1.-dot(q,q)); o=vec4(c*a*a,0.); }` })); m.frustumCulled = false; m.renderOrder = 9; group.add(m);
  }
  // ---- kicked up sand: ring buffer, flight solved in the vertex shader
  const PN = phone ? 1300 : 1800, pp = new Float32Array(PN * 4).fill(-99), pv = new Float32Array(PN * 4); let ph = 0;
  const pg = new THREE.BufferGeometry(); const aP = new THREE.BufferAttribute(pp, 4), aV = new THREE.BufferAttribute(pv, 4); aP.setUsage(THREE.DynamicDrawUsage); aV.setUsage(THREE.DynamicDrawUsage); pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(PN * 3), 3)); pg.setAttribute('p', aP); pg.setAttribute('v', aV);
  const dust = new THREE.Points(pg, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, ...add, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: `in vec4 p,v; out vec4 c; out float sf; uniform float uT,uPx; uniform vec3 uVeil,uVeil2,uL1,uLc; uniform vec4 uLamp; ${D3} void main(){ float t=uT-p.w, sd=fract(v.w*17.31), life=1.4+1.9*sd, big=step(1.,v.w); if(t<0.||t>life){ gl_Position=vec4(9.); gl_PointSize=1.; c=vec4(0.); sf=0.; return; } float k=2.1, e=(1.-exp(-k*t))/k; vec3 q=p.xyz+v.xyz*e+DW*(t-e)*(1.6+2.6*sd)-vec3(0.,.45*(1.-.8*big),0.)*t*t; q+=vec3(sin(t*3.+v.w*50.),.6*sin(t*2.3+v.w*70.),cos(t*2.7+v.w*60.))*.22*t; vec4 m=viewMatrix*vec4(q,1.); gl_Position=projectionMatrix*m; float z=max(.5,length(m.xyz)); float f=t/life; float px=uPx*mix(.017+.012*sd,.62+.9*f,big)/z; gl_PointSize=clamp(px,1.3,uPx*.3); float bk=pow(max(0.,dot(normalize(q-cameraPosition),uL1)),3.); float a=smoothstep(0.,.08,f)*pow(1.-f,1.4); float tw=.35+1.6*pow(.5+.5*sin(uT*(7.+9.*sd)+v.w*90.),6.); vec3 l=(uVeil*(.6+3.*bk)+uVeil2)*1.3+uLc*uLamp.w*.05; sf=big; c=big>.5? vec4(l*a*.16,a*.05) : vec4(l*a*tw*4.2*min(1.,px*px/1.7),0.); }`,
    fragmentShader: `precision highp float; in vec4 c; in float sf; out vec4 o; void main(){ vec2 q=gl_PointCoord*2.-1.; float a=max(0.,1.-dot(q,q)); o=c*(sf>.5?a*a*a:a); }` })); dust.frustumCulled = false; dust.renderOrder = 10; group.add(dust);
  let now = 0;
  const emit = (x, y, z, n, { r = 0.3, up = 1.4, fwd = 1.2, spread = 1.1, vx = 0, vz = 0, big = 0.12, delay = 0 } = {}) => {
    const s0 = ph; for (let i = 0; i < n; i++) { const j = ph * 4, a = rnd() * TAU, q = Math.sqrt(rnd()) * r, px = x + Math.cos(a) * q, pz = z + Math.sin(a) * q; pp[j] = px; pp[j + 1] = y + 0.03 + (rnd() * r) * 0.1; pp[j + 2] = pz; pp[j + 3] = now + delay * rnd() * rnd(); const b = rnd(), u = up * (0.25 + b * b * 1.2); pv[j] = D[0] * fwd * (0.3 + rnd()) + (rnd() - 0.5) * spread + vx; pv[j + 1] = u; pv[j + 2] = D[1] * fwd * (0.3 + rnd()) + (rnd() - 0.5) * spread + vz; pv[j + 3] = rnd() * 0.98 + (rnd() < big ? 1 : 0); ph = (ph + 1) % PN; }
    for (const at of [aP, aV]) { if (s0 + n <= PN) at.addUpdateRange(s0 * 4, n * 4); else at.clearUpdateRanges(); at.needsUpdate = true; }
  };
  // ---- touch: ray against the height function
  const ray = new THREE.Raycaster(), nd = new THREE.Vector2(), hit = new THREE.Vector3(), last = new THREE.Vector3(1e6, 0, 0); let tr = 0, lampK = 0;
  const pick = (cam, nx, ny) => { nd.set(nx, ny); cam.updateMatrixWorld(); ray.setFromCamera(nd, cam); const O = ray.ray.origin, d = ray.ray.direction; let t0 = 0.3, t = 0.6; for (let i = 0; i < 46; i++) { const y = O.y + d.y * t; if (y < H(O.x + d.x * t, O.z + d.z * t)) { for (let j = 0; j < 9; j++) { const m = (t0 + t) / 2; if (O.y + d.y * m < H(O.x + d.x * m, O.z + d.z * m)) t = m; else t0 = m; } hit.copy(d).multiplyScalar(t).add(O); return t; } t0 = t; t += Math.max(0.25, Math.min(t * 0.13, (y - H(O.x + d.x * t, O.z + d.z * t)) * 0.8)); if (t > 260) break; } return 0; };
  const step = (f, cam) => {
    now = f.t; const cp = cam.position; for (const m of chunks) { const b = m.geometry.boundingSphere; m.renderOrder = Math.min(4.9, Math.max(0, cp.distanceTo(b.center) - b.radius * 0.6) * 0.008); } // front to back, so hidden sand is never shaded
    U.uT.value = f.t; U.uPx.value = f.h || 664; U.uAs.value = f.aspect; const p = f.ptr;
    if (p.on > 0.02) {
      const t = pick(cam, p.sx, p.sy); lampK += ((t && t < 90 ? 1 : 0) - lampK) * Math.min(1, (f.dt || 0.016) * 7);
      if (t) { const sc = Math.min(3, 0.35 + t * 0.055); U.uLamp.value.set(hit.x, hit.y + 0.55 + 0.35 * sc, hit.z, 0);
        const mv = Math.hypot(hit.x - last.x, hit.z - last.z), R = 0.13 + t * 0.016; if (mv > R * 1.25) { const jump = mv > R * 14; if (!jump && f.dt > 0) { const vx = (hit.x - last.x) / f.dt, vz = (hit.z - last.z) / f.dt, l = Math.hypot(vx, vz), m = Math.min(1, 1.8 / l); const nn = Math.min(phone ? 16 : 22, 6 + Math.round(mv * 12)); emit(hit.x, hit.y, hit.z, nn, { r: R * 1.1, up: 0.9 + 0.35 * sc, fwd: 0.6, spread: 0.6 * sc, vx: vx * m * 0.5, vz: vz * m * 0.5, big: 0.1 }); }
          const seg = jump ? 1 : Math.min(3, Math.ceil(mv / (R * 1.6))); for (let i = 1; i <= seg; i++) { const k = i / seg; U.uTr.value[tr].set(jump ? hit.x : last.x + (hit.x - last.x) * k, jump ? hit.z : last.z + (hit.z - last.z) * k, f.t, R); tr = (tr + 1) % TR; } last.copy(hit); } }
    } else lampK *= 0.9;
    let tn = -99; for (const q of U.uTr.value) if (q.z <= f.t && q.z > tn) tn = q.z; U.uTrOn.value = f.t - tn < 5 ? 1 : 0; U.uLamp.value.w = p.on * lampK * (opt.lamp ?? 1);
  };
  return { group, U, SKY, H, D, C, ready, step, emit, pick, hit, invert, rnd, add, F, crest: (x, z) => { x -= o.center[0]; z -= o.center[1]; const d = x * D[0] + z * D[1], a = x * C[0] + z * C[1], q = o.S * Math.asinh((d + warp(a, d)) / K), n = Math.floor(q); return { n, t: q - n, c: 1 - 0.34 * kA(n, a), k: kA(n, a) }; } };
}
// a camera line that keeps clear of the sand: xz(s) is given, height is the smoothed upper envelope of the ground plus a clearance curve
export function flight(H, xz, clear, { a = -1.05, b = 2.05, n = 420, blur = 0.05, look = 1.2 } = {}) {
  const g = new Float32Array(n + 1), e = new Float32Array(n + 1), y = new Float32Array(n + 1), ds = (b - a) / n, p = [0, 0];
  for (let i = 0; i <= n; i++) { xz(a + i * ds, p); let m = -1e9; for (const [ox, oz] of [[0, 0], [look, 0], [-look, 0], [0, -look], [0, look]]) m = Math.max(m, H(p[0] + ox, p[1] + oz)); g[i] = m + clear(a + i * ds); }
  const w = Math.max(1, Math.round(blur / ds)); for (let i = 0; i <= n; i++) { let m = -1e9; for (let j = -w; j <= w; j++) m = Math.max(m, g[Math.min(n, Math.max(0, i + j))] - Math.abs(j / w) * 0.4); e[i] = m; }
  for (let r = 0; r < 3; r++) { for (let i = 0; i <= n; i++) { let s = 0; for (let j = -w; j <= w; j++) s += e[Math.min(n, Math.max(0, i + j))]; y[i] = s / (2 * w + 1); } e.set(y); }
  return (s) => { const q = Math.min(n - 1e-4, Math.max(0, (s - a) / ds)), i = Math.floor(q), t = q - i; const p0 = y[Math.max(0, i - 1)], p1 = y[i], p2 = y[i + 1], p3 = y[Math.min(n, i + 2)]; return p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0))); };
}
// smooth keyframes: [[s, v], ...] with monotone Hermite tangents, so nothing overshoots and velocity never jumps
export function keys(k) {
  const n = k.length, m = new Array(n).fill(0), d = []; for (let i = 0; i < n - 1; i++) d.push((k[i + 1][1] - k[i][1]) / (k[i + 1][0] - k[i][0])); m[0] = d[0]; m[n - 1] = d[n - 2]; for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]);
  return (s) => { if (s <= k[0][0]) return k[0][1] + m[0] * (s - k[0][0]); if (s >= k[n - 1][0]) return k[n - 1][1] + m[n - 1] * (s - k[n - 1][0]); let i = 0; while (s > k[i + 1][0]) i++; const h = k[i + 1][0] - k[i][0], t = (s - k[i][0]) / h, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * k[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (3 * t2 - 2 * t3) * k[i + 1][1] + (t3 - t2) * h * m[i + 1]; };
}
