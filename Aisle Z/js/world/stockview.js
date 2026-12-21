// Stock on the shelves (design 7.6, 21.1): one InstancedMesh per base shape for every piece in the shop, a price tag
// and a count tag per slot, the outline of the targeted piece, and a pool for loose items (on the floor, in hands).
// A piece is a static model with no physics body. Removing a piece hides the highest index still shown.
import * as THREE from 'three';
import { ITEMS } from '../data/items.js';
import { SHAPES } from '../data/shapes.js';
import { pileFor } from '../gen/pile.js';
import { rot } from '../gen/generate.js';
import { shapeGeometry, maxDim, FINISH } from './shapes3d.js';
import { cellUV, buildTagAtlas, buildCountAtlas } from './labels.js';

// a material whose map is read from a per-instance atlas cell (aCell = u0, v0, du, dv)
export function cellMaterial(params, key) {
  const m = new THREE.MeshStandardMaterial(params);
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aCell;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\n  vMapUv = uv * aCell.zw + aCell.xy;\n#endif');
  };
  m.customProgramCacheKey = () => 'cell-' + key;
  return m;
}
export function cellBasic(params, key) {
  const m = new THREE.MeshBasicMaterial(params);
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aCell;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\n  vMapUv = uv * aCell.zw + aCell.xy;\n#endif');
  };
  m.customProgramCacheKey = () => 'cellb-' + key;
  return m;
}
export function productMaterials(atlas) {
  return {
    paper: cellMaterial({ map: atlas, roughness: 0.72, metalness: 0, envMapIntensity: 0.5 }, 'paper'),
    gloss: cellMaterial({ map: atlas, roughness: 0.32, metalness: 0, envMapIntensity: 0.6 }, 'gloss'),
    metal: cellMaterial({ map: atlas, roughness: 0.34, metalness: 0.55 }, 'metal'),
    glass: cellMaterial({ map: atlas, roughness: 0.1, metalness: 0.05, envMapIntensity: 1.4 }, 'glass'),
  };
}
const finishOf = shape => FINISH[shape] || 'paper';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
// rotation of an orientation code (pile.js extents)
export function oriQuat(ori, out) {
  if (ori === 1) return out.setFromAxisAngle(Y, Math.PI / 2);
  if (ori === 2) return out.setFromAxisAngle(X, -Math.PI / 2);
  if (ori === 3) return out.setFromAxisAngle(Z, -Math.PI / 2);
  return out.identity();
}
export const itemScale = it => it.len / maxDim(it.shape);

