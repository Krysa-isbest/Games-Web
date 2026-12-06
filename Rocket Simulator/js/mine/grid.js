// The mine's rock: a grid of 0.8 m cells seen from above. A cell is solid rock or open tunnel. Rock cells next to
// the tunnel are drawn as craggy instanced blocks (the crags come from world-space noise in the vertex shader, so
// neighbouring blocks line up); the floor and the ceiling are two noisy planes. Ore sits in cells as a vein
// (coloured specks on the rock) with a number of pieces left.
import * as THREE from 'three';

export const S = 0.8;            // cell size (m)
export const TH = 2.8;           // tunnel height: the ceiling
export const NX = 61, NZ = 110;  // cells across (x) and deep (toward -z)
export const CI = 30;            // the column at x = 0
export const PZ = -3.0;          // the portal: row 0 starts here and rows run toward -z
export const cx = (i) => (i - CI) * S;
export const cz = (k) => PZ - (k + 0.5) * S;
export const ci = (x) => Math.round(x / S) + CI;
export const ck = (z) => Math.floor((PZ - z) / S);

// value  name  model  price  vein colour  metal
export const ORES = [
  null,
  { id: 1, name: 'Coal', model: 'ore_coal', price: 3, vein: [0.05, 0.045, 0.04], metal: 0.0 },
  { id: 2, name: 'Iron ore', model: 'ore_iron', price: 7, vein: [0.55, 0.2, 0.1], metal: 0.4 },
  { id: 3, name: 'Copper ore', model: 'ore_copper', price: 11, vein: [0.12, 0.55, 0.33], metal: 0.2 },
  { id: 4, name: 'Quartz', model: 'ore_quartz', price: 5, vein: [0.92, 0.9, 0.84], metal: 0.0 },
  { id: 5, name: 'Silver ore', model: 'ore_silver', price: 22, vein: [0.66, 0.7, 0.76], metal: 0.85 },
  { id: 6, name: 'Gold in quartz', model: 'ore_gold_quartz', price: 45, vein: [0.98, 0.76, 0.22], metal: 0.9 },
  { id: 7, name: 'Gold nugget', model: 'ore_gold_nugget', price: 110, vein: [1.0, 0.82, 0.18], metal: 1.0 },
  // rare finds: hidden in the rock, never in a vein; they sell high, and the first one sold opens the best parts
  { id: 8, name: 'Amethyst geode', model: 'find_geode', price: 150, find: true },
  { id: 9, name: 'Emerald in rock', model: 'find_emerald', price: 260, find: true },
  { id: 10, name: 'Ammonite fossil', model: 'find_ammonite', price: 120, find: true },
  { id: 11, name: 'Trilobite fossil', model: 'find_trilobite', price: 180, find: true },
  { id: 12, name: "A miner's pocket watch", model: 'find_watch', price: 90, find: true },
  { id: 13, name: 'An old rusted pick', model: 'find_pick', price: 40, find: true },
  { id: 14, name: 'A pouch of old coins', model: 'find_pouch', price: 200, find: true },
];

