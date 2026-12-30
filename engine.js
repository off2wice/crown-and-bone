// Chess rules and computer opponent. Runs both on the page (rules) and as a worker (search).
// Board is 0x88: square = rank * 16 + file, rank 0 is White's back rank.
export const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;
const LET = ' pnbrqk';
const DIRS = { [N]: [31, 33, 14, 18, -31, -33, -14, -18], [B]: [15, 17, -15, -17], [R]: [1, -1, 16, -16], [Q]: [1, -1, 16, -16, 15, 17, -15, -17], [K]: [1, -1, 16, -16, 15, 17, -15, -17] };
export const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
export const sqName = s => 'abcdefgh'[s & 7] + ((s >> 4) + 1);
export const sqFrom = n => (n.charCodeAt(1) - 49) * 16 + n.charCodeAt(0) - 97;

// Deterministic 32-bit random numbers for position hashing.
let seed = 20261229;
const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return (t ^ (t >>> 14)) >>> 0; };
const ZL = new Uint32Array(16 * 128).map(rnd), ZH = new Uint32Array(16 * 128).map(rnd);
const ZX = new Uint32Array(64).map(rnd), ZXH = new Uint32Array(64).map(rnd);

// Castling rights: 1 = K, 2 = Q, 4 = k, 8 = q. Moving from or to these squares removes them.
const RIGHTS = new Uint8Array(128).fill(15);
RIGHTS[0x04] = 12; RIGHTS[0x00] = 13; RIGHTS[0x07] = 14; RIGHTS[0x74] = 3; RIGHTS[0x70] = 7; RIGHTS[0x77] = 11;

// A piece is type | colour << 3, colour 0 = White, 1 = Black.
export class Chess {
  constructor(fen = START) { this.load(fen); }

  load(fen) {
    const [rows, side, castle, ep, half, full] = fen.trim().split(/\s+/);
    this.b = new Uint8Array(128); this.kings = [-1, -1];
    const lines = rows.split('/');
    if (lines.length !== 8) throw new Error('Bad FEN: ' + fen);
    lines.forEach((line, i) => {
      let f = 0;
      for (const c of line) {
        if (c >= '1' && c <= '8') { f += +c; continue; }
        const t = LET.indexOf(c.toLowerCase());
        if (t < 1 || f > 7) throw new Error('Bad FEN: ' + fen);
        const col = c === c.toLowerCase() ? 1 : 0, s = (7 - i) * 16 + f++;
        this.b[s] = t | col << 3;
        if (t === K) this.kings[col] = s;
      }
    });
    if (this.kings.includes(-1)) throw new Error('Bad FEN, a king is missing: ' + fen);
    this.side = side === 'b' ? 1 : 0;
    this.castle = [...(castle || '-')].reduce((a, c) => a | ({ K: 1, Q: 2, k: 4, q: 8 }[c] || 0), 0);
    this.ep = ep && ep !== '-' ? sqFrom(ep) : -1;
    this.half = +(half || 0); this.full = +(full || 1);
    this.st = []; this.rehash(); this.keys = [this.key()];
  }

  fen() {
    let s = '';
    for (let r = 7; r >= 0; r--) {
      let e = 0;
      for (let f = 0; f < 8; f++) {
        const p = this.b[r * 16 + f];
        if (!p) { e++; continue; }
        if (e) s += e; e = 0;
        s += p >> 3 ? LET[p & 7] : LET[p & 7].toUpperCase();
      }
      if (e) s += e; if (r) s += '/';
    }
    const c = ['K', 'Q', 'k', 'q'].filter((_, i) => this.castle >> i & 1).join('') || '-';
    return `${s} ${this.side ? 'b' : 'w'} ${c} ${this.ep < 0 ? '-' : sqName(this.ep)} ${this.half} ${this.full}`;
  }

  rehash() {
    let l = 0, h = 0;
    for (let s = 0; s < 128; s++) if (!(s & 0x88) && this.b[s]) { l ^= ZL[this.b[s] * 128 + s]; h ^= ZH[this.b[s] * 128 + s]; }
    this.hl = l; this.hh = h;
  }

