// Ejecta chunks (ballistic, with drag, bounce and settle on the crater/ground) and sparks
// (hot fragments and firework stars drawn as motion-blurred streaks, additive, HDR for bloom).
import * as THREE from 'three';
import { upload } from './smoke.js';

const rnd = (a, b) => a + Math.random() * (b - a);

export class Debris {
  constructor(world, craters, smoke, capacity = 1600) {
    this.world = world; this.craters = craters; this.smoke = smoke;
    this.sparks = null;   // main.js hands the sparks over: burning chunks glow and trail smoke
    this.cap = capacity;
    const geo = new THREE.IcosahedronGeometry(1, 0);
    // break the regular shape: squash and jitter
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (0.8 + Math.random() * 0.5), p.getY(i) * (0.55 + Math.random() * 0.35), p.getZ(i) * (0.8 + Math.random() * 0.5));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, flatShading: true });
    this.mesh = new THREE.InstancedMesh(geo, mat, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.castShadow = true; this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    // create the colour buffer now: adding it later would recompile the shader mid-blast
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    this.mesh.count = 0;
    world.scene.add(this.mesh);
    this.items = [];   // ring buffer of chunks
    this.next = 0;
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3();
    this._p = new THREE.Vector3(); this._c = new THREE.Color(); this._ax = new THREE.Vector3();
  }

  // o: { x,y,z, vx,vy,vz, size, color:[r,g,b], burn (s, optional: a burning chunk) }
  spawn(o) {
    const i = this.next; this.next = (this.next + 1) % this.cap;
    const it = this.items[i] || (this.items[i] = {});
    Object.assign(it, o);
    it.burn = o.burn || 0; it.trT = 0;
    it.q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6));
    it.w = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(14);
    it.settled = false;
    it.bounces = 0;
    this.mesh.count = Math.max(this.mesh.count, i + 1);
    this._c.setRGB(o.color[0], o.color[1], o.color[2]);
    this.mesh.setColorAt(i, this._c);
    this.mesh.instanceColor.needsUpdate = true;
    this.write(i);
  }
  write(i) {
    const it = this.items[i];
    this._p.set(it.x, it.y, it.z);
    this._s.setScalar(it.size);
    this._m.compose(this._p, it.q, this._s);
    this.mesh.setMatrixAt(i, this._m);
  }
  clear() { this.items.length = 0; this.next = 0; this.mesh.count = 0; }

  update(dt) {
    if (!this.items.length) return;
    const steps = Math.min(8, Math.ceil(dt / 0.02));
    const h = dt / steps;
    let dirty = false;
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      if (!it) continue;
      if (it.burn > 0) this.burning(it, dt);
      if (it.settled) continue;
      dirty = true;
      for (let s = 0; s < steps; s++) {
        // quadratic air drag, stronger for small chunks
        const v = Math.hypot(it.vx, it.vy, it.vz);
        const k = 0.012 / Math.max(it.size, 0.02) * v;
        const f = 1 / (1 + k * h);
        it.vx *= f; it.vy = it.vy * f - 9.81 * h; it.vz *= f;
        it.x += it.vx * h; it.y += it.vy * h; it.z += it.vz * h;
        const gy = this.craters.heightAt(it.x, it.z) + it.size * 0.45;
        if (it.y < gy) {
          it.y = gy;
          const sp = Math.hypot(it.vx, it.vy, it.vz);
          if (sp > 2.5 && it.bounces < 3) {
            it.vy = Math.abs(it.vy) * 0.28; it.vx *= 0.45; it.vz *= 0.45; it.bounces++;
            it.w.multiplyScalar(0.6);
            // a little puff of sand where it lands
            if (it.size > 0.12 && Math.random() < 0.6) {
              this.smoke.spawn({ x: it.x, y: it.y, z: it.z, vx: it.vx * 0.2, vy: 0.6, vz: it.vz * 0.2,
                size: it.size * 3, grow: it.size * 2.5, life: 2.5 + Math.random() * 2, alpha: 0.45,
                r: 0.74, g: 0.63, b: 0.48, drag: 1.4, buoy: 0.15 });
            }
          } else { it.settled = true; it.vx = it.vy = it.vz = 0; break; }
        }
      }
      // tumble
      const wl = it.w.length();
      if (wl > 0 && !it.settled) {
        this._ax.copy(it.w).divideScalar(wl);
        this._q.setFromAxisAngle(this._ax, wl * dt);
        it.q.premultiply(this._q);
      }
      this.write(i);
    }
    if (dirty) this.mesh.instanceMatrix.needsUpdate = true;
  }
  // a burning chunk: a glowing ember on it and a smoke trail while it flies, then it smoulders
  burning(it, dt) {
    it.burn -= dt;
    it.trT -= dt;
    if (it.trT > 0) return;
    it.trT = it.settled ? 0.4 : 0.05;
    const hot = Math.min(1, it.burn / 2);
    this.smoke.spawn({ x: it.x, y: it.y, z: it.z, vx: it.vx * 0.05, vy: 0.8, vz: it.vz * 0.05,
      size: it.size * 2.2 + 0.2, grow: it.size * 1.6 + 0.35, life: rnd(1.4, 2.8) * (it.settled ? 1.6 : 1), alpha: it.settled ? 0.4 : 0.6,
      r: 0.09, g: 0.085, b: 0.08, heat: it.settled ? 0 : 1150 * (0.7 + 0.3 * hot), heatK: 3.5, drag: 1.2, buoy: 0.6, spin: 0.6, shade: 0.3 });
    this.sparks?.spawn({ x: it.x, y: it.y + it.size * 0.3, z: it.z, vx: 0, vy: 0.4, vz: 0, r: 7 * hot + 1, g: 2.4 * hot + 0.3, b: 0.5 * hot,
      life: it.settled ? 0.45 : 0.12, drag: 0, grav: 0, len: 0, flicker: 0.25 });
  }
}

