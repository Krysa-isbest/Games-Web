// Shared game state and the host's rules (design 7.7, 7.8, 16). No three.js here: the offline network check runs a
// host and clients of this class in one process over fake links.
//
// transport: { role: 'host'|'guest'|'solo', id, send(to, msg), broadcast(msg), on(type, fn) }
// hooks (all optional): layout(L), stock(slot, count), inv(pid), objAdd(o, vel), objDel(o), objPose(o),
//   store(), wallet(), out(), work() = the bins or the machines changed, made(m) = a machine is done, money(m) = somebody paid or sold,
//   dmg(m) = the practice target or a zombie z was hit {p, i (-1 = a fist), n = damage, hd = head, th = thrown, z}, react(o, dir),
//   objStop(o) = a thrown thing hit a zombie, raid(type, m) = something of the raid happened (raidMsg below), act(pid, kind, hand, at, item), got(pid, instance), place(v), result(kind, ok, why, req), players(), state(), toast(key), spawn(pos, yaw), fix(pos), left(pid), hostLeft()
// wr on a floor item or a carried instance: hits it has taken off its durability so far (6.4)
// st on the same: 0 or missing = as new, 1 = after its reaction (popped, design 27.2), 2 = taken out of its packaging (30.4)
// pr on the same: what it costs at the till, 0 or missing = paid for (carry.js)
// state: MENU | LOBBY | SHOP | LOADOUT (the entrance hall, design 30) | RAID (the street, design 31; raid.js thinks for the host)
// | TRANSITION (the picture is dark, a receipt is shown): SHOP -> TRANSITION -> LOADOUT -> TRANSITION -> RAID -> TRANSITION
// (the results, until everybody pressed CONTINUE) -> the next SHOP
import { generate, layoutDigest } from '../gen/generate.js';
import { vestibule } from '../gen/vestibule.js';
import { street } from '../gen/street.js';
import { ITEMS, ITEM } from '../data/items.js';
import { reactOf, massOf } from '../data/models.js';
import { swingTime, swingReach } from '../data/grips.js';
import { HP, HEAL, RAID, crawls } from '../data/zombies.js';
import { VERSION, DATA_VERSION, LIMITS, RATES, START_WALLET, STORE, LEAVE, RIP } from '../config.js';
import { newSeed } from '../core/rng.js';
import { emptyPack, freeSlot, findInst, removeInst, moveItem, sortPack, swapHands, cartOf, costOf, ruined, sellPrice, carried, maxKgOf } from './carry.js';
import { MATS, BIN, emptyBins, yieldOf, packagingOf, deconTime, RECIPES, UP_MAX, hasAll } from './craft.js';
import { throwSpeed, packed, hitDamage, throwDamage, sharp, lastsOf } from './weapons.js';
import { Raid, MODE, newStat } from './raid.js';

const REQS = ['GRAB', 'PUT', 'DROP', 'PICK', 'GIVE', 'MOVE', 'SWAP', 'SORT', 'PAY', 'SELL', 'STOW', 'TAKE', 'DECON', 'CRAFT', 'READY', 'UNPACK', 'HIT', 'HEAL', 'LOOTUP'];
const RAIDMSG = ['WAVE', 'ZADD', 'ZDIE', 'ZACT', 'LIMB', 'HP', 'PDIE', 'LOOT', 'LOOTGOT', 'BROKE', 'HEALED'];       // the raid, host to everybody
// movements the others see (design 27.0h), and the shortest time between two of the same one, ms
const ACTS = { swing: 250, grab: 120, put: 120, throw: 150, give: 200, unpack: 200, point: 450, wave: 450, thumb: 450 };
export const BLOCKING = 1, LOOKING = 2;                  // p.fl: what a player holds on with a key
// moves inside your own hands and backpack: the same rules on every machine, so a joined player sees them at once.
// (the place is called dst: net.js writes the receiver of every message into its "to")
const OWN = { MOVE: (p, m) => moveItem(p, m.u, m.dst, m.k), SWAP: swapHands, SORT: sortPack };
const TIER_OF = { small: 'small', medium: 'medium', large: 'large' };

// one thing in a message: [number, item, st, price, wear], short when there is nothing to say
const enc = x => (!x ? 0 : x.wr ? [x.u, x.i, x.st || 0, x.pr || 0, x.wr] : x.pr ? [x.u, x.i, x.st || 0, x.pr] : x.st ? [x.u, x.i, x.st] : [x.u, x.i]);
const dec = e => (e ? { u: e[0], i: e[1], st: e[2] || 0, pr: e[3] || 0, wr: e[4] || 0 } : null);

export { throwSpeed };

export class Session {
  constructor(transport, hooks = {}) {
    this.net = transport;
    this.h = hooks;
    this.state = 'MENU';
    this.round = 0; this.seed = 0; this.tier = null; this.L = null; this.counts = null;
    this.wallet = START_WALLET;
    this.store = new Array(STORE.places).fill(null);      // the team's things in the backroom cabinets (design 9.0), kept from shop to shop
    this.bins = emptyBins();            // the team's materials (design 29): material -> number, kept from shop to shop
    // what the machines do right now. decon: {p, i, st, t, d}, bench: {p, r = recipe number, t, d}; t of d seconds are done
    this.jobs = { decon: null, bench: null };
    this.ups = new Map();               // host: name -> upgrades of somebody who left, for when they come back
    this.log = { paid: 0, sold: 0 };    // this round's money, for the receipt at the door
    this.sum = null; this.leaveT = 0;   // TRANSITION: that receipt, and the seconds so far
    this.spots = { till: null, cabs: [], door: null, decon: null, bench: null };
    this.place = 'store';               // 'store': no bare fists at all | 'arena': you punch and block with them
    this.players = new Map();          // pid -> player
    this.objects = new Map();          // oid -> floor item {o, i, st, x, y, z, q:[x,y,z,w], moving}
    this.me = transport.id || 'p0';
    this.name = '';
    this.zombies = new Map();          // number -> {z0: number, k: kind, j: job, x, z, a: yaw, m: what it does, limbs: [right arm, left arm, right leg, left leg] 0 whole 1 bad 2 gone, dead}; the host's ones also hp, max and ai
    this.loot = new Map();             // number -> {l, m: 'coin' or a material, n, x, z}: coins and materials lying on the street
    this.raid = null;                  // {n: wave, ph: 'wave' | 'rest' | 'loot', left: zombies, end: when the rest or the loot time is over}
    this.fight = null;                 // host: the raid that runs (raid.js)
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
    T.on('ACT', (m, from) => this.onAct(m, from));
    // ph: which of the two dark moments of a round it answers
    T.on('TRANSITION_ACK', (m, from) => { const p = this.players.get(from); if (p && this.isHost && m.rd === this.round && m.ph === this.sum?.ph) p.ack = true; });
    for (const t of REQS) T.on(t, (m, from) => this.hostRequest(t, m, from));
    // client side
    T.on('WELCOME', m => this.onWelcome(m));
    T.on('REJECT', m => this.call('toast', m.why));
    T.on('LOBBY', m => this.onLobby(m));
    T.on('ROUND_START', m => this.onRoundStart(m));
    T.on('LOADOUT', m => this.onLoadout(m));
    T.on('RAID', m => this.onRaid(m));
    for (const t of RAIDMSG) T.on(t, m => { if (!this.isHost) this.raidMsg(t, m); });
    T.on('DMG', m => { if (!this.isHost) this.call('dmg', m); });
    T.on('STOCK', m => this.onStock(m));
    T.on('STATE', m => this.onState(m));
    T.on('INV', m => this.onInv(m));
    T.on('OBJ', m => this.onObj(m));
    T.on('OBJ_DEL', m => this.onObjDel(m));
    T.on('REACT', m => this.onReact(m));
    T.on('SNAP', m => this.onSnap(m));
    T.on('RES', m => this.onResult(m));
    T.on('PLACE', m => { if (!this.isHost) this.setPlace(m.v); });
    T.on('GOT', m => this.call('got', m.p, { i: m.i, st: m.st || 0 }));
    T.on('STORE', m => { if (this.isHost) return; this.store = m.l.map(dec); this.wallet = m.w; this.call('store'); this.call('wallet'); });
    T.on('WORK', m => { if (!this.isHost) this.setWork(m); });
    T.on('MADE', m => { if (!this.isHost) this.call('made', m); });
    T.on('MONEY', m => { if (!this.isHost) this.call('money', m); });
    T.on('OUT', m => { if (this.isHost) return; for (const p of this.players.values()) p.out = m.l.includes(p.pid); this.call('out'); });
    T.on('TRANSITION', m => this.onTransition(m));
    T.on('FIX', m => this.call('fix', m.p));
    T.on('LEFT', m => { this.players.delete(m.p); this.call('left', m.p); this.call('players'); });
    T.on('FULL', () => this.call('toast', 'net.full'));
  }
  get isHost() { return this.net.role !== 'guest'; }
  get active() { return this.state === 'SHOP' || this.state === 'LOADOUT' || this.state === 'RAID'; }       // you can walk around and do things
  now() { return now(); }
  call(k, ...a) { const f = this.h[k]; if (f) try { return f(...a); } catch (e) { console.error('[session] hook ' + k, e); } }

