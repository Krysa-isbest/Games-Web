// The Old Mountain Mine (map 2): the yard, the No. 3 tunnel, plain sticks, wire, plunger boxes, ore you carry, bucket
// or cart out, the assay office, yard jobs, the roof, co-op and the mountain shot. Dynamite only: there is no pick.
import * as THREE from 'three';
import { loadAssets } from '../assets.js';
import { Grid, TH, PZ, S, CI, cx, cz, ci, ck, ORES } from './grid.js';
import { buildWorld, groundH, floorH, inFence, pushOut, builtAt, LightPool } from './world.js';
import { Opening } from './opening.js';
import { MineSound } from './sound.js';
import { MineFX } from './fx.js';
import { Wires } from './wires.js';
import { Bodies, Cart, STONES } from './bodies.js';
import { MineUI, ICONS, ITEM_NAME } from './ui.js';
import { Bench, buildCharge, stats, nameOf, PLAIN } from './bench.js';
import { Roof } from './roof.js';
import { Jobs, JOBS, JOB_REST } from './jobs.js';
import { FirstShift, shiftDone, markShiftDone } from './shift.js';
import { Crew, COAT_CSS } from './crew.js';
import { net, setRoom, hostRoom, joinRoom, leaveRoom, isHost, isClient, online, broadcast, broadcastLossy, sendTo, send } from '../net.js';
setRoom('rocketmine-v1-', 4);

const $ = (id) => document.getElementById(id);
const SAVE_KEY = 'rs-mine-save-1';
const MODELS = [
  'dyn_casing_paper', 'dyn_casing_wax', 'dyn_casing_tin', 'dyn_casing_copper', 'dyn_band_20', 'dyn_band_40', 'dyn_band_60', 'dyn_cap',
  'dyn_fuse_short', 'dyn_fuse_long', 'dyn_fuse_safety', 'dyn_fuse_waterproof', 'dyn_tip_shaped', 'dyn_plug_clay', 'dyn_handle_crimp', 'wb_jaw', 'lantern', 'plunger', 'plunger_handle', 'wire_coil', 'wire_splitter', 'wire_clip',
  'rail_straight', 'rail_end', 'mine_cart', 'cart_rack', 'sup_post', 'sup_cap', 'sup_lagging', 'wb_bench', 'wb_turntable_base', 'wb_turntable',
  'ore_coal', 'ore_iron', 'ore_copper', 'ore_quartz', 'ore_silver', 'ore_gold_quartz', 'ore_gold_nugget',
  'rock_small_a', 'rock_small_b', 'rock_medium_a', 'rock_medium_b', 'rock_large', 'rubble_stone',
  // the rare finds (they were not loaded before v2.6, and a find coming out of a blast broke the blast)
  'find_geode', 'find_emerald', 'find_ammonite', 'find_trilobite', 'find_watch', 'find_pouch',
];
const SHOP = [
  { key: 'coil10', name: 'Wire coil, 10 m', sub: 'cloth-covered leading wire', cost: 8, item: () => ({ t: 'coil', m: 10 }), icon: 'coil' },
  { key: 'coil25', name: 'Wire coil, 25 m', sub: 'the usual reel', cost: 18, item: () => ({ t: 'coil', m: 25 }), icon: 'coil' },
  { key: 'coil50', name: 'Wire coil, 50 m', sub: 'for firing from far back', cost: 32, item: () => ({ t: 'coil', m: 50 }), icon: 'coil' },
  { key: 'splitter', name: 'Splitter', sub: 'one wire in, two out', cost: 6, item: () => ({ t: 'splitter' }), icon: 'splitter' },
  { key: 'det', name: 'Plunger box', sub: 'fires all that is wired to it', cost: 30, item: () => ({ t: 'det' }), icon: 'det' },
  { key: 'bucket', name: 'Ore bucket', sub: 'scoop five pieces, tip them in the cart', cost: 12, item: () => ({ t: 'bucket', b: [] }), icon: 'bucket' },
  { key: 'timber', name: 'Timber, 4 pieces', sub: 'one support set: two posts, a cap, the lagging', cost: 14, item: () => ({ t: 'timber', n: 4 }), icon: 'timber' },
  { key: 'lantern', name: 'Lantern', sub: 'hang it on the rock', cost: 10, item: () => ({ t: 'lantern' }), icon: 'lantern' },
  // the ending: sold once the claim has earned GREAT_AT
  { key: 'great', name: 'The mountain shot', sub: 'a crate of fifty sticks · set it 25 m in or deeper', cost: 800, item: () => ({ t: 'charge', r: { great: true }, name: 'The mountain shot' }), icon: 'charge', great: true },
];
const GREAT_AT = 4000, GREAT_DEPTH = 25;     // v2.6: a longer claim (it was ,500 and )
const BUCKET = 5;                               // pieces of ore an ore bucket holds
const REACH = 2.6;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------------- renderer ----------------
const canvas = $('view');
// smooth edges can only be chosen when the page loads (a picture setting, read straight from the saved settings)
const AA = (() => { try { return JSON.parse(localStorage.getItem('rs-mine-settings') || '{}').aa !== false; } catch { return true; } })();
const renderer = new THREE.WebGLRenderer({ canvas, antialias: AA, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, 1, 0.04, 600);
scene.add(camera);
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize);
resize();

// ---------------- who is acting ----------------
// In co-op the host runs the whole mine. When a guest clicks, the host runs the same action code as that guest:
// `as(guest, fn)` swaps in their body, pockets and view, and what the action says or plays goes to their screen.
let ACT = null;                       // null = the mine itself, LOCAL = you, or a guest the host acts for
const LOCAL = { local: true };
const guest = () => (ACT && !ACT.local ? ACT : null);
const PERSONAL = new Set(['clack', 'thud', 'wireClip', 'reel', 'coins', 'deny', 'nail', 'bucket', 'plunger', 'dud', 'hammer', 'hammer1', 'paper', 'wagon',
  'wireTick', 'wireTense', 'wireSnap', 'wireConnect', 'circuit', 'dial']);
const realSound = new MineSound();
const sound = new Proxy(realSound, {
  get(t, k) {
    const v = t[k];
    if (typeof v !== 'function') return v;
    return (...a) => { const g = guest(); if (g) { if (PERSONAL.has(k)) toGuest(g, { t: 'snd', n: k, a }); return undefined; } return v.apply(t, a); };
  },
});
const ui = new MineUI(sound);
const uiLog = ui.log.bind(ui);
ui.log = (x, c) => { const g = guest(); if (g) { toGuest(g, { t: 'log', x, c }); return; } uiLog(x, c); if (!ACT && isHost()) broadcast({ t: 'log', x, c }); };
function toGuest(g, m) { sendTo(g.slot, m); }
const A = await loadAssets((n, t) => { $('bootLoad').textContent = `loading the mine… ${n}/${t}`; }, MODELS);
const world = buildWorld(scene, A);
const grid = new Grid(scene);
const lights = new LightPool(scene, 6);
lights.sources.push(...world.lights);
const fx = new MineFX(scene, grid);
// what you stand on: the tunnel floor, the ground outside, or a floor or boardwalk in the old town
const floorY = (x, z) => (z < PZ ? 0 : floorH(x, z));
const wires = new Wires(scene, A, (x, z) => floorY(x, z) + 0.012);
const bodies = new Bodies(scene, A, grid, floorH, sound);
const cart = new Cart(scene, A, -12.3, 8.3);
const roof = new Roof(scene, A, grid, sound, fx, (key, cells, m) => onCollapse(key, cells, m));
// the timbering that came with the mine holds its sections
for (let n = 0; n <= 6; n++) roof.permanent(0, n ? PZ - 0.2 - n * 1.2 : PZ - 0.3);
// the cart cannot roll into rock: its inner stop is the first solid cell on the track
function cartLimit() {
  let k = 0;
  while (grid.isOpen(CI, k) && k < 200) k++;
  cart.zMin = Math.max(-12.3, PZ - k * S + 0.75);
  if (cart.z < cart.zMin) { cart.z = cart.zMin; cart.obj.position.z = cart.z; cart.v = 0; }
}
// a loose wire end never lies on the track (the cart hides it, the rails swallow it) or sunk in the floor:
// it is moved beside the rails, out of any rock, and lifted to the highest ground right around it
wires.settle = (p) => {
  const onTrack = (x, z) => Math.abs(x) < 0.75 && z < 9.3 && z > -13.3;
  if (onTrack(p.x, p.z)) {
    const side = Math.sign(p.x) || 1;
    for (const sx of [side, -side]) {
      const x = sx * 0.85, [gx, gz] = grid.collide(x, p.z, 0.15);
      if (!onTrack(gx, gz)) { p.x = gx; p.z = gz; break; }
    }
  }
  [p.x, p.z] = grid.collide(p.x, p.z, 0.15);
  let y = floorY(p.x, p.z);
  for (const [dx, dz] of [[0.15, 0], [-0.15, 0], [0, 0.15], [0, -0.15]]) y = Math.max(y, floorY(p.x + dx, p.z + dz));
  p.y = y + 0.035;
  return p;
};

// the lamp on your cap (a wide carbide flood) and a soft fill around you
const capLamp = new THREE.SpotLight(0xfff0d0, 0, 13, 0.85, 0.75, 1.5);
capLamp.position.set(0, 0.2, 0.05);      // a little above the eye, so the crags show their relief
capLamp.target.position.set(0, -0.6, -5);
camera.add(capLamp, capLamp.target);
const capFill = new THREE.PointLight(0xffe2b0, 0, 5, 2);
camera.add(capFill);
const handLight = new THREE.PointLight(0xffb35c, 0, 13, 1.5);
handLight.position.set(0.3, -0.3, -0.5);
camera.add(handLight);

// ---------------- models ----------------
const MAT = {
  wood: new THREE.MeshStandardMaterial({ color: 0x957352, roughness: 0.85 }),
  iron: new THREE.MeshStandardMaterial({ color: 0x4a4744, roughness: 0.5, metalness: 0.7 }),
  red: new THREE.MeshStandardMaterial({ color: 0xb8402c, roughness: 0.8 }),
};
function chargeModel(r) { return r?.great ? crateModel() : buildCharge(A, r || {}); }
// the mountain shot: a crate of sticks with a red label and the cap wires
function crateModel() {
  const g = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.3, 0.32).translate(0, 0.15, 0), MAT.wood); g.add(box);
  for (const y of [0.04, 0.26]) { const band = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.03, 0.33).translate(0, y, 0), MAT.iron); g.add(band); }
  const label = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.005).translate(0, 0.15, 0.162), MAT.red); g.add(label);
  for (let i = 0; i < 5; i++) { const s = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.2, 8), MAT.red); s.position.set(-0.14 + i * 0.07, 0.36, -0.06); g.add(s); }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
// the ore bucket: a tin pail with a wire bail, and the pieces in it showing over the rim
const TIN = new THREE.MeshStandardMaterial({ color: 0x8d8a84, roughness: 0.45, metalness: 0.75, side: THREE.DoubleSide });
const TIN_IN = new THREE.MeshStandardMaterial({ color: 0x3a3632, roughness: 0.8, metalness: 0.4 });
function bucketModel(b = []) {
  const g = new THREE.Group();
  const pail = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.24, 18, 1, true).translate(0, 0.12, 0), TIN); g.add(pail);
  const bottom = new THREE.Mesh(new THREE.CircleGeometry(0.11, 18).rotateX(-Math.PI / 2).translate(0, 0.004, 0), TIN_IN); g.add(bottom);
  for (const y of [0.24, 0.08]) { const hoop = new THREE.Mesh(new THREE.TorusGeometry(y > 0.2 ? 0.142 : 0.117, 0.006, 6, 24).rotateX(Math.PI / 2).translate(0, y, 0), MAT.iron); g.add(hoop); }
  const bail = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.004, 5, 20, Math.PI).translate(0, 0.24, 0), MAT.iron); bail.rotation.y = Math.PI / 2; bail.rotation.z = 0.25; g.add(bail);
  // the load: lumps in the colours of their ore, heaped from the bottom up
  b.forEach((o, n) => {
    const c = ORES[o]?.vein || [0.5, 0.42, 0.6];
    const lump = new THREE.Mesh(new THREE.IcosahedronGeometry(0.045 + (n % 2) * 0.01, 0), new THREE.MeshStandardMaterial({ color: new THREE.Color(c[0], c[1], c[2]), roughness: 0.7, metalness: ORES[o]?.metal || 0, flatShading: true }));
    const a = n * 2.4;
    lump.position.set(Math.cos(a) * 0.055 * (n ? 1 : 0.3), 0.06 + n * 0.038, Math.sin(a) * 0.055 * (n ? 1 : 0.3));
    lump.rotation.set(n, n * 2, 0);
    g.add(lump);
  });
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
// the hammer for yard jobs, in your right hand while you nail
const hammerView = new THREE.Group();
{
  const h = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.34, 8).translate(0, 0.17, 0), MAT.wood); hammerView.add(h);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.035, 0.035).translate(0.01, 0.34, 0), MAT.iron); hammerView.add(head);
  const claw = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.06, 5).rotateZ(Math.PI / 2 + 0.5).translate(-0.07, 0.355, 0), MAT.iron); hammerView.add(claw);
}
// the plunger box's timing: how far apart the charges on it go off (the current reaches them first)
const TIMING = [
  { name: 'together', short: 'TOGETHER', gap: 0.045 },
  { name: 'ripple ¼ s', short: 'RIPPLE ¼ S', gap: 0.25 },
  { name: 'ripple ½ s', short: 'RIPPLE ½ S', gap: 0.5 },
];
const DIAL_A = [0.9, 0, -0.9];          // the needle's angle on the dial face for each timing
const DIAL_FACE = new THREE.MeshStandardMaterial({ color: 0xe9dcc0, roughness: 0.7 });
const DIAL_RIM = new THREE.MeshStandardMaterial({ color: 0xc9a24a, roughness: 0.35, metalness: 0.9 });
const DIAL_NEEDLE = new THREE.MeshStandardMaterial({ color: 0x2a1c12, roughness: 0.6 });
function detModel() {
  const g = new THREE.Group();
  const b = A.clone('plunger') || new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.235, 0.2).translate(0, 0.117, 0), MAT.wood);
  g.add(b);
  const h = A.clone('plunger_handle') || new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.04, 0.04).translate(0, 0.52, 0), MAT.wood);
  h.name = 'handle'; g.add(h);
  // the timing dial on the front: a brass-rimmed paper face and a needle
  const dial = new THREE.Group();
  dial.position.set(0.065, 0.135, 0.103);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.008, 18).rotateX(Math.PI / 2), DIAL_RIM); dial.add(rim);
  const face = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.01, 18).rotateX(Math.PI / 2), DIAL_FACE); dial.add(face);
  for (const a of DIAL_A) { const t = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.009, 0.004).translate(0, 0.022, 0.006), DIAL_NEEDLE); t.rotation.z = a; dial.add(t); }
  const needle = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.026, 0.004).translate(0, 0.011, 0.008), DIAL_NEEDLE);
  needle.name = 'needle'; dial.add(needle);
  g.add(dial);
  return g;
}
function setDial(th) { const n = th.obj.getObjectByName('needle'); if (n) n.rotation.z = DIAL_A[th.tm || 0]; }
function itemModel(it) {
  switch (it.t) {
    case 'charge': return chargeModel(it.r);
    case 'coil': return A.clone('wire_coil') || new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.14, 12).rotateZ(Math.PI / 2), MAT.red);
    case 'det': return detModel();
    case 'splitter': return A.clone('wire_splitter') || new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.05, 0.11), MAT.wood);
    case 'bucket': return bucketModel(it.b || []);
    case 'timber': {
      const g = new THREE.Group();
      for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.09, 0.9), MAT.wood); b.position.set((i - 1) * 0.105, i === 1 ? 0.09 : 0.045, 0); b.rotation.y = (i - 1) * 0.05; g.add(b); }
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.15, 0.03), MAT.iron); strap.position.set(0, 0.07, 0.25); g.add(strap);
      return g;
    }
    case 'lantern': return A.clone('lantern') || new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.25, 8), MAT.iron);
  }
  return new THREE.Group();
}