  // The en passant square counts only if a pawn can actually use it, as the repetition rule needs.
  epUsable() {
    if (this.ep < 0) return false;
    const d = this.side ? 16 : -16, me = P | this.side << 3;
    return [-1, 1].some(x => { const s = this.ep + d + x; return !(s & 0x88) && this.b[s] === me; });
  }
  stateLo() { return (this.hl ^ ZX[this.castle] ^ (this.side ? ZX[20] : 0) ^ (this.epUsable() ? ZX[24 + (this.ep & 7)] : 0)) >>> 0; }
  stateHi() { return (this.hh ^ ZXH[this.castle] ^ (this.side ? ZXH[20] : 0) ^ (this.epUsable() ? ZXH[24 + (this.ep & 7)] : 0)) >>> 0; }
  key() { return (this.stateHi() & 0xFFFFF) * 4294967296 + this.stateLo(); }

  attacked(s, by) {
    const b = this.b, c = by << 3, d = by ? 16 : -16;
    for (const x of [d - 1, d + 1]) { const t = s + x; if (!(t & 0x88) && b[t] === (P | c)) return true; }
    for (const x of DIRS[N]) { const t = s + x; if (!(t & 0x88) && b[t] === (N | c)) return true; }
    for (let i = 0; i < 8; i++) {
      const x = DIRS[Q][i], line = i < 4 ? R : B;
      let t = s + x, n = 0;
      while (!(t & 0x88)) {
        const p = b[t]; n++;
        if (p) { if ((p >> 3) === by) { const k = p & 7; if (k === Q || k === line || (k === K && n === 1)) return true; } break; }
        t += x;
      }
    }
    return false;
  }
  inCheck(c = this.side) { return this.attacked(this.kings[c], c ^ 1); }

  // Move: from | to << 7 | promotion << 14 | flag << 17. Flags: 1 double push, 2 en passant, 3 castle.
  pseudo(capsOnly = false) {
    const out = [], b = this.b, me = this.side, up = me ? -16 : 16;
    const pawn = (f, t, fl) => { const r = t >> 4; if (r === 0 || r === 7) for (const p of [Q, N, R, B]) out.push(f | t << 7 | p << 14); else out.push(f | t << 7 | fl << 17); };
    for (let s = 0; s < 120; s++) {
      if (s & 0x88) { s += 7; continue; }
      const p = b[s]; if (!p || (p >> 3) !== me) continue;
      const k = p & 7;
      if (k === P) {
        const t = s + up;
        if (!b[t] && !(t & 0x88)) {
          const last = (t >> 4) === 0 || (t >> 4) === 7;
          if (!capsOnly || last) pawn(s, t, 0);
          if (!capsOnly && (s >> 4) === (me ? 6 : 1) && !b[t + up]) out.push(s | (t + up) << 7 | 1 << 17);
        }
        for (const x of [up - 1, up + 1]) {
          const c = s + x; if (c & 0x88) continue;
          if (b[c] && (b[c] >> 3) !== me) pawn(s, c, 0);
          else if (c === this.ep && !b[c]) out.push(s | c << 7 | 2 << 17);
        }
        continue;
      }
      const slide = k !== N && k !== K;
      for (const x of DIRS[k]) {
        let t = s + x;
        while (!(t & 0x88)) {
          const q = b[t];
          if (q) { if ((q >> 3) !== me) out.push(s | t << 7); break; }
          if (!capsOnly) out.push(s | t << 7);
          if (!slide) break;
          t += x;
        }
      }
      if (k === K && !capsOnly) {
        const r = this.castle >> (me * 2), h = me * 0x70, o = me ^ 1;
        if (r & 3 && s === h + 4 && !this.attacked(s, o)) {
          if (r & 1 && !b[h + 5] && !b[h + 6] && b[h + 7] === (R | me << 3) && !this.attacked(h + 5, o)) out.push(s | (h + 6) << 7 | 3 << 17);
          if (r & 2 && !b[h + 3] && !b[h + 2] && !b[h + 1] && b[h] === (R | me << 3) && !this.attacked(h + 3, o)) out.push(s | (h + 2) << 7 | 3 << 17);
        }
      }
    }
    return out;
  }

  put(s, p) { this.b[s] = p; this.hl ^= ZL[p * 128 + s]; this.hh ^= ZH[p * 128 + s]; if ((p & 7) === K) this.kings[p >> 3] = s; }
  take(s) { const p = this.b[s]; this.b[s] = 0; this.hl ^= ZL[p * 128 + s]; this.hh ^= ZH[p * 128 + s]; return p; }

