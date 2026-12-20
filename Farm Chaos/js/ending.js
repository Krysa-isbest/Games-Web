// ending.js — how Chaos Reactor is won (design.md §10). Pay off the debt, call the military from the
// control room phone, and 2–3 days later the army drives in and starts a weather control centre
// south of the reactor hall. Donate $150,000 at their tent or the phone while the chaos gets worse
// (events.js). At 100% a giant tornado heads for the staff house, the whole crew stands in the new
// control centre and the host presses the big red button.
//
// G.mil is owned by the host, saved with the plant and sent in the 's' packet:
//   null = the military was not called yet, or
//   { ph: 1 on the way | 2 on site (donating) | 3 won, day: the day they arrive, d: dollars donated }
// The cutscene is G.final = { phase: 'rxcut', t, pr } (pr = the button was pressed).
// Messages: {k:'end', a:'call'|'arrive'} and {k:'cut', phase:'start'|'press'} from the host;
// {k:'mil', a:'call'|'don'} and {k:'cut', a:'press'} (host only) to the host.
'use strict';

const END = {
  GOAL: 150000,
  STAGES: ['building site', 'foundation', 'frame', 'radar dish', 'tower and lights'],
  // the weather control centre stands on a slab at x -12..0, z 13..23 (south of the reactor hall)
  FLOOR: 0.25,
  TENT: { x: -5, z: 9.5 },                                    // the military tent (donate here)
  PHONE: { x: -21.95, z: -25 },                               // the phone on the control room's west wall
  BUTTON: { x: -10.2, z: 18 },                                // the big button, by the west window
  SPOTS: [[-8.7, 18], [-7.6, 15.8], [-7.6, 20.2], [-5.6, 18]], // where the crew stands in the cutscene (host first)
  TRUCKS: [[-42.5, -22], [-42.5, -29], [-42.5, -36]],         // parked by the road outside the gate, facing north
  ROAD: [[-49, 150], [-47.6, 20], [-46.5, -8], [-42.5, -15]], // they drive up the road from the south
  // the soldiers walk in through the gate: to the tent, then around the site
  WALK: [[-39.5, -13], [-30, -12], [-14, -4], [-13.4, 9]],
  POSTS: [
    { to: [[-5, 10.4]], ry: Math.PI, tent: true },
    { to: [[-13.4, 12], [-13.4, 15]], ry: Math.PI / 2 },
    { to: [[-13.4, 12], [1.4, 12], [1.4, 21.5]], ry: -Math.PI / 2 },
    { to: [[-13.4, 12], [-13.4, 24], [-3, 24]], ry: Math.PI },
    { to: [[-13.4, 12], [-13.4, 24.1], [-9, 24.1]], ry: Math.PI },
  ],
  STORM0: { x: -78, z: -48 }, STORM1: { x: -33, z: 5 },       // the giant tornado's path (it stops by the staff house)
  parts: [], trucks: [], soldiers: [], m: {}, ids: [], cut: null,
  driveT: -1, walkT: -1, shown: -1, donSig: '', hammerT: 0,

  // ---------------- state ----------------
  stage(m = G.mil) { return !m ? -1 : m.ph >= 3 || m.d >= this.GOAL ? 4 : Math.floor(m.d / this.GOAL * 4); },
  pct(m = G.mil) { return m ? Math.min(100, Math.floor(m.d / this.GOAL * 100)) : 0; },
  ramp() { return G.map === 'reactor' && !!G.mil && G.mil.ph === 2; }, // chaos gets worse while they build (events.js)
  // a loaded save: a won game that did not go on to endless mode plays the ending again
  loadMil(m) {
    if (!m || !m.ph) return null;
    const o = { ph: m.ph | 0, day: m.day | 0, d: Math.max(0, +m.d || 0) };
    if (o.ph >= 3 && !G.endless) { o.ph = 2; o.d = this.GOAL; }
    return o;
  },

  // ---------------- host ----------------
  hostUpdate() {
    const m = G.mil; if (!m || G.final || G.tut || !RX.s || RX.s.o) return;
    if (m.ph === 1 && (G.day() > m.day || (G.day() === m.day && G.hour() >= 9))) this.arrive();
    else if (m.ph === 2 && m.d >= this.GOAL) this.beginCut();
  },
  hostAct(from, q) {
    if (G.map !== 'reactor' || G.final || !RX.s || RX.s.o) return;
    const who = Game.pname(from), m = G.mil;
    if (q.a === 'call') {
      if (m || G.debt > 0 || G.endless) return;
      const day = G.day() + (Math.random() < 0.5 ? 2 : 3);
      G.mil = { ph: 1, day, d: 0 };
      Game.broadcastLocal({ k: 'end', a: 'call', day });
      Game.log(`📞 ${who} called the military. Colonel Mack's trucks arrive on <b>day ${day}</b> at 09:00.`);
      this.refresh(); Game.sendState(); return;
    }
    if (q.a === 'don') {
      if (!m || m.ph !== 2) return;
      const a = Math.min(Math.floor(+q.amount || 0), Math.floor(G.money), this.GOAL - m.d); if (a <= 0) return;
      const was = m.d, st0 = this.stage();
      G.money -= a; m.d += a;
      Game.log(`🪖 ${who} donated ${U.money(a)} to the weather centre (${this.pct()}%)`);
      const st = this.stage();
      if (st > st0) Game.log(st >= 4 ? '🏗️ <b>The weather control centre is finished!</b>' : `🏗️ The weather centre: the <b>${this.STAGES[st]}</b> is done (${st * 25}%)`);
      // the storms know what you are building: big events at 50%, 75% and 90% (unless the host turned events off)
      for (const [th, n] of [[0.5, 1], [0.75, 1], [0.9, 2]]) if (was < th * this.GOAL && m.d >= th * this.GOAL && m.d < this.GOAL && S.d.host.freq > 0) this.force(n);
      Game.ok(from); this.refresh(); Game.sendState();
    }
  },
  // host: start n major events at once
  force(n) {
    const pool = Object.keys(EV.defs).filter(id => { const d = EV.defs[id]; return d.tier === 'major' && d.maps.includes('reactor') && !EV.active.some(e => e.type === id); });
    for (let i = 0; i < n && pool.length; i++) EV.start(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    Game.log('📻 Colonel Mack: "The storms know what we are building. Brace yourselves!"');
  },
  arrive() {
    G.mil.ph = 2;
    Game.broadcastLocal({ k: 'end', a: 'arrive' });
    Game.log(`🪖 <b>The army is here!</b> Donate ${U.money(this.GOAL)} at their tent (south of the reactor hall) or the control room phone.`);
    this.refresh(); Game.sendState();
  },
  // host: 100% donated. Save first (a reload plays the ending again), calm the plant, then everyone into the centre
  beginCut() {
    const m = G.mil, s = RX.s;
    m.d = this.GOAL;
    if (s) { s.m = -1; s.t1 = 0; s.pt = 0; s.h = Math.min(s.h, 55); s.p = Math.min(s.p, 40); }
    Game.save();
    m.ph = 3;
    G.time = (G.day() - 1) * DAY + DAY * 10 / 24; // 16:00, so the sky clears into sunshine
    Game.sleepers.clear();
    G.final = { phase: 'rxcut', t: 0, pr: 0 };
    Game.broadcastLocal({ k: 'cut', phase: 'start', ids: Object.keys(G.players) });
    this.refresh(); Game.sendState();
  },
  hostPress(from) {
    if (from !== G.myId || !G.final || G.final.phase !== 'rxcut' || G.final.pr) return;
    G.final.pr = 1;
    Game.broadcastLocal({ k: 'cut', phase: 'press' });
  },
  // host: the stats screen's "Keep playing" (the plant stays, the builders fix it, chaos goes up)
  endless() {
    G.final = null; G.endless = true; G.debt = 0; G.money += 5000;
    W.repairAll(); Game.broadcast({ k: 'rep' });
    Game.broadcastLocal({ k: 'final', phase: 'endless' });
    Game.log('♾️ <b>ENDLESS MODE.</b> The army fixed the plant as a thank-you (+$5,000). The weather centre helps... a bit. Chaos is turned up.');
    Game.sendState(); Game.save();
  },

  // ---------------- every client: messages ----------------
  msg(q) {
    if (q.a === 'call') {
      AU.play('ring');
      UI.radio([
        '📞 *ring ring* ...*click* "Colonel Mack, National Guard. Who is this?"',
        '📻 "Chaos Reactor? The plant where it rains frogs and turbines explode?"',
        '📻 "We have a weather control prototype. It can stop the storms over your plant for good."',
        `📻 "My trucks will be there on day ${q.day}. Keep that reactor in one piece until then."`,
      ]);
    } else if (q.a === 'arrive') {
      this.driveT = 0; this.walkT = -1;
      AU.play('warn');
      UI.radio([
        '📻 "Colonel Mack here. My boys are at your gate."',
        `📻 "The weather control centre goes up south of the reactor. The army paid for the trucks. You pay for the rest: ${U.money(this.GOAL)}."`,
        '📻 "Donate at our tent or the control room phone. And hurry: the storms know what we are building."',
      ]);
      this.refresh();
    }
  },
  cutMsg(q) {
    if (q.phase === 'start') {
      if (!G.final) G.final = { phase: 'rxcut', t: 0, pr: 0 };
      G.final.phase = 'rxcut';
      this.ids = q.ids || [];
      this.startCut(false);
    } else if (q.phase === 'press') {
      if (G.final) G.final.pr = 1;
      if (this.cut && this.cut.pt < 0) this.pressFx();
    }
  },
  // a friend joining while the ending plays
  applySnap(s) {
    this.driveT = -1; this.walkT = -1;
    if (s.final && s.final.phase === 'rxcut') {
      G.final.pr = s.final.pr || 0; this.ids = [];
      this.startCut(true);
      if (G.final.pr) { this.pressFx(true); this.cut.pt = 10.5; }
    } else this.stop();
    this.refresh();
  },

  // ---------------- the cutscene (every client) ----------------
  startCut(quiet) {
    this.stop();
    EV.endAll(); W.waterLevel = -10; UI.hideModal();
    document.body.classList.add('cine');
    P.sleeping = false; P.inBunker = false; AU.setMuffled(false);
    if (P.dead) { P.dead = false; P.health = 100; UI.hideDeath(); }
    const c = this.cut = { t: 0, pt: -1, bolt: 2.5, objs: [], birds: [] };
    // the giant tornado: like the event's, three times the size
    const tg = new THREE.Group(); c.tmat = new THREE.MeshLambertMaterial({ color: 0x55574f, transparent: true, opacity: 0.62, side: THREE.DoubleSide, depthWrite: false });
    c.rings = [];
    for (let i = 0; i < 14; i++) { const rb = 2 + i * 1.7, rt = 2.9 + (i + 1) * 1.7; const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, 5.6, 12, 1, true), c.tmat); m.position.y = i * 5.6 + 2.8; tg.add(m); c.rings.push(m); }
    c.tor = tg; W.scene.add(tg); c.objs.push(tg);
    // a low ceiling of storm clouds over the plant
    const cg = new THREE.Group(); c.cmat = new THREE.MeshLambertMaterial({ color: 0x3a3d40, transparent: true, opacity: 0.9, depthWrite: false });
    const cgeo = new THREE.IcosahedronGeometry(1, 1);
    for (let i = 0; i < 46; i++) { const a = i * 2.39996, r = 8 + Math.sqrt(i / 46) * 95, s = U.rand(10, 18); const m = new THREE.Mesh(cgeo, c.cmat); m.position.set(-10 + Math.cos(a) * r, U.rand(36, 46), -5 + Math.sin(a) * r); m.scale.set(s, s * 0.35, s); cg.add(m); }
    c.clouds = cg; W.scene.add(cg); c.objs.push(cg);
    this.place();
    if (!quiet) {
      AU.play('thunder'); AU.play('siren');
      UI.radio([
        '📻 "Mack here. This is it: the biggest storm we have ever seen, and it is heading for your staff house!"',
        '📻 "The centre is online. Everyone stay inside. Big red button. NOW!"',
      ]);
    }
  },
  // put your player at their spot in the control centre (also after a respawn)
  place() {
    let i = this.ids.indexOf(G.myId); if (i < 0) i = 3; // (joined during the ending: at the back)
    const [x, z] = this.SPOTS[Math.min(i, 3)];
    P.pos.set(x, this.FLOOR, z); P.vel.set(0, 0, 0); P.yaw = Math.PI / 2; P.pitch = 0.08;
  },
  pressFx(quiet) {
    const c = this.cut; if (!c || c.pt >= 0) return;
    c.pt = 0;
    if (quiet) return;
    const B = this.BUTTON;
    AU.play('press', { x: B.x, y: 1.3, z: B.z }); AU.play('zap', null, 0.6); FX.flash(0.55, '#bff4ff'); FX.shake(0.5);
    // a beam from the top of the mast into the clouds, and a ring rolling out across the sky
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 120, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0x9ff4ff, transparent: true, opacity: 0.85, depthWrite: false }));
    beam.position.set(-7, 80, 18);
    FX.temp(beam, 3, t => { beam.material.opacity = 0.85 * Math.max(0, 1 - t / 3); beam.scale.set(1 + t * 2, 1, 1 + t * 2); });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.6, 6, 40), new THREE.MeshBasicMaterial({ color: 0xcff8ff, transparent: true, opacity: 0.8, depthWrite: false }));
    ring.rotation.x = Math.PI / 2; ring.position.set(-7, 40, 18);
    FX.temp(ring, 4, t => { const s = 1 + t * 45; ring.scale.set(s, s, 1 + t * 3); ring.material.opacity = 0.8 * Math.max(0, 1 - t / 4); });
  },
  // every frame while the ending plays
  cutUpdate(dt) {
    const c = this.cut, F = G.final;
    c.t += dt;
    if (F && F.pr && c.pt < 0) this.pressFx();
    if (c.pt >= 0) c.pt += dt;
    const pt = c.pt, storm = pt < 0 ? Math.min(1, c.t / 4) : Math.max(0, 1 - pt / 5);
    // the sky: dark and green before, golden after
    W.darken(0.62 * storm); W.tint(0x485046, 0.35 * storm); W.windUniform.value = Math.max(W.windUniform.value, 0.4 + 2.6 * storm);
    if (pt > 2.5) W.tint(0xffe2a0, 0.14 * Math.min(1, (pt - 2.5) / 2));
    // the tornado crawls towards the staff house and waits there; the press dissolves it
    const A = this.STORM0, B = this.STORM1, e = U.smooth(Math.min(1, c.t / 32));
    const x = A.x + (B.x - A.x) * e + Math.sin(c.t * 0.9) * 1.6, z = A.z + (B.z - A.z) * e + Math.cos(c.t * 0.7) * 1.6;
    const sc = pt < 0 ? Math.min(1, c.t / 3) : Math.max(0, 1 - pt / 3.5), sy = pt < 0 ? 1 : Math.max(0, 1 - pt / 6);
    c.tor.visible = sc > 0.01 && sy > 0.01;
    c.tor.position.set(x, W.height(x, z), z); c.tor.scale.set(Math.max(0.01, sc), Math.max(0.01, sy), Math.max(0.01, sc));
    c.tmat.opacity = 0.62 * (pt < 0 ? 1 : Math.max(0, 1 - pt / 4));
    c.rings.forEach((m, i) => { m.rotation.y += dt * (5 - i * 0.25); m.position.x = Math.sin(c.t * 1.6 + i * 0.5) * i * 0.35; });
    if (c.tor.visible) for (let i = 0; i < 7 * S.d.particles * sc; i++) { const a = Math.random() * 6.28, h = Math.random() * 40 * sy, r = (2 + h * 0.4) * sc; FX.emit(x + Math.cos(a) * r, h, z + Math.sin(a) * r, -Math.sin(a) * 18, 3, Math.cos(a) * 18, 0.9, 0.9, 0x6a5e48, { drag: 0.5 }); }
    AU.loop('wind', 0.85 * storm);
    // lightning
    c.bolt -= dt;
    if (storm > 0.5 && c.bolt <= 0) { c.bolt = U.rand(1.2, 3.2); this.bolt(x + U.rand(-30, 30), z + U.rand(-30, 30)); }
    // the clouds lift and thin out
    c.clouds.visible = storm > 0.01; c.clouds.position.y = pt < 0 ? 0 : pt * 7; c.cmat.opacity = 0.9 * storm; c.clouds.rotation.y += dt * 0.015;
    if (pt >= 0) {
      if (pt > 2.5 && !c.birdsUp) this.addBirds();
      for (const b of c.birds) { b.a += dt * b.w; b.g.position.set(b.cx + Math.cos(b.a) * b.r, b.y + Math.sin(c.t * 1.3 + b.a) * 0.6, b.cz + Math.sin(b.a) * b.r); b.g.rotation.y = -b.a + (b.w > 0 ? 0 : Math.PI); const f = Math.sin(c.t * 14 + b.a * 3) * 0.6; b.l.rotation.z = f; b.r2.rotation.z = -f; }
      if (pt > 3 && !c.tune) { c.tune = 1; AU.play('victory'); }
      if (pt > 3 && Math.random() < dt * 2.5) AU.play('birdsong', { x: P.pos.x + U.rand(-20, 20), y: 8, z: P.pos.z + U.rand(-20, 20) }, 0.8);
      if (pt > 11 && !c.done) { c.done = 1; this.showWin(); }
    }
    // the button: a red pulse until it is pressed
    const bm = this.m.btnMat; if (bm) bm.color.setHex(pt >= 0 ? 0x601010 : Math.sin(c.t * 6) > 0 ? 0xff2a2a : 0xa01010);
    if (this.m.btn) this.m.btn.position.y = this.m.btnY - (pt >= 0 ? 0.07 : 0);
    // the host presses it with E or a click
    if (G.isHost && pt < 0 && P.target && P.target.big && K.mouseClicked[0] && !UI.modal) P.target.act();
  },
  bolt(x, z) {
    const pts = [new V3(x, 70, z)]; let px = x, pz = z;
    for (let y = 62; y > 0; y -= 8) { px += U.rand(-4, 4); pz += U.rand(-4, 4); pts.push(new V3(px, Math.max(0, y), pz)); }
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xeef6ff }));
    FX.temp(l, 0.18); FX.flash(0.22, '#dfe8ff'); AU.play('thunder', { x: px, y: 0, z: pz }, 1.2);
  },
  // a few birds circling the site after the storm
  addBirds() {
    const c = this.cut; c.birdsUp = 1;
    const mat = new THREE.MeshLambertMaterial({ color: 0x2a2a30, side: THREE.DoubleSide });
    for (let i = 0; i < 9; i++) {
      const g = new THREE.Group(), body = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.4), mat); g.add(body);
      const wing = () => { const w = new THREE.Group(), m = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.02, 0.2), mat); m.position.x = 0.25; w.add(m); g.add(w); return w; };
      const l = wing(), r2 = wing(); r2.rotation.y = Math.PI;
      W.scene.add(g); c.objs.push(g);
      c.birds.push({ g, l, r2, a: i * 0.7, w: (i % 2 ? 1 : -1) * U.rand(0.35, 0.6), r: U.rand(8, 22), y: U.rand(10, 18), cx: -14 + U.rand(-6, 6), cz: 12 + U.rand(-6, 6) });
    }
  },
  stop() {
    const c = this.cut; if (!c) return;
    for (const o of c.objs) W.scene.remove(o);
    this.cut = null;
    document.body.classList.remove('cine');
  },
  timerText() {
    const c = this.cut; if (!c) return '';
    if (c.pt >= 6) return '<span class="won">🏆 YOU BEAT CHAOS REACTOR</span><small>The storm is gone. Listen to those birds.</small>';
    if (c.pt >= 0 || c.t < 6) return '';
    return G.isHost ? '🔴 PRESS THE BIG RED BUTTON!<small>E or click, at the console by the window</small>' : '🌪️ THE STORM IS COMING<small>The host has to press the big button…</small>';
  },
  showWin() {
    const el = document.getElementById('stats'), st = G.stats, s = RX.s;
    el.innerHTML = `<h1>🏆 YOU BEAT CHAOS REACTOR 🏆</h1><p>The weather control centre is online. The storm is gone, the birds are back, and the plant still stands. Somehow.</p>
      <div class="stg"><div><b>${G.day()}</b>days running the plant</div><div><b>${U.money(st.earned)}</b>earned</div><div><b>${U.money(this.GOAL)}</b>donated to the army</div><div><b>${s ? s.d : 0}</b>spent rods disposed</div>
      <div><b>${st.events}</b>disasters</div><div><b>${st.deaths}</b>deaths</div><div><b>${st.pieces}</b>building pieces blown up</div><div><b>${Math.max(1, Object.keys(G.players).length)}</b>in the crew</div></div>
      ${G.isHost ? '<button class="big" id="stEnd">♾ Keep playing (endless mode)</button>' : '<p class="note">Waiting for the host to choose…</p>'}
      <button id="stMenu">Main menu</button>`;
    el.classList.remove('hidden'); el.classList.add('win');
    if (document.pointerLockElement) document.exitPointerLock();
    UI.updateClickToPlay();
    if (G.isHost) document.getElementById('stEnd').onclick = () => { UI.hideStats(); this.endless(); UI.lock(); };
    document.getElementById('stMenu').onclick = () => { NET.shutdown(); location.reload(); };
  },

  // ---------------- interactables (reactor.js adds them) ----------------
  items() {
    const out = [], m = G.mil, ph = m ? m.ph : 0, P0 = this.PHONE, don = () => this.openDonate();
    let pl = 'Phone: pay off the debt first (shop computer), then call the military', pa = null;
    if (ph === 0 && G.debt <= 0 && !G.endless) { pl = '📞 <b>Call the military</b>'; pa = () => Game.request({ k: 'mil', a: 'call' }); }
    else if (ph === 0 && G.endless) pl = 'Phone (nobody to call)';
    else if (ph === 1) pl = `📞 The army is on its way: day ${m.day}, 09:00`;
    else if (ph === 2) { pl = `📞 Donate to the weather centre (${this.pct()}%)`; pa = don; }
    else if (ph >= 3) { pl = '📞 Call Colonel Mack'; pa = () => { AU.play('ring'); UI.radio(['📻 "Mack here. Clear skies on my radar. Good work, crew."']); }; }
    out.push({ pos: new V3(P0.x, 1.5, P0.z), r: 2.4, label: () => pl, act: pa });
    if (ph >= 2) {
      const T = this.TENT;
      out.push({ pos: new V3(T.x, 1.0, T.z - 0.9), r: 2.8, label: () => ph === 2 ? `🪖 Donate to the weather centre · ${U.money(m.d)} of ${U.money(this.GOAL)}` : 'Military tent: the army is packing up', act: ph === 2 ? don : null });
    }
    if (this.stage() >= 4) {
      const B = this.BUTTON, c = this.cut, live = c && c.pt < 0;
      out.push({ pos: new V3(B.x, 1.35, B.z), r: 2.4, big: true,
        label: () => live ? (G.isHost ? '<b>PRESS THE BIG RED BUTTON!</b>' : 'Only the host can press it. Watch!') : c ? 'Pressed!' : ph >= 3 ? 'Weather control: ONLINE' : 'The big button (it fires when the centre is finished)',
        act: live && G.isHost ? () => Game.request({ k: 'cut', a: 'press' }) : null });
    }
    return out;
  },
  // the donation window (the tent or the phone)
  openDonate() {
    if (!G.mil || G.mil.ph !== 2) return;
    UI.showModal('donate', '');
    this.renderDonate();
  },
  renderDonate() {
    const m = G.mil, box = document.getElementById('modalBox'); if (!m || !box) return;
    const left = this.GOAL - m.d, cash = Math.max(0, Math.floor(G.money)), all = Math.min(cash, left), st = this.stage();
    box.innerHTML = `<div class="bank"><h2>🪖 Weather control centre</h2>
      <div class="big2">${U.money(m.d)} <small>of ${U.money(this.GOAL)}</small></div>
      <div class="bar"><div style="width:${this.pct()}%"></div></div>
      <p class="note">Built so far: <b>${this.STAGES[st]}</b>. Next: ${st < 4 ? `${this.STAGES[st + 1]} at ${(st + 1) * 25}%` : 'done!'}.<br>The army builds it while you keep the plant running. The closer it gets, the angrier the weather.</p>
      <div class="row">${[1000, 10000].map(a => `<button data-don="${a}" ${cash < Math.min(a, left) || left <= 0 ? 'disabled' : ''}>Donate ${U.money(a)}</button>`).join('')}<button data-don="${all}" ${all <= 0 ? 'disabled' : ''}>Donate ${U.money(all)}</button></div>
      <p class="note">You have ${U.money(G.money)}.</p></div><button id="dnClose">Close (Esc)</button>`;
    box.querySelectorAll('[data-don]').forEach(b => b.onclick = () => Game.request({ k: 'mil', a: 'don', amount: +b.dataset.don }));
    document.getElementById('dnClose').onclick = () => UI.closeModal(true);
    this.donSig = this.donKey();
  },
  donKey() { return [Math.floor(G.money), G.mil ? G.mil.d : -1, G.mil ? G.mil.ph : 0].join('|'); },

  // ---------------- HUD (under the reactor gauges) ----------------
  hudHtml() {
    const m = G.mil;
    if (!m) return G.debt <= 0 && !G.endless ? '<div class="rp rc on">📞 Debt paid! Call the military from the control room phone</div>' : '';
    if (m.ph === 1) return `<div class="rp">🪖 The army arrives on day ${m.day}, 09:00</div>`;
    if (m.ph === 2) return `<div class="rr"><span>Centre</span><div class="rb"><i style="width:${this.pct()}%;background:#5ab0ff"></i></div><b>${this.pct()}%</b></div>
      <div class="rp">🪖 ${U.money(m.d)} of ${U.money(this.GOAL)} · donate at the tent or phone</div>`;
    return '';
  },
  morningLines(day) {
    const m = G.mil; if (!m) return [];
    if (m.ph === 1) return [m.day === day ? '🪖 <b>The army arrives today at 09:00!</b>' : `🪖 The army arrives on day ${m.day}.`];
    if (m.ph === 2) return [`🏗️ Weather centre: ${U.money(m.d)} of ${U.money(this.GOAL)} donated (${this.pct()}%). The storms are getting worse.`];
    return [];
  },

  // ---------------- what you see (built with the plant in reactor-world.js) ----------------
  // show what the build has reached, switch the colliders that go with it
  refresh() {
    if (!this.parts.length || G.map !== 'reactor') return;
    const m = G.mil, on = !!m && m.ph >= 2, st = on ? this.stage() : -1;
    for (const p of this.parts) {
      const vis = on && st >= p.st && (p.until === undefined || st < p.until);
      p.o.visible = vis; for (const c of p.cols) c.dead = !vis;
    }
    const parked = on && this.driveT < 0;
    this.trucks.forEach((t, i) => { t.visible = on; for (const c of t.userData.cols) c.dead = !parked; if (parked) this.park(t, i); });
    this.soldiers.forEach(s => s.visible = on && this.driveT < 0); // (they ride in the trucks)
    if (on && this.driveT < 0 && this.walkT < 0) this.soldiers.forEach((s, i) => this.post(s, i));
    // a new stage: dust and banging (not when you join or load)
    if (this.shown >= 0 && st > this.shown && G.started) {
      AU.play('clunk', { x: -6, y: 2, z: 18 }, 1); AU.play('chime', null, 0.5); FX.shake(0.15);
      for (let i = 0; i < 40 * S.d.particles; i++) FX.emit(-6 + U.rand(-6, 6), U.rand(0.2, 4), 18 + U.rand(-5, 5), U.rand(-2, 2), U.rand(0.5, 2), U.rand(-2, 2), 2, 1.6, 0xb8ab90, { grow: 2, drag: 1 });
      UI.toast(st >= 4 ? '🏗️ The weather control centre is finished!' : `🏗️ Weather centre: ${this.STAGES[st]} done (${st * 25}%)`);
    }
    this.shown = st;
  },
  park(t, i) { const [x, z] = this.TRUCKS[i]; t.position.set(x, W.height(x, z), z); t.rotation.y = Math.PI; },
  post(s, i) { const p = this.POSTS[i], [x, z] = p.to[p.to.length - 1]; s.position.set(x, W.height(x, z), z); s.rotation.y = p.ry; s.userData.done = true; },
  // a point along a path, d metres from its start: [x, z, dirx, dirz, finished]
  along(path, d) {
    for (let i = 1; i < path.length; i++) {
      const [x0, z0] = path[i - 1], [x1, z1] = path[i], L = Math.hypot(x1 - x0, z1 - z0);
      const last = i === path.length - 1;
      if (d <= L || last) { const k = L ? Math.min(1, d / L) : 1; return [x0 + (x1 - x0) * k, z0 + (z1 - z0) * k, (x1 - x0) / (L || 1), (z1 - z0) / (L || 1), last && d >= L]; }
      d -= L;
    }
    const [x, z] = path[path.length - 1]; return [x, z, 0, -1, true];
  },
  truckPath(i) { return this.ROAD.concat([this.TRUCKS[i]]); },
  walkPath(i) { const [x, z] = this.TRUCKS[i % 3]; return [[x + 1.6, z]].concat(this.WALK, this.POSTS[i].to); },

  // every frame on the reactor map (reactor.js update)
  update(dt) {
    if (!this.parts.length) return;
    const m = G.mil, on = !!m && m.ph >= 2, t = W.timeUniform.value;
    if (this.m.dish) this.m.dish.rotation.y += dt * 0.35;
    if (this.m.beacon) this.m.beacon.color.setHex(Math.sin(t * 4) > 0.6 ? 0xff2020 : 0x401010);
    if (this.m.coil) this.m.coil.color.setHSL(0.52, 1, 0.55 + 0.2 * Math.sin(t * 3));
    // the trucks drive in one after another (the furthest spot first), then the soldiers walk to their posts
    if (on && this.driveT >= 0) {
      this.driveT += dt; let all = true, near = 99;
      this.trucks.forEach((tr, i) => {
        const d = Math.max(0, (this.driveT - (2 - i) * 2.6) * 9), [x, z, dx, dz, fin] = this.along(this.truckPath(i), d);
        tr.position.set(x, W.height(x, z), z); if (!fin) tr.rotation.y = Math.atan2(dx, dz);
        if (!fin) all = false; near = Math.min(near, Math.hypot(x - P.pos.x, z - P.pos.z));
      });
      if (G.started && !all) AU.loop('rumble', U.clamp(1 - near / 70, 0, 0.7));
      if (all) { this.driveT = -1; this.walkT = 0; this.refresh(); }
    }
    if (on && this.walkT >= 0) {
      this.walkT += dt; let all = true;
      this.soldiers.forEach((s, i) => {
        const d = Math.max(0, (this.walkT - i * 0.8) * 3.2), [x, z, dx, dz, fin] = this.along(this.walkPath(i), d);
        s.position.set(x, W.height(x, z), z);
        if (fin) { s.rotation.y = this.POSTS[i].ry; s.userData.done = true; } else { s.rotation.y = Math.atan2(dx, dz); s.userData.done = false; all = false; }
        const sw = fin ? 0 : Math.sin(this.walkT * 9 + i) * 0.7, u = s.userData;
        u.legs[0].rotation.x = sw; u.legs[1].rotation.x = -sw; u.arms[0].rotation.x = -sw; u.arms[1].rotation.x = sw;
      });
      if (all) this.walkT = -1;
    }
    // at their posts: the builders hammer away, everyone cheers when the storm is gone
    if (on && this.walkT < 0 && this.driveT < 0) {
      const cheer = this.cut && this.cut.pt > 0.5;
      this.soldiers.forEach((s, i) => {
        const u = s.userData; if (!u.done) return;
        const y0 = W.height(s.position.x, s.position.z);
        if (cheer) { s.position.y = y0 + Math.abs(Math.sin(t * 7 + i)) * 0.45; u.arms[0].rotation.x = u.arms[1].rotation.x = -2.8 + Math.sin(t * 10 + i) * 0.3; u.legs[0].rotation.x = u.legs[1].rotation.x = 0; return; }
        s.position.y = y0;
        if (this.POSTS[i].tent) { u.arms[0].rotation.x = 0; u.arms[1].rotation.x = Math.sin(t * 1.3) * 0.15; return; }
        const building = m.ph === 2 && this.stage() < 4;
        u.arms[1].rotation.x = building ? -1.3 - Math.max(0, Math.sin(t * 5 + i * 1.7)) * 0.9 : 0; u.arms[0].rotation.x = building ? -0.5 : 0;
        u.legs[0].rotation.x = u.legs[1].rotation.x = 0;
      });
      // hammering you can hear near the site
      this.hammerT -= dt;
      if (G.started && m.ph === 2 && this.stage() < 4 && this.hammerT <= 0) { this.hammerT = U.rand(0.5, 1.4); const s = this.soldiers[1 + Math.floor(Math.random() * 4)]; if (s && Math.hypot(s.position.x - P.pos.x, s.position.z - P.pos.z) < 40) AU.play('clunk', { x: s.position.x, y: 1.2, z: s.position.z }, 0.35); }
    }
    if (UI.modal === 'donate' && this.donKey() !== this.donSig) { if (G.mil && G.mil.ph === 2) this.renderDonate(); else UI.closeModal(true); }
    if (this.cut) this.cutUpdate(dt);
  },

  // ---------------- models (called from RX.buildWorld, so everything belongs to the reactor map) ----------------
  build(col) {
    this.parts = []; this.trucks = []; this.soldiers = []; this.m = {};
    const part = (st, b, o = {}) => {
      const g = o.g || new THREE.Group();
      if (b) { const mesh = b.mesh(); mesh.receiveShadow = true; g.add(mesh); }
      if (o.glow) g.add(o.glow.mesh(M.matGlow, false));
      g.visible = false; W.scene.add(g);
      const cols = (o.cols || []).map(([x0, y0, z0, x1, y1, z1]) => { col(x0, y0, z0, x1, y1, z1); const c = W.colliders[W.colliders.length - 1]; c.dead = true; return c; });
      this.parts.push({ st, until: o.until, o: g, cols }); return g;
    };
    const CON = 0xd5d3cc, STEEL = 0x7a8086, OLIVE = 0x5a6240, F = this.FLOOR, H = 3.85;
    // ---- the military tent (donate here) ----
    {
      const T = this.TENT, b = new MB();
      for (const [dx, dz] of [[-1.8, -1.5], [1.8, -1.5], [-1.8, 1.5], [1.8, 1.5]]) b.cyl(0.05, 0.05, 2.4, 6, 0x4a4e3a, T.x + dx, 1.2, T.z + dz);
      for (const sx of [-1, 1]) b.box(2.15, 0.08, 3.4, OLIVE, T.x + sx * 0.95, 2.75, T.z, 0, 0, -sx * 0.5);
      b.box(3.6, 1.0, 0.05, OLIVE, T.x, 2.2, T.z + 1.5); // back wall flap
      b.box(2.2, 0.06, 0.8, 0x7a6a4a, T.x, 0.85, T.z - 0.6); for (const dx of [-1, 1]) b.box(0.06, 0.85, 0.7, 0x3a3a30, T.x + dx, 0.42, T.z - 0.6);
      b.cyl(0.14, 0.14, 0.3, 10, 0xe8f0f8, T.x + 0.6, 1.03, T.z - 0.6); b.box(0.5, 0.04, 0.35, 0xf2f2ea, T.x - 0.4, 0.89, T.z - 0.6);
      b.box(0.5, 0.35, 0.35, 0x4a5236, T.x - 1.4, 0.18, T.z + 0.9); b.box(0.5, 0.35, 0.35, 0x4a5236, T.x - 1.4, 0.53, T.z + 0.9);
      const g = part(-1, b, { cols: [[T.x - 1.1, 0, T.z - 1.0, T.x + 1.1, 0.88, T.z - 0.2]] });
      const sg = RX.sign(['🪖 DONATE HERE', 'weather control centre'], 1.6, '#3f4a24', '#ffffff'); sg.position.set(T.x - 2.6, 0, T.z - 1.6); sg.rotation.y = Math.PI; g.add(sg);
    }
    // ---- 0: the building site: barriers, pallets, a sign (until the centre is finished) ----
    {
      const b = new MB();
      const fence = (x1, z1, x2, z2) => { const len = Math.hypot(x2 - x1, z2 - z1), n = Math.round(len / 2.5), ry = -Math.atan2(z2 - z1, x2 - x1);
        for (let i = 0; i <= n; i++) b.box(0.12, 1.0, 0.12, i % 2 ? 0xffffff : 0xd8322a, x1 + (x2 - x1) * i / n, 0.5, z1 + (z2 - z1) * i / n);
        for (const y of [0.55, 0.9]) b.box(len, 0.06, 0.02, y > 0.6 ? 0xd8322a : 0xffffff, (x1 + x2) / 2, y, (z1 + z2) / 2, 0, ry, 0); };
      fence(-13, 12, -6, 12); fence(-2.4, 12, 1, 12); fence(1, 12, 1, 24); fence(-13, 24, 1, 24); fence(-13, 12, -13, 24);
      for (const [x, z] of [[-1.2, 23], [-11.6, 23]]) { b.box(1.2, 0.14, 1.0, 0x9a7a4a, x, 0.07, z); for (let k = 0; k < 4; k++) b.box(1.1, 0.12, 0.9, 0x9aa0a6, x, 0.2 + k * 0.13, z); }
      b.cyl(0.55, 0.45, 1.0, 10, 0xd8a020, -11.4, 1.0, 14.2, 0.5, 0, 0); b.box(0.8, 0.5, 0.8, 0x5a6066, -11.4, 0.25, 14.2);
      const g = part(0, b, { until: 4 });
      const sg = RX.sign(['WEATHER CONTROL CENTRE', 'US Army · under construction'], 2.6, '#3f4a24', '#ffffff'); sg.position.set(-9.5, 0, 11.6); sg.rotation.y = Math.PI; g.add(sg);
    }
    // ---- 1: the foundation (a low slab you can step onto) ----
    {
      const b = new MB(); b.box(12, F, 10, 0xb8b6ae, -6, F / 2, 18);
      part(1, b, { cols: [[-12, 0, 13, 0, F, 23]] });
      const r = new MB(); for (let x = -11; x <= -1; x += 2) for (let z = 14; z <= 22; z += 2) r.cyl(0.03, 0.03, 1.2, 4, 0x8a5a3a, x, F + 0.6, z);
      part(1, r, { until: 2 });
    }
    // ---- 2: the frame: the room's walls and roof, the mast's lower legs, scaffolding ----
    {
      const b = new MB(), y0 = F, h = H - F, mid = (y0 + H) / 2;
      b.box(0.3, 0.75, 10, CON, -11.85, y0 + 0.375, 18); b.box(0.3, H - 3.6, 10, CON, -11.85, (3.6 + H) / 2, 18);   // west wall: below and above the big window
      for (const z of [13.5, 22.5]) b.box(0.3, h, 1, CON, -11.85, mid, z);
      b.box(7, h, 0.3, CON, -8.5, mid, 13.15); b.box(3.4, h, 0.3, CON, -1.7, mid, 13.15); b.box(1.6, H - 2.65, 0.3, 0xf2b705, -4.2, (2.65 + H) / 2, 13.15); // north wall, door
      b.box(12, h, 0.3, CON, -6, mid, 22.85); b.box(0.3, h, 10, CON, -0.15, mid, 18);
      b.box(12.4, 0.3, 10.4, 0x8a8e93, -6, H + 0.15, 18);
      for (const [x, z] of [[-12.15, 12.85], [0.15, 12.85], [-12.15, 23.15], [0.15, 23.15]]) b.box(0.3, H + 0.3, 0.3, STEEL, x, (H + 0.3) / 2, z);
      for (const [x, z] of [[-8.2, 16.8], [-5.8, 16.8], [-8.2, 19.2], [-5.8, 19.2]]) b.box(0.25, 5, 0.25, STEEL, x, H + 0.3 + 2.5, z);
      for (const y of [6.3, 8.6]) { b.box(2.6, 0.12, 0.12, STEEL, -7, y, 16.8); b.box(2.6, 0.12, 0.12, STEEL, -7, y, 19.2); b.box(0.12, 0.12, 2.6, STEEL, -8.2, y, 18); b.box(0.12, 0.12, 2.6, STEEL, -5.8, y, 18); }
      const lamp = new THREE.PointLight(0xe8f4ff, 0.8, 14); lamp.position.set(-6, H - 0.4, 18);
      const g = new THREE.Group(); g.add(lamp);
      const gl = new MB(); gl.box(3, 0.05, 0.3, 0xf0f6ff, -6, H - 0.03, 18);
      part(2, b, { g, glow: gl, cols: [[-12, 0, 13, -11.7, H, 23], [-12, 0, 13, -5, H, 13.3], [-3.4, 0, 13, 0, H, 13.3], [-12, 0, 22.7, 0, H, 23], [-0.3, 0, 13, 0, H, 23]] });
      // scaffolding on the south and east walls while it is being built
      const s = new MB();
      for (let x = -12; x <= 0.01; x += 2) for (const z of [23.4, 24.3]) s.cyl(0.04, 0.04, H + 1, 4, 0x9aa0a6, x, (H + 1) / 2, z);
      for (const y of [1.4, 2.8, 4.2]) { s.box(12, 0.05, 1.0, 0x9a7a4a, -6, y, 23.85); s.box(12, 0.04, 0.04, 0xd8a020, -6, y + 0.9, 24.3); }
      for (let z = 13; z <= 23.01; z += 2) for (const x of [0.4, 1.3]) s.cyl(0.04, 0.04, H + 1, 4, 0x9aa0a6, x, (H + 1) / 2, z);
      for (const y of [1.4, 2.8, 4.2]) s.box(1.0, 0.05, 10, 0x9a7a4a, 0.85, y, 18);
      part(2, s, { until: 4 });
    }
    // ---- 3: the radar dish on the roof (it turns) ----
    {
      const b = new MB(); b.cyl(0.5, 0.7, 1.2, 10, 0x9aa0a6, -2.5, H + 0.9, 18.5); b.box(1.4, 0.3, 1.4, 0x7a8086, -2.5, H + 0.45, 18.5);
      const g = new THREE.Group(), dish = new THREE.Group(); dish.position.set(-2.5, H + 1.6, 18.5);
      const bowl = new THREE.SphereGeometry(2.4, 18, 6, 0, Math.PI * 2, 0, 0.8); bowl.rotateX(Math.PI); bowl.translate(0, 2.4, 0);
      const bm = new THREE.Mesh(bowl, new THREE.MeshLambertMaterial({ color: 0xe8e8e4, side: THREE.DoubleSide })); bm.rotation.x = 0.6; bm.castShadow = true;
      const feed = new MB(); feed.cyl(0.05, 0.05, 1.7, 5, 0x5a6066, 0, 1.2, 0); feed.box(0.25, 0.25, 0.25, 0x3a3c40, 0, 2.1, 0);
      const fm = feed.mesh(); fm.rotation.x = 0.6;
      dish.add(bm, fm); g.add(dish); this.m.dish = dish;
      part(3, b, { g });
    }
    // ---- 4: the tower and the lights, the window glass, the console with the big button ----
    {
      const b = new MB(), gl = new MB(), top = 21;
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.box(0.18, top - 8.8, 0.18, STEEL, -7 + sx * 0.7, (8.8 + top) / 2, 18 + sz * 0.7);
      for (let y = 10; y < top; y += 2) { b.box(1.5, 0.08, 0.08, STEEL, -7, y, 17.3); b.box(1.5, 0.08, 0.08, STEEL, -7, y, 18.7); b.box(0.08, 0.08, 1.5, STEEL, -7.7, y, 18); b.box(0.08, 0.08, 1.5, STEEL, -6.3, y, 18); }
      b.box(2.4, 0.2, 2.4, STEEL, -7, 8.8, 18); b.cyl(0.08, 0.08, 3, 6, 0x9aa0a6, -7, top + 1.5, 18);
      // window frame and the console
      for (let z = 14; z <= 22.01; z += 2) b.box(0.34, 2.6, 0.1, 0x3a3c40, -11.85, 2.3, z);
      b.box(1.4, 0.9, 2.4, 0x4a525a, -10.2, F + 0.45, 18); b.box(1.5, 0.1, 2.5, 0x2f363c, -10.2, F + 0.95, 18);
      b.cyl(0.42, 0.42, 0.06, 16, 0xf2b705, this.BUTTON.x, F + 1.03, this.BUTTON.z);
      for (const dz of [-0.9, 0.9]) b.box(0.5, 0.35, 0.06, 0x1a1a1a, -10.5, F + 1.2, 18 + dz);
      for (const z of [13.32, 22.68]) b.box(3.2, 1.6, 0.06, 0x1a1a1a, -6, 2.2, z);
      // glowing parts: coils on the mast, screens, the roof edge
      const g = new THREE.Group();
      this.m.coil = new THREE.MeshBasicMaterial({ color: 0x7ff4ff });
      for (const y of [12, 15.5, 19]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.12, 6, 18), this.m.coil); ring.rotation.x = Math.PI / 2; ring.position.set(-7, y, 18); g.add(ring); }
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8), this.m.coil); orb.position.set(-7, top + 0.4, 18); g.add(orb);
      this.m.beacon = new THREE.MeshBasicMaterial({ color: 0xff2020 });
      const bc = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), this.m.beacon); bc.position.set(-7, top + 3.1, 18); g.add(bc);
      for (const dz of [-0.9, 0.9]) gl.box(0.42, 0.28, 0.02, 0x40ff80, -10.5, F + 1.2, 18 + dz - 0.04 * Math.sign(dz));
      for (const z of [13.36, 22.64]) gl.box(3.0, 1.4, 0.02, 0x3fa0ff, -6, 2.2, z);
      gl.box(12.4, 0.08, 0.08, 0x9ff4ff, -6, H + 0.32, 12.78); gl.box(12.4, 0.08, 0.08, 0x9ff4ff, -6, H + 0.32, 23.22);
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(8, 2.6), M.matGlass); glass.rotation.y = Math.PI / 2; glass.position.set(-11.85, 2.3, 18); g.add(glass);
      // the big red button
      this.m.btnMat = new THREE.MeshBasicMaterial({ color: 0xd01818 });
      const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.16, 16), this.m.btnMat); this.m.btnY = F + 1.13; btn.position.set(this.BUTTON.x, this.m.btnY, this.BUTTON.z); g.add(btn); this.m.btn = btn;
      part(4, b, { g, glow: gl, cols: [[-10.9, 0, 16.8, -9.5, F + 1.0, 19.2]] });
      const sg = RX.sign(['WEATHER CONTROL', 'ONLINE'], 2.0, '#1a3a5a', '#9ff4ff', true); sg.position.set(-6, 3.0, 12.98); sg.rotation.y = Math.PI; g.add(sg);
    }
    // ---- the trucks and the soldiers (reactor update moves them) ----
    const tg = this.truckGeo();
    this.TRUCKS.forEach(([x, z]) => {
      const t = new THREE.Mesh(tg, M.mat); t.castShadow = true; t.visible = false; W.scene.add(t);
      col(x - 1.25, 0, z - 3.4, x + 1.25, 2.9, z + 3.4); const c = W.colliders[W.colliders.length - 1]; c.dead = true;
      t.userData.cols = [c]; this.trucks.push(t);
    });
    for (let i = 0; i < this.POSTS.length; i++) { const s = this.soldier(); s.visible = false; W.scene.add(s); this.soldiers.push(s); }
    this.shown = -1; this.driveT = -1; this.walkT = -1;
  },
  truckGeo() {
    const b = new MB(), A = COL.army;
    b.box(2.2, 0.4, 6.6, 0x2a2e24, 0, 0.8, 0);
    b.box(2.0, 0.8, 1.0, A, 0, 1.4, 2.8); b.box(2.3, 1.7, 1.6, A, 0, 1.85, 1.55); b.box(2.0, 0.7, 0.05, 0x88b8d0, 0, 2.25, 2.37);
    for (const sx of [-1, 1]) { b.box(0.05, 0.55, 0.9, 0x88b8d0, sx * 1.16, 2.25, 1.6); b.box(0.04, 0.4, 0.4, 0xf2f2ea, sx * 1.17, 1.6, 1.4); }
    b.box(2.4, 0.15, 4.3, 0x3d4430, 0, 1.08, -1.25); b.box(2.4, 1.5, 4.1, OLIVE_TARP, 0, 1.9, -1.3); b.box(2.0, 0.35, 4.1, OLIVE_TARP, 0, 2.8, -1.3);
    b.box(2.3, 0.25, 0.2, 0x222222, 0, 0.75, 3.35); for (const sx of [-0.75, 0.75]) b.box(0.3, 0.2, 0.05, 0xfff4c0, sx, 1.45, 3.31);
    for (const z of [2.4, -0.9, -2.3]) for (const sx of [-1, 1]) b.cyl(0.5, 0.5, 0.35, 12, 0x1a1a1a, sx * 1.1, 0.5, z, 0, 0, Math.PI / 2);
    return b.geo();
  },
  soldier() {
    const g = new THREE.Group(), b = new MB(), A = COL.army, D = 0x4a5236;
    b.box(0.5, 0.6, 0.28, A, 0, 1.2, 0); b.box(0.52, 0.1, 0.3, 0x3a3a2a, 0, 0.94, 0); b.box(0.2, 0.25, 0.06, 0x3a3a2a, 0.12, 1.25, 0.15);
    b.box(0.34, 0.34, 0.32, COL.skin, 0, 1.72, 0);
    b.box(0.05, 0.05, 0.02, 0x222222, -0.08, 1.75, 0.165); b.box(0.05, 0.05, 0.02, 0x222222, 0.08, 1.75, 0.165);
    b.sph(0.23, 10, 6, D, 0, 1.88, 0, 1, 0.65, 1.05); b.cyl(0.26, 0.26, 0.03, 10, D, 0, 1.84, 0);
    const bm = new THREE.Mesh(b.geo(), M.mat); bm.castShadow = true; g.add(bm);
    const limb = (w, h, c, x, y) => { const l = new MB(); l.box(w, h, w, c, 0, -h / 2, 0); const m = new THREE.Mesh(l.geo(), M.mat); m.position.set(x, y, 0); m.castShadow = true; g.add(m); return m; };
    g.userData.legs = [limb(0.2, 0.85, D, -0.13, 0.85), limb(0.2, 0.85, D, 0.13, 0.85)];
    g.userData.arms = [limb(0.15, 0.6, A, -0.33, 1.48), limb(0.15, 0.6, A, 0.33, 1.48)];
    return g;
  },
};
const OLIVE_TARP = 0x5a6240;
