// Fireworks: a fountain, a bottle rocket, aerial shells (peony, willow) and a crackling cake.
// Stars are spark particles with drag and gravity; bursts use the same blast physics for their bang,
// and every sound arrives after distance / speed of sound.
import * as THREE from 'three';
import * as P from './physics.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const PALETTE = [
  [9, 0.7, 0.35],   // strontium red
  [0.8, 7, 1.2],    // barium green
  [0.7, 1.4, 9],    // copper blue
  [6, 1, 7],        // purple
  [8, 8, 7.5],      // magnesium white
  [8, 3.6, 0.6],    // sodium gold
];

export class Firework {
  constructor(sys, item, pos) {
    this.sys = sys; this.item = item;
    this.pos = pos.clone();
    this.t = 0;
    this.done = false;
    this.shells = [];
    this.lightT = 0;
    this.light = null;
    this.q = sys.quality;
    const fw = item.fw;
    this.fw = fw;
    this.B = P.makeBlast({ ...item, burstHeight: item.burstHeight || 1 });
    if (fw === 'fountain') { this.dur = 6.5; this.later(0, d => sys.audio.hiss(d, 6.3)); }
    else if (fw === 'rocket') this.launch({ type: 'rocket', vy: 8, thrust: 34, burn: 1.1, fuse: 2.0, drift: 0.15 });
    else if (fw === 'peony' || fw === 'willow') this.mortar(fw, item.burstHeight);
    else if (fw === 'cake') { this.cakeShots = 12; this.cakeT = 0; }
    this.endT = fw === 'fountain' ? 9 : fw === 'cake' ? 12 : 10;
  }

  // play a sound when it reaches the camera
  later(delayExtra, fn, at = this.pos) {
    const d = this.sys.camera.position.distanceTo(at);
    this.sys.later(delayExtra + d / P.C0, () => fn(d));
  }

  mortar(type, h) {
    const v0 = Math.sqrt(2 * 9.81 * h) * 1.08;
    this.launch({ type, vy: v0, fuse: v0 / 9.81 * 0.98, drift: 0.04 });
    this.later(0, d => this.sys.audio.thump(d));
  }

  launch(o) {
    const a = Math.random() * Math.PI * 2;
    this.shells.push({ x: this.pos.x, y: this.pos.y + 0.3, z: this.pos.z,
      vx: Math.cos(a) * o.drift * o.vy * 0.3, vy: o.vy, vz: Math.sin(a) * o.drift * o.vy * 0.3,
      type: o.type, age: 0, fuse: o.fuse, thrust: o.thrust || 0, burn: o.burn || 0, trailAcc: 0 });
    if (o.type === 'rocket') this.later(0, d => this.sys.audio.whistle(d, 1.6));
  }

  flash(x, y, z, cd, rgb, dur) {
    const L = this.light || (this.light = this.sys.lights.acquire());
    if (!L) return;
    L.position.set(x, y, z);
    L.color.setRGB(rgb[0], rgb[1], rgb[2]).multiplyScalar(1 / Math.max(rgb[0], rgb[1], rgb[2]));
    this.lightCd = cd; this.lightT = dur; this.lightDur = dur;
  }

