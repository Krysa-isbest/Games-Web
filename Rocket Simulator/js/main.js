// Rocket Simulator · test range. Part 1 explosions, Part 2 placement, linking and rockets,
// Part 3 saves and advanced settings, Part 4 shop, Part 5 online co-op, Part 6 the base
// (walking, jeeps, the bunker, air deliveries, the tactical map, deaths in the red ring, wind).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import * as P from './physics.js';
import { createWorld, groundHeight, WORLD_R } from './world.js';
import { SmokeSystem } from './fx/smoke.js';
import { Debris, Sparks } from './fx/debris.js';
import { CraterField } from './fx/crater.js';
import { makeShockPass, MAX_SHOCKS } from './fx/shock.js';
import { makeFireball } from './fx/fireball.js';
import { warmBlastFx } from './fx/blastfx.js';
import { Explosion } from './explosion.js';
import { Firework } from './fireworks.js';
import { Rocket, predictFlight, burstHeightFor } from './rocket.js';
import { Bunker } from './bunker.js';
import { Devices, MAX_DEVICES } from './devices.js';
import { buildBase, collide, inBunker, noBuild, noCrater, nearCounter, insideFence, spawnPoint, HAND_REACH } from './base.js';
import { Jeep, Fleet, kindFor, etaFor, useVehicleModels, SEATS, SEAT_NAMES } from './vehicles.js';
import { loadAssets, weather } from './assets.js';
import { Scatter } from './scatter.js';
import { createMap, fmtClock } from './tmap.js';
import { buildModel, poseRocket, ghostOf, useModels } from './models.js';
import { Audio } from './audio.js';
import { itemById, blastItem, ALL_ITEMS, CATALOG } from './catalog.js';
import { createUI, TIME_SCALES } from './ui.js';
import { loadSettings, saveSettings, setSetting, DEFAULTS } from './settings.js';
import { snapshotRange, rebuildRange } from './range.js';
import { Economy, TIERS, isFree, fmtMoney, itemsOfTier } from './economy.js';
import { net, isHost, isClient, online, hostRoom, joinRoom, leaveRoom, send, broadcast, broadcastLossy, sendTo } from './net.js';
import { Crew, CREW_COLORS } from './crew.js';
import { listSaves, readSave, writeSave, renameSave, deleteSave, nextName, exportSave, importSave, fmtPlayed, fmtWhen } from './save.js';

const settings = loadSettings();
const MAX_ACTIVE = 32;
const SHADOW_SIZE = { low: 1024, medium: 2048, high: 4096 };
const TONE = { aces: THREE.ACESFilmicToneMapping, agx: THREE.AgXToneMapping ?? THREE.ACESFilmicToneMapping, reinhard: THREE.ReinhardToneMapping, cineon: THREE.CineonToneMapping };
const pixelRatio = () => Math.min(devicePixelRatio * settings.renderScale, 3);

// ---------- renderer ----------
const canvas = document.getElementById('view');
// logarithmic depth: the view spans 0.25 m to 700 km, a normal depth buffer would flicker far away
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', logarithmicDepthBuffer: true });
renderer.setPixelRatio(pixelRatio());
renderer.setSize(innerWidth, innerHeight, false);
renderer.toneMapping = TONE[settings.toneMapping] || THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.8;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.info.autoReset = false;
renderer.shadowMap.enabled = settings.shadows !== 'off';
renderer.shadowMap.type = settings.shadowSoft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;

const world = createWorld(renderer);
const { scene, camera } = world;
world.sun.castShadow = settings.shadows !== 'off';

const smoke = new SmokeSystem(world, 12000);
smoke.bake(renderer);          // Build D: the puff shapes are baked once instead of computed per pixel
const craters = new CraterField(world);
const debris = new Debris(world, craters, smoke);
const sparks = new Sparks(world);
debris.sparks = sparks;        // burning chunks glow
const devices = new Devices(world);
const audio = new Audio();
// Part 6: the base, the delivery fleet and a jeep for each crew slot
// Build C: the Blender models load first (each one that fails keeps its procedural look)
const A = await loadAssets((n, t) => { const el = document.getElementById('bootLoad'); if (el) el.textContent = `LOADING MODELS ${n}/${t}`; });
useVehicleModels(A);
useModels(A);
const base = buildBase(scene, A, weather);
// rocks and scrub: a crater (and its scorch) clears them, clearing the ground brings them back
const scatter = new Scatter(scene);
for (const k of ['add', 'restore']) {
  const f = craters[k].bind(craters);
  craters[k] = (B, x, z, ...rest) => { const c = f(B, x, z, ...rest); scatter.clearAround(x, z, Math.max((B.craterR || 0) * 2.5, (B.scorchR || 0) * 0.8)); return c; };
}
{ const f = craters.clear.bind(craters); craters.clear = (...a) => { scatter.restore(); return f(...a); }; }
const fleet = new Fleet(scene);
const jeeps = Array.from({ length: 6 }, (_, s) => new Jeep(scene, s));
const wrecks = [];        // burnt jeeps: { obj, t }
// trail embers for willows and burning droplets
sparks.onTrail = (x, y, z, r, g, b) => sparks.spawn({ x, y, z, vx: 0, vy: -0.3, vz: 0, r: r * 0.45, g: g * 0.4, b: b * 0.35, life: 0.6 + Math.random() * 0.5, drag: 2, grav: 1.2, len: 0 });

// pooled point lights: a fixed count, so adding a blast never recompiles shaders
const lights = {
  list: [],
  acquire() { const l = this.list.find(x => !x.userData.used); if (!l) return null; l.userData.used = true; return l; },
  release(l) { if (!l) return; l.userData.used = false; l.intensity = 0; },
};
// Build D: 4, not 6. Every point light costs every lit pixel on screen, even switched off.
for (let i = 0; i < 4; i++) {
  const l = new THREE.PointLight(0xffffff, 0, 0, 2);
  l.userData.used = false;
  scene.add(l);
  lights.list.push(l);
}

// ---------- post ----------
const size = new THREE.Vector2();
renderer.getDrawingBufferSize(size);
const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: settings.aa });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const shockPass = makeShockPass();
composer.addPass(shockPass);
const bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), settings.bloomStrength, settings.bloomRadius, 0.95);
composer.addPass(bloom);
composer.addPass(new OutputPass());

function resize() {
  renderer.setPixelRatio(pixelRatio());
  renderer.setSize(innerWidth, innerHeight, false);
  composer.setPixelRatio(pixelRatio());
  composer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.getDrawingBufferSize(size);
  shockPass.uniforms.uRes.value.copy(size);
}
addEventListener('resize', resize);

// ---------- settings ----------
// Apply every setting to the renderer, post effects, camera, audio and UI. Changes that would
// rebuild something costly (shadow maps, MSAA buffers, shader variants) only run when that value changed.
let applied = {};
function applySettings() {
  const s = settings, was = applied;
  const changed = (k) => was[k] !== s[k];
  // resolution and anti-aliasing
  if (changed('renderScale')) resize();
  if (changed('aa')) {
    for (const t of [composer.renderTarget1, composer.renderTarget2]) { t.samples = s.aa; t.dispose(); }
  }
  // shadows
  const shadowsOn = s.shadows !== 'off';
  let recompile = false;
  if (changed('shadows') || changed('shadowSoft')) {
    if (renderer.shadowMap.enabled !== shadowsOn) recompile = true;
    const type = s.shadowSoft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    if (renderer.shadowMap.type !== type) recompile = true;
    renderer.shadowMap.enabled = shadowsOn;
    renderer.shadowMap.type = type;
    world.sun.castShadow = shadowsOn;
    if (shadowsOn) {
      const n = SHADOW_SIZE[s.shadows] || 2048;
      if (world.sun.shadow.mapSize.x !== n) {
        world.sun.shadow.mapSize.set(n, n);
        if (world.sun.shadow.map) { world.sun.shadow.map.dispose(); world.sun.shadow.map = null; }
      }
    }
  }
  if (changed('shadowDist')) {
    const sc = world.sun.shadow.camera, d = s.shadowDist;
    sc.left = -d; sc.right = d; sc.top = d; sc.bottom = -d;
    sc.updateProjectionMatrix();
  }
  if (recompile) scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => m.needsUpdate = true); });
  // post effects
  bloom.enabled = s.bloom;
  bloom.strength = s.bloomStrength;
  bloom.radius = s.bloomRadius;
  shockPass.enabled = s.distortion;
  world.shared.uRipple.value = s.groundDetail ? 1 : 0;
  // display
  if (camera.fov !== s.fov) { camera.fov = s.fov; camera.updateProjectionMatrix(); }
  const fog = (1 / 190000) * s.haze;
  world.shared.uFogDensity.value = fog;
  scene.fog.density = fog;
  renderer.toneMapping = TONE[s.toneMapping] || THREE.ACESFilmicToneMapping;
  if (!s.autoExposure) exposureAdapt = 1;
  document.body.classList.toggle('no-vignette', !s.vignette);
  document.documentElement.style.setProperty('--ui-scale', s.uiScale);
  ui.setFpsVisible(s.showFps);
  if (!s.showStats) ui.setStats('');
  // audio
  audio.setVolume(s.volume);
  audio.setAmbience(s.ambience);
  applied = { ...s };
}

// ---------- state ----------
let gameTime = 0;
let timeIndex = TIME_SCALES.indexOf(1);
let timeScale = 1;
let lastDetonation = null;
const active = [];       // explosions, fireworks and rockets in flight
const queue = [];        // { at, fn } game-time callbacks (sounds travelling, chain steps)
let selected = itemById('fountain');
let selB = P.makeBlast(blastItem(selected));
const elevById = {};     // launch elevation chosen per rocket type
let tool = 'none';       // §25: what is in your hands: 'none', 'place' (the selected device) or 'det'
let aimed = null;        // device under the crosshair
let lastPlaced = null;
let follow = null;       // rocket the camera follows
let followOn = false;
// the chase camera's orbit around the followed rocket (mouse, wheel), and its smoothed offset
const fOrbit = { yaw: 0, pitch: 0.3, dist: 1 };
let followOff = null;
const _fo = new THREE.Vector3();
// start following a rocket: the drone camera, cut straight to it
function startFollow(r) {
  follow = r;
  followOff = null;
  fOrbit.yaw = 0; fOrbit.pitch = 0.3;
  camMode = 'free';
  ui.setView('drone');
}
let lastRocket = null;
const shakes = [];
let punch = 0;           // Build D: the lens kick when a shock hits (0..1, decays)
let exposureAdapt = 1;
let flashLevel = 0;
let lastObs = null;      // scope data of the newest event at the observer

const sys = {
  world, smoke, debris, sparks, craters, audio, lights, camera, noCrater,
  get quality() { return settings.particles; },
  get fx() { return settings.fx === 'low' ? 0 : settings.fx === 'high' ? 2 : 1; },
  later(delay, fn) { queue.push({ at: gameTime + delay, fn }); },
  onHeard(e, d) {
    audio.blast(d);
    const r = P.observerReport(e.B, d.dist);
    e.obs = { ps: d.ps, td: d.td, at: gameTime, label: e.item.name.toUpperCase() };
    // Build D: a harder hit (stronger shake, and a quick lens punch when the shock arrives)
    const amp = Math.min(1.8, Math.max(0, Math.log10(d.ps * 20 + 1) / 2.4) * 1.3) * settings.shake;
    if (amp > 0.02) shakes.push({ amp, t: 0, dur: 0.35 + d.td * 4 + d.size * 5 });
    if (amp > 0.1) punch = Math.max(punch, Math.min(1, amp * 0.8));
    const cls = r.status === 'LETHAL' || r.status === 'INJURY' ? 'bad' : '';
    ui.log(`SHOCK AT OBSERVER · ${P.fmtPressure(d.ps)} · ${Math.round(r.spl)} dB · ${r.status}`, cls);
  },
};

// ---------- camera ----------
const cam = { yaw: 0, pitch: 0.05, speed: 10 };
camera.position.set(0, 1.7, 0);
const keys = new Set();

// ---------- the player's body (Part 6) ----------
// You are somewhere on the range: on foot or driving your jeep. The camera is your eyes ('body'),
// or a free drone camera ('free': the tower and aerial views, G) while your body stays where it is.
const EYE = 1.7;
const body = { pos: new THREE.Vector3(), yaw: 0, vy: 0, driving: false, seat: 0, dead: false, deadT: 0, speed: 0, bob: 0 };
let camMode = 'body';
// the jeep you drive (or last drove): any jeep of the motor pool nobody else is in; before that, your slot's
let jeepIdx = null;
const myJeep = () => jeeps[jeepIdx ?? (net.slot || 0) % jeeps.length];
// a friend driving jeep i (their pose carries its index)
// v1.4: four seats per jeep. body.driving means "in a jeep" (any seat), body.seat which one; seat 0 drives.
// The seats friends sit in (their pose carries the jeep's index and the seat)
function seatsTaken(i) {
  const s = new Set();
  for (const [sl, p] of remotePose) {
    if (sl === net.slot || ((p[10] | 0) & 3) !== 1 || (p.length > 11 ? p[11] : sl % jeeps.length) !== i) continue;
    s.add(p.length > 12 ? Math.abs(p[12] | 0) % SEATS.length : 0);
  }
  return s;
}
const isDriver = () => body.driving && body.seat === 0;
// the nearest jeep with a free seat
function nearJeep() {
  let best = -1, bd = 3.6;
  jeeps.forEach((j, i) => { const d = j.pos.distanceTo(body.pos); if (d < bd && seatsTaken(i).size < SEATS.length) { bd = d; best = i; } });
  return best;
}
// the seat E gives you in jeep i: the wheel if it is free, otherwise the free seat closest to you
const _sp = new THREE.Vector3();
function pickSeat(i) {
  const taken = seatsTaken(i);
  if (!taken.has(0)) return 0;
  let best = -1, bd = Infinity;
  for (let k = 1; k < SEATS.length; k++) {
    if (taken.has(k)) continue;
    const d = jeeps[i].seat(_sp, k).setY(body.pos.y).distanceTo(body.pos);
    if (d < bd) { bd = d; best = k; }
  }
  return best;
}
const floorAt = (x, z) => craters.heightAt(x, z);
function eyePos(out = new THREE.Vector3()) { return body.driving ? myJeep().seat(out, body.seat) : out.set(body.pos.x, body.pos.y + EYE, body.pos.z); }
// back in the bunker, looking out over the range through the slit
function toSpawn() {
  const s = spawnPoint(net.slot || 0);
  body.pos.set(s.x, floorAt(s.x, s.z), s.z);
  body.vy = 0; body.driving = false; body.seat = 0; body.dead = false;
  cam.yaw = s.yaw; cam.pitch = 0.04;
  camMode = 'body';
  follow = null; followOn = false;
  ui.setView('eyes');
}

function lookAt(target) {
  const d = new THREE.Vector3().subVectors(target, camera.position);
  cam.yaw = Math.atan2(-d.x, -d.z);
  cam.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
}
function forwardFlat() { return new THREE.Vector3(-Math.sin(cam.yaw), 0, -Math.cos(cam.yaw)); }
function viewDir() { return new THREE.Vector3(-Math.sin(cam.yaw) * Math.cos(cam.pitch), Math.sin(cam.pitch), -Math.cos(cam.yaw) * Math.cos(cam.pitch)); }
function setSpeed(v) { cam.speed = Math.min(20000, Math.max(1, v)); ui.setMoveSpeed(cam.speed); }

// What the views and instruments look at: the aimed device, the last placed one, or the ghost
function focus() {
  if (aimed) return { pos: devices.blastPoint(aimed), B: aimed.B, item: aimed.item };
  if (lastPlaced && !lastPlaced.fired) return { pos: devices.blastPoint(lastPlaced), B: lastPlaced.B, item: lastPlaced.item };
  if (ghost.visible) return { pos: ghostBlastPoint(), B: selB, item: selected };
  return null;
}
// views: 'eyes' (your body), 'drone' (free camera from here), 'tower' and 'aerial' (free cameras
// framing the device in focus)
function setView(v) {
  followOn = false; follow = null;
  if (v === 'eyes') { camMode = 'body'; ui.setView('eyes'); return; }
  if (v === 'drone') { camMode = 'free'; ui.setView('drone'); ui.log('DRONE CAMERA · Q/E DOWN/UP · WHEEL SPEED · G BACK TO YOUR EYES', 'ok'); return; }
  const f = focus();
  if (!f) { ui.log('PLACE A DEVICE FIRST', 'bad'); return; }
  camMode = 'free';
  ui.setView(v);
  const B = f.B, tgtP = f.pos;
  const dirFrom = new THREE.Vector3(camera.position.x - tgtP.x, 0, camera.position.z - tgtP.z);
  if (dirFrom.lengthSq() < 1) dirFrom.set(0, 0, 1);
  const dist = Math.hypot(dirFrom.x, dirFrom.z);
  dirFrom.normalize();
  const tall = B.mushroom || f.item.kind === 'firework' ? B.cloudTop : B.fbRmax * 3;
  if (v === 'tower') {
    camera.position.y = groundHeight(camera.position.x, camera.position.z) + Math.max(30, dist * 0.06);
  } else if (v === 'aerial') {
    const d = Math.max(B.yellowR * 1.25, tall * 1.8, 60);
    camera.position.set(tgtP.x + dirFrom.x * d, 0, tgtP.z + dirFrom.z * d);
    camera.position.y = groundHeight(camera.position.x, camera.position.z) + Math.max(tall * 0.4, d * 0.12, 20);
    setSpeed(d * 0.08);
  }
  const tgt = tgtP.clone();
  tgt.y += Math.min(tall * 0.45, Math.hypot(camera.position.x - tgtP.x, camera.position.z - tgtP.z) * 0.35);
  lookAt(tgt);
}

// ---------- the placement ghost and predicted rocket path ----------
let ghost = new THREE.Group();
scene.add(ghost);
const trajGeo = new THREE.BufferGeometry();
trajGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(4096 * 3), 3));
trajGeo.setDrawRange(0, 0);
const traj = new THREE.Line(trajGeo, new THREE.LineDashedMaterial({ color: 0xffb060, dashSize: 4, gapSize: 3, transparent: true, opacity: 0.85, depthTest: false, fog: false }));
traj.frustumCulled = false;
traj.renderOrder = 9;
scene.add(traj);
let ghostFlight = null, ghostKey = '', ghostPoseKey = '', ghostPredT = 0;

function elevOf(item) { return elevById[item.id] ?? item.rocket?.elev ?? 45; }
// The fuse per rocket type, a team setting: impact (a crater) or airburst. Nuclear warheads default to air.
const fuseById = {};
function airFuse(item) { return fuseById[item.id] ?? item.payload?.kind === 'nuclear'; }
function hobOf(item) { return item.kind === 'rocket' && airFuse(item) ? burstHeightFor(item.payload?.yieldKg ?? item.yieldKg) : 0; }
function toggleFuse() {
  if (selected.kind !== 'rocket') { ui.log('THE FUSE IS FOR ROCKETS', 'bad'); return; }
  if (isClient()) { send({ t: 'fuse', id: selected.id, air: !airFuse(selected) }); return; }
  setFuse(selected.id, !airFuse(selected));
}
function setFuse(id, air) {
  fuseById[id] = !!air;
  hostSend({ t: 'fuses', f: { ...fuseById } });
  applyFuses();
  const it = itemById(id);
  if (it) sayAll(`${it.name.toUpperCase()} · FUSE ${air ? `AIRBURST AT ${P.fmtDist(hobOf(it))}` : 'IMPACT'}`, 'ok');
  markDirty();
}
function applyFuses() { ghostKey = ''; showRocketInfo(selected); }
function rebuildGhost() {
  scene.remove(ghost);
  ghost = ghostOf(buildModel(selected));
  ghost.visible = false;
  scene.add(ghost);
  ghostKey = ''; ghostPoseKey = ''; ghostFlight = null;
}
function ghostBlastPoint() { return ghostFlight ? ghostFlight.impact : ghost.position; }
function showTrajectory(flight) {
  if (!flight) { traj.visible = false; return; }
  const a = trajGeo.attributes.position.array;
  const n = Math.min(flight.points.length, 4096);
  const step = Math.ceil(flight.points.length / 4096);
  for (let i = 0, k = 0; i < flight.points.length && k < n; i += step, k++) { const p = flight.points[i]; a[k * 3] = p.x; a[k * 3 + 1] = p.y; a[k * 3 + 2] = p.z; }
  trajGeo.setDrawRange(0, n);
  trajGeo.attributes.position.needsUpdate = true;
  trajGeo.computeBoundingSphere();
  traj.computeLineDistances();
  const len = flight.points[flight.points.length - 1].distanceTo(flight.points[0]);
  traj.material.dashSize = Math.max(1, len / 120); traj.material.gapSize = traj.material.dashSize * 0.7;
  traj.visible = true;
}

function crosshairGround() {
  const ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2(0, 0), camera);
  const o = ray.ray.origin, d = ray.ray.direction;
  if (d.y >= -1e-4) return null;
  let t = (groundHeight(o.x, o.z) - o.y) / d.y;
  for (let i = 0; i < 6; i++) {
    const p = o.clone().addScaledVector(d, t);
    t = (groundHeight(p.x, p.z) - o.y) / d.y;
  }
  if (t < 0 || t > WORLD_R) return null;
  const p = o.clone().addScaledVector(d, t);
  if (Math.hypot(p.x, p.z) > WORLD_R * 0.6) return null;
  p.y = groundHeight(p.x, p.z);
  return p;
}

