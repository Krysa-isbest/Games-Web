// Vehicles: each player's jeep (drivable, real size, simple car physics on the terrain) and the
// delivery fleet: three helicopters on the helipads and cargo planes on the runway that fly devices
// out to a spot picked on the tactical map. Flights follow a fixed plan (key points in time), so
// every screen flies the same path from the same order. Procedural models; Blender ones in Part 7.
import * as THREE from 'three';
import { HELIPADS, PLANE_PARK, motorPool, jeepColor, collide as baseCollide } from './base.js';

export const HELI_SPEED = 70;      // m/s cruise
export const PLANE_SPEED = 150;
export const PLANE_FROM = 12000;   // further than this from the helipads, a cargo plane drops it by parachute
export const CHUTE_V = 9;          // m/s under the canopy
export const DROP_ALT = 450;
const GRIP = 13;                   // m/s² the jeep's tyres hold sideways in a turn
export const RUNWAY_BUSY = 60;     // seconds before the next cargo plane can roll
export const MAX_PLANES = 3;

// ---------- small model helpers ----------
const mats = {};
function mat(key, o) { return mats[key] || (mats[key] = new THREE.MeshStandardMaterial(o)); }
const MT = {
  olive: () => mat('olive', { color: 0x4f5632, roughness: 0.6, metalness: 0.25 }),
  oliveDark: () => mat('oliveDark', { color: 0x363b22, roughness: 0.55, metalness: 0.3 }),
  grey: () => mat('grey', { color: 0x7d8278, roughness: 0.55, metalness: 0.35 }),
  dark: () => mat('dark', { color: 0x1f2120, roughness: 0.5, metalness: 0.5 }),
  rubber: () => mat('rubber', { color: 0x141414, roughness: 0.95 }),
  steel: () => mat('steel', { color: 0xa0a5a8, roughness: 0.35, metalness: 0.85 }),
  glass: () => mat('glass', { color: 0x223038, roughness: 0.08, metalness: 0.5, transparent: true, opacity: 0.55 }),
  lamp: () => mat('lamp', { color: 0xfff3d0, emissive: 0xfff0c0, emissiveIntensity: 1.5 }),
  red: () => mat('redl', { color: 0x300000, emissive: 0xff2010, emissiveIntensity: 2 }),
  canvas: () => mat('canvas', { color: 0x6b6744, roughness: 0.95 }),
  chute: () => mat('chute', { color: 0xe8e2d0, roughness: 0.9, side: THREE.DoubleSide }),
  chute2: () => mat('chute2', { color: 0xff6a10, roughness: 0.9, side: THREE.DoubleSide }),
  blur: () => mat('blur', { color: 0x222222, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide }),
  char: () => mat('char', { color: 0x161412, roughness: 1, metalness: 0.1 }),
};
function mesh(geo, m, x = 0, y = 0, z = 0) { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; return o; }
const box = (w, h, d, m, x, y, z) => mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z);
function cylX(r, len, m, x, y, z, seg = 16) { const o = mesh(new THREE.CylinderGeometry(r, r, len, seg), m, x, y, z); o.rotation.z = Math.PI / 2; return o; }
function cylZ(r1, r2, len, m, x, y, z, seg = 16) { const o = mesh(new THREE.CylinderGeometry(r2, r1, len, seg), m, x, y, z); o.rotation.x = Math.PI / 2; return o; }

// ---------- the Blender models (assets.js); each one falls back to the procedural model ----------
let A = null;
export function useVehicleModels(assets) { A = assets; }
// the crew colour on a model's Stripe / Pennant materials (cloned, so each jeep has its own)
function tint(root, re, col, glow) {
  root.traverse(o => {
    if (!o.isMesh || !re.test(o.material?.name || '')) return;
    o.material = o.material.clone();
    o.material.color.copy(col);
    o.material.emissive = col.clone();
    o.material.emissiveIntensity = glow;
  });
}
function findMat(root, re) { let f = null; root.traverse(o => { if (!f && o.isMesh && re.test(o.material?.name || '')) f = o; }); return f; }
function glbJeep(slot) {
  const m = A?.has('jeep') ? A.clone('jeep') : null;
  if (!m) return null;
  tint(m, /^(stripe|pennant)/i, new THREE.Color(jeepColor(slot)), 0.3);
  const wheels = [];
  for (const [tag, front] of [['FL', true], ['FR', true], ['RL', false], ['RR', false]]) {
    const w = m.getObjectByName('Wheel' + tag);
    if (!w) return null;
    // hub (steers about y) > spin (rolls about x) > the wheel itself, at the axle
    const hub = new THREE.Group(), spin = new THREE.Group();
    hub.position.copy(w.position);
    w.parent.add(hub);
    hub.add(spin);
    w.position.set(0, 0, 0);
    spin.add(w);
    wheels.push({ hub, spin, front });
  }
  m.userData.wheels = wheels;
  return m;
}

