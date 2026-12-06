// Procedural device models at real size (Blender models replace these in Part 7).
// Every model sits on the ground at its origin and faces -Z (the camera's forward when placed).
// Rockets: the flying part is a child named 'body', built along +Z (nose +Z, nozzle -Z);
// the launch rail stays behind.
import * as THREE from 'three';

// the loaded Blender models (assets.js); without them everything stays procedural
let A = null;
export function useModels(assets) { A = assets; }

const M = {};
function mat(key, opts) { return M[key] || (M[key] = new THREE.MeshStandardMaterial(opts)); }
const MAT = {
  red: () => mat('red', { color: 0xb3261e, roughness: 0.75 }),
  blue: () => mat('blue', { color: 0x2c5bb5, roughness: 0.75 }),
  yellow: () => mat('yellow', { color: 0xe2b53a, roughness: 0.7 }),
  green: () => mat('green', { color: 0x2f8a4a, roughness: 0.7 }),
  purple: () => mat('purple', { color: 0x7a3aa8, roughness: 0.75 }),
  paper: () => mat('paper', { color: 0xe8dcc4, roughness: 0.9 }),
  card: () => mat('card', { color: 0x8c6a45, roughness: 0.95 }),
  black: () => mat('black', { color: 0x1a1a1a, roughness: 0.6 }),
  olive: () => mat('olive', { color: 0x4a5130, roughness: 0.6, metalness: 0.25 }),
  oliveDark: () => mat('oliveDark', { color: 0x33381f, roughness: 0.55, metalness: 0.3 }),
  steel: () => mat('steel', { color: 0x9aa0a4, roughness: 0.35, metalness: 0.85 }),
  dark: () => mat('dark', { color: 0x2c2e30, roughness: 0.45, metalness: 0.6 }),
  white: () => mat('white', { color: 0xe9e9e4, roughness: 0.4, metalness: 0.1 }),
  putty: () => mat('putty', { color: 0xd8d0b4, roughness: 0.85 }),
  wood: () => mat('wood', { color: 0x8a6438, roughness: 0.85 }),
  bag: () => mat('bag', { color: 0xd9d3c3, roughness: 0.95 }),
  tape: () => mat('tape', { color: 0x262626, roughness: 0.5 }),
  rubber: () => mat('rubber', { color: 0x151515, roughness: 0.9 }),
  band: () => mat('band', { color: 0xd8b23a, roughness: 0.5, metalness: 0.2 }),
  wire: () => mat('wire', { color: 0xc23a2a, roughness: 0.5 }),
};

function cyl(r, h, m, seg = 16, r2 = r) { const o = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, h, seg), m); o.castShadow = o.receiveShadow = true; return o; }
function box(x, y, z, m) { const o = new THREE.Mesh(new THREE.BoxGeometry(x, y, z), m); o.castShadow = o.receiveShadow = true; return o; }
function sph(r, m, seg = 20) { const o = new THREE.Mesh(new THREE.SphereGeometry(r, seg, seg * 0.75), m); o.castShadow = o.receiveShadow = true; return o; }
function cone(r, h, m, seg = 16) { const o = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), m); o.castShadow = o.receiveShadow = true; return o; }
function at(o, x, y, z) { o.position.set(x, y, z); return o; }
function rotX(o, a) { o.rotation.x = a; return o; }
function rotZ(o, a) { o.rotation.z = a; return o; }

// A bomb body lying along Z: ogive nose, cylinder, tapered tail, four fins.
function bombBody(len, r, m, nose = 0.32, tail = 0.22) {
  const g = new THREE.Group();
  const nl = len * nose, tl = len * tail, bl = len - nl - tl;
  const pts = [];
  for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push(new THREE.Vector2(r * Math.sin(t * Math.PI / 2) ** 0.7, -nl + nl * t)); }
  const noseG = new THREE.LatheGeometry(pts.reverse().map(p => new THREE.Vector2(p.x, -p.y)), 18);
  const nm = new THREE.Mesh(noseG, m); nm.castShadow = true;
  nm.rotation.x = Math.PI / 2; nm.position.z = bl / 2;
  const body = rotX(cyl(r, bl, m, 18), Math.PI / 2);
  const tailM = rotX(cyl(r, tl, m, 18, r * 0.55), -Math.PI / 2); tailM.position.z = -bl / 2 - tl / 2;
  g.add(nm, body, tailM);
  const band1 = rotX(cyl(r * 1.01, len * 0.03, MAT.band(), 18), Math.PI / 2); band1.position.z = bl / 2 - len * 0.04;
  g.add(band1);
  for (let k = 0; k < 4; k++) {
    const f = box(0.02 * len / 2 + 0.01, r * 1.5, tl * 0.9, m);
    f.position.set(0, 0, -bl / 2 - tl * 0.55);
    const pivot = new THREE.Group(); pivot.rotation.z = k * Math.PI / 2 + Math.PI / 4;
    f.position.y = r * 0.95;
    pivot.add(f); pivot.position.z = 0; g.add(pivot);
  }
  return g;
}

