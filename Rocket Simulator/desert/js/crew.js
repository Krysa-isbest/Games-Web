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

// the soldier.glb figure: Idle / Walk / Run by speed, Sit in a jeep. Faces +z, so it is turned round.
function soldier(A, col) {
  const fig = A?.has('soldier') ? A.clone('soldier') : null;
  if (!fig) return null;
  fig.rotation.y = Math.PI;
  fig.traverse(o => {
    if (!o.isMesh || !/^vest/i.test(o.material?.name || '')) return;
    o.material = o.material.clone();
    o.material.color.copy(col);
    o.material.emissive = col.clone();
    o.material.emissiveIntensity = 0.15;
  });
  const mixer = new THREE.AnimationMixer(fig);
  const acts = {};
  for (const c of A.clips('soldier')) acts[c.name] = mixer.clipAction(c);
  return { fig, mixer, acts };
}

export class Crew {
  constructor(scene, assets = null) {
    this.scene = scene;
    this.A = assets;
    this.map = new Map(); // slot -> { group, tag, target, yaw, name }
  }

  ensure(slot, name) {
    let m = this.map.get(slot);
    if (m && m.name === name) return m;
    if (m) this.remove(slot);
    const css = CREW_COLORS[slot % CREW_COLORS.length];
    const col = new THREE.Color(css);
    const group = new THREE.Group();
    const S = soldier(this.A, col);
    if (S) group.add(S.fig);
    else this.figure(group, col);
    const tex = tagTexture(name, css);
    const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: tex ? 0xffffff : col, depthTest: false, sizeAttenuation: false, transparent: true, fog: false }));
    tag.scale.set(0.12, 0.03, 1);
    tag.renderOrder = 11;
    tag.position.y = 2.1;
    group.add(tag);
    group.visible = false;
    this.scene.add(group);
    m = { group, tag, target: new THREE.Vector3(), yaw: 0, name, seen: false, S, clip: '', speed: 0, jeep: null };
    if (S) this.play(m, 'Idle');
    this.map.set(slot, m);
    return m;
  }
  play(m, name) {
    if (!m.S || m.clip === name) return;
    const a = m.S.acts[name];
    if (!a) return;
    const old = m.S.acts[m.clip];
    a.reset().play();
    if (old) old.crossFadeTo(a, 0.25, false);
    m.clip = name;
  }
  // the procedural stand-in when soldier.glb did not load
  figure(group, col) {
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
  }

  // a position update: x, y, z of the eyes (camera), yaw. hide: the figure is not shown (killed, or
  // driving without the soldier model), only the name tag stays. jeep: the Jeep they drive (the
  // soldier sits in its seat and moves with it every frame)
  pose(slot, name, x, y, z, yaw, hide = false, jeep = null, seat = 0) {
    const m = this.ensure(slot, name);
    m.target.set(x, y - 1.7, z);
    m.yaw = yaw;
    m.jeep = m.S ? jeep : null;   // main passes the jeep only while they sit in it (never when dead)
    m.seatK = seat;               // v1.4: which of its four seats
    if (!m.seen) { m.group.position.copy(m.target); m.seen = true; }
    m.group.visible = true;
    const show = !hide || !!m.jeep;
    for (const o of m.group.children) if (o !== m.tag) o.visible = show;
  }

  // you, in your own jeep's driver's seat while you drive (the chase camera and the drone see you);
  // no name tag, and only with the soldier model (the stand-in figure cannot sit). jeep null: hidden
  driver(slot, jeep, dt) {
    let me = this.me;
    if (me && me.slot !== slot) { this.scene.remove(me.group); me.S.mixer.stopAllAction(); me = this.me = null; }
    if (!jeep) { if (me) me.group.visible = false; return; }
    if (!me) {
      const S = soldier(this.A, new THREE.Color(CREW_COLORS[slot % CREW_COLORS.length]));
      if (!S) return;
      const group = new THREE.Group();
      group.add(S.fig);
      this.scene.add(group);
      me = this.me = { slot, group, S, clip: '' };
      this.play(me, 'Sit');
    }
    me.group.visible = true;
    jeep.seat(me.group.position).y -= 1.7;
    me.group.rotation.y = jeep.yaw;
    me.S.mixer.update(dt);
  }

  remove(slot) {
    const m = this.map.get(slot);
    if (!m) return;
    this.scene.remove(m.group);
    // the soldier's geometry is shared with the loaded model: only its own tag goes
    if (m.S) { m.S.mixer.stopAllAction(); m.group.remove(m.S.fig); }
    m.group.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } });
    this.map.delete(slot);
  }
  clear() { for (const s of [...this.map.keys()]) this.remove(s); }

  // smooth toward the last update; far away the figure grows a little so it stays findable
  update(dt, camera) {
    const k = Math.min(1, dt * 10);
    for (const m of this.map.values()) {
      if (!m.seen) continue;
      if (m.jeep) {
        // in their seat: stuck to the jeep, facing where it faces
        m.jeep.seat(m.group.position, m.seatK || 0).y -= 1.7;
        m.group.rotation.y = m.jeep.yaw;
        this.play(m, 'Sit');
      } else {
        const ox = m.group.position.x, oz = m.group.position.z;
        m.group.position.lerp(m.target, k);
        let dy = m.yaw - m.group.rotation.y;
        dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        m.group.rotation.y += dy * k;
        if (m.S && dt > 0) {
          const v = Math.hypot(m.group.position.x - ox, m.group.position.z - oz) / dt;
          m.speed += (v - m.speed) * Math.min(1, dt * 6);
          this.play(m, m.speed < 0.4 ? 'Idle' : m.speed < 3.6 ? 'Walk' : 'Run');
          const a = m.S.acts[m.clip];
          if (a) a.timeScale = m.clip === 'Walk' ? Math.max(0.6, m.speed / 1.6) : m.clip === 'Run' ? Math.max(0.8, m.speed / 5.5) : 1;
        }
      }
      m.S?.mixer.update(dt);
      const d = camera.position.distanceTo(m.group.position);
      const s = Math.max(1, d / 150);
      m.group.scale.setScalar(s);
      // the tag is a child of the figure: undo that growth so it keeps its fixed screen size
      m.tag.scale.set(0.12 / s, 0.03 / s, 1);
      m.tag.position.y = 2.1;
    }
  }

  positions() { return [...this.map.entries()].filter(([, m]) => m.seen).map(([slot, m]) => [slot, m.target.clone().setY(m.target.y + 1.7)]); }
}
