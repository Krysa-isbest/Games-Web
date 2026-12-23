// The raid as the host runs it (design 13, 14, 31 and 32): waves, what every zombie sees, hears and does, bites, how hits
// throw it about and take its arms and legs, drops, health.
// Pure rules, no three.js. What everybody has to know goes out through session.tell(); it writes the same things into
// session.zombies, session.loot and session.raid on every machine, so here only the thinking (z.ai) is private.
import { KINDS, WAVES, RAID, RIG, HP, JOBS, waveMix, zombieHp, neckOf, crawls, limps, armless, pickJob, rareDrop } from '../data/zombies.js';
import { ITEMS, ITEM } from '../data/items.js';
import { carried } from './carry.js';
import { throwDamage, sharp, cuts } from './weapons.js';
import { Nav } from './nav.js';

const EYE = 1.6, LOW = 0.5;                                  // a zombie's eyes standing and crawling (m)
export const MODE = { stand: 0, walk: 1, hunt: 2, bite: 3, stagger: 4, down: 5, up: 6 };
const R = Math.random, dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const yawTo = (dx, dz) => Math.atan2(-dx, -dz);              // a figure looks along -z at yaw 0
const eyeOf = p => (p.pos.y || 0) + (p.crouch ? 1.0 : 1.6);

export const newStat = () => ({ kills: 0, dealt: 0, taken: 0, used: 0, broken: 0, coins: 0, deaths: 0, fast: 0, big: 0 });      // fast, big: Runners and Brutes among the kills

export class Raid {
  constructor(S) {
    this.S = S; this.nav = new Nav(S.L);
    this.n = 0; this.cleared = 0; this.ph = 'wave'; this.queue = 0; this.kinds = []; this.wait = 0; this.spawnT = 0; this.over = 0;
    this.team = [...S.players.values()].filter(p => !p.dead).length;
    this.id = 1; this.lid = 1;
  }
  get alive() { return [...this.S.zombies.values()].filter(z => !z.dead); }
  living() { return [...this.S.players.values()].filter(p => !p.dead); }
  start() { this.wave(1); }

  // ---------- waves ----------
  wave(n) { this.n = n; this.ph = 'wave'; this.kinds = waveMix(n, this.S.round, this.team, R); this.queue = this.kinds.length; this.spawnT = 0; this.tellWave(); }
  tellWave(bonus = 0) { this.S.tell('WAVE', { n: this.n, ph: this.ph, left: this.queue + this.alive.length, s: this.ph === 'wave' ? 0 : this.wait, bonus }); }
  spawn() {
    const here = this.living(), away = q => Math.min(...here.map(p => Math.hypot(p.pos.x - q.x, p.pos.z - q.z)), 1e9);
    const far = this.S.L.nests.filter(q => away(q) >= 30), q = far.length ? far[Math.floor(R() * far.length)] : [...this.S.L.nests].sort((a, b) => away(b) - away(a))[0];
    const at = { x: q.x + (R() - 0.5) * 1.6, z: q.z + (R() - 0.5) * 1.6 };
    this.nav.push(at);
    const id = this.id++, k = this.kinds.pop() || 'walker';
    this.queue--;
    this.S.tell('ZADD', { z: id, k, j: pickJob(R(), k), x: r2(at.x), y: r2(at.z), a: r2(R() * 6.28) });
    const z = this.S.zombies.get(id);
    z.hp = z.max = zombieHp(k, this.S.round);
    // pool: what each arm and leg still takes; kx, kz: how fast a hit pushes it; halt, reel, lie, rise: s left of each;
    // calm: s without another stumble; lay: the way it fell
    z.ai = { pool: Array(4).fill(KINDS[k].limb * z.max / KINDS[k].hp), kx: 0, kz: 0, halt: 0, reel: 0, lie: 0, rise: 0, calm: 0, lay: [0, 0],
      prey: null, seen: false, last: null, lost: 0, noise: null, search: 0, goal: null, rest: 0, way: null, wayT: 0, look: R() * 0.25, cool: 0, wind: 0, bleed: 0, bleedN: 0, by: null, pace: 0.9 + R() * 0.2 };
  }
  waveDone() {
    this.cleared++;
    this.S.wallet += RAID.wavePay;
    for (const p of this.living()) if (p.hp < HP) this.setHp(p, HP);
    const last = this.n >= WAVES.length;
    this.ph = last ? 'loot' : 'rest'; this.wait = last ? RAID.loot : RAID.rest;
    this.S.sendStore();
    this.tellWave(RAID.wavePay);
  }