  // Plays a move and returns false, with the board unchanged, if it leaves the own king in check.
  make(m) {
    const f = m & 127, t = m >> 7 & 127, pr = m >> 14 & 7, fl = m >> 17, me = this.side;
    const u = { m, cap: 0, castle: this.castle, ep: this.ep, half: this.half, hl: this.hl, hh: this.hh };
    const cs = fl === 2 ? t + (me ? 16 : -16) : t;
    if (this.b[cs]) u.cap = this.take(cs);
    const p = this.take(f);
    this.put(t, pr ? pr | me << 3 : p);
    if (fl === 3) { const k = t > f; this.put(k ? t - 1 : t + 1, this.take(k ? t + 1 : t - 2)); }
    this.ep = fl === 1 ? (f + t) >> 1 : -1;
    this.castle &= RIGHTS[f] & RIGHTS[t];
    this.half = u.cap || (p & 7) === P ? 0 : this.half + 1;
    this.full += me; this.side = me ^ 1; this.st.push(u);
    if (this.attacked(this.kings[me], me ^ 1)) { this.unmake(); return false; }
    return true;
  }
  unmake() {
    const u = this.st.pop(), m = u.m, f = m & 127, t = m >> 7 & 127, pr = m >> 14 & 7, fl = m >> 17, me = this.side ^ 1;
    this.side = me; this.full -= me;
    const p = this.b[t]; this.b[t] = 0;
    this.b[f] = pr ? P | me << 3 : p;
    if ((p & 7) === K && !pr) this.kings[me] = f;
    if (fl === 3) { const k = t > f; const a = k ? t - 1 : t + 1, z = k ? t + 1 : t - 2; this.b[z] = this.b[a]; this.b[a] = 0; }
    if (u.cap) this.b[fl === 2 ? t + (me ? 16 : -16) : t] = u.cap;
    this.castle = u.castle; this.ep = u.ep; this.half = u.half; this.hl = u.hl; this.hh = u.hh;
  }

  legal() { return this.pseudo().filter(m => { if (!this.make(m)) return false; this.unmake(); return true; }); }

  // Game-level moves, which also record the position for the repetition rule.
  play(m) { if (!this.make(m)) throw new Error('Illegal move'); this.keys.push(this.key()); }
  undo() { if (!this.st.length) return false; this.unmake(); this.keys.pop(); return true; }

  result() {
    if (!this.legal().length) return this.inCheck() ? { over: true, winner: this.side ^ 1, why: 'Checkmate' } : { over: true, winner: -1, why: 'Stalemate' };
    if (this.half >= 100) return { over: true, winner: -1, why: 'Draw by the fifty-move rule' };
    const k = this.keys[this.keys.length - 1];
    if (this.keys.filter(x => x === k).length >= 3) return { over: true, winner: -1, why: 'Draw by repetition' };
    const left = [];
    for (let s = 0; s < 120; s++) if (!(s & 0x88) && this.b[s] && (this.b[s] & 7) !== K) left.push([this.b[s] & 7, ((s >> 4) + s) & 1]);
    const minor = left.length <= 1 && left.every(([t]) => t === N || t === B);
    const bishops = left.length > 0 && left.every(([t, c]) => t === B && c === left[0][1]);
    if (!left.length || minor || bishops) return { over: true, winner: -1, why: 'Draw, neither side can win' };
    return { over: false };
  }

  san(m) {
    const f = m & 127, t = m >> 7 & 127, pr = m >> 14 & 7, fl = m >> 17, k = this.b[f] & 7;
    let s;
    if (fl === 3) s = t > f ? 'O-O' : 'O-O-O';
    else {
      const cap = this.b[t] || fl === 2;
      if (k === P) s = (cap ? sqName(f)[0] + 'x' : '') + sqName(t) + (pr ? '=' + LET[pr].toUpperCase() : '');
      else {
        const same = this.legal().filter(x => (x >> 7 & 127) === t && (x & 127) !== f && (this.b[x & 127] & 7) === k);
        let d = '';
        if (same.length) d = same.every(x => (x & 7) !== (f & 7)) ? sqName(f)[0] : same.every(x => (x & 127) >> 4 !== f >> 4) ? sqName(f)[1] : sqName(f);
        s = LET[k].toUpperCase() + d + (cap ? 'x' : '') + sqName(t);
      }
    }
    this.make(m); const c = this.inCheck(), mate = c && !this.legal().length; this.unmake();
    return s + (mate ? '#' : c ? '+' : '');
  }

  perft(d) { let n = 0; for (const m of this.pseudo()) if (this.make(m)) { n += d > 1 ? this.perft(d - 1) : 1; this.unmake(); } return n; }
}

