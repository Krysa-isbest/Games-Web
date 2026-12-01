import * as THREE from 'three';
import { grid, ck, cell, CS, solidAt, solidW, brickCenter, hideBlock, recolorBlock, eachCollider, colliderTop, addCollider } from './world.js';
import { buildMap, MAPX, MAPZ, clearLine, findPath } from './map.js';
import { initDebris, updateDebris, shatter, launchChunk, spawnDust, dropMesh, setDebrisLevel, debrisCfg } from './debris.js';
import { loadSettings, saveSettings as storeSettings } from './settings.js';
import { PARTS, PART_KEYS, BOMBS, bombFor, mixOf, emptyParts, chooseMix, randomPart, loadKnown, saveKnown } from './recipes.js';
import { initUI, showMenu, showPause, showEnd, setFps, bpOpen, bpClose, bpMove, bpClick, bpRender, partIcon, refreshCatalog, refreshSettings } from './ui.js';

const VERSION = 'v0.5 · Part 4: junk, blueprints, menus';

// ---------- Tunables ----------
const CRAFT_TIME = 2.5, GHOST_AT = 0.35;
const BOMB_R = 2.8, G = 20, MAX_PARTS = 30, THROW_MAX = 22, STEAL_TIME = 1, NUKE_TIME = 3;
const EYE = 1.45, HEIGHT = 1.75, RAD = 0.42, REACH = 2.6, JUMP_V = 7.2;
const STEP = 0.55;   // you walk up anything this high without jumping (sidewalks, half-brick rubble)
const SPAN = 10;     // a brick can hang on its neighbours this many bricks (5 m) sideways before it falls
const CHARGE_TIME = 0.9, THROW_V_MIN = 8, THROW_V_MAX = 21, MOUSE_K = 0.0022, TP_DIST = 3.4;
const BENCH_REACH = 2.1;
const COLORS = [0x3b82f6, 0xef4444, 0x22c55e, 0xeab308];
const NAMES = ['You', 'Rusty', 'Boomer', 'Fuse'];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
let MATCH_TIME = 300;

// ---------- Map seed (?seed=123 in the address builds that exact map) ----------
let seed = NaN;
try { seed = parseInt(new URLSearchParams(location.search).get('seed'), 10); } catch (e) { /* no address bar */ }
if (!(seed >= 0)) seed = Math.floor(Math.random() * 1e6);

// ---------- Settings and known blueprints (this browser) ----------
const settings = loadSettings();
const saveSettings = () => storeSettings(settings);
const known = loadKnown();

// ---------- Renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: settings.gfx.aa });
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.autoClear = false;
document.body.prepend(renderer.domElement);
const canvas = renderer.domElement;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xa9c8e0);
scene.fog = new THREE.Fog(0xa9c8e0, 70, 170);
const camera = new THREE.PerspectiveCamera(settings.fov, innerWidth / innerHeight, 0.05, 300);
camera.rotation.order = 'YXZ';
// First-person hands live in their own little scene, drawn on top so they never clip into walls.
const vmScene = new THREE.Scene();
const vmCam = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.01, 10);
vmScene.add(new THREE.HemisphereLight(0xffffff, 0x445533, 1.0));
{ const l = new THREE.DirectionalLight(0xffffff, 1.2); l.position.set(1, 2, 1); vmScene.add(l); }
addEventListener('resize', () => {
  camera.aspect = vmCam.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix(); vmCam.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
const hemi = new THREE.HemisphereLight(0xdfeeff, 0x5a5040, 0.95);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2dd, 1.4);
const SUN_OFF = new THREE.Vector3(30, 50, 20);
sun.position.copy(SUN_OFF); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004;
Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 150 });
scene.add(sun, sun.target);

// ---------- Materials for parts, bombs and props ----------
const MAT = {
  steel: new THREE.MeshStandardMaterial({ color: 0xa9b3bc, metalness: 0.75, roughness: 0.35 }),
  steelDark: new THREE.MeshStandardMaterial({ color: 0x5f676e, metalness: 0.7, roughness: 0.4 }),
  copper: new THREE.MeshStandardMaterial({ color: 0xd9822b, metalness: 0.8, roughness: 0.3 }),
  red: new THREE.MeshStandardMaterial({ color: 0xc8302a, roughness: 0.5 }),
  white: new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.6 }),
  black: new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.5 }),
  lime: new THREE.MeshStandardMaterial({ color: 0x8fc93a, roughness: 0.55 }),
  bomb: new THREE.MeshStandardMaterial({ color: 0x18181a, roughness: 0.35, metalness: 0.2 }),
  goo: new THREE.MeshStandardMaterial({ color: 0x4fae2f, roughness: 0.15 }),
  navy: new THREE.MeshStandardMaterial({ color: 0x1d3f7a, roughness: 0.35, metalness: 0.3 }),
  yellow: new THREE.MeshStandardMaterial({ color: 0xf2c230, roughness: 0.4 }),
  ember: new THREE.MeshStandardMaterial({ color: 0x7a1a10, roughness: 0.4, emissive: 0x3a0800 }),
  orange: new THREE.MeshStandardMaterial({ color: 0xff8a22, emissive: 0xff5a00, emissiveIntensity: 0.6 }),
  smoke: new THREE.MeshStandardMaterial({ color: 0x8a9096, roughness: 0.5, metalness: 0.3 }),
  wood: new THREE.MeshLambertMaterial({ color: 0x8a5a34 }),
  woodDark: new THREE.MeshLambertMaterial({ color: 0x5a3a20 }),
};
const fuseMat = new THREE.MeshBasicMaterial({ color: 0xff7700 });
const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffee88 });
const codeMat = new THREE.MeshStandardMaterial({ color: 0x9a9060, emissive: 0x332a00 });
const box = (w, h, d, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); return o; };
const cyl = (r1, r2, h, m, seg = 10) => new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), m);
function shadowed(g) { g.traverse(o => { if (o.isMesh) o.castShadow = true; }); return g; }

// Junk parts: each has its own shape and colour so you can tell them apart from far away.
function partMesh(kind) {
  const g = new THREE.Group();
  if (kind === 'pipe') {
    const t = cyl(0.1, 0.1, 0.62, MAT.steel); t.rotation.z = Math.PI / 2; g.add(t);
    for (const x of [-0.3, 0.3]) { const f = cyl(0.15, 0.15, 0.06, MAT.steelDark); f.rotation.z = Math.PI / 2; f.position.x = x; g.add(f); }
  } else if (kind === 'wire') {
    for (let k = 0; k < 3; k++) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.04, 6, 14), MAT.copper); t.rotation.x = Math.PI / 2; t.position.y = -0.06 + k * 0.06; g.add(t); }
    const tail = cyl(0.02, 0.02, 0.3, MAT.copper, 5); tail.position.set(0.24, 0.04, 0); tail.rotation.z = 1.1; g.add(tail);
  } else if (kind === 'powder') {
    g.add(cyl(0.17, 0.17, 0.4, MAT.red, 12));
    g.add(cyl(0.175, 0.175, 0.12, MAT.white, 12));
    const lid = cyl(0.14, 0.14, 0.04, MAT.black, 12); lid.position.y = 0.21; g.add(lid);
    const fz = cyl(0.02, 0.02, 0.14, fuseMat, 5); fz.position.y = 0.28; g.add(fz);
  } else {
    g.add(box(0.42, 0.28, 0.26, MAT.lime));
    g.add(box(0.43, 0.04, 0.27, MAT.black, 0, 0.15, 0));
    const t1 = cyl(0.035, 0.035, 0.07, MAT.red, 8); t1.position.set(-0.12, 0.2, 0); g.add(t1);
    const t2 = cyl(0.035, 0.035, 0.07, MAT.black, 8); t2.position.set(0.12, 0.2, 0); g.add(t2);
  }
  return shadowed(g);
}
const PART_OFF = { pipe: 0.15, wire: 0.1, powder: 0.2, battery: 0.14 };
// Bombs: a black ball with a fuse, dressed up per type.
function bombMesh(kind) {
  const g = new THREE.Group();
  const s = kind === 'big' ? 1.3 : kind === 'bomblet' ? 0.5 : 1;
  if (kind === 'smoke') {
    g.add(cyl(0.15, 0.15, 0.46, MAT.smoke, 12));
    g.add(cyl(0.155, 0.155, 0.08, MAT.white, 12));
    const cap = cyl(0.1, 0.12, 0.08, MAT.black); cap.position.y = 0.27; g.add(cap);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 5, 10), MAT.steel); ring.position.set(0.1, 0.3, 0); ring.rotation.y = 1.2; g.add(ring);
    return shadowed(g);
  }
  const body = { sticky: MAT.goo, shock: MAT.navy, fire: MAT.ember }[kind] || MAT.bomb;
  g.add(new THREE.Mesh(new THREE.SphereGeometry(0.35 * s, 14, 11), body));
  const neck = cyl(0.09 * s, 0.11 * s, 0.1 * s, MAT.steelDark, 8); neck.position.y = 0.36 * s; g.add(neck);
  const fz = cyl(0.03, 0.03, 0.2 * s, fuseMat, 5); fz.position.y = 0.48 * s; g.add(fz);
  const band = m => { const t = new THREE.Mesh(new THREE.TorusGeometry(0.352 * s, 0.035 * s, 6, 20), m); t.rotation.x = Math.PI / 2; g.add(t); };
  if (kind === 'big') band(MAT.red);
  if (kind === 'cluster') for (let k = 0; k < 4; k++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), MAT.steelDark); const a = k * Math.PI / 2 + 0.4; b.position.set(Math.cos(a) * 0.33, -0.05, Math.sin(a) * 0.33); g.add(b); }
  if (kind === 'sticky') for (let k = 0; k < 3; k++) { const d = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 5), MAT.goo); d.scale.y = 1.8; const a = k * 2.1; d.position.set(Math.cos(a) * 0.2, -0.33, Math.sin(a) * 0.2); g.add(d); }
  if (kind === 'shock') { band(MAT.yellow); const ant = cyl(0.015, 0.015, 0.35, MAT.steel, 5); ant.position.set(0.15, 0.42, 0); g.add(ant); }
  if (kind === 'drill') { const c = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.42, 10), MAT.steel); c.rotation.x = Math.PI / 2; c.position.z = 0.48; g.add(c); }
  if (kind === 'fire') band(MAT.orange);
  return shadowed(g);
}
const bombOff = kind => (kind === 'smoke' ? 0.23 : kind === 'big' ? 0.46 : kind === 'bomblet' ? 0.18 : 0.35);
function itemMesh(type, kind) {
  if (type === 'part') return partMesh(kind);
  if (type === 'bomb') return bombMesh(kind);
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.04, 0.25), codeMat); m.castShadow = true; return m;
}
const itemOff = (type, kind) => (type === 'part' ? PART_OFF[kind] : type === 'bomb' ? bombOff(kind) : 0.15);
const itemName = (type, kind) => (type === 'part' ? PARTS[kind].name : type === 'bomb' ? BOMBS[kind].name : 'strange code');

