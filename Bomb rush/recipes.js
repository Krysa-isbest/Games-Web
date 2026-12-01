// Materials, bomb types and the rule that turns a mix of 5 materials into a bomb.
export const PART_KEYS = ['pipe', 'wire', 'powder', 'battery', 'tnt', 'alu', 'chem', 'clock', 'fuel'];
export const COMMON_PARTS = ['pipe', 'wire', 'powder', 'battery'];
export const RARE_PARTS = ['tnt', 'alu', 'chem', 'clock', 'fuel'];
export const PARTS = {
  pipe: { name: 'Pipe', plural: 'pipes', color: '#b3bcc4', tier: 'common' },
  wire: { name: 'Wires', plural: 'wires', color: '#e8914a', tier: 'common' },
  powder: { name: 'Gunpowder', plural: 'gunpowder', color: '#ef5a48', tier: 'common' },
  battery: { name: 'Battery', plural: 'batteries', color: '#b4e05a', tier: 'common' },
  tnt: { name: 'TNT', plural: 'TNT', color: '#ff6f5e', tier: 'rare' },
  alu: { name: 'Aluminium', plural: 'aluminium', color: '#e6edf5', tier: 'rare' },
  chem: { name: 'Chemicals', plural: 'chemicals', color: '#6fdc6a', tier: 'rare' },
  clock: { name: 'Clockwork', plural: 'clockwork', color: '#e8c25a', tier: 'rare' },
  fuel: { name: 'Rocket fuel', plural: 'rocket fuel', color: '#6aa8ff', tier: 'legendary' },
};

