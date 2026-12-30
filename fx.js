// Visual effects: sparks, smoke, shockwaves, lightning, blade trails, magic circles and the vortex.
import * as THREE from 'three';
const V = () => new THREE.Vector3(), rnd = (s = 1) => (Math.random() * 2 - 1) * s, X = V(), Y = V(), Z = V();
export const NOISE = `
  float h2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1,0)), f.x), mix(h2(i + vec2(0,1)), h2(i + vec2(1,1)), f.x), f.y); }
  float fbm(vec2 p) { float a = .5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * n2(p); p = p * 2.03 + 17.1; a *= .5; } return s; }`;

class Particles {
  constructor(max, add, fire, blood) {
    this.max = max; this.i = 0; const g = this.g = new THREE.InstancedBufferGeometry(); g.instanceCount = max;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.at = {}; for (const [n, k] of [['aP', 3], ['aV', 3], ['aT', 4], ['aC', 3], ['aG', 4]]) { const b = this.at[n] = new THREE.InstancedBufferAttribute(new Float32Array(max * k), k); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, b); }
    this.at.aT.array.fill(-99);
    this.u = { uTime: { value: 0 }, uScale: { value: 1 } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, ...(fire ? { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } : { blending: add ? THREE.AdditiveBlending : THREE.NormalBlending }),
      vertexShader: `attribute vec3 aP, aV, aC; attribute vec4 aT, aG; uniform float uTime, uScale; varying vec2 vU; varying vec4 vC; varying float vS;
        void main() { float t = uTime - aT.x, k = t / aT.y; if (t < 0.0 || k < 0.0 || k > 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          float d = max(aG.y, .001), e = (1.0 - exp(-d * t)) / d; vec3 p = aP + aV * e + vec3(0.0, .5 * aG.x * t * t, 0.0); vec3 v = aV * exp(-d * t) + vec3(0.0, aG.x * t, 0.0); if (aG.x < -1.0) p.y = max(p.y, .012);
          vec4 m = modelViewMatrix * vec4(p, 1.0); ${blood ? 'if (-m.z < .55 * uScale) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }' : ''} vec3 q = mat3(modelViewMatrix) * v; float s = aT.z * uScale * mix(1.0, aG.w, k);${blood ? ' s = min(s, -m.z * .0065);' : ''} vec2 dir = length(q.xy) > .0001 ? normalize(q.xy) : vec2(0.0, 1.0); float st = 1.0 + aG.z * length(q) / uScale;
          float an = aT.w; vec2 c = aG.z > 0.0 ? position.x * vec2(dir.y, -dir.x) + position.y * dir * st : mat2(cos(an + t * .4), sin(an + t * .4), -sin(an + t * .4), cos(an + t * .4)) * position.xy; m.xy += c * s;
          vU = position.xy; vS = an; vC = vec4(aC, k); gl_Position = projectionMatrix * m; }`,
      fragmentShader: add ? `varying vec2 vU; varying vec4 vC; void main() { float r = length(vU); float a = pow(max(0.0, 1.0 - r), 1.8) * pow(max(1.0 - vC.w, 0.0), .7); gl_FragColor = vec4(vC.rgb * a + vec3(a * a * a * .8) * max(max(vC.r, vC.g), vC.b), a); }`
        : blood ? NOISE + `varying vec2 vU; varying vec4 vC; varying float vS; void main() { float r = length(vU), n = fbm(vU * vec2(2.1, 1.3) + vS * 9.0), a = smoothstep(1.0, .72, r + (n - .42) * .62); if (a < .05) discard; float z = sqrt(max(0.0, 1.0 - r * r)); float s = pow(max(dot(normalize(vec3(vU + (n - .5) * .5, z + .05)), vec3(.40, .70, .59)), 0.0), 22.0); gl_FragColor = vec4(vC.rgb * (.25 + .8 * z * n * 1.6) + s * (vC.rgb * .8 + .05), a); }`
        : fire ? NOISE + `varying vec2 vU; varying vec4 vC; varying float vS; void main() { float r = length(vU), k = vC.w; float n = fbm(vU * 1.7 + vS * 9.0 + vec2(k * .9, -k * 1.6)); float a = smoothstep(1.0, .25, r + (n - .5) * 1.25) * smoothstep(0.0, .06, k); if (a < .01) discard; float h = max(0.0, (1.0 - k * 1.55) * (.45 + n * 1.1) * (1.15 - r * .7)); vec3 hot = vC.rgb * h * h * (vC.g > vC.r ? 2.3 : 3.6) + vec3(h * h * h * h * h) * (vC.g > vC.r ? vec3(.25, .7, .45) : vec3(1.2)); float s = a * (1.0 - k) * (.14 + .34 * k); gl_FragColor = vec4(hot * a + vec3(.012, .011, .012) * s, min(1.0, s + a * h * .5)); }`
        : NOISE + `varying vec2 vU; varying vec4 vC; varying float vS; void main() { float r = length(vU); float n = fbm(vU * 1.6 + vS * 7.0 + vC.w * .6); float a = smoothstep(1.0, .2, r + (n - .5) * .9) * (1.0 - vC.w) * smoothstep(0.0, .12, vC.w); if (a < .01) discard; gl_FragColor = vec4(vC.rgb * (.65 + n * .7), a * .24); }` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = add ? 6 : 5;
  }
  emit(p, v, c, { life = .6, size = .03, g = 0, drag = 1, stretch = 0, grow = 1, delay = 0 } = {}) {
    const i = this.i++ % this.max, A = this.at; p.toArray(A.aP.array, i * 3); v.toArray(A.aV.array, i * 3); A.aT.array.set([this.u.uTime.value + delay, life, size, Math.random() * 6.28], i * 4); A.aC.array.set([c.r, c.g, c.b], i * 3); A.aG.array.set([g, drag, stretch, grow], i * 4); this.dirty = true;
  }
  update(t) { this.u.uTime.value = t; if (this.dirty) { for (const k in this.at) this.at[k].needsUpdate = true; this.dirty = false; } }
}

