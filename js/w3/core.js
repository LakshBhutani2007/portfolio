// w3: the real-time world. One WebGL renderer draws every chapter's scene; scroll flies the camera.
// A scene is a module: export default { id, async create(ctx) -> inst }.  See CONTRACT.md.
// This file owns: the renderer, HDR targets, bloom, tone mapping, the scene-to-scene grain dissolve,
// planar reflections, adaptive quality, compiling ahead, eviction, the shared life layer, and talking to the page.
//
// How it stays fast on a phone
// - The canvas keeps one size. Scenes are drawn into a sub-rectangle of a fixed HDR target (viewport scaling), so quality
//   can move in small steps at any moment and nothing is ever reallocated or flashes.
// - Each scene on screen owns one of two slots. A slot keeps its last picture, so when a chapter is not ready
//   the last frame is held, dimmed, under drifting grain, and the new scene dissolves out of it.
// - inst.cutOut / inst.cutIn: [x, y] in uv, where the dissolve opens in the picture we leave and in the one we enter (the light they share).
// - inst.soft(s): optional 0..1, a scene's own hint that it can do with fewer pixels at s. inst.life: [breath, surge] in metres.
// - A scene only becomes `ready` after every program is compiled (in parallel, off thread where the browser can), every texture is
//   uploaded and every object has been drawn once into tiny targets of the real formats. That work is a queue of small jobs
//   the page runs when the scroll is still. The very first scene skips the queue.
// - Mirrors are drawn at most every second frame on touch devices. The floor keeps the matrix the mirror was drawn with, so it stays registered.
import * as THREE from 'three';

export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const remap = (v, a, b) => clamp((v - a) / (b - a || 1e-9));
export const smooth = (t) => t * t * (3 - 2 * t);
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

const FSV = 'out vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }';
const pass = (frag, uniforms, extra = {}) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: FSV, fragmentShader: `precision highp float; in vec2 v; out vec4 o;\n${frag}`, uniforms, depthTest: false, depthWrite: false, ...extra });
const HASH = 'float h1(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }';
// Value noise with its lattice baked into a 256 tile: one bilinear fetch instead of four hashes, same field, same curve.
// Every ShaderMaterial made through ctx.THREE that contains this chunk gets the uniform by itself.
export const GLSL_NOISE = `
uniform highp sampler2D uNz;
${HASH}
float n2(vec2 p){ vec2 i=floor(p),f=p-i; f=f*f*(3.-2.*f); return textureLod(uNz,(i+f+.5)*.00390625,0.).r; }
float fbm2(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*n2(p); p=p*2.03+17.1; a*=.5; } return s; }`;

// canvas: device pixels per css pixel of the canvas; start and min: the same for the 3D inside it; px: cap on 3D pixels at the start;
// cpx: cap on the canvas itself (a 4K laptop gains nothing from compositing more pixels than the 3D ever has); top: how far a fast GPU may climb
const BUDGET = { phone: { canvas: 2, start: 1.6, min: 0.95, px: 1.0e6, top: 1.25 }, pad: { canvas: 1.6, start: 1.35, min: 0.8, px: 1.9e6, top: 1.25 }, desk: { canvas: 1.6, start: 1.6, min: 0.75, px: 5e6, cpx: 6e6, top: 1 } };
const TIERS = [0.5, 0.64, 0.8, 1];
// How strong the graphics chip of an Android phone or tablet is: 0 weak, 1 middle, 2 strong. It only picks how many pixels the first second is drawn
// with (and how fine the sand needs to be for that many pixels); from there the measured frame time decides. Nothing is ever switched off.
export function grade(gpu = '', mem = 8, cores = 8) {
  const n = (re) => +((gpu.match(re) || [])[1] || 0), A = n(/Adreno\D*(\d{3})/i), M = n(/Mali-G(\d+)/i), mc = n(/\bMC(\d+)/i); let g = mem <= 4 || cores <= 4 ? 0 : 1; // no name given: the memory is the best hint there is
  if (A) g = A < 530 || (A >= 600 && A < 615) || A === 702 ? 0 : A < 643 || A === 710 ? 1 : 2;
  else if (/Immortalis/i.test(gpu)) g = 2; else if (M) g = M < 57 || (M === 57 && mc < 3) ? (M === 57 && mc === 0 && mem > 4 ? 1 : 0) : M === 77 || M === 78 || (M >= 710 && M < 1000) ? 2 : 1;
  else if (/Mali-T|Mali-4|PowerVR.*(GE|BXE|BXM)|SwiftShader|llvmpipe/i.test(gpu)) g = 0; else if (/Xclipse/i.test(gpu)) g = n(/Xclipse\D*(\d+)/i) >= 900 ? 2 : 1; else if (/PowerVR.*DXT/i.test(gpu)) g = 2;
  return mem <= 2 ? 0 : mem <= 4 ? Math.min(g, 1) : g;
}
const GRADES = [{ canvas: 1.5, start: 1.12, min: 0.8 }, { canvas: 1.8, start: 1.36, min: 0.9 }, {}];
// how far the hand-held camera breathes in each world, in metres, and how hard scroll speed may push it forward
// How one chapter becomes the next. Never a plain dissolve where the two places can share something real:
//   portal  the picture we leave has a true opening (inst.portal: middle o, axes u v, n towards us, hx hy r, depth, gate) and we go through it
//   light   both places have a light (inst.glowOut, inst.glowIn: p or direction d, radius, colour). One grows into the lens and shrinks into the other
//   veil    something passes close to the lens: a cloud layer, a gust of sand. The light of the next place already shines through it
// Any other pair (a jump from the menu, a chapter that was late) opens as an iris of grains.
const CUTS = {
  'dunes>ph-intro': { veil: [0.20, 0.135, 0.085], flow: [2.4, 0.15], size: [1.0, 4.2], lean: 0.30, sand: 1, glow: 1.5 },
  'planes>blocks': { veil: [0.20, 0.27, 0.30], flow: [0.05, 0.3], size: [2.1, 2.1], lean: 0, sand: 0, glow: 1.1 },
  'rods>colonnade': { light: 0.115, match: 0.225 }, 'stairs>numerals': { light: 0.085, match: 0.20 }, 'numerals>ph-field': { light: 0.05 }, 'ph-field>ph-now': { light: 0.10, match: 0.13 },
  'blocks>stairs': { light: 0.10, tint: [1.0, 0.66, 0.28], match: 0.12 }, 'ph-now>pond': { light: 0.03, match: 0.11 }, 'pond>ph-off': { light: 0.03, match: 0.13 },
  'ph-hello>dawn': { veil: [0.17, 0.115, 0.085], flow: [2.0, 0.1], size: [1.0, 3.6], lean: 0.34, sand: 1, glow: 1.2 },
};
const LIFE = { dunes: [0.05, 0.3], dawn: [0.05, 0.3], rods: [0.022, 0.12], colonnade: [0.03, 0.2], blocks: [0.035, 0.18], stairs: [0.02, 0.05], numerals: [0.16, 1.0], pond: [0.012, 0.05], 'ph-intro': [0.03, 0.12], 'ph-field': [0.022, 0.1], 'ph-now': [0.022, 0.1], 'ph-off': [0.022, 0.1] };
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _eyeP = new THREE.Vector3();

// Pictures are decoded off the main thread, already the right way up, so uploading one is a plain copy. Handing WebGL an <img> makes the
// browser decode it a second time, on the main thread, in the middle of whatever the finger is doing. raw: the scene reads the pixels itself.
const BITMAP = typeof createImageBitmap === 'function' && !(/^((?!chrome|android).)*safari/i.test(navigator.userAgent) && +((navigator.userAgent.match(/Version\/(\d+)/) || [])[1] || 17) < 17);
function load(tl, href, raw, ok, _, no) {
  const plain = () => tl.load(href, ok, undefined, no); if (raw || !BITMAP) return plain();
  fetch(href).then((r) => { if (!r.ok) throw r.status; return r.blob(); }).then((b) => createImageBitmap(b, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))
    .then((m) => { const t = new THREE.Texture(m); t.flipY = false; t.addEventListener('dispose', () => m.close()); // closing twice is allowed
     return t; }).then(ok, plain);
}

