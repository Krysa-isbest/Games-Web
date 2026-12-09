// Bots walk the ship the way players do (player.js collides / moveInShip): a body 0.6 m wide with 1.8 m of
// headroom, stepping up one or two blocks (stairs, a raised deck, a sill) but never over a railing, and
// dropping at most 1 m. A* over the ship's blocks finds the way, then the path is pulled straight where it can.
import * as THREE from 'three';
import { VS, T } from './ship.js';

const TALL = 9;              // cells of headroom: 1.8 m (the player is 1.7 m)
const UP = 2, DOWN = 5;      // step up 1-2 blocks, drop up to 5 (1 m)
const MAX_NODES = 30000;     // give up after this many (there's no way there)
const GREED = 1.4;           // the search leans towards the goal (a little longer way, far fewer nodes; pulled straight after)
const PULL = 40;             // pull the path straight over at most this many cells at a time

// one search: block lookups are remembered while it runs (0 = not asked yet, 1 = clear, 2 = blocked);
// `col` = null: no memory, for one-off checks
const ctx = (s, memo = true) => ({ s, col: memo ? new Uint8Array(s.nx * s.ny * s.nz) : null });
function colClear(c, i, k, j0) {
  const s = c.s;
  if (j0 < 0) return false;
  if (i < 0 || k < 0 || i >= s.nx || k >= s.nz || j0 >= s.ny) return true;     // outside the grid is open air (and has no key of its own)
  const key = j0 + s.ny * (i + s.nx * k);
  const m = c.col ? c.col[key] : 0;
  if (m) return m === 1;
  let v = true;
  for (let j = j0; j < j0 + TALL; j++) if (s.get(i, j, k)) { v = false; break; }
  if (c.col) c.col[key] = v ? 1 : 2;
  return v;
}
// does the body fit with its feet on cell row j0, centred on column (ci, ck)? (3 x 3 columns = 0.6 m)
function fits(c, ci, ck, j0) {
  for (let dk = -1; dk <= 1; dk++) for (let di = -1; di <= 1; di++) if (!colClear(c, ci + di, ck + dk, j0)) return false;
  return true;
}
// something to stand on under the body (like the player, any block under the footprint will do)
function floored(c, ci, ck, j0) {
  for (let dk = -1; dk <= 1; dk++) for (let di = -1; di <= 1; di++) if (c.s.get(ci + di, j0 - 1, ck + dk)) return true;
  return false;
}
function hasRail(c, ci, ck, j0) {
  const s = c.s;
  for (let j = j0; j < j0 + TALL; j++) for (let dk = -1; dk <= 1; dk++) for (let di = -1; di <= 1; di++) if (s.get(ci + di, j, ck + dk) === T.RAIL) return true;
  return false;
}
// from (fi, fk) at feet row j, one step sideways into (ci, ck): the row the feet end up on, or -1
function land(c, fi, fk, ci, ck, j) {
  if (fits(c, ci, ck, j)) {
    for (let d = 0; d <= DOWN; d++) if (floored(c, ci, ck, j - d)) return j - d;
    return -1;                                         // a longer drop (a hold hatch, over the side)
  }
  if (hasRail(c, ci, ck, j)) return -1;                // never step over a railing
  for (let up = 1; up <= UP; up++) {
    const jj = j + up;
    if (fits(c, ci, ck, jj) && fits(c, fi, fk, jj) && floored(c, ci, ck, jj)) return jj;
  }
  return -1;
}
const cellX = (s, x) => Math.floor(x / VS + s.nx / 2), cellZ = (s, z) => Math.floor(z / VS + s.nz / 2);
// a body's middle column must be inside the grid with a column either side (a key of a cell outside it would be
// the same number as a real cell on the far side of the ship: the path jumped across the deck)
const inGrid = (s, i, k) => i >= 1 && k >= 1 && i < s.nx - 1 && k < s.nz - 1;
// the nearest place around ship point p where the body fits and stands on something, within r cells
function nearestSpot(c, p, r) {
  const s = c.s, ci = cellX(s, p.x), ck = cellZ(s, p.z), cj = Math.round(p.y / VS);
  for (let rr = 0; rr <= r; rr++)
    for (let dk = -rr; dk <= rr; dk++) for (let di = -rr; di <= rr; di++) {
      if (Math.max(Math.abs(di), Math.abs(dk)) !== rr || !inGrid(s, ci + di, ck + dk)) continue;       // the ring only
      for (const dj of [0, 1, -1, 2, -2]) if (fits(c, ci + di, ck + dk, cj + dj) && floored(c, ci + di, ck + dk, cj + dj)) return { i: ci + di, k: ck + dk, j: cj + dj };
    }
  return null;
}

