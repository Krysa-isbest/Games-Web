// Game modes: Sandbox, Free-for-all and the Campaign. The host (or solo player) runs the real mode object;
// online guests run a GuestGame mirror that shows the HUD, the campaign map / shop and follows the host.
import * as THREE from 'three';
import { G, P, rand, pick, clamp, mulberry32, saveProfile, isHost, isGuest, isOnline } from './state.js';
import { spawnShip, despawnShip, SHIP_TYPES } from './ship.js';
import { ISLANDS, groundHeight } from './islands.js';
import { populateShip, spawnShark, spawnSharksNear, spawnCrate, clearSharks, rollLoot, destroyItem, addPlanks, plankCap, removeCrate } from './entities.js';
import { Player } from './player.js';
import { makeAI, DIFF, Bot, spawnCrew, wakeShip } from './ai.js';
import { kit, shipCfg, award, prog, level, unlocked } from './progression.js';
import { WEAPONS, PRIMARIES, gunState } from './weapons.js';
import { send, broadcast, NET, act } from './net.js';
import { FX } from './fx.js';
import { sfx } from './sfx.js';
import { IN } from './input.js';
import { clearLifeboats } from './lifeboat.js';
import { spinWheel, enemyGunTypes } from './cannons.js';

const v1 = new THREE.Vector3();
const fmtT = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

// open deep water near (cx, cz). Widens the search when it finds nothing, and never gives back a spot on land
// (it used to return its last try even when that was on an island)
export function openSpot(cx = 0, cz = 0, spread = 60, clear = 35) {
  let best = null, bs = -Infinity;
  for (let k = 0; k < 5; k++) {
    const sp = spread * (1 + k), cl = clear * (1 - k * 0.2);
    for (let i = 0; i < 60; i++) {
      const x = cx + rand(-sp, sp), z = cz + rand(-sp, sp);
      if (Math.abs(x) > 380 || Math.abs(z) > 380 || groundHeight(x, z) > -10) continue;
      const isl = Math.min(...ISLANDS.map(o => Math.hypot(o.x - x, o.z - z) - o.r * 1.5), 1e9);
      const shp = Math.min(...G.ships.filter(s => !s.sunk).map(s => Math.hypot(s.x - x, s.z - z) - 10), 1e9);
      if (isl > cl && shp > cl) return { x, z };
      const score = Math.min(isl, shp);
      if (score > bs) { bs = score; best = { x, z }; }
    }
  }
  return best || { x: cx, z: cz };
}

// the humans in this game: me + everyone from the lobby (each with their own kit and colours)
export function humans() {
  const me = { id: G.net.id, name: P.name, colors: { hull: P.hull, trim: P.trim, sail: P.sail }, kits: null };
  return isOnline() ? G.lobby.players.map(p => p.id === G.net.id ? { ...p, ...me } : p) : [me];
}
function kitFor(h, mode) {
  if (!h.kits) { const k = kit(mode), cfg = shipCfg(mode, k.ship); return { ship: k.ship, ...cfg, gunTypes: [...(cfg.gunTypes || [])], crew: (k.crew || []).map(c => ({ ...c })) }; }
  return h.kits[mode] || { ship: 'tug', guns: 0, armor: 0, pump: 0, engine: 0 };
}
// the hired crew that boards a ship: as many as it has berths (in co-op, one extra berth per friend)
function crewFor(hs, mode, ship) {
  const all = hs.flatMap(h => (kitFor(h, mode).crew || []).map(c => ({ ...c, id: (h.id || 'p0') + ':' + c.id })));
  return all.slice(0, ship.def.crew + Math.max(0, hs.length - 1));
}
export function kitShip(mode, opts = {}, h = humans()[0]) {
  const k = kitFor(h, mode);
  const s = spawnShip(k.ship, { team: 'player', guns: k.guns, gunTypes: k.gunTypes || [], armor: k.armor, pump: k.pump, engine: k.engine, racks: k.racks || 0, lifeboat: k.lifeboat || 0, colors: h.colors, name: `${h.name}'s ${SHIP_TYPES[k.ship].name.toLowerCase()}`, ...opts });
  populateShip(s); G.hookShip(s);
  return s;
}
// put a human on a ship (me directly, a guest through a message)
export function placeHuman(id, ship, lp = null) {
  lp = lp || ship.spawnSpot(0);
  if (id === G.net.id) { const me = G.me; me.leaveStation(); if (!me.alive) { me.alive = true; me.hp = 100; me.out = false; } me.home = ship; me.placeOn(ship, lp); }
  else send(id, { t: 'you', s: ship.id, lp: [lp.x, lp.y, lp.z] });
}
function newPlayer(mode, ship, team = 'player') {
  const me = new Player(kit(mode), P.name);
  me.team = team; me.home = ship;
  me.placeOn(ship, ship.spawnSpot(0));
  G.me = me; G.players = [me, ...G.players.filter(p => p.isRemote)];
  return me;
}

// ================= SANDBOX =================
export class Sandbox {
  constructor(o) { this.o = o; this.mode = 'sandbox'; this.label = 'Sandbox'; }
  start() {
    G.seaAmp = this.o.sea;
    G.admin.drops = true; G.dropT = 20;
    const hs = humans();
    const home = kitShip('sandbox', { x: 0, z: 0, yaw: rand(0, 6.28) }, hs[0]);
    newPlayer('sandbox', home);
    hs.slice(1).forEach((h, i) => placeHuman(h.id, home, home.spawnSpot(i + 1)));
    spawnCrew(home, crewFor(hs, 'sandbox', home));
    spawnSharksNear(this.o.sharks, home);
    if (this.o.enemies) setTimeout(() => G.running && G.game === this && G.spawnEnemy?.('tug'), 4000);
    G.announce(`🏝️ Sandbox! ${isOnline() ? 'The host' : 'You'} can open the admin panel.`, 'good');
  }
  respawnShip(p) {
    if (p.home && !p.home.sinking && !p.home.sunk && !p.home.gone) return p.home;
    const other = G.ships.find(s => s.team === 'player' && !s.sinking && !s.sunk);
    if (other) return (p.home = other);
    const at = openSpot(p.worldPos().x, p.worldPos().z, 70);
    p.home = kitShip('sandbox', { x: at.x, z: at.z, yaw: rand(0, 6.28) });
    spawnCrew(p.home, crewFor(humans(), 'sandbox', p.home));
    G.announce('⛵ A new ship has arrived.');
    return p.home;
  }
  update() {}
  hud() { return ''; }
  netState() { return { mode: 'sandbox', hud: '' }; }
  onShipSunk(s) { if (s.lastHitBy?.isPlayer) sunkBy(s); }
}
function sunkBy(s) {
  const by = s.lastHitBy;
  if (by === G.me) { G.me.sunk++; G.toast(`🏴‍☠️ You sank the ${s.name}!`, 'good'); }
  else if (by?.isRemote) { send(by.id, { t: 'sunk', bid: by.id }); send(by.id, { t: 'toast', text: `🏴‍☠️ You sank the ${s.name}!`, kind: 'good' }); }
}

