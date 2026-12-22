// Slice 1 (design 23): the shop, stock you can take and put back, dropped and thrown items, two to four players over
// PeerJS. This file connects the parts: session (rules and sync) -> world views (shop, stock, loose items, other
// players, your arms), input, menus, and the frame loop.
import * as THREE from 'three';
import { RATES } from './config.js';
import { SET, loadSettings } from './core/settings.js';
import { t, setLang, defaultLang, applyDom, itemName, kg, getLang } from './core/i18n.js';
import { newSeed } from './core/rng.js';
import { generate } from './gen/generate.js';
import { ITEMS } from './data/items.js';
import { MOODS } from './data/sections.js';
import { dimsOf } from './data/shapes.js';
import { reactOf, massOf } from './data/models.js';
import { NET, on, send, broadcast, hostRoom, joinRoom, leaveNet } from './net/net.js';
import { Session, throwSpeed } from './game/session.js';
import { loadPhysics, Physics } from './game/physics.js';
import { LocalPlayer, slotGrid, findTarget } from './game/player.js';
import { ViewModel } from './game/viewmodel.js';
import { Avatars } from './game/avatars.js';
import { buildShop } from './world/build.js';
import { buildProductAtlas } from './world/labels.js';
import { StockView, ItemPool, productMaterials } from './world/stockview.js';
import { loadFixtures, loadSections, redrawLabels } from './world/models.js';
import { Effects } from './world/effects.js';
import { makeRenderer, applyScale, Lights } from './world/env.js';
import { Hud, instName } from './ui/hud.js';
import { Menu, SettingsBoard } from './ui/menu.js';

const $ = id => document.getElementById(id);
const Y = new THREE.Vector3(0, 1, 0);
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _m = new THREE.Matrix4(), _f = new THREE.Vector3();

let renderer, scene, camera, lights, atlas, pmats, stock, pool, fx, vm, avatars, physics, player, hud, menu, board, canvas;
let session = null, L = null, shop = null, grid = null, shownFn = () => 0;
let mode = 'menu';                 // 'menu' (menu, lobby) | 'game' (in the shop)
let target = null, menuT = 0, suppressPause = false, joinTimer = 0;
const floor = new Map();           // oid -> {h, settled}
const names = new Map();           // pid -> name, for "joined" / "left" messages
let namesReady = false;

// ---------- world ----------
function disposeShop(s) {
  scene.remove(s.root);
  const mats = new Set();
  s.root.traverse(o => { o.geometry?.dispose(); if (o.material) for (const m of [].concat(o.material)) mats.add(m); });
  for (const m of [...mats, ...Object.values(s.mats)]) m.dispose();      // the canvas textures are shared (build.js TEX)
  s.signTex?.dispose();
}
function buildVisuals() {
  if (shop) disposeShop(shop);
  shop = buildShop(L, getLang());
  scene.add(shop.root);
  stock.build(L, shownFn, getLang());
}
// real models of the sections this shop sells: until a file is here its items are simple shapes
function fetchModels() {
  loadSections(L, getLang, () => { stock.build(L, shownFn, getLang()); pool.refresh(); vm.pool.refresh(); }).catch(e => console.error(e));
}
function loadLayout(layout, shown) {
  L = layout; shownFn = shown;
  clearFloor();
  avatars.clear();
  fx.clear();
  buildVisuals();
  fetchModels();
  physics.buildShop(shop, L);
  grid = slotGrid(L);
  lights.fit(L);
  target = null;
}
function clearFloor() { for (const v of floor.values()) pool.remove(v.h); floor.clear(); }
function menuShop() {
  const layout = generate(newSeed());
  loadLayout(layout, s => layout.slots[s].count);
  menuT = 0;
}

