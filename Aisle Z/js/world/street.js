// Builds the street from gen/street.js (design 31): ground, the shop from outside, houses, fence, lamps, trees, cars, the bus
// stop. Everything solid is one mesh of coloured blocks, everything that shines another one, so the whole street is about
// a dozen draw calls. Returns the same things as buildShop, plus lamps [{x, y, z, color}] for env.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SIZE, SHOP } from '../gen/street.js';
import { t } from '../core/i18n.js';
import { solid } from '../game/hands.js';
import { Board, fit, HEAD, MONO } from './counter.js';

const OUT = 50;                                              // the ground goes on this far behind the edge of the map
const noise = (() => { let a = 77; return () => { a = (Math.imul(a, 1103515245) + 12345) & 0x7fffffff; return a / 0x7fffffff; }; })();

// ---------- ground ----------
const TEX = {};
function groundTex(kind) {
  if (TEX[kind]) return TEX[kind];
  const s = 512, cv = document.createElement('canvas'); cv.width = cv.height = s;
  const c = cv.getContext('2d'), dots = (n, cols, a, b) => { for (let i = 0; i < n; i++) { c.fillStyle = cols[i % cols.length]; const w = a + noise() * b; c.fillRect(noise() * s, noise() * s, w, w); } };
  if (kind === 'g') {
    c.fillStyle = '#4c5c38'; c.fillRect(0, 0, s, s);
    for (let i = 0; i < 9000; i++) { c.strokeStyle = ['#3d4c2c', '#5f7244', '#6d7d4b', '#47562f', '#7a7a4c'][i % 5]; c.globalAlpha = 0.55; c.lineWidth = 1.2; const x = noise() * s, y = noise() * s; c.beginPath(); c.moveTo(x, y); c.lineTo(x + noise() * 5 - 2.5, y - 3 - noise() * 7); c.stroke(); }
    c.globalAlpha = 1;
  } else if (kind === 'p') {
    c.fillStyle = '#8d8a83'; c.fillRect(0, 0, s, s); dots(3500, ['rgba(255,255,255,0.07)', 'rgba(0,0,0,0.09)'], 1, 4);
    c.strokeStyle = '#6d6a64'; c.lineWidth = 4; for (let i = 0; i <= 4; i++) { c.beginPath(); c.moveTo(i * s / 4, 0); c.lineTo(i * s / 4, s); c.moveTo(0, i * s / 4); c.lineTo(s, i * s / 4); c.stroke(); }
  } else {
    c.fillStyle = kind === 'k' ? '#55565a' : '#46484c'; c.fillRect(0, 0, s, s); dots(9000, ['rgba(255,255,255,0.08)', 'rgba(0,0,0,0.14)', 'rgba(150,150,140,0.12)'], 1, 3);
    c.strokeStyle = 'rgba(20,20,20,0.35)'; c.lineWidth = 2; for (let i = 0; i < 4; i++) { c.beginPath(); let x = noise() * s, y = noise() * s; c.moveTo(x, y); for (let k = 0; k < 9; k++) { x += noise() * 60 - 30; y += noise() * 60 - 30; c.lineTo(x, y); } c.stroke(); }
  }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 8;
  return (TEX[kind] = tex);
}
// one flat piece per run of the same surface in a row; the first and last rows and columns go on outwards
function ground(L, M, root) {
  const by = { g: [], r: [], k: [], p: [] };
  for (let z = 0; z < SIZE; z++) for (let x = 0; x < SIZE;) {
    const s = L.surf[z * SIZE + x]; let e = x + 1;
    while (e < SIZE && L.surf[z * SIZE + e] === s) e++;
    const x0 = x ? x : -OUT, x1 = e < SIZE ? e : SIZE + OUT, z0 = z ? z : -OUT, z1 = z < SIZE - 1 ? z + 1 : SIZE + OUT;
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0); g.rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
    const p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < 4; i++) uv.setXY(i, p.getX(i) / 3, p.getZ(i) / 3);
    by[s].push(g); x = e;
  }
  for (const [s, list] of Object.entries(by)) { const m = new THREE.Mesh(mergeGeometries(list), M['ground_' + s]); m.receiveShadow = true; root.add(m); for (const g of list) g.dispose(); }
}

