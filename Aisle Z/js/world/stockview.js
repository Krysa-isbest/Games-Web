// Stock on the shelves (design 7.6, 21.1): one InstancedMesh per base shape for every piece in the shop, a price tag
// and a count tag per slot, the outline of the targeted piece, and a pool for loose items (on the floor, in hands).
// A piece is a static model with no physics body. Removing a piece hides the highest index still shown.
import * as THREE from 'three';
import { ITEMS } from '../data/items.js';
import { SHAPES, dimsOf } from '../data/shapes.js';
import { pileFor, TRAY_T } from '../gen/pile.js';
import { rot } from '../gen/generate.js';
import { shapeGeometry, FINISH } from './shapes3d.js';
import { modelLook, outerShell, fixtureParts, packColors } from './models.js';
import { reactOf } from '../data/models.js';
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
// what an item is drawn with: its real model when that is loaded, else its base shape stretched to the item's size.
// kind: 'full' (in hands, on the floor) | 'shelf' | 'open' (after its reaction) | 'bare' (without its packaging)
export const kindOf = st => (st === 2 ? 'bare' : st ? 'open' : 'full');
export function itemLook(it, kind, mats) {
  const m = modelLook(it, kind);
  if (m) {
    // an open chips bag is seen from inside too, so its outline is the closed bag's, squeezed to the new size
    const rk = kind === 'open' ? reactOf(it).kind : '', a = dimsOf(it), b = rk ? dimsOf(it, 1) : a, closed = rk === 'pop' ? modelLook(it, 'shelf') : null;
    return { key: m.key, geo: m.geo, mat: m.mat, cell: m.cell, sc: [1, 1, 1], line: closed ? { key: m.key, geo: closed.geo, sc: [b[0] / a[0], b[1] / a[1], b[2] / a[2]] } : { key: m.key, geo: rk === 'glass' || rk === 'dust' || rk === 'splat' ? outerShell(m.key, m.geo) : m.geo, sc: [1, 1, 1] } };
  }
  const geo = shapeGeometry(it.shape), p = SHAPES[it.shape].d, d = dimsOf(it, kind === 'open' ? 1 : kind === 'bare' ? 2 : 0);
  return { key: 'shape:' + it.shape, geo, mat: mats[finishOf(it.shape)], cell: cellUV(it.idx), sc: [d[0] / p[0], d[1] / p[1], d[2] / p[2]], line: { key: 'shape:' + it.shape, geo, sc: [1, 1, 1] } };
}

