// Damage numbers that rise from what was hit and fade (design 30.3): over the practice target and over zombies.
import * as THREE from 'three';
import { HEAD } from './counter.js';

export class Numbers {
  constructor(scene, cap = 8) { this.scene = scene; this.cap = cap; this.list = []; }
  // head: a hit on the head is yellow
  add(n, x, y, z, head = false) {
    const cv = document.createElement('canvas'); cv.width = 192; cv.height = 96;
    const c = cv.getContext('2d'); c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `700 74px ${HEAD}`; c.lineWidth = 12; c.lineJoin = 'round'; c.strokeStyle = '#141414';
    c.strokeText(String(n), 96, 50); c.fillStyle = head ? '#FFD21F' : '#F4F1EA'; c.fillText(String(n), 96, 50);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
    s.position.set(x, y, z); s.scale.set(0.4, 0.2, 1); s.renderOrder = 40;
    this.scene.add(s); this.list.push({ s, t: 0 });
    if (this.list.length > this.cap) this.drop(this.list.shift());
  }
  drop(n) { this.scene.remove(n.s); n.s.material.map.dispose(); n.s.material.dispose(); }
  update(dt) {
    for (const n of this.list) { n.t += dt; n.s.position.y += dt * 0.5 * Math.max(0, 1 - n.t); n.s.material.opacity = Math.min(1, Math.max(0, (1.2 - n.t) / 0.4)); }
    while (this.list.length && this.list[0].t >= 1.2) this.drop(this.list.shift());
  }
  clear() { for (const n of this.list) this.drop(n); this.list.length = 0; }
}
