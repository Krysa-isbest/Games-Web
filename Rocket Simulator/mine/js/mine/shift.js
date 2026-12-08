// The first shift (mine group 5, v2.6): a short playable tutorial that everyone works once, before their own claim
// or anyone else's. No popup notes: Hale, the foreman, stands in the yard and talks you through it (his line shows
// at the foot of the screen, like the words in a film), chalk marks in the tunnel show where things go, and a paper
// slip says the one job at hand. It is played in a fresh mine that is never saved; when it is done the page
// reloads to the normal start, with your own claim as you left it.
import * as THREE from 'three';
import { PZ, S } from './grid.js';

export const SHIFT_KEY = 'rs-mine-shift1';
export function shiftDone() { try { return localStorage.getItem(SHIFT_KEY) === '1'; } catch { return true; } }
export function markShiftDone() { try { localStorage.setItem(SHIFT_KEY, '1'); } catch { /* private mode */ } }

const WHO = 'Hale, the foreman';
const FACE_Z = PZ - 14 * S;                              // the end of the starter tunnel
const RING = new THREE.Vector3(0.82, 0, -6.4);           // where the plunger box goes, 8 m back from the face
const CROSS = new THREE.Vector3(0, 1.25, FACE_Z);        // where the stick goes
const K = (k) => `<kbd>${k}</kbd>`;

// each step: the slip's text, what Hale says when it starts, what he says if you take long, and when it is done
const STEPS = [
  { id: 'box', task: 'Set the plunger box down on the chalk ring in the tunnel',
    say: `Morning. I'm Hale, foreman of this claim. Before you work it alone, you work one shift with me. Take your plunger box, key ${K('3')}, into the tunnel and set it down on my chalk ring.`,
    again: `The box is key ${K('3')}. Walk into the tunnel and click the floor on the chalk ring.`,
    done: (c) => c.has('det') },
  { id: 'stick', task: 'Set the stick of dynamite on the chalk cross at the face',
    say: `Good. Now the dynamite, key ${K('1')}. Walk on to the face and set the stick on my chalk cross.`,
    again: `Key ${K('1')} is the stick. Look at the cross on the rock at the end of the tunnel and click.`,
    done: (c) => c.has('charge') || c.blasts() > 0 },
  { id: 'clip', task: 'Hold the wire coil (2) and click the stick to clip it on',
    say: `Take the wire, key ${K('2')}, and click the stick. That clips the wire on.`,
    again: `Key ${K('2')} is the coil. Look at the stick in the rock and click it.`,
    done: (c) => c.clipped() || c.blasts() > 0 },
  { id: 'lay', task: 'Walk back to the plunger box and click it to connect the wire',
    say: 'Now walk back to the box. The wire runs out behind you as you go. Look at the box and click it.',
    again: 'The dashed line shows where the wire will run: green means the coil reaches. Click the plunger box.',
    done: (c) => c.circuit() || c.blasts() > 0 },
  { id: 'fire', task: `Stand back by the box and press E on it to fire`,
    say: `That's a closed circuit: look at the wire and it glows. Stand behind the box, well back from the face, and press ${K('E')} on the handle.`,
    again: `Go on, ${K('E')} on the plunger box. If the stick misfires, it's still in the rock: press the handle again.`,
    done: (c) => c.blasts() > 0 },
  { id: 'scoop', task: 'Scoop the ore into the bucket (E on a piece)',
    say: `Ha! There's colour in that. Here, a bucket: it holds five pieces. Hold it and press ${K('E')} on the ore to scoop it up.`,
    again: `The bucket is in your pockets. Take it with its key, then ${K('E')} on each piece of ore. Grey stone stays where it is.`,
    enter: (c) => c.giveBucket(), done: (c) => c.gathered() },
  { id: 'sell', task: 'Take the ore out to the assay office and sell it',
    say: `Now carry it out to the assay office, on the right of the yard, and sell it to Marsh. ${K('E')} on the counter.`,
    again: `The office is the counter on the right side of the yard. ${K('E')} on it, then sell the bucket.`,
    done: (c) => c.earned() > 0 },
  { id: 'end', task: 'Shift done',
    say: "That's the work. Blast it, gather it, sell it. Plain sticks are free at the bench; the rest you buy. The claim is yours.",
    end: true },
];

function chalkTex(draw) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.strokeStyle = 'rgba(245,240,225,0.95)'; g.lineCap = 'round';
  draw(g);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// a chalk stroke: a few slightly different lines over each other, like a hand drew it
function stroke(g, pts, w) {
  for (let r = 0; r < 3; r++) {
    g.lineWidth = w * (0.7 + r * 0.2); g.globalAlpha = 0.55 + r * 0.15;
    g.beginPath();
    pts.forEach(([x, y], i) => { const jx = x + (Math.random() - 0.5) * 3, jy = y + (Math.random() - 0.5) * 3; if (i) g.lineTo(jx, jy); else g.moveTo(jx, jy); });
    g.stroke();
  }
}