// ---------- The city block ----------
const MAPD = buildMap(seed, scene, { colors: COLORS, names: NAMES });
const houses = MAPD.houses, stores = MAPD.stores, nukePos = MAPD.nukePos;
initDebris(scene);
// each house gets a workbench at the back, with the blueprint lying on it
for (const h of houses) {
  Object.assign(h, { parts: emptyParts(), bombs: [], craftT: -1, craftKind: null, destroyed: false, pile: null, owner: null, center: new THREE.Vector3(h.cx, 0, h.cz) });
  const g = new THREE.Group();
  g.add(box(1.9, 0.1, 0.85, MAT.wood, 0, 0.95, 0), box(1.7, 0.05, 0.7, MAT.woodDark, 0, 0.32, 0));
  for (const [x, z] of [[-0.85, -0.35], [0.85, -0.35], [-0.85, 0.35], [0.85, 0.35]]) g.add(box(0.08, 0.9, 0.08, MAT.woodDark, x, 0.45, z));
  h.paperMat = new THREE.MeshStandardMaterial({ color: 0x2a5fa0, emissive: 0x4a90ff, emissiveIntensity: 0.1, roughness: 0.9 });
  const paper = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.6), h.paperMat); paper.rotation.set(-Math.PI / 2, 0, 0.12); paper.position.set(-0.15, 1.006, 0.05); g.add(paper);
  g.add(box(0.2, 0.16, 0.2, MAT.steelDark, 0.72, 1.08, 0.2), box(0.06, 0.03, 0.34, MAT.woodDark, 0.4, 1.02, -0.2), box(0.14, 0.06, 0.06, MAT.steel, 0.4, 1.04, -0.38));
  const p = h.L(0, -h.hd + 1.4);
  g.position.set(p.x, 0.12, p.z); g.rotation.y = Math.atan2(h.f.x, h.f.z);
  scene.add(shadowed(g));
  h.bench = new THREE.Vector3(p.x, 0, p.z);
  const a = h.L(-0.95, -h.hd + 0.97), b = h.L(0.95, -h.hd + 1.83);
  addCollider(Math.min(a.x, b.x), Math.max(a.x, b.x), Math.min(a.z, b.z), Math.max(a.z, b.z), 1.12);
}
function inside(h, p, extra = 0) {
  return Math.abs(p.x - h.cx) < (h.x1 - h.x0) / 2 - 0.6 + extra && Math.abs(p.z - h.cz) < (h.z1 - h.z0) / 2 - 0.6 + extra;
}

// ---------- Items ----------
const items = [];
const defaultKind = (type, kind) => kind || (type === 'part' ? randomPart() : type === 'bomb' ? 'basic' : null);
function spawnItem(type, x, z, vel, y = 0.3, kind = null) {
  kind = defaultKind(type, kind);
  const m = itemMesh(type, kind); m.position.set(x, y, z); scene.add(m);
  const it = { type, kind, m, pos: m.position, vel: vel || new THREE.Vector3(), off: itemOff(type, kind) };
  items.push(it); return it;
}
function removeItem(it) { scene.remove(it.m); const k = items.indexOf(it); if (k >= 0) items.splice(k, 1); }
// what you have stored at home, laid out on the floor: parts on the left, bombs on the right
function refreshPile(h) {
  if (h.pile) scene.remove(h.pile);
  h.pile = new THREE.Group();
  PART_KEYS.forEach((k, r) => {
    for (let q = 0; q < Math.min(h.parts[k], 6); q++) {
      const m = partMesh(k), p = h.L(-1.35 - (q % 3) * 0.6, 1.15 - r * 0.62);
      m.position.set(p.x, 0.12 + PART_OFF[k] + Math.floor(q / 3) * 0.3, p.z); m.rotation.y = q * 1.7; h.pile.add(m);
    }
  });
  h.bombs.forEach((k, q) => {
    if (q >= 9) return;
    const m = bombMesh(k), p = h.L(1.45 + (q % 3) * 0.72, 1.0 - Math.floor(q / 3) * 0.72);
    m.position.set(p.x, 0.12 + bombOff(k), p.z); h.pile.add(m);
  });
  scene.add(h.pile);
}
spawnItem('code', MAPD.codeSpot.x, MAPD.codeSpot.z, null, 0.15);

// ---------- Characters ----------
const chars = [];
function makeChar(i, isBot) {
  const g = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ color: COLORS[i], transparent: true });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.4, 0.8, 4, 8), mat);
  body.position.y = 0.8; body.castShadow = true; g.add(body);
  const eye = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.15, 0.1), new THREE.MeshBasicMaterial({ color: 0x111111 }));
  eye.position.set(0, 1.25, 0.38); g.add(eye);
  const h = houses[i];
  g.position.copy(h.doorIn); scene.add(g);
  const c = {
    i, name: NAMES[i], g, body, mat, pos: g.position, vel: new THREE.Vector3(), vy: 0, onGround: true, moving: false, landed: 0,
    isBot, house: h, held: null, heldKind: null, heldMesh: null, ghost: false, score: 0, face: 0, stealT: 0, nukeT: 0, punchCD: 0, stun: 0, bob: 0, charge: -1,
    ai: { target: null, ap: null, apT: 0, wander: null, wanderT: 0, last: g.position.clone(), stuckT: 0, side: 0, sideDir: 1, throwCD: 0,
      path: null, pathTo: null, repath: 0, wp: null, routeT: 0, lastDest: null, item: null, itemT: 0, skip: new Map() },
  };
  h.owner = c;
  chars.push(c); return c;
}
function give(c, type, kind = null) {
  kind = defaultKind(type, kind);
  clearHeld(c); c.held = type; c.heldKind = kind; c.heldMesh = itemMesh(type, kind);
  c.heldMesh.position.set(0.25, 0.95, 0.45); c.g.add(c.heldMesh);   // held in front, at the hands
}
function clearHeld(c) { if (c.heldMesh) c.g.remove(c.heldMesh); c.held = null; c.heldKind = null; c.heldMesh = null; }
function dropHeld(c, fling) {
  if (!c.held) return;
  const t = c.held, k = c.heldKind; clearHeld(c);
  const a = Math.random() * Math.PI * 2, s = fling ? 5 : 1.5;
  spawnItem(t, c.pos.x, c.pos.z, new THREE.Vector3(Math.cos(a) * s, 4, Math.sin(a) * s), c.pos.y + 1.5, k);
}

// ---------- Collision: brick grid + prop boxes, with standing on rubble, cars, crates ----------
function circleHitsBox(p, r, x0, x1, z0, z1) {
  const nx = clamp(p.x, x0, x1), nz = clamp(p.z, z0, z1);
  return Math.hypot(p.x - nx, p.z - nz) < r;
}
// Highest surface the character can stand on (anything up to STEP above the feet counts as "under" them).
// Scans down from step height, so it also finds roofs and rubble lying on top of walls.
function floorAt(c) {
  let top = 0;
  const feet = c.pos.y, r = RAD * 0.9, jTop = Math.min(60, cell(feet + STEP));
  for (let i = cell(c.pos.x - r); i <= cell(c.pos.x + r); i++)
    for (let k = cell(c.pos.z - r); k <= cell(c.pos.z + r); k++) {
      if (!circleHitsBox(c.pos, r, i * CS, (i + 1) * CS, k * CS, (k + 1) * CS)) continue;
      for (let j = jTop; j >= 0; j--) {
        if (!solidAt(i, j, k, c)) continue;
        const t = (j + 1) * CS;
        if (t <= feet + STEP) { if (t > top) top = t; break; }
      }
    }
  eachCollider(c.pos.x - r, c.pos.x + r, c.pos.z - r, c.pos.z + r, col => {
    if (col.h > feet + STEP || col.h <= top) return;
    if (circleHitsBox(c.pos, r, col.x0, col.x1, col.z0, col.z1)) top = col.h;
  });
  return top;
}
function headBump(c) {
  return solidW(c.pos.x, c.pos.y + HEIGHT, c.pos.z, c);
}
function pushOut(c, x0, x1, z0, z1) {
  const nx = clamp(c.pos.x, x0, x1), nz = clamp(c.pos.z, z0, z1);
  const dx = c.pos.x - nx, dz = c.pos.z - nz, d = Math.hypot(dx, dz);
  if (d >= RAD) return;
  if (d < 1e-4) {   // centre inside the box: leave by the nearest side
    const l = c.pos.x - x0, r = x1 - c.pos.x, b = c.pos.z - z0, t = z1 - c.pos.z, m = Math.min(l, r, b, t);
    if (m === l) c.pos.x = x0 - RAD; else if (m === r) c.pos.x = x1 + RAD; else if (m === b) c.pos.z = z0 - RAD; else c.pos.z = z1 + RAD;
  } else { c.pos.x += dx / d * (RAD - d); c.pos.z += dz / d * (RAD - d); }
}
function collide(c) {
  if (!c.ghost) {
    const feet = c.pos.y;
    // bricks whose top is above step height and whose bottom is below the head
    const j0 = Math.max(0, cell(feet + STEP)), j1 = Math.min(60, cell(feet + HEIGHT - 0.01));
    const i0 = cell(c.pos.x - RAD), i1 = cell(c.pos.x + RAD), k0 = cell(c.pos.z - RAD), k1 = cell(c.pos.z + RAD);
    for (let i = i0; i <= i1; i++)
      for (let k = k0; k <= k1; k++) {
        let blocked = false;
        for (let j = j0; j <= j1 && !blocked; j++) blocked = (j + 1) * CS > feet + STEP && solidAt(i, j, k, c);
        if (blocked) pushOut(c, i * CS, (i + 1) * CS, k * CS, (k + 1) * CS);
      }
    eachCollider(c.pos.x - RAD, c.pos.x + RAD, c.pos.z - RAD, c.pos.z + RAD, col => {
      if (col.h > feet + STEP) pushOut(c, col.x0, col.x1, col.z0, col.z1);
    });
  }
  c.pos.x = clamp(c.pos.x, -MAPX + 0.5, MAPX - 0.5); c.pos.z = clamp(c.pos.z, -MAPZ + 0.5, MAPZ - 0.5);
}

