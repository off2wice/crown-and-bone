// Ties everything together: scene, rules, turns, input and menus.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Chess, START, LEVELS, think, sqName } from './engine.js';
import { loadArmy, Unit, GLOW } from './army.js';
import { Board, buildHall, toXZ, toSq, HL } from './board.js';
import { Debris } from './fracture.js';
import { Shards, Pillars } from './rubble.js';
import { FX } from './fx.js';
import { Sound } from './sound.js';
import { Gore } from './gore.js';
import { Stage } from './fights.js';
import { View } from './view.js';
import { setupAR } from './xr.js';
import { Online, inClaude, invited } from './online.js';

const $ = id => document.getElementById(id), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), ARMY = ['The Order', 'The Grave'];
const store = { get(k) { try { return JSON.parse(localStorage.getItem('crownbone.' + k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem('crownbone.' + k, JSON.stringify(v)); } catch { /* Private windows can refuse storage; the game works without it. */ } } };
const at = s => { const [x, z] = toXZ(s); return V(x, 0, z); };
const from = m => m & 127, to = m => m >> 7 & 127, promo = m => m >> 14 & 7, flag = m => m >> 17;

// ---- Scene ----
const canvas = $('view'), renderer = new THREE.WebGLRenderer({ canvas, antialias: !window.NOLOOP, alpha: true, preserveDrawingBuffer: !!window.NOLOOP, powerPreference: 'high-performance' }); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.setClearColor(0, 0);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(36, 1, .05, 120), rig = new THREE.Group(), world = new THREE.Group(); rig.add(camera); scene.add(rig, world); scene.fog = new THREE.FogExp2(0x150b09, .022);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .26;
const key = new THREE.DirectionalLight(0xffcf9e, 2.7), rim = new THREE.DirectionalLight(0x6f9bff, 1.6), fill = new THREE.HemisphereLight(0x7f8ab8, 0x3a1608, .4); key.position.set(-5.5, 9, 4.5); rim.position.set(5, 5, -7); key.castShadow = true; Object.assign(key.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 24 }); key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -.0004; key.shadow.normalBias = .02; const film = new THREE.PointLight(0xffe0c0, 0, 14, 1.2), edge = new THREE.PointLight(0x86a8ff, 0, 14, 1.2); world.add(key, key.target, rim, rim.target, fill, film, edge);
const hall = buildHall(scene), fx = new FX(world, camera), gore = new Gore(fx, (x, z) => debris.floor(x, z)), board = new Board(world, gore.tex), debris = new Debris(world), sound = new Sound(), units = new Map(), view = new View(camera, canvas);
debris.floor = (x, z) => { const s = toSq(x, z); return s >= 0 ? (board.gone[s] && !(board.rise[s] > .6) ? -.84 : Math.max(-.02, board.y[s])) : Math.abs(x) < 4.6 && Math.abs(z) < 4.6 ? .03 : hall.visible ? -1.2 : -9; };
const shards = new Shards(world, debris.floor), pillars = new Pillars(hall, world, debris), stage = new Stage({ world, board, fx, debris, sound, units, view, shards, pillars, gore }); board.onSmash = (x, z) => gore.wipe(x, z); shards.onWet = (e, hit) => { gore.stamp(e.p.x, e.p.z, .02 + e.s * .5, e.wet, { a: .7 }); if (hit > 2) sound.land(.1, .3); }; board.onHeal = (x, z) => { sound.thud(.9); fx.burst(new THREE.Vector3(x, .02, z), FIRE, 14, { speed: 1.4, up: 1.4 }); stage.shake = Math.max(stage.shake, .2); };
view.floor = (x, z) => { let h = 0; for (const [a, b] of [[0, 0], [.6, 0], [-.6, 0], [0, .6], [0, -.6]]) h = Math.max(h, board.heightAt(x + a, z + b)); return h; }; let grade = null, composer = null, bloom = null; const cursor = { s: -1 };
// One invalid pixel would spread through the glow and black out the screen, so those are removed first.
const SAFE = { uniforms: { tDiffuse: { value: null } }, vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 v; void main() { vec4 c = texture2D(tDiffuse, v); if (any(isnan(c)) || any(isinf(c))) c = vec4(0.0, 0.0, 0.0, 1.0); gl_FragColor = clamp(c, 0.0, 40.0); }' };
// Final look: bent air around blasts, split colors on impact, crushed shadows, dark corners, grain, and one stark frame on the biggest hits.
const GRADE = { uniforms: { tDiffuse: { value: null }, t: { value: 0 }, hit: { value: 0 }, ab: { value: 0 }, lens: { value: 0 }, lensS: { value: 0 }, lensC: { value: new THREE.Color(1, 0, 0) }, dark: { value: 0 }, asp: { value: 1 }, tint: { value: new THREE.Color(1, 1, 1) }, w: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] } }, vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: `uniform sampler2D tDiffuse; uniform float t, hit, ab, dark, asp, lens, lensS; uniform vec3 tint, lensC; uniform vec4 w[3]; varying vec2 v;
  float hs(float n) { return fract(sin(n * 127.1 + lensS * 3.7) * 43758.5453); } float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hs(dot(i, vec2(1.0, 57.0))), hs(dot(i + vec2(1.0, 0.0), vec2(1.0, 57.0))), f.x), mix(hs(dot(i + vec2(0.0, 1.0), vec2(1.0, 57.0))), hs(dot(i + 1.0, vec2(1.0, 57.0))), f.x), f.y); }
  // Blood on the lens: drops near the edges of the picture that crawl down and dry away.
  float drops() { float d = 9.0, age = 1.0 - lens; vec2 p = (v - .5) * vec2(asp, 1.0) + (vec2(vn(v * 34.0), vn(v * 34.0 + 9.0)) - .5) * .016; for (int i = 0; i < 22; i++) { float f = float(i), a = hs(f) * 6.2832, r = .006 + .034 * pow(hs(f + 60.0), 4.0); vec2 c = vec2(cos(a) * asp, sin(a)) * (.33 + .22 * hs(f + 30.0)); float run = age * r * 5.0 * step(.022, r); vec2 q = p - c; q.y += run; float dd = length(q) / r; float up = clamp(q.y, 0.0, run); dd = min(dd, length(q - vec2(0.0, up)) / (r * .38)); d = min(d, dd); } return smoothstep(1.0, .8, d) * smoothstep(0.0, .35, lens); }
  void main() { vec2 u = v; float bl = lens > 0.0 ? drops() : 0.0; u += bl * .012 * (v - .5); for (int i = 0; i < 3; i++) { if (w[i].w <= 0.0) continue; vec2 d = v - w[i].xy; d.x *= asp; float r = length(d), k = (r - w[i].z) / .09; u -= d / max(r, .001) * exp(-k * k) * w[i].w; }
    vec2 c = v - .5; float s = ab * .016 * (.3 + dot(c, c) * 3.0); vec3 o = vec3(texture2D(tDiffuse, u + c * s).r, texture2D(tDiffuse, u).g, texture2D(tDiffuse, u - c * s).b);
    float l = dot(o, vec3(.3, .59, .11)); o = mix(vec3(l), o, 1.06 - .22 * smoothstep(.35, .0, l)); o = mix(o, o * o * (3.0 - 2.0 * o), .42 + dark * .2); o *= vec3(1.03, .985, .96); float vg = smoothstep(.95, .25, length(c * vec2(1.0, .92)) * 1.15); o *= mix(1.0, vg, .62 + dark * .25);
    o += (fract(sin(dot(v * 917.0 + t, vec2(12.9898, 78.233))) * 43758.5453) - .5) * .032; o = mix(o, lensC * (.55 + .6 * l), bl * .86); if (hit > 0.0) o = mix(o, mix(vec3(0.0), tint * 1.1 + .12, smoothstep(.2, .34, l)), min(1.0, hit * 1.6)); gl_FragColor = vec4(o, 1.0); }` };
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
function size() {
  const w = innerWidth, h = innerHeight, high = $('gfx').value === 'high'; if (!w || !h) return; renderer.setPixelRatio(Math.min(devicePixelRatio, high ? 1.75 : 1)); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); composer?.dispose(); composer = null;
  stage.lite = !high; gore.resize(high ? 1024 : 512); if (high) { composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 })); composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); composer.addPass(new RenderPass(scene, camera)); composer.addPass(new ShaderPass(SAFE)); bloom = new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), .36, .5, 1.0); composer.addPass(bloom); composer.addPass(new OutputPass()); composer.addPass(grade = new ShaderPass(GRADE)); }
}