  burst(s) {
    const { sparks, smoke, audio } = this.sys;
    const q = this.q;
    let col = PALETTE[Math.floor(Math.random() * PALETTE.length)];
    let n, v, life, drag, grav, trail = 0, flicker = 0.04, len = 0.03;
    if (s.type === 'willow') { col = [6.5, 3.2, 0.7]; n = 170; v = 36; life = 4.2; drag = 1.7; grav = 3.2; trail = 0.035; flicker = 0.08; len = 0.02; }
    else if (s.type === 'peony') { n = 130; v = 30; life = 1.9; drag = 1.15; grav = 4.5; }
    else if (s.type === 'rocket') { n = 45; v = 16; life = 1.0; drag = 1.6; grav = 5; }
    else { col = [7, 4, 1]; n = 55; v = 20; life = 0.9; drag = 2.2; grav = 5; flicker = 0.65; } // cake comet: crackle
    n = Math.round(n * q);
    for (let k = 0; k < n; k++) {
      // even-ish sphere (golden spiral) with jitter, like stars packed in a shell
      const yv = 1 - 2 * (k + 0.5) / n, r = Math.sqrt(1 - yv * yv), th = k * 2.39996 + Math.random() * 0.2;
      const sp = v * rnd(0.88, 1.08);
      sparks.spawn({ x: s.x, y: s.y, z: s.z, vx: Math.cos(th) * r * sp + s.vx, vy: yv * sp + s.vy * 0.3, vz: Math.sin(th) * r * sp + s.vz,
        r: col[0], g: col[1], b: col[2], life: life * rnd(0.8, 1.15), drag, grav, trail, flicker, len });
    }
    // two-colour peony: an inner pistil
    if (s.type === 'peony') {
      const c2 = PALETTE[Math.floor(Math.random() * PALETTE.length)];
      for (let k = 0; k < 40 * q; k++) {
        const d = randDir();
        sparks.spawn({ x: s.x, y: s.y, z: s.z, vx: d.x * 12, vy: d.y * 12, vz: d.z * 12, r: c2[0], g: c2[1], b: c2[2], life: 1.4, drag: 1.4, grav: 4, flicker: 0.05 });
      }
    }
    // powder smoke left hanging in the air
    const ps = s.type === 'willow' ? 9 : s.type === 'peony' ? 7 : 3;
    for (let k = 0; k < ps; k++) {
      const d = randDir();
      smoke.spawn({ x: s.x + d.x * 2, y: s.y + d.y * 2, z: s.z + d.z * 2, vx: d.x * 4, vy: d.y * 4, vz: d.z * 4,
        size: rnd(3, 6) * (s.type === 'willow' ? 1.6 : 1), grow: 0.8, life: rnd(14, 26), alpha: 0.35, fadeIn: 0.4,
        r: 0.78, g: 0.78, b: 0.8, drag: 1.2, buoy: 0.05, shade: 0.1 });
    }
    // light and sound
    const lc = col.map(c => c / Math.max(...col));
    this.flash(s.x, s.y, s.z, s.type === 'willow' ? 4e6 : s.type === 'rocket' ? 2e5 : 1.5e6, lc, s.type === 'willow' ? 1.2 : 0.6);
    const at = new THREE.Vector3(s.x, s.y, s.z);
    this.later(0, d => {
      const B = this.B;
      audio.blast({ ps: P.overpressureAt(B, Math.max(d, 1)), dist: d, td: P.positivePhaseAt(B, Math.max(d, 1)), size: 0.05, kind: 'he' });
      if (s.type === 'cake' || s.type === 'willow') audio.crackle(d, s.type === 'willow' ? 2.5 : 1.1, s.type === 'willow' ? 30 : 45);
    }, at);
    if (s.type === 'cake') this.later(0.55, d => audio.crackle(d, 0.8, 30), at);
  }

