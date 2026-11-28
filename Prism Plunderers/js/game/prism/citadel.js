// Citadel (the update after part 12; DESIGN 10.8, the concept sheets Citadel.png and Citadel Additional.png): a Prism
// tower about 30 m tall that flies in as a mid-raid event (everyone hears the alarm), lands (a red circle on the
// ground first, then the shockwave) and stays until destroyed. 15,000 health under very heavy armour.
//   Weak spots, in this order: the three core panels (front and sides); the two fabrication bays (shielded until the
//   panels are gone); the top core (under armoured petals until the bays are gone). Every weak spot that breaks sends
//   out an EMP (shields offline for 5 s). Destroying the top core starts the destruction phase: explosions all over
//   it for 6 s, then the blast, and its stump is a wreck holding the Citadel's cache (the mythic Citadel Reactor).
//   The fabrication bays build a robot every 20 s each (in turn a Fly, a Scatter, a Fink; at most 10 of its own at a
//   time); a destroyed bay stops building. Homing missiles: a volley of 4 every 12 s (shoot them down, or roll as
//   they reach you). The lightning cannon on the spire: 250 after a 2 s charge (the tip glows), every 15 s. Three
//   defence turrets fire bursts at anyone within 24 m. Below 25 % health it is enraged: missiles twice as often,
//   faster building, its glow turns hot pink.
//   modes: arrive (coming down) -> fight -> collapse (the destruction phase) -> a wreck
import * as THREE from 'three';
import { PRISM } from './defs.js';
import { toWorld, canSee, center } from './robot.js';
import { yawOf } from '../move-math.js';
import { G } from '../../core/physics.js';