// ---------------- state ----------------
let P = { pos: new THREE.Vector3(1.6, 0, 11.5), vy: 0, yaw: 0, pitch: -0.05, ground: true, bob: 0, stepD: 0, ko: 0, carry: null, push: null };
let inv = [null, null, null];
let active = 0;
let money = 40;
let played = 0;
let found = new Set();
let things = [];               // placed charges, plunger boxes, splitters, lanterns, and things lying about
let timers = [];
let shake = 0;
let booted = false, paused = true;
let unlocked = new Set();      // workbench parts stocked (module:id)
let benchOn = false, benchT = 0;
let debt = 0, rareSold = 0, wagon = null;   // the office's loan, rare finds sold (the licence), the copper on its way
let earned = 0, blasts = 0;                  // all the claim ever earned (the mountain shot is sold from GREAT_AT), charges fired
let ending = null;                           // the mountain coming down
let opening = null;                          // the opening film (v2.7)
const jobs = new Jobs(scene, sound, ui);
const bench = new Bench(scene, A, world.turntable, {
  money: () => money, spend: (v) => { money -= v; ui.money(money, true); }, give: (it) => give(it), free: () => inv.filter(x => !x).length, sound, ui,
  get unlocked() { return unlocked; }, close: () => closeBench(),
  rareSold: () => rareSold, wagon: () => wagon,
  // a co-op guest's bench asks the host (stocking and making spend the shared purse)
  get remote() { return isClient() ? (a, v) => send(Object.assign({ t: 'bench', a }, v)) : null; },
  orderWagon(key, cost, name) {
    if (isClient()) { send({ t: 'wagon', key, cost, name }); return true; }
    if (wagon || money < cost) { sound.deny(); return false; }
    money -= cost; ui.money(money, true); sound.coins();
    wagon = { key, t: 90, name };
    ui.log(`${name.toUpperCase()} ORDERED · THE WAGON COMES UP THE ROAD IN 90 S`, 'good');
    save();
    return true;
  },
});
// the plank you carry for a yard job, drawn in the view
const plankView = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 1.6), new THREE.MeshStandardMaterial({ color: 0xa5845c, roughness: 0.85 }));
plankView.position.set(0.22, -0.32, -0.75); plankView.rotation.set(0.15, 0.25, 0.1); plankView.visible = false;
camera.add(plankView);
hammerView.position.set(0.3, -0.42, -0.55); hammerView.visible = false;
camera.add(hammerView);
let hammerHit = 0;                          // the strike, played on your own screen
const keys = {};
// later() keeps whoever is acting (what a guest set going lands for that guest); laterW() is the mine's own
const later = (t, fn) => { const a = ACT; timers.push({ t, fn: a ? () => as(a, fn) : fn }); };
const laterW = (t, fn) => timers.push({ t, fn });
function as(a, fn, needAim = true) {
  if (a === ACT) return fn();
  if (!a || a.local) { const prev = ACT; ACT = a || null; try { return fn(); } finally { ACT = prev; } }
  const k = { P, inv, active, lay: wires.lay, carrying: jobs.carrying, nail: jobs.nail, aim, ACT };
  P = a.P; inv = a.inv; active = a.active; wires.lay = a.lay; jobs.carrying = a.carrying; jobs.nail = a.nail; jobs.dom = false; ACT = a;
  try { if (needAim) aim = target(); return fn(); }
  finally {
    if (jobs.nail && jobs.nail !== a.nail) a.nailK = (a.nailK || 0) + 1;
    a.inv = inv; a.active = active; a.lay = wires.lay; a.carrying = jobs.carrying; a.nail = jobs.nail; a.dirty = true;
    P = k.P; inv = k.inv; active = k.active; wires.lay = k.lay; jobs.carrying = k.carrying; jobs.nail = k.nail; jobs.dom = true; aim = k.aim; ACT = k.ACT;
  }
}
const bump = (v) => { if (!guest()) shake = Math.max(shake, v); };
const held = () => (active < 3 ? inv[active] : null);

// ---------------- inventory ----------------
function give(item, quiet) {
  let i = active < 3 && !inv[active] ? active : inv.indexOf(null);
  if (i < 0) return false;
  inv[i] = item;
  refreshView();
  return true;
}
function setActive(i) {
  if (i === active) return;
  if (P.carry && i !== 3) dropCarry(0.5);
  if (jobs.carrying && i !== 3) { jobs.carrying = false; ui.log('YOU PUT THE BOARD BACK ON THE PILE'); }
  if (P.push) P.push = null;
  active = i;
  refreshView();
}

// what you hold, drawn in the corner of the view
const view = new THREE.Group();
view.position.set(0.28, -0.27, -0.5);
camera.add(view);
let viewItem = null;
function refreshView() {
  if (guest()) return;
  ui.renderSlots(inv, active);
  const it = held();
  const key = it ? it.t + (it.name || '') + (it.t === 'bucket' ? (it.b || []).join('.') : '') : null;
  if (view.userData.key === key) return;
  view.userData.key = key;
  if (viewItem) view.remove(viewItem);
  viewItem = null;
  if (!it) return;
  const m = itemModel(it);
  m.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  const pose = {
    charge: [[0, -0.02, 0], [0.5, 0.2, -0.35], 1.1], coil: [[0, -0.02, 0], [0.1, 0.5, 0], 1.0], det: [[0, -0.16, -0.05], [0.1, 0.4, 0], 0.8],
    splitter: [[0, -0.05, 0], [0.4, 0.3, 0], 1.3], bucket: [[0.02, -0.2, 0.02], [0.35, 0.3, 0], 0.95], timber: [[-0.05, -0.12, -0.1], [0.2, 0.6, 0.1], 0.8], lantern: [[0, 0.15, -0.05], [0, 0.3, 0], 1.0],
  }[it.t] || [[0, 0, 0], [0, 0, 0], 1];   // by the kind of thing (it was looked up by kind + name, which a named charge never matched)
  m.position.set(...pose[0]); m.rotation.set(...pose[1]); m.scale.setScalar(pose[2] * (it.r?.great ? 0.45 : 1));
  viewItem = m;
  view.add(m);
}

// ---------------- placed things ----------------
function addThing(th) { things.push(th); scene.add(th.obj); th.obj.traverse(o => { o.userData.thing = th; if (o.isMesh) o.castShadow = true; }); return th; }
function removeThing(th) {
  scene.remove(th.obj);
  things = things.filter(x => x !== th);
  if (th.node) { if (wires.lay && wires.lay.wire.a === th.node.id) endLay(); wires.removeNode(th.node); }
  if (th.light) lights.sources = lights.sources.filter(s => s !== th.light);
}
const UP = new THREE.Vector3(0, 1, 0);
function placeCharge(p, n, r = null, id = null) {
  const obj = chargeModel(r);
  const c = p.clone().addScaledVector(n, n.y > 0.5 ? 0.07 : -0.04);
  obj.position.copy(c);
  obj.quaternion.setFromUnitVectors(UP, n);
  const at = c.clone().addScaledVector(n, 0.13);
  const foot = n.y > 0.5 ? p.clone().add(new THREE.Vector3(0, 0.012, 0.0)) : new THREE.Vector3(at.x + n.x * 0.15, 0.012, at.z + n.z * 0.15);
  if (n.y > 0.5) foot.y = floorY(foot.x, foot.z) + 0.012;
  const th = addThing({ kind: 'charge', obj, rec: r, p: p.clone(), n: n.clone(), center: c, r: 0.16 });
  th.node = wires.addNode('charge', at, foot, th, id);
  return th;
}
function placeDet(p, ry, id = null, tm = 0) {
  const obj = detModel();
  obj.position.copy(p); obj.rotation.y = ry;
  const local = (x, y, z) => new THREE.Vector3(x, y, z).applyAxisAngle(UP, ry).add(p);
  const th = addThing({ kind: 'det', obj, p: p.clone(), ry, center: local(0, 0.2, 0), r: 0.26, press: 0, tm: Math.max(0, Math.min(TIMING.length - 1, tm | 0)) });
  th.node = wires.addNode('det', local(0, 0.262, -0.06), local(0, 0.012, -0.22), th, id);
  setDial(th);
  return th;
}
function placeSplitter(p, ry, id = null) {
  const obj = A.clone('wire_splitter') || itemModel({ t: 'splitter' });
  obj.position.copy(p); obj.rotation.y = ry;
  const local = (x, y, z) => new THREE.Vector3(x, y, z).applyAxisAngle(UP, ry).add(p);
  const th = addThing({ kind: 'splitter', obj, p: p.clone(), ry, center: local(0, 0.05, 0), r: 0.14 });
  th.node = wires.addNode('splitter', local(0, 0.075, 0), local(0, 0.012, -0.1), th, id);
  return th;
}
function placeLantern(p) {
  const obj = A.clone('lantern') || itemModel({ t: 'lantern' });
  obj.position.copy(p);
  const light = { pos: p.clone().add(new THREE.Vector3(0, -0.215, 0)), color: 0xffb35c, intensity: 7, dist: 11, flick: Math.random() * 10 };
  lights.sources.push(light);
  return addThing({ kind: 'lantern', obj, p: p.clone(), center: p.clone().add(new THREE.Vector3(0, -0.2, 0)), r: 0.18, light });
}
function placeItem(item, p) {
  const obj = itemModel(item);
  obj.position.copy(p);
  if (item.t === 'charge') { obj.rotation.z = Math.PI / 2; obj.position.y += 0.015; }
  if (item.t === 'coil') obj.position.y += 0.1;
  if (item.t === 'lantern') obj.position.y += 0.36;
  obj.rotation.y = Math.random() * 6;
  return addThing({ kind: 'item', item, obj, p: p.clone(), center: obj.position.clone(), r: 0.2 });
}

// ---------------- aiming ----------------
const ray = new THREE.Raycaster();
function eyeDir() { const g = guest(); if (g) return g.dir.clone(); const d = new THREE.Vector3(); camera.getWorldDirection(d); return d; }
function eyePos() { const g = guest(); if (g) return g.eye.clone(); return camera.getWorldPosition(new THREE.Vector3()); }
// the first solid thing along the view: tunnel rock, the tunnel floor, or the yard ground
function aimSurface(maxT = REACH) {
  const o = eyePos(), d = eyeDir();
  if (o.z < PZ + 0.3 || o.z + d.z * maxT < PZ) {
    const h = grid.raycast(o, d, maxT);
    if (h && h.point.z < PZ) return h;
  }
  // the yard: march to the ground
  for (let t = 0.1; t <= maxT; t += 0.05) {
    const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
    if (z < PZ) return null;
    if (z > 12 && builtAt(x, z, y)) return null;          // a wall, a post or a barrel in the old town
    const f = floorH(x, z);
    if (y <= f) return { t, point: new THREE.Vector3(x, f, z), normal: UP.clone(), surface: 'ground' };
  }
  return null;
}
function boxHit(o, d, min, max) {
  let t0 = 0, t1 = REACH;
  for (const a of ['x', 'y', 'z']) {
    if (Math.abs(d[a]) < 1e-9) { if (o[a] < min[a] || o[a] > max[a]) return null; continue; }
    let ta = (min[a] - o[a]) / d[a], tb = (max[a] - o[a]) / d[a];
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
    if (t0 > t1) return null;
  }
  return t0;
}
const BENCH_BOX = () => [new THREE.Vector3(world.bench.pos.x - 0.45, 0, world.bench.pos.z - 1.02), new THREE.Vector3(world.bench.pos.x + 0.45, 1.25, world.bench.pos.z + 1.02)];
const COUNTER_BOX = () => [new THREE.Vector3(world.counter.pos.x - 0.45, 0, world.counter.pos.z - 1.02), new THREE.Vector3(world.counter.pos.x + 0.45, 1.25, world.counter.pos.z + 1.02)];
function target() {
  const o = eyePos(), d = eyeDir();
  const wall = aimSurface(REACH);
  const lim = wall ? wall.t + 0.12 : REACH;
  let best = null;
  const offer = (t, tg) => { if (t != null && t >= 0 && t <= lim && (!best || t < best.t)) best = Object.assign(tg, { t }); };
  const sph = (c, r) => { const oc = c.clone().sub(o), t = oc.dot(d); if (t < 0) return null; return oc.lengthSq() - t * t <= r * r ? t : null; };
  for (const th of things) offer(sph(th.center, th.r), { type: th.kind, th });
  for (const n of wires.nodes.values()) if (n.kind === 'end' || n.kind === 'splice') offer(sph(n.foot, 0.12), { type: 'end', node: n });
  const b = bodies.pick(o, d, lim);
  if (b) offer(b.t, { type: 'body', body: b.body });
  {
    const c = cart.pos;
    const rackT = boxHit(o, d, new THREE.Vector3(-0.35, c.y + 0.5, c.z - 0.78), new THREE.Vector3(0.35, c.y + 0.95, c.z - 0.55));
    const cartT = boxHit(o, d, new THREE.Vector3(-0.48, 0, c.z - 0.72), new THREE.Vector3(0.48, c.y + 0.9, c.z + 0.72));
    if (rackT != null) offer(rackT - 0.05, { type: 'rack' });
    if (cartT != null) offer(cartT, { type: 'cart' });
  }
  // support sets only take the aim when you hold timber (so they never hide a charge or a wire behind them)
  if (held()?.t === 'timber') for (const s of roof.sets) if (s.built < 4) offer(sph(s.p.clone().setY(1.2), 0.9), { type: 'support', set: s });
  // the bench and the counter give way to anything lying on them (an item left on top can still be picked up)
  const near = (t) => (t == null ? null : t + 0.3);
  const [bm, bx] = BENCH_BOX(); offer(near(boxHit(o, d, bm, bx)), { type: 'bench' });
  const [cm, cxx] = COUNTER_BOX(); offer(near(boxHit(o, d, cm, cxx)), { type: 'counter' });
  for (const j of jobs.targets()) offer(sph(j.c, j.r), { type: j.type, i: j.i });
  if (!best || best.type === 'body') {
    const w = wires.pick(o, d, lim);
    if (w && (!best || w.t < best.t - 0.15)) best = { type: 'wire', wire: w.wire, t: w.t };
  }
  return { tg: best, wall };
}

