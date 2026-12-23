// First-person arms and the items in your hands (design 26.9, 27.0h): blocky hands that really hold the thing, swings,
// blocking, looking at a thing from all sides, handing it over, gestures. In the shop empty hands are not shown, only for
// a moment when they do something; bare fists are for the arena. Drawn in their own scene after the world's depth is
// cleared, so nothing sinks into shelves.
import * as THREE from 'three';
import { ITEMS } from '../data/items.js';
import { massOf } from '../data/models.js';
import { gripOf, swingTime, swingReach, wideLoad } from '../data/grips.js';
import { ItemPool } from '../world/stockview.js';
import { SET } from '../core/settings.js';
import { swingPose, restOf, blockOf, HIT_AT, WHOOSH_AT, mixRest } from './swing.js';
import { makeHand, armGeos, bodyMaterial, WRIST } from './hands.js';

const V = () => new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const _p = V(), _a = V(), _b = V(), _c = V(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _t = new THREE.Quaternion(), pose = new Float64Array(8);
const BASE = new THREE.Quaternion().setFromAxisAngle(Y, Math.PI / 2);      // the striking side (+x of the model) forward
const ELBOW = [new THREE.Vector3(0.38, -0.68, 0.08), new THREE.Vector3(-0.38, -0.68, 0.08)];
const SIDE = [new THREE.Vector3(0.72, -0.46, 0.05), new THREE.Vector3(-0.72, -0.46, 0.05)];      // the arm comes from the side: it would hide what hangs from the hand
const HITSTOP = 0.07, FORE = 0.72, BIG = 1.22;               // BIG: your own hands are drawn a little larger than life
// seconds of the small movements; heavy things take a little longer
const LEN = { grab: 0.3, put: 0.28, throw: 0.35, give: 0.5, wave: 1.5, thumb: 1.3, point: 1.2 };
export const GESTURE = { wave: 1, thumb: 1, point: 1 };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), smooth = t => t * t * (3 - 2 * t);

// one arm: a forearm and a hand that can take every form (hands.js). fist and flat are names the tests use
function arm(side, slot, mat) {
  const g = new THREE.Group(), fore = new THREE.Group(), hand = makeHand(side, slot, mat);
  fore.add(new THREE.Mesh(armGeos(side, slot).fore, mat)); hand.scale.setScalar(BIG);
  g.add(fore, hand);
  return Object.assign(g, { fore, hand, fist: hand.kinds.fist, flat: hand.kinds.flat });
}
// turns so that y and roughly z point where they should
export function frame(out, y, z) {
  _b.copy(y).normalize(); _c.copy(z).addScaledVector(_b, -z.dot(_b));
  if (_c.lengthSq() < 1e-4) _c.copy(X).addScaledVector(_b, -X.dot(_b));     // the forearm lies along the handle
  _c.normalize(); _a.crossVectors(_b, _c);
  return out.setFromRotationMatrix(_m.makeBasis(_a, _b, _c));
}

