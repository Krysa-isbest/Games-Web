// Deck gun types: what they fire, how fast, how far and how they look. Every gun pair on a ship can have its
// own type (picked in the Garage by clicking the mount on the ship).
import * as THREE from 'three';

// speed m/s, grav = gravity on the shot, reload s, yaw = how far the gun swings either way (rad),
// pmin / pmax = pitch limits, proj = projectile kind (see PSPEC in weapons.js)
export const CANNONS = {
  deckgun: { name: 'Deck gun', short: 'GUN', desc: 'The all-rounder. Explosive shells, a steady reload.', speed: 62, grav: 9.8, reload: 2.6, yaw: 0.85, pmin: -0.12, pmax: 0.5, pitch: 0.12, proj: 'ball', muzzle: 2.1, stats: { dmg: 3, rate: 2, range: 3 } },
  autocannon: { name: 'Autocannon', short: 'AUTO', desc: 'Fast-firing 30 mm. Shreds decks and crews, small holes. Overheats after 14 shots.', speed: 115, grav: 6, reload: 0.2, heat: 14, yaw: 0.95, pmin: -0.15, pmax: 0.6, pitch: 0.05, proj: 'ac', muzzle: 1.7, stats: { dmg: 1, rate: 5, range: 4 } },
  // v0.6.8: a faster, heavier bomb: 80–155 m, lands in 3–4.5 s instead of ~6, so ships can't sail out from under
  // it. The barrel stays above 45°, so lower = always further.
  mortar: { name: 'Mortar', short: 'MORT', desc: 'Lobs heavy bombs in a steep arc over cover. Huge holes.', speed: 68, grav: 30, reload: 5.5, yaw: 0.8, pmin: 0.8, pmax: 1.3, pitch: 1.0, proj: 'mortar', muzzle: 0.9, stats: { dmg: 5, rate: 1, range: 2 } },
  rockets: { name: 'Rocket pod', short: 'RKT', desc: 'A salvo of 4 rockets that fly almost straight. Great at long range.', speed: 85, grav: 1.5, reload: 7, salvo: 4, yaw: 0.85, pmin: -0.1, pmax: 0.45, pitch: 0.04, proj: 'rocket', muzzle: 0.9, stats: { dmg: 4, rate: 1, range: 5 } },
  torpedo: { name: 'Torpedo tube', short: 'TORP', desc: 'Runs under the waves and blows a huge hole below the waterline. Slow.', speed: 24, grav: 9.8, reload: 9, yaw: 0.7, pmin: -0.05, pmax: 0.05, pitch: 0, proj: 'torpedo', muzzle: 1.4, stats: { dmg: 5, rate: 1, range: 4 } },
  // v0.6.32 (After Part 9, step 4)
  flak: { name: 'Flak gun', short: 'FLAK', desc: 'Twin quick-firing barrels. The shells burst in the air next to people and just over decks: a wide, weak blast that sweeps crews off. Small holes.', speed: 95, grav: 9.8, reload: 1.1, yaw: 1.0, pmin: -0.1, pmax: 0.9, pitch: 0.1, proj: 'flak', muzzle: 1.95, stats: { dmg: 2, rate: 4, range: 4 } },
  incendiary: { name: 'Incendiary gun', short: 'FIRE', desc: 'Shells full of burning oil. Small holes, but nearly every hit sets the deck on fire in several places.', speed: 58, grav: 9.8, reload: 3.4, yaw: 0.85, pmin: -0.12, pmax: 0.5, pitch: 0.12, proj: 'incend', muzzle: 2.1, stats: { dmg: 2, rate: 2, range: 3 } },
  cluster: { name: 'Cluster gun', short: 'CLUS', desc: 'A fat shell that breaks into 6 bomblets just before it lands: small blasts spread over a whole deck.', speed: 58, grav: 9.8, reload: 6, yaw: 0.8, pmin: -0.05, pmax: 0.6, pitch: 0.15, proj: 'cluster', muzzle: 1.1, stats: { dmg: 4, rate: 1, range: 3 } },
  harpoon: { name: 'Harpoon gun', short: 'HARP', desc: 'A steel harpoon on a cable. It punches deep into a hull, then the winch drags both ships together for 10 s. Time to board!', speed: 70, grav: 7, reload: 8, yaw: 0.9, pmin: -0.12, pmax: 0.4, pitch: 0.06, proj: 'harpoon', muzzle: 1.4, stats: { dmg: 3, rate: 1, range: 2 } },
  // warships only: the main gun in a turret on the centre line (bow, and on the big ones the stern too)
  naval: { name: 'Naval gun', short: 'MAIN', desc: "A warship's main gun in a turret: heavy shells, long range, and it turns almost all the way round.", speed: 82, grav: 9.8, reload: 4.2, yaw: 2.35, pmin: -0.1, pmax: 0.55, pitch: 0.1, proj: 'heavy', muzzle: 2.9, turret: true, stats: { dmg: 5, rate: 2, range: 5 } },
};
export const CANNON_IDS = Object.keys(CANNONS).filter(k => !CANNONS[k].turret);     // the ones you can buy for gun pairs
export const cannonOf = c => CANNONS[c?.type] || CANNONS.deckgun;

