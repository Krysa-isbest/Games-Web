// The city block. Everything placed here comes from one seed, so the same seed always builds the same map
// (in multiplayer the host only has to send that number).
//
// Layout (1 unit = 1 m, north = -z):
//   inner block  x -21..21, z -13..13 : 6 plots back to back, with an alley through the middle (z -2..2)
//   sidewalk 3 m, road 8 m (loop), sidewalk 3 m around it
//   outer ring   18 plots facing the road, 4 corner lots
//   back alley   4 m behind the outer ring, then the boundary wall at x = ±50, z = ±42
import * as THREE from 'three';
import { buildTextures, signTex, labelTex, awningTex } from './textures.js';
import { newBuilding, blockMaterial, addBlock, finishBlocks, addCollider, colliderTop, Batch, mat4, solidAt, cell } from './world.js';
import { storeLoot, rareCache, PARTS } from './recipes.js';

export const MAPX = 50, MAPZ = 42;
const WHITE = 0xffffff;
const near = (a, b) => Math.abs(a - b) < 0.01;

function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

export const STORE_TYPES = {
  hardware: { name: 'hardware store', sign: 'HARDWARE', wall: 'brick', wallColor: 0xb4583e, band: 0xe07b24, signBg: '#d8641c', signFg: '#fff4dc', signEdge: '#3a2412', awning: ['#e07b24', '#f4ead8'] },
  electronics: { name: 'electronics shop', sign: 'ELECTRONICS', wall: 'concrete', wallColor: 0xa9b8c6, band: 0x2a9fd6, signBg: '#123a5a', signFg: '#5fe0ff', signEdge: '#0a1a28', awning: ['#2a7fc6', '#e8f0f6'] },
  fireworks: { name: 'fireworks shop', sign: 'FIREWORKS', wall: 'brick', wallColor: 0xd9b45a, band: 0xd23a2a, signBg: '#b8241c', signFg: '#ffd84a', signEdge: '#3a0a06', awning: ['#d23a2a', '#ffd84a'] },
  junk: { name: 'pawn & junk shop', sign: 'PAWN & JUNK', wall: 'brick', wallColor: 0x7d6a55, band: 0x5f8a3a, signBg: '#2f4a22', signFg: '#e8e0b0', signEdge: '#151d10', awning: ['#5f8a3a', '#e8e0b0'] },
};

// ---------- Walking checks and the path network the bots use ----------
// Anything from 0.5 m to 2 m up blocks walking; lower rubble and props up to 0.55 m can be stepped over.
export function walkBlocked(x, z, c = null) {
  if (Math.abs(x) > MAPX - 0.45 || Math.abs(z) > MAPZ - 0.45) return true;
  const i = cell(x), k = cell(z);
  if (solidAt(i, 1, k, c) || solidAt(i, 2, k, c) || solidAt(i, 3, k, c)) return true;
  return colliderTop(x, z, 0) > 0.55;
}
// Can a body of radius r walk straight from a to b?
export function clearLine(a, b, c = null, r = 0.4) {
  const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz);
  if (L < 1e-3) return true;
  const nx = -dz / L * r, nz = dx / L * r, n = Math.ceil(L / 0.4);
  for (let i = 1; i <= n; i++) {
    const t = i / n, x = a.x + dx * t, z = a.z + dz * t;
    if (walkBlocked(x, z, c) || walkBlocked(x + nx, z + nz, c) || walkBlocked(x - nx, z - nz, c)) return false;
  }
  return true;
}
export const nav = [];
export function findPath(from, to, c) {
  const N = nav.length; if (!N) return null;
  const dist = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), done = new Uint8Array(N), goal = new Float64Array(N).fill(Infinity);
  const nearest = p => nav.map((n, i) => [i, Math.hypot(n.x - p.x, n.z - p.z)]).sort((a, b) => a[1] - b[1]).slice(0, 8);
  // the ends only need a thin clear line: a bot squeezes past or just reaches the last bit
  for (const [i, d] of nearest(from)) if (d < 30 && clearLine(from, nav[i], c, 0.15)) dist[i] = d;
  let any = false;
  for (const [i, d] of nearest(to)) if (d < 30 && clearLine(nav[i], to, c, 0.15)) { goal[i] = d; any = true; }
  if (!any) return null;
  let best = Infinity, end = -1;
  for (;;) {
    let u = -1, ud = Infinity;
    for (let i = 0; i < N; i++) if (!done[i] && dist[i] < ud) { ud = dist[i]; u = i; }
    if (u < 0 || ud >= best) break;
    done[u] = 1;
    if (ud + goal[u] < best) { best = ud + goal[u]; end = u; }
    for (const e of nav[u].adj) { const nd = ud + e.d; if (nd < dist[e.i]) { dist[e.i] = nd; prev[e.i] = u; } }
  }
  if (end < 0) return null;
  const path = [];
  for (let i = end; i >= 0; i = prev[i]) path.unshift(nav[i]);
  return path;
}

