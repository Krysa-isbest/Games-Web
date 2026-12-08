// Jobs (mine Part 4, reworked in v2.6): when the purse is thin, the office has carpentry work in the yard. Carry
// planks from the pile to the marked spots on the frame, then nail each one down at both ends with a real hammer:
// hold the mouse to raise it, let go to strike. A light tap sets a nail; a full swing drives it; a full swing on
// a nail that is not set bends it, and holding too long tires the arm and the hammer glances off. The pay is small
// and the office has no more work for a while after a job, so the yard is a way out of a tight spot, not a mint.
import * as THREE from 'three';

export const JOBS = [
  { id: 'porch', name: 'Mend the office porch', sub: '5 boards to lay and nail', boards: 5, pay: 30 },
  { id: 'shed', name: 'Floor the new woodshed', sub: '8 boards to lay and nail', boards: 8, pay: 50 },
];
export const JOB_REST = 300;          // seconds of work in the mine before the office posts new work
export const NAILS = 2;               // nails a board (one over each joist)
// how long the mouse was held -> what kind of blow it is
export function blowOf(hold) { return hold < 0.2 ? 'tap' : hold < 0.42 ? 'weak' : hold <= 0.95 ? 'hard' : 'over'; }
const DRIVE = { tap: 0.07, weak: 0.16, hard: 0.38 };
const NAIL_L = 0.09;                  // a nail's length (m)

