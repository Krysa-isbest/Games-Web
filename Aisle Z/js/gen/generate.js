// Shop generator (design 7.1-7.5). Pure and deterministic: the same seed (and options) gives the same layout on
// every client, so only the seed travels over the network. No three.js here.
//
// Steps: tier -> plan -> optional rooms -> mood -> walls and doors -> fixed zones (fridges, bakery, cashier,
// produce, shelf lines) -> walled rooms -> fill (wall shelves, gondola runs, end caps, floor displays) -> sections
// -> item draw -> stock slots with counts.
import { RNG } from '../core/rng.js';
import { PLANS, TIERS, WALLED } from '../data/plans.js';
import { SECTIONS, MOODS } from '../data/sections.js';
import { ITEMS } from '../data/items.js';
import { FIX } from '../data/fixtures.js';
import { SHAPES } from '../data/shapes.js';
import { pileFor } from './pile.js';

export const GEN_VERSION = 3;
export const DX = [0, 1, 0, -1], DZ = [1, 0, -1, 0];            // quarter turns: 0 +z, 1 +x, 2 -z, 3 -x
// local (lx, lz) -> world offset for a fixture facing `dir` (same as three.js rotation.y = dir * PI / 2)
export function rot(dir, lx, lz) {
  switch (dir & 3) {
    case 0: return [lx, lz];
    case 1: return [lz, -lx];
    case 2: return [-lx, -lz];
    default: return [-lz, lx];
  }
}

const RECIPES = {   // walled rooms (7.2): wall fixtures in order (null = repeat the last one forever), interior kind
  V: { wall: ['locker', 'locker', 'locker', 'locker', 'board', 'monitor'], interior: null },
  Z: { wall: ['workbench', 'decon', 'cabinet', 'cabinet'], interior: null },
  W: { wall: ['toilet', 'sink'], interior: null },
  R: { wall: ['upright', 'upright', 'upright'], interior: 'chest' },
  D: { wall: ['shelf', null], interior: 'pallet' },
  K: { wall: ['bay', null], interior: 'boxes' },
};
const RUN_MAX = 5;            // longest gondola run before a cross aisle (cells)
const PASSABLE = { backroom: 1, cold: 1, opening: 1, door: 1, front: 1 };   // for connectivity; front opens in slice 2

