// Shared game state and the host's rules (design 7.7, 7.8, 16). No three.js here: the offline network check runs a
// host and clients of this class in one process over fake links.
//
// transport: { role: 'host'|'guest'|'solo', id, send(to, msg), broadcast(msg), on(type, fn) }
// hooks (all optional): layout(L), stock(slot, count), inv(pid), objAdd(o, vel), objDel(o), objPose(o),
//   react(o, dir), result(kind, ok, why, req), players(), state(), toast(key), spawn(pos, yaw), fix(pos), left(pid), hostLeft()
// st on a floor item or a carried instance: 0 or missing = as new, 1 = after its reaction (popped, design 27.2)
import { generate, layoutDigest } from '../gen/generate.js';
import { ITEMS } from '../data/items.js';
import { reactOf, massOf } from '../data/models.js';
import { VERSION, DATA_VERSION, CARRY, LIMITS, RATES, START_WALLET } from '../config.js';
import { newSeed } from '../core/rng.js';

const REQS = ['GRAB', 'PUT', 'DROP', 'PICK', 'MOVE', 'SWAP'];
const TIER_OF = { small: 'small', medium: 'medium', large: 'large' };

export function throwSpeed(mass) { return 14 / (1 + 0.25 * mass); }          // design 6.3

export class Session {
  constructor(transport, hooks = {}) {
    this.net = transport;
    this.h = hooks;
    this.state = 'MENU';
    this.round = 0; this.seed = 0; this.tier = null; this.L = null; this.counts = null;
    this.wallet = START_WALLET;
    this.players = new Map();          // pid -> player
    this.objects = new Map();          // oid -> floor item {o, i, st, x, y, z, q:[x,y,z,w], moving}
    this.me = transport.id || 'p0';
    this.name = '';
    this.uid = 1; this.oid = 1; this.reqN = 0; this.tick = 0;
    this.pending = new Map();          // reqId -> {t, m, at}
    this.pendingGrab = new Map();      // slot -> number of grabs waiting for the host
    this.sizePick = 'random';
    this.snapT = 0; this.fullT = 0;
    this.digest = '';
    const T = transport;
    // host side
    T.on('HELLO', (m, from) => this.onHello(m, from));
    T.on('INPUT', (m, from) => this.onInput(m, from));
    T.on('LREADY', (m, from) => { const p = this.players.get(from); if (p && this.isHost) { p.ready = !!m.v; this.sendLobby(); } });
    for (const t of REQS) T.on(t, (m, from) => this.hostRequest(t, m, from));
    // client side
    T.on('WELCOME', m => this.onWelcome(m));
    T.on('REJECT', m => this.call('toast', m.why));
    T.on('LOBBY', m => this.onLobby(m));
    T.on('ROUND_START', m => this.onRoundStart(m));
    T.on('STOCK', m => this.onStock(m));
    T.on('STATE', m => this.onState(m));
    T.on('INV', m => this.onInv(m));
    T.on('OBJ', m => this.onObj(m));
    T.on('OBJ_DEL', m => this.onObjDel(m));
    T.on('REACT', m => this.onReact(m));
    T.on('SNAP', m => this.onSnap(m));
    T.on('RES', m => this.onResult(m));
    T.on('FIX', m => this.call('fix', m.p));
    T.on('LEFT', m => { this.players.delete(m.p); this.call('left', m.p); this.call('players'); });
    T.on('FULL', () => this.call('toast', 'net.full'));
  }
  get isHost() { return this.net.role !== 'guest'; }
  call(k, ...a) { const f = this.h[k]; if (f) try { return f(...a); } catch (e) { console.error('[session] hook ' + k, e); } }

