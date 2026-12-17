// Sailors and players (remote avatars, enemy crews, your hired crew): one skinned mesh per body on a 13-bone
// skeleton, built in code from boxes. 3 draw calls (the fixed colours, the shirt, the cap) + the rifle.
// The shirt and cap take the team look (ai.js LOOKS). `detail` 'low' (the Characters setting: Simple) is fewer
// boxes on the same skeleton and casts no shadow, so the animation is the same.
// poseBody() poses it every frame: a walk cycle whose step length matches the distance walked (no sliding feet),
// arms that hold the rifle (two-bone reach to the grip and the handguard), crouch, swim, ladder and a fall when dead.
import * as THREE from 'three';
import { S, damp } from './state.js';

const C = {
  skin: '#c99a74', bone: '#d9d4c0', pants: '#2c2a30', boots: '#1b1714', belt: '#4a3420', buckle: '#b89a4a',
  hair: '#3a2a1c', eye: '#141414', ghostEye: '#3dff9a', metal: '#2a2a2c', wood: '#5a3a22',
};
const FIX = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
const FIX_GHOST = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, emissive: '#0a2a18', emissiveIntensity: 0.5 });
const GUN_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.45, roughness: 0.5 });
export const CAP_BLACK = new THREE.MeshStandardMaterial({ color: '#1b1b1b', roughness: 0.6 });
const PLACEHOLDER = new THREE.MeshStandardMaterial({ color: '#888' });   // until paint() puts the team look on

// the skeleton in its rest pose (model space, feet at 0, facing +z). L = +x side, R = -x side (the rifle hand).
const BONES = ['root', 'hips', 'spine', 'chest', 'head', 'armUL', 'armLL', 'armUR', 'armLR', 'legUL', 'legLL', 'legUR', 'legLR'];
const AT = {
  root: [0, 0, 0], hips: [0, 0.95, 0], spine: [0, 1.06, 0], chest: [0, 1.26, 0], head: [0, 1.53, 0],
  armUL: [0.25, 1.45, 0], armLL: [0.25, 1.13, 0], armUR: [-0.25, 1.45, 0], armLR: [-0.25, 1.13, 0],
  legUL: [0.1, 0.92, 0], legLL: [0.1, 0.5, 0], legUR: [-0.1, 0.92, 0], legLR: [-0.1, 0.5, 0],
};
const PARENT = { hips: 'root', spine: 'hips', chest: 'spine', head: 'chest', armUL: 'chest', armLL: 'armUL', armUR: 'chest', armLR: 'armUR', legUL: 'hips', legLL: 'legUL', legUR: 'hips', legLR: 'legUR' };
const UPPER = 0.32, LOWER = 0.31;      // shoulder to elbow, elbow to the middle of the hand
const LEG = 0.92;                      // hip to the ground