const shader = (fs, u, o = {}) => new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 vUv; varying vec3 vP; void main() { vUv = uv; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: NOISE + 'varying vec2 vUv; varying vec3 vP;' + fs, ...o });

export class FX {
  constructor(parent, camera) {
    this.parent = parent; this.camera = camera; this.t = 0; this.live = []; this.trails = [];
    this.sparks = new Particles(2600, true); this.smoke = new Particles(700, false); this.flame = new Particles(900, false, true); this.blood = new Particles(4200, false, false, true); parent.add(this.blood.mesh, this.smoke.mesh, this.flame.mesh, this.sparks.mesh);
    this.lights = [0, 1].map(() => { const l = new THREE.PointLight(0xffffff, 0, 7, 1.8); parent.add(l); return l; }); this.li = 0; this.lightScale = 1;
    this.quad = new THREE.PlaneGeometry(2, 2); this.flat = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  }
  // Runs fn(progress, seconds) every frame until it is done, then removes the object.
  add(obj, life, fn) { if (obj) this.parent.add(obj); const e = { obj, life, t: 0, fn }; this.live.push(e); return e; }
  end(e) { e.t = 1e9; }
  update(dt) {
    this.t += dt; this.sparks.update(this.t); this.smoke.update(this.t); this.flame.update(this.t); this.blood.update(this.t);
    for (let i = this.live.length - 1; i >= 0; i--) { const e = this.live[i]; e.t += dt; const k = Math.min(1, e.t / e.life); if (e.t < 1e8) e.fn?.(k, e.t, dt); if (k >= 1) { this.live.splice(i, 1); if (e.obj) { e.obj.removeFromParent(); e.obj.traverse?.(o => { if (o.isMesh && o.geometry !== this.quad && o.geometry !== this.flat) o.geometry.dispose(); o.material?.dispose?.(); }); } } }
    for (const t of this.trails) t.update(dt);
  }
  setScale(s) { this.sparks.u.uScale.value = this.smoke.u.uScale.value = this.flame.u.uScale.value = this.blood.u.uScale.value = s; this.lightScale = s; }
  flash(p, c, power = 6, life = .35) { const l = this.lights[this.li++ % 2]; l.color.copy(c); l.position.copy(p); if (l.e) this.end(l.e); l.e = this.add(null, life, k => { l.intensity = power * (1 - k) ** 2 * this.lightScale ** 2; l.distance = 7 * this.lightScale; }); setTimeout(() => { if (!this.live.includes(l.e)) l.intensity = 0; }, life * 6000); }

