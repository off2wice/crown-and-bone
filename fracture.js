// Destruction: freezes a character in its current pose, cuts it with real planes, and simulates the pieces.
import * as THREE from 'three';
import { N3 as NOISE3 } from './noise.js';

const V = () => new THREE.Vector3(), a = V(), b = V(), c = V(), n0 = V(), M = new THREE.Matrix4(), N3 = new THREE.Matrix3();
const MOLTEN = { w: new THREE.Color(1, .2, .025), b: new THREE.Color(.03, .85, .24) };
const STRIDE = 8; // position 3, normal 3, uv 2

// Turns every mesh of a unit into one flat triangle list in the parent's space, exactly as posed right now.
export function bake(unit, parent) {
  parent.updateMatrixWorld(true); unit.root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(parent.matrixWorld).invert(), out = [];
  for (const mesh of unit.meshes) {
    const g = mesh.geometry, p = g.attributes.position, nr = g.attributes.normal, uv = g.attributes.uv, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, ix = g.index.array;
    mesh.skeleton.update(); const bm = mesh.skeleton.boneMatrices, W = new Float32Array(p.count * 6); M.multiplyMatrices(inv, mesh.matrixWorld);
    const e = M.elements, mw = new THREE.Matrix4().multiplyMatrices(M, mesh.bindMatrixInverse); N3.setFromMatrix4(mw); const T = mw.elements;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), nx = nr.getX(i), ny = nr.getY(i), nz = nr.getZ(i); let px = 0, py = 0, pz = 0, qx = 0, qy = 0, qz = 0;
      for (let k = 0; k < 4; k++) {
        const w = sw.getComponent(i, k); if (!w) continue; const o = si.getComponent(i, k) * 16;
        px += w * (bm[o] * x + bm[o + 4] * y + bm[o + 8] * z + bm[o + 12]); py += w * (bm[o + 1] * x + bm[o + 5] * y + bm[o + 9] * z + bm[o + 13]); pz += w * (bm[o + 2] * x + bm[o + 6] * y + bm[o + 10] * z + bm[o + 14]);
        qx += w * (bm[o] * nx + bm[o + 4] * ny + bm[o + 8] * nz); qy += w * (bm[o + 1] * nx + bm[o + 5] * ny + bm[o + 9] * nz); qz += w * (bm[o + 2] * nx + bm[o + 6] * ny + bm[o + 10] * nz);
      }
      const j = i * 6; W[j] = T[0] * px + T[4] * py + T[8] * pz + T[12]; W[j + 1] = T[1] * px + T[5] * py + T[9] * pz + T[13]; W[j + 2] = T[2] * px + T[6] * py + T[10] * pz + T[14];
      const rx = T[0] * qx + T[4] * qy + T[8] * qz, ry = T[1] * qx + T[5] * qy + T[9] * qz, rz = T[2] * qx + T[6] * qy + T[10] * qz, l = Math.hypot(rx, ry, rz) || 1; W[j + 3] = rx / l; W[j + 4] = ry / l; W[j + 5] = rz / l;
    }
    const f = new Float32Array(ix.length * STRIDE);
    for (let i = 0; i < ix.length; i++) { const s = ix[i], d = i * STRIDE; for (let k = 0; k < 6; k++) f[d + k] = W[s * 6 + k]; f[d + 6] = uv.getX(s); f[d + 7] = uv.getY(s); }
    out.push({ tris: f, material: mesh.material });
  }
  return out;
}

