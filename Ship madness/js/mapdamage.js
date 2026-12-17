// Part 9b: map destruction (Advanced games only). Blasts on the islands wear down what's near them (islands.js
// BREAK): fort wall segments crumble into a heap of rubble, the fort tower, the huts and the keeper's house come
// down, palms and cypresses fall over (each becomes its own mesh, lies a while, then sinks into the sand) and
// bushes get flattened. Fallen pieces are debris that rests on the ground a few seconds and goes.
// The host decides (explode() calls G.mapBlast) and sends the ids (fx 'map'); the same ids break on every screen.
// What's broken stays broken for the whole match, and for a whole campaign (between stops nothing is rebuilt);
// resetMap() (main.js clearWorld: a new game, back to the menu) builds it all back.
// v0.6.30 (step 2): much less hp (a wall piece takes two deck-gun hits), and a hit that doesn't break a thing
// shows: a black hit mark where it struck, chips and dust; at 2/3 and 1/3 hp the thing looks worse (walls lose
// their merlons, then the top crumbles; huts and the house lean; buildings smoke). The deck gun sight names a
// breakable it would land on and how much it has left (breakableAt); a one-time hint near them in Advanced games.
import * as THREE from 'three';
import { G, rand, isGuest } from './state.js';
import { BREAK } from './islands.js';
import { FX } from './fx.js';
import { sfx } from './sfx.js';

const hp = new Map();              // id -> hp left (only for things that were hit)
const broken = new Set();          // ids
const FALLING = [];                // trees on their way down / lying there
const SMOKES = [];                 // badly hit buildings smoke until they come down
const touched = new Set();         // ids with a damage stage or hit marks (for the reset)
const STONE = 0.8;                 // stone takes this much of a blast
const STAGE_COL = [1, 0.8, 0.62];  // walls darken as they're worn down
const NAMES = { wall: 'Fort wall', tower: 'Fort tower', hut: 'Hut', house: "Keeper's house", palm: 'Palm', cypress: 'Cypress', bush: 'Bush' };
const SCAR_MAX = 400;
let byId = null, scars = null, hinted = false, hintT = 0;
const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e4 = new THREE.Euler(), v4 = new THREE.Vector3(), s4 = new THREE.Vector3(), c4 = new THREE.Color();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const all = () => [...BREAK.parts, ...BREAK.trees, ...BREAK.bushes];
function lookup(id) {
  if (!byId) { byId = new Map(); for (const e of all()) byId.set(e.id, e); }
  return byId.get(id);
}
export const mapBroken = () => [...broken];
const r1 = v => Math.round(v * 10) / 10;

// host: a blast at pos (r = its radius, dmg = what it does to people) wears down what's near
export function mapBlast(pos, r, dmg) {
  if (!G.advanced || isGuest() || !BREAK.parts.length) return [];
  const out = [], hits = [], worn = [];
  for (const e of all()) {
    if (broken.has(e.id)) continue;
    const reach = r * 1.8 + e.r;
    const dx = e.x - pos.x, dz = e.z - pos.z;
    if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue;
    const dy = (e.y ?? pos.y) - pos.y, d = Math.hypot(dx, dy * 0.5, dz);
    if (d >= reach) continue;
    const left = (hp.get(e.id) ?? e.hp0) - dmg * (1 - d / reach) * (e.stone ? STONE : 1);
    if (left > 0) { hp.set(e.id, left); hits.push([e.id, Math.round(left / e.hp0 * 100) / 100]); worn.push(e); continue; }
    breakIt(e, pos);
    out.push(e.id);
  }
  wearAll(worn, pos, r, out);
  if (out.length || hits.length) G.netFx?.({ k: 'map', ids: out, h: hits.length ? hits : undefined, r: r1(r), p: [r1(pos.x), r1(pos.y), r1(pos.z)] });
  return out;
}
// guests: the host says these broke, and these were worn down to a share of their hp (from a blast at p, radius r)
export function applyMapBreak(ids, p, h, r = 1.3) {
  const from = p ? { x: p[0], y: p[1], z: p[2] } : null;
  const worn = [];
  for (const [id, f] of h || []) { const e = lookup(id); if (e && !broken.has(id)) { hp.set(id, f * e.hp0); worn.push(e); } }
  for (const id of ids || []) { const e = lookup(id); if (e && !broken.has(id)) breakIt(e, from); }
  wearAll(worn, from, r, ids || []);
}