  burst(p, c, n = 40, { speed = 3, up = 1, size = .022, life = .7, dir = null, spread = 1, g = -7, stretch = .35 } = {}) {
    for (let i = 0; i < n; i++) { X.set(rnd(), rnd() + up * .4, rnd()).normalize().multiplyScalar(speed * (.25 + Math.random()) * spread); if (dir) X.addScaledVector(dir, speed * (.5 + Math.random())); Y.copy(p).add(Z.set(rnd(.05), rnd(.05), rnd(.05))); this.sparks.emit(Y, X, c, { life: life * (.4 + Math.random()), size: size * (.5 + Math.random()), g, drag: 1.2, stretch }); }
  }
  embers(p, c, n = 20, r = .4, { life = 1.8, up = .8, size = .016 } = {}) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, q = Math.sqrt(Math.random()) * r; Y.set(p.x + Math.cos(a) * q, p.y + Math.random() * .2, p.z + Math.sin(a) * q); X.set(rnd(.35), up * (.3 + Math.random()), rnd(.35)); this.sparks.emit(Y, X, c, { life: life * (.5 + Math.random()), size: size * (.6 + Math.random() * .8), g: .25, drag: .6, delay: Math.random() * .2 }); } }
  dust(p, n = 14, { r = .25, speed = 1.4, size = .16, up = .4, c = null, life = 1.3 } = {}) { const col = c || new THREE.Color(.105, .09, .078); for (let i = 0; i < n; i++) { const a = Math.random() * 6.28; Y.set(p.x + Math.cos(a) * r * Math.random(), p.y + .04, p.z + Math.sin(a) * r * Math.random()); X.set(Math.cos(a) * speed * (.3 + Math.random()), up * Math.random(), Math.sin(a) * speed * (.3 + Math.random())); this.smoke.emit(Y, X, col, { life: life * (.6 + Math.random() * .8), size: size * (.5 + Math.random()), g: .1, drag: 2.6, grow: 2.6 }); } }

  fire(p, c, n = 16, { r = .2, speed = 1.6, up = 1.6, size = .28, life = 1, dir = null, g = .6 } = {}) { for (let i = 0; i < n; i++) { X.set(rnd(), rnd(.5) + .35, rnd()).normalize().multiplyScalar(speed * (.25 + Math.random())); X.y += up * Math.random(); if (dir) X.addScaledVector(dir, speed * (.4 + Math.random())); Y.set(p.x + rnd(r), p.y + rnd(r * .7), p.z + rnd(r)); this.flame.emit(Y, X, c, { life: life * (.45 + Math.random() * .9), size: size * (.5 + Math.random() * .9), g, drag: 2.2, grow: 2.1 }); } }
  // Wall of sound or force that travels through the air, facing where it goes.
  gust(p, dir, c, { r = .5, to = 1.6, dist = 3, life = .6, w = .16 } = {}) { const u = { k: { value: 0 }, c: { value: c }, w: { value: w } }, m = new THREE.Mesh(this.quad, shader('uniform float k, w; uniform vec3 c; void main() { vec2 q = vUv * 2.0 - 1.0; float r = length(q), n = fbm(vec2(atan(q.y, q.x) * 5.0, k * 5.0)); float a = smoothstep(w, 0.0, abs(r - .8 - (n - .5) * .16)) * (1.0 - k); a += smoothstep(.95, .3, r) * .1 * n * (1.0 - k); gl_FragColor = vec4(c * a * 1.6, a); }', u)); const from = p.clone(), d = dir.clone(); m.position.copy(p); this.add(m, life, k => { u.k.value = k; m.position.copy(from).addScaledVector(d, dist * k); m.scale.setScalar(r + (to - r) * k); m.lookAt(X.copy(m.position).add(d).applyMatrix4(this.parent.matrixWorld)); }); }
  ring(p, c, r = 2, life = .5, w = .18) {
    const u = { k: { value: 0 }, c: { value: c }, w: { value: w } }, m = new THREE.Mesh(this.flat, shader('uniform float k, w; uniform vec3 c; void main() { float r = length(vUv * 2.0 - 1.0), n = n2(vec2(atan(vUv.y - .5, vUv.x - .5) * 7.0, k * 4.0)); float a = smoothstep(w, 0.0, abs(r - k * .85 - n * .05)) * (1.0 - k); a += smoothstep(k, 0.0, r) * .18 * (1.0 - k); gl_FragColor = vec4(c * a * 2.2, a); }', u));
    m.position.copy(p).setY(p.y + .03); m.scale.setScalar(r); this.add(m, life, k => { u.k.value = 1 - (1 - k) ** 2; });
  }
  // Curved band of light that hangs in the air where a blade passed.
  slash(p, normal, c, { r = .7, life = .28, from = -2.2, to = 2.2, w = .3, roll = 0, delay = 0 } = {}) {
    const n = 28, P = [], U = [], I = []; for (let i = 0; i <= n; i++) { const t = i / n, a = from + (to - from) * t; P.push(Math.cos(a) * r, Math.sin(a) * r, 0, Math.cos(a) * r * (1 - w), Math.sin(a) * r * (1 - w), 0); U.push(t, 1, t, 0); if (i < n) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I);
    const u = { k: { value: 0 }, c: { value: c } }, m = new THREE.Mesh(g, shader('uniform float k; uniform vec3 c; void main() { float head = k * 1.7, t = head - vUv.x; float a = step(0.0, t) * exp(-t * 3.2) * pow(max(vUv.y, 0.0), 1.5) * (1.0 - k * k); a *= .7 + .6 * n2(vUv * vec2(30.0, 5.0)); gl_FragColor = vec4((c + a * a) * a * 3.0, a); }', u)); m.position.copy(p); m.lookAt(X.copy(p).add(normal)); m.rotateZ(roll); m.visible = !delay;
    this.add(m, life + delay, (k, t) => { m.visible = t >= delay; u.k.value = Math.max(0, (t - delay) / life); });
  }
  // A razor-thin line of light through a target.
  line(a, b, c, life = .5, w = .012) {
    const L = X.subVectors(b, a).length(), m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), shader('uniform float k; uniform vec3 c; void main() { float e = 1.0 - abs(vUv.y * 2.0 - 1.0), s = smoothstep(0.0, .12, vUv.x) * smoothstep(1.0, .88, vUv.x); float a = (e * e * e * e * e * e * 2.0 + e * e * .5) * s * (1.0 - k) * smoothstep(vUv.x - .05, vUv.x, k * 8.0); gl_FragColor = vec4((c * 2.0 + a) * a, a); }', { k: { value: 0 }, c: { value: c } }));
    m.position.addVectors(a, b).multiplyScalar(.5); const dir = X.clone().normalize(); this.add(m, life, k => { m.material.uniforms.k.value = k; this.camera.getWorldPosition(Y); this.parent.worldToLocal(Y); Z.subVectors(Y, m.position); const up = V().crossVectors(Z, dir).normalize(), nz = V().crossVectors(dir, up); m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(dir, up, nz)); m.scale.set(L, w * 6, 1); });
  }
  bolt(a, b, c, { life = .16, w = .035, kinks = 9, jag = .16 } = {}) {
    const pts = [a.clone()]; for (let i = 1; i < kinks; i++) pts.push(V().lerpVectors(a, b, i / kinks).add(X.set(rnd(jag), rnd(jag * .6), rnd(jag)))); pts.push(b.clone());
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', .02), kinks * 3, w * .32, 4), m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(c.r * 2.2 + .8, c.g * 2.2 + .8, c.b * 2.2 + .8), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); this.add(m, life, k => { m.material.opacity = Math.random() < .25 ? .2 : 1 - k; });
    if (kinks > 5) for (let i = 0; i < 2; i++) { const s = pts[2 + Math.floor(Math.random() * (kinks - 3))]; this.bolt(s, X.clone().set(s.x + rnd(.6), Math.max(0, s.y - Math.random() * .7), s.z + rnd(.6)), c, { life, w: w * .5, kinks: 4, jag: jag * .6 }); }
  }
  pillar(p, c, { r = .45, h = 6, life = 1 } = {}) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.15, h, 28, 1, true).translate(0, h / 2, 0), shader('uniform float k, t; uniform vec3 c; void main() { float n = fbm(vec2(vUv.x * 14.0, vUv.y * 3.0 - t * 3.5)); float a = pow(max(1.0 - vUv.y, 0.0), 1.4) * (.25 + n) * smoothstep(0.0, .1, k) * smoothstep(1.0, .55, k); a *= .5; gl_FragColor = vec4(c * a * 1.5 + a * a * .3, a); }', { k: { value: 0 }, t: { value: 0 }, c: { value: c } })); m.position.copy(p); this.add(m, life, (k, t) => { m.material.uniforms.k.value = k; m.material.uniforms.t.value = t; const s = 1 - k * .45; m.scale.set(s, 1, s); });
  }
  circle(p, c, r = .7, life = 2) {
    const u = { k: { value: 0 }, t: { value: 0 }, c: { value: c } }, m = new THREE.Mesh(this.flat, shader(`uniform float k, t; uniform vec3 c; float ln(float d, float w) { return smoothstep(w, 0.0, abs(d)); }
      void main() { vec2 q = vUv * 2.0 - 1.0; float r = length(q), a = atan(q.y, q.x), s = ln(r - .94, .02) + ln(r - .8, .012) + ln(r - .42, .015); float seg = fract((a + t * .5) * 24.0 / 6.2832); s += step(.8, r) * step(r, .94) * step(.35, h2(vec2(floor((a + t * .5) * 24.0 / 6.2832), 3.0))) * ln(seg - .5, .16) * .8;
        for (int i = 0; i < 2; i++) { float w = a * (i == 0 ? 1.0 : -1.0) + t * .7; float tri = cos(floor(.5 + w / 2.0944) * 2.0944 - w) * r; s += ln(tri - .4, .012) * step(r, .8); } float f = smoothstep(0.0, .15, k) * smoothstep(1.0, .85, k); s = s * f + smoothstep(1.0, 0.0, r) * .22 * f; gl_FragColor = vec4(c * s * 2.0, s); }`, u)); m.position.copy(p).setY(p.y + .025); this.add(m, life, (k, t) => { u.k.value = k; u.t.value = t; m.scale.setScalar(r * Math.min(1, .3 + t * 3)); });
  }
  vortex(p, c, life = 2) {
    const g = new THREE.Group(), u = { t: { value: 0 }, k: { value: 0 }, c: { value: c } }; const core = new THREE.Mesh(new THREE.SphereGeometry(.13, 24, 16), new THREE.MeshBasicMaterial({ color: 0x000000 })), disc = new THREE.Mesh(this.quad, shader('uniform float t, k; uniform vec3 c; void main() { vec2 q = vUv * 2.0 - 1.0; float r = length(q), a = atan(q.y, q.x); float w = 5.0 / (r + .3) + t * 6.0; vec2 d = vec2(cos(a + w), sin(a + w)); float s = fbm(d * 1.9 + r * 2.0 - t) + .35 * n2(d * 5.0 + r * 6.0); float m = smoothstep(1.0, .25, r) * smoothstep(.16, .24, r); float e = smoothstep(.07, 0.0, abs(r - .22)); float v = s * s * m * 1.9 + e * 1.4; gl_FragColor = vec4(c * v * 1.8 + v * v * .25, v); }', u)); disc.scale.setScalar(.62); g.add(core, disc); g.position.copy(p);
    return Object.assign(this.add(g, life, (k, t) => { u.t.value = t; u.k.value = k; const s = Math.min(1, t * 2.5) * (k > .92 ? (1 - k) / .08 : 1); g.scale.setScalar(Math.max(.001, s * (1 + .05 * Math.sin(t * 30)))); this.camera.getWorldPosition(X); this.parent.worldToLocal(X); disc.lookAt(g.parent.localToWorld(X)); }), { group: g });
  }
  shield(p, c, life = .7, r = .62) {
    const u = { k: { value: 0 }, t: { value: 0 }, c: { value: c } }, m = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 20), new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec3 vN, vE, vP; void main() { vP = position; vec4 m = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vE = normalize(-m.xyz); gl_Position = projectionMatrix * m; }', fragmentShader: NOISE + 'uniform float k, t; uniform vec3 c; varying vec3 vN, vE, vP; void main() { float f = pow(max(1.0 - abs(dot(vN, vE)), 0.0), 2.2); vec2 q = vec2(atan(vP.z, vP.x) * 5.0, vP.y * 9.0); vec2 g = abs(fract(q + vec2(floor(q.y) * .5, 0.0)) - .5); float e = smoothstep(.42, .5, max(g.x, g.y)); float a = (f + e * .45 + .06) * smoothstep(1.0, .7, k); gl_FragColor = vec4(c * a * 1.8, a); }' })); m.position.copy(p); this.add(m, life, (k, t) => { u.k.value = k; u.t.value = t; m.scale.setScalar(Math.min(1, .5 + t * 5)); });
  }
  trail(get, c, w = 1) { const t = new Trail(this, get, c, w); this.trails.push(t); return t; }
}

