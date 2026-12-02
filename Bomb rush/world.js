// World building blocks shared by the map and the game:
// the brick grid (every 0.5 m brick is breakable), static colliders and a static mesh batcher.
//
// The map is laid out in 1 m cells, but each 1 m cell is built from 2 x 2 x 2 bricks of CS = 0.5 m.
// Brick (i, j, k) fills x in [i*CS, (i+1)*CS], y in [j*CS, (j+1)*CS], z in [k*CS, (k+1)*CS],
// so the 1 m cell centred on integer x (from x-0.5 to x+0.5) holds bricks i = 2x-1 and 2x.
import * as THREE from 'three';

export const CS = 0.5;
export const cell = w => Math.floor(w / CS);
export const ck = (i, j, k) => ((i + 512) * 1024 + (k + 512)) * 64 + j;   // number key: i, k in -512..511, j in 0..63
export const grid = new Map();
export const buildings = [];
export const bricks = [];
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const UP = new THREE.Vector3(0, 1, 0);
const brickBox = new THREE.BoxGeometry(CS, CS, CS);

// Block textures are placed by world position (1 m tiles), so a window or brick pattern
// runs on across neighbouring bricks exactly as it would on one big block.
function worldUV(mat) {
  mat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_MAP
      {
        vec4 bwp = vec4( transformed, 1.0 );
        vec3 bwn = normal;
        #ifdef USE_INSTANCING
          bwp = instanceMatrix * bwp; bwn = mat3( instanceMatrix ) * bwn;
        #endif
        bwp = modelMatrix * bwp;
        vec3 an = abs( bwn );
        if ( an.y > 0.5 ) vMapUv = bwp.xz + 0.5;
        else if ( an.x > 0.5 ) vMapUv = vec2( bwp.z + 0.5, bwp.y );
        else vMapUv = vec2( bwp.x + 0.5, bwp.y );
      }
      #endif`);
  };
}