  // ---------- players and inventory ----------
  newPlayer(pid, name) {
    return { pid, name: String(name || pid).slice(0, 16), ready: false, out: false, ack: true, pos: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, crouch: 0, fl: 0,
      hands: [null, null], pack: emptyPack(), up: { slots: 0, kg: 0 }, lastIn: 0, inSeq: 0, hp: HP, dead: false, stat: null };
  }
  weight(p) {
    let w = 0; const seen = new Set();
    for (const x of [...p.hands, ...p.pack]) if (x && !seen.has(x.u)) { seen.add(x.u); w += massOf(ITEMS[x.i], x.st); }
    return w;
  }
  findInst(p, u) { return findInst(p, u); }
  removeInst(p, u) { return removeInst(p, u); }
  // where a new item would go: main hand, off hand, then the backpack (design 4)
  placeFor(p, it) {
    if (it.twoHanded) {
      if (!p.hands[0] && !p.hands[1]) return 'both';
    } else {
      if (!p.hands[0]) return 'main';
      if (!p.hands[1]) return 'off';
    }
    if (freeSlot(p) >= 0) return 'pack';
    return null;
  }
  put(p, inst, where) {
    if (where === 'both') { p.hands[0] = inst; p.hands[1] = inst; }
    else if (where === 'main') p.hands[0] = inst;
    else if (where === 'off') p.hands[1] = inst;
    else p.pack[freeSlot(p)] = inst;
  }
  invMsg(p) {
    return { t: 'INV', p: p.pid, h: [enc(p.hands[0]), enc(p.hands[1])], k: emptyPack(p).map((_, k) => enc(p.pack[k])), b: [p.up.slots, p.up.kg] };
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
    this.finishJobs();
    this.round++;
    this.seed = seed >>> 0;
    this.tier = TIER_OF[this.sizePick] || null;
    this.buildRound();
    this.state = 'SHOP';
    this.net.broadcast({ t: 'ROUND_START', rd: this.round, sd: this.seed, tier: this.tier, dg: this.digest });
    this.enter();
  }
  // between the shop and the street: the entrance hall
  startLoadout() {
    if (!this.isHost) return;
    this.finishJobs();
    this.buildHall();
    this.state = 'LOADOUT';
    this.net.broadcast({ t: 'LOADOUT', rd: this.round });
    this.enter();
  }
  // out into the street
  startRaid() {
    if (!this.isHost) return;
    this.buildStreet();
    for (const p of this.players.values()) p.stat = newStat();
    this.state = 'RAID';
    this.net.broadcast({ t: 'RAID', rd: this.round });
    this.fight = new Raid(this);
    this.enter();
    this.fight.start();
  }
  enter() {
    let k = 0;
    for (const p of this.players.values()) {
      this.spawnPlayer(p, k++);
      if (carried(p).length) this.net.broadcast(this.invMsg(p));       // paid things you carried come along
    }
    this.call('state');
  }
  buildRound() {
    this.setPlace('store', false);
    this.L = generate(this.seed, this.tier ? { tier: this.tier } : {});
    this.digest = layoutDigest(this.L);
    this.counts = Uint8Array.from(this.L.slots.map(s => s.count));
    this.leaveOld();
    this.log = { paid: 0, sold: 0 };
    const at = f => (f ? { x: f.cx, z: f.cz } : null), one = kind => at(this.L.fixtures.find(f => f.kind === kind));
    this.spots = { till: one('till'), cabs: this.L.fixtures.filter(f => f.kind === 'cabinet').map(at), door: this.L.spawn.door, decon: one('decon'), bench: one('workbench') };
    this.call('layout', this.L);
  }
  buildHall() {                 // always the same room: nothing to compare between the machines
    this.setPlace('store', false);
    this.L = vestibule();
    this.digest = ''; this.counts = new Uint8Array(0);
    this.leaveOld();
    this.spots = { till: null, cabs: this.L.wall, door: this.L.spawn.door, decon: null, bench: null };
    this.call('layout', this.L);
  }
  buildStreet() {               // always the same too. Out here bare fists count
    this.setPlace('arena', false);
    this.L = street();
    this.digest = ''; this.counts = new Uint8Array(0);
    this.leaveOld();
    this.spots = { till: null, cabs: [], door: null, decon: null, bench: null };
    this.raid = { n: 1, ph: 'wave', left: 0, end: 0 };
    this.call('layout', this.L);
  }
  // what is not paid for stays behind in the old place, the team's own things come along
  leaveOld() {
    this.objects.clear(); this.zombies.clear(); this.loot.clear();
    this.raid = null; this.fight = null;
    for (const p of this.players.values()) { p.hp = HP; p.dead = false; p.hurtAt = -1e9; p.regenT = 0; p.snaps = null; }
    this.pending.clear(); this.pendingGrab.clear();
    const keep = x => (x && !x.pr ? x : null);
    for (const p of this.players.values()) { p.hands = p.hands.map(keep); p.pack = emptyPack(p).map((_, k) => keep(p.pack[k])); p.out = false; }
  }
  // the shop or the arena (the raid); the host decides
  setPlace(v, tell = true) {
    this.place = v === 'arena' ? 'arena' : 'store';
    if (tell && this.isHost) this.net.broadcast({ t: 'PLACE', v: this.place });
    this.call('place', this.place);
  }
  spawnPlayer(p, k) {
    const sp = this.L.spawn[k % this.L.spawn.length];
    p.pos = { x: sp.x, y: 0, z: sp.z };
    // face into the shop, toward the middle of the floor (a three.js camera looks along -z at yaw 0)
    p.yaw = Math.atan2(-(this.L.w / 2 - sp.x), -(this.L.h / 2 - sp.z));
    if (p.pid === this.me) this.call('spawn', p.pos, p.yaw);
  }

