// reactor.js — the Chaos Reactor map: the plant's simulation (host), its stations and what you can
// do at them, the HUD panel, local hazards (radiation, steam, the pool) and the meltdown.
// The buildings and models are made in reactor-world.js. See design.md §5–6.
//
// The host runs the simulation and sends the state (pack) 5 times a second. Players send
// {k:'rx', a:action} requests; holding E (cranking a pump, fixing a pipe) sends one every 0.2 s.
'use strict';

const RX = {
  // the fenced yard. The farm's terrain is flat inside it, and the pond stays outside the south-east corner.
  X0: -36, X1: 32, Z0: -41, Z1: 25,
  GATE: [-16, -8], // gap in the west fence where the road comes in
  RACK_MAX: 6,     // fresh rods on the rack (bought at the shop computer)
  LEVELS: ['NORMAL', 'YELLOW ALARM', 'ORANGE ALARM', 'RED ALARM'],
  // economy (design.md §7)
  POWER_PRICE: 3,    // $ per MWh, paid every morning
  ROD_COST: 400,     // a fresh fuel rod
  ROD_CREDIT: 600,   // an emergency rod on credit (added to the debt) when the plant has no fuel and no money
  WASTE_BONUS: 150,  // a spent rod down the waste hatch
  PIECE_COST: 40,    // builders' price per broken building piece
  insPremium: day => 250 + 50 * day,
  s: null,         // the shared plant state (see fresh)
  m: {},           // meshes, materials and lights that update() moves
  vh: 35, vp: 20,  // heat and pressure as shown (smoothed)
  holdT: 0.2, sendT: 0, beepT: 0, sirenT: 0, nukeT: 0, screenT: 0, scramArm: 0, rad: 0, items: {},

  // ---------------- state ----------------
  // h heat, p pressure, mw power, r control rods in (0–4), f fuel per slot (-1 empty, 0 spent, >0 left),
  // c pump charge (0–1), j pump jammed, v steam valve open, fu fuse tripped, tb turbine broken,
  // pi pipes (0 ok, 1 leak, 2 burst), sc SCRAM seconds left, m meltdown countdown (-1 = none),
  // t1 seconds at 100 heat, pt seconds at 100 pressure, st rods on the rack, cr carried rods (player -> fuel),
  // it rods on the ground, fx repair progress, mwh energy made today, pay its value, d rods disposed,
  // o went nuclear, ct today's grid contract (see newContract), ol seconds the fuse box stays locked
  // (Power Outage), rj control rods jammed (Rod Jam). A pump jam j[i] is 1 (jammed) or 2 (frozen).
  fresh() {
    return { h: 35, p: 20, mw: 0, r: 2, f: [100, 80, 60, 40], c: [0.6, 0.6], j: [0, 0], v: 0, fu: 0, tb: 0, pi: [0, 0, 0, 0],
      sc: 0, m: -1, t1: 0, pt: 0, st: this.RACK_MAX, cr: {}, it: [], fx: {}, mwh: 0, pay: 0, d: 0, o: 0, iid: 1, ct: null, ol: 0, rj: 0 };
  },
  // what events change for one host frame (they set it in EV.update, hostUpdate uses it and resets it):
  // cool = pump flow ×, heat = extra heat per second, burn = fuel burn ×, mw = power ×
  freshMod() { return { cool: 1, heat: 0, burn: 1, mw: 1 }; },
  mod: { cool: 1, heat: 0, burn: 1, mw: 1 },
  // how much of the cooling tower still stands (a cracked tower cools worse)
  towerK() { const b = this.tower; return b ? b.pieces.filter(p => !p.broken).length / b.pieces.length : 1; },
  pct(k, need) { const s = this.s; need *= this.workK(k); return s && s.fx[k] ? ` (${Math.min(99, Math.round(s.fx[k] / need * 100))}%)` : ''; },
  // true when there is no fresh fuel anywhere (slots, rack, hands, ground): then a rod can be bought on credit
  noFuel() {
    const s = this.s; if (!s) return false;
    return s.st <= 0 && !s.f.some(v => v > 0) && !Object.values(s.cr).some(v => v > 0) && !s.it.some(t => t.f > 0);
  },
  reset() { this.s = this.fresh(); this.clearLocal(); },
  clearLocal() { if (this.m.torch) this.m.torch.visible = false; this.boomed = false; this.nukeT = 0; this.scramArm = 0; this.vh = this.s ? this.s.h : 35; this.vp = this.s ? this.s.p : 20; },
  // what goes into the save: carried rods are left by the hall door, nothing half-finished is kept
  saveState() {
    const s = this.s; if (!s) return null;
    const o = JSON.parse(JSON.stringify(s));
    for (const id in s.cr) o.it.push({ id: o.iid++, f: s.cr[id], x: -9.6 - o.it.length * 0.4, z: -12 });
    for (const k of ['cr', 'fx', 'm', 't1', 'pt', 'o', 'ol']) delete o[k];
    return o;
  },
  load(rx) { this.s = Object.assign(this.fresh(), rx || {}, { cr: {}, fx: {}, m: -1, t1: 0, pt: 0, o: 0, ol: 0 }); this.clearLocal(); },
  pack() {
    const s = this.s, fx = {};
    for (const k in s.fx) fx[k] = +s.fx[k].toFixed(2);
    return { h: +s.h.toFixed(1), p: +s.p.toFixed(1), mw: Math.round(s.mw), r: s.r, f: s.f.map(v => v > 0 ? Math.ceil(v) : v), c: s.c.map(v => +v.toFixed(2)), j: s.j, v: s.v, fu: s.fu, tb: s.tb, pi: s.pi,
      sc: Math.ceil(s.sc), m: s.m < 0 ? -1 : +s.m.toFixed(1), t1: +s.t1.toFixed(1), pt: +s.pt.toFixed(1), st: s.st, cr: s.cr, it: s.it, fx, mwh: Math.round(s.mwh), pay: Math.round(s.pay), d: s.d, o: s.o, iid: s.iid,
      ct: s.ct ? { a: s.ct.a, b: s.ct.b, mw: s.ct.mw, pay: s.ct.pay, st: s.ct.st, bad: +s.ct.bad.toFixed(1) } : null, ol: Math.ceil(s.ol), rj: s.rj };
  },
  unpack(d) { if (!this.s) this.s = this.fresh(); Object.assign(this.s, d); },
  level(h) { return h < 70 ? 0 : h < 85 ? 1 : h < 95 ? 2 : 3; },
  mine() { if (TUT.on) return TUT.carry; return this.s && this.s.cr ? this.s.cr[G.myId] : undefined; }, // (the training room's rod is only local)
  canSleep() { return !this.s || (this.level(this.s.h) < 2 && this.s.m < 0 && !this.s.o); },
  canSave() { return !this.s || (!this.s.o && this.s.m < 0); },
  pipeMid(i) { const [x1, y, z1, x2, z2] = this.PIPES[i]; return new V3((x1 + x2) / 2, y, (z1 + z2) / 2); },
  calm() { return S.d.host.calmDay1 && G.day() === 1 && !G.endless; },
  // ---- reactor upgrades (RX_UPGRADES in core.js) ----
  motor(i) { return G.has(i === 0 ? 'plant2' : 'plant3'); },               // a motor keeps this pump charged
  sellK() { const s = this.s; return !s.tb ? 1 : G.has('turbine2') ? 0.5 : 0; }, // share of the power sold (the spare turbine runs while the main one is broken)
  // how much work a hold-E job needs with the tools bought (fires: Big Extinguisher; repairs: Wrench Pro)
  workK(key) {
    if (key[0] === 'f') return G.has('bigext') ? 0.5 : 1;
    return /^(p\d|t|rj|j\d|rl|os)$/.test(key) && G.has('wrench') ? 0.6 : 1;
  },

  // ---------------- host simulation ----------------
  hostUpdate(dt) {
    const s = this.s; if (!s || s.o || G.tut || G.final) return; // the plant waits in the training room and during the ending
    const md = this.mod; // what the events did this frame (EV.update resets it first)
    const bursts = s.pi.filter(v => v === 2).length, leaks = s.pi.filter(v => v === 1).length;
    s.ol = Math.max(0, s.ol - dt);
    // jammed control rods slip out one notch every 7 s (SCRAM still drops them)
    if (s.rj && s.sc <= 0) { this.rjT = (this.rjT || 0) + dt; if (this.rjT > 7) { this.rjT = 0; if (s.r > 0) s.r--; } }
    // pumps: cranking charges them, a full charge runs for about half a minute.
    // Plant upgrades: motors keep pump 1 (II) and pump 2 (III) charged; III's backup generator runs them at half while the fuse is tripped
    let flow = 0;
    for (let i = 0; i < 2; i++) {
      const pw = s.fu ? (G.has('plant3') ? 0.5 : 0) : 1;
      s.c[i] = Math.max(0, s.c[i] - dt * 0.03);
      if (pw && !s.j[i] && this.motor(i)) s.c[i] = Math.min(1, s.c[i] + dt * 0.07 * pw);
      if (!s.j[i] && pw) flow += U.clamp(s.c[i] / 0.15, 0, 1) * pw;
    }
    flow *= Math.max(0.3, 1 - 0.25 * bursts - 0.08 * leaks); // broken pipes lose coolant
    flow *= md.cool * (0.55 + 0.45 * this.towerK()); // heatwave / mud, and a cracked cooling tower
    // heat: fuel and rods out heat it up, the pumps and the valve cool it, and above 80 it runs away
    const n = s.f.filter(v => v > 0).length, spent = s.f.filter(v => v === 0).length, rin = s.r / 4;
    const react = s.sc > 0 ? 0 : n / 4 * (1 - 0.85 * rin);
    let dh = react * 4.2 + spent * 0.25 - flow * 1.7 - 0.5 - (s.v ? 0.3 : 0) + Math.max(0, s.h - 80) * 0.06 + md.heat + (s.rj ? 0.25 : 0);
    if (s.sc > 0) { s.sc = Math.max(0, s.sc - dt); s.r = 4; if (s.h > 30) dh = Math.min(dh, -5); }
    s.h = U.clamp(s.h + dh * dt, 15, 100);
    // pressure: builds with heat (faster with a broken turbine), the valve and broken pipes let it out
    s.p = U.clamp(s.p + (0.012 * s.h - 0.15 + (s.tb ? 0.5 : 0) - (s.v ? 4 : 0) - bursts - leaks * 0.25) * dt, 0, 100);
    // fuel burns down
    for (let i = 0; i < 4; i++) if (s.f[i] > 0) {
      s.f[i] = Math.max(0, s.f[i] - dt * (0.05 + 0.15 * react) * md.burn);
      if (s.f[i] === 0) Game.log(`🔋 Fuel slot ${i + 1} is spent. Pull the rod out and bring a fresh one from the fuel store`);
    }
    // power: best between 55 and 75 heat; the open valve wastes some steam
    const h = s.h, eff = h < 55 ? Math.pow(h / 55, 1.5) : h <= 75 ? 1 : Math.max(0.5, 1 - (h - 75) / 40);
    s.mw = 150 * react * eff * (s.v ? 0.75 : 1) * md.mw * (G.has('turbine2') ? 1.2 : 1);
    // what the grid buys (at today's price: crash / boom events change G.priceMult)
    const sold = s.mw * this.sellK();
    if (sold > 0) { const e = sold * dt / (DAY / 24); s.mwh += e; s.pay += e * this.POWER_PRICE * G.priceMult; }
    this.contractUpdate(dt);
    // things break on their own (not on a calm first day), much more often in an orange alarm
    if (!this.calm()) {
      const hot = this.level(s.h) >= 2;
      if (Math.random() < dt * (hot ? 1 / 40 : 1 / 700)) this.fault('leak');
      if (Math.random() < dt * (hot ? 1 / 60 : s.h > 70 ? 1 / 500 : 0)) this.fault('fuse');
      if (Math.random() < dt * (hot ? 1 / 80 : 1 / 900)) this.fault('turbine');
      if (Math.random() < dt / 1000) this.fault('jam');
    }
    // pressure at 100 for 10 s: a pipe bursts
    if (s.p >= 99.5) { s.pt += dt; if (s.pt >= 10) { s.pt = 0; s.p -= 35; this.fault('burst'); } } else s.pt = Math.max(0, s.pt - dt);
    // heat at 100 for 20 s starts a 30 s meltdown countdown; under 90 stops it
    if (s.h >= 99.5) s.t1 += dt; else s.t1 = Math.max(0, s.t1 - dt * 2);
    if (s.m < 0) {
      if (s.t1 >= 20) { s.m = 30; Game.log('☢️ <b>MELTDOWN IN 30 SECONDS!</b> Get the heat under 90: SCRAM, crank the pumps, rods in!'); }
    } else if (s.h < 90) { s.m = -1; s.t1 = 0; Game.log('😮‍💨 The meltdown was stopped. That was close.'); }
    else {
      s.m -= dt;
      if (s.m <= 0) { s.m = 0; s.o = 1; Game.broadcast({ k: 'rx', s: this.pack() }); Game.broadcastLocal({ k: 'rxboom' }); return; }
    }
    // repairs that nobody keeps working on slowly undo
    for (const k in s.fx) { s.fx[k] -= dt * 0.15; if (s.fx[k] <= 0) delete s.fx[k]; }
    this.sendT += dt;
    if (this.sendT >= 0.2) { this.sendT = 0; Game.broadcast({ k: 'rx', s: this.pack() }); }
  },
  // ---- grid contracts: keep the power above a level for a 2-hour window, for a bonus ----
  newContract(day) {
    if (Math.random() > 0.7) return null;
    const t = U.pick([0, 0, 1, 1, 2]), a = 8 + Math.floor(Math.random() * 9);
    return { a, b: a + 2, mw: [40, 60, 80][t], pay: [600, 1000, 1600][t] + Math.min(1000, 40 * day), bad: 0, st: 0 }; // st: 0 waiting, 1 running, 2 done, 3 failed
  },
  contractWindow() { return 2 * DAY / 24; },
  contractUpdate(dt) {
    const s = this.s, c = s.ct; if (!c || c.st >= 2) return;
    const h = G.hour();
    if (c.st === 0) {
      if (h >= c.b) { c.st = 3; return; } // slept through it
      if (h >= c.a) { c.st = 1; Game.log(`📈 <b>Grid contract started:</b> keep the power at ${c.mw} MW or more until ${c.b}:00 (+${U.money(c.pay)})`); }
      return;
    }
    if (s.mw * this.sellK() < c.mw) c.bad += dt;
    if (c.bad > this.contractWindow() * 0.15) { c.st = 3; Game.log(`📉 Grid contract failed: the power was under ${c.mw} MW for too long`); }
    else if (h >= c.b) { c.st = 2; G.money += c.pay; G.stats.earned += c.pay; Game.log(`📈 Grid contract done! The grid paid <b>${U.money(c.pay)}</b>`); Game.sendState(); }
  },
  // host: a building piece broke (also in the collapse chain): scrap to pick up, and the insurance counts it
  pieceBroken(b, p) {
    const s = this.s; if (!s || s.o || !G.started) return;
    G.destroyedToday += this.PIECE_COST;
    if (Math.random() < 0.4 && Game.countPickups('metal') < 30) {
      const x = U.clamp(p.center.x + U.rand(-1.5, 1.5), this.X0 + 1, this.X1 - 1), z = U.clamp(p.center.z + U.rand(-1.5, 1.5), this.Z0 + 1, this.Z1 - 1);
      Game.spawnPickup('metal', x, z);
    }
  },
  // host: something breaks. `at` picks the pipe / pump (default: a random one that still works).
  // force: a fuse trip that Plant Upgrade III's backup generator can't stop (the intern, rats, the grid going down)
  fault(kind, at, force) {
    const s = this.s; if (!s || s.o) return;
    if (kind === 'burst' && G.has('pipes2') && Math.random() < 0.5) kind = 'leak'; // reinforced pipes
    if (kind === 'fuse' && !force && !s.fu && G.has('plant3') && Math.random() < 0.5) return;
    if (kind === 'leak' || kind === 'burst') {
      let ok = [0, 1, 2, 3].filter(i => kind === 'burst' ? s.pi[i] < 2 : s.pi[i] === 0);
      if (at !== undefined) ok = ok.filter(i => i === at);
      if (!ok.length) return;
      const i = U.pick(ok); s.pi[i] = kind === 'burst' ? 2 : 1; delete s.fx['p' + i];
      Game.log(kind === 'burst' ? `💥 <b>Pipe ${i + 1} BURST</b> from the pressure! Hold E under it to fix it` : `💨 Pipe ${i + 1} is leaking steam. Hold E under it to fix it`);
      Game.broadcastLocal({ k: 'rxfx', a: kind, i });
    } else if (kind === 'fuse') {
      if (s.fu) return; s.fu = 1;
      Game.log(G.has('plant3') ? '⚡ The fuse box tripped! The backup generator runs the pumps at half. Reset it in the turbine hall' : '⚡ The fuse box tripped! The coolant pumps are dead. Reset it in the turbine hall');
      Game.broadcastLocal({ k: 'rxfx', a: 'fuse' });
    } else if (kind === 'turbine') {
      if (s.tb) return; s.tb = 1; delete s.fx.t;
      Game.log('⚙️ The turbine is shaking itself apart! No power is sold until someone fixes it (hold E)');
    } else if (kind === 'jam') {
      const ok = [0, 1].filter(i => !s.j[i] && (at === undefined || i === at)); if (!ok.length) return;
      const i = U.pick(ok); s.j[i] = 1; delete s.fx['j' + i];
      Game.log(`🔧 Coolant pump ${i + 1} jammed. Hold E on it to free it`);
      Game.broadcastLocal({ k: 'rxfx', a: 'clunk', x: this.PUMPS[i][0], z: this.PUMPS[i][1] });
    } else if (kind === 'freeze') {
      s.j = [2, 2]; delete s.fx.j0; delete s.fx.j1;
      Game.log('🧊 <b>Both coolant pumps froze solid!</b> Hold E on each one to thaw it with the blowtorch');
      Game.broadcastLocal({ k: 'rxfx', a: 'freeze' });
    } else if (kind === 'rodjam') {
      if (s.rj) return; s.rj = 1; this.rjT = 0; delete s.fx.rj;
      Game.log('🔩 <b>The control rods are jammed!</b> They slip out on their own. Hold E on the rods console to bang them loose');
      Game.broadcastLocal({ k: 'rxfx', a: 'clunk', x: this.LEVER.x, z: this.LEVER.z });
    }
  },
  // host: a blast, lightning bolt or tornado at (x, z) breaks the plant parts within r of it
  // (hard 0: pipes only leak; 1 or more: they burst and the turbine breaks too)
  hitAt(x, z, r, hard) {
    const s = this.s; if (!s || s.o) return;
    this.PIPES.forEach(([x1, , z1, x2, z2], i) => {
      const dx = x2 - x1, dz = z2 - z1, t = U.clamp(((x - x1) * dx + (z - z1) * dz) / (dx * dx + dz * dz), 0, 1);
      if (Math.hypot(x - (x1 + dx * t), z - (z1 + dz * t)) < r) this.fault(hard >= 1 ? 'burst' : 'leak', i);
    });
    const d = q => Math.hypot(q.x - x, q.z - z);
    if (hard >= 1 && d(this.TURB) < r + 2.5) this.fault('turbine');
    if (d(this.FUSE) < r + 1) this.fault('fuse');
    this.PUMPS.forEach(([px, pz], i) => { if (Math.hypot(px - x, pz - z) < r + 1) this.fault('jam', i); });
  },
  // host: the runaway turbine explodes (Turbine Overspin)
  turbineBoom() {
    const s = this.s, T = this.TURB, b = this.turb;
    s.tb = 1; delete s.fx.t;
    Game.broadcastLocal({ k: 'rxfx', a: 'turbboom' });
    if (b) b.pieces.forEach((p, pi) => { if (!p.broken && Math.hypot(p.center.x - T.x, p.center.z - T.z) < 9) Game.breakPiece(b.id, pi, T.x, 1.5, T.z, 18); });
    Game.log('💥 <b>THE TURBINE EXPLODED!</b> No power is sold until someone fixes it (hold E). The hall needs repairs too.');
  },

  // ---- walkers (intern, cable rats): the stations they go to and the doors they use ----
  // route from one SPOTS station (or null = outside the gate) to another, through the doors
  route(from, to) {
    const SP = this.SPOTS, D = this.DOORS, A = from ? SP[from].b : 'gate', B = to ? SP[to].b : 'gate', out = [];
    if (from) out.push(...SP[from].path.slice(0, -1).reverse());
    if (A === B && A !== 'gate') out.push(D[A][1]);
    else {
      if (A !== 'gate') out.push(D[A][1], D[A][0]);
      const hop = this.HOPS[A + '>' + B] || (this.HOPS[B + '>' + A] || []).slice().reverse();
      out.push(...hop);
      if (B !== 'gate') out.push(D[B][0], D[B][1]);
      else out.push([this.X0 + 2, -12], [this.X0 - 30, -12]);
    }
    if (to) out.push(...SP[to].path);
    return out;
  },
  // host: a rat runs in from the fence to a cable, chews it for 4 s, then runs back out (animals.js)
  sendRat() {
    const t = U.pick(this.CABLES), sp = this.SPOTS[t.spot], b = sp.b;
    // (the start points and the turbine rats' corner keep them off the crates and lamp posts)
    const start = b === 'turb' ? [U.rand(3, 8), this.Z1 + 1] : b === 'ctrl' ? [this.X0 - 1, U.rand(-18, -16.5)] : [this.X0 - 1, U.rand(-16, -13)];
    const g = AN.spawnGnome(start[0], start[1], 'rat');
    g.job = 'in'; g.chewT = 4; g.cable = t.id;
    g.path = (b === 'turb' ? [[9.5, -2.5], [11.8, -6]] : []).concat([this.DOORS[b][0], this.DOORS[b][1]], sp.path);
    g.back = g.path.slice(0, -1).reverse().concat([start]);
    // Rat Traps: most rats get caught by the trap at the door before they get in
    if (G.has('rattraps') && Math.random() < 0.65) { g.trap = true; g.path = g.path.slice(0, g.path.indexOf(this.DOORS[b][0]) + 1); }
  },
  trapped: 0,
  // host: a rat walked into a trap (animals.js removes it)
  ratTrapped(g) { this.trapped++; Game.broadcastLocal({ k: 'rxfx', a: 'spark', x: g.x, z: g.z, c: 0xfff0c0 }); },
  // host: a rat finished chewing a cable
  ratChewed(g) {
    const t = this.CABLES.find(c => c.id === g.cable); if (!t || !this.s || this.s.o) return;
    const q = this.SPOTS[t.spot].path.slice(-1)[0];
    Game.broadcastLocal({ k: 'rxfx', a: 'spark', x: q[0], z: q[1] });
    Game.log(`🐀 A rat chewed through ${t.name}!`);
    if (t.id === 'lever') { if (this.s.sc <= 0 && this.s.r > 0) this.s.r--; }
    else if (t.id === 'desk') { if (!EV.has('gaugeglitch')) EV.start('gaugeglitch'); }
    else if (t.id === 'pump0' || t.id === 'pump1') this.fault('jam', +t.id[4]);
    else this.fault(t.id === 'turb' ? 'turbine' : 'fuse', undefined, true);
  },
  // host: the intern reached a station and "helps"
  internAct(st) {
    const s = this.s; if (!s || s.o) return;
    if (st === 'lever') {
      if (s.sc > 0 || s.rj) return Game.log('🧑‍🎓 The intern tried the control rods. They didn\'t move. He looks relieved.');
      const out = Math.random() < 0.7; s.r = U.clamp(s.r + (out ? -2 : 1), 0, 4);
      Game.log(out ? `🧑‍🎓 The intern pulled the control rods OUT. "Is this the turbo?" (${s.r}/4 in)` : `🧑‍🎓 The intern pushed a control rod in. Accidentally helpful. (${s.r}/4 in)`);
    } else if (st === 'valve') { s.v = s.v ? 0 : 1; Game.broadcastLocal({ k: 'rxfx', a: 'valve' }); Game.log(`🧑‍🎓 The intern ${s.v ? 'opened' : 'closed'} the steam valve. "It was making a noise."`); }
    else if (st === 'pump0' || st === 'pump1') { const i = +st[4]; s.c[i] = 0; Game.log(`🧑‍🎓 The intern switched coolant pump ${i + 1} off. "It was so loud!"`); }
    else if (st === 'fuse') { Game.log('🧑‍🎓 The intern flipped the biggest switch in the fuse box.'); this.fault('fuse', undefined, true); }
    else if (st === 'scram') {
      if (s.sc > 0 || Math.random() > 0.3) return Game.log('🧑‍🎓 The intern stared at the SCRAM button for a long time. He didn\'t press it. This time.');
      s.sc = 60; s.r = 4; G.money -= 500;
      Game.log(`🧑‍🎓 The intern pressed <b>SCRAM</b>! The reactor is shut down for 60 s (−${U.money(500)})`);
      Game.broadcastLocal({ k: 'rxfx', a: 'scram' }); Game.sendState();
    }
  },
  // host: the safety inspector leaves and grades the plant (Inspector Visit)
  inspect() {
    const s = this.s; if (!s || s.o) return;
    const bad = [];
    if (this.level(s.h) > 0) bad.push('the heat is not in the green');
    const p = s.pi.filter(Boolean).length; if (p) bad.push(`${p} broken pipe${p > 1 ? 's' : ''}`);
    if (s.j.some(Boolean)) bad.push('a stuck coolant pump');
    if (s.fu) bad.push('a tripped fuse box');
    if (s.tb) bad.push('a broken turbine');
    if (s.rj) bad.push('jammed control rods');
    if (s.f.some(v => v === 0)) bad.push('a spent rod left in the reactor');
    if (s.it.some(t => t.f === 0)) bad.push('spent fuel lying around');
    const n = W.brokenCount(); if (n) bad.push(`${n} broken building piece${n > 1 ? 's' : ''}`);
    if (!bad.length) {
      const bonus = Math.min(4000, 1500 + 100 * G.day()); G.money += bonus; G.stats.earned += bonus;
      Game.log(`🕵️ The safety inspector is impressed: a spotless plant! Safety bonus <b>+${U.money(bonus)}</b>`); AU.play('coin');
    } else {
      const fine = Math.min(3000, 250 * bad.length); G.money -= fine;
      Game.log(`🕵️ The safety inspector found ${bad.length} problem${bad.length > 1 ? 's' : ''} (${bad.join(', ')}) and fined you <b>${U.money(fine)}</b>`);
    }
    Game.sendState();
  },
  // a player's request (from = player id)
  hostAct(from, m) {
    const s = this.s; if (!s || s.o || G.map !== 'reactor') return;
    const who = Game.pname(from), i = m.i | 0, car = s.cr[from];
    const tell = msg => { if (from === G.myId) { UI.toast(msg); AU.play('deny'); } else NET.sendTo(from, { k: 'toast', text: msg }); };
    switch (m.a) {
      case 'rods':
        if (s.sc > 0) return tell('The control rods are locked down during SCRAM');
        if (s.rj) return tell('The control rods are jammed! Hold E on the console to bang them loose');
        s.r = U.clamp(s.r + (m.d > 0 ? 1 : -1), 0, 4); return;
      case 'crank':
        if (i < 0 || i > 1) return;
        if (s.j[i]) { const fr = s.j[i] === 2; return this.work('j' + i, fr ? 6 : 3, () => { s.j[i] = 0; Game.log(fr ? `🔥 ${who} thawed pump ${i + 1} with the blowtorch` : `🔧 ${who} freed pump ${i + 1}`); }); }
        s.c[i] = Math.min(1, s.c[i] + 0.045); return;
      case 'valve': s.v = s.v ? 0 : 1; Game.broadcastLocal({ k: 'rxfx', a: 'valve' }); return;
      case 'ev': { const e = EV.get(m.type); if (e && e.def.act) e.def.act(e, from, m); return; } // an event's own job (seal a leak, put out a fire...)
      case 'fuse': if (s.fu && s.ol > 0) return tell(`The grid is down: the fuse won't hold yet (${Math.ceil(s.ol)} s)`);
        if (s.fu) { s.fu = 0; Game.log(`⚡ ${who} reset the fuse box. The pumps have power again`); Game.broadcastLocal({ k: 'rxfx', a: 'click', x: this.FUSE.x, z: this.FUSE.z }); } return;
      case 'fix':
        // Duct Tape Crate: a second of work tapes a burst pipe down to a leak
        if (m.what === 'pipe' && i >= 0 && i < 4 && s.pi[i] === 2 && G.has('tape')) return this.work('tp' + i, 1, () => { s.pi[i] = 1; delete s.fx['p' + i]; Game.log(`🩹 ${who} taped burst pipe ${i + 1} down to a leak`); });
        if (m.what === 'pipe' && i >= 0 && i < 4 && s.pi[i]) return this.work('p' + i, s.pi[i] === 2 ? 4 : 2, () => { s.pi[i] = 0; Game.log(`🔧 ${who} fixed pipe ${i + 1}`); });
        if (m.what === 'turbine' && s.tb) return this.work('t', 4, () => { s.tb = 0; Game.log(`⚙️ ${who} fixed the turbine`); });
        if (m.what === 'rods' && s.rj) return this.work('rj', 5, () => { s.rj = 0; Game.log(`🔩 ${who} banged the control rods loose. They move again`); Game.broadcastLocal({ k: 'rxfx', a: 'clunk', x: this.LEVER.x, z: this.LEVER.z }); });
        return;
      case 'scram':
        if (s.sc > 0) return;
        s.sc = 60; s.r = 4; G.money -= 500;
        Game.log(`🛑 ${who} hit <b>SCRAM</b>! The reactor is shut down for 60 s (−${U.money(500)})`);
        Game.broadcastLocal({ k: 'rxfx', a: 'scram' }); Game.sendState(); return;
      case 'slot':
        if (i < 0 || i > 3) return;
        if (car !== undefined) { if (s.f[i] !== -1) return tell(`Fuel slot ${i + 1} is full. Pull its rod out first`); s.f[i] = car; delete s.cr[from]; }
        else { if (s.f[i] === -1) return; s.cr[from] = Math.round(s.f[i]); s.f[i] = -1; }
        Game.broadcastLocal({ k: 'rxfx', a: 'clunk', x: this.SLOTS[i][0], z: this.SLOTS[i][1] }); return;
      case 'rack':
        if (car === undefined) { if (s.st <= 0) return tell('The rack is empty. Order rods at the shop computer (staff house)'); s.st--; s.cr[from] = 100; }
        else if (car >= 99 && s.st < this.RACK_MAX) { s.st++; delete s.cr[from]; }
        else return tell('Spent and used rods go in the waste hatch');
        Game.broadcastLocal({ k: 'rxfx', a: 'clunk', x: this.RACK.x, z: this.RACK.z }); return;
      case 'hatch':
        if (car === undefined) return;
        delete s.cr[from]; s.d++;
        if (car > 0) Game.log(`🗑️ ${who} threw a rod with ${car}% fuel left down the waste hatch`);
        else { G.money += this.WASTE_BONUS; G.stats.earned += this.WASTE_BONUS; Game.log(`☢️ ${who} got rid of a spent fuel rod (+${U.money(this.WASTE_BONUS)} disposal bonus)`); Game.sendState(); }
        Game.broadcastLocal({ k: 'rxfx', a: 'clunk', x: this.HATCH.x, z: this.HATCH.z }); return;
      case 'drop': if (car !== undefined) this.dropCarry(from, m.x, m.z); return;
      case 'take': {
        if (car !== undefined) return;
        const k = s.it.findIndex(t => t.id === m.id); if (k < 0) return;
        s.cr[from] = s.it[k].f; s.it.splice(k, 1); return;
      }
    }
  },
  // hold-E jobs: each request is 0.2 s of work
  work(key, need, done) { const s = this.s; need *= this.workK(key); s.fx[key] = (s.fx[key] || 0) + 0.2; if (s.fx[key] >= need - 1e-6) { delete s.fx[key]; done(); } },
  // host: the player lets go of their rod (dropped it, died or left)
  dropCarry(id, x, z) {
    const s = this.s; if (!s || s.cr[id] === undefined) return;
    if (x === undefined || !isFinite(x)) { const p = G.players[id]; x = p && p.x !== undefined ? p.x : -9.6; z = p && p.z !== undefined ? p.z : -12; }
    s.it.push({ id: s.iid++, f: s.cr[id], x: +(+x).toFixed(2), z: +(+z).toFixed(2) });
    delete s.cr[id];
  },
  // host: the morning report lines (and the night shift, if everyone slept)
  morningLines(day, slept) {
    const s = this.s, out = [], pay = Math.round(s.pay);
    if (s.mwh >= 1) { G.money += pay; G.stats.earned += pay; out.push(`⚡ Sold <b>${Math.round(s.mwh).toLocaleString('en-US')} MWh</b> to the grid = <b>${U.money(pay)}</b>`); AU.play('coin'); }
    else out.push('⚡ The plant sold no power yesterday.');
    s.mwh = 0; s.pay = 0;
    if (s.ct && s.ct.st < 2) out.push('📉 Yesterday\'s grid contract was missed.');
    s.ct = this.newContract(day);
    if (s.ct) out.push(`📈 <b>Grid contract:</b> keep the power at ${s.ct.mw} MW or more from ${s.ct.a}:00 to ${s.ct.b}:00 for <b>+${U.money(s.ct.pay)}</b>`);
    if (s.st <= 0) out.push('🚚 The fuel rack is empty. Order rods at the shop computer in the staff house.');
    if (slept) { s.h = Math.min(s.h, 60); s.p = Math.min(s.p, 50); s.m = -1; s.t1 = 0; out.push('🌙 The night shift kept the reactor steady while you slept'); }
    const spent = s.f.filter(v => v === 0).length;
    if (spent) out.push(`☢️ ${spent} fuel slot${spent > 1 ? 's hold' : ' holds'} a spent rod. Swap ${spent > 1 ? 'them' : 'it'}!`);
    if (day === 2 && S.d.host.calmDay1 && !G.endless) out.push('⚠️ <b>From today, things break on their own:</b> pipes, pumps, the fuse box and the turbine.');
    return out;
  },

  // ---------------- player side ----------------
  act(m) { Game.request(Object.assign({ k: 'rx' }, m)); },
  // holding E sends a request every 0.2 s (the first one right away)
  hold(m, dt) {
    this.holdT += dt; P.swing = Math.max(P.swing, 0.5);
    if (this.holdT >= 0.2) { this.holdT -= 0.2; this.act(m); }
  },
  // F: drop the rod you carry in front of you
  carryKey() {
    if (this.mine() === undefined) return;
    if (TUT.on) return TUT.drop();
    this.act({ a: 'drop', x: P.pos.x - Math.sin(P.yaw) * 0.9, z: P.pos.z - Math.cos(P.yaw) * 0.9 });
    AU.play('land', null, 0.6);
  },
  carryPrompt(key) { const f = this.mine(); return `${key('carry')} Drop the ${f > 0 ? 'fuel rod' : 'SPENT rod'}`; },

  interactables() {
    const s = this.s, list = [Game.bedSpot()];
    if (!s || s.o) return list;
    // the events' jobs come first, so they win over a station at the same spot (the runaway turbine)
    list.push(...EV.items());
    const car = this.mine(), pct = (k, need) => this.pct(k, need);
    const at = (x, y, z) => new V3(x, y, z), L = this.LEVER;
    // control rods (one "bang them loose" job while they are jammed)
    if (s.rj) list.push({ pos: at(L.x, 1.16, L.z - 0.05), r: 2.6, label: () => `<b>Hold to bang the jammed control rods loose</b>${pct('rj', 5)}`, hold: dt => this.hold({ a: 'fix', what: 'rods' }, dt) });
    else {
      list.push({ pos: at(L.x - 0.75, 1.16, L.z - 0.05), r: 2.4, label: () => s.sc > 0 ? 'The rods are locked during SCRAM' : s.r >= 4 ? 'The control rods are all the way in' : `▼ Push the control rods IN (cooler) · ${s.r}/4 in`, act: () => this.act({ a: 'rods', d: 1 }) });
      list.push({ pos: at(L.x + 0.75, 1.16, L.z - 0.05), r: 2.4, label: () => s.sc > 0 ? 'The rods are locked during SCRAM' : s.r <= 0 ? 'The control rods are all the way out' : `▲ Pull the control rods OUT (more power, hotter) · ${s.r}/4 in`, act: () => this.act({ a: 'rods', d: -1 }) });
    }
    // coolant pumps
    this.PUMPS.forEach(([x, z], i) => list.push({ pos: at(x - 0.5, 1.0, z), r: 2.6,
      label: () => s.j[i] === 2 ? `Hold to thaw frozen pump ${i + 1} with the blowtorch${pct('j' + i, 6)}` : s.j[i] ? `Hold to free jammed pump ${i + 1}${pct('j' + i, 3)}` : s.fu && !G.has('plant3') ? `Pump ${i + 1} has no power. Reset the fuse box in the turbine hall` : `Hold to crank coolant pump ${i + 1} · ${Math.round(s.c[i] * 100)}%${this.motor(i) ? ' (motor on)' : ''}${s.fu ? ' · generator' : ''}`,
      hold: s.fu && !s.j[i] && !G.has('plant3') ? null : dt => this.hold({ a: 'crank', i }, dt) }));
    // steam valve
    list.push({ pos: at(this.VALVE.x, 1.4, this.VALVE.z + 0.4), r: 2.4, label: () => `${s.v ? 'Close' : 'Open'} the steam valve · pressure ${Math.round(s.p)}${s.v ? ' (venting)' : ''}`, act: () => this.act({ a: 'valve' }) });
    // fuel slots
    this.SLOTS.forEach(([x, z], i) => {
      const f = s.f[i];
      let label, act = () => this.act({ a: 'slot', i });
      if (car !== undefined) { if (f === -1) label = `Put the ${car > 0 ? 'rod' : 'SPENT rod'} in fuel slot ${i + 1}`; else { label = `Fuel slot ${i + 1} is full`; act = null; } }
      else if (f === -1) { label = `Fuel slot ${i + 1} is empty. Bring a fresh rod from the fuel store`; act = null; }
      else label = f > 0 ? `Pull the rod out of slot ${i + 1} (${Math.ceil(f)}% fuel)` : `Pull the SPENT rod out of slot ${i + 1}`;
      list.push({ pos: at(x, 1.5, z), r: 2.4, label: () => label, act });
    });
    // fuel rack, waste hatch
    list.push({ pos: at(this.RACK.x, 1.2, this.RACK.z + 0.6), r: 3.6,
      label: () => car === undefined ? (s.st > 0 ? `Take a fresh fuel rod (${s.st} left)` : 'The rack is empty. Order rods at the shop computer (staff house)') : car >= 99 ? 'Put the rod back on the rack' : 'Used rods go in the waste hatch',
      act: car === undefined && s.st <= 0 ? null : () => this.act({ a: 'rack' }) });
    list.push({ pos: at(this.HATCH.x, 1.0, this.HATCH.z), r: 2.8,
      label: () => car === undefined ? 'Waste hatch: bring spent fuel rods here' : car > 0 ? `Throw the rod away (it still has ${car}% fuel!)` : 'Drop the spent rod down the waste hatch',
      act: car === undefined ? null : () => this.act({ a: 'hatch' }) });
    // fuse box, turbine
    list.push({ pos: at(this.FUSE.x + 0.2, 1.5, this.FUSE.z), r: 2.4, label: () => s.fu ? (s.ol > 0 ? `The grid is down: the fuse won't hold for ${Math.ceil(s.ol)} s` : 'RESET the fuse box') : 'Fuse box (all good)', act: s.fu ? () => this.act({ a: 'fuse' }) : null });
    list.push({ pos: at(this.TURB.x, 1.6, this.TURB.z + 1.6), r: 3.4, label: () => s.tb ? `Hold to fix the turbine${pct('t', 4)}` : `Turbine · ${s.mw} MW`, hold: s.tb ? dt => this.hold({ a: 'fix', what: 'turbine' }, dt) : null });
    // leaking / burst pipes
    s.pi.forEach((v, i) => { if (!v) return; const tp = v === 2 && G.has('tape'); list.push({ pos: this.pipeMid(i), r: 3.9, label: () => tp ? `Hold to tape BURST pipe ${i + 1}${pct('tp' + i, 1)}` : `Hold to fix ${v === 2 ? 'BURST' : 'leaking'} pipe ${i + 1}${pct('p' + i, v === 2 ? 4 : 2)}`, hold: dt => this.hold({ a: 'fix', what: 'pipe', i }, dt) }); });
    // SCRAM: press twice
    list.push({ pos: at(this.SCRAM.x, 1.15, this.SCRAM.z), r: 2.4,
      label: () => s.sc > 0 ? `SCRAM active · ${Math.ceil(s.sc)} s` : this.scramArm > W.timeUniform.value ? '<b>Press again to SCRAM!</b>' : `SCRAM: emergency shutdown (costs ${U.money(500)})`,
      act: s.sc > 0 ? null : () => { if (this.scramArm > W.timeUniform.value) { this.scramArm = 0; this.act({ a: 'scram' }); } else { this.scramArm = W.timeUniform.value + 3; AU.play('warn', null, 0.5); } } });
    // rods lying around
    for (const it of s.it) list.push({ pos: at(it.x, 0.4, it.z), r: 2.4, label: () => car !== undefined ? 'Your hands are full' : `Pick up the ${it.f > 0 ? `fuel rod (${it.f}%)` : 'SPENT fuel rod'}`, act: car !== undefined ? null : () => this.act({ a: 'take', id: it.id }) });
    list.push({ pos: at(this.PC.x, 1.05, this.PC.z + 0.2), r: 2.4, label: () => `Shop computer: fuel rods, upgrades, sell scrap, bank${P.packN ? ` · 🎒 ${P.packN} to sell` : ''}`, act: () => UI.openShop() });
    if (G.has('bunker')) list.push(Game.bunkerSpot(this.BUNKER.x, this.BUNKER.z));
    list.push(...END.items()); // the phone, the army's tent, the big button (ending.js)
    return list;
  },

  // ---------------- every client, every frame (only while the reactor map is shown) ----------------
  update(dt) {
    const s = this.s || (this.s = this.fresh()), m = this.m, t = W.timeUniform.value;
    if (!m.lever) return;
    const ovh = this.vh, ovp = this.vp;
    this.vh += (s.h - this.vh) * Math.min(1, dt * 3); this.vp += (s.p - this.vp) * Math.min(1, dt * 3);
    // how fast heat and pressure are moving (the Smart Gauges' trend arrows)
    if (dt > 0) { const k = Math.min(1, dt * 1.2); this.dH = (this.dH || 0) + ((this.vh - ovh) / dt - (this.dH || 0)) * k; this.dP = (this.dP || 0) + ((this.vp - ovp) / dt - (this.dP || 0)) * k; }
    const lvl = this.level(this.vh), pr = S.d.particles, gen = s.fu && G.has('plant3');
    // stations
    m.lever.rotation.x += ((0.8 - s.r * 0.4) - m.lever.rotation.x) * Math.min(1, dt * 8);
    for (let i = 0; i < 2; i++) {
      const on = !s.j[i] && (!s.fu || gen) && s.c[i] > 0;
      m.wheels[i].rotation.x += dt * (on ? (1 + s.c[i] * 5) * (gen ? 0.5 : 1) : 0);
      m.bars[i].scale.z = Math.max(0.02, s.c[i]);
      m.bars[i].material.color.setHex(s.j[i] === 2 ? 0xa8e4ff : s.j[i] || (s.fu && !gen) ? 0xff3020 : s.c[i] < 0.15 || gen ? 0xffb020 : 0x40ff60);
      // frost on a frozen pump
      if (s.j[i] === 2 && Math.random() < dt * 8 * pr) FX.emit(this.PUMPS[i][0] + 0.5 + U.rand(-0.8, 0.8), U.rand(0.4, 1.5), this.PUMPS[i][1] + U.rand(-0.6, 0.6), 0, U.rand(-0.2, 0.3), 0, 1.4, 0.25, 0xe8f6ff, { grow: 1 });
    }
    m.valve.rotation.z += ((s.v ? -Math.PI * 1.5 : 0) - m.valve.rotation.z) * Math.min(1, dt * 3);
    for (let i = 0; i < 4; i++) this.setRod(m.slots[i], s.f[i]);
    m.rack.forEach((r, i) => r.visible = i < s.st);
    const os = EV.get('overspin'), spin = os && os.def.live(os);
    m.rotor.rotation.x += dt * (s.tb ? 1.5 : spin ? 45 : s.sc > 0 ? 0.5 : 2 + s.mw / 12);
    const shk = s.tb ? 1 : spin ? 1.6 : 0;
    m.turbine.position.set(U.rand(-0.04, 0.04) * shk, U.rand(-0.03, 0.03) * shk, U.rand(-0.04, 0.04) * shk);
    // jammed rods: the lever shudders
    if (s.rj) m.lever.rotation.z = Math.sin(t * 40) * 0.04; else m.lever.rotation.z = 0;
    // a flashlight when the plant's lights are out after dark or in a power outage
    const h = G.hour(), dark = G.started && !P.dead && s.fu && (EV.has('outage') || h >= 20 || h < 6.5);
    if (dark && !m.torch) { m.torch = new THREE.SpotLight(0xfff2d8, 1.7, 28, 0.5, 0.45, 1.2); m.torch.position.set(0.2, -0.1, 0); m.torch.target.position.set(0.2, -0.3, -5); W.camera.add(m.torch); W.camera.add(m.torch.target); }
    if (m.torch) m.torch.visible = dark;
    m.fuseMat.color.setHex(s.fu ? (Math.sin(t * 10) > 0 ? 0xff2020 : 0x400000) : 0x30ff50);
    m.scramMat.color.setHex(s.sc > 0 ? (Math.sin(t * 8) > 0 ? 0xff3030 : 0x601010) : this.scramArm > t ? 0xff8080 : 0xd01818);
    // the pool and the core glow hotter with the heat
    const k = U.clamp((this.vh - 30) / 70, 0, 1);
    m.waterMat.color.setRGB(0.16 + k * 0.7, 0.66 - k * 0.36, 1 - k * 0.7);
    m.coreMat.color.setRGB(0.55 + k * 0.45, 0.9 - k * 0.45, 1 - k * 0.8);
    m.poolLight.color.copy(m.waterMat.color); m.poolLight.intensity = (1.1 + k * 1.3) * (0.92 + Math.sin(t * 3) * 0.08);
    // the lamps: off when the fuse is out, amber / red pulsing in an alarm
    const pulse = 0.5 + 0.5 * Math.sin(t * (lvl >= 3 ? 9 : 4));
    m.hallLight.intensity = s.fu ? 0.06 : 0.9; m.turbLight.intensity = s.fu ? 0.05 : 0.8; m.ctrlLight.intensity = s.fu ? 0.15 : 0.7;
    if (lvl === 0) m.hallLight.color.setHex(0xfff4e0);
    else m.hallLight.color.setHex(0xfff4e0).lerp(_rxc.setHex(lvl === 1 ? 0xffa020 : lvl === 2 ? 0xff6010 : 0xff1010), 0.4 + 0.6 * pulse);
    m.beaconMat.color.setHex(lvl === 0 ? 0x2a402a : lvl === 1 ? (pulse > 0.5 ? 0xffb020 : 0x4a3008) : lvl === 2 ? 0xff7010 : 0xff1010);
    if (lvl >= 2) for (const b of m.beacons) b.rotation.y += dt * (lvl === 3 ? 10 : 6);
    if (lvl === 3) W.tint(0xff1010, 0.16 + 0.14 * pulse);
    if (s.m >= 0) W.darken(0.15);
    // the control room screen (only redrawn when someone can see it)
    this.screenT -= dt;
    if (this.screenT <= 0) { this.screenT = 0.5; if (!G.started || Math.hypot(P.pos.x - this.CTRL.x, P.pos.z - this.CTRL.z) < 16) this.drawScreen(); }
    this.syncItems(); this.syncCarry();
    // particles: valve steam, pipe leaks, the cooling tower plume, sparks, the pool's glow
    const V = this.VENT;
    if (s.v && Math.random() < dt * 30 * pr) FX.emit(V.x + U.rand(-0.2, 0.2), V.y, V.z + U.rand(-0.2, 0.2), U.rand(-0.6, 0.6), U.rand(6, 10), U.rand(-0.6, 0.6), 2.4, 1.4, 0xf2f2f2, { grow: 3, drag: 0.7 });
    s.pi.forEach((v, i) => {
      if (!v || Math.random() > dt * (v === 2 ? 45 : 16) * pr) return;
      const q = this.pipeMid(i), [x1, , z1, x2, z2] = this.PIPES[i], nx = -(z2 - z1), nz = x2 - x1, nl = Math.hypot(nx, nz), sd = Math.random() < 0.5 ? 1 : -1, sp = v === 2 ? 9 : 4;
      FX.emit(q.x, q.y, q.z, nx / nl * sd * sp + U.rand(-1, 1), U.rand(-2, 2), nz / nl * sd * sp + U.rand(-1, 1), v === 2 ? 1.4 : 0.9, v === 2 ? 1.2 : 0.6, 0xf4f4f4, { grow: 3, drag: 1.5 });
    });
    const Tw = this.TOWER;
    if (s.mw > 1 && Math.random() < dt * 6 * pr) FX.emit(Tw.x + U.rand(-3, 3), 22, Tw.z + U.rand(-3, 3), U.rand(-0.5, 0.5), U.rand(2.5, 4.5), U.rand(-0.5, 0.5), 6, 4, 0xffffff, { grow: 2.2, drag: 0.2 });
    if (s.tb && Math.random() < dt * 8 * pr) FX.emit(this.TURB.x + U.rand(-2, 2), 3, this.TURB.z, U.rand(-0.5, 0.5), U.rand(1, 2), U.rand(-0.5, 0.5), 2, 0.8, 0x3a3434, { grow: 2 });
    if (s.fu && Math.random() < dt * 3) for (let i = 0; i < 6; i++) FX.glow(this.FUSE.x + 0.2, 1.7, this.FUSE.z, U.rand(0, 2), U.rand(0, 3), U.rand(-1.5, 1.5), 0.4, 0.12, 0xffe080, { g: 12 });
    if (lvl >= 2 && Math.random() < dt * 4) { const sp2 = U.pick([[this.CTRL.x, 1.9, this.CTRL.z - 2.7], [this.LEVER.x, 1.4, this.LEVER.z], [this.PUMPS[0][0], 1.6, this.PUMPS[0][1]]]); for (let i = 0; i < 8; i++) FX.glow(sp2[0], sp2[1], sp2[2], U.rand(-2, 2), U.rand(0, 3), U.rand(-2, 2), 0.35, 0.1, 0xffd060, { g: 12 }); }
    if (Math.random() < dt * 5 * pr) FX.glow(this.HALL.x + U.rand(-2.6, 2.6), 0.8, this.HALL.z + U.rand(-2.6, 2.6), 0, U.rand(0.3, 0.8), 0, 1.2, 0.25, 0x60d0ff, { drag: 1 });
    if (G.started && !G.final) this.local(dt, lvl);
    if (s.o && !this.boomed) this.boom();
    if (!K.down('interact')) this.holdT = 0.2;
    END.update(dt); // the army, the weather centre and the ending cutscene
  },

  // rods on the ground
  syncItems() {
    const s = this.s, seen = {};
    for (const it of s.it) {
      seen[it.id] = 1;
      let g = this.items[it.id];
      if (!g) { g = this.items[it.id] = this.rodMesh(); g.rotation.set(0, (it.id * 2.4) % 6.28, Math.PI / 2); W.scene.add(g); }
      g.position.set(it.x, 0.12, it.z); this.setRod(g, it.f);
    }
    for (const id in this.items) if (!seen[id]) { W.scene.remove(this.items[id]); delete this.items[id]; }
  },
  // the rod in your hands, and in your friends' hands
  syncCarry() {
    const s = this.s;
    if (!this.m.held) { this.m.held = this.rodMesh(); this.m.held.position.set(0.34, -0.62, -0.7); this.m.held.rotation.set(0.35, 0, 0.35); this.m.held.scale.setScalar(0.7); W.camera.add(this.m.held); }
    const mine = this.mine();
    this.setRod(this.m.held, P.dead || !G.started ? undefined : mine);
    for (const id in Game.avatars) {
      const a = Game.avatars[id];
      if (!a.userData.rod) { const r = this.rodMesh(); r.position.set(0.35, 0.7, -0.35); r.rotation.set(-0.6, 0, 0.2); a.add(r); a.userData.rod = r; }
      this.setRod(a.userData.rod, s.cr[id]);
    }
  },
  // hazards for your own player: radiation, steam, the pool; and the alarm sounds
  local(dt, lvl) {
    const s = this.s, pp = P.pos, H = this.HALL, Pl = this.POOL;
    const dc = Math.hypot(pp.x - H.x, pp.z - H.z);
    let rad = 0;
    const inSlots = s.f.filter(v => v === 0).length;
    if (inSlots && dc < 5) rad += 2.5 * inSlots;
    for (const it of s.it) if (it.f === 0 && Math.hypot(pp.x - it.x, pp.z - it.z) < 3) rad += 3;
    if (this.mine() === 0) rad += 1.5;
    const lk = EV.get('radleak'); if (lk && lk.d.vr > 0.3 && Math.hypot(pp.x - lk.d.p.x, pp.z - lk.d.p.z) < lk.d.vr) rad += 6; // in the green cloud
    if (P.dead || P.inBunker) rad = 0;
    this.rad = rad;
    if (rad > 0 && !G.has('hazmat')) P.hurt(rad * dt, 'died of radiation poisoning');
    if (!P.dead) {
      if (pp.x > Pl.x0 + 0.5 && pp.x < Pl.x1 - 0.5 && pp.z > Pl.z0 + 0.5 && pp.z < Pl.z1 - 0.5 && pp.y < 1.2) P.hurt(40 * dt, 'went for a swim in the reactor pool');
      s.pi.forEach((v, i) => {
        if (!v) return;
        const q = this.pipeMid(i), d = Math.hypot(pp.x - q.x, pp.y + 1.2 - q.y, pp.z - q.z);
        if (d < (v === 2 ? 3.6 : 2.2)) P.hurt((v === 2 ? 8 : 3) * dt, 'scalded by a burst steam pipe');
      });
    }
    if (lvl >= 2) FX.shake(lvl === 3 ? 0.08 : 0.035);
    // sounds
    this.beepT -= dt;
    if (lvl >= 1 && lvl < 3 && this.beepT <= 0) { this.beepT = lvl === 1 ? 1.6 : 0.8; AU.play('beep', null, lvl === 1 ? 0.5 : 0.8); }
    this.sirenT -= dt;
    if (lvl === 3 && this.sirenT <= 0) { this.sirenT = 3; AU.play('siren'); }
    this.nukeT -= dt;
    if (s.m >= 0 && this.nukeT <= 0) { this.nukeT = 18; AU.play('nukeSiren'); }
    if (s.m < 0 && this.nukeT > 0) this.nukeT = 0;
    if ((rad > 0 || dc < 7) && Math.random() < dt * (1.5 + rad * 5)) AU.play('geiger', null, 0.5);
    const near = (x, z, r) => U.clamp(1 - Math.hypot(pp.x - x, pp.z - z) / r, 0, 1);
    this.PUMPS.forEach(([x, z], i) => { if (!s.j[i] && (!s.fu || G.has('plant3')) && s.c[i] > 0) AU.loop('hum', near(x, z, 14) * 0.5); });
    if (s.mw > 1 || s.tb) AU.loop('turbine', near(this.TURB.x, this.TURB.z, 26) * (s.tb ? 0.6 : 0.3));
    let steam = s.v ? near(this.VALVE.x, this.VALVE.z, 30) * 0.6 : 0;
    s.pi.forEach((v, i) => { if (v) { const q = this.pipeMid(i); steam = Math.max(steam, near(q.x, q.z, 22) * (v === 2 ? 0.9 : 0.5)); } });
    if (steam > 0) AU.loop('steam', steam);
  },
  // one-shot effects sent by the host
  fx(m) {
    if (m.a === 'burst' || m.a === 'leak') {
      const q = this.pipeMid(m.i);
      if (m.a === 'burst') { AU.play('explosion', q, 0.6); FX.shake(0.4); for (let i = 0; i < 30 * S.d.particles; i++) FX.emit(q.x, q.y, q.z, U.rand(-8, 8), U.rand(-3, 6), U.rand(-8, 8), 1.6, 1.4, 0xf4f4f4, { grow: 3, drag: 1.5 }); }
      AU.play('hiss', q, 0.8);
    } else if (m.a === 'valve') AU.play('hiss', { x: this.VALVE.x, y: 1.4, z: this.VALVE.z }, 0.5);
    else if (m.a === 'fuse') { AU.play('zap', { x: this.FUSE.x, y: 1.5, z: this.FUSE.z }, 0.8); for (let i = 0; i < 20; i++) FX.glow(this.FUSE.x + 0.2, 1.7, this.FUSE.z, U.rand(0, 3), U.rand(0, 4), U.rand(-2, 2), 0.5, 0.15, 0xffe080, { g: 12 }); }
    else if (m.a === 'clunk' || m.a === 'click') AU.play('clunk', { x: m.x, y: 1, z: m.z }, 0.7);
    else if (m.a === 'scram') { AU.play('siren'); FX.flash(0.25, '#ff4040'); }
    else if (m.a === 'spark') { AU.play('zap', { x: m.x, y: 1, z: m.z }, 0.8); for (let i = 0; i < 16; i++) FX.glow(m.x, 0.8, m.z, U.rand(-2.5, 2.5), U.rand(1, 4), U.rand(-2.5, 2.5), 0.45, 0.13, m.c || 0xffe080, { g: 12 }); }
    else if (m.a === 'freeze') { for (const [x, z] of this.PUMPS) { AU.play('hiss', { x, y: 1, z }, 0.6); for (let i = 0; i < 20 * S.d.particles; i++) FX.emit(x + 0.5 + U.rand(-1, 1), U.rand(0.3, 1.6), z + U.rand(-0.8, 0.8), U.rand(-1, 1), U.rand(0, 1), U.rand(-1, 1), 1.6, 0.5, 0xe8f6ff, { grow: 2, drag: 1 }); } }
    else if (m.a === 'turbboom') {
      const T = this.TURB;
      FX.explode(T.x, 1.5, T.z, 2.2); FX.flash(0.5, '#ffd0a0'); FX.shake(1.2); AU.play('bigboom', { x: T.x, y: 2, z: T.z }, 1.2);
      for (let i = 0; i < 30; i++) FX.chunk(T.x + U.rand(-2, 2), 2, T.z + U.rand(-1, 1), U.pick([0x3d7a5a, 0x5a6066, 0xd8b020]), new V3(U.rand(-14, 14), U.rand(4, 14), U.rand(-14, 14)), 0.4);
      if (G.started && !P.dead) H.hurtNear(T.x, T.z, 2.5, 10, 60, 'shredded by an exploding turbine', 14);
    }
  },

  // ---------------- HUD ----------------
  // the heat, pressure and power the gauges show: wrong numbers during a Gauge Glitch
  shown() {
    const s = this.s;
    if (!EV.has('gaugeglitch')) return { h: this.vh, p: this.vp, mw: s.mw, glitch: false };
    const t = W.timeUniform.value, n = a => 0.5 + 0.5 * Math.sin(t * a) * Math.sin(t * a * 0.37 + 1.7);
    return { h: 15 + 85 * n(1.1), p: 100 * n(0.8), mw: Math.round(150 * n(1.9)), glitch: true };
  },
  hudHtml() {
    const s = this.s; if (!s) return '';
    const g = this.shown(), lvl = g.glitch ? this.level(g.h) : this.level(this.vh), hc = ['#5fd35f', '#f0c030', '#ff8a20', '#ff3030'][lvl];
    const bar = (v, c) => `<div class="rb"><i style="width:${U.clamp(v, 0, 100).toFixed(0)}%;background:${c}"></i></div>`;
    const fuel = s.f.map((v, i) => `<span class="fs ${v < 0 ? 'e' : v === 0 ? 's' : v < 20 ? 'l' : ''}">${i + 1}:${v < 0 ? '—' : v === 0 ? '☢' : Math.ceil(v)}</span>`).join('');
    const al = [];
    if (g.glitch) al.push('📟 GAUGES GLITCHING: the readings are wrong');
    if (s.sc > 0) al.push(`🛑 SCRAM · ${Math.ceil(s.sc)} s`);
    if (s.fu) al.push(s.ol > 0 ? `🔌 Grid down: the fuse won't hold for ${Math.ceil(s.ol)} s` : G.has('plant3') ? '⚡ Fuse tripped: pumps on the backup generator' : '⚡ Fuse tripped: pumps dead');
    if (s.tb) al.push(G.has('turbine2') ? '⚙️ Turbine broken: the spare sells half' : '⚙️ Turbine broken: no power sold');
    if (s.rj) al.push('🔩 Control rods jammed: hold E on the console');
    s.j.forEach((v, i) => { if (v) al.push(v === 2 ? `🧊 Pump ${i + 1} frozen: hold E to thaw it` : `🔧 Pump ${i + 1} jammed`); });
    const tk = this.towerK(); if (tk < 1) al.push(`🏚️ Cooling tower damaged: −${Math.round((1 - tk) * 45)}% cooling (repair: shop computer)`);
    s.pi.forEach((v, i) => { if (v) al.push(v === 2 ? `💥 Pipe ${i + 1} burst` : `💨 Pipe ${i + 1} leaking`); });
    if (s.f.some(v => v === 0)) al.push('☢️ Spent rod in a slot');
    if (!s.fu && s.c[0] < 0.15 && s.c[1] < 0.15) al.push('❄️ Both pumps stopped: crank them');
    if (s.p > 85) al.push(s.v ? '💨 Venting steam' : '🧯 Pressure high: open the valve');
    if (this.rad > 0) al.push(G.has('hazmat') ? '☢️ Radiation (hazmat on)' : '☢️ RADIATION! Get away');
    // Smart Gauges: which way heat and pressure are heading
    const tr = v => !G.has('gauges') || g.glitch ? '' : v > 1.2 ? '<i class="tr up">▲▲</i>' : v > 0.25 ? '<i class="tr up">▲</i>' : v < -1.2 ? '<i class="tr dn">▼▼</i>' : v < -0.25 ? '<i class="tr dn">▼</i>' : '<i class="tr">•</i>';
    const mwTxt = s.tb && this.sellK() > 0 ? `${Math.round(g.mw * this.sellK())} MW (spare)` : `${g.mw} MW`;
    return `<div class="rh lv${lvl}">☢ ${g.glitch ? '?? ' + this.LEVELS[lvl] + ' ??' : this.LEVELS[lvl]}</div>
      <div class="rr"><span>Heat</span>${bar(g.h, hc)}<b>${Math.round(g.h)}${tr(this.dH)}</b></div>
      <div class="rr"><span>Pressure</span>${bar(g.p, g.p > 90 ? '#ff3030' : g.p > 75 ? '#ff8a20' : '#5ab0ff')}<b>${Math.round(g.p)}${tr(this.dP)}</b></div>
      <div class="rp">⚡ ${s.tb && !this.sellK() ? `<s>${g.mw} MW</s>` : mwTxt} · ${Math.round(s.mwh).toLocaleString('en-US')} MWh ≈ ${U.money(s.pay || 0)} today</div>
      ${this.contractHtml()}
      <div class="rp">Rods in <span class="rods">${'▮'.repeat(s.r)}${'▯'.repeat(4 - s.r)}</span> · rack ${s.st}</div>
      <div class="rp">Fuel ${fuel}</div>
      ${END.hudHtml()}
      ${al.length ? `<div class="ra">${al.join('<br>')}</div>` : ''}`;
  },
  contractHtml() {
    const c = this.s.ct; if (!c) return '';
    const left = Math.max(0, this.contractWindow() * 0.15 - c.bad);
    const st = c.st === 0 ? `${c.a}:00–${c.b}:00` : c.st === 1 ? `<b class="ok">NOW</b> until ${c.b}:00 · slack ${Math.ceil(left)} s` : c.st === 2 ? '✅ done' : '❌ failed';
    return `<div class="rp rc ${c.st === 1 ? 'on' : ''}">📈 ≥${c.mw} MW · ${st} · +${U.money(c.pay)}</div>`;
  },
  // the big text in the middle of the screen
  timerText() {
    if (END.cut) return END.timerText();
    const s = this.s; if (!s || s.o) return '';
    if (s.m >= 0) return `☢ MELTDOWN IN ${Math.ceil(s.m)} s<small>Get the heat under 90!</small>`;
    const os = EV.get('overspin');
    if (os && os.def.live(os)) return `🌀 TURBINE OVERSPIN · ${Math.max(0, Math.ceil(os.def.BOOM - (G.time - os.t0 - os.warn)))} s<small>Hold E at the turbine to shut it down!</small>`;
    if (s.t1 > 2) return `🔥 HEAT AT 100%<small>meltdown countdown in ${Math.max(0, Math.ceil(20 - s.t1))} s</small>`;
    return '';
  },
  // the control room's gauge wall
  drawScreen() {
    const g = this.shown(), c = this.m.screenCv, x = c.getContext('2d'), s = this.s, lvl = this.level(g.h), col = ['#5fff7a', '#ffd040', '#ff9a30', '#ff4040'][lvl];
    x.fillStyle = '#06140c'; x.fillRect(0, 0, 512, 256);
    x.textAlign = 'left'; x.textBaseline = 'alphabetic';
    x.font = 'bold 24px monospace'; x.fillStyle = col; x.fillText(`REACTOR 1 · ${g.glitch ? 'ERR#' + Math.floor(Math.random() * 900 + 100) : this.LEVELS[lvl]}`, 14, 32);
    const gauge = (y, name, v, max, unit, cc) => {
      x.fillStyle = '#9fdcae'; x.font = '18px monospace'; x.fillText(name, 14, y + 16);
      x.fillStyle = '#163222'; x.fillRect(130, y, 280, 20); x.fillStyle = cc; x.fillRect(130, y, 280 * U.clamp(v / max, 0, 1), 20);
      x.fillStyle = '#e8fff0'; x.fillText(Math.round(v) + unit, 420, y + 16);
    };
    gauge(48, 'HEAT', g.h, 100, '', col);
    gauge(78, 'PRESSURE', g.p, 100, '', g.p > 90 ? '#ff4040' : '#5ab0ff');
    gauge(108, 'POWER', g.mw, 150, ' MW', s.tb ? '#666' : '#ffe060');
    x.font = '17px monospace'; x.fillStyle = '#9fdcae';
    x.fillText(`RODS IN ${s.r}/4   FUEL ${s.f.map(v => v < 0 ? '--' : v === 0 ? 'XX' : String(Math.ceil(v)).padStart(2, ' ')).join(' ')}`, 14, 156);
    x.fillText(`PUMP 1 ${s.j[0] ? 'JAMMED' : Math.round(s.c[0] * 100) + '%'}   PUMP 2 ${s.j[1] ? 'JAMMED' : Math.round(s.c[1] * 100) + '%'}   FUSE ${s.fu ? 'TRIPPED' : 'OK'}`, 14, 180);
    x.fillText(`VALVE ${s.v ? 'OPEN' : 'SHUT'}   TURBINE ${s.tb ? 'BROKEN' : 'OK'}   PIPES ${s.pi.map(v => v === 2 ? 'B' : v ? 'L' : 'o').join('')}`, 14, 204);
    if (s.m >= 0) { x.fillStyle = Math.floor(W.timeUniform.value * 2) % 2 ? '#ff4040' : '#ffffff'; x.font = 'bold 26px monospace'; x.fillText(`MELTDOWN IN ${Math.ceil(s.m)} S`, 14, 242); }
    else { x.fillStyle = '#6fa07a'; x.fillText(`${s.mwh.toLocaleString('en-US')} MWh today · ${s.d} rods disposed`, 14, 240); }
    this.m.screenTex.needsUpdate = true;
  },

  // ---------------- meltdown ----------------
  // every client: the plant goes nuclear. Everyone dies; the host can load the last save.
  boom() {
    if (this.boomed) return;
    this.boomed = true;
    const H = this.HALL;
    UI.hideModal();
    FX.flash(1, '#ffffff'); FX.shake(2); AU.play('bigboom', null, 2); FX.explode(H.x, 0, H.z, 8); FX.decal(H.x, H.z, 24, 200);
    const mc = W.mapContent.reactor;
    if (mc) for (const b of mc.buildings) { const bi = W.buildings.indexOf(b); b.pieces.forEach((p, pi) => { if (!p.broken) W.breakPiece(bi, pi, H.x, -2, H.z, 26); }); }
    // the mushroom cloud
    const g = new THREE.Group();
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(4, 8, 1, 12), new THREE.MeshLambertMaterial({ color: 0x8a7a6a, emissive: 0x6a2a10 })); g.add(stem);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), new THREE.MeshLambertMaterial({ color: 0x9a8a7a, emissive: 0x8a3a10 })); g.add(cap);
    const fire = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffb040, transparent: true }));
    g.add(fire); g.position.set(H.x, 0, H.z);
    FX.temp(g, 40, tt => {
      const hh = Math.min(80, tt * 14); stem.scale.set(1, hh, 1); stem.position.y = hh / 2;
      const cs = Math.min(28, 8 + tt * 4); cap.scale.set(cs, cs * 0.55, cs); cap.position.y = hh + cs * 0.15;
      fire.scale.setScalar(Math.min(28, tt * 25)); fire.material.opacity = U.clamp(1 - tt / 4, 0, 1);
      if (Math.random() < 0.6 * S.d.particles) FX.emit(H.x + U.rand(-10, 10), hh, H.z + U.rand(-10, 10), U.rand(-3, 3), U.rand(0, 4), U.rand(-3, 3), 6, 14, 0x6a5a50, { grow: 1.5 });
      if (this.boomed) W.tint(0xffa060, 0.35 * Math.max(0, 1 - tt / 12));
      return this.boomed;
    });
    if (G.started && !P.dead) P.die('vaporized when the reactor went nuclear');
    P.deadT = 1e9;
    setTimeout(() => { if (this.boomed) this.showOver(); }, 5000);
  },
  showOver() {
    const el = document.getElementById('stats'), st = G.stats, h = G.hour(), hh = Math.floor(h), mm = Math.floor((h - hh) * 6) * 10;
    el.innerHTML = `<h1>☢️ THE PLANT WENT NUCLEAR ☢️</h1><p>The reactor melted down on day ${G.day()} at ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}. The whole valley glows now.</p>
      <div class="stg"><div><b>${G.day()}</b>days running the plant</div><div><b>${this.s.d}</b>spent rods disposed</div><div><b>${st.deaths}</b>deaths</div><div><b>${st.pieces}</b>building pieces blown up</div></div>
      ${G.isHost ? `<button class="big" id="rxLoad">💾 ${Game.hasSave('reactor') ? 'Load the last save' : 'Start over'}</button>` : '<p class="note">Waiting for the host to load the last save…</p>'}
      <button id="rxMenu">Main menu</button>`;
    el.classList.remove('hidden'); UI.hideDeath();
    if (document.pointerLockElement) document.exitPointerLock();
    UI.updateClickToPlay();
    if (G.isHost) document.getElementById('rxLoad').onclick = () => Game.reloadAfterMeltdown();
    document.getElementById('rxMenu').onclick = () => { NET.shutdown(); location.reload(); };
  },
  // after a reload: the plant stands again
  afterReload() { this.clearLocal(); FX.clearGibs(); UI.hideStats(); P.respawn(); UI.hud(true); },
};
const _rxc = new THREE.Color();