// what a deck gun's shot would land on (the sight shows it): { id, name, pct } or null
export function breakableAt(p) {
  if (!G.advanced || !p) return null;
  let best = null, bd = 1e9;
  for (const e of all()) {
    if (e.kind === 'bush' || broken.has(e.id)) continue;
    const d = Math.hypot(e.x - p.x, e.z - p.z);
    if (d < e.r + 0.6 && d < bd) { bd = d; best = e; }
  }
  return best && { id: best.id, name: NAMES[best.kind] || 'Building', pct: Math.max(1, Math.round((hp.get(best.id) ?? best.hp0) / best.hp0 * 100)) };
}

// what one blast wore down without breaking: each looks worse as it wears; the one it struck (the nearest) gets
// chips, dust and a black mark where it struck (not when something right there broke: the mark would float)
function wearAll(list, from, r, brokeIds) {
  let near = null, nd = 1e9;
  for (const e of list) {
    if (!(e.stone || e.kind === 'hut' || e.kind === 'house')) continue;    // trees and bushes: nothing until they go
    const f = (hp.get(e.id) ?? e.hp0) / e.hp0;
    setStage(e, f < 0.34 ? 2 : f < 0.67 ? 1 : 0);
    const d = from ? Math.hypot(from.x - e.x, from.z - e.z) - e.r : 0;
    if (d < nd) { nd = d; near = e; }
  }
  if (!near) return;
  chipFx(near, from);
  const gone = from && brokeIds.some(id => { const b = lookup(id); return b && !b.kind.match(/^(palm|cypress|bush)$/) && Math.hypot(from.x - b.x, from.z - b.z) - b.r < nd; });
  if (from && nd < 1.2 && !gone) scar(near, from, r);
}
function chipFx(e, from) {
  c4.set(e.col || '#a39a8a');
  const x = from ? from.x : e.x, y = from ? from.y : (e.y ?? 1), z = from ? from.z : e.z;
  FX.gibs(x, y, z, c4, { n: 6, from: { x: e.x, y: e.y ?? y, z: e.z }, power: 0.8, kind: e.wood ? 'wood' : 'steel', size: 0.9, land: true, life: rand(3, 5) });
  for (let k = 0; k < 3; k++) FX.smoke(x + rand(-0.4, 0.4), y + rand(-0.2, 0.4), z + rand(-0.4, 0.4), 0.8, false);
  FX.dust?.(x, y, z, c4);
}
// a black hit mark (a dark lump half in the surface where the shot struck)
function scar(e, p, r) {
  if (!scars) {
    scars = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.5, 0), new THREE.MeshStandardMaterial({ color: '#2a2420', roughness: 1 }), SCAR_MAX);
    scars.count = 0; scars.frustumCulled = false; scars.receiveShadow = true;
  }
  if (scars.parent !== G.scene) G.scene?.add(scars);
  if (scars.count >= SCAR_MAX) return;
  const s = THREE.MathUtils.clamp(r * 0.55, 0.45, 1.3) * rand(0.8, 1.15);
  scars.setMatrixAt(scars.count, m4.compose(v4.set(p.x, p.y, p.z), q4.setFromEuler(e4.set(rand(0, 6), rand(0, 6), rand(0, 6))), s4.set(s, s * 0.8, s)));
  scars.instanceMatrix.needsUpdate = true;
  (e.scars ||= []).push(scars.count++);
  touched.add(e.id);
}
function hideScars(e) {
  if (!e.scars || !scars) return;
  for (const k of e.scars) scars.setMatrixAt(k, ZERO);
  scars.instanceMatrix.needsUpdate = true;
  e.scars = null;
}
// 0 = whole, 1 = worn (2/3 hp), 2 = badly hit (1/3 hp); only ever gets worse
function setStage(e, st) {
  if (st <= (e.st || 0)) return;
  e.st = st; touched.add(e.id);
  if (e.wall) {
    // first half the merlons go, then the rest and the top of the wall crumbles (you can climb a bit higher)
    e.mi.forEach((k, n) => { if (st >= 2 || n % 2 === 0) e.mim.setMatrixAt(k, ZERO); });
    e.mim.instanceMatrix.needsUpdate = true;
    if (st >= 2) {
      e.m0.decompose(v4, q4, s4);
      const cut = s4.y * 0.22; s4.y -= cut; v4.y -= cut / 2;
      e.im.setMatrixAt(e.i, m4.compose(v4, q4, s4)); e.im.instanceMatrix.needsUpdate = true;
      for (const s of e.sol) s.top = s.top0 - cut;
      rubble(e.x, e.y - 1.5, e.z, 0.6, e.col, 2);
    }
    if (e.im.instanceColor) { e.im.setColorAt(e.i, c4.set(e.col).multiplyScalar(STAGE_COL[st])); e.im.instanceColor.needsUpdate = true; }
  } else if (e.g && (e.kind === 'hut' || e.kind === 'house')) {
    e.leanS ||= Math.random() < 0.5 ? -1 : 1;           // it starts to lean
    e.g.rotation.z = e.leanS * (st >= 2 ? 0.06 : 0.025);
  }
  if (st >= 2 && e.g) SMOKES.push({ id: e.id, x: e.x, y: e.kind === 'tower' ? e.base + 6 : (e.y ?? 1) + 2, z: e.z });
}
function rubble(x, y, z, size, col, n = 1) {
  const im = BREAK.rubble;
  if (!im) return;
  for (let k = 0; k < n && im.count < im.instanceMatrix.count; k++) {
    const s = size * rand(0.6, 1.2);
    im.setMatrixAt(im.count, m4.compose(v4.set(x + rand(-1, 1) * size, y + s * 0.25, z + rand(-1, 1) * size), q4.setFromEuler(e4.set(rand(0, 3), rand(0, 6), rand(0, 3))), s4.set(s, s * rand(0.5, 0.8), s)));
    im.setColorAt(im.count, c4.set(col).multiplyScalar(rand(0.8, 1.05)));
    im.count++;
  }
  im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
}
// the debris of a breaking thing: big lumps thrown away from the blast that rest on the ground, dust, a crash
function debris(e, from, n, size) {
  c4.set(e.col || '#a39a8a');
  for (let k = 0; k < n; k++) {
    FX.gibs(e.x + rand(-1, 1) * e.r * 0.6, (e.y ?? 1) + rand(-0.5, 2), e.z + rand(-1, 1) * e.r * 0.6, k % 3 === 2 && e.col2 ? c4.set(e.col2) : c4.set(e.col || '#a39a8a'),
      { n: 1, from, power: rand(0.6, 1.2), kind: e.wood ? 'wood' : 'steel', size, big: k < 3, land: true, life: rand(4, 7), float: !!e.wood });
  }
  v4.set(e.x, e.y ?? 1, e.z);
  for (let k = 0; k < 4; k++) FX.smoke(e.x + rand(-1, 1) * e.r * 0.5, (e.y ?? 1) + rand(0, 1.5), e.z + rand(-1, 1) * e.r * 0.5, 1.2, false);
  FX.dust?.(e.x, e.y ?? 1, e.z, c4.set(e.col || '#a39a8a'));
  sfx.crash?.(v4);
}