  // ---------- players and inventory ----------
  newPlayer(pid, name) {
    return { pid, name: String(name || pid).slice(0, 16), ready: false, pos: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, crouch: 0,
      hands: [null, null], pack: [], lastIn: 0, inSeq: 0, spect: false };
  }
  weight(p) {
    let w = 0; const seen = new Set();
    for (const x of [...p.hands, ...p.pack]) if (x && !seen.has(x.u)) { seen.add(x.u); w += massOf(ITEMS[x.i], x.st); }
    return w;
  }
  findInst(p, u) {
    if (p.hands[0]?.u === u) return { where: 'h', k: 0, inst: p.hands[0] };
    if (p.hands[1]?.u === u) return { where: 'h', k: 1, inst: p.hands[1] };
    const k = p.pack.findIndex(x => x.u === u);
    return k >= 0 ? { where: 'p', k, inst: p.pack[k] } : null;
  }
  removeInst(p, u) {
    const f = this.findInst(p, u);
    if (!f) return null;
    if (f.where === 'h') { if (p.hands[0]?.u === u) p.hands[0] = null; if (p.hands[1]?.u === u) p.hands[1] = null; }
    else p.pack.splice(f.k, 1);
    return f.inst;
  }
  // where a new item would go: main hand, off hand, then the backpack (design 4)
  placeFor(p, it) {
    if (it.twoHanded) {
      if (!p.hands[0] && !p.hands[1]) return 'both';
    } else {
      if (!p.hands[0]) return 'main';
      if (!p.hands[1]) return 'off';
    }
    if (p.pack.length < CARRY.packSlots) return 'pack';
    return null;
  }
  put(p, inst, where) {
    if (where === 'both') { p.hands[0] = inst; p.hands[1] = inst; }
    else if (where === 'main') p.hands[0] = inst;
    else if (where === 'off') p.hands[1] = inst;
    else p.pack.push(inst);
  }
  invMsg(p) {
    const e = x => x ? (x.st ? [x.u, x.i, x.st] : [x.u, x.i]) : 0;
    return { t: 'INV', p: p.pid, h: [e(p.hands[0]), e(p.hands[1])], k: p.pack.map(e) };
  }

  // ---------- host: rooms and rounds ----------
  hostOpen(name) {
    this.name = name; this.me = 'p0';
    this.players.clear();
    const p = this.newPlayer('p0', name); p.ready = true;
    this.players.set('p0', p);
    this.state = 'LOBBY';
    this.call('state'); this.call('players');
  }
  sendLobby() {
    if (!this.isHost) return;
    const pl = [...this.players.values()].map(p => [p.pid, p.name, p.ready ? 1 : 0]);
    this.net.broadcast({ t: 'LOBBY', pl, size: this.sizePick, st: this.state });
    this.call('players');
  }
  allReady() { for (const p of this.players.values()) if (!p.ready && p.pid !== 'p0') return false; return true; }
  startRound(seed = newSeed()) {
    if (!this.isHost) return;
    this.round++;
    this.seed = seed >>> 0;
    this.tier = TIER_OF[this.sizePick] || null;
    this.buildRound();
    this.state = 'SHOP';
    this.net.broadcast({ t: 'ROUND_START', rd: this.round, sd: this.seed, tier: this.tier, dg: this.digest });
    let k = 0;
    for (const p of this.players.values()) this.spawnPlayer(p, k++);
    this.call('state');
  }
  buildRound() {
    this.L = generate(this.seed, this.tier ? { tier: this.tier } : {});
    this.digest = layoutDigest(this.L);
    this.counts = Uint8Array.from(this.L.slots.map(s => s.count));
    this.objects.clear();
    this.pending.clear(); this.pendingGrab.clear();
    for (const p of this.players.values()) { p.hands = [null, null]; p.pack = []; }
    this.call('layout', this.L);
  }
  spawnPlayer(p, k) {
    const sp = this.L.spawn[k % this.L.spawn.length];
    p.pos = { x: sp.x, y: 0, z: sp.z };
    // face into the shop, toward the middle of the floor (a three.js camera looks along -z at yaw 0)
    p.yaw = Math.atan2(-(this.L.w / 2 - sp.x), -(this.L.h / 2 - sp.z));
    p.spect = false;
    if (p.pid === this.me) this.call('spawn', p.pos, p.yaw);
  }

