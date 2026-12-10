// The map (v0.6.14, remaster part 4). One seed builds the same world on every screen:
// - islands of four kinds, each with a coastline of its own: palm islands (wide beaches, hills, a sheltered
//   bay), rocky islands (cliffs all round except a cove with a beach), sandbars and sea stacks;
// - plants and rocks, instanced (cheap): palms and grass that sway, bushes, cypresses, boulders, driftwood;
// - places to find (POIS): a lighthouse, a jetty with huts, an old fort, a stranded wreck; buoys and gulls;
// - SHORE: the ground heights baked into a texture for the sea shader (shallows, sand under the water, surf)
//   and for the maps.
// groundHeight(x, z, y) is the one ground for walking, ships running aground, shots and the AI. Buildings, the
// jetty, the wreck, palm trunks and big boulders are "solids" in it: a turned box or a round post with a top
// (and an underside: pass y, the height you're at, and you can swim under the jetty).
import * as THREE from 'three';
import { G, mulberry32, MAP_HALF } from './state.js';
import { waveHeightFast } from './ocean.js';

export const ISLANDS = [];     // { kind, name, x, z, r (coast radius, roughly), h (top), box (half size of its area), solids }
export const POIS = [];        // { kind, name, icon, x, z }
export const SHORE = { tex: null, data: null, res: 1024, x0: -(MAP_HALF + 100), size: 2 * (MAP_HALF + 100), lo: -16, span: 20 };
// Part 9b: what can be broken (mapdamage.js does the breaking). parts = fort wall segments, the fort tower, huts,
// the keeper's house; trees = palms and cypresses (they fall over); bushes (they get flattened). Each has an id
// that is the same on every screen (same seed, same order), so the host only sends ids.
export const BREAK = { parts: [], trees: [], bushes: [], rubble: null };
const TIME = { value: 0 };
const anim = { beam: null, buoys: [], boats: [], flags: [], gulls: null, flock: [], grass: null, grassN: 0, bushes: null, bushN: 0 };

// ---------- noise (deterministic, the same on every screen) ----------
function hash(i, j, s) {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x, z, s) {
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(i, j, s), b = hash(i + 1, j, s), c = hash(i, j + 1, s), d = hash(i + 1, j + 1, s);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}
function fbm(x, z, s, oct = 3) { let t = 0, a = 0.5, f = 1; for (let k = 0; k < oct; k++) { t += noise(x * f, z * f, s + k * 17) * a; a *= 0.5; f *= 2.03; } return t; }
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const angd = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

// ---------- island shapes ----------
function makeIsland(kind, x, z, r, h, rnd) {
  const amps = kind === 'stack' ? [0.12, 0.08] : kind === 'sand' ? [0.2, 0.1, 0.05] : [0.14, 0.1, 0.06, 0.04, 0.025];
  const waves = amps.map((a, i) => [a * (0.6 + rnd() * 0.8), i + 2, rnd() * 6.283]);
  const isl = { kind, x, z, r, h, seed: (rnd() * 1e6) | 0, waves, solids: [], name: '', beach: 0.74 + rnd() * 0.08 };
  if (kind === 'palm' || kind === 'rock') isl.bay = [rnd() * 6.283, kind === 'palm' ? 0.16 + rnd() * 0.12 : 0.1, 0.45];
  if (kind === 'sand') isl.el = [rnd() * 6.283, 1.7 + rnd() * 0.8];
  let k = 1; for (const w of waves) k += Math.abs(w[0]);
  isl.box = r * k * 1.65 + 2;
  return isl;
}
// the coast: its distance from the middle changes round the island (a few waves of different sizes, plus a bay)
function coastR(isl, a) {
  let k = 1;
  for (const w of isl.waves) k += w[0] * Math.sin(a * w[1] + w[2]);
  if (isl.bay) k *= 1 - isl.bay[1] * Math.exp(-Math.pow(angd(a, isl.bay[0]) / isl.bay[2], 2));
  return isl.r * k;
}
// the inside of a rocky island: a plateau that rises to its top
const rockIn = (isl, d) => { const pl = isl.h * 0.55; return pl + (isl.h - pl) * Math.pow(Math.max(0, 1 - d / 0.8), 1.3); };
function bump(isl, x, z) {
  let dx = x - isl.x, dz = z - isl.z;
  if (isl.el) { const c = Math.cos(isl.el[0]), s = Math.sin(isl.el[0]); const u = dx * c + dz * s; dz = (-dx * s + dz * c) * isl.el[1]; dx = u; }
  const sd = isl.seed, wk = isl.r * 0.1;
  const wx = dx + noise(x * 0.045, z * 0.045, sd) * wk, wz = dz + noise(x * 0.045 + 31.7, z * 0.045, sd + 1) * wk;
  const a = Math.atan2(wz, wx);
  const d = Math.hypot(wx, wz) / coastR(isl, a);
  // under the sea: a shelf that drops away (steeper off rocks)
  if (d >= 1) return isl.kind === 'rock' || isl.kind === 'stack' ? -0.6 - 13 * sstep(1, 1.45, d) : -0.6 - 11.4 * sstep(1, 1.6, d);
  const n = fbm(x * 0.07, z * 0.07, sd + 5);
  switch (isl.kind) {
    case 'palm': {
      const bw = isl.beach;
      if (d > bw) { const t = (1 - d) / (1 - bw); return -0.6 + 2.2 * t + n * 0.12 * t; }
      const t = (bw - d) / bw;
      return 1.6 + (isl.h - 1.6) * Math.pow(sstep(0, 1, t), 1.15) + n * 1.6 * Math.min(1, t * 3);
    }
    case 'rock': {
      // cliffs all round, except the cove (the bay) where a beach runs up to the plateau
      const cliff = d > 0.9 ? -0.6 + (rockIn(isl, 0.9) + 0.6) * sstep(1, 0.9, d) : rockIn(isl, d);
      // the cove: a beach, then a steady ramp up to the plateau (gentle enough to walk)
      const cove = d > 0.85 ? -0.6 + 2.1 * (1 - d) / 0.15 : d > 0.2 ? 1.5 + (rockIn(isl, 0.2) - 1.5) * (0.85 - d) / 0.65 : rockIn(isl, d);
      let c = 1 - Math.exp(-Math.pow(angd(a, isl.bay[0]) / 0.5, 2));
      c += (1 - c) * sstep(0.2, 0.08, d);           // (the cove ends at the top, before the middle where the angle means nothing)
      return cove + (cliff - cove) * c + n * 2.2 * Math.min(1, (1 - d) * 5) * (0.15 + 0.85 * c);
    }
    case 'sand': return -0.6 + 1.9 * Math.pow(1 - d, 0.55) + n * 0.3 * (1 - d);
    default:      // stack
      if (d > 0.8) return -0.6 + (isl.h + 0.6) * sstep(1, 0.8, d) + n * 0.6;
      return isl.h + (1 - d / 0.8) * 1.2 + n * 0.9;
  }
}
function solidTop(b, x, z) {
  const dx = x - b.x, dz = z - b.z;
  if (b.r) return dx * dx + dz * dz < b.r * b.r ? b.top : -1e9;
  const lx = dx * b.c + dz * b.s, lz = -dx * b.s + dz * b.c;
  return Math.abs(lx) < b.hx && Math.abs(lz) < b.hz ? b.top : -1e9;
}
// height of the ground at x, z (deep sea = -30). y: where you are; a solid whose underside is above it doesn't count
export function groundHeight(x, z, y = Infinity) {
  let h = -30;
  for (const isl of ISLANDS) {
    if (Math.abs(x - isl.x) > isl.box || Math.abs(z - isl.z) > isl.box) continue;
    const b = bump(isl, x, z);
    if (b > h) h = b;
    for (const s of isl.solids) { if (s.bot > y) continue; const t = solidTop(s, x, z); if (t > h) h = t; }
  }
  return h;
}
// the land alone (no buildings): the sea shader and the maps use this
export function terrainHeight(x, z) {
  let h = -30;
  for (const isl of ISLANDS) if (Math.abs(x - isl.x) <= isl.box && Math.abs(z - isl.z) <= isl.box) h = Math.max(h, bump(isl, x, z));
  return h;
}
// the baked heights (nearest texel; for the maps)
export function shoreHeight(x, z) {
  const R = SHORE.res, i = Math.floor((x - SHORE.x0) / SHORE.size * R), j = Math.floor((z - SHORE.x0) / SHORE.size * R);
  if (!SHORE.data || i < 0 || j < 0 || i >= R || j >= R) return -30;
  return SHORE.lo + SHORE.data[j * R + i] / 255 * SHORE.span;
}
// the named place nearest to x, z within reach (for the HUD)
export function placeNear(x, z) {
  let best = null, bd = 1e9;
  for (const p of POIS) { const d = Math.hypot(p.x - x, p.z - z); if (d < 45 && d < bd) { bd = d; best = p.name; } }
  if (best) return best;
  for (const isl of ISLANDS) { if (!isl.name) continue; const d = Math.hypot(isl.x - x, isl.z - z) - isl.r; if (d < 40 && d < bd) { bd = d; best = isl.name; } }
  return best;
}
const slopeAt = (isl, x, z) => { const e = 0.6; return Math.hypot(bump(isl, x + e, z) - bump(isl, x - e, z), bump(isl, x, z + e) - bump(isl, x, z - e)) / (2 * e); };

