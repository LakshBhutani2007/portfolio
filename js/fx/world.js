// World: one night landscape, rendered offline (path traced, see p2/render) and relit live.
// Every scene ships as registered passes: a = moonlight, b = its own lamps, n = camera normals + depth,
// o = the order its lamps come on, plus where the floor is wet. The shader adds the passes back
// together, moves a camera through the depth, and carries one extra lamp under the pointer.
// Scenes condense out of the grains and break back into them, so the grain engine can sleep while
// one is up. Hero and contact are the same dunes: night at the top of the page, first light at the end.
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const remap = (v, a, b) => clamp((v - a) / (b - a));
const smooth = (t) => t * t * (3 - 2 * t);
const Q = new URLSearchParams(location.search);

const SCENES = {
  hero: { tex: 'dunes', over: true, run: () => ({ a: 1, b: 0, y: 0.2 }) },
  mocklytics: { tex: 'rods', sh: [0, 0.68, 0.44, 0.07], shM: [1, 0.55, 0.36, 0.3], run: (u) => ({ a: 1, b: 1, p: remap(u, 0.02, 0.5), cam: u, fx: 0.66 }) },
  'column-seven': { tex: 'col', shM: [1, 0.5, 0.3, 0.35], run: (u) => ({ a: 1, b: smooth(remap(u, 0.02, 0.4)), p: 1, cam: u, fx: 0.3 }) },
  absolute: { tex: 'blocks', sh: [0, 0.38, 0.58, 0.08], top: 0.3, shM: [1, 0.5, 0.3, 0.3], run: (u) => ({ a: 1, b: 1, p: remap(u, 0.02, 0.5), cam: u, fx: 0.4 }) },
  hisaab: { tex: 'stairs', sh: [0, 0.48, 0.66, 0.1], shM: [1, 0.5, 0.3, 0.3], run: (u) => ({ a: 1, b: 1, p: remap(u, 0.02, 0.62), cam: u, fx: 0.4 }) },
  receipts: { nums: ['4', '6', '1', '5', '80', '2', '15', '100'] },
  contact: { tex: 'dunes', over: true, run: (u) => ({ a: 1 - 0.85 * smooth(remap(u, 0, 0.7)), b: 0.12 + 0.88 * smooth(remap(u, 0, 0.8)), y: 0.3 }) },
};