  onHello(m, from) {
    if (!this.isHost) return;
    if (m.v !== VERSION || m.dv !== DATA_VERSION) { this.net.send(from, { t: 'REJECT', why: 'net.version' }); return; }
    const p = this.newPlayer(from, m.name);
    this.players.set(from, p);
    if (this.state === 'SHOP') this.spawnPlayer(p, this.players.size - 1);
    this.net.send(from, this.welcomeMsg(from));
    for (const q of this.players.values()) if (q.pid !== from) this.net.send(from, this.invMsg(q));
    this.sendLobby();
    this.net.broadcast(this.invMsg(p));
  }
  welcomeMsg(pid) {
    return {
      t: 'WELCOME', pid, st: this.state, rd: this.round, sd: this.seed, tier: this.tier, dg: this.digest, w: this.wallet,
      c: this.counts ? Array.from(this.counts) : null, size: this.sizePick,
      pl: [...this.players.values()].map(p => [p.pid, p.name, p.ready ? 1 : 0, p.pos.x, p.pos.y, p.pos.z, p.yaw]),
      ob: [...this.objects.values()].map(o => [o.o, o.i, o.x, o.y, o.z, ...o.q, o.st || 0]),
    };
  }
  playerLeft(pid) {           // host: a client's link closed
    const p = this.players.get(pid);
    if (!p) return;
    // carried items fall where the player stood (design 16.6)
    if (this.state === 'SHOP') {
      const seen = new Set();
      for (const x of [...p.hands, ...p.pack]) if (x && !seen.has(x.u)) {
        seen.add(x.u);
        this.addObject(x.i, p.pos.x + (Math.random() - 0.5) * 0.4, (p.pos.y || 0) + 1.0, p.pos.z + (Math.random() - 0.5) * 0.4, [0, 0, 0], [0, 0, 0, 1], x.st);
      }
    }
    this.players.delete(pid);
    this.net.broadcast({ t: 'LEFT', p: pid });
    this.call('left', pid);
    this.sendLobby();
  }

  // ---------- client: joining ----------
  join(name) { this.name = name; this.net.send('p0', { t: 'HELLO', name, v: VERSION, dv: DATA_VERSION }); }
  onWelcome(m) {
    this.me = m.pid; this.net.id = m.pid;
    this.state = m.st; this.round = m.rd; this.seed = m.sd; this.tier = m.tier; this.wallet = m.w; this.sizePick = m.size;
    this.players.clear();
    for (const [pid, name, ready, x, y, z, yaw] of m.pl) { const p = this.newPlayer(pid, name); p.ready = !!ready; p.pos = { x, y, z }; p.yaw = yaw; this.players.set(pid, p); }
    if (m.st === 'SHOP') {
      this.buildRound();
      if (m.dg && m.dg !== this.digest) { this.call('toast', 'net.layoutMismatch'); console.warn('[session] layout digest differs', m.dg, this.digest); }
      this.counts = Uint8Array.from(m.c);
      for (let s = 0; s < this.counts.length; s++) this.call('stock', s, this.counts[s]);
      for (const [o, i, x, y, z, qx, qy, qz, qw, st] of m.ob) { const ob = { o, i, st: st || 0, x, y, z, q: [qx, qy, qz, qw], moving: false }; this.objects.set(o, ob); this.call('objAdd', ob, null); }
      const me = this.players.get(this.me);
      if (me) this.call('spawn', me.pos, me.yaw);
    }
    this.call('state'); this.call('players');
  }
  onLobby(m) {
    if (this.isHost) return;
    this.sizePick = m.size;
    for (const [pid, name, ready] of m.pl) {
      let p = this.players.get(pid);
      if (!p) { p = this.newPlayer(pid, name); this.players.set(pid, p); }
      p.name = name; p.ready = !!ready;
    }
    for (const pid of [...this.players.keys()]) if (!m.pl.some(r => r[0] === pid)) this.players.delete(pid);
    this.call('players');
  }
  setReady(v) {
    const p = this.players.get(this.me); if (p) p.ready = v;
    if (this.isHost) this.sendLobby(); else this.net.send('p0', { t: 'LREADY', v: v ? 1 : 0 });
    this.call('players');
  }
  onRoundStart(m) {
    if (this.isHost) return;
    this.round = m.rd; this.seed = m.sd; this.tier = m.tier;
    this.buildRound();
    if (m.dg && m.dg !== this.digest) { this.call('toast', 'net.layoutMismatch'); console.warn('[session] layout digest differs', m.dg, this.digest); }
    this.state = 'SHOP';
    const me = this.players.get(this.me);
    const k = [...this.players.keys()].indexOf(this.me);
    if (me) this.spawnPlayer(me, Math.max(0, k));
    this.call('state');
  }

