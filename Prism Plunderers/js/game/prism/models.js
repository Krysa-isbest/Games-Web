// The Prism robots' 3D models, built in code from the concept sheets (DESIGN.md 10). Each builder returns a
// "view": { root, body, visor, flames, legs, ... , meshes } that the robot's animate() moves every frame.
// Models face +z; root.rotation.y = yaw + PI. Flyers have their origin at the body centre, walkers at the feet.
import * as THREE from 'three';

const M = (color, rough = 0.55, metal = 0.3, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, flatShading: true, ...extra });
export const MAT = {
  dark: M(0x2a2731, 0.5, 0.35),
  plate: M(0xd7d3df, 0.45, 0.1),
  white: M(0xf1eef8, 0.35, 0.1),
  glow: new THREE.MeshStandardMaterial({ color: 0xb98aff, emissive: 0x9a5cff, emissiveIntensity: 1.3, roughness: 0.3 }),
  flame: new THREE.MeshBasicMaterial({ color: 0xe3d2ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
  wing: new THREE.MeshBasicMaterial({ color: 0xa36bff, transparent: true, opacity: 0.32, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }),
  cone: new THREE.MeshBasicMaterial({ color: 0xc49bff, transparent: true, opacity: 0.07, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }),
  ink: new THREE.LineBasicMaterial({ color: 0x1a1426 }),
  wreck: M(0x1b191e, 0.9, 0.2),
  flash: new THREE.MeshBasicMaterial({ color: 0xffffff }),
};

function kit(view) {
  const add = (parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.scale.set(sx, sy, sz);
    m.castShadow = true;
    m.userData.mat = mat;
    parent.add(m);
    if (mat !== MAT.flame && mat !== MAT.wing && mat !== MAT.cone) view.meshes.push(m);
    return m;
  };
  const group = (parent, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
  return { add, group };
}
// Fewer draw calls (step 5d: up to 30 robots awake): the armour pieces that never move against each other are
// merged, one mesh per material. `movers` are the parts that move on their own (legs, the head, the gun's barrels,
// the hatch, the scan cone's pivot); what hangs under one of them is merged inside it. The visor (its own glowing
// material), the flames and the glow sprites stay as they are. A Fly went from 20 draw calls to 8.
const _inv = new THREE.Matrix4(), _rel = new THREE.Matrix4();
function bake(list, normals) {
  const parts = list.map(o => {
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g.applyMatrix4(_rel.multiplyMatrices(_inv, o.matrixWorld));
    return g;
  });
  let n = 0;
  for (const g of parts) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = normals ? new Float32Array(n * 3) : null;
  let k = 0;
  for (const g of parts) {
    pos.set(g.attributes.position.array, k * 3);
    if (nor) nor.set(g.attributes.normal.array, k * 3);
    k += g.attributes.position.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  if (nor) out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.computeBoundingSphere();
  return out;
}
function mergeStatic(view, movers = []) {
  const stop = new Set(movers), armour = new Set(view.meshes);
  view.root.updateMatrixWorld(true);
  for (const node of [view.body, ...movers]) {
    _inv.copy(node.matrixWorld).invert();
    const meshes = new Map(), lines = new Map();
    const walk = o => {
      for (const c of o.children) {
        if (stop.has(c)) continue;
        if (c.isMesh && armour.has(c) && c !== view.visor) {
          if (!meshes.has(c.userData.mat)) meshes.set(c.userData.mat, []);
          meshes.get(c.userData.mat).push(c);
        } else if (c.isLineSegments) {
          if (!lines.has(c.material)) lines.set(c.material, []);
          lines.get(c.material).push(c);
        }
        walk(c);
      }
    };
    walk(node);
    for (const [mat, list] of meshes) {
      if (list.length < 2) continue;
      const m = new THREE.Mesh(bake(list, true), mat);
      m.castShadow = true;
      m.userData.mat = mat;
      node.add(m);
      for (const o of list) { o.removeFromParent(); o.geometry.dispose(); armour.delete(o); }
      armour.add(m);
    }
    for (const [mat, list] of lines) {
      if (list.length < 2) continue;
      node.add(new THREE.LineSegments(bake(list, false), mat));
      for (const o of list) { o.removeFromParent(); o.geometry.dispose(); }
    }
  }
  view.meshes = [...armour];
  return view;
}

// a downward-pointing triangle facing +z (the Prism "eye")
function visorGeo(size) {
  const s = new THREE.Shape();
  s.moveTo(-size, size * 0.55); s.lineTo(size, size * 0.55); s.lineTo(0, -size * 0.75); s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: false });
}
// an outward leg: a raised upper part and a lower spike down to the ground (leg space: +x outward, origin at the hip)
function leg(k, parent, upLen, upAng, loLen, loAng, upR, loR, mat) {
  const g = k.group(parent);
  const kx = Math.cos(upAng) * upLen, ky = Math.sin(upAng) * upLen;
  k.add(g, new THREE.BoxGeometry(upLen, upR * 2, upR * 2), mat, kx / 2, ky / 2, 0, 0, 0, upAng);
  const lo = k.group(g, kx, ky, 0);
  lo.rotation.z = loAng;
  const geo = new THREE.CylinderGeometry(loR, loR * 0.3, loLen, 5);
  geo.translate(0, -loLen / 2, 0);
  k.add(lo, geo, MAT.dark);
  return g;
}

// ---------- Fink: a white crystal, thruster at the bottom (prototype colours, as asked) ----------
export function makeFink(glowTex) {
  const view = { meshes: [], flames: [] };
  const k = kit(view);
  const root = view.root = new THREE.Group();
  const body = view.body = k.group(root);
  const g = k.group(body); g.scale.setScalar(0.29);
  const part = (geo, y) => { const m = k.add(g, geo, MAT.white, 0, y, 0); m.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 20), MAT.ink)); return m; };
  part(new THREE.ConeGeometry(0.8, 1.7, 6), 0.85);
  part(new THREE.CylinderGeometry(0.8, 0.44, 0.5, 6), -0.25);
  part(new THREE.CylinderGeometry(0.44, 0.32, 0.13, 6), -0.565);
  part(new THREE.CylinderGeometry(0.27, 0.2, 0.11, 6), -0.685);
  const flame = k.add(g, new THREE.ConeGeometry(0.15, 0.55, 6), MAT.flame, 0, -1.0, 0, Math.PI);
  view.flames.push({ mesh: flame, part: 'thruster', base: 1 });
  if (glowTex) {
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xa36bff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    halo.position.y = -0.32; halo.scale.setScalar(0.5);
    body.add(halo); view.halo = halo;
  }
  // the scan cone, swept over the ground
  const pivot = view.scan = k.group(body, 0, -0.05, 0);
  const coneGeo = new THREE.ConeGeometry(2.4, 6, 24, 1, true);
  coneGeo.translate(0, -3, 0);
  view.scanMesh = new THREE.Mesh(coneGeo, MAT.cone.clone());
  pivot.add(view.scanMesh);
  return mergeStatic(view, [view.scan]);
}