export class StockView {
  constructor(scene, mats) {
    this.scene = scene; this.mats = mats;
    this.meshes = new Map();        // shape -> InstancedMesh
    this.slots = [];                // per slot: {shape, base, n, mats: Float32Array, boxes, shown}
    this.tagMesh = null; this.countMesh = null;
    this.outline = new Map();       // shape -> outline mesh
    this.outlineMat = new THREE.MeshBasicMaterial({ color: 0xffd21f, side: THREE.BackSide, transparent: true, opacity: 0.95, depthWrite: false });
    this.cur = null;
  }
  clear() {
    for (const m of this.meshes.values()) { this.scene.remove(m); m.dispose(); }
    this.meshes.clear();
    for (const m of [this.tagMesh, this.countMesh]) if (m) { this.scene.remove(m); m.geometry.dispose(); m.material.map?.dispose(); m.material.dispose(); }
    this.tagMesh = this.countMesh = null;
    this.slots = [];
    this.hideOutline();
  }
  build(L, shownCount, lang) {
    this.clear();
    this.L = L;
    // pass 1: piece matrices per slot, grouped by shape
    const per = new Map();
    for (const s of L.slots) {
      const it = ITEMS[s.it], pile = pileFor(it, s);
      const n = pile.pts.length, sc = itemScale(it);
      const mats = new Float32Array(n * 16), boxes = new Float32Array(n * 6);
      const yaw = s.yaw * Math.PI / 2;
      oriQuat(pile.ori, _q2);
      const ex = pile.ext;                                  // extents in metres in the slot's frame (pile.js)
      for (let k = 0; k < n; k++) {
        const pt = pile.pts[k];
        const [ox, oz] = rot(s.yaw, pt.x, pt.z);
        _p.set(s.x + ox, s.y + pt.y, s.z + oz);
        _q.setFromAxisAngle(Y, yaw + pt.yaw).multiply(_q2);
        _s.setScalar(sc);
        _m.compose(_p, _q, _s).toArray(mats, k * 16);
        const hx = (s.yaw & 1 ? ex[2] : ex[0]) / 2, hz = (s.yaw & 1 ? ex[0] : ex[2]) / 2, hy = ex[1] / 2;
        boxes.set([_p.x - hx, _p.y - hy, _p.z - hz, _p.x + hx, _p.y + hy, _p.z + hz], k * 6);
      }
      const rec = { id: s.id, shape: it.shape, base: 0, n, mats, boxes, shown: -1, it };
      this.slots[s.id] = rec;
      if (!per.has(it.shape)) per.set(it.shape, []);
      per.get(it.shape).push(rec);
    }
    // pass 2: one InstancedMesh per shape
    for (const [shape, recs] of per) {
      let total = 0;
      for (const r of recs) { r.base = total; total += r.n; }
      const geo = shapeGeometry(shape).clone();
      const cells = new Float32Array(total * 4);
      for (const r of recs) { const c = cellUV(r.it.idx); for (let k = 0; k < r.n; k++) cells.set(c, (r.base + k) * 4); }
      geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(cells, 4));
      const mesh = new THREE.InstancedMesh(geo, this.mats[finishOf(shape)], total);
      mesh.name = 'stock-' + shape;
      mesh.castShadow = false; mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      for (const r of recs) r.mesh = mesh;
      this.meshes.set(shape, mesh);
      this.scene.add(mesh);
    }
    for (const s of L.slots) this.setCount(s.id, shownCount(s.id), true);
    for (const m of this.meshes.values()) m.instanceMatrix.needsUpdate = true;
    this.buildTags(lang, shownCount);
  }
  setCount(slot, c, quiet = false) {
    const r = this.slots[slot];
    if (!r) return;
    c = Math.max(0, Math.min(r.n, c));
    if (r.shown === c) return;
    const arr = r.mesh.instanceMatrix.array;
    for (let k = 0; k < r.n; k++) {
      const o = (r.base + k) * 16;
      if (k < c) arr.set(r.mats.subarray(k * 16, k * 16 + 16), o);
      else arr.set(ZERO.elements, o);
    }
    r.shown = c;
    if (!quiet) r.mesh.instanceMatrix.needsUpdate = true;
    if (this.countMesh) this.setCountTag(slot, c);
    if (this.cur && this.cur.slot === slot) this.hideOutline();
  }
  // union box of the shown pieces (or of all places, for putting back into an empty slot)
  slotBox(slot, all = false) {
    const r = this.slots[slot];
    if (!r) return null;
    const n = all ? r.n : r.shown;
    if (n <= 0) return null;
    const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (let k = 0; k < n; k++) for (let a = 0; a < 3; a++) { b[a] = Math.min(b[a], r.boxes[k * 6 + a]); b[a + 3] = Math.max(b[a + 3], r.boxes[k * 6 + 3 + a]); }
    return b;
  }
  pieceMatrix(slot, k, out = new THREE.Matrix4()) { const r = this.slots[slot]; return out.fromArray(r.mats, k * 16); }
  // the outline on the piece that would be taken (the highest index shown), or on the next empty place
  showOutline(slot, k) {
    const r = this.slots[slot];
    if (!r || k < 0 || k >= r.n) { this.hideOutline(); return; }
    if (this.cur && this.cur.slot === slot && this.cur.k === k) return;
    this.hideOutline();
    let m = this.outline.get(r.shape);
    if (!m) {
      m = new THREE.Mesh(shapeGeometry(r.shape), this.outlineMat);
      m.matrixAutoUpdate = false; m.renderOrder = 2;
      this.outline.set(r.shape, m);
    }
    this.pieceMatrix(slot, k, m.matrix);
    m.matrix.multiply(_m.makeScale(1.12, 1.12, 1.12));
    this.scene.add(m);
    this.cur = { slot, k, mesh: m };
  }
  showOutlineMatrix(shape, matrix) {
    this.hideOutline();
    let m = this.outline.get(shape);
    if (!m) { m = new THREE.Mesh(shapeGeometry(shape), this.outlineMat); m.matrixAutoUpdate = false; m.renderOrder = 2; this.outline.set(shape, m); }
    m.matrix.copy(matrix).multiply(_m.makeScale(1.12, 1.12, 1.12));
    this.scene.add(m);
    this.cur = { slot: -1, k: -1, mesh: m };
  }
  hideOutline() { if (this.cur) { this.scene.remove(this.cur.mesh); this.cur = null; } }

  // ---------- price and count tags ----------
  buildTags(lang, shownCount) {
    const L = this.L;
    const keys = new Map(), entries = [];
    for (const s of L.slots) {
      const key = s.it + ':' + s.price + ':' + (s.promo ? 1 : 0);
      if (!keys.has(key)) { keys.set(key, entries.length); entries.push({ key, it: ITEMS[s.it], price: s.price, promo: s.promo }); }
    }
    const tags = buildTagAtlas(entries, lang);
    const counts = buildCountAtlas(lang);
    this.countUV = counts.uv;
    const n = L.slots.length;
    const mk = (w, h, tex, key) => {
      const g = new THREE.PlaneGeometry(w, h);
      g.setAttribute('aCell', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4));
      const mat = cellBasic({ map: tex, toneMapped: false }, key);
      const mesh = new THREE.InstancedMesh(g, mat, n);
      mesh.frustumCulled = false;
      return mesh;
    };
    this.tagMesh = mk(0.12, 0.03, tags.tex, 'tag');
    this.countMesh = mk(0.034, 0.03, counts.tex, 'count');
    const tc = this.tagMesh.geometry.attributes.aCell, cc = this.countMesh.geometry.attributes.aCell;
    for (const s of L.slots) {
      const { x, y, z, q } = tagPlace(s);
      _q.setFromAxisAngle(Y, q);
      _p.set(x, y, z); _s.set(1, 1, 1);
      this.tagMesh.setMatrixAt(s.id, _m.compose(_p, _q, _s));
      const [ox, oz] = rot(s.yaw, 0.08, 0);
      _p.set(x + ox, y, z + oz);
      this.countMesh.setMatrixAt(s.id, _m.compose(_p, _q, _s));
      tc.array.set(tags.map.get(s.it + ':' + s.price + ':' + (s.promo ? 1 : 0)) || [0, 0, 0, 0], s.id * 4);
      cc.array.set(counts.uv(Math.min(12, shownCount(s.id))), s.id * 4);
    }
    tc.needsUpdate = cc.needsUpdate = true;
    this.scene.add(this.tagMesh, this.countMesh);
  }
  setCountTag(slot, c) {
    const cc = this.countMesh.geometry.attributes.aCell;
    cc.array.set(this.countUV(Math.min(12, c)), slot * 4);
    cc.needsUpdate = true;
  }
  flush() { for (const m of this.meshes.values()) m.instanceMatrix.needsUpdate = true; }
}
// where the price tag of a slot sits: under the slot on the price rail, above a hook, on the rim of a bin
function tagPlace(s) {
  const k = s.kind;
  const ty = k === 'hook' ? s.y + s.h + 0.03 : (k === 'bin' || k === 'crate' || k === 'chest' || k === 'grill' || k === 'rack') ? s.y + Math.min(s.h, 0.3) - 0.02 : s.y - 0.035;
  const [ox, oz] = rot(s.yaw, -0.02, s.d / 2 + (k === 'hook' ? 0.02 : 0.012));
  return { x: s.x + ox, y: ty, z: s.z + oz, q: s.yaw * Math.PI / 2 };
}