const VS = `#version 300 es
in vec2 p; uniform vec4 uQ; out vec2 v; void main(){ v=p*.5+.5; gl_Position=vec4(p*uQ.zw+uQ.xy,0.,1.); }`;
const COMMON = `#version 300 es
precision highp float; precision highp int; in vec2 v; out vec4 o;
uniform vec2 uR; uniform float uT, uRev, uPR;
float h1(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+1.),f.x),f.y); }
vec3 dec(vec3 c){ return pow(c,vec3(2.4))*3.0; }
vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
// condense from grains: a coarse drift plus a per-grain threshold
float grainMask(vec2 fc, out float edge){
  vec2 g=floor(fc/(1.6*uPR)); float th=h1(g)*.62+n2(fc/uR.y*5.+3.)*.38;
  float k=uRev*1.16-.08; edge=(1.-smoothstep(0.,.16,k-th))*step(th,k)*step(uRev,.995); return smoothstep(th-.015,th+.015,k);
}`;
const FS = `${COMMON}
uniform sampler2D uA,uB,uN,uO; uniform vec2 uFit,uFoc; uniform vec4 uCam; // xy shift, z dolly, w vertical slide
uniform float uGa,uGb,uP,uSoft; uniform vec4 uL; // pointer lamp: xy (uv), strength
uniform float uDunes,uAsp; uniform vec3 uLc; uniform float uTop,uLod,uDim; uniform vec4 uSh; // text shade: axis, from, to, floor
vec3 sky(vec2 s,float dawn){
  float y=s.y; vec3 nt=mix(vec3(.010,.015,.030),vec3(.0014,.0018,.0036),smoothstep(0.,.55,y));
  nt+=vec3(.020,.027,.045)*exp(-y*9.)*(.5+.5*exp(-pow((s.x-.12)*1.6,2.)));
  float st=0.; for(int i=0;i<2;i++){ float sc=i==0?170.:90.; vec2 q=vec2(s.x*uAsp,y)*sc; vec2 c=floor(q); float r=h1(c+float(i)*17.); if(r>.972){ vec2 of=vec2(h1(c+3.1),h1(c+7.7))*.6+.2; float d=length(fract(q)-of); float tw=.6+.4*sin(uT*(1.+3.*h1(c+1.))+r*600.); st+=smoothstep(.16+.10*h1(c+9.),0.,d)*tw*(i==0?.35:.9)*h1(c+5.); } }
  nt+=vec3(.75,.85,1.)*st*smoothstep(.02,.22,y);
  float sx=s.x-.10; vec3 dw=mix(vec3(.62,.23,.085),vec3(.20,.105,.12),smoothstep(0.,.20,y)); dw=mix(dw,vec3(.028,.032,.065),smoothstep(.12,.62,y));
  dw+=vec3(1.1,.42,.12)*exp(-(sx*sx*5.+y*y*42.)); 
  float cl=n2(vec2(s.x*2.2+uT*.004,y*13.))*.6+n2(vec2(s.x*5.+uT*.007,y*30.))*.4; dw+=vec3(.55,.20,.10)*smoothstep(.52,.86,cl)*exp(-y*4.5)*.55;
  return nt*(1.-dawn)+dw*dawn;
}
void main(){
  vec2 fc=gl_FragCoord.xy; float edge; float m=grainMask(fc,edge); if(m<.004){ o=vec4(0.); return; }
  vec2 s=vec2(v.x,v.y); vec2 uv=(s-uFoc)*uFit+uFoc; uv.y+=uCam.w;
  vec2 q=uv; float d=0.; 
  for(int i=0;i<3;i++){ d=textureLod(uN,clamp(vec2(q.x,1.-q.y),0.,1.),uLod).b; float z=1.+uCam.z*(.12+d); q=uFoc+(uv-uFoc)/z+uCam.xy*(d-.35); }
  vec2 t=clamp(vec2(q.x,1.-q.y),.0,1.); vec4 ord=texture(uO,t); 
  float wet=(1.-uDunes)*ord.g; if(wet>.01){ vec2 rp=vec2(q.x*uAsp*9.*(1.2-d)*2.,q.y*46.*(1.2-d)); float r1=n2(rp+vec2(uT*.22,-uT*.5))-.5, r2=n2(rp*2.3+vec2(-uT*.3,uT*.62)+9.)-.5; t.x+=wet*(.004+.006*d)*(r1+.5*r2); t.y+=wet*.005*(r2+.4*r1); }
  vec3 N; vec4 nd=texture(uN,t); N.xy=nd.rg*2.-1.; N.z=sqrt(max(.02,1.-dot(N.xy,N.xy))); d=nd.b;
  vec3 A=dec(texture(uA,t).rgb), B=dec(texture(uB,t).rgb); float lit=1.; vec3 c;
  if(uDunes>.5){ float g=smoothstep(.35,.65,ord.r)*step(q.y,1.); 
    float hz=exp(-d*7.); vec3 gr=A*uGa+B*uGb; gr=mix(gr,vec3(.014,.019,.034)*uGa+vec3(.30,.13,.075)*uGb,hz*.55);
    float wind=n2(vec2(q.x*7.-uT*.35,q.y*60.+uT*.2))*n2(vec2(q.x*22.-uT*.9,q.y*150.)); gr+=(vec3(.05,.062,.085)*uGa+vec3(.5,.24,.10)*uGb)*smoothstep(.36,.75,wind)*(1.-smoothstep(.04,.24,d))*.4;
    c=mix(sky(vec2(s.x,max(0.,(q.y-uSoft))),uGb),gr,g); N=mix(vec3(0.,0.,0.),N,g);
  } else {
    float k=ord.r; float pr=uP*1.06; lit=smoothstep(k,k+.012,pr); float fl=exp(-max(0.,pr-k)*26.)*step(k,pr)*step(uP,.999); if(uP<.999){ // glow in the air belongs to every lamp around it, so it is averaged over a disc
      float sf=0.,rot=h1(fc)*6.283; for(int i=0;i<8;i++){ float an=rot+float(i)*2.4, ra=.034*sqrt((float(i)+.5)/8.); float kk=texture(uO,t+vec2(cos(an)/uAsp,sin(an))*ra).r; sf+=smoothstep(kk,kk+.012,pr); }
      lit=mix(sf/8.,lit,smoothstep(.10,.55,max(B.r,max(B.g,B.b)))); }
    lit*=1.+1.6*fl; lit*=.94+.06*sin(uT*1.7+k*90.);
    c=A*uGa+B*uGb*lit;
  }
  // the lamp under the pointer
  vec3 Lp=vec3((uL.xy-s)*vec2(uAsp,1.),.0); float dl=length(Lp.xy); vec3 L=normalize(vec3(Lp.xy,.20+.10*(1.-d))); float at=1./(1.+dl*dl*26.);
  float nl=max(0.,dot(N,L)); float sp=pow(max(0.,dot(N,normalize(L+vec3(0.,0.,1.)))),26.);
  float al=.035+.9*dot(A,vec3(.33)); c+=uLc*uL.z*at*(nl*al*1.5+sp*.16*(1.-uDunes*.8))*(.35+d);
  float sa=uSh.x>.5?1.-s.y:s.x; float sh=mix(1.,uSh.w,smoothstep(uSh.y,uSh.z,sa))*mix(1.,uTop,smoothstep(.60,.86,s.y));
  c+=c*edge*1.8+edge*vec3(.03);
  c=pow(aces(c*mix(.45,1.,sh)),vec3(1./2.2))*mix(.10,1.,sqrt(sh))*uDim; vec2 vg=s-.5; c*=1.-dot(vg,vg)*.38; c+=(h1(fc+fract(uT)*61.)-.5)*.016; c=max(c,0.); o=vec4(c*m,m);
}`;
const FN = `${COMMON}
uniform sampler2D uA,uN; uniform float uAl,uBlur,uDim; uniform vec4 uL; uniform vec2 uC,uS; 
void main(){ vec2 t=vec2(v.x,1.-v.y); vec4 a=texture(uA,t,uBlur); if(a.a<.004) discard; vec3 N=normalize(texture(uN,t).rgb*2.-1.); vec3 c=dec(a.rgb);
  vec2 s=gl_FragCoord.xy/uR; vec2 lp=(uL.xy-s)*vec2(uR.x/uR.y,1.); vec3 H=normalize(normalize(vec3(lp,.32))+vec3(0.,0.,1.)); float k=max(0.,dot(N,H));
  c+=vec3(1.,.72,.45)*uL.z*(pow(k,60.)*1.1+pow(k,9.)*.10); 
  float sw=N.x*.75+N.y*.45+sin(uT*.32)*1.3; c+=vec3(.62,.74,1.)*exp(-sw*sw*46.)*.34;
  float e; float m=grainMask(gl_FragCoord.xy,e); c=pow(aces(c),vec3(1./2.2))*uDim; float al=a.a*uAl*m; o=vec4(c*al,al); }`;
