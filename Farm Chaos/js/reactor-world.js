// reactor-world.js — builds the Chaos Reactor plant (design.md §5): the fence and gate, the
// breakable buildings (reactor hall, control room, turbine hall, cooling tower, fuel store, staff
// house) and the station models that reactor.js moves and lights.
// Every building is a W.Building whose upper pieces list what holds them up (sup), so knocking
// out a ground floor brings down what stands on it.
'use strict';

const STEEL_PIPE = 0x8a9096;
Object.assign(RX, {
  // world positions the simulation and the interactables use
  HALL: { x: 0, z: -12 },
  POOL: { x0: -3.5, x1: 3.5, z0: -15.5, z1: -8.5 },
  SLOTS: [[-3.25, -12], [0, -15.25], [3.25, -12], [0, -8.75]], // on the middle of the pool rim
  LEVER: { x: -4.5, z: -5.75 },
  PUMPS: [[6.2, -16], [6.2, -8]],
  VALVE: { x: -4.5, z: -18.3 },
  VENT: { x: -4.5, y: 12.4, z: -18.2 },
  TURB: { x: 19.2, z: -12.5 },
  FUSE: { x: 14.3, z: -16.8 },
  CTRL: { x: -18, z: -26 },
  SCRAM: { x: -15, z: -27.6 },
  RACK: { x: -4, z: -34.3 },
  HATCH: { x: 13.5, z: -31 },
  PC: { x: -20.3, z: 15.1 },
  TOWER: { x: 20, z: 13 },
  // the pipes that leak and burst: [x1, y, z1, x2, z2]
  PIPES: [[8, 3.2, -16.5, 14, -16.5], [8, 3.2, -7.5, 14, -7.5], [20, 3.6, -6, 20, 7.3], [5, 3.6, -5, 5, 9]],
  PYLON: { x: 28.5, z: -24 },
  // ---- for the event walkers (the intern, cable rats) ----
  // each building's door: [outside, inside]
  DOORS: { hall: [[-10.5, -12], [-6.5, -12]], turb: [[12, -12], [14.9, -12]], ctrl: [[-18, -20.3], [-18, -23.9]] },
  // stations: the building and the walk from its door to the station (around the pool in the hall)
  SPOTS: {
    lever: { b: 'hall', path: [[-5.6, -7.2], [-4.5, -6.9]] },
    valve: { b: 'hall', path: [[-5.6, -17], [-4.5, -17.4]] },
    pump0: { b: 'hall', path: [[-5.6, -17], [5, -17.2], [5.1, -16]] },
    pump1: { b: 'hall', path: [[-5.6, -7.2], [5, -7], [5.1, -8]] },
    fuse: { b: 'turb', path: [[14.9, -16.2]] },
    turb: { b: 'turb', path: [[14.9, -13.4]] },
    scram: { b: 'ctrl', path: [[-16.2, -26.6]] },
    desk: { b: 'ctrl', path: [[-18.6, -27.2]] },
  },
  // yard waypoints between two doors that would otherwise walk through a building ('gate' = outside the gate)
  HOPS: { 'gate>turb': [[-10.5, -2.5], [10.5, -2.5]], 'hall>turb': [[-10.5, -2.5], [10.5, -2.5]], 'ctrl>turb': [[-12, -21.5], [10.5, -21.5]] },
  // what cable rats chew (reactor.js ratChewed)
  CABLES: [{ id: 'fuse', spot: 'fuse', name: 'the fuse box cable' }, { id: 'pump0', spot: 'pump0', name: 'coolant pump 1\'s cable' }, { id: 'pump1', spot: 'pump1', name: 'coolant pump 2\'s cable' },
    { id: 'turb', spot: 'turb', name: 'the turbine\'s control cable' }, { id: 'desk', spot: 'desk', name: 'the gauge wall\'s data cable' }, { id: 'lever', spot: 'lever', name: 'the control rod motor cable' }],
  // where a radioactive leak can start (in the open, next to a building)
  LEAKS: [[-9.8, -15], [11, -31.6], [-4, -29.4], [8.8, -4.4], [20, -4.2], [-12, 2]],
  // the tour the tax man and the safety inspector walk (in through the gate and out again)
  TOUR: [[-42, -12], [-12, -12], [-12, -29.5], [8, -28], [10, -2], [-12, 4], [-14, -12], [-42, -12]],
  // ---- where the plant's upgrades show up (core.js RX_UPGRADES, buildUpgrades below) ----
  ROD_MASTS: [[-12, -36], [29.5, -10], [13.5, 21], [-31, 2]], // lightning rods (the tips are 14 m up)
  TURRET: { x: -2, z: 6 },                                     // anti-alien laser
  BUNKER: { x: -15.5, z: 12 },                                 // bunker hatch east of the staff house
  BUNKER_EXIT: { x: -15.5, z: 10.3 },
  GEN: { x: 18, z: -20.6 },                                    // backup generator (Plant Upgrade III)
  SPARE: { x: 27.5, z: -3 },                                   // spare turbine

  buildWorld() {
    const { X0, X1, Z0, Z1 } = this, cx = (X0 + X1) / 2, cz = (Z0 + Z1) / 2, nb0 = W.buildings.length;
    const s = new MB(), glow = new MB();
    const col = (x0, y0, z0, x1, y1, z1) => W.colliders.push({ min: { x: x0, y: y0, z: z0 }, max: { x: x1, y: y1, z: z1 } });
    this._col = col; this._s = s; this._glow = glow; this.m = {};
    const STEEL = 0x8a9096;

    // ---- concrete yard with expansion joints and a painted lane from the gate to the reactor hall ----
    s.box(X1 - X0, 0.04, Z1 - Z0, 0x9b9d9f, cx, 0.02, cz);
    for (let x = X0 + 6; x < X1; x += 6) s.box(0.06, 0.045, Z1 - Z0, 0x7f8183, x, 0.023, cz);
    for (let z = Z0 + 6; z < Z1; z += 6) s.box(X1 - X0, 0.045, 0.06, 0x7f8183, cx, 0.023, z);
    for (const z of [-13.6, -10.4]) s.box(28, 0.05, 0.18, 0xe8c547, X0 + 14, 0.026, z);
    for (let i = 0; i < 6; i++) s.box(0.5, 0.05, 2.6, 0xf2f2f2, -13 + i * 0.9, 0.027, -12);

    // ---- chain-link fence with a gap for the gate ----
    const links = [];
    const fence = (x1, z1, x2, z2) => {
      const len = Math.hypot(x2 - x1, z2 - z1), ry = -Math.atan2(z2 - z1, x2 - x1), n = Math.max(1, Math.round(len / 3));
      const mx = (x1 + x2) / 2, mz = (z1 + z2) / 2;
      for (let i = 0; i <= n; i++) {
        const x = x1 + (x2 - x1) * i / n, z = z1 + (z2 - z1) * i / n;
        s.cyl(0.05, 0.05, 2.7, 6, STEEL, x, 1.35, z);
        s.box(0.04, 0.45, 0.04, STEEL, x, 2.85, z, 0, ry, 0.5); // barbed-wire arm
      }
      s.box(len, 0.05, 0.05, STEEL, mx, 2.5, mz, 0, ry, 0);
      s.box(len, 0.04, 0.04, STEEL, mx, 0.1, mz, 0, ry, 0);
      for (const y of [2.8, 3.0]) s.box(len, 0.02, 0.02, 0x4a4e52, mx, y, mz, 0, ry, 0);
      links.push([len, mx, mz, ry]);
      col(Math.min(x1, x2) - 0.08, 0, Math.min(z1, z2) - 0.08, Math.max(x1, x2) + 0.08, 3, Math.max(z1, z2) + 0.08);
    };
    fence(X0, Z0, X1, Z0); fence(X0, Z1, X1, Z1); fence(X1, Z0, X1, Z1);
    fence(X0, Z0, X0, this.GATE[0]); fence(X0, this.GATE[1], X0, Z1);
    const fm = new THREE.MeshLambertMaterial({ map: this.chainTexture(), transparent: true, alphaTest: 0.35, side: THREE.DoubleSide });
    for (const [len, mx, mz, ry] of links) {
      const g = new THREE.PlaneGeometry(len, 2.35), uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * len / 1.2, uv.getY(i) * 2.35 / 1.2);
      const m = new THREE.Mesh(g, fm); m.position.set(mx, 1.3, mz); m.rotation.y = ry; W.scene.add(m);
    }
    // the gate: two leaves swung open inwards, a boom barrier and a guard booth
    for (const [z, a] of [[this.GATE[0], 1.3], [this.GATE[1], -1.3]]) {
      const dx = Math.sin(a), dz = Math.cos(a), gx = X0 + dx * 2, gz = z + dz * 2, ry = -Math.atan2(dz, dx);
      s.box(4, 0.06, 0.06, STEEL, gx, 2.3, gz, 0, ry, 0); s.box(4, 0.06, 0.06, STEEL, gx, 0.2, gz, 0, ry, 0);
      s.box(4.2, 0.05, 0.05, STEEL, gx, 1.25, gz, 0, ry, -0.5);
      s.cyl(0.06, 0.06, 2.3, 6, STEEL, X0 + dx * 4, 1.2, z + dz * 4);
    }
    s.box(0.35, 1.1, 0.35, 0x3a3c40, X0 + 1.2, 0.55, this.GATE[0] - 0.6);
    for (let i = 0; i < 8; i++) s.box(0.12, 0.7, 0.12, i % 2 ? 0xffffff : 0xd8322a, X0 + 1.2, 1.4 + i * 0.68, this.GATE[0] - 0.6);
    col(X0 + 1, 0, this.GATE[0] - 0.8, X0 + 1.4, 1.1, this.GATE[0] - 0.4);
    {
      const bx = X0 + 3, bz = this.GATE[0] - 4;
      s.box(2.2, 2.4, 2.2, 0xe9e7e1, bx, 1.2, bz); s.box(2.24, 0.7, 2.24, COL.glass, bx, 1.6, bz);
      s.box(2.5, 0.15, 2.5, 0x5a5e62, bx, 2.48, bz); s.box(0.8, 1.9, 0.05, 0x5a6a7a, bx, 0.95, bz + 1.11);
      col(bx - 1.1, 0, bz - 1.1, bx + 1.1, 2.55, bz + 1.1);
    }

    // ---- the plant ----
    this.buildHall(); this.buildControl(); this.buildTurbine(); this.buildTower();
    this.buildFuelStore(); this.buildWaste(); this.buildHouse(); this.buildPipes(); this.buildUpgrades();
    END.build(col); // the army's trucks, tent and the weather control centre (hidden until the ending, ending.js)

    // ---- floodlight masts in the corners (the lamps glow) ----
    for (const [x, z, a] of [[X0 + 1.5, Z0 + 1.5, 0.785], [X1 - 1.5, Z0 + 1.5, -0.785], [X0 + 1.5, Z1 - 1.5, 2.356], [X1 - 1.5, Z1 - 1.5, -2.356]]) {
      s.cyl(0.12, 0.18, 12, 6, STEEL, x, 6, z); s.box(1.6, 0.12, 0.12, STEEL, x, 12, z, 0, a, 0);
      for (const o of [-0.55, 0.55]) { const lx = x + Math.cos(a) * o, lz = z - Math.sin(a) * o; s.box(0.5, 0.4, 0.25, 0x3a3c40, lx, 11.7, lz, 0, a, 0); glow.box(0.42, 0.32, 0.05, 0xfff4d0, lx + Math.sin(a) * 0.14, 11.7, lz + Math.cos(a) * 0.14, 0, a, 0); }
    }
    // ---- alarm beacons on poles by the doors (reactor.js colours and spins them) ----
    this.m.beaconMat = new THREE.MeshBasicMaterial({ color: 0x334033 });
    this.m.beacons = [];
    for (const [x, z] of [[-9.4, -16.2], [-13.2, -21.8], [12.8, -9.6]]) {
      s.cyl(0.07, 0.07, 3.6, 6, STEEL, x, 1.8, z); s.cyl(0.2, 0.2, 0.12, 8, 0x3a3c40, x, 3.62, z);
      const b = new THREE.Group(); b.position.set(x, 3.68, z);
      const dome = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.3, 10), this.m.beaconMat); dome.position.y = 0.15; b.add(dome);
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.04), this.m.beaconMat); fin.position.y = 0.2; b.add(fin);
      W.scene.add(b); this.m.beacons.push(b);
    }
    // ---- a transformer and a power pylon carrying the power out ----
    {
      const tx = 26.5, tz = -16;
      s.box(2.2, 2.2, 1.6, 0x6f7a62, tx, 1.1, tz); for (let i = 0; i < 7; i++) s.box(0.06, 1.8, 1.8, 0x5c6651, tx - 0.9 + i * 0.3, 1.1, tz);
      for (let i = 0; i < 3; i++) { s.cyl(0.08, 0.12, 0.6, 6, 0x8a5a3a, tx - 0.6 + i * 0.6, 2.5, tz); s.cyl(0.03, 0.03, 0.4, 4, 0x333333, tx - 0.6 + i * 0.6, 2.95, tz); }
      col(tx - 1.2, 0, tz - 0.95, tx + 1.2, 2.3, tz + 0.95);
      const px = 28.5, pz = -24, PH = 14;
      // four legs leaning in (wide at the bottom), cross braces, two cross-arms with insulators
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) s.box(0.14, PH + 0.3, 0.14, 0x7a8086, px + sx * 0.84, PH / 2, pz + sz * 0.84, -sz * 0.075, 0, sx * 0.075);
      for (let y = 2; y < PH; y += 2.5) {
        const hw = 0.84 + (PH / 2 - y) * 0.075, w = hw * 2;
        s.box(w, 0.08, 0.08, 0x7a8086, px, y, pz - hw); s.box(w, 0.08, 0.08, 0x7a8086, px, y, pz + hw); s.box(0.08, 0.08, w, 0x7a8086, px - hw, y, pz); s.box(0.08, 0.08, w, 0x7a8086, px + hw, y, pz);
      }
      for (const [y, w] of [[PH - 3, 6], [PH - 0.5, 4.5]]) { s.box(0.15, 0.15, w, 0x7a8086, px, y, pz); for (const o of [-w / 2, w / 2]) s.cyl(0.07, 0.07, 0.5, 6, 0xc9d2d8, px, y - 0.3, pz + o); }
      col(px - 1.3, 0, pz - 1.3, px + 1.3, PH, pz + 1.3);
    }

    W.scene.add(s.mesh());
    W.scene.add(glow.mesh(M.matGlow, false));
    // signs: the name at the gate, a name board at each building, radiation warnings on the fence
    const gs = this.sign(['CHAOS REACTOR', 'NUCLEAR POWER PLANT'], 4.2, '#f2b705', '#1a1a1a'); gs.position.set(X0 - 3, 0, this.GATE[0] - 3); gs.rotation.y = -Math.PI / 2; W.scene.add(gs);
    for (const [txt, x, z, ry] of [[['REACTOR 1', 'authorised staff only'], -10.2, -17.2, -Math.PI / 2], [['CONTROL ROOM', ''], -21.2, -21.2, 0], [['TURBINE HALL', ''], 12.6, -19.6, -Math.PI / 2],
      [['FRESH FUEL', 'take a rod here'], 1.6, -29.4, 0], [['☢ WASTE', 'spent rods in the hatch'], 11.2, -28.6, 0], [['STAFF HOUSE', 'beds · shop'], -18.4, 6.4, Math.PI]]) {
      const g = this.sign(txt.filter(Boolean), 2.2, '#2f6fb0', '#ffffff'); g.position.set(x, 0, z); g.rotation.y = ry; W.scene.add(g);
    }
    for (const [x, z, ry] of [[X0 - 0.06, -24, -Math.PI / 2], [X0 - 0.06, 4, -Math.PI / 2], [cx, Z0 - 0.06, Math.PI], [cx, Z1 + 0.06, 0]]) {
      const w = this.sign(['☢ RADIATION AREA', 'KEEP OUT'], 1.5, '#f6d32d', '#1a1a1a', true); w.position.set(x, 1.1, z); w.rotation.y = ry; W.scene.add(w);
    }
    this._s = this._glow = null;
    // the plant's buildings break into big, dangerous pieces (fx.js gibPiece)
    for (const b of W.buildings.slice(nb0)) b.big = true;
    return { spawn: new V3(X0 + 5, 0, (this.GATE[0] + this.GATE[1]) / 2), spawnYaw: -Math.PI / 2, bed: this.bedPos };
  },

  // ---------------- building helpers (coordinates are local to the building) ----------------
  // one wall panel from (x1,z1) to (x2,z2) between heights y0 and y1
  panel(B, x1, z1, x2, z2, y0, y1, c, o = {}) {
    const len = Math.hypot(x2 - x1, z2 - z1), ry = -Math.atan2(z2 - z1, x2 - x1), th = o.th || 0.4;
    const mx = (x1 + x2) / 2, mz = (z1 + z2) / 2, dx = (x2 - x1) / len, dz = (z2 - z1) / len;
    const b = new MB(); b.box(len, y1 - y0, th, c, mx, (y0 + y1) / 2, mz, 0, ry, 0);
    if (o.band) b.box(len + 0.02, 0.3, th + 0.04, o.band, mx, o.bandY !== undefined ? o.bandY : y0 + 0.15, mz, 0, ry, 0);
    if (o.deco) o.deco(b, { mx, mz, ry, len, dx, dz, y0, y1, th });
    return B.piece(b, { solid: o.solid !== false, color: c, sup: o.sup || [] });
  },
  // a wall split into n panels; o.sups[i] = what holds up panel i
  wall(B, x1, z1, x2, z2, y0, y1, n, c, o = {}) {
    const out = [];
    for (let i = 0; i < n; i++) out.push(this.panel(B, x1 + (x2 - x1) * i / n, z1 + (z2 - z1) * i / n, x1 + (x2 - x1) * (i + 1) / n, z1 + (z2 - z1) * (i + 1) / n, y0, y1, c, Object.assign({}, o, { sup: o.sups ? o.sups[i] : o.sup })));
    return out;
  },
  // a flat roof slab resting on the pieces in sup
  slab(B, x0, z0, x1, z1, y, c, sup, o = {}) {
    const th = o.th || 0.35, b = new MB(); b.box(x1 - x0, th, z1 - z0, c, (x0 + x1) / 2, y + th / 2, (z0 + z1) / 2);
    if (o.deco) o.deco(b, y + th);
    return B.piece(b, { roof: true, color: c, sup });
  },
  // decorations for panels
  windows(n, y, w = 1.1, h = 1.0) {
    return (b, p) => {
      for (let i = 0; i < n; i++) {
        const o = -p.len / 2 + (i + 0.5) * p.len / n, x = p.mx + p.dx * o, z = p.mz + p.dz * o;
        b.box(w, h, p.th + 0.06, COL.glass, x, y, z, 0, p.ry, 0);
        b.box(w + 0.16, 0.1, p.th + 0.12, 0x6f7378, x, y - h / 2 - 0.05, z, 0, p.ry, 0);
        b.box(0.06, h, p.th + 0.08, 0x6f7378, x, y, z, 0, p.ry, 0);
      }
    };
  },
  hazard(n) {
    return (b, p) => {
      for (let i = 0; i < n; i++) { const o = -p.len / 2 + (i + 0.5) * p.len / n; b.box(p.len / n, p.y1 - p.y0, p.th + 0.04, i % 2 ? 0x1a1a1a : 0xf2b705, p.mx + p.dx * o, (p.y0 + p.y1) / 2, p.mz + p.dz * o, 0, p.ry, 0); }
    };
  },
  ribs(color) {
    return (b, p) => { for (let o = -p.len / 2 + 0.3; o < p.len / 2; o += 0.6) b.box(0.1, p.y1 - p.y0, p.th + 0.08, color, p.mx + p.dx * o, (p.y0 + p.y1) / 2, p.mz + p.dz * o, 0, p.ry, 0); };
  },

  // ---------------- the reactor hall: walls two storeys high, roof slabs, a dome ----------------
  buildHall() {
    const H = this.HALL, s = this._s, glow = this._glow, col = this._col;
    const B = new W.Building(W.buildings.length, 'Reactor hall', H.x, H.z);
    const C = 0xc9cac5, C2 = 0xbcbdb7, BAND = 0x6f7378, th = 0.5, o = { th, band: BAND }, ou = { th, band: 0x8a8e93, bandY: 8.75 };
    const lo = { n: this.wall(B, -8, -7, 8, -7, 0, 4.5, 4, C, o), s: this.wall(B, -8, 7, 8, 7, 0, 4.5, 4, C, o), e: this.wall(B, 8, -7, 8, 7, 0, 4.5, 4, C, o) };
    // the west wall has the door (3 m wide) facing the gate
    const w0 = this.panel(B, -8, -7, -8, -4.25, 0, 4.5, C, o), w1 = this.panel(B, -8, -4.25, -8, -1.5, 0, 4.5, C, o);
    const w2 = this.panel(B, -8, 1.5, -8, 4.25, 0, 4.5, C, o), w3 = this.panel(B, -8, 4.25, -8, 7, 0, 4.5, C, o);
    const lint = this.panel(B, -8, -1.5, -8, 1.5, 3.6, 4.5, 0xf2b705, { th, sup: [w1, w2], deco: this.hazard(6) });
    const up = {
      n: this.wall(B, -8, -7, 8, -7, 4.5, 9, 4, C2, Object.assign({ sups: lo.n.map(p => [p]) }, ou)),
      s: this.wall(B, -8, 7, 8, 7, 4.5, 9, 4, C2, Object.assign({ sups: lo.s.map(p => [p]) }, ou)),
      e: this.wall(B, 8, -7, 8, 7, 4.5, 9, 4, C2, Object.assign({ sups: lo.e.map(p => [p]) }, ou)),
      w: this.wall(B, -8, -7, -8, 7, 4.5, 9, 4, C2, Object.assign({ sups: [[w0, w1], [w1, lint], [lint, w2], [w2, w3]] }, ou)),
    };
    // roof: 4 × 2 slabs, each resting on the upper wall under its edge
    const slabs = [];
    for (let ci = 0; ci < 4; ci++) for (let ri = 0; ri < 2; ri++) {
      const sup = [ri ? up.s[ci] : up.n[ci]];
      if (ci === 0) sup.push(up.w[ri * 2 + 1]);
      if (ci === 3) sup.push(up.e[ri * 2 + 1]);
      slabs[ci * 2 + ri] = this.slab(B, -8.2 + 4.1 * ci, ri ? 0 : -7.2, -4.1 + 4.1 * ci, ri ? 7.2 : 0, 9, 0x8d9096, sup,
        { deco: (b, y) => { b.box(0.8, 0.5, 0.8, 0x6f7378, -6.1 + 4.1 * ci, y + 0.25, ri ? 4.5 : -4.5); } });
    }
    // the containment dome rests on the four middle slabs
    {
      const b = new MB();
      b.cyl(4.6, 4.6, 1.4, 22, 0xd4d5d0, 0, 10.05, 0);
      b.add(new THREE.SphereGeometry(4.6, 22, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0xe2e3de, 0, 10.75, 0, 0, 0, 0, 1, 0.75, 1);
      b.cyl(4.7, 4.7, 0.16, 22, 0x8a8e93, 0, 10.75, 0); b.cyl(0.5, 0.5, 0.5, 10, 0x8a8e93, 0, 14.3, 0);
      B.piece(b, { color: 0xd4d5d0, sup: [slabs[2], slabs[3], slabs[4], slabs[5]] });
    }
    // the steam vent stack the valve blows through
    { const b = new MB(); b.cyl(0.35, 0.35, 3, 10, 0x9aa0a6, -4.5, 10.85, -6.2); b.cyl(0.42, 0.42, 0.2, 10, 0x6f7378, -4.5, 12.3, -6.2); B.piece(b, { color: 0x9aa0a6, sup: [slabs[0]] }); }
    B.finish();
    this.hall = B;

    // ---- inside (not breakable): floor, the pool, the core and the stations ----
    const X = H.x, Z = H.z, P = this.POOL;
    s.box(15.5, 0.05, 13.5, 0x767a7e, X, 0.045, Z);
    for (const [w, d, x, z] of [[8.6, 0.25, X, P.z0 - 0.55], [8.6, 0.25, X, P.z1 + 0.55], [0.25, 8.6, P.x0 - 0.55, Z], [0.25, 8.6, P.x1 + 0.55, Z]]) s.box(w, 0.055, d, 0xf2b705, x, 0.05, z);
    // pool rim, pool floor, the core vessel
    const RIM = 0xa9adb2;
    for (const [x0, z0, x1, z1] of [[P.x0, P.z0, P.x1, P.z0 + 0.5], [P.x0, P.z1 - 0.5, P.x1, P.z1], [P.x0, P.z0 + 0.5, P.x0 + 0.5, P.z1 - 0.5], [P.x1 - 0.5, P.z0 + 0.5, P.x1, P.z1 - 0.5]]) {
      s.box(x1 - x0, 1.0, z1 - z0, RIM, (x0 + x1) / 2, 0.5, (z0 + z1) / 2); s.box(x1 - x0 + 0.02, 0.06, z1 - z0 + 0.02, 0xd8b020, (x0 + x1) / 2, 1.0, (z0 + z1) / 2);
      col(x0, 0, z0, x1, 1.0, z1);
    }
    s.box(6, 0.06, 6, 0x0a3050, X, 0.06, Z);
    s.cyl(1.35, 1.45, 0.95, 18, 0x4a5560, X, 0.48, Z);
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; s.box(0.14, 0.1, 0.5, 0x2a3036, X + Math.cos(a) * 1.15, 0.97, Z + Math.sin(a) * 1.15, 0, -a, 0); }
    col(X - 1.4, 0, Z - 1.4, X + 1.4, 0.95, Z + 1.4);
    this.m.coreMat = new THREE.MeshBasicMaterial({ color: 0x8fe8ff });
    const core = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.06, 18), this.m.coreMat); core.position.set(X, 0.96, Z); W.scene.add(core);
    this.m.waterMat = new THREE.MeshBasicMaterial({ color: 0x2aa8ff, transparent: true, opacity: 0.78, depthWrite: false });
    const water = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), this.m.waterMat); water.rotation.x = -Math.PI / 2; water.position.set(X, 0.72, Z); W.scene.add(water);
    // the 4 fuel slots: ports on the rim with a rod standing in them
    this.m.slots = this.SLOTS.map(([x, z], i) => {
      s.cyl(0.24, 0.26, 0.32, 10, 0x6f7880, x, 1.16, z); s.cyl(0.29, 0.29, 0.05, 10, 0xf2b705, x, 1.33, z);
      // 1–4 green dots on the rim next to the port tell the slots apart
      const ax = Math.abs(x) > 3 ? 0 : 1, az = 1 - ax;
      for (let k = 0; k <= i; k++) glow.box(0.08, 0.04, 0.08, 0x40ff60, x + ax * (0.45 + k * 0.13), 1.05, z + az * (0.45 + k * 0.13));
      const r = this.rodMesh(); r.position.set(x, 1.0, z); W.scene.add(r); return r;
    });
    // a catwalk over the pool (you can't reach it, it's for the looks)
    for (const [w, d, x, z] of [[9.2, 0.9, X, Z - 4.15], [9.2, 0.9, X, Z + 4.15], [0.9, 7.4, X - 4.15, Z], [0.9, 7.4, X + 4.15, Z]]) {
      s.box(w, 0.08, d, 0x5c636a, x, 5.4, z); s.box(w, 0.05, d, 0xf2b705, x, 6.4, z);
    }
    for (const [x, z] of [[-4.15, -4.15], [4.15, -4.15], [-4.15, 4.15], [4.15, 4.15]]) s.cyl(0.04, 0.04, 3.6, 4, 0x5c636a, X + x, 7.2, Z + z);
    // control-rod console against the south wall: ▼ IN and ▲ OUT buttons, the lever between them
    {
      const L = this.LEVER;
      s.box(2.2, 1.05, 0.7, 0x55606a, L.x, 0.525, L.z + 0.15); s.box(2.24, 0.08, 0.76, 0x3b444c, L.x, 1.07, L.z + 0.1, -0.2, 0, 0);
      s.box(2.2, 0.9, 0.08, 0x3b444c, L.x, 1.6, L.z + 0.47);
      for (const [dx, c] of [[-0.75, 0x3080ff], [0.75, 0x30d050]]) { s.cyl(0.17, 0.17, 0.06, 12, 0x222222, L.x + dx, 1.12, L.z - 0.05); glow.cyl(0.12, 0.12, 0.1, 12, c, L.x + dx, 1.16, L.z - 0.05); }
      for (let i = 0; i < 5; i++) glow.box(0.12, 0.05, 0.03, i < 2 ? 0x40ff60 : i < 4 ? 0xffc020 : 0xff4030, L.x, 1.25 + i * 0.12, L.z + 0.42);
      const lv = new THREE.Group(); lv.position.set(L.x, 1.1, L.z + 0.1);
      const lb = new MB(); lb.box(0.07, 0.8, 0.07, 0x9aa0a6, 0, 0.4, 0); lb.ico(0.09, 1, 0xd8322a, 0, 0.82, 0);
      lv.add(lb.mesh()); W.scene.add(lv); this.m.lever = lv;
      col(L.x - 1.1, 0, L.z - 0.2, L.x + 1.1, 1.1, L.z + 0.5);
      const a = this.sign(['▼ RODS IN', 'cooler'], 0.75, '#1a3a7a', '#ffffff', true); a.position.set(L.x - 0.75, 1.62, L.z + 0.42); a.rotation.y = Math.PI; W.scene.add(a);
      const b2 = this.sign(['▲ RODS OUT', 'more power'], 0.75, '#1a6a2a', '#ffffff', true); b2.position.set(L.x + 0.75, 1.62, L.z + 0.42); b2.rotation.y = Math.PI; W.scene.add(b2);
    }
    // two coolant pumps against the east wall, each with a crank wheel and a charge bar
    this.m.wheels = []; this.m.bars = [];
    for (const [x, z] of this.PUMPS) {
      s.box(2.3, 0.3, 1.4, 0x3b444c, x + 0.4, 0.15, z); s.cyl(0.55, 0.55, 1.6, 14, 0x2f6fb0, x + 0.5, 0.95, z, 0, 0, Math.PI / 2);
      for (const o of [-0.8, 0.8]) s.cyl(0.6, 0.6, 0.1, 14, 0x24578c, x + 0.5 + o, 0.95, z, 0, 0, Math.PI / 2);
      s.cyl(0.2, 0.2, 3.2, 8, STEEL_PIPE, x + 1.35, 2.5, z); s.cyl(0.2, 0.2, 1.4, 8, STEEL_PIPE, x + 1.35, 4.1, z - 0.6, Math.PI / 2, 0, 0);
      const wh = new THREE.Group(); wh.position.set(x - 0.45, 0.95, z);
      const wb = new MB(); wb.tor(0.42, 0.05, 6, 16, 0xd8322a, 0, 0, 0, 0, Math.PI / 2, 0); for (let k = 0; k < 3; k++) wb.box(0.04, 0.84, 0.05, 0xd8322a, 0, 0, 0, k * Math.PI / 3, 0, 0); wb.cyl(0.08, 0.08, 0.2, 8, 0x333333, 0, 0, 0, 0, 0, Math.PI / 2);
      wb.box(0.06, 0.06, 0.3, 0x333333, -0.1, 0.42, 0);
      wh.add(wb.mesh()); W.scene.add(wh); this.m.wheels.push(wh);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.2), new THREE.MeshBasicMaterial({ color: 0x40ff60 })); bar.position.set(x + 0.5, 1.55, z); W.scene.add(bar); this.m.bars.push(bar);
      s.box(0.14, 0.12, 1.26, 0x222222, x + 0.5, 1.52, z);
      col(x - 0.6, 0, z - 0.75, x + 1.6, 1.5, z + 0.75);
    }
    // the steam valve: a big red wheel on the pipe up to the vent stack
    {
      const V = this.VALVE;
      s.cyl(0.22, 0.22, 9, 10, STEEL_PIPE, V.x, 4.5, V.z - 0.1); s.box(0.6, 0.6, 0.5, 0x6f7378, V.x, 1.4, V.z);
      const vw = new THREE.Group(); vw.position.set(V.x, 1.4, V.z + 0.32);
      const vb = new MB(); vb.tor(0.45, 0.06, 6, 18, 0xd8322a, 0, 0, 0); for (let k = 0; k < 3; k++) vb.box(0.05, 0.9, 0.06, 0xd8322a, 0, 0, 0, 0, 0, k * Math.PI / 3); vb.cyl(0.09, 0.09, 0.15, 8, 0x333333, 0, 0, 0, Math.PI / 2, 0, 0);
      vw.add(vb.mesh()); W.scene.add(vw); this.m.valve = vw;
      col(V.x - 0.35, 0, V.z - 0.4, V.x + 0.35, 9, V.z + 0.3);
    }
    // lights: the pool's blue glow and the hall lamp (it turns amber / red in an alarm)
    this.m.poolLight = new THREE.PointLight(0x4fc8ff, 1.3, 16); this.m.poolLight.position.set(X, 2.6, Z); W.scene.add(this.m.poolLight);
    this.m.hallLight = new THREE.PointLight(0xfff4e0, 0.9, 22); this.m.hallLight.position.set(X, 7.6, Z); W.scene.add(this.m.hallLight);
    for (const [x, z] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) { s.cyl(0.03, 0.03, 1.2, 4, 0x333333, X + x, 8.4, Z + z); glow.box(1.2, 0.1, 0.3, 0xfff4d8, X + x, 7.8, Z + z); }
    // bollards by the door
    for (const z of [-13.9, -10.1]) { s.cyl(0.14, 0.14, 1.0, 8, 0xf2b705, -8.9, 0.5, z); col(-9.05, 0, z - 0.15, -8.75, 1.0, z + 0.15); }
  },

  // ---------------- control room: gauge wall, SCRAM button, the phone ----------------
  buildControl() {
    const c = this.CTRL, s = this._s, glow = this._glow, col = this._col;
    const B = new W.Building(W.buildings.length, 'Control room', c.x, c.z);
    const C = 0xe3e1da, th = 0.3, h = 3.6, o = { th, band: 0x6f7378 };
    const n0 = this.panel(B, -4.5, 3.5, -1, 3.5, 0, h, C, Object.assign({ deco: this.windows(2, 1.8) }, o)), n1 = this.panel(B, 1, 3.5, 4.5, 3.5, 0, h, C, Object.assign({ deco: this.windows(2, 1.8) }, o));
    const lint = this.panel(B, -1, 3.5, 1, 3.5, 2.6, h, 0xf2b705, { th, sup: [n0, n1], deco: this.hazard(4) });
    const so = this.wall(B, -4.5, -3.5, 4.5, -3.5, 0, h, 3, C, o);
    this.wall(B, -4.5, -3.5, -4.5, 3.5, 0, h, 2, C, o); this.wall(B, 4.5, -3.5, 4.5, 3.5, 0, h, 2, C, Object.assign({ deco: this.windows(1, 1.8) }, o));
    const RC = 0x6f7378;
    this.slab(B, -4.7, -3.7, -1.5, 3.7, h, RC, [n0, so[0]]);
    this.slab(B, -1.5, -3.7, 1.5, 3.7, h, RC, [lint, so[1]], { deco: (b, y) => { b.box(1.4, 0.6, 1.0, 0x9aa0a6, 0, y + 0.3, -1.5); for (let i = 0; i < 3; i++) b.box(1.3, 0.05, 0.06, 0x5a5e62, 0, y + 0.45, -1.85 + i * 0.35); } });
    this.slab(B, 1.5, -3.7, 4.7, 3.7, h, RC, [n1, so[2]]);
    B.finish();
    this.ctrl = B;
    // the gauge wall: a big screen on a stand (reactor.js draws the gauges into it)
    const X = c.x, Z = c.z;
    s.box(5.0, 2.5, 0.25, 0x2b3036, X, 1.85, Z - 2.95); for (const dx of [-2.2, 2.2]) s.box(0.2, 0.6, 0.6, 0x2b3036, X + dx, 0.3, Z - 2.9);
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256;
    this.m.screenCv = cv; this.m.screenTex = new THREE.CanvasTexture(cv);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 2.3), new THREE.MeshBasicMaterial({ map: this.m.screenTex })); scr.position.set(X, 1.85, Z - 2.81); W.scene.add(scr);
    // desk with keyboards and blinking buttons
    s.box(5.0, 0.8, 0.9, 0x55606a, X, 0.4, Z - 2.0); s.box(5.1, 0.06, 1.0, 0x3b444c, X, 0.82, Z - 2.0);
    for (let i = 0; i < 4; i++) { s.box(0.7, 0.04, 0.25, 0x1a1a1a, X - 1.8 + i * 1.2, 0.87, Z - 1.8); for (let k = 0; k < 4; k++) glow.box(0.06, 0.03, 0.06, [0x40ff60, 0xffc020, 0xff4030, 0x40a0ff][(i + k) % 4], X - 1.95 + i * 1.2 + k * 0.1, 0.87, Z - 2.2); }
    col(X - 2.5, 0, Z - 3.1, X + 2.5, 0.85, Z - 1.55);
    for (const dx of [-1.2, 1.2]) { s.cyl(0.25, 0.25, 0.08, 10, 0x2f3a46, X + dx, 0.5, Z - 1.0); s.cyl(0.04, 0.04, 0.45, 6, 0x333333, X + dx, 0.25, Z - 1.0); s.box(0.5, 0.5, 0.06, 0x2f3a46, X + dx, 0.8, Z - 0.75); }
    // SCRAM: a big red button under a yellow guard
    {
      const S2 = this.SCRAM;
      s.box(0.9, 1.0, 0.9, 0x3b444c, S2.x, 0.5, S2.z); s.cyl(0.34, 0.34, 0.08, 12, 0xf2b705, S2.x, 1.04, S2.z);
      for (let i = 0; i < 4; i++) s.box(0.92, 0.12, 0.02, i % 2 ? 0x1a1a1a : 0xf2b705, S2.x, 0.15 + i * 0.12, S2.z + 0.46);
      this.m.scramMat = new THREE.MeshBasicMaterial({ color: 0xd01818 });
      const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.14, 14), this.m.scramMat); btn.position.set(S2.x, 1.14, S2.z); W.scene.add(btn); this.m.scram = btn;
      const lab = this.sign(['SCRAM', 'emergency stop'], 0.8, '#d01818', '#ffffff', true); lab.position.set(S2.x, 0.72, S2.z + 0.47); W.scene.add(lab);
      col(S2.x - 0.45, 0, S2.z - 0.45, S2.x + 0.45, 1.05, S2.z + 0.45);
    }
    // the phone on the west wall (it is used in the ending)
    s.box(0.12, 0.5, 0.32, 0xc0392b, X - 4.27, 1.5, Z + 1); s.box(0.1, 0.1, 0.4, 0x8e2621, X - 4.18, 1.7, Z + 1); s.cyl(0.015, 0.015, 0.5, 4, 0x222222, X - 4.2, 1.3, Z + 1.18);
    this.m.ctrlLight = new THREE.PointLight(0xe8f4ff, 0.7, 12); this.m.ctrlLight.position.set(X, 3.1, Z); W.scene.add(this.m.ctrlLight);
    glow.box(2.4, 0.06, 0.3, 0xf0f6ff, X, 3.55, Z);
  },

  // ---------------- turbine hall: the turbine, the generator and the fuse box ----------------
  buildTurbine() {
    const s = this._s, glow = this._glow, col = this._col, TX = 19, TZ = -12;
    const B = new W.Building(W.buildings.length, 'Turbine hall', TX, TZ);
    const C = 0x9aa6ae, h = 6, o = { th: 0.3, deco: this.ribs(0x8794a0) };
    this.wall(B, -5, -6, 5, -6, 0, h, 2, C, o); this.wall(B, -5, 6, 5, 6, 0, h, 2, C, o);
    const e = this.wall(B, 5, -6, 5, 6, 0, h, 3, C, o);
    const w0 = this.panel(B, -5, -6, -5, -1.5, 0, h, C, o), w1 = this.panel(B, -5, 1.5, -5, 6, 0, h, C, o);
    const lint = this.panel(B, -5, -1.5, -5, 1.5, 3.6, h, C, Object.assign({ sup: [w0, w1] }, o));
    const RC = 0x7d8890, sky = (b, y) => { b.box(1.2, 0.08, 3.4, COL.glass, 0, y + 0.02, 0); };
    this.slab(B, -5.2, -6.2, 5.2, -2, h, RC, [w0, e[0]], { deco: sky });
    this.slab(B, -5.2, -2, 5.2, 2, h, RC, [lint, e[1]], { deco: sky });
    this.slab(B, -5.2, 2, 5.2, 6.2, h, RC, [w1, e[2]], { deco: sky });
    B.finish();
    this.turb = B;
    // the turbine (shakes when broken) and its spinning shaft
    const T = this.TURB, tg = new MB();
    tg.box(7.5, 0.5, 2.6, 0x5a6066, T.x, 0.25, T.z);
    tg.cyl(1.15, 1.15, 4.0, 16, 0x3d7a5a, T.x - 1.4, 1.75, T.z, 0, 0, Math.PI / 2); tg.cyl(1.45, 1.15, 1.4, 16, 0x356b4f, T.x + 1.3, 1.75, T.z, 0, 0, Math.PI / 2);
    for (const dx of [-3.0, -1.4, 0.2]) tg.cyl(1.2, 1.2, 0.12, 16, 0x2a5a40, T.x + dx, 1.75, T.z, 0, 0, Math.PI / 2);
    tg.box(1.8, 2.3, 2.3, 0xc8a83a, T.x + 3.3, 1.65, T.z); tg.box(1.82, 0.2, 2.32, 0x8a7428, T.x + 3.3, 2.0, T.z);
    for (const dz of [-0.6, 0.6]) tg.cyl(0.2, 0.2, 1.6, 8, STEEL_PIPE, T.x - 2.2, 3.4, T.z + dz);
    this.m.turbine = tg.mesh(); W.scene.add(this.m.turbine);
    const rot = new THREE.Group(); rot.position.set(T.x + 2.2, 1.75, T.z);
    const rb = new MB(); rb.cyl(0.32, 0.32, 0.5, 10, 0x9aa0a6, 0, 0, 0, 0, 0, Math.PI / 2); for (let k = 0; k < 4; k++) rb.box(0.4, 1.3, 0.08, 0xd8b020, 0, 0, 0, k * Math.PI / 4, 0, 0);
    rot.add(rb.mesh()); W.scene.add(rot); this.m.rotor = rot;
    col(T.x - 3.75, 0, T.z - 1.45, T.x + 4.2, 3.0, T.z + 1.45);
    // steam pipes coming in from the wall down into the casing
    for (const z of [-16.5, -7.5]) { s.cyl(0.3, 0.3, 3.2, 10, STEEL_PIPE, 15.6, 3.2, z, 0, 0, Math.PI / 2); s.cyl(0.3, 0.3, Math.abs(z - T.z) - 0.6, 10, STEEL_PIPE, 17.2, 3.4, (z + T.z) / 2 + (z < T.z ? -0.3 : 0.3), Math.PI / 2, 0, 0); }
    // the fuse box on the west wall
    const F = this.FUSE;
    s.box(0.25, 0.9, 0.7, 0x7a8288, F.x, 1.5, F.z); s.box(0.04, 0.8, 0.6, 0x9aa2a8, F.x + 0.14, 1.5, F.z); s.box(0.08, 0.25, 0.06, 0x222222, F.x + 0.2, 1.35, F.z + 0.15);
    s.box(0.05, 2.2, 0.05, 0x333333, F.x + 0.05, 3.0, F.z - 0.2);
    this.m.fuseMat = new THREE.MeshBasicMaterial({ color: 0x30ff50 });
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), this.m.fuseMat); lamp.position.set(F.x + 0.18, 2.05, F.z); W.scene.add(lamp);
    this.m.turbLight = new THREE.PointLight(0xfff4e0, 0.8, 16); this.m.turbLight.position.set(TX, 5.2, TZ); W.scene.add(this.m.turbLight);
    for (const z of [-3, 3]) glow.box(0.3, 0.08, 2.0, 0xfff4d8, TX, 5.9, TZ + z);
  },

  // ---------------- cooling tower: 3 bands × 4 quarters; each band rests on the one below ----------------
  buildTower() {
    const T = this.TOWER, B = new W.Building(W.buildings.length, 'Cooling tower', T.x, T.z);
    const r = y => y < 14 ? 4.3 + 2.7 * ((y - 14) / 14) ** 2 : 4.3 + 0.9 * ((y - 14) / 8) ** 2;
    const C = 0xd8d6cf, CI = 0x8a8880, idx = [];
    [[1.5, 8], [8, 15], [15, 22]].forEach(([y0, y1], k) => {
      for (let q = 0; q < 4; q++) {
        const outer = [], inner = [];
        for (let i = 0; i <= 6; i++) { const y = y0 + (y1 - y0) * i / 6; outer.push(new THREE.Vector2(r(y), y)); }
        for (let i = 6; i >= 0; i--) { const y = y0 + (y1 - y0) * i / 6; inner.push(new THREE.Vector2(r(y) - 0.3, y)); }
        const b = new MB(), a0 = q * Math.PI / 2;
        b.add(new THREE.LatheGeometry(outer, 7, a0, Math.PI / 2), C);
        b.add(new THREE.LatheGeometry(inner, 7, a0, Math.PI / 2), CI);
        if (k === 2) for (let j = 0; j < 4; j++) { const a = a0 + (j + 0.5) * Math.PI / 8; b.box(0.5, 0.4, 0.5, 0xb3322b, Math.sin(a) * r(21), 20.8, Math.cos(a) * r(21), 0, a, 0); }
        if (k === 0) for (let j = 0; j < 3; j++) { const a = a0 + (j + 0.5) * Math.PI / 6, rr = r(0.75) + 0.1; b.box(0.4, 1.6, 0.4, 0xb8b6af, Math.sin(a) * rr, 0.75, Math.cos(a) * rr, 0, a, 0); }
        idx.push(B.piece(b, { solid: k === 0, color: C, sup: k ? [idx[(k - 1) * 4 + q]] : [] }));
      }
    });
    B.finish();
    this.tower = B;
    // the water basin inside
    this._s.cyl(6.6, 6.6, 0.2, 20, 0x3a5a6a, T.x, 0.1, T.z);
  },

  // ---------------- fuel store: an open shed with the rack of fresh rods ----------------
  buildFuelStore() {
    const s = this._s, col = this._col, FX0 = -4, FZ0 = -33;
    const B = new W.Building(W.buildings.length, 'Fuel store', FX0, FZ0);
    const C = 0x7d8f9c, h = 3.4, o = { th: 0.3, deco: this.ribs(0x6d7f8c) };
    const back = this.wall(B, -4.5, -2.5, 4.5, -2.5, 0, h, 3, C, o);
    const sl = this.panel(B, -4.5, -2.5, -4.5, 2.5, 0, h, C, o), sr = this.panel(B, 4.5, -2.5, 4.5, 2.5, 0, h, C, o);
    const post = x => { const b = new MB(); b.box(0.25, h, 0.25, 0xf2b705, x, h / 2, 2.35); return B.piece(b, { solid: true, color: 0xf2b705 }); };
    const pl = post(-4.3), pr = post(4.3);
    const beam = (() => { const b = new MB(); b.box(9, 0.3, 0.3, 0xf2b705, 0, h - 0.15, 2.35); return B.piece(b, { color: 0xf2b705, sup: [pl, pr] }); })();
    const RC = 0x5f6f7a;
    this.slab(B, -4.8, -2.8, -1.5, 2.8, h, RC, [back[0], sl, pl]);
    this.slab(B, -1.5, -2.8, 1.5, 2.8, h, RC, [back[1], beam]);
    this.slab(B, 1.5, -2.8, 4.8, 2.8, h, RC, [back[2], sr, pr]);
    B.finish();
    this.store = B;
    // the rack: 6 rods standing in a frame
    const R = this.RACK;
    s.box(6.6, 0.2, 0.6, 0x55606a, R.x, 0.1, R.z); s.box(6.6, 0.08, 0.6, 0x55606a, R.x, 1.65, R.z);
    for (const dx of [-3.25, 3.25]) s.box(0.1, 1.7, 0.6, 0x55606a, R.x + dx, 0.85, R.z);
    s.box(6.6, 0.06, 0.06, 0xf2b705, R.x, 1.1, R.z + 0.3);
    this.m.rack = [];
    for (let i = 0; i < this.RACK_MAX; i++) { const r = this.rodMesh(); r.position.set(R.x - 2.75 + i * 1.1, 0.2, R.z); this.setRod(r, 100); W.scene.add(r); this.m.rack.push(r); }
    col(R.x - 3.3, 0, R.z - 0.35, R.x + 3.3, 1.7, R.z + 0.35);
    // the forklift spot
    for (const [w, d, x, z] of [[3, 0.12, -1.5, -32.4], [3, 0.12, -1.5, -29.6], [0.12, 2.9, -3, -31], [0.12, 2.9, 0, -31]]) s.box(w, 0.05, d, 0xf2b705, x, 0.05, z);
  },

  // ---------------- waste yard: yellow barrels and the disposal hatch ----------------
  buildWaste() {
    const s = this._s, glow = this._glow, col = this._col, Hh = this.HATCH;
    for (const [w, d, x, z] of [[12, 0.3, 18.5, -28.6], [12, 0.3, 18.5, -37.4], [0.3, 9, 12.5, -33], [0.3, 9, 24.5, -33]]) s.box(w, 0.18, d, 0xf2b705, x, 0.09, z);
    s.box(1.8, 0.9, 1.8, 0x9a9c9e, Hh.x, 0.45, Hh.z); s.box(1.4, 0.08, 1.4, 0xf2b705, Hh.x, 0.94, Hh.z);
    for (let k = 0; k < 3; k++) { const a = k * Math.PI * 2 / 3; s.box(0.22, 0.02, 0.4, 0x1a1a1a, Hh.x + Math.sin(a) * 0.3, 0.99, Hh.z + Math.cos(a) * 0.3, 0, a, 0); }
    s.cyl(0.1, 0.1, 0.03, 8, 0x1a1a1a, Hh.x, 0.99, Hh.z);
    col(Hh.x - 0.9, 0, Hh.z - 0.9, Hh.x + 0.9, 0.95, Hh.z + 0.9);
    const barrel = (x, z, lying) => {
      if (lying) { s.cyl(0.42, 0.42, 1.1, 12, 0xe8c21a, x, 0.42, z, 0, 0.6, Math.PI / 2); return; }
      s.cyl(0.42, 0.42, 1.1, 12, 0xe8c21a, x, 0.55, z); for (const y of [0.3, 0.8]) s.cyl(0.43, 0.43, 0.06, 12, 0x2a2a2a, x, y, z); s.cyl(0.38, 0.38, 0.02, 12, 0xc9a616, x, 1.11, z);
    };
    for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) if ((i + j) % 4 !== 3) barrel(17.5 + i * 1.0, -36.4 + j * 1.0, false);
    col(17, 0, -36.9, 22, 1.1, -33.9);
    barrel(19.5, -31.5, true); col(18.9, 0, -32.1, 20.1, 0.85, -30.9);
    glow.cyl(0.9, 0.9, 0.02, 12, 0x6aff3a, 21, 0.03, -31.8);
    barrel(23.2, -30.6, false); col(22.75, 0, -31.05, 23.65, 1.1, -30.15);
  },

  // ---------------- staff house: beds and the shop computer ----------------
  buildHouse() {
    const s = this._s, glow = this._glow, col = this._col, HX = -24, HZ = 12;
    const B = new W.Building(W.buildings.length, 'Staff house', HX, HZ);
    const C = 0xd9d2c0, th = 0.25, h = 3.2, w = 10, d = 8, o = { th, band: 0xa89a7a };
    const sw0 = this.panel(B, -5, -4, -0.7, -4, 0, h, C, Object.assign({ deco: this.windows(1, 1.8) }, o)), sw1 = this.panel(B, 0.7, -4, 5, -4, 0, h, C, Object.assign({ deco: this.windows(1, 1.8) }, o));
    const sl = this.panel(B, -0.7, -4, 0.7, -4, 2.3, h, C, { th, sup: [sw0, sw1] });
    const nw = this.wall(B, -5, 4, 5, 4, 0, h, 2, C, Object.assign({ deco: this.windows(1, 1.8) }, o));
    const ww = this.wall(B, -5, -4, -5, 4, 0, h, 2, C, o), ew = this.wall(B, 5, -4, 5, 4, 0, h, 2, C, Object.assign({ deco: this.windows(1, 1.8) }, o));
    // door, gables and a gable roof (2 slopes × 2 segments)
    { const b = new MB(); b.box(1.1, 2.2, 0.08, 0x2f6fb0, -0.25, 1.1, -4.4, 0, 1.1, 0); B.piece(b, { color: 0x2f6fb0 }); }
    for (const [z, sup] of [[-d / 2, [sw0, sw1, sl]], [d / 2, nw]]) {
      const sh = new THREE.Shape(); sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(0, 2.2); sh.lineTo(-w / 2, 0);
      const g = new THREE.ExtrudeGeometry(sh, { depth: th, bevelEnabled: false }); g.translate(0, h, -th / 2);
      const b = new MB(); b.add(g, C, 0, 0, z); B.piece(b, { color: C, sup });
    }
    const ang = Math.atan2(2.2, w / 2), L = Math.hypot(w / 2, 2.2) + 0.5, RC = 0x56606c;
    for (const sx of [-1, 1]) for (let i = 0; i < 2; i++) {
      const b = new MB(), z = -d / 4 + i * d / 2 + (i ? 0.25 : -0.25);
      b.box(L, 0.2, d / 2 + 0.5, RC, sx * w / 4, h + 1.1, z, 0, 0, -sx * ang);
      for (let k = 0; k < 4; k++) b.box(L, 0.05, 0.08, 0x464e58, sx * w / 4, h + 1.22, z - d / 4 + k * d / 6, 0, 0, -sx * ang);
      B.piece(b, { roof: true, color: RC, sup: sx < 0 ? [ww[i]] : [ew[i]] });
    }
    B.finish();
    this.house = B;
    // inside: 2 beds, lockers, the shop computer and a lamp
    for (const x of [-27.3, -25.3]) { const bed = new THREE.Mesh(M.bed(), M.mat); bed.position.set(x, 0.04, 14.75); bed.castShadow = true; W.scene.add(bed); }
    this.bedPos = new V3(-27.3, 0.6, 14.75);
    for (let i = 0; i < 3; i++) { s.box(0.55, 1.9, 0.5, 0x6f8a9a, -28.5 + i * 0.6, 0.95, 8.5); s.box(0.04, 0.2, 0.04, 0xdddddd, -28.32 + i * 0.6, 1.2, 8.78); }
    col(-28.8, 0, 8.2, -27.0, 1.9, 8.8);
    const PC = this.PC;
    s.box(1.6, 0.06, 0.8, COL.woodLight, PC.x, 0.75, PC.z + 0.2); for (const [dx, dz] of [[-0.7, -0.15], [0.7, -0.15], [-0.7, 0.55], [0.7, 0.55]]) s.box(0.06, 0.75, 0.06, COL.woodDark, PC.x + dx, 0.375, PC.z + dz);
    s.box(0.7, 0.45, 0.06, 0x222222, PC.x, 1.08, PC.z + 0.45); s.box(0.1, 0.25, 0.1, 0x222222, PC.x, 0.88, PC.z + 0.48); s.box(0.5, 0.03, 0.18, 0x333333, PC.x, 0.79, PC.z + 0.1);
    glow.box(0.62, 0.38, 0.02, 0x3fa0ff, PC.x, 1.08, PC.z + 0.41);
    col(PC.x - 0.8, 0, PC.z - 0.2, PC.x + 0.8, 0.8, PC.z + 0.6);
    s.box(1.2, 0.05, 0.8, COL.woodLight, HX + 1, 0.75, HZ - 1); s.box(0.1, 0.75, 0.1, COL.woodDark, HX + 1, 0.37, HZ - 1); s.cyl(0.08, 0.06, 0.2, 8, 0xffffff, HX + 1.2, 0.88, HZ - 1);
    this.m.houseLight = new THREE.PointLight(0xffd8a0, 0.6, 10); this.m.houseLight.position.set(HX, 2.6, HZ); W.scene.add(this.m.houseLight);
    s.box(0.05, 0.5, 0.05, 0x333333, HX, 2.95, HZ); s.cone(0.3, 0.25, 8, 0xe6c56a, HX, 2.6, HZ);
    s.box(1.6, 0.12, 1.2, 0x9a9c9e, HX, 0.06, HZ - 4.8);
  },

  // ---------------- pipes between the buildings (the numbered ones can leak and burst) ----------------
  buildPipes() {
    const s = this._s, col = this._col;
    const run = (x1, y, z1, x2, z2, r, c, band) => {
      const len = Math.hypot(x2 - x1, z2 - z1), a = Math.atan2(z2 - z1, x2 - x1), dx = (x2 - x1) / len, dz = (z2 - z1) / len;
      s.cyl(r, r, len, 12, c, (x1 + x2) / 2, y, (z1 + z2) / 2, 0, -a, Math.PI / 2);
      for (let o = 1.5; o < len; o += 3) s.cyl(r + 0.07, r + 0.07, 0.14, 12, 0x6f7378, x1 + dx * o, y, z1 + dz * o, 0, -a, Math.PI / 2);
      if (band) for (let o = 0.75; o < len; o += 3) s.cyl(r + 0.02, r + 0.02, 0.25, 12, band, x1 + dx * o, y, z1 + dz * o, 0, -a, Math.PI / 2);
    };
    const post = (x, z, y) => { s.box(0.22, y - 0.3, 0.22, 0x7a8086, x, (y - 0.3) / 2, z); s.box(0.9, 0.12, 0.3, 0x7a8086, x, y - 0.35, z); col(x - 0.13, 0, z - 0.13, x + 0.13, y - 0.3, z + 0.13); };
    const bands = [0xd8322a, 0xd8322a, 0xd8322a, 0x2f6fb0];
    this.PIPES.forEach(([x1, y, z1, x2, z2], i) => {
      run(x1, y, z1, x2, z2, 0.35, 0xb8bec4, bands[i]);
      const len = Math.hypot(x2 - x1, z2 - z1), n = Math.max(1, Math.floor(len / 5));
      for (let k = 1; k <= n; k++) post(x1 + (x2 - x1) * k / (n + 1), z1 + (z2 - z1) * k / (n + 1), y);
      // a number plate in the middle of each pipe
      const mx = (x1 + x2) / 2, mz = (z1 + z2) / 2, p = this.sign(['PIPE ' + (i + 1)], 0.7, '#1a1a1a', '#f2b705', true);
      p.position.set(mx, y + 0.55, mz); p.rotation.y = -Math.atan2(z2 - z1, x2 - x1); W.scene.add(p);
    });
    // the elbow from pipe 4 into the cooling tower
    run(5, 3.6, 9, 15.8, 9, 0.35, 0xb8bec4, 0x2f6fb0); s.ico(0.42, 1, 0x9aa0a6, 5, 3.6, 9);
    post(10.4, 9, 3.6);
  },

  // ---------------- upgrade props: hidden until the upgrade is bought (refreshUpgrades) ----------------
  buildUpgrades() {
    const col = this._col, ups = this.ups = [];
    // id: the upgrade that shows it; geo: an MB or a geometry; cols: [x0, z0, x1, z1, height] boxes
    const add = (id, geo, x, z, o = {}) => {
      const m = new THREE.Mesh(geo.geo ? geo.geo() : geo, M.mat); m.position.set(x, 0, z); m.rotation.y = o.ry || 0;
      if (o.sy) m.scale.set(1, o.sy, 1);
      m.castShadow = true; m.receiveShadow = true; m.visible = false; W.scene.add(m);
      const cols = (o.cols || []).map(([x0, z0, x1, z1, h]) => { col(x0, 0, z0, x1, h, z1); const c = W.colliders[W.colliders.length - 1]; c.dead = true; return c; });
      ups.push({ id, m, cols }); return m;
    };
    // lightning rod masts (twice as tall as the farm's: the buildings here are big)
    this.rodPos = this.ROD_MASTS.map(([x, z]) => { add('rod', M.rod(), x, z, { sy: 2 }); return new V3(x, 14.4, z); });
    add('laser', M.turret(), this.TURRET.x, this.TURRET.z);
    add('bunker', M.hatch(), this.BUNKER.x, this.BUNKER.z);
    // motors on the coolant pumps (pump 1: Plant Upgrade II, pump 2: III), on the side away from the walkway
    this.PUMPS.forEach(([x, z], i) => {
      const b = new MB(), sz = i === 0 ? 1 : -1;
      b.box(0.7, 0.55, 0.5, 0x3a7a4a, x + 0.5, 0.95, z + sz * 1.0); b.cyl(0.2, 0.2, 0.08, 10, 0x9aa0a6, x + 0.9, 0.95, z + sz * 1.0, 0, 0, Math.PI / 2);
      for (let k = 0; k < 4; k++) b.box(0.62, 0.04, 0.52, 0x2a5a36, x + 0.5, 0.75 + k * 0.13, z + sz * 1.0);
      b.box(0.08, 0.08, 0.5, 0x222222, x + 0.5, 1.25, z + sz * 0.7);
      add(i === 0 ? 'plant2' : 'plant3', b, 0, 0);
    });
    // backup generator behind the turbine hall
    {
      const G2 = this.GEN, b = new MB();
      b.box(2.6, 0.2, 1.5, 0x3b444c, 0, 0.1, 0); b.box(2.2, 1.2, 1.3, 0xd8b020, 0, 0.8, 0); b.box(2.24, 0.12, 1.34, 0x8a7428, 0, 1.2, 0);
      for (let k = 0; k < 5; k++) b.box(0.05, 0.8, 1.32, 0x8a7428, -0.8 + k * 0.4, 0.8, 0);
      b.cyl(0.1, 0.1, 0.8, 8, 0x333333, 0.8, 1.8, 0.3); b.box(0.5, 0.4, 0.04, 0x222222, -0.6, 1.0, 0.67);
      add('plant3', b, G2.x, G2.z, { cols: [[G2.x - 1.3, G2.z - 0.75, G2.x + 1.3, G2.z + 0.75, 1.5]] });
    }
    // spare turbine on a skid outside the turbine hall's east wall
    {
      const S2 = this.SPARE, b = new MB();
      b.box(3.6, 0.3, 1.6, 0x5a6066, 0, 0.15, 0); b.cyl(0.6, 0.6, 2.2, 14, 0x3d7a5a, -0.5, 0.95, 0, 0, 0, Math.PI / 2); b.cyl(0.75, 0.6, 0.6, 14, 0x356b4f, 0.9, 0.95, 0, 0, 0, Math.PI / 2);
      b.box(0.8, 1.1, 1.1, 0xc8a83a, 1.5, 0.85, 0); b.cyl(0.14, 0.14, 1.4, 8, STEEL_PIPE, -1.2, 1.9, 0);
      add('turbine2', b, S2.x, S2.z, { cols: [[S2.x - 1.8, S2.z - 0.8, S2.x + 1.8, S2.z + 0.8, 1.6]] });
    }
    // reinforced pipes: yellow clamps all along the numbered pipes
    {
      const b = new MB();
      this.PIPES.forEach(([x1, y, z1, x2, z2]) => {
        const len = Math.hypot(x2 - x1, z2 - z1), a = Math.atan2(z2 - z1, x2 - x1);
        for (let o = 0.5; o < len; o += 1) b.cyl(0.43, 0.43, 0.12, 12, 0xf2b705, x1 + (x2 - x1) * o / len, y, z1 + (z2 - z1) * o / len, 0, -a, Math.PI / 2);
      });
      add('pipes2', b, 0, 0);
    }
    // rat traps by the three doors
    {
      const b = new MB();
      for (const [x, z] of [[-10.2, -14.3], [12.4, -10.5], [-16.6, -20.4]]) { b.box(0.5, 0.06, 0.28, COL.woodLight, x, 0.03, z); b.box(0.04, 0.12, 0.26, 0x9aa0a6, x + 0.1, 0.1, z); b.box(0.12, 0.04, 0.08, 0xf2d060, x - 0.12, 0.08, z); }
      add('rattraps', b, 0, 0);
    }
  },
  // show the props of what is bought, and switch their colliders on (only while the reactor map is shown)
  refreshUpgrades() {
    if (!this.ups || G.map !== 'reactor') return;
    for (const u of this.ups) { const on = G.has(u.id); u.m.visible = on; for (const c of u.cols) c.dead = !on; }
    END.refresh(); // the same for the weather centre's build stages
  },
  // where the anti-alien laser fires from on this map
  turretPos() { return G.map === 'reactor' ? new V3(this.TURRET.x, 2.6, this.TURRET.z) : W.props.turret.position.clone().setY(2.6); },

  // a fuel rod: fresh = steel with a green tip, spent = dark with an orange glow. setRod() picks one
  rodMesh() {
    if (!this._rg) {
      const mk = (body, tip) => {
        const b = new MB(); b.cyl(0.09, 0.09, 1.3, 8, body, 0, 0.65, 0); for (const y of [0.25, 0.65, 1.05]) b.cyl(0.1, 0.1, 0.05, 8, 0x5a6066, 0, y, 0); b.cyl(0.06, 0.09, 0.08, 8, 0x5a6066, 0, 1.34, 0);
        const t = new MB(); t.cyl(0.07, 0.07, 0.14, 8, tip, 0, 1.45, 0); t.ico(0.075, 0, tip, 0, 1.52, 0);
        return [b.geo(), t.geo()];
      };
      this._rg = { fresh: mk(0xa9b2ba, 0x5dff6a), spent: mk(0x3a3d40, 0xff6a20) };
    }
    const g = new THREE.Group();
    for (const k of ['fresh', 'spent']) {
      const [bg, tg] = this._rg[k], b = new THREE.Mesh(bg, M.mat), t = new THREE.Mesh(tg, M.matGlow);
      b.castShadow = true; b.userData.keepGeo = t.userData.keepGeo = true; g.add(b, t); g.userData[k] = [b, t];
    }
    return g;
  },
  // f: undefined / -1 = no rod, 0 = spent, > 0 = fuel left
  setRod(g, f) {
    g.visible = f !== undefined && f >= 0;
    if (!g.visible) return;
    const fresh = f > 0; g.userData.fresh.forEach(o => o.visible = fresh); g.userData.spent.forEach(o => o.visible = !fresh);
  },

  // a tiling chain-link pattern (transparent between the wires)
  chainTexture() {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d');
    x.strokeStyle = '#a7adb3'; x.lineWidth = 3;
    x.beginPath(); x.moveTo(0, 0); x.lineTo(64, 64); x.moveTo(64, 0); x.lineTo(0, 64);
    x.moveTo(-32, 32); x.lineTo(0, 64); x.moveTo(32, -32); x.lineTo(96, 32); x.moveTo(96, 32); x.lineTo(64, 64); x.moveTo(0, 0); x.lineTo(-32, 32); x.stroke();
    const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
    return t;
  },
  // a flat painted sign; plate = no posts (for hanging on a wall or fence)
  sign(lines, w, bg, fg, plate) {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 200; const x = cv.getContext('2d');
    x.fillStyle = bg; x.fillRect(0, 0, 512, 200); x.strokeStyle = fg; x.lineWidth = 12; x.strokeRect(8, 8, 496, 184);
    x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle';
    lines.forEach((l, i) => { x.font = `bold ${i ? 44 : 56}px Trebuchet MS, sans-serif`; x.fillText(l, 256, 100 + (i - (lines.length - 1) / 2) * 62, 480); });
    const g = new THREE.Group(), mat = new THREE.MeshLambertMaterial({ map: new THREE.CanvasTexture(cv) });
    const board = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 200 / 512), mat); board.position.set(0, plate ? 0 : 1.6, 0.02); g.add(board);
    const back = new THREE.Mesh(board.geometry, new THREE.MeshLambertMaterial({ color: 0x8a9096 })); back.position.set(0, board.position.y, -0.02); back.rotation.y = Math.PI; g.add(back);
    if (!plate) { const p = new MB(); p.box(0.1, 1.6, 0.1, 0x5a5e62, -w * 0.4, 0.8, 0); p.box(0.1, 1.6, 0.1, 0x5a5e62, w * 0.4, 0.8, 0); g.add(new THREE.Mesh(p.geo(), M.mat)); }
    return g;
  },
});
