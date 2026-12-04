// One explosion: all layers driven from the physics (js/physics.js) by the blast's age t (game seconds).
// Layers: fireball, light, shock front (post pass), crater + scorch/glass, ejecta, fragments/embers,
// ground dust skirt behind the shock, smoke puffs or a mushroom cloud (vortex-ring cap + stem),
// fuel ground fire, and the sound + camera shake when the shock reaches the observer.
import * as THREE from 'three';
import * as P from './physics.js';
import { makeFireball } from './fx/fireball.js';
import { groundHeight } from './world.js';

const LUX_TO_SCENE = 3.2 / 1.0e5; // sun = 3.2 in scene units = 100,000 lux in reality
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const rnd = (a, b) => a + Math.random() * (b - a);

export class Explosion {
  // sys: { world, smoke, debris, sparks, craters, audio, lights (pool), quality, camera, onHeard }
  constructor(sys, item, pos) {
    this.sys = sys;
    this.item = item;
    const B = this.B = P.makeBlast(item);
    this.pos = pos.clone();      // burst point (ground level for surface bursts)
    this.gy = groundHeight(pos.x, pos.z);
    this.t = 0;
    this.heard = false;
    this.done = false;
    this.seed = Math.random() * 100;
    const q = this.q = sys.quality;
    this.size = Math.min(1, Math.max(0, Math.log10(Math.max(B.W, 0.001)) / 10.7)); // 0 (1 g) .. 1 (50 Mt)

    // fireball
    this.fb = makeFireball(sys.world, this.seed);
    const u = this.fb.material.uniforms;
    u.uTurb.value = B.kind === 'nuclear' ? 0.07 : B.kind === 'fuel' ? 0.32 : 0.2;
    this.fbAlive = true;

    // light from the pool
    this.light = sys.lights.acquire();

    // crater and ground marks
    // (none in or right next to the base: it is immune)
    if (!B.airburst && !(sys.noCrater && sys.noCrater(pos.x, pos.z, B.craterR))) this.crater = sys.craters.add(B, pos.x, pos.z, B.kind === 'nuclear' ? B.t2max * 3 : B.fbLife * 0.6);

    // cloud bookkeeping
    this.cs = P.cloudState(B, 0);
    this.drift = new THREE.Vector3();
    this.cap = [];      // { i, phi, psi, rho, s }
    this.stem = [];     // { i, y, phi, rho, s }
    this.capBudget = Math.round((B.kind === 'nuclear' ? 1100 : B.mushroom ? 340 : 0) * q);
    this.stemBudget = Math.round((B.kind === 'nuclear' ? 420 : B.mushroom && !B.airburst ? 120 : 0) * q);
    this.smokeBudget = B.mushroom ? 0 : Math.round(Math.min(70, 10 + 14 * Math.log10(1 + B.W * 10)) * q);
    this.smokeSpawned = 0;
    this.dustBudget = B.airburst ? 0 : Math.round((B.kind === 'nuclear' ? 520 : Math.min(160, 20 + 30 * Math.log10(1 + B.W))) * q);
    this.dustSpawned = 0;
    this.dustR = B.airburst ? 0 : Math.max(B.fbRmax * 1.2, P.radiusForPressure(B, B.kind === 'nuclear' ? 5 : 12));
    this.lastShockR = 0;

    if (B.kind === 'nuclear') {
      this.capWindow = [B.t2max * 1.2, B.t2max * 7 + 1];
      this.endT = this.cs ? B.riseTau * 3.5 + B.t2max * 10 : 60;
    } else {
      this.capWindow = [B.fbLife * 0.25, B.fbLife * 1.1];
      this.endT = B.mushroom ? B.riseTau * 3.2 + B.fbLife : B.fbLife * 3 + 2;
    }
    this.fireT = B.kind === 'fuel' ? 4 + Math.cbrt(B.fuelKg) * 0.8 : 0;

    this.spawnInstant();
  }

