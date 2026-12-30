// The board: 64 separate stone blocks that can jump, tilt and crack, over a bed of burning light.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { NOISE } from './fx.js';
import { splitSolid, chunkMesh, chunkMaterial } from './fracture.js';
import { trisOf } from './rubble.js';

export const HL = { none: 0, select: 1, move: 2, attack: 3, last: 4, check: 5, hover: 6 };
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), E = new THREE.Euler();
export const toXZ = s => [(s & 7) - 3.5, 3.5 - (s >> 4)]; // White starts on the near side, +Z.
export const toSq = (x, z) => { const f = Math.floor(x + 4), r = Math.floor(4 - z); return f < 0 || f > 7 || r < 0 || r > 7 ? -1 : r * 16 + f; };

const LIGHT = new THREE.Color(.17, .155, .135), DARK = new THREE.Color(.03, .028, .029);
export class Board {
  constructor(parent, stain) {
    this.parent = parent; this.t = 0; this.waves = []; this.y = new Float32Array(128); this.gone = {}; this.rise = {}; this.lift = new Float32Array(128); this.tilt = Array.from({ length: 128 }, () => [0, 0]);
    const g = new RoundedBoxGeometry(.995, .34, .995, 2, .026), n = 64; g.setAttribute('aSq', new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3)); this.hl = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); this.hl.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aHL', this.hl);
    this.scars = Array.from({ length: 20 }, () => new THREE.Vector4(99, 99, 0, 0)); this.lines = Array.from({ length: 4 }, () => new THREE.Vector4(99, 99, 99, 99)); this.lineHeat = [0, 0, 0, 0]; this.si = 0; this.ln = 0;
    this.u = { uT: { value: 0 }, uScars: { value: this.scars }, uLines: { value: this.lines }, uLineHeat: { value: this.lineHeat }, uStain: { value: stain } };
    const m = new THREE.MeshStandardMaterial({ roughness: .78, metalness: .05 });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, this.u);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aSq; attribute float aHL; varying vec3 vB; varying vec3 vL; varying float vD, vH, vTop;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = position; vB = position + vec3(aSq.x, 0.0, aSq.y); vD = aSq.z; vH = aHL; vTop = normal.y;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + NOISE + `
        varying vec3 vB, vL; varying float vD, vH, vTop; uniform float uT; uniform vec4 uScars[20], uLines[4]; uniform float uLineHeat[4]; uniform sampler2D uStain; float gCrack, gHeat, gDust, gBlood, gWet;
        vec2 h22(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
        float cells(vec2 x) { vec2 n = floor(x), f = fract(x), mg, mr; float md = 8.0; for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(i, j), r = g + h22(n + g) - f; float d = dot(r, r); if (d < md) { md = d; mr = r; mg = g; } } md = 8.0; for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) { vec2 g = mg + vec2(i, j), r = g + h22(n + g) - f; if (dot(mr - r, mr - r) > .00001) md = min(md, dot(.5 * (mr + r), normalize(r - mr))); } return md; }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float n1 = fbm(vB.xz * 3.1 + vB.y * 5.0), n4 = fbm(vB.xz * 17.0 + vB.y * 9.0), ns = fbm(vB.xz * 1.1 + 40.0);
          vec3 light = mix(vec3(.075, .068, .06), vec3(.215, .195, .168), n1), dark = mix(vec3(.010, .0095, .010), vec3(.038, .035, .036), n1); vec3 c = mix(light, dark, vD); c *= .68 + .6 * n4; c = mix(c, c * vec3(.62, .52, .42), smoothstep(.5, .75, ns) * .7);
          vec2 e2 = abs(vL.xz); float edge = max(e2.x, e2.y); c *= 1.0 - .4 * smoothstep(.40, .49, edge); if (vTop < .5) c *= .55; float inl = smoothstep(.012, .004, abs(edge - .415)) * step(.5, vTop); c *= 1.0 - .45 * inl;
          gCrack = 0.0; gHeat = 0.0; gDust = 0.0; float near = 9.0; for (int i = 0; i < 20; i++) { float d = distance(vB.xz, uScars[i].xy) / max(uScars[i].z, .001) + (n1 - .5) * .5; if (uScars[i].z > 0.0 && d < 1.0) { gDust = max(gDust, 1.0 - d); gHeat = max(gHeat, uScars[i].w * (1.0 - d)); } }
          float ld = 0.0, lh = 0.0; for (int i = 0; i < 4; i++) { vec2 a = uLines[i].xy, b = uLines[i].zw - a, p = vB.xz - a; float L = max(dot(b, b), .001), h = clamp(dot(p, b) / L, 0.0, 1.0); float w = (fbm(vec2(h * 14.0, float(i) * 9.0)) - .5) * .32; vec2 nb = vec2(-b.y, b.x) / sqrt(L); float d = abs(dot(p - b * h, nb) + w) + length(p - b * h) * step(.999, abs(h * 2.0 - 1.0)); float k = smoothstep(.055, .0, d) * step(uLines[i].x, 50.0); ld = max(ld, k); lh = max(lh, uLineHeat[i] * (k + smoothstep(.3, .0, d) * .3)); }
          if (gDust > 0.0) { float ce = cells(vB.xz * 5.5 + vB.y * 3.0), ce2 = cells(vB.xz * 13.0); gCrack = smoothstep(.06, .0, ce) * smoothstep(0.0, .35, gDust) + smoothstep(.05, .0, ce2) * smoothstep(.45, .8, gDust) * .8; }
          { vec4 st = texture2D(uStain, vB.xz / 9.4 + .5); float bn = 1.0 + (n4 - .5) * 1.1 + (fbm(vB.xz * 41.0) - .5) * .7, r1 = st.r * bn, g1 = st.g * bn, br = smoothstep(.20, .27, r1), bg = smoothstep(.20, .27, g1); gWet = smoothstep(.12, .6, st.b); gBlood = max(br, bg);
            vec3 red = mix(vec3(.165, .0025, .003), vec3(.042, .0006, .001), smoothstep(.25, .95, r1)); red = mix(vec3(.040, .006, .004), red, .3 + .7 * gWet); vec3 rot = mix(vec3(.016, .038, .010), vec3(.004, .010, .003), smoothstep(.25, .95, g1)); rot *= .5 + .5 * gWet; float hold = .58 + .38 * gWet; c = mix(c, rot, bg * hold); c = mix(c, red, br * hold); } // Dried blood lets the squares show through.
          gCrack = max(gCrack, ld); c *= 1.0 - .55 * smoothstep(0.0, .9, gDust) * (.6 + n4 * .6); c *= 1.0 - .92 * min(gCrack, 1.0); diffuseColor.rgb = c;`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(.92 - .5 * fbm(vB.xz * 5.0 + 9.0) * (vD * .6 + .4), .3, 1.0); roughnessFactor = mix(roughnessFactor, mix(.55, .09, gWet), gBlood);')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n{ float hh = fbm(vB.xz * 9.0 + vB.y * 7.0) * .5 + fbm(vB.xz * 30.0) * .18 - gCrack * .5; hh = mix(hh, .45 + hh * .18, gBlood); vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition); vec3 r1 = cross(dy, normal), r2 = cross(normal, dx); float det = dot(dx, r1); vec3 gr = sign(det) * (dFdx(hh) * r1 + dFdy(hh) * r2); float ls = max(abs(det), 1e-9); normal = normalize(ls * normal - gr * .035 * length(dx + dy) / max(length(fwidth(vB)), 1e-6)); }')
        .replace('#include <emissivemap_fragment>', `
          vec3 fire = mix(vec3(1.0, .16, .02), vec3(1.0, .75, .3), min(1.0, gHeat)); totalEmissiveRadiance += fire * (gCrack * gHeat * (vTop > .5 ? 2.5 : 1.0) + gHeat * gHeat * gDust * .5); totalEmissiveRadiance += vec3(1.0, .36, .06) * lh * (vTop > .5 ? 3.2 : 1.1);
          if (vTop > .5 && vH > .5) { float r = length(vL.xz), q = max(abs(vL.x), abs(vL.z)), pu = .75 + .25 * sin(uT * 4.0); float fr = smoothstep(.05, .0, abs(q - .43));
            if (vH < 1.5) totalEmissiveRadiance += vec3(1.0, .68, .2) * (fr * 1.6 + smoothstep(.1, .5, q) * .28) * pu;
            else if (vH < 2.5) totalEmissiveRadiance += vec3(.35, .7, 1.0) * (smoothstep(.15, .11, r) * .9 + smoothstep(.02, .0, abs(r - .2)) * .7) * pu;
            else if (vH < 3.5) totalEmissiveRadiance += vec3(1.0, .08, .03) * (fr * 2.0 + smoothstep(.15, .5, q) * .5) * pu;
            else if (vH < 4.5) totalEmissiveRadiance += vec3(.9, .6, .25) * (fr * .35 + .035);
            else if (vH < 5.5) totalEmissiveRadiance += vec3(1.0, .03, .02) * (.35 + .9 * fr) * (.6 + .4 * sin(uT * 7.0));
            else totalEmissiveRadiance += vec3(.6, .8, 1.0) * fr * .8; }`);
    };
    const mesh = this.mesh = new THREE.InstancedMesh(g, m, n); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); parent.add(mesh);
    this.sqs = []; for (let i = 0; i < n; i++) { const s = (i >> 3) * 16 + (i & 7), [x, z] = toXZ(s); this.sqs.push(s); g.attributes.aSq.setXYZ(i, x, z, ((s >> 4) + s) & 1 ? 0 : 1); }
    this.ix = Object.fromEntries(this.sqs.map((s, i) => [s, i])); this.place(true);
    this.frame(); this.fire();
  }
  frame() {
    const stone = new THREE.MeshStandardMaterial({ color: 0x24242a, roughness: .7, metalness: .25 }), g = this.border = new THREE.Group();
    stone.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.0)).xyz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;' + NOISE).replace('#include <color_fragment>', '#include <color_fragment>\nfloat q = fbm(vW.xz * 4.0 + vW.y * 6.0); diffuseColor.rgb *= .5 + 1.1 * q; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.16, .09, .05), smoothstep(.55, .75, fbm(vW.xz * 2.3 + 11.0)) * .5);'); };
    for (const [x, z, w, d] of [[0, 4.3, 9.2, .56], [0, -4.3, 9.2, .56], [4.3, 0, .56, 8.04], [-4.3, 0, .56, 8.04]]) { const b = new THREE.Mesh(new RoundedBoxGeometry(w, 1, d, 2, .05), stone); b.position.set(x, -.47, z); b.castShadow = b.receiveShadow = true; g.add(b); }
    const base = new THREE.Mesh(new RoundedBoxGeometry(9.7, .3, 9.7, 2, .06), stone); base.position.y = -1.08; base.receiveShadow = true; g.add(base);
    for (const x of [-1, 1]) for (const z of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(.36, .42, .62, 8), stone); p.position.set(x * 4.32, -.2, z * 4.32); p.castShadow = true; const t = new THREE.Mesh(new THREE.ConeGeometry(.2, .22, 4), new THREE.MeshStandardMaterial({ color: 0x8a6a35, metalness: 1, roughness: .35 })); t.position.set(x * 4.32, .2, z * 4.32); t.rotation.y = Math.PI / 4; g.add(p, t); }
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 128; const c = cv.getContext('2d'); c.font = '700 84px "Grenze Gotisch", Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#c9a766'; [...'abcdefgh12345678'].forEach((l, i) => c.fillText(l, i * 64 + 32, 68)); const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4; this.letters = [];
    for (let i = 0; i < 8; i++) for (const [ch, x, z, r] of [[i, i - 3.5, 4.3, 0], [i, i - 3.5, -4.3, Math.PI], [8 + i, -4.3, 3.5 - i, 0], [8 + i, 4.3, 3.5 - i, Math.PI]]) { const q = new THREE.PlaneGeometry(.34, .68).rotateX(-Math.PI / 2), uv = q.attributes.uv; for (let k = 0; k < 4; k++) uv.setX(k, (ch + uv.getX(k)) / 16); const p = new THREE.Mesh(q, new THREE.MeshBasicMaterial({ map: tx, transparent: true, opacity: .8, depthWrite: false })); p.position.set(x, .034, z); p.rotation.y = r; g.add(p); }
    this.parent.add(g);
  }
  fire() {
    const m = this.magma = new THREE.Mesh(new THREE.PlaneGeometry(8.1, 8.1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: this.fu = { t: { value: 0 }, k: { value: .5 } }, vertexShader: 'varying vec2 v; void main() { v = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: NOISE + 'uniform float t, k; varying vec2 v; void main() { float a = fbm(v * 1.4 + vec2(t * .12, -t * .09)), b = fbm(v * 3.4 - a * 2.0 + t * .1); float h = smoothstep(.25, .75, a * .5 + b * .6); gl_FragColor = vec4(mix(vec3(.35, .02, .0), vec3(1.0, .42, .06), h) * (.4 + h * 2.2) * k * .8, 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' })); m.position.y = -.86; this.parent.add(m);
  }
  mark(map) { this.marks = map; for (let i = 0; i < 64; i++) this.hl.array[i] = map[this.sqs[i]] || 0; this.hl.needsUpdate = true; }
  scar(x, z, r = .8, heat = 1) { this.scars[this.si++ % 20].set(x, z, r, heat); }
  // Splits the board along a line, with fire showing through.
  fissure(a, b) { const i = this.ln++ % 4; this.lines[i].set(a.x, a.z, b.x, b.z); this.lineHeat[i] = 1.4; this.waves.push({ t: 0, life: 2.4, line: [a.x, a.z, b.x, b.z], amp: .34 }); }
  wave(x, z, amp = .5, { speed = 5.5, width = .9, life = 2.2, reach = 5 } = {}) { this.waves.push({ t: 0, life, x, z, amp, speed, width, reach }); }
  // Smashes one tile into flying blocks and leaves a hole down to the fire.
  smash(s, debris, { from = null, power = 2.6, up = 3.4, n = 17 } = {}) { this.onSmash?.(...toXZ(s));
    if (this.gone[s] || !(s in this.ix)) return false; const i = this.ix[s]; this.mesh.getMatrixAt(i, M); const m = chunkMaterial({}, 0, ((s >> 4) + s) & 1 ? LIGHT : DARK), t = trisOf(this.lump ||= new THREE.BoxGeometry(.99, .34, .99, 4, 1, 4), M); this.gone[s] = m; delete this.rise[s]; this.place(); const [x, z] = toXZ(s), p = from || new THREE.Vector3(x, -.6, z);
    for (const c of splitSolid(t, n, .35)) { const q = chunkMesh(c, m), v = q.position.clone().sub(p).setY(0); if (v.lengthSq() > .001) v.normalize(); v.multiplyScalar(power * (.25 + Math.random() * .9)); v.y = up * (.35 + Math.random() * .85); debris.add(q, v, new THREE.Vector3((Math.random() - .5) * 14, (Math.random() - .5) * 9, (Math.random() - .5) * 14), { break: q.userData.size > .5 && Math.random() < .5 ? 4 : 0, life: 3.2 + Math.random() * 2.6 }); }
    debris.wake(x, z, .9); return m;
  }
  // New blocks push up out of the fire to fill the holes.
  heal(now) { for (const s in this.gone) { if (now) { delete this.gone[s]; delete this.rise[s]; } else { this.rise[s] ??= -Math.random() * .35; } } if (now) this.place(); return Object.keys(this.gone).length > 0; }
  hole(x, z) { const s = toSq(x, z); return s >= 0 && !!this.gone[s] && !(this.rise[s] > .5); }
  clean() { this.heal(true); for (const s of this.scars) s.set(99, 99, 0, 0); for (const l of this.lines) l.set(99, 99, 99, 99); this.waves.length = 0; }
  update(dt) {
    this.t += dt; this.u.uT.value = this.t; this.fu.t.value = this.t; for (const s of this.scars) s.w = Math.max(0, s.w - dt * .2 * (.25 + s.w)); for (let i = 0; i < 4; i++) this.lineHeat[i] = Math.max(0, this.lineHeat[i] - dt * .16);
    let lifting = false; for (const s in this.rise) { lifting = true; const k = this.rise[s] += dt / .75; if (k >= 1) { const [x, z] = toXZ(+s); delete this.rise[s]; delete this.gone[s]; this.scar(x, z, .62, .45); this.onHeal?.(x, z); } }
    const busy = this.waves.length > 0 || lifting; for (let i = this.waves.length - 1; i >= 0; i--) { const w = this.waves[i]; w.t += dt; if (w.t > w.life) this.waves.splice(i, 1); }
    this.fu.k.value += ((busy ? 1.6 : .5) - this.fu.k.value) * Math.min(1, dt * 5); if (busy || this.busy) this.place(); this.busy = busy;
  }
  place(all) {
    for (let i = 0; i < 64; i++) {
      const s = this.sqs[i], [x, z] = toXZ(s); let y = 0, ax = 0, az = 0;
      for (const w of this.waves) {
        if (w.line) { const [a, b, c, d] = w.line, dx = c - a, dz = d - b, L = Math.hypot(dx, dz) || 1, h = ((x - a) * dx + (z - b) * dz) / (L * L), q = ((x - a) * -dz + (z - b) * dx) / L; if (h > -.15 && h < 1.15) { const e = w.t - Math.max(0, h) * .28; if (e > 0) { const f = Math.exp(-q * q * 1.6), k = Math.exp(-e * 2.1) * Math.min(1, e * 14); y += w.amp * f * k * Math.cos(e * 7.5) * (1 - w.t / w.life); const sg = Math.sign(q || 1) * f * k * .3; ax += dx / L * sg; az += dz / L * sg; } } continue; }
        const d = Math.hypot(x - w.x, z - w.z), e = w.t * w.speed - d; if (e < 0) continue; const fall = Math.max(0, 1 - d / w.reach) ** 1.2, k = Math.sin(Math.min(Math.PI, e / w.width * 1.4)) + .22 * Math.sin(e * 2.6) * Math.exp(-e * .7); y += w.amp * fall * k * Math.exp(-e * .35); const g = w.amp * fall * Math.cos(Math.min(Math.PI, e / w.width * 1.4)) * Math.exp(-e * .7) * .55; if (d > .1) { ax += (z - w.z) / d * -g; az += (x - w.x) / d * g; }
      }
      if (this.gone[s]) { const k = this.rise[s]; y = k > 0 ? -1.25 + 1.25 * (1 + 2.2 * (k - 1) ** 3 + 1.2 * (k - 1) ** 2) : -3; ax = az = 0; }
      this.y[s] = y; this.tilt[s][0] = ax; this.tilt[s][1] = az; M.compose(P.set(x, y - .17, z), Q.setFromEuler(E.set(ax, 0, az)), S); this.mesh.setMatrixAt(i, M);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  heightAt(x, z) { const s = toSq(x, z); return s < 0 ? 0 : this.y[s]; }
}

// The hall around the board, shown on normal screens and hidden in AR.
export function buildHall(scene) {
  const g = new THREE.Group(); g.userData.pillars = [];
  const sky = new THREE.Mesh(new THREE.SphereGeometry(60, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { t: { value: 0 }, bolt: { value: 0 }, dir: { value: new THREE.Vector3(-.5, .3, -.8) }, hue: { value: new THREE.Color(1, 1, 1) } }, vertexShader: 'varying vec3 v; void main() { v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: NOISE + `uniform float t, bolt; uniform vec3 dir, hue; varying vec3 v; void main() { vec3 d = normalize(v); float a = atan(d.z, d.x), h = d.y; vec2 q = vec2(cos(a), sin(a)) * 2.2; float c = fbm(q * 1.3 + vec2(h * 5.0, t * .012)), c2 = fbm(q * 2.6 + vec2(-t * .02, h * 8.0) + c * 1.5); vec3 lo = vec3(.115, .03, .022) * hue, hi = vec3(.022, .023, .032); vec3 s = mix(lo, hi, smoothstep(-.06, .5, h)); s *= .35 + c2 * 1.5; s += vec3(.05, .05, .065) * smoothstep(.45, .8, c2) * smoothstep(.05, .4, h); float sun = pow(max(0.0, dot(d, normalize(vec3(-.55, .12, -1.0)))), 24.0); s += vec3(.75, .24, .08) * hue * sun * (.1 + c2 * .75); s += vec3(.55, .65, 1.0) * bolt * (.12 + smoothstep(.3, .75, c2) * 1.3) * pow(max(0.0, dot(d, normalize(dir))), 5.0); { vec3 e = normalize(dir); vec3 sx = normalize(cross(e, vec3(0.0, 1.0, 0.0))); float lx = dot(d, sx), ly = d.y; float wob = (fbm(vec2(ly * 9.0, t * 3.0 + dir.x * 40.0)) - .5) * .22 + (n2(vec2(ly * 46.0, dir.z * 50.0)) - .5) * .03; float ln = smoothstep(.006, 0.0, abs(lx - wob)) * step(0.0, dot(d, e)) * step(0.0, ly) * smoothstep(.75, .3, ly); s += vec3(1.0, 1.1, 1.5) * ln * bolt * 1.6; }
 s = mix(vec3(.012, .011, .013), s, smoothstep(-.12, .02, h)); gl_FragColor = vec4(pow(s, vec3(1.8)) * 1.9, 1.0);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` })); g.add(sky); g.userData.sky = sky;
  const rock = new THREE.MeshStandardMaterial({ color: 0x1b1a1d, roughness: .95 }), tint = m => { m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.0)).xyz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;' + NOISE).replace('#include <color_fragment>', '#include <color_fragment>\nfloat q = fbm(vW.xz * 1.7 + vW.y * 2.0), j = fbm(vW.xz * 9.0 + vW.y * 7.0); diffuseColor.rgb *= .35 + 1.3 * q; diffuseColor.rgb *= .6 + .8 * j;'); }; return m; }; tint(rock);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(26, 64).rotateX(-Math.PI / 2), rock); floor.position.y = -.78; floor.receiveShadow = true; g.add(floor);
  // Broken pillars in a ring, jagged at the top.
  let seed = 5; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647, stone = tint(new THREE.MeshStandardMaterial({ color: 0x35323a, roughness: .9, side: THREE.DoubleSide }));
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2 + .26, d = 8.4 + R() * 1.4, h = 2.9 + R() * 3.6, x = Math.cos(a) * d, z = Math.sin(a) * d; const c = new THREE.CylinderGeometry(.5, .56, h, 14, 6), p = c.attributes.position; for (let k = 0; k < p.count; k++) { const y = p.getY(k); if (y > h / 2 - .02) p.setY(k, y - R() * .4 * (h > 5 ? .25 : 1)); const an = Math.atan2(p.getZ(k), p.getX(k)), f = 1 - .09 * Math.abs(Math.sin(an * 7)); p.setX(k, p.getX(k) * f); p.setZ(k, p.getZ(k) * f); } c.computeVertexNormals();
    const m = new THREE.Mesh(c, stone); m.position.set(x, h / 2 - .55, z); m.castShadow = m.receiveShadow = true; g.userData.pillars.push({ mesh: m, x, z, h: h - .5 }); const b = new THREE.Mesh(new RoundedBoxGeometry(1.5, .34, 1.5, 1, .05), stone); b.position.set(x, -.6, z); b.rotation.y = -a; b.castShadow = b.receiveShadow = true; g.add(m, b);
    if (h < 4) for (let k = 0; k < 3; k++) { const q = new THREE.Mesh(new THREE.DodecahedronGeometry(.22 + R() * .4, 0), stone); q.position.set(x + (R() - .5) * 2.8, -.62 + R() * .1, z + (R() - .5) * 2.8); q.rotation.set(R() * 6, R() * 6, R() * 6); q.castShadow = q.receiveShadow = true; g.add(q); }
  }
  // Fire bowls at the corners.
  g.userData.fires = []; for (const [x, z] of [[-6.4, -6.2], [6.4, -6.2], [-6.4, 6.2], [6.4, 6.2]]) { const iron = new THREE.MeshStandardMaterial({ color: 0x15130f, metalness: .9, roughness: .5 }), s = new THREE.Mesh(new THREE.CylinderGeometry(.07, .16, 1.3, 7), iron), b = new THREE.Mesh(new THREE.CylinderGeometry(.46, .2, .32, 12, 1, true), iron); iron.side = THREE.DoubleSide; s.position.set(x, -.15, z); b.position.set(x, .62, z); s.castShadow = b.castShadow = true; const l = new THREE.PointLight(0xff7a2a, 16, 9, 1.7); l.position.set(x, 1.25, z); g.add(s, b, l); g.userData.fires.push({ p: new THREE.Vector3(x, .72, z), l, o: Math.random() * 9 }); }
  g.position.y = -.42; for (const f of g.userData.fires) f.p.y -= .42; scene.add(g); return g;
}