// ---- Game state ----
const G = { chess: new Chess(START), moves: [], side: 0, level: 1, playing: false, busy: false, sel: -1, legal: [], last: 0, over: null, demo: true, run: 0 };
const human = () => G.side === 2 || turn() === G.side;
const turn = () => G.chess.side;

function put(s, side, type) { const u = new Unit(side, type); u.root.position.copy(at(s)); u.root.rotation.y = side ? 0 : Math.PI; world.add(u.root); units.set(s, u); return u; }
function clearUnits() { for (const u of units.values()) { u.dead = true; u.dispose(); } units.clear(); }
// Puts the pieces where the rules say they are, reusing the ones already standing there.
function sync() {
  const want = new Map(); for (const s of board.sqs) { const p = G.chess.b[s]; if (p) want.set(s, [p >> 3, p & 7]); }
  for (const [s, u] of [...units]) { const w = want.get(s); if (!w || w[0] !== u.side || w[1] !== u.type) { u.dead = true; u.dispose(); units.delete(s); } else u.root.position.copy(at(s)); }
  for (const [s, [side, type]] of want) if (!units.has(s)) { const u = put(s, side, type); u.fade = 1; stage.tween(.45, k => { u.fade = 1 - k; }); }
}
function marks() {
  const m = {}; if (G.last) { m[from(G.last)] = HL.last; m[to(G.last)] = HL.last; } if (G.hint) { m[from(G.hint)] = HL.select; m[to(G.hint)] = HL.move; }
  if (G.playing && !G.busy && G.chess.inCheck()) for (const [s, u] of units) if (u.k === 'k' && u.side === turn()) m[s] = HL.check;
  if (G.sel >= 0) { m[G.sel] = HL.select; for (const q of G.legal) if (from(q) === G.sel) m[to(q)] = units.has(to(q)) || flag(q) === 2 ? HL.attack : HL.move; }
  if (cursor.s >= 0 && !m[cursor.s]) m[cursor.s] = HL.hover; board.mark(m);
  for (const [s, u] of units) u.awake = s === G.sel ? 1 : 0; // The chosen piece starts to wake.
}
const GLYPH = { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛', k: '♚' };
function hud() {
  const t = turn(), st = $('state'); st.className = t ? 'grave' : 'order'; st.children[0].textContent = ARMY[t]; st.children[1].textContent = G.over ? 'The battle is over' : G.busy ? 'In battle' : human() ? (G.chess.inCheck() ? 'Your king is under attack' : G.side === 2 ? 'to move' : 'Your move') : G.net ? 'Waiting for your friend to move' : 'is thinking'; if (G.net?.gone && !G.busy) st.children[1].textContent = G.net.gone === 'left' ? 'Your friend left the battle' : 'Your friend lost connection. Waiting for them to come back';
  const ol = $('log').firstElementChild; if (ol.dataset.n !== String(G.moves.length) + G.run) { ol.dataset.n = String(G.moves.length) + G.run; const g = new Chess(START), S = G.moves.map(m => { const s = g.san(m); g.play(m); return s; }); ol.replaceChildren(...Array.from({ length: Math.ceil(S.length / 2) }, (_, i) => { const li = document.createElement('li'); for (const [e, x] of [['i', i + 1], ['span', S[i * 2]], ['span', S[i * 2 + 1] || '']]) { const n = document.createElement(e); n.textContent = x; li.append(n); } return li; })); $('log').scrollTop = 1e6; $('log').hidden = !S.length; }
  const left = { w: {}, b: {} }; for (const s of board.sqs) { const p = G.chess.b[s]; if (p) { const c = p >> 3 ? 'b' : 'w', k = ' pnbrqk'[p & 7]; left[c][k] = (left[c][k] || 0) + 1; } }
  $('fallen').replaceChildren(...['w', 'b'].map(c => { const d = document.createElement('div'); d.className = c; d.textContent = Object.entries({ q: 1, r: 2, b: 2, n: 2, p: 8 }).map(([k, n]) => GLYPH[k].repeat(Math.max(0, n - (left[c][k] || 0)))).join(''); return d; }));
  $('undo').disabled = G.busy || !G.moves.length || (!human() && !G.over); $('hint').disabled = G.busy || !human() || !!G.over; $('hud').classList.toggle('war', G.fighting === true); $('undo').hidden = $('hint').hidden = !!G.net; $('resign').hidden = !G.net || !!G.over; $('resign').disabled = G.busy;
}
let sayT; function say(t) { const e = $('say'); e.textContent = t; e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); clearTimeout(sayT); sayT = setTimeout(() => e.classList.remove('on'), 2000); G.onSay?.(t); }
function save() { if (G.net) return online.moved(G.moves); const d = G.demo ? null : { moves: G.moves, side: G.side, level: G.level, over: !!G.over }; store.set('game', d); }
window.claude?.hot?.snapshot(() => ({ moves: G.demo ? null : G.moves, side: G.side, level: G.level, net: G.net ? online.record() : null }));

