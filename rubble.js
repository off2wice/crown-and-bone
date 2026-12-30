// Everything that breaks off or rises up: solid shards, bones, skeletal hands, blades of light, ghosts and falling pillars.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { NOISE } from './fx.js';
import { N3 } from './noise.js';
import { cutSolid, splitSolid, chunkMesh, chunkMaterial } from './fracture.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rnd = (s = 1) => (Math.random() * 2 - 1) * s, M = new THREE.Matrix4(), S = V(), DQ = new THREE.Quaternion(), AX = V();

// Triangle list (position, normal, uv) of any geometry, moved by a matrix. Same layout the fracture code uses.
export function trisOf(geo, matrix) { const g = (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(matrix), p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv, f = new Float32Array(p.count * 8); for (let i = 0; i < p.count; i++) f.set([p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), u ? u.getX(i) : 0, u ? u.getY(i) : 0], i * 8); g.dispose(); return f; }

// A long bone with knuckles at both ends, standing on the origin along +Y.
export function boneGeo(len, r, seg = 9) {
  const P = [[.01, 0], [1.25, .015], [1.6, .07], [1.35, .14], [.85, .24], [.7, .45], [.75, .65], [1.0, .8], [1.55, .89], [1.5, .96], [.9, .995], [.01, 1]].map(([x, y]) => new THREE.Vector2(x * r, y * len)), g = new THREE.LatheGeometry(P, seg), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i) / len, k = y < .2 || y > .82 ? 1.22 : 1; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) / k); } g.computeVertexNormals(); return g;
}
function boneMaterial(clip = -9) {
  const m = new THREE.MeshStandardMaterial({ color: 0x8f8268, roughness: .72, metalness: 0 }), u = m.userData.u = { uClip: { value: clip }, uGlow: { value: 0 } };
  m.onBeforeCompile = s => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW, vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position; vec4 wp = vec4(position, 1.0);\n#ifdef USE_INSTANCING\nwp = instanceMatrix * wp;\n#endif\nvW = (modelMatrix * wp).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW, vO; uniform float uClip, uGlow;' + NOISE).replace('#include <color_fragment>', '#include <color_fragment>\nif (vW.y < uClip) discard; float q = fbm(vO.xy * 7.0 + vO.z * 5.0), j = fbm(vO.yz * 23.0 + vO.x * 11.0); diffuseColor.rgb *= .32 + 1.05 * q; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.05, .035, .02), smoothstep(.45, .72, j) * .85);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vec3(.03, .9, .28) * (uGlow * smoothstep(.66, .8, j) * 1.1 + smoothstep(.1, -.9, vW.y) * .35);'); };
  m.customProgramCacheKey = () => 'bone'; return m;
}