// ---------------- prompts ----------------
const K = (k) => `<kbd>${k}</kbd>`;
let aim = { tg: null, wall: null };
function promptFor() {
  const { tg, wall } = aim, it = held(), lay = wires.lay || (isClient() && me.lay ? { wire: { a: me.lay } } : null);
  const coil = it?.t === 'coil';
  if (P.push) return `${K('W')}${K('S')} roll the cart · ${K('E')} let go`;
  if (jobs.nail) {
    const n = jobs.nail, hold = n.hold >= 0;
    if (hold) return n.hold > 0.95 ? '<span class="bad">your arm is tiring · let go</span>' : `<span class="dim">raising the hammer… let go to strike</span>`;
    return `${K('Hold click')} raise the hammer, let go to strike <span class="dim">· nail ${n.n + 1} of 2 · ${n.set ? 'drive it home: a full swing' : 'a light tap sets it'}</span>`;
  }
  if (P.carry) {
    const name = P.carry.ore ? ORES[P.carry.ore].name : 'Stone';
    if (tg?.type === 'cart' || tg?.type === 'rack') return `${K('E')} drop it in the cart · ${K('Click')} throw`;
    if (tg?.type === 'counter') return `${K('E')} sell the ${name.toLowerCase()} · <span class="dim">$${P.carry.ore ? ORES[P.carry.ore].price : 0}</span>`;
    return `${K('Click')} throw · ${K('E')} put it down`;
  }
  // the ore bucket: scoop, tip into the cart, sell
  if (it?.t === 'bucket' && tg) {
    const nb = (it.b || []).length;
    if (tg.type === 'body') {
      if (!tg.body.ore) return `<span class="dim">plain stone stays out of the bucket ·</span> ${K('4')} <span class="dim">carry it by hand</span>`;
      if (nb >= BUCKET) return '<span class="bad">the bucket is full</span> <span class="dim">· tip it into the cart or sell it</span>';
      return `${K('E')} scoop the ${ORES[tg.body.ore].name.toLowerCase()} into the bucket <span class="dim">(${nb}/${BUCKET})</span>`;
    }
    if ((tg.type === 'cart' || tg.type === 'rack') && nb) return `${K('E')} tip the bucket into the cart <span class="dim">(${nb} ${nb === 1 ? 'piece' : 'pieces'})</span>`;
    if (tg.type === 'counter' && nb) return `${K('E')} the assay office <span class="dim">· sell the bucket, $${bucketValue(it)}</span>`;
  }
  if (tg) {
    const nodeOf = tg.th?.node || tg.node;
    if (coil && nodeOf) {
      if (lay) {
        if (nodeOf.id === lay.wire.a) return `<span class="dim">laying from here…</span>`;
        if (!wires.free(nodeOf)) return `<span class="bad">no free terminal here</span>`;
        const rc = myReach();
        if (rc && !rc.ok) return `<span class="bad">too far · needs ${rc.need.toFixed(1)} m, ${it.m.toFixed(1)} m on the coil</span>`;
        return `${K('Click')} ${{ charge: 'chain the wire to this charge', det: 'connect to the plunger box', splitter: 'connect to the splitter', end: 'join the wires', splice: 'join the wires' }[nodeOf.kind]}${rc ? ` <span class="dim">· ${rc.need.toFixed(1)} m</span>` : ''}`;
      }
      if (wires.free(nodeOf)) return `${K('Click')} ${nodeOf.kind === 'end' ? 'splice a new wire on' : 'clip the wire on'}`;
    }
    switch (tg.type) {
      case 'support': if (tg.set.built >= 4) return '<span class="dim">a finished support set · the roof here is safe</span>';
        return it?.t === 'timber' ? `${K('Click')} raise the next timber <span class="dim">(${tg.set.built} of 4 up)</span>` : `<span class="dim">a support set, ${tg.set.built} of 4 timbers up · bring timber</span>`;
      case 'det': {
        const n = circuit?.box === tg.th.node ? circuit.list.length : wires.paths(tg.th.node).length;
        const tm = `${K('R')} timing: ${TIMING[tg.th.tm || 0].name}`;
        if (!n) return `<span class="bad">no charge wired to this box</span> · ${tm} · ${K('Q')} pick it up`;
        return `${K('E')} fire <span class="dim">(${n} ${n === 1 ? 'charge' : 'charges'})</span> · ${tm} · ${K('Q')} pick it up`;
      }
      case 'charge': {
        const k = circuit?.live ? circuit.list.findIndex(c => c.node === tg.th.node) : -1;
        const where = k >= 0 ? `fires ${k + 1} of ${circuit.list.length}` : wires.wiresOf(tg.th.node).length ? 'its wire reaches no plunger box' : 'not wired';
        return `${K('Q')} take the charge back <span class="dim">· ${where}</span>`;
      }
      case 'splitter': return `${K('Q')} pick up the splitter`;
      case 'lantern': return `${K('Q')} take the lantern down`;
      case 'item': return `${K('E')} pick up the ${(tg.th.item.t === 'coil' ? `wire coil (${tg.th.item.m.toFixed(1)} m)` : ITEM_NAME[tg.th.item.t]).toLowerCase()}`;
      case 'end': return `${K('E')} reel in this wire${coil ? '' : ' · hold a coil and click to splice on'}`;
      case 'wire': return `${K('E')} reel in this wire <span class="dim">(${wires.length(tg.wire).toFixed(1)} m)</span>`;
      case 'body': {
        const name = tg.body.ore ? `${ORES[tg.body.ore].name} · $${ORES[tg.body.ore].price}` : 'a stone';
        return `${K('E')} carry ${tg.body.ore ? 'the ' : ''}${name}`;
      }
      case 'rack': if (it?.t === 'charge') return `${K('E')} put the charge on the rack <span class="dim">(${cart.rack.length}/6)</span>`;
        if (cart.rack.length) return `${K('E')} take a charge from the rack <span class="dim">(${cart.rack.length})</span>`;
        // fall through to the cart
      case 'cart': if (it?.t === 'charge') return `${K('E')} put the charge on the rack <span class="dim">(${cart.rack.length}/6)</span>`;
        return active === 3 ? `${K('E')} take the cart's handle${cart.load.length ? ` <span class="dim">· ${cart.load.length} pieces aboard</span>` : ''}` : `${K('4')} empty hands to push the cart`;
      case 'bench': return `${K('E')} open the workbench`;
      case 'counter': return `${K('E')} the assay office`;
      case 'pile': return jobs.carrying ? '<span class="dim">you have a board · lay it on the frame</span>' : `${K('E')} take a board <span class="dim">(${jobs.left()} still to go)</span>`;
      case 'board': return jobs.job.state[tg.i] ? `${K('E')} nail this board down` : jobs.carrying ? `${K('E')} lay the board here` : '<span class="dim">fetch a board from the pile</span>';
    }
  }
  if (it) {
    const w = wall;
    switch (it.t) {
      case 'charge': if (w && w.surface !== 'ground') return `${K('Click')} set the charge${w.surface === 'wall' && grid.ore[grid.idx(w.i, w.k)] && grid.yld[grid.idx(w.i, w.k)] ? ` <span class="dim">· ${ORES[grid.ore[grid.idx(w.i, w.k)]].name.toLowerCase()} here</span>` : ''}`;
        return w ? '<span class="dim">set it in the rock, inside the tunnel</span>' : '';
      case 'det': return w && (w.surface === 'floor' || w.surface === 'ground') ? `${K('Click')} set the plunger box down` : '';
      case 'splitter': return w && (w.surface === 'floor' || w.surface === 'ground') ? `${K('Click')} set the splitter down` : '';
      case 'lantern': return w ? `${K('Click')} ${w.surface === 'wall' ? 'hang the lantern' : 'set the lantern down'}` : '';
      case 'timber': return w?.surface === 'floor' ? `${K('Click')} set out a support set here <span class="dim">(${it.n} pieces)</span>` : w ? '<span class="dim">timber goes on the tunnel floor</span>' : '';
      case 'bucket': { const nb = (it.b || []).length; return nb ? `<span class="dim">${nb} of ${BUCKET} in the bucket ·</span> ${K('G')} <span class="dim">tips it out here</span>` : '<span class="dim">look at a piece of ore to scoop it up</span>'; }
      case 'coil': if (lay) return `<span class="dim">laying wire…</span> ${K('Right-click')} drop the end here`;
        return '<span class="dim">look at a charge or a plunger box to clip on</span>';
    }
  }
  return '';
}

// ---------------- actions ----------------
function feetPoint() { return new THREE.Vector3(P.pos.x, floorY(P.pos.x, P.pos.z) + 0.012, P.pos.z); }
function endLay() { const e = wires.end(feetPoint()); if (e) { sound.wireClip(); ui.log('THE WIRE ENDS HERE'); } }

function primary() {
  const { tg, wall } = aim, it = held();
  if (jobs.nail) { jobs.press(); return; }      // the hammer goes up; the blow lands when the button is let go
  if (P.push) return;
  if (P.carry) { throwCarry(); return; }
  if (!it) return;
  if (it.t === 'bucket') { if (tg?.type === 'body') scoop(it, tg.body); return; }
  // wire first: clicking a node with a coil
  if (it.t === 'coil') {
    const node = tg?.th?.node || tg?.node;
    if (!node) return;
    if (wires.lay) {
      const r = wires.connect(node);
      if (r === 'short') { ui.log('NOT ENOUGH WIRE ON THE COIL TO REACH', 'bad'); sound.deny(); return; }
      if (!r) { sound.deny(); return; }
      sound.wireConnect(node.kind === 'det' ? 'det' : node.kind === 'charge' ? 'clip' : 'join');
      // does the circuit now reach a plunger box with charges on it? say how many it fires
      const box = liveBox(node.id);
      const n = box ? wires.paths(box).length : 0;
      if (box && n) {
        later(0.2, () => sound.circuit(n));
        ui.log(`CIRCUIT CLOSED · ${n} ${n === 1 ? 'CHARGE' : 'CHARGES'} ON THE PLUNGER BOX${r === 'chain' ? ' · KEEP LAYING' : ''}`, 'good');
      } else if (r === 'chain') ui.log('CHAINED ON · KEEP LAYING');
      else ui.log(node.kind === 'det' ? 'ON THE PLUNGER BOX · NO CHARGE ON THIS WIRE YET' : 'WIRES JOINED', node.kind === 'det' ? '' : 'good');
      if (it.m <= 0.01) spendCoil();
      return;
    }
    if (!wires.free(node)) { ui.log('NO FREE TERMINAL THERE', 'bad'); sound.deny(); return; }
    if (it.m < 0.5) { ui.log('THE COIL IS EMPTY', 'bad'); return; }
    if (wires.start(node, it)) { sound.wireConnect(node.kind === 'charge' ? 'clip' : node.kind === 'det' ? 'det' : 'join'); ui.log(node.kind === 'splice' ? 'SPLICED ON · WALK TO LAY THE WIRE' : 'CLIPPED ON · WALK TO LAY THE WIRE'); }
    return;
  }
  if (it.t === 'timber') {
    let set = tg?.type === 'support' && tg.set.built < 4 ? tg.set : null;
    if (!set) {
      if (!wall || wall.surface !== 'floor') return;
      set = roof.addSet(wall.point, Math.round(P.yaw / (Math.PI / 2)) * (Math.PI / 2));
    }
    const done = roof.raise(set);
    if (--it.n <= 0) inv[active] = null;
    refreshView();
    if (done) { ui.log('SUPPORT SET FINISHED · THE ROOF HERE IS SAFE', 'good'); save(); }
    return;
  }
  if (!wall) return;
  const p = wall.point;
  if (it.t === 'charge') {
    if (wall.surface === 'ground') { ui.log('SET CHARGES IN THE ROCK, INSIDE THE TUNNEL', 'bad'); return; }
    if (it.r?.great && PZ - p.z < GREAT_DEPTH) { ui.log(`THE MOUNTAIN SHOT GOES DEEP · AT LEAST ${GREAT_DEPTH} M IN (HERE ${Math.max(0, Math.floor(PZ - p.z))} M)`, 'bad'); sound.deny(); return; }
    placeCharge(p, wall.normal, it.r || null);
    inv[active] = null; refreshView();
    sound.thud(0.5);
    return;
  }
  if (it.t === 'det' || it.t === 'splitter') {
    if (wall.surface !== 'floor' && wall.surface !== 'ground') return;
    const e = eyePos(), ry = Math.atan2(-(e.x - p.x), -(e.z - p.z));
    if (it.t === 'det') placeDet(p, ry); else placeSplitter(p, ry);
    inv[active] = null; refreshView();
    sound.thud(0.7);
    return;
  }
  if (it.t === 'lantern') {
    const q = wall.surface === 'wall' ? p.clone().addScaledVector(wall.normal, 0.16).setY(Math.min(TH - 0.35, Math.max(1.5, p.y + 0.3))) : p.clone().setY(p.y + 0.36);
    placeLantern(q);
    inv[active] = null; refreshView();
    sound.clack(0.6);
  }
}
function secondary() {
  if (wires.lay) { endLay(); return; }
  // right-click (or R) on a plunger box turns its timing dial
  const tg = aim.tg;
  if (tg?.type === 'det' && tg.th && !(tg.th.press > 0)) {
    tg.th.tm = ((tg.th.tm || 0) + 1) % TIMING.length;
    setDial(tg.th);
    sound.dial();
    ui.log(`TIMING: ${TIMING[tg.th.tm].short}`);
    save();
  }
}
// the plunger box a node's circuit reaches (the first found), or null
function liveBox(id) {
  for (const nid of wires.component(id).nodes) { const n = wires.nodes.get(nid); if (n?.kind === 'det') return n; }
  return null;
}
// a hammer blow landed (kind: tap / weak / hard / over, judged on the swinger's screen)
function strikeResult(r, kind) {
  if (!r) return;
  sound.nail(r === 'bent' ? 'bend' : r === 'dent' ? 'dent' : kind);
  if (r === 'nailed' || r === 'next') bump(0.03);
  if (r === 'nailed') {
    if (jobs.done()) {
      const def = jobs.job.def;
      jobs.clear();
      jobs.cd = JOB_REST;
      earn(def.pay, `JOB DONE · ${def.name.toUpperCase()} · $${def.pay} · NO MORE WORK FOR A WHILE`);
    } else ui.log(`BOARD NAILED DOWN · ${jobs.left()} TO GO`);
  } else if (r === 'next') ui.log('ONE NAIL HOME · NOW THE OTHER END');
  else if (r === 'bent') ui.log('THE NAIL BENT · TAP A NEW ONE GENTLY FIRST TO SET IT', 'bad');
  else if (r === 'dent') ui.log('HELD TOO LONG · THE HAMMER GLANCED OFF', 'bad');
}
// your own blow: the button is let go
function releaseHammer() {
  const kind = jobs.release();
  if (!kind) return;
  hammerHit = 1;
  if (!isClient()) { as(LOCAL, () => strikeResult(jobs.strike(kind), kind)); return; }
  jobs.strike(kind);                              // your own nail moves at once; the host sends the sound and the board
  send({ t: 'strike', k: kind });
}

function spendCoil() {
  const i = inv.findIndex(x => x && x.t === 'coil' && x.m <= 0.01);
  if (i >= 0) { inv[i] = null; refreshView(); }
}

// ---------------- the ore bucket ----------------
const bucketValue = (bk) => (bk.b || []).reduce((s, o) => s + (ORES[o]?.price || 0), 0);
function scoop(bk, b) {
  if (!b || b.held || !b.ore) { if (b && !b.ore) ui.log('ONLY ORE GOES IN THE BUCKET · CARRY STONE BY HAND'); return; }
  bk.b = bk.b || [];
  if (bk.b.length >= BUCKET) { ui.log('THE BUCKET IS FULL', 'bad'); sound.deny(); return; }
  if (b.cart >= 0) cart.release(b);
  bodies.remove(b);
  bk.b.push(b.ore);
  sound.bucket(bk.b.length);
  refreshView();
  if (bk.b.length >= BUCKET) ui.log('THE BUCKET IS FULL · TIP IT IN THE CART OR SELL IT');
}
// everything in the bucket comes out: into the cart (cart = true) or onto the floor in front of you
function tipBucket(bk, intoCart) {
  const list = bk.b || [];
  if (!list.length) return 0;
  const d = eyeDir(); d.y = 0; d.normalize();
  let spilled = 0;
  for (const o of list) {
    const at = intoCart ? cart.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.3, 1.0, (Math.random() - 0.5) * 0.5))
      : P.pos.clone().addScaledVector(d, 0.55).add(new THREE.Vector3((Math.random() - 0.5) * 0.2, 0.7, (Math.random() - 0.5) * 0.2));
    const b = bodies.spawn(ORES[o].model, o, at, intoCart ? new THREE.Vector3() : d.clone().multiplyScalar(1 + Math.random()).add(new THREE.Vector3(0, 0.5, 0)));
    if (intoCart && !cart.take(b)) spilled++;
  }
  const n = list.length;
  bk.b = [];
  sound.bucket('tip');
  refreshView();
  if (spilled) ui.log('THE CART IS FULL · THE REST SPILLED', 'bad');
  return n;
}

function spawnOre(o, p, v) {
  const b = bodies.spawn(ORES[o].model, o, p, v);
  if (ORES[o].find) { ui.log(`A RARE FIND · ${ORES[o].name.toUpperCase()} · $${ORES[o].price}`, 'good'); found.add(o); sound.coins(); return b; }
  if (!found.has(o)) { found.add(o); ui.log(`FOUND ${ORES[o].name.toUpperCase()} · $${ORES[o].price} A PIECE`, 'good'); }
  return b;
}

