// Short effects of item reactions (design 27.2). So far: a chips bag pops. Chips fly out and fall to the floor, a small
// puff of crumbs, and a sound made in code. Every player's game makes its own effect when the host says REACT.
import * as THREE from 'three';
import { SET } from '../core/settings.js';
import { ITEMS } from '../data/items.js';
import { modelPart, packColors } from './models.js';

const CHIPS = 72, PUFFS = 12, LIFE = 7;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _v = new THREE.Vector3();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

export class Effects {
  constructor(scene, camera) {
    this.scene = scene; this.camera = camera;
    this.bits = []; this.puffs = [];
    this.mesh = null; this.model = false;
    this.puffGeo = new THREE.PlaneGeometry(1, 1);
    this.puffTex = null;
    this.ac = null;
  }
  // one InstancedMesh for all flying chips; made again once the real chip model is there
  ensure(it) {
    const part = modelPart(it, 'crumb');
    if (this.mesh && (this.model || !part)) return;
    this.drop();
    let geo, mat;
    if (part) {
      geo = part.geo.clone(); mat = part.mat;
      const cells = new Float32Array(CHIPS * 4);
      for (let i = 0; i < CHIPS; i++) cells.set(part.cell, i * 4);
      geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(cells, 4));
    } else {
      geo = new THREE.BoxGeometry(0.045, 0.003, 0.034);
      mat = new THREE.MeshStandardMaterial({ color: packColors(it)[2], roughness: 0.8 });
    }
    this.model = !!part;
    this.mesh = new THREE.InstancedMesh(geo, mat, CHIPS);
    this.mesh.frustumCulled = false; this.mesh.receiveShadow = true;
    for (let i = 0; i < CHIPS; i++) this.mesh.setMatrixAt(i, ZERO);
    this.scene.add(this.mesh);
  }
  drop() {
    if (!this.mesh) return;
    this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.dispose();
    if (!this.model) this.mesh.material.dispose();                 // the model material belongs to models.js
    this.mesh = null; this.bits.length = 0;
  }
  clear() { this.drop(); for (const p of this.puffs) { this.scene.remove(p.mesh); p.mesh.material.dispose(); } this.puffs.length = 0; }

  // o: the floor item {i, x, y, z}; dir: away from what it hit
  pop(o, dir = [0, 1, 0]) {
    this.ensure(ITEMS[o.i]);
    const calm = SET.reduceMotion || SET.preset === 'low';
    const at = new THREE.Vector3(o.x, o.y, o.z), n = new THREE.Vector3(dir[0], dir[1], dir[2]);
    for (let k = calm ? 9 : 24; k > 0; k--) {
      if (this.bits.length >= CHIPS) this.bits.shift();
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).normalize().multiplyScalar(0.7 + Math.random() * 1.6).addScaledVector(n, 0.8 + Math.random() * 1.2);
      this.bits.push({ p: at.clone().addScaledVector(n, 0.03).addScaledVector(v, 0.02), v, r: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
        w: new THREE.Vector3((Math.random() - 0.5) * 18, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 18), s: 0.7 + Math.random() * 0.45, t: 0, down: false });
    }
    for (let k = calm ? 2 : 4; k > 0; k--) this.puff(at, n);
    this.popSound(at);
  }
  puff(at, n) {
    if (this.puffs.length >= PUFFS) return;
    if (!this.puffTex) {
      const cv = document.createElement('canvas'); cv.width = cv.height = 64;
      const c = cv.getContext('2d'), g = c.createRadialGradient(32, 32, 2, 32, 32, 31);
      g.addColorStop(0, 'rgba(255,244,214,0.75)'); g.addColorStop(0.5, 'rgba(255,236,190,0.28)'); g.addColorStop(1, 'rgba(255,236,190,0)');
      c.fillStyle = g; c.fillRect(0, 0, 64, 64);
      this.puffTex = new THREE.CanvasTexture(cv); this.puffTex.colorSpace = THREE.SRGBColorSpace;
    }
    const mesh = new THREE.Mesh(this.puffGeo, new THREE.MeshBasicMaterial({ map: this.puffTex, transparent: true, depthWrite: false }));
    mesh.position.copy(at).addScaledVector(n, 0.05);
    mesh.scale.setScalar(0.01);
    this.scene.add(mesh);
    this.puffs.push({ mesh, t: 0, v: new THREE.Vector3((Math.random() - 0.5) * 0.7, 0.15 + Math.random() * 0.35, (Math.random() - 0.5) * 0.7).addScaledVector(n, 0.35), size: 0.22 + Math.random() * 0.16 });
  }
  update(dt) {
    if (this.bits.length && this.mesh) {
      let i = 0;
      for (const b of this.bits) {
        b.t += dt;
        if (!b.down) {
          b.v.y -= 9.81 * dt; b.v.multiplyScalar(1 - Math.min(1, dt * 0.9));                   // light: the air slows them
          b.p.addScaledVector(b.v, dt);
          b.r.x += b.w.x * dt; b.r.y += b.w.y * dt; b.r.z += b.w.z * dt;
          if (b.p.y < 0.008) {
            b.p.y = 0.008;
            if (b.v.y < -1) { b.v.y *= -0.2; b.v.x *= 0.5; b.v.z *= 0.5; b.w.multiplyScalar(0.4); }
            else { b.down = true; b.r.x = (Math.random() - 0.5) * 0.3 + (Math.random() < 0.5 ? Math.PI : 0); b.r.z = (Math.random() - 0.5) * 0.3; }
          }
        }
        const left = Math.min(1, Math.max(0, (LIFE - b.t) / 0.6));
        this.mesh.setMatrixAt(i++, _m.compose(b.p, _q.setFromEuler(b.r), _s.setScalar(b.s * left)));
      }
      this.bits = this.bits.filter(b => b.t < LIFE);
      for (; i < CHIPS; i++) this.mesh.setMatrixAt(i, ZERO);
      this.mesh.instanceMatrix.needsUpdate = true;
      this.idle = false;
    } else if (this.mesh && !this.idle) {
      for (let i = 0; i < CHIPS; i++) this.mesh.setMatrixAt(i, ZERO);
      this.mesh.instanceMatrix.needsUpdate = true; this.idle = true;
    }
    for (const p of this.puffs) {
      p.t += dt;
      const k = Math.min(1, p.t / 0.55);
      p.mesh.position.addScaledVector(p.v, dt * (1 - k * 0.7));
      p.mesh.scale.setScalar(p.size * (0.35 + Math.sqrt(k)));
      p.mesh.quaternion.copy(this.camera.quaternion);
      p.mesh.material.opacity = 1 - k;
      if (k >= 1) { this.scene.remove(p.mesh); p.mesh.material.dispose(); }
    }
    this.puffs = this.puffs.filter(p => p.t < 0.55);
  }

  // ---------- sound: a dull pop (short noise falling in pitch) and the crackle of the foil ----------
  popSound(at) {
    const vol = (SET.volMaster / 100) * (SET.volSfx / 100);
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC || vol <= 0) return;
    try {
      this.ac ||= new AC();
      const ac = this.ac, t = ac.currentTime + 0.005;
      if (ac.state === 'suspended') ac.resume();
      _p.copy(at).sub(this.camera.position);
      const d = _p.length();
      const out = ac.createGain(); out.gain.value = vol * 0.9 / (1 + d * d * 0.08);
      const pan = ac.createStereoPanner ? ac.createStereoPanner() : null;
      if (pan) { _v.set(1, 0, 0).applyQuaternion(this.camera.quaternion); pan.pan.value = d > 0.1 ? Math.max(-0.8, Math.min(0.8, _p.dot(_v) / d)) : 0; out.connect(pan); pan.connect(ac.destination); }
      else out.connect(ac.destination);
      const sr = ac.sampleRate, len = Math.floor(sr * 0.5), buf = ac.createBuffer(1, len, sr), a = buf.getChannelData(0);
      let crack = 0;
      for (let i = 0; i < len; i++) {
        const s = i / sr;
        if (Math.random() < 0.012 * Math.exp(-s * 7)) crack = 0.5 + Math.random() * 0.5;      // single crackles
        crack *= 0.965;
        a[i] = (Math.random() * 2 - 1) * (Math.exp(-s * 55) + crack * 0.35 * Math.exp(-s * 5));
      }
      const src = ac.createBufferSource(); src.buffer = buf;
      const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(1500, t); f.frequency.linearRampToValueAtTime(7000, t + 0.09); f.Q.value = 0.8;
      src.connect(f); f.connect(out);
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(320, t); o.frequency.exponentialRampToValueAtTime(70, t + 0.09);
      g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      o.connect(g); g.connect(out);
      src.start(t); o.start(t); o.stop(t + 0.14);
      src.onended = () => { out.disconnect(); pan?.disconnect(); };
    } catch (e) { console.warn('[effects] no sound', e); }
  }
}
void _e;
