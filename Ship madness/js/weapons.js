// Guns (with arms, animations and attachments), hitscan, cannonballs, grenades, C4, airstrikes and the nuke.
import * as THREE from 'three';
import { G, P, rand, clamp, damp, isGuest, isHost, nextId } from './state.js';
import { waveHeight } from './ocean.js';
import { groundHeight } from './islands.js';
import { FX } from './fx.js';
import { nukeZone, updateZone, nukeBlast, updateNukeFx, clearNukeFx } from './nuke.js';
import { sfx } from './sfx.js';
import { IN } from './input.js';
import { hit } from './keys.js';
import { CANNONS, cannonOf, TWIN } from './cannons.js';
import { buildGun, VM, vmMat, makeArm, setArm, poseRig, SHOULDER_R, SHOULDER_L } from './viewmodels.js';

// att = attachment slots the gun accepts
export const WEAPONS = {
  pistol: { name: 'Pistol', slot: 'secondary', dmg: 26, rate: 0.17, mag: 12, reserve: 84, spread: 0.012, vox: 1, range: 120, reload: 1.2, kick: 0.03, att: ['optic', 'muzzle', 'mag'] },
  revolver: { name: 'Revolver', slot: 'secondary', dmg: 58, rate: 0.42, mag: 6, reserve: 36, spread: 0.007, vox: 2, range: 150, reload: 2.2, kick: 0.075, att: ['optic'] },
  smg: { name: 'SMG', slot: 'primary', dmg: 15, rate: 0.065, mag: 32, reserve: 224, spread: 0.03, auto: true, vox: 1, range: 80, reload: 1.8, kick: 0.013, att: ['optic', 'muzzle', 'mag', 'grip'] },
  ak: { name: 'AK', slot: 'primary', dmg: 24, rate: 0.1, mag: 30, reserve: 180, spread: 0.018, auto: true, vox: 1, range: 170, reload: 2.3, kick: 0.022, att: ['optic', 'muzzle', 'mag', 'grip'] },
  lmg: { name: 'LMG', slot: 'primary', dmg: 22, rate: 0.08, mag: 75, reserve: 225, spread: 0.028, auto: true, vox: 1, range: 160, reload: 4, kick: 0.02, slow: 0.85, att: ['optic', 'grip'] },
  shotgun: { name: 'Shotgun', slot: 'primary', dmg: 12, pellets: 9, rate: 0.85, mag: 6, reserve: 42, spread: 0.075, vox: 1, range: 40, reload: 0.45, shells: true, kick: 0.08, att: ['muzzle', 'grip'] },
  sniper: { name: 'Sniper', slot: 'primary', dmg: 115, rate: 1.3, mag: 5, reserve: 35, spread: 0.0012, scope: 7, vox: 3, range: 450, reload: 2.8, kick: 0.1, att: ['muzzle', 'mag'] },
  grenade: { name: 'Grenades', slot: 'gadget', count: 3 },
  c4: { name: 'C4', slot: 'gadget', count: 3 },
  flare: { name: 'Airstrike flare', slot: 'special' },
  nuke: { name: 'Nuke remote', slot: 'special' },
  // tools: always with you
  bucket: { name: 'Bucket', slot: 'bucket', tool: true },
  hammer: { name: 'Hammer', slot: 'hammer', tool: true },
  wrench: { name: 'Wrench', slot: 'wrench', tool: true },
};
export const TOOLS = ['bucket', 'hammer', 'wrench'];
export const PRIMARIES = ['smg', 'ak', 'lmg', 'shotgun', 'sniper'];
export const SECONDARIES = ['pistol', 'revolver'];
export const GADGETS = ['grenade', 'c4'];
export const ATTACH = {
  reddot: { name: 'Red dot sight', slot: 'optic', zoom: 1.3, desc: 'Cleaner aim, a little zoom.' },
  scope4: { name: '4× scope', slot: 'optic', zoom: 4, scope: true, desc: 'Long range zoom.' },
  suppressor: { name: 'Suppressor', slot: 'muzzle', desc: 'Much quieter, smaller flash.' },
  comp: { name: 'Compensator', slot: 'muzzle', kick: 0.6, desc: '40 % less recoil.' },
  extmag: { name: 'Extended mag', slot: 'mag', desc: '+50 % ammo per mag, slower reload.' },
  grip: { name: 'Vertical grip', slot: 'grip', desc: 'Tighter spread, less recoil.' },
};
export const attachFits = (wid, aid) => WEAPONS[wid]?.att?.includes(ATTACH[aid].slot) && !(aid === 'scope4' && !['ak', 'smg', 'lmg'].includes(wid));

const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), tmp3 = new THREE.Vector3();

// ---------- hitscan ----------
// targets (players, bots, sharks): hitTest(origin, dir, max) -> {dist, head} | null, hurt(amount, by, kind), center(out)
export function targets() { return [...G.players, ...G.bots, ...G.sharks, ...(G.rafts || []).map(r => r.tgt)].filter(t => t && t.alive !== false); }

export function insideAnyHull(p) {
  for (const s of G.ships) { if (s.sunk) continue; const lp = s.toLocal(tmp2.copy(p)); if (s.insideHull(lp)) return s; }
  return null;
}
export function waterHit(origin, dir, max) {
  if (dir.y >= -1e-4) return null;
  if (origin.y < waveHeight(origin.x, origin.z)) return null;
  let t = (0 - origin.y) / dir.y;
  for (let i = 0; i < 3; i++) { const p = tmp.copy(origin).addScaledVector(dir, t); t = (waveHeight(p.x, p.z) - origin.y) / dir.y; }
  if (t < 0 || t > max) return null;
  const point = origin.clone().addScaledVector(dir, t);
  if (insideAnyHull(point)) return null;
  return { kind: 'water', dist: t, point };
}
export function hitscan(origin, dir, max, ignore = null) {
  let best = null;
  for (const s of G.ships) {
    if (s.gone) continue;
    if (Math.hypot(s.x - origin.x, s.z - origin.z) > max + s.hl + 5) continue;
    const h = s.raycast(origin, dir, best ? best.dist : max);
    if (h && (!best || h.dist < best.dist)) best = { kind: 'ship', ...h };
  }
  for (const t of targets()) {
    if (t === ignore) continue;
    const d = t.hitTest(origin, dir, best ? best.dist : max);
    if (d != null && (!best || d.dist < best.dist)) best = { kind: 'target', target: t, dist: d.dist, head: d.head, point: origin.clone().addScaledVector(dir, d.dist) };
  }
  const w = waterHit(origin, dir, best ? best.dist : max);
  if (w) best = w;
  const lim = best ? best.dist : max;
  for (let t = 1; t < lim; t += 2) {
    const p = tmp.copy(origin).addScaledVector(dir, t);
    if (groundHeight(p.x, p.z, p.y) > p.y) { best = { kind: 'ground', dist: t, point: p.clone() }; break; }
  }
  return best;
}
export function bulletImpact(hit, dmg, vox, by) {
  if (!hit) return 0;
  if (hit.kind === 'ship') {
    if (isGuest()) G.netHit('cell', hit.ship.id, hit.n, vox); else hit.ship.damageCell(hit.n, vox, by);
    const col = new THREE.Color(); hit.ship.mesh.getColorAt(hit.ship.inst[hit.n], col);
    const nm = hit.normal;
    FX.chips(hit.point.x, hit.point.y, hit.point.z, col, nm?.x ?? 0, nm?.y ?? 1, nm?.z ?? 0, hit.ship.gibKind(hit.n));
    FX.dust(hit.point.x, hit.point.y, hit.point.z, col);
    sfx.wood(hit.point);
  } else if (hit.kind === 'target') {
    const t = hit.target, amount = dmg * (hit.head ? 2 : 1);
    if (t.isPlayer && by?.isPlayer && !G.ff) return 0;       // no friendly fire
    if (isGuest() && !t.isRemote && !t.isRaft) G.netHit(t.isShark ? 'shark' : 'bot', t.id, amount, 'bullet');
    else t.hurt(amount, by, 'bullet');        // a lifeboat: raftHurt asks the host on guests
    if (t.isRaft) return 1;                     // raftHurt makes the chips and the sound
    if (!t.isShark) FX.blood(hit.point.x, hit.point.y, hit.point.z);
    return hit.head ? 2 : 1;
  } else if (hit.kind === 'water') FX.splash(hit.point.x, hit.point.y, hit.point.z, 0.2);
  else FX.dust(hit.point.x, hit.point.y, hit.point.z, new THREE.Color('#9a8a6a'));
  return 0;
}

