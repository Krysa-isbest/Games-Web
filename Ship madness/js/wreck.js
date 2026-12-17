// Wreckage (v0.6.13, remaster part 3). Looks only, the voxels stay the host's:
// - chunks: little islands of blocks that nothing holds any more (the host finds them, ship.js detach(), and
//   sends the list to guests as vox flag 3). Each one becomes a rigid piece that falls inside its ship (and can
//   land on a lower deck, tip over an edge, rest, then crumble), or drops over the side into the sea, where
//   wooden or small pieces float for a while and steel sinks. Pieces from a blast can be on fire.
// - break-up: a sinking ship can snap in two where its hull is weakest; both halves rear up as it goes down.
// - flotsam: planks and crates that come up when a ship has gone under.
import * as THREE from 'three';
import { G, rand, clamp, isGuest } from './state.js';
import { waveHeightFast } from './ocean.js';
import { FX, VOXEL } from './fx.js';
import { sfx } from './sfx.js';
import { launchRaft } from './lifeboat.js';

const VS = VOXEL;
const CHUNKS = [];
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const w1 = new THREE.Vector3(), w2 = new THREE.Vector3(), w3 = new THREE.Vector3(), wq = new THREE.Quaternion(), wm = new THREE.Matrix4(), wc = new THREE.Color();
const maxChunks = () => ((G.gibScale ?? 1) < 0.6 ? 8 : 18);

// the 18 neighbours of block n inside the grid: the ones sharing a face or an edge. Blocks touching along an edge
// look joined (a sloped hull is a staircase of them), so they hold each other up. (Every new ship is one piece
// this way; with faces only, 100-1200 hull blocks round each bow would count as loose.)
const NB18 = [];
for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) { const m = Math.abs(a) + Math.abs(b) + Math.abs(c); if (m && m <= 2) NB18.push(a, b, c); }
export function eachNb(s, n, cb) {
  const nx = s.nx, ny = s.ny, nz = s.nz, nxy = nx * ny, i = n % nx, j = ((n / nx) | 0) % ny, k = (n / nxy) | 0;
  for (let o = 0; o < NB18.length; o += 3) {
    const ii = i + NB18[o], jj = j + NB18[o + 1], kk = k + NB18[o + 2];
    if (ii < 0 || jj < 0 || kk < 0 || ii >= nx || jj >= ny || kk >= nz) continue;
    cb(ii + nx * (jj + ny * kk));
  }
}

// ---------- chunks ----------
// `cells` are already gone from the ship (their colours are still in its mesh). A guest gets all the pieces
// of one update in one list, so split it into connected pieces first.
// big = { side } for a half that snapped off (Part 9a): it leaves the ship at once, tips its broken end down
export function breakOff(s, cells, blast, big = null) {
  if (!G.scene || !cells.length || s.gone) return;
  const set = new Set(cells), seen = new Set();
  for (const c0 of cells) {
    if (seen.has(c0)) continue;
    const comp = [c0]; seen.add(c0);
    for (let q = 0; q < comp.length; q++) eachNb(s, comp[q], m => { if (set.has(m) && !seen.has(m)) { seen.add(m); comp.push(m); } });
    makeChunk(s, comp, blast, big && comp.length > 60 ? big : null);
  }
}

