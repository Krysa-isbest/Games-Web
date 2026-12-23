// Other players (design 16.2: drawn 100 ms behind the newest snapshot, interpolated). Blocky shop workers (design 27.0h)
// in the colour of their shirt, with elbows and knees. You see what they do: carry, swing, punch, block, look at a thing,
// reach out, hand over, throw, wave, thumbs up, point.
import * as THREE from 'three';
import { RATES, slotOf } from '../config.js';
import { ITEMS } from '../data/items.js';
import { massOf } from '../data/models.js';
import { gripOf, swingTime, wideLoad } from '../data/grips.js';
import { strikeAngle } from './swing.js';
import { BODY, personGeos, bodyMaterial, makeHand, bend, aim } from './hands.js';

const V = () => new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const _p = V(), _o = V(), _e = V(), _up = V(), _s = V(), _pole = V(), _a = V(), _b = V(), _c = V(), _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _m = new THREE.Matrix4();
const BASE = new THREE.Quaternion().setFromAxisAngle(Y, Math.PI / 2);      // as in viewmodel.js
const FORWARD = new THREE.Vector3(0, 0, -1);
const LEN = { grab: 0.35, put: 0.35, throw: 0.45, give: 0.6, wave: 1.6, thumb: 1.5, point: 1.6 }, GESTURE = { wave: 1, thumb: 1, point: 1 };
const HANDS = ['fist', 'flat', 'under', 'open', 'point', 'thumb'];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), smooth = t => t * t * (3 - 2 * t);
// y along the handle, z roughly towards the elbow
function frame(out, y, z) {
  _b.copy(y).normalize(); _c.copy(z).addScaledVector(_b, -z.dot(_b));
  if (_c.lengthSq() < 1e-4) _c.copy(X).addScaledVector(_b, -X.dot(_b));
  _c.normalize(); _a.crossVectors(_b, _c);
  return out.setFromRotationMatrix(_m.makeBasis(_a, _b, _c));
}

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
function figure(slot, mat) {
  const g = new THREE.Group(), geo = personGeos(slot);
  const add = (k, parent = g) => { const m = new THREE.Mesh(geo[k], mat); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };
  const chest = add('chest'), head = add('head', chest); head.position.set(0, 0.6, 0);
  const arms = [1, -1].map(s => ({ s, upper: add('upper'), fore: add('fore'), hand: makeHand(s, slot, mat, HANDS, true), at: V(), dir: V(), q: new THREE.Quaternion(), kind: 'fist' }));
  for (const a of arms) g.add(a.hand);
  const legs = [1, -1].map(s => ({ s, thigh: add('thigh'), shin: add('shin'), foot: add('foot') }));
  return { g, chest, head, arms, legs, handR: arms[0].hand, handL: arms[1].hand };
}