// ---------- the jeep ----------
// 3.9 m long, 1.8 m wide; faces -Z like everything else
function buildJeep(slot) {
  const glb = glbJeep(slot);
  if (glb) return glb;
  const g = new THREE.Group();
  const col = new THREE.Color(jeepColor(slot));
  const O = MT.olive(), D = MT.oliveDark();
  g.add(box(1.7, 0.5, 3.5, O, 0, 0.8, 0));                       // tub
  g.add(box(1.6, 0.32, 1.25, O, 0, 1.18, -1.15));                 // hood
  g.add(box(1.72, 0.12, 0.5, D, 0, 0.62, -1.85));                 // bumper / grille base
  g.add(box(1.5, 0.45, 0.08, MT.dark(), 0, 1.08, -1.79));         // grille
  for (const x of [-0.55, 0.55]) g.add(mesh(new THREE.CircleGeometry(0.11, 14), MT.lamp(), x, 1.1, -1.835)).rotation.y = Math.PI;
  for (const s of [-1, 1]) g.add(box(0.28, 0.12, 1.2, D, s * 0.92, 1.04, -1.15)); // fenders
  for (const s of [-1, 1]) g.add(box(0.28, 0.12, 1.0, D, s * 0.92, 1.04, 1.25));
  // windscreen frame and glass
  g.add(box(1.62, 0.06, 0.06, D, 0, 1.36, -0.52));
  g.add(box(1.62, 0.06, 0.06, D, 0, 1.92, -0.52));
  for (const s of [-1, 1]) g.add(box(0.06, 0.6, 0.06, D, s * 0.78, 1.64, -0.52));
  const glass = box(1.5, 0.52, 0.02, MT.glass(), 0, 1.64, -0.52); glass.castShadow = false; g.add(glass);
  // seats, roll bar, spare wheel, jerrycan
  for (const x of [-0.42, 0.42]) { g.add(box(0.5, 0.12, 0.55, MT.canvas(), x, 1.1, 0.15)); g.add(box(0.5, 0.6, 0.12, MT.canvas(), x, 1.4, 0.45)); }
  g.add(box(1.3, 0.12, 0.6, MT.canvas(), 0, 1.1, 1.15));
  for (const s of [-1, 1]) { const b = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.95, 8), MT.steel(), s * 0.78, 1.5, 0.75); g.add(b); }
  g.add(cylX(0.035, 1.56, MT.steel(), 0, 1.97, 0.75, 8));
  const spare = cylZ(0.38, 0.38, 0.26, MT.rubber(), 0, 1.05, 1.92, 18); g.add(spare);
  g.add(box(0.2, 0.42, 0.32, MT.olive(), 0.62, 1.2, 1.78));
  // crew stripe on the hood and a pennant on the aerial (the player's colour)
  const stripeM = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.25, roughness: 0.5 });
  g.add(box(0.32, 0.02, 1.2, stripeM, 0, 1.345, -1.15));
  const aerial = mesh(new THREE.CylinderGeometry(0.012, 0.012, 2.2, 6), MT.dark(), -0.75, 2.1, 1.6); g.add(aerial);
  const pen = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.25), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.4, side: THREE.DoubleSide }));
  pen.position.set(-0.52, 3.05, 1.6); g.add(pen);
  // wheels (front ones steer)
  const wheels = [];
  for (const [x, z, front] of [[-0.86, -1.22, true], [0.86, -1.22, true], [-0.86, 1.22, false], [0.86, 1.22, false]]) {
    const hub = new THREE.Group();
    hub.position.set(x, 0.4, z);
    const spin = new THREE.Group();
    const tyre = mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.28, 18), MT.rubber()); tyre.rotation.z = Math.PI / 2;
    const rim = mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.3, 10), MT.oliveDark()); rim.rotation.z = Math.PI / 2;
    spin.add(tyre, rim);
    hub.add(spin);
    g.add(hub);
    wheels.push({ hub, spin, front });
  }
  g.userData.wheels = wheels;
  return g;
}

export class Jeep {
  constructor(scene, slot) {
    this.scene = scene;
    this.slot = slot;
    this.model = buildJeep(slot);
    scene.add(this.model);
    this.pos = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0; this.roll = 0;
    this.speed = 0; this.steer = 0;
    this.spinAngle = 0;
    this.target = null;      // remote jeeps: smoothed toward the last pose
    this.reset();
  }
  // back to its bay at the motor pool
  reset() {
    const p = motorPool(this.slot);
    this.pos.set(p.x, 0, p.z);
    this.yaw = p.yaw; this.pitch = this.roll = 0; this.speed = 0; this.steer = 0;
    this.target = null;
    this.sync();
  }
  forward(out = new THREE.Vector3()) { return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }

