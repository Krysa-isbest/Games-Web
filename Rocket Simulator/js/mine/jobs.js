// Jobs (mine Part 4): when the purse is thin, the office has carpentry work in the yard. Carry planks from the
// pile to the marked spots on the frame, then drive three nails into each with timed strikes. A fixed fee when
// the last board is down.
import * as THREE from 'three';

export const JOBS = [
  { id: 'porch', name: 'Mend the office porch', sub: '6 boards to lay and nail', boards: 6, pay: 60 },
  { id: 'shed', name: 'Floor the new woodshed', sub: '10 boards to lay and nail', boards: 10, pay: 110 },
];
const $ = (id) => document.getElementById(id);

export class Jobs {
  constructor(scene, sound, ui) {
    this.scene = scene; this.sound = sound; this.ui = ui;
    this.site = new THREE.Vector3(-8.6, 0, 11.5);
    this.pilePos = new THREE.Vector3(-6.6, 0, 13.6);
    this.wood = new THREE.MeshStandardMaterial({ color: 0xa5845c, roughness: 0.85 });
    this.dark = new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: 0.9 });
    this.ghostMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.28, depthWrite: false });
    this.boardGeo = new THREE.BoxGeometry(2.4, 0.04, 0.22);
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
    this.dom = true;            // false while the host works the job for a co-op player (their own screen shows the bar)
    this.job = null;            // { def, state: [0 empty | 1 laid | 2 nailed], objs: [] }
    this.carrying = false;
    this.nail = null;           // { i, hits, phase, zone }
  }

  boardPos(i) { return this.site.clone().add(new THREE.Vector3(0, 0.45, 0.1 + i * (2.6 / Math.max(1, this.job.def.boards - 1)) * 0.98)); }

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
    }
    this.pile.visible = true;
  }
  clear() {
    if (this.job) for (const o of this.job.objs) this.scene.remove(o);
    this.job = null; this.carrying = false; this.nail = null; this.pile.visible = false;
    $('nailBar').classList.add('hidden');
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
    this.startNail(i);
    return true;
  }
  startNail(i) {
    this.nail = { i, hits: 0, phase: Math.random() * 6, zone: 0.22 };
    if (this.dom) { $('nailBar').classList.remove('hidden'); $('nailHits').textContent = '○○○'; }
    this.ui.note('nail');
  }
  // a strike: good inside the zone (a co-op player's own screen judges it and sends `forced`)
  strike(forced) {
    const n = this.nail;
    if (!n) return null;
    const x = (Math.sin(n.phase) + 1) / 2;
    const good = forced ?? Math.abs(x - 0.5) < n.zone / 2;
    if (good) {
      n.hits++;
      this.sound.hammer1(true);
      if (this.dom) $('nailHits').textContent = '●'.repeat(n.hits) + '○'.repeat(3 - n.hits);
      n.zone *= 0.85;
      if (n.hits >= 3) {
        this.job.state[n.i] = 2;
        if (this.job.objs[n.i]) { this.job.objs[n.i].material = this.wood; this.job.objs[n.i].castShadow = true; }
        this.nail = null;
        if (this.dom) $('nailBar').classList.add('hidden');
        return 'nailed';
      }
      return 'hit';
    }
    this.sound.hammer1(false);
    return 'miss';
  }
  update(dt, eye) {
    const n = this.nail;
    if (!n) return;
    if (!this.job || eye.distanceTo(this.boardPos(n.i)) > 3.2) { this.nail = null; if (this.dom) $('nailBar').classList.add('hidden'); return; }
    if (!this.dom) return;
    n.phase += dt * (3.2 + n.hits * 0.8);
    const x = (Math.sin(n.phase) + 1) / 2;
    $('nailNeedle').style.left = (x * 100).toFixed(1) + '%';
    const z = $('nailZone'); z.style.width = (n.zone * 100).toFixed(1) + '%'; z.style.left = (50 - n.zone * 50).toFixed(1) + '%';
    if (n.hits === 0) $('nailHits').textContent = '○○○';
  }
  // co-op mirror: follow the host's job without losing your own nailing
  mirror(d) {
    if (!d) { if (this.job) this.clear(); return; }
    if (!this.job || this.job.def.id !== d.id) { const n = this.nail; this.take(d.id, d.state); this.nail = n; return; }
    d.state.forEach((s, i) => { if (s && !this.job.state[i]) { this.job.objs[i].material = this.wood; this.job.objs[i].castShadow = true; } this.job.state[i] = Math.max(this.job.state[i], s); });
  }
  toJSON() { return this.job ? { id: this.job.def.id, state: this.job.state.map(s => (s === 1 ? 1 : s)) } : null; }
}