// a small binary heap (lowest f first)
class Heap {
  constructor() { this.f = []; this.v = []; }
  get size() { return this.f.length; }
  push(f, v) {
    const F = this.f, V = this.v; let n = F.length; F.push(f); V.push(v);
    while (n > 0) { const p = (n - 1) >> 1; if (F[p] <= f) break; F[n] = F[p]; V[n] = V[p]; n = p; }
    F[n] = f; V[n] = v;
  }
  pop() {
    const F = this.f, V = this.v, top = V[0], lf = F.pop(), lv = V.pop(), N = F.length;
    if (N) {
      let n = 0;
      for (;;) {
        let m = 2 * n + 1; if (m >= N) break;
        if (m + 1 < N && F[m + 1] < F[m]) m++;
        if (F[m] >= lf) break;
        F[n] = F[m]; V[n] = V[m]; n = m;
      }
      F[n] = lf; V[n] = lv;
    }
    return top;
  }
}
const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];

// straight from cell a to cell b at the same height, with the body fitting and standing all the way? Every cell a
// point moving from a's middle to b's middle passes through is checked (grid traversal; at an exact corner both
// side cells), so a walking bot checking each step (bodyFits) never finds one that wasn't.
function clearLine(c, a, b) {
  if (a[2] !== b[2]) return false;
  const j = a[2], ok = (i, k) => fits(c, i, k, j) && floored(c, i, k, j);
  const dx = b[0] - a[0], dz = b[1] - a[1], si = Math.sign(dx), sk = Math.sign(dz);
  const tdx = si ? 1 / Math.abs(dx) : Infinity, tdz = sk ? 1 / Math.abs(dz) : Infinity;
  let i = a[0], k = a[1], tx = tdx * 0.5, tz = tdz * 0.5;
  for (let n = 0; (i !== b[0] || k !== b[1]) && n < 4 * PULL; n++) {
    if (Math.abs(tx - tz) < 1e-9) {                     // through a corner: the cells either side too
      if (!ok(i + si, k) || !ok(i, k + sk)) return false;
      i += si; k += sk; tx += tdx; tz += tdz;
    } else if (tx < tz) { i += si; tx += tdx; } else { k += sk; tz += tdz; }
    if (!ok(i, k)) return false;
  }
  return true;
}

