// Short effects of item reactions (design 27.2): a chips bag pops, glass shatters, cans clank, flour bursts into dust,
// eggs and tomatoes splat, drink cartons burst. Flying bits, puffs, puddles and sounds made in code. Every player's
// game makes its own effect when the host says REACT; nothing here changes the game.
import * as THREE from 'three';
import { SET } from '../core/settings.js';
import { ITEMS } from '../data/items.js';
import { reactOf } from '../data/models.js';
import { modelPart, packColors, packMess, packDry } from './models.js';

const PUFFS = 16, LIFE = 7, PUDDLES = 12, PUDDLE_LIFE = 45;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _v = new THREE.Vector3();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const R = (a = 1) => (Math.random() - 0.5) * a;

// one InstancedMesh for all flying bits of one form; they fall, come to rest on the floor and shrink away
class Bits {
  constructor(scene, geo, mat, cap, { air = 0.9, own = true } = {}) {
    this.scene = scene; this.cap = cap; this.air = air; this.own = own; this.list = []; this.idle = false;
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.frustumCulled = false; this.mesh.receiveShadow = true;
    for (let i = 0; i < cap; i++) this.mesh.setMatrixAt(i, ZERO);
    scene.add(this.mesh);
  }
  add(at, n, { speed = 1, up = 1, size = 1, life = LIFE, color = null } = {}) {
    if (this.list.length >= this.cap) this.list.shift();
    const v = new THREE.Vector3(R(), Math.random() * 0.8, R()).normalize().multiplyScalar((0.7 + Math.random() * 1.6) * speed).addScaledVector(n, (0.8 + Math.random() * 1.2) * up);
    this.list.push({ p: at.clone().addScaledVector(n, 0.03).addScaledVector(v, 0.02), v, r: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6), w: new THREE.Vector3(R(18), R(12), R(18)),
      s: (0.7 + Math.random() * 0.45) * size, t: 0, life, down: false, color });
  }
  update(dt) {
    if (!this.list.length) {
      if (!this.idle) { for (let i = 0; i < this.cap; i++) this.mesh.setMatrixAt(i, ZERO); this.mesh.instanceMatrix.needsUpdate = true; this.idle = true; }
      return;
    }
    let i = 0;
    for (const b of this.list) {
      b.t += dt;
      if (!b.down) {
        b.v.y -= 9.81 * dt; b.v.multiplyScalar(1 - Math.min(1, dt * this.air));                   // the air slows light things
        b.p.addScaledVector(b.v, dt);
        b.r.x += b.w.x * dt; b.r.y += b.w.y * dt; b.r.z += b.w.z * dt;
        if (b.p.y < 0.008) {
          b.p.y = 0.008;
          if (b.v.y < -1) { b.v.y *= -0.2; b.v.x *= 0.5; b.v.z *= 0.5; b.w.multiplyScalar(0.4); }
          else { b.down = true; b.r.x = R(0.3) + (Math.random() < 0.5 ? Math.PI : 0); b.r.z = R(0.3); }
        }
      }
      const left = Math.min(1, Math.max(0, (b.life - b.t) / 0.6));
      if (b.color) this.mesh.setColorAt(i, b.color);
      this.mesh.setMatrixAt(i++, _m.compose(b.p, _q.setFromEuler(b.r), _s.setScalar(b.s * left)));
    }
    this.list = this.list.filter(b => b.t < b.life);
    for (; i < this.cap; i++) this.mesh.setMatrixAt(i, ZERO);
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.idle = false;
  }
  drop() { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.dispose(); if (this.own) this.mesh.material.dispose(); this.list.length = 0; }
}