const D = PRISM.citadel;
export const PANELS = ['coreF', 'coreL', 'coreR'], BAYS = ['bayL', 'bayR'], TURRETS = ['turretL', 'turretR', 'turretB'];
const WEAK = [...PANELS, ...BAYS, 'topCore'];
const AT = Object.fromEntries(D.parts.map(p => [p.name, p.at]));
// where things come out, in its own frame (+z its front, +x its left)
const BAY_MOUTH = { bayL: [8.3, -8.3], bayR: [-8.3, -8.3] };
const PODS = [0, 1, 2, 3, 4, 5].map(i => { const a = i / 6 * Math.PI * 2 + Math.PI / 6; return [Math.sin(a) * 4.9, 15.2, Math.cos(a) * 4.9]; });
const SPIRE = [0, 31.6, 0];
const MUZZLE = { turretL: [5.5, 6.6, 5.5], turretR: [-5.5, 6.6, 5.5], turretB: [0, 6.6, -7.7] };
const lerp = (a, b, t) => a + (b - a) * t;
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export const citadel = {
  init(r, ctx) {
    r.mode = 'fight'; r.hostile = true; r.aware = 1;                // (it knows you are there; citadelIn sets 'arrive')
    r.landAt = { x: r.pos.x, y: r.pos.y, z: r.pos.z };
    r.zapT = 8; r.zapCharge = -1; r.missileT = 6; r.volley = 0; r.volleyT = 0; r.pod = 0;
    r.bayT = { bayL: 6, bayR: 16 }; r.bayN = { bayL: 0, bayR: 1 };
    r.tur = {};
    for (const t of TURRETS) r.tur[t] = { t: 0.5 + ctx.rnd(), shots: 0 };
    r.enraged = false; r.seen = {}; r.boomT = 0; r.seeT = 0; r.warned = false; r.started = false; r.collapseHp = 0;
  },
  step(r, ctx, dt) {
    r.vel.x = r.vel.y = r.vel.z = 0;
    if (r.mode === 'arrive') arrive(r, ctx, dt);
    else if (r.mode === 'collapse') collapse(r, ctx, dt);
    else fight(r, ctx, dt);
    r.phys?.body.setNextKinematicTranslation(center(r));
  },
  animate(view, r, dt, alpha, dir) {
    view.root.position.set(lerp(r.prev.x, r.pos.x, alpha), lerp(r.prev.y, r.pos.y, alpha), lerp(r.prev.z, r.pos.z, alpha));
    view.root.rotation.y = r.yaw + Math.PI;
    const t = dir.time;
    // the flight in: the thrusters burn; on the ground they go out
    const fly = r.mode === 'arrive';
    for (const f of view.flames) { if (f.mesh.visible !== fly) f.mesh.visible = fly; if (fly) f.mesh.scale.y = 0.8 + Math.random() * 0.4; }
    if (view.halo && view.halo.visible !== fly) view.halo.visible = fly;
    // the weak spots
    for (const n of PANELS) { const on = !r.broken[n]; if (view.panels[n].visible !== on) view.panels[n].visible = on; }
    const open = PANELS.every(n => r.broken[n]);
    for (const b of BAYS) {
      const v = view.bays[b], sh = !open && !r.broken[b];
      if (v.shield.visible !== sh) v.shield.visible = sh;
      if (sh) v.shield.material.opacity = 0.35 + Math.sin(t * 4 + (b === 'bayL' ? 0 : 1.5)) * 0.12;
      v.glow.emissiveIntensity = r.broken[b] || r.dead ? 0 : open ? 2.4 + Math.sin(t * 7) * 0.9 : 1.1;
    }
    // the petals over the top core open once both bays are gone
    const want = BAYS.every(b => r.broken[b]) ? 1 : 0;
    view.petalK = (view.petalK || 0) + (want - (view.petalK || 0)) * Math.min(1, dt * 1.2);
    for (const h of view.petals) h.rotation.x = -0.5 + view.petalK * 1.45;
    const coreOn = !r.broken.topCore;
    if (view.topCore.visible !== coreOn) view.topCore.visible = coreOn;
    view.topMat.emissiveIntensity = want ? 3 + Math.sin(t * 9) * 1.2 : 1.4;
    // the turrets turn to whoever the tower is after (the one in reach, when someone is)
    const tg = dir.targetOf(r);
    for (const n of TURRETS) {
      const g = view.turrets[n], on = !r.broken[n];
      if (g.visible !== on) g.visible = on;
      if (!on) continue;
      const m = toWorld(r, ...MUZZLE[n]);
      const aimed = tg && !tg.dead && flat(tg.pos, m) < D.turretRange + 10;
      const goal = aimed ? yawOf(tg.pos.x - m.x, tg.pos.z - m.z) - r.yaw : g.userData.base;
      let d = goal - g.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d));
      g.rotation.y += d * Math.min(1, dt * 6);
    }
    // the spire glows while the lightning charges
    const k = r.zapCharge >= 0 ? Math.min(1, r.zapCharge / D.zapCharge) : 0;
    view.zapGlow.emissiveIntensity = r.dead ? 0 : k > 0 ? 2 + 8 * k + Math.sin(t * 50) * 1.2 : 1.2;
    if (k > 0 && Math.random() < 0.4) { view.zapTip.getWorldPosition(_m); dir.fx.sparks(_m, 0xd9b8ff, 2, 4); }
    // the seams pulse; enraged, hot pink and faster
    view.coreMat.emissive.setHex(r.enraged ? 0xff3d8a : 0x9a5cff);
    view.coreMat.emissiveIntensity = r.dead ? 0 : 1.5 + Math.sin(t * (r.enraged ? 7 : 2.4)) * 0.5;
    // the destruction phase: it shakes harder and harder, the top tips over and sinks
    if (r.mode === 'collapse') {
      const c = Math.min(1, r.st / D.collapse), s = 0.05 + 0.3 * c;
      view.body.position.set((Math.random() - 0.5) * s, 0, (Math.random() - 0.5) * s);
      view.upper.rotation.z = c * c * 0.3; view.upper.position.y = -c * c * 2.5;
    }
  },
};

// ---------- coming down ----------
function arrive(r, ctx, dt) {
  const L = r.landAt, dir = ctx.director;
  if (!r.started) { r.started = true; dir.sound('alarm', L); dir.sound('citadel', L); }
  const k = Math.min(1, r.st / D.arriveTime);
  r.pos.x = L.x; r.pos.z = L.z;
  r.pos.y = L.y + D.arriveFrom * Math.pow(1 - k, 1.8);              // fast high up, settling at the end
  if (!r.warned && D.arriveTime - r.st <= D.landWarn) { r.warned = true; dir.warn(L, D.shockRadius, D.landWarn); }
  if (k < 1) return;
  // touchdown: the shockwave
  r.pos.y = L.y; r.mode = 'fight'; r.st = 0;
  const c = { x: L.x, y: L.y + 0.6, z: L.z };
  dir.blast(c, D.shockRadius, D.shockDamage, D.shockInner, 'blast', 'the Citadel landing', { x: L.x, y: L.y, z: L.z });
  dir.boom({ x: L.x, y: L.y + 1.5, z: L.z }, 4.5, 0xd9b8ff);
  dir.sound('quake', L);
  dir.fx.ring({ x: L.x, y: L.y + 0.2, z: L.z }, D.shockRadius, 0xd9b8ff, 0.8);
}

