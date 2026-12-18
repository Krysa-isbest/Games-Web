// The lifeboat (ship upgrade, level 1): a small wooden boat with an outboard motor. It hangs in davits over the
// side of the ship (v0.6.31: the side away from the nearest enemy; the crew swing it across when that changes).
// Lower it any time ([use] at the davits); it floats free when the ship sinks. Up to 4 aboard; seat 0 (at the
// motor) drives. With nobody at the motor she carries her way a long time and then drifts slowly. With nobody
// aboard everything passes through it. With people aboard it bumps into ships (getting rammed hurts it), enemies
// go for it first, and fire aimed at the people in it hits the boat instead.
// Host-authoritative: the host moves it and sends its pose (fx 'raft'); guests board / drive / leave via act().
import * as THREE from 'three';
import { G, clamp, damp, isGuest, rand } from './state.js';
import { FX } from './fx.js';
import { waveHeight } from './ocean.js';
import { groundHeight } from './islands.js';
import { down, hit, kn } from './keys.js';
import { sfx } from './sfx.js';
import { IN } from './input.js';
import { hitscan, bulletImpact } from './weapons.js';
import { enemiesOf } from './ai.js';
import { NET } from './net.js';

// drift: the speed she settles to with nobody at the motor; coast: how fast she loses way then (m/s²)
export const RAFT = { hp: 60, top: 9, back: 3, acc: 4.5, turn: 1.3, drift: 0.9, coast: 0.35 };
export const RAFT_KINDS = new Set(['bullet', 'cannon', 'boom']);      // what the boat soaks up for the people in it
const SEATS = [[0, -1.45], [-0.48, -0.25], [0.48, -0.25], [0, 0.95]];   // local x, z (bow = +z); seat 0 = the motor
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
const act = (...a) => G.netAct(...a);
G.rafts = [];