// ---------- Destruction ----------
const fx = [];
let shake = 0, hurtA = 0, zapA = 0;
function hurt(a) { hurtA = Math.max(hurtA, a); }
const _bc = new THREE.Vector3(), _bv = new THREE.Vector3();
// Breaks one brick. A blast (origin + power) throws it as shards, or now and then as a whole brick that
// smashes where it lands; falling = it lost its support and drops straight down as a whole brick.
function destroyBlock(b, origin, attacker, power, falling = false) {
  if (!b.alive) return;
  b.alive = false;
  const bld = b.bld; bld.alive--;
  if (attacker && bld.kind === 'house') attacker.score += attacker.house === bld ? -1 : 1;
  hideBlock(b);
  if (b.twin && b.twin.alive) { b.twin.alive = false; bld.alive--; }   // thin panels break as one
  brickCenter(b, _bc);
  if (b.set.thin) { if (b.rot) _bc.x = b.x; else _bc.z = b.z; }
  if (falling) {
    if (!launchChunk(b, _bc, _bv.set((Math.random() - 0.5) * 0.6, -0.5 - Math.random(), (Math.random() - 0.5) * 0.6), 3)) shatter(b, _bc, 0, 0, 0, 0.3);
  } else {
    const dx = _bc.x - origin.x, dy = _bc.y - origin.y, dz = _bc.z - origin.z, d = Math.max(0.4, Math.hypot(dx, dy, dz));
    const k = power * (14 / d + 3) / d;
    const vx = dx * k, vy = dy * k + power * (3 + Math.random() * 5), vz = dz * k;
    if (b.set.glass || Math.random() > debrisCfg.chunkChance || !launchChunk(b, _bc, _bv.set(vx, vy, vz))) shatter(b, _bc, vx, vy, vz);
  }
  if (b.links) for (const l of b.links) dropLink(l);
  if (bld.kind === 'store' && b.front && !bld.ruined) breachStore(bld, attacker);
}
function dropLink(l) {
  if (l.dropped) return;
  l.dropped = true;
  const s = 2 + Math.random() * 2;
  dropMesh(l.obj, new THREE.Vector3(l.f.x * s, 1 + Math.random() * 2, l.f.z * s), new THREE.Vector3((Math.random() - 0.5) * 3, 0, (Math.random() - 0.5) * 3));
}
// Bricks that nothing holds up any more fall: support comes from the ground straight up,
// and a brick can hang on its neighbours for at most SPAN bricks sideways.
function collapse(bld, attacker) {
  const dist = new Map(), buckets = [];
  for (let d = 0; d <= SPAN; d++) buckets.push([]);
  for (const b of bld.blocks) if (b.alive && b.j === 0) { dist.set(b, 0); buckets[0].push(b); }
  const relax = (i, j, k, nd) => {
    if (nd > SPAN || j < 0) return;
    const n = grid.get(ck(i, j, k));
    if (!n || !n.alive || n.bld !== bld) return;
    const od = dist.get(n);
    if (od !== undefined && od <= nd) return;
    dist.set(n, nd); buckets[nd].push(n);
  };
  for (let d = 0; d <= SPAN; d++) {
    const q = buckets[d];
    for (let n = 0; n < q.length; n++) {
      const b = q[n]; if (dist.get(b) !== d) continue;
      relax(b.i, b.j + 1, b.k, d);
      relax(b.i + 1, b.j, b.k, d + 1); relax(b.i - 1, b.j, b.k, d + 1);
      relax(b.i, b.j, b.k + 1, d + 1); relax(b.i, b.j, b.k - 1, d + 1);
      relax(b.i, b.j - 1, b.k, d + 1);
    }
  }
  let fell = 0;
  for (const b of bld.blocks) if (b.alive && !dist.has(b)) { destroyBlock(b, null, attacker, 0, true); fell++; }
  return fell;
}
function breachStore(st, attacker) {
  st.ruined = true;
  for (const kind of st.loot) {
    const a = (Math.random() - 0.5) * 1.8, ca = Math.cos(a), sa = Math.sin(a);
    const dx = st.f.x * ca - st.f.z * sa, dz = st.f.z * ca + st.f.x * sa, sp = 3 + Math.random() * 5;
    const q = st.L((Math.random() - 0.5) * 6, st.hd + 0.9);
    spawnItem('part', q.x, q.z, new THREE.Vector3(dx * sp, 4 + Math.random() * 4, dz * sp), 1.2, kind);
  }
  st.loot = [];
  toast(`${attacker ? attacker.name : 'Something'} blew open the ${st.name}!`);
}
function checkHouse(h) {
  if (h.destroyed || h.alive / h.total >= GHOST_AT) return;
  h.destroyed = true;
  const fling = () => new THREE.Vector3(Math.random() * 6 - 3, 6, Math.random() * 6 - 3);
  for (const k of PART_KEYS) for (let n = 0; n < h.parts[k]; n++) spawnItem('part', h.cx + Math.random() * 3 - 1.5, h.cz + Math.random() * 3 - 1.5, fling(), 1, k);
  for (const k of h.bombs) spawnItem('bomb', h.cx + Math.random() * 3 - 1.5, h.cz + Math.random() * 3 - 1.5, fling(), 1, k);
  h.parts = emptyParts(); h.bombs = []; h.craftT = -1; refreshPile(h);
  // the rest comes down: the upper parts fall, the bottom row mostly stays as a stump of rubble
  for (const b of h.blocks) if (b.alive && Math.random() < (b.j >= 2 ? 0.8 : 0.3)) destroyBlock(b, null, null, 0, true);
  collapse(h, null);
  spawnDust(h.cx, 1.5, h.cz, 4, 10, new THREE.Color(0xb0a898), 5, 0, 0.6, 0, 0.6);
  h.label.visible = false;
  const o = chars.find(c => c.house === h);
  if (o) makeGhost(o);
  toast(`${NAMES[h.i]}'s house is destroyed!`);
  shake = Math.min(2, shake + 1);
  const standing = houses.filter(x => !x.destroyed && chars.some(c => c.house === x));
  if (standing.length <= 1 && chars.length > 1) setTimeout(() => endMatch(null), 2500);
}
function makeGhost(c) {
  dropHeld(c, true);
  c.charge = -1;
  c.ghost = true; c.mat.opacity = 0.3; c.mat.color.set(0xdde4ff); c.mat.depthWrite = false;
  if (c === chars[0] && bp.open) closeBlueprint();
  if (!c.isBot) toast('You are a ghost. Punch (F / right click) carriers to knock items out of their hands.');
}

const debrisGeo = new THREE.BoxGeometry(0.25, 0.25, 0.25);
const fireMat = new THREE.MeshBasicMaterial({ color: 0xffa030 });
const fire2Mat = new THREE.MeshBasicMaterial({ color: 0xffe070 });
const zapMat = new THREE.MeshBasicMaterial({ color: 0xbfe4ff });
const SMOKE = [0x2e2b28, 0x3a3633, 0x48423c, 0x55504a];
const smokeCol = new THREE.Color();
const craters = [];
const sphereGeo = new THREE.SphereGeometry(1, 16, 12);
const craterGeo = new THREE.CircleGeometry(1, 20);
const craterMat = new THREE.MeshBasicMaterial({ color: 0x1e1e1e, transparent: true, opacity: 0.55, depthWrite: false });
function boom(p, R, shock = false) {
  const ball = new THREE.Mesh(sphereGeo, new THREE.MeshBasicMaterial({ color: shock ? 0x9fd0ff : 0xffdd77, transparent: true }));
  ball.position.copy(p); scene.add(ball); fx.push({ m: ball, t: 0, life: 0.45, type: 'ball', R, shock });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 32), new THREE.MeshBasicMaterial({ color: shock ? 0x8fc8ff : 0xffffff, transparent: true, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.set(p.x, 0.16, p.z); scene.add(ring); fx.push({ m: ring, t: 0, life: 0.5, type: 'ring', R: shock ? 4.5 : R });
  const light = new THREE.PointLight(shock ? 0x66aaff : 0xffaa33, 60, R * 9); light.position.copy(p).setY(p.y + 1.5); scene.add(light);
  fx.push({ m: light, t: 0, life: 0.4, type: 'light' });
  for (let k = 0; k < 14 + R * 4; k++) {
    const s = new THREE.Mesh(debrisGeo, shock ? zapMat : Math.random() < 0.5 ? fireMat : fire2Mat);
    s.position.copy(p);
    const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.9 + 0.2, Math.random() - 0.5).normalize().multiplyScalar(6 + Math.random() * 10);
    scene.add(s);
    fx.push({ m: s, v, t: 0, life: 0.6 + Math.random() * 0.5, type: 'spark' });
  }
  // dark smoke rolling out and up, and a pale dust ring along the ground
  const sr = R / 2.8, nSmoke = debrisCfg.dust ? 10 + Math.round(R * 3) : 3;
  for (let k = 0; k < nSmoke; k++) {
    const a = Math.random() * Math.PI * 2, s = Math.random(), sp = (2 + Math.random() * 3) * sr;
    spawnDust(p.x + Math.cos(a) * R * 0.3 * s, p.y + 0.2 + Math.random() * 0.8, p.z + Math.sin(a) * R * 0.3 * s,
      R * 0.45, R * (1.0 + Math.random() * 0.7), smokeCol.set(SMOKE[Math.floor(Math.random() * SMOKE.length)]), 2.4 + Math.random() * 2.2,
      Math.cos(a) * sp, 0.8 + Math.random() * 2, Math.sin(a) * sp, 0.8);
  }
  if (p.y < 2 && debrisCfg.dust) for (let k = 0; k < 9; k++) {
    const a = (k + Math.random() * 0.6) / 9 * Math.PI * 2;
    spawnDust(p.x + Math.cos(a) * R * 0.5, 0.35, p.z + Math.sin(a) * R * 0.5, R * 0.35, R * 0.9, smokeCol.set(0xb8ad9a), 1.6 + Math.random(),
      Math.cos(a) * 6 * sr, 0.15, Math.sin(a) * 6 * sr, 0.5);
  }
  if (p.y < 1.5) {
    const cr = new THREE.Mesh(craterGeo, craterMat); cr.rotation.x = -Math.PI / 2;
    cr.position.set(p.x, 0.16, p.z); cr.scale.setScalar(R * 0.7); scene.add(cr);
    craters.push(cr);
    if (craters.length > 40) scene.remove(craters.shift());   // old scorch marks fade out of the world
  }
  const me = chars[0];
  const dist = me ? me.pos.distanceTo(p) : 0;
  shake = Math.min(2, shake + (R / 2.8) * 0.8 * Math.max(0.15, 1 - dist / 40));
}
// lightning for the shock bomb
const boltMat = new THREE.LineBasicMaterial({ color: 0xcfe8ff, transparent: true });
function bolt(a, b) {
  const pts = [], n = 8;
  for (let i = 0; i <= n; i++) {
    const t = i / n, j = i === 0 || i === n ? 0 : 0.5;
    pts.push(new THREE.Vector3(a.x + (b.x - a.x) * t + (Math.random() - 0.5) * j, a.y + (b.y - a.y) * t + (Math.random() - 0.5) * j, a.z + (b.z - a.z) * t + (Math.random() - 0.5) * j));
  }
  const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), boltMat.clone());
  scene.add(l); fx.push({ m: l, t: 0, life: 0.3, type: 'bolt' });
}
function explode(p, owner, R = BOMB_R, opts = {}) {
  boom(p, R, opts.shock);
  const hit = new Set(), scorched = [];
  const RG = R * 1.3, RS = R + 1.4;   // glass shatters a bit further out; soot reaches further still
  const i0 = cell(p.x - RS), i1 = cell(p.x + RS), k0 = cell(p.z - RS), k1 = cell(p.z + RS);
  const j0 = Math.max(0, cell(p.y - RS)), j1 = Math.min(60, cell(p.y + RS));
  for (let i = i0; i <= i1; i++) for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) {
    const b = grid.get(ck(i, j, k));
    if (!b || !b.alive) continue;
    const dx = (i + 0.5) * CS - p.x, dy = (j + 0.5) * CS - p.y, dz = (k + 0.5) * CS - p.z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const reach = b.set.glass ? RG : R * (0.86 + Math.random() * 0.24);   // ragged edges, not a perfect ball
    if (d < reach) { destroyBlock(b, p, owner, 1); hit.add(b.bld); }
    else if (d < RS && !b.set.glass) scorched.push(b, d);
  }
  // soot on the bricks around the hole (builds up a little with every blast, never to black)
  for (let n = 0; n < scorched.length; n += 2) {
    const b = scorched[n], d = scorched[n + 1];
    if (!b.alive || (b.burn || 0) > 0.55) continue;
    const f = 0.6 + 0.4 * Math.min(1, Math.max(0, (d - R * 0.86) / (RS - R * 0.86)));
    b.burn = (b.burn || 0) + (1 - f);
    b.color.multiplyScalar(f); recolorBlock(b);
  }
  for (const bld of hit) collapse(bld, owner);
  for (const it of items) {
    const d = it.pos.distanceTo(p);
    if (d < R * 2.2) { const dir = it.pos.clone().sub(p).setY(0).normalize(); it.vel.add(dir.multiplyScalar(12 / (d + 1) + 2)); it.vel.y = 6; }
  }
  for (const c of chars) {
    if (c.ghost) continue;
    const d = c.pos.distanceTo(p);
    if (d < R * 1.6) {
      dropHeld(c, true); c.charge = -1;
      c.vel.add(c.pos.clone().sub(p).setY(0).normalize().multiplyScalar(14)); c.vy = Math.max(c.vy, 5); c.stun = 0.6;
      if (c === chars[0]) hurt(1);
    }
    // shock bomb: everyone close by is stunned and drops what they carry
    if (opts.shock && d < 7) {
      dropHeld(c, true); c.charge = -1; c.stun = Math.max(c.stun, 2.2);
      bolt(new THREE.Vector3(p.x, p.y + 0.5, p.z), new THREE.Vector3(c.pos.x, c.pos.y + 1, c.pos.z));
      if (c === chars[0]) { zapA = 1; toast('Shocked!'); }
    }
  }
  if (opts.shock) for (let n = 0; n < 6; n++) { const a = Math.random() * 6.28, r = 2 + Math.random() * 4; bolt(new THREE.Vector3(p.x, p.y + 0.5, p.z), new THREE.Vector3(p.x + Math.cos(a) * r, 0.3 + Math.random() * 2, p.z + Math.sin(a) * r)); }
  for (const bld of hit) if (bld.kind === 'house') checkHouse(bld);
}

