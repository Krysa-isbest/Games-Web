// Loose rock and ore: simple round bodies with gravity that bounce, roll to a stop and can be picked up and
// thrown. Anything that lands in the ore cart's tub stays in it and rides along. The cart runs on the one track.
import * as THREE from 'three';
import { PZ, TH } from './grid.js';
import { ORES } from './grid.js';

export const STONES = ['rock_small_a', 'rock_small_b'];

export class Bodies {
  constructor(scene, A, grid, groundH, sound) {
    this.scene = scene; this.A = A; this.grid = grid; this.groundH = groundH; this.sound = sound;
    this.list = [];
    this.radius = new Map();   // model name -> radius from its bounding box
    this.nid = 0;              // ids, so co-op players can mirror the pieces
  }
  floorY(x, z) { return z < PZ ? 0 : this.groundH(x, z); }

  radiusOf(model, obj) {
    if (!this.radius.has(model)) {
      const b = new THREE.Box3().setFromObject(obj), s = b.getSize(new THREE.Vector3());
      this.radius.set(model, Math.max(0.025, (s.x + s.y + s.z) / 6));
    }
    return this.radius.get(model);
  }

  spawn(model, ore, p, v = new THREE.Vector3()) {
    let obj = this.A.clone(model);
    if (!obj && ore && ORES[ore]?.make) obj = ORES[ore].make();
    if (!obj) {
      const c = (ore && ORES[ore]?.vein) || (ore ? [0.55, 0.42, 0.62] : [0.4, 0.37, 0.33]);
      obj = new THREE.Mesh(new THREE.IcosahedronGeometry(ore === 7 ? 0.03 : 0.07, 0), new THREE.MeshStandardMaterial({ color: new THREE.Color(c[0], c[1], c[2]), roughness: 0.8, flatShading: true }));
      obj.castShadow = true;
    }
    obj.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    this.scene.add(obj);
    const b = { id: ++this.nid, obj, model, ore, p: p.clone(), v: v.clone(), r: this.radiusOf(model, obj), sleep: 0, age: 0, cart: -1, held: false,
      spin: new THREE.Vector3((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8) };
    obj.position.copy(b.p);
    obj.userData.body = b;
    this.list.push(b);
    // too much loose stone: the oldest stones crumble away
    const stones = this.list.filter(x => !x.ore && x.cart < 0 && !x.held);
    if (stones.length > 140 && !this.mirror) this.remove(stones[0]);
    return b;
  }

  remove(b) {
    this.scene.remove(b.obj);
    this.list = this.list.filter(x => x !== b);
  }

  wake(p, r) { for (const b of this.list) if (b.cart < 0 && !b.held && b.p.distanceTo(p) < r) b.sleep = 0; }

  update(dt, cart) {
    const G = this.grid, g = 9.8;
    const awake = [];
    for (const b of this.list) {
      if (b.held) continue;
      if (b.cart >= 0) { cart.place(b); continue; }
      b.age += dt;
      if (b.sleep > 0.6) continue;
      awake.push(b);
      b.v.y -= g * dt;
      const nx = b.p.x + b.v.x * dt, nz = b.p.z + b.v.z * dt;
      let ny = b.p.y + b.v.y * dt;
      let [x, z] = [nx, nz];
      if (z - b.r < PZ) {
        const c = G.collide(nx, nz, b.r);
        if (c[0] !== nx || c[1] !== nz) {
          // bounce off the wall
          const n = new THREE.Vector3(c[0] - nx, 0, c[1] - nz).normalize();
          const vn = b.v.dot(n);
          if (vn < 0) b.v.addScaledVector(n, -1.5 * vn);
          b.v.multiplyScalar(0.7);
          if (Math.abs(vn) > 2) this.sound?.clack(Math.min(1, Math.abs(vn) / 6));
        }
        [x, z] = c;
        if (ny + b.r > TH && z < PZ) { ny = TH - b.r; b.v.y = -Math.abs(b.v.y) * 0.3; }
      }
      const fy = this.floorY(x, z) + b.r * 0.8;
      if (ny < fy) {
        ny = fy;
        if (b.v.y < -1.5) { this.sound?.clack(Math.min(1, -b.v.y / 7)); }
        b.v.y = -b.v.y * 0.28;
        b.v.x *= 0.72; b.v.z *= 0.72;
        b.spin.multiplyScalar(0.7);
        if (Math.abs(b.v.y) < 0.3) b.v.y = 0;
      }
      b.p.set(x, ny, z);
      b.obj.position.copy(b.p);
      b.obj.rotation.x += b.spin.x * dt; b.obj.rotation.y += b.spin.y * dt; b.obj.rotation.z += b.spin.z * dt;
      // asleep once it has stopped on the floor
      if (b.v.lengthSq() < 0.03 && ny <= fy + 0.01) { b.sleep += dt; b.v.set(0, 0, 0); } else b.sleep = 0;
      // into the cart?
      if (cart && b.v.y <= 0 && cart.catches(b)) cart.take(b);
    }
    // keep awake bodies from sinking into each other (a simple push apart)
    for (const a of awake) for (const b of this.list) {
      if (a === b || b.held || b.cart >= 0) continue;
      const dx = a.p.x - b.p.x, dy = a.p.y - b.p.y, dz = a.p.z - b.p.z, d2 = dx * dx + dy * dy + dz * dz, rr = a.r + b.r;
      if (d2 >= rr * rr || d2 < 1e-8) continue;
      const d = Math.sqrt(d2), push = (rr - d) / d;
      a.p.x += dx * push * 0.5; a.p.y += Math.max(0, dy * push * 0.5); a.p.z += dz * push * 0.5;
      a.obj.position.copy(a.p);
    }
  }

  // the body under a ray: nearest along it within maxT
  pick(o, d, maxT) {
    let best = null;
    const oc = new THREE.Vector3();
    for (const b of this.list) {
      if (b.held) continue;
      oc.subVectors(b.p, o);
      const t = oc.dot(d);
      if (t < 0 || t > maxT) continue;
      const r = b.r + 0.08;
      if (oc.lengthSq() - t * t > r * r) continue;
      if (!best || t < best.t) best = { body: b, t };
    }
    return best;
  }

  toJSON() {
    const r = (v) => [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2)];
    const stones = this.list.filter(b => !b.ore && b.cart < 0 && !b.held).slice(-60);
    return this.list.filter(b => !b.held && b.cart < 0 && (b.ore || stones.includes(b))).map(b => ({ m: b.model, o: b.ore, p: r(b.p) }));
  }
  load(arr) {
    for (const d of arr || []) { const b = this.spawn(d.m, d.o, new THREE.Vector3(d.p[0], d.p[1], d.p[2])); b.sleep = 1; }
  }
}