// Splits a triangle list by the plane n·p = d. Returns [the side n points to, the other side].
export function cut(tris, n, d) {
  const L = tris.length / STRIDE, pos = new Float32Array(tris.length * 2 + 64), neg = new Float32Array(tris.length * 2 + 64); let ip = 0, iq = 0; const D = [0, 0, 0];
  const lerp = (o, at, i, j, t) => { for (let k = 0; k < STRIDE; k++) o[at + k] = tris[i + k] + (tris[j + k] - tris[i + k]) * t; };
  for (let t = 0; t < L; t += 3) {
    const o = t * STRIDE; let s = 0;
    for (let k = 0; k < 3; k++) { const v = o + k * STRIDE; D[k] = tris[v] * n.x + tris[v + 1] * n.y + tris[v + 2] * n.z - d; if (D[k] >= 0) s++; }
    if (s === 3) { pos.set(tris.subarray(o, o + 24), ip); ip += 24; continue; }
    if (!s) { neg.set(tris.subarray(o, o + 24), iq); iq += 24; continue; }
    // One corner stands alone on its side, so the triangle becomes one triangle there and two on the other side.
    let k = 0; const lone = s === 1; while ((D[k] >= 0) !== lone) k++;
    const A = o + k * STRIDE, B = o + (k + 1) % 3 * STRIDE, C = o + (k + 2) % 3 * STRIDE, ta = D[k] / (D[k] - D[(k + 1) % 3]), tc = D[k] / (D[k] - D[(k + 2) % 3]);
    const one = lone ? pos : neg, two = lone ? neg : pos; let i1 = lone ? ip : iq, i2 = lone ? iq : ip;
    one.set(tris.subarray(A, A + 8), i1); lerp(one, i1 + 8, A, B, ta); lerp(one, i1 + 16, A, C, tc); i1 += 24;
    lerp(two, i2, A, B, ta); two.set(tris.subarray(B, B + 8), i2 + 8); two.set(tris.subarray(C, C + 8), i2 + 16);
    lerp(two, i2 + 24, A, B, ta); two.set(tris.subarray(C, C + 8), i2 + 32); lerp(two, i2 + 40, A, C, tc); i2 += 48;
    if (lone) { ip = i1; iq = i2; } else { iq = i1; ip = i2; }
  }
  return [pos.slice(0, ip), neg.slice(0, iq)];
}

const centre = t => { let x = 0, y = 0, z = 0; const n = t.length / STRIDE; for (let i = 0; i < t.length; i += STRIDE) { x += t[i]; y += t[i + 1]; z += t[i + 2]; } return V().set(x / n, y / n, z / n); };
const rnd = (s = 1) => (Math.random() * 2 - 1) * s;

// Breaks a triangle list into about n chunks by cutting the biggest piece again and again.
export function split(tris, n, up = .45) {
  let parts = [tris];
  while (parts.length < n) {
    parts.sort((x, y) => y.length - x.length); const t = parts.shift(); if (t.length < 24 * 12) { parts.push(t); break; }
    const q = centre(t); let r = V().set(rnd(), rnd(up) + (Math.random() < .5 ? .8 : 0), rnd()).normalize(), [x, y] = cut(t, r, q.dot(r) + rnd(.03));
    if (!x.length || !y.length) { r = V().set(rnd(), rnd(), rnd()).normalize(); [x, y] = cut(t, r, q.dot(r)); }
    if (x.length) parts.push(x); if (y.length) parts.push(y);
  }
  return parts.filter(t => t.length >= 72);
}

// The same for solid convex blocks such as tiles and pillars: every cut is closed, so the pieces are solid stone.
export function cutSolid(t, r, d) {
  const [x, y] = cut(t, r, d); if (!x.length || !y.length) return null; const pts = []; for (let i = 0; i < x.length; i += 8) if (Math.abs(x[i] * r.x + x[i + 1] * r.y + x[i + 2] * r.z - d) < 1e-4) pts.push([x[i], x[i + 1], x[i + 2]]); if (pts.length < 3) return [x, y];
  const c = [0, 1, 2].map(k => pts.reduce((s, p) => s + p[k], 0) / pts.length), u = V().set(Math.abs(r.y) > .9 ? 1 : 0, Math.abs(r.y) > .9 ? 0 : 1, 0).cross(r).normalize(), w = V().crossVectors(r, u), an = p => Math.atan2((p[0] - c[0]) * w.x + (p[1] - c[1]) * w.y + (p[2] - c[2]) * w.z, (p[0] - c[0]) * u.x + (p[1] - c[1]) * u.y + (p[2] - c[2]) * u.z), S = pts.map(p => [an(p), p]).sort((a, b) => a[0] - b[0]), ring = S.filter((e, i) => !i || e[0] - S[i - 1][0] > .02).map(e => e[1]), cap = s => { const f = []; for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; for (const p of s > 0 ? [c, b, a] : [c, a, b]) f.push(p[0], p[1], p[2], -r.x * s, -r.y * s, -r.z * s, 9, 9); } return f; }, join = (a, f) => { const o = new Float32Array(a.length + f.length); o.set(a); o.set(f, a.length); return o; };
  return [join(x, cap(1)), join(y, cap(-1))];
}
export function splitSolid(tris, n, up = .5) {
  let parts = [tris]; const vol = t => { let lo = [9, 9, 9], hi = [-9, -9, -9]; for (let i = 0; i < t.length; i += 8) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], t[i + k]); hi[k] = Math.max(hi[k], t[i + k]); } return Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]); };
  for (let g = 0; parts.length < n && g < n * 3; g++) {
    parts.sort((x, y) => vol(y) - vol(x)); const t = parts.shift(), q = centre(t), r = V().set(rnd(), rnd(up), rnd()).normalize(), d = q.dot(r) + rnd(.04), h = cutSolid(t, r, d); parts.push(...(h || [t]));
  }
  return parts.filter(t => t.length >= 72);
}