  // ---------- t = 0 ----------
  spawnInstant() {
    const { B, pos, q, sys } = this;
    // ejecta from the crater
    if (B.craterR > 0.15) {
      const n = Math.round(Math.min(280, 30 + 70 * Math.log10(1 + B.craterR * 4)) * q);
      const vs = Math.sqrt(9.81 * B.craterR);
      for (let k = 0; k < n; k++) {
        const a = Math.random() * Math.PI * 2;
        const x = B.craterR * rnd(0.15, 0.95);
        const v = vs * (1.1 + 3.2 * Math.random() ** 3);
        const el = rnd(0.55, 1.2);
        const burnt = Math.random() < 0.3;
        const sand = rnd(0.55, 0.85);
        sys.debris.spawn({
          x: pos.x + Math.cos(a) * x, y: this.gy + 0.1, z: pos.z + Math.sin(a) * x,
          vx: Math.cos(a) * Math.cos(el) * v, vy: Math.sin(el) * v, vz: Math.sin(a) * Math.cos(el) * v,
          size: Math.min(9, Math.max(0.035, B.craterR * 0.05 * rnd(0.3, 1.3))),
          color: burnt ? [0.16, 0.13, 0.1] : [sand, sand * 0.82, sand * 0.62],
        });
      }
    }
    // hot fragments and embers
    if (B.kind === 'he') {
      const cb = Math.cbrt(B.W);
      const n = Math.round(Math.min(400, 25 + 60 * Math.log10(1 + B.W)) * q);
      for (let k = 0; k < n; k++) {
        const dir = randDir(0.05);
        const v = this.item.frag ? rnd(500, 1500) : rnd(25, 140) * Math.min(3, 0.6 + cb * 0.3);
        sys.sparks.spawn({ x: pos.x, y: this.gy + 0.2, z: pos.z, vx: dir.x * v, vy: dir.y * v, vz: dir.z * v,
          r: 9, g: 4.2, b: 1.4, life: rnd(0.25, this.item.frag ? 1.3 : 0.9), drag: this.item.frag ? 2.5 : 3.5, len: this.item.frag ? 0.01 : 0.03, flicker: 0.1 });
      }
    } else if (B.kind === 'fuel') {
      const n = Math.round(Math.min(260, 50 + 40 * Math.log10(B.fuelKg)) * q);
      for (let k = 0; k < n; k++) {
        const dir = randDir(0.35);
        const v = rnd(6, 28) * Math.cbrt(B.fuelKg / 160);
        sys.sparks.spawn({ x: pos.x, y: this.gy + 0.5, z: pos.z, vx: dir.x * v, vy: dir.y * v, vz: dir.z * v,
          r: 5, g: 1.9, b: 0.35, life: rnd(1, 3.2), drag: 1.2, grav: 9.81, trail: 0.06, len: 0.04, flicker: 0.2 });
      }
    }
    // a quick ring of sand thrown out at ground level
    if (!B.airburst) {
      const n = Math.round(Math.min(40, 10 + 6 * Math.log10(1 + B.W)) * q);
      const R = B.fbRmax;
      for (let k = 0; k < n; k++) {
        const a = Math.random() * Math.PI * 2;
        const v = rnd(0.4, 1.2) * R / Math.max(B.fbLife, 0.2) * 2;
        sys.smoke.spawn({ x: pos.x + Math.cos(a) * R * 0.3, y: this.gy + R * 0.12, z: pos.z + Math.sin(a) * R * 0.3,
          vx: Math.cos(a) * v, vy: rnd(0.1, 0.5) * v, vz: Math.sin(a) * v,
          size: R * rnd(0.35, 0.6), grow: R * 0.25 / Math.max(B.fbLife, 0.3), life: rnd(4, 9) * (1 + this.size * 6),
          alpha: 0.6, r: 0.76, g: 0.64, b: 0.48, drag: 1.8, buoy: 0.1, shade: 0.25 });
      }
    }
  }

