// Junk parts, bomb types and the rule that turns a mix of 5 parts into a bomb.
export const PART_KEYS = ['pipe', 'wire', 'powder', 'battery'];
export const PARTS = {
  pipe: { name: 'Pipe', plural: 'pipes', color: '#b3bcc4' },
  wire: { name: 'Wires', plural: 'wires', color: '#e8914a' },
  powder: { name: 'Gunpowder', plural: 'gunpowder', color: '#ef5a48' },
  battery: { name: 'Battery', plural: 'batteries', color: '#b4e05a' },
};

export const BOMB_KEYS = ['basic', 'big', 'cluster', 'sticky', 'shock', 'drill', 'fire', 'smoke'];
export const BOMBS = {
  basic: { name: 'Junk Bomb', hint: 'Any other mix with gunpowder', note: 'A plain, honest boom.', R: 2.8, ring: 0xff5533 },
  big: { name: 'Big Bang', hint: '4 or 5 gunpowder', note: 'A huge blast.', R: 4.2, ring: 0xff3322 },
  cluster: { name: 'Cluster Bomb', hint: '3+ pipes and some gunpowder', note: 'Bursts into 4 bomblets.', R: 1.6, ring: 0xff7a33 },
  sticky: { name: 'Sticky Bomb', hint: '3+ wires and some gunpowder', note: 'Sticks to walls and people, then blows.', R: 3.0, ring: 0x7ad04a },
  shock: { name: 'Shock Bomb', hint: '3+ batteries and some gunpowder', note: 'Stuns everyone close by. They drop what they hold.', R: 1.8, ring: 0x55aaff },
  drill: { name: 'Drill Bomb', hint: '2 pipes, 2 batteries, 1 gunpowder', note: 'Bores through a wall and blows up inside.', R: 2.8, ring: 0xd0d0d0 },
  fire: { name: 'Fire Bomb', hint: '2+ gunpowder and 2+ batteries', note: 'Leaves a fire that keeps eating the walls.', R: 2.3, ring: 0xff9a22 },
  smoke: { name: 'Smoke Bomb', hint: 'No gunpowder at all', note: 'No boom. A thick cloud to steal under.', R: 0, ring: 0xbbbbbb },
};

// counts: { pipe, wire, powder, battery } adding up to 5
export function bombFor(m) {
  const p = m.pipe, w = m.wire, g = m.powder, b = m.battery;
  if (g === 0) return 'smoke';
  if (g >= 4) return 'big';
  if (p >= 3) return 'cluster';
  if (w >= 3) return 'sticky';
  if (b >= 3) return 'shock';
  if (p >= 2 && b >= 2) return 'drill';
  if (g >= 2 && b >= 2) return 'fire';
  return 'basic';
}
export function mixOf(list) {
  const m = { pipe: 0, wire: 0, powder: 0, battery: 0 };
  for (const k of list) m[k]++;
  return m;
}
export const emptyParts = () => ({ pipe: 0, wire: 0, powder: 0, battery: 0 });
export const partTotal = P => P.pipe + P.wire + P.powder + P.battery;

// What a bot builds from its storage: the strongest bomb it can make (never a smoke bomb).
const PREF = { big: 6, cluster: 5, fire: 5, drill: 4, sticky: 3, shock: 3, basic: 2, smoke: 0 };
export function chooseMix(P, rnd = Math.random) {
  let best = null, bs = -1;
  for (let a = 0; a <= 5; a++) for (let b = 0; a + b <= 5; b++) for (let c = 0; a + b + c <= 5; c++) {
    const d = 5 - a - b - c;
    if (a > P.pipe || b > P.wire || c > P.powder || d > P.battery) continue;
    const m = { pipe: a, wire: b, powder: c, battery: d }, kind = bombFor(m);
    if (!PREF[kind]) continue;
    const s = PREF[kind] + rnd() * 0.6;
    if (s > bs) { bs = s; best = { ...m, kind }; }
  }
  return best;
}

// Part spawns on the street, and what each store type is stocked with.
export function randomPart(rnd = Math.random) {
  const r = rnd();
  return r < 0.3 ? 'powder' : r < 0.55 ? 'pipe' : r < 0.8 ? 'wire' : 'battery';
}
export function storeLoot(type, rnd = Math.random) {
  const out = [];
  const add = (k, n) => { for (let i = 0; i < n; i++) out.push(k); };
  if (type === 'hardware') { add('pipe', 7); add('wire', 3); }
  else if (type === 'electronics') { add('battery', 5); add('wire', 5); }
  else if (type === 'fireworks') { add('powder', 8); add(randomPart(rnd), 2); }
  else for (let i = 0; i < 10; i++) out.push(['pipe', 'wire', 'powder', 'battery'][Math.floor(rnd() * 4)]);
  return out;
}

// Blueprints you have drawn stay drawn (this browser only).
export function loadKnown() {
  try {
    const a = JSON.parse(localStorage.getItem('bombrush.known') || '[]');
    return new Set(Array.isArray(a) ? a.filter(k => BOMBS[k]) : []);
  } catch (e) { return new Set(); }
}
export function saveKnown(set) {
  try { localStorage.setItem('bombrush.known', JSON.stringify([...set])); } catch (e) { /* storage blocked */ }
}
