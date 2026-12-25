// Hello again: his portrait as a relief made of sand. A loose galaxy of grains, lit by the last firefly, winds itself up into him;
// a studio light crosses the relief; then the wind takes him, and the sand comes down as the first dune of the sunrise.
// Seen from the front the relief is carved along the lines of sight, so it lies exactly on the photograph. The photograph itself only shows under the finger.
import { track, dust, PHOTO_GLSL, EXPOSURE } from './photo-grains.js';
const H = 4, W = (H * 559) / 762, PV = [0.04, 0.76, 0.3]; // the picture is 4 m high; the camera turns around the face
export default {
  id: 'ph-hello',
  async create(ctx) {
    const { THREE, phone, base, remap, smooth, clamp } = ctx; const TAB = document.documentElement.classList.contains('tab'), isTall = (a) => (TAB ? a < 0.95 : phone); // tablets pick their framing by the shape of the frame, live
    const [photo, tone, rel, seed] = await Promise.all([ctx.tex('media/w3/hello-photo.webp', { srgb: true, aniso: 4 }), ctx.tex('media/w3/hello-tone.webp'), ctx.tex('media/w3/hello-relief.png', { mip: false }), fetch(new URL('media/w3/hello-seed.json', new URL(base, location.href))).then((r) => r.json())]);
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(phone ? 50 : 34, 1, 0.1, 120);
    const F = (v) => ({ value: v }), V2 = (x, y) => F(new THREE.Vector2(x, y)), V3 = (x, y, z) => F(new THREE.Vector3(x, y, z)), V4 = (x, y, z, w) => F(new THREE.Vector4(x, y, z, w));

    /* where the grains rest: an even low discrepancy sequence, bent so that most of them land on the face and most of all on the eyes and mouth */
    const N = ctx.lean ? 76000 : phone ? 96000 : 120000, pos = new Uint16Array(N * 4); {
      const w = seed.w, h = seed.h, d = Uint8Array.from(atob(seed.d), (c) => c.charCodeAt(0)), row = new Float64Array(h + 1), cum = new Float64Array(h * (w + 1)); let tot = 0;
      for (let y = 0; y < h; y++) { let c = 0; for (let x = 0; x < w; x++) { cum[y * (w + 1) + x] = c; c += d[y * w + x]; } cum[y * (w + 1) + w] = c; tot += c; row[y + 1] = tot; }
      const find = (a, o, n, v) => { let lo = 0, hi = n; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (a[o + m] <= v) lo = m; else hi = m; } return lo; };
      for (let i = 0; i < N; i++) {
        if (i % 12000 === 11999 && ctx.rest) await ctx.rest(); // in slices, and never while the page is moving
        const p = ((0.5 + (i + 1) * 0.7548776662466927) % 1) * tot, y = find(row, 0, h, p), fy = (p - row[y]) / Math.max(1e-9, row[y + 1] - row[y]), o = y * (w + 1), q = ((0.5 + (i + 1) * 0.5698402909980532) % 1) * cum[o + w], x = find(cum, o, w, q), v = d[y * w + x] || 1, fx = (q - cum[o + x]) / v;
        pos[i * 4] = ((x + fx) / w) * 65535; pos[i * 4 + 1] = (1 - (y + fy) / h) * 65535; pos[i * 4 + 2] = Math.min(65535, 655350 / Math.sqrt(((N * v) / tot) * w * h * (W / H))); // the way to the next grain, in tenths of the picture width
      }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 4, true));

    /* the sand under the finger: damped springs. x how far open, y its speed, zw where the finger was from here */
    const R = 0.185 * W, rt = () => new THREE.WebGLRenderTarget(72, 98, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false }); let A = rt(), B = rt();
    const SU = { a: F(null), p: V2(0.5, 0.7), amt: F(0), dt: F(0), asp: V2(W / R, H / R) };
    const sim = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: SU, depthTest: false, depthWrite: false, vertexShader: 'out vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: `precision highp float; in vec2 v; out vec4 o; uniform sampler2D a; uniform vec2 p,asp; uniform float amt,dt;
      void main(){ vec4 s=texture(a,v); vec2 q=(v-p)*asp; float r=length(q), w=amt*(1.-smoothstep(.9,1.4,r)), n=fract(sin(dot(floor(gl_FragCoord.xy),vec2(12.9,78.2)))*4375.5);
        float k=w>s.x? 150.:mix(13.,30.,n), c=w>s.x? 17.:mix(5.,7.6,n); s.y+=(k*(w-s.x)-c*s.y)*dt; s.x=clamp(s.x+s.y*dt,-.2,1.12);
        float g=clamp(dt*(w*16.+(1.-clamp(s.x*3.,0.,1.))*25.*step(.001,amt)),0.,1.); s.zw=mix(s.zw,q*min(1.,2.5/max(r,.001)),g); o=s; }` })); sim.frustumCulled = false; const simS = new THREE.Scene(), simC = new THREE.Camera(); simS.add(sim);

    const U = { uPhoto: F(photo), uTone: F(tone), uRel: F(rel), uSim: F(A.texture), uSize: V2(W, H), uExp: F(EXPOSURE), uT: F(0), uLife: F(1), uPx: F(700), uCap: F(30), uEye: V3(PV[0], PV[1], 7), uPv: V3(...PV), uDepth: F(seed.relief * W * 0.85), uR: F(R), uG: F(1), uL: F(0), uKey: V3(-0.6, 0.4, 0.7), uSweep: F(0), uTap: V4(0.5, 0.7, 99, 0), uTilt: F(null), uGal: V4(9, 1, 0, 0), uBloom: F(0.12), uSand: V3(0.3, -1.75, -3.6) };
    { const m = new THREE.Matrix3(), e = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.42, 0, -0.30)); m.setFromMatrix4(e); U.uTilt.value = m; }
    const HOME = `uniform vec2 uSize; uniform vec3 uEye; uniform float uDepth; vec3 home(vec2 uv,float d){ vec3 h=vec3((uv-.5)*uSize,0.); return uEye+(h-uEye)*(1.-uDepth*d/uEye.z); }`;
    const DUNE = `float dune(vec2 p){ float c=p.x*.34-.35; float z=p.y+1.6+1.1*sin(p.x*.42+.4); float r=z>0.? exp(-z*z*.16):exp(-z*z*.9); return (1.15-.055*c*c*2.2)*r+.22*sin(p.x*.5+1.)+.028*sin(p.y*15.+3.*sin(p.x*1.3)+p.x*2.); }`;
    const grains = new THREE.Points(geo, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, alphaToCoverage: true,
      vertexShader: `precision highp float; out vec3 vc; flat out vec3 vk; uniform sampler2D uTone,uRel,uSim; uniform mat3 uTilt; uniform vec4 uGal,uTap; uniform vec3 uPv,uKey,uSand; uniform float uT,uLife,uPx,uCap,uR,uG,uL,uSweep; ${HOME} ${DUNE}
      vec4 rnd(uint n){ uvec4 v=uvec4(n,n*3u+7u,n*5u+11u,n*7u+13u)*1664525u+1013904223u; v.x+=v.y*v.w; v.y+=v.z*v.x; v.z+=v.x*v.y; v.w+=v.y*v.z; v^=v>>16u; v.x+=v.y*v.w; v.y+=v.z*v.x; v.z+=v.x*v.y; v.w+=v.y*v.z; return vec4(v>>8u)/16777216.; }
      vec3 flow(vec3 p){ float t=uT*uLife; return vec3(sin(p.y*1.7+p.z*1.1+t*.31)+.5*sin(p.z*3.1-t*.23),sin(p.z*1.9+p.x*1.3-t*.27)+.5*sin(p.x*2.7+t*.2),sin(p.x*1.6+p.y*1.2+t*.25)+.5*sin(p.y*2.9-t*.3)); }
      void main(){ vec4 r=rnd(uint(gl_VertexID)); float sp=position.z*.1, fr=smoothstep(.0068,.0125,sp); vec2 uv=position.xy+(r.zw-.5)*max(0.,sp-.0045)*2.2; sp=min(sp,.0068)*uSize.x; float T=texture(uTone,uv).r, keep=smoothstep(.03,.085,T); if(keep<=0.){ gl_Position=vec4(2.,2.,2.,1.); gl_PointSize=1.; return; }
        vec3 m=texture(uRel,uv).rgb; vec3 n=vec3(m.gb*2.-1.,0.); n.z=sqrt(max(.02,1.-dot(n.xy,n.xy))); vec3 h=home(uv,m.r+.012*(r.w-.2)); float s=sp*mix(.61,.74,T)*(.84+.32*r.w)*keep, st=1.;

        // the studio light: a wide key that travels, a cool rim from behind on both sides
        vec3 nj=normalize(n+(r.xyz-.5)*.45); float kd=clamp((dot(nj,uKey)+.30)/1.30,0.,1.); float sw=exp(-pow((h.x+h.y*.35-uSweep)/.62,2.)); float lum=pow(T,2.1);
        vec3 col=vec3(1.,.975,.94)*(lum+.004)*(.20+.55*kd+.40*sw*kd); float rim=pow(1.-n.z,2.2); col+=vec3(.58,.66,.82)*rim*(.05+.12*lum)*(.55+.45*sign(n.x)*sign(-uKey.x))*1.3;
        float gl=step(.972,r.z)*pow(max(0.,dot(normalize(n+(r.wxy-.5)*1.3),normalize(uKey+vec3(0.,0.,1.)))),30.); col+=vec3(1.,.96,.9)*gl*T*T*1.3;

        vec3 p=h; float t=uT*uLife; p+=((r.zxy-.5)*vec3(.34,.30,.5)-vec3(0.,.30*r.y*r.y,0.)+flow(h+r.xyz)*.03)*fr*fr; col*=1.-.45*fr*r.y; // the bust runs out into loose sand
       
        p+=n*.010*sin(t*.9+h.y*1.3+h.x*.8)*(.4+r.y); p+=(r.xyz-.5)*.006*sin(t*(1.+r.x)+r.y*40.); // it breathes
        // a few let go of the shoulders and fall
        if(r.w>.955&&uv.y<.46&&uv.y>.2&&texture(uTone,uv+vec2(0.,.028)).r<.05){ float q=fract(t*(.05+.06*r.x)+r.y); p+=vec3(sign(uv.x-.5)*(.12*q+.55*q*q*r.z)+.10*q,.03*q-2.3*q*q,-.05-.5*q*r.x); s*=1.1*smoothstep(0.,.06,q)*(1.-smoothstep(.6,1.,q)); col=vec3(.42,.43,.46)*(.25+.75*r.z); }

        // the tap: one hard ring runs out through the relief, the sand rings after it and settles
        if(uTap.w>0.){ vec2 q=(uv-uTap.xy)*uSize; float dd=length(q), ph=uTap.z*3.1-dd; if(ph>-.2){ float a=uTap.w*exp(-dd*.28), f=exp(-ph*ph*34.), w=ph>0.? sin(ph*7.5)*exp(-ph*1.7):0.; vec2 u=q/(dd+.02); p.z+=a*(ph>0.? .34*exp(-ph*1.5)*(.5-.5*cos(ph*7.5))+.42*f*r.x*r.x*r.x*r.x:.42*f*r.x*r.x*r.x*r.x); p.xy+=u*a*(.05*f*(.3+r.y)+.028*w); col*=1.+a*(1.5*f+.55*max(w,0.)); } }

        // the finger: sand pushed out to a ring, lifted, turning
        vec4 fs=texture(uSim,uv); float op=fs.x, oa=max(op,0.); if(oa>.002||op<-.002){ vec2 q=fs.zw/(length(fs.zw)+1e-3); float ja=(r.x-.5)*1.1, rl=length(fs.zw); q=mat2(cos(ja),sin(ja),-sin(ja),cos(ja))*q; float push=max(0.,1.04-rl*.66); p.xy+=q*uR*push*op*(.92+.44*r.y*r.y); p.xy+=vec2(-q.y,q.x)*uR*oa*(.10+.10*sin(t*1.1+r.z*6.283))*(.4+push); p.z+=uR*oa*(.10+.62*r.w*r.w*r.w)*(1.+.25*sin(t*1.7+r.x*6.283)); s*=1.-.28*oa; col*=1.+.35*oa; }

        // arriving: a slow galaxy of loose sand with the light of the firefly in its heart. It winds up and closes into him
        float shirt=smoothstep(.62,.80,T)*smoothstep(.50,.47,uv.y); float g=clamp(uG*1.70-r.x*.26-r.y*.10-.34*shirt-.06*smoothstep(.45,.2,uv.y)*(1.-shirt),0.,1.), e=g*g*g*(g*(g*6.-15.)+10.);
        if(e<.9995){ float q=pow(r.z,.72), rad=uGal.x*(.03+.97*q), an=floor(r.w*2.)*3.14159+2.3*log(.12+q*1.9)+(fract(r.w*2.)-.5)*(.55+1.5*r.y*r.y)+t*.05/(.25+q)+uGal.z+3.4*e; float th=(r.x+r.y-1.)*uGal.x*(.07+.20*exp(-q*q*14.));
          vec3 c=uTilt*vec3(cos(an)*rad,th,sin(an)*rad*.96)*uGal.y; float o=1.-e; p=mix(uPv+c*o*(.55+.45*o),p,e)+flow(p*1.4+r.xyz)*.16*o*e*4.*o;
          float arm=fract(r.w*2.+r.x*.35); vec3 tint=mix(vec3(.05,.42,.50),vec3(.95,.20,.085),step(.62,arm)); tint=mix(tint,vec3(1.,.80,.60),step(.88,r.y)); tint=mix(tint,vec3(1.,.62,.28)*1.5,exp(-q*q*22.)); tint*=.30+1.5*r.x*r.x*r.x; col=mix(tint*(1.-.75*shirt*smoothstep(.2,.6,e)),col,smoothstep(.35,.98,e)*mix(1.,smoothstep(.90,1.,e),shirt)); // head and shoulders first, the white shirt last and quietly: no half formed frame reads as something else
          s=mix(.0085*(.45+1.5*r.y*r.y*r.y),s,smoothstep(.3,1.,e)); }

        // leaving: the wind takes the far shoulder first, and all of him comes down as a dune
        if(uL>0.){ float cl=.5+.25*sin(uv.x*9.+uv.y*5.)+.25*sin(uv.y*17.-uv.x*7.+1.3), l=clamp(uL*1.95-.46*(1.-uv.x)-.14*cl-.40*pow(r.x,.8),0.,1.); if(l>0.){ float a=l*l; vec3 fl=p+vec3((.5+1.6*r.y)*l+3.2*a,(r.z*1.5-.45)*l-.5*a+.15*sin(l*9.+uv.y*8.),(r.w-.35)*1.6*l)+flow(p*1.1+vec3(-l*3.,0.,r.x*2.))*(.10+.45*l)*l;
            vec2 g2=vec2((r.y+r.z-1.)*uGal.w,-1.0+(r.x+fract(r.x*91.7+r.w)-1.)*3.8); g2.x+=fract(t*.02+r.w)*.6; float dy=dune(g2), ex=.05; vec3 dn=normalize(vec3(dy-dune(g2+vec2(ex,0.)),ex,dy-dune(g2+vec2(0.,ex)))); float loose=step(.90,r.w); vec3 S=uSand+vec3(g2.x,dy+loose*(.04+.5*r.z*r.z*r.z),g2.y); S.x+=loose*sin(t*.5+r.y*20.)*.3;
            float k=smoothstep(.30,1.,l); p=mix(fl,S,k); st=1.+3.*smoothstep(0.,.3,l)*(1.-k)*(.4+r.z)+1.4*loose*k; s=mix(s,.0092*(.6+.7*r.y),k);
            vec3 cd=vec3(.95,.36,.20)*(.05+.75*pow(max(0.,dot(dn,normalize(vec3(.25,.30,-1.)))),1.3))+vec3(.40,.46,.62)*(.03+.34*pow(max(0.,dot(dn,normalize(vec3(-.8,.55,.35)))),1.5)); cd*=.75+.5*r.z; col=mix(mix(col,col*vec3(1.05,.72,.46)+vec3(.10,.045,.02)*l,smoothstep(0.,.35,l)),cd,k); } }

        vec4 mv=modelViewMatrix*vec4(p,1.); float z=-mv.z, nk=smoothstep(.25,1.1,z); if(z<.26){ gl_Position=vec4(2.,2.,2.,1.); gl_PointSize=1.; return; }
        float px=2.*s*st*uPx/z*nk, mn=1.35*st; if(px<mn){ float q=px/mn; col*=q*q; px=mn; } px=min(px,uCap*st); gl_Position=projectionMatrix*mv; gl_PointSize=px+1.; vc=col; vk=vec3(px*.5,st,r.x); }`,
      fragmentShader: `precision highp float; in vec3 vc; flat in vec3 vk; out vec4 o; void main(){ vec2 q=(gl_PointCoord*2.-1.)*(vk.x+.5)/vk.x; q.y=-q.y; float an=-.10+.2*vk.z; if(vk.y>1.01) q=vec2(q.x*.995-q.y*an,(q.x*an+q.y*.995)*vk.y); float r=length(q), e=vk.x/vk.y; float al=clamp((1.-r)*e+.5,0.,1.); if(al<.08) discard;
        float nz=sqrt(max(0.,1.-r*r)), big=smoothstep(1.6,5.,e); float sh=mix(1.,.40+.62*nz+.34*max(0.,dot(vec3(q,nz),vec3(-.42,.70,.57)))+.5*pow(max(0.,dot(vec3(q,nz),vec3(-.27,.45,.85))),18.),big); o=vec4(vc*sh,al); }` })); grains.frustumCulled = false; grains.renderOrder = 2; scene.add(grains);

    /* the photograph, on the same relief. At rest only its shade is there, to close the gaps between the grains */
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 56, 76), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, alphaToCoverage: true, vertexShader: `uniform sampler2D uRel; ${HOME} out vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(home(uv,texture(uRel,uv).r-.02),1.); }`,
      fragmentShader: `precision highp float; in vec2 v; out vec4 o; uniform sampler2D uPhoto,uSim,uTone; uniform float uExp,uG,uL,uBloom; ${PHOTO_GLSL}
      void main(){ float m=smoothstep(.02,.075,texture(uTone,v).r); vec2 be=vec2((v.x-.508)/.522,max(0.,.4226-v.y)/.433); float ed=length(be); float live=smoothstep(.93,1.,uG)*(1.-smoothstep(0.,.12,uL)); float a=texture(uSim,v).x*live, n=fract(sin(dot(floor(v*vec2(300.,409.)),vec2(12.9,78.2)))*4375.5); a=smoothstep(-.10,.10,a*1.35-.22-n*.72); m*=live*mix(smoothstep(.98,.55,ed),smoothstep(1.03,.90,ed)*step(.004,min(v.x,min(v.y,1.-v.x))),a); if(m<.06) discard;
        vec3 u=vec3(pow(textureLod(uTone,v,3.5).r,2.2)*.16); vec3 c=a>.001? max(unTone(texture(uPhoto,v).rgb)-uBloom*.6*unTone(textureLod(uPhoto,v,6.).rgb),0.):u; o=vec4(mix(u,c,a),m); }` })); plate.frustumCulled = false; plate.renderOrder = 1; scene.add(plate);

    /* the dark he stands in: teal night left over from the marsh, a breath of light behind his head, then the first red of the morning */
    const BU = { uTan: V2(1, 1), uOff: V2(0, 0), uBasis: F(new THREE.Matrix3()), uCore: V3(0, 0, 0), uK: V3(0, 0, 0), uHo: F(0) };
    const back = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: BU, depthTest: false, depthWrite: false, vertexShader: 'out vec2 q; void main(){ q=position.xy; gl_Position=vec4(position.xy,1.,1.); }', fragmentShader: `precision highp float; in vec2 q; out vec4 o; uniform vec2 uTan,uOff; uniform mat3 uBasis; uniform vec3 uCore,uK; uniform float uHo;
      void main(){ vec3 d=normalize(uBasis*vec3((q-uOff)*uTan,-1.)); vec2 c=(q-uCore.xy)*uTan; float r=length(c); vec3 col=vec3(.0022,.0028,.0046);
        col+=vec3(.004,.030,.038)*exp(-abs(d.y+.05)*3.2)*uK.x; col+=(vec3(1.,.55,.20)*(.55*exp(-r*r*90.)+.10*exp(-r*9.))+vec3(.03,.012,.005)*exp(-r*3.))*uCore.z;
        col+=vec3(.0085,.0115,.0185)*exp(-dot(c*vec2(1.,.75),c*vec2(1.,.75))*11.)*uK.y; float y=d.y-uHo; col+=(vec3(.105,.022,.014)*exp(-max(y,0.)*8.)+vec3(.011,.0075,.020)*exp(-max(y,0.)*2.2))*uK.z*(y<0.? exp(y*14.):1.); o=vec4(col,1.); }` })); back.frustumCulled = false; back.renderOrder = -10; scene.add(back);
    const air = dust(ctx, { n: phone ? 420 : 700, box: [9, 7, 12], color: [0.6, 0.62, 0.7], gain: 0.8, size: 0.006, wind: [0.1, -0.03, 0.02] }); air.mesh.renderOrder = -5; air.mesh.material.transparent = false; // drawn first, so it only ever hangs behind him
    scene.add(air.mesh);

    /* the ride: one long turn around him that never stops */
    const az = track([[-1, 0.86], [-0.5, 0.5], [0, 0.19], [0.5, 0.02], [1, -0.14], [1.5, -0.24], [2, -0.34]]), el = track([[-1, 0.32], [-0.5, 0.18], [0, 0.05], [1, -0.02], [1.5, 0.03], [2, 0.1]]), dk = track([[-1, 1.95], [-0.5, 1.5], [0, 1.12], [0.5, 0.985], [1, 0.86], [1.5, 0.73], [2, 0.58]]);
    const gk = track([[-1, 0.0], [-0.62, 0.12], [-0.28, 0.54], [0.05, 1], [2, 1]]), lk = track([[-1, 0], [0.98, 0], [1.25, 0.3], [1.6, 0.8], [2, 1.12]]), sh = track([[-1, 0], [-0.55, 0.3], [0, 1], [2, 1]]), px = track([[-1, 0], [0.9, 0], [1.4, 0.25], [2, 0.9]]), pz = track([[-1, 0], [0.9, 0], [1.4, -0.35], [2, -1.5]]), py = track([[-1, 0], [0.9, 0], [1.4, -0.35], [2, -0.9]]), roll = track([[-1, 0.16], [-0.4, 0.05], [0, 0], [1, 0], [1.6, -0.035], [2, -0.02]]);
    const P = new THREE.Vector3(), m3 = new THREE.Matrix3(), ray = new THREE.Raycaster(), nd = new THREE.Vector2(); let pend = 0, busy = 0, open = 0, first = true, lastS = -9, tt = 99;
    const view = { enabled: true, fullWidth: 1, fullHeight: 1, offsetX: 0, offsetY: 0, width: 1, height: 1 }; camera.view = view; // a shift lens: he stands off centre without being seen from the side
    const hit = (x, y) => { nd.set(x, y); camera.updateMatrixWorld(); ray.setFromCamera(nd, camera); const o = ray.ray.origin, d = ray.ray.direction, z = U.uDepth.value * 0.62, t = (z - o.z) / d.z; if (!(t > 0)) return null; const E = U.uEye.value, k = 1 - z / E.z, X = E.x + (o.x + d.x * t - E.x) / k, Y = E.y + (o.y + d.y * t - E.y) / k; return [X / W + 0.5, Y / H + 0.5]; };
    const inside = (q) => q && q[0] > -0.03 && q[0] < 1.03 && q[1] > -0.03 && q[1] < 1.03;
    return {
      scene, camera, bloom: 0.12, exposure: EXPOSURE, cutIn: [0.52, 0.6], /* the dawn opens where the sand is blowing, never on his face */ cutOut: [0.96, 0.56], life: [0.022, 0.1],
      pre(r) {
        if (first) { const o = r.getRenderTarget(); r.setRenderTarget(A); r.clear(); r.setRenderTarget(B); r.clear(); r.setRenderTarget(o); first = false; }
        if (busy <= 0) { pend = 0; return; } const old = r.getRenderTarget(); let n = Math.min(24, Math.ceil(pend / 0.03)); const dt = n ? pend / n : 0; for (; n > 0; n--) { SU.a.value = A.texture; SU.dt.value = dt; r.setRenderTarget(B); r.render(simS, simC); [A, B] = [B, A]; } pend = 0; U.uSim.value = A.texture; r.setRenderTarget(old);
      },
      tap(x, y) { const q = hit(x, y); if (!inside(q) || U.uL.value > 0.1 || U.uG.value < 0.9) return false; U.uTap.value.set(q[0], q[1], 0, 1); tt = 0; return true; },
      update(f) {
        const { s, t, ptr } = f, tall = isTall(f.aspect), fv = tall ? 50 : 34, a = f.aspect, tn = Math.tan((fv * Math.PI) / 360); camera.fov = fv;
        const D0 = Math.max(H / (tall ? 0.73 : 0.92) / (2 * tn), W / (tall ? 0.96 : 0.46) / (2 * tn * a)), k = sh(s), nx = (tall ? 0 : 0.36) * k + 0.04 * (1 - k), ny = (tall ? 0.33 : 0.27) * k + 0.2 * (1 - k); view.offsetX = -nx / 2; view.offsetY = ny / 2; camera.updateProjectionMatrix(); U.uEye.value.z = PV[2] + D0;
        const life = f.reduced ? 0 : 1, A1 = az(s) + ptr.sx * ptr.on * 0.045 + 0.012 * Math.sin(t * 0.23) * life, E1 = el(s) - ptr.sy * ptr.on * 0.03, D = D0 * dk(s); P.set(PV[0] + px(s), PV[1] + py(s), PV[2] + pz(s)); camera.position.set(P.x + Math.sin(A1) * Math.cos(E1) * D, P.y + Math.sin(E1) * D, P.z + Math.cos(A1) * Math.cos(E1) * D); camera.rotation.set(-E1, A1, roll(s), 'YXZ'); camera.updateMatrixWorld();
        const G = clamp(gk(s)), L = Math.max(0, lk(s)); U.uG.value = G; U.uL.value = L; U.uT.value = t; U.uLife.value = life; U.uPx.value = f.h * 0.5 * camera.projectionMatrix.elements[5]; U.uCap.value = f.h * 0.026; U.uGal.value.x = tall ? 7.4 : 9.5; U.uGal.value.w = tall ? 5.6 : 9;
        const lt = clamp((s + 0.25) / 1.4), la = -1.15 + 2.0 * lt + 0.12 * Math.sin(t * 0.3) * life; U.uKey.value.set(Math.sin(la), 0.42, Math.cos(la) * 0.95).normalize(); U.uSweep.value = -1.9 + 4.2 * lt + 0.15 * Math.sin(t * 0.37) * life;
        // the finger
        const q = ptr.on > 0.03 && !ptr.ghost ? hit(ptr.sx, ptr.sy) : null, ready = smooth(remap(G, 0.9, 1)) * (1 - remap(L, 0, 0.12)); if (inside(q) && ready > 0) { SU.p.value.set(q[0], q[1]); SU.amt.value = Math.min(1, ptr.on * 1.3) * ready; busy = 4; } else { SU.amt.value = 0; busy -= f.dt; }
        open += (Math.max(SU.amt.value, busy > 2.6 ? 0.6 * ready : 0) - open) * (1 - Math.exp(-6 * f.dt)); this.bloom = 0.12 - 0.112 * open; U.uBloom.value = this.bloom; // the glow steps back, so the photograph keeps its blacks
        pend = Math.min(0.1, pend + f.dt); if (Math.abs(s - lastS) > 0.08 && busy > 0) pend = 0.7; lastS = s; tt += f.dt; U.uTap.value.z = tt; U.uTap.value.w = tt < 5 ? 1 - remap(L, 0, 0.1) : 0;
        // the backdrop
        BU.uTan.value.set(tn * a, tn); BU.uOff.value.set(nx, ny); BU.uBasis.value.setFromMatrix4(camera.matrixWorld); const nv = smooth(remap(s, 0.98, 1.6)); BU.uCore.value.set(nx, ny, 1.0 * (1 - smooth(remap(G, 0.2, 0.95)))); BU.uK.value.set(1 - smooth(remap(s, -0.8, 0)), smooth(remap(G, 0.5, 1)) * (1 - nv), nv);
        plate.visible = G > 0.92 && L < 0.12; air.update(f, camera);
      },
    };
  },
};