// R = blast radius in metres (0 = no blast), dmg = damage rating out of 5 (shown as stars).
export const BOMBS = {
  // ---- common: only street junk ----
  basic: { tier: 'common', name: 'Junk Bomb', hint: 'Any mix with gunpowder that fits nothing else', R: 2.8, dmg: 2, ring: 0xff5533, note: 'A plain, honest boom.', desc: 'Blows a hole about 3 m across wherever it lands.' },
  big: { tier: 'common', name: 'Big Bang', hint: '4 or 5 gunpowder', R: 4.2, dmg: 4, ring: 0xff3322, note: 'A huge blast.', desc: 'Two and a half times the hole of a Junk Bomb. Pricey: almost all gunpowder.' },
  cluster: { tier: 'common', name: 'Cluster Bomb', hint: '3+ pipes and some gunpowder', R: 1.6, dmg: 3, ring: 0xff7a33, note: 'Bursts into 4 bomblets.', desc: 'A small blast, then 4 bomblets scatter around and each one goes off.' },
  sticky: { tier: 'common', name: 'Sticky Bomb', hint: '3+ wires and some gunpowder', R: 3.0, dmg: 2, ring: 0x7ad04a, note: 'Sticks to walls and people, then blows.', desc: 'Sticks to whatever it hits, a wall or a person, and goes off 2 seconds later. Stuck to a person, it goes where they go.' },
  shock: { tier: 'common', name: 'Shock Bomb', hint: '3+ batteries and some gunpowder', R: 1.8, dmg: 1, ring: 0x55aaff, note: 'Stuns everyone close by.', desc: 'A small blast with lightning. Everyone within 7 m is stunned for 2 seconds and drops what they carry.' },
  drill: { tier: 'common', name: 'Drill Bomb', hint: '2 pipes, 2 batteries, 1 gunpowder', R: 2.8, dmg: 3, ring: 0xd0d0d0, note: 'Bores in, blows up inside.', desc: 'When it hits a wall it bores almost 3 m straight in, then goes off inside the house.' },
  fire: { tier: 'common', name: 'Fire Bomb', hint: '2+ gunpowder and 2+ batteries', R: 2.3, dmg: 3, ring: 0xff9a22, note: 'Leaves a fire that eats walls.', desc: 'A blast, then a fire burns for 7 seconds, eating bricks around the hole and pushing away anyone in it.' },
  smoke: { tier: 'common', name: 'Smoke Bomb', hint: 'Common junk without gunpowder', R: 0, dmg: 0, ring: 0xbbbbbb, note: 'No boom. Cover to steal under.', desc: 'Hisses out a thick grey cloud for 9 seconds. Breaks nothing.' },
  bouncer: { tier: 'common', name: 'Bouncer', hint: '2 pipes, 2 wires, 1 gunpowder', R: 2.8, dmg: 2, ring: 0xffb03a, note: 'Bounces 3 times, then blows.', desc: 'A rubber-coated bomb that bounces off walls and the ground three times before it goes off. Good for getting round corners.' },
  mine: { tier: 'common', name: 'Land Mine', hint: '2 gunpowder, 1 pipe, 1 wire, 1 battery', R: 2.6, dmg: 2, ring: 0xff4a4a, note: 'Waits for someone to step close.', desc: 'Lands and arms itself. Goes off when anyone but you comes within 2 m, or after 40 seconds.' },
  frag: { tier: 'common', name: 'Frag Grenade', hint: '3 gunpowder and a pipe', R: 2.6, dmg: 2, ring: 0x9bd04a, note: 'Throws people far.', desc: 'A normal blast, but everyone within 6 m is thrown back hard, stunned and drops what they carry.' },
  firecracker: { tier: 'common', name: 'Firecracker String', hint: '3 gunpowder and a wire', R: 1.5, dmg: 2, ring: 0xff6040, note: '6 pops in a line.', desc: 'Six small pops go off one after another in a line, the way you threw it.' },
  // ---- rare: needs a rare material ----
  tnt: { tier: 'rare', name: 'TNT Charge', hint: 'TNT', R: 3.8, dmg: 4, ring: 0xff3322, note: 'A big, cheap blast.', desc: 'Almost as strong as a Big Bang, and the TNT does most of the work.' },
  demolition: { tier: 'rare', name: 'Demolition Charge', hint: '2+ TNT', R: 5.0, dmg: 5, ring: 0xff2211, note: 'Takes out half a house.', desc: 'A 5 m blast. One of these near a house usually brings the roof down too.' },
  breach: { tier: 'rare', name: 'Breaching Charge', hint: 'TNT and 2+ pipes', R: 2.1, dmg: 4, ring: 0xffaa55, note: 'Blasts a deep tunnel.', desc: 'Goes off at the wall, then four more blasts punch straight through, one behind the other.' },
  thermite: { tier: 'rare', name: 'Thermite', hint: 'Aluminium and a battery', R: 0.85, dmg: 3, ring: 0xfff0b0, note: 'Melts slowly through walls.', desc: 'Sticks where it lands and burns white-hot for 3 seconds, melting a tunnel straight through the wall. No boom.' },
  flash: { tier: 'rare', name: 'Flashbang', hint: 'Aluminium without gunpowder', R: 0, dmg: 0, ring: 0xffffff, note: 'Blinds and stuns.', desc: 'A blinding flash. Everyone within 9 m is stunned and drops what they carry; anyone looking at it is blinded for a few seconds. Breaks nothing.' },
  razor: { tier: 'rare', name: 'Razor Bomb', hint: 'Aluminium and gunpowder', R: 2.2, dmg: 2, ring: 0xd8e4f0, note: 'Shatters every window around.', desc: 'A small blast that fires razor scrap: every window within 9 m shatters, and people within 5 m drop what they carry.' },
  napalm: { tier: 'rare', name: 'Napalm', hint: 'Chemicals and 2+ gunpowder', R: 2.0, dmg: 4, ring: 0xff7a1a, note: 'A huge, long fire.', desc: 'A wide fire that burns for 10 seconds and eats walls three times as fast as a Fire Bomb.' },
  acid: { tier: 'rare', name: 'Acid Bomb', hint: 'Chemicals and 1 gunpowder', R: 1.4, dmg: 3, ring: 0x7aff5a, note: 'Eats walls from the bottom.', desc: 'Splashes a pool of acid that dissolves the bricks around it for 9 seconds, the bottom ones first, so walls sag and fall.' },
  stink: { tier: 'rare', name: 'Stink Bomb', hint: 'Chemicals without gunpowder', R: 0, dmg: 0, ring: 0x9be05a, note: 'Nobody can hold anything in it.', desc: 'A green cloud for 10 seconds. Anyone inside keeps dropping whatever they carry. Breaks nothing.' },
  timebomb: { tier: 'rare', name: 'Time Bomb', hint: 'Clockwork and 2+ gunpowder', R: 4.6, dmg: 5, ring: 0xffd23a, note: 'Ticks 6 seconds, then a huge blast.', desc: 'Sits where it lands and ticks for 6 seconds, then goes off with a 4.6 m blast. Throw it and run.' },
  remote: { tier: 'rare', name: 'Remote Bomb', hint: 'Clockwork and a wire', R: 3.2, dmg: 3, ring: 0xff5577, note: 'Goes off when you say so.', desc: 'Sticks to walls and people and waits. Press G (or click with empty hands) to set off all your remote bombs.' },
  roller: { tier: 'rare', name: 'Roller', hint: 'Clockwork and anything else', R: 2.8, dmg: 2, ring: 0xffc070, note: 'Rolls along until it hits something.', desc: 'A wind-up bomb. Throw it on the ground and it drives straight ahead for up to 4 seconds, going off when it hits a wall.' },
  // ---- legendary: rocket fuel, or two rare materials together ----
  rocket: { tier: 'legendary', name: 'Rocket', hint: 'Rocket fuel', R: 3.4, dmg: 3, ring: 0x6aa8ff, note: 'Flies dead straight.', desc: 'Flies straight where you aim, no arc, until it hits something. The longest reach of any bomb.' },
  homing: { tier: 'legendary', name: 'Homing Rocket', hint: 'Rocket fuel, a battery and a wire', R: 3.4, dmg: 4, ring: 0x6affd0, note: 'Steers into the nearest enemy house.', desc: 'A rocket that turns towards the nearest house that is not yours and flies into it.' },
  mirv: { tier: 'legendary', name: 'Cluster Rocket', hint: 'Rocket fuel and 2+ pipes', R: 1.9, dmg: 4, ring: 0x8a9aff, note: 'Splits into 5 bomblets.', desc: 'Flies straight for a moment, then splits into 5 bomblets that rain down ahead of it.' },
  megabomb: { tier: 'legendary', name: 'The Big One', hint: 'TNT, rocket fuel and gunpowder', R: 6.5, dmg: 5, ring: 0xff0000, note: 'The biggest blast there is.', desc: 'A 6.5 m blast followed by three more. Usually the end of a house.' },
  quake: { tier: 'legendary', name: 'Earthquake', hint: 'TNT and clockwork', R: 6.5, dmg: 5, ring: 0xc89a5a, note: 'Shakes the bottoms out of buildings.', desc: 'Shakes the ground: the bottom metre of every wall within 6.5 m crumbles, so whatever stands on it comes down. Knocks everyone near off their feet.' },
  vortex: { tier: 'legendary', name: 'Vortex', hint: 'Aluminium and chemicals', R: 1.8, dmg: 1, ring: 0xb06aff, note: 'Sucks in everything nearby.', desc: 'Opens a vortex for 3 seconds that pulls in every loose part and anyone close, rips things out of their hands, then pops and scatters it all.' },
};
export const BOMB_KEYS = Object.keys(BOMBS);