// ---------- the fight ----------
function fight(r, ctx, dt) {
  const dir = ctx.director, p = ctx.player;
  // a weak spot that broke: an EMP from there
  for (const n of WEAK) if (r.broken[n] && !r.seen[n]) {
    r.seen[n] = true;
    const at = toWorld(r, ...AT[n]);
    dir.emp({ x: at.x, y: r.pos.y + 0.5, z: at.z }, D.empRadius, D.empTime, r);    // (the pulse spreads over the ground below it)
    dir.boom(at, 2.4, 0xd9b8ff);
  }
  if (r.broken.topCore) { r.mode = 'collapse'; r.st = 0; r.zapCharge = -1; r.volley = 0; r.collapseHp = r.hp; dir.sound('citadel', r.pos); return; }
  if (!r.enraged && r.hp < r.maxHp * D.enrage) { r.enraged = true; dir.sound('alarm', r.pos); }
  // who it can see from its top (4 times a second)
  r.seeT -= dt;
  if (r.seeT <= 0) {
    r.seeT = 0.25;
    r.sees = !!p && canSee(r, p, ctx.phys);
    if (r.sees) { r.lastSeen = { x: p.pos.x, y: p.pos.y, z: p.pos.z }; r.unseen = 0; if (p.id !== undefined) r.target = p.id; }
  }
  // the fabrication bays
  let mine = 0;
  for (const o of ctx.robots) if (o.group === 'cit' + r.id && !o.dead) mine++;
  for (const b of BAYS) {
    if (r.broken[b]) continue;
    r.bayT[b] -= dt;
    if (r.bayT[b] > 0) continue;
    r.bayT[b] = r.enraged ? D.buildEnraged : D.buildEvery;
    if (mine >= D.buildMax || !p) continue;
    const type = D.build[r.bayN[b]++ % D.build.length], m = BAY_MOUTH[b];
    const at = toWorld(r, m[0], PRISM[type].flyer ? 3 : 0.1, m[1]);
    dir.spawn(type, at, { yaw: yawOf(at.x - r.pos.x, at.z - r.pos.z), hostile: true, target: p.pos, group: 'cit' + r.id });
    dir.fx.flash(at, 0xc49bff, 2.2, 0.25);
    dir.sound('fab', at);
    mine++;
  }
  // missiles: a volley of 4, one every 0.3 s, at whoever it is after
  if (r.volley > 0) {
    r.volleyT -= dt;
    if (r.volleyT <= 0) {
      if (p && !p.dead) { const q = PODS[r.pod++ % PODS.length]; dir.fireMissile(toWorld(r, q[0], q[1], q[2]), p, r); }
      r.volley--; r.volleyT = D.missileGap;
    }
  } else {
    r.missileT -= dt;
    if (r.missileT <= 0) {
      r.missileT = r.enraged ? D.missileEnraged : D.missileEvery;
      if (p && !p.dead && flat(p.pos, r.pos) < D.missileRange) { r.volley = D.missiles; r.volleyT = 0; }
    }
  }
  // the lightning cannon on the spire: charge (the tip glows), then strike (cover takes it)
  if (r.zapCharge >= 0) {
    r.zapCharge += dt;
    if (r.zapCharge >= D.zapCharge) {
      if (p && !p.dead) dir.lightning(toWorld(r, ...SPIRE), p, D.zapDamage, 'Citadel lightning');
      r.zapCharge = -1; r.zapT = D.zapCooldown;
    }
  } else {
    r.zapT -= dt;
    if (r.zapT <= 0 && r.sees && p && !p.dead && flat(p.pos, r.pos) < D.zapRange) { r.zapCharge = 0; dir.sound('zapcharge', toWorld(r, ...SPIRE)); }
  }
  // the defence turrets: bursts at the nearest raider in reach that each can see
  const T = dir.targets || (dir.player ? [dir.player] : []);
  for (const n of TURRETS) {
    if (r.broken[n]) continue;
    const s = r.tur[n];
    s.t -= dt;
    if (s.t > 0) continue;
    const mz = toWorld(r, ...MUZZLE[n]);
    let q = null, qd = D.turretRange;
    for (const c of T) {
      if (!c || c.dead || c.out || (c.downed && !c.crawling)) continue;
      const d = flat(c.pos, mz);
      if (d >= qd) continue;
      const tx = c.pos.x - mz.x, ty = c.pos.y + (c.height || 1.8) * 0.55 - mz.y, tz = c.pos.z - mz.z, tl = Math.hypot(tx, ty, tz) || 1;
      if (ctx.phys.ray(mz, { x: tx / tl, y: ty / tl, z: tz / tl }, Math.max(0.01, tl - 0.4), G.WORLD)) continue;
      qd = d; q = c;
    }
    if (!q) { s.t = 0.3; s.shots = 0; continue; }
    if (s.shots >= D.turretBurst) { s.shots = 0; s.t = D.turretRest; continue; }
    const sp = D.turretSpread, tx = q.pos.x - mz.x, ty = q.pos.y + (q.height || 1.8) * 0.55 - mz.y, tz = q.pos.z - mz.z, tl = Math.hypot(tx, ty, tz) || 1;
    const dx = tx / tl + (ctx.rnd() - 0.5) * 2 * sp, dy = ty / tl + (ctx.rnd() - 0.5) * 2 * sp, dz = tz / tl + (ctx.rnd() - 0.5) * 2 * sp, dl = Math.hypot(dx, dy, dz);
    dir.fireBullet(mz, { x: dx / dl, y: dy / dl, z: dz / dl }, D.turretRange + 8, D.turretDamage, r);
    s.shots++; s.t = D.turretGap;
  }
}