// ---------- the enemies' guns (v0.6.32) ----------
// Free-for-all rivals (the host or an offline game spins it): one spin per rival ship at the start, and every gun
// pair on that ship gets the result. The plain deck gun half the time, each better gun rarer, the mortar rarest.
export const FFA_WHEEL = [['deckgun', 50], ['flak', 14], ['autocannon', 11], ['incendiary', 8], ['rockets', 6], ['cluster', 4], ['harpoon', 3], ['torpedo', 3], ['mortar', 1]];
export function spinWheel(wheel = FFA_WHEEL, r = Math.random()) {
  let x = r * wheel.reduce((a, [, w]) => a + w, 0);
  for (const [id, w] of wheel) if ((x -= w) < 0) return id;
  return wheel[0][0];
}
// Campaign raiders: every gun pair is drawn from a tier = the stop (0 = the first battle .. 6 = the Ferryman)
// plus the difficulty (Easy -1, Hard +1, Ferryman +2)
export const ENEMY_TIERS = [
  ['deckgun'],
  ['deckgun', 'deckgun', 'deckgun', 'flak'],
  ['deckgun', 'deckgun', 'flak', 'autocannon'],
  ['deckgun', 'flak', 'autocannon', 'incendiary'],
  ['deckgun', 'autocannon', 'incendiary', 'rockets', 'harpoon'],
  ['flak', 'incendiary', 'rockets', 'cluster', 'harpoon', 'torpedo'],
  ['incendiary', 'rockets', 'cluster', 'harpoon', 'torpedo', 'mortar'],
];
export const DIFF_GUNS = { easy: -1, normal: 0, hard: 1, ferryman: 2 };
export const enemyTier = (depth, diff) => Math.max(0, Math.min(ENEMY_TIERS.length - 1, depth + (DIFF_GUNS[diff] ?? 0)));
export function enemyGunTypes(depth, diff, pairs, r = Math.random) {
  const list = ENEMY_TIERS[enemyTier(depth, diff)];
  return Array.from({ length: Math.max(0, pairs) }, () => list[Math.floor(r() * list.length) % list.length]);
}

// ---------- the models (v0.6.16) ----------
const std = (color, rough, metal) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
export const GUN_MAT = {
  grey: std('#7d858c', 0.55, 0.5),       // painted steel
  light: std('#949da3', 0.5, 0.45),      // turret paint
  dark: std('#26292d', 0.38, 0.7),       // blued barrels, breeches
  olive: std('#56603f', 0.65, 0.3),
  red: std('#a8281c', 0.5, 0.2),
  brass: std('#c9a03c', 0.3, 0.8),
  black: std('#111214', 0.9, 0.1),       // rubber, bores, slots
  white: std('#e6e2d6', 0.6, 0.1),
};
const M = GUN_MAT;
// v0.6.17 (cheaper on low-end PCs): the pieces are drawn with just two shared materials, painted and bare
// metal, and keep their own colours as vertex colours. A moving part is at most 2 draw calls.
const PAINT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.35 });
const METAL = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.72 });
const classOf = mat => mat === M.dark || mat === M.brass ? METAL : PAINT;

// one merged mesh per material class per moving part
function mergeParts(list) {
  let n = 0;
  const gs = list.map(({ geo, m, mat }) => { const g = geo.index ? geo.toNonIndexed() : geo.clone(); g.applyMatrix4(m); n += g.attributes.position.count; return [g, mat.color]; });
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = new Float32Array(n * 3);
  let o = 0;
  for (const [g, c0] of gs) {
    const c = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array.subarray(0, c * 2), o * 2);
    for (let i = 0; i < c; i++) { col[(o + i) * 3] = c0.r; col[(o + i) * 3 + 1] = c0.g; col[(o + i) * 3 + 2] = c0.b; }
    o += c; g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.computeBoundingSphere();
  return out;
}