// ---- Computer opponent, on its own thread ----
let worker = null, seq = 0; const wait = new Map();
try { worker = new Worker(new URL('./engine.js' + new URL(import.meta.url).search, import.meta.url), { type: 'module' }); worker.onmessage = ({ data }) => { const p = wait.get(data.id); wait.delete(data.id); if (p) data.error ? p.no(new Error(data.error)) : p.ok(data.move); }; worker.onerror = e => { console.warn('Thinking on the main thread instead:', e.message || 'worker unavailable'); worker = null; for (const p of wait.values()) p.ok(think(new Chess(G.chess.fen()), p.level)); wait.clear(); }; } catch (e) { console.warn('Thinking on the main thread instead:', e.message); }
const ask = level => new Promise((ok, no) => { if (!worker) return setTimeout(() => { try { ok(think(new Chess(G.chess.fen()), level)); } catch (e) { no(e); } }, 60); const id = ++seq; wait.set(id, { ok, no, level }); worker.postMessage({ id, start: START, moves: G.moves, level }); });

// ---- Turns ----
async function play(m) {
  const run = G.run, u = units.get(from(m)), a = from(m), b = to(m), side = u.side; if (!u) throw new Error('No piece stands on ' + sqName(a)); const ep = flag(m) === 2, vs = ep ? (a & 112) + (b & 7) : b, vic = units.get(vs);
  G.busy = true; G.sel = -1; G.hint = 0; G.last = m; G.chess.play(m); G.moves.push(m); const res = G.chess.result(); save(); marks(); hud();
  const thinking = !res.over && !G.demo && !G.net && !human() ? ask(G.level) : null; thinking?.catch(() => {});
  if (vic) { G.fighting = stage.mode !== 'off'; hud(); await stage.fight(u, vic, at(b)); G.fighting = false; }
  else if (flag(m) === 3) { const right = b > a, r0 = right ? b + 1 : b - 2, r1 = right ? b - 1 : b + 1, r = units.get(r0); await Promise.all([stage.move(u, at(b)), stage.move(r, at(r1))]); if (run !== G.run) return; units.delete(r0); units.set(r1, r); }
  else await stage.move(u, at(b));
  if (run !== G.run) return; if (units.get(a) === u) units.delete(a); units.set(b, u);
  if (promo(m)) await rise(b, side, promo(m)); if (run !== G.run) return;
  G.busy = false; G.over = res.over ? res : null; marks(); hud(); if (G.over) return finish(res, u);
  if (G.chess.inCheck()) { say('Check'); sound.horn(false); } if (thinking) { const r = await thinking.catch(e => { console.error(e); return think(new Chess(G.chess.fen()), G.level); }); if (run === G.run) await play(r); }
}
async function rise(s, side, type) { const old = units.get(s), p = at(s), c = GLOW[side ? 'b' : 'w']; fx.pillar(p, c, { r: .5, h: 7, life: 1.5 }); fx.circle(p, c, .75, 1.7); sound.charge(.8); sound.horn(true); await stage.tween(.7, k => { old.fade = k; old.flash = k; }); old.dead = true; old.dispose(); const u = put(s, side, type); u.m = u.mTo = 0; u.busy = true; fx.burst(p.clone().setY(.6), c, 120, { speed: 4 }); fx.ring(p, c, 2.6, .7); fx.flash(p.clone().setY(.8), c, 12, .5); board.wave(p.x, p.z, .22, { reach: 3.5 }); sound.boom(1); u.relax = 0; u.play(type === 2 ? 'Cheer' : 'Taunt', { loop: false }); await stage.tween(.6, k => { u.fade = 1 - k; u.flash = 1 - k; }); await stage.wait(.6); u.busy = false; stage.settle(u); u.idle(); }
async function finish(res, killer) {
  const run = G.run, h = $('ot'), p = $('over').querySelector('p'); save();
  if (res.winner >= 0) { say(res.why === 'Resignation' ? 'Surrender' : res.why); board.mark({}); let ks, king; for (const [s, u] of units) if (u.k === 'k' && u.side !== res.winner) [ks, king] = [s, u]; await stage.wait(.7); G.fighting = true; hud(); await stage.finale(res.winner, king, killer); G.fighting = false; if (run !== G.run) return; hud(); h.textContent = ARMY[res.winner]; p.textContent = G.net && res.why === 'Resignation' && res.winner !== G.side ? 'wins. You laid down your sword.' : G.net ? (res.winner === G.side ? 'stands alone. You beat your friend' : 'wins. Your friend beat you') + (res.why === 'Resignation' ? ' by resignation.' : ` in ${Math.ceil(G.moves.length / 2)} moves.`) : G.side === 2 ? 'wins by checkmate.' : res.winner === G.side ? `stands alone. You beat the ${LEVELS[G.level].name} in ${Math.ceil(G.moves.length / 2)} moves.` : `wins. The ${LEVELS[G.level].name} took your king in ${Math.ceil(G.moves.length / 2)} moves.`; }
  else { h.textContent = 'A draw'; p.textContent = res.why + '. Nobody wins.'; }
  if (G.demo) return demo(); $('again').disabled = false; $('again').textContent = 'Fight again'; if (!renderer.xr.isPresenting) $('over').showModal(); G.onOver?.(h.textContent, p.textContent);
}
function start({ side, level, moves = [], net = null }) {
  if (!net) online.leave(); G.net = net; for (const d of ['over', 'wait', 'promo']) if ($(d).open) $(d).close();
  G.run++; stage.reset(); view.end(); debris.clear(); board.clean(); gore.clear(); clearUnits(); Object.assign(G, { chess: new Chess(START), moves: [], side, level, playing: true, busy: false, fighting: false, sel: -1, last: 0, hint: 0, over: null, demo: false }); for (const m of moves) { G.chess.play(m); G.moves.push(m); G.last = m; }
  sync(); view.spin = 0; view.seat(side === 1 ? 1 : 0); $('menu').classList.add('gone'); $('menu').inert = true; $('hud').classList.remove('off'); marks(); hud(); save(); canvas.focus({ preventScroll: true }); sound.horn(false); const run = G.run; const r = G.chess.result(); if (r.over) { G.over = r; hud(); return; } if (!human() && !G.net) { G.busy = false; hud(); ask(level).then(async m => { await stage.wait(1.4); if (run === G.run) await play(m); }).catch(fail); }
}
const fail = e => { console.error(e); say('Something broke: ' + e.message); };
function select(s) {
  if (!G.playing || G.busy || G.over || !human()) return; const u = units.get(s), L = G.legal = G.chess.legal(), hits = L.filter(m => G.sel >= 0 && from(m) === G.sel && to(m) === s);
  if (hits.length) { if (hits.length > 1) return choose(hits); return void play(hits[0]).catch(fail); }
  if (u && u.side === turn() && s !== G.sel) { G.sel = s; G.hint = 0; sound.select(); if (!L.some(m => from(m) === s)) say('No moves'); } else G.sel = -1; marks();
}
function choose(hits) { if (renderer.xr.isPresenting) return void play(hits.find(m => promo(m) === 5)).catch(fail); const d = $('promo'), row = d.querySelector('.row'); row.replaceChildren(...[[5, 'Queen'], [4, 'Rook'], [3, 'Bishop'], [2, 'Knight']].map(([t, n]) => { const b = document.createElement('button'); b.textContent = n; b.onclick = () => { d.close(); play(hits.find(m => promo(m) === t)).catch(fail); }; return b; })); d.showModal(); }
function undo() { if (G.net || G.busy || !G.moves.length) return; G.run++; const n = G.side === 2 || turn() !== G.side ? 1 : 2; const keep = G.moves.slice(0, Math.max(0, G.moves.length - n)); G.chess = new Chess(START); G.moves = []; for (const m of keep) { G.chess.play(m); G.moves.push(m); } Object.assign(G, { last: keep.at(-1) || 0, over: null, sel: -1, hint: 0, busy: false }); debris.clear(); board.heal(true); sync(); for (const u of units.values()) u.idle(); marks(); hud(); save(); if (!human()) ask(G.level).then(m => play(m)).catch(fail); }

