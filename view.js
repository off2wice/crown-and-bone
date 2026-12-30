// Camera work: free orbiting while you think, a film crew while they fight.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), damp = (r, dt) => 1 - Math.exp(-r * dt);

export class View {
  constructor(camera, el) {
    this.cam = camera; this.on = true; this.orbit = new OrbitControls(camera, el); Object.assign(this.orbit, { enablePan: false, enableDamping: true, dampingFactor: .08, minDistance: 4.5, maxDistance: 20, minPolarAngle: .12, maxPolarAngle: 1.42, rotateSpeed: .6 }); this.orbit.target.set(0, -.35, 0);
    this.pos = V(); this.look = V(); this.tp = V(); this.tl = V(); this.kick = 0; this.film = 0; this.k = 5; this.tf = this.f = 36; this.home = V(); this.back = null; this.spin = 0;
  }
  // Keeps the whole board in frame on narrow screens as well.
  fov(f) { const a = this.cam.aspect; return a >= 1.25 ? f : Math.min(96, 2 * Math.atan(Math.tan(f * Math.PI / 360) * 1.25 / Math.max(a, .5)) * 180 / Math.PI); }
  seat(side, now) { const p = V(0, 8.1, side ? -9.7 : 9.7); this.back = null; if (now) { this.cam.position.copy(p); this.orbit.target.set(0, -.35, 0); this.orbit.update(); } else this.glide = { p, t: 0, from: this.cam.position.clone() }; }
  begin(c) {
    if (!this.on) return; this.glide = null; if (!this.film) { this.home.copy(this.cam.position); this.pos.copy(this.cam.position); this.look.copy(this.orbit.target); } this.film = 1; this.orbit.enabled = false; this.k = 5;
    this.sgn = c.side.dot(this.home) >= 0 ? 1 : -1; if (Math.abs(c.side.dot(this.home)) < 1) this.sgn = Math.random() < .5 ? 1 : -1;
  }
  shot(c, { back = 2, up = .5, side = 1, look = .5, fov = 40, along = 0, front = 0, cut = false }, d) {
    if (!this.on || !this.film) return; this.k = d ? 2.6 / d : 5.5; const q = Math.sqrt(Math.max(0, 1 - side * side)) || .28; this.tl.copy(c.B).addScaledVector(c.dir, along).setY(look); this.tp.copy(this.tl).addScaledVector(c.side, back * side * this.sgn).addScaledVector(c.dir, back * q * (front ? 1 : -1)).setY(Math.max(.1, up + .2)); this.tf = fov; if (cut) this.snap();
  }
  // Looks from one point at another. With cut, it jumps there instead of gliding.
  aim(p, l, fov, d, cut) { if (!this.on || !this.film) return; this.k = d ? 2.6 / d : 5.5; this.tp.copy(p); this.tl.copy(l); this.tf = fov; if (cut) this.snap(); }
  snap() { this.pos.copy(this.tp); this.look.copy(this.tl); this.f = this.tf; }
  end() { if (!this.film) return; this.film = 0; this.back = { t: 0, p: this.pos.clone(), l: this.look.clone(), f: this.f }; }
  punch(a) { this.kick = Math.min(9, this.kick + a * 5); }
  update(dt, shake = 0) {
    if (!this.on) return; const c = this.cam; dt = Math.min(dt, .05);
    if (this.film) { const k = damp(this.k, dt); this.pos.lerp(this.tp, k); this.look.lerp(this.tl, k); this.f += (this.tf - this.f) * k; }
    else if (this.back) { const b = this.back; b.t += dt / .9; const k = Math.min(1, b.t), e = k * k * (3 - 2 * k); this.pos.lerpVectors(b.p, this.home, e); this.look.lerpVectors(b.l, this.orbit.target, e); this.f = b.f + (36 - b.f) * e; if (k >= 1) { this.back = null; c.position.copy(this.home); this.orbit.enabled = true; this.orbit.update(); } }
    else { if (this.glide) { const g = this.glide; g.t += dt / 1.6; const k = Math.min(1, g.t), e = k * k * (3 - 2 * k), a = new THREE.Spherical().setFromVector3(g.from), b = new THREE.Spherical().setFromVector3(g.p); let dT = b.theta - a.theta; if (dT > Math.PI) dT -= 6.2832; if (dT < -Math.PI) dT += 6.2832; c.position.setFromSphericalCoords(a.radius + (b.radius - a.radius) * e, a.phi + (b.phi - a.phi) * e, a.theta + dT * e); if (k >= 1) this.glide = null; } this.orbit.autoRotate = !!this.spin; this.orbit.autoRotateSpeed = this.spin; this.orbit.update(dt); this.pos.copy(c.position); this.look.copy(this.orbit.target); this.f = 36; }
    this.kick *= Math.exp(-7 * dt); const t = performance.now() / 1000, s = shake * shake * .055, r = Math.min(2, this.pos.distanceTo(this.look) / 3);
    c.position.copy(this.pos); if (this.film && this.floor) c.position.y = Math.max(c.position.y, this.floor(c.position.x, c.position.z) + .28); if (this.film || this.back) c.lookAt(this.look); if (s > 1e-5) { c.position.x += (Math.sin(t * 61) + Math.sin(t * 97)) * s * r; c.position.y += (Math.sin(t * 71 + 2) + Math.sin(t * 113)) * s * r; c.rotateZ(Math.sin(t * 53) * s * .5); if (!this.film && !this.back) { this.shaken = true; } }
    const f = this.fov(this.f) - this.kick; if (Math.abs(f - c.fov) > .01) { c.fov = f; c.updateProjectionMatrix(); }
  }
  // Orbit controls read the camera position, so the shake offset is removed again after drawing.
  after() { if (this.on && !this.film && !this.back) this.cam.position.copy(this.pos); }
}
