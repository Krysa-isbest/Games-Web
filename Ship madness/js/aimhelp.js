// Gun aim help (Part 8c): where your shot will land, whether that's an enemy ship, how far the gun reaches,
// and the lead: where a moving ship will be when the shot gets there (a yellow mark; Settings can turn it off).
// - shotPath(): the flight of the shot step by step, stopped at the first hull, rock, building or wave it meets.
//   Torpedoes: down into the water, then their run under the waves.
// - maxRange(): how far this gun type can throw over flat water (best elevation it allows).
// - leadFor(): the enemy ship nearest to where the gun points, and where it will be after the flight time.
import * as THREE from 'three';
import { G, S, angDiff } from './state.js';
import { waveHeight } from './ocean.js';
import { groundHeight } from './islands.js';
import { PSPEC } from './weapons.js';
import { enemiesOf } from './ai.js';

const STEP = 0.08;                 // s per arc point
const LIFE = 12;                   // a shell's life (weapons.js addProjectile): no landing after that = out of reach
const TORP_STEP = 6, TORP_DEPTH = 0.75;     // the depth a torpedo runs at (weapons.js updateProjectiles)
const vD = new THREE.Vector3();

// the shot from `pos` with world velocity `vel`, fired from ship `s` (its own hull is ignored, like the real shell)
// → { pts, end, ship (hit hull or null), land, water, far (never came down), t (flight time) }
export function shotPath(s, T, pos, vel) {
  const grav = PSPEC[T.proj]?.grav ?? 9.8;
  const ships = G.ships.filter(o => o !== s && !o.gone && !o.sunk);
  const pts = [pos.clone()], p = pos.clone(), v = vel.clone();
  const res = { pts, end: null, ship: null, land: false, water: false, far: false, t: 0 };
  const hull = (a, b) => {                 // the first hull between a and b
    const len = a.distanceTo(b);
    if (len < 1e-6) return null;
    vD.subVectors(b, a).divideScalar(len);
    let best = null;
    for (const o of ships) {
      if (Math.hypot(o.x - a.x, o.z - a.z) > o.hl + o.hw + len + 2) continue;
      const r = o.raycast(a, vD, len);
      if (r && (!best || r.dist < best.dist)) best = r;
    }
    return best;
  };
  const n = Math.ceil(LIFE / STEP);
  let inWater = false;
  for (let i = 0; i < n && !inWater; i++) {
    const q = p.clone().addScaledVector(v, STEP);          // exact under constant gravity (no step error)
    q.y -= 0.5 * grav * STEP * STEP;
    v.y -= grav * STEP;
    res.t += STEP;
    const h = hull(p, q);
    if (h) { pts.push(h.point.clone()); res.ship = h.ship; res.end = h.point.clone(); return res; }
    const sea = waveHeight(q.x, q.z), gr = groundHeight(q.x, q.z, p.y);
    if (q.y < sea || q.y < gr) {
      const f = THREE.MathUtils.clamp((p.y - Math.max(sea, gr)) / Math.max(1e-6, p.y - q.y), 0, 1);
      q.lerpVectors(p, q, f);
      pts.push(q.clone()); p.copy(q);
      if (gr >= sea) { res.land = true; res.end = q.clone(); return res; }
      inWater = true;
      break;
    }
    pts.push(q.clone()); p.copy(q);
  }
  if (!inWater) { res.far = true; res.end = p.clone(); return res; }
  if (T.proj !== 'torpedo') { res.water = true; res.end = p.clone(); return res; }
  // the torpedo: straight on under the surface at its running speed until it meets a hull or the shore
  const hx = vel.x, hz = vel.z, hl = Math.hypot(hx, hz) || 1, run = PSPEC.torpedo.run || 24;
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  a.set(p.x, waveHeight(p.x, p.z) - TORP_DEPTH, p.z);
  for (let i = 0; res.t < 16 && i < 80; i++) {
    b.set(a.x + hx / hl * TORP_STEP, 0, a.z + hz / hl * TORP_STEP); b.y = waveHeight(b.x, b.z) - TORP_DEPTH;
    res.t += TORP_STEP / run;
    const h = hull(a, b);
    if (h) { pts.push(h.point.clone()); res.ship = h.ship; res.end = h.point.clone(); return res; }
    if (groundHeight(b.x, b.z, b.y) > b.y) { pts.push(b.clone()); res.land = true; res.end = b.clone(); return res; }
    pts.push(new THREE.Vector3(b.x, b.y + TORP_DEPTH, b.z));
    a.copy(b);
  }
  res.water = true; res.end = pts.at(-1).clone();
  return res;
}

