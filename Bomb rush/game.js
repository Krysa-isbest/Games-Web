import * as THREE from 'three';
import { grid, ck, cell, CS, solidAt, solidW, brickCenter, hideBlock, recolorBlock, eachCollider, colliderTop, addCollider, restoreBrick as restoreBrick0, plateBrick as plateBrick0, dentBrick as dentBrick0, bricks } from './world.js';
import { labelTex } from './textures.js';
import { net, hostRoom, joinRoom, leaveRoom, send as netSend, broadcast, broadcastLossy, sendTo, pushLobby, MAX_MSG } from './net.js';
import { initStreet } from './street.js';
import { initCarts } from './carts.js';
import { initSound } from './sound.js';
import { loadProfile, saveProfile, publicOf, cleanPublic, levelOf, unlocksBetween, hatMesh, HAT_KEYS } from './profile.js';
import { buildMap, MAPX, MAPZ, clearLine, findPath } from './map.js';
import { initDebris, updateDebris, shatter, launchChunk, spawnDust, dropMesh, setDebrisLevel, debrisCfg } from './debris.js';
import { loadSettings, saveSettings as storeSettings } from './settings.js';
import { PARTS, PART_KEYS, COMMON_PARTS, RARE_PARTS, BOMBS, ROCKETS, TOOLS, TOOL_KEYS, canBuild, needsText, skyBomb, bombFor, mixOf, emptyParts, chooseMix, randomPart, loadKnown, saveKnown } from './recipes.js';
import { initUI, showMenu, showPause, showEnd, setFps, bpOpen, bpClose, bpMove, bpClick, bpRender, partIcon, bombSketch, refreshCatalog, refreshSettings } from './ui.js';

const VERSION = 'v0.14 · Pockets, spectating and party';

// ---------- Online play: who runs what ----------
// The host's browser runs the whole match; joined friends move themselves and mirror everything else.
const H = () => net.role === 'host' && net.started;
const CL = () => net.role === 'client' && net.started;
const netBr = [], netFx = [];   // host: brick changes [id, mode, ox, oy, oz, power] and effects, sent every frame
const r2 = v => Math.round(v * 100) / 100;
function restoreBrick(b) { const was = b.alive, r = restoreBrick0(b); if (!was && b.alive && H()) netBr.push(b.id, 3, 0, 0, 0, 0); return r; }
function plateBrick(b) { const was = b.steel, r = plateBrick0(b); if (was < 0 && b.steel >= 0 && H()) netBr.push(b.id, 4, 0, 0, 0, 0); return r; }
function dentBrick(b) { dentBrick0(b); if (H()) netBr.push(b.id, 2, 0, 0, 0, 0); }

// ---------- Tunables ----------
const CRAFT_TIME = 2.5, GHOST_AT = 0.35;
const BOMB_R = 2.8, G = 20, MAX_PARTS = 30, THROW_MAX = 22, STEAL_TIME = 1, NUKE_TIME = 3;
const EYE = 1.45, HEIGHT = 1.75, RAD = 0.42, REACH = 2.6, JUMP_V = 7.2;
const STEP = 0.55;   // you walk up anything this high without jumping (sidewalks, half-brick rubble)
const SPAN = 10;     // a brick can hang on its neighbours this many bricks (5 m) sideways before it falls
const CHARGE_TIME = 0.9, THROW_V_MIN = 8, THROW_V_MAX = 21, MOUSE_K = 0.0022, TP_DIST = 3.4;
const BENCH_REACH = 2.1, DUMP_TIME = 1.1;
const COLORS = [0x3b82f6, 0xef4444, 0x22c55e, 0xeab308];
const NAMES = ['You', 'Rusty', 'Boomer', 'Fuse'];
const hex = n => '#' + n.toString(16).padStart(6, '0');
// 2 vs 2: each team has two shades of its colour
const TEAM_COLORS = [[0x3b82f6, 0x38bdf8], [0xef4444, 0xf97316]], TEAM_NAMES = ['Blue', 'Red'];
let teamOf = null;   // null = free for all; else the team (0 blue, 1 red) of each house slot
const isMate = (a, b) => !!a && !!b && a !== b && a.team === b.team;
const friendlyHouse = (c, h) => !!h.owner && h.owner.team === c.team;   // your own house or your teammate's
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

// ---------- Part 8: sounds (sound.js makes them all; the first click or key press switches sound on) ----------
const S = initSound(() => settings.sfxVol);
const sfx = (name, pos = null, opts) => S.play(name, pos, opts);
addEventListener('pointerdown', () => S.unlock());
addEventListener('keydown', () => S.unlock());
let fallN = 0, lastStep = 0, slowT = 0;
const fallAt = { x: 0, y: 0, z: 0 };
// slow motion for a moment when a house comes down (offline only: online, time can't slow for one player)
function slowMo() { if (settings.slowmo) slowT = 1.9; }

// ---------- Part 9: your level, title, hat and perks (profile.js) ----------
const profile = loadProfile();
let xpGiven = false;
const hasPerk = (c, k) => !!(c && c.prof && c.prof.perks.includes(k));
const craftTime = c => CRAFT_TIME * (hasPerk(c, 'quick') ? 0.85 : 1);    // Quick hands
const stealTime = c => STEAL_TIME * (hasPerk(c, 'sticky') ? 0.8 : 1);    // Sticky fingers
const rankOf = c => (!c.prof ? '' : c.prof.lvl ? `Lv ${c.prof.lvl} ${c.prof.title}` : 'Bot');
// a bot wears one of the first few hats, picked by its house
const botProf = i => ({ lvl: 0, title: 'Bot', hat: HAT_KEYS[(i * 2 + seed) % 6], perks: [] });
function setProf(c, prof) { c.prof = prof; attachHat(c); }
function attachHat(c) {
  if (c.hatMesh && c.hatMesh.parent) c.hatMesh.parent.remove(c.hatMesh);
  c.hatMesh = c.prof ? hatMesh(c.prof.hat) : null;
  if (!c.hatMesh) return;
  const head = c.model ? c.model.getObjectByName('Head') : null;
  if (head) { c.hatMesh.position.set(0, 0.3, 0.01); head.add(c.hatMesh); }   // the head bone sits ~0.35 below the top of the hair
  else { c.hatMesh.position.set(0, 1.62, 0); c.g.add(c.hatMesh); }          // the simple bean body
  c.hatMesh.visible = !c.ghost;
}
// you changed hat, title or perk on your licence: save it, and tell your room (before the start)
function profileChanged() {
  saveProfile(profile);
  net.prof = publicOf(profile);
  if (net.role === 'host' && !net.started && net.players[0]) { net.players[0].prof = net.prof; pushLobby(); lobbyPlayers(net.players); }
  else if (net.role === 'client' && !net.started) netSend({ t: 'prof', prof: net.prof });
}
net.prof = publicOf(profile);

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
  tnt: new THREE.MeshStandardMaterial({ color: 0xc8281e, roughness: 0.6 }),
  alu: new THREE.MeshStandardMaterial({ color: 0xe4eaf0, metalness: 1, roughness: 0.18 }),
  chem: new THREE.MeshStandardMaterial({ color: 0x3fa34a, roughness: 0.45 }),
  brass: new THREE.MeshStandardMaterial({ color: 0xc9a23a, metalness: 0.9, roughness: 0.3 }),
  fuel: new THREE.MeshStandardMaterial({ color: 0x2a6fd6, roughness: 0.3, metalness: 0.4, emissive: 0x0a2a6a }),
  rubber: new THREE.MeshStandardMaterial({ color: 0xff8a1a, roughness: 0.6 }),
  olive: new THREE.MeshStandardMaterial({ color: 0x4a5a32, roughness: 0.6 }),
  purple: new THREE.MeshStandardMaterial({ color: 0x6a2ab0, roughness: 0.2, emissive: 0x4a10a0, emissiveIntensity: 0.8 }),
  glass: new THREE.MeshStandardMaterial({ color: 0x9fe8a0, roughness: 0.1, transparent: true, opacity: 0.7, emissive: 0x2a8a2a }),
  glow: new THREE.MeshBasicMaterial({ color: 0xff3030 }),
  whiteGlow: new THREE.MeshBasicMaterial({ color: 0xfff6d8 }),
};
const fuseMat = new THREE.MeshBasicMaterial({ color: 0xff7700 });
const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffee88 });
const codeMat = new THREE.MeshStandardMaterial({ color: 0x9a9060, emissive: 0x332a00 });
const box = (w, h, d, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); return o; };
const cyl = (r1, r2, h, m, seg = 10) => new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), m);
function shadowed(g) { g.traverse(o => { if (o.isMesh) o.castShadow = true; }); return g; }

// Item models are built from simple pieces, then merged by material and cached, so one item costs
// 1 to 4 draw calls (not up to 18) and every copy shares the same geometry.
const compactCache = new Map();
function mergeGeos(list) {
  let n = 0; for (const g of list) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  let o = 0;
  for (const g of list) {
    const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
    pos.set(P.array, o * 3); nor.set(N.array, o * 3); if (U) uv.set(U.array, o * 2);
    o += P.count;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.computeBoundingSphere();
  return geo;
}
function compactGroup(key, build) {
  let proto = compactCache.get(key);
  if (!proto) {
    const g = build(); g.updateMatrixWorld(true);
    const byMat = new Map();
    g.traverse(o => {
      if (!o.isMesh) return;
      let l = byMat.get(o.material); if (!l) byMat.set(o.material, l = []);
      const geo = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld);
      l.push(geo);
    });
    proto = [...byMat].map(([mat, geos]) => ({ mat, geo: mergeGeos(geos) }));
    compactCache.set(key, proto);
  }
  const out = new THREE.Group();
  for (const p of proto) { const m = new THREE.Mesh(p.geo, p.mat); m.castShadow = p.mat.depthWrite !== false; if (p.mat === MAT.glow) m.name = 'light'; out.add(m); }   // (see-through beams cast no shadow)
  return out;
}
// Junk parts: each has its own shape and colour so you can tell them apart from far away.
function partMesh(kind) { return compactGroup('p:' + kind, () => buildPartMesh(kind)); }
function buildPartMesh(kind) {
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
  } else if (kind === 'battery') {
    g.add(box(0.42, 0.28, 0.26, MAT.lime));
    g.add(box(0.43, 0.04, 0.27, MAT.black, 0, 0.15, 0));
    const t1 = cyl(0.035, 0.035, 0.07, MAT.red, 8); t1.position.set(-0.12, 0.2, 0); g.add(t1);
    const t2 = cyl(0.035, 0.035, 0.07, MAT.black, 8); t2.position.set(0.12, 0.2, 0); g.add(t2);
  } else if (kind === 'tnt') {   // three red sticks taped together
    for (const [y, z] of [[0, -0.09], [0, 0.09], [0.15, 0]]) { const s = cyl(0.08, 0.08, 0.5, MAT.tnt, 10); s.rotation.z = Math.PI / 2; s.position.set(0, y, z); g.add(s); }
    for (const x of [-0.14, 0.14]) { const t = box(0.06, 0.3, 0.34, MAT.black, x, 0.06, 0); g.add(t); }
    const wick = cyl(0.012, 0.012, 0.2, MAT.white, 5); wick.position.set(0.3, 0.12, 0); wick.rotation.z = 0.8; g.add(wick);
  } else if (kind === 'alu') {   // a shiny ingot
    const ing = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.24, 0.13, 4), MAT.alu); ing.rotation.y = Math.PI / 4; ing.scale.set(1.5, 1, 0.8); g.add(ing);
  } else if (kind === 'chem') {   // green jerrycan with a hazard label
    g.add(box(0.3, 0.4, 0.16, MAT.chem));
    g.add(box(0.31, 0.12, 0.165, MAT.yellow, 0, 0.02, 0));
    g.add(box(0.12, 0.05, 0.06, MAT.chem, -0.04, 0.22, 0));
    const cap = cyl(0.035, 0.035, 0.06, MAT.black, 8); cap.position.set(0.09, 0.23, 0); g.add(cap);
  } else if (kind === 'clock') {   // brass gears
    for (const [r, x, y] of [[0.16, -0.05, 0], [0.1, 0.17, 0.04]]) {
      const gear = cyl(r, r, 0.05, MAT.brass, 14); gear.position.set(x, y, 0);
      for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, t = box(0.05, 0.05, 0.05, MAT.brass, Math.cos(a) * (r + 0.02), 0, Math.sin(a) * (r + 0.02)); gear.add(t); }
      g.add(gear);
    }
  } else {   // rocket fuel: a blue pressure canister
    g.add(cyl(0.13, 0.13, 0.44, MAT.fuel, 12));
    g.add(cyl(0.135, 0.135, 0.06, MAT.white, 12));
    const n = cyl(0.04, 0.07, 0.08, MAT.steel, 8); n.position.y = 0.26; g.add(n);
    const s = cyl(0.135, 0.135, 0.04, MAT.orange, 12); s.position.y = -0.14; g.add(s);
  }
  return shadowed(g);
}
// how far an item's centre sits above whatever it rests on (measured from its own shape)
const offCache = new Map();
function offOf(type, kind) {
  const k = type + ':' + kind;
  if (!offCache.has(k)) { const m = itemMesh(type, kind); offCache.set(k, Math.max(0.05, -new THREE.Box3().setFromObject(m).min.y)); }
  return offCache.get(k);
}
// Bombs: a black ball with a fuse, dressed up per type; some have their own shape.
function bombMesh(kind) { return compactGroup('b:' + kind, () => buildBombMesh(kind)); }
function buildBombMesh(kind) {
  const g = new THREE.Group();
  const s = kind === 'big' ? 1.3 : kind === 'megabomb' ? 1.6 : kind === 'bomblet' ? 0.5 : 1;
  const shaped = specialBomb(kind);
  if (shaped) return shadowed(shaped);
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
  if (kind === 'megabomb') { band(MAT.yellow); const sk = box(0.3, 0.26, 0.04, MAT.white, 0, 0.05, 0.55); g.add(sk); }
  if (kind === 'timebomb') {
    const face = cyl(0.2, 0.2, 0.03, MAT.white, 16); face.rotation.x = Math.PI / 2; face.position.z = 0.34; g.add(face);
    for (const x of [-0.18, 0.18]) { const bell = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6, 0, 6.3, 0, 1.6), MAT.brass); bell.position.set(x, 0.34, 0); g.add(bell); }
  }
  if (kind === 'remote' || kind === 'mine') { const l = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 5), MAT.glow); l.position.set(0, 0.36, 0.12); l.name = 'light'; g.add(l); }
  if (kind === 'remote') { const ant = cyl(0.012, 0.012, 0.4, MAT.steel, 5); ant.position.set(-0.12, 0.45, 0); g.add(ant); }
  if (kind === 'roller') for (const x of [-0.36, 0.36]) { const w = cyl(0.2, 0.2, 0.07, MAT.black, 12); w.rotation.z = Math.PI / 2; w.position.x = x; g.add(w); }
  if (kind === 'razor') for (let k = 0; k < 10; k++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.18, 5), MAT.alu); const a = k * 2.4, e = Math.acos(1 - 2 * (k + 0.5) / 10); c.position.set(Math.sin(e) * Math.cos(a) * 0.36, Math.cos(e) * 0.36, Math.sin(e) * Math.sin(a) * 0.36); c.lookAt(c.position.clone().multiplyScalar(2)); c.rotateX(Math.PI / 2); g.add(c); }
  return shadowed(g);
}
// bombs with a shape of their own (rockets point along +z so they can face where they fly)
function specialBomb(kind) {
  const g = new THREE.Group();
  if (kind === 'tnt' || kind === 'demolition') {
    const n = kind === 'demolition' ? 6 : 3;
    for (let k = 0; k < n; k++) { const s = cyl(0.08, 0.08, 0.5, MAT.tnt, 10); s.position.set((k % 3 - 1) * 0.17, 0, (Math.floor(k / 3) - (n > 3 ? 0.5 : 0)) * 0.17); g.add(s); }
    g.add(box(n > 3 ? 0.58 : 0.56, 0.07, n > 3 ? 0.4 : 0.22, MAT.black, 0, 0.1, 0), box(n > 3 ? 0.58 : 0.56, 0.07, n > 3 ? 0.4 : 0.22, MAT.black, 0, -0.12, 0));
    const wick = cyl(0.015, 0.015, 0.22, fuseMat, 5); wick.position.set(0, 0.34, 0); g.add(wick);
    return g;
  }
  if (kind === 'breach') { g.add(box(0.5, 0.36, 0.14, MAT.olive)); const l = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 5), MAT.glow); l.position.set(0.18, 0.12, 0.08); g.add(l); g.add(box(0.12, 0.38, 0.15, MAT.tnt, -0.14, 0, 0)); return g; }
  if (kind === 'mine') { g.add(cyl(0.3, 0.32, 0.12, MAT.olive, 16)); const t = cyl(0.08, 0.08, 0.06, MAT.steelDark, 10); t.position.y = 0.08; g.add(t); const l = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 5), MAT.glow); l.position.y = 0.13; l.name = 'light'; g.add(l); return g; }
  if (kind === 'thermite' || kind === 'napalm' || kind === 'stink' || kind === 'flash') {
    const body = { thermite: MAT.steel, napalm: MAT.tnt, stink: MAT.chem, flash: MAT.white }[kind];
    g.add(cyl(0.13, 0.13, 0.4, body, 12));
    const cap = cyl(0.1, 0.12, 0.08, kind === 'thermite' ? MAT.orange : MAT.black, 10); cap.position.y = 0.24; g.add(cap);
    const band2 = cyl(0.135, 0.135, 0.07, kind === 'flash' ? MAT.alu : MAT.yellow, 12); band2.position.y = 0.05; g.add(band2);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.01, 5, 10), MAT.steel); ring.position.set(0.09, 0.28, 0); g.add(ring);
    return g;
  }
  if (kind === 'acid') {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), MAT.glass); g.add(b);
    const neck = cyl(0.06, 0.08, 0.2, MAT.glass, 8); neck.position.y = 0.26; g.add(neck);
    const cork = cyl(0.06, 0.06, 0.06, MAT.wood, 8); cork.position.y = 0.38; g.add(cork);
    return g;
  }
  if (kind === 'frag') {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), MAT.chem); b.scale.y = 1.3; g.add(b);
    for (const y of [-0.1, 0, 0.1]) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.2 * Math.cos(y * 2.5), 0.015, 4, 14), MAT.olive); r.rotation.x = Math.PI / 2; r.position.y = y; g.add(r); }
    const top = cyl(0.06, 0.06, 0.08, MAT.steelDark, 8); top.position.y = 0.3; g.add(top);
    g.add(box(0.04, 0.22, 0.03, MAT.steel, 0.08, 0.22, 0));
    return g;
  }
  if (kind === 'firecracker') {
    for (let k = 0; k < 4; k++) { const t = cyl(0.05, 0.05, 0.26, MAT.red, 8); t.position.set((k - 1.5) * 0.12, 0, 0); g.add(t); const w = cyl(0.008, 0.008, 0.1, fuseMat, 4); w.position.set((k - 1.5) * 0.12, 0.17, 0); g.add(w); }
    g.add(box(0.5, 0.012, 0.012, MAT.white, 0, 0.22, 0));
    return g;
  }
  if (kind === 'bouncer') { g.add(new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 11), MAT.rubber)); const fz = cyl(0.03, 0.03, 0.16, fuseMat, 5); fz.position.y = 0.36; g.add(fz); return g; }
  if (kind === 'quake') { g.add(cyl(0.26, 0.26, 0.5, MAT.steelDark, 14)); g.add(cyl(0.265, 0.265, 0.1, MAT.yellow, 14)); const t = cyl(0.27, 0.27, 0.04, MAT.brass, 14); t.position.y = 0.25; g.add(t); return g; }
  if (kind === 'vortex') { g.add(new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 11), MAT.purple)); for (const a of [0, 1.1]) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.02, 5, 20), MAT.alu); r.rotation.set(Math.PI / 2 + a, a, 0); g.add(r); } return g; }
  if (ROCKETS.has(kind)) {
    const body = cyl(0.11, 0.11, 0.6, kind === 'homing' ? MAT.chem : kind === 'mirv' ? MAT.navy : MAT.white, 12); body.rotation.x = Math.PI / 2; g.add(body);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.24, 12), MAT.red); nose.rotation.x = Math.PI / 2; nose.position.z = 0.42; g.add(nose);
    for (let k = 0; k < 4; k++) { const f = box(0.02, 0.16, 0.16, MAT.red, 0, 0, -0.26); f.position.x = Math.cos(k * Math.PI / 2) * 0.12; f.position.y = Math.sin(k * Math.PI / 2) * 0.12; f.rotation.z = k * Math.PI / 2; g.add(f); }
    const n = cyl(0.07, 0.09, 0.06, MAT.steelDark, 10); n.rotation.x = Math.PI / 2; n.position.z = -0.32; g.add(n);
    return g;
  }
  return null;
}
function codeMesh() { const m = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.04, 0.25), codeMat); m.castShadow = true; return m; }
// advanced mode tools: a red toolbox (Repair Kit) and a riveted steel plate
function toolMesh(kind) {
  return compactGroup('t:' + kind, () => {
    const g = new THREE.Group();
    if (kind === 'repair') {
      g.add(box(0.46, 0.22, 0.24, MAT.red));
      g.add(box(0.47, 0.03, 0.25, MAT.steelDark, 0, 0.12, 0));
      g.add(box(0.2, 0.03, 0.03, MAT.black, 0, 0.2, 0), box(0.03, 0.07, 0.03, MAT.black, -0.09, 0.16, 0), box(0.03, 0.07, 0.03, MAT.black, 0.09, 0.16, 0));
      g.add(box(0.08, 0.08, 0.01, MAT.white, 0, 0.02, 0.125));
    } else {
      g.add(box(0.5, 0.5, 0.05, MAT.steel));
      for (const [x, y] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) { const r = cyl(0.025, 0.025, 0.07, MAT.steelDark, 8); r.rotation.x = Math.PI / 2; r.position.set(x, y, 0); g.add(r); }
    }
    return g;
  });
}
// the armed nuke, carried and thrown (nose along +z so it flies nose first). nuke.glb's model once it has loaded.
let nukeModel = null;
function nukeMesh() {
  if (nukeModel) { const g = new THREE.Group(), m = nukeModel.clone(); m.scale.setScalar(0.7); g.add(m); return g; }   // 2.8 m model → the old 2 m size
  return compactGroup('nuke', () => {
    const g = new THREE.Group(), nm = MAT.olive;
    const body = cyl(0.3, 0.3, 1.3, nm, 14); body.rotation.x = Math.PI / 2; g.add(body);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.5, 14), nm); nose.rotation.x = Math.PI / 2; nose.position.z = 0.9; g.add(nose);
    const band = cyl(0.31, 0.31, 0.12, MAT.yellow, 14); band.rotation.x = Math.PI / 2; band.position.z = 0.25; g.add(band);
    for (let k = 0; k < 4; k++) { const f = box(0.04, 0.32, 0.3, nm, 0, 0, -0.7); f.position.x = Math.cos(k * Math.PI / 2) * 0.32; f.position.y = Math.sin(k * Math.PI / 2) * 0.32; f.rotation.z = k * Math.PI / 2; g.add(f); }
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 5), MAT.glow); l.position.set(0, 0.3, 0.3); g.add(l);
    return g;
  });
}
// the mail truck's parcel: a taped cardboard box with a light beam so everyone can see where it fell
const beamMat = new THREE.MeshBasicMaterial({ color: 0xffd23a, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
function parcelMesh() {
  return compactGroup('parcel', () => {
    const g = new THREE.Group(), card = new THREE.MeshLambertMaterial({ color: 0xb08850 }), tape = new THREE.MeshLambertMaterial({ color: 0xd8c090 });
    g.add(box(0.62, 0.44, 0.5, card), box(0.64, 0.02, 0.12, tape, 0, 0.225, 0), box(0.12, 0.02, 0.52, tape, 0, 0.226, 0), box(0.64, 0.12, 0.02, MAT.red, 0, 0, 0.251));
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 9, 10, 1, true), beamMat); beam.position.y = 4.5; beam.castShadow = false; g.add(beam);
    return g;
  });
}
function itemMesh(type, kind) {
  if (type === 'part') return partMesh(kind);
  if (type === 'parcel') return parcelMesh();
  if (type === 'bomb') return bombMesh(kind);
  if (type === 'tool') return toolMesh(kind);
  if (type === 'nuke') return nukeMesh();
  return codeMesh();
}
const itemOff = (type, kind) => offOf(type, kind);
const bombOff = kind => offOf('bomb', kind);
const PART_OFF = new Proxy({}, { get: (t, k) => offOf('part', k) });
const itemName = (type, kind) => (type === 'part' ? PARTS[kind].name : type === 'bomb' ? BOMBS[kind].name : type === 'tool' ? TOOLS[kind].name : type === 'nuke' ? 'armed nuke' : type === 'parcel' ? 'mail parcel' : 'strange code');