// builds one mount pointing along +x (the starboard side); port mounts are the same model turned round
function makeMount(type) {
  const g = new THREE.Group(), base = new THREE.Group(), pivot = new THREE.Group();
  base.name = 'base'; pivot.name = 'pivot';
  pivot.position.y = 0.66;
  g.add(base); base.add(pivot);
  const parts = new Map();
  const e = new THREE.Euler(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3();
  const put = (par, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    if (!parts.has(par)) parts.set(par, []);
    parts.get(par).push({ geo, mat, m: new THREE.Matrix4().compose(v.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), s.set(sx, sy, sz)) });
  };
  const group = (name, par, x = 0, y = 0, z = 0) => { const o = new THREE.Group(); o.name = name; o.position.set(x, y, z); par.add(o); return o; };
  const mark = (name, par, x, y, z) => { const o = new THREE.Object3D(); o.name = name; o.position.set(x, y, z); par.add(o); return o; };
  // shapes: boxes, cylinders along x (back radius, front radius, from x0), up y (from y0) and across z
  const box = (par, w, h, d, mat, x, y, z, rx, ry, rz) => put(par, new THREE.BoxGeometry(w, h, d), mat, x, y, z, rx, ry, rz);
  const cx = (par, r0, r1, len, mat, x0, y = 0, z = 0, seg = 16) => put(par, new THREE.CylinderGeometry(r1, r0, len, seg), mat, x0 + len / 2, y, z, 0, 0, -Math.PI / 2);
  const cy = (par, rTop, rBot, h, mat, x, y0, z, seg = 18) => put(par, new THREE.CylinderGeometry(rTop, rBot, h, seg), mat, x, y0 + h / 2, z);
  const cz = (par, r, len, mat, x, y, z, seg = 12) => put(par, new THREE.CylinderGeometry(r, r, len, seg), mat, x, y, z, Math.PI / 2);
  const sph = (par, r, mat, x, y, z, sx = 1, sy = 1, sz = 1) => put(par, new THREE.SphereGeometry(r, 14, 10), mat, x, y, z, 0, 0, 0, sx, sy, sz);
  const cone = (par, r, h, mat, x, y, z) => put(par, new THREE.ConeGeometry(r, h, 14), mat, x, y, z, 0, 0, -Math.PI / 2);      // points along +x
  const wheel = (par, r, mat, x, y, z, rx = 0, ry = 0) => { put(par, new THREE.TorusGeometry(r, r * 0.13, 6, 18), mat, x, y, z, rx, ry); for (let i = 0; i < 3; i++) put(par, new THREE.BoxGeometry(r * 1.9, r * 0.12, r * 0.12), mat, x, y, z, rx, ry, i * Math.PI / 3); };
  // a flat plate from a side outline (x, y points), t thick, centred on z
  const plate = (par, pts, t, mat, z = 0) => {
    const sh = new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b)));
    const geo = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false });
    put(par, geo, mat, 0, 0, z - t / 2);
  };
  // a plate seen from the front (z, y points), t thick, its face at x
  const shield = (par, pts, t, mat, x, lean = 0) => {
    const sh = new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b)));
    const geo = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false });
    geo.rotateY(Math.PI / 2);                 // the outline now faces +x, thickness along x
    put(par, geo, mat, x - t, 0, 0, 0, 0, lean);
  };
  // the bolted deck ring every mount stands on
  const deckRing = (r = 0.58) => {
    cy(base, r - 0.03, r, 0.07, M.grey, 0, 0, 0, 24);
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; cy(base, 0.022, 0.026, 0.03, M.dark, Math.cos(a) * (r - 0.07), 0.07, Math.sin(a) * (r - 0.07), 6); }
  };

  if (type === 'autocannon') {
    deckRing(0.5);
    cy(base, 0.2, 0.27, 0.32, M.grey, 0, 0.07, 0);
    cy(base, 0.44, 0.44, 0.05, M.dark, 0, 0.39, 0, 22);
    for (const z of [-0.42, 0.42]) plate(base, [[-0.2, 0.44], [0.2, 0.44], [0.11, 0.76], [-0.11, 0.76]], 0.05, M.olive, z);
    for (const z of [-0.455, 0.455]) cz(base, 0.05, 0.03, M.dark, 0, 0.66, z);
    box(base, 0.2, 0.16, 0.12, M.olive, -0.12, 0.25, 0.27);                     // a spare ammo can
    // the gun: receiver, feed boxes, cooling jackets, grips, shoulder rests, a light shield
    box(pivot, 0.62, 0.26, 0.42, M.olive, -0.02, 0, 0);
    box(pivot, 0.5, 0.05, 0.36, M.dark, -0.04, 0.155, 0);
    for (const z of [-0.3, 0.3]) { box(pivot, 0.3, 0.26, 0.13, M.olive, -0.05, -0.02, z); box(pivot, 0.08, 0.03, 0.1, M.brass, 0.02, 0.125, z * 0.75); }
    cz(pivot, 0.04, 0.86, M.dark, 0, 0, 0);
    for (const z of [-0.12, 0.12]) {
      cx(pivot, 0.055, 0.055, 0.5, M.dark, 0.28, 0.02, z, 12);
      for (const x of [0.3, 0.72]) cx(pivot, 0.066, 0.066, 0.04, M.grey, x, 0.02, z, 12);
      box(pivot, 0.03, 0.16, 0.03, M.black, -0.4, -0.06, z);                    // spade grips
    }
    cz(pivot, 0.016, 0.3, M.dark, -0.37, -0.12, 0, 6);
    for (const z of [-0.27, 0.27]) { box(pivot, 0.24, 0.03, 0.03, M.dark, -0.4, 0.06, z); box(pivot, 0.06, 0.16, 0.1, M.black, -0.53, 0.04, z); }
    shield(pivot, [[-0.45, -0.2], [0.45, -0.2], [0.45, 0.15], [0.3, 0.23], [-0.3, 0.23], [-0.45, 0.15]], 0.03, M.olive, 0.27);
    for (const [n, z] of [['A', -0.12], ['B', 0.12]]) {
      const sl = group('slide' + n, pivot, 0, 0.02, z);
      cx(sl, 0.032, 0.028, 1.1, M.dark, 0.5, 0, 0, 10);
      cx(sl, 0.042, 0.045, 0.12, M.dark, 1.58, 0, 0, 10);
      box(sl, 0.07, 0.02, 0.1, M.black, 1.64, 0, 0);                              // flash hider slots
      mark('tip' + n, sl, 1.71, 0, 0);
      mark('breech' + n, pivot, -0.05, -0.15, z);
    }
  } else if (type === 'mortar') {
    deckRing(0.58);
    cy(base, 0.34, 0.38, 0.1, M.dark, 0, 0.07, 0, 22);
    for (const z of [-0.25, 0.25]) plate(base, [[-0.22, 0.17], [0.22, 0.17], [0.1, 0.75], [-0.1, 0.75]], 0.06, M.olive, z);
    for (const z of [-0.29, 0.29]) cz(base, 0.06, 0.04, M.dark, 0, 0.66, z);
    // a rack of bombs behind the gun
    box(base, 0.24, 0.12, 0.34, M.olive, -0.46, 0.13, 0.3);
    for (const z of [0.2, 0.4]) { cy(base, 0.055, 0.055, 0.2, M.olive, -0.46, 0.19, z, 10); sph(base, 0.055, M.olive, -0.46, 0.39, z, 1, 1.4, 1); cy(base, 0.057, 0.057, 0.025, M.brass, -0.46, 0.3, z, 10); }
    cz(pivot, 0.05, 0.44, M.dark, 0, 0, 0);
    cx(pivot, 0.2, 0.2, 0.16, M.dark, 0.05, 0, 0, 18);                          // the clamp
    for (const z of [-0.12, 0.12]) cx(pivot, 0.035, 0.035, 0.42, M.grey, -0.12, -0.17, z, 8);       // recoil springs
    const sl = group('slide', pivot);
    cx(sl, 0.15, 0.14, 1.1, M.olive, -0.25, 0, 0, 18);
    cx(sl, 0.17, 0.17, 0.07, M.dark, 0.85, 0, 0, 18);
    cx(sl, 0.165, 0.165, 0.04, M.dark, 0.4, 0, 0, 18);
    cx(sl, 0.12, 0.12, 0.012, M.black, 0.915, 0, 0, 14);                          // the bore
    sph(sl, 0.14, M.olive, -0.25, 0, 0, 0.55, 1, 1);
    mark('tip', sl, 0.93, 0, 0);
  } else if (type === 'rockets') {
    deckRing(0.52);
    // (kept low: the back of the pod swings down to ~0.27 m at full elevation)
    cy(base, 0.24, 0.28, 0.1, M.grey, 0, 0.07, 0);
    cy(base, 0.4, 0.4, 0.05, M.dark, 0, 0.17, 0, 22);
    for (const z of [-0.36, 0.36]) plate(base, [[-0.25, 0.22], [0.25, 0.22], [0.13, 0.76], [-0.13, 0.76]], 0.05, M.grey, z);
    box(base, 0.16, 0.22, 0.1, M.dark, -0.1, 0.5, -0.44);                     // the firing box
    cz(pivot, 0.05, 0.8, M.dark, 0, 0, 0);
    const T = [[0.11, -0.13], [0.11, 0.13], [-0.11, -0.13], [-0.11, 0.13]];
    T.forEach(([y, z], i) => {
      cx(pivot, 0.092, 0.092, 1.3, M.olive, -0.42, y, z, 14);
      cx(pivot, 0.072, 0.072, 0.02, M.black, 0.875, y, z, 12);
      cx(pivot, 0.072, 0.072, 0.02, M.black, -0.445, y, z, 12);
      const rk = group('rk' + i, pivot, 0, y, z);
      cone(rk, 0.062, 0.17, M.white, 0.96, 0, 0);
      cx(rk, 0.064, 0.064, 0.05, M.red, 0.84, 0, 0, 12);
      mark('tip' + i, pivot, 0.92, y, z);
      mark('rear' + i, pivot, -0.47, y, z);
    });
    for (const x of [-0.38, 0.22, 0.82]) box(pivot, 0.06, 0.48, 0.54, M.red, x, 0, 0);
    box(pivot, 1.26, 0.03, 0.5, M.red, 0.22, 0.235, 0);
    box(pivot, 0.12, 0.08, 0.06, M.dark, 0.0, 0.2, -0.32);                    // the sight
    cx(pivot, 0.022, 0.022, 0.02, M.black, 0.06, 0.2, -0.32, 8);
  } else if (type === 'torpedo') {
    deckRing(0.56);
    cy(base, 0.4, 0.44, 0.08, M.grey, 0, 0.07, 0, 22);
    for (const x of [-0.35, 0.55]) {
      for (const z of [-0.3, 0.3]) box(base, 0.12, 0.3, 0.08, M.grey, x, 0.28, z);
      box(base, 0.14, 0.06, 0.6, M.grey, x, 0.37, 0);
    }
    wheel(base, 0.1, M.dark, -0.15, 0.4, 0.44);
    cx(pivot, 0.26, 0.26, 2.1, M.grey, -0.72, 0, 0, 22);
    for (const x of [-0.6, 0.3, 1.2]) cx(pivot, 0.285, 0.285, 0.06, M.dark, x, 0, 0, 22);
    cx(pivot, 0.29, 0.29, 0.06, M.dark, 1.36, 0, 0, 22);
    cx(pivot, 0.235, 0.235, 0.012, M.black, 1.414, 0, 0, 20);                  // the open muzzle
    cx(pivot, 0.28, 0.28, 0.06, M.dark, -0.78, 0, 0, 22);                      // the rear door
    wheel(pivot, 0.12, M.dark, -0.82, 0, 0, 0, Math.PI / 2);
    box(pivot, 0.08, 0.12, 0.08, M.dark, -0.78, 0, 0.29);
    cx(pivot, 0.07, 0.07, 0.6, M.grey, -0.5, 0.3, 0.1, 12);                     // the air flask
    sph(pivot, 0.07, M.grey, 0.1, 0.3, 0.1, 0.6, 1, 1);
    box(pivot, 0.14, 0.1, 0.12, M.dark, -0.4, 0.22, -0.18);
    const load = group('load', pivot);
    sph(load, 0.2, M.brass, 1.36, 0, 0, 1.4, 1, 1);                           // the warhead peeking out
    mark('tip', pivot, 1.43, 0, 0);
  } else if (type === 'flak') {
    // twin quick-firing barrels on a high-angle cradle (v0.6.32)
    deckRing(0.56);
    cy(base, 0.26, 0.33, 0.3, M.grey, 0, 0.07, 0);
    cy(base, 0.46, 0.46, 0.05, M.dark, 0, 0.37, 0, 24);
    for (const z of [-0.36, 0.36]) plate(base, [[-0.26, 0.42], [0.26, 0.42], [0.14, 0.78], [-0.14, 0.78]], 0.05, M.grey, z);
    for (const z of [-0.39, 0.39]) cz(base, 0.055, 0.03, M.dark, 0, 0.66, z);
    box(base, 0.2, 0.22, 0.3, M.olive, -0.5, 0.18, 0.4);                        // ready clips
    for (const z of [0.31, 0.4, 0.49]) box(base, 0.12, 0.05, 0.05, M.brass, -0.5, 0.31, z);
    box(pivot, 0.7, 0.24, 0.5, M.grey, -0.05, 0, 0);                            // the cradle
    cz(pivot, 0.045, 0.74, M.dark, 0, 0, 0);
    for (const z of [-0.15, 0.15]) { cx(pivot, 0.075, 0.075, 0.42, M.dark, 0.25, 0, z, 12); box(pivot, 0.16, 0.16, 0.08, M.brass, -0.05, 0.2, z); }
    put(pivot, new THREE.TorusGeometry(0.12, 0.012, 6, 20), M.dark, 0.12, 0.36, 0, 0, Math.PI / 2);     // ring sight
    box(pivot, 0.02, 0.14, 0.02, M.dark, 0.12, 0.2, 0);
    shield(pivot, [[-0.5, -0.22], [0.5, -0.22], [0.5, 0.18], [0.32, 0.26], [-0.32, 0.26], [-0.5, 0.18]], 0.03, M.grey, 0.5);
    for (const [n, z] of [['A', -0.15], ['B', 0.15]]) {
      const sl = group('slide' + n, pivot, 0, 0, z);
      cx(sl, 0.04, 0.034, 1.4, M.dark, 0.45, 0, 0, 12);
      cx(sl, 0.05, 0.042, 0.14, M.dark, 1.82, 0, 0, 12);                          // flash hider
      mark('tip' + n, sl, 1.97, 0, 0);
      mark('breech' + n, pivot, -0.3, -0.1, z);
    }
  } else if (type === 'cluster') {
    // a short, fat howitzer barrel (v0.6.32)
    deckRing(0.6);
    cy(base, 0.3, 0.36, 0.36, M.grey, 0, 0.07, 0);
    cy(base, 0.44, 0.44, 0.06, M.dark, 0, 0.43, 0, 24);
    for (const z of [-0.27, 0.27]) plate(base, [[-0.3, 0.48], [0.3, 0.48], [0.16, 0.84], [-0.16, 0.84]], 0.06, M.olive, z);
    for (const z of [-0.31, 0.31]) cz(base, 0.08, 0.04, M.dark, 0, 0.66, z);
    box(base, 0.3, 0.14, 0.42, M.olive, -0.58, 0.13, 0.4);                       // a rack of fat shells
    for (const z of [0.27, 0.4, 0.53]) { cy(base, 0.055, 0.055, 0.22, M.olive, -0.58, 0.2, z, 10); put(base, new THREE.ConeGeometry(0.055, 0.1, 10), M.red, -0.58, 0.47, z); }
    box(pivot, 0.6, 0.26, 0.36, M.olive, -0.05, 0, 0);
    cz(pivot, 0.075, 0.62, M.dark, 0, 0, 0);
    for (const z of [-0.13, 0.13]) cx(pivot, 0.04, 0.04, 0.55, M.dark, -0.35, 0.17, z, 10);         // recoil cylinders
    const sl = group('slide', pivot);
    box(sl, 0.28, 0.3, 0.3, M.dark, -0.45, 0, 0);
    cx(sl, 0.16, 0.15, 1.35, M.olive, -0.3, 0, 0, 18);
    cx(sl, 0.168, 0.168, 0.06, M.red, 0.45, 0, 0, 18);
    cx(sl, 0.172, 0.172, 0.12, M.dark, 0.95, 0, 0, 18);
    cx(sl, 0.12, 0.12, 0.012, M.black, 1.07, 0, 0, 14);                          // the bore
    mark('tip', sl, 1.08, 0, 0);
    mark('breech', sl, -0.62, 0, 0);
  } else if (type === 'harpoon') {
    // a launcher tube with a harpoon in it and a cable winch on the base (v0.6.32)
    deckRing(0.54);
    cy(base, 0.22, 0.3, 0.42, M.grey, 0, 0.07, 0);
    cy(base, 0.36, 0.36, 0.05, M.dark, 0, 0.49, 0, 22);
    for (const z of [-0.22, 0.22]) plate(base, [[-0.2, 0.52], [0.2, 0.52], [0.1, 0.78], [-0.1, 0.78]], 0.05, M.grey, z);
    for (const z of [-0.26, 0.26]) cz(base, 0.055, 0.04, M.dark, 0, 0.66, z);
    for (const z of [-0.24, 0.24]) box(base, 0.08, 0.34, 0.06, M.grey, -0.62, 0.24, z);
    cz(base, 0.2, 0.42, M.dark, -0.62, 0.36, 0, 18);                            // the winch drum...
    cz(base, 0.17, 0.4, M.black, -0.62, 0.36, 0, 18);                           // ...wound with cable
    wheel(base, 0.1, M.dark, -0.62, 0.36, 0.32, Math.PI / 2);
    box(pivot, 0.5, 0.18, 0.2, M.grey, 0, 0, 0);
    cz(pivot, 0.05, 0.48, M.dark, 0, 0, 0);
    cx(pivot, 0.075, 0.075, 1.3, M.dark, -0.4, 0.02, 0, 12);                    // the tube
    cx(pivot, 0.09, 0.09, 0.06, M.grey, 0.84, 0.02, 0, 12);
    for (const z of [-0.1, 0.1]) box(pivot, 0.03, 0.18, 0.03, M.black, -0.45, -0.1, z);
    box(pivot, 0.25, 0.12, 0.06, M.dark, -0.55, 0.05, 0.12);
    box(pivot, 0.03, 0.1, 0.03, M.dark, 0.6, 0.12, 0);
    const sp = group('spear', pivot);
    cx(sp, 0.035, 0.035, 0.38, M.dark, 0.88, 0.02, 0, 8);
    cone(sp, 0.075, 0.24, M.grey, 1.38, 0.02, 0);
    for (const s of [-1, 1]) box(sp, 0.2, 0.02, 0.03, M.grey, 1.22, 0.02, s * 0.07, 0, s * 0.5, 0);   // barbs
    mark('tip', pivot, 1.4, 0.02, 0);
  } else if (type === 'naval') {
    // a turret: the armoured house turns with the gun (yaw), only the barrel lifts (pitch)
    cy(base, 1.1, 1.18, 0.3, M.grey, 0, 0, 0, 30);
    cy(base, 1.12, 1.12, 0.04, M.dark, 0, 0.3, 0, 30);
    plate(base, [[-1.18, 0.32], [1.02, 0.32], [1.08, 0.42], [0.7, 1.02], [-1.0, 1.02], [-1.18, 0.86]], 1.7, M.light);
    for (const z of [-0.86, 0.86]) box(base, 1.9, 0.04, 0.02, M.grey, -0.1, 0.62, z);          // seams
    cz(base, 0.07, 2.0, M.dark, -0.55, 1.12, 0, 12);                            // the rangefinder
    for (const z of [-1.0, 1.0]) box(base, 0.18, 0.2, 0.14, M.light, -0.55, 1.12, z);
    box(base, 0.24, 0.1, 0.34, M.light, -0.55, 1.05, 0);
    cy(base, 0.12, 0.14, 0.13, M.light, 0.25, 1.02, 0.5, 14);                  // periscope hood
    box(base, 0.05, 0.05, 0.14, M.black, 0.37, 1.1, 0.5);
    cy(base, 0.22, 0.22, 0.05, M.dark, -0.7, 1.02, -0.45, 18);                 // hatch
    box(base, 0.26, 0.08, 0.26, M.dark, -0.95, 1.06, 0.45);                    // vent
    for (let i = 0; i < 4; i++) cz(base, 0.015, 0.36, M.dark, -1.21, 0.42 + i * 0.13, -0.45, 6);   // ladder
    box(pivot, 0.36, 0.46, 0.6, M.light, 0.86, 0, 0);                          // the mantlet
    cx(pivot, 0.2, 0.2, 0.12, M.dark, 1.02, 0, 0, 18);
    cz(pivot, 0.1, 1.0, M.dark, 0, 0, 0);
    const sl = group('slide', pivot);
    cx(sl, 0.15, 0.11, 2.55, M.dark, 0.2, 0, 0, 18);
    cx(sl, 0.17, 0.165, 0.5, M.dark, 0.9, 0, 0, 18);
    cx(sl, 0.165, 0.165, 0.2, M.dark, 2.71, 0, 0, 18);                         // muzzle brake
    box(sl, 0.12, 0.08, 0.36, M.black, 2.83, 0, 0);
    cx(sl, 0.09, 0.09, 0.012, M.black, 2.905, 0, 0, 14);
    mark('tip', sl, 2.93, 0, 0);
  } else {
    // deck gun: pedestal, a carriage that turns, a cradle that lifts, a barrel that recoils in it
    deckRing(0.58);
    cy(base, 0.27, 0.34, 0.4, M.grey, 0, 0.07, 0);
    cy(base, 0.42, 0.42, 0.06, M.dark, 0, 0.46, 0, 24);
    for (const z of [-0.21, 0.21]) plate(base, [[-0.32, 0.5], [0.28, 0.5], [0.2, 0.78], [0.06, 0.84], [-0.12, 0.84], [-0.28, 0.7]], 0.05, M.grey, z);
    for (const z of [-0.25, 0.25]) cz(base, 0.07, 0.04, M.dark, 0, 0.66, z);
    wheel(base, 0.09, M.dark, -0.2, 0.6, 0.3);                                  // training handwheel
    // ready-use rack with three rounds
    box(base, 0.26, 0.3, 0.36, M.olive, -0.55, 0.22, -0.42);
    for (const z of [-0.52, -0.42, -0.32]) { cy(base, 0.04, 0.04, 0.08, M.brass, -0.55, 0.37, z, 10); put(base, new THREE.ConeGeometry(0.036, 0.08, 10), M.dark, -0.55, 0.49, z); }
    // the cradle (stays still when the barrel recoils)
    box(pivot, 0.95, 0.2, 0.22, M.grey, 0.1, -0.02, 0);
    cx(pivot, 0.055, 0.055, 0.85, M.dark, -0.2, 0.13, 0, 12);                  // recuperator
    cx(pivot, 0.065, 0.065, 0.05, M.grey, 0.62, 0.13, 0, 12);
    cz(pivot, 0.065, 0.5, M.dark, 0, 0, 0);
    box(pivot, 0.3, 0.05, 0.06, M.dark, -0.1, -0.15, 0, 0, 0, 0.25);             // elevating gear
    wheel(pivot, 0.085, M.dark, -0.18, -0.06, -0.3);                           // elevating handwheel
    cx(pivot, 0.03, 0.035, 0.42, M.dark, -0.3, 0.2, 0.24, 10);                  // the layer's telescope
    cx(pivot, 0.042, 0.042, 0.06, M.black, -0.36, 0.2, 0.24, 10);
    box(pivot, 0.05, 0.1, 0.05, M.dark, -0.1, 0.12, 0.2);
    // the shield rides on the cradle; it tops out well under the gunsight line
    shield(pivot, [[-0.5, -0.26], [0.5, -0.26], [0.5, 0.2], [0.38, 0.3], [-0.38, 0.3], [-0.5, 0.2]], 0.035, M.grey, 0.53, 0.1);
    for (const sz of [-1, 1]) box(pivot, 0.035, 0.5, 0.33, M.grey, 0.37, 0.0, sz * 0.62, 0, Math.atan2(-0.25, sz * 0.2), 0);
    cx(pivot, 0.14, 0.13, 0.08, M.dark, 0.5, 0, 0, 18);                         // the mantlet ring
    const sl = group('slide', pivot);
    box(sl, 0.24, 0.2, 0.2, M.dark, -0.4, 0, 0);                               // breech block
    box(sl, 0.03, 0.18, 0.03, M.dark, -0.45, -0.08, 0.13, 0.5);                  // breech lever
    cx(sl, 0.11, 0.11, 0.12, M.dark, -0.3, 0, 0, 16);
    cx(sl, 0.088, 0.066, 2.22, M.dark, -0.32, 0, 0, 16);
    cx(sl, 0.1, 0.1, 0.18, M.dark, 0.6, 0, 0, 16);
    cx(sl, 0.095, 0.095, 0.17, M.dark, 1.88, 0, 0, 16);                        // muzzle brake
    box(sl, 0.07, 0.05, 0.21, M.black, 1.965, 0, 0);
    cx(sl, 0.05, 0.05, 0.012, M.black, 2.045, 0, 0, 12);
    mark('tip', sl, 2.06, 0, 0);
    mark('breech', sl, -0.55, 0, 0);
    if (type === 'incendiary') {
      // the incendiary gun: the deck gun with red bands and a fuel tank for its oil shells (v0.6.32)
      for (const x of [0.9, 1.4]) cx(sl, 0.086, 0.084, 0.07, M.red, x, 0, 0, 16);
      cy(base, 0.17, 0.17, 0.46, M.red, -0.5, 0.07, 0.42, 16);
      sph(base, 0.17, M.red, -0.5, 0.53, 0.42, 1, 0.45, 1);
      cy(base, 0.04, 0.04, 0.08, M.brass, -0.5, 0.58, 0.42, 8);
      box(base, 0.03, 0.03, 0.4, M.dark, -0.36, 0.48, 0.22);                    // the feed pipe
    }
  }
  // merge every part's pieces: painted ones together, bare metal together
  for (const [par, list] of parts) {
    const byMat = new Map();
    for (const p of list) { const k = classOf(p.mat); if (!byMat.has(k)) byMat.set(k, []); byMat.get(k).push(p); }
    for (const [mat, l] of byMat) {
      const mesh = new THREE.Mesh(mergeParts(l), mat);
      mesh.castShadow = true; mesh.receiveShadow = true;
      par.add(mesh);
    }
    for (const p of list) p.geo.dispose();
  }
  return g;
}