// ---- Evaluation: piece values plus square tables, blended from middlegame to endgame ----
const VAL = [0, 100, 320, 330, 500, 950, 0];
const ROWS = {
  // Written from White's side, rank 8 first, in units of 5 centipawns.
  [P]: [0,0,0,0,0,0,0,0, 10,10,10,10,10,10,10,10, 3,3,5,7,7,5,3,3, 1,1,3,6,6,3,1,1, 0,0,2,5,5,1,0,0, 1,0,-1,1,1,-2,0,1, 1,2,2,-4,-4,2,2,1, 0,0,0,0,0,0,0,0],
  [N]: [-10,-8,-6,-6,-6,-6,-8,-10, -8,-4,0,0,0,0,-4,-8, -6,0,2,3,3,2,0,-6, -6,1,3,4,4,3,1,-6, -6,0,3,4,4,3,0,-6, -6,1,2,3,3,2,1,-6, -8,-4,0,1,1,0,-4,-8, -10,-7,-6,-6,-6,-6,-7,-10],
  [B]: [-4,-2,-2,-2,-2,-2,-2,-4, -2,0,0,0,0,0,0,-2, -2,0,1,2,2,1,0,-2, -2,1,1,2,2,1,1,-2, -2,0,2,2,2,2,0,-2, -2,2,2,2,2,2,2,-2, -2,2,0,0,0,0,2,-2, -4,-2,-3,-2,-2,-3,-2,-4],
  [R]: [0,0,0,0,0,0,0,0, 2,4,4,4,4,4,4,2, -1,0,0,0,0,0,0,-1, -1,0,0,0,0,0,0,-1, -1,0,0,0,0,0,0,-1, -1,0,0,0,0,0,0,-1, -1,0,0,0,0,0,0,-1, 0,0,1,2,2,1,0,0],
  [Q]: [-4,-2,-2,-1,-1,-2,-2,-4, -2,0,0,0,0,0,0,-2, -2,0,1,1,1,1,0,-2, -1,0,1,1,1,1,0,-1, 0,0,1,1,1,1,0,-1, -2,1,1,1,1,1,0,-2, -2,0,1,0,0,0,0,-2, -4,-2,-2,-1,-1,-2,-2,-4],
  [K]: [-6,-8,-8,-10,-10,-8,-8,-6, -6,-8,-8,-10,-10,-8,-8,-6, -6,-8,-8,-10,-10,-8,-8,-6, -6,-8,-8,-10,-10,-8,-8,-6, -4,-6,-6,-8,-8,-6,-6,-4, -2,-4,-4,-4,-4,-4,-4,-2, 3,3,-1,-2,-2,-1,3,3, 4,7,3,-1,0,1,7,4],
  end: [-10,-8,-6,-4,-4,-6,-8,-10, -6,-4,-2,0,0,-2,-4,-6, -6,-2,4,6,6,4,-2,-6, -6,-2,6,8,8,6,-2,-6, -6,-2,6,8,8,6,-2,-6, -6,-2,4,6,6,4,-2,-6, -6,-6,0,0,0,0,-6,-6, -10,-6,-6,-6,-6,-6,-6,-10],
};
const PST = [], KEND = [new Int16Array(128), new Int16Array(128)];
for (const c of [0, 1]) {
  PST[c] = [];
  for (let k = 1; k <= 6; k++) PST[c][k] = new Int16Array(128);
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    const i = (c ? r : 7 - r) * 8 + f, s = r * 16 + f;
    for (let k = 1; k <= 6; k++) PST[c][k][s] = VAL[k] + ROWS[k][i] * 5;
    KEND[c][s] = ROWS.end[i] * 5;
  }
}