  // ---------- per frame ----------
  update(dt) {
    const { B, sys } = this;
    this.t += dt;
    const t = this.t;
    const fs = P.fireballState(B, t);
    const cs = this.cs = P.cloudState(B, t);

    // cloud drift with the wind at its height
    sys.world.windAt(cs.h, _w);
    this.drift.addScaledVector(_w, dt * Math.min(1, t / Math.max(B.riseTau, 1)));

    // ----- fireball -----
    if (this.fbAlive) {
      // the fireball sits on the ground (or at burst height), then lifts off and rises into the cap
      const lift = smooth01(t / (cs.tLift * 1.6 + 1e-3));
      const bh = B.item.burstHeight || 0;
      const base = B.airburst ? this.pos.y : this.gy;
      this.fb.position.set(this.pos.x + this.drift.x * lift, base + (cs.h - bh) * lift, this.pos.z + this.drift.z * lift);
      this.fb.scale.setScalar(Math.max(fs.R, 0.001));
      const u = this.fb.material.uniforms;
      u.uTime.value = t * (B.kind === 'nuclear' ? 0.4 : 1.6) / Math.max(1, Math.cbrt(B.fbRmax) * 0.25) + this.seed;
      u.uTemp.value = fs.T;
      u.uFlatten.value = Math.min(1, Math.max(0, (t - cs.tLift) / (B.riseTau * 0.35)));
      if (B.kind === 'nuclear') {
        u.uSoot.value = 0;
        u.uOpacity.value = smooth01((fs.T - 1300) / 1600);
      } else if (B.kind === 'fuel') {
        const f = t / B.fbLife;
        u.uSoot.value = Math.min(0.85, 0.25 + 0.45 * f);
        u.uOpacity.value = 1 - smooth01((f - 0.85) / 0.5);
      } else {
        const f = t / B.fbLife;
        u.uSoot.value = Math.min(0.92, f * 1.15);
        u.uOpacity.value = 1 - smooth01((f - 0.55) / 0.6);
      }
      if (t > 0.05 && u.uOpacity.value < 0.004) {
        this.fbAlive = false;
        sys.world.scene.remove(this.fb);
        this.fb.material.dispose();
      }
    }

    // ----- light -----
    const fbPos = this.fbAlive ? this.fb.position : _v.set(this.pos.x, this.gy + cs.h, this.pos.z);
    const cd = P.luminousIntensity(B, t);
    if (this.light) {
      const rgb = P.blackbodyRGB(Math.max(fs.T, 1000));
      this.light.color.setRGB(rgb[0] ** 2.2, rgb[1] ** 2.2, rgb[2] ** 2.2);
      this.light.intensity = cd * LUX_TO_SCENE;
      this.light.position.copy(fbPos);
      if (fbPos === this.fb.position) this.light.position.y += fs.R * 0.3;
      if (t > 1 && cd * LUX_TO_SCENE < 1e-4 && !this.fbAlive) { sys.lights.release(this.light); this.light = null; }
    }
    this.cd = cd;
    this.fbPos = fbPos;

    // ----- shock front -----
    const rS = P.shockRadius(B, t);
    this.shockR = rS;
    this.shockPs = P.overpressureAt(B, rS);
    // the observer
    const cam = sys.camera.position;
    const dist = Math.max(0.5, cam.distanceTo(this.pos));
    this.camDist = dist;
    if (!this.heard && rS >= dist) {
      this.heard = true;
      const ps = P.overpressureAt(B, dist);
      const td = P.positivePhaseAt(B, dist);
      sys.onHeard(this, { ps, td, dist, size: this.size, kind: B.kind });
    }

    // ----- dust skirt riding behind the shock -----
    if (this.dustSpawned < this.dustBudget && rS > B.fbRmax * 0.5) {
      const r0 = this.lastShockR, r1 = Math.min(rS, this.dustR);
      if (r1 > r0) {
        const want = Math.round(this.dustBudget * (r1 * r1) / (this.dustR * this.dustR)) - this.dustSpawned;
        const n = Math.min(want, 80);
        for (let k = 0; k < n; k++) {
          const r = rnd(r0, r1), a = Math.random() * Math.PI * 2;
          const ps = P.overpressureAt(B, r);
          const wv = P.blastWind(ps) * 0.12;
          const sz = Math.max(0.4, Math.min(r * 0.22, B.fbRmax * 1.6)) * rnd(0.7, 1.3);
          const x = this.pos.x + Math.cos(a) * r, z = this.pos.z + Math.sin(a) * r;
          sys.smoke.spawn({ x, y: groundHeight(x, z) + sz * 0.3, z,
            vx: Math.cos(a) * wv, vy: wv * 0.08, vz: Math.sin(a) * wv,
            size: sz, grow: sz * 0.05 + 0.1, life: (B.kind === 'nuclear' ? rnd(90, 200) : rnd(6, 16) * (1 + this.size * 3)),
            alpha: B.kind === 'nuclear' ? 0.55 : 0.5, fadeIn: Math.min(1.5, 0.15 + this.size),
            r: 0.78, g: 0.67, b: 0.52, drag: 0.5, buoy: 0.02, shade: 0.2 });
          this.dustSpawned++;
        }
      }
      this.lastShockR = rS;
    }

    // ----- smoke (small blasts) -----
    if (this.smokeSpawned < this.smokeBudget) {
      const f = (t - B.fbLife * 0.12) / (B.fbLife * 1.0);
      if (f > 0) {
        const want = Math.min(this.smokeBudget, Math.ceil(this.smokeBudget * Math.min(1, f))) - this.smokeSpawned;
        for (let k = 0; k < want; k++) { this.spawnSmokePuff(fs); this.smokeSpawned++; }
      }
    }

    // ----- mushroom: cap -----
    if (this.capBudget) this.updateCap(dt, t, fs, cs);
    if (this.stemBudget) this.updateStem(dt, t, cs);

    // ----- fuel ground fire -----
    if (this.fireT > 0 && t < this.fireT && t > B.fbLife * 0.5) {
      const n = Math.min(6, Math.round(28 * dt * this.q + Math.random()));
      const R = B.fbRmax * 0.32 * (1 - t / this.fireT * 0.5);
      for (let k = 0; k < n; k++) {
        const a = Math.random() * Math.PI * 2, r = R * Math.sqrt(Math.random());
        const x = this.pos.x + Math.cos(a) * r, z = this.pos.z + Math.sin(a) * r;
        const sz = R * rnd(0.25, 0.5);
        sys.smoke.spawn({ x, y: this.gy + sz * 0.4, z, vx: 0, vy: rnd(2, 5) * Math.cbrt(B.fuelKg / 160), vz: 0,
          size: sz, grow: sz * 0.8, life: rnd(1.2, 2.4), alpha: 0.9, fadeIn: 0.05,
          r: 0.05, g: 0.045, b: 0.04, heat: rnd(1250, 1450), heatK: 1.6, drag: 0.8, buoy: 3, spin: 1.2, shade: 0.3 });
      }
    }

    // ----- the end -----
    if (t > this.endT && !this.fbAlive && !this.light) this.finish();
  }