// ---------- Fly (Prism-7) and Swatter: armoured VTOL drones with twin thruster pods ----------
function makeDrone(size, glowTex, withGun) {
  const view = { meshes: [], flames: [] };
  const k = kit(view);
  const root = view.root = new THREE.Group();
  const body = view.body = k.group(root);
  const s = size;
  k.add(body, new THREE.DodecahedronGeometry(0.26 * s, 0), MAT.dark, 0, 0, 0, 0, 0, 0, 1, 0.85, 1.3);
  k.add(body, new THREE.BoxGeometry(0.27 * s, 0.05 * s, 0.4 * s), MAT.plate, 0, 0.2 * s, -0.02 * s, -0.1);
  for (const side of [1, -1]) k.add(body, new THREE.BoxGeometry(0.04 * s, 0.16 * s, 0.3 * s), MAT.plate, side * 0.235 * s, 0.03 * s, 0, 0, 0, side * 0.2);
  view.visorMat = MAT.glow.clone();
  view.visor = k.add(body, visorGeo(0.1 * s), view.visorMat, 0, 0.03 * s, 0.32 * s);
  for (const side of [1, -1]) {
    k.add(body, new THREE.BoxGeometry(0.3 * s, 0.06 * s, 0.08 * s), MAT.dark, side * 0.27 * s, 0, -0.03 * s);
    const pod = k.group(body, side * 0.42 * s, 0, -0.04 * s);
    k.add(pod, new THREE.DodecahedronGeometry(0.15 * s, 0), MAT.dark, 0, 0, 0, 0, 0, 0, 1, 0.9, 1.25);
    k.add(pod, new THREE.BoxGeometry(0.2 * s, 0.05 * s, 0.18 * s), MAT.plate, 0, 0.12 * s, 0);
    k.add(pod, new THREE.TorusGeometry(0.09 * s, 0.014 * s, 6, 14), MAT.glow, 0, -0.1 * s, 0, Math.PI / 2);
    const flame = k.add(pod, new THREE.ConeGeometry(0.08 * s, 0.34 * s, 8), MAT.flame, 0, -0.27 * s, -0.06 * s, Math.PI + 0.35);   // down and trailing back
    view.flames.push({ mesh: flame, part: side > 0 ? 'thrusterL' : 'thrusterR', base: 1 });
    view[side > 0 ? 'podL' : 'podR'] = pod;
  }
  for (const [x, z] of [[0.1, 0.12], [-0.1, 0.12], [0, -0.16]]) k.add(body, new THREE.ConeGeometry(0.03 * s, 0.16 * s, 5), MAT.dark, x * s, -0.22 * s, z * s, Math.PI);
  if (withGun) {
    const gun = view.gun = k.group(body, 0, -0.45 * s / 2, 0.25 * s / 2);
    k.add(gun, new THREE.BoxGeometry(0.2, 0.18, 0.3), MAT.dark, 0, 0.05, -0.05);
    const barrels = view.barrels = k.group(gun, 0, 0, 0.3);
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2;
      k.add(barrels, new THREE.CylinderGeometry(0.03, 0.03, 0.72, 6), MAT.dark, Math.cos(a) * 0.07, Math.sin(a) * 0.07, 0.1, Math.PI / 2);
    }
    view.gunGlow = MAT.glow.clone();
    k.add(gun, new THREE.TorusGeometry(0.1, 0.018, 6, 16), view.gunGlow, 0, 0, 0.12);
    k.add(gun, new THREE.TorusGeometry(0.1, 0.018, 6, 16), view.gunGlow, 0, 0, 0.42);
    view.muzzle = k.group(gun, 0, 0, 0.8);
  }
  if (glowTex) {
    view.glows = [];
    for (const side of [1, -1]) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xa36bff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.8 }));
      sp.position.set(side * 0.42 * s, -0.24 * s, -0.06 * s); sp.scale.setScalar(0.35 * s);
      body.add(sp); view.glows.push(sp);
    }
  }
  return mergeStatic(view, withGun ? [view.barrels] : []);
}
export const makeFly = glowTex => makeDrone(1, glowTex, false);
export const makeSwatter = glowTex => makeDrone(2, glowTex, true);