// plain boxes in one geometry, much lighter than solid(): [w, h, d, x, y, z, colour, turn]
function plain(list) {
  const C = new THREE.Color(), out = list.map(([w, h, d, x, y, z, col, ry = 0]) => {
    const g = new THREE.BoxGeometry(w, h, d); if (ry) g.rotateY(ry); g.translate(x, y, z); g.deleteAttribute('uv');
    C.set(col); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([C.r, C.g, C.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g.toNonIndexed();
  });
  const g = mergeGeometries(out); for (const x of out) x.dispose(); return g;
}
const tint = (hex, k) => new THREE.Color(hex).multiplyScalar(k).getHex();

export function buildStreet(L) {
  const root = new THREE.Group(); root.name = 'street';
  const std = o => new THREE.MeshStandardMaterial(o);
  const M = {
    ground_g: std({ map: groundTex('g'), roughness: 1 }), ground_r: std({ map: groundTex('r'), roughness: 0.9 }), ground_k: std({ map: groundTex('k'), roughness: 0.9 }), ground_p: std({ map: groundTex('p'), roughness: 0.95 }),
    paint: std({ vertexColors: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }),
    blocks: std({ vertexColors: true, roughness: 0.85 }), shine: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    glass: std({ color: 0x9fb8c4, roughness: 0.1, transparent: true, opacity: 0.28, depthWrite: false }),
  };
  const box = [], cut = [], shine = [], paint = [], glass = [], lamps = [], boards = [];
  ground(L, M, root);
  // paint on the road and the car park
  const line = (x0, z0, x1, z1, c = 0xd9d6cc) => paint.push([x1 - x0, 0.004, z1 - z0, (x0 + x1) / 2, 0.004, (z0 + z1) / 2, c]);
  for (let x = -40; x < 160; x += 5) if (x < 98 || x > 107) line(x, 43.93, x + 2.4, 44.07);
  for (let z = 52; z < 165; z += 5) line(102.93, z, 103.07, z + 2.4);
  for (let x = 74.5; x < 98; x += 2.75) line(x - 0.05, 28.4, x + 0.05, 33.6);
  for (let x = 56.5; x < 64; x += 1) line(x, 40.4, x + 0.5, 47.6);                                    // the crossing in front of the shop
  // kerbs
  for (const z of [39.94, 48.06]) for (const [a, b] of z < 44 ? [[-OUT, SIZE + OUT]] : [[-OUT, 100], [106, SIZE + OUT]]) box.push([b - a, 0.05, 0.14, (a + b) / 2, 0.02, z, 0xa5a199]);

  // the shop: the same one you have just left, from outside
  const S = SHOP, cx = (S.x0 + S.x1) / 2, w = S.x1 - S.x0, d = S.z1 - S.z0, f = S.z1;
  box.push([w, S.h, d, cx, S.h / 2, (S.z0 + S.z1) / 2, 0xb9b2a2], [w + 0.4, 0.28, d + 0.4, cx, S.h + 0.1, (S.z0 + S.z1) / 2, 0x3d4246], [w + 0.02, 0.5, d + 0.02, cx, 0.25, (S.z0 + S.z1) / 2, 0x5b574f]);
  for (const [a, b] of [[51, 53.8], [54.2, 57], [63, 65.8], [66.2, 69]]) {
    shine.push([b - a, 1.7, 0.03, (a + b) / 2, 1.75, f + 0.02, 0xb98d4e]); box.push([b - a + 0.16, 0.1, 0.1, (a + b) / 2, 0.86, f + 0.05, 0x2b2f33], [b - a + 0.16, 0.1, 0.1, (a + b) / 2, 2.64, f + 0.05, 0x2b2f33]);
    for (const x of [a, (a + b) / 2, b]) box.push([0.09, 1.8, 0.08, x, 1.75, f + 0.05, 0x2b2f33]);
    for (let k = 0; k < 7; k++) shine.push([0.16 + noise() * 0.14, 0.24 + noise() * 0.4, 0.01, a + 0.3 + k * (b - a - 0.6) / 6, 1.15 + (k % 2) * 0.55, f + 0.04, [0x7d3f22, 0x5c4a20, 0x40512e, 0x6b2420][k % 4]]);        // shapes of things behind the glass
  }
  box.push([2.3, 2.5, 0.12, cx, 1.25, f + 0.03, 0x2b2f33]); shine.push([1.94, 2.2, 0.03, cx, 1.16, f + 0.1, 0x5a4a30]);
  for (let k = 0; k < 4; k++) box.push([2.1, 0.09, 0.04, cx, 0.45 + k * 0.5, f + 0.13, 0x8f979c]);          // the shutter is half down
  for (let k = 0; k < 13; k++) cut.push([w / 13 - 0.02, 0.06, 1.35, S.x0 + (k + 0.5) * w / 13, 2.98, f + 0.62, k % 2 ? 0xf0ece2 : 0xb3241f, { rx: 0.3, b: 0.01 }]);
  const sign = new Board(6.4, 1.05, 1024), sm = sign.mesh(); boards.push(sign);
  sign.paint('s', (c, W, H) => { c.fillStyle = '#1b221d'; c.fillRect(0, 0, W, H); c.textAlign = 'center'; fit(c, 'AISLE Z', W / 2, H * 0.4, W - 60, 112, 600, HEAD, '#FFD21F'); fit(c, t('game.sub').toUpperCase(), W / 2, H * 0.84, W - 80, 30, 500, MONO, '#cfd8cf'); });
  sm.position.set(cx, 3.78, f + 0.13); root.add(sm); box.push([6.6, 1.2, 0.12, cx, 3.78, f + 0.06, 0x11160f]);
  lamps.push({ x: cx, y: 3.2, z: f + 2.2, color: 0xffd9a0, near: true });
  for (const x of [52.4, 67.6]) cut.push([0.62, 0.75, 0.62, x, 0.38, f + 0.75, 0x3b4045, { b: 0.06 }], [0.66, 0.08, 0.66, x, 0.78, f + 0.75, 0x24272b, { b: 0.02 }]);      // the litter bins

  const roofs = [];
  for (const p of L.props) {
    if (p.kind === 'house') {
      const x = (p.x0 + p.x1) / 2, z = (p.z0 + p.z1) / 2, W = p.x1 - p.x0, D = p.z1 - p.z0, front = p.z0;
      box.push([W, p.h, D, x, p.h / 2, z, p.wall], [W + 0.04, 0.45, D + 0.04, x, 0.22, z, 0x4b4740]);
      const g = new THREE.CylinderGeometry(0.001, 1, 1, 4, 1); g.rotateY(Math.PI / 4); g.scale((W / 2 + 0.5) * Math.SQRT2, 2.4, (D / 2 + 0.5) * Math.SQRT2); g.translate(x, p.h + 1.2, z); g.deleteAttribute('uv');
      const n = g.attributes.position.count, C = new THREE.Color(p.roof), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([C.r, C.g, C.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3));
      const flat = g.toNonIndexed(); flat.computeVertexNormals(); roofs.push(flat); g.dispose();
      cut.push([0.6, 1.3, 0.6, x + W * 0.22, p.h + 1.9, z + 0.6, 0x5c3a30, { b: 0.03 }]);
      const win = (wx, wz, side, on) => {                     // side: 0 front, 1 back, 2 left, 3 right
        const v = side > 1, o = side === 0 || side === 2 ? -1 : 1, at = (u, y, t, du, h2, dt, col, list) => list.push(v ? [dt, h2, du, wx + o * t, y, wz + u, col] : [du, h2, dt, wx + u, y, wz + o * t, col]);
        at(0, 1.75, 0.03, 1.36, 1.26, 0.06, 0xd8d2c4, box); at(0, 1.75, 0.065, 1.2, 1.1, 0.02, on ? 0xd09a4c : 0x18222c, on ? shine : box); at(0, 1.75, 0.08, 0.05, 1.1, 0.02, 0xd8d2c4, box); at(0, 1.8, 0.08, 1.2, 0.05, 0.02, 0xd8d2c4, box); at(0, 1.08, 0.1, 1.46, 0.07, 0.2, 0xb0aa9c, box);
      };
      const wins = [p.x0 + 2, p.x1 - 2].filter(q => Math.abs(q - p.door) > 1.2); wins.forEach((q, k) => win(q, p.z0, 0, p.lit.includes(k)));
      win(p.x0 + 3, p.z1, 1, false); win(p.x1 - 3, p.z1, 1, false); win(p.x0, z, 2, false); win(p.x1, z, 3, p.lit.includes(1));
      cut.push([1.0, 2.1, 0.08, p.door, 1.05, front - 0.04, 0x4a3324, { b: 0.02 }], [0.07, 0.07, 0.1, p.door + 0.36, 1.05, front - 0.1, 0xb9c0c6, { b: 0.02 }], [1.7, 0.09, 1.1, p.door, 2.45, front - 0.5, p.roof, { b: 0.02, rx: -0.12 }]);
    } else if (p.kind === 'fence') {
      for (let x = p.x0 + 0.1; x < p.x1; x += 0.24) box.push([0.15, 1.22 + noise() * 0.07, 0.022, x, 0.64, p.z - 0.03, tint(0x8c7a5e, 0.85 + noise() * 0.3)]);
      for (const y of [0.35, 1.0]) box.push([p.x1 - p.x0, 0.08, 0.045, (p.x0 + p.x1) / 2, y, p.z + 0.01, 0x6b5a44]);
      for (let x = p.x0; x <= p.x1 + 0.01; x += (p.x1 - p.x0) / Math.max(1, Math.round((p.x1 - p.x0) / 2.6))) box.push([0.1, 1.35, 0.1, x, 0.675, p.z, 0x57483a]);
    } else if (p.kind === 'lamp') {
      const s = p.z < 44 ? 1 : -1;                            // the arm reaches over the road
      cut.push([0.13, 5, 0.13, p.x, 2.5, p.z, 0x3b4045, { b: 0.03 }], [0.24, 0.5, 0.24, p.x, 0.25, p.z, 0x2b2f33, { b: 0.05 }], [0.09, 0.09, 1.5, p.x, 4.95, p.z + s * 0.7, 0x3b4045, { b: 0.02 }], [0.26, 0.12, 0.62, p.x, 4.92, p.z + s * 1.45, 0x2b2f33, { b: 0.03 }]);
      shine.push([0.2, 0.03, 0.5, p.x, 4.85, p.z + s * 1.45, 0xffd79a]); lamps.push({ x: p.x, y: 4.6, z: p.z + s * 1.45, color: 0xffc987 });
    } else if (p.kind === 'tree') tree(cut, p.x, p.z, p.n);
    else if (p.kind === 'hedge') { for (let x = p.x0 + 0.5; x < p.x1; x += 1) cut.push([1.1, 1.05 + noise() * 0.15, 0.8, x, 0.55, p.z, tint(0x3c4f2c, 0.85 + noise() * 0.35), { b: 0.16 }]); }
    else if (p.kind === 'dumpster') {
      const x = (p.x0 + p.x1) / 2, z = (p.z0 + p.z1) / 2, W = p.x1 - p.x0, D = p.z1 - p.z0;
      cut.push([W, 1.05, D, x, 0.68, z, 0x2f5a3c, { b: 0.05 }], [W + 0.08, 0.1, D + 0.08, x, 1.24, z, 0x24332a, { b: 0.03 }], [W * 0.49, 0.06, D, x - W * 0.25, 1.33, z, 0x2b2f33, { b: 0.02 }], [W * 0.49, 0.06, D, x + W * 0.25, 1.33, z, 0x2b2f33, { b: 0.02 }]);
      for (const a of [-1, 1]) for (const b of [-1, 1]) cut.push([0.16, 0.16, 0.1, x + a * W * 0.4, 0.08, z + b * D * 0.38, 0x1c1e20, { b: 0.05 }]);
      for (let k = -2; k <= 2; k++) cut.push([0.06, 0.8, 0.04, x + k * W * 0.2, 0.68, z + D / 2 + 0.01, 0x274b32, { b: 0.01 }]);
    } else if (p.kind === 'shed') {
      const x = (p.x0 + p.x1) / 2, z = (p.z0 + p.z1) / 2, W = p.x1 - p.x0, D = p.z1 - p.z0;
      for (let k = 0; k < 13; k++) for (const s of [0, 1]) { box.push([W / 13 - 0.02, 2.3, 0.05, p.x0 + (k + 0.5) * W / 13, 1.15, s ? p.z1 : p.z0, tint(0x7a5f43, 0.85 + noise() * 0.3)], [0.05, 2.3, D / 13 - 0.02, s ? p.x1 : p.x0, 1.15, p.z0 + (k + 0.5) * D / 13, tint(0x7a5f43, 0.85 + noise() * 0.3)]); }
      box.push([W - 0.06, 2.2, D - 0.06, x, 1.1, z, 0x3a2c20]); cut.push([W + 0.5, 0.12, D + 0.5, x, 2.45, z, 0x3b4045, { rx: 0.1, b: 0.03 }], [1.1, 1.95, 0.06, x, 0.98, p.z1 + 0.05, 0x5c4630, { b: 0.02 }], [0.08, 0.12, 0.06, x + 0.42, 1.0, p.z1 + 0.1, 0xb9c0c6, { b: 0.02 }]);
    } else if (p.kind === 'bus') {
      const x = (p.x0 + p.x1) / 2, W = p.x1 - p.x0, D = p.z1 - p.z0;
      glass.push([W, 2.0, 0.04, x, 1.25, p.z0 + 0.06, 0xffffff], [0.04, 2.0, D, p.x0 + 0.05, 1.25, (p.z0 + p.z1) / 2, 0xffffff], [0.04, 2.0, D, p.x1 - 0.05, 1.25, (p.z0 + p.z1) / 2, 0xffffff]);
      for (const a of [p.x0 + 0.05, x, p.x1 - 0.05]) cut.push([0.08, 2.4, 0.08, a, 1.2, p.z0 + 0.06, 0x3b4045, { b: 0.02 }]);
      for (const a of [p.x0 + 0.05, p.x1 - 0.05]) cut.push([0.08, 2.4, 0.08, a, 1.2, p.z1 - 0.04, 0x3b4045, { b: 0.02 }]);
      cut.push([W + 0.3, 0.1, D + 0.5, x, 2.45, (p.z0 + p.z1) / 2 + 0.1, 0x2b2f33, { b: 0.03 }], [2.6, 0.06, 0.4, x, 0.45, p.z0 + 0.51, 0x7a5f43, { b: 0.02 }], [0.06, 0.42, 0.3, x - 1, 0.21, p.z0 + 0.51, 0x3b4045, { b: 0.01 }], [0.06, 0.42, 0.3, x + 1, 0.21, p.z0 + 0.51, 0x3b4045, { b: 0.01 }]);
      cut.push([0.08, 2.8, 0.08, p.px, 1.4, p.pz, 0x8f979c, { b: 0.02 }], [0.5, 0.5, 0.05, p.px, 2.6, p.pz, 0xffd21f, { b: 0.02 }], [0.34, 0.14, 0.06, p.px, 2.62, p.pz, 0x24272b, { b: 0.01 }]);
    } else if (p.kind === 'car') car(cut, shine, p);
  }
  // behind the edge: more trees in the dark, and at the ends of the roads the police barriers that close the street
  for (let k = 0; k < 84; k++) {
    const side = k % 4, u = -8 + (k >> 2) * 6.6 + noise() * 3, o = 4 + noise() * 12, x = side === 0 ? -o : side === 1 ? SIZE + o : u, z = side === 2 ? -o : side === 3 ? SIZE + o : u;
    if ((z > 36 && z < 52 && (x < 2 || x > SIZE - 2)) || (x > 97 && x < 109 && z > SIZE - 2)) continue;
    tree(cut, x, z, k + 5);
  }
  const barrier = (x, z, v) => { for (let k = 0; k < 4; k++) { const u = -3 + k * 2, X = v ? x + u : x, Z = v ? z : z + u; cut.push([v ? 1.85 : 0.5, 0.3, v ? 0.5 : 1.85, X, 0.15, Z, 0x8f8b84, { b: 0.05 }], [v ? 1.85 : 0.26, 0.6, v ? 0.26 : 1.85, X, 0.55, Z, k % 2 ? 0xd9d4c8 : 0xb3241f, { b: 0.05 }]); } };
  barrier(-0.1, 44, false); barrier(SIZE + 0.1, 44, false); barrier(103, SIZE + 0.1, true);

  const add = (geo, mat, shadow) => { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = shadow; m.matrixAutoUpdate = false; m.updateMatrix(); root.add(m); };
  const cutGeo = solid(cut);
  add(plain(box), M.blocks, true); add(cutGeo, M.blocks, true); for (const g of roofs) add(g, M.blocks, true);
  add(plain(shine), M.shine, false); add(plain(paint), M.paint, false); add(plain(glass), M.glass, false);
  root.children.find(m => m.material === M.paint).receiveShadow = true;
  const colliders = L.blocks.map(b => ({ x: (b.x0 + b.x1) / 2, y: b.h / 2, z: (b.z0 + b.z1) / 2, w: b.x1 - b.x0, h: b.h, d: b.z1 - b.z0 }));
  return { root, colliders, occluders: colliders, fridgeDoors: [], front: null, lights: [], signTex: { dispose: () => { for (const b of boards) b.dispose(); } }, mats: M, lamps };
}

function tree(cut, x, z, n) {
  const k = 0.85 + (n * 37 % 10) / 22, h = 3.1 * k, green = tint(0x43583a, 0.8 + (n * 53 % 10) / 22);
  cut.push([0.34 * k, h, 0.34 * k, x, h / 2, z, 0x4a3a2b, { b: 0.07 }]);
  if (n % 3 === 0) { for (let i = 0; i < 4; i++) cut.push([(2.7 - i * 0.62) * k, 0.95 * k, (2.7 - i * 0.62) * k, x, (1.5 + i * 0.85) * k, z, tint(0x2f4a36, 0.85 + i * 0.1), { ry: i * 0.5 + n, b: 0.3 }]); return; }        // a spruce
  cut.push([2.5 * k, 1.7 * k, 2.4 * k, x, h + 0.5 * k, z, green, { ry: n, b: 0.45 }], [1.8 * k, 1.4 * k, 1.8 * k, x + 0.5 * k, h + 1.5 * k, z - 0.3 * k, tint(green, 1.15), { ry: n * 2, b: 0.4 }], [1.5 * k, 1.1 * k, 1.5 * k, x - 0.8 * k, h + 0.1 * k, z + 0.6 * k, tint(green, 0.85), { ry: n * 3, b: 0.35 }]);
}
function car(cut, shine, p) {
  const v = p.along === 'z', dark = tint(p.color, 0.72);
  const at = (l, h, w, x, y, z, col, o = {}) => { const { flat, ...q } = o; (flat ? shine : cut).push(v ? [w, h, l, p.x + z, y, p.z + x, col, ...(flat ? [] : [{ ...q, rx: -(q.rz || 0), rz: 0 }])] : [l, h, w, p.x + x, y, p.z + z, col, ...(flat ? [] : [q])]); };
  at(4.3, 0.42, 1.78, 0, 0.5, 0, p.color, { b: 0.1 }); at(4.1, 0.24, 1.7, 0, 0.8, 0, p.color, { b: 0.08 }); at(4.34, 0.16, 1.7, 0, 0.36, 0, 0x24272b, { b: 0.05 });
  at(2.3, 0.5, 1.5, 0.15, 1.14, 0, 0x1a242c, { b: 0.14 }); at(1.75, 0.08, 1.42, 0.15, 1.42, 0, p.color, { b: 0.03 });
  for (const s of [-1, 1]) for (const q of [-0.62, 0.35, 1.0]) at(0.09, 0.5, 0.05, q, 1.14, s * 0.73, p.color, { b: 0.01, rz: q < 0 ? -0.35 : q > 0.9 ? 0.3 : 0 });
  for (const a of [-1.35, 1.35]) for (const s of [-1, 1]) { at(0.64, 0.64, 0.2, a, 0.33, s * 0.82, 0x17181a, { b: 0.19 }); at(0.34, 0.34, 0.03, a, 0.33, s * 0.925, 0x8f979c, { b: 0.09 }); }
  for (const s of [-1, 1]) { at(0.05, 0.13, 0.32, -2.15, 0.66, s * 0.62, 0xd9d4c8, { b: 0.02 }); at(0.05, 0.13, 0.32, 2.15, 0.66, s * 0.62, 0x7a1a18, { b: 0.02 }); at(0.02, 0.05, 1.0, 0.2, 0.72, s * 0.87, dark, { b: 0 }); }
  for (const s of [-1, 1]) at(0.02, 0.12, 0.5, s * 2.165, 0.45, 0, 0xe8ecef, { b: 0.004 });
}