const TEMPLATES = {};
// the gun model. The group turns left / right (yaw), the pivot lifts (pitch, rotation.z = pitch on both sides).
// parts: pivot, slide(s), tip(s) (muzzle points), breech(es), rk0..3 (rockets in their tubes), load (torpedo)
export function buildMount(type, side) {
  if (!TEMPLATES[type]) TEMPLATES[type] = makeMount(type);
  const g = TEMPLATES[type].clone(true);          // shares the geometry and materials
  const parts = {};
  g.traverse(o => { if (o.name) parts[o.name] = o; });
  parts.base.rotation.y = side < 0 ? Math.PI : 0;
  return { g, pivot: parts.pivot, parts };
}

// recoil: [barrel travel m, out s, back s, pivot jolt rad, casing out at s (or null)]
const KICK = {
  deckgun: [0.26, 0.035, 0.55, 0.025, 0.42], autocannon: [0.07, 0.02, 0.1, 0.006, 0.03], mortar: [0.1, 0.03, 0.35, 0.02, null],
  rockets: [0, 0.03, 0.3, 0.022, null], torpedo: [0, 0.05, 0.4, 0.012, null], naval: [0.38, 0.05, 1.0, 0.008, null],
  flak: [0.1, 0.02, 0.16, 0.008, 0.05], incendiary: [0.26, 0.035, 0.55, 0.025, 0.42], cluster: [0.22, 0.04, 0.6, 0.03, 0.45], harpoon: [0, 0.03, 0.3, 0.02, null],
};
// twin-barrelled guns: the shots go left, right, left... (slideA / slideB, tipA / tipB, breechA / breechB)
export const TWIN = new Set(['ac', 'flak']);
export function recoilCurve(e, out, back) {
  if (!(e >= 0)) return 0;
  if (e < out) return e / out;
  const k = (e - out) / back;
  return k >= 1 ? 0 : 1 - k * k * (3 - 2 * k);
}
// pose a mount for time t (G.t): pitch + recoil, the rockets left in the pod, the torpedo sliding in. Returns
// 'eject' once per shot when a spent case should fly out of the breech.
export function poseMount(c, t) {
  const K = KICK[c.type] || KICK.deckgun, P = c.parts;
  const e = c.shotT != null ? t - c.shotT : 1e9;
  const r = recoilCurve(e, K[1], K[2]);
  c.pivot.rotation.z = c.pitch + r * K[3];
  if (!P) return null;
  if (P.slide) P.slide.position.x = -r * K[0];
  if (P.slideA) {
    P.slideA.position.x = -recoilCurve(t - (c.shotTA ?? -1e9), K[1], K[2]) * K[0];
    P.slideB.position.x = -recoilCurve(t - (c.shotTB ?? -1e9), K[1], K[2]) * K[0];
  }
  if (P.rk0) {
    // each rocket leaves 0.11 s after the last; they are loaded back one by one in the second half of the reload
    const T = cannonOf(c);
    for (let i = 0; i < 4; i++) {
      const gone = e >= i * 0.11 && e < T.reload * 3;
      P['rk' + i].visible = !gone || c.cd <= T.reload * (0.5 - 0.1 * i);
    }
  }
  if (P.load) P.load.position.x = -0.34 * Math.min(1, Math.max(0, (c.cd - 0.3) / 0.9));
  if (P.spear) P.spear.visible = !(e >= 0 && e < 30) || (c.cd || 0) <= cannonOf(c).reload * 0.4;     // a new harpoon goes in late in the reload
  if (K[4] != null && c.ejT !== c.shotT && e >= K[4] && e < 2) { c.ejT = c.shotT; return 'eject'; }
  return null;
}

