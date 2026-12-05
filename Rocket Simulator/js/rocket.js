// Rocket flight: thrust along the body axis (rail, then gravity turn), quadratic drag in air that thins
// with altitude, gravity. The same integrator predicts the path before launch, so the predicted impact
// and the real one match. On impact the payload explodes as a normal surface burst.
import * as THREE from 'three';
import { groundHeight } from './world.js';

export const STEP = 0.02;          // fixed integration step (s)
const SCALE_H = 8500;              // air density scale height (m)

// state: { p: Vector3, v: Vector3, dir0: Vector3, t, travelled }
const _ax = new THREE.Vector3();
function stepState(s, spec, h) {
  const v = s.v;
  const speed = v.length();
  const ax = _ax.set(0, 0, 0);
  if (s.t < spec.burn) {
    // on the rail and through a short guided boost the thrust holds the launch line,
    // then the rocket follows its own velocity (gravity turn)
    const guided = s.travelled < spec.len * 1.5 || speed < 15 || s.t < Math.min(spec.burn * 0.3, 4);
    if (guided) ax.addScaledVector(s.dir0, spec.accel);
    else ax.addScaledVector(v, spec.accel / speed);
  }
  const rho = Math.exp(-Math.max(s.p.y, 0) / SCALE_H);
  if (speed > 0) ax.addScaledVector(v, -spec.drag * rho * speed);
  ax.y -= 9.81;
  v.addScaledVector(ax, h);
  s.p.addScaledVector(v, h);
  s.travelled += v.length() * h;
  s.t += h;
}

export function launchDir(yaw, elevDeg) {
  const e = THREE.MathUtils.degToRad(elevDeg);
  return new THREE.Vector3(-Math.sin(yaw) * Math.cos(e), Math.sin(e), -Math.cos(yaw) * Math.cos(e)).normalize();
}

// Where the rocket's middle sits on its rail (matches poseRocket in models.js)
export function launchStart(spec, groundPos, yaw, elev) {
  return groundPos.clone().add(new THREE.Vector3(0, spec.len * 0.15 + 0.05, 0)).addScaledVector(launchDir(yaw, elev), spec.len * 0.5);
}

// Predict the whole flight from the rail. Returns { points (every 0.25 s), impact, time, apex }
// hob: airburst fuse height above the ground (0 = impact fuse)
export function predictFlight(spec, groundPos, yaw, elev, hob = 0) {
  const s = { p: launchStart(spec, groundPos, yaw, elev), v: new THREE.Vector3(), dir0: launchDir(yaw, elev), t: 0, travelled: 0 };
  const points = [s.p.clone()];
  let apex = s.p.y, every = 0;
  for (let i = 0; i < 40000; i++) {
    stepState(s, spec, STEP);
    apex = Math.max(apex, s.p.y);
    every += STEP;
    if (every >= 0.25) { every = 0; points.push(s.p.clone()); }
    if (fuseDue(s, hob)) break;
  }
  points.push(s.p.clone());
  return { points, impact: s.p.clone(), time: s.t, apex };
}

// The fuse: the ground (impact), or on the way down at hob metres above it (airburst; one that never
// climbs that high goes off right after its apex). Puts an impact on the ground surface.
function fuseDue(s, hob) {
  if (s.t <= 0.3 || s.p.y >= 4000 + hob) return false;
  const g = groundHeight(s.p.x, s.p.z);
  if (s.p.y <= g) { s.p.y = g; return true; }
  if (!(hob > 0 && s.t > 1 && s.v.y < 0 && s.p.y - g <= hob)) return false;
  // back up along the path to the exact burst height (a fast warhead drops several metres a step)
  s.p.addScaledVector(s.v, -Math.min(STEP, (hob - (s.p.y - g)) / -s.v.y));
  return true;
}

// Airburst height for a warhead: about the height that spreads the blast widest
// (~200 m per cube root of a kiloton), never under 15 m so it is clearly in the air
export function burstHeightFor(yieldKg) { return Math.round(Math.max(15, 2 * Math.cbrt(yieldKg || 1))); }