export class StockView {
  constructor(scene, mats) {
    this.scene = scene; this.mats = mats;
    this.meshes = new Map();        // look key -> InstancedMesh
    this.trayMesh = null;
    this.slots = [];                // per slot: {look, base, n, mats: Float32Array, boxes, shown}
    this.tagMesh = null; this.countMesh = null;
    this.outline = new Map();       // look key -> outline mesh
    this.outlineMat = new THREE.MeshBasicMaterial({ color: 0xffd21f, side: THREE.BackSide, transparent: true, opacity: 0.95, depthWrite: false });
    this.cur = null;
  }
  clear() {
    for (const m of this.meshes.values()) { this.scene.remove(m); m.geometry.dispose(); m.dispose(); }      // the geometry is this mesh's own copy (build)
    this.meshes.clear();
    for (const m of [this.tagMesh, this.countMesh]) if (m) { this.scene.remove(m); m.geometry.dispose(); m.material.map?.dispose(); m.material.dispose(); }
    this.tagMesh = this.countMesh = null;
    if (this.trayMesh) { this.scene.remove(this.trayMesh); this.trayMesh.geometry.dispose(); this.trayMesh.material.dispose(); this.trayMesh.dispose(); this.trayMesh = null; }
    this.slots = [];
    this.hideOutline();
  }
  build(L, shownCount, lang) {
    this.clear();
    this.L = L;
    // pass 1: piece matrices per slot, grouped by what they are drawn with
    const per = new Map(), trays = [];
    for (const s of L.slots) {
      const it = ITEMS[s.it], pile = pileFor(it, s);
      const n = pile.pts.length, look = itemLook(it, 'shelf', this.mats);
      if (pile.tray) trays.push({ s, it, t: pile.tray });
      const mats = new Float32Array(n * 16), boxes = new Float32Array(n * 6);
      const yaw = s.yaw * Math.PI / 2;
      oriQuat(pile.ori, _q2);
      const ex = pile.ext;                                  // extents in metres in the slot's frame (pile.js)
      for (let k = 0; k < n; k++) {
        const pt = pile.pts[k];
        const [ox, oz] = rot(s.yaw, pt.x, pt.z);
        _p.set(s.x + ox, s.y + pt.y, s.z + oz);
        _q.setFromAxisAngle(Y, yaw + pt.yaw).multiply(_q2);
        _s.fromArray(look.sc);
        _m.compose(_p, _q, _s).toArray(mats, k * 16);
        const hx = (s.yaw & 1 ? ex[2] : ex[0]) / 2, hz = (s.yaw & 1 ? ex[0] : ex[2]) / 2, hy = ex[1] / 2;
        boxes.set([_p.x - hx, _p.y - hy, _p.z - hz, _p.x + hx, _p.y + hy, _p.z + hz], k * 6);
      }
      const rec = { id: s.id, look, base: 0, n, mats, boxes, shown: -1, it };
      this.slots[s.id] = rec;
      if (!per.has(look.key)) per.set(look.key, []);
      per.get(look.key).push(rec);
    }
    // pass 2: one InstancedMesh per look
    for (const [key, recs] of per) {
      let total = 0;
      for (const r of recs) { r.base = total; total += r.n; }
      const geo = recs[0].look.geo.clone();
      const cells = new Float32Array(total * 4);
      for (const r of recs) { const c = r.look.cell; for (let k = 0; k < r.n; k++) cells.set(c, (r.base + k) * 4); }
      geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(cells, 4));
      const mesh = new THREE.InstancedMesh(geo, recs[0].look.mat, total);
      mesh.name = 'stock-' + key;
      mesh.castShadow = false; mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      for (const r of recs) r.mesh = mesh;
      this.meshes.set(key, mesh);
      this.scene.add(mesh);
    }
    this.buildTrays(trays);
    for (const s of L.slots) this.setCount(s.id, shownCount(s.id), true);
    for (const m of this.meshes.values()) m.instanceMatrix.needsUpdate = true;
    this.buildTags(lang, shownCount);
  }
  // open cardboard display boxes: floor, back, two sides, and a low front in the colour of the product
  buildTrays(list) {
    if (!list.length) return;
    const mesh = this.trayMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.9, envMapIntensity: 0.4 }), list.length * 5);
    mesh.name = 'trays'; mesh.frustumCulled = false; mesh.receiveShadow = true;
    const card = new THREE.Color('#c19a66'), front = new THREE.Color(), T = TRAY_T;
    let k = 0;
    for (const { s, it, t } of list) {
      front.set(packColors(it)[0]);
      _q.setFromAxisAngle(Y, s.yaw * Math.PI / 2);
      const wall = (w, h, d, x, y, z, col) => {
        const [ox, oz] = rot(s.yaw, t.x + x, t.z + z);
        mesh.setMatrixAt(k, _m.compose(_p.set(s.x + ox, s.y + y, s.z + oz), _q, _s.set(w, h, d)));
        mesh.setColorAt(k++, col);
      };
      wall(t.w - 2 * T, T, t.d - 2 * T, 0, T / 2 + 0.0004, 0, card);
      wall(t.w, t.back, T, 0, t.back / 2 + 0.0004, -t.d / 2 + T / 2, card);
      for (const e of [-1, 1]) wall(T, t.side, t.d - 2 * T, e * (t.w / 2 - T / 2), t.side / 2 + 0.0004, 0, card);
      wall(t.w, t.front, T, 0, t.front / 2 + 0.0004, t.d / 2 - T / 2, front);
    }
    this.scene.add(mesh);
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
    const m = this.outlineFor(r.look.line);
    this.pieceMatrix(slot, k, m.matrix);
    m.matrix.multiply(_m.makeScale(1.12, 1.12, 1.12));
    this.scene.add(m);
    this.cur = { slot, k, mesh: m };
  }
  outlineFor(line) {
    let m = this.outline.get(line.key);
    if (!m) { m = new THREE.Mesh(line.geo, this.outlineMat); m.matrixAutoUpdate = false; m.renderOrder = 2; this.outline.set(line.key, m); }
    return m;
  }
  showOutlineMatrix(look, matrix) {        // a loose item: look from ItemPool.lookOf
    this.hideOutline();
    const m = this.outlineFor(look.line), k = look.line.sc;
    m.matrix.copy(matrix).multiply(_m.makeScale(1.12 * k[0], 1.12 * k[1], 1.12 * k[2]));
    this.scene.add(m);
    this.cur = { slot: -1, k: -1, mesh: m };
  }
  hideOutline() { if (this.cur) { this.scene.remove(this.cur.mesh); this.cur = null; } }

  // ---------- price and count tags ----------
  buildTags(lang, shownCount) {
    const L = this.L;
    if (!L.slots.length) return;                            // the entrance hall sells nothing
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
      const { x, y, z, q } = tagPlace(s, L.fixtures[s.fx]);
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
// (TAG: kind -> [distance of the fixture's front plane from its centre, height against the slot floor, 1 = has a price rail])
const TAG = {
  shelf: [0, -0.035, 1], gondola: [0.4, -0.035, 1], fridge: [0.15, -0.035, 1], upright: [0.15, -0.035, 1], bread: [0.012, -0.035],
  bay: [0.08, -0.0125], cage: [-0.038, -0.0275], stand: [0.28, -0.0125], promo: [0.26, -0.0125], impulse: [0.32, -0.006],
  bigrack: [0.4, -0.05], pallet: [0.46, -0.03], boxes: [0.382, 0.1], case: [0.32, -0.035], weaponrack: [-0.46, 0.26],
};
// where a furniture model carries the tag somewhere else than its simple shape
const TAG_MODEL = { bay: [0.0815, -0.028], cage: [-0.0365, -0.0255], stand: [0.285, -0.019], promo: [0.2606, -0.0325], pallet: [0.42, -0.03] };
export function tagPlace(s, f) {
  const k = f.kind, front = (s.z - f.cz) * [1, 0, -1, 0][s.yaw] + (s.x - f.cx) * [0, 1, 0, -1][s.yaw];   // slot centre along its own front
  const model = !!fixtureParts(k);
  let x = -0.02, y, plane;
  if (s.kind === 'hook') { y = s.y + s.h + 0.03; plane = front + s.d / 2 + 0.0185; }
  else if (k === 'bin') { y = 0.69; plane = 0.31; }
  else if (k === 'crate') { y = s.y + 0.1; plane = front + s.d / 2 + 0.012; }                    // the front board of the crate
  else if (k === 'chest') { y = front > 0 ? 0.74 : 0.785; plane = 0.42; }                         // both rows on the front of the chest
  else if (k === 'grill') { y = 0.925; plane = 0.13; x += (Math.round((front + 0.32) / 0.09) - 1.5) * 0.2; }
  else {
    const t = model && TAG_MODEL[k] || TAG[k] || [front + s.d / 2 + 0.012, -0.035];
    y = s.y + t[1]; plane = t[0];
    if (k === 'gondola' && s.promo) plane = 0.488;                               // end cap
    if (k === 'impulse' && s.level === 0) { y = 0.925; plane = 0.35; }                            // on the edge of the counter
    if (k === 'fridge' || k === 'upright') {
      x -= ((s.x - f.cx) * [1, 0, -1, 0][s.yaw] - (s.z - f.cz) * [0, 1, 0, -1][s.yaw]) * 0.03;      // clear of the door frame
      if (s.level === 0) { y = 0.168; plane = model ? 0.182 : 0.188; }                              // on the grille below the door
    }
    if (k === 'promo' && model && s.level === 1) { y = s.y - 0.0155; plane = 0.26; }              // on the lip of the upper shelf
    if (k === 'case' && s.level === 1) { y = s.y - 0.012; plane = 0.3; }                          // on the glass shelf inside
    if (t[2]) plane += model ? 0.008 : 0.012;                                                      // in the groove of the rail | on the box rail
  }
  const [ox, oz] = rot(s.yaw, x, plane + 0.0015 - front);
  return { x: s.x + ox, y, z: s.z + oz, q: s.yaw * Math.PI / 2 };
}

// ---------- loose items (on the floor, in hands): one growing InstancedMesh per look ----------
export class ItemPool {
  constructor(scene, mats, { shadows = true } = {}) { this.scene = scene; this.mats = mats; this.pools = new Map(); this.shadows = shadows; this.handles = new Map(); this.nextH = 1; }
  pool(look) {
    let p = this.pools.get(look.key);
    if (p && p.used < p.cap) return p;
    const cap = p ? p.cap * 2 : 8;
    const geo = look.geo.clone();
    geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4));
    const mesh = new THREE.InstancedMesh(geo, look.mat, cap);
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
    this.pools.set(look.key, np);
    return np;
  }
  // st = 1: after its reaction (a popped bag), 2: without its packaging
  add(itemIdx, st = 0, h = this.nextH++) {
    const it = ITEMS[itemIdx], look = itemLook(it, kindOf(st), this.mats), p = this.pool(look);
    const i = p.used++;
    p.mesh.count = p.used;
    p.mesh.geometry.attributes.aCell.array.set(look.cell, i * 4);
    p.mesh.geometry.attributes.aCell.needsUpdate = true;
    p.mesh.setMatrixAt(i, ZERO);                                  // not shown before its first pose
    p.mesh.instanceMatrix.needsUpdate = true;
    p.owners[i] = h;
    this.handles.set(h, { key: look.key, look, i, it, st, pose: null });
    return h;
  }
  lookOf(h) { return this.handles.get(h)?.look || null; }
  // models arrived: items drawn as simple shapes change to their model, in place
  refresh() {
    for (const [h, r] of [...this.handles]) {
      if (itemLook(r.it, kindOf(r.st), this.mats).key === r.key) continue;
      this.remove(h);
      this.add(r.it.idx, r.st, h);
      if (r.pose) this.set(h, r.pose.p, r.pose.q, r.pose.s);
    }
  }
  // pose: position (Vector3), quaternion (Quaternion); the item's own scale is applied here
  set(h, pos, quat, extraScale = 1) {
    const r = this.handles.get(h);
    if (!r) return;
    const p = this.pools.get(r.key);
    if (r.pose) { r.pose.p.copy(pos); r.pose.q.copy(quat); r.pose.s = extraScale; } else r.pose = { p: pos.clone(), q: quat.clone(), s: extraScale };
    _s.fromArray(r.look.sc).multiplyScalar(extraScale);
    p.mesh.setMatrixAt(r.i, _m.compose(pos, quat, _s));
    p.mesh.instanceMatrix.needsUpdate = true;
  }
  matrixOf(h, out) { const r = this.handles.get(h); if (!r) return null; this.pools.get(r.key).mesh.getMatrixAt(r.i, out); return out; }
  remove(h) {
    const r = this.handles.get(h);
    if (!r) return;
    const p = this.pools.get(r.key);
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