  spawnSmokePuff(fs) {
    const { B, sys } = this;
    const R = Math.max(fs.R, B.fbRmax * 0.4);
    const dir = randDir(0.1);
    const c = this.fbAlive ? this.fb.position : _v.set(this.pos.x, this.gy + R * 0.5, this.pos.z);
    const dark = B.kind === 'he' ? rnd(0.05, 0.12) : 0.05;
    const dusty = Math.random() < 0.35 && !B.airburst;
    const life = Math.min(70, 7 + 5 * Math.cbrt(B.W)) * rnd(0.7, 1.3);
    sys.smoke.spawn({
      x: c.x + dir.x * R * 0.6, y: Math.max(c.y + dir.y * R * 0.6, this.gy + R * 0.2), z: c.z + dir.z * R * 0.6,
      vx: dir.x * R * 0.8, vy: B.riseV * rnd(0.6, 1.2) + dir.y * R * 0.5, vz: dir.z * R * 0.8,
      size: R * rnd(0.45, 0.8), grow: R * rnd(0.15, 0.35), life, alpha: dusty ? 0.6 : 0.85,
      r: dusty ? 0.6 : dark, g: dusty ? 0.5 : dark * 0.95, b: dusty ? 0.38 : dark * 0.9,
      heat: dusty ? 0 : fs.T * 0.75, heatK: 3 / Math.max(B.fbLife, 0.1), drag: 1.0, buoy: B.riseV * 0.25, shade: 0.35,
    });
  }

