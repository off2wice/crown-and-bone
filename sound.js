// All sound is generated in the browser, so there are no audio files to load.
export class Sound {
  constructor() { this.on = true; }
  start() {
    if (this.ac) { this.ac.resume?.(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const ac = this.ac = new AC(), len = ac.sampleRate * 2; this.noise = ac.createBuffer(1, len, ac.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const ir = ac.createBuffer(2, ac.sampleRate * 2.2, ac.sampleRate); for (let c = 0; c < 2; c++) { const q = ir.getChannelData(c); for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * (1 - i / q.length) ** 3.2; }
    this.out = ac.createGain(); this.out.gain.value = .8; const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 6; this.rev = ac.createConvolver(); this.rev.buffer = ir; const wet = ac.createGain(); wet.gain.value = .32; this.dry = ac.createGain(); this.dry.connect(comp); this.dry.connect(this.rev); this.rev.connect(wet); wet.connect(comp); comp.connect(this.out); this.out.connect(ac.destination);
    this.dist = ac.createWaveShaper(); const cv = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; cv[i] = Math.tanh(x * 4.5); } this.dist.curve = cv; const dg = ac.createGain(); dg.gain.value = .5; this.dist.connect(dg).connect(this.dry);
    this.drone();
  }
  mute(m) { this.on = !m; if (this.out) this.out.gain.setTargetAtTime(m ? 0 : .8, this.ac.currentTime, .05); }
  // Slow motion also lowers the pitch of new sounds.
  get now() { return this.ac.currentTime; }
  n(f0, f1, dur, vol, { q = 1, type = 'bandpass', at = 0, a = .004, hard = false } = {}) { if (!this.ac || !this.on) return; const ac = this.ac, t = this.now + at, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = this.noise; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(Math.max(20, f0), t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + a); g.gain.exponentialRampToValueAtTime(.0008, t + dur); s.connect(f).connect(g).connect(hard ? this.dist : this.dry); s.start(t, Math.random()); s.stop(t + dur + .05); }
  o(f0, f1, dur, vol, { type = 'sine', at = 0, a = .003, hard = false } = {}) { if (!this.ac || !this.on) return; const ac = this.ac, t = this.now + at, s = ac.createOscillator(), g = ac.createGain(); s.type = type; s.frequency.setValueAtTime(f0, t); s.frequency.exponentialRampToValueAtTime(Math.max(12, f1), t + dur); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + a); g.gain.exponentialRampToValueAtTime(.0008, t + dur); s.connect(g).connect(hard ? this.dist : this.dry); s.start(t); s.stop(t + dur + .05); }
  whoosh(v = 1) { this.n(300, 1900, .24, .35 * v, { q: 1.2, a: .1 }); }
  clang(v = 1) { const b = 620 + Math.random() * 380; for (const [m, k] of [[1, .22], [2.76, .16], [5.4, .1], [8.93, .06]]) this.o(b * m, b * m * .985, .9 / Math.sqrt(m), k * v); this.n(5200, 2600, .08, .4 * v, { q: .7 }); }
  // Layered hits: a distorted low drop, stone cracking, and a long rumble.
  quake(v = 1) { this.o(150, 22, 1.1, .9 * v, { hard: true }); this.o(52, 24, 2.4, .7 * v); this.n(2600, 90, 1.1, .75 * v, { type: 'lowpass', q: .3, hard: true }); this.n(150, 50, 2.8, .5 * v, { type: 'lowpass', at: .1, a: .2 }); this.crack(v); }
  crack(v = 1) { for (let i = 0; i < 7; i++) this.n(2400 - i * 230, 300, .05 + i * .012, .5 * v, { q: .9, at: i * .026 + Math.random() * .02, hard: i < 2 }); }
  crunch(v = 1) { this.o(190, 48, .16, .6 * v, { type: 'triangle', hard: true }); for (let i = 0; i < 9; i++) this.n(900 + Math.random() * 1800, 260, .035, .42 * v, { q: 3, at: i * .014 + Math.random() * .02 }); }
  drop(d = .6) { this.o(300, 30, d, .5, { a: .02 }); }
  scream(d = 1.6) { for (const [f, k] of [[880, .1], [1245, .08], [1320, .07], [1865, .05]]) { this.o(f * .7, f * 1.25, d, k, { type: 'sawtooth', a: d * .25, hard: true }); this.o(f * .713, f * 1.2, d, k * .8, { type: 'sawtooth', a: d * .3 }); } this.n(1800, 3600, d, .55, { q: 1.4, a: d * .2 }); this.n(300, 180, d, .4, { type: 'lowpass', a: .1 }); }
  wail(d = 1) { for (const f of [410, 418, 622]) this.o(f, f * .52, d, .09, { type: 'triangle', a: d * .3 }); this.n(900, 400, d, .2, { q: 4, a: d * .4 }); }
  roar(v = 1) { for (const f of [68, 91, 137]) this.o(f * 1.3, f * .8, .9, .22 * v, { type: 'sawtooth', a: .08, hard: true }); this.n(700, 220, .9, .5 * v, { q: 1.2, a: .06, hard: true }); }
  bell(v = 1) { for (const [m, k, d] of [[1, .3, 4], [2.0, .16, 3], [2.4, .13, 2.4], [3, .1, 1.8], [4.5, .06, 1.2]]) this.o(110 * m, 109.6 * m, d, k * v); }
  boom(v = 1) { this.o(120, 26, .9, .95 * v); this.o(70, 20, 1.5, .5 * v); this.n(900, 60, .7, .6 * v, { type: 'lowpass', q: .4 }); }
  thud(v = 1) { this.o(105, 40, .16, .42 * v); this.n(420, 120, .1, .2 * v, { type: 'lowpass' }); }
  shatter(v = 1) { this.n(3200, 300, .5, .5 * v, { type: 'lowpass', q: .3 }); for (let i = 0; i < 22; i++) { const f = 700 + Math.random() * 4200; this.n(f, f * .6, .03 + Math.random() * .09, .26 * v * (1 - i / 26), { q: 9, at: Math.random() ** 1.6 * .8 }); } }
  bones(v = 1) { for (let i = 0; i < 12; i++) { const f = 500 + Math.random() * 900; this.o(f, f * .8, .045, .13 * v, { type: 'triangle', at: i * .035 + Math.random() * .05 }); } }
  tick(v = 1) { const f = 400 + Math.random() * 1500; this.n(f, f * .5, .05, .12 * v, { q: 5 }); }
  slice() { this.n(2500, 9000, .16, .5, { q: 2.5, a: .02 }); this.o(2600, 5200, .22, .07); }
  charge(d = 1.2) { this.o(60, 420, d, .2, { type: 'sawtooth', a: d * .9 }); this.n(200, 3400, d, .3, { q: 2, a: d * .9 }); }
  zap() { this.n(6000, 700, .22, .5, { q: .8 }); this.o(1700, 70, .2, .2, { type: 'square' }); }
  suck(d = 1) { this.n(4000, 120, d, .4, { q: 3, a: d * .7 }); this.o(300, 38, d, .3, { a: d * .5 }); }
  hoof(v = 1) { this.o(170, 70, .07, .3 * v); this.n(1000, 300, .05, .16 * v); }
  neigh(dead) { const d = dead ? .55 : 1; for (let i = 0; i < 9; i++) this.o((900 - i * 45 + (i % 2) * 130) * d, (820 - i * 45) * d, .12, .07, { type: 'sawtooth', at: i * .085, a: .02 }); if (dead) this.n(700, 200, .9, .25, { q: 2, a: .1 }); }
  horn(win) { const N = win ? [98, 147, 196, 247] : [98, 116, 147]; N.forEach((f, i) => { this.o(f, f, 2.4, .13, { type: 'sawtooth', at: win ? i * .16 : 0, a: .2 }); this.o(f * 1.004, f * 1.004, 2.4, .1, { type: 'sawtooth', at: win ? i * .16 : 0, a: .2 }); }); }
  select() { this.o(320, 480, .09, .1, { type: 'triangle' }); }
  drone() { const ac = this.ac, g = ac.createGain(), f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 170; g.gain.value = .05; for (const x of [55, 55.4, 82.6]) { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = x; o.connect(f); o.start(); } const w = ac.createBufferSource(), wf = ac.createBiquadFilter(), wg = ac.createGain(), l = ac.createOscillator(), lg = ac.createGain(); w.buffer = this.noise; w.loop = true; wf.type = 'bandpass'; wf.frequency.value = 420; wf.Q.value = .8; wg.gain.value = .028; l.frequency.value = .07; lg.gain.value = 240; l.connect(lg).connect(wf.frequency); w.connect(wf).connect(wg).connect(this.out); f.connect(g).connect(this.out); w.start(); l.start(); }
}