function evaluate(g) {
  const b = g.b, sc = [0, 0], bis = [0, 0], pawns = [new Int8Array(10), new Int8Array(10)], far = [new Int8Array(10), new Int8Array(10).fill(9)], rooks = [];
  let phase = 0;
  for (let s = 0; s < 120; s++) {
    if (s & 0x88) { s += 7; continue; }
    const p = b[s]; if (!p) continue;
    const k = p & 7, c = p >> 3;
    if (k === K) continue;
    sc[c] += PST[c][k][s];
    if (k === P) { const f = (s & 7) + 1, r = s >> 4; pawns[c][f]++; far[c][f] = c ? Math.min(far[c][f], r) : Math.max(far[c][f], r); }
    else { phase += k === Q ? 4 : k === R ? 2 : 1; if (k === B) bis[c]++; if (k === R) rooks.push(s, c); }
  }
  const mg = Math.min(phase, 24) / 24;
  for (const c of [0, 1]) {
    const s = g.kings[c], o = c ^ 1;
    sc[c] += PST[c][K][s] * mg + KEND[c][s] * (1 - mg);
    if (bis[c] > 1) sc[c] += 30;
    for (let f = 1; f <= 8; f++) {
      const n = pawns[c][f]; if (!n) continue;
      if (n > 1) sc[c] -= 14 * (n - 1);
      if (!pawns[c][f - 1] && !pawns[c][f + 1]) sc[c] -= 12;
      const r = far[c][f], ahead = x => blockers(b, o, x, r, c);
      if (!ahead(f - 1) && !ahead(f) && !ahead(f + 1)) { const d = c ? 6 - r : r - 1; sc[c] += [0, 5, 10, 20, 38, 65, 110][d] * (1.4 - mg * .7); }
    }
    if (mg > .3) { const kf = s & 7; for (let x = kf - 1; x <= kf + 1; x++) if (x >= 0 && x < 8 && !pawns[c][x + 1]) sc[c] -= 14 * mg; }
  }
  for (let i = 0; i < rooks.length; i += 2) { const f = (rooks[i] & 7) + 1, c = rooks[i + 1]; if (!pawns[c][f]) sc[c] += pawns[c ^ 1][f] ? 10 : 20; }
  // With a winning endgame, push the losing king to the edge and bring the kings together.
  const d = sc[0] - sc[1];
  if (mg < .4 && Math.abs(d) > 300) {
    const l = d > 0 ? 1 : 0, a = g.kings[l], w = g.kings[l ^ 1];
    const edge = Math.max(3 - (a & 7), (a & 7) - 4) + Math.max(3 - (a >> 4), (a >> 4) - 4);
    const near = 14 - Math.abs((a & 7) - (w & 7)) - Math.abs((a >> 4) - (w >> 4));
    sc[l ^ 1] += edge * 10 + near * 4;
  }
  return Math.round(g.side ? sc[1] - sc[0] : sc[0] - sc[1]) + 8;
}
function blockers(b, o, file, r, c) {
  if (file < 1 || file > 8) return false;
  for (let y = r + (c ? -1 : 1); y > 0 && y < 7; y += c ? -1 : 1) if (b[y * 16 + file - 1] === (P | o << 3)) return true;
  return false;
}

// ---- Search ----
const MATE = 30000;
export const LEVELS = [
  { name: 'Peasant', depth: 1, time: 150, slip: .45, spread: 160 },
  { name: 'Squire', depth: 2, time: 300, slip: .15, spread: 70 },
  { name: 'Captain', depth: 4, time: 900, slip: 0, spread: 25 },
  { name: 'Warlord', depth: 7, time: 1800, slip: 0, spread: 8 },
  { name: 'Overlord', depth: 30, time: 4000, slip: 0, spread: 0 },
];