// ---------- the destruction phase ----------
function collapse(r, ctx, dt) {
  const dir = ctx.director;
  r.zapCharge = -1;
  r.boomT -= dt;
  if (r.boomT <= 0) {                                                   // explosions all over it, faster and faster
    r.boomT = Math.max(0.14, 0.55 - r.st * 0.07);
    const h = 2 + ctx.rnd() * 26, a = ctx.rnd() * Math.PI * 2, rad = Math.max(1.6, 8 - h * 0.24);
    dir.boom(toWorld(r, Math.sin(a) * rad, h, Math.cos(a) * rad), 1.3 + ctx.rnd() * 1.5, 0xd9b8ff);
  }
  r.hp = Math.max(1, r.collapseHp * (1 - r.st / D.collapse));
  if (r.st < D.collapse) return;
  const c = { x: r.pos.x, y: r.pos.y + 3, z: r.pos.z };
  dir.blast(c, D.finalRadius, D.finalDamage, D.finalInner, 'blast', 'the Citadel coming down', c);
  r.hp = 0;
  dir.kill(r, r.lastSrc || null, 'crash');
}

// a few words for the health bar: where it stands with its weak spots
export function citadelStatus(r) {
  if (r.mode === 'arrive') return 'coming down';
  if (r.mode === 'collapse') return 'coming apart: get clear';
  const panels = PANELS.filter(n => !r.broken[n]).length, bays = BAYS.filter(n => !r.broken[n]).length;
  const s = panels ? `shoot the core panels (${panels} left)` : bays ? `the fabrication bays are open (${bays} left)` : 'the top core is open';
  return r.enraged ? s + ' · enraged' : s;
}

// Where it can come down near `around` (the squad): open, level ground at street height, nothing standing in a
// circle 16 m across up to 14 m high, inside the city (|x|, |z| < 340) and at least `keep` metres from each of the
// `avoid` points (the drop zones and extraction pads). Tries up to `tries` random spots 60-140 m away. Returns
// { x, y, z } or null.
export function findLanding(phys, around, rnd, { avoid = [], keep = 90, tries = 240, near = 60, far = 140, ground } = {}) {
  const gy = ground || ((x, z) => { const h = phys.ray({ x, y: 60, z }, { x: 0, y: -1, z: 0 }, 80, G.WORLD); return h ? 60 - h.t : -99; });
  const ring = [[0, 0]];
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; ring.push([Math.sin(a) * 4, Math.cos(a) * 4], [Math.sin(a + 0.39) * 7.6, Math.cos(a + 0.39) * 7.6]); }
  for (let n = 0; n < tries; n++) {
    const a = rnd() * Math.PI * 2, d = near + rnd() * (far - near);
    const x = around.x + Math.sin(a) * d, z = around.z + Math.cos(a) * d;
    if (Math.abs(x) > 340 || Math.abs(z) > 340) continue;
    if (avoid.some(q => Math.hypot(q.x - x, q.z - z) < keep)) continue;
    const y0 = gy(x, z);
    if (y0 < -0.5 || y0 > 0.8) continue;                                 // (street height: not a roof, not the crater)
    let ok = true;
    for (const [ox, oz] of ring) {
      const y = gy(x + ox, z + oz);
      if (Math.abs(y - y0) > 0.6 || !phys.free({ x: x + ox, y: y0 + 7.1, z: z + oz }, 5.6, 1.2)) { ok = false; break; }
    }
    if (ok) return { x, y: y0, z };
  }
  return null;
}

const _m = new THREE.Vector3();