// ---------- loose items (on the floor, in hands): per-shape InstancedMesh pools that grow ----------
export class ItemPool {
  constructor(scene, mats, { shadows = true } = {}) { this.scene = scene; this.mats = mats; this.pools = new Map(); this.shadows = shadows; this.handles = new Map(); this.nextH = 1; }
  pool(shape) {
    let p = this.pools.get(shape);
    if (p && p.used < p.cap) return p;
    const cap = p ? p.cap * 2 : 8;
    const geo = shapeGeometry(shape).clone();
    geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4));
    const mesh = new THREE.InstancedMesh(geo, this.mats[finishOf(shape)], cap);
    mesh.count = 0; mesh.frustumCulled = false;
    mesh.castShadow = this.shadows; mesh.receiveShadow = true;
    const np = { mesh, cap, used: 0, owners: [] };
    if (p) {                      // copy the old pool over
      for (let i = 0; i < p.used; i++) {
        p.mesh.getMatrixAt(i, _m); mesh.setMatrixAt(i, _m);
        geo.attributes.aCell.array.set(p.mesh.geometry.attributes.aCell.array.subarray(i * 4, i * 4 + 4), i * 4);
        np.owners[i] = p.owners[i]; this.handles.get(p.owners[i]).i = i;
      }
      np.used = p.used; mesh.count = p.used;
      this.scene.remove(p.mesh); p.mesh.geometry.dispose(); p.mesh.dispose();
    }
    this.scene.add(mesh);
    this.pools.set(shape, np);
    return np;
  }
  add(itemIdx) {
    const it = ITEMS[itemIdx], p = this.pool(it.shape);
    const i = p.used++;
    p.mesh.count = p.used;
    p.mesh.geometry.attributes.aCell.array.set(cellUV(itemIdx), i * 4);
    p.mesh.geometry.attributes.aCell.needsUpdate = true;
    const h = this.nextH++;
    p.owners[i] = h;
    this.handles.set(h, { shape: it.shape, i, it, scale: itemScale(it) });
    return h;
  }
  // pose: position (Vector3), quaternion (Quaternion); the item's own scale is applied here
  set(h, pos, quat, extraScale = 1) {
    const r = this.handles.get(h);
    if (!r) return;
    const p = this.pools.get(r.shape);
    _s.setScalar(r.scale * extraScale);
    p.mesh.setMatrixAt(r.i, _m.compose(pos, quat, _s));
    p.mesh.instanceMatrix.needsUpdate = true;
  }
  matrixOf(h, out) { const r = this.handles.get(h); if (!r) return null; this.pools.get(r.shape).mesh.getMatrixAt(r.i, out); return out; }
  remove(h) {
    const r = this.handles.get(h);
    if (!r) return;
    const p = this.pools.get(r.shape);
    const last = p.used - 1;
    if (r.i !== last) {           // move the last instance into the hole
      p.mesh.getMatrixAt(last, _m); p.mesh.setMatrixAt(r.i, _m);
      const a = p.mesh.geometry.attributes.aCell.array;
      a.set(a.subarray(last * 4, last * 4 + 4), r.i * 4);
      const oh = p.owners[last]; p.owners[r.i] = oh; this.handles.get(oh).i = r.i;
    }
    p.used--; p.mesh.count = p.used;
    p.mesh.instanceMatrix.needsUpdate = true; p.mesh.geometry.attributes.aCell.needsUpdate = true;
    this.handles.delete(h);
  }
  clear() { for (const p of this.pools.values()) { this.scene.remove(p.mesh); p.mesh.geometry.dispose(); p.mesh.dispose(); } this.pools.clear(); this.handles.clear(); }
}
