// What a player points at (design 27.0h): an arrow in the colour of their shirt with their name and the item, seen by
// everyone through shelves for a few seconds. One mark per player; pointing again moves it.
import * as THREE from 'three';
import { SHIRTS, slotOf } from '../config.js';
import { SET } from '../core/settings.js';

const LIFE = 5;
export class Marks {
  constructor(scene, camera) { this.scene = scene; this.camera = camera; this.list = new Map(); }
  add(pid, name, at, item) {
    this.remove(pid);
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 192;
    const c = cv.getContext('2d'), col = '#' + SHIRTS[slotOf(pid)].toString(16).padStart(6, '0'), font = (px, w) => `${w} ${px}px Oswald, Arial Narrow, sans-serif`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = font(44, 600); let w = c.measureText(name.toUpperCase()).width;
    c.font = font(36, 400); if (item) w = Math.max(w, c.measureText(item).width);
    w = Math.min(500, Math.max(120, w + 44)); const h = item ? 108 : 62, y = 138 - h;
    c.fillStyle = 'rgba(16,18,20,0.88)'; c.fillRect(256 - w / 2, y, w, h);
    c.fillStyle = col; c.fillRect(256 - w / 2, y, w, 8);
    c.beginPath(); c.moveTo(226, 140); c.lineTo(286, 140); c.lineTo(256, 186); c.closePath(); c.fill();
    c.fillStyle = '#F4F1EA'; c.font = font(44, 600); c.fillText(name.toUpperCase(), 256, y + 36, w - 24);
    if (item) { c.fillStyle = col; c.font = font(36, 400); c.fillText(item, 256, y + 80, w - 24); }
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    s.center.set(0.5, 0.03); s.renderOrder = 50; s.position.set(at[0], at[1], at[2]);
    this.scene.add(s); this.list.set(pid, { s, t: 0, y: at[1] });
  }
  update(dt) {
    for (const [pid, m] of this.list) {
      m.t += dt;
      if (m.t >= LIFE) { this.remove(pid); continue; }
      const d = Math.max(0.8, m.s.position.distanceTo(this.camera.position)), k = Math.min(1, m.t / 0.15) * d * 0.3;      // the same size near and far
      m.s.scale.set(k, k * 0.375, 1);
      m.s.position.y = m.y + (SET.reduceMotion ? 0 : Math.abs(Math.sin(m.t * 4)) * 0.03 * Math.min(2, d));
      m.s.material.opacity = Math.min(1, (LIFE - m.t) / 0.6);
    }
  }
  remove(pid) { const m = this.list.get(pid); if (!m) return; this.scene.remove(m.s); m.s.material.map.dispose(); m.s.material.dispose(); this.list.delete(pid); }
  clear() { for (const pid of [...this.list.keys()]) this.remove(pid); }
}
