// Hollow Peak, the old town (mine group 6, v2.7): built here in code, board by board, down the valley road from
// the yard. The mercantile and the saloon with their false fronts, a bunkhouse, cabins (one with its roof fallen
// in), the chapel at the end of the street, a water tower, a well, a broken wagon, barrels, graves. Nobody has
// lived here since the mine shut in '81. Every wall stops you and the doorways let you in; the floors and the
// boardwalks are stood on. Also here: the fence nobody sees (where people can walk at all).
import * as THREE from 'three';
import { PZ } from './grid.js';

const PI = Math.PI;
// a seeded random, so the town is the same for everyone in a crew
let seed = 1897;
const rnd = (a = 0, b = 1) => { seed = (seed + 0x6D2B79F5) | 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return a + (((t ^ (t >>> 14)) >>> 0) / 4294967296) * (b - a); };

// the valley road: from the end of the rails down through the town
export const roadX = (z) => (z < 12 ? 0 : 2.2 * Math.sin((z - 12) * 0.07));
export const ROAD_W = 2.2;

// ---- where people can walk: the yard, the town and the slopes just around them; the tunnel's own rock is its fence ----
export const FENCE = { x: 33, z0: 1.6, z1: 74, r: 10, notch: 2.35 };
export function inFence(x, z) {
  if (z < PZ) return true;
  if (z < FENCE.z0) return Math.abs(x) < FENCE.notch;
  const ax = Math.abs(x);
  if (ax > FENCE.x || z > FENCE.z1) return false;
  const cx = FENCE.x - FENCE.r, cz = FENCE.z1 - FENCE.r;
  if (ax > cx && z > cz) return Math.hypot(ax - cx, z - cz) < FENCE.r;
  return true;
}

// ---- the town plan: every building faces the road. Local frame: width w along x, depth d along z, the front at +z ----
// walls: door / win are positions along the wall (its own left to right as seen from outside)
const L = PI / 2, R = -PI / 2;
export const BUILDINGS = [
  { id: 'store', x: -6.8, z: 29, ry: L, w: 8, d: 7, h: 3.6, tint: 0, roof: 'gable', pitch: 0.42, cover: 'shingle',
    front: { door: [0], win: [-2.5, 2.5] }, back: { win: [1.6] }, left: { win: [0] }, right: { win: [-0.8] },
    facade: { h: 6.3, step: true, text: 'MERCANTILE', sub: 'DRY GOODS · HARDWARE · POWDER' }, porch: { d: 2.1, roof: true }, inside: 'store' },
  { id: 'saloon', x: 11.3, z: 30, ry: R, w: 9, d: 8, h: 4.0, tint: 1, roof: 'gable', pitch: 0.38, cover: 'shingle',
    front: { door: [0], win: [-2.9, 2.9] }, back: { door: [3] }, left: { win: [-1.5, 1.5] }, right: { win: [0] },
    facade: { h: 7.4, step: false, text: 'SALOON', sub: 'THE LAST CHANCE' }, porch: { d: 2.1, roof: true }, inside: 'saloon' },
  { id: 'bunk', x: -5.6, z: 43, ry: L, w: 12, d: 6, h: 3.0, tint: 2, roof: 'shed', cover: 'tin',
    front: { door: [-2.5], win: [-4.6, 1, 4.4] }, back: { win: [-3, 3] }, left: { win: [0] }, right: {},
    board: 'MINERS’ BUNKHOUSE', inside: 'bunk' },
  { id: 'cabinA', x: 9.1, z: 41, ry: R, w: 5, d: 5.5, h: 2.8, tint: 0, roof: 'gable', pitch: 0.55, cover: 'shingle',
    front: { door: [-0.9], win: [1.3] }, back: {}, left: { win: [0] }, right: {}, inside: 'cabin', stove: true },
  { id: 'cabinB', x: 7.8, z: 51.5, ry: R, w: 5, d: 5, h: 2.7, tint: 2, roof: 'broken', pitch: 0.55, cover: 'shingle',
    front: { door: [0.8], win: [-1.3] }, back: { win: [0] }, left: {}, right: { win: [0] }, inside: 'wreck' },
  { id: 'cabinC', x: -6.85, z: 56, ry: L, w: 5.5, d: 5.5, h: 2.8, tint: 1, roof: 'gable', pitch: 0.5, cover: 'tin',
    front: { door: [0], win: [-1.7, 1.7] }, back: {}, left: {}, right: { win: [0] }, inside: 'cabin', stove: true },
  { id: 'chapel', x: -1.3, z: 69, ry: PI, w: 6, d: 8, h: 3.4, tint: 2, roof: 'gable', pitch: 0.78, cover: 'shingle', ridgeZ: true,
    front: { door: [0], win: [] }, back: { win: [0] }, left: { win: [-2, 1.4], tall: true }, right: { win: [-1.4, 2], tall: true }, inside: 'chapel', bell: true },
  { id: 'privy', x: -11.5, z: 49, ry: L, w: 1.3, d: 1.3, h: 2.2, tint: 1, roof: 'shed', cover: 'shingle',
    front: { door: [0], narrow: true }, back: {}, left: {}, right: {}, moon: true },
];
// the flattened ground under each building and its porch
export const PADS = BUILDINGS.map(b => {
  const pd = b.porch ? b.porch.d : 0.6, c = Math.cos(b.ry), s = Math.sin(b.ry);
  const hx = b.w / 2 + 0.8, hz = b.d / 2 + 0.6 + pd / 2;
  return { id: b.id, x: b.x + s * pd / 2, z: b.z + c * pd / 2, c, s, hx, hz, R2: (Math.hypot(hx, hz) + 3.2) ** 2, y: 0 };
});
// the water tower, the well and the wagon stand on small flats of their own
PADS.push({ id: 'tower', x: -13.6, z: 36.5, c: 1, s: 0, hx: 2.2, hz: 2.2, R2: 6 ** 2, y: 0 });
PADS.push({ id: 'well', x: 4.7, z: 46.5, c: 1, s: 0, hx: 1.3, hz: 1.3, R2: 5 ** 2, y: 0 });

