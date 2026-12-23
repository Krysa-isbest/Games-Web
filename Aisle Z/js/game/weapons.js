// What a thing does when you hit or throw with it (design 6 and 30.3). Pure rules, no three.js: the host decides with them,
// the prompts, the wall board and the backpack show them. x = a carried or lying thing {i, st}.
import { ITEMS } from '../data/items.js';
import { massOf, bareOf } from '../data/models.js';
import { swingTime, swingReach } from '../data/grips.js';
import { RIP } from '../config.js';
import { carried } from './carry.js';

const MOD = { wood: 2, scrap: 3, steel: 4, glass: 1 };       // every other material 0 (6.2)
const HAND = 0.35, ARC = 2.4, TUNE = 1.3;                    // hand to body in m, how far a swing turns in radians, tuning (6.1)
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const throwSpeed = kg => 14 / (1 + 0.25 * kg);        // m/s (6.3)
// sold in packaging that is still on: it cannot be used as a tool or weapon (the user's rule, 27.11b)
export const packed = x => !!x && !x.st && !!bareOf(ITEMS[x.i]);
// the neck of a broken bottle cuts (6.7)
export const sharp = x => x.st === 1 && ITEMS[x.i].breakResult === 'broken_bottle';

// what can take an arm or a leg off: everything that cuts, the saw too
export const cuts = x => !!x && x.i >= 0 && (sharp(x) || !!ITEMS[x.i].cutting || ITEMS[x.i].id === 'saw');

export const baseDamage = x => { const it = ITEMS[x.i]; return Math.round(2 + 4 * massOf(it, x.st) + (MOD[it.material] || 0)); };
export function tipSpeed(x) {
  const it = ITEMS[x.i], len = sharp(x) ? 0.2 : it.len;
  return (len + HAND) * ARC / swingTime(massOf(it, x.st), it.twoHanded) * TUNE;
}
export const hitDamage = (x, head = false) => Math.max(1, Math.round(baseDamage(x) * clamp(tipSpeed(x) / 8, 0.25, 1.5) * (sharp(x) ? 1.5 : 1))) * (head ? 2 : 1);
// v = m/s when it lands. Packaging that bursts on the way adds a little
export const throwDamage = (x, v, head = false) => (Math.max(1, Math.round(baseDamage(x) * clamp(v / 10, 0.2, 1) * (sharp(x) ? 1.5 : 1))) + (packed(x) ? RIP.extra : 0)) * (head ? 2 : 1);
// something to fight with: made for hitting, or a broken bottle, and not in its box any more
export const isWeapon = x => !!x && !packed(x) && (ITEMS[x.i].category === 'melee' || sharp(x));
export const armed = p => carried(p).some(isWeapon);

// how many hits it lasts when new; null = it never breaks, only things made for hitting and broken bottles wear out (6.4)
export const lastsOf = x => (x.i < 0 ? null : sharp(x) ? 6 : ITEMS[x.i].durabilityMax || null);
// all numbers of one thing. hit: damage of a swing, thrown: of a full throw, time: s per swing, reach: m from the eyes,
// lasts: hits left until it breaks, or null; worn: 0 new .. 1 broken
export function statsOf(x) {
  const it = ITEMS[x.i], kg = massOf(it, x.st), all = lastsOf(x);
  return { worn: all ? Math.min(1, (x.wr || 0) / all) : 0, hit: hitDamage(x), thrown: throwDamage(x, throwSpeed(kg)), time: swingTime(kg, it.twoHanded), reach: swingReach(it), lasts: all ? Math.max(1, all - (x.wr || 0)) : null, packed: packed(x), weapon: isWeapon(x) };
}