// ---- Loose shards: hundreds of small solid pieces drawn in two calls ----
export class Shards {
  constructor(parent, floor) {
    this.floor = floor; this.eye = V(0, 99, 0); const rock = new THREE.IcosahedronGeometry(.5, 0), p = rock.attributes.position, h = {}; for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => v.toFixed(2)).join(), f = h[k] ||= .55 + Math.random() * .75; p.setXYZ(i, p.getX(i) * f, p.getY(i) * f * .8, p.getZ(i) * f); } rock.computeVertexNormals();
    this.sets = { rock: this.set(parent, rock, 650), bone: this.set(parent, boneGeo(1, .11, 6).translate(0, -.5, 0), 320), meat: this.set(parent, meatGeo(), 420, .17) };
  }
  set(parent, g, max, rough = .82) {
    const glow = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3); glow.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aGlow', glow); const m = new THREE.MeshStandardMaterial({ roughness: rough, metalness: rough > .5 ? .15 : 0 });
    m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aGlow; varying vec3 vG, vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = aGlow;' + (rough < .5 ? ' vO = position;' : '')); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vG, vO;' + N3).replace('#include <emissivemap_fragment>', (rough < .5 ? 'float f = n3(vO * vec3(13.0, 13.0, 4.0)) * .65 + n3(vO * 19.0) * .35; diffuseColor.rgb *= .12 + f * f * 3.0; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .27, .18) * (.4 + diffuseColor.r * 2.0), smoothstep(.70, .80, n3(vO * vec3(16.0, 16.0, 5.0) + 7.0)) * .7); roughnessFactor = .18 + .4 * f; ' : '') + 'totalEmissiveRadiance += vG;'); }; m.customProgramCacheKey = () => 'shard' + (rough < .5);
    const mesh = new THREE.InstancedMesh(g, m, max); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.setColorAt(0, new THREE.Color(1, 1, 1)); mesh.instanceColor.setUsage(THREE.DynamicDrawUsage); mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.count = 0; parent.add(mesh); return { mesh, glow, max, list: [] };
  }
  // Throws n shards from around p.
  burst(kind, p, n, { r = .2, h = .35, speed = 3, up = 2.5, dir = null, size = .07, hot = null, color = null, pull = null, wet = -1 } = {}) {
    const set = this.sets[kind]; for (let i = 0; i < n; i++) { if (set.list.length >= set.max) set.list.shift(); const a = Math.random() * 6.283, q = Math.sqrt(Math.random()), v = V(Math.cos(a) * speed * (.2 + Math.random()), up * (.25 + Math.random()), Math.sin(a) * speed * (.2 + Math.random())); if (dir) v.addScaledVector(dir, speed * (.4 + Math.random() * 1.1)); const s = size * (.35 + Math.random() ** 2.2 * 1.9), g = .75 + Math.random() * .5;
      set.list.push({ p: V(p.x + Math.cos(a) * q * r, p.y + rnd(h), p.z + Math.sin(a) * q * r), v, q: new THREE.Quaternion().setFromAxisAngle(V(rnd(), rnd(), rnd()).normalize(), Math.random() * 6), w: V(rnd(16), rnd(16), rnd(16)), s, t: 0, life: 4 + Math.random() * 6, hot, heat: hot ? .5 + Math.random() * .8 : 0, c: (color || (kind === 'bone' ? BONE : ROCK)).clone().multiplyScalar(g), pull, wet }); }
  }
  update(dt) {
    for (const k in this.sets) { const { mesh, glow, list } = this.sets[k]; let n = 0;
      for (let i = list.length - 1; i >= 0; i--) { const e = list[i]; e.t += dt; let s = e.s; if (e.t > e.life) { s *= 1 - (e.t - e.life); if (s <= .001) { list.splice(i, 1); continue; } }
        if (e.pull) { const d = S.copy(e.pull.at).sub(e.p).length(); if (d < .16) { list.splice(i, 1); continue; } AX.crossVectors(S.normalize(), e.pull.axis); e.v.multiplyScalar(Math.exp(-2 * dt)).addScaledVector(S, e.pull.g * dt * (1 + .5 / d)).addScaledVector(AX, e.pull.spin * dt); e.p.addScaledVector(e.v, dt); }
        else if (!e.still) { e.v.y -= 9.5 * dt; e.p.addScaledVector(e.v, dt); const f = this.floor(e.p.x, e.p.z) + e.s * .32; if (e.p.y < f) { if (f < -.5 && f > -1) { list.splice(i, 1); continue; } e.p.y = f; const hit = -e.v.y; if (e.wet >= 0 && hit > .7) this.onWet?.(e, hit); e.v.y = hit > .7 ? hit * .32 : 0; e.v.x *= .62; e.v.z *= .62; e.w.multiplyScalar(.55); if (hit < .7 && e.v.x ** 2 + e.v.z ** 2 < .03) e.still = true; } if (e.p.y < -5) { list.splice(i, 1); continue; } }
        const l = e.still ? 0 : e.w.length(); if (l > .01) e.q.premultiply(DQ.setFromAxisAngle(AX.copy(e.w).divideScalar(l), l * dt)); if (e.heat > 0) e.heat = Math.max(0, e.heat - dt * .42);
        if (e.p.distanceToSquared(this.eye) < .6) continue; mesh.setMatrixAt(n, M.compose(e.p, e.q, S.setScalar(s))); mesh.setColorAt(n, e.c); const g = e.hot ? e.heat ** 3 * (k === 'bone' ? .22 : .8) : 0; glow.setXYZ(n, e.hot ? e.hot.r * g : 0, e.hot ? e.hot.g * g : 0, e.hot ? e.hot.b * g : 0); n++; }
      mesh.count = n; if (n) mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = glow.needsUpdate = true; }
  }
  wake() { for (const k in this.sets) for (const e of this.sets[k].list) e.still = false; }
  clear() { for (const k in this.sets) this.sets[k].list.length = 0; }
}
// A torn lump, longer than it is wide.
function meatGeo() { const s = new THREE.IcosahedronGeometry(.5, 2); s.deleteAttribute('normal'); s.deleteAttribute('uv'); const g = mergeVertices(s, .001), p = g.attributes.position, h = {}; for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => v.toFixed(2)).join(), f = h[k] ||= .62 + Math.random() * .5 + .25 * Math.sin(p.getZ(i) * 11 + p.getX(i) * 7); p.setXYZ(i, p.getX(i) * f * .72, p.getY(i) * f * .5, p.getZ(i) * f * 1.45); } g.computeVertexNormals(); return g; }
const ROCK = new THREE.Color(.075, .068, .066), BONE = new THREE.Color(.42, .37, .28);