// ---- the look (v0.6.31): a clinker-built wooden boat with a round bilge, sheer (the gunwale rises to the bow
// and the stern), a long curved bow and a rounded stern with a small transom. Six overlapping plank rows a side
// follow the curve (one instanced draw call, every plank its own shade), ribs, three thwarts, a raised gunwale
// with an orange rubbing strake and a grab line, oars, a fuel tank, a life ring on the transom and an outboard
// motor (cowling, leg, cavitation plate, gearcase, skeg, propeller, tiller). Hits knock planks out (holes). ----
const WOOD = ['#8a5a32', '#7d4f2b', '#94653a', '#6f4626', '#85552f'].map(c => new THREE.Color(c));
const BEAM = 0.92, ROWS = 6, RH = 0.115, Z0 = -2.0, Z1 = 2.35, SEG = 0.27;
// half beam at z in plan view
function planW(z) {
  if (z > 0.7) return BEAM * Math.sqrt(Math.max(0, 1 - ((z - 0.7) / 1.65) ** 2));
  if (z < -1.1) return BEAM * (1 - 0.38 * Math.min(1, (-1.1 - z) / 0.9) ** 2);
  return BEAM;
}
const secW = r => 0.5 + 0.5 * Math.sin(clamp((r + 0.6) / ROWS, 0, 1) * Math.PI / 2);    // the round bilge (row 0 = by the keel)
const sheer = z => 0.1 * ((z - 0.15) / 2.2) ** 2;
const rowY = (z, r) => 0.05 + r * RH + sheer(z) * (r / ROWS);
const halfW = (z, r) => planW(z) * secW(r);
export const GUNWALE = rowY(0, ROWS) + 0.07;            // the top of the side amidships (local y)
function raftMesh() {
  const g = new THREE.Group();
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, ...o });
  const dark = M('#4e311a'), orange = M('#e8742a'), white = M('#f2efe6'), metal = M('#2b2f33', { roughness: 0.45, metalness: 0.5 }), red = M('#b8382b'), oarM = M('#a77b4f'), ropeM = M('#d2c7a4', { roughness: 1 }), black = M('#141414');
  const box = (w, h, d, x, y, z, m, rx = 0, ry = 0, rz = 0, par = g) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.rotation.set(rx, ry, rz); b.castShadow = true; par.add(b); return b; };
  const q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3();
  // the strakes: short pieces following the curve, each tilted to the bilge
  const P = [], ALONG = [];
  for (let z = Z0; z < Z1 - 0.01; z += SEG) ALONG.push([z, Math.min(z + SEG, Z1)]);
  for (let row = 0; row < ROWS; row++) for (const side of [-1, 1]) for (const [z, z1] of ALONG) {
    const zm = (z + z1) / 2;
    const xa = (halfW(z, row) + halfW(z, row + 1)) / 2, xb = (halfW(z1, row) + halfW(z1, row + 1)) / 2;
    const dx = halfW(zm, row + 1) - halfW(zm, row), dy = rowY(zm, row + 1) - rowY(zm, row);
    P.push({ row, x: side * (xa + xb) / 2, y: (rowY(zm, row) + rowY(zm, row + 1)) / 2, z: zm, len: Math.hypot(xb - xa, z1 - z) + 0.04,
      ry: Math.atan2(side * (xb - xa), z1 - z), rz: -side * Math.atan2(dx, dy), h: Math.hypot(dx, dy) + 0.035 });
  }
  // the bottom boards between the lowest strakes (never knocked out)
  for (const [z, z1] of ALONG) { const zm = (z + z1) / 2; P.push({ row: -1, x: 0, y: 0.035, z: zm, len: z1 - z + 0.02, ry: 0, rz: Math.PI / 2, h: 2 * halfW(zm, 0) + 0.03 }); }
  const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.04, 1, 1), M('#ffffff'), P.length);
  const mats = [];
  P.forEach((k, i) => {
    const m = new THREE.Matrix4().compose(p.set(k.x, k.y, k.z), q.setFromEuler(e.set(0, k.ry, k.rz, 'YXZ')), s.set(1, k.h, k.len));
    inst.setMatrixAt(i, m); mats.push(m); inst.setColorAt(i, WOOD[k.row < 0 ? 3 : (i * 7 + k.row * 3) % WOOD.length]);
  });
  inst.castShadow = true; g.add(inst);
  // the raised gunwale: the orange rubbing strake outside, a wooden inwale inside, a grab line below
  const tops = [];
  for (const side of [-1, 1]) for (const [z, z1] of ALONG) {
    const zm = (z + z1) / 2, xa = halfW(z, ROWS), xb = halfW(z1, ROWS);
    tops.push({ side, zm, len: Math.hypot(xb - xa, z1 - z) + 0.05, ry: Math.atan2(side * (xb - xa), z1 - z), x: side * (xa + xb) / 2, y: (rowY(z, ROWS) + rowY(z1, ROWS)) / 2 });
  }
  const strip = (w, h, m, dx, dy) => {
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(w, h, 1), m, tops.length);
    tops.forEach((k, i) => im.setMatrixAt(i, new THREE.Matrix4().compose(p.set(k.x + k.side * dx, k.y + dy, k.zm), q.setFromEuler(e.set(0, k.ry, 0, 'YXZ')), s.set(1, 1, k.len))));
    im.castShadow = true; g.add(im); return im;
  };
  strip(0.1, 0.08, orange, 0.035, 0.04);
  strip(0.06, 0.06, M(WOOD[0]), -0.05, 0.02);
  strip(0.035, 0.035, ropeM, 0.07, -0.2);
  // the planks that can be knocked out (the upper strakes), in a fixed shuffled order
  const holes = P.map((k, i) => k.row >= 3 && Math.abs(k.z) < 1.9 ? i : -1).filter(i => i >= 0).sort((a, b) => ((a * 7919) % 97) - ((b * 7919) % 97));
  g.userData.planks = { inst, mats, holes, shown: 0 };
  // keel, stem, transom (raked a little), its cap
  box(0.09, 0.1, 4.25, 0, -0.01, 0.15, dark);
  const stemH = rowY(Z1, ROWS) + 0.22;
  box(0.1, stemH, 0.1, 0, stemH / 2 - 0.06, Z1 - 0.03, dark, -0.2);
  for (let row = 0; row < ROWS; row++) box(halfW(Z0, row + 0.5) * 2 + 0.05, RH + 0.02, 0.06, 0, (rowY(Z0, row) + rowY(Z0, row + 1)) / 2, Z0 - 0.02, M(WOOD[row % 5]), 0.1);
  box(halfW(Z0, ROWS) * 2 + 0.16, 0.07, 0.12, 0, rowY(Z0, ROWS) + 0.04, Z0 - 0.03, orange);
  box(0.24, 0.05, 0.06, 0, rowY(Z1, ROWS) + 0.06, Z1 - 0.2, metal);                                   // a cleat on the stem head
  // ribs inside, thwarts (benches), a floor grating
  for (let z = -1.7; z < 1.9; z += 0.42) for (const side of [-1, 1]) box(0.05, rowY(z, 5) - rowY(z, 1), 0.06, side * (halfW(z, 3) - 0.06), (rowY(z, 1) + rowY(z, 5)) / 2, z, dark, 0, 0, -side * 0.28);
  for (const z of [-1.5, -0.25, 0.95]) box(halfW(z, 3.3) * 2 - 0.06, 0.06, 0.3, 0, 0.39, z, M(WOOD[2]));
  for (let x = -0.4; x <= 0.41; x += 0.2) box(0.08, 0.03, 2.8, x, 0.1, -0.2, M(WOOD[3]));
  // oars along the sides under the gunwale, a coiled painter in the bow, the fuel tank in the stern
  for (const side of [-1, 1]) { box(0.05, 0.05, 2.4, side * 0.6, 0.47, 0.1, oarM, 0, -side * 0.05); box(0.04, 0.16, 0.45, side * 0.66, 0.47, 1.25, oarM, 0, -side * 0.05); }
  const coil = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.03, 6, 14), ropeM); coil.position.set(0.28, 0.14, 1.5); coil.rotation.x = Math.PI / 2; g.add(coil);
  box(0.26, 0.2, 0.36, 0.34, 0.21, -1.78, red); box(0.06, 0.05, 0.06, 0.34, 0.33, -1.68, black); box(0.04, 0.04, 0.2, 0.34, 0.34, -1.84, black);
  // a life ring on the transom
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.055, 8, 18), orange); ring.position.set(0.36, 0.43, Z0 - 0.09); ring.castShadow = true; g.add(ring);
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.4; box(0.05, 0.12, 0.12, 0.36 + Math.cos(a) * 0.17, 0.43 + Math.sin(a) * 0.17, Z0 - 0.09, white, 0, 0, a); }
  // the outboard, clamped on the transom: rounded hood over a lower pan with a red band, a long leg down to a
  // cavitation plate, the gearcase with its skeg and the propeller, the tiller with a rubber grip
  const ob = new THREE.Group(); ob.position.set(0, rowY(Z0, ROWS) - 0.02, Z0 - 0.05); ob.rotation.x = -0.05; g.add(ob);
  box(0.24, 0.16, 0.12, 0, 0, 0.03, metal, 0, 0, 0, ob);
  box(0.3, 0.16, 0.44, 0, 0.13, -0.25, metal, 0, 0, 0, ob);
  box(0.31, 0.04, 0.45, 0, 0.22, -0.25, red, 0, 0, 0, ob);
  const hood = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.16, 4, 12), metal); hood.rotation.x = Math.PI / 2; hood.scale.set(1, 1, 0.85); hood.position.set(0, 0.34, -0.26); hood.castShadow = true; ob.add(hood);
  for (const sx of [-1, 1]) box(0.006, 0.04, 0.26, sx * 0.152, 0.34, -0.26, white, 0, 0, 0, ob);
  box(0.11, 0.98, 0.17, 0, -0.45, -0.24, metal, 0, 0, 0, ob);
  box(0.3, 0.025, 0.36, 0, -0.8, -0.28, metal, 0, 0, 0, ob);
  const gear = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.2, 4, 10), metal); gear.rotation.x = Math.PI / 2; gear.position.set(0, -0.98, -0.27); ob.add(gear);
  box(0.03, 0.16, 0.12, 0, -1.1, -0.3, metal, 0, 0, 0, ob);
  const prop = new THREE.Group(); prop.position.set(0, -0.98, -0.46); ob.add(prop);
  for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.03), metal); b.position.y = 0.07; b.rotation.y = 0.35; const h = new THREE.Group(); h.rotation.z = i * 2.094; h.add(b); prop.add(h); }
  g.userData.prop = prop;
  box(0.05, 0.05, 0.5, 0, 0.16, 0.22, metal, 0.12, 0, 0, ob);
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.14, 8), black); grip.rotation.x = Math.PI / 2 + 0.12; grip.position.set(0, 0.13, 0.5); ob.add(grip);
  return g;
}
// ---- Part 8g: the bow machine gun (lifeboat level 2). A post on the bow, a swivel with a pitch cradle:
// receiver, a cooling jacket with holes, the barrel and flash hider, an ammo can with a belt, spade grips,
// and a small shield. The gunner sits on the bow seat (seat 3) and aims with the mouse. ----
export const MG = { rate: 0.1, dmg: 16, vox: 1, range: 170, spread: 0.014, mag: 100, total: 500, reload: 3.2, heatShot: 0.024, cool: 0.45, coolWait: 0.35, cold: 0.3, yaw: 1.9, pmin: -0.3, pmax: 0.6 };
const MG_SEAT = 3, MG_AT = new THREE.Vector3(0, 0.95, 1.75);
function addMg(r) {
  if (r.mg) return;
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.5, ...o });
  const steel = M('#2a2d30'), dark = M('#17191b'), olive = M('#4d5a36', { metalness: 0.2, roughness: 0.7 }), brass = M('#c9a03c', { metalness: 0.8, roughness: 0.3 });
  const part = (geo, m, x, y, z, par, rx = 0) => { const b = new THREE.Mesh(geo, m); b.position.set(x, y, z); b.rotation.x = rx; b.castShadow = true; par.add(b); return b; };
  const root = new THREE.Group(); root.position.copy(MG_AT); r.mesh.add(root);
  part(new THREE.CylinderGeometry(0.05, 0.08, 0.86, 10), steel, 0, -0.44, 0, root);           // the post down to the keel
  part(new THREE.BoxGeometry(0.3, 0.05, 0.3), steel, 0, -0.84, 0, root);
  const yawG = new THREE.Group(); root.add(yawG);
  part(new THREE.CylinderGeometry(0.09, 0.09, 0.08, 12), dark, 0, 0, 0, yawG);
  part(new THREE.BoxGeometry(0.05, 0.16, 0.12), steel, -0.1, 0.07, 0, yawG); part(new THREE.BoxGeometry(0.05, 0.16, 0.12), steel, 0.1, 0.07, 0, yawG);
  // the shield: a bent plate in front with a slot for the barrel
  // (kept below the gunner's eye line: the top edge sits just under the sights)
  for (const sx of [-1, 1]) { const pl = part(new THREE.BoxGeometry(0.26, 0.26, 0.025), olive, sx * 0.17, 0.07, 0.32, yawG); pl.rotation.y = sx * -0.25; }
  part(new THREE.BoxGeometry(0.1, 0.1, 0.025), olive, 0, -0.01, 0.34, yawG);
  const pitchG = new THREE.Group(); pitchG.position.y = 0.14; yawG.add(pitchG);
  const Z = Math.PI / 2;
  part(new THREE.BoxGeometry(0.12, 0.14, 0.46), steel, 0, 0, -0.02, pitchG);                    // receiver
  part(new THREE.BoxGeometry(0.13, 0.03, 0.3), dark, 0, 0.085, 0.02, pitchG);                   // feed cover
  part(new THREE.CylinderGeometry(0.048, 0.048, 0.52, 12), dark, 0, 0.0, 0.46, pitchG, Z);      // cooling jacket
  for (let i = 0; i < 5; i++) part(new THREE.BoxGeometry(0.1, 0.012, 0.03), steel, 0, 0.0, 0.26 + i * 0.1, pitchG);   // jacket ribs
  part(new THREE.CylinderGeometry(0.018, 0.018, 0.4, 8), steel, 0, 0, 0.88, pitchG, Z);         // barrel
  part(new THREE.CylinderGeometry(0.03, 0.026, 0.1, 8), dark, 0, 0, 1.1, pitchG, Z);            // flash hider
  part(new THREE.BoxGeometry(0.02, 0.06, 0.02), steel, 0, 0.07, 0.95, pitchG);                  // front sight
  part(new THREE.BoxGeometry(0.06, 0.05, 0.02), steel, 0, 0.1, -0.12, pitchG);                  // rear sight
  part(new THREE.BoxGeometry(0.15, 0.17, 0.24), olive, -0.15, -0.05, 0.02, pitchG);             // ammo can on the left
  for (let i = 0; i < 4; i++) part(new THREE.BoxGeometry(0.04, 0.03, 0.012), brass, -0.075 + i * 0.012, 0.04 - i * 0.02, 0.02, pitchG);   // the belt
  for (const sx of [-1, 1]) part(new THREE.CylinderGeometry(0.018, 0.018, 0.16, 8), dark, sx * 0.07, -0.02, -0.33, pitchG);   // spade grips
  part(new THREE.BoxGeometry(0.16, 0.025, 0.04), steel, 0, 0.05, -0.3, pitchG);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0, 1.17); pitchG.add(muzzle);
  r.mg = { yawG, pitchG, muzzle, gy: 0, gp: 0, ty: 0, tp: 0, mag: MG.mag, res: MG.total - MG.mag, heat: 0, over: false, cd: 0, reload: 0, idle: 0, kick: 0, sendT: 0 };
}
const mgDir = (r, out) => out.set(0, 0, 1).applyEuler(new THREE.Euler(-r.mg.gp, r.mg.gy + r.yaw, 0, 'YXZ'));
// the gunner's client: aim with the mouse (the view stops at the arc), fire, heat, belts
function rideMg(p, r, dt) {
  const g = r.mg;
  let rel = Math.atan2(Math.sin(p.yaw - Math.PI - r.yaw), Math.cos(p.yaw - Math.PI - r.yaw));
  if (Math.abs(rel) > MG.yaw) { rel = Math.sign(rel) * MG.yaw; p.yaw = rel + Math.PI + r.yaw; }
  p.pitch = clamp(p.pitch, MG.pmin, MG.pmax);
  g.ty = g.gy = rel; g.tp = g.gp = p.pitch;
  g.cd -= dt;
  // reloading a belt (R, or by itself when the belt runs out)
  if (g.reload > 0) {
    g.reload -= dt;
    if (g.reload <= 0) { const n = Math.min(MG.mag, g.res); g.mag = n; g.res -= n; sfx.reload?.(1); }
  } else if ((hit('reload') && g.mag < MG.mag && g.res > 0) || (g.mag <= 0 && g.res > 0 && IN.lmbHit)) { g.reload = MG.reload; g.res += g.mag; g.mag = 0; sfx.reload?.(0); }
  const firing = IN.lmb && g.reload <= 0 && !g.over && g.mag > 0;
  if (firing && g.cd <= 0) { fireMg(p, r); g.cd = MG.rate; g.heat += MG.heatShot; g.idle = 0; if (g.heat >= 1) { g.over = true; g.heat = 1; sfx.steam?.(); G.toast?.('🔥 The machine gun overheated: let it cool!', 'warn'); } }
  else if (!firing) { g.idle += dt; if (g.idle > MG.coolWait) g.heat = Math.max(0, g.heat - MG.cool * dt); }
  if (g.over && g.heat <= MG.cold) g.over = false;
  if (g.heat > 0.6 && Math.random() < dt * 8 * g.heat) { const m = g.muzzle.getWorldPosition(v1); FX.steam(m.x, m.y, m.z); }
  if (IN.lmbHit && g.mag <= 0 && g.res <= 0) sfx.empty?.();
  // guests tell the host where it points and what is left (the host shows it to everyone)
  if (isGuest()) { g.sendT -= dt; if (g.sendT <= 0) { g.sendT = 0.1; act('raftAim', r.id, Math.round(g.gy * 1000) / 1000, Math.round(g.gp * 1000) / 1000, g.mag, g.res); } }
  const heatBar = '▮'.repeat(Math.round(g.heat * 5)) + '▯'.repeat(5 - Math.round(g.heat * 5));
  return `🔫 ${g.reload > 0 ? 'reloading…' : `${g.mag} | ${g.res}`} · heat ${heatBar}${g.over ? ' OVERHEATED' : ''} · [LMB] fire · [${kn('reload')}] reload`;
}
function fireMg(p, r) {
  const g = r.mg;
  g.mag--; g.kick = 1;
  r.mesh.updateMatrixWorld(true);
  const muzzle = g.muzzle.getWorldPosition(new THREE.Vector3());
  const dir = mgDir(r, new THREE.Vector3());
  const sp = MG.spread * (1 + g.heat * 1.5) * (Math.abs(r.speed) > 3 ? 1.6 : 1);
  dir.x += rand(-sp, sp); dir.y += rand(-sp, sp) * 0.7; dir.z += rand(-sp, sp); dir.normalize();
  const h = hitscan(muzzle, dir, MG.range, p);
  const end = h ? h.point : muzzle.clone().addScaledVector(dir, MG.range);
  FX.tracer(muzzle, end);
  const hitN = bulletImpact(h, MG.dmg, MG.vox, p);
  if (hitN) { sfx.hit?.(hitN === 2); G.hitMarker = 0.18; G.hitHead = hitN === 2; }
  FX.flash(muzzle.x, muzzle.y, muzzle.z, 2);
  if (Math.random() < 0.5) FX.casing(muzzle.x - dir.x, muzzle.y - 0.1, muzzle.z - dir.z, rand(-0.5, 0.5) + Math.cos(r.yaw) * 1.5, rand(0.5, 1.2), rand(-0.5, 0.5) - Math.sin(r.yaw) * 1.5, null, 0.14);
  sfx.shot('mg', null);              // v0.6.33: its own sound ("shot_mg" in audio/list.json, else "shot")
  p.pitch = clamp(p.pitch + rand(0.002, 0.006), MG.pmin, MG.pmax); p.yaw += rand(-0.004, 0.004);
  const r2 = v => [Math.round(v.x * 100) / 100, Math.round(v.y * 100) / 100, Math.round(v.z * 100) / 100];
  G.netFx?.({ k: 'shot', w: 'mg', a: r2(muzzle), b: r2(end), mg: r.id });
}
// host: a guest gunner's aim and ammo
export function mgFromGuest(r, pid, gy, gp, mag, res) {
  if (!r.mg || r.riders[MG_SEAT] !== pid) return;
  r.mg.ty = clamp(+gy || 0, -MG.yaw, MG.yaw); r.mg.tp = clamp(+gp || 0, MG.pmin, MG.pmax);
  // v0.6.33: the rounds left can only go down (a reload moves them from the box into the belt)
  const m = clamp(Math.round(+mag || 0), 0, MG.mag), s = clamp(Math.round(+res || 0), 0, MG.total);
  if (m + s <= r.mg.mag + r.mg.res) { r.mg.mag = m; r.mg.res = s; }
}
// every frame for every boat with a gun: swing it to where it points (smoothly for other people's guns), recoil
function poseMg(r, dt) {
  const g = r.mg;
  if (!(G.me?.raft === r && G.me.onMg)) {
    if (r.riders[MG_SEAT] == null) { g.ty = 0; g.tp = -0.05; }
    g.gy += Math.atan2(Math.sin(g.ty - g.gy), Math.cos(g.ty - g.gy)) * (1 - Math.exp(-dt * 10));
    g.gp += (g.tp - g.gp) * (1 - Math.exp(-dt * 10));
  }
  g.kick = Math.max(0, g.kick - dt * 14);
  g.yawG.rotation.y = g.gy; g.pitchG.rotation.x = -g.gp; g.pitchG.position.z = -g.kick * 0.03;
}