export function buildMap(seed, scene, { colors, names }) {
  const rng = mulberry32((seed >>> 0) || 1);
  const ri = n => Math.floor(rng() * n), pick = a => a[ri(a.length)];
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = ri(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const T = buildTextures();
  const lam = (map, o = {}) => new THREE.MeshLambertMaterial({ map, ...o });

  // block materials (instanced, breakable)
  blockMaterial('brick', lam(T.brick));
  blockMaterial('siding', lam(T.siding));
  blockMaterial('concrete', lam(T.concrete));
  blockMaterial('shingle', lam(T.shingle));
  blockMaterial('gravel', lam(T.gravel), { frag: 0x9a968e });
  blockMaterial('glass', lam(T.glass), { glass: true, frag: 0xc4e2f4, dust: false });
  blockMaterial('shopglass', lam(T.shopGlass), { glass: true, frag: 0x9cc4d4, dust: false });
  blockMaterial('door', lam(T.door), { frag: 0x7a4f2c });
  blockMaterial('shutter', lam(T.shutter), { frag: 0x9a9a9a, dust: false });
  blockMaterial('crate', lam(T.crate), { frag: 0xa87a48 });
  blockMaterial('fence', lam(T.fence, { alphaTest: 0.5, side: THREE.DoubleSide }), { thin: true, frag: 0xefe9dc, dust: false });
  blockMaterial('steel', new THREE.MeshStandardMaterial({ map: T.steel, metalness: 0.65, roughness: 0.35 }), { frag: 0x9aa2aa, dust: false, spare: 2600 });   // steel plating (advanced mode)

  // static (merged) materials
  const M = {
    paint: new THREE.MeshLambertMaterial({ vertexColors: true }),
    leaf: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
    sidewalk: lam(T.sidewalk, { vertexColors: true }),
    grass: lam(T.grass, { vertexColors: true }),
    dirt: lam(T.dirt, { vertexColors: true }),
    alley: lam(T.alley, { vertexColors: true }),
    floor: lam(T.floor, { vertexColors: true }),
    lot: lam(T.asphalt, { vertexColors: true }),
    wall: lam(T.brick, { vertexColors: true }),
    facade: lam(T.facade, { vertexColors: true }),
  };
  for (const k of ['sidewalk', 'grass', 'dirt', 'alley', 'floor', 'lot']) M[k].userData.noCast = true;
  M.glow.userData.noCast = true;
  const B = new Batch();
  const street = newBuilding('street');   // fences, crates, brick pallets: breakable, worth no points
  const hides = [];
  const houses = [], stores = [];
  const spawnRects = [
    [-32, 32, -24, -16], [-32, 32, 16, 24], [24, 32, -16, 16], [-32, -24, -16, 16],   // road
    [-24, 24, -16, -13], [-24, 24, 13, 16], [21, 24, -13, 13], [-24, -21, -13, 13],   // inner sidewalk
    [-35, 35, -27, -24], [-35, 35, 24, 27], [32, 35, -24, 24], [-35, -32, -24, 24],   // outer sidewalk
    [-21, 21, -2, 2],                                                               // inner alley
    [-50, 50, -42, -38], [-50, 50, 38, 42], [46, 50, -38, 38], [-50, -46, -38, 38],   // back alleys
  ];

  // ---------- geometry helpers ----------
  function slab(mat, x0, x1, z0, z1, h, tile, color = WHITE) {
    const w = x1 - x0, d = z1 - z0, g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / tile, uv.getY(i) * d / tile);
    B.add(mat, g, mat4((x0 + x1) / 2, h / 2, (z0 + z1) / 2), color);
    if (h >= 0.07) addCollider(x0, x1, z0, z1, h);   // raised ground you step onto (sidewalks, yards, floors)
  }
  function texBox(mat, w, h, d, x, y, z, tile, color) {
    const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(w, d) / tile, uv.getY(i) * h / tile);
    B.add(mat, g, mat4(x, y, z), color);
  }
  // box with width wu across the frontage and depth dv along the facing direction
  function oBox(mat, alongX, wu, h, dv, x, y, z, color) {
    if (alongX) B.box(mat, dv, h, wu, x, y, z, color); else B.box(mat, wu, h, dv, x, y, z, color);
  }
  function oCol(alongX, wu, dv, x, z, h) {
    const hx = (alongX ? dv : wu) / 2, hz = (alongX ? wu : dv) / 2;
    addCollider(x - hx, x + hx, z - hz, z + hz, h);
  }
  function frameOf(p) {
    const f = p.f, alongX = f.x !== 0, s = { x: -f.z, z: f.x }, fs = f.x + f.z;
    return {
      f, s, fs, alongX,
      front: alongX ? (f.x > 0 ? p.x1 : p.x0) : (f.z > 0 ? p.z1 : p.z0),
      sideC: alongX ? p.cz : p.cx,
      halfD: alongX ? (p.x1 - p.x0) / 2 : (p.z1 - p.z0) / 2,
      halfW: alongX ? (p.z1 - p.z0) / 2 : (p.x1 - p.x0) / 2,
    };
  }
  const plotL = (p, fr, u, v) => ({ x: p.cx + fr.s.x * u + fr.f.x * v, z: p.cz + fr.s.z * u + fr.f.z * v });
  function rectL(mat, p, fr, u0, u1, v0, v1, h, tile, color) {
    const a = plotL(p, fr, u0, v0), b = plotL(p, fr, u1, v1);
    slab(mat, Math.min(a.x, b.x), Math.max(a.x, b.x), Math.min(a.z, b.z), Math.max(a.z, b.z), h, tile, color);
  }
  // integer cell rectangle for a W (frontage) x D (depth) building with `setback` metres of yard in front
  function rectIn(fr, W, D, setback) {
    const fc = fr.front - fr.fs * (setback + 1), bc = fc - fr.fs * (D - 1);
    const s0 = Math.round(fr.sideC - (W - 1) / 2), s1 = s0 + W - 1;
    const a0 = Math.min(fc, bc), a1 = Math.max(fc, bc);
    return fr.alongX ? { x0: a0, x1: a1, z0: s0, z1: s1 } : { x0: s0, x1: s1, z0: a0, z1: a1 };
  }
  function makeBld(kind, r, fr, mirror, extra) {
    const b = newBuilding(kind, { ...r, cx: (r.x0 + r.x1) / 2, cz: (r.z0 + r.z1) / 2, f: fr.f, s: mirror ? { x: -fr.s.x, z: -fr.s.z } : fr.s, ...extra });
    b.alongX = fr.alongX;
    b.hd = fr.alongX ? (r.x1 - r.x0) / 2 : (r.z1 - r.z0) / 2;
    b.hs = fr.alongX ? (r.z1 - r.z0) / 2 : (r.x1 - r.x0) / 2;
    b.L = (u, v) => ({ x: b.cx + b.s.x * u + b.f.x * v, z: b.cz + b.s.z * u + b.f.z * v });
    b.uvOf = (x, z) => ({ u: (x - b.cx) * b.s.x + (z - b.cz) * b.s.z, v: (x - b.cx) * b.f.x + (z - b.cz) * b.f.z });
    return b;
  }
  function eachCell(b, fn) {
    for (let x = b.x0; x <= b.x1; x++) for (let z = b.z0; z <= b.z1; z++) { const { u, v } = b.uvOf(x, z); fn(x, z, u, v); }
  }
  const v3 = p => new THREE.Vector3(p.x, 0, p.z);

  // ---------- props ----------
  const G = {
    trunk: new THREE.CylinderGeometry(0.14, 0.2, 1.8, 7),
    leaf: new THREE.IcosahedronGeometry(1, 0),
    pole: new THREE.CylinderGeometry(0.07, 0.1, 4.2, 6),
    wheel: new THREE.CylinderGeometry(0.36, 0.36, 0.3, 10),
    can: new THREE.CylinderGeometry(0.28, 0.25, 0.9, 10),
    hydrant: new THREE.CylinderGeometry(0.13, 0.15, 0.6, 8),
    cap: new THREE.SphereGeometry(0.14, 8, 6),
    tire: new THREE.TorusGeometry(0.34, 0.15, 6, 12),
    cone: new THREE.ConeGeometry(0.18, 0.5, 8),
    sand: new THREE.ConeGeometry(1.5, 1.0, 9),
    drum: new THREE.CylinderGeometry(0.5, 0.42, 1.1, 10),
    globe: new THREE.SphereGeometry(0.22, 8, 6),
    manhole: new THREE.CylinderGeometry(0.45, 0.45, 0.03, 14),
  };
  const GREENS = [0x4f8a34, 0x5c9a3c, 0x447a2c, 0x6a9e3a];
  const CAR_COLORS = [0xc8372d, 0x2f5fa8, 0xe8e4da, 0x2b2b2e, 0x7a8c94, 0x3c7a4a, 0xe0a42a, 0x8a3fa0];
  function tree(x, z, s = 1, collide = true) {
    B.add(M.paint, G.trunk, mat4(x, 0.9 * s, z, 0, 0, 0, s, s, s), 0x6b4a2e);
    B.add(M.leaf, G.leaf, mat4(x, 2.5 * s, z, rng() * 6, 0, 0, 1.35 * s, 1.1 * s, 1.35 * s), pick(GREENS));
    B.add(M.leaf, G.leaf, mat4(x + 0.5 * s, 3.1 * s, z - 0.3 * s, rng() * 6, 0, 0, 0.9 * s, 0.85 * s, 0.9 * s), pick(GREENS));
    B.add(M.leaf, G.leaf, mat4(x - 0.4 * s, 3.3 * s, z + 0.4 * s, rng() * 6, 0, 0, 0.75 * s, 0.75 * s, 0.75 * s), pick(GREENS));
    if (collide) addCollider(x - 0.25, x + 0.25, z - 0.25, z + 0.25, 3);
  }
  function bush(x, z, s = 0.6) { B.add(M.leaf, G.leaf, mat4(x, 0.35 * s + 0.1, z, rng() * 6, 0, 0, s, s * 0.8, s), pick(GREENS)); }
  function lamp(x, z, dx, dz) {
    B.add(M.paint, G.pole, mat4(x, 2.1, z), 0x3a3d42);
    B.box(M.paint, 0.22, 0.3, 0.22, x, 0.15, z, 0x2e3034);
    B.box(M.paint, dx ? 1.1 : 0.08, 0.08, dz ? 1.1 : 0.08, x + dx * 0.55, 4.15, z + dz * 0.55, 0x3a3d42);
    B.box(M.paint, dx ? 0.55 : 0.32, 0.14, dz ? 0.55 : 0.32, x + dx * 1.05, 4.08, z + dz * 1.05, 0x2e3034);
    B.box(M.glow, dx ? 0.4 : 0.22, 0.04, dz ? 0.4 : 0.22, x + dx * 1.05, 4.0, z + dz * 1.05, 0xfff1c0);
    addCollider(x - 0.15, x + 0.15, z - 0.15, z + 0.15, 4.4);
  }
  function parkLamp(x, z) {
    B.add(M.paint, G.pole, mat4(x, 1.6, z, 0, 0, 0, 0.8, 0.76, 0.8), 0x2e3a30);
    B.add(M.glow, G.globe, mat4(x, 3.35, z), 0xfff1c0);
    addCollider(x - 0.12, x + 0.12, z - 0.12, z + 0.12, 3.4);
  }
  // a car, length along local x; ry is 0 or PI/2 (cars always sit along a road or stall)
  function car(x, z, ry, color, wreck = false) {
    const c = Math.cos(ry), s = Math.sin(ry);
    const part = (w, h, d, ox, oy, oz, col, mat = M.paint) => B.box(mat, w, h, d, x + ox * c + oz * s, oy, z - ox * s + oz * c, col, ry);
    const lift = wreck ? -0.18 : 0;
    part(4.2, 0.75, 1.9, 0, 0.62 + lift, 0, color);
    part(2.3, 0.62, 1.74, -0.25, 1.3 + lift, 0, wreck ? 0x2a2a28 : 0x1d2630);
    part(2.1, 0.08, 1.6, -0.25, 1.64 + lift, 0, color);
    part(0.16, 0.26, 1.94, 2.12, 0.42 + lift, 0, 0x555555); part(0.16, 0.26, 1.94, -2.12, 0.42 + lift, 0, 0x555555);
    if (!wreck) {
      for (const sz of [-0.65, 0.65]) { part(0.06, 0.14, 0.36, 2.13, 0.75, sz, 0xfff4c0, M.glow); part(0.06, 0.14, 0.36, -2.13, 0.75, sz, 0xd02020, M.glow); }
      for (const [wx, wz] of [[1.35, 0.85], [1.35, -0.85], [-1.35, 0.85], [-1.35, -0.85]])
        B.add(M.paint, G.wheel, mat4(x + wx * c + wz * s, 0.36, z - wx * s + wz * c, ry, Math.PI / 2), 0x1a1a1a);
    } else {
      for (let k = 0; k < 4; k++) B.box(M.paint, 0.3 + rng() * 0.4, 0.06, 0.3 + rng() * 0.3, x + (rng() - 0.5) * 3, 1.02 + lift, z + (rng() - 0.5) * 1.2, 0x6a3a1a, rng() * 3);
    }
    const along = Math.abs(c) > 0.5, hx = along ? 2.15 : 0.97, hz = along ? 0.97 : 2.15;
    addCollider(x - hx, x + hx, z - hz, z + hz, wreck ? 0.82 : 1.0);
    const cx = x - 0.25 * c, cz = z + 0.25 * s, kx = along ? 1.15 : 0.87, kz = along ? 0.87 : 1.15;
    addCollider(cx - kx, cx + kx, cz - kz, cz + kz, wreck ? 1.5 : 1.68);
  }
  // dumpsters are drawn by street.js (their lids open when someone digs through them); f = the way the store faces
  const dumpsters = [];
  function dumpster(x, z, alongX, f) {
    dumpsters.push({ x, z, ry: Math.atan2(-f.x, -f.z) });
    oCol(alongX, 1.9, 1.1, x, z, 1.32);
  }
  function trashcan(x, z) {
    B.add(M.paint, G.can, mat4(x, 0.45, z), 0x4a5a48);
    B.add(M.paint, G.can, mat4(x, 0.93, z, 0, 0, 0, 1.08, 0.07, 1.08), 0x3a4838);
    addCollider(x - 0.3, x + 0.3, z - 0.3, z + 0.3, 0.95);
  }
  function hydrant(x, z) {
    B.add(M.paint, G.hydrant, mat4(x, 0.3, z), 0xc8302a);
    B.add(M.paint, G.cap, mat4(x, 0.62, z), 0xc8302a);
    B.box(M.paint, 0.42, 0.1, 0.1, x, 0.42, z, 0xb02822);
    addCollider(x - 0.18, x + 0.18, z - 0.18, z + 0.18, 0.8);
  }
  // seat runs along x when seatAlongX (else along z); the backrest sits on the backSign side
  function bench(x, z, seatAlongX, backSign) {
    const W = 0x8a5a34, K = 0x2e2e2e, o = 0.22 * backSign;
    if (seatAlongX) {
      B.box(M.paint, 1.6, 0.08, 0.5, x, 0.45, z, W); B.box(M.paint, 1.6, 0.42, 0.06, x, 0.76, z + o, W);
      for (const k of [-0.65, 0.65]) B.box(M.paint, 0.08, 0.45, 0.45, x + k, 0.22, z, K);
      addCollider(x - 0.8, x + 0.8, z - 0.28, z + 0.28, 0.55);
    } else {
      B.box(M.paint, 0.5, 0.08, 1.6, x, 0.45, z, W); B.box(M.paint, 0.06, 0.42, 1.6, x + o, 0.76, z, W);
      for (const k of [-0.65, 0.65]) B.box(M.paint, 0.45, 0.45, 0.08, x, 0.22, z + k, K);
      addCollider(x - 0.28, x + 0.28, z - 0.8, z + 0.8, 0.55);
    }
  }
  function mailbox(x, z, color) {
    B.box(M.paint, 0.08, 1.0, 0.08, x, 0.5, z, 0x5a4a3a);
    B.box(M.paint, 0.46, 0.3, 0.3, x, 1.12, z, color);
    B.box(M.paint, 0.04, 0.16, 0.08, x + 0.25, 1.24, z, 0xd02020);
    addCollider(x - 0.24, x + 0.24, z - 0.2, z + 0.2, 1.28);
  }
  function tireStack(x, z) {
    for (let k = 0; k < 3; k++) B.add(M.paint, G.tire, mat4(x + (rng() - 0.5) * 0.1, 0.15 + k * 0.3, z, rng() * 3, Math.PI / 2), 0x1c1c1c);
    addCollider(x - 0.48, x + 0.48, z - 0.48, z + 0.48, 0.9);
  }
  function barrier(x, z, alongX) {
    oBox(M.paint, alongX, 1.4, 0.3, 0.22, x, 0.75, z, 0xe8762a);
    oBox(M.paint, alongX, 1.4, 0.22, 0.24, x, 0.45, z, 0xf2f2f2);
    oBox(M.paint, alongX, 0.12, 0.6, 0.5, x - (alongX ? 0 : 0.6), 0.3, z - (alongX ? 0.6 : 0), 0x333333);
    oBox(M.paint, alongX, 0.12, 0.6, 0.5, x + (alongX ? 0 : 0.6), 0.3, z + (alongX ? 0.6 : 0), 0x333333);
    oCol(alongX, 1.4, 0.5, x, z, 0.9);
  }
  function portaloo(x, z) {
    B.box(M.paint, 1.2, 2.2, 1.2, x, 1.1, z, 0x2b6fb3);
    B.box(M.paint, 1.3, 0.1, 1.3, x, 2.25, z, 0xe8e8e8);
    addCollider(x - 0.6, x + 0.6, z - 0.6, z + 0.6, 2.3);
  }
  function mixer(x, z) {
    B.box(M.paint, 1.3, 0.6, 1.0, x, 0.45, z, 0x666a70);
    B.add(M.paint, G.drum, mat4(x, 1.2, z, rng() * 3, 0.5), 0xe8762a);
    addCollider(x - 0.65, x + 0.65, z - 0.55, z + 0.55, 1.7);
  }
  function sandPile(x, z) {
    B.add(M.paint, G.sand, mat4(x, 0.5, z, rng() * 3), 0xd9c08a);
    addCollider(x - 0.7, x + 0.7, z - 0.7, z + 0.7, 0.7);
  }
  function scrapHeap(x, z) {
    const rust = [0x7a4a2a, 0x5a5a5a, 0x8a6a3a, 0x4a3a2a, 0x6a6a72];
    for (let k = 0; k < 7; k++) B.box(M.paint, 0.4 + rng() * 0.9, 0.2 + rng() * 0.5, 0.3 + rng() * 0.8, x + (rng() - 0.5) * 1.4, 0.2 + rng() * 0.4, z + (rng() - 0.5) * 1.4, pick(rust), rng() * 3, (rng() - 0.5) * 0.6);
    addCollider(x - 0.8, x + 0.8, z - 0.8, z + 0.8, 0.85);
  }
  function crate(x, z, stack) {
    const tint = new THREE.Color(0xffffff).offsetHSL(0, 0, -rng() * 0.15);
    if (addBlock(street, x, 0, z, 'crate', tint) && stack) addBlock(street, x, 1, z, 'crate', tint);
  }
  function fenceLine(cells, alongZ) { for (const [x, z] of cells) addBlock(street, x, 0, z, 'fence', 0xf4efe4, { rot: alongZ ? Math.PI / 2 : 0 }); }

  // ---------- plots ----------
  const plots = [];
  const addPlot = (x0, x1, z0, z1, f) => plots.push({ x0, x1, z0, z1, f, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2 });
  for (const [a, b] of [[-21, -7], [-7, 7], [7, 21]]) { addPlot(a, b, -13, -2, { x: 0, z: -1 }); addPlot(a, b, 2, 13, { x: 0, z: 1 }); }
  for (const [a, b] of [[-35, -21], [-21, -7], [-7, 7], [7, 21], [21, 35]]) { addPlot(a, b, -38, -27, { x: 0, z: 1 }); addPlot(a, b, 27, 38, { x: 0, z: -1 }); }
  for (const [a, b] of [[-27, -14], [-14, -1], [1, 14], [14, 27]]) { addPlot(35, 46, a, b, { x: -1, z: 0 }); addPlot(-46, -35, a, b, { x: 1, z: 0 }); }
  const corners = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x0 = sx > 0 ? 35 : -46, z0 = sz > 0 ? 27 : -38;
    corners.push({ x0, x1: x0 + 11, z0, z1: z0 + 11, f: { x: 0, z: -sz }, cx: x0 + 5.5, cz: z0 + 5.5 });
  }
  // the 4 player houses, never too close to each other
  let hp = null;
  for (let tries = 0; tries < 500 && !hp; tries++) {
    const chosen = [];
    for (const p of shuffle(plots.slice())) {
      if (chosen.every(q => Math.hypot(p.cx - q.cx, p.cz - q.cz) >= 26)) chosen.push(p);
      if (chosen.length === 4) break;
    }
    if (chosen.length === 4) hp = chosen;
  }
  const rest = shuffle(plots.filter(p => !hp.includes(p)));
  const storeTypes = shuffle(['hardware', 'hardware', 'electronics', 'electronics', 'fireworks', 'fireworks', 'junk', 'junk', pick(['hardware', 'electronics', 'fireworks']), 'junk']);
  const fillerKinds = shuffle(['park', 'park', 'parking', 'parking', 'junkyard', 'junkyard', 'construction', 'construction', pick(['park', 'construction']), pick(['parking', 'junkyard'])]);

  // ---------- houses ----------
  hp.forEach((p, i) => {
    const fr = frameOf(p);
    const h = makeBld('house', rectIn(fr, 9, 8, 2), fr, rng() < 0.5, { i, plot: p });
    const own = new THREE.Color(colors[i]);
    const sideC = own.clone().lerp(new THREE.Color(0xffffff), 0.6);
    const roofC = own.clone().multiplyScalar(0.6).lerp(new THREE.Color(0x333333), 0.3);
    const trimC = 0xf3efe6;
    eachCell(h, (x, z, u, v) => {
      const front = near(v, h.hd), back = near(v, -h.hd), side = near(Math.abs(u), h.hs);
      if (front || back || side) {
        const corner = side && (front || back);
        for (let y = 0; y < 3; y++) {
          if (front && Math.abs(u) <= 1 && y <= 1) addBlock(h, x, y, z, 'door', WHITE, { door: true, front: true });
          else if (y === 1 && !corner && ((front && Math.abs(u) === 3) || (side && near(Math.abs(v), 0.5)) || (back && Math.abs(u) === 2))) addBlock(h, x, y, z, 'glass', WHITE, { front });
          else addBlock(h, x, y, z, 'siding', corner ? trimC : sideC, { front });
        }
      }
      // stepped gable roof, ridge parallel to the street
      for (let k = 0; k < 4; k++) {
        if (Math.abs(v) > h.hd - k + 0.01) continue;
        const gable = side && k >= 1;
        addBlock(h, x, 3 + k, z, gable ? 'siding' : 'shingle', gable ? sideC : roofC);
      }
    });
    const ch = h.L(h.hs - 2, -1.5);
    addBlock(h, ch.x, 6, ch.z, 'brick', 0x8e4a3a); addBlock(h, ch.x, 7, ch.z, 'brick', 0x8e4a3a);
    // yard, path, fence with a gate, mailbox, bushes, floor
    slab(M.grass, p.x0, p.x1, p.z0, p.z1, 0.1, 4);
    slab(M.floor, h.x0 + 0.5, h.x1 - 0.5, h.z0 + 0.5, h.z1 - 0.5, 0.12, 2);
    const toFront = (fr.front - (fr.alongX ? h.cx : h.cz)) * fr.fs;   // house centre to plot front edge
    { const a = h.L(-1.5, h.hd + 0.5), b = h.L(1.5, toFront); slab(M.sidewalk, Math.min(a.x, b.x), Math.max(a.x, b.x), Math.min(a.z, b.z), Math.max(a.z, b.z), 0.11, 2, 0xe4ddd0); }
    const cells = [];
    const s0 = (fr.alongX ? p.z0 : p.x0) + 2, s1 = (fr.alongX ? p.z1 : p.x1) - 2;
    for (let sc = s0; sc <= s1; sc++) {
      const x = fr.alongX ? fr.front : sc, z = fr.alongX ? sc : fr.front;
      if (Math.abs(h.uvOf(x, z).u) <= 1.01) continue;    // gate in front of the door
      cells.push([x, z]);
    }
    fenceLine(cells, fr.alongX);
    const mb = h.L(2.3, h.hd + 1.4); mailbox(mb.x, mb.z, colors[i]);
    for (const u of [-3.3, -2.4, 2.6, 3.4]) { const q = h.L(u, h.hd + 0.85); bush(q.x, q.z, 0.45 + rng() * 0.2); }
    h.doorOut = v3(h.L(0, h.hd + 1.6));
    h.doorIn = v3(h.L(0, h.hd - 2));
    h.gate = v3(h.L(0, toFront + 1.5));
    const lab = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTex(i === 0 ? 'YOUR HOUSE' : names[i].toUpperCase(), '#' + own.getHexString()), transparent: true, depthWrite: false }));
    lab.scale.set(7, 1.75, 1); lab.position.set(h.cx, 9.6, h.cz); scene.add(lab);
    h.label = lab;
    houses.push(h);
  });

  // ---------- stores ----------
  rest.slice(0, 10).forEach((p, k) => {
    const type = storeTypes[k], st = STORE_TYPES[type];
    const fr = frameOf(p);
    const b = makeBld('store', rectIn(fr, 11, 9, 0), fr, rng() < 0.5, { type, name: st.name, ruined: false, loot: storeLoot(type, rng), plot: p });
    const wallC = new THREE.Color(st.wallColor).offsetHSL(0, 0, (rng() - 0.5) * 0.06);
    const wm = st.wall;
    eachCell(b, (x, z, u, v) => {
      const front = near(v, b.hd), back = near(v, -b.hd), side = near(Math.abs(u), b.hs), edge = front || back || side;
      if (edge) {
        const corner = side && (front || back);
        for (let y = 0; y < 4; y++) {
          let mk = wm, col = wallC;
          if (front && !corner) {
            if (Math.abs(u) <= 1 && y <= 1) { mk = 'shutter'; col = 0xd0d0d0; }
            else if (y <= 1) { mk = 'shopglass'; col = WHITE; }
            else if (y === 2) { mk = 'concrete'; col = st.band; }
          } else if (back && !corner && Math.abs(u) <= 1 && y <= 1) { mk = 'shutter'; col = 0x9a9a9a; }
          else if (!corner && y === 2 && ((side && near(Math.abs(v), 2)) || (back && Math.abs(u) === 3))) { mk = 'glass'; col = 0xcfd6dc; }
          addBlock(b, x, y, z, mk, col, { front: front && y <= 2 });
        }
      }
      addBlock(b, x, 4, z, edge ? wm : 'gravel', edge ? wallC : 0xc8c4bc);
      if (front) addBlock(b, x, 5, z, wm, wallC);
    });
    slab(M.sidewalk, p.x0, p.x1, p.z0, p.z1, 0.1, 2, 0xcfcac0);
    slab(M.floor, b.x0 + 0.5, b.x1 - 0.5, b.z0 + 0.5, b.z1 - 0.5, 0.12, 2, 0xb8b0a8);
    const ry = Math.atan2(b.f.x, b.f.z);
    // sign (falls off when the wall behind it breaks)
    const sMap = signTex(st.sign, st.signBg, st.signFg, st.signEdge);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.7), new THREE.MeshLambertMaterial({ map: sMap, emissive: 0xffffff, emissiveMap: sMap, emissiveIntensity: 0.35 }));
    const sp = b.L(0, b.hd + 0.53); sign.position.set(sp.x, 4.5, sp.z); sign.rotation.y = ry; scene.add(sign);
    // striped awning over the windows
    const aw = new THREE.Group(), aMat = new THREE.MeshLambertMaterial({ map: awningTex(...st.awning) });
    const tilt = 0.32, canopy = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.06, 1.3), aMat);
    canopy.rotation.x = tilt; canopy.position.set(0, -Math.sin(tilt) * 0.65, Math.cos(tilt) * 0.65); canopy.castShadow = true;
    const val = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.3, 0.04), aMat);
    val.position.set(0, -Math.sin(tilt) * 1.3 - 0.15, Math.cos(tilt) * 1.3);
    aw.add(canopy, val);
    const ap = b.L(0, b.hd + 0.5); aw.position.set(ap.x, 2.15, ap.z); aw.rotation.y = ry; scene.add(aw);
    const signLink = { obj: sign, f: b.f }, awLink = { obj: aw, f: b.f };
    for (const bl of b.blocks) {
      const { u, v } = b.uvOf(bl.x, bl.z);
      if (!near(v, b.hd) || Math.abs(u) > b.hs - 1) continue;
      if (bl.y >= 3) (bl.links ||= []).push(signLink);
      else if (bl.y === 2) (bl.links ||= []).push(awLink);
    }
    // shelves inside, seen through the hole once it's blown open
    for (const su of [-1, 1]) {
      const q = b.L(su * (b.hs - 1.2), 0);
      oBox(M.paint, b.alongX, 0.7, 1.9, 4, q.x, 1.0, q.z, 0x6a6e74);
      for (const sy of [0.5, 1.1, 1.7]) for (let n = 0; n < 6; n++) {
        const pq = b.L(su * (b.hs - 1.2), -1.6 + n * 0.64);
        B.box(M.paint, 0.4, 0.3, 0.4, pq.x, sy + 0.15, pq.z, new THREE.Color().setHSL(rng(), 0.55, 0.5).getHex());
      }
      oCol(b.alongX, 0.7, 4, q.x, q.z, 1.9);
    }
    b.frontOut = v3(b.L(0, b.hd + 1.6));
    b.spill = v3(b.L(0, b.hd + 0.9));
    // dumpster in the strip behind the store
    const dq = b.L((rng() < 0.5 ? -1 : 1) * 2.5, -b.hd - 1.1); dumpster(dq.x, dq.z, b.alongX, b.f);
    hides.push({ ...b.L((rng() < 0.5 ? -1 : 1) * 2.4, -b.hd + 1.2), kind: 'store', store: b, nukeAt: b.L(0, -b.hd + 1.7), nukeAlongX: !b.alongX });
    stores.push(b);
  });

  // ---------- lots ----------
  function fillLot(p, kind) {
    const fr = frameOf(p), a = fr.halfW, d = fr.halfD;
    spawnRects.push([p.x0, p.x1, p.z0, p.z1]);
    if (kind === 'park') {
      slab(M.grass, p.x0, p.x1, p.z0, p.z1, 0.1, 4);
      rectL(M.sidewalk, p, fr, -0.9, 0.9, -d, d, 0.11, 2, 0xd9d2c3);
      rectL(M.sidewalk, p, fr, -a, -0.9, -0.9, 0.9, 0.11, 2, 0xd9d2c3);
      rectL(M.sidewalk, p, fr, 0.9, a, -0.9, 0.9, 0.11, 2, 0xd9d2c3);
      for (const [su, sv] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) if (rng() < 0.85) {
        const q = plotL(p, fr, su * a * 0.55 + (rng() - 0.5), sv * d * 0.55 + (rng() - 0.5)); tree(q.x, q.z, 0.9 + rng() * 0.4);
      }
      // benches beside the path (which runs along the facing axis), backs away from it
      const sgn = fr.alongX ? fr.s.z : fr.s.x;
      const b1 = plotL(p, fr, 1.75, 2.4); bench(b1.x, b1.z, fr.alongX, sgn);
      const b2 = plotL(p, fr, -1.75, -2.4); bench(b2.x, b2.z, fr.alongX, -sgn);
      const l = plotL(p, fr, 1.4, -1.4); parkLamp(l.x, l.z);
      const t = plotL(p, fr, -1.5, 1.6); trashcan(t.x, t.z);
      hides.push({ ...plotL(p, fr, -(a - 1.2), -(d - 1.2)), kind: 'lot' });
    } else if (kind === 'parking') {
      slab(M.lot, p.x0, p.x1, p.z0, p.z1, 0.06, 6, 0xc4c4c4);
      const n = Math.floor((2 * a - 1) / 2.6), start = -n * 1.3;
      for (let k = 0; k <= n; k++) {
        const q = plotL(p, fr, start + k * 2.6, -d + 2.8);
        oBox(M.paint, fr.alongX, 0.12, 0.02, 5, q.x, 0.07, q.z, 0xeeeeee);
      }
      const free = shuffle(Array.from({ length: n - 1 }, (_, k) => k + 1)).slice(0, 1 + ri(2));
      for (const k of free) { const q = plotL(p, fr, start + 1.3 + k * 2.6, -d + 2.8); car(q.x, q.z, fr.alongX ? 0 : Math.PI / 2, pick(CAR_COLORS)); }
      const l = plotL(p, fr, a - 0.8, d - 0.8); parkLamp(l.x, l.z);
      hides.push({ ...plotL(p, fr, start + 1.3, -d + 2.8), kind: 'lot', nukeAt: plotL(p, fr, start + 1.3, -d + 2.8), nukeAlongX: fr.alongX });
    } else if (kind === 'junkyard') {
      slab(M.dirt, p.x0, p.x1, p.z0, p.z1, 0.08, 3);
      const back = fr.front - fr.fs * 2 * d + fr.fs;   // fence cell line just inside the back edge
      const s0 = (fr.alongX ? p.z0 : p.x0) + 1, s1 = (fr.alongX ? p.z1 : p.x1) - 3;
      const cells = [];
      for (let sc = s0; sc <= s1; sc++) cells.push(fr.alongX ? [back, sc] : [sc, back]);
      fenceLine(cells, fr.alongX);
      for (const [u, v] of [[-a + 1.3, -d + 2.2], [-a + 2.5, -d + 2.0]]) { const q = plotL(p, fr, u, v); tireStack(q.x, q.z); }
      const w = plotL(p, fr, a * 0.3, -d * 0.25); car(w.x, w.z, fr.alongX ? Math.PI / 2 : 0, pick([0x7a4a2a, 0x5a6a5a, 0x8a5a3a]), true);
      for (const [u, v] of [[-a * 0.45, d * 0.35], [a * 0.5, d * 0.45]]) {
        const q = plotL(p, fr, u, v), cx = Math.round(q.x), cz = Math.round(q.z);
        crate(cx, cz, rng() < 0.4); crate(cx + (fr.alongX ? 0 : 1), cz + (fr.alongX ? 1 : 0), false);
        if (rng() < 0.5) crate(cx + (fr.alongX ? 1 : 0), cz + (fr.alongX ? 0 : 1), false);
      }
      const sh = plotL(p, fr, -a * 0.35, -d * 0.1); scrapHeap(sh.x, sh.z);
      hides.push({ ...plotL(p, fr, a * 0.3, -d * 0.25 - 1.9), kind: 'lot' });
      hides.push({ ...plotL(p, fr, -(a - 1.0), -(d - 3.6)), kind: 'lot', nukeAt: plotL(p, fr, 0, -(d - 2.6)), nukeAlongX: !fr.alongX });
    } else {   // construction site
      slab(M.dirt, p.x0, p.x1, p.z0, p.z1, 0.08, 3, 0xc9b89a);
      for (let u = -a + 1; u <= a - 1; u += 1.6) {
        if (Math.abs(u) < 1.8) continue;
        const q = plotL(p, fr, u, d - 0.6); barrier(q.x, q.z, fr.alongX);
      }
      const sp = plotL(p, fr, -a * 0.45, -d * 0.35); sandPile(sp.x, sp.z);
      const mx = plotL(p, fr, a * 0.4, -d * 0.05); mixer(mx.x, mx.z);
      const pl = plotL(p, fr, a - 1.1, -(d - 1.1)); portaloo(pl.x, pl.z);
      for (const [u, v] of [[-a * 0.25, d * 0.25], [a * 0.15, -d * 0.45]]) {
        const q = plotL(p, fr, u, v), cx = Math.round(q.x), cz = Math.round(q.z), tall = rng() < 0.5;
        for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          if (addBlock(street, cx + dx, 0, cz + dz, 'brick', 0xa0523c) && tall && (dx + dz) % 2 === 0) addBlock(street, cx + dx, 1, cz + dz, 'brick', 0xa0523c);
        }
      }
      for (let k = 0; k < 4; k++) { const q = plotL(p, fr, (rng() - 0.5) * 2 * (a - 1), d - 1.6 - rng() * 2); B.add(M.paint, G.cone, mat4(q.x, 0.25, q.z), 0xf07020); }
      hides.push({ ...plotL(p, fr, a - 2.5, -(d - 0.9)), kind: 'lot' });
    }
  }
  rest.slice(10).forEach((p, k) => fillLot(p, fillerKinds[k]));
  const cornerKinds = shuffle(['park', 'parking', 'junkyard', pick(['park', 'construction'])]);
  corners.forEach((p, k) => fillLot(p, cornerKinds[k]));

  // ---------- street: ground, sidewalks, markings ----------
  {
    const base = new THREE.PlaneGeometry(MAPX * 2 + 2, MAPZ * 2 + 2), uv = base.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (MAPX * 2 + 2) / 8, uv.getY(i) * (MAPZ * 2 + 2) / 8);
    const g = new THREE.Mesh(base, lam(T.asphalt)); g.rotation.x = -Math.PI / 2; g.receiveShadow = true; scene.add(g);
    const out = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshLambertMaterial({ color: 0x55585c }));
    out.rotation.x = -Math.PI / 2; out.position.y = -0.03; scene.add(out);
  }
  for (const [x0, x1, z0, z1] of [[-24, 24, -16, -13], [-24, 24, 13, 16], [21, 24, -13, 13], [-24, -21, -13, 13],
    [-35, 35, -27, -24], [-35, 35, 24, 27], [32, 35, -24, 24], [-35, -32, -24, 24]]) slab(M.sidewalk, x0, x1, z0, z1, 0.14, 2);
  slab(M.alley, -21, 21, -2, 2, 0.06, 4);
  for (const [x0, x1, z0, z1] of [[-50, 50, -42, -38], [-50, 50, 38, 42], [46, 50, -38, 38], [-50, -46, -38, 38], [35, 46, -1, 1], [-46, -35, -1, 1]]) slab(M.alley, x0, x1, z0, z1, 0.04, 4);
  // centre dashes, zebra crossings, manholes
  for (let x = -22; x <= 22; x += 4) for (const z of [-20, 20]) B.box(M.paint, 2, 0.02, 0.16, x, 0.012, z, 0xe8c547);
  for (let z = -14; z <= 14; z += 4) for (const x of [-28, 28]) B.box(M.paint, 0.16, 0.02, 2, x, 0.012, z, 0xe8c547);
  const zebra = (cx, cz, alongX) => { for (let k = -3; k <= 3; k++) alongX ? B.box(M.paint, 2.6, 0.02, 0.5, cx, 0.013, cz + k, 0xeeeeee) : B.box(M.paint, 0.5, 0.02, 2.6, cx + k, 0.013, cz, 0xeeeeee); };
  for (const sz of [-1, 1]) { zebra(0, sz * 20, true); zebra(-22.6, sz * 20, true); zebra(22.6, sz * 20, true); }
  for (const sx of [-1, 1]) { zebra(sx * 28, -14.6, false); zebra(sx * 28, 14.6, false); }
  for (let k = 0; k < 7; k++) {
    const onX = rng() < 0.6, t = (rng() - 0.5) * (onX ? 40 : 26), side = rng() < 0.5 ? -1 : 1;
    const x = onX ? t : side * (26 + rng() * 4), z = onX ? side * (18 + rng() * 4) : t;
    B.add(M.paint, G.manhole, mat4(x, 0.015, z), 0x2b2b2b);
  }
  // lamps along the curbs, trees on the inner sidewalk
  for (const sz of [-1, 1]) {
    for (const x of [-21, -7, 7, 21]) lamp(x, sz * 15.5, 0, sz);
    for (const x of [-17.5, -10.5, 10.5, 17.5]) { tree(x, sz * 15.2, 0.85); B.box(M.paint, 0.9, 0.18, 0.9, x, 0.15, sz * 15.2, 0x8a8a84); }
    for (const x of [-28, -14, 14, 28]) lamp(x, sz * 24.5, 0, -sz);
  }
  for (const sx of [-1, 1]) {
    for (const z of [-6, 6]) lamp(sx * 23.5, z, sx, 0);
    for (const z of [-14, 0, 14]) lamp(sx * 32.5, z, -sx, 0);
  }
  // parked cars in the outer lane
  for (const sz of [-1, 1]) for (const x of shuffle([-17.5, -10.5, 10.5, 17.5]).slice(0, 2)) car(x, sz * 22.9, rng() < 0.5 ? 0 : Math.PI, pick(CAR_COLORS));
  for (const sx of [-1, 1]) for (const z of shuffle([-9, 7]).slice(0, 1 + ri(2))) car(sx * 30.9, z, Math.PI / 2 + (rng() < 0.5 ? 0 : Math.PI), pick(CAR_COLORS));
  // hydrants and bins on the sidewalks
  for (const [x, z] of shuffle([[-14, -15.4], [14, 15.4], [0, 15.4], [0, -15.4], [-21, 25.6], [21, -25.6], [33.6, 7], [-33.6, -7], [22.8, 0], [-22.8, 0]]).slice(0, 6)) {
    if (rng() < 0.5) hydrant(x + 1.4, z); else trashcan(x + 1.4, z);
  }
  // crates in the alleys (breakable)
  for (const sz of [-1, 1]) for (let k = 0; k < 4; k++) {
    const x = Math.round(-44 + rng() * 88), z = sz * (MAPZ - 1);
    crate(x, z, rng() < 0.4); if (rng() < 0.6) crate(x + 1, z, false);
  }
  for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) {
    const z = Math.round(-34 + rng() * 68), x = sx * (MAPX - 1);
    if (Math.abs(z) < 3) continue;
    crate(x, z, rng() < 0.4); if (rng() < 0.6) crate(x, z + 1, false);
  }
  for (const sx of [-1, 1]) { const x = sx * Math.round(9 + rng() * 9), z = rng() < 0.5 ? -1 : 1; crate(x, z, false); crate(x + 1, z, rng() < 0.5); }

  // ---------- boundary wall and the city beyond ----------
  texBox(M.wall, 1, 4, MAPZ * 2 + 2, MAPX + 0.5, 2, 0, 2, 0x9a5a48); texBox(M.wall, 1, 4, MAPZ * 2 + 2, -MAPX - 0.5, 2, 0, 2, 0x9a5a48);
  texBox(M.wall, MAPX * 2 + 2, 4, 1, 0, 2, MAPZ + 0.5, 2, 0x9a5a48); texBox(M.wall, MAPX * 2 + 2, 4, 1, 0, 2, -MAPZ - 0.5, 2, 0x9a5a48);
  addCollider(MAPX, MAPX + 1, -MAPZ - 1, MAPZ + 1, 4); addCollider(-MAPX - 1, -MAPX, -MAPZ - 1, MAPZ + 1, 4);
  addCollider(-MAPX - 1, MAPX + 1, MAPZ, MAPZ + 1, 4); addCollider(-MAPX - 1, MAPX + 1, -MAPZ - 1, -MAPZ, 4);
  const SKY = [0xd8cbb4, 0xb8b8b8, 0xa86a52, 0xc9d3dc, 0x9a8f80, 0xe0d6c4];
  const skyBox = (x, z, w, d) => {
    const h = 10 + rng() * 20, g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(w, d) / 3, uv.getY(i) * h / 3);
    B.add(M.facade, g, mat4(x, h / 2, z), pick(SKY));
  };
  for (let x = -66; x <= 66; x += 9) for (const sz of [-1, 1]) skyBox(x + rng() * 2, sz * (MAPZ + 7 + rng() * 4), 8, 8);
  for (let z = -48; z <= 48; z += 9) for (const sx of [-1, 1]) skyBox(sx * (MAPX + 7 + rng() * 4), z + rng() * 2, 8, 8);
  M.facade.userData.noCast = true;

  // ---------- hiding spots, the nuke and the code ----------
  for (const sz of [-1, 1]) for (let k = 0; k < 3; k++) hides.push({ x: -45 + rng() * 90, z: sz * (MAPZ - 2.2), kind: 'alley', nukeAt: null, nukeAlongX: true });
  for (const sx of [-1, 1]) for (let k = 0; k < 2; k++) hides.push({ x: sx * (MAPX - 2.2), z: -34 + rng() * 68, kind: 'alley', nukeAlongX: false });
  for (const h of hides) if (h.kind === 'alley') h.nukeAt = { x: h.x, z: h.z };
  hides.push({ x: -18 + rng() * 36, z: rng() < 0.5 ? -1.4 : 1.4, kind: 'alley' });
  const freeSpot = (x, z) => !walkBlocked(x, z) && !walkBlocked(x + 0.45, z) && !walkBlocked(x - 0.45, z) && !walkBlocked(x, z + 0.45) && !walkBlocked(x, z - 0.45);
  const insideStore = (x, z) => stores.find(s => x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1);
  const okHides = hides.filter(h => insideStore(h.x, h.z) || freeSpot(h.x, h.z));
  const farFromHouses = (q, d) => houses.every(h => Math.hypot(q.x - h.cx, q.z - h.cz) >= d);
  const nukeOpts = shuffle(okHides.filter(h => h.nukeAt && farFromHouses(h.nukeAt, 16)));
  const nh = nukeOpts[0] || okHides[0];
  const np = nh.nukeAt || nh;
  const nukePos = new THREE.Vector3(np.x, 0, np.z);
  let nukeObj = null, nukeCol = null;
  {
    const g = new THREE.Group();
    const nm = new THREE.MeshStandardMaterial({ color: 0x3d4a35, metalness: 0.5, roughness: 0.6 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 2.2, 14), nm); body.rotation.z = Math.PI / 2;
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.8, 14), nm); nose.rotation.z = -Math.PI / 2; nose.position.x = 1.5;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.47, 0.2, 14), new THREE.MeshStandardMaterial({ color: 0xb8a020 }));
    band.rotation.z = Math.PI / 2; band.position.x = -0.5;
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.9, 0.06), nm); fin.position.set(-1.05, 0, 0);
    const fin2 = fin.clone(); fin2.rotation.x = Math.PI / 2;
    g.add(body, nose, band, fin, fin2);
    g.position.set(np.x, 0.47, np.z);
    g.rotation.y = (nh.nukeAlongX ? 0 : Math.PI / 2) + (rng() < 0.5 ? Math.PI : 0);
    g.traverse(o => { o.castShadow = true; }); scene.add(g);
    nukeObj = g;
    if (nh.nukeAlongX) nukeCol = addCollider(np.x - 1.9, np.x + 1.9, np.z - 0.5, np.z + 0.5, 0.95);
    else nukeCol = addCollider(np.x - 0.5, np.x + 0.5, np.z - 1.9, np.z + 1.9, 0.95);
  }
  const codeOpts = shuffle(okHides.filter(h => h !== nh && Math.hypot(h.x - np.x, h.z - np.z) >= 25 && farFromHouses(h, 10)));
  const ch = codeOpts[0] || okHides.find(h => h !== nh) || { x: 0, z: 40 };
  const codeSpot = { x: ch.x, z: ch.z, kind: ch.kind };

  // ---------- rare spots: a hazard crate with a few rare materials (none, one, two or, rarely, three per map) ----------
  const rareSpots = [];
  {
    const r = rng(), want = r < 0.22 ? 0 : r < 0.67 ? 1 : r < 0.9 ? 2 : 3;
    const opts = shuffle(okHides.filter(h => h.kind !== 'store' && h !== nh && h !== ch && farFromHouses(h, 14) &&
      Math.hypot(h.x - np.x, h.z - np.z) > 8 && Math.hypot(h.x - ch.x, h.z - ch.z) > 6));
    for (const h of opts) {
      if (rareSpots.length >= want) break;
      if (rareSpots.some(s => Math.hypot(s.x - h.x, s.z - h.z) < 20)) continue;
      const c = rareCache(rng);
      rareSpots.push({ x: h.x, z: h.z, kind: c.kind, count: c.count });
    }
    const beamGeo = new THREE.CylinderGeometry(0.35, 0.35, 7, 10, 1, true);
    for (const s of rareSpots) {
      B.box(M.paint, 1.2, 0.08, 0.9, s.x, 0.14, s.z, 0x8a6a3a);                // pallet
      B.box(M.paint, 1.1, 0.62, 0.8, s.x, 0.49, s.z, 0x4a5a32);                // olive crate
      for (const dx of [-0.36, 0, 0.36]) B.box(M.paint, 0.12, 0.64, 0.82, s.x + dx, 0.49, s.z, 0xe8c22a);   // hazard stripes
      addCollider(s.x - 0.6, s.x + 0.6, s.z - 0.45, s.z + 0.45, 0.8);
      const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: PARTS[s.kind].color, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
      beam.position.set(s.x, 3.6, s.z); scene.add(beam);
      s.beam = beam;
    }
  }

  // ---------- path network for the bots: a 3 m lattice over all open ground, plus the house doors ----------
  const inBuilding = (x, z) => houses.some(b => x > b.x0 - 0.7 && x < b.x1 + 0.7 && z > b.z0 - 0.7 && z < b.z1 + 0.7) ||
    stores.some(b => x > b.x0 - 0.7 && x < b.x1 + 0.7 && z > b.z0 - 0.7 && z < b.z1 + 0.7);
  const cand = [];
  for (const h of houses) cand.push([h.doorOut.x, h.doorOut.z, true], [h.gate.x, h.gate.z, true]);
  for (let x = -MAPX + 1.5; x <= MAPX - 1.5; x += 3) for (let z = -MAPZ + 1.5; z <= MAPZ - 1.5; z += 3) cand.push([x, z, false]);
  const raw = [];
  for (const [x, z, isKey] of cand) {
    let ok = null;
    for (let r = 0; r <= 1.2 && !ok; r += 0.4) for (let a = 0; a < 8 && !ok; a++) {
      const px = x + Math.cos(a * Math.PI / 4) * r, pz = z + Math.sin(a * Math.PI / 4) * r;
      if (freeSpot(px, pz) && (isKey || !inBuilding(px, pz))) ok = { x: px, z: pz, adj: [], key: isKey };
      if (r === 0) break;
    }
    if (ok && (isKey || !raw.some(n => Math.hypot(n.x - ok.x, n.z - ok.z) < 1.2))) raw.push(ok);
  }
  for (let i = 0; i < raw.length; i++) for (let j = i + 1; j < raw.length; j++) {
    const a = raw[i], b = raw[j], d = Math.hypot(a.x - b.x, a.z - b.z);
    if (d < (a.key || b.key ? 8 : 6.5) && clearLine(a, b)) { a.adj.push({ i: j, d }); b.adj.push({ i, d }); }
  }
  // keep only the biggest connected network (drops points boxed in behind cars, crates...)
  const comp = new Int32Array(raw.length).fill(-1);
  let bestComp = -1, bestSize = 0;
  for (let s = 0, id = 0; s < raw.length; s++) {
    if (comp[s] >= 0) continue;
    let size = 0; const st = [s]; comp[s] = id;
    while (st.length) { const i = st.pop(); size++; for (const e of raw[i].adj) if (comp[e.i] < 0) { comp[e.i] = id; st.push(e.i); } }
    if (size > bestSize) { bestSize = size; bestComp = id; }
    id++;
  }
  const remap = new Int32Array(raw.length).fill(-1);
  raw.forEach((n, i) => { if (comp[i] === bestComp) { remap[i] = nav.length; nav.push(n); } });
  for (const n of nav) n.adj = n.adj.filter(e => remap[e.i] >= 0).map(e => ({ i: remap[e.i], d: e.d }));

  // ---------- part spawning ----------
  const areas = spawnRects.map(r => Math.max(0, (r[1] - r[0] - 1.4) * (r[3] - r[2] - 1.4)));
  const totalArea = areas.reduce((a, b) => a + b, 0);
  function randStreet(rnd = Math.random) {
    for (let k = 0; k < 40; k++) {
      let t = rnd() * totalArea, i = 0;
      while (i < areas.length - 1 && t > areas[i]) { t -= areas[i]; i++; }
      const r = spawnRects[i];
      const x = r[0] + 0.7 + rnd() * (r[1] - r[0] - 1.4), z = r[2] + 0.7 + rnd() * (r[3] - r[2] - 1.4);
      if (colliderTop(x, z, 0.5) > 0.35 || !freeSpot(x, z)) continue;   // not hugging a wall, fence or prop
      return [x, z];
    }
    return [0, -20];
  }

  finishBlocks(scene);
  B.build(scene);
  return { seed, houses, stores, nukePos, nukeObj, nukeCol, codeSpot, rareSpots, randStreet, dumpsters, hides: okHides, textures: Object.values(T) };
}
