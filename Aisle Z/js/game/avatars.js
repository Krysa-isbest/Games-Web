// Other players (design 16.2: drawn 100 ms behind the newest snapshot, interpolated). A simple low-poly shop
// worker with a coloured apron, a name tag, and the items in their hands. Final models come in slice 6/7.
import * as THREE from 'three';
import { RATES } from '../config.js';
import { ITEMS } from '../data/items.js';

const APRONS = [0xffd21f, 0xd7262b, 0x2f7fc1, 0x2a8f4a];
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();

function nameTag(text) {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64;
  const c = cv.getContext('2d');
  c.fillStyle = 'rgba(20,20,20,0.75)'; c.fillRect(0, 8, 256, 48);
  c.fillStyle = '#F4F1EA'; c.font = '600 32px Oswald, Arial Narrow, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(text.toUpperCase(), 128, 33);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: true, transparent: true }));
  s.scale.set(0.8, 0.2, 1);
  return s;
}
function figure(color) {
  const g = new THREE.Group();
  const cloth = new THREE.MeshStandardMaterial({ color: 0x2f3440, roughness: 0.85 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xd8a483, roughness: 0.7 });
  const apron = new THREE.MeshStandardMaterial({ color, roughness: 0.7 });
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
  const legL = add(new THREE.BoxGeometry(0.16, 0.82, 0.18), cloth, -0.1, 0.41, 0);
  const legR = add(new THREE.BoxGeometry(0.16, 0.82, 0.18), cloth, 0.1, 0.41, 0);
  add(new THREE.BoxGeometry(0.44, 0.62, 0.24), cloth, 0, 1.13, 0);
  add(new THREE.BoxGeometry(0.4, 0.5, 0.02), apron, 0, 1.05, -0.13);
  const head = add(new THREE.SphereGeometry(0.13, 14, 10), skin, 0, 1.6, 0);
  add(new THREE.BoxGeometry(0.28, 0.05, 0.3), apron, 0, 1.72, 0.02);      // cap
  const armL = new THREE.Group(); armL.position.set(-0.28, 1.4, 0); g.add(armL);
  const armR = new THREE.Group(); armR.position.set(0.28, 1.4, 0); g.add(armR);
  for (const a of [armL, armR]) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.58, 0.12), cloth); m.position.y = -0.27; m.castShadow = true; a.add(m); const h = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.09), skin); h.position.y = -0.6; a.add(h); }
  return { g, legL, legR, armL, armR, head };
}

export class Avatars {
  constructor(scene, pool) { this.scene = scene; this.pool = pool; this.list = new Map(); }
  ensure(p, k) {
    let a = this.list.get(p.pid);
    if (a) return a;
    const f = figure(APRONS[k % 4]);
    const tag = nameTag(p.name); tag.position.y = 2.0; f.g.add(tag);
    this.scene.add(f.g);
    a = { ...f, tag, name: p.name, items: [null, null], walk: 0, last: { x: p.pos.x, z: p.pos.z } };
    this.list.set(p.pid, a);
    return a;
  }
  remove(pid) {
    const a = this.list.get(pid);
    if (!a) return;
    for (const it of a.items) if (it) this.pool.remove(it.h);
    this.scene.remove(a.g);
    a.g.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    this.list.delete(pid);
  }
  clear() { for (const pid of [...this.list.keys()]) this.remove(pid); }
  update(dt, session) {
    const now = performance.now(), behind = now - RATES.interpMs;
    let k = 0;
    for (const p of session.players.values()) {
      k++;
      if (p.pid === session.me || session.state !== 'SHOP') { if (this.list.has(p.pid)) this.remove(p.pid); continue; }
      const a = this.ensure(p, k - 1);
      // interpolate between the two snapshots around (now - 100 ms)
      let x = p.pos.x, y = p.pos.y, z = p.pos.z, yaw = p.yaw;
      const sn = p.snaps;
      if (sn && sn.length >= 2) {
        let i = sn.length - 1;
        while (i > 0 && sn[i - 1].at > behind) i--;
        const A = sn[Math.max(0, i - 1)], B = sn[i];
        const t = B.at > A.at ? Math.max(0, Math.min(1, (behind - A.at) / (B.at - A.at))) : 1;
        x = A.x + (B.x - A.x) * t; y = A.y + (B.y - A.y) * t; z = A.z + (B.z - A.z) * t;
        let dy = B.yaw - A.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
        yaw = A.yaw + dy * t;
      }
      a.g.position.set(x, y, z);
      a.g.rotation.y = yaw;
      const sp = Math.hypot(x - a.last.x, z - a.last.z) / Math.max(dt, 1e-3);
      a.last.x = x; a.last.z = z;
      a.walk += dt * Math.min(5, sp) * 3;
      const sw = Math.sin(a.walk) * Math.min(1, sp / 2) * 0.5;
      a.legL.rotation.x = sw; a.legR.rotation.x = -sw;
      const crouch = p.crouch ? 0.35 : 0;
      a.g.scale.y = 1 - crouch * 0.33;
      a.head.rotation.x = p.pitch || 0;
      // held items
      const two = p.hands[0] && p.hands[1] && p.hands[0].u === p.hands[1].u;
      for (let h = 0; h < 2; h++) {
        const want = p.hands[h] && !(h === 1 && two) ? p.hands[h] : null;
        const cur = a.items[h];
        if (!(cur && want && cur.u === want.u)) {
          if (cur) { this.pool.remove(cur.h); a.items[h] = null; }
          if (want) a.items[h] = { u: want.u, i: want.i, h: this.pool.add(want.i, want.st) };
        }
        const arm = h === 0 ? a.armR : a.armL;
        arm.rotation.x = a.items[h] || (two && h === 1) ? -1.1 : -sw * 0.6;
        if (a.items[h]) {
          const it = ITEMS[a.items[h].i];
          _p.set(two ? 0 : (h === 0 ? 0.28 : -0.28), 1.2 - (two ? 0.1 : 0), -0.45 - it.len * 0.25);
          _p.applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw).add(a.g.position);
          _q.setFromEuler(_e.set(0, yaw, 0));
          this.pool.set(a.items[h].h, _p, _q);
        }
      }
    }
    for (const pid of [...this.list.keys()]) if (!session.players.has(pid)) this.remove(pid);
  }
}