// knock out planks to match the damage (and put them back for a fresh boat)
function showHoles(r) {
  const P = r.mesh.userData.planks;
  const want = Math.floor((1 - Math.max(0, r.hp) / RAFT.hp) * P.holes.length * 0.55);
  if (want === P.shown) return;
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  P.holes.forEach((i, n) => P.inst.setMatrixAt(i, n < want ? zero : P.mats[i]));
  P.inst.instanceMatrix.needsUpdate = true;
  P.shown = want;
}
// small wood chips on a hit; a burst of floating planks when it's smashed
const chipCol = new THREE.Color('#8a5a32');
function chips(r, n, power = 0.5, float = false) {
  for (let i = 0; i < n; i++) FX.gibs(r.x + rand(-0.6, 0.6), r.y + 0.45, r.z + rand(-1.5, 1.5), chipCol, { n: 1, kind: 'wood', power, size: float ? 1.2 : 0.55, life: rand(1.5, 3), float, floatLife: float ? rand(15, 30) : 0 });
}
export function raftWorld(r, x, y, z, out = new THREE.Vector3()) { return out.set(x, y, z).applyAxisAngle(Y, r.yaw).add(v2.set(r.x, r.y, r.z)); }
// where someone in seat `seat` sits (their feet on the floor boards), in the world
export function seatWorld(r, seat, out = new THREE.Vector3()) { const [sx, sz] = SEATS[seat] || SEATS[0]; return raftWorld(r, sx, 0.12, sz, out); }

