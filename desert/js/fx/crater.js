// Craters: a polar bowl mesh per crater (sand: wide and shallow, with a raised lip),
// and the scorch / glass / ejecta marks passed to the ground shader as uniforms.
import * as THREE from 'three';
import { makeGroundMaterial, groundHeight, MAX_CRATERS } from '../world.js';

const RINGS = 40, SEGS = 96;

export class CraterField {
  constructor(world) {
    this.world = world;
    this.list = []; // { x, z, B, mesh, age, formT, scorchR, glassR, craterR, outerR }
    this.mat = makeGroundMaterial(world.shared, true);
  }

  // Crater profile: depth below the original ground at fraction u = r / craterR, scaled 0..1 by s (formation)
  static profile(u, R, D, s, jag) {
    const p = CraterField.parts(u, D, s, jag);
    return p[0] + p[1];
  }
  // [bowl (<= 0), lip (>= 0)] at fraction u
  static parts(u, D, s, jag) {
    const k = s * (1 + jag);
    const bowl = u < 1 ? -D * (1 - u * u) * (1 - 0.25 * u * u) : 0;
    const lip = D * 0.28 * Math.exp(-Math.pow((u - 1.05) / 0.32, 2)) * (1 - smooth01((u - 1.6) / 0.6));
    return [bowl * k, lip * k];
  }

  // Fill the shared bowl/lip lists with every crater near (x, z) except `skip`; returns the count after `n`
  gather(x, z, skip, n, near) {
    for (const c of near || this.list) {
      if (c === skip || !c.mesh) continue;
      const u = Math.hypot(x - c.x, z - c.z) / c.craterR;
      if (u >= 2.3) continue;
      const p = CraterField.parts(u, c.B.craterD, this.formation(c), 0);
      BS[n] = p[0]; LS[n] = p[1]; n++;
    }
    return n;
  }

