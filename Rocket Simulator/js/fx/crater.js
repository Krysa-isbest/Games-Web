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
    const bowl = u < 1 ? -D * (1 - u * u) * (1 - 0.25 * u * u) : 0;
    const lipH = D * 0.28;
    const lip = lipH * Math.exp(-Math.pow((u - 1.05) / 0.32, 2)) * (1 - smooth01((u - 1.6) / 0.6));
    return (bowl + lip) * s * (1 + jag);
  }

  // scorchT: how long the thermal pulse takes to scorch out to full radius
  add(B, x, z, scorchT = 0.2) {
    // marks always; a mesh only for real craters
    const c = { x, z, B, mesh: null, age: 0, formT: Math.max(B.craterTime, 0.05), scorchT: Math.max(scorchT, 0.05),
      scorchR: B.scorchR, glassR: B.glassR, craterR: B.craterR, outerR: B.craterR * 2.3 };
    if (B.craterR > 0.15) {
      const g = new THREE.BufferGeometry();
      const n = 1 + RINGS * SEGS;
      const pos = new Float32Array(n * 3);
      const base = new Float32Array(n);    // ground height under each vertex
      const prof = new Float32Array(n);    // full-depth profile offset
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
          prof[k] = i === RINGS ? 0 : CraterField.profile(u, B.craterR, B.craterD, 1, jag);
          pos[k * 3] = vx; pos[k * 3 + 1] = base[k] + 0.01; pos[k * 3 + 2] = vz;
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
      mesh.userData = { base, prof };
      this.world.scene.add(mesh);
      c.mesh = mesh;
    }
    if (this.list.length >= MAX_CRATERS) this.removeAt(0);
    this.list.push(c);
    this.sync();
    return c;
  }

  removeAt(i) {
    const c = this.list[i];
    if (c.mesh) { this.world.scene.remove(c.mesh); c.mesh.geometry.dispose(); }
    this.list.splice(i, 1);
  }
  clear() { while (this.list.length) this.removeAt(0); this.sync(); }

  // the crater's floor height at a point (debris lands on it)
  heightAt(x, z) {
    let h = groundHeight(x, z);
    for (const c of this.list) {
      if (!c.mesh) continue;
      const u = Math.hypot(x - c.x, z - c.z) / c.craterR;
      if (u < 2.3) h += CraterField.profile(u, c.craterR, c.B.craterD, this.formation(c), 0);
    }
    return h;
  }
  formation(c) { return smooth01(c.age / c.formT); }

  sync() {
    const u = this.world.shared;
    u.uCrCount.value = this.list.length;
    this.list.forEach((c, i) => {
      // discard radius just inside the mesh edge, so the ground and the bowl overlap a little
      u.uCr.value[i].set(c.x, c.z, c.mesh ? c.outerR * 0.97 : 0, c.scorchR);
      u.uCr2.value[i].set(c.glassR, c.craterR, c.age, 0);
    });
  }

  // bend the bowl mesh to its current formation
  shape(c) {
    const s = this.formation(c);
    const { base, prof } = c.mesh.userData;
    const p = c.mesh.geometry.attributes.position;
    for (let i = 0; i < base.length; i++) p.array[i * 3 + 1] = base[i] + 0.01 + prof[i] * s;
    p.needsUpdate = true;
    c.mesh.geometry.computeVertexNormals();
  }

  // from a save: the crater comes back already formed, with its marks at full size
  restore(B, x, z, age, scorchT) {
    const c = this.add(B, x, z, scorchT);
    c.age = Math.max(age, c.formT, c.scorchT);
    if (c.mesh) this.shape(c);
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
    for (const c of this.list) {
      c.age += dt;
      if (c.mesh && c.age < c.formT + dt * 2) this.shape(c);
    }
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

function smooth01(x) { x = Math.min(Math.max(x, 0), 1); return x * x * (3 - 2 * x); }
