// Difficulty and pacing (part 11, DESIGN 19): hard but fair at the start, harder the longer you play.
// The threat level comes from how many raids you have finished (P.stats.raids):
//   0 Fresh   raids 1-2   the red zone round the plaza is sealed (its Prism sleep; stay inside and the jamming field
//                         hurts you); the supply drop can save you
//   1 Known   raids 3-6   the red zone and its Roach are open; the supply drop still comes; a Stormer guards the sky
//                         over the industrial yard (the update after part 12)
//   2 Hunted  raids 7-12  patrols fly with one more Fly, a Fink's drop pod brings one more Fly; the Citadel comes down
//                         in half the raids (the update after part 12)
//   3 Marked  raid 13 on  patrols and guards get one more Fly, drop pods bring a second Swatter; the Citadel in two
//                         raids out of three
// The supply drop: in your first 5 raids, once a raid, when you are under 30 % health with nothing to heal with, a
// crate with a medkit and a stim comes down a few metres in front of you.
import { P } from '../core/save.js';
import { REINFORCEMENTS } from './prism/defs.js';
import { ITEMS } from './items.js';

export const TIERS = [
  { name: 'Fresh', from: 0, text: 'The red zone is sealed while you learn the city.' },
  { name: 'Known', from: 2, text: 'The red zone and its Roach are open.' },
  { name: 'Hunted', from: 6, text: 'More Flies on patrol and in the drop pods. The Citadel may come down.' },
  { name: 'Marked', from: 12, text: 'The Prism know you: bigger patrols, guards and drop pods, and the Citadel more often.' },
];
export const PACE = { redOpen: 2, safetyRaids: 5, safetyBelow: 0.3, redGrace: 4, redDps: 25 };

export function threat(raids = P.stats.raids) {
  let tier = 0;
  for (let i = 0; i < TIERS.length; i++) if (raids >= TIERS[i].from) tier = i;
  return { tier, ...TIERS[tier], raids, redLocked: raids < PACE.redOpen, safety: raids < PACE.safetyRaids, next: TIERS[tier + 1] || null };
}

// the map's Prism groups for this threat level (a copy: the layout stays as built)
export function scaleGroups(groups, t = threat()) {
  return groups.filter(g => !(t.redLocked && g.zone === 'red') && !(g.minTier > t.tier)).map(g => {   // (minTier: the Stormer waits for Known)
    const extra = g.kind === 'patrol' ? (t.tier >= 2 ? 1 : 0) : g.kind === 'guard' ? (t.tier >= 3 ? 1 : 0) : 0;
    return extra ? { ...g, members: [...g.members, ...Array(extra).fill('fly')] } : g;
  });
}
// (the update after part 12) the Citadel: a mid-raid event from threat level Hunted on, in half the raids (Marked:
// two in three); it comes down 6 to 11 minutes in. null: not this raid.
export const CITADEL = { fromTier: 2, chance: [0, 0, 0.5, 0.65], at: [360, 660] };
export function citadelPlan(t = threat(), rnd = Math.random) {
  if (t.tier < CITADEL.fromTier || rnd() >= (CITADEL.chance[t.tier] ?? 0)) return null;
  return { at: CITADEL.at[0] + rnd() * (CITADEL.at[1] - CITADEL.at[0]), tries: 0, done: false };
}
// what a Fink's drop pod brings
export function podTypes(t = threat()) {
  return [...REINFORCEMENTS, ...(t.tier >= 2 ? ['fly'] : []), ...(t.tier >= 3 ? ['swatter'] : [])];
}
// should the supply drop come now
export function needsSupply(p, used, t = threat()) {
  if (!t.safety || used || p.dead) return false;
  if (p.health >= p.maxHealth * PACE.safetyBelow) return false;
  const inv = p.inv, has = s => s && !!ITEMS[s.id]?.use?.heal;          // (bandages, medkits; a stim no longer heals)
  return !(inv.quick.some(has) || inv.bag.some(has) || inv.safe.some(has));
}