export class FirstShift {
  // ctx: { scene, crew, ui, groundH, P(), things(), wires, inv(), give(item), drop(item), blasts(), earned(), bodies, cart, spawnOre(o, p, v), finish() }
  constructor(ctx) {
    this.c = ctx;
    this.i = -1; this.t = 0; this.againT = 0; this.endT = 0; this.on = false;
    const mat = (tex) => new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4 });
    // the chalk cross on the face, and the ring on the tunnel floor
    this.cross = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.55), mat(chalkTex(g => { stroke(g, [[22, 22], [106, 106]], 9); stroke(g, [[106, 22], [22, 106]], 9); })));
    this.cross.position.copy(CROSS).setZ(FACE_Z + 0.2);
    this.ring = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), mat(chalkTex(g => {
      const pts = []; for (let a = 0; a <= 6.4; a += 0.2) pts.push([64 + Math.cos(a) * 50, 64 + Math.sin(a) * 50]); stroke(g, pts, 7);
      stroke(g, [[64, 40], [64, 88]], 5); stroke(g, [[40, 64], [88, 64]], 5);
    })));
    this.ring.rotation.x = -Math.PI / 2; this.ring.position.copy(RING).setY(0.07);
    this.cross.visible = this.ring.visible = false;
    ctx.scene.add(this.cross, this.ring);
    this.hale = null;
  }
  start() {
    const c = this.c;
    this.on = true;
    // Hale: a figure like the crew's, without a lamp of his own (one light less for every material)
    const f = c.crew.make(1, 'Hale, foreman');
    f.head.remove(f.glow, f.glow.target);
    this.hale = f;
    this.halePos = new THREE.Vector3(2.6, 0, 8.4);
    this.haleTo = this.halePos.clone();
    f.obj.position.copy(this.halePos).setY(c.groundH(this.halePos.x, this.halePos.z));
    this.go(0);
  }
  go(i) {
    this.i = i; this.t = 0; this.againT = 0;
    const s = STEPS[i];
    this.c.ui.say(WHO, s.say);
    this.c.ui.task(Math.min(i + 1, STEPS.length - 1), STEPS.length - 1, s.task);
    s.enter?.(this.check());
    if (s.end) this.endT = 7.5;
    // Hale walks up to the tunnel mouth once you are in there, to watch the shot
    if (s.id === 'stick') this.haleTo.set(2.5, 0, 0.8);
    if (s.id === 'sell') this.haleTo.set(3.2, 0, 6.5);
  }
  // what the steps look at
  check() {
    const c = this.c;
    return {
      has: (k) => c.things().some(t => t.kind === k && !t.gone),
      clipped: () => !!c.wires.lay || c.things().some(t => t.kind === 'charge' && !t.gone && c.wires.wiresOf(t.node).length > 0),
      circuit: () => c.things().some(t => t.kind === 'det' && !t.gone && c.wires.paths(t.node).length > 0),
      blasts: () => c.blasts(),
      earned: () => c.earned(),
      gathered: () => c.inv().some(x => x?.t === 'bucket' && x.b?.length) || !!c.P().carry?.ore || c.cart.load.some(b => b.ore),
      giveBucket: () => { const b = { t: 'bucket', b: [] }; if (!c.give(b)) c.drop(b); },
    };
  }
  update(dt) {
    if (!this.on) return;
    const c = this.c, s = STEPS[this.i], k = this.check();
    this.t += dt; this.againT += dt;
    // the chalk marks breathe a little so the eye finds them
    const pulse = 0.65 + 0.35 * Math.sin(this.t * 3.2);
    this.ring.visible = s.id === 'box';
    this.cross.visible = s.id === 'stick';
    this.ring.material.opacity = this.cross.material.opacity = pulse;
    // Hale walks where he wants to stand, then looks at you
    if (this.hale) {
      const d = this.haleTo.clone().sub(this.halePos); d.y = 0;
      const L = d.length();
      if (L > 0.05) this.halePos.addScaledVector(d, Math.min(1, 1.4 * dt / L));
      const o = this.hale.obj, p = c.P().pos;
      o.position.set(this.halePos.x, c.groundH(this.halePos.x, this.halePos.z), this.halePos.z);
      const want = L > 0.05 ? Math.atan2(-d.x, -d.z) : Math.atan2(-(p.x - this.halePos.x), -(p.z - this.halePos.z));
      let dy = want - o.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      o.rotation.y += dy * Math.min(1, dt * 4);
    }
    if (s.end) {
      if ((this.endT -= dt) <= 0 && this.on) { this.on = false; c.ui.task(STEPS.length - 1, STEPS.length - 1, null); c.finish(); }
      return;
    }
    // no ore came down (it can happen): the blast still left some in the rubble at the face
    if (s.id === 'scoop' && this.t > 3 && !this.spared && !k.gathered() && !c.bodies.list.some(b => b.ore && !b.held && b.cart < 0)) {
      this.spared = true;
      for (let n = 0; n < 3; n++) c.spawnOre(n ? 1 : 3, new THREE.Vector3((Math.random() - 0.5) * 1.2, 0.6, FACE_Z + 0.8 + Math.random()), new THREE.Vector3((Math.random() - 0.5), 1, 1.2));
    }
    if (s.done(k)) { this.go(this.i + 1); return; }
    if (this.againT > 32) { this.againT = 0; c.ui.say(WHO, s.again); }
  }
}