// ---- v0.6.31: where it hangs. Davits on both sides of the ship; the boat hangs over the side away from the
// nearest enemy (the host checks every 1.5 s; when the enemy has been on the boat's side for three checks, the
// crew hoist it, swing it across and lower it on the other side: at most every 12 s). The spot along the hull is
// aft of the middle and clear of the boarding ladders; ships with tyre fenders hang it further out. ----
const kOf = (s, z) => clamp(Math.round(z / (2 * s.hl / s.nz) + s.nz / 2 - 0.5), 0, s.nz - 1);
const edgeAt = (s, z, side) => Math.abs(s.deckEdge(kOf(s, z), side));
function dockSpot(s) {
  const lz = s.ladK != null ? s.zOf(s.ladK) : 1e9, pref = -0.15 * s.hl;
  let best = 0, bs = -1e9;
  for (let z = -s.hl + 3.2; z <= s.hl - 3.6; z += 0.25) {
    const w = Math.min(s.halfAt(1, clamp((z - 2.2) / s.hl, -1, 1)), s.halfAt(1, clamp((z + 2.2) / s.hl, -1, 1)));
    const sc = -Math.abs(z - pref) - (Math.abs(z - lz) < 3.4 ? 100 : 0) - (w < s.hw * 0.7 ? 40 : 0);
    if (sc > bs) { bs = sc; best = z; }
  }
  return best;
}
function dockInfo(s) {
  const z = dockSpot(s), zf = clamp(z / s.hl, -1, 1);
  const fenders = (s.def?.extras || []).includes('fenders');
  return { z, off: Math.max(s.halfAt(1, zf), s.halfAt(0.6, zf)) + (fenders ? 1.75 : 1.25), y: Math.max(s.draft + 0.35, s.deckTop - 1.45) };
}
const dockLp = (r, side = r.side, out = new THREE.Vector3()) => out.set(side * r.dock.off, r.dock.y, r.dock.z);
const DAVIT_UP = 1.45;
function buildDavits(s, r) {
  const g = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: '#e6e3da', roughness: 0.6, metalness: 0.3 }), steel = new THREE.MeshStandardMaterial({ color: '#2b2f33', roughness: 0.5, metalness: 0.6 }), rope = new THREE.MeshStandardMaterial({ color: '#cbbf9a', roughness: 1 });
  const add = (geo, m, x, y, z, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.z = rz; o.castShadow = true; g.add(o); return o; };
  const dt = s.deckTop, top = dt + DAVIT_UP, off = r.dock.off;
  const ropeGeo = new THREE.BoxGeometry(0.03, 1, 0.03).translate(0, -0.5, 0), hookGeo = new THREE.BoxGeometry(0.08, 0.1, 0.05);
  r.falls = [];
  for (const side of [1, -1]) for (const dz of [-1.75, 1.75]) {
    const z = r.dock.z + dz, ex = Math.max(0.3, edgeAt(s, z, side) - 0.3);
    add(new THREE.BoxGeometry(0.15, DAVIT_UP + 0.05, 0.15), white, side * ex, dt + DAVIT_UP / 2, z);         // the post
    add(new THREE.BoxGeometry(off - ex + 0.15, 0.13, 0.13), white, side * (ex + off) / 2, top, z);          // the arm out over the side
    add(new THREE.BoxGeometry(0.08, 0.85, 0.08), white, side * (ex + 0.3), top - 0.3, z, -side * Math.PI / 4);   // a brace
    const blk = add(new THREE.CylinderGeometry(0.09, 0.09, 0.08, 10), steel, side * off, top - 0.12, z); blk.rotation.x = Math.PI / 2;
    const fall = new THREE.Mesh(ropeGeo, rope); fall.position.set(side * off, top - 0.18, z); g.add(fall);
    const hook = new THREE.Mesh(hookGeo, steel); g.add(hook);
    r.falls.push({ side, fall, hook });
  }
  s.group.add(g);
  return g;
}
// the falls (ropes): down to the boat on the side it hangs, short with a hook on the other side
function setFalls(r, lift = 0, hidden = false) {
  if (!r.falls) return;
  const top = r.ship.deckTop + DAVIT_UP - 0.18;
  for (const f of r.falls) {
    const len = r.state === 'docked' && !hidden && f.side === r.shownSide ? Math.max(0.2, top - (r.dock.y + lift + GUNWALE)) : 0.4;
    f.fall.scale.y = len; f.hook.position.set(f.fall.position.x, top - len - 0.04, f.fall.position.z);
  }
}
const SWAP = { up: 0.9, gone: 0.35, down: 0.9, lift: 0.7 };
function startSwap(r, side) { if (side === r.side) return; r.swap = { from: r.side, t: 0 }; r.side = side; }
// every frame while it hangs: in place, or being hoisted, swung across (out of sight for a moment) and lowered
function poseDocked(r, dt) {
  let side = r.side, lift = 0, hidden = false;
  if (r.swap) {
    const t = (r.swap.t += dt), a = SWAP.up, b = a + SWAP.gone, c = b + SWAP.down;
    if (t < a) { side = r.swap.from; lift = SWAP.lift * t / a; }
    else if (t < b) { side = r.swap.from; lift = SWAP.lift; hidden = true; }
    else if (t < c) lift = SWAP.lift * (1 - (t - b) / SWAP.down);
    else r.swap = null;
  }
  r.shownSide = side;
  dockLp(r, side, r.mesh.position).y += lift;
  r.mesh.rotation.set(0, 0, 0);
  r.mesh.visible = !hidden;
  setFalls(r, lift, hidden);
}
// host: which side is away from the nearest enemy ship (0 = no enemy near, or dead ahead / astern)
function awaySide(s) {
  let best = null, bd = 300;
  for (const e of enemiesOf(s)) { if (e.gone || e.sinking) continue; const d = Math.hypot(e.x - s.x, e.z - s.z); if (d < bd) { bd = d; best = e; } }
  if (!best) return 0;
  const lx = s.toLocal(v1.set(best.x, s.y, best.z)).x;
  return Math.abs(lx) < 5 ? 0 : lx > 0 ? -1 : 1;
}
function chooseSide(r, dt) {
  r.sideT -= dt; r.swapCd = Math.max(0, r.swapCd - dt);
  if (r.sideT > 0) return;
  r.sideT = 1.5;
  const want = awaySide(r.ship);
  if (!want || want === r.side) { r.wantN = 0; return; }
  if (++r.wantN < 3 || r.swapCd > 0 || r.swap) return;
  r.wantN = 0; r.swapCd = 12;
  startSwap(r, want);
  sendRaft(r);
}