// ---- A giant skeletal claw that rises out of the board, palm up ----
export class Claw {
  constructor(parent, scale = 1) {
    this.root = new THREE.Group(); this.root.scale.setScalar(scale); this.m = boneMaterial(-.92); const add = (p, g, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, this.m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
    for (const x of [-.1, .1]) { const b = add(this.root, boneGeo(2.6, .062, 11), x, -2.72, x * .3); b.rotation.z = -x * .1; }
    for (let i = 0; i < 8; i++) { const a = i * 2.4, g = new THREE.IcosahedronGeometry(.095, 1); add(this.root, g, Math.cos(a) * .15, -.06 - (i % 2) * .1, Math.sin(a) * .15).scale.set(1.1, .8, 1); }
    this.f = [-66, -22, 22, 66, 180].map((deg, i) => { const g = new THREE.Group(); g.rotation.y = deg * Math.PI / 180; this.root.add(g); const mc = add(g, boneGeo(.6, .046), 0, -.04, .02); mc.rotation.x = Math.PI / 2 - .1; const J = []; let p = g, y = 0; const L = i === 4 ? [.56, .46, .36] : [.7 - Math.abs(i - 1.5) * .05, .52, .4]; L.forEach((l, k) => { const j = new THREE.Group(); if (k) j.position.y = y; else j.position.set(0, .02, .6); p.add(j); add(j, boneGeo(l, .05 - k * .009)); if (k === 2) { const c = add(j, new THREE.ConeGeometry(.034, .42, 7), 0, l + .16, -.02); c.rotation.x = -.16; } p = j; y = l * .97; J.push(j); }); return J; });
    this.curl(0); parent.add(this.root);
  }
  // 0 is wide open, 1 is a closed fist.
  curl(k, wob = 0) { this.f.forEach(([a, b, c], i) => { const w = wob * Math.sin(performance.now() / 60 + i * 2); a.rotation.x = .42 - k * .62 + w; b.rotation.x = -.18 - k * .72 + w; c.rotation.x = -.22 - k * .85; }); }
  glow(v) { this.m.userData.u.uGlow.value = v; }
  free() { this.root.removeFromParent(); this.root.traverse(o => o.geometry?.dispose()); this.m.dispose(); }
}
let armG = null, armM = null;
// One small reaching arm. All arms share a single model.
export function arm(parent) {
  if (!armG) { const L = [], put = (g, m) => L.push((g.index ? g.toNonIndexed() : g).applyMatrix4(m)), T = (x, y, z, rx = 0, rz = 0, ry = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z); put(boneGeo(.62, .03, 6), T(-.028, -.6, 0)); put(boneGeo(.62, .026, 6), T(.03, -.6, 0)); for (let i = 0; i < 5; i++) { const a = -.7 + i * .35, x = -.05 + i * .025; put(boneGeo(.14, .017, 5), T(x, .02, 0, .1, -a * .6)); put(boneGeo(.1, .014, 5), T(x + Math.sin(a * .6) * .14, .155, .014, .75, -a * .5)); put(boneGeo(.09, .011, 5), T(x + Math.sin(a * .6) * .18, .225, .08, 1.5, -a * .3)); } armG = mergeGeometries(L); armM = boneMaterial(-.92); armM.userData.u.uGlow.value = .4; }
  const m = new THREE.Mesh(armG, armM); m.castShadow = true; parent.add(m); return m;
}

// ---- A sword made of light, point down, tip at the origin ----
let swordG = null; const swordM = {};
export function lightSword(parent, c, scale = 1) {
  if (!swordG) { const b = new THREE.CylinderGeometry(.075, .062, 1.0, 4, 1).scale(1, 1, .32).translate(0, .72, 0), t = new THREE.CylinderGeometry(.062, 0, .24, 4, 1).scale(1, 1, .32).translate(0, .11, 0), g = new THREE.CylinderGeometry(.03, .03, .44, 6).rotateZ(Math.PI / 2).translate(0, 1.23, 0), h = new THREE.CylinderGeometry(.024, .024, .3, 6).translate(0, 1.38, 0), k = new THREE.IcosahedronGeometry(.05, 0).translate(0, 1.55, 0); swordG = mergeGeometries([b, t, g, h, k].map(x => x.index ? x.toNonIndexed() : x)); }
  const key = c.getHexString(), m = swordM[key] ||= [new THREE.MeshBasicMaterial({ color: new THREE.Color(c.r * 1.5 + .12, c.g * 1.5 + .06, c.b * 1.5 + .03) }), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: .16, blending: THREE.AdditiveBlending, depthWrite: false })], g = new THREE.Group(), a = new THREE.Mesh(swordG, m[0]), b = new THREE.Mesh(swordG, m[1]); b.scale.set(1.4, 1.02, 2.2); b.position.y = -.02; g.add(a, b); g.scale.setScalar(scale); parent.add(g); return g;
}

