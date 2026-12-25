// Photographs that rest as sand. Shared by ph-intro, ph-field, ph-now, ph-off.
// One panel = one draw call of 3D grains (one triangle each, shaded as a bead) in front of the untouched photograph.
// Each photo has a small map media/w3/ph-<name>-d.png: R depth (1 is near), G the person, B lamps.
//   const p = await grainPanel(ctx, { photo, map, w, pos, rotY, n, ... }); scene.add(p.group);
//   in update: p.set({ build, leave, ... }); p.interact(f, camera)   in pre: p.step(renderer); mirror.render(...) between p.mirror(true/false)
export const EXPOSURE = 1.2;
const GEO = new Map();
// R2 low discrepancy positions: any prefix is evenly spread, so fewer instances is a clean level of detail
function grainGeometry(THREE, n) {
  let base = GEO.get('a'); if (!base) {
    const M = 140000, a = new Uint16Array(M * 4); let r = 1234567;
    for (let i = 0; i < M; i++) { const u = (0.5 + (i + 1) * 0.7548776662466927) % 1, v = (0.5 + (i + 1) * 0.5698402909980532) % 1; r = (Math.imul(r, 1664525) + 1013904223) >>> 0; const q = r >>> 16; r = (Math.imul(r, 1664525) + 1013904223) >>> 0; a[i * 4] = u * 65535; a[i * 4 + 1] = v * 65535; a[i * 4 + 2] = q; a[i * 4 + 3] = r >>> 16; }
    base = new THREE.InstancedBufferAttribute(a, 4, true); base.shared = true; GEO.set('a', base); // one buffer for every photograph: core keeps it when a scene is thrown away
  }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 2, 0, -1.7321, -1, 0, 1.7321, -1, 0], 3)); g.setAttribute('a', base); g.instanceCount = n; return g;
}
// smooth monotone track through keys: no overshoot, no velocity jumps, runs on linearly past the ends
export function track(keys) {
  const n = keys.length, x = keys.map((k) => k[0]), y = keys.map((k) => k[1]), d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((y[i + 1] - y[i]) / (x[i + 1] - x[i]));
  for (let i = 0; i < n; i++) { if (i === 0) m.push(d[0]); else if (i === n - 1) m.push(d[n - 2]); else if (d[i - 1] * d[i] <= 0) m.push(0); else { const a = x[i] - x[i - 1], b = x[i + 1] - x[i]; m.push((3 * (a + b)) / ((2 * b + a) / d[i - 1] + (b + 2 * a) / d[i])); } }
  return (s) => { if (s <= x[0]) return y[0] + (s - x[0]) * m[0]; if (s >= x[n - 1]) return y[n - 1] + (s - x[n - 1]) * m[n - 1]; let i = 0; while (s > x[i + 1]) i++; const h = x[i + 1] - x[i], t = (s - x[i]) / h, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * y[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * y[i + 1] + (t3 - t2) * h * m[i + 1]; };
}
// what the core's exposure, tone curve and gamma undo, so a revealed photograph reaches the screen as it is on disk
export const PHOTO_GLSL = `
vec3 toDisp(vec3 c){ return pow(mix(c*12.92,1.055*pow(max(c,vec3(1e-6)),vec3(1./2.4))-.055,step(.0031308,c)),vec3(2.2)); }
vec3 unTone(vec3 c){ vec3 y=min(toDisp(c),vec3(.965)); vec3 A=2.43*y-2.51,B=.59*y-.03,C=.14*y; return (-B-sqrt(max(B*B-4.*A*C,0.)))/(2.*A)/uExp; }`;
const BLAST = `uniform vec4 uBlast; uniform vec2 uSize;
float blast(vec2 uv,float j){ if(uBlast.w<=0.) return 0.; float t=uBlast.z-length((uv-uBlast.xy)*uSize)/uSize.x*.42-j; float a=clamp(t/.6,0.,1.); a=1.-pow(1.-a,3.); float b=clamp((t-2.75)/1.35,0.,1.); return a*(1.-b*b*(3.-2.*b))*uBlast.w; }`;

export async function grainPanel(ctx, o) {
  const { THREE, phone } = ctx; const P = { n: phone ? 84000 : 120000, w: 4, pos: [0, 0, 0], rotY: 0, focus: [0.5, 0.5, 0.16], relief: 0.12, volume: 0, eye: 6, reveal: 0.12, lampGain: 2, lift: 1, under: 0.3, from: [0.6, -0.5, 0.8], drift: [0.1, 0.06], spot: null, streak: 0, sz: 1, bloom: 0.1, seed: 0, tone: [0.6, 1, 4.5], lampLo: 0.6, foot: 1, edge: 1, blend: false, carve: false, arrive: 0, src: [0, 0, 0], ...o }; if (ctx.lean) P.n = Math.round(P.n * 0.64); // a weak phone draws fewer pixels, and each grain still covers about one of them
  const [photo, map] = await Promise.all([ctx.tex(P.photo, { srgb: true, aniso: 8 }), ctx.tex(P.map, { mip: false })]);
  const w = P.w, h = (w * photo.image.height) / photo.image.width; const R = P.reveal * 2 * w * 0.5; // radius: 24% of the width across
  const rt = () => new THREE.WebGLRenderTarget(72, Math.round((72 * h) / w), { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false });
  let A = rt(), B = rt(); const V = (x, y, z, q) => ({ value: q === undefined ? (z === undefined ? new THREE.Vector2(x, y) : new THREE.Vector3(x, y, z)) : new THREE.Vector4(x, y, z, q) }), F = (v) => ({ value: v });
  // the sand under the finger: a grid of damped springs, x openness, y its speed, zw where the finger was from here
  const simU = { a: F(null), p: V(0.5, 0.5), amt: F(0), dt: F(0), asp: V(w / R, h / R) };
  const sim = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: simU, depthTest: false, depthWrite: false, vertexShader: 'out vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: `precision highp float; in vec2 v; out vec4 o; uniform sampler2D a; uniform vec2 p,asp; uniform float amt,dt;
    void main(){ vec4 s=texture(a,v); vec2 q=(v-p)*asp; float r=length(q), w=amt*(1.-smoothstep(1.,1.38,r)); float n=fract(sin(dot(floor(gl_FragCoord.xy),vec2(12.9,78.2)))*4375.5);
      float k=w>s.x? 150.:mix(16.,34.,n), c=w>s.x? 17.:mix(5.2,8.,n); s.y+=(k*(w-s.x)-c*s.y)*dt; s.x=clamp(s.x+s.y*dt,-.2,1.12);
      float g=clamp(dt*(w*16.+(1.-clamp(s.x*3.,0.,1.))*25.*step(.001,amt)),0.,1.); s.zw=mix(s.zw,q*min(1.,2.5/max(r,.001)),g); o=s; }` });
  const simScene = new THREE.Scene(), simCam = new THREE.Camera(); const simMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), sim); simMesh.frustumCulled = false; simScene.add(simMesh);
  const U = { uPhoto: F(photo), uMap: F(map), uSim: F(A.texture), uSize: V(w, h), uExp: F(EXPOSURE), uT: F(0), uR: F(R), uN: V(P.n, P.n * 0.68), uFocus: V(...P.focus), uBuild: F(1), uLeave: F(0), uFrom: V(...P.from), uRelief: F(P.relief), uVol: F(P.volume), uEye: V(0, 0, P.eye), uCam: V(0, 0, P.eye), uLamp: F(P.lampGain), uLift: F(P.lift), uSz: F(P.sz), uMir: F(0), uPx: F(400), uStreak: F(P.streak), uBlast: V(0.5, 0.5, 99, 0), uUnder: F(P.under), uBloom: F(P.bloom), uDim: F(1), uSpread: F(P.spread ?? 3), uFocusOn: F(1), uTone: V(...P.tone), uLampLo: F(P.lampLo), uFoot: F(P.foot), uEdge: F(P.edge), uArr: F(P.arrive), uSrc: V(...P.src), uCarve: F(P.carve ? 1 : 0) };
  const grains = new THREE.Mesh(grainGeometry(THREE, P.n), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, alphaToCoverage: true,
    vertexShader: `precision highp float; in vec4 a; out vec3 vc; out vec2 vq; flat out vec3 vk; uniform sampler2D uPhoto,uMap,uSim; uniform vec2 uN; uniform vec3 uTone,uFocus,uFrom,uEye,uCam; uniform float uExp,uT,uR,uBuild,uLeave,uRelief,uVol,uLamp,uLift,uSz,uMir,uPx,uStreak,uDim,uSpread,uFocusOn,uLampLo,uFoot,uEdge,uArr; uniform vec3 uSrc; ${BLAST} ${PHOTO_GLSL}
    float n1(float x){ float i=floor(x),f=x-i; f=f*f*(3.-2.*f); return mix(fract(sin(i*91.7)*437.5),fract(sin((i+1.)*91.7)*437.5),f); }
    vec3 flow(vec3 p){ return vec3(sin(p.y*1.7+p.z*1.1+uT*.31)+.5*sin(p.z*3.1-uT*.23),sin(p.z*1.9+p.x*1.3-uT*.27)+.5*sin(p.x*2.7+uT*.2),sin(p.x*1.6+p.y*1.2+uT*.25)+.5*sin(p.y*2.9-uT*.3)); }
    void main(){ float id=float(gl_InstanceID); vec4 r=vec4(a.z,a.w,fract(a.z*37.+a.w*11.),fract(a.w*53.+a.z*7.)); float W=uSize.x; vec2 asp=uSize/W, uv=a.xy; float sg=uFocus.z;
      if(id>=uN.y){ float q=sqrt(-log(1.-a.x*.985))*sg, th=a.y*6.28318; uv=uFocus.xy+vec2(cos(th),sin(th))*q/asp; } else uv+=(r.xy-.5)*.5*sqrt(asp.y/uN.y)/asp;
      vec2 fd=(uv-uFocus.xy)*asp; float dens=uN.y/asp.y+uFocusOn*(uN.x-uN.y)/(3.14159*sg*sg)*exp(-dot(fd,fd)/(sg*sg)); float sp=1./sqrt(dens); // spacing in panel widths
      vec2 ed=min(uv,1.-uv)*asp; float edge=min(ed.x,ed.y); float keep=smoothstep(0.,.004+.055*uEdge*r.z*r.z*r.z,edge);
      if(keep<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; }
      float lo=max(0.,log2(sp*float(textureSize(uPhoto,0).x))-.7); vec3 ph=textureLod(uPhoto,uv,lo).rgb; vec3 m=texture(uMap,uv).rgb; vec3 y=toDisp(ph); float L=dot(y,vec3(.3,.59,.11)); const vec3 LW=vec3(.3,.59,.11); float rt=(dot(ph,LW)+.0015)/(dot(textureLod(uPhoto,uv,uTone.z).rgb,LW)+.0015); float gn=clamp(pow(rt,uTone.x),.35,1.+uTone.x*1.1)*(1.+(uTone.y-1.)*m.g)*uLift; vec3 pg=ph*min(gn,max(1.,.62/max(ph.r,max(ph.g,ph.b)))); L=dot(toDisp(pg),LW); float Lq=sqrt(min(L,1.)); // the drawing in sand is allowed a little more local contrast than the print; the print itself is never touched
     
      // home: carved out of the picture plane along the lines of sight, so it registers with the photograph from the resting eye
      vec3 H=vec3((uv-.5)*uSize,0.); float k=1.-(uRelief*(m.r+.10*(Lq-.4))+.010*(r.w-.5))*W/uEye.z+uVol*(1.-m.r)*(.35+.65*r.z); vec3 E=vec3(uEye.xy,uEye.z); H=E+(H-E)*k; float s=sp*W*k*mix(.50,.76,Lq)*(.82+.36*r.w)*uSz*keep;
      float glow=1., trail=0.;
      // building: a wave of sand rises out of the dark and settles
      float d=uv.x*.32+(1.-uv.y)*.12+r.x*.40+r.z*.16, t=clamp(uBuild*2.-d,0.,1.), e=1.-pow(1.-t,3.); vec3 pos=H; float loose=1.-e;
      if(uArr>.5){ // each photograph has its own way in: 1 thrown by a projector, 2 drawn up out of the water, 3 let fall from above, 4 spun like a coin, 5 lifted off a road
        float lead=uArr<1.5? r.x*.75+r.z*.20 : uArr<2.5? (1.-uv.y)*.30+abs(uv.x-.5)*.5+r.x*.22 : uArr<3.5? (1.-uv.y)*.12+r.x*.62+.2*n1(uv.x*9.) : uArr<4.5? length(uv-.5)*.75+r.x*.28 : uv.x*.25+r.x*.55+r.z*.15; t=clamp(uBuild*2.-lead,0.,1.); e=t*t*(3.-2.*t); e=mix(e,1.-pow(1.-t,3.),.5); pos=H; loose=1.-e;
        if(t<1.){ float u=1.-e;
          if(uArr<1.5){ vec3 T=uSrc+(r.xyz-.5)*W*.05; pos=mix(H,T,u); pos+=flow(pos*1.1/W+r.zxy*.5)*W*.10*sin(u*3.14159); s*=mix(1.,.55,u); glow*=mix(1.,.55+.9*step(.93,r.w),u); }
          else if(uArr<2.5){ float q=u*u; pos.y=mix(H.y,uSrc.y-W*.02+W*.05*r.y,q); pos.x+=sin(r.x*40.+u*5.)*W*.05*q; pos.z+=(r.z-.35)*W*.55*u*u+sin(u*9.+r.x*6.)*W*.04*u; glow*=mix(1.,.6,u); }
          else if(uArr<3.5){ float q=(1.-t); pos.y+=q*(.35+1.5*r.y)*uSrc.y; pos.x+=(r.z-.5)*W*.10*q+sin(q*7.+r.x*30.)*W*.012; pos.z+=(r.w-.5)*W*.5*q; glow*=mix(1.,.5,q); }
          else if(uArr<4.5){ float an=u*(4.6+1.8*r.x); float ca=cos(an),sa=sin(an); float g2=1.+u*(.35+.9*r.y); vec3 T=vec3((H.x*ca-H.z*sa)*g2,H.y*(1.+.25*u)+W*.35*u*(r.y-.4),(H.x*sa+H.z*ca)*g2-W*.15*u); pos=T+flow(H*2./W+r.zxy)*W*.05*u; glow*=mix(1.,.6,u); }
          else { float red=step(.5,uv.x+.25*(r.z-.5)); float lane=floor(r.y*5.); float zz=mod(r.x*44.+(red>.5? -1.:1.)*uT*1.3+lane*3.1,44.)-30.; vec3 T=vec3((red>.5? 1.35+lane*1.25:-1.35-lane*1.25)+(r.w-.5)*.5+uSrc.x+zz*zz*(zz<0.? .0011:.0004),uSrc.y+.10*r.z,zz); float q=u*u*(3.-2.*u); pos=mix(H,T,q)+flow(H*1.6/W+r.zxy)*W*.12*sin(q*3.14159); pos.y+=W*.16*sin(q*3.14159)*r.y; vec3 rc=red>.5? vec3(1.,.07,.02):vec3(1.,.80,.52); pg=mix(pg,rc*(.35+1.1*r.w),q*.92); s*=mix(1.,1.15,q); glow*=mix(1.,1.3,q); }
        } }
      else if(t<1.){ vec3 S=H+(uFrom*(.5+1.4*r.y)+vec3((r.x-.5)*1.5,(r.w-.5)*1.1,(r.z-.35)*1.9))*W; S+=flow(S*1.2/W+r.xyz*.7)*W*.20; pos=mix(S,H,e)+flow(H*2./W+r.zxy)*W*.10*sin(e*3.14159); glow*=mix(.42,1.,e*e); s*=mix(.8,1.,e); }
      // leaving: the picture opens into depth around the lens
      if(uLeave>0.){ float l=max(0.,uLeave-r.x*.18); vec3 o=vec3(normalize(H.xy-uCam.xy+vec2(.001))*(.10+.32*r.y),(r.z*1.5-1.05)*uSpread)*W*l*l*1.0; pos+=o+flow(pos*1.4/W)*W*.05*l; loose=max(loose,min(1.,l)); }
      // the finger: pushed out to a ring, lifted, swirling
      vec4 f=texture(uSim,uv); float op=f.x, oa=max(op,0.); vec2 n=f.zw/(length(f.zw)+1e-3); float ja=(r.x-.5)*1.1; n=mat2(cos(ja),sin(ja),-sin(ja),cos(ja))*n; float rl=length(f.zw);
      float push=max(0.,1.02-rl*.667); pos.xy+=n*uR*push*op*(.94+.42*r.y*r.y); pos.xy+=vec2(-n.y,n.x)*uR*oa*(.10+.10*sin(uT*1.1+r.z*6.283))*(.4+push); pos.z+=uR*oa*(.10+.75*r.w*r.w*r.w)*(1.+.25*sin(uT*1.7+r.x*6.283)); s*=1.-.30*oa; glow*=1.+.22*oa*(1.-smoothstep(1.2,1.5,rl));
      // the tap: a wave clears the frame, the sand waits around the edge, then flies home
      float b=blast(uv,r.y*.22); if(b>0.){ vec2 q=H.xy/(uSize*.5); float mx=max(max(abs(q.x),abs(q.y)),.02); q=q/mx; float an=.10*sin(uT*.6+r.x*6.283)+.16*(r.w-.5); q=mat2(cos(an),sin(an),-sin(an),cos(an))*q; q*=(1.05+.03*r.y+.42*r.z*r.z*r.z)*max(1.,1./max(abs(q.x),abs(q.y))); vec3 T=vec3(q*uSize*.5,(r.w-.35)*W*.35)+flow(vec3(q,r.x)*2.)*W*.015; pos=mix(pos,T,b); pos.z+=sin(b*3.14159)*W*(.05+.40*r.x*r.x); s*=1.-.25*b; glow*=1.+1.4*exp(-pow((b-.35)*5.,2.)); }
      if(uStreak!=0.&&m.g>.35&&r.w>.35&&texture(uMap,uv-vec2(.10+.07*r.y,0.)).g<.5){ float p1=fract(r.z*7.+uT*.16); pos.x-=uStreak*p1*sqrt(p1)*W*.62; pos.y+=uStreak*sin(p1*5.+uv.y*9.+uT*.5)*W*.018*p1; pos.z+=uStreak*p1*W*.10*(r.x-.3); trail=.15+p1; s*=mix(1.,smoothstep(1.,.35,p1)*.85,min(1.,abs(uStreak))); glow*=mix(1.,(1.-p1)*(1.-.55*p1),min(1.,abs(uStreak))); }
      pos+=flow(pos*3./W+r.xyz)*W*.0012; // it breathes
      vec4 mv=modelViewMatrix*vec4(pos,1.); float z=-mv.z; float nearK=smoothstep(.12,.75,z); if(z<.13||nearK*s<1e-6){ gl_Position=vec4(2.,2.,2.,1.); return; } s*=nearK*(1.+uMir*.55); 
      vec2 c=position.xy; float ro=r.x*6.283; float el=.78+.22*r.y; vec2 cc=vec2(c.x*el,c.y); cc=mat2(cos(ro),sin(ro),-sin(ro),cos(ro))*cc; if(uStreak!=0.){ float st=trail>0.? abs(uStreak)*(1.+3.*trail):0.; if(st>0.) cc=c; cc.x*=1.+st; cc.y*=1.-.12*min(st,3.); }
      float tw=.8+.2*sin(uT*(1.+3.*r.x)+r.y*40.); vec3 pc=pg*glow*(.80+.40*r.w); vec3 col=unTone(pc*min(1.,.80/max(.001,max(pc.r,max(pc.g,pc.b))))); // gain before the tone curve, so skin stays skin
      float lm=m.b*smoothstep(.12,.5,L)*tw; col*=mix(1.,mix(uLampLo,1.+uLamp,smoothstep(.72,.95,r.z)),lm); s*=1.+.35*lm*smoothstep(.72,.95,r.z); col*=mix(uFoot,1.,smoothstep(.0,.42,uv.y)); 
      float px=s*uPx/z; float sm=max(1.,.62/px); s*=sm; mv.xy+=cc*s; gl_Position=projectionMatrix*mv; vq=c; col*=uDim/sm*nearK;
      float gl=step(.982,r.z)*pow(.5+.5*sin(uT*.9+r.x*90.+(uCam.x-pos.x)*6.),24.); col+=(vec3(.42,.55,.85)*.5+col)*gl*.9*uDim*(.25+Lq)*(1.-m.g*.6);
      vc=col; vk=vec3(max(px*sm,.6),r.w,loose); }`,
    fragmentShader: `precision highp float; in vec3 vc; in vec2 vq; flat in vec3 vk; out vec4 o; uniform float uMir;
    void main(){ float r2=dot(vq,vq), r=sqrt(r2); float al=clamp((1.-r)*vk.x+.5,0.,1.); if(al<(uMir>.5? .5:.06)) discard; float nz=sqrt(max(0.,1.-r2)); float big=smoothstep(1.4,5.,vk.x); float sh=mix(1.04,.38+.66*nz+.34*max(0.,dot(vec3(vq,nz),vec3(-.42,.70,.57)))+.5*pow(max(0.,dot(vec3(vq,nz),vec3(-.27,.45,.85))),18.),big); o=vec4(vc*sh,al); }` }));
  grains.frustumCulled = false; grains.renderOrder = 1;
  const plate = new THREE.Mesh(P.carve ? new THREE.PlaneGeometry(w, h, 40, Math.round((40 * h) / w)) : new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, transparent: P.blend, vertexShader: `out vec2 v; uniform sampler2D uMap; uniform float uRelief,uCarve,uVol; uniform vec3 uEye; uniform vec2 uSize;
      void main(){ v=uv; vec3 p=position; if(uCarve>.5){ vec2 e=vec2(.008); float m=texture(uMap,uv).r*.4+.15*(texture(uMap,uv+e).r+texture(uMap,uv-e).r+texture(uMap,uv+vec2(e.x,-e.y)).r+texture(uMap,uv+vec2(-e.x,e.y)).r); p=uEye+(p-uEye)*(1.-(uRelief*m-.016)*uSize.x/uEye.z+uVol*(1.-m)); } gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`, // the print itself is carved along the same lines of sight, so it has depth when you lean and is untouched seen front on
    fragmentShader: `precision highp float; in vec2 v; out vec4 o; uniform sampler2D uPhoto,uSim; uniform float uExp,uUnder,uBuild,uLeave,uBloom,uDim; ${BLAST} ${PHOTO_GLSL}
    void main(){ float a=max(smoothstep(.12,.80,texture(uSim,v).x),smoothstep(.15,.75,blast(v,.08))); float live=1.-smoothstep(.0,.25,uLeave); a*=live;
      vec3 c=max(unTone(texture(uPhoto,v).rgb)-uBloom*unTone(textureLod(uPhoto,v,6.).rgb),0.); vec2 e=min(v,1.-v)*uSize/uSize.x; float un=uUnder*smoothstep(.55,1.,uBuild)*live*smoothstep(.0,.08,min(e.x,e.y)); vec3 u=un>0.? unTone(textureLod(uPhoto,v,3.).rgb)*un:vec3(0); ${P.blend ? 'float A=max(a,un/max(uUnder,.001)); if(A<.004) discard; o=vec4(mix(u,c,a)*uDim,A);' : 'if(max(a,un)<.004) discard; o=vec4(mix(u,c,a)*uDim,1.);'} }` }));
  plate.renderOrder = 0;
  const group = new THREE.Group(); group.position.set(...P.pos); group.rotation.y = P.rotY; group.add(plate, grains);
  const ray = new THREE.Raycaster(), nd = new THREE.Vector2(), loc = new THREE.Vector3(), dir = new THREE.Vector3(), inv = new THREE.Matrix4(), sz = new THREE.Vector2(); let pend = 0, idle = 99, first = true, lastS = -9, tb = 99;
  const spot = P.spot || [P.focus[0], P.focus[1]];
  const hit = (x, y, cam) => { nd.set(x, y); ray.setFromCamera(nd, cam); inv.copy(group.matrixWorld).invert(); loc.copy(ray.ray.origin).applyMatrix4(inv); dir.copy(ray.ray.direction).transformDirection(inv); const t = -loc.z / dir.z; if (!(t > 0)) return null; return [(loc.x + dir.x * t) / w + 0.5, (loc.y + dir.y * t) / h + 0.5]; };
  const api = {
    group, grains, plate, U, w, h, hit,
    set({ build = 1, leave = 0, volume, dim, streak }) { U.uBuild.value = build; U.uLeave.value = leave; if (volume !== undefined) U.uVol.value = volume; if (dim !== undefined) U.uDim.value = dim; if (streak !== undefined) U.uStreak.value = streak; const on = build > 0.001 && leave < 1.25 && (dim === undefined || dim > 0.002); group.visible = on; },
    // active 0..1: how much this panel listens; the finger wins over the wandering spot
    interact(f, cam, active = 1) {
      group.updateMatrixWorld(); cam.updateMatrixWorld(); inv.copy(group.matrixWorld).invert(); U.uCam.value.setFromMatrixPosition(cam.matrixWorld).applyMatrix4(inv); U.uT.value = f.t; U.uPx.value = (f.h * 0.5) * cam.projectionMatrix.elements[5];
      const q = f.ptr.on > 0.03 ? hit(f.ptr.sx, f.ptr.sy, cam) : null; const inside = q && q[0] > -0.03 && q[0] < 1.03 && q[1] > -0.03 && q[1] < 1.03; const ready = active * ctx.smooth(ctx.remap(U.uBuild.value, 0.72, 0.95)) * (1 - ctx.remap(U.uLeave.value, 0.0, 0.2));
      if (inside) { idle = 0; simU.p.value.set(q[0], q[1]); simU.amt.value = Math.min(1, f.ptr.on * 1.3) * ready; }
      else { idle += f.dt; const au = ctx.smooth(ctx.remap(idle, 2.2, 3.4)); const m = f.reduced ? 0 : 1; if (idle > 2.0) simU.p.value.set(spot[0] + m * P.drift[0] * (Math.sin(f.t * 0.43 + P.seed) + 0.25 * Math.sin(f.t * 0.97)), spot[1] + m * P.drift[1] * Math.sin(f.t * 0.61 + 1.3 + P.seed)); simU.amt.value = globalThis.PH_REST ? 0 : au * ready; }
      if (tb < 9) { tb += f.dt; U.uBlast.value.z = tb; U.uBlast.value.w = tb > 6 ? 0 : 1 - ctx.smooth(ctx.remap(U.uLeave.value, 0, 0.25)); }
      pend = Math.min(0.1, pend + f.dt); if (Math.abs(f.s - lastS) > 0.08) pend = 0.7; lastS = f.s; // after a jump the sand is already parted
    },
    tap(x, y, cam) { const q = hit(x, y, cam); if (!q || q[0] < -0.05 || q[0] > 1.05 || q[1] < -0.05 || q[1] > 1.05 || U.uLeave.value > 0.2 || U.uBuild.value < 0.6) return false; U.uBlast.value.set(q[0], q[1], 0, 1); tb = 0; return true; },
    step(r) {
      if (!group.visible) { pend = 0; return; } const old = r.getRenderTarget(), ac = r.autoClear; if (first) { r.setRenderTarget(A); r.clear(); r.setRenderTarget(B); r.clear(); first = false; }
      let n = Math.min(24, Math.ceil(pend / 0.03)); const dt = n ? pend / n : 0; for (; n > 0; n--) { simU.a.value = A.texture; simU.dt.value = dt; r.setRenderTarget(B); r.render(simScene, simCam); [A, B] = [B, A]; } pend = 0; U.uSim.value = A.texture; r.setRenderTarget(old); r.autoClear = ac;
    },
    // the wet floor sees a coarser sand: the first grains of the sequence, larger
    mirror(on, share = 0.3) { grains.geometry.instanceCount = on ? Math.floor(P.n * share) : P.n; U.uMir.value = on ? 1 : 0; U.uFocusOn.value = on ? 0 : 1; if (on) { api._n = U.uN.value.y; U.uN.value.y = Math.floor(P.n * share); } else if (api._n) U.uN.value.y = api._n; },
  };
  return api;
}
// loose sand hanging in the air, wrapped around the camera for ever
export function dust(ctx, { n = 2600, box = [14, 7, 22], color = [0.42, 0.55, 0.85], size = 0.012, gain = 0.6, wind = [0.12, 0.05, 0] } = {}) {
  const { THREE } = ctx; const U = { uC: { value: new THREE.Vector3() }, uT: { value: 0 }, uB: { value: new THREE.Vector3(...box) }, uCol: { value: new THREE.Vector3(...color) }, uS: { value: size }, uG: { value: gain }, uPx: { value: 400 }, uW: { value: new THREE.Vector3(...wind) } };
  const m = new THREE.Mesh(grainGeometry(THREE, n), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: `in vec4 a; out vec2 q; out vec3 c; uniform vec3 uC,uB,uCol,uW; uniform float uT,uS,uG,uPx; void main(){ vec3 p=vec3(a.x,fract(a.z*17.+a.y),a.y)*uB+uW*uT*(.5+a.w)+vec3(sin(uT*.4+a.z*40.),sin(uT*.3+a.w*40.),0.)*.12; vec3 d=mod(p-uC,uB)-uB*.5; vec3 w=uC+d; float f=1.-smoothstep(.32,.5,length(d/uB)); vec4 mv=viewMatrix*vec4(w,1.); float z=-mv.z; if(z<.1){ gl_Position=vec4(2.,2.,2.,1.); return; } float s=uS*(.4+1.3*a.z*a.z); float blur=abs(z-3.)*.0008*smoothstep(2.6,.4,z)*6.; float px=s*uPx/max(z,.05); float k=max(1.,1.0/px); float big=(s+blur)*k; mv.xy+=position.xy*big; q=position.xy; c=uCol*uG*f*(s*s)/((s+blur)*(s+blur))/(k*k)*smoothstep(.15,.6,z)*step(0.02,w.y)*(.3+a.w); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: 'precision highp float; in vec2 q; in vec3 c; out vec4 o; void main(){ float r=dot(q,q); if(r>1.) discard; o=vec4(c*smoothstep(1.,.35,r),1.); }' })); m.frustumCulled = false; m.renderOrder = 5;
  return { mesh: m, U, update(f, cam) { U.uC.value.copy(cam.position); U.uT.value = f.t; U.uPx.value = f.h * 0.5 * cam.projectionMatrix.elements[5]; } };
}
// put the camera square to a panel so that panel point (px,py from its centre) sits at ndc (nx,ny), at distance D; returns eye, no rotation needed
export function eyeAt(cam, D, px, py, nx, ny) { const hh = D * Math.tan((cam.fov * Math.PI) / 360); return [px - nx * hh * cam.aspect, py - ny * hh, D]; }
// eye position and yaw that hold a panel square in the frame: centre at ndc (nx,ny), width (or height) taking the given share
export function pose(cam, p, { wf, hf, nx = 0, ny = 0, near = 1 }) {
  const tn = Math.tan((cam.fov * Math.PI) / 360), D = (wf ? p.w / wf / (2 * tn * cam.aspect) : p.h / hf / (2 * tn)) * near, a = p.group.rotation.y, hw = D * tn * cam.aspect, hh = D * tn, c = p.group.position;
  return { x: c.x + Math.sin(a) * D - Math.cos(a) * nx * hw, y: c.y - ny * hh, z: c.z + Math.cos(a) * D + Math.sin(a) * nx * hw, r: a, D };
}
/* ---- the places around the photographs ---- */
// move the picture in the frame without turning the camera, like the shift on a view camera: uprights stay upright. x and y in ndc
export function shiftView(cam, x, y) { const v = cam.view || (cam.view = { enabled: true, fullWidth: 1, fullHeight: 1, offsetX: 0, offsetY: 0, width: 1, height: 1 }); v.enabled = true; v.fullWidth = v.width = cam.aspect; v.offsetX = -x * cam.aspect * 0.5; v.offsetY = y * 0.5; cam.updateProjectionMatrix(); }
// many small solids in one draw call; each carries its colour and a kind for the shader
export function solids(THREE) {
  const P = [], N = [], C = [], I = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), n3 = new THREE.Matrix3(), v = new THREE.Vector3();
  return {
    add(g, [x, y, z], [sx, sy, sz] = [1, 1, 1], [r, gr, b] = [0.5, 0.5, 0.5], kind = 0, rot = [0, 0, 0]) {
      m.compose(v.set(x, y, z).clone(), q.setFromEuler(e.set(...rot)), new THREE.Vector3(sx, sy, sz)); n3.getNormalMatrix(m); const p = g.attributes.position, n = g.attributes.normal, o = P.length / 3;
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m); P.push(v.x, v.y, v.z); v.fromBufferAttribute(n, i).applyMatrix3(n3).normalize(); N.push(v.x, v.y, v.z); C.push(r, gr, b, kind); }
      if (g.index) for (let i = 0; i < g.index.count; i++) I.push(o + g.index.getX(i)); else for (let i = 0; i < p.count; i++) I.push(o + i); return this;
    },
    build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('c', new THREE.Float32BufferAttribute(C, 4)); g.setIndex(I); return g; },
  };
}
// a crowd of leaves, blades or fronds in one draw call. Each: root and length, direction and width, [droop, light, phase, colour mix]
export function leafSet(THREE) {
  const A = [], B = [], C = []; return {
    add(x, y, z, len, dx, dy, dz, w, droop, light, phase, mix) { const d = Math.hypot(dx, dy, dz) || 1; A.push(x, y, z, len); B.push(dx / d, dy / d, dz / d, w); C.push(droop, light, phase, mix); }, get n() { return A.length / 4; },
    build(rnd) { // shuffled, so a prefix is a thinner version of the whole
      const n = A.length / 4, o = Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; }
      const t = (S) => { const a = new Float32Array(n * 4); o.forEach((k, i) => { for (let c = 0; c < 4; c++) a[i * 4 + c] = S[k * 4 + c]; }); return new THREE.InstancedBufferAttribute(a, 4); }; const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([-0.4, 0, 0, 0.4, 0, 0, -1, 0.34, 0, 1, 0.34, 0, -0.72, 0.7, 0, 0.72, 0.7, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6]); g.setAttribute('la', t(A)); g.setAttribute('lb', t(B)); g.setAttribute('lc', t(C)); g.instanceCount = n; g.full = n; return g;
    },
  };
}
// lit per vertex; `light` is GLSL that turns (vec3 p, vec3 N, vec4 lc) into the light arriving there: vec3 leafLight(...)
export function leafMaterial(THREE, { uniforms, light, low, high, fog, fogK = 0.016, wind = 1, side = 0.5 }) {
  return new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms, vertexShader: `in vec4 la,lb,lc; out vec3 vc; out float vx; uniform float uT,uPx; uniform vec4 uPt; ${light}
    void main(){ float t=position.y, L=la.w; vx=position.x; vec3 p=la.xyz; float ph=lc.z*6.283; vec3 d=lb.xyz; vec3 q=p+d*L*t; q.y-=lc.x*L*t*t; float ww=${wind.toFixed(2)}*L*t*t; q+=vec3(sin(uT*.9+p.x*.5+p.z*.4)+.35*sin(uT*2.3+ph),.3*sin(uT*1.7+ph),sin(uT*.7+p.x*.3+ph*.2))*.07*ww;
      vec3 aw=q-uPt.xyz; q+=normalize(aw+.001)*uPt.w*.55*exp(-dot(aw,aw)*.5)*t*min(1.,L*2.);
      vec3 T=normalize(d-vec3(0.,2.*lc.x*t,0.)), V=normalize(cameraPosition-q); vec3 s0=normalize(cross(T,normalize(vec3(sin(ph),1.2,cos(ph))))), s1=normalize(cross(T,V)+1e-4); s1*=sign(dot(s0,s1)+1e-4); vec3 S=normalize(mix(s0,s1,${side.toFixed(2)})); float z=max(.1,length(cameraPosition-q)); float w=max(lb.w,.5*z/uPx); q+=S*position.x*w*smoothstep(.2,.9,z);
      vec3 N=normalize(cross(S,T)); vec3 c=mix(vec3(${low}),vec3(${high}),lc.w)*(.55+.45*t)*leafLight(q,N,lc); c*=lb.w/w; vc=mix(c,vec3(${fog}),1.-exp(-z*${fogK.toFixed(4)})); gl_Position=projectionMatrix*viewMatrix*vec4(q,1.); }`,
    fragmentShader: 'precision highp float; in vec3 vc; in float vx; out vec4 o; void main(){ float a=abs(vx); o=vec4(vc*(.72+.42*smoothstep(.0,.35,a)-.30*a*a+.35*smoothstep(.10,.02,a)),1.); }' });
}
// lamps that really light things: positions and strength in uLmp
export const lampsGLSL = (n, col = '1.,.83,.60') => `uniform vec4 uLmp[${n}];
vec3 lampsOn(vec3 p,vec3 N,float wrap){ float s=0.; for(int i=0;i<${n};i++){ vec3 d=uLmp[i].xyz-p; float q=dot(d,d); s+=uLmp[i].w*max(0.,(dot(N,d)*inversesqrt(q)+wrap)/(1.+wrap))/(1.+q*.22+q*q*.0035); } return vec3(${col})*s; }`;
// a palm: trunk goes to the solids, fronds to the leaves
export function palm(THREE, S, Lf, rnd, x, z, h0, h, R, fronds = 24, per = 30, w = 0.035, skip = null) {
  const ring = new THREE.CylinderGeometry(0.86, 1.05, 1, 9, 1, true), n = 13; for (let i = 0; i < n; i++) { const y = h0 + ((i + 0.5) / n) * (h - h0); S.add(ring, [x + Math.sin(i * 0.4) * 0.05, y, z], [0.2 + 0.05 * rnd(), ((h - h0) / n) * 1.12, 0.2 + 0.05 * rnd()], [0.2, 0.15, 0.1], 3, [0.1 * (rnd() - 0.5), i, 0.1 * (rnd() - 0.5)]); }
  for (let i = 0; i < fronds; i++) {
    const a = i * 2.39996 + rnd() * 0.3, up = 1.25 - (1.75 * i) / fronds + 0.2 * rnd(), len = R * (0.75 + 0.35 * rnd()), dr = 0.45 + 0.35 * rnd(), ca = Math.cos(a), sa = Math.sin(a), cu = Math.cos(up), su = Math.sin(up); const at = (t) => [x + ca * cu * len * t, h + su * len * t - dr * len * t * t, z + sa * cu * len * t];
    for (let k = 0; k < 4; k++) { const p = at(k / 4), q = at((k + 1.05) / 4); Lf.add(p[0], p[1], p[2], Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]), q[0] - p[0], q[1] - p[1], q[2] - p[2], 0.028 * (1 - k * 0.2), 0, 0.8, rnd(), 0.7); }
    for (let k = 0; k < per; k++) { const t = 0.12 + (0.88 * (k + rnd() * 0.6)) / per, p = at(t), q = at(t + 0.03), tx = q[0] - p[0], ty = q[1] - p[1], tz = q[2] - p[2], tl = Math.hypot(tx, ty, tz), sd = k % 2 ? 1 : -1, l = R * (0.10 + 0.24 * Math.sin(Math.min(1, t * 1.15) * 3.0)); if (skip && (skip(...p) || skip(p[0] + tx / tl * l * 0.6 - sa * sd * 0.6 * l, p[1] - 0.2 * l, p[2] + ca * sd * 0.6 * l))) continue; Lf.add(p[0], p[1], p[2], l, (tx / tl) * 0.75 - sa * sd * 0.8, (ty / tl) * 0.75 + 0.25 - 0.3 * rnd(), (tz / tl) * 0.75 + ca * sd * 0.8, w, 0.25 + 0.5 * rnd(), 0.7 + 0.5 * rnd(), rnd(), rnd()); }
  }
}
// a bush: broad leaves over a round body, darker inside
export function bush(Lf, rnd, x, y, z, r, n, len = 0.42, w = 0.1) { for (let i = 0; i < n; i++) { const a = rnd() * 6.283, c = rnd() * 1.7 - 0.7, s = Math.sqrt(Math.max(0, 1 - c * c)), k = 0.45 + 0.55 * Math.sqrt(rnd()), dx = Math.cos(a) * s, dz = Math.sin(a) * s; Lf.add(x + dx * r * k, y + c * r * k * 0.95, z + dz * r * k, len * (0.6 + 0.7 * rnd()), dx + (rnd() - 0.5) * 1.3, c * 0.6 + 0.25 + (rnd() - 0.5), dz + (rnd() - 0.5) * 1.3, w * (0.7 + 0.6 * rnd()), 0.35 + 0.3 * rnd(), 0.25 + 0.95 * k * k, rnd(), rnd()); } }