// ---------- The city block ----------
const MAPD = buildMap(seed, scene, { colors: COLORS, names: NAMES });
const houses = MAPD.houses, stores = MAPD.stores, nukePos = MAPD.nukePos;
initDebris(scene);
// each house gets a workbench at the back, with the blueprint lying on it
for (const h of houses) {
  Object.assign(h, { parts: emptyParts(), bombs: [], tools: [], plates: 0, craftT: -1, craftKind: null, craftTool: null, destroyed: false, pile: null, owner: null, center: new THREE.Vector3(h.cx, 0, h.cz) });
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
// picking something up off the ground (a parcel rips open instead)
function takeItem(c, it) {
  if (it === lookedItem) setLooked(null);
  if (it.type === 'parcel') { openParcel(it, c); return; }
  if (it.type === 'bomb') { if (stash(c, it.kind)) removeItem(it); return; }   // into a pocket if there's room
  give(c, it.type, it.kind); removeItem(it);
  if (it.type === 'code') tell(c, 'You found a strange code… somewhere there must be a nuke.');
}
// the mail truck's parcel bursts and its parts fly out for anyone to grab
function openParcel(it, c) {
  const kinds = String(it.kind || '').split('.').filter(k => PARTS[k]), p = it.pos.clone();
  sfx('rip', p);
  if (it === lookedItem) setLooked(null);
  removeItem(it);
  kinds.forEach((k, n) => {
    const a = n / kinds.length * Math.PI * 2 + Math.random();
    spawnItem('part', p.x, p.z, new THREE.Vector3(Math.cos(a) * 2.6, 5 + Math.random() * 2, Math.sin(a) * 2.6), p.y + 0.4, k);
  });
  spawnDust(p.x, p.y + 0.3, p.z, 0.4, 1.4, smokeCol.set(0xc8b090), 0.8, 0, 1, 0, 0.6);
  if (c) say(`${c.name} ripped open the parcel!`);
}
// what you have stored at home, laid out on the floor: parts on the left, bombs on the right
function refreshPile(h) {
  if (h.pile) scene.remove(h.pile);
  h.pile = new THREE.Group();
  // common junk in one column, rare materials in a second column further left
  PART_KEYS.forEach((k, n) => {
    const rare = n >= 4, r = rare ? n - 4 : n;
    for (let q = 0; q < Math.min(h.parts[k], 6); q++) {
      const m = partMesh(k), p = h.L((rare ? -2.65 : -1.3) - (q % 2) * 0.5, 1.15 - r * 0.6);
      m.position.set(p.x, 0.12 + PART_OFF[k] + Math.floor(q / 2) * 0.28, p.z); m.rotation.y = q * 1.7; h.pile.add(m);
    }
  });
  h.bombs.forEach((k, q) => {
    if (q >= 9) return;
    const m = bombMesh(k), p = h.L(1.45 + (q % 3) * 0.72, 1.0 - Math.floor(q / 3) * 0.72);
    m.position.set(p.x, 0.12 + bombOff(k), p.z); h.pile.add(m);
  });
  h.tools.forEach((k, q) => {   // tools lean against the side wall
    if (q >= 6) return;
    const m = toolMesh(k), p = h.L(h.hs - 0.75, -0.6 - q * 0.55);
    m.position.set(p.x, 0.12 + offOf('tool', k), p.z); m.rotation.y = Math.atan2(h.s.x, h.s.z); h.pile.add(m);
  });
  scene.add(h.pile);
}
spawnItem('code', MAPD.codeSpot.x, MAPD.codeSpot.z, null, 0.15);
// rare spots: the rare material lies on and around the hazard crate
for (const s of MAPD.rareSpots) for (let n = 0; n < s.count; n++) {
  const a = n * 2.1, on = n < 2;
  spawnItem('part', s.x + (on ? (n - 0.5) * 0.45 : Math.cos(a) * 1.0), s.z + (on ? 0 : Math.sin(a) * 1.0), null, on ? 1.2 : 0.5, s.kind);
}

// ---------- Characters ----------
const chars = [];
const POCKETS = 3;   // bomb pockets on everyone's belt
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
    isBot, house: h, team: teamOf ? teamOf[i] : i, held: null, heldKind: null, heldMesh: null, pocket: Array(POCKETS).fill(null), slotI: 0, ghost: false, score: 0, face: 0, stealT: 0, nukeT: 0, punchCD: 0, stun: 0, bob: 0, charge: -1,
    ai: { target: null, ap: null, apT: 0, wander: null, wanderT: 0, last: g.position.clone(), stuckT: 0, side: 0, sideDir: 1, throwCD: 0,
      path: null, pathTo: null, repath: 0, wp: null, routeT: 0, lastDest: null, item: null, itemT: 0, skip: new Map() },
  };
  c.eye = eye;
  h.owner = c;
  chars.push(c);
  attachModel(c);   // the Blender model, if it has loaded already
  if (isBot) setProf(c, botProf(i));
  return c;
}
function give(c, type, kind = null) {
  kind = defaultKind(type, kind);
  clearHeld(c); c.held = type; c.heldKind = kind; c.heldMesh = itemMesh(type, kind);
  if (type === 'nuke') c.heldMesh.scale.setScalar(0.6);
  placeHeld(c);
  oneShot(c, 'PickUp', 0.3);
  if (c === chars[0]) sfx('pickup');
}
// in the right hand when the character model is loaded, otherwise in front of the simple body
function placeHeld(c) {
  if (!c.heldMesh) return;
  if (c.heldMesh.parent) c.heldMesh.parent.remove(c.heldMesh);
  if (c.hand) { c.heldMesh.position.set(0, 0.16, 0.02); c.heldMesh.rotation.set(0, 0, 0); c.hand.add(c.heldMesh); }
  else { c.heldMesh.position.set(0.25, 0.95, 0.45); c.g.add(c.heldMesh); }
}
function clearHeld(c) { if (c.heldMesh && c.heldMesh.parent) c.heldMesh.parent.remove(c.heldMesh); c.held = null; c.heldKind = null; c.heldMesh = null; }

// ---------- Bomb pockets: 3 slots on your belt ----------
// A bomb in a pocket can't be punched or knocked loose. Pull it out (1-3 or the mouse wheel) and it's in
// your hands instead of your fists: ready to throw, and anyone can punch it out of them.
function pocketFree(c) { return c.pocket.indexOf(null); }
// a bomb you got: into a free pocket (your hands stay free), else into your hands. false = no room anywhere.
function stash(c, kind) {
  const i = c.ghost ? -1 : pocketFree(c);
  if (i >= 0) { c.pocket[i] = kind; oneShot(c, 'PickUp', 0.3); if (c === chars[0]) sfx('pickup'); else if (!c.isBot) tell(c, `🎒 ${BOMBS[kind] ? BOMBS[kind].name : 'Bomb'} in pocket ${i + 1}`); return true; }
  if (c.held) return false;
  give(c, 'bomb', kind); return true;
}
// key 1-3: pull that pocket's bomb into your hands, or put the bomb you hold away (they swap if both)
function slotKey(c, i) {
  if (c.ghost || i < 0 || i >= POCKETS) return;
  const k = c.pocket[i];
  if (c.held === 'bomb') {
    c.pocket[i] = c.heldKind; c.charge = -1; clearHeld(c);
    if (k) give(c, 'bomb', k);
  } else if (k) {
    if (c.held) { tell(c, 'Your hands are full.'); return; }
    c.pocket[i] = null; give(c, 'bomb', k);
  } else return;
  c.slotI = i;
}
// mouse wheel: the next pocket with a bomb in it (or put the one in your hands away)
function cycleSlot(c, dir) {
  for (let n = 1; n <= POCKETS; n++) { const i = ((c.slotI + dir * n) % POCKETS + POCKETS) % POCKETS; if (c.pocket[i]) { slotKey(c, i); return; } }
  if (c.held === 'bomb') slotKey(c, pocketFree(c));
}
// a ghost's pockets spill out on the ground
function spillPockets(c) {
  c.pocket.forEach((k, i) => { if (!k) return; const a = Math.random() * Math.PI * 2; spawnItem('bomb', c.pos.x, c.pos.z, new THREE.Vector3(Math.cos(a) * 3, 4, Math.sin(a) * 3), c.pos.y + 1.2, k); c.pocket[i] = null; });
}
// online friends: pocket keys go to the host
function pocketInput(c, i, dir) {
  if (CL()) { netSend({ t: 'a', a: 'slot', i, d: dir }); if (!dir && i >= 0) c.slotI = i; }
  else if (dir) cycleSlot(c, dir); else slotKey(c, i);
}

// ---------- The character model (character.glb, made in Blender) ----------
// Loads in the background; until it arrives (or if it can't), everyone keeps the simple bean body.
let charModel = null, skel = null;
async function loadCharacter() {
  try {
    const [{ GLTFLoader }, SU] = await Promise.all([import('three/addons/loaders/GLTFLoader.js'), import('three/addons/utils/SkeletonUtils.js')]);
    skel = SU;
    new GLTFLoader().loadAsync('fparms.glb').then(g => { fpModel = g; fitFPArm(vm.hand); fitFPArm(vm.lhand); })
      .catch(e => console.warn('Bomb Rush: first-person arms not loaded, using box arms.', e));
    // traffic and dumpsters from the Blender chat (box stand-ins until they arrive)
    new GLTFLoader().loadAsync('cars.glb').then(g => street.setCarModel(g)).catch(e => console.warn('Bomb Rush: cars.glb not loaded, using box cars.', e));
    new GLTFLoader().loadAsync('props.glb').then(g => street.setProps(g)).catch(e => console.warn('Bomb Rush: props.glb not loaded, using box dumpsters.', e));
    new GLTFLoader().loadAsync('nuke.glb').then(useNukeModel).catch(e => console.warn('Bomb Rush: nuke.glb not loaded, using the box nuke.', e));
    charModel = await new GLTFLoader().loadAsync('character.glb');
    for (const c of chars) attachModel(c);
    street.charModelReady();
  } catch (e) { console.warn('Bomb Rush: character model not loaded, using simple bodies.', e); }
}
// nuke.glb (Blender chat): Nuke (nose +Z, origin in its middle) and NukeCradle (origin on the ground, keypad console on +X).
// The parked nuke becomes the model on its cradle; carried and thrown nukes use the model too.
function useNukeModel(gltf) {
  const nuke = gltf.scene.getObjectByName('Nuke'), cradle = gltf.scene.getObjectByName('NukeCradle');
  if (!nuke) return;
  const shadows = o => o.traverse(q => { if (q.isMesh) q.castShadow = true; });
  nukeModel = nuke.clone(); nukeModel.position.set(0, 0, 0); nukeModel.rotation.set(0, 0, 0); shadows(nukeModel);
  const old = MAPD.nukeObj;
  if (!old || !old.parent || nukeArmed) return;   // already taken: only the carried one changes
  // the old nuke lies along its local +X: the model's +Z goes the same way
  const yaw = old.rotation.y + Math.PI / 2, x = old.position.x, z = old.position.z;
  if (cradle) { const cr = cradle.clone(); cr.position.set(x, 0, z); cr.rotation.set(0, yaw, 0); shadows(cr); scene.add(cr); MAPD.nukeCradle = cr;
    const cx = x + Math.cos(yaw) * 0.98, cz = z - Math.sin(yaw) * 0.98;   // the keypad console sticks out sideways: make it solid
    addCollider(cx - 0.3, cx + 0.3, cz - 0.3, cz + 0.3, 1.0); }
  const parked = nukeModel.clone(); parked.position.set(x, cradle ? 0.62 : 0.5, z); parked.rotation.set(0, yaw, 0);
  scene.remove(old); scene.add(parked); MAPD.nukeObj = parked;
}
const LOOPED = new Set(['Idle', 'Walk', 'Run', 'CarryIdle', 'CarryRun', 'Fall', 'Stunned', 'Ghost', 'Interact', 'ThrowCharge', 'Cheer']);
function attachModel(c) {
  if (!charModel || c.model) return;
  const root = skel.clone(charModel.scene);
  c.mats = [];
  root.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true; o.frustumCulled = false;
    o.material = o.material.clone(); o.material.transparent = true;
    if (o.material.name === 'Body') o.material.color.set(c.shirt ?? COLORS[c.i]);   // the shirt is your colour (neighbours wear their own)
    o.material.userData.base = o.material.color.clone();
    c.mats.push(o.material);
  });
  c.model = root;
  c.mixer = new THREE.AnimationMixer(root);
  c.actions = {};
  for (const clip of charModel.animations) {
    const a = c.mixer.clipAction(clip);
    if (!LOOPED.has(clip.name)) { a.setLoop(THREE.LoopOnce); a.clampWhenFinished = true; }
    c.actions[clip.name] = a;
  }
  c.hand = root.getObjectByName('HandR') || root.getObjectByName('Hand_R') || root.getObjectByName('Hand.R') || null;
  // swap out the bean
  if (c.body) { c.g.remove(c.body); c.body = null; }
  if (c.eye) { c.g.remove(c.eye); c.eye = null; }
  c.g.add(root);
  c.anim = null; c.cur = null;
  placeHeld(c);
  if (c.prof) attachHat(c);   // the hat moves onto the model's head
  if (c.ghost) ghostLook(c);
}
function setOpacity(c, o) {
  if (c.mats) for (const m of c.mats) { m.opacity = o; m.depthWrite = o > 0.99; }
  else { c.mat.opacity = o; c.mat.depthWrite = o > 0.99; }
}
function ghostLook(c) {
  if (c.hatMesh) c.hatMesh.visible = false;
  if (c.mats) for (const m of c.mats) { m.color.set(0xdde4ff); m.opacity = 0.3; m.depthWrite = false; }
  else { c.mat.opacity = 0.3; c.mat.color.set(0xdde4ff); c.mat.depthWrite = false; }
}
// a short animation that plays over whatever the character is doing
function oneShot(c, name, t) { if (c && c.actions && c.actions[name]) { c.oneShot = name; c.oneShotT = t; } }
function playAnim(c, name) {
  const next = c.actions[name];
  if (!next || c.anim === name) return;
  next.reset().setEffectiveWeight(1).fadeIn(0.14).play();
  if (c.cur) c.cur.fadeOut(0.14);
  c.cur = next; c.anim = name;
}
function animChar(c, dt) {
  if (!c.mixer) { if (c.ragT !== undefined) updateRag(c, dt); return; }
  let want = null;
  if (c.oneShotT > 0) { c.oneShotT -= dt; want = c.oneShot; }
  if (!want) {
    if (c.cheer) want = 'Cheer';
    else if (c.ghost) want = 'Ghost';
    else if (c.ragT > 0) want = 'Fall';   // knocked down: limbs flailing
    else if (c.stun > 0.25) want = 'Stunned';
    else if (c.charge >= 0) want = 'ThrowCharge';
    else if (!c.onGround && c.vy > 0.5) want = 'Jump';
    else if (!c.onGround && c.vy < -2.5) want = 'Fall';
    else if (c === chars[0] && bp.open) want = 'Interact';
    else if (c.moving) want = c.held ? 'CarryRun' : c.walking ? 'Walk' : 'Run';
    else want = c.held ? 'CarryIdle' : 'Idle';
  }
  playAnim(c, want);
  if (c.cur && (want === 'Run' || want === 'CarryRun')) c.cur.timeScale = c.held ? 0.85 : 1;
  c.model.position.y = c.ghost ? 0.35 + Math.sin(c.bob) * 0.1 : 0;   // ghosts float
  if (c.ragT !== undefined) updateRag(c, dt);
  c.mixer.update(dt);
}
loadCharacter();