// Ribbon that follows two points, such as the guard and tip of a sword.
class Trail {
  constructor(fx, get, c, power) {
    this.fx = fx; this.get = get; this.n = 26; this.on = true; this.p = []; const g = this.g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.n * 6), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.n * 4), 2)); const I = []; for (let i = 0; i < this.n - 1; i++) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); g.setIndex(I);
    this.m = new THREE.Mesh(g, shader('uniform vec3 c; uniform float p; void main() { float a = pow(max(1.0 - vUv.x, 0.0), 1.8) * smoothstep(0.0, .9, vUv.y) * .75 * p; gl_FragColor = vec4(c * a * 1.5 + a * a * .5, a); }', { c: { value: c }, p: { value: power } })); this.m.frustumCulled = false; this.m.renderOrder = 7; fx.parent.add(this.m);
  }
  update() {
    if (this.on) { const [a, b] = this.get(); this.p.unshift([a, b]); if (this.p.length > this.n) this.p.pop(); } else this.p.splice(-2, 2);
    if (!this.p.length && !this.on) return this.free(); const P = this.g.attributes.position, U = this.g.attributes.uv, L = this.p.length;
    for (let i = 0; i < this.n; i++) { const q = this.p[Math.min(i, L - 1)]; if (!q) break; P.setXYZ(i * 2, q[0].x, q[0].y, q[0].z); P.setXYZ(i * 2 + 1, q[1].x, q[1].y, q[1].z); const u = i / Math.max(1, L - 1); U.setXY(i * 2, Math.min(1, u), 0); U.setXY(i * 2 + 1, Math.min(1, u), 1); } P.needsUpdate = U.needsUpdate = true;
  }
  stop() { this.on = false; }
  free() { this.m.removeFromParent(); this.g.dispose(); this.m.material.dispose(); this.fx.trails.splice(this.fx.trails.indexOf(this), 1); }
}
