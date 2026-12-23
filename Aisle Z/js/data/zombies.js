// Zombies: numbers per kind (design 13.3 and 32), waves (13.2), what they drop (13.5, 27.13) and who they used to be. Pure data.
export const KINDS = {
  // hp; speed m/s while hunting, roam m/s otherwise; dmg per hit, range m (between the middles of both), cool s between hits,
  // wind s before the hit lands; coins Kč; limb: what one arm or leg takes; wide m: how thick it is; push: how far hits move
  // it; calm s: no second stumble sooner; shove m: how far its hit throws you back; mats: materials it can leave, some = how
  // often, most = how many at the most
  walker: { hp: 40, speed: 1.2, roam: 0.95, dmg: 12, range: 1.35, cool: 1.2, wind: 0.4, coins: 10, limb: 16, wide: 0.31, push: 1, calm: 0, shove: 0, mats: ['scrap', 'cloth', 'plastic'], some: 0.3, most: 1 },
  runner: { hp: 24, speed: 3.2, roam: 1.8, dmg: 10, range: 1.35, cool: 0.9, wind: 0.3, coins: 15, limb: 10, wide: 0.28, push: 1.2, calm: 0, shove: 0, mats: ['scrap', 'plastic', 'chemicals'], some: 0.3, most: 1 },
  brute: { hp: 120, speed: 1.0, roam: 0.9, dmg: 25, range: 1.6, cool: 2.0, wind: 0.6, coins: 60, limb: 32, wide: 0.46, push: 0.35, calm: 2.5, shove: 1.5, mats: ['scrap', 'steel', 'wood', 'cloth', 'rubber'], some: 1, most: 2 },
};
// The body of each kind, metres. waist: hips to the lower spine, neck and sh: from there to the neck and to the height of the
// shoulders, wide and legX: shoulders and hips from the middle, then the bones; tw td hw aw lw: half width and depth of the
// trunk, half the head, an arm, a leg. .blender/zombies.py reads the same lines (keep them JSON between the two marks)
export const RIG = /*RIG*/{
  "walker": { "waist": 0.2, "neck": 0.4, "sh": 0.3, "head": 0.27, "wide": 0.275, "legX": 0.115, "upper": 0.29, "fore": 0.29, "thigh": 0.41, "shin": 0.39, "ankle": 0.075, "tw": 0.21, "td": 0.125, "hw": 0.128, "aw": 0.066, "lw": 0.085 },
  "runner": { "waist": 0.2, "neck": 0.4, "sh": 0.3, "head": 0.26, "wide": 0.235, "legX": 0.1, "upper": 0.3, "fore": 0.31, "thigh": 0.44, "shin": 0.43, "ankle": 0.07, "tw": 0.175, "td": 0.105, "hw": 0.118, "aw": 0.05, "lw": 0.07 },
  "brute": { "waist": 0.26, "neck": 0.52, "sh": 0.41, "head": 0.27, "wide": 0.44, "legX": 0.18, "upper": 0.4, "fore": 0.43, "thigh": 0.45, "shin": 0.42, "ankle": 0.09, "tw": 0.36, "td": 0.22, "hw": 0.132, "aw": 0.115, "lw": 0.125 }
}/*RIG*/;
export const neckOf = k => { const r = RIG[k]; return r.ankle + r.shin + r.thigh + r.waist + r.neck - 0.05; };       // height of the neck of one that stands

// Walkers, Runners, Brutes in each wave for four players in round 1
export const MIX = [[6, 2, 0], [8, 3, 1], [10, 4, 2]];
export const WAVES = MIX.map(m => m[0] + m[1] + m[2]);
export const TEAM = [0.5, 0.7, 0.85, 1];                      // that many of them for one, two, three, four players
export const RAID = {
  rest: 15,                         // s between two waves
  loot: 30,                         // s to gather things at the end
  results: 60,                      // s the results stay at most
  wavePay: 100,                     // Kč per cleared wave
  alive: 25,                        // never more at once, the others wait
  bodies: 40,                       // never more dead ones lying around
  active: 8,                        // never more bodies falling at once, the oldest come to rest early
  regenAfter: 15, regen: 1,         // HP per second after so many seconds without a hit
  sight: 20, fov: 120, share: 6,    // m, degrees, m: zombies this close to a hunting one hunt with it
  hear: { hit: 8, land: 12, glass: 20 },
  search: 8,                        // s they look around where they heard something
  fist: 4,                          // damage of a bare fist
  block: 0.3,                       // what gets through when you block with a thing in your hands
  blockBare: 0.6,                   // and with bare fists
  bleed: { chance: 0.25, dps: 2, time: 4 },
  // what a hit does, by its share of the full health: below stagger it only jerks, below fall it stumbles, above it goes down (13.4)
  stagger: 0.15, fall: 0.4,
  halt: 0.2, reel: 0.6,             // s a small hit stops it, s it stumbles
  down: 1.5, up: 1.3,               // s it lies there, s it takes to get up
  limp: 0.6,                        // speed with a bad leg
  crawl: { speed: 0.8, armless: 0.35, range: 1.25, dmg: 0.67 },       // one without a leg: m/s, m/s without arms, m, part of its damage
};
export const HP = 100;
export const waveSize = (n, round, players) => Math.max(1, Math.round(WAVES[n - 1] * (1 + 0.15 * (round - 1)) * TEAM[Math.max(1, Math.min(4, players)) - 1]));
// the kinds of one wave in the order they come. rand: () -> 0..1
export function waveMix(n, round, players, rand) {
  const all = waveSize(n, round, players), f = all / WAVES[n - 1], brutes = Math.min(all, Math.round(MIX[n - 1][2] * f)), runners = Math.min(all - brutes, Math.round(MIX[n - 1][1] * f));
  const list = Array.from({ length: all }, (_, i) => (i < brutes ? 'brute' : i < brutes + runners ? 'runner' : 'walker'));
  for (let i = list.length - 1; i > 0; i--) { const k = Math.floor(rand() * (i + 1)); [list[i], list[k]] = [list[k], list[i]]; }
  return list;
}
export const zombieHp = (kind, round) => Math.round(KINDS[kind].hp * (1 + 0.08 * (round - 1)));