// ---------- Bombs in flight, stuck, drilling or smoking ----------
const flying = [];
const SUB = 1 / 80;   // bomb physics step, shared by the preview, the bots' aim check and the real flight
function bombHits(p, owner) {
  if (p.y <= 0.35) return true;
  if (Math.abs(p.x) > MAPX || Math.abs(p.z) > MAPZ) return p.y < 4.2;   // boundary wall
  if (solidW(p.x, p.y, p.z, owner)) return true;                        // own bombs pass your own door
  return colliderTop(p.x, p.z) > p.y;
}
function charHit(p, owner) {
  for (const c of chars) {
    if (c === owner || c.ghost) continue;
    const dx = p.x - c.pos.x, dz = p.z - c.pos.z, dy = p.y - (c.pos.y + 0.9);
    if (dx * dx + dz * dz < 0.25 && Math.abs(dy) < 0.95) return c;
  }
  return null;
}
function launchBomb(c, P, v, kind) {
  clearHeld(c);
  const m = bombMesh(kind); m.position.copy(P); scene.add(m);
  flying.push({ m, v: v.clone(), owner: c, life: 0, t: 0, kind, state: 'fly' });
}
function lobVel(P, T) {
  const t = Math.max(0.75, Math.hypot(T.x - P.x, T.z - P.z) / 11);
  return new THREE.Vector3((T.x - P.x) / t, (T.y - P.y + 0.5 * G * t * t) / t, (T.z - P.z) / t);
}
// What happens when a bomb hits something. Returns true when the bomb is used up.
function impact(b, p, what, ch) {
  const P = p.clone();
  switch (b.kind) {
    case 'big': explode(P, b.owner, 4.2); shake = Math.min(2.5, shake + 0.6); return true;
    case 'cluster':
      explode(P, b.owner, 1.6);
      for (let n = 0; n < 4; n++) {
        const a = n * Math.PI / 2 + Math.random() * 0.8, sp = 3.5 + Math.random() * 3;
        const m = bombMesh('bomblet'); m.position.set(P.x, P.y + 0.4, P.z); scene.add(m);
        flying.push({ m, v: new THREE.Vector3(Math.cos(a) * sp, 5 + Math.random() * 2.5, Math.sin(a) * sp), owner: b.owner, life: 0, t: 0, kind: 'bomblet', state: 'fly' });
      }
      return true;
    case 'bomblet': explode(P, b.owner, 1.9); return true;
    case 'sticky':
      b.state = 'stuck'; b.fuse = 2.2; b.stuckTo = ch || null;
      if (!ch) p.addScaledVector(b.v.clone().normalize(), -0.22);
      if (ch === chars[0]) toast('A sticky bomb is stuck to you!'); else if (ch) toast(`${ch.name} has a sticky bomb on them!`);
      return false;
    case 'shock': explode(P, b.owner, 1.8, { shock: true }); return true;
    case 'drill':
      if (what === 'world' && P.y > 0.45) {
        const hv = Math.hypot(b.v.x, b.v.z);
        b.dir = hv > 2 ? new THREE.Vector3(b.v.x / hv, 0, b.v.z / hv) : b.v.clone().normalize();
        b.state = 'drill'; b.dist = 0; b.hitB = new Set();
        return false;
      }
      explode(P, b.owner, 2.8); return true;
    case 'fire': explode(P, b.owner, 2.3); startFire(P, b.owner); return true;
    case 'smoke':
      b.state = 'smoke'; b.t = 0; b.emit = 0;
      p.y = surfaceBelow(p.x, p.y + 0.3, p.z) + 0.23; b.m.rotation.set(0, 0, 0);
      return false;
    default: explode(P, b.owner, 2.8); return true;
  }
}
const _look = new THREE.Vector3(), SMOKE_GREY = new THREE.Color(0x9a9a98);
function updateBombs(dt) {
  for (let k = flying.length - 1; k >= 0; k--) {
    const b = flying[k], p = b.m.position;
    b.t += dt;
    let done = false;
    if (b.state === 'fly') {
      let what = null, ch = null;
      for (let left = dt; left > 1e-6 && !what;) {
        const s = Math.min(SUB, left); left -= s;
        b.v.y -= G * s; p.addScaledVector(b.v, s); b.life += s;
        if (b.life > 0.06) { if (bombHits(p, b.owner)) what = 'world'; else if ((ch = charHit(p, b.owner))) what = 'char'; }
      }
      if (b.kind === 'drill') b.m.lookAt(_look.copy(p).add(b.v)); else b.m.rotation.x += dt * 8;
      if (what) done = impact(b, p, what, ch);
    } else if (b.state === 'stuck') {
      b.fuse -= dt;
      if (b.stuckTo) { if (b.stuckTo.ghost) b.stuckTo = null; else p.set(b.stuckTo.pos.x, b.stuckTo.pos.y + 1.15, b.stuckTo.pos.z); }
      b.m.scale.setScalar(Math.sin(b.t * (8 + (2.2 - b.fuse) * 14)) > 0 ? 1.15 : 1);   // blinks faster and faster
      if (b.fuse <= 0) { explode(p.clone(), b.owner, 3.0); done = true; }
    } else if (b.state === 'drill') {
      const step = 8 * dt;
      p.addScaledVector(b.dir, step); b.dist += step;
      b.m.lookAt(_look.copy(p).add(b.dir)); b.m.rotateZ(b.t * 30);
      // bore a tunnel: every brick close to the drill bit breaks
      const r = 0.65;
      for (let i = cell(p.x - r); i <= cell(p.x + r); i++) for (let kk = cell(p.z - r); kk <= cell(p.z + r); kk++) for (let j = Math.max(0, cell(p.y - r)); j <= cell(p.y + r); j++) {
        const bl = grid.get(ck(i, j, kk));
        if (bl && bl.alive && Math.hypot((i + 0.5) * CS - p.x, (j + 0.5) * CS - p.y, (kk + 0.5) * CS - p.z) < r) { destroyBlock(bl, p, b.owner, 0.35); b.hitB.add(bl.bld); }
      }
      if (Math.random() < 0.5) spawnDust(p.x, p.y, p.z, 0.4, 1.2, smokeCol.set(0x9a9286), 1, (Math.random() - 0.5), 0.5, (Math.random() - 0.5), 0.5);
      if (b.dist >= 2.8 || p.y <= 0.35 || Math.abs(p.x) > MAPX || Math.abs(p.z) > MAPZ) {
        for (const bld of b.hitB) collapse(bld, b.owner);
        explode(p.clone(), b.owner, 2.8); done = true;
        for (const bld of b.hitB) if (bld.kind === 'house') checkHouse(bld);
      }
    } else if (b.state === 'smoke') {
      if (b.t < 9) {
        b.emit -= dt;
        while (b.emit <= 0) {
          b.emit += 0.06;
          spawnDust(p.x + (Math.random() - 0.5) * 0.4, p.y + 0.3, p.z + (Math.random() - 0.5) * 0.4, 1.2, 4.5 + Math.random() * 2.5,
            smokeCol.copy(SMOKE_GREY).multiplyScalar(0.85 + Math.random() * 0.3), 6 + Math.random() * 2,
            (Math.random() - 0.5) * 2.2, 0.5 + Math.random() * 0.8, (Math.random() - 0.5) * 2.2, 0.88);
        }
      }
      if (b.t > 11) done = true;
    }
    if (done) { scene.remove(b.m); flying.splice(k, 1); }
  }
}

// ---------- Fire (fire bomb) ----------
const fires = [];
const FLAME = [0xff7a1a, 0xffa428, 0xffd24a, 0xff5a10];
function startFire(p, owner) {
  const light = new THREE.PointLight(0xff7a22, 30, 10); light.position.set(p.x, Math.max(0.2, p.y - 0.5) + 1, p.z); scene.add(light);
  fires.push({ x: p.x, y: Math.max(0.2, p.y - 0.5), z: p.z, t: 0, life: 7, owner, tick: 0, emit: 0, light, burned: new Set(), hurtT: 0 });
}
function updateFires(dt) {
  for (let k = fires.length - 1; k >= 0; k--) {
    const f = fires[k];
    f.t += dt; f.tick -= dt; f.emit -= dt; f.hurtT -= dt;
    const fade = Math.max(0, Math.min(1, (f.life - f.t) / 1.5));
    while (f.emit <= 0) {
      f.emit += 0.045;
      spawnDust(f.x + (Math.random() - 0.5) * 2.6, f.y + 0.2 + Math.random() * 0.6, f.z + (Math.random() - 0.5) * 2.6, 0.45, 1.3,
        smokeCol.set(FLAME[Math.floor(Math.random() * FLAME.length)]), 0.55 + Math.random() * 0.4, 0, 2.5 + Math.random() * 2, 0, 0.9 * fade);
      if (Math.random() < 0.15) spawnDust(f.x + (Math.random() - 0.5) * 2, f.y + 1.5, f.z + (Math.random() - 0.5) * 2, 0.8, 2.6, smokeCol.set(0x3a3633), 2.5, 0, 1.6, 0, 0.5 * fade);
    }
    f.light.intensity = (22 + Math.random() * 18) * fade;
    if (f.tick <= 0) {
      f.tick = 0.3;
      // the fire eats a couple of bricks around the edge of its hole, creeping further out as it burns
      let ate = 0;
      for (let n = 0; n < 20 && ate < 2; n++) {
        const a = Math.random() * 6.28, r = 1.5 + Math.random() * (1.4 + f.t * 0.25);
        const b = grid.get(ck(cell(f.x + Math.cos(a) * r), cell(f.y - 0.4 + Math.random() * 2.8), cell(f.z + Math.sin(a) * r)));
        if (b && b.alive) { destroyBlock(b, { x: f.x, y: f.y, z: f.z }, f.owner, 0.2); f.burned.add(b.bld); ate++; }
      }
      if (Math.floor(f.t) !== Math.floor(f.t - 0.3)) for (const bld of f.burned) collapse(bld, f.owner);
    }
    if (f.hurtT <= 0) {
      f.hurtT = 0.8;
      for (const c of chars) {
        if (c.ghost || Math.hypot(c.pos.x - f.x, c.pos.z - f.z) > 1.8 || Math.abs(c.pos.y - f.y) > 1.5) continue;
        dropHeld(c, true); c.stun = Math.max(c.stun, 0.35);
        c.vel.add(new THREE.Vector3(c.pos.x - f.x, 0, c.pos.z - f.z).normalize().multiplyScalar(5));
        if (c === chars[0]) hurt(0.6);
      }
    }
    if (f.t >= f.life) {
      scene.remove(f.light);
      for (const bld of f.burned) { collapse(bld, f.owner); if (bld.kind === 'house') checkHouse(bld); }
      fires.splice(k, 1);
    }
  }
}

// ---------- Punch / steal ----------
function nearestChar(c, f, maxD) {
  let best = null, bd = maxD;
  for (const o of chars) { if (o === c || !f(o)) continue; const d = o.pos.distanceTo(c.pos); if (d < bd) { bd = d; best = o; } }
  return best;
}
const vm = { root: new THREE.Group(), hand: null, lhand: null, item: null, spark: null, key: null, swayX: 0, swayY: 0, throwT: 0, punchT: 0, lpunch: false, pickT: 0, t: 0 };
function punch(c, t) {
  if (c.punchCD > 0) return;
  c.punchCD = 0.8;
  if (c === chars[0]) { vm.punchT = 0.28; vm.lpunch = !!c.held; }
  c.g.scale.set(1.25, 0.85, 1.25); setTimeout(() => c.g.scale.set(1, 1, 1), 120);
  if (t === undefined) t = nearestChar(c, o => !o.ghost, 1.9);
  if (!t) return;
  if (t.held === 'code') toast(`${c.name} knocked the code loose!`);
  dropHeld(t, true); t.charge = -1;
  t.vel.add(t.pos.clone().sub(c.pos).setY(0).normalize().multiplyScalar(c.ghost ? 6 : 9)); t.stun = 0.35;
  if (t === chars[0]) hurt(0.55);
}