  onHello(m, from) {
    if (!this.isHost) return;
    if (m.v !== VERSION || m.dv !== DATA_VERSION) { this.net.send(from, { t: 'REJECT', why: 'net.version' }); return; }
    const p = this.newPlayer(from, m.name);
    if (this.ups.has(p.name)) { p.up = this.ups.get(p.name); this.ups.delete(p.name); }       // back again: the bigger backpack too
    p.pack = emptyPack(p);
    this.players.set(from, p);
    if (this.active) this.spawnPlayer(p, this.players.size - 1);
    if (this.state === 'RAID') { p.hp = 0; p.dead = true; }                  // too late for this one: they watch until the next shop (16.6)
    this.net.send(from, this.welcomeMsg(from));
    for (const q of this.players.values()) if (q.pid !== from) this.net.send(from, this.invMsg(q));
    this.sendLobby();
    this.net.broadcast(this.invMsg(p));
  }
  welcomeMsg(pid) {
    return {
      t: 'WELCOME', pid, st: this.state, rd: this.round, sd: this.seed, tier: this.tier, dg: this.digest, w: this.wallet,
      c: this.counts ? Array.from(this.counts) : null, size: this.sizePick, pla: this.place, so: this.store.map(enc), wk: this.workMsg(),
      pl: [...this.players.values()].map(p => [p.pid, p.name, p.ready ? 1 : 0, p.pos.x, p.pos.y, p.pos.z, p.yaw, p.out ? 1 : 0, p.hp, p.dead ? 1 : 0]),
      ob: [...this.objects.values()].map(o => [o.o, o.i, o.x, o.y, o.z, ...o.q, o.st || 0, o.pr || 0, o.wr || 0]),
      ra: this.state === 'RAID' ? { n: this.raid.n, ph: this.raid.ph, left: this.raid.left, s: Math.max(0, (this.raid.end - now()) / 1000),
        z: [...this.zombies.values()].map(z => [z.z0, z.k, z.j, r3(z.x), r3(z.z), r3(z.a), z.dead ? 1 : 0, z.limbs]), l: [...this.loot.values()].map(l => [l.l, l.m, l.n, l.x, l.z]) } : 0,
    };
  }
  playerLeft(pid) {           // host: a client's link closed
    const p = this.players.get(pid);
    if (!p) return;
    // carried items fall where the player stood (design 16.6)
    if (this.active) {
      const seen = new Set();
      for (const x of [...p.hands, ...p.pack]) if (x && !seen.has(x.u)) {
        seen.add(x.u);
        this.addObject(x.i, p.pos.x + (Math.random() - 0.5) * 0.4, (p.pos.y || 0) + 1.0, p.pos.z + (Math.random() - 0.5) * 0.4, [0, 0, 0], [0, 0, 0, 1], x.st, x.pr, x.wr);
      }
    }
    if (p.up.slots || p.up.kg) this.ups.set(p.name, p.up);
    this.players.delete(pid);
    this.net.broadcast({ t: 'LEFT', p: pid });
    this.call('left', pid);
    this.sendLobby();
    if (this.active && [...this.players.values()].some(p => p.out)) this.sendOut();       // the others may have waited only for this one
  }

