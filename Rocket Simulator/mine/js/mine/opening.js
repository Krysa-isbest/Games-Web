// The opening (mine group 6, v2.7): a short film, played in the game's own world before the first shift. The old
// town in the valley, the three of you over an assay slip outside the saloon, the walk up the road, the first stick
// set in the face of the No. 3, the shot, and gold in the rubble. Then the yard, and the work starts. Dynamite only:
// nobody carries a pick. Space, Enter, Esc or the button skips it.
import * as THREE from 'three';
import { PZ, S } from './grid.js';

const FACE_Z = PZ - 14 * S;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const cl = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => { const t = cl(x); return t * t * (3 - 2 * t); };
const yawTo = (fx, fz, tx, tz) => Math.atan2(-(tx - fx), -(tz - fz));

export const FILM_LEN = 44;
// the shots: camera from -> to and where it looks, eased over the shot
const SHOTS = [
  { t0: 0, t1: 7.5, from: V(20, 34, 132), to: V(7, 15, 74), lookA: V(0, 12, 20), lookB: V(0, 6, 0) },
  { t0: 7.5, t1: 15.5, from: V(-1.4, 1.75, 36.2), to: V(-0.3, 1.85, 34.8), lookA: V(3.3, 1.05, 31), lookB: V(3.0, 1.2, 30.4) },
  { t0: 15.5, t1: 22, follow: true },
  { t0: 22, t1: 30.5, tunnel: true },
  { t0: 30.5, t1: 36.5, from: V(0.05, 1.45, FACE_Z + 4.6), to: V(0.3, 0.8, FACE_Z + 2.0), lookA: V(0.1, 0.25, FACE_Z + 0.9), lookB: V(0.15, 0.12, FACE_Z + 0.95) },
  { t0: 36.5, t1: FILM_LEN, from: V(7.6, 2.5, 17.5), to: V(6.2, 4.4, 15.8), lookA: V(0, 2.2, 2), lookB: V(0, 3.2, 0) },
];
export const CAPTIONS = [
  [0.6, 3.9, 'title', '<b>Hollow Peak</b><small>Colorado &middot; 1897</small>'],
  [4.1, 7.3, '', "The No. 3 mine shut in '81, when the vein ran thin. The town went with it."],
  [8.2, 11.8, '', 'Then an old assay slip turned up behind the saloon bar: <em>&ldquo;colour in the No. 3, never followed.&rdquo;</em>'],
  [12.0, 15.3, '', 'Forty dollars bought the claim. Three of you went up to see.'],
  [16.0, 21.6, '', 'Up the valley road to the mouth of the mine, with a box of dynamite and a plunger.'],
  [22.6, 26.8, '', 'The first shot of the morning.'],
  [31.4, 36.0, 'big', '<b>Gold.</b><small>Right there in the face, where the old crew gave up.</small>'],
  [37.0, 42.0, '', 'The claim was yours. The work started that morning.'],
];
const CRATE = [3.3, 31.0];
const BOOM = 28.3;
// where each of the three stands, shot by shot: { t, x, z, yaw | look: [x, z], kneel }
const KEYS = [
  [ { t: 7.5, x: 2.35, z: 31.6, look: CRATE }, { t: 13.6, x: 2.35, z: 31.6, look: CRATE }, { t: 22, x: -0.4, z: 13.1 },
    { t: 22, x: 0.2, z: FACE_Z + 0.8, yaw: 0, kneel: 1 }, { t: 25.2, x: 0.2, z: FACE_Z + 0.8, yaw: 0, kneel: 1 }, { t: 25.7, x: 0.2, z: FACE_Z + 0.8, yaw: 0, kneel: 0 },
    { t: 28.2, x: 0.3, z: FACE_Z + 7.4 }, { t: 30.49, x: 0.3, z: FACE_Z + 7.4, yaw: 0 },
    { t: 30.5, x: 0.78, z: FACE_Z + 1.25, yaw: 0.5, kneel: 1 }, { t: 36.49, x: 0.78, z: FACE_Z + 1.25, yaw: 0.5, kneel: 1 },
    { t: 36.5, x: -2.55, z: 5.6, yaw: Math.PI / 2 } ],
  [ { t: 7.5, x: 4.2, z: 31.9, look: CRATE }, { t: 13.9, x: 4.2, z: 31.9, look: CRATE }, { t: 22, x: 0.9, z: 14.3 },
    { t: 22, x: -0.5, z: FACE_Z + 3.0, yaw: 0 }, { t: 25.4, x: -0.5, z: FACE_Z + 3.0, yaw: 0 }, { t: 28.0, x: -0.45, z: FACE_Z + 7.9 }, { t: 30.49, x: -0.45, z: FACE_Z + 7.9, yaw: 0 },
    { t: 30.5, x: -0.55, z: FACE_Z + 2.4, yaw: -0.3 }, { t: 36.49, x: -0.55, z: FACE_Z + 2.4, yaw: -0.3 },
    { t: 36.5, x: 0.9, z: 8.6, yaw: 0.4 } ],
  [ { t: 7.5, x: 3.5, z: 30.0, look: CRATE }, { t: 13.6, x: 3.5, z: 30.0, look: CRATE }, { t: 22, x: 0.2, z: 12.2 },
    { t: 22, x: 0.6, z: FACE_Z + 3.6, yaw: 0.3 }, { t: 25.3, x: 0.6, z: FACE_Z + 3.6, yaw: 0.3 }, { t: 27.9, x: 0.6, z: FACE_Z + 8.3 }, { t: 30.49, x: 0.6, z: FACE_Z + 8.3, yaw: 0 },
    { t: 30.5, x: -0.7, z: FACE_Z + 3.6, yaw: -0.2 }, { t: 36.49, x: -0.7, z: FACE_Z + 3.6, yaw: -0.2 },
    { t: 36.5, x: 2.55, z: 6.1, yaw: -Math.PI / 2 } ],
];
// a figure's place at time t: position, facing, kneeling, walking
export function poseAt(keys, t) {
  let i = 0;
  while (i + 1 < keys.length && keys[i + 1].t <= t) i++;
  const a = keys[i], b = keys[i + 1];
  if (t < a.t || !b) return { x: a.x, z: a.z, yaw: a.yaw ?? (a.look ? yawTo(a.x, a.z, a.look[0], a.look[1]) : 0), kneel: a.kneel || 0, walk: false };
  const f = (t - a.t) / (b.t - a.t), x = a.x + (b.x - a.x) * f, z = a.z + (b.z - a.z) * f;
  const moving = Math.hypot(b.x - a.x, b.z - a.z) > 0.01;
  const yaw = moving ? yawTo(a.x, a.z, b.x, b.z) : a.yaw ?? (a.look ? yawTo(a.x, a.z, a.look[0], a.look[1]) : 0);
  return { x, z, yaw, kneel: (a.kneel || 0) + ((b.kneel || 0) - (a.kneel || 0)) * f, walk: moving };
}

