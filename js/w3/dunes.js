// The opening. His name is a monument: stone letters that rise out of a dune at night, sand pouring off their shoulders.
// Then the scroll takes the lens in low, through the arch of one letter, up the slip face, through another and over the crest.
import { makeLand, flight, keys } from './dunes-land.js';
import { makeName, SHADE, DUR } from './name3d.js';
export default {
  id: 'dunes',
  async create(ctx) {
    const { THREE, phone, smooth, remap, lerp, clamp } = ctx; const TAB = document.documentElement.classList.contains('tab'), isTall = (a) => (TAB ? a <= 1 : phone && a < 1.1); // screens pick their framing by the shape of the frame, live
    const shapes = fetch(new URL('media/w3/name3d-shapes.json', new URL(ctx.base || './', location.href))).then((r) => r.json());
    const MOON = isTall(innerWidth / innerHeight) ? [-0.17, -0.985] : [-0.42, -0.9]; // behind the name, so its shadow comes down the sand to the lens
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(phone ? 60 : 40, 1, 0.12, 1700);
    const L = makeLand(ctx, { seed: 2, D: [0.1, 0.995], center: [0, -158], lam: 100, amp: 0.21, warpK: 0.45, und: 0.3, k0: [0.78, 0.03], amp1: 0.1, L1: MOON, L2: [0.75, 0.66], stars: phone ? 3800 : 5600, mw: phone ? [0.62, 0.36, 0.7] : [0.2, 0.72, 0.66], wind: 1000, ...SHADE }); const U = L.U; scene.add(L.group);
    const [N] = await Promise.all([shapes.then((d) => makeName(ctx, L, d)), L.ready]); scene.add(N.group);
    const dir = (v, az, el) => { const l = Math.hypot(az[0], az[1]), c = Math.cos(el); v.set((az[0] / l) * c, Math.sin(el), (az[1] / l) * c); };
    dir(U.uL1.value, MOON, 0.3); dir(U.uL2.value, [0.75, 0.66], 0.12); U.uSoft.value.set(0.035, 0.07);
    U.uC1.value.set(0.38, 0.54, 0.9).multiplyScalar(1.15); U.uC2.value.set(1, 0.6, 0.34).multiplyScalar(0.1); U.uAmb.value.set(0.019, 0.026, 0.05); U.uAmb2.value.set(0.01, 0.01, 0.014); U.uNear.value.set(0.5, 2, 34);
    U.uAlb.value.set(0.56, 0.47, 0.4); U.uAlb2.value.set(0.36, 0.29, 0.25); U.uRim.value.set(0.42, 0.55, 0.85).multiplyScalar(0.3);
    U.uZen.value.set(0.0018, 0.0028, 0.0072); U.uMid.value.set(0.0045, 0.007, 0.017); U.uHor.value.set(0.02, 0.03, 0.058); U.uSky.value.set(3.6, 0.18, 0.85, 14);
    U.uGd.value.set(0.2, 9, -0.98); U.uGa.value.set(1, 0.5, 0.2).multiplyScalar(0.05); U.uSun.value.copy(U.uL1.value); U.uSg.value.set(0.42, 0.55, 0.85).multiplyScalar(0.05);
    U.uMw.value = 0.05; U.uFog.value.set(0.0018, 0.02, 3.2, 1); U.uVeil.value.set(0.42, 0.55, 0.85).multiplyScalar(0.16); U.uVeil2.value.set(0.05, 0.04, 0.034); U.uStream.value = 0.16; U.uGl.value = 4;
    U.uKd.value.set(-0.74, 0.52, 0.5).normalize(); U.uKc.value.set(0.74, 0.88, 1.14).multiplyScalar(1.1); U.uFill.value.set(0.02, 0.022, 0.03);
    // shooting star: a tapered streak drawn straight in screen space behind the dunes
    const mU = { uA: { value: new THREE.Vector4() }, uK: { value: 0 }, uAs: U.uAs, uW: { value: 0.004 }, uL: { value: 10 } };
    const met = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: mU, ...L.add, depthTest: true, vertexShader: `out vec2 q; uniform vec4 uA; uniform float uAs,uW; void main(){ vec2 a=uA.xy*vec2(uAs,1.), b=uA.zw*vec2(uAs,1.), d=b-a; float l=max(1e-4,length(d)); d/=l; vec2 n=vec2(-d.y,d.x); q=vec2(position.x*.5+.5,position.y); vec2 p=mix(a-d*.02,b+d*.03,q.x)+n*q.y*uW*6.; q.x=(q.x*(l+.05)-.02)/l; gl_Position=vec4(p/vec2(uAs,1.),.99999,1.); }`,
      fragmentShader: `precision highp float; in vec2 q; out vec4 o; uniform float uK,uL; void main(){ float x=clamp(q.x,0.,1.), t=pow(x,2.6); float w=mix(.03,.09,x); float c=exp(-q.y*q.y/(w*w)*1.2), h=exp(-(q.y*q.y+pow((q.x-1.)*uL,2.))*42.)+.12*exp(-(q.y*q.y+pow((q.x-1.)*uL,2.))*7.); float e=smoothstep(1.03,1.,q.x); o=vec4((mix(vec3(.45,.75,1.),vec3(1.,.97,.9),t)*c*t*2.4*e+vec3(1.,.95,.85)*h*5.)*uK,1.); }` })); met.frustumCulled = false; met.renderOrder = 8; scene.add(met);
    // the first light: the dark opens from the centre of the frame
    const iU = { uR: { value: 0 }, uAs: U.uAs }; const iris = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: iU, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, vertexShader: 'out vec2 q; void main(){ q=position.xy; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'precision highp float; in vec2 q; out vec4 o; uniform float uR,uAs; void main(){ float d=length(q*vec2(min(uAs,1.),1./max(uAs,1.))*vec2(1.,min(1.,1.))); float m=smoothstep(uR,uR*.35-.06,d); o=vec4(vec3(m),1.); }' })); iris.frustumCulled = false; iris.renderOrder = 30; scene.add(iris);
    let shot = null; const fire = (t, x, y, dirx, k) => { shot = { t, x, y, dx: dirx, k }; };

    /* where the letters stand: solved from the frame, so the full name fits with its margins on any screen */
    const crestZ = (x) => { let a = -115, b = -60; for (let i = 0; i < 26; i++) { const m = (a + b) / 2, c = L.crest(x, m); if (c.n * 10 + c.t - c.c > 0) b = m; else a = m; } return (a + b) / 2; };
    const S1 = 0.8, S2 = 1.1; let fr = null; // S1: inside the arch in the front row, S2: inside the arch on the crest
    const frame = (aspect, h) => {
      const tall = isTall(aspect), fov = tall ? (TAB ? 55 : 60) : 40, tv = Math.tan((fov * Math.PI) / 360), key = tall + aspect.toFixed(3) + (h | 0); if (fr && fr.key === key) return fr;
      const cssW = innerWidth || 390, mx = 1 - 2 * (phone ? 17 / cssW : TAB ? 0.05 : 0.048), y0 = 2.75, pit = tall ? -0.012 : 0.1, cp = Math.cos(pit), sp = Math.sin(pit);
      const ndc = (x, y, z) => { const dy = y - y0, dz = -z, w = dz * cp + dy * sp; return [x / w / (tv * aspect), (dy * cp - dz * sp) / w / tv]; };
      const crestY = (x) => L.H(x, crestZ(x));
      const onCrest = (s) => (x) => { const z = crestZ(x); return [crestY(x) - 0.055 * 10 * s - 0.35, z - 0.45 * s, -Math.atan((crestZ(x + 3) - crestZ(x - 3)) / 6) * 0.8]; };
      const valley = (z0, yaw) => (s) => (x) => { const z = z0 + x * -Math.tan(yaw); return [Math.min(L.H(x, z), L.H(x, z + 2)) - 0.03 * 10 * s, z, yaw]; };
      const fit = (ls, W, mk, lo, hi, top) => { let s = 1, x0 = -W / 2; for (let k = 0; k < 14; k++) { const at = mk(s), A = ls[0], Z = ls[ls.length - 1]; const p = (o, lx) => { const x = x0 + o.cx * s, [y, z, yw] = at(x); return ndc(x + lx * s * Math.cos(yw) + 1.15 * s * Math.sin(yw), y, z - lx * s * Math.sin(yw) + 1.15 * s)[0]; }; const l = p(A, A.x0), r = p(Z, Z.x1); let g = (hi - lo) / (r - l); if (top != null) { const m = Math.max(...ls.map((o) => { const x = x0 + o.cx * s, [y, z] = at(x); return ndc(x, y + o.hi * s, z + 1.15 * s)[1]; })), b = ndc(x0 + W * s * 0.5, at(x0 + W * s * 0.5)[0], at(x0 + W * s * 0.5)[1])[1]; if (m > top) g = Math.min(g, (top - b) / (m - b)); } const c = x0 + (W * s) / 2; s *= g; const w = -at(c)[1]; x0 = c + ((lo + hi) / 2 - (l + r) / 2) * w * tv * aspect * 0.95 - (W * s) / 2; } return { x0, s, at: mk(s) }; };
      const [A, B] = N.words; let spec, gate1 = null, gate2, over = 0;
      if (tall) {
        const a = fit(A.l, A.W, onCrest, -mx, mx, phone ? 0.75 : 0.72); const base = Math.min(...A.l.map((o) => { const x = a.x0 + o.cx * a.s; return ndc(x, crestY(x), crestZ(x))[1]; })); const b = fit(B.l, B.W, valley(-55, -0.05), -mx, mx, base - 0.035); spec = [a, b]; gate1 = B.l[5]; gate2 = A.l[4]; over = Math.max(B.l[5].hi, B.l[4].hi) * b.s;
      } else { // one line along the crest
        const gap = 1.9, ls = [...A.l, ...B.l.map((o) => ({ ...o, cx: o.cx + A.W + gap }))]; const f = fit(ls, A.W + gap + B.W, onCrest, -mx, mx, 0.8); spec = [f, { x0: f.x0 + (A.W + gap) * f.s, s: f.s, at: f.at }]; gate2 = B.l[1];
      }
      N.place(spec, gate2.x); U.uGate.value.set(gate2.x, 0); const g2x = gate2.x, g2z = crestZ(g2x), g1x = gate1 ? gate1.x : 0, g1z = gate1 ? U.uA.value[gate1.i].z : -56;
      const hd = tall ? (g2x - g1x) / (g1z - g2z) : 0; // the line from one arch to the next
      const zK = keys([[-1, 78], [0, 0], [S1 / 2, g1z * 0.5], [S1, g1z], [S2, g2z], [1.5, g2z - 31], [2, g2z - 62]]);
      const xK = tall ? keys([[-1, -3], [0, 0], [S1 - 0.35, g1x * 0.62], [S1 - 0.035, g1x - 0.1], [S1 + 0.03, g1x + 0.12], [S2 - 0.035, g2x - 0.35], [S2 + 0.035, g2x + 0.35], [1.5, g2x + 5], [2, g2x + 9]]) : keys([[-1, -8], [0, 0], [0.5, g2x * 0.45], [S2 - 0.06, g2x - 0.1], [S2 + 0.04, g2x + 0.15], [1.5, g2x + 5], [2, g2x + 10]]);
      const xz = (s, p) => { p[0] = xK(s); p[1] = zK(s); }, g0 = L.H(0, 0);
      const y = flight(L.H, xz, keys([[-1, 4], [0, y0 - g0], [0.45, 1.7], [S1 - 0.06, tall ? over + 0.9 : 1.6], [S1 + 0.02, tall ? over + 1.1 : 1.5], [S2 - 0.12, 4.4], [S2, 3.6], [1.45, 2.2], [2, 3.0]]), { blur: 0.03 }), off = y0 - y(0);
      const p = keys(tall ? [[-1, pit], [0, pit], [0.45, 0.06], [S1 - 0.1, 0.1], [S1 + 0.05, 0.16], [S2 - 0.12, 0.3], [S2 + 0.06, 0.08], [1.4, -0.03], [2, 0]] : [[-1, pit], [0, pit], [0.5, 0.15], [S1, 0.27], [S2 - 0.12, 0.36], [S2 + 0.06, 0.1], [1.4, -0.03], [2, 0]]);
      const yw = keys([[-1, 0.03], [0, 0], [0.4, tall ? -0.1 : -0.02], [S1, -Math.atan(hd) * 0.55 - 0.02], [S2 - 0.08, -Math.atan(hd) * 0.5 - 0.02], [1.35, -0.12], [2, -0.1]]), rl = keys([[-1, 0.03], [0, 0], [0.45, -0.035], [S1, 0.0], [0.95, tall ? -0.08 : 0.03], [S2, 0], [1.4, -0.07], [2, 0.02]]);
      U.uWv.value.set(tall ? 0 : 6, tall ? 26 : 46, tall ? -52 : -66, tall ? -9 : -14); U.uWind.value.x = L.H(0, -25);
      return (fr = { key, gate: [g2x, L.H(g2x, g2z), g2z], tall, fov, xz, y: (s) => y(s) + off * (1 - smooth(remap(s, 0.1, 0.6))), p, yw, rl });
    };

    /* the reveal clock: the entrance fires `w3:enter`; without one the name simply starts by itself */
    const page = !!document.getElementById('hero'); let tau = page ? 0 : 99, go = !page, rate = 1, born = performance.now(); const enter = (e) => { go = true; const d = (e && e.detail) || window.__w3enterDetail; if (d && d.fast) rate = DUR / 1.05; };
    if (page) { if (window.__w3entered) enter(); else addEventListener('w3:enter', enter, { once: true }); }
    const base = U.uC1.value.clone(), warm = U.uC2.value.clone(), amb = U.uAmb.value.clone(), kc = U.uKc.value.clone(), e = new THREE.Euler(0, 0, 0, 'YXZ'), p2 = [0, 0], ray = new THREE.Raycaster(), nd = new THREE.Vector2(); let fT = 0, lampW = 0; const lamp = new THREE.Vector3(0, 8, -50);
    const eo = (x, k) => 1 - Math.pow(1 - clamp(x), k); let mask = true, thru = false; // thru: we come in through the pupil of the eye, so this place is lit already
    const inst = {
      scene, camera, bloom: 0.2, exposure: 1.25, cutOut: [0.5, 0.44], letters: N,
      get reveal() { return clamp(tau / DUR); },
      resize() { fr = null; },
      pre() { if (mask) { N.drawMask(); mask = false; } },
      update(f) {
        if (tau === 0) thru = !!window.__w3peek; const { s, t, ptr } = f, F = frame(f.aspect, f.h), tall = F.tall; if (camera.fov !== F.fov) { camera.fov = F.fov; camera.updateProjectionMatrix(); } fT = t;
        if (page && !go && f.dt > 0) { if (document.documentElement.classList.contains('ent-wait')) born = performance.now(); else if (performance.now() - born > 6000) go = true; } // while the eye is still there it says when
        if (f.reduced) tau = 99; else if (go && f.dt > 0) tau += f.dt * rate * (1 + 5 * smooth(remap(s, 0.04, 0.5))); // scrolling away early hurries it, never cuts it
        if (s > 1.2 || s < -0.3) { tau = 99; go = true; }
        const T = window.__reveal != null ? window.__reveal * DUR : tau;
        const q3 = clamp(T / rate / 2.6), cam = thru ? q3 * q3 * q3 * (q3 * (q3 * 6 - 15) + 10) : eo(T / 2.2, 3), dn = 1 - cam; /* through the pupil: standing still while the pictures change hands, then down to the sand */ xzp(F, s); const calm = (1 - smooth(remap(s, 0.35, 0.66)) + smooth(remap(s, 1.25, 1.6))) * (thru ? cam : 1), px = ptr.sx * ptr.on * calm, py = ptr.sy * ptr.on * calm;
        camera.position.set(p2[0] + px * 1.3 + Math.sin(t * 0.23) * 0.16 * calm - 3.2 * dn, F.y(s) + py * 0.45 + Math.sin(t * 0.31) * 0.05 * calm + 5.5 * dn * dn + 1.2 * dn, p2[1] + 9 * dn - Math.sin(t * 0.11) * 0.35 * calm);
        e.set(F.p(s) + py * 0.012 - 0.055 * dn, F.yw(s) - px * 0.012 - 0.03 * dn, F.rl(s) + Math.sin(t * 0.27) * 0.0025 * calm + 0.03 * dn); camera.quaternion.setFromEuler(e);
        if (N.update(T, t)) mask = true;
        // first light and the moon walking across from the left
        const ir = clamp(T / 0.7); iris.visible = ir < 1 && !thru; iU.uR.value = 0.02 + 2.6 * ir * ir * (1.6 - 0.6 * ir); const sw = clamp((T - 0.08) / 1.15), W = 16; U.uSw.value.set(lerp(-62, 90, 1 - Math.pow(1 - sw, 1.7)) + (T > 1.5 ? 400 : 0), W, 0.22, 0); const lit = lerp(thru ? 0.8 : 0.35, 1, smooth(clamp(T / 0.9)));
        U.uName.value.set(-0.1, 0.8, 0.25 * (1 - smooth(remap(s, 0.5, 1.1))), 0); U.uStar.value = lit;
        // sodium light walks the edges every eight seconds
        const gt = (T < 90 ? T - 1.5 : t) % 8.4, gq = clamp(gt / 2.3); U.uGlint.value.set(lerp(-60, 62, gq), gt > 0 && gt < 2.3 && !f.reduced ? 0.85 * Math.sin(Math.PI * gq) : 0);
        // a stray meteor now and then, low over the horizon
        let m = 0; if (shot && t >= shot.t && t - shot.t < 1.5) m = (t - shot.t) / 1.5; else if (shot && t - shot.t > 1.5) shot = null;
        let sh = shot; if (!sh && !f.reduced && T > DUR) { const n = Math.floor(t / 19), q = t - n * 19 - 9; if (q > 0 && q < 1.2) { m = q / 1.2; const r = Math.abs(Math.sin(n * 12.9898) * 43758.5) % 1; sh = { x: r * 1.4 - 0.7, y: 0.94, dx: r > 0.5 ? -1 : 1, k: 0.45 }; } }
        met.visible = !!sh; if (sh) { const len = phone ? 1.5 : 1.0, hd = 1 - Math.pow(1 - m, 1.8), tl = Math.max(0, hd - 0.42 * (1 - m * 0.6)), sl = -0.42; mU.uA.value.set(sh.x + sh.dx * len * tl, sh.y + sl * len * tl, sh.x + sh.dx * len * hd, sh.y + sl * len * hd); mU.uL.value = Math.max(0.02, Math.hypot(sh.dx * len * (hd - tl) * f.aspect, sl * len * (hd - tl))) / ((phone ? 0.0042 : 0.0034) * 6); mU.uK.value = sh.k * Math.min(1, m * 14) * Math.pow(1 - m, 0.8) * 1.6; mU.uW.value = phone ? 0.0042 : 0.0034; }
        const fl = sh ? sh.k * Math.sin(Math.min(1, m * 1.15) * Math.PI) * 0.35 : 0; U.uVk.value = (1 + 0.9 * smooth(remap(s, 0.7, 1.05))) * (1 - 0.97 * smooth(remap(s, 0.9, 1.02)) * (1 - smooth(remap(s, 1.2, 1.4)))); // the lens crosses the crest itself: no veil in its face U.uVeil2.value.set(0.05, 0.04, 0.034).multiplyScalar(1 + 2 * smooth(remap(s, 0.85, 1.35))); const dk = smooth(remap(s, 1.2, 1.75)); U.uC1.value.copy(base).multiplyScalar((1 + fl) * (1 - 0.72 * dk)); U.uKc.value.copy(kc).multiplyScalar((1 + fl) * (1 - 0.72 * dk)); U.uC2.value.copy(warm).multiplyScalar(1 - 0.95 * smooth(remap(s, 0.85, 1.15))); U.uFog.value.x = lerp(0.0018, 0.0006, smooth(remap(s, 1.0, 1.25))); U.uAmb.value.copy(amb).multiplyScalar(1 - 0.45 * dk); const city = smooth(remap(s, 1.02, 1.42)); U.uGa.value.set(1, 0.5 - 0.06 * city, 0.2 - 0.05 * city).multiplyScalar(0.05 * lit + 0.09 * smooth(remap(s, 0.85, 1.4)) + 0.24 * city); U.uGd.value.y = 9 + 5 * city; // over the crest: the lights of the city in the next photograph
        U.uCalm.value.set(4, tall ? 46 : 60, lerp(tall ? 0.34 : 0.4, 1, smooth(remap(s, 0.12, 0.6))), 1);
        L.step(f, camera);
        // the finger's lamp in front of the stone
        let on = 0; if (ptr.on > 0.02) { nd.set(ptr.sx, ptr.sy); camera.updateMatrixWorld(); ray.setFromCamera(nd, camera); const O = ray.ray.origin, d = ray.ray.direction, h = N.pick(O, d); let best = 1e9; if (h) { lamp.set(h.x + h.nx * 5.5, h.y, h.z + h.nz * 5.5); on = 1; U.uLamp.value.w *= 0.2; } else for (const W of [0, 1]) { const A = U.uWA.value[W], B = U.uWB.value[W], nx = -B.y, nz = B.x, k = ((A.x - O.x) * nx + (A.z - O.z) * nz) / (d.x * nx + d.z * nz || 1e-6); if (k < 1) continue; const y = O.y + d.y * k, v = Math.max(0, y - A.y - B.z, A.y - y); if (v < best) { best = v; if (v < 14) { lamp.set(O.x + d.x * k, y, O.z + d.z * k + 5.5); on = Math.exp(-v / 5); } } } }
        lampW += (on * ptr.on - lampW) * Math.min(1, (f.dt || 0.016) * 9); const arch = smooth(remap(s, 0.72, 1.0)) * (1 - smooth(remap(s, 1.12, 1.2))); U.uPour.value = arch * 0.9; const door = smooth(remap(s, 0.12, 0.8)) * (1 - smooth(remap(s, 1.1, 1.18))); U.uGateL.value.set(F.gate[0], F.gate[1] + 3.2, F.gate[2] + 2.5, door * 1.05);
        if (arch > lampW) U.uNl.value.set(F.gate[0] - 1.2, F.gate[1] + 3.4, F.gate[2] + 1.5, arch * 0.42); else U.uNl.value.set(lamp.x, lamp.y, lamp.z, lampW);
      },
      tap(x, y) {
        const top = Math.max(0.5, Math.min(0.92, y + 0.45)); fire(fT, x > 0 ? Math.min(0.95, x + 0.45) : Math.max(-0.95, x - 0.45), top, x > 0 ? -1 : 1, 1);
        nd.set(x, y); camera.updateMatrixWorld(); ray.setFromCamera(nd, camera); const h = N.pick(ray.ray.origin, ray.ray.direction);
        if (h) { N.knock(h.i, fT); const o = N.lets[h.i], A = U.uA.value[o.i], s = U.uB.value[o.i].x; L.emit(A.x, A.y + o.hi * s * 0.97, A.z + s, phone ? 110 : 170, { r: 2.2 * s, up: 4 * s, fwd: 1.5, spread: 5 * s, big: 0.2 }); return; }
        if (y < 0.1) { const d = L.pick(camera, x, y); if (d) { const r = 0.12 + d * 0.02; L.emit(L.hit.x, L.hit.y, L.hit.z, phone ? 120 : 180, { r: r * 1.4, up: 1.6 + d * 0.03, fwd: 1.2, spread: 1.2 + d * 0.03, big: 0.12 }); } }
      },
    };
    function xzp(F, s) { F.xz(s, p2); }
    return inst;
  },
};