  // One step of driving. input: { throttle -1..1, steer -1..1 (+ left), boost }. heightAt(x, z) -> ground.
  // Returns true if it hit something.
  drive(dt, input, heightAt, limitR = Infinity) {
    let hit = false;
    const n = Math.max(1, Math.ceil(dt / (1 / 60)));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      const maxF = input.boost ? 34 : 24, acc = input.boost ? 10 : 7;
      const th = input.throttle || 0;
      if (th > 0) this.speed = this.speed < 0 ? Math.min(0, this.speed + 16 * h) : this.speed + acc * th * h * Math.max(0, 1 - this.speed / maxF);
      else if (th < 0) this.speed = this.speed > 0 ? Math.max(0, this.speed - 16 * h) : Math.max(-7, this.speed - 5 * h);
      else { const s = Math.sign(this.speed), d = (1.1 + 0.015 * this.speed * this.speed) * h; this.speed = Math.abs(this.speed) <= d ? 0 : this.speed - s * d; }
      if (this.speed > maxF) this.speed = Math.max(maxF, this.speed - 6 * h); // boost off: ease back down
      const maxSteer = 0.55 * (1 - Math.min(0.7, Math.abs(this.speed) / 38));
      this.steer += ((input.steer || 0) * maxSteer - this.steer) * Math.min(1, h * 6);
      // the wheels set the turning circle, the tyres' grip caps it (Part E: about 1.3 g sideways,
      // it used to swing 120 degrees a second at 50 km/h)
      const cap = GRIP / Math.max(1, Math.abs(this.speed));
      this.yaw += Math.max(-cap, Math.min(cap, this.speed / 2.44 * Math.tan(this.steer))) * h;
      this.pos.x += -Math.sin(this.yaw) * this.speed * h;
      this.pos.z += -Math.cos(this.yaw) * this.speed * h;
      // terrain: sit on the four contact points
      const f = this.forward(_f), l = _l.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
      const hf = heightAt(this.pos.x + f.x * 1.22, this.pos.z + f.z * 1.22), hb = heightAt(this.pos.x - f.x * 1.22, this.pos.z - f.z * 1.22);
      const hl = heightAt(this.pos.x + l.x * 0.86, this.pos.z + l.z * 0.86), hr = heightAt(this.pos.x - l.x * 0.86, this.pos.z - l.z * 0.86);
      this.pitch = Math.atan2(hf - hb, 2.44);
      this.roll = Math.atan2(hr - hl, 1.72);
      this.pos.y = (hf + hb + hl + hr) / 4;
      this.speed -= 9.8 * Math.sin(this.pitch) * h * 0.7; // hills slow you down
      const px = this.pos.x, pz = this.pos.z;
      if (baseCollide(this.pos, 1.7) && this.scrape(px, pz)) hit = true;
      const r = Math.hypot(this.pos.x, this.pos.z);
      if (r > limitR) { this.pos.x *= limitR / r; this.pos.z *= limitR / r; this.speed *= 0.5; }
    }
    this.spinAngle -= this.speed * dt / 0.4;
    this.sync();
    return hit;
  }
  // Hit a wall or the fence (collide pushed the jeep from px, pz back out). Head-on it bounces back;
  // at an angle it turns along the wall and scrapes on with the speed that runs along it (Part E:
  // it used to bounce every time, so with the throttle held it rammed the fence and stuck there).
  // Returns true for a real knock (the thud), not for the scraping after it.
  scrape(px, pz) {
    let nx = this.pos.x - px, nz = this.pos.z - pz;
    const nl = Math.hypot(nx, nz);
    if (nl < 1e-6) return false;
    nx /= nl; nz /= nl;
    const s = Math.sign(this.speed), fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const into = -(fx * nx + fz * nz) * s;        // 1 straight into the wall, 0 along it
    if (into <= 0) return false;
    const knock = Math.abs(this.speed) * into > 4;
    if (into > 0.9) { this.speed *= -0.3; return knock; }
    // facing along the wall: the forward direction without its part into the wall
    const d = fx * nx + fz * nz, tx = fx - d * nx, tz = fz - d * nz;
    let dy = Math.atan2(-tx, -tz) - this.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.yaw += dy * (into < 0.3 ? 1 : 0.6);     // nearly along it: straight along it (no endless brushing)
    this.speed *= Math.sqrt(1 - into * into) * (1 - 0.3 * into);
    return knock;
  }

  // a pose from the network (smoothed in update)
  setPose(x, y, z, yaw, pitch, roll) {
    if (!this.target) { this.pos.set(x, y, z); this.yaw = yaw; this.pitch = pitch; this.roll = roll; }
    this.target = { x, y, z, yaw, pitch, roll };
  }
  updateRemote(dt) {
    const t = this.target;
    if (!t) return;
    const k = Math.min(1, dt * 8);
    const ox = this.pos.x, oz = this.pos.z;
    this.pos.x += (t.x - this.pos.x) * k; this.pos.y += (t.y - this.pos.y) * k; this.pos.z += (t.z - this.pos.z) * k;
    let dy = t.yaw - this.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.yaw += dy * k; this.pitch += (t.pitch - this.pitch) * k; this.roll += (t.roll - this.roll) * k;
    const moved = Math.hypot(this.pos.x - ox, this.pos.z - oz);
    const fwd = (this.pos.x - ox) * -Math.sin(this.yaw) + (this.pos.z - oz) * -Math.cos(this.yaw);
    this.spinAngle -= Math.sign(fwd) * moved / 0.4;
    this.speed = dt > 0 ? Math.sign(fwd) * moved / dt : 0;
    this.steer = Math.max(-0.5, Math.min(0.5, dy * 4));
    this.sync();
  }
  sync() {
    const m = this.model;
    m.position.copy(this.pos);
    m.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');
    for (const w of m.userData.wheels) { w.spin.rotation.x = this.spinAngle; if (w.front) w.hub.rotation.y = this.steer; }
  }
  // a sitter's eye (for the name tag and the camera); k: the seat (SEATS: 0 driver, 1 front passenger,
  // 2 back left, 3 back right)
  seat(out = new THREE.Vector3(), k = 0) {
    const s = SEATS[k] || SEATS[0];
    const l = _l.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
    return out.copy(this.pos).addScaledVector(l, s[0]).add(_f.set(0, 1.85, 0)).addScaledVector(this.forward(_g), s[1]);
  }
  get atHome() { const p = motorPool(this.slot); return Math.hypot(this.pos.x - p.x, this.pos.z - p.z) < 2 && Math.abs(this.speed) < 0.5; }
  // a burnt copy left where the jeep was wrecked
  wreck() {
    const w = this.model.clone(true);
    w.traverse(o => { if (o.isMesh) { o.material = MT.char(); } });
    w.rotation.z += 0.25; w.position.y -= 0.12;
    this.scene.add(w);
    return w;
  }
  dispose() { this.scene.remove(this.model); }
}
const _f = new THREE.Vector3(), _l = new THREE.Vector3(), _g = new THREE.Vector3();
// v1.4: the four seats of a jeep: [metres to the left, metres forward] from its middle
export const SEATS = [[0.42, 0.1], [-0.42, 0.1], [0.42, -0.85], [-0.42, -0.85]];
export const SEAT_NAMES = ['DRIVER', 'FRONT', 'BACK LEFT', 'BACK RIGHT'];