// ---- the ore cart: one track along x = 0, from the yard into the tunnel ----
export class Cart {
  constructor(scene, A, zMin, zMax) {
    this.zMin = zMin; this.zMax = zMax;
    this.z = 6.6; this.v = 0;
    this.obj = A.clone('mine_cart') || new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.7, 1.3), new THREE.MeshStandardMaterial({ color: 0x5d4a3a }));
    this.obj.position.set(0, 0.182, this.z);
    this.axles = [this.obj.getObjectByName('AxleF'), this.obj.getObjectByName('AxleR')].filter(Boolean);
    this.rackObj = A.clone('cart_rack');
    if (this.rackObj) this.obj.add(this.rackObj);
    this.obj.traverse(o => { o.userData.cart = this; });
    scene.add(this.obj);
    this.load = [];             // bodies in the tub
    this.rack = [];             // charges on the rack: { tier, obj }
    this.A = A;
  }
  get pos() { return this.obj.position; }

  // the tub, in the cart's own coordinates: inside |x| < 0.36, |z| < 0.52, floor at y 0.35
  local(p) { return new THREE.Vector3(p.x - this.obj.position.x, p.y - this.obj.position.y, p.z - this.obj.position.z); }
  catches(b) { const l = this.local(b.p); return Math.abs(l.x) < 0.42 && Math.abs(l.z) < 0.6 && l.y > 0.3 && l.y < 1.3; }
  slot(i) {
    const layer = Math.floor(i / 12), r = i % 12, col = r % 4, row = Math.floor(r / 4);
    const j = Math.sin(i * 12.9898) * 0.03;
    return new THREE.Vector3(-0.24 + col * 0.16 + j, 0.42 + layer * 0.1 + Math.abs(j), -0.34 + row * 0.34 - j);
  }
  take(b) {
    if (this.load.length >= 48) return false;
    b.cart = this.load.length;
    this.load.push(b);
    b.v.set(0, 0, 0); b.sleep = 1;
    this.place(b);
    return true;
  }
  place(b) {
    b.p.copy(this.obj.position).add(this.slot(b.cart));
    b.obj.position.copy(b.p);
  }
  unload() { const l = this.load; this.load = []; for (const b of l) b.cart = -1; return l; }
  // a piece lifted out by hand: the rest settle down into the free slots
  release(b) {
    this.load = this.load.filter(x => x !== b);
    b.cart = -1;
    this.load.forEach((x, i) => { x.cart = i; this.place(x); });
  }
  value() { return this.load.reduce((s, b) => s + (b.ore ? ORES[b.ore].price : 0), 0); }

  // the rack: up to 6 charges standing in its slots
  rackAdd(tier, makeModel) {
    if (this.rack.length >= 6) return false;
    const k = this.rack.length;
    const m = makeModel(tier);
    m.position.set(-0.2625 + 0.105 * k, 0.70, -0.6825);
    this.obj.add(m);
    this.rack.push({ tier, obj: m });
    return true;
  }
  rackTake() {
    const c = this.rack.pop();
    if (!c) return null;
    this.obj.remove(c.obj);
    return c.tier;
  }

  // push: -1..1 along -z (into the mine) .. +z (out); with no push it rolls out and stops
  update(dt, push, sound) {
    const acc = push * 4.5;
    this.v += acc * dt;
    this.v *= Math.pow(push ? 0.6 : 0.25, dt);
    this.v = Math.max(-3.4, Math.min(3.4, this.v));
    if (Math.abs(this.v) < 0.02 && !push) this.v = 0;
    let z = this.z + this.v * dt;
    if (z < this.zMin) { z = this.zMin; if (Math.abs(this.v) > 0.8) sound?.thud(Math.min(1, Math.abs(this.v) / 3)); this.v = 0; }
    if (z > this.zMax) { z = this.zMax; if (Math.abs(this.v) > 0.8) sound?.thud(Math.min(1, Math.abs(this.v) / 3)); this.v = 0; }
    const dz = z - this.z;
    this.z = z;
    this.obj.position.z = z;
    for (const a of this.axles) a.rotation.x -= dz / 0.15;
    sound?.setCart(this.v);
    // rail joints every 2 m
    if (Math.floor((z + 0.0001) / 2) !== Math.floor((z - dz + 0.0001) / 2) && Math.abs(this.v) > 0.3) sound?.clack(0.6);
  }

  toJSON() { return { z: this.z, load: this.load.map(b => [b.model, b.ore]), rack: this.rack.map(r => r.tier) }; }
}