export class Effects {
  constructor(scene, camera) {
    this.scene = scene; this.camera = camera;
    this.chips = null; this.chipModel = false; this.shards = null; this.drops = null;
    this.puffs = []; this.puddles = [];
    this.flat = new THREE.PlaneGeometry(1, 1);
    this.puffTex = null; this.puddleTex = null;
    this.ac = null; this.sounds = {};
  }
  // everything still flying or lying around (for the tests)
  get bits() { return [this.chips, this.shards, this.drops].flatMap(b => (b ? b.list : [])); }
  // loose chips; made again once the real chip model is there
  ensureChips(it) {
    const part = modelPart(it, 'crumb'), n = 72;
    if (this.chips && (this.chipModel || !part)) return;
    this.chips?.drop();
    let geo, mat;
    if (part) {
      geo = part.geo.clone(); mat = part.mat;                       // the model material belongs to models.js
      const cells = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) cells.set(part.cell, i * 4);
      geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(cells, 4));
    } else {
      geo = new THREE.BoxGeometry(0.045, 0.003, 0.034);
      mat = new THREE.MeshStandardMaterial({ color: packColors(it)[2], roughness: 0.8 });
    }
    this.chipModel = !!part;
    this.chips = new Bits(this.scene, geo, mat, n, { own: !part });
  }
  clear() {
    for (const k of ['chips', 'shards', 'drops']) { this[k]?.drop(); this[k] = null; }
    for (const p of [...this.puffs, ...this.puddles]) { this.scene.remove(p.mesh); p.mesh.material.dispose(); }
    this.puffs.length = 0; this.puddles.length = 0;
  }

  // o: the floor item {i, x, y, z}; dir: away from what it hit
  react(o, dir = [0, 1, 0]) {
    const it = ITEMS[o.i], kind = reactOf(it)?.kind || 'pop', calm = SET.reduceMotion || SET.preset === 'low', part = calm ? 0.4 : 1;
    const at = new THREE.Vector3(o.x, o.y, o.z), n = new THREE.Vector3(dir[0], dir[1], dir[2]), mess = packMess(it);
    if (kind === 'pop') {
      this.ensureChips(it);
      for (let k = calm ? 9 : 24; k > 0; k--) this.chips.add(at, n);
      for (let k = calm ? 2 : 4; k > 0; k--) this.puff(at, n, '#fff0c8');
    } else if (kind === 'glass') {
      this.shards ||= new Bits(this.scene, new THREE.TetrahedronGeometry(0.017).scale(1, 0.28, 0.8), new THREE.MeshStandardMaterial({ roughness: 0.1, metalness: 0.1, envMapIntensity: 1.4 }), 110, { air: 0.3 });
      const g = new THREE.Color(packColors(it)[2]);
      for (let k = Math.round(34 * part); k > 0; k--) this.shards.add(at, n, { speed: 1.25, size: 0.6 + Math.random() * 1.3, life: 16, color: g.clone().offsetHSL(0, 0, R(0.16)) });
      if (!packDry(it)) { this.splash(at, n, mess, Math.round(16 * part), 1.2); this.puddle(at, n, mess, 0.55, 0.62); }
    } else if (kind === 'dust') {
      for (let k = calm ? 4 : 10; k > 0; k--) this.puff(at, n, mess, 2.3, 1.5);
      this.splash(at, n, mess, Math.round(12 * part), 0.8);
      this.puddle(at, n, mess, 0.5, 0.85);
    } else if (kind === 'splat' || kind === 'splash') {
      const wet = kind === 'splash';
      this.splash(at, n, mess, Math.round((wet ? 26 : 14) * part), wet ? 1.3 : 0.9);
      this.puddle(at, n, mess, wet ? 0.62 : 0.32, wet ? 0.85 : 0.9);
    }
    this.sound(at, kind);
  }
  // packaging torn off (design 30.4)
  tear(at) {
    this.splash(at, new THREE.Vector3(0, 1, 0), '#b58e5a', SET.reduceMotion || SET.preset === 'low' ? 4 : 12, 0.7);
    this.sound(at, 'tear', 0.8);
  }
  splash(at, n, color, count, speed) {
    this.drops ||= new Bits(this.scene, new THREE.IcosahedronGeometry(0.008, 0), new THREE.MeshStandardMaterial({ roughness: 0.25, metalness: 0 }), 90, { air: 0.4 });
    const c = new THREE.Color(color);
    for (let k = 0; k < count; k++) this.drops.add(at, n, { speed, size: 0.5 + Math.random() * 0.9, life: 1.6 + Math.random(), color: c });
  }
  puff(at, n, color, size = 1, life = 1) {
    if (this.puffs.length >= PUFFS) return;
    if (!this.puffTex) {
      const cv = document.createElement('canvas'); cv.width = cv.height = 64;
      const c = cv.getContext('2d'), g = c.createRadialGradient(32, 32, 2, 32, 32, 31);
      g.addColorStop(0, 'rgba(255,255,255,0.75)'); g.addColorStop(0.5, 'rgba(255,255,255,0.28)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g; c.fillRect(0, 0, 64, 64);
      this.puffTex = new THREE.CanvasTexture(cv); this.puffTex.colorSpace = THREE.SRGBColorSpace;
    }
    const mesh = new THREE.Mesh(this.flat, new THREE.MeshBasicMaterial({ map: this.puffTex, color, transparent: true, depthWrite: false }));
    mesh.position.copy(at).addScaledVector(n, 0.05);
    mesh.scale.setScalar(0.01);
    this.scene.add(mesh);
    this.puffs.push({ mesh, t: 0, life: 0.55 * life, v: new THREE.Vector3(R(0.7), 0.15 + Math.random() * 0.35, R(0.7)).addScaledVector(n, 0.35), size: (0.22 + Math.random() * 0.16) * size });
  }
  // a stain on the floor: under the thing, or below the wall it hit. On top of furniture there is none
  puddle(at, n, color, size, opacity) {
    const level = n.y > 0.6, onFloor = level && at.y < 0.35;
    if (level && !onFloor) return;
    if (!this.puddleTex) {
      const cv = document.createElement('canvas'); cv.width = cv.height = 128;
      const c = cv.getContext('2d'); c.fillStyle = '#000000'; c.fillRect(0, 0, 128, 128); c.fillStyle = '#ffffff';      // white = wet
      const blob = (x, y, r) => { c.beginPath(); c.ellipse(x, y, r, r * (0.8 + Math.random() * 0.3), Math.random() * 3, 0, Math.PI * 2); c.fill(); };
      for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, r = 14 + Math.random() * 14; blob(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 13 + Math.random() * 9); }
      for (let i = 0; i < 12; i++) { const a = Math.random() * 6.3, r = 44 + Math.random() * 13; blob(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 1.5 + Math.random() * 3.5); }
      this.puddleTex = new THREE.CanvasTexture(cv);
    }
    if (this.puddles.length >= PUDDLES) { const p = this.puddles.shift(); this.scene.remove(p.mesh); p.mesh.material.dispose(); }
    const mesh = new THREE.Mesh(this.flat, new THREE.MeshStandardMaterial({ alphaMap: this.puddleTex, color, roughness: 0.18, metalness: 0, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }));
    mesh.rotation.set(-Math.PI / 2, 0, Math.random() * 6.3);
    mesh.position.set(at.x + (onFloor ? 0 : n.x * 0.12), 0.004 + this.puddles.length * 0.0002, at.z + (onFloor ? 0 : n.z * 0.12));
    mesh.scale.setScalar(0.01);
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.puddles.push({ mesh, t: onFloor ? 0 : -Math.sqrt(Math.max(0, at.y) / 4.9), size: size * (0.85 + Math.random() * 0.3), opacity });   // t < 0: still falling
  }
  update(dt) {
    this.chips?.update(dt); this.shards?.update(dt); this.drops?.update(dt);
    for (const p of this.puffs) {
      p.t += dt;
      const k = Math.min(1, p.t / p.life);
      p.mesh.position.addScaledVector(p.v, dt * (1 - k * 0.7));
      p.mesh.scale.setScalar(p.size * (0.35 + Math.sqrt(k)));
      p.mesh.quaternion.copy(this.camera.quaternion);
      p.mesh.material.opacity = 1 - k;
      if (k >= 1) { this.scene.remove(p.mesh); p.mesh.material.dispose(); }
    }
    this.puffs = this.puffs.filter(p => p.t < p.life);
    for (const p of this.puddles) {
      p.t += dt;
      const g = Math.max(0, Math.min(1, p.t / 0.7));
      p.mesh.scale.setScalar(p.size * (0.35 + 0.65 * Math.sqrt(g)));
      p.mesh.material.opacity = p.opacity * Math.min(1, g * 4) * Math.max(0, Math.min(1, (PUDDLE_LIFE - p.t) / 4));
      if (p.t >= PUDDLE_LIFE) { this.scene.remove(p.mesh); p.mesh.material.dispose(); }
    }
    this.puddles = this.puddles.filter(p => p.t < PUDDLE_LIFE);
  }

  // ---------- sounds, computed once per kind ----------
  wave(kind, sr) {
    const throat = { moan: [1.5, 82, -14, 0.5], growl: [0.8, 96, 34, 1], bite: [0.55, 128, -48, 1], zdie: [1.15, 118, -66, 0.8], hurt: [0.4, 178, -70, 0.45] }[kind];      // length, pitch, how it slides, how rough
    const len = Math.floor(sr * (throat ? throat[0] : kind === 'glass' ? 0.9 : 0.55)), a = new Float32Array(len), T = Math.PI * 2;
    let crack = 0, low = 0, low2 = 0, turn = 0, f1 = 0, f2 = 0, g1 = 0, g2 = 0;
    const tones = kind === 'glass' ? Array.from({ length: 16 }, (_, i) => ({ f: 1900 + Math.random() * 6500, t: i < 6 ? Math.random() * 0.02 : 0.05 + Math.random() * 0.45, d: 14 + Math.random() * 26, g: 0.1 + Math.random() * 0.12 }))
      : kind === 'dent' ? [[310, 16, 0.4], [742, 20, 0.3], [1290, 26, 0.24], [2170, 34, 0.18], [3350, 45, 0.1]].map(([f, d, g]) => ({ f, d, g, t: 0 }))
      : kind === 'till' ? [[1568, 11, 0.26, 0.05], [2093, 9, 0.24, 0.05], [3136, 13, 0.12, 0.05], [2637, 8, 0.24, 0.15], [4186, 13, 0.1, 0.15]].map(([f, d, g, t]) => ({ f, d, g, t })) : [];
    for (let i = 0; i < len; i++) {
      const s = i / sr, noise = Math.random() * 2 - 1;
      let v = 0;
      for (const k of tones) if (s > k.t) v += Math.sin((s - k.t) * T * k.f) * Math.exp(-(s - k.t) * k.d) * k.g;
      if (throat) {                                                // a voice: a rough buzz of the throat through two resonances of an open mouth
        const [L, f, slide, rough] = throat, u = s / L; low += (noise - low) * 0.02;
        turn += (f + slide * u + low * 90 * rough + Math.sin(T * 5.2 * s) * 3) / sr;
        const buzz = ((turn % 1) * 2 - 1) * (1 - rough * 0.45 * (0.5 + 0.5 * Math.sin(T * 27 * s))) + noise * 0.22 * rough;
        const ring = (x, hz, q) => { const k = 2 * Math.sin(Math.PI * hz / sr); return [k, q, x]; };
        const [k1] = ring(0, 420 + 160 * Math.sin(u * Math.PI)), [k2] = ring(0, 1050 - 250 * u);
        f1 += k1 * g1; g1 += k1 * (buzz - f1 - 0.28 * g1); f2 += k2 * g2; g2 += k2 * (buzz - f2 - 0.3 * g2);
        v = (g1 * 0.62 + g2 * 0.3) * Math.min(1, s * (kind === 'moan' ? 5 : 22), (L - s) * (kind === 'moan' ? 3 : 8));
      } else if (kind === 'coin') {                                // coins sliding together
        for (const [f, at] of [[4100, 0], [5300, 0.05], [4600, 0.11], [6100, 0.13]]) if (s > at) v += Math.sin(T * f * (s - at)) * Math.exp(-(s - at) * 34) * 0.2;
      } else if (kind === 'bell') v = [660, 990, 1320].reduce((q, f, k) => q + Math.sin(T * f * s) * Math.exp(-s * (5 + k * 3)) * 0.2, 0);
      else if (kind === 'pop') {                                   // a dull bang and the crackle of the foil
        if (Math.random() < 0.012 * Math.exp(-s * 7)) crack = 0.5 + Math.random() * 0.5;
        crack *= 0.965; low += (noise - low) * Math.min(1, 0.25 + s * 6);
        v = low * (Math.exp(-s * 55) + crack * 0.35 * Math.exp(-s * 5)) + Math.sin(T * (70 * s + 10 * (1 - Math.exp(-s * 25)))) * Math.exp(-s * 45) * 0.8;
      } else if (kind === 'whoosh') {                              // air: a band of noise that swells and fades
        const e = s < 0.24 ? Math.sin(s / 0.24 * Math.PI) ** 2 : 0, k = 0.06 + 0.22 * e; low += (noise - low) * k; low2 += (low - low2) * 0.05; v = (low - low2) * 1.5 * e;
      } else if (kind === 'thud') {                                // something hard: a low knock with a short click
        low += (noise - low) * 0.22; v = Math.sin(T * (120 * s + 3.5 * (1 - Math.exp(-s * 40)))) * Math.exp(-s * 30) * 0.75 + low * Math.exp(-s * 75) * 1.6;
      } else if (kind === 'tear') {                                // cardboard: a dry rip in small jerks
        if (Math.random() < 0.006) crack = 0.4 + Math.random() * 0.6;
        crack *= 0.994; low += (noise - low) * 0.45; low2 += (low - low2) * 0.08; v = (low - low2) * (0.18 + crack) * 1.1 * Math.min(1, s * 40, (len / sr - s) * 9);
      } else if (kind === 'glass') v += noise * (Math.exp(-s * 60) * 0.7 + Math.exp(-s * 9) * 0.05);
      else if (kind === 'till') v += noise * Math.exp(-s * 70) * 0.35;                                  // the drawer jumps out and the bell rings
      else if (kind === 'saw') {                                   // a blade running through something: a rough buzz
        low += (noise - low) * 0.4; v = ((s * 118 % 1) * 2 - 1) * 0.2 * (0.75 + 0.25 * Math.sin(T * 21 * s)) + low * 0.22; v *= Math.min(1, s * 25, (len / sr - s) * 14);
      } else if (kind === 'grind') {                               // steel rollers: a low growl with crunching
        if (Math.random() < 0.004) crack = 0.6 + Math.random() * 0.4;
        crack *= 0.985; low += (noise - low) * 0.3; v = Math.sin(T * 64 * s) * 0.16 + low * (0.35 + 0.35 * Math.sin(T * 38 * s)) * 0.7 + low * crack * 0.9; v *= Math.min(1, s * 25, (len / sr - s) * 14);
      } else if (kind === 'press') {                               // the piston hisses down and hits
        const u = s - 0.3; low += (noise - low) * 0.5; v = u < 0 ? low * 0.16 * Math.min(1, s * 12) : Math.sin(T * 78 * u) * Math.exp(-u * 24) * 0.85 + low * Math.exp(-u * 38) * 0.7;
      } else if (kind === 'beep') v = s < 0.09 ? Math.sin(T * 1320 * s) * 0.3 * Math.min(1, s * 300, (0.09 - s) * 300) : 0;
      else if (kind === 'dent') v += noise * Math.exp(-s * 130) * 0.6;
      else {                                                       // dust: soft thump and hiss; splat and splash: a wet slap
        const wet = kind !== 'dust', k = wet ? 0.1 + 0.12 * Math.exp(-s * 30) : 0.05;
        low += (noise - low) * k; low2 += (low - low2) * 0.5;
        v = low2 * (wet ? 5 : 6) * Math.exp(-s * (wet ? 20 : 13)) + (wet ? low2 * 1.6 * Math.exp(-s * 6) * Math.max(0, Math.sin(s * 90 + Math.sin(s * 31) * 3)) : noise * 0.07 * Math.exp(-s * 8));
      }
      a[i] = Math.max(-1, Math.min(1, v));
    }
    return a;
  }
  sound(at, kind, loud = 1, pitch = 1) {
    const vol = (SET.volMaster / 100) * (SET.volSfx / 100) * loud;
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC || vol <= 0) return;
    try {
      this.ac ||= new AC();
      const ac = this.ac;
      if (ac.state === 'suspended') ac.resume();
      if (!this.sounds[kind]) { const a = this.wave(kind, ac.sampleRate), b = ac.createBuffer(1, a.length, ac.sampleRate); b.getChannelData(0).set(a); this.sounds[kind] = b; }
      _p.copy(at).sub(this.camera.position);
      const d = _p.length(), out = ac.createGain(); out.gain.value = vol * 0.9 / (1 + d * d * 0.08);
      const pan = ac.createStereoPanner ? ac.createStereoPanner() : null;
      if (pan) { _v.set(1, 0, 0).applyQuaternion(this.camera.quaternion); pan.pan.value = d > 0.1 ? Math.max(-0.8, Math.min(0.8, _p.dot(_v) / d)) : 0; out.connect(pan); pan.connect(ac.destination); }
      else out.connect(ac.destination);
      const src = ac.createBufferSource(); src.buffer = this.sounds[kind]; src.playbackRate.value = pitch * (0.92 + Math.random() * 0.16);
      src.connect(out); src.start();
      src.onended = () => { out.disconnect(); pan?.disconnect(); };
    } catch (e) { console.warn('[effects] no sound', e); }
  }
}
