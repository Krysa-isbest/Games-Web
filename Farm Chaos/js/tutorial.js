// tutorial.js — the Chaos Reactor's training room (design.md §4). A new plant starts with the
// whole crew down here: everyone trains alone (the others are hidden), on a small pretend reactor
// that only runs on their own computer. The real plant, the clock and the events wait (G.tut).
// When you finish you tell the host ({k:'tut'}); when everyone is ready, or the host stops waiting,
// the host sends 'tutend' and everyone is put at the plant's gate (game.js tutCheck / tutEnd).
'use strict';

const TUT = {
  on: false,
  O: { x: 72, z: -72 },             // the room's middle (far from the plant, deep underground)
  FLOOR: -45,
  LIGHT: new V3(72, -41.2, -72),    // where the bunker lamp hangs during the tutorial (world.js)
  HX: 13, HZ: 8, HY: 4.6,           // half length (x), half width (z), height
  step: 0, done: false, count: null, carry: undefined, st: null, prog: {}, skipArm: 0, scramArm: 0, floorRod: null,

  // ---- the ten steps: text, where the arrow points (room coords) and when it is done ----
  STEPS: [
    { t: 'Welcome to the training room! Top left is the <b>reactor panel</b>: heat, pressure, power, rods and fuel. Walk to the <b>gauge board</b> and press E.', at: () => [-8, 1.9, -7.4], ok: s => s.board },
    { t: 'Pull the <b>control rods OUT</b> (▲) two notches. Rods out = more power, but more heat.', at: () => [-3.25, 1.7, -6.3], ok: s => s.r <= 2 },
    { t: 'The heat is climbing! <b>Hold E</b> on the coolant pump to crank it to 100%. Cranked pumps cool the reactor.', at: () => [0.6, 1.9, -6.8], ok: s => s.c >= 0.98, go: s => { s.c = 0.1; } },
    { t: 'The pressure is high! <b>Open the steam valve</b>, wait until the pressure is under 40, then <b>close it</b> again.', at: () => [5, 2.3, -7.4], ok: s => s.vented && !s.v && s.p < 40, go: s => { s.p = 88; s.vented = false; } },
    { t: 'The fuel slot holds a <b>SPENT rod</b> (☢ radioactive!). Pull it out with E.', at: () => [2, 2.2, 1], ok: () => TUT.carry === 0 },
    { t: 'Carry the spent rod to the <b>waste hatch</b> and drop it in (E). F puts a rod down on the floor.', at: () => [10, 1.8, 5], ok: s => s.waste },
    { t: 'Take a <b>fresh rod</b> from the rack and put it in the empty fuel slot.', at: () => TUT.carry === undefined ? (TUT.floorRod ? [TUT.floorRod.x, 1, TUT.floorRod.z] : [-6, 2.4, 7.3]) : [2, 2.2, 1], ok: s => s.slot > 0 },
    { t: 'A pipe is <b>leaking steam</b>! Stand under it and <b>hold E</b> to fix it.', at: () => [4, 3.9, 7.3], ok: s => !s.pipe, go: s => { s.pipe = 1; } },
    { t: '<b>Fire!</b> Hold E on it to put it out.', at: () => [-2, 2, 4.5], ok: s => !s.fire, go: s => { s.fire = 1; } },
    { t: 'Last one: <b>SCRAM</b> shuts the reactor down in an emergency. Press it <b>twice</b>. (In the real plant it costs $500.)', at: () => [10, 2, -6.5], ok: s => s.sc > 0 },
  ],

  // ---------------- start / stop ----------------
  begin() {
    this.build();
    this.on = true; this.step = 0; this.done = false; this.count = null; this.carry = undefined; this.prog = {}; this.floorRod = null;
    this.st = { h: 35, p: 20, r: 4, c: 0.6, v: 0, slot: 0, rack: 1, sc: 0, pipe: 0, fire: 0, board: false, waste: false, vented: false };
    this.root.visible = true;
    const go = this.STEPS[0].go; if (go) go(this.st);
    this.place();
  },
  stop() {
    if (!this.on) return;
    this.on = false; this.carry = undefined;
    if (this.root) this.root.visible = false;
    UI.setH('tutBox', '');
  },
  // put the player at the room's west end, facing the stations
  place() { P.pos.set(this.O.x - this.HX + 2, this.FLOOR, this.O.z); P.vel.set(0, 0, 0); P.yaw = -Math.PI / 2; P.pitch = 0; P.inBunker = false; },
  // finished (or skipped): tell the host and wait for the others
  finish(skipped) {
    if (this.done) return;
    this.done = true; this.carry = undefined;
    Game.request({ k: 'tut' });
    UI.toast(skipped ? '⏩ Training skipped' : '🎓 Training done!'); AU.play('chime');
  },
  next() {
    this.step++; this.prog = {}; AU.play('coin', null, 0.5);
    const s = this.STEPS[this.step]; if (s && s.go) s.go(this.st);
  },

  // ---------------- every frame while in the room ----------------
  update(dt) {
    const s = this.st, t = W.timeUniform.value;
    // the pretend reactor: rods out heat it, the pump and SCRAM cool it, heat builds pressure, the valve vents it
    s.c = Math.max(0, s.c - dt * 0.03);
    if (s.sc > 0) { s.sc = Math.max(0, s.sc - dt); s.r = 4; }
    const fuel = s.slot !== 0 ? 1 : 0.4;
    s.h = U.clamp(s.h + ((4 - s.r) * 1.2 * fuel - U.clamp(s.c / 0.15, 0, 1) * 2 - 0.4 - (s.sc > 0 ? 4 : 0)) * dt, 20, 92);
    s.p = U.clamp(s.p + (0.02 * s.h - 0.5 - (s.v ? 9 : 0)) * dt, 0, 100);
    if (s.v) s.vented = true;
    // the step is done?
    if (!this.done && this.step < this.STEPS.length && this.STEPS[this.step].ok(s)) this.next();
    // models
    const m = this.m;
    m.lever.rotation.x += ((0.8 - s.r * 0.4) - m.lever.rotation.x) * Math.min(1, dt * 8);
    m.wheel.rotation.x += dt * (s.c > 0.15 ? 1 + s.c * 5 : 0);
    m.bar.scale.z = Math.max(0.02, s.c); m.bar.material.color.setHex(s.c < 0.15 ? 0xffb020 : 0x40ff60);
    m.valve.rotation.z += ((s.v ? -Math.PI * 1.5 : 0) - m.valve.rotation.z) * Math.min(1, dt * 3);
    RX.setRod(m.slotRod, s.slot === -1 ? undefined : s.slot);
    RX.setRod(m.rackRod, s.rack ? 100 : undefined);
    m.floorRod.visible = !!this.floorRod;
    if (this.floorRod) { RX.setRod(m.floorRod, this.floorRod.f); m.floorRod.position.set(this.floorRod.x - this.O.x, 0.12, this.floorRod.z - this.O.z); }
    m.scram.material.color.setHex(s.sc > 0 ? (Math.sin(t * 8) > 0 ? 0xff3030 : 0x601010) : this.scramArm > t ? 0xff8080 : 0xd01818);
    m.screenGlow.material.color.setHex(s.h > 70 ? (Math.sin(t * 6) > 0 ? 0xff8040 : 0x803010) : 0x40e080);
    // the arrow over what to do next (the door once you are done)
    const tg = this.done || this.step >= this.STEPS.length ? [this.HX - 0.6, 3, 0] : this.STEPS[this.step].at();
    m.arrow.position.set(tg[0], tg[1] + 0.9 + Math.sin(t * 4) * 0.2, tg[2]); m.arrow.rotation.y = t * 2;
    // steam from the leaking pipe, flames on the crate
    const pr = S.d.particles, F = this.FLOOR;
    if (s.pipe && Math.random() < dt * 16 * pr) FX.emit(this.O.x + 4 + U.rand(-0.3, 0.3), F + 3.2, this.O.z + 7.3, U.rand(-1, 1), U.rand(-3, -1), U.rand(-4, -2), 0.9, 0.6, 0xf4f4f4, { grow: 3, drag: 1.5 });
    if (s.fire && Math.random() < dt * 25 * pr) FX.glow(this.O.x - 2 + U.rand(-0.4, 0.4), F + 0.9 + U.rand(0, 0.4), this.O.z + 4.5 + U.rand(-0.4, 0.4), U.rand(-0.3, 0.3), U.rand(1.5, 3), U.rand(-0.3, 0.3), 0.7, 0.6, Math.random() < 0.5 ? 0xff8a20 : 0xffc040, { drag: 1, grow: -0.5 });
    if (s.fire) AU.loop('fire', 0.35);
    if (s.pipe) AU.loop('steam', 0.4);
    if (!K.down('interact')) this.holdKey = null;
    UI.setH('tutBox', this.boxHtml());
  },
  // hold-E jobs in the room: done after `need` seconds of holding
  work(key, need, dt, done) {
    if (this.holdKey !== key) { this.holdKey = key; }
    this.prog[key] = (this.prog[key] || 0) + dt; P.swing = Math.max(P.swing, 0.5);
    if (this.prog[key] >= need) { delete this.prog[key]; done(); }
  },
  pct(key, need) { return this.prog[key] ? ` (${Math.min(99, Math.round(this.prog[key] / need * 100))}%)` : ''; },
  // F: put the rod down on the floor in front of you
  drop() {
    if (this.carry === undefined) return;
    const x = U.clamp(P.pos.x - Math.sin(P.yaw) * 0.9, this.O.x - this.HX + 0.5, this.O.x + this.HX - 0.5), z = U.clamp(P.pos.z - Math.cos(P.yaw) * 0.9, this.O.z - this.HZ + 0.5, this.O.z + this.HZ - 0.5);
    this.floorRod = { f: this.carry, x, z }; this.carry = undefined; AU.play('land', null, 0.6);
  },

  // ---------------- what you can press E on ----------------
  interactables() {
    const s = this.st, O = this.O, F = this.FLOOR, at = (x, y, z) => new V3(O.x + x, F + y, O.z + z), car = this.carry, list = [];
    const t = () => W.timeUniform.value;
    // the door out (the end), and the skip sign by the entrance
    list.push({ pos: at(this.HX - 0.4, 1.4, 0), r: 3.2,
      label: () => !this.done ? (this.step >= this.STEPS.length ? '<b>Start your shift</b>' : 'The door to the plant opens when you finish the training')
        : G.isHost ? `Start the shift <b>without waiting</b>${this.count ? ` (${this.count.n}/${this.count.need} ready)` : ''}` : 'Waiting for the others to finish…',
      act: !this.done ? (this.step >= this.STEPS.length ? () => this.finish(false) : null) : G.isHost ? () => Game.request({ k: 'tutskip' }) : null });
    if (!this.done) list.push({ pos: at(-this.HX + 0.4, 1.6, -3), r: 3, label: () => this.skipArm > t() ? '<b>Press again to skip the training</b>' : 'Skip the training (I know how a reactor works)',
      act: () => { if (this.skipArm > t()) this.finish(true); else { this.skipArm = t() + 3; AU.play('warn', null, 0.5); } } });
    if (this.done) return list;
    list.push({ pos: at(-8, 1.6, -7.3), r: 3.2, label: () => s.board ? 'The gauge board: the same numbers as the panel top left' : 'Look at the gauge board', act: () => { s.board = true; } });
    list.push({ pos: at(-4.75, 1.16, -6.3), r: 2.4, label: () => s.sc > 0 ? 'The rods are locked during SCRAM' : s.r >= 4 ? 'The control rods are all the way in' : `▼ Push the control rods IN (cooler) · ${s.r}/4 in`, act: () => { if (s.sc <= 0 && s.r < 4) { s.r++; AU.play('clunk', null, 0.5); } } });
    list.push({ pos: at(-3.25, 1.16, -6.3), r: 2.4, label: () => s.sc > 0 ? 'The rods are locked during SCRAM' : s.r <= 0 ? 'The control rods are all the way out' : `▲ Pull the control rods OUT (more power, hotter) · ${s.r}/4 in`, act: () => { if (s.sc <= 0 && s.r > 0) { s.r--; AU.play('clunk', null, 0.5); } } });
    list.push({ pos: at(0.5, 1.0, -6.3), r: 2.6, label: () => `Hold to crank the coolant pump · ${Math.round(s.c * 100)}%`, hold: dt => { s.c = Math.min(1, s.c + dt * 0.225); P.swing = Math.max(P.swing, 0.5); } });
    list.push({ pos: at(5, 1.4, -7.2), r: 2.4, label: () => `${s.v ? 'Close' : 'Open'} the steam valve · pressure ${Math.round(s.p)}${s.v ? ' (venting)' : ''}`, act: () => { s.v = s.v ? 0 : 1; AU.play('hiss', null, 0.5); } });
    // the fuel slot, the rack, the waste hatch, a rod on the floor
    list.push({ pos: at(2, 1.5, 1), r: 2.6,
      label: () => car !== undefined ? (s.slot === -1 ? `Put the ${car > 0 ? 'rod' : 'SPENT rod'} in the fuel slot` : 'The fuel slot is full') : s.slot === -1 ? 'The fuel slot is empty' : s.slot > 0 ? 'Pull the fresh rod out of the slot' : 'Pull the SPENT rod out of the fuel slot',
      act: () => { if (car !== undefined) { if (s.slot === -1) { s.slot = car; this.carry = undefined; AU.play('clunk', null, 0.6); } } else if (s.slot !== -1) { this.carry = s.slot; s.slot = -1; AU.play('clunk', null, 0.6); } } });
    list.push({ pos: at(-6, 1.2, 6.8), r: 3, label: () => car === undefined ? (s.rack ? 'Take a fresh fuel rod' : 'The rack is empty') : car >= 99 && !s.rack ? 'Put the rod back on the rack' : 'Spent rods go in the waste hatch',
      act: () => { if (car === undefined && s.rack) { s.rack = 0; this.carry = 100; AU.play('clunk', null, 0.6); } else if (car >= 99 && !s.rack) { s.rack = 1; this.carry = undefined; } } });
    list.push({ pos: at(10, 1.0, 5), r: 2.8, label: () => car === undefined ? 'Waste hatch: spent fuel rods go here' : car > 0 ? 'Not this one: it is a fresh rod' : 'Drop the spent rod down the waste hatch',
      act: () => { if (car === 0) { this.carry = undefined; s.waste = true; AU.play('clunk', null, 0.6); } } });
    if (this.floorRod) { const fr = this.floorRod; list.push({ pos: new V3(fr.x, F + 0.4, fr.z), r: 2.4, label: () => car !== undefined ? 'Your hands are full' : `Pick up the ${fr.f > 0 ? 'fuel rod' : 'SPENT rod'}`, act: car !== undefined ? null : () => { this.carry = fr.f; this.floorRod = null; } }); }
    // the leaking pipe, the fire, SCRAM
    if (s.pipe) list.push({ pos: at(4, 3.0, 7.3), r: 3.9, label: () => `Hold to fix the leaking pipe${this.pct('pipe', 2)}`, hold: dt => this.work('pipe', 2, dt, () => { s.pipe = 0; AU.play('clunk'); }) });
    if (s.fire) list.push({ pos: at(-2, 0.8, 4.5), r: 3, label: () => `Hold to put the fire out${this.pct('fire', 1.4)}`, hold: dt => this.work('fire', 1.4, dt, () => { s.fire = 0; AU.play('hiss'); }) });
    list.push({ pos: at(10, 1.15, -6.5), r: 2.4, label: () => s.sc > 0 ? `SCRAM active · ${Math.ceil(s.sc)} s` : this.scramArm > t() ? '<b>Press again to SCRAM!</b>' : 'SCRAM: emergency shutdown',
      act: s.sc > 0 ? null : () => { if (this.scramArm > t()) { this.scramArm = 0; s.sc = 15; s.r = 4; AU.play('siren'); FX.flash(0.2, '#ff4040'); } else { this.scramArm = t() + 3; AU.play('warn', null, 0.5); } } });
    return list;
  },

  // ---------------- HUD ----------------
  // the panel top left (same look as the real one, reactor.js hudHtml)
  hudHtml() {
    const s = this.st; if (!s) return '';
    const lvl = RX.level(s.h), hc = ['#5fd35f', '#f0c030', '#ff8a20', '#ff3030'][lvl];
    const bar = (v, c) => `<div class="rb"><i style="width:${U.clamp(v, 0, 100).toFixed(0)}%;background:${c}"></i></div>`;
    const fuel = `<span class="fs ${s.slot < 0 ? 'e' : s.slot === 0 ? 's' : ''}">1:${s.slot < 0 ? '—' : s.slot === 0 ? '☢' : s.slot}</span>`;
    const mw = s.slot > 0 && s.sc <= 0 ? Math.round(150 * (1 - 0.85 * s.r / 4) / 4) : 0;
    return `<div class="rh lv${lvl}">🎓 TRAINING · ${RX.LEVELS[lvl]}</div>
      <div class="rr"><span>Heat</span>${bar(s.h, hc)}<b>${Math.round(s.h)}</b></div>
      <div class="rr"><span>Pressure</span>${bar(s.p, s.p > 90 ? '#ff3030' : s.p > 75 ? '#ff8a20' : '#5ab0ff')}<b>${Math.round(s.p)}</b></div>
      <div class="rp">⚡ ${mw} MW (pretend)</div>
      <div class="rp">Rods in <span class="rods">${'▮'.repeat(s.r)}${'▯'.repeat(4 - s.r)}</span> · pump ${Math.round(s.c * 100)}%</div>
      <div class="rp">Fuel ${fuel}</div>
      ${s.sc > 0 ? `<div class="ra">🛑 SCRAM · ${Math.ceil(s.sc)} s</div>` : ''}`;
  },
  // the step box at the top of the screen
  boxHtml() {
    const n = this.STEPS.length;
    if (this.done) {
      const c = this.count;
      return `<b>🎓 Training done!</b><br>Waiting for the others… ${c ? `(${c.n}/${c.need} ready)` : ''}${G.isHost ? '<br><small>You can start without them at the door.</small>' : ''}`;
    }
    if (this.step >= n) return `<b>✅ All ${n} steps done!</b><br>Walk to the <b>door</b> (the arrow) and press ${K.keyName(S.d.keys.interact)} to start your shift.`;
    return `<small>Training · step ${this.step + 1}/${n}</small><br>${this.STEPS[this.step].t}`;
  },

  // ---------------- collisions (the room only) ----------------
  collide(p, r, vel) {
    const O = this.O;
    p.x = U.clamp(p.x, O.x - this.HX + r, O.x + this.HX - r); p.z = U.clamp(p.z, O.z - this.HZ + r, O.z + this.HZ - r);
    for (const [x0, z0, x1, z1] of this.cols) {
      const ax = O.x + x0, bx = O.x + x1, az = O.z + z0, bz = O.z + z1;
      if (p.x < ax - r || p.x > bx + r || p.z < az - r || p.z > bz + r) continue;
      const cx = U.clamp(p.x, ax, bx), cz = U.clamp(p.z, az, bz);
      const dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
      if (d > 1e-4) { if (d >= r) continue; p.x += dx / d * (r - d); p.z += dz / d * (r - d); const n = (vel.x * dx + vel.z * dz) / d; if (n < 0) { vel.x -= n * dx / d; vel.z -= n * dz / d; } }
      else { const ox = Math.min(p.x - ax, bx - p.x), oz = Math.min(p.z - az, bz - p.z); if (ox < oz) p.x = p.x - ax < bx - p.x ? ax - r : bx + r; else p.z = p.z - az < bz - p.z ? az - r : bz + r; }
    }
  },

  // ---------------- the room (built the first time it is needed) ----------------
  // the boxes you bump into, in room coords [x0, z0, x1, z1]
  cols: [[-5.85, -7.0, -2.15, -5.9], [-0.35, -7.4, 1.95, -6.0], [0.7, -0.3, 3.3, 2.3], [9.1, 4.1, 10.9, 5.9], [-9.4, 6.9, -2.6, 8], [-2.45, 4.05, -1.55, 4.95], [9.55, -6.95, 10.45, -6.05]],
  build() {
    if (this.root) return;
    const O = this.O, F = this.FLOOR, HX = this.HX, HZ = this.HZ, HY = this.HY;
    const root = this.root = new THREE.Group(); root.position.set(O.x, F, O.z); root.visible = false; W.scene.add(root);
    const s = new MB(), g = new MB(), m = this.m = {};
    // floor, ceiling, walls with hazard stripes, lamps
    s.box(HX * 2, 0.2, HZ * 2, 0x6a7078, 0, -0.1, 0); s.box(HX * 2, 0.2, HZ * 2, 0x4a4f56, 0, HY + 0.1, 0);
    for (let x = -HX + 2; x < HX; x += 2) s.box(0.05, 0.21, HZ * 2, 0x5a6068, x, -0.09, 0);
    for (const sz of [-1, 1]) { s.box(HX * 2, HY, 0.3, 0xc8ccd0, 0, HY / 2, sz * (HZ + 0.15)); for (let i = 0; i < 13; i++) s.box(1, 0.3, 0.32, i % 2 ? 0x1a1a1a : 0xf2b705, -HX + 0.5 + i * 2, 0.15, sz * (HZ + 0.15)); }
    for (const sx of [-1, 1]) s.box(0.3, HY, HZ * 2, 0xc8ccd0, sx * (HX + 0.15), HY / 2, 0);
    for (const [x, z] of [[-7, -3], [0, -3], [7, -3], [-7, 3], [0, 3], [7, 3]]) g.box(1.6, 0.08, 0.4, 0xfff4d8, x, HY - 0.05, z);
    // gauge board on the north wall
    s.box(4.2, 2.2, 0.2, 0x2b3036, -8, 1.9, -HZ + 0.1); m.screenGlow = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 1.8), new THREE.MeshBasicMaterial({ color: 0x40e080 }));
    m.screenGlow.position.set(-8, 1.9, -HZ + 0.22); root.add(m.screenGlow);
    for (let i = 0; i < 4; i++) s.box(3.0 - i * 0.6, 0.12, 0.02, 0x0a2a14, -8, 2.5 - i * 0.35, -HZ + 0.24);
    // control rods console (like the real one): two buttons and a lever
    s.box(3.6, 1.1, 1.0, 0x55606a, -4, 0.55, -6.45); s.box(3.7, 0.06, 1.1, 0x3b444c, -4, 1.12, -6.45);
    g.box(0.35, 0.08, 0.35, 0x3080ff, -4.75, 1.17, -6.3); g.box(0.35, 0.08, 0.35, 0x40d060, -3.25, 1.17, -6.3);
    const lv = new THREE.Group(); lv.position.set(-4, 1.15, -6.6); const lb = new MB(); lb.box(0.08, 0.7, 0.08, 0x333333, 0, 0.35, 0); lb.ico(0.1, 1, 0xd8322a, 0, 0.72, 0); lv.add(lb.mesh()); root.add(lv); m.lever = lv;
    const sg1 = RX.sign(['▼ IN', 'cooler'], 0.7, '#2f6fb0', '#ffffff', true); sg1.position.set(-4.75, 1.6, -6.97); root.add(sg1);
    const sg2 = RX.sign(['▲ OUT', 'more power'], 0.7, '#1a6a2a', '#ffffff', true); sg2.position.set(-3.25, 1.6, -6.97); root.add(sg2);
    // a coolant pump with its crank wheel and charge bar
    s.box(2.3, 0.3, 1.4, 0x3b444c, 0.8, 0.15, -6.7); s.cyl(0.55, 0.55, 1.6, 14, 0x2f6fb0, 0.9, 0.95, -6.7, 0, 0, Math.PI / 2);
    s.cyl(0.2, 0.2, HY, 8, STEEL_PIPE, 1.75, HY / 2, -6.7);
    const wh = new THREE.Group(); wh.position.set(-0.05, 0.95, -6.7); const wb = new MB(); wb.tor(0.42, 0.05, 6, 16, 0xd8322a, 0, 0, 0, 0, Math.PI / 2, 0); for (let k = 0; k < 3; k++) wb.box(0.04, 0.84, 0.05, 0xd8322a, 0, 0, 0, k * Math.PI / 3, 0, 0); wh.add(wb.mesh()); root.add(wh); m.wheel = wh;
    m.bar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.2), new THREE.MeshBasicMaterial({ color: 0x40ff60 })); m.bar.position.set(0.9, 1.55, -6.7); root.add(m.bar);
    // steam valve on the north wall
    s.cyl(0.22, 0.22, HY, 10, STEEL_PIPE, 5, HY / 2, -HZ + 0.3); s.box(0.6, 0.6, 0.5, 0x6f7378, 5, 1.4, -HZ + 0.4);
    const vw = new THREE.Group(); vw.position.set(5, 1.4, -HZ + 0.72); const vb = new MB(); vb.tor(0.45, 0.06, 6, 18, 0xd8322a, 0, 0, 0); for (let k = 0; k < 3; k++) vb.box(0.05, 0.9, 0.06, 0xd8322a, 0, 0, 0, 0, 0, k * Math.PI / 3); vw.add(vb.mesh()); root.add(vw); m.valve = vw;
    // the pretend core: one fuel slot in a glowing block
    s.box(2.6, 0.9, 2.6, 0x9aa0a6, 2, 0.45, 1); g.box(2.2, 0.04, 2.2, 0x4fc8ff, 2, 0.92, 1); s.cyl(0.2, 0.2, 0.06, 10, 0x2a2e33, 2, 0.95, 1);
    m.slotRod = RX.rodMesh(); m.slotRod.position.set(2, 0.3, 1); root.add(m.slotRod);
    // fuel rack (south wall), waste hatch, floor rod
    s.box(6.6, 0.2, 0.6, 0x55606a, -6, 0.1, 7.4); s.box(6.6, 0.08, 0.6, 0x55606a, -6, 1.65, 7.4); for (const dx of [-3.25, 3.25]) s.box(0.1, 1.7, 0.6, 0x55606a, -6 + dx, 0.85, 7.4);
    m.rackRod = RX.rodMesh(); m.rackRod.position.set(-6, 0.2, 7.4); root.add(m.rackRod);
    s.box(1.8, 0.9, 1.8, 0x9a9c9e, 10, 0.45, 5); s.box(1.4, 0.08, 1.4, 0xf2b705, 10, 0.94, 5); s.cyl(0.1, 0.1, 0.03, 8, 0x1a1a1a, 10, 0.99, 5);
    m.floorRod = RX.rodMesh(); m.floorRod.rotation.set(0, 0.7, Math.PI / 2); m.floorRod.visible = false; root.add(m.floorRod);
    // the leaking pipe along the south wall, and the crate that catches fire
    s.cyl(0.35, 0.35, 8, 12, 0xb8bec4, 4, 3.0, 7.3, 0, 0, Math.PI / 2); for (let i = 0; i < 4; i++) s.cyl(0.42, 0.42, 0.14, 12, 0xd8322a, 0.75 + i * 2.2, 3.0, 7.3, 0, 0, Math.PI / 2);
    s.box(0.9, 0.8, 0.9, COL.wood, -2, 0.4, 4.5); s.box(0.92, 0.08, 0.92, COL.woodDark, -2, 0.6, 4.5);
    // SCRAM pedestal
    s.box(0.9, 1.0, 0.9, 0x3b444c, 10, 0.5, -6.5); s.cyl(0.34, 0.34, 0.08, 12, 0xf2b705, 10, 1.04, -6.5);
    m.scram = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.14, 14), new THREE.MeshBasicMaterial({ color: 0xd01818 })); m.scram.position.set(10, 1.14, -6.5); root.add(m.scram);
    // the door out (east wall), the skip sign (west wall), the room's name
    s.box(0.12, 2.6, 2.2, 0x2f6fb0, HX - 0.05, 1.3, 0); s.box(0.14, 0.12, 2.5, 0xf2b705, HX - 0.05, 2.66, 0);
    const ds = RX.sign(['TO THE PLANT', 'start your shift'], 2.0, '#2f6fb0', '#ffffff', true); ds.position.set(HX - 0.14, 3.3, 0); ds.rotation.y = -Math.PI / 2; root.add(ds);
    const ss = RX.sign(['SKIP TRAINING', 'press twice'], 1.6, '#5a5e62', '#ffffff', true); ss.position.set(-HX + 0.14, 1.6, -3); ss.rotation.y = Math.PI / 2; root.add(ss);
    const ns = RX.sign(['☢ TRAINING ROOM', 'follow the arrow'], 3.0, '#f6d32d', '#1a1a1a', true); ns.position.set(-HX + 0.14, 3.2, 2.5); ns.rotation.y = Math.PI / 2; root.add(ns);
    root.add(s.mesh()); root.add(g.mesh(M.matGlow, false));
    // the bouncing arrow over the next thing to do
    const ab = new MB(); ab.cone(0.35, 0.7, 4, 0xffd020, 0, 0, 0, Math.PI, 0, 0); ab.box(0.18, 0.5, 0.18, 0xffd020, 0, 0.55, 0);
    m.arrow = new THREE.Mesh(ab.geo(), M.matGlow); root.add(m.arrow);
  },
};