  // ---------- client: joining ----------
  join(name) { this.name = name; this.net.send('p0', { t: 'HELLO', name, v: VERSION, dv: DATA_VERSION }); }
  onWelcome(m) {
    this.me = m.pid; this.net.id = m.pid;
    this.state = m.st; this.round = m.rd; this.seed = m.sd; this.tier = m.tier; this.wallet = m.w; this.sizePick = m.size;
    this.store = (m.so || []).map(dec);
    if (m.wk) this.setWork(m.wk);
    this.players.clear();
    for (const [pid, name, ready, x, y, z, yaw] of m.pl) { const p = this.newPlayer(pid, name); p.ready = !!ready; p.pos = { x, y, z }; p.yaw = yaw; this.players.set(pid, p); }
    if (this.active) {
      if (m.st === 'SHOP') this.buildRound(); else if (m.st === 'RAID') this.buildStreet(); else this.buildHall();
      this.setPlace(m.pla);
      if (m.dg && m.dg !== this.digest) { this.call('toast', 'net.layoutMismatch'); console.warn('[session] layout digest differs', m.dg, this.digest); }
      for (const r of m.pl) { const p = this.players.get(r[0]); p.out = !!r[7]; p.hp = r[8]; p.dead = !!r[9]; }
      this.call('out');
      this.counts = Uint8Array.from(m.c);
      for (let s = 0; s < this.counts.length; s++) this.call('stock', s, this.counts[s]);
      for (const [o, i, x, y, z, qx, qy, qz, qw, st, pr, wr] of m.ob) { const ob = { o, i, st: st || 0, pr: pr || 0, wr: wr || 0, x, y, z, q: [qx, qy, qz, qw], moving: false }; this.objects.set(o, ob); this.call('objAdd', ob, null); }
      if (m.ra) {
        for (const [z, k, j, x, y, a, dead, li] of m.ra.z) { this.raidMsg('ZADD', { z, k, j, x, y, a, li }); if (dead) this.raidMsg('ZDIE', { z, x, y, a, d: [0, 0], old: 1 }); }
        for (const [l, q, n, x, y] of m.ra.l) this.raidMsg('LOOT', { l, m: q, n, x, y });
        this.raidMsg('WAVE', { n: m.ra.n, ph: m.ra.ph, left: m.ra.left, s: m.ra.s, bonus: 0 });
      }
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
    this.enterMe();
  }
  onLoadout(m) {
    if (this.isHost) return;
    this.round = m.rd;
    this.buildHall();
    this.state = 'LOADOUT';
    this.enterMe();
  }
  onRaid(m) {
    if (this.isHost) return;
    this.round = m.rd;
    this.buildStreet();
    this.state = 'RAID';
    this.enterMe();
  }
  enterMe() {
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
    if (this.wallet !== m.w) { this.wallet = m.w; this.call('wallet'); }
    if (m.wk) this.setWork(m.wk);
    if (m.rd !== this.round || m.sd !== this.seed) return;          // a round change is on its way
    if (m.c && this.counts && m.c.length === this.counts.length) {
      for (let s = 0; s < m.c.length; s++) if (this.counts[s] !== m.c[s]) { this.counts[s] = m.c[s]; this.call('stock', s, this.shownCount(s)); }
    }
  }
  onInv(m) {
    let p = this.players.get(m.p);
    if (!p) { p = this.newPlayer(m.p, m.p); this.players.set(m.p, p); }
    p.hands = [dec(m.h[0]), dec(m.h[1])];
    if (p.hands[0] && p.hands[1] && p.hands[0].u === p.hands[1].u) p.hands[1] = p.hands[0];
    if (m.b) p.up = { slots: m.b[0], kg: m.b[1] };
    p.pack = m.k.map(dec);
    // this answer may be older than moves still on their way to the host: keep showing those
    if (m.p === this.me) for (const r of this.pending.values()) if (r.t === 'MOVE' || r.t === 'SORT') OWN[r.t](p, r.m);
    this.call('inv', m.p);
  }

  // ---------- floor items ----------
  addObject(i, x, y, z, vel, q = [0, 0, 0, 1], st = 0, pr = 0, wr = 0) {
    const ob = { o: this.oid++, i, st: st || 0, pr: pr || 0, wr: wr || 0, x, y, z, q, moving: true };
    this.objects.set(ob.o, ob);
    this.net.broadcast({ t: 'OBJ', o: ob.o, i, st: ob.st, pr: ob.pr, wr: ob.wr, p: [x, y, z], q, v: vel });
    this.call('objAdd', ob, vel);
    return ob;
  }
  onObj(m) {
    if (this.isHost) return;
    const ob = { o: m.o, i: m.i, st: m.st || 0, pr: m.pr || 0, wr: m.wr || 0, x: m.p[0], y: m.p[1], z: m.p[2], q: m.q, moving: true };
    this.objects.set(m.o, ob);
    this.call('objAdd', ob, m.v);
  }
  onObjDel(m) {
    if (this.isHost) return;
    const ob = this.objects.get(m.o);
    if (ob) { this.objects.delete(m.o); this.call('objDel', ob); }
  }

  dropObject(ob) { this.objects.delete(ob.o); this.net.broadcast({ t: 'OBJ_DEL', o: ob.o }); this.call('objDel', ob); }

  // host: an item hit something this hard (m/s). dir = where the hit pushed it (away from the wall), for the effect.
  // In the entrance hall a throw at the target counts once. There and on the street a hard hit tears the packaging off (not in the shop)
  // flew = how fast it came: a spinning thing only grazes the target and loses little speed, its damage is still that of the throw (as on a zombie)
  itemHit(oid, speed, dir = [0, 1, 0], flew = speed) {
    const ob = this.objects.get(oid);
    if (!this.isHost || !ob) return false;
    const r = reactOf(ITEMS[ob.i]), hall = this.state === 'LOADOUT', out = this.state === 'RAID', spot = hall && !ob.scored && Math.abs(dir[1]) < 0.7 ? this.onTarget(ob) : null;
    if (spot) { ob.scored = true; this.tellHit(ob.by, ob, throwDamage(ob, flew, spot.head), spot.head, true); }
    const st = r && ob.st !== 1 && speed >= r.speed ? 1 : (hall || out) && packed(ob) && speed >= RIP.speed ? 2 : 0;
    if (out && this.fight) this.fight.landed(ob, st === 1 && r.kind === 'glass');           // the zombies hear it
    if (!st) return false;
    this.react(ob, st);
    this.net.broadcast({ t: 'REACT', o: oid, st, n: dir.map(r3) });
    this.call('react', ob, dir);
    return true;
  }
  // it is open or broken (1) or without its packaging (2) from now on; what broke for good is free (no penalty: the user's rule)
  react(ob, st = 1) { ob.st = st; if (ruined(ob.i, st)) ob.pr = 0; }
  onReact(m) {
    const ob = this.objects.get(m.o);
    if (this.isHost || !ob || ob.st === 1) return;
    this.react(ob, m.st || 1);
    this.call('react', ob, m.n);
  }
  // does this flying thing touch the practice target? {head} or null
  onTarget(ob) {
    const T = this.L?.target;
    if (!T) return null;
    const away = b => Math.hypot(Math.max(b[0] - ob.x, 0, ob.x - b[3]), Math.max(b[1] - ob.y, 0, ob.y - b[4]), Math.max(b[2] - ob.z, 0, ob.z - b[5]));
    const head = away(T.head), body = away(T.body);
    return Math.min(head, body) <= Math.min(0.4, ITEMS[ob.i].len / 2) + 0.12 ? { head: head < body } : null;
  }
  // the target, or zombie z, was hit: pid's thing x, n = damage
  // more, for a zombie: b part 0-5, d [x, z] direction, r 1 = it stumbles, 2 = it falls
  tellHit(pid, x, n, head, thrown, z = 0, more = {}) {
    const m = { p: pid || this.me, i: x.i, n, hd: head ? 1 : 0, th: thrown ? 1 : 0, z, ...more };
    this.net.broadcast({ t: 'DMG', ...m }); this.call('dmg', m);
  }

  // something your arms do: everyone else sees it. Only shown, it changes nothing (a swing hits nobody yet).
  // k = kind, h = which hand, at = the place you point at [x, y, z], i = the item there (-1 = none)
  act(k, h = 0, at = null, i = -1) {
    if (!this.active || !ACTS[k] || this.players.get(this.me)?.dead) return;
    const m = { t: 'ACT', k, h: h ? 1 : 0 };
    if (at) { m.at = at.map(r3); m.i = i; }
    if (this.isHost) { m.p = this.me; this.net.broadcast(m); } else this.net.send('p0', m);
    if (at) this.call('act', this.me, k, m.h, m.at, i);
  }
  onAct(m, from) {
    const pid = this.isHost ? from : m.p, p = this.players.get(pid), t = now(), gap = typeof m.k === 'string' && Object.hasOwn(ACTS, m.k) ? ACTS[m.k] : 0;
    if (!p || pid === this.me || !gap || !this.active || p.dead) return;
    let at = Array.isArray(m.at) && m.at.length === 3 && m.at.every(Number.isFinite) ? m.at : null; const i = Number.isInteger(m.i) && ITEMS[m.i] ? m.i : -1;
    if (this.isHost) {
      const last = (p.actAt ||= {});
      if (t - (last[m.k] || -1e9) < gap || (m.k === 'swing' && !this.fists() && !p.hands[0] && !p.hands[1])) return;
      if (at && Math.hypot(at[0] - p.pos.x, at[2] - p.pos.z) > 14) at = null;
      last[m.k] = t;
    }
    this.showAct(p, m.k, m.h ? 1 : 0, at, i);
  }
  fists() { return this.place === 'arena'; }
  // the arms of player p move; the host tells the others
  showAct(p, k, h = 0, at = null, i = -1) {
    if (p.pid !== this.me) {
      if (k === 'swing') { p.swingAt = now(); p.swingH = h; } else p.act = { k, h, t: now() };
      this.call('act', p.pid, k, h, at, i);
    }
    if (this.isHost) { const m = { t: 'ACT', p: p.pid, k, h }; if (at) { m.at = at; m.i = i; } this.net.broadcast(m); }
  }

  // ---------- requests (design 7.7: client asks, host decides, exactly one answer per reqId) ----------
  request(t, m = {}) {
    if (!this.active) return 0;
    const r = ++this.reqN;
    m.t = t; m.r = r;
    this.pending.set(r, { t, m, at: now() });
    if (t === 'GRAB') { this.pendingGrab.set(m.s, (this.pendingGrab.get(m.s) || 0) + 1); this.call('stock', m.s, this.shownCount(m.s)); }
    if (this.isHost) this.hostRequest(t, m, this.me);
    else {
      const me = this.players.get(this.me);
      if (OWN[t] && me && OWN[t](me, m).ok) this.call('inv', this.me);
      this.net.send('p0', m);
    }
    return r;
  }
  hostRequest(t, m, from) {
    if (!this.isHost) return;
    const res = this.decide(t, m, from);
    const out = { t: 'RES', r: m.r, k: t, ok: res.ok ? 1 : 0, why: res.why || '', s: m.s, u: res.u, n: res.n };
    if (from === this.me) this.onResult(out); else this.net.send(from, out);
  }
  decide(t, m, from) {
    const p = this.players.get(from);
    if (!p || !this.active || !this.L || p.dead) return { ok: false, why: 'deny.state' };
    const near = (x, z, max) => Math.hypot(p.pos.x - x, p.pos.z - z) <= max;
    if (t === 'GRAB') {
      const s = this.L.slots[m.s];
      if (!s) return { ok: false, why: 'deny.bad' };
      if (this.counts[m.s] <= 0) return { ok: false, why: 'deny.out' };
      const it = ITEMS[s.it];
      if (!it.pickable) return { ok: false, why: 'deny.heavy' };
      if (!near(s.x, s.z, LIMITS.grabDist)) return { ok: false, why: 'deny.far' };
      if (this.weight(p) + it.mass > maxKgOf(p)) return { ok: false, why: 'deny.weight', n: maxKgOf(p) };
      const where = this.placeFor(p, it);
      if (!where) return { ok: false, why: 'deny.full' };
      this.counts[m.s]--;
      const inst = { u: this.uid++, i: it.idx, st: 0, pr: s.price };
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
      if (!f.inst.pr) return { ok: false, why: 'deny.owned' };            // no refunds (8)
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
      this.addObject(it.idx, x, y, z, v, Array.isArray(m.q) ? m.q : [0, 0, 0, 1], f.inst.st, f.inst.pr, f.inst.wr).by = p.pid;
      this.sendInv(p);
      return { ok: true };
    }
    if (t === 'PICK') {
      const ob = this.objects.get(m.o);
      if (!ob) return { ok: false, why: 'deny.gone' };
      const it = ITEMS[ob.i];
      if (!it.pickable) return { ok: false, why: 'deny.heavy' };
      if (!near(ob.x, ob.z, LIMITS.grabDist)) return { ok: false, why: 'deny.far' };
      if (this.weight(p) + massOf(it, ob.st) > maxKgOf(p)) return { ok: false, why: 'deny.weight', n: maxKgOf(p) };
      const where = this.placeFor(p, it);
      if (!where) return { ok: false, why: 'deny.full' };
      this.dropObject(ob);
      const inst = { u: this.uid++, i: it.idx, st: ob.st, pr: ob.pr || 0, wr: ob.wr || 0 };
      this.put(p, inst, where);
      this.sendInv(p);
      return { ok: true, u: inst.u };
    }
    if (t === 'GIVE') {           // {w: who gets it, u}
      const q = this.players.get(m.w), f = this.findInst(p, m.u);
      if (!q || q === p || q.dead || !f || f.where !== 'h') return { ok: false, why: 'deny.bad' };
      if (!near(q.pos.x, q.pos.z, LIMITS.giveDist)) return { ok: false, why: 'deny.far' };
      const it = ITEMS[f.inst.i], where = this.placeFor(q, it);
      if (this.weight(q) + massOf(it, f.inst.st) > maxKgOf(q)) return { ok: false, why: 'deny.theirWeight' };
      if (!where) return { ok: false, why: 'deny.theirFull' };
      this.removeInst(p, m.u);
      this.put(q, f.inst, where);
      this.sendInv(p); this.sendInv(q);
      this.showAct(p, 'give', f.k); this.showAct(q, 'grab', where === 'off' ? 1 : 0);
      const got = { t: 'GOT', p: p.pid, i: f.inst.i, st: f.inst.st || 0 };
      if (q.pid === this.me) this.call('got', p.pid, f.inst); else this.net.send(q.pid, got);
      return { ok: true };
    }
    if (t === 'PAY') {            // everything unpaid that this player carries, at once; it goes into the storage (10.1)
      const cart = cartOf(p), n = costOf(cart), till = this.spots.till;
      if (!till || !near(till.x, till.z, LIMITS.grabDist)) return { ok: false, why: 'deny.far' };
      if (!cart.length) return { ok: false, why: 'deny.noCart' };
      if (n > this.wallet) return { ok: false, why: 'deny.money', n: n - this.wallet };
      if (this.room() < cart.length) return { ok: false, why: 'deny.storeFull' };
      for (const x of cart) { this.removeInst(p, x.u); this.store[this.store.indexOf(null)] = { u: x.u, i: x.i, st: x.st || 0, pr: 0 }; }
      this.wallet -= n; this.log.paid += n;
      this.sendInv(p); this.sendStore();
      this.tellMoney({ k: 'paid', p: p.pid, n, c: cart.length });
      return { ok: true, n };
    }
    if (t === 'SELL' || t === 'TAKE') {           // {k: place in the storage, u}
      const x = this.store[m.k], sell = t === 'SELL', till = this.spots.till;
      if (sell ? !till || !near(till.x, till.z, LIMITS.grabDist) : !this.nearCabinet(near)) return { ok: false, why: 'deny.far' };
      if (!x || x.u !== m.u) return { ok: false, why: 'deny.gone' };
      const it = ITEMS[x.i];
      if (sell) {
        const n = sellPrice(x);
        if (!n) return { ok: false, why: 'deny.noSell' };
        this.store[m.k] = null; this.wallet += n; this.log.sold += n;
        this.sendStore();
        this.tellMoney({ k: 'sold', p: p.pid, n, i: x.i });
        return { ok: true, n };
      }
      if (this.weight(p) + massOf(it, x.st) > maxKgOf(p)) return { ok: false, why: 'deny.weight', n: maxKgOf(p) };
      const where = this.placeFor(p, it);
      if (!where) return { ok: false, why: 'deny.full' };
      this.store[m.k] = null;
      this.put(p, x, where);
      this.sendInv(p); this.sendStore();
      return { ok: true, u: x.u };
    }
    if (t === 'STOW') {           // {u, k}: something of the team's goes back into the cabinet, to place k if that is free (the wall board)
      const f = this.findInst(p, m.u), k = this.store[m.k] === null ? m.k : this.store.indexOf(null);
      if (!f) return { ok: false, why: 'deny.bad' };
      if (!this.nearCabinet(near)) return { ok: false, why: 'deny.far' };
      if (f.inst.pr) return { ok: false, why: 'deny.notPaid' };
      if (this.room() < 1) return { ok: false, why: 'deny.storeFull' };
      this.removeInst(p, m.u);
      this.store[k] = f.inst;
      this.sendInv(p); this.sendStore();
      return { ok: true };
    }
    if (t === 'DECON') {          // {u}: from your hands or backpack, or {k, u}: place in the storage. It starts at once and cannot be stopped (9.1)
      const at = this.spots.decon, own = Number.isInteger(m.k) ? null : this.findInst(p, m.u), x = own ? own.inst : this.store[m.k];
      if (!at || !near(at.x, at.z, LIMITS.grabDist)) return { ok: false, why: 'deny.far' };
      if (this.jobs.decon) return { ok: false, why: 'deny.busy' };
      if (!x || x.u !== m.u) return { ok: false, why: 'deny.gone' };
      if (x.pr) return { ok: false, why: 'deny.notPaid' };
      const out = Object.keys(yieldOf(x));
      if (!out.length) return { ok: false, why: 'deny.noParts' };
      if (out.every(q => this.bins[q] >= BIN)) return { ok: false, why: 'deny.binsFull' };
      if (own) { this.removeInst(p, m.u); this.sendInv(p); } else { this.store[m.k] = null; this.sendStore(); }
      this.jobs.decon = { p: p.pid, i: x.i, st: x.st || 0, t: 0, d: deconTime(massOf(ITEMS[x.i], x.st)) };
      this.sendWork();
      return { ok: true };
    }
    if (t === 'CRAFT') {          // {k: recipe number}: the bench takes the materials from the bins right away (9.0, connected storage)
      const at = this.spots.bench, r = RECIPES[m.k];
      if (!r) return { ok: false, why: 'deny.bad' };
      if (!at || !near(at.x, at.z, LIMITS.grabDist)) return { ok: false, why: 'deny.far' };
      if (this.jobs.bench) return { ok: false, why: 'deny.busy' };
      if (r.up && p.up[r.up] >= UP_MAX) return { ok: false, why: 'deny.upMax' };
      if (!hasAll(this.bins, r.need)) return { ok: false, why: 'deny.noMats' };
      if (r.item && this.room() < 1) return { ok: false, why: 'deny.storeFull' };
      if (r.mat && this.bins[r.mat] >= BIN) return { ok: false, why: 'deny.binsFull' };
      for (const [q, n] of Object.entries(r.need)) this.bins[q] -= n;
      this.jobs.bench = { p: p.pid, name: p.name, r: m.k, t: 0, d: r.time };
      this.sendWork();
      return { ok: true };
    }
    if (t === 'READY') {          // {v}: at the front door, ready to go or not after all (10.3)
      const d = this.spots.door;
      if (!d || !near(d.x, d.z, LIMITS.grabDist)) return { ok: false, why: 'deny.far' };
      p.out = !!m.v;
      this.sendOut();
      return { ok: true };
    }
    if (t === 'UNPACK') {         // {u}: out of its packaging, only in the entrance hall (27.11b); the boxes go into the bins
      const f = this.findInst(p, m.u);
      if (this.state !== 'LOADOUT') return { ok: false, why: 'deny.state' };
      if (!f || f.where !== 'h') return { ok: false, why: 'deny.bad' };
      if (!packed(f.inst)) return { ok: false, why: 'deny.notPacked' };
      f.inst.st = 2;
      for (const [q, n] of Object.entries(packagingOf(ITEMS[f.inst.i]))) this.addMat(q, n);
      this.sendInv(p); this.sendWork();
      this.showAct(p, 'unpack', f.k);
      return { ok: true, n: f.inst.i };
    }
    if (t === 'HIT' && this.fight) {          // {z, u (0 = a fist), hd: 0 body, 1 head, 2 3 arms, 4 5 legs}: a swing that met a zombie
      const z = this.zombies.get(m.z), f = m.u ? this.findInst(p, m.u) : null, x = f ? f.inst : { i: -1, st: 0 }, at = now(), it = f ? ITEMS[x.i] : null;
      if (!z || z.dead) return { ok: false };                                            // somebody else was faster
      if (f ? f.where !== 'h' : m.u || p.hands[0] || p.hands[1]) return { ok: false, why: 'deny.bad' };
      if (f && packed(x)) return { ok: false, why: 'deny.packed' };
      if (!near(z.x, z.z, swingReach(it) + (z.m === MODE.down || crawls(z) ? 2.1 : z.k === 'brute' ? 1.45 : 1.2)) || !this.fight.sees({ x: z.x, z: z.z }, p)) return { ok: false };
      if (at - (p.hitAt || -1e9) < swingTime(f ? massOf(it, x.st) : 0.1, it?.twoHanded) * (f ? 500 : 425)) return { ok: false };
      p.hitAt = at;
      const part = [1, 2, 3, 4, 5].includes(m.hd) ? m.hd : 0;
      this.fight.strike(z, f ? hitDamage(x, part === 1) : RAID.fist * (part === 1 ? 2 : 1), p, part, x, false);
      if (f && this.wearOut(x)) {
        p.stat.broken++;
        this.removeInst(p, m.u);
        this.tell('BROKE', { p: p.pid, i: x.i });
      }
      if (f && lastsOf(x)) this.sendInv(p);
      return { ok: true };
    }
    if (t === 'HEAL') {           // {u}: a bandage or a medicine from your hands, after the key was held long enough (6.6)
      const f = this.findInst(p, m.u), h = f && HEAL[ITEMS[f.inst.i].id];
      if (!this.fight || !h || f.where !== 'h') return { ok: false, why: 'deny.bad' };
      if (p.hp >= HP) return { ok: false, why: 'deny.healthy' };
      if (now() - p.hurtAt < h.time * 1000 - 200) return { ok: false, why: 'deny.hurt' };
      this.removeInst(p, m.u);
      if (p.stat) p.stat.used++;
      this.sendInv(p);
      this.tell('HEALED', { p: p.pid, i: f.inst.i });
      this.fight.setHp(p, p.hp + h.hp);
      return { ok: true };
    }
    if (t === 'LOOTUP') {         // {l}: coins go into the wallet, materials into the bins
      const l = this.loot.get(m.l);
      if (!this.fight || !l) return { ok: false, why: 'deny.gone' };
      if (!near(l.x, l.z, LIMITS.grabDist)) return { ok: false, why: 'deny.far' };
      if (l.m === 'coin') { this.wallet += l.n; if (p.stat) p.stat.coins += l.n; }
      else if (this.bins[l.m] >= BIN) return { ok: false, why: 'deny.binsFull' };
      else this.addMat(l.m, l.n);
      this.tell('LOOTGOT', { l: l.l, p: p.pid });
      if (l.m === 'coin') this.sendStore(); else this.sendWork();
      return { ok: true };
    }
    if (t === 'HIT') {            // {u, hd}: a swing at the practice target; it wears nothing out
      const f = this.findInst(p, m.u), T = this.L.target, at = now();
      if (!T || !f || f.where !== 'h') return { ok: false, why: 'deny.bad' };
      if (packed(f.inst)) return { ok: false, why: 'deny.packed' };
      const it = ITEMS[f.inst.i];
      if (!near(T.x, T.z, swingReach(it) + 0.8)) return { ok: false, why: 'deny.far' };
      if (at - (p.hitAt || -1e9) < swingTime(massOf(it, f.inst.st), it.twoHanded) * 500) return { ok: false };       // faster than anybody can swing
      p.hitAt = at;
      this.tellHit(p.pid, f.inst, hitDamage(f.inst, !!m.hd), !!m.hd, false);
      return { ok: true };
    }
    if (OWN[t]) {                 // MOVE {u, dst, k}, SWAP, SORT
      const res = OWN[t](p, m);
      // refused: whoever showed it already gets the real state back
      if (res.ok) this.sendInv(p); else if (from !== this.me) this.net.send(from, this.invMsg(p));
      return res;
    }
    return { ok: false, why: 'deny.bad' };
  }
  // one hit off a thing made for hitting. True = it broke: half of its material goes into the bins (6.4)
  wearOut(x) {
    const all = lastsOf(x);
    if (!all) return false;
    x.wr = (x.wr || 0) + 1;
    if (x.wr < all) return false;
    for (const [q, n] of Object.entries(yieldOf({ i: x.i, st: 0 }))) this.addMat(q, Math.floor(n / 2));
    this.sendWork();
    return true;
  }
  nearCabinet(near) { return this.spots.cabs.some(c => near(c.x, c.z, LIMITS.grabDist)); }
  sendStore() { this.net.broadcast({ t: 'STORE', l: this.store.map(enc), w: this.wallet }); this.call('store'); this.call('wallet'); }
  // free places in the storage. What the bench is making has its place already, so nobody can fill it meanwhile
  room() { const j = this.jobs.bench; return this.store.filter(x => !x).length - (j && RECIPES[j.r].item ? 1 : 0); }

  // ---------- the deconstructor and the workbench (design 9 and 29) ----------
  workMsg() {
    const { decon: a, bench: b } = this.jobs;
    return { t: 'WORK', b: MATS.map(q => this.bins[q]), d: a ? [a.p, a.i, a.st, r3(a.t), a.d] : 0, w: b ? [b.p, b.r, r3(b.t), b.d] : 0 };
  }
  sendWork() { this.net.broadcast(this.workMsg()); this.call('work'); }
  setWork(m) {                  // client
    const look = () => JSON.stringify([this.bins, this.jobs.decon && [this.jobs.decon.p, this.jobs.decon.i], this.jobs.bench && [this.jobs.bench.p, this.jobs.bench.r]]), was = look();
    MATS.forEach((q, k) => { this.bins[q] = m.b[k] || 0; });
    this.jobs.decon = m.d ? { p: m.d[0], i: m.d[1], st: m.d[2], t: m.d[3], d: m.d[4] } : null;
    this.jobs.bench = m.w ? { p: m.w[0], r: m.w[1], t: m.w[2], d: m.w[3] } : null;
    if (look() !== was) this.call('work');
  }
  // every machine, every frame in the shop: the clocks run everywhere (for the pictures), only the host ends a job
  workTick(dt) {
    for (const k of ['decon', 'bench']) {
      const j = this.jobs[k];
      if (!j) continue;
      j.t = Math.min(j.d, j.t + dt);
      if (this.isHost && j.t >= j.d) this.finishJob(k);
    }
  }
  // into the bin as much as fits; returns how much that was
  addMat(q, n) { const was = this.bins[q]; this.bins[q] = Math.min(BIN, was + n); return this.bins[q] - was; }
  finishJob(k) {
    const j = this.jobs[k];
    if (!this.isHost || !j) return;
    this.jobs[k] = null;
    const m = { k, p: j.p };
    if (k === 'decon') {        // what does not fit into a full bin is thrown away
      m.i = j.i; m.o = Object.entries(yieldOf(j)).map(([q, n]) => [q, this.addMat(q, n)]).filter(e => e[1] > 0);
    } else {
      const r = RECIPES[j.r]; m.r = j.r;
      if (r.item) { this.store[this.store.indexOf(null)] = { u: this.uid++, i: ITEM[r.item].idx, st: 0, pr: 0 }; this.sendStore(); }
      else if (r.mat) this.addMat(r.mat, r.n);
      else this.upgrade(j, r.up);
    }
    this.sendWork();
    this.net.broadcast({ t: 'MADE', ...m }); this.call('made', m);
  }
  finishJobs() { this.finishJob('decon'); this.finishJob('bench'); }
  upgrade(j, what) {            // a bigger or stronger backpack for the player who made it, for the whole session (27.8)
    const p = this.players.get(j.p);
    if (p && p.name === j.name) { p.up[what] = Math.min(UP_MAX, p.up[what] + 1); p.pack = emptyPack(p).map((_, k) => p.pack[k] || null); this.sendInv(p); return; }
    const up = this.ups.get(j.name) || { slots: 0, kg: 0 };                   // left meanwhile: it waits for them
    up[what] = Math.min(UP_MAX, up[what] + 1); this.ups.set(j.name, up);
  }

  tellMoney(m) { this.net.broadcast({ t: 'MONEY', ...m }); this.call('money', m); }

  // ---------- leaving through the front door (design 10.3, 11) ----------
  // who is ready; when everybody is, the shop closes, or the team goes out into the street
  sendOut() {
    const all = [...this.players.values()];
    this.net.broadcast({ t: 'OUT', l: all.filter(p => p.out).map(p => p.pid) });
    this.call('out');
    if (all.every(p => p.out)) this.leave();
  }
  leave() {
    if (!this.isHost || !this.active) return;
    this.finishJobs();
    const all = { rd: this.round };
    let lost = 0, forgot = 0;
    if (this.state === 'SHOP') {
      for (const p of this.players.values()) lost += cartOf(p).length;
      for (const o of this.objects.values()) if (o.pr) lost++; else if (!ruined(o.i, o.st)) forgot++;
      Object.assign(all, { ph: 'shop', paid: this.log.paid, sold: this.log.sold, lost, forgot });
    } else {                    // what lies around in the hall goes back to the storage
      for (const o of this.objects.values()) if (!ruined(o.i, o.st)) {
        if (this.room() > 0) this.store[this.store.indexOf(null)] = { u: this.uid++, i: o.i, st: o.st || 0, pr: 0, wr: o.wr || 0 }; else forgot++;
      }
      this.sendStore();
      Object.assign(all, { ph: 'hall', forgot });
    }
    this.goDark(all);
  }
  // host: the raid is over. What the living carry goes into the storage, what lies on the street is lost (15.2)
  endRaid() {
    if (!this.isHost || this.state !== 'RAID') return;
    let lost = 0, left = 0;
    for (const p of this.players.values()) {
      for (const x of carried(p)) if (!ruined(x.i, x.st) || sharp(x)) { if (this.room() > 0) this.store[this.store.indexOf(null)] = { u: x.u, i: x.i, st: x.st || 0, pr: 0, wr: x.wr || 0 }; else lost++; }
      p.hands = [null, null]; p.pack = emptyPack(p);
      this.sendInv(p);
    }
    for (const o of this.objects.values()) if (!ruined(o.i, o.st)) left++;
    this.sendStore();
    this.goDark({ rd: this.round, ph: 'raid', ...this.fight.summary(), forgot: lost, left });
    this.fight = null;
  }
  goDark(all) {
    for (const p of this.players.values()) p.ack = all.ph !== 'raid' && p.pid === this.me;
    this.sum = { ...all, w: this.wallet, n: this.store.filter(Boolean).length };
    this.state = 'TRANSITION'; this.leaveT = 0;
    this.pending.clear(); this.pendingGrab.clear();
    this.net.broadcast({ t: 'TRANSITION', ...this.sum });
    this.call('wallet'); this.call('state');
  }
  onTransition(m) {
    if (this.isHost) return;
    this.state = 'TRANSITION'; this.sum = m; this.wallet = m.w;
    this.pending.clear(); this.pendingGrab.clear();
    if (m.ph !== 'raid') this.net.send('p0', { t: 'TRANSITION_ACK', rd: m.rd, ph: m.ph });
    this.call('wallet'); this.call('state');
  }
  // you have read the results: CONTINUE
  goOn() {
    if (this.state !== 'TRANSITION' || this.sum?.ph !== 'raid') return;
    if (this.isHost) this.players.get(this.me).ack = true; else this.net.send('p0', { t: 'TRANSITION_ACK', rd: this.sum.rd, ph: 'raid' });
  }
  // host, for testing: on to the next part of the round at once
  skip() { if (!this.isHost) return; if (this.state === 'RAID') this.endRaid(); else this.leave(); }
  // host, every frame of TRANSITION: the hall after the shop, the street after the hall, the next shop after the street, when
  // everybody's screen is dark, or after LEAVE.max anyway; the results wait for everybody's CONTINUE, but not for ever
  leaveTick(dt) {
    if (!this.isHost || this.state !== 'TRANSITION') return;
    this.leaveT += dt;
    if (this.leaveT < LEAVE.min) return;
    const ph = this.sum?.ph;
    if (this.leaveT < (ph === 'raid' ? RAID.results : LEAVE.max) && ![...this.players.values()].every(p => p.ack)) return;
    if (ph === 'shop') this.startLoadout(); else if (ph === 'hall') this.startRaid(); else this.startRound();
  }

  // ---------- the raid (design 31) ----------
  // host: something happened. Everybody, the host too, writes it down in the same way
  tell(t, m) { this.net.broadcast({ t, ...m }); this.raidMsg(t, m); }
  // WAVE {n, ph, left, s: seconds left, bonus} | ZADD {z, k, j, x, y: its z, a: yaw, li: limbs} |
  // ZDIE {z, x, y, a, d: direction of the hit, b: part, f: its force in m/s} | ZACT {z, k: 'see' | 'bite' | 'down', and d, b, f with 'down'} |
  // LIMB {z, i: 0-3 as in limbs, l: 1 bad, 2 gone, d} | HP {p, h, z: who did it, bl: blocked, k: [x, z] m it throws you back} |
  // PDIE {p} | LOOT {l, m, n, x, y} | LOOTGOT {l, p} |
  // BROKE {p, i} | HEALED {p, i}
  raidMsg(t, m) {
    if (this.state !== 'RAID') return;
    const z = this.zombies.get(m.z), p = this.players.get(m.p);
    if (t === 'WAVE') this.raid = { n: m.n, ph: m.ph, left: m.left, end: m.s > 0 ? now() + m.s * 1000 : 0 };
    else if (t === 'ZADD') this.zombies.set(m.z, { z0: m.z, k: m.k, j: m.j, x: m.x, z: m.y, a: m.a, m: 0, limbs: m.li ? [...m.li] : [0, 0, 0, 0], dead: false });
    else if (t === 'LIMB') { if (!z) return; z.limbs[m.i] = m.l; }
    else if (t === 'ZACT') { if (z && m.k === 'down') z.m = MODE.down; }
    else if (t === 'ZDIE') {
      if (!z) return;
      z.dead = true; z.x = m.x; z.z = m.y; z.a = m.a; z.d = m.d; z.b = m.b || 0; z.f = m.f || 0; z.old = !!m.old; z.snaps = null; z.ai = null;
      const gone = [...this.zombies.values()].filter(q => q.dead);
      if (gone.length > RAID.bodies) this.zombies.delete(gone[0].z0);
    } else if (t === 'HP') { if (!p) return; m.was = p.hp; p.hp = m.h; }
    else if (t === 'PDIE') { if (!p) return; p.dead = true; p.hp = 0; p.fl = 0; }
    else if (t === 'LOOT') this.loot.set(m.l, { l: m.l, m: m.m, n: m.n, x: m.x, z: m.y });
    else if (t === 'LOOTGOT') { m.loot = this.loot.get(m.l); this.loot.delete(m.l); }
    this.call('raid', t, m);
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
  localMove(pos, yaw, pitch, crouch, fl = 0) {
    const p = this.players.get(this.me);
    if (!p || p.dead) return;
    p.pos.x = pos.x; p.pos.y = pos.y; p.pos.z = pos.z; p.yaw = yaw; p.pitch = pitch; p.crouch = crouch ? 1 : 0; p.fl = this.okFlags(p, fl);
  }
  // blocking and looking need something in the hands; bare hands block only in the arena
  okFlags(p, fl) { const has = p.hands[0] || p.hands[1]; return (has || this.fists() ? fl & BLOCKING : 0) | (has ? fl & LOOKING : 0); }
  sendInput() {
    const p = this.players.get(this.me);
    if (!p || this.isHost || p.dead) return;
    this.net.send('p0', { t: 'INPUT', q: ++p.inSeq, p: [r3(p.pos.x), r3(p.pos.y), r3(p.pos.z)], y: r3(p.yaw), a: r3(p.pitch), c: p.crouch, f: p.fl });
  }
  onInput(m, from) {
    if (!this.isHost) return;
    const p = this.players.get(from);
    if (!p || p.dead || !Array.isArray(m.p) || !m.p.every(Number.isFinite)) return;
    const t = now(), dt = Math.max(0.01, Math.min(1, (t - (p.lastIn || t - 33)) / 1000));
    p.lastIn = t;
    const [x, y, z] = m.p;
    const dh = Math.hypot(x - p.pos.x, z - p.pos.z);
    // design 16.4: speed check with tolerance, and a hard limit on jumps; a correction moves the client back
    if (this.active && (dh > LIMITS.jump || dh > LIMITS.maxSpeed * dt + 0.5)) {
      this.net.send(from, { t: 'FIX', p: [p.pos.x, p.pos.y, p.pos.z] });
      return;
    }
    p.pos.x = x; p.pos.y = y; p.pos.z = z; p.yaw = +m.y || 0; p.pitch = +m.a || 0; p.crouch = m.c ? 1 : 0; p.fl = this.okFlags(p, m.f | 0);
  }
  // host: called every frame; sends snapshots and the periodic full state
  hostTick(dt, movingObjects = []) {
    if (!this.isHost) return;
    if (this.fight) this.fight.tick(dt);
    if (this.net.role === 'solo') return;
    this.snapT += dt; this.fullT += dt;
    if (this.snapT >= 1 / RATES.snap) {
      this.snapT = 0; this.tick++;
      const pl = [...this.players.values()].map(p => [p.pid, r3(p.pos.x), r3(p.pos.y), r3(p.pos.z), r3(p.yaw), r3(p.pitch), p.crouch, p.fl]);
      const ob = movingObjects.map(o => [o.o, r3(o.x), r3(o.y), r3(o.z), r3(o.q[0]), r3(o.q[1]), r3(o.q[2]), r3(o.q[3]), o.moving ? 1 : 0]);
      const snap = { t: 'SNAP', k: this.tick, pl, ob };
      if (this.fight) snap.zo = this.fight.alive.map(z => [z.z0, r2(z.x), r2(z.z), r2(z.a), z.m]);
      this.net.broadcast(snap);
    }
    if (this.fullT >= RATES.fullState && this.active) {
      this.fullT = 0;
      this.net.broadcast({ t: 'STATE', st: this.state, rd: this.round, sd: this.seed, w: this.wallet, c: Array.from(this.counts), wk: this.workMsg() });
    }
  }
  onSnap(m) {
    if (this.isHost) return;
    const at = now();
    for (const [pid, x, y, z, yaw, pitch, c, fl] of m.pl) {
      if (pid === this.me) continue;
      let p = this.players.get(pid);
      if (!p) continue;
      p.pos.x = x; p.pos.y = y; p.pos.z = z; p.yaw = yaw; p.pitch = pitch; p.crouch = c; p.fl = fl || 0;
      (p.snaps ||= []).push({ at, x, y, z, yaw, pitch });
      if (p.snaps.length > 8) p.snaps.shift();
    }
    for (const [id, x, y, a, md] of m.zo || []) {
      const z = this.zombies.get(id);
      if (!z || z.dead) continue;
      z.x = x; z.z = y; z.a = a; z.m = md;
      (z.snaps ||= []).push({ at, x, z: y, a });
      if (z.snaps.length > 8) z.snaps.shift();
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
const r2 = v => Math.round(v * 100) / 100;
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
