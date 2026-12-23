// What you see of the raid (design 31 and 32): zombies in the clothes of the job they had, how they walk, hit, stumble, fall and
// get up again, arms and legs that come off, the coins and materials they leave, damage numbers. Only shown: raid.js on the
// host decides. Every body part is one instanced mesh per job, so 25 walking and 40 lying zombies stay a few dozen draw calls.
//
// One figure is thirteen bones: 0 pelvis, 1 chest, 2 head, 3 4 upper arms, 5 6 forearms, 7 8 thighs, 9 10 shins, 11 12 feet,
// the right one first. a.wp / a.wq are their joints and turns in the world. They come from the movements in models/zombies.glb
// (made by .blender/zombies.py), or from a ragdoll while it falls (game/ragdoll.js); hits, aiming and drawing all use them.
import * as THREE from 'three';
import { RATES } from '../config.js';
import { SET } from '../core/settings.js';
import { JOBS, KINDS, RAID, RIG, crawls } from '../data/zombies.js';
import { MATERIALS } from '../game/craft.js';
import { solid, bodyMaterial } from '../game/hands.js';
import { MODE } from '../game/raid.js';
import { Ragdoll, Piece } from '../game/ragdoll.js';
import { Numbers } from './numbers.js';

const CAP = RAID.alive + RAID.bodies + 8, BONES = 13;
const PARTS = { pelvis: 1, chest: 1, head: 1, upper: 2, fore: 2, thigh: 2, shin: 2, foot: 2 };      // in the order of the bones
const SIDE = [0, 1, 2, 4, 3, 6, 5, 8, 7, 10, 9, 12, 11];                                          // the same bone on the other side
const VOICE = { walker: 1, runner: 1.28, brute: 0.68 };
const V = () => new THREE.Vector3(), FORWARD = new THREE.Vector3(0, 0, -1), UP = new THREE.Vector3(0, 1, 0);
const _a = V(), _p = V(), _r = V(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = V(), ONE = new THREE.Vector3(1, 1, 1), WHITE = new THREE.Color(1, 1, 1), HOT = new THREE.Color(2.6, 1.5, 1.4), _col = new THREE.Color(), NONE = new THREE.Matrix4().makeScale(0, 0, 0);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), shade = (hex, k) => new THREE.Color(hex).multiplyScalar(k).getHex(), smooth = t => t * t * (3 - 2 * t);
const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