// Behind the menu, the two armies fight an endless war of their own.
// ---- Playing a friend online ----
const online = new Online({
  state: () => ({ moves: G.moves, chess: G.chess, turn: turn(), over: G.over, busy: G.busy || G.fighting }), start: o => start({ level: G.level, ...o }), play: m => void play(m).catch(fail), changed: () => hud(),
  resigned: side => { if (G.over) return; G.over = { over: true, winner: side ^ 1, why: 'Resignation' }; G.sel = -1; hud(); finish(G.over, [...units.values()].find(u => u.side !== side && u.k !== 'k') || [...units.values()].find(u => u.side !== side)).catch(fail); },
  lost: code => { console.warn('Online connection ended:', code); if ($('wait').open) $('waitText').textContent = 'The connection closed. Reload the page and try again.'; else if (G.net) say('Connection lost'); },
});
async function seek(pref) { const t = $('waitText'); t.textContent = 'Connecting…'; $('wait').showModal(); try { await online.find(pref); if (!$('wait').open) return online.cancel(); const l = online.room.link; t.textContent = invited() ? 'Connected. Looking for your friend…' : l ? 'Your link is ready. The battle starts when they open it.' : 'Connected. The battle starts as soon as your friend is here.'; if (l && !invited()) { $('waitLink').hidden = false; $('waitUrl').value = l; } } catch (e) { t.textContent = e.message; } }
$('waitHow').textContent = inClaude() ? 'Press Share on this page and invite them by email. When they open the game, they pick Friend online and press Find my friend.' : invited() ? 'Someone sent you this link to fight them.' : 'Send your friend this link. They only have to click it, with nothing to sign up for.';
$('waitCopy').onclick = async () => { const i = $('waitUrl'); try { await navigator.clipboard.writeText(i.value); } catch { i.select(); document.execCommand('copy'); } $('waitCopy').textContent = 'Copied'; setTimeout(() => { $('waitCopy').textContent = 'Copy link'; }, 1800); };
$('waitNo').onclick = () => $('wait').close(); $('wait').onclose = () => { if (!G.net) online.cancel(); };
let sure = 0; $('resign').onclick = () => { if (Date.now() - sure > 3500) { sure = Date.now(); $('resign').textContent = 'Really resign?'; setTimeout(() => { $('resign').textContent = 'Resign'; }, 3500); return; } sure = 0; $('resign').textContent = 'Resign'; online.resign(); online.tick(); };