// ---------- explosions ----------
// on guests (or with visualOnly) an explosion is only fire and smoke: the host does the damage
// reach = how far it hurts people (default 2.6 × r; flak reaches much further than it breaks blocks)
export function explode(pos, { r = 2, power = 6, dmg = 100, owner = null, sound = true, fire = 0.3, fromProj = false, visualOnly = false, surf, reach } = {}) {
  if (!visualOnly && !isGuest()) {
    for (const s of G.ships) if (!s.gone && Math.hypot(s.x - pos.x, s.z - pos.z) < s.hl + r + 2) s.damageSphere(pos, r, power, owner, pos.y > waveHeight(pos.x, pos.z) + 0.3 ? fire : 0);
    for (const t of targets()) {
      const c = t.center(tmp);
      const d = c.distanceTo(pos), R = reach ?? r * 2.6;
      if (d >= R) continue;
      if (t.isShark) t.stun(8, pos);
      else if (!(t.isPlayer && owner?.isPlayer && owner !== t && !G.ff)) t.hurt(dmg * (1 - d / R), owner, 'boom', pos);
    }
    if (isHost() && !fromProj) G.netFx?.({ k: 'boom', p: [pos.x, pos.y, pos.z], r, s: sound === 'c4' ? 'c4' : undefined });
    G.mapBlast?.(pos, r, dmg);           // Part 9b: walls, buildings, trees (Advanced games; mapdamage.js)
  }
  FX.explosion(pos.x, pos.y, pos.z, r, { surf });
  if (sound === 'c4') sfx.c4(pos);
  else if (sound) sfx.boom(pos, r / 2);
}

// ---------- projectiles ----------
const PROJ = [];
const ballGeo = new THREE.SphereGeometry(0.2, 10, 8);
const ballMat = new THREE.MeshStandardMaterial({ color: '#1b1b1d', metalness: 0.7, roughness: 0.4 });
const flareMat = new THREE.MeshBasicMaterial({ color: '#ff3b2e' });
const bombMat = new THREE.MeshStandardMaterial({ color: '#4a5240', metalness: 0.5, roughness: 0.5 });
const nadeMat = new THREE.MeshStandardMaterial({ color: '#3f4a2c', roughness: 0.6 });
const shellMat = new THREE.MeshStandardMaterial({ color: '#c9a03c', metalness: 0.8, roughness: 0.3 });

// what each projectile does: gravity, the blast (r = radius, power = block damage, dmg = damage to people,
// hit = extra damage on a direct hit), fire chance
export const PSPEC = {
  ball: { grav: 9.8, r: 1.3, power: 8, dmg: 70, hit: 90, fire: 0.25, near: 5 },
  ac: { grav: 6, r: 0.55, power: 5, dmg: 22, hit: 28, fire: 0.05, small: true },
  mortar: { grav: 30, r: 2.3, power: 11, dmg: 120, hit: 110, fire: 0.5, near: 7 },
  heavy: { grav: 9.8, r: 1.9, power: 11, dmg: 100, hit: 130, fire: 0.3, near: 6 },     // the warships' naval gun
  rocket: { grav: 1.5, r: 1.15, power: 7, dmg: 65, hit: 70, fire: 0.35 },
  torpedo: { grav: 9.8, r: 2.1, power: 13, dmg: 150, hit: 0, fire: 0, run: 24 },
  bomb: { grav: 4, r: 2.6, power: 10, dmg: 150, fire: 0.6 },
  flare: { grav: 9.8 }, grenade: { grav: 9.8 },
  // v0.6.32: prox = bursts this close to a person (or just over a deck); burn = extra fires lit on a hull hit;
  // split = bomblets the cluster shell breaks into before it lands
  flak: { grav: 9.8, r: 0.9, power: 3, dmg: 60, hit: 40, fire: 0.05, reach: 7, prox: 3.2, deck: 2.2 },
  incend: { grav: 9.8, r: 1.0, power: 5, dmg: 45, hit: 60, fire: 0.95, burn: 2, near: 3 },
  cluster: { grav: 9.8, r: 1.1, power: 6, dmg: 60, hit: 70, fire: 0.2, near: 4, split: 6 },
  bomblet: { grav: 9.8, r: 0.85, power: 5.5, dmg: 50, hit: 40, fire: 0.15, near: 3 },
  harpoon: { grav: 7, r: 0.7, power: 9, dmg: 30, hit: 120, fire: 0 },
};
// harpoon cables (v0.6.32): how long they hold, the winch speed, how hard they pull, when they snap
const HOOK = { time: 10, reel: 3, pull: 0.7, maxK: 7, snap: 30 };
const acMat = new THREE.MeshBasicMaterial({ color: '#ffd27a' });
// the ribbons each kind of shot draws behind it (see TRAILS in fx.js)
const SHELL_TRAILS = {
  ball: ['tracer', 'shellSmoke'], heavy: ['tracerBig', 'shellSmokeBig'], ac: ['tracerAc'], mortar: ['fuse', 'mortarSmoke'],
  rocket: ['rocketFlame', 'rocketSmoke'], flare: ['flareGlow', 'flareSmoke'], bomb: ['bombSmoke'],
  flak: ['tracerAc'], incend: ['incendGlow', 'incendSmoke'], cluster: ['tracer', 'shellSmoke'], bomblet: ['fuse'],
};
// (a harpoon's cable goes with it: v0.6.32)
const endTrails = pr => { for (const t of pr.tr || []) FX.trailEnd(t); pr.tr = null; if (pr.rope) { G.scene.remove(pr.rope); pr.rope = null; } };
const rocketMat = new THREE.MeshStandardMaterial({ color: '#d8d4c8', metalness: 0.4, roughness: 0.5 });
const torpMat = new THREE.MeshStandardMaterial({ color: '#3a4046', metalness: 0.6, roughness: 0.4 });
const incMat = new THREE.MeshBasicMaterial({ color: '#ff7a1a' });
const ropeGeo = new THREE.CylinderGeometry(0.035, 0.035, 1, 6);
const ropeMat = new THREE.MeshStandardMaterial({ color: '#2b2722', roughness: 0.9 });
const harpGeo = new THREE.CylinderGeometry(0.05, 0.05, 1.5, 6);
const UP = new THREE.Vector3(0, 1, 0), ropeV = new THREE.Vector3();
function ropeMesh() { const m = new THREE.Mesh(ropeGeo, ropeMat); m.castShadow = true; G.scene.add(m); return m; }
// stretch a cable between two points
function setRope(m, a, b) {
  const d = ropeV.copy(b).sub(a), len = d.length();
  m.visible = len > 0.05;
  if (!m.visible) return;
  m.position.copy(a).addScaledVector(d, 0.5);
  m.scale.set(1, len, 1);
  m.quaternion.setFromUnitVectors(UP, d.divideScalar(len));
}