export class ViewModel {
  constructor(mats) {
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(SET.fov, 1, 0.01, 10);
    this.sky = new THREE.HemisphereLight(0xffffff, 0x9a917f, 1.6); this.scene.add(this.sky);
    const d = this.sun = new THREE.DirectionalLight(0xffffff, 1.2); d.position.set(0.5, 1, 0.3); this.scene.add(d);
    this.pool = new ItemPool(this.scene, mats, { shadows: false });
    this.mat = bodyMaterial(); this.slot = -1;
    this.setLook(0);
    this.place = 'store';           // 'arena': bare fists are up, they punch and block
    this.items = [null, null];      // {u, i, st, h, two, grip, kg}
    this.anim = null;               // {kind, t, len, hand, hit, stop}
    this.next = false;              // a click during the end of a swing: swing again right after it
    this.raise = [1, 1];            // 0 = the hand just got something else, comes up from below
    this.palm = [V(), V()];         // where each hand touches the thing
    this.swayX = 0; this.swayY = 0; this.bob = 0;
    this.wantBlock = false; this.wantLook = false;      // the keys are held
    this.blk = 0; this.lk = 0;      // 0..1, how far the block / the closer look is raised
    this.spin = [0, 0];             // how the thing is turned while you look at it: around y, around x
    this.onSwing = null;            // a swing starts (hand)
    this.onStrike = null;           // the fast part begins (its sound)
    this.onImpact = null;           // reach -> true if something solid is there
  }
  setEnv(env) { this.scene.environment = env; }
  // out in the street your hands are in the moonlight too
  setNight(v, env) { this.scene.environment = env; this.sky.intensity = v ? 1.1 : 1.6; this.sky.color.set(v ? 0xb4c4e4 : 0xffffff); this.sun.intensity = v ? 0.9 : 1.2; this.sun.color.set(v ? 0xffdcb0 : 0xffffff); }
  // shirt and skin of this player (config.js slotOf)
  setLook(slot) {
    if (slot === this.slot) return;
    if (this.R) this.scene.remove(this.R, this.Lf);
    this.slot = slot; this.R = arm(1, slot, this.mat); this.Lf = arm(-1, slot, this.mat);
    this.scene.add(this.R, this.Lf);
  }
  setPlace(v) { this.place = v; if (v !== 'arena' && this.anim?.kind === 'swing' && !this.items[this.anim.hand]) { this.anim = null; this.next = false; } }
  resize(aspect) { this.cam.aspect = aspect; this.cam.fov = SET.fov; this.cam.updateProjectionMatrix(); }
  get has() { return !!(this.items[0] || this.items[1]); }
  get blocking() { return this.wantBlock && (this.has || this.place === 'arena') && !this.looking && this.anim?.kind !== 'swing'; }
  get looking() { return this.wantLook && this.has && this.anim?.kind !== 'swing'; }
  get lookItem() { return this.items[0] || this.items[1]; }
  // hands = [main, off] instances ({u, i} or null); a two-handed item is the same instance twice
  setHands(hands) {
    const two = !!(hands[0] && hands[1] && hands[0].u === hands[1].u);
    for (let k = 0; k < 2; k++) {
      const want = hands[k] && !(k === 1 && two) ? hands[k] : null;
      const cur = this.items[k];
      if (cur && want && cur.u === want.u && cur.st === (want.st || 0)) continue;
      if (cur) { this.pool.remove(cur.h); this.items[k] = null; if (this.anim?.kind === 'swing' && this.anim.hand === k) { this.anim = null; this.next = false; } }
      if (want) {
        const it = ITEMS[want.i];
        this.items[k] = { u: want.u, i: want.i, st: want.st || 0, h: this.pool.add(want.i, want.st), two, grip: gripOf(it, want.st), kg: massOf(it, want.st) };
        this.raise[k] = 0; if (two) this.raise[1] = 0;
        if (k === 0 && this.anim?.kind === 'swing') { this.anim = null; this.next = false; }      // a punch or a left-hand swing ends
      }
    }
  }
  // which hand swings: the right one, the left one if only that one holds something. In the shop no bare fists: -1
  swingHand() { return this.items[0] ? 0 : this.items[1] ? 1 : this.place === 'arena' ? (this.jab = this.jab ? 0 : 1) : -1; }
  gestureHand() { return this.items[0] ? 1 : 0; }
  // kinds: swing (a punch without an item), grab, put, throw, give, wave, thumb, point. A swing always ends before the
  // next one starts. Returns whether it started
  play(kind, hand = 0, mass = 0.3) {
    if (kind === 'swing') {
      if (this.anim?.kind === 'swing') { if (this.anim.t / this.anim.len > 0.45) this.next = mass; return false; }
      if (this.blocking || this.looking) return false;
      hand = this.swingHand(); if (hand < 0) return false;
    } else if (GESTURE[kind]) { if (this.blocking || this.looking || this.anim?.kind === 'swing' || GESTURE[this.anim?.kind]) return false; hand = this.gestureHand(); }
    const kg = this.items[hand]?.kg || 0, slow = 1 + Math.min(0.6, kg * 0.07);
    const len = kind === 'swing' ? swingTime(mass, !!this.items[0]?.two) * (this.has ? 1 : 0.85) : LEN[kind] * (GESTURE[kind] ? 1 : slow);
    this.anim = { kind, t: 0, len, hand, fast: false, hit: false, stop: 0, back: 0 }; this.next = false;
    if (kind === 'swing' && this.onSwing) this.onSwing(hand);
    return true;
  }
  look(dx, dy) { this.swayX += dx * 0.00012; this.swayY += dy * 0.00012; }
  // the mouse while you look at the thing
  turn(dx, dy) { this.spin[0] += dx * 0.007; this.spin[1] = clamp(this.spin[1] + dy * 0.007, -1.5, 1.5); }
  // how the item of hand k is held now: [name of its movement, both hands on it]
  hold(k = 0) {
    const it = this.items[k];
    if (!it) return ['fist', false];
    const g = it.grip, big = it.two || (k === 0 && !this.items[1] && wideLoad(g)), both = k === 0 && (big || (g.up !== null && !g.body && !this.items[1]));
    if (g.body) return [big ? 'push2' : 'push', big];
    return [both && g.move !== 'slash' && g.move !== 'stab' ? g.move + '2' : g.move, both && g.up !== null];
  }
  update(dt, moving) {
    this.cam.quaternion.identity(); this.cam.position.set(0, 0, 0);
    if (this.cam.fov !== SET.fov) { this.cam.fov = SET.fov; this.cam.updateProjectionMatrix(); }
    const calm = SET.reduceMotion ? 0.3 : 1;
    // weight: a heavy thing hangs lower, swings more with every step and follows the view later
    const load = Math.min(1, Math.max(this.items[0]?.kg || 0, this.items[1]?.kg || 0) / 7);
    const back = Math.pow(0.002 + 0.03 * load, dt);
    this.swayX *= back; this.swayY *= back;
    this.swayX = clamp(this.swayX, -0.05, 0.05); this.swayY = clamp(this.swayY, -0.05, 0.05);
    if (moving > 0.3) this.bob += dt * moving * 2.4; else this.bob += dt * 0.8;
    const amp = 0.012 * calm * (1 + load * 1.1), bx = Math.sin(this.bob) * amp, by = Math.abs(Math.cos(this.bob)) * amp;
    for (let k = 0; k < 2; k++) this.raise[k] = Math.min(1, this.raise[k] + dt / (0.2 + Math.min(0.25, (this.items[k]?.kg || 0) * 0.035)));
    let a = 0, ak = this.anim;
    if (ak) {
      let step = dt;
      if (ak.stop > 0) { const s = Math.min(ak.stop, step); ak.stop -= s; step -= s; }     // it hit something: a short stop
      ak.t += step * (ak.back ? 1.25 : 1);
      if (ak.kind === 'swing' && !ak.fast && ak.t >= ak.len * WHOOSH_AT) { ak.fast = true; if (this.onStrike) this.onStrike(); }
      if (ak.kind === 'swing' && !ak.hit && ak.t >= ak.len * HIT_AT) {
        ak.hit = true;
        const x = this.items[ak.hand], it = x ? ITEMS[x.i] : null;
        if (this.onImpact && this.onImpact(swingReach(it))) { ak.t = ak.len * HIT_AT; ak.stop = HITSTOP; ak.back = 1; }
      }
      a = Math.min(1, ak.t / ak.len);
      if (a >= 1) { const again = this.next; this.anim = null; ak = null; a = 0; if (again !== false) { this.play('swing', 0, again); ak = this.anim; } }
    }
    const to = (v, on, time) => v + clamp((on ? 1 : 0) - v, -dt / time, dt / time);
    this.blk = to(this.blk, this.blocking, 0.13 + load * 0.08);
    if (this.looking && !this.lk) { this.spin[0] = 0.35; this.spin[1] = 0.12; }
    this.lk = to(this.lk, this.looking, 0.2);
    const eb = smooth(this.blk), el = smooth(this.lk);
    const sway = (v, side) => v.set(v.x + bx + this.swayX * side * 0.3 - this.swayX, v.y + by + this.swayY - 0.05 * load * (1 - eb), v.z);
    const [name, both] = this.hold(), used = [false, false], gesture = ak && GESTURE[ak.kind];
    // small movements on top: reach out, put down, throw, hand over
    const extra = (k, out) => {
      out.set(0, -0.3 * (1 - this.raise[k]) ** 2, 0); let tip = 0;
      if (ak && ak.kind !== 'swing' && !gesture && (ak.hand === k || both)) {
        const s = Math.sin(a * Math.PI);
        if (ak.kind === 'grab') { out.z -= s * 0.18; out.y += s * 0.06; }
        else if (ak.kind === 'put') { out.z -= s * 0.22; out.y -= s * 0.04; }
        else if (ak.kind === 'give') { out.z -= s * 0.26; out.y += s * 0.1; if (!both) out.x -= s * 0.1 * (k ? -1 : 1); }
        else if (ak.kind === 'throw') { const w = a < 0.4 ? -Math.sin(a / 0.4 * Math.PI / 2) : Math.sin((a - 0.4) / 0.6 * Math.PI); out.z -= w * 0.25; out.y += Math.abs(w) * 0.08; tip = w * 0.5; }
      }
      return tip;
    };
    const ex = this._ex ||= V(), P = this._P ||= V(), Q = this._Q ||= new THREE.Quaternion(), motion = SET.reduceMotion ? 0.55 : 1;
    this.R.visible = this.Lf.visible = false;               // hand() shows the ones that do something
    for (let k = 0; k < 2; k++) {
      const item = this.items[k], side = k ? -1 : 1, g = item?.grip, swinging = ak?.kind === 'swing' && ak.hand === k;
      if (used[k]) continue;
      if (!item && this.place !== 'arena') { this.reach(k, ak, a, side); continue; }
      const mv = k === 0 ? name : this.hold(1)[0], tip = extra(k, ex), r = restOf(mv);
      if (swinging) { swingPose(mv, ak.back ? HIT_AT : a, pose, motion); if (ak.back) mixRest(mv, a, pose); }      // stopped by something: straight back
      else for (let c = 0; c < 8; c++) pose[c] = r[c];
      if (ak?.kind === 'swing' && !swinging) pose[1] -= Math.sin(a * Math.PI) * 0.08;      // the other hand makes room
      if (eb > 0) { const B = blockOf(mv); for (let c = 0; c < 8; c++) pose[c] += (B[c] - pose[c]) * eb; }
      P.set(pose[0] * side, pose[1], pose[2]).add(ex); sway(P, side);
      if (el > 0 && item !== this.lookItem) P.y -= 0.2 * el;
      // turn * lean * tip, then the model's own direction, then around the handle
      Q.setFromAxisAngle(Y, pose[5] * side).multiply(_q.setFromAxisAngle(Z, pose[4] * side)).multiply(_q.setFromAxisAngle(X, -(pose[3] + tip + (item && !g.body ? 0.1 * load * (1 - eb) : 0) * (swinging ? 0 : 1))));
      if (!item) { this.closed(k, P, (this._up ||= V()).set(-side * (1 - 0.35 * eb), 0.25 - 0.1 * eb, 0.1 + 0.6 * eb)); continue; }      // a bare fist: knuckles forward, thumb inside
      if (g.body) this.holdBody(k, item, P, Q, used, k === 0 && both); else this.holdHandle(k, item, P, Q, both, side, used);
    }
    if (el > 0 && this.lookItem) this.lookAt(el);
    if (gesture) this.gesture(ak, a);
  }
  // an empty hand in the shop: only seen while it takes, puts, throws or gives
  reach(k, ak, a, side) {
    if (!ak || ak.kind === 'swing' || GESTURE[ak.kind] || ak.hand !== k) return;
    const s = Math.sin(a * Math.PI), away = ak.kind === 'throw' ? 0.3 : 0.22;
    this.hand(k, _p.set(side * (0.27 - 0.1 * s), -0.62 + 0.4 * Math.sqrt(s), -0.34 - away * s), (this._rq ||= new THREE.Quaternion()).setFromAxisAngle(Y, side * 0.2), 'flat');
  }
  // the hand closes around the handle; both = the left hand holds the lower place, the right hand the upper one
  holdHandle(k, item, P, Q, both, side, used) {
    const g = item.grip;
    Q.multiply(BASE).multiply(_q.setFromAxisAngle(Y, pose[6] * side));
    const up = this._up ||= V(); up.set(0, 1, 0).applyQuaternion(Q);
    if (both && k === 0) {
      const gap = Math.max(0.1, (g.up - g.y) * (1 - 0.75 * pose[7]));
      this.closed(1, _p.copy(P), up); this.closed(0, _p.copy(P).addScaledVector(up, gap), up); used[1] = true;
    } else this.closed(k, _p.copy(P), up);
    const q = _t.copy(Q); if (g.face) q.multiply(_q.setFromAxisAngle(Y, Math.PI / 2)); if (g.down) q.multiply(_q.setFromAxisAngle(Z, Math.PI));
    this.pool.set(item.h, _p.set(-g.x, -g.y, 0).applyQuaternion(q).add(P), q);
  }
  // no handle: a big thing between both palms, everything else as grips.js says (hold)
  holdBody(k, item, P, Q, used, pair) {
    const { w, h, d, hold } = item.grip, L = Math.max(w, h, d), side = k ? -1 : 1, C = this._C ||= V(), q = this._hq ||= new THREE.Quaternion();
    if (pair) C.set(0, -0.2 - h / 2, -0.44 - d / 2).add(P);
    else if (hold === 'hook') C.set(0, 0.07 - h / 2, -0.03 - d / 4).add(P);
    else if (hold === 'under') C.set(0, h / 2 - 0.12, -0.03 - d / 4).add(P);
    else if (hold === 'stick') C.set(-side * 0.02, h / 2 - Math.min(0.09, h * 0.4), 0).add(P);
    else if (hold === 'pinch') C.set(-side * 0.04, 0.02, 0.05).add(P);
    else C.copy(P).add(_p.set(0, Math.min(0.1, L * 0.2) - 0.06, -Math.min(0.2, L * 0.18) - d / 4));
    const turn = this._tq ||= new THREE.Quaternion(); turn.copy(Q); if (!pair) turn.multiply(_q.setFromAxisAngle(Y, (hold === 'bar' ? 0.15 : 0.35) * side));
    this.pool.set(item.h, C, turn);
    if (!pair) {
      if (hold === 'hook') this.closed(k, _p.set(0, h / 2 - 0.02, 0).applyQuaternion(turn).add(C), (this._up ||= V()).set(-side, 0, 0).applyQuaternion(turn), SIDE[k]);
      else if (hold === 'bar') this.closed(k, _p.copy(C), (this._up ||= V()).set(-side, 0, 0).applyQuaternion(turn), SIDE[k]);
      else if (hold === 'stick') this.closed(k, _p.set(0, Math.min(0.09, h * 0.4) - h / 2, 0).applyQuaternion(turn).add(C), (this._up ||= V()).set(0, 1, 0).applyQuaternion(turn));
      else if (hold === 'under') this.hand(k, _p.set(0, -h / 2, 0).applyQuaternion(turn).add(C), turn, 'under');
      else if (hold === 'pinch') this.hand(k, _p.set(side * w * 0.3, -h * 0.25, 0).applyQuaternion(turn).add(C), turn, 'pinch', d);
      else this.hand(k, _p.set(side * w / 2, -h * 0.14, 0).applyQuaternion(turn).add(C), turn, 'wrap', d);
      return;
    }
    for (let j = 0; j < 2; j++) {
      const s = j ? -1 : 1, wide = Math.min(w / 2, 0.42), low = wide < w / 2 - 0.001;       // too wide for the arms: from below
      _p.set(s * (wide + (low ? 0 : 0.002)), low ? -h / 2 : -h * 0.2, Math.min(0.05, d * 0.2)).applyQuaternion(turn).add(C);
      q.copy(turn); this.hand(j, _p, q, low ? 'under' : 'flat'); used[j] = true;
    }
  }
  // a closer look: the thing comes up in front of your eyes and turns with the mouse, carried from below
  lookAt(e) {
    const item = this.lookItem, k = item === this.items[0] ? 0 : 1, { w, h, d } = item.grip, L = Math.max(w, h, d), r = this.pool.handles.get(item.h)?.pose;
    if (!r) return;
    const C = this._lc ||= V(), q = this._lq ||= new THREE.Quaternion();
    q.setFromAxisAngle(X, this.spin[1]).multiply(_q.setFromAxisAngle(Y, this.spin[0]));
    if (!item.grip.body && h > 0.42) q.multiply(_q.setFromAxisAngle(Z, -1.2));                  // long things lie across the picture
    C.set(0, 0.02, -clamp(0.17 + L * 0.95, 0.3, 0.95));
    _m.makeRotationFromQuaternion(q); const m = _m.elements, low = (Math.abs(m[1]) * w + Math.abs(m[5]) * h + Math.abs(m[9]) * d) / 2;      // how far it reaches down now
    const y = C.y - low, z = C.z, out = Math.min(0.16, L * 0.3);
    C.lerpVectors(r.p, C, e);
    this.pool.set(item.h, C, _t.copy(r.q).slerp(q, e));
    const pair = this.hold(k)[1];
    for (let j = 0; j < 2; j++) {
      if (j !== k && !pair) continue;
      const s = j ? -1 : 1, at = _p.set(pair ? s * out : s * 0.03, y, z + 0.01); at.lerpVectors(this.palm[j], at, e);
      if (e > 0.45) this.hand(j, at, (this._gq ||= new THREE.Quaternion()).setFromAxisAngle(Y, pair ? s * 0.35 : 0), 'under');
      else { const g = j ? this.Lf : this.R; this.hand(j, at, (this._gq ||= new THREE.Quaternion()).copy(g.hand.quaternion), g.kind, g.thick); }
    }
  }
  // wave, thumbs up, point: the free hand, or the left one; what it held waits below the picture
  gesture(ak, a) {
    const k = ak.hand, side = k ? -1 : 1, e = smooth(clamp(Math.min(a / 0.18, (1 - a) / 0.18), 0, 1)), q = this._gq ||= new THREE.Quaternion(), calm = SET.reduceMotion ? 0.4 : 1;
    if (this.items[k] && !this.items[k].two) { const r = this.pool.handles.get(this.items[k].h).pose; if (r) this.pool.set(this.items[k].h, r.p, r.q, 0); }
    if (ak.kind === 'wave') {
      const w = Math.sin(a * Math.PI * 7) * calm;
      _p.set(side * (0.25 + w * 0.035), -0.62 + 0.55 * e, -0.5); q.setFromAxisAngle(Z, -side * 0.1 - w * 0.32); this.hand(k, _p, q, 'open');
    } else if (ak.kind === 'thumb') {
      const up = Math.min(1, a / 0.3); _p.set(side * 0.15, -0.6 + 0.47 * e + Math.sin(up * Math.PI) * 0.03, -0.46); q.setFromAxisAngle(Y, side * 0.45); this.hand(k, _p, q, 'thumb');
    } else {
      const push = Math.sin(Math.min(1, a / 0.3) * Math.PI) * 0.05;
      _p.set(side * (0.24 - 0.08 * e), -0.6 + 0.44 * e, -0.36 - 0.14 * e - push); q.setFromAxisAngle(Y, side * 0.22).multiply(_q.setFromAxisAngle(X, 0.2)); this.hand(k, _p, q, 'point');
    }
  }
  closed(k, at, up, elbow = ELBOW[k]) { _c.copy(elbow).sub(at); const z = this._z ||= V(); z.copy(_c); this.hand(k, at, frame(this._fq ||= new THREE.Quaternion(), up, z), 'fist', 0, elbow); }
  // puts one hand somewhere; the forearm always comes from its own elbow below the picture
  hand(k, at, q, kind, thick = 0, elbow = ELBOW[k]) {
    const g = k ? this.Lf : this.R, side = k ? -1 : 1;
    this.palm[k].copy(at);
    g.visible = true; g.kind = kind; g.thick = thick;
    g.position.copy(at); g.hand.show(kind, thick / BIG); g.hand.quaternion.copy(q);
    g.fore.position.set(...WRIST[kind](side)).multiplyScalar(BIG).applyQuaternion(q);
    const d = this._d ||= V(); d.copy(elbow).sub(at).sub(g.fore.position); const len = d.length();
    g.fore.quaternion.setFromUnitVectors(Z, d.divideScalar(len || 1));
    g.fore.scale.set(BIG, BIG, Math.max(1, len / FORE));                       // reaching far: no gap at the edge of the picture
  }
}
