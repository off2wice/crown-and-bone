// Characters: loads the packed models and turns them into animated chess pieces.
import * as THREE from 'three';
import { meta, data } from './models.js';
import { N3 } from './noise.js';
import { Stand, STAND, STONE } from './stand.js';

export const TYPES = ['', 'p', 'n', 'b', 'r', 'q', 'k'];
// Height of each piece on a board with squares one unit wide, measured without crowns or weapons.
const HEIGHT = { p: .86, n: .80, b: .98, r: 1.06, q: 1.0, k: 1.06 };
const BODY = { wb: 1.80, wr: 1.80, wq: 1.80, wk: 1.80, bq: 1.80, bk: 2.45, bb: 2.03, br: 2.72, bp: 2.02 };
const HORSE = .70;
const TWO_HANDED = { r: 1, k: 1 };
export const GLOW = { w: new THREE.Color(1.0, .62, .22), b: new THREE.Color(.22, 1.0, .5) };

const RIM = { w: new THREE.Color(.42, .6, 1.0), b: GLOW.b };

let buf = null;
const bytes = () => buf ||= Uint8Array.from(atob(data), c => c.charCodeAt(0)).buffer;
const arr = (T, [o, n]) => new T(bytes(), o, n);
const cache = {};

function geometry(id) {
  const u = meta.units[id], g = new THREE.BufferGeometry(), q = arr(Uint16Array, u.p), p = new Float32Array(q.length);
  for (let i = 0; i < q.length; i++) p[i] = q[i] / 65535 * u.s + u.lo[i % 3];
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(arr(Int8Array, u.nr), v => v / 127), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(arr(Uint16Array, u.uv), 2, true));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(arr(Uint8Array, u.ji), 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(arr(Uint8Array, u.jw), 4, true));
  g.setIndex(new THREE.BufferAttribute(arr(Uint16Array, u.i), 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 4);
  return g;
}

function clips(src, names, height, hipIndex) {
  const out = {};
  for (const [name, [dur, tracks]] of Object.entries(src)) {
    out[name] = new THREE.AnimationClip(name, dur, tracks.map(([j, rot, t, v]) => {
      const times = Float32Array.from(arr(Uint16Array, t), x => x / 1000), raw = arr(Int16Array, v);
      return rot ? new THREE.QuaternionKeyframeTrack(names[j] + '.quaternion', times, Float32Array.from(raw, x => x / 32767))
        : new THREE.VectorKeyframeTrack(names[j] + '.position', times, Float32Array.from(raw, (x, i) => x / 8000 * height + hipIndex[i % 3]));
    }));
  }
  return out;
}
const clean = n => n.replace('.', '_');

export async function loadArmy(onProgress, { lite = false } = {}) {
  const TL = new THREE.TextureLoader(), ids = Object.keys(meta.units); let done = 0;
  const tex = async (id, k, srgb) => {
    const t = await TL.loadAsync(new URL(`./tex/${id}_${k}.webp`, import.meta.url).href);
    t.flipY = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    onProgress?.(++done / (ids.length * 3)); return t;
  };
  await Promise.all(ids.map(async id => {
    const [map, normalMap, orm] = await Promise.all([tex(id, 'c', true), tex(id, 'n'), tex(id, 'o')]);
    const u = meta.units[id], horse = id[0] === 'h', names = (horse ? meta.hjoints : meta.joints).map(clean), side = horse ? id[1] : id[0];
    const material = new THREE.MeshStandardMaterial({ map, normalMap, roughnessMap: orm, metalnessMap: orm, metalness: 1, roughness: 1, alphaTest: .5, side: THREE.DoubleSide });
    dress(material, side);
    cache[id] = { geometry: geometry(id), material, names, parents: horse ? meta.hparents : meta.parents, j: u.j, clips: clips(horse ? meta.hclips : meta.clips, names, u.j[1][1], u.j[1]) };
  }));
}