// v0.6.26: the boat's own hit box, so shots, shells and blasts hit the boat itself (empty or not). It is a
// "target" (weapons.js targets()) while it floats. The people sitting low in it are mostly behind the planks:
// whatever is nearer along the shot is hit first. Shots fired from inside the boat pass out through it.
const BOX = { x: 0.97, y0: -0.15, y1: 0.8, z0: -2.55, z1: 2.45 };
function raftTarget(r) {
  const o = new THREE.Vector3(), d = new THREE.Vector3();
  return {
    isRaft: true, raft: r,
    get alive() { return r.state === 'float'; },
    center(out = new THREE.Vector3()) { return out.set(r.x, r.y + 0.3, r.z); },
    hitTest(origin, dir, max) {
      if (r.state !== 'float') return null;
      if (Math.hypot(origin.x - r.x, origin.z - r.z) > max + 4) return null;
      o.copy(origin).sub(v2.set(r.x, r.y, r.z)).applyAxisAngle(Y, -r.yaw); d.copy(dir).applyAxisAngle(Y, -r.yaw);
      if (Math.abs(o.x) < BOX.x + 0.3 && o.z > BOX.z0 - 0.3 && o.z < BOX.z1 + 0.3 && o.y < 2.2) return null;   // shooting from in the boat
      let t0 = 0, t1 = max;
      for (const [p, v, lo, hi] of [[o.x, d.x, -BOX.x, BOX.x], [o.y, d.y, BOX.y0, BOX.y1], [o.z, d.z, BOX.z0, BOX.z1]]) {
        if (Math.abs(v) < 1e-8) { if (p < lo || p > hi) return null; continue; }
        let a = (lo - p) / v, b = (hi - p) / v; if (a > b) [a, b] = [b, a];
        t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) return null;
      }
      return { dist: t0, head: false };
    },
    // friendly players can't wreck their own side's boat unless friendly fire is on; blasts do a bit less
    hurt(amount, by, kind) {
      if (by?.isPlayer && !G.ff && (r.ship?.team === 'player' || r.riders.some(Boolean))) return;
      raftHurt(r, kind === 'boom' ? amount * 0.6 : amount);
    },
  };
}

