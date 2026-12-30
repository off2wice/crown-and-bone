// Every sound is a recording, torn up and layered beforehand (see credits.html). This file loads them, plays them and mixes them.
// name: [how many variants, loudness, most at once, shortest gap in seconds]
const SOUNDS = {
  quake: [5, 1.1, 4, .05], crunch: [7, 0.5, 6, .035], blade: [5, 0.5, 5, .04], thud: [4, 0.3, 5, .05], bones: [4, 0.2, 4, .06], whoosh: [5, 0.28, 4, .05], clang: [6, 0.42, 4, .05], crack: [4, 0.32, 5, .05], shatter: [4, 0.4, 3, .1], boom: [3, 0.75, 3, .06], splat: [3, 0.38, 4, .06],
  dieW: [7, 0.42, 3, .12], dieB: [6, 0.45, 3, .12], dieQ: [2, 0.4, 1, .3], roarW: [2, 0.42, 2, .3], roarB: [4, 0.42, 2, .2], neighW: [1, 0.3, 2, .3], neighB: [1, 0.36, 2, .3], hoof: [4, 0.3, 4, .05], fire: [4, 0.3, 4, .08], sting: [2, 0.45, 1, 1.4], rubble: [3, 0.28, 3, .15],
  charge: [2, 0.32, 2, .1], zap: [3, 0.2, 3, .09], drop: [1, 0.3, 2, .1], bell: [1, 0.5, 2, .2], horn: [2, 0.5, 1, .3], scream: [2, 0.62, 2, .3], soul: [4, 0.4, 2, .2], suck: [1, 0.45, 1, .5], claw: [1, 0.7, 1, .5], creak: [3, 0.36, 2, .08], laugh: [1, 0.4, 1, 1],
};
// Beds that repeat, with their exact length in seconds.
const LOOPS = { room: 25.98, drums: 14.77, chant: 21.48 };
// Seconds at full force before a hit sinks to its tail. Without this, long recordings pile up into one flat roar.
const HOLD = { quake: .3, boom: .2, crunch: .12, blade: .2, clang: .3, shatter: .3, fire: .3, crack: .2, rubble: .9, sting: .8, splat: .3, claw: .9, zap: .12, scream: 2.2 };
const LEVEL = .85;

export class Sound {
  constructor() { this.on = true; this.buf = {}; this.last = {}; this.live = new Set(); this.beds = {}; this.pace = 1; this.failed = []; }

  // Called once the armies are in, so that the pictures come first. ready resolves when every file has been tried.
  load() { return this.ready ||= this.fetchAll(); }
  async fetchAll() {
    const AC = window.OfflineAudioContext || window.webkitOfflineAudioContext; if (!AC) { console.error('This browser has no Web Audio, so the game is silent.'); return; }
    const dec = new AC(1, 1, 44100), todo = [...Object.entries(SOUNDS).flatMap(([n, [k]]) => Array.from({ length: k }, (_, i) => n + i)), ...Object.keys(LOOPS)];
    const one = async id => {
      try {
        const r = await fetch(new URL(`./snd/${id}.mp3${new URL(import.meta.url).search}`, import.meta.url)); if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const data = await r.arrayBuffer(), b = await new Promise((ok, no) => { const p = dec.decodeAudioData(data, ok, no); p?.catch?.(no); });
        // Some decoders leave a short silence in front. Skipping it keeps hits on the frame where they land.
        const d = b.getChannelData(0); let i = 0; while (i < 4000 && Math.abs(d[i]) < .004) i++; this.buf[id] = b; b.from = id in LOOPS ? (b.duration > LOOPS[id] + .02 ? 1105 / 44100 : 0) : Math.max(0, i - 8) / b.sampleRate;
      } catch (e) { this.failed.push(id); console.error(`Sound file snd/${id}.mp3 did not load: ${e.message}`); }
    };
    await Promise.all(Array.from({ length: 8 }, async () => { while (todo.length) await one(todo.shift()); })); if (this.ac) this.bed('room', 1);
  }