  // ---------- stock ----------
  shownCount(s) { return Math.max(0, (this.counts ? this.counts[s] : 0) - (this.pendingGrab.get(s) || 0)); }
  onStock(m) {
    if (this.isHost || !this.counts) return;
    this.counts[m.s] = m.c;
    this.call('stock', m.s, this.shownCount(m.s));
  }
  onState(m) {
    if (this.isHost) return;
    this.wallet = m.w;
    if (m.rd !== this.round || m.sd !== this.seed) return;          // a round change is on its way
    if (m.c && this.counts && m.c.length === this.counts.length) {
      for (let s = 0; s < m.c.length; s++) if (this.counts[s] !== m.c[s]) { this.counts[s] = m.c[s]; this.call('stock', s, this.shownCount(s)); }
    }
  }
  onInv(m) {
    let p = this.players.get(m.p);
    if (!p) { p = this.newPlayer(m.p, m.p); this.players.set(m.p, p); }
    const d = e => e ? { u: e[0], i: e[1], st: e[2] || 0 } : null;
    p.hands = [d(m.h[0]), d(m.h[1])];
    if (p.hands[0] && p.hands[1] && p.hands[0].u === p.hands[1].u) p.hands[1] = p.hands[0];
    p.pack = m.k.map(d);
    this.call('inv', m.p);
  }

  // ---------- floor items ----------
  addObject(i, x, y, z, vel, q = [0, 0, 0, 1], st = 0) {
    const ob = { o: this.oid++, i, st: st || 0, x, y, z, q, moving: true };
    this.objects.set(ob.o, ob);
    this.net.broadcast({ t: 'OBJ', o: ob.o, i, st: ob.st, p: [x, y, z], q, v: vel });
    this.call('objAdd', ob, vel);
    return ob;
  }
  onObj(m) {
    if (this.isHost) return;
    const ob = { o: m.o, i: m.i, st: m.st || 0, x: m.p[0], y: m.p[1], z: m.p[2], q: m.q, moving: true };
    this.objects.set(m.o, ob);
    this.call('objAdd', ob, m.v);
  }
  onObjDel(m) {
    if (this.isHost) return;
    const ob = this.objects.get(m.o);
    if (ob) { this.objects.delete(m.o); this.call('objDel', ob); }
  }

  // host: an item hit something this hard (m/s). dir = where the hit pushed it (away from the wall), for the effect
  itemHit(oid, speed, dir = [0, 1, 0]) {
    const ob = this.objects.get(oid), r = ob && reactOf(ITEMS[ob.i]);
    if (!this.isHost || !r || ob.st || speed < r.speed) return false;
    ob.st = 1;
    this.net.broadcast({ t: 'REACT', o: oid, n: dir.map(r3) });
    this.call('react', ob, dir);
    return true;
  }
  onReact(m) {
    const ob = this.objects.get(m.o);
    if (this.isHost || !ob || ob.st) return;
    ob.st = 1;
    this.call('react', ob, m.n);
  }