function breakIt(e, from) {
  broken.add(e.id); hp.delete(e.id);
  hideScars(e);
  for (let i = SMOKES.length - 1; i >= 0; i--) if (SMOKES[i].id === e.id) SMOKES.splice(i, 1);
  const f = from || { x: e.x + rand(-1, 1), y: (e.y ?? 1) - 1, z: e.z + rand(-1, 1) };
  if (e.wall) {
    // a gap in the wall: the segment becomes a heap of rubble, its merlons go
    e.im.setMatrixAt(e.i, e.mr); e.im.instanceMatrix.needsUpdate = true;
    for (const k of e.mi) e.mim.setMatrixAt(k, m4.makeScale(0, 0, 0));
    e.mim.instanceMatrix.needsUpdate = true;
    for (const s of e.sol) s.top = e.rubTop;
    debris(e, f, 10, 1.6);
  } else if (e.g) {
    // a building comes down: gone, a rubble heap where it stood (you can walk over it)
    e.g.visible = false;
    for (const s of e.sol) s.top = e.base + 0.9;
    const n = e.kind === 'tower' ? 9 : e.kind === 'house' ? 8 : 6;
    rubble(e.x, e.base + 0.2, e.z, e.kind === 'tower' ? 1.3 : 1.1, e.col, n);
    if (e.col2) rubble(e.x, e.base + 0.4, e.z, 0.8, e.col2, 3);
    debris(e, f, e.kind === 'hut' ? 14 : 18, e.kind === 'hut' ? 1.3 : 1.7);
    if (G.camera) { const d = G.camera.position.distanceTo(v4.set(e.x, e.y, e.z)); G.shake = Math.max(G.shake || 0, Math.min(0.7, 4 / (1 + d / 12))); }
  } else if (e.kind === 'bush') {
    // flattened: squashed low and wide, leaves everywhere
    const im = e.sc.im;
    if (!e.m0) { e.m0 = new THREE.Matrix4(); im.getMatrixAt(e.i, e.m0); }
    e.m0.decompose(v4, q4, s4);
    im.setMatrixAt(e.i, m4.compose(v4.setY(v4.y - 0.1), q4, s4.set(s4.x * 1.3, s4.y * 0.22, s4.z * 1.3)));
    im.instanceMatrix.needsUpdate = true;
    for (let k = 0; k < 5; k++) FX.gibs(e.x, e.y + 0.6, e.z, c4.set('#4f8c36'), { n: 1, from: f, power: 0.6, kind: 'wood', size: 0.6, land: true, life: rand(2, 4) });
  } else {
    // a tree falls over, away from the blast: it becomes its own mesh, the instance goes
    const im = e.sc.im;
    if (!e.m0) { e.m0 = new THREE.Matrix4(); im.getMatrixAt(e.i, e.m0); }
    im.setMatrixAt(e.i, m4.makeScale(0, 0, 0)); im.instanceMatrix.needsUpdate = true;
    for (const s of e.sol) s.top = -1e9;
    const pivot = new THREE.Group(); pivot.position.set(e.x, e.y, e.z);
    const mesh = new THREE.Mesh(im.geometry, im.material); mesh.castShadow = true;
    mesh.rotation.set(0, e.yaw, 0, 'YXZ'); mesh.scale.set(e.s, e.sy, e.s);
    pivot.add(mesh); G.scene.add(pivot);
    let dx = e.x - f.x, dz = e.z - f.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const axis = new THREE.Vector3(dz, 0, -dx);          // falls toward (dx, dz)
    FALLING.push({ e, pivot, axis, a: 0, w: rand(0.3, 0.6), t: 0, stop: rand(1.35, 1.5), lie: rand(14, 20) });
    rubble(e.x, e.y, e.z, 0.35, '#6b4b2e', 1);           // a stump
    for (let k = 0; k < 4; k++) FX.gibs(e.x, e.y + 1, e.z, c4.set('#7a5c3c'), { n: 1, from: f, power: 0.5, kind: 'wood', size: 0.7, land: true, life: rand(3, 5) });
    sfx.wood?.(v4.set(e.x, e.y + 1, e.z));
  }
}