// small seeded noise for the generator
function hash2(x, y, s) { let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, s), b = hash2(xi + 1, yi, s), c = hash2(xi, yi + 1, s), d = hash2(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const band = (k, a, b, soft = 6) => Math.min(1, Math.max(0, Math.min((k - a) / soft + 1, (b - k) / soft + 1)));

// GLSL: the same kind of value noise, for the crags and the rock colour
export const ROCK_NOISE = `
float rHash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float rNoise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(rHash(i), rHash(i + vec3(1,0,0)), f.x), mix(rHash(i + vec3(0,1,0)), rHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(rHash(i + vec3(0,0,1)), rHash(i + vec3(1,0,1)), f.x), mix(rHash(i + vec3(0,1,1)), rHash(i + vec3(1,1,1)), f.x), f.y), f.z); }
vec3 rockColour(vec3 w){
  float st = rNoise(vec3(w.x * 0.35, w.y * 2.6, w.z * 0.35));
  float big = rNoise(w * 0.6), fine = rNoise(w * 5.0);
  vec3 c = mix(vec3(0.30, 0.27, 0.24), vec3(0.50, 0.45, 0.38), st);
  c = mix(c, vec3(0.42, 0.33, 0.24), smoothstep(0.55, 0.85, big) * 0.55);
  return c * (0.82 + 0.3 * fine);
}`;

// mode: 'wall' (instanced, crags in x/z, veins per instance), 'floor' or 'ceil'
export function rockMaterial(mode) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.93, metalness: 0.0, flatShading: true });
  m.onBeforeCompile = (sh) => {
    const inst = mode === 'wall';
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vRW;\n${inst ? 'attribute vec4 aVein; varying vec4 vVein;' : ''}\n${ROCK_NOISE}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  vec3 wq = (modelMatrix * ${inst ? 'instanceMatrix * ' : ''}vec4(transformed, 1.0)).xyz;
  ${mode === 'wall' ? `transformed.xz += (vec2(rNoise(wq * 1.25), rNoise(wq * 1.25 + vec3(17.1, 3.2, 9.4))) - 0.5) * 0.42
                 + (vec2(rNoise(wq * 3.6 + 5.0), rNoise(wq * 3.6 + 11.0)) - 0.5) * 0.12;`
        : mode === 'floor' ? 'transformed.y += (rNoise(wq * 1.7) - 0.5) * 0.07 + (rNoise(wq * 6.0) - 0.5) * 0.02;'
        : 'transformed.y -= rNoise(wq * 0.9) * 0.32 + rNoise(wq * 3.3) * 0.1;'}
  vRW = (modelMatrix * ${inst ? 'instanceMatrix * ' : ''}vec4(transformed, 1.0)).xyz;
  ${inst ? 'vVein = aVein;' : ''}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vRW;\n${inst ? 'varying vec4 vVein;' : ''}\n${ROCK_NOISE}\nfloat gSpeck = 0.0; float gMetal = 0.0;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  diffuseColor.rgb = rockColour(vRW)${mode === 'floor' ? ' * vec3(0.92, 0.88, 0.82)' : ''};
  ${inst ? `if (vVein.r + vVein.g + vVein.b > 0.001) {
    float sp = smoothstep(0.66, 0.8, rNoise(vRW * 7.0 + 3.0)) + smoothstep(0.72, 0.9, rNoise(vec3(vRW.x * 1.4 + vRW.z * 1.4, vRW.y * 9.0, 2.0))) * 0.8;
    gSpeck = clamp(sp, 0.0, 1.0); gMetal = vVein.a;
    diffuseColor.rgb = mix(diffuseColor.rgb, vVein.rgb, gSpeck);
  }` : ''}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.32, gSpeck * gMetal);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor = gSpeck * gMetal;');
  };
  m.customProgramCacheKey = () => 'mineRock_' + mode;
  return m;
}

export class Grid {
  constructor(scene, seed = 1897) {
    this.scene = scene;
    this.seed = seed;
    const n = NX * NZ;
    this.open = new Uint8Array(n);
    this.hp = new Float32Array(n);
    this.ore = new Uint8Array(n);
    this.yld = new Uint8Array(n);
    this.fill = new Uint8Array(n);     // cells refilled by a collapse (harder, coal or stone)
    this.generate();
    // walls
    const geo = new THREE.BoxGeometry(S, TH + 0.8, S, 3, 9, 3);
    geo.translate(0, (TH + 0.8) / 2 - 0.35, 0);
    this.maxInst = 5000;
    this.veinAttr = new THREE.InstancedBufferAttribute(new Float32Array(this.maxInst * 4), 4);
    geo.setAttribute('aVein', this.veinAttr);
    this.walls = new THREE.InstancedMesh(geo, rockMaterial('wall'), this.maxInst);
    this.walls.castShadow = true; this.walls.receiveShadow = true;
    this.walls.frustumCulled = false;
    this.walls.userData.kind = 'rock';
    scene.add(this.walls);
    // floor and ceiling over the whole grid
    const W = NX * S, D = NZ * S;
    this.floor = new THREE.Mesh(planeFor(W, D, 0.4, false), rockMaterial('floor'));
    this.floor.position.set(0, 0, PZ - D / 2);
    this.floor.receiveShadow = true;
    scene.add(this.floor);
    this.ceil = new THREE.Mesh(planeFor(W, D, 0.5, true), rockMaterial('ceil'));
    this.ceil.position.set(0, TH, PZ - D / 2);
    this.ceil.receiveShadow = true; this.ceil.castShadow = true;
    scene.add(this.ceil);
    this.rebuild();
  }

  idx(i, k) { return k * NX + i; }
  inside(i, k) { return i >= 0 && i < NX && k >= 0 && k < NZ; }
  isOpen(i, k) { return this.inside(i, k) && this.open[this.idx(i, k)] === 1; }

  // is the point (x, z) inside rock? (the yard, z > PZ, is never rock here: the terrain handles it)
  solidAt(x, z) {
    if (z > PZ) return false;
    return !this.isOpen(ci(x), ck(z));
  }