  // ---------- requests (design 7.7: client asks, host decides, exactly one answer per reqId) ----------
  request(t, m = {}) {
    if (this.state !== 'SHOP') return 0;
    const r = ++this.reqN;
    m.t = t; m.r = r;
    this.pending.set(r, { t, m, at: now() });
    if (t === 'GRAB') { this.pendingGrab.set(m.s, (this.pendingGrab.get(m.s) || 0) + 1); this.call('stock', m.s, this.shownCount(m.s)); }
    if (this.isHost) this.hostRequest(t, m, this.me);
    else this.net.send('p0', m);
    return r;
  }
  hostRequest(t, m, from) {
    if (!this.isHost) return;
    const res = this.decide(t, m, from);
    const out = { t: 'RES', r: m.r, k: t, ok: res.ok ? 1 : 0, why: res.why || '', s: m.s, u: res.u };
    if (from === this.me) this.onResult(out); else this.net.send(from, out);
  }
  decide(t, m, from) {
    const p = this.players.get(from);
    if (!p || this.state !== 'SHOP' || !this.L) return { ok: false, why: 'deny.state' };
    const near = (x, z, max) => Math.hypot(p.pos.x - x, p.pos.z - z) <= max;
    if (t === 'GRAB') {
      const s = this.L.slots[m.s];
      if (!s) return { ok: false, why: 'deny.bad' };
      if (this.counts[m.s] <= 0) return { ok: false, why: 'deny.out' };
      const it = ITEMS[s.it];
      if (!it.pickable) return { ok: false, why: 'deny.heavy' };
      if (!near(s.x, s.z, LIMITS.grabDist)) return { ok: false, why: 'deny.far' };
      if (this.weight(p) + it.mass > CARRY.maxKg) return { ok: false, why: 'deny.weight' };
      const where = this.placeFor(p, it);
      if (!where) return { ok: false, why: 'deny.full' };
      this.counts[m.s]--;
      const inst = { u: this.uid++, i: it.idx };
      this.put(p, inst, where);
      this.net.broadcast({ t: 'STOCK', s: m.s, c: this.counts[m.s] });
      this.call('stock', m.s, this.shownCount(m.s));
      this.sendInv(p);
      return { ok: true, u: inst.u };
    }
    if (t === 'PUT') {
      const s = this.L.slots[m.s];
      const f = this.findInst(p, m.u);
      if (!s || !f) return { ok: false, why: 'deny.bad' };
      if (f.inst.i !== s.it) return { ok: false, why: 'deny.wrongSlot' };
      if (f.inst.st) return { ok: false, why: 'deny.opened' };
      if (this.counts[m.s] >= s.max) return { ok: false, why: 'deny.slotFull' };
      if (!near(s.x, s.z, LIMITS.putDist)) return { ok: false, why: 'deny.far' };
      this.removeInst(p, m.u);
      this.counts[m.s]++;
      this.net.broadcast({ t: 'STOCK', s: m.s, c: this.counts[m.s] });
      this.call('stock', m.s, this.shownCount(m.s));
      this.sendInv(p);
      return { ok: true };
    }
    if (t === 'DROP') {
      const f = this.findInst(p, m.u);
      if (!f) return { ok: false, why: 'deny.bad' };
      const it = ITEMS[f.inst.i];
      let [x, y, z] = Array.isArray(m.p) ? m.p.map(Number) : [p.pos.x, 1, p.pos.z];
      if (![x, y, z].every(Number.isFinite) || Math.hypot(x - p.pos.x, z - p.pos.z) > 2.5) { x = p.pos.x; y = (p.pos.y || 0) + 1.2; z = p.pos.z; }
      let v = Array.isArray(m.v) ? m.v.map(Number) : [0, 0, 0];
      if (!v.every(Number.isFinite)) v = [0, 0, 0];
      const sp = Math.hypot(v[0], v[1], v[2]), cap = throwSpeed(massOf(it, f.inst.st)) * 1.15 + 1;
      if (sp > cap) v = v.map(c => c * cap / sp);
      this.removeInst(p, m.u);
      this.addObject(it.idx, x, y, z, v, Array.isArray(m.q) ? m.q : [0, 0, 0, 1], f.inst.st);
      this.sendInv(p);
      return { ok: true };
    }
    if (t === 'PICK') {
      const ob = this.objects.get(m.o);
      if (!ob) return { ok: false, why: 'deny.gone' };
      const it = ITEMS[ob.i];
      if (!it.pickable) return { ok: false, why: 'deny.heavy' };
      if (!near(ob.x, ob.z, LIMITS.grabDist)) return { ok: false, why: 'deny.far' };
      if (this.weight(p) + massOf(it, ob.st) > CARRY.maxKg) return { ok: false, why: 'deny.weight' };
      const where = this.placeFor(p, it);
      if (!where) return { ok: false, why: 'deny.full' };
      this.objects.delete(m.o);
      this.net.broadcast({ t: 'OBJ_DEL', o: m.o });
      this.call('objDel', ob);
      const inst = { u: this.uid++, i: it.idx, st: ob.st };
      this.put(p, inst, where);
      this.sendInv(p);
      return { ok: true, u: inst.u };
    }
    if (t === 'MOVE') {           // inventory: an item to the main hand, the off hand or the backpack
      const f = this.findInst(p, m.u);
      if (!f) return { ok: false, why: 'deny.bad' };
      const it = ITEMS[f.inst.i];
      if (m.to === 'pack') {
        if (f.where === 'p') return { ok: true };
        if (p.pack.length >= CARRY.packSlots) return { ok: false, why: 'deny.packFull' };
        this.removeInst(p, m.u); p.pack.push(f.inst);
      } else if (m.to === 'main' || m.to === 'off') {
        const k = m.to === 'main' ? 0 : 1;
        if (it.twoHanded) {
          const others = p.hands.filter(x => x && x.u !== m.u);
          if (others.length) return { ok: false, why: 'deny.handsFull' };
          this.removeInst(p, m.u); p.hands = [f.inst, f.inst];
        } else {
          const cur = p.hands[k];
          if (cur && cur.u === m.u) return { ok: true };
          if (cur && ITEMS[cur.i].twoHanded) return { ok: false, why: 'deny.handsFull' };
          this.removeInst(p, m.u);
          if (cur) {                          // swap places with what was in that hand
            if (f.where === 'h') p.hands[1 - k] = cur;
            else p.pack.splice(Math.min(f.k, p.pack.length), 0, cur);
          }
          p.hands[k] = f.inst;
        }
      } else return { ok: false, why: 'deny.bad' };
      this.sendInv(p);
      return { ok: true };
    }
    if (t === 'SWAP') {
      if (p.hands[0] && p.hands[0] === p.hands[1]) return { ok: false, why: 'deny.twoHanded' };
      p.hands = [p.hands[1], p.hands[0]];
      this.sendInv(p);
      return { ok: true };
    }
    return { ok: false, why: 'deny.bad' };
  }
  sendInv(p) { const m = this.invMsg(p); this.net.broadcast(m); this.call('inv', p.pid); }
  onResult(m) {
    const req = this.pending.get(m.r);
    if (!req) return;                      // answered already, or timed out
    this.pending.delete(m.r);
    if (req.t === 'GRAB') {
      const n = (this.pendingGrab.get(req.m.s) || 1) - 1;
      if (n > 0) this.pendingGrab.set(req.m.s, n); else this.pendingGrab.delete(req.m.s);
      this.call('stock', req.m.s, this.shownCount(req.m.s));
    }
    this.call('result', m.k, !!m.ok, m.why, req.m, m);
  }
  // client: give up on requests the host never answered (design 16.3: 5 s)
  checkTimeouts() {
    const t = now();
    for (const [r, req] of this.pending) {
      if (t - req.at < RATES.requestTimeout) continue;
      this.onResult({ r, k: req.t, ok: 0, why: 'net.lost' });
    }
  }