// ---------- Buildings and bricks ----------
export function newBuilding(kind, props = {}) {
  const b = { kind, blocks: [], alive: 0, total: 0, ...props };
  buildings.push(b);
  return b;
}
const sets = new Map();
export function blockSets() { return sets; }
// thin: a fence-like panel (0.12 m thick) standing in the middle of its 1 m cell.
// frag: colour of the shards it breaks into (null = the brick's own colour).
// spare: room for bricks turned into this material during the match (steel plating)
export function blockMaterial(mk, material, { thin = false, frag = null, glass = false, dust = true, spare = 0 } = {}) {
  worldUV(material);
  const geo = thin ? new THREE.BoxGeometry(CS, CS, 0.12) : brickBox;
  sets.set(mk, { mk, material, geo, thin, glass, dust, spare, frag: frag === null ? null : new THREE.Color(frag), list: [], mesh: null, free: [], used: 0 });
}
// Adds the 1 m cell (x, y, z) as 8 bricks. Returns the bricks, or null if the cell is taken.
export function addBlock(bld, x, y, z, mk, color, opt = {}) {
  if (grid.has(ck(2 * x, 2 * y, 2 * z))) return null;
  const s = sets.get(mk), col = new THREE.Color(color), out = [];
  const alongZ = s.thin && !!opt.rot;   // a rotated panel runs along z
  const pairs = new Map();
  for (let a = 0; a < 2; a++) for (let jj = 0; jj < 2; jj++) for (let d = 0; d < 2; d++) {
    const i = 2 * x - 1 + a, j = 2 * y + jj, k = 2 * z - 1 + d;
    // a thin panel is drawn by one layer of bricks; the other layer is an invisible twin that breaks with it
    const visible = !s.thin || (alongZ ? a === 1 : d === 1);
    const b = { id: bricks.length, i, j, k, x, y, z, bld, set: s, color: col.clone(), color0: col.clone(), alive: true, isDoor: !!opt.door, front: !!opt.front, rot: opt.rot || 0, links: null, idx: -1, twin: null, hp: 1, steel: -1 };
    bricks.push(b);   // the same map seed gives the same ids, so online players can name a brick by its number
    if (visible) { b.idx = s.list.length; s.list.push(b); }
    grid.set(ck(i, j, k), b); bld.blocks.push(b); out.push(b);
    if (s.thin) {
      const pk = (alongZ ? d : a) * 2 + jj;
      const o = pairs.get(pk);
      if (o) { o.twin = b; b.twin = o; } else pairs.set(pk, b);
    }
  }
  return out;
}
export function solidAt(i, j, k, c) {
  if (j < 0) return false;
  const b = grid.get(ck(i, j, k));
  if (!b || !b.alive) return false;
  if (b.isDoor && c && (c.house === b.bld || (c.team !== undefined && b.bld.owner && b.bld.owner.team === c.team))) return false; // owners (and teammates) walk through the door
  return true;
}
export function solidW(x, y, z, c) { return solidAt(cell(x), cell(y), cell(z), c); }
export function brickCenter(b, out) { return out.set((b.i + 0.5) * CS, (b.j + 0.5) * CS, (b.k + 0.5) * CS); }
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1);
function brickMatrix(b) {
  _q.setFromAxisAngle(UP, b.rot);
  _p.set((b.i + 0.5) * CS, (b.j + 0.5) * CS, (b.k + 0.5) * CS);
  if (b.set.thin) { if (b.rot) _p.x = b.x; else _p.z = b.z; }   // panels stand in the middle of their 1 m cell
  return _m.compose(_p, _q, _one);
}
// One instanced mesh per material for all standing bricks.
export function finishBlocks(scene) {
  for (const s of sets.values()) {
    const n = s.list.length, cap = Math.max(1, n + s.spare);
    const m = new THREE.InstancedMesh(s.geo, s.material, cap);
    m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
    s.list.forEach((b, i) => { m.setMatrixAt(i, brickMatrix(b)); m.setColorAt(i, b.color); });
    if (s.spare) { for (let i = n; i < cap; i++) m.setMatrixAt(i, ZERO); m.setColorAt(0, new THREE.Color(1, 1, 1)); }
    m.count = n;   // spare instances are only drawn once used
    s.used = n;
    scene.add(m); s.mesh = m;
  }
  for (const b of buildings) b.total = b.alive = b.blocks.length;
}
let steelSet = null;
export function hideBlock(b) {
  if (b.steel >= 0) {   // a steel brick lives in the steel mesh
    steelSet.mesh.setMatrixAt(b.steel, ZERO); steelSet.mesh.instanceMatrix.needsUpdate = true;
    steelSet.free.push(b.steel); b.steel = -1;
    return;
  }
  if (b.idx < 0) return;
  b.set.mesh.setMatrixAt(b.idx, ZERO);
  b.set.mesh.instanceMatrix.needsUpdate = true;
}
export function recolorBlock(b) {
  if (b.steel >= 0) { steelSet.mesh.setColorAt(b.steel, b.color); steelSet.mesh.instanceColor.needsUpdate = true; return; }
  if (b.idx < 0) return;
  b.set.mesh.setColorAt(b.idx, b.color);
  b.set.mesh.instanceColor.needsUpdate = true;
}
// Put a broken brick back as it was built (repair kit). Returns false if it is already standing.
export function restoreBrick(b) {
  if (b.alive) return false;
  b.alive = true; b.bld.alive++; b.hp = 1; b.burn = 0; b.wasSteel = false;
  b.color.copy(b.color0);
  if (b.idx >= 0) { b.set.mesh.setMatrixAt(b.idx, brickMatrix(b)); b.set.mesh.setColorAt(b.idx, b.color); b.set.mesh.instanceMatrix.needsUpdate = true; b.set.mesh.instanceColor.needsUpdate = true; }
  if (b.twin && !b.twin.alive) { b.twin.alive = true; b.bld.alive++; }
  return true;
}
// Turn a brick into steel (2 hits to break). A broken brick is put back as steel. Returns false when out of room.
export const STEEL_COLOR = new THREE.Color(0xb8c0c8);
export function plateBrick(b) {
  if (!steelSet) steelSet = sets.get('steel');
  if (!steelSet || b.steel >= 0 || b.set.thin) return false;
  let idx = steelSet.free.pop();
  if (idx === undefined) { if (steelSet.used >= steelSet.list.length + steelSet.spare) return false; idx = steelSet.used++; steelSet.mesh.count = steelSet.used; }
  if (b.alive) { if (b.idx >= 0) { b.set.mesh.setMatrixAt(b.idx, ZERO); b.set.mesh.instanceMatrix.needsUpdate = true; } }
  else { b.alive = true; b.bld.alive++; }
  b.steel = idx; b.hp = 2;
  b.color.copy(STEEL_COLOR).offsetHSL(0, 0, (Math.random() - 0.5) * 0.05);
  const m = steelSet.mesh;
  _q.identity(); _p.set((b.i + 0.5) * CS, (b.j + 0.5) * CS, (b.k + 0.5) * CS); _m.compose(_p, _q, _one);
  m.setMatrixAt(idx, _m); m.setColorAt(idx, b.color);
  m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true;
  return true;
}
// A first hit on steel: it dents and darkens instead of breaking.
export function dentBrick(b) {
  b.hp = 1;
  b.color.multiplyScalar(0.62).lerp(new THREE.Color(0x8a5a3a), 0.15);
  recolorBlock(b);
}