function updateGhost() {
  const p = tool === 'place' ? crosshairGround() : null;
  ghost.visible = !!p;
  if (!p) { ghostFlight = null; return; }
  ghost.position.copy(p);
  ghost.rotation.y = cam.yaw;
  if (selected.kind === 'rocket') {
    const e = elevOf(selected);
    // re-pose only when the elevation changes; re-predict the path at most ~8 times a second
    const poseKey = `${selected.id}|${e}`;
    if (poseKey !== ghostPoseKey) { ghostPoseKey = poseKey; poseRocket(ghost, selected, e); ghostOf(ghost); ghostKey = ''; }
    const key = `${poseKey}|${Math.round(p.x * 2)}|${Math.round(p.z * 2)}|${cam.yaw.toFixed(2)}`;
    if (key !== ghostKey && (realTime - ghostPredT > 0.12 || !ghostFlight || ghostKey === '')) {
      ghostKey = key;
      ghostPredT = realTime;
      ghostFlight = predictFlight(selected.rocket, p, cam.yaw, e, hobOf(selected));
      ui.setRocketInfo({ elev: e, range: Math.hypot(ghostFlight.impact.x - p.x, ghostFlight.impact.z - p.z), apex: ghostFlight.apex - p.y, time: ghostFlight.time, hob: hobOf(selected) });
    }
  } else ghostFlight = null;
}

// ---------- placing, linking, firing ----------
function select(it) {
  selected = it;
  selB = P.makeBlast(blastItem(it));
  ui.setSelected(it, selB);
  showRocketInfo(it);
  rebuildGhost();
}
// range, apex and flight time from the rocket's own flight model (from flat ground)
function showRocketInfo(it) {
  if (it.kind !== 'rocket') { ui.setRocketInfo(null); return; }
  const f = predictFlight(it.rocket, new THREE.Vector3(), 0, elevOf(it), hobOf(it));
  ui.setRocketInfo({ elev: elevOf(it), range: Math.hypot(f.impact.x, f.impact.z), apex: f.apex, time: f.time, hob: hobOf(it) });
}
function setTool(t) { tool = t; ui.setTool(t); document.body.classList.toggle('hand', t !== 'none'); if (t === 'place') tutStep('take'); }
// §25 (clean screen): 1 / 2 take the device / the detonator, the same key again puts it away. Putting a
// device down empties your hands. Empty hands: no ghost, no rings, no chain panel, no LAUNCH button.
function take(t) { setTool(tool === t ? 'none' : t); }
let toldTake = false;
function putAway() {
  if (tool !== 'place') return;
  setTool('none');
  if (!toldTake) { toldTake = true; ui.log('PUT DOWN · YOUR HANDS ARE EMPTY · 1 TAKES ANOTHER', 'ok'); }
}
// §25: the panels (ordnance list, chain, the bottom bar) show only while Tab is held ('tab'), or after a
// click on the crate ('crate': until something is picked, Esc, or a click back into the range), with the
// cursor free to click them
let peek = null;
function startPeek(src) {
  peek = src;
  document.body.classList.add('peek');
  if (isLocked()) document.exitPointerLock();
}
function endPeek(relock) {
  if (!peek) return;
  peek = null;
  document.body.classList.remove('peek');
  // the browser may refuse (no recent key or click): then the "click to resume" hint stays up
  if (relock && booted && !anyModal() && !station && !osOn && !tmap.isOpen()) canvas.requestPointerLock?.()?.catch?.(() => {});
}

// The host (or a solo player) puts a device down: from the team stock, or bought on the spot.
// Everyone else is told with the device's id, so all screens name it the same.
// opts.prepaid: an air delivery, already taken from the stock when it was ordered
// opts.canBuy: buy one on the spot when the stock is empty (by hand you only carry what is in stock)
function placeDevice(item, p, yaw, elev, by = 0, ahead = 0, opts = {}) {
  const t = opts.prepaid ? {} : eco.take(item, !!opts.canBuy);
  if (t.error) return { error: t.error };
  const dev = devices.place(item, p, yaw, elev);
  if (!dev) { eco.giveBack(item); return { error: `THE RANGE IS FULL (${MAX_DEVICES} DEVICES)${opts.prepaid ? ' · BACK IN STOCK' : ''}` }; }
  hostSend({ t: 'placed', id: dev.id, item: item.id, x: p.x, y: p.y, z: p.z, yaw, elev, by, bought: t.bought || 0, ahead });
  return { dev, bought: t.bought };
}
const NO_GO = 'NO-GO · NOTHING IS PUT DOWN IN THE BASE OR NEXT TO THE BUNKER';
// is a spot close enough to put the device down by hand?
const inReach = (p) => !body.dead && Math.hypot(p.x - body.pos.x, p.z - body.pos.z) <= HAND_REACH;

// Air delivery: a helicopter (or a cargo plane far out) flies the device from the base to (x, z).
// The device is taken from the stock now (or bought), and appears on the range when it is set down.
let nextFlight = 1;
function orderAt(x, z, yaw, item = selected, elev = elevOf(item)) {
  audio.start();
  if (isClient()) { send({ t: 'order', item: item.id, x, z, yaw, elev }); return; }
  orderDelivery(item, x, z, yaw, elev, net.slot);
}
function orderDelivery(item, x, z, yaw, elev, by) {
  if (Math.hypot(x, z) > WORLD_R * 0.6) { tell(by, 'OUTSIDE THE RANGE', 'bad', true); return; }
  if (noBuild(x, z)) { tell(by, NO_GO, 'bad', true); return; }
  // instant delivery (the default; the host's setting): it is on the ground at once
  if (settings.instantDelivery) {
    const r = placeDevice(item, new THREE.Vector3(x, groundHeight(x, z), z), yaw, elev, by, 0, { canBuy: false });
    if (r.error) { tell(by, r.error, 'bad', true); return; }
    tell(by, `DELIVERED · ${item.name.toUpperCase()} IS ON THE GROUND`, 'ok');
    if (by === net.slot) { audio.ui('radio'); placedByMe(r.dev, r.bought); }
    else sendTo(by, { t: 'radio' });
    return;
  }
  const kind = kindFor(x, z);
  const busy = fleet.canOrder(kind);
  if (busy) { tell(by, `${busy.error} · NEXT IN ${fmtClock(busy.wait)}`, 'bad', true); return; }
  if (devices.list.filter(d => !d.fired).length + fleet.pending().length >= MAX_DEVICES) { tell(by, `THE RANGE IS FULL (${MAX_DEVICES} DEVICES)`, 'bad', true); return; }
  // v1.5: placing never buys; only what is in the team stock can be flown out
  const t = eco.take(item, false);
  if (t.error) { tell(by, t.error, 'bad', true); return; }
  const spec = { id: nextFlight++, kind, item: item.id, x, z, yaw, elev, by, pad: kind === 'heli' ? fleet.freePad() : -1 };
  const d = fleet.start(spec);
  hostSend({ t: 'fly', ...spec });
  const bought = t.bought ? ` · BOUGHT −${fmtMoney(t.bought)}` : '';
  tell(by, `${kind === 'heli' ? 'HELICOPTER ' + (d.pad + 1) : 'CARGO PLANE'} OUT · ${item.name.toUpperCase()} · ON THE GROUND IN ${fmtClock(d.plan.dropT)}${bought}`, 'ok');
  if (by === net.slot) { audio.ui('radio'); if (t.bought) ui.floatText(innerWidth / 2, innerHeight / 2 - 50, '−' + fmtMoney(t.bought), 'spend'); }
  else sendTo(by, { t: 'radio' });
}
// the host: an aircraft set its load down
function onFleetEvent(ev) {
  if (ev.type !== 'drop') return;
  const d = ev.d, item = itemById(d.item);
  if (!item) return;
  const p = new THREE.Vector3(d.x, groundHeight(d.x, d.z), d.z);
  hostSend({ t: 'drop', id: d.id });
  const r = placeDevice(item, p, d.yaw, d.elev, d.by, 0, { prepaid: true });
  if (r.error) { tell(d.by, r.error, 'bad', true); return; }
  if (d.by === net.slot) placedByMe(r.dev, 0);
  tell(d.by, `DELIVERED · ${item.name.toUpperCase()} · ${P.fmtDist(Math.hypot(d.x, d.z))} FROM THE BUNKER`, 'ok');
}
function placedByMe(dev, bought) {
  if (bought) {
    ui.log(`BOUGHT ${dev.item.name.toUpperCase()} · −${fmtMoney(bought)}`);
    ui.floatText(innerWidth / 2, innerHeight / 2 - 50, '−' + fmtMoney(bought), 'spend');
  }
  lastPlaced = dev;
  ui.setArmed(true);
  if (!active.length) ui.setRange('armed');
  tutStep('place');
}
// ahead: a note for the log once the host has placed it. Close to you: by hand; further: by air.
function placeAt(p, ahead) {
  audio.start();
  if (body.dead) return null;
  if (noBuild(p.x, p.z)) { ui.log(NO_GO, 'bad'); audio.ui('deny'); return null; }
  if (!inReach(p)) { orderAt(p.x, p.z, cam.yaw); putAway(); return null; }
  if (isClient()) {
    send({ t: 'place', item: selected.id, x: p.x, y: p.y, z: p.z, yaw: cam.yaw, elev: elevOf(selected), ahead });
    putAway();
    return null;
  }
  const r = placeDevice(selected, p, cam.yaw, elevOf(selected), net.slot);
  if (r.error) { ui.log(r.error, 'bad'); audio.ui('deny'); return null; }
  placedByMe(r.dev, r.bought);
  putAway();
  return r.dev;
}
function recommendedDistance(B, item) {
  if (item.kind === 'rocket') return 12 + item.rocket.len * 2;
  if (item.kind === 'firework') return item.fw === 'fountain' ? 18 : item.fw === 'cake' ? 60 : (item.burstHeight || 60) * 1.3;
  let d = Math.max(B.yellowR * 1.15, B.fbRmax * 5, 10);
  if (B.mushroom) d = Math.max(d, B.cloudTop * 1.3);
  return d;
}
function placeAhead() {
  const d = recommendedDistance(selB, selected);
  const f = forwardFlat();
  const p = new THREE.Vector3(camera.position.x + f.x * d, 0, camera.position.z + f.z * d);
  p.y = groundHeight(p.x, p.z);
  if (selected.kind !== 'rocket' && eco.unlocked(selected) && camMode === 'free') setSpeed(Math.max(8, d * 0.06));
  const dev = placeAt(p, d);
  if (dev) logAhead(dev, d);
}
function logAhead(dev, d) {
  const where = dev.flight ? `, IMPACT ${P.fmtDist(Math.hypot(dev.flight.impact.x - dev.pos.x, dev.flight.impact.z - dev.pos.z))} DOWNRANGE` : '';
  ui.log(`${dev.item.name.toUpperCase()} PLACED ${P.fmtDist(d)} AHEAD${where}`, 'ok');
}

// Too many at once: the oldest blast or firework is cut short. A rocket in flight is never dropped
// (that left warheads that never went off); with only rockets in the air the list may run over.
function addActive(e) {
  while (active.length >= MAX_ACTIVE) {
    const i = active.findIndex(a => !(a instanceof Rocket) && a !== e);
    if (i < 0) break;
    active[i].dispose();
    active.splice(i, 1);
  }
  e.t0 = gameTime;
  active.push(e);
  ui.setRange('hot');
}
function blastAt(item, pos) {
  const e = new Explosion(sys, item, pos);
  e.hit = new Set();
  addActive(e);
  lastDetonation = gameTime;
  markDirty(); // the first blast gives a new range its save slot
  return e;
}

// One device goes: rockets launch, fireworks start, everything else explodes in place.
// On the host this is also sent to everyone, who run the same device locally (the blast, the crater,
// a rocket's flight: the flight model is deterministic, so it lands in the same spot on every screen).
// hob: the airburst height the host launched it with (online every screen uses the host's fuse)
function activate(dev, hob = hobOf(dev.item)) {
  if (dev.fired) return;
  const item = dev.item;
  // the Tsar Bomba is the ending: the host counts it down first (everyone sees the countdown)
  if (item.id === TSAR_ID && !dev.tsarGo && !isClient()) { dev.tsarGo = true; tsarCountdown(dev); return; }
  hostSend({ t: 'act', id: dev.id, hob });
  if (item.kind === 'rocket') {
    const body = dev.model.userData.body;
    scene.attach(body);
    const r = new Rocket(sys, item, dev.pos, dev.yaw, dev.elev, body, (p) => {
      const air = hob > 0 && p.y - groundHeight(p.x, p.z) > 1;
      const e = blastAt(air ? { ...blastItem(item), burstHeight: p.y - groundHeight(p.x, p.z) } : blastItem(item), p);
      pay(dev, item, p, { range: Math.hypot(p.x - dev.pos.x, p.z - dev.pos.z) }, air ? e.B : null);
      ui.log(`${air ? 'AIRBURST' : 'IMPACT'} · ${item.name.toUpperCase()} · ${P.fmtYield(item.yieldKg)} · ${P.fmtDist(camera.position.distanceTo(p))} FROM YOU`);
      // the chase camera ends: pull back to a safe watching distance along the way it looked, then watch the blast
      if (follow === r) {
        follow = null;
        const back = (followOff || new THREE.Vector3(0, 0.3, 1)).clone().setY(0);
        if (back.lengthSq() < 1e-4) back.set(0, 0, 1);
        back.normalize();
        const R = Math.max(40, e.B.fbRmax * 10, e.B.yellowR * 0.6);
        camera.position.copy(p).addScaledVector(back, R).add(new THREE.Vector3(0, Math.max(12, e.B.fbRmax * 3), 0));
        lookAt(p.clone().add(new THREE.Vector3(0, e.B.fbRmax, 0)));
      }
    }, hob);
    addActive(r);
    lastRocket = r;
    if (followOn && !body.dead && !tsar.on) startFollow(r);
    devices.spend(dev, true);
    ui.log(`LAUNCH · ${item.name.toUpperCase()}`);
  } else if (item.kind === 'firework') {
    const fw = new Firework(sys, item, dev.pos.clone());
    addActive(fw);
    devices.spend(dev, true);
    lastDetonation = gameTime;
    markDirty();
    pay(dev, item, dev.pos.clone().add(new THREE.Vector3(0, item.burstHeight || 8, 0)));
  } else {
    const e = blastAt(item, dev.pos.clone());
    if (item.id === TSAR_ID) tsarBlast(e);
    devices.spend(dev, false);
    pay(dev, item, dev.pos);
    ui.log(`DETONATION · ${item.name.toUpperCase()} · ${P.fmtYield(item.yieldKg)}`);
    const B = dev.B;
    if (B.mushroom && B.riseTau > 60 && timeScale <= 1) ui.log(`CLOUD RISES FOR ~${Math.round(B.riseTau * 2 / 60)} MIN · USE TIME ▸ TO FAST-FORWARD`, 'ok');
  }
}

// Fire a whole link group: each step after its own delay
function fireGroup(gi) {
  const g = devices.groups[gi];
  const steps = g.slots.filter(s => !s.dev.fired && !s.dev.pending);
  if (!steps.length) return false;
  let t = 0;
  // chain size and variety are paid as a bonus on every device of the chain
  const chain = { n: steps.length, kinds: new Set(steps.map(s => s.dev.item.id)).size };
  steps.forEach((s, k) => {
    if (k > 0) t += s.delay;
    s.dev.pending = true;
    s.dev.chain = chain;
    sys.later(t, () => activate(s.dev));
  });
  hostSend({ t: 'armed', ids: steps.map(s => s.dev.id) });
  sayAll(`CHAIN ${g.name} · ${steps.length} DEVICE${steps.length > 1 ? 'S' : ''} · ${t.toFixed(1)} s`, 'ok');
  return true;
}
// Launch: the group, or (with an empty group) the last device placed. Clients ask the host.
// gi, lastId: whose group and whose last device (a client's, when the host runs it for them)
function fireCurrent(gi = devices.current, lastId = lastPlaced?.id, by = net.slot) {
  audio.start();
  if (by === net.slot) tutStep('fire');
  if (isClient()) { send({ t: 'fire', g: gi, last: lastId ?? null }); return; }
  if (fireGroup(gi)) return;
  const last = lastId != null ? devices.byId(lastId) : null;
  const d = (last && !last.fired && !last.pending) ? last : [...devices.list].reverse().find(x => !x.fired && !x.pending);
  if (d) { d.pending = true; activate(d); return; }
  tell(by, 'NOTHING TO FIRE · PLACE A DEVICE FIRST (1, LEFT CLICK)', 'bad');
}
// Left click on a device with the detonator: its group, or just that device
function fireAt(dev, by = net.slot) {
  audio.start();
  if (by === net.slot) tutStep('fire');
  if (isClient()) { send({ t: 'fireat', id: dev.id }); return; }
  if (dev.pending) { tell(by, 'ALREADY ARMED', 'bad'); return; }
  const g = devices.groupOf(dev);
  if (g) fireGroup(g.i);
  else { dev.pending = true; activate(dev); }
}

function pickUp() {
  if (!aimed) { ui.log('AIM AT A DEVICE TO PICK IT UP', 'bad'); return; }
  const it = aimed.item, ok = !aimed.fired && !aimed.pending;
  if (isClient()) send({ t: 'pickup', id: aimed.id });
  else pickUpDevice(aimed, net.slot);
  // §25: what you pick up is in your hands, ready to set down somewhere else
  if (ok && eco.unlocked(it)) { select(it); setTool('place'); }
}
function pickUpDevice(dev, by) {
  if (dev.fired) { tell(by, 'SPENT · NOTHING LEFT TO PICK UP', 'bad'); return; }
  if (dev.pending) { tell(by, 'TOO LATE · IT IS ARMED', 'bad'); return; }
  tell(by, `PICKED UP ${dev.item.name.toUpperCase()}${isFree(dev.item) || eco.sandbox ? '' : ' · BACK IN STOCK'}`, 'ok');
  removeDevice(dev);
  eco.giveBack(dev.item);
}
// a device leaves the range without going off (picked up, or wrecked by another blast)
function removeDevice(dev) {
  if (lastPlaced === dev) lastPlaced = null;
  if (aimed === dev) aimed = null;
  devices.remove(dev);
  dev.fired = true; // a chain step still queued for it finds it gone
  hostSend({ t: 'removed', id: dev.id });
}

// The shock front reaches other devices: explosives detonate, fuel ignites, fireworks go off,
// nuclear warheads break apart without a nuclear yield.
function sympathetic() {
  for (const e of active) {
    if (!(e instanceof Explosion) || !e.hit) continue;
    for (const d of [...devices.list]) {
      if (d.fired || e.hit.has(d.id)) continue;
      const dist = d.pos.distanceTo(e.pos);
      if (e.shockR < dist) continue;
      e.hit.add(d.id);
      const ps = P.overpressureAt(e.B, dist);
      const inFire = dist < e.B.fbRmax * 0.9;
      const kind = d.item.kind === 'rocket' ? d.item.payload.kind : d.item.kind;
      const name = d.item.name.toUpperCase();
      if (kind === 'nuclear') {
        if (ps > 150 || inFire) {
          removeDevice(d);
          const v = eco.salvage(d.item);
          sayAll(`${name} DESTROYED · NO NUCLEAR YIELD${v ? ' · SALVAGE +' + fmtMoney(v) : ''}`, 'bad');
        }
        continue;
      }
      const limit = kind === 'he' ? 300 : kind === 'fuel' ? 40 : 15;
      if (ps > limit || inFire) {
        // set off by another blast: a chain reaction (unless it was already due to fire in a chain)
        if (!d.pending) d.sym = true;
        d.pending = true;
        sayAll(`SYMPATHETIC DETONATION · ${name}`, 'bad');
        sys.later(0.002 + Math.random() * 0.01, () => {
          if (d.fired) return;
          if (d.item.kind === 'rocket') { railBlast(d); hostSend({ t: 'rail', id: d.id }); pay(d, d.item, d.pos); }
          else activate(d);
        });
      }
    }
  }
}

// a rocket set off on its rail: the warhead goes where it stands
function railBlast(d) { blastAt(blastItem(d.item), d.pos.clone()); devices.spend(d, false); }

