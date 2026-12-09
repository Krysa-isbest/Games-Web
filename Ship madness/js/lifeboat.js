// The lifeboat (ship upgrade, level 1): a small wooden boat with an outboard motor hanging off the stern.
// Lower it any time ([use] at the stern); it floats free when the ship sinks. Up to 4 aboard; seat 0 (at the
// motor) drives. With nobody aboard everything passes through it. With people aboard it bumps into ships
// (getting rammed hurts it), enemies go for it first, and fire aimed at the people in it hits the boat instead.
// Host-authoritative: the host moves it and sends its pose (fx 'raft'); guests board / drive / leave via act().
import * as THREE from 'three';
import { G, clamp, damp, isGuest } from './state.js';
import { waveHeight } from './ocean.js';
import { groundHeight } from './islands.js';
import { down, hit, kn } from './keys.js';
import { sfx } from './sfx.js';

export const RAFT = { hp: 60, top: 9, back: 3, acc: 4.5, turn: 1.3 };
export const RAFT_KINDS = new Set(['bullet', 'cannon', 'boom']);      // what the boat soaks up for the people in it
const SEATS = [[0, -1.45], [-0.48, -0.25], [0.48, -0.25], [0, 0.95]];   // local x, z (bow = +z); seat 0 = the motor
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
const act = (...a) => G.netAct(...a);
G.rafts = [];

function raftMesh() {
  const g = new THREE.Group();
  const M = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 });
  const wood = M('#8a5a32'), dark = M('#5e3b1f'), orange = M('#e8742a'), metal = M('#2b2f33');
  const box = (w, h, d, x, y, z, m, ry = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.rotation.y = ry; b.castShadow = true; g.add(b); };
  box(1.5, 0.12, 3.6, 0, 0, -0.2, dark);                                                   // bottom
  box(0.1, 0.5, 3.6, -0.78, 0.25, -0.2, wood); box(0.1, 0.5, 3.6, 0.78, 0.25, -0.2, wood);    // sides
  box(1.66, 0.5, 0.1, 0, 0.25, -2.0, wood);                                                 // transom
  box(0.1, 0.5, 1.3, -0.45, 0.25, 2.05, wood, -0.55); box(0.1, 0.5, 1.3, 0.45, 0.25, 2.05, wood, 0.55);   // bow
  box(1.0, 0.12, 0.9, 0, 0.06, 2.0, dark);
  box(0.14, 0.08, 3.6, -0.78, 0.52, -0.2, orange); box(0.14, 0.08, 3.6, 0.78, 0.52, -0.2, orange);           // gunwales
  for (const z of [-1.5, -0.25, 0.95]) box(1.5, 0.08, 0.36, 0, 0.3, z, wood);                // benches
  box(0.32, 0.45, 0.4, 0, 0.62, -2.2, metal); box(0.1, 0.75, 0.1, 0, 0.1, -2.25, metal); box(0.06, 0.06, 0.6, 0, 0.72, -1.85, metal);   // outboard
  return g;
}
const dockLp = s => new THREE.Vector3(0, s.deckTop - 0.4, -s.hl - 1.3);
export function raftWorld(r, x, y, z, out = new THREE.Vector3()) { return out.set(x, y, z).applyAxisAngle(Y, r.yaw).add(v2.set(r.x, r.y, r.z)); }

function makeRaft(id, ship) {
  const r = { id, ship, state: 'docked', x: 0, z: 0, y: 0, yaw: 0, speed: 0, hp: RAFT.hp, riders: [null, null, null, null], mesh: raftMesh(), netT: 0, bumpT: 0, inp: null };
  if (ship) { ship.group.add(r.mesh); r.mesh.position.copy(dockLp(ship)); ship.boat = r; }
  else G.scene.add(r.mesh);
  G.rafts.push(r);
  return r;
}
function sendRaft(r) {
  if (isGuest()) return;
  G.netFx?.({ k: 'raft', id: r.id, s: r.state, p: [Math.round(r.x * 100) / 100, Math.round(r.z * 100) / 100, Math.round(r.yaw * 1000) / 1000], hp: Math.round(r.hp), r: r.riders });
}
export function launchRaft(r) {
  if (r.state !== 'docked' || !r.ship) return;
  const s = r.ship, p = s.toWorld(v1.copy(dockLp(s)));
  r.mesh.parent?.remove(r.mesh); G.scene.add(r.mesh);
  r.state = 'float'; r.x = p.x; r.z = p.z; r.y = waveHeight(p.x, p.z); r.yaw = s.yaw; r.speed = 0;
  r.nx = r.x; r.nz = r.z; r.nyaw = r.yaw;
  sfx.splash?.(p, 1);
  sendRaft(r);
}
function sinkRaft(r) {
  if (r.state === 'sunk') return;
  r.state = 'sunk'; r.sinkT = 0; r.riders = [null, null, null, null];
  if (G.me?.raft === r) leaveRaft(G.me, true);
  G.toast?.('🛟 A lifeboat was smashed to pieces!', 'warn');
  sendRaft(r);
}
function removeRaft(r) { r.mesh.parent?.remove(r.mesh); G.rafts = G.rafts.filter(x => x !== r); }
// host: damage; guests ask the host
export function raftHurt(r, n) {
  if (r.state !== 'float') return;
  if (isGuest()) { act('raftHit', r.id, Math.round(n)); return; }
  r.hp -= n; sfx.wood?.(v1.set(r.x, r.y, r.z));
  if (r.hp <= 0) sinkRaft(r); else sendRaft(r);
}
// launchedOnly: a campaign stop ends; the boats left on the water go, the dock hangs a new one on the stern
export function clearLifeboats(launchedOnly = false) {
  for (const r of [...G.rafts]) {
    if (launchedOnly && r.state === 'docked') continue;
    if (G.me?.raft === r) leaveRaft(G.me, true);
    removeRaft(r);
    if (launchedOnly) G.netFx?.({ k: 'raft', id: r.id, s: 'gone' });
  }
  for (const s of G.ships) if (s.boat && (!launchedOnly || s.boat.state !== 'docked')) s.boat = null;
  if (!launchedOnly) G.rafts = [];
}

