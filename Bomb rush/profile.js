// Part 9: progression. Every brick you knock out is XP. Levels unlock titles, hats and small perks.
// Kept in this browser. Online, everyone sees each other's level, title and hat.
import * as THREE from 'three';

export const MAX_LEVEL = 30;
// XP from level n to n+1: 400 for the first, 120 more for each next one (about 60 000 XP to level 30)
export const xpToNext = n => 400 + 120 * (n - 1);
export function levelOf(xp) {
  let n = 1, left = Math.max(0, xp);
  while (n < MAX_LEVEL && left >= xpToNext(n)) { left -= xpToNext(n); n++; }
  return { level: n, into: left, need: n < MAX_LEVEL ? xpToNext(n) : 0 };
}

export const TITLES = [
  [1, 'Junk Collector'], [3, 'Fuse Lighter'], [5, 'Window Breaker'], [8, 'Wall Cracker'], [11, 'Demolition Rookie'],
  [14, 'Brick Smasher'], [17, 'Blast Expert'], [20, 'Demolition Pro'], [23, 'House Flattener'], [26, 'Block Buster'],
  [29, 'Wrecking Legend'], [30, 'Nuke Whisperer'],
];
export const HATS = {
  none: { name: 'No hat', lvl: 1 },
  beanie: { name: 'Beanie', lvl: 2 },
  hardhat: { name: 'Hard hat', lvl: 4 },
  cap: { name: 'Baseball cap', lvl: 6 },
  cone: { name: 'Traffic cone', lvl: 9 },
  cowboy: { name: 'Cowboy hat', lvl: 12 },
  tophat: { name: 'Top hat', lvl: 15 },
  party: { name: 'Party hat', lvl: 18 },
  viking: { name: 'Viking helmet', lvl: 21 },
  chef: { name: 'Chef hat', lvl: 24 },
  pot: { name: 'Cooking pot', lvl: 27 },
  crown: { name: 'Crown', lvl: 30 },
};
export const HAT_KEYS = Object.keys(HATS);
export const PERKS = {
  quick: { name: 'Quick hands', lvl: 3, desc: 'Bombs and tools build 15% faster.' },
  strong: { name: 'Strong arm', lvl: 7, desc: 'Your throws go 10% further.' },
  sticky: { name: 'Sticky fingers', lvl: 10, desc: 'Stealing takes 0.8 s instead of 1 s.' },
};
export const PERK_KEYS = Object.keys(PERKS);
export const SECOND_SLOT = 20;   // a second perk slot at this level
export const perkSlots = lvl => (lvl >= SECOND_SLOT ? 2 : 1);

// ---------- Saving ----------
const KEY = 'bombrush.profile';
export function loadProfile() {
  let p = null;
  try { p = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { /* storage blocked */ }
  p = p && typeof p === 'object' ? p : {};
  const prof = { xp: Math.max(0, Math.floor(+p.xp || 0)), hat: HATS[p.hat] ? p.hat : 'none', title: typeof p.title === 'string' ? p.title : '', perks: Array.isArray(p.perks) ? p.perks.filter(k => PERKS[k]) : [] };
  return fixProfile(prof);
}
// drops anything that isn't unlocked (yet)
export function fixProfile(p) {
  const lvl = levelOf(p.xp).level;
  if (HATS[p.hat].lvl > lvl) p.hat = 'none';
  const titles = TITLES.filter(t => t[0] <= lvl).map(t => t[1]);
  if (!titles.includes(p.title)) p.title = titles[titles.length - 1];
  p.perks = [...new Set(p.perks)].filter(k => PERKS[k].lvl <= lvl).slice(0, perkSlots(lvl));
  return p;
}
export function saveProfile(p) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) { /* storage blocked */ } }
// what other players see of you (and what the host needs for your perks)
export const publicOf = p => ({ lvl: levelOf(p.xp).level, title: p.title, hat: p.hat, perks: p.perks.slice() });
// cleans up what someone else sent
export function cleanPublic(q) {
  q = q && typeof q === 'object' ? q : {};
  const lvl = Math.max(1, Math.min(MAX_LEVEL, Math.floor(+q.lvl || 1)));
  return { lvl, title: TITLES.some(t => t[1] === q.title) ? q.title : TITLES[0][1], hat: HATS[q.hat] ? q.hat : 'none',
    perks: Array.isArray(q.perks) ? [...new Set(q.perks)].filter(k => PERKS[k]).slice(0, 2) : [] };
}
// what a match's XP unlocks between two levels
export function unlocksBetween(a, b) {
  const out = [];
  for (const [l, t] of TITLES) if (l > a && l <= b) out.push(`the title "${t}"`);
  for (const k of HAT_KEYS) if (HATS[k].lvl > a && HATS[k].lvl <= b) out.push(`the ${HATS[k].name}`);
  for (const k of PERK_KEYS) if (PERKS[k].lvl > a && PERKS[k].lvl <= b) out.push(`the perk ${PERKS[k].name}`);
  if (a < SECOND_SLOT && b >= SECOND_SLOT) out.push('a second perk slot');
  return out;
}

