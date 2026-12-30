// Blood. The Order bleeds red, the Grave leaks something dark and green. Drops fly, land where physics says, and stay on the board for the whole battle.
import * as THREE from 'three';
const SPAN = 9.4, RED = new THREE.Color(.27, .003, .005), ROT = new THREE.Color(.018, .050, .010), X = new THREE.Vector3(), P = new THREE.Vector3(), rnd = (s = 1) => (Math.random() * 2 - 1) * s;
export const bloodOf = side => side ? ROT : RED;

export class Gore {
  // floor(x, z) gives the height of the ground, far below zero where there is none.
  constructor(fx, floor) {
    this.fx = fx; this.floor = floor; this.on = true; this.t = 0; this.due = []; this.pools = []; this.jets = []; this.old = 0; this.wet = 0; this.dry = 0; this.size = 0;
    this.cv = document.createElement('canvas'); this.tex = new THREE.CanvasTexture(this.cv); Object.assign(this.tex, { flipY: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); this.resize(1024);
    // Red holds how much red blood lies somewhere, green the rot, and blue how wet it still is.
    this.marks = [0, 1].map(side => Array.from({ length: 10 }, (_, i) => { const c = document.createElement('canvas'); c.width = c.height = 96; const g = c.getContext('2d'), col = side ? '0,255,255' : '255,0,255', dot = (x, y, r, a) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(${col},${a})`); q.addColorStop(.62, `rgba(${col},${a * .8})`); q.addColorStop(1, `rgba(${col},0)`); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); };
      dot(48, 48, 25, 1); for (let k = 0; k < 7; k++) { const a = Math.random() * 6.283, d = 9 + Math.random() * 13; dot(48 + Math.cos(a) * d, 48 + Math.sin(a) * d, 7 + Math.random() * 10, .9); } if (i > 3) for (let k = 0; k < 9; k++) { const a = Math.random() * 6.283, d = 26 + Math.random() * 17, r = 1.5 + Math.random() * 4; dot(48 + Math.cos(a) * d, 48 + Math.sin(a) * d, r, 1); if (Math.random() < .5) for (let s = 0; s < 5; s++) dot(48 + Math.cos(a) * (d - s * 4), 48 + Math.sin(a) * (d - s * 4), r * .7, .7); } return c; }));
  }
  resize(n) { if (this.size === n) return; this.size = n; this.cv.width = this.cv.height = n; this.g = this.cv.getContext('2d', { alpha: false, willReadFrequently: true }); this.g.fillStyle = '#000'; this.g.fillRect(0, 0, n, n); this.tex.dispose(); this.dirty = true; }
  clear() { this.due.length = this.pools.length = this.jets.length = 0; this.g.globalCompositeOperation = 'source-over'; this.g.fillStyle = '#000'; this.g.fillRect(0, 0, this.size, this.size); this.wet = 0; this.dirty = true; }
  // Old stains thin out with every new fight, so a long game stays readable.
  fade(k = .84) { this.g.globalCompositeOperation = 'multiply'; const c = Math.round(k * 255); this.g.fillStyle = `rgb(${c},${c},255)`; this.g.fillRect(0, 0, this.size, this.size); this.dirty = true; }
  // A tile that is replaced comes back clean.
  wipe(x, z) { const k = this.size / SPAN; this.g.globalCompositeOperation = 'source-over'; this.g.fillStyle = '#000'; this.g.fillRect((x - .5 + SPAN / 2) * k, (z - .5 + SPAN / 2) * k, k, k); this.dirty = true; }
  stamp(x, z, r, side, { a = .8, turn = Math.random() * 6.283, long = 1, plain = false } = {}) {
    if (!this.on || this.floor(x, z) < -.3) return; const k = this.size / SPAN, g = this.g, L = this.marks[side]; g.globalCompositeOperation = 'lighter'; g.globalAlpha = a; g.setTransform(Math.cos(turn), Math.sin(turn), -Math.sin(turn), Math.cos(turn), (x + SPAN / 2) * k, (z + SPAN / 2) * k); const w = r * 3.6 * k; g.drawImage(L[Math.floor(Math.random() * (plain ? 4 : 10))], -w * long / 2, -w / 2, w * long, w); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; this.dirty = true; this.wet = 70;
  }
  pool(x, z, r, side, life = 2.6) { if (this.on) this.pools.push({ x, z, r, side, life, t: 0, n: 0 }); }
  // Throws n drops. Each one is followed to the ground, where it leaves a mark drawn out along its path.
  spray(p, side, n, { speed = 2.6, up = 2, dir = null, size = .02, r = .06, pull = null, cone = 1 } = {}) {
    if (!this.on) return; const c = bloodOf(side), G = -9.5, D = .5;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, q = speed * cone * (.12 + Math.random() ** 1.6 * 1.1); X.set(Math.cos(a) * q, up * (.05 + Math.random() * 1.1), Math.sin(a) * q); if (dir) X.addScaledVector(dir, speed * (.3 + Math.random() * 1.1)); P.set(p.x + rnd(r), p.y + rnd(r), p.z + rnd(r)); const s = size * (.28 + Math.random() ** 6 * 1.5);
      if (pull) { X.multiplyScalar(.4).add(P.clone().multiplyScalar(-1).add(pull).multiplyScalar(2.2)); this.fx.blood.emit(P, X, c, { life: .42 + Math.random() * .1, size: s, g: 0, drag: .4, stretch: .22, grow: .4 }); continue; }
      const y = t => P.y + X.y * (1 - Math.exp(-D * t)) / D + .5 * G * t * t; let t = .04; while (t < 2.4 && y(t) > 0) t += .04; const e = (1 - Math.exp(-D * t)) / D, x = P.x + X.x * e, z = P.z + X.z * e; this.fx.blood.emit(P, X, c, { life: t, size: s, g: G, drag: D, stretch: .34 });
      if (i % 3 === 0 || s > size * .8) { const v = Math.hypot(X.x, X.z); this.due.push([this.t + t, x, z, s * (1.7 + Math.random() * 2.2), side, Math.atan2(X.z, X.x), 1 + Math.min(2.2, v * .45)]); }
    }
  }
  mist(p, side, n = 8, s = .3) { if (this.on) this.fx.dust(p, n, { size: s, speed: .9, up: .8, r: .12, life: .8, c: side ? MISTB : MISTW }); }
  // Pumps from a wound for a while, weaker with every beat. at() gives the place, dir() the direction.
  jet(at, dir, side, life = 1.6, k = 1) { if (this.on) this.jets.push({ at, dir, side, life, k, t: 0, o: 0 }); }
  update(dt, real) {
    this.t += dt; let n = 0;
    for (let i = this.jets.length - 1; i >= 0; i--) { const j = this.jets[i]; j.t += dt; if (j.t > j.life) { this.jets.splice(i, 1); continue; } const w = 1 - j.t / j.life, beat = .35 + .65 * Math.max(0, Math.sin(j.t * 15)) ** 2; j.o += dt * 170 * j.k * w * beat; const m = Math.floor(j.o); j.o -= m; const p = m && j.at(); if (p) this.spray(p, j.side, m, { speed: .55, up: .5, dir: X2.copy(j.dir()).multiplyScalar(5.2 * (.35 + .65 * w) * (.6 + .4 * beat)), size: .019, r: .025, cone: .5 }); }
    for (let i = this.due.length - 1; i >= 0 && n < 90; i--) { const d = this.due[i]; if (d[0] <= this.t) { this.stamp(d[1], d[2], d[3], d[4], { turn: d[5], long: d[6] }); this.due[i] = this.due.at(-1); this.due.pop(); n++; } }
    for (let i = this.pools.length - 1; i >= 0; i--) { const q = this.pools[i]; q.t += dt; const k = Math.min(1, q.t / q.life); while (q.n < k * 26) { q.n++; const e = Math.sqrt(q.n / 26), a = q.n * 2.4 + q.x * 9; this.stamp(q.x + Math.cos(a) * q.r * e * .55, q.z + Math.sin(a) * q.r * e * .55, q.r * .24, q.side, { a: .5, plain: true }); } if (k >= 1) this.pools.splice(i, 1); }
    if (this.wet > 0) { this.wet -= dt; if ((this.dry += dt) > .5) { this.dry = 0; this.g.globalCompositeOperation = 'multiply'; this.g.fillStyle = 'rgb(255,255,250)'; this.g.fillRect(0, 0, this.size, this.size); this.dirty = true; } }
    if (this.dirty && (this.old += real) > .03) { this.old = 0; this.dirty = false; this.tex.needsUpdate = true; }
  }
}
const X2 = new THREE.Vector3(), MISTW = new THREE.Color(.2, .004, .006), MISTB = new THREE.Color(.02, .07, .014);