// ================= FREE-FOR-ALL =================
const RIVAL_NAMES = ['Blackwater', 'Saltbeard', 'One-Eye Moll', 'Barnacle Bob', 'Grim Hector', 'Stormy Kate', 'Rusty Finn'];
export class FFA {
  constructor(o) { this.o = o; this.mode = 'ffa'; this.label = 'Free-for-all'; }
  start() {
    G.seaAmp = this.o.sea;
    G.admin.drops = true; G.dropT = 15;
    this.t = 0; this.over = false;
    const zc = openSpot(0, 0, 60, 30);               // the arena ship sits here in "all on one ship": open water
    this.zone = { x: zc.x, z: zc.z, r: 380 };
    this.rivals = [];       // { name, id, bot|null, human: bool, ship, alive }
    const names = [...RIVAL_NAMES].sort(() => Math.random() - 0.5);
    const hs = humans(), nAI = this.o.rivals, R = 150;
    const lvl = level('ffa');
    for (const p of G.players) p.team = p.id;           // every human is on their own team
    if (this.o.layout === 'one') {
      const s = spawnShip('ferry', { team: 'neutral', x: this.zone.x, z: this.zone.z, yaw: 0, guns: 3, name: 'The Arena' });
      populateShip(s); G.hookShip(s);
      const spots = s.crewSpots(hs.length + nAI + 1);
      newPlayer('ffa', s, G.net.id).placeOn(s, spots[0]);
      hs.slice(1).forEach((h, i) => placeHuman(h.id, s, spots[i + 1]));
      for (const h of hs) this.rivals.push({ name: h.name, id: h.id, human: true, ship: s, alive: true });
      for (let i = 0; i < nAI; i++) {
        const view = Object.create(s);
        view.team = 'rival' + (i + 1);
        view.colors = { trim: ['#f0c419', '#62e0d0', '#ff8a3a'][i], hull: '#222', sail: '#fff' };
        const b = new Bot(view, spots[hs.length + i], { hp: 100, captain: true, name: names[i] });
        G.bots.push(b); G.netHook?.('spawn', 'bot', b);
        this.rivals.push({ name: names[i], bot: b, ship: s, alive: true });
      }
    } else {
      const total = hs.length + nAI, a0 = rand(0, 6.28);
      const at = n => { const a = a0 + n / total * Math.PI * 2; return { ...openSpot(this.zone.x + Math.cos(a) * R, this.zone.z + Math.sin(a) * R, 20, 25), yaw: Math.atan2(-Math.cos(a), -Math.sin(a)) }; };
      hs.forEach((h, n) => {
        const p = at(n);
        const s = kitShip('ffa', { team: h.id, x: p.x, z: p.z, yaw: p.yaw }, h);
        if (n === 0) newPlayer('ffa', s, h.id); else placeHuman(h.id, s);
        spawnCrew(s, crewFor([h], 'ffa', s));                 // everyone brings their own hired crew
        this.rivals.push({ name: h.name, id: h.id, human: true, ship: s, alive: true });
      });
      const types = lvl >= 16 ? ['ferry', 'cargo', 'corvette'] : lvl >= 12 ? ['trawler', 'ferry', 'cargo'] : lvl >= 5 ? ['tug', 'yacht', 'trawler'] : ['tug', 'tug', 'yacht'];
      for (let i = 0; i < nAI; i++) {
        const p = at(hs.length + i), key = pick(types);
        // v0.6.32: the chance wheel picks this rival's guns (cannons.js FFA_WHEEL)
        const guns = Math.min(SHIP_TYPES[key].maxGuns, 1 + (lvl >= 4) + (lvl >= 9)), gun = spinWheel();
        const s = spawnShip(key, { team: 'rival' + (i + 1), x: p.x, z: p.z, yaw: p.yaw, guns, gunTypes: Array(guns).fill(gun), name: `${names[i]}'s ${SHIP_TYPES[key].name.toLowerCase()}` });
        populateShip(s); G.hookShip(s);
        const [cap] = makeAI(s, { crew: 0, captain: true, name: names[i] });
        this.rivals.push({ name: names[i], bot: cap, ship: s, alive: true });
      }
    }
    spawnSharksNear(6, G.me.frame);
    this.makeWall();
    this.stormT = 0;
    sfx.horn();
    G.announce(`⚔️ Free-for-all! ${this.rivals.length - 1} rival captain${this.rivals.length > 2 ? 's' : ''}. ${this.o.layout === 'one' ? 'One life each.' : `You respawn on your boat while it floats and you die within ${FFA_RESPAWN_DIST} m of it.`} Last one standing wins.`, 'good');
  }
  makeWall() {
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 120, 96, 1, true), new THREE.MeshBasicMaterial({ color: '#2a1f3a', transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
    wall.position.set(this.zone.x, 30, this.zone.z);
    G.scene.add(wall); this.wall = wall;
  }
  alive() { return this.rivals.filter(r => r.alive).length; }
  update(dt) {
    if (this.over) { this.endT -= dt; if (this.endT <= 0 && !this.finished) { this.finished = true; ffaFinish(this.won, this.rivals.find(r => r.id === G.net.id)?.place || 0, this.t); } return; }
    this.t += dt;
    const z = this.zone;
    if (this.t > 120) z.r = Math.max(60, 380 - (this.t - 120) / 150 * 320);
    this.wall.scale.set(z.r, 1, z.r);
    this.wall.material.opacity = 0.25 + 0.1 * Math.sin(G.t * 2);
    this.stormT -= dt;
    stormSelf(this, z);
    if (this.stormT <= 0) {
      this.stormT = 1;
      for (const s of G.ships) {
        if (s.sunk || Math.hypot(s.x - z.x, s.z - z.z) <= z.r || Math.random() > 0.3) continue;
        const p = s.toWorld(v1.set(rand(-s.hw, s.hw) * 0.6, s.deckTop, rand(-s.hl, s.hl) * 0.7));
        s.damageSphere(p, 1.2, 8, null, 0.5); FX.explosion(p.x, p.y, p.z, 0.8); FX.flash(p.x, p.y + 20, p.z, 30); sfx.thunder();
        G.netFx?.({ k: 'boom', p: [p.x, p.y, p.z], r: 0.8 });
      }
      for (const r of this.rivals) if (r.bot && r.alive && r.bot.alive) { const c = r.bot.center(v1); if (Math.hypot(c.x - z.x, c.z - z.z) > z.r) r.bot.hurt(5, null, 'storm'); }
    }
    // dead and waiting to respawn, and the boat breaks meanwhile: out
    for (const r of this.rivals) if (r.human && r.alive) {
      const p = G.players.find(x => x.id === r.id);
      if (p && !p.alive && !boatHolds(r.ship)) this.knockOut(r, p);
    }
    if (this.alive() <= 1 || this.t > 330) {
      const last = this.rivals.find(r => r.alive);
      this.endRound(this.alive() === 1 ? last : null);
    }
  }
  onBotDeath(b) {
    const r = this.rivals.find(x => x.bot === b);
    if (!r || !r.alive) return;
    r.alive = false; r.place = this.alive() + 1;
    if (r.ship.team !== 'neutral' && r.ship.ai) { r.ship.team = 'neutral'; r.ship.ai = null; r.ship.driver = null; }
    G.announce(`☠️ ${r.name} is out! ${this.alive()} left.`, 'warn');
  }
  onShipSunk(s) { if (s.lastHitBy?.isPlayer && s.team !== s.lastHitBy.team) sunkBy(s); }
  // a player who dies comes back on their boat while it floats and they died within FFA_RESPAWN_DIST of it
  onDeath(p, by, kind) {
    const r = this.rivals.find(x => x.id === p.id);
    if (!r || !r.alive) { if (p === G.me) p.out = true; return; }
    // "all on one ship": one life each, no respawns
    if (this.o.layout !== 'one' && kind !== 'left' && boatHolds(r.ship, p.worldPos?.(v1))) { if (p === G.me) p.out = false; return; }
    this.knockOut(r, p);
  }
  knockOut(r, p, told = false) {
    if (!r.alive) return;
    r.alive = false; r.place = this.alive() + 1;
    if (p === G.me) p.out = true;
    else if (p && !told && isHost()) send(p.id, { t: 'ffaOut' });
    G.announce(`☠️ ${r.name} is out! ${this.alive()} left.`, 'warn');
  }
  ffaOut(pid) { const r = this.rivals.find(x => x.id === pid); if (r) this.knockOut(r, G.players.find(x => x.id === pid), true); }
  respawnShip(p) { if (this.o.layout === 'one') return null; const r = this.rivals.find(x => x.id === p.id); return r && r.alive && boatHolds(r.ship) ? r.ship : null; }
  endRound(winner) {
    if (this.over) return;
    this.over = true; this.endT = 3;
    this.won = winner?.id === G.net.id;
    const text = winner ? `🏆 ${winner.name} is the last captain standing!` : '⏱️ Time is up!';
    G.announce(text, 'good');
    const places = {};
    for (const r of this.rivals) if (r.human) places[r.id] = r.place || 0;
    if (isHost()) broadcast({ t: 'ffaEnd', winner: winner?.id ?? null, time: this.t, places });
    if (this.won) sfx.levelup();
  }
  spectate(cam) { spectateCam(cam, this.rivals.find(x => x.alive)?.ship); }
  hudShared() {
    const left = Math.max(0, 330 - this.t);
    const shrink = this.t < 120 ? `Storm closes in ${Math.ceil(120 - this.t)}s` : 'The storm is closing in!';
    return `<b>⚔️ FFA</b> · ${fmtT(left)} · Captains left: <b>${this.alive()}</b><br><small>${shrink}</small>`;
  }
  hud() { return this.hudShared() + (this.outside ? '<div class="bad">⚡ You are in the storm! Get back inside!</div>' : ''); }
  netState() { return { mode: 'ffa', hud: this.hudShared(), zone: this.zone, t: this.t }; }
  end() { if (this.wall) G.scene.remove(this.wall); }
}
function stormSelf(game, z) {
  const me = G.me;
  if (!me?.alive) return;
  const p = me.worldPos(v1);
  game.outside = Math.hypot(p.x - z.x, p.z - z.z) > z.r;
  game.selfT = (game.selfT ?? 1) - G.dt;
  if (game.outside && game.selfT <= 0) { game.selfT = 1; me.hurt(5, null, 'storm'); }
}
// FFA respawn: you come back on your boat while it floats, if you died within this distance of it
export const FFA_RESPAWN_DIST = 100;
export function boatHolds(s, at = null) {
  if (!s || s.sinking || s.sunk || s.gone) return false;
  return !at || Math.hypot(at.x - s.x, at.z - s.z) <= FFA_RESPAWN_DIST;
}
// spectating when you're out: follow a living player or rival captain; LMB = next, RMB = previous, mouse = orbit
G.spec = { t: null, a: 0, name: '' };
function specTargets() {
  const out = G.players.filter(p => p !== G.me && p.alive);
  for (const b of G.bots) if (b.alive && (b.captain || b.ship?.captain === b) && !b.ship?.sunk) out.push(b);
  return out;
}
export function specId(t) { return !t ? null : t.isBot ? { b: t.id } : { p: t.id }; }
function spectateCam(cam, fallback) {
  const sp = G.spec, list = specTargets();
  if (!list.length) { sp.t = null; sp.name = ''; return ffaSpectate(cam, fallback); }
  let k = list.indexOf(sp.t);
  const step = IN.lmbHit ? 1 : IN.rmbHit ? -1 : 0;
  if (k < 0) k = 0; else if (step) k = (k + step + list.length) % list.length;
  sp.t = list[k];
  sp.name = sp.t.name || sp.t.ship?.name || 'a captain';
  sp.a += IN.mdx * 0.004;
  const c = sp.t.center(v1), s = sp.t.frame || sp.t.ship, yaw = (s ? s.yaw : 0) + sp.a, d = 8;
  cam.position.set(c.x - Math.sin(yaw) * d, c.y + 3.2, c.z - Math.cos(yaw) * d);
  cam.lookAt(c.x, c.y + 0.4, c.z);
}
function ffaSpectate(cam, s) {
  s = s || G.ships.find(x => !x.sunk);
  if (!s) return;
  const a = G.t * 0.15;
  cam.position.set(s.x + Math.sin(a) * (s.hl + 30), 18, s.z + Math.cos(a) * (s.hl + 30));
  cam.lookAt(s.x, 3, s.z);
}
// every client works out its own reward from its own kills
// place: where you were knocked out (0 = still afloat when the time ran out)
function ffaFinish(won, place, t) {
  const me = G.me;
  const rank = won ? 1 : place;
  const ft = 20 + me.kills * 25 + me.sunk * 60 + (won ? 150 : 0);
  const xp = 30 + me.kills * 40 + me.sunk * 80 + (won ? 150 : 0);
  const res = award('ffa', xp, ft);
  G.showResults?.({ title: won ? '🏆 Victory!' : rank ? `Place #${rank}` : '⏱️ Still afloat when time ran out', mode: 'ffa', lines: [`Kills: ${me.kills}`, `Ships sunk: ${me.sunk}`, `Time: ${fmtT(t)}`], ft, xp, ...res });
}

// ================= CAMPAIGN =================
export const DIFFS = {
  easy: { name: 'Easy', aim: 1.6, hp: 0.8, dmg: 0.7, extra: -1, reward: 0.6 },
  normal: { name: 'Normal', aim: 1, hp: 1, dmg: 1, extra: 0, reward: 1 },
  hard: { name: 'Hard', aim: 0.75, hp: 1.25, dmg: 1.3, extra: 1, reward: 1.6 },
  ferryman: { name: 'Ferryman', aim: 0.55, hp: 1.5, dmg: 1.6, extra: 1, reward: 2.4 },
};
export const NODE = {
  battle: { icon: '⚔️', name: 'Battle', desc: 'Sink every enemy ship.' },
  anchorage: { icon: '🏴', name: 'Raider anchorage', desc: 'Raiders lie at anchor by an island. Sneak up and hit first: they wake when you come close or open fire.' },
  escort: { icon: '🚢', name: 'Escort', desc: 'A merchant ship is under attack. Sink the raiders before they sink her. She pays in planks and FT.' },
  rescue: { icon: '🛟', name: 'Castaways', desc: 'Sailors adrift after a raid. Steer alongside or swim to them to haul them aboard before they tire.' },
  wreck: { icon: '⚓', name: 'Wreck', desc: 'Salvage 4 crates from a wreck site. Sharks!' },
  storm: { icon: '⛈️', name: 'Storm', desc: 'Survive 100 s of storm and lightning.' },
  shop: { icon: '🛒', name: 'Harbour shop', desc: 'Spend FT on repairs, planks and weapons.' },
  rest: { icon: '🏝️', name: 'Calm cove', desc: 'Free repairs: every leak sealed, half of the other damage fixed. Full health.' },
  boss: { icon: '💀', name: 'The Ferryman', desc: "The ghost liner that collects every sailor's token." },
};
const SINK_ALL = new Set(['battle', 'boss', 'anchorage', 'escort']);     // stops won by sinking every raider
const PAID_NAME = { dock: '🔧 Dock repair', repair: '🔧 Full repair', planks: '🪵 +6 planks', refit: '💥 Refit' };
function makeMap(seed) {
  const r = mulberry32(seed);
  const cols = [];
  const W = [['battle', 32], ['anchorage', 10], ['escort', 10], ['rescue', 9], ['wreck', 13], ['storm', 11], ['shop', 8], ['rest', 7]];
  const roll = () => { let x = r() * 100; for (const [k, w] of W) if ((x -= w) < 0) return k; return 'battle'; };
  cols.push([{ type: 'battle' }]);
  for (let c = 1; c <= 5; c++) {
    const n = 2 + (r() < 0.5 ? 1 : 0);
    cols.push(Array.from({ length: n }, () => ({ type: c === 5 ? (r() < 0.6 ? 'shop' : 'rest') : roll() })));
  }
  cols.push([{ type: 'boss' }]);
  cols.forEach((col, c) => col.forEach((nd, i) => { nd.c = c; nd.i = i; nd.next = []; }));
  for (let c = 0; c < cols.length - 1; c++) {
    const a = cols[c], b = cols[c + 1];
    a.forEach((nd, i) => {
      const t = Math.round(i / Math.max(1, a.length - 1) * (b.length - 1));
      nd.next.push(t);
      if (r() < 0.55 && b.length > 1) nd.next.push(clamp(t + (r() < 0.5 ? -1 : 1), 0, b.length - 1));
      nd.next = [...new Set(nd.next)];
    });
    b.forEach((nd, j) => { if (!a.some(x => x.next.includes(j))) a[Math.min(a.length - 1, j)].next.push(j); });
  }
  return cols;
}
export const reachableOf = (map, cur) => !cur ? map[0].map((_, i) => i) : map[cur.c][cur.i].next;

// ship-wide shop items (run on the host); personal ones run on each player's own client
export const DOCK_SHOP = [
  { id: 'dock', name: 'Dock repair: fixes all the damage, pumps the water out, fixes the engine', price: 10 },
];
export const SHIP_SHOP = [
  { id: 'repair', name: '🔧 Full repair + pump (ship)', price: 150 },
  { id: 'planks', name: '🪵 +6 planks (ship)', price: 50 },
  { id: 'refit', name: '💥 Refit: +1 gun pair (ship, this run, full repair)', price: 300 },
];
export function personalShop(me) {
  const items = [
    { id: 'ammo', name: '🔫 Ammo refill', price: 40, ok: () => true, buy: () => { for (const k of ['primary', 'secondary']) { const g = me.inv[k]; g.reserve = WEAPONS[g.id].reserve; g.mag = g.magMax; } if (me.inv.gadget) me.inv.gadget.count = WEAPONS[me.inv.gadget.id].count; } },
    { id: 'heal', name: '❤️ Patch up (full health)', price: 0, ok: () => me.hp < 100, buy: () => { me.hp = 100; } },
  ];
  for (const w of PRIMARIES) if (unlocked('camp', w) && me.inv.primary.id !== w) items.push({ id: 'w-' + w, name: `🎁 ${WEAPONS[w].name} (this run)`, price: 150, ok: () => true, buy: () => { me.inv.primary = gunState(w, kit('camp').att[w] || {}); me.slot = 'primary'; } });
  return items;
}
export function campReward(r) {
  const res = award('camp', r.xp, r.ft);
  G.toast(`${r.msg} +${r.ft} FT, +${r.xp} XP`, 'good'); sfx.coin();
  if (res.levels.length) { sfx.levelup(); G.toast(`⭐ Campaign level ${res.levels.at(-1)}!${res.unlocks.length ? ' Unlocked: ' + res.unlocks.join(', ') : ''}`, 'good'); }
  return res;
}

export class Campaign {
  constructor(o) { this.o = o; this.mode = 'camp'; this.label = 'Campaign'; }
  start() {
    const d = DIFFS[this.o.diff];
    Object.assign(DIFF, { aim: d.aim, hp: d.hp, dmg: d.dmg });
    this.d = d;
    this.map = makeMap(Math.random() * 1e9 | 0);
    this.cur = null; this.phase = 'map'; this.votes = {};
    this.earned = 0; this.nodesDone = 0; this.paid = [];
    G.seaAmp = 1; G.admin.drops = false;
    const sp = openSpot(0, 0, 100);
    const hs = humans();
    this.ship = kitShip('camp', { x: sp.x, z: sp.z, yaw: rand(0, 6.28) }, hs[0]);
    this.ship.storage.planks = this.o.diff === 'ferryman' ? 4 : 6;
    newPlayer('camp', this.ship);
    hs.slice(1).forEach((h, i) => placeHuman(h.id, this.ship, this.ship.spawnSpot(i + 1)));
    this.crewList = crewFor(hs, 'camp', this.ship);
    spawnCrew(this.ship, this.crewList);
    G.announce(`🧭 Campaign (${d.name}, ×${d.reward} FT). Choose your route on the map${isOnline() ? ' (everyone votes)' : ''}.`, 'good');
    this.showMap();
  }
  reachable() { return reachableOf(this.map, this.cur); }
  mapState() { return { map: this.map, cur: this.cur, votes: this.votes, d: this.d.name, hull: this.ship.stats().hull, flood: this.ship.flood, planks: this.ship.storage.planks }; }
  showMap() {
    this.phase = 'map'; this.ship.throttle = 0; this.votes = {};
    G.unlock?.();
    G.ui?.campaignMap(this.mapState(), true);
    if (isHost()) broadcast({ t: 'cmap', ...this.mapState() });
  }
  vote(pid, i) {
    if (this.phase !== 'map' || !this.reachable().includes(i)) return;
    this.votes[pid] = i;
    const hs = humans();
    if (isHost()) broadcast({ t: 'cvote', votes: this.votes });
    G.ui?.campaignVotes(this.votes);
    if (hs.every(h => this.votes[h.id] != null)) this.decide();
  }
  decide() {
    const tally = {};
    for (const v of Object.values(this.votes)) tally[v] = (tally[v] || 0) + 1;
    let best = this.votes[G.net.id] ?? +Object.keys(tally)[0], bc = -1;
    for (const [k, c] of Object.entries(tally)) if (c > bc || (c === bc && +k === this.votes[G.net.id])) { bc = c; best = +k; }
    if (best == null || isNaN(best)) return;
    this.choose(best);
  }
  choose(i) {
    const c = this.cur ? this.cur.c + 1 : 0;
    const node = this.map[c][i];
    this.cur = { c, i }; this.node = node;
    G.ui?.closeOverlay();
    if (isHost()) broadcast({ t: 'cclose' });
    if (node.type === 'shop') {
      this.phase = 'shop'; this.paid = [];
      G.ui?.campaignShop(this, true);
      if (isHost()) broadcast({ t: 'cshop' });
      return;
    }
    if (node.type === 'rest') {
      this.ship.repairFraction(0.5); this.ship.pumpAll(); G.me.hp = 100;
      this.reward(40, 30, 'Calm cove: every leak sealed, half of the other damage repaired, water pumped out. Everyone is healed.', true);
      return this.showMap();
    }
    this.startEncounter(node);
  }
  clearArea() {
    for (const s of [...G.ships]) if (s !== this.ship) despawnShip(s);
    for (const b of G.bots) { b.mesh.parent?.remove(b.mesh); G.netHook?.('despawn', 'bot', b); }
    G.bots = [];
    for (const c of G.crates) { c.mesh.parent?.remove(c.mesh); G.netHook?.('despawn', 'crate', c); }
    G.crates = [];
    for (const it of [...G.items]) if (!it.ship && !it.holder) destroyItem(it);
    for (const s of G.sharks) G.netHook?.('despawn', 'shark', s);
    clearSharks();
    clearLifeboats(true);          // boats left on the water stay behind; the dock hangs a new one on the stern
  }
  startEncounter(node) {
    this.phase = 'sail';
    this.clearArea();
    G.seaAmp = node.type === 'storm' ? 2.2 : 1;
    const sp = openSpot(0, 0, 250, 60);
    const s = this.ship;
    s.x = sp.x; s.z = sp.z; s.speed = 0; s.throttle = 0;
    s.updateMatrices();
    const depth = node.c;
    this.enc = { type: node.type, t: 0, done: false, goal: 0, got: 0, enemies: [] };
    humans().forEach((h, i) => { if (h.id !== G.net.id || G.me.frame !== s || !G.me.alive) placeHuman(h.id, s, s.spawnSpot(i)); });
    s.anchor.state = 'up'; s.kx = s.kz = s.side = 0;
    spawnCrew(s, this.crewList);        // the whole crew is back on their feet for every stop
    const ring = dist => { const a = rand(0, 6.28); return openSpot(s.x + Math.cos(a) * dist, s.z + Math.sin(a) * dist, 30, 30); };
    const crewBonus = isOnline() ? humans().length - 1 : 0;
    const enemy = (key, extra = {}) => {
      const { at, ...o } = extra;
      const p = at || ring(rand(130, 170));
      // v0.6.32: better guns further along the route and on harder difficulties (cannons.js ENEMY_TIERS)
      const guns = o.guns ?? Math.min(SHIP_TYPES[key].maxGuns, 1 + Math.floor(depth / 2) + (crewBonus > 1 ? 1 : 0));
      const e = spawnShip(key, { team: 'enemy', x: p.x, z: p.z, yaw: Math.atan2(s.x - p.x, s.z - p.z), guns, gunTypes: enemyGunTypes(depth, this.o.diff, guns), armor: Math.floor(depth / 4), name: o.name || 'Raider ' + SHIP_TYPES[key].name.toLowerCase(), ...o });
      populateShip(e); G.hookShip(e); makeAI(e, { crew: SHIP_TYPES[key].crew + (o.ghost ? 2 : 0) + crewBonus, hp: o.ghost ? 80 : 60 });
      this.enc.enemies.push(e);
      return e;
    };
    const battleN = clamp(1 + Math.floor(depth / 2) + this.d.extra + (crewBonus >= 2 ? 1 : 0), 1, 5);
    const pool = depth < 2 ? ['tug', 'yacht'] : depth < 4 ? ['yacht', 'trawler'] : ['trawler', 'ferry', 'cargo', 'patrol'];
    if (node.type === 'battle') {
      const n = battleN;
      for (let i = 0; i < n; i++) enemy(pick(pool));
      G.announce(`⚔️ ${n} enemy ship${n > 1 ? 's' : ''} on the horizon!`, 'bad');
    } else if (node.type === 'anchorage') {
      // one more raider than a battle, but they sleep at anchor by an island: the first broadside is yours
      const n = Math.min(5, battleN + 1);
      const isl = [...ISLANDS].sort((a, b) => Math.abs(Math.hypot(a.x - s.x, a.z - s.z) - 260) - Math.abs(Math.hypot(b.x - s.x, b.z - s.z) - 260))[0];
      const a0 = isl ? Math.atan2(s.z - isl.z, s.x - isl.x) : 0;
      for (let i = 0; i < n; i++) {
        const a = a0 + (i - (n - 1) / 2) * 0.55;
        const at = isl ? openSpot(isl.x + Math.cos(a) * (isl.r * 1.5 + 40), isl.z + Math.sin(a) * (isl.r * 1.5 + 40), 22, 14) : null;
        const e = enemy(pick(pool), { at, yaw: rand(0, 6.28) });
        e.anchor.state = 'down'; e.anchor.x = e.x; e.anchor.z = e.z;
        e.ai.sleep = true;
      }
      this.enc.at = isl ? { x: isl.x, z: isl.z } : null;
      G.announce(`🏴 ${n} raiders lie at anchor by an island ahead. Sneak close and open fire first: they wake within ${120} m.`, 'warn');
    } else if (node.type === 'escort') {
      // a merchant runs for open water with raiders on her tail
      const m0 = ring(rand(90, 120)), ga = rand(0, 6.28);
      const goal = { x: clamp(m0.x + Math.cos(ga) * 520, -360, 360), z: clamp(m0.z + Math.sin(ga) * 520, -360, 360), thr: 1 };
      const mkey = depth < 3 ? 'ferry' : 'cargo';
      const m = spawnShip(mkey, { team: 'player', x: m0.x, z: m0.z, yaw: Math.atan2(goal.x - m0.x, goal.z - m0.z), guns: 1, name: 'Merchant ' + SHIP_TYPES[mkey].name.toLowerCase(), colors: { hull: '#5a6670', trim: '#e6e2d8', sail: '#d8a020' } });
      populateShip(m); G.hookShip(m); makeAI(m, { crew: 2, hp: 70 });
      m.ai.escort = goal; m.merchant = true;
      this.enc.merchant = m;
      const n = Math.min(4, battleN);
      for (let i = 0; i < n; i++) {
        const a = rand(0, 6.28), at = openSpot(m.x + Math.cos(a) * rand(110, 150), m.z + Math.sin(a) * rand(110, 150), 30, 30);
        const e = enemy(pick(pool), { at, yaw: Math.atan2(m.x - at.x, m.z - at.z) });
        e.ai.prey = m;
      }
      G.announce(`🚢 A merchant is under attack by ${n} raider${n > 1 ? 's' : ''}! Sink them before they sink her.`, 'bad');
    } else if (node.type === 'rescue') {
      // sailors adrift: each one tires out after a while. Steer alongside or swim over to haul them in
      const c = ring(70);
      this.enc.goal = 5 + crewBonus; this.enc.saved = 0; this.enc.lost = 0;
      for (let i = 0; i < this.enc.goal; i++) {
        let x = c.x, z = c.z;
        for (let k = 0; k < 12; k++) { x = c.x + rand(-40, 40); z = c.z + rand(-40, 40); if (groundHeight(x, z) < -3) break; }
        const cr = spawnCrate(new THREE.Vector3(x, 0, z), 'survivor', false);
        cr.state = 'float'; cr.stamina = rand(120, 200) - depth * 6;
      }
      for (let i = 0; i < 3 + depth; i++) spawnShark(c.x + rand(-50, 50), c.z + rand(-50, 50));
      if (depth >= 3) enemy('tug');
      G.announce(`🛟 ${this.enc.goal} sailors adrift! Steer alongside or swim out to haul them aboard before they tire.`, 'warn');
    } else if (node.type === 'wreck') {
      const c = ring(60);
      this.enc.goal = 4 + crewBonus;
      for (let i = 0; i < 8 + crewBonus * 2; i++) { const cr = spawnCrate(new THREE.Vector3(c.x + rand(-25, 25), 0, c.z + rand(-25, 25)), rollLoot(), false); cr.state = 'float'; }
      for (let i = 0; i < 5 + depth; i++) spawnShark(c.x + rand(-40, 40), c.z + rand(-40, 40));
      if (depth >= 3) enemy('tug');
      G.announce(`⚓ A wreck! Swim out and grab ${this.enc.goal} crates. Watch the sharks.`, 'warn');
    } else if (node.type === 'storm') {
      this.enc.goal = 100;
      const enc = this.enc;
      if (depth >= 2) setTimeout(() => { if (G.game === this && !this.over && this.enc === enc && !enc.done) enemy('tug'); }, 40000);
      G.announce('⛈️ Storm! Survive 100 seconds. Lightning starts fires: bring buckets.', 'warn');
    } else if (node.type === 'boss') {
      enemy('cruise', { ghost: true, hpMult: 2 * this.d.hp, guns: 5, name: "The Ferryman's liner" });
      enemy('yacht', { ghost: true, name: 'Ghost yacht' }); enemy('yacht', { ghost: true, name: 'Ghost yacht' });
      G.seaAmp = 1.4;
      sfx.horn();
      G.announce('💀 The Ferryman has come to collect your token...', 'bad');
    }
    spawnSharksNear(3, s);
    G.lock?.();
  }
  // ---- castaways: your ship is gone, but you can take one of theirs ----
  stealable() { return (this.enc?.enemies || []).filter(s => !s.sinking && !s.sunk && !s.gone); }
  crewLeft(s) { return G.bots.filter(b => b.ship === s && b.alive).length; }
  // an enemy ship with nobody alive aboard and its engine wrecked is dead in the water: it counts as destroyed
  // (latched: her crew can't come back to fix it, and the AI stops patching the engine)
  knockedOut(s) {
    if (s.knockedOut) return true;
    if (s.sinking || s.sunk || s.team === 'player' || this.crewLeft(s) || s.engineFactor() > 0) return false;
    s.knockedOut = true; s.ai = null; s.throttle = 0; s.rudderIn = 0;
    G.announce(`💀 The ${s.name} is dead in the water: no crew, no engine. She counts as destroyed.`, 'good');
    if (s.lastHitBy?.isPlayer) sunkBy(s);
    return true;
  }
  beaten(s) { return s.sinking || s.sunk || this.knockedOut(s); }
  updateStranded(dt) {
    const e = this.enc;
    if (!this.stranded) {
      if (!this.ship.sinking && !this.ship.sunk) return false;
      if (!this.stealable().length) return false;            // nothing to take: the run ends when she goes under
      this.stranded = true;
      G.announce('🏴‍☠️ Your ship is lost! Board an enemy ship and take out EVERYONE aboard: she\'s yours then.', 'bad');
      sfx.horn?.();
    }
    const left = this.stealable();
    if (!left.length) { this.lose('🌊 Your ship went down and there was nothing left to take'); return true; }
    // the Ferryman: no ship and nobody left alive to take one = he has you all (the dead wait: holdRespawn)
    if (e.type === 'boss' && !G.players.some(p => p.alive)) { this.lose('💀 The Ferryman collected the whole crew'); return true; }
    for (const s of left) {
      if (this.crewLeft(s)) continue;
      // nobody alive on her, and one of us is aboard: she's ours
      if (!G.players.some(p => p.alive && (p.frame === s || p.stationShip?.() === s))) continue;
      this.capture(s);
      break;
    }
    void dt;
    return true;
  }
  capture(s) {
    const old = this.ship;
    s.team = 'player'; s.ai = null; s.captain = null; s.brake = false; s.knockedOut = false;
    if (s.driver?.isBot) s.driver = null;
    for (const c of s.cannons) if (c.user?.isBot) c.user = null;
    s.throttle = 0; s.rudderIn = 0;
    s.name = 'Captured ' + s.def.name.toLowerCase();
    this.enc.enemies = this.enc.enemies.filter(x => x !== s);
    this.ship = s; this.stranded = false;
    for (const p of G.players) p.home = s;
    for (const it of [...G.items]) if (it.ship === old && old.sunk) destroyItem(it);
    spawnCrew(s, this.crewList);        // your hired crew swim over and come aboard
    G.announce(`🏴‍☠️ You captured the ${s.def.name.toLowerCase()}! She's your ship now, damage and all.`, 'good');
    sfx.levelup?.();
    if (this.enc.enemies.every(x => this.beaten(x)) && SINK_ALL.has(this.enc.type)) this.complete();
  }
  // boss fight only: with our ship gone, the dead stay down until a crewmate captures one
  holdRespawn() { return this.phase === 'sail' && this.enc?.type === 'boss' && !!this.stranded && !this.over; }
  // one raider at the anchorage woke up: the alarm wakes the whole pack
  onShipWake() {
    const e = this.enc;
    if (!e || e.type !== 'anchorage') return;
    if (!e.woke) { e.woke = true; G.announce('🔔 The raiders are awake! Anchors coming up!', 'bad'); sfx.horn?.(); }
    for (const x of e.enemies) wakeShip(x);
  }
  // castaway hauled aboard (by hand or by steering alongside)
  rescued() {
    const e = this.enc;
    e.saved++; sfx.coin?.();
    G.announce(`🛟 Castaway saved! ${e.saved}/${e.goal}`, 'good');
  }
  lose(title) {
    if (this.over) return;
    this.over = true;
    const r = { title, mode: 'camp', lines: [`Difficulty: ${this.d.name}`, `Stops cleared: ${this.nodesDone}`, `FT earned this run: ${this.earned}`], ft: 0, xp: 0, lost: true };
    setTimeout(() => { if (isHost()) broadcast({ t: 'cres', r }); campResults(r); }, 3000);
  }
  // castaways come back in the water near the closest ship they can take
  respawnSea(p) {
    if (!this.stranded) return null;
    const w = p.worldPos(new THREE.Vector3());
    let best = null, bd = Infinity;
    for (const s of this.stealable()) { const d = Math.hypot(s.x - w.x, s.z - w.z); if (d < bd) { bd = d; best = s; } }
    if (!best) return null;
    const a = rand(0, 6.28);
    return new THREE.Vector3(best.x + Math.cos(a) * (best.hw + 18), 0.5, best.z + Math.sin(a) * (best.hw + 18));
  }
  update(dt) {
    const e = this.enc;
    if (this.phase !== 'sail' || !e || e.done || this.over) return;
    e.t += dt;
    if (this.updateStranded(dt)) return;
    if (e.type === 'escort' && (e.merchant.sinking || e.merchant.sunk)) return this.complete('🚢 The merchant went down. No pay for this stop.');
    if (SINK_ALL.has(e.type)) { if (e.enemies.every(s => this.beaten(s))) this.complete(); }
    else if (e.type === 'wreck') { if (e.got >= e.goal) this.complete(); }
    else if (e.type === 'rescue') {
      const s = this.ship;
      for (const c of [...G.crates]) {
        if (c.loot !== 'survivor') continue;
        c.stamina = (c.stamina ?? 150) - dt;
        // your hull right alongside: they grab the side and climb up
        const lp = s.toLocal(v1.copy(c.wp));
        if (c.state === 'float' && !s.sinking && s.inBox(lp, 1.5) && Math.abs(lp.x) < s.halfAt(lp.y / s.deckTop, lp.z / s.hl) + 1.2) { removeCrate(c); this.rescued(); continue; }
        if (c.stamina <= 0) {
          removeCrate(c); e.lost++;
          FX.splash(c.wp.x, c.wp.y, c.wp.z, 1); G.netFx?.({ k: 'splash', p: [c.wp.x, c.wp.y, c.wp.z], s: 1 });
          G.announce(`🫧 A castaway slipped under. Lost: ${e.lost}`, 'bad');
        }
      }
      if (e.saved + e.lost >= e.goal) this.complete(e.saved ? '' : '🫧 Nobody could be saved. No pay for this stop.');
    }
    else if (e.type === 'storm') {
      e.strike = (e.strike ?? 6) - dt;
      if (e.strike <= 0) {
        e.strike = rand(5, 9);
        const s = this.ship;
        const p = s.toWorld(v1.set(rand(-s.hw, s.hw) * 0.6, s.deckTop + 0.5, rand(-s.hl, s.hl) * 0.7));
        s.damageSphere(p, 1.0, 6, null, 0.9);
        FX.explosion(p.x, p.y, p.z, 0.7); FX.flash(p.x, p.y + 30, p.z, 40); G.flashScreen = 0.25; sfx.thunder();
        G.netFx?.({ k: 'boom', p: [p.x, p.y, p.z], r: 0.7 });
      }
      if (e.t >= e.goal) this.complete();
    }
  }
  onCrateOpened(c) {
    if (this.enc?.type === 'wreck') { this.enc.got++; G.announce(`📦 Salvage ${this.enc.got}/${this.enc.goal}`); }
    else if (this.enc?.type === 'rescue' && c?.loot === 'survivor' && !this.enc.done) this.rescued();
  }
  // fail = a stop that went wrong (merchant sunk, nobody saved): you move on, but nobody pays
  complete(fail = '') {
    const e = this.enc;
    e.done = true;
    const depth = this.node.c;
    // whatever is still afloat out there stops fighting while you're at the dock
    for (const x of G.ships) if (x.ai && x !== this.ship) { x.ai.calm = true; x.throttle = 0; }
    if (fail) {
      this.reward(0, 20 + depth * 5, fail);
      setTimeout(() => { if (G.game === this && !this.over) this.showDock(); }, 3500);
      return;
    }
    let base = { battle: 70 + 20 * depth, anchorage: 85 + 20 * depth, escort: 75 + 20 * depth, rescue: 80 + 20 * depth, wreck: 60 + 15 * depth, storm: 80 + 15 * depth, boss: 500 }[e.type];
    const xp = { battle: 90, anchorage: 100, escort: 90, rescue: 90, wreck: 70, storm: 80, boss: 400 }[e.type] + depth * 10;
    if (e.type === 'boss') {
      const ft = Math.round(base * this.d.reward);
      this.earned += ft; this.over = true;
      const r = { title: '🏆 The Ferryman is defeated!', mode: 'camp', lines: [`Difficulty: ${this.d.name}`, `Stops cleared: ${this.nodesDone + 1}`, `FT earned this run: ${this.earned}`], ft, xp: Math.round(xp * this.d.reward) };
      if (isHost()) broadcast({ t: 'cres', r });
      campResults(r);
      return;
    }
    let msg = `${NODE[e.type].icon} ${NODE[e.type].name} cleared!`;
    if (e.type === 'rescue') { base = Math.round(base * e.saved / e.goal); msg = `🛟 ${e.saved}/${e.goal} castaways saved!`; }
    if (e.type === 'escort') { addPlanks(this.ship, 4); msg = '🚢 The merchant is safe! She hands over 4 planks.'; }
    this.reward(base, xp, msg);
    setTimeout(() => { if (G.game === this && !this.over) this.showDock(); }, 3500);
  }
  // after a fight: a small dock. 2 free planks, and a cheap repair for 10 FT.
  showDock() {
    this.phase = 'dock'; this.ship.throttle = 0; this.paid = [];
    addPlanks(this.ship, 2);
    G.unlock?.();
    G.ui?.campaignDock(this, true);
    if (isHost()) broadcast({ t: 'cdock' });
  }
  leaveDock() { G.ui?.closeOverlay(); this.showMap(); }
  reward(ft, xp, msg, heal = false) {
    ft = Math.round(ft * this.d.reward); xp = Math.round(xp * this.d.reward);
    this.earned += ft; this.nodesDone++;
    campReward({ ft, xp, msg });
    if (isHost()) broadcast({ t: 'creward', ft, xp, msg, heal });
  }
  onShipSunk(s) {
    if (s === this.ship && !this.over) {
      if (this.stranded || (this.phase === 'sail' && this.stealable().length)) { this.stranded = true; return; }    // take theirs (updateStranded)
      this.lose('🌊 Your ship went down');
    } else if (s.lastHitBy?.isPlayer && s.team !== 'player' && !s.knockedOut) sunkBy(s);
  }
  onDeath() {}
  respawnShip() { return this.stranded || this.ship.sunk ? null : this.ship; }
  hud() {
    const e = this.enc, n = this.node;
    if (this.phase !== 'sail' || !e) return `<b>🧭 Campaign</b> · ${this.d.name}`;
    let goal = '';
    const afloat = e.enemies.filter(s => !this.beaten(s));
    if (e.type === 'battle' || e.type === 'boss') goal = `Enemy ships left: <b>${afloat.length}</b>`;
    if (e.type === 'anchorage') { const z = afloat.filter(s => s.ai?.sleep).length; goal = `Raiders left: <b>${afloat.length}</b>${z ? ` · 💤 ${z} still asleep at anchor` : ' · 🔔 awake!'}`; }
    if (e.type === 'escort') goal = `Raiders left: <b>${afloat.length}</b> · Merchant hull: <b>${Math.round(e.merchant.stats().hull * 100)}%</b>`;
    if (e.type === 'rescue') {
      const adrift = G.crates.filter(c => c.loot === 'survivor');
      const weak = adrift.length ? Math.min(...adrift.map(c => c.stamina ?? 0)) : 0;
      goal = `Saved: <b>${e.saved}/${e.goal}</b> · adrift ${adrift.length} · lost ${e.lost}${adrift.length ? ` · ⏳ weakest ${Math.max(0, Math.ceil(weak))} s` : ''}`;
    }
    if (e.type === 'wreck') goal = `Salvage: <b>${e.got}/${e.goal}</b>`;
    if (e.type === 'storm') goal = `Survive: <b>${Math.max(0, Math.ceil(e.goal - e.t))}s</b>`;
    if (this.stranded) {
      const crews = this.stealable().map(s => this.crewLeft(s)).sort((a, b) => a - b);
      goal = `<span class="bad">🏴‍☠️ Ship lost! Board an enemy ship and kill everyone aboard to take it.</span><br>Enemy crew left: <b>${crews.join(' / ') || '-'}</b>`;
    }
    return `<b>${NODE[n.type].icon} ${NODE[n.type].name}</b> · stop ${n.c + 1}/7<br>${e.done ? '✅ Cleared! Back to the map…' : goal}`;
  }
  netState() {
    const st = { mode: 'camp', hud: this.hud(), ship: this.ship.id, stranded: !!this.stranded, bossHold: this.holdRespawn() };
    if (this.stranded) { const s = this.stealable()[0]; if (s) st.sea = [Math.round(s.x), Math.round(s.z), Math.round(s.hw)]; }
    return st;
  }
  // ship-wide purchase (anyone can pay, the host applies it). Everyone sees who paid for what (ui campaignPaid).
  shipBuy(id, pid = G.net.id) {
    const ok = this.shipApply(id);
    if (ok) {
      this.paid = this.paid || [];
      this.paid.push({ id, name: PAID_NAME[id] || id, by: humans().find(h => h.id === pid)?.name || 'A crewmate' });
      G.ui?.campaignPaid?.(this.paid);
      if (isHost()) broadcast({ t: 'cpaid', paid: this.paid });
    }
    return ok;
  }
  shipApply(id) {
    const s = this.ship;
    if (id === 'repair') { if (this.paid?.some(x => x.id === 'repair')) return false; s.repairAll(); s.pumpAll(); return true; }
    if (id === 'dock') { if (this.docked === this.nodesDone) return false; this.docked = this.nodesDone; s.repairAll(); s.pumpAll(); return true; }
    if (id === 'planks') { if (s.storage.planks >= plankCap(s)) return false; addPlanks(s, 6); return true; }
    if (id === 'refit') { if (s.guns >= s.def.maxGuns) return false; this.refit(s.guns + 1); return true; }
    return false;
  }
  refit(guns) {
    const old = this.ship, cfg = shipCfg('camp', old.key);
    const s = spawnShip(old.key, { team: 'player', guns, gunTypes: [...old.gunTypes, ...(cfg.gunTypes || []).slice(old.gunTypes.length)], armor: cfg.armor, pump: cfg.pump, engine: cfg.engine, racks: old.racks, lifeboat: old.lifeboat, x: old.x, z: old.z, yaw: old.yaw, name: old.name, colors: old.colors });
    populateShip(s); G.hookShip(s);
    s.storage.planks = old.storage.planks;
    for (const it of [...G.items]) if (it.ship === old) destroyItem(it);
    despawnShip(old);
    this.ship = s;
    humans().forEach((h, i) => placeHuman(h.id, s, s.spawnSpot(i)));
    spawnCrew(s, this.crewList);
  }
  leaveShop() { G.ui?.closeOverlay(); this.reward(0, 10, '🛒 Harbour visited.'); this.showMap(); }
  end() { Object.assign(DIFF, { aim: 1, hp: 1, dmg: 1 }); }
}
function campResults(r) {
  const res = r.ft || r.xp ? award('camp', r.xp, r.ft) : { levels: [], unlocks: [] };
  G.showResults?.({ ...r, ...res });
}

// ================= GUEST MIRROR =================
// Guests do not run the rules: they show what the host sends and handle their own player.
export class GuestGame {
  constructor(mode, o) { this.mode = mode; this.o = o; this.state = {}; this.label = mode; }
  start() { }
  netApply(st) {
    this.state = st;
    if (st.zone) {
      this.zone = st.zone;
      if (!this.wall) { this.wall = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 120, 96, 1, true), new THREE.MeshBasicMaterial({ color: '#2a1f3a', transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false })); G.scene.add(this.wall); }
      this.wall.position.set(st.zone.x, 30, st.zone.z); this.wall.scale.set(st.zone.r, 1, st.zone.r);
    }
  }
  update() {
    if (this.mode !== 'ffa') return;
    if (this.zone && !this.ended) stormSelf(this, this.zone);
    const me = G.me;      // dead, waiting to respawn, and my boat breaks: out
    if (me && !me.alive && !me.out && !this.ended && !boatHolds(this.boat(me))) { me.out = true; act('ffaOut'); }
  }
  boat(p) { return p.home && !p.home.gone ? p.home : G.ships.find(s => s.team === G.net.id); }
  hud() { return (this.state.hud || '') + (this.outside ? '<div class="bad">⚡ You are in the storm! Get back inside!</div>' : ''); }
  respawnSea() {
    const s = this.state.sea;
    if (!this.state.stranded || !s) return null;
    const a = rand(0, 6.28);
    return new THREE.Vector3(s[0] + Math.cos(a) * (s[2] + 18), 0.5, s[1] + Math.sin(a) * (s[2] + 18));
  }
  holdRespawn() { return this.mode === 'camp' && !!this.state.bossHold; }
  respawnShip(p) {
    if (this.mode === 'ffa') { const b = this.boat(p); return boatHolds(b) ? b : null; }
    if (this.state.stranded) return null;
    const id = this.state.ship;
    const s = id ? G.ships.find(x => x.id === id) : null;
    return s && !s.sunk ? s : (p.home && !p.home.sunk && !p.home.gone ? p.home : G.ships.find(x => x.team === 'player' && !x.sunk));
  }
  onDeath(p, by, kind) {
    if (this.mode !== 'ffa' || this.ended) return;
    p.out = this.o?.layout === 'one' || !boatHolds(this.boat(p), p.worldPos(v1));     // one ship: one life
    if (p.out) act('ffaOut');
  }
  spectate(cam) { spectateCam(cam, G.ships.find(s => !s.sunk && s.team !== 'neutral')); }
  ffaEnd(m) { this.ended = true; const won = m.winner === G.net.id; if (won) sfx.levelup(); setTimeout(() => ffaFinish(won, m.places?.[G.net.id] || 0, m.time), 3000); }
  vote(i) { act('vote', i); }
  end() { if (this.wall) G.scene.remove(this.wall); }
}
export { isGuest, NET, campResults };