// FULL RESET (hold the button, or Shift+X twice): clients ask the host, the host clears for everyone
let resetArm = -1;
function requestClear() {
  if (isClient()) { send({ t: 'clear' }); return; }
  clearRange();
  hostSend({ t: 'clear' });
}
function fullResetKey() {
  if (realTime - resetArm < 3) { resetArm = -1; requestClear(); return; }
  resetArm = realTime;
  ui.log('FULL RESET? PRESS SHIFT+X AGAIN · DEVICES GO BACK TO STOCK', 'bad');
}
// X / RESET GROUND: craters, scorch, debris, smoke, wrecks and spent launchers go; waiting devices
// and rockets in the air stay. The host resets for everyone.
function requestGround() {
  if (isClient()) { send({ t: 'ground' }); return; }
  resetGround();
  hostSend({ t: 'ground' });
}
function resetGround() {
  for (let i = active.length - 1; i >= 0; i--) if (!(active[i] instanceof Rocket)) { active[i].dispose(); active.splice(i, 1); }
  for (const w of wrecks) scene.remove(w.obj);
  wrecks.length = 0;
  devices.dropSpent();
  craters.clear(); debris.clear(); smoke.clear(); sparks.clear();
  lastObs = null; shakes.length = 0;
  if (!active.length) ui.setRange(devices.list.length ? 'armed' : 'clear');
  ui.log('GROUND RESET', 'ok');
}
// keepFlights: aircraft out on a delivery fly home empty (instead of vanishing)
function clearRange(quiet, keepFlights = !quiet) {
  for (const e of active) e.dispose();
  active.length = 0;
  queue.length = 0;
  // devices that never went off go back to the stock (not when a save or a new range replaces the range)
  if (!quiet) for (const d of devices.list) if (!d.fired) eco.giveBack(d.item);
  if (keepFlights) {
    for (const d of fleet.list) if (!d.dropped && !d.cancelled) { const it = itemById(d.item); if (!quiet && it) eco.giveBack(it); fleet.cancel(d); }
  } else fleet.clear();
  for (const w of wrecks) scene.remove(w.obj);
  wrecks.length = 0;
  devices.clearAll();
  craters.clear(); debris.clear(); smoke.clear(); sparks.clear();
  lastObs = null; lastPlaced = null; aimed = null; follow = null; lastRocket = null; lastDetonation = null;
  shakes.length = 0;
  ui.setRange('clear');
  ui.setArmed(false);
  if (!quiet) ui.log('FULL RESET · THE RANGE IS AS NEW', 'ok');
}
// time is shared online: clients ask, the host sets it for everyone
function setTimeIndex(i) {
  if (isClient()) { send({ t: 'time', i }); return; }
  applyTime(i);
  hostSend({ t: 'time', i: timeIndex });
}
function applyTime(i) {
  timeIndex = Math.max(0, Math.min(TIME_SCALES.length - 1, i));
  timeScale = TIME_SCALES[timeIndex];
  audio.rate = Math.min(1, Math.max(0.35, timeScale || 1));
  ui.setTime(timeIndex);
}

// ---------- economy ----------
// One team bank (Part 5: the host owns it). Every change shows in the UI and is saved a moment later.
let eco = null;
let ecoDirty = false, groupsDirty = false;
let readyTold = -1;     // the tier whose "ready to clear" was already announced
function useEconomy(state) {
  eco = new Economy(state);
  // the host's bank is the real one: it is saved, and sent to everyone (once per frame at most)
  eco.onChange = () => { ui.refreshEconomy(); if (!isClient()) { markDirty(); ecoDirty = true; } };
  readyTold = -1;
}
useEconomy(Economy.fresh('career'));

// A test was carried out: pay it, float the money from the blast, and gather a report card.
// Payouts close together (a chain) are summed into one report.
let payAcc = null;
const _pv = new THREE.Vector3();
// Bover: the blast as it really went off (an airburst), when it differs from the device's own
function pay(dev, item, pos, extra = {}, Bover = null) {
  if (isClient()) return; // the host pays, and sends the payout to everyone
  const B = Bover || dev?.B || P.makeBlast(blastItem(item));
  // every player on the range counts: anyone in the yellow ring earns the front-row bonus; anyone
  // in the red ring earns nothing (and is killed when the shock gets there, on their own screen).
  // The bunker shelters: watching from it close up earns the bunker bonus (full inside the yellow
  // ring, fading out at three times its radius).
  let zone = null, lethal = false, bunker = 0;
  for (const [, p] of crewSpots()) {
    const d = p.distanceTo(pos);
    if (inBunker(p)) { bunker = Math.max(bunker, Math.min(1, Math.max(0, 1.5 - d / (2 * B.yellowR)))); continue; }
    if (d < B.redR) lethal = true;
    else if (d < B.yellowR) zone = 'front';
  }
  if (!zone && lethal) zone = 'lethal';
  const r = eco.record(item, { chainN: dev?.chain?.n || 1, kinds: dev?.chain?.kinds || 1, sym: !!dev?.sym, zone, bunker, ...extra });
  if (r.sandbox) return;
  const ev = { t: 'pay', x: pos.x, y: pos.y + Math.min(B.fbRmax * 1.5, 400), z: pos.z, total: r.total, lines: r.lines, name: item.name, rec: r.record };
  hostSend(ev);
  showPay(ev);
}
// a payout on screen: money floats up from the blast, and the lines go to the report card
function showPay(r) {
  if (r.total > 0) {
    tutStep('pay');
    _pv.set(r.x, r.y, r.z).project(camera);
    const behind = _pv.z > 1;
    const sx = behind ? innerWidth / 2 : (_pv.x * 0.5 + 0.5) * innerWidth, sy = behind ? innerHeight * 0.3 : (-_pv.y * 0.5 + 0.5) * innerHeight;
    ui.floatText(sx, sy, '+' + fmtMoney(r.total), r.total >= 100000 ? 'big' : '');
    audio.ui('cash');
  }
  const item = { name: r.name };
  const a = payAcc || (payAcc = { lines: new Map(), total: 0, n: 0, names: new Map(), stamp: null, last: 0 });
  for (const l of r.lines) {
    const key = l.label.replace(/ · REPEAT.*$/, '').replace(/^DOWNRANGE.*/, 'DOWNRANGE BONUS');
    const e = a.lines.get(key) || { label: key, amount: 0, cls: l.cls };
    e.amount += l.amount;
    a.lines.set(key, e);
  }
  a.total += r.total;
  a.n++;
  a.names.set(item.name, (a.names.get(item.name) || 0) + 1);
  if (r.record) a.stamp = 'NEW RECORD';
  else if (!a.stamp && r.lines.some(l => l.cls === 'gold')) a.stamp = 'FIRST TEST';
  a.last = realTime;
}
// called every frame: show the gathered report once the payouts have stopped for a moment
function flushReport() {
  if (payAcc && realTime - payAcc.last > 1.4) {
    const a = payAcc;
    payAcc = null;
    const names = [...a.names].map(([n, k]) => (k > 1 ? k + '× ' : '') + n).join(', ');
    ui.showReport({ title: a.n > 1 ? `TEST REPORT · ${a.n} DEVICES` : 'TEST REPORT', sub: names, lines: [...a.lines.values()], total: a.total, stamp: a.stamp });
  }
  // tell once when the next tier can be cleared
  const n = eco.nextTier();
  if (n && n.ok && readyTold !== n.t) {
    readyTold = n.t;
    ui.log(`TIER ${n.t} · ${n.name.toUpperCase()} IS READY TO CLEAR AT THE QUARTERMASTER`, 'ok');
  }
}
// no softlock: a broke team with nothing to fire gets emergency funding (the free kit always works too)
let grantTimer = 0;
function checkGrant(dtReal) {
  grantTimer += dtReal;
  if (grantTimer < 2) return;
  grantTimer = 0;
  const paidOnRange = devices.list.some(d => !d.fired && !isFree(d.item)) || active.some(e => e instanceof Rocket && !e.done)
    || fleet.list.some(d => !d.dropped && !d.cancelled && !isFree(itemById(d.item) || {}));
  const v = eco.checkGrant(played, paidOnRange);
  if (v) {
    sayAll(`EMERGENCY FUNDING · +${fmtMoney(v)} · THE FREE KIT IS ALWAYS AVAILABLE TOO`, 'ok');
    ui.floatText(innerWidth / 2, innerHeight * 0.3, '+' + fmtMoney(v));
  }
}
function unlockTier(by = net.slot) {
  if (isClient()) { send({ t: 'unlock' }); return; }
  const r = eco.unlock();
  if (r.error) { tell(by, r.error, 'bad', true); return; }
  const ev = { t: 'tier', tier: r.tier, fee: r.fee };
  hostSend(ev);
  showTier(ev);
}
function showTier(ev) {
  const items = itemsOfTier(ev.tier).map(i => i.name).join(' · ');
  ui.banner('CLEARANCE GRANTED', `TIER ${ev.tier} · ${TIERS[ev.tier].name.toUpperCase()}`, items);
  ui.log(`TIER ${ev.tier} CLEARED · −${fmtMoney(ev.fee)}`, 'ok');
  audio.start();
  audio.ui('tier');
}

// ---------- wind (Part 6) ----------
// A steady westerly that shifts now and then (the host decides). Smoke, dust and fallout drift with it,
// the windsock at the helipads shows it, and the tactical map draws it.
const PREVAILING = Math.atan2(0.25, 1);
const windState = { a: PREVAILING, s: 4.5, ta: PREVAILING, ts: 4.5 };
let windTimer = 0, windShift = 150;
function setWind(w, fromHost = false) {
  if (!w || ![w.a, w.s].every(Number.isFinite)) Object.assign(windState, { a: PREVAILING, s: 4.5, ta: PREVAILING, ts: 4.5 });
  else {
    const off = Math.abs(Math.atan2(Math.sin(w.a - windState.a), Math.cos(w.a - windState.a))) > 0.4 || Math.abs(w.s - windState.s) > 2;
    if (!fromHost || off) { windState.a = w.a; windState.s = Math.max(0, w.s); }
    windState.ta = Number.isFinite(w.ta) ? w.ta : w.a;
    windState.ts = Number.isFinite(w.ts) ? Math.max(0, w.ts) : windState.s;
  }
  applyWind();
}
function applyWind() { world.wind.dir.set(Math.cos(windState.a), Math.sin(windState.a)); world.wind.speed = windState.s; }
function tickWind(dt) {
  if (!isClient()) {
    windShift -= dt;
    if (windShift <= 0) {
      windShift = 120 + Math.random() * 240;
      windState.ta = PREVAILING + (Math.random() * 2 - 1) * 0.8;
      windState.ts = 1.5 + Math.random() * 8;
    }
  }
  const k = Math.min(1, dt / 90);
  windState.a += Math.atan2(Math.sin(windState.ta - windState.a), Math.cos(windState.ta - windState.a)) * k;
  windState.s += (windState.ts - windState.s) * k;
  applyWind();
}

// ---------- the Quartermaster and the tactical map ----------
// the shop opens at the counter (anywhere in a sandbox, where everything is free anyway)
function tryShop(tier) {
  if (eco.sandbox || (!body.dead && !body.driving && nearCounter(body.pos))) return ui.openShop(tier);
  ui.log('THE QUARTERMASTER IS IN THE BASE · WALK UP TO THE COUNTER (M: MAP)', 'bad');
  audio.ui('deny');
  return false;
}
let tmap = null;   // created once the UI exists (below)
function openMap() {
  if (!tmap || tmap.isOpen()) return;
  document.querySelectorAll('.modal').forEach(m => m.classList.add('hidden'));
  if (isLocked()) document.exitPointerLock();
  keys.clear();
  tmap.open();
  document.body.classList.add('map-open');
}
function closeMap() {
  if (!tmap || !tmap.isOpen()) return;
  tmap.close();
  deploy = null;
  $id('tmDeploy').classList.add('hidden');
  document.body.classList.remove('map-open');
  if (booted) canvas.requestPointerLock?.();
}

// ---------- saves ----------
// A save is the range as it stands: devices waiting to fire (with their chains and delays),
// the craters and scorch marks, the camera, what is selected, and the team economy.
// Blasts in progress are not saved.
let activeId = null;      // the slot this session saves into (null until the first save)
let activeName = null;
let played = 0;           // real seconds on this range
let saveDirty = false, saveTimer = 0, autoTimer = 0;

function serialize() {
  const r = (v) => Math.round(v * 1000) / 1000;
  return {
    played: Math.round(played),
    camera: { x: r(camera.position.x), y: r(camera.position.y), z: r(camera.position.z), yaw: r(cam.yaw), pitch: r(cam.pitch), speed: r(cam.speed) },
    selected: selected.id,
    elev: { ...elevById },
    fuse: { ...fuseById },
    tool,
    ...snapshotRange(devices, craters),
    progress: eco.toJSON(),
    // Part 6: where you are, your jeep, the weather, and orders still in the air (they arrive on load)
    body: { x: r(body.pos.x), z: r(body.pos.z), yaw: r(cam.yaw), pitch: r(cam.pitch), driving: body.driving && !body.dead },
    jeep: { x: r(myJeep().pos.x), z: r(myJeep().pos.z), yaw: r(myJeep().yaw) },
    wind: { a: r(windState.a), s: r(windState.s), ta: r(windState.ta), ts: r(windState.ts) },
    deliveries: fleet.pending(),
    tut: tut ? { done: [...tut.done], off: tut.off } : null,
  };
}

// Rebuild the range from a save. Unknown items (from a newer catalog) are skipped, not fatal.
function restore(d) {
  clearRange(true);
  // Part 3 saves had no economy: they were free play, so they open as a sandbox
  const legacy = !(d.progress && Number.isFinite(d.progress.money));
  useEconomy(legacy ? Economy.fresh('sandbox') : d.progress);
  ui.refreshEconomy();
  if (legacy && booted) ui.log('A SAVE FROM BEFORE THE SHOP · OPENED AS A SANDBOX', 'ok');
  Object.keys(elevById).forEach(k => delete elevById[k]);
  Object.assign(elevById, d.elev || {});
  Object.keys(fuseById).forEach(k => delete fuseById[k]);
  for (const [k, v] of Object.entries(d.fuse || {})) if (typeof v === 'boolean') fuseById[k] = v;
  const made = rebuildRange(devices, craters, d);
  // orders that were still in the air when the range was saved have arrived
  for (const o of Array.isArray(d.deliveries) ? d.deliveries : []) {
    const it = itemById(o.item);
    if (!it || ![o.x, o.z].every(Number.isFinite) || noBuild(o.x, o.z)) continue;
    made.push(devices.place(it, new THREE.Vector3(o.x, groundHeight(o.x, o.z), o.z), +o.yaw || 0, Number.isFinite(o.elev) ? o.elev : (it.rocket?.elev ?? 45)));
  }
  lastPlaced = made.filter(Boolean).pop() || null;
  if (d.camera && [d.camera.x, d.camera.y, d.camera.z].every(Number.isFinite)) {
    camera.position.set(d.camera.x, d.camera.y, d.camera.z);
    setSpeed(d.camera.speed || 10);
  }
  // you, your jeep and the wind (saves from before the base start in the bunker)
  for (const j of jeeps) j.reset();
  toSpawn();
  if (d.jeep && [d.jeep.x, d.jeep.z].every(Number.isFinite) && Math.hypot(d.jeep.x, d.jeep.z) < WORLD_R * 0.6) {
    const j = myJeep();
    j.pos.set(d.jeep.x, floorAt(d.jeep.x, d.jeep.z), d.jeep.z); j.yaw = +d.jeep.yaw || 0;
    collide(j.pos, 1.7);
    j.drive(0, {}, floorAt);
  }
  if (d.body && [d.body.x, d.body.z].every(Number.isFinite) && Math.hypot(d.body.x, d.body.z) < WORLD_R * 0.6) {
    body.pos.set(d.body.x, 0, d.body.z);
    collide(body.pos, 0.35);
    body.pos.y = floorAt(body.pos.x, body.pos.z);
    cam.yaw = +d.body.yaw || 0; cam.pitch = +d.body.pitch || 0;
    body.driving = !!d.body.driving && Math.hypot(myJeep().pos.x - body.pos.x, myJeep().pos.z - body.pos.z) < 4;
    body.seat = 0;
  }
  setWind(d.wind);
  select(itemById(d.selected) || itemById('fountain'));
  setTool(d.tool === 'det' ? 'det' : 'none');
  played = d.played || 0;
  tut = d.tut && Array.isArray(d.tut.done) ? { done: d.tut.done.filter(x => TUT.some(s => s[0] === x)), off: !!d.tut.off } : null;
  renderTut();
  ui.setArmed(made.some(Boolean));
  ui.setRange(made.some(Boolean) ? 'armed' : 'clear');
}

function saveNow(manual) {
  // online, only the host saves (one copy of the range, no conflicts)
  if (isClient()) { if (manual) ui.log('THE HOST SAVES THIS RANGE', 'bad'); return false; }
  const name = activeName || nextName();
  const res = writeSave(activeId, name, serialize());
  saveDirty = false; saveTimer = 0; autoTimer = 0;
  if (res.error) { ui.flashSaved(false); if (manual) ui.log('SAVE FAILED · ' + res.error.toUpperCase(), 'bad'); return false; }
  activeId = res.id; activeName = res.name;
  ui.flashSaved(true);
  if (manual) ui.log(`SAVED · ${res.name.toUpperCase()}`, 'ok');
  return true;
}
// a change waits a few seconds, so a burst of placing or linking saves once
function markDirty() { saveDirty = true; saveTimer = 0; }
function tickSave(dtReal) {
  played += dtReal;
  if (isClient()) return; // the host runs the bank and the saves
  autoTimer += dtReal;
  eco.tick(dtReal);
  checkGrant(dtReal);
  if (saveDirty) { saveTimer += dtReal; if (saveTimer > 3) saveNow(false); }
  else if (autoTimer > 60 && activeId) saveNow(false); // keeps the played time and camera
}
function loadSave(id) {
  if (isClient()) { ui.log('ONLY THE HOST LOADS SAVES', 'bad'); return false; }
  const r = readSave(id);
  if (r.error) { ui.log('CANNOT LOAD · ' + r.error.toUpperCase(), 'bad'); return false; }
  restore(r.data);
  activeId = id;
  activeName = r.data.name;
  saveDirty = false; autoTimer = 0;
  sayAll(`LOADED · ${String(activeName).toUpperCase()}`, 'ok');
  // hosting: everyone switches to the loaded range
  if (isHost()) broadcast(syncMsg());
  return true;
}
// mode: 'career' (shop, money, tiers) or 'sandbox' (everything unlocked and free)
function newRange(mode = 'career') {
  clearRange(true);
  useEconomy(Economy.fresh(mode));
  ui.refreshEconomy();
  activeId = null; activeName = null; played = 0;
  for (const j of jeeps) j.reset();
  toSpawn();
  setWind(null);
  camera.position.copy(eyePos());
  setSpeed(10);
  select(itemById(mode === 'sandbox' ? 'c4' : 'fountain'));
  placeAhead();
  setTool('none');
  // v1.3: a new career gets the first-day field manual
  tut = mode === 'career' ? { done: [], off: false } : null;
  renderTut();
  saveDirty = false;
}

// v1.3: the first-day field manual, a checklist that ticks itself off (new careers only; saved with the range)
const TUT = [
  ['crate', 'Open the <b>supply crate</b>', 'in the bunker: walk up and click it'],
  ['take', 'Take a <b>device</b>', 'click one in the crate (or 1 holds the selected one)'],
  ['place', '<b>Set it down</b> on the range', 'walk out, LMB on the ground'],
  ['angle', 'Set a <b>rocket angle</b>', 'hold a rocket (the rack), then [ and ]'],
  ['link', '<b>Link a group</b> of 2+', 'RMB on each device'],
  ['fire', '<b>Fire</b>', 'the big red button, or the detonator (2) and click'],
  ['pay', 'Collect the <b>pay</b>', 'every test earns money'],
];
let tut = null, tutJust = '';
function tutStep(id) {
  if (!tut || tut.off || isClient() || tut.done.includes(id)) return;
  tut.done.push(id);
  tutJust = id;
  audio.ui('cash');
  renderTut();
  markDirty();
  if (tut.done.length >= TUT.length) {
    ui.log('FIELD MANUAL DONE · THE RANGE IS YOURS', 'ok');
    setTimeout(() => { if (tut && tut.done.length >= TUT.length) { tut.off = true; renderTut(); markDirty(); } }, 6000);
  }
}
function renderTut() {
  const el = $id('tut'), on = !!tut && !tut.off && !isClient();
  el.classList.toggle('hidden', !on);
  if (!on) return;
  const cur = TUT.find(s => !tut.done.includes(s[0]));
  $id('tutList').innerHTML = TUT.map(([id, a, b], k) => {
    const done = tut.done.includes(id);
    return `<li class="${done ? 'done' : cur && cur[0] === id ? 'cur' : ''}${id === tutJust ? ' just' : ''}"><i>${done ? '✓' : k + 1}</i><span>${a}<small>${b}</small></span></li>`;
  }).join('');
  tutJust = '';
  $id('tutCount').textContent = cur ? `${tut.done.length}/${TUT.length}` : 'DONE';
}
document.getElementById('tutSkip').onclick = () => { if (tut) { tut.off = true; renderTut(); markDirty(); ui.log('FIELD MANUAL PUT AWAY', 'ok'); } };
addEventListener('beforeunload', () => { if (!isClient() && (activeId || saveDirty)) saveNow(false); });