// ---------- Scatter: a low spider, 4 pairs of legs, the eye on the front ----------
export function makeScatter() {
  const view = { meshes: [], flames: [], legs: [] };
  const k = kit(view);
  const root = view.root = new THREE.Group();
  const body = view.body = k.group(root, 0, 0.3, 0);
  k.add(body, new THREE.DodecahedronGeometry(0.2, 0), MAT.dark, 0, 0, 0, 0, 0, 0, 1.15, 0.75, 1.35);
  k.add(body, new THREE.BoxGeometry(0.2, 0.04, 0.27), MAT.plate, 0, 0.13, -0.01, 0.08);
  for (const side of [1, -1]) k.add(body, new THREE.BoxGeometry(0.03, 0.09, 0.2), MAT.plate, side * 0.2, 0.03, 0, 0, 0, side * 0.35);
  view.visorMat = MAT.glow.clone();
  view.visor = k.add(body, visorGeo(0.075), view.visorMat, 0, 0.03, 0.26);
  for (let i = 0; i < 4; i++) for (const side of [1, -1]) {
    const hip = k.group(body, side * 0.14, -0.02, 0.15 - i * 0.1);
    const phi = (1.5 - i) * 0.42;                              // front legs reach forward, back legs back
    const yaw = side > 0 ? -phi : Math.PI + phi;
    const lg = leg(k, hip, 0.2, 0.6, 0.42, 0.4, 0.018, 0.025, MAT.dark);
    lg.rotation.y = yaw;
    view.legs.push({ g: lg, yaw, side, i, tip: lg.children[1] });
  }
  return mergeStatic(view, view.legs.map(l => l.g));
}

