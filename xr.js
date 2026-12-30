// AR mode: the board floats in front of you, tilted toward your eyes, wherever you are looking when it starts.
// The game keeps its own scale (one unit per square). Your head and hands are scaled up into it instead.
import * as THREE from 'three';
import { toSq } from './board.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), ONE = V(1, 1, 1);

export async function setupAR(app) {
  const btn = document.getElementById('ar'); if (!navigator.xr) return; const ok = m => navigator.xr.isSessionSupported(m).catch(() => false), mode = await ok('immersive-ar') ? 'immersive-ar' : await ok('immersive-vr') ? 'immersive-vr' : null; if (!mode) return;
  btn.hidden = false; btn.textContent = mode === 'immersive-ar' ? 'Enter AR' : 'Enter VR'; const ar = new AR(app, mode); btn.onclick = () => ar.enter().catch(e => app.say('AR did not start: ' + e.message)); app.ar = ar;
}

class AR {
  constructor(app, mode) {
    this.app = app; this.mode = mode; this.pos = V(); this.rot = new THREE.Quaternion(); this.size = .058; this.on = false; this.hands = [0, 1].map(i => this.hand(i)); this.panel();
    app.G.onFrame = dt => this.on && this.frame(dt); app.G.onSay = t => { this.note = t; this.noteT = 2.4; this.draw(); }; app.G.onOver = (a, b) => { this.note = a + ' ' + b; this.noteT = 1e9; this.draw(); };
  }
  hand(i) {
    const { renderer, rig } = this.app, o = renderer.xr.getController(i), g = new THREE.BufferGeometry().setFromPoints([V(), V(0, 0, -1)]), line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xffd08a, transparent: true, opacity: .55 })), dot = new THREE.Mesh(new THREE.SphereGeometry(.006, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffe2b0 })); line.visible = dot.visible = false; o.add(line, dot); rig.add(o);
    const h = { o, line, dot, held: false, used: false, live: false };
    o.addEventListener('connected', e => { h.live = true; h.ray = e.data.targetRayMode !== 'gaze'; line.visible = h.ray; }); o.addEventListener('disconnected', () => { h.live = h.held = line.visible = dot.visible = false; this.grab = null; });
    o.addEventListener('selectstart', () => this.down(h)); o.addEventListener('selectend', () => this.up(h)); return h;
  }
  async enter() {
    const { renderer, G, view, hall, scene, key, fx } = this.app; const s = await navigator.xr.requestSession(this.mode, { optionalFeatures: ['hand-tracking', 'local-floor'] }); this.app.sound.start(); if (G.demo) this.app.start({ side: 0, level: G.level });
    renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local'); renderer.xr.setFoveation?.(1); await renderer.xr.setSession(s); this.app.stage.lite = true; this.on = true; this.placed = false; view.on = false;
    this.keep = { fog: scene.fog, exp: renderer.toneMappingExposure, env: scene.environmentIntensity }; scene.fog = null; hall.visible = this.mode !== 'immersive-ar'; if (this.mode === 'immersive-ar') { renderer.toneMappingExposure = 1.6; scene.environmentIntensity = .6; } // Black is see-through in the glasses, so everything is lit brighter.
    key.intensity = 2.9; key.shadow.mapSize.set(1024, 1024); key.shadow.map?.dispose(); key.shadow.map = null; renderer.shadowMap.autoUpdate = false; this.bar.visible = true; this.draw(); this.setScale();
    s.addEventListener('end', () => setTimeout(() => this.exit()));
  }
  exit() {
    const { renderer, view, hall, scene, key, fx, rig, camera, world } = this.app; this.on = false; this.grab = null; view.on = true; Object.assign(scene, { fog: this.keep.fog, environmentIntensity: this.keep.env }); renderer.toneMappingExposure = this.keep.exp; hall.visible = true; key.shadow.mapSize.set(2048, 2048); key.shadow.map?.dispose(); key.shadow.map = null; renderer.shadowMap.autoUpdate = true; renderer.xr.enabled = false;
    rig.matrixAutoUpdate = true; rig.position.set(0, 0, 0); rig.quaternion.identity(); rig.scale.set(1, 1, 1); world.position.set(0, 0, 0); fx.setScale(1); this.bar.visible = false; camera.scale.set(1, 1, 1); view.film = 0; view.seat(this.app.G.side === 1 ? 1 : 0, true); this.app.size();
  }
  // Puts the board along your line of sight, so it works sitting up or lying on your back.
  place(cam) {
    const m = cam.matrix, r = V().setFromMatrixColumn(m, 0), u = V().setFromMatrixColumn(m, 1), b = V().setFromMatrixColumn(m, 2), p = V().setFromMatrixPosition(m), t = .72; if (this.app.G.side === 1) r.negate();
    const n = u.clone().multiplyScalar(Math.cos(t)).addScaledVector(b, Math.sin(t)).normalize(), z = V().crossVectors(r, n).normalize(); this.rot.setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, n, z)); this.pos.copy(p).addScaledVector(b, -.78).addScaledVector(u, -.07); this.placed = true; this.apply();
  }
  apply() { const g = this.app.rig; g.matrixAutoUpdate = false; g.matrix.compose(this.pos, this.rot, ONE.clone().multiplyScalar(this.size)).invert(); g.matrixWorldNeedsUpdate = true; g.updateMatrixWorld(true); }
  setScale() { this.app.fx.setScale(this.size); this.apply(); }

  // ---- Hands ----
  ray(h) { const w = h.o.matrixWorld, o = V().setFromMatrixPosition(w), d = V(0, 0, -1).transformDirection(w); return new THREE.Ray(o, d); }
  aim(h) { const r = this.ray(h), t = V(), L = r.clone().applyMatrix4(this.app.world.matrixWorld.clone().invert()); for (const b of this.buttons) if (r.intersectBox(b.box.setFromObject(b.mesh), t)) return { b, d: t.distanceTo(r.origin) }; const s = this.app.pick(r), hit = L.intersectPlane(new THREE.Plane(V(0, 1, 0), 0), t); return { s, d: hit ? t.distanceTo(L.origin) : 6 / this.size * .1, edge: s < 0 && hit && Math.abs(t.x) < 6 && Math.abs(t.z) < 6 }; }
  down(h) {
    h.held = true; h.used = false; const other = this.hands.find(x => x !== h);
    if (other.held) { h.used = other.used = true; this.grab = { two: true, ...this.pair(), pos: this.pos.clone(), rot: this.rot.clone(), size: this.size }; return; }
    const a = this.aim(h); if (a.edge) { h.used = true; const m = h.o.matrix; this.grab = { h, m: m.clone().invert().multiply(new THREE.Matrix4().compose(this.pos, this.rot, ONE)) }; }
  }
  up(h) { h.held = false; if (this.grab && (this.grab.two || this.grab.h === h)) { this.grab = null; return; } if (h.used) return; const { stage } = this.app; if (stage.att) { stage.skip = true; return; } const a = this.aim(h); if (a.b) { a.b.fn(); this.app.sound.select(); } else if (a.s >= 0) this.app.select(a.s); this.draw(); }
  pair() { const [a, b] = this.hands.map(h => V().setFromMatrixPosition(h.o.matrix)); return { mid: a.clone().add(b).multiplyScalar(.5), axis: b.clone().sub(a), len: Math.max(.02, a.distanceTo(b)) }; }
  drag() {
    const g = this.grab; if (!g) return;
    if (g.two) { const p = this.pair(), k = Math.min(3, Math.max(.35, p.len / g.len)), q = new THREE.Quaternion().setFromUnitVectors(g.axis.clone().normalize(), p.axis.clone().normalize()); this.size = Math.min(.2, Math.max(.02, g.size * k)); this.rot.copy(q).multiply(g.rot); this.pos.copy(g.pos).sub(g.mid).multiplyScalar(this.size / g.size).applyQuaternion(q).add(p.mid); this.setScale(); }
    else { new THREE.Matrix4().multiplyMatrices(g.h.o.matrix, g.m).decompose(this.pos, this.rot, V()); this.apply(); }
  }

  // ---- Floating buttons at the edge of the board ----
  panel() {
    const { world } = this.app, bar = this.bar = new THREE.Group(); bar.visible = false; world.add(bar); this.buttons = []; const plate = (w, h, x, z) => { const cv = document.createElement('canvas'); cv.width = w * 128; cv.height = h * 128; const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false })); m.position.set(x, .45, z); m.rotation.x = -.6; bar.add(m); return { mesh: m, cv, t }; };
    this.status = plate(8.4, .9, 0, 5.35); const { undo, G } = this.app; [['Undo', undo], ['Hint', () => document.getElementById('hint').click()], ['Recenter', () => { this.placed = false; }], ['New game', () => { this.note = null; this.app.start({ side: G.side, level: G.level }); this.app.view.on = false; }], ['Exit', () => this.app.renderer.xr.getSession()?.end()]].forEach(([label, fn], i) => { const p = plate(1.62, .72, -3.4 + i * 1.7, 6.25); this.buttons.push({ ...p, label, fn, box: new THREE.Box3() }); });
  }
  draw() {
    if (!this.on) return; const { G, turn, human } = this.app, text = this.note || ['The Order', 'The Grave'][turn()] + (G.busy ? ' is fighting' : human() ? ' to move' : ' is thinking'); if (text === this.last && this.hot === this.hotWas) return; this.last = text; this.hotWas = this.hot;
    const paint = ({ cv, t }, s, bg, fg, font) => { const c = cv.getContext('2d'); c.clearRect(0, 0, cv.width, cv.height); if (bg) { c.fillStyle = bg; c.beginPath(); c.roundRect(3, 3, cv.width - 6, cv.height - 6, 12); c.fill(); } c.fillStyle = fg; c.font = font; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(s, cv.width / 2, cv.height / 2, cv.width - 20); t.needsUpdate = true; };
    paint(this.status, text, null, turn() ? '#7ff0b4' : '#ffd08a', '700 84px Title, serif'); for (const b of this.buttons) paint(b, b.label, b === this.hot ? '#e2452c' : '#3a302b', '#fff3df', '600 44px Text, serif');
  }
  frame(dt) {
    const { renderer, world, board, stage, cursor, marks, G, human } = this.app; this.n = (this.n || 0) + 1; if (this.n & 1) renderer.shadowMap.needsUpdate = true; const cam = renderer.xr.getCamera(); if (!this.placed && this.n > 4) { const c = this.app.camera; if (c.position.lengthSq() > 0 || this.n > 20) this.place(c); } this.drag(); this.bar.rotation.y = G.side === 1 ? Math.PI : 0;
    const s = stage.shake ** 2 * .05, t = performance.now() / 1000; world.position.set(Math.sin(t * 61) * s, Math.sin(t * 73) * s, Math.sin(t * 67) * s); let hot = null, sq = -1;
    for (const h of this.hands) { if (!h.live || !h.ray) continue; const a = this.aim(h); h.line.scale.z = h.dot.visible ? a.d * this.size : 1; h.dot.visible = true; h.dot.position.z = -a.d * this.size; if (a.b) hot = a.b; else if (a.s >= 0) sq = a.s; }
    if (!G.busy && human() && sq !== cursor.s) { cursor.s = sq; marks(); } this.hot = hot; if (this.note && (this.noteT -= dt) < 0) this.note = null; if (G.over === null && this.noteT > 1e6) this.note = null; this.draw();
  }
}