export function fireCannon(ship, c, owner, reloadMul = 1) {
  const T = cannonOf(c);
  if (c.cd > 0 || c.over || c.lost) return false;
  const heat = () => { if (T.heat) { c.heat = (c.heat || 0) + 1; if (c.heat >= T.heat) c.over = true; } };
  const guest = isGuest();
  if (guest) {       // the host fires the real shot; we show ours right away (it's only for the eyes)
    c.cd = T.reload * reloadMul; heat();
    G.netAct?.('fireCannon', ship.id, ship.cannons.indexOf(c), c.yaw, c.pitch, reloadMul);
  } else {
    c.cd = T.reload * reloadMul * (owner?.isBot && !owner.crew ? (T.heat ? 1.6 : 1.7) : 1);     // enemy crews are slow; your hired gunners aren't
    heat();
  }
  // when a guest's shot is fired here, the shells and the bang are tagged with them: they already saw their own
  const by = guest ? null : G.fxBy ?? null;
  const [pos, dir] = ship.cannonMuzzle(c);
  const base = ship.velocity(tmp).clone(); base.y = 0;
  const n = T.salvo || 1;
  for (let i = 0; i < n; i++) {
    const d = dir.clone();
    if (n > 1) { d.x += rand(-0.02, 0.02); d.y += rand(-0.012, 0.02); d.z += rand(-0.02, 0.02); d.normalize(); }
    if (T.proj === 'ac') { d.x += rand(-0.006, 0.006); d.y += rand(-0.006, 0.006); d.normalize(); }
    const fire = () => addProjectile(T.proj, pos.clone().addScaledVector(d, i * 0.1), d.clone().multiplyScalar(T.speed).add(base), guest ? null : owner, { from: ship, by, visual: guest, gun: c });
    if (i === 0) fire(); else setTimeout(fire, i * 110);
  }
  cannonFx(ship, c, pos, dir, T.proj);
  sfx.cannon(pos, T.proj);
  if (!guest) G.netFx?.({ k: 'cannon', p: [pos.x, pos.y, pos.z], d: [dir.x, dir.y, dir.z], t: T.proj, by, s: ship.id, i: ship.cannons.indexOf(c) });
  return true;
}
// where a named point of a mount (a muzzle, a tube) is in the world right now, or `fallback`
function mountPoint(c, name, fallback) {
  const o = c?.parts?.[name];
  if (!o) return fallback;
  c.group.updateWorldMatrix(true, true);
  return o.getWorldPosition(new THREE.Vector3());
}
// the look of a gun firing (v0.6.16): the barrel recoils (see poseMount), a flash, smoke, sparks, the water
// blown flat under the muzzle; rockets leave their tubes one by one with a back-blast. Used for every shot on
// this machine and for shots others fired (online, ship / c may be missing there: then it's at `pos`).
export function cannonFx(ship, c, pos, dir, proj) {
  if (c) {
    c.shots = (c.shots || 0) + 1; c.shotT = G.t;
    if (TWIN.has(proj)) c[c.shots & 1 ? 'shotTB' : 'shotTA'] = G.t;
  }
  const vel = ship?.velocity ? ship.velocity(new THREE.Vector3()) : null;
  const odd = (c?.shots || 0) & 1;
  const n = proj === 'rocket' && c ? cannonOf(c).salvo || 1 : 1;
  for (let i = 0; i < n; i++) {
    const go = () => {
      const p = mountPoint(c, TWIN.has(proj) ? (odd ? 'tipB' : 'tipA') : proj === 'rocket' ? 'tip' + i : 'tip', pos);
      FX.muzzle(p.x, p.y, p.z, dir.x, dir.y, dir.z, proj, vel?.x || 0, vel?.z || 0);
      if (proj === 'rocket') { const r = mountPoint(c, 'rear' + i, null); if (r) FX.backblast(r.x, r.y, r.z, -dir.x, -dir.y, -dir.z); if (i) sfx.rocket(p); }
    };
    if (i === 0) go(); else setTimeout(go, i * 110);
  }
  const big = { ac: 0.35, flak: 0.45, torpedo: 0.5, harpoon: 0.4, heavy: 1.3, cluster: 1.1 }[proj] ?? 1;
  if (G.me && G.camera && G.camera.position.distanceTo(pos) < 6) G.shake = Math.max(G.shake || 0, 0.5 * big);
}
export function addProjectile(kind, pos, vel, owner, extra = {}) {
  let geo = ballGeo, mat = ballMat;
  if (kind === 'bomb') { geo = new THREE.CylinderGeometry(0.25, 0.25, 1.4, 8); mat = bombMat; }
  else if (kind === 'grenade') { geo = new THREE.SphereGeometry(0.07, 8, 6); mat = nadeMat; }
  else if (kind === 'flare') mat = flareMat;
  else if (kind === 'ball' || kind === 'heavy') mat = shellMat;
  else if (kind === 'ac') mat = acMat;
  else if (kind === 'mortar') mat = bombMat;
  else if (kind === 'rocket') { geo = new THREE.CylinderGeometry(0.07, 0.07, 0.9, 8); mat = rocketMat; }
  else if (kind === 'torpedo') { geo = new THREE.CapsuleGeometry(0.22, 1.6, 4, 10); mat = torpMat; }
  else if (kind === 'flak') mat = shellMat;
  else if (kind === 'incend') mat = incMat;
  else if (kind === 'cluster' || kind === 'bomblet') mat = bombMat;
  else if (kind === 'harpoon') { geo = harpGeo; mat = torpMat; }
  const mesh = new THREE.Mesh(geo, mat);
  if (kind === 'flare') mesh.scale.setScalar(0.5);
  if (kind === 'ball' || kind === 'incend') mesh.scale.set(0.6, 0.6, 1.4);
  if (kind === 'flak') mesh.scale.set(0.4, 0.4, 1);
  if (kind === 'cluster') mesh.scale.set(0.9, 0.9, 1.5);
  if (kind === 'bomblet') mesh.scale.setScalar(0.55);
  if (kind === 'heavy') mesh.scale.set(0.85, 0.85, 2);
  if (kind === 'ac') mesh.scale.set(0.25, 0.25, 1.2);
  if (kind === 'mortar') mesh.scale.setScalar(1.25);
  mesh.position.copy(pos); mesh.castShadow = true;
  G.scene.add(mesh);
  const tr = (SHELL_TRAILS[kind] || []).map(k => FX.trail(k, pos.x, pos.y, pos.z)).filter(Boolean);
  const pr = { kind, spec: PSPEC[kind] || PSPEC.ball, pos: pos.clone(), vel: vel.clone(), owner, mesh, tr, life: kind === 'grenade' ? 2.6 : kind === 'torpedo' ? 16 : 12, age: 0, ...extra };
  if (kind === 'harpoon' && pr.gun) pr.rope = ropeMesh();          // the cable runs out behind it
  PROJ.push(pr);
  // f = the ship that fired it: guests need it too, or their copy of the shell can hit their copy of that ship;
  // i = which of its guns (a harpoon's cable starts there)
  const gi = extra.gun && extra.from?.cannons ? extra.from.cannons.indexOf(extra.gun) : -1;
  if (isHost()) G.netFx?.({ k: 'proj', kind, p: [pos.x, pos.y, pos.z], v: [vel.x, vel.y, vel.z], by: extra.by ?? undefined, f: extra.from?.id, i: gi >= 0 ? gi : undefined });
}
// the flight path of a shot (for the dashed aiming line); `grav` per gun type
export function arcPoints(pos, vel, grav = 9.8, n = 70) {
  const pts = [], p = pos.clone(), v = vel.clone();
  for (let i = 0; i < n; i++) {
    pts.push(p.clone());
    v.y -= grav * 0.08; p.addScaledVector(v, 0.08);
    if (p.y < waveHeight(p.x, p.z)) { pts.push(p.clone()); break; }
  }
  return pts;
}
export function updateProjectiles(dt) {
  for (let i = PROJ.length - 1; i >= 0; i--) {
    const pr = PROJ[i], sp = pr.spec;
    const vis = pr.visual || isGuest();
    pr.life -= dt;
    if (pr.kind === 'grenade' && pr.life <= 0) { explode(pr.pos, { r: 1.6, power: 6, dmg: 120, owner: pr.owner, fire: 0.15, fromProj: true, visualOnly: vis }); endTrails(pr); G.scene.remove(pr.mesh); PROJ.splice(i, 1); continue; }
    const prev = pr.pos.clone();
    const boom = (p, o) => explode(p, { ...o, owner: pr.owner, fromProj: true, visualOnly: vis });
    // torpedoes run just under the surface once they are in the water
    if (pr.kind === 'torpedo' && pr.running) {
      const sea = waveHeight(pr.pos.x, pr.pos.z);
      pr.pos.addScaledVector(pr.vel, dt); pr.pos.y = sea - 0.75;
      const seg = tmp.copy(pr.pos).sub(prev), len = seg.length(), dir = seg.clone().divideScalar(len || 1);
      let hit = null;
      for (const s of G.ships) {
        if (s.gone || s === pr.from || Math.hypot(s.x - prev.x, s.z - prev.z) > s.hl + len + 3) continue;
        const h = s.raycast(prev, dir, len + 0.3);
        if (h && (!hit || h.dist < hit.dist)) hit = h;
      }
      if (Math.random() < dt * 18) FX.foam(pr.pos.x, sea, pr.pos.z, 0.5);
      if (Math.random() < dt * 8) FX.bubbles?.(pr.pos.x, pr.pos.y, pr.pos.z, 2);
      if (hit || groundHeight(pr.pos.x, pr.pos.z, pr.pos.y) > pr.pos.y || pr.life <= 0) {
        if (hit || pr.life > 0) { boom(hit ? hit.point : pr.pos, sp); FX.shellSplash(pr.pos.x, sea, pr.pos.z, 3.2); sfx.splash(pr.pos, 3); }
        endTrails(pr); G.scene.remove(pr.mesh); PROJ.splice(i, 1); continue;
      }
      pr.mesh.position.copy(pr.pos); pr.mesh.lookAt(tmp.copy(pr.pos).add(pr.vel)); pr.mesh.rotateX(Math.PI / 2);
      continue;
    }
    pr.vel.y -= (sp.grav ?? 9.8) * dt;
    pr.pos.addScaledVector(pr.vel, dt);
    const seg = tmp.copy(pr.pos).sub(prev), len = seg.length();
    const dir = seg.clone().divideScalar(len || 1);
    // a shot can't hit the ship that fired it until it has flown clear of that ship once (a turret swung over
    // its own bridge, a gun on a rolling deck, a ship sailing into its own shells all used to hit themselves);
    // after that it can (a mortar dropped too close still comes back down on you)
    const own = pr.from && !pr.clear ? pr.from : null;
    let hit = null;
    for (const s of G.ships) {
      if (s.gone || s === own || Math.hypot(s.x - prev.x, s.z - prev.z) > s.hl + len + 3) continue;
      const h = s.raycast(prev, dir, len);
      if (h && (!hit || h.dist < hit.dist)) hit = h;
    }
    if (own && (own.gone || !own.inBox(own.toLocal(tmp3.copy(pr.pos)), 1.5))) pr.clear = true;
    if (sp.hit && !vis) for (const t of targets()) {
      if (t.isShark) continue;
      const d = t.hitTest(prev, dir, hit ? hit.dist : len);
      if (d) hit = { dist: d.dist, point: prev.clone().addScaledVector(dir, d.dist), target: t };
    }
    pr.age += dt;
    // flak: bursts in the air next to a person or just over a deck (v0.6.32)
    if (sp.prox && !hit && (pr.clear || !pr.from)) { const b = flakFuse(pr, prev, dir, len); if (b) hit = { point: b, burst: true }; }
    // tracers and smoke trails follow the shot (v0.6.16: ribbons instead of puffs)
    if (pr.tr) { const tp = hit ? hit.point : pr.pos; for (const t of pr.tr) FX.trailTo(t, tp.x, tp.y, tp.z); }
    if (pr.rope) { const a = mountPoint(pr.gun, 'tip', null); if (a && !pr.gun.lost) setRope(pr.rope, a, hit ? hit.point : pr.pos); else pr.rope.visible = false; }
    shellSounds(pr, prev, dir, len);
    if (pr.kind === 'flare') FX.fire(pr.pos.x, pr.pos.y, pr.pos.z, 0.5);
    if (pr.kind === 'rocket' && Math.random() < 0.35) FX.fire(pr.pos.x - dir.x * 0.5, pr.pos.y - dir.y * 0.5, pr.pos.z - dir.z * 0.5, 0.3);
    const sea = waveHeight(pr.pos.x, pr.pos.z);
    const gr = groundHeight(pr.pos.x, pr.pos.z, pr.pos.y + 0.3);
    // the cluster shell breaks open about half a second before it would land (v0.6.32)
    if (sp.split && !hit && pr.vel.y < 0 && pr.age > 0.3 && (pr.pos.y - Math.max(sea, gr)) / -pr.vel.y < 0.55) {
      splitCluster(pr, vis); endTrails(pr); G.scene.remove(pr.mesh); PROJ.splice(i, 1); continue;
    }
    let done = false;
    if (pr.kind === 'grenade') {
      if (hit) { pr.pos.copy(hit.point).addScaledVector(hit.normal, 0.08); const n = hit.normal; const vn = pr.vel.dot(n); pr.vel.addScaledVector(n, -1.6 * vn).multiplyScalar(0.45); if (Math.abs(vn) > 1.5) sfx.bounce(pr.pos); }
      else if (gr > pr.pos.y) { pr.pos.y = gr + 0.05; pr.vel.y = Math.abs(pr.vel.y) * 0.35; pr.vel.x *= 0.6; pr.vel.z *= 0.6; }
      else if (pr.pos.y < sea && !insideAnyHull(pr.pos)) { if (!pr.wet) { pr.wet = true; FX.splash(pr.pos.x, sea, pr.pos.z, 0.4); } pr.vel.multiplyScalar(0.85); pr.vel.y = Math.max(pr.vel.y, -1); }
      pr.mesh.position.copy(pr.pos);
      continue;
    }
    if (hit) {
      const p = hit.point;
      if (pr.kind === 'flare') { if (!vis) landFlare(p, hit.ship, pr.owner); }
      else if (pr.kind === 'torpedo') boom(p, { ...sp, r: 1.2, power: 6 });         // dropped onto a deck: a dud-ish blast
      else if (pr.kind === 'harpoon') harpoonHit(pr, hit, dir, vis, boom);
      else {
        if (hit.target && !vis) hit.target.hurt(sp.hit, pr.owner, 'cannon');
        boom(p, hit.ship ? { ...sp, surf: 'hull' } : sp);
        if (pr.kind === 'flak') flakPuff(p);
        if (sp.burn) burnAt(hit, sp, vis);
      }
      done = true;
    } else if (pr.pos.y < sea && !insideAnyHull(pr.pos)) {
      if (pr.kind === 'torpedo') {         // splash in, then run
        pr.running = true; FX.splash(pr.pos.x, sea, pr.pos.z, 1.4); sfx.splash(pr.pos, 1.5); endTrails(pr);
        const h = Math.hypot(pr.vel.x, pr.vel.z) || 1; pr.vel.set(pr.vel.x / h * sp.run, 0, pr.vel.z / h * sp.run);
        pr.mesh.position.copy(pr.pos);
        continue;
      }
      if (pr.kind === 'bomb') boom(pr.pos, sp);
      else if (pr.kind === 'flare') { if (!vis) landFlare(pr.pos, null, pr.owner); }
      else {
        const s = sp.small ? 0.7 : SPLASH[pr.kind] ?? 2.4;
        FX.shellSplash(pr.pos.x, sea, pr.pos.z, s); sfx.splash(pr.pos, Math.min(s, 2.4) * 0.8);
        if (!vis && sp.near) nearMissDamage(pr, sp.near);
      }
      done = true;
    } else if (gr > pr.pos.y) {
      // where it went in: a shell flies ~1 m a frame, so it used to go off inside a wall or a hill (v0.6.30)
      const a = prev, b = pr.pos;
      for (let k = 0; k < 6; k++) { tmp3.lerpVectors(a, b, 0.5); if (groundHeight(tmp3.x, tmp3.z, tmp3.y + 0.3) > tmp3.y) b.copy(tmp3); else a.copy(tmp3); }
      if (pr.kind === 'flare') { if (!vis) landFlare(pr.pos, null, pr.owner); }
      else if (pr.kind === 'harpoon') { FX.dust(pr.pos.x, pr.pos.y, pr.pos.z, new THREE.Color('#9a8a6a')); sfx.hook(pr.pos); }     // stuck in the rock
      else { boom(pr.pos, { ...sp, power: 1, surf: 'ground' }); if (sp.burn) burnAt({ point: pr.pos }, sp, vis); }
      done = true;
    }
    if (done || pr.life <= 0) { endTrails(pr); G.scene.remove(pr.mesh); PROJ.splice(i, 1); continue; }
    pr.mesh.position.copy(pr.pos);
    if (pr.kind !== 'grenade' && pr.kind !== 'flare') { pr.mesh.lookAt(tmp.copy(pr.pos).add(pr.vel)); if (pr.kind === 'bomb' || pr.kind === 'rocket' || pr.kind === 'torpedo' || pr.kind === 'harpoon') pr.mesh.rotateX(Math.PI / 2); }
  }
}
const SPLASH = { mortar: 3.2, heavy: 3, flak: 1.2, incend: 2, cluster: 2.4, bomblet: 1.1, harpoon: 1 };