  generate() {
    const s = this.seed;
    for (let k = 0; k < NZ; k++) for (let i = 0; i < NX; i++) {
      const j = this.idx(i, k);
      const edge = i < 2 || i >= NX - 2 || k >= NZ - 2;
      this.open[j] = 0;
      this.hp[j] = edge ? Infinity : 1 + Math.max(0, k - 12) / 34;
      this.ore[j] = 0; this.yld[j] = 0; if (this.fill) this.fill[j] = 0;
      if (edge) continue;
      const x = i - CI;
      // veins: noise blobs in depth bands, rarer ores win
      const pick = [
        [7, band(k, 58, 200, 10) * (vnoise(i * 0.5, k * 0.5, s + 7) > 0.88 ? 1 : 0), 1, 1],
        [6, band(k, 40, 200, 8) * (vnoise(i * 0.28, k * 0.28, s + 6) > 0.82 ? 1 : 0), 1, 2],
        [5, band(k, 28, 90, 8) * (vnoise(i * 0.3, k * 0.3, s + 5) > 0.81 ? 1 : 0), 2, 3],
        [3, band(k, 16, 70, 6) * (vnoise(i * 0.33, k * 0.33, s + 3) > 0.79 ? 1 : 0), 2, 3],
        [2, band(k, 8, 50, 6) * (vnoise(i * 0.35, k * 0.35, s + 2) > 0.77 ? 1 : 0), 2, 4],
        [4, band(k, 6, 70, 6) * (vnoise(i * 0.4, k * 0.4, s + 4) > 0.81 ? 1 : 0), 2, 3],
        // coal comes in flat seams: stretched noise
        [1, band(k, 3, 40, 6) * (vnoise(i * 0.12, k * 0.42, s + 1) > 0.72 ? 1 : 0), 3, 5],
      ];
      for (const [id, on, a, b] of pick) {
        if (on > 0 && hash2(i, k, s + 99) < on) {
          this.ore[j] = id;
          this.yld[j] = a + Math.floor(hash2(i, k, s + 50 + id) * (b - a + 1));
          break;
        }
      }
      void x;
    }
    // the starter tunnel: 3 cells wide, 14 deep
    for (let k = 0; k < 14; k++) for (let i = CI - 1; i <= CI + 1; i++) this.open[this.idx(i, k)] = 1;
    // hand-placed: a coal seam in the face, iron in the left wall, quartz on the right
    for (let k = 14; k <= 16; k++) for (let i = CI - 2; i <= CI + 1; i++) { const j = this.idx(i, k); if (!this.ore[j]) { this.ore[j] = 1; this.yld[j] = 4; } }
    for (let k = 7; k <= 9; k++) { const j = this.idx(CI - 2, k); this.ore[j] = 2; this.yld[j] = 3; }
    for (let k = 11; k <= 12; k++) { const j = this.idx(CI + 2, k); this.ore[j] = 4; this.yld[j] = 3; }
  }

  // which rock cells to draw: any rock cell touching open tunnel (diagonals too), and the portal row near the mouth
  rebuild() {
    const m = new THREE.Matrix4();
    let n = 0;
    const v = this.veinAttr.array;
    this.instCell = this.instCell || new Int32Array(this.maxInst);
    for (let k = 0; k < NZ && n < this.maxInst; k++) for (let i = 0; i < NX && n < this.maxInst; i++) {
      const j = this.idx(i, k);
      if (this.open[j]) continue;
      let near = k === 0 && Math.abs(i - CI) <= 4;
      for (let dk = -1; dk <= 1 && !near; dk++) for (let di = -1; di <= 1 && !near; di++) if (this.isOpen(i + di, k + dk)) near = true;
      if (!near) continue;
      m.makeTranslation(cx(i), 0, cz(k));
      this.walls.setMatrixAt(n, m);
      this.instCell[n] = j;
      const o = this.yld[j] > 0 ? ORES[this.ore[j]] : null;
      v[n * 4] = o ? o.vein[0] : 0; v[n * 4 + 1] = o ? o.vein[1] : 0; v[n * 4 + 2] = o ? o.vein[2] : 0; v[n * 4 + 3] = o ? o.metal : 0;
      n++;
    }
    this.walls.count = n;
    this.walls.instanceMatrix.needsUpdate = true;
    this.veinAttr.needsUpdate = true;
  }