// ---------- session ----------
const transport = () => ({
  get role() { return NET.role; }, get id() { return NET.id; }, set id(v) { NET.id = v; },
  send: (to, m) => send(to, m), broadcast: m => broadcast(m), on: (type, fn) => on(type, fn),
});
const me = () => session?.players.get(session.me) || null;
function refreshCarry() { const m = me(); if (m) hud.setCarry(m, session.weight(m)); }
function message(key, vars) { if (mode === 'game') hud.toast(key, vars); else menu.msg(key, vars); }
function moodName() { const m = MOODS[L?.mood]; return m && L.mood !== 'normal' ? t('hud.mood', { m: m[getLang()] || m.en }) : ''; }

const hooks = {
  layout: layout => {
    loadLayout(layout, s => session.shownCount(s));
    vm.setHands([null, null]);
    refreshCarry();
    hud.setRound(session.round, layout.tier, moodName());
  },
  stock: (s, c) => stock.setCount(s, c),
  inv: pid => { if (pid === session.me) { vm.setHands(me().hands); refreshCarry(); } },
  objAdd: (o, vel) => {
    const it = ITEMS[o.i];
    floor.set(o.o, { h: pool.add(o.i, o.st), settled: false });
    if (session.isHost) physics.addItem(o, dimsOf(it, o.st), massOf(it, o.st), vel, o.st ? 0 : reactOf(it)?.speed || 0);
  },
  react: (o, dir) => {
    const v = floor.get(o.o), it = ITEMS[o.i];
    if (v) { pool.remove(v.h); v.h = pool.add(o.i, 1); v.settled = false; }
    if (session.isHost) physics.reshape(o.o, dimsOf(it, 1), massOf(it, 1));
    fx.react(o, dir);
  },
  objDel: o => {
    const v = floor.get(o.o);
    if (v) { pool.remove(v.h); floor.delete(o.o); }
    if (session.isHost) physics.removeItem(o.o);
  },
  result: (kind, ok, why) => {
    if (!ok && why) hud.toast(why);
    if (ok && kind === 'PUT') vm.play('put', 0);
  },
  players: () => {
    if (!session) return;
    for (const p of session.players.values()) {
      if (!names.has(p.pid) && p.pid !== session.me && namesReady) message('net.joined', { name: p.name });
      names.set(p.pid, p.name);
    }
    namesReady = true;
    if (!$('lobby').hidden) menu.lobby(session, NET.code);
  },
  state: () => onState(),
  toast: key => {
    if (key === 'net.version' || key === 'net.full') { leaveGame(); menu.msg(key); return; }
    message(key);
  },
  spawn: (pos, yaw) => player.spawn(pos, yaw),
  fix: p => { player.pos = { x: p[0], y: p[1], z: p[2] }; player.vel = { x: 0, y: 0, z: 0 }; physics.teleportPlayer(player.pos); },
  left: pid => { avatars.remove(pid); const n = names.get(pid); names.delete(pid); if (n) message('net.left', { name: n }); },
};

function newSession() {
  session = new Session(transport(), hooks);
  names.clear(); namesReady = false;
  return session;
}
function onState() {
  if (!session) return;
  clearTimeout(joinTimer);
  menu.setBusy(false); menu.msg(null);
  if (session.state === 'LOBBY') {
    mode = 'menu';
    hud.show(false);
    menu.show('lobby');
    menu.lobby(session, NET.code);
  } else if (session.state === 'SHOP') {
    mode = 'game';
    menu.show(null);
    hud.show(true);
    hud.setHelp(session.isHost);
    hud.setWallet(session.wallet);
    hud.setRound(session.round, L?.tier, moodName());
    refreshCarry();
    hud.clickPlay(document.pointerLockElement !== canvas && !board.open);
  }
}
async function hostGame(name) {
  menu.setBusy(true);
  try {
    await hostRoom();
    newSession().hostOpen(name);
  } catch (e) { leaveNet(); menu.setBusy(false); menu.msg(netKey(e)); }
}
async function joinGame(name, code) {
  menu.setBusy(true);
  try {
    await joinRoom(code);
    newSession().join(name);
    joinTimer = setTimeout(() => { if (session && session.state === 'MENU') { leaveGame(); menu.msg('net.timeout'); } }, 12000);
  } catch (e) { leaveNet(); menu.setBusy(false); menu.msg(netKey(e)); }
}
function soloGame(name) {
  leaveNet();
  newSession().hostOpen(name);
  session.startRound();
}
const netKey = e => (e?.message || '').startsWith('net.') ? e.message : 'net.failed';
function leaveGame() {
  clearTimeout(joinTimer);
  leaveNet();
  session = null;
  mode = 'menu';
  hud.closeInv(); hud.show(false); board.hide();
  if (document.pointerLockElement) document.exitPointerLock();
  menuShop();
  menu.show('menu'); menu.setBusy(false); menu.msg(null);
}
NET.onDrop = pid => {
  if (!session) return;
  if (NET.role === 'host') session.playerLeft(pid);
  else if (pid === 'p0') { leaveGame(); menu.msg('net.hostLeft'); }
};