// ---------- geometry: boxes (and a few cylinders) glued into one, each part riding one bone ----------
// part = [bone, group (0 fixed colour, 1 shirt, 2 cap), colour, geometry]
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
function partsFor(detail, captain, ghost) {
  const P = [], skin = ghost ? C.bone : C.skin;
  const add = (bone, grp, col, geo) => P.push([bone, grp, col, geo]);
  const sleeve = (bone, geo) => ghost ? add(bone, 0, C.bone, geo) : add(bone, 1, null, geo);   // the ghost crew: red rags on bare bones
  if (detail === 'low') {
    for (const s of [1, -1]) {
      const L = s > 0 ? 'L' : 'R';
      add('legU' + L, 0, C.pants, box(0.14, 0.88, 0.16, s * 0.1, 0.48, 0));
      sleeve('armU' + L, box(0.11, 0.66, 0.12, s * 0.25, 1.13, 0));
    }
    add('hips', 0, C.pants, box(0.34, 0.2, 0.2, 0, 0.93, 0));
    add('chest', 1, null, box(0.4, 0.5, 0.23, 0, 1.28, 0));
    add('head', 0, skin, box(0.23, 0.28, 0.24, 0, 1.69, 0));
  } else {
    for (const s of [1, -1]) {
      const L = s > 0 ? 'L' : 'R', x = s * 0.1, ax = s * 0.25;
      add('legL' + L, 0, C.boots, box(0.13, 0.1, 0.25, x, 0.05, 0.035));
      add('legL' + L, 0, C.pants, box(0.12, 0.42, 0.14, x, 0.31, 0));
      add('legU' + L, 0, C.pants, box(0.145, 0.44, 0.165, x, 0.71, 0));
      sleeve('armU' + L, box(0.115, 0.33, 0.125, ax, 1.295, 0));
      sleeve('armL' + L, box(0.1, 0.25, 0.105, ax, 1.005, 0));
      add('armL' + L, 0, skin, box(0.085, 0.1, 0.1, ax, 0.82, 0));
      add('head', 0, ghost ? C.ghostEye : C.eye, box(0.04, 0.035, 0.012, s * 0.055, 1.72, 0.122));
    }
    add('hips', 0, C.pants, box(0.34, 0.2, 0.2, 0, 0.92, 0));
    add('hips', 0, C.belt, box(0.35, 0.05, 0.21, 0, 1.02, 0));
    add('hips', 0, C.buckle, box(0.06, 0.04, 0.02, 0, 1.02, 0.11));
    add('spine', 1, null, box(0.33, 0.24, 0.19, 0, 1.16, 0));
    add('chest', 1, null, box(0.42, 0.27, 0.235, 0, 1.38, 0));
    add('head', 0, skin, box(0.1, 0.08, 0.1, 0, 1.55, 0));
    add('head', 0, skin, box(0.23, 0.26, 0.24, 0, 1.71, 0));
    add('head', 0, skin, box(0.035, 0.05, 0.04, 0, 1.68, 0.13));
    add('head', 0, C.hair, box(0.235, 0.12, 0.08, 0, 1.77, -0.09));
  }
  if (captain) {          // a peaked officer's cap, always black
    add('head', 2, null, new THREE.CylinderGeometry(0.15, 0.14, 0.11, 12).translate(0, 1.9, 0));
    add('head', 2, null, new THREE.CylinderGeometry(0.175, 0.175, 0.03, 12).translate(0, 1.85, 0));
    add('head', 2, null, box(0.18, 0.02, 0.08, 0, 1.84, 0.16));
  } else {                // a sailor's cap with a short peak
    add('head', 2, null, box(0.25, 0.08, 0.26, 0, 1.875, -0.005));
    add('head', 2, null, box(0.2, 0.025, 0.09, 0, 1.845, 0.15));
  }
  return P;
}
const cache = new Map();
function bodyGeometry(detail, captain, ghost) {
  const key = detail + (captain ? 'C' : 'S') + (ghost ? 'G' : '');
  if (cache.has(key)) return cache.get(key);
  const parts = partsFor(detail, captain, ghost).sort((a, b) => a[1] - b[1]);
  const pos = [], nor = [], col = [], si = [], sw = [], idx = [];
  const groups = [];
  const tmp = new THREE.Color();
  for (const [bone, grp, colr, g] of parts) {
    const base = pos.length / 3, bi = BONES.indexOf(bone);
    const p = g.attributes.position, n = g.attributes.normal;
    tmp.set(colr || '#ffffff');
    for (let v = 0; v < p.count; v++) {
      pos.push(p.getX(v), p.getY(v), p.getZ(v)); nor.push(n.getX(v), n.getY(v), n.getZ(v));
      col.push(tmp.r, tmp.g, tmp.b); si.push(bi, 0, 0, 0); sw.push(1, 0, 0, 0);
    }
    const start = idx.length;
    for (let v = 0; v < g.index.count; v++) idx.push(base + g.index.getX(v));
    const last = groups[groups.length - 1];
    if (last && last.m === grp) last.n += idx.length - start; else groups.push({ s: start, n: idx.length - start, m: grp });
    g.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  geo.setIndex(idx);
  for (const g of groups) geo.addGroup(g.s, g.n, g.m);
  cache.set(key, geo);
  return geo;
}
// the rifle: receiver, barrel, magazine, wooden stock (forward = +z, the grip at the origin)
let gunGeo = null;
function rifleGeometry() {
  if (gunGeo) return gunGeo;
  const parts = [[C.metal, box(0.055, 0.085, 0.4, 0, 0.02, 0.1)], [C.metal, box(0.03, 0.03, 0.3, 0, 0.035, 0.44)], [C.metal, box(0.04, 0.13, 0.06, 0, -0.07, 0.14)],
    [C.wood, box(0.05, 0.1, 0.22, 0, -0.005, -0.2)], [C.wood, box(0.045, 0.05, 0.16, 0, -0.005, 0.32)]];
  const pos = [], nor = [], col = [], idx = [], tmp = new THREE.Color();
  for (const [c, g] of parts) {
    const base = pos.length / 3, p = g.attributes.position, n = g.attributes.normal;
    tmp.set(c);
    for (let v = 0; v < p.count; v++) { pos.push(p.getX(v), p.getY(v), p.getZ(v)); nor.push(n.getX(v), n.getY(v), n.getZ(v)); col.push(tmp.r, tmp.g, tmp.b); }
    for (let v = 0; v < g.index.count; v++) idx.push(base + g.index.getX(v));
    g.dispose();
  }
  gunGeo = new THREE.BufferGeometry();
  gunGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  gunGeo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  gunGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  gunGeo.setIndex(idx);
  return gunGeo;
}

export const bodyDetail = () => S.bodies === 'simple' ? 'low' : 'full';
const GUN_AT = new THREE.Vector3(-0.1, 0.1, 0.22);      // the rifle grip, in the chest bone's space (right side, chest high)
// a new body: { mesh (SkinnedMesh), b (bones by name), gun, hand (a group in front for carried things), mats }
export function makeBody({ captain = false, ghost = false, detail = bodyDetail() } = {}) {
  const geo = bodyGeometry(detail, captain, ghost);
  const mats = [ghost ? FIX_GHOST : FIX, PLACEHOLDER, captain ? CAP_BLACK : PLACEHOLDER];
  const mesh = new THREE.SkinnedMesh(geo, mats);
  const b = {};
  for (const n of BONES) {
    const bone = new THREE.Bone(); bone.name = n; b[n] = bone;
    const at = AT[n], par = PARENT[n] ? AT[PARENT[n]] : [0, 0, 0];
    bone.position.set(at[0] - par[0], at[1] - par[1], at[2] - par[2]);
  }
  for (const n of BONES) if (PARENT[n]) b[PARENT[n]].add(b[n]);
  mesh.add(b.root);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(BONES.map(n => b[n])));
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.6, 0), 2.1);     // standing, lying or swimming
  mesh.castShadow = detail !== 'low';
  const gun = new THREE.Mesh(rifleGeometry(), GUN_MAT);
  gun.position.copy(GUN_AT); gun.castShadow = detail !== 'low';
  b.chest.add(gun);
  const hand = new THREE.Group(); hand.position.set(0, -0.11, 0.45); b.chest.add(hand);
  return { mesh, b, gun, hand, mats, detail, phase: 0, swing: 0, kick: 0, ready: 0, crouch: 0, seed: Math.random() * 6.28 };
}
// move the carried-things group (and what's in it) to a new body
export function moveHand(from, to) { while (from.hand.children.length) to.hand.add(from.hand.children[0]); }

