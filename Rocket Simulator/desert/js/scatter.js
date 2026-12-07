// Build C: rocks and dry scrub across the desert, so the ground has things on it that show scale and
// get blown away. Two instanced meshes (one draw call each). A crater clears what is inside it;
// resetting the ground brings everything back.
import * as THREE from 'three';
import { groundHeight } from './world.js';
import { noBuild } from './base.js';

const ROCKS = 2600, SCRUB = 3200, REACH = 2600;

function rng(seed) { return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export class Scatter {
  constructor(scene, seed = 7) {
    this.scene = scene;
    const r = rng(seed);
    this.sets = [
      this.make(r, ROCKS, new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, flatShading: true }),
        () => { const s = 0.12 + Math.pow(r(), 3) * 1.4; return [s * (0.8 + r() * 0.6), s * (0.45 + r() * 0.35), s * (0.8 + r() * 0.6), -0.25 * s]; },
        (c) => c.setRGB(0.42 + r() * 0.12, 0.34 + r() * 0.08, 0.26 + r() * 0.06), true),
      this.make(r, SCRUB, new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true }),
        () => { const s = 0.25 + r() * 0.6; return [s * (1 + r() * 0.5), s * (0.5 + r() * 0.4), s * (1 + r() * 0.5), 0]; },
        (c) => c.setRGB(0.30 + r() * 0.12, 0.29 + r() * 0.08, 0.16 + r() * 0.05), false),
    ];
  }
  make(r, n, geo, mat, size, colour, shadow) {
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    const items = [];
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      let x, z, k = 0;
      // more of them near the base (where people look), none inside the no-build zone
      do { const a = r() * Math.PI * 2, d = 60 + Math.pow(r(), 1.6) * REACH; x = Math.cos(a) * d; z = Math.sin(a) * d; } while (noBuild(x, z) && ++k < 20);
      const [sx, sy, sz, sink] = size();
      items.push({ x, z, y: groundHeight(x, z) + sink, sx, sy, sz, ry: r() * Math.PI * 2, gone: false });
      if (mesh.setColorAt) { colour(c); mesh.setColorAt(i, c); }
    }
    const set = { mesh, items };
    this.write(set);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    return set;
  }
  write(set) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
    set.items.forEach((it, i) => {
      q.setFromEuler(e.set(0, it.ry, 0));
      m.compose(p.set(it.x, it.y, it.z), q, it.gone ? s.set(0, 0, 0) : s.set(it.sx, it.sy, it.sz));
      set.mesh.setMatrixAt(i, m);
    });
    set.mesh.instanceMatrix.needsUpdate = true;
  }
  // a blast at (x, z) took everything within r
  clearAround(x, z, r) {
    for (const set of this.sets) {
      let hit = false;
      for (const it of set.items) if (!it.gone && Math.hypot(it.x - x, it.z - z) < r) { it.gone = true; hit = true; }
      if (hit) this.write(set);
    }
  }
  restore() { for (const set of this.sets) { for (const it of set.items) it.gone = false; this.write(set); } }
  count() { return this.sets.reduce((a, s) => a + s.items.filter(it => !it.gone).length, 0); }
}