export class Jobs {
  constructor(scene, sound, ui) {
    this.scene = scene; this.sound = sound; this.ui = ui;
    this.site = new THREE.Vector3(-8.6, 0, 11.5);
    this.pilePos = new THREE.Vector3(-6.6, 0, 13.6);
    this.wood = new THREE.MeshStandardMaterial({ color: 0xa5845c, roughness: 0.85 });
    this.dark = new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: 0.9 });
    this.iron = new THREE.MeshStandardMaterial({ color: 0x55504a, roughness: 0.45, metalness: 0.8 });
    this.ghostMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.28, depthWrite: false });
    this.boardGeo = new THREE.BoxGeometry(2.4, 0.04, 0.22);
    this.shankGeo = new THREE.CylinderGeometry(0.0035, 0.0028, NAIL_L, 6).translate(0, NAIL_L / 2, 0);
    this.headGeo = new THREE.CylinderGeometry(0.009, 0.009, 0.004, 10);
    // the frame: four posts and two joists, and the plank pile
    const g = new THREE.Group();
    for (const [x, z] of [[-1.1, -0.2], [1.1, -0.2], [-1.1, 2.6], [1.1, 2.6]]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.45, 0.14), this.dark); p.position.set(x, 0.225, z); g.add(p); }
    for (const x of [-1.05, 1.05]) { const j = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 3.0), this.dark); j.position.set(x, 0.37, 1.2); g.add(j); }
    g.position.copy(this.site);
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    scene.add(g);
    const pile = new THREE.Group();
    for (let i = 0; i < 7; i++) { const b = new THREE.Mesh(this.boardGeo, this.wood); b.position.set((Math.random() - 0.5) * 0.06, 0.03 + i * 0.045, (i % 2) * 0.03); b.rotation.y = Math.PI / 2 + (Math.random() - 0.5) * 0.08; b.castShadow = true; pile.add(b); }
    pile.position.copy(this.pilePos);
    scene.add(pile);
    this.pile = pile; this.pile.visible = false;
    this.dom = true;            // false while the host works the job for a co-op player (their own screen shows the nail)
    this.job = null;            // { def, state: [0 empty | 1 laid | 2 nailed], objs: [] }
    this.carrying = false;
    this.nail = null;           // { i, n, depth, set, hold } : board i, nail n of NAILS
    this.cd = 0;                // seconds until the office has new work
    this.nailObj = null;        // the nail you are driving, in the world
    this.heads = [];            // nail heads driven home (cleared with the job)
    this.bent = [];             // bent nails falling away
  }

  boardPos(i) { return this.site.clone().add(new THREE.Vector3(0, 0.45, 0.1 + i * (2.6 / Math.max(1, this.job.def.boards - 1)) * 0.98)); }
  // where nail n of board i goes: over the left joist, then the right
  nailPos(i, n) { return this.boardPos(i).add(new THREE.Vector3(n ? 1.05 : -1.05, 0.02, 0)); }

  take(id, state = null) {
    this.clear();
    const def = JOBS.find(j => j.id === id);
    if (!def) return;
    this.job = { def, state: state ? state.slice() : new Array(def.boards).fill(0), objs: [] };
    for (let i = 0; i < def.boards; i++) {
      const m = new THREE.Mesh(this.boardGeo, this.job.state[i] ? this.wood : this.ghostMat);
      m.position.copy(this.boardPos(i)); m.castShadow = !!this.job.state[i];
      this.scene.add(m);
      this.job.objs.push(m);
      if (this.job.state[i] === 2) for (let n = 0; n < NAILS; n++) this.addHead(i, n);
    }
    this.pile.visible = true;
  }
  clear() {
    if (this.job) for (const o of this.job.objs) this.scene.remove(o);
    for (const h of this.heads) this.scene.remove(h);
    this.heads = [];
    this.dropNailObj();
    this.job = null; this.carrying = false; this.nail = null; this.pile.visible = false;
  }
  done() { return this.job && this.job.state.every(s => s === 2); }
  left() { return this.job ? this.job.state.filter(s => s < 2).length : 0; }

  // targets for the aim: the pile, and the next board spot (empty, or laid but not yet nailed)
  targets() {
    if (!this.job) return [];
    const t = [{ type: 'pile', c: this.pilePos.clone().setY(0.3), r: 0.75 }];
    const i = this.job.state.findIndex(s => s < 2);
    if (i >= 0) t.push({ type: 'board', c: this.boardPos(i), r: 0.55, i });
    return t;
  }
  pickPlank() { if (this.carrying) return false; this.carrying = true; this.sound.clack(0.5); return true; }
  // lay the plank you carry on board i (or go back to nailing a laid one)
  lay(i) {
    const j = this.job;
    if (j.state[i] === 0) {
      if (!this.carrying) return false;
      this.carrying = false;
      j.state[i] = 1;
      j.objs[i].material = this.wood; j.objs[i].castShadow = true;
      this.sound.thud(0.6);
    }
    if (!this.nail || this.nail.i !== i) this.startNail(i);
    return true;
  }
  startNail(i) {
    this.nail = { i, n: 0, depth: 0, set: false, hold: -1 };
    if (this.dom) this.showNail();
  }

  // ---- the hammer ----
  press() { if (this.nail && this.nail.hold < 0) this.nail.hold = 0; }
  // let go: what kind of blow it was (judged on the screen of whoever swings)
  release() {
    const n = this.nail;
    if (!n || n.hold < 0) return null;
    const k = blowOf(n.hold);
    n.hold = -1;
    return k;
  }
  // a blow lands: 'set' | 'drove' | 'bent' | 'dent' | 'next' (one nail home) | 'nailed' (the board is down)
  strike(kind) {
    const n = this.nail;
    if (!n || !this.job) return null;
    let out;
    if (!n.set) {
      if (kind === 'tap' || kind === 'weak') { n.set = true; n.depth = 0.28; out = 'set'; }
      else { n.depth = 0; out = 'bent'; if (this.dom) this.bendNail(); }
    } else if (kind === 'over') out = 'dent';
    else { n.depth += DRIVE[kind] || DRIVE.weak; out = 'drove'; }
    if (n.depth >= 1) {
      if (this.dom) { this.dropNailObj(); this.addHead(n.i, n.n); }
      n.n++; n.depth = 0; n.set = false;
      if (n.n >= NAILS) {
        this.job.state[n.i] = 2;
        if (this.job.objs[n.i]) { this.job.objs[n.i].material = this.wood; this.job.objs[n.i].castShadow = true; }
        this.nail = null;
        return 'nailed';
      }
      if (this.dom) this.showNail();
      return 'next';
    }
    if (this.dom) this.placeNail();
    return out;
  }
  // how far the hammer is raised (0..1) and whether the arm shakes, for the view
  raise() { const n = this.nail; if (!n || n.hold < 0) return { k: 0, shake: 0 }; return { k: Math.min(1, n.hold / 0.55), shake: n.hold > 0.95 ? Math.min(1, (n.hold - 0.95) * 3) : 0 }; }

  // ---- the nail in the world ----
  showNail() {
    this.dropNailObj();
    const g = new THREE.Group();
    g.add(new THREE.Mesh(this.shankGeo, this.iron));
    const head = new THREE.Mesh(this.headGeo, this.iron); head.position.y = NAIL_L; g.add(head);
    this.scene.add(g);
    this.nailObj = g;
    this.placeNail();
  }
  placeNail() {
    const n = this.nail, g = this.nailObj;
    if (!n || !g || !this.job) return;
    const p = this.nailPos(n.i, n.n);
    // not set: it stands on the board a little crooked, held in your fingers; set: it is in, and sinks as you drive it
    g.position.copy(p).setY(p.y - NAIL_L * (n.set ? 0.18 + n.depth * 0.8 : 0));
    g.rotation.set(n.set ? 0 : 0.12, 0, n.set ? 0 : -0.08);
  }
  bendNail() {
    const g = this.nailObj;
    if (!g) return;
    this.nailObj = null;
    g.rotation.z = 1.2;
    this.bent.push({ g, t: 0.8, v: new THREE.Vector3((Math.random() - 0.5) * 0.8, 1.2, (Math.random() - 0.5) * 0.8) });
    this.showNail();
  }
  dropNailObj() { if (this.nailObj) { this.scene.remove(this.nailObj); this.nailObj = null; } }
  addHead(i, n) {
    const h = new THREE.Mesh(this.headGeo, this.iron);
    h.position.copy(this.nailPos(i, n)).setY(this.nailPos(i, n).y + 0.001);
    this.scene.add(h);
    this.heads.push(h);
  }

  update(dt, eye) {
    for (const b of this.bent) {
      b.t -= dt; b.v.y -= 9 * dt; b.g.position.addScaledVector(b.v, dt); b.g.rotation.x += dt * 9;
      if (b.t <= 0) this.scene.remove(b.g);
    }
    this.bent = this.bent.filter(b => b.t > 0);
    this.cd = Math.max(0, this.cd);
    const n = this.nail;
    if (!n) { if (this.nailObj) this.dropNailObj(); return; }
    if (!this.job || eye.distanceTo(this.boardPos(n.i)) > 3.2) { this.nail = null; this.dropNailObj(); return; }
    if (!this.dom) return;
    if (n.hold >= 0) n.hold += dt;
    if (!this.nailObj) this.showNail();
  }
  // co-op mirror: follow the host's job without losing your own nailing
  mirror(d, cd) {
    if (cd != null) this.cd = cd;
    if (!d) { if (this.job) this.clear(); return; }
    if (!this.job || this.job.def.id !== d.id) { const n = this.nail; this.take(d.id, d.state); this.nail = n; return; }
    d.state.forEach((s, i) => {
      if (s && !this.job.state[i]) { this.job.objs[i].material = this.wood; this.job.objs[i].castShadow = true; }
      if (s === 2 && this.job.state[i] !== 2) { for (let k = 0; k < NAILS; k++) this.addHead(i, k); if (this.nail?.i === i) { this.nail = null; this.dropNailObj(); } }
      this.job.state[i] = Math.max(this.job.state[i], s);
    });
  }
  toJSON() { return this.job ? { id: this.job.def.id, state: this.job.state.map(s => (s === 1 ? 1 : s)) } : null; }
}
