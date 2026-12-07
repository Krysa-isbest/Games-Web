// Team economy (Part 4): one bank, a shared stock of devices, tiers unlocked by a clearance fee plus
// research (tests of the tier below), and pay for test data after each blast.
// Plain state in, plain state out (toJSON), so the save system and, later, the multiplayer host own it.
import { ALL_ITEMS, itemById } from './catalog.js';

export const START_MONEY = 800;
export const SELL_BACK = 0.6;        // selling unused stock back
export const SALVAGE = 0.5;          // a device wrecked by another blast without going off
export const GRANT_FLOOR = 300;      // emergency funding tops the bank up to this
export const GRANT_COOLDOWN = 300;   // seconds of play between grants
export const FRESH_AFTER = 3;        // test this many other devices and a repeated one pays as new again
// × the device price. v1.3 (the user): a fresh test never loses money, even watched from far away; the same
// device again and again does: 1.8× fresh, 1.2× the second time, then 0.85× and 0.6× (a loss) until three other
// devices have been tested. The shop warns when the next test of a device would lose money.
export const repeatFactor = (n) => n < 1 ? 1.8 : n === 1 ? 1.2 : n === 2 ? 0.85 : 0.6;

// need: tests of devices from the tier below. fee: the clearance fee.
export const TIERS = [
  { name: 'Free kit', fee: 0, need: 0, note: 'Always free, never runs out' },
  { name: 'Fireworks', fee: 0, need: 0, note: 'Cleared from the start' },
  { name: 'Small charges', fee: 300, need: 4, note: 'Dynamite, C4, hobby rockets' },
  { name: 'Demolition', fee: 2000, need: 4, note: 'Demolition charges and fuel' },
  { name: 'Rockets', fee: 10000, need: 4, note: 'Artillery rockets and the first aircraft bomb' },
  { name: 'Heavy ordnance', fee: 60000, need: 4, note: 'Heavy bombs, heavy rockets, a fuel tanker' },
  { name: 'Missiles', fee: 600000, need: 4, note: 'Air-blast bomb and the ballistic missile' },
  { name: 'Tactical nuclear', fee: 4e6, need: 4, note: 'Kiloton class, and the largest conventional test' },
  { name: 'Strategic', fee: 40e6, need: 4, note: 'City-class fission and the nuclear missile' },
  { name: 'Thermonuclear', fee: 400e6, need: 4, note: 'Megaton class' },
  { name: 'Final device', fee: 2e9, need: 3, note: 'The largest weapon ever detonated' },
];

// id: [tier, price]; free items carry the value their test data is worth instead
const TABLE = {
  fountain: [0, 0, 6], bottle: [0, 0, 4],
  m80: [1, 20], shell3: [1, 60], rmodel: [1, 90], crackle: [1, 150], shell6: [1, 300],
  dynamite: [2, 250], c4: [2, 600], rhobby: [2, 1200],
  barrel: [3, 3000], charge10: [3, 4000],
  bomb500: [4, 20000], rtac: [4, 25000],
  bomb2000: [5, 90000], tanker: [5, 120000], rheavy: [5, 150000],
  moab: [6, 900000], rbm: [6, 1.5e6],
  n20t: [7, 6e6], anfo: [7, 9e6], n1kt: [7, 15e6],
  n15kt: [8, 80e6], n21kt: [8, 100e6], rnuke: [8, 250e6],
  n1mt: [9, 800e6], n15mt: [9, 3e9],
  n50mt: [10, 8e9],
};
export const tierOf = (it) => (TABLE[it.id] || [10])[0];
export const priceOf = (it) => (TABLE[it.id] || [0, 0])[1];
export const valueOf = (it) => { const t = TABLE[it.id] || [0, 0, 0]; return t[1] || t[2] || 0; };
export const isFree = (it) => priceOf(it) === 0;
export const itemsOfTier = (t) => ALL_ITEMS.filter(it => tierOf(it) === t);

export function fmtMoney(v) {
  const s = v < 0 ? '−$' : '$';
  v = Math.abs(v);
  if (v < 1e7) return s + Math.round(v).toLocaleString('en-US');
  if (v < 1e9) return s + (v / 1e6).toFixed(v < 1e8 ? 2 : 1) + 'M';
  return s + (v / 1e9).toFixed(v < 1e10 ? 2 : 1) + 'B';
}

export class Economy {
  constructor(state) { this.onChange = () => {}; this.load(state); }

  static fresh(mode = 'career') {
    return { mode, money: START_MONEY, tier: mode === 'sandbox' ? TIERS.length - 1 : 1, stock: {}, tests: {}, ever: [], research: [], stats: { earned: 0, spent: 0, blasts: 0, biggest: 0 }, grantAt: null };
  }

