// Blocky hands, arms and people (design 27.0h). Everything is built from blocks with cut edges; one colour per block,
// written into the vertices, so a whole hand or a whole chest is one mesh. Used by your own arms (viewmodel.js) and by
// the other players (avatars.js): the same hands, so what they see is what you do.
import * as THREE from 'three';
import { SHIRTS } from '../config.js';

export const SKINS = [0xd8a483, 0xb97f5c, 0x8a5a3c, 0xe6bb9c];
const DARK = 0x24272b, METAL = 0xb9c0c6, TROUSERS = [0x2f3a4d, 0x3b3f45, 0x44392f, 0x2c4038], HAIR = [0x3a2616, 0x17130f, 0x0f0d0c, 0x8a5a2a];
const shade = (hex, k) => new THREE.Color(hex).multiplyScalar(k).getHex();

// one block, w h d, edges cut by b; t = how much narrower its -z end is (1 = the same)
function block(w, h, d, b, t) {
  const W = w / 2, H = h / 2, D = d / 2, out = [];
  b = Math.min(b, W * 0.8, H * 0.8, D * 0.8);
  const at = (a, sx, sy, sz) => {
    const p = [sx * (a === 0 ? W : W - b), sy * (a === 1 ? H : H - b), sz * (a === 2 ? D : D - b)], k = p[2] < 0 ? t : 1;
    p[0] *= k; p[1] *= k; return p;
  };
  const face = (...v) => {
    const [p, q, r] = v, ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * p[0] + ny * p[1] + nz * p[2] < 0) v.reverse();             // the block is around 0: every side looks away from it
    for (let i = 1; i < v.length - 1; i++) out.push(v[0], v[i], v[i + 1]);
  };
  const S = [-1, 1];
  for (const s of S) {
    face(at(0, s, -1, -1), at(0, s, 1, -1), at(0, s, 1, 1), at(0, s, -1, 1));
    face(at(1, -1, s, -1), at(1, 1, s, -1), at(1, 1, s, 1), at(1, -1, s, 1));
    face(at(2, -1, -1, s), at(2, 1, -1, s), at(2, 1, 1, s), at(2, -1, 1, s));
    for (const r of S) {
      face(at(0, s, r, -1), at(0, s, r, 1), at(1, s, r, 1), at(1, s, r, -1));
      face(at(1, -1, s, r), at(1, 1, s, r), at(2, 1, s, r), at(2, -1, s, r));
      face(at(0, s, -1, r), at(0, s, 1, r), at(2, s, 1, r), at(2, s, -1, r));
      for (const q of S) face(at(0, s, r, q), at(1, s, r, q), at(2, s, r, q));
    }
  }
  return out;
}
// blocks -> one geometry. A block: [w, h, d, x, y, z, colour, {rx, ry, rz, b: cut edge, t: narrower -z end}]
export function solid(blocks) {
  const pos = [], nor = [], col = [], m = new THREE.Matrix4(), e = new THREE.Euler(), p = new THREE.Vector3(), a = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), C = new THREE.Color();
  for (const [w, h, d, x, y, z, colour, o = {}] of blocks) {
    const v = block(w, h, d, o.b ?? 0.006, o.t ?? 1);
    m.makeRotationFromEuler(e.set(o.rx || 0, o.ry || 0, o.rz || 0)).setPosition(x, y, z); C.set(colour);
    for (let i = 0; i < v.length; i += 3) {
      const T = [0, 1, 2].map(k => new THREE.Vector3(...v[i + k]).applyMatrix4(m));
      p.copy(T[0]); a.subVectors(T[1], p); c.subVectors(T[2], p); n.crossVectors(a, c).normalize();
      for (const q of T) { pos.push(q.x, q.y, q.z); nor.push(n.x, n.y, n.z); col.push(C.r, C.g, C.b); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
export const bodyMaterial = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });

// ---------- hands ----------
// Every hand has its own zero point: the place that touches the thing. s = 1 right hand, -1 left hand. -z is away
// from you, the forearm comes from about +z. wrist = where the forearm joins, seen from the zero point.
//   fist   closed around a handle that runs along y        flat    the palm lies on the side of something big
//   wrap   palm on the side, fingers behind, thumb in front (these two move with the thickness of the thing)
//   pinch  small things between thumb and fingers          under   the palm carries it from below
//   open   raised, palm away from you                      point, thumb   the gestures
export const WRIST = {
  fist: () => [0, 0, 0.02], flat: s => [s * 0.018, 0, 0.02], wrap: s => [s * 0.022, 0, 0.02], pinch: s => [s * 0.075, -0.045, 0.025],
  under: () => [0, -0.02, 0.025], open: () => [0, -0.02, 0.005], point: () => [0, 0, 0.045], thumb: () => [0, 0, 0.02],
};
const four = f => [0, 1, 2, 3].map(f);
export function handBlocks(s, skin) {
  const nail = shade(skin, 1.12), low = shade(skin, 0.9);
  return {
    fist: [[
      [0.07, 0.104, 0.052, s * 0.006, 0, 0.037, skin, { b: 0.01 }],
      ...four(i => [0.08 - i * 0.003, 0.0262, 0.064, 0, 0.0388 - i * 0.0259, -0.009, i % 2 ? low : skin, { b: 0.0065 }]),
      [0.032, 0.03, 0.074, -s * 0.036, 0.052, 0.006, skin, { rx: 0.25, b: 0.008 }],
      [0.018, 0.006, 0.02, -s * 0.038, 0.0605, -0.022, nail, { rx: 0.25, b: 0.002 }],
    ]],
    flat: [[
      [0.036, 0.104, 0.1, s * 0.019, 0, 0.012, skin, { b: 0.01 }],
      ...four(i => [0.028, 0.0252, 0.084, s * 0.0125, 0.0382 - i * 0.0255, -0.074, i % 2 ? low : skin, { ry: s * 0.18, b: 0.006 }]),
      [0.03, 0.062, 0.032, s * 0.012, 0.066, 0.002, skin, { rx: -0.5, b: 0.008 }],
    ]],
    // 0: palm, 1: fingers, moved to the far side of the thing, 2: thumb, moved to the near side
    wrap: [[
      [0.038, 0.104, 0.09, s * 0.021, 0, 0.004, skin, { b: 0.01 }],
    ], [
      ...four(i => [0.034, 0.0252, 0.06, s * 0.019, 0.0382 - i * 0.0255, 0.012, i % 2 ? low : skin, { b: 0.006 }]),
      ...four(i => [0.078 - (i === 3 ? 0.012 : 0), 0.025, 0.028, -s * 0.004, 0.0382 - i * 0.0255, -0.014, i % 2 ? low : skin, { b: 0.006 }]),
    ], [
      [0.036, 0.034, 0.05, s * 0.02, 0.03, -0.01, skin, { b: 0.008 }],
      [0.072, 0.031, 0.029, -s * 0.004, 0.034, 0.0145, skin, { rz: s * 0.12, b: 0.008 }],
      [0.02, 0.019, 0.005, -s * 0.028, 0.037, 0.029, nail, { rz: s * 0.12, b: 0.002 }],
    ]],
    pinch: [[
      [0.054, 0.1, 0.094, s * 0.078, -0.045, 0.01, skin, { b: 0.01 }],
      ...[0, 1].map(i => [0.052, 0.0245, 0.05, s * 0.06, -0.053 - i * 0.025, -0.026, i ? skin : low, { b: 0.006 }]),
    ], [
      [0.09, 0.0245, 0.026, s * 0.034, 0.002, -0.013, skin, { b: 0.006 }],
      [0.084, 0.0245, 0.026, s * 0.038, -0.024, -0.013, low, { b: 0.006 }],
    ], [
      [0.088, 0.029, 0.029, s * 0.034, -0.006, 0.0145, skin, { b: 0.007 }],
      [0.02, 0.018, 0.005, s * 0.004, -0.004, 0.0285, nail, { b: 0.002 }],
    ]],
    under: [[
      [0.104, 0.036, 0.104, 0, -0.019, 0.012, skin, { b: 0.01 }],
      ...four(i => [0.0252, 0.028, 0.08, s * (-0.0382 + i * 0.0255), -0.0125, -0.074, i % 2 ? low : skin, { rx: 0.16, b: 0.006 }]),
      [0.066, 0.03, 0.032, -s * 0.07, -0.01, 0.0, skin, { rz: -s * 0.3, b: 0.008 }],
    ]],
    open: [[
      [0.108, 0.1, 0.038, 0, 0, 0, skin, { b: 0.01 }],
      ...four(i => [0.0252, 0.088 - (i === 3 ? 0.018 : 0) - (i === 0 ? 0.008 : 0), 0.029, s * (-0.0395 + i * 0.0262), 0.092 - (i === 3 ? 0.008 : 0), 0, i % 2 ? low : skin, { rz: s * (0.1 - i * 0.065), b: 0.006 }]),
      [0.076, 0.03, 0.032, -s * 0.076, 0.006, -0.004, skin, { rz: -s * 0.55, b: 0.008 }],
    ]],
    point: [[
      [0.104, 0.052, 0.094, 0, 0, 0.034, skin, { b: 0.01 }],
      [0.0265, 0.029, 0.13, -s * 0.0385, 0.004, -0.072, skin, { b: 0.0065 }],
      [0.02, 0.006, 0.018, -s * 0.0385, 0.0175, -0.124, nail, { b: 0.002 }],
      ...[0, 1, 2].map(i => [0.0255, 0.048, 0.048, s * (-0.0125 + i * 0.0258), -0.008, -0.024, i % 2 ? skin : low, { b: 0.007 }]),
      [0.03, 0.032, 0.076, -s * 0.062, -0.012, 0.008, skin, { ry: -s * 0.2, b: 0.008 }],
    ]],
    thumb: [[
      [0.062, 0.104, 0.092, s * 0.01, 0, 0.004, skin, { b: 0.01 }],
      ...four(i => [0.066, 0.0252, 0.072, -s * 0.018, 0.0382 - i * 0.0255, -0.024, i % 2 ? low : skin, { b: 0.0065 }]),
      [0.034, 0.1, 0.036, 0, 0.092, 0.018, skin, { rx: -0.12, b: 0.008 }],
      [0.02, 0.022, 0.005, 0, 0.118, 0.0385, nail, { rx: -0.12, b: 0.002 }],
    ]],
  };
}
// the forearm along +z: thick and straight, the shirt sleeve rolled up below the elbow. watch = on the left wrist
function foreBlocks(s, skin, shirt, long) {
  const roll = shade(shirt, 1.18), out = [
    [0.092, 0.092, 0.2, 0, 0, 0.12, skin, { t: 0.86, b: 0.012 }],
    [0.124, 0.124, 0.036, 0, 0, 0.214, roll, { b: 0.011 }], [0.116, 0.116, 0.032, 0, 0, 0.244, shade(shirt, 0.85), { b: 0.009 }],
    [0.126, 0.126, long, 0, 0, 0.254 + long / 2, shirt, { b: 0.015 }],
  ];
  if (s < 0) out.push([0.09, 0.09, 0.026, 0, 0, 0.088, DARK, { b: 0.008 }], [0.046, 0.012, 0.044, 0, 0.047, 0.088, METAL, { b: 0.004 }], [0.032, 0.003, 0.03, 0, 0.054, 0.088, 0xf4f1ea, { b: 0.001 }], [0.003, 0.002, 0.012, 0, 0.056, 0.083, DARK, { b: 0 }]);
  return out;
}

const cache = new Map();
// geometries of one arm, shared by everyone who wears the same shirt
export function armGeos(s, slot) {
  const key = s + ':' + slot;
  if (!cache.has(key)) {
    const kinds = {}, hb = handBlocks(s, SKINS[slot]);
    for (const k of Object.keys(hb)) kinds[k] = hb[k].map(solid);
    cache.set(key, { kinds, fore: solid(foreBlocks(s, SKINS[slot], SHIRTS[slot], 0.5)) });
  }
  return cache.get(key);
}
// a hand that can take every form: group.kinds[name] = a group of 1 or 3 meshes; show(name, thickness) picks one
export function makeHand(s, slot, mat, names = Object.keys(WRIST), shadow = false) {
  const g = new THREE.Group(), geos = armGeos(s, slot).kinds; g.kinds = {};
  for (const k of names) {
    const h = new THREE.Group();
    for (const geo of geos[k]) { const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; h.add(m); }
    h.visible = false; g.kinds[k] = h; g.add(h);
  }
  g.show = (name, thick = 0) => {
    for (const k of names) g.kinds[k].visible = k === name;
    const c = g.kinds[name]?.children;
    if (c?.length === 3) { c[1].position.z = -thick / 2; c[2].position.z = thick / 2; }
  };
  return g;
}

// ---------- the other players ----------
// proportions, metres. hip = height of the hips when standing straight
export const BODY = { hip: 0.86, shoulder: 0.5, wide: 0.295, upper: 0.29, fore: 0.29, legX: 0.115, thigh: 0.41, shin: 0.39, ankle: 0.075 };
const people = new Map();
// the parts of a person: chest and head around their joint, limbs hanging down along -y from their joint
export function personGeos(slot) {
  if (people.has(slot)) return people.get(slot);
  const skin = SKINS[slot], shirt = SHIRTS[slot], pants = TROUSERS[slot], hair = HAIR[slot], apron = 0x2a2e33, bag = 0x6b5a3e;
  const limb = (w, d, len, colour, o) => [w, len, d, 0, -len / 2, 0, colour, { b: 0.014, ...o }];
  const g = {
    chest: solid([
      [0.4, 0.2, 0.25, 0, 0.03, 0, pants, { b: 0.02 }], [0.415, 0.045, 0.262, 0, 0.12, 0, DARK, { b: 0.008 }],
      [0.45, 0.44, 0.27, 0, 0.35, 0, shirt, { b: 0.028 }], [0.16, 0.07, 0.16, 0, 0.585, 0, skin, { b: 0.012 }],
      [0.34, 0.33, 0.02, 0, 0.27, -0.139, apron, { b: 0.006 }], [0.36, 0.2, 0.02, 0, 0.0, -0.132, shade(apron, 1.25), { b: 0.006 }],
      [0.05, 0.17, 0.018, -0.13, 0.47, -0.137, apron, { b: 0.004 }], [0.05, 0.17, 0.018, 0.13, 0.47, -0.137, apron, { b: 0.004 }],
      [0.09, 0.045, 0.012, 0.1, 0.38, -0.152, 0xf4f1ea, { b: 0.002 }],
      [0.36, 0.42, 0.17, 0, 0.32, 0.22, bag, { b: 0.026 }], [0.28, 0.17, 0.06, 0, 0.21, 0.325, shade(bag, 0.85), { b: 0.014 }], [0.37, 0.05, 0.19, 0, 0.45, 0.225, shade(bag, 1.2), { b: 0.01 }],
    ]),
    head: solid([
      [0.26, 0.27, 0.26, 0, 0.15, 0, skin, { b: 0.028 }], [0.05, 0.05, 0.035, 0, 0.13, -0.143, shade(skin, 0.93), { b: 0.01 }],
      ...[-1, 1].flatMap(s => [[0.052, 0.04, 0.012, s * 0.062, 0.175, -0.128, 0xf6f4ef, { b: 0.003 }], [0.024, 0.032, 0.01, s * 0.057, 0.173, -0.133, DARK, { b: 0.002 }],
        [0.066, 0.016, 0.018, s * 0.062, 0.212, -0.131, hair, { b: 0.003, rz: -s * 0.08 }], [0.03, 0.06, 0.05, s * 0.138, 0.14, 0.01, shade(skin, 0.93), { b: 0.008 }]]),
      [0.09, 0.014, 0.01, 0, 0.066, -0.129, shade(skin, 0.6), { b: 0.002 }],
      [0.272, 0.13, 0.17, 0, 0.21, 0.052, hair, { b: 0.02 }], [0.28, 0.085, 0.285, 0, 0.297, 0.005, shirt, { b: 0.024 }], [0.25, 0.022, 0.12, 0, 0.265, -0.18, shade(shirt, 0.8), { b: 0.006, rx: 0.08 }],
      [0.09, 0.05, 0.012, 0, 0.3, -0.142, 0xf4f1ea, { b: 0.003 }],
    ]),
    upper: solid([limb(0.145, 0.155, BODY.upper + 0.05, shirt)]),
    fore: solid([[0.135, 0.07, 0.14, 0, -0.03, 0, shade(shirt, 1.18), { b: 0.014 }], [0.104, BODY.fore - 0.03, 0.108, 0, -BODY.fore / 2, 0, skin, { b: 0.014 }]]),
    thigh: solid([limb(0.175, 0.19, BODY.thigh + 0.04, pants)]),
    shin: solid([limb(0.15, 0.16, BODY.shin + 0.02, shade(pants, 0.93))]),
    foot: solid([[0.155, 0.1, 0.27, 0, -0.022, -0.045, 0x2b2320, { b: 0.018 }], [0.162, 0.026, 0.28, 0, -0.062, -0.045, 0xd9d4c8, { b: 0.006 }]]),
  };
  people.set(slot, g);
  return g;
}

// ---------- joints ----------
const _d = new THREE.Vector3(), _p = new THREE.Vector3();
// two bones from a to (about) b, bending towards pole. Moves b closer if it is out of reach; writes the joint into mid
export function bend(a, b, l1, l2, pole, mid) {
  _d.subVectors(b, a);
  let len = _d.length(); const max = (l1 + l2) * 0.998, min = Math.abs(l1 - l2) + 0.05;
  if (len < 1e-4) { _d.set(0, -1, 0); len = 0; } else _d.divideScalar(len);
  if (len > max) { len = max; b.copy(a).addScaledVector(_d, len); } else if (len < min) { len = min; b.copy(a).addScaledVector(_d, len); }
  const x = (l1 * l1 - l2 * l2 + len * len) / (2 * len), y = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  _p.copy(pole).addScaledVector(_d, -pole.dot(_d));
  if (_p.lengthSq() < 1e-6) _p.set(1, 0, 0).addScaledVector(_d, -_d.x);
  return mid.copy(a).addScaledVector(_d, x).addScaledVector(_p.normalize(), y);
}
const DOWN = new THREE.Vector3(0, -1, 0);
// puts a limb that hangs along -y from a towards b
export function aim(mesh, a, b) { mesh.position.copy(a); _d.subVectors(b, a).normalize(); mesh.quaternion.setFromUnitVectors(DOWN, _d); }