function makeRaft(id, ship) {
  const r = { id, ship, state: 'docked', x: 0, z: 0, y: 0, yaw: 0, speed: 0, hp: RAFT.hp, riders: [null, null, null, null], mesh: raftMesh(), netT: 0, bumpT: 0, inp: null,
    side: 1, shownSide: 1, swap: null, sideT: 0, swapCd: 0, wantN: 0, synced: false };
  r.tgt = raftTarget(r);
  if (ship?.lifeboat >= 2) addMg(r);
  if (ship) {
    r.dock = dockInfo(ship);
    if (!isGuest()) r.side = awaySide(ship) || 1;
    ship.group.add(r.mesh); r.dav = buildDavits(ship, r); poseDocked(r, 0); ship.boat = r;
  } else G.scene.add(r.mesh);
  G.rafts.push(r);
  return r;
}
function sendRaft(r) {
  if (isGuest()) return;
  const m = { k: 'raft', id: r.id, s: r.state, p: [Math.round(r.x * 100) / 100, Math.round(r.z * 100) / 100, Math.round(r.yaw * 1000) / 1000], v: Math.round(r.speed * 100) / 100, hp: Math.round(r.hp), r: r.riders, sd: r.side };
  if (r.mg) { m.mg = 1; m.g = [Math.round(r.mg.ty * 1000) / 1000, Math.round(r.mg.tp * 1000) / 1000]; m.a = [r.mg.mag, r.mg.res]; }
  G.netFx?.(m);
}
export function launchRaft(r) {
  if (r.state !== 'docked' || !r.ship) return;
  const s = r.ship, p = s.toWorld(dockLp(r, r.side, v1));
  r.swap = null; r.mesh.visible = true;
  r.mesh.parent?.remove(r.mesh); G.scene.add(r.mesh);
  r.state = 'float'; r.x = p.x; r.z = p.z; r.y = waveHeight(p.x, p.z); r.yaw = s.yaw; r.speed = 0;
  r.nx = r.x; r.nz = r.z; r.nyaw = r.yaw;
  setFalls(r);
  sfx.splash?.(p, 1);
  sendRaft(r);
}
function sinkRaft(r) {
  if (r.state === 'sunk') return;
  r.state = 'sunk'; r.sinkT = 0; r.riders = [null, null, null, null];
  r.sinkRoll = rand(-0.6, 0.6);
  chips(r, 14, 0.9, true);                      // planks everywhere
  FX.splash?.(r.x, r.y, r.z, 1.4); sfx.splash?.(v1.set(r.x, r.y, r.z), 1.2);
  if (G.me?.raft === r) leaveRaft(G.me, true);
  G.toast?.('🛟 A lifeboat was smashed to pieces!', 'warn');
  sendRaft(r);
}
function removeRaft(r) { r.mesh.parent?.remove(r.mesh); r.dav?.parent?.remove(r.dav); G.rafts = G.rafts.filter(x => x !== r); }
// host: damage; guests ask the host
export function raftHurt(r, n) {
  if (r.state !== 'float') return;
  if (isGuest()) { act('raftHit', r.id, Math.round(n)); return; }
  r.hp -= n; sfx.wood?.(v1.set(r.x, r.y, r.z));
  chips(r, n > 25 ? 4 : 2);
  if (r.hp <= 0) sinkRaft(r); else sendRaft(r);
}
// launchedOnly: a campaign stop ends; the boats left on the water go, the dock hangs a new one in the davits
export function clearLifeboats(launchedOnly = false) {
  for (const r of [...G.rafts]) {
    if (launchedOnly && r.state === 'docked') continue;
    if (G.me?.raft === r) leaveRaft(G.me, true);
    removeRaft(r);
    if (launchedOnly) G.netFx?.({ k: 'raft', id: r.id, s: 'gone' });
  }
  for (const s of G.ships) if (s.boat && (!launchedOnly || s.boat.state !== 'docked')) s.boat = null;
  if (!launchedOnly) G.rafts = [];
}