// ---------- shapes ----------
// a node of zombies.glb -> geometry. Its colours are stored as square roots, u says how much a part glows (the eyes)
function geoOf(prims) {
  const p = prims[0], n = p.pos.length / 3, per = p.surf.length / n, col = new Float32Array(n * 3), g = new THREE.BufferGeometry();
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { const v = p.surf[i * per + c]; col[i * 3 + c] = v * v * (1 + 16 * p.uv[i * 2]); }
  g.setAttribute('position', new THREE.BufferAttribute(p.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(p.nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(p.index, 1));
  return g;
}
// without the file: plain blocks in the colours of the job
function plainGeos(J) {
  const K = RIG[J.kind || 'walker'], { shirt, pants, hair } = J, SKIN = 0x8dab67, limb = (w, len, col) => solid([[w * 2, len, w * 2.1, 0, -len / 2, 0, col, { b: 0.014 }]]);
  return {
    pelvis: solid([[K.tw * 1.8, K.waist + 0.12, K.td * 1.9, 0, 0.03, 0, pants, { b: 0.02 }]]),
    chest: solid([[K.tw * 2, K.neck, K.td * 2, 0, K.neck / 2, 0, shirt, { b: 0.028 }]]),
    head: solid([[K.hw * 2, K.head, K.hw * 2, 0, K.head / 2, 0, SKIN, { b: 0.028 }], [K.hw * 2.06, 0.08, K.hw * 2.06, 0, K.head - 0.02, 0, hair, { b: 0.02 }], ...[-1, 1].map(s => [0.05, 0.04, 0.012, s * K.hw * 0.45, K.head * 0.6, -K.hw, 0xffb43c, { b: 0.003 }])]),
    upper: limb(K.aw, K.upper, shirt), fore: limb(K.aw * 0.85, K.fore + 0.12, SKIN), thigh: limb(K.lw, K.thigh, pants), shin: limb(K.lw * 0.85, K.shin, shade(pants, 0.9)),
    foot: solid([[K.lw * 1.6, K.ankle, 0.26, 0, -K.ankle / 2, -0.05, 0x3a332c, { b: 0.018 }]]),
  };
}
const plainStump = () => solid([[0.1, 0.06, 0.1, 0, -0.02, 0, 0x5a1a14, { b: 0.014 }], [0.036, 0.05, 0.036, 0, -0.06, 0, 0xe6dfc8, { b: 0.008 }]]);

export class Zombies {
  constructor(scene, fx) {
    this.scene = scene; this.fx = fx; this.mat = bodyMaterial(); this.mat.emissive.set(0x10140c);
    this.nodes = null; this.clips = { walker: {}, runner: {}, brute: {} };
    this.jobs = JOBS.map(() => null);                        // job -> {part: InstancedMesh}
    this.stump = null; this.stumps = 0;
    this.list = new Map();                                   // z0 -> what the figure does now
    this.blocks = [];
    this.numbers = new Numbers(scene, 14);
    this.lootMeshes = null; this.lootKey = ''; this.things = []; this.t = 0;
    this.lp = new Float32Array(3); this.lq = new Float32Array(BONES * 4); this.lq2 = new Float32Array(BONES * 4); this.lp2 = new Float32Array(3);
  }
  // the file arrived (models.js): real shapes and movements from now on. nodes: Map as parseGlb gives it, with .clips
  setModel(nodes) {
    if (!nodes) return;                                      // the file is missing: plain blocks
    this.nodes = nodes;
    for (const c of nodes.clips || []) if (this.clips[c.kind]) this.clips[c.kind][c.name] = c;
    this.jobs.forEach((J, j) => { if (!J) return; const g = this.geos(j); for (const k of Object.keys(PARTS)) { J[k].geometry.dispose(); J[k].geometry = g[k]; } });
    if (this.stump) { this.stump.geometry.dispose(); this.stump.geometry = this.stumpGeo(); }
  }
  geos(j) {
    const id = JOBS[j].id;
    if (!this.nodes || Object.keys(PARTS).some(k => !this.nodes.has(id + '.' + k))) return plainGeos(JOBS[j]);
    return Object.fromEntries(Object.keys(PARTS).map(k => [k, geoOf(this.nodes.get(id + '.' + k))]));
  }
  stumpGeo() { return this.nodes?.has('stump') ? geoOf(this.nodes.get('stump')) : plainStump(); }
  instanced(geo, n) {
    const m = new THREE.InstancedMesh(geo, this.mat, n);
    m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.count = 0; m.visible = false;
    m.setColorAt(0, WHITE);                                  // from the start with colours: no new shader in the middle of a fight
    this.scene.add(m); return m;
  }
  meshes(j) {
    if (this.jobs[j]) return this.jobs[j];
    const g = this.geos(j);
    return (this.jobs[j] = Object.fromEntries(Object.entries(PARTS).map(([k, n]) => [k, this.instanced(g[k], CAP * n)])));
  }
  // everything of the old place is gone; the street gets its figures ready before the first one walks in
  clear(ready = false, L = null) {
    this.list.clear(); this.numbers.clear(); this.things = []; this.lootKey = ''; this.blocks = L?.blocks || [];
    if (ready) { JOBS.forEach((_, j) => this.meshes(j)); this.stump ||= this.instanced(this.stumpGeo(), 80); this.lootReady(); }
    for (const J of this.jobs) if (J) for (const m of Object.values(J)) { m.count = 0; m.visible = false; }
    if (this.stump) { this.stump.count = 0; this.stump.visible = false; }
    if (this.lootMeshes) for (const m of Object.values(this.lootMeshes)) { m.count = 0; m.visible = false; }
  }
  ensure(z) {
    let a = this.list.get(z.z0);
    if (a) return a;
    const R = Math.random;
    a = { x: z.x, z: z.z, a: z.a, vx: 0, vz: 0, speed: 0, K: RIG[z.k], kind: z.k, voice: VOICE[z.k] || 1, size: 0.95 + ((z.z0 * 7919) % 100) / 1000, tint: 0.88 + ((z.z0 * 104729) % 100) / 500,
      clip: '', ph: R(), still: true, shot: null, st: 0, fp: new Float32Array(3), fq: new Float32Array(BONES * 4), fade: 0, fadeLen: 0,
      off: null, blow: null, hot: 0, moan: 2 + R() * 10, rag: null, was: 0, cut: [null, null, null, null], wp: new Float32Array(BONES * 3), wq: new Float32Array(BONES * 4) };
    this.list.set(z.z0, a);
    this.pose(a, z, 0);
    return a;
  }
  posOf(z) { return this.list.get(z.z0) || z; }
  // where one bone is, as a vector
  at(a, b, out = _p) { return out.set(a.wp[b * 3], a.wp[b * 3 + 1], a.wp[b * 3 + 2]); }

  // ---------- things that happen ----------
  // m: DMG from the host: {n, hd, b: part, d: [x, z] direction, r: 1 = it stumbles}
  hit(m, z) {
    const a = this.ensure(z), calm = SET.preset === 'low' || SET.reduceMotion, part = m.b || 0, d = m.d || [0, 0];
    a.hot = 0.12;
    const p = this.at(a, [1, 2, 5, 6, 9, 10][part] ?? 1).clone(); if (part < 2) p.y += part ? 0.12 : 0.2;
    this.numbers.add(m.n, p.x + (Math.random() - 0.5) * 0.3, p.y + 0.3, p.z + (Math.random() - 0.5) * 0.3, !!m.hd);
    this.fx.splash(p, UP, '#6e1f18', calm ? 4 : 10, 0.8);
    if (a.rag) { a.rag.impulse(part, d[0], d[1], 1.2); return; }
    a.blow = { t: 0, x: d[0], z: d[1], k: (part === 1 ? 0.5 : 0.32) * (a.kind === 'brute' ? 0.45 : 1) * (SET.reduceMotion ? 0.5 : 1), part };
    if (m.r === 1 && !crawls(z)) this.play(a, 'stagger'); else if (a.shot === 'bite' && a.kind !== 'brute') this.stop(a, 0.15);
  }
  // k: 'see' | 'bite' | 'down' (m: d direction, f force, b part)
  act(z, k, m = {}) {
    const a = this.ensure(z), at = this.at(a, 2).clone();
    if (k === 'down') { this.fall(a, z, m); this.fx.sound(at, 'growl', 0.7, a.voice * 0.9); return; }
    if (k === 'bite') { this.play(a, crawls(z) ? 'crawlbite' : 'bite'); this.fx.sound(at, 'bite', 0.8, a.voice); } else this.fx.sound(at, 'growl', a.kind === 'brute' ? 1.5 : 1.1, a.voice);
  }
  // an arm or a leg changed. m: {i: 0 right arm, 1 left arm, 2 right leg, 3 left leg, l: 1 bad, 2 gone, d}
  limb(z, m) {
    const a = this.ensure(z), leg = m.i >= 2, b = leg ? 7 + m.i : 5 + m.i;
    if (m.l !== 2) { this.fx.sound(this.at(a, b).clone(), 'thud', 0.5, 0.7); return; }
    if (a.cut[m.i]) return;
    const K = a.K, s = a.size, d = m.d || [0, 0];
    a.cut[m.i] = new Piece(a.wp, a.wq, b, (leg ? K.shin : K.fore + 0.09) * s, (leg ? K.lw * 0.8 : K.aw) * s, this.blocks, d[0], d[1]);
    a.cut[m.i].wp = Float32Array.from(a.wp); a.cut[m.i].wq = Float32Array.from(a.wq);
    a.rag?.cut(m.i);
    const at = this.at(a, b).clone(), calm = SET.preset === 'low' || SET.reduceMotion;
    this.fx.splash(at, UP, '#6e1f18', calm ? 6 : 18, 1.3); this.fx.sound(at, 'splat', 0.9, 0.75); this.fx.puddle(at.setY(0.1), UP, '#4a1410', 0.5, 0.7);
  }
  die(z) {
    const known = this.list.has(z.z0), a = this.ensure(z), d = z.d || [0, 0];
    if (z.old) {                                             // it lay there before you came
      if (!known) { a.x = z.x; a.z = z.z; a.a = z.a; this.pose(a, z, 0); }
      const w = z.z0 * 2.4; this.fall(a, z, { d: [Math.sin(w), Math.cos(w)], f: 2.5, b: 0 }); a.rag.settle(); a.rag.bones(a.wp, a.wq); a.fade = 0; return;
    }
    this.fall(a, z, { d, f: z.f || 2, b: z.b || 0 });
    const p = this.at(a, 1).clone();
    this.fx.sound(p, 'zdie', 1, a.voice);
    this.fx.puddle(p.set(p.x + d[0] * 0.5, 0.1, p.z + d[1] * 0.5), UP, '#4a1410', a.kind === 'brute' ? 1.3 : 0.9, 0.7);
    // not too many falling at once: the oldest come to rest
    const live = [...this.list.values()].filter(q => q.dead && q.rag && !q.rag.rest);
    for (let i = 0; i < live.length - RAID.active; i++) { const q = live[i]; q.rag.settle(); q.rag.bones(q.wp, q.wq); q.fade = 0; }
  }
  // from now on it is a loose body
  fall(a, z, m) {
    a.dead = !!z.dead; a.shot = null; a.off = null; a.blow = null;
    if (!a.rag) {
      this.snap(a, 0.1);
      a.rag = new Ragdoll(a.K, a.size, a.wp, a.wq, this.blocks, clamp(a.vx, -4, 4), clamp(a.vz, -4, 4));
      a.cut.forEach((c, i) => { if (c || z.limbs?.[i] === 2) a.rag.cut(i); });
    }
    const d = m.d || [0, 0];
    a.rag.impulse(m.b || 0, d[0], d[1], m.f || 2);
  }
  // it gets up, or crawls on: from how it lies into the movement, and while it does so to where the host has it
  rise(a, z) {
    const r = a.rag, lies = !crawls(z);
    a.rag = null; r.bones(a.wp, a.wq);
    if (!lies) { this.snap(a, 0.45); a.clip = ''; return; }
    _a.set(0, 0, -1).applyQuaternion(_q.fromArray(a.wq, 4)); const back = _a.y > 0;                // which way the chest looks
    _a.set(0, 1, 0).applyQuaternion(_q); const yaw = back ? Math.atan2(_a.x, _a.z) : Math.atan2(-_a.x, -_a.z), name = back ? 'upback' : 'upfront', c = this.clips[a.kind][name];
    const px = c ? c.pos[0] * a.size : 0, pz = c ? c.pos[2] * a.size : 0, cs = Math.cos(yaw), sn = Math.sin(yaw), ox = a.wp[0] - (px * cs + pz * sn), oz = a.wp[2] - (pz * cs - px * sn);
    a.off = Math.hypot(ox - a.x, oz - a.z) < 4 ? { x: ox - a.x, z: oz - a.z, a: wrap(yaw - a.a), t: 0 } : null;
    a.shot = name; a.st = 0; a.clip = name;
    this.snap(a, 0.35);
  }

  // ---------- movements ----------
  // remembers how it stands now and lets that pass into what comes next
  snap(a, len) { const o = this.base(a); a.fp[0] = a.wp[0] - o.x; a.fp[1] = a.wp[1]; a.fp[2] = a.wp[2] - o.z; a.fq.set(a.wq); a.fade = a.fadeLen = len; }
  base(a) {
    const o = a.off, k = o ? 1 - smooth(clamp((o.t - 0.3) / 0.9, 0, 1)) : 0;
    return { x: a.x + (o ? o.x * k : 0), z: a.z + (o ? o.z * k : 0), a: a.a + (o ? o.a * k : 0) };
  }
  play(a, name) { this.snap(a, 0.08); a.shot = name; a.st = 0; }
  stop(a, len) { if (a.shot) { this.snap(a, len); a.shot = null; } }
  // one moment of a movement into q and p; mirrored = right and left changed
  sample(c, t, q, p, mirrored) {
    const f = clamp(t, 0, 1) * (c.n - 1), i = Math.min(c.n - 2, Math.floor(f)), k = f - i, A = i * BONES * 4, B = A + BONES * 4;
    for (let c1 = 0; c1 < 3; c1++) p[c1] = c.pos[i * 3 + c1] + (c.pos[i * 3 + 3 + c1] - c.pos[i * 3 + c1]) * k;
    for (let b = 0; b < BONES; b++) {
      const s = (mirrored ? SIDE[b] : b) * 4, d = b * 4; let l = 0;
      for (let e = 0; e < 4; e++) { const v = c.rot[A + s + e] + (c.rot[B + s + e] - c.rot[A + s + e]) * k; q[d + e] = v; l += v * v; }
      l = 1 / Math.sqrt(l || 1); q[d] *= l; q[d + 1] *= l; q[d + 2] *= l; q[d + 3] *= l;
      if (mirrored) { q[d + 1] = -q[d + 1]; q[d + 2] = -q[d + 2]; }
    }
    if (mirrored) p[0] = -p[0];
  }
  // what it does now -> this.lq, this.lp in the space of the figure (feet at 0, looking along -z)
  moves(a, z, dt) {
    const C = this.clips[a.kind], q = this.lq, p = this.lp, K = a.K, low = crawls(z), bad = !!z.limbs && (z.limbs[2] === 1 || z.limbs[3] === 1), left = !!z.limbs && z.limbs[3] === 1 && z.limbs[2] !== 1;
    if (a.shot) {
      const c = C[a.shot], len = c?.len || (a.shot.startsWith('up') ? RAID.up : 0.8);
      a.st += dt;
      if (a.st >= len) this.stop(a, 0.2);
      else if (c) { this.sample(c, a.st / len, q, p, false); a.clip = a.shot; return; }
    }
    a.still = a.still ? a.speed < 0.25 : a.speed < 0.12;
    const hunts = z.m === MODE.hunt || z.m === MODE.bite, name = low ? 'crawl' : a.still ? (hunts ? 'ready' : 'idle') : bad ? 'limp' : hunts ? 'hunt' : 'walk', c = C[name === 'ready' ? 'idle' : name];
    if (a.clip !== name) { if (a.clip && dt) this.snap(a, 0.25); a.clip = name; }
    if (!c) { this.plain(a, hunts, low, dt); return; }
    const was = a.ph;
    a.ph += c.stride > 0 ? (a.speed * dt / (c.stride * a.size) || 0) : dt / c.len;
    if (low && a.still) a.ph += dt * 0.12;
    if (a.kind === 'brute' && c.stride > 0 && !low && Math.floor(a.ph * 2) !== Math.floor(was * 2)) this.fx.sound(_p.set(a.x, 0.1, a.z).clone(), 'thud', 0.35, 0.55);
    this.sample(c, a.ph - Math.floor(a.ph), q, p, bad && left && name === 'limp');
    // near you, between two blows: it stands, but its arms and head are still after you
    if (name === 'ready' && C.hunt) { a.arms = ((a.arms || 0) + dt * 0.45) % 1; this.sample(C.hunt, a.arms, this.lq2, this.lp2, false); for (let i = 4; i < 28; i++) q[i] = this.lq2[i]; }
  }
  // without the file: stiff, but it walks, reaches out and lies down
  plain(a, hunts, low, dt) {
    const q = this.lq, p = this.lp, K = a.K, up = K.thigh + K.shin + K.ankle, turn = (b, x) => { q[b * 4] = Math.sin(x / 2); q[b * 4 + 1] = q[b * 4 + 2] = 0; q[b * 4 + 3] = Math.cos(x / 2); };
    a.ph += a.speed * dt * 0.75;
    const s = Math.sin(a.ph * 6.283) * Math.min(0.5, a.speed * 0.5), arm = hunts ? 1.4 : 0.15;
    p[0] = p[2] = 0; p[1] = low ? 0.16 : up;
    for (let b = 0; b < BONES; b++) turn(b, low ? -1.45 : 0);
    if (low) { turn(1, -1.1); turn(2, -0.3); for (const b of [3, 4, 5, 6]) turn(b, 1.3 + (b % 2 ? s : -s)); return; }
    turn(1, -0.18); turn(2, 0); turn(3, arm - s * 0.5); turn(4, arm + s * 0.5); turn(5, arm + 0.2); turn(6, arm + 0.2); turn(7, s); turn(8, -s); turn(9, s - 0.1); turn(10, -s - 0.1);
  }
  // the whole figure into a.wp, a.wq
  pose(a, z, dt) {
    if (a.off && (a.off.t += dt) > 1.25) a.off = null;
    this.moves(a, z, dt);
    const { wp, wq, K, size: s } = a, o = this.base(a), q = this.lq, p = this.lp;
    _q.setFromAxisAngle(UP, o.a);
    // the blow: head and trunk give way in its direction
    let give = null;
    if (a.blow) { a.blow.t += dt; if (a.blow.t >= 0.28) a.blow = null; else if (Math.hypot(a.blow.x, a.blow.z) > 0.1) give = a.blow; }
    const k = a.fade > 0 ? smooth(1 - a.fade / a.fadeLen) : 1;
    for (let b = 0; b < BONES; b++) {
      _q2.fromArray(q, b * 4).premultiply(_q);
      if (give && b >= 1 && b <= 6) { const side = give.part === 2 || give.part === 3 ? (b === give.part + 1 || b === give.part + 3 ? 2 : 0.4) : give.part > 3 ? 0.4 : b === 2 ? 1.4 : 1; _q2.premultiply(_qg.setFromAxisAngle(_a.set(give.z, 0, -give.x).normalize(), Math.sin(give.t / 0.28 * Math.PI) * give.k * side)); }
      if (k < 1) { _qg.fromArray(a.fq, b * 4); _q2.copy(_qg.slerp(_q2, k)); }
      _q2.toArray(wq, b * 4);
    }
    _p.set(p[0] * s, p[1] * s, p[2] * s).applyQuaternion(_q);
    if (k < 1) { _p.x = a.fp[0] + (_p.x - a.fp[0]) * k; _p.y = a.fp[1] + (_p.y - a.fp[1]) * k; _p.z = a.fp[2] + (_p.z - a.fp[2]) * k; }
    a.fade = Math.max(0, a.fade - dt);
    // the joints one after the other, as joints() in .blender/zombies.py
    const set = (b, from, x, y) => { _r.set(x * s, y * s, 0).applyQuaternion(_q2.fromArray(wq, from * 4)); wp[b * 3] = wp[from * 3] + _r.x; wp[b * 3 + 1] = wp[from * 3 + 1] + _r.y; wp[b * 3 + 2] = wp[from * 3 + 2] + _r.z; };
    wp[0] = o.x + _p.x; wp[1] = _p.y; wp[2] = o.z + _p.z;
    set(1, 0, 0, K.waist); set(2, 1, 0, K.neck);
    for (let i = 0; i < 2; i++) { const e = i ? -1 : 1; set(3 + i, 1, e * K.wide, K.sh); set(5 + i, 3 + i, 0, -K.upper); set(7 + i, 0, e * K.legX, 0); set(9 + i, 7 + i, 0, -K.thigh); set(11 + i, 9 + i, 0, -K.shin); }
  }

  // ---------- every frame ----------
  update(dt, S) {
    this.t += dt;
    this.numbers.update(dt);
    const now = performance.now(), behind = now - RATES.interpMs, count = this.jobs.map(() => 0);
    this.stumps = 0;
    for (const id of this.list.keys()) if (!S.zombies.has(id)) this.list.delete(id);
    for (const z of S.zombies.values()) {
      const a = this.ensure(z);
      a.hot = Math.max(0, a.hot - dt);
      if (!z.dead) this.follow(a, z, dt, S.isHost, behind);
      if (!z.dead) { if (a.rag && z.m !== MODE.down) this.rise(a, z); else if (!a.rag && z.m === MODE.down) this.fall(a, z, { f: 1.5 }); }       // the second: you joined while it lay there
      if (a.rag) {
        if (a.rag.update(dt) || a.fade > 0) {
          a.rag.bones(a.wp, a.wq);
          if (a.fade > 0) { const k = smooth(1 - a.fade / a.fadeLen); for (let b = 0; b < BONES; b++) _qg.fromArray(a.fq, b * 4).slerp(_q2.fromArray(a.wq, b * 4), k).toArray(a.wq, b * 4); a.fade = Math.max(0, a.fade - dt); }
        }
      } else if (!z.dead) this.pose(a, z, dt);
      a.cut.forEach((c, i) => { if (c && c.update(dt)) c.bones(c.wp, c.wq, i >= 2 ? 7 + i : 5 + i, i >= 2 ? 9 + i : -1); });
      const n = count[z.j]++;
      if (n < CAP) this.write(this.meshes(z.j), n, a, z);
    }
    this.jobs.forEach((J, j) => {
      if (!J) return;
      for (const [k, n] of Object.entries(PARTS)) { const m = J[k]; m.count = Math.min(CAP, count[j]) * n; m.visible = m.count > 0; if (!m.visible) continue; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    });
    if (this.stump) { this.stump.count = this.stumps; this.stump.visible = this.stumps > 0; this.stump.instanceMatrix.needsUpdate = true; }
    this.drawLoot(S);
  }
  // where it is: the host knows, everybody else is 100 ms behind the snapshots
  follow(a, z, dt, host, behind) {
    let x = z.x, zz = z.z, yaw = z.a; const sn = z.snaps;
    if (!host && sn && sn.length >= 2) {
      let i = sn.length - 1;
      while (i > 0 && sn[i - 1].at > behind) i--;
      const A = sn[Math.max(0, i - 1)], B = sn[i], k = B.at > A.at ? clamp((behind - A.at) / (B.at - A.at), 0, 1) : 1;
      x = A.x + (B.x - A.x) * k; zz = A.z + (B.z - A.z) * k; yaw = A.a + wrap(B.a - A.a) * k;
    }
    const q = Math.min(1, dt * 8), vx = (x - a.x) / Math.max(dt, 1e-3), vz = (zz - a.z) / Math.max(dt, 1e-3);
    a.vx += (clamp(vx, -6, 6) - a.vx) * q; a.vz += (clamp(vz, -6, 6) - a.vz) * q; a.speed += (Math.min(4.5, Math.hypot(vx, vz)) - a.speed) * q;
    a.x = x; a.z = zz; a.a = yaw;
    if ((a.moan -= dt) <= 0) { a.moan = 6 + Math.random() * 8; this.fx.sound(this.at(a, 2).clone(), 'moan', a.kind === 'brute' ? 1.2 : 0.9, a.voice * (0.85 + (z.z0 % 5) * 0.07)); }
  }
  // the bones of one figure -> its places in the instanced meshes
  write(J, n, a, z) {
    const s = a.size, color = _col.setScalar(a.tint); if (a.hot > 0 && !SET.photosens) color.multiply(HOT);
    _s.set(s, s, s);
    let b = 0;
    for (const [name, c] of Object.entries(PARTS)) for (let i = 0; i < c; i++, b++) {
      const l = b === 5 || b === 6 ? b - 5 : b === 9 || b === 10 ? b - 7 : b === 11 || b === 12 ? b - 9 : -1, gone = l >= 0 && z.limbs?.[l] === 2, from = gone ? a.cut[l] : a;
      if (from) { _m.compose(_p.fromArray(from.wp, b * 3), _q.fromArray(from.wq, b * 4), _s); J[name].setMatrixAt(n * c + i, _m); } else J[name].setMatrixAt(n * c + i, NONE);
      J[name].setColorAt(n * c + i, color);
      // where it was cut: at the end of the upper arm or of the thigh
      if (gone && b < 11 && this.stump && this.stumps < 80) { const w = (b < 7 ? a.K.aw : a.K.lw) / 0.06 * s; this.stump.setMatrixAt(this.stumps, _m.compose(_p.fromArray(a.wp, b * 3), _q.fromArray(a.wq, (b - 2) * 4), _r.set(w, w, w))); this.stump.setColorAt(this.stumps++, WHITE); }
    }
  }
  // Which part of which zombie does a ray meet? {z, t, part: 0 body, 1 head, 2 3 arms, 4 5 legs (right, left)} or null.
  // An arm counts only when no trunk or head is behind it: they hold them out, and everything would end there
  aim(S, o, d, reach) {
    let best = null;
    for (const z of S.zombies.values()) {
      const a = !z.dead && this.list.get(z.z0);
      if (!a || Math.hypot(a.wp[0] - o.x, a.wp[2] - o.z) > reach + 1.3) continue;
      const K = a.K, s = a.size, e = 0.035; let hit = null, arm = null;
      for (let b = 0; b < BONES; b++) {
        const l = b === 5 || b === 6 ? b - 5 : b === 9 || b === 10 ? b - 7 : b >= 11 ? b - 9 : -1;
        if (l >= 0 && z.limbs?.[l] === 2) continue;
        _q.fromArray(a.wq, b * 4).conjugate(); _a.copy(o).sub(this.at(a, b)).applyQuaternion(_q); _r.copy(d).applyQuaternion(_q);
        const w = b === 0 || b === 1 ? K.tw : b === 2 ? K.hw : b < 7 ? K.aw : K.lw, h = b < 2 ? K.td : b === 2 ? K.hw : b < 7 ? K.aw : K.lw;
        const y0 = [-0.12, 0, -0.04, -K.upper, -K.upper, -K.fore - 0.16, -K.fore - 0.16, -K.thigh, -K.thigh, -K.shin, -K.shin, -K.ankle, -K.ankle][b], y1 = [K.waist, K.neck, K.head + 0.05][b] ?? 0.03;
        const t = rayIn(_a, _r, (-w - e) * s, (y0 - e) * s, (-(b >= 11 ? 0.2 : h) - e) * s, (w + e) * s, (y1 + e) * s, (h + e) * s);
        if (t < 0 || t > reach) continue;
        const part = b < 2 ? 0 : b === 2 ? 1 : b < 7 ? 2 + (b + 1) % 2 : 4 + (b + 1) % 2;
        if (part === 2 || part === 3) { if (!arm || t < arm.t) arm = { z, t, part }; } else if (!hit || t < hit.t) hit = { z, t, part };
      }
      const got = hit || arm;
      if (got && (!best || got.t < best.t)) best = got;
    }
    return best;
  }

  // ---------- coins and materials ----------
  lootReady() {
    if (this.lootMeshes) return;
    const coin = new THREE.CylinderGeometry(0.075, 0.075, 0.018, 14), box = new THREE.BoxGeometry(0.2, 0.2, 0.2);
    const make = (g, m) => { const x = new THREE.InstancedMesh(g, m, 160); x.frustumCulled = false; x.count = 0; x.visible = false; x.castShadow = true; x.setColorAt(0, WHITE); this.scene.add(x); return x; };
    this.lootMeshes = { coin: make(coin, new THREE.MeshStandardMaterial({ color: 0xe8b93a, metalness: 0.6, roughness: 0.3, emissive: 0x7a5510 })), mat: make(box, new THREE.MeshStandardMaterial({ roughness: 0.7, emissive: 0x2a2a2a })) };
  }
  drawLoot(S) {
    if (!S.loot.size && !this.lootKey) return;
    this.lootReady();
    const key = [...S.loot.keys()].join();
    if (key !== this.lootKey) { this.lootKey = key; this.things = [...S.loot.values()].map(l => ({ type: 'loot', k: l.l, b: [l.x - 0.2, 0, l.z - 0.2, l.x + 0.2, 0.42, l.z + 0.2] })); }
    let c = 0, m = 0; const { coin, mat } = this.lootMeshes, spin = SET.reduceMotion ? 0 : this.t * 1.5;
    for (const l of S.loot.values()) {
      if (l.m === 'coin') {
        for (let i = 0; i < 3 && c < 160; i++) { _q.setFromAxisAngle(UP, spin + i * 2).multiply(_q2.setFromAxisAngle(FORWARD, i === 2 ? 1.2 : 0.06)); coin.setMatrixAt(c++, _m.compose(_p.set(l.x + (i - 1) * 0.05, 0.03 + i * 0.03 + (i === 2 ? 0.05 : 0), l.z + (i % 2) * 0.05), _q, ONE)); }
      } else if (m < 160) { _q.setFromAxisAngle(UP, spin); mat.setColorAt(m, (this.col ||= new THREE.Color()).set(MATERIALS[l.m])); mat.setMatrixAt(m++, _m.compose(_p.set(l.x, 0.16 + (SET.reduceMotion ? 0 : Math.sin(this.t * 2 + l.l) * 0.03), l.z), _q, _s.set(1, 1, 1))); }
    }
    coin.count = c; mat.count = m; coin.visible = c > 0; mat.visible = m > 0;
    coin.instanceMatrix.needsUpdate = mat.instanceMatrix.needsUpdate = true; mat.instanceColor.needsUpdate = true;
  }
}
const _qg = new THREE.Quaternion();
// where a ray enters a box, in m along d; 0 from inside, -1 = never
function rayIn(o, d, x0, y0, z0, x1, y1, z1) {
  let a = 0, b = 1e9;
  for (const [p, v, lo, hi] of [[o.x, d.x, x0, x1], [o.y, d.y, y0, y1], [o.z, d.z, z0, z1]]) {
    if (Math.abs(v) < 1e-9) { if (p < lo || p > hi) return -1; continue; }
    const s = (lo - p) / v, e = (hi - p) / v;
    a = Math.max(a, Math.min(s, e)); b = Math.min(b, Math.max(s, e));
    if (a > b) return -1;
  }
  return a;
}