export function think(g, level, now = () => performance.now(), rand = Math.random) {
  const L = LEVELS[level], stop = now() + L.time, tt = new Map(), hist = new Int32Array(1 << 14), killers = [];
  const root = g.legal(); if (!root.length) return 0;
  if (rand() < L.slip) return root[Math.floor(rand() * root.length)];
  let nodes = 0;
  const seen = g.keys.slice();
  const ABORT = {};
  const order = (ms, best, ply) => {
    const k = killers[ply] || [];
    return ms.map(m => {
      const v = g.b[m >> 7 & 127] & 7, a = g.b[m & 127] & 7;
      return [m === best ? 1e9 : v ? 1e7 + VAL[v] * 16 - VAL[a] : m >> 14 & 7 ? 9e6 : m === k[0] ? 8e6 : m === k[1] ? 7e6 : hist[m & 16383], m];
    }).sort((x, y) => y[0] - x[0]).map(x => x[1]);
  };
  const quiet = (a, b, q) => {
    if (!(++nodes & 1023) && now() > stop) throw ABORT;
    const e = evaluate(g); if (e >= b || q > 10) return e; if (e > a) a = e;
    for (const m of order(g.pseudo(true), 0, 63)) {
      const v = g.b[m >> 7 & 127] & 7;
      if (e + VAL[v] + 200 < a && !(m >> 14 & 7)) continue;
      if (!g.make(m)) continue;
      const s = -quiet(-b, -a, q + 1); g.unmake();
      if (s >= b) return s; if (s > a) a = s;
    }
    return a;
  };
  const search = (d, a, b, ply, nul) => {
    if (!(++nodes & 1023) && now() > stop) throw ABORT;
    const chk = g.inCheck(); if (chk) d++;
    if (d <= 0) return quiet(a, b, 0);
    const key = g.key();
    if (ply && (g.half >= 100 || seen.includes(key, Math.max(0, seen.length - g.half - 1)))) return 0;
    const e = tt.get(key);
    if (e && e.d >= d && ply) {
      let s = e.s; if (s > MATE - 200) s -= ply; else if (s < -MATE + 200) s += ply;
      if (e.f === 0 || (e.f > 0 ? s >= b : s <= a)) return s;
    }
    if (nul && !chk && d >= 3 && ply && evaluate(g) >= b && g.b.some((p, i) => !(i & 0x88) && p >> 3 === g.side && (p & 7) > P && (p & 7) < K)) {
      const ep = g.ep; g.ep = -1; g.side ^= 1; g.half++;
      let s; try { s = -search(d - 3, -b, -b + 1, ply + 1, false); } finally { g.side ^= 1; g.ep = ep; g.half--; }
      if (s >= b) return b;
    }
    seen.push(key);
    let best = -MATE * 2, bm = 0, n = 0; const a0 = a;
    try {
      for (const m of order(g.pseudo(), e ? e.m : 0, ply)) {
        const quietMove = !g.b[m >> 7 & 127] && !(m >> 14 & 7);
        if (!g.make(m)) continue;
        n++; let s;
        try {
          if (n === 1) s = -search(d - 1, -b, -a, ply + 1, true);
          else {
            const r = d >= 3 && n > 4 && quietMove && !chk ? 1 + (n > 12 ? 1 : 0) : 0;
            s = -search(d - 1 - r, -a - 1, -a, ply + 1, true);
            if (s > a && (r || s < b)) s = -search(d - 1, -b, -a, ply + 1, true);
          }
        } finally { g.unmake(); }
        if (s > best) { best = s; bm = m; }
        if (s > a) a = s;
        if (a >= b) { if (quietMove) { hist[m & 16383] += d * d; const k = killers[ply] ||= []; if (k[0] !== m) { k[1] = k[0]; k[0] = m; } } break; }
      }
    } finally { seen.pop(); }
    if (!n) return chk ? -MATE + ply : 0;
    if (tt.size > 6e5) tt.clear();
    let s = best; if (s > MATE - 200) s += ply; else if (s < -MATE + 200) s -= ply;
    tt.set(key, { d, s, m: bm, f: best <= a0 ? -1 : best >= b ? 1 : 0 });
    return best;
  };
  let list = root.map(m => ({ m, s: 0 })), done = list, depth = 0;
  seen.pop();
  try {
    for (let d = 1; d <= L.depth; d++) {
      let a = -MATE * 2; const cur = [];
      seen.push(g.key());
      try {
        for (const { m } of list) {
          g.make(m); let s;
          // Moves near the best get exact scores, so weaker levels can choose among them.
          try { s = -search(d - 1, -MATE * 2, -(a - L.spread - 1), 1, true); } finally { g.unmake(); }
          cur.push({ m, s }); if (s > a) a = s;
        }
      } catch (x) {
        // A partly searched depth still counts if it covered the previous best move.
        if (x === ABORT && cur.length) { const rest = list.slice(cur.length); if (cur[0].m === list[0].m) done = [...cur].sort((p, q) => q.s - p.s).slice(0, 1).concat(rest); }
        throw x;
      } finally { seen.pop(); }
      list = cur.sort((p, q) => q.s - p.s); done = list; depth = d;
      if (Math.abs(a) > MATE - 200 || root.length === 1) break;
    }
  } catch (x) { if (x !== ABORT) throw x; }
  const top = done.filter(x => x.s >= done[0].s - L.spread), pick = L.spread ? top[Math.floor(rand() ** 2 * top.length)] : done[0];
  think.info = { depth, nodes, score: done[0].s };
  return pick.m;
}

// Worker side: receives the starting position and the moves so far, answers with one move.
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = ({ data: { id, start, moves, level } }) => {
    try {
      const g = new Chess(start); for (const m of moves) g.play(m);
      self.postMessage({ id, move: think(g, level), info: think.info });
    } catch (e) { self.postMessage({ id, error: String(e && e.message || e) }); }
  };
}