  // from a save's progress (Part 3 saves have none: they start a fresh career)
  load(p) {
    const f = Economy.fresh(p?.mode === 'sandbox' ? 'sandbox' : 'career');
    const ok = p && Number.isFinite(p.money);
    this.mode = f.mode;
    this.money = ok ? Math.max(0, p.money) : f.money;
    this.tier = ok && Number.isFinite(p.tier) ? Math.min(Math.max(p.tier, 1), TIERS.length - 1) : f.tier;
    if (this.mode === 'sandbox') this.tier = TIERS.length - 1;
    this.stock = {};
    for (const [id, n] of Object.entries(ok ? p.stock || {} : {})) if (itemById(id) && n > 0) this.stock[id] = Math.floor(n);
    this.tests = {};
    for (const [id, n] of Object.entries(ok ? p.tests || {} : {})) if (Math.round(n) > 0) this.tests[id] = Math.round(n);
    this.since = {};
    for (const [id, a] of Object.entries(ok ? p.since || {} : {})) if (this.tests[id] && Array.isArray(a)) this.since[id] = new Set(a);
    this.ever = new Set(ok ? p.ever || [] : []);
    this.research = TIERS.map((_, i) => (ok && p.research && +p.research[i]) || 0);
    this.stats = { ...f.stats, ...(ok ? p.stats || {} : {}) };
    this.grantAt = ok ? p.grantAt ?? null : null;
    // v1.5: the host's switch on the online screen: with the penalty OFF, repeats never pay under 1.2×
    this.noLoss = ok ? !!p.noLoss : false;
  }
  payFactor(n) { return this.noLoss ? Math.max(1.2, repeatFactor(n)) : repeatFactor(n); }
  toJSON() {
    const since = {};
    for (const [id, s] of Object.entries(this.since)) if (this.tests[id] && s.size) since[id] = [...s];
    return { mode: this.mode, money: Math.round(this.money), tier: this.tier, stock: { ...this.stock }, tests: { ...this.tests }, since, ever: [...this.ever], research: [...this.research], stats: { ...this.stats }, grantAt: this.grantAt, noLoss: this.noLoss };
  }
  get sandbox() { return this.mode === 'sandbox'; }

  unlocked(it) { return this.sandbox || tierOf(it) <= this.tier; }
  stockOf(it) { return isFree(it) || this.sandbox ? Infinity : this.stock[it.id] || 0; }
  price(it) { return this.sandbox ? 0 : priceOf(it); }

  // The next tier: what it needs and whether it can be cleared now
  nextTier() {
    const t = this.tier + 1;
    if (t >= TIERS.length) return null;
    const T = TIERS[t];
    const have = this.research[t - 1] || 0;
    return { t, ...T, have, researched: have >= T.need, affordable: this.money >= T.fee, ok: have >= T.need && this.money >= T.fee };
  }
  unlock() {
    const n = this.nextTier();
    if (!n) return { error: 'EVERY TIER IS CLEARED' };
    if (!n.researched) return { error: `TIER ${n.t} NEEDS ${n.need} TESTS OF TIER ${n.t - 1} DEVICES (${n.have}/${n.need})` };
    if (!n.affordable) return { error: `TIER ${n.t} CLEARANCE COSTS ${fmtMoney(n.fee)}` };
    this.money -= n.fee;
    this.stats.spent += n.fee;
    this.tier = n.t;
    this.onChange();
    return { tier: n.t, name: n.name, fee: n.fee };
  }

  buy(it, n = 1) {
    if (!this.unlocked(it)) return { error: `LOCKED · TIER ${tierOf(it)} ${TIERS[tierOf(it)].name.toUpperCase()}` };
    if (isFree(it) || this.sandbox) return { error: 'FREE · NO NEED TO BUY' };
    const p = priceOf(it);
    n = Math.max(1, Math.min(n, Math.floor(this.money / p)));
    if (this.money < p) return { error: `NOT ENOUGH MONEY · ${it.name.toUpperCase()} COSTS ${fmtMoney(p)}` };
    this.money -= p * n;
    this.stats.spent += p * n;
    this.stock[it.id] = (this.stock[it.id] || 0) + n;
    this.onChange();
    return { n, cost: p * n };
  }
  sell(it, n = 1) {
    const have = this.stock[it.id] || 0;
    if (!have) return { error: 'NONE IN STOCK' };
    n = Math.min(n, have);
    const back = Math.round(priceOf(it) * SELL_BACK) * n;
    this.stock[it.id] = have - n;
    if (!this.stock[it.id]) delete this.stock[it.id];
    this.money += back;
    this.onChange();
    return { n, back };
  }