function interact() {
  const { tg } = aim, it = held();
  if (P.push) { P.push = null; return; }
  if (P.carry) {
    if (tg?.type === 'cart' || tg?.type === 'rack') { const b = P.carry; P.carry = null; b.held = false; if (!cart.take(b)) { b.p.copy(cart.pos).add(new THREE.Vector3(0, 1.2, 0)); ui.log('THE CART IS FULL', 'bad'); } else sound.thud(0.5); return; }
    if (tg?.type === 'counter') { openStore(); return; }
    dropCarry(1); return;
  }
  if (!tg) return;
  // with the bucket in hand: E scoops ore, and tips the load into the cart
  if (it?.t === 'bucket') {
    if (tg.type === 'body') { scoop(it, tg.body); return; }
    if ((tg.type === 'cart' || tg.type === 'rack') && it.b?.length) { const n = tipBucket(it, true); ui.log(`TIPPED ${n} ${n === 1 ? 'PIECE' : 'PIECES'} INTO THE CART`); return; }
  }
  switch (tg.type) {
    case 'det': return fire(tg.th);
    case 'bench': return openBench();
    case 'counter': return openStore();
    case 'pile': {
      if (jobs.carrying) return;
      if (active !== 3) setActive(3);
      if (jobs.pickPlank()) ui.log('A BOARD · LAY IT ON THE FRAME');
      return;
    }
    case 'board': {
      if (!jobs.lay(tg.i)) { ui.log('FETCH A BOARD FROM THE PILE FIRST', 'bad'); sound.deny(); }
      return;
    }
    case 'item': {
      if (!give(tg.th.item)) { ui.log('NO FREE SLOT', 'bad'); sound.deny(); return; }
      removeThing(tg.th); sound.clack(0.5); return;
    }
    case 'end': case 'wire': {
      const w = tg.wire || wires.wiresOf(tg.node)[0];
      if (!w) return;
      if (wires.lay && wires.lay.wire === w) return;
      const m = wires.reel(w);
      if (it?.t === 'coil') it.m += m;
      else if (!give({ t: 'coil', m }, true)) { ui.log('NO FREE SLOT FOR THE WIRE · IT IS LEFT IN A HEAP', 'bad'); placeItem({ t: 'coil', m }, feetPoint()); }
      sound.reel(); ui.log(`REELED IN ${m.toFixed(1)} M OF WIRE`);
      refreshView();
      return;
    }
    case 'body': {
      if (tg.body.held) return;            // someone else has it
      if (active !== 3) { setActive(3); }
      const b = tg.body;
      if (b.cart >= 0) cart.release(b);
      b.held = true; P.carry = b; b.sleep = 0;
      sound.clack(0.4);
      return;
    }
    case 'rack': case 'cart': {
      if (it?.t === 'charge') {
        if (it.r?.great) { ui.log('THE CRATE IS TOO BIG FOR THE RACK · CARRY IT IN', 'bad'); return; }
        if (cart.rackAdd(it.r || null, () => chargeModel(it.r))) { inv[active] = null; refreshView(); sound.clack(0.5); } else ui.log('THE RACK IS FULL', 'bad');
        return;
      }
      if (tg.type === 'rack' && cart.rack.length) {
        const rec = cart.rackTake();
        if (!give({ t: 'charge', r: rec, name: nameOf(rec || {}) })) { cart.rackAdd(rec, () => chargeModel(rec)); ui.log('NO FREE SLOT', 'bad'); }
        return;
      }
      if (active !== 3) { ui.log('EMPTY HANDS (4) TO PUSH THE CART'); return; }
      P.push = { side: Math.sign(P.pos.z - cart.z) || 1 };
      return;
    }
  }
}

function pickUp() {
  const { tg } = aim;
  if (!tg || !tg.th) return;
  const th = tg.th;
  const item = th.kind === 'charge' ? { t: 'charge', r: th.rec, name: nameOf(th.rec || {}) } : th.kind === 'det' ? { t: 'det' } : th.kind === 'splitter' ? { t: 'splitter' } : th.kind === 'lantern' ? { t: 'lantern' } : th.kind === 'item' ? th.item : null;
  if (!item) return;
  if (!give(item, true)) { ui.log('NO FREE SLOT', 'bad'); sound.deny(); return; }
  removeThing(th);
  sound.clack(0.5);
}

function putDown() {
  const it = held();
  if (!it) return;
  // a bucket with ore in it is tipped out first; G again puts the empty bucket down
  if (it.t === 'bucket' && it.b?.length) { const n = tipBucket(it, false); ui.log(`TIPPED OUT ${n} ${n === 1 ? 'PIECE' : 'PIECES'}`); return; }
  if (wires.lay && wires.lay.coil === it) endLay();
  const d = eyeDir(); d.y = 0; d.normalize();
  const p = P.pos.clone().addScaledVector(d, 0.6);
  [p.x, p.z] = grid.collide(p.x, p.z, 0.15);
  p.y = floorY(p.x, p.z);
  const e = eyePos(), ry = Math.atan2(-(e.x - p.x), -(e.z - p.z));
  if (it.t === 'det') placeDet(p, ry);
  else if (it.t === 'splitter') placeSplitter(p, ry);
  else if (it.t === 'lantern') placeLantern(p.clone().setY(p.y + 0.36));
  else placeItem(it, p);
  inv[active] = null; refreshView();
  sound.thud(0.4);
}

function throwCarry() {
  const b = P.carry; if (!b) return;
  P.carry = null; b.held = false; b.sleep = 0;
  b.v.copy(eyeDir()).multiplyScalar(7.5).add(new THREE.Vector3(0, 1.2, 0));
}
function dropCarry(f) {
  const b = P.carry; if (!b) return;
  P.carry = null; b.held = false; b.sleep = 0;
  b.v.copy(eyeDir()).multiplyScalar(f);
}

// ---------------- firing ----------------
// The handle goes down, and the current runs out along the wires as a crackling spark: each charge goes off when
// it reaches it (plus its own fuse), nearest first, spaced by the box's timing dial.
const SPARK_AT = 0.12;                                        // the rack reaches the bottom of the box
const sparkSpeed = (list) => Math.max(14, Math.max(...list.map(c => c.len)) / 1.8);   // never more than ~2 s down the wire
function fire(th) {
  if (th.press > 0) return;
  th.press = 0.35;
  sound.plunger();
  const list = wires.paths(th.node);
  if (!list.length) { later(0.15, () => { sound.dud(); ui.log('THE HANDLE GOES DOWN… NOTHING IS WIRED TO IT', 'bad'); }); return; }
  if (isHost()) broadcast({ t: 'fire', id: th.node.id });
  const speed = sparkSpeed(list), gap = TIMING[th.tm || 0].gap;
  laterW(SPARK_AT, () => runSparks(list, speed));
  const volley = { dmg: new Map(), broke: 0, left: list.length };
  list.forEach((c, i) => {
    const rec = c.node.ref.rec || {};
    const s = rec.great ? { misfire: 0, delay: 0.6 } : stats(rec);
    const arrive = SPARK_AT + c.len / speed;
    // a black fuse sometimes fails: the spark fizzles at the cap and the charge stays in the rock, to be fired again
    if (Math.random() < s.misfire) {
      volley.left--;
      laterW(arrive, () => { fx.sparks(c.node.at, 12); fx.puff(c.node.at, 4, 0.15); ui.log('A CHARGE MISFIRED · IT IS STILL IN THE ROCK', 'bad'); });
      return;
    }
    laterW(arrive + i * gap + s.delay, () => explode(c.node.ref, volley));
  });
  // every charge misfired: the volley is over when the last spark has fizzled
  if (!volley.left) laterW(SPARK_AT + Math.max(...list.map(c => c.len)) / speed + 0.3, () => volleyDone(volley));
}
// ---- the circuit you look at ----
// Look at any part of a circuit (a charge, a wire, a splice, the box) and all of it lights up: warm if it reaches
// a plunger box, cold if it does not. A brass tag over each charge gives its place in the firing order.
const tagMats = new Map();
function tagMat(n) {
  if (!tagMats.has(n)) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = '#2a1c12'; g.beginPath(); g.arc(32, 32, 30, 0, 7); g.fill();
    g.fillStyle = '#e3bf63'; g.beginPath(); g.arc(32, 32, 25, 0, 7); g.fill();
    g.strokeStyle = 'rgba(80,50,20,.6)'; g.lineWidth = 2; g.beginPath(); g.arc(32, 32, 20, 0, 7); g.stroke();
    g.fillStyle = '#2a1c12'; g.font = 'bold 30px Georgia, "Times New Roman", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(n), 32, 34);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    tagMats.set(n, new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
  }
  return tagMats.get(n);
}
const tags = [];
let circuit = null, circuitT = 0;           // { set, live, box, list } of the circuit you look at
function circuitView(dt) {
  if ((circuitT -= dt) <= 0) {
    circuitT = 0.1;
    const tg = aim.tg, coil = held()?.t === 'coil';
    let id = tg?.th?.node?.id ?? tg?.node?.id ?? (tg?.type === 'wire' ? tg.wire.a : null);
    if (id == null && coil) id = wires.lay ? wires.lay.wire.a : (isClient() && me.lay ? me.lay : null);
    circuit = null;
    if (id != null && wires.nodes.has(id) && !benchOn) {
      const own = wires.nodes.get(id), comp = wires.component(id);
      if (comp.wires.size || own.kind === 'det') {
        let box = own.kind === 'det' ? own : null;
        if (!box) for (const nid of comp.nodes) { const n = wires.nodes.get(nid); if (n?.kind === 'det') { box = n; break; } }
        circuit = { set: comp.wires, live: !!box, box, list: box ? wires.paths(box) : [] };
      }
    }
    // the tags
    const L = circuit?.live ? circuit.list : [];
    while (tags.length < L.length) { const s = new THREE.Sprite(tagMat(1)); s.renderOrder = 12; s.scale.setScalar(0.12); s.visible = false; scene.add(s); tags.push(s); }
    tags.forEach((s, i) => {
      const th = i < L.length ? L[i].node.ref : null;
      s.visible = !!th;
      if (!th) return;
      if (s.material !== tagMat(i + 1)) s.material = tagMat(i + 1);
      s.position.copy(th.center).addScaledVector(th.n || UP, 0.24).add(new THREE.Vector3(0, 0.08, 0));
    });
    // the ghost line while you lay wire
    const r = myReach();
    wires.preview(r ? r.pts : null, r?.ok);
  }
  wires.glow(circuit ? circuit.set : null, circuit?.live, clock.elapsedTime);
}
// a blast's pressure wave: the view widens for a moment (degrees of field of view), more the closer and bigger
let punch = 0;
function kick(dist, power) { punch = Math.max(punch, Math.min(7, (3 + 2 * Math.log2(1 + power)) * 6 / (6 + dist))); }
// the sparks running along the wires (everyone sees their own; they are only for the eye and the ear)
let sparks = [], fizzT = 0;
const sparkLight = new THREE.PointLight(0xffc27a, 0, 3.2, 1.6);
scene.add(sparkLight);
function runSparks(list, speed) {
  for (const c of list) {
    const cum = [0];
    for (let i = 1; i < c.pts.length; i++) cum.push(cum[i - 1] + c.pts[i].distanceTo(c.pts[i - 1]));
    sparks.push({ pts: c.pts, cum, len: c.len, s: 0, speed });
  }
}
function sparkAt(k, s) {
  let i = 1;
  while (i < k.cum.length - 1 && k.cum[i] < s) i++;
  const a = k.pts[i - 1], b = k.pts[i], seg = k.cum[i] - k.cum[i - 1];
  return a.clone().lerp(b, seg > 1e-6 ? Math.max(0, Math.min(1, (s - k.cum[i - 1]) / seg)) : 1);
}
function sparkStep(dt) {
  let head = null;
  for (const k of sparks) {
    const s0 = k.s;
    k.s = Math.min(k.len, k.s + k.speed * dt);
    // a few points along the stretch covered this frame, so a fast spark leaves a solid line of fire
    for (let j = 1; j <= 3; j++) fx.trail(sparkAt(k, s0 + (k.s - s0) * j / 3));
    if (!head) head = sparkAt(k, k.s);
  }
  sparks = sparks.filter(k => k.s < k.len);
  sparkLight.intensity = head ? 2.2 + Math.random() * 1.6 : 0;
  if (head) sparkLight.position.copy(head).setY(head.y + 0.1);
  if (sparks.length && (fizzT -= dt) <= 0) { fizzT = 0.05 + Math.random() * 0.04; sound.fizz(); }
}

function explode(th, volley) {
  if (!th || th.gone) { if (volley && --volley.left === 0) volleyDone(volley); return; }
  th.gone = true;
  const p = th.center.clone(), n = th.n.clone();
  removeThing(th);
  blasts++;
  // the mountain shot: the end of the claim
  if (th.rec?.great) { startEnding(p); if (volley && --volley.left === 0) volleyDone(volley); return; }
  const S_ = stats(th.rec || {}), power = S_.power;
  fx.blast(p, n, power, S_.dust);
  const e = eyePos(), dist = e.distanceTo(p);
  sound.blast(dist, power, p.z < PZ);
  shake = Math.max(shake, Math.min(1.2, 3.5 / (1 + dist * 0.6)));
  kick(dist, power);
  // the rock: damage falls off with distance, and charges fired together add up
  const R = S_.radius, PW = 2.2;
  if (isHost()) broadcast({ t: 'boom', p: [p.x, p.y, p.z], n: [n.x, n.y, n.z], pw: power, du: S_.dust, R });
  const broken = [];
  for (let k = -4; k <= 4; k++) for (let i = -4; i <= 4; i++) {
    const ii = ci(p.x) + i, kk = ck(p.z) + k;
    if (!grid.inside(ii, kk)) continue;
    const j = grid.idx(ii, kk);
    if (grid.open[j]) continue;
    const d = Math.hypot(cx(ii) - p.x, cz(kk) - p.z);
    if (d > R) continue;
    const dmg = PW * power * (1 - d / R);
    const tot = (volley.dmg.get(j) || 0) + dmg;
    volley.dmg.set(j, tot);
    if (tot >= grid.hp[j]) broken.push([ii, kk, j]);
  }
  for (const [ii, kk, j] of broken) {
    grid.open[j] = 1;
    const c = new THREE.Vector3(cx(ii), 0, cz(kk));
    const away = c.clone().sub(p).setY(0).normalize();
    const v = () => away.clone().multiplyScalar(1.5 + Math.random() * 3.5).add(new THREE.Vector3((Math.random() - 0.5) * 2, 1 + Math.random() * 2.5, (Math.random() - 0.5) * 2));
    const at = () => c.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.5, 0.4 + Math.random() * 1.8, (Math.random() - 0.5) * 0.5));
    if (grid.ore[j] && grid.yld[j]) for (let q = 0; q < grid.yld[j]; q++) spawnOre(grid.ore[j], at(), v());
    // now and then something rare comes out of the rock, more often the deeper you go (never from fill)
    if (!grid.fill[j] && Math.random() < 0.012 + kk * 0.0004) spawnOre(rareFind(), at(), v());
    grid.ore[j] = 0; grid.yld[j] = 0;
    // the broken block comes out as rubble: a few stones and often a bigger lump
    const stones = 2 + (Math.random() < 0.5 ? 1 : 0);
    for (let q = 0; q < stones; q++) bodies.spawn(STONES[Math.floor(Math.random() * 2)], 0, at(), v());
    if (Math.random() < 0.32) bodies.spawn(Math.random() < 0.5 ? 'rock_medium_a' : 'rock_medium_b', 0, at(), v().multiplyScalar(0.5));
    fx.puff(c.clone().setY(0.8 + Math.random()), 5, 0.5);
  }
  volley.broke += broken.length;
  if (broken.length) { grid.rebuild(); cartLimit(); }
  const down = roof.onBlast(p, power, R, broken);
  if (down) ui.log(down > 1 ? `${down} SUPPORT SETS BLOWN DOWN` : 'A SUPPORT SET WAS BLOWN DOWN', 'bad');
  bodies.wake(p, 3);
  for (const b of bodies.list) {
    if (b.held || b.cart >= 0) continue;
    const d = b.p.distanceTo(p);
    if (d < 3) b.v.add(b.p.clone().sub(p).normalize().multiplyScalar((3 - d) * 2.2));
  }
  // wires close by are cut; other charges close by go off too; lanterns close by fall
  const cuts = wires.cut(p, 1.25 * Math.max(1, R / 1.9));
  if (cuts) { ui.log(cuts > 1 ? `${cuts} WIRES CUT BY THE BLAST` : 'A WIRE WAS CUT BY THE BLAST', 'bad'); }
  for (const o of [...things]) {
    if (o.gone) continue;
    const d = o.center.distanceTo(p);
    if (o.kind === 'charge' && d < 1.1 * Math.max(1, R / 1.9) * Math.max(0.35, 1 - 0.18 * stats(o.rec || {}).safety)) { volley.left++; later(0.04 + Math.random() * 0.05, () => explode(o, volley)); }
    else if (o.kind === 'lantern' && d < 1.8) { removeThing(o); placeItem({ t: 'lantern' }, new THREE.Vector3(o.p.x, floorY(o.p.x, o.p.z), o.p.z)); }
    else if (o.kind === 'splitter' && d < 1.0) { removeThing(o); }
  }
  // you
  if (dist < 2.3 * Math.max(1, R / 1.9) && !P.ko) knockDown();
  if (--volley.left === 0) volleyDone(volley);
}
// weighted: the cheaper finds turn up more often
const FIND_W = [[8, 5], [9, 2], [10, 5], [11, 3], [12, 4], [13, 6], [14, 2]];
function rareFind() {
  let r = Math.random() * FIND_W.reduce((s, w) => s + w[1], 0);
  for (const [id, w] of FIND_W) if ((r -= w) < 0) return id;
  return 13;
}
function volleyDone(v) {
  if (v.broke) ui.log(`ROCK BROKEN · ${v.broke} ${v.broke === 1 ? 'BLOCK' : 'BLOCKS'}`, 'good');
  else ui.log('THE ROCK HELD · SET MORE STICKS CLOSE TOGETHER ON ONE WIRE', 'bad');
  save();
}