// Chunk material: the inside of a broken piece burns white-hot, then cools to dark stone.
export function chunkMaterial(src, side, stone = null) {
  const m = new THREE.MeshStandardMaterial({ ...(stone ? {} : { map: src.map, normalMap: src.normalMap, roughnessMap: src.roughnessMap, metalnessMap: src.metalnessMap }), metalness: 1, roughness: 1, alphaTest: .5, side: THREE.DoubleSide });
  if (stone) { m.color.copy(stone); m.metalness = .05; m.roughness = .85; }
  const u = m.userData.u = { uDead: { value: 0 }, uHeat: { value: 1 }, uHot: { value: MOLTEN[side ? 'b' : 'w'] }, uAsh: { value: 0 }, uCut: { value: stone ? 1 : 0 }, uGore: { value: 0 } };
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj; varying float vCap;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position; vCap = step(5.0, uv.x);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vObj; varying float vCap; uniform float uHeat, uAsh, uDead, uCut, uGore; uniform vec3 uHot;
${NOISE3}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        float ash = n3(vObj * 22.0) * .7 + n3(vObj * 60.0) * .3; if (uAsh > 0.0 && ash < uAsh) discard;`)
      .replace('#include <emissivemap_fragment>', `
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(.33))) * .5 + .025, uDead); float inside = !gl_FrontFacing && dot(normalize(vNormal), normalize(vViewPosition)) < .1 ? 1.0 : 0.0; float vein = .5 + .5 * n3(vObj * 34.0); if (uCut > .5) { inside = max(inside, vCap); float a = n3(vObj * 9.0), b = n3(vObj * 21.0 + 5.0); diffuseColor.rgb *= .45 + .9 * a; diffuseColor.rgb *= .7 + .6 * b; vein = pow(1.0 - abs(b - .5) * 2.0, 13.0) * (.25 + a) * .8 + .22 * uHeat * uHeat * smoothstep(.45, .9, a); }
        if (inside > .5) { diffuseColor.rgb = vec3(.035, .03, .03) + vein * .03; metalnessFactor = 0.0; roughnessFactor = .95; if (vCap < .5) { vec3 fn = cross(dFdx(vViewPosition), dFdy(vViewPosition)); if (dot(fn, fn) > 1e-20) normal = normalize(fn); } }
        // Flesh: wet and stringy with flecks of bone inside, and splashed with blood outside. 1 is the Order, 2 the Grave.
        if (uGore > .5) { float f = n3(vObj * vec3(20.0, 55.0, 20.0)) * .6 + n3(vObj * 26.0) * .4, sp = n3(vObj * 13.0) * .62 + n3(vObj * 41.0) * .38; bool red = uGore < 1.5; vec3 wet = red ? vec3(.17, .002, .003) : vec3(.013, .034, .009);
          if (inside > .5) { vec3 mt = red ? mix(vec3(.07, .001, .002), vec3(.36, .022, .018), f * f * 1.5) : mix(vec3(.010, .020, .007), vec3(.055, .095, .030), f * f * 1.5); mt = mix(mt, red ? vec3(.62, .47, .33) : vec3(.26, .24, .15), smoothstep(.74, .80, n3(vObj * 31.0 + 3.0))); diffuseColor.rgb = mt; roughnessFactor = .16; totalEmissiveRadiance += mt * .10; } else { float b = smoothstep(.50, .54, sp); diffuseColor.rgb = mix(diffuseColor.rgb, wet, b * .95); roughnessFactor = mix(roughnessFactor, .16, b); metalnessFactor *= 1.0 - b; } }
        totalEmissiveRadiance += inside * uHot * (.2 + uHeat * 1.0 + pow(uHeat, 8.0) * 2.0) * uHeat * (uCut > .5 ? vein * 1.6 : vein * vein * .95) * (uGore > .5 ? .07 : 1.0);
        if (uAsh > 0.0) totalEmissiveRadiance += uHot * 5.0 * smoothstep(.07, 0.0, ash - uAsh);`);
  };
  m.customProgramCacheKey = () => 'chunk';
  return m;
}

export function chunkMesh(tris, material) {
  const o = centre(tris), n = tris.length / STRIDE, p = new Float32Array(n * 3), q = new Float32Array(n * 3), u = new Float32Array(n * 2), lo = [9, 9, 9], hi = [-9, -9, -9];
  for (let i = 0; i < n; i++) {
    const s = i * STRIDE; p[i * 3] = tris[s] - o.x; p[i * 3 + 1] = tris[s + 1] - o.y; p[i * 3 + 2] = tris[s + 2] - o.z; q[i * 3] = tris[s + 3]; q[i * 3 + 1] = tris[s + 4]; q[i * 3 + 2] = tris[s + 5]; u[i * 2] = tris[s + 6]; u[i * 2 + 1] = tris[s + 7];
    for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[i * 3 + k]); hi[k] = Math.max(hi[k], p[i * 3 + k]); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(q, 3)); g.setAttribute('uv', new THREE.BufferAttribute(u, 2));
  const m = new THREE.Mesh(g, material); m.position.copy(o); m.castShadow = true; m.receiveShadow = true; m.userData = { o0: o.clone(), lo, hi, tris, size: Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) };
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2), m.userData.size); return m;
}

// ---- Rigid pieces ----
// Each piece is a box that hits the board at its lowest corner, so it tumbles, bounces and settles flat.
const r = V(), vc = V(), im = V(), dq = new THREE.Quaternion(), tq = V();
export class Debris {
  constructor(parent, hooks = {}) { this.parent = parent; this.list = []; this.hooks = hooks; this.half = 4.0; this.eye = V().set(0, 99, 0); }
  add(mesh, v, w, o = {}) {
    const { lo, hi } = mesh.userData, x = hi[0] - lo[0], y = hi[1] - lo[1], z = hi[2] - lo[2];
    const e = { mesh, v: v.clone(), w: w.clone(), c: [lo, hi], k: Math.max(.0012, (x * x + y * y + z * z) / 14), life: 7 + Math.random() * 5, t: 0, rest: 0, break: o.break || 0, heat: o.heat ?? 1, still: false, ...o };
    this.parent.add(mesh); this.list.push(e); return e;
  }
  floor(x, z) { const h = this.half; return Math.abs(x) < h && Math.abs(z) < h ? 0 : Math.abs(x) < h + .55 && Math.abs(z) < h + .55 ? .02 : -9; }
  update(dt) {
    const fresh = [];
    for (let i = this.list.length - 1; i >= 0; i--) {
      const e = this.list[i], m = e.mesh; e.t += dt; m.visible = m.position.distanceToSquared(this.eye) > (.8 + m.userData.size * 1.5) ** 2; // Nothing may fly into the lens.
      
      if (e.pull) { // Dragged into a vortex on a tightening spiral.
        const P = e.pull; r.copy(P.at).sub(m.position); const d = Math.max(r.length(), .02); tq.crossVectors(r, P.axis).normalize(); e.v.multiplyScalar(Math.exp(-2.2 * dt)).addScaledVector(r.normalize(), P.g * dt * (1 + .5 / d)).addScaledVector(tq, P.spin * dt);
        m.position.addScaledVector(e.v, dt); m.scale.setScalar(Math.max(.02, Math.min(1, d / .42))); this.spin(e, dt); if (d < .1) { this.remove(i); P.eaten?.(m.position); } continue;
      }
      if (!e.still) {
        const sub = dt > .012 ? 2 : 1, h = dt / sub;
        for (let s = 0; s < sub; s++) {
          e.v.y -= 9.5 * h; m.position.addScaledVector(e.v, h); this.spin(e, h);
          const f = this.floor(m.position.x, m.position.z); if (m.position.y > f + m.userData.size) continue;
          // Lowest corner of the box in its current orientation.
          const q = m.matrix.makeRotationFromQuaternion(m.quaternion).elements; r.set(q[1] < 0 ? e.c[1][0] : e.c[0][0], q[5] < 0 ? e.c[1][1] : e.c[0][1], q[9] < 0 ? e.c[1][2] : e.c[0][2]).applyQuaternion(m.quaternion);
          const deep = f - (m.position.y + r.y); if (deep < 0) continue;
          m.position.y += deep; vc.crossVectors(e.w, r).add(e.v); const hit = -vc.y;
          if (hit > 0) {
            const bounce = hit > .6 ? .34 : 0, rx = r.x, rz = r.z, j = (1 + bounce) * hit / (1 + (rx * rx + rz * rz) / e.k); im.set(0, j, 0); const tl = Math.hypot(vc.x, vc.z); if (tl > 1e-4) { const fr = Math.min(.55 * j, tl * .5); im.x = -vc.x / tl * fr; im.z = -vc.z / tl * fr; }
            e.v.add(im); e.w.addScaledVector(tq.crossVectors(r, im), 1 / e.k); if (hit > 1.1) this.hooks.hit?.(m.position, hit, m.userData.size, e);
            if (e.break && hit > 1.3) { fresh.push(e); e.dead = true; break; }
          }
          e.w.multiplyScalar(Math.exp(-5 * h)); e.v.x *= Math.exp(-2.4 * h); e.v.z *= Math.exp(-2.4 * h);
        }
        if (e.dead) { this.remove(i); continue; }
        if (e.v.lengthSq() < .02 && e.w.lengthSq() < .5) { e.rest += dt; if (e.rest > .25) e.still = true; } else e.rest = 0;
        this.hooks.near?.(e);
      }
      if (m.position.y < -.55 && m.position.y > -1 && Math.abs(m.position.x) < 4 && Math.abs(m.position.z) < 4) { this.hooks.melt?.(m.position); this.remove(i); continue; }
      if (m.position.y < -6) { this.remove(i); continue; }
      const left = e.life - e.t; if (left < 1) { m.scale.setScalar(Math.max(.001, left)); m.position.y -= dt * .06; if (left <= 0) this.remove(i); }
    }
    for (const e of fresh) this.shatter(e.mesh.userData.tris, e.mesh.material, e.break, { base: e.mesh, v: e.v, power: 1.1, up: 1.2 });
  }
  spin(e, h) { const l = e.w.length(); if (l > 24) e.w.multiplyScalar(24 / l); if (l > 1e-4) e.mesh.quaternion.premultiply(dq.setFromAxisAngle(tq.copy(e.w).normalize(), Math.min(l, 24) * h)); }
  // Wakes resting pieces, for when the ground under them moves.
  wake(x, z, r = .8) { for (const e of this.list) if (e.still && Math.hypot(e.mesh.position.x - x, e.mesh.position.z - z) < r) { e.still = false; e.rest = 0; } }
  remove(i) { const [e] = this.list.splice(i, 1); e.mesh.removeFromParent(); e.mesh.geometry.dispose(); }
  clear() { while (this.list.length) this.remove(0); }

  // Splits a triangle list into n flying pieces. `base` is the mesh it came from, if it has already moved.
  shatter(tris, material, n, { from = null, dir = null, power = 2.5, up = 2, v = null, base = null, spin = 9, heat, brk = 0, pull = null } = {}) {
    const out = [];
    for (const t of (material.userData.u?.uCut.value ? splitSolid : split)(tris, n)) {
      const m = chunkMesh(t, material);
      if (base) { m.position.sub(base.userData.o0).applyQuaternion(base.quaternion).add(base.position); m.quaternion.copy(base.quaternion); }
      const k = V(); if (from) k.copy(m.position).sub(from).setY((m.position.y - from.y) * .5).normalize(); else k.set(rnd(), Math.random(), rnd()).normalize();
      k.multiplyScalar(power * (.45 + Math.random() * .8)); if (dir) k.addScaledVector(dir, power * (.6 + Math.random() * .9)); k.y += up * (.3 + Math.random() * .9); if (v) k.addScaledVector(v, .5);
      out.push(this.add(m, k, V().set(rnd(spin), rnd(spin), rnd(spin)), { heat, break: brk && m.userData.size > .3 ? brk : 0, pull }));
    }
    return out;
  }
}
export { centre };
