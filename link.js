// Direct connection between two browsers, for when the game is hosted as an ordinary web page.
// A free public PeerJS server introduces the two pages to each other; after that they talk directly.
// It offers the same few calls as Claude's own room, so online.js can use either one.
const KEY = 'crownbone.link', ID = 'crownbone-', BEAT = 1000, GONE = 5000;
const secret = () => { const a = crypto.getRandomValues(new Uint8Array(12)); return [...a].map(v => 'abcdefghjkmnpqrstuvwxyz23456789'[v % 31]).join(''); };
export const invited = () => /^#join-([a-z0-9]{8,24})$/.exec(location.hash)?.[1] || null;
let lib = null;
const load = () => lib ||= new Promise((ok, no) => { const s = document.createElement('script'); s.src = new URL('./peerjs.min.js', import.meta.url).href; s.onload = () => ok(window.Peer); s.onerror = () => { lib = null; no(new Error('Part of the game did not load. Check your connection and try again.')); }; document.head.append(s); });

export class LinkRoom {
  constructor() {
    let host = null; try { host = sessionStorage.getItem(KEY); } catch { /* Then a reload makes a new link. */ }
    this.join = invited(); this.code = this.join || host || secret(); if (!this.join) try { sessionStorage.setItem(KEY, this.code); } catch { /* As above. */ }
    this.mine = {}; this.list = new Map(); this.conns = new Set(); this.subs = []; this.id = secret();
  }
  get link() { return location.href.split('#')[0] + '#join-' + this.code; }
  async open() {
    if (!('RTCPeerConnection' in window)) throw new Error('This browser cannot make direct connections. Try Chrome, Edge, Firefox or Safari.');
    this.Peer = await load(); await this.enlist(); this.timer = setInterval(() => this.beat(), BEAT); return this;
  }
  // Signs in to the introduction server. The host keeps one address, so the link works again after a reload.
  enlist() {
    return new Promise((ok, no) => {
      let tries = 0; const go = () => {
        const p = this.peer = this.join ? new this.Peer(window.PEER_SERVER) : new this.Peer(ID + this.code, window.PEER_SERVER); let open = false;
        p.on('open', () => { open = true; ok(); if (this.join) this.dial(); }); p.on('connection', c => this.adopt(c)); p.on('disconnected', () => { if (open && !p.destroyed) setTimeout(() => { if (!p.destroyed && p.disconnected) p.reconnect(); }, 2000); });
        p.on('error', e => { if (e.type === 'peer-unavailable') { this.dialing = false; return; } if (open) { console.warn('Connection server:', e.type); return; } p.destroy(); if (++tries < (e.type === 'unavailable-id' ? 25 : 4)) setTimeout(go, 1500); else no(new Error('The connection server did not answer. Check your internet and try again.')); });
      }; go();
    });
  }
  dial() { if (this.dialing || !this.peer?.open || [...this.conns].some(c => c.open)) return; this.dialing = true; const c = this.peer.connect(ID + this.code, { reliable: true, serialization: 'json' }); setTimeout(() => { if (!c.open) { c.close(); this.dialing = false; } }, 9000); this.adopt(c); }
  adopt(c) {
    this.conns.add(c); c.on('open', () => { this.dialing = false; this.send(c); });
    c.on('data', d => { if (!d || typeof d !== 'object' || typeof d.i !== 'string' || d.i.length > 40 || !d.p || typeof d.p !== 'object') return; if (JSON.stringify(d.p).length > 6000) return; this.list.set(d.i, { at: Date.now(), c, peer: { peer: d.i, sameTab: false, presence: d.p } }); this.tell(); });
    const end = () => { this.conns.delete(c); this.dialing = false; }; c.on('close', end); c.on('error', end);
  }
  send(c) { if (c.open) c.send({ i: this.id, p: this.mine }); }
  beat() { for (const c of this.conns) this.send(c); for (const [k, v] of this.list) if (Date.now() - v.at > GONE) { this.list.delete(k); this.conns.delete(v.c); v.c.close(); this.tell(); } if (this.join) this.dial(); }
  tell() { for (const f of this.subs) f(); }
  async presence(patch) { for (const [k, v] of Object.entries(patch)) if (v === null) delete this.mine[k]; else this.mine[k] = v; for (const c of this.conns) this.send(c); }
  peers() { return [...this.list.values()].map(v => v.peer); }
  onPeers(f) { this.subs.push(f); }
}