// ---------- the v0.6.32 guns: flak, incendiary, cluster, harpoon ----------
const fz = new THREE.Vector3(), fz2 = new THREE.Vector3();
// flak's proximity fuse: where it passes close to a person (not the gun's own crew), or just over a deck
function flakFuse(pr, prev, dir, len) {
  const sp = pr.spec;
  for (const t of targets()) {
    if (t.isShark) continue;
    const c = t.center(fz);
    if (pr.from && !pr.from.gone && pr.from.inBox(pr.from.toLocal(fz2.copy(c)), 3)) continue;     // our own crew
    const k = clamp(fz2.copy(c).sub(prev).dot(dir), 0, len);
    const q = fz2.copy(prev).addScaledVector(dir, k);
    if (q.distanceTo(c) < sp.prox) return q.clone();
  }
  for (const s of G.ships) {
    if (s.gone || s.sinking || s === pr.from || Math.hypot(s.x - pr.pos.x, s.z - pr.pos.z) > s.hl + 4) continue;
    if (s.inBox(s.toLocal(fz2.copy(pr.pos)), sp.deck)) return pr.pos.clone();
  }
  return null;
}
// the black puff a flak shell leaves
function flakPuff(p) { for (let k = 0; k < 5; k++) FX.smoke(p.x + rand(-0.6, 0.6), p.y + rand(-0.4, 0.4), p.z + rand(-0.6, 0.6), 1.1, true); }
// burning oil splashed around a hit; on a hull it lights more fires
function burnAt(hit, sp, vis) {
  const p = hit.point;
  for (let k = 0; k < 6; k++) FX.fire(p.x + rand(-1, 1), p.y + rand(0, 0.8), p.z + rand(-1, 1), 0.9);
  if (vis || !hit.ship) return;
  // the oil runs in over the deck from where it hit (towards the centre line, along the ship)
  const s = hit.ship, lp = s.toLocal(tmp3.copy(p));
  for (let k = 0; k < (sp.burn || 0); k++) s.ignite(fz.set(lp.x * rand(0.15, 0.8), 0, lp.z + rand(-2, 2)), true);
}
// the cluster shell pops open into bomblets (guests only see the pop: the host's bomblets come over the net)
function splitCluster(pr, vis) {
  const p = pr.pos, n = pr.spec.split;
  FX.explosion(p.x, p.y, p.z, 0.5); sfx.boom(p, 0.25);
  if (vis) return;
  for (let k = 0; k < n; k++) {
    const a = k / n * Math.PI * 2 + rand(-0.3, 0.3), s = rand(2.5, 5);
    const v = pr.vel.clone().multiplyScalar(0.9); v.x += Math.cos(a) * s; v.z += Math.sin(a) * s; v.y += rand(-2, 1);
    addProjectile('bomblet', p.clone(), v, pr.owner, { from: pr.from, clear: true });
  }
}
// a harpoon punches deep into a hull and its cable holds on: the winch drags the two ships together
function harpoonHit(pr, hit, dir, vis, boom) {
  const p = hit.point, s = hit.ship;
  if (hit.target && !vis) hit.target.hurt(pr.spec.hit, pr.owner, 'cannon');
  boom(p, { ...pr.spec, sound: false, surf: s ? 'hull' : undefined });
  sfx.hook(p);
  if (!s || vis) return;
  s.damageSphere(tmp3.copy(p).addScaledVector(dir, 1.3), 0.9, pr.spec.power * 0.8, pr.owner);
  if (pr.from && !pr.from.gone && pr.gun && !pr.gun.lost && s !== pr.from && !s.sinking) addHook(pr.from, pr.gun, s, s.toLocal(p.clone()));
}
const HOOKS = [];
let hookN = 0;
const gunTip = h => mountPoint(h.c, 'tip', null) || h.a.cannonMuzzle(h.c)[0];
function addHook(a, c, b, lp, t = HOOK.time, id = ++hookN) {
  for (let k = HOOKS.length - 1; k >= 0; k--) if (HOOKS[k].c === c) dropHook(k, false);     // one cable per gun
  const h = { id, a, c, b, lp: lp.clone(), t, mesh: ropeMesh() };
  const pa = gunTip(h), pb = b.toWorld(tmp3.copy(lp));
  h.len = Math.hypot(pb.x - pa.x, pb.z - pa.z);
  h.min = 2.5;            // the gun stands at one hull's side, the hook is in the other's: they end up side by side
  HOOKS.push(h);
  if (isHost()) G.netFx?.({ k: 'hook', id, a: a.id, i: a.cannons.indexOf(c), b: b.id, lp: [lp.x, lp.y, lp.z], t });
  return h;
}
function dropHook(k, tell = true) {
  const h = HOOKS[k];
  G.scene.remove(h.mesh); HOOKS.splice(k, 1);
  if (tell && isHost()) G.netFx?.({ k: 'unhook', id: h.id });
}
function updateHooks(dt) {
  for (let k = HOOKS.length - 1; k >= 0; k--) {
    const h = HOOKS[k];
    h.t -= dt;
    if (h.t <= 0 || h.a.gone || h.b.gone || h.a.sinking || h.b.sinking || h.c.lost) { dropHook(k); continue; }
    const pa = gunTip(h), pb = h.b.toWorld(tmp3.copy(h.lp));
    const dx = pb.x - pa.x, dz = pb.z - pa.z, d = Math.hypot(dx, dz) || 1;
    if (d > h.len + HOOK.snap) { sfx.hook(pa); dropHook(k); continue; }          // pulled too far: it snaps
    if (!isGuest()) {
      h.len = Math.max(h.min, Math.min(h.len, d) - HOOK.reel * dt);
      if (d > h.len) {
        // the lighter ship moves more (mass ~ length²)
        const ux = dx / d, uz = dz / d, acc = (d - h.len) * HOOK.pull * dt;
        const ma = h.a.hl * h.a.hl, mb = h.b.hl * h.b.hl, sa = 2 * mb / (ma + mb), sb = 2 * ma / (ma + mb);
        if (-(h.b.kx * ux + h.b.kz * uz) < HOOK.maxK) { h.b.kx -= ux * acc * sb; h.b.kz -= uz * acc * sb; }
        if (h.a.kx * ux + h.a.kz * uz < HOOK.maxK) { h.a.kx += ux * acc * sa; h.a.kz += uz * acc * sa; }
      }
    }
    setRope(h.mesh, pa, pb);
  }
}
// online: the host tells guests about cables (they only draw them; the ships move on the host)
export function hookNet(m, shipById) {
  if (!isGuest()) return;
  const a = shipById(m.a), b = shipById(m.b), c = a?.cannons?.[m.i];
  if (a && b && c) addHook(a, c, b, new THREE.Vector3(...m.lp), m.t, m.id);
}
export function unhookNet(id) { const k = HOOKS.findIndex(h => h.id === id); if (k >= 0) dropHook(k, false); }
export const hookCount = () => HOOKS.length;
export const projCount = kind => kind ? PROJ.filter(p => p.kind === kind).length : PROJ.length;
// v0.6.17: a shell that flies close past you whizzes; a mortar bomb about to land near you whistles.
// Not for shots fired right next to you (your own gun) - they get the bang instead.
const WHIZ = { ac: 0, ball: 1, heavy: 1.5, mortar: 1, rocket: 0.7, flak: 0.5, incend: 1, cluster: 1, harpoon: 0.3 };
const camTmp = new THREE.Vector3();
function shellSounds(pr, prev, dir, len) {
  const big = WHIZ[pr.kind];
  if (big == null || !G.camera) return;
  const cam = G.camera.position;
  if (pr.start == null) pr.start = prev.distanceTo(cam);
  if (pr.start < 10) return;
  if (!pr.whiz) {
    const t = clamp(camTmp.copy(cam).sub(prev).dot(dir), 0, len);
    const d = camTmp.copy(prev).addScaledVector(dir, t).distanceTo(cam);
    if (d < (big ? 9 : 5)) { pr.whiz = true; sfx.whiz(camTmp.copy(prev).addScaledVector(dir, t), big); }
  }
  if (pr.kind === 'mortar' && !pr.whistled && pr.vel.y < 0) {
    const sea = waveHeight(pr.pos.x, pr.pos.z), t = (pr.pos.y - sea) / -pr.vel.y;
    if (t < 1.4) {
      pr.whistled = true;
      if (Math.hypot(pr.pos.x + pr.vel.x * t - cam.x, pr.pos.z + pr.vel.z * t - cam.z) < 40) sfx.incoming(pr.pos, Math.max(0.3, t));
    }
  }
}
function nearMissDamage(pr, power = 5) {
  for (const s of G.ships) {
    if (s.gone || (s === pr.from && !pr.clear)) continue;       // a splash right under your own gun doesn't hurt you
    const lp = s.toLocal(tmp2.copy(pr.pos));
    if (s.inBox(lp, 0.8)) s.damageSphere(pr.pos, 1.0, power, pr.owner);
  }
}
export function clearProjectiles() {
  for (const p of PROJ) { G.scene.remove(p.mesh); if (p.rope) G.scene.remove(p.rope); }
  PROJ.length = 0; FX.clearTrails();
  while (HOOKS.length) dropHook(HOOKS.length - 1, false);
}