export function updateLifeboats(dt) {
  for (const s of G.ships) if (s.lifeboat >= 1 && !s.boat && !s.sinking && !s.sunk && !s.gone) makeRaft(s.id, s);
  for (const r of [...G.rafts]) {
    if (r.state === 'docked') {
      if (!r.ship || r.ship.gone) removeRaft(r);
      else if (!isGuest() && (r.ship.sinking || r.ship.sunk)) launchRaft(r);
      continue;
    }
    if (r.state === 'sunk') {
      r.sinkT += dt; r.mesh.position.y -= dt * 0.7; r.mesh.rotation.z += dt * 0.25;
      if (r.sinkT > 4) removeRaft(r);
      continue;
    }
    if (isGuest()) {
      const k = 1 - Math.exp(-dt * 8);
      r.x += (r.nx - r.x) * k; r.z += (r.nz - r.z) * k;
      r.yaw += Math.atan2(Math.sin(r.nyaw - r.yaw), Math.cos(r.nyaw - r.yaw)) * k;
    } else hostStep(r, dt);
    r.y = damp(r.y, waveHeight(r.x, r.z) - 0.05, 6, dt);
    r.mesh.position.set(r.x, r.y, r.z);
    r.mesh.rotation.set(Math.sin(G.t * 1.3 + r.id) * 0.05, r.yaw, Math.sin(G.t * 1.7 + r.id) * 0.07, 'YXZ');
  }
}
function hostStep(r, dt) {
  r.riders = r.riders.map(id => id && G.players.some(p => p.id === id && p.alive) ? id : null);
  const inp = r.riders[0] && r.inp && G.t - r.inp.t < 1.5 ? r.inp : null;
  const thr = inp ? clamp(inp.thr, -1, 1) : 0, rud = inp ? clamp(inp.rud, -1, 1) : 0;
  const want = thr > 0 ? RAFT.top * thr : RAFT.back * thr;
  r.speed += clamp(want - r.speed, -RAFT.acc * dt, RAFT.acc * dt);
  r.yaw += rud * RAFT.turn * dt * clamp(Math.abs(r.speed) / 3, 0.3, 1) * (r.speed < -0.2 ? -1 : 1);
  const fx = Math.sin(r.yaw), fz = Math.cos(r.yaw);
  r.x += fx * r.speed * dt; r.z += fz * r.speed * dt;
  if (groundHeight(r.x, r.z) > -0.4) { r.x -= fx * r.speed * dt * 1.5; r.z -= fz * r.speed * dt * 1.5; r.speed *= -0.3; }
  // ships: only once people are aboard (a ram hurts the boat, never the ship)
  r.bumpT -= dt;
  if (r.riders.some(Boolean)) for (const s of G.ships) {
    if (s.sunk || s.gone) continue;
    const lp = s.toLocal(v1.set(r.x, 0.3, r.z));
    if (!s.inBox(lp, 1.6)) continue;
    const hw = s.halfAt(clamp(lp.y / s.deckTop, 0, 1), clamp(lp.z / s.hl, -1, 1)) + 1.1;
    if (Math.abs(lp.x) >= hw) continue;
    lp.x = Math.sign(lp.x || 1) * hw;
    const w = s.toWorld(lp); r.x = w.x; r.z = w.z;
    const sv = s.velocity(v2), rel = Math.hypot(sv.x - fx * r.speed, sv.z - fz * r.speed);
    if (rel > 2.5 && r.bumpT <= 0) { r.bumpT = 0.6; raftHurt(r, rel * 4); }
    r.speed *= 0.5;
  }
  r.netT -= dt;
  if (r.netT <= 0) { r.netT = 0.12; sendRaft(r); }
}