export class Rocket {
  // body: the rocket's mesh (already in the scene), nozzle at its local -Z end; hob: airburst height (0 = impact)
  constructor(sys, item, groundPos, yaw, elev, body, onImpact, hob = 0) {
    this.hob = hob;
    this.sys = sys; this.item = item; this.spec = item.rocket;
    this.body = body;
    this.onImpact = onImpact;
    this.s = { p: launchStart(this.spec, groundPos, yaw, elev), v: new THREE.Vector3(), dir0: launchDir(yaw, elev), t: 0, travelled: 0 };
    this.acc = 0;
    this.done = false;
    this.smokeT = 0;
    this.light = sys.lights.acquire();
    this.pos = this.s.p;
    // flame: an additive glowing cone behind the nozzle
    const r = this.spec.r;
    const fg = new THREE.ConeGeometry(r * 0.9, this.spec.len * 0.6, 12, 1, true);
    fg.rotateX(-Math.PI / 2);
    fg.translate(0, 0, -this.spec.len * 0.5 - this.spec.len * 0.3);
    this.flame = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 2.6, 0.7), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    body.add(this.flame);
    const d = sys.camera.position.distanceTo(this.s.p);
    sys.later(d / 343, () => sys.audio.roar(sys.camera.position.distanceTo(this.s.p), this.spec.burn, Math.min(1, this.spec.len / 11)));
    this._q = new THREE.Quaternion();
  }

  update(dt) {
    if (this.done) return;
    const spec = this.spec, s = this.s, sys = this.sys;
    this.acc += dt;
    let n = 0;
    while (this.acc >= STEP && n < 3000) {
      this.acc -= STEP; n++;
      stepState(s, spec, STEP);
      // (a backup timer: no flight lasts 15 minutes, the warhead always goes off)
      if (fuseDue(s, this.hob) || s.t > 900) { this.impact(); return; }
    }
    // orient the body along its velocity (or the rail at first)
    const speed = s.v.length();
    const fwd = speed > 2 ? s.v.clone().divideScalar(speed) : s.dir0;
    this._q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), fwd);
    this.body.quaternion.copy(this._q);
    this.body.position.copy(s.p);
    // The flame stays lit the whole flight (after the burn it is a smaller tracer glow), and it is drawn
    // bigger with distance so even a model rocket stays a bright spot from the bunker
    const burning = s.t < spec.burn;
    const camD = sys.camera.position.distanceTo(s.p);
    const big = Math.max(1, camD * 0.012 / (spec.len * 0.6));
    const f = (burning ? 1 : 0.55) * big;
    this.flame.visible = true;
    this.flame.scale.set(f, f, f * (0.8 + Math.random() * 0.4));
    const nozzle = s.p.clone().addScaledVector(fwd, -spec.len * 0.5);
    this.smokeT += dt;
    if (burning) {
      // exhaust smoke trail
      const every = Math.max(0.015, 0.05 / Math.max(1, speed / 150));
      while (this.smokeT > every) {
        this.smokeT -= every;
        const sz = spec.r * 6 + speed * 0.01;
        sys.smoke.spawn({ x: nozzle.x, y: nozzle.y, z: nozzle.z, vx: -fwd.x * 6, vy: -fwd.y * 6 + 0.5, vz: -fwd.z * 6,
          size: sz, grow: sz * 0.6, life: 8 + spec.len * 2, alpha: 0.55, fadeIn: 0.05,
          r: 0.82, g: 0.8, b: 0.77, heat: 1500, heatK: 6, drag: 1.2, buoy: 0.15, shade: 0.15 });
      }
    } else {
      // tracer: a thin smoke line behind the glow
      while (this.smokeT > 0.05) {
        this.smokeT -= 0.05;
        const sz = Math.max(0.3, spec.r * 4);
        sys.smoke.spawn({ x: nozzle.x, y: nozzle.y, z: nozzle.z, vx: 0, vy: 0.3, vz: 0, size: sz, grow: sz * 0.8, life: 5, alpha: 0.35, fadeIn: 0.05,
          r: 0.9, g: 0.88, b: 0.85, drag: 1.5, buoy: 0.05, shade: 0.1 });
      }
    }
    for (let k = 0; k < (burning ? 4 : 1); k++) {
      sys.sparks.spawn({ x: nozzle.x, y: nozzle.y, z: nozzle.z,
        vx: -fwd.x * 40 + (Math.random() - 0.5) * 12, vy: -fwd.y * 40 + (Math.random() - 0.5) * 12, vz: -fwd.z * 40 + (Math.random() - 0.5) * 12,
        r: 8, g: 3.5, b: 1, life: 0.15 + Math.random() * 0.25, drag: 3, grav: 2, len: 0.02 });
    }
    if (this.light) {
      this.light.position.copy(nozzle);
      this.light.color.setRGB(1, 0.55, 0.2);
      this.light.intensity = spec.glow * (burning ? 1 : 0.25) * (0.85 + Math.random() * 0.3) * 3.2e-5;
    }
  }

  dispose() {
    this.done = true;
    if (this.light) { this.sys.lights.release(this.light); this.light = null; }
    this.body.parent?.remove(this.body);
  }
  impact() {
    this.done = true;
    if (this.light) { this.sys.lights.release(this.light); this.light = null; }
    this.body.parent?.remove(this.body);
    this.onImpact(this.s.p.clone());
  }
}