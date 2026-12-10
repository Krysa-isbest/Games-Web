// Part 9b: map destruction (Advanced games only). Blasts on the islands wear down what's near them (islands.js
// BREAK): fort wall segments crumble into a heap of rubble, the fort tower, the huts and the keeper's house come
// down, palms and cypresses fall over (each becomes its own mesh, lies a while, then sinks into the sand) and
// bushes get flattened. Fallen pieces are debris that rests on the ground a few seconds and goes.
// The host decides (explode() calls G.mapBlast) and sends the ids (fx 'map'); the same ids break on every screen.
// What's broken stays broken for the whole match, and for a whole campaign (between stops nothing is rebuilt);
// resetMap() (main.js clearWorld: a new game, back to the menu) builds it all back.
import * as THREE from 'three';
import { G, rand, isGuest } from './state.js';
import { BREAK } from './islands.js';
import { FX } from './fx.js';
import { sfx } from './sfx.js';

const hp = new Map();              // id -> hp left (only for things that were hit)
const broken = new Set();          // ids
const FALLING = [];                // trees on their way down / lying there
let byId = null;
const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e4 = new THREE.Euler(), v4 = new THREE.Vector3(), s4 = new THREE.Vector3(), c4 = new THREE.Color();
const all = () => [...BREAK.parts, ...BREAK.trees, ...BREAK.bushes];
function lookup(id) {
  if (!byId) { byId = new Map(); for (const e of all()) byId.set(e.id, e); }
  return byId.get(id);
}
export const mapBroken = () => [...broken];

// host: a blast at pos (r = its radius, dmg = what it does to people) wears down what's near
export function mapBlast(pos, r, dmg) {
  if (!G.advanced || isGuest() || !BREAK.parts.length) return [];
  const out = [];
  for (const e of all()) {
    if (broken.has(e.id)) continue;
    const reach = r * 1.8 + e.r;
    const dx = e.x - pos.x, dz = e.z - pos.z;
    if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue;
    const dy = (e.y ?? pos.y) - pos.y, d = Math.hypot(dx, dy * 0.5, dz);
    if (d >= reach) continue;
    const left = (hp.get(e.id) ?? e.hp0) - dmg * (1 - d / reach) * (e.stone ? 0.6 : 1);
    if (left > 0) { hp.set(e.id, left); if (e.stone || e.kind === 'hut' || e.kind === 'house') chipFx(e, pos); continue; }
    breakIt(e, pos);
    out.push(e.id);
  }
  if (out.length) G.netFx?.({ k: 'map', ids: out, p: [Math.round(pos.x * 10) / 10, Math.round(pos.y * 10) / 10, Math.round(pos.z * 10) / 10] });
  return out;
}
// guests: the host says these broke (from a blast at p)
export function applyMapBreak(ids, p) {
  const from = p ? { x: p[0], y: p[1], z: p[2] } : null;
  for (const id of ids || []) { const e = lookup(id); if (e && !broken.has(id)) breakIt(e, from); }
}

// a hit that didn't break it: a puff of dust and a few chips
function chipFx(e, from) {
  c4.set(e.col || '#a39a8a');
  FX.gibs(e.x, (e.y ?? 1) + rand(-0.5, 1), e.z, c4, { n: 3, from, power: 0.7, kind: e.wood ? 'wood' : 'steel', size: 0.8, land: true, life: rand(3, 5) });
  FX.dust?.(e.x, (e.y ?? 1), e.z, c4);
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

// every frame: the trees falling and then lying
export function updateMapDamage(dt) {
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
  broken.clear(); hp.clear();
  for (const f of FALLING) G.scene?.remove(f.pivot);
  FALLING.length = 0;
  if (BREAK.rubble) BREAK.rubble.count = 0;
}

G.mapBlast = mapBlast;