// ---------- The workbench blueprint (player) ----------
const bp = { open: false, slots: [], craftT: -1, craftMix: null, craftKind: null, lastMix: null, msg: '', msgT: 0, fresh: new Set() };
function stockOf(h) {
  const s = { ...h.parts };
  if (bp.craftT < 0) for (const k of bp.slots) s[k]--;
  return s;
}
function bpFlash(m) { bp.msg = m; bp.msgT = 2.5; }
function openBlueprint() {
  const h = chars[0].house;
  // parts may have been stolen since: drop slots that are no longer covered
  const left = { ...h.parts }; bp.slots = bp.slots.filter(k => left[k]-- > 0);
  bp.open = true; chars[0].charge = -1; hideArc();
  bpOpen();
}
function closeBlueprint() {
  if (!bp.open) return;
  const h = chars[0].house;
  if (bp.craftT >= 0) { for (const k of bp.craftMix) h.parts[k]++; bp.craftT = -1; refreshPile(h); toast('Building stopped. Parts back in storage.'); }
  bp.open = false;
  bpClose();
}
function bpAction(act) {
  if (!act) return;
  const me = chars[0], h = me.house;
  const [a, arg] = act.split(':');
  const busy = bp.craftT >= 0;
  if (a === 'add') { if (!busy && bp.slots.length < 5 && stockOf(h)[arg] > 0) bp.slots.push(arg); else if (!busy && stockOf(h)[arg] <= 0) bpFlash(`No ${PARTS[arg].plural} left.`); }
  else if (a === 'rem') { if (!busy) bp.slots.splice(+arg, 1); }
  else if (a === 'pop') { if (!busy) bp.slots.pop(); }
  else if (a === 'repeat') {
    if (busy || !bp.lastMix) return;
    const st = { ...h.parts };
    if (bp.lastMix.every(k => st[k]-- > 0)) bp.slots = bp.lastMix.slice(); else bpFlash('Not enough parts for that mix.');
  } else if (a === 'build') {
    if (busy || bp.slots.length !== 5) return;
    for (const k of bp.slots) h.parts[k]--;
    bp.craftMix = bp.slots.slice(); bp.craftKind = bombFor(mixOf(bp.slots)); bp.craftT = 0;
    refreshPile(h);
  } else if (a === 'take') {
    const i = +arg;
    if (me.held) { bpFlash('Your hands are full.'); return; }
    if (h.bombs[i]) { const k = h.bombs.splice(i, 1)[0]; give(me, 'bomb', k); refreshPile(h); closeBlueprint(); }
  } else if (a === 'close') closeBlueprint();
}
function updateBlueprint(me, dt) {
  const h = me.house;
  if (me.stun > 0 || me.ghost || h.destroyed || !inside(h, me.pos, 0.3)) { if (me.stun > 0) toast('Knocked away from the workbench!'); closeBlueprint(); return; }
  if (bp.msgT > 0 && (bp.msgT -= dt) <= 0) bp.msg = '';
  if (bp.freshT > 0 && (bp.freshT -= dt) <= 0) bp.fresh = new Set();   // the new sketch draws itself once
  if (bp.craftT >= 0) {
    bp.craftT += dt;
    if (bp.craftT >= CRAFT_TIME) {
      const kind = bp.craftKind;
      h.bombs.push(kind); bp.lastMix = bp.craftMix; bp.slots = []; bp.craftT = -1;
      refreshPile(h);
      if (!known.has(kind)) { known.add(kind); saveKnown(known); bp.fresh = new Set([kind]); bp.freshT = 2.5; toast(`New blueprint drawn: ${BOMBS[kind].name}!`); refreshCatalog(); }
      else toast(`Built a ${BOMBS[kind].name}.`);
    }
  }
  const full = bp.slots.length === 5;
  bpRender({
    stock: stockOf(h), slots: bp.craftT >= 0 ? bp.craftMix : bp.slots, result: full || bp.craftT >= 0 ? bombFor(mixOf(bp.craftT >= 0 ? bp.craftMix : bp.slots)) : null,
    known, fresh: bp.fresh, crafting: bp.craftT >= 0 ? bp.craftT / CRAFT_TIME : -1, bombs: h.bombs, canRepeat: !!bp.lastMix, handsFull: !!me.held, msg: bp.msg,
  });
}

// ---------- Input (pointer lock) ----------
const keys = {};
let ePressed = false, wantPress = false, wantDrop = false, wantPunch = false, wantJump = false, mouseL = false, locked = false;
const look = { yaw: 0, pitch: 0 };
function clearInput() {
  for (const k in keys) keys[k] = false;
  ePressed = wantPress = wantDrop = wantPunch = wantJump = mouseL = false;
}
const BP_KEYS = { Digit1: 'add:pipe', Digit2: 'add:wire', Digit3: 'add:powder', Digit4: 'add:battery', Numpad1: 'add:pipe', Numpad2: 'add:wire', Numpad3: 'add:powder', Numpad4: 'add:battery',
  Backspace: 'pop', Delete: 'pop', Enter: 'build', NumpadEnter: 'build', Space: 'build', KeyR: 'repeat', KeyE: 'close', KeyQ: 'close', Tab: 'close' };
addEventListener('keydown', e => {
  if (e.code === 'Space' || e.code === 'Tab' || (e.code === 'Backspace' && bp.open)) e.preventDefault();
  if (bp.open && locked) {   // the blueprint takes the keyboard while it is open
    if (!e.repeat && BP_KEYS[e.code]) bpAction(BP_KEYS[e.code]);
    keys[e.code] = false;
    return;
  }
  if (!keys[e.code]) {
    if (e.code === 'KeyV') toggleView();
    if (locked) {
      if (e.code === 'KeyE') ePressed = true;
      if (e.code === 'Space') wantJump = true;
      if (e.code === 'KeyQ') wantDrop = true;
      if (e.code === 'KeyF') wantPunch = true;
    }
  }
  if (locked) keys[e.code] = true;
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', clearInput);
addEventListener('mousemove', e => {
  if (!locked) return;
  if (bp.open) { bpMove(e.movementX, e.movementY); return; }
  const k = MOUSE_K * settings.sens;
  look.yaw -= e.movementX * k;
  look.pitch = clamp(look.pitch - e.movementY * k * (settings.invert ? -1 : 1), -1.5, 1.5);
  vm.swayX = clamp(vm.swayX - e.movementX * 0.00025, -0.04, 0.04);
  vm.swayY = clamp(vm.swayY + e.movementY * 0.00025, -0.04, 0.04);
});
addEventListener('mousedown', e => {
  if (!locked) return;
  if (bp.open) { if (e.button === 0) bpAction(bpClick()); else if (e.button === 2) closeBlueprint(); return; }
  if (e.button === 0) { mouseL = true; wantPress = true; }
  if (e.button === 2) wantPunch = true;
});
addEventListener('mouseup', e => { if (e.button === 0) mouseL = false; });
addEventListener('contextmenu', e => e.preventDefault());
function lockMouse() {
  try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => { $('pauseMsg').textContent = 'The mouse could not be locked. Click Resume again.'; }); }
  catch (e) { /* old browser: pointerlockerror handles it */ }
}
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === canvas;
  if (locked && document.activeElement && document.activeElement.blur) document.activeElement.blur();   // Space must not re-press a menu button
  clearInput();
  if (chars[0]) chars[0].charge = -1;
  if (!locked && bp.open) closeBlueprint();
  showPause(!locked && running && !over);
  if (locked) $('pauseMsg').textContent = '';
});
document.addEventListener('pointerlockerror', () => { $('pauseMsg').textContent = 'The mouse could not be locked. Click Resume again.'; });

const fwd = new THREE.Vector3(), right = new THREE.Vector3();
function camForward(out) {
  const cp = Math.cos(look.pitch);
  return out.set(Math.sin(look.yaw) * cp, Math.sin(look.pitch), Math.cos(look.yaw) * cp);
}
function camRight(out) { return out.set(-Math.cos(look.yaw), 0, Math.sin(look.yaw)); }

// ---------- Aiming what you look at ----------
const _d = new THREE.Vector3(), _eye = new THREE.Vector3(), _o = new THREE.Vector3(), _tv = new THREE.Vector3(), _flat = new THREE.Vector3();
function coneItem(eye, dir) {
  let best = null, bs = -Infinity;
  for (const it of items) {
    if (Math.abs(it.vel.y) > 1) continue;   // still flying
    _d.subVectors(it.pos, eye); const d = _d.length();
    if (d > REACH || d < 1e-3) continue;
    const dot = _d.dot(dir) / d;
    if (dot < (d < 1.7 ? 0.35 : 0.72)) continue;   // stuff at your feet is easy to grab
    const s = dot - d * 0.05; if (s > bs) { bs = s; best = it; }
  }
  return best;
}
function coneChar(c, eye, dir, f, maxD) {
  let best = null, bs = -Infinity;
  for (const o of chars) {
    if (o === c || !f(o)) continue;
    _d.copy(o.pos); _d.y += 0.9; _d.sub(eye); const d = _d.length();
    if (d > maxD || d < 1e-3) continue;
    const dot = _d.dot(dir) / d;
    if (dot < (d < 1.1 ? 0.2 : 0.6)) continue;
    const s = dot - d * 0.05; if (s > bs) { bs = s; best = o; }
  }
  return best;
}
let lookedItem = null;
function setLooked(it) {
  if (lookedItem === it) return;
  if (lookedItem) lookedItem.m.scale.setScalar(1);
  lookedItem = it;
}
function stealTarget(c, eye, dir) {
  if (c.held || c.ghost) return null;
  const v = coneChar(c, eye, dir, o => o.held && !o.ghost, 2.3);
  if (v) return { kind: 'char', v };
  for (const h of houses) if (h !== c.house && inside(h, c.pos) && (h.bombs.length > 0 || PART_KEYS.some(k => h.parts[k] > 0))) return { kind: 'house', h };
  return null;
}
function doSteal(c, st) {
  if (st.kind === 'char') {
    const t = st.v.held, k = st.v.heldKind; clearHeld(st.v); st.v.charge = -1; give(c, t, k);
    toast(`${c.name} stole a ${itemName(t, k)} from ${st.v.name}!`); if (st.v === chars[0]) hurt(0.4);
  } else {
    const h = st.h;
    if (h.bombs.length) give(c, 'bomb', h.bombs.pop());
    else { const opts = PART_KEYS.filter(k => h.parts[k] > 0), k = opts[Math.floor(Math.random() * opts.length)]; h.parts[k]--; give(c, 'part', k); }
    refreshPile(h); toast(`${c.name} robbed ${NAMES[h.i]}'s house!`);
  }
}