// how far this gun type can reach over flat water (from 3 m up), at the best elevation it allows; cached
const RANGE = new Map();
export function maxRange(T) {
  if (RANGE.has(T)) return RANGE.get(T);
  let best = 0;
  if (T.proj === 'torpedo') best = (PSPEC.torpedo.run || 24) * 15;
  else {
    const g = PSPEC[T.proj]?.grav ?? 9.8, lo = T.pmin, hi = Math.max(lo, Math.min(T.pmax, 0.79)), dt = 0.02;
    for (let k = 0; k <= 30; k++) {
      const e = lo + (hi - lo) * k / 30;
      let x = 0, y = 3, vy = T.speed * Math.sin(e), t = 0;
      const vx = T.speed * Math.cos(e);
      while (t < LIFE && y >= 0) { vy -= g * dt; x += vx * dt; y += vy * dt; t += dt; }
      if (y < 0) best = Math.max(best, x);           // it has to come down before the shell's life runs out
    }
  }
  RANGE.set(T, best);
  return best;
}

// the time a shot of this gun takes to cover D metres (flat water; the mortar uses its high arc)
export function flightTime(T, D) {
  if (T.proj === 'torpedo') return D / T.speed;
  const g = PSPEC[T.proj]?.grav ?? 9.8, v = T.speed;
  const s2 = Math.min(1, D * g / (v * v));
  const e = T.proj === 'mortar' ? (Math.PI - Math.asin(s2)) / 2 : Math.asin(s2) / 2;
  return D / (v * Math.cos(e));
}

// the enemy ship closest to where the gun points (heading = world yaw of the barrel, atan2(x, z)), within reach
// → { ship, at (where it will be when the shot arrives, at the waterline), now, t, dist, inRange, moved } or null
const LEAD_CONE = 0.45;
export function leadFor(s, T, pos, heading) {
  const R = maxRange(T);
  let best = null, ba = LEAD_CONE;
  for (const o of enemiesOf(s)) {
    if (o.gone || o.sinking) continue;
    const dx = o.x - pos.x, dz = o.z - pos.z, d = Math.hypot(dx, dz);
    if (d < 12 || d > Math.max(R * 1.5, 120)) continue;
    const a = Math.abs(angDiff(Math.atan2(dx, dz), heading)) - Math.atan2(o.hl, d) * 0.5;   // big ships count a bit wider
    if (a < ba) { ba = a; best = o; }
  }
  if (!best) return null;
  const vt = best.velocity(new THREE.Vector3()), vo = s.velocity(new THREE.Vector3());
  const rx = vt.x - vo.x, rz = vt.z - vo.z;              // the shell keeps our ship's speed: aim in our own frame
  let t = 0;
  for (let i = 0; i < 4; i++) t = flightTime(T, Math.hypot(best.x + rx * t - pos.x, best.z + rz * t - pos.z));
  const at = new THREE.Vector3(best.x + vt.x * t, 0, best.z + vt.z * t);
  at.y = waveHeight(at.x, at.z);
  const dist = Math.hypot(best.x - pos.x, best.z - pos.z);
  return { ship: best, at, now: new THREE.Vector3(best.x, waveHeight(best.x, best.z), best.z), t, dist, inRange: dist <= R, moved: Math.hypot(vt.x, vt.z) * t };
}
export const isEnemyShip = (s, o) => !!o && enemiesOf(s).includes(o);
export const leadOn = () => S.aimHelp !== 'marker';

// ---------- the lead mark: a yellow diamond over the water where the target will be, a dashed line from the ship ----------
let mark = null, line = null;
function makeMark() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  x.strokeStyle = 'rgba(0,0,0,0.6)'; x.lineWidth = 9;
  const dia = () => { x.beginPath(); x.moveTo(32, 6); x.lineTo(58, 32); x.lineTo(32, 58); x.lineTo(6, 32); x.closePath(); };
  dia(); x.stroke();
  x.strokeStyle = '#ffd23a'; x.lineWidth = 5; dia(); x.stroke();
  x.fillStyle = '#ffd23a'; x.beginPath(); x.arc(32, 32, 5, 0, Math.PI * 2); x.fill();
  mark = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true }));
  mark.renderOrder = 11;
  line = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineDashedMaterial({ color: '#ffd23a', dashSize: 1.2, gapSize: 0.8, transparent: true, opacity: 0.8, depthTest: false }));
  line.renderOrder = 10; line.frustumCulled = false;
  G.scene.add(mark, line);
}
// show the lead (L from leadFor) as seen from the camera at `cam`; null hides it
export function showLead(L, cam) {
  if (!L || L.moved < 2.5) { if (mark) mark.visible = line.visible = false; return; }
  if (!mark || mark.parent !== G.scene) makeMark();
  mark.position.set(L.at.x, L.at.y + 1.2, L.at.z);
  mark.scale.setScalar(Math.max(1.2, cam.distanceTo(mark.position) * 0.035));
  mark.visible = true;
  const a = L.now.clone(), b = L.at.clone(); a.y += 0.6; b.y += 0.6;
  line.geometry.setFromPoints([a, b]); line.computeLineDistances(); line.visible = true;
}
export function hideLead() { if (mark) mark.visible = line.visible = false; }