function knockDown(title = 'Knocked down by the blast', sub = 'You come to by the office…') {
  P.ko = 3.2;
  $('ko').querySelector('b').textContent = title; $('ko').querySelector('span').textContent = sub;
  $('ko').classList.remove('hidden');
  if (wires.lay) endLay();
  if (P.carry) dropCarry(0);
  P.push = null;
}

// ---------------- the assay office ----------------
function storeState() {
  const near = cart.z > 5.2;
  const stone = cart.load.filter(b => !b.ore).length;
  const co = P.carry?.ore ? ORES[P.carry.ore] : null;
  const carried = P.carry ? { name: co ? co.name : 'Stone (worth nothing)', price: co ? co.price : 0, col: co?.vein || null, find: !!co?.find } : null;
  const free = inv.filter(x => !x).length;
  const kinds = (t) => inv.filter(x => x && x.t === t).length;
  // the fullest bucket in your pockets
  const bk = inv.filter(x => x?.t === 'bucket' && x.b?.length).sort((a, b) => b.b.length - a.b.length)[0];
  const what = bk ? [...new Set(bk.b)].map(o => ORES[o].name.toLowerCase()).join(', ') : '';
  return {
    money, carried, free, jobCd: jobs.cd,
    bucket: bk ? { n: bk.b.length, value: bucketValue(bk), what } : null,
    cart: isClient() ? Object.assign({ near }, cartInfo) : { near, n: cart.load.length, stone, value: cart.value() },
    prices: ORES.slice(1).map(o => ({ name: o.name, price: o.price, known: found.has(o.id), col: o.vein || null, find: !!o.find })),
    items: SHOP.filter(s => !s.great || earned >= GREAT_AT).map(s => ({ key: s.key, name: s.name, sub: s.sub, cost: s.cost, icon: ICONS[s.icon], great: !!s.great, have: s.great ? 0 : kinds(s.item().t) })),
    note: storeNote,
    debt, jobs: JOBS,
    job: jobs.job ? { name: jobs.job.def.name, boards: jobs.job.def.boards, pay: jobs.job.def.pay, left: jobs.left() } : null,
  };
}
let storeNote = '';
const storeH = {
  sellHand() {
    const b = P.carry; if (!b) return;
    const v = b.ore ? ORES[b.ore].price : 0;
    P.carry = null; bodies.remove(b);
    earn(v, b.ore ? `SOLD ${ORES[b.ore].name.toUpperCase()} · $${v}` : 'THE ASSAYER TOSSES THE STONE AWAY');
    soldFinds([b]);
    renderStore();
  },
  sellBucket() {
    const bk = inv.filter(x => x?.t === 'bucket' && x.b?.length).sort((a, b) => b.b.length - a.b.length)[0];
    if (!bk) return;
    const v = bucketValue(bk), list = bk.b.map(o => ({ ore: o }));
    bk.b = [];
    refreshView();
    earn(v, `SOLD THE BUCKET · ${list.length} ${list.length === 1 ? 'PIECE' : 'PIECES'} · $${v}`);
    soldFinds(list);
    renderStore();
  },
  sellCart() {
    const load = cart.unload();
    const v = load.reduce((s, b) => s + (b.ore ? ORES[b.ore].price : 0), 0);
    for (const b of load) bodies.remove(b);
    earn(v, `SOLD THE CART'S LOAD · ${load.filter(b => b.ore).length} PIECES · $${v}`);
    soldFinds(load);
    renderStore();
  },
  job(id) {
    if (id) {
      if (jobs.cd > 0 || jobs.job) { sound.deny(); storeNote = 'No work on the board just now. Come back after a spell in the mine.'; renderStore(); return; }
      jobs.take(id); storeNote = 'The boards are stacked by the frame, left of the office. Bring empty hands; the hammer is there.';
    }
    else { jobs.clear(); storeNote = 'Job given up. The boards you laid stay where they are.'; }
    save(); renderStore();
  },
  loan(v) {
    if (debt > 0) return;
    debt = Math.round(v * 1.1);
    money += v; ui.money(money, true); ui.debt(debt); sound.coins();
    ui.log(`BORROWED $${v} · YOU OWE THE OFFICE $${debt}`, 'good');
    save(); renderStore();
  },
  pay() {
    const p = Math.min(Math.floor(money), Math.ceil(debt));
    if (p <= 0) return;
    money -= p; debt = Math.max(0, debt - p);
    ui.money(money, true); ui.debt(debt);
    ui.log(debt > 0 ? `PAID $${p} · $${Math.ceil(debt)} STILL OWED` : 'THE LOAN IS PAID OFF', 'good');
    save(); renderStore();
  },
  buy(key) {
    const s = SHOP.find(x => x.key === key);
    if (!s || money < s.cost) { sound.deny(); return; }
    // no free pocket: no sale (it used to wait on the counter, where it could not be picked up again)
    if (!(active < 3 && !inv[active]) && inv.indexOf(null) < 0) {
      sound.deny();
      storeNote = `Your pockets are full. Put something down first (G), then buy the ${s.name.toLowerCase()}.`;
      ui.log('NO FREE SLOT · PUT SOMETHING DOWN FIRST', 'bad');
      renderStore(); return;
    }
    money -= s.cost;
    give(s.item(), false);
    storeNote = `${s.name} — in your pocket.`;
    sound.coins();
    ui.money(money, true);
    renderStore();
  },
};
// rare finds sold count toward the licence for the best parts at the workbench
function soldFinds(list) {
  const n = list.filter(b => b.ore && ORES[b.ore].find).length;
  if (!n) return;
  if (!rareSold) { ui.log('THE OFFICE GRANTS YOU A LICENCE · THE BEST PARTS ARE ON THE BENCH NOW', 'good'); }
  rareSold += n;
}
function earn(v, text) {
  if (v > 0) {
    const before = earned;
    earned += v;
    if (before < GREAT_AT && earned >= GREAT_AT) laterW(2.5, () => ui.log('THE OFFICE WILL SELL YOU THE MOUNTAIN SHOT NOW', 'good'));
  }
  // while a loan is open, the office takes 30% of every dollar earned
  if (debt > 0 && v > 0) {
    const cut = Math.min(debt, Math.round(v * 0.3));
    debt -= cut; v -= cut; ui.debt(debt);
    text += ` · $${cut} TO THE LOAN`;
    if (debt <= 0) later(1.2, () => ui.log('THE LOAN IS PAID OFF', 'good'));
  }
  money += v;
  ui.money(money, v > 0);
  if (v > 0) sound.coins();
  as(null, () => ui.log(text, v > 0 ? 'good' : ''));     // the whole crew hears of money
  save();
}
// ---------------- the workbench ----------------
function openBench() {
  { const g = guest(); if (g) { toGuest(g, { t: 'open', w: 'bench' }); return; } }
  benchOn = true; bench.open = true;
  $('bench').classList.remove('hidden');
  $('hud').classList.add('benching');
  bench.select(null);
  document.exitPointerLock?.();
}
function closeBench() {
  benchOn = false; bench.open = false;
  bench.select(null);
  $('bench').classList.add('hidden');
  $('hud').classList.remove('benching');
  canvas.style.cursor = '';
  canvas.requestPointerLock?.();
}
// a co-op guest's ledger asks the host
const storeC = {};
for (const k of ['sellHand', 'sellBucket', 'sellCart', 'buy', 'job', 'loan', 'pay']) storeC[k] = (v) => { send({ t: 'store', a: k, v }); sound.paper(); };
function renderStore() { ui.renderStore(storeState(), isClient() ? storeC : storeH); }
function openStore() {
  { const g = guest(); if (g) { toGuest(g, { t: 'open', w: 'store' }); return; } }
  storeNote = '';
  ui.showStore(true);
  renderStore();
  document.exitPointerLock?.();
  sound.paper();
}
function closeStore() { ui.showStore(false); canvas.requestPointerLock?.(); }
$('storeClose').onclick = closeStore;