// ---------- aircraft models ----------
// the sling under a helicopter: a line and the crate hanging off it
function addSling(g) {
  const sling = new THREE.Group();
  const line = mesh(new THREE.CylinderGeometry(0.03, 0.03, 6, 5), MT.dark(), 0, -3, 0); line.castShadow = false;
  const crate = buildCrate(); crate.position.y = -6 - 0.8;
  sling.add(line, crate);
  sling.position.y = 1;
  g.add(sling);
  return { sling, crate };
}
function glbHeli() {
  const m = A?.has('helicopter') ? A.clone('helicopter') : null;
  if (!m) return null;
  const rotor = m.getObjectByName('Rotor'), tail = m.getObjectByName('TailRotor');
  if (!rotor || !tail) return null;
  const disc = new THREE.Mesh(new THREE.CircleGeometry(7.8, 40), MT.blur());
  disc.rotation.x = -Math.PI / 2; disc.position.y = 0.1; disc.castShadow = false;
  rotor.add(disc);
  const bcn = findMat(m, /^beacon/i) || mesh(new THREE.SphereGeometry(0.1, 8, 6), MT.red(), 0, 4.3, 0.9);
  if (!bcn.parent) m.add(bcn);
  m.userData = { rotor, tail, disc, bcn, ...addSling(m) };
  return m;
}
function buildHeli() {
  const glb = glbHeli();
  if (glb) return glb;
  const g = new THREE.Group();
  const O = MT.olive(), D = MT.oliveDark();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(1.25, 4.2, 6, 16), O);
  body.rotation.x = Math.PI / 2; body.scale.set(1, 1, 1.05); body.position.set(0, 2.2, 0); body.castShadow = true;
  g.add(body);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(1.2, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), MT.glass());
  nose.rotation.x = -Math.PI / 2; nose.position.set(0, 2.35, -2.6); nose.scale.set(0.95, 0.9, 0.8);
  g.add(nose);
  g.add(box(1.4, 0.7, 2.6, D, 0, 3.5, 0.3));                         // engine housing
  g.add(cylZ(0.5, 0.2, 7.2, O, 0, 2.7, 6.0));                        // tail boom
  g.add(box(0.12, 2.2, 1.3, O, 0, 3.6, 9.4));                        // fin
  g.add(box(2.6, 0.08, 0.7, O, 0, 2.7, 8.8));                        // stabiliser
  for (const s of [-1, 1]) {                                          // skids
    g.add(cylZ(0.07, 0.07, 5.2, MT.steel(), s * 1.25, 0.08, 0, 8));
    for (const z of [-1.4, 1.2]) { const st = mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.2, 6), MT.steel(), s * 1.1, 0.65, z); st.rotation.z = s * 0.25; g.add(st); }
  }
  // main rotor
  const rotor = new THREE.Group(); rotor.position.set(0, 4.05, 0.2);
  rotor.add(mesh(new THREE.CylinderGeometry(0.25, 0.3, 0.4, 10), MT.dark()));
  for (let k = 0; k < 4; k++) { const b = box(7.6, 0.06, 0.5, MT.dark(), 3.9, 0.1, 0); const p = new THREE.Group(); p.rotation.y = k * Math.PI / 2; p.add(b); rotor.add(p); }
  const disc = new THREE.Mesh(new THREE.CircleGeometry(7.8, 40), MT.blur()); disc.rotation.x = -Math.PI / 2; disc.position.y = 0.1; disc.castShadow = false;
  rotor.add(disc);
  g.add(rotor);
  const tail = new THREE.Group(); tail.position.set(0.18, 3.8, 9.6);
  for (let k = 0; k < 2; k++) { const b = box(0.04, 1.6, 0.18, MT.dark(), 0, 0, 0); b.rotation.x = k * Math.PI / 2; tail.add(b); }
  g.add(tail);
  // beacons
  const bcn = mesh(new THREE.SphereGeometry(0.1, 8, 6), MT.red(), 0, 4.3, 0.9); g.add(bcn);
  g.userData = { rotor, tail, disc, bcn, ...addSling(g) };
  return g;
}
function buildCrate() {
  const glb = A?.has('crate') ? A.clone('crate') : null;
  if (glb) return glb;
  const g = new THREE.Group();
  g.add(box(1.6, 1.6, 1.6, MT.olive(), 0, 0, 0));
  for (const y of [-0.55, 0.55]) g.add(box(1.66, 0.12, 1.66, MT.oliveDark(), 0, y, 0));
  g.add(box(1.62, 0.5, 0.02, new THREE.MeshStandardMaterial({ color: 0xd8c690 }), 0, 0, -0.81));
  return g;
}
function buildChute() {
  const glb = A?.has('parachute') ? A.clone('parachute') : null;
  const canopyG = glb?.getObjectByName('Canopy');
  if (canopyG) { glb.userData = { canopy: canopyG, crate: glb, sy: 1 }; return glb; }
  const g = new THREE.Group();
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(6, 18, 6, 0, Math.PI * 2, 0, Math.PI / 2.6), MT.chute());
  canopy.position.y = 9; canopy.scale.y = 0.6; canopy.castShadow = true;
  const ring = new THREE.Mesh(new THREE.SphereGeometry(6.02, 18, 2, 0, Math.PI * 2, 0.55, 0.15), MT.chute2());
  ring.position.y = 9; ring.scale.y = 0.6;
  const pts = [];
  for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; pts.push(Math.cos(a) * 4.8, 7.2, Math.sin(a) * 4.8, 0, 0.8, 0); }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x333333 }));
  const crate = buildCrate();
  g.add(canopy, ring, lines, crate);
  g.userData = { canopy, crate, sy: 0.6 };
  return g;
}
function glbPlane() {
  const m = A?.has('cargoplane') ? A.clone('cargoplane') : null;
  if (!m) return null;
  const props = [0, 1, 2, 3].map(i => m.getObjectByName('Prop' + i));
  if (props.some(p => !p)) return null;
  for (const p of props) { const disc = new THREE.Mesh(new THREE.CircleGeometry(2.1, 24), MT.blur()); disc.castShadow = false; p.add(disc); }
  m.userData = { props, bcn: findMat(m, /^beacon/i) };
  return m;
}
function buildPlane() {
  const glb = glbPlane();
  if (glb) return glb;
  const g = new THREE.Group();
  const O = MT.grey(), D = MT.dark();
  g.add(cylZ(2.2, 2.2, 22, O, 0, 3.2, 0, 18));                        // fuselage
  const nose = mesh(new THREE.SphereGeometry(2.2, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), O, 0, 3.2, -11);
  nose.rotation.x = -Math.PI / 2; nose.scale.set(1, 1, 1.4); g.add(nose);
  g.add(box(2.6, 0.9, 1.2, MT.glass(), 0, 4.3, -12.2));               // cockpit
  const tailCone = cylZ(2.2, 0.7, 8, O, 0, 4.2, 15, 18); g.add(tailCone);
  g.add(box(40, 0.55, 4.6, O, 0, 5.5, -1.5));                          // high wing
  g.add(box(0.5, 7.5, 4.5, O, 0, 8.6, 17.4));                          // fin
  g.add(box(15, 0.35, 3.4, O, 0, 5.2, 17.6));                          // tailplane
  const props = [];
  for (const x of [-12, -6.5, 6.5, 12]) {
    g.add(cylZ(0.8, 0.65, 5, D, x, 5, -3.4, 12));
    const p = new THREE.Group(); p.position.set(x, 5, -6.1);
    for (let k = 0; k < 4; k++) { const b = box(0.25, 4.0, 0.06, D, 0, 0, 0); b.rotation.z = k * Math.PI / 4; p.add(b); }
    const disc = new THREE.Mesh(new THREE.CircleGeometry(2.1, 24), MT.blur()); disc.castShadow = false; p.add(disc);
    g.add(p); props.push(p);
  }
  for (const s of [-1, 1]) g.add(box(1.2, 1.4, 5, O, s * 2.4, 1.6, 0.5));  // gear pods
  for (const s of [-1, 1]) for (const z of [-1, 2]) g.add(cylX(0.55, 0.5, MT.rubber(), s * 2.4, 0.55, z, 12));
  g.add(cylX(0.45, 0.4, MT.rubber(), 0, 0.45, -8.5, 12));
  const bcn = mesh(new THREE.SphereGeometry(0.15, 8, 6), MT.red(), 0, 12.4, 18.5); g.add(bcn);
  g.userData = { props, bcn };
  return g;
}