// ---------- geometry helpers ----------
// glue simple parts into one geometry with a colour per vertex
class Geo {
  constructor() { this.p = []; this.c = []; }
  add(geo, color) {
    const g = geo.index ? geo.toNonIndexed() : geo, pa = g.attributes.position, col = new THREE.Color(color);
    for (let i = 0; i < pa.count; i++) { this.p.push(pa.getX(i), pa.getY(i), pa.getZ(i)); this.c.push(col.r, col.g, col.b); }
    return this;
  }
  tri(a, b, c, color) { const col = new THREE.Color(color); this.p.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) this.c.push(col.r, col.g, col.b); return this; }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeVertexNormals();
    return g;
  }
}
const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, flatShading: true, ...o });
const vmat = (o = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true, ...o });
function put(parent, geo, m, x, y, z, rx = 0, ry = 0, rz = 0, shadow = true) {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z); o.rotation.set(rx, ry, rz);
  o.castShadow = shadow; o.receiveShadow = true;
  parent.add(o);
  return o;
}
// plants that sway in the wind (more the higher up a vertex is); the phase comes from where the plant stands
function swayMat(k, o = {}) {
  const m = vmat(o);
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = TIME;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float swPh = instanceMatrix[3].x * 0.13 + instanceMatrix[3].z * 0.17;
      #else
        float swPh = 0.0;
      #endif
      float swY = transformed.y * transformed.y;
      transformed.x += (sin(uTime * 1.4 + swPh) + 0.4 * sin(uTime * 2.9 + swPh * 1.7)) * ${k.toFixed(5)} * swY;
      transformed.z += cos(uTime * 1.1 + swPh) * ${(k * 0.6).toFixed(5)} * swY;`);
  };
  m.customProgramCacheKey = () => 'sway' + k;
  return m;
}
// glue every plain, still mesh under root into one (fewer draw calls); things marked userData.own (they move) stay
function mergeStatic(root) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), m4 = new THREE.Matrix4();
  const p = [], c = [], dead = [], col = new THREE.Color();
  const plain = m => m && m.isMeshStandardMaterial && !m.transparent && m.emissive.getHex() === 0 && m.side === THREE.FrontSide;
  const walk = o => {
    for (const ch of o.children) {
      if (ch.userData.own) continue;
      if (ch.isMesh && !ch.isInstancedMesh && plain(ch.material)) {
        const g = ch.geometry.clone().applyMatrix4(m4.multiplyMatrices(inv, ch.matrixWorld)), q = g.index ? g.toNonIndexed() : g;
        const pa = q.attributes.position, va = ch.material.vertexColors ? q.attributes.color : null;
        for (let i = 0; i < pa.count; i++) {
          p.push(pa.getX(i), pa.getY(i), pa.getZ(i));
          col.copy(ch.material.color); if (va) col.multiply(new THREE.Color(va.getX(i), va.getY(i), va.getZ(i)));
          c.push(col.r, col.g, col.b);
        }
        dead.push(ch);
      }
      walk(ch);
    }
  };
  walk(root);
  for (const d of dead) { d.parent.remove(d); d.geometry.dispose(); }
  if (!p.length) return;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, vmat({ roughness: 0.88 }));
  m.castShadow = true; m.receiveShadow = true;
  root.add(m);
}
// many copies of one geometry (one draw call)
class Scatter {
  constructor(geo, m, shadow = true) { this.geo = geo; this.m = m; this.shadow = shadow; this.list = []; }
  add(x, y, z, yaw, s, sy = s, tilt = 0, col = null, sx = s) { this.list.push([x, y, z, yaw, s, sy, tilt, col, sx]); }
  build(parent) {
    const im = new THREE.InstancedMesh(this.geo, this.m, Math.max(1, this.list.length));
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(), c = new THREE.Color();
    this.list.forEach(([x, y, z, yaw, s, sy, tilt, col, sx], i) => {
      q.setFromEuler(e.set(tilt, yaw, tilt * 0.6, 'YXZ'));
      im.setMatrixAt(i, m4.compose(v.set(x, y, z), q, sc.set(sx, sy, s)));
      if (col != null) im.setColorAt(i, c.set(col));
      else if (im.instanceColor) im.setColorAt(i, c.set(1, 1, 1));
    });
    im.count = this.list.length;
    im.castShadow = this.shadow; im.receiveShadow = true;
    im.computeBoundingSphere();
    parent.add(im);
    this.im = im;
    return im;
  }
}

// ---------- plant and rock shapes ----------
function palmGeo(v) {
  const b = new Geo(), H = 6.6 + v * 0.9, bend = 0.8 + v * 0.55, segs = 8;
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs, t1 = (i + 1) / segs, x0 = bend * t0 * t0, x1 = bend * t1 * t1, y0 = H * t0, y1 = H * t1;
    const cyl = new THREE.CylinderGeometry(0.19 - 0.06 * t1, 0.23 - 0.06 * t0 + (i ? 0 : 0.09), Math.hypot(x1 - x0, y1 - y0) * 1.05, 7);
    cyl.rotateZ(-Math.atan2(x1 - x0, y1 - y0)); cyl.translate((x0 + x1) / 2, (y0 + y1) / 2, 0);
    b.add(cyl, i % 2 ? '#8a6a43' : '#73583a');
  }
  const tx = bend, ty = H;
  for (let f = 0; f < 9; f++) {
    const yaw = f / 9 * 6.283 + v * 0.7, len = 3.1 + (f % 2) * 0.7, droop = 0.55 + (f % 3) * 0.25;
    const ca = Math.cos(yaw), sa = Math.sin(yaw), pts = [];
    for (let k = 0; k <= 5; k++) { const u = k / 5; pts.push([tx + ca * len * u, ty + 0.5 * u - droop * u * u * len * 0.5, sa * len * u]); }
    for (let k = 0; k < 5; k++) {
      const p = pts[k], q = pts[k + 1], w = 0.6 * (1 - k / 5) + 0.12, col = k % 2 ? '#3f7f2c' : '#4d9335';
      for (const side of [1, -1]) {
        const o = [p[0] - sa * w * side + q[0] - p[0], (p[1] + q[1]) / 2 - 0.28, p[2] + ca * w * side + (q[2] - p[2])];
        b.tri(p, q, o, col);
      }
    }
  }
  for (let k = 0; k < 3; k++) { const n = new THREE.IcosahedronGeometry(0.16, 0); n.translate(tx + Math.cos(k * 2.1) * 0.25, ty - 0.25, Math.sin(k * 2.1) * 0.25); b.add(n, '#5b4122'); }
  return b.build();
}
function bushGeo() {
  const b = new Geo();
  [[0, 0.55, 0, 0.75, '#3f7a2e'], [0.55, 0.42, 0.2, 0.55, '#4f8c36'], [-0.45, 0.4, -0.25, 0.6, '#467f31'], [0.1, 0.85, -0.2, 0.5, '#5a9a3c']].forEach(([x, y, z, r, c]) => { const g = new THREE.IcosahedronGeometry(r, 0); g.translate(x, y, z); b.add(g, c); });
  return b.build();
}
function grassGeo() {
  const b = new Geo();
  for (let k = 0; k < 5; k++) {
    const a = k / 5 * 6.283 + 0.4, l = 0.08 + (k % 2) * 0.06, h = 0.38 + (k % 3) * 0.12;
    const x = Math.cos(a) * l, z = Math.sin(a) * l;
    b.tri([x - 0.05, 0, z], [x + 0.05, 0, z], [x * 2.4, h, z * 2.4], k % 2 ? '#6aa043' : '#7fb04e');
  }
  return b.build();
}
function cypressGeo() {
  const b = new Geo();
  b.add(new THREE.CylinderGeometry(0.1, 0.16, 1.2, 5).translate(0, 0.6, 0), '#5e4a33');
  [[1.1, 1.0, 2.2], [1.9, 0.85, 2.0], [2.7, 0.6, 1.8], [3.4, 0.35, 1.4]].forEach(([y, r, h], i) => b.add(new THREE.ConeGeometry(r, h, 6).translate(0, y + h / 2 - 0.3, 0), i % 2 ? '#2f5a2a' : '#365f2c'));
  return b.build();
}
function rockGeo(v) {
  const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, b = new Geo();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.75 + 0.5 * hash(Math.round(x * 50) + v * 7, Math.round(y * 50) * 3 + Math.round(z * 50), 99 + v);
    p.setXYZ(i, x * k, y * k * 0.72, z * k);
  }
  const shades = ['#7d776d', '#6f6a61', '#88837a', '#625d55'];
  for (let i = 0; i < p.count; i += 3) b.tri([p.getX(i), p.getY(i), p.getZ(i)], [p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)], [p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2)], shades[(i / 3 + v) % 4]);
  return b.build();
}

// ---------- the land meshes ----------
const TC = { wet: '#9c8a5f', sand: '#dcc790', dry: '#e9dcae', grass: '#5d8f3a', grass2: '#78a246', dirt: '#8b7350', rock: '#837d72', rock2: '#5f5a52', moss: '#6d7a4a', reef: '#7d7560' };
function terrainMesh(isl) {
  const size = isl.box * 2, seg = Math.min(150, Math.max(16, Math.round(size / (isl.kind === 'stack' ? 0.7 : 1.6))));
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, Math.max(-14, bump(isl, pos.getX(i) + isl.x, pos.getZ(i) + isl.z)));
  // triangles deep under the sea can't be seen (the sea is opaque): leave them out
  const idx = geo.index.array, keep = [];
  for (let t = 0; t < idx.length; t += 3) if (pos.getY(idx[t]) > -4 || pos.getY(idx[t + 1]) > -4 || pos.getY(idx[t + 2]) > -4) keep.push(idx[t], idx[t + 1], idx[t + 2]);
  geo.setIndex(keep);
  geo.computeVertexNormals();
  const nrm = geo.attributes.normal, col = [], c = new THREE.Color(), c2 = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + isl.x, z = pos.getZ(i) + isl.z, h = pos.getY(i), up = nrm.getY(i), n = fbm(x * 0.09, z * 0.09, isl.seed + 9);
    const rocky = isl.kind === 'rock' || isl.kind === 'stack';
    if (h < -0.25) c.set(rocky ? TC.reef : TC.wet);
    else if (up < 0.62 || isl.kind === 'stack' && h > 0.6 && up < 0.9) c.set(TC.rock).lerp(c2.set(TC.rock2), 0.5 + 0.5 * Math.sin(h * 1.5 + n * 3));     // cliffs, with layers
    else if (h < (rocky ? 1.2 : 1.75)) c.set(TC.sand).lerp(c2.set(TC.dry), sstep(0.3, 1.6, h) * 0.8 + n * 0.2);
    else if (rocky && n > 0.15) c.set(TC.moss).lerp(c2.set(TC.rock), sstep(0.15, 0.6, n));
    else { c.set(TC.grass).lerp(c2.set(TC.grass2), 0.5 + n); if (n < -0.35) c.lerp(c2.set(TC.dirt), sstep(-0.35, -0.6, n)); if (h < 2.4) c.lerp(c2.set(TC.sand), sstep(2.4, 1.75, h) * 0.6); }
    col.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.Mesh(geo, vmat({ roughness: 0.95 }));
  m.position.set(isl.x, 0, isl.z);
  m.receiveShadow = true; m.castShadow = true;
  return m;
}

// ---------- places ----------
const clearZones = [];
const isClear = (x, z, pad = 0) => !clearZones.some(c => Math.hypot(c.x - x, c.z - z) < c.r + pad);
function solid(isl, s) {
  s.bot = s.bot ?? -1e9; s.top0 = s.top;
  isl.solids.push(s);
  const ext = s.r || Math.hypot(s.hx, s.hz);
  isl.box = Math.max(isl.box, Math.abs(s.x - isl.x) + ext + 1, Math.abs(s.z - isl.z) + ext + 1);
  return s;
}
// a point on the island where the ground is fairly flat, walking in from the coast along angle a
function flatSpot(isl, a, d0, d1, maxSlope = 0.35) {
  let best = null;
  for (let d = d0; d >= d1; d -= 0.04) {
    const r = coastR(isl, a) * d, x = isl.x + Math.cos(a) * r, z = isl.z + Math.sin(a) * r;
    const s = slopeAt(isl, x, z), h = bump(isl, x, z);
    if (!best || s < best.s) best = { x, z, h, s };
    if (s < maxSlope && h > 2) return { x, z, h, s };
  }
  return best;
}

function lighthouse(isl, group) {
  const a = isl.bay[0] + Math.PI, sp = flatSpot(isl, a, 0.62, 0.2);
  const g = new THREE.Group(); g.position.set(sp.x, sp.h - 0.4, sp.z); group.add(g);
  const white = mat('#f2efe6'), red = mat('#b8322a'), dark = mat('#2f3236'), stone = mat('#9a9286');
  put(g, new THREE.CylinderGeometry(3.0, 3.6, 4.4, 10), stone, 0, -0.8, 0);         // the plinth goes down into the rock
  const H = 17, bands = 6;
  for (let b = 0; b < bands; b++) {
    const r0 = 2.3 - 0.9 * b / bands, r1 = 2.3 - 0.9 * (b + 1) / bands;
    put(g, new THREE.CylinderGeometry(r1, r0, H / bands, 14), b % 2 ? red : white, 0, 1.4 + (b + 0.5) * H / bands, 0);
  }
  for (let w = 0; w < 4; w++) { const y = 4 + w * 3.6, r = 2.2 - 0.9 * (y - 1.4) / H; put(g, new THREE.BoxGeometry(0.5, 0.8, 0.2), dark, Math.sin(w * 1.9) * r, y, Math.cos(w * 1.9) * r, 0, w * 1.9, 0, false); }
  put(g, new THREE.BoxGeometry(1.0, 1.9, 0.3), mat('#5a3b22'), 0, 2.35, 2.2, 0, 0, 0, false);
  const top = 1.4 + H;
  put(g, new THREE.CylinderGeometry(2.1, 1.6, 0.35, 14), dark, 0, top + 0.17, 0);
  put(g, new THREE.TorusGeometry(2.0, 0.05, 4, 28), dark, 0, top + 1.05, 0, Math.PI / 2);
  for (let k = 0; k < 10; k++) put(g, new THREE.CylinderGeometry(0.04, 0.04, 0.9, 4), dark, Math.cos(k * 0.628) * 2, top + 0.6, Math.sin(k * 0.628) * 2, 0, 0, 0, false);
  put(g, new THREE.CylinderGeometry(1.05, 1.05, 1.8, 12, 1, true), new THREE.MeshStandardMaterial({ color: '#fff3c4', emissive: '#ffd76a', emissiveIntensity: 1.1, transparent: true, opacity: 0.55, side: THREE.DoubleSide }), 0, top + 1.25, 0, 0, 0, 0, false);
  put(g, new THREE.SphereGeometry(0.45, 10, 8), new THREE.MeshBasicMaterial({ color: '#fff8dc' }), 0, top + 1.25, 0, 0, 0, 0, false);
  put(g, new THREE.ConeGeometry(1.35, 1.2, 12), red, 0, top + 2.75, 0);
  put(g, new THREE.SphereGeometry(0.2, 8, 6), dark, 0, top + 3.45, 0);
  // the turning beams (faint in daylight)
  const beam = new THREE.Group(); beam.position.set(0, top + 1.25, 0); g.add(beam);
  const bm = new THREE.MeshBasicMaterial({ color: '#fff1b8', transparent: true, opacity: 0.09, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  for (const s of [1, -1]) { const cg = new THREE.ConeGeometry(4.5, 60, 18, 1, true); cg.translate(0, -30, 0); cg.rotateZ(s * Math.PI / 2 * -1); const o = new THREE.Mesh(cg, bm); o.rotation.z = -0.04 * s; beam.add(o); }
  anim.beam = beam; beam.userData.own = true;
  // the keeper's house
  const hX = sp.x + 5.5, hZ = sp.z - 1, hF = bump(isl, hX, hZ) + 0.3 - (sp.h - 0.4);    // its floor, in the lighthouse's frame
  const hg = new THREE.Group(); hg.position.set(5.5, hF, -1); hg.rotation.y = 0.3; g.add(hg);
  put(hg, new THREE.BoxGeometry(4.9, 3.0, 4.3), stone, 0, -1.5, 0);
  put(hg, new THREE.BoxGeometry(4.6, 3.0, 4.0), white, 0, 1.5, 0);
  const roof = put(hg, new THREE.ConeGeometry(3.6, 1.6, 4), red, 0, 3.8, 0, 0, Math.PI / 4, 0); roof.scale.set(1.0, 1, 0.88);
  put(hg, new THREE.BoxGeometry(0.9, 1.8, 0.12), mat('#5a3b22'), 0.8, 0.9, 2.02, 0, 0, 0, false);
  for (const wx of [-1.2]) put(hg, new THREE.BoxGeometry(0.8, 0.7, 0.12), dark, wx, 1.8, 2.02, 0, 0, 0, false);
  put(hg, new THREE.BoxGeometry(0.5, 1.2, 0.5), stone, -1.4, 4.2, -0.8);
  solid(isl, { x: sp.x, z: sp.z, r: 2.6, top: sp.h - 0.4 + top + 3.4 });
  const hs = solid(isl, { x: hX, z: hZ, hx: 2.4, hz: 2.1, c: Math.cos(-0.3), s: Math.sin(-0.3), top: sp.h - 0.4 + hF + 4.6 });
  mergeStatic(hg); hg.userData.own = true;
  const hBase = sp.h - 0.4 + hF;
  BREAK.parts.push({ id: 'house', kind: 'house', g: hg, sol: [hs], x: hX, z: hZ, y: hBase + 1.5, base: hBase, r: 3, hp0: 180, col: '#f2efe6', col2: '#b8322a', yaw: -0.3 });
  clearZones.push({ x: sp.x, z: sp.z, r: 4 }, { x: hX, z: hZ, r: 4 });
  POIS.push({ kind: 'lighthouse', name: 'Lantern Point lighthouse', icon: '🗼', x: sp.x, z: sp.z });
  anim.flock.push({ x: sp.x, z: sp.z, y: sp.h + 22, r: 16, n: 6 });
}

function hut(isl, parent, x, z, yaw) {
  let fl = -1e9; for (const [ox, oz] of [[-1.8, -1.6], [1.8, -1.6], [-1.8, 1.6], [1.8, 1.6], [0, 0]]) fl = Math.max(fl, bump(isl, x + ox, z + oz));
  fl += 0.5;
  const g = new THREE.Group(); g.position.set(x, fl, z); g.rotation.y = yaw; parent.add(g);
  const wood = mat('#9b7a52'), dark = mat('#4a3826'), straw = mat('#c8a85a');
  put(g, new THREE.BoxGeometry(4.0, 0.25, 3.6), dark, 0, 0, 0);
  for (const [ox, oz] of [[-1.8, -1.6], [1.8, -1.6], [-1.8, 1.6], [1.8, 1.6]]) put(g, new THREE.CylinderGeometry(0.12, 0.12, 2.2, 5), dark, ox, -1.1, oz, 0, 0, 0, false);
  put(g, new THREE.BoxGeometry(3.6, 2.4, 3.2), wood, 0, 1.3, 0);
  const roof = put(g, new THREE.ConeGeometry(3.4, 2.0, 4), straw, 0, 3.4, 0, 0, Math.PI / 4, 0); roof.scale.set(1, 1, 0.9);
  put(g, new THREE.BoxGeometry(0.9, 1.7, 0.1), dark, 0, 0.98, 1.62, 0, 0, 0, false);
  put(g, new THREE.BoxGeometry(0.7, 0.6, 0.1), dark, 1.1, 1.6, 1.62, 0, 0, 0, false);
  const hs = solid(isl, { x, z, hx: 2.0, hz: 1.8, c: Math.cos(-yaw), s: Math.sin(-yaw), top: fl + 4.4 });
  clearZones.push({ x, z, r: 3.5 });
  mergeStatic(g); g.userData.own = true;
  BREAK.parts.push({ id: 'hut' + BREAK.parts.filter(p => p.kind === 'hut').length, kind: 'hut', wood: true, g, sol: [hs], x, z, y: fl + 1.5, base: fl - 0.4, r: 2.6, hp0: 80, col: '#9b7a52', col2: '#c8a85a', yaw });
}
function jetty(isl, group) {
  const a = isl.bay[0], ca = Math.cos(a), sa = Math.sin(a);
  // the beach at the head of the bay: walk out from the middle until the ground is below 1.25 m
  let s0 = 0;
  for (let s = 0; s < isl.box; s += 0.25) if (bump(isl, isl.x + ca * s, isl.z + sa * s) < 1.25) { s0 = s; break; }
  const L = 22, W = 2.6, top = 1.45, sStart = s0 - 1.2;
  const cx = isl.x + ca * (sStart + L / 2), cz = isl.z + sa * (sStart + L / 2);
  const g = new THREE.Group(); g.position.set(cx, 0, cz); g.rotation.y = -a; group.add(g);     // local +x = out to sea
  const plank = new Geo(), wood = '#8b6b48', wood2 = '#7a5c3c', dark = mat('#4a3826');
  for (let p = 0, i = 0; p < L; p += 0.34, i++) plank.add(new THREE.BoxGeometry(0.28, 0.08, W).translate(p - L / 2 + 0.14, top - 0.04, 0), i % 3 ? wood : wood2);
  for (const sz of [-W / 2 + 0.15, W / 2 - 0.15]) plank.add(new THREE.BoxGeometry(L, 0.22, 0.16).translate(0, top - 0.19, sz), '#5e4630');
  for (let p = 0; p <= L; p += 2.5) for (const sz of [-W / 2, W / 2]) {
    const wx = cx + ca * (p - L / 2) - sa * sz, wz = cz + sa * (p - L / 2) + ca * sz, gr = Math.max(-6, bump(isl, wx, wz)) - 0.5;
    plank.add(new THREE.CylinderGeometry(0.13, 0.15, top + 0.5 - gr, 6).translate(p - L / 2, (top + 0.5 + gr) / 2, sz), '#5a4330');
  }
  put(g, plank.build(), vmat(), 0, 0, 0);
  for (const sz of [-1, 1]) put(g, new THREE.CylinderGeometry(0.16, 0.2, 0.5, 8), dark, L / 2 - 0.6, top + 0.25, sz * 0.9);
  put(g, new THREE.CylinderGeometry(0.06, 0.06, 2.6, 5), dark, L / 2 - 0.4, top + 1.3, W / 2 - 0.2);
  put(g, new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshStandardMaterial({ color: '#ffe7a8', emissive: '#ffcf6a', emissiveIntensity: 0.8 }), L / 2 - 0.4, top + 2.65, W / 2 - 0.2, 0, 0, 0, false);
  const crate = mat('#a07a48'), barrel = mat('#6b4b2e');
  put(g, new THREE.BoxGeometry(0.8, 0.8, 0.8), crate, L / 2 - 3, top + 0.4, -0.6, 0, 0.3, 0);
  put(g, new THREE.BoxGeometry(0.6, 0.6, 0.6), crate, L / 2 - 3.1, top + 1.1, -0.55, 0, 0.9, 0);
  for (let k = 0; k < 2; k++) put(g, new THREE.CylinderGeometry(0.32, 0.32, 0.9, 10), barrel, -L / 2 + 6 + k * 0.75, top + 0.45, 0.7);
  // a rowing boat tied up alongside, bobbing
  const boat = new THREE.Group(), bx = L / 2 - 6, bz = W / 2 + 1.1;
  const hull = new THREE.BoxGeometry(3.4, 0.55, 1.3, 4, 1, 1), hp = hull.attributes.position;
  for (let i = 0; i < hp.count; i++) { const x = hp.getX(i), y = hp.getY(i), t = Math.abs(x) / 1.7; hp.setZ(i, hp.getZ(i) * (1 - Math.pow(t, 3) * 0.85) * (y < 0 ? 0.7 : 1)); }
  hull.computeVertexNormals();
  put(boat, hull, mat('#2f7f86'), 0, 0, 0);
  put(boat, new THREE.BoxGeometry(2.8, 0.06, 1.0), mat('#e9e2cf'), 0, 0.26, 0, 0, 0, 0, false);
  put(boat, new THREE.BoxGeometry(0.3, 0.08, 1.0), mat(wood), 0.3, 0.3, 0, 0, 0, 0, false);
  boat.position.set(bx, 0, bz); g.add(boat);
  mergeStatic(boat); boat.userData.own = true;
  anim.boats.push({ o: boat, x: cx + ca * bx - sa * bz, z: cz + sa * bx + ca * bz, ph: 1.3 });
  solid(isl, { x: cx, z: cz, hx: L / 2, hz: W / 2, c: ca, s: sa, top, bot: top - 0.5 });
  // huts on the beach either side of the jetty
  for (const side of [1, -1]) {
    const hs = s0 - 4.5, off = side * (6.5 + (side > 0 ? 1 : 0));
    const hx = isl.x + ca * hs - sa * off, hz = isl.z + sa * hs + ca * off;
    if (bump(isl, hx, hz) > 0.6) hut(isl, group, hx, hz, -a + Math.PI / 2 + side * 0.2);
  }
  const rootX = isl.x + ca * s0, rootZ = isl.z + sa * s0;
  clearZones.push({ x: rootX, z: rootZ, r: 6 });
  POIS.push({ kind: 'jetty', name: "Fisher's jetty", icon: '⚓', x: cx, z: cz });
}

function fort(isl, group, rnd) {
  // the flattest high ground near the middle
  let sp = null;
  for (let k = 0; k < 40; k++) {
    const a = rnd() * 6.283, d = rnd() * 0.45, r = coastR(isl, a) * d, x = isl.x + Math.cos(a) * r, z = isl.z + Math.sin(a) * r;
    const s = slopeAt(isl, x, z), h = bump(isl, x, z), score = h - s * 12;
    if (!sp || score > sp.score) sp = { x, z, h, score };
  }
  const yaw = rnd() * 6.283, cy = Math.cos(yaw), sy = Math.sin(yaw), S = 16, T = 1.2;
  const stone = mat('#a39a8a'), stone2 = mat('#938a7a'), iron = mat('#2b2b2b'), wood = mat('#6b4b2e');
  const g = new THREE.Group(); group.add(g);
  const toW = (lx, lz) => [sp.x + lx * cy - lz * sy, sp.z + lx * sy + lz * cy];
  // walls: [middle x, middle z, length, along x?]; the gate side has a gap, one stretch has crumbled
  const walls = [[0, -S / 2, S, true], [0, S / 2, S, true], [-S / 2, 0, S, false], [S / 2 - 0, -S / 4 - 1, S / 2 - 2, false], [S / 2, S / 4 + 1, S / 2 - 2, false]];
  // Part 9b: the standing walls are built from ~2 m segments (one instanced mesh for the blocks, one for the
  // merlons on top), so a shell knocks a gap in a wall and leaves a heap of rubble there
  const segs = [], merl = [], m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -yaw), v4 = new THREE.Vector3(), s4 = new THREE.Vector3();
  walls.forEach(([mx, mz, len, alongX], wi) => {
    let gmin = 1e9, gmax = -1e9;
    for (let t = -0.5; t <= 0.5; t += 0.125) { const [x, z] = toW(mx + (alongX ? t * len : 0), mz + (alongX ? 0 : t * len)); const h = bump(isl, x, z); gmin = Math.min(gmin, h); gmax = Math.max(gmax, h); }
    const broken = wi === 1, topY = gmax + (broken ? 1.6 : 3.3), base = gmin - 1.2, hgt = topY - base;
    const [wx, wz] = toW(mx, mz);
    if (broken) {
      put(g, new THREE.BoxGeometry(alongX ? len : T, hgt, alongX ? T : len), wi % 2 ? stone : stone2, wx, base + hgt / 2, wz, 0, -yaw, 0);
      for (let k = 0; k < 7; k++) { const t = (rnd() - 0.5) * len, o = (rnd() - 0.5) * 3; const [x, z] = toW(mx + (alongX ? t : o), mz + (alongX ? o : t)); put(g, new THREE.BoxGeometry(0.5 + rnd() * 0.6, 0.4 + rnd() * 0.4, 0.5 + rnd() * 0.6), stone2, x, bump(isl, x, z) + 0.2, z, rnd(), rnd() * 3, rnd()); }
      solid(isl, { x: wx, z: wz, hx: (alongX ? len : T) / 2, hz: (alongX ? T : len) / 2, c: cy, s: sy, top: topY });
      return;
    }
    const n = Math.max(1, Math.round(len / 2)), sl = len / n;
    for (let k = 0; k < n; k++) {
      const t = -len / 2 + sl * (k + 0.5), [x, z] = toW(mx + (alongX ? t : 0), mz + (alongX ? 0 : t));
      const sw = alongX ? sl + 0.02 : T, sd = alongX ? T : sl + 0.02;
      const rubTop = gmax + 0.55 + ((k * 7 + wi) % 3) * 0.15;
      const seg = {
        id: 'w' + segs.length, kind: 'wall', stone: true, x, z, y: gmax + 1.5, base, r: sl / 2 + 0.6, hp0: 90, col: wi % 2 ? '#a39a8a' : '#938a7a', yaw: -yaw, wall: true,
        m0: m4.compose(v4.set(x, base + hgt / 2, z), q4, s4.set(sw, hgt, sd)).clone(),
        mr: m4.compose(v4.set(x, (base + rubTop) / 2, z), q4, s4.set(sw * 1.25, rubTop - base, sd * 1.6)).clone(),
        mi: [], i: segs.length,
        sol: [solid(isl, { x, z, hx: sw / 2, hz: sd / 2, c: cy, s: sy, top: topY })], rubTop,
      };
      for (let u = -len / 2 + 0.5; u < len / 2; u += 1.4) if (u >= t - sl / 2 && u < t + sl / 2) {
        const [ux, uz] = toW(mx + (alongX ? u : 0), mz + (alongX ? 0 : u));
        seg.mi.push(merl.length); merl.push(m4.compose(v4.set(ux, topY + 0.3, uz), q4, s4.set(0.7, 0.6, 0.7)).clone());
      }
      segs.push(seg);
      BREAK.parts.push(seg);
    }
  });
  const box1 = new THREE.BoxGeometry(1, 1, 1);
  const segIM = new THREE.InstancedMesh(box1, mat('#ffffff'), Math.max(1, segs.length)), merIM = new THREE.InstancedMesh(box1, stone, Math.max(1, merl.length));
  segs.forEach((s, k) => { segIM.setMatrixAt(k, s.m0); segIM.setColorAt(k, new THREE.Color(s.col)); s.im = segIM; s.mim = merIM; });
  merl.forEach((m, k) => merIM.setMatrixAt(k, m));
  for (const im of [segIM, merIM]) { im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); g.add(im); }
  for (const s of segs) s.mm0 = s.mi.map(k => merl[k]);
  // the round tower in one corner, with two old cannons on top and a tattered flag
  const [tx, tz] = toW(-S / 2, -S / 2), tg = bump(isl, tx, tz), tTop = tg + 5.5;
  const tw = new THREE.Group(); g.add(tw);           // the tower is one breakable piece (Part 9b)
  put(tw, new THREE.CylinderGeometry(2.4, 2.8, tTop - tg + 1.5, 12), stone2, tx, (tTop + tg - 1.5) / 2, tz);
  for (let k = 0; k < 8; k++) put(tw, new THREE.BoxGeometry(0.6, 0.6, 0.6), stone, tx + Math.cos(k * 0.785) * 2.2, tTop + 0.3, tz + Math.sin(k * 0.785) * 2.2, 0, -k * 0.785, 0);
  for (const s of [-1, 1]) {
    const cg = new THREE.Group(); cg.position.set(tx, tTop, tz); cg.rotation.y = -yaw + Math.PI * 1.25 + s * 0.5; tw.add(cg);
    put(cg, new THREE.BoxGeometry(0.9, 0.35, 1.2), wood, 0, 0.2, 0.4);
    put(cg, new THREE.CylinderGeometry(0.16, 0.24, 2.0, 8), iron, 0, 0.6, 0.9, Math.PI / 2 - 0.15);
    cg.translateZ(0.6);
  }
  put(tw, new THREE.CylinderGeometry(0.06, 0.08, 5, 5), iron, tx, tTop + 2.5, tz);
  const fl = new THREE.PlaneGeometry(1.8, 1.1, 6, 2); fl.translate(0.9, 0, 0);
  const fm = put(tw, fl, new THREE.MeshStandardMaterial({ color: '#7a1f1a', side: THREE.DoubleSide, roughness: 1 }), tx + 0.05, tTop + 4.4, tz, 0, -yaw, 0, false);
  anim.flags.push(fm.geometry); fm.userData.own = true;
  const ts = solid(isl, { x: tx, z: tz, r: 2.8, top: tTop + 0.6 });
  mergeStatic(tw); tw.userData.own = true;
  BREAK.parts.push({ id: 'tower', kind: 'tower', stone: true, g: tw, sol: [ts], x: tx, z: tz, y: tg + 3, base: tg, r: 3, hp0: 260, col: '#938a7a', col2: '#2b2b2b', yaw: -yaw });
  clearZones.push({ x: sp.x, z: sp.z, r: S * 0.8 });
  POIS.push({ kind: 'fort', name: 'Old fort', icon: '🏰', x: sp.x, z: sp.z });
}

function wreck(isl, group, rnd) {
  // the shallows off one end of the sandbar
  const a = isl.el[0] + (rnd() < 0.5 ? 0 : Math.PI), ca = Math.cos(a), sa = Math.sin(a);
  let s = 0;
  for (; s < isl.box; s += 0.5) if (bump(isl, isl.x + ca * s, isl.z + sa * s) < -1.8) break;
  s += 4;
  const px = isl.x + ca * s, pz = isl.z + sa * s, yaw = a + Math.PI / 2 + (rnd() - 0.5) * 0.5;
  const rust = ['#5e2f22', '#6d3a26', '#7a4128', '#4e2a20', '#874a2c'];
  const hullGeo = (len, taper) => {
    const g = new THREE.BoxGeometry(6.4, 6, len, 1, 3, 6).translate(0, -0.9, 0), p = g.attributes.position;   // 6 m tall, the deck at +2.1
    for (let i = 0; i < p.count; i++) { const z = p.getZ(i), y = p.getY(i), t = taper ? Math.max(0, (z - (len / 2 - 4)) / 4) : 0; p.setX(i, p.getX(i) * (1 - t * t * 0.85) * (y < -1 ? 0.82 : 1)); }
    const b = new Geo(), q = g.toNonIndexed().attributes.position;
    for (let i = 0; i < q.count; i += 3) b.tri([q.getX(i), q.getY(i), q.getZ(i)], [q.getX(i + 1), q.getY(i + 1), q.getZ(i + 1)], [q.getX(i + 2), q.getY(i + 2), q.getZ(i + 2)], q.getY(i) > 1.9 && q.getY(i + 1) > 1.9 && q.getY(i + 2) > 1.9 ? '#3d322b' : rust[(i / 3 * 7) % 5 | 0]);
    return b.build();
  };
  const m = vmat({ roughness: 0.85, metalness: 0.2 });
  const half = (len, taper, along, roll, pitch, deck, extraYaw) => {
    const wx = px + Math.sin(yaw) * along, wz = pz + Math.cos(yaw) * along;
    const g = new THREE.Group(); g.position.set(wx, deck - 2.1, wz); g.rotation.set(pitch, yaw + extraYaw, roll, 'YXZ'); group.add(g);
    put(g, hullGeo(len, taper), m, 0, 0, 0);
    // torn plates at the break
    for (let k = 0; k < 6; k++) put(g, new THREE.BoxGeometry(0.8 + rnd(), 0.6 + rnd() * 1.2, 0.12), mat(rust[k % 5]), (rnd() - 0.5) * 5.5, (rnd() - 0.5) * 3, (taper ? -1 : 1) * (len / 2 + 0.2), rnd() * 0.6, rnd() * 0.8, rnd() * 0.5, false);
    solid(isl, { x: wx, z: wz, hx: 3.0, hz: len / 2, c: Math.cos(-(yaw + extraYaw)), s: Math.sin(-(yaw + extraYaw)), top: deck });
    return g;
  };
  const bow = half(13, true, 7.5, 0.22, -0.1, 2.7, 0);
  const stern = half(12, false, -7.5, -0.14, 0.06, 1.2, 0.28);
  const dark = mat('#2a2522'), paint = mat('#8b7d6e');
  put(stern, new THREE.BoxGeometry(5.0, 3.2, 4.0), paint, 0, 3.7, -2.5);
  for (let k = 0; k < 4; k++) put(stern, new THREE.BoxGeometry(0.7, 0.6, 0.1), dark, -1.8 + k * 1.2, 4.3, -0.48, 0, 0, 0, false);
  put(stern, new THREE.CylinderGeometry(0.75, 0.85, 3.2, 10), dark, 0, 6.2, -3.4, 0.25, 0, 0.1);
  put(bow, new THREE.CylinderGeometry(0.12, 0.16, 7, 6), dark, 0, 5.2, 2, -0.3, 0, 0.2);
  put(bow, new THREE.BoxGeometry(3.2, 0.12, 0.12), dark, 0, 7.2, 2.9, -0.3, 0, 0.2, false);
  clearZones.push({ x: px, z: pz, r: 12 });
  POIS.push({ kind: 'wreck', name: 'Wreck of the Rusty Maiden', icon: '⛴️', x: px, z: pz });
  anim.flock.push({ x: px, z: pz, y: 12, r: 12, n: 5 });
}

function buoy(group, x, z, kind, ph) {
  const g = new THREE.Group(); group.add(g);
  const col = { red: '#c8322a', green: '#2f8f46', yellow: '#e5c12f' }[kind];
  const body = mat(col), dark = mat('#2b2b2b');
  put(g, new THREE.CylinderGeometry(0.6, 0.75, 1.0, 10), body, 0, 0, 0);
  if (kind === 'green') put(g, new THREE.ConeGeometry(0.5, 1.2, 10), body, 0, 1.2, 0);
  else put(g, new THREE.CylinderGeometry(0.42, 0.42, 1.1, 10), body, 0, 1.1, 0);
  put(g, new THREE.CylinderGeometry(0.04, 0.04, 0.9, 4), dark, 0, 2.1, 0, 0, 0, 0, false);
  const light = put(g, new THREE.SphereGeometry(0.13, 8, 6), new THREE.MeshBasicMaterial({ color: kind === 'red' ? '#ff5040' : kind === 'green' ? '#55ff7a' : '#ffe56a' }), 0, 2.6, 0, 0, 0, 0, false);
  mergeStatic(g); g.userData.own = true;
  anim.buoys.push({ g, x, z, ph, light, per: 2.5 + (ph % 1.5) });
}

function gulls(group) {
  const b = new Geo();
  b.add(new THREE.BoxGeometry(0.12, 0.12, 0.5), '#f2f2f0');
  for (const s of [1, -1]) {
    b.tri([0.06 * s, 0, 0.12], [0.06 * s, 0, -0.08], [0.55 * s, 0.06, -0.02], '#dcdcd8');
    b.tri([0.55 * s, 0.06, -0.02], [0.06 * s, 0, -0.08], [0.62 * s, 0.05, -0.12], '#3a3a3a');
  }
  const m = vmat({ side: THREE.DoubleSide });
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = TIME;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float fl = sin(uTime * 7.0 + instanceMatrix[3].x * 3.1 + instanceMatrix[3].z * 1.7);
      transformed.y += max(abs(transformed.x) - 0.06, 0.0) * fl * 0.9;`);
  };
  m.customProgramCacheKey = () => 'gull';
  const n = anim.flock.reduce((s, f) => s + f.n, 0);
  const im = new THREE.InstancedMesh(b.build(), m, Math.max(1, n));
  im.frustumCulled = false; im.castShadow = false;
  group.add(im);
  anim.gulls = im;
  let i = 0;
  anim.birds = [];
  for (const f of anim.flock) for (let k = 0; k < f.n; k++) anim.birds.push({ f, a: k / f.n * 6.283 + i * 0.7, sp: (0.25 + (i * 0.37) % 0.25) * (i % 3 ? 1 : -1), r: f.r * (0.7 + ((i * 0.53) % 0.6)), y: f.y + ((i * 1.7) % 6), i: i++ });
}