  // ---------- movement sync ----------
  localMove(pos, yaw, pitch, crouch) {
    const p = this.players.get(this.me);
    if (!p) return;
    p.pos.x = pos.x; p.pos.y = pos.y; p.pos.z = pos.z; p.yaw = yaw; p.pitch = pitch; p.crouch = crouch ? 1 : 0;
  }
  sendInput() {
    const p = this.players.get(this.me);
    if (!p || this.isHost) return;
    this.net.send('p0', { t: 'INPUT', q: ++p.inSeq, p: [r3(p.pos.x), r3(p.pos.y), r3(p.pos.z)], y: r3(p.yaw), a: r3(p.pitch), c: p.crouch });
  }
  onInput(m, from) {
    if (!this.isHost) return;
    const p = this.players.get(from);
    if (!p || !Array.isArray(m.p) || !m.p.every(Number.isFinite)) return;
    const t = now(), dt = Math.max(0.01, Math.min(1, (t - (p.lastIn || t - 33)) / 1000));
    p.lastIn = t;
    const [x, y, z] = m.p;
    const dh = Math.hypot(x - p.pos.x, z - p.pos.z);
    // design 16.4: speed check with tolerance, and a hard limit on jumps; a correction moves the client back
    if (this.state === 'SHOP' && (dh > LIMITS.jump || dh > LIMITS.maxSpeed * dt + 0.5)) {
      this.net.send(from, { t: 'FIX', p: [p.pos.x, p.pos.y, p.pos.z] });
      return;
    }
    p.pos.x = x; p.pos.y = y; p.pos.z = z; p.yaw = +m.y || 0; p.pitch = +m.a || 0; p.crouch = m.c ? 1 : 0;
  }
  // host: called every frame; sends snapshots and the periodic full state
  hostTick(dt, movingObjects = []) {
    if (!this.isHost || this.net.role === 'solo') return;
    this.snapT += dt; this.fullT += dt;
    if (this.snapT >= 1 / RATES.snap) {
      this.snapT = 0; this.tick++;
      const pl = [...this.players.values()].map(p => [p.pid, r3(p.pos.x), r3(p.pos.y), r3(p.pos.z), r3(p.yaw), r3(p.pitch), p.crouch]);
      const ob = movingObjects.map(o => [o.o, r3(o.x), r3(o.y), r3(o.z), r3(o.q[0]), r3(o.q[1]), r3(o.q[2]), r3(o.q[3]), o.moving ? 1 : 0]);
      this.net.broadcast({ t: 'SNAP', k: this.tick, pl, ob });
    }
    if (this.fullT >= RATES.fullState && this.state === 'SHOP') {
      this.fullT = 0;
      this.net.broadcast({ t: 'STATE', st: this.state, rd: this.round, sd: this.seed, w: this.wallet, c: Array.from(this.counts) });
    }
  }
  onSnap(m) {
    if (this.isHost) return;
    const at = now();
    for (const [pid, x, y, z, yaw, pitch, c] of m.pl) {
      if (pid === this.me) continue;
      let p = this.players.get(pid);
      if (!p) continue;
      p.pos.x = x; p.pos.y = y; p.pos.z = z; p.yaw = yaw; p.pitch = pitch; p.crouch = c;
      (p.snaps ||= []).push({ at, x, y, z, yaw, pitch });
      if (p.snaps.length > 8) p.snaps.shift();
    }
    for (const [o, x, y, z, qx, qy, qz, qw, mv] of m.ob) {
      const ob = this.objects.get(o);
      if (!ob) continue;
      ob.x = x; ob.y = y; ob.z = z; ob.q = [qx, qy, qz, qw]; ob.moving = !!mv;
      (ob.snaps ||= []).push({ at, x, y, z, q: ob.q });
      if (ob.snaps.length > 8) ob.snaps.shift();
      this.call('objPose', ob);
    }
  }
}
const r3 = v => Math.round(v * 1000) / 1000;
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