// ---------- flight plans ----------
// keys: [{ t, x, y, z }], sampled with a Catmull-Rom curve; dropT: the device is on the ground
export function planDelivery(kind, home, tx, tz) {
  const keys = [];
  const push = (t, x, y, z) => keys.push({ t, x, y, z });
  const dx = tx - home.x, dz = tz - home.z, D = Math.hypot(dx, dz) || 1;
  const ux = dx / D, uz = dz / D;
  let t = 0, dropT, releaseT = null;
  if (kind === 'heli') {
    const far = D > 900, cruiseY = far ? 120 : 50, out = Math.min(60, D * 0.3), lead = Math.min(35, D * 0.3);
    push(0, home.x, 0, home.z);
    push(t += 4, home.x, 6, home.z);
    const P1 = [home.x + ux * out, home.z + uz * out];
    push(t += 6, P1[0], 40, P1[1]);
    if (far) { const P2 = [tx - ux * 260, tz - uz * 260]; t += Math.hypot(P2[0] - P1[0], P2[1] - P1[1]) / HELI_SPEED; push(t, P2[0], cruiseY, P2[1]); }
    const P3 = [tx - ux * lead, tz - uz * lead];
    t += far ? 9 : Math.max(5, Math.hypot(P3[0] - P1[0], P3[1] - P1[1]) / 30);
    push(t, P3[0], 22, P3[1]);
    push(t += 5, tx, 7.6, tz);       // hover: the crate hangs just above the ground
    push(t += 3, tx, 6.4, tz);       // set it down
    dropT = t;
    push(t += 3, tx, 14, tz);
    const Q1 = [tx - ux * out, tz - uz * out];
    push(t += 6, Q1[0], 45, Q1[1]);
    if (far) { const Q2 = [home.x + ux * 260, home.z + uz * 260]; t += Math.hypot(Q2[0] - Q1[0], Q2[1] - Q1[1]) / HELI_SPEED; push(t, Q2[0], cruiseY, Q2[1]); }
    const Q3 = [home.x + ux * lead, home.z + uz * lead];
    t += far ? 9 : Math.max(5, Math.hypot(Q3[0] - Q1[0], Q3[1] - Q1[1]) / 30);
    push(t, Q3[0], 22, Q3[1]);
    push(t += 5, home.x, 6, home.z);
    push(t += 4, home.x, 0, home.z);
  } else {
    // cargo plane: take-off roll north along the runway, climb, run in at drop height, release, fly on
    const x = home.x, z = home.z;
    push(0, x, 0, z);
    push(t += 9, x, 0, z - 200);
    push(t += 6, x, 0, z - 560);
    push(t += 5, x, 30, z - 900);
    push(t += 7, x, 140, z - 1900);
    const k4 = keys[keys.length - 1];
    const ex = tx - k4.x, ez = tz - k4.z, E = Math.hypot(ex, ez) || 1, vx = ex / E, vz = ez / E;
    if (E > 5000) { const A = [tx - vx * 3000, tz - vz * 3000]; t += Math.hypot(A[0] - k4.x, A[1] - k4.z) / PLANE_SPEED; push(t, A[0], DROP_ALT, A[1]); t += 3000 / PLANE_SPEED; }
    else t += E / PLANE_SPEED;
    push(t, tx, DROP_ALT, tz);
    releaseT = t;
    dropT = t + DROP_ALT / CHUTE_V;
    push(t += 5000 / PLANE_SPEED, tx + vx * 5000, 700, tz + vz * 5000);
    push(t += 35000 / 170, tx + vx * 40000, 2000, tz + vz * 40000);
  }
  return { kind, keys, dropT, releaseT, doneT: keys[keys.length - 1].t };
}
// A smooth curve through the keys in time: each key's velocity is the slope between its neighbours
// (so a long fast leg next to a short slow one does not make the aircraft jump), start and end at rest.
export function samplePlan(plan, t, out = new THREE.Vector3()) {
  const K = plan.keys;
  if (t <= K[0].t) return out.set(K[0].x, K[0].y, K[0].z);
  if (t >= K[K.length - 1].t) { const k = K[K.length - 1]; return out.set(k.x, k.y, k.z); }
  let i = 0;
  while (i < K.length - 2 && K[i + 1].t <= t) i++;
  const p1 = K[i], p2 = K[i + 1], h = p2.t - p1.t;
  const vel = (j, c) => (j <= 0 || j >= K.length - 1) ? 0 : (K[j + 1][c] - K[j - 1][c]) / (K[j + 1].t - K[j - 1].t);
  const u = (t - p1.t) / h, u2 = u * u, u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
  const f = (c) => h00 * p1[c] + h10 * h * vel(i, c) + h01 * p2[c] + h11 * h * vel(i + 1, c);
  return out.set(f('x'), Math.max(0, f('y')), f('z'));
}
// which aircraft takes an order to (x, z)
export function kindFor(x, z) { return Math.hypot(x - HELIPADS[0].x, z - HELIPADS[0].z) > PLANE_FROM ? 'plane' : 'heli'; }
// flight time until the device is on the ground (for the map and the log)
export function etaFor(x, z) {
  const kind = kindFor(x, z);
  const home = kind === 'heli' ? HELIPADS[0] : PLANE_PARK;
  return planDelivery(kind, home, x, z).dropT;
}