// Rocket body along +Z: nozzle at -len/2, nose at +len/2.
function rocketBody(len, r, m, accent) {
  const g = new THREE.Group();
  const nl = Math.min(len * 0.22, r * 6), bl = len - nl;
  const tube = rotX(cyl(r, bl, m, 16), Math.PI / 2); tube.position.z = -len / 2 + bl / 2;
  const nose = rotX(cone(r, nl, accent || m, 16), Math.PI / 2); nose.position.z = len / 2 - nl / 2;
  const nozzle = rotX(cyl(r * 0.55, len * 0.04, MAT.dark(), 12, r * 0.8), Math.PI / 2); nozzle.position.z = -len / 2 - len * 0.015;
  g.add(tube, nose, nozzle);
  const fl = Math.max(len * 0.14, r * 3);
  for (let k = 0; k < 4; k++) {
    const pivot = new THREE.Group(); pivot.rotation.z = k * Math.PI / 2;
    const f = box(Math.max(r * 0.12, 0.003), r * 2.2, fl, accent || m);
    f.position.set(0, r * 1.6, -len / 2 + fl / 2);
    pivot.add(f); g.add(pivot);
  }
  if (accent) { const b = rotX(cyl(r * 1.01, len * 0.04, accent, 16), Math.PI / 2); b.position.z = len * 0.1; g.add(b); }
  return g;
}

