// The mine crew (Part 5): the other miners in a co-op game, drawn as figures in work coats and hats with a cap
// lamp, each with a name on a paper tag. Poses come 10 times a second and are smoothed here.
import * as THREE from 'three';

export const COATS = [0x6b4a2e, 0x2f4a6b, 0x6b2f2f, 0x3f5a2e];
export const COAT_CSS = ['#8a5e38', '#3e6290', '#93402f', '#557a3c'];

function tag(name, css) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#efe3c6'; g.fillRect(8, 8, 240, 48);
  g.strokeStyle = css; g.lineWidth = 6; g.strokeRect(8, 8, 240, 48);
  g.fillStyle = '#2a2018'; g.font = '30px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(name.slice(0, 16), 128, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
  s.scale.set(0.9, 0.225, 1); s.renderOrder = 20;
  return s;
}

export class Crew {
  constructor(scene) {
    this.scene = scene;
    this.list = new Map();       // slot -> { obj, head, lamp, p, yaw, pitch, tp, tyaw, tpitch, name }
    this.skin = new THREE.MeshStandardMaterial({ color: 0xc89a78, roughness: 0.8 });
    this.dark = new THREE.MeshStandardMaterial({ color: 0x2e2418, roughness: 0.9 });
    this.hat = new THREE.MeshStandardMaterial({ color: 0x4a3626, roughness: 0.85 });
    this.brass = new THREE.MeshStandardMaterial({ color: 0xc9a24a, roughness: 0.35, metalness: 0.9, emissive: 0x3a2a08 });
  }
  make(slot, name) {
    const coat = new THREE.MeshStandardMaterial({ color: COATS[slot % 4], roughness: 0.9 });
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.72, 10), coat); body.position.y = 1.05; g.add(body);
    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.07, 0.72, 8), this.dark); leg.position.set(s * 0.1, 0.36, 0); g.add(leg);
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.055, 0.62, 8), coat); arm.position.set(s * 0.27, 1.06, 0); arm.rotation.z = s * 0.12; g.add(arm);
    }
    const head = new THREE.Group(); head.position.y = 1.58; g.add(head);
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), this.skin); head.add(face);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.02, 16), this.hat); brim.position.y = 0.08; head.add(brim);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.14, 14), this.hat); crown.position.y = 0.15; head.add(crown);
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.06, 8), this.brass); lamp.rotation.x = Math.PI / 2; lamp.position.set(0, 0.15, -0.15); head.add(lamp);
    const glow = new THREE.SpotLight(0xfff0d0, 6, 9, 0.6, 0.7, 1.6); glow.position.set(0, 0.15, -0.17); glow.target.position.set(0, -0.4, -4); head.add(glow, glow.target);
    g.traverse(o => { if (o.isMesh) o.castShadow = true; });
    const t = tag(name, COAT_CSS[slot % 4]); t.position.y = 2.05; g.add(t);
    this.scene.add(g);
    return { obj: g, head, glow, name, p: new THREE.Vector3(), yaw: 0, pitch: 0, tp: new THREE.Vector3(), tyaw: 0, tpitch: 0, fresh: true };
  }
  // poses: [{ s, n, p: [x, y, z], y: yaw, x: pitch }]; me = your own slot (not drawn)
  set(poses, me) {
    const seen = new Set();
    for (const q of poses) {
      if (q.s === me) continue;
      seen.add(q.s);
      let c = this.list.get(q.s);
      if (c && c.name !== q.n) { this.scene.remove(c.obj); c = null; }
      if (!c) { c = this.make(q.s, q.n || 'Miner'); this.list.set(q.s, c); }
      c.tp.set(q.p[0], q.p[1], q.p[2]); c.tyaw = q.y; c.tpitch = q.x;
      if (c.fresh) { c.p.copy(c.tp); c.yaw = c.tyaw; c.fresh = false; }
    }
    for (const [s, c] of this.list) if (!seen.has(s)) { this.scene.remove(c.obj); this.list.delete(s); }
  }
  clear() { for (const c of this.list.values()) this.scene.remove(c.obj); this.list.clear(); }
  update(dt, eye) {
    const k = Math.min(1, dt * 12);
    for (const c of this.list.values()) {
      c.p.lerp(c.tp, k);
      let d = c.tyaw - c.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); c.yaw += d * k;
      c.pitch += (c.tpitch - c.pitch) * k;
      c.obj.position.copy(c.p);
      c.obj.rotation.y = c.yaw;
      c.head.rotation.x = c.pitch * 0.8;
      // the lamp lights only in the dark, and only near you (lights are dear)
      c.glow.intensity = c.p.z < -3 && c.p.distanceTo(eye) < 30 ? 6 : 0;
    }
  }
}