async function demo() {
  online.leave(); G.net = null;
  G.run++; const run = G.run; stage.reset(); debris.clear(); board.clean(); gore.clear(); clearUnits(); Object.assign(G, { chess: new Chess(START), moves: [], side: 2, level: 1, playing: false, busy: true, fighting: false, sel: -1, last: 0, hint: 0, over: null, demo: true }); sync(); marks(); $('hud').classList.add('off'); $('menu').classList.remove('gone'); $('menu').inert = false; view.end(); view.spin = .35; const sv = store.get('game'); $('resume').hidden = !(sv?.moves?.length && !sv.over);
  try {
    for (let i = 0; run === G.run; i++) {
      const k = [2, 4, 5, 6, 3, 1][i % 6], s = i & 1, a = 0x33 + (s ? 16 : 0), b = 0x43 - (s ? 16 : 0), at1 = put(a, s, k), v = put(b, s ^ 1, [6, 1, 4, 2, 3, 5][(i * 5 + 1) % 6]); for (const u of [at1, v]) { u.fade = 1; } await stage.tween(.7, q => { at1.fade = v.fade = 1 - q; }); await stage.wait(1.1);
      if (run !== G.run) return; await stage.fight(at1, v, at(b)); units.delete(a); units.set(b, at1); await stage.wait(1.6); await stage.tween(.6, q => { at1.fade = q; }); at1.dead = true; at1.dispose(); units.delete(b); await stage.wait(.5);
    }
  } catch (e) { fail(e); }
}

