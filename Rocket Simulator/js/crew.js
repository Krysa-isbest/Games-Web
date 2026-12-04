// The other players on the range: a simple figure in their colour (Blender model later), a name tag
// that keeps its screen size at any distance, smoothed between the 10 Hz position updates.
import * as THREE from 'three';

export const CREW_COLORS = ['#f2c230', '#3ec7ff', '#ff4fd8', '#9be33a', '#ff7a1a', '#a27bff'];

function tagTexture(name, css) {
  if (typeof document === 'undefined' || !document.createElement) return null;
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext && c.getContext('2d');
  if (!g) return null;
  g.font = 'bold 30px "Saira Condensed", "Arial Narrow", sans-serif';
  const w = Math.min(240, g.measureText(name).width + 28);
  g.fillStyle = 'rgba(14,15,10,.82)';
  g.fillRect((256 - w) / 2, 8, w, 44);
  g.fillStyle = css;
  g.fillRect((256 - w) / 2, 8, 6, 44);
  g.fillStyle = '#efe8d8';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(name, 131, 31);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Crew {
  constructor(scene) {
    this.scene = scene;
    this.map = new Map(); // slot -> { group, tag, target, yaw, name }
  }

  ensure(slot, name) {
    let m = this.map.get(slot);
    if (m && m.name === name) return m;
    if (m) this.remove(slot);
    const css = CREW_COLORS[slot % CREW_COLORS.length];
    const col = new THREE.Color(css);
    const group = new THREE.Group();
    const suit = new THREE.MeshStandardMaterial({ color: 0x6b6a4a, roughness: 0.85 });
    const vest = new THREE.MeshStandardMaterial({ color: col, roughness: 0.6, emissive: col, emissiveIntensity: 0.15 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1d1e17, roughness: 0.5, metalness: 0.2 });
    const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.14, 0.85, 10), suit);
    legs.position.y = 0.43;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.18, 0.6, 12), vest);
    body.position.y = 1.15;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), suit);
    head.position.y = 1.6;
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), dark);
    helmet.position.y = 1.63;
    // visor shows which way they look (three -Z is forward)
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.06), new THREE.MeshStandardMaterial({ color: 0x111111, emissive: col, emissiveIntensity: 0.6 }));
    visor.position.set(0, 1.6, -0.12);
    for (const m2 of [legs, body, head, helmet, visor]) { m2.castShadow = true; group.add(m2); }
    const tex = tagTexture(name, css);
    const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: tex ? 0xffffff : col, depthTest: false, sizeAttenuation: false, transparent: true, fog: false }));
    tag.scale.set(0.12, 0.03, 1);
    tag.renderOrder = 11;
    tag.position.y = 2.1;
    group.add(tag);
    group.visible = false;
    this.scene.add(group);
    m = { group, tag, target: new THREE.Vector3(), yaw: 0, name, seen: false };
    this.map.set(slot, m);
    return m;
  }

  // a position update: x, y, z of the eyes (camera), yaw. hide: the figure is not shown (driving a jeep,
  // or killed), only the name tag stays
  pose(slot, name, x, y, z, yaw, hide = false) {
    const m = this.ensure(slot, name);
    m.target.set(x, y - 1.7, z);
    m.yaw = yaw;
    if (!m.seen) { m.group.position.copy(m.target); m.seen = true; }
    m.group.visible = true;
    for (const o of m.group.children) if (o !== m.tag) o.visible = !hide;
  }

  remove(slot) {
    const m = this.map.get(slot);
    if (!m) return;
    this.scene.remove(m.group);
    m.group.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } });
    this.map.delete(slot);
  }
  clear() { for (const s of [...this.map.keys()]) this.remove(s); }

  // smooth toward the last update; far away the figure grows a little so it stays findable
  update(dt, camera) {
    const k = Math.min(1, dt * 10);
    for (const m of this.map.values()) {
      if (!m.seen) continue;
      m.group.position.lerp(m.target, k);
      let dy = m.yaw - m.group.rotation.y;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      m.group.rotation.y += dy * k;
      const d = camera.position.distanceTo(m.group.position);
      m.group.scale.setScalar(Math.max(1, d / 150));
    }
  }

  positions() { return [...this.map.entries()].filter(([, m]) => m.seen).map(([slot, m]) => [slot, m.target.clone().setY(m.target.y + 1.7)]); }
}