// ---------------- input ----------------
addEventListener('keydown', (e) => {
  if (opening?.on) { if (['Space', 'Enter', 'Escape'].includes(e.code) && !e.repeat) { opening.skip(); e.preventDefault(); } return; }
  if (!booted || (ending && !ending.done)) return;
  if (e.code === 'Escape') { if (ui.storeOpen) { closeStore(); e.preventDefault(); } else if (benchOn) { closeBench(); e.preventDefault(); } return; }
  if (benchOn) { if (!e.repeat && bench.key(e)) e.preventDefault(); return; }
  if (ui.storeOpen || ui.menuOpen || paused) return;
  keys[e.code] = true;
  if (e.repeat) return;
  if (P.ko) return;
  if (e.code === 'Digit1') setActive(0);
  if (e.code === 'Digit2') setActive(1);
  if (e.code === 'Digit3') setActive(2);
  if (e.code === 'Digit4') setActive(3);
  if (e.code === 'KeyE') doAct('interact');
  if (e.code === 'KeyQ') doAct('pickUp');
  if (e.code === 'KeyG') doAct('putDown');
  if (e.code === 'KeyR') doAct('secondary');
  if (e.code === 'Space' && P.ground && !P.push) { P.vy = 4.2; P.ground = false; }
  if (e.code === 'Tab') e.preventDefault();
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
canvas.addEventListener('mousedown', (e) => {
  if (benchOn) { if (e.button === 0) bench.pointer(e, 'down', camera, canvas); return; }
  if (!booted || ui.storeOpen || ui.menuOpen || (ending && !ending.done) || opening?.on) return;
  if (document.pointerLockElement !== canvas) { canvas.requestPointerLock?.(); return; }
  if (P.ko) return;
  if (e.button === 0) doAct('primary');
  if (e.button === 2) doAct('secondary');
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('wheel', (e) => {
  if (!booted || paused || ui.storeOpen || benchOn) return;
  setActive((active + (e.deltaY > 0 ? 1 : 3)) % 4);
}, { passive: true });
addEventListener('mouseup', (e) => {
  if (benchOn && e.button === 0) { bench.pointer(e, 'up', camera, canvas); return; }
  if (e.button === 0 && jobs.nail && jobs.nail.hold >= 0) releaseHammer();
});
addEventListener('mousemove', (e) => {
  if (benchOn) { bench.pointer(e, 'move', camera, canvas); return; }
  if (document.pointerLockElement !== canvas || P.ko) return;
  const s = 0.0022 * ui.settings.sens;
  P.yaw -= e.movementX * s;
  P.pitch = Math.max(-1.45, Math.min(1.45, P.pitch - e.movementY * s));
});
document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  if (!booted || (ending && !ending.done) || opening?.on) return;
  if (locked) { paused = false; ui.showMenu(false); }
  else if (!ui.storeOpen && !benchOn) { paused = true; ui.showMenu(true); for (const k in keys) keys[k] = false; }
});
ui.bindMenu({
  resume: () => { ui.showMenu(false); canvas.requestPointerLock?.(); },
  save: () => save(),
  // during the first shift "start over" only starts the shift over: your own claim is not touched
  restart: () => { if (shift) { skipSave = true; location.reload(); return; } try { localStorage.removeItem(SAVE_KEY); } catch { /* */ } skipSave = true; location.reload(); },
  apply: applySettings,
});
// view distance: how far the camera draws and how thick the haze is in the yard
// (v2.7: the valley is far bigger now, with mountains all round, so the haze is thinner and the camera sees further)
const VIEW = { near: { far: 160, fog: 0.016 }, mid: { far: 420, fog: 0.009 }, far: { far: 700, fog: 0.0055 } };
const SHAKE = { off: 0, half: 0.5, full: 1 };
let fogBase = 0.0055, shakeK = 1;
const gfx = {};            // what was applied last, so a slider only redoes its own part
function applySettings() {
  const s = ui.settings;
  realSound.setLevels(s);
  // resolution (Ultra may go a little sharper than the usual cap on a high-density screen)
  const pr = Math.min(devicePixelRatio, s.quality === 'ultra' ? 2 : 1.75) * s.res;
  if (gfx.pr !== pr) { gfx.pr = pr; renderer.setPixelRatio(pr); resize(); }
  // shadows: off, low (hard-edged, small map), high (soft, as before), ultra (soft, big map)
  if (gfx.sq !== s.shadowQ) {
    gfx.sq = s.shadowQ;
    const on = s.shadowQ !== 'off';
    renderer.shadowMap.enabled = on;
    world.sun.castShadow = on;
    renderer.shadowMap.type = s.shadowQ === 'low' ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    const n = s.shadowQ === 'ultra' ? 4096 : s.shadowQ === 'low' ? 1024 : 2048;
    if (world.sun.shadow.mapSize.x !== n) { world.sun.shadow.mapSize.set(n, n); if (world.sun.shadow.map) { world.sun.shadow.map.dispose(); world.sun.shadow.map = null; } }
    scene.traverse(o => { if (o.material) for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.needsUpdate = true; });
  }
  if (gfx.lamps !== s.lamps) { gfx.lamps = s.lamps; lights.resize(s.lamps); }
  fx.detail = s.fxq === 'light' ? 0.5 : 1;
  const v = VIEW[s.view] || VIEW.far;
  fogBase = v.fog;
  camera.far = v.far;
  camera.fov = s.fov; camera.updateProjectionMatrix();
  shakeK = SHAKE[s.shake] ?? 1;
}

// ---------------- the player ----------------
function solidStatic(x, z, r) {
  const boxes = [BENCH_BOX(), COUNTER_BOX()];
  if (!P.push) boxes.push([new THREE.Vector3(-0.5, 0, cart.z - 0.75), new THREE.Vector3(0.5, 1, cart.z + 0.75)]);
  for (const [mn, mx] of boxes) if (x > mn.x - r && x < mx.x + r && z > mn.z - r && z < mx.z + r) return true;
  return false;
}
// if the cart ends up over you (it rolled into you, a friend pushed it, you let go of the handle), step out
// to the nearest clear spot beside or behind it. The yard side of the cart is always open: it came from there.
function clearOfCart() {
  const r = 0.3, e = 0.04, x = P.pos.x, z = P.pos.z;
  if (P.push || x <= -0.5 - r || x >= 0.5 + r || z <= cart.z - 0.75 - r || z >= cart.z + 0.75 + r) return;
  const spots = [[x, cart.z + 0.75 + r + e], [x, cart.z - 0.75 - r - e], [-0.5 - r - e, z], [0.5 + r + e, z]]
    .sort((a, b) => Math.hypot(a[0] - x, a[1] - z) - Math.hypot(b[0] - x, b[1] - z));
  let to = [Math.max(-0.4, Math.min(0.4, x)), cart.z + 0.75 + r + e];
  for (const [ax, az] of spots) {
    if (solidStatic(ax, az, r)) continue;
    const [gx, gz] = grid.collide(ax, az, r);
    if (Math.abs(gx - ax) > 0.01 || Math.abs(gz - az) > 0.01) continue;
    to = [ax, az]; break;
  }
  P.pos.x = to[0]; P.pos.z = to[1];
  P.pos.y = Math.max(P.pos.y, floorY(P.pos.x, P.pos.z));
}
// never stay inside rock or outside the fence: inside, step to the nearest open cell; outside, back to the yard.
// (A collapse over you, a save from an older version or a shove could leave you there, and from inside the rock
// the push-out could walk you on through it, out of the mine.)
const YARD_SPOT = new THREE.Vector3(1.6, 0, 9.5);
function unstick() {
  const x = P.pos.x, z = P.pos.z;
  if (z >= PZ) {
    if (!inFence(x, z) || (z < 1.6 && P.pos.y > 1.5)) { P.pos.copy(YARD_SPOT).setY(floorY(YARD_SPOT.x, YARD_SPOT.z)); P.vy = 0; }
    return;
  }
  if (!grid.solidAt(x, z) && P.pos.y < TH) return;
  const i0 = ci(x), k0 = ck(z);
  let best = null, bd = Infinity;
  for (let k = Math.max(0, k0 - 8); k <= k0 + 8; k++) for (let i = i0 - 8; i <= i0 + 8; i++) {
    if (!grid.isOpen(i, k)) continue;
    const d = Math.hypot(cx(i) - x, cz(k) - z);
    if (d < bd) { bd = d; best = [cx(i), cz(k)]; }
  }
  if (best) { P.pos.x = best[0]; P.pos.z = best[1]; P.pos.y = Math.min(P.pos.y, 0.05); }
  else { P.pos.copy(YARD_SPOT).setY(floorY(YARD_SPOT.x, YARD_SPOT.z)); }
  P.vy = 0;
}
let myPush = 0;
function movePlayer(dt) {
  myPush = 0;
  if (P.ko) return;
  clearOfCart();
  const run = keys.ShiftLeft || keys.ShiftRight;
  const f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0), s = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  myPush = 0;
  if (P.push) {
    const fz = -Math.cos(P.yaw);
    myPush = f * Math.sign(fz || 1);       // the cart rolls in step(), with every pusher's push added up
    P.pos.z = cart.z + P.push.side * 1.0;
    P.pos.x += (Math.max(-0.5, Math.min(0.5, P.pos.x)) - P.pos.x) * Math.min(1, dt * 6);
    // never let the cart shove its pusher into the rock: stop at the wall, and let go if you are already in it
    if (myPush * P.push.side > 0 && grid.solidAt(P.pos.x, P.pos.z + P.push.side * 0.45)) { myPush = 0; if (cart.v * P.push.side > 0) cart.v = 0; }
    if (grid.solidAt(P.pos.x, P.pos.z + P.push.side * 0.25)) { P.push = null; clearOfCart(); return; }
    P.pos.y = floorY(P.pos.x, P.pos.z);
    if (Math.abs(cart.v) > 0.2) { P.stepD += Math.abs(cart.v) * dt; if (P.stepD > 0.8) { P.stepD = 0; sound.step(false); } P.bob += dt * 8; }
    return;
  }
  const sp = (run ? 5.4 : 3.3) * (P.carry ? 0.85 : 1);
  const fx_ = -Math.sin(P.yaw), fz = -Math.cos(P.yaw);
  let vx = (fx_ * f + -fz * s), vz = (fz * f + fx_ * s);
  const l = Math.hypot(vx, vz);
  if (l > 0) { vx = vx / l * sp; vz = vz / l * sp; }
  const r = 0.3;
  const tryMove = (nx, nz) => {
    if (solidStatic(nx, nz, r)) return false;
    if (nz > PZ - 0.2) {
      // the fence nobody sees: the yard, the old town and the slopes just round them
      if (!inFence(nx, nz) && inFence(P.pos.x, P.pos.z)) return false;
      // ground steeper than about 48 degrees cannot be climbed (it used to be any slope at all, a step at a time,
      // which let you walk up the cliff and over the tunnels)
      const dd = Math.hypot(nx - P.pos.x, nz - P.pos.z), g1 = groundH(nx, nz);
      if (dd > 1e-6 && g1 - groundH(P.pos.x, P.pos.z) > dd * 1.1 && g1 > P.pos.y + 0.02) return false;
      if (floorH(nx, nz) > P.pos.y + 0.45) return false;
    }
    return true;
  };
  let nx = P.pos.x + vx * dt, nz = P.pos.z + vz * dt;
  if (!tryMove(nx, P.pos.z)) nx = P.pos.x;
  if (!tryMove(nx, nz)) nz = P.pos.z;
  if (nz > PZ - 0.5) [nx, nz] = pushOut(nx, nz, r);      // walls, posts, boulders and trees
  [nx, nz] = grid.collide(nx, nz, r);
  P.pos.x = nx; P.pos.z = nz;
  unstick();
  // gravity
  P.vy -= 12 * dt;
  P.pos.y += P.vy * dt;
  const fy = floorY(P.pos.x, P.pos.z);
  if (P.pos.y <= fy) { if (!P.ground && P.vy < -3) sound.step(true); P.pos.y = fy; P.vy = 0; P.ground = true; } else if (P.pos.y > fy + 0.05) P.ground = false;
  if (P.pos.z < PZ && P.pos.y + 1.62 > TH - 0.1) { P.pos.y = TH - 1.72; P.vy = Math.min(0, P.vy); }
  if (l > 0 && P.ground) {
    P.bob += dt * (run ? 11 : 8);
    P.stepD += sp * dt;
    if (P.stepD > (run ? 0.95 : 0.75)) { P.stepD = 0; sound.step(run); }
  }
}

// ---------------- save ----------------
let skipSave = false, pendingSave = false;
const r3 = (v) => [+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)];
function thingsJSON() {
  const r = r3;
  return things.filter(t => !t.gone).map(t => t.kind === 'charge' ? { k: 'charge', id: t.node.id, rec: t.rec, p: r(t.p), n: r(t.n) }
    : t.kind === 'det' ? { k: 'det', id: t.node.id, p: r(t.p), ry: t.ry, tm: t.tm || 0 }
    : t.kind === 'splitter' ? { k: 'splitter', id: t.node.id, p: r(t.p), ry: t.ry }
    : t.kind === 'lantern' ? { k: 'lantern', p: r(t.p) }
    : { k: 'item', item: t.item, p: r(t.p) });
}
function placeThings(list) {
  const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
  for (const t of list || []) {
    if (t.k === 'charge') placeCharge(V(t.p), V(t.n), t.rec || null, t.id);
    else if (t.k === 'det') placeDet(V(t.p), t.ry, t.id, t.tm || 0);
    else if (t.k === 'splitter') placeSplitter(V(t.p), t.ry, t.id);
    else if (t.k === 'lantern') placeLantern(V(t.p));
    else if (t.k === 'item') placeItem(t.item, V(t.p));
  }
}
function snapshot() {
  const r = r3;
  return {
    v: 1, money, played, found: [...found], inv, active, unlocked: [...unlocked], recipe: bench.recipe,
    debt, rareSold, wagon, job: jobs.toJSON(), jobCd: Math.ceil(jobs.cd), earned, blasts,
    player: { p: r(P.pos), yaw: +P.yaw.toFixed(3) },
    grid: grid.toJSON(),
    things: thingsJSON(),
    wires: wires.toJSON(),
    roof: roof.toJSON(),
    bodies: bodies.toJSON(),
    cart: cart.toJSON(),
  };
}
function save() {
  if (skipSave || !booted || isClient()) return;
  if (guest()) { pendingSave = true; return; }   // acting for a guest: their pockets are swapped in right now
  if (wires.lay) return;                 // half-laid wire: wait for the next save
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(snapshot())); } catch { /* full or private */ }
}
function restore(d) {
  const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
  money = d.money ?? 40; played = d.played || 0; found = new Set(d.found || []);
  // a claim saved before v2.6 may still have a pick: it becomes an empty ore bucket (there are no picks now)
  const noPick = (x) => (x?.t === 'pick' ? { t: 'bucket', b: [] } : x);
  inv = (d.inv || [null, null, null]).slice(0, 3).map(noPick); active = d.active ?? 0;
  for (const t of d.things || []) if (t.k === 'item') t.item = noPick(t.item);
  jobs.cd = d.jobCd || 0;
  if (d.player) { P.pos.copy(V(d.player.p)); P.yaw = d.player.yaw || 0; }
  grid.load(d.grid);
  placeThings(d.things);
  wires.load(d.wires);
  roof.load(d.roof);
  bodies.load(d.bodies);
  if (d.cart) {
    cart.z = d.cart.z; cart.obj.position.z = cart.z;
    for (const [m, o] of d.cart.load || []) { const b = bodies.spawn(m, o, cart.pos.clone()); cart.take(b); }
    for (const rec of d.cart.rack || []) cart.rackAdd(rec, () => chargeModel(rec));
  }
  cartLimit();
  if (d.unlocked) unlocked = new Set(d.unlocked);
  debt = d.debt || 0; rareSold = d.rareSold || 0; wagon = d.wagon || null; earned = d.earned ?? (d.money || 0); blasts = d.blasts || 0;
  ui.debt(debt);
  if (d.job) jobs.take(d.job.id, d.job.state);
  if (d.recipe) { bench.recipe = Object.assign(bench.recipe, d.recipe); bench.rebuild();
  }
}
// ---------------- the first shift ----------------
let shift = null;
function startShift() {
  shift = new FirstShift({
    scene, crew, ui, groundH, wires, bodies, cart, spawnOre,
    P: () => P, things: () => things, inv: () => inv, blasts: () => blasts, earned: () => earned,
    give: (it) => give(it), drop: (it) => placeItem(it, feetPoint()),
    finish: () => {
      markShiftDone();
      skipSave = true;
      const f = $('fade'); f.style.transition = 'opacity 1.8s'; f.style.opacity = '1';
      setTimeout(() => location.reload(), 2200);
    },
  });
  shift.start();
}
// ---------------- the opening film (v2.7) ----------------
function playOpening(after) {
  document.exitPointerLock?.();
  opening = new Opening({
    scene, camera, crew, A, fx, sound: realSound, lights, floorH, chargeModel,
    shake: (v) => { shake = Math.max(shake, v); },
    flash: () => { const f = $('fade'); f.style.opacity = '0.85'; setTimeout(() => { f.style.opacity = '0'; }, 90); },
    done: () => { opening = null; for (const k in keys) keys[k] = false; after?.(); },
  });
  $('filmSkip').onclick = () => opening?.skip();
  opening.start();
}
// a new claim: a plain stick, a 25 m coil and a plunger box (dynamite only), and $40
const plainStick = () => ({ t: 'charge', r: Object.assign({}, PLAIN), name: nameOf(PLAIN) });
function newMine() {
  inv = [plainStick(), { t: 'coil', m: 25 }, { t: 'det' }];
  active = 0; money = 40;
}
setInterval(() => { if (booted && !paused) save(); }, 30000);
addEventListener('pagehide', save);
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });

// ---------------- boot ----------------
let saved = null, bootGo = null;
try { saved = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch { saved = null; }
{
  const box = $('bootBtns');
  const btn = (text, cls, fn, sub) => {
    const b = document.createElement('button');
    b.className = 'pbtn ' + cls; b.textContent = text; b.onclick = fn;
    box.appendChild(b);
    if (sub) { const s = document.createElement('div'); s.className = 'sub'; s.textContent = sub; box.appendChild(s); }
  };
  // film: play the opening first (the HUD and the mouse wait until it is over or skipped), then `then()`
  const go = (fresh, film = false, then = null) => {
    if (fresh) { try { localStorage.removeItem(SAVE_KEY); } catch { /* */ } }
    sound.start();
    applySettings();
    $('boot').classList.add('gone');
    booted = true;
    paused = false;
    ui.money(money);
    refreshView();
    const begin = () => { $('hud').classList.remove('hidden'); canvas.requestPointerLock?.(); then?.(); };
    if (film) playOpening(begin); else begin();
  };
  bootGo = go;
  if (!shiftDone()) {
    // the first shift: everyone works it once, in a fresh mine that is never saved (your own claim waits untouched).
    // The opening film comes first.
    newMine();
    for (let i = CI - 1; i <= CI + 1; i++) { const j = grid.idx(i, 14); grid.ore[j] = 3; grid.yld[j] = 2; }   // copper at the face
    grid.rebuild();
    btn('Work your first shift', 'big', () => { skipSave = true; go(false, true, startShift); }, 'a short film, then a shift with Hale, the foreman · about four minutes · everyone works it once');
    document.querySelector('#boot .bjoin')?.classList.add('hidden');
  } else if (saved && saved.v === 1) {
    restore(saved);
    btn('Continue', 'big', () => go(false), `$${Math.floor(saved.money)} in the purse · ${Math.round(saved.played / 60)} min worked`);
    btn('Watch the opening film', 'ghost', () => go(false, true));
    btn('Start the mine over', 'ghost', () => { try { localStorage.removeItem(SAVE_KEY); } catch { /* */ } location.reload(); });
  } else {
    newMine();
    btn('Go up to the mine', 'big', () => go(true));
    btn('Watch the opening film', 'ghost', () => go(true, true));
  }
  $('bootLoad').textContent = A.count ? '' : 'models could not load: plain shapes';
}
applySettings();
ui.money(money);
ui.renderSlots(inv, active);

// ---------------- the loop ----------------
const clock = new THREE.Clock();
let promptT = 0, whereKey = '';
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, clock.getDelta());
  const film = (ending && !ending.done) || !!opening?.on;
  // in co-op the mine keeps going while you are in a menu (the others are still working)
  if (booted && !film && (online() || (!paused && !ui.storeOpen && !benchOn))) step(dt);
  if (ending && !ending.done) endingStep(dt);
  if (opening?.on) {
    opening.update(dt);
    shake *= Math.pow(0.02, dt);
    const ins = smooth(PZ + 1.5, PZ - 5, camera.position.z);
    sound.setInside(ins); sound.update(dt);
  }
  if (booted) netTick(dt);
  render(dt);
}
// the wire being laid by whoever is acting
function layStep() {
  if (held() !== wires.lay.coil) { endLay(); return; }
  const e = eyePos(), d = eyeDir();
  const right = new THREE.Vector3().crossVectors(d, UP).normalize();
  const hand = e.clone().addScaledVector(right, 0.25).addScaledVector(d, 0.4).add(new THREE.Vector3(0, -0.35, 0));
  const coilLeft = wires.lay.coil.m;
  const r = wires.update(feetPoint(), hand);
  if (r === 'tick') { if (coilLeft < 3) sound.wireTense(coilLeft); else if (Math.random() < 0.5) sound.wireTick(); }
  if (r === 'empty') { ui.log('THE COIL IS EMPTY · THE END LIES ON THE FLOOR', 'bad'); spendCoil(); sound.wireSnap(); }
}
// what the wire you lay would need to reach a terminal: { node, pts, need, ok } or null
function reachOf(node, last, m) {
  if (!node || !last) return null;
  const need = last.distanceTo(node.foot) + node.foot.distanceTo(node.at);
  return { node, pts: [last.clone().setY(last.y + 0.01), node.foot.clone().setY(node.foot.y + 0.01), node.at], need, ok: need <= m + 0.6 };
}
// your own laying: the last point on the floor (a guest finds it in the host's copy of the wires)
function myLayEnd() {
  if (wires.lay) return wires.lay.wire.pts[wires.lay.wire.pts.length - 1];
  if (isClient() && me.lay) { const w = wires.wires.find(x => x.a === me.lay && x.b == null); if (w) return w.pts[w.pts.length - 1]; }
  return null;
}
function myReach() {
  const it = held(), last = myLayEnd(), tg = aim.tg;
  if (it?.t !== 'coil' || !last || !tg) return null;
  const node = tg.th?.node || tg.node;
  const start = wires.lay ? wires.lay.wire.a : me.lay;
  if (!node || node.id === start || !wires.free(node)) return null;
  return reachOf(node, last, it.m);
}
function step(dt) {
  const host = !isClient();
  if (host) played += dt;
  for (const t of [...timers]) { t.t -= dt; if (t.t <= 0) { timers = timers.filter(x => x !== t); t.fn(); } }
  if (pendingSave) { pendingSave = false; save(); }
  if (P.ko) {
    P.ko -= dt;
    if (P.ko <= 0) { P.ko = 0; $('ko').classList.add('hidden'); P.pos.set(1.6, 0, 9.5); P.yaw = 0; P.pitch = 0; }
  }
  movePlayer(dt);
  if (!jobs.job) jobs.carrying = false;
  // the guests' wires, carried rocks and nails (the host works them)
  let push = myPush;
  if (host) for (const g of guests.values()) {
    if (g.lay) as(g, layStep, false);
    if (g.P.carry) { g.P.carry.p.copy(g.eye).addScaledVector(g.dir, 0.7).add(new THREE.Vector3(0, -0.22, 0)); g.P.carry.obj.position.copy(g.P.carry.p); }
    if (!jobs.job) { if (g.carrying || g.nail) g.dirty = true; g.carrying = false; g.nail = null; }
    else if (g.nail && g.eye.distanceTo(jobs.boardPos(g.nail.i)) > 3.2) { g.nail = null; g.dirty = true; }
    if (g.P.push) push += g.pushIn;
  }
  // the wire being laid
  if (wires.lay) layStep(); else if (!isClient() || !me.lay) wires.update(null, null);
  // carried rock floats in front of you
  if (P.carry) {
    const e = eyePos(), d = eyeDir();
    P.carry.p.copy(e).addScaledVector(d, 0.7).add(new THREE.Vector3(0, -0.22, 0));
    P.carry.obj.position.copy(P.carry.p);
  }
  if (host) {
    cart.update(dt, Math.max(-1, Math.min(1, push)), sound);
    bodies.update(dt, cart);
  } else mirrorStep(dt);
  roofStep(dt);
  // the copper wagon coming up the road
  if (wagon && host) {
    wagon.t -= dt;
    if (wagon.t <= 0) {
      unlocked.add(wagon.key);
      sound.wagon();
      fx.puff(new THREE.Vector3(world.bench.pos.x + 1.2, 0.4, world.bench.pos.z + 2.5), 14, 0.6);
      ui.log(`THE WAGON IS IN · ${wagon.name.toUpperCase()} IS STOCKED AT THE BENCH`, 'good');
      wagon = null;
      save();
    }
  }
  if (host && jobs.cd > 0) jobs.cd -= dt;          // the office has new work after a spell in the mine
  jobs.update(dt, eyePos());
  plankView.visible = jobs.carrying && active === 3;
  if (shift) shift.update(dt);
  // plunger handles
  for (const th of things) if (th.kind === 'det' && th.press > 0) {
    th.press -= dt;
    const h = th.obj.getObjectByName('handle');
    if (h) h.position.y = th.press > 0.2 ? -0.2 * (1 - (th.press - 0.2) / 0.15) : th.press > 0 ? -0.2 : 0;
    if (th.press <= 0) th.press = 0;
    if (h && th.press <= 0) later(1.2, () => { h.position.y = 0; });
  }
  shake *= Math.pow(0.02, dt);
  sparkStep(dt);
  // aim and prompt
  aim = target();
  circuitView(dt);
  promptT -= dt;
  if (promptT <= 0) { promptT = 0.08; ui.prompt(promptFor()); }
  const it = held();
  ui.wireMeter(it?.t === 'coil' ? it.m : null);
  // where you are
  const inside = smooth(PZ + 1.5, PZ - 5, P.pos.z);
  const wk = inside > 0.5 ? 'in' + Math.floor((PZ - P.pos.z)) : P.pos.z > 21 ? 'town' : 'out';
  if (wk !== whereKey) {
    whereKey = wk;
    if (inside > 0.5) ui.where('No. 3 Tunnel', `${Math.max(0, Math.floor(PZ - P.pos.z))} m in`);
    else if (wk === 'town') ui.where('Hollow Peak', 'the old town · nobody home since ’81');
    else ui.where('The Yard', 'Hollow Peak No. 3');
  }
  sound.setInside(inside);
  sound.update(dt);
  ui.tick(dt);
}
let lastSlots = '';
function render(dt) {
  // camera
  const eyeH = P.ko ? 0.4 : 1.62;
  const bob = Math.sin(P.bob) * 0.035;
  camera.position.set(P.pos.x, P.pos.y + eyeH + bob, P.pos.z);
  camera.rotation.set(P.pitch, P.yaw, 0, 'YXZ');
  // at the workbench the view glides down onto the turntable
  bench.update(dt);
  benchT = Math.max(0, Math.min(1, benchT + (benchOn ? dt * 2.4 : -dt * 3)));
  if (benchT > 0) {
    const k = benchT * benchT * (3 - 2 * benchT);
    const tt = world.turntable ? world.turntable.getWorldPosition(new THREE.Vector3()) : world.bench.pos.clone().setY(0.95);
    const look = tt.clone().add(new THREE.Vector3(0, 0.15, 0));
    const front = new THREE.Vector3(-Math.sin(world.bench.ry), 0, -Math.cos(world.bench.ry));
    const at = look.clone().addScaledVector(front, 0.5).add(new THREE.Vector3(0, 0.2, 0));
    const m = new THREE.Matrix4().lookAt(at, look, UP);
    const q = new THREE.Quaternion().setFromRotationMatrix(m);
    camera.position.lerp(at, k);
    camera.quaternion.slerp(q, k);
    camera.fov = ui.settings.fov + (34 - ui.settings.fov) * k; camera.updateProjectionMatrix();
  } else if (camera.fov !== ui.settings.fov) { camera.fov = ui.settings.fov; camera.updateProjectionMatrix(); }
  if (punch > 0.02) { if (shakeK > 0) { camera.fov += punch * shakeK; camera.updateProjectionMatrix(); } punch *= Math.pow(0.004, dt); } else punch = 0;
  const film = (ending && !ending.done) || !!opening?.on;
  if (ending && !ending.done) endingCam();
  else if (opening?.on) opening.camera(opening.t);
  const sh = shake * shakeK;
  if (sh > 0.005) {
    camera.position.x += (Math.random() - 0.5) * sh * 0.12; camera.position.y += (Math.random() - 0.5) * sh * 0.12;
    camera.rotation.z += (Math.random() - 0.5) * sh * 0.03;
  }
  // the held item sways; on a yard job the hammer takes its place: raised while you hold, down when you let go
  view.position.set(0.28 + Math.sin(P.bob * 0.5) * 0.012, -0.27 + Math.abs(Math.cos(P.bob * 0.5)) * 0.01, -0.5);
  const nailing = !!jobs.nail && !film && benchT === 0;
  hammerView.visible = nailing;
  hammerHit = Math.max(0, hammerHit - dt * 6);
  if (nailing) {
    const r = jobs.raise(), tremble = r.shake ? (Math.random() - 0.5) * 0.1 * r.shake : 0;
    hammerView.rotation.set(-0.25 + r.k * 1.3 - Math.sin(hammerHit * Math.PI) * 0.7 + tremble, 0.25, -0.2 - r.k * 0.2);
  }
  view.visible = !P.carry && !P.push && benchT === 0 && !film && !nailing;
  plankView.visible = plankView.visible && !film;
  // light: the yard is lit by the sun; in the tunnel only lamps light the rock
  const e = camera.position;
  const inside = smooth(PZ + 1.5, PZ - 5, e.z);
  world.hemi.intensity = 0.9 * (1 - inside) + 0.03;
  // inside: less exposure and less flat fill than before (the rock looked washed out); the cap lamp does the work
  renderer.toneMappingExposure = 1.0 + inside * 0.45;
  capLamp.intensity = 14 * (0.25 + 0.75 * inside);
  capFill.intensity = 0.6 * inside;
  handLight.intensity = held()?.t === 'lantern' && !P.carry ? 6 : 0;
  // the sun's shadow box follows you, and so does the sky (sized to fit inside the view distance)
  world.sun.position.set(e.x + 28, 60, e.z + 44);
  world.sun.target.position.set(e.x, 0, e.z);
  world.sky.position.copy(e);
  world.sky.scale.setScalar(Math.min(1, camera.far * 0.92 / 400));
  lights.update(dt, e);
  // fog: hazy outside, black inside, thick in dust
  const dust = fx.nearDust;
  const fogC = new THREE.Color(0x9fb4c6).lerp(new THREE.Color(0x0a0806), inside).lerp(new THREE.Color(0x6e6252), Math.min(1, dust * 1.4));
  scene.fog.color.copy(fogC);
  scene.fog.density = (film ? VIEW.far.fog : fogBase) + inside * 0.045 + dust * 0.35;   // the ending is always seen clear
  $('dustveil').style.opacity = String(Math.min(0.55, dust * 0.7));
  // the dust is lit by the lamps around you
  fx.light = 0.35 + (1 - inside) * 0.9 + (held()?.t === 'lantern' ? 0.25 : 0);
  if (booted && (film || online() || (!paused && !ui.storeOpen && !benchOn))) fx.update(dt, e);
  crew.update(dt, e);
  const sk = inv.map(x => x ? x.t + (x.m != null ? x.m.toFixed(1) : '') : '-').join() + active;
  if (sk !== lastSlots) { lastSlots = sk; ui.renderSlots(inv, active); }
  renderer.render(scene, camera);
}
requestAnimationFrame(frame);