// every frame: the trees falling and then lying, smoking buildings, the hint
export function updateMapDamage(dt) {
  for (const s of SMOKES) if (Math.random() < dt * 3) FX.smoke(s.x + rand(-0.8, 0.8), s.y, s.z + rand(-0.8, 0.8), 0.9, true);
  if (G.advanced && !hinted && G.me && dt > 0 && (hintT -= dt) <= 0) {
    hintT = 0.5;
    const p = G.me.worldPos?.();
    if (p && BREAK.parts.some(e => !broken.has(e.id) && Math.hypot(e.x - p.x, e.z - p.z) < 110)) {
      hinted = true;
      G.toast?.("🧱 Advanced game: the fort, its tower, the huts, the keeper's house and the trees can be blown apart. A deck gun's sight shows how much they can take.");
    }
  }
  for (let i = FALLING.length - 1; i >= 0; i--) {
    const f = FALLING[i];
    f.t += dt;
    if (f.a < f.stop) {
      f.w += (2.2 + Math.sin(f.a) * 5) * dt;               // slow at first, faster as it goes over
      f.a = Math.min(f.stop, f.a + f.w * dt);
      if (f.a >= f.stop) { v4.copy(f.pivot.position).addScaledVector(v4.set(-f.axis.z, 0, f.axis.x), 4); FX.dust?.(v4.x, v4.y, v4.z, c4.set('#c9b98a')); sfx.crash?.(v4); }
    } else if (f.t > f.lie) {
      f.pivot.position.y -= dt * 0.6;                     // sinks into the sand
      if (f.t > f.lie + 3) { G.scene.remove(f.pivot); FALLING.splice(i, 1); continue; }
    }
    f.pivot.quaternion.setFromAxisAngle(f.axis, f.a);
  }
}