// a small icon for the Garage mount buttons
export const CANNON_ICON = {
  deckgun: '<svg viewBox="0 0 32 32"><rect x="4" y="16" width="12" height="8" rx="2"/><rect x="14" y="17.5" width="15" height="4" rx="1.5"/><rect x="6" y="24" width="8" height="3"/></svg>',
  autocannon: '<svg viewBox="0 0 32 32"><rect x="4" y="15" width="10" height="9" rx="2"/><rect x="13" y="15.5" width="16" height="2.6" rx="1"/><rect x="13" y="20" width="16" height="2.6" rx="1"/><rect x="6" y="24" width="6" height="3"/></svg>',
  mortar: '<svg viewBox="0 0 32 32"><rect x="12" y="5" width="8" height="17" rx="2" transform="rotate(25 16 16)"/><rect x="6" y="24" width="20" height="3" rx="1"/></svg>',
  rockets: '<svg viewBox="0 0 32 32"><rect x="5" y="11" width="22" height="11" rx="2"/><circle cx="22" cy="14" r="1.8" fill="#1a1408"/><circle cx="22" cy="19" r="1.8" fill="#1a1408"/><circle cx="17" cy="14" r="1.8" fill="#1a1408"/><circle cx="17" cy="19" r="1.8" fill="#1a1408"/><rect x="11" y="22" width="6" height="5"/></svg>',
  torpedo: '<svg viewBox="0 0 32 32"><rect x="3" y="13" width="22" height="7" rx="3.5"/><path d="M25 13 L30 16.5 L25 20z"/><rect x="4" y="11" width="3" height="11"/></svg>',
  naval: '<svg viewBox="0 0 32 32"><path d="M3 25 L7 15 H19 L22 19 V25z"/><rect x="18" y="15.5" width="12" height="3" rx="1.2"/><rect x="2" y="25" width="22" height="3"/></svg>',
  flak: '<svg viewBox="0 0 32 32"><g transform="rotate(-28 12 18)"><rect x="12" y="14.5" width="18" height="2.4" rx="1"/><rect x="12" y="19" width="18" height="2.4" rx="1"/></g><rect x="5" y="16" width="11" height="9" rx="2"/><rect x="7" y="25" width="7" height="3"/></svg>',
  incendiary: '<svg viewBox="0 0 32 32"><rect x="4" y="16" width="12" height="8" rx="2"/><rect x="14" y="17.5" width="12" height="4" rx="1.5"/><rect x="6" y="24" width="8" height="3"/><path d="M26 4 C29.5 8 30 11 27.5 14 C27 12 26 11.5 25 12.8 C23.5 10.5 23.6 7.5 26 4z"/></svg>',
  cluster: '<svg viewBox="0 0 32 32"><rect x="4" y="15" width="11" height="9" rx="2"/><rect x="13" y="14.5" width="10" height="7.5" rx="2"/><circle cx="26.5" cy="11" r="1.9"/><circle cx="29" cy="17" r="1.9"/><circle cx="26.5" cy="23" r="1.9"/><rect x="6" y="24" width="7" height="3"/></svg>',
  harpoon: '<svg viewBox="0 0 32 32"><rect x="3" y="15.5" width="17" height="3" rx="1"/><path d="M18 12 L30 17 L18 22 L21 17z"/><rect x="3" y="21" width="8" height="6" rx="3"/></svg>',
};
