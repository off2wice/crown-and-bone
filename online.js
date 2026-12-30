// Play against a friend who has the same page open.
// Each page only announces its own state: who it is, which battle it is in, and every move so far.
// Both sides check each other's moves against the rules, so a lost message or a reload repairs itself.
import { LinkRoom, invited } from './link.js';
import { Chess, START, sqName, sqFrom } from './engine.js';

const PROMO = ' pnbrqk', KEY = 'crownbone.online';
const encode = m => sqName(m & 127) + sqName(m >> 7 & 127) + ((m >> 14 & 7) ? PROMO[m >> 14 & 7] : '-');
const decode = (g, s) => g.legal().find(m => encode(m) === s);
const token = () => Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6);
const isTok = v => typeof v === 'string' && /^[a-z0-9]{4,16}$/.test(v), isInt = v => Number.isInteger(v) && v >= 0;

// Reads what another page announced, or returns null if any of it is malformed.
function read(peer) {
  const c = peer.presence?.cb; if (!c || typeof c !== 'object' || !isTok(c.t) || !['wait', 'offer', 'play', 'left'].includes(c.st)) return null;
  if (c.st === 'wait') return isInt(c.at) && isInt(c.pref) ? c : null;
  return isTok(c.id) && isTok(c.w) && isTok(c.b) && isInt(c.g) && typeof c.m === 'string' && c.m.length <= 3000 && c.m.length % 5 === 0 ? c : null;
}

// Inside Claude the page uses Claude's live room. Anywhere else it uses a link.
export const inClaude = () => !!window.claude?.use;
export { invited };
export class Online {
  constructor(hooks) { this.h = hooks; this.me = { t: token() }; this.net = null; this.timer = setInterval(() => this.tick(), 400); }
  async connect() {
    if (this.room) return this.room; if (!inClaude()) { const l = await new LinkRoom().open(); l.onPeers(() => this.tick()); return this.room = l; }
    const c = window.claude; const room = await Promise.race([c.use('room'), new Promise(r => setTimeout(() => r(null), 20000))]);
    if (!room) throw new Error('Online play works when the game is opened from its Claude link by someone who is signed in to Claude.');
    room.onPeers(() => this.tick(), e => { this.room = null; this.h.lost(e.code); }); return this.room = room;
  }
  say(patch) { this.me = { ...this.me, ...patch }; this.room?.presence({ cb: this.me }).catch(e => console.warn('Could not send:', e.message)); }
  others() { return (this.room?.peers() || []).filter(p => !p.sameTab).map(read).filter(Boolean); }
  get foe() { const n = this.net; return n && this.others().find(c => c.t === n.foe && c.id === n.id); }

  // ---- Finding each other ----
  async find(pref) { await this.connect(); this.net = null; this.me = { t: this.me.t }; this.say({ st: 'wait', at: Date.now(), pref }); this.tick(); }
  cancel() { if (this.net) return; this.me = { t: this.me.t }; this.room?.presence({ cb: null }).catch(() => {}); }
  pair() {
    const all = this.others(), t = this.me.t; const o = all.find(c => c.st === 'offer' && (c.w === t || c.b === t)); if (this.me.st === 'wait' && o) return this.begin(o);
    if (this.me.st === 'offer') { const f = this.me.w === t ? this.me.b : this.me.w, c = all.find(x => x.t === f); if (c?.st === 'play' && c.id === this.me.id) return this.begin(this.me); if (!c || c.st !== 'wait') { const { pref, at } = this.me; this.me = { t }; this.say({ st: 'wait', at, pref }); } return; }
    const L = [...all.filter(c => c.st === 'wait'), this.me].sort((a, b) => a.at - b.at || (a.t < b.t ? -1 : 1)); if (L.length < 2 || L[0].t !== t) return;
    const f = L[1], mine = this.me.pref < 2 ? this.me.pref : f.pref < 2 ? 1 - f.pref : Math.random() < .5 ? 0 : 1; this.say({ st: 'offer', id: token(), w: mine ? f.t : t, b: mine ? t : f.t, g: 0, m: '' });
  }
  begin(o, moves = []) { const side = o.w === this.me.t ? 0 : 1; this.net = { id: o.id, w: o.w, b: o.b, g: o.g, side, foe: side ? o.w : o.b, seen: Date.now(), fresh: !moves.length }; this.me = { t: this.me.t }; this.say({ st: 'play', id: o.id, w: o.w, b: o.b, g: o.g, m: moves.map(encode).join('') }); this.h.start({ side, moves, net: this.net }); this.keep(); }

  // ---- During a battle ----
  moved(moves) { if (!this.net) return; this.say({ m: moves.map(encode).join('') }); this.keep(); }
  resign() { if (!this.net) return; this.say({ q: 1 }); this.keep(); }
  again() { if (!this.net) return; this.say({ re: 1 }); this.tick(); }
  leave() { if (!this.net) return; this.say({ st: 'left' }); this.net = null; this.me = { t: token() }; this.keep(); }
  tick() {
    if (!this.room) return; if (!this.net) { if (this.me.st === 'wait' || this.me.st === 'offer') this.pair(); return; }
    const n = this.net, f = this.foe, G = this.h.state(), now = Date.now(); if (f) n.seen = now; const gone = f?.st === 'left' ? 'left' : now - n.seen > 6000 ? 'away' : ''; if (gone !== (n.gone || '')) { n.gone = gone; this.h.changed(); }
    if (!f || f.st === 'left' || G.busy) return;
    // Both asked for another battle, so swap armies and start over.
    if (G.over) { if (this.me.re && (f.re && f.g === n.g || f.g === n.g + 1)) this.begin({ id: n.id, w: n.b, b: n.w, g: n.g + 1 }); return; }
    if (f.g !== n.g) return; const mine = G.moves.map(encode).join('');
    if (f.m.length > mine.length && f.m.startsWith(mine)) {
      if (G.turn !== n.side) { const m = decode(G.chess, f.m.slice(mine.length, mine.length + 5)); if (m) this.h.play(m); else if (n.bad !== f.m) { n.bad = f.m; console.warn('Ignored a move that breaks the rules'); } return; }
      // Our own move is missing here, which only happens after a reload: take the full record from the other page.
      if (!n.fresh) { const all = this.replay(f.m); if (all) this.begin(n, all); } return;
    }
    n.fresh = true; if (f.q) this.h.resigned(1 - n.side); else if (this.me.q) this.h.resigned(n.side);
  }
  replay(s) { const g = new Chess(START), L = []; for (let i = 0; i < s.length; i += 5) { const m = decode(g, s.slice(i, i + 5)); if (!m) return null; g.play(m); L.push(m); } return L; }

  // ---- Surviving a reload ----
  record() { return this.net ? { t: this.me.t, id: this.net.id, w: this.net.w, b: this.net.b, g: this.net.g, m: this.me.m, q: this.me.q } : null; }
  keep() { try { const r = this.record(); r ? sessionStorage.setItem(KEY, JSON.stringify(r)) : sessionStorage.removeItem(KEY); } catch { /* Without storage a reload only loses the seat, not the page. */ } }
  async resume(r) {
    try { r ||= JSON.parse(sessionStorage.getItem(KEY)); } catch { r = null; } if (!r || !isTok(r.t) || !isTok(r.id)) return false; const moves = this.replay(r.m || ''); if (!moves) return false;
    try { await this.connect(); } catch { return false; } this.me = { t: r.t }; this.begin(r, moves); this.net.fresh = false; if (r.q) this.say({ q: 1 }); return true;
  }
}
