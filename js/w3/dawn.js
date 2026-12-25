// The ending: the same desert, and the sun comes up for real. One walker's footprints follow the crest to the light.
import { makeLand, flight, keys } from './dunes-land.js';
export default {
  id: 'dawn',
  async create(ctx) {
    const { THREE, phone, smooth, remap } = ctx; const TAB = document.documentElement.classList.contains('tab'), isTall = (a) => (TAB ? a < 0.95 : phone); // tablets pick their framing by the shape of the frame, live
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(phone ? 60 : 40, 1, 0.12, 1700);
    const sunYaw = phone ? -0.5 : -0.47, litYaw = -0.27, lh = [-Math.sin(litYaw), -Math.cos(litYaw)];
    const L = makeLand(ctx, { seed: 7, center: [0, -95], L1: lh, L2: [-0.95, -0.1], stars: phone ? 3200 : 4600, mw: [0.86, 0.36, 0.36], wind: 1100, foot: 8, sunR: phone ? 0.036 : 0.028 }); const U = L.U; scene.add(L.group); await L.ready;
    const pol = (v, yaw, el) => v.set(-Math.sin(yaw) * Math.cos(el), Math.sin(el), -Math.cos(yaw) * Math.cos(el));
    pol(U.uL2.value, Math.atan2(0.95, 0.1), 0.3); U.uSoft.value.set(0.022, 0.08); U.uAlb.value.set(0.6, 0.45, 0.32); U.uAlb2.value.set(0.42, 0.29, 0.2); U.uGl.value = 3; U.uName.value.set(0, 0, 0, 0); U.uSky.value.set(6.5, 0.16, 0.72, 5); U.uFog.value.set(0.0026, 0.05, 3.6, 1);
    // the sky's score: [s, r, g, b] in linear light
    const curve = (rows) => { const c = [1, 2, 3].map((i) => keys(rows.map((r) => [r[0], Math.log(r[i])]))); return (v, s, k = 1) => v.set(Math.exp(c[0](s)) * k, Math.exp(c[1](s)) * k, Math.exp(c[2](s)) * k); };
    const zen = curve([[-1, 0.002, 0.003, 0.008], [0, 0.003, 0.005, 0.015], [0.3, 0.0075, 0.012, 0.036], [0.55, 0.016, 0.027, 0.075], [0.8, 0.018, 0.031, 0.086], [1, 0.02, 0.036, 0.095], [2, 0.022, 0.04, 0.1]]);
    const mid = curve([[-1, 0.004, 0.007, 0.018], [0, 0.012, 0.013, 0.036], [0.3, 0.048, 0.032, 0.082], [0.55, 0.095, 0.05, 0.11], [0.8, 0.108, 0.053, 0.106], [1, 0.112, 0.057, 0.104], [2, 0.12, 0.064, 0.108]]);
    const hor = curve([[-1, 0.034, 0.024, 0.044], [0, 0.055, 0.034, 0.06], [0.3, 0.19, 0.075, 0.105], [0.55, 0.3, 0.108, 0.1], [0.8, 0.34, 0.13, 0.092], [1, 0.35, 0.142, 0.092], [2, 0.37, 0.155, 0.1]]);
    const glow = curve([[-1, 0.13, 0.036, 0.020], [0, 0.2, 0.06, 0.035], [0.3, 0.5, 0.15, 0.05], [0.55, 0.62, 0.19, 0.04], [0.8, 0.62, 0.21, 0.04], [1, 0.6, 0.215, 0.045], [2, 0.62, 0.23, 0.05]]);
    const lit = curve([[-1, 1, 0.2, 0.05], [0.5, 1, 0.24, 0.06], [0.75, 1, 0.38, 0.11], [1, 1, 0.47, 0.17], [2, 1, 0.52, 0.22]]), cld = curve([[-1, 0.004, 0.005, 0.01], [0, 0.05, 0.025, 0.04], [0.3, 0.4, 0.1, 0.12], [0.55, 0.75, 0.22, 0.14], [0.8, 0.8, 0.31, 0.15], [1, 0.8, 0.36, 0.18], [2, 0.8, 0.38, 0.2]]);
    const elK = keys([[-1, -0.25], [0, -0.13], [0.35, -0.052], [0.55, 0.004], [0.8, 0.036], [1, 0.054], [2, 0.07]]), pw = keys([[-1, 0], [0.3, 0], [0.5, 0.12], [0.62, 1.2], [0.8, 1.75], [1, 1.95], [2, 2.1]]);
    // birds: a loose skein crossing the light
    const BN = 11, bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.32, 0, 0, 0.3, 0.55, 0, 0.02, 0.55, 0, 0.02, 0, 0, 0.3, 0.5, 0, 0.26, 0.55, 0, 0.02, 0.5, 0, 0.26, 1.25, 0, 0.3, 0, 0, -0.32, -0.55, 0, 0.02, 0, 0, 0.3, -0.55, 0, 0.02, -0.5, 0, 0.26, 0, 0, 0.3, -0.55, 0, 0.02, -1.25, 0, 0.3, -0.5, 0, 0.26, 0, 0.02, -0.55, -0.07, 0, -0.2, 0.07, 0, -0.2, -0.09, 0, 0.62, 0.09, 0, 0.62, 0, 0, 0.2], 3));
    const birds = new THREE.InstancedMesh(bg, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms: { uT: U.uT, uK: { value: 0 }, uC: { value: new THREE.Vector3() }, uH: { value: new THREE.Vector4() } }, vertexShader: `uniform float uT; uniform vec4 uH; void main(){ float i=float(gl_InstanceID), h=fract(i*.618+.17), h2=fract(i*.381+.5); float ph=uT*(5.4+h*1.6)+i*1.9, gl=.35+.65*smoothstep(-.3,.6,sin(uT*.35+i*1.3)); float a=abs(position.x), f=sin(ph-a*1.1)*.62*gl+.12; vec3 p=position*1.02; p.y+=a*f*1.1; p.x*=1.-.18*abs(f); float k=ceil(i*.5), sd=mod(i,2.)*2.-1.; vec3 o=vec3(k*2.7*sd+h*1.3,(h2-.5)*2.2+.35*sin(uT*.8+i*2.),k*2.4+h2*2.2); p+=o; float c=cos(uH.w), s=sin(uH.w); p.xz=mat2(c,-s,s,c)*p.xz; gl_Position=projectionMatrix*viewMatrix*vec4(p+uH.xyz,1.); }`, fragmentShader: 'precision highp float; out vec4 o; uniform vec3 uC; void main(){ o=vec4(uC,1.); }' }), BN); birds.frustumCulled = false; const I = new THREE.Matrix4(); for (let i = 0; i < BN; i++) birds.setMatrixAt(i, I); scene.add(birds);
    const fx = Math.sin(0.5), fz = -Math.cos(0.5); const dK = keys([[-1, -52], [0, -6], [0.5, 5], [1, 13], [2, 27]]), sK = keys([[-1, 3.5], [0, 1.2], [0.5, 2], [1, 3.6], [2, 4.6]]);
    const xz = (s, p) => { const d = dK(s), q = sK(s); p[0] = -25 + fx * d - fz * q; p[1] = -13 + fz * d + fx * q; };
    const yOf = flight(L.H, xz, keys([[-1, 2.2], [-0.3, 1.4], [0, 2.1], [0.5, 3.4], [1, 4.4], [2, 5]]), { blur: 0.09 });
    const pitM = keys([[-1, 0.14], [-0.45, 0.2], [0, 0.07], [0.5, 0.04], [1, 0.02], [2, 0.01]]), pitD = keys([[-1, 0.12], [-0.45, 0.16], [0, 0.05], [0.5, 0.035], [1, 0.02], [2, 0.01]]), yaw = keys([[-1, -0.36], [0, -0.44], [0.6, -0.5], [1, -0.5], [2, -0.5]]), rol = keys([[-1, -0.05], [-0.3, 0.05], [0.2, 0.012], [1, 0], [2, 0]]);
    const e = new THREE.Euler(0, 0, 0, 'YXZ'), p2 = [0, 0], v3 = new THREE.Vector3(); let hold = 0;
    return {
      scene, camera, bloom: 0.2, exposure: 1.12, cutIn: [0.5, 0.52],
      update(f) {
        const { s, t, dt, ptr } = f; const tall = isTall(f.aspect), pit = tall ? pitM : pitD, fv = tall ? (TAB ? 54 : 60) : 40; if (camera.fov !== fv) { camera.fov = fv; camera.updateProjectionMatrix(); } hold = f.reduced ? 0 : Math.max(0, Math.min(1e4, hold + (s > 0.97 ? dt : -dt * hold * 1.2))); const push = 1 - Math.exp(-hold / 40); // at the very end the camera keeps leaning in and the sun keeps climbing
        const ss = s + push * 0.3; xz(ss, p2); const px = ptr.sx * ptr.on, py = ptr.sy * ptr.on;
        camera.position.set(p2[0] + px * 0.35 + Math.sin(t * 0.21) * 0.1, yOf(ss) + py * 0.15 + Math.sin(t * 0.29) * 0.06, p2[1]); e.set(pit(s) + py * 0.01, yaw(s) - px * 0.025, rol(s) + Math.sin(t * 0.25) * 0.0025); camera.quaternion.setFromEuler(e);
        const el = elK(s) + push * 0.02; pol(U.uSun.value, sunYaw, el); const le = Math.max(0.004, el * 1.5 + 0.01); pol(U.uL1.value, litYaw, le);
        zen(U.uZen.value, s); mid(U.uMid.value, s); hor(U.uHor.value, s, 0.62); glow(U.uGa.value, s, 0.62); U.uGd.value.set(-Math.sin(sunYaw), 9.5, -Math.cos(sunYaw)); const pk = pw(s); lit(U.uC1.value, s, pk); glow(U.uSg.value, s, 0.5 + 0.5 * smooth(remap(s, 0.35, 0.7)));
        U.uSd.value.set(4.6, 1.7, 0.34).multiplyScalar(smooth(remap(s, 0.3, 0.5)) * 0.8); cld(U.uCl.value, s, 0.62); U.uClK.value = 0.85 * smooth(remap(s, -0.3, 0.35));
        const night = 1 - smooth(remap(s, 0.02, 0.6)); U.uMw.value = 0.045 * night * night; U.uStar.value = Math.pow(1 - smooth(remap(s, 0.05, 0.72)), 1.6); U.uC2.value.set(0.38, 0.54, 0.9).multiplyScalar((0.8 + 1.1 * smooth(remap(s, -0.05, -0.5))) * night);
        zen(U.uAmb.value, s, 1.25); mid(v3, s, 0.42); U.uAmb.value.add(v3); U.uAmb.value.add(v3.set(0.012, 0.017, 0.034).multiplyScalar(night * (1 + 2.2 * smooth(remap(s, 0.08, -0.25))))); hor(U.uAmb2.value, s, 0.17); const c1 = U.uC1.value; U.uRim.value.copy(c1).multiplyScalar(0.55).add(v3.set(0.38, 0.54, 0.9).multiplyScalar(0.11 * night)); U.uVeil.value.copy(c1).multiplyScalar(0.16).add(v3.set(0.02, 0.028, 0.05).multiplyScalar(night)); hor(U.uVeil2.value, s, 0.12); U.uVk.value = 1.1; U.uStream.value = 0.55; U.uNear.value.set(0.55, 2, 30);
        const bu = birds.material.uniforms, bt = ((s * 30 + (f.reduced ? 0 : t) * 1.4 + 78) % 84 + 84) % 84 - 42, cx = -Math.cos(sunYaw), cz = Math.sin(sunYaw); bu.uH.value.set(p2[0] + fx * 62 - cx * bt, camera.position.y + 8.2 + bt * 0.04, p2[1] + fz * 62 - cz * bt, sunYaw + Math.PI / 2 * -1); hor(bu.uC.value, s, 0.045); birds.visible = s > 0.25;
        L.step(f, camera);
      },
      tap(x, y) {
        let d = L.pick(camera, x, y); const h = L.hit; if (!d) d = L.pick(camera, x, Math.min(y, -0.25)); if (!d) return; const r = 0.3 + d * 0.05, n = phone ? 520 : 760;
        L.emit(h.x, h.y, h.z, n, { r: r * 1.6, up: 2.2 + d * 0.06, fwd: 3 + d * 0.05, spread: 1.6 + d * 0.06, big: 0.16, delay: 0.7 });
      },
    };
  },
};