export class Avatars {
  constructor(scene, pool) { this.scene = scene; this.pool = pool; this.list = new Map(); this.mat = bodyMaterial(); }
  ensure(p) {
    let a = this.list.get(p.pid);
    if (a) return a;
    const f = figure(slotOf(p.pid), this.mat);
    const tag = nameTag(p.name); tag.position.y = 2.05; f.g.add(tag);
    this.scene.add(f.g);
    a = { ...f, tag, name: p.name, items: [null, null], walk: 0, low: 0, blk: 0, lk: 0, speed: 0, hip: BODY.hip, last: { x: p.pos.x, z: p.pos.z } };
    this.list.set(p.pid, a);
    return a;
  }
  remove(pid) {
    const a = this.list.get(pid);
    if (!a) return;
    for (const it of a.items) if (it) this.pool.remove(it.h);
    this.scene.remove(a.g);                      // the body parts are shared and kept (hands.js)
    a.tag.material.map.dispose(); a.tag.material.dispose();
    this.list.delete(pid);
  }
  clear() { for (const pid of [...this.list.keys()]) this.remove(pid); }
  update(dt, session) {
    const now = performance.now(), behind = now - RATES.interpMs, arena = session.place === 'arena';
    for (const p of session.players.values()) {
      if (p.pid === session.me || !session.active) { if (this.list.has(p.pid)) this.remove(p.pid); continue; }
      if (p.dead && !this.list.has(p.pid)) continue;           // joined too late: only watching
      const a = this.ensure(p);
      if (p.dead) {                                            // lies where they fell until the raid is over
        a.fall = Math.min(1, (a.fall || 0) + dt / 0.7); a.tag.visible = false;
        for (let h = 0; h < 2; h++) if (a.items[h]) { this.pool.remove(a.items[h].h); a.items[h] = null; }
        a.g.rotation.order = 'YXZ'; a.g.rotation.x = a.fall * a.fall * Math.PI / 2; a.g.position.y = (p.pos.y || 0) + 0.3 * a.fall * a.fall;      // on the back, over the backpack
        continue;
      }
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
      const sp = Math.min(8, Math.hypot(x - a.last.x, z - a.last.z) / Math.max(dt, 1e-3));
      a.last.x = x; a.last.z = z;
      a.speed += (sp - a.speed) * Math.min(1, dt * 12);
      a.walk += dt * Math.min(5, a.speed) * 3.2;
      const fl = p.fl || 0, to = (v, on, t) => v + clamp((on ? 1 : 0) - v, -dt / t, dt / t);
      a.low = to(a.low, p.crouch, 0.18); a.blk = to(a.blk, fl & 1, 0.15); a.lk = to(a.lk, fl & 2, 0.22);
      this.legs(a);
      a.head.rotation.x = clamp(p.pitch || 0, -0.9, 0.9) - a.chest.rotation.x - a.lk * 0.15;
      this.items(a, p);
      this.arms(a, p, now, arena, yaw);
    }
    for (const pid of [...this.list.keys()]) if (!session.players.has(pid)) this.remove(pid);
  }
  // hips, chest, legs with knees: walking, running, crouching
  legs(a) {
    const go = Math.min(1, a.speed / 2.2), run = clamp((a.speed - 3) / 1.5, 0, 1), low = smooth(a.low);
    const hip = a.hip = BODY.hip - 0.36 * low - 0.035 * go - 0.03 * run + Math.abs(Math.sin(a.walk)) * 0.025 * go;
    a.chest.position.set(0, hip, low * 0.05); a.chest.rotation.set(-0.3 * low - 0.13 * run, Math.sin(a.walk) * 0.07 * go, 0);
    for (const l of a.legs) {
      const ph = a.walk + (l.s > 0 ? 0 : Math.PI), stride = (0.2 + 0.12 * run) * go;
      _s.set(l.s * BODY.legX, hip, low * 0.05);
      _o.set(l.s * (BODY.legX + 0.02 * low), BODY.ankle + Math.max(0, Math.cos(ph)) * (0.09 + 0.08 * run) * go, -Math.sin(ph) * stride + low * (l.s > 0 ? -0.1 : 0.12));
      bend(_s, _o, BODY.thigh, BODY.shin, FORWARD, _e);
      aim(l.thigh, _s, _e); aim(l.shin, _e, _o);
      l.foot.position.copy(_o); l.foot.rotation.x = -Math.max(0, -Math.cos(ph)) * 0.12 * go;
    }
  }
  items(a, p) {
    const two = p.hands[0] && p.hands[1] && p.hands[0].u === p.hands[1].u;
    for (let h = 0; h < 2; h++) {
      const want = p.hands[h] && !(h === 1 && two) ? p.hands[h] : null, cur = a.items[h];
      if (cur && want && cur.u === want.u && cur.st === (want.st || 0)) continue;
      if (cur) { this.pool.remove(cur.h); a.items[h] = null; }
      if (want) a.items[h] = { u: want.u, i: want.i, st: want.st || 0, h: this.pool.add(want.i, want.st), two: !!two };
    }
  }
  // Where the hands and the things in them go. Everything in the space of the figure: feet at 0, looking along -z
  arms(a, p, now, arena, yaw) {
    const main = a.items[0], hs = p.swingH || 0, held = p.hands[hs] || null, two = !!main?.two, pitch = p.pitch || 0;
    const T = swingTime(held ? massOf(ITEMS[held.i], held.st) : 0.1, two) * (held ? 1 : 0.85), sa = p.swingAt ? clamp((now - p.swingAt) / 1000 / T, 0, 1) : 1, ang = strikeAngle(sa);
    const act = p.act, aa = act ? (now - act.t) / 1000 / (LEN[act.k] || 0.4) : 1, on = act && aa < 1 ? act.k : null, s1 = on ? Math.sin(aa * Math.PI) : 0, gest = !!(on && GESTURE[on]);
    const eb = smooth(a.blk), el = smooth(a.lk), cr = a.chest.rotation.x, shoulderY = a.hip + BODY.shoulder * Math.cos(cr), pivot = V().set(0, shoulderY, a.chest.position.z + BODY.shoulder * Math.sin(cr));
    const dy = shoulderY - 1.36, free = [true, true], go = Math.min(1, a.speed / 2.2), G = gest ? (main ? 1 : 0) : -1, P = V(), Q = new THREE.Quaternion();
    const mg = main ? gripOf(ITEMS[main.i], main.st) : null, wide = !!main && (two || (!a.items[1] && wideLoad(mg))), both = !!main && (wide || (mg.up !== null && !mg.body && !a.items[1]));
    for (let h = 0; h < 2; h++) {
      const item = a.items[h];
      if (!item) continue;
      const s = h ? -1 : 1, g = gripOf(ITEMS[item.i], item.st), pair = h === 0 && both, big = g.body && h === 0 && wide;
      // where the thing is held normally, and where while blocking
      let lean = pair && !g.body ? -0.45 : 0, tip = g.body ? 0 : 0.45;
      if (big) P.set(0, 1.04, -0.3 - g.d / 2); else if (pair) P.set(-0.03, 0.98, -0.36); else P.set(s * 0.25, 1.06, -0.4);
      if (eb > 0) {
        P.lerp(big ? _p.set(0, 1.36, -0.32 - g.d / 2) : pair ? _p.set(-0.2, 1.3, -0.42) : _p.set(s * 0.22, 1.3, -0.42), eb);
        lean += ((g.body ? 0 : pair ? -1.3 : s * 1.2) - lean) * eb; tip += (0.1 - tip) * eb;
      }
      if (on && !gest && (act.h === h || pair)) {
        if (on === 'grab') P.z -= s1 * 0.12;
        else if (on === 'put') { P.z -= s1 * 0.16; P.y -= s1 * 0.05; }
        else if (on === 'give') { P.z -= s1 * 0.24; P.y += s1 * 0.12; if (!pair) P.x -= s * s1 * 0.12; }
      }
      P.y += dy; if (h && main) P.y -= 0.15 * el;
      const turn = (hs === h || pair ? ang : 0) + (on === 'throw' && (act.h === h || pair) ? strikeAngle(aa) * 0.8 : 0);
      Q.setFromAxisAngle(X, -tip).premultiply(_q.setFromAxisAngle(Z, lean));
      // a swing and looking up or down turn arms and thing around the shoulders
      _q.setFromAxisAngle(X, -turn * 0.9 + pitch * 0.45 * (1 - eb * 0.5));
      P.sub(pivot).applyQuaternion(_q).add(pivot); Q.premultiply(_q);
      if (!g.body) Q.multiply(BASE);
      _up.set(0, 1, 0).applyQuaternion(Q);
      const q3 = _r.copy(Q), C = _o, arm = a.arms[h];          // q3, C: how the thing is turned, and its middle
      if (big) {
        const w2 = Math.min(g.w / 2, 0.34), low = w2 < g.w / 2 - 0.001;      // too wide for the arms: from below
        for (const A of a.arms) this.put(A, _p.set(A.s * w2, low ? -g.h / 2 : -g.h * 0.15, 0).applyQuaternion(Q).add(P), Q, low ? 'under' : 'flat');
        C.copy(P);
      } else if (g.body) {
        if (g.hold === 'hook' || g.hold === 'bar') { C.set(0, g.hold === 'hook' ? 0.02 - g.h / 2 : 0, 0); this.fist(arm, P, _p.set(-s, 0, 0).applyQuaternion(Q)); }
        else if (g.hold === 'stick') { C.set(0, g.h / 2 - Math.min(0.09, g.h * 0.4), 0); this.fist(arm, P, _up); }
        else if (g.hold === 'under') { C.set(0, g.h / 2, 0); this.put(arm, P, Q, 'under'); }
        else { C.set(-s * g.w / 2, g.h * 0.1, 0); this.put(arm, P, Q, 'flat'); }
        C.applyQuaternion(Q).add(P);
      } else {
        if (g.face) q3.multiply(_q.setFromAxisAngle(Y, Math.PI / 2));
        if (g.down) q3.multiply(_q.setFromAxisAngle(Z, Math.PI));
        if (pair) { this.fist(a.arms[1], P, _up); this.fist(a.arms[0], _p.copy(P).addScaledVector(_up, Math.max(0.1, (g.up - g.y) * (1 - 0.4 * clamp(ang, 0, 1)))), _up); } else this.fist(arm, P, _up);
        C.set(-g.x, -g.y, 0).applyQuaternion(q3).add(P);
      }
      free[h] = false; if (pair) free[1] = false;
      if (el > 0 && (h === 0 || !main)) {                      // held up before the eyes, slowly turned
        const L = Math.max(g.w, g.h, g.d);
        C.lerp(_p.set(0, shoulderY + 0.27, -0.34 - L * 0.4), el); q3.slerp(_q.setFromAxisAngle(Y, Math.sin(now / 900) * 0.6), el);
        for (const A of a.arms) if (pair || A === arm) {
          A.at.lerp(_p.set(pair ? A.s * Math.min(0.15, L * 0.3) : A.s * 0.03, C.y - Math.min(g.h / 2, 0.3), C.z), el);
          if (el > 0.5) { A.kind = 'under'; A.q.identity(); }
        }
      }
      _p.copy(C).applyAxisAngle(Y, yaw).add(a.g.position); q3.premultiply(_q.setFromAxisAngle(Y, yaw));
      this.pool.set(item.h, _p, q3, G === h ? 0 : 1);         // a hand that waves puts its thing away for a moment
    }
    for (const A of a.arms) {
      const h = A.s > 0 ? 0 : 1;
      if (free[h]) this.empty(A, a, { on: on && !gest && act.h === h ? on : null, s1, sa, swings: !held && hs === h && sa < 1, arena, eb, go, dy });
      if (G === h) this.gesture(A, on, aa, shoulderY, pitch);
      // shoulder, elbow, hand
      _s.set(A.s * BODY.wide, BODY.shoulder, 0).applyQuaternion(a.chest.quaternion).add(a.chest.position);
      _o.copy(A.at);
      bend(_s, _o, BODY.upper, BODY.fore, _pole.set(A.s * 0.55, -1, 0.35), _e);
      aim(A.upper, _s, _e); aim(A.fore, _e, _o);
      A.hand.position.copy(_o); A.hand.show(A.kind);
      if (A.kind === 'fist') frame(A.hand.quaternion, A.dir, _p.subVectors(_e, _o)); else A.hand.quaternion.copy(A.q);
    }
  }
  fist(A, at, up) { A.kind = 'fist'; A.at.copy(at); A.dir.copy(up); }
  put(A, at, q, kind) { A.kind = kind; A.at.copy(at); A.q.copy(q); }
  // a hand with nothing in it: it swings along, reaches out, or is up as a fist in the arena
  empty(A, a, o) {
    const s = A.s, w = Math.sin(a.walk + (s > 0 ? Math.PI : 0)) * 0.2 * o.go;
    A.kind = 'fist'; A.dir.set(0, 0, -1); A.at.set(s * 0.335, 0.83 + o.dy + Math.abs(w) * 0.15, -0.03 - w);      // hanging, thumbs forward
    if (o.arena) { A.at.set(s * 0.17, 1.2 + o.dy, -0.34); A.dir.set(-s * 0.35, 1, 0); }
    if (o.eb > 0) { A.at.lerp(_p.set(s * 0.12, 1.43 + o.dy, -0.3), o.eb); A.dir.set(-s * 0.25, 1, 0); }
    if (o.swings) {                                            // a punch: back, then straight forward
      const f = o.sa < 0.32 ? -0.5 * o.sa / 0.32 : o.sa < 0.5 ? -0.5 + 1.5 * (o.sa - 0.32) / 0.18 : 1 - (o.sa - 0.5) / 0.5, m = Math.max(0, f);
      A.at.x += (s * 0.04 - A.at.x) * m; A.at.y += (1.4 + o.dy - A.at.y) * m; A.at.z -= 0.3 * f; A.dir.set(-s, 0.4, 0);
    } else if (o.on) { A.at.lerp(_p.set(s * 0.13, (o.on === 'put' ? 1.12 : 1.24) + o.dy, -0.6), o.s1); A.kind = 'flat'; A.q.identity(); }
  }
  gesture(A, kind, t, shoulderY, pitch) {
    const s = A.s, e = smooth(clamp(Math.min(t / 0.16, (1 - t) / 0.16), 0, 1)), q = A.q;
    if (kind === 'wave') { const w = Math.sin(t * Math.PI * 7); _p.set(s * (0.42 + w * 0.09), shoulderY + 0.42, -0.12); q.setFromAxisAngle(Z, -s * 0.05 - w * 0.35); A.kind = 'open'; }
    else if (kind === 'thumb') { _p.set(s * 0.2, shoulderY - 0.02, -0.5); q.setFromAxisAngle(Y, s * 0.3); A.kind = 'thumb'; }
    else { const up = clamp(pitch, -1.2, 1.2); _p.set(s * 0.2, shoulderY + Math.sin(up) * 0.56, -Math.cos(up) * 0.56); q.setFromAxisAngle(X, up); A.kind = 'point'; }
    A.at.lerp(_p, e);
  }
}