// ---- The glowing copy of a character: souls and afterimages ----
export function ghostMesh(parts, c) {
  let n = 0; for (const { tris } of parts) n += tris.length / 8; const p = new Float32Array(n * 3), q = new Float32Array(n * 3); let i = 0, lo = 9, hi = -9; const o = V(); for (const { tris } of parts) for (let k = 0; k < tris.length; k += 8, i++) { p.set([tris[k], tris[k + 1], tris[k + 2]], i * 3); q.set([tris[k + 3], tris[k + 4], tris[k + 5]], i * 3); o.x += tris[k] / n; o.z += tris[k + 2] / n; lo = Math.min(lo, tris[k + 1]); hi = Math.max(hi, tris[k + 1]); } o.y = (lo + hi) / 2; for (let k = 0; k < p.length; k += 3) { p[k] -= o.x; p[k + 1] -= o.y; p[k + 2] -= o.z; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(q, 3));
  const u = { c: { value: c }, a: { value: 1 }, t: { value: 0 }, w: { value: 0 }, tail: { value: V() } }, m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: NOISE + 'uniform float t, w; uniform vec3 tail; varying vec3 vN, vE; varying float vY; void main() { vec3 p = position; float k = clamp(.5 - p.y, 0.0, 1.2); p += tail * k * k; p.x += sin(p.y * 9.0 + t * 11.0) * w * (.3 + k); p.z += cos(p.y * 7.0 - t * 9.0) * w * (.3 + k); vY = position.y; vec4 m = modelViewMatrix * vec4(p, 1.0); vN = normalize(normalMatrix * normal); vE = normalize(-m.xyz); gl_Position = projectionMatrix * m; }', fragmentShader: NOISE + 'uniform vec3 c; uniform float a, t; varying vec3 vN, vE; varying float vY; void main() { float f = pow(max(1.0 - abs(dot(normalize(vN + 1e-5), normalize(vE + 1e-5))), 0.0), 1.6); float n = fbm(vec2(vY * 6.0 - t * 2.5, f * 3.0)); float v = (f * 1.1 + .1) * (.5 + n) * a; gl_FragColor = vec4(c * v * 1.6 + v * v * .3, v); }' })); m.position.copy(o); m.frustumCulled = false; m.userData.u = u; return m;
}

// ---- Pillars that can be knocked down ----
export class Pillars {
  constructor(hall, world, debris) { this.hall = hall; this.world = world; this.debris = debris; this.list = hall.userData.pillars; this.bits = []; this.R = new THREE.Raycaster(); }
  // The standing pillar closest to a direction, or null when the hall is hidden.
  pick(from, dir) { if (!this.hall.visible) return null; let best = null, bs = -1; for (const p of this.list) { if (p.down) continue; const d = V(p.x - from.x, 0, p.z - from.z), l = d.length(), k = d.dot(dir) / l - l * .004 + p.h * .05; if (k > bs) { bs = k; best = p; } } return best; }
  smash(p, y, dir) {
    if (p.down) return; p.down = true; p.mesh.updateWorldMatrix(true, false); const t = trisOf(p.mesh.geometry, new THREE.Matrix4().copy(this.world.matrixWorld).invert().multiply(p.mesh.matrixWorld)), n = V(rnd(.25), 1, rnd(.25)).normalize(), [top, low] = cutSolid(t, n, n.dot(V(p.x, y - .25, p.z))) || [t, []]; p.mesh.visible = false; const stone = this.stone ||= chunkMaterial({}, 0, new THREE.Color(.05, .047, .055)); stone.userData.u.uHeat.value = .05; if (low.length > 71) { const s = chunkMesh(low, stone); this.world.add(s); this.bits.push(s); }
    if (top.length < 72) return; const at = V(p.x, y, p.z); for (const c of splitSolid(top, 30, 1.2)) { const m = chunkMesh(c, stone), k = Math.max(0, 1 - Math.abs(m.position.y - y) / 1.6), v = m.position.clone().sub(at).setY(0).multiplyScalar(2.5 * k).addScaledVector(dir, .6 + 4.2 * k * Math.random()); v.y = 1.8 * k * Math.random(); this.debris.add(m, v, V(rnd(3), rnd(2), rnd(3)), { life: 60, big: true, break: m.userData.size > 1.3 ? 4 : 0 }); }
  }
  reset() { for (const b of this.bits) { b.removeFromParent(); b.geometry.dispose(); } this.bits.length = 0; for (const p of this.list) { p.down = false; p.mesh.visible = true; } }
}