// Advanced mode tools: fixed recipes, built on the blueprint like bombs.
export const TOOLS = {
  repair: { name: 'Repair Kit', needs: { pipe: 1, wire: 1, battery: 1 }, use: 'In your house, E rebuilds up to 90 broken bricks around you.' },
  steel: { name: 'Steel Plate', needs: { pipe: 3, battery: 1 }, use: 'E on a wall of your house plates a 3 m section with steel: it takes two blasts to break.' },
};
export const TOOL_KEYS = Object.keys(TOOLS);
export function canBuild(P, needs) { return Object.keys(needs).every(k => (P[k] || 0) >= needs[k]); }
export function needsText(needs) { return Object.entries(needs).map(([k, n]) => `${n} ${n > 1 ? PARTS[k].plural : PARTS[k].name.toLowerCase()}`).join(' + '); }
// What drops from the sky in overtime: mostly common, some rare, now and then a legendary.
export function skyBomb(rnd = Math.random) {
  const r = rnd(), tier = r < 0.62 ? 'common' : r < 0.92 ? 'rare' : 'legendary';
  const opts = BOMB_KEYS.filter(k => BOMBS[k].tier === tier && k !== 'smoke' && k !== 'stink');
  return opts[Math.floor(rnd() * opts.length)];
}
export const TIERS = [['common', 'Common'], ['rare', 'Rare'], ['legendary', 'Legendary']];
export const ROCKETS = new Set(['rocket', 'homing', 'mirv']);