export class Opening {
  // ctx: { scene, camera, crew, A, fx, sound, lights, floorH, chargeModel, shake(v), flash(), done() }
  constructor(ctx) {
    this.c = ctx; this.t = 0; this.on = false; this.cap = -1; this.boomed = false; this.chimed = false; this.plunged = false;
    this.props = []; this.lit = [];
  }
  start() {
    const c = this.c;
    this.on = true;
    // the three of you: figures like the crew's, without name tags or lamps
    this.men = [0, 1, 2].map(s => {
      const f = c.crew.make(s, 'Miner');
      for (const o of [...f.obj.children]) if (o.isSprite) f.obj.remove(o);
      f.head.remove(f.glow, f.glow.target);
      f.obj.rotation.order = 'YXZ';
      return f;
    });
    // the crate outside the saloon with the slip on it
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.62, 0.55), new THREE.MeshStandardMaterial({ color: 0x6e5440, roughness: 0.9 }));
    crate.position.set(CRATE[0], c.floorH(CRATE[0], CRATE[1]) + 0.31, CRATE[1]); crate.rotation.y = 0.3; crate.castShadow = true;
    const slip = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.3), new THREE.MeshStandardMaterial({ color: 0xeadfc4, roughness: 1 }));
    slip.rotation.set(-Math.PI / 2, 0, 0.5); slip.position.set(0, 0.315, 0); crate.add(slip);
    this.prop(crate);
    // the stick in the face
    this.stick = c.chargeModel(null);
    this.stick.position.set(0.1, 1.2, FACE_Z - 0.04);
    this.stick.quaternion.setFromUnitVectors(V(0, 1, 0), V(0, 0, 1));
    this.prop(this.stick);
    // the lantern one of you carries in the tunnel
    this.lamp = c.A.clone('lantern') || new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.25, 8), new THREE.MeshStandardMaterial({ color: 0x333333 }));
    this.lamp.position.set(0.3, 0.95, -0.12);
    this.men[1].obj.add(this.lamp);
    this.lampLight = { pos: V(0, 0, 0), color: 0xffb35c, intensity: 7, dist: 11, flick: 2 };
    // what the shot brings down: gold, gold in quartz, broken rock
    this.gold = new THREE.Group();
    const put = (name, x, z, s = 1, ry = 0) => { const o = c.A.clone(name); if (!o) return null; o.position.set(x, 0.02, z); o.scale.setScalar(s); o.rotation.y = ry; this.gold.add(o); return o; };
    if (!put('ore_gold_nugget', 0.15, FACE_Z + 0.95, 1.3, 0.4)) {
      const n = new THREE.Mesh(new THREE.DodecahedronGeometry(0.07), new THREE.MeshStandardMaterial({ color: 0xf2c23a, metalness: 1, roughness: 0.3 }));
      n.position.set(0.15, 0.06, FACE_Z + 0.95); this.gold.add(n);
    }
    put('ore_gold_quartz', -0.3, FACE_Z + 0.7, 1.1, 1.2); put('ore_gold_quartz', 0.55, FACE_Z + 0.55, 0.9, 2.4);
    put('rubble_stone', -0.1, FACE_Z + 0.35, 0.6, 0.3); put('rock_medium_a', 0.75, FACE_Z + 1.0, 0.25, 1.1); put('rock_medium_b', -0.6, FACE_Z + 1.2, 0.22, 2.0);
    this.gold.visible = false;
    this.prop(this.gold);
    this.glint = { pos: V(0.15, 0.55, FACE_Z + 1.15), color: 0xffd27a, intensity: 0, dist: 3.2 };
    this.el = document.getElementById('film');
    this.capEl = document.getElementById('filmCap');
    this.black = document.getElementById('filmBlack');
    if (this.black) { this.black.style.transition = 'none'; this.black.style.opacity = '1'; }
    this.el?.classList.remove('hidden');
    document.getElementById('cine')?.classList.remove('hidden');
    this.update(0);
  }
  prop(o) { this.c.scene.add(o); this.props.push(o); }
  light(src, on) {
    const L = this.c.lights, has = L.sources.includes(src);
    if (on && !has) L.sources.push(src);
    if (!on && has) L.sources = L.sources.filter(s => s !== src);
  }
  skip() { if (this.on) { this.t = FILM_LEN; this.end(); } }
  end() {
    if (!this.on) return;
    this.on = false;
    const c = this.c;
    for (const f of this.men || []) c.scene.remove(f.obj);
    for (const o of this.props) c.scene.remove(o);
    this.light(this.lampLight, false); this.light(this.glint, false);
    if (this.capEl) this.capEl.className = '';
    this.el?.classList.add('hidden');
    document.getElementById('cine')?.classList.add('hidden');
    // out of black into the morning
    if (this.black) { this.black.style.transition = 'opacity 1.1s'; this.black.style.opacity = '1'; const raf = globalThis.requestAnimationFrame, bl = this.black; if (raf) raf(() => raf(() => { bl.style.opacity = '0'; })); else bl.style.opacity = '0'; }
    c.done();
  }
  update(dt) {
    if (!this.on) return;
    const c = this.c;
    this.t += dt;
    const t = this.t;
    if (t >= FILM_LEN) { this.end(); return; }
    // the figures
    this.men.forEach((f, i) => {
      const p = poseAt(KEYS[i], t);
      const y = c.floorH(p.x, p.z);
      f.obj.position.set(p.x, (p.z < PZ ? 0 : y) - 0.45 * p.kneel + (p.walk ? Math.abs(Math.sin(t * 8.5 + i)) * 0.045 : 0), p.z);
      f.obj.rotation.y = p.yaw;
      f.obj.rotation.x = -0.35 * p.kneel;
    });
    // the lantern lights the tunnel while you are in it
    const inTunnel = t >= 22 && t < 36.5;
    this.lamp.visible = inTunnel && t < 30.5;
    if (this.lamp.visible) this.lamp.getWorldPosition(this.lampLight.pos);
    else this.lampLight.pos.set(-0.6, 0.45, FACE_Z + 2.3);
    this.light(this.lampLight, inTunnel);
    // the shot
    this.stick.visible = t >= 22 && t < BOOM;
    if (t >= 27.9 && !this.plunged) { this.plunged = true; c.sound.plunger?.(); }
    if (t >= BOOM && !this.boomed) {
      this.boomed = true;
      const p = V(0.1, 1.2, FACE_Z + 0.05);
      c.fx.blast(p, V(0, 0, 1), 1.1, 0.7);
      c.sound.blast?.(9, 1.2, true);
      c.shake(1.1);
      c.flash?.();
    }
    // gold in the rubble, catching the light
    this.gold.visible = t >= BOOM;
    const gl = t >= 30.5 && t < 36.5;
    this.light(this.glint, gl);
    this.glint.intensity = gl ? 2.2 + Math.sin(t * 5) * 0.6 : 0;
    if (t >= 31.4 && !this.chimed) { this.chimed = true; c.sound.coins?.(); }
    // the camera
    this.camera(t);
    // the words, and black between the shots
    const k = CAPTIONS.findIndex(([a, b]) => t >= a && t < b);
    if (k !== this.cap && this.capEl) {
      this.cap = k;
      if (k < 0) this.capEl.className = '';
      else { this.capEl.innerHTML = CAPTIONS[k][3]; this.capEl.className = 'show ' + CAPTIONS[k][2]; }
    }
    if (this.black) {
      let b = 1 - cl(t / 0.9);
      for (const s of SHOTS) if (s.t0 > 0) b = Math.max(b, 1 - cl(Math.abs(t - s.t0) / 0.35));
      b = Math.max(b, cl((t - 42) / 1.5));
      this.black.style.opacity = b.toFixed(3);
    }
  }
  camera(t) {
    const cam = this.c.camera, s = SHOTS.find(x => t >= x.t0 && t < x.t1) || SHOTS[SHOTS.length - 1];
    const k = ease((t - s.t0) / (s.t1 - s.t0));
    const pos = V(0, 0, 0), look = V(0, 0, 0);
    if (s.follow) {
      // behind the three on the road, the mountain ahead
      const p = poseAt(KEYS[0], t), y = this.c.floorH(p.x, p.z);
      pos.set(p.x + 2.0, y + 2.8, p.z + 6.5);
      look.set(p.x, y + 1.4, p.z).lerp(V(0, 3.2, PZ), 0.6);
    } else if (s.tunnel) {
      if (t < 25.2) { pos.set(-0.75, 1.5, FACE_Z + 5.2).lerp(V(-0.65, 1.5, FACE_Z + 4.8), ease((t - 22) / 3.2)); look.set(0.1, 1.0, FACE_Z); }
      else { pos.set(-0.65, 1.5, FACE_Z + 4.8).lerp(V(0.05, 1.6, FACE_Z + 10.4), ease((t - 25.2) / 2.8)); look.set(0.05, 1.1, FACE_Z); }
    } else {
      pos.copy(s.from).lerp(s.to, k);
      look.copy(s.lookA).lerp(s.lookB, k);
    }
    cam.position.copy(pos);
    cam.lookAt(look);
  }
}