// ---------- Throw arc preview ----------
const arcDots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.06, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffe2a0, transparent: true, opacity: 0.9 }), 60);
arcDots.frustumCulled = false; arcDots.visible = false; scene.add(arcDots);
const landRing = new THREE.Mesh(new THREE.RingGeometry(BOMB_R - 0.2, BOMB_R, 40), new THREE.MeshBasicMaterial({ color: 0xff5533, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }));
landRing.rotation.x = -Math.PI / 2; landRing.visible = false; scene.add(landRing);
const _m4 = new THREE.Matrix4(), _ap = new THREE.Vector3(), _av = new THREE.Vector3();
function drawArc(P, V, owner, kind) {
  _ap.copy(P); _av.copy(V);
  let n = 0;
  for (let s = 1; s <= 320; s++) {
    _av.y -= G * SUB; _ap.addScaledVector(_av, SUB);
    if (s > 4 && bombHits(_ap, owner)) break;
    if (s % 3 === 0 && n < 60) { _m4.makeTranslation(_ap.x, _ap.y, _ap.z); arcDots.setMatrixAt(n++, _m4); }
  }
  arcDots.count = n; arcDots.instanceMatrix.needsUpdate = true; arcDots.visible = true;
  const R = kind === 'cluster' ? 3.4 : BOMBS[kind].R || 1.5;
  landRing.scale.setScalar(R / BOMB_R); landRing.material.color.setHex(BOMBS[kind].ring);
  landRing.position.set(_ap.x, _ap.y < 0.6 ? 0.18 : _ap.y, _ap.z); landRing.visible = true;
}
function hideArc() { arcDots.visible = false; landRing.visible = false; }
function throwOrigin(c, out) {
  camRight(right);
  if (settings.view === 'fp') return out.copy(c.pos).setY(c.pos.y + EYE - 0.2).addScaledVector(fwd, 0.45).addScaledVector(right, 0.22);
  _flat.set(Math.sin(look.yaw), 0, Math.cos(look.yaw));
  return out.copy(c.pos).setY(c.pos.y + 1.5).addScaledVector(right, 0.3).addScaledVector(_flat, 0.35);
}
function throwVel(charge, out) {
  const p = Math.min(1.45, look.pitch + 0.2);   // a level look gives a gentle lob
  const cp = Math.cos(p);
  return out.set(Math.sin(look.yaw) * cp, Math.sin(p), Math.cos(look.yaw) * cp).multiplyScalar(THROW_V_MIN + (THROW_V_MAX - THROW_V_MIN) * charge);
}
// Would a bot's lob hit the target house?
function lobHits(P, V, owner, target, ap) {
  _ap.copy(P); _av.copy(V);
  for (let s = 1; s <= 400; s++) {
    _av.y -= G * SUB; _ap.addScaledVector(_av, SUB);
    if (s > 4 && bombHits(_ap, owner)) {
      const b = grid.get(ck(cell(_ap.x), cell(_ap.y), cell(_ap.z)));
      return (b && b.alive && b.bld === target) || Math.hypot(_ap.x - ap.x, _ap.z - ap.z) < 2.5;
    }
  }
  return false;
}

// ---------- Movement ----------
function move(c, mx, mz, dt) {
  if (c.stun > 0) { c.stun -= dt; mx = mz = 0; }
  const len = Math.hypot(mx, mz);
  if (len > 0) { mx /= len; mz /= len; }
  const sp = (c.ghost ? 7.5 : (c.held ? 5.5 : 7)) * (c.ghost || c.onGround ? 1 : 0.85);
  c.pos.x += (mx * sp + c.vel.x) * dt; c.pos.z += (mz * sp + c.vel.z) * dt;
  c.vel.multiplyScalar(Math.max(0, 1 - 6 * dt));
  if (len > 0 && c.isBot) c.face = Math.atan2(mx, mz);
  collide(c);
  c.landed = 0;
  if (c.ghost) { c.pos.y = 0; c.vy = 0; c.onGround = true; }
  else {
    c.vy -= G * dt;
    if (c.vy > 0 && headBump(c)) c.vy = 0;
    c.pos.y += c.vy * dt;
    const fl = floorAt(c);
    if (c.pos.y <= fl) { if (c.vy < -5) c.landed = -c.vy; c.pos.y = fl; c.vy = 0; c.onGround = true; }
    else c.onGround = false;
  }
  c.moving = len > 0;
  c.g.rotation.y = c.face;
  c.bob += dt * (len > 0 ? 12 : 3);
  c.body.position.y = 0.8 + Math.abs(Math.sin(c.bob)) * (len > 0 && c.onGround ? 0.12 : 0.03) + (c.ghost ? 0.4 + Math.sin(c.bob) * 0.1 : 0);
}

let hintText = '', progVal = 0, hot = false;
function updatePlayer(c, dt) {
  camForward(fwd);
  const h = c.house;
  if (bp.open) {   // at the workbench: you stand still, the world keeps going
    move(c, 0, 0, dt);
    hintText = ''; progVal = 0; hot = false; setLooked(null);
    updateBlueprint(c, dt);
    return;
  }
  const sy = Math.sin(look.yaw), cy = Math.cos(look.yaw);
  const ix = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0), iz = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
  c.face = look.yaw;
  if (wantJump && c.onGround && !c.ghost && c.stun <= 0) c.vy = JUMP_V;
  move(c, sy * iz - cy * ix, cy * iz + sy * ix, dt);
  hintText = ''; progVal = 0;
  _eye.copy(c.pos); _eye.y += EYE;
  const near = !c.ghost && !c.held ? coneItem(_eye, fwd) : null;
  setLooked(near);
  const st = stealTarget(c, _eye, fwd);
  const atNuke = c.held === 'code' && Math.hypot(c.pos.x - nukePos.x, c.pos.z - nukePos.z) < 3;
  const atBench = !c.ghost && !h.destroyed && inside(h, c.pos) && Math.hypot(c.pos.x - h.bench.x, c.pos.z - h.bench.z) < BENCH_REACH;
  const canTakeNow = () => !c.ghost && !c.held && inside(h, c.pos) && h.bombs.length > 0;
  let tookItem = false;
  if (ePressed && !c.ghost) {
    if (near && !c.held) {
      give(c, near.type, near.kind); removeItem(near); setLooked(null); tookItem = true;
      if (near.type === 'code') toast('You found a strange code… somewhere there must be a nuke.');
    } else if (atBench) openBlueprint();
    else if (canTakeNow()) { give(c, 'bomb', h.bombs.pop()); refreshPile(h); }
  }
  if (bp.open) return;
  const canTake = canTakeNow();   // checked again: E may just have changed what you hold
  if (tookItem) setLooked(null);
  if (keys.KeyE && atNuke) {
    c.nukeT += dt; progVal = c.nukeT / NUKE_TIME; hintText = 'Entering launch code…';
    if (c.nukeT >= NUKE_TIME) nukeWin(c);
  } else if (keys.KeyE && st && !near) {
    c.stealT += dt; progVal = c.stealT / STEAL_TIME; hintText = 'Stealing…';
    if (c.stealT >= STEAL_TIME) { doSteal(c, st); c.stealT = 0; }
  } else { c.stealT = 0; c.nukeT = 0; }
  if (!hintText) {
    if (atNuke) hintText = 'Hold E to enter the launch code';
    else if (near) hintText = `E  pick up ${itemName(near.type, near.kind)}`;
    else if (atBench) hintText = 'E  open the blueprint';
    else if (canTake) hintText = `E  take the ${BOMBS[h.bombs[h.bombs.length - 1]].name}`;
    else if (st) hintText = st.kind === 'char' ? `Hold E  steal from ${st.v.name}` : 'Hold E  steal from storage';
    else if (c.held === 'bomb') hintText = c.charge >= 0 ? 'Release to throw' : `${BOMBS[c.heldKind].name}: hold click to charge, release to throw`;
  }
  // throwing: hold to charge, release to throw (a quick click is a short toss)
  if (c.held === 'bomb' && !c.ghost) {
    if (wantPress && c.charge < 0) c.charge = 0;
    if (c.charge >= 0) {
      if (mouseL) c.charge = Math.min(1, c.charge + dt / CHARGE_TIME);
      throwOrigin(c, _o); throwVel(c.charge, _tv);
      if (!mouseL) { launchBomb(c, _o, _tv, c.heldKind); c.charge = -1; vm.throwT = 0.35; hideArc(); }
      else drawArc(_o, _tv, c, c.heldKind);
    } else hideArc();
  } else { c.charge = -1; hideArc(); }
  if (wantDrop) { dropHeld(c, false); c.charge = -1; }
  if (wantPunch) punch(c, coneChar(c, _eye, fwd, o => !o.ghost, 2.2));
  hot = !!(near || st || atNuke || atBench);
  if (lookedItem) lookedItem.m.scale.setScalar(1.2 + Math.sin(clock * 8) * 0.08);
}

// ---------- Bots ----------
function randStreet() { return MAPD.randStreet(Math.random); }
// Closest point on a building's outer wall, nudged into it so a bomb aimed there hits.
function wallPointToward(h, p) {
  const x = clamp(p.x, h.x0 - 0.5, h.x1 + 0.5), z = clamp(p.z, h.z0 - 0.5, h.z1 + 0.5);
  return new THREE.Vector3(x + (h.cx - x) * 0.06, 1.3, z + (h.cz - z) * 0.06);
}
// The way in and out of your own house is the door.
function doorStep(c, h, cin) {
  const rx = c.pos.x - h.cx, rz = c.pos.z - h.cz;
  const along = rx * h.f.x + rz * h.f.z, perp = rx * h.s.x + rz * h.s.z;
  const onAxis = Math.abs(perp) < 0.8;
  if (cin) return onAxis && along > h.hd - 2.5 ? h.doorOut : h.doorIn;
  return onAxis && along > h.hd - 2.5 && along < h.hd + 2.5 ? h.doorIn : h.doorOut;
}
function pathStep(c, t) {
  const ai = c.ai;
  if (!ai.path || ai.repath <= 0 || Math.hypot(ai.pathTo.x - t.x, ai.pathTo.z - t.z) > 2) {
    ai.path = findPath(c.pos, t, c) || []; ai.pathTo = { x: t.x, z: t.z }; ai.repath = 2;
  }
  const P = ai.path;
  while (P.length && Math.hypot(P[0].x - c.pos.x, P[0].z - c.pos.z) < 1) P.shift();
  if (P.length > 1 && clearLine(c.pos, P[1], c)) P.shift();
  return P.length ? P[0] : t;
}
// Next point to walk to on the way to dest: straight if nothing is in the way, else along the path network.
function route(c, dest) {
  const h = c.house;
  const cin = inside(h, c.pos, 0.2), din = inside(h, dest, 0.2);
  if (cin !== din) { const t = doorStep(c, h, cin); if (cin) return t; dest = t; }
  else if (cin) return dest;
  if (clearLine(c.pos, dest, c)) { c.ai.path = null; return dest; }
  return pathStep(c, dest);
}
function itemReachable(c, it) {
  if (it.pos.y > 0.75 || Math.abs(it.vel.y) > 1) return false;
  if ((c.ai.skip.get(it) || 0) > clock) return false;
  for (const h of houses) if (h !== c.house && !h.destroyed && inside(h, it.pos, 0.6)) return false;
  for (const s of stores) if (!s.ruined && it.pos.x > s.x0 - 0.5 && it.pos.x < s.x1 + 0.5 && it.pos.z > s.z0 - 0.5 && it.pos.z < s.z1 + 0.5) return false;
  return true;
}
function nearestItem(c, f) {
  let best = null, bd = Infinity;
  for (const it of items) { if (!f(it)) continue; const d = it.pos.distanceTo(c.pos); if (d < bd) { bd = d; best = it; } }
  return best;
}
function updateBot(c, dt) {
  const ai = c.ai; ai.throwCD -= dt; ai.repath -= dt;
  let dest = null;
  const wander = () => {
    ai.wanderT -= dt;
    if (!ai.wander || ai.wanderT <= 0 || Math.hypot(ai.wander.x - c.pos.x, ai.wander.z - c.pos.z) < 1.5) { const [x, z] = randStreet(); ai.wander = new THREE.Vector3(x, 0, z); ai.wanderT = 8; }
    return ai.wander;
  };
  if (c.ghost) {
    const t = nearestChar(c, o => o.held && !o.ghost, 50);
    let gx = 0, gz = 0;
    if (t) { gx = t.pos.x - c.pos.x; gz = t.pos.z - c.pos.z; if (c.pos.distanceTo(t.pos) < 1.6) punch(c); }
    else { const w = wander(); gx = w.x - c.pos.x; gz = w.z - c.pos.z; }
    if (Math.hypot(gx, gz) < 0.3) gx = gz = 0;
    move(c, gx, gz, dt);   // ghosts float straight through everything
    return;
  }
  if (c.held === 'bomb') {
    if (!ai.target || ai.target.destroyed) {
      const opts = houses.filter(h => h !== c.house && !h.destroyed);
      ai.target = opts[Math.floor(Math.random() * opts.length)] || null; ai.apT = 0;
    }
    if (!ai.target) dest = wander();
    else {
      ai.apT -= dt;
      if (ai.apT <= 0 || !ai.ap) { ai.ap = wallPointToward(ai.target, c.pos); ai.apT = 1; }
      const ap = ai.ap, d = Math.hypot(ap.x - c.pos.x, ap.z - c.pos.z);
      if (inside(c.house, c.pos, 1.1) || d > 15) dest = ai.target.gate;   // walk to the front of the target house
      else if (ai.throwCD <= 0) {
        const P = c.pos.clone().setY(c.pos.y + 1.8), V = lobVel(P, ap);
        if (d < 5 || lobHits(P, V, c, ai.target, ap)) {
          c.face = Math.atan2(ap.x - c.pos.x, ap.z - c.pos.z);
          launchBomb(c, P, V, c.heldKind); ai.target = null; ai.throwCD = 1;
        } else { dest = ai.target.gate; ai.throwCD = 0.3; }
      } else dest = ai.target.gate;
    }
  } else if (c.held === 'part') {
    dest = c.house.center;
  } else if (c.held) {
    dropHeld(c, false);
  } else if (c.house.bombs.length > 0) {
    if (inside(c.house, c.pos)) { give(c, 'bomb', c.house.bombs.pop()); refreshPile(c.house); }
    else dest = c.house.center;
  } else {
    const v = nearestChar(c, o => o.held && !o.ghost, 1.8);
    if (v && Math.random() < 0.03) punch(c);
    const it = nearestItem(c, i => i.type === 'part' && itemReachable(c, i));
    if (it !== ai.item) { ai.item = it; ai.itemT = 0; }
    ai.itemT += dt;
    if (it && ai.itemT > 14) { ai.skip.set(it, clock + 25); ai.item = null; }   // can't get to it: forget it for a while
    if (it) {
      if (Math.hypot(c.pos.x - it.pos.x, c.pos.z - it.pos.z) < 1.2 && it.pos.y - c.pos.y < 1) { if (lookedItem === it) setLooked(null); give(c, 'part', it.kind); removeItem(it); ai.item = null; }
      else dest = it.pos;
    } else dest = wander();
  }
  let mx = 0, mz = 0;
  if (dest) {
    ai.routeT -= dt;
    if (ai.routeT <= 0 || !ai.wp || ai.lastDest !== dest || Math.hypot(ai.wp.x - c.pos.x, ai.wp.z - c.pos.z) < 0.7) {
      ai.wp = route(c, dest); ai.routeT = 0.25; ai.lastDest = dest;
    }
    const dx = ai.wp.x - c.pos.x, dz = ai.wp.z - c.pos.z, d = Math.hypot(dx, dz);
    if (d > 0.3) { mx = dx / d; mz = dz / d; }
  }
  // unstick: if not progressing, sidestep for a moment and plan again
  ai.stuckT += dt;
  if (ai.stuckT > 0.8) {
    if (ai.last.distanceTo(c.pos) < 0.6 && (mx || mz)) { ai.side = 0.7; ai.sideDir = Math.random() < 0.5 ? 1 : -1; ai.repath = 0; ai.routeT = 0; }
    ai.last.copy(c.pos); ai.stuckT = 0;
  }
  if (ai.side > 0) { ai.side -= dt; const t = mx; mx = -mz * ai.sideDir + mx * 0.3; mz = t * ai.sideDir + mz * 0.3; }
  move(c, mx, mz, dt);
}