// ---------- actions (design 22) ----------
function doUse() {
  if (!target) return;
  if (target.type === 'slot' && target.take) {
    const it = ITEMS[L.slots[target.slot].it];
    if (!it.pickable) { hud.toast('deny.heavy'); return; }
    session.request('GRAB', { s: target.slot });
    vm.play('grab', 0);
  } else if (target.type === 'obj') {
    const o = session.objects.get(target.o);
    if (!o) return;
    if (!ITEMS[o.i].pickable) { hud.toast('deny.heavy'); return; }
    session.request('PICK', { o: target.o });
    vm.play('grab', 0);
  }
}
function doPutBack() {
  const inst = me()?.hands[0];
  if (!inst || !target || target.type !== 'slot') return;
  if (target.put) { session.request('PUT', { s: target.slot, u: inst.u }); return; }
  const s = L.slots[target.slot];
  hud.toast(inst.i === s.it && inst.st ? 'deny.opened' : inst.i !== s.it ? 'deny.wrongSlot' : 'deny.slotFull');
}
// drop (a gentle toss) or throw (design 6.3 speed by mass) an item you carry
function doDrop(inst, throwIt) {
  if (!inst) return;
  const it = ITEMS[inst.i];
  const f = player.forward(_f);
  const o = camera.position;
  const wall = physics.castWalls({ x: o.x, y: o.y, z: o.z }, { x: f.x, y: f.y, z: f.z }, 0.9);
  const d = Math.max(0.05, Math.min(0.5, wall - 0.2));
  const p = [o.x + f.x * d, o.y + f.y * d - 0.15, o.z + f.z * d];
  const sp = throwIt ? throwSpeed(massOf(it, inst.st)) : 1.2;
  const v = [f.x * sp + player.vel.x, f.y * sp + (throwIt ? 1.0 : 0.6), f.z * sp + player.vel.z];
  _q.setFromAxisAngle(Y, player.yaw);
  session.request('DROP', { u: inst.u, p, v, q: [_q.x, _q.y, _q.z, _q.w] });
  const m = me();
  vm.play(throwIt ? 'throw' : 'put', m && m.hands[1]?.u === inst.u && m.hands[0]?.u !== inst.u ? 1 : 0);
}
function toggleInv() {
  if (hud.invOpen) { hud.closeInv(); lock(); return; }
  const m = me();
  if (!m || !player.locked) return;
  suppressPause = true;
  document.exitPointerLock();
  hud.openInv(m, session.weight(m));
}
function lock() {
  if (mode !== 'game' || board.open || hud.invOpen) return;
  try { const r = canvas.requestPointerLock(); if (r?.catch) r.catch(() => hud.clickPlay(true)); } catch { hud.clickPlay(true); }
}
function openPause() { board.show(true); hud.clickPlay(false); }