// ---- Input ----
const ray = new THREE.Raycaster(), P0 = V(), P1 = V(), A = V(), Bv = V(), plane = new THREE.Plane(V(0, 1, 0), 0), RL = new THREE.Ray(), inv = new THREE.Matrix4();
// Finds the square a ray points at: a piece if it touches one that matters, otherwise the floor.
export function pick(r) {
  world.updateMatrixWorld(true); RL.copy(r).applyMatrix4(inv.copy(world.matrixWorld).invert()); let best = -1, bd = 1e9; const good = new Set(); if (human()) for (const m of G.chess.legal()) { if (G.sel >= 0 && from(m) === G.sel) good.add(to(m)); good.add(from(m)); }
  for (const [s, u] of units) { P0.copy(u.root.position).setY(u.root.position.y + .1); P1.copy(P0).setY(P0.y + (u.horse ? 1.05 : .8)); const d2 = RL.distanceSqToSegment(P0, P1, A, Bv), w = u.horse ? .3 : .22; if (d2 < w * w) { const d = A.distanceTo(RL.origin) - (good.has(s) ? .8 : 0); if (d < bd) { bd = d; best = s; } } }
  const f = RL.intersectPlane(plane, A) ? toSq(A.x, A.z) : -1; if (f >= 0 && good.has(f) && !good.has(best)) return f; return best >= 0 ? best : f;
}
const mouse = e => { const b = canvas.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), camera); return pick(ray.ray); };
let down = null; canvas.addEventListener('pointerdown', e => { sound.start(); down = [e.clientX, e.clientY, performance.now()]; if (stage.att && !G.demo) stage.skip = true; });
canvas.addEventListener('pointerup', e => { if (!down) return; const q = Math.hypot(e.clientX - down[0], e.clientY - down[1]); down = null; if (q < 9 && !stage.att) { cursor.s = -1; select(mouse(e)); } });
canvas.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && !e.buttons && G.playing && !G.busy && human()) { const s = mouse(e); if (s !== cursor.s) { cursor.s = s; marks(); canvas.style.cursor = s >= 0 && (units.get(s)?.side === turn() || G.sel >= 0) ? 'pointer' : 'grab'; } } });
canvas.addEventListener('keydown', e => { const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key], f = camera.position.z < 0 ? -1 : 1; if (k) { e.preventDefault(); if (cursor.s < 0) cursor.s = f > 0 ? 20 : 100; else { const n = cursor.s + (k[0] + k[1] * 16) * f; if (!(n & 0x88) && n >= 0) cursor.s = n; } marks(); say(sqName(cursor.s)); } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (stage.att) stage.skip = true; else if (cursor.s >= 0) select(cursor.s); } else if (e.key === 'Escape') { G.sel = -1; marks(); } });
$('levels').replaceChildren(...LEVELS.map((l, i) => { const a = document.createElement('label'), n = document.createElement('input'), s = document.createElement('span'); a.className = 'pick'; Object.assign(n, { type: 'radio', name: 'level', value: i, checked: i === (store.get('level') ?? 1) }); s.textContent = l.name; a.append(n, s); return a; }));
$('setup').onsubmit = e => { e.preventDefault(); sound.start(); const d = new FormData(e.target), side = +d.get('side'), level = +d.get('level'); store.set('level', level); if (side === 3) return void seek(+d.get('pref')); start({ side, level }); };
$('setup').onchange = () => { const s = new FormData($('setup')).get('side'); $('levels').hidden = s === '2' || s === '3'; $('prefs').hidden = s !== '3'; $('go').textContent = s === '3' ? 'Find my friend' : 'Go to war'; };
$('resume').onclick = () => { sound.start(); const s = store.get('game'); if (s) start(s); };
$('undo').onclick = undo; $('flip').onclick = () => view.seat(camera.position.z > 0 ? 1 : 0); $('menuBtn').onclick = () => demo(); $('toMenu').onclick = () => { $('over').close(); demo(); }; $('stay').onclick = () => $('over').close(); $('again').onclick = () => { if (G.net) { $('again').disabled = true; $('again').textContent = 'Waiting…'; return online.again(); } $('over').close(); start({ side: G.side, level: G.level }); };
$('hint').onclick = async () => { if (G.net) return; const run = G.run, n = G.moves.length; $('hint').disabled = true; try { const m = await ask(3); if (run === G.run && n === G.moves.length) { G.hint = m; G.sel = -1; marks(); } } catch (e) { fail(e); } hud(); };
$('mode').value = store.get('mode') || 'full'; stage.mode = $('mode').value; $('mode').onchange = e => { stage.mode = e.target.value; store.set('mode', stage.mode); }; $('gfx').value = store.get('gfx') || (matchMedia('(pointer:coarse)').matches ? 'low' : 'high'); $('gfx').onchange = e => { store.set('gfx', e.target.value); size(); };
$('cr').onclick = () => { $('crf').getAttribute('src') || ($('crf').src = 'credits.html'); $('credits').showModal(); }; $('crx').onclick = () => $('credits').close();
const bloodUI = () => { $('blood').textContent = gore.on ? 'Blood on' : 'Blood off'; $('blood').setAttribute('aria-pressed', gore.on); }; gore.on = store.get('blood') !== false; bloodUI(); $('blood').onclick = () => { gore.on = !gore.on; store.set('blood', gore.on); bloodUI(); if (!gore.on) { gore.clear(); stage.post.lens = 0; for (const u of units.values()) u.washed(); } };
$('snd').onclick = e => { sound.start(); sound.mute(sound.on); e.target.textContent = sound.on ? 'Sound on' : 'Sound off'; e.target.setAttribute('aria-pressed', sound.on); };