export function generate(seed, opts = {}) {
  seed = seed >>> 0;
  const rng = new RNG(seed);
  const rTier = rng.fork('tier'), rRoom = rng.fork('rooms'), rFix = rng.fork('fix'), rSec = rng.fork('sections'),
    rItem = rng.fork('items'), rCount = rng.fork('counts');

  // ---- tier, plan, rooms, mood ----
  const tierKeys = Object.keys(TIERS);
  const tierKey = opts.tier && TIERS[opts.tier] ? opts.tier : rTier.weighted(tierKeys, k => TIERS[k].weight);
  if (opts.tier && TIERS[opts.tier]) rTier.float();                 // keep the stream in step either way
  const tier = TIERS[tierKey], planKey = tier.plan, plan = PLANS[planKey];
  const N = rTier.int(tier.n[0], tier.n[1]);
  const moodKey = rTier.pick(Object.keys(MOODS));
  const present = {};
  for (const L of Object.keys(plan.optional).sort()) present[L] = rRoom.chance(plan.optional[L]);
  const W = plan.w, H = plan.h, NC = W * H;
  const letter = new Array(NC);
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
    let L = plan.rows[H - 1 - z][x];
    if (plan.optional[L] !== undefined && !present[L]) L = '.';
    letter[z * W + x] = L;
  }
  const has = L => letter.includes(L);
  const inside = (x, z) => x >= 0 && z >= 0 && x < W && z < H;
  const ci = (x, z) => z * W + x;
  const regionOf = (x, z) => !inside(x, z) || letter[ci(x, z)] === '#' ? '#' : WALLED.has(letter[ci(x, z)]) ? letter[ci(x, z)] : 'f';

  // ---- walls and doors ----
  const doors = plan.doors.filter(d => !d.room || plan.optional[d.room] === undefined || present[d.room]);
  const doorAt = new Map(doors.map(d => [d.e, d.kind]));
  const edgeKey = (x, z, d) => d === 1 ? 'v:' + (x + 1) + ':' + z : d === 3 ? 'v:' + x + ':' + z : d === 0 ? 'h:' + x + ':' + (z + 1) : 'h:' + x + ':' + z;
  // 0 open, 1 wall, 2 passable door, 3 closed door
  const edgeType = (x, z, d) => {
    const nx = x + DX[d], nz = z + DZ[d];
    const k = edgeKey(x, z, d);
    if (doorAt.has(k)) return PASSABLE[doorAt.get(k)] ? 2 : 3;
    return regionOf(x, z) !== regionOf(nx, nz) ? 1 : 0;
  };
  // cells nobody can reach from the front door (e.g. the pocket right of the backroom in plan C) become solid
  {
    const fd = doors.find(d => d.kind === 'front').e.split(':');
    const sx = +fd[1], sz = +fd[2];
    const seen0 = new Uint8Array(NC), st = [ci(sx, sz)];
    seen0[st[0]] = 1;
    while (st.length) {
      const i = st.pop(), x = i % W, z = (i / W) | 0;
      for (let d = 0; d < 4; d++) {
        const t = edgeType(x, z, d);
        if (t === 1 || t === 3) continue;
        const qx = x + DX[d], qz = z + DZ[d];
        if (!inside(qx, qz) || seen0[ci(qx, qz)]) continue;
        seen0[ci(qx, qz)] = 1; st.push(ci(qx, qz));
      }
    }
    for (let i = 0; i < NC; i++) if (!seen0[i]) letter[i] = '#';
  }
  const walls = [];
  // vertical lines (constant x)
  for (let x = 0; x <= W; x++) {
    let run = null;
    for (let z = 0; z <= H; z++) {
      const a = z < H ? regionOf(x - 1, z) : null, b = z < H ? regionOf(x, z) : null;
      const isWall = z < H && a !== b && !doorAt.has('v:' + x + ':' + z);
      const sig = isWall ? a + b : null;
      if (run && sig !== run.sig) { walls.push({ ax: x, az: run.z0, bx: x, bz: z, left: run.a, right: run.b }); run = null; }
      if (isWall && !run) run = { sig, z0: z, a, b };
    }
  }
  for (let z = 0; z <= H; z++) {
    let run = null;
    for (let x = 0; x <= W; x++) {
      const a = x < W ? regionOf(x, z - 1) : null, b = x < W ? regionOf(x, z) : null;
      const isWall = x < W && a !== b && !doorAt.has('h:' + x + ':' + z);
      const sig = isWall ? a + b : null;
      if (run && sig !== run.sig) { walls.push({ ax: run.x0, az: z, bx: x, bz: z, left: run.a, right: run.b }); run = null; }
      if (isWall && !run) run = { sig, x0: x, a, b };
    }
  }
  // merge consecutive door edges of the same kind into one opening
  const doorList = [];
  const sorted = doors.map(d => { const [ax, p, q] = d.e.split(':'), v = ax === 'v'; return { axis: ax, a: +(v ? p : q), b: +(v ? q : p), kind: d.kind, room: d.room || null }; })
    .sort((m, n) => (m.axis + m.a + m.kind).localeCompare(n.axis + n.a + n.kind) || m.b - n.b);
  for (const d of sorted) {
    const last = doorList[doorList.length - 1];
    if (last && last.axis === d.axis && last.line === d.a && last.kind === d.kind && last.to === d.b) { last.to = d.b + 1; continue; }
    doorList.push({ axis: d.axis, line: d.a, from: d.b, to: d.b + 1, kind: d.kind, room: d.room });
  }
  for (const d of doorList) {
    d.w = d.to - d.from;
    if (d.axis === 'v') { d.x = d.line; d.z = (d.from + d.to) / 2; } else { d.x = (d.from + d.to) / 2; d.z = d.line; }
  }

  // ---- occupancy ----
  const occ = new Int16Array(NC).fill(-1), res = new Uint8Array(NC);
  const fixtures = [];
  const reserve = (x, z) => { if (inside(x, z)) res[ci(x, z)] = 1; };
  // both cells of every door
  for (const d of doors) {
    const [ax, p, q] = d.e.split(':').map((s, i) => i ? +s : s);
    if (ax === 'v') { reserve(p - 1, q); reserve(p, q); } else { reserve(p, q - 1); reserve(p, q); }
  }
  // spawn (7.1): inside the front door, 1 m apart, within 3 m
  const front = doorList.find(d => d.kind === 'front');
  const spawn = [];
  {
    let nx = 0, nz = 0;
    if (front.axis === 'v') nx = regionOf(front.line, Math.floor(front.z)) === 'f' ? 1 : -1;
    else nz = regionOf(Math.floor(front.x), front.line) === 'f' ? 1 : -1;
    const tx = nz !== 0 ? 1 : 0, tz = nx !== 0 ? 1 : 0;
    for (const j of [0, 1]) for (const s of [-0.5, 0.5]) {
      const px = front.x + nx * (0.8 + j) + tx * s, pz = front.z + nz * (0.8 + j) + tz * s;
      spawn.push({ x: px, z: pz });
      reserve(Math.floor(px), Math.floor(pz));
    }
    spawn.door = { x: front.x, z: front.z, nx, nz };
  }
  const startCell = ci(Math.floor(spawn[0].x), Math.floor(spawn[0].z));

  // connectivity: every free cell reachable from the spawn (through open edges and passable doors)
  const free = i => occ[i] < 0 && letter[i] !== '#';
  const stackBuf = new Int32Array(NC), seen = new Uint8Array(NC);
  function connected() {
    seen.fill(0);
    let n = 0, top = 0, total = 0;
    for (let i = 0; i < NC; i++) if (free(i) && letter[i] !== 'V') total++;
    stackBuf[top++] = startCell; seen[startCell] = 1;
    while (top) {
      const i = stackBuf[--top], x = i % W, z = (i / W) | 0;
      if (letter[i] !== 'V') n++;
      for (let d = 0; d < 4; d++) {
        const t = edgeType(x, z, d);
        if (t === 1 || t === 3) continue;
        const qx = x + DX[d], qz = z + DZ[d];
        if (!inside(qx, qz)) continue;
        const j = ci(qx, qz);
        if (seen[j] || !free(j)) continue;
        seen[j] = 1; stackBuf[top++] = j;
      }
    }
    return n === total;
  }
  // the vestibule is reached only through the closed front door; check it on its own
  function vestibuleOk() {
    const cells = []; for (let i = 0; i < NC; i++) if (letter[i] === 'V' && free(i)) cells.push(i);
    if (!cells.length) return true;
    seen.fill(0); let top = 0, n = 0;
    stackBuf[top++] = cells[0]; seen[cells[0]] = 1;
    while (top) {
      const i = stackBuf[--top], x = i % W, z = (i / W) | 0; n++;
      for (let d = 0; d < 4; d++) {
        if (edgeType(x, z, d) !== 0) continue;
        const j = ci(x + DX[d], z + DZ[d]);
        if (!seen[j] && free(j)) { seen[j] = 1; stackBuf[top++] = j; }
      }
    }
    return n === cells.length;
  }

  // footprint cells of a fixture of `cells` length along its local x
  function footprint(x, z, dir, cells) {
    const out = [];
    const [ax, az] = rot(dir, 1, 0);
    for (let k = 0; k < cells; k++) out.push([x + ax * k, z + az * k]);
    return out;
  }
  function facesOf(cellsXZ, dir, faces) {
    const out = [];
    for (const f of faces) {
      const d = (dir + f) & 3;
      for (const [x, z] of cellsXZ) out.push([x + DX[d], z + DZ[d], x, z, d]);
    }
    return out;
  }
  // try to place: all cells free and not reserved, same region; faces open, inside, free; keeps connectivity
  function tryPlace(kind, x, z, dir, zone, extra = {}) {
    const spec = FIX[kind];
    const cells = footprint(x, z, dir, spec.cells);
    const reg = regionOf(x, z);
    for (const [cx, cz] of cells) {
      if (!inside(cx, cz)) return -1;
      const i = ci(cx, cz);
      if (occ[i] >= 0 || res[i] || regionOf(cx, cz) !== reg) return -1;
    }
    for (let k = 1; k < cells.length; k++) {           // no wall between the cells of one fixture
      const [px, pz] = cells[k - 1], [qx, qz] = cells[k];
      const d = qx > px ? 1 : qx < px ? 3 : qz > pz ? 0 : 2;
      if (edgeType(px, pz, d) !== 0) return -1;
    }
    const fc = facesOf(cells, dir, extra.faces || spec.faces);
    for (const [fx, fz, cx, cz, d] of fc) {
      if (!inside(fx, fz) || edgeType(cx, cz, d) !== 0) return -1;
      if (occ[ci(fx, fz)] >= 0) return -1;
    }
    if (spec.mount === 'wall') {                        // its back must touch a wall (or a closed door)
      const back = (dir + 2) & 3;
      for (const [cx, cz] of cells) { const t = edgeType(cx, cz, back); if (t !== 1 && t !== 3) return -1; }
    }
    const idx = fixtures.length;
    for (const [cx, cz] of cells) occ[ci(cx, cz)] = idx;
    const ok = (reg === 'V' ? vestibuleOk() : connected());
    if (!ok) { for (const [cx, cz] of cells) occ[ci(cx, cz)] = -1; return -1; }
    for (const [fx, fz] of fc) res[ci(fx, fz)] = 1;
    const [ox, oz] = rot(dir, (spec.cells - 1) / 2, 0);
    fixtures.push({ i: idx, kind, cx: x + 0.5 + ox, cz: z + 0.5 + oz, cell: [x, z], cells: cells.map(([a, b]) => ci(a, b)), dir, zone, region: reg, v: extra.v || {}, section: extra.section || null, group: -1 });
    return idx;
  }
  // fixture directions that put its back against a wall; in a corner, the one whose wall runs on (more neighbours
  // along the fixture's own x with the same wall behind them) comes first, so lines turn the corner cleanly
  const wallDirs = (x, z, sameLetter = false) => {
    const out = [];
    for (let d = 0; d < 4; d++) { const t = edgeType(x, z, (d + 2) & 3); if (t === 1) out.push(d); }
    if (out.length < 2) return out;
    const L0 = letter[ci(x, z)];
    const score = d => {
      let n = 0;
      for (const s of [1, -1]) {
        const [ox, oz] = rot(d, s, 0), qx = x + ox, qz = z + oz;
        if (!inside(qx, qz) || (sameLetter && letter[ci(qx, qz)] !== L0)) continue;
        if (edgeType(qx, qz, (d + 2) & 3) === 1) n++;
      }
      return n;
    };
    return out.sort((a, b) => score(b) - score(a) || a - b);
  };

  // ---- fixed zones on the open floor ----
  const cellsOf = L => { const o = []; for (let i = 0; i < NC; i++) if (letter[i] === L) o.push([i % W, (i / W) | 0]); return o; };
  const bbox = cs => { let x0 = 1e9, z0 = 1e9, x1 = -1, z1 = -1; for (const [x, z] of cs) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); } return { x0, z0, x1, z1 }; };

  // fridge wall (R2)
  for (const [x, z] of cellsOf('F')) { for (const d of wallDirs(x, z, true)) if (tryPlace('fridge', x, z, d, 'F') >= 0) break; }

  // cashier (R8): counter row on the side away from the outer wall, gap next to the backroom door
  {
    const cs = cellsOf('C');
    if (cs.length) {
      const b = bbox(cs);
      const back = doorList.find(d => d.kind === 'backroom');
      const gapX = back && back.axis === 'v' && back.line > b.x1 ? b.x1 : b.x0;
      const row = b.z1, wallRow = b.z0;
      const counterXs = []; for (let x = b.x0; x <= b.x1; x++) if (x !== gapX) counterXs.push(x);
      counterXs.sort((p, q) => Math.abs(q - gapX) - Math.abs(p - gapX));
      counterXs.forEach((x, k) => tryPlace(k === 0 ? 'impulse' : k === 1 ? 'till' : 'counter', x, row, 0, 'C'));
      reserve(gapX, row);
      const cageX = counterXs[0];
      tryPlace('cage', cageX, wallRow, 0, 'C', { section: 'spirits' });
      for (const [x, z] of cs) if (occ[ci(x, z)] < 0) reserve(x, z);
    }
  }
  // bakery and grill (R5): along its wall
  {
    const cs = cellsOf('B');
    if (cs.length) {
      const b = bbox(cs);
      for (let x = b.x0; x <= b.x1; x++) {
        const kind = x === b.x1 ? 'coffee' : x === b.x0 + 1 ? 'grill' : 'bread';
        for (const d of wallDirs(x, b.z0)) if (tryPlace(kind, x, b.z0, d, 'B', { section: 'bakery' }) >= 0) break;
      }
      for (const [x, z] of cs) if (occ[ci(x, z)] < 0) reserve(x, z);
    }
  }
  // produce island (R6): wooden crate stands facing out of the island
  for (const [x, z] of cellsOf('P')) {
    for (const d of [0, 2, 1, 3]) {
      const nx = x + DX[d], nz = z + DZ[d];
      if (inside(nx, nz) && letter[ci(nx, nz)] !== 'P' && tryPlace('crate', x, z, d, 'P', { section: 'produce' }) >= 0) break;
    }
  }
  // shelf lines from the plan (S): gondolas, faces across the line
  let sParity = 1;
  {
    const ss = cellsOf('S');
    if (ss.length) sParity = ss[0][0] % 2;
    for (const [x, z] of ss) {
      const vertical = (inside(x, z + 1) && letter[ci(x, z + 1)] === 'S') || (inside(x, z - 1) && letter[ci(x, z - 1)] === 'S');
      tryPlace('gondola', x, z, vertical ? 1 : 0, 'S');
    }
  }

  // ---- walled rooms ----
  for (const L of ['V', 'Z', 'W', 'R', 'D', 'K']) {
    const cs = cellsOf(L);
    if (!cs.length) continue;
    const rec = RECIPES[L];
    // wall candidates grouped by wall side, longest side first, ordered along the wall
    const bySide = [[], [], [], []];
    for (const [x, z] of cs) for (const d of wallDirs(x, z)) bySide[d].push([x, z]);
    const order = [0, 1, 2, 3].sort((a, b) => bySide[b].length - bySide[a].length || a - b);
    let k = 0;
    for (const d of order) {
      const list = bySide[d].sort((p, q) => (d === 0 || d === 2) ? p[0] - q[0] : p[1] - q[1]);
      for (const [x, z] of list) {
        if (k >= rec.wall.length && rec.wall[rec.wall.length - 1] !== null) break;
        const kind = rec.wall[Math.min(k, rec.wall.length - 1)] || rec.wall[rec.wall.length - 2];
        if (tryPlace(kind, x, z, d, L) >= 0) k++;
      }
    }
    if (rec.interior) {
      const spec = FIX[rec.interior];
      const sortedCs = cs.slice().sort((p, q) => p[1] - q[1] || p[0] - q[0]);
      for (const [x, z] of sortedCs) for (const d of [0, 2, 1, 3]) {
        if (occ[ci(x, z)] >= 0) break;
        if (tryPlace(rec.interior, x, z, d, L) >= 0) break;
        if (spec.cells > 1 && tryPlace(rec.interior, x, z, (d + 1) & 3, L) >= 0) break;
      }
    }
  }

  // ---- fill the open floor (7.4 fill rule) ----
  const floorCell = i => letter[i] === '.' || letter[i] === 'H';
  // 1) wall shelves along every wall, H cells included
  for (let i = 0; i < NC; i++) {
    if (!floorCell(i) || occ[i] >= 0) continue;
    const x = i % W, z = (i / W) | 0;
    for (const d of wallDirs(x, z)) if (tryPlace('shelf', x, z, d, letter[i] === 'H' ? 'H' : '.') >= 0) break;
  }
  // 2) gondola runs in every other column (same parity as the plan's shelf lines), cross aisle after RUN_MAX
  const runLen = (x, z) => {
    let n = 0;
    for (let zz = z - 1; zz >= 0 && occ[ci(x, zz)] >= 0 && fixtures[occ[ci(x, zz)]].kind === 'gondola' && fixtures[occ[ci(x, zz)]].dir === 1; zz--) n++;
    for (let zz = z + 1; zz < H && occ[ci(x, zz)] >= 0 && fixtures[occ[ci(x, zz)]].kind === 'gondola' && fixtures[occ[ci(x, zz)]].dir === 1; zz++) n++;
    return n;
  };
  for (let x = 0; x < W; x++) {
    if (x % 2 !== sParity) continue;
    for (let z = 0; z < H; z++) {
      const i = ci(x, z);
      if (!floorCell(i) || occ[i] >= 0 || res[i]) continue;
      if (runLen(x, z) + 1 > RUN_MAX) continue;
      tryPlace('gondola', x, z, 1, letter[i] === 'H' ? 'H' : '.');
    }
  }
  // 3) end caps at gondola run ends that look onto a free cell
  for (const f of fixtures) {
    if (f.kind !== 'gondola') continue;
    const [x, z] = f.cell;
    for (const e of [1, -1]) {
      const [ox, oz] = rot(f.dir, e, 0);
      const nx = x + ox, nz = z + oz;
      if (!inside(nx, nz)) continue;
      const j = ci(nx, nz);
      if (occ[j] >= 0) { const g = fixtures[occ[j]]; if (g.kind === 'gondola' && g.dir === f.dir) continue; }
      if (occ[j] >= 0 || edgeType(x, z, ox === 1 ? 1 : ox === -1 ? 3 : oz === 1 ? 0 : 2) !== 0) continue;
      if (f.v.end) continue;
      f.v = { end: e };
      res[j] = 1;
    }
  }
  // 4) floor displays on what is left (bins, stands, promo stands, glass cases), each keeps one aisle side
  {
    const left = [];
    for (let i = 0; i < NC; i++) if (floorCell(i) && occ[i] < 0 && !res[i]) left.push(i);
    rFix.shuffle(left);
    const cap = Math.ceil(left.length * 0.45);
    let n = 0;
    for (const i of left) {
      if (n >= cap) break;
      const x = i % W, z = (i / W) | 0;
      const dirs = [0, 1, 2, 3].filter(d => { const nx = x + DX[d], nz = z + DZ[d]; return inside(nx, nz) && edgeType(x, z, d) === 0 && occ[ci(nx, nz)] < 0 && res[ci(nx, nz)]; });
      if (!dirs.length) continue;
      if (tryPlace('stand', x, z, dirs[0], letter[i] === 'H' ? 'H' : '.') >= 0) n++;
    }
  }

  // ---- sections (7.5.3) ----
  const mood = MOODS[moodKey];
  const mul = s => mood.mul[s] || 1;
  const groups = [];
  const newGroup = (section, list, kind) => { const g = { i: groups.length, section, kind, fx: list.map(f => f.i) }; for (const f of list) { f.group = g.i; f.section = section; } groups.push(g); return g; };
  // floor deck: sections that live on the open floor, by weight x mood; drawn without repeats until it runs out
  const floorSecs = Object.keys(SECTIONS).filter(s => {
    const S = SECTIONS[s];
    if (S.floor > 0) return true;
    return S.floorIfNoRoom && !has(S.floorIfNoRoom);
  });
  const floorW = s => (SECTIONS[s].floor || SECTIONS[s].floorW || 1) * mul(s);
  let deck = [];
  const drawSec = (avoid) => {
    if (!deck.length) deck = floorSecs.slice();
    let pool = deck.filter(s => s !== avoid);
    if (!pool.length) pool = deck;
    const s = rSec.weighted(pool, floorW);
    deck.splice(deck.indexOf(s), 1);
    return s;
  };
  const byKind = k => fixtures.filter(f => f.kind === k);
  // fridges: dairy, and drinks too when there is no drinks room
  {
    const fr = byKind('fridge').sort((a, b) => a.cz - b.cz || a.cx - b.cx);
    if (!has('D') && fr.length > 1) {
      const half = Math.ceil(fr.length / 2);
      newGroup('dairy', fr.slice(0, half), 'fridge'); newGroup('drinks', fr.slice(half), 'fridge');
    } else if (fr.length) newGroup('dairy', fr, 'fridge');
  }
  const fixedZone = (pred, section, kind) => { const l = fixtures.filter(pred); if (l.length) newGroup(section, l, kind); };
  fixedZone(f => f.zone === 'R' && !FIX[f.kind].fixed, 'frozen', 'freezer');
  fixedZone(f => f.zone === 'B' && !FIX[f.kind].fixed, 'bakery', 'bakery');
  fixedZone(f => f.zone === 'P', 'produce', 'produce');
  fixedZone(f => f.kind === 'impulse', 'snacks', 'impulse');
  fixedZone(f => f.kind === 'cage', 'spirits', 'cage');
  fixedZone(f => f.zone === 'K' && !FIX[f.kind].fixed, 'backstock', 'store');
  {
    const dw = fixtures.filter(f => f.zone === 'D' && f.kind === 'shelf').sort((a, b) => a.dir - b.dir || a.cx - b.cx || a.cz - b.cz);
    const ns = dw.length >= 3 ? Math.max(1, Math.round(dw.length / 3)) : 0;
    if (ns) newGroup('spirits', dw.slice(dw.length - ns), 'wall');
    if (dw.length - ns > 0) newGroup('drinks', dw.slice(0, dw.length - ns), 'wall');
    const pl = fixtures.filter(f => f.zone === 'D' && f.kind === 'pallet');
    if (pl.length) newGroup('drinks', pl, 'pallet');
  }
  // open-floor wall shelves: runs along one wall, cut into chunks of 2-4
  {
    const ws = fixtures.filter(f => f.kind === 'shelf' && (f.zone === '.' || f.zone === 'H'));
    const key = f => f.dir + ':' + (f.dir % 2 === 0 ? f.cell[1] : f.cell[0]);
    const lines = new Map();
    for (const f of ws) { const k = key(f); if (!lines.has(k)) lines.set(k, []); lines.get(k).push(f); }
    const runs = [];
    for (const k of [...lines.keys()].sort()) {
      const l = lines.get(k).sort((a, b) => a.cx - b.cx || a.cz - b.cz);
      let cur = [];
      for (const f of l) {
        const p = cur[cur.length - 1];
        const adj = p && Math.abs(p.cx - f.cx) + Math.abs(p.cz - f.cz) <= 1.01 && (p.zone === 'H') === (f.zone === 'H');
        if (p && !adj) { runs.push(cur); cur = []; }
        cur.push(f);
      }
      if (cur.length) runs.push(cur);
    }
    let prev = null;
    for (const run of runs) {
      if (run[0].zone === 'H') { newGroup('hardware', run, 'wall'); continue; }
      let i = 0;
      while (i < run.length) {
        let n = Math.min(run.length - i, rSec.int(2, 4));
        if (run.length - i - n === 1) n++;
        const s = drawSec(prev); prev = s;
        newGroup(s, run.slice(i, i + n), 'wall');
        i += n;
      }
    }
  }
  // gondola runs: one section per run
  {
    const gs = fixtures.filter(f => f.kind === 'gondola').sort((a, b) => a.cx - b.cx || a.cz - b.cz);
    const done = new Set();
    let prev = null;
    for (const f of gs) {
      if (done.has(f.i)) continue;
      const run = [f]; done.add(f.i);
      const [ox, oz] = rot(f.dir, 1, 0);
      for (const sgn of [1, -1]) {
        let [x, z] = f.cell;
        for (;;) {
          x += ox * sgn; z += oz * sgn;
          const j = inside(x, z) ? occ[ci(x, z)] : -1;
          if (j < 0 || done.has(j) || fixtures[j].kind !== 'gondola' || fixtures[j].dir !== f.dir) break;
          run.push(fixtures[j]); done.add(j);
        }
      }
      const forced = run.every(g => g.zone === 'H') ? 'hardware' : null;
      const s = forced || drawSec(prev); prev = s;
      newGroup(s, run, 'gondola');
    }
  }
  // floor displays: section and real kind (bin for bats and balls, glass case for tech, promo stand sometimes)
  {
    const st = fixtures.filter(f => f.kind === 'stand').sort((a, b) => a.cz - b.cz || a.cx - b.cx);
    let produceLeft = has('P') ? 0 : 3;
    for (const f of st) {
      let s, kind;
      if (produceLeft > 0) { s = 'produce'; kind = 'crate'; produceLeft--; }
      else {
        s = f.zone === 'H' ? 'hardware' : drawSec(null);
        const its = ITEMS.filter(it => it.section === s && !it.rare);
        const binOk = its.filter(it => fits(it, { kind: 'bin', w: 0.74, d: 0.54, h: 0.45, sec: s })).length >= 2;
        const caseOk = its.filter(it => fits(it, { kind: 'case', w: 0.3, d: 0.5, h: 0.3, sec: s })).length >= 2;
        const r = rFix.float();
        kind = caseOk && r < 0.6 ? 'case' : binOk && r < 0.5 ? 'bin' : r < 0.75 ? 'stand' : 'promo';
      }
      f.kind = kind;
      newGroup(s, [f], 'floor');
    }
  }
  // wall kinds by section: pegboards for hanging things, phone walls, pallet racks for big boxes
  const secHas = (s, pred) => ITEMS.filter(it => it.section === s && !it.rare && pred(it)).length;
  const hangN = s => secHas(s, it => SHAPES[it.shape].hang && it.len <= 0.6);
  const bigN = s => secHas(s, it => BIG[it.shape]);
  const wallRuns = [];
  for (const g of groups) {
    if (g.kind !== 'wall') continue;
    const fs = g.fx.map(i => fixtures[i]).filter(f => f.kind === 'shelf' && (f.zone === '.' || f.zone === 'H'));
    if (!fs.length) continue;
    wallRuns.push({ g, fs });
    const s = g.section;
    if (s === 'hardware') { fs.forEach((f, k) => { f.kind = k % 3 === 0 ? 'peg' : k % 3 === 2 ? 'bigrack' : 'shelf'; }); continue; }
    if (s === 'tech') { fs[0].kind = 'phonewall'; if (fs.length >= 3) fs[fs.length - 1].kind = 'bigrack'; continue; }
    if (fs.length >= 2 && hangN(s) >= 1) fs[0].kind = 'peg';
    if (fs.length >= 2 && bigN(s) >= 1 && (fs.length >= 3 || fs[0].kind === 'shelf')) fs[fs.length - 1].kind = 'bigrack';
  }
  // the lucky weapon rack (7.4): one 15% roll per round, on a Hardware or Sport wall
  if (rFix.chance(0.15)) {
    const runs = wallRuns.filter(r => r.g.section === 'hardware' || r.g.section === 'sport');
    if (runs.length) {
      const r = rFix.pick(runs), f = r.fs[r.fs.length > 1 ? 1 : 0];
      f.kind = 'weaponrack'; f.weaponRack = true;
    }
  }

  // walls are 15 cm thick, half of that inside the cell: what stands or hangs on a wall moves out by that half,
  // else its back (pegboard, fridge inside) is buried in the wall
  for (const f of fixtures) if (FIX[f.kind].mount === 'wall') {
    // a side wall is as thick: in a corner the furniture gets narrower by that much (f.sx = scale of its own x)
    const side = s => { const [ax, az] = rot(f.dir, s, 0), d = [0, 1, 2, 3].find(k => DX[k] === ax && DZ[k] === az); return edgeType(f.cell[0], f.cell[1], d) !== 0 ? 0.075 : 0; };
    const a = side(-1), b = side(1), [ox, oz] = rot(f.dir, (a - b) / 2, 0.075);
    if (a || b) f.sx = 1 - a - b;
    f.cx += ox; f.cz += oz;
  }

  // ---- slots ----
  const slots = [];
  for (const f of fixtures) {
    const spec = FIX[f.kind];
    f.slots = [];
    if (spec.fixed || !spec.slots) continue;
    if (!f.section) newGroup(drawSec(null), [f], 'floor');          // safety: every stock fixture has a section
    for (const s of spec.slots(f.v)) {
      const sx = f.sx || 1, [ox, oz] = rot(f.dir, s.x * sx, s.z);
      const sec = f.weaponRack ? 'weapons' : spec.promo || s.endcap ? null : f.section;
      slots.push({
        id: slots.length, fx: f.i, kind: s.kind, w: +(s.w * sx).toFixed(4), d: s.d, h: s.h, level: s.level,
        x: f.cx + ox, y: s.y, z: f.cz + oz, yaw: (f.dir + s.dir) & 3,
        sec, promo: !!(spec.promo || s.endcap), it: -1, count: 0, max: 0, price: 0,
      });
      f.slots.push(slots.length - 1);
    }
  }
  // promo and end-cap slots: one random floor section per fixture
  for (const f of fixtures) {
    const ps = f.slots.map(i => slots[i]).filter(s => s.sec === null);
    if (!ps.length) continue;
    const s = drawSec(f.section);
    for (const sl of ps) sl.sec = s;
    f.promoSection = s;
  }

  // ---- item draw (7.5.2, per section: quota by slot share) ----
  const secSlots = new Map();
  for (const s of slots) { if (!secSlots.has(s.sec)) secSlots.set(s.sec, []); secSlots.get(s.sec).push(s); }
  const secOrder = [...secSlots.keys()].sort();
  const candidates = {};
  for (const sec of secOrder) {
    let list = sec === 'backstock'
      ? ITEMS.filter(it => it.section !== 'weapons' && it.section !== 'produce' && it.section !== 'frozen' && it.section !== 'dairy' && it.section !== 'crafted')
      : ITEMS.filter(it => it.section === sec);
    if (sec !== 'weapons') list = list.filter(it => !it.rare || !rItem.chance(0.9));
    const kinds = new Map();
    for (const s of secSlots.get(sec)) kinds.set(s.kind + s.w + s.d + s.h, s);
    candidates[sec] = list.filter(it => {
      if (it.grillOnly) return [...kinds.values()].some(s => s.kind === 'grill');
      return [...kinds.values()].some(s => fits(it, s));
    });
  }
  const totalSlots = slots.length;
  const chosen = new Set();
  for (const sec of secOrder) {
    const ss = secSlots.get(sec), cand = candidates[sec];
    if (!cand.length) continue;
    let q = sec === 'weapons' ? ss.length : Math.round(N * ss.length / totalSlots);
    q = Math.max(1, Math.min(cand.length, q));
    const drawn = rItem.drawDistinct(cand, q, it => it.weight);
    const sumW = drawn.reduce((a, it) => a + it.weight, 0);
    const queue = [];
    for (const it of drawn) {
      const r = Math.max(1, Math.round(ss.length * it.weight / sumW));
      for (let k = 0; k < r; k++) queue.push(it);
    }
    for (const s of ss) {
      let pick = -1;
      for (let k = 0; k < queue.length; k++) if (fits(queue[k], s)) { pick = k; break; }
      let it;
      if (pick >= 0) { it = queue[pick]; queue.splice(pick, 1); }
      else {
        const ok = drawn.filter(t => fits(t, s));
        it = ok.length ? rItem.weighted(ok, t => t.weight) : null;
        if (!it) { const ok2 = cand.filter(t => fits(t, s)); it = ok2.length ? rItem.weighted(ok2, t => t.weight) : null; }
      }
      if (!it) continue;
      const p = pileFor(it, s);
      s.it = it.idx; s.max = p.cap; s.ori = p.ori;
      s.count = s.kind === 'hook' || s.kind === 'case' || s.kind === 'rack' ? 1 : rCount.int(Math.min(3, p.cap), p.cap);
      s.price = s.promo ? Math.max(1, Math.round(it.price * 0.8)) : it.price;
      chosen.add(it.idx);
    }
  }
  // drop empty slots, renumber
  const keep = slots.filter(s => s.it >= 0);
  keep.forEach((s, i) => { s.id = i; });
  for (const f of fixtures) f.slots = [];
  for (const s of keep) fixtures[s.fx].slots.push(s.id);

  // fill ratio (for tests and tuning): occupied floor cells / floor cells
  let fl = 0, fo = 0;
  for (let i = 0; i < NC; i++) if (!WALLED.has(letter[i])) { fl++; if (occ[i] >= 0) fo++; }

  return {
    v: GEN_VERSION, seed, tier: tierKey, plan: planKey, N, distinct: chosen.size, mood: moodKey, present,
    w: W, h: H, letter, walls, doors: doorList, fixtures, slots: keep, groups, spawn, fill: fo / fl,
    occ: Array.from(occ), res: Array.from(res),
  };
}