// ---------- input ----------
function bindInput() {
  canvas.addEventListener('click', () => lock());
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('pointerlockchange', () => {
    const locked = document.pointerLockElement === canvas;
    player.locked = locked;
    if (!locked) player.keys.clear();
    if (mode === 'game') {
      if (!locked && !suppressPause && !hud.invOpen && !board.open) openPause();
      hud.clickPlay(!locked && !hud.invOpen && !board.open);
    }
    suppressPause = false;
  });
  window.addEventListener('mousemove', e => {
    if (!player.locked) return;
    const dx = Math.max(-300, Math.min(300, e.movementX || 0)), dy = Math.max(-300, Math.min(300, e.movementY || 0));
    player.look(dx, dy); vm.look(dx, dy);
  });
  canvas.addEventListener('mousedown', e => {
    if (!player.locked || mode !== 'game') return;
    const m = me();
    if (e.button === 0) { const it = m?.hands[0] ? ITEMS[m.hands[0].i] : null; vm.play(it ? 'swing' : 'grab', 0, it ? massOf(it, m.hands[0].st) : 0.3); }
    else if (e.button === 2) doDrop(m?.hands[0] || m?.hands[1], true);
  });
  window.addEventListener('keydown', e => {
    if (board.capture || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    if (mode !== 'game' || !session) return;
    const K = SET.keys;
    if (e.code === K.inventory) { e.preventDefault(); if (!e.repeat) toggleInv(); return; }
    if (e.code === 'Escape' && hud.invOpen) { hud.closeInv(); hud.clickPlay(true); return; }
    if (e.code === 'F8') { e.preventDefault(); if (!e.repeat && session.isHost) session.startRound(); return; }
    if (!player.locked) return;
    e.preventDefault();
    player.key(e.code, true);
    if (e.repeat) return;
    const m = me();
    if (e.code === K.use) doUse();
    else if (e.code === K.putBack) doPutBack();
    else if (e.code === K.drop) doDrop(m?.hands[0] || m?.hands[1], false);
    else if (e.code === K.swap) session.request('SWAP', {});
  });
  window.addEventListener('keyup', e => player.keys.delete(e.code));
  window.addEventListener('blur', () => player.keys.clear());
  window.addEventListener('resize', resize);
}
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.fov = SET.fov; camera.updateProjectionMatrix();
  vm.resize(w / h);
}
function applyAccess() {
  document.documentElement.style.setProperty('--ts', String(SET.textScale / 100));
  document.body.classList.toggle('high-contrast', !!SET.highContrast);
  document.body.classList.toggle('reduce-motion', !!SET.reduceMotion);
}
function settingChanged(key, live) {
  if (key === 'lang' && !live) {
    setLang(SET.lang); applyDom();
    const old = atlas.tex;
    atlas = buildProductAtlas(getLang());
    for (const m of Object.values(pmats)) { m.map = atlas.tex; m.needsUpdate = true; }
    old.dispose();
    redrawLabels(getLang());
    if (L) buildVisuals();
    hud.setHelp(session?.isHost);
    if (session) { refreshCarry(); hud.setRound(session.round, L?.tier, moodName()); if (!$('lobby').hidden) menu.lobby(session, NET.code); }
  }
  if (key === 'fov') resize();
  if (key === 'textScale' || key === 'highContrast' || key === 'reduceMotion') applyAccess();
  if ((key === 'renderScale' || key === 'preset') && !live) { applyScale(renderer); resize(); }
  if ((key === 'shadows' || key === 'preset') && !live) lights.applyShadows();
  if (key === 'preset' && !live) redrawLabels(getLang());
  if (key === 'keys') hud.setHelp(session?.isHost);
}