// counts of every material in a mix of 5; the first rule that fits wins (rare ones first)
export function bombFor(m) {
  const p = m.pipe | 0, w = m.wire | 0, g = m.powder | 0, b = m.battery | 0;
  const T = m.tnt | 0, A = m.alu | 0, C = m.chem | 0, K = m.clock | 0, F = m.fuel | 0;
  if (T && F && g) return 'megabomb';
  if (F && p >= 2) return 'mirv';
  if (F && b && w) return 'homing';
  if (F) return 'rocket';
  if (T && K) return 'quake';
  if (A && C) return 'vortex';
  if (T >= 2) return 'demolition';
  if (T && p >= 2) return 'breach';
  if (T) return 'tnt';
  if (A && b) return 'thermite';
  if (A && !g) return 'flash';
  if (A) return 'razor';
  if (C && g >= 2) return 'napalm';
  if (C && g) return 'acid';
  if (C) return 'stink';
  if (K && g >= 2) return 'timebomb';
  if (K && w) return 'remote';
  if (K) return 'roller';
  if (!g) return 'smoke';
  if (g >= 4) return 'big';
  if (p >= 3) return 'cluster';
  if (w >= 3) return 'sticky';
  if (b >= 3) return 'shock';
  if (p >= 2 && b >= 2) return 'drill';
  if (g >= 2 && b >= 2) return 'fire';
  if (p >= 2 && w >= 2) return 'bouncer';
  if (g === 2 && p && w && b) return 'mine';
  if (g === 3 && p) return 'frag';
  if (g === 3 && w) return 'firecracker';
  return 'basic';
}
export function mixOf(list) {
  const m = emptyParts();
  for (const k of list) m[k]++;
  return m;
}
export function emptyParts() { const o = {}; for (const k of PART_KEYS) o[k] = 0; return o; }
export const partTotal = P => PART_KEYS.reduce((a, k) => a + (P[k] || 0), 0);

// What a bot builds from its storage: the strongest bomb it can make (never one that breaks nothing).
const PREF = {
  megabomb: 10, quake: 9.5, demolition: 9, timebomb: 8, homing: 8, mirv: 7.5, napalm: 7, breach: 7, tnt: 6.5, rocket: 6, big: 6,
  acid: 5.5, thermite: 5, cluster: 5, fire: 5, remote: 4.5, drill: 4, roller: 3.5, bouncer: 3, frag: 3, firecracker: 3, sticky: 3,
  mine: 2.5, shock: 2.5, razor: 2.5, basic: 2, vortex: 1, smoke: 0, stink: 0, flash: 0,
};
export function chooseMix(P, rnd = Math.random) {
  let best = null, bs = -1;
  const keys = PART_KEYS.filter(k => P[k] > 0);
  const cur = emptyParts();
  (function rec(i, left) {
    if (left === 0) {
      const kind = bombFor(cur);
      if (!PREF[kind]) return;
      const s = PREF[kind] + rnd() * 0.6;
      if (s > bs) { bs = s; best = { ...cur, kind }; }
      return;
    }
    if (i >= keys.length) return;
    const k = keys[i];
    for (let n = Math.min(left, P[k]); n >= 0; n--) { cur[k] = n; rec(i + 1, left - n); }
    cur[k] = 0;
  })(0, 5);
  return best;
}

// Street spawns and store stock are common junk; rare materials only lie at rare spots.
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
  else for (let i = 0; i < 10; i++) out.push(COMMON_PARTS[Math.floor(rnd() * 4)]);
  return out;
}
// A rare spot holds a few of one rare material (rocket fuel is the rarest).
export function rareCache(rnd = Math.random) {
  if (rnd() < 0.15) return { kind: 'fuel', count: 2 };
  const r = rnd();
  const kind = r < 0.26 ? 'tnt' : r < 0.52 ? 'alu' : r < 0.76 ? 'chem' : 'clock';
  return { kind, count: 3 + (rnd() < 0.5 ? 1 : 0) };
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