  // scorchT: how long the thermal pulse takes to scorch out to full radius
  add(B, x, z, scorchT = 0.2) {
    // marks always; a mesh only for real craters
    const c = { x, z, B, mesh: null, age: 0, formT: Math.max(B.craterTime, 0.05), scorchT: Math.max(scorchT, 0.05),
      scorchR: B.scorchR, glassR: B.glassR, craterR: B.craterR, outerR: B.craterR * 2.3,
      // Build D: how long the scorched ground keeps glowing embers (the nuclear glass has its own glow)
      emberT: B.kind === 'nuclear' ? 0 : B.kind === 'fuel' ? 10 + Math.cbrt(B.fuelKg || 1) * 2 : B.W >= 0.5 ? 5 + 2 * Math.cbrt(B.W) : 0 };
    if (B.craterR > 0.15) {
      const g = new THREE.BufferGeometry();
      const n = 1 + RINGS * SEGS;
      const pos = new Float32Array(n * 3);
      const base = new Float32Array(n);    // ground height under each vertex
      const pb = new Float32Array(n);      // full-depth bowl offset
      const pl = new Float32Array(n);      // full-height lip offset
      const uu = new Float32Array(n);      // r / craterR
      const seed = Math.random() * 100;
      let k = 0;
      for (let i = 0; i <= RINGS; i++) {
        const u = i === 0 ? 0 : Math.pow(i / RINGS, 1.15) * 2.3;
        const segs = i === 0 ? 1 : SEGS;
        for (let s = 0; s < segs; s++) {
          const a = s / SEGS * Math.PI * 2;
          const r = u * B.craterR;
          const vx = x + Math.cos(a) * r, vz = z + Math.sin(a) * r;
          const jag = (Math.sin(a * 5 + seed) * 0.5 + Math.sin(a * 11 + seed * 2) * 0.3 + Math.sin(a * 23 + seed * 3) * 0.2) * 0.12 * Math.min(u, 1);
          base[k] = groundHeight(vx, vz);
          // the very last ring stays exactly on the ground so the seam is closed
          const pp = i === RINGS ? [0, 0] : CraterField.parts(u, B.craterD, 1, jag);
          pb[k] = pp[0]; pl[k] = pp[1]; uu[k] = u;
          pos[k * 3] = vx; pos[k * 3 + 1] = this.heightAt(vx, vz) + 0.01; pos[k * 3 + 2] = vz;
          k++;
        }
      }
      const idx = [];
      for (let s = 0; s < SEGS; s++) idx.push(0, 1 + ((s + 1) % SEGS), 1 + s);
      for (let i = 1; i < RINGS; i++) {
        const a0 = 1 + (i - 1) * SEGS, b0 = 1 + i * SEGS;
        for (let s = 0; s < SEGS; s++) {
          const s1 = (s + 1) % SEGS;
          idx.push(a0 + s, a0 + s1, b0 + s, a0 + s1, b0 + s1, b0 + s);
        }
      }
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, this.mat);
      mesh.receiveShadow = true;
      mesh.castShadow = B.craterR > 2;
      mesh.frustumCulled = false;
      mesh.userData = { base, pb, pl, uu };
      this.world.scene.add(mesh);
      c.mesh = mesh;
    }
    if (this.list.length >= MAX_CRATERS) this.removeAt(0, true);
    this.list.push(c);
    this.sync();
    return c;
  }

  removeAt(i, reshape) {
    const c = this.list[i];
    if (c.mesh) { this.world.scene.remove(c.mesh); c.mesh.geometry.dispose(); }
    this.list.splice(i, 1);
    // the craters it overlapped lose its bowl
    if (reshape) for (const o of this.list) if (o.mesh && overlaps(o, c)) this.shape(o);
  }
  clear() { while (this.list.length) this.removeAt(0); this.sync(); }

  // the crater floor height at a point (debris lands on it); overlapping craters merge
  heightAt(x, z) {
    return groundHeight(x, z) + combine(this.gather(x, z, null, 0));
  }
  formation(c) { return smooth01(c.age / c.formT); }

  sync() {
    const u = this.world.shared;
    u.uCrCount.value = this.list.length;
    this.list.forEach((c, i) => {
      // discard radius just inside the mesh edge, so the ground and the bowl overlap a little
      u.uCr.value[i].set(c.x, c.z, c.mesh ? c.outerR * 0.97 : 0, c.scorchR);
      u.uCr2.value[i].set(c.glassR, c.craterR, c.age, c.emberT || 0);
    });
  }

  // bend the bowl mesh to its current formation, merged with the craters it overlaps.
  // Newer craters sit a hair higher, so where two meshes share ground the newest one shows.
  shape(c) {
    const s = this.formation(c);
    const { base, pb, pl, uu } = c.mesh.userData;
    const p = c.mesh.geometry.attributes.position;
    const a = p.array;
    const lift = 0.004 * Math.max(0, this.list.indexOf(c));
    const near = this.list.filter(o => o !== c && o.mesh && overlaps(o, c));
    for (let i = 0; i < base.length; i++) {
      BS[0] = pb[i] * s; LS[0] = pl[i] * s;
      const n = near.length ? this.gather(a[i * 3], a[i * 3 + 2], c, 1, near) : 1;
      a[i * 3 + 1] = base[i] + 0.01 + lift * Math.min(1, (2.3 - uu[i]) * 2) + combine(n);
    }
    p.needsUpdate = true;
    c.mesh.geometry.computeVertexNormals();
  }

  // from a save: the crater comes back already formed, with its marks at full size
  restore(B, x, z, age, scorchT) {
    const c = this.add(B, x, z, scorchT);
    c.age = Math.max(age, c.formT, c.scorchT);
    if (c.mesh) for (const o of this.list) if (o.mesh && (o === c || overlaps(o, c))) this.shape(o);
    this.sync();
    return c;
  }

  // what a save needs to rebuild this crater
  serialize() {
    return this.list.map(c => {
      const it = c.B.item;
      return { kind: it.kind, yieldKg: it.yieldKg, fuelKg: it.fuelKg, burstHeight: it.burstHeight, x: c.x, z: c.z, age: c.age, scorchT: c.scorchT };
    });
  }

  update(dt) {
    for (const c of this.list) c.age += dt;
    // a forming crater reshapes itself and every crater it overlaps
    const forming = this.list.filter(c => c.mesh && c.age < c.formT + dt * 2);
    if (forming.length) for (const c of this.list) if (c.mesh && forming.some(f => f === c || overlaps(f, c))) this.shape(c);
    this.list.forEach((c, i) => {
      const u = this.world.shared;
      u.uCr2.value[i].z = c.age;
      // scorch and glass spread outward with the thermal pulse
      const s = Math.min(1, Math.sqrt(c.age / c.scorchT));
      u.uCr.value[i].w = c.scorchR * s;
      u.uCr2.value[i].x = c.glassR * s;
    });
  }
}

// Merge the bowls and lips in BS/LS[0..n): bowls add up but a repeat hit digs at most 40 % deeper
// than the deepest one; a lip inside another crater's bowl is blasted flat.
const BS = new Float64Array(MAX_CRATERS + 2), LS = new Float64Array(MAX_CRATERS + 2);
function combine(n) {
  let sum = 0, min = 0;
  for (let i = 0; i < n; i++) { sum += BS[i]; if (BS[i] < min) min = BS[i]; }
  let h = Math.max(sum, 1.4 * min);
  for (let i = 0; i < n; i++) {
    if (LS[i] <= 0) continue;
    let other = 0;
    for (let j = 0; j < n; j++) if (j !== i && BS[j] < other) other = BS[j];
    h += Math.max(0, LS[i] + 2 * other);
  }
  return h;
}
function overlaps(a, b) { return Math.hypot(a.x - b.x, a.z - b.z) < a.outerR + b.outerR; }
function smooth01(x) { x = Math.min(Math.max(x, 0), 1); return x * x * (3 - 2 * x); }