export class Sparks {
  constructor(world, capacity = 6000) {
    this.world = world;
    this.cap = capacity;
    const N = capacity;
    this.p = new Float32Array(N * 3); this.v = new Float32Array(N * 3);
    this.c = new Float32Array(N * 3); this.age = new Float32Array(N); this.life = new Float32Array(N);
    this.drag = new Float32Array(N); this.grav = new Float32Array(N); this.trail = new Float32Array(N);
    this.trailT = new Float32Array(N); this.flicker = new Float32Array(N); this.len = new Float32Array(N);
    this.alive = new Uint8Array(N);
    this.free = []; for (let i = N - 1; i >= 0; i--) this.free.push(i);
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(N * 6), 3).setUsage(THREE.DynamicDrawUsage);
    this.col = new THREE.BufferAttribute(new Float32Array(N * 6), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pos);
    g.setAttribute('color', this.col);
    g.setDrawRange(0, 0);
    const mat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: true, fog: false });
    this.lines = new THREE.LineSegments(g, mat);
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 4;
    world.scene.add(this.lines);
    // points too, so far-away stars still show as dots
    this.ptsGeo = new THREE.BufferGeometry();
    this.ptsPos = new THREE.BufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.ptsCol = new THREE.BufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.ptsGeo.setAttribute('position', this.ptsPos);
    this.ptsGeo.setAttribute('color', this.ptsCol);
    this.ptsGeo.setDrawRange(0, 0);
    this.points = new THREE.Points(this.ptsGeo, new THREE.PointsMaterial({ size: 2.2, sizeAttenuation: false, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
    world.scene.add(this.points);
    this.onTrail = null; // callback(x,y,z,r,g,b) to spawn trail embers
  }

  // o: { x,y,z, vx,vy,vz, r,g,b (HDR), life, drag, grav, trail (s between trail embers), flicker, len }
  spawn(o) {
    if (!this.free.length) return -1;
    const i = this.free.pop();
    this.alive[i] = 1;
    this.p[i * 3] = o.x; this.p[i * 3 + 1] = o.y; this.p[i * 3 + 2] = o.z;
    this.v[i * 3] = o.vx; this.v[i * 3 + 1] = o.vy; this.v[i * 3 + 2] = o.vz;
    this.c[i * 3] = o.r; this.c[i * 3 + 1] = o.g; this.c[i * 3 + 2] = o.b;
    this.age[i] = 0; this.life[i] = o.life; this.drag[i] = o.drag ?? 1.5; this.grav[i] = o.grav ?? 9.81;
    this.trail[i] = o.trail || 0; this.trailT[i] = 0; this.flicker[i] = o.flicker || 0; this.len[i] = o.len ?? 0.025;
    return i;
  }
  clear() { for (let i = 0; i < this.cap; i++) if (this.alive[i]) { this.alive[i] = 0; this.free.push(i); } }

  update(dt) {
    const P = this.pos.array, C = this.col.array, PP = this.ptsPos.array, PC = this.ptsCol.array;
    let n = 0;
    for (let i = 0; i < this.cap; i++) {
      if (!this.alive[i]) continue;
      this.age[i] += dt;
      const L = this.life[i];
      if (this.age[i] >= L) { this.alive[i] = 0; this.free.push(i); continue; }
      const k = Math.exp(-this.drag[i] * dt);
      const i3 = i * 3;
      this.v[i3] *= k; this.v[i3 + 1] = this.v[i3 + 1] * k - this.grav[i] * dt; this.v[i3 + 2] *= k;
      this.p[i3] += this.v[i3] * dt; this.p[i3 + 1] += this.v[i3 + 1] * dt; this.p[i3 + 2] += this.v[i3 + 2] * dt;
      if (this.p[i3 + 1] < 0.02) { this.p[i3 + 1] = 0.02; this.v[i3 + 1] *= -0.3; this.v[i3] *= 0.5; this.v[i3 + 2] *= 0.5; }
      const f = this.age[i] / L;
      // cooling: fade and redden toward the end
      let b = f < 0.7 ? 1 : 1 - (f - 0.7) / 0.3;
      if (this.flicker[i] > 0) b *= 0.4 + 0.6 * (Math.random() < this.flicker[i] ? 0.15 : 1);
      const cr = this.c[i3] * b, cg = this.c[i3 + 1] * b * (1 - f * 0.35), cb = this.c[i3 + 2] * b * (1 - f * 0.6);
      if (this.trail[i] > 0 && this.onTrail) {
        this.trailT[i] += dt;
        while (this.trailT[i] > this.trail[i]) { this.trailT[i] -= this.trail[i]; this.onTrail(this.p[i3], this.p[i3 + 1], this.p[i3 + 2], cr, cg, cb); }
      }
      const len = this.len[i];
      const o6 = n * 6;
      P[o6] = this.p[i3]; P[o6 + 1] = this.p[i3 + 1]; P[o6 + 2] = this.p[i3 + 2];
      P[o6 + 3] = this.p[i3] - this.v[i3] * len; P[o6 + 4] = this.p[i3 + 1] - this.v[i3 + 1] * len; P[o6 + 5] = this.p[i3 + 2] - this.v[i3 + 2] * len;
      C[o6] = cr; C[o6 + 1] = cg; C[o6 + 2] = cb;
      C[o6 + 3] = cr * 0.15; C[o6 + 4] = cg * 0.1; C[o6 + 5] = cb * 0.05;
      const o3 = n * 3;
      PP[o3] = this.p[i3]; PP[o3 + 1] = this.p[i3 + 1]; PP[o3 + 2] = this.p[i3 + 2];
      PC[o3] = cr * 0.6; PC[o3 + 1] = cg * 0.6; PC[o3 + 2] = cb * 0.6;
      n++;
    }
    this.lines.geometry.setDrawRange(0, n * 2);
    this.ptsGeo.setDrawRange(0, n);
    // only the live part goes to the GPU
    upload(this.pos, n * 6); upload(this.col, n * 6); upload(this.ptsPos, n * 3); upload(this.ptsCol, n * 3);
  }
}