// ---------- Static colliders (props: cars, lamps, trees, dumpsters...) ----------
// Each is an upright box from the ground to height h. Kept in a coarse spatial hash.
export const colliders = [];
const CH = 4, colHash = new Map();
const hk = (i, j) => i * 10007 + j;
export function addCollider(x0, x1, z0, z1, h, tag = '') {
  const c = { x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), h, tag, _s: 0 };
  colliders.push(c);
  for (let i = Math.floor(c.x0 / CH); i <= Math.floor(c.x1 / CH); i++)
    for (let j = Math.floor(c.z0 / CH); j <= Math.floor(c.z1 / CH); j++) {
      const k = hk(i, j); let l = colHash.get(k); if (!l) colHash.set(k, l = []); l.push(c);
    }
  return c;
}
let stamp = 0;
// Calls fn for each collider overlapping the rectangle. Not re-entrant: don't call it from inside fn.
export function eachCollider(x0, x1, z0, z1, fn) {
  stamp++;
  for (let i = Math.floor(x0 / CH); i <= Math.floor(x1 / CH); i++)
    for (let j = Math.floor(z0 / CH); j <= Math.floor(z1 / CH); j++) {
      const l = colHash.get(hk(i, j)); if (!l) continue;
      for (const c of l) {
        if (c._s === stamp) continue;
        c._s = stamp;
        if (c.x1 >= x0 && c.x0 <= x1 && c.z1 >= z0 && c.z0 <= z1) fn(c);
      }
    }
}
// Height of the tallest collider at a point (0 when there is none).
export function colliderTop(x, z, pad = 0) {
  let top = 0;
  eachCollider(x - pad, x + pad, z - pad, z + pad, c => { if (c.h > top) top = c.h; });
  return top;
}

// ---------- Static mesh batching (props, ground) ----------
// Everything added here is merged into one mesh per material, so hundreds of props cost a few draw calls.
const boxCache = new Map();
export function boxGeo(w, h, d) {
  const k = w + ',' + h + ',' + d;
  let g = boxCache.get(k); if (!g) boxCache.set(k, g = new THREE.BoxGeometry(w, h, d));
  return g;
}
const nonIndexed = new WeakMap();
const _o = new THREE.Object3D();
export function mat4(x, y, z, ry = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  _o.position.set(x, y, z); _o.rotation.set(rx, ry, rz, 'YXZ'); _o.scale.set(sx, sy, sz); _o.updateMatrix();
  return _o.matrix.clone();
}
export class Batch {
  constructor() { this.byMat = new Map(); }
  add(mat, geo, matrix, color = 0xffffff) {
    let l = this.byMat.get(mat); if (!l) this.byMat.set(mat, l = []);
    l.push({ geo, matrix, color: new THREE.Color(color) });
  }
  box(mat, w, h, d, x, y, z, color, ry = 0, rx = 0, rz = 0) { this.add(mat, boxGeo(w, h, d), mat4(x, y, z, ry, rx, rz), color); }
  build(scene) {
    const v = new THREE.Vector3(), nm = new THREE.Matrix3();
    for (const [mat, list] of this.byMat) {
      let total = 0;
      const parts = list.map(p => {
        let g = p.geo;
        if (g.index) { let n = nonIndexed.get(g); if (!n) nonIndexed.set(g, n = g.toNonIndexed()); g = n; }
        total += g.attributes.position.count;
        return [g, p];
      });
      const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2), col = new Float32Array(total * 3);
      let o = 0;
      for (const [g, p] of parts) {
        nm.getNormalMatrix(p.matrix);
        const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
        for (let i = 0; i < P.count; i++, o++) {
          v.fromBufferAttribute(P, i).applyMatrix4(p.matrix); pos[o * 3] = v.x; pos[o * 3 + 1] = v.y; pos[o * 3 + 2] = v.z;
          v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); nor[o * 3] = v.x; nor[o * 3 + 1] = v.y; nor[o * 3 + 2] = v.z;
          if (U) { uv[o * 2] = U.getX(i); uv[o * 2 + 1] = U.getY(i); }
          col[o * 3] = p.color.r; col[o * 3 + 1] = p.color.g; col[o * 3 + 2] = p.color.b;
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = !mat.userData.noCast; mesh.receiveShadow = true;
      scene.add(mesh);
    }
  }
}