// ---------- the fleet ----------
// spec: { id, kind, item, x, z, yaw, elev, by, pad }
export class Fleet {
  constructor(scene) {
    this.scene = scene;
    this.list = [];
    this.helis = HELIPADS.map((p, i) => {
      const m = buildHeli();
      m.position.set(p.x, 0, p.z);
      m.rotation.y = 0;
      m.userData.sling.visible = false;
      scene.add(m);
      return { model: m, pad: i, busy: null };
    });
    this.planes = [];
    this.parked = buildPlane();
    this.parked.position.set(PLANE_PARK.x, 0, PLANE_PARK.z);
    scene.add(this.parked);
  }

  freePad() { const h = this.helis.find(x => !x.busy); return h ? h.pad : -1; }
  runwayBusyFor() {
    let left = 0;
    for (const d of this.list) if (d.kind === 'plane') left = Math.max(left, RUNWAY_BUSY - d.t);
    return left;
  }
  // null if an order of this kind can go now, otherwise why not (with the wait)
  canOrder(kind) {
    if (kind === 'heli') {
      if (this.freePad() >= 0) return null;
      const back = Math.min(...this.list.filter(d => d.kind === 'heli').map(d => d.plan.doneT - d.t));
      return { error: 'ALL THREE HELICOPTERS ARE OUT', wait: back };
    }
    const busy = this.runwayBusyFor();
    if (busy > 0) return { error: 'THE NEXT CARGO PLANE IS TAXIING OUT', wait: busy };
    if (this.list.filter(d => d.kind === 'plane').length >= MAX_PLANES) return { error: `${MAX_PLANES} CARGO PLANES ARE ALREADY OUT`, wait: Math.min(...this.list.filter(d => d.kind === 'plane').map(d => d.plan.doneT - d.t)) };
    return null;
  }