// ---------- the whole map ----------
const NAMES = {
  palm: ['Palm Key', 'Turtle Island', 'Coconut Cay', 'Mango Isle', 'Parrot Key'],
  rock: ['Gull Rock', 'Skull Bluff', 'Raven Isle', 'Granite Head'],
  sand: ['Pelican Bar', 'Shell Shoal', 'Sandy Spit', 'Driftwood Bar'],
};
export function makeIslands(scene, seed) {
  ISLANDS.length = 0; POIS.length = 0; clearZones.length = 0;
  BREAK.parts.length = 0; BREAK.trees.length = 0; BREAK.bushes.length = 0;
  Object.assign(anim, { beam: null, buoys: [], boats: [], flags: [], gulls: null, flock: [] });
  const rnd = mulberry32(seed), lim = MAP_HALF - 70;
  const place = (kind, r0, r1, h0, h1, gap, minO) => {
    for (let t = 0; t < 400; t++) {
      const r = r0 + rnd() * (r1 - r0), x = (rnd() * 2 - 1) * lim, z = (rnd() * 2 - 1) * lim;
      if (Math.hypot(x, z) < minO + r) continue;                       // keep the start area open
      if (ISLANDS.some(o => Math.hypot(o.x - x, o.z - z) < o.r + r + gap)) continue;
      const isl = makeIsland(kind, x, z, r, h0 + rnd() * (h1 - h0), rnd);
      ISLANDS.push(isl);
      return isl;
    }
    return null;
  };
  for (let i = 0; i < 4; i++) place('palm', 24, 42, 5, 12, 50, 80);
  for (let i = 0; i < 3; i++) place('rock', 22, 34, 11, 17, 50, 80);
  for (let i = 0; i < 3; i++) place('sand', 11, 17, 1, 2, 40, 60);
  // sea stacks: a few round each rocky island, some on their own
  for (const isl of ISLANDS.filter(i => i.kind === 'rock')) {
    const n = 2 + (rnd() * 3 | 0);
    for (let k = 0; k < n; k++) {
      const a = rnd() * 6.283, d = isl.r * (1.35 + rnd() * 0.45), x = isl.x + Math.cos(a) * d, z = isl.z + Math.sin(a) * d, r = 3.5 + rnd() * 3.5, h = 7 + rnd() * 11;
      if (Math.abs(x) > lim + 30 || Math.abs(z) > lim + 30 || Math.hypot(x, z) < 75) continue;
      if (ISLANDS.some(o => o !== isl && Math.hypot(o.x - x, o.z - z) < o.r + r + 10)) continue;
      ISLANDS.push(makeIsland('stack', x, z, r, h, rnd));
    }
  }
  for (let i = 0; i < 4; i++) place('stack', 4, 7, 6, 15, 30, 75);
  for (const kind of ['palm', 'rock', 'sand']) {
    const list = NAMES[kind].slice();
    for (const isl of ISLANDS.filter(i => i.kind === kind)) isl.name = list.splice((rnd() * list.length) | 0, 1)[0] || '';
  }

  const group = new THREE.Group();
  const by = k => ISLANDS.filter(i => i.kind === k);
  const rocks = by('rock').sort((a, b) => b.h - a.h), palms = by('palm').sort((a, b) => b.r - a.r), sands = by('sand');
  if (rocks[0]) lighthouse(rocks[0], group);
  if (palms[0]) jetty(palms[0], group);
  if (rocks[1] || palms[1]) fort(rocks[1] || palms[1], group, rnd);
  if (sands[0]) wreck(sands[0], group, rnd);
  // channel buoys at the mouth of each bay (red on one side, green on the other), and a few yellow ones out at sea
  let ph = 0;
  for (const isl of ISLANDS) {
    if (!isl.bay) continue;
    for (const s of [-1, 1]) { const a = isl.bay[0] + s * 0.32, d = coastR(isl, a) * 1.45; buoy(group, isl.x + Math.cos(a) * d, isl.z + Math.sin(a) * d, s < 0 ? 'red' : 'green', ph += 0.73); }
  }
  for (let k = 0; k < 4; k++) {
    const x = (rnd() * 2 - 1) * lim, z = (rnd() * 2 - 1) * lim;
    if (terrainHeight(x, z) < -20 && Math.hypot(x, z) > 60) buoy(group, x, z, 'yellow', ph += 0.73);
  }
  const lone = by('stack');
  if (lone[0]) anim.flock.push({ x: lone[0].x, z: lone[0].z, y: lone[0].h + 8, r: 10, n: 5 });

  // keep the landing in each rocky cove free of boulders and trees
  for (const isl of by('rock')) for (const d of [0.95, 0.75, 0.55]) {
    const a = isl.bay[0], r = coastR(isl, a) * d;
    clearZones.push({ x: isl.x + Math.cos(a) * r, z: isl.z + Math.sin(a) * r, r: 5 });
  }
  // plants and rocks
  const P =[0, 1, 2].map(v => new Scatter(palmGeo(v), swayMat(0.0016, { side: THREE.DoubleSide })));
  const bush = new Scatter(bushGeo(), vmat()), grass = new Scatter(grassGeo(), swayMat(0.16, { side: THREE.DoubleSide }), false);
  const cyp = new Scatter(cypressGeo(), swayMat(0.004)), drift = new Scatter(new THREE.CylinderGeometry(1, 1, 1, 6).rotateZ(Math.PI / 2), mat('#b8a68a'));
  const R = [0, 1, 2, 3].map(v => new Scatter(rockGeo(v), vmat()));
  for (const isl of ISLANDS) {
    // a random point on the island (a sandbar is long along el[0] and narrow across it)
    const pick = () => {
      const a = rnd() * 6.283, d = Math.sqrt(rnd()) * 1.08, r = coastR(isl, a) * d;
      if (!isl.el) return [isl.x + Math.cos(a) * r, isl.z + Math.sin(a) * r];
      const u = Math.cos(a) * r, w = Math.sin(a) * r / isl.el[1], c = Math.cos(isl.el[0]), s = Math.sin(isl.el[0]);
      return [isl.x + u * c - w * s, isl.z + u * s + w * c];
    };
    const at = (x, z) => [bump(isl, x, z), slopeAt(isl, x, z)];
    const tries = n => Math.round(n);
    const big = isl.kind === 'palm' || isl.kind === 'rock';
    // palms
    for (let k = 0; k < tries(isl.kind === 'palm' ? isl.r * 1.1 : isl.kind === 'sand' ? 4 : 0); k++) {
      const [x, z] = pick(), [h, s] = at(x, z);
      if (h < 1.0 || h > (isl.kind === 'sand' ? 9 : 7.5) || s > 0.45 || !isClear(x, z, 1)) continue;
      const sc = 0.8 + rnd() * 0.45, v = (rnd() * 3) | 0, yaw = rnd() * 6.283, sy = sc * (0.9 + rnd() * 0.2);
      const i = P[v].list.length;
      P[v].add(x, h - 0.1, z, yaw, sc, sy);
      const so = solid(isl, { x, z, r: 0.32, top: h + 5.5 * sc });
      BREAK.trees.push({ id: 't' + BREAK.trees.length, kind: 'palm', sc: P[v], i, x, z, y: h - 0.1, yaw, s: sc, sy, sol: [so], r: 0.8, hp0: 30, wood: true });
    }
    // bushes, grass, cypresses
    for (let k = 0; k < tries(big ? isl.r * 1.6 : isl.kind === 'stack' ? 2 : 3); k++) {
      const [x, z] = pick(), [h, s] = at(x, z);
      if (h < 1.7 || s > 0.75 || !isClear(x, z, 1)) continue;
      const bs = 0.7 + rnd() * 0.7;
      BREAK.bushes.push({ id: 'b' + BREAK.bushes.length, kind: 'bush', sc: bush, i: bush.list.length, x, z, y: h - 0.15, r: 1, hp0: 20 });
      bush.add(x, h - 0.15, z, rnd() * 6.283, bs, bs * (0.75 + rnd() * 0.5), 0, new THREE.Color().setHSL(0.27 + rnd() * 0.06, 0.45, 0.6 + rnd() * 0.25).getHex());
    }
    for (let k = 0; k < tries(big ? isl.r * 7 : isl.kind === 'stack' ? isl.r * 3 : isl.r * 2.5); k++) {
      const [x, z] = pick(), [h, s] = at(x, z);
      if (h < 1.0 || s > 0.95 || !isClear(x, z)) continue;
      const beachy = h < 1.8;
      grass.add(x, h - 0.05, z, rnd() * 6.283, 0.8 + rnd() * 0.8, 0.8 + rnd() * 0.9, 0, beachy ? 0xd8d49a : (rnd() < 0.5 ? 0xffffff : 0xcfe6a8));
    }
    if (isl.kind === 'rock') for (let k = 0; k < tries(isl.r * 0.9); k++) {
      const [x, z] = pick(), [h, s] = at(x, z);
      if (h < isl.h * 0.45 || s > 0.6 || !isClear(x, z, 1)) continue;
      const sc = 0.8 + rnd() * 0.6, yaw = rnd() * 6.283, sy = sc * (0.9 + rnd() * 0.4), i = cyp.list.length;
      cyp.add(x, h - 0.2, z, yaw, sc, sy);
      const so = solid(isl, { x, z, r: 0.3, top: h + 4 * sc });
      BREAK.trees.push({ id: 't' + BREAK.trees.length, kind: 'cypress', sc: cyp, i, x, z, y: h - 0.2, yaw, s: sc, sy, sol: [so], r: 0.8, hp0: 30, wood: true });
    }
    // boulders: on cliff tops and coves, round the feet of cliffs and stacks (some in the water), a few on beaches
    for (let k = 0; k < tries(isl.kind === 'rock' ? isl.r * 1.4 : isl.kind === 'stack' ? 5 : isl.kind === 'palm' ? isl.r * 0.35 : 2); k++) {
      let [x, z] = pick();
      if (isl.kind === 'stack' || (isl.kind === 'rock' && rnd() < 0.5)) { const a = rnd() * 6.283, r = coastR(isl, a) * (1.0 + rnd() * 0.16); x = isl.x + Math.cos(a) * r; z = isl.z + Math.sin(a) * r; }
      const [h] = at(x, z);
      if (h < -2.2 || !isClear(x, z, 1)) continue;
      const sc = 0.5 + rnd() * rnd() * 2.2;
      R[(rnd() * 4) | 0].add(x, h + sc * 0.15, z, rnd() * 6.283, sc, sc * (0.8 + rnd() * 0.4), (rnd() - 0.5) * 0.4);
      if (sc > 1.1) solid(isl, { x, z, r: sc * 0.75, top: h + sc * 0.75 });
    }
    // driftwood on the beaches
    if (isl.kind === 'palm' || isl.kind === 'sand') for (let k = 0; k < tries(isl.r * 0.35); k++) {
      const [x, z] = pick(), [h, s] = at(x, z);
      if (h < 0.2 || h > 1.5 || s > 0.4 || !isClear(x, z)) continue;
      const th = 0.12 + rnd() * 0.08;
      drift.add(x, h + th * 0.7, z, rnd() * 6.283, th, th, 0, null, 2 + rnd() * 2);     // a log lies along x: its length goes there
    }
  }
  mergeStatic(group);                                   // the buildings, the jetty, the fort, the wreck: one mesh
  for (const isl of ISLANDS) { const t = terrainMesh(isl); t.userData.own = true; group.add(t); }
  P.forEach(s => s.build(group));
  anim.bushes = bush.build(group); anim.bushN = bush.list.length;
  anim.grass = grass.build(group); anim.grassN = grass.list.length;
  cyp.build(group);
  R.forEach(s => s.build(group));
  drift.build(group);
  gulls(group);
  // rubble heaps left where buildings and trees came down (Part 9b): one instanced mesh, filled as things break
  const rub = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.6, 0), mat('#ffffff'), 220);
  rub.count = 0; rub.castShadow = rub.receiveShadow = true; rub.frustumCulled = false;
  rub.setColorAt(0, new THREE.Color(1, 1, 1));
  group.add(rub); BREAK.rubble = rub;
  bake();
  scene.add(group);
  return group;
}