export function updateLifeboats(dt) {
  for (const s of G.ships) if (s.lifeboat >= 1 && !s.boat && !s.sinking && !s.sunk && !s.gone) makeRaft(s.id, s);
  for (const r of [...G.rafts]) {
    if (r.state === 'docked') {
      if (r.ship?.lifeboat >= 2 && !r.mg) addMg(r);            // bought the gun while the boat hangs in the davits
      if (!r.ship || r.ship.gone) { removeRaft(r); continue; }
      if (!isGuest()) {
        if (r.ship.sinking || r.ship.sunk) { launchRaft(r); continue; }
        chooseSide(r, dt);
        r.netT -= dt; if (r.netT <= 0) { r.netT = 3; sendRaft(r); }     // (late joiners learn the side too)
      }
      poseDocked(r, dt);
      continue;
    }
    if (r.state === 'sunk') {
      // the heavy motor drags the stern down first, then she rolls and goes under
      r.sinkT += dt;
      const t = r.sinkT, m = r.mesh;
      m.position.y = waveHeight(r.x, r.z) - Math.max(0, t - 0.4) * 0.45 - t * t * 0.03;
      m.rotation.x = -Math.min(0.55, t * 0.22); m.rotation.z = r.sinkRoll * Math.min(1, t / 4);
      if (Math.random() < dt * 6) FX.splash?.(r.x + rand(-1, 1), waveHeight(r.x, r.z), r.z + rand(-1.5, 1.5), 0.25);
      if (t > 7) removeRaft(r);
      continue;
    }
    if (isGuest()) {
      if (G.me?.raft === r && G.me.raftSeat === 0) predictRaft(r, dt);
      else {
        const k = 1 - Math.exp(-dt * 8);
        r.x += (r.nx - r.x) * k; r.z += (r.nz - r.z) * k;
        r.yaw += Math.atan2(Math.sin(r.nyaw - r.yaw), Math.cos(r.nyaw - r.yaw)) * k;
        r.speed = r.nv || 0;                       // (for the bow wave and the lifted bow)
      }
    } else hostStep(r, dt);
    r.y = damp(r.y, waveHeight(r.x, r.z) - 0.05, 6, dt);
    r.mesh.position.set(r.x, r.y, r.z);
    // bow lifts with speed, rolls in the waves and into turns
    r.mesh.rotation.set(Math.sin(G.t * 1.3 + r.id) * 0.05 - Math.min(0.12, Math.abs(r.speed) * 0.012), r.yaw, Math.sin(G.t * 1.7 + r.id) * 0.07 + (r.turn || 0) * 0.08, 'YXZ');
    const pr = r.mesh.userData.prop; if (pr) pr.rotation.z += dt * (r.riders[0] ? 8 + Math.abs(r.speed) * 4 : 0);
    if (Math.abs(r.speed) > 3 && Math.random() < dt * 10) FX.splash?.(r.x - Math.sin(r.yaw) * 2.4, r.y, r.z - Math.cos(r.yaw) * 2.4, 0.2);
    if (r.mg) poseMg(r, dt);
    showHoles(r);
  }
}
function hostStep(r, dt) {
  r.riders = r.riders.map(id => id && G.players.some(p => p.id === id && p.alive) ? id : null);
  const inp = r.riders[0] && r.inp && G.t - r.inp.t < 1.5 ? r.inp : null;
  driveStep(r, inp, dt);
  // ships: only once people are aboard (a ram hurts the boat, never the ship)
  const fx = Math.sin(r.yaw), fz = Math.cos(r.yaw);
  r.bumpT -= dt;
  if (r.riders.some(Boolean)) for (const s of G.ships) {
    if (s.sunk || s.gone) continue;
    const lp = s.toLocal(v1.set(r.x, 0.3, r.z));
    if (!s.inBox(lp, 1.6)) continue;
    if (s.snapped && (lp.z - s.snapped.z) * s.snapped.side > 0) continue;       // where a snapped ship's lost half was
    const hw = s.halfAt(clamp(lp.y / s.deckTop, 0, 1), clamp(lp.z / s.hl, -1, 1)) + 1.1;
    if (Math.abs(lp.x) >= hw) continue;
    lp.x = Math.sign(lp.x || 1) * hw;
    const w = s.toWorld(lp); r.x = w.x; r.z = w.z;
    const sv = s.velocity(v2), rel = Math.hypot(sv.x - fx * r.speed, sv.z - fz * r.speed);
    if (rel > 2.5 && r.bumpT <= 0) { r.bumpT = 0.6; raftHurt(r, rel * 4); }
    r.speed *= 0.5;
  }
  r.netT -= dt;
  if (r.netT <= 0) { r.netT = 0.12; sendRaft(r); }
}
// the motor, the rudder, the drift and the shore (the host for every boat; a guest driver for his own, ahead of
// the host's word: see predictRaft)
function driveStep(r, inp, dt) {
  if (inp) {
    const thr = clamp(inp.thr, -1, 1), rud = clamp(inp.rud, -1, 1);
    const want = thr > 0 ? RAFT.top * thr : RAFT.back * thr;
    r.speed += clamp(want - r.speed, -RAFT.acc * dt, RAFT.acc * dt);
    r.yaw += rud * RAFT.turn * dt * clamp(Math.abs(r.speed) / 3, 0.3, 1) * (r.speed < -0.2 ? -1 : 1);
    r.turn = damp(r.turn || 0, -rud * clamp(r.speed / RAFT.top, -1, 1), 4, dt);
  } else {
    // v0.6.31: nobody at the motor. She carries her way a long time, then keeps drifting slowly the way she
    // was going (a fresh boat drifts off ahead), and the sea turns her a little now and then
    const want = (r.speed < -0.05 ? -1 : 1) * RAFT.drift;
    r.speed += clamp(want - r.speed, -RAFT.coast * dt, RAFT.coast * 0.6 * dt);
    r.yaw += Math.sin(G.t * 0.11 + (+r.id || 0) * 1.7) * 0.05 * dt;
    r.turn = damp(r.turn || 0, 0, 3, dt);
  }
  const fx = Math.sin(r.yaw), fz = Math.cos(r.yaw);
  r.x += fx * r.speed * dt; r.z += fz * r.speed * dt;
  if (groundHeight(r.x, r.z) > -0.4) { r.x -= fx * r.speed * dt * 1.5; r.z -= fz * r.speed * dt * 1.5; r.speed *= -0.3; }
}
// v0.6.33: a guest at the motor moves his own boat at once (it used to wait a round trip for the host) and is
// pulled gently towards where the host has it now: its last word moved on by its speed for the time it took
// to get here. Far off (a ram, a shore the guest didn't see) = jump there.
function predictRaft(r, dt) {
  driveStep(r, r.inp && G.t - r.inp.t < 1.5 ? r.inp : null, dt);
  const lead = clamp(((NET.ping.get('p0') || 80) / 2 + 60) / 1000, 0, 0.5) + (G.t - (r.netAt ?? G.t));
  const tx = r.nx + Math.sin(r.nyaw) * (r.nv || 0) * lead, tz = r.nz + Math.cos(r.nyaw) * (r.nv || 0) * lead;
  if (Math.hypot(tx - r.x, tz - r.z) > 6) { r.x = tx; r.z = tz; r.yaw = r.nyaw; r.speed = r.nv || 0; return; }
  const k = 1 - Math.exp(-dt * 2);
  r.x += (tx - r.x) * k; r.z += (tz - r.z) * k;
  r.yaw += Math.atan2(Math.sin(r.nyaw - r.yaw), Math.cos(r.nyaw - r.yaw)) * k * 0.5;
}

// guests: the host's word on a boat
export function applyRaftNet(m) {
  let r = G.rafts.find(x => x.id === m.id);
  if (m.s === 'gone') { if (r) { if (G.me?.raft === r) leaveRaft(G.me, true); removeRaft(r); if (r.ship?.boat === r) r.ship.boat = null; } return; }
  if (!r) { const s = G.ships.find(x => x.id === m.id); r = makeRaft(m.id, s?.lifeboat ? s : null); if (!r.ship) { r.state = 'float'; [r.x, r.z, r.yaw] = m.p; } }
  // the side it hangs on: swung across when it changes (the first word just puts it there)
  if (m.sd && r.ship && r.state === 'docked' && m.sd !== r.side) { if (r.synced) startSwap(r, m.sd); else r.side = r.shownSide = m.sd; }
  r.synced = true;
  if (m.s === 'float' && r.state === 'docked') launchRaft(r);
  if (m.p) { [r.nx, r.nz, r.nyaw] = m.p; r.netAt = G.t; }
  if (m.v != null) r.nv = m.v;
  if (m.mg && !r.mg) addMg(r);
  if (r.mg && m.g && !(G.me?.raft === r && G.me.onMg)) { [r.mg.ty, r.mg.tp] = m.g; if (m.a) [r.mg.mag, r.mg.res] = m.a; }
  if (m.hp < r.hp && r.state === 'float') chips(r, r.hp - m.hp > 25 ? 4 : 2);       // a hit the host saw
  r.hp = m.hp; if (m.r) r.riders = m.r;
  if (m.s === 'sunk' && r.state !== 'sunk') sinkRaft(r);
}
// host: a seat for this player (-1 = full / not afloat)
export function boardRaft(p, r) {
  if (r.state !== 'float') return -1;
  let i = r.riders.indexOf(p.id);
  if (i < 0) i = (r.mg ? [0, MG_SEAT, 1, 2] : [0, 1, 2, 3]).find(k => r.riders[k] == null) ?? -1;   // with a gun: driver, then gunner
  if (i < 0) return -1;
  r.riders[i] = p.id; sendRaft(r);
  return i;
}
// host: move a rider to a free seat (v0.6.35: alone in the boat you can go from the motor to the gun and back)
export function moveRaftSeat(pid, r, seat) {
  const i = r.riders.indexOf(pid);
  if (r.state !== 'float' || i < 0 || !(seat >= 0 && seat < SEATS.length) || r.riders[seat] != null) return -1;
  r.riders[i] = null; r.riders[seat] = pid; sendRaft(r);
  return seat;
}
// the local player: [seat key] = the next free seat, motor first, then the gun, then the others
export async function changeSeat(p) {
  const r = p.raft;
  if (!r || p.seatBusy) return;
  const to = [0, MG_SEAT, 1, 2].find(k => k !== p.raftSeat && r.riders[k] == null);
  if (to == null) return G.toast?.('Every other seat is taken.');
  p.seatBusy = true;
  try {
    const got = isGuest() ? await act('raftSeat', r.id, to) : moveRaftSeat(p.id, r, to);
    if (got == null || got < 0 || p.raft !== r) return G.toast?.('That seat was just taken.');
    p.raftSeat = got;
    p.onMg = got === MG_SEAT && !!r.mg;
    p.yaw = r.yaw + Math.PI; p.pitch = p.onMg ? 0 : -0.1; p.raftYaw0 = r.yaw;
    G.toast?.(got === 0 ? `At the motor: ${kn('forward')}/${kn('back')} motor · ${kn('left')}/${kn('right')} steer`
      : p.onMg ? 'On the machine gun: hold LMB to fire'
      : 'On a thwart: you can shoot from here');
  } finally { p.seatBusy = false; }
}
export function unboardRaft(pid, r) { const i = r.riders.indexOf(pid); if (i >= 0) { r.riders[i] = null; sendRaft(r); } }