// ---------- UI ----------
const ui = createUI({
  // a device picked in the list (Tab or the crate) or in the shop goes into your hands
  onSelect: (it) => { select(it); setTool('place'); if (peek === 'crate') endPeek(true); },
  onAuto: placeAhead,
  onClear: requestGround,
  onFullReset: requestClear,
  onFire: () => fireCurrent(),
  onView: setView,
  onTime: setTimeIndex,
  onTool: setTool,
  onGroup: (i) => devices.setCurrent(i), // which group you edit is yours alone
  // chain edits: clients ask the host, which sends everyone the new groups
  onDelay: (gi, k, d) => chainEdit({ t: 'delay', g: gi, k, d }),
  onUnlink: (dev) => chainEdit({ t: 'unlink', id: dev.id }),
  onMove: (gi, a, b) => chainEdit({ t: 'move', g: gi, a, b }),
  // a window opened: free the mouse so it can be used
  onModal() { if (isLocked()) document.exitPointerLock(); keys.clear(); },
  onSetting(k, v) { setSetting(settings, k, v); applySettings(); },
  onResetSettings() { Object.assign(settings, DEFAULTS); saveSettings(settings); applySettings(); },
  // shop: the Quartermaster's counter in the base
  onShop: (tier) => tryShop(tier),
  getEco: () => eco,
  onBuy(it, n) { audio.start(); trade('buy', it, n); },
  onSell(it, n) { trade('sell', it, n); },
  onUnlock: () => unlockTier(),
  // saves window (online: the host's)
  getSaves: () => ({ saves: listSaves(), activeId }),
  fmtWhen, fmtPlayed,
  onNewSave(name) {
    if (isClient()) { ui.log('THE HOST SAVES THIS RANGE', 'bad'); return; }
    activeId = null; activeName = name || nextName();
    if (saveNow(true)) ui.log(`NEW SAVE · ${activeName.toUpperCase()} · THIS RANGE NOW SAVES HERE`, 'ok');
  },
  onSaveNow() { saveNow(true); },
  onLoad(id) { loadSave(id); },
  onRename(id, name) { renameSave(id, name); if (id === activeId) activeName = listSaves().find(s => s.id === id)?.name || activeName; },
  onExport(id) { const err = exportSave(id); if (err) ui.log('EXPORT FAILED · ' + err.toUpperCase(), 'bad'); },
  async onImport(file) {
    const r = await importSave(file);
    if (r.error) ui.log('IMPORT FAILED · ' + r.error.toUpperCase(), 'bad');
    else ui.log(`IMPORTED · ${r.name.toUpperCase()} · LOAD IT FROM THE LIST`, 'ok');
  },
  onDelete(id) {
    const s = listSaves().find(x => x.id === id);
    deleteSave(id);
    // deleting the slot you play on: the range stays, and saves into a new slot next time
    if (id === activeId) { activeId = null; activeName = null; saveDirty = false; }
    ui.log(`DELETED · ${(s ? s.name : 'SAVE').toUpperCase()}`, 'bad');
  },
}, settings);
// chain edits, placing and picking up: save a few seconds later (once the range has a slot);
// the host also sends the link groups to everyone (once per frame at most)
devices.onChange = () => {
  ui.renderChain(devices);
  if (isClient()) return;
  if (activeId) markDirty();
  groupsDirty = true;
};
ui.refreshEconomy();

// the tactical map (M)
tmap = createMap({
  state: () => ({
    me: { x: body.pos.x, z: body.pos.z },
    crew: crewList(), jeeps: jeepList(),
    devices, craters: craters.list, fleet, wind: world.wind,
    selected, selB, eco, elevOf, current: devices.current,
    gauge: selected.kind === 'rocket' ? gaugeInfo() : null,
    itemName: (id) => itemById(id)?.name || String(id),
  }),
  onOrder: (x, z, yaw) => { if (body.dead) return; if (deploy) requestDeploy(x, z, yaw); else orderAt(x, z, yaw); },
  onLink: (dev) => chainEdit({ t: 'link', id: dev.id, g: devices.current }),
  onRecall: (dev) => { if (isClient()) send({ t: 'pickup', id: dev.id }); else pickUpDevice(dev, net.slot); },
  onGroup: (i) => devices.setCurrent(i),
  onElev: (d) => nudgeElev(d),
  onClose: closeMap,
});
document.getElementById('mapBtn').onclick = openMap;
function crewList() {
  const out = [{ slot: net.slot, name: myName, x: body.pos.x, z: body.pos.z, yaw: body.driving ? myJeep().yaw : cam.yaw, me: true, dead: body.dead }];
  if (online()) for (const [s, p] of remotePose) if (s !== net.slot) out.push({ slot: s, name: nameOf(s), x: p[0], z: p[2], yaw: p[3], dead: !!((p[10] | 0) & 2) });
  return out;
}
function jeepList() { return jeeps.map(j => ({ slot: j.slot, x: j.pos.x, z: j.pos.z, yaw: j.yaw, parked: j.atHome })); }

// buying and selling: the host's bank
function trade(kind, it, n, by = net.slot) {
  if (isClient()) { send({ t: kind, item: it.id, n }); return; }
  const r = kind === 'buy' ? eco.buy(it, n) : eco.sell(it, n);
  if (r.error) { tell(by, r.error, 'bad', true); return; }
  const who = by === net.slot ? '' : ` (${nameOf(by)})`;
  sayAll(kind === 'buy' ? `BOUGHT ${r.n}× ${it.name.toUpperCase()} · −${fmtMoney(r.cost)} · IN THE BUNKER CRATE${who}` : `SOLD ${r.n}× ${it.name.toUpperCase()} · +${fmtMoney(r.back)}${who}`, 'ok');
}
// link group edits, run by the host (or solo). m: { t: link | unlink | delay | move | clearg, ... }
function chainEdit(m, by = net.slot) {
  if (isClient()) { send(m); return; }
  const dev = m.id != null ? devices.byId(m.id) : null;
  const g = Number.isInteger(m.g) && m.g >= 0 && m.g < devices.groups.length ? m.g : null;
  if (m.t === 'link' && dev && !dev.fired && g != null) tell(by, devices.link(dev, g), 'ok');
  else if (m.t === 'unlink' && dev) devices.unlink(dev);
  else if (m.t === 'delay' && g != null && Number.isFinite(m.d)) devices.setDelay(g, m.k | 0, m.d);
  else if (m.t === 'move' && g != null) devices.move(g, m.a | 0, m.b | 0);
  else if (m.t === 'clearg' && g != null) { devices.clearGroup(g); tell(by, `GROUP ${devices.groups[g].name} CLEARED`); }
}

// ---------- online co-op ----------
// The host runs the range exactly as solo play does and tells everyone what happened. A client sends
// requests (place, link, fire, buy...) and mirrors the host: the same devices with the same ids, the
// same chains, the bank, the time scale. Blasts and rocket flights run on every screen from the same
// start, so they look the same; only the host decides chain reactions and pays.
const crew = new Crew(scene, A);
const NAME_KEY = 'rocketsim.name';
let myName = '';
try { myName = (localStorage.getItem(NAME_KEY) || '').slice(0, 16); } catch { /* storage blocked */ }
if (!myName) myName = 'Operator-' + Math.floor(10 + Math.random() * 90);
const remotePose = new Map();   // host: slot -> [x, y, z, yaw] of each friend
const names = new Map();        // slot -> name (kept after they leave, for the log)
let ownSaveId = null;           // a client's own range, loaded again when they leave
let poseTimer = 0;

function hostSend(m) { if (isHost()) broadcast(m); }
// a log line for everyone on the range
function sayAll(msg, cls) { ui.log(msg, cls); hostSend({ t: 'log', msg, cls }); }
// a log line for one player (deny: with the refusal sound)
function tell(slot, msg, cls = '', deny = false) {
  if (!isHost() || slot === net.slot) { ui.log(msg, cls); if (deny) audio.ui('deny'); }
  else sendTo(slot, { t: 'log', msg, cls, deny });
}
const nameOf = (slot) => (names.get(slot) || 'PLAYER ' + (slot + 1)).toUpperCase();
// where every living player is (for the payout zones): bodies, not drone cameras
function crewSpots() {
  const out = [];
  if (!body.dead) out.push([net.slot, eyePos()]);
  if (isHost()) for (const [s, p] of remotePose) if (!((p[10] | 0) & 2)) out.push([s, new THREE.Vector3(p[0], p[1], p[2])]);
  return out;
}
// a friend's position: [eye x, y, z, yaw, jeep x, y, z, yaw, pitch, roll, flags (1 driving, 2 dead)]
function applyPose(slot, p) {
  const flags = p.length > 10 ? p[10] | 0 : 0;
  // which jeep they drive or last drove (older clients send no index: their slot's)
  const ji = (p.length > 11 ? Math.abs(p[11] | 0) : slot) % jeeps.length;
  const j = jeeps[ji];
  // v1.4: which seat they sit in (older clients: the driver's)
  const seat = p.length > 12 ? Math.abs(p[12] | 0) % SEATS.length : 0;
  const inJeep = !!(flags & 1) && !(flags & 2);
  crew.pose(slot, nameOf(slot), p[0], p[1], p[2], p[3], !!(flags & 3), inJeep ? j : null, seat);
  // a jeep follows only the friend at its wheel (and never the one you drive yourself)
  const drives = p.length > 12 ? inJeep && seat === 0 : j !== myJeep();
  if (p.length > 9 && slot !== net.slot && drives && !(j === myJeep() && isDriver())) j.setPose(p[4], p[5], p[6], p[7], p[8], p[9]);
}
function myPose() {
  const e = eyePos(), j = myJeep();
  return [r2(e.x), r2(e.y), r2(e.z), r2(cam.yaw), r2(j.pos.x), r2(j.pos.y), r2(j.pos.z), r2(j.yaw), r2(j.pitch), r2(j.roll), (body.driving ? 1 : 0) | (body.dead ? 2 : 0), jeeps.indexOf(j), body.driving ? body.seat : 0];
}
// a jeep caught in a blast: a burnt wreck stays, a new jeep waits at the motor pool (i: the jeep's index)
function wreckJeep(i) {
  const j = jeeps[Math.abs(i | 0) % jeeps.length];
  wrecks.push({ obj: j.wreck(), t: 180 });
  while (wrecks.length > 8) scene.remove(wrecks.shift().obj);
  j.reset();
  if (j === myJeep() && body.driving) { body.driving = false; body.seat = 0; }
}
const r2 = (v) => Math.round(v * 100) / 100;

// everything a friend needs to see the host's range
function syncMsg() {
  return { t: 'sync', range: snapshotRange(devices, craters, true), eco: eco.toJSON(), time: timeIndex,
    armed: devices.list.filter(d => d.pending && !d.fired).map(d => d.id), fleet: fleet.snapshot(), wind: { ...windState }, flight: nextFlight, fuse: { ...fuseById } };
}
function applySync(m) {
  clearRange(true);
  Object.keys(fuseById).forEach(k => delete fuseById[k]);
  for (const [k, v] of Object.entries(m.fuse || {})) if (typeof v === 'boolean') fuseById[k] = v;
  useEconomy(m.eco);
  ui.refreshEconomy();
  const made = rebuildRange(devices, craters, m.range || {});
  for (const id of m.armed || []) { const d = devices.byId(id); if (d) d.pending = true; }
  applyTime(m.time ?? TIME_SCALES.indexOf(1));
  // aircraft already out, the weather; you start in the bunker of this range
  for (const s of Array.isArray(m.fleet) ? m.fleet : []) {
    const d = fleet.start(s, +s.t || 0);
    if (s.cancelled) fleet.cancel(d); else if (s.dropped) { d.dropped = true; fleet.hideCargo(d); }
  }
  setWind(m.wind);
  for (const j of jeeps) j.reset();
  toSpawn();
  lastPlaced = null;
  ui.setArmed(made.some(Boolean));
  ui.setRange(made.some(Boolean) ? 'armed' : 'clear');
  if (!eco.unlocked(selected)) select(itemById('fountain'));
}

// host: requests from friends
function onHostMsg(slot, m) {
  switch (m.t) {
    case 'joined':
      sendTo(slot, syncMsg());
      sayAll(`${nameOf(slot)} JOINED THE RANGE`, 'ok');
      break;
    case 'left':
      crew.remove(slot);
      remotePose.delete(slot);
      jeeps[slot % jeeps.length].reset();
      sayAll(`${nameOf(slot)} LEFT THE RANGE`);
      break;
    case 'pose':
      if (Array.isArray(m.p) && [4, 11, 12, 13].includes(m.p.length) && m.p.every(Number.isFinite)) {
        remotePose.set(slot, m.p);
        applyPose(slot, m.p);
      }
      break;
    case 'place': {
      const it = itemById(m.item);
      if (!it || ![m.x, m.z, m.yaw, m.elev].every(Number.isFinite) || Math.hypot(m.x, m.z) > WORLD_R * 0.6) return;
      if (noBuild(m.x, m.z)) { tell(slot, NO_GO, 'bad', true); return; }
      // by hand means close to where that player stands (otherwise it is an air order)
      const rp = remotePose.get(slot);
      if (rp && Math.hypot(rp[0] - m.x, rp[2] - m.z) > HAND_REACH * 1.6) { tell(slot, 'TOO FAR TO PUT DOWN BY HAND · ORDER IT BY AIR', 'bad', true); return; }
      const p = new THREE.Vector3(m.x, groundHeight(m.x, m.z), m.z);
      const r = placeDevice(it, p, m.yaw, Math.max(10, Math.min(90, m.elev)), slot, Number.isFinite(m.ahead) ? m.ahead : 0);
      if (r.error) tell(slot, r.error, 'bad', true);
      break;
    }
    case 'order': {
      const it = itemById(m.item);
      if (!it || ![m.x, m.z, m.yaw, m.elev].every(Number.isFinite)) return;
      orderDelivery(it, m.x, m.z, m.yaw, Math.max(10, Math.min(90, m.elev)), slot);
      break;
    }
    case 'kia': sayAll(`${nameOf(slot)} KILLED IN ACTION · ${String(m.item || '').slice(0, 40).toUpperCase()} · ${P.fmtDist(Math.max(0, +m.d || 0))} FROM GROUND ZERO`, 'bad'); break;
    case 'wreck': { const ji = Number.isFinite(m.j) ? m.j : slot; wreckJeep(ji); broadcast({ t: 'wreck', s: slot, j: ji }); break; }
    case 'pickup': { const d = devices.byId(m.id); if (d && !d.fired) pickUpDevice(d, slot); break; }
    case 'link': case 'unlink': case 'delay': case 'move': case 'clearg': chainEdit(m, slot); break;
    case 'fire': fireCurrent(Number.isInteger(m.g) && m.g >= 0 && m.g < devices.groups.length ? m.g : 0, m.last, slot); break;
    case 'fireat': { const d = devices.byId(m.id); if (d && !d.fired) fireAt(d, slot); break; }
    case 'clear': clearRange(); hostSend({ t: 'clear' }); break;
    case 'ground': resetGround(); hostSend({ t: 'ground' }); break;
    case 'fuse': { const it = itemById(m.id); if (it && it.kind === 'rocket') setFuse(it.id, !!m.air); break; }
    case 'deploy': deployRack(m.items, m.x, m.z, m.yaw, m.g, slot); break;
    case 'time': if (Number.isInteger(m.i)) setTimeIndex(m.i); break;
    case 'buy': case 'sell': { const it = itemById(m.item); if (it) trade(m.t, it, Math.max(1, Math.min(50, m.n | 0)), slot); break; }
    case 'unlock': unlockTier(slot); break;
  }
}
// client: what the host says happened
function onClientMsg(m) {
  switch (m.t) {
    case 'sync': applySync(m); break;
    case 'placed': {
      if (devices.byId(m.id)) return;
      const it = itemById(m.item);
      if (!it) return;
      const dev = devices.place(it, new THREE.Vector3(m.x, m.y, m.z), m.yaw, m.elev, m.id);
      if (dev && m.by === net.slot) { placedByMe(dev, m.bought); if (m.ahead) logAhead(dev, m.ahead); }
      break;
    }
    case 'removed': {
      const d = devices.byId(m.id);
      if (!d) return;
      if (lastPlaced === d) lastPlaced = null;
      if (aimed === d) aimed = null;
      devices.remove(d);
      d.fired = true;
      break;
    }
    case 'act': { const d = devices.byId(m.id); if (d) activate(d, Number.isFinite(m.hob) ? m.hob : 0); break; }
    case 'tsar': { const d = devices.byId(m.id); if (d) tsarCountdown(d); break; }
    case 'tsarEnd': tsarFinish(!!m.over); break;
    case 'tsarAbort': tsarAbort(); break;
    case 'ground': resetGround(); break;
    case 'fuses': {
      Object.keys(fuseById).forEach(k => delete fuseById[k]);
      for (const [k, v] of Object.entries(m.f || {})) if (typeof v === 'boolean') fuseById[k] = v;
      applyFuses();
      break;
    }
    case 'rail': { const d = devices.byId(m.id); if (d && !d.fired) railBlast(d); break; }
    case 'armed': for (const id of m.ids || []) { const d = devices.byId(id); if (d) d.pending = true; } break;
    case 'groups': devices.setGroups(m.g || []); break;
    case 'eco': eco.load(m.s); ui.refreshEconomy(); if (!$id('online').classList.contains('hidden')) renderOnline(); break;
    case 'clear': clearRange(true, true); ui.log('FULL RESET · THE RANGE IS AS NEW', 'ok'); break;
    case 'fly': if (!fleet.byId(m.id)) fleet.start(m); break;
    case 'drop': { const d = fleet.byId(m.id); if (d && !d.dropped) { d.dropped = true; fleet.hideCargo(d); } break; }
    case 'wind': setWind(m, true); break;
    case 'wreck': if (m.s !== net.slot) wreckJeep(Number.isFinite(m.j) ? m.j : m.s); break;
    case 'radio': audio.ui('radio'); break;
    case 'time': applyTime(m.i); break;
    case 'pay': showPay(m); break;
    case 'tier': showTier(m); break;
    case 'log': ui.log(m.msg, m.cls); if (m.deny) audio.ui('deny'); break;
    case 'poses':
      for (const e of m.p || []) {
        if (!Array.isArray(e) || e[0] === net.slot || !e.every(Number.isFinite)) continue;
        const p = e.slice(1);
        remotePose.set(e[0], p);
        applyPose(e[0], p);
      }
      break;
  }
}
net.onHostMsg = onHostMsg;
net.onMsg = onClientMsg;
net.onPlayers = (list) => {
  for (const p of list) names.set(p.slot, p.name);
  for (const s of [...crew.map.keys()]) if (!list.some(p => p.slot === s)) crew.remove(s);
  renderOnline();
};
net.onStatus = (t) => setNetStatus(t);
net.onGone = () => {
  tsarAbort();
  base.restore();
  leaveRoom();
  crew.clear();
  remotePose.clear();
  for (const j of jeeps) j.reset();
  body.driving = false; body.seat = 0;
  document.querySelectorAll('.modal').forEach(m => m.classList.add('hidden'));
  document.getElementById('netGone').classList.remove('hidden');
  if (isLocked()) document.exitPointerLock();
};

// every frame: positions 10 times a second; the bank and the link groups when they changed
function netTick(dtReal) {
  if (isHost()) {
    if (ecoDirty) broadcast({ t: 'eco', s: eco.toJSON() });
    if (groupsDirty) broadcast({ t: 'groups', g: devices.groupsTable() });
  }
  ecoDirty = groupsDirty = false;
  if (!online()) return;
  // the weather, every few seconds
  windTimer += dtReal;
  if (isHost() && windTimer > 5) { windTimer = 0; broadcast({ t: 'wind', ...windState }); }
  poseTimer += dtReal;
  if (poseTimer < 0.1) return;
  poseTimer = 0;
  const me = myPose();
  if (isClient()) send({ t: 'pose', p: me });
  else broadcastLossy({ t: 'poses', p: [[net.slot, ...me], ...[...remotePose].map(([s, p]) => [s, ...p])] });
}

async function hostGame() {
  if (online()) return net.code;
  setNetStatus('Opening a room…');
  try {
    const code = await hostRoom(myName);
    names.clear(); names.set(0, myName);
    ui.log(`ROOM ${code} IS OPEN · FRIENDS JOIN WITH THIS CODE (J)`, 'ok');
    renderOnline();
    return code;
  } catch (e) {
    leaveRoom();
    setNetStatus(e.message);
    throw e;
  }
}
async function joinGame(code) {
  code = String(code || '').trim().toUpperCase();
  if (!/^[A-Z]{5}$/.test(code)) { setNetStatus('A room code is 5 letters.'); return false; }
  if (online()) { setNetStatus('Leave this room first.'); return false; }
  // your own range is saved first, and comes back when you leave
  if (activeId || saveDirty) saveNow(false);
  ownSaveId = activeId || listSaves()[0]?.id || null;
  setNetStatus(`Joining ${code}…`);
  renderOnline();
  try {
    await joinRoom(code, myName);
  } catch (e) {
    leaveRoom();
    setNetStatus(e.message);
    ui.log('COULD NOT JOIN · ' + e.message.toUpperCase(), 'bad');
    renderOnline();
    return false;
  }
  activeId = null; activeName = null; saveDirty = false;
  ui.log(`JOINED ROOM ${code} · THE HOST RUNS THIS RANGE`, 'ok');
  renderOnline();
  return true;
}
function leaveGame() {
  const wasClient = isClient();
  const mine = myJeep();
  leaveRoom();
  crew.clear();
  remotePose.clear();
  // friends' jeeps go back to the motor pool (yours too if your slot changed)
  for (const j of jeeps) if (j !== mine || j !== myJeep()) j.reset();
  ui.log(wasClient ? 'LEFT THE ROOM · BACK ON YOUR OWN RANGE' : 'ROOM CLOSED · PLAYING ALONE', 'ok');
  if (wasClient) backToOwn();
  renderOnline();
}
// a client's own range again (their last save, or a new career)
function backToOwn() {
  if (!(ownSaveId && loadSave(ownSaveId))) newRange('career');
  ownSaveId = null;
}