// ---------- the catalogue ----------
export function buildModel(item) {
  const g = new THREE.Group();
  let radius = 0.3, height = 0.3;
  const id = item.id;
  const add = (...o) => o.forEach(x => g.add(x));
  switch (id) {
    case 'fountain': {
      add(at(cyl(0.045, 0.2, MAT.red()), 0, 0.1, 0), at(cone(0.045, 0.06, MAT.yellow()), 0, 0.23, 0), at(cyl(0.05, 0.015, MAT.card()), 0, 0.0075, 0));
      radius = 0.12; height = 0.26; break;
    }
    case 'bottle': {
      const glass = new THREE.MeshStandardMaterial({ color: 0x2f6b3a, roughness: 0.1, metalness: 0, transparent: true, opacity: 0.75 });
      add(at(cyl(0.04, 0.2, glass), 0, 0.1, 0), at(cyl(0.015, 0.06, glass, 12, 0.012), 0, 0.23, 0));
      add(at(cyl(0.002, 0.45, MAT.wood(), 6), 0, 0.3, 0), at(cyl(0.008, 0.07, MAT.red(), 10), 0.01, 0.48, 0));
      radius = 0.12; height = 0.55; break;
    }
    case 'shell3': case 'shell6': {
      const r = id === 'shell3' ? 0.045 : 0.085, h = id === 'shell3' ? 0.45 : 0.85;
      add(at(box(r * 5, 0.04, r * 5, MAT.wood()), 0, 0.02, 0), at(cyl(r, h, MAT.black(), 18), 0, 0.04 + h / 2, 0), at(cyl(r * 0.85, 0.005, MAT.dark(), 18), 0, 0.04 + h, 0));
      add(at(cyl(0.003, 0.25, MAT.wire(), 5), r * 0.7, 0.04 + h + 0.08, 0));
      radius = r * 4; height = h + 0.1; break;
    }
    case 'crackle': {
      add(at(box(0.32, 0.26, 0.3, MAT.purple()), 0, 0.13, 0), at(box(0.322, 0.04, 0.302, MAT.yellow()), 0, 0.2, 0));
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) add(at(cyl(0.028, 0.004, MAT.black(), 10), -0.11 + i * 0.075, 0.262, -0.09 + j * 0.09));
      radius = 0.25; height = 0.27; break;
    }
    case 'm80': {
      add(rotZ(at(cyl(0.014, 0.04, MAT.red(), 12), 0, 0.014, 0), Math.PI / 2), rotZ(at(cyl(0.002, 0.05, MAT.green(), 5), 0, 0.02, 0.0), 0.4));
      radius = 0.05; height = 0.03; break;
    }
    case 'dynamite': {
      for (let i = 0; i < 3; i++) add(rotX(at(cyl(0.016, 0.2, MAT.wire(), 12), -0.034 + i * 0.034, 0.017 + (i === 1 ? 0.025 : 0), 0), Math.PI / 2));
      add(at(box(0.11, 0.07, 0.03, MAT.tape()), 0, 0.03, 0.05), at(box(0.11, 0.07, 0.03, MAT.tape()), 0, 0.03, -0.05));
      add(rotZ(at(cyl(0.003, 0.4, MAT.yellow(), 5), 0.08, 0.02, 0.1), 1.4));
      radius = 0.15; height = 0.07; break;
    }
    case 'c4': {
      add(at(box(0.28, 0.05, 0.08, MAT.olive()), 0, 0.025, 0), at(box(0.12, 0.051, 0.081, MAT.putty()), 0.06, 0.025, 0));
      add(at(cyl(0.004, 0.06, MAT.steel(), 8), -0.05, 0.08, 0), rotZ(at(cyl(0.002, 0.5, MAT.wire(), 5), -0.2, 0.06, 0), 1.2));
      radius = 0.2; height = 0.08; break;
    }
    case 'charge10': {
      add(at(box(0.5, 0.32, 0.36, MAT.wood()), 0, 0.16, 0), at(box(0.52, 0.04, 0.37, MAT.oliveDark()), 0, 0.3, 0));
      add(at(box(0.18, 0.08, 0.01, MAT.band()), 0, 0.16, 0.181));
      radius = 0.35; height = 0.34; break;
    }
    case 'barrel': {
      add(at(cyl(0.29, 0.88, MAT.red(), 24), 0, 0.44, 0));
      for (const y of [0.29, 0.59]) add(at(cyl(0.3, 0.025, MAT.dark(), 24), 0, y, 0));
      add(at(cyl(0.03, 0.02, MAT.dark(), 10), 0.15, 0.89, 0));
      radius = 0.4; height = 0.9; break;
    }
    case 'bomb500': case 'bomb2000': case 'moab': {
      const L = id === 'bomb500' ? 2.2 : id === 'bomb2000' ? 3.8 : 9.1;
      const R = id === 'bomb500' ? 0.137 : id === 'bomb2000' ? 0.23 : 0.53;
      const b = bombBody(L, R, id === 'moab' ? MAT.oliveDark() : MAT.olive());
      b.position.y = R + 0.12 * (L / 2.2);
      add(b);
      for (const z of [-L * 0.2, L * 0.2]) add(at(box(R * 2.4, R * 0.9 + 0.12 * (L / 2.2), 0.12 * (L / 2.2), MAT.wood()), 0, (R * 0.9 + 0.12 * (L / 2.2)) / 2, z));
      radius = L * 0.55; height = R * 2 + 0.12 * (L / 2.2); break;
    }
    case 'tanker': {
      const tank = rotX(cyl(1.2, 11, MAT.steel(), 28), Math.PI / 2); tank.position.y = 2.25;
      add(tank, at(sph(1.2, MAT.steel()), 0, 2.25, 5.5), at(sph(1.2, MAT.steel()), 0, 2.25, -5.5));
      add(at(box(1.6, 0.25, 12, MAT.dark()), 0, 1.0, 0));
      for (const z of [-3.6, -4.9]) for (const x of [-1.05, 1.05]) add(rotZ(at(cyl(0.5, 0.35, MAT.rubber(), 18), x, 0.5, z), Math.PI / 2));
      add(at(box(0.2, 1.0, 0.2, MAT.dark()), 0.6, 0.5, 4.6), at(box(0.2, 1.0, 0.2, MAT.dark()), -0.6, 0.5, 4.6));
      add(at(box(2.42, 0.08, 0.6, MAT.red()), 0, 2.3, 0));
      radius = 6.5; height = 3.5; break;
    }
    case 'anfo': {
      // a hemispherical stack of ANFO bag pallets, about 9 m across (Minor Scale's 4,800 t was bigger:
      // shown smaller here so it still fits on the range readably)
      const bagG = new THREE.BoxGeometry(1.2, 0.9, 1.2);
      const pos = [];
      const R = 9;
      for (let y = 0; y < R; y += 0.9) {
        const rr = Math.sqrt(Math.max(0, R * R - y * y));
        for (let x = -rr; x <= rr; x += 1.25) for (let z = -rr; z <= rr; z += 1.25) if (x * x + z * z <= rr * rr) pos.push([x, y + 0.45, z]);
      }
      const inst = new THREE.InstancedMesh(bagG, MAT.bag(), pos.length);
      const m4 = new THREE.Matrix4();
      pos.forEach((p, i) => { m4.makeRotationY((i % 7) * 0.05); m4.setPosition(p[0], p[1], p[2]); inst.setMatrixAt(i, m4); });
      inst.castShadow = inst.receiveShadow = true;
      add(inst);
      radius = R + 1; height = R; break;
    }
    case 'n20t': {
      const b = rotX(cyl(0.14, 0.78, MAT.olive(), 16), Math.PI / 2); b.position.y = 0.55;
      add(b, at(sph(0.14, MAT.olive()), 0, 0.55, 0.39));
      for (let k = 0; k < 3; k++) { const a = k * 2.094; add(rotZ(at(cyl(0.015, 0.6, MAT.dark(), 6), Math.cos(a) * 0.2, 0.3, Math.sin(a) * 0.2), Math.cos(a) * 0.35)); }
      radius = 0.6; height = 0.7; break;
    }
    case 'n1kt': case 'n15kt': {
      const L = id === 'n1kt' ? 1.4 : 3.0, R = id === 'n1kt' ? 0.22 : 0.36;
      const b = bombBody(L, R, MAT.dark(), 0.18, 0.25); b.position.y = R + 0.25;
      add(b);
      for (const z of [-L * 0.25, L * 0.25]) add(at(box(R * 2.6, R + 0.25, 0.2, MAT.wood()), 0, (R + 0.25) / 2, z));
      radius = L * 0.6; height = R * 2 + 0.25; break;
    }
    case 'n21kt': {
      // an implosion sphere with its detonator cables, on a low steel table
      add(at(box(2.2, 0.08, 2.2, MAT.steel()), 0, 0.9, 0));
      for (const x of [-0.95, 0.95]) for (const z of [-0.95, 0.95]) add(at(cyl(0.05, 0.9, MAT.steel(), 8), x, 0.45, z));
      const s = sph(0.76, MAT.dark(), 28); s.position.y = 1.7; add(s);
      for (let k = 0; k < 32; k++) {
        const th = Math.acos(1 - 2 * (k + 0.5) / 32), ph = k * 2.39996;
        const p = new THREE.Vector3(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph));
        const plug = box(0.09, 0.05, 0.09, MAT.steel());
        plug.position.copy(p).multiplyScalar(0.78); plug.position.y += 1.7;
        plug.lookAt(new THREE.Vector3(0, 1.7, 0));
        add(plug);
      }
      for (let k = 0; k < 10; k++) {
        const a = k * 0.63;
        const c = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(Math.cos(a) * 0.6, 1.8 + Math.sin(k) * 0.3, Math.sin(a) * 0.6),
          new THREE.Vector3(Math.cos(a) * 1.2, 1.2, Math.sin(a) * 1.2),
          new THREE.Vector3(Math.cos(a) * 1.0, 0.95, Math.sin(a) * 1.0)), 12, 0.012, 5), MAT.black());
        add(c);
      }
      radius = 1.4; height = 2.5; break;
    }
    case 'n1mt': {
      const rv = rotX(cyl(0.05, 1.7, MAT.dark(), 20, 0.3), 0);
      rv.position.y = 0.85 + 0.35;
      add(rv, at(cyl(0.45, 0.35, MAT.steel(), 16), 0, 0.175, 0));
      radius = 0.6; height = 2.05; break;
    }
    case 'n15mt': case 'n50mt': {
      // the Tsar Bomba has its Blender model (on its cradle, nose toward -z)
      if (id === 'n50mt' && A?.has('tsar')) { add(A.clone('tsar')); radius = 4.8; height = 2.75; break; }
      const L = id === 'n15mt' ? 5.5 : 8.0, R = id === 'n15mt' ? 0.8 : 1.05;
      const b = bombBody(L, R, id === 'n50mt' ? MAT.white() : MAT.olive(), 0.2, 0.25); b.position.y = R + 0.6;
      add(b);
      for (const z of [-L * 0.25, L * 0.25]) add(at(box(R * 2.4, R + 0.6, 0.5, MAT.oliveDark()), 0, (R + 0.6) / 2, z));
      radius = L * 0.6; height = R * 2 + 0.6; break;
    }
    default: {
      if (item.kind === 'rocket') return buildRocket(item);
      add(at(box(0.3, 0.3, 0.3, MAT.olive()), 0, 0.15, 0));
    }
  }
  g.userData = { radius, height };
  return g;
}