// ---------- Common character logic ----------
function updateCommon(c, dt) {
  c.punchCD -= dt;
  if (c.held === 'part' && !c.ghost && !c.house.destroyed && inside(c.house, c.pos)) {
    c.house.parts[c.heldKind]++; clearHeld(c); refreshPile(c.house);
  }
}
// Bots build at their own bench on their own; your bench only works through the blueprint.
function updateHouses(dt, t) {
  for (const h of houses) {
    const o = h.owner;
    let glow = 0.08;
    if (o && !h.destroyed && o.isBot) {
      if (h.craftT < 0) {
        const m = chooseMix(h.parts);
        if (m) { for (const k of PART_KEYS) h.parts[k] -= m[k]; h.craftKind = m.kind; h.craftT = 0; refreshPile(h); }
      } else {
        h.craftT += dt;
        if (h.craftT >= CRAFT_TIME) { h.bombs.push(h.craftKind); h.craftT = -1; refreshPile(h); }
      }
      if (h.craftT >= 0) glow = 0.6 + Math.sin(t * 20) * 0.4;
    } else if (o && o === chars[0]) {
      glow = bp.craftT >= 0 ? 0.7 + Math.sin(t * 20) * 0.3 : (Math.hypot(o.pos.x - h.bench.x, o.pos.z - h.bench.z) < BENCH_REACH && inside(h, o.pos) ? 0.45 : 0.1);
    }
    h.paperMat.emissiveIntensity = glow;
  }
}

// ---------- Spawning ----------
let spawnT = 0;
function spawnParts(dt) {
  spawnT -= dt;
  if (spawnT > 0) return;
  spawnT = 1.5;
  if (items.filter(i => i.type === 'part').length >= MAX_PARTS) return;
  const alive = chars.filter(c => !c.ghost);
  if (alive.length > 1 && Math.random() < 0.3) {
    // comeback: bonus part on the sidewalk in front of whoever is last
    const last = alive.reduce((a, b) => (b.score < a.score ? b : a));
    const h = last.house, a = 0.5 + Math.random() * 2.5, b = (Math.random() - 0.5) * 6;
    spawnItem('part', h.gate.x + h.f.x * a + h.s.x * b, h.gate.z + h.f.z * a + h.s.z * b, null, 3, randomPart());
  } else {
    const [x, z] = randStreet(); spawnItem('part', x, z, null, 3, randomPart());
  }
}

// ---------- Items: fall, bounce off walls, land on rubble, roofs and props ----------
function surfaceBelow(x, y, z) {
  let top = 0;
  const i = cell(x), k = cell(z);
  for (let j = Math.min(60, cell(y)); j >= 0; j--) if (solidAt(i, j, k, null)) { top = (j + 1) * CS; break; }
  const ct = colliderTop(x, z, 0.15);
  if (ct <= y + 0.01 && ct > top) top = ct;
  return top;
}
function updateItems(dt) {
  for (const it of items) {
    const off = it.off, ox = it.pos.x, oz = it.pos.z;
    it.vel.y -= G * dt; it.pos.addScaledVector(it.vel, dt);
    it.pos.x = clamp(it.pos.x, -MAPX + 0.6, MAPX - 0.6); it.pos.z = clamp(it.pos.z, -MAPZ + 0.6, MAPZ - 0.6);
    const bot = it.pos.y - off;
    if (solidW(it.pos.x, bot + 0.2, it.pos.z, null) || colliderTop(it.pos.x, it.pos.z, 0.15) > bot + 0.25) {
      it.pos.x = ox; it.pos.z = oz; it.vel.x *= -0.3; it.vel.z *= -0.3;
    }
    const fl = surfaceBelow(it.pos.x, it.pos.y - off + 0.2, it.pos.z) + off;
    if (it.pos.y < fl) { it.pos.y = fl; it.vel.y = Math.abs(it.vel.y) > 3 ? -it.vel.y * 0.3 : 0; it.vel.x *= 0.85; it.vel.z *= 0.85; }
    if (it.type === 'part') it.m.rotation.y += dt * 1.5;
  }
}

// ---------- First-person hands ----------
vmScene.add(vm.root);
const sleeveMat = new THREE.MeshLambertMaterial({ color: COLORS[0] });
const gloveMat = new THREE.MeshLambertMaterial({ color: 0xc9a36a });
const cuffMat = new THREE.MeshLambertMaterial({ color: 0x8a6a3e });
function makeArm() {
  const g = new THREE.Group();
  const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, 0.6), sleeveMat); sleeve.position.z = 0.38;
  const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.17, 0.07), cuffMat); cuff.position.z = 0.1;
  const fist = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.17), gloveMat);
  const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.1), gloveMat); thumb.position.set(-0.09, 0.03, -0.01);
  g.add(sleeve, cuff, fist, thumb);
  return g;
}
vm.hand = makeArm(); vm.lhand = makeArm(); vm.lhand.scale.x = -1; vm.lhand.visible = false;
vm.root.add(vm.hand, vm.lhand);
function setVMItem(type, kind) {
  if (vm.item) vm.hand.remove(vm.item);
  vm.item = null; vm.spark = null; vm.key = type ? type + ':' + kind : null;
  if (!type) return;
  const m = itemMesh(type, kind);
  if (type === 'bomb') {
    m.scale.setScalar(kind === 'big' ? 0.34 : 0.42); m.position.set(0, kind === 'smoke' ? 0.16 : 0.2, -0.04);
    if (kind !== 'smoke') { vm.spark = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 4), sparkMat); vm.spark.position.y = 0.58; m.add(vm.spark); }
  } else if (type === 'part') { m.scale.setScalar(0.55); m.position.set(0, 0.16, -0.03); }
  else { m.position.set(0, 0.1, -0.08); m.rotation.set(-0.6, 0.3, 0); }
  vm.hand.add(m); vm.item = m;
  vm.pickT = 1;
}
let landKick = 0;
function updateVM(me, dt) {
  const key = me.held ? me.held + ':' + me.heldKind : null;
  if (vm.key !== key) setVMItem(me.held, me.heldKind);
  vm.t += dt;
  const k = 1 - Math.exp(-10 * dt);
  vm.swayX -= vm.swayX * k; vm.swayY -= vm.swayY * k;
  const walk = me.moving && me.onGround ? 1 : 0.2;
  let x = 0.3 + Math.sin(me.bob) * 0.016 * walk + vm.swayX;
  let y = -0.28 - Math.abs(Math.cos(me.bob)) * 0.02 * walk + vm.swayY + clamp(-me.vy * 0.004, -0.05, 0.05) - landKick * 0.4;
  let z = -0.55, rx = 0.08, ry = 0.12, rz = 0;
  if (bp.open) y -= 0.35;   // hands down while you work on the blueprint
  if (me.charge >= 0) { const c = me.charge; z += 0.14 * c; y += 0.07 * c; x += 0.03 * c; rx += 0.55 * c; rz -= 0.1 * c; }
  if (vm.pickT > 0) { vm.pickT = Math.max(0, vm.pickT - dt * 4.5); y -= 0.3 * vm.pickT * vm.pickT; }
  if (vm.throwT > 0) {
    vm.throwT = Math.max(0, vm.throwT - dt);
    const u = Math.sin((1 - vm.throwT / 0.35) * Math.PI); z -= 0.28 * u; y += 0.04 * u; rx -= 0.7 * u;
  }
  vm.lhand.visible = false;
  if (vm.punchT > 0) {
    vm.punchT = Math.max(0, vm.punchT - dt);
    const u = Math.sin((1 - vm.punchT / 0.28) * Math.PI);
    if (vm.lpunch) { vm.lhand.visible = true; vm.lhand.position.set(-0.24 + 0.1 * u, -0.36 + 0.12 * u, -0.5 - 0.3 * u); vm.lhand.rotation.set(0.1, -0.12, 0); }
    else { z -= 0.32 * u; x -= 0.12 * u; y += 0.08 * u; }
  }
  if (me.stun > 0) rz += Math.sin(vm.t * 30) * 0.08;
  vm.hand.position.set(x, y, z); vm.hand.rotation.set(rx, ry, rz);
  if (vm.spark) vm.spark.scale.setScalar(0.6 + Math.random() * 0.8);
}