  // start a flight (elapsed: for a friend joining while it is in the air)
  start(spec, elapsed = 0) {
    const kind = spec.kind;
    let model, pad = spec.pad;
    if (kind === 'heli') {
      if (!(pad >= 0 && pad < this.helis.length && !this.helis[pad].busy)) pad = this.freePad();
      if (pad < 0) { pad = this.helis.reduce((a, h) => (h.busy.t > a.t ? { t: h.busy.t, p: h.pad } : a), { t: -1, p: 0 }).p; this.finish(this.helis[pad].busy); }
      model = this.helis[pad].model;
      model.userData.sling.visible = true;
      model.userData.crate.visible = true;
    } else {
      model = buildPlane();
      this.scene.add(model);
    }
    const home = kind === 'heli' ? HELIPADS[pad] : PLANE_PARK;
    const d = { ...spec, pad, kind, model, plan: planDelivery(kind, home, spec.x, spec.z), t: elapsed, dropped: false, cancelled: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), heading: 0, rotor: 0, chute: null };
    if (kind === 'heli') this.helis[pad].busy = d;
    this.list.push(d);
    this.pose(d, 0);
    return d;
  }

  // a delivery that will not drop anything (the range was cleared)
  cancel(d) { d.cancelled = true; this.hideCargo(d); }
  hideCargo(d) {
    if (d.kind === 'heli') d.model.userData.crate.visible = false;
    if (d.chute) { this.scene.remove(d.chute); d.chute = null; }
  }

  // advance every flight; returns the events: { type: 'drop' | 'done', d }
  update(dt) {
    const ev = [];
    for (const d of [...this.list]) {
      const was = d.t;
      d.t += dt;
      // parachute: released from the plane, floats down onto the spot
      if (d.kind === 'plane' && !d.cancelled && !d.dropped && d.t >= d.plan.releaseT) {
        if (!d.chute) { d.chute = buildChute(); this.scene.add(d.chute); }
        const fall = Math.min(d.t - d.plan.releaseT, d.plan.dropT - d.plan.releaseT);
        const y = Math.max(0.8, DROP_ALT - fall * CHUTE_V);
        d.chute.position.set(d.x, y - 0.8, d.z);
        d.chute.rotation.y = d.t * 0.2;
        const open = Math.min(1, (d.t - d.plan.releaseT) / 2.5);
        d.chute.userData.canopy.scale.set(0.2 + open * 0.8, d.chute.userData.sy * (0.3 + open * 0.7), 0.2 + open * 0.8);
      }
      if (!d.dropped && was < d.plan.dropT && d.t >= d.plan.dropT) {
        d.dropped = true;
        this.hideCargo(d);
        if (!d.cancelled) ev.push({ type: 'drop', d });
      }
      this.pose(d, dt);
      if (d.t >= d.plan.doneT) { this.finish(d); ev.push({ type: 'done', d }); }
    }
    // a cargo plane waits on the runway when the next one may roll
    this.parked.visible = this.runwayBusyFor() <= 0 && this.list.filter(d => d.kind === 'plane').length < MAX_PLANES;
    return ev;
  }
  pose(d, dt) {
    const prev = d.pos.clone();
    samplePlan(d.plan, d.t, d.pos);
    const m = d.model;
    if (dt > 0) d.vel.subVectors(d.pos, prev).divideScalar(dt);
    const vh = Math.hypot(d.vel.x, d.vel.z);
    let turn = 0;
    if (vh > 3) {
      const want = Math.atan2(-d.vel.x, -d.vel.z);
      let dh = want - d.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      const step = dh * Math.min(1, (dt || 0.016) * (d.kind === 'heli' ? 2.5 : 1.2));
      d.heading += step;
      turn = dt > 0 ? step / dt : 0;
    }
    m.position.copy(d.pos);
    if (d.kind === 'heli') {
      const flying = d.pos.y > 0.3 || (d.t > 0.5 && d.t < d.plan.doneT - 0.5);
      d.rotor = Math.min(1, Math.max(0, d.rotor + (flying ? 1 : -0.4) * (dt || 0)));
      const ud = m.userData;
      ud.rotor.rotation.y += dt * 28 * d.rotor;
      ud.tail.rotation.x += dt * 90 * d.rotor;
      ud.disc.material.opacity = 0.18 * d.rotor;
      m.rotation.set(-Math.min(0.2, vh / HELI_SPEED * 0.18), d.heading, Math.max(-0.35, Math.min(0.35, turn * 0.5)), 'YXZ');
      // the sling hangs straight down whatever the tilt; on the pad the crate sits on the ground
      ud.sling.rotation.set(-m.rotation.x, 0, -m.rotation.z);
      const slack = Math.max(0, 6.6 - d.pos.y);
      ud.crate.position.y = -6.8 + slack;
      ud.crate.visible = !d.dropped && !d.cancelled && d.pos.y > 1.2;
    } else {
      const pitch = Math.atan2(d.vel.y, Math.max(vh, 1));
      m.rotation.set(d.pos.y < 0.5 ? 0 : pitch, d.heading, Math.max(-0.5, Math.min(0.5, turn * 1.2)), 'YXZ');
      for (const p of m.userData.props) p.rotation.z += dt * 60;
    }
  }
  finish(d) {
    const i = this.list.indexOf(d);
    if (i < 0) return;
    this.list.splice(i, 1);
    this.hideCargo(d);
    if (d.kind === 'heli') {
      const h = this.helis[d.pad];
      h.busy = null;
      const p = HELIPADS[d.pad];
      d.model.position.set(p.x, 0, p.z);
      d.model.rotation.set(0, d.heading, 0);
      d.model.userData.sling.visible = false;
      d.model.userData.disc.material.opacity = 0;
    } else this.scene.remove(d.model);
  }
  clear() { for (const d of [...this.list]) this.finish(d); this.parked.visible = true; }

  // what a save keeps: orders still in the air arrive when the save is loaded
  pending() { return this.list.filter(d => !d.dropped && !d.cancelled).map(d => ({ item: d.item, x: d.x, z: d.z, yaw: d.yaw, elev: d.elev })); }
  // what a friend joining needs to see the flights
  snapshot() { return this.list.map(d => ({ id: d.id, kind: d.kind, item: d.item, x: d.x, z: d.z, yaw: d.yaw, elev: d.elev, by: d.by, pad: d.pad, t: d.t, dropped: d.dropped, cancelled: d.cancelled })); }
  byId(id) { return this.list.find(d => d.id === id) || null; }
}