// the online window and the crew indicator in the top bar
const $id = (id) => document.getElementById(id);
function setNetStatus(t) { $id('netStatus').textContent = t || ''; }
function openOnline() { if (ui.openModal('online')) renderOnline(); }
function renderOnline() {
  const on = online();
  $id('netOff').classList.toggle('hidden', on);
  $id('netOn').classList.toggle('hidden', !on);
  $id('netName').value = myName;
  $id('netName').disabled = on;
  $id('netState').textContent = isHost() ? '· HOSTING' : isClient() ? '· CONNECTED' : '';
  $id('netCodeShow').textContent = net.code || '-----';
  const list = $id('netList');
  list.innerHTML = '';
  for (const p of [...net.players].sort((a, b) => a.slot - b.slot)) {
    const row = document.createElement('div');
    row.className = 'net-p';
    row.style.setProperty('--pc', CREW_COLORS[p.slot % CREW_COLORS.length]);
    const b = document.createElement('b'); b.textContent = p.name; row.appendChild(b);
    if (p.slot === 0) { const s = document.createElement('span'); s.textContent = 'HOST'; row.appendChild(s); }
    if (p.slot === net.slot) { const s = document.createElement('span'); s.textContent = 'YOU'; row.appendChild(s); }
    list.appendChild(row);
  }
  // top bar
  const dots = $id('crewDots');
  dots.innerHTML = '';
  if (on) for (const p of net.players) { const i = document.createElement('i'); i.style.color = CREW_COLORS[p.slot % CREW_COLORS.length]; i.title = p.name; dots.appendChild(i); }
  $id('crewText').textContent = on ? `${net.code} · ${net.players.length}` : 'SOLO';
  $id('crewInd').classList.toggle('live', on);
  // v1.5: the repeat-penalty switch (the host's rule; friends only see it)
  const pen = !eco.noLoss, rb = $id('netRuleBtn');
  rb.classList.toggle('off', !pen);
  rb.setAttribute('aria-checked', String(pen));
  rb.querySelector('em').textContent = pen ? 'ON' : 'OFF';
  rb.disabled = isClient() || eco.sandbox;
  $id('netRuleText').textContent = eco.sandbox ? 'Sandbox: tests pay nothing, the rule does not matter.'
    : pen ? 'Testing the same device again pays less: the 3rd test in a row loses money.'
    : 'Repeats never lose money: every test pays at least 1.2× the price.';
}
$id('netRuleBtn').onclick = () => {
  if (isClient() || eco.sandbox) return;
  eco.noLoss = !eco.noLoss;
  audio.ui('click');
  ui.log(eco.noLoss ? 'REPEAT PENALTY OFF · REPEATS NEVER LOSE MONEY' : 'REPEAT PENALTY ON · REPEATS PAY LESS', 'ok');
  eco.onChange();
  renderOnline();
};
// v1.5 UNSTUCK: hold the button 1 s to go back to the bunker spawn; a 10 s wait between uses. A driver's
// jeep goes back to its parking spot too; a passenger just gets out (the jeep stays).
let unstuckAt = -1e9;
function unstuck() {
  if (body.dead || tsar.on) { audio.ui('deny'); return; }
  const left = 10 - (performance.now() - unstuckAt) / 1000;
  if (left > 0) { audio.ui('deny'); ui.log(`UNSTUCK AGAIN IN ${Math.ceil(left)} s`, 'bad'); return; }
  unstuckAt = performance.now();
  if (body.driving && isDriver()) myJeep().reset();
  toSpawn();
  document.querySelectorAll('.modal').forEach(m => m.classList.add('hidden'));
  audio.ui('radio');
  ui.log('UNSTUCK · BACK AT THE BUNKER', 'ok');
}
function holdButton(b, fn, ms = 1000) {
  let t0 = 0, raf = 0;
  const stop = () => { cancelAnimationFrame(raf); t0 = 0; b.style.setProperty('--hold', '0'); };
  const step = () => {
    const k = (performance.now() - t0) / ms;
    b.style.setProperty('--hold', Math.min(1, k).toFixed(3));
    if (k >= 1) { stop(); fn(); return; }
    raf = requestAnimationFrame(step);
  };
  b.onpointerdown = (e) => { e.preventDefault(); t0 = performance.now(); raf = requestAnimationFrame(step); };
  b.onpointerup = b.onpointerleave = b.onpointercancel = stop;
}
holdButton($id('unstuckBtn'), unstuck);
holdButton($id('setUnstuck'), unstuck);
$id('crewInd').onclick = openOnline;
$id('onlineClose').onclick = () => $id('online').classList.add('hidden');
$id('netName').onchange = () => {
  myName = $id('netName').value.trim().slice(0, 16) || myName;
  try { localStorage.setItem(NAME_KEY, myName); } catch { /* storage blocked */ }
  renderOnline();
};
$id('netName').onkeydown = $id('netCode').onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter' && e.target.id === 'netCode') $id('netJoin').click(); };
$id('netHost').onclick = () => { hostGame().catch(() => {}); };
$id('netJoin').onclick = () => joinGame($id('netCode').value);
$id('netLeave').onclick = leaveGame;
$id('netCopy').onclick = () => {
  const link = location.origin + location.pathname + '?join=' + net.code;
  (navigator.clipboard?.writeText(link) || Promise.reject()).then(() => setNetStatus('Link copied: ' + link), () => setNetStatus('Share this link: ' + link));
};
$id('netGoneBtn').onclick = () => { $id('netGone').classList.add('hidden'); backToOwn(); renderOnline(); };
renderOnline();

// ---------- Bunker 1: the firing console, the ordnance computer, the rack and the crate (Build B) ----------
// The console's buttons on the desk under the slit (x, z on the tilted plate, metres)
const CONSOLE = [
  { id: 'slow', label: 'SLOWER', x: -1.15, z: -0.05, color: 0x8f8f80 },
  { id: 'pause', label: 'PAUSE', x: -0.81, z: -0.05, color: 0xe6e4dc },
  { id: 'fast', label: 'FASTER', x: -0.47, z: -0.05, color: 0x8f8f80 },
  { id: 'map', label: 'MAP', x: -0.13, z: -0.05, color: 0x3ec7ff },
  { id: 'ground', label: 'CLEAR', x: 0.08, z: -0.05, color: 0xd8a21c },
  { id: 'reset', label: 'RESET', x: 0.29, z: -0.05, color: 0xb3261e, hold: true },
  { id: 'group', label: 'GROUP', x: 0.6, z: -0.05, color: 0xff7a1a },
  { id: 'fuse', label: 'FUSE', x: 0.8, z: -0.05, color: 0x9be33a },
  { id: 'fire', label: 'FIRE', x: 1.08, z: -0.05, r: 0.07, color: 0xe53a24, big: true },
];
const ROCKET_COLORS = { rmodel: '#e6e4dc', rhobby: '#ff7a1a', rtac: '#d8a21c', rheavy: '#b3261e', rbm: '#3ec7ff', rnuke: '#ffd23a' };
const HOLD_S = 1.2;
const bunker = new Bunker(scene, CONSOLE);
const BUNKER_C = new THREE.Vector3(0, 1.4, 0);
let station = null;       // 'pc' | 'rack': the camera is at a station, the cursor is free
let cAim = null;          // the bunker control under the crosshair
let holdT = 0;            // how long FULL RESET has been held
let deploy = null;        // rockets picked from the rack, waiting for a spot on the map
let osOn = false;
const timeText = () => timeScale === 0 ? 'PAUSED' : '×' + (timeScale >= 1 ? Math.round(timeScale) : timeScale);

function crateText() {
  if (eco.sandbox) return 'SANDBOX · EVERYTHING IS ON HAND';
  const parts = Object.entries(eco.stock).filter(([, n]) => n > 0).map(([id, n]) => `${n}× ${(itemById(id)?.name || id).toUpperCase()}`);
  return parts.length ? 'SUPPLY CRATE · ' + parts.join(' · ') : 'SUPPLY CRATE EMPTY · BUY AT THE ORDNANCE COMPUTER';
}
// what a control does, for the label under the crosshair: [title, detail html]
function controlInfo(t) {
  const g = devices.groups[devices.current];
  switch (t.id) {
    case 'slow': return ['TIME · SLOWER', `now ${timeText()} · <kbd>,</kbd>`];
    case 'pause': return [timeScale === 0 ? 'TIME · RUN' : 'TIME · PAUSE', `now ${timeText()} · <kbd>P</kbd>`];
    case 'fast': return ['TIME · FASTER', `now ${timeText()} · <kbd>.</kbd>`];
    case 'map': return ['TACTICAL MAP', 'order devices out, see the rings · <kbd>M</kbd>'];
    case 'ground': return ['RESET GROUND', 'craters, smoke and spent launchers go · devices stay · <kbd>X</kbd>'];
    case 'reset': return ['FULL RESET', holdT > 0 ? `HOLD… ${Math.round(Math.min(1, holdT / HOLD_S) * 100)} %` : 'hold the button: everything goes, devices back to stock'];
    case 'group': return [`LINK GROUP ${g.name}`, `${g.slots.length}/10 devices · click for the next group · <kbd>N</kbd>`];
    case 'fuse': return selected.kind === 'rocket'
      ? [`FUSE · ${selected.name.toUpperCase()}`, hobOf(selected) ? `airburst at ${P.fmtDist(hobOf(selected))} · click for impact · <kbd>T</kbd>` : 'impact, makes a crater · click for airburst · <kbd>T</kbd>']
      : ['FUSE', 'select a rocket first'];
    case 'fire': return [`FIRE · GROUP ${g.name}`, g.slots.length ? `${g.slots.length} device${g.slots.length > 1 ? 's' : ''} in the chain · click` : 'the last device placed · click'];
    case 'pc': return ['ORDNANCE COMPUTER', 'click to log in · buy devices, they come to the crate'];
    case 'rack': { const n = bunker.rackCount(); return ['ROCKET RACK', n ? `${n} rocket${n > 1 ? 's' : ''} · click to pick and deploy` : 'empty · buy rockets at the computer']; }
    case 'crate': return ['SUPPLY CRATE', (crateText().replace(/^SUPPLY CRATE( · )?/, '') || 'empty') + ' · click to take a device'];
    case 'monitor': return ['OBSERVER MONITOR', 'the last blast as measured here · click or <kbd>F1</kbd> for the full readout'];
  }
  return ['', ''];
}
function useControl(t) {
  audio.start();
  audio.ui('click');
  bunker.press(t);
  switch (t.id) {
    case 'slow': setTimeIndex(Math.max(1, timeIndex - 1)); break;
    case 'pause': setTimeIndex(timeScale === 0 ? TIME_SCALES.indexOf(1) : 0); break;
    case 'fast': setTimeIndex(timeIndex + 1); break;
    case 'map': openMap(); break;
    case 'ground': requestGround(); break;
    case 'reset': t.held = true; holdT = 1e-4; break;
    case 'group': devices.setCurrent((devices.current + 1) % devices.groups.length); break;
    case 'fuse': toggleFuse(); break;
    case 'fire': fireCurrent(); break;
    case 'pc': enterPC(); break;
    case 'rack': enterRack(); break;
    case 'crate': enterCrate(); break;
    case 'monitor': document.body.classList.toggle('details'); break;
  }
}
// The buttons do all the firing: the big red one in the bunker (click it), or the detonator in your hands (2,
// then click). v1.4: Space is only a jump, everywhere; nothing fires from the keyboard.
// a small hop on foot (about 0.9 m, so the eyes stay under the bunker ceiling)
function jump() {
  if (camMode !== 'body' || body.driving || body.dead) return;
  if (body.pos.y - floorAt(body.pos.x, body.pos.z) > 0.05) return;
  body.vy = 4.2;
}
function stopHold() { holdT = 0; const b = bunker.buttons.get('reset'); if (b) b.held = false; }

// every frame: the console's lamps and labels, the rack, the crate, the screens (4 times a second, nearby)
let bunkerT = 0, rackKey = '', crateN = 0;
function bunkerTick(dt) {
  bunker.update(dt, realTime);
  if (holdT > 0) {
    if (!cAim || cAim.id !== 'reset') stopHold();
    else if ((holdT += dt) >= HOLD_S) { stopHold(); requestClear(); }
  }
  if (osOn && !$id('osBody').querySelector('.modal:not(.hidden)')) powerOff();
  if ((bunkerT += dt) < 0.25 || camera.position.distanceToSquared(BUNKER_C) > 900) return;
  bunkerT = 0;
  const g = devices.groups[devices.current];
  const live = devices.list.filter(d => !d.fired).length;
  bunker.setSub('pause', timeText());
  bunker.setSub('group', `${g.name} · ${g.slots.length}`);
  bunker.setSub('fuse', selected.kind === 'rocket' ? (hobOf(selected) ? 'AIR' : 'IMPACT') : '—');
  bunker.setSub('fire', live ? 'ARMED' : 'SAFE');
  bunker.setLit('fire', live > 0, true);
  bunker.setLit('pause', timeScale === 0, true);
  bunker.setLit('group', g.slots.length > 0);
  bunker.setLit('fuse', selected.kind === 'rocket' && hobOf(selected) > 0);
  // the rack: the rockets in stock (two of each when they are free)
  const list = ALL_ITEMS.filter(i => i.kind === 'rocket' && eco.unlocked(i)).map(item => { const n = eco.stockOf(item); return { item, n: n === Infinity ? 2 : n }; }).filter(o => o.n > 0);
  const key = list.map(o => o.item.id + o.n).join();
  if (key !== rackKey) { rackKey = key; bunker.setRack(list, (it) => ROCKET_COLORS[it.id] || '#b3261e'); }
  let n = 0;
  for (const v of Object.values(eco.stock)) n += v;
  bunker.setCrate(eco.sandbox ? 12 : n);
  if (station === 'crate' && n !== crateN) renderCrate();
  crateN = n;
  bunker.drawPC(eco.sandbox ? 'SANDBOX · EVERYTHING FREE' : 'BANK ' + fmtMoney(eco.money), realTime);
  const tx = (id) => $id(id)?.textContent || '—';
  bunker.drawMonitor('OBSERVER · BUNKER 1', tx('rangeState'), [
    ['Observer', tx('obsStatusText')],
    ['Distance to ground zero', tx('iDist')],
    ['Peak overpressure', tx('iPs')],
    ['Shock arrival', tx('iArr')],
    ['Fireball', tx('iFb')],
    ['Cloud height', tx('iCloud')],
    ['Crater', tx('iCrater')],
  ], `GROUP ${g.name} ${g.slots.length}/10 · ${live} ON THE RANGE · TIME ${timeText()} · F1 FULL READOUT`);
}

// a station: the camera moves to it and the cursor is free
function enterStation(name) {
  station = name;
  keys.clear();
  stopHold();
  if (isLocked()) document.exitPointerLock();
  bunker.zoomTo(name);
  document.body.classList.add('at-station');
}
function leaveStation() {
  station = null;
  bunker.zoomOut();
  document.body.classList.remove('at-station');
  canvas.requestPointerLock?.();
}
// the ordnance computer: zoom in, then RANGE-OS opens with the store; POWER OFF zooms back out
const OS_APPS = { shop: 'ORDNANCE STORE', saves: 'RANGE LOGS', online: 'RADIO', settings: 'SYSTEM' };
function enterPC() {
  enterStation('pc');
  setTimeout(() => { if (station === 'pc') openOS('shop'); }, 480);
}
function openOS(app) {
  osOn = true;
  $id('os').classList.remove('hidden');
  osApp(app);
}
function osApp(app) {
  const el = $id(app);
  if (!el) return;
  el.classList.add('hidden', 'in-os');
  $id('osBody').appendChild(el);
  $id('osTitle').textContent = OS_APPS[app] || app.toUpperCase();
  document.querySelectorAll('#os .os-icon').forEach(b => b.classList.toggle('on', b.dataset.app === app));
  if (app === 'shop') ui.openShop();
  else if (app === 'saves') { if (ui.openModal('saves', true)) ui.renderSaves(); }
  else if (app === 'online') { ui.openModal('online', true); renderOnline(); }
  else if (app === 'settings') { if (ui.openModal('settings', true)) ui.renderSettings(); }
}
function powerOff() {
  if (!osOn) return;
  osOn = false;
  for (const el of [...$id('osBody').children]) { el.classList.remove('in-os'); el.classList.add('hidden'); document.body.appendChild(el); }
  $id('os').classList.add('hidden');
  audio.ui('click');
  if (station === 'pc') leaveStation();
}
document.querySelectorAll('#os .os-icon').forEach(b => { b.onclick = () => osApp(b.dataset.app); });
$id('osPower').onclick = powerOff;

// the rack: drag a box over rockets (Shift adds), DEPLOY opens the map, a click there puts them down
function enterRack() {
  bunker.clearSelection();
  enterStation('rack');
  $id('rackUI').classList.remove('hidden');
  rackInfo();
}
function leaveRack() {
  $id('rackUI').classList.add('hidden');
  bunker.clearSelection();
  leaveStation();
}
function rackInfo() {
  const sel = bunker.selected();
  const by = new Map();
  for (const it of sel) by.set(it.name, (by.get(it.name) || 0) + 1);
  $id('rackSel').textContent = sel.length ? [...by].map(([n, k]) => `${k}× ${n.toUpperCase()}`).join(' · ') : bunker.rackCount() ? 'NOTHING SELECTED' : 'THE RACK IS EMPTY · BUY ROCKETS AT THE COMPUTER';
  $id('rackDeploy').disabled = !sel.length;
  $id('rackTake').disabled = !sel.length;
}
// §25: pick one rocket off the rack into your hands, then walk out and set it down yourself
function takeFromRack() {
  const items = bunker.selected();
  if (!items.length) { audio.ui('deny'); return; }
  leaveRack();
  select(items[0]);
  setTool('place');
  audio.ui('click');
  ui.log(`${items[0].name.toUpperCase()} IN HAND · LMB SETS IT DOWN (BY HAND NEAR, BY AIR FAR) · 1 PUTS IT AWAY`, 'ok');
}
// v1.2: the supply crate is a station like the rack: the lid opens, the camera looks in, and a stencilled
// manifest lists what is inside (rockets live on the rack). A click (or 1-9) takes one into your hands.
const CRATE_COLORS = { Fireworks: '#e2a52b', Conventional: '#b3261e', Nuclear: '#ffd23a' };
const crateGroup = new Map(CATALOG.flatMap(g => g.items.map(i => [i.id, g.group])));
function crateList() {
  return ALL_ITEMS.filter(it => it.kind !== 'rocket' && eco.unlocked(it) && eco.stockOf(it) > 0);
}
function enterCrate() {
  tutStep('crate');
  enterStation('crate');
  bunker.openCrate(1e6);
  $id('crateUI').classList.remove('hidden');
  renderCrate();
}
function leaveCrate() {
  $id('crateUI').classList.add('hidden');
  bunker.crateT = 0.4;
  leaveStation();
}
function renderCrate() {
  const list = crateList(), grid = $id('crateGrid');
  grid.innerHTML = '';
  list.forEach((it, k) => {
    const n = eco.stockOf(it), b = document.createElement('button');
    b.className = 'crate-tile' + (it === selected ? ' on' : '');
    b.style.setProperty('--c', CRATE_COLORS[crateGroup.get(it.id)] || '#8f8f80');
    b.innerHTML = `<i class="ct-band"></i>${k < 9 ? `<kbd class="ct-k">${k + 1}</kbd>` : ''}<b class="ct-name">${it.name}</b>`
      + `<span class="ct-yield">${P.fmtYield(it.yieldKg)}</span><span class="ct-n${n === Infinity ? ' free' : ''}">${n === Infinity ? (eco.sandbox ? '∞' : 'FREE') : '×' + n}</span>`;
    b.onclick = () => takeFromCrate(it);
    grid.appendChild(b);
  });
  if (!list.length) grid.innerHTML = '<div class="crate-empty">THE CRATE IS EMPTY<small>BUY DEVICES AT THE ORDNANCE COMPUTER · THEY ARRIVE HERE</small></div>';
  const rk = bunker.rackCount();
  $id('crateNote').innerHTML = rk ? `${rk} ROCKET${rk > 1 ? 'S' : ''} ON THE RACK →` : 'CLICK A DEVICE TO TAKE IT';
}
function takeFromCrate(it) {
  leaveCrate();
  select(it);
  setTool('place');
  audio.ui('click');
  ui.log(`${it.name.toUpperCase()} IN HAND · LMB SETS IT DOWN (BY HAND NEAR, BY AIR FAR) · 1 PUTS IT AWAY`, 'ok');
}
$id('crateBack').onclick = leaveCrate;
$id('crateOrder').onclick = () => { $id('crateUI').classList.add('hidden'); bunker.crateT = 0.4; station = null; enterPC(); };
function deployFromRack() {
  const items = bunker.selected();
  if (!items.length) { audio.ui('deny'); return; }
  $id('rackUI').classList.add('hidden');
  bunker.clearSelection();
  station = null;
  bunker.zoomOut();
  document.body.classList.remove('at-station');
  select(items[0]);
  openMap();
  deploy = { ids: items.map(i => i.id) };
  $id('tmDeploy').textContent = `DEPLOY ${items.length} ROCKET${items.length > 1 ? 'S' : ''} · CLICK WHERE THEY GO · ESC CANCELS`;
  $id('tmDeploy').classList.remove('hidden');
}
function requestDeploy(x, z, yaw) {
  const d = deploy;
  closeMap();
  if (!d) return;
  const items = d.ids.map(id => ({ id, elev: elevOf(itemById(id)) }));
  audio.ui('radio');
  if (isClient()) { send({ t: 'deploy', items, x, z, yaw, g: devices.current }); return; }
  deployRack(items, x, z, yaw, devices.current, net.slot);
}
// the host: the rockets go down side by side across the heading, linked into the group, ready to fire
function deployRack(items, x, z, yaw, g, by) {
  if (!Array.isArray(items) || !items.length || ![x, z, yaw].every(Number.isFinite)) return;
  if (Math.hypot(x, z) > WORLD_R * 0.6) { tell(by, 'OUTSIDE THE RANGE', 'bad', true); return; }
  if (!Number.isInteger(g) || g < 0 || g >= devices.groups.length) g = 0;
  const n = Math.min(items.length, 16);
  const sx = Math.cos(yaw), sz = -Math.sin(yaw);
  let ok = 0, err = '';
  for (let k = 0; k < n; k++) {
    const it = itemById(items[k]?.id);
    if (!it || it.kind !== 'rocket') continue;
    const off = (k - (n - 1) / 2) * 6;
    const px = x + sx * off, pz = z + sz * off;
    if (noBuild(px, pz)) { err = NO_GO; continue; }
    const elev = Math.max(10, Math.min(90, Number.isFinite(items[k].elev) ? items[k].elev : elevOf(it)));
    const r = placeDevice(it, new THREE.Vector3(px, groundHeight(px, pz), pz), yaw, elev, by);
    if (r.error) { err = r.error; continue; }
    if (by === net.slot) placedByMe(r.dev, r.bought);
    devices.link(r.dev, g);
    ok++;
  }
  if (ok) tell(by, `DEPLOYED ${ok} ROCKET${ok > 1 ? 'S' : ''} · IN THE DETONATOR · GROUP ${devices.groups[g].name} · FIRE WHEN READY${err ? ' · ' + err : ''}`, 'ok');
  else tell(by, err || 'NOTHING DEPLOYED', 'bad', true);
}
{
  const ui2 = $id('rackUI'), boxEl = $id('rackBox');
  let drag = null;
  ui2.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || e.target.closest('button')) return;
    drag = { x: e.clientX, y: e.clientY, add: e.shiftKey };
    boxEl.style.cssText = `left:${e.clientX}px;top:${e.clientY}px;width:0;height:0`;
    boxEl.classList.remove('hidden');
  });
  addEventListener('mousemove', (e) => {
    if (!drag) return;
    boxEl.style.left = Math.min(drag.x, e.clientX) + 'px'; boxEl.style.top = Math.min(drag.y, e.clientY) + 'px';
    boxEl.style.width = Math.abs(e.clientX - drag.x) + 'px'; boxEl.style.height = Math.abs(e.clientY - drag.y) + 'px';
  });
  addEventListener('mouseup', (e) => {
    if (!drag) return;
    bunker.boxSelect(camera, innerWidth, innerHeight, drag.x, drag.y, e.clientX, e.clientY, drag.add || e.shiftKey);
    drag = null;
    boxEl.classList.add('hidden');
    audio.ui('click');
    rackInfo();
  });
  $id('rackDeploy').onclick = deployFromRack;
  $id('rackTake').onclick = takeFromRack;
  $id('rackAll').onclick = () => { for (const s of bunker.slots) if (s.item) s.sel = true; bunker.paintRack(); rackInfo(); };
  $id('rackBack').onclick = leaveRack;
}