// ---------- Camera ----------
const camPivot = new THREE.Vector3();
let tpDist = TP_DIST;
function isFP() { return settings.view === 'fp'; }
function toggleView() {
  settings.view = isFP() ? 'tp' : 'fp'; saveSettings(); refreshSettings();
  if (running && !over) toast(isFP() ? 'First-person view' : 'Third-person view');
}
function camBlocked(x, y, z) {
  return y < 0.25 || Math.abs(x) > MAPX - 0.6 || Math.abs(z) > MAPZ - 0.6 || solidW(x, y, z, null) || colliderTop(x, z) > y;
}
// "fat" test so the camera also keeps a little distance sideways from walls
function camBlockedFat(x, y, z) {
  const r = 0.2;
  return camBlocked(x, y, z) || camBlocked(x + r, y, z) || camBlocked(x - r, y, z) || camBlocked(x, y, z + r) || camBlocked(x, y, z - r);
}
function updateCamera(me, dt) {
  camForward(fwd); camRight(right);
  camera.rotation.set(look.pitch, look.yaw + Math.PI, 0);
  if (isFP()) {
    const bob = me.moving && me.onGround ? Math.abs(Math.sin(me.bob)) * 0.045 : 0;
    camera.position.set(me.pos.x, me.pos.y + EYE + (me.ghost ? 0.4 : 0) + bob - landKick, me.pos.z);
    me.g.visible = false;
  } else {
    // over the right shoulder, pulled in when a wall is behind you
    let sh = 0.65;
    camPivot.copy(me.pos); camPivot.y += 1.65;
    if (camBlocked(camPivot.x + right.x * sh, camPivot.y, camPivot.z + right.z * sh)) sh = 0;
    camPivot.addScaledVector(right, sh);
    let free = TP_DIST;
    const steps = Math.round(TP_DIST / 0.1);
    for (let s = 1; s <= steps; s++) {   // whole steps, so the last spot (full distance) is checked too
      const d = s * 0.1;
      if (camBlockedFat(camPivot.x - fwd.x * d, camPivot.y - fwd.y * d, camPivot.z - fwd.z * d)) { free = Math.max(0, d - 0.3); break; }
    }
    tpDist = free < tpDist ? free : tpDist + (free - tpDist) * (1 - Math.exp(-6 * dt));
    camera.position.copy(camPivot).addScaledVector(fwd, -tpDist);
    me.g.visible = true;
    if (!me.ghost) { me.mat.opacity = clamp((tpDist - 0.6) / 1.2, 0.2, 1); me.mat.depthWrite = me.mat.opacity > 0.99; }
  }
  if (shake > 0) {
    const s = shake * (isFP() ? 0.06 : 0.3);
    camera.position.x += (Math.random() - 0.5) * s; camera.position.y += (Math.random() - 0.5) * s; camera.position.z += (Math.random() - 0.5) * s;
    if (isFP()) { camera.rotation.x += (Math.random() - 0.5) * shake * 0.02; camera.rotation.z += (Math.random() - 0.5) * shake * 0.02; }
    shake = Math.max(0, shake - dt * 2.5);
  }
}

// ---------- Graphics settings ----------
let lastAniso = 0;
function applyGraphics() {
  const g = settings.gfx;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * g.scale);
  renderer.setSize(innerWidth, innerHeight);
  const size = { off: 0, low: 1024, high: 2048, ultra: 4096 }[g.shadows];
  const type = g.soft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  const recompile = renderer.shadowMap.enabled !== size > 0 || renderer.shadowMap.type !== type;
  renderer.shadowMap.enabled = size > 0; renderer.shadowMap.type = type; sun.castShadow = size > 0;
  if (size && sun.shadow.mapSize.x !== size) { sun.shadow.mapSize.set(size, size); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
  Object.assign(sun.shadow.camera, { left: -g.shadowDist, right: g.shadowDist, top: g.shadowDist, bottom: -g.shadowDist });
  sun.shadow.camera.updateProjectionMatrix();
  if (recompile) scene.traverse(o => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; });
  scene.fog.near = g.viewDist * 0.42; scene.fog.far = g.viewDist;
  camera.far = g.viewDist + 40; camera.fov = settings.fov; camera.updateProjectionMatrix();
  const maxA = renderer.capabilities && renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 1;
  const an = Math.max(1, Math.min(g.aniso, maxA));
  if (an !== lastAniso) { lastAniso = an; for (const t of MAPD.textures) { t.anisotropy = an; t.needsUpdate = true; } }
  setDebrisLevel(g.debris, g.dust);
  hemi.intensity = 0.95 * g.brightness; sun.intensity = 1.4 * g.brightness;
  if (!g.fps) setFps(false);
}

// ---------- HUD ----------
const $ = id => document.getElementById(id);
function toast(t) {
  const d = document.createElement('div'); d.textContent = t; $('toasts').appendChild(d);
  setTimeout(() => d.remove(), 3000);
  while ($('toasts').children.length > 4) $('toasts').firstChild.remove();
}
let hudT = 0, lastMe = '';
function updateHud(dt) {
  hudT -= dt;
  const p = $('prog');
  p.style.display = progVal > 0 ? 'block' : 'none'; p.firstChild.style.width = Math.min(100, progVal * 100) + '%';
  const hi = $('hint'); hi.style.display = hintText ? 'block' : 'none'; hi.textContent = hintText;
  $('hurt').style.opacity = hurtA.toFixed(3);
  $('zap').style.opacity = zapA.toFixed(3);
  $('cross').style.display = bp.open ? 'none' : 'block';
  if (hudT > 0) return; hudT = 0.1;
  const me = chars[0], h = me.house;
  $('cross').className = hot ? 'hot' : '';
  $('ghost').style.display = me.ghost ? 'block' : 'none';
  const t = Math.max(0, timeLeft);
  $('timer').textContent = `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  $('scores').innerHTML = [...chars].sort((a, b) => b.score - a.score).map(c =>
    `<div><i style="background:#${COLORS[c.i].toString(16).padStart(6, '0')}"></i><span>${c.name}${c.ghost ? ' 👻' : ''}</span><b>${c.score}</b></div>`).join('');
  const meHtml = me.ghost ? '<b>👻 Ghost</b><br>Punch (F / right click) carriers to make them drop items.' :
    `<div class="parts">${PART_KEYS.map(k => `<span class="${h.parts[k] ? '' : 'zero'}">${partIcon(k)}${h.parts[k]}</span>`).join('')}</div>` +
    `Bombs at home: <b>${h.bombs.length}</b>${bp.craftT >= 0 ? ' (building…)' : ''}<br>House: <b>${Math.round(h.alive / h.total * 100)}%</b><br>Holding: <b>${me.held ? itemName(me.held, me.heldKind) : 'nothing'}</b>`;
  if (meHtml !== lastMe) { lastMe = meHtml; $('me').innerHTML = meHtml; }
}

// ---------- Match flow ----------
let running = false, over = false, timeLeft = MATCH_TIME;
function nukeWin(c) {
  if (over) return;
  toast(`☢ ${c.name} LAUNCHED THE NUKE!`);
  clearHeld(c);
  houses.forEach((h, k) => { if (h !== c.house) setTimeout(() => explode(new THREE.Vector3(h.cx, 2, h.cz), null, 7), 300 + k * 250); });
  over = true;
  setTimeout(() => endMatch(c), 2200);
}
function endMatch(nuker) {
  if (running === false && over && $('end').style.display === 'flex') return;
  over = true; running = false;
  hideArc(); showPause(false); closeBlueprint();
  if (document.exitPointerLock) document.exitPointerLock();
  const ranked = [...chars].sort((a, b) => b.score - a.score);
  const winner = nuker || ranked[0];
  showEnd(nuker ? `☢ ${winner.name} nuked everyone!` : (winner.isBot ? `${winner.name} wins!` : 'You win!'),
    ranked.map(c => ({ name: c.name, score: c.score, win: c === winner })));
}
function startMatch() {
  if (running || over) return;
  MATCH_TIME = settings.minutes * 60; timeLeft = MATCH_TIME;
  const me = makeChar(0, false);
  for (let i = 1; i <= settings.bots; i++) makeChar(i, true);
  for (let k = 0; k < 18; k++) { const [x, z] = randStreet(); spawnItem('part', x, z, null, 0.3, randomPart()); }
  // start looking out of your door, toward the street
  look.yaw = Math.atan2(me.house.f.x, me.house.f.z); look.pitch = -0.08;
  showMenu(false);
  running = true;
  showPause(true);   // hidden again as soon as the mouse locks
  lockMouse();
  toast('Esc pauses · V switches camera · your workbench is at the back of your house');
}
initUI({
  settings, known, seed, version: VERSION,
  save: saveSettings, apply: applyGraphics,
  onStart: startMatch,
  onNewMap: v => { location.search = '?seed=' + (v === null || v === undefined ? Math.floor(Math.random() * 1e6) : v); },
  onResume: () => { $('pauseMsg').textContent = ''; lockMouse(); },
  onQuit: () => { location.reload(); },
});
applyGraphics();
showMenu(true);

// ---------- Main loop ----------
let last = performance.now(), clock = 0, fpsN = 0, fpsT = 0;
function tick(now) {
  requestAnimationFrame(tick);
  const rawDt = (now - last) / 1000, dt = Math.min(0.05, rawDt); last = now; clock += dt;
  if (settings.gfx.fps) { fpsN++; fpsT += rawDt; if (fpsT >= 0.5) { setFps(true, Math.round(fpsN / fpsT)); fpsN = 0; fpsT = 0; } }
  const me = chars[0];
  const paused = running && !over && !locked;
  if (running && !over && locked) {
    timeLeft -= dt;
    if (timeLeft <= 0) endMatch(null);
    updatePlayer(me, dt);
    for (const c of chars) { if (c.isBot) updateBot(c, dt); updateCommon(c, dt); }
    updateHouses(dt, clock);
    spawnParts(dt);
    if (me.landed > 0) landKick = Math.min(0.18, me.landed * 0.015);
  }
  ePressed = wantPress = wantDrop = wantPunch = wantJump = false;
  landKick *= Math.exp(-10 * dt);
  hurtA = Math.max(0, hurtA - dt * 1.6);
  zapA = Math.max(0, zapA - dt * 0.8);
  if (running) updateHud(dt);
  if (!paused) {
    updateItems(dt);
    updateBombs(dt);
    updateFires(dt);
    updateDebris(dt, G);
    // effects
    for (let k = fx.length - 1; k >= 0; k--) {
      const f = fx[k]; f.t += dt; const u = f.t / f.life;
      if (f.type === 'ball') { f.m.scale.setScalar(f.R * (0.4 + u * 1.2)); f.m.material.opacity = 1 - u; if (!f.shock) f.m.material.color.setHSL(0.12 - u * 0.1, 1, 0.7 - u * 0.3); }
      else if (f.type === 'ring') { f.m.scale.setScalar(f.R * (0.5 + u * 3)); f.m.material.opacity = 0.8 * (1 - u); }
      else if (f.type === 'light') f.m.intensity = 60 * (1 - u);
      else if (f.type === 'spark') { f.v.y -= G * 0.6 * dt; f.m.position.addScaledVector(f.v, dt); f.m.scale.setScalar(Math.max(0.01, 1 - u)); }
      else if (f.type === 'bolt') f.m.material.opacity = 1 - u;
      if (u >= 1) { scene.remove(f.m); fx.splice(k, 1); }
    }
  }
  // camera, and the sun's shadow box follows you so shadows stay sharp
  if (me) updateCamera(me, dt);
  else {   // slow fly-around behind the menu
    camera.position.set(Math.sin(clock * 0.06) * 72, 40, Math.cos(clock * 0.06) * 72);
    camera.lookAt(0, 0, 0);
  }
  const fp = me ? me.pos : camera.position.clone().multiplyScalar(0.3);
  sun.target.position.set(Math.round(fp.x / 2) * 2, 0, Math.round(fp.z / 2) * 2);
  sun.position.copy(sun.target.position).add(SUN_OFF);
  renderer.clear();
  renderer.render(scene, camera);
  if (me && isFP() && !me.ghost) { updateVM(me, dt); renderer.clearDepth(); renderer.render(vmScene, vmCam); }
}
requestAnimationFrame(tick);