// does the item fit this slot (shape rules + real size)?
export function fits(it, s) {
  if (it.grillOnly !== (s.kind === 'grill')) return false;
  if (s.sec === 'weapons' && it.section !== 'weapons') return false;
  const k = s.kind;
  if (k === 'rack') return it.section === 'weapons' && !!pileFor(it, s);
  if (it.section === 'weapons') return false;            // weapons only on the lucky rack
  const sh = SHAPE_FLAGS(it);
  if (k === 'pallet') { if (!sh.bulk) return false; }
  else if (sh.bulk) return false;
  if (k === 'shelf' && !sh.shelf) return false;
  if (k === 'hook' && (!sh.hang || it.len > 0.6)) return false;
  if (k === 'bin' && !(sh.bin || it.section === 'produce')) return false;
  if (k === 'crate' && it.section !== 'produce') return false;
  if (k === 'big' && !BIG[it.shape]) return false;
  if (k === 'case' && !(it.price >= 1000 && CASE[it.shape])) return false;
  return !!pileFor(it, s);
}
const BIG = { appl: 1, bigbox: 1, tvbox: 1, bigsack: 1, fbox: 1 };
const CASE = { device: 1, blister: 1, box: 1, sbox: 1, flat: 1, fbox: 1 };
function SHAPE_FLAGS(it) { return SHAPES[it.shape]; }

// compact text of the slot list, for the "same seed -> same layout" test (21.2 test 3)
export function layoutDigest(L) {
  let s = L.plan + '|' + L.mood + '|' + L.fixtures.length + '|';
  for (const sl of L.slots) s += sl.it + ',' + sl.count + ',' + sl.x.toFixed(3) + ',' + sl.z.toFixed(3) + ';';
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return (h >>> 0).toString(16) + ':' + L.slots.length;
}