// ---------- input ----------
const isLocked = () => document.pointerLockElement === canvas;
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('click', () => { if (!isLocked() && booted && !anyModal() && !station && !osOn) canvas.requestPointerLock?.(); });
addEventListener('mouseup', (e) => { if (e.button === 0) stopHold(); });
document.addEventListener('pointerlockchange', () => {
  ui.setLocked(isLocked()); ui.setLockHint(!isLocked());
  if (isLocked() && peek) endPeek(false);   // a click back into the range closes the crate's panels
});
document.addEventListener('mousedown', e => {
  if (!isLocked() || body.dead || tsar.on) return;
  // a bunker control under the crosshair takes the click
  if (cAim) { if (e.button === 0) useControl(cAim); return; }
  if (e.button === 0) {
    if (tool === 'place') {
      const p = crosshairGround();
      if (!p) { ui.log('AIM AT THE GROUND TO PLACE', 'bad'); return; }
      placeAt(p);
    } else if (tool === 'det') {
      if (aimed && aimed.pending) ui.log('ALREADY ARMED', 'bad');
      else if (aimed) {
        const g = devices.groupOf(aimed);
        if (g) devices.setCurrent(g.i);
        fireAt(aimed);
      } else fireCurrent();
    }
  } else if (e.button === 2) {
    if (aimed) chainEdit({ t: 'link', id: aimed.id, g: devices.current });
    else if (devices.groups[devices.current].slots.length) chainEdit({ t: 'clearg', g: devices.current });
  }
});
addEventListener('mousemove', e => {
  if (!isLocked() || tsar.on) return;
  const k = 0.0022 * settings.sensitivity;
  // v1.3: following a rocket, the mouse swings the camera around it (it used to cancel the follow)
  if (follow) {
    fOrbit.yaw -= e.movementX * k;
    fOrbit.pitch = Math.max(-0.35, Math.min(1.45, fOrbit.pitch + e.movementY * k * (settings.invertY ? -1 : 1)));
    return;
  }
  cam.yaw -= e.movementX * k;
  cam.pitch = Math.max(-1.52, Math.min(1.52, cam.pitch - e.movementY * k * (settings.invertY ? -1 : 1)));
});
// the wheel sets the drone's speed (on foot and driving it does nothing); following a rocket it zooms
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  if (follow) fOrbit.dist = Math.max(0.4, Math.min(8, fOrbit.dist * (e.deltaY < 0 ? 0.85 : 1.18)));
  else if (camMode === 'free') setSpeed(cam.speed * (e.deltaY < 0 ? 1.25 : 0.8));
}, { passive: false });
const anyModal = () => [...document.querySelectorAll('.modal')].some(m => !m.classList.contains('hidden'));
addEventListener('keydown', e => {
  // Ctrl+S saves anywhere (and never opens the browser's "save page")
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyS') { e.preventDefault(); if (!e.repeat && booted) saveNow(true); return; }
  if (e.target.closest && e.target.closest('input, select')) return;
  if (!booted) return;
  // the Tsar ending takes every key: Escape skips to the final report
  if (tsar.on) { if (e.code === 'Escape' && !e.repeat) { e.preventDefault(); tsarSkip(); } else if (e.code === 'Space') e.preventDefault(); return; }
  // F1: the full readout and every key (the screen is kept compact without it)
  if (e.code === 'F1') { e.preventDefault(); if (!e.repeat) document.body.classList.toggle('details'); return; }
  // at a station only its own keys work
  if (osOn) { if (e.code === 'Escape') { e.preventDefault(); powerOff(); } return; }
  if (station === 'rack') {
    if (e.code === 'Escape') leaveRack();
    else if ((e.code === 'Enter' || e.code === 'KeyE') && !e.repeat) deployFromRack();
    else if (e.code === 'KeyT' && !e.repeat) takeFromRack();
    else if (e.code === 'KeyA' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $id('rackAll').click(); }
    return;
  }
  if (station === 'crate') {
    if (e.code === 'Escape') leaveCrate();
    else if (/^Digit[1-9]$/.test(e.code) && !e.repeat) { const it = crateList()[+e.code.slice(5) - 1]; if (it) takeFromCrate(it); }
    return;
  }
  if (station) return;
  if (!$id('netGone').classList.contains('hidden')) return; // the host left: only its button goes on
  // the tactical map takes its own keys; a few range keys still work over it
  if (tmap.isOpen() && !anyModal()) {
    if (tmap.key(e)) return;
    if (e.repeat) return;
    switch (e.code) {
      case 'Space': e.preventDefault(); break;
      case 'KeyP': setTimeIndex(timeScale === 0 ? TIME_SCALES.indexOf(1) : 0); break;
      case 'Comma': setTimeIndex(Math.max(1, timeIndex - 1)); break;
      case 'Period': setTimeIndex(timeIndex + 1); break;
      case 'Slash': setTimeIndex(TIME_SCALES.indexOf(1)); break;
      case 'KeyN': { const g = devices.nextFreeGroup(); ui.log(`GROUP ${g.name} SELECTED`, 'ok'); break; }
      case 'KeyX': case 'Backspace': if (e.shiftKey) fullResetKey(); else requestGround(); break;
    }
    return;
  }
  if (e.code === 'Escape' && anyModal()) { document.querySelectorAll('.modal').forEach(m => m.classList.add('hidden')); return; }
  if (e.code === 'Escape' && peek) { endPeek(false); return; }
  if (e.code === 'KeyO' && !e.repeat) { if (ui.openModal('settings')) ui.renderSettings(); return; }
  if (e.code === 'KeyL' && !e.repeat) { if (ui.openModal('saves')) ui.renderSaves(); return; }
  if (e.code === 'KeyB' && !e.repeat) { if (!$id('shop').classList.contains('hidden')) $id('shop').classList.add('hidden'); else tryShop(); return; }
  if (e.code === 'KeyJ' && !e.repeat) { openOnline(); return; }
  if (anyModal()) return; // no walking or firing behind an open window
  if (e.code === 'KeyM' && !e.repeat) { openMap(); return; }
  // §25: hold Tab for the panels and a free cursor; letting go hides them and captures the mouse again
  if (e.code === 'Tab') { e.preventDefault(); if (!e.repeat) startPeek('tab'); return; }
  if (body.dead) return;
  keys.add(e.code);
  if (e.repeat) return;
  switch (e.code) {
    case 'Space': e.preventDefault(); jump(); break;
    case 'KeyE': if (camMode === 'body') interact(); break;
    case 'KeyG': setView(camMode === 'free' ? 'eyes' : 'drone'); break;
    case 'Digit1': take('place'); break;
    case 'Digit2': take('det'); break;
    case 'KeyF': pickUp(); break;
    case 'KeyN': { const g = devices.nextFreeGroup(); ui.log(`GROUP ${g.name} SELECTED`, 'ok'); break; }
    case 'BracketLeft': case 'BracketRight': nudgeElev(e.code === 'BracketRight' ? 5 : -5); break;
    case 'KeyC':
      followOn = !followOn;
      follow = null;
      if (followOn && lastRocket && !lastRocket.done) startFollow(lastRocket);
      ui.log(followOn ? (follow ? 'FOLLOWING THE ROCKET · MOUSE ORBITS · WHEEL ZOOMS · G BACK TO YOUR EYES' : 'WILL FOLLOW THE NEXT ROCKET · C AGAIN TURNS IT OFF') : 'FOLLOW CAMERA OFF', 'ok');
      break;
    case 'KeyR': placeAhead(); break;
    case 'KeyT': toggleFuse(); break;
    case 'KeyX': case 'Backspace': if (e.shiftKey) fullResetKey(); else requestGround(); break;
    case 'KeyP': setTimeIndex(timeScale === 0 ? TIME_SCALES.indexOf(1) : 0); break;
    case 'Comma': setTimeIndex(Math.max(1, timeIndex - 1)); break;
    case 'Period': setTimeIndex(timeIndex + 1); break;
    case 'Slash': setTimeIndex(TIME_SCALES.indexOf(1)); break;
    case 'KeyV': { const v = ['eyes', 'tower', 'aerial']; const cur = document.querySelector('#views .seg.on')?.dataset.view; setView(v[(v.indexOf(cur) + 1) % 3]); break; }
    case 'KeyH': document.body.classList.toggle('ui-off'); break;
  }
});
addEventListener('keyup', e => {
  if (e.code === 'Tab' && peek === 'tab') endPeek(true);
  if (tmap.isOpen()) tmap.key(e);
  keys.delete(e.code);
});
addEventListener('blur', () => { keys.clear(); endPeek(false); });

// E: get into or out of your jeep, or step up to the Quartermaster's counter
function interact() {
  if (body.dead) return;
  const j = myJeep();
  if (body.driving) {
    if (Math.abs(j.speed) > 6) { ui.log('SLOW DOWN TO GET OUT', 'bad'); return; }
    body.driving = false;
    // out on your own side (seats 0 and 2 are on the left); a driver getting out stops the jeep, the
    // passengers stay in it
    const l = new THREE.Vector3(-Math.cos(j.yaw), 0, Math.sin(j.yaw));
    body.pos.copy(j.pos).addScaledVector(l, body.seat % 2 ? -1.9 : 1.9);
    collide(body.pos, 0.35);
    body.pos.y = floorAt(body.pos.x, body.pos.z);
    body.vy = 0;
    if (body.seat === 0) j.speed = 0;
    body.seat = 0;
    return;
  }
  if (cAim) { if (cAim.id === 'reset') ui.log('HOLD THE MOUSE BUTTON ON FULL RESET', 'bad'); else useControl(cAim); return; }
  if (nearCounter(body.pos)) { tryShop(); return; }
  const ji = nearJeep();
  if (ji >= 0) {
    const k = pickSeat(ji);
    jeepIdx = ji; body.seat = k; body.driving = true;
    body.vy = 0;
    if (k === 0) { jeeps[ji].target = null; cam.pitch = Math.min(cam.pitch, 0.1); ui.log('JEEP · W/S DRIVE · A/D STEER · SHIFT BOOST · E GET OUT', 'ok'); }
    else ui.log(`RIDING · ${SEAT_NAMES[k]} SEAT · LOOK AROUND WITH THE MOUSE · E GET OUT`, 'ok');
    return;
  }
  if (jeeps.some(x => x.pos.distanceTo(body.pos) < 3.6)) ui.log('THAT JEEP IS FULL · 4 SEATS', 'bad');
}
// what E would do here (for the prompt under the crosshair)
function interactHint() {
  if (body.dead || camMode !== 'body') return '';
  if (body.driving) return Math.abs(myJeep().speed) < 6 ? 'GET OUT' : '';
  if (cAim || station) return '';
  if (nearCounter(body.pos)) return 'QUARTERMASTER · BUY AND CLEAR TIERS';
  const ji = nearJeep();
  if (ji >= 0) { const k = pickSeat(ji); return k === 0 ? 'DRIVE THE JEEP' : k === 1 ? 'RIDE IN FRONT' : 'RIDE IN THE BACK'; }
  return '';
}

// on foot: walk (Shift runs), fall onto the ground, bump into the base
const _wf = new THREE.Vector3(), _wr = new THREE.Vector3(), _wm = new THREE.Vector3();
function walk(dt) {
  _wf.set(-Math.sin(cam.yaw), 0, -Math.cos(cam.yaw));
  _wr.set(Math.cos(cam.yaw), 0, -Math.sin(cam.yaw));
  _wm.set(0, 0, 0);
  if (keys.has('KeyW') || keys.has('ArrowUp')) _wm.add(_wf);
  if (keys.has('KeyS') || keys.has('ArrowDown')) _wm.sub(_wf);
  if (keys.has('KeyD') || keys.has('ArrowRight')) _wm.add(_wr);
  if (keys.has('KeyA') || keys.has('ArrowLeft')) _wm.sub(_wr);
  const run = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const sp = _wm.lengthSq() > 0 ? (run ? 9 : 4.2) : 0;
  const ox = body.pos.x, oz = body.pos.z;
  if (sp) body.pos.addScaledVector(_wm.normalize(), sp * dt);
  collide(body.pos, 0.35);
  const lim = WORLD_R * 0.6, rr = Math.hypot(body.pos.x, body.pos.z);
  if (rr > lim) { body.pos.x *= lim / rr; body.pos.z *= lim / rr; }
  const gy = floorAt(body.pos.x, body.pos.z);
  body.vy -= 9.8 * dt;
  body.pos.y += body.vy * dt;
  if (body.pos.y <= gy) { body.pos.y = gy; body.vy = 0; }
  body.speed = dt > 0 ? Math.hypot(body.pos.x - ox, body.pos.z - oz) / dt : 0;
  body.bob += body.speed * dt * 1.9;
  body.yaw = cam.yaw;
}
// driving: W/S throttle and brake, A/D steer, Shift boost; the camera rides behind and turns with the jeep
const _cd = new THREE.Vector3();
function driveJeep(dt) {
  const j = myJeep();
  const input = camMode === 'body' ? {
    throttle: (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0),
    steer: (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) - (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0),
    boost: keys.has('ShiftLeft') || keys.has('ShiftRight'),
  } : {};
  const y0 = j.yaw, v0 = Math.abs(j.speed);
  if (j.drive(dt, input, floorAt, WORLD_R * 0.6) && v0 > 3) audio.thud(Math.min(1, v0 / 20));
  if (camMode === 'body') cam.yaw += j.yaw - y0;
  body.pos.copy(j.pos);
  body.speed = Math.abs(j.speed);
}
// a passenger rides along (the driver, maybe a friend, moves the jeep); the mouse looks around freely
function ride() {
  const j = myJeep();
  body.pos.copy(j.pos);
  body.speed = Math.abs(j.speed);
}
function chaseCamera() {
  const j = myJeep();
  const tgt = _cd.copy(j.pos); tgt.y += 1.7;
  // behind the jeep along the view direction, a little above it
  const pitch = Math.max(-0.5, Math.min(0.6, cam.pitch)), d = 7.5;
  camera.position.set(tgt.x + Math.sin(cam.yaw) * Math.cos(pitch) * d, tgt.y - Math.sin(pitch) * d + 1.2, tgt.z + Math.cos(cam.yaw) * Math.cos(pitch) * d);
  const gy = floorAt(camera.position.x, camera.position.z) + 0.6;
  if (camera.position.y < gy) camera.position.y = gy;
}

function moveCamera(dt) {
  // the body always runs: walking, or the jeep (rolling to a stop when you are in the drone)
  if (!body.dead) { if (body.driving) { if (body.seat === 0) driveJeep(dt); else ride(); } else if (camMode === 'body') walk(dt); }
  if (camMode === 'body' && !follow) {
    if (isDriver()) chaseCamera();
    else if (body.driving) eyePos(camera.position);   // a passenger: your own eyes in your seat, free look
    else {
      const bob = body.speed > 0.5 && body.pos.y - floorAt(body.pos.x, body.pos.z) < 0.05 ? Math.sin(body.bob * Math.PI) * 0.035 * Math.min(1, body.speed / 4) : 0;
      camera.position.set(body.pos.x, body.pos.y + EYE + bob, body.pos.z);
    }
    return;
  }
  const f = viewDir();
  const r = new THREE.Vector3(Math.cos(cam.yaw), 0, -Math.sin(cam.yaw));
  const m = new THREE.Vector3();
  if (keys.has('KeyW') || keys.has('ArrowUp')) m.add(f);
  if (keys.has('KeyS') || keys.has('ArrowDown')) m.sub(f);
  if (keys.has('KeyD') || keys.has('ArrowRight')) m.add(r);
  if (keys.has('KeyA') || keys.has('ArrowLeft')) m.sub(r);
  if (keys.has('KeyE')) m.y += 1;
  if (keys.has('KeyQ')) m.y -= 1;
  if (m.lengthSq() > 0) {
    if (follow) { follow = null; followOn = false; }
    let s = cam.speed;
    if (keys.has('ShiftLeft') || keys.has('ShiftRight')) s *= 4;
    if (keys.has('ControlLeft')) s *= 0.25;
    camera.position.addScaledVector(m.normalize(), s * dt);
  }
  // v1.3 chase camera: held at an offset from the rocket (no lag, however fast it flies), behind its launch
  // line and a little above; the mouse orbits, the wheel zooms, WASD or G leave it
  if (follow && !follow.done) {
    const s = follow.s, hd = Math.atan2(-s.dir0.x, -s.dir0.z) + fOrbit.yaw, pc = fOrbit.pitch;
    const D = (follow.spec.len * 6 + 10) * fOrbit.dist;
    const off = _fo.set(Math.sin(hd) * Math.cos(pc), Math.sin(pc), Math.cos(hd) * Math.cos(pc)).multiplyScalar(D);
    if (!followOff) followOff = off.clone(); else followOff.lerp(off, Math.min(1, dt * 5));
    camera.position.copy(s.p).add(followOff);
    lookAt(s.p);
  }
  const gy = Math.max(groundHeight(camera.position.x, camera.position.z), craters.heightAt(camera.position.x, camera.position.z));
  if (camera.position.y < gy + 1.6) camera.position.y = gy + 1.6;
  camera.position.y = Math.min(camera.position.y, 120000);
  const lim = WORLD_R * 0.85, rr = Math.hypot(camera.position.x, camera.position.z);
  if (rr > lim) { camera.position.x *= lim / rr; camera.position.z *= lim / rr; }
}

// ---------- per-frame effects ----------
const _v = new THREE.Vector3(), _c = new THREE.Vector3();
function hash(n) { return Math.sin(n * 127.1 + 311.7) * 43758.5453 % 1; }
function noise1(t, o) { const i = Math.floor(t), f = t - i; const a = hash(i + o), b = hash(i + 1 + o); return a + (b - a) * f * f * (3 - 2 * f); }

function applyCamera(realT) {
  let A = 0;
  for (let i = shakes.length - 1; i >= 0; i--) {
    const s = shakes[i];
    s.t += Math.max(timeScale, 0.05) * dtLast;
    const k = 1 - s.t / s.dur;
    if (k <= 0) { shakes.splice(i, 1); continue; }
    A += s.amp * k * k;
  }
  A = Math.min(A, 2);
  const yo = noise1(realT * 22, 1) * A * 0.035, po = noise1(realT * 25, 7) * A * 0.03, ro = noise1(realT * 18, 13) * A * 0.02;
  camera.rotation.set(cam.pitch + po, cam.yaw + yo, ro, 'YXZ');
  // the lens punch: the view jumps a few percent tighter and eases back
  if (punch > 0.001 || camera.fov !== settings.fov) {
    punch *= Math.exp(-5 * dtLast);
    if (punch < 0.001) punch = 0;
    camera.fov = settings.fov * (1 - 0.06 * punch);
    camera.updateProjectionMatrix();
  }
}