export class World {
  constructor(canvas, { phone = false, pad = false, reduced = false, maxDpr, fixed } = {}) {
    this.canvas = canvas; this.phone = phone; this.pad = pad && !phone; this.touch = this.phone || this.pad; this.reduced = reduced;
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    r.autoClear = true; r.setClearColor(0x000000, 1); r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping; r.info.autoReset = false;
    // pow() of a negative number is undefined: desktop drivers read pow(x,2.) as x*x, some phone drivers go through a logarithm and write NaN, which shows as black
    // specks and spreads through the glow. abs() is free on every GPU and changes no legal result. A macro never expands inside itself, so nested calls are fine.
    { const gl = r.getContext(), src = gl.shaderSource.bind(gl); gl.shaderSource = (s, t) => src(s, t.replace(/^(#version[^\n]*\n)/, '$1#define pow(a,b) pow(abs(a),b)\n')); }
    const bot = typeof navigator !== 'undefined' && navigator.webdriver; r.debug.checkShaderErrors = !!bot || /[?&]debug/.test(location.search); // asking for logs stalls the driver
    this.fixed = fixed ?? (!!maxDpr || !!bot); // screenshots and the lab: full quality, no adaptation
    const B = this.budget = { ...(this.phone ? BUDGET.phone : this.pad ? BUDGET.pad : BUDGET.desk) }; this.grade = 2; if (this.touch && !this.fixed && /Android/i.test(navigator.userAgent)) { let n = ''; try { const g = r.getContext(), x = g.getExtension('WEBGL_debug_renderer_info'); n = String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER)); } catch (e) { /* hidden by the browser */ } this.grade = grade(n, navigator.deviceMemory || 4, navigator.hardwareConcurrency || 8); const G = GRADES[this.grade]; for (const k in G) B[k] = Math.min(B[k], G[k]); }
    if (maxDpr) B.canvas = B.start = maxDpr;
    this.w = 1; this.h = 1; this.q = 1; this.qr = 1; this.al = 1; this.start = 1; this.frame = 0; this.every = 1; this.phase = 0; this.jump = true; this.warming = false; this.mg = 1; this.lens = 1; // under 1: a wider lens, while the eye opens on to the place (page.js)
   
    this.insts = new Map(); this.defs = new Map(); this.creating = new Map(); this.jobs = []; this.selfPump = true;
    this.ptr = { x: 0, y: 0, sx: 0, sy: 0, on: 0, down: false, vx: 0, vy: 0, has: false, touch: false };
    this.ghost = { on: 0, x: 0, y: 0 }; this.tilt = { x: 0, y: 0 }; this.L = { x: 0, xv: 0, r: 0, rv: 0, tx: 0, ty: 0, rest: 0 };
    this.t = 0; this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.qs = new THREE.Scene(); this.qs.add(this.quad); this.qc = new THREE.Camera();
    const T = () => ({ value: null }), V2 = () => ({ value: new THREE.Vector2(1, 1) }), V4 = () => ({ value: new THREE.Vector4(1, 1, 1, 1) });
    // S: xy how much of the source holds the picture, zw the last safe texel centre
    this.mDown = pass(`uniform sampler2D a; uniform vec2 px; uniform vec4 S; uniform float first; vec3 s(vec2 o){ vec3 c=texture(a,min(v*S.xy+o*px,S.zw)).rgb; return first>.5? c/(1.+max(c.r,max(c.g,c.b))*.12):c; } void main(){ vec3 c=s(vec2(0))*4.+s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)); c/=8.; if(first>.5){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.0,1.,l*1.2); } o=vec4(max(c,0.),1.); }`, { a: T(), px: V2(), S: V4(), first: { value: 0 } });
    this.mUp = pass(`uniform sampler2D a; uniform vec2 px; uniform float g; void main(){ vec3 c=vec3(0); c+=texture(a,v+vec2(-2,0)*px).rgb+texture(a,v+vec2(2,0)*px).rgb+texture(a,v+vec2(0,2)*px).rgb+texture(a,v+vec2(0,-2)*px).rgb; c+=2.*(texture(a,v+vec2(-1,1)*px).rgb+texture(a,v+vec2(1,1)*px).rgb+texture(a,v+vec2(-1,-1)*px).rgb+texture(a,v+vec2(1,-1)*px).rgb); o=vec4(c/12.*g,1.); }`, { a: T(), px: V2(), g: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });
    this.uNz = { value: null };
    this.mOut = pass(`${GLSL_NOISE}
uniform sampler2D A,B,bA,bB; uniform float k,ea,eb,sa,sb,t,pr,al,vg,ca,hd; uniform vec2 R,fo; uniform vec4 SA,SB,ph,lk,vl,vs,vc; uniform vec3 lc,pz; uniform vec2 LA,LB; uniform float md; uniform mat3 p1,p2;
float hole(mat3 M){ vec3 h=M*vec3(v*2.-1.,1.); if(h.z>=-1e-5) return 9.; vec2 q=abs(h.xy/h.z)-ph.xy+ph.z; return length(max(q,0.))+min(max(q.x,q.y),0.)-ph.z; } // metres from the rim of a hole that lies in the picture we leave
vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
vec3 one(sampler2D s,sampler2D b,float e,float st,vec4 S,vec2 p){ vec2 d=(p-.5)*ca; vec3 c=vec3(texture(s,clamp((p+d)*S.xy,vec2(0),S.zw)).r,texture(s,min(p*S.xy,S.zw)).g,texture(s,clamp((p-d)*S.xy,vec2(0),S.zw)).b)+texture(b,p).rgb*st; return aces(max(c,0.)*e); }
vec2 fold(vec2 p){ return clamp(1.-abs(1.-abs(p)),.001,.999); }
float off(vec2 p){ vec2 e=max(abs(p-.5)-.5,0.); return smoothstep(.13,.0,max(e.x,e.y)); } // what lies beyond the frame sinks into the dark
float puff(vec2 p){ return n2(p)*.5+n2(p*2.1+3.7)*.27+n2(p*4.3+9.1)*.15+n2(p*8.9+5.3)*.08; }
void main(){ vec2 fc=gl_FragCoord.xy; vec2 q=(v-.5)*vec2(R.x/R.y,1.); vec3 c;
  if(k<=.0005) c=one(A,bA,ea,sa,SA,v); else if(k>=.9995) c=one(B,bB,eb,sb,SB,v); else if(ph.w>.5){
    // a real opening: the next chapter stands at the far end of it and is seen through it, cut off by both of its rims
    float d=hole(p2); if(ph.w<1.5) d=max(d,hole(p1)); float aa=max(fwidth(d),1e-4), g=h1(floor(fc/(1.7*pr))); float m=smoothstep(aa,-aa,d)*smoothstep(-.10,.10,pz.x*1.6-.2-g*.25-n2(v*vec2(R.x/R.y,1.)*9.)*1.);
    vec3 a=vec3(0),b=vec3(0); if(m<.999) a=one(A,bA,ea,sa,SA,v)*(1.-.72*hd); if(m>.001) b=one(B,bB,eb,sb,SB,clamp(.5+(v-.5)*(1.-.16*pz.y),.001,.999)); c=mix(a,b,m); c+=lc*exp(-abs(d)*pz.z)*.16*pz.y*pz.x; }
  else if(md>2.5){
    // weather between the lens and the world: three sheets at different depths come at us and past us
    float kk=k+(v.x-.5)*vl.z*(1.-abs(2.*k-1.)); vec2 y=(v-fo)*vec2(R.x/R.y,1.); float s=0., w=0., lit=0.; for(int i=0;i<3;i++){ float f=float(i), z=fract(k*1.25+f/3.), a=sin(3.14159*z); a*=a; float n=puff(y*vs.xy*mix(1.7,.42,z)+vl.xy*(t*.035+k*(1.+f*.35))+f*17.3); s+=n*a; w+=a; lit+=n*a*(1.-z*.5); } s/=w; lit/=w; lit=smoothstep(.16,.52,lit); s=smoothstep(.27,.73,s);
    float E=smoothstep(.02,.46,kk)*(1.-smoothstep(.54,.98,kk)); float D=smoothstep(1.-E*1.55,1.55-E*1.55,s); float sw=smoothstep(.43,.57,kk);
    vec3 a=vec3(0),b=vec3(0); if(sw<.999) a=one(A,bA,ea,sa,SA,.5+(v-.5)*(1.-.22*k))*(1.-.72*hd); if(sw>.001) b=one(B,bB,eb,sb,SB,fold(.5+(v-.5)*(1.+.16*(1.-k)*(1.-k))));
    vec3 g=mix(texture(bA,.5+(v-.5)*.8).rgb*ea,texture(bB,.5+(v-.5)*.8).rgb*eb,smoothstep(.2,.75,kk)); g=g/(1.+dot(g,vec3(.33))*1.6); vec3 cl=vc.rgb*(.10+1.15*lit*lit)+g*vc.w*(.22+.95*lit);
    if(vs.z>.5){ float bn=n2(y*vec2(1.6,2.6)+vec2(k*7.,t*.1))*16.; float st=n2(vec2(y.x*3.+k*34.+t*1.7,y.y*95.+bn)), s2=n2(vec2(y.x*9.+k*60.+t*3.,y.y*330.+bn*3.)); cl*=.80+.40*st; cl+=vec3(1.,.80,.56)*smoothstep(.80,1.,s2)*(.10+.5*dot(g,vec3(.4))); }
    c=mix(mix(a,b,sw),cl,D); }
  else if(md>1.2&&md<1.5){
    // one light, seen by two cameras that hold it in the same place at the same size: only what is around it changes, from the light outwards
    vec2 y=(v-fo)*vec2(R.x/R.y,1.); float d=length(y), m=smoothstep(0.,1.,(k*1.9-.70-d*.34)/.34); vec3 a=vec3(0),b=vec3(0); if(m<.999) a=one(A,bA,ea,sa,SA,v)*(1.-.72*hd); if(m>.001) b=one(B,bB,eb,sb,SB,v);
    c=mix(a,b,m); float r=lk.x, sp=.86+.28*n2(y/max(d,1e-3)*2.6+t*.10), rim=smoothstep(r*1.05,r*.90,d), sf=.90+.14*n2(y/r*2.2+3.)+.08*n2(y/r*5.5+9.);
    vec3 L=lc*(lk.y*rim*(1.15+.35*(1.-d*d/(r*r)))*sf*1.35+lk.z*((.52*exp(-pow(max(0.,d-r*.8*lk.w),2.)/(1.1*r*r))+.17*exp(-max(0.,d-r*lk.w)*4.2)+.03*exp(-d*1.6))*sp)); c=1.-(1.-min(c,1.))*exp(-L*1.2); }
  else if(md>1.5){
    // the same light, twice: both pictures are laid so that it stands in one spot (fo), and while it fills the lens the place around it changes
    vec2 y=(v-fo)*vec2(R.x/R.y,1.); float d=length(y), m=smoothstep(0.,1.,(k*1.55-.36-d*.40)/.36); vec3 a=vec3(0),b=vec3(0); if(m<.999) { vec2 w=LA+(v-fo)*(1.-.22*k); a=one(A,bA,ea,sa,SA,fold(w))*off(w)*(1.-.72*hd); } if(m>.001){ vec2 w=LB+(v-fo)*(1.+.20*(1.-k)*(1.-k)); b=one(B,bB,eb,sb,SB,fold(w))*off(w); }
    c=mix(a,b,m); float sp=.86+.28*n2(y/max(d,1e-3)*2.6+t*.10); vec3 L=lc*(lk.y*smoothstep(lk.x*1.08,lk.x*.80,d)*1.5+lk.z*(1.05*exp(-d*d/(4.0*lk.x*lk.x+1e-5))+(.42*exp(-d*4.6)+.055*exp(-d*1.6))*sp)); c=1.-(1.-min(c,1.))*exp(-L*1.25); }

  else {
    // an iris of flying grains opens on the light both scenes share (fo); inside it the next scene is already clean, outside the last one still is
    vec2 ar=vec2(R.x/R.y,1.), z=v-fo, y=z*ar; float rr=length(y)/length(max(fo,1.-fo)*ar); float g=h1(floor(fc/(1.7*pr))), l=n2(y*5.+t*.05);
    float th=g*g*.15+l*.24+rr*.74, e=k*1.33-.09, m=smoothstep(th-.055,th+.055,e), edge=(1.-smoothstep(0.,.10,abs(e-th)))*step(.55,g)*.7;
    float lens=exp(-pow((e-.20-rr*.74)*7.,2.))*.05; // both pictures keep growing towards the lens, and bend a little at the rim
    vec3 a=vec3(0),b=vec3(0); if(m<.999) a=one(A,bA,ea,sa,SA,fo+z*(1.-.26*k-lens))*(1.-.72*hd); if(m>.001){ vec2 w=1.-abs(1.-abs(fo+z*(1.+.22*(1.-k)*(1.-k)+lens))); b=one(B,bB,eb,sb,SB,clamp(w,.001,.999)); } // seen from a little further back the next picture is too small for the frame: past its edge it folds back, never smears
    c=mix(a,b,m); c+=edge*(c*1.1+vec3(.040,.036,.031)); }
  c=pow(c,vec3(1./2.2));
  // a held frame: dimmed, with sand drifting over it, until the next chapter is ready
  if(hd>.004){ float w=1.-k; if(k<=.0005) c*=1.-.45*hd; vec2 s=fc/(2.1*pr)+vec2(t*9.+sin(t*.7+q.y*4.)*3.,-t*5.); float n=n2(q*vec2(3.,5.)+vec2(-t*.22,t*.1)), g=h1(floor(s)); vec2 f=fract(s)-.5; c+=vec3(.95,.86,.74)*smoothstep(.965,1.,g+.03*n)*smoothstep(.5,.15,length(f))*(.10+.55*n*n)*hd*w; }
  c*=1.-dot(v-.5,v-.5)*vg; c+=(h1(fc+fract(t)*61.)-.5)*.022; o=vec4(max(c,0.)*al,1.); }`,
    { A: T(), B: T(), bA: T(), bB: T(), uNz: this.uNz, SA: V4(), SB: V4(), k: { value: 0 }, ea: { value: 1 }, eb: { value: 1 }, sa: { value: 0 }, sb: { value: 0 }, t: { value: 0 }, pr: { value: 1 }, al: { value: 1 }, hd: { value: 0 }, vg: { value: 0.45 }, ca: { value: 0.0015 }, R: V2(), md: { value: 0 }, lk: V4(), vl: V4(), vs: V4(), vc: V4(), lc: { value: new THREE.Vector3(1, 0.7, 0.4) }, pz: { value: new THREE.Vector3() }, LA: V2(), LB: V2(), ph: { value: new THREE.Vector4() }, p1: { value: new THREE.Matrix3() }, p2: { value: new THREE.Matrix3() }, fo: { value: new THREE.Vector2(0.5, 0.58) } });
    this.mNz = pass(`${HASH} void main(){ o=vec4(vec3(h1(floor(gl_FragCoord.xy))),1.); }`, {});
    this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.black.needsUpdate = true;
    this._targets(); this._adaptInit();
  }

  /* ---- targets ---- */
  _targets() {
    const r = this.r, gl = r.getContext();
    // touch: 32 bit float colour (R11F G11F B10F), half the memory and half the bandwidth of RGBA16F. Nothing in the scenes reads target alpha.
    const ms = (f) => { const a = gl.getInternalformatParameter(gl.RENDERBUFFER, f, gl.SAMPLES); return (a && a.length && a[0]) || 0; }; // a few older phone chips can draw into float colour but not with four samples
    this.fmt = {}; if (this.touch) { const t = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R11F_G11F_B10F, 4, 4); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, null); gl.deleteFramebuffer(f); gl.deleteTexture(t); r.resetState(); if (ok && ms(gl.R11F_G11F_B10F) >= Math.min(4, ms(gl.RGBA16F))) this.fmt = { format: THREE.RGBFormat, internalFormat: 'R11F_G11F_B10F' }; }
    this.ms = Math.min(4, ms(this.fmt.format ? gl.R11F_G11F_B10F : gl.RGBA16F));
    // tile memory: tell the driver it never has to write multisampled colour or depth back to main memory
    if (!gl._w3) { gl._w3 = true; const blit = gl.blitFramebuffer.bind(gl), D = [gl.DEPTH_ATTACHMENT], C = [gl.COLOR_ATTACHMENT0]; gl.blitFramebuffer = (...a) => { const m = this._ms; if (m) gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, D); blit(...a); if (m) gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, C); }; }
    this.slots = [this._slot(0), this._slot(1)]; this.last = null; this.wait = false; this.ramp = 1; this.lag = 0; this.hd = 0; this.lead = null;
    this.f16 = { format: THREE.RGBAFormat, internalFormat: null }; // mirrors need mipmaps, and only RGBA16F is sure to build them on the GPU
    this.warmRT = [this._rt(8, 8, { depthBuffer: true, samples: this.ms }), this._rt(8, 8, { depthBuffer: true, ...this.f16 })];
    const nz = this.nz = new THREE.WebGLRenderTarget(256, 256, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, colorSpace: THREE.NoColorSpace, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, depthBuffer: false, generateMipmaps: false }); this._blit(this.mNz, nz); r.setRenderTarget(null); this.uNz.value = nz.texture;
  }
  _rt(w, h, o = {}) { return new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, colorSpace: THREE.LinearSRGBColorSpace, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, resolveDepthBuffer: false, ...this.fmt, ...o }); }
  _slot(n) { return { n, id: null, main: this._rt(4, 4, { depthBuffer: true, samples: this.ms }), mips: Array.from({ length: 7 }, () => this._rt(2, 2)), S: new THREE.Vector4(1, 1, 1, 1), ex: 1, bl: 0 }; }
  resize(cw, ch) { this._want = [cw, ch]; if (!this.frame) this._size(); } // applied at the next drawn frame, so a cleared canvas is never shown
  _size() {
    const g = this._want; this._want = null; const [cw, ch] = g || [this.cw, this.ch], B = this.budget; const cd = Math.min(devicePixelRatio || 1, B.canvas, this.fixed || !B.cpx ? 9 : Math.sqrt(B.cpx / (cw * ch))), w = Math.max(2, Math.round(cw * cd)), h = Math.max(2, Math.round(ch * cd));
    this.cw = cw; this.ch = ch; this.dpr = cd; const s0 = Math.min(1, B.start / cd, Math.sqrt(B.px / (w * h))); if (w === this.w && h === this.h) return;
    const k = this.q / this.start; this.start = this.fixed ? 1 : s0; this.min = Math.min(this.start, B.min / cd); this.q = this.qr = clamp(this.start * (this.w > 1 ? k : 1), this.min, 1); this.top = Math.min(1, this.start * B.top);
    this.w = w; this.h = h; this.r.setPixelRatio(1); this.r.setSize(w, h, false); this.mw = w * this.start; this.mh = h * this.start; this._alloc();
    this.mOut.uniforms.R.value.set(w, h); this.mOut.uniforms.pr.value = cd;
  }
  _tier() { const q = this.touch && this.grade === 2 && this.q > this.start * 0.8 ? Math.max(this.q, this.top) : this.q; for (const t of TIERS) if (t >= q - 1e-3) return t; return 1; } // a strong phone takes its largest targets at once, never under the finger
  _alloc() {
    this.al = this.fixed ? 1 : this._tier(); const W = Math.ceil(this.w * this.al), H = Math.ceil(this.h * this.al); this.last = null;
    // the glow keeps one size on every screen: five octaves down from half a css pixel grid, whatever the density
    const mw = this.w * this.start, x = clamp(Math.round(Math.log2(mw / (this.cw || mw))), 0, 2); this.oct = 5 + x; this.fin = x;
    for (const s of this.slots) { s.id = null; s.main.setSize(W, H); let a = Math.round(mw), b = Math.round(this.h * this.start); s.mips.forEach((m, i) => { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); if (i < this.oct) m.setSize(a, b); }); }
    if (this.frame > 2) this.job(() => this._touch()); // the memory for the second picture is taken in a quiet moment, not on the first frame of the first dissolve
  }
  _touch() { for (const s of this.slots) { this.r.initRenderTarget(s.main); s.mips.forEach((m, i) => { if (i < this.oct) this.r.initRenderTarget(m); }); } }

  /* ---- what a scene is given ---- */
  define(def) { this.defs.set(def.id, def); }
  // THREE as a scene sees it: everything that owns GPU memory is remembered by the scene that made it, and noise finds its tile
  ctx(own = []) {
    const self = this; const tl = new THREE.TextureLoader(), T3 = { ...THREE };
    for (const k of Object.keys(THREE)) { const C = THREE[k]; if (typeof C !== 'function' || !/(Geometry|Material|Texture|RenderTarget|InstancedMesh)$/.test(k)) continue;
      T3[k] = class extends C { constructor(...a) { super(...a); own.push(this); if (this.isShaderMaterial && !this.uniforms.uNz && (this.vertexShader + this.fragmentShader).includes('sampler2D uNz')) this.uniforms.uNz = self.uNz; } }; }
    return {
      THREE: T3, renderer: this.r, rest: () => this.rest(), phone: this.phone, pad: this.pad, lean: this.grade === 0, reduced: this.reduced, base: this.base || './',
      tex: (url, { srgb = false, repeat = false, mip = true, aniso = 4, raw = false } = {}) => new Promise((ok, no) => load(tl, new URL(url, new URL(self.base || './', location.href)).href, raw, async (t) => { t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = mip; if (!mip) t.minFilter = THREE.LinearFilter; t.anisotropy = Math.min(aniso, self.r.capabilities.getMaxAnisotropy()); t.needsUpdate = true; own.push(t); try { if (t.image.decode) await t.image.decode(); } catch (e) { /* decodes on upload */ } ok(t); }, undefined, no)),
      reflector: (o) => { const m = new Reflector(self, o); own.push(m); return m; }, noise: GLSL_NOISE, clamp, remap, smooth, lerp, damp,
    };
  }

  /* ---- life cycle of a scene ---- */
  // fast: the first screen. It shows as soon as its programs exist and does not queue behind anything.
  async ensure(id, { fast = false } = {}) {
    if (this.insts.has(id)) return this.insts.get(id);
    if (this.creating.has(id)) return this.creating.get(id);
    const def = this.defs.get(id); if (!def) return null; const own = [], gen = this.gen || 0;
    const p = (async () => {
      const inst = await def.create(this.ctx(own)); inst.id = id; inst.own = own; if (!this.w || this._want) this._size(); this._fit(inst, this.w, this.h); inst.update(this._f(0, 0)); inst.s = 99; // so every material exists before compiling
      if (fast) { try { await this.r.compileAsync(inst.scene, inst.camera); } catch (e) { /* compiles on first draw */ } } else await this._warm(inst);
      if (gen !== (this.gen || 0)) { this._free(inst, true); return null; } // the context was lost while this was being built
      this.insts.set(id, inst); this.creating.delete(id); return inst;
    })().catch((e) => { if (gen !== (this.gen || 0)) return null; console.error('w3 scene failed:', id, e); this.creating.delete(id); this.defs.delete(id); this._free({ own, scene: { traverse() {} } }); return null; });
    this.creating.set(id, p); return p;
  }
  ready(id) { return this.insts.has(id); }
  // a breath inside a long build. While a finger or the wheel is moving the page, the build waits; when the chapter on screen needs it, it never does
  rest() { return new Promise((ok) => { let n = 0; const go = () => (this.moving && n++ < 80 ? setTimeout(go, 50) : ok()); setTimeout(go); }); }
  job(fn) { return new Promise((ok) => { this.jobs.push(() => { try { ok(fn()); } catch (e) { ok(null); } }); if (this.selfPump) this._auto(); }); }
  _auto() { if (!this._p) this._p = setTimeout(() => { this._p = 0; this.pump(12); if (this.jobs.length) this._auto(); }); }
  // run queued work for about `ms`; returns how many jobs ran
  pump(ms) { const t = performance.now(); let n = 0; while (this.jobs.length) { this.jobs.shift()(); n++; if (performance.now() - t > ms) break; } return n; }
  async _warm(inst) {
    const r = this.r, scene = inst.scene, cam = inst.camera, objs = [], all = []; scene.traverse((o) => { if (o.isMesh || o.isPoints || o.isLine) objs.push(o); });
    for (const t of inst.own) if (t.isTexture && !t.isRenderTargetTexture) await this.job(() => { r.initTexture(t); const m = t.image; if (typeof ImageBitmap !== 'undefined' && m instanceof ImageBitmap) { t.image = { width: m.width, height: m.height }; m.close(); } }); // the GPU has it now: the decoded copy goes
    // programs: one small job per material, linked in parallel by the driver, then waited for without blocking
    const seen = new Set(), links = []; for (const o of objs) if (!seen.has(o.material)) { seen.add(o.material); await this.job(() => { links.push(r.compileAsync(o, cam, scene).catch(() => 0)); }); } await Promise.all(links);
    // pipelines: each object once, alone, visible or not, into tiny targets of the real formats
    scene.traverse((o) => { all.push([o, o.visible, o.frustumCulled]); o.frustumCulled = false; }); const mirrored = inst.own.some((o) => o.isReflector);
    const only = (x) => { for (const [o] of all) o.visible = !(o.isMesh || o.isPoints || o.isLine) || o === x; };
    for (const o of objs) for (let i = 0; i < (mirrored ? 2 : 1); i++) await this.job(() => { const g = o.geometry, n = g.instanceCount; only(o); if (n === 0) g.instanceCount = 1; const c = o.count; if (c === 0) o.count = 1; this._ms = !i; r.setRenderTarget(this.warmRT[i]); r.render(scene, cam); this._ms = false; r.setRenderTarget(null); if (n === 0) g.instanceCount = 0; if (c === 0) o.count = 0; });
    for (const [o, v, f] of all) { o.visible = v; o.frustumCulled = f; }
    if (inst.pre) await this.job(() => { this.warming = true; try { inst.camera.updateMatrixWorld(); inst.pre(r); } finally { this.warming = false; r.setRenderTarget(null); } });
    for (const o of inst.own) if (o.isReflector || o.isRenderTarget) await this.job(() => { if (o.isReflector) o.fit(); r.initRenderTarget(o.isReflector ? o.rt : o); }); // targets the opening of the scene does not use yet
    if (!this.touched) { this.touched = true; await this.job(() => this._touch()); }
  }
  // give a scene's memory back: geometry, textures, targets, mirrors. Its programs stay in three's cache on purpose
  // (tens of kilobytes each), so coming back costs no compile.
  dispose(id) { const i = this.insts.get(id); if (!i) return false; this.insts.delete(id); for (const s of this.slots) if (s.id === id && s !== this.last) s.id = null; for (const s of this.slots) if (s.i === i) s.i = { cutOut: i.cutOut }; this._free(i); return true; }
  _free(i, dead) {
    const own = new Set(i.own); i.scene.traverse((o) => { if (o.geometry) own.add(o.geometry); if (o.isInstancedMesh) own.add(o); }); if (dead) return;
    for (const o of own) { if (o.isMaterial) continue; if (o.isBufferGeometry) for (const k in o.attributes) if (o.attributes[k].shared) o.deleteAttribute(k); try { o.dispose(); } catch (e) { /* already gone */ } } i.own.length = 0;
  }
  // the browser took the context away and gave it back: every target and every bake is empty, so start again from the definitions
  reset() { this.gen = (this.gen || 0) + 1; for (const i of this.insts.values()) this._free(i, true); this.insts.clear(); this.creating.clear(); this.jobs.length = 0; this.black.needsUpdate = true; this.touched = false; this._targets(); const w = this.w; this.w = 1; this._want = [this.cw, this.ch]; if (w > 1) this._size(); }

  /* ---- one frame of one scene ---- */
  _fit(i, w, h) { const c = i.camera, a = this.w / this.h; if (i.rw !== w || i.rh !== h) { i.rw = w; i.rh = h; i.resize && i.resize(w, h, a); } if (Math.abs(c.aspect - a) > 1e-4) { c.aspect = a; c.updateProjectionMatrix(); } }
  _f(s, dt, v = 0, w = this.w, h = this.h) { return { s, u: clamp(s), t: this.t, dt, v, ptr: this.ptr, w, h, aspect: this.w / this.h, phone: this.phone, pad: this.pad, reduced: this.reduced, q: this.qr / this.start, zoom: this.zoom }; }
  _blit(m, rt) { this.quad.material = m; this.r.setRenderTarget(rt); this.r.render(this.qs, this.qc); }
  _scene(inst, slot, s, dt, v, hand, hid) {
    // two scenes at once: both a little softer, and their mirrors take turns
    let q = this.qr; if (!this.fixed) { q *= 1 - 0.17 * smooth(s > 0.5 ? remap(s, 1.02, 1.2) : remap(s, 0, -0.2)); if (inst.soft) q *= inst.soft(s); q = Math.min(this.al, Math.max(0.35, Math.round(q * 48) / 48)); }
    const w = Math.min(slot.main.width, Math.max(2, Math.round(this.w * q))), h = Math.min(slot.main.height, Math.max(2, Math.round(this.h * q))), c = inst.camera;
    this._fit(inst, w, h); if (inst.kick) { c.updateProjectionMatrix(); inst.kick = false; }
    this.jump = inst.at !== this.frame - 1 || Math.abs(s - inst.s) > 0.03; inst.at = this.frame; inst.s = s;
    inst.update(this._f(s, dt, v, w, h)); this._live(inst); c.updateMatrixWorld(); if (this.mz) this._match(inst, slot); if (this.lens !== 1) { const P = c.projectionMatrix.elements; P[0] *= this.lens; P[5] *= this.lens; P[8] *= this.lens; P[9] *= this.lens; c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); inst.kick = true; } if (hid) return; // its camera and its light are up to date, its picture is not seen
    const two = this.touch || this.qr < this.start * 0.8 ? 2 : 1; this.every = hand === 2 ? 4 : hand === 1 ? Math.max(2, two) : two; this.phase = hand === 1 ? 1 : 0; this.hand = !!hand;
    if (inst.pre) inst.pre(this.r); // reflections and other offscreen work
    const m = slot.main; m.viewport.set(0, 0, w, h); this._ms = true; this.r.setRenderTarget(m); this.r.render(inst.scene, c); this._ms = false;
    slot.id = inst.id; slot.S.set(w / m.width, h / m.height, (w - 0.5) / m.width, (h - 0.5) / m.height); slot.i = inst; slot.ex = inst.exposure ?? 1; slot.bl = inst.bloom > 0 ? inst.bloom : 0;
    if (!slot.bl) return;
    let src = m; const d = this.mDown.uniforms, up = this.mUp.uniforms, n = this.oct; const ac = this.r.autoClear;
    for (let i = 0; i < n; i++) { const t = slot.mips[i]; d.a.value = src.texture; d.px.value.set(1 / src.width, 1 / src.height); if (i) d.S.value.set(1, 1, 1, 1); else d.S.value.copy(slot.S); d.first.value = i ? 0 : 1; this._blit(this.mDown, t); src = t; }
    this.r.autoClear = false; for (let i = n - 1; i > this.fin; i--) { const t = slot.mips[i]; up.a.value = t.texture; up.px.value.set(0.5 / t.width, 0.5 / t.height); up.g.value = 0.85; this._blit(this.mUp, slot.mips[i - 1]); } this.r.autoClear = ac;
  }

  /* ---- life: the hand that holds the camera ---- */
  _tick(dt, v) {
    const p = this.ptr, g = this.ghost, L = this.L; this.t += this.reduced ? 0 : dt; const gh = !p.has && g.on > 0.001 && !this.reduced; if (gh) { p.x = g.x; p.y = g.y; }
    const pk = 1 - Math.exp(-dt * (gh ? 1.6 : 9)), ox = p.sx, oy = p.sy; p.sx += (p.x - p.sx) * pk; p.sy += (p.y - p.sy) * pk; if (dt > 0) { p.vx = (p.sx - ox) / dt; p.vy = (p.sy - oy) / dt; }
    p.ghost = gh; p.on = damp(p.on, p.has ? 1 : gh ? 0.6 * g.on : 0, p.has ? 7 : gh && p.on < 0.6 ? 0.9 : p.touch ? 1.9 : 5, dt); if (p.on < 1e-3 && !p.has) p.on = 0;
    if (this.reduced || !(dt > 0)) return;
    // scroll speed pushes a sprung camera: it leans in, and settles with one small breath when the finger stops
    for (let n = Math.ceil(dt / 0.017), h = dt / n; n > 0; n--) { L.xv += ((clamp(v, -1.5, 1.5) - L.x) * 46 - L.xv * 7.6) * h; L.x += L.xv * h; L.rv += ((p.has ? clamp(-p.vx * 0.006, -0.018, 0.018) : 0) - L.r) * 40 * h - L.rv * 8 * h; L.r += L.rv * h; }
    L.tx = damp(L.tx, this.tilt.x, 5, dt); L.ty = damp(L.ty, this.tilt.y, 5, dt); L.rest = damp(L.rest, Math.abs(v) < 0.02 ? 1 : 0, Math.abs(v) < 0.02 ? 0.5 : 3, dt);
  }
  _live(inst) {
    if (this.reduced || inst.still) return; const c = inst.camera, L = this.L, t = this.t, l = inst.life || LIFE[inst.id] || [0.02, 0.1], a = l[0] * (0.65 + 0.5 * L.rest), w = 0.65 + 0.5 * L.rest, sn = Math.sin;
    _v.set((sn(t * 0.53) + 0.55 * sn(t * 0.97 + 1.3)) * a + L.tx * l[0] * 5, (sn(t * 0.61 + 2.1) + 0.5 * sn(t * 1.21 + 0.4)) * a * 0.8 + L.ty * l[0] * 3.5, -L.x * l[1]).applyQuaternion(c.quaternion);
    const y = c.position.y, floor = y > 0 ? Math.max(y * 0.75, Math.min(y, 0.12)) : -1e9; c.position.add(_v); if (y > 0 && c.position.y < floor) c.position.y = floor; else if (y < 0 && c.position.y > y * 0.75) c.position.y = y * 0.75; // never through the water
    _e.set((sn(t * 0.47 + 0.4) + 0.5 * sn(t * 1.13)) * 0.0024 * w + L.ty * 0.012, (sn(t * 0.41) + 0.5 * sn(t * 0.89 + 2)) * 0.0026 * w - L.tx * 0.018, (sn(t * 0.37 + 1) + 0.4 * sn(t * 0.83)) * 0.0032 * w + L.r); c.quaternion.multiply(_q.setFromEuler(_e));
    const z = 1 - 0.045 * Math.min(1.2, Math.abs(L.x)); if (z < 0.9995) { const P = c.projectionMatrix.elements; P[0] *= z; P[5] *= z; c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); inst.kick = true; }
  }

  /* ---- the composite ---- */
  // a, b: { id, s } (b optional); k: 0 shows a, 1 shows b; alpha fades the whole canvas to black.
  // A chapter that is not ready holds the last picture; when it arrives it dissolves out of that picture.
  render({ a, b = null, k = 0, alpha = 1, v = 0 }, dt) {
    if (this._want) this._size(); this.frame++; this.mz = null; const mg = this.mg; this.mg = 0; this._tick(dt, v); this.r.info.reset();
    const I = (x) => (x && x.id ? this.insts.get(x.id) : null), iA = I(a), iB = I(b), lead = b && k >= 0.5 ? b : a, iL = I(lead), none = !lead || !lead.id; if ((lead && lead.id) !== this.lead) { this.lead = lead && lead.id; this.turned = true; this._enter(this.lead); }
    this._quality(dt, v, !!iL);
    const other = (s) => this.slots[s === this.slots[0] ? 1 : 0], slotOf = (id, not) => { for (const s of this.slots) if (s.id === id && s !== not) return s; return not ? other(not) : this.slots[0]; };
    let A = null, B = null, kk = 0, hold = 0;
    if (!none && !iL) {
      this.wait = true; hold = 1; this.ramp = 0;
      if (lead === b && iA) { A = slotOf(a.id, null); this._scene(iA, A, a.s, dt, v, 0); this.last = A; hold = smooth(remap(k, 0.5, 1)); } else A = this.last;
    } else {
      if (this.wait) { this.wait = false; this.ramp = this.last && !none ? 1e-3 : 1; this.lag = b ? (lead === a ? k : k - 1) : 0; }
      if (this.ramp < 1 && this.last && iL && this.last.id !== lead.id) {
        this.ramp = Math.min(1, this.ramp + dt / 0.95); A = this.last; B = other(A); this._scene(iL, B, lead.s, dt, v, 0); kk = smooth(this.ramp); hold = this.hd; if (this.ramp >= 1) { this.last = B; this.hd = hold = 0; this.lag = b ? (lead === a ? k : k - 1) : 0; }
      } else {
        this.ramp = 1; if (b && b.id && !iB) this.lag = k; else if (b && a && a.id && !iA) this.lag = k - 1; kk = b ? clamp(k - this.lag) : 0; this.lag = b ? this.lag - Math.sign(this.lag) * Math.min(Math.abs(this.lag), dt * 1.4) : 0;
        const two = kk > 0.0005 && kk < 0.9995 && iA && iB;
        { const C = two && this.ramp === 1 && CUTS[`${a.id}>${b.id}`]; this.mz = C && C.match && !this.reduced && (C.tint || (iA.glowOut && iB.glowIn)) ? { k: kk, t: !!C.tint, R: Math.min(C.match, 0.42 * this.w / this.h), a: iA, b: iB, pair: `${a.id}>${b.id}`, was: this.mz0 && this.mz0.pair === `${a.id}>${b.id}` ? this.mz0 : null } : null; }
        this.mg = this.mz ? Math.min(1, mg + dt / 0.7) : 1; // a chapter that came late has stood there unzoomed: the lens finds the light, it does not jump to it
        if (iA && kk < 0.9995) { A = slotOf(a.id, iB ? this.slots.find((s) => s.id === b.id) || null : null); this._scene(iA, A, a.s, dt, v, two ? 2 : 0, two && this._hid(0, iA, A, `${a.id}>${b.id}`, kk, iA)); }
        if (iB && kk > 0.0005) { B = slotOf(b.id, A); this._scene(iB, B, b.s, dt, v, two ? 1 : 0, two && this._hid(1, iB, B, `${a.id}>${b.id}`, kk, iA)); }
        this.mz0 = this.mz; this.last = kk >= 0.5 ? B || this.last : A || this.last;
      }
    }
    this.hd = this.reduced ? hold * 0.8 : hold > this.hd ? damp(this.hd, hold, 6, dt) : damp(this.hd, hold, 9, dt); if (this.hd < 0.004) this.hd = 0;
    const u = this.mOut.uniforms, put = (s, T, bT, S, e, st) => { u[T].value = s ? s.main.texture : this.black; u[bT].value = s && s.bl ? s.mips[this.fin].texture : this.black; if (s) u[S].value.copy(s.S); else u[S].value.set(1, 1, 1, 1); u[e].value = s ? s.ex : 1; u[st].value = s ? s.bl : 0; };
    put(A, 'A', 'bA', 'SA', 'ea', 'sa'); put(B, 'B', 'bB', 'SB', 'eb', 'sb'); { const p = A && A.i && A.i.cutOut, q = B && B.i && B.i.cutIn, f = p || q, g = q || p; if (f) u.fo.value.set(lerp(f[0], g[0], kk), lerp(f[1], g[1], kk)); else u.fo.value.set(0.5, 0.58); } u.k.value = kk; u.hd.value = this.hd; u.t.value = this.t % 1000; u.al.value = alpha; u.ca.value = 0.0008 + Math.min(0.006, Math.abs(v) * 0.004);
    this._cut(u, A, B, kk);
    this._blit(this.mOut, null); this.drew = !!(A || B);
  }

  // while one light becomes the other, the picture we leave is gone long before the end and the one we enter shows late (the same sums as m in the shader):
  // whichever of the two is not on the screen at all is not drawn. Only when the frame before was this very cut, so its slot and its light are known.
  // is one of the two pictures of a cut completely covered in this frame? Then its camera still moves, but it is not drawn. n: 0 the one we leave, 1 the one we enter
  _hid(n, inst, slot, pair, k, from) {
    if (slot.id !== inst.id || slot.i !== inst || this.ramp !== 1) return false; const P = from && from.portal; if (P && P.on) return n ? P.gate < 0.05 : this.past === pair;
    const C = CUTS[pair]; if (C && C.veil) return n ? k < 0.13 : k > 0.87; if (this.mz && this.mz.was) return n ? k < 0.36 : k > 0.66; if (this.pair !== pair) return false; if (n) return k < 0.22;
    const f = this.mOut.uniforms.fo.value; return k * 1.55 - 0.74 > 0.4 * (Math.hypot(Math.max(f.x, 1 - f.x) * (this.w / this.h), Math.max(f.y, 1 - f.y)) + 0.12);
  }
  // The match: the lens pushes in on a light until it fills the frame, and pulls back from another one that stood there all along. Both cameras are zoomed for real (their
  // projection, so nothing is ever a blown-up picture), and in the middle the two lights have one place and one size: r and x, y are those of the light on the screen.
  _match(inst, slot) {
    const M = this.mz, n = inst === M.b ? 1 : inst === M.a ? 0 : -1; if (n < 0) return; const g = M.t ? { uv: n ? inst.cutIn : inst.cutOut, r: 0.05 } : n ? inst.glowIn : inst.glowOut, c = inst.camera, P = c.projectionMatrix.elements;
    let own; if (g.uv) own = { x: g.uv[0] * 2 - 1, y: g.uv[1] * 2 - 1, r: g.r }; else {
      if (g.d) _v.set(g.d[0], g.d[1], g.d[2]).normalize().multiplyScalar(50).add(_eyeP.setFromMatrixPosition(c.matrixWorld)); else _v.set(g.p[0], g.p[1], g.p[2]);
      _v.applyMatrix4(c.matrixWorldInverse); const z = -_v.z; if (z < 0.05) return; _v.applyMatrix4(c.projectionMatrix); own = { x: clamp(_v.x, -1.6, 1.6), y: clamp(_v.y, -1.6, 1.6), r: (g.d ? g.r : g.r / z) * P[5] * 0.5 }; } M[n] = own;
    const kr = 0.5 - Math.sin(Math.asin(clamp(1 - 2 * M.k, -1, 1)) / 3), first = M.k < 0.5, from = first ? M[0] : M[1] || (M.was && M.was[1]) || M[0]; if (!from) return; const h = smooth(first ? remap(kr, 0, 0.5) : 1 - remap(kr, 0.5, 1)) * smooth(this.mg), F = this.w > this.h ? [0.12, 0.10] : [0, 0.20];
    M.r = Math.exp(lerp(Math.log(from.r), Math.log(M.R), h)); M.x = lerp(from.x, F[0], h); M.y = lerp(from.y, F[1], h);
    const q = Math.max(1, M.r / own.r), ox = M.x - q * own.x, oy = M.y - q * own.y; P[0] *= q; P[5] *= q; P[8] = P[8] * q + ox * P[11]; P[9] = P[9] * q + oy * P[11]; c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); inst.kick = true; if (inst.onzoom) inst.onzoom(q, h);
  }
  // which cut this frame is in, and everything it needs from the two cameras
  _cut(u, A, B, k) {
    this.pair = this.past = ''; u.md.value = 0; u.ph.value.w = 0; if (!A || !B || this.ramp !== 1 || !A.i || !B.i || !A.i.camera || !B.i.camera || k <= 0.0005 || k >= 0.9995) return;
    const P = A.i.portal; if (P && P.on) {
      const e = A.i.camera.matrixWorld.elements, z = (e[12] - P.o.x) * P.n.x + (e[13] - P.o.y) * P.n.y + (e[14] - P.o.z) * P.n.z; // metres in front of it
      if (z < 0.02 - P.depth) { u.k.value = 1; this.past = `${A.id}>${B.id}`; return; } u.ph.value.set(P.hx, P.hy, P.r, z > 0.05 ? 1 : 2); this._hole(u.p1.value, A.i.camera, P, 0); this._hole(u.p2.value, A.i.camera, P, P.depth);
      u.pz.value.set(P.gate, clamp((z + P.depth) / P.from), P.rim || 16); u.lc.value.set(...P.color); return;
    }
    const C = CUTS[`${A.id}>${B.id}`]; if (!C) return;
    if (C.veil) { u.md.value = 3; u.fo.value.set(0.5, 0.5); u.vc.value.set(...C.veil, C.glow); u.vl.value.set(...C.flow, C.lean, 0); u.vs.value.set(...C.size, C.sand, 0); return; }
    const M = this.mz; if (C.match && M && M.r && M[0] && M[1]) { // two lights that are one
      const none = { c: C.tint, disc: 0 }, a = C.tint ? none : A.i.glowOut, b = C.tint ? none : B.i.glowIn, m = smooth(remap(k, 0.30, 0.66)); this.pair = M.pair; u.md.value = 1.4; u.fo.value.set(M.x * 0.5 + 0.5, M.y * 0.5 + 0.5);
      u.lk.value.set(M.r, lerp(a.disc ?? 1, b.disc ?? 1, m) * smooth(remap(k, 0.20, 0.42)) * (1 - smooth(remap(k, 0.50, 0.66))), smooth(remap(k, 0.10, 0.48)) * (1 - smooth(remap(k, 0.50, 0.92))), lerp(a.disc ?? 1, b.disc ?? 1, smooth(remap(k, 0.35, 0.6)))); u.lc.value.set(lerp(a.c[0], b.c[0], m), lerp(a.c[1], b.c[1], m), lerp(a.c[2], b.c[2], m)); return;
    }
    // tint: the place itself glows there, no lamp has to be drawn
    const own = (g, uv) => (C.tint ? { uv, r: 0.05, c: C.tint, disc: 0 } : g), a = own(A.i.glowOut, A.i.cutOut), b = own(B.i.glowIn, B.i.cutIn); if (!a || !b) return; const ra = this._spot(u.LA.value, A.i.camera, a), rb = this._spot(u.LB.value, B.i.camera, b); if (ra < 0 || rb < 0) return; this.pair = `${A.id}>${B.id}`;
    const e = smooth(remap(k, 0.08, 0.88)), up = smooth(remap(k, 0, 0.42)), down = 1 - smooth(remap(k, 0.47, 1)); u.md.value = 2; u.fo.value.set(lerp(u.LA.value.x, u.LB.value.x, e), lerp(u.LA.value.y, u.LB.value.y, e));
    u.lk.value.set(lerp(Math.min(ra, 0.12), Math.min(rb, 0.12), smooth(remap(k, 0.3, 0.85))) + C.light * up * down, (b.disc ?? 1) * smooth(remap(k, 0, 0.2)) * lerp(a.disc ?? 1, 1, smooth(remap(k, 0.22, 0.46))) * (1 - smooth(remap(k, 0.54, 0.84))), up * down, 0); const m = smooth(remap(k, 0.25, 0.75)); u.lc.value.set(lerp(a.c[0], b.c[0], m), lerp(a.c[1], b.c[1], m), lerp(a.c[2], b.c[2], m));
  }
  // where a light stands in a picture, and how big (in heights of the frame). -1: behind us
  _spot(o, c, g) {
    if (g.uv) { o.set(g.uv[0], g.uv[1]); return g.r; }
    if (g.d) _v.set(g.d[0], g.d[1], g.d[2]).normalize().multiplyScalar(50).add(_eyeP.setFromMatrixPosition(c.matrixWorld)); else _v.set(g.p[0], g.p[1], g.p[2]);
    _v.applyMatrix4(c.matrixWorldInverse); const z = -_v.z; if (z < 0.05) return -1; _v.applyMatrix4(c.projectionMatrix); o.set(clamp(_v.x * 0.5 + 0.5, -0.15, 1.15), clamp(_v.y * 0.5 + 0.5, -0.15, 1.15)); return (g.d ? g.r : g.r / z) * c.projectionMatrix.elements[5] * 0.5;
  }
  // from a point of the picture to metres from the middle of a hole, in the plane d metres behind its mouth: one matrix, exact in perspective
  _hole(M, c, P, d) {
    const m = c.matrixWorld.elements, p = c.projectionMatrix.elements, X = [0, 1, 2].map((i) => [m[i] / p[0], m[4 + i] / p[5], (m[i] * p[8]) / p[0] + (m[4 + i] * p[9]) / p[5] - m[8 + i]]), on = (a) => [0, 1, 2].map((i) => a.x * X[0][i] + a.y * X[1][i] + a.z * X[2][i]);
    const cx = m[12] - P.o.x + P.n.x * d, cy = m[13] - P.o.y + P.n.y * d, cz = m[14] - P.o.z + P.n.z * d, dt = (a) => a.x * cx + a.y * cy + a.z * cz, Z = on(P.n), U = on(P.u), V = on(P.v), h = -dt(P.n), a = dt(P.u), b = dt(P.v);
    M.set(a * Z[0] + h * U[0], a * Z[1] + h * U[1], a * Z[2] + h * U[2], b * Z[0] + h * V[0], b * Z[1] + h * V[1], b * Z[2] + h * V[2], Z[0], Z[1], Z[2]);
  }

  /* ---- adaptive quality ---- */
  _adaptInit() { this.ring = new Float32Array(48); this.sort = new Float32Array(48); this.ring24 = this.ring.subarray(0, 24); this.sort24 = new Float32Array(24); this.rn = 0; this.cap = false; this.trial = 0; this.good = 0; this.muted = 0; this.vs = 16.7; this.slow = false; this.mvN = 0; this.wins = 0; this.half = 0; this.pr = new Float32Array(32); this.pn = 0; this.v4 = [99, 99, 99, 99]; this.vn = 0; this.ceil = new Map(); this.found = new Map(); this.halves = new Set(); this.lates = 0; this.clock = 0; this.idleN = 0; }
  mute(ms = 400) { this.muted = Math.max(this.muted, performance.now() + ms); this.rn = 0; }
  // a chapter remembers what it could afford last time
  _enter(id) { if (this.fixed || !id) return; if (this.touch) this.half = this.halves.has(id) ? 1 : 0; this.lates = 0; if (this.trial) { this.q = this.trial; this.trial = 0; } const f = this.found.get(id); if (f && f < this.q) this.q = f; this.good = 0; this.raised = 0; this.rn = 0; }
  // move towards the wanted resolution while the picture is moving. At rest it stays as it is, unless the frame rate is really poor: then slowly.
  // Targets are only reallocated in motion.
  _quality(dt, v, can) {
    if (this.fixed) return; const mv = Math.abs(v) > 0.03 || this.turned; if (mv) this.mvN++; if (mv || this.slow) { this.qr = damp(this.qr, this.q, mv ? 5 : 0.8, dt); if (Math.abs(this.qr - this.q) < 0.004) this.qr = this.q; }
    const T = this._tier(); this.clock += dt; if (T === this.al) this.clock = 0; else if (can && mv && !this.wait && this.ramp >= 1 && (T > this.al || this.clock > 6)) { this._alloc(); this.clock = 0; } this.turned = false;
  }
  // Call on every tick of the screen with the raw interval and the time since the last drawn frame: is this tick one of ours?
  // An even beat matters more than a high one: 60 stays 60 and 90 stays 90, a phone at 120 draws every second tick, and so does a laptop
  // whose GPU cannot fill all of its 120 or more. A phone at 90 or 120 that keeps missing ticks in a chapter even with fewer pixels skips one more there:
  // an even 45 or 40 looks calmer under a finger than a restless 50 to 80. The interval is measured on the ticks themselves, so skipping some never confuses it.
  pace(ms, since) {
    if (this.fixed) return true; this._beat(ms);
    this.div = this.touch || this.half ? Math.max(1, Math.round(14 / this.vs)) + (this.touch && this.half && this.vs < 13 ? 1 : 0) : 1; return this.div === 1 || since > (this.div - 0.5) * this.vs;
  }
  // the screen's own beat: the shortest of the last four counts, because a GPU that is late makes ticks look longer than they are. When every tick is
  // late (17 and 25 ms, never 8), the step between them still gives the screen away
  _beat(ms) {
    if (!(ms > 3 && ms < 60)) return; const P = this.pr; P[this.pn++] = ms; if (this.pn < 32) return; this.pn = 0; P.sort(); let b = P[4]; const d = P[26] - b; if (this.touch && d > 6 && d < b * 0.8) b = d;
    this.v4[this.vn++ & 3] = b; this.vs = Math.min(...this.v4);
  }
  // call with the real frame time. Judges windows of 48 frames (24 for the first few, to settle fast) by their median, so single long tasks do not count.
  adapt(ms) {
    if (this.fixed) return; if (!(ms > 0) || ms > 250 || performance.now() < this.muted) { this.rn = this.mvN = 0; return; }
    this.ring[this.rn++] = ms; const N = this.wins < 5 ? 24 : 48; if (this.rn < N) return; this.rn = 0; const a = N === 24 ? this.sort24 : this.sort; a.set(N === 24 ? this.ring24 : this.ring); a.sort(); const beat = this.vs * (this.div || 1), p10 = a[(N * 0.1) | 0], med = a[N >> 1], p80 = a[(N * 0.8) | 0]; let late = 0; for (const x of a) if (x > beat + this.vs * 0.45) late++; late /= N;
    const moving = this.mvN > N * 0.4; this.mvN = 0; const lim = Math.max(20.5, beat * 1.2), goal = beat > 20 ? beat : 17.5; this.slow = med > Math.max(26, beat * 1.3) && !this.cap; if (Math.abs(this.qr - this.q) > 0.02 && !(this.slow && moving)) return; this.wins++; // what was decided last has not reached the screen yet
    const steady = med > 30.5 && med < 36 && p80 - p10 < 4.5, id = this.lead; // 33 ms like a clock: either the system caps us at 30 (Low Power Mode) or every frame just misses. Only a test can tell.
    if (this.trial) { const q0 = this.trial; this.trial = 0; if (steady) { this.cap = true; this.q = q0; return; } this.q = Math.min(q0, this.q * 1.25); this.found.set(id, this.q); return; }
    if (med < 27) this.cap = false;
    if (steady) { this.good = 0; if (!this.cap && !moving && this.q > this.min) this.ask = 7; return; }
    if (this.touch && !this.half && this.vs < 13 && (med > lim || late > 0.2) && this.q <= (beat < 14 ? Math.max(this.min, this.start * 0.8) : this.min) + 0.01 && ++this.lates >= 2) { // fewer pixels did not help: a slower even beat here, with some of the pixels back
      this.half = 1; this.lates = this.good = this.raised = 0; if (id) { this.halves.add(id); this.ceil.delete(id); this.found.delete(id); } this.q = Math.max(this.q, Math.min(this.start * 0.9, this.q * 1.2)); return;
    }
    if (beat < 14 && med <= 20.5) { // more than 60 a second. Too many missed ticks: a laptop goes to every second one, a 90 Hz phone gives up a few pixels, and neither ever chases 90 at the price of a soft picture
      if (late > (this.touch ? 0.1 : 0.2)) { this.good = 0; if (this.vs < 10.2) this.half = 1; else if (this.q > Math.max(this.min, this.start * 0.8)) { this.q = Math.max(this.min, this.start * 0.8, this.q * 0.92); this.raised = 0; if (id) { this.ceil.set(id, this.q); this.found.set(id, this.q); } } return; }
    } else if (med > lim || late > (moving ? 0.12 : 0.3)) { /* one frame in eight arriving late is already a stumble the eye sees while things move */ this.good = 0; if (this.cap && med < 36) return; if (this.raised && id) this.ceil.set(id, this.raised); this.raised = 0; this.q = Math.max(this.min, this.q * clamp(Math.sqrt(goal / Math.max(med, goal * 1.14)), med > 34 ? 0.64 : 0.78, 0.94)); if (id) this.found.set(id, this.q); return; }
    if (late < 0.05 && ++this.good >= 5) { this.good = 0; const top = Math.min(this.top, (id && this.ceil.get(id)) || 1); if (this.q < top - 0.005) { this.raised = this.q; this.q = Math.min(top, this.q * 1.06); if (id && this.found.has(id)) this.found.set(id, this.q); } }
  }
  // is 33 ms the system's cap or our own weight? Asked only at rest: a few ticks are left undrawn. If they stay at 33 ms it is the cap, if not the picture gets lighter
  probe(ms, calm) {
    if (!this.ask) return false; if (!calm) { this.ask = 0; return false; }
    if (--this.ask < 4) this.least = Math.min(this.ask === 3 ? 99 : this.least, ms); if (this.ask) return true;
    if (this.least > 30.5) this.cap = true; else { this.q = Math.max(this.min, this.q * 0.8); if (this.lead) this.found.set(this.lead, this.q); } this.mute(120); return true;
  }
  // the same question while nothing is being drawn (loading, a dialog open): then 33 ms can only be the system's cap
  idle(ms) { if (this.fixed || !(ms > 0) || ms > 60) { this.idleN = 0; return; } this._beat(ms); if (ms > 30.5 && ms < 36) { if (++this.idleN > 20) this.cap = true; } else this.idleN = 0; this.rn = 0; }
}