  // host, every frame
  tick(dt) {
    const S = this.S, here = this.living();
    if (!here.length) {                                       // nobody is left standing: a moment to see it, then the results
      if ((this.over += dt) >= 3) S.endRaid();
      return;
    }
    if (this.ph === 'wave') {
      this.spawnT -= dt;
      if (this.queue > 0 && this.spawnT <= 0 && this.alive.length < RAID.alive) { this.spawnT = 0.7; this.spawn(); }
      if (!this.queue && !this.alive.length) this.waveDone();
    } else if ((this.wait -= dt) <= 0) { if (this.ph === 'loot') { S.endRaid(); return; } this.wave(this.n + 1); }
    const t = S.now();
    for (const p of here) {
      if (p.hp >= HP || t - (p.hurtAt ?? -1e9) < RAID.regenAfter * 1000) { p.regenT = 0; continue; }
      p.regenT = (p.regenT || 0) + dt * RAID.regen;
      if (p.regenT >= 1) { p.regenT -= 1; this.setHp(p, p.hp + 1); }
    }
    this.flying(dt);
    const list = this.alive;
    for (const z of list) if (!z.dead) this.think(z, dt);
    this.apart(list);
  }

  // ---------- one zombie ----------
  think(z, dt) {
    const K = KINDS[z.k], a = z.ai, S = this.S;
    if (a.bleed > 0) {
      a.bleed -= dt; a.bleedN += RAID.bleed.dps * dt;
      if (a.bleedN >= 1) { a.bleedN -= 1; this.hurt(z, 1, S.players.get(a.by), 0, 0); if (z.dead) return; }
    }
    a.cool -= dt; a.calm -= dt;
    if (Math.abs(a.kx) + Math.abs(a.kz) > 0.05) { z.x += a.kx * dt; z.z += a.kz * dt; const k = Math.exp(-9 * dt); a.kx *= k; a.kz *= k; this.nav.push(z); }
    if (a.lie > 0) {
      z.m = MODE.down;
      if ((a.lie -= dt) <= 0) { a.look = 0; if (crawls(z)) { z.m = MODE.hunt; a.halt = 0.4; } else a.rise = RAID.up; }
      return;
    }
    if (a.rise > 0) { a.rise -= dt; z.m = MODE.up; return; }
    if (a.reel > 0) { a.reel -= dt; z.m = MODE.stagger; return; }
    if (a.halt > 0) { a.halt -= dt; z.m = a.prey ? MODE.hunt : MODE.stand; return; }
    const low = crawls(z), none = armless(z), range = low ? RAID.crawl.range : K.range;
    let p = a.prey ? S.players.get(a.prey) : null;
    if (a.prey && (!p || p.dead)) { a.prey = null; a.noise = a.last; a.search = RAID.search / 2; p = null; }
    if (a.wind > 0) {                                         // the arms are up: the hit lands at the end of it
      if (p) this.turn(z, p.pos.x - z.x, p.pos.z - z.z, dt);
      a.wind -= dt; z.m = MODE.bite;
      if (a.wind <= 0) { a.cool = K.cool; if (p) this.bite(z, p, K); }
      return;
    }
    if ((a.look -= dt) <= 0) { a.look = 0.2 + R() * 0.1; this.sense(z); p = a.prey ? S.players.get(a.prey) : null; }
    if (p) {
      if (a.seen) { a.last = { x: p.pos.x, z: p.pos.z }; a.lost = 0; } else if ((a.lost += dt) > RAID.search) { a.prey = null; a.goal = null; return; }
      const d = Math.hypot(p.pos.x - z.x, p.pos.z - z.z);
      if (a.seen && d <= range && ((a.cool <= 0 && !none) || d < range - 0.4)) {          // near enough to hit; between two hits it still comes closer
        this.turn(z, p.pos.x - z.x, p.pos.z - z.z, dt); z.m = MODE.hunt;
        if (a.cool <= 0 && !none) { a.wind = K.wind; z.m = MODE.bite; S.tell('ZACT', { z: z.z0, k: 'bite' }); }
        return;
      }
      z.m = this.walk(z, a.last, this.pace(z, K.speed), dt) ? MODE.hunt : MODE.stand;
      return;
    }
    if (a.noise) {
      if ((a.search -= dt) <= 0) { a.noise = null; a.goal = null; return; }
      z.m = this.walk(z, a.noise, this.pace(z, K.roam), dt) ? MODE.walk : MODE.stand;
      if (z.m === MODE.stand) z.a = wrap(z.a + Math.sin(a.search * 1.3) * dt * 1.2);         // there already: it looks around
      return;
    }
    if (a.rest > 0) { a.rest -= dt; z.m = MODE.stand; return; }
    // nothing to hunt: they drift to where people are, so a wave never waits at the edge of the map
    if (!a.goal) {
      const here = this.living(), q = here[Math.floor(R() * here.length)], wide = this.alive.length + this.queue <= 3 ? 5 : 14;
      a.goal = { x: Math.max(2, Math.min(S.L.w - 2, q.pos.x + (R() - 0.5) * 2 * wide)), z: Math.max(2, Math.min(S.L.h - 2, q.pos.z + (R() - 0.5) * 2 * wide)) };
      a.goalT = 25;
    }
    const goes = this.walk(z, a.goal, this.pace(z, K.roam * 0.9), dt);
    z.m = goes ? MODE.walk : MODE.stand;
    if (!goes || (a.goalT -= dt) <= 0) { a.goal = null; a.rest = goes ? 0 : 0.8 + R() * 2; }
  }
  // how fast it gets on: a bad leg slows it, without one it crawls, without arms too it only wriggles
  pace(z, v) { return z.ai.pace * (crawls(z) ? Math.min(v, armless(z) ? RAID.crawl.armless : RAID.crawl.speed) : limps(z) ? v * RAID.limp : v); }
  turn(z, dx, dz, dt) { const d = wrap(yawTo(dx, dz) - z.a), m = 4.5 * dt; z.a = wrap(z.a + Math.max(-m, Math.min(m, d))); return Math.abs(d); }
  // one step towards a place; false = it is there, or there is no way
  walk(z, to, speed, dt) {
    const a = z.ai;
    if (Math.hypot(to.x - z.x, to.z - z.z) < 0.4) { a.way = null; return false; }
    a.wayT -= dt;
    if (a.wayT <= 0 || !a.way || Math.hypot(a.way.x - z.x, a.way.z - z.z) < 0.2) { a.wayT = 0.5; a.way = this.nav.next(z.x, z.z, to.x, to.z); }
    if (!a.way) return false;
    const dx = a.way.x - z.x, dz = a.way.z - z.z, d = Math.hypot(dx, dz);
    if (d < 1e-3) return true;
    const off = this.turn(z, dx, dz, dt), s = Math.min(d, speed * dt * (off > 1.2 ? 0.25 : 1));
    z.x += dx / d * s; z.z += dz / d * s;
    this.nav.push(z);
    return true;
  }
  sees(z, p) { return this.nav.sees(z.x, z.limbs && crawls(z) ? LOW : EYE, z.z, p.pos.x, eyeOf(p), p.pos.z); }
  // who does it see now? The nearest one counts. A new one makes it growl, and those close by hunt along
  sense(z) {
    const a = z.ai, had = a.prey;
    let best = null, bd = 1e9;
    for (const p of this.living()) {
      const dx = p.pos.x - z.x, dz = p.pos.z - z.z, d = Math.hypot(dx, dz);
      if (d >= bd || d > RAID.sight) continue;
      if (d > 2 && had !== p.pid && Math.abs(wrap(yawTo(dx, dz) - z.a)) > RAID.fov / 2 * Math.PI / 180) continue;
      if (!this.sees(z, p)) continue;
      best = p; bd = d;
    }
    a.seen = !!best;
    if (best) this.hunt(z, best, had !== best.pid);
  }
  hunt(z, p, tell) {
    const a = z.ai;
    a.prey = p.pid; a.last = { x: p.pos.x, z: p.pos.z }; a.lost = 0; a.noise = null; a.goal = null; a.rest = 0;
    if (!tell) return;
    this.S.tell('ZACT', { z: z.z0, k: 'see' });
    for (const o of this.alive) if (o !== z && !o.ai.prey && dist(o, z) <= RAID.share) { o.ai.prey = p.pid; o.ai.last = { ...a.last }; o.ai.lost = 0; o.ai.noise = null; o.ai.goal = null; o.ai.rest = 0; }
  }
  // something is heard within r metres of there
  noise(x, z, r) {
    for (const o of this.alive) {
      if (o.ai.seen || Math.hypot(o.x - x, o.z - z) > r) continue;
      if (o.ai.prey) { o.ai.last = { x, z }; o.ai.lost = 0; } else { o.ai.noise = { x, z }; o.ai.search = RAID.search + 8; o.ai.rest = 0; }
    }
  }
  // they do not walk through each other
  apart(list) {
    for (let i = 0; i < list.length; i++) for (let k = i + 1; k < list.length; k++) {
      const a = list[i], b = list[k], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), keep = KINDS[a.k].wide + KINDS[b.k].wide;
      if (a.dead || b.dead || d >= keep || a.m === MODE.down || b.m === MODE.down) continue;
      const m = (keep - d) / 2, nx = d > 1e-3 ? dx / d : 1, nz = d > 1e-3 ? dz / d : 0;
      a.x -= nx * m; a.z -= nz * m; b.x += nx * m; b.z += nz * m;
      this.nav.push(a); this.nav.push(b);
    }
  }

  // ---------- they hit you ----------
  bite(z, p, K) {
    const dx = p.pos.x - z.x, dz = p.pos.z - z.z, d = Math.hypot(dx, dz), low = crawls(z);
    if (p.dead || armless(z) || d > (low ? RAID.crawl.range : K.range) + 0.3 || (p.pos.y || 0) > (low ? 0.8 : 1.7) || Math.abs(wrap(yawTo(dx, dz) - z.a)) > 1.2 || !this.sees(z, p)) return;
    // blocking helps only towards the front
    const front = (-Math.sin(p.yaw) * -dx - Math.cos(p.yaw) * -dz) / (d || 1) > 0.35, blocks = !!(p.fl & 1) && front;
    const n = Math.max(1, Math.round(K.dmg * (low ? RAID.crawl.dmg : 1) * (z.limbs[0] === 2 || z.limbs[1] === 2 ? 0.5 : 1) * (!blocks ? 1 : p.hands[0] || p.hands[1] ? RAID.block : RAID.blockBare)));
    p.hurtAt = this.S.now(); p.stat.taken += Math.min(n, p.hp);
    // a Brute throws you back (m), less when you hold something against it
    const far = low ? 0 : K.shove * (blocks ? 0.4 : 1);
    this.setHp(p, p.hp - n, z.z0, blocks, far ? [r2(dx / (d || 1) * far), r2(dz / (d || 1) * far)] : null);
    if (p.hp <= 0) this.die(p);
  }
  setHp(p, hp, z = 0, blocked = false, k = null) { this.S.tell('HP', { p: p.pid, h: Math.max(0, Math.min(HP, hp)), z, bl: blocked ? 1 : 0, ...(k ? { k } : {}) }); }
  // dead for this raid: what they carried falls around them and anybody can pick it up
  die(p) {
    const S = this.S;
    p.stat.deaths++;
    for (const x of carried(p)) S.addObject(x.i, p.pos.x + (R() - 0.5) * 0.9, (p.pos.y || 0) + 0.7, p.pos.z + (R() - 0.5) * 0.9, [0, 0.5, 0], [0, 0, 0, 1], x.st, x.pr, x.wr);
    p.hands = [null, null]; p.pack = p.pack.map(() => null);
    S.sendInv(p);
    S.tell('PDIE', { p: p.pid });
  }

  // ---------- you hit them ----------
  // part: 0 body, 1 head, 2 3 arms, 4 5 legs (right, left). n already has the head in it. How big a hit is for this zombie
  // decides what it does: jerk, stumble, fall (13.4)
  strike(z, n, p, part, x, thrown) {
    if (part >= 2) n = Math.max(1, Math.round(n * 0.75));
    const K = KINDS[z.k], a = z.ai, dx = z.x - p.pos.x, dz = z.z - p.pos.z, d = Math.hypot(dx, dz) || 1, dir = [r2(dx / d), r2(dz / d)], share = n / z.max, dies = n >= z.hp, big = K.calm > 0;
    const lies = a.lie > 0, low = crawls(z), falls = share >= RAID.fall && !low, stumbles = share >= RAID.stagger && a.calm <= 0;
    this.S.tellHit(p.pid, x, n, part === 1, thrown, z.z0, { b: part, d: dir, r: dies || lies ? 0 : falls ? 2 : stumbles ? 1 : 0 });
    if (x.i >= 0 && sharp(x) && R() < RAID.bleed.chance) { a.bleed = RAID.bleed.time; a.by = p.pid; }
    const push = Math.min(0.35, 0.08 + n * 0.02) * K.push * 9; a.kx += dx / d * push; a.kz += dz / d * push;
    const drops = part >= 2 && this.limb(z, part - 2, n, cuts(x), dir);
    if (!dies) {
      if (lies) a.lie = Math.max(a.lie, 0.5);
      else if (falls || (drops && !low)) this.knock(z, dir, part, n);
      else if (stumbles) { a.reel = RAID.reel; a.rise = 0; a.calm = K.calm; }
      else if (!big && a.rise <= 0) a.halt = Math.max(a.halt, RAID.halt);
      if (falls || stumbles || drops || !big) { a.wind = 0; a.cool = Math.max(a.cool, 0.3); }          // that breaks off its own; a Brute goes on when the hit is small
    }
    this.hurt(z, n, p, dx / d, dz / d, part);
    if (!z.dead && !p.dead) { a.seen = this.sees(z, p); this.hunt(z, p, a.prey !== p.pid); }
    this.noise(z.x, z.z, RAID.hear.hit);
  }
  force(z, n) { return r2(Math.min(5, 1.6 + 4 * n / z.max) * (KINDS[z.k].calm > 0 ? 0.65 : 1)); }
  // one arm or leg takes a hit. i: 0 right arm, 1 left arm, 2 right leg, 3 left leg. True = it goes down because of it.
  // Half gone: a leg limps. All gone: only something that cuts takes it off, everything else leaves it bad
  limb(z, i, n, cut, d) {
    const a = z.ai, was = z.limbs[i], full = KINDS[z.k].limb * z.max / KINDS[z.k].hp;
    if (was === 2) return false;
    a.pool[i] -= n;
    const l = a.pool[i] <= 0 && cut ? 2 : i >= 2 && a.pool[i] < full / 2 ? 1 : was;
    a.pool[i] = Math.max(a.pool[i], cut ? 0 : 1);
    if (l === was) return false;
    this.S.tell('LIMB', { z: z.z0, i, l, d });
    return i >= 2;
  }
  knock(z, d, part, n) {
    const a = z.ai, m = 0.3 * KINDS[z.k].push * 9;
    a.lie = RAID.down + R() * 0.4; a.rise = a.reel = a.halt = a.wind = 0; a.way = null; a.lay = d; a.calm = KINDS[z.k].calm + RAID.down + RAID.up;
    a.kx += d[0] * m; a.kz += d[1] * m;
    this.S.tell('ZACT', { z: z.z0, k: 'down', d, b: part, f: this.force(z, n) });
  }
  hurt(z, n, p, dx, dz, part = 0) {
    if (p?.stat) p.stat.dealt += Math.min(n, z.hp);
    z.hp -= n;
    if (z.hp > 0) return;
    if (p?.stat) { p.stat.kills++; if (z.k === 'runner') p.stat.fast++; else if (z.k === 'brute') p.stat.big++; }
    this.S.tell('ZDIE', { z: z.z0, x: r2(z.x), y: r2(z.z), a: r2(z.a), d: [r2(dx), r2(dz)], b: part, f: this.force(z, n) });
    this.drop(z);
    this.tellWave();
  }
  drop(z) {
    const K = KINDS[z.k], put = (m, n) => { const at = { x: z.x + (R() - 0.5) * 0.9, z: z.z + (R() - 0.5) * 0.9 }; this.nav.push(at, 0.2); this.S.tell('LOOT', { l: this.lid++, m, n, x: r2(at.x), y: r2(at.z) }); };
    put('coin', K.coins);
    if (R() < K.some) for (let i = 1 + Math.floor(R() * K.most); i > 0; i--) put(K.mats[Math.floor(R() * K.mats.length)], 1);
    const rare = rareDrop(z.j, R);
    if (rare?.startsWith('mat:')) put(rare.slice(4), 2);
    else if (rare) this.S.addObject(ITEM[rare].idx, z.x, 0.9, z.z, [(R() - 0.5) * 1.5, 1.5, (R() - 0.5) * 1.5]);
  }
  // does a thrown thing (r m thick) at this place meet the zombie? -> the part, or null
  meets(z, x, y, zz, r) {
    const K = KINDS[z.k], rig = RIG[z.k], fx = -Math.sin(z.a), fz = -Math.cos(z.a), dx = x - z.x, dz = zz - z.z;
    if (z.m === MODE.down) { const [lx, lz] = z.ai.lay, k = Math.max(0, Math.min(1.3, dx * lx + dz * lz)); return y < 0.55 && Math.hypot(dx - lx * k, dz - lz * k) < K.wide + r + 0.1 ? 0 : null; }
    if (crawls(z)) { const k = Math.max(-0.8, Math.min(0.7, dx * fx + dz * fz)); return y < 0.75 && Math.hypot(dx - fx * k, dz - fz * k) < K.wide + r ? (k > 0.55 ? 1 : 0) : null; }
    const neck = neckOf(z.k), hip = rig.ankle + rig.shin + rig.thigh;
    if (y > neck + rig.head + 0.12 || Math.hypot(dx, dz) >= K.wide - 0.03 + r) return null;
    if (y > neck) return 1;
    const side = dz * fx - dx * fz;                           // to its right
    if (y < hip * 0.95) return side > 0 ? 4 : 5;
    return Math.abs(side) > rig.tw + 0.04 ? (side > 0 ? 2 : 3) : 0;
  }
  // thrown things on their way: do they meet a zombie? Each one hits only once and stops there (6.3)
  flying(dt) {
    for (const o of [...this.S.objects.values()]) {
      const was = o.was; o.was = { x: o.x, y: o.y, z: o.z };
      if (!was || !o.by || o.spent || !o.moving) continue;
      const dx = o.x - was.x, dy = o.y - was.y, dz = o.z - was.z, len2 = dx * dx + dz * dz, v = o.spd ?? Math.hypot(dx, dy, dz) / Math.max(dt, 1e-3), p = this.S.players.get(o.by);
      if (v < 3 || !p) continue;
      const wide = Math.min(0.22, ITEMS[o.i].len / 2);
      let hit = null, first = 2, part = 0;
      for (const z of this.alive) {
        const k = len2 > 1e-9 ? Math.max(0, Math.min(1, ((z.x - was.x) * dx + (z.z - was.z) * dz) / len2)) : 0, y = was.y + dy * k;
        const at = k < first && y > 0.05 ? this.meets(z, was.x + dx * k, y, was.z + dz * k, wide) : null;
        if (at !== null) { hit = z; first = k; part = at; }
      }
      if (!hit) continue;
      o.spent = true;
      const dir = [-dx, 0.3, -dz].map(c => c / (Math.hypot(dx, dz) || 1));
      this.strike(hit, throwDamage(o, v, part === 1), p, part, o, true);
      this.S.itemHit(o.o, v, dir);                            // glass breaks on them, packaging tears
      this.S.call('objStop', o);
      if (this.wear(o, p)) this.S.dropObject(o);
    }
  }
  // one more hit on a thing made for hitting; true = that was its last one. Half of what it is made of is saved (6.4)
  wear(x, p) {
    if (!this.S.wearOut(x)) return false;
    p.stat.broken++;
    return true;
  }
  landed(o, glass) { this.noise(o.x, o.z, glass ? RAID.hear.glass : RAID.hear.land); }
  // everything for the screen at the end
  summary() {
    const list = [...this.S.players.values()].filter(p => p.stat);
    return { waves: this.cleared, raid: this.cleared * RAID.wavePay, kills: list.reduce((a, p) => a + p.stat.kills, 0), coins: list.reduce((a, p) => a + p.stat.coins, 0),
      pl: list.map(p => [p.name, p.stat.kills, p.stat.dealt, p.stat.taken, p.stat.used, p.stat.broken, p.stat.coins, p.stat.deaths, p.stat.fast, p.stat.big]) };
  }
}
export const jobOf = z => JOBS[z.j] || JOBS[0];
const r2 = v => Math.round(v * 100) / 100;