// A search for the way from ship point `from` to ship point `to`. It runs a little each frame (stepPath), so a
// long way round on a big ship (up to ~70 ms on the cruise ship) never stalls a frame: the bot just sets off a
// moment later.
export function startPath(s, from, to) {
  const c = ctx(s);
  const a = nearestSpot(c, from, 4), b = nearestSpot(c, to, 5);
  if (!a || !b) return { fail: true };
  const st = { s, c, a, b, to: to.clone(), g: new Map(), par: new Map(), done: new Set(), open: new Heap(), n: 0 };
  const k0 = pkey(s, a.i, a.k, a.j);
  st.g.set(k0, 0); st.par.set(k0, -1); st.open.push(GREED * hGoal(b, a.i, a.k, a.j), k0);
  return st;
}
const pkey = (s, i, k, j) => j + s.ny * (i + s.nx * k);
const hGoal = (b, i, k, j) => { const dx = Math.abs(i - b.i), dz = Math.abs(k - b.k); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz) + Math.abs(j - b.j) * 0.3; };
// work on it for up to `ms`: the path (a list of ship-space points, feet), false = there's no way, null = not done yet
export function stepPath(st, ms = 2.5) {
  if (st.fail) return false;
  const { s, c, b, g, par, done, open } = st, nx = s.nx, ny = s.ny, t0 = performance.now();
  while (open.size) {
    const cur = open.pop();
    if (done.has(cur)) continue;
    done.add(cur);
    const j = cur % ny, t = (cur - j) / ny, i = t % nx, k = (t - i) / nx;
    if (Math.abs(i - b.i) <= 1 && Math.abs(k - b.k) <= 1 && Math.abs(j - b.j) <= 2) return finish(st, cur);
    if (++st.n > MAX_NODES) return false;
    const gc = g.get(cur);
    for (const [dx, dz, w] of DIRS) {
      const ni = i + dx, nk = k + dz;
      if (!inGrid(s, ni, nk)) continue;
      if (dx && dz && (land(c, i, k, ni, k, j) < 0 || land(c, i, k, i, nk, j) < 0)) continue;     // no cutting corners
      const nj = land(c, i, k, ni, nk, j);
      if (nj < 0) continue;
      const nkey = pkey(s, ni, nk, nj), ng = gc + w + Math.abs(nj - j) * 0.3;
      if (done.has(nkey) || ng >= (g.get(nkey) ?? Infinity)) continue;
      g.set(nkey, ng); par.set(nkey, cur); open.push(ng + GREED * hGoal(b, ni, nk, nj), nkey);
    }
    if ((st.n & 31) === 0 && performance.now() - t0 > ms) return null;
  }
  return false;
}
// all at once (tests, one-off use)
export function findPath(s, from, to) {
  const st = startPath(s, from, to);
  let r;
  while ((r = stepPath(st, Infinity)) === null);
  return r || null;
}
function finish(st, end) {
  const { s, c, par, to } = st, nx = s.nx, ny = s.ny;
  const cells = [];
  for (let q = end; q !== -1; q = par.get(q)) { const j = q % ny, t = (q - j) / ny, i = t % nx; cells.push([i, (t - i) / nx, j]); }
  cells.reverse();
  // pull it straight: from each corner, as far ahead as a straight line stays clear
  const keep = [cells[0]];
  for (let p = 0; p < cells.length - 1;) {
    let q = p + 1;
    while (q + 1 < cells.length && q + 1 - p <= PULL && clearLine(c, cells[p], cells[q + 1])) q++;
    keep.push(cells[q]); p = q;
  }
  // the first point is the middle of the start cell, so every straight stretch runs middle to middle (as checked);
  // from the real spot to it is a move inside one cell
  const out = keep.map(([i, k, j]) => new THREE.Vector3(s.xOf(i), j * VS, s.zOf(k)));
  // finish exactly on the spot asked for (in the last cell), if that's where the search ended
  const last = out[out.length - 1];
  if (cellX(s, last.x) === cellX(s, to.x) && cellZ(s, last.z) === cellZ(s, to.z)) out.push(new THREE.Vector3(to.x, last.y, to.z));
  return out;
}

// is there room for the body at ship point p (feet row from y)? Used to check every step of a walk.
export function bodyFits(s, p, y) { return fits(ctx(s, false), cellX(s, p.x), cellZ(s, p.z), Math.round(y / VS)); }

// a bot placed inside a wall, a mount or a railing moves to the nearest free spot (within ~1.2 m)
export function fitSpot(s, lp) {
  const c = ctx(s, false), ci = cellX(s, lp.x), ck = cellZ(s, lp.z), cj = Math.round(lp.y / VS);     // a small search: no cache
  if (fits(c, ci, ck, cj) && floored(c, ci, ck, cj)) return lp;
  const n = nearestSpot(c, lp, 6);
  if (n) lp.set(s.xOf(n.i), n.j * VS, s.zOf(n.k));
  return lp;
}
