// What a player carries: two hands and a backpack with fixed places (design 4). Pure rules, used by the host to decide,
// by a joined player to show a move at once (before the host answers), and by the backpack screen to colour the places
// an item can go to.
//   p.hands = [right, left]  a two-handed item is the same instance in both
//   p.pack  = slotsOf(p) places, null = empty: things stay where they were put
//   p.up    = { slots, kg }: how many times the workbench made the backpack bigger and stronger (design 27.8)
import { ITEMS } from '../data/items.js';
import { reactOf } from '../data/models.js';
import { CARRY, PLAYER, SELL_RATE } from '../config.js';

export const slotsOf = p => CARRY.packSlots + CARRY.upSlots * (p?.up?.slots || 0);
export const maxKgOf = p => CARRY.maxKg + CARRY.upKg * (p?.up?.kg || 0);
export const sprintKgOf = p => PLAYER.sprintMaxKg + CARRY.upKg * (p?.up?.kg || 0);
export const emptyPack = p => new Array(slotsOf(p)).fill(null);
export const freeSlot = p => { for (let k = 0; k < slotsOf(p); k++) if (!p.pack[k]) return k; return -1; };
export const isTwo = p => !!(p.hands[0] && p.hands[1] && p.hands[0].u === p.hands[1].u);
const twoHanded = x => !!ITEMS[x.i].twoHanded;
const no = why => ({ ok: false, why });

export function findInst(p, u) {
  for (const k of [0, 1]) if (p.hands[k]?.u === u) return { where: 'h', k, inst: p.hands[k] };
  for (let k = 0; k < p.pack.length; k++) if (p.pack[k]?.u === u) return { where: 'p', k, inst: p.pack[k] };
  return null;
}
export function removeInst(p, u) {
  const f = findInst(p, u);
  if (!f) return null;
  if (f.where === 'h') { for (const k of [0, 1]) if (p.hands[k]?.u === u) p.hands[k] = null; } else p.pack[f.k] = null;
  return f.inst;
}
// move something you carry. to: 'main' | 'off' | 'pack'; at = the place in the backpack (missing = the first free one).
// What was there swaps places with it. A two-handed item puts away what the other hand holds, if there is room.
export function moveItem(p, u, to, at) {
  const f = findInst(p, u);
  if (!f) return no('deny.bad');
  const x = f.inst, q = { hands: [...p.hands], pack: emptyPack(p).map((_, k) => p.pack[k] || null), up: p.up };
  const stow = y => { const k = freeSlot(q); if (k < 0) return false; q.pack[k] = y; return true; };
  if (to === 'pack') {
    if (at === undefined || at === null) {
      if (f.where === 'p') return { ok: true };
      at = freeSlot(q);
      if (at < 0) return no('deny.packFull');
    }
    if (!Number.isInteger(at) || at < 0 || at >= slotsOf(p)) return no('deny.bad');
    const cur = q.pack[at];
    if (cur && cur.u === u) return { ok: true };
    removeInst(q, u);
    q.pack[at] = x;
    if (cur && f.where === 'p') q.pack[f.k] = cur;
    else if (cur && twoHanded(cur)) {                 // comes into both hands: the other hand has to be free
      const other = q.hands[0] || q.hands[1];
      if (other && !stow(other)) return no('deny.handsFull');
      q.hands = [cur, cur];
    } else if (cur) q.hands[f.k] = cur;
  } else if (to === 'main' || to === 'off') {
    const h = to === 'main' ? 0 : 1;
    if (q.hands[h]?.u === u) return { ok: true };
    if (twoHanded(x)) {
      const others = q.hands.filter(Boolean);
      q.pack[f.k] = null;
      if (others[0]) q.pack[f.k] = others.shift();
      if (others[0] && !stow(others[0])) return no('deny.handsFull');
      q.hands = [x, x];
    } else {
      const cur = q.hands[h];
      if (cur && twoHanded(cur)) q.hands = [null, null];
      if (f.where === 'h') q.hands[f.k] = cur; else q.pack[f.k] = cur;
      q.hands[h] = x;
    }
  } else return no('deny.bad');
  p.hands = q.hands; p.pack = q.pack;
  return { ok: true };
}
// ---------- what is paid for ----------
// x.pr = what the thing costs at the till. 0 or missing: it is paid for (or worth nothing) and belongs to the team
export const carried = p => [...p.hands, ...p.pack].filter((x, k, all) => x && all.findIndex(y => y && y.u === x.u) === k);
export const cartOf = p => carried(p).filter(x => x.pr > 0);
export const costOf = list => list.reduce((a, x) => a + x.pr, 0);
// broken for good: nothing to pay, nothing to sell. A dented can is still full, an unpacked thing (st 2) is as good as new
export const ruined = (i, st) => st === 1 && reactOf(ITEMS[i])?.kind !== 'dent';
// a used weapon is worth as much less as it is worn
export const sellPrice = x => { const it = ITEMS[x.i], left = it.durabilityMax ? 1 - (x.wr || 0) / it.durabilityMax : 1; return it.sellable && !ruined(x.i, x.st) ? Math.max(1, Math.round(it.price * SELL_RATE * left)) : 0; };

// would that move work? Changes nothing
export const canMove = (p, u, to, at) => moveItem({ hands: p.hands, pack: p.pack, up: p.up }, u, to, at);

// one click: hand -> backpack, backpack -> a free hand, else it swaps with the right hand
export function quickTarget(p, u) {
  const f = findInst(p, u);
  if (!f) return null;
  if (f.where === 'h') return 'pack';
  return !twoHanded(f.inst) && p.hands[0] && !p.hands[1] ? 'off' : 'main';
}
// tidy: the same sections and the same things side by side, no gaps
export function sortPack(p) {
  const list = p.pack.filter(Boolean).sort((a, b) => a.i - b.i || (a.st || 0) - (b.st || 0) || a.u - b.u);
  p.pack = emptyPack(p).map((_, k) => list[k] || null);
  return { ok: true };
}
export function swapHands(p) {
  if (isTwo(p)) return no('deny.twoHanded');
  p.hands = [p.hands[1], p.hands[0]];
  return { ok: true };
}