// Where a hit lands: 0 body, 1 head, 2 right arm, 3 left arm, 4 right leg, 5 left leg. z.limbs has the last four:
// 0 whole, 1 bad (only legs: it limps), 2 gone
export const crawls = z => z.limbs[2] === 2 || z.limbs[3] === 2;
export const limps = z => z.limbs[2] === 1 || z.limbs[3] === 1;
export const armless = z => z.limbs[0] === 2 && z.limbs[1] === 2;

// item id -> { hp, time s }: hold the key to use it
export const HEAL = { bandage_roll: { hp: 25, time: 1.5 }, plasters: { hp: 10, time: 1.2 }, painkillers: { hp: 15, time: 1.5 }, antiseptic: { hp: 10, time: 1.2 } };

// Every zombie had a job. It decides the clothes and the rare drop (the user's idea, 27.13): `drop` of all zombies leave
// something, mostly from `often`, sometimes from `seldom`. An entry is an item id or 'mat:<material>'.
// kind: which zombies had it (walker if missing). To add a job: one line here at the end, and its clothes in .blender/zombies.py;
// without a model it wears plain clothes in these colours.
export const DROP = { chance: 0.05, seldom: 0.25 };
export const JOBS = [
  { id: 'neighbour', weight: 6, shirt: 0x7d4a3c, pants: 0x3d4655, hair: 0x2f2a24, often: ['mat:cloth', 'mat:plastic', 'chewing_gum', 'tissues', 'lager'], seldom: ['headphones', 'smartwatch', 'phone'] },
  { id: 'police', weight: 1.5, shirt: 0x24324f, pants: 0x1b2233, hair: 0x201c18, often: ['donut', 'torch', 'mat:cloth'], seldom: ['padlock', 'crowbar'] },
  { id: 'firefighter', weight: 1, shirt: 0x5a4a2a, pants: 0x4a3d24, hair: 0x3a2616, often: ['bandage_roll', 'rope', 'mat:cloth'], seldom: ['fire_axe', 'axe'] },
  { id: 'taxi', weight: 1.5, shirt: 0xb9962a, pants: 0x2c2f33, hair: 0x5a5248, often: ['wafer', 'energy_drink', 'mat:rubber'], seldom: ['jump_cables', 'phone'] },
  { id: 'courier', weight: 2, shirt: 0x2f6e4a, pants: 0x3b3f45, hair: 0x17130f, often: ['mat:cardboard', 'adhesive_tape', 'frozen_pizza'], seldom: ['portable_speaker', 'game_controller'] },
  { id: 'jogger', kind: 'runner', weight: 1, shirt: 0xc2452d, pants: 0x23262b, hair: 0x4a3018, often: ['water', 'energy_drink', 'mat:rubber'], seldom: ['headphones', 'smartwatch'] },
  { id: 'loader', kind: 'brute', weight: 1, shirt: 0x4d5a63, pants: 0x2e3a52, hair: 0x2a221b, often: ['adhesive_tape', 'rope', 'gloves', 'mat:steel'], seldom: ['crowbar', 'sledgehammer'] },
];
export function pickJob(r, kind = 'walker') {
  const can = j => (j.kind || 'walker') === kind;
  let left = r * JOBS.reduce((a, j) => a + (can(j) ? j.weight : 0), 0);
  for (let k = 0; k < JOBS.length; k++) if (can(JOBS[k]) && (left -= JOBS[k].weight) < 0) return k;
  return JOBS.findIndex(can);
}
// what this one leaves besides its coins, or null. rand: () -> 0..1
export function rareDrop(job, rand) {
  if (rand() >= DROP.chance) return null;
  const list = rand() < DROP.seldom ? JOBS[job].seldom : JOBS[job].often;
  return list[Math.floor(rand() * list.length)];
}