// Build D: the fire light on the smoke (the strongest few fires near anything)
const _fires = [];
function updateFires() {
  _fires.length = 0;
  if (sys.fx >= 1) for (const e of active) if (e.fire) _fires.push(e.fire);
  if (_fires.length > 1) _fires.sort((a, b) => b.w - a.w);
  smoke.setFires(_fires);
}

function updateShocks() {
  const u = shockPass.uniforms;
  let n = 0;
  const H = size.y, W = size.x;
  const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
  for (const e of active) {
    if (n >= MAX_SHOCKS || !(e instanceof Explosion) || e.shockR == null) continue;
    if (e.shockPs < 0.35) continue;
    const d = camera.position.distanceTo(e.pos);
    if (d <= e.shockR * 1.02) continue; // already passed us
    _c.copy(e.pos).applyMatrix4(camera.matrixWorldInverse);
    if (_c.z > -1) continue; // behind us
    _v.copy(e.pos).project(camera);
    const rpx = Math.tan(Math.asin(Math.min(e.shockR / d, 0.995))) / tanH * H / 2;
    if (rpx < 2 || rpx > Math.max(W, H) * 3) continue;
    const sx = (_v.x * 0.5 + 0.5) * W, sy = (_v.y * 0.5 + 0.5) * H;
    const strength = Math.min(1, Math.max(0.06, Math.sqrt(e.shockPs / 40)));
    u.uShock.value[n].set(sx, sy, rpx, strength);
    u.uShock2.value[n].set(Math.max(3, rpx * 0.045), sy, 0, 0);
    n++;
  }
  u.uCount.value = n;
}

function updateExposure(dtReal) {
  // illuminance at the camera from every fireball (lux), compared with the sun
  let lux = 0, direct = 0;
  const fwd = _v.set(0, 0, -1).applyQuaternion(camera.quaternion);
  for (const e of active) {
    if (!e.cd || !e.fbPos) continue;
    const d2 = Math.max(1, camera.position.distanceToSquared(e.fbPos));
    const L = e.cd / d2;
    lux += L;
    _c.subVectors(e.fbPos, camera.position).normalize();
    const facing = Math.max(0, fwd.dot(_c));
    direct += L * Math.pow(facing, 3);
  }
  const target = settings.autoExposure ? Math.pow(1e5 / (1e5 + lux * 0.35 + direct * 0.65), 0.7) : 1;
  const rate = target < exposureAdapt ? 14 : 0.7; // eyes close fast, open slowly
  exposureAdapt += (target - exposureAdapt) * Math.min(1, rate * dtReal);
  renderer.toneMappingExposure = 0.8 * settings.bright * exposureAdapt;
  // the flash itself: blinding when a fireball much brighter than the sun is in view
  const f = Math.min(0.95, Math.max(0, Math.log10(Math.max(direct, 1) / 2e5) / 2.2)) * settings.flash;
  flashLevel = f > flashLevel ? f : flashLevel + (f - flashLevel) * Math.min(1, 1.6 * dtReal);
  document.getElementById('flash').style.opacity = flashLevel.toFixed(3);
  // Build D: the glow blooms harder for a moment after a bright flash
  bloom.strength = settings.bloomStrength * (1 + 1.4 * Math.min(1, flashLevel * 1.5 + Math.min(0.5, direct / 4e6)));
}

// crosshair labels, danger rings and the predicted path for whatever is in focus
let etaKey = '', etaText = '';
// v1.3: the launch-angle dial's numbers: the ghost's real flight, or a flat-ground one (cached per angle)
let gaugeFlat = { key: '', f: null };
// [ ] (and the map's − / + buttons): the selected rocket's launch angle, 10° to 90° in 5° steps
function nudgeElev(d) {
  if (selected.kind !== 'rocket') { ui.log('ELEVATION IS FOR ROCKETS', 'bad'); return; }
  elevById[selected.id] = Math.max(10, Math.min(90, elevOf(selected) + d));
  tutStep('angle');
  ghostKey = '';
  showRocketInfo(selected);
}
function gaugeInfo() {
  const e = elevOf(selected), h = hobOf(selected);
  if (ghostFlight && ghost.visible) { const p = ghost.position; return { elev: e, range: Math.hypot(ghostFlight.impact.x - p.x, ghostFlight.impact.z - p.z), time: ghostFlight.time, hob: h }; }
  const k = `${selected.id}|${e}|${h}`;
  if (gaugeFlat.key !== k) gaugeFlat = { key: k, f: predictFlight(selected.rocket, new THREE.Vector3(), 0, e, h) };
  return { elev: e, range: Math.hypot(gaugeFlat.f.impact.x, gaugeFlat.f.impact.z), time: gaugeFlat.f.time, hob: h };
}
// devices of the current group that can still go (the tag under the crosshair shows a linked group of 2+)
function groupReady() { return devices.groups[devices.current].slots.filter(s => !s.dev.fired && !s.dev.pending).length; }
function updateAim() {
  const ready = groupReady();
  ui.setSpaceTag(ready >= 2 && !body.dead ? `GROUP <b>${devices.groups[devices.current].name}</b> READY · ${ready} LINKED · FIRE IT WITH THE BIG RED BUTTON OR THE DETONATOR` : '');
  if (ready >= 2) tutStep('link');
  ui.setGauge(!station && !follow && tool === 'place' && selected.kind === 'rocket' && !body.dead ? gaugeInfo() : null);
  // in the bunker the crosshair can rest on a control (it then shows what the control does)
  cAim = (!station && !osOn && camMode === 'body' && !body.driving && !body.dead && !follow && inBunker(body.pos) && isLocked())
    ? bunker.aim(camera.position, viewDir()) : null;
  if (!cAim) bunker.aimed = null;
  if (cAim || station) {
    aimed = null;
    ghost.visible = false;
    world.shared.uMarkerOn.value = 0;
    showTrajectory(null);
    if (cAim) { const [a, b] = controlInfo(cAim); ui.setAim(a, b, true); }
    else ui.setAim('', '', false);
    return;
  }
  aimed = devices.aim(camera.position, viewDir());
  devices.update(realTime, aimed);
  const g = devices.groups[devices.current];
  const n = eco.stockOf(selected);
  const cost = !eco.unlocked(selected) ? ' · 🔒 LOCKED' : n === Infinity ? '' : n ? ` · ×${n}` : ' · NONE IN STOCK';
  const rep = tool === 'place' && !eco.sandbox && eco.nextTest(selected).loses ? ' · ⚠ REPEAT: PAYS LESS THAN IT COSTS' : '';
  // how the spot under the crosshair is served: by hand close to you, by air further out
  let how = '';
  if (tool === 'place' && ghost.visible) {
    const gp = ghost.position;
    if (noBuild(gp.x, gp.z)) how = ' · NO-GO';
    else if (inReach(gp)) how = n === 0 ? ' · NONE IN STOCK · BUY AT THE QUARTERMASTER (B)' : ' · BY HAND';
    else if (n === 0) how = ' · NONE IN STOCK · BUY AT THE QUARTERMASTER (B)';
    else {
      const k = `${Math.round(gp.x / 20)}|${Math.round(gp.z / 20)}`;
      if (k !== etaKey) { etaKey = k; etaText = fmtClock(etaFor(gp.x, gp.z)); }
      how = ` · BY AIR · ${kindFor(gp.x, gp.z) === 'heli' ? 'HELI' : 'PLANE'} ${etaText}`;
    }
  }
  const toolText = tool === 'place' ? `PLACE · ${selected.name.toUpperCase()}${selected.kind === 'rocket' ? ' · ' + elevOf(selected) + '°' : ''}${cost}${rep}${how}`
    : tool === 'det' ? `DETONATOR · GROUP ${g.name} ${g.slots.length}/10` : '';
  let aimHtml = '';
  if (aimed) {
    const grp = devices.groupOf(aimed);
    const dist = camera.position.distanceTo(aimed.pos);
    aimHtml = `<em>${aimed.item.name}</em> · ${P.fmtDist(dist)}${grp ? ` · <span style="color:${grp.css}">GROUP ${grp.name} #${grp.slots.findIndex(s => s.dev === aimed) + 1}</span>` : ''}${aimed.pending ? ' · ARMED' : ''}`;
    aimHtml += tool === 'det' ? '<br>RMB link/unlink · LMB launch · F pick up' : '<br>F pick up';
  } else if (tool === 'det') aimHtml = g.slots.length ? 'LMB launch the chain · RMB here clears it' : 'RMB a device to link it';
  ui.setAim(toolText, aimHtml, !!aimed);

  // danger rings on the ground
  const f = (tool === 'det' && aimed) ? { pos: devices.blastPoint(aimed), B: aimed.B } : ghost.visible ? { pos: ghostBlastPoint(), B: selB } : null;
  if (f) {
    world.shared.uMarker.value.set(f.pos.x, f.pos.z, f.B.redR, f.B.yellowR);
    world.shared.uMarkerOn.value = 1;
  } else world.shared.uMarkerOn.value = 0;
  // the predicted rocket path: the ghost's, or the aimed rocket's
  if (ghost.visible && ghostFlight) showTrajectory(ghostFlight);
  else if (aimed && aimed.flight) showTrajectory(aimed.flight);
  else showTrajectory(null);
}

// ---------- instruments ----------
let uiTimer = 0, fpsN = 0, fpsT = 0;
function updateInstruments(dtReal) {
  uiTimer += dtReal;
  let newest = null;
  for (let i = active.length - 1; i >= 0; i--) if (active[i] instanceof Explosion) { newest = active[i]; break; }
  if (newest && newest.camDist != null) {
    if (newest.obs) lastObs = { ...newest.obs, since: gameTime - newest.obs.at };
    else {
      const r = P.observerReport(newest.B, newest.camDist);
      const arr = newest.t0 + r.tArr;
      lastObs = { ps: r.ps, td: r.td, since: gameTime - arr, label: 'INCOMING ' + P.fmtTime(Math.max(0, arr - gameTime)) };
    }
  } else if (lastObs && lastObs.since != null) lastObs.since += dtLast * timeScale;
  ui.drawScope(lastObs);
  if (uiTimer < 0.12) return;
  uiTimer = 0;

  ui.setClock(lastDetonation == null ? null : gameTime - lastDetonation);
  if (camMode === 'free') ui.setMoveSpeed(cam.speed);
  else if (body.dead) ui.setMoveText('KIA', '—');
  else ui.setMoveText(body.driving ? 'JEEP' : 'ON FOOT', Math.round(body.speed * 3.6) + ' km/h');
  const w = world.wind;
  ui.setWind(Math.atan2(w.dir.x, -w.dir.y) + cam.yaw, w.speed);

  const live = newest;
  if (live) {
    const r = P.observerReport(live.B, live.camDist ?? camera.position.distanceTo(live.pos));
    const tLeft = live.t0 + r.tArr - gameTime;
    r.arrLabel = live.heard || tLeft <= 0 ? 'arrived' : 'in ' + P.fmtTime(tLeft);
    ui.setObserver(r, false);
    const fs = P.fireballState(live.B, live.t || 0);
    const cs = live.cs || P.cloudState(live.B, live.t || 0);
    ui.setLive({
      fbR: live.fbAlive ? fs.R : 0, T: live.fbAlive ? fs.T : 0,
      shockR: live.shockR || 0, shockPs: live.shockPs || 0, shockMax: live.B.cbW * 600,
      cloudH: live.B.mushroom ? cs.h + cs.capR * 0.4 : Math.min(cs.h, live.B.cloudTop), cloudTop: live.B.cloudTop,
      craterR: live.B.craterR, craterD: live.B.craterD,
    });
  } else {
    const f = focus();
    if (f) {
      const r = P.observerReport(f.B, camera.position.distanceTo(f.pos));
      r.arrLabel = P.fmtTime(r.tArr) + ' after';
      ui.setObserver(r, true);
    } else ui.setObserver(null);
    ui.setLive(null);
  }
  const hasDevices = devices.list.some(d => !d.fired);
  ui.setArmed(hasDevices);
  if (!active.length && document.getElementById('rangeLamp').classList.contains('hot')) ui.setRange(hasDevices ? 'armed' : 'clear');
  else if (!active.length) ui.setRange(hasDevices ? 'armed' : 'clear');
}

// ---------- deaths in the red ring (Part 6) ----------
// Each screen decides its own player: when a blast's shock reaches you inside its red ring (or its heat
// does, past the reach of the shock's lethal pressure) you are killed, unless you are in the bunker.
// A black-out with the report, then you are back in Bunker 1. Nothing is lost but the front-row bonus.
const RESPAWN = 5;
const _dp = new THREE.Vector3();
let kiaShown = -1;
function checkDeath() {
  if (!booted || body.dead) return;
  const eye = eyePos(_dp);
  const sheltered = !body.driving && inBunker(body.pos);
  const j = myJeep();
  for (const e of active) {
    if (!(e instanceof Explosion) || e.shockR == null) continue;
    // your jeep, parked or driven: wrecked in the red ring (the base is out of reach)
    if (!e.jeepDone) {
      const dj = j.pos.distanceTo(e.pos);
      if (e.shockR >= dj) {
        e.jeepDone = true;
        if (dj < e.B.redR * 0.8 && !insideFence(j.pos.x, j.pos.z)) {
          const ji = jeeps.indexOf(j);
          wreckJeep(ji);
          if (isClient()) send({ t: 'wreck', j: ji }); else hostSend({ t: 'wreck', s: net.slot, j: ji });
        }
      }
    }
    if (e.deathDone) continue;
    const d = eye.distanceTo(e.pos);
    const ps = P.overpressureAt(e.B, d);
    const heat = d < e.B.redR && ps < 35; // only the heat kills out here: it comes with the flash
    if (!(e.shockR >= d || (heat && e.t > 0.4))) continue;
    e.deathDone = true;
    if (d < e.B.redR && !sheltered) { die(e, d, ps); return; }
  }
}
function die(e, d, ps) {
  body.dead = true;
  body.deadT = RESPAWN;
  if (body.driving) { if (body.seat === 0) myJeep().speed = 0; body.driving = false; body.seat = 0; }
  keys.clear();
  follow = null; followOn = false;
  closeMap();
  const cause = d < e.B.fbRmax ? 'ENGULFED BY THE FIREBALL' : ps >= 35 ? 'BLAST OVERPRESSURE' : 'THERMAL RADIATION';
  ui.showKia({ what: e.item.name.toUpperCase(), dist: P.fmtDist(d) + ' FROM GROUND ZERO', cause, ps: P.fmtPressure(ps) });
  kiaShown = -1;
  ui.setKiaCount(RESPAWN);
  audio.ui('deny');
  ui.setDanger(null);
  if (isClient()) send({ t: 'kia', item: e.item.name, d: Math.round(d) });
  else sayAll(`${online() ? nameOf(net.slot) + ' ' : ''}KILLED IN ACTION · ${e.item.name.toUpperCase()} · ${P.fmtDist(d)} FROM GROUND ZERO`, 'bad');
}
function tickDead(dtReal) {
  if (!body.dead) return;
  body.deadT -= dtReal;
  const s = Math.max(0, Math.ceil(body.deadT));
  if (s !== kiaShown) { kiaShown = s; ui.setKiaCount(body.deadT); }
  if (body.deadT > 0) return;
  toSpawn();
  camera.position.copy(eyePos());
  ui.hideKia();
  ui.log('BACK IN BUNKER 1 · E: THE JEEP WAITS AT THE MOTOR POOL', 'ok');
}

// the strip under the top bar: are you safe where you stand?
let dangerT = 0, alarmT = 0;
const DANGER_RANK = { safe: 0, front: 1, lethal: 2, armed: 3, incoming: 4 };
function updateDanger(dtReal) {
  dangerT += dtReal; alarmT -= dtReal;
  if (dangerT < 0.15) return;
  dangerT = 0;
  if (!booted || body.dead || tsar.on) { ui.setDanger(null); return; }
  const eye = eyePos(_dp);
  const sheltered = !body.driving && inBunker(body.pos);
  let best = null;
  const consider = (level, title, text) => { if (!best || DANGER_RANK[level] > DANGER_RANK[best.level]) best = { level, title, text }; };
  let anyLive = false;
  // blasts whose shock is still on its way to you
  for (const e of active) {
    if (!(e instanceof Explosion) || e.shockR == null || e.deathDone) continue;
    anyLive = true;
    const d = eye.distanceTo(e.pos);
    if (sheltered || d >= e.B.redR || e.shockR >= d) continue;
    const left = Math.max(0, e.t0 + P.observerReport(e.B, d).tArr - gameTime);
    consider('incoming', 'SHOCK INCOMING', `${e.item.name.toUpperCase()} · YOU ARE INSIDE THE RED RING · ${left.toFixed(1)} s`);
  }
  // devices on the range (a rocket's ring is where it will land)
  for (const dev of devices.list) {
    if (dev.fired) continue;
    anyLive = true;
    if (sheltered) continue;
    const d = eye.distanceTo(devices.blastPoint(dev));
    const name = dev.item.name.toUpperCase();
    if (d < dev.B.redR) {
      if (dev.pending) consider('armed', 'ARMED · GET CLEAR', `${name} · RED RING ${P.fmtDist(dev.B.redR)} · YOU ARE AT ${P.fmtDist(d)}`);
      else consider('lethal', 'RED RING', `${name} · ${P.fmtDist(d)} · LETHAL IF IT GOES OFF · THE BUNKER IS SAFE`);
    } else if (d < dev.B.yellowR) consider('front', 'FRONT ROW', `${name} · ${P.fmtDist(d)} · BONUS PAY, RISK OF INJURY`);
  }
  if (sheltered && anyLive) consider('safe', 'BUNKER · SAFE', 'THE BLAST CANNOT REACH YOU HERE');
  ui.setDanger(best);
  if (best && (best.level === 'armed' || best.level === 'incoming') && alarmT <= 0) {
    audio.ui('alarm');
    alarmT = best.level === 'incoming' ? 1.2 : 2.5;
  }
}

// engines: your jeep, friends' jeeps on the move, the aircraft (loudness from the distance)
const engines = new Map();   // key -> { lp, seen }
function engine(key, kind, pos, base, ref, pitch) {
  const d = camera.position.distanceTo(pos);
  const g = base * ref * ref / (ref * ref + d * d);
  if (g < 0.003) return;
  let e = engines.get(key);
  if (!e) { const lp = audio.loop(kind); if (!lp) return; e = { lp, seen: false }; engines.set(key, e); }
  e.seen = true;
  e.lp.set(g, pitch);
}
function updateEngines() {
  for (const e of engines.values()) e.seen = false;
  if (booted && audio.ctx) {
    const mine = myJeep();
    for (const j of jeeps) {
      const me = j === mine;
      if (me ? body.driving : Math.abs(j.speed) > 0.3) engine('j' + j.slot, 'jeep', j.pos, me ? 0.16 : 0.3, me ? 9 : 30, 0.3 + Math.min(1, Math.abs(j.speed) / 30));
    }
    for (const d of fleet.list) {
      if (d.kind === 'heli') engine('f' + d.id, 'rotor', d.pos, 0.6 * d.rotor, 120, Math.max(0.05, d.rotor));
      else engine('f' + d.id, 'prop', d.pos, 0.6, 300, 1);
    }
  }
  for (const [k, e] of engines) if (!e.seen) { e.lp.stop(); engines.delete(k); }
}

// the E prompt under the crosshair
let promptText = '';
function updatePrompt() {
  const t = booted && !tsar.on && !tmap.isOpen() && !anyModal() ? interactHint() : '';
  if (t !== promptText) { promptText = t; ui.setPrompt(t); }
}

// ---------- the bunker marker ----------
// out on the range a small tag shows where the bunker is (at the screen edge when it is behind you)
const bunkerTagEl = $id('bunkerTag'), bunkerDistEl = $id('bunkerDist');
const _bt = new THREE.Vector3();
let bunkerTagOn = null;
function updateBunkerTag() {
  const d = Math.hypot(camera.position.x, camera.position.z);
  const show = booted && !tsar.on && !station && !tmap.isOpen() && !body.dead && d > 25;
  if (show !== bunkerTagOn) { bunkerTagOn = show; bunkerTagEl.classList.toggle('hidden', !show); }
  if (!show) return;
  _bt.set(0, 4.2, 0).project(camera);
  const behind = _bt.z > 1;
  let x = _bt.x, y = _bt.y;
  if (behind) { x = -x; y = -y; }
  const edge = behind || Math.abs(x) > 0.94 || Math.abs(y) > 0.9;
  if (edge) { const k = Math.max(Math.abs(x) / 0.94, Math.abs(y) / 0.9, 1e-6); x /= k; y /= k; if (behind) y = Math.min(y, -0.6); }
  bunkerTagEl.style.left = ((x + 1) / 2 * innerWidth).toFixed(1) + 'px';
  bunkerTagEl.style.top = ((1 - y) / 2 * innerHeight + (edge ? 18 : 0)).toFixed(1) + 'px';
  bunkerTagEl.classList.toggle('edge', edge);
  bunkerDistEl.textContent = P.fmtDist(d);
}