// ---- Loop ----
const clock = new THREE.Clock(), seg = V(), rel = V(); let spit = 0, lit = 0, next = 6, ash = 0; const WARM = new THREE.Color(1, .55, .25), COLD = new THREE.Color(.25, 1, .55), WARMSKY = new THREE.Color(1, 1, 1), COLDSKY = new THREE.Color(.13, 1.15, 2.3);
// While the menu is up, the picture shifts aside so the title never covers the fight.
let shift = 0; function offset(real) { const want = G.demo ? 1 : 0; shift += (want - shift) * Math.min(1, real * 3); if (shift < .002 || renderer.xr.isPresenting) { if (camera.view?.enabled) camera.clearViewOffset(); return; } const w = innerWidth, h = innerHeight, tall = w < 701; camera.setViewOffset(w, h, tall ? 0 : -w * .17 * shift, tall ? h * .2 * shift : 0, w, h); }
// Pieces standing between the camera and a fight turn see-through.
function clearView(real) { const on = view.on && stage.att && view.film; for (const u of units.values()) { let want = 0; if (on && u !== stage.att && u !== stage.vic) { seg.subVectors(view.look, camera.position); const L = seg.length(); seg.divideScalar(L); rel.copy(u.root.position).setY(.55).sub(camera.position); const t = rel.dot(seg); if (t < L - .35) { rel.addScaledVector(seg, -t); if (t > -.4 && Math.abs(rel.x) + Math.abs(rel.z) < 1.0 + (L - t) * .08) want = 1; } } u.veil = (u.veil || 0) + (want - (u.veil || 0)) * Math.min(1, real * 9); if (u.veil > .02) { u.fade = Math.min(1, u.veil * 1.02); u.veiled = true; } else if (u.veiled) { u.fade = 0; u.veiled = false; } } }
function frame(_, xr, fixed) {
  const real = fixed ?? Math.min(clock.getDelta(), .1), dt = stage.update(real);
  for (const u of new Set([...units.values(), stage.att, stage.vic])) { if (!u || u.dead) continue; if (u.stun > 0) { u.stun -= dt; if (!u.busy) u.flash = Math.max(0, u.stun - .85); if (u.stun <= 0 && !u.busy) u.idle(); } if (!u.air && !u.busy) u.root.position.y = board.heightAt(u.root.position.x, u.root.position.z); u.update(dt); }
  if (stage.vic && !stage.vic.dead && !stage.vic.air) stage.vic.root.position.y = Math.max(0, board.heightAt(stage.vic.root.position.x, stage.vic.root.position.z));
  board.update(dt); if (!renderer.xr.isPresenting) { debris.eye.copy(camera.position); shards.eye.copy(camera.position); } else debris.eye.y = shards.eye.y = 99; debris.update(dt); shards.update(dt); fx.update(dt); { const u = hall.userData.sky.material.uniforms; u.t.value += real; if (!calm && (next -= real) < 0) { next = 7 + Math.random() * 11; stage.storm = .8; if (!stage.att) sound.thunder(); } if (stage.storm > u.bolt.value + .3) { const a = Math.atan2(view.look.z - camera.position.z, view.look.x - camera.position.x) + (Math.random() - .5) * 1.1; u.dir.value.set(Math.cos(a), .22 + Math.random() * .2, Math.sin(a)); } u.bolt.value = calm ? 0 : stage.storm * (.55 + .45 * Math.sin(u.t.value * 70)); u.hue.value.lerp(stage.att?.side ? COLDSKY : WARMSKY, Math.min(1, real * 2)); rim.intensity = 1.6 + stage.storm * 4; }
  ash += dt; if (hall.visible && ash > .06) { ash = 0; fx.embers(A.set((Math.random() - .5) * 13, Math.random() * 3 - 1, (Math.random() - .5) * 13), FIRE, 1, .2, { up: .7, life: 5, size: .011 }); }
  if (hall.visible) { for (const f of hall.userData.fires) { f.l.intensity = 15 + Math.sin(fx.t * 11 + f.o) * 2.5 + Math.sin(fx.t * 23 + f.o * 2) * 2; } spit += dt; if (spit > .05) { spit = 0; for (const f of hall.userData.fires) { fx.fire(f.p, FIRE, 1, { r: .12, speed: .35, up: 1.5, size: .3, life: .75, g: 1.2 }); if (Math.random() < .2) fx.embers(f.p, FIRE, 1, .2, { up: 1.4, life: 2.4, size: .018 }); } } }
  // Two extra lights follow the fight, one beside the camera and one behind the fighters.
  { const k = view.on && view.film && stage.att ? 1 : 0; lit += (k - lit) * Math.min(1, real * 4); film.intensity = lit * 7; edge.intensity = lit * (stage.att?.side ? 9 : 13); edge.color.copy(stage.att?.side ? COLD : WARM); if (!renderer.xr.isPresenting) { const d = stage.dark; key.intensity = 2.7 - d * 1.75; fill.intensity = .4 - d * .22; scene.environmentIntensity = .26 - d * .11; } if (lit > .01) { seg.subVectors(view.look, camera.position).setY(0).normalize(); film.position.copy(view.look).addScaledVector(seg, -2.4).add(rel.set(-seg.z * 1.6, 1.7, seg.x * 1.6)); edge.position.copy(view.look).addScaledVector(seg, 1.9).add(rel.set(seg.z * 1.7, 2.1, -seg.x * 1.7)); } }
  G.onFrame?.(real, xr); clearView(real); offset(real); view.update(real, stage.shake);
  if (app.dry) { /* Tests can step the game without drawing it. */ } else if (renderer.xr.isPresenting || !composer) renderer.render(scene, camera); else { const u = grade.uniforms, p = stage.post; u.t.value = (u.t.value + 1.37) % 97; u.hit.value = calm ? 0 : p.hit; u.ab.value = p.ab; u.lens.value = calm ? 0 : p.lens; u.lensS.value = p.lensS; u.lensC.value.copy(p.lensC); u.dark.value = stage.dark; u.asp.value = camera.aspect; u.tint.value.copy(p.tint); for (let i = 0; i < 3; i++) { const w = p.waves[i]; if (!w) { u.w.value[i].w = 0; continue; } P0.copy(w.p).project(camera); u.w.value[i].set(P0.x * .5 + .5, P0.y * .5 + .5, .05 + w.t * .75, P0.z < 1 && !calm ? w.a * (1 - w.t) : 0); } composer.render(); } view.after();
}
const FIRE = new THREE.Color(1, .34, .07);

