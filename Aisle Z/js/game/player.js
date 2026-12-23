// The local player (design 2, 4, 22): first-person movement with Rapier's character controller, looking,
// crouching, jumping, and what the crosshair points at (stock slots, floor items) with the actions on it.
import * as THREE from 'three';
import { PLAYER, CARRY } from '../config.js';
import { SET } from '../core/settings.js';
import { ITEMS } from '../data/items.js';
import { FIX } from '../data/fixtures.js';
import { rot } from '../gen/generate.js';
import { throwSpeed } from './session.js';

const GRAV = 9.81, STEP = 1 / 60, ACCEL = 14, JUMP_V = Math.sqrt(2 * GRAV * PLAYER.jumpApex);
const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _v = new THREE.Vector3();

export class LocalPlayer {
  constructor(camera, physics) {
    this.cam = camera; this.ph = physics;
    camera.rotation.order = 'YXZ';
    this.pos = { x: 0, y: 0, z: 0 }; this.vel = { x: 0, y: 0, z: 0 };
    this.prev = { x: 0, y: 0, z: 0 };            // where the previous step ended, the picture is drawn in between
    this.off = 0; this.prevOff = 0;              // view height behind the feet: a step up is climbed smoothly
    this.acc = 0; this.air = 0; this.jumpT = 9; this.wasForward = false;
    this.yaw = 0; this.pitch = 0; this.crouch = false; this.height = PLAYER.height; this.eye = PLAYER.eye;
    this.grounded = false; this.bobT = 0; this.bobA = 0; this.keys = new Set(); this.sprintOn = false; this.crouchOn = false;
    this.target = null; this.locked = false; this.enabled = false;
    this.moving = 0; this.slow = false; this.push = { x: 0, z: 0 };
  }
  // put the player somewhere at once (spawn, a correction from the host), with no slide from the old place
  place(pos) {
    this.pos = { x: pos.x, y: pos.y || 0, z: pos.z }; this.vel = { x: 0, y: 0, z: 0 };
    this.prev = { ...this.pos }; this.off = this.prevOff = 0; this.acc = 0; this.push.x = this.push.z = 0;
    this.ph.teleportPlayer(this.pos);
  }
  spawn(pos, yaw) {
    this.yaw = yaw; this.pitch = -0.08;
    if (!this.ph.player) this.ph.makePlayer({ x: pos.x, y: pos.y || 0, z: pos.z }, PLAYER.radius, PLAYER.height);
    this.place(pos);
    this.updateCamera(0);
  }
  // keys are followed all the time, also with the backpack open: whoever holds W while closing it walks on
  key(code, down) {
    if (!down) { this.keys.delete(code); return; }
    if (this.keys.has(code)) return;             // the keyboard repeats a held key: that is not a new press
    this.keys.add(code);
    if (!this.locked || !this.enabled) return;
    const K = SET.keys;
    if (code === K.sprint && SET.toggleSprint) this.sprintOn = !this.sprintOn;
    if (code === K.crouch && SET.toggleCrouch) this.crouchOn = !this.crouchOn;
    if (code === K.jump) this.jumpT = 0;
  }
  look(dx, dy) {
    const s = 0.0022 * SET.sens;
    this.yaw -= dx * s;
    this.pitch -= dy * s * (SET.invertY ? -1 : 1);
    this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch));
  }
  held(K) { return this.keys.has(K); }
  // movement runs in fixed 1/60 s steps, so it is the same at every frame rate; the camera is drawn between two steps
  update(dt, carriedKg, sprintKg = PLAYER.sprintMaxKg) {
    if (!this.ph.player) return;
    this.slow = carriedKg > sprintKg;            // too much on your back to sprint (a stronger backpack helps)
    this.acc = Math.min(this.acc + dt, 0.12);
    while (this.acc >= STEP) { this.acc -= STEP; this.tick(); }
    this.updateCamera(dt);
  }
  tick() {
    const K = SET.keys, dt = STEP;
    const on = this.enabled && this.locked;
    this.prev.x = this.pos.x; this.prev.y = this.pos.y; this.prev.z = this.pos.z; this.prevOff = this.off;
    // crouch: stand up only where there is room
    const wantCrouch = on ? (SET.toggleCrouch ? this.crouchOn : this.held(K.crouch)) : this.crouch;
    if (wantCrouch && !this.crouch) { this.crouch = true; this.ph.setPlayerHeight(PLAYER.crouchHeight, this.pos); }
    else if (!wantCrouch && this.crouch && this.ph.fits(this.pos, PLAYER.height)) { this.crouch = false; this.ph.setPlayerHeight(PLAYER.height, this.pos); }
    let fx = 0, fz = 0;
    if (on) {
      if (this.held(K.forward)) fz -= 1;
      if (this.held(K.back)) fz += 1;
      if (this.held(K.left)) fx -= 1;
      if (this.held(K.right)) fx += 1;
    }
    if (this.wasForward && fz >= 0) this.sprintOn = false;      // a switched-on sprint ends when you stop
    this.wasForward = fz < 0;
    const len = Math.hypot(fx, fz);
    if (len > 0) { fx /= len; fz /= len; }
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    const wx = fx * cos + fz * sin, wz = -fx * sin + fz * cos;
    const sprint = on && (SET.toggleSprint ? this.sprintOn : this.held(K.sprint)) && fz < 0 && !this.slow && !this.crouch;
    const speed = this.crouch ? PLAYER.crouch : sprint ? PLAYER.sprint : PLAYER.walk;
    // in the air the run-up stays unless you steer against it
    const k = 1 - Math.exp(-dt * (this.grounded ? ACCEL : len > 0 ? ACCEL * PLAYER.airControl : 0.2));
    this.vel.x += (wx * speed - this.vel.x) * k;
    this.vel.z += (wz * speed - this.vel.z) * k;
    // one press = one jump. It also counts just before landing and just after walking off an edge
    this.air = this.grounded ? 0 : this.air + dt;
    this.jumpT += dt;
    if (on && this.jumpT < 0.13 && this.air < 0.1 && !this.crouch) { this.vel.y = JUMP_V; this.grounded = false; this.air = this.jumpT = 9; }
    // thrown back by a Brute: comes on top of your own steps and fades
    const fade = Math.exp(-4 * dt), px = this.push.x, pz = this.push.z; this.push.x = Math.abs(px) > 0.1 ? px * fade : 0; this.push.z = Math.abs(pz) > 0.1 ? pz * fade : 0;
    const want = { x: (this.vel.x + px) * dt, y: this.vel.y * dt - GRAV * dt * dt / 2, z: (this.vel.z + pz) * dt };
    this.vel.y = Math.max(-20, this.vel.y - GRAV * dt);
    const wasGrounded = this.grounded, y0 = this.pos.y;
    const r = this.ph.movePlayer(this.pos, want);
    this.grounded = r.grounded && this.vel.y <= 0;
    if (this.grounded) this.vel.y = -0.5;
    if (want.y > 0 && r.m.y < want.y * 0.5) this.vel.y = 0;                 // bumped the ceiling
    // what a wall stopped is gone; the part along the wall stays
    const wantH = Math.hypot(want.x, want.z), movedH = Math.hypot(r.m.x, r.m.z);
    if (wantH > 1e-5 && movedH < wantH * 0.98) { this.vel.x = r.m.x / dt; this.vel.z = r.m.z / dt; this.push.x = this.push.z = 0; }
    if (this.pos.y < -3) { this.place({ x: this.pos.x, y: 0.5, z: this.pos.z }); return; }
    // the view follows steps with a short delay instead of jumping
    if (wasGrounded && this.grounded) this.off = Math.max(-0.35, Math.min(0.35, this.off + y0 - this.pos.y));
    this.off *= Math.exp(-dt * 12);
    this.moving = this.grounded ? movedH / dt : 0;
  }
  // thrown back by about so many metres
  shove(x, z) { this.push.x = x * 4; this.push.z = z * 4; }
  // something pushes you aside (a zombie you walk into); walls still hold
  nudge(dx, dz) {
    if (!this.ph.player) return;
    const x = this.pos.x, z = this.pos.z;
    this.ph.movePlayer(this.pos, { x: dx, y: 0, z: dz });
    this.prev.x += this.pos.x - x; this.prev.z += this.pos.z - z;
  }
  updateCamera(dt) {
    const a = this.acc / STEP, P = this.prev, Q = this.pos;
    this.eye += ((this.crouch ? PLAYER.crouchEye : PLAYER.eye) - this.eye) * (1 - Math.exp(-dt * 11));
    this.bobT += dt * this.moving * 2.4;
    this.bobA += ((this.moving > 0.3 && !SET.reduceMotion ? 0.025 * Math.min(1, this.moving / 3) : 0) - this.bobA) * (1 - Math.exp(-dt * 10));
    const y = P.y + (Q.y - P.y) * a + this.prevOff + (this.off - this.prevOff) * a;
    this.cam.position.set(P.x + (Q.x - P.x) * a, y + this.eye + Math.sin(this.bobT * 2) * this.bobA, P.z + (Q.z - P.z) * a);
    this.cam.rotation.set(this.pitch, this.yaw, 0);
  }
  forward(out = _d) { return out.set(0, 0, -1).applyQuaternion(this.cam.quaternion); }
}