// ---------------- the roof ----------------
function roofStep(dt) {
  roof.update(dt, eyePos());
  if (roof.started) { roof.started = null; ui.log('THE ROOF IS GIVING WAY · GET TIMBER UP IN THERE', 'bad'); sound.creak(1.6); }
  if (roof.held) { roof.held = null; ui.log('THE ROOF IS HELD', 'good'); sound.coins(); save(); }
  // the warning
  const f = roof.failing(), box = $('collapse');
  if (f) {
    box.classList.remove('hidden');
    const m = roof.mid(f.key);
    $('colWhere').textContent = `${Math.max(0, Math.round(PZ - m.z - 1.6))}–${Math.round(PZ - m.z + 1.6)} m into the tunnel`;
    const s = Math.ceil(f.s.timer), el = $('colTime');
    el.textContent = s + ' s';
    el.classList.toggle('low', s <= 10);
  } else box.classList.add('hidden');
  // the gauge for the section you stand in
  const g = $('roofGauge');
  if (P.pos.z < PZ - 0.3) {
    const key = roof.key(P.pos.x, P.pos.z), s = roof.sec.get(key), st = s ? s.stress : 0, sup = roof.supported(key);
    g.classList.remove('hidden');
    g.querySelector('i').style.width = (sup ? 0 : Math.min(100, st * 100)).toFixed(0) + '%';
    const word = sup ? 'timbered' : s?.timer > 0 ? 'FAILING' : st < 0.3 ? 'sound' : st < 0.6 ? 'creaking' : 'cracking';
    g.querySelector('b').textContent = word;
    g.classList.toggle('warn', !sup && st >= 0.3 && !(s?.timer > 0));
    g.classList.toggle('bad', !!(s?.timer > 0));
  } else g.classList.add('hidden');
}
function onCollapse(key, cells, m) {
  const set = new Set(cells.map(([i, k]) => i + ':' + k));
  const inCells = (x, z) => set.has(ci(x) + ':' + ck(z));
  // whatever was in there is buried
  for (const th of [...things]) if (inCells(th.center.x, th.center.z)) { th.gone = true; removeThing(th); }
  for (const b of [...bodies.list]) if (!b.held && b.cart < 0 && inCells(b.p.x, b.p.z)) bodies.remove(b);
  for (const [i, k] of cells) wires.cut(new THREE.Vector3(cx(i), 0.5, cz(k)), 0.75);
  cartLimit();
  if (isHost()) broadcast({ t: 'fell', cells, m: [m.x, m.y, m.z] });
  fellHere(cells, m);
  ui.log('THE ROOF CAME DOWN', 'bad');
  save();
}
// the sound, the shake and being buried: on every screen
function fellHere(cells, m) {
  const set = new Set(cells.map(([i, k]) => i + ':' + k));
  const e = eyePos(), dist = e.distanceTo(m);
  sound.blast(dist, 4, true);
  sound.creak(2);
  shake = Math.max(shake, Math.min(1.5, 6 / (1 + dist * 0.3)));
  if (set.has(ci(P.pos.x) + ':' + ck(P.pos.z)) && !P.ko) { knockDown('Buried by the fall', 'The crew dug you out and carried you to the office…'); if (isClient()) send(Object.assign({ t: 'act', a: 'ko' }, poseMsg())); }
}

// ================= co-op (Part 5) =================
// The host owns the mine: the rock, the things, the wires, the roof, the cart, the purse and the save. Guests
// walk on their own screens and send what they do; the host runs it as them (see as()) and sends the mine back.
const crew = new Crew(scene);
const guests = new Map();                          // host: slot -> guest
const me = { lay: 0, nailK: 0, active: -1 };       // guest: what the host says about you
let cartInfo = { n: 0, stone: 0, value: 0 }, cartTZ = null, lastThings = '', lastWorld = '', lastGrid = '';
let poseT = 0, worldT = 0;
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const myName = () => { try { return (localStorage.getItem('rs-mine-name') || 'Miner').slice(0, 16); } catch { return 'Miner'; } };
const V3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);

const ACTS = {
  primary, secondary, interact, pickUp, putDown,
  ko() { if (wires.lay) endLay(); if (P.carry) dropCarry(0); P.push = null; jobs.carrying = false; },
};
function poseMsg() { return { p: [+P.pos.x.toFixed(2), +P.pos.y.toFixed(2), +P.pos.z.toFixed(2)], y: +P.yaw.toFixed(3), x: +P.pitch.toFixed(3), act: active, push: myPush }; }
// what you do: alone or as the host, right here; as a guest, the host does it
function doAct(a) {
  if (!isClient()) { as(LOCAL, ACTS[a]); return; }
  if (a === 'primary') {
    if (jobs.nail) { jobs.press(); return; }      // the blow is sent when the button is let go
  }
  if (a === 'interact') {
    if (aim.tg?.type === 'counter') { openStore(); return; }
    if (aim.tg?.type === 'bench' && !P.carry) { openBench(); return; }
  }
  send(Object.assign({ t: 'act', a }, poseMsg()));
}

// ---- the host ----
function newGuest(slot) {
  return {
    slot, P: { pos: new THREE.Vector3(1.6 + slot * 0.7, 0, 11.5), vy: 0, yaw: 0, pitch: 0, ground: true, bob: 0, stepD: 0, ko: 0, carry: null, push: null },
    inv: [{ t: 'bucket', b: [] }, null, null], active: 0, lay: null, carrying: false, nail: null, nailK: 0,
    eye: new THREE.Vector3(1.6, 1.62, 11.5), dir: new THREE.Vector3(0, 0, -1), pushIn: 0, dirty: true, meT: 0,
  };
}
function poseIn(g, m) {
  if (!Array.isArray(m.p)) return;
  g.P.pos.set(+m.p[0] || 0, +m.p[1] || 0, +m.p[2] || 0); g.P.yaw = +m.y || 0; g.P.pitch = +m.x || 0;
  g.eye.set(g.P.pos.x, g.P.pos.y + 1.62, g.P.pos.z);
  g.dir.set(0, 0, -1).applyEuler(new THREE.Euler(g.P.pitch, g.P.yaw, 0, 'YXZ'));
  g.pushIn = Math.max(-1, Math.min(1, +m.push || 0));
  if (m.act !== undefined && m.act !== g.active && m.act >= 0 && m.act <= 3) as(g, () => setActive(m.act), false);
}
function guestLeaves(g) { as(g, () => ACTS.ko(), false); if (g.P.carry) g.P.carry.held = false; guests.delete(g.slot); }
net.onHostMsg = (slot, m) => {
  const name = net.players.find(p => p.slot === slot)?.name || 'A miner';
  if (m.t === 'joined') {
    guests.set(slot, newGuest(slot));
    sendTo(slot, Object.assign({ t: 'world' }, worldState(true)));
    ui.log(`${name.toUpperCase()} JOINED THE CREW`, 'good');
    return;
  }
  const g = guests.get(slot);
  if (!g) return;
  if (m.t === 'left') { guestLeaves(g); ui.log(`${name.toUpperCase()} LEFT THE CREW`); return; }
  if (ending && !ending.done) return;
  switch (m.t) {
    case 'pose': poseIn(g, m); return;
    case 'act': poseIn(g, m); if (Object.hasOwn(ACTS, m.a)) as(g, ACTS[m.a]); return;
    case 'strike': { const k = ['tap', 'weak', 'hard', 'over'].includes(m.k) ? m.k : 'weak'; as(g, () => strikeResult(jobs.strike(k), k), false); return; }
    case 'store': if (Object.hasOwn(storeH, m.a)) as(g, () => storeH[m.a](m.v), false); return;
    case 'wagon': as(g, () => bench.ctx.orderWagon(String(m.key), +m.cost || 0, String(m.name || 'Copper pipe')), false); return;
    case 'bench': as(g, () => benchFor(m), false); return;
  }
};
// a guest's workbench: stock a part, or make charges from their own recipe
function benchFor(m) {
  if (m.a === 'stock') { const keep = Object.assign({}, bench.recipe); bench.choose(m.m, m.id); bench.recipe = keep; bench.rebuild(); }
  if (m.a === 'make' && m.recipe) { const keep = bench.recipe; bench.recipe = m.recipe; bench.make(Math.max(1, Math.min(3, m.n | 0))); bench.recipe = keep; }
  if (benchOn) bench.render();
}
function worldState(forceGrid) {
  const gj = grid.toJSON(), gs = gj.open + gj.yld + gj.fill;
  const w = {
    money, debt, rareSold, wagon, earned, found: [...found], unlocked: [...unlocked], job: jobs.toJSON(), jobCd: Math.ceil(jobs.cd),
    things: thingsJSON(), wires: wires.toJSON(true), roof: roof.liveJSON(), rack: cart.rack.map(r => r.tier),
    cartInfo: { n: cart.load.length, stone: cart.load.filter(b => !b.ore).length, value: cart.value() }, zMin: cart.zMin,
  };
  if (forceGrid || gs !== lastGrid) { if (!forceGrid) lastGrid = gs; w.grid = gj; }
  return w;
}
function meMsg(g) {
  return { t: 'me', inv: g.inv, active: g.active, carry: g.P.carry ? g.P.carry.id : 0, push: g.P.push ? g.P.push.side : 0,
    lay: g.lay ? g.lay.wire.a : 0, nail: g.nail ? { i: g.nail.i, k: g.nailK } : null, carrying: g.carrying };
}
function posesNow() {
  const q = (v) => +v.toFixed(2);
  const list = [{ s: net.slot, n: net.name, p: [q(P.pos.x), q(P.pos.y), q(P.pos.z)], y: q(P.yaw), x: q(P.pitch) }];
  for (const g of guests.values()) list.push({ s: g.slot, n: net.players.find(p => p.slot === g.slot)?.name || 'Miner', p: [q(g.P.pos.x), q(g.P.pos.y), q(g.P.pos.z)], y: q(g.P.yaw), x: q(g.P.pitch) });
  return list;
}
function netTick(dt) {
  if (!online()) return;
  poseT -= dt;
  if (isClient()) { if (poseT <= 0) { poseT = 0.1; send(Object.assign({ t: 'pose' }, poseMsg())); } return; }
  for (const g of guests.values()) {
    g.meT -= dt;
    if (g.dirty || (g.lay && g.meT <= 0)) { g.dirty = false; g.meT = 0.2; sendTo(g.slot, meMsg(g)); }
  }
  if (poseT <= 0) {
    poseT = 0.15;
    const q = (v) => +v.toFixed(2);
    const poses = posesNow();
    crew.set(poses, net.slot);
    if (net.peers.length) broadcastLossy({ t: 'b', z: +cart.z.toFixed(3), poses, l: bodies.list.map(b => [b.id, b.model, b.ore, q(b.p.x), q(b.p.y), q(b.p.z), q(b.obj.rotation.x), q(b.obj.rotation.y), q(b.obj.rotation.z)]) });
  }
  worldT -= dt;
  if (worldT <= 0 && net.peers.length) {
    worldT = 0.25;
    const w = worldState(false), s = JSON.stringify(w);
    if (s !== lastWorld) { lastWorld = s; broadcast(Object.assign({ t: 'world' }, w)); }
  }
}