export const app = { G, renderer, scene, camera, rig, world, hall, board, fx, gore, debris, shards, sound, units, view, stage, key, select, pick, undo, start, demo, marks, cursor, play, put, frame, online, clearUnits, sync, finish, at, size, say, human, turn };
window.GAME = app;
try {
  size(); addEventListener('resize', size); await Promise.all([loadArmy(k => { $('load').firstElementChild.style.width = k * 100 + '%'; }), document.fonts.load('700 40px Title').catch(() => {})]);
  view.seat(0, true); demo(); sound.load(); $('load').hidden = true; $('setup').hidden = false; $('setup').onchange(); if (!window.NOLOOP) renderer.setAnimationLoop(frame); setupAR(app);
  const boot = async d => { if (!await online.resume(d?.net) && d?.moves && !d.net) start(d); if (!inClaude() && invited() && !G.net) { $('setup').elements.side.value = '3'; $('setup').onchange(); $('lead').textContent = 'Your friend is waiting for you on the battlefield.'; $('go').textContent = 'Fight them'; } window.READY = true; }; window.claude?.hot?.ready ? window.claude.hot.ready(boot) : boot(window.claude?.hot?.data);
} catch (e) { console.error(e); $('lead').textContent = 'The game could not start: ' + e.message + '. It needs a browser with WebGL 2 turned on.'; $('load').hidden = true; }