// ---------- posing ----------
const DOWN = new THREE.Vector3(0, -1, 0);
const vS = new THREE.Vector3(), vT = new THREE.Vector3(), vE = new THREE.Vector3(), vU = new THREE.Vector3(), vV = new THREE.Vector3(), vF = new THREE.Vector3();
const qI = new THREE.Quaternion();
// reach: point the upper arm and forearm so the hand lands on t (chest space); the elbow bends towards `pole`
function reach(upper, lower, t, pole) {
  vS.copy(upper.position);                                   // the shoulder, in chest space
  vU.subVectors(t, vS);
  const d = Math.min(UPPER + LOWER - 0.002, Math.max(Math.abs(UPPER - LOWER) + 0.01, vU.length()));
  vU.normalize();
  const ca = THREE.MathUtils.clamp((UPPER * UPPER + d * d - LOWER * LOWER) / (2 * UPPER * d), -1, 1), sa = Math.sqrt(1 - ca * ca);
  vV.copy(pole).addScaledVector(vU, -pole.dot(vU)).normalize();
  vE.copy(vS).addScaledVector(vU, UPPER * ca).addScaledVector(vV, UPPER * sa);          // the elbow
  upper.quaternion.setFromUnitVectors(DOWN, vF.subVectors(vE, vS).normalize());
  vF.copy(vS).addScaledVector(vU, d).sub(vE).normalize();                               // elbow to hand, chest space
  qI.copy(upper.quaternion).invert();
  lower.quaternion.setFromUnitVectors(DOWN, vF.applyQuaternion(qI));
}
const POLE_R = new THREE.Vector3(-0.7, -1, -0.4).normalize(), POLE_L = new THREE.Vector3(0.7, -1, -0.2).normalize();
const GRIP = new THREE.Vector3(0, -0.04, -0.02), FORE = new THREE.Vector3(0, -0.03, 0.25);