/* Planar mirror for wet floors. const m = ctx.reflector({ y: 0, size: [200, 200], res: 0.5, color, rough, ripple, fres });
   scene.add(m.mesh); in inst.pre(r) call m.render(r, scene, camera). The mesh hides itself while it renders.
   Skips itself when the floor is out of the frame and, on touch devices, on every second frame. m.every = 1 asks for each frame. */
const _m4 = new THREE.Matrix4(), _fr = new THREE.Frustum(), _bx = new THREE.Box3(), _p = new THREE.Vector3(), _f3 = new THREE.Vector3(), _u3 = new THREE.Vector3(), _t3 = new THREE.Vector3(), _pl = new THREE.Plane(), _c4 = new THREE.Vector4(), _uq = new THREE.Quaternion(), BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
export class Reflector {
  constructor(world, { y = 0, size = [400, 400], pos = [0, 0], res = 0.5, color = 0x05060a, strength = 1, rough = 0.35, ripple = 0.5, rippleScale = 1, f0 = 0.12, fade = 0.012, fadeColor = 0x000000, every = 0 } = {}) {
    this.isReflector = true; this.world = world; this.y = y; this.res = res; this.every = every; this.at = -9; this.rt = world._rt(4, 4, { ...world.f16, depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 0 });
    this.cam = new THREE.PerspectiveCamera(); this.mat4 = new THREE.Matrix4();
    this.uniforms = { map: { value: this.rt.texture }, m: { value: this.mat4 }, uNz: world.uNz, base: { value: new THREE.Color(color) }, strength: { value: strength }, rough: { value: rough }, ripple: { value: ripple }, rs: { value: rippleScale }, f0: { value: f0 }, fade: { value: fade }, fc: { value: new THREE.Color(fadeColor) }, t: { value: 0 }, light: { value: new THREE.Vector4(0, 0, 0, 0) }, lightCol: { value: new THREE.Color(1, 0.7, 0.4) } };
    this.material = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: this.uniforms, vertexShader: 'uniform mat4 m; out vec4 c; out vec3 w; void main(){ vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; c=m*p; gl_Position=projectionMatrix*viewMatrix*p; }',
      fragmentShader: `precision highp float; in vec4 c; in vec3 w; out vec4 o; uniform sampler2D map; uniform vec3 base,fc,lightCol; uniform vec4 light; uniform float strength,rough,ripple,rs,f0,fade,t; ${GLSL_NOISE}
      void main(){ vec3 V=cameraPosition-w; float D=length(V); V/=D; vec2 p=w.xz*rs; float a=n2(p*1.6+vec2(t*.35,-t*.2))-.5, b=n2(p*3.7-vec2(t*.3,t*.5))-.5, e=n2(p*.45+t*.08)-.5; vec2 N=vec2(a+.5*b,b+.5*a+e*.6)*ripple; float puddle=smoothstep(.25,.75,fbm2(w.xz*.18+3.));
        vec2 q=c.xy/c.w; q+=N*vec2(.035,.11)/(1.+D*.03); float lod=(rough*5.)*(1.-.55*puddle); vec3 r=textureLod(map,clamp(q,.001,.999),lod).rgb; float F=f0+(1.-f0)*pow(1.-clamp(V.y,0.,1.),4.); vec3 col=base+r*F*strength;
        if(light.w>0.){ vec3 L=light.xyz-w; float d2=dot(L,L); col+=lightCol*light.w*(.06+.5*pow(max(0.,normalize(L/sqrt(d2)+V).y),40.))/(1.+d2); }
        float f=1.-exp(-D*fade); o=vec4(mix(col,fc,f),1.); }` });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(size[0], size[1]), this.material); this.mesh.rotation.x = -Math.PI / 2; this.mesh.position.set(pos[0], y, pos[1]);
  }
  _seen(camera) { const g = this.mesh.geometry; if (!this.mesh.visible) return false; if (!g.boundingBox) g.computeBoundingBox(); this.mesh.updateWorldMatrix(true, false); _bx.copy(g.boundingBox).applyMatrix4(this.mesh.matrixWorld); return _fr.setFromProjectionMatrix(_m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)).intersectsBox(_bx); }
  fit() { const W = this.world, w = Math.max(2, Math.round(W.mw * this.res)), h = Math.max(2, Math.round(W.mh * this.res)); if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h); }
  render(r, scene, camera) {
    const W = this.world, y = this.y, c = this.cam; this.uniforms.t.value = W.t; camera.updateMatrixWorld(); const e = _p.setFromMatrixPosition(camera.matrixWorld);
    if (!W.warming) { if (e.y <= y || !this._seen(camera)) return; const n = W.hand ? W.every : this.every || W.every, gap = W.frame - this.at; if (!W.jump && gap < n && gap > 0) return; if (!W.jump && gap === n && W.hand && (W.frame + W.phase) % 2) return; } else if (e.y <= y) e.y = y + 1;
    this.fit(); this.at = W.frame;
    camera.getWorldQuaternion(_uq); const f = _f3.set(0, 0, -1).applyQuaternion(_uq), up = _u3.set(0, 1, 0).applyQuaternion(_uq);
    c.position.set(e.x, 2 * y - e.y, e.z); _t3.set(e.x + f.x, 2 * y - (e.y + f.y), e.z + f.z); c.up.set(up.x, -up.y, up.z); c.lookAt(_t3); c.near = camera.near; c.far = camera.far; c.projectionMatrix.copy(camera.projectionMatrix); c.updateMatrixWorld();
    const P = c.projectionMatrix.elements; P[8] = -P[8]; // the mirrored camera sees left and right swapped, so a horizontal lens shift is too
    // oblique near plane so nothing below the floor leaks in
    const pl = _pl.setFromNormalAndCoplanarPoint(_f3.set(0, 1, 0), _u3.set(0, y - 0.001, 0)).applyMatrix4(c.matrixWorldInverse), cp = _c4.set(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant);
    this.mat4.copy(BIAS).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    const qx = (Math.sign(cp.x) + P[8]) / P[0], qy = (Math.sign(cp.y) + P[9]) / P[5], qw = (1 + P[10]) / P[14]; const k = 2 / (cp.x * qx + cp.y * qy - cp.z + cp.w * qw); P[2] = cp.x * k; P[6] = cp.y * k; P[10] = cp.z * k + 1; P[14] = cp.w * k; c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    const vis = this.mesh.visible, ms = W._ms; this.mesh.visible = false; W._ms = this.rt.samples > 0; r.setRenderTarget(this.rt); r.render(scene, c); W._ms = ms; this.mesh.visible = vis; r.setRenderTarget(null);
  }
  dispose() { this.rt.dispose(); this.mesh.geometry.dispose(); }
}