// ---------- Roach: a big armoured roach, 6 legs, antennae; wings and a mortar hatch for flight ----------
export function makeRoach() {
  const view = { meshes: [], flames: [], legs: [] };
  const k = kit(view);
  const root = view.root = new THREE.Group();
  const body = view.body = k.group(root);
  k.add(body, new THREE.DodecahedronGeometry(0.55, 0), MAT.dark, 0, 1.0, 0.72, 0, 0, 0, 1.35, 0.65, 1.15);
  k.add(body, new THREE.DodecahedronGeometry(0.6, 0), MAT.dark, 0, 1.06, -0.1, 0, 0, 0, 1.45, 0.72, 1.25);
  k.add(body, new THREE.DodecahedronGeometry(0.56, 0), MAT.dark, 0, 1.0, -0.95, 0, 0, 0, 1.3, 0.66, 1.2);
  const plates = [
    [0, 1.42, 0.62, 0.7, 0.06, 0.5, 0.28, 0], [0.42, 1.3, 0.45, 0.42, 0.05, 0.45, 0, -0.5], [-0.42, 1.3, 0.45, 0.42, 0.05, 0.45, 0, 0.5],
    [0.5, 1.38, -0.3, 0.42, 0.05, 0.5, 0, -0.55], [-0.5, 1.38, -0.3, 0.42, 0.05, 0.5, 0, 0.55],
    [0, 1.38, -1.0, 0.72, 0.06, 0.5, -0.28, 0], [0.4, 1.22, -1.05, 0.38, 0.05, 0.42, 0, -0.5], [-0.4, 1.22, -1.05, 0.38, 0.05, 0.42, 0, 0.5],
  ];
  for (const [x, y, z, w, h, d, rx, rz] of plates) k.add(body, new THREE.BoxGeometry(w, h, d), MAT.plate, x, y, z, rx, 0, rz);
  for (const side of [1, -1]) k.add(body, new THREE.BoxGeometry(0.04, 0.04, 0.3), MAT.glow, side * 0.62, 1.15, 0.35);
  const head = view.head = k.group(body, 0, 0.88, 1.32);
  k.add(head, new THREE.DodecahedronGeometry(0.3, 0), MAT.dark, 0, 0, 0, 0, 0, 0, 1.2, 0.8, 1);
  view.visorMat = MAT.glow.clone();
  view.visor = k.add(head, visorGeo(0.2), view.visorMat, 0, 0.02, 0.28);
  for (const side of [1, -1]) {
    const geo = new THREE.CylinderGeometry(0.012, 0.006, 1.1, 4);
    geo.translate(0, 0.55, 0);
    k.add(head, geo, MAT.dark, side * 0.12, 0.18, 0.05, 0.95, 0, -side * 0.28);
  }
  for (const z of [0.75, -0.1, -0.9]) for (const side of [1, -1]) {
    const hip = k.group(body, side * 0.62, 0.95, z);
    const yaw = side > 0 ? -z * 0.35 : Math.PI + z * 0.35;
    const lg = leg(k, hip, 0.75, 0.5, 1.35, 0.255, 0.05, 0.075, MAT.dark);
    lg.rotation.y = yaw;
    view.legs.push({ g: lg, yaw, side, i: z > 0.5 ? 0 : z > -0.5 ? 1 : 2 });
  }
  // wings: folded flat until it takes off
  view.wings = [];
  for (const side of [1, -1]) {
    const w = k.group(body, side * 0.3, 1.52, -0.15);
    const geo = new THREE.PlaneGeometry(1.7, 0.62);
    geo.translate(side * 0.85, 0, 0);
    geo.rotateX(-Math.PI / 2);
    k.add(w, geo, MAT.wing);
    w.scale.setScalar(0.01);
    view.wings.push({ g: w, side });
  }
  // the mortar under a hatch on the back
  k.add(body, new THREE.CylinderGeometry(0.13, 0.15, 0.5, 8), MAT.dark, 0, 1.45, -0.15);
  k.add(body, new THREE.TorusGeometry(0.14, 0.02, 6, 14), MAT.glow, 0, 1.68, -0.15, Math.PI / 2);
  const hinge = view.hatch = k.group(body, 0, 1.62, 0.28);
  k.add(hinge, new THREE.BoxGeometry(0.72, 0.08, 0.82), MAT.plate, 0, 0, -0.41);
  view.muzzle = k.group(body, 0, 1.75, -0.15);
  return mergeStatic(view, [...view.legs.map(l => l.g), view.head, ...view.wings.map(w => w.g), view.hatch]);
}