  start() {
    if (this.ac) { this.ac.resume?.(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; const ac = this.ac = new AC({ latencyHint: 'interactive' }), gain = v => { const g = ac.createGain(); g.gain.value = v; return g; };
    // Hits run through a soft clipper and a hard compressor, so a pile of them gets denser instead of just louder.
    const drive = ac.createWaveShaper(), cv = new Float32Array(2049); for (let i = 0; i < cv.length; i++) { const x = (i / 1024 - 1) * 2; cv[i] = Math.tanh(x * 1.25) / 1.1; } drive.curve = cv; drive.oversample = '2x';
    const comp = ac.createDynamicsCompressor(); comp.threshold.value = -9; comp.knee.value = 6; comp.ratio.value = 3; comp.attack.value = .008; comp.release.value = .12;
    const lim = ac.createDynamicsCompressor(); lim.threshold.value = -3; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = .001; lim.release.value = .08;
    // The hall: a dark echo that lasts about two seconds.
    const ir = ac.createBuffer(2, ac.sampleRate * 2.6, ac.sampleRate); for (let c = 0; c < 2; c++) { const q = ir.getChannelData(c); let s = 0; for (let i = 0; i < q.length; i++) { const k = i / q.length; s += ((Math.random() * 2 - 1) - s) * (.42 - .34 * k); q[i] = s * (1 - k) ** 3; } } const rev = ac.createConvolver(); rev.buffer = ir;
    this.hits = gain(1); this.pre = gain(.55); this.duck = gain(1); this.out = gain(this.on ? LEVEL : 0); const wet = gain(.2);
    this.hits.connect(this.pre).connect(drive); drive.connect(comp); drive.connect(rev); rev.connect(wet).connect(comp); this.duck.connect(comp); comp.connect(lim).connect(this.out).connect(ac.destination);
    document.addEventListener('visibilitychange', () => this.level()); this.bed('room', 1);
  }
  level() { if (this.out) this.out.gain.setTargetAtTime(this.on && !document.hidden ? LEVEL : 0, this.ac.currentTime, .05); }
  mute(m) { this.on = !m; this.level(); }

  // Plays one variant, never the same twice in a row. rate changes pitch and speed; at delays it; skip starts further in; dur fades it out early.
  play(name, v = 1, { rate = 1, at = 0, skip = 0, dur = 0, i = -1, vary = .07, pan = .25, key = name, gap, most, body = HOLD[name], tail: rest = .16 } = {}) {
    if (!this.ac || !this.on || v <= 0) return; const [n, loud, most0, gap0] = SOUNDS[name], t = this.ac.currentTime + at; if (t - (this.last[key] ?? -9) < (gap ?? gap0) && at === 0) return;
    if (i < 0) { i = Math.floor(Math.random() * n); if (n > 1 && i === this.last[name + '#']) i = (i + 1) % n; } this.last[name + '#'] = i; const b = this.buf[name + i]; if (!b) return; if (at === 0) this.last[key] = t;
    const same = [...this.live].filter(s => s.key === key); if (same.length >= (most ?? most0)) this.fade(same[0], .05);
    const ac = this.ac, s = ac.createBufferSource(), g = ac.createGain(), r = rate * (1 + (Math.random() * 2 - 1) * vary); s.buffer = b; s.playbackRate.value = r * this.pace; g.gain.value = Math.min(1.6, v) * loud; const e = { s, g, r, name, key }; s.connect(g); let tail = g; if (pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = (Math.random() * 2 - 1) * pan; g.connect(p); tail = p; } tail.connect(this.hits);
    s.onended = () => { this.live.delete(e); tail.disconnect(); }; s.start(t, b.from + skip); this.live.add(e); if (body && !dur) g.gain.setTargetAtTime(g.gain.value * rest, t + body, body * .7 + .08); if (dur) { g.gain.setValueAtTime(g.gain.value, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + .15); s.stop(t + dur + .2); } return e;
  }
  fade(e, d) { const t = this.ac.currentTime; e.g.gain.setTargetAtTime(0, t, d / 3); e.s.stop(t + d * 2); this.live.delete(e); }

  // ---- Beds and slow motion, called every frame ----
  update(stage) {
    if (!this.ac) return; const p = stage.slowT > 0 && !stage.skip ? .68 : 1;
    // Slow motion drags down everything that is already sounding.
    if (Math.abs(p - this.pace) > .01) { this.pace = p; const t = this.ac.currentTime; for (const e of this.live) if (!/^(die|roar|scream|horn|bell|laugh)/.test(e.name)) e.s.playbackRate.setTargetAtTime(e.r * p, t, p < 1 ? .09 : .2); }
    const on = !!stage.att && stage.mode !== 'off'; if (on === this.war && (!on || this.grim === stage.att.side)) return; this.war = on; if (on) this.grim = stage.att.side;
    this.bed('drums', on ? .2 : 0); this.bed('chant', on && this.grim === 1 ? .5 : 0); this.bed('room', on ? .7 : 1);
  }
  bed(name, v) {
    const ac = this.ac, b = this.buf[name]; if (!ac || !b) return; const t = ac.currentTime, o = this.beds[name];
    if (v > 0) { if (o) { o.g.gain.setTargetAtTime(v, t, .3); return; } const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; s.loop = true; s.loopStart = b.from; s.loopEnd = Math.min(b.duration, b.from + LOOPS[name]); g.gain.value = 0; g.gain.setTargetAtTime(v, t, name === 'drums' ? .02 : .6); s.connect(g).connect(this.duck); s.start(t, b.from); this.beds[name] = { s, g }; }
    else if (o) { o.g.gain.setTargetAtTime(0, t, .35); o.s.stop(t + 2); delete this.beds[name]; }
  }
  // A big hit shoves aside everything already sounding, so that it lands in the clear.
  shove(k) { const t = this.ac.currentTime; for (const e of this.live) if (e.key !== 'sting' && e.key !== 'quake') { e.g.gain.cancelScheduledValues(t); e.g.gain.setTargetAtTime(e.g.gain.value * k * .6, t, .03); } }
  hush(d = .3) { if (this.ac) this.dip(.06, d); }
  // The beds drop away under a heavy hit and climb back.
  dip(k, d) { const g = this.duck.gain, t = this.ac.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(k, t, .012); g.setTargetAtTime(1, t + d, d * .7); }

  // ---- Weapons and wreckage ----
  whoosh(v = 1) { this.play('whoosh', v, { rate: v > 1.2 ? .72 : 1 }); if (v > 1.6) this.play('whoosh', v * .8, { rate: .5, at: .03 }); }
  clang(v = 1) { this.play('clang', v); if (v > .7) this.play('blade', v * .3); }
  // v is how much of the hall it brings down. Bigger ones are lower, longer, and carry a blast, a sting and falling rubble.
  quake(v = 1) {
    if (!this.ac || !this.on) return; this.dip(.08, .4 + v * .6); if (v >= .75) this.shove(.35); this.play('quake', .4 + v * .5, { rate: 1.12 - v * .16, pan: 0 }); if (v >= .9) this.play('boom', v * .7, { rate: .95, pan: 0 }); if (v >= 1.2) { this.play('sting', v * .7, { pan: 0 }); this.play('rubble', v * .7, { at: .35 }); }
  }
  thunder() { this.play('quake', .16, { rate: .5, at: .3 + Math.random() * .8, pan: .8 }); }
  boom(v = 1) { this.play('boom', v, { pan: 0 }); }
  crack(v = 1) { this.play('crack', v); }
  crunch(v = 1) { this.play('crunch', v, { rate: 1.08 - v * .12 }); if (v >= 1) this.play('splat', .7); }
  slice() { this.play('blade', 1); this.play('splat', .6, { at: .03 }); }
  shatter(v = 1) { this.play('shatter', v); this.play('rubble', v * .6, { at: .12 }); }
  gush(v = 1) { this.play('splat', v, { rate: .62, key: 'gush', gap: .2, most: 2 }); this.play('splat', v * .7, { rate: .85, at: .16, key: 'gush', most: 3 }); }
  bones(v = 1) { this.play('bones', v); }
  splat(v = 1) { this.play('splat', v); }
  rubble(v = 1) { this.play('rubble', v); }
  fire(v = 1) { this.play('fire', v, { rate: 1.1 - v * .15 }); }
  thud(v = 1) { this.play('thud', v); }
  // One loose piece hitting something. Hundreds can land in a second, so they share a few voices of their own.
  land(size, v = 1) { const o = { key: 'land', gap: .06 + Math.random() * .09, most: 5, pan: .7, vary: .2 }; if (size > .45) this.play('crunch', .15 + v * .3, { ...o, rate: .8 }); else if (size > .2) this.play(Math.random() < .5 ? 'crack' : 'bones', .12 + v * .33, { ...o, rate: .85, dur: .5 }); else this.play('bones', .06 + v * .2, { ...o, rate: 1.3, dur: .15 }); }
  tick(v = 1) { this.play('bones', v * .3, { rate: 1.5, dur: .12, vary: .3, pan: .6 }); }
  zap() { this.play('zap', 1); }
  charge(d = 1.2) { const i = d < 1 ? 0 : 1, L = i ? 1.35 : .8; this.play('charge', 1, { i, rate: Math.min(1.35, Math.max(.75, L / d)), vary: 0, pan: 0 }); }
  suck(d = 1) { this.play('suck', 1, { skip: Math.max(0, 3.2 - d), vary: 0, pan: 0 }); }
  drop(d = .6) { this.play('drop', 1, { rate: .6 / Math.max(.4, d), pan: 0 }); }

  // ---- Voices ----
  // side: 0 the Order, 1 the Grave.
  cry(u, v = 1) { this.play(u.id === 'wq' ? 'dieQ' : u.side ? 'dieB' : 'dieW', v, { rate: u.k === 'r' || u.k === 'k' ? .84 : u.k === 'p' ? 1.04 : .95, vary: .05 }); if (u.horse) this.neigh(u.side, .8, .8); }
  roar(v = 1, side = 1) { this.play(side ? 'roarB' : 'roarW', v, { rate: side ? .92 : .94 }); }
  scream(d = 1.6) { this.play('scream', d > 1.5 ? 1.15 : .75, { i: d > 1.5 ? 0 : 1, rate: d > 1.5 ? 1 : .85, pan: 0 }); if (d > 1.5) this.play('scream', .6, { i: 1, rate: .62, at: .08 }); }
  wail(d = 1) { this.play('soul', .7 + d * .3); }
  laugh(v = 1) { this.play('laugh', v, { vary: .03 }); }
  hoof(v = 1) { this.play('hoof', v); }
  neigh(side, v = 1, rate = 1) { this.play(side ? 'neighB' : 'neighW', v, { rate }); }

  // ---- The Grave's hand and the hall itself ----
  claw(v = 1) { this.play('claw', v, { pan: 0 }); }
  creak(v = 1) { this.play('creak', v); }
  bell(v = 1) { this.play('bell', v, { vary: .02, pan: 0 }); }
  horn(win) { this.play('horn', win ? 1 : .6, { i: win ? 1 : 0, vary: 0, pan: 0 }); }
  select() { this.play('thud', .3, { rate: 1.3 }); this.play('clang', .09, { rate: 1.5, dur: .25 }); }
}
