// Slices 1 to 6 (design 23): the shop, stock you can take and put back, dropped and thrown items, two to four players
// over PeerJS; paying at the till, the team's storage, selling, and leaving together through the front door; the
// deconstructor and the workbench in the backroom; the entrance hall with the wall board, the lockers and the practice
// target; the raid on the street with its three kinds of zombies. This file connects the parts: session (rules and sync) -> world views
// (shop, stock, loose items, other players, your arms), input, menus, and the frame loop.
import * as THREE from 'three';
import { RATES, STORE, CARRY, RIP, slotOf } from './config.js';
import { SET, loadSettings } from './core/settings.js';
import { t, setLang, defaultLang, applyDom, itemName, kg, money, getLang } from './core/i18n.js';
import { newSeed } from './core/rng.js';
import { generate } from './gen/generate.js';
import { ITEMS, ITEM } from './data/items.js';
import { MOODS } from './data/sections.js';
import { HP, HEAL, KINDS } from './data/zombies.js';
import { dimsOf } from './data/shapes.js';
import { reactOf, massOf } from './data/models.js';
import { NET, on, send, broadcast, hostRoom, joinRoom, leaveNet } from './net/net.js';
import { Session, throwSpeed, BLOCKING, LOOKING } from './game/session.js';
import { loadPhysics, Physics } from './game/physics.js';
import { LocalPlayer, slotGrid, thingsOf, findTarget, rayBox } from './game/player.js';
import { cartOf, costOf, carried, slotsOf, sprintKgOf } from './game/carry.js';
import { MATERIALS, RECIPES, emptyBins, yieldOf, packagingOf } from './game/craft.js';
import { packed, armed } from './game/weapons.js';
import { MODE } from './game/raid.js';
import { ViewModel } from './game/viewmodel.js';
import { Avatars } from './game/avatars.js';
import { buildShop } from './world/build.js';
import { buildStreet } from './world/street.js';
import { Zombies } from './world/zombies.js';
import { buildProductAtlas } from './world/labels.js';
import { StockView, ItemPool, productMaterials } from './world/stockview.js';
import { loadFixtures, loadItems, loadZombies, redrawLabels } from './world/models.js';
import { Effects } from './world/effects.js';
import { Marks } from './world/marks.js';
import { Counter } from './world/counter.js';
import { Backroom } from './world/backroom.js';
import { Loadout } from './world/loadout.js';
import { ItemPics } from './world/itempics.js';
import { makeRenderer, applyScale, Lights } from './world/env.js';
import { Hud, instName, slotKey } from './ui/hud.js';
import { matText, recipeName } from './ui/bench.js';
import { statText } from './ui/stats.js';
import { Menu, SettingsBoard } from './ui/menu.js';
import { LeaveScreen } from './ui/leave.js';

const $ = id => document.getElementById(id);
const Y = new THREE.Vector3(0, 1, 0);
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _m = new THREE.Matrix4(), _f = new THREE.Vector3();