// Adds glowing eyes and gems, a rim light in the army's color, and a white-hot hit flash.
export function dress(m, side) {
  m.userData.u = { uGlow: { value: GLOW[side] }, uRimC: { value: RIM[side] }, uRim: { value: side === 'b' ? .07 : .22 }, uFlash: { value: 0 }, uFade: { value: 0 }, uDead: { value: 0 }, uBlood: { value: 0 }, uBloodC: { value: new THREE.Color(0, 0, 0) }, uStone: { value: 0 }, uStoneC: { value: STONE[side] }, uMount: { value: 0 }, uFit: { value: new THREE.Vector4(0, 0, 0, 1) } };
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, m.userData.u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBp, vRp; uniform vec4 uFit;').replace('#include <skinning_vertex>', '#include <skinning_vertex>\nvRp = transformed * uFit.w + uFit.xyz;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBp = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uGlow, uRimC, uBloodC; uniform float uRim, uFlash, uFade, uDead, uBlood, uStone, uMount; uniform vec3 uStoneC; varying vec3 vBp, vRp;' + N3)
      .replace('#include <emissivemap_fragment>', `
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(.33))) * .5 + .025, uDead);
        // Standing pieces look carved. The texture's light and dark stay as carving marks.
        if (uStone > 0.0) { float l = sqrt(dot(diffuseColor.rgb, vec3(.3, .59, .11))), g = n3(vBp * 5.0); vec3 st = uStoneC * (.5 + 1.35 * smoothstep(.03, .55, l)) * (.8 + .4 * g); st *= 1.0 - .55 * smoothstep(.52, .72, n3(vBp * vec3(9.0, 5.0, 9.0) + 4.0)); diffuseColor.rgb = mix(diffuseColor.rgb, st, uStone); roughnessFactor = mix(roughnessFactor, .40, uStone); metalnessFactor *= 1.0 - uStone; }
        float gl = (1.0 - uDead) * texture2D(roughnessMap, vRoughnessMapUv).r;
        totalEmissiveRadiance += uGlow * gl * 1.15;
        float rim = pow(1.0 - saturate(dot(normalize(vViewPosition), normalize(vNormal + 1e-5) * (gl_FrontFacing ? 1.0 : -1.0))), 4.0);
        totalEmissiveRadiance += uRimC * rim * uRim * .5 + uGlow * uFlash * (.07 + rim * 2.4);
        if (uBlood > 0.0) { float bn = n3(vBp * vec3(8.0, 4.5, 8.0)) * .56 + n3(vBp * vec3(21.0, 11.0, 21.0)) * .3 + n3(vBp * 52.0) * .14, th = .80 - uBlood * .36, b = smoothstep(th, th + .035, bn); diffuseColor.rgb = mix(diffuseColor.rgb, uBloodC * (.45 + .75 * smoothstep(th + .16, th, bn)), b * .95); roughnessFactor = mix(roughnessFactor, .2, b); metalnessFactor *= 1.0 - b; totalEmissiveRadiance *= 1.0 - .7 * b; }`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if (vRp.y < uMount && dot(vRp.xz, vRp.xz) < .19) discard; // The stone body takes the place of the legs.
        if (uFade > 0.0) { vec2 c = floor(mod(gl_FragCoord.xy, 4.0)); float t = mod(c.x * 5.0 + c.y * 7.0, 16.0) / 16.0; if (t < uFade) discard; }`);
  };
  m.customProgramCacheKey = () => 'army';
  return m;
}

class Rig {
  constructor(id) {
    const c = this.c = cache[id];
    this.bones = c.names.map((n, i) => { const b = new THREE.Bone(); b.name = n; const p = c.parents[i]; b.position.fromArray(c.j[i]); if (p >= 0) b.position.sub(new THREE.Vector3().fromArray(c.j[p])); return b; });
    this.bones.forEach((b, i) => c.parents[i] >= 0 && this.bones[c.parents[i]].add(b));
    this.rest = this.bones.map(b => b.position.clone());
    this.material = c.material.clone(); dress(this.material, id[0] === 'h' ? id[1] : id[0]);
    this.mesh = new THREE.SkinnedMesh(c.geometry, this.material); this.mesh.add(this.bones[0]);
    const inv = c.j.map(p => new THREE.Matrix4().makeTranslation(-p[0], -p[1], -p[2]));
    this.mesh.bind(new THREE.Skeleton(this.bones, inv), new THREE.Matrix4());
    this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    this.by = Object.fromEntries(this.bones.map(b => [b.name, b]));
    this.mixer = new THREE.AnimationMixer(this.mesh); this.now = null;
  }
  play(name, { fade = .18, speed = 1, loop = true, at = 0 } = {}) {
    const clip = this.c.clips[name]; if (!clip) throw new Error('No such animation: ' + name);
    const a = this.mixer.clipAction(clip);
    if (this.now === a && loop && a.isRunning()) { a.setEffectiveTimeScale(speed); return clip.duration / speed; }
    a.reset(); a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce); a.clampWhenFinished = true; a.time = at; a.setEffectiveTimeScale(speed).setEffectiveWeight(1).play();
    if (this.now && this.now !== a) { if (fade) this.now.crossFadeTo(a, fade, false); else this.now.stop(); } else if (fade && !this.now) a.fadeIn(0);
    this.now = a; return clip.duration / speed;
  }
}

const Q = new THREE.Quaternion(), E = new THREE.Euler();
const turn = (bone, x, y, z, k = 1) => bone.quaternion.slerp(Q.setFromEuler(E.set(x, y, z)), k);
const nudge = (bone, x, y, z) => bone.quaternion.premultiply(Q.setFromEuler(E.set(x, y, z)));

export class Unit {
  constructor(side, type) { // side 0 = the Order, 1 = the Grave; type is the chess piece number.
    this.side = side; this.type = type; this.s = side ? 'b' : 'w'; this.k = TYPES[type]; this.id = this.s + this.k;
    this.root = new THREE.Group(); this.root.userData.unit = this;
    this.rig = new Rig(this.id); const u = meta.units[this.id];
    this.scale = HEIGHT[this.k] / (BODY[this.id] || u.top);
    this.rig.mesh.scale.setScalar(this.scale);
    if (this.k === 'n') {
      this.horse = new Rig('h' + this.s); this.horse.mesh.scale.setScalar(HORSE); this.root.add(this.horse.mesh);
      this.seat = new THREE.Vector3(0, this.s === 'w' ? 1.135 : 1.11, -.02); // Saddle height on the horse.
    }
    this.root.add(this.rig.mesh);
    this.relax = 1; this.breathe = Math.random() * 10; this.twoHanded = !!TWO_HANDED[this.k];
    this.stand = new Stand(this); this.m = this.mTo = 1; this.awake = 0;
    this.idle(0); this.update(0);
  }
  get materials() { return this.horse ? [this.rig.material, this.horse.material] : [this.rig.material]; }
  get meshes() { return this.horse ? [this.rig.mesh, this.horse.mesh] : [this.rig.mesh]; }
  set flash(v) { if (this.id === 'wq') v *= .3; for (const m of this.materials) m.userData.u.uFlash.value = v; }
  // Drains the color out of a character, leaving gray stone.
  set petrify(v) { for (const m of this.materials) m.userData.u.uDead.value = v; }
  set fade(v) { for (const m of [...this.materials, ...this.stand.materials]) m.userData.u.uFade.value = v; }
  // Splashes a character with blood that stays on it. k adds up from kill to kill.
  bloody(k, c, most = .85) { this.blood = Math.min(Math.max(most, this.blood || 0), (this.blood || 0) + k); for (const m of [...this.materials, ...this.stand.materials]) { const u = m.userData.u; u.uBloodC.value.lerp(c, u.uBlood.value ? .6 : 1); u.uBlood.value = this.blood; } }
  washed() { this.blood = 0; for (const m of [...this.materials, ...this.stand.materials]) m.userData.u.uBlood.value = 0; }
  idle(fade = .3) {
    const n = this.twoHanded ? '2H_Melee_Idle' : 'Idle';
    this.play(n, { fade, at: Math.random(), speed: .7 + Math.random() * .2 }); this.relax = 1;
    this.horse?.play('idle', { fade, at: Math.random() * 2, speed: .9 });
  }
  play(n, o) { return this.rig.play(n, o); }
  update(dt) {
    this.rig.mixer.update(dt); this.breathe += dt; const b = this.rig.by; this.shape(dt);
    // The clips were made for short, wide figures, so bring the arms closer to a realistic body.
    if (this.relax > .01) { const k = this.relax * .3; nudge(b.upperarm_l, 0, 0, -k); nudge(b.upperarm_r, 0, 0, k); }
    // Bishops carry the staff upright unless they are fighting with it.
    if (this.k === 'b') { this.staff = (this.staff ?? 1) + ((this.relax > .5 ? 1 : 0) - (this.staff ?? 1)) * Math.min(1, dt * 7); if (this.staff > .01) { const h = b.handslot_r; this.root.updateMatrixWorld(true); h.parent.getWorldQuaternion(Q1).invert(); this.root.getWorldQuaternion(Q2); h.quaternion.slerp(Q1.multiply(Q2).multiply(UPRIGHT), this.staff); } }
    if (this.horse) {
      this.horse.mixer.update(dt); const h = this.horse.by; this.horse.mesh.updateMatrixWorld(true);
      // Seat the rider: hips follow the horse's back, legs wrap its sides.
      const back = h.spine_2; const m = M1.copy(this.root.matrixWorld).invert().multiply(back.matrixWorld);
      m.decompose(V1, Q1, V2); const j = this.horse.c.j[12];
      V3.set(this.seat.x - j[0], this.seat.y - j[1], this.seat.z - j[2]).multiplyScalar(HORSE).applyQuaternion(Q1).add(V1);
      const hip = this.rig.rest[1]; this.rig.mesh.quaternion.copy(Q1).slerp(IDQ, .35);
      this.rig.mesh.position.copy(V3).sub(V2.copy(hip).multiplyScalar(this.rig.mesh.scale.x).applyQuaternion(this.rig.mesh.quaternion));
      b.hips.position.copy(hip); turn(b.hips, 0, 0, 0, .8);
      turn(b.upperleg_l, -1.12, 0, .62); turn(b.upperleg_r, -1.12, 0, -.62); turn(b.lowerleg_l, 1.12, 0, -.34); turn(b.lowerleg_r, 1.12, 0, .34); turn(b.foot_l, -.12, .2, 0); turn(b.foot_r, -.12, -.2, 0);
    }
    if (this.limp > .01) this.flop(dt);
  }
  // Moves between standing piece and living warrior.
  shape(dt) {
    const up = this.mTo > this.m; this.m = up ? Math.min(this.mTo, this.m + dt / .45) : Math.max(this.mTo, this.m - dt / .16); const m = this.m, e = m * m * (3 - 2 * m), [h, lift, big] = STAND[this.k], live = this.horse || this.rig, w = Math.max(this.stun > 0 ? 1 : 0, this.awake); this.stone = (this.stone ?? .74) + (this.mTo * (.74 - w * .55) - (this.stone ?? .74)) * Math.min(1, dt * (this.mTo ? 3.2 : 9));
    live.mesh.position.y = lift * e; this.rig.mesh.scale.setScalar(this.scale * (1 + (big - 1) * e)); this.stand.set(e); if (this.stand.ball && e > .5) { const p = this.bone('head').getWorldPosition(V1); this.root.worldToLocal(p); this.stand.ball.position.copy(p).add(V2.set(0, .062, .012)); this.stand.ball.scale.setScalar(.108); }
    for (const x of this.meshes) { const u = x.material.userData.u; u.uStone.value = this.stone; u.uMount.value = this.horse ? 0 : h * e; u.uFit.value.set(x.position.x, x.position.y, x.position.z, x.scale.x); }
  }
  // Back to being a chess piece, or out of it.
  settle() { if (!this.dead) this.mTo = 1; }
  wake() { this.mTo = 0; }
  // Lets the limbs hang and trail behind the body's movement, or stretch toward a point.
  flop(dt) {
    const k = this.limp; this.lag ||= {}; const go = (rig, L, w) => { for (const [n, next, f] of L) { const b = rig.by[n], c = rig.by[next]; if (!b || !c) continue; b.updateWorldMatrix(true, false); const p = V1.setFromMatrixPosition(b.matrixWorld), e = this.lag[n] ||= { p: p.clone(), d: new THREE.Vector3(0, -1, 0), s: Math.random() * 9 }; if (dt > 0) { V2.copy(p).sub(e.p).divideScalar(dt).clampLength(0, 9); V3.set(Math.sin(this.breathe * 7 + e.s) * .28, -1, Math.cos(this.breathe * 6 + e.s) * .28).addScaledVector(V2, -.42); if (this.limpTo) V3.addScaledVector(V2.copy(this.limpTo).sub(p).normalize(), 2.4); e.d.lerp(V3.normalize(), 1 - Math.exp(-dt * 13)); e.p.copy(p); } b.parent.getWorldQuaternion(Q1).invert(); V2.copy(c.position).normalize(); V3.copy(e.d).applyQuaternion(Q1).normalize(); b.quaternion.slerp(Q2.setFromUnitVectors(V2, V3), k * f * w); } };
    go(this.rig, LIMBS, .85); if (this.horse) go(this.horse, HLIMBS, .6);
  }
  bone(n) { this.root.updateMatrixWorld(true); return this.rig.by[n]; }
  dispose() { this.root.removeFromParent(); this.stand.dispose(); this.rig.mixer.stopAllAction(); for (const m of this.materials) m.dispose(); for (const x of this.meshes) x.skeleton.dispose(); }
}
const LIMBS = [['upperarm_l', 'lowerarm_l', .9], ['lowerarm_l', 'wrist_l', .8], ['upperarm_r', 'lowerarm_r', .9], ['lowerarm_r', 'wrist_r', .8], ['upperleg_l', 'lowerleg_l', .8], ['lowerleg_l', 'foot_l', .9], ['upperleg_r', 'lowerleg_r', .8], ['lowerleg_r', 'foot_r', .9]], HLIMBS = ['back_leg_upper_l>back_leg_lower_l', 'back_leg_lower_l>back_leg_ankle_l', 'back_leg_upper_r>back_leg_lower_r', 'back_leg_lower_r>back_leg_ankle_r', 'front_leg_upper_l>front_leg_lower_l', 'front_leg_lower_l>front_leg_ankle_l', 'front_leg_upper_r>front_leg_lower_r', 'front_leg_lower_r>front_leg_ankle_r'].map(s => [...s.split('>'), .8]);
const V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), V3 = new THREE.Vector3(), Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), UPRIGHT = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2 + .12, 0, 0)), IDQ = new THREE.Quaternion(), M1 = new THREE.Matrix4();