// ---- a guest ----
net.onMsg = (m) => {
  switch (m.t) {
    case 'world': applyWorld(m); return;
    case 'b': applyBodies(m); return;
    case 'me': applyMe(m); return;
    case 'log': uiLog(m.x, m.c); return;
    case 'snd': if (PERSONAL.has(m.n)) realSound[m.n](...(m.a || [])); return;
    case 'open': if (m.w === 'store') openStore(); else if (m.w === 'bench') openBench(); return;
    case 'boom': {
      const p = V3(m.p);
      fx.blast(p, V3(m.n), m.pw, m.du);
      const dist = eyePos().distanceTo(p);
      realSound.blast(dist, m.pw, p.z < PZ);
      shake = Math.max(shake, Math.min(1.2, 3.5 / (1 + dist * 0.6)));
      kick(dist, m.pw);
      if (dist < 2.3 * Math.max(1, m.R / 1.9) && !P.ko) { knockDown(); send(Object.assign({ t: 'act', a: 'ko' }, poseMsg())); }
      return;
    }
    case 'fire': {
      // the host fired a box: run the sparks along our copy of its wires (and push its handle down)
      const n = wires.nodes.get(m.id);
      if (!n) return;
      if (n.ref) n.ref.press = 0.35;
      const list = wires.paths(n);
      if (list.length) { const sp = sparkSpeed(list); laterW(SPARK_AT, () => runSparks(list, sp)); }
      return;
    }
    case 'fell': fx.blast(V3(m.m).setY(2.4), new THREE.Vector3(0, -1, 0), 3, 2.2); fellHere(m.cells, V3(m.m)); return;
    case 'ending': startEnding(V3(m.p)); return;
    case 'newclaim': uiLog('THE CLAIM HOLDER STARTS A NEW CLAIM', 'good'); setTimeout(() => location.reload(), 1500); return;
  }
};
function applyWorld(d) {
  money = d.money; debt = d.debt; rareSold = d.rareSold; wagon = d.wagon; earned = d.earned || 0;
  found = new Set(d.found); unlocked = new Set(d.unlocked);
  ui.money(money); ui.debt(debt);
  if (d.grid) grid.load(d.grid);
  const ts = JSON.stringify(d.things) + JSON.stringify(d.wires);
  if (ts !== lastThings) {
    lastThings = ts;
    for (const th of things) { scene.remove(th.obj); if (th.light) lights.sources = lights.sources.filter(s => s !== th.light); }
    things = [];
    wires.clear();
    placeThings(d.things);
    wires.load(d.wires);
  }
  roof.applyLive(d.roof);
  jobs.mirror(d.job, d.jobCd);
  if (JSON.stringify(d.rack) !== JSON.stringify(cart.rack.map(r => r.tier))) { while (cart.rack.length) cart.rackTake(); for (const r of d.rack) cart.rackAdd(r, () => chargeModel(r)); }
  cartInfo = d.cartInfo || cartInfo; cart.zMin = d.zMin ?? cart.zMin;
  if (ui.storeOpen) renderStore();
  if (benchOn) bench.render();
}
function applyBodies(m) {
  const byId = new Map(bodies.list.map(b => [b.id, b])), seen = new Set();
  for (const [id, mo, o, x, y, z, rx, ry, rz] of m.l || []) {
    let b = byId.get(id);
    if (!b) { b = bodies.spawn(mo, o, new THREE.Vector3(x, y, z)); b.id = id; }
    seen.add(id);
    b.tp = new THREE.Vector3(x, y, z);
    if (b !== P.carry) b.obj.rotation.set(rx, ry, rz);
  }
  for (const b of [...bodies.list]) if (!seen.has(b.id) && b !== P.carry) bodies.remove(b);
  cartTZ = m.z;
  crew.set(m.poses || [], net.slot);
}
function applyMe(m) {
  inv = m.inv || [null, null, null];
  if (m.active !== me.active) { me.active = m.active; active = m.active; }
  const c = m.carry ? bodies.list.find(b => b.id === m.carry) || null : null;
  if (P.carry && P.carry !== c) P.carry.held = false;
  P.carry = c; if (c) c.held = true;
  P.push = m.push ? { side: m.push } : null;
  me.lay = m.lay || 0;
  jobs.carrying = !!m.carrying;
  if (m.nail && m.nail.k > me.nailK) { me.nailK = m.nail.k; jobs.startNail(m.nail.i); }
  refreshView();
}
// the mirror moves smoothly between the host's updates
function mirrorStep(dt) {
  const k = Math.min(1, dt * 10);
  for (const b of bodies.list) if (b.tp && b !== P.carry) { b.p.lerp(b.tp, k); b.obj.position.copy(b.p); }
  if (cartTZ != null) {
    const dz = (cartTZ - cart.z) * Math.min(1, dt * 8);
    cart.z += dz; cart.obj.position.z = cart.z;
    for (const a of cart.axles) a.rotation.x -= dz / 0.15;
  }
}
function becomeGuest() {
  bodies.mirror = true; roof.mirror = true;
  for (const b of [...bodies.list]) bodies.remove(b);
  cart.load = [];
  inv = [null, null, null]; active = 0; me.active = 0; P.carry = null; P.push = null;
  jobs.clear(); wagon = null; timers = [];
  lastThings = '';
  P.pos.set(1.6 + net.slot * 0.7, 0, 11.5); P.yaw = 0;
  refreshView();
}

// ---- the Crew tab ----
function crewStatus(t) { $('cStatus').textContent = t || ''; $('bStatus').textContent = t || ''; }
function renderCrew() {
  const on = online();
  $('crewOff').classList.toggle('hidden', on);
  $('crewOn').classList.toggle('hidden', !on);
  $('cCodeBig').textContent = net.code || '-----';
  $('cList').innerHTML = net.players.map(p => `<li><i style="background:${COAT_CSS[p.slot % 4]}"></i>${esc(p.name)}<small>${[p.slot === 0 ? 'keeps the claim' : '', p.slot === net.slot ? 'you' : ''].filter(Boolean).join(' · ')}</small></li>`).join('');
  $('crewDots').innerHTML = on ? net.players.map(p => `<i style="background:${COAT_CSS[p.slot % 4]}" title="${esc(p.name)}"></i>`).join('') : '';
  $('cLeave').textContent = isHost() ? 'Close the claim to the crew' : 'Leave the crew';
}
net.onPlayers = renderCrew;
net.onStatus = crewStatus;
net.onGone = () => { crewStatus('The claim holder is gone. Back to your own claim…'); uiLog('THE CLAIM HOLDER IS GONE', 'bad'); setTimeout(() => location.reload(), 2500); };
$('cName').value = myName();
$('cName').onchange = () => { const n = $('cName').value.trim().slice(0, 16) || 'Miner'; $('cName').value = n; try { localStorage.setItem('rs-mine-name', n); } catch { /* */ } };
$('cHost').onclick = () => {
  if (online()) return;
  if (!shiftDone()) { crewStatus('Finish your first shift first: then the claim can take a crew.'); return; }
  crewStatus('Opening the claim…');
  hostRoom(myName()).then(() => { renderCrew(); uiLog(`THE CLAIM IS OPEN · CODE ${net.code}`, 'good'); }).catch(e => crewStatus(e.message));
};
function startJoin(code) {
  code = String(code || '').trim().toUpperCase();
  if (!/^[A-Z]{5}$/.test(code)) { crewStatus('A claim code is five letters.'); return; }
  if (online()) return;
  if (!shiftDone()) { crewStatus('Work your first shift first (about three minutes), then join the crew.'); return; }
  save();                                    // your own claim stays as it is, for when you come back
  crewStatus('Walking over to their claim…');
  joinRoom(code, myName()).then(() => {
    skipSave = true;
    becomeGuest();
    if (!booted && bootGo) bootGo(false);
    renderCrew();
    ui.showMenu(false);
    canvas.requestPointerLock?.();
    uiLog('YOU JOINED THE CREW · THE PURSE IS SHARED', 'good');
  }).catch(e => { crewStatus(e.message); leaveRoom(); });
}
$('cJoin').onclick = () => startJoin($('cCode').value);
$('bJoin').onclick = () => startJoin($('bCode').value);
$('cCopy').onclick = () => { navigator.clipboard?.writeText(location.origin + location.pathname + '?join=' + net.code); crewStatus('Invite copied.'); };
$('cLeave').onclick = () => {
  if (isClient()) { leaveRoom(); location.reload(); return; }
  for (const g of [...guests.values()]) guestLeaves(g);
  leaveRoom(); crew.clear(); renderCrew(); crewStatus('The claim is closed to the crew.');
};
{
  const j = new URLSearchParams(location.search).get('join');
  if (j) { $('bCode').value = j.toUpperCase(); $('cCode').value = j.toUpperCase(); }
}
renderCrew();

// ================= the ending: the mountain comes down =================
const VALLEY = new THREE.Vector3(7, 8.5, 46), VIEW_AT = new THREE.Vector3(0, 13, -14);
function startEnding(p) {
  if (ending) return;
  ending = { t: 0, p: p.clone(), puff: 0, rumble: 0, card: false, done: false };
  if (isHost()) broadcast({ t: 'ending', p: [p.x, p.y, p.z] });
  if (ui.storeOpen) ui.showStore(false);
  if (benchOn) closeBench();
  ui.showMenu(false);
  if (P.carry) dropCarry(0);
  P.push = null;
  document.exitPointerLock?.();
  fx.blast(p, UP, 6, 3);
  realSound.blast(eyePos().distanceTo(p), 8, true);
  shake = 1.6;
  const fade = $('fade'); fade.style.opacity = '1'; setTimeout(() => { fade.style.opacity = '0'; }, 700);
  $('hud').classList.add('hidden');
  $('cine').classList.remove('hidden');
  ending.y0 = Float32Array.from(world.ground.geometry.attributes.position.array);
  // the stats for the newspaper
  let deep = 0;
  for (let k = 0; k < 200; k++) for (let i = 0; i < 61; i++) if (grid.inside(i, k) && grid.isOpen(i, k)) deep = Math.max(deep, k);
  ending.stats = [
    ['Time on the claim', `${Math.floor(played / 3600)} h ${Math.floor(played / 60) % 60} min`],
    ['Earned at the office', '$' + Math.floor(earned).toLocaleString('en-US')],
    ['Charges fired', String(blasts)],
    ['Deepest drift', `${Math.round(deep * S)} m`],
    ['Rare finds sold', String(rareSold)],
  ];
  if (online()) ending.stats.push(['The crew', net.players.map(q => q.name).join(', ')]);
  if (!isClient()) { save(); try { const d = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); if (d) { d.ended = true; localStorage.setItem(SAVE_KEY, JSON.stringify(d)); } } catch { /* */ } }
}
function endingCam() {
  const t = ending.t;
  if (t < 0.7) return;                                    // the flash, from where you stood
  const k = Math.min(1, (t - 0.7) / 14);
  camera.position.copy(VALLEY).add(new THREE.Vector3(-k * 5, k * 2.5, -k * 6));
  camera.lookAt(VIEW_AT.x, VIEW_AT.y - k * 4, VIEW_AT.z);
  if (camera.fov !== 55) { camera.fov = 55; camera.updateProjectionMatrix(); }
}
function endingStep(dt) {
  const E = ending;
  E.t += dt;
  const t = E.t;
  // the face slumps: heights fall and the rock slides out toward the valley, nearest the shot first
  if (t > 1.2 && t < 16) {
    const pos = world.ground.geometry.attributes.position, a = pos.array, y0 = E.y0;
    for (let i = 0; i < a.length; i += 3) {
      const x = y0[i], y = y0[i + 1], z = y0[i + 2];
      if (y < 0.8 || z > 3 || z < -75) continue;           // (the far ridges and mountains stay)
      const mask = Math.min(1, (3 - z) / 4) * Math.min(1, (y - 0.8) / 2) * (1 - smooth(34, 48, Math.abs(x))) * smooth(-75, -55, z);
      if (mask <= 0) continue;
      const delay = 1.2 + Math.hypot(x - E.p.x, (z - E.p.z) * 0.5) * 0.045;
      let e = Math.max(0, Math.min(1, (t - delay) / 4.5)); e = e * e * (3 - 2 * e);
      const jit = e > 0 && e < 1 ? Math.sin(i * 0.37 + t * 31) * 0.12 * mask : 0;
      a[i + 1] = y - (y - 0.8) * 0.62 * mask * e + jit;
      a[i + 2] = z + Math.min(4, y * 0.25) * mask * e;
    }
    pos.needsUpdate = true;
    const f = Math.min(1, Math.max(0, (t - 1.4) / 3));
    world.face.position.y = -f * 14; world.face.position.z = f * 3;
    // the crags round the portal and on the face go down with it, a little behind
    const fr = Math.min(1, Math.max(0, (t - 1.8) / 4.5)), fe = fr * fr * (3 - 2 * fr);
    for (const m of world.cliffRocks || []) { m.position.y = -fe * 13; m.position.z = fe * 4; }
  }
  // dust rolling off the face, and the long rumble
  E.puff -= dt; E.rumble -= dt;
  if (t > 1.3 && t < 12 && E.puff <= 0) {
    E.puff = 0.05;
    for (let n = 0; n < 5; n++) {
      const x = (Math.random() - 0.5) * 60, z = -2 - Math.random() * 22, y = 2 + Math.random() * 14;
      const g = 0.5 + Math.random() * 0.15;
      fx.dust.spawn(x, y, z, (Math.random() - 0.5) * 2, 1 + Math.random() * 2, 2 + Math.random() * 3, 7 + Math.random() * 5, 3, 12 + Math.random() * 8, 0.55, g + 0.08, g, g - 0.08);
    }
  }
  if (t > 1.2 && t < 11 && E.rumble <= 0) { E.rumble = 1.1 + Math.random() * 0.8; realSound.blast(35 + Math.random() * 25, 5, false); realSound.creak(2); }
  if (t > 1.2 && t < 11) shake = Math.max(shake, 0.5 * (1 - (t - 1.2) / 10));
  shake *= Math.pow(0.05, dt);
  // the newspaper
  if (t > 15 && !E.card) {
    E.card = true;
    $('cine').classList.add('hidden');
    $('endStats').innerHTML = E.stats.map(([a, b]) => `<tr><td>${a}</td><td>${esc(b)}</td></tr>`).join('');
    $('endNew').classList.toggle('hidden', isClient());
    $('endWait').classList.toggle('hidden', !isClient());
    $('ending').classList.remove('hidden');
    realSound.coins();
  }
}
$('endNew').onclick = () => {
  if (isHost()) broadcast({ t: 'newclaim' });
  try { localStorage.removeItem(SAVE_KEY); } catch { /* */ }
  skipSave = true;
  setTimeout(() => location.reload(), isHost() ? 600 : 0);
};
$('endStay').onclick = () => {
  $('ending').classList.add('hidden');
  $('hud').classList.remove('hidden');
  ending.done = true;
  P.pos.set(1.6, 0, 12); P.yaw = 0; P.pitch = 0;
  camera.fov = ui.settings.fov; camera.updateProjectionMatrix();
  canvas.requestPointerLock?.();
};