// ---------- airstrike ----------
const STRIKES = [];
function landFlare(p, ship, owner) {
  STRIKES.push({ t: 4, owner, ship, lp: ship ? ship.toLocal(p.clone()) : null, wp: p.clone(), bombs: 0, bt: 0 });
  G.announce?.('✈️ Airstrike inbound!', 'warn');
}
function strikePos(s, out) { return s.ship && !s.ship.sunk ? s.ship.toWorld(out.copy(s.lp)) : out.copy(s.wp); }
export function callAirstrike(p, owner) { landFlare(p, null, owner); }
function updateStrikes(dt) {
  for (let i = STRIKES.length - 1; i >= 0; i--) {
    const s = STRIKES[i];
    const p = strikePos(s, tmp);
    if (s.t > 0) {
      s.t -= dt;
      if (Math.random() < dt * 25) { FX.smoke(p.x, p.y + 0.3, p.z, 0.6); FX.fire(p.x, p.y + 0.2, p.z, 0.4); }
      if (s.t <= 0) { sfx.jet(); s.dir = rand(0, Math.PI * 2); }
      continue;
    }
    s.bt -= dt;
    if (s.bt <= 0 && s.bombs < 6) {
      s.bt = 0.18;
      const off = (s.bombs - 2.5) * 3.2;
      addProjectile('bomb', new THREE.Vector3(p.x + Math.cos(s.dir) * off + rand(-1, 1), p.y + 40, p.z + Math.sin(s.dir) * off + rand(-1, 1)), new THREE.Vector3(0, -40, 0), s.owner);
      s.bombs++;
    }
    if (s.bombs >= 6) STRIKES.splice(i, 1);
  }
}