  // Placing a device: from stock. canBuy: when the stock is empty, buy one on the spot
  // (an air delivery comes straight from the Quartermaster; by hand you carry what is in stock).
  take(it, canBuy = true) {
    if (!this.unlocked(it)) return { error: `LOCKED · TIER ${tierOf(it)} (${TIERS[tierOf(it)].name.toUpperCase()}) · CLEAR IT AT THE QUARTERMASTER` };
    if (isFree(it) || this.sandbox) return { ok: true };
    if (this.stock[it.id] > 0) {
      if (!--this.stock[it.id]) delete this.stock[it.id];
      this.onChange();
      return { ok: true };
    }
    if (!canBuy) return { error: `NO ${it.name.toUpperCase()} IN STOCK · BUY IT AT THE QUARTERMASTER (B) FIRST`, noStock: true };
    const p = priceOf(it);
    if (this.money < p) return { error: `NOT ENOUGH MONEY · ${it.name.toUpperCase()} COSTS ${fmtMoney(p)}` };
    this.money -= p;
    this.stats.spent += p;
    this.onChange();
    return { ok: true, bought: p };
  }
  // A device picked up or cleared away goes back to the stock (a full refund)
  giveBack(it) {
    if (isFree(it) || this.sandbox) return;
    this.stock[it.id] = (this.stock[it.id] || 0) + 1;
    this.onChange();
  }
  salvage(it) {
    if (this.sandbox) return 0;
    const v = Math.round(priceOf(it) * SALVAGE);
    this.money += v;
    this.onChange();
    return v;
  }

  // What a test is worth. ctx: { chainN, kinds, sym, range (m, rockets), zone: 'front' | 'lethal' | null }
  appraise(it, ctx = {}) {
    const base = valueOf(it);
    const n = this.tests[it.id] || 0;
    const lines = [];
    const add = (label, f, cls) => lines.push({ label, amount: Math.round(base * f), cls });
    // fresh data pays more; the same test again and again pays a little less than the device cost
    // a fresh test pays 1.8× the device's price; repeats pay 1.2×, 0.85×, then 0.6× until three
    // other devices have been tested since (then it counts as fresh again)
    add(n < 1 ? 'TEST DATA' : `TEST DATA · REPEAT ×${n + 1}`, this.payFactor(n));
    if (!this.ever.has(it.id)) add('FIRST TEST OF THIS DEVICE', 0.5, 'gold');
    if (ctx.chainN > 1) add(`CHAIN OF ${ctx.chainN}`, 0.06 * Math.min(ctx.chainN - 1, 9));
    if (ctx.kinds > 1) add(`MIXED CHAIN · ${ctx.kinds} TYPES`, 0.06 * Math.min(ctx.kinds - 1, 9));
    if (ctx.sym) add('CHAIN REACTION', 0.3);
    if (ctx.range > 500) add(`DOWNRANGE ${(ctx.range / 1000).toFixed(1)} KM`, Math.min(0.6, 0.06 * ctx.range / 1000));
    if (ctx.zone === 'front') add('FRONT ROW OBSERVER', 0.25);
    if (ctx.bunker > 0.02) add('CLOSE OBSERVATION · BUNKER', 0.25 * Math.min(1, ctx.bunker));
    if (ctx.zone === 'lethal') lines.push({ label: 'OBSERVER IN THE LETHAL ZONE', amount: 0, cls: 'bad' });
    const total = lines.reduce((s, l) => s + l.amount, 0);
    return { lines, total };
  }
  // What the next test of a device pays for its data (× price), how many times in a row it has been tested,
  // and how many other devices still have to be tested before it is fresh again
  nextTest(it) {
    const n = this.tests[it.id] || 0;
    return { n, factor: this.payFactor(n), loses: !isFree(it) && this.payFactor(n) < 1, others: Math.max(0, FRESH_AFTER - (this.since[it.id]?.size || 0)) };
  }
  // A test happened: pay it (career only) and count it toward research
  record(it, ctx = {}) {
    const t = tierOf(it);
    const rec = it.yieldKg > (this.stats.biggest || 0);
    this.stats.blasts++;
    if (rec) this.stats.biggest = it.yieldKg;
    this.research[t] = (this.research[t] || 0) + 1;
    if (this.sandbox) { this.onChange(); return { lines: [], total: 0, record: rec, sandbox: true }; }
    const a = this.appraise(it, ctx);
    // every other repeated device notes this one; three different others and it is fresh again
    for (const id of Object.keys(this.tests)) {
      if (id === it.id) continue;
      const s = this.since[id] || (this.since[id] = new Set());
      s.add(it.id);
      if (s.size >= FRESH_AFTER) { delete this.tests[id]; delete this.since[id]; }
    }
    this.tests[it.id] = (this.tests[it.id] || 0) + 1;
    this.since[it.id] = new Set();
    this.ever.add(it.id);
    this.money += a.total;
    this.stats.earned += a.total;
    this.onChange();
    return { ...a, record: rec };
  }

  // (repeats no longer wear off with time: only testing other devices makes one fresh again)
  tick() {}

  // Never stuck: a bank too low to buy anything, with nothing paid in stock or on the range, gets topped up
  // (also the free kit is always there).
  checkGrant(played, paidOnRange) {
    if (this.sandbox || this.money >= GRANT_FLOOR || paidOnRange) return 0;
    if (Object.keys(this.stock).length) return 0;
    if (this.grantAt != null && played - this.grantAt < GRANT_COOLDOWN) return 0;
    const v = GRANT_FLOOR - this.money;
    this.money = GRANT_FLOOR;
    this.grantAt = played;
    this.onChange();
    return v;
  }
}