function buildRocket(item) {
  const s = item.rocket;
  const g = new THREE.Group();
  const isMissile = s.len > 8;
  const body = rocketBody(s.len, s.r, isMissile ? (item.payload.kind === 'nuclear' ? MAT.white() : MAT.olive()) : s.len < 1 ? MAT.red() : MAT.olive(),
    isMissile ? MAT.black() : s.len < 2 ? MAT.yellow() : MAT.oliveDark());
  body.name = 'body';
  g.add(body);
  // launch rail / erector: a beam under the rocket with two legs (scaled to the rocket)
  const rail = new THREE.Group();
  const L = s.len * 1.1;
  const beam = box(s.r * 1.2 + 0.01, s.r * 0.8 + 0.01, L, MAT.dark());
  beam.position.y = -s.r * 1.4;
  rail.add(beam);
  rail.name = 'rail';
  g.add(rail);
  const legs = new THREE.Group();
  legs.name = 'legs';
  g.add(legs);
  g.userData = { radius: Math.max(s.len * 0.6, 0.3), height: s.len * 0.5, rocket: true, legs, rail, body };
  return g;
}

// Pose a rocket model for a launch direction: body and rail tilt, the legs hold the rail's upper end.
export function poseRocket(model, item, elevDeg) {
  const s = item.rocket;
  const e = THREE.MathUtils.degToRad(elevDeg);
  const { body, rail, legs } = model.userData;
  const base = s.len * 0.15 + 0.05;           // rail's lower end height
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -e); // +Z forward tilts up (model faces -Z: flip below)
  // model forward is -Z, so the rocket points to -Z rotated up by e
  const dir = new THREE.Vector3(0, Math.sin(e), -Math.cos(e));
  const mid = dir.clone().multiplyScalar(s.len * 0.5).add(new THREE.Vector3(0, base, 0));
  body.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
  body.position.copy(mid);
  rail.quaternion.copy(body.quaternion);
  rail.position.copy(mid);
  legs.children.forEach(c => c.geometry.dispose());
  legs.clear();
  const top = dir.clone().multiplyScalar(s.len * 0.85).add(new THREE.Vector3(0, base, 0));
  const legM = MAT.dark();
  for (const side of [-1, 1]) {
    const foot = new THREE.Vector3(side * Math.max(s.len * 0.18, 0.08), 0, top.z + 0.001);
    const len = foot.distanceTo(top);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(s.r * 0.25 + 0.004, s.r * 0.25 + 0.004, len, 6), legM);
    leg.position.copy(foot).add(top).multiplyScalar(0.5);
    leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), top.clone().sub(foot).normalize());
    leg.castShadow = true;
    legs.add(leg);
  }
  const back = new THREE.Mesh(new THREE.CylinderGeometry(s.r * 0.25 + 0.004, s.r * 0.25 + 0.004, base + 0.01, 6), legM);
  back.position.set(0, base / 2, 0);
  legs.add(back);
  void q;
  model.userData.height = top.y + s.r * 2;
}

// A see-through copy for the placement preview.
const ghostMat = new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.38, depthWrite: false });
export function ghostOf(model) {
  model.traverse(o => { if (o.isMesh) { o.material = ghostMat; o.castShadow = false; o.receiveShadow = false; } });
  return model;
}