// ---------- the frame ----------
let last = performance.now(), lastDraw = 0, inputT = 0, toutT = 0, fpsN = 0, fpsT = 0;
function step(dt) {
  if (mode === 'game' && session && session.state === 'SHOP' && L) {
    const m = me();
    player.enabled = !hud.invOpen && !board.open;
    player.update(dt, m ? session.weight(m) : 0);
    session.localMove(player.pos, player.yaw, player.pitch, player.crouch);
    inputT += dt;
    if (inputT >= 1 / RATES.input) { inputT = 0; session.sendInput(); }
    const moved = physics.step(dt);
    for (const h of physics.hits.splice(0)) session.itemHit(h.o, h.speed, h.dir);
    if (session.isHost) session.hostTick(dt, moved);
    else if ((toutT += dt) > 0.5) { toutT = 0; session.checkTimeouts(); }
  }
}
function updateTarget() {
  const m = me();
  target = player.locked && !hud.invOpen ? findTarget({ cam: camera, session, stock, grid, physics, objects: session.objects, me: m }) : null;
  const K = SET.keys;
  if (target?.type === 'slot') {
    const s = L.slots[target.slot], it = ITEMS[s.it], shown = session.shownCount(target.slot);
    if (target.take) stock.showOutline(target.slot, shown - 1);
    else stock.showOutline(target.slot, Math.min(session.counts[target.slot], stock.slots[target.slot].n - 1));
    const keys = [];
    if (target.take) keys.push(it.pickable ? { k: K.use, label: t('hud.take') } : { label: t('hud.heavy'), bad: true });
    if (target.put) keys.push({ k: K.putBack, label: t('hud.put') });
    const meta = (shown > 0 ? `${shown}/${s.max} ${t('tag.pcs')}` : t('hud.out')) + ' · ' + kg(it.mass);
    hud.setPrompt({ name: itemName(it), price: s.price, promo: s.promo, meta, keys });
  } else if (target?.type === 'obj') {
    const o = session.objects.get(target.o), v = floor.get(target.o);
    const it = ITEMS[o.i];
    if (v) stock.showOutlineMatrix(pool.lookOf(v.h), pool.matrixOf(v.h, _m));
    hud.setPrompt({ name: instName(o), price: null, meta: kg(massOf(it, o.st)), keys: [it.pickable ? { k: K.use, label: t('hud.pick') } : { label: t('hud.heavy'), bad: true }] });
  } else { stock.hideOutline(); hud.setPrompt(null); }
}
// fridge and freezer doors open while you reach into them (local only, design 7.4)
function updateDoors(dt) {
  const want = target?.type === 'slot' ? L.slots[target.slot].fx : -1;
  for (const d of shop.fridgeDoors) {
    const u = d.userData;
    u.hold = u.fixture === want ? 1.2 : Math.max(0, (u.hold || 0) - dt);
    const goal = u.hold > 0 ? 1 : 0;
    if (Math.abs(goal - u.open) < 0.002) continue;
    u.open += (goal - u.open) * Math.min(1, dt * (SET.reduceMotion ? 20 : 6));
    d.rotation.y = u.base - u.open * 1.6;
  }
}
// loose items: the host's physics moves them; clients draw them 100 ms behind the host's snapshots
function updateFloor() {
  const now = performance.now(), behind = now - RATES.interpMs;
  for (const o of session.objects.values()) {
    const v = floor.get(o.o);
    if (!v) continue;
    const sn = o.snaps, fresh = sn && sn.length && now - sn[sn.length - 1].at < 400;
    if (v.settled && !o.moving && !fresh) continue;
    let x = o.x, y = o.y, z = o.z;
    _q.set(o.q[0], o.q[1], o.q[2], o.q[3]);
    if (!session.isHost && sn && sn.length >= 2) {
      let i = sn.length - 1;
      while (i > 0 && sn[i - 1].at > behind) i--;
      const A = sn[Math.max(0, i - 1)], B = sn[i];
      const k = B.at > A.at ? Math.max(0, Math.min(1, (behind - A.at) / (B.at - A.at))) : 1;
      x = A.x + (B.x - A.x) * k; y = A.y + (B.y - A.y) * k; z = A.z + (B.z - A.z) * k;
      _qa.set(A.q[0], A.q[1], A.q[2], A.q[3]); _qb.set(B.q[0], B.q[1], B.q[2], B.q[3]);
      _q.slerpQuaternions(_qa, _qb, k);
    }
    pool.set(v.h, _p.set(x, y, z), _q);
    v.settled = !o.moving && !fresh;
  }
}
function draw(dt) {
  if (mode === 'game' && session?.state === 'SHOP' && L) {
    updateTarget();
    updateDoors(dt);
    updateFloor();
    fx.update(dt);
    avatars.update(dt, session);
    vm.update(dt, player.moving, camera);
  } else if (L) {
    // menu: stand inside the front door and look slowly around the shop
    menuT += dt;
    const sp = L.spawn[0];
    const yaw = Math.atan2(-(L.w / 2 - sp.x), -(L.h / 2 - sp.z)) + (SET.reduceMotion ? 0 : Math.sin(menuT * 0.07) * 0.55);
    camera.position.set(sp.x, 1.6, sp.z);
    camera.rotation.set(-0.05, yaw, 0);
  }
  renderer.clear();
  renderer.render(scene, camera);
  if (mode === 'game') { renderer.clearDepth(); renderer.render(vm.scene, vm.cam); }
}
function frame(now) {
  requestAnimationFrame(frame);
  if (SET.frameCap > 0 && now - lastDraw < 1000 / SET.frameCap - 0.5) return;
  lastDraw = now;
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  step(dt);
  draw(dt);
  fpsN++; fpsT += dt;
  if (fpsT >= 0.5) { if (mode === 'game') hud.setFps(Math.round(fpsN / fpsT)); fpsN = 0; fpsT = 0; }
}
// a hidden tab gets no animation frames: a worker timer keeps the game (the host above all) running
function startWorker() {
  try {
    const w = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 33);'], { type: 'text/javascript' })));
    let lt = performance.now();
    w.onmessage = () => {
      const now = performance.now(), dt = Math.min(0.1, (now - lt) / 1000);
      lt = now;
      if (document.hidden && session && NET.role !== 'solo') { step(dt); last = now; }
    };
  } catch (e) { console.warn('[main] no worker timer', e); }
}