// what stops you, and what you stand on
export const COLL = [];      // boxes { x, z, c, s, hx, hz, R } and posts { x, z, r }
export const DECKS = [];     // { x, z, c, s, hx, hz, top }
export function deckTop(x, z) {
  let top = -Infinity;
  for (const d of DECKS) {
    const dx = x - d.x, dz = z - d.z;
    if (Math.abs(d.c * dx - d.s * dz) <= d.hx && Math.abs(d.s * dx + d.c * dz) <= d.hz && d.top > top) top = d.top;
  }
  return top;
}
// push a circle (x, z, r) out of everything built
export function pushOut(x, z, r) {
  for (const b of COLL) {
    const dx = x - b.x, dz = z - b.z;
    if (b.r != null) {
      const m = b.r + r, d2 = dx * dx + dz * dz;
      if (d2 < m * m) { const d = Math.sqrt(d2) || 1e-6; x = b.x + (dx || 1e-6) / d * m; z = b.z + dz / d * m; }
      continue;
    }
    if (dx * dx + dz * dz > (b.R + r) * (b.R + r)) continue;
    let lx = b.c * dx - b.s * dz, lz = b.s * dx + b.c * dz;
    const qx = Math.max(-b.hx, Math.min(b.hx, lx)), qz = Math.max(-b.hz, Math.min(b.hz, lz));
    const ex = lx - qx, ez = lz - qz, d2 = ex * ex + ez * ez;
    if (d2 >= r * r) continue;
    if (d2 > 1e-12) { const d = Math.sqrt(d2), p = (r - d) / d; lx += ex * p; lz += ez * p; }
    else {
      const o = [b.hx - lx, lx + b.hx, b.hz - lz, lz + b.hz], m = Math.min(...o);
      if (m === o[0]) lx = b.hx + r; else if (m === o[1]) lx = -b.hx - r; else if (m === o[2]) lz = b.hz + r; else lz = -b.hz - r;
    }
    x = b.x + b.c * lx + b.s * lz; z = b.z - b.s * lx + b.c * lz;
  }
  return [x, z];
}
// is (x, z) inside something built? (for the aim)
export function builtAt(x, z, y) {
  for (const b of COLL) {
    if (b.top != null && y > b.top) continue;
    const dx = x - b.x, dz = z - b.z;
    if (b.r != null) { if (dx * dx + dz * dz < b.r * b.r) return true; continue; }
    if (Math.abs(b.c * dx - b.s * dz) <= b.hx && Math.abs(b.s * dx + b.c * dz) <= b.hz) return true;
  }
  return false;
}