// ---------- Part 5: the living street (traffic, the mail truck, neighbours, dumpsters; see street.js) ----------
function tell(c, t) { if (c === chars[0]) showToast(t); else if (c && c.remote) sendTo(c.i, { t: 'm', text: t }); }
const street = initStreet({
  scene, chars, items, MAPX, MAPZ, dumpsters: MAPD.dumpsters,
  spawnItem, give, clearHeld, collide, animChar, attachModel, say, tell, sfx,
  randomPart, commonPart: () => COMMON_PARTS[Math.floor(Math.random() * COMMON_PARTS.length)], rarePart: () => RARE_PARTS[Math.floor(Math.random() * RARE_PARTS.length)],
  partName: k => PARTS[k].name, isClient: () => CL(), clock: () => clock,
  dust: (x, y, z, s0, s1, col, life) => spawnDust(x, y, z, s0, s1, smokeCol.set(col), life, 0, 0.8, 0, 0.7),
  shake: (a, p) => { const me = chars[0]; shake = Math.min(2, shake + a * Math.max(0.1, 1 - (me ? me.pos.distanceTo(p) : 0) / 40)); },
  knock: knockChar,
});
// hit by a car or a cart: drop everything, fly, see stars
function knockChar(c, vx, vz, vy, stun, msg) {
  dropHeld(c, true); c.charge = -1;
  c.vel.x += vx; c.vel.z += vz; c.vy = Math.max(c.vy, vy); c.stun = Math.max(c.stun, stun);
  oneShot(c, 'Hit', 0.45); startRag(c, vx, vz, stun + 0.35); sfx('oof', c.pos); sfx('thud', c.pos);
  if (c === chars[0]) { hurt(0.9); toast(msg); } else tell(c, msg);
}
// ---------- Part 8: knock-down ragdolls ----------
// Whoever gets blown away or run over tips over the way they fly, lies there while stunned, then gets up.
function startRag(c, dx, dz, t) {
  if (c.ghost) return;
  const l = Math.hypot(dx, dz);
  if (l < 1e-3) { dx = -Math.sin(c.face); dz = -Math.cos(c.face); } else { dx /= l; dz /= l; }
  const cs = Math.cos(c.face), sn = Math.sin(c.face);   // the fall direction in the character's own frame
  c.ragLx = dx * cs - dz * sn; c.ragLz = dx * sn + dz * cs;
  c.ragT = Math.max(c.ragT || 0, t);
}
function updateRag(c, dt) {
  if (c.ragT > 0) c.ragT -= dt;
  const want = c.ragT > 0 && !c.ghost, lie = c.ragLie || 0;
  if (!want && !lie) return;
  c.ragLie = want ? Math.min(1, lie + dt * (c.onGround ? 7 : 3.5)) : Math.max(0, lie - dt * 4);
  const a = c.ragLie * Math.PI / 2, o = c.model || c.body;
  if (!o) return;
  o.rotation.x = a * c.ragLz; o.rotation.z = -a * c.ragLx;
  if (c.model) c.model.position.y += c.ragLie * 0.16;
  else c.body.position.y = 0.8 - c.ragLie * 0.4;
}
// ---------- Part 7: shopping carts (see carts.js) ----------
let cartLock = 0;   // online: when you let go, the host's updates may still say you push it for a moment
const carts = initCarts({
  scene, chars, items, stores, RAD, spawnItem, removeItem, clearHeld, refreshPile, inside, tell, say, isMate, sfx,
  partMesh, partOff: k => offOf('part', k), isClient: () => CL(), clock: () => clock,
  collide, collideCart, floorAt: (x, y, z) => surfaceBelow(x, y + 0.3, z), reachable: (c, it) => itemReachable(c, it),
  knock: knockChar, vehicles: () => street.vehicles, npcs: () => street.npcs, knockNpc: (n, vx, vz, t) => street.knockNpc(n, vx, vz, t),
});
function grabCart(c, cart) {
  if (CL()) netSend({ t: 'a', a: 'cart', i: cart.i });
  else if (carts.grab(c, cart) && c === chars[0] && !settings.cartTip) { settings.cartTip = 1; toast('🛒 Roll over junk to scoop it up (4 parts). Push the cart into your house to unload it.'); }
}
function releaseCart(c) {
  if (CL()) { netSend({ t: 'a', a: 'cartoff' }); carts.release(c); cartLock = clock + 0.6; }
  else carts.release(c, 1.5);
}
// force: even the armed nuke (only when its carrier becomes a ghost)
function dropHeld(c, fling, force = false) {
  if (fling && c.cart && !CL()) carts.release(c, 2);   // knocked off the cart too
  if (!c.held) return;
  if (c.held === 'nuke' && !force) return;   // no going back: the armed nuke can't be dropped or knocked loose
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
function pushOut(c, x0, x1, z0, z1, R = RAD) {
  const nx = clamp(c.pos.x, x0, x1), nz = clamp(c.pos.z, z0, z1);
  const dx = c.pos.x - nx, dz = c.pos.z - nz, d = Math.hypot(dx, dz);
  if (d >= R) return;
  if (d < 1e-4) {   // centre inside the box: leave by the nearest side
    const l = c.pos.x - x0, r = x1 - c.pos.x, b = c.pos.z - z0, t = z1 - c.pos.z, m = Math.min(l, r, b, t);
    if (m === l) c.pos.x = x0 - R; else if (m === r) c.pos.x = x1 + R; else if (m === b) c.pos.z = z0 - R; else c.pos.z = z1 + R;
  } else { c.pos.x += dx / d * (R - d); c.pos.z += dz / d * (R - d); }
}
// a cart: walls, props and cars push it out like a person, but it is wider and only a metre tall
function collideCart(c, R) {
  const feet = c.pos.y, j0 = Math.max(0, cell(feet + STEP)), j1 = Math.min(60, cell(feet + 1.0));
  const i0 = cell(c.pos.x - R), i1 = cell(c.pos.x + R), k0 = cell(c.pos.z - R), k1 = cell(c.pos.z + R);
  for (let i = i0; i <= i1; i++)
    for (let k = k0; k <= k1; k++) {
      let blocked = false;
      for (let j = j0; j <= j1 && !blocked; j++) blocked = (j + 1) * CS > feet + STEP && solidAt(i, j, k, c);
      if (blocked) pushOut(c, i * CS, (i + 1) * CS, k * CS, (k + 1) * CS, R);
    }
  eachCollider(c.pos.x - R, c.pos.x + R, c.pos.z - R, c.pos.z + R, col => { if (col.h > feet + STEP) pushOut(c, col.x0, col.x1, col.z0, col.z1, R); });
  street.pushChar(c);
  c.pos.x = clamp(c.pos.x, -MAPX + 0.8, MAPX - 0.8); c.pos.z = clamp(c.pos.z, -MAPZ + 0.8, MAPZ - 0.8);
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
let shake = 0, hurtA = 0, zapA = 0, flashA = 0, gasA = 0;
function hurt(a) { hurtA = Math.max(hurtA, a); }
const _bc = new THREE.Vector3(), _bv = new THREE.Vector3();
// Breaks one brick. A blast (origin + power) throws it as shards, or now and then as a whole brick that
// smashes where it lands; falling = it lost its support and drops straight down as a whole brick.
function destroyBlock(b, origin, attacker, power, falling = false) {
  if (!b.alive) return;
  // steel plating: the first hit only dents it (falling still brings it down)
  if (b.steel >= 0 && b.hp > 1 && !falling) {
    dentBrick(b);
    if (Math.random() < 0.25) { brickCenter(b, _bc); spawnDust(_bc.x, _bc.y, _bc.z, 0.2, 0.6, smokeCol.set(0xffd27a), 0.35, 0, 1, 0, 0.9); }
    return;
  }
  b.wasSteel = b.steel >= 0;
  b.alive = false;
  if (H()) netBr.push(b.id, falling ? 1 : 0, origin ? r2(origin.x) : 0, origin ? r2(origin.y) : 0, origin ? r2(origin.z) : 0, r2(power || 0));
  const bld = b.bld; bld.alive--;
  if (attacker && bld.kind === 'house') attacker.score += bld.owner && bld.owner.team === attacker.team ? -1 : 1;   // your own (or your teammate's) house costs you
  hideBlock(b);
  if (b.twin && b.twin.alive) { b.twin.alive = false; bld.alive--; }   // thin panels break as one
  brickCenter(b, _bc);
  if (b.set.glass) sfx('glass', _bc);
  else if (!falling) sfx('crack', _bc);
  else { fallN++; fallAt.x = _bc.x; fallAt.y = _bc.y; fallAt.z = _bc.z; }   // falling bricks rumble together (see tick)
  if (b.set.thin) { if (b.rot) _bc.x = b.x; else _bc.z = b.z; }
  if (falling) {
    if (b.wasSteel || !launchChunk(b, _bc, _bv.set((Math.random() - 0.5) * 0.6, -0.5 - Math.random(), (Math.random() - 0.5) * 0.6), 3)) shatter(b, _bc, 0, 0, 0, 0.3);
  } else {
    const dx = _bc.x - origin.x, dy = _bc.y - origin.y, dz = _bc.z - origin.z, d = Math.max(0.4, Math.hypot(dx, dy, dz));
    const k = power * (14 / d + 3) / d;
    const vx = dx * k, vy = dy * k + power * (3 + Math.random() * 5), vz = dz * k;
    if (b.set.glass || b.wasSteel || Math.random() > debrisCfg.chunkChance || !launchChunk(b, _bc, _bv.set(vx, vy, vz))) shatter(b, _bc, vx, vy, vz);
  }
  if (b.links) for (const l of b.links) dropLink(l);
  if (bld.kind === 'store' && b.front && !bld.ruined && !CL()) breachStore(bld, attacker);
}
function dropLink(l) {
  if (l.dropped) return;
  l.dropped = true;
  const s = 2 + Math.random() * 2;
  dropMesh(l.obj, new THREE.Vector3(l.f.x * s, 1 + Math.random() * 2, l.f.z * s), new THREE.Vector3((Math.random() - 0.5) * 3, 0, (Math.random() - 0.5) * 3));
}
// Bricks that nothing holds up any more fall: support comes from the ground straight up,
// and a brick can hang on its neighbours for at most SPAN bricks sideways.
function collapse(bld, attacker, span = SPAN) {   // span: how far bricks may hang sideways (an earthquake shakes it down to 3)
  const dist = new Map(), buckets = [];
  for (let d = 0; d <= span; d++) buckets.push([]);
  for (const b of bld.blocks) if (b.alive && b.j === 0) { dist.set(b, 0); buckets[0].push(b); }
  const relax = (i, j, k, nd) => {
    if (nd > span || j < 0) return;
    const n = grid.get(ck(i, j, k));
    if (!n || !n.alive || n.bld !== bld) return;
    const od = dist.get(n);
    if (od !== undefined && od <= nd) return;
    dist.set(n, nd); buckets[nd].push(n);
  };
  for (let d = 0; d <= span; d++) {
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
  say(`${attacker ? attacker.name : 'Something'} blew open the ${st.name}!`);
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
  say(`${NAMES[h.i]}'s house is destroyed!`);
  shake = Math.min(2, shake + 1);
  sfx('rumble', { x: h.cx, y: 2, z: h.cz }, { size: 3 }); slowMo();
  const standing = houses.filter(x => !x.destroyed && chars.some(c => c.house === x));
  const teamsLeft = new Set(standing.map(x => x.owner.team));
  if (teamsLeft.size <= 1 && chars.length > 1 && (!teamOf || new Set(chars.map(c => c.team)).size > 1))
    setTimeout(() => endMatch(null, null, teamOf && standing.length ? standing[0].owner.team : null), 2500);   // 2 vs 2: the team still standing wins
}
function makeGhost(c) {
  dropHeld(c, true, true);   // a ghost can't hold anything, not even an armed nuke (someone else can grab it)
  spillPockets(c);
  c.charge = -1;
  c.ghost = true; ghostLook(c);
  if (c === chars[0] && bp.open) closeBlueprint();
  if (c === chars[0]) sfx('ghost');
  if (c === chars[0]) deathChoice();
}
// ---------- When your house falls: haunt as a ghost, or spectate the others ----------
const spec = { on: false, ask: false, target: null };
function deathChoice() {
  spec.on = false; spec.ask = true; spec.target = null;
  showToast('💀 Your house is gone! Press 1 to haunt as a ghost, or 2 to spectate.');
}
const specList = () => chars.filter(o => o !== chars[0] && !o.ghost);
function specNext(dir) {
  const L = specList();
  if (!L.length) { spec.on = false; spec.target = null; return; }
  const i = L.indexOf(spec.target);
  spec.target = L[i < 0 ? 0 : (i + dir + L.length) % L.length];
}
// a ghost's controls: 1 ghost, 2 spectate; spectating: click next, right click previous. true = spectating (nothing else to do)
function ghostControls(c, dt) {
  if (deathKey === 1 && (spec.on || spec.ask)) {
    spec.on = false; spec.ask = false;
    showToast('👻 You are a ghost. Punch (F / right click) carriers to knock things out of their hands. 2: spectate');
  } else if (deathKey === 2 && !spec.on) {
    if (specList().length) { spec.on = true; spec.ask = false; spec.target = null; specNext(1); }
    else showToast('Nobody is left to watch.');
  }
  if (!spec.on) { if (spec.ask) hintText = '💀  1  haunt as a ghost   ·   2  spectate'; return false; }
  if (!spec.target || spec.target.ghost || !chars.includes(spec.target)) specNext(1);
  if (!spec.on) return false;   // everyone else is a ghost too
  if (wantPress) specNext(1);
  if (wantPunch) specNext(-1);
  move(c, 0, 0, dt);
  setLooked(null); hideArc(); c.charge = -1;
  hintText = `🎥 Watching ${spec.target.name}  ·  click: next  ·  right click: previous  ·  1: back to ghost`;
  return true;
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
const ringGeo = new THREE.RingGeometry(0.8, 1, 32);
// A few lights that never leave the scene. Adding or removing a light makes three.js rebuild the shader of
// every material, which froze the game for a moment after every bomb (offline too). Now blasts, flashes,
// fires and thermite borrow one of these and give it back; when all are busy the oldest one is taken.
const lightPool = [];
let lightN = 0;
for (let n = 0; n < 3; n++) { const l = new THREE.PointLight(0xffffff, 0, 10); l.userData.owner = null; l.userData.n = 0; scene.add(l); lightPool.push(l); }
function takeLight(color, intensity, dist, owner) {
  const l = lightPool.find(q => !q.userData.owner) || lightPool.reduce((a, b) => (a.userData.n < b.userData.n ? a : b));
  l.userData.owner = owner; l.userData.n = ++lightN;
  l.color.setHex(color); l.intensity = intensity; l.distance = dist;
  return l;
}
const ownsLight = (l, owner) => !!l && l.userData.owner === owner;
function dropLight(l, owner) { if (ownsLight(l, owner)) { l.userData.owner = null; l.intensity = 0; } }
function boom(p, R, shock = false) {
  if (H()) netFx.push(['b', r2(p.x), r2(p.y), r2(p.z), R, shock ? 1 : 0]);
  sfx('boom', p, { size: shock ? 0.6 : R / 2.8 }); if (shock) sfx('zap', p);
  const ball = new THREE.Mesh(sphereGeo, new THREE.MeshBasicMaterial({ color: shock ? 0x9fd0ff : 0xffdd77, transparent: true }));
  ball.position.copy(p); scene.add(ball); fx.push({ m: ball, t: 0, life: 0.45, type: 'ball', R, shock, own: 1 });
  const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: shock ? 0x8fc8ff : 0xffffff, transparent: true, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.set(p.x, 0.16, p.z); scene.add(ring); fx.push({ m: ring, t: 0, life: 0.5, type: 'ring', R: shock ? 4.5 : R, own: 1 });
  const fl = { t: 0, life: 0.4, type: 'light' };
  fl.m = takeLight(shock ? 0x66aaff : 0xffaa33, 60, R * 9, fl); fl.m.position.copy(p).setY(p.y + 1.5);
  fx.push(fl);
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
// flashbang: a huge white light, sparks, no smoke
function flashBurst(p) {
  if (H()) netFx.push(['f', r2(p.x), r2(p.y), r2(p.z)]);
  sfx('flash', p);
  if (chars[0] && chars[0].pos.distanceTo(p) < 12) sfx('ring');   // ears ringing
  const ball = new THREE.Mesh(sphereGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true }));
  ball.position.copy(p); scene.add(ball); fx.push({ m: ball, t: 0, life: 0.3, type: 'ball', R: 2.5, shock: true, own: 1 });
  const fl = { t: 0, life: 0.35, type: 'light', I: 400 };
  fl.m = takeLight(0xffffff, 400, 40, fl); fl.m.position.copy(p).setY(p.y + 1);
  fx.push(fl);
  for (let k = 0; k < 24; k++) {
    const s = new THREE.Mesh(debrisGeo, zapMat); s.position.copy(p); s.scale.setScalar(0.5); scene.add(s);
    fx.push({ m: s, v: new THREE.Vector3(Math.random() - 0.5, Math.random(), Math.random() - 0.5).normalize().multiplyScalar(8 + Math.random() * 8), t: 0, life: 0.5, type: 'spark' });
  }
}
// lightning for the shock bomb
const boltMat = new THREE.LineBasicMaterial({ color: 0xcfe8ff, transparent: true });
function bolt(a, b) {
  if (H()) netFx.push(['z', r2(a.x), r2(a.y), r2(a.z), r2(b.x), r2(b.y), r2(b.z)]);
  sfx('zap', b);
  const pts = [], n = 8;
  for (let i = 0; i <= n; i++) {
    const t = i / n, j = i === 0 || i === n ? 0 : 0.5;
    pts.push(new THREE.Vector3(a.x + (b.x - a.x) * t + (Math.random() - 0.5) * j, a.y + (b.y - a.y) * t + (Math.random() - 0.5) * j, a.z + (b.z - a.z) * t + (Math.random() - 0.5) * j));
  }
  const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), boltMat.clone());
  scene.add(l); fx.push({ m: l, t: 0, life: 0.3, type: 'bolt', own: 2 });
}
// opts: shock (stun 7 m), frag (throw people 6 m), razor (windows within 9 m), flash (no damage, blinds), noBlocks
function explode(p, owner, R = BOMB_R, opts = {}) {
  if (opts.flash) flashBurst(p); else boom(p, R, opts.shock);
  if (!opts.flash && !CL()) { street.onBlast(p, R); carts.onBlast(p, R); }   // cars flip, neighbours fall over, carts tip
  const hit = new Set(), scorched = [];
  const RG = opts.razor ? 9 : R * 1.3, RS = R + 1.4;   // glass shatters a bit further out; soot reaches further still
  const RR = opts.noBlocks || opts.flash ? 0 : Math.max(RS, RG);
  const i0 = cell(p.x - RR), i1 = cell(p.x + RR), k0 = cell(p.z - RR), k1 = cell(p.z + RR);
  const j0 = Math.max(0, cell(p.y - RR)), j1 = Math.min(60, cell(p.y + RR));
  if (RR > 0) for (let i = i0; i <= i1; i++) for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) {
    const b = grid.get(ck(i, j, k));
    if (!b || !b.alive) continue;
    const dx = (i + 0.5) * CS - p.x, dy = (j + 0.5) * CS - p.y, dz = (k + 0.5) * CS - p.z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const reach = b.set.glass && b.steel < 0 ? RG : R * (0.86 + Math.random() * 0.24);   // ragged edges, not a perfect ball (plated windows count as steel)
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
  for (let n = items.length - 1; n >= 0; n--) {   // a blast tears any parcel open
    const it = items[n];
    if (it.type === 'parcel' && it.pos.distanceTo(p) < R * 1.6 + 0.8 && !opts.flash) openParcel(it, null);
  }
  for (const it of items) {
    const d = it.pos.distanceTo(p);
    if (d < R * 2.2) { const dir = it.pos.clone().sub(p).setY(0).normalize(); it.vel.add(dir.multiplyScalar(12 / (d + 1) + 2)); it.vel.y = 6; }
  }
  for (const c of chars) {
    if (c.ghost) continue;
    const d = c.pos.distanceTo(p);
    if (d < R * 1.6 && !opts.flash) {
      dropHeld(c, true); c.charge = -1;
      c.vel.add(c.pos.clone().sub(p).setY(0).normalize().multiplyScalar(14)); c.vy = Math.max(c.vy, 5); c.stun = 0.6;
      oneShot(c, 'Hit', 0.45); startRag(c, c.pos.x - p.x, c.pos.z - p.z, 0.95); sfx('oof', c.pos);
      if (c === chars[0]) hurt(1);
    }
    if (opts.frag && d < 6) {   // frag: everyone around is thrown back hard
      dropHeld(c, true); c.charge = -1; c.stun = Math.max(c.stun, 0.8);
      c.vel.add(c.pos.clone().sub(p).setY(0).normalize().multiplyScalar(18 * (1 - d / 7))); c.vy = Math.max(c.vy, 6); startRag(c, c.pos.x - p.x, c.pos.z - p.z, 1.15);
      if (c === chars[0]) hurt(0.8);
    }
    if (opts.razor && d < 5) { dropHeld(c, true); c.stun = Math.max(c.stun, 0.6); if (c === chars[0]) hurt(0.6); }
    if (opts.flash && d < 9) { dropHeld(c, true); c.charge = -1; c.stun = Math.max(c.stun, 1.4); }
    if (opts.flash && d < 16 && c === chars[0]) {   // blinded, more so if you were looking towards it
      camForward(fwd); _d.copy(p).sub(camera.position).normalize();
      flashA = Math.max(flashA, Math.max(0.35, (_d.dot(fwd) + 0.2) / 1.2) * (1 - d / 16));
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
  if (p.y < 2.8 && street.solidAt(p)) return true;                       // cars and the mail truck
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
const ROCKET_V = 26;
function launchBomb(c, P, v, kind) {
  clearHeld(c); oneShot(c, 'Throw', 0.4); sfx('whoosh', P);
  const m = kind === 'nuke' ? nukeMesh() : bombMesh(kind); m.position.copy(P); scene.add(m);
  const b = { m, v: v.clone(), owner: c, life: 0, t: 0, kind, state: 'fly', bounces: 0, prev: P.clone() };
  if (ROCKETS.has(kind)) {   // rockets fly dead straight at a fixed speed
    if (b.v.lengthSq() < 1e-4) b.v.set(Math.sin(c.face), 0, Math.cos(c.face));
    b.v.setLength(ROCKET_V); b.state = 'rocket';
  }
  flying.push(b);
  return b;
}
function lobVel(P, T) {
  const t = Math.max(0.75, Math.hypot(T.x - P.x, T.z - P.z) / 11);
  return new THREE.Vector3((T.x - P.x) / t, (T.y - P.y + 0.5 * G * t * t) / t, (T.z - P.z) / t);
}
// things that happen a moment later (firecracker pops, breaching charge, the big one's after-blasts)
const delayed = [];
function later(t, fn) { delayed.push({ t, fn }); }
function updateDelayed(dt) {
  for (let k = delayed.length - 1; k >= 0; k--) { const d = delayed[k]; d.t -= dt; if (d.t <= 0) { delayed.splice(k, 1); d.fn(); } }
}
// the direction a bomb was travelling, flat on the ground
function hDir(v, owner) {
  const h = Math.hypot(v.x, v.z);
  return h > 0.5 ? new THREE.Vector3(v.x / h, 0, v.z / h) : new THREE.Vector3(Math.sin(owner ? owner.face : 0), 0, Math.cos(owner ? owner.face : 0));
}
// put a bomb down on whatever is below it (backing out of a wall first)
function settle(b, p) {
  const d = hDir(b.v, b.owner);
  for (let n = 0; n < 4 && solidW(p.x, p.y, p.z, null); n++) { p.x -= d.x * 0.3; p.z -= d.z * 0.3; }
  p.y = surfaceBelow(p.x, p.y + 0.3, p.z) + bombOff(b.kind);
  b.v.set(0, 0, 0);
  b.m.rotation.set(0, Math.atan2(d.x, d.z), 0);
}
function bounce(b, p) {
  p.copy(b.prev);
  const sx = Math.sign(b.v.x) * 0.4, sz = Math.sign(b.v.z) * 0.4;
  const below = p.y <= 0.5 || solidW(p.x, p.y - 0.35, p.z, b.owner) || colliderTop(p.x, p.z) > p.y - 0.45;
  if (below && b.v.y < 0) { if (b.v.y < -3) sfx('thud', p, { vol: 0.5 }); b.v.y = Math.abs(b.v.y) * 0.62; b.v.x *= 0.85; b.v.z *= 0.85; }
  else {
    const hx = solidW(p.x + sx, p.y, p.z, b.owner) || colliderTop(p.x + sx, p.z) > p.y;
    const hz = solidW(p.x, p.y, p.z + sz, b.owner) || colliderTop(p.x, p.z + sz) > p.y;
    if (hx) b.v.x = -b.v.x * 0.65;
    if (hz) b.v.z = -b.v.z * 0.65;
    if (!hx && !hz) b.v.y = -Math.abs(b.v.y) * 0.5;
  }
  b.life = 0;   // a moment's grace so it does not hit the same spot again
  spawnDust(p.x, p.y, p.z, 0.3, 0.8, smokeCol.set(0x9a9286), 0.6, 0, 0.3, 0, 0.4);
}
function spawnBomblets(P, owner, n, base) {
  for (let k = 0; k < n; k++) {
    const a = k * Math.PI * 2 / n + Math.random() * 0.8, sp = 3.5 + Math.random() * 3;
    const m = bombMesh('bomblet'); m.position.set(P.x, P.y + 0.4, P.z); scene.add(m);
    const v = new THREE.Vector3(Math.cos(a) * sp, 5 + Math.random() * 2.5, Math.sin(a) * sp);
    if (base) v.add(base);
    flying.push({ m, v, owner, life: 0, t: 0, kind: 'bomblet', state: 'fly', bounces: 0, prev: P.clone() });
  }
}
// Earthquake: the bottom metre of every wall nearby crumbles, so everything on it comes down.
function quake(P, owner) {
  boom(P, 2.0);
  const R = 6.5, hit = new Set(), c0 = { x: P.x, y: 0, z: P.z };
  for (let i = cell(P.x - R); i <= cell(P.x + R); i++) for (let k = cell(P.z - R); k <= cell(P.z + R); k++) {
    if (Math.hypot((i + 0.5) * CS - P.x, (k + 0.5) * CS - P.z) > R) continue;
    for (let j = 0; j <= 1; j++) { const b = grid.get(ck(i, j, k)); if (b && b.alive) { destroyBlock(b, c0, owner, 0.25); hit.add(b.bld); } }
  }
  for (const bld of hit) collapse(bld, owner, bld.kind === 'street' ? SPAN : 3);   // shaken loose: nothing hangs far
  shake = 3;
  for (let n = 0; n < 18; n++) {
    const a = n / 18 * Math.PI * 2;
    spawnDust(P.x + Math.cos(a) * 2, 0.4, P.z + Math.sin(a) * 2, 1.2, 3.5, smokeCol.set(0xa8906a), 3, Math.cos(a) * 7, 0.3, Math.sin(a) * 7, 0.6);
  }
  for (const c of chars) {
    if (c.ghost || c.pos.distanceTo(P) > 12) continue;
    dropHeld(c, true); c.stun = Math.max(c.stun, 1.2); c.vy = Math.max(c.vy, 6);
    if (c === chars[0]) hurt(0.7);
  }
  for (const bld of hit) if (bld.kind === 'house') checkHouse(bld);
}
// set off all of someone's remote bombs
function detonateRemotes(owner) {
  let n = 0;
  if (flying.some(b => b.kind === 'remote' && b.owner === owner && b.state === 'stuck')) sfx('beep', owner.pos);
  for (let k = flying.length - 1; k >= 0; k--) {
    const b = flying[k];
    if (b.kind !== 'remote' || b.owner !== owner || b.state !== 'stuck') continue;
    scene.remove(b.m); flying.splice(k, 1); explode(b.m.position.clone(), owner, 3.2); n++;
  }
  return n;
}
function homingTarget(b) {
  if (!b.target || b.target.destroyed) {
    let best = null, bd = Infinity;
    for (const h of houses) { if (h === b.owner.house || h.destroyed) continue; const d = Math.hypot(h.cx - b.m.position.x, h.cz - b.m.position.z); if (d < bd) { bd = d; best = h; } }
    b.target = best;
  }
  return b.target ? _look2.set(b.target.cx, 1.6, b.target.cz) : null;
}
// What happens when a bomb hits something. Returns true when the bomb is used up.
function impact(b, p, what, ch) {
  const P = p.clone(), dirH = hDir(b.v, b.owner), o = b.owner;
  switch (b.kind) {
    case 'big': explode(P, o, 4.2); shake = Math.min(2.5, shake + 0.6); return true;
    case 'tnt': explode(P, o, 3.8); shake = Math.min(2.5, shake + 0.5); return true;
    case 'demolition': explode(P, o, 5.0); shake = Math.min(2.8, shake + 0.9); return true;
    case 'megabomb':
      explode(P, o, 6.5); shake = 3;
      for (let n = 0; n < 3; n++) { const a = n * 2.1 + Math.random(); later(0.25 + n * 0.2, () => explode(new THREE.Vector3(P.x + Math.cos(a) * 3.4, Math.max(0.6, P.y), P.z + Math.sin(a) * 3.4), o, 3)); }
      return true;
    case 'cluster': explode(P, o, 1.6); spawnBomblets(P, o, 4); return true;
    case 'bomblet': explode(P, o, 1.9); return true;
    case 'sticky': case 'remote':
      b.state = 'stuck'; b.stuckTo = ch || null; b.remote = b.kind === 'remote';
      b.fuse = b.remote ? 45 : 2.2; b.armT = 1.5;
      if (!ch) p.addScaledVector(b.v.clone().normalize(), -0.22);
      if (b.remote && o === chars[0]) toast('Remote bomb placed. G sets it off.');
      if (ch === chars[0]) toast(`A ${BOMBS[b.kind].name} is stuck to you!`); else if (ch) toast(`${ch.name} has a ${BOMBS[b.kind].name} on them!`);
      return false;
    case 'shock': explode(P, o, 1.8, { shock: true }); return true;
    case 'drill':
      if (what === 'world' && P.y > 0.45) {
        const hv = Math.hypot(b.v.x, b.v.z);
        b.dir = hv > 2 ? new THREE.Vector3(b.v.x / hv, 0, b.v.z / hv) : b.v.clone().normalize();
        b.state = 'drill'; b.dist = 0; b.hitB = new Set();
        return false;
      }
      explode(P, o, 2.8); return true;
    case 'fire': explode(P, o, 2.3); startFire(P, o); return true;
    case 'napalm': explode(P, o, 2.0); startFire(P, o, { life: 10, eat: 6, rIn: 1.2, grow: 0.35, spread: 3.8 }); return true;
    case 'acid': explode(P, o, 1.4); startFire(P, o, { acid: true, life: 9, eat: 4, rIn: 0.5, grow: 0.22, spread: 2.6 }); return true;
    case 'smoke': case 'stink':
      b.state = b.kind; b.t = 0; b.emit = 0; b.gasT = 0;
      settle(b, p);
      return false;
    case 'flash': explode(P, o, 0, { flash: true }); return true;
    case 'razor': explode(P, o, 2.2, { razor: true }); return true;
    case 'frag': explode(P, o, 2.6, { frag: true }); return true;
    case 'bouncer':
      if (what === 'world' && b.bounces < 3 && b.t < 5) { bounce(b, p); b.bounces++; return false; }
      explode(P, o, 2.8); return true;
    case 'mine':
      if (what === 'char') { explode(P, o, 2.6); return true; }
      settle(b, p); b.state = 'mine'; b.arm = 1.0; b.fuse = 40;
      return false;
    case 'timebomb': settle(b, p); b.state = 'timer'; b.fuse = 6; return false;
    case 'roller':
      if (what === 'world' && P.y < 0.8) { settle(b, p); b.state = 'roll'; b.dir = dirH; b.fuse = 4; return false; }
      explode(P, o, 2.8); return true;
    case 'firecracker':
      for (let n = 0; n < 6; n++) {
        const q = new THREE.Vector3(P.x + dirH.x * n * 1.3, Math.max(0.4, P.y), P.z + dirH.z * n * 1.3);
        later(n * 0.16, () => explode(q, o, 1.5));
      }
      return true;
    case 'breach':
      explode(P, o, 2.1);
      for (let n = 1; n <= 4; n++) { const q = new THREE.Vector3(P.x + dirH.x * n * 1.3, P.y, P.z + dirH.z * n * 1.3); later(n * 0.07, () => explode(q, o, 2.1)); }
      return true;
    case 'thermite':
      if (ch) { ch.stun = Math.max(ch.stun, 1); dropHeld(ch, true); }
      b.state = 'thermite'; b.dir = dirH; b.fuse = 3.2; b.burnT = 0; b.hitB = new Set();
      p.addScaledVector(b.v.clone().normalize(), -0.15);
      b.light = takeLight(0xffe0a0, 25, 8, b);
      return false;
    case 'quake': quake(P, o); return true;
    case 'vortex': settle(b, p); b.state = 'vortex'; b.fuse = 3.2; b.vortex = true; return false;
    case 'rocket': case 'homing': explode(P, o, 3.4); return true;
    case 'mirv': explode(P, o, 1.9); return true;   // hit something before it could split
    case 'nuke': nukeBlast(P, o); return true;
    default: explode(P, o, 2.8); return true;
  }
}
const _look = new THREE.Vector3(), _look2 = new THREE.Vector3(), SMOKE_GREY = new THREE.Color(0x9a9a98), STINK = [0x7ab040, 0x8cc04a, 0x6a9a3a];
const VORTEX = [0x8a4ae0, 0xb07aff, 0x5a2ab0];
function blink(b, rate) { const l = b.m.getObjectByName('light'); if (l) l.visible = Math.sin(b.t * rate) > 0; }
function updateBombs(dt) {
  for (let k = flying.length - 1; k >= 0; k--) {
    const b = flying[k], p = b.m.position;
    b.t += dt;
    let done = false;
    if (b.state === 'fly' || b.state === 'rocket') {
      const rocket = b.state === 'rocket';
      if (b.kind === 'homing') { const t = homingTarget(b); if (t) { _look.subVectors(t, p).setLength(ROCKET_V); b.v.lerp(_look, Math.min(1, 2.4 * dt)).setLength(ROCKET_V); } }
      let what = null, ch = null;
      for (let left = dt; left > 1e-6 && !what;) {
        const s = Math.min(SUB, left); left -= s;
        b.prev.copy(p);
        if (!rocket) b.v.y -= G * s;
        p.addScaledVector(b.v, s); b.life += s;
        if (b.life > 0.06) { if (bombHits(p, b.owner)) what = 'world'; else if ((ch = charHit(p, b.owner))) what = 'char'; }
      }
      if (rocket || b.kind === 'drill' || b.kind === 'nuke') b.m.lookAt(_look.copy(p).add(b.v)); else b.m.rotation.x += dt * 8;
      if (rocket && Math.random() < 0.8) spawnDust(p.x - b.v.x * 0.02, p.y, p.z - b.v.z * 0.02, 0.25, 1.0, smokeCol.set(0xb0aca6), 0.9, 0, 0.3, 0, 0.55);
      if (what) done = impact(b, p, what, ch);
      else if (b.kind === 'mirv' && b.life > 0.8) { explode(p.clone(), b.owner, 1.2); spawnBomblets(p, b.owner, 5, b.v.clone().multiplyScalar(0.45)); done = true; }
      else if (rocket && b.life > 4) { explode(p.clone(), b.owner, 2.8); done = true; }
    } else if (b.state === 'stuck') {
      b.fuse -= dt;
      if (b.stuckTo) { if (b.stuckTo.ghost) b.stuckTo = null; else p.set(b.stuckTo.pos.x, b.stuckTo.pos.y + 1.15, b.stuckTo.pos.z); }
      if (b.remote) {
        blink(b, 6);
        if (b.owner.isBot && (b.armT -= dt) <= 0) b.fuse = 0;   // bots set theirs off right away
        if (b.fuse <= 0) { explode(p.clone(), b.owner, 3.2); done = true; }
      } else {
        b.m.scale.setScalar(Math.sin(b.t * (8 + (2.2 - b.fuse) * 14)) > 0 ? 1.15 : 1);   // blinks faster and faster
        if (b.fuse <= 0) { explode(p.clone(), b.owner, 3.0); done = true; }
      }
    } else if (b.state === 'mine') {
      b.arm -= dt; b.fuse -= dt;
      blink(b, b.arm > 0 ? 3 : 14);
      if (b.arm <= 0) for (const c of chars) {
        if (c === b.owner || c.ghost) continue;
        if (Math.hypot(c.pos.x - p.x, c.pos.z - p.z) < 1.9 && Math.abs(c.pos.y - p.y) < 1.5) { b.fuse = 0; break; }
      }
      if (b.fuse <= 0) { explode(p.clone(), b.owner, 2.6); done = true; }
    } else if (b.state === 'timer') {
      b.fuse -= dt;
      b.m.scale.setScalar(Math.sin(b.t * (5 + (6 - b.fuse) * 4)) > 0 ? 1.08 : 1);
      if (b.fuse <= 0) { explode(p.clone(), b.owner, 4.6); shake = Math.min(2.8, shake + 0.8); done = true; }
    } else if (b.state === 'roll') {
      b.fuse -= dt;
      p.addScaledVector(b.dir, 6 * dt);
      const fl = surfaceBelow(p.x, p.y + 0.3, p.z) + bombOff(b.kind);
      p.y += (fl - p.y) * Math.min(1, dt * 12);
      const fx = p.x + b.dir.x * 0.45, fz = p.z + b.dir.z * 0.45;
      if (b.fuse <= 0 || solidW(fx, p.y + 0.1, fz, null) || colliderTop(fx, fz) > p.y + 0.15 || charHit(p, b.owner) || Math.abs(fx) > MAPX - 0.5 || Math.abs(fz) > MAPZ - 0.5) {
        explode(p.clone(), b.owner, 2.8); done = true;
      }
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
    } else if (b.state === 'thermite') {
      // white-hot: creeps through the wall, melting every brick around it, no boom
      b.fuse -= dt; b.burnT -= dt;
      p.addScaledVector(b.dir, 0.95 * dt);
      if (ownsLight(b.light, b)) { b.light.position.copy(p); b.light.intensity = 18 + Math.random() * 16; }
      if (b.burnT <= 0) {
        b.burnT = 0.08;
        const r = 0.85;
        for (let i = cell(p.x - r); i <= cell(p.x + r); i++) for (let kk = cell(p.z - r); kk <= cell(p.z + r); kk++) for (let j = Math.max(0, cell(p.y - r)); j <= cell(p.y + r); j++) {
          const bl = grid.get(ck(i, j, kk));
          if (bl && bl.alive && Math.hypot((i + 0.5) * CS - p.x, (j + 0.5) * CS - p.y, (kk + 0.5) * CS - p.z) < r) { destroyBlock(bl, p, b.owner, 0.06); b.hitB.add(bl.bld); }
        }
        spawnDust(p.x, p.y + 0.2, p.z, 0.3, 1.0, smokeCol.set(Math.random() < 0.5 ? 0xffe8a0 : 0xffffff), 0.5, (Math.random() - 0.5) * 2, 1.5, (Math.random() - 0.5) * 2, 0.9);
      }
      if (b.fuse <= 0) {
        dropLight(b.light, b);
        for (const bld of b.hitB) { collapse(bld, b.owner); if (bld.kind === 'house') checkHouse(bld); }
        done = true;
      }
    } else if (b.state === 'vortex') {
      b.fuse -= dt;
      b.m.rotation.y += dt * 12;
      // loose parts swirl in and hover in the middle until it pops
      for (const it of items) {
        _look.subVectors(p, it.pos).setY(0); const d = _look.length();
        if (d > 11 || d < 0.05) continue;
        _look.normalize();
        it.vel.addScaledVector(_look, 24 * dt);
        it.vel.x += -_look.z * 9 * dt; it.vel.z += _look.x * 9 * dt;
        const drag = Math.exp(-(d < 1.5 ? 6 : 2) * dt); it.vel.x *= drag; it.vel.z *= drag;
        it.vel.y = it.pos.y > p.y + 2 ? Math.min(it.vel.y, 0.5) : Math.max(it.vel.y, d < 2 ? 2.5 : 1.2);
      }
      for (const c of chars) {
        if (c.ghost) continue;
        _look.subVectors(p, c.pos).setY(0); const d = _look.length();
        if (d > 8 || d < 0.4) continue;
        c.vel.addScaledVector(_look.normalize(), 16 * dt);
        if (d < 3 && c.held) dropHeld(c, false);   // ripped out of their hands
      }
      if (Math.random() < 0.9) {
        const a = Math.random() * 6.28, r = 2 + Math.random() * 4;
        spawnDust(p.x + Math.cos(a) * r, p.y + 0.3 + Math.random() * 2, p.z + Math.sin(a) * r, 0.5, 1.4, smokeCol.set(VORTEX[Math.floor(Math.random() * 3)]), 0.8,
          -Math.sin(a) * 8 - Math.cos(a) * 3, 0.5, Math.cos(a) * 8 - Math.sin(a) * 3, 0.7);
      }
      if (b.fuse <= 0) { explode(p.clone(), b.owner, 1.8); done = true; }
    } else if (b.state === 'smoke' || b.state === 'stink') {
      const stink = b.state === 'stink', life = stink ? 10 : 9;
      if (b.t < life) {
        b.emit -= dt;
        while (b.emit <= 0) {
          b.emit += 0.06;
          spawnDust(p.x + (Math.random() - 0.5) * 0.4, p.y + 0.3, p.z + (Math.random() - 0.5) * 0.4, 1.2, 4.5 + Math.random() * 2.5,
            stink ? smokeCol.set(STINK[Math.floor(Math.random() * 3)]) : smokeCol.copy(SMOKE_GREY).multiplyScalar(0.85 + Math.random() * 0.3), 6 + Math.random() * 2,
            (Math.random() - 0.5) * 2.2, 0.5 + Math.random() * 0.8, (Math.random() - 0.5) * 2.2, stink ? 0.75 : 0.88);
        }
        // stink: nobody can hold on to anything in the cloud
        if (stink && (b.gasT -= dt) <= 0) {
          b.gasT = 0.5;
          for (const c of chars) {
            if (c.ghost || c.pos.distanceTo(p) > 4.6) continue;
            if (c.held) dropHeld(c, false);
            c.stun = Math.max(c.stun, 0.15);
            if (c === chars[0]) gasA = 1;
          }
        }
      }
      if (b.t > life + 2) done = true;
    }
    if (done) { scene.remove(b.m); flying.splice(k, 1); }
  }
}

// ---------- Fire and acid (fire bomb, napalm, acid bomb) ----------
const fires = [];
const FLAME = [0xff7a1a, 0xffa428, 0xffd24a, 0xff5a10];
const ACID = [0x7aff5a, 0x5ad83a, 0xb0ff7a, 0x3aa82a];
// o: life (s), eat (bricks per tick), rIn/grow (where it eats: from rIn out, growing per second), spread (how wide it burns), acid
function startFire(p, owner, o = {}) {
  if (H()) netFx.push(['fi', r2(p.x), r2(p.y), r2(p.z), o.acid ? 1 : 0, o.life || 7, o.spread || 2.6]);
  const acid = !!o.acid, y = Math.max(0.2, p.y - 0.5);
  const f = { x: p.x, y, z: p.z, t: 0, life: o.life || 7, owner, tick: 0, emit: 0, light: null, burned: new Set(), hurtT: 0,
    acid, eat: o.eat || 2, rIn: o.rIn ?? 1.5, grow: o.grow ?? 0.25, spread: o.spread || 2.6 };
  f.light = takeLight(acid ? 0x6aff5a : 0xff7a22, 30, 10, f); f.light.position.set(p.x, y + 1, p.z);
  fires.push(f);
}
function updateFires(dt) {
  for (let k = fires.length - 1; k >= 0; k--) {
    const f = fires[k];
    f.t += dt; f.tick -= dt; f.emit -= dt; f.hurtT -= dt;
    const fade = Math.max(0, Math.min(1, (f.life - f.t) / 1.5)), cols = f.acid ? ACID : FLAME;
    while (f.emit <= 0) {
      f.emit += 0.045 * 2.6 / f.spread;
      spawnDust(f.x + (Math.random() - 0.5) * f.spread, f.y + 0.2 + Math.random() * 0.6, f.z + (Math.random() - 0.5) * f.spread, 0.45, f.acid ? 1.0 : 1.3,
        smokeCol.set(cols[Math.floor(Math.random() * cols.length)]), f.acid ? 0.8 : 0.55 + Math.random() * 0.4, 0, f.acid ? 0.8 : 2.5 + Math.random() * 2, 0, 0.9 * fade);
      if (!f.acid && Math.random() < 0.15) spawnDust(f.x + (Math.random() - 0.5) * 2, f.y + 1.5, f.z + (Math.random() - 0.5) * 2, 0.8, 2.6, smokeCol.set(0x3a3633), 2.5, 0, 1.6, 0, 0.5 * fade);
    }
    if (ownsLight(f.light, f)) f.light.intensity = (22 + Math.random() * 18) * fade;
    if (f.tick <= 0 && !CL()) {   // online friends only see the flames; the host's fire does the eating
      f.tick = 0.3;
      // eats bricks around the edge of its hole, creeping further out as it burns (acid: the low ones first)
      let ate = 0;
      for (let n = 0; n < 24 && ate < f.eat; n++) {
        const a = Math.random() * 6.28, r = f.rIn + Math.random() * (1.4 + f.t * f.grow);
        const b = grid.get(ck(cell(f.x + Math.cos(a) * r), cell(f.y - 0.4 + Math.random() * (f.acid ? 1.3 : 2.8)), cell(f.z + Math.sin(a) * r)));
        if (b && b.alive) { destroyBlock(b, { x: f.x, y: f.y, z: f.z }, f.owner, 0.2); f.burned.add(b.bld); ate++; }
      }
      if (Math.floor(f.t) !== Math.floor(f.t - 0.3)) for (const bld of f.burned) collapse(bld, f.owner);
    }
    if (f.hurtT <= 0 && !CL()) {
      f.hurtT = 0.8;
      for (const c of chars) {
        if (c.ghost || Math.hypot(c.pos.x - f.x, c.pos.z - f.z) > f.spread * 0.7 || Math.abs(c.pos.y - f.y) > 1.5) continue;
        dropHeld(c, true); c.stun = Math.max(c.stun, 0.35);
        c.vel.add(new THREE.Vector3(c.pos.x - f.x, 0, c.pos.z - f.z).normalize().multiplyScalar(5));
        if (c === chars[0]) hurt(0.6);
      }
    }
    if (f.t >= f.life) {
      dropLight(f.light, f);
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
  if (CL() && c === chars[0]) {   // online: swing here, the host decides what it hits
    if (c.punchCD > 0) return;
    c.punchCD = c.ghost ? 3 : 0.8; vm.punchT = 0.28; vm.lpunch = !!c.held; oneShot(c, 'Punch', 0.35);
    sfx(t ? 'punch' : 'swish', c.pos);
    netSend({ t: 'a', a: 'punch', v: t ? t.i : -1 });
    return;
  }
  if (c.punchCD > 0) return;
  c.punchCD = c.ghost ? 3 : 0.8;   // ghosts swing far less often
  if (c === chars[0]) { vm.punchT = 0.28; vm.lpunch = !!c.held; }
  if (c.mixer) oneShot(c, 'Punch', 0.35);
  else { c.g.scale.set(1.25, 0.85, 1.25); setTimeout(() => c.g.scale.set(1, 1, 1), 120); }
  if (t === undefined) t = nearestChar(c, o => !o.ghost && !isMate(c, o), 1.9);
  if (t && isMate(c, t)) t = null;   // no punching your teammate
  if (!t) { sfx(!c.ghost && street.punchNpc(c) ? 'punch' : 'swish', c.pos); return; }   // a neighbour, maybe
  sfx('punch', t.pos);
  // a ghost's punch is weak: half the time it fails to knock anything loose, and it barely pushes
  const loose = !c.ghost || Math.random() < 0.5;
  if (loose && t.held === 'code') say(`${c.name} knocked the code loose!`);
  if (loose) { dropHeld(t, true); t.charge = -1; }
  t.vel.add(t.pos.clone().sub(c.pos).setY(0).normalize().multiplyScalar(c.ghost ? 3 : 9)); t.stun = c.ghost ? 0.15 : 0.35;
  if (t === chars[0]) hurt(0.55);
}

// ---------- The workbench blueprint (player) ----------
const bp = { open: false, slots: [], craftT: -1, craftMix: null, craftKind: null, craftTool: null, lastMix: null, msg: '', msgT: 0, fresh: new Set() };
const advanced = () => settings.mode === 'advanced';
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
  if (bp.craftT >= 0) { if (CL()) netSend({ t: 'a', a: 'cancel' }); for (const k of bp.craftMix) h.parts[k]++; bp.craftT = -1; bp.craftTool = null; refreshPile(h); toast('Building stopped. Parts back in storage.'); }
  bp.open = false;
  bpClose();
}
function bpAction(act) {
  if (!act) return;
  const me = chars[0], h = me.house;
  const [a, arg] = act.split(':');
  const busy = bp.craftT >= 0;
  if (a !== 'info') bp.info = null;   // any other action closes the bomb details
  if (a === 'info') { bp.info = bp.info === arg ? null : arg; return; }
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
    if (CL()) netSend({ t: 'a', a: 'build', mix: bp.craftMix });
    refreshPile(h);
  } else if (a === 'tool') {   // advanced mode: a fixed tool recipe
    if (busy || !advanced() || !TOOLS[arg]) return;
    if (!canBuild(stockOf(h), TOOLS[arg].needs)) { bpFlash(`Not enough parts: a ${TOOLS[arg].name} needs ${needsText(TOOLS[arg].needs)}.`); return; }
    const mix = [];
    for (const [k, n] of Object.entries(TOOLS[arg].needs)) for (let q = 0; q < n; q++) { mix.push(k); h.parts[k]--; }
    bp.craftMix = mix; bp.craftTool = arg; bp.craftT = 0;
    if (CL()) netSend({ t: 'a', a: 'tool', k: arg });
    refreshPile(h);
  } else if (a === 'take' || a === 'takeTool') {
    const i = +arg;
    if (me.held && (a === 'takeTool' || pocketFree(me) < 0)) { bpFlash(a === 'take' ? 'Your hands and pockets are full.' : 'Your hands are full.'); return; }
    if (CL()) { if ((a === 'take' ? h.bombs : h.tools)[i]) { netSend({ t: 'a', a: 'take', i, tool: a === 'takeTool' }); me.lockT = 0; closeBlueprint(); } return; }
    if (a === 'take' && h.bombs[i] && (!me.held || pocketFree(me) >= 0)) { const k = h.bombs.splice(i, 1)[0]; stash(me, k); refreshPile(h); closeBlueprint(); }
    if (a === 'takeTool' && h.tools[i]) { const k = h.tools.splice(i, 1)[0]; give(me, 'tool', k); refreshPile(h); closeBlueprint(); }
  } else if (a === 'close') closeBlueprint();
}
function updateBlueprint(me, dt) {
  const h = me.house;
  if (me.stun > 0 || me.ghost || h.destroyed || !inside(h, me.pos, 0.3)) { if (me.stun > 0) toast('Knocked away from the workbench!'); closeBlueprint(); return; }
  if (bp.msgT > 0 && (bp.msgT -= dt) <= 0) bp.msg = '';
  if (bp.freshT > 0 && (bp.freshT -= dt) <= 0) bp.fresh = new Set();   // the new sketch draws itself once
  if (bp.craftT >= 0) {
    bp.craftT += dt;
    if (bp.craftT >= craftTime(me) && bp.craftTool) {
      if (!CL()) h.tools.push(bp.craftTool);   // online, the host puts it in your storage
      toast(`Built a ${TOOLS[bp.craftTool].name}.`); sfx('ding');
      bp.craftTool = null; bp.craftT = -1; refreshPile(h);
    } else if (bp.craftT >= craftTime(me)) {
      const kind = bp.craftKind;
      if (!CL()) h.bombs.push(kind);
      bp.lastMix = bp.craftMix; bp.slots = []; bp.craftT = -1;
      refreshPile(h); sfx('ding');
      if (!known.has(kind)) { known.add(kind); saveKnown(known); bp.fresh = new Set([kind]); bp.freshT = 2.5; toast(`New blueprint drawn: ${BOMBS[kind].name}!`); refreshCatalog(); }
      else toast(`Built a ${BOMBS[kind].name}.`);
    }
  }
  const full = bp.slots.length === 5, toolBusy = bp.craftT >= 0 && !!bp.craftTool, stock = stockOf(h);
  bpRender({
    stock, slots: bp.craftT >= 0 && !toolBusy ? bp.craftMix : bp.slots,
    result: !toolBusy && (full || bp.craftT >= 0) ? bombFor(mixOf(bp.craftT >= 0 ? bp.craftMix : bp.slots)) : null,
    known, fresh: bp.fresh, crafting: bp.craftT >= 0 ? bp.craftT / craftTime(me) : -1, bombs: h.bombs, canRepeat: !!bp.lastMix, handsFull: !!me.held && pocketFree(me) < 0, msg: bp.msg, info: bp.info || null,
    advanced: advanced(), tools: h.tools, craftTool: toolBusy ? bp.craftTool : null,
    toolCan: Object.fromEntries(TOOL_KEYS.map(k => [k, canBuild(stock, TOOLS[k].needs)])),
  });
}

// ---------- Input (pointer lock) ----------
const keys = {};
let ePressed = false, wantPress = false, wantDrop = false, wantPunch = false, wantJump = false, wantDetonate = false, mouseL = false, locked = false;
let slotWant = -1, wheelWant = 0, deathKey = 0;   // pocket key 1-3, mouse wheel step, ghost/spectate pick
const look = { yaw: 0, pitch: 0 };
function clearInput() {
  for (const k in keys) keys[k] = false;
  ePressed = wantPress = wantDrop = wantPunch = wantJump = wantDetonate = mouseL = false;
  slotWant = -1; wheelWant = 0; deathKey = 0;
}
const SLOT_KEYS = { Digit1: 0, Digit2: 1, Digit3: 2, Numpad1: 0, Numpad2: 1, Numpad3: 2 };
const BP_KEYS = { Digit1: 'add:pipe', Digit2: 'add:wire', Digit3: 'add:powder', Digit4: 'add:battery', Numpad1: 'add:pipe', Numpad2: 'add:wire', Numpad3: 'add:powder', Numpad4: 'add:battery',
  Digit5: 'add:tnt', Digit6: 'add:alu', Digit7: 'add:chem', Digit8: 'add:clock', Digit9: 'add:fuel', Numpad5: 'add:tnt', Numpad6: 'add:alu', Numpad7: 'add:chem', Numpad8: 'add:clock', Numpad9: 'add:fuel',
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
      if (e.code === 'KeyG') wantDetonate = true;
      if (SLOT_KEYS[e.code] !== undefined) { slotWant = SLOT_KEYS[e.code]; deathKey = SLOT_KEYS[e.code] + 1; }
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
addEventListener('wheel', e => { if (locked && !bp.open && e.deltaY) wheelWant = e.deltaY > 0 ? 1 : -1; }, { passive: true });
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
function coneItem(eye, dir, only = null) {
  let best = null, bs = -Infinity;
  for (const it of items) {
    if (Math.abs(it.vel.y) > 1 || (only && !only(it))) continue;   // still flying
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
  const v = coneChar(c, eye, dir, o => o.held && o.held !== 'nuke' && !o.ghost && !isMate(c, o), 2.3);
  if (v) return { kind: 'char', v };
  for (const h of houses) if (h !== c.house && !friendlyHouse(c, h) && inside(h, c.pos) && (h.bombs.length > 0 || h.tools.length > 0 || PART_KEYS.some(k => h.parts[k] > 0))) return { kind: 'house', h };
  return null;
}
function doSteal(c, st) {
  sfx('swish', c.pos);
  if (st.kind === 'char') {
    const t = st.v.held, k = st.v.heldKind; clearHeld(st.v); st.v.charge = -1; give(c, t, k);
    // stealing from inside a smoke cloud is anonymous
    say(inSmoke(c.pos) ? (st.v === chars[0] && !net.started ? `Someone stole your ${itemName(t, k)}!` : `Someone stole a ${itemName(t, k)} from ${st.v.name}!`) : `${c.name} stole a ${itemName(t, k)} from ${st.v.name}!`);
    if (st.v === chars[0]) hurt(0.4);
  } else {
    const h = st.h;
    if (h.bombs.length) stash(c, h.bombs.pop());
    else if (h.tools.length) give(c, 'tool', h.tools.pop());
    else { const opts = PART_KEYS.filter(k => h.parts[k] > 0), k = opts[Math.floor(Math.random() * opts.length)]; h.parts[k]--; give(c, 'part', k); }
    refreshPile(h); say(`${c.name} robbed ${NAMES[h.i]}'s house!`);
  }
}

// ---------- Throw arc preview ----------
const arcDots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.06, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffe2a0, transparent: true, opacity: 0.9 }), 60);
arcDots.frustumCulled = false; arcDots.visible = false; scene.add(arcDots);
const landRing = new THREE.Mesh(new THREE.RingGeometry(BOMB_R - 0.2, BOMB_R, 40), new THREE.MeshBasicMaterial({ color: 0xff5533, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }));
landRing.rotation.x = -Math.PI / 2; landRing.visible = false; scene.add(landRing);
const _m4 = new THREE.Matrix4(), _ap = new THREE.Vector3(), _av = new THREE.Vector3();
function drawArc(P, V, owner, kind, straight = false) {
  _ap.copy(P); _av.copy(V);
  let n = 0;
  const every = straight ? 6 : 3;
  for (let s = 1; s <= 320; s++) {
    if (!straight) _av.y -= G * SUB;
    _ap.addScaledVector(_av, SUB);
    if (s > 4 && bombHits(_ap, owner)) break;
    if (s % every === 0 && n < 60) { _m4.makeTranslation(_ap.x, _ap.y, _ap.z); arcDots.setMatrixAt(n++, _m4); }
  }
  arcDots.count = n; arcDots.instanceMatrix.needsUpdate = true; arcDots.visible = true;
  arcDots.material.color.setHex(kind === 'part' ? 0xa8f0a0 : 0xffe2a0);
  const R = kind === 'part' ? 0.5 : kind === 'nuke' ? 8 : kind === 'cluster' ? 3.4 : kind === 'mirv' ? 4 : BOMBS[kind].R || 1.5;
  landRing.scale.setScalar(R / BOMB_R); landRing.material.color.setHex(kind === 'part' ? 0x7ae06a : kind === 'nuke' ? 0xff0000 : BOMBS[kind].ring);
  landRing.position.set(_ap.x, _ap.y < 0.6 ? 0.18 : _ap.y, _ap.z); landRing.visible = true;
}
function hideArc() { arcDots.visible = false; landRing.visible = false; }
// Throw a material: it lands as a normal item, and goes straight into storage if it lands inside a house.
function throwPart(c, P, V) {
  const k = c.heldKind; clearHeld(c); oneShot(c, 'Throw', 0.4); sfx('whoosh', P, { vol: 0.6 });
  const it = spawnItem('part', P.x, P.z, V.clone(), P.y, k);
  it.thrown = c;
}
function throwOrigin(c, out) {
  camRight(right);
  if (settings.view === 'fp') return out.copy(c.pos).setY(c.pos.y + EYE - 0.2).addScaledVector(fwd, 0.45).addScaledVector(right, 0.22);
  _flat.set(Math.sin(look.yaw), 0, Math.cos(look.yaw));
  return out.copy(c.pos).setY(c.pos.y + 1.5).addScaledVector(right, 0.3).addScaledVector(_flat, 0.35);
}
function throwVel(charge, out) {
  const p = Math.min(1.45, look.pitch + 0.2);   // a level look gives a gentle lob
  const cp = Math.cos(p);
  return out.set(Math.sin(look.yaw) * cp, Math.sin(p), Math.cos(look.yaw) * cp).multiplyScalar((THROW_V_MIN + (THROW_V_MAX - THROW_V_MIN) * charge) * (hasPerk(chars[0], 'strong') ? 1.1 : 1));   // Strong arm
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
  const sp = (c.ghost ? 5.2 : c.cart ? (c.held ? 5.2 : 6) : (c.held ? 5.5 : 7)) * (c.ghost || c.onGround ? 1 : 0.85);   // ghosts drift slower than the living; a cart slows you a bit
  c.pos.x += (mx * sp + c.vel.x) * dt; c.pos.z += (mz * sp + c.vel.z) * dt;
  c.vel.multiplyScalar(Math.max(0, 1 - 6 * dt));
  if (len > 0 && c.isBot) c.face = Math.atan2(mx, mz);
  collide(c);
  street.pushChar(c);   // parked or waiting cars are solid
  carts.pushChar(c);    // and so are shopping carts (a free one gets shoved along)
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
  if (c.body) c.body.position.y = 0.8 + Math.abs(Math.sin(c.bob)) * (len > 0 && c.onGround ? 0.12 : 0.03) + (c.ghost ? 0.4 + Math.sin(c.bob) * 0.1 : 0);
  if (c.landed > 7) oneShot(c, 'Land', 0.25);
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
  hintText = ''; progVal = 0;
  if (c.ghost && ghostControls(c, dt)) { hot = false; return; }
  const ghostHint = hintText;
  const sy = Math.sin(look.yaw), cy = Math.cos(look.yaw);
  const ix = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0), iz = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
  c.face = look.yaw;
  if (wantJump && c.onGround && !c.ghost && c.stun <= 0) c.vy = JUMP_V;
  move(c, sy * iz - cy * ix, cy * iz + sy * ix, dt);
  hintText = ghostHint; progVal = 0;
  _eye.copy(c.pos); _eye.y += EYE;
  // with your hands full you can still pocket a bomb off the ground
  const near = c.ghost ? null : !c.held ? coneItem(_eye, fwd) : c.held !== 'nuke' && pocketFree(c) >= 0 ? coneItem(_eye, fwd, it => it.type === 'bomb') : null;
  setLooked(near);
  const st = stealTarget(c, _eye, fwd);
  const dumpI = !c.ghost && !c.held && !near ? street.dumpNear(c) : -1;
  const cartL = !c.ghost && !c.cart && c.held !== 'nuke' ? carts.lookCart(c, _eye, fwd, REACH) : null;   // a cart you could grab
  const atNuke = c.held === 'code' && Math.hypot(c.pos.x - nukePos.x, c.pos.z - nukePos.z) < 3;
  const atBench = !c.ghost && !h.destroyed && inside(h, c.pos) && Math.hypot(c.pos.x - h.bench.x, c.pos.z - h.bench.z) < BENCH_REACH;
  const canTakeNow = () => !c.ghost && (!c.held || pocketFree(c) >= 0) && c.held !== 'nuke' && inside(h, c.pos) && h.bombs.length > 0;
  let tookItem = false;
  // advanced mode: what your tool would work on right now
  const toolHere = c.held === 'tool' && !h.destroyed ? (c.heldKind === 'repair' ? inside(h, c.pos, 0.3) : !!plateTarget(c, fwd)) : false;
  if (ePressed && !c.ghost) {
    if (c.held === 'tool' && (toolHere || !atBench)) {   // (useTool explains what's wrong if it can't work here)
      if (CL()) netSend({ t: 'a', a: 'use', d: [r2(fwd.x), r2(fwd.y), r2(fwd.z)] }); else useTool(c, fwd);
    } else if (near) {
      if (CL()) { netSend({ t: 'a', a: 'pick', id: near.id }); c.lockT = 0; }
      else { takeItem(c, near); setLooked(null); tookItem = true; }
    } else if (atBench) { if (c.cart) releaseCart(c); openBlueprint(); }
    else if (canTakeNow()) { if (CL()) netSend({ t: 'a', a: 'takeHome' }); else { stash(c, h.bombs.pop()); refreshPile(h); } }
    else if (c.cart) releaseCart(c);
    else if (cartL) grabCart(c, cartL);
  }
  if (bp.open) return;
  const canTake = canTakeNow();   // checked again: E may just have changed what you hold
  if (tookItem) setLooked(null);
  if (keys.KeyE && atNuke) {
    c.nukeT += dt; progVal = c.nukeT / NUKE_TIME; hintText = 'Entering launch code…';
    if (c.nukeT >= NUKE_TIME) { if (CL()) netSend({ t: 'a', a: 'arm' }); else armNuke(c); c.nukeT = 0; }
  } else if (keys.KeyE && dumpI >= 0 && !st) {   // digging through a dumpster
    c.dumpT = (c.dumpT || 0) + dt; progVal = c.dumpT / DUMP_TIME; hintText = 'Digging through the dumpster…';
    if (c.dumpT >= DUMP_TIME) { c.dumpT = 0; if (CL()) netSend({ t: 'a', a: 'dump', i: dumpI }); else street.search(dumpI, c); }
  } else if (keys.KeyE && st && !near) {
    c.stealT += dt; progVal = c.stealT / stealTime(c); hintText = 'Stealing…';
    if (c.stealT >= stealTime(c)) {
      if (CL()) netSend({ t: 'a', a: 'steal', v: st.kind === 'char' ? st.v.i : -1, h: st.kind === 'house' ? st.h.i : -1 }); else doSteal(c, st);
      c.stealT = 0;
    }
  } else { c.stealT = 0; c.nukeT = 0; c.dumpT = 0; }
  if (!hintText) {
    if (atNuke) hintText = 'Hold E to enter the launch code';
    else if (near) hintText = near.type === 'parcel' ? 'E  rip open the parcel' : near.type === 'bomb' && pocketFree(c) >= 0 ? `E  pocket the ${itemName(near.type, near.kind)}` : `E  pick up ${itemName(near.type, near.kind)}`;
    else if (atBench) hintText = 'E  open the blueprint';
    else if (canTake) hintText = `E  take the ${BOMBS[h.bombs[h.bombs.length - 1]].name}`;
    else if (dumpI >= 0 && !st) hintText = 'Hold E  dig through the dumpster';
    else if (st) hintText = st.kind === 'char' ? `Hold E  steal from ${st.v.name}` : 'Hold E  steal from storage';
    else if (c.cart && (!c.held || c.held === 'part')) hintText = `🛒 ${c.cart.parts.length}/${carts.CART_CAP} · roll over junk · push it home to unload · ` +
      (c.held === 'part' ? (c.cart.parts.length < carts.CART_CAP ? 'Q  put your part in' : 'the cart is full') : 'Q or E  let go');
    else if (cartL) hintText = `E  push the cart${cartL.parts.length ? ` (${cartL.parts.length} part${cartL.parts.length > 1 ? 's' : ''} in it)` : ''}`;
    else if (c.held === 'bomb') hintText = c.charge >= 0 ? 'Release to throw' : `${BOMBS[c.heldKind].name}: ${ROCKETS.has(c.heldKind) ? 'click to fire where you look' : 'hold click to charge, release to throw'}`;
    else if (c.held === 'part') hintText = c.charge >= 0 ? 'Release to throw' : `${PARTS[c.heldKind].name}: carry it home, or throw it in (hold click)`;
    else if (c.held === 'nuke') hintText = c.charge >= 0 ? 'Release: wherever it lands, you win' : '☢ Armed nuke: you can\'t put it down. Hold click to throw it!';
    else if (c.held === 'tool' && c.heldKind === 'repair') hintText = toolHere ? 'E  repair the broken bricks around you' : 'Repair Kit: take it into your house, then press E';
    else if (c.held === 'tool') hintText = toolHere ? 'E  plate this wall with steel' : 'Steel Plate: look at a wall of your house up close, then press E';
  }
  const emptyClick = wantPress && !c.held && !c.ghost;   // clicking with nothing in your hands sets off remote bombs
  // throwing: hold to charge, release to throw (a quick click is a short toss).
  // Bombs and materials both throw; materials go a bit less far, and rockets fly straight where you look.
  if (!c.ghost && (c.held === 'bomb' || c.held === 'part' || c.held === 'nuke')) {
    if (wantPress && c.charge < 0) c.charge = 0;
    if (c.charge >= 0) {
      if (mouseL) c.charge = Math.min(1, c.charge + dt / CHARGE_TIME);
      const rocket = c.held === 'bomb' && ROCKETS.has(c.heldKind);
      throwOrigin(c, _o);
      if (rocket) _tv.copy(fwd).multiplyScalar(ROCKET_V); else throwVel(c.charge, _tv);
      if (c.held === 'part') _tv.multiplyScalar(0.8);
      if (c.held === 'nuke') _tv.multiplyScalar(0.75);   // heavy
      if (!mouseL) {
        if (CL()) {   // online: the host throws it for you; it leaves your hands right away
          netSend({ t: 'a', a: 'throw', P: [r2(_o.x), r2(_o.y), r2(_o.z)], V: [r2(_tv.x), r2(_tv.y), r2(_tv.z)] });
          clearHeld(c); c.lockT = 0.5; oneShot(c, 'Throw', 0.4); sfx('whoosh', _o);
        } else if (c.held === 'bomb') launchBomb(c, _o, _tv, c.heldKind);
        else if (c.held === 'nuke') launchBomb(c, _o, _tv, 'nuke');
        else throwPart(c, _o, _tv);
        c.charge = -1; vm.throwT = 0.35; hideArc();
      } else drawArc(_o, _tv, c, c.held === 'bomb' ? c.heldKind : c.held, rocket);
    } else hideArc();
  } else { c.charge = -1; hideArc(); }
  if (wantDetonate || emptyClick) { if (CL()) { if (flying.some(b => b.kind === 'remote' && b.owner === c)) netSend({ t: 'a', a: 'det' }); } else if (detonateRemotes(c)) toast('Boom.'); }
  if (!hintText && flying.some(b => b.kind === 'remote' && b.owner === c && b.state === 'stuck')) hintText = 'G  set off your remote bombs';
  if (wantDrop && c.cart && (!c.held || c.held === 'part')) {   // Q at a cart: the part goes in the basket, or you let go
    if (!c.held) releaseCart(c);
    else if (c.cart.parts.length >= carts.CART_CAP) toast('The cart is full. Push it home.');
    else if (CL()) { netSend({ t: 'a', a: 'cartput' }); c.cart.parts.push(c.heldKind); clearHeld(c); c.lockT = 0.5; }
    else carts.putIn(c);
  } else if (wantDrop) { if (c.held === 'nuke') toast('You can\'t put it down. Throw it!'); else { if (CL()) { if (c.held) { netSend({ t: 'a', a: 'drop' }); clearHeld(c); c.lockT = 0.5; } } else dropHeld(c, false); c.charge = -1; } }
  if (wantPunch) punch(c, coneChar(c, _eye, fwd, o => !o.ghost && !isMate(c, o), 2.2));
  if (!c.ghost && (slotWant >= 0 || wheelWant)) pocketInput(c, slotWant, wheelWant);
  hot = !!(near || st || atNuke || atBench || toolHere || dumpI >= 0 || cartL);
  if (lookedItem) lookedItem.m.scale.setScalar(1.2 + Math.sin(clock * 8) * 0.08);
}

// ---------- Music: put gameplay.mp3 and overtime.mp3 in the music folder (the game runs fine without them) ----------
const music = {};
let musicCur = null, musicFade = 0;
function initMusic() {
  if (typeof Audio === 'undefined') return;
  for (const [k, f] of [['game', 'music/gameplay.mp3'], ['over', 'music/overtime.mp3']]) {
    const a = new Audio(); a.loop = k === 'game'; a.preload = 'auto';   // the overtime track plays once (58 s)
    a.addEventListener('error', () => { if (music[k] === a) music[k] = null; });
    a.src = f; music[k] = a;
  }
}
function playMusic(k) {
  const a = music[k] || null;
  if (musicCur === a) return;
  if (musicCur) musicCur.pause();
  musicCur = a; musicFade = 0;
  if (a) { try { a.currentTime = 0; a.volume = 0; const p = a.play(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* not playable */ } }
}
function stopMusic() { if (musicCur) musicCur.pause(); musicCur = null; }
function updateMusic(dt) { if (musicCur) { musicFade = Math.min(1, musicFade + dt / 1.5); musicCur.volume = settings.musicVol * musicFade; } }
initMusic();

// ---------- Overtime: the last minute, bombs float down from the sky on parachutes ----------
const OVERTIME = 60;
let overtime = false, dropT = 0;
function startOvertime() {
  overtime = true; dropT = 1.0;
  playMusic('over'); sfx('siren');
  const b = $('overtime'); b.classList.add('show'); setTimeout(() => b.classList.remove('show'), 2600);
  $('timer').classList.add('ot');
  toast('OVERTIME! Bombs are falling from the sky. Grab them!');
}
const chuteGeo = new THREE.SphereGeometry(0.9, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
const lineGeo = new THREE.CylinderGeometry(0.01, 0.01, 1.7, 4);
const chuteMats = [0xd8432f, 0xf2c230, 0xeeeeee].map(c => new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide }));
const markGeo = new THREE.RingGeometry(0.55, 0.8, 24);
const TIER_MARK = { common: 0xff5533, rare: 0xffc23a, legendary: 0xd86aff };
function dropSkyBomb() {
  let x, z;
  const standing = houses.filter(h => h.owner && !h.destroyed);
  if (Math.random() < 0.45 && standing.length) {   // often in front of someone's house, so everyone gets a chance
    const h = standing[Math.floor(Math.random() * standing.length)], a = 1 + Math.random() * 3, s = (Math.random() - 0.5) * 8;
    x = h.gate.x + h.f.x * a + h.s.x * s; z = h.gate.z + h.f.z * a + h.s.z * s;
  } else [x, z] = randStreet();
  const kind = skyBomb();
  const it = spawnItem('bomb', x, z, new THREE.Vector3(0, -4, 0), 30, kind);
  const ch = new THREE.Group();
  const canopy = new THREE.Mesh(chuteGeo, chuteMats[Math.floor(Math.random() * 3)]); canopy.position.y = 1.7; ch.add(canopy);
  for (const a of [0.8, 2.4, 3.9, 5.5]) { const s = new THREE.Mesh(lineGeo, MAT.white); s.position.set(Math.cos(a) * 0.42, 0.9, Math.sin(a) * 0.42); s.rotation.set(Math.sin(a) * 0.45, 0, -Math.cos(a) * 0.45); ch.add(s); }
  it.m.add(ch); it.chute = ch;
  const mark = new THREE.Mesh(markGeo, new THREE.MeshBasicMaterial({ color: TIER_MARK[BOMBS[kind].tier], transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
  mark.rotation.x = -Math.PI / 2; mark.position.set(x, surfaceBelow(x, 20, z) + 0.06, z); scene.add(mark); it.mark = mark;
}
function updateOvertime(dt) {
  if (!overtime && timeLeft <= OVERTIME) startOvertime();
  if (!overtime) return;
  if ((dropT -= dt) <= 0) { dropT = 1.6 + Math.random(); dropSkyBomb(); }
}

// ---------- Smoke clouds block sight ----------
let smokeZ = [], fogMix = 0;
const FOG_SMOKE = new THREE.Color(0x8f8f8c), FOG_BASE = new THREE.Color(0xa9c8e0);
function inSmoke(p, pad = 0) {
  for (const s of smokeZ) if (Math.hypot(p.x - s.p.x, p.z - s.p.z) < s.r + pad && p.y < s.p.y + 4.5) return true;
  return false;
}
function updateSmokeSight(dt) {
  smokeZ = [];
  for (const b of flying) if (b.state === 'smoke') {
    const r = Math.min(5.5, 1.2 + b.t * 2.2) * (b.t > 9 ? Math.max(0, 1 - (b.t - 9) / 2) : 1);
    if (r > 0.5) smokeZ.push({ p: b.m.position, r });
  }
  // inside a cloud the world fades to grey a few metres away
  const camIn = inSmoke(camera.position, -0.6);
  fogMix += ((camIn ? 1 : 0) - fogMix) * Math.min(1, dt * 4);
  const vd = settings.gfx.viewDist;
  scene.fog.near = THREE.MathUtils.lerp(vd * 0.42, 0.3, fogMix); scene.fog.far = THREE.MathUtils.lerp(vd, 6, fogMix);
  scene.fog.color.copy(FOG_BASE).lerp(FOG_SMOKE, fogMix); scene.background.copy(scene.fog.color);
  // people inside a cloud can't be seen from outside it
  for (const c of chars) {
    if (c === chars[0]) continue;
    c.g.visible = !(inSmoke(c.pos) && (!camIn || c.pos.distanceTo(camera.position) > 3));
  }
}

// ---------- The nuke: enter the code, then it's in your hands until you throw it ----------
let nukeArmed = false;
function armNuke(c) {
  if (nukeArmed) return;
  nukeArmed = true;
  if (MAPD.nukeObj) scene.remove(MAPD.nukeObj);
  if (MAPD.nukeCol) MAPD.nukeCol.h = 0;
  clearHeld(c); give(c, 'nuke', 'nuke');
  shake = Math.min(2, shake + 0.6); sfx('siren');
  if (c === chars[0]) toast('☢ The nuke is armed and in your hands. You can\'t put it down. THROW IT!'); else say(`☢ ${c.name} armed the nuke!`);
}
function nukeBlast(p, owner) {
  if (over) return;
  over = true;   // decided: the thrower wins
  say(`☢ ${owner.name} THREW THE NUKE!`);
  if (H()) netFx.push(['nk', r2(p.x), r2(p.y), r2(p.z)]);
  explode(p, owner, 8);
  // the shockwave: wind blows everyone and everything away
  for (const c of chars) {
    const d = c.pos.distanceTo(p); if (d > 60) continue;
    const f = 1 - d / 60;
    c.vel.add(c.pos.clone().sub(p).setY(0).normalize().multiplyScalar(34 * f)); c.vy = Math.max(c.vy, 7 * f); c.stun = Math.max(c.stun, 1.5 * f);
    if (f > 0.2) startRag(c, c.pos.x - p.x, c.pos.z - p.z, 1.5 * f + 0.4);
  }
  for (const it of items) { const d = it.pos.distanceTo(p); if (d < 50) { it.vel.add(it.pos.clone().sub(p).setY(0).normalize().multiplyScalar(30 * (1 - d / 50))); it.vel.y = 8; } }
  nukeFx(p);
  // then every other house goes up
  houses.forEach((h, k) => { if (h !== owner.house && !friendlyHouse(owner, h) && !h.destroyed) later(0.5 + k * 0.3, () => { explode(new THREE.Vector3(h.cx, 2, h.cz), owner, 7); checkHouse(h); }); });
  setTimeout(() => endMatch(owner), 3500);
}
function nukeFx(p) {
  flashA = 1; shake = 3.5;
  sfx('nuke', p); sfx('ring');
  // a racing dust ring, a column and a mushroom cap
  for (let n = 0; n < 36; n++) { const a = n / 36 * Math.PI * 2; spawnDust(p.x + Math.cos(a) * 3, 0.6, p.z + Math.sin(a) * 3, 2, 6, smokeCol.set(0xc8b89a), 4, Math.cos(a) * 22, 0.4, Math.sin(a) * 22, 0.7); }
  for (let n = 0; n < 30; n++) spawnDust(p.x + (Math.random() - 0.5) * 2, p.y + n * 0.45, p.z + (Math.random() - 0.5) * 2, 2, 5, smokeCol.set(n < 6 ? 0xffa040 : 0x4a4038), 6, (Math.random() - 0.5), 6 + Math.random() * 4, (Math.random() - 0.5), 0.85);
  for (let n = 0; n < 24; n++) later(0.6 + Math.random() * 0.6, () => spawnDust(p.x + (Math.random() - 0.5) * 10, p.y + 14 + Math.random() * 3, p.z + (Math.random() - 0.5) * 10, 4, 9, smokeCol.set(0x5a4a40), 7, (Math.random() - 0.5) * 3, 0.6, (Math.random() - 0.5) * 3, 0.8));
}

// ---------- Advanced mode: Repair Kits and Steel Plates ----------
const repairs = [];
const _tv2 = new THREE.Vector3(), _eye2 = new THREE.Vector3();
// nobody and nothing is standing where a brick would go back
function cellFree(b) {
  const x0 = b.i * CS, x1 = x0 + CS, y0 = b.j * CS, y1 = y0 + CS, z0 = b.k * CS, z1 = z0 + CS;
  for (const c of chars) if (!c.ghost && c.pos.y < y1 && c.pos.y + HEIGHT > y0 && circleHitsBox(c.pos, RAD + 0.05, x0, x1, z0, z1)) return false;
  for (const it of items) if (it.pos.x > x0 - 0.2 && it.pos.x < x1 + 0.2 && it.pos.z > z0 - 0.2 && it.pos.z < z1 + 0.2 && it.pos.y > y0 - 0.3 && it.pos.y < y1 + 0.3) return false;
  return true;
}
// a brick can only go back where something holds it: the ground, a brick below or a brick beside it
function wouldStand(b) {
  if (b.j === 0) return true;
  for (const [di, dj, dk] of [[0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]]) { const n = grid.get(ck(b.i + di, b.j + dj, b.k + dk)); if (n && n.alive && n.bld === b.bld) return true; }
  return false;
}
// Repair Kit: rebuilds up to 90 broken bricks of your house around you, bottom ones first, 60 a second
function startRepair(h, pos) {
  const cx = pos.x, cy = pos.y + 1, cz = pos.z;
  const dist = b => Math.hypot((b.i + 0.5) * CS - cx, (b.j + 0.5) * CS - cy, (b.k + 0.5) * CS - cz);
  const list = h.blocks.filter(b => !b.alive && dist(b) < 4.5).sort((a, b) => a.j - b.j || dist(a) - dist(b)).slice(0, 90);
  if (!list.length) return 0;
  repairs.push({ h, list, i: 0, t: 0 });
  return list.length;
}
function updateRepairs(dt) {
  for (let k = repairs.length - 1; k >= 0; k--) {
    const r = repairs[k];
    if (r.h.destroyed) { repairs.splice(k, 1); continue; }
    r.t += dt * 60;
    while (r.t >= 1 && r.i < r.list.length) {
      r.t -= 1;
      const b = r.list[r.i++];
      if (b.alive || !cellFree(b) || !wouldStand(b)) continue;
      restoreBrick(b);
      if (Math.random() < 0.3) { brickCenter(b, _bc); spawnDust(_bc.x, _bc.y, _bc.z, 0.3, 0.9, smokeCol.set(0xd8cfbf), 0.7, 0, 0.4, 0, 0.5); }
    }
    if (r.i >= r.list.length) repairs.splice(k, 1);
  }
}
// the first brick you look at (within 3 m), if it is a wall brick of your own house
function plateTarget(c, dir) {
  const d = dir || camForward(_tv2);
  _eye2.copy(c.pos); _eye2.y += EYE;
  for (let s = 0.3; s <= 3; s += 0.1) {
    const b = grid.get(ck(cell(_eye2.x + d.x * s), cell(_eye2.y + d.y * s), cell(_eye2.z + d.z * s)));
    if (b && b.alive) return b.bld === c.house && b.y <= 2 ? b : null;
  }
  return null;
}
// Steel Plate: a 3 m wide section of that wall, ground to roof, both brick layers, holes filled with steel too
function plateWall(h, b0, dir) {
  const { u, v } = h.uvOf(b0.x, b0.z);
  const onFB = Math.abs(Math.abs(v) - h.hd) < 0.01, onSide = Math.abs(Math.abs(u) - h.hs) < 0.01;
  if (!onFB && !onSide) return 0;
  const alongU = onFB && onSide ? Math.abs(dir.x * h.f.x + dir.z * h.f.z) > Math.abs(dir.x * h.s.x + dir.z * h.s.z) : onFB;
  let n = 0;
  for (const b of h.blocks) {
    if (b.y > 2 || b.steel >= 0) continue;
    const q = h.uvOf(b.x, b.z);
    const same = alongU ? Math.abs(q.v - v) < 0.01 && Math.abs(q.u - u) <= 1.01 : Math.abs(q.u - u) < 0.01 && Math.abs(q.v - v) <= 1.01;
    if (!same || (!b.alive && !cellFree(b))) continue;
    if (plateBrick(b)) n++;
  }
  return n;
}
// using whatever tool you hold; dir = where you look (bots pass their own)
function useTool(c, dir) {
  const h = c.house, k = c.heldKind, me = c === chars[0] || !!c.remote;   // (an online friend's messages go back to them)
  if (h.destroyed || c.ghost) return false;
  if (k === 'repair') {
    if (!inside(h, c.pos, 0.3)) { if (me) toast('Take the Repair Kit into your house first.'); return false; }
    const n = startRepair(h, c.pos);
    if (!n) { if (me) toast('Nothing is broken around here.'); return false; }
    clearHeld(c); oneShot(c, 'Interact', 0.9);
    if (me) toast(`Repairing ${n} bricks…`);
    return true;
  }
  if (k === 'steel') {
    const d = dir || camForward(_tv2);
    const t = plateTarget(c, d);
    if (!t) { if (me) toast('Look at a wall of your house, close up.'); return false; }
    const n = plateWall(h, t, d);
    if (!n) { if (me) toast('That bit of wall is already steel.'); return false; }
    clearHeld(c); oneShot(c, 'Interact', 0.9); h.plates++;
    brickCenter(t, _bc); for (let q = 0; q < 6; q++) spawnDust(_bc.x, _bc.y, _bc.z, 0.3, 1, smokeCol.set(0xffd27a), 0.4, (Math.random() - 0.5) * 3, 1, (Math.random() - 0.5) * 3, 0.9);
    if (me) toast(`Wall plated with steel (${n} bricks). It takes two blasts now.`);
    return true;
  }
  return false;
}
// Bots in advanced mode: repair when damaged, plate the wall that faces their nearest enemy
function botToolTask(c) {
  const h = c.house, ai = c.ai;
  if ((ai.toolCool || 0) > clock) return null;
  const kind = h.tools.includes('repair') && h.alive / h.total < 0.9 ? 'repair' : h.tools.includes('steel') ? 'steel' : null;
  if (!kind) return null;
  if (ai.toolKind !== kind || !ai.toolSpot) {
    ai.toolKind = kind;
    if (kind === 'repair') {   // stand in the middle of the damage (inside)
      let sx = 0, sz = 0, n = 0;
      for (const b of h.blocks) if (!b.alive && b.y <= 3) { sx += b.x; sz += b.z; n++; }
      const q = n ? h.uvOf(sx / n, sz / n) : { u: 0, v: 0 };
      const p = h.L(clamp(q.u, -(h.hs - 1.2), h.hs - 1.2), clamp(q.v, -(h.hd - 1.4), h.hd - 1.2));
      ai.toolSpot = new THREE.Vector3(p.x, 0, p.z); ai.toolDir = null;
    } else {   // the wall that faces the nearest enemy house
      const e = houses.filter(o => o !== h && !o.destroyed && !friendlyHouse(c, o)).sort((a, b) => Math.hypot(a.cx - h.cx, a.cz - h.cz) - Math.hypot(b.cx - h.cx, b.cz - h.cz))[0];
      const dx = e ? e.cx - h.cx : h.f.x, dz = e ? e.cz - h.cz : h.f.z;
      const df = dx * h.f.x + dz * h.f.z, dsd = dx * h.s.x + dz * h.s.z;
      let p, d;
      if (Math.abs(df) >= Math.abs(dsd)) { const sg = Math.sign(df) || 1; p = h.L(sg > 0 ? 0 : 2.5, sg * (h.hd - 1.0)); d = { x: h.f.x * sg, y: 0, z: h.f.z * sg }; }
      else { const sg = Math.sign(dsd) || 1; p = h.L(sg * (h.hs - 1.0), 0); d = { x: h.s.x * sg, y: 0, z: h.s.z * sg }; }
      ai.toolSpot = new THREE.Vector3(p.x, 0, p.z); ai.toolDir = new THREE.Vector3(d.x, -0.35, d.z).normalize();
    }
  }
  if (inside(h, c.pos) && Math.hypot(c.pos.x - ai.toolSpot.x, c.pos.z - ai.toolSpot.z) < 1.0) {
    const i = h.tools.indexOf(kind); h.tools.splice(i, 1);
    give(c, 'tool', kind);
    if (!useTool(c, ai.toolDir)) { clearHeld(c); h.tools.push(kind); ai.toolCool = clock + 20; }
    refreshPile(h);
    ai.toolSpot = null; ai.toolKind = null;
    return null;
  }
  return ai.toolSpot;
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
// Which enemy house to bomb: the leader's, a weak one, one full of bombs, and not too far away.
function pickTarget(c) {
  let best = null, bs = -Infinity, lead = -Infinity;
  for (const o of chars) if (o !== c && !isMate(c, o)) lead = Math.max(lead, o.score);
  for (const h of houses) {
    if (h === c.house || h.destroyed || friendlyHouse(c, h)) continue;
    const d = Math.hypot(h.cx - c.pos.x, h.cz - c.pos.z);
    let s = -d * 0.06 + (1 - h.alive / h.total) * 3 + Math.min(3, h.bombs.length) * 0.6 + Math.random() * 1.2;
    if (h.owner) { if (h.owner.score >= lead && lead > c.score - 4) s += 1.6; if (!h.owner.isBot) s += 0.4; }   // keep the leader (and real players) in check
    else s -= 2;   // an empty house is worth less
    if (s > bs) { bs = s; best = h; }
  }
  return best;
}
// A bomb about to land next to it, or a stuck or ticking one close by: which way to run (or null).
function threatAway(c) {
  for (const b of flying) {
    const p = b.m.position;
    let x = p.x, z = p.z, r;
    if (b.state === 'fly') {
      if (b.owner === c) continue;
      const vy = b.v.y, t = (vy + Math.sqrt(vy * vy + 2 * G * Math.max(0, p.y))) / G;
      if (t > 1.5) continue;   // not landing yet
      x += b.v.x * t; z += b.v.z * t;
      r = (BOMBS[b.kind] && BOMBS[b.kind].R ? BOMBS[b.kind].R : b.kind === 'nuke' ? 9 : 2.5) + 1.6;
    } else if (b.state === 'stuck' || b.state === 'roll') r = 4.6;
    else if (b.state === 'timer') r = 6.8;
    else continue;
    const dx = c.pos.x - x, dz = c.pos.z - z, d = Math.hypot(dx, dz);
    if (d < r) return d > 0.1 ? { x: dx / d, z: dz / d } : { x: 1, z: 0 };
  }
  return null;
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
    const t = nearestChar(c, o => o.held && !o.ghost && !isMate(c, o), 50);
    let gx = 0, gz = 0;
    if (t) { gx = t.pos.x - c.pos.x; gz = t.pos.z - c.pos.z; if (c.pos.distanceTo(t.pos) < 1.6) punch(c, t); }
    else { const w = wander(); gx = w.x - c.pos.x; gz = w.z - c.pos.z; }
    if (Math.hypot(gx, gz) < 0.3) gx = gz = 0;
    move(c, gx, gz, dt);   // ghosts float straight through everything
    return;
  }
  // get out of the way first
  ai.dodgeT = (ai.dodgeT || 0) - dt;
  if (ai.dodgeT <= 0) { const a = threatAway(c); if (a) { ai.dodge = a; ai.dodgeT = 0.55; } }
  if (ai.dodgeT > 0) { c.nukeT = 0; move(c, ai.dodge.x, ai.dodge.z, dt); return; }
  if (!c.held) { const i = c.pocket.findIndex(Boolean); if (i >= 0) slotKey(c, i); }   // a pocketed bomb comes out to be thrown
  const h = c.house;
  const intruder = !c.held && !h.destroyed ? chars.find(o => o !== c && !o.ghost && !isMate(c, o) && inside(h, o.pos, 0.3)) : null;
  if (c.cart && (intruder || (c.held && c.held !== 'part'))) carts.release(c);   // a bomb to throw or a thief to chase: let go of the cart
  if (c.held === 'bomb' || c.held === 'nuke') {
    const kind = c.held === 'nuke' ? 'nuke' : c.heldKind;
    // flashbangs and stink bombs go at people, not walls
    const foe = kind === 'flash' || kind === 'stink' ? nearestChar(c, o => !o.ghost && !isMate(c, o) && !inSmoke(o.pos), 18) : null;
    if (foe) {
      dest = foe.pos;
      if (ai.throwCD <= 0 && c.pos.distanceTo(foe.pos) < 13) {
        const P = c.pos.clone().setY(c.pos.y + 1.8), T = foe.pos.clone().setY(foe.pos.y + 0.4);
        c.face = Math.atan2(T.x - c.pos.x, T.z - c.pos.z);
        launchBomb(c, P, lobVel(P, T), kind); ai.throwCD = 1;
      }
    } else {
      if (!ai.target || ai.target.destroyed || friendlyHouse(c, ai.target)) { ai.target = pickTarget(c); ai.apT = 0; }
      if (!ai.target) dest = kind === 'nuke' ? nukePos : wander();
      else {
        ai.apT -= dt;
        if (ai.apT <= 0 || !ai.ap) { ai.ap = wallPointToward(ai.target, c.pos); ai.apT = 1; }
        const ap = ai.ap, d = Math.hypot(ap.x - c.pos.x, ap.z - c.pos.z);
        const rocket = ROCKETS.has(kind), R = kind === 'nuke' ? 0 : (BOMBS[kind] && BOMBS[kind].R) || 0;
        const minD = rocket ? 0 : Math.min(8, R + 1.2);   // big blasts are thrown from further away
        if (inside(h, c.pos, 1.1) || d > (kind === 'nuke' ? 18 : 15)) dest = ai.target.gate;
        else if (d < minD) { if (!ai.back || ai.backT < clock) { ai.back = new THREE.Vector3(c.pos.x + (c.pos.x - ap.x) / Math.max(0.3, d) * 4, 0, c.pos.z + (c.pos.z - ap.z) / Math.max(0.3, d) * 4); ai.backT = clock + 1; } dest = ai.back; }
        else if (ai.throwCD <= 0) {
          const P = c.pos.clone().setY(c.pos.y + 1.8);
          const V = rocket ? ap.clone().sub(P).setLength(ROCKET_V) : lobVel(P, ap);
          if (d < 5 || rocket || lobHits(P, V, c, ai.target, ap)) {
            c.face = Math.atan2(ap.x - c.pos.x, ap.z - c.pos.z);
            launchBomb(c, P, V, kind); ai.target = null; ai.throwCD = 1;
          } else { dest = ai.target.gate; ai.throwCD = 0.3; }
        } else dest = ai.target.gate;
      }
    }
  } else if (c.held === 'part') {
    dest = h.center;
  } else if (c.held) {
    dropHeld(c, false);
  } else if (intruder && Math.hypot(intruder.pos.x - c.pos.x, intruder.pos.z - c.pos.z) < 24) {   // someone is robbing its house
    dest = intruder.pos;
    if (c.pos.distanceTo(intruder.pos) < 1.8) { c.face = Math.atan2(intruder.pos.x - c.pos.x, intruder.pos.z - c.pos.z); punch(c, intruder); }
  } else if (advanced() && !h.destroyed && (dest = botToolTask(c))) {
    // walking to the spot for a repair or a steel plate (botToolTask uses the tool once there)
  } else if (h.bombs.length > 0) {
    if (inside(h, c.pos)) { stash(c, h.bombs.pop()); refreshPile(h); }
    else dest = h.center;
  } else if (c.cart && (dest = carts.botDrive(c, dt))) {
    // pushing a cart: over the loose junk, then home to unload
  } else if (!c.cart && (dest = carts.botWant(c))) {
    // walking to a free cart with junk around it
  } else {
    const v = nearestChar(c, o => o.held && o.held !== 'nuke' && !o.ghost && !isMate(c, o) && !inSmoke(o.pos), 1.8);   // can't punch what it can't see
    if (v && Math.random() < 0.04) punch(c, v);
    // the best thing to go for: a loose bomb, a parcel, the launch code, else the nearest part
    let best = null, bs = Infinity;
    for (const it of items) {
      if (it.chute || !itemReachable(c, it)) continue;
      const d = Math.hypot(it.pos.x - c.pos.x, it.pos.z - c.pos.z);
      let s;
      if (it.type === 'part') s = d;
      else if (it.type === 'bomb') { if (d > 30) continue; s = d - 14; }
      else if (it.type === 'parcel') { if (d > 40) continue; s = d - 16; }
      else continue;   // bots leave the launch code (and the nuke) to the players
      if (s < bs) { bs = s; best = it; }
    }
    const npc = street.nearestNpcWithPart(c, 12);
    const npcD = npc ? Math.hypot(npc.pos.x - c.pos.x, npc.pos.z - c.pos.z) : Infinity;
    let dump = null;
    if (!best || bs > 14) for (const d of street.dumps) {
      if (d.stock <= 0 || (ai.skip.get(d) || 0) > clock) continue;
      const dd = Math.hypot(d.x - c.pos.x, d.z - c.pos.z);
      if (dd < 18 && (!dump || dd < Math.hypot(dump.x - c.pos.x, dump.z - c.pos.z))) dump = d;
    }
    if (npc && npcD - 3 < bs) {   // punch the junk out of a neighbour's hands
      dest = npc.pos;
      if (npcD < 1.5) { c.face = Math.atan2(npc.pos.x - c.pos.x, npc.pos.z - c.pos.z); punch(c, null); }
    } else if (dump) {   // dig through a dumpster
      if (ai.dump !== dump) { ai.dump = dump; ai.dumpT = 0; ai.digT = 0; ai.dumpPos = new THREE.Vector3(dump.x, 0, dump.z); }
      ai.dumpT += dt;
      if (ai.dumpT > 12) { ai.skip.set(dump, clock + 30); ai.dump = null; }
      if (Math.hypot(c.pos.x - dump.x, c.pos.z - dump.z) < 1.7) { ai.digT += dt; if (ai.digT >= DUMP_TIME) { ai.digT = 0; ai.dump = null; street.search(street.dumps.indexOf(dump), c); } }
      else dest = ai.dumpPos;
    } else {
      const it = best;
      if (it !== ai.item) { ai.item = it; ai.itemT = 0; }
      ai.itemT += dt;
      if (it && ai.itemT > 14) { ai.skip.set(it, clock + 25); ai.item = null; }   // can't get to it: forget it for a while
      if (it) {
        if (Math.hypot(c.pos.x - it.pos.x, c.pos.z - it.pos.z) < 1.2 && it.pos.y - c.pos.y < 1) { takeItem(c, it); ai.item = null; }
        else dest = it.pos;
      } else dest = wander();
    }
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
    if (o && !h.destroyed && (o.isBot || o.remote)) {   // online friends' builds run here too (their blueprint sends the order)
      if (h.craftT < 0 && o.isBot) {
        // advanced mode: a Repair Kit when the house is hurt, now and then a Steel Plate (2 per match at most)
        let tool = null;
        if (advanced()) {
          const health = h.alive / h.total;
          if (health < 0.82 && !h.tools.includes('repair') && canBuild(h.parts, TOOLS.repair.needs)) tool = 'repair';
          else if (h.plates < 2 && !h.tools.includes('steel') && health > 0.5 && canBuild(h.parts, TOOLS.steel.needs) && Math.random() < dt * 0.3) tool = 'steel';
        }
        if (tool) { for (const [k, n] of Object.entries(TOOLS[tool].needs)) h.parts[k] -= n; h.craftTool = tool; h.craftT = 0; refreshPile(h); }
        else {
          const m = chooseMix(h.parts);
          if (m) { for (const k of PART_KEYS) h.parts[k] = (h.parts[k] || 0) - m[k]; h.craftKind = m.kind; h.craftTool = null; h.craftT = 0; refreshPile(h); }
        }
      } else if (h.craftT >= 0) {
        h.craftT += dt;
        if (h.craftT >= craftTime(o)) { if (h.craftTool) h.tools.push(h.craftTool); else h.bombs.push(h.craftKind); h.craftTool = null; h.craftT = -1; refreshPile(h); }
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
function deliverThrown(it) {
  // a thrown material that comes to rest on a standing house (inside, or on its roof) goes into that house's storage
  const h = houses.find(x => x.owner && !x.destroyed && inside(x, it.pos, 1.15));
  const who = it.thrown; it.thrown = null;
  if (!h) return false;
  h.parts[it.kind]++; refreshPile(h); removeItem(it);
  if (who === chars[0]) toast(h === who.house ? `${PARTS[it.kind].name} landed home.` : `You threw a ${PARTS[it.kind].name} into ${NAMES[h.i]}'s house!`);
  return true;
}
function updateItems(dt) {
  for (let n = items.length - 1; n >= 0; n--) {
    const it = items[n];
    if (it.thrown && it.vel.y === 0 && Math.hypot(it.vel.x, it.vel.z) < 0.6) { if (deliverThrown(it)) continue; }
    const off = it.off, ox = it.pos.x, oz = it.pos.z;
    it.vel.y -= G * dt;
    if (it.chute) {   // floating down under a parachute
      it.vel.y = Math.max(it.vel.y, -4.5); it.vel.x *= 0.98; it.vel.z *= 0.98;
      it.chute.rotation.z = Math.sin(clock * 2 + it.pos.x) * 0.12;
      if (it.mark) it.mark.material.opacity = 0.5 + Math.sin(clock * 8) * 0.3;
    }
    it.pos.addScaledVector(it.vel, dt);
    it.pos.x = clamp(it.pos.x, -MAPX + 0.6, MAPX - 0.6); it.pos.z = clamp(it.pos.z, -MAPZ + 0.6, MAPZ - 0.6);
    const bot = it.pos.y - off;
    // a thrown material that hits a standing house goes into that house's storage
    if (it.thrown) {
      const hb = grid.get(ck(cell(it.pos.x), cell(bot + 0.2), cell(it.pos.z)));
      if (hb && hb.alive && hb.bld.kind === 'house' && hb.bld.owner && !hb.bld.destroyed && !(hb.isDoor && hb.bld === it.thrown.house)) {
        it.pos.set(hb.bld.cx, 1, hb.bld.cz);
        if (deliverThrown(it)) continue;
      }
    }
    if (solidW(it.pos.x, bot + 0.2, it.pos.z, it.thrown || null) || colliderTop(it.pos.x, it.pos.z, 0.15) > bot + 0.25) {   // your own throws pass your door
      it.pos.x = ox; it.pos.z = oz; it.vel.x *= -0.3; it.vel.z *= -0.3;
    }
    const fl = surfaceBelow(it.pos.x, it.pos.y - off + 0.2, it.pos.z) + off;
    if (it.pos.y < fl) {
      it.pos.y = fl; it.vel.y = Math.abs(it.vel.y) > 3 && !it.chute ? -it.vel.y * 0.3 : 0; it.vel.x *= 0.85; it.vel.z *= 0.85;
      if (it.chute) { it.m.remove(it.chute); it.chute = null; if (it.mark) { scene.remove(it.mark); it.mark = null; } }   // landed: chute off
    }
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
// fparms.glb (made in Blender): swaps the box arm for a real one; its clips only shape the hand
let fpModel = null;
const fpMats = {};
function fitFPArm(g) {
  const root = skel.clone(fpModel.scene);
  root.traverse(o => {
    if (!o.isMesh) return;
    o.frustumCulled = false;
    const n = o.material.name;
    if (!fpMats[n]) { fpMats[n] = o.material; if (n === 'Body') fpMats[n].color.copy(sleeveMat.color); }   // sleeve = your colour
    o.material = fpMats[n];
  });
  for (const ch of [...g.children]) if (ch !== vm.item) g.remove(ch);   // drop the boxes, keep what you hold
  g.add(root);
  // the idle open hand came twisted about 55 degrees round the forearm: give it the same wrist as the holding pose
  if (!fpModel.wristFixed) {
    const wrist = name => { const c = fpModel.animations.find(a => a.name === name); return c && c.tracks.find(t => /(^|\.)Hand\.quaternion$/.test(t.name)); };
    const open = wrist('Open'), hold = wrist('Hold');
    if (open && hold) for (let i = 0; i + 3 < open.values.length; i += 4) open.values.set(hold.values.subarray(0, 4), i);
    fpModel.wristFixed = true;
  }
  const mixer = new THREE.AnimationMixer(root), acts = {};
  for (const clip of fpModel.animations) acts[clip.name] = mixer.clipAction(clip);
  g.userData.fp = { mixer, acts, pose: null };
}
function fpPose(g, name, dt) {
  const f = g.userData.fp;
  if (!f) return;
  if (f.pose !== name && f.acts[name]) {
    f.acts[name].reset().fadeIn(0.1).play();
    if (f.acts[f.pose]) f.acts[f.pose].fadeOut(0.1);
    f.pose = name;
  }
  f.mixer.update(dt);
}
function setVMItem(type, kind) {
  if (vm.item) vm.hand.remove(vm.item);
  vm.item = null; vm.spark = null; vm.key = type ? type + ':' + kind : null;
  if (!type) return;
  const m = itemMesh(type, kind);
  if (type === 'bomb') {
    m.scale.setScalar(kind === 'big' ? 0.34 : kind === 'megabomb' ? 0.27 : 0.42); m.position.set(0, kind === 'smoke' ? 0.16 : 0.2, -0.04);
    if (!ROCKETS.has(kind) && !['smoke', 'stink', 'flash', 'thermite', 'napalm', 'acid', 'vortex', 'quake', 'mine', 'breach'].includes(kind)) { vm.spark = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 4), sparkMat); vm.spark.position.y = 0.58; m.add(vm.spark); }
  } else if (type === 'part') { m.scale.setScalar(0.55); m.position.set(0, 0.16, -0.03); }
  else if (type === 'tool') { m.scale.setScalar(0.55); m.position.set(0, 0.17, -0.05); m.rotation.set(0, 0.3, 0); }
  else if (type === 'nuke') { m.scale.setScalar(0.3); m.position.set(-0.05, 0.16, -0.1); m.rotation.set(0.15, 0.2, 0); }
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
  fpPose(vm.hand, vm.punchT > 0 && !vm.lpunch ? 'Fist' : me.held ? 'Hold' : me.stealT > 0 || me.nukeT > 0 ? 'Interact' : 'Open', dt);
  if (vm.lhand.visible) fpPose(vm.lhand, 'Fist', dt);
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
  const watch = spec.on && me.ghost && spec.target ? spec.target : null;   // spectating: over their shoulder, you aim the camera
  if (watch) me.g.visible = false;
  if (isFP() && !watch) {
    const bob = me.moving && me.onGround ? Math.abs(Math.sin(me.bob)) * 0.045 : 0, lie = me.ragLie || 0;
    camera.position.set(me.pos.x, me.pos.y + (EYE + (me.ghost ? 0.4 : 0) + bob - landKick) * (1 - lie * 0.72), me.pos.z);
    if (lie) { camera.rotation.z += lie * 0.55 * (me.ragLx >= 0 ? 1 : -1); camera.rotation.x += lie * 0.25; }   // knocked flat: the world tips over
    me.g.visible = false;
  } else {
    // over the right shoulder, pulled in when a wall is behind you
    let sh = watch ? 0 : 0.65;
    camPivot.copy(watch ? watch.pos : me.pos); camPivot.y += 1.65;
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
    if (!watch) me.g.visible = true;
    if (!me.ghost) setOpacity(me, clamp((tpDist - 0.6) / 1.2, 0.2, 1));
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
// toast: a note for this player (while the host runs an online friend's action, it goes to that friend)
function toast(t) {
  if (netActor) { sendTo(netActor.i, { t: 'm', text: t }); return; }
  showToast(t);
}
// say: news for everyone in the match
function say(t) { showToast(t); if (H()) netFx.push(['m', t]); }
function showToast(t) {
  const d = document.createElement('div'); d.textContent = t; $('toasts').appendChild(d);
  setTimeout(() => d.remove(), 3000);
  while ($('toasts').children.length > 4) $('toasts').firstChild.remove();
}
let hudT = 0, lastMe = '', lastBelt = '';
// the bomb pockets: three leather pouches on your belt at the bottom of the screen
function drawBelt(me) {
  const html = me.ghost ? '' : me.pocket.map((k, i) => {
    const out = !k && me.held === 'bomb' && me.slotI === i;   // the one you pulled out
    return `<div class="pouch${k ? ' full' : ''}${out ? ' out' : ''}"><kbd>${i + 1}</kbd>${k ? bombSketch(k) : ''}<i>${k ? escHtml(BOMBS[k].name) : out ? 'in hand' : 'empty'}</i></div>`;
  }).join('');
  if (html !== lastBelt) { lastBelt = html; $('belt').innerHTML = html; }
}
function updateHud(dt) {
  hudT -= dt;
  const p = $('prog');
  p.style.display = progVal > 0 ? 'block' : 'none'; p.firstChild.style.width = Math.min(100, progVal * 100) + '%';
  const hi = $('hint'); hi.style.display = hintText ? 'block' : 'none'; hi.textContent = hintText;
  $('hurt').style.opacity = hurtA.toFixed(3);
  $('zap').style.opacity = zapA.toFixed(3);
  $('flash').style.opacity = Math.min(1, flashA * 1.4).toFixed(3);
  $('gas').style.opacity = gasA.toFixed(3);
  $('cross').style.display = bp.open ? 'none' : 'block';
  if (hudT > 0) return; hudT = 0.1;
  const me = chars[0], h = me.house;
  $('cross').className = hot ? 'hot' : '';
  $('ghost').style.display = me.ghost && !spec.on ? 'block' : 'none';
  drawBelt(me);
  const t = Math.max(0, timeLeft);
  $('timer').textContent = `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  const row = (c, cls = '') => `<div class="${cls}"><i style="background:${hex(COLORS[c.i])}"></i><span>${escHtml(c.name)}${c.prof && c.prof.lvl ? `<small>Lv ${c.prof.lvl}</small>` : ''}${c.ghost ? ' 👻' : ''}</span><b>${c.score}</b></div>`;
  if (teamOf) {   // 2 vs 2: each team's total with its players underneath
    $('scores').innerHTML = teamTotals().map(t => `<div class="team" style="color:${hex(TEAM_COLORS[t.team][0])}"><i style="background:currentColor"></i><span>${TEAM_NAMES[t.team].toUpperCase()}</span><b>${t.score}</b></div>` +
      [...t.members].sort((a, b) => b.score - a.score).map(c => row(c, 'mate')).join('')).join('');
  } else $('scores').innerHTML = [...chars].sort((a, b) => b.score - a.score).map(c => row(c)).join('');
  const meHtml = me.ghost ? (spec.on ? '<b>🎥 Spectating</b><br>1: back to being a ghost' : '<b>👻 Ghost</b><br>Punch (F / right click) carriers: sometimes they drop what they hold.<br>2: spectate the others') :
    `<div class="parts">${PART_KEYS.filter(k => COMMON_PARTS.includes(k) || h.parts[k] > 0).map(k => `<span class="${h.parts[k] ? '' : 'zero'}">${partIcon(k)}${h.parts[k]}</span>`).join('')}</div>` +
    `Bombs at home: <b>${h.bombs.length}</b>${bp.craftT >= 0 ? ' (building…)' : ''}` +
    (advanced() ? `<br>Tools: <b>${h.tools.filter(k => k === 'repair').length}</b> repair · <b>${h.tools.filter(k => k === 'steel').length}</b> steel` : '') +
    `<br>House: <b>${Math.round(h.alive / h.total * 100)}%</b><br>Holding: <b>${me.held ? itemName(me.held, me.heldKind) : 'nothing'}</b>` +
    (teamOf ? `<br>Team: <b style="color:${hex(TEAM_COLORS[me.team][0])}">${TEAM_NAMES[me.team]}</b>` : '');
  if (meHtml !== lastMe) { lastMe = meHtml; $('me').innerHTML = meHtml; }
}

// ---------- Match flow ----------
let running = false, over = false, timeLeft = MATCH_TIME;
// 2 vs 2: [{ team, score, members }], best first
function teamTotals() {
  return [0, 1].map(team => { const members = chars.filter(c => c.team === team); return { team, members, score: members.reduce((a, c) => a + c.score, 0) }; })
    .filter(t => t.members.length).sort((a, b) => b.score - a.score);
}
function endMatch(nuker, given = null, winTeam = null) {
  if (running === false && over && $('end').style.display === 'flex') return;
  over = true; running = false;
  hideArc(); showPause(false); closeBlueprint(); stopMusic();
  $('timer').classList.remove('ot');
  if (document.exitPointerLock) document.exitPointerLock();
  const ranked = [...chars].sort((a, b) => b.score - a.score);
  let res = given;
  if (!res && teamOf) {   // the team with the most points (or the nuker's, or the one still standing) wins
    const team = nuker ? nuker.team : winTeam !== null ? winTeam : teamTotals()[0].team;
    for (const c of chars) if (c.team === team) c.cheer = true;
    res = { title: nuker ? `☢ ${nuker.name} nuked everyone! ${TEAM_NAMES[team]} team wins!` : `${TEAM_NAMES[team]} team wins!`,
      rows: ranked.map(c => ({ name: `${c.name} (${TEAM_NAMES[c.team]})`, score: c.score, win: c.team === team, rank: rankOf(c) })) };
  } else if (!res) {
    const winner = nuker || ranked[0];
    winner.cheer = true;
    res = { title: nuker ? `☢ ${winner.name} nuked everyone!` : (winner.isBot || net.started ? `${winner.name} wins!` : 'You win!'),
      rows: ranked.map(c => ({ name: c.name, score: c.score, win: c === winner, rank: rankOf(c) })) };
  }
  if (H()) { lastEnd = { t: 'end', title: res.title, rows: res.rows }; broadcast(lastEnd); }
  const me = chars[0], mine = me && res.rows.find(r => r.name === me.name || r.name.startsWith(me.name + ' ('));
  sfx(mine && mine.win ? 'win' : 'lose');
  showEnd(res.title, res.rows, me ? giveXp(me.score) : '');
}
// Part 9: every brick you knocked out is 1 XP (once per match). Returns the line for the end screen.
function giveXp(score) {
  if (xpGiven) return '';
  xpGiven = true;
  const gain = Math.max(0, Math.floor(score || 0)), before = levelOf(profile.xp).level;
  profile.xp += gain; saveProfile(profile);
  const L = levelOf(profile.xp), news = unlocksBetween(before, L.level);
  let html = `+${gain} XP`;
  if (L.level > before) html += ` · <span class="up">LEVEL ${L.level}!</span>`;
  else if (L.need) html += ` · ${L.need - L.into} XP to level ${L.level + 1}`;
  if (news.length) html += `<br>Unlocked: ${news.join(', ')}. Pick them on your licence in the Play menu.`;
  return html;
}
// 2 vs 2: house slot 0 and the house nearest to it make one team; the other two houses the other
function teamPairs() {
  const near = [1, 2, 3].sort((a, b) => Math.hypot(houses[a].cx - houses[0].cx, houses[a].cz - houses[0].cz) - Math.hypot(houses[b].cx - houses[0].cx, houses[b].cz - houses[0].cz))[0];
  return { a: [0, near], b: [1, 2, 3].filter(s => s !== near) };
}
// colours every house, shirt and name tag by team (t = the team of each slot, or null for free for all)
function applyTeams(t) {
  teamOf = t;
  if (!t) return;
  const used = [0, 0], hsl = { h: 0, s: 0, l: 0 }, old = { h: 0, s: 0, l: 0 }, tc = new THREE.Color();
  for (let i = 0; i < 4; i++) {
    const col = TEAM_COLORS[t[i]][used[t[i]]++ % 2];
    new THREE.Color(COLORS[i]).getHSL(old); tc.setHex(col).getHSL(hsl);
    COLORS[i] = col;
    // repaint the house: every brick tinted with the old colour takes the new one (glass, doors, trim and the chimney stay)
    for (const b of houses[i].blocks) {
      if (b.set.glass || b.isDoor || b.color0.getHex() === 0x8e4a3a) continue;
      const c = b.color0, chroma = Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);
      if (chroma < 0.08) continue;
      const bh = { h: 0, s: 0, l: 0 }; c.getHSL(bh);
      const dh = Math.abs(bh.h - old.h); if (Math.min(dh, 1 - dh) > 0.09) continue;
      c.setHSL(hsl.h, Math.min(1, bh.s * (hsl.s / Math.max(0.05, old.s))), bh.l);
      b.color.copy(c); recolorBlock(b);
    }
  }
}
// name tags over the houses: YOUR HOUSE, the other players' names, or nothing for an empty house
function relabel(mySlot) {
  for (const h of houses) {
    if (!h.label) continue;
    if (!h.owner) { h.label.visible = false; continue; }
    const txt = h.i === mySlot ? 'YOUR HOUSE' : (teamOf && isMate(chars[0], h.owner) ? `${h.owner.name} (TEAM)` : h.owner.name).toUpperCase();
    h.label.material.map = labelTex(txt, hex(COLORS[h.i])); h.label.material.needsUpdate = true; h.label.visible = true;
  }
  sleeveMat.color.setHex(COLORS[mySlot]); if (fpMats.Body) fpMats.Body.color.setHex(COLORS[mySlot]);
}
function startMatch() {
  if (running || over) return;
  if (net.role === 'client') { lobbyStatus('Waiting for the host to light the fuse…'); return; }
  if (net.role === 'host') {   // everyone starts together; bots fill the free houses
    const d = { t: 'start', minutes: settings.minutes, mode: settings.mode, teams: null, remap: null };
    if (settings.teams === '2v2') {
      // the host's team gets slot 0 and its nearest house; friends go to the houses of the team they picked
      const P = teamPairs(), mine = settings.team, slots = { [mine]: [P.a[1]], [1 - mine]: [...P.b] };
      const remap = {}, players = [{ ...net.players[0], team: mine }];
      for (const p of net.players.slice(1)) {
        const want = p.team === 1 ? 1 : 0, s = slots[want].shift() ?? slots[1 - want].shift();   // a full team: the other one
        remap[p.slot] = s; players.push({ ...p, slot: s, team: s === P.a[1] ? mine : 1 - mine });
      }
      for (const c of net.peers) if (remap[c.slot] !== undefined) c.slot = remap[c.slot];
      net.players = players;
      d.teams = [0, 1, 2, 3].map(s => (P.a.includes(s) ? mine : 1 - mine));
      d.remap = remap;
      d.bots = [1, 2, 3].filter(s => !players.some(p => p.slot === s));   // 2 vs 2 always fills all four houses
    } else d.bots = [1, 2, 3].filter(s => !net.players.some(p => p.slot === s)).slice(0, settings.bots);
    d.players = net.players.map(p => ({ slot: p.slot, name: p.name, team: p.team, prof: p.prof }));
    net.started = true;
    lastStart = d;   // sent again to anyone who drops out and comes back
    broadcast(d); netStart(d);
    return;
  }
  MATCH_TIME = settings.minutes * 60; timeLeft = MATCH_TIME;
  if (settings.teams === '2v2') {   // you and the nearest house against the other two; 3 bots
    const P = teamPairs(), mine = settings.team;
    applyTeams([0, 1, 2, 3].map(s => (P.a.includes(s) ? mine : 1 - mine)));
  }
  const me = makeChar(0, false);
  setProf(me, publicOf(profile));
  for (let i = 1; i <= (teamOf ? 3 : settings.bots); i++) makeChar(i, true);
  relabel(0);
  for (let k = 0; k < 18; k++) { const [x, z] = randStreet(); spawnItem('part', x, z, null, 0.3, randomPart()); }
  // start looking out of your door, toward the street
  look.yaw = Math.atan2(me.house.f.x, me.house.f.z); look.pitch = -0.08;
  showMenu(false);
  running = true;
  showPause(true);   // hidden again as soon as the mouse locks
  lockMouse();
  playMusic('game');
  if (teamOf) { const mate = chars.find(c => isMate(me, c)); toast(`2 vs 2: you're on the ${TEAM_NAMES[me.team]} team with ${mate ? mate.name : 'nobody'}. Your teammate can walk through your door.`); }
  else toast(advanced() ? 'Advanced mode: Repair Kits and Steel Plates are on your blueprint' : 'Esc pauses · V switches camera · your workbench is at the back of your house');
}
// ---------- Online play: starting, the host's updates, the friends' mirror ----------
let netActor = null, nextId = 1, snapT = 0, sendT = 0, lastStart = null, lastEnd = null;
const charBySlot = s => chars.find(c => c.i === s);
function netStart(d) {
  if (running || over) return;
  net.started = true;
  if (CL() && d.remap && d.remap[net.slot] !== undefined) net.slot = d.remap[net.slot];   // 2 vs 2 moved you to your team's house
  settings.mode = d.mode; MATCH_TIME = d.minutes * 60; timeLeft = MATCH_TIME;
  applyTeams(d.teams || null);
  for (const p of d.players) NAMES[p.slot] = p.name;
  const me = makeChar(net.slot, false);   // you are always chars[0]
  setProf(me, publicOf(profile));
  if (d.at) placeMe(d.at);   // came back mid-match: you're where your house's bot left you
  for (const s of [...d.players.map(p => p.slot), ...d.bots]) {
    if (s === net.slot) continue;
    const bot = d.bots.includes(s), c = makeChar(s, bot && H());
    setProf(c, bot ? botProf(s) : cleanPublic((d.players.find(p => p.slot === s) || {}).prof));   // their level, title, hat and perks
    c.netPos = c.pos.clone(); c.netVy = 0;
    if (CL()) c.puppet = true; else if (!bot) c.remote = true;
  }
  relabel(net.slot);
  if (H()) for (let k = 0; k < 18; k++) { const [x, z] = randStreet(); spawnItem('part', x, z, null, 0.3, randomPart()); }
  if (CL()) for (let n = items.length - 1; n >= 0; n--) removeItem(items[n]);   // the host's items arrive with its first update
  look.yaw = Math.atan2(me.house.f.x, me.house.f.z); look.pitch = -0.08;
  showMenu(false); running = true; showPause(true); playMusic('game');
  if (H()) lockMouse(); else $('pauseMsg').textContent = 'The match has started! Click Resume to jump in.';   // (the mouse only locks on a click)
  if (d.rejoin) toast('🔌 Back in the match! Your house is how the bot left it.');
  else toast(`Online match: ${d.players.map(p => p.name).join(', ')}${d.bots.length ? ` + ${d.bots.length} bot${d.bots.length > 1 ? 's' : ''}` : ''}${teamOf ? ` · you're ${TEAM_NAMES[me.team]}` : ''}. Esc doesn't pause online.`);
}
// host → friends, 15 times a second: where everyone and everything is
const SNAP_ITEMS = 150;   // after a big collapse only the loose items nearest a friend go out (keeps updates small)
function snapItems() {
  if (items.length <= SNAP_ITEMS) return items;
  const fr = chars.filter(c => c.remote), far = it => fr.reduce((m, c) => Math.min(m, Math.abs(it.pos.x - c.pos.x) + Math.abs(it.pos.z - c.pos.z)), 1e9);
  return items.map(it => [far(it), it]).sort((a, b) => a[0] - b[0]).slice(0, SNAP_ITEMS).map(e => e[1]);
}
function snapshot() {
  for (const it of items) if (!it.id) it.id = nextId++;
  for (const b of flying) if (!b.id) b.id = nextId++;
  const s = snapshot0();
  if (items.length > 60 && JSON.stringify(s).length > MAX_MSG - 2000) s.it = s.it.slice(0, 50);   // never over the size limit
  return s;
}
function snapshot0() {
  return {
    t: 's', tl: r2(timeLeft), ot: overtime ? 1 : 0,
    c: chars.map(c => [c.i, r2(c.pos.x), r2(c.pos.y), r2(c.pos.z), r2(c.face), c.held || '', c.heldKind || '',
      (c.ghost ? 1 : 0) | (c.moving ? 2 : 0) | (c.onGround ? 4 : 0) | (c.stun > 0.25 ? 8 : 0) | (c.charge >= 0 ? 16 : 0) | (c.ragT > 0 ? 32 : 0), c.score, r2(c.remote ? c.netVy : c.vy), c.pocket.map(k => k || '').join('.')]),
    h: houses.filter(h => h.owner).map(h => [h.i, PART_KEYS.map(k => h.parts[k] || 0).join(','), h.bombs.join(','), h.tools.join(','), h.craftT >= 0 ? 1 : 0, h.destroyed ? 1 : 0]),
    it: snapItems().map(it => [it.id, it.type, it.kind || '', r2(it.pos.x), r2(it.pos.y), r2(it.pos.z), it.chute ? 1 : 0]),
    fl: flying.map(b => [b.id, b.kind, r2(b.m.position.x), r2(b.m.position.y), r2(b.m.position.z), b.state, b.owner ? b.owner.i : -1]),
    st: street.snap(),   // traffic, neighbours, dumpster lids
    ca: carts.snap(),    // shopping carts
  };
}
function hostNet(dt) {
  for (const c of chars) if (c.remote) {
    c.pos.lerp(c.netPos, 1 - Math.exp(-14 * dt)); c.g.rotation.y = c.face;
    // blasts and punches push friends around on their own screen
    if (c.vel.lengthSq() > 0.01 || c.vy > 0 || c.stun > 0) {
      sendTo(c.i, { t: 'kb', v: [r2(c.vel.x), r2(c.vel.z)], vy: r2(c.vy), s: r2(c.stun) });
      c.vel.set(0, 0, 0); c.vy = 0; c.stun = 0;
    }
  }
  if (netBr.length || netFx.length) sendEvents();
  if (running && (snapT -= dt) <= 0) { snapT = 1 / 15; broadcastLossy(snapshot()); }   // a friend with a clogged line skips one; the next replaces it
}
// Brick changes go out packed: grouped by what happened (and by which blast), the ids sorted and written as
// small base-36 steps, split so no message comes near PeerJS's size limit. (One message per brick with 6
// numbers each was far too big after a collapse: PeerJS refused it with an error, and that error kicked the friend.)
const encIds = ids => { let prev = 0; return ids.map(v => { const s = (v - prev).toString(36); prev = v; return s; }).join(','); };
const decIds = s => { const out = []; let prev = 0; if (s) for (const p of String(s).split(',')) { const v = parseInt(p, 36); if (v >= 0) out.push(prev += v); } return out; };
const BR_ORDER = [3, 4, 2, 0, 1];   // put back, plate and dent before breaking: the friend ends with the same bricks as the host
const EV_CHARS = 9000, EV_IDS = 1500;
function sendEvents() {
  const groups = new Map();
  for (let n = 0; n + 5 < netBr.length; n += 6) {
    const m = netBr[n + 1], key = m === 0 ? `0|${netBr[n + 2]}|${netBr[n + 3]}|${netBr[n + 4]}|${netBr[n + 5]}` : m === 1 ? `1|${netBr[n + 5]}` : `${m}`;
    let g = groups.get(key);
    if (!g) groups.set(key, g = { m, o: m === 0 ? [netBr[n + 2], netBr[n + 3], netBr[n + 4]] : [0, 0, 0], pw: netBr[n + 5], ids: [] });
    g.ids.push(netBr[n]);
  }
  netBr.length = 0;
  let msg = { t: 'e', g: [], f: netFx.splice(0) }, size = msg.f.length ? JSON.stringify(msg.f).length : 0;
  for (const g of [...groups.values()].sort((a, b) => BR_ORDER.indexOf(a.m) - BR_ORDER.indexOf(b.m))) {
    g.ids.sort((a, b) => a - b);
    for (let s = 0; s < g.ids.length; s += EV_IDS) {
      const ids = encIds(g.ids.slice(s, s + EV_IDS));
      if (size + ids.length > EV_CHARS && (msg.g.length || msg.f.length)) { broadcast(msg); msg = { t: 'e', g: [], f: [] }; size = 0; }
      msg.g.push([g.m, g.o[0], g.o[1], g.o[2], g.pw, ids]); size += ids.length + 40;
    }
  }
  if (msg.g.length || msg.f.length) broadcast(msg);
}
// a set of bricks (ids a to b) as runs "gap.length" in base 36: a whole broken wall is a few characters
function encRuns(test, a, b) {
  const out = []; let prev = a, n = a;
  while (n < b) {
    if (!test(bricks[n])) { n++; continue; }
    const s = n; while (n < b && test(bricks[n])) n++;
    out.push((s - prev).toString(36) + '.' + (n - s).toString(36)); prev = n;
  }
  return out.join(',');
}
function decRuns(str, a, fn) {
  let n = a;
  if (str) for (const r of String(str).split(',')) {
    const [g, l] = r.split('.').map(v => parseInt(v, 36) || 0);
    n += g; for (const e = n + l; n < e; n++) fn(n);
  }
}
const SYNC_IDS = 2500;
// A friend came back (the line dropped, or they reloaded): they take their house back from the bot and
// get the match as it is now: the start again (for a reload), where they are, and every broken or steel brick.
function rejoinFriend(slot, c) {
  if (!lastStart) return;
  if (c && !c.remote) { c.remote = true; c.isBot = false; c.name = c.name.replace(/ \(bot\)$/, ''); say(`🔌 ${NAMES[slot]} is back!`); }
  if (c) { c.netPos.copy(c.pos); c.netVy = 0; }
  const at = c ? [r2(c.pos.x), r2(c.pos.y), r2(c.pos.z)] : null;
  sendTo(slot, { ...lastStart, remap: null, rejoin: true, at });
  for (let a = 0; a < bricks.length; a += SYNC_IDS) {
    const b = Math.min(bricks.length, a + SYNC_IDS);
    sendTo(slot, { t: 'sync', a, b, d: encRuns(q => !q.alive, a, b), s: encRuns(q => q.alive && q.steel >= 0, a, b), at: a === 0 ? at : null });
  }
  if (over && lastEnd) sendTo(slot, lastEnd);
}
function onHostMsg(slot, d) {
  const c = charBySlot(slot);
  if (d.t === 'left') { if (c && c.remote) { c.remote = false; c.isBot = true; c.name += ' (bot)'; say(`${NAMES[slot]} left. A bot takes over until they're back.`); } return; }
  if (d.t === 'rejoin') { rejoinFriend(slot, c); return; }
  if (!c || !c.remote || !running || over) return;
  if (d.t === 'p') { c.netPos.set(d.x, d.y, d.z); c.face = d.f; c.moving = !!d.m; c.onGround = !!d.g; c.netVy = d.vy; c.charge = d.ch ? 0 : -1; return; }
  if (d.t !== 'a') return;
  netActor = c;
  try { hostAction(c, d); } catch (e) { console.warn('online action failed', e); } finally { netActor = null; }
}
const v3 = a => new THREE.Vector3(+a[0] || 0, +a[1] || 0, +a[2] || 0);
function hostAction(c, d) {
  const h = c.house;
  switch (d.a) {
    case 'pick': {
      const it = items.find(x => x.id === d.id);
      if (it && (!c.held || (it.type === 'bomb' && c.held !== 'nuke' && pocketFree(c) >= 0)) && !c.ghost && it.pos.distanceTo(c.pos) < REACH + 2) takeItem(c, it);
      break;
    }
    case 'dump': { const k = street.dumpNear(c, 2.6); if (k === d.i && !c.held && !c.ghost) street.search(k, c); break; }
    case 'cart': { const k = carts.carts[d.i]; if (k && !c.ghost && c.held !== 'nuke' && Math.hypot(k.pos.x - c.pos.x, k.pos.z - c.pos.z) < REACH + 2) carts.grab(c, k); break; }
    case 'cartoff': carts.release(c, 1.5); break;
    case 'cartput': carts.putIn(c); break;
    case 'throw':
      if (c.held === 'bomb') launchBomb(c, v3(d.P), v3(d.V), c.heldKind);
      else if (c.held === 'nuke') launchBomb(c, v3(d.P), v3(d.V), 'nuke');
      else if (c.held === 'part') throwPart(c, v3(d.P), v3(d.V));
      break;
    case 'drop': dropHeld(c, false); break;
    case 'punch': c.punchCD = 0; punch(c, d.v >= 0 ? charBySlot(d.v) : null); break;
    case 'steal': {
      if (c.held || c.ghost) break;
      if (d.v >= 0) { const v = charBySlot(d.v); if (v && v !== c && v.held && v.held !== 'nuke' && !v.ghost && v.pos.distanceTo(c.pos) < 4) doSteal(c, { kind: 'char', v }); }
      else { const o = houses[d.h]; if (o && o !== h && inside(o, c.pos, 1) && (o.bombs.length || o.tools.length || PART_KEYS.some(k => o.parts[k] > 0))) doSteal(c, { kind: 'house', h: o }); }
      break;
    }
    case 'takeHome': if ((!c.held || pocketFree(c) >= 0) && c.held !== 'nuke' && !c.ghost && h.bombs.length) { stash(c, h.bombs.pop()); refreshPile(h); } break;
    case 'take': {
      const list = d.tool ? h.tools : h.bombs; if (c.ghost || !list[d.i]) break;
      if (d.tool) { if (!c.held) { give(c, 'tool', list.splice(d.i, 1)[0]); refreshPile(h); } }
      else if ((!c.held || pocketFree(c) >= 0) && c.held !== 'nuke') { stash(c, list.splice(d.i, 1)[0]); refreshPile(h); }
      break;
    }
    case 'slot': if (d.d) cycleSlot(c, d.d > 0 ? 1 : -1); else slotKey(c, d.i | 0); break;
    case 'arm': if (c.held === 'code' && Math.hypot(c.pos.x - nukePos.x, c.pos.z - nukePos.z) < 4) armNuke(c); break;
    case 'det': detonateRemotes(c); break;
    case 'use': if (c.held === 'tool') useTool(c, v3(d.d).normalize()); break;
    case 'build': {
      if (h.craftT >= 0 || h.destroyed || !Array.isArray(d.mix) || d.mix.length !== 5) break;
      const st = { ...h.parts }; if (!d.mix.every(k => st[k]-- > 0)) break;
      for (const k of d.mix) h.parts[k]--;
      h.craftMix = d.mix.slice(); h.craftKind = bombFor(mixOf(d.mix)); h.craftTool = null; h.craftT = 0; refreshPile(h);
      break;
    }
    case 'tool': {
      if (h.craftT >= 0 || h.destroyed || !TOOLS[d.k] || !advanced() || !canBuild(h.parts, TOOLS[d.k].needs)) break;
      const mix = [];
      for (const [k, n] of Object.entries(TOOLS[d.k].needs)) for (let q = 0; q < n; q++) { mix.push(k); h.parts[k]--; }
      h.craftMix = mix; h.craftTool = d.k; h.craftT = 0; refreshPile(h);
      break;
    }
    case 'cancel': if (h.craftT >= 0 && h.craftMix) { for (const k of h.craftMix) h.parts[k]++; h.craftT = -1; h.craftTool = null; refreshPile(h); } break;
  }
}
// ----- the friend's side -----
function onClientMsg(d) {
  if (!d || typeof d !== 'object') return;
  if (d.t === 'welcome') {
    net.slot = d.slot; partyJoined = true;
    if (d.seed !== seed) { location.search = `?seed=${d.seed}&join=${d.code}&name=${encodeURIComponent(net.name)}`; return; }   // same map as the host
    if (d.rejoin) { if (running) toast('🔌 Reconnected! Catching up with the host…'); else lobbyStatus('Getting you back into the match…'); return; }
    lobbyStatus(`You're in room ${d.code}. Waiting for the host to light the fuse…`);
    const go = $('go'); if (go) { go.textContent = 'WAITING FOR HOST'; go.disabled = true; }
  } else if (d.t === 'start') netStart(d);
  else if (d.t === 's') applySnap(d);
  else if (d.t === 'e') applyEvents(d);
  else if (d.t === 'sync') applySync(d);
  else if (d.t === 'lost') { if (running && !over) toast(`🔌 Lost the host… reconnecting (${d.n}/${d.of})`); else if (!over) lobbyStatus('Lost the host… reconnecting'); }
  else if (d.t === 'm') toast(d.text);
  else if (d.t === 'kb' && running && !over) {
    const me = chars[0];
    me.vel.x += d.v[0]; me.vel.z += d.v[1];
    if (d.vy > 0) { me.vy = Math.max(me.vy, d.vy); me.onGround = false; }
    if (d.s > 0) { me.stun = Math.max(me.stun, d.s); me.charge = -1; hideArc(); if (d.s >= 0.3) { hurt(0.7); oneShot(me, 'Hit', 0.45); sfx('oof'); if (d.s >= 0.45) startRag(me, d.v[0], d.v[1], d.s + 0.35); } }
  } else if (d.t === 'end') endMatch(null, d);
  else if (d.t === 'hostgone') {
    if (running && !over) endMatch(null, { title: 'The host left the match.', rows: [...chars].sort((a, b) => b.score - a.score).map(c => ({ name: c.name, score: c.score, win: false })) });
    else if (!over) lobbyReset('The host closed the room. Host or join another one.');
  }
}
function placeMe(at) {
  const me = chars[0]; if (!me || !Array.isArray(at)) return;
  me.pos.set(+at[0] || 0, +at[1] || 0, +at[2] || 0); me.vel.set(0, 0, 0); me.vy = 0;
}
// came back mid-match: make our bricks match the host's (quietly: no debris, no sound)
function applySync(d) {
  if (!running) return;
  const a = d.a | 0, b = Math.min(bricks.length, d.b | 0); if (b <= a) return;
  const dead = new Uint8Array(b - a), steel = new Uint8Array(b - a);
  decRuns(d.d, a, n => { if (n < b) dead[n - a] = 1; });
  decRuns(d.s, a, n => { if (n < b) steel[n - a] = 1; });
  for (let n = a; n < b; n++) {
    const q = bricks[n]; if (!q) continue;
    if (dead[n - a]) {
      if (q.alive) { q.alive = false; q.bld.alive--; hideBlock(q); if (q.twin && q.twin.alive) { q.twin.alive = false; q.bld.alive--; } }
    } else {
      if (!q.alive) restoreBrick0(q);
      if (steel[n - a] && q.steel < 0) plateBrick0(q);
    }
  }
  if (d.at) placeMe(d.at);
}
function netGhost(c) {
  c.ghost = true; c.charge = -1; clearHeld(c); ghostLook(c);
  c.pocket.fill(null);   // (the host spills them)
  if (c === chars[0]) { if (bp.open) closeBlueprint(); sfx('ghost'); deathChoice(); }
}
function addChute(it) {
  const ch = new THREE.Group();
  const canopy = new THREE.Mesh(chuteGeo, chuteMats[Math.floor(Math.random() * 3)]); canopy.position.y = 1.7; ch.add(canopy);
  it.m.add(ch); it.chute = ch;
}
function applySnap(d) {
  if (!running || over) return;
  timeLeft = d.tl;
  if (d.ot && !overtime) startOvertime();
  street.apply(d.st);
  carts.apply(d.ca, chars[0], charBySlot, cartLock);
  for (const e of d.c) {
    const c = charBySlot(e[0]); if (!c) continue;
    const me = c === chars[0];
    if (!me) {
      c.netPos.set(e[1], e[2], e[3]); c.face = e[4]; c.moving = !!(e[7] & 2); c.onGround = !!(e[7] & 4); c.stun = e[7] & 8 ? 0.5 : 0; c.charge = e[7] & 16 ? 0 : -1; c.vy = e[9];
      if (e[7] & 32) { if (c.ragT > 0) c.ragT = Math.max(c.ragT, 0.2); else startRag(c, e[1] - c.pos.x, e[3] - c.pos.z, 0.6); }   // knocked down on the host
    }
    c.score = e[8];
    if (typeof e[10] === 'string') { const p = e[10].split('.'); for (let i = 0; i < POCKETS; i++) c.pocket[i] = BOMBS[p[i]] ? p[i] : null; }   // bomb pockets
    if ((e[7] & 1) && !c.ghost) netGhost(c);
    const held = e[5] || null, hk = e[6] || null;
    if (!(me && c.lockT > 0) && (c.held !== held || (held && (c.heldKind || null) !== hk))) { if (held) give(c, held, hk); else clearHeld(c); }
  }
  for (const e of d.h) {
    const h = houses[e[0]], key = e.join('|');
    if (!h || h._nk === key) continue;
    h._nk = key;
    e[1].split(',').forEach((v, n) => { h.parts[PART_KEYS[n]] = +v; });
    h.bombs = e[2] ? e[2].split(',') : []; h.tools = e[3] ? e[3].split(',') : [];
    h.craftT = e[4] ? 0 : -1;
    if (e[5] && !h.destroyed) { h.destroyed = true; if (h.label) h.label.visible = false; sfx('rumble', { x: h.cx, y: 2, z: h.cz }, { size: 3 }); slowMo(); }
    refreshPile(h);
  }
  const seen = new Set();
  for (const e of d.it) {
    seen.add(e[0]);
    let it = items.find(x => x.id === e[0]);
    if (it && (it.type !== e[1] || (it.kind || '') !== e[2])) { if (it === lookedItem) setLooked(null); removeItem(it); it = null; }
    if (!it) { it = spawnItem(e[1], e[3], e[5], null, e[4], e[2] || null); it.id = e[0]; it.np = new THREE.Vector3(); }
    it.np.set(e[3], e[4], e[5]);
    if (e[6] && !it.chute) addChute(it); else if (!e[6] && it.chute) { it.m.remove(it.chute); it.chute = null; }
  }
  for (let n = items.length - 1; n >= 0; n--) if (!seen.has(items[n].id)) { if (items[n] === lookedItem) setLooked(null); removeItem(items[n]); }
  const fseen = new Set();
  for (const e of d.fl) {
    fseen.add(e[0]);
    let b = flying.find(x => x.id === e[0]);
    if (!b) {
      const m = e[1] === 'nuke' ? nukeMesh() : bombMesh(BOMBS[e[1]] ? e[1] : 'basic');
      if (!BOMBS[e[1]] && e[1] !== 'nuke') m.scale.setScalar(0.5);   // bomblets
      m.position.set(e[2], e[3], e[4]); scene.add(m);
      b = { id: e[0], m, kind: e[1], t: 0, emit: 0, state: e[5], v: new THREE.Vector3(), np: new THREE.Vector3() };
      flying.push(b);
    }
    b.np.set(e[2], e[3], e[4]);
    if (b.state !== e[5]) { b.state = e[5]; b.t = 0; }
    b.owner = charBySlot(e[6]) || null;
  }
  for (let n = flying.length - 1; n >= 0; n--) if (!fseen.has(flying[n].id)) { scene.remove(flying[n].m); flying.splice(n, 1); }
}
const _np = new THREE.Vector3(), _nq = new THREE.Vector3();
function applyEvents(d) {
  for (const g of d.g || []) {   // [mode, ox, oy, oz, power, ids]
    const m = g[0];
    for (const id of decIds(g[5])) {
      const b = bricks[id]; if (!b) continue;
      if (m === 0 || m === 1) { if (b.alive) { b.hp = 1; destroyBlock(b, m ? null : _np.set(g[1], g[2], g[3]), null, g[4], m === 1); } }
      else if (m === 2) dentBrick0(b);
      else if (m === 3) restoreBrick0(b);
      else if (m === 4) plateBrick0(b);
    }
  }
  for (const f of d.f || []) {
    const k = f[0];
    if (k === 'm') toast(f[1]);
    else if (k === 'b') boom(_np.set(f[1], f[2], f[3]), f[4], !!f[5]);
    else if (k === 'f') {
      flashBurst(_np.set(f[1], f[2], f[3]));
      const me = chars[0], dd = me ? me.pos.distanceTo(_np) : 99;
      if (dd < 16) { camForward(fwd); _d.copy(_np).sub(camera.position).normalize(); flashA = Math.max(flashA, Math.max(0.35, (_d.dot(fwd) + 0.2) / 1.2) * (1 - dd / 16)); }
    } else if (k === 'z') bolt(_np.set(f[1], f[2], f[3]), _nq.set(f[4], f[5], f[6]));
    else if (k === 'fi') startFire(new THREE.Vector3(f[1], f[2], f[3]), null, { acid: !!f[4], life: f[5], spread: f[6] });
    else if (k === 'nk') nukeFx(new THREE.Vector3(f[1], f[2], f[3]));
  }
}
// friends: everyone else glides to where the host says they are; bombs puff their smoke here too
function clientNet(dt) {
  const me = chars[0], k = 1 - Math.exp(-14 * dt);
  me.punchCD -= dt; if (me.lockT > 0) me.lockT -= dt;
  for (const c of chars) if (c.puppet) { c.pos.lerp(c.netPos, k); c.g.rotation.y = c.face; c.bob += dt * (c.moving ? 12 : 3); }
  for (const it of items) if (it.np) {
    it.pos.lerp(it.np, k);
    if (it.type === 'part') it.m.rotation.y += dt * 1.5;
    if (it.chute) it.chute.rotation.z = Math.sin(clock * 2 + it.pos.x) * 0.12;
  }
  for (const b of flying) {
    if (!b.np) continue;
    const p = b.m.position;
    b.v.subVectors(b.np, p).multiplyScalar(14); p.lerp(b.np, k); b.t += dt;
    if (b.state === 'fly') b.m.rotation.x += dt * 8;
    else if (b.state === 'rocket') { b.m.lookAt(_look.copy(p).add(b.v)); if (Math.random() < 0.8) spawnDust(p.x, p.y, p.z, 0.25, 1.0, smokeCol.set(0xb0aca6), 0.9, 0, 0.3, 0, 0.55); }
    else if ((b.state === 'smoke' || b.state === 'stink') && b.t < (b.state === 'stink' ? 10 : 9)) {
      const stink = b.state === 'stink';
      b.emit -= dt;
      while (b.emit <= 0) {
        b.emit += 0.06;
        spawnDust(p.x + (Math.random() - 0.5) * 0.4, p.y + 0.3, p.z + (Math.random() - 0.5) * 0.4, 1.2, 4.5 + Math.random() * 2.5,
          stink ? smokeCol.set(STINK[Math.floor(Math.random() * 3)]) : smokeCol.copy(SMOKE_GREY).multiplyScalar(0.85 + Math.random() * 0.3), 6 + Math.random() * 2,
          (Math.random() - 0.5) * 2.2, 0.5 + Math.random() * 0.8, (Math.random() - 0.5) * 2.2, stink ? 0.75 : 0.88);
      }
    }
  }
  if ((sendT -= dt) <= 0) {
    sendT = 0.05;
    netSend({ t: 'p', x: r2(me.pos.x), y: r2(me.pos.y), z: r2(me.pos.z), f: r2(me.face), m: me.moving ? 1 : 0, g: me.onGround ? 1 : 0, vy: r2(me.vy), ch: me.charge >= 0 ? 1 : 0 });
  }
}
// ----- the lobby on the Play clipboard -----
const escHtml = s => String(s).replace(/[&<>"']/g, ch => `&#${ch.charCodeAt(0)};`);
function lobbyStatus(t) { const e = $('netStatus'); if (e) e.textContent = t; }
function lobbyPlayers(list) {
  const e = $('netPlayers'); if (!e) return;
  const teams = net.mode === '2v2';   // 2 vs 2: the dot shows the team each player picked
  e.innerHTML = (teams ? '<span>2 vs 2:</span>' : '') + list.map(p => { const pr = cleanPublic(p.prof);
    return `<span style="color:${teams ? hex(TEAM_COLORS[p.team === 1 ? 1 : 0][0]) : hex(COLORS[p.slot])}" title="${escHtml(pr.title)}">● ${escHtml(p.name)} <small>Lv ${pr.lvl}</small>${p.slot === net.slot ? ' (you)' : ''}</span>`; }).join('');
}
function lobbyName() {
  const inp = $('netName'); let n = (inp && inp.value.trim()) || '';
  if (!n) n = 'Player' + Math.floor(Math.random() * 90 + 10);
  n = n.slice(0, 14); if (inp) inp.value = n;
  try { localStorage.setItem('bombrush-name', n); } catch (e) { /* private window */ }
  return n;
}
function lobbyLock() { for (const id of ['netHost', 'netJoin', 'netName', 'netCode']) { const e = $(id); if (e) e.disabled = true; } }
// out of the room again (a code that didn't work, a room that closed): everything can be typed and clicked again
function lobbyReset(msg = null) {
  leaveRoom();
  for (const id of ['netHost', 'netJoin', 'netName', 'netCode']) { const e = $(id); if (e) e.disabled = false; }
  const go = $('go'); if (go) { go.disabled = false; go.textContent = 'BLOW IT UP'; }
  lobbyPlayers([]);
  if (msg) lobbyStatus(msg);
  forgetRoomUrl();
}
// the address bar keeps ?join=CODE during a match (a reload gets you back in); afterwards it must go
function forgetRoomUrl() { try { history.replaceState(null, '', location.pathname + '?seed=' + seed); } catch (e) { /* file:// or sandboxed */ } }
function doHost() {
  if (net.role !== 'off') return;
  net.onStatus = lobbyStatus; net.onLobby = lobbyPlayers; net.onHostMsg = onHostMsg;
  lobbyStatus('Opening a room…'); lobbyLock();
  net.team = settings.team; net.mode = settings.teams;
  hostRoom(lobbyName(), seed);
  const go = $('go'); if (go) go.textContent = 'BLOW IT UP (everyone)';
}
function doJoin(code) {
  if (net.role !== 'off') return;
  code = String(code || '').trim().toUpperCase();
  if (code.length !== 5) { lobbyStatus('Room codes are 5 letters.'); return; }
  net.onStatus = lobbyStatus; net.onLobby = lobbyPlayers; net.onMsg = onClientMsg; net.onFail = () => lobbyReset();
  lobbyLock();
  joinRoom(code, lobbyName());
}
function initLobby() {
  const nm = $('netName'); if (!nm) return;
  try { nm.value = localStorage.getItem('bombrush-name') || ''; } catch (e) { /* private window */ }
  $('netHost').onclick = doHost;
  $('netJoin').onclick = () => doJoin($('netCode').value);
  $('netCode').addEventListener('keydown', e => { if (e.key === 'Enter') doJoin($('netCode').value); e.stopPropagation(); });
  nm.addEventListener('keydown', e => e.stopPropagation());
  const q = new URLSearchParams(location.search);
  if (q.get('join')) { if (q.get('name')) nm.value = q.get('name'); $('netCode').value = q.get('join'); doJoin(q.get('join')); }   // came back on the host's map
}
initUI({
  settings, known, seed, version: VERSION, profile, onProfile: profileChanged,
  save: saveSettings, apply: applyGraphics,
  onStart: startMatch,
  onTeams: () => {   // the teams chips: tell the room
    net.team = settings.team; net.mode = settings.teams;
    if (net.role === 'host' && !net.started && net.players[0]) { net.players[0].team = settings.team; pushLobby(); lobbyPlayers(net.players); }
    else if (net.role === 'client' && !net.started) netSend({ t: 'team', team: settings.team });
  },
  onNewMap: v => { if (net.role !== 'off') { lobbyStatus('You are in a room: reload the page to leave it before changing the map.'); return; } location.search = '?seed=' + (v === null || v === undefined ? Math.floor(Math.random() * 1e6) : v); },
  onResume: () => { $('pauseMsg').textContent = ''; lockMouse(); },
  onQuit: () => { location.href = location.pathname + '?seed=' + seed; },   // same map, but never back into the old room
});
applyGraphics();
showMenu(true);
initLobby();

// ---------- The games web page's party (Bomb rush/party-adapter.js drives this) ----------
// The party leader launches Bomb Rush: the leader's game hosts a room, everyone else's joins it, and
// they all land in the lobby on the Play clipboard. The leader starts the match by hand.
let partyJoined = false;
function openPlayPanel() {
  const clip = document.querySelector('.clip[data-name="play"]'), b = document.querySelector('[data-panel="play"]');
  if (clip && b && !clip.classList.contains('open')) b.click();
}
const until = (fn, ms, what) => new Promise((res, rej) => {
  const end = Date.now() + ms;
  const t = setInterval(() => { if (fn()) { clearInterval(t); res(); } else if (Date.now() > end) { clearInterval(t); rej(new Error('Bomb Rush timed out ' + what + '.')); } }, 200);
});
window.BombRush = {
  ready: () => true,
  setName(n) { const i = $('netName'); if (i && n && !i.disabled) i.value = String(n).slice(0, 14); },
  async hostRoom() {
    openPlayPanel();
    if (net.role === 'off') doHost();
    await until(() => net.role === 'host' && net.peer && net.peer.open, 30000, 'opening a room');
    return net.code;
  },
  async joinRoom(code) {
    openPlayPanel();
    if (net.role === 'off') { $('netCode').value = String(code); doJoin(code); }
    await until(() => partyJoined, 30000, 'joining the room');
  },
  players: () => net.players.length,
};

// ---------- Main loop ----------
let last = performance.now(), clock = 0, fpsN = 0, fpsT = 0;
function tick(now) {
  requestAnimationFrame(tick);
  const rawDt = (now - last) / 1000; last = now;
  // slow motion: a quarter speed for a second, then back to normal (online only the sound dulls)
  if (slowT > 0) slowT -= Math.min(0.1, rawDt);
  const slow = slowT > 0 ? Math.min(1, slowT / 0.7) : 0;
  const dt = Math.min(0.05, rawDt) * (net.started ? 1 : 1 - slow * 0.72); clock += dt;
  S.muffle(slow * (net.started ? 0.45 : 0.9));
  if (settings.gfx.fps) { fpsN++; fpsT += rawDt; if (fpsT >= 0.5) { setFps(true, Math.round(fpsN / fpsT)); fpsN = 0; fpsT = 0; } }
  const me = chars[0];
  const paused = running && !over && !locked && !net.started;   // an online match never pauses
  if (running && !over && (locked || net.started)) {
    timeLeft -= dt;
    if (CL()) { updatePlayer(me, dt); clientNet(dt); }   // friends: move yourself, mirror the rest
    else {
      if (timeLeft <= 0) endMatch(null);
      updatePlayer(me, dt);
      for (const c of chars) { if (c.isBot) updateBot(c, dt); updateCommon(c, dt); }
      updateHouses(dt, clock);
      spawnParts(dt);
      updateOvertime(dt);
    }
    street.update(dt);   // traffic, the mail truck, neighbours, dumpsters (friends online only mirror it)
    carts.update(dt);    // shopping carts (friends move only the one they push)
    if (me.landed > 0) landKick = Math.min(0.18, me.landed * 0.015);
    if (me.landed > 7) sfx('thud', null, { vol: 0.6 });
    // footsteps (and the cart rattling along)
    if (!me.ghost && me.moving && me.onGround) {
      const st = Math.floor(me.bob / Math.PI);
      if (st !== lastStep) { lastStep = st; sfx('step'); if (me.cart) sfx('rattle'); }
    }
  } else if (running && over) for (const c of chars) if (!c.remote && !c.puppet) move(c, 0, 0, dt);   // the nuke's shockwave still throws everyone about
  else if (!running) street.idle(dt);   // cars and neighbours behind the menu
  ePressed = wantPress = wantDrop = wantPunch = wantJump = wantDetonate = false;
  slotWant = -1; wheelWant = 0; deathKey = 0;
  landKick *= Math.exp(-10 * dt);
  hurtA = Math.max(0, hurtA - dt * 1.6);
  zapA = Math.max(0, zapA - dt * 0.8);
  flashA = Math.max(0, flashA - dt * 0.35);
  gasA = Math.max(0, gasA - dt * 0.9);
  for (const s of MAPD.rareSpots) if (s.beam) s.beam.material.opacity = 0.1 + Math.sin(clock * 2 + s.x) * 0.04;   // rare spots shimmer
  if (running) updateHud(dt);
  if (!paused) {
    if (!CL()) { updateItems(dt); updateBombs(dt); updateRepairs(dt); }
    updateDelayed(dt);
    updateFires(dt);
    updateDebris(dt, G);
    // falling bricks: a rumble for a big collapse, a thud for a few
    if (fallN > 6) sfx('rumble', fallAt, { size: Math.min(3, fallN / 30) }); else if (fallN) sfx('thud', fallAt, { vol: 0.5 });
    fallN = 0;
    // ticking time bombs, beeping land mines, crackling fires
    for (const b of flying) {
      if (b.state !== 'timer' && b.state !== 'mine') continue;
      b.sndT = (b.sndT ?? 0) - dt;
      if (b.sndT <= 0) { b.sndT = b.state === 'timer' ? 0.5 : 1.6; sfx(b.state === 'timer' ? 'tick' : 'beep', b.m.position, { vol: b.state === 'mine' ? 0.5 : 1 }); }
    }
    for (const f of fires) if (Math.random() < dt * 7) sfx('crackle', f);
    // effects
    for (let k = fx.length - 1; k >= 0; k--) {
      const f = fx[k]; f.t += dt; const u = f.t / f.life;
      if (f.type === 'ball') { f.m.scale.setScalar(f.R * (0.4 + u * 1.2)); f.m.material.opacity = 1 - u; if (!f.shock) f.m.material.color.setHSL(0.12 - u * 0.1, 1, 0.7 - u * 0.3); }
      else if (f.type === 'ring') { f.m.scale.setScalar(f.R * (0.5 + u * 3)); f.m.material.opacity = 0.8 * (1 - u); }
      else if (f.type === 'light') { if (ownsLight(f.m, f)) f.m.intensity = (f.I || 60) * (1 - u); }
      else if (f.type === 'spark') { f.v.y -= G * 0.6 * dt; f.m.position.addScaledVector(f.v, dt); f.m.scale.setScalar(Math.max(0.01, 1 - u)); }
      else if (f.type === 'bolt') f.m.material.opacity = 1 - u;
      if (u >= 1) {
        if (f.type === 'light') dropLight(f.m, f);   // pooled: stays in the scene, just goes dark
        else { scene.remove(f.m); if (f.own) { f.m.material.dispose(); if (f.own > 1) f.m.geometry.dispose(); } }
        fx.splice(k, 1);
      }
    }
  }
  if (!paused) for (const c of chars) animChar(c, dt);
  if (H()) hostNet(dt);
  updateMusic(dt);
  // camera, and the sun's shadow box follows you so shadows stay sharp
  if (me) updateCamera(me, dt);
  else {   // slow fly-around behind the menu
    camera.position.set(Math.sin(clock * 0.06) * 72, 40, Math.cos(clock * 0.06) * 72);
    camera.lookAt(0, 0, 0);
  }
  updateSmokeSight(dt);
  S.listen(camera.position, right);   // your ears are where the camera is
  const fp = me ? me.pos : camera.position.clone().multiplyScalar(0.3);
  sun.target.position.set(Math.round(fp.x / 2) * 2, 0, Math.round(fp.z / 2) * 2);
  sun.position.copy(sun.target.position).add(SUN_OFF);
  renderer.clear();
  renderer.render(scene, camera);
  if (me && isFP() && !me.ghost && !(me.ragLie > 0.5)) { updateVM(me, dt); renderer.clearDepth(); renderer.render(vmScene, vmCam); }
}
requestAnimationFrame(tick);