  // Cast a ray through the tunnel (only the part at z < PZ): the first rock wall, the floor or the ceiling.
  // Returns { t, point, normal, surface: 'wall' | 'floor' | 'ceil', i, k } or null within maxT.
  raycast(o, d, maxT) {
    let best = null;
    const tryPlane = (y, surface, ny) => {
      if (Math.abs(d.y) < 1e-6) return;
      const t = (y - o.y) / d.y;
      if (t <= 0 || t > maxT || (best && t >= best.t)) return;
      const x = o.x + d.x * t, z = o.z + d.z * t;
      if (z > PZ) return;
      if (this.solidAt(x, z)) return;
      best = { t, point: new THREE.Vector3(x, y, z), normal: new THREE.Vector3(0, ny, 0), surface, i: ci(x), k: ck(z) };
    };
    tryPlane(0, 'floor', 1);
    tryPlane(TH, 'ceil', -1);
    // DDA over the cells in x/z
    const step = 0.05;
    let prevSolid = this.solidAt(o.x, o.z);
    if (prevSolid) return best;
    const lim = Math.min(maxT, best ? best.t : maxT);
    for (let t = step; t <= lim; t += step) {
      const x = o.x + d.x * t, z = o.z + d.z * t, y = o.y + d.y * t;
      if (y < 0 || y > TH) break;
      if (z > PZ) continue;
      if (this.solidAt(x, z)) {
        // refine
        let a = t - step, b = t;
        for (let r = 0; r < 6; r++) { const mdl = (a + b) / 2; if (this.solidAt(o.x + d.x * mdl, o.z + d.z * mdl)) b = mdl; else a = mdl; }
        const px = o.x + d.x * a, pz = o.z + d.z * a;
        const i = ci(o.x + d.x * b), k = ck(o.z + d.z * b);
        // the normal points from the rock cell into the open one
        const ox = px - cx(i), oz = pz - cz(k);
        const normal = Math.abs(ox) > Math.abs(oz) ? new THREE.Vector3(Math.sign(ox), 0, 0) : new THREE.Vector3(0, 0, Math.sign(oz));
        return { t: a, point: new THREE.Vector3(px, o.y + d.y * a, pz), normal, surface: 'wall', i, k };
      }
    }
    return best;
  }

  // push a circle (x, z, r) out of rock; returns the corrected [x, z]
  collide(x, z, r) {
    if (z - r > PZ) return [x, z];
    const i0 = ci(x - r - S), i1 = ci(x + r + S), k0 = ck(z + r + S), k1 = ck(z - r - S);
    for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) {
      if (k < 0) continue;
      if (this.isOpen(i, k)) continue;
      const minx = cx(i) - S / 2, maxx = cx(i) + S / 2, maxz = PZ - k * S, minz = maxz - S;
      const qx = Math.max(minx, Math.min(x, maxx)), qz = Math.max(minz, Math.min(z, maxz));
      const dx = x - qx, dz = z - qz, d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-9) { const d = Math.sqrt(d2), p = (r - d) / d; x += dx * p; z += dz * p; }
      else {
        // centre inside the cell: out by the shortest way
        const e = [x - minx, maxx - x, z - minz, maxz - z];
        const m = Math.min(...e);
        if (m === e[0]) x = minx - r; else if (m === e[1]) x = maxx + r; else if (m === e[2]) z = minz - r; else z = maxz + r;
      }
    }
    return [x, z];
  }

  // a collapse fills an open cell with fallen rock: half again as hard, sometimes coal, never gold
  refill(i, k, coal) {
    const j = this.idx(i, k);
    this.open[j] = 0;
    if (!this.fill[j]) this.hp[j] *= 1.5;
    this.fill[j] = 1;
    this.ore[j] = coal ? 1 : 0;
    this.yld[j] = coal ? 2 + (j % 2) : 0;
  }

  // save: which cells are open and how much ore is left (the rest comes back from the seed)
  toJSON() {
    let open = '', yl = '', fill = '';
    for (let j = 0; j < this.open.length; j++) { open += this.open[j]; yl += Math.min(9, this.yld[j]); fill += this.fill[j]; }
    return { seed: this.seed, open, yld: yl, fill };
  }
  load(d) {
    if (!d || d.seed == null) return;
    this.seed = d.seed;
    this.generate();
    if (d.open?.length === this.open.length) for (let j = 0; j < this.open.length; j++) this.open[j] = d.open.charCodeAt(j) - 48;
    if (d.yld?.length === this.yld.length) for (let j = 0; j < this.yld.length; j++) { this.yld[j] = d.yld.charCodeAt(j) - 48; if (!this.yld[j]) this.ore[j] = 0; }
    if (d.fill?.length === this.fill.length) for (let j = 0; j < this.fill.length; j++) if (d.fill.charCodeAt(j) === 49) { this.fill[j] = 1; this.hp[j] *= 1.5; if (this.yld[j]) this.ore[j] = 1; }
    this.rebuild();
  }
}

// a subdivided plane lying flat (normal +y for the floor, -y for the ceiling); the shader pushes its vertices in y
function planeFor(W, D, step, down) {
  const g = new THREE.PlaneGeometry(W, D, Math.round(W / step), Math.round(D / step));
  g.rotateX(down ? Math.PI / 2 : -Math.PI / 2);
  return g;
}