function makeChunk(s, comp, blast, big = null) {
  while (CHUNKS.length >= maxChunks()) crumble(CHUNKS.find(c => !c.big) || CHUNKS[0]);
  const n = comp.length;
  let cx = 0, cy = 0, cz = 0;
  const pos = comp.map(c => { const [i, j, k] = s.ijk(c); const p = [s.xOf(i), s.yOf(j), s.zOf(k)]; cx += p[0]; cy += p[1]; cz += p[2]; return p; });
  cx /= n; cy /= n; cz /= n;
  const fire = !!blast && (blast.fire ?? 0) > 0 && Math.random() < 0.55;
  const mesh = new THREE.InstancedMesh(s.mesh.geometry, s.mesh.material, n);
  mesh.castShadow = true; mesh.receiveShadow = true;
  let wood = 0, rad = 0;
  for (let q = 0; q < n; q++) {
    const p = pos[q];
    mesh.setMatrixAt(q, wm.makeTranslation(p[0] - cx, p[1] - cy, p[2] - cz));
    s.mesh.getColorAt(s.inst[comp[q]], wc);
    if (fire) wc.multiplyScalar(0.75);
    mesh.setColorAt(q, wc);
    if (s.isWood(comp[q])) wood++;
    rad = Math.max(rad, Math.hypot(p[0] - cx, p[1] - cy, p[2] - cz));
  }
  mesh.computeBoundingSphere();
  const g = new THREE.Group();
  g.add(mesh);
  g.position.set(cx, cy, cz);
  s.group.add(g);
  // collision corners: the blocks furthest out in 14 directions (8 diagonals, 6 axes)
  const samples = [], picked = new Set();
  for (const [dx, dy, dz] of [[1, 1, 1], [1, 1, -1], [1, -1, 1], [1, -1, -1], [-1, 1, 1], [-1, 1, -1], [-1, -1, 1], [-1, -1, -1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
    let best = 0, bd = -1e9;
    for (let q = 0; q < n; q++) { const p = pos[q], d = (p[0] - cx) * dx + (p[1] - cy) * dy * 1.01 + (p[2] - cz) * dz; if (d > bd) { bd = d; best = q; } }
    if (picked.has(best)) continue;
    picked.add(best);
    samples.push(new THREE.Vector3(pos[best][0] - cx, pos[best][1] - cy, pos[best][2] - cz));
  }
  // the first kick: away from the blast (in ship space); big pieces barely move
  const v = new THREE.Vector3(), w = new THREE.Vector3(), heavy = Math.sqrt(Math.max(1, n / 25));
  if (blast) {
    w1.set(blast.x, blast.y, blast.z).applyMatrix4(s.inv);
    v.set(cx - w1.x, cy - w1.y, cz - w1.z);
    v.multiplyScalar(rand(2, 5) / (v.length() || 1) / heavy);
    v.y += rand(1, 3) / heavy;
    w.set(rand(-3, 3), rand(-1.5, 1.5), rand(-3, 3)).divideScalar(heavy);
  } else w.set(rand(-0.5, 0.5), rand(-0.2, 0.2), rand(-0.5, 0.5));
  CHUNKS.push({
    g, mesh, s, local: true, st: 'fall', pos: g.position, q: g.quaternion, v, w, samples, n, rad, t: 0, still: 0, chk: 0,
    floats: wood / n > 0.4 || n < 40, burn: fire ? rand(4, 9) : 0, rest: rand(9, 14), life: rand(18, 30), sinkT: 0,
    prev: new THREE.Vector3(cx, cy, cz), landed: false,
  });
  if (big) {
    // a snapped-off half: the broken end dips first and it drifts away from the rest of the ship, then sinks
    // slowly (wood floats a while longer, as for any chunk)
    const c = CHUNKS[CHUNKS.length - 1];
    c.big = true; c.v.set(0, 0, big.side * 0.9); c.w.set(-big.side * 0.22, 0, rand(-0.06, 0.06));
    toWorld(c);
    c.st = 'float'; c.life = c.floats ? rand(10, 16) : rand(2.5, 4);
  }
  if (n > 20) { w1.set(cx, cy, cz); s.toWorld(w1); sfx.crash?.(w1); }
}

// turn by the angular velocity (in the frame the chunk lives in)
function spin(c, dt) {
  const a = c.w.length();
  if (a < 1e-4) return;
  wq.setFromAxisAngle(w3.copy(c.w).divideScalar(a), a * dt);
  c.q.premultiply(wq);
}
// is any corner sitting on (or just in) a block of its ship?
function touching(c, slack) {
  for (const o of c.samples) {
    w1.copy(o).applyQuaternion(c.q).add(c.pos);
    if (c.s.solidAt(w1.x, w1.y - VS * 0.5 - slack, w1.z)) return true;
  }
  return false;
}
// from the ship's frame to the world: keep where it is and how it moves (plus the ship's own speed)
function toWorld(c) {
  const s = c.s;
  c.g.updateMatrix();
  wm.multiplyMatrices(s.group.matrixWorld, c.g.matrix);
  wm.decompose(c.pos, c.q, w3);
  s.group.matrixWorld.decompose(w1, wq, w3);
  c.v.applyQuaternion(wq).add(s.velocity(w2));
  c.w.applyQuaternion(wq);
  c.g.parent?.remove(c.g);
  G.scene.add(c.g);
  c.local = false;
  if (c.st === 'rest') c.st = 'fall';
}

function localStep(c, dt) {
  const s = c.s;
  if (s.gone) return false;
  if (s.sinking || s.brk) { toWorld(c); return true; }
  if (c.t > c.rest + 8) { crumble(c); return true; }       // never settled (wedged somewhere): it falls apart anyway
  if (c.st === 'rest') {
    c.chk -= dt;
    if (c.chk <= 0) { c.chk = 0.35; if (!touching(c, 0.08)) { c.st = 'fall'; c.still = 0; } }
    if (c.t > c.rest) { crumble(c); return true; }
    return true;
  }
  // falling inside the ship's frame (the ship's rocking is ignored)
  c.v.y -= 9.8 * dt;
  c.prev.copy(c.pos);
  c.pos.addScaledVector(c.v, dt);
  spin(c, dt);
  let hits = 0, depth = 0, ax = 0, az = 0, wall = false;
  for (const o of c.samples) {
    w1.copy(o).applyQuaternion(c.q).add(c.pos);
    w1.y -= VS * 0.5;
    if (!s.solidAt(w1.x, w1.y, w1.z)) continue;
    const d = (Math.floor(w1.y / VS) + 1) * VS - w1.y;
    if (d > VS * 1.2) { wall = true; continue; }        // deep in: it ran into a wall, not onto a floor
    hits++; depth = Math.max(depth, d); ax += w1.x - c.pos.x; az += w1.z - c.pos.z;
  }
  if (wall) { c.pos.x = c.prev.x; c.pos.z = c.prev.z; c.v.x *= -0.3; c.v.z *= -0.3; }
  if (hits) {
    c.pos.y += depth;
    if (c.v.y < 0) c.v.y *= -0.15;
    const f = Math.exp(-6 * dt);
    c.v.x *= f; c.v.z *= f;
    c.w.multiplyScalar(Math.exp(-3 * dt));
    // resting on corners off to one side of its middle: it tips over that edge
    ax /= hits; az /= hits;
    c.w.x -= az * 6 * dt; c.w.z += ax * 6 * dt;
    if (!c.landed) {
      c.landed = true;
      if (c.n > 12) { w1.copy(c.pos); s.toWorld(w1); sfx.crash?.(w1); FX.dust(w1.x, w1.y, w1.z, wc.set('#8a8580')); }
    }
    if (c.v.lengthSq() < 0.25 && c.w.lengthSq() < 0.4 && (hits >= 2 || c.n < 6)) {
      c.still += dt;
      if (c.still > 0.5) { c.st = 'rest'; c.v.set(0, 0, 0); c.w.set(0, 0, 0); c.chk = 0.35; }
    }
  }
  // fell clear of the ship (over the side, or out through a hole in the bottom): on to the sea
  if (Math.abs(c.pos.x) > s.hw + 0.4 || Math.abs(c.pos.z) > s.hl + 0.4 || c.pos.y < -0.4) toWorld(c);
  return true;
}

function worldStep(c, dt) {
  const p = c.pos, sea = waveHeightFast(p.x, p.z);
  if (c.st === 'fall') {
    c.v.y -= 9.8 * dt;
    c.v.multiplyScalar(Math.exp(-0.15 * dt));
    p.addScaledVector(c.v, dt);
    spin(c, dt);
    if (p.y - c.rad * 0.3 < sea) {
      FX.splash(p.x, sea, p.z, clamp(Math.sqrt(c.n) * 0.15, 0.4, 2.2));
      if (c.n > 15) sfx.splash?.(p, clamp(c.n / 200, 0.3, 1));
      c.st = c.floats ? 'float' : 'sink';
      c.v.multiplyScalar(0.35); c.w.multiplyScalar(0.4);
      if (c.st === 'sink' && c.burn > 0) { c.burn = 0; for (let i = 0; i < 4; i++) FX.steam(p.x + rand(-0.4, 0.4), sea + 0.1, p.z + rand(-0.4, 0.4)); }
    }
  } else if (c.st === 'float') {
    // rides low in the water, drifts and settles (a big half sits where it was, deep in the water)
    if (c.big) { c.v.y += ((-0.25 - c.v.y) * 0.8) * dt; if (Math.random() < dt * 6) FX.foam(p.x + rand(-1, 1) * c.rad * 0.5, sea, p.z + rand(-1, 1) * c.rad * 0.5, 1.4); }
    else c.v.y += ((sea - c.rad * 0.25 - p.y) * 5 - c.v.y * 2.5) * dt;
    const dr = Math.exp(-0.5 * dt);
    c.v.x *= dr; c.v.z *= dr;
    c.w.multiplyScalar(Math.exp(-1.2 * dt));
    p.addScaledVector(c.v, dt);
    spin(c, dt);
    if (c.t > c.life) c.st = 'sink';
  } else {
    c.sinkT += dt;
    c.v.y += ((c.big ? -1.4 : c.floats ? -0.5 : -1.1) - c.v.y) * Math.min(1, dt * (c.big ? 0.5 : 1.5));
    const dr = Math.exp(-1.5 * dt);
    c.v.x *= dr; c.v.z *= dr;
    c.w.multiplyScalar(Math.exp((c.big ? -0.2 : -0.8) * dt));
    p.addScaledVector(c.v, dt);
    spin(c, dt);
    if (p.y > sea - 6 && Math.random() < dt * (c.big ? 14 : 4)) FX.bubbles(p.x + rand(-0.5, 0.5) * c.rad, p.y, p.z + rand(-0.5, 0.5) * c.rad, 3);
    if (p.y < sea - (c.big ? 12 + c.rad : 12) || c.sinkT > (c.big ? 24 : 16)) return false;
  }
  return true;
}

function burnFx(c, dt) {
  c.burn -= dt;
  if (c.st === 'sink') { c.burn = 0; return; }
  if (Math.random() < dt * Math.min(14, 4 + c.n * 0.2) * (G.fxScale ?? 1)) {
    const o = c.samples[(Math.random() * c.samples.length) | 0];
    w1.copy(o).applyQuaternion(c.q).add(c.pos);
    if (c.local) c.s.toWorld(w1);
    FX.fire(w1.x, w1.y + 0.1, w1.z, 0.8);
    if (Math.random() < 0.25) FX.smoke(w1.x, w1.y + 0.4, w1.z, 0.6, true);
  }
}

function dispose(c) {
  const i = CHUNKS.indexOf(c);
  if (i >= 0) CHUNKS.splice(i, 1);
  c.g.parent?.remove(c.g);
  c.mesh.dispose();
}
// a resting chunk (or the oldest when there are too many) falls apart into small debris
function crumble(c) {
  if (c.g.parent && !(c.local && c.s.gone)) {
    c.g.updateWorldMatrix(true, true);
    const m = c.mesh.matrixWorld, n = c.n, step = Math.max(1, Math.floor(n / 24));
    const vel = c.local ? c.s.velocity(w2) : null;
    for (let q = 0; q < n; q += step) {
      c.mesh.getMatrixAt(q, wm); wm.premultiply(m);
      w1.setFromMatrixPosition(wm);
      c.mesh.getColorAt(q, wc);
      FX.gibs(w1.x, w1.y, w1.z, wc, { n: 1, power: 0.25, ship: c.local ? c.s : null, vel, kind: c.floats ? 'wood' : 'steel' });
    }
  }
  dispose(c);
}

export function updateWreck(dt) {
  if (dt <= 0) return;
  for (let i = CHUNKS.length - 1; i >= 0; i--) {
    const c = CHUNKS[i];
    if (!c) continue;
    c.t += dt;
    const alive = c.local ? localStep(c, dt) : worldStep(c, dt);
    if (!alive) { dispose(c); continue; }
    if (CHUNKS[i] !== c) continue;                  // it crumbled
    if (c.burn > 0) burnFx(c, dt);
  }
}
export function clearWreck() { for (const c of [...CHUNKS]) dispose(c); }
export function chunkCount() { return CHUNKS.length; }
export function chunkList() { return CHUNKS; }

// ---------- breaking in two ----------
// When a ship starts to sink, find its weakest section (the most blocks gone across it, a little bias to the
// middle). Ships 30 m and longer always snap there; smaller ones only when that section is badly shot up.
// Host and guests work it out from the same blocks. The logical ship (collisions, flooding) stays whole.
export function planBreak(s) {
  if (s.brk) return;
  const { nx, nz, H } = s;
  let best = -1, bestR = 9;
  for (let k = Math.round(nz * 0.3); k <= Math.round(nz * 0.7); k++) {
    let have = 0, was = 0;
    for (let j = 0; j <= H; j++) for (let i = 0; i < nx; i++) { const n = s.idx(i, j, k); if (s.orig[n]) { was++; if (s.cells[n]) have++; } }
    if (!was) continue;
    const r = have / was + Math.abs(k / nz - 0.5) * 0.15;
    if (r < bestR) { bestR = r; best = k; }
  }
  if (best < 0) return;
  const left = bestR - Math.abs(best / nz - 0.5) * 0.15;
  if (s.def.L < 30 && left > 0.75) return;
  s.brk = { kb: best, t: -0.8, done: false, left };
}
export function tickBreak(s, dt) {
  const b = s.brk;
  b.t += dt;
  if (!b.done) { if (b.t >= 0) split(s); return; }
  const e = 1 - Math.exp(-b.t / 1.8);
  const A = clamp(s.def.L / 70, 0.25, 0.75);
  b.fore.rotation.x = -A * e;
  b.aft.rotation.x = A * e * 0.8;
  b.fore.position.z = b.zb + e * 0.5;
  b.aft.position.z = b.zb - e * 0.5;
  if (!s.sunk && Math.random() < dt * 10 * (G.fxScale ?? 1)) {
    w1.set(rand(-0.8, 0.8) * s.hw, s.deckTop * 0.5, b.zb); s.toWorld(w1);
    const sea = waveHeightFast(w1.x, w1.z);
    FX.foam(w1.x, sea, w1.z, 1.6);
    if (Math.random() < 0.3) FX.splash(w1.x, sea, w1.z, 0.7);
    if (w1.y < sea) FX.bubbles(w1.x, w1.y, w1.z, 4);
  }
}
// a block removed after the snap: hide it in the front half's mesh too
export function brokenRemove(s, n) {
  const b = s.brk, q = b.foreIdx?.get(n);
  if (q == null) return;
  b.foreMesh.setMatrixAt(q, ZERO);
  b.foreMesh.instanceMatrix.needsUpdate = true;
}
function split(s) {
  const b = s.brk;
  b.done = true;
  const kb = b.kb, zb = s.zOf(kb) - VS / 2, py = s.deckTop;
  b.zb = zb;
  // each half hangs from a pivot on the deck line at the break; an inner group undoes the offset, so every
  // part of the ship keeps its old position numbers (the guns, anchor and water code still set them)
  const half = () => { const pivot = new THREE.Group(), inner = new THREE.Group(); pivot.position.set(0, py, zb); inner.position.set(0, -py, -zb); pivot.add(inner); return [pivot, inner]; };
  const [fore, foreIn] = half(), [aft, aftIn] = half();
  // which half a part goes with: the middle of its bounding box (deck gear groups sit at the ship's origin)
  const box = new THREE.Box3(), cv = new THREE.Vector3();
  s.group.updateWorldMatrix(true, true);
  const zOf = ch => { box.setFromObject(ch); if (box.isEmpty()) return ch.position.z; box.getCenter(cv); return s.toLocal(cv).z; };
  for (const ch of [...s.group.children]) (ch !== s.mesh && zOf(ch) >= zb ? foreIn : aftIn).add(ch);
  s.group.add(fore, aft);
  b.fore = fore; b.aft = aft;
  // the front half's blocks move to their own mesh (block n >= kb * nx * ny means k >= kb)
  const N = s.cells.length, from = kb * s.nx * s.ny;
  let cnt = 0;
  for (let n = from; n < N; n++) if (s.cells[n]) cnt++;
  const fm = new THREE.InstancedMesh(s.mesh.geometry, s.mesh.material, Math.max(1, cnt));
  fm.castShadow = true; fm.receiveShadow = true;
  b.foreIdx = new Map();
  let q = 0;
  for (let n = from; n < N; n++) {
    if (!s.cells[n]) continue;
    const id = s.inst[n];
    s.mesh.getMatrixAt(id, wm); fm.setMatrixAt(q, wm);
    s.mesh.getColorAt(id, wc); fm.setColorAt(q, wc);
    s.mesh.setMatrixAt(id, ZERO);
    b.foreIdx.set(n, q++);
  }
  fm.count = q;
  s.mesh.instanceMatrix.needsUpdate = true;
  fm.computeBoundingSphere();
  foreIn.add(fm);
  b.foreMesh = fm;
  // the snap: a deep bang, smoke, a big splash and a burst of torn plating
  const at = new THREE.Vector3(0, s.deckTop * 0.6, zb);
  s.toWorld(at);
  sfx.crash?.(at); sfx.boom?.(at, 1.4);
  if (G.camera) G.shake = Math.max(G.shake || 0, Math.min(1, 6 / (1 + G.camera.position.distanceTo(at) / 10)));
  const sea = waveHeightFast(at.x, at.z);
  FX.splash(at.x, sea, at.z, clamp(s.hw * 0.4, 1, 3));
  for (let i = 0; i < 6; i++) FX.smoke(at.x + rand(-s.hw, s.hw) * 0.6, at.y + rand(0, 1.5), at.z + rand(-1, 1), 1.2, true);
  let made = 0;
  for (let t = 0; t < 500 && made < 140; t++) {
    const i = (Math.random() * s.nx) | 0, j = (Math.random() * (s.H + 1)) | 0, k = kb + ((Math.random() * 4) | 0) - 2;
    if (k < 0 || k >= s.nz) continue;
    const n = s.idx(i, j, k);
    if (!s.cells[n]) continue;
    w2.set(s.xOf(i), s.yOf(j), s.zOf(k)); s.toWorld(w2);
    s.mesh.getColorAt(s.inst[n], wc);
    made += FX.gibs(w2.x, w2.y, w2.z, wc, { n: 1, kind: s.isWood(n) ? 'wood' : 'steel', from: at, power: 0.9, big: Math.random() < 0.08 });
  }
  flotsam(s, 0.4);
}

// ---------- Part 9a: snapping in two while still afloat (Advanced games only) ----------
// The host looks at the hull's cross-section along the ship after blocks are shot away. Where under SNAP of it is
// still there, the smaller side tears off: its blocks leave as one big piece that dips its broken end and sinks,
// the last blocks holding it break into debris, and the rest of the ship floats on with an open end (the broken
// face lets water in like any hole; patch it to keep going). Guns on the lost side go with it, and the lost side
// can never be patched back (only a full refit at the dock builds a new ship).
export const SNAP = 0.18;
export function checkSnap(s) {
  if (!G.advanced || s.snapped || s.sinking || s.brk || s.sunk || s.gone) return null;
  const { nx, nz, H } = s;
  let kb = -1, low = 1;
  for (let k = Math.max(2, Math.round(nz * 0.12)); k <= Math.min(nz - 3, Math.round(nz * 0.88)); k++) {
    let have = 0, was = 0;
    for (let j = 0; j <= H; j++) for (let i = 0; i < nx; i++) { const n = s.idx(i, j, k); if (s.orig[n]) { was++; if (s.cells[n]) have++; } }
    if (was < 8) continue;
    const r = have / was;
    if (r < low) { low = r; kb = k; }
  }
  if (kb < 0 || low >= SNAP) return null;
  const nxy = nx * s.ny, N = s.cells.length;
  let fore = 0, aft = 0;
  for (let n = 0; n < N; n++) if (s.cells[n]) { const k = (n / nxy) | 0; if (k > kb) fore++; else if (k < kb) aft++; }
  const side = fore <= aft ? 1 : -1;
  snapShip(s, kb, side);
  return { kb, side, ratio: low };
}
// mark the lost side (host and guests); the host also removes the blocks and sends them out
export function snapShip(s, kb, side) {
  if (s.snapped) return;
  const nxy = s.nx * s.ny, N = s.cells.length, lost = new Uint8Array(N), gone = [], face = [];
  for (let n = 0; n < N; n++) {
    const k = (n / nxy) | 0;
    if ((k - kb) * side > 0) { lost[n] = 1; if (s.cells[n]) gone.push(n); }
    else if (k === kb && s.cells[n]) face.push(n);
  }
  s.snapped = { kb, side, z: s.zOf(kb) + side * VS / 2 }; s.lost = lost;
  // guns on the lost side go down with it
  for (const c of s.cannons || []) if ((c.lp.z - s.snapped.z) * side > 0) {
    c.lost = true; c.group.visible = false;
    if (c.user) { const u = c.user; c.user = null; if (u.gun === c) u.gun = null; if (u === G.me) u.leaveStation?.(); }
  }
  w2.set(0, s.deckTop * 0.5, s.snapped.z); s.toWorld(w2);
  if (!isGuest()) {                                   // guests: the host sends the blocks (vox flag 3 / 0)
    G.netFx?.({ k: 'snap', id: s.id, kb, side });
    for (const n of gone) s.removeCell(n, false, 3);
    for (const n of face) if (Math.random() < 0.85) s.removeCell(n, true, 0);      // the torn edge (a few jagged blocks stay)
    breakOff(s, gone, null, { side });
    // sailors on the lost side go down with it; a lifeboat hanging there drops into the sea
    for (const b of G.bots) if (b.ship === s && b.alive && b.lp && (b.lp.z - s.snapped.z) * side > 0) b.hurt?.(999, null, 'drown');
    if (s.boat?.state === 'docked' && ((s.boat.dock?.z ?? -s.hl) - s.snapped.z) * side > -2.5) launchRaft(s.boat);
  }
  for (const n of gone) s.holes.delete(n);           // the lost half's holes don't flood what's left
  // the tear: a deep crack, smoke, spray and a shake
  sfx.crash?.(w2); sfx.boom?.(w2, 1.3);
  if (G.camera) G.shake = Math.max(G.shake || 0, Math.min(1, 6 / (1 + G.camera.position.distanceTo(w2) / 10)));
  const sea = waveHeightFast(w2.x, w2.z);
  FX.splash(w2.x, sea, w2.z, clamp(s.hw * 0.4, 1, 3));
  for (let i = 0; i < 5; i++) FX.smoke(w2.x + rand(-s.hw, s.hw) * 0.6, w2.y + rand(0, 1.5), w2.z + rand(-1, 1), 1.1, true);
  G.toast?.(`💥 ${s.name || 'A ship'} snapped in two!`, 'warn');
}

// ---------- flotsam ----------
// planks, crates and odd bits of the ship coming up to float where it went down
export function flotsam(s, amount = 1) {
  if (!G.scene) return;
  const m = s.group.matrixWorld, p = s.pal || {};
  const cnt = Math.round((12 + s.hl * 1.1) * amount * Math.min(1, G.gibScale ?? 1));
  for (let q = 0; q < cnt; q++) {
    w1.set(rand(-0.8, 0.8) * s.hw, s.deckTop, rand(-0.85, 0.85) * s.hl).applyMatrix4(m);
    const sea = waveHeightFast(w1.x, w1.z), r = Math.random();
    let kind = 'wood', shape;
    if (r < 0.6) { wc.set(p.teak ? '#a27c4c' : '#8c6c46'); shape = [rand(0.8, 1.4), rand(0.2, 0.35), rand(4, 9)]; }           // planks
    else if (r < 0.85) { wc.set(['#9a7448', '#6f5a3a', '#7d8a8f'][q % 3]); const a = rand(1.6, 3); shape = [a, a * rand(0.8, 1), a * rand(0.9, 1.3)]; }   // crates and drums
    else { kind = 'steel'; if (p.cabin || p.hull) wc.copy(p.cabin || p.hull); else wc.set('#cccccc'); shape = [rand(1, 2.2), rand(0.25, 0.5), rand(1, 2.2)]; }  // bits of cabin
    FX.gibs(w1.x, sea + 0.05, w1.z, wc, { n: 1, kind, float: true, floatLife: rand(22, 40), life: 4, power: 0.12, shape });
  }
}