// the ground heights as a texture (land only, no buildings): 1024 x 1024 over the map plus a margin
function bake() {
  const R = SHORE.res, k = SHORE.size / R, data = new Uint8Array(R * R);
  for (const isl of ISLANDS) {
    const i0 = Math.max(0, Math.floor((isl.x - isl.box - SHORE.x0) / k)), i1 = Math.min(R - 1, Math.ceil((isl.x + isl.box - SHORE.x0) / k));
    const j0 = Math.max(0, Math.floor((isl.z - isl.box - SHORE.x0) / k)), j1 = Math.min(R - 1, Math.ceil((isl.z + isl.box - SHORE.x0) / k));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const h = bump(isl, SHORE.x0 + (i + 0.5) * k, SHORE.x0 + (j + 0.5) * k);
      const v = Math.max(0, Math.min(255, Math.round((h - SHORE.lo) / SHORE.span * 255)));
      if (v > data[j * R + i]) data[j * R + i] = v;
    }
  }
  SHORE.data = data;
  const tex = new THREE.DataTexture(data, R, R, THREE.RedFormat, THREE.UnsignedByteType);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  SHORE.tex = tex;
}

// Settings: fewer grass tufts and bushes on lower detail
export function setIslandDetail(level) {
  const f = { low: 0.3, medium: 0.65 }[level] ?? 1;
  if (anim.grass) anim.grass.count = Math.floor(anim.grassN * f);
  if (anim.bushes) anim.bushes.count = Math.floor(anim.bushN * Math.max(0.5, f));
}