const FB = `${COMMON}
void main(){ float e; float m=grainMask(gl_FragCoord.xy,e); vec2 s=v-vec2(.68,.55); vec3 c=vec3(.0016,.0018,.0030)+vec3(.011,.014,.024)*exp(-dot(s,s)*5.); c=pow(aces(c),vec3(1./2.2)); c+=(h1(gl_FragCoord.xy+fract(uT)*61.)-.5)*.014; o=vec4(max(c,0.)*m,m); }`;

export function init(site) {
  const S = site.S, html = document.documentElement;
  const canvas = document.createElement('canvas');
  canvas.id = 'world'; canvas.setAttribute('aria-hidden', 'true');
  document.getElementById('grains').after(canvas);
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
  if (!gl) { canvas.remove(); return; }
  const prog = (fs) => {
    const p = gl.createProgram();
    for (const [t, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); }
    gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('world shader: ' + gl.getProgramInfoLog(p) + gl.getAttachedShaders(p).map((s) => gl.getShaderInfoLog(s)).join());
    const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
    return { p, u };
  };
  const PS = prog(FS), PN = prog(FN), PB = prog(FB);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  /* textures: decoded off the main thread, uploaded one per frame, dropped two chapters away */
  let W = 0, H = 0, pr = 1, framing = 'd';
  const sets = new Map(); const queue = [];
  const files = (key, fr) => (key === 'nums' ? SCENES.receipts.nums.flatMap((n) => [[n, `num-${n}`], [`${n}n`, `num-${n}-n`]]) : ['a', 'b', 'n', 'o'].map((k) => [k, `${key}-${fr}-${k}`]));
  function need(key) {
    const id = key === 'nums' ? key : `${key}-${framing}`;
    let s = sets.get(id); if (s) return s;
    s = { id, tex: {}, left: 0, ready: false, w: 1, h: 1, dead: false }; sets.set(id, s);
    const fs = files(key, framing); s.left = fs.length;
    for (const [k, f] of fs) {
      fetch(`./media/world/${f}.webp`).then((r) => { if (!r.ok) throw new Error(f + r.status); return r.blob(); })
        .then((b) => createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))
        .then((bmp) => { if (s.dead) bmp.close(); else queue.push([s, k, bmp]); })
        .catch((e) => console.warn('world: texture failed', f, e));
    }
    return s;
  }
  function pump() {
    const j = queue.shift(); if (!j) return;
    const [s, k, bmp] = j; if (s.dead) { bmp.close(); return; }
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
    const near = k === 'o' && !s.id.startsWith('dunes');
    if (!near) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, near ? gl.NEAREST : gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, near ? gl.NEAREST : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (k === 'a' || s.id === 'nums') { s.w = bmp.width; s.h = bmp.height; }
    s.tex[k] = t; bmp.close(); if (--s.left === 0) s.ready = true;
  }
  const keyOf = (id) => { const c = SCENES[id]; return c ? (c.nums ? 'nums' : c.tex) : null; };
  let lastI = -1;
  function plan(i) {
    if (i === lastI) return; lastI = i;
    const keep = new Set();
    for (let d = -1; d <= 2; d++) { const s = site.secs[i + d]; const k = s && keyOf(s.id); if (k) { keep.add(k === 'nums' ? k : `${k}-${framing}`); need(k); } }
    for (const [id, s] of sets) if (!keep.has(id) && !id.startsWith('dunes')) { s.dead = true; for (const k in s.tex) gl.deleteTexture(s.tex[k]); sets.delete(id); }
  }
  function resize() {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    pr = Math.min(devicePixelRatio || 1, 1.5); const nw = Math.round(w * pr), nh = Math.round(h * pr);
    const fr = w / h < 0.9 ? 'm' : 'd'; if (fr !== framing) { framing = fr; lastI = -1; }
    if (nw !== W || nh !== H) { W = canvas.width = nw; H = canvas.height = nh; dirty = true; }
  }
  let dirty = true;
  new ResizeObserver(resize).observe(canvas); resize();

  /* the grain engine sleeps while an opaque scene covers it */
  let asleep = false, coveredFor = 0;
  function engineSleep(on) {
    const raw = site.engine && site.engine.raw; if (!raw || on === asleep) return;
    try { if (on) raw.pause(); else raw.resume(); asleep = on; } catch (e) { asleep = false; }
  }
  document.addEventListener('visibilitychange', () => { asleep = false; coveredFor = 0; });

  let odd = false, lastRev = -1, rev = 0, cur = null, T = 0, last = performance.now(), px = 0.7, py = 0.6, lam = 0, vx = 0, vy = 0, shown = false, pP = 0;
  const target = () => {
    const st = S.st; if (!st || !S.loaded) return { id: null, r: 0, u: 0, i: 0 };
    if (st.kind === 'hold') return { id: st.sec.id, r: SCENES[st.sec.id] ? 1 : 0, u: st.u, i: st.sec.i };
    const t = st.t, f = st.from, g = st.to, over = (s) => SCENES[s.id] && SCENES[s.id].over;
    if (t < 0.5) return { id: f.id, r: SCENES[f.id] ? 1 - smooth(remap(t, over(f) ? 0.05 : 0.02, 0.42)) : 0, u: 1, i: f.i };
    return { id: g.id, r: SCENES[g.id] ? smooth(remap(t, 0.56, 0.98)) : 0, u: 0, i: g.i };
  };
  const bind = (P, unit, name, tex) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(P.u[name], unit); };
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (document.hidden) return;
    const g = target(); plan(g.i); pump(); settlePhotos();
    if (S.overlay) g.r = 0; // the resume brings its own grains
    if (g.id !== cur) { if (rev < 0.02 || !SCENES[cur]) { cur = g.id; html.dataset.scene = cur || ''; rev = Math.min(rev, 0.02); pP = 0; } else g.r = 0; }
    const sc = SCENES[cur], set = sc && need(sc.nums ? 'nums' : sc.tex);
    const want = sc && set.ready && g.id === cur ? g.r : 0;
    rev += (want - rev) * (1 - Math.exp(-dt * (want > rev ? 5 : 9))); if (Math.abs(want - rev) < 0.003) rev = want;
    const vis = !!sc && rev > 0.002;
    if (vis !== shown) { shown = vis; canvas.classList.toggle('is-on', vis); }
    if (sc) canvas.classList.toggle('is-over', !!sc.over);
    coveredFor = vis && !sc.over && rev > 0.997 ? coveredFor + dt : 0; engineSleep(coveredFor > 0.25);
    if (!vis) return;
    if (!site.reduced) T += dt;
    // pointer lamp: follows the cursor or finger, drifts on its own when nobody is steering
    const has = S.ptr.has && S.ptr.x > -999; const ix = 0.5 + 0.34 * Math.sin(T * 0.31), iy = 0.52 + 0.2 * Math.sin(T * 0.47 + 1);
    const tx = has ? S.ptr.x / innerWidth : ix, ty = has ? 1 - S.ptr.y / innerHeight : iy; const k = 1 - Math.exp(-dt * (has ? 9 : 2));
    px += (tx - px) * k; py += (ty - py) * k; lam += ((has ? 1 : 0.55) - lam) * (1 - Math.exp(-dt * 4));
    vx += ((px - 0.5) - vx) * (1 - Math.exp(-dt * 3)); vy += ((py - 0.5) - vy) * (1 - Math.exp(-dt * 3));
    // the dunes share the frame with the live grains, so they draw every other frame
    odd = !odd; if (sc.over && odd && rev === want && rev === lastRev) return; lastRev = rev;
    readDim(); draw(sc, set, g.u);
  }
  // once an engine-drawn photo has settled, a finer layer of its own grains fades in over it
  const figs = [...document.querySelectorAll('.photo[data-anchor]')].filter((f) => !/^(monet|portrait)$/.test(f.dataset.anchor)).map((f) => {
    const src = f.querySelector('img'); const c = src.cloneNode(); c.removeAttribute('id'); c.alt = ''; c.className = 'ht set'; src.before(c); f.classList.add('photo-dots');
    return { f, form: f.dataset.anchor, on: false };
  });
  function settlePhotos() {
    const st = S.st; if (!st) return; const at = st.kind === 'hold' ? (st.t > 0.97 ? st.b : st.t < 0.03 ? st.a : null) : null;
    for (const g of figs) { const on = at === g.form; if (on !== g.on) { g.on = on; g.f.classList.toggle('is-set', on); } }
  }
  // on small screens the story scrolls over its scene: the lights go down while it passes
  let dim = 1, past = false;
  function readDim() {
    const s = site.secs.find((q) => q.id === cur); const y = window.scrollY;
    const a = s && typeof s.pinDist === 'number' && S.bp !== 'd' && !(SCENES[cur] && SCENES[cur].over) ? remap(y - (s.start + s.pinDist), 0, S.vh * 0.45) : 0;
    dim = 1 - 0.74 * smooth(a); const p = a > 0.1; if (p !== past) { past = p; html.classList.toggle('in-story', p); }
  }
  function common(P) { gl.useProgram(P.p); gl.uniform2f(P.u.uR, W, H); gl.uniform1f(P.u.uT, T); gl.uniform1f(P.u.uRev, rev); gl.uniform1f(P.u.uPR, pr); gl.uniform4f(P.u.uQ, 0, 0, 1, 1); }
  function draw(sc, set, u) {
    gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    const asp = W / H;
    if (sc.nums) {
      common(PB); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      common(PN); gl.uniform1f(PN.u.uDim, dim); gl.uniform4f(PN.u.uL, px, py, lam, 0);
      const st = S.st, p = st && st.zoom != null ? st.zoom : 0; pP = p; const m = framing === 'm';
      const cx = m ? 0.5 : 0.7, cy = m ? 0.6 : 0.55, sh = m ? 0.36 : 0.8; // height of a figure at rest, of the viewport
      for (let i = Math.min(sc.nums.length - 1, Math.floor(p) + 3); i >= Math.max(0, Math.floor(p)); i--) {
        const D = 1 + (i - p) * 3.6; if (D < 0.1) continue;
        const s = 1 / D, al = smooth(remap(D, 0.16, 0.62)) * Math.exp(-Math.max(0, D - 1) * 0.62) * (D > 1.02 ? smooth(remap(D, 12, 7)) : 1); if (al < 0.01) continue;
        const n = sc.nums[i], hh = sh * s, ww = hh * (set.w / set.h) / asp;
        const vxp = 0.5 + (cx - 0.5) * (m ? 1 : Math.pow(s, 0.55)), ox = (vxp - vx * 0.03 * s) * 2 - 1, oy = (0.5 + (cy - 0.5) * s - vy * 0.03 * s) * 2 - 1;
        gl.uniform4f(PN.u.uQ, ox, oy, ww, hh); gl.uniform1f(PN.u.uAl, al); gl.uniform1f(PN.u.uBlur, D < 0.7 ? (0.7 - D) * 7 : 0);
        bind(PN, 0, 'uA', set.tex[n]); bind(PN, 1, 'uN', set.tex[`${n}n`]); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      return;
    }
    const r = sc.run(site.reduced ? 0.95 : u), P = PS; common(P);
    const ta = set.w / set.h; let fx = 1, fy = 1; if (asp > ta) fy = ta / asp; else fx = asp / ta; const os = 0.94; // cover, a little overscan for the parallax
    gl.uniform2f(P.u.uFit, fx * os, fy * os); gl.uniform2f(P.u.uFoc, r.fx != null && framing === 'd' ? r.fx : 0.5, 0.5);
    const c = r.cam || 0, big = framing === 'm' ? 0.6 : 1;
    gl.uniform4f(P.u.uCam, (vx * 0.030 + (site.reduced ? 0 : Math.sin(T * 0.21) * 0.004)) * big, (vy * 0.022 + (site.reduced ? 0 : Math.cos(T * 0.17) * 0.003)) * big, 0.02 + c * 0.16, r.y || 0);
    gl.uniform1f(P.u.uGa, r.a); gl.uniform1f(P.u.uGb, r.b); pP = pP < 0 ? (r.p != null ? r.p : 1) : pP + ((r.p != null ? r.p : 1) - pP) * 0.12; gl.uniform1f(P.u.uP, r.p >= 1 && pP > 0.995 ? 1 : pP); gl.uniform1f(P.u.uSoft, set.hz || (framing === 'm' ? 0.55 : 0.6));
    gl.uniform4f(P.u.uL, px, py, lam, 0); gl.uniform3f(P.u.uLc, 1.0, 0.66, 0.36); gl.uniform1f(P.u.uDunes, sc.tex === 'dunes' ? 1 : 0); gl.uniform1f(P.u.uAsp, asp);
    const sh = (framing === 'm' ? sc.shM : sc.sh) || [0, 0, 1, 1]; gl.uniform1f(P.u.uDim, dim); gl.uniform1f(P.u.uLod, Math.max(0, Math.log2(set.w / 2 / 60))); gl.uniform1f(P.u.uTop, framing === 'd' && sc.top || 1); gl.uniform4f(P.u.uSh, sh[0], sh[1], sh[2], sh[3]);
    bind(P, 0, 'uA', set.tex.a); bind(P, 1, 'uB', set.tex.b); bind(P, 2, 'uN', set.tex.n); bind(P, 3, 'uO', set.tex.o);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); canvas.remove(); engineSleep(false); });
  need('dunes');
  site.world = { settle() { const g = target(); cur = g.id; rev = g.r; pP = -1; for (let i = 0; i < 60; i++) pump(); }, get rev() { return rev; }, get cur() { return cur; }, get asleep() { return asleep; }, get ready() { return [...sets].map(([k, s]) => `${k}:${s.ready}`); } };
  requestAnimationFrame(frame);
}