// ---------- Stormer (the update after part 12, DESIGN 10.7): a dark faceted saucer under pale lavender plates with
// purple seams, two side cannons, a lightning cannon on top, the swarm bay at the back and one crystal thruster
// cone underneath (the concept sheet: ~4 m tall, 5.5 m long and wide). The plates that can be shot off are their own
// groups (view.plates) so they can disappear. ----------
const LAV = M(0xc4b4ec, 0.42, 0.15);
export function makeStormer(glowTex) {
  const view = { meshes: [], flames: [], plates: {} };
  const k = kit(view);
  const root = view.root = new THREE.Group();
  const body = view.body = k.group(root);
  view.coreMat = MAT.glow.clone();
  // the hull: a wide faceted saucer, a smaller dome on top, a keel underneath
  k.add(body, new THREE.DodecahedronGeometry(1, 0), MAT.dark, 0, 0, 0, 0, 0.3, 0, 2.5, 0.95, 2.6);
  k.add(body, new THREE.DodecahedronGeometry(1, 0), MAT.dark, 0, 0.55, -0.1, 0, 0, 0, 1.5, 0.7, 1.7);
  k.add(body, new THREE.DodecahedronGeometry(1, 0), MAT.dark, 0, -0.75, 0, 0, 0.5, 0, 1.4, 0.6, 1.4);
  // fixed lavender scales round the rim, and the purple seams between them
  for (let i = 0; i < 14; i++) {
    const a = i / 14 * Math.PI * 2, x = Math.sin(a) * 2.25, z = Math.cos(a) * 2.35;
    k.add(body, new THREE.BoxGeometry(1.0, 0.16, 0.8), LAV, x, 0.08 + (i % 2) * 0.12, z, -0.35 * Math.cos(a), a, 0.35 * Math.sin(a));
  }
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2 + 0.26;
    k.add(body, new THREE.BoxGeometry(0.06, 0.08, 1.4), view.coreMat, Math.sin(a) * 1.6, 0.42, Math.cos(a) * 1.65, 0, a, 0);
  }
  // the plates you can shoot off: front, back, sides (over the weak hull) and two underneath (over the thruster)
  const plate = (name, x, y, z, w, d, rx, ry, rz) => {
    const g = k.group(body, x, y, z);
    g.rotation.set(rx, ry, rz);
    k.add(g, new THREE.BoxGeometry(w, 0.22, d), LAV);
    k.add(g, new THREE.BoxGeometry(w * 0.7, 0.05, 0.06), view.coreMat, 0, 0.12, d * 0.25);
    view.plates[name] = g;
  };
  plate('plateF', 0, 0.62, 1.7, 1.7, 1.2, 0.55, 0, 0);
  plate('plateB', 0, 0.62, -1.7, 1.7, 1.2, -0.55, 0, 0);
  plate('plateL', 1.7, 0.62, 0, 1.2, 1.7, 0, 0, -0.55);
  plate('plateR', -1.7, 0.62, 0, 1.2, 1.7, 0, 0, 0.55);
  plate('plateD1', 0.72, -1.25, 0, 1.0, 1.6, 0, 0, 0.6);
  plate('plateD2', -0.72, -1.25, 0, 1.0, 1.6, 0, 0, -0.6);
  // the eye
  view.visorMat = MAT.glow.clone();
  view.visor = k.add(body, visorGeo(0.42), view.visorMat, 0, -0.05, 2.45);
  // the side cannons: long faceted barrels with a glowing octagonal mouth
  const cannon = (side) => {
    const g = k.group(body, side * 2.55, -0.15, 0.4);
    k.add(g, new THREE.CylinderGeometry(0.42, 0.5, 2.0, 8), MAT.dark, 0, 0, 0, Math.PI / 2);
    k.add(g, new THREE.BoxGeometry(0.7, 0.16, 1.2), LAV, 0, 0.42, -0.2);
    const ring = k.add(g, new THREE.TorusGeometry(0.34, 0.06, 6, 8), MAT.glow, 0, 0, 1.02);
    return ring;
  };
  view.ringL = cannon(1); view.ringR = cannon(-1);
  // the lightning cannon on top
  const zap = view.zap = k.group(body, 0, 1.2, 0.2);
  k.add(zap, new THREE.CylinderGeometry(0.5, 0.6, 0.4, 8), MAT.dark, 0, 0, 0);
  k.add(zap, new THREE.CylinderGeometry(0.2, 0.26, 1.6, 8), MAT.dark, 0, 0.25, 0.75, Math.PI / 2);
  view.zapGlow = MAT.glow.clone();
  view.zapRing = k.add(zap, new THREE.TorusGeometry(0.26, 0.06, 6, 8), view.zapGlow, 0, 0.25, 1.58);
  view.zapMuzzle = k.group(zap, 0, 0.25, 1.65);
  // the swarm bay at the back
  k.add(body, new THREE.BoxGeometry(1.2, 0.5, 0.3), MAT.dark, 0, -0.55, -2.15);
  k.add(body, new THREE.BoxGeometry(0.9, 0.06, 0.06), view.coreMat, 0, -0.42, -2.32);
  // the crystal thruster underneath, its flame, its glow
  const cone = new THREE.ConeGeometry(0.55, 1.15, 6);
  k.add(body, cone, view.coreMat, 0, -1.75, 0, Math.PI);
  const flame = k.add(body, new THREE.ConeGeometry(0.45, 1.6, 8), MAT.flame, 0, -2.75, 0, Math.PI);
  view.flames.push({ mesh: flame, part: 'thruster', base: 1 });
  if (glowTex) {
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xa36bff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    halo.position.y = -2.1; halo.scale.setScalar(3.2);
    body.add(halo); view.halo = halo;
  }
  return mergeStatic(view, [...Object.values(view.plates), view.zap]);
}