// ---------- Build C: the Tsar Bomba ending ----------
// Countdown (10 s, siren), the flash from far away, the shock front reaching the base (time is steered
// so it arrives in about 12 s, the buildings fall), the cloud from 100 km at fast-forward, then the
// final report. Nobody dies in it; Escape skips; the host decides: rebuild the base or start over.
const TSAR_ID = 'n50mt';
const tsar = { on: false, phase: '', t: 0, dev: null, e: null, gz: new THREE.Vector3(), u: new THREE.Vector3(), side: new THREE.Vector3(), dBase: 0, fell: 0, sirenT: 0, hit: false };
const tsEl = { root: $id('tsar'), count: $id('tsCount'), num: $id('tsNum'), cap: $id('tsCaption'), skip: $id('tsSkip'), end: $id('tsEnd'),
  line: $id('tsLine'), stats: $id('tsStats'), btns: $id('tsBtns'), wait: $id('tsWait'), title: document.querySelector('#tsEnd h1') };
function tsarShow() {
  tsar.on = true;
  keys.clear(); stopHold();
  follow = null; followOn = false;
  if (osOn) powerOff();
  if (station === 'rack') leaveRack(); else if (station === 'crate') leaveCrate(); else if (station) leaveStation();
  closeMap();
  tsEl.root.classList.remove('hidden');
  tsEl.end.classList.add('hidden');
  tsEl.skip.classList.remove('hidden');
  ui.setDanger(null);
}
function tsarCountdown(dev) {
  tsarShow();
  Object.assign(tsar, { phase: 'count', t: 0, dev, e: null, fell: 0, sirenT: 0, hit: false });
  tsar.gz.copy(dev.pos);
  tsEl.count.classList.remove('hidden');
  tsEl.cap.innerHTML = '';
  if (!isClient()) { hostSend({ t: 'tsar', id: dev.id }); sayAll('TSAR BOMBA ARMED · 10 SECONDS', 'bad'); }
}
// the blast is in (host: the countdown ended; a friend: the host's 'act' arrived)
function tsarBlast(e) {
  e.deathDone = true; e.jeepDone = true;   // the ending kills nobody
  if (!tsar.on) tsarShow();
  Object.assign(tsar, { phase: 'flash', t: 0, e });
  tsar.gz.copy(e.pos);
  const dx = -e.pos.x, dz = -e.pos.z;
  tsar.dBase = Math.hypot(dx, dz);
  tsar.u.set(dx, 0, dz).divideScalar(tsar.dBase || 1);     // from ground zero toward the base
  if (tsar.dBase < 1) tsar.u.set(0, 0, 1);
  tsar.side.set(-tsar.u.z, 0, tsar.u.x);
  tsar.hit = tsar.dBase < e.B.redR * 1.5;
  tsEl.count.classList.add('hidden');
  timeScale = 1;
  tsarCaption('T+0', `AN602 · ${P.fmtYield(e.item.yieldKg)} · FIREBALL ${P.fmtDist(e.B.fbRmax * 2)} ACROSS`);
}
function tsarCaption(big, text) { tsEl.cap.innerHTML = `<b>${big}</b>${text}`; }
function tsarCam(pos, look) {
  camera.position.copy(pos);
  const gy = groundHeight(pos.x, pos.z) + 2;
  if (camera.position.y < gy) camera.position.y = gy;
  lookAt(look);
}
const _tp = new THREE.Vector3(), _tl = new THREE.Vector3();
function tsarTick(dt) {
  const T = tsar, e = T.e;
  T.t += dt;
  if (T.phase === 'count') {
    // gone (the range was cleared) before it went off
    if (!devices.list.includes(T.dev) || T.dev.fired && !e) { if (!isClient()) { tsarAbort(); hostSend({ t: 'tsarAbort' }); } return; }
    const left = Math.max(0, 10 - T.t);
    tsEl.num.textContent = Math.ceil(left);
    if ((T.sirenT -= dt) <= 0) { audio.siren(2.4); T.sirenT = 2.5; }
    const a = T.t * 0.12, r = 26 - T.t * 1.2;
    tsarCam(_tp.copy(T.gz).add(_tl.set(Math.cos(a) * r, 5 + T.t * 0.4, Math.sin(a) * r)), _tl.copy(T.gz).setY(T.gz.y + 1.6));
    if (left <= 0 && !isClient() && !T.dev.fired) activate(T.dev);
    return;
  }
  if (!e) return;
  const B = e.B;
  if (T.phase === 'flash') {
    // from far off to the side: the fireball swells over the horizon
    const D = Math.min(60000, Math.max(4000, B.fbRmax * 8));
    tsarCam(_tp.copy(T.gz).addScaledVector(T.side, D).addScaledVector(T.u, D * 0.35).setY(T.gz.y + 40), _tl.copy(T.gz).setY(T.gz.y + B.fbRmax * 0.7));
    if (T.t > 4.5) { T.phase = 'shock'; T.t = 0; }
    return;
  }
  if (T.phase === 'shock') {
    // behind the base, looking toward ground zero: the front comes in over the buildings
    tsarCam(_tp.copy(T.u).multiplyScalar(110).setY(20), _tl.copy(T.u).multiplyScalar(-60).setY(9));
    const arrive = e.t0 + P.observerReport(B, Math.max(1, T.dBase - 120)).tArr - gameTime;
    timeScale = arrive > 0 ? Math.max(1, Math.min(400, arrive / Math.max(0.5, 11 - T.t))) : 1;
    const secs = Math.max(0, gameTime - e.t0);
    tsarCaption(`T+${secs < 120 ? Math.round(secs) + ' s' : (secs / 60).toFixed(1) + ' min'}`, arrive > 0
      ? `THE SHOCK FRONT · ${P.fmtDist(Math.max(0, T.dBase - (e.shockR || 0)))} TO THE BASE`
      : T.hit ? 'THE SHOCK FRONT REACHES THE BASE' : 'THE SHOCK FRONT PASSES · THE BASE HOLDS');
    if (T.hit && e.shockR != null) base.collapse(T.gz.x, T.gz.z, e.shockR, (b) => {
      T.fell++;
      for (let k = 0; k < 4; k++) {
        const s = 5 + Math.random() * 8;
        smoke.spawn({ x: b.x + (Math.random() - 0.5) * 8, y: s * 0.4, z: b.z + (Math.random() - 0.5) * 8, vx: T.u.x * 6, vy: 1.5, vz: T.u.z * 6,
          size: s, grow: 1.2, life: 50, alpha: 0.6, r: 0.62, g: 0.55, b: 0.45, drag: 0.5, buoy: 0.1 });
      }
    });
    if (arrive <= 0 && (T.holdT = (T.holdT || 0) + dt) > 6) { T.phase = 'cloud'; T.t = 0; T.holdT = 0; }
    return;
  }
  if (T.phase === 'cloud') {
    // pull back to see the whole cloud, minutes passing in seconds
    timeScale = 40;
    const k = Math.min(1, T.t / 10), D = 30000 + 70000 * k;
    tsarCam(_tp.copy(T.gz).addScaledVector(T.side, D).addScaledVector(T.u, -D * 0.2).setY(T.gz.y + 1500 + 5000 * k), _tl.copy(T.gz).setY(T.gz.y + Math.min(30000, D * 0.25)));
    tsarCaption(`T+${((gameTime - e.t0) / 60).toFixed(0)} min`, 'THE CLOUD PUNCHES INTO THE STRATOSPHERE · SEEN FROM 100 KM');
    if (T.t > 10) tsarReport();
    return;
  }
  if (T.phase === 'end') {
    // the report is up: the cloud view drifts slowly behind it
    const D = 100000;
    tsarCam(_tp.copy(T.gz).addScaledVector(T.side, D).addScaledVector(T.u, -D * 0.2 + T.t * 200).setY(T.gz.y + 6500), _tl.copy(T.gz).setY(T.gz.y + 25000));
  }
}
function tsarSkip() {
  const T = tsar;
  if (T.phase === 'count') { if (!isClient() && T.dev && !T.dev.fired) { T.t = 10; } return; }
  if (T.phase === 'end' || !T.e) return;
  if (T.hit) base.collapse(T.gz.x, T.gz.z, 1e9);
  tsarReport();
}
function tsarReport() {
  const T = tsar, e = T.e;
  T.phase = 'end'; T.t = 0;
  applyTime(timeIndex);
  tsEl.cap.innerHTML = '';
  tsEl.skip.classList.add('hidden');
  tsEl.end.classList.remove('hidden');
  document.exitPointerLock?.();
  tsEl.title.textContent = T.hit ? 'THE BASE IS GONE' : 'THE BASE HOLDS';
  tsEl.line.textContent = T.hit
    ? `${P.fmtYield(e.item.yieldKg)} at ${P.fmtDist(T.dBase)} from Bunker 1. Every building is down; the crews in the bunker walked out into the dust.`
    : `${P.fmtYield(e.item.yieldKg)}, set off ${P.fmtDist(T.dBase)} away: far enough. The windows rattled, and that was all.`;
  const s = eco?.stats || {};
  const cell = (k, v) => `<div><small>${k}</small><b>${v}</b></div>`;
  tsEl.stats.innerHTML = cell('EARNED', fmtMoney(s.earned || 0)) + cell('SPENT', fmtMoney(s.spent || 0)) + cell('BLASTS', s.blasts || 0)
    + cell('BIGGEST', P.fmtYield(Math.max(s.biggest || 0, e.item.yieldKg))) + cell('DEVICES TESTED', eco?.ever?.size ?? 0) + cell('TIME ON RANGE', fmtPlayed(played));
  tsEl.btns.classList.toggle('hidden', isClient());
  tsEl.wait.classList.toggle('hidden', !isClient());
}
// the host's choice (friends get it as 'tsarEnd')
function tsarChoose(over) {
  if (isClient()) return;
  if (over) { newRange(eco?.mode || 'career'); hostSend(syncMsg()); }
  hostSend({ t: 'tsarEnd', over });
  tsarFinish(over);
}
function tsarFinish(over) {
  base.restore();
  tsarAbort();
  toSpawn();
  setView('eyes');
  camera.position.copy(eyePos());
  ui.log(over ? 'A NEW RANGE · BUNKER 1 IS STANDING AGAIN' : 'THE BASE IS REBUILT · RANGE 7 IS OPEN AGAIN', 'ok');
  canvas.requestPointerLock?.();
}
function tsarAbort() {
  if (!tsar.on) return;
  Object.assign(tsar, { on: false, phase: '', dev: null, e: null, holdT: 0 });
  tsEl.root.classList.add('hidden');
  applyTime(timeIndex);
}
$id('tsContinue').onclick = () => tsarChoose(false);
$id('tsOver').onclick = () => tsarChoose(true);

// ---------- loop ----------
let dtLast = 0, realTime = 0, booted = false, lastFrameMs = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  now = now ?? performance.now();
  // frame rate limit: skip this display refresh if it comes too early (1 ms slack for vsync jitter)
  if (settings.maxFps > 0 && now - lastFrameMs < 1000 / settings.maxFps - 1) return;
  const dtReal = Math.min(Math.max(now - lastFrameMs, 0) / 1000, 0.1);
  lastFrameMs = now;
  dtLast = dtReal;
  realTime += dtReal;
  const dt = dtReal * timeScale;
  gameTime += dt;

  // travelling sounds and chain steps
  for (let i = 0; i < queue.length; i++) if (queue[i].at <= gameTime) { const q = queue[i]; queue.splice(i, 1); i--; q.fn(); }

  // blasts and rockets (sub-stepped when fast-forwarding)
  const steps = Math.min(6, Math.max(1, Math.ceil(dt / 0.25)));
  for (let s = 0; s < steps; s++) for (let i = 0; i < active.length; i++) if (!active[i].done) active[i].update(dt / steps);
  for (let i = active.length - 1; i >= 0; i--) if (active[i].done) active.splice(i, 1);
  if (!isClient()) sympathetic(); // online the host decides what sets off what

  updateFires();
  smoke.update(dt, camera);
  debris.update(dt);
  sparks.update(dt);
  craters.update(dt);
  devices.ageSpent(dt);
  world.update(dtReal, realTime);

  // Part 6: the aircraft (on game time), the base, the weather, the jeeps
  const fev = fleet.update(dt);
  if (!isClient()) for (const ev of fev) onFleetEvent(ev);
  tickWind(dt);
  base.update(dtReal, realTime, world.wind);
  for (let i = wrecks.length - 1; i >= 0; i--) if ((wrecks[i].t -= dt) <= 0) { scene.remove(wrecks[i].obj); wrecks.splice(i, 1); }
  const mineJ = myJeep();
  // every jeep but the one you drive follows its driver's updates (as a passenger yours does too)
  for (const j of jeeps) if (!(j === mineJ && isDriver())) j.updateRemote(dtReal);

  if (!tsar.on) moveCamera(dtReal);
  if (!tsar.on) checkDeath();
  tickDead(dtReal);
  if (tsar.on) tsarTick(dtReal);
  applyCamera(realTime);
  if (!tsar.on) bunker.applyView(camera, dtReal);
  updateBunkerTag();
  camera.updateMatrixWorld();
  bunkerTick(dtReal);
  updateGhost();
  updateAim();
  updateShocks();
  updateExposure(dtReal);
  renderer.info.reset(); // counts every pass of the frame (autoReset is off)
  // the tactical map covers the screen: draw it instead of the 3D view
  if (tmap.isOpen()) tmap.draw(dtReal);
  else composer.render();

  updateInstruments(dtReal);
  updateDanger(dtReal);
  updatePrompt();
  updateEngines();
  if (booted) { tickSave(dtReal); flushReport(); netTick(dtReal); }
  crew.update(dtReal, camera);
  crew.driver(net.slot || 0, isDriver() && !body.dead ? myJeep() : null, dtReal);
  fpsN++; fpsT += dtReal;
  if (fpsT > 0.5) {
    ui.setFps(Math.round(fpsN / fpsT)); fpsN = 0; fpsT = 0;
    if (settings.showStats) {
      const i = renderer.info.render;
      // two short lines (one long one squeezed the T+ clock into two lines at 1280 px)
      ui.setStats(`${i.calls} CALLS · ${(i.triangles / 1000).toFixed(0)}K TRIS\n${smoke.count ?? 0} SMOKE · ${Math.round(innerWidth * pixelRatio())}×${Math.round(innerHeight * pixelRatio())}`);
    }
  }
}

// ---------- boot ----------
// settings first (shadows, MSAA, tone mapping), so the compile below builds every shader once, in its final form
applySettings();
// compile every shader now (fireball, crater, debris colours), so the first blast does not stutter
{
  const warm = makeFireball(world, 0, sys.fx);
  const unwarm = warmBlastFx(world);
  craters.add(P.makeBlast({ kind: 'he', yieldKg: 1 }), 0, -1e5);
  // into the composer's target, like every frame (Part E: compiled for the screen, three built the
  // tone-mapped sRGB variants the frames never use, and compiled every shader again on the first blast)
  renderer.setRenderTarget(composer.readBuffer);
  renderer.compile(scene, camera);
  renderer.setRenderTarget(null);
  scene.remove(warm);            // its material stays alive, so its program stays compiled (see warmBlastFx)
  unwarm();
  craters.clear();
}
select(selected);
setTool(tool);
setTimeIndex(timeIndex);
setSpeed(10);
toSpawn();
camera.position.copy(eyePos());
setWind(null);
ui.renderChain(devices);
resize();

// boot card: continue the newest save, start a new range, or pick a save
function enter(after, lock = true) {
  audio.start();
  audio.setAmbience(settings.ambience);
  document.getElementById('boot').classList.add('gone');
  booted = true;
  after();
  if (lock) canvas.requestPointerLock?.();
  ui.setLockHint(true);
}
{
  const box = document.getElementById('bootActions');
  const saves = listSaves();
  const btn = (text, cls, fn, sub) => {
    const b = document.createElement('button');
    b.className = 'btn ' + cls;
    b.textContent = text;
    b.onclick = fn;
    box.appendChild(b);
    if (sub) { const s = document.createElement('div'); s.className = 'sub'; s.textContent = sub; box.appendChild(s); }
  };
  const hello = (mode) => ui.log(mode === 'sandbox'
    ? 'SANDBOX · EVERYTHING UNLOCKED AND FREE · HOLD TAB FOR THE PANELS · 1 TAKE A DEVICE · 2 DETONATOR'
    : 'CAREER · START WITH THE FREE KIT, EARN FROM EVERY TEST, BUY AND CLEAR TIERS AT THE QUARTERMASTER IN THE BASE (M: MAP)', 'ok');
  const start = (mode) => enter(() => { newRange(mode); hello(mode); });
  // two side-by-side buttons: a new career or a new sandbox
  const pair = (cls) => {
    const row = document.createElement('div');
    row.className = 'row2';
    box.appendChild(row);
    for (const [text, mode, title] of [['NEW CAREER', 'career', 'Start with $800 and the free kit, earn your way up the tiers'], ['SANDBOX', 'sandbox', 'Everything unlocked and free, nothing paid']]) {
      const b = document.createElement('button');
      b.className = 'btn ' + (mode === 'career' ? cls : '');
      b.textContent = text; b.title = title;
      b.onclick = () => start(mode);
      row.appendChild(b);
    }
  };
  const subOf = (s) => `${fmtWhen(s.updated)} · ${s.mode === 'sandbox' ? 'sandbox' : s.money != null ? `${fmtMoney(s.money)} · tier ${s.tier}` : 'old save'} · ${s.devices} devices · played ${fmtPlayed(s.played)}`;
  const bootMain = () => {
    box.innerHTML = '';
    $id('bootHost').classList.remove('hidden');
    if (saves.length) {
      const s = saves[0];
      btn('CONTINUE · ' + s.name.toUpperCase(), 'big', () => enter(() => { if (!loadSave(s.id)) newRange(); }), subOf(s));
      pair('');
      // the list only: nothing loads until you press LOAD on a save (the newest one is already shown behind it)
      btn(`SAVES (${saves.length})`, 'ghost', () => enter(() => { ui.openModal('saves', true); ui.renderSaves(); }, false));
    } else {
      pair('big');
    }
  };
  bootMain();
  // v1.3: HOST first asks which range friends join: one of the saves, or a new career / sandbox
  const hostWith = (fn) => enter(() => { fn(); openOnline(); hostGame().then(() => renderOnline(), () => {}); }, false);
  $id('bootHost').onclick = () => {
    box.innerHTML = '';
    $id('bootHost').classList.add('hidden');
    const h = document.createElement('div');
    h.className = 'boot-pick';
    h.innerHTML = '<b>HOST WHICH RANGE?</b><span>friends join it with the 5-letter code</span>';
    box.appendChild(h);
    const list = document.createElement('div');
    list.className = 'boot-pick-list';
    box.appendChild(list);
    for (const s of saves) {
      const b = document.createElement('button');
      b.className = 'btn';
      b.innerHTML = `<b></b><small></small>`;
      b.querySelector('b').textContent = 'HOST · ' + s.name.toUpperCase();
      b.querySelector('small').textContent = subOf(s);
      b.onclick = () => hostWith(() => { if (!loadSave(s.id)) newRange('career'); });
      list.appendChild(b);
    }
    const row = document.createElement('div');
    row.className = 'row2';
    box.appendChild(row);
    for (const [text, mode] of [['NEW CAREER', 'career'], ['NEW SANDBOX', 'sandbox']]) {
      const b = document.createElement('button');
      b.className = 'btn ' + (saves.length ? 'ghost' : 'big');
      b.textContent = 'HOST · ' + text;
      b.onclick = () => hostWith(() => { newRange(mode); hello(mode); });
      row.appendChild(b);
    }
    btn('BACK', 'ghost', bootMain);
  };
  // the newest save's range shows behind the card; otherwise a free fountain
  if (!saves.length || !(() => { const r = readSave(saves[0].id); if (r.data) { restore(r.data); return true; } return false; })()) {
    select(itemById('fountain'));
    placeAhead();
  }
  saveDirty = false;

  // join a friend straight from the boot card (a shared link fills in the code: ?join=ABCDE)
  const codeIn = $id('bootCode');
  codeIn.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') $id('bootJoin').click(); };
  $id('bootJoin').onclick = () => {
    const code = codeIn.value.trim().toUpperCase();
    if (!/^[A-Z]{5}$/.test(code)) { codeIn.focus(); $id('bootLoad').textContent = 'A ROOM CODE IS 5 LETTERS'; return; }
    enter(() => joinGame(code).then(ok => { if (!ok) { backToOwn(); openOnline(); } }));
  };
  const q = new URLSearchParams(location.search).get('join');
  if (q && /^[A-Za-z]{5}$/.test(q)) {
    codeIn.value = q.toUpperCase();
    $id('bootJoin').classList.add('big');
    $id('bootJoin').textContent = 'JOIN ' + q.toUpperCase();
  }
}
document.getElementById('bootLoad').textContent = 'RANGE READY';
let bootReady = true;

// For the games hub's party system (party-adapter.js): the leader hosts, the others join.
function enterDefault() {
  const s = listSaves()[0];
  enter(() => { if (!(s && loadSave(s.id))) newRange('career'); }, false);
}
window.RocketSim = {
  ready: () => bootReady,
  setName(n) { if (n) { myName = String(n).slice(0, 16); renderOnline(); } },
  async hostRoom() { if (!booted) enterDefault(); return hostGame(); },
  async joinRoom(code) {
    if (!booted) enter(() => {}, false);
    if (!(await joinGame(code))) { backToOwn(); throw new Error(document.getElementById('netStatus').textContent || 'Could not join'); }
  },
};
frame();