  updateCap(dt, t, fs, cs) {
    const { B, sys } = this;
    const sm = sys.smoke;
    const [w0, w1] = this.capWindow;
    // spawn into the ring while the fireball turns into the cloud
    if (this.cap.length < this.capBudget && t > w0) {
      const want = Math.min(this.capBudget, Math.ceil(this.capBudget * Math.min(1, (t - w0) / (w1 - w0)))) - this.cap.length;
      for (let k = 0; k < want; k++) {
        const nuc = B.kind === 'nuclear';
        const i = sm.spawn({ x: this.pos.x, y: this.gy + cs.h, z: this.pos.z, size: 1, life: 1e7, alpha: nuc ? 0.9 : 0.92,
          r: 0.5, g: 0.3, b: 0.2, heat: Math.max(fs.T * rnd(0.75, 1.0), nuc ? 1800 : 1200),
          heatK: nuc ? 1.6 / Math.max(B.t2max * 25, 3) : 2.2 / Math.max(B.fbLife, 0.2), held: true, fadeIn: nuc ? 0.4 + B.t2max : 0.15, spin: 0.08 });
        if (i < 0) break;
        this.cap.push({ i, phi: Math.random() * Math.PI * 2, psi: Math.random() * Math.PI * 2, rho: Math.sqrt(Math.random()) * 0.95 + 0.05, s: rnd(0.55, 1.1) });
      }
    }
    if (!this.cap.length) return;
    const a = cs.capR * 0.55, b = cs.capR * 0.5;
    const omega = 1.15 * cs.vRise / Math.max(b, 0.1) + 0.12 / Math.max(1, Math.sqrt(b));
    const cx = this.pos.x + this.drift.x, cz = this.pos.z + this.drift.z, cy = this.gy + cs.h;
    const k = cs.k;
    const nuc = B.kind === 'nuclear';
    for (const p of this.cap) {
      const i = p.i;
      p.psi -= omega * dt * (0.55 + 0.6 * p.rho);
      const cp = Math.cos(p.psi), sp = Math.sin(p.psi);
      const rr = a + p.rho * b * cp;
      sm.px[i] = cx + Math.cos(p.phi) * rr;
      sm.pz[i] = cz + Math.sin(p.phi) * rr;
      sm.py[i] = cy + p.rho * b * sp * 0.72;
      sm.size[i] = b * p.s * 1.05;
      sm.shade[i] = Math.min(1, Math.max(0, 0.32 - 0.5 * p.rho * sp + 0.15 * (1 - p.rho)));
      // colour: hot brown-red early, then dust and condensation whiten the top
      const top = sp * 0.5 + 0.5;
      if (nuc) {
        const w = smooth01(k * 1.6) * (0.55 + 0.45 * top);
        sm.cr[i] = mix(0.46, 0.86, w); sm.cg[i] = mix(0.27, 0.82, w); sm.cb[i] = mix(0.18, 0.78, w);
      } else if (B.kind === 'fuel') {
        sm.cr[i] = mix(0.05, 0.16, k); sm.cg[i] = mix(0.045, 0.15, k); sm.cb[i] = mix(0.04, 0.14, k);
      } else {
        sm.cr[i] = mix(0.08, 0.3, k * (0.6 + 0.4 * top)); sm.cg[i] = mix(0.075, 0.27, k); sm.cb[i] = mix(0.07, 0.24, k);
      }
    }
  }