// ---------- Hats ----------
const lam = c => new THREE.MeshLambertMaterial({ color: c });
const M = {};
const mat = c => (M[c] ||= lam(c));
function mesh(geo, color, x = 0, y = 0, z = 0) { const m = new THREE.Mesh(geo, mat(color)); m.position.set(x, y, z); m.castShadow = true; return m; }
const cyl = (rt, rb, h, seg = 16) => new THREE.CylinderGeometry(rt, rb, h, seg);
// a hat sitting on a head of radius ~0.17; y = 0 is the top of the hair
export function hatMesh(kind) {
  const g = new THREE.Group();
  switch (kind) {
    case 'beanie':
      g.add(mesh(new THREE.SphereGeometry(0.175, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), 0xc8302a, 0, -0.07, 0), mesh(cyl(0.18, 0.18, 0.06), 0xa82520, 0, -0.07, 0), mesh(new THREE.SphereGeometry(0.045, 8, 6), 0xf2efe8, 0, 0.11, 0));
      break;
    case 'hardhat':
      g.add(mesh(new THREE.SphereGeometry(0.18, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), 0xf2c230, 0, -0.06, 0), mesh(cyl(0.22, 0.22, 0.025), 0xe0b020, 0, -0.06, 0.02), mesh(new THREE.BoxGeometry(0.04, 0.03, 0.3), 0xe0b020, 0, 0.11, 0));
      break;
    case 'cap':
      g.add(mesh(new THREE.SphereGeometry(0.172, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), 0x2f5fa8, 0, -0.07, 0), mesh(new THREE.BoxGeometry(0.22, 0.02, 0.16), 0x24508f, 0, -0.065, 0.2));
      break;
    case 'cone':
      g.add(mesh(cyl(0.02, 0.15, 0.42), 0xff6a1a, 0, 0.14, 0), mesh(cyl(0.085, 0.11, 0.07), 0xf2efe8, 0, 0.12, 0), mesh(new THREE.BoxGeometry(0.34, 0.03, 0.34), 0xff6a1a, 0, -0.06, 0));
      break;
    case 'cowboy':
      g.add(mesh(cyl(0.3, 0.3, 0.025, 20), 0x8a5a2e, 0, -0.04, 0), mesh(cyl(0.13, 0.16, 0.16), 0x8a5a2e, 0, 0.04, 0), mesh(cyl(0.162, 0.162, 0.035), 0x3a2414, 0, -0.01, 0));
      break;
    case 'tophat':
      g.add(mesh(cyl(0.25, 0.25, 0.02, 20), 0x1a1a1e, 0, -0.04, 0), mesh(cyl(0.14, 0.14, 0.3), 0x1a1a1e, 0, 0.11, 0), mesh(cyl(0.143, 0.143, 0.05), 0xc8302a, 0, 0, 0));
      break;
    case 'party': {
      const c = mesh(cyl(0.005, 0.12, 0.32), 0xd86aff, 0, 0.1, 0); g.add(c, mesh(new THREE.SphereGeometry(0.04, 8, 6), 0xf2c230, 0, 0.27, 0));
      g.rotation.z = 0.15;
      break;
    }
    case 'viking':
      g.add(mesh(new THREE.SphereGeometry(0.185, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), 0x8a8f96, 0, -0.07, 0), mesh(cyl(0.19, 0.19, 0.04), 0x6a4a2a, 0, -0.06, 0));
      for (const s of [-1, 1]) { const h = mesh(cyl(0.008, 0.045, 0.24, 8), 0xeee4c8, s * 0.2, 0.04, 0); h.rotation.z = -s * 0.9; g.add(h); }
      break;
    case 'chef':
      g.add(mesh(cyl(0.16, 0.15, 0.14), 0xf6f4ee, 0, 0.0, 0), mesh(new THREE.SphereGeometry(0.2, 14, 10), 0xf6f4ee, 0, 0.16, 0));
      g.children[1].scale.y = 0.6;
      break;
    case 'pot':
      g.add(mesh(cyl(0.2, 0.19, 0.2), 0x9aa0a6, 0, 0.02, 0), mesh(cyl(0.21, 0.21, 0.02), 0x7a8086, 0, -0.07, 0), mesh(new THREE.BoxGeometry(0.22, 0.03, 0.04), 0x2a2a2e, 0.28, 0.06, 0));
      break;
    case 'crown': {
      g.add(mesh(cyl(0.16, 0.16, 0.1, 16), 0xf2c230, 0, -0.02, 0));
      for (let n = 0; n < 6; n++) { const a = n / 6 * Math.PI * 2, p = mesh(new THREE.ConeGeometry(0.035, 0.09, 4), 0xf2c230, Math.sin(a) * 0.15, 0.07, Math.cos(a) * 0.15); g.add(p); }
      g.add(mesh(new THREE.OctahedronGeometry(0.03), 0xc8302a, 0, 0, 0.165));
      break;
    }
    default: return null;
  }
  return g;
}