// ---------- Citadel (the update after part 12, DESIGN 10.8; Citadel.png and Citadel Additional.png): a Prism tower
// about 31 m tall and 18 m across at the foot. Dark octagonal sections narrowing upward with ledges between them,
// pale lavender armour plates, glowing purple seams up the edges; the three core panels with the Prism triangle
// (front and sides), the two fabrication bays at the back corners (an energy shield over the doorway until the panels
// are gone), six missile pods, three turrets, the top core under four armoured petals, the spire with the lightning
// cannon on top, a crown of spikes, landing legs, and thrusters underneath for the flight in. Origin at its feet,
// front +z (+x is its left). view.upper is what breaks away in the destruction phase. ----------
const HOLE = M(0x0b0912, 0.8, 0.1);
export function makeCitadel(glowTex) {
  const view = { meshes: [], flames: [], panels: {}, bays: {}, petals: [], turrets: {} };
  const k = kit(view);
  const root = view.root = new THREE.Group();
  const body = view.body = k.group(root);
  view.coreMat = MAT.glow.clone();
  const COS8 = Math.cos(Math.PI / 8);
  // an octagonal section (flat faces towards +z, +x, -z, -x and the diagonals), plates on its faces, seams on its edges
  const section = (parent, rb, rt, y, h, skip = []) => {
    k.add(parent, new THREE.CylinderGeometry(rt, rb, h, 8), MAT.dark, 0, y + h / 2, 0, 0, Math.PI / 8, 0);
    const slope = Math.atan2(rb - rt, h), ap = (rb + rt) / 2 * COS8, w = 2 * Math.tan(Math.PI / 8) * ap;
    for (let i = 0; i < 8; i++) {
      const g = k.group(parent, 0, y + h / 2, 0);
      g.rotation.y = i * Math.PI / 4;
      if (!skip.includes(i)) k.add(g, new THREE.BoxGeometry(w * 0.72, h * 0.72, 0.24), i % 2 ? MAT.plate : LAV, 0, 0, ap + 0.1, -slope);
      k.add(g, new THREE.BoxGeometry(w * 0.16, h * 0.62, 0.08), view.coreMat, 0, -h * 0.05, ap + (skip.includes(i) ? 0.04 : 0.24), -slope);
      const e = k.group(parent, 0, y + h / 2, 0);                      // a seam up the edge between two faces
      e.rotation.y = i * Math.PI / 4 + Math.PI / 8;
      k.add(e, new THREE.BoxGeometry(0.14, h * 0.86, 0.14), view.coreMat, 0, 0, (rb + rt) / 2 + 0.02, -slope);
    }
    k.add(parent, new THREE.CylinderGeometry(rt + 0.45, rt + 0.6, 0.5, 8), LAV, 0, y + h, 0, 0, Math.PI / 8, 0);   // the ledge on top
  };
  // the lower tower (the stump that stays as its wreck)
  section(body, 8.0, 7.0, 0, 3);
  section(body, 6.8, 5.6, 3, 6);
  section(body, 5.4, 4.4, 9, 6, [0, 2, 6]);                           // (the core panels' faces: front, left, right)
  // the core panels: a lavender slab with the Prism triangle; behind each, the glowing core shows once it is shot off
  for (const [name, a] of [['coreF', 0], ['coreL', Math.PI / 2], ['coreR', -Math.PI / 2]]) {
    const back = k.group(body, 0, 10.2, 0); back.rotation.y = a;
    k.add(back, new THREE.BoxGeometry(2.4, 2.8, 0.5), view.coreMat, 0, 0, 4.75, -0.17);
    const g = k.group(body, 0, 10.2, 0); g.rotation.y = a;
    k.add(g, new THREE.BoxGeometry(3.4, 3.8, 0.7), LAV, 0, 0, 5.15, -0.17);
    k.add(g, new THREE.BoxGeometry(3.0, 0.16, 0.2), view.coreMat, 0, 1.75, 5.5, -0.17);
    k.add(g, new THREE.BoxGeometry(3.0, 0.16, 0.2), view.coreMat, 0, -1.75, 5.62, -0.17);
    k.add(g, visorGeo(1.15), view.coreMat, 0, 0.15, 5.56, -0.17);
    view.panels[name] = g;
  }
  // the fabrication bays at the back corners: a housing, a dark doorway, a glowing frame, the energy shield
  for (const [name, a] of [['bayL', Math.PI * 0.75], ['bayR', -Math.PI * 0.75]]) {
    const g = k.group(body); g.rotation.y = a;
    k.add(g, new THREE.BoxGeometry(4.4, 5.0, 3.6), MAT.dark, 0, 2.5, 8.4);
    k.add(g, new THREE.BoxGeometry(4.8, 0.5, 4.0), LAV, 0, 5.15, 8.4, 0.12);
    k.add(g, new THREE.BoxGeometry(2.8, 3.3, 0.5), HOLE, 0, 1.9, 10.05);
    const glow = MAT.glow.clone();
    for (const [x, y, w, h] of [[-1.55, 1.9, 0.18, 3.6], [1.55, 1.9, 0.18, 3.6], [0, 3.7, 3.3, 0.18]]) k.add(g, new THREE.BoxGeometry(w, h, 0.22), glow, x, y, 10.25);
    k.add(g, new THREE.BoxGeometry(2.2, 0.12, 0.6), glow, 0, 0.08, 10.6);                 // the lit floor of the doorway
    const shield = k.add(g, new THREE.PlaneGeometry(2.9, 3.4), new THREE.MeshBasicMaterial({ color: 0xb98aff, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), 0, 1.9, 10.42);
    shield.castShadow = false;
    view.bays[name] = { g, glow, shield };
  }
  // the turrets: a mount on the tower, a dome that turns, twin barrels
  for (const [name, x, z] of [['turretL', 4.6, 4.6], ['turretR', -4.6, 4.6], ['turretB', 0, -6.4]]) {
    const a = Math.atan2(x, z), m = k.group(body, 0, 6.6, 0); m.rotation.y = a;
    k.add(m, new THREE.BoxGeometry(1.4, 0.9, 1.6), LAV, 0, -0.55, Math.hypot(x, z) - 0.3);
    const piv = k.group(body, x, 6.6, z);
    k.add(piv, new THREE.DodecahedronGeometry(0.62, 0), MAT.dark, 0, 0, 0, 0, 0, 0, 1, 0.8, 1);
    for (const s of [1, -1]) k.add(piv, new THREE.CylinderGeometry(0.08, 0.1, 1.3, 6), MAT.dark, s * 0.2, 0.05, 0.75, Math.PI / 2);
    k.add(piv, new THREE.BoxGeometry(0.34, 0.1, 0.06), view.coreMat, 0, 0.18, 0.55);
    piv.userData.base = a;
    view.turrets[name] = piv;
  }
  // landing legs (front, sides, back) and the thrusters underneath for the flight in
  for (let i = 0; i < 4; i++) {
    const g = k.group(body); g.rotation.y = i * Math.PI / 2;
    k.add(g, new THREE.BoxGeometry(1.8, 6.4, 0.9), MAT.dark, 0, 2.7, 8.1, 0.42);
    k.add(g, new THREE.BoxGeometry(1.4, 4.2, 0.12), LAV, 0, 2.9, 8.62, 0.42);
    k.add(g, new THREE.BoxGeometry(2.4, 0.5, 1.6), MAT.dark, 0, 0.25, 9.4);
  }
  for (const [x, z, s] of [[0, 0, 1.6], [4.6, 0, 1], [-4.6, 0, 1], [0, 4.6, 1], [0, -4.6, 1]]) {
    k.add(body, new THREE.ConeGeometry(0.9 * s, 1.8 * s, 6), view.coreMat, x, -0.85 * s, z, Math.PI);
    const f = k.add(body, new THREE.ConeGeometry(0.8 * s, 4.5 * s, 8), MAT.flame, x, -2.6 * s, z, Math.PI);
    view.flames.push({ mesh: f, base: 1 });
  }
  if (glowTex) {
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xa36bff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    halo.position.y = -2.5; halo.scale.setScalar(16);
    body.add(halo); view.halo = halo;
  }
  // the upper tower: two more sections, the missile pods, the top core under its petals, the crown, the spire
  const upper = view.upper = k.group(body);
  section(upper, 4.2, 3.2, 15, 6);
  section(upper, 3.0, 2.2, 21, 4.5);
  k.add(upper, new THREE.CylinderGeometry(1.7, 2.3, 0.7, 8), MAT.dark, 0, 25.85, 0, 0, Math.PI / 8, 0);
  for (let i = 0; i < 6; i++) {
    const g = k.group(upper, 0, 14.6, 0); g.rotation.y = i / 6 * Math.PI * 2 + Math.PI / 6;
    k.add(g, new THREE.BoxGeometry(1.2, 0.9, 1.1), MAT.dark, 0, 0, 4.7);
    for (const [x, z] of [[-0.28, 4.45], [0.28, 4.45], [-0.28, 4.95], [0.28, 4.95]]) k.add(g, new THREE.CylinderGeometry(0.15, 0.15, 0.12, 6), view.coreMat, x, 0.48, z);
  }
  view.topMat = MAT.glow.clone();
  view.topCore = k.add(upper, new THREE.OctahedronGeometry(1.25, 0), view.topMat, 0, 26.9, 0, 0, 0, 0, 1, 1.4, 1);
  for (let i = 0; i < 4; i++) {
    const pv = k.group(upper, Math.sin(i * Math.PI / 2 + Math.PI / 4) * 1.5, 25.9, Math.cos(i * Math.PI / 2 + Math.PI / 4) * 1.5);
    pv.rotation.y = i * Math.PI / 2 + Math.PI / 4;
    const hinge = k.group(pv);
    k.add(hinge, new THREE.BoxGeometry(1.7, 2.9, 0.3), LAV, 0, 1.45, 0);
    k.add(hinge, new THREE.BoxGeometry(0.12, 2.2, 0.06), view.coreMat, 0, 1.45, 0.17);
    hinge.rotation.x = -0.5;
    view.petals.push(hinge);
  }
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2, geo = new THREE.ConeGeometry(0.28, 3.6, 5);
    k.add(upper, geo, MAT.dark, Math.sin(a) * 2.3, 27.3, Math.cos(a) * 2.3, Math.cos(a) * 0.12, 0, -Math.sin(a) * 0.12);
  }
  k.add(upper, new THREE.ConeGeometry(0.5, 4.2, 6), MAT.dark, 0, 29.6, 0);
  view.zapGlow = MAT.glow.clone();
  k.add(upper, new THREE.OctahedronGeometry(0.42, 0), view.zapGlow, 0, 31.5, 0);
  view.zapTip = k.group(upper, 0, 31.7, 0);
  view.onWreck = () => { upper.visible = false; for (const b of Object.values(view.bays)) b.shield.visible = false; };
  return mergeStatic(view, [...Object.values(view.panels), ...Object.values(view.bays).map(b => b.g), ...view.petals, ...Object.values(view.turrets), upper]);
}

export const BUILD = { fink: makeFink, fly: makeFly, swatter: makeSwatter, scatter: makeScatter, roach: makeRoach, stormer: makeStormer, citadel: makeCitadel };

// a white flash on every armour piece for a moment after a hit
export function setFlash(view, on) {
  if (view.flashOn === on) return;
  view.flashOn = on;
  for (const m of view.meshes) m.material = on ? MAT.flash : (view.wrecked ? MAT.wreck : m.userData.mat);
}
// a dead robot: charred, no lights
export function toWreck(view) {
  view.wrecked = true;
  for (const m of view.meshes) m.material = MAT.wreck;
  for (const f of view.flames) f.mesh.visible = false;
  view.root.traverse(o => { if (o.isSprite || o.isLineSegments) o.visible = false; });
  if (view.scanMesh) view.scanMesh.visible = false;
}