export async function enterRaft(p, r) {
  const seat = isGuest() ? await act('raftBoard', r.id) : boardRaft(p, r);
  if (seat == null || seat < 0) return G.toast?.('The lifeboat is full.');
  p.leaveStation();
  if (p.holding) p.drop();
  p.detach?.();
  p.mode = 'raft'; p.raft = r; p.raftSeat = seat; p.raftYaw0 = r.yaw; p.yaw = r.yaw + Math.PI; p.pitch = -0.1;
  p.onMg = seat === MG_SEAT && !!r.mg;
  if (p.onMg) { p.yaw = r.yaw + Math.PI; p.pitch = 0; }
  G.toast?.(seat === 0 ? `Lifeboat: ${kn('forward')}/${kn('back')} motor · ${kn('left')}/${kn('right')} steer · ${kn('use')} jump out`
    : p.onMg ? `Bow machine gun: hold LMB to fire · ${kn('reload')} reload · watch the heat · ${kn('use')} jump out`
    : `Lifeboat: you can shoot from here · ${kn('use')} jump out`);
}
export function leaveRaft(p, thrown = false) {
  if (p.mode !== 'raft') return;
  const r = p.raft;
  p.mode = 'walk'; p.raft = null; p.onMg = false;
  if (!r) return;
  if (isGuest()) act('raftLeave', r.id); else unboardRaft(p.id, r);
  p.frame = null; p.vel.set(0, 0, 0);
  p.pos.set(r.x + Math.cos(r.yaw) * 1.6, r.y + 0.2, r.z - Math.sin(r.yaw) * 1.6);
  void thrown;
}
// the local player in a boat, every frame
export function rideRaft(p, dt) {
  const r = p.raft;
  if (!r || r.state !== 'float' || (!isGuest() && !r.riders.includes(p.id))) return leaveRaft(p, true);
  if (hit('use')) return leaveRaft(p);
  if (hit('seat')) changeSeat(p);
  p.yaw += r.yaw - p.raftYaw0; p.raftYaw0 = r.yaw;          // you turn with the boat
  seatWorld(r, p.raftSeat, v1);                  // sitting on the thwart (feet on the floor boards)
  p.frame = null; p.pos.copy(v1); p.vel.set(0, 0, 0);
  p.crouch = 1; p.height = 1.15; p.eye = 1.05;
  p.swimming = false; p.underwater = false; p.inSea = false; p.oxygen = 1;
  if (p.raftSeat === 0) {
    const thr = (down('forward') ? 1 : 0) - (down('back') ? 1 : 0), rud = (down('left') ? 1 : 0) - (down('right') ? 1 : 0);
    r.inp = { thr, rud, t: G.t };                 // (a guest's own copy drives his prediction)
    if (isGuest()) {
      r.sendT = (r.sendT || 0) - dt;
      if (r.sendT <= 0 || thr !== r.lastThr || rud !== r.lastRud) { r.sendT = 0.15; r.lastThr = thr; r.lastRud = rud; act('raftDrive', r.id, thr, rud); }
    }
  }
  p.onMg = p.raftSeat === MG_SEAT && !!r.mg;
  const seatTip = r.riders.some((id, k) => id == null && k !== p.raftSeat) ? ` · [${kn('seat')}] ${r.mg && p.raftSeat !== MG_SEAT && r.riders[MG_SEAT] == null && r.riders[0] != null ? 'to the gun' : 'change seat'}` : '';
  if (p.onMg) { p.prompt = `🛟 ${Math.max(0, Math.round(r.hp))}/${RAFT.hp} · ${rideMg(p, r, dt)}${seatTip} · [${kn('use')}] jump out`; return; }
  p.prompt = `🛟 Lifeboat ${Math.max(0, Math.round(r.hp))}/${RAFT.hp} · ${p.raftSeat === 0 ? `${kn('forward')}/${kn('back')} motor · ${kn('left')}/${kn('right')} steer` : 'shoot from here'}${seatTip} · [${kn('use')}] jump out`;
}
// what the player can do with boats nearby
export function raftInteract(p) {
  const out = [];
  for (const r of G.rafts) {
    if (r.state === 'docked' && r.ship && p.frame === r.ship) {
      if (r.swap) continue;                                  // being swung across
      const s = r.ship, x = r.side * Math.max(0.3, edgeAt(s, r.dock.z, r.side) - 0.7);
      out.push({ kind: 'raft', p: s.toWorld(new THREE.Vector3(x, s.deckTop + 0.9, r.dock.z)), label: '🛟 Lower the lifeboat', use: () => isGuest() ? act('raftLaunch', r.id) : launchRaft(r) });
    } else if (r.state === 'float' && p.mode !== 'raft') {
      const n = r.riders.filter(Boolean).length;
      if (n < 4) out.push({ kind: 'raft', p: new THREE.Vector3(r.x, r.y + 0.6, r.z), label: `🛟 Board the lifeboat (${n}/4 aboard)`, use: () => enterRaft(p, r) });
    }
  }
  return out;
}