  updateStem(dt, t, cs) {
    const { B, sys } = this;
    const sm = sys.smoke;
    const start = cs.tLift + (B.kind === 'nuclear' ? B.t2max * 4 : B.fbLife * 0.3);
    const feedEnd = start + B.riseTau * 1.4;
    if (t > start && this.stem.length < this.stemBudget) {
      const want = Math.min(this.stemBudget, Math.ceil(this.stemBudget * Math.min(1, (t - start) / (B.riseTau * 0.5)))) - this.stem.length;
      for (let k = 0; k < want; k++) {
        const i = sm.spawn({ x: this.pos.x, y: this.gy, z: this.pos.z, size: 1, life: 1e7, alpha: 0.82,
          r: 0.72, g: 0.6, b: 0.45, held: true, fadeIn: 1.2, spin: 0.1 });
        if (i < 0) break;
        this.stem.push({ i, y: Math.random() * cs.h * 0.3, phi: Math.random() * Math.PI * 2, rho: Math.sqrt(Math.random()), s: rnd(0.7, 1.3) });
      }
    }
    if (!this.stem.length) return;
    const rs = cs.capR * (B.kind === 'nuclear' ? 0.17 : 0.24);
    const top = cs.h - cs.capR * 0.3;
    const up = cs.vRise * 1.5 + top * 0.02 / Math.max(1, B.riseTau * 0.05);
    for (const p of this.stem) {
      const i = p.i;
      p.y += up * dt * (0.7 + 0.6 * p.s);
      if (p.y > top) {
        if (t < feedEnd) { p.y = Math.random() * top * 0.08; p.phi = Math.random() * Math.PI * 2; }
        else p.y = top;
      }
      p.phi += dt * 0.15;
      const h = p.y / Math.max(top, 1);
      // wide dusty base, narrow neck, flaring into the cap
      const width = rs * (0.75 + 1.6 * Math.exp(-h * 9) + 0.9 * Math.pow(h, 6));
      const r = width * p.rho;
      sm.px[i] = this.pos.x + this.drift.x * h + Math.cos(p.phi) * r;
      sm.pz[i] = this.pos.z + this.drift.z * h + Math.sin(p.phi) * r;
      sm.py[i] = this.gy + p.y;
      sm.size[i] = rs * p.s * (0.9 + 0.8 * Math.exp(-h * 6));
      sm.shade[i] = 0.25 + 0.3 * p.rho;
      const lw = smooth01(h * 1.2);
      sm.cr[i] = mix(0.74, 0.8, lw); sm.cg[i] = mix(0.62, 0.74, lw); sm.cb[i] = mix(0.47, 0.66, lw);
    }
  }

  finish() {
    if (this.done) return;
    this.done = true;
    const sm = this.sys.smoke;
    const nuc = this.B.kind === 'nuclear';
    for (const p of this.cap.concat(this.stem)) {
      if (!sm.alive[p.i]) continue;
      sm.held[p.i] = 0;
      sm.vx[p.i] = sm.vy[p.i] = sm.vz[p.i] = 0;
      sm.buoy[p.i] = 0;
      sm.drag[p.i] = 0.05;
      sm.grow[p.i] = sm.size[p.i] * 0.004;
      sm.life[p.i] = sm.age[p.i] + (nuc ? rnd(150, 320) : rnd(20, 45));
    }
    this.cap.length = 0; this.stem.length = 0;
    if (this.light) { this.sys.lights.release(this.light); this.light = null; }
    if (this.fbAlive) { this.sys.world.scene.remove(this.fb); this.fb.material.dispose(); this.fbAlive = false; }
  }

  dispose() { this.finish(); }
}

function randDir(minUp) {
  const a = Math.random() * Math.PI * 2;
  const y = minUp + Math.random() * (1 - minUp);
  const r = Math.sqrt(1 - y * y);
  return { x: Math.cos(a) * r, y, z: Math.sin(a) * r };
}
function smooth01(x) { x = Math.min(Math.max(x, 0), 1); return x * x * (3 - 2 * x); }
function mix(a, b, t) { return a + (b - a) * t; }