// ---------- what the crosshair points at ----------
// slot index by cell, so only nearby slots are tested
export function slotGrid(L) {
  const g = new Map();
  for (const s of L.slots) {
    const k = Math.floor(s.x) + ',' + Math.floor(s.z);
    if (!g.has(k)) g.set(k, []);
    g.get(k).push(s.id);
  }
  return g;
}
// the till, the storage cabinets, the two machines and the front door, as boxes to aim at:
// {type: 'till' | 'cabinet' | 'decon' | 'bench' | 'door', b}
export function thingsOf(L) {
  const out = [];
  const add = (type, f, [x0, x1, z0, z1], y0, y1) => {
    const s = f.sx || 1, [ax, az] = rot(f.dir, x0 * s, z0), [bx, bz] = rot(f.dir, x1 * s, z1);
    out.push({ type, b: [f.cx + Math.min(ax, bx), y0, f.cz + Math.min(az, bz), f.cx + Math.max(ax, bx), y1, f.cz + Math.max(az, bz)] });
  };
  for (const f of L.fixtures) {
    if (f.kind === 'till') { add('till', f, FIX.till.body, 0, 0.95); add('till', f, [-0.3, 0.4, -0.3, 0.2], 0.95, 1.4); }      // the counter, the register on it
    else if (f.kind === 'cabinet') add('cabinet', f, FIX.cabinet.body, 0, 2);
    else if (f.kind === 'decon') add('decon', f, FIX.decon.body, 0, 1.3);
    else if (f.kind === 'workbench') { add('bench', f, FIX.workbench.body, 0, 0.95); add('bench', f, [-0.5, 0.5, -0.5, -0.3], 0.95, 2.75); }      // the bench, the board and the bins over it
  }
  if (L.things) out.push(...L.things);           // the entrance hall brings its own (vestibule.js): 'place' and 'locker' with their number k, 'dummy'
  for (const d of L.doors) if (d.kind === 'front') {
    const w = d.w / 2, v = d.axis === 'v';
    out.push({ type: 'door', b: [d.x - (v ? 0.05 : w), 0, d.z - (v ? w : 0.05), d.x + (v ? 0.05 : w), 2.15, d.z + (v ? w : 0.05)] });
  }
  return out;
}
export function rayBox(o, d, b) {
  let t0 = 0, t1 = 1e9;
  for (let a = 0; a < 3; a++) {
    const oa = a === 0 ? o.x : a === 1 ? o.y : o.z, da = a === 0 ? d.x : a === 1 ? d.y : d.z;
    const lo = b[a], hi = b[a + 3];
    if (Math.abs(da) < 1e-9) { if (oa < lo || oa > hi) return -1; continue; }
    let ta = (lo - oa) / da, tb = (hi - oa) / da;
    if (ta > tb) { const t = ta; ta = tb; tb = t; }
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
    if (t0 > t1) return -1;
  }
  return t0;
}
const FRONT = [[0, 1], [1, 0], [0, -1], [-1, 0]];
// returns {type: 'slot', slot, take, put, t} | {type: 'obj', o, t} | {type: 'player', pid, t} | {type: the till and the others of thingsOf, t} | null
// people = the other players you could hand something to
export function findTarget(ctx) {
  const { cam, session, stock, grid, physics, objects, me, people = [], things = [], reach = PLAYER.reach } = ctx;
  const L = session.L;
  if (!L) return null;
  _o.copy(cam.position);
  _d.set(0, 0, -1).applyQuaternion(cam.quaternion);
  const wallT = physics ? physics.castWalls({ x: _o.x, y: _o.y, z: _o.z }, { x: _d.x, y: _d.y, z: _d.z }, reach) : reach;
  const mainInst = me?.hands[0] || null;
  let best = null;
  const cx = Math.floor(_o.x), cz = Math.floor(_o.z), n = Math.ceil(reach);
  for (let dx = -n; dx <= n; dx++) for (let dz = -n; dz <= n; dz++) {
    const list = grid.get((cx + dx) + ',' + (cz + dz));
    if (!list) continue;
    for (const id of list) {
      const s = L.slots[id];
      const f = FRONT[s.yaw];
      if ((_o.x - s.x) * f[0] + (_o.z - s.z) * f[1] < -0.05) continue;      // only from the slot's front side
      const shown = session.shownCount(id);
      const canPut = mainInst && mainInst.i === s.it && !mainInst.st && mainInst.pr > 0 && session.counts[id] < s.max;
      let box = shown > 0 ? stock.slotBox(id) : null;
      if (!box && canPut) box = stock.slotBox(id, true);
      if (!box) continue;
      const pad = 0.03;
      const t = rayBox(_o, _d, [box[0] - pad, box[1] - pad, box[2] - pad, box[3] + pad, box[4] + pad, box[5] + pad]);
      if (t < 0 || t > reach || t > wallT + 0.05) continue;
      if (!best || t < best.t) best = { type: 'slot', slot: id, take: shown > 0, put: !!canPut, t };
    }
  }
  for (const o of objects.values()) {
    const it = ITEMS[o.i];
    const r = Math.max(0.08, it.len * 0.5);
    _v.set(o.x - _o.x, o.y - _o.y, o.z - _o.z);
    const tc = _v.dot(_d);
    if (tc < 0 || tc > reach + r) continue;
    const d2 = _v.lengthSq() - tc * tc;
    if (d2 > r * r) continue;
    const t = Math.max(0, tc - Math.sqrt(r * r - d2));
    if (t > reach || t > wallT + 0.05) continue;
    if (!best || t < best.t) best = { type: 'obj', o: o.o, t };
  }
  for (const th of things) {
    const t = rayBox(_o, _d, th.b);
    if (t < 0 || t > reach || t > wallT + 0.05) continue;
    if (!best || t < best.t) best = { type: th.type, k: th.k, t };
  }
  for (const p of people) {
    const t = rayBox(_o, _d, [p.pos.x - 0.32, p.pos.y, p.pos.z - 0.32, p.pos.x + 0.32, p.pos.y + (p.crouch ? 1.45 : 1.85), p.pos.z + 0.32]);
    if (t < 0 || t > reach || t > wallT + 0.05) continue;
    if (!best || t < best.t) best = { type: 'player', pid: p.pid, t };
  }
  return best;
}
export { throwSpeed, CARRY };