// guests: the host's word on a boat
export function applyRaftNet(m) {
  let r = G.rafts.find(x => x.id === m.id);
  if (m.s === 'gone') { if (r) { if (G.me?.raft === r) leaveRaft(G.me, true); removeRaft(r); if (r.ship?.boat === r) r.ship.boat = null; } return; }
  if (!r) { const s = G.ships.find(x => x.id === m.id); r = makeRaft(m.id, s?.lifeboat ? s : null); if (!r.ship) { r.state = 'float'; [r.x, r.z, r.yaw] = m.p; } }
  if (m.s === 'float' && r.state === 'docked') launchRaft(r);
  if (m.p) { [r.nx, r.nz, r.nyaw] = m.p; }
  r.hp = m.hp; if (m.r) r.riders = m.r;
  if (m.s === 'sunk' && r.state !== 'sunk') sinkRaft(r);
}
// host: a seat for this player (-1 = full / not afloat)
export function boardRaft(p, r) {
  if (r.state !== 'float') return -1;
  let i = r.riders.indexOf(p.id);
  if (i < 0) i = r.riders.indexOf(null);
  if (i < 0) return -1;
  r.riders[i] = p.id; sendRaft(r);
  return i;
}
export function unboardRaft(pid, r) { const i = r.riders.indexOf(pid); if (i >= 0) { r.riders[i] = null; sendRaft(r); } }

export async function enterRaft(p, r) {
  const seat = isGuest() ? await act('raftBoard', r.id) : boardRaft(p, r);
  if (seat == null || seat < 0) return G.toast?.('The lifeboat is full.');
  p.leaveStation();
  if (p.holding) p.drop();
  p.detach?.();
  p.mode = 'raft'; p.raft = r; p.raftSeat = seat; p.raftYaw0 = r.yaw; p.yaw = r.yaw + Math.PI; p.pitch = -0.1;
  G.toast?.(seat === 0 ? `Lifeboat: ${kn('forward')}/${kn('back')} motor · ${kn('left')}/${kn('right')} steer · ${kn('use')} jump out` : `Lifeboat: you can shoot from here · ${kn('use')} jump out`);
}
export function leaveRaft(p, thrown = false) {
  if (p.mode !== 'raft') return;
  const r = p.raft;
  p.mode = 'walk'; p.raft = null;
  if (!r) return;
  if (isGuest()) act('raftLeave', r.id); else unboardRaft(p.id, r);
  p.frame = null; p.vel.set(0, 0, 0);
  p.pos.set(r.x + Math.cos(r.yaw) * 1.6, r.y + 0.2, r.z - Math.sin(r.yaw) * 1.6);
  void thrown;
}
// the local player in a boat, every frame
export function rideRaft(p, dt) {
  const r = p.raft;
  if (!r || r.state !== 'float' || (!isGuest() && !r.riders.includes(p.id))) return leaveRaft(p, true);
  if (hit('use')) return leaveRaft(p);
  p.yaw += r.yaw - p.raftYaw0; p.raftYaw0 = r.yaw;          // you turn with the boat
  const [sx, sz] = SEATS[p.raftSeat] || SEATS[0];
  raftWorld(r, sx, 0.35, sz, v1);
  p.frame = null; p.pos.set(v1.x, v1.y - 0.75, v1.z); p.vel.set(0, 0, 0);
  p.swimming = false; p.underwater = false;
  if (p.raftSeat === 0) {
    const thr = (down('forward') ? 1 : 0) - (down('back') ? 1 : 0), rud = (down('left') ? 1 : 0) - (down('right') ? 1 : 0);
    if (!isGuest()) r.inp = { thr, rud, t: G.t };
    else {
      r.sendT = (r.sendT || 0) - dt;
      if (r.sendT <= 0 || thr !== r.lastThr || rud !== r.lastRud) { r.sendT = 0.15; r.lastThr = thr; r.lastRud = rud; act('raftDrive', r.id, thr, rud); }
    }
  }
  p.prompt = `🛟 Lifeboat ${Math.max(0, Math.round(r.hp))}/${RAFT.hp} · ${p.raftSeat === 0 ? `${kn('forward')}/${kn('back')} motor · ${kn('left')}/${kn('right')} steer` : 'shoot from here'} · [${kn('use')}] jump out`;
}
// what the player can do with boats nearby
export function raftInteract(p) {
  const out = [];
  for (const r of G.rafts) {
    if (r.state === 'docked' && r.ship && p.frame === r.ship) {
      const s = r.ship;
      out.push({ kind: 'raft', p: s.toWorld(new THREE.Vector3(0, s.deckTop + 0.9, -s.hl + 1)), label: '🛟 Lower the lifeboat', use: () => isGuest() ? act('raftLaunch', r.id) : launchRaft(r) });
    } else if (r.state === 'float' && p.mode !== 'raft') {
      const n = r.riders.filter(Boolean).length;
      if (n < 4) out.push({ kind: 'raft', p: new THREE.Vector3(r.x, r.y + 0.6, r.z), label: `🛟 Board the lifeboat (${n}/4 aboard)`, use: () => enterRaft(p, r) });
    }
  }
  return out;
}