// ---------- nuke ----------
// 15 s warning (the red circle = certain death); in the last seconds the bomb falls out of the sky. nuke.js draws
// all of it. The blast wave does the damage as it reaches each ship and each person (it races out at ~200 m/s,
// so that's at most a second or two after the flash): it tears the hull, floods the holds and shoves and rolls the
// ships; people inside the red circle die, further out it hurts less.
export const NUKE_R = 50;
export const NUKE_REACH = 120;
const NUKE_SHOVE = 260;
export function armNuke(p, owner) {
  if (isGuest()) { G.netAct?.('nuke', [p.x, p.y, p.z]); return true; }
  if (G.nuke) return false;
  G.nuke = { x: p.x, z: p.z, t: 15, owner, siren: 0 };
  nukeZone(p.x, p.z, NUKE_R);
  G.announce?.('☢️ NUKE INCOMING! Get out of the red circle!', 'bad');
  G.netFx?.({ k: 'nuke', x: p.x, z: p.z, time: 15 });
  return true;
}
export function nukeVisual(x, z, t) { if (!isGuest()) return; G.nuke = { x, z, t, siren: 0, visual: true }; nukeZone(x, z, NUKE_R); }
export function nukeBoomVisual(x, z) { if (!isGuest()) return; G.nuke = null; nukeBlast(x, z); }

// what the blast wave does when it reaches a ship (d = metres from ground zero to the near side of the hull)...
function nukeShip(n, s, d) {
  const dist = Math.hypot(s.x - n.x, s.z - n.z) || 1;
  if (d < NUKE_SHOVE) { const k = (1 - d / NUKE_SHOVE) * 16; s.kx += (s.x - n.x) / dist * k; s.kz += (s.z - n.z) / dist * k; }
  if (d > NUKE_REACH) return;
  const hard = d < 30 ? 1 : d < 70 ? 0.55 : 0.25;
  const n2 = Math.round(2 + hard * 5);
  for (let i = 0; i < n2; i++) s.damageSphere(tmp.set(s.x + rand(-s.hl, s.hl) * 0.6, s.y + rand(0.5, s.deckTop + 3), s.z + rand(-s.hl, s.hl) * 0.6), 1.5 + hard * 2.2, 5 + hard * 10, n.owner, hard);
  for (const cp of s.comps) cp.vol = Math.min(cp.cap, cp.vol + cp.cap * (d < 30 ? 0.97 : hard * 0.5));
}
// ...and to a person or a shark
function nukeTarget(n, t, d) {
  if (d > NUKE_REACH) return;
  const c = new THREE.Vector3(n.x, 1, n.z);
  if (t.isShark) t.stun(25, c);
  else t.hurt(d < NUKE_R ? 999 : 160 * (1 - (d - NUKE_R) / (NUKE_REACH - NUKE_R)), n.owner, 'nuke', c);
}
function updateNuke(dt) {
  updateNukeFx(dt);
  const n = G.nuke;
  if (!n) return;
  n.t -= dt; n.siren -= dt;
  if (n.siren <= 0) { n.siren = 3.6; sfx.siren(); }
  updateZone(n, dt);
  if (n.t > 0 || n.visual) return;
  G.netFx?.({ k: 'nukeBoom', x: n.x, z: n.z });
  G.nuke = null;
  nukeBlast(n.x, n.z, { reach: NUKE_REACH, onShip: (s, d) => nukeShip(n, s, d), targets, onTarget: (t, d) => nukeTarget(n, t, d) });
}
export function clearBlasts() { clearNukeFx(); }

// ---------- C4 ----------
const c4Geo = new THREE.BoxGeometry(0.35, 0.2, 0.25);
const c4Mat = new THREE.MeshStandardMaterial({ color: '#c9b98d', roughness: 0.8 });
const ledMat = new THREE.MeshBasicMaterial({ color: '#ff2222' });
export function placeC4(owner, hit) {
  if (isGuest() && owner) {
    // on a ship, send ship-space coordinates: the host's copy of a moving ship is a little elsewhere (lag)
    const nrm = (hit.normal || new THREE.Vector3(0, 1, 0)).clone();
    const pt = hit.ship ? hit.ship.toLocal(hit.point.clone()) : hit.point;
    if (hit.ship) hit.ship.dirToLocal(nrm);
    G.netAct?.('c4', hit.ship?.id ?? null, [pt.x, pt.y, pt.z], [nrm.x, nrm.y, nrm.z]);
    return;
  }
  const mesh = new THREE.Group();
  mesh.add(new THREE.Mesh(c4Geo, c4Mat));
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 4), ledMat); led.position.set(0.1, 0.12, 0); mesh.add(led);
  const c = { id: hit.id ?? nextId(), owner, ship: hit.ship || null, mesh, led };
  const p = hit.point.clone().addScaledVector(hit.normal || tmp.set(0, 1, 0), 0.08);
  if (c.ship) { c.lp = hit.local ? p.clone() : c.ship.toLocal(p.clone()); mesh.position.copy(c.lp); c.ship.group.add(mesh); }
  else { c.wp = p; mesh.position.copy(p); G.scene.add(mesh); }
  G.c4s.push(c);
  G.netHook?.('spawn', 'c4', c);
}
export function detonateC4(owner) {
  if (isGuest() && owner === G.me) { G.netAct?.('detonate'); return true; }
  const mine = G.c4s.filter(c => c.owner === owner);
  if (!mine.length) return false;
  mine.forEach((c, i) => setTimeout(() => {
    const p = c.ship ? c.ship.toWorld(c.lp.clone()) : c.wp;
    c.mesh.parent?.remove(c.mesh);
    G.netHook?.('despawn', 'c4', c);
    explode(p, { r: 2.2, power: 10, dmg: 140, owner, fire: 0.5, sound: 'c4' });
  }, i * 120));
  G.c4s = G.c4s.filter(c => c.owner !== owner);
  return true;
}
function updateC4() { for (const c of G.c4s) c.led.visible = Math.sin(G.t * 10) > 0; }

export function updateWeaponsWorld(dt) { updateProjectiles(dt); updateHooks(dt); if (!isGuest()) updateStrikes(dt); updateNuke(dt); updateC4(); }
export function resetWeaponsWorld() {
  clearProjectiles(); STRIKES.length = 0;
  for (const c of G.c4s) c.mesh.parent?.remove(c.mesh);
  G.c4s = [];
  G.nuke = null;
  clearBlasts();
}

// ---------- inventory ----------
export function gunState(id, att = {}) {
  const def = WEAPONS[id];
  const mag = Math.round(def.mag * (att.mag === 'extmag' ? 1.5 : 1));
  return { id, att: { ...att }, mag, magMax: mag, reserve: def.reserve };
}
export function makeInventory(kit) {
  const lo = kit.loadout, att = kit.att || {};
  return {
    primary: gunState(lo.primary, att[lo.primary]), secondary: gunState(lo.secondary, att[lo.secondary]),
    gadget: lo.gadget && WEAPONS[lo.gadget] ? { id: lo.gadget, count: WEAPONS[lo.gadget].count } : null,
    special: null,
    bucket: { id: 'bucket', amount: 0, cap: 3 }, hammer: { id: 'hammer' }, wrench: { id: 'wrench' },
  };
}
// a gun's numbers after its attachments
export function gunStats(s) {
  const def = WEAPONS[s.id], a = s.att || {};
  const optic = a.optic ? ATTACH[a.optic] : null;
  return {
    def, spread: def.spread * (a.grip ? 0.7 : 1), kick: def.kick * (a.muzzle === 'comp' ? 0.6 : 1) * (a.grip ? 0.85 : 1),
    reload: def.reload * (a.mag === 'extmag' ? 1.15 : 1), quiet: a.muzzle === 'suppressor',
    zoom: def.scope || optic?.zoom || 1.15, scoped: !!def.scope || !!optic?.scope,
  };
}

// ---------- viewmodels (models, hands and their animation: viewmodels.js) ----------

let flashTex = null;
function muzzleFlash() {
  if (!flashTex) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d');
    const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,250,220,1)'); gr.addColorStop(0.25, 'rgba(255,190,80,0.9)'); gr.addColorStop(1, 'rgba(255,120,20,0)');
    x.fillStyle = gr; x.beginPath();
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, r = i % 2 ? 12 : 32; x.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r); }
    x.fill();
    flashTex = new THREE.CanvasTexture(c);
  }
  const mat = vmMat(new THREE.MeshBasicMaterial({ map: flashTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  const g = new THREE.Group();
  const a = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.22), mat); g.add(a);
  const b = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.35), mat); b.rotation.y = Math.PI / 2; b.position.z = -0.12; g.add(b);
  const c2 = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 0.1), mat); c2.rotation.x = Math.PI / 2; c2.position.z = -0.12; g.add(c2);
  g.visible = false;
  return g;
}