// ---------- start ----------
async function boot() {
  loadSettings();
  if (!SET.lang) SET.lang = defaultLang();
  setLang(SET.lang);
  applyDom();
  canvas = $('view');
  renderer = makeRenderer(canvas);
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(SET.fov, 1, 0.05, 90);
  camera.rotation.order = 'YXZ';
  lights = new Lights(renderer, scene);
  // the labels are drawn with the bundled fonts: wait for them
  await Promise.all(['400 20px Oswald', '600 20px Oswald', '500 20px "IBM Plex Mono"', '700 20px "IBM Plex Mono"']
    .map(f => document.fonts.load(f, 'AČŘ1'))).catch(() => {});
  atlas = buildProductAtlas(getLang());
  pmats = productMaterials(atlas.tex);
  stock = new StockView(scene, pmats);
  pool = new ItemPool(scene, pmats);
  fx = new Effects(scene, camera);
  vm = new ViewModel(pmats); vm.setEnv(lights.env);
  avatars = new Avatars(scene, pool);
  const [rapier] = await Promise.all([loadPhysics(), loadFixtures()]);
  physics = new Physics(rapier);
  player = new LocalPlayer(camera, physics);
  hud = new Hud({
    move: (u, to) => session?.request('MOVE', { u, to }),
    drop: u => { const m = me(); doDrop([...m.hands, ...m.pack].find(x => x && x.u === u), false); },
    closeInv: () => toggleInv(),
  });
  menu = new Menu({
    host: hostGame, join: joinGame, solo: soloGame,
    settings: () => board.show(false),
    start: () => { if (session?.isHost && session.allReady()) session.startRound(); },
    ready: () => { const m = me(); if (m) session.setReady(!m.ready); },
    leave: () => leaveGame(),
    size: v => { if (session?.isHost) { session.sizePick = v; session.sendLobby(); } },
  });
  board = new SettingsBoard(settingChanged, () => { board.hide(); if (mode === 'game') { hud.clickPlay(true); lock(); } }, () => leaveGame());
  applyAccess();
  resize();
  bindInput();
  menuShop();
  window.__zsStarted = true;
  $('loading').hidden = true;
  menu.show('menu');
  requestAnimationFrame(frame);
  startWorker();
}
boot().catch(e => { console.error(e); window.__zsFatal?.(e?.message || String(e)); });