// o: { dist (m walked this frame), spd (m/s), dt, t, pitch (rad, up +), state: 'stand' | 'crouch' | 'swim' | 'climb' | 'sit' | 'dead',
//      ('sit': on a lifeboat thwart about 0.27 m above the feet, thighs forward, shins down; arms as standing)
//      deadT, ready (0 = rifle low, 1 = aimed), hold (rifle out), carry (both hands forward), fallDir (+1 back, -1 face down) }
export function poseBody(B, o) {
  const b = B.b, dt = o.dt, t = o.t + B.seed, st = o.state || 'stand';
  for (const n of BONES) { if (n !== 'root') b[n].rotation.set(0, 0, 0); }
  b.root.rotation.set(0, 0, 0); b.root.position.set(0, 0, 0);
  B.gun.visible = !!o.hold && st !== 'swim' && st !== 'climb' && st !== 'dead';
  B.crouch = damp(B.crouch, st === 'crouch' ? 1 : 0, 12, dt);
  B.ready = damp(B.ready, o.ready ?? 1, 6, dt);
  B.kick = Math.max(0, B.kick - dt * 6);
  const pitch = THREE.MathUtils.clamp(o.pitch || 0, -1.2, 1.2) * B.ready;      // the body follows the aim only when aiming
  const low = 1 - B.ready;                                                       // rifle held low (barrel down and across)

  if (st === 'dead') {
    const k = Math.min(1, (o.deadT || 0) / 0.75), e = k * k, dir = o.fallDir || 1;
    b.root.rotation.x = -dir * Math.PI / 2 * e;
    b.root.position.y = 0.13 * e;
    for (const L of ['L', 'R']) {
      const s = L === 'L' ? 1 : -1;
      b['legU' + L].rotation.x = -0.5 * Math.sin(k * Math.PI) * (L === 'L' ? 1 : 0.6);
      b['legL' + L].rotation.x = 1.1 * Math.sin(k * Math.PI);
      b['armU' + L].rotation.set(-0.3 * k, 0, s * (0.3 + 1.0 * k));
      b['armL' + L].rotation.x = -0.4 * k;
    }
    b.head.rotation.x = dir * 0.35 * k;
    return;
  }
  if (st === 'swim') {
    b.hips.rotation.x = 1.35;
    b.root.position.y = -0.62;
    b.head.rotation.x = -0.9;                       // looks ahead, not at the sea floor
    const sw = Math.min(1, (o.spd || 0) / 2 + 0.3), k = t * (3 + 2 * sw);
    for (const L of ['L', 'R']) {
      const s = L === 'L' ? 1 : -1, ph = s > 0 ? 0 : Math.PI;
      b['legU' + L].rotation.x = Math.sin(k * 2.2 + ph) * 0.3 * sw;
      b['legL' + L].rotation.x = 0.25 + Math.max(0, Math.sin(k * 2.2 + ph)) * 0.35 * sw;
      b['armU' + L].rotation.set(-2.6 + Math.sin(k + ph) * 1.1 * sw, 0, s * (0.35 + Math.cos(k + ph) * 0.25));
      b['armL' + L].rotation.x = -0.3 - Math.max(0, Math.cos(k + ph)) * 0.6;
    }
    return;
  }
  // ---- standing / walking / crouching / climbing ----
  // The stride: each foot is planted for half a cycle and slides back under the hip exactly as far as the body
  // goes forward (so it stays put on the deck), then swings forward through the air. A step is longer when faster.
  const sit = st === 'sit', spd = sit ? 0 : o.spd || 0, moving = spd > 0.15;
  B.swing = damp(B.swing, moving ? THREE.MathUtils.clamp(0.3 + 0.2 * spd, 0.3, 1.0) : 0, 8, dt);   // step length (m)
  const S2 = B.swing;
  if (moving) B.phase += (o.dist || 0) / (2 * Math.max(S2, 0.2));                   // cycles; a cycle is two steps
  const ph = B.phase * Math.PI * 2, amp = Math.min(1, S2 / 0.6), c = B.crouch;
  let drop = 0;
  for (const L of ['L', 'R']) {
    const u = ((B.phase + (L === 'L' ? 0 : 0.5)) % 1 + 1) % 1;
    let z, lift = 0;
    if (u < 0.5) z = S2 / 2 - S2 * (u / 0.5);                                         // planted
    else { const w = (u - 0.5) / 0.5; z = -S2 / 2 + S2 * w * w * (3 - 2 * w); lift = Math.sin(w * Math.PI) * Math.min(1, S2 / 0.3); }
    const th = Math.asin(THREE.MathUtils.clamp(z / LEG, -0.9, 0.9));
    if (u < 0.5) drop = LEG - LEG * Math.cos(th);                                     // the hip rides down over the planted foot
    b['legU' + L].rotation.x = -th - 0.35 * lift - 1.25 * c;
    b['legL' + L].rotation.x = 0.8 * lift * (1 - c) + 2.05 * c;
    b['legU' + L].userData.th = th;
  }
  if (sit) for (const L of ['L', 'R']) {            // sitting: thighs forward, shins down, knees a little apart
    const s = L === 'L' ? 1 : -1;
    b['legU' + L].rotation.set(-1.5, 0, s * 0.1);
    b['legL' + L].rotation.x = 1.35;
    b['legU' + L].userData.th = 0;
  }
  if (st === 'climb') {                             // on a ladder: hands over hands, knees up
    const k = t * 4;
    for (const L of ['L', 'R']) {
      const s = L === 'L' ? 1 : -1, p = s > 0 ? 0 : Math.PI;
      b['legU' + L].rotation.x = -0.6 - Math.sin(k + p) * 0.35;
      b['legL' + L].rotation.x = 0.9 + Math.sin(k + p) * 0.35;
      vT.set(s * 0.17, 0.42 + Math.sin(k + p + 1) * 0.1, 0.24);
      reach(b['armU' + L], b['armL' + L], vT, s > 0 ? POLE_L : POLE_R);
    }
    return;
  }
  b.root.position.y = sit ? -0.55 : -drop * (1 - c) - 0.44 * c;
  b.spine.rotation.set(0.3 * c + (sit ? 0.1 : 0) - pitch * 0.3, Math.sin(ph) * 0.07 * amp, 0);
  b.chest.rotation.x = -pitch * 0.4 + Math.sin(t * 1.7) * 0.012;             // and a breath
  b.head.rotation.x = -pitch * 0.3 - 0.3 * c * 0.5;
  // the rifle: the chest carries 70 % of the aim, the rifle the rest; a shot kicks it back
  B.gun.position.set(GUN_AT.x, GUN_AT.y, GUN_AT.z - B.kick * 0.06);
  B.gun.rotation.set(-pitch * 0.3 + B.kick * 0.12 - 0.15 * c + low * 0.7, low * 0.45, 0);
  if (B.gun.visible) {
    B.gun.updateMatrix();
    reach(b.armUR, b.armLR, vT.copy(GRIP).applyMatrix4(B.gun.matrix), POLE_R);
    reach(b.armUL, b.armLL, vT.copy(FORE).applyMatrix4(B.gun.matrix), POLE_L);
  } else if (o.carry) {                              // both hands forward round what they're carrying
    reach(b.armUR, b.armLR, vT.set(-0.16, -0.08, 0.36), POLE_R);
    reach(b.armUL, b.armLL, vT.set(0.16, -0.08, 0.36), POLE_L);
  } else {                                           // empty hands swing with the stride
    for (const L of ['L', 'R']) {                    // each arm goes with the other leg
      const s = L === 'L' ? 1 : -1, th = b[L === 'L' ? 'legUR' : 'legUL'].userData.th;
      b['armU' + L].rotation.set(-th * 1.1, 0, s * 0.08);
      b['armL' + L].rotation.x = -0.25 - 0.3 * amp;
    }
  }
}