export const SLOTS = ['primary', 'secondary', 'gadget', 'special', 'bucket', 'hammer', 'wrench'];
export class Gunner {
  constructor(player) {
    this.p = player;
    this.cd = 0; this.reload = 0; this.reloadT = 0; this.ads = 0; this.wantAds = false;
    this.kick = 0; this.kickV = 0; this.rot = 0; this.rotV = 0; this.camKick = 0;
    this.bob = 0; this.swayX = 0; this.swayY = 0; this.equip = 0; this.flashT = 0; this.pumpT = 0; this.sprint = 0;
    this.spread = 0;
    // animation state for viewmodels.js poseRig: time since the last shot, shots fired, the reload's eased pose,
    // the grenade throw (-1 = none), a push forward (C4, flare, nuke remote)
    this.since = 99; this.shots = 0; this.tilt = 0; this.rlEmpty = false; this.prevK = -1; this.pumpPrev = -1;
    this.throwK = -1; this.throwUnder = false; this.poke = 0;
    this.root = new THREE.Group();      // follows the camera
    this.holder = new THREE.Group();    // animated
    this.root.add(this.holder);
    G.camera.add(this.root);
    this.flash = muzzleFlash();
    this.models = {};
    this.shown = null;
    VM.sleeve.color.set(P.shirt);
  }
  cur() { const s = this.p.inv[this.p.slot]; return s ? s : null; }
  model(s) {
    const key = s.id + JSON.stringify(s.att || {});
    if (!this.models[key]) {
      const m = buildGun(s.id, s.att || {});
      m.armR = makeArm(false); m.armL = makeArm(true);
      setArm(m.armR, m.rig.grip, SHOULDER_R);
      m.g.add(m.armR, m.armL);
      this.models[key] = m;
    }
    return this.models[key];
  }
  show(visible) {
    const s = this.cur();
    const m = visible && s ? this.model(s) : null;
    if (m !== this.shown) {
      if (this.shown) this.holder.remove(this.shown.g);
      if (m) { this.holder.add(m.g); m.g.add(this.flash); this.flash.position.copy(m.muzzle); this.equip = 1; }
      this.shown = m;
    }
    this.root.visible = !!m && !(this.ads > 0.9 && this.stats()?.scoped);
  }
  stats() { const s = this.cur(); return s && s.mag != null ? gunStats(s) : null; }
  switchTo(slot) {
    if (!this.p.inv[slot] || this.p.slot === slot) return;
    this.p.slot = slot; this.reload = 0; this.cd = Math.max(this.cd, 0.35); this.wantAds = false; this.throwK = -1;
  }
  startReload(st) {
    const s = this.cur();
    if (this.reload > 0 || s.mag >= s.magMax || (s.reserve <= 0 && !G.admin.infAmmo)) return;
    this.reload = st.reload; this.reloadT = this.reload; this.rlEmpty = s.mag === 0; sfx.reload(0);
  }
  update(dt, active, moving, sprinting) {
    const p = this.p;
    this.cd -= dt; this.flashT -= dt; this.since += dt; this.poke = Math.max(0, this.poke - dt * 3);
    this.flash.visible = this.flashT > 0;
    // springs
    this.kickV += (-this.kick * 160 - this.kickV * 18) * dt; this.kick += this.kickV * dt;
    this.rotV += (-this.rot * 140 - this.rotV * 16) * dt; this.rot += this.rotV * dt;
    const rec = Math.min(this.camKick, dt * 0.35); this.camKick -= rec; p.pitch -= rec * 0.6;
    this.bob += dt * (moving ? (sprinting ? 13 : 9) : 1.5);
    this.swayX = damp(this.swayX, clamp(-IN.mdx * 0.0007, -0.06, 0.06), 10, dt);
    this.swayY = damp(this.swayY, clamp(IN.mdy * 0.0007, -0.06, 0.06), 10, dt);
    this.equip = Math.max(0, this.equip - dt * 4);
    this.sprint = damp(this.sprint, sprinting && !this.wantAds ? 1 : 0, 10, dt);
    if (!active) { this.wantAds = false; this.ads = damp(this.ads, 0, 14, dt); this.show(false); return; }
    for (let i = 0; i < SLOTS.length; i++) if (hit('slot' + (i + 1))) this.switchTo(SLOTS[i]);
    if (IN.wheel) {
      const have = SLOTS.filter(s => p.inv[s]);
      const i = have.indexOf(p.slot);
      this.switchTo(have[(i + (IN.wheel > 0 ? 1 : -1) + have.length) % have.length]);
    }
    if (hit('detonate')) detonateC4(p);
    const s = this.cur();
    this.show(true);
    if (!s) return;
    const def = WEAPONS[s.id];
    if (def.tool) {        // tools are run by the player; here they only sway and swing
      this.wantAds = false; this.ads = damp(this.ads, 0, 14, dt);
      this.animate(dt, s, null, moving);
      const sw = this.swing || 0;
      this.swing = Math.max(0, sw - dt * 3.5);
      this.holder.rotation.x += -Math.sin(Math.min(1, sw) * Math.PI) * 0.9;
      this.holder.position.z += -Math.sin(Math.min(1, sw) * Math.PI) * 0.08;
      if (s.id === 'bucket' && this.shown?.g.userData.water) { const w = this.shown.g.userData.water, f = (s.amount || 0) / (s.cap || 3); w.visible = f > 0.02; w.position.y = -0.15 + 0.17 * f; w.scale.setScalar(0.8 + 0.2 * f); }
      return;
    }
    const isGun = s.mag != null;
    const st = isGun ? gunStats(s) : null;
    this.wantAds = isGun && IN.rmb && this.reload <= 0;
    this.ads = damp(this.ads, this.wantAds ? 1 : 0, def.slow ? 9 : 14, dt);
    // reload
    if (isGun && this.reload > 0) {
      this.reload -= dt;
      if (this.reload <= 0) {
        if (def.shells) {
          if (G.admin.infAmmo || s.reserve > 0) { s.mag++; if (!G.admin.infAmmo) s.reserve--; sfx.reload(1); }
          if (s.mag < s.magMax && (s.reserve > 0 || G.admin.infAmmo) && !IN.lmbHit) { this.reload = st.reload; this.reloadT = st.reload; }
          else { this.reload = 0; sfx.pump(); this.pumpT = 0.35; }
        } else {
          const need = s.magMax - s.mag, take = G.admin.infAmmo ? need : Math.min(need, s.reserve);
          s.mag += take; if (!G.admin.infAmmo) s.reserve -= take; sfx.reload(1);
        }
      }
    } else if (isGun && hit('reload')) this.startReload(st);
    this.animate(dt, s, st, moving);
    if (this.cd > 0) return;
    if (!isGun) {
      if (s.id === 'grenade') {      // pull the pin and wind up first: the throw itself happens in animate (release)
        if (this.throwK < 0 && (IN.lmbHit || IN.rmbHit)) {
          if (s.count <= 0 && !G.admin.infAmmo) { G.toast?.('No grenades left.'); this.cd = 0.5; }
          else { this.throwK = 0; this.throwUnder = IN.rmbHit && !IN.lmbHit; this.cd = 1.0; sfx.reload(0); }
        }
      } else if (IN.lmbHit) { this.poke = 1; this.useSpecial(s, def); }
      return;
    }
    if (this.reload > 0 && def.shells && IN.lmbHit && s.mag > 0) this.reload = 0;   // interrupt shell loading
    if (this.reload > 0 || this.sprint > 0.5) return;
    const want = def.auto ? IN.lmb : IN.lmbHit;
    if (!want) return;
    if (s.mag <= 0) { if (IN.lmbHit) sfx.empty(); this.startReload(st); return; }
    this.fire(s, def, st, moving);
  }
  animate(dt, s, st, moving) {
    const m = this.shown;
    if (!m) return;
    const a = this.ads;
    const hip = new THREE.Vector3(0.19, -0.2, -0.42), aim = new THREE.Vector3(0, -m.sightY, -0.3);
    const bobA = moving ? (this.p.onGround || this.p.swimming ? 1 : 0.2) : 0.15;
    const bx = Math.sin(this.bob * 0.5) * 0.012 * bobA * (1 - a * 0.85), by = Math.abs(Math.cos(this.bob * 0.5)) * 0.012 * bobA * (1 - a * 0.85);
    this.root.position.lerpVectors(hip, aim, a);
    this.root.position.x += bx + this.swayX * (1 - a * 0.7);
    this.root.position.y += -by + this.swayY * (1 - a * 0.7) - this.equip * 0.25 - this.sprint * 0.05;
    this.root.position.z += this.kick;
    this.root.rotation.set(this.rot + this.equip * -0.6 - this.sprint * 0.35, this.sprint * 0.7 + this.swayX * 2, this.sprint * 0.25);
    this.root.position.y += Math.sin(G.t * 1.7) * 0.0018 * (1 - a * 0.85);        // breathing
    // moving parts, the left hand and the gun's own pose (viewmodels.js)
    const reloading = this.reload > 0 && !!st;
    this.tilt = damp(this.tilt, reloading ? 1 : 0, 9, dt);
    const k = reloading ? clamp(1 - this.reload / this.reloadT, 0, 1) : -1;
    const pumpK = this.pumpT > 0 && this.pumpT <= 0.35 ? 1 - this.pumpT / 0.35 : -1;
    if (this.pumpT > 0) this.pumpT -= dt;
    const prevThrow = this.throwK;
    if (this.throwK >= 0) { this.throwK += dt / 0.55; if (this.throwK >= 1) this.throwK = -1; }
    const r = poseRig(m, { since: this.since, prev: this.since - dt, shots: this.shots, empty: s.mag === 0, k, prevK: this.prevK, rlEmpty: this.rlEmpty,
      tilt: this.tilt, pumpK, pumpPrev: this.pumpPrev, throwK: this.throwK, prevThrow, poke: this.poke });
    this.prevK = k; this.pumpPrev = pumpK;
    this.holder.rotation.set(r.rx, r.ry, r.rz);
    this.holder.position.set(r.px, r.py, r.pz);
    m.armL.visible = r.left;
    if (r.left) setArm(m.armL, r.hand, SHOULDER_L);
    if (r.eject && m.eject) this.ejectCasing(m);
    if (r.dump && m.rig.cyl) {          // the revolver: six empties fall out of the cylinder
      m.g.updateMatrixWorld(true);
      for (let i = 0; i < 6; i++) { const w = m.rig.cyl.localToWorld(new THREE.Vector3(Math.cos(i) * 0.012, Math.sin(i) * 0.012, 0.03)); FX.casing(w.x, w.y, w.z, rand(-0.4, 0.4), rand(-1.5, -0.5), rand(-0.2, 0.6), null); }
    }
    if (r.release) this.useSpecial(s, WEAPONS[s.id], this.throwUnder);
    if (this.flash.visible) { this.flash.rotation.z = rand(0, 6); this.flash.scale.setScalar(rand(0.8, 1.3) * (st?.quiet ? 0.35 : 1)); }
    // crosshair size
    this.spread = st ? st.spread * (moving ? 1.8 : 1) * (1 - a * 0.6) * (this.p.swimming ? 2 : 1) + this.kick * 0.2 : 0;
  }
  fire(s, def, st, moving) {
    const p = this.p;
    s.mag--;
    this.cd = def.rate;
    this.kickV += st.kick * 9; this.rotV += st.kick * 22;
    const up = st.kick * (0.45 + Math.random() * 0.2) * (this.ads > 0.5 ? 0.7 : 1);
    p.pitch = clamp(p.pitch + up, -1.5, 1.5); this.camKick += up;
    p.yaw += (Math.random() - 0.5) * st.kick * 0.25;
    const cam = G.camera;
    const origin = cam.getWorldPosition(new THREE.Vector3());
    const q = cam.getWorldQuaternion(new THREE.Quaternion());
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q), right = new THREE.Vector3(1, 0, 0).applyQuaternion(q), upv = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    const m = this.shown;
    m.g.updateMatrixWorld(true);
    const muzzle = m.g.localToWorld(m.muzzle.clone());
    const spread = st.spread * (moving ? 1.8 : 1) * (1 - this.ads * 0.6) * (p.swimming ? 2 : 1);
    let hits = 0, head = false, first = null;
    for (let i = 0; i < (def.pellets || 1); i++) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * spread;
      const dir = fwd.clone().addScaledVector(right, Math.cos(a) * r).addScaledVector(upv, Math.sin(a) * r).normalize();
      const hit = hitscan(origin, dir, def.range, p);
      const end = hit ? hit.point : origin.clone().addScaledVector(dir, def.range);
      if (!st.quiet || Math.random() < 0.3) FX.tracer(muzzle.clone().lerp(end, 0.03), end);
      first ??= end;
      const h = bulletImpact(hit, def.dmg, def.vox, p);
      if (h) { hits++; if (h === 2) head = true; }
    }
    if (hits) { sfx.hit(head); G.hitMarker = 0.18; G.hitHead = head; }
    this.flashT = 0.045;
    if (!st.quiet) FX.flash(muzzle.x, muzzle.y, muzzle.z, 2.5);
    this.since = 0; this.shots++;
    if (m.eject && !m.rig.noEject) this.ejectCasing(m);       // (pump and bolt guns throw theirs when worked)
    sfx.shot(s.id, null, st.quiet);
    const r2 = v => [Math.round(v.x * 100) / 100, Math.round(v.y * 100) / 100, Math.round(v.z * 100) / 100];
    G.netFx?.({ k: 'shot', w: s.id, a: r2(muzzle), b: r2(first), q: st.quiet, pl: G.net?.id });
    if (s.id === 'shotgun') { this.pumpT = 0.6; setTimeout(() => sfx.pump(), 250); }       // the pump moves 0.25 s after the shot
    if (s.id === 'sniper') setTimeout(() => sfx.reload(0), 450);
  }
  // a casing out of the ejection port, flung to the right
  ejectCasing(m) {
    m.g.updateMatrixWorld(true);
    const q = G.camera.getWorldQuaternion(new THREE.Quaternion());
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q), upv = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    const ej = m.g.localToWorld(m.eject.clone());
    FX.casing(ej.x, ej.y, ej.z, right.x * 2 + upv.x * 1.5 + rand(-0.3, 0.3), right.y * 2 + 1.8, right.z * 2 + upv.z * 1.5, null);
  }
  useSpecial(s, def, under = IN.rmbHit) {
    const p = this.p, cam = G.camera;
    const origin = cam.getWorldPosition(new THREE.Vector3()), dir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.getWorldQuaternion(new THREE.Quaternion()));
    this.cd = 0.5;
    const out = () => { if (!G.admin.infAmmo) s.count--; };
    if (s.count <= 0 && !G.admin.infAmmo) return G.toast?.(`No ${def.name.toLowerCase()} left.`);
    if (s.id === 'c4') {
      const hit = hitscan(origin, dir, 3.5, p);
      if (!hit || hit.kind === 'water' || hit.kind === 'target') return G.toast?.('Stick the C4 on something (a hull, a deck, a rock).');
      if (!hit.normal) hit.normal = new THREE.Vector3(0, 1, 0);
      placeC4(p, hit); out(); sfx.wood(hit.point);
      G.toast?.('C4 placed. Press F to detonate.');
    } else if (s.id === 'grenade') {
      const vel = dir.clone().multiplyScalar(under ? 7 : 17); vel.y += under ? 1 : 3.5;
      if (p.frame) vel.add(p.frame.velocity(tmp));
      const at = origin.clone().addScaledVector(dir, 0.5);
      // guests: the host throws the real one, we see ours leave the hand at once
      if (isGuest()) { G.netAct?.('throw', 'grenade', [at.x, at.y, at.z], [vel.x, vel.y, vel.z]); addProjectile('grenade', at, vel, null, { visual: true }); } else addProjectile('grenade', at, vel, p);
      out(); this.equip = 1; this.cd = 0.8;
    } else if (s.id === 'flare') {
      const vel = dir.clone().multiplyScalar(20); vel.y += 4;
      if (p.frame) vel.add(p.frame.velocity(tmp));
      const at = origin.clone().addScaledVector(dir, 0.6);
      if (isGuest()) { G.netAct?.('throw', 'flare', [at.x, at.y, at.z], [vel.x, vel.y, vel.z]); addProjectile('flare', at, vel, null, { visual: true }); } else addProjectile('flare', at, vel, p);
      s.count--;
    } else if (s.id === 'nuke') {
      const hit = hitscan(origin, dir, 500, p);
      if (!hit) return G.toast?.('Aim at the sea or a ship to choose the target.');
      if (!armNuke(hit.point, p)) return G.toast?.('A nuke is already on its way.');
      s.count--;
    }
    if (s.count <= 0 && def.slot === 'special') { p.inv.special = null; this.switchTo('primary'); }
  }
  dispose() { G.camera.remove(this.root); }
}