  update(dt) {
    const { sparks, smoke } = this.sys;
    this.t += dt;
    const t = this.t;
    // fountain spray
    if (this.fw === 'fountain' && t < this.dur) {
      const ramp = Math.min(1, t / 0.6) * (t > this.dur - 1 ? (this.dur - t) : 1);
      const n = Math.round(240 * dt * this.q * ramp + Math.random());
      for (let k = 0; k < n; k++) {
        const a = Math.random() * Math.PI * 2, c = rnd(0, 0.32);
        const v = rnd(8, 15) * (0.7 + 0.3 * ramp);
        sparks.spawn({ x: this.pos.x, y: this.pos.y + 0.35, z: this.pos.z, vx: Math.cos(a) * Math.sin(c) * v, vy: Math.cos(c) * v, vz: Math.sin(a) * Math.sin(c) * v,
          r: 7, g: 3.6, b: 0.9, life: rnd(0.7, 1.5), drag: 0.9, grav: 9.81, flicker: 0.12, len: 0.03 });
      }
      if (Math.random() < dt * 5) smoke.spawn({ x: this.pos.x, y: this.pos.y + 0.8, z: this.pos.z, vy: 1.2, size: 1.2, grow: 0.7, life: 10, alpha: 0.3, r: 0.8, g: 0.8, b: 0.8, drag: 0.8, buoy: 0.2 });
      this.flash(this.pos.x, this.pos.y + 1, this.pos.z, 900 * ramp, [1, 0.6, 0.25], 0.1);
    }
    // cake: shots in a fan
    if (this.fw === 'cake' && this.cakeShots > 0) {
      this.cakeT -= dt;
      if (this.cakeT <= 0) {
        this.cakeT = 0.42;
        const k = 12 - this.cakeShots;
        this.cakeShots--;
        const ang = ((k % 6) - 2.5) * 0.12;
        const v = rnd(30, 36);
        this.shells.push({ x: this.pos.x, y: this.pos.y + 0.4, z: this.pos.z, vx: Math.sin(ang) * v, vy: Math.cos(ang) * v, vz: 0,
          type: 'cake', age: 0, fuse: rnd(1.9, 2.4), thrust: 0, burn: 0, trailAcc: 0 });
        this.later(0, d => this.sys.audio.thump(d));
      }
    }
    // shells in flight
    for (const s of this.shells) {
      if (s.dead) continue;
      s.age += dt;
      const k = Math.exp(-0.05 * dt);
      s.vx *= k; s.vz *= k;
      s.vy = s.vy * k - 9.81 * dt + (s.age < s.burn ? s.thrust * dt : 0);
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      // rising trail: every shell climbs with a bright comet tail (v1.2: shells had only faint embers),
      // and a thin smoke line marks the way up
      s.trailAcc += dt;
      const every = 0.008;
      while (s.trailAcc > every) {
        s.trailAcc -= every;
        const hot = s.type === 'rocket' && s.age < s.burn;
        const shell = s.type === 'peony' || s.type === 'willow';
        sparks.spawn({ x: s.x, y: s.y, z: s.z, vx: rnd(-1, 1) + (hot ? 0 : s.vx * 0.1), vy: hot ? -12 : rnd(-1.5, 0.5), vz: rnd(-1, 1),
          r: hot ? 8 : 7, g: hot ? 4 : 3.6, b: hot ? 1.5 : 0.9, life: shell ? rnd(0.5, 1.1) : rnd(0.25, 0.6), drag: 2.5, grav: 3, len: shell ? 0.05 : 0.02, flicker: shell ? 0.1 : 0 });
      }
      s.smokeAcc = (s.smokeAcc || 0) + dt;
      while (s.smokeAcc > 0.06) {
        s.smokeAcc -= 0.06;
        smoke.spawn({ x: s.x, y: s.y, z: s.z, vx: 0, vy: 0.2, vz: 0, size: 0.6, grow: 0.6, life: 6, alpha: 0.25, fadeIn: 0.05, r: 0.85, g: 0.84, b: 0.82, drag: 1.5, buoy: 0.05, shade: 0.1 });
      }
      if (s.age >= s.fuse) { s.dead = true; this.burst(s); }
    }
    // light decay
    if (this.light) {
      this.lightT -= dt;
      const f = Math.max(0, this.lightT / this.lightDur);
      this.light.intensity = this.lightCd * f * f * 3.2e-5;
      if (this.lightT <= 0 && this.t > 1 && this.fw !== 'fountain') { this.sys.lights.release(this.light); this.light = null; }
    }
    if (t > this.endT && this.shells.every(s => s.dead) && !(this.cakeShots > 0)) this.finish();
  }

  finish() {
    if (this.done) return;
    this.done = true;
    if (this.light) { this.sys.lights.release(this.light); this.light = null; }
  }
  dispose() { this.finish(); }
}

function randDir() {
  const y = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - y * y);
  return { x: Math.cos(a) * r, y, z: Math.sin(a) * r };
}