// a new game: everything back as it was built
export function resetMap() {
  for (const id of broken) {
    const e = lookup(id);
    if (!e) continue;
    if (e.wall) {
      e.im.setMatrixAt(e.i, e.m0); e.im.instanceMatrix.needsUpdate = true;
      e.mi.forEach((k, n) => e.mim.setMatrixAt(k, e.mm0[n])); e.mim.instanceMatrix.needsUpdate = true;
    } else if (e.g) e.g.visible = true;
    else if (e.m0) { e.sc.im.setMatrixAt(e.i, e.m0); e.sc.im.instanceMatrix.needsUpdate = true; }
    for (const s of e.sol || []) s.top = s.top0;
  }
  // worn things: whole again (stage, colour, merlons, lean, height)
  for (const id of touched) {
    const e = lookup(id);
    if (!e || broken.has(id)) continue;
    if (e.wall) {
      e.im.setMatrixAt(e.i, e.m0); e.im.instanceMatrix.needsUpdate = true;
      e.mi.forEach((k, n) => e.mim.setMatrixAt(k, e.mm0[n])); e.mim.instanceMatrix.needsUpdate = true;
    } else if (e.g) e.g.rotation.z = 0;
    for (const s of e.sol || []) s.top = s.top0;
  }
  for (const id of new Set([...touched, ...broken])) {
    const e = lookup(id);
    if (!e) continue;
    if (e.wall && e.im.instanceColor) { e.im.setColorAt(e.i, c4.set(e.col)); e.im.instanceColor.needsUpdate = true; }
    if (e.g) e.g.rotation.z = 0;
    e.st = 0; e.scars = null;
  }
  touched.clear(); SMOKES.length = 0;
  if (scars) scars.count = 0;
  hinted = false; hintT = 0;
  broken.clear(); hp.clear();
  for (const f of FALLING) G.scene?.remove(f.pivot);
  FALLING.length = 0;
  if (BREAK.rubble) BREAK.rubble.count = 0;
}

G.mapBlast = mapBlast;
