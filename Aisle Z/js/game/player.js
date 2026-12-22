// The local player (design 2, 4, 22): first-person movement with Rapier's character controller, looking,
// crouching, jumping, and what the crosshair points at (stock slots, floor items) with the actions on it.
import * as THREE from 'three';
import { PLAYER, CARRY } from '../config.js';
import { SET } from '../core/settings.js';
import { ITEMS } from '../data/items.js';
import { throwSpeed } from './session.js';

const GRAV = 9.81, JUMP_V = Math.sqrt(2 * GRAV * PLAYER.jumpApex);
const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _v = new THREE.Vector3();

export class LocalPlayer {
  constructor(camera, physics) {
    this.cam = camera; this.ph = physics;
    camera.rotation.order = 'YXZ';
    this.pos = { x: 0, y: 0, z: 0 }; this.vel = { x: 0, y: 0, z: 0 };
    this.yaw = 0; this.pitch = 0; this.crouch = false; this.height = PLAYER.height; this.eye = PLAYER.eye;
    this.grounded = false; this.bobT = 0; this.keys = new Set(); this.sprintOn = false; this.crouchOn = false;
    this.target = null; this.locked = false; this.enabled = false;
    this.moving = 0;
  }
  spawn(pos, yaw) {
    this.pos = { x: pos.x, y: pos.y || 0, z: pos.z }; this.vel = { x: 0, y: 0, z: 0 };
    this.yaw = yaw; this.pitch = -0.08;
    if (!this.ph.player) this.ph.makePlayer(this.pos, PLAYER.radius, PLAYER.height);
    this.ph.teleportPlayer(this.pos);
    this.updateCamera(0);
  }
  key(code, down) {
    if (down) this.keys.add(code); else this.keys.delete(code);
    const K = SET.keys;
    if (down && code === K.sprint && SET.toggleSprint) this.sprintOn = !this.sprintOn;
    if (down && code === K.crouch && SET.toggleCrouch) this.crouchOn = !this.crouchOn;
  }
  look(dx, dy) {
    const s = 0.0022 * SET.sens;
    this.yaw -= dx * s;
    this.pitch -= dy * s * (SET.invertY ? -1 : 1);
    this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch));
  }
  held(K) { return this.keys.has(K); }
  update(dt, carriedKg) {
    if (!this.ph.player) return;
    const K = SET.keys;
    const on = this.enabled && this.locked;
    // crouch: stand up only where there is room
    const wantCrouch = on && (SET.toggleCrouch ? this.crouchOn : this.held(K.crouch));
    if (wantCrouch && !this.crouch) { this.crouch = true; this.ph.setPlayerHeight(PLAYER.crouchHeight); }
    else if (!wantCrouch && this.crouch && this.ph.fits(this.pos, PLAYER.height)) { this.crouch = false; this.ph.setPlayerHeight(PLAYER.height); }
    let fx = 0, fz = 0;
    if (on) {
      if (this.held(K.forward)) fz -= 1;
      if (this.held(K.back)) fz += 1;
      if (this.held(K.left)) fx -= 1;
      if (this.held(K.right)) fx += 1;
    }
    const len = Math.hypot(fx, fz);
    if (len > 0) { fx /= len; fz /= len; }
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    const wx = fx * cos + fz * sin, wz = -fx * sin + fz * cos;
    const sprint = on && (SET.toggleSprint ? this.sprintOn : this.held(K.sprint)) && fz < 0 && carriedKg <= PLAYER.sprintMaxKg && !this.crouch;
    const speed = this.crouch ? PLAYER.crouch : sprint ? PLAYER.sprint : PLAYER.walk;
    const accel = this.grounded ? 14 : 14 * PLAYER.airControl;
    const k = Math.min(1, accel * dt);
    this.vel.x += (wx * speed - this.vel.x) * k;
    this.vel.z += (wz * speed - this.vel.z) * k;
    if (this.grounded && on && this.held(K.jump) && !this.crouch) { this.vel.y = JUMP_V; this.grounded = false; }
    this.vel.y -= GRAV * dt;
    if (this.vel.y < -20) this.vel.y = -20;
    const want = { x: this.vel.x * dt, y: this.vel.y * dt, z: this.vel.z * dt };
    const before = { ...this.pos };
    const r = this.ph.movePlayer(this.pos, want);
    this.grounded = r.grounded;
    if (this.grounded && this.vel.y < 0) this.vel.y = -0.5;
    if (want.y > 0 && r.m.y < want.y * 0.5) this.vel.y = 0;                 // bumped the ceiling
    const moved = Math.hypot(this.pos.x - before.x, this.pos.z - before.z) / Math.max(dt, 1e-4);
    // a wall takes the speed away
    if (Math.hypot(want.x, want.z) > 1e-5 && moved < Math.hypot(this.vel.x, this.vel.z) * 0.5) { this.vel.x *= 0.5; this.vel.z *= 0.5; }
    if (this.pos.y < -3) { this.pos.y = 0.5; this.vel.y = 0; this.ph.teleportPlayer(this.pos); }
    this.moving = this.grounded ? moved : 0;
    this.updateCamera(dt);
  }
  updateCamera(dt) {
    const targetEye = this.crouch ? PLAYER.crouchEye : PLAYER.eye;
    this.eye += (targetEye - this.eye) * Math.min(1, dt * 10);
    let bob = 0;
    if (!SET.reduceMotion && this.moving > 0.3) { this.bobT += dt * this.moving * 2.4; bob = Math.sin(this.bobT * 2) * 0.025 * Math.min(1, this.moving / 3); }
    this.cam.position.set(this.pos.x, this.pos.y + this.eye + bob, this.pos.z);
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
function rayBox(o, d, b) {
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
// returns {type: 'slot', slot, take, put, t} | {type: 'obj', o, t} | null
export function findTarget(ctx) {
  const { cam, session, stock, grid, physics, objects, me, reach = PLAYER.reach } = ctx;
  const L = session.L;
  if (!L) return null;
  _o.copy(cam.position);
  _d.set(0, 0, -1).applyQuaternion(cam.quaternion);
  const wallT = physics ? physics.castWalls({ x: _o.x, y: _o.y, z: _o.z }, { x: _d.x, y: _d.y, z: _d.z }, reach) : reach;
  const mainInst = me?.hands[0] || null;
  let best = null;
  const cx = Math.floor(_o.x), cz = Math.floor(_o.z);
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
    const list = grid.get((cx + dx) + ',' + (cz + dz));
    if (!list) continue;
    for (const id of list) {
      const s = L.slots[id];
      const f = FRONT[s.yaw];
      if ((_o.x - s.x) * f[0] + (_o.z - s.z) * f[1] < -0.05) continue;      // only from the slot's front side
      const shown = session.shownCount(id);
      const canPut = mainInst && mainInst.i === s.it && !mainInst.st && session.counts[id] < s.max;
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
  return best;
}
export { throwSpeed, CARRY };