// ---------------- the paint box: textures drawn on canvases ----------------
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function tex(c, rep = true) {
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
// weathered boards standing upright: 8 boards over 1.6 m, grain, knots, gaps and nail heads
function plankTex() {
  const [c, g] = canvas(512, 512);
  for (let b = 0; b < 8; b++) {
    const x = b * 64, l = 150 + rnd(-22, 30);
    g.fillStyle = `rgb(${l + 14},${l + 4},${l - 10})`; g.fillRect(x, 0, 64, 512);
    for (let k = 0; k < 26; k++) { const gx = x + rnd(3, 61); g.fillStyle = `rgba(${rnd() < 0.5 ? '40,30,20' : '235,225,210'},${rnd(0.04, 0.13)})`; g.fillRect(gx, 0, rnd(1, 3), 512); }
    for (let k = 0; k < 2; k++) if (rnd() < 0.6) { g.fillStyle = 'rgba(50,35,22,.45)'; g.beginPath(); g.ellipse(x + rnd(14, 50), rnd(20, 490), rnd(3, 6), rnd(6, 12), 0, 0, 7); g.fill(); }
    // the weather: darker toward the foot of each board, a lighter sun-bleached top
    const gr = g.createLinearGradient(0, 0, 0, 512); gr.addColorStop(0, 'rgba(255,250,240,.06)'); gr.addColorStop(1, 'rgba(30,20,10,.12)');
    g.fillStyle = gr; g.fillRect(x, 0, 64, 512);
    g.fillStyle = 'rgba(18,12,8,.85)'; g.fillRect(x, 0, 3, 512);
    g.fillStyle = 'rgba(30,26,24,.9)'; for (const y of [56, 456]) { g.fillRect(x + 16, y, 4, 4); g.fillRect(x + 44, y + 2, 4, 4); }
  }
  return tex(c);
}
// cedar shingles in rows, a few lost to the wind
function shingleTex() {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#2a2018'; g.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 8; r++) {
    let x = r % 2 ? -16 : 0;
    while (x < 256) {
      const w = rnd(22, 40), l = 120 + rnd(-25, 30);
      if (rnd() > 0.04) {
        g.fillStyle = `rgb(${l + 6},${l - 4},${l - 18})`; g.fillRect(x + 1, r * 32, w - 2, 31);
        g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x + 1, r * 32 + 26, w - 2, 5);
        g.fillStyle = 'rgba(255,240,220,.07)'; g.fillRect(x + 3, r * 32 + 2, 2, 22);
      }
      x += w;
    }
  }
  return tex(c);
}
// corrugated iron gone to rust
function tinTex() {
  const [c, g] = canvas(256, 256);
  for (let x = 0; x < 256; x++) { const k = 0.5 + 0.5 * Math.sin(x / 256 * PI * 2 * 10); const l = 110 + k * 60; g.fillStyle = `rgb(${l},${l * 0.97},${l * 0.93})`; g.fillRect(x, 0, 1, 256); }
  for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(${rnd(110, 160)},${rnd(50, 75)},${rnd(20, 35)},${rnd(0.12, 0.4)})`; g.beginPath(); g.ellipse(rnd(0, 256), rnd(0, 256), rnd(4, 26), rnd(3, 16), rnd(0, 3), 0, 7); g.fill(); }
  for (let i = 0; i < 30; i++) { g.fillStyle = 'rgba(80,40,20,.35)'; g.fillRect(rnd(0, 256), rnd(0, 256), 2, rnd(10, 50)); }
  return tex(c);
}
// rough stone, for the well and the chimneys
function stoneTex() {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#3a3430'; g.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 6; r++) { let x = rnd(-30, 0); while (x < 256) { const w = rnd(30, 60), l = 100 + rnd(-20, 30); g.fillStyle = `rgb(${l},${l - 4},${l - 10})`; g.beginPath(); g.roundRect?.(x + 2, r * 43 + 2, w - 4, 39, 8); if (!g.roundRect) g.rect(x + 2, r * 43 + 2, w - 4, 39); g.fill(); x += w; } }
  return tex(c);
}
// painted lettering on a board, worn by forty winters
function signTex(text, sub, opt = {}) {
  const [c, g] = canvas(1024, 256);
  g.fillStyle = opt.bg || '#6a5440'; g.fillRect(0, 0, 1024, 256);
  for (let i = 0; i < 5; i++) { g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, i * 51 + 49, 1024, 3); }
  g.fillStyle = opt.ink || '#e8dcc0'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `bold ${opt.size || 130}px Georgia, serif`;
  g.fillText(text, 512, sub ? 106 : 128, 980);
  if (sub) { g.font = 'italic 48px Georgia, serif'; g.fillText(sub, 512, 206, 960); }
  // flaking: pale and dark specks, the lettering half gone in places
  for (let i = 0; i < 1300; i++) { g.fillStyle = rnd() < 0.5 ? `rgba(60,45,32,${rnd(0.3, 0.8)})` : `rgba(140,120,96,${rnd(0.2, 0.5)})`; g.fillRect(rnd(0, 1024), rnd(0, 256), rnd(2, 9), rnd(1, 4)); }
  return tex(c, false);
}

// ---------------- the builder: boxes collected per material and merged ----------------
const MAT_KEYS = ['wall0', 'wall1', 'wall2', 'trim', 'floor', 'shingle', 'tin', 'stone', 'iron', 'dark', 'bone'];
function makeMats() {
  const plank = plankTex(), sh = shingleTex(), tn = tinTex(), st = stoneTex();
  const std = (o) => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.92, metalness: 0 }, o));
  return {
    wall0: std({ map: plank, color: 0xb2a089 }), wall1: std({ map: plank, color: 0xa88a6c }), wall2: std({ map: plank, color: 0xb8b2a6 }),
    trim: std({ map: plank, color: 0x6e5440 }), floor: std({ map: plank, color: 0x8c7660 }),
    shingle: std({ map: sh, color: 0xa39586 }), tin: std({ map: tn, color: 0xd0c8c0, roughness: 0.7, metalness: 0.35 }),
    stone: std({ map: st, color: 0xc8c0b8 }), iron: std({ color: 0x34302c, roughness: 0.6, metalness: 0.6 }),
    dark: std({ color: 0x15110d }), bone: std({ color: 0x9a948a, roughness: 1, flatShading: true }),
  };
}
// uv scale per material (metres per texture)
const UVS = { wall0: 1.6, wall1: 1.6, wall2: 1.6, trim: 1.6, floor: 1.6, shingle: 1, tin: 1, stone: 1.4, iron: 1, dark: 1, bone: 1 };
function boxGeo(w, h, d, sc) {
  const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  const ou = rnd(0, 1), ov = rnd(0, 1);
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * dims[f][0] / sc + ou, uv.getY(i) * dims[f][1] / sc + ov); }
  return g;
}
function merge(list) {
  let n = 0;
  const gs = list.map(g => { const x = g.index ? g.toNonIndexed() : g; n += x.attributes.position.count; return x; });
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  let o = 0;
  for (const g of gs) {
    const c = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3);
    if (g.attributes.normal) nor.set(g.attributes.normal.array, o * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
    o += c;
  }
  const m = new THREE.BufferGeometry();
  m.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  m.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  m.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  m.computeBoundingSphere();
  return m;
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1);

class Builder {
  constructor() { this.parts = new Map(MAT_KEYS.map(k => [k, []])); this.M = new THREE.Matrix4(); this.ry = 0; this.y0 = 0; }
  // the frame things are put in: a building's (x, ground y, z, ry), or the world's
  frame(x, y, z, ry) { this.M.compose(_v.set(x, y, z), _q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, ry), _one); this.ry = ry; this.y0 = y; this.fx = x; this.fz = z; }
  geo(key, g, x, y, z, rx = 0, ry = 0, rz = 0) {
    _m.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _one);
    g.applyMatrix4(_m); g.applyMatrix4(this.M);
    this.parts.get(key).push(g);
    return g;
  }
  box(key, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) { return this.geo(key, boxGeo(w, h, d, UVS[key]), x, y, z, rx, ry, rz); }
  cyl(key, r0, r1, h, x, y, z, seg = 10, rx = 0, rz = 0, open = false) {
    const g = new THREE.CylinderGeometry(r0, r1, h, seg, 1, open);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (2 * PI * Math.max(r0, r1)) / UVS[key], uv.getY(i) * h / UVS[key]);
    return this.geo(key, g, x, y, z, rx, 0, rz);
  }
  // a flat triangle in the frame, seen from both sides, with its boards running up
  tri(key, a, b, c) {
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
    const ax = Math.abs(n.x) > Math.abs(n.z) ? 'z' : 'x', sc = UVS[key];
    const pos = [], nor = [], uv = [];
    for (const [p, q, r, s] of [[a, b, c, 1], [a, c, b, -1]]) for (const v of [p, q, r]) { pos.push(v.x, v.y, v.z); nor.push(n.x * s, n.y * s, n.z * s); uv.push(v[ax] / sc, v.y / sc); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    return this.geo(key, g, 0, 0, 0);
  }
  // what stops you: a box in the frame (local centre x, z; half sizes; turned by ry more), or a post
  coll(x, z, hx, hz, ry = 0, top) {
    _v.set(x, 0, z).applyMatrix4(this.M);
    const a = this.ry + ry;
    COLL.push({ x: _v.x, z: _v.z, c: Math.cos(a), s: Math.sin(a), hx, hz, R: Math.hypot(hx, hz), top: top != null ? this.y0 + top : undefined });
  }
  post(x, z, r) { _v.set(x, 0, z).applyMatrix4(this.M); COLL.push({ x: _v.x, z: _v.z, r }); }
  deck(x, z, hx, hz, top) {
    _v.set(x, 0, z).applyMatrix4(this.M);
    DECKS.push({ x: _v.x, z: _v.z, c: Math.cos(this.ry), s: Math.sin(this.ry), hx, hz, top: this.y0 + top });
  }
  meshes(mats) {
    const out = [];
    for (const [k, list] of this.parts) {
      if (!list.length) continue;
      const m = new THREE.Mesh(merge(list), mats[k]);
      m.castShadow = true; m.receiveShadow = true;
      out.push(m);
    }
    return out;
  }
}

// ---------------- a building ----------------
const T = 0.12;          // wall thickness
// the pieces of a wall of length len and height h around its openings: [{ u0, u1, y0, y1 }]
export function wallPieces(len, h, ops) {
  const out = [], list = [...ops].sort((a, b) => a.a - b.a);
  let u = -len / 2;
  for (const o of list) {
    if (o.a > u + 0.01) out.push({ u0: u, u1: o.a, y0: 0, y1: h });
    if (o.y0 > 0.01) out.push({ u0: o.a, u1: o.b, y0: 0, y1: o.y0 });
    if (o.y1 < h - 0.01) out.push({ u0: o.a, u1: o.b, y0: o.y1, y1: h });
    u = o.b;
  }
  if (u < len / 2 - 0.01) out.push({ u0: u, u1: len / 2, y0: 0, y1: h });
  return out;
}
function openings(spec, tall) {
  const ops = [];
  for (const c of spec.door || []) { const hw = spec.narrow ? 0.36 : 0.56; ops.push({ a: c - hw, b: c + hw, y0: 0, y1: 2.15, door: true, c }); }
  for (const c of spec.win || []) ops.push({ a: c - 0.5, b: c + 0.5, y0: tall || spec.tall ? 0.95 : 1.0, y1: tall || spec.tall ? 2.75 : 2.0, c });
  return ops;
}
function building(B, b, y) {
  B.frame(b.x, y, b.z, b.ry);
  const wall = 'wall' + b.tint, w = b.w, d = b.d, h = b.h, fh = b.facade ? b.facade.h : h;
  // the four walls: front (+z), back (-z), left (-x), right (+x). u runs left to right as seen from outside.
  const sides = [
    { key: 'front', len: w, hh: fh, place: (u, yc, l, hh) => B.box(wall, l, hh, T, u, yc, d / 2), coll: (u, l) => B.coll(u, d / 2, l / 2, T / 2), at: (u) => [u, d / 2], n: [0, 1] },
    { key: 'back', len: w, hh: h, place: (u, yc, l, hh) => B.box(wall, l, hh, T, -u, yc, -d / 2), coll: (u, l) => B.coll(-u, -d / 2, l / 2, T / 2), at: (u) => [-u, -d / 2], n: [0, -1] },
    { key: 'left', len: d, hh: h, place: (u, yc, l, hh) => B.box(wall, T, hh, l, -w / 2, yc, u), coll: (u, l) => B.coll(-w / 2, u, T / 2, l / 2), at: (u) => [-w / 2, u], n: [-1, 0] },
    { key: 'right', len: d, hh: h, place: (u, yc, l, hh) => B.box(wall, T, hh, l, w / 2, yc, -u), coll: (u, l) => B.coll(w / 2, -u, T / 2, l / 2), at: (u) => [w / 2, -u], n: [1, 0] },
  ];
  for (const s of sides) {
    const spec = b[s.key] || {}, ops = openings(spec);
    for (const p of wallPieces(s.len, s.hh, ops)) {
      const l = p.u1 - p.u0, uc = (p.u0 + p.u1) / 2;
      s.place(uc, p.y0 + (p.y1 - p.y0) / 2, l, p.y1 - p.y0);
      if (p.y0 < 0.01) s.coll(uc, l);
    }
    // frames round the openings, boards over some windows, the doors hanging open
    for (const o of ops) {
      const [nx, nz] = s.n, A0 = s.at(o.a), A1 = s.at(o.b), ow = o.b - o.a, oh = o.y1 - o.y0;
      const ex = (A1[0] - A0[0]) / ow, ez = (A1[1] - A0[1]) / ow;          // along the wall
      const yaw = Math.atan2(-ez, ex);                                     // turns a box's x axis along the wall
      const P = (u, out = 0.07) => { const p = s.at(u); return [p[0] + nx * out, p[1] + nz * out]; };
      let p = P(o.a - 0.04); B.box('trim', 0.08, oh + 0.08, 0.04, p[0], o.y0 + oh / 2, p[1], 0, yaw);
      p = P(o.b + 0.04); B.box('trim', 0.08, oh + 0.08, 0.04, p[0], o.y0 + oh / 2, p[1], 0, yaw);
      p = P(o.c); B.box('trim', ow + 0.16, 0.08, 0.04, p[0], o.y1 + 0.04, p[1], 0, yaw);
      if (!o.door) {
        B.box('trim', ow + 0.2, 0.06, 0.07, p[0], o.y0 - 0.03, p[1], 0, yaw);
        // the panes are long gone; half the windows were boarded up when the town left
        if (rnd() < 0.5) for (let k = 0; k < 2; k++) {
          const q = P(o.c, 0.11);
          B.box('trim', ow + 0.3, 0.14, 0.03, q[0], o.y0 + oh / 2 + (k - 0.5) * 0.35, q[1], 0, yaw, (k ? 1 : -1) * rnd(0.12, 0.32));
        }
      } else if (rnd() < 0.8) {
        // the door, hanging open on one hinge, swung into the room
        const left = rnd() < 0.5, th = rnd(1.1, 1.9), dw = ow - 0.04;
        const H = P(left ? o.a : o.b, -0.1), e = left ? [ex, ez] : [-ex, -ez];
        const D = [Math.cos(th) * e[0] - Math.sin(th) * nx, Math.cos(th) * e[1] - Math.sin(th) * nz];
        B.box('trim', dw, 2.08, 0.05, H[0] + D[0] * dw / 2, 1.06, H[1] + D[1] * dw / 2, 0, Math.atan2(-D[1], D[0]));
      }
    }
  }
  // corner posts
  for (const [x, z] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]]) B.box('trim', 0.18, (z > 0 ? fh : h) + 0.02, 0.18, x, (z > 0 ? fh : h) / 2, z);
  // the floor
  B.box('floor', w - 0.1, 0.1, d - 0.1, 0, 0.07, 0);
  B.deck(0, 0, w / 2 - 0.05, d / 2 - 0.05, 0.12);
  // the roof
  roof(B, b);
  // the false front: a cap along the top, a stepped crown and the painted name
  if (b.facade) {
    const f = b.facade;
    B.box('trim', w + 0.36, 0.14, 0.24, 0, fh + 0.05, d / 2);
    if (f.step) { B.box(wall, w * 0.36, 0.55, T, 0, fh + 0.3, d / 2); B.box('trim', w * 0.36 + 0.2, 0.12, 0.22, 0, fh + 0.6, d / 2); }
    const sg = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.86, w * 0.86 / 4), new THREE.MeshStandardMaterial({ map: signTex(f.text, f.sub), roughness: 0.9 }));
    _v.set(0, h + 0.35 + (fh - h - 0.5) / 2, d / 2 + 0.075).applyMatrix4(B.M);
    sg.position.copy(_v); sg.rotation.y = b.ry; sg.castShadow = false; sg.receiveShadow = true;
    B.signs.push(sg);
  }
  if (b.board) {
    const sg = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 0.7), new THREE.MeshStandardMaterial({ map: signTex(b.board, null, { size: 110, bg: '#5a4636' }), roughness: 0.9 }));
    _v.set(-0.8, 2.6, d / 2 + 0.08).applyMatrix4(B.M);
    sg.position.copy(_v); sg.rotation.y = b.ry; B.signs.push(sg);
  }
  // the porch: a boardwalk along the front, posts and a little roof
  if (b.porch) {
    const pd = b.porch.d, z0 = d / 2 + pd / 2;
    B.box('floor', w + 0.3, 0.2, pd, 0, 0.1, z0);
    B.deck(0, z0, w / 2 + 0.15, pd / 2, 0.22);
    for (let x = -w / 2; x <= w / 2 + 0.01; x += w / 3) { B.box('trim', 0.13, 2.9, 0.13, x, 1.45 + 0.2, d / 2 + pd - 0.12); B.post(x, d / 2 + pd - 0.12, 0.09); }
    if (b.porch.roof) {
      const y1 = Math.min(h - 0.1, 3.3), drop = 0.35, len = Math.hypot(pd + 0.1, drop);
      B.box(b.cover, w + 0.5, 0.06, len, 0, y1 - drop / 2 + 0.2, d / 2 + (pd + 0.1) / 2, Math.atan2(drop, pd + 0.1));
      B.box('trim', w + 0.2, 0.12, 0.12, 0, y1 - drop + 0.12, d / 2 + pd - 0.12);
    }
  }
  if (b.moon) { B.box('dark', 0.16, 0.16, 0.02, 0, 1.85, d / 2 + 0.07, 0, 0, 0.785); }
  inside(B, b);
  if (b.stove) {
    B.box('iron', 0.6, 0.7, 0.5, w / 2 - 0.6, 0.47, -d / 2 + 0.6); B.coll(w / 2 - 0.6, -d / 2 + 0.6, 0.32, 0.27);
    const top = h + (b.roof === 'gable' ? 0.6 * Math.tan(b.pitch) : 0) + 0.8;   // just through the roof by the eave
    B.cyl('iron', 0.08, 0.08, top - 0.8, w / 2 - 0.6, 0.8 + (top - 0.8) / 2, -d / 2 + 0.6, 8);
    B.cyl('iron', 0.13, 0.13, 0.08, w / 2 - 0.6, top, -d / 2 + 0.6, 8);
  }
  if (b.bell) bell(B, b);
}
function roof(B, b) {
  const w = b.w, d = b.d, h = b.h, o = 0.35, cov = b.cover, wall = 'wall' + b.tint;
  if (b.roof === 'shed') {
    const rise = Math.max(0.5, d * 0.12), len = Math.hypot(d + 2 * o, rise * (d + 2 * o) / d), a = Math.atan2(rise, d);
    B.box(cov, w + 2 * o, 0.07, len, 0, h + rise / 2 + 0.04, 0, -a);
    for (const x of [-w / 2, w / 2]) B.tri(wall, new THREE.Vector3(x, h, -d / 2), new THREE.Vector3(x, h, d / 2), new THREE.Vector3(x, h + rise, d / 2));
    B.box(wall, w, rise, T, 0, h + rise / 2, d / 2);
    return;
  }
  // a gable: the ridge runs along x (or along z for the chapel, whose gable end is its front)
  const p = b.pitch;
  if (b.ridgeZ) {
    const rh = (w / 2) * Math.tan(p), sl = (w / 2 + o) / Math.cos(p);
    for (const s of [-1, 1]) B.box(cov, sl, 0.08, d + 2 * o, s * (w / 2 + o) / 2, h + rh - (w / 2 + o) / 2 * Math.tan(p) + 0.05, 0, 0, 0, -s * p);
    B.box('trim', 0.14, 0.14, d + 2 * o, 0, h + rh + 0.06, 0);
    for (const z of [-d / 2, d / 2]) B.tri(wall, new THREE.Vector3(-w / 2, h, z), new THREE.Vector3(w / 2, h, z), new THREE.Vector3(0, h + rh, z));
    return;
  }
  const rh = (d / 2) * Math.tan(p), sl = (d / 2 + o) / Math.cos(p);
  const slab = (s) => B.box(cov, w + 2 * o, 0.08, sl, 0, h + rh - (d / 2 + o) / 2 * Math.tan(p) + 0.05, s * (d / 2 + o) / 2, s * p);
  if (b.roof === 'broken') {
    // the back half still holds; the front half fell in: a few battens left, boards hanging down into the room
    slab(-1);
    for (let k = 0; k < 4; k++) {
      const x = -w / 2 + 0.4 + k * (w - 0.8) / 3;
      B.box('trim', 0.1, 0.1, sl * (k === 2 ? 0.45 : 1), x, h + rh - (d / 2 + o) / 2 * Math.tan(p) * (k === 2 ? 0.5 : 1), (d / 2 + o) / 2 * (k === 2 ? 0.45 : 1), p);
    }
    for (let k = 0; k < 5; k++) B.box(cov, rnd(0.6, 1.4), 0.05, rnd(1.2, 2.2), rnd(-w / 2 + 0.8, w / 2 - 0.8), rnd(0.25, 1.2), rnd(-0.6, d / 2 - 0.8), rnd(-0.9, 0.9), rnd(0, 3), rnd(-0.5, 0.5));
  } else { slab(1); slab(-1); }
  B.box('trim', w + 2 * o, 0.14, 0.14, 0, h + rh + 0.06, 0);
  for (const x of [-w / 2, w / 2]) B.tri(wall, new THREE.Vector3(x, h, -d / 2), new THREE.Vector3(x, h, d / 2), new THREE.Vector3(x, h + rh, 0));
}
function inside(B, b) {
  const w = b.w, d = b.d;
  const table = (x, z, ry = 0) => {
    B.box('trim', 1.1, 0.06, 0.7, x, 0.78, z, 0, ry); for (const [a, c] of [[-0.45, -0.28], [0.45, -0.28], [-0.45, 0.28], [0.45, 0.28]]) B.box('trim', 0.06, 0.66, 0.06, x + a * Math.cos(ry) + c * Math.sin(ry), 0.45, z - a * Math.sin(ry) + c * Math.cos(ry));
    B.coll(x, z, 0.55, 0.35, ry);
  };
  const crate = (x, z, s = 0.6, ry = rnd(0, 1)) => { B.box('wall1', s, s, s, x, 0.12 + s / 2, z, 0, ry); B.coll(x, z, s / 2, s / 2, ry); };
  const barrel = (x, z) => { B.cyl('wall0', 0.3, 0.27, 0.85, x, 0.55, z, 12); B.cyl('iron', 0.305, 0.305, 0.05, x, 0.35, z, 12); B.cyl('iron', 0.305, 0.305, 0.05, x, 0.78, z, 12); B.post(x, z, 0.32); };
  switch (b.inside) {
    case 'store':
      B.box('trim', w * 0.55, 1.0, 0.6, 0, 0.6, -d / 2 + 2.0); B.coll(0, -d / 2 + 2.0, w * 0.275, 0.3);
      for (const y of [0.8, 1.45, 2.1]) B.box('trim', w - 0.6, 0.04, 0.4, 0, y, -d / 2 + 0.3);
      for (const x of [-w / 2 + 0.35, 0, w / 2 - 0.35]) B.box('trim', 0.06, 2.2, 0.4, x, 1.2, -d / 2 + 0.3);
      B.coll(0, -d / 2 + 0.3, w / 2 - 0.3, 0.22);
      crate(-w / 2 + 0.7, d / 2 - 1.2); crate(-w / 2 + 0.8, d / 2 - 1.9, 0.5); barrel(w / 2 - 0.7, d / 2 - 1.0);
      break;
    case 'saloon':
      B.box('trim', w * 0.62, 1.1, 0.6, -w * 0.12, 0.65, -d / 2 + 2.1); B.box('trim', w * 0.64, 0.06, 0.75, -w * 0.12, 1.22, -d / 2 + 2.1);
      B.coll(-w * 0.12, -d / 2 + 2.1, w * 0.31, 0.32);
      B.box('trim', w * 0.7, 0.04, 0.35, -w * 0.12, 1.5, -d / 2 + 0.25); B.box('trim', w * 0.7, 0.04, 0.35, -w * 0.12, 2.1, -d / 2 + 0.25);
      for (const [x, z] of [[-2.2, 1.6], [1.8, 1.2]]) {
        B.cyl('trim', 0.45, 0.45, 0.05, x, 0.8, z, 14); B.cyl('trim', 0.05, 0.05, 0.68, x, 0.45, z, 6); B.post(x, z, 0.47);
      }
      B.box('trim', 0.42, 0.05, 0.42, -1.4, 0.2, 2.3, 0.2, 0.7, 1.45);   // a chair on its side
      barrel(w / 2 - 0.6, -d / 2 + 0.6); barrel(w / 2 - 1.25, -d / 2 + 0.55);
      break;
    case 'bunk':
      for (let k = 0; k < 4; k++) {
        const x = -w / 2 + 1.3 + k * 2.6, z = -d / 2 + 1.1;
        for (const y of [0.45, 1.45]) B.box('trim', 0.9, 0.08, 1.9, x, y, z);
        for (const [a, c] of [[-0.42, -0.92], [0.42, -0.92], [-0.42, 0.92], [0.42, 0.92]]) B.box('trim', 0.08, 1.9, 0.08, x + a, 0.95 + 0.12, z + c);
        B.coll(x, z, 0.47, 0.98);
      }
      table(0, d / 2 - 1.5, 0.2);
      break;
    case 'cabin':
      table(-w / 2 + 1.3, d / 2 - 1.5, 0.3);
      B.box('trim', 0.9, 0.35, 1.9, -w / 2 + 0.6, 0.35, -d / 2 + 1.1); B.coll(-w / 2 + 0.6, -d / 2 + 1.1, 0.47, 0.97);
      crate(w / 2 - 0.6, d / 2 - 0.9, 0.5);
      break;
    case 'wreck':
      crate(-w / 2 + 0.7, -d / 2 + 0.7, 0.55);
      break;
    case 'chapel':
      for (let k = 0; k < 4; k++) for (const s of [-1, 1]) {
        const x = s * 1.5, z = d / 2 - 2.0 - k * 1.25;
        B.box('trim', 1.9, 0.06, 0.4, x, 0.5, z); B.box('trim', 1.9, 0.45, 0.05, x, 0.8, z - 0.2);
        for (const a of [-0.85, 0.85]) B.box('trim', 0.06, 0.45, 0.4, x + a, 0.3, z);
        B.coll(x, z - 0.05, 0.97, 0.25);
      }
      B.box('trim', 1.4, 0.9, 0.6, 0, 0.55, -d / 2 + 0.9); B.coll(0, -d / 2 + 0.9, 0.72, 0.32);
      break;
  }
}
function bell(B, b) {
  // the bell cote on the front of the chapel's ridge, a bell still in it
  const w = b.w, d = b.d, h = b.h, rh = (w / 2) * Math.tan(b.pitch), y0 = h + rh - 0.2, z = d / 2 - 0.6;
  for (const [x, zz] of [[-0.45, z - 0.45], [0.45, z - 0.45], [-0.45, z + 0.45], [0.45, z + 0.45]]) B.box('trim', 0.12, 1.4, 0.12, x, y0 + 0.7, zz);
  B.box('trim', 1.15, 0.1, 1.15, 0, y0 + 1.42, z);
  const cap = B.geo('shingle', new THREE.ConeGeometry(0.9, 0.9, 4, 1), 0, y0 + 1.9, z, 0, PI / 4, 0);
  void cap;
  B.geo('iron', new THREE.CylinderGeometry(0.14, 0.3, 0.42, 12, 1, true), 0, y0 + 1.05, z);
  B.box('trim', 0.06, 0.9, 0.06, 0, y0 + 2.6, z); B.box('trim', 0.45, 0.06, 0.06, 0, y0 + 2.75, z);
}

// ---------------- the rest of the town ----------------
function waterTower(B, y) {
  B.frame(-13.6, y, 36.5, 0.3);
  const s = 1.35, top = 6.0;
  for (const [x, z] of [[-s, -s], [s, -s], [-s, s], [s, s]]) { B.box('trim', 0.24, top, 0.24, x, top / 2, z); B.post(x, z, 0.16); }
  // cross bracing: an X on each side, low and high
  const bl = Math.hypot(2 * s, 2.6), ba = Math.atan2(2.6, 2 * s);
  for (const yy of [1.6, 4.4]) for (const sg of [-1, 1]) for (const f of [-1, 1]) {
    B.box('trim', bl, 0.14, 0.06, 0, yy, f * (s + 0.05), 0, 0, sg * ba);
    B.box('trim', 0.06, 0.14, bl, f * (s + 0.05), yy, 0, sg * ba, 0, 0);
  }
  B.box('floor', 3.6, 0.14, 3.6, 0, top + 0.07, 0);
  B.cyl('wall2', 1.75, 1.75, 2.7, 0, top + 1.5, 0, 18);
  for (const yy of [0.5, 1.4, 2.3]) B.geo('iron', new THREE.TorusGeometry(1.77, 0.035, 5, 28), 0, top + 0.15 + yy, 0, PI / 2);
  B.geo('shingle', new THREE.ConeGeometry(2.05, 1.1, 18, 1), 0, top + 3.4, 0);
  // the spout, swung down and left that way
  B.box('trim', 0.2, 0.2, 2.2, 1.5, top - 0.2, 1.1, 0.9, 0.5);
}
function well(B, y) {
  B.frame(4.7, y, 46.5, 0.4);
  B.cyl('stone', 0.78, 0.82, 0.75, 0, 0.375, 0, 16, 0, 0, true);
  B.cyl('dark', 0.66, 0.66, 0.05, 0, 0.55, 0, 16);
  for (const x of [-0.85, 0.85]) B.box('trim', 0.12, 1.9, 0.12, x, 0.95, 0);
  B.box('trim', 1.9, 0.1, 0.1, 0, 1.75, 0);
  for (const s of [-1, 1]) B.box('shingle', 2.1, 0.05, 0.85, 0, 2.05, s * 0.32, s * 0.6);
  B.cyl('trim', 0.09, 0.09, 1.5, 0, 1.55, 0, 8, 0, PI / 2);
  B.cyl('iron', 0.14, 0.12, 0.25, 0.12, 0.95, 0.05, 8);           // the bucket
  B.post(0, 0, 0.88);
}
function wagon(B, x, z, ry, y) {
  B.frame(x, y, z, ry);
  const tilt = -0.17;   // one wheel gone (front right): it lists to that side
  B.box('wall1', 1.25, 0.08, 2.9, 0, 0.62, 0, 0, 0, tilt);
  for (const s of [-1, 1]) B.box('wall1', 0.06, 0.38, 2.9, s * 0.62, 0.81 + s * 0.62 * Math.sin(tilt), 0, 0, 0, tilt);
  B.box('wall1', 1.25, 0.38, 0.06, 0.02, 0.81, -1.45, 0, 0, tilt);
  const wheel = (wx, wz, r, ang = 0) => {
    B.geo('iron', new THREE.TorusGeometry(r, 0.035, 5, 20), wx, r, wz, 0, PI / 2 + ang, 0);
    for (let k = 0; k < 6; k++) B.box('trim', 0.04, r * 2 - 0.05, 0.04, wx, r, wz, k * PI / 6, ang, 0);
    B.cyl('trim', 0.08, 0.08, 0.16, wx, r, wz, 8, 0, PI / 2);
  };
  wheel(-0.68, -0.95, 0.5); wheel(0.68, -0.95, 0.5); wheel(-0.68, 1.0, 0.42);
  B.geo('iron', new THREE.TorusGeometry(0.42, 0.035, 5, 20), 1.0, 0.06, 1.35, PI / 2, 0, 0);   // the lost wheel, flat in the dirt
  B.box('trim', 0.08, 0.08, 2.0, 0, 0.18, 2.3, -0.08, 0, 0);                                    // the tongue, down
  B.coll(0, 0, 0.75, 1.5);
}
function deadTree(B, x, z, y, s) {
  B.frame(x, y, z, rnd(0, 6));
  B.cyl('bone', 0.12 * s, 0.22 * s, 4.2 * s, 0, 2.1 * s, 0, 7);
  for (let k = 0; k < 5; k++) {
    const a = rnd(0, 6.28), yy = rnd(1.6, 3.8) * s, l = rnd(0.9, 1.8) * s;
    B.geo('bone', new THREE.CylinderGeometry(0.03 * s, 0.07 * s, l, 5), Math.sin(a) * l * 0.4, yy + l * 0.3, Math.cos(a) * l * 0.4, Math.cos(a) * 0.9, 0, -Math.sin(a) * 0.9);
  }
  B.post(0, 0, 0.24 * s);
}
function graves(B, gh) {
  for (let k = 0; k < 7; k++) {
    const x = 4.0 + (k % 4) * 1.4 + rnd(-0.2, 0.2), z = 66 + Math.floor(k / 4) * 2.2 + rnd(-0.3, 0.3);
    B.frame(x, gh(x, z), z, rnd(-0.15, 0.15) + PI);
    const lean = rnd(-0.18, 0.18);
    B.box('wall2', 0.08, 1.0, 0.06, 0, 0.45, 0, 0, 0, lean); B.box('wall2', 0.5, 0.08, 0.06, 0, 0.68, 0, 0, 0, lean);
    for (let r = 0; r < 4; r++) B.geo('bone', new THREE.DodecahedronGeometry(rnd(0.09, 0.15)), rnd(-0.3, 0.3), 0.03, -0.3 - r * 0.38);   // stones along the mound
  }
  // a picket fence round them, half down
  B.frame(0, 0, 0, 0);
  for (let k = 0; k < 18; k++) {
    if (rnd() < 0.25) continue;
    const x = 3.1 + k * 0.38, z = 64.6;
    B.box('wall2', 0.07, 0.9, 0.025, x, gh(x, z) + 0.42, z, 0, 0, rnd() < 0.15 ? rnd(-0.8, 0.8) : 0);
  }
}
function townSign(B, gh, mats) {
  const x = 4.4, z = 18.5;
  B.frame(x, gh(x, z), z, -0.35);
  for (const px of [-1.1, 1.1]) { B.box('trim', 0.14, 2.5, 0.14, px, 1.25, 0); B.post(px, 0, 0.1); }
  const sg = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.95, 0.06), [0, 0, 0, 0, 1, 0].map(i => (i ? new THREE.MeshStandardMaterial({ map: townTex(), roughness: 0.9 }) : mats.trim)));
  _v.set(0, 1.95, 0.08).applyMatrix4(B.M); sg.position.copy(_v); sg.rotation.y = -0.35 + PI; sg.rotation.z = 0.04; sg.castShadow = true;
  return sg;
}
function townTex() {
  const [c, g] = canvas(1024, 384);
  g.fillStyle = '#6a5440'; g.fillRect(0, 0, 1024, 384);
  g.fillStyle = '#ece0c4'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = 'bold 150px Georgia, serif'; g.fillText('HOLLOW PEAK', 512, 130, 960);
  g.font = 'italic 70px Georgia, serif'; g.fillText('pop. 312', 430, 290);
  // somebody came by with chalk
  g.strokeStyle = 'rgba(245,240,225,.9)'; g.lineWidth = 9; g.beginPath(); g.moveTo(330, 300); g.lineTo(540, 272); g.stroke();
  g.font = '86px "Special Elite", Georgia, serif'; g.fillStyle = 'rgba(245,240,225,.92)'; g.fillText('0', 640, 286);
  for (let i = 0; i < 1500; i++) { g.fillStyle = rnd() < 0.5 ? `rgba(60,45,32,${rnd(0.3, 0.8)})` : `rgba(140,120,96,${rnd(0.2, 0.5)})`; g.fillRect(rnd(0, 1024), rnd(0, 384), rnd(2, 9), rnd(1, 4)); }
  return tex(c, false);
}
function barricade(B, gh) {
  const z = 72.6, x = roadX(z);
  B.frame(x, gh(x, z), z, 0.05);
  for (const s of [-1.6, 1.6]) for (const a of [-1, 1]) B.box('trim', 0.08, 1.2, 0.08, s, 0.55, a * 0.2, a * 0.35);
  B.box('wall2', 4.2, 0.26, 0.05, 0, 1.0, 0); B.box('wall2', 4.2, 0.18, 0.05, 0, 0.6, 0.02, 0, 0, 0.06);
}
function hitchRail(B, gh) {
  // beside the saloon's steps, not across them
  const z = 26.6, x = 4.55;
  B.frame(x, gh(x, z), z, 0);
  for (const zz of [-1.2, 1.2]) { B.box('trim', 0.12, 1.05, 0.12, 0, 0.52, zz); B.post(0, zz, 0.08); }
  B.box('trim', 0.1, 0.1, 2.8, 0, 1.0, 0);
}
function yardStuff(B, gh) {
  const put = (fn, x, z, ...a) => { B.frame(x, gh(x, z), z, rnd(0, 6)); fn(...a); };
  const barrel = () => { B.cyl('wall0', 0.3, 0.27, 0.85, 0, 0.43, 0, 12); B.cyl('iron', 0.305, 0.305, 0.05, 0, 0.22, 0, 12); B.cyl('iron', 0.305, 0.305, 0.05, 0, 0.66, 0, 12); B.post(0, 0, 0.32); };
  const crate = (s) => { B.box('wall1', s, s, s, 0, s / 2, 0); B.coll(0, 0, s / 2, s / 2); };
  put(barrel, 6.6, 25.9); put(barrel, 6.4, 26.6); put(crate, -2.7, 33.8, 0.7); put(crate, -2.6, 24.4, 0.55); put(barrel, -1.7, 47.6);
  put(crate, 13.6, 45.1, 0.6); put(barrel, -9.4, 60.3); put(crate, 10.9, 56.6, 0.65);
  // a broken rail fence along the back of the cabins
  B.frame(0, 0, 0, 0);
  for (let k = 0; k < 9; k++) {
    const x = 14.5 + rnd(-0.2, 0.2), z = 36 + k * 2.4, y = gh(x, z);
    B.box('trim', 0.12, 1.2, 0.12, x, y + 0.6, z, 0, 0, rnd(-0.15, 0.15));
    if (rnd() < 0.7) B.box('trim', 0.07, 0.1, 2.4, x, y + 0.95 - (rnd() < 0.3 ? 0.5 : 0), z + 1.2, rnd(-0.2, 0.2));
  }
}

// build it all: returns { group, signs } and fills COLL and DECKS. gh = the ground height (pads already flat)
export function buildVillage(scene, gh) {
  seed = 1897;
  COLL.length = 0; DECKS.length = 0;
  const mats = makeMats();
  const B = new Builder();
  B.signs = [];
  for (const b of BUILDINGS) building(B, b, gh(b.x, b.z));
  waterTower(B, gh(-13.6, 36.5));
  well(B, gh(4.7, 46.5));
  wagon(B, -3.0, 36.8, 0.35, gh(-3.0, 36.8));
  for (const [x, z, s] of [[-15.5, 60, 1.1], [14.2, 61.5, 0.9], [16.5, 33, 1.2], [-17.5, 26, 0.8]]) deadTree(B, x, z, gh(x, z), s);
  graves(B, gh);
  hitchRail(B, gh);
  barricade(B, gh);
  yardStuff(B, gh);
  const sign = townSign(B, gh, mats);
  const group = new THREE.Group();
  for (const m of B.meshes(mats)) group.add(m);
  for (const s of B.signs) group.add(s);
  group.add(sign);
  scene.add(group);
  return { group };
}
