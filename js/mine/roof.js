// The roof (mine Part 3). The tunnel is split into sections of 4 x 4 cells (3.2 m square). Every blast loads the
// roof of the sections around it: more when the section has no finished support set, much less when it has one.
// When a section's stress is full, a 40-60 s countdown starts: dust trickles, the timbers groan, stones drop.
// Finish a support set in that section in time (four timbers raised piece by piece: two posts, the cap, the
// lagging) and the roof holds. Otherwise it comes down: the open cells fill with stone or coal (never gold),
// harder than before, and whatever was in there is buried.
import * as THREE from 'three';
import { S, CI, PZ, cx, cz, ci, ck } from './grid.js';

const SEC = 4;
export const PIECES = ['post', 'post', 'cap', 'lagging'];

export class Roof {
  constructor(scene, A, grid, sound, fx, onCollapse) {
    this.scene = scene; this.A = A; this.grid = grid; this.sound = sound; this.fx = fx; this.onCollapse = onCollapse;
    this.sec = new Map();      // key -> { stress, timer, perm }
    this.sets = [];            // { p, ry, built, obj, parts:[], anim, key }
    this.ghostMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.18, depthWrite: false });
    this.trickleT = 0; this.creakT = 0;
  }
  key(x, z) { return Math.floor(ci(x) / SEC) + ':' + Math.floor(ck(z) / SEC); }
  keyCell(i, k) { return Math.floor(i / SEC) + ':' + Math.floor(k / SEC); }
  get(key) { let s = this.sec.get(key); if (!s) { s = { stress: 0, timer: 0 }; this.sec.set(key, s); } return s; }
  // a section's middle (world x, z)
  mid(key) { const [a, b] = key.split(':').map(Number); return new THREE.Vector3(cx(a * SEC) + S * 1.5, 1.4, cz(b * SEC) - S * 1.5); }
  supported(key) { const s = this.sec.get(key); return !!(s && s.perm) || this.sets.some(t => t.key === key && t.built >= 4); }
  // the timbering that came with the mine
  permanent(x, z) { this.get(this.key(x, z)).perm = true; }

  // ---- support sets ----
  addSet(p, ry, built = 0) {
    const t = { p: p.clone().setY(0), ry, built: 0, parts: [], anim: [], key: this.key(p.x, p.z), obj: new THREE.Group() };
    t.obj.position.copy(t.p); t.obj.rotation.y = ry;
    // a faint outline of the whole set until it is finished
    t.ghost = new THREE.Group();
    for (const [n, r] of [['sup_post', 0], ['sup_post', Math.PI], ['sup_cap', 0], ['sup_lagging', 0]]) {
      const g = this.A.clone(n); if (!g) continue;
      g.rotation.y = r; g.traverse(o => { if (o.isMesh) { o.material = this.ghostMat; o.castShadow = false; } });
      t.ghost.add(g);
    }
    t.obj.add(t.ghost);
    t.obj.userData.support = t;
    this.scene.add(t.obj);
    this.sets.push(t);
    for (let i = 0; i < built; i++) this.raise(t, true);
    return t;
  }
  // raise the next timber; returns true when the set is complete
  raise(t, instant = false) {
    if (t.built >= 4) return true;
    const i = t.built++;
    const name = ['sup_post', 'sup_post', 'sup_cap', 'sup_lagging'][i];
    const o = this.A.clone(name) || new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.4, 0.2).translate(i ? 1 : -1, 1.2, 0), new THREE.MeshStandardMaterial({ color: 0x86653f }));
    if (i === 1) o.rotation.y = Math.PI;
    o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    t.obj.add(o);
    t.parts.push(o);
    if (!instant) { const from = i === 3 ? 0.6 : -2.6; o.position.y = from; t.anim.push({ o, t: 0, from }); this.sound.hammer(); }
    if (t.built >= 4) {
      t.obj.remove(t.ghost);
      const s = this.get(t.key);
      if (s.timer > 0 && !instant) { s.timer = 0; s.stress = 0.55; this.held = t.key; }
      return true;
    }
    return false;
  }
  removeSet(t) { this.scene.remove(t.obj); this.sets = this.sets.filter(x => x !== t); }

  // a blast at p (power, reach R) broke `cells` [[i,k,j]...]: load the roof around it; blow down sets close by
  onBlast(p, power, R, cells) {
    const reach = R * 2.2;
    const keys = new Set();
    for (let di = -3; di <= 3; di++) for (let dk = -3; dk <= 3; dk++) keys.add(this.keyCell(ci(p.x) + di * SEC / 2, ck(p.z) + dk * SEC / 2));
    for (const key of keys) {
      const m = this.mid(key), d = Math.hypot(m.x - p.x, m.z - p.z);
      if (d > reach + SEC * S * 0.7) continue;
      if (!this.hasOpen(key)) continue;
      const s = this.get(key);
      const load = 0.24 * Math.pow(power, 0.7) * Math.max(0.15, 1 - d / (reach + SEC * S * 0.7));
      s.stress += this.supported(key) ? load * 0.15 : load;
    }
    for (const [i, k] of cells) { const s = this.get(this.keyCell(i, k)); if (!this.supported(this.keyCell(i, k))) s.stress += 0.015; }
    let down = 0;
    for (const t of [...this.sets]) if (t.p.distanceTo(new THREE.Vector3(p.x, 0, p.z)) < R * 0.6) { this.removeSet(t); down++; }
    return down;
  }
  hasOpen(key) {
    const [a, b] = key.split(':').map(Number);
    for (let k = b * SEC; k < b * SEC + SEC; k++) for (let i = a * SEC; i < a * SEC + SEC; i++) if (this.grid.isOpen(i, k)) return true;
    return false;
  }

  // the most urgent failing section, for the warning
  failing() {
    let best = null;
    for (const [key, s] of this.sec) if (s.timer > 0 && (!best || s.timer < best.s.timer)) best = { key, s };
    return best;
  }

  update(dt, eye) {
    // timbers rising into place
    for (const t of this.sets) for (const a of [...t.anim]) {
      a.t = Math.min(1, a.t + dt * 2.2);
      const k = 1 - Math.pow(1 - a.t, 3);
      a.o.position.y = a.from * (1 - k);
      if (a.t >= 1) { a.o.position.y = 0; t.anim = t.anim.filter(x => x !== a); }
    }
    this.trickleT -= dt; this.creakT -= dt;
    for (const [key, s] of this.sec) {
      // a co-op mirror only shows the dust and the groans: the host's roof decides
      if (this.supported(key)) { if (!this.mirror) s.stress = Math.max(0, s.stress - dt * 0.01); if (s.timer > 0 && !this.mirror) { s.timer = 0; } continue; }
      if (s.stress >= 1 && s.timer <= 0 && !s.fell && !this.mirror) { s.timer = 40 + Math.random() * 20; s.total = s.timer; this.started = key; }
      if (s.timer > 0) {
        s.timer -= this.mirror ? Math.min(dt, s.timer - 0.01) : dt;
        const m = this.mid(key);
        const near = m.distanceTo(eye);
        const urgency = 1 - s.timer / s.total;
        // dust and stones from the roof, groans from the rock
        if (this.trickleT <= 0) {
          for (let n = 0; n < 2 + urgency * 5; n++) {
            const p = m.clone().add(new THREE.Vector3((Math.random() - 0.5) * SEC * S, 1.3, (Math.random() - 0.5) * SEC * S));
            if (this.grid.solidAt(p.x, p.z)) continue;
            this.fx.dust.spawn(p.x, 2.7, p.z, 0, -0.25, 0, 3 + Math.random() * 2, 0.15, 0.7, 0.3, 0.6, 0.56, 0.5);
            if (Math.random() < 0.3 + urgency * 0.4) this.fx.chips.spawn(p.x, 2.7, p.z, 0, -1, 0, 1.2, 0.04, 0.035, 1, 0.3, 0.28, 0.26);
          }
        }
        if (this.creakT <= 0 && near < 40) { this.sound.creak(Math.max(0.1, 1 - near / 40) * (0.5 + urgency)); }
        if (s.timer <= 0) { s.timer = 0; s.stress = 0; this.collapse(key); }
      }
    }
    if (this.trickleT <= 0) this.trickleT = 0.35;
    if (this.creakT <= 0) this.creakT = 2.5 + Math.random() * 3;
  }

  // the roof comes down: every open cell of the section fills in
  collapse(key) {
    const [a, b] = key.split(':').map(Number);
    const cells = [];
    for (let k = b * SEC; k < b * SEC + SEC; k++) for (let i = a * SEC; i < a * SEC + SEC; i++) {
      if (!this.grid.isOpen(i, k)) continue;
      cells.push([i, k]);
      this.grid.refill(i, k, Math.random() < 0.4);
    }
    for (const t of [...this.sets]) if (t.key === key) this.removeSet(t);
    this.grid.rebuild();
    const m = this.mid(key);
    this.fx.blast(m.clone().setY(2.4), new THREE.Vector3(0, -1, 0), 3, 2.2);
    this.fx.flash.intensity = 0;
    this.onCollapse(key, cells, m);
  }

  toJSON() {
    return {
      sec: [...this.sec].filter(([, s]) => s.stress > 0.01).map(([k, s]) => [k, +s.stress.toFixed(3)]),
      sets: this.sets.map(t => ({ p: [+t.p.x.toFixed(2), +t.p.z.toFixed(2)], ry: +t.ry.toFixed(3), b: t.built })),
    };
  }
  // co-op: the host's live state (stress and running countdowns), and the mirror taking it in
  liveJSON() {
    return {
      sec: [...this.sec].filter(([, s]) => s.stress > 0.01 || s.timer > 0).map(([k, s]) => [k, +s.stress.toFixed(3), +(s.timer || 0).toFixed(1), +(s.total || 0).toFixed(1)]),
      sets: this.sets.map(t => ({ p: [+t.p.x.toFixed(2), +t.p.z.toFixed(2)], ry: +t.ry.toFixed(3), b: t.built })),
    };
  }
  applyLive(d) {
    this.sec.clear();
    for (const [k, st, tm, tot] of d.sec || []) this.sec.set(k, { stress: st, timer: tm, total: tot || 60 });
    // sets: keep the ones that match (so a timber rising keeps rising), rebuild the rest
    const want = d.sets || [];
    const same = this.sets.length === want.length && this.sets.every((t, i) => Math.abs(t.p.x - want[i].p[0]) < 0.02 && Math.abs(t.p.z - want[i].p[1]) < 0.02);
    if (same) { this.sets.forEach((t, i) => { while (t.built < want[i].b) this.raise(t); }); return; }
    for (const t of [...this.sets]) this.removeSet(t);
    for (const t of want) this.addSet(new THREE.Vector3(t.p[0], 0, t.p[1]), t.ry, t.b);
  }
  load(d) {
    if (!d) return;
    for (const [k, v] of d.sec || []) this.get(k).stress = Math.min(0.95, v);   // a countdown never resumes on load
    for (const t of d.sets || []) this.addSet(new THREE.Vector3(t.p[0], 0, t.p[1]), t.ry, t.b);
  }
}
