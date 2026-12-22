// First-person arms and the items in your hands (design 20.5 player arms: idle sway, walk bob, swing, throw,
// pick up). Drawn in their own scene after the world's depth is cleared, so held items never sink into shelves.
import * as THREE from 'three';
import { ITEMS } from '../data/items.js';
import { ItemPool } from '../world/stockview.js';
import { SET } from '../core/settings.js';

const SKIN = 0xd8a483, SLEEVE = 0x4d5a4f, CUFF = 0xffd21f;
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();

function arm() {
  const g = new THREE.Group();
  const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.34), new THREE.MeshStandardMaterial({ color: SLEEVE, roughness: 0.85 }));
  sleeve.position.z = 0.2;
  const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.094, 0.094, 0.03), new THREE.MeshStandardMaterial({ color: CUFF, roughness: 0.7 }));
  cuff.position.z = 0.03;
  const hand = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.1), new THREE.MeshStandardMaterial({ color: SKIN, roughness: 0.7 }));
  hand.position.z = -0.04;
  const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.03, 0.05), hand.material);
  thumb.position.set(0.045, 0.012, -0.02);
  g.add(sleeve, cuff, hand, thumb);
  return g;
}

export class ViewModel {
  constructor(mats) {
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(SET.fov, 1, 0.01, 10);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x9a917f, 1.6));
    const d = new THREE.DirectionalLight(0xffffff, 1.2); d.position.set(0.5, 1, 0.3); this.scene.add(d);
    this.pool = new ItemPool(this.scene, mats, { shadows: false });
    this.R = arm(); this.Lf = arm();
    this.scene.add(this.R, this.Lf);
    this.items = [null, null];      // {u, i, h}
    this.anim = null;               // {kind, t, len, hand}
    this.swayX = 0; this.swayY = 0; this.bob = 0;
  }
  setEnv(env) { this.scene.environment = env; }
  resize(aspect) { this.cam.aspect = aspect; this.cam.fov = SET.fov; this.cam.updateProjectionMatrix(); }
  // hands = [main, off] instances ({u, i} or null); a two-handed item is the same instance twice
  setHands(hands) {
    for (let k = 0; k < 2; k++) {
      const want = hands[k] && !(k === 1 && hands[0] && hands[1] && hands[0].u === hands[1].u) ? hands[k] : null;
      const cur = this.items[k];
      if (cur && want && cur.u === want.u) continue;
      if (cur) { this.pool.remove(cur.h); this.items[k] = null; }
      if (want) this.items[k] = { u: want.u, i: want.i, h: this.pool.add(want.i, want.st), two: hands[0] && hands[1] && hands[0].u === hands[1].u };
    }
  }
  play(kind, hand = 0, mass = 0.3) {
    const len = kind === 'swing' ? (mass <= 0.5 ? 0.35 : mass <= 2 ? 0.5 : 0.8) : kind === 'throw' ? 0.35 : 0.28;
    this.anim = { kind, t: 0, len, hand };
  }
  look(dx, dy) { this.swayX += dx * 0.00012; this.swayY += dy * 0.00012; }
  update(dt, moving, cam) {
    this.cam.quaternion.identity(); this.cam.position.set(0, 0, 0);
    if (this.cam.fov !== SET.fov) { this.cam.fov = SET.fov; this.cam.updateProjectionMatrix(); }
    const calm = SET.reduceMotion ? 0.3 : 1;
    this.swayX *= Math.pow(0.002, dt); this.swayY *= Math.pow(0.002, dt);
    this.swayX = Math.max(-0.05, Math.min(0.05, this.swayX)); this.swayY = Math.max(-0.05, Math.min(0.05, this.swayY));
    if (moving > 0.3) this.bob += dt * moving * 2.4; else this.bob += dt * 0.8;
    const bx = Math.sin(this.bob) * 0.012 * calm, by = Math.abs(Math.cos(this.bob)) * 0.012 * calm;
    let a = 0, ak = null;
    if (this.anim) {
      this.anim.t += dt;
      a = Math.min(1, this.anim.t / this.anim.len);
      ak = this.anim;
      if (a >= 1) this.anim = null;
    }
    const two = this.items[0]?.two;
    for (let k = 0; k < 2; k++) {
      const side = k === 0 ? 1 : -1;
      const g = k === 0 ? this.R : this.Lf;
      const it = this.items[k] ? ITEMS[this.items[k].i] : null;
      let x = side * 0.26, y = -0.25, z = -0.42, rx = 0.15, ry = -side * 0.12, rz = 0;    // high enough to clear the HUD hand cards
      if (two) { x = side * 0.16; y = -0.32; z = -0.5; ry = -side * 0.35; }
      if (!it && !two) { y = -0.42; z = -0.36; rx = 0.4; }            // empty hand rests low
      if (ak && (ak.hand === k || two)) {
        const s = Math.sin(a * Math.PI);
        if (ak.kind === 'grab') { z -= s * 0.18; y += s * 0.06; }
        else if (ak.kind === 'swing') { rx -= Math.sin(a * Math.PI) * 1.2; ry += side * Math.sin(a * Math.PI) * 0.6; x -= side * s * 0.12; z -= s * 0.1; }
        else if (ak.kind === 'throw') { const w = a < 0.4 ? -a / 0.4 : (a - 0.4) / 0.6; z += -w * 0.25; y += w * 0.08; rx -= w * 0.5; }
        else if (ak.kind === 'put') { z -= s * 0.22; y -= s * 0.04; }
      }
      g.position.set(x + bx + this.swayX * side * 0.3 - this.swayX, y + by + this.swayY, z);
      g.rotation.set(rx, ry, rz);
      if (this.items[k]) {
        // item in the hand: grip at the hand, scaled to its real size; big things sit lower and further out
        const L = it.len;
        const far = Math.min(0.5, L * 0.45);
        _p.set(0, 0.02 + Math.min(0.12, L * 0.25), -0.06 - far * 0.4).applyEuler(g.rotation).add(g.position);
        if (two) _p.set(0 + bx, -0.28 + by - L * 0.2, -0.55 - L * 0.3);
        _q.setFromEuler(_e.set(g.rotation.x * 0.6, g.rotation.y + (it.shape === 'pan' || it.shape === 'tool' || it.shape === 'blade' || it.shape === 'bat' || it.shape === 'longtool' ? 0 : 0.35 * side), g.rotation.z));
        this.pool.set(this.items[k].h, _p, _q);
      }
    }
    void cam;
  }
}