let renderer, scene, camera, lights, atlas, pmats, stock, pool, fx, vm, avatars, physics, player, hud, menu, board, canvas, pics, marks, counter, backroom, loadout, leaving, zombies;
let session = null, L = null, shop = null, grid = null, shownFn = () => 0;
let mode = 'menu';                 // 'menu' (menu, lobby) | 'game' (in the shop)
let things = [], unpaidAt = -1e9;   // the till, cabinets, machines and front door to aim at | when the door last warned about unpaid things
let target = null, menuT = 0, suppressPause = false, joinTimer = 0;
let unpackT = 0;                   // seconds the unpack key has been held (it also bandages), -1 = done, waits until it is let go
let waveKey = '', bruteHere = false;   // the last wave and phase that was announced; the first Brute of a wave too
const spec = { k: 0, free: false, at: new THREE.Vector3() };      // dead: which of the living you watch, or flying around freely
const floor = new Map();           // oid -> {h, settled}
const names = new Map();           // pid -> name, for "joined" / "left" messages
const outs = new Set();            // who was ready to go at the last look, so only changes make a message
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
  shop = outside() ? buildStreet(L) : buildShop(L, getLang());
  scene.add(shop.root);
  stock.build(L, shownFn, getLang());
  counter.build(shop, L);
  counter.setStore(session ? session.store : []);
  backroom.build(L, session ? session.bins : emptyBins());
  loadout.build(L, session);
  refreshTill(); refreshOut();
}
// real models of the sections this shop sells: until a file is here its items are simple shapes
const redrawItems = () => { stock.build(L, shownFn, getLang()); pool.refresh(); vm.pool.refresh(); refreshCarry(); };
const fetchModels = () => loadItems(L.slots.map(s => s.it), getLang, redrawItems).catch(e => console.error(e));
// the team's own things can come from a section this shop does not sell
const fetchFor = list => loadItems(list.filter(Boolean).map(x => x.i), getLang, redrawItems).catch(e => console.error(e));
const outside = () => L?.room === 'street';
function loadLayout(layout, shown) {
  L = layout; shownFn = shown;
  clearFloor();
  avatars.clear();
  fx.clear();
  marks.clear();
  zombies.clear(outside(), L);
  buildVisuals();
  fetchModels();
  physics.buildShop(shop, L);
  grid = slotGrid(L); things = thingsOf(L); unpaidAt = -1e9;
  lights.fit(L, shop); vm.setNight(outside(), scene.environment);
  target = null; waveKey = ''; spec.free = false;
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
function refreshCarry() { const m = me(); if (m) { hud.setCarry(m, session.weight(m)); hud.refreshBox(session, m); } }
// your unpaid things on the till's display and in the HUD, and what the whole team still has to pay
function refreshTill() {
  if (!session) { counter.setTill({ cart: 0, n: 0, team: 0, wallet: 0 }); return; }
  const m = me(), cart = m ? cartOf(m) : [], sum = costOf(cart);
  let team = 0; for (const p of session.players.values()) team += costOf(cartOf(p));
  counter.setTill({ cart: sum, n: cart.length, team, wallet: session.wallet });
  hud.setCart(cart.length, sum); hud.setWallet(session.wallet);
}
// who wants to go: the sign over the front door and a line in the HUD
function refreshOut() {
  const all = session ? [...session.players.values()] : [], out = all.filter(p => p.out).length, names = all.filter(p => !p.out).map(p => p.name).join(', ');
  counter.setDoor({ out, all: all.length, names });
  if (session) loadout.setPlayers(session);
  if (session) hud.setOut(out ? t('door.count', { n: out, all: all.length }) + (names ? ' · ' + t('door.wait', { names }) : '') : '');
}
function message(key, vars) { if (mode === 'game') hud.toast(key, vars); else menu.msg(key, vars); }
function moodName() { if (L?.room) return t(outside() ? 'raid.name' : 'load.name'); const m = MOODS[L?.mood]; return m && L.mood !== 'normal' ? t('hud.mood', { m: m[getLang()] || m.en }) : ''; }

const hooks = {
  layout: layout => {
    loadLayout(layout, s => session.shownCount(s));
    vm.setLook(slotOf(session.me)); vm.setHands(me()?.hands || [null, null]);
    refreshCarry();
    hud.setRound(session.round, layout.tier, moodName());
  },
  stock: (s, c) => stock.setCount(s, c),
  store: () => { fetchFor(session.store); counter.setStore(session.store); loadout.setStore(session.store); hud.refreshBox(session, me()); },
  wallet: () => refreshTill(),
  // the bins changed, or a machine starts or stops
  work: () => {
    const { decon: d, bench: b } = session.jobs;
    fetchFor([d, b && RECIPES[b.r].item && { i: ITEM[RECIPES[b.r].item].idx }]);
    backroom.setBins(session.bins); loadout.setBins(session.bins); hud.refreshBox(session, me());
  },
  // a machine is done: k 'decon' {i, o: [[material, n], ...]} or 'bench' {r}
  made: m => {
    const mine = m.p === session.me, name = session.players.get(m.p)?.name || '?', r = m.k === 'bench' ? RECIPES[m.r] : null;
    const what = r ? recipeName(r) + (r.mat ? ' ' + r.n + '×' : '') : m.o.length ? matText(m.o) : t('deny.binsFull');
    if (mine) message(r ? (r.up ? 'bench.doneUp' : 'bench.done') : 'decon.done', { what });
    else message(r ? 'bench.doneBy' : 'decon.doneBy', { name, what });
    backroom.done(m.k, what, r ? [MATERIALS[Object.keys(r.need)[0]]] : m.o.map(e => MATERIALS[e[0]]));
  },
  // somebody paid or sold something
  money: m => {
    const mine = m.p === session.me, name = session.players.get(m.p)?.name || '?', n = money(m.n);
    if (m.k === 'paid') {
      message(mine ? 'till.paid' : 'till.paidBy', { name, n, c: m.c });
      counter.flash(t('till.thanks') + '\n−' + n);
    } else { message(mine ? 'till.sold' : 'till.soldBy', { name, n, item: itemName(ITEMS[m.i]) }); counter.flash('+' + n); }
    if (counter.tillAt) fx.sound(counter.tillAt, 'till', 0.6);
  },
  // the practice target or a zombie was hit
  dmg: m => {
    if (m.z) {
      const z = session.zombies.get(m.z);
      if (!z) return;
      zombies.hit(m, z);
      if (m.th || m.p !== session.me) fx.sound(new THREE.Vector3(z.x, 1, z.z), 'splat', 0.5, 0.9);
      return;
    }
    loadout.hit(m, session.players.get(m.p));
    if (loadout.targetAt && (m.th || m.p !== session.me)) fx.sound(loadout.targetAt, 'thud', 0.4 + Math.min(0.4, m.n * 0.03), 1.25);      // your own swing made its sound already
  },
  out: () => {
    refreshOut();
    for (const p of session.players.values()) if (p.out && !outs.has(p.pid) && p.pid !== session.me) message('door.ready', { name: p.name });
    if (counter.doorAt && [...session.players.values()].some(p => p.out !== outs.has(p.pid))) fx.sound(counter.doorAt, 'beep', 0.5);
    outs.clear(); for (const p of session.players.values()) if (p.out) outs.add(p.pid);
  },
  inv: pid => {
    const p = session.players.get(pid); if (p) fetchFor(carried(p));
    refreshTill(); loadout.setPlayers(session);
    if (pid === session.me) { vm.setLook(slotOf(pid)); vm.setHands(me().hands); refreshCarry(); }
  },
  objStop: o => physics.stopItem(o.o),
  raid: (kind, m) => onRaidMsg(kind, m),
  objAdd: (o, vel) => {
    const it = ITEMS[o.i];
    if (outside()) fetchFor([o]);                              // a zombie can leave something no shop had
    floor.set(o.o, { h: pool.add(o.i, o.st), settled: false });
    let watch = o.st === 1 ? 0 : reactOf(it)?.speed || 0;
    if (L?.room) watch = Math.min(2.5, watch || 2.5);          // everything can hit the practice target; outside every landing makes a noise
    if (session.isHost) physics.addItem(o, dimsOf(it, o.st), massOf(it, o.st), vel, watch);
  },
  react: (o, dir) => {
    const v = floor.get(o.o), it = ITEMS[o.i];
    if (v) { pool.remove(v.h); v.h = pool.add(o.i, o.st); v.settled = false; }
    if (session.isHost) physics.reshape(o.o, dimsOf(it, o.st), massOf(it, o.st));
    if (o.st === 2) fx.tear(_p.set(o.x, o.y, o.z).clone()); else fx.react(o, dir);
  },
  objDel: o => {
    const v = floor.get(o.o);
    if (v) { pool.remove(v.h); floor.delete(o.o); }
    if (session.isHost) physics.removeItem(o.o);
  },
  result: (kind, ok, why, req, m) => {
    if (!ok && why) hud.toast(why, { n: why === 'deny.weight' ? kg(m.n || CARRY.maxKg) : money(m.n || 0) });
    if (!ok && kind === 'PAY') counter.flash(t(why, { n: money(m.n || 0) }), true);
    if (ok && (kind === 'PUT' || kind === 'STOW')) play('put');
    if (ok && kind === 'TAKE') vm.play('grab', 0);
    if (ok && kind === 'GIVE') vm.play('give', 0);
    if (ok && kind === 'UNPACK') { fx.tear(camera.position.clone().addScaledVector(player.forward(_f), 0.5)); hud.toast('load.unpacked', { what: matText(Object.entries(packagingOf(ITEMS[m.n]))) }); }
  },
  players: () => {
    if (!session) return;
    for (const p of session.players.values()) {
      if (!names.has(p.pid) && p.pid !== session.me && namesReady) message('net.joined', { name: p.name });
      names.set(p.pid, p.name);
    }
    namesReady = true;
    if (!$('lobby').hidden) menu.lobby(session, NET.code);
    refreshOut(); refreshTill();
  },
  state: () => onState(),
  toast: key => {
    if (key === 'net.version' || key === 'net.full') { leaveGame(); menu.msg(key); return; }
    message(key);
  },
  // somebody moved their arms (for yourself only when you pointed at something)
  act: (pid, kind, h, at, i) => {
    const p = session.players.get(pid);
    if (!p) return;
    if (kind === 'swing' || kind === 'throw') fx.sound(_p.set(p.pos.x, 1.3, p.pos.z), 'whoosh', 0.35, 0.9);
    if (kind === 'unpack' && pid !== session.me) fx.tear(new THREE.Vector3(p.pos.x, 1.1, p.pos.z));
    if (kind === 'point' && at) marks.add(pid, p.name, at, i >= 0 ? itemName(ITEMS[i]) : '');
  },
  got: (pid, inst) => { hud.toast('hud.got', { name: session.players.get(pid)?.name || '?', item: instName(inst) }); vm.play('grab', 0); },
  place: v => vm.setPlace(v),
  spawn: (pos, yaw) => player.spawn(pos, yaw),
  fix: p => player.place({ x: p[0], y: p[1], z: p[2] }),
  left: pid => { avatars.remove(pid); marks.remove(pid); const n = names.get(pid); names.delete(pid); if (n) message('net.left', { name: n }); },
};

function newSession() {
  session = new Session(transport(), hooks);
  names.clear(); namesReady = false; outs.clear();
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
  } else if (session.active) {
    mode = 'game';
    menu.show(null);
    hud.show(true);
    leaving.hide();
    outs.clear(); for (const p of session.players.values()) if (p.out) outs.add(p.pid);
    hud.setHelp(session.isHost);
    refreshTill(); refreshOut();
    hud.setRound(session.round, L?.tier, moodName());
    refreshCarry();
    hud.clickPlay(document.pointerLockElement !== canvas && !board.open);
    if (session.state === 'LOADOUT') hud.toast('load.hint');
    if (session.state === 'RAID') hud.toast(me()?.dead ? 'raid.late' : 'raid.start'); else hud.setRaid(null);
  } else if (session.state === 'TRANSITION') {       // everybody is ready: the door opens, the picture goes dark
    mode = 'game';
    menu.show(null);
    hud.show(true); hud.closeInv(); hud.setPrompt(null); hud.setOut(''); hud.setHold(0);
    target = null; stock.hideOutline();
    counter.openDoor(true);
    if (counter.doorAt) fx.sound(counter.doorAt, 'whoosh', 0.8, 0.6);
    hud.setRaid(null);
    leaving.show(session.sum);
    if (leaving.asks && document.pointerLockElement) { suppressPause = true; document.exitPointerLock(); }        // CONTINUE needs the mouse
  }
}
// something of the raid happened (session.js raidMsg)
function onRaidMsg(kind, m) {
  const z = session.zombies.get(m.z), p = session.players.get(m.p), mine = m.p === session.me, at = p ? new THREE.Vector3(p.pos.x, 1.2, p.pos.z) : null;
  if (kind === 'WAVE') {
    const key = m.n + m.ph;
    if (m.bonus) hud.toast('raid.cleared', { n: money(m.bonus) });
    if (key !== waveKey) { waveKey = key; bruteHere = false; fx.sound(camera.position, 'bell', 0.7, m.ph === 'wave' ? 0.8 : 1.2); if (m.ph === 'loot') hud.toast('raid.lootHint'); }
  } else if (kind === 'ZACT') { if (z && !z.dead) zombies.act(z, m.k, m); }
  else if (kind === 'LIMB') { if (z) zombies.limb(z, m); }
  else if (kind === 'ZADD') { if (m.k === 'brute' && !bruteHere && !m.li) { bruteHere = true; hud.toast('raid.brute'); fx.sound(camera.position, 'growl', 0.8, 0.5); } }
  else if (kind === 'ZDIE') { if (z) zombies.die(z); }
  else if (kind === 'HP') {
    if (!p || !m.z) return;                                    // nobody bit: it only got better
    if (mine) { unpackT = Math.min(unpackT, 0); hud.hurt(m.was - m.h); if (m.k) player.shove(m.k[0], m.k[1]); }
    fx.sound(at, m.bl ? 'thud' : 'hurt', mine ? 0.7 : 0.9, m.bl ? 0.9 : 1);
  } else if (kind === 'PDIE') {
    if (mine) { hud.closeInv(); hud.setPrompt(null); hud.setHold(0); spec.k = 0; spec.free = false; spec.at.copy(camera.position); hud.toast('raid.youDied'); lock(); } else if (p) hud.toast('raid.died', { name: p.name });
  } else if (kind === 'LOOTGOT') {
    const l = m.loot;
    if (!l) return;
    fx.sound(new THREE.Vector3(l.x, 0.3, l.z), l.m === 'coin' ? 'coin' : 'thud', 0.7, l.m === 'coin' ? 1 : 1.5);
    if (mine) hud.toast(l.m === 'coin' ? 'raid.gotCoins' : 'raid.gotMat', { n: money(l.n), what: matText([[l.m, l.n]]) });
  } else if (kind === 'BROKE') { if (at) fx.sound(at, 'tear', 0.9, 0.7); if (mine) hud.toast('raid.broke', { item: itemName(ITEMS[m.i]) }); }
  else if (kind === 'HEALED') { if (at) fx.sound(at, 'tear', 0.5, 1.4); if (mine) hud.toast('raid.healed', { n: HEAL[ITEMS[m.i].id]?.hp || 0 }); }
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
  hud.closeInv(); hud.show(false); board.hide(); leaving.hide(true);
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
// your arms do something, and the others see it (a swing tells them itself, see vm.onSwing)
function play(kind, h = 0) { if (vm.play(kind, h)) session?.act(kind, h); }
const freeHand = () => { const m = me(); return m && m.hands[0] && !m.hands[1] ? 1 : 0; };
// point: a mark for everyone at the item, the shelf or the floor under the crosshair
function doPoint() {
  const m = me(), o = camera.position, f = player.forward(_f), far = 10;
  if (!m || !vm.play('point')) return;
  const solid = physics.castSolid({ x: o.x, y: o.y, z: o.z }, { x: f.x, y: f.y, z: f.z }, far);
  const hit = findTarget({ cam: camera, session, stock, grid, physics, objects: session.objects, me: null, reach: far });
  let d = solid, i = -1, at = null;
  if (hit && hit.t < solid + 0.6) {
    d = hit.t;
    if (hit.type === 'slot') { i = L.slots[hit.slot].it; const b = stock.slotBox(hit.slot); if (b) at = [(b[0] + b[3]) / 2, b[4] + 0.03, (b[2] + b[5]) / 2]; }
    else { const x = session.objects.get(hit.o); i = x.i; at = [x.x, x.y + 0.12, x.z]; }
  }
  session.act('point', vm.gestureHand(), at || [o.x + f.x * d, Math.max(0.02, o.y + f.y * d), o.z + f.z * d], i);
}
function doUse() {
  if (!target) return;
  if (target.type === 'slot' && target.take) {
    const it = ITEMS[L.slots[target.slot].it];
    if (!it.pickable) { hud.toast('deny.heavy'); return; }
    play('grab', freeHand());
    session.request('GRAB', { s: target.slot });
  } else if (target.type === 'obj') {
    const o = session.objects.get(target.o);
    if (!o) return;
    if (!ITEMS[o.i].pickable) { hud.toast('deny.heavy'); return; }
    play('grab', freeHand());
    session.request('PICK', { o: target.o });
  } else if (target.type === 'player') {
    const x = me()?.hands[0] || me()?.hands[1];
    if (x) session.request('GIVE', { w: target.pid, u: x.u });
  } else if (target.type === 'till') {
    if (cartOf(me()).length) { play('put', freeHand()); session.request('PAY', {}); } else openBox('sell');
  } else if (target.type === 'cabinet') {
    const x = ownHeld();
    if (x) session.request('STOW', { u: x.u }); else openBox('store');
  } else if (target.type === 'decon') {
    const x = ownHeld();
    if (!x) { openBox('decon'); return; }
    if (session.jobs.decon) { hud.toast('deny.busy'); return; }
    if (!Object.keys(yieldOf(x)).length) { hud.toast('deny.noParts'); return; }
    play('put', me().hands[0]?.u === x.u ? 0 : 1);
    session.request('DECON', { u: x.u });
  } else if (target.type === 'bench') openBox('bench');
  else if (target.type === 'place') {                       // on the wall board: take what is there, or hang up what you hold
    const x = session.store[target.k], own = ownHeld();
    if (x) session.request('TAKE', { k: target.k, u: x.u }); else if (own) session.request('STOW', { u: own.u, k: target.k });
  } else if (target.type === 'loot') { play('grab', freeHand()); session.request('LOOTUP', { l: target.k }); }
  else if (target.type === 'locker') { if (target.k === slotOf(session.me)) toggleInv(); }
  else if (target.type === 'door') {
    if (L.room && !me().out && !armed(me())) hud.toast('load.goUnarmed');       // a warning, not a block (27.6)
    const go = !me().out, sum = costOf(cartOf(me())), t0 = performance.now();
    if (go && sum && t0 - unpaidAt > 6000) { unpaidAt = t0; hud.toast('door.unpaid', { n: money(sum) }); return; }        // the second press goes without it
    unpaidAt = -1e9;
    play('grab', freeHand());
    session.request('READY', { v: go ? 1 : 0 });
  }
}
// something in your hands that is paid for and can go into the cabinet
const ownHeld = () => me()?.hands.find(x => x && !x.pr) || null;
// the storage list ('store'), selling at the till ('sell'), the list at the deconstructor ('decon') or the workbench: the mouse is needed
function openBox(how) {
  if (!player.locked) return;
  suppressPause = true;
  document.exitPointerLock();
  if (how === 'bench') fetchFor(RECIPES.filter(r => r.item).map(r => ({ i: ITEM[r.item].idx })));       // pictures on the slips
  hud.openBox(how, session, me());
}
function doPutBack() {
  if (target?.type === 'cabinet' || target?.type === 'place') { openBox('store'); return; }
  if (target?.type === 'decon') { openBox('decon'); return; }
  const inst = me()?.hands[0];
  if (!inst || !target || target.type !== 'slot') return;
  if (target.put) { session.request('PUT', { s: target.slot, u: inst.u }); return; }
  const s = L.slots[target.slot];
  hud.toast(inst.i !== s.it ? 'deny.wrongSlot' : inst.st ? 'deny.opened' : !inst.pr ? 'deny.owned' : 'deny.slotFull');
}
// a thing in your hands that is still in its packaging: in the entrance hall you can take it out by holding a key (30.4)
const unpackable = () => (session?.state === 'LOADOUT' && me()?.hands.find(packed)) || null;
// out on the street the same key uses a bandage or a medicine (6.6)
const healable = () => (session?.state === 'RAID' && me()?.hp < HP && me().hands.find(x => x && HEAL[ITEMS[x.i].id])) || null;
function holdUnpack(dt, held) {
  const x = unpackable() || healable(), heal = x && session.state === 'RAID', time = heal ? HEAL[ITEMS[x.i].id].time : RIP.time;
  if (!held) unpackT = 0;
  else if (unpackT >= 0) {
    unpackT = x ? unpackT + dt : 0;
    if (x && unpackT >= time) { unpackT = -1; session.request(heal ? 'HEAL' : 'UNPACK', { u: x.u }); }
  }
  hud.setHold(Math.max(0, unpackT) / time);
}
// which zombie a swing meets, and where: {z, t, part: 0 body, 1 head, 2 3 arms, 4 5 legs} or null. A swing is wide: if nothing is right
// under the crosshair, a little to the sides counts too
function aimAtZombie(o, f, reach) {
  if (session?.state !== 'RAID') return null;
  for (const turn of [0, -0.09, 0.09, -0.2, 0.2]) {
    const d = _p.copy(f).applyAxisAngle(Y, turn);
    const best = zombies.aim(session, o, d, reach);
    if (best && physics.castWalls({ x: o.x, y: o.y, z: o.z }, { x: d.x, y: d.y, z: d.z }, best.t) >= best.t - 0.01) return best;
  }
  return null;
}
// zombies are solid: walking into one pushes you aside
function pushAway() {
  if (session.state !== 'RAID' || player.pos.y > 1.6) return;
  for (const z of session.zombies.values()) {
    if (z.dead || z.m === MODE.down) continue;               // you can step over one that lies there
    const a = zombies.posOf(z), dx = player.pos.x - a.x, dz = player.pos.z - a.z, d = Math.hypot(dx, dz), keep = KINDS[z.k].wide + 0.29;
    if (d < keep) { const m = Math.min(0.08, keep - d) / (d || 1); player.nudge((d ? dx : 1) * m, dz * m); }
  }
}
// you are dead: watch somebody from behind, or fly around (14)
function watchOthers(dt) {
  const alive = [...session.players.values()].filter(p => !p.dead), K = SET.keys, f = player.forward(_f);
  player.jumpT = 9;
  camera.rotation.set(player.pitch, player.yaw, 0);
  if (spec.free || !alive.length) {
    if (player.locked) {
      const s = dt * (player.held(K.sprint) ? 12 : 6), go = (player.held(K.forward) ? 1 : 0) - (player.held(K.back) ? 1 : 0), side = (player.held(K.right) ? 1 : 0) - (player.held(K.left) ? 1 : 0);
      spec.at.addScaledVector(f, go * s).add(_p.set(Math.cos(player.yaw), 0, -Math.sin(player.yaw)).multiplyScalar(side * s));
      spec.at.set(Math.max(1, Math.min(L.w - 1, spec.at.x)), Math.max(0.4, Math.min(22, spec.at.y)), Math.max(1, Math.min(L.h - 1, spec.at.z)));
    }
    camera.position.copy(spec.at);
    hud.setWatching(t('raid.free') + (alive.length ? '\n' + t('raid.watchKeys') : ''));
    return;
  }
  const p = alive[((spec.k % alive.length) + alive.length) % alive.length], g = avatars.list.get(p.pid)?.g.position || p.pos, from = { x: g.x, y: g.y + 1.75, z: g.z };
  const back = Math.max(0.3, physics.castWalls(from, { x: -f.x, y: -f.y, z: -f.z }, 2.8) - 0.2);
  camera.position.set(from.x - f.x * back, Math.max(0.3, from.y - f.y * back), from.z - f.z * back);
  spec.at.copy(camera.position);
  hud.setWatching(t('raid.watching', { name: p.name }) + '\n' + t('raid.watchKeys'));
}
// where a swing meets the practice target: {t, head} or null
function aimAtTarget(o, f, reach) {
  const T = session?.state === 'LOADOUT' ? L.target : null;
  if (!T) return null;
  const h = rayBox(o, f, T.head), b = rayBox(o, f, T.body), ok = v => v >= 0 && v <= reach;
  return ok(h) && (!ok(b) || h <= b) ? { t: h, head: true } : ok(b) ? { t: b, head: false } : null;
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
  const m = me(), left = !!m && m.hands[1]?.u === inst.u && m.hands[0]?.u !== inst.u;
  session.request('DROP', { u: inst.u, p, v, q: [_q.x, _q.y, _q.z, _q.w] });
  play(throwIt ? 'throw' : 'put', left ? 1 : 0);
}
// number keys: the thing in that place of the backpack and the thing in your hand change places
function useSlot(k) {
  const m = me(), x = m?.pack[k], held = m?.hands[0] || m?.hands[1];
  if (!m || k >= slotsOf(m)) return;
  if (x) session.request('MOVE', { u: x.u, dst: 'main' });
  else if (held) session.request('MOVE', { u: held.u, dst: 'pack', k });
  else return;
  play('put');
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
    if (mode === 'game') {
      if (!locked && !suppressPause && !hud.invOpen && !board.open) openPause();
      hud.clickPlay(!locked && !hud.invOpen && !board.open);
    }
    suppressPause = false;
  });
  window.addEventListener('mousemove', e => {
    if (!player.locked) return;
    const dx = Math.max(-300, Math.min(300, e.movementX || 0)), dy = Math.max(-300, Math.min(300, e.movementY || 0));
    if (vm.looking) vm.turn(dx, dy);                    // the closer look: the mouse turns the thing, not the head
    else { player.look(dx, dy); vm.look(dx, dy); }
  });
  canvas.addEventListener('mousedown', e => {
    if (!player.locked || mode !== 'game' || !session?.active) return;
    const m = me();
    if (m?.dead) { spec.free = false; spec.k += e.button === 2 ? -1 : 1; return; }
    if (e.button === 0) { const x = m?.hands[0] || m?.hands[1]; vm.play('swing', 0, x ? massOf(ITEMS[x.i], x.st) : 0.1); }
    else if (e.button === 2) doDrop(m?.hands[0] || m?.hands[1], true);
  });
  window.addEventListener('keydown', e => {
    if (board.capture || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    if (mode !== 'game' || !session) return;
    const K = SET.keys;
    if (leaving.asks && !board.open && (e.code === 'Enter' || e.code === 'Space' || e.code === K.use)) { e.preventDefault(); if (!e.repeat) $('btnGoOn').click(); return; }
    if (e.code === K.inventory) { e.preventDefault(); if (!e.repeat && session.active && !me()?.dead) toggleInv(); return; }
    if (e.code === 'Escape' && hud.invOpen) { if (hud.bag.drag) hud.bag.cancel(); else { hud.closeInv(); hud.clickPlay(true); } return; }
    if (e.code === 'F8') { e.preventDefault(); if (!e.repeat && session.isHost && session.active) session.startRound(); return; }
    if (e.code === 'F7') { e.preventDefault(); if (!e.repeat && session.isHost && session.active) session.skip(); return; }      // testing: on to the next part of the round
    if (hud.invOpen && !e.ctrlKey && !e.altKey && !e.metaKey && (e.repeat ? e.code.startsWith('Arrow') : true) && hud.screenKey(e.code)) { e.preventDefault(); return; }
    player.key(e.code, true);
    if (!player.locked) return;
    e.preventDefault();
    if (e.repeat || !session.active) return;
    const m = me();
    if (m?.dead) { if (e.code === K.jump) spec.free = !spec.free; return; }
    if (e.code === K.use) doUse();
    else if (e.code === K.putBack) doPutBack();
    else if (e.code === K.drop) doDrop(m?.hands[0] || m?.hands[1], false);
    else if (e.code === K.swap) session.request('SWAP', {});
    else if (e.code === K.point) doPoint();
    else if (e.code === K.wave) play('wave', vm.gestureHand());
    else if (e.code === K.thumb) play('thumb', vm.gestureHand());
    else if (slotKey(e.code) >= 0 && !Object.values(K).includes(e.code)) useSlot(slotKey(e.code));
  });
  window.addEventListener('keyup', e => player.key(e.code, false));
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
  if (mode === 'game' && session && session.active && L) {
    const m = me(), dead = !!m?.dead;
    player.enabled = !hud.invOpen && !board.open;
    if (dead) watchOthers(dt); else { player.update(dt, m ? session.weight(m) : 0, sprintKgOf(m)); pushAway(); }
    session.workTick(dt);
    const keys = player.enabled && player.locked && !dead;
    holdUnpack(dt, keys && player.held(SET.keys.unpack));
    vm.wantBlock = keys && player.held(SET.keys.block); vm.wantLook = keys && player.held(SET.keys.look);
    session.localMove(player.pos, player.yaw, player.pitch, player.crouch, (vm.blocking ? BLOCKING : 0) | (vm.looking ? LOOKING : 0));
    inputT += dt;
    if (inputT >= 1 / RATES.input) { inputT = 0; session.sendInput(); }
    const moved = physics.step(dt);
    for (const h of physics.hits.splice(0)) session.itemHit(h.o, h.speed, h.dir, h.flew);
    if (session.isHost) session.hostTick(dt, moved);
    else if ((toutT += dt) > 0.5) { toutT = 0; session.checkTimeouts(); }
  } else if (session?.state === 'TRANSITION') session.leaveTick(dt);
}
function updateTarget() {
  const m = me();
  // someone to hand your thing to: only while you hold one
  const people = m && (m.hands[0] || m.hands[1]) ? [...session.players.values()].filter(p => p.pid !== session.me) : [];
  target = player.locked && !hud.invOpen && !vm.looking && !m?.dead ? findTarget({ cam: camera, session, stock, grid, physics, objects: session.objects, me: m, people: people.filter(p => !p.dead), things: outside() ? zombies.things : things }) : null;
  const K = SET.keys;
  if (vm.looking) {
    const x = m?.hands[0] || m?.hands[1];
    stock.hideOutline();
    if (x) hud.setPrompt({ name: instName(x), price: null, meta: kg(massOf(ITEMS[x.i], x.st)) + (ITEMS[x.i].twoHanded ? ' · ' + t('hud.twoHands') : '') + ' · ' + statText(x), keys: [{ label: t('hud.turn') }] });
    return;
  }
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
    hud.setPrompt({ name: instName(o), price: o.pr || null, meta: kg(massOf(it, o.st)), keys: [it.pickable ? { k: K.use, label: t('hud.pick') } : { label: t('hud.heavy'), bad: true }] });
  } else if (target?.type === 'loot') {
    stock.hideOutline();
    const l = session.loot.get(target.k);
    hud.setPrompt(l ? { name: l.m === 'coin' ? t('raid.coins') : matText([[l.m, l.n]]), price: l.m === 'coin' ? l.n : null, meta: '', keys: [{ k: K.use, label: t('hud.pick') }] } : null);
  } else if (target?.type === 'player') {
    stock.hideOutline();
    hud.setPrompt({ name: session.players.get(target.pid)?.name || '?', price: null, meta: instName(m.hands[0] || m.hands[1]), keys: [{ k: K.use, label: t('hud.give') }] });
  } else if (target?.type === 'till') {
    stock.hideOutline();
    const cart = cartOf(m), sum = costOf(cart), short = sum - session.wallet, free = session.room();
    if (!cart.length) hud.setPrompt({ name: t('till.name'), price: null, meta: t('till.nothing'), keys: [{ k: K.use, label: t('till.sell') }] });
    else hud.setPrompt({ name: t('till.name'), price: sum, meta: t('till.pieces', { n: cart.length }), keys: [short > 0 ? { label: t('deny.money', { n: money(short) }), bad: true } : free < cart.length ? { label: t('deny.storeFull'), bad: true } : { k: K.use, label: t('till.pay') }] });
  } else if (target?.type === 'cabinet') {
    stock.hideOutline();
    const own = ownHeld(), n = session.store.filter(Boolean).length;
    hud.setPrompt({ name: t('store.title'), price: null, meta: n + '/' + STORE.places, keys: own ? [{ k: K.use, label: t('store.put', { item: instName(own) }) }, { k: K.putBack, label: t('store.open') }] : [{ k: K.use, label: t('store.open') }] });
  } else if (target?.type === 'decon') {
    stock.hideOutline();
    const own = ownHeld(), j = session.jobs.decon, out = own ? Object.entries(yieldOf(own)) : [], list = { k: K.putBack, label: t('decon.list') };
    if (j) hud.setPrompt({ name: t('decon.title'), price: null, meta: itemName(ITEMS[j.i]), keys: [{ label: t('decon.working'), bad: true }] });
    else if (own) hud.setPrompt({ name: t('decon.title'), price: null, meta: out.length ? '→ ' + matText(out) : '', keys: [out.length ? { k: K.use, label: t('decon.put', { item: instName(own) }) } : { label: t('deny.noParts'), bad: true }, list] });
    else hud.setPrompt({ name: t('decon.title'), price: null, meta: m?.hands[0] || m?.hands[1] ? t('deny.notPaid') : t('decon.hint'), keys: [{ k: K.use, label: t('decon.list') }] });
  } else if (target?.type === 'bench') {
    stock.hideOutline();
    const j = session.jobs.bench;
    hud.setPrompt({ name: t('bench.title'), price: null, meta: j ? t('bench.working') + ' ' + recipeName(RECIPES[j.r]) : t('bench.hint'), keys: [{ k: K.use, label: t('bench.open') }] });
  } else if (target?.type === 'place') {
    const x = session.store[target.k], own = ownHeld(), h = loadout.items.get('w' + target.k)?.h, list = { k: K.putBack, label: t('load.list') };
    if (x && h) stock.showOutlineMatrix(pool.lookOf(h), pool.matrixOf(h, _m)); else stock.hideOutline();
    if (x) hud.setPrompt({ name: instName(x), price: null, meta: kg(massOf(ITEMS[x.i], x.st)) + ' · ' + statText(x), keys: [{ k: K.use, label: t('hud.take') }, list] });
    else hud.setPrompt({ name: t('load.wall'), price: null, meta: t('load.empty'), keys: own ? [{ k: K.use, label: t('load.put', { item: instName(own) }) }, list] : [list] });
  } else if (target?.type === 'locker') {
    stock.hideOutline();
    const p = [...session.players.values()].find(q => slotOf(q.pid) === target.k);
    hud.setPrompt({ name: p ? t('load.locker', { name: p.name }) : t('load.free'), price: null, meta: p ? kg(session.weight(p)) + ' · ' + t(armed(p) ? 'load.armed' : 'load.unarmed') : '', keys: p === m && m ? [{ k: K.use, label: t('load.open') }] : [] });
  } else if (target?.type === 'dummy') {
    stock.hideOutline();
    const x = m?.hands[0] || m?.hands[1];
    hud.setPrompt({ name: t('load.dummy'), price: null, meta: x ? statText(x) : t('load.dummyHint'), keys: unpackable() ? [{ k: K.unpack, label: t('load.unpack') }] : [] });
  } else if (target?.type === 'door') {
    stock.hideOutline();
    const names = [...session.players.values()].filter(p => !p.out).map(p => p.name).join(', '), bare = L.room ? [...session.players.values()].filter(p => !armed(p)).map(p => p.name).join(', ') : '';
    hud.setPrompt({ name: t('door.name'), price: null, meta: (m?.out ? t('door.wait', { names }) : t('door.hint')) + (bare ? ' · ' + t('load.noWeapon', { names: bare }) : ''), keys: [{ k: K.use, label: t(m?.out ? 'door.stay' : 'door.go') }] });
  } else {
    const free = player.locked && !hud.invOpen, x = free ? unpackable() : null, h = free && !m?.dead ? healable() : null;
    stock.hideOutline();
    hud.setPrompt(h ? { name: instName(h), price: null, meta: '+' + HEAL[ITEMS[h.i].id].hp + ' ' + t('raid.hp'), keys: [{ k: K.unpack, label: t('raid.heal') }] } : x ? { name: instName(x), price: null, meta: statText(x), keys: [{ k: K.unpack, label: t('load.unpack') }] } : null);
  }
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
  if (mode === 'game') pics.work();                 // before the frame: it borrows a corner of the picture
  if (mode === 'game' && session?.active && L) {
    updateTarget();
    updateDoors(dt);
    updateFloor();
    fx.update(dt);
    marks.update(dt);
    counter.update(dt);
    backroom.update(dt, session.jobs);
    loadout.update(dt);
    hud.tick();
    avatars.update(dt, session);
    zombies.update(dt, session);
    vm.update(dt, player.moving, camera);
    if (outside()) {
      const m = me();
      hud.setRaid(session, m); hud.painTick(dt, m?.hp || 0); if (!m?.dead) hud.setWatching(null);
      lights.follow(camera.position.x, camera.position.z);
    }
  } else if (mode === 'game' && session?.state === 'TRANSITION') counter.update(dt);
  else if (L) {
    // menu: stand inside the front door and look slowly around the shop
    menuT += dt;
    const sp = L.spawn[0];
    const yaw = Math.atan2(-(L.w / 2 - sp.x), -(L.h / 2 - sp.z)) + (SET.reduceMotion ? 0 : Math.sin(menuT * 0.07) * 0.55);
    camera.position.set(sp.x, 1.6, sp.z);
    camera.rotation.set(-0.05, yaw, 0);
  }
  renderer.clear();
  renderer.render(scene, camera);
  if (mode === 'game' && !me()?.dead) { renderer.clearDepth(); renderer.render(vm.scene, vm.cam); }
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
  marks = new Marks(scene, camera);
  counter = new Counter(scene, pool);
  backroom = new Backroom(scene, pool, fx);
  loadout = new Loadout(scene, pool);
  leaving = new LeaveScreen(() => { session?.goOn(); lock(); });
  zombies = new Zombies(scene, fx); loadZombies().then(n => zombies.setModel(n)).catch(e => console.error(e));
  vm = new ViewModel(pmats); vm.setEnv(lights.env);
  // your own swing: the others see it, it whooshes, and a wall or a shelf stops it
  const heavy = () => { const x = me()?.hands[0] || me()?.hands[1]; return x ? massOf(ITEMS[x.i], x.st) : 0.2; }, ahead = d => _p.copy(camera.position).addScaledVector(player.forward(_f), d);
  vm.onSwing = h => session?.act('swing', h);
  vm.onStrike = () => fx.sound(ahead(0.5), 'whoosh', 0.3 + Math.min(0.3, heavy() * 0.1), 1.25 - Math.min(0.5, heavy() * 0.12));
  vm.onImpact = reach => {
    const f = player.forward(_f), o = camera.position, d = physics.castWalls({ x: o.x, y: o.y, z: o.z }, { x: f.x, y: f.y, z: f.z }, reach);
    const x = me()?.hands[0] || me()?.hands[1], T = x ? aimAtTarget(o, f, d < reach - 0.01 ? d : reach + 0.3) : null, Z = aimAtZombie(o.clone(), f.clone(), reach + 0.3);
    if (Z) {
      if (x && packed(x)) hud.toast('deny.packed'); else session.request('HIT', { u: x ? x.u : 0, z: Z.z.z0, hd: Z.part });
      fx.sound(ahead(Z.t), 'thud', 0.55 + Math.min(0.4, heavy() * 0.12), 1.1 - Math.min(0.4, heavy() * 0.1));
      return true;
    }
    if (T) {
      if (packed(x)) hud.toast('deny.packed'); else session.request('HIT', { u: x.u, hd: T.head ? 1 : 0 });
      fx.sound(ahead(T.t), 'thud', 0.5 + Math.min(0.4, heavy() * 0.12), 1.4 - Math.min(0.5, heavy() * 0.12));
      return true;
    }
    if (d >= reach - 0.01) return false;
    fx.sound(ahead(d), 'thud', 0.45 + Math.min(0.4, heavy() * 0.12), 1.3 - Math.min(0.5, heavy() * 0.12));
    return true;
  };
  avatars = new Avatars(scene, pool);
  const [rapier] = await Promise.all([loadPhysics(), loadFixtures()]);
  physics = new Physics(rapier);
  player = new LocalPlayer(camera, physics);
  pics = new ItemPics(renderer, pmats, lights.env, () => refreshCarry());
  hud = new Hud({
    move: (u, to, k) => session?.request('MOVE', { u, dst: to, k }),
    drop: u => { const m = me(); if (m) doDrop([...m.hands, ...m.pack].find(x => x && x.u === u), false); },
    sort: () => session?.request('SORT', {}),
    swap: () => session?.request('SWAP', {}),
    close: () => toggleInv(),
    take: (k, u) => session?.request('TAKE', { k, u }),
    sell: (k, u) => session?.request('SELL', { k, u }),
    decon: (k, u) => session?.request('DECON', { k, u }),
    craft: k => session?.request('CRAFT', { k }),
  }, pics);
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