// every frame: the wind, the lighthouse beam, buoys and the boat on the waves, the fort's flag, gulls
const um = new THREE.Matrix4(), uq = new THREE.Quaternion(), ue = new THREE.Euler(), uv = new THREE.Vector3(), us = new THREE.Vector3(1.3, 1.3, 1.3);
export function updateIslands(dt) {
  const t = G.t;
  TIME.value = t;
  if (anim.beam) anim.beam.rotation.y += dt * 0.8;
  for (const b of anim.buoys) {
    b.g.position.set(b.x, waveHeightFast(b.x, b.z) - 0.35, b.z);
    b.g.rotation.set(Math.sin(t * 1.3 + b.ph) * 0.13, 0, Math.cos(t * 1.1 + b.ph) * 0.13);
    b.light.visible = (t + b.ph) % b.per < 0.4;
  }
  for (const b of anim.boats) { b.o.position.y = waveHeightFast(b.x, b.z) - 0.1; b.o.rotation.set(Math.sin(t * 1.2 + b.ph) * 0.06, 0, Math.cos(t * 0.9) * 0.08); }
  for (const g of anim.flags) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setZ(i, Math.sin(t * 5 + x * 2.6) * 0.15 * x / 1.8); }
    p.needsUpdate = true;
  }
  if (anim.gulls) {
    anim.birds.forEach((b, i) => {
      b.a += b.sp * dt;
      const x = b.f.x + Math.cos(b.a) * b.r, z = b.f.z + Math.sin(b.a) * b.r, y = b.y + Math.sin(t * 0.7 + b.i) * 1.5;
      const head = Math.atan2(-Math.sin(b.a) * Math.sign(b.sp), Math.cos(b.a) * Math.sign(b.sp));
      uq.setFromEuler(ue.set(0, head, -0.35 * Math.sign(b.sp), 'YXZ'));
      anim.gulls.setMatrixAt(i, um.compose(uv.set(x, y, z), uq, us));
    });
    anim.gulls.instanceMatrix.needsUpdate = true;
  }
}
