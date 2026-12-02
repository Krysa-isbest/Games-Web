// Part 5: the living street. Traffic on the loop road, the mail truck and its parcels,
// neighbours on the sidewalks, and dumpsters you can dig through.
// The host (or a solo game) runs it; online friends get its state 15 times a second and only draw it.
import * as THREE from 'three';

// ---------- Paths round the block ----------
// rounded rectangles: half sizes A (x) and B (z), corner radius r.
// dir 1 drives clockwise seen from above, with the kerb of the block on your right.
const LANES = [{ A: 26.1, B: 18.1, r: 3.2, dir: 1 }, { A: 28.9, B: 20.9, r: 5, dir: -1 }];
const WALKS = [{ A: 22.4, B: 14.4, r: 1.4 }, { A: 33.5, B: 25.4, r: 1.6 }];
for (const L of [...LANES, ...WALKS]) {
  const q = Math.PI * L.r / 2, sx = 2 * (L.A - L.r), sz = 2 * (L.B - L.r);
  L.segs = [sx, q, sz, q, sx, q, sz, q]; L.len = 2 * (sx + sz) + 4 * q;
}
function ringAt(L, s, dir, out) {
  const { A, B, r } = L;
  let u = ((s % L.len) + L.len) % L.len;
  if (dir < 0) u = L.len - u;
  let i = 0;
  while (i < 7 && u > L.segs[i]) { u -= L.segs[i]; i++; }
  const t = u / r;
  let x, z, hx, hz;
  switch (i) {
    case 0: x = -A + r + u; z = -B; hx = 1; hz = 0; break;
    case 1: x = A - r + r * Math.sin(t); z = -B + r - r * Math.cos(t); hx = Math.cos(t); hz = Math.sin(t); break;
    case 2: x = A; z = -B + r + u; hx = 0; hz = 1; break;
    case 3: x = A - r + r * Math.cos(t); z = B - r + r * Math.sin(t); hx = -Math.sin(t); hz = Math.cos(t); break;
    case 4: x = A - r - u; z = B; hx = -1; hz = 0; break;
    case 5: x = -A + r - r * Math.sin(t); z = B - r + r * Math.cos(t); hx = -Math.cos(t); hz = -Math.sin(t); break;
    case 6: x = -A; z = B - r - u; hx = 0; hz = -1; break;
    default: x = -A + r - r * Math.cos(t); z = -B + r - r * Math.sin(t); hx = Math.sin(t); hz = -Math.cos(t);
  }
  if (dir < 0) { hx = -hx; hz = -hz; }
  out.x = x; out.z = z; out.hx = hx; out.hz = hz;
  return out;
}
const yawOf = (hx, hz) => Math.atan2(-hz, hx);   // a vehicle's front is its local +X
const CAR_TYPES = ['Sedan', 'Hatchback', 'Pickup'];
const PAINT = [0xc8302a, 0x2f5fa8, 0xe8e4da, 0x2a2a2e, 0x3f7a4a, 0xd9a520, 0x8a8f96, 0x6a2a5a];
const SHIRTS = [0x8a8f96, 0x9a6a3a, 0x6b7a3a, 0x7a4a8a, 0x3a7a7a, 0xd8d0c0];
const NPC_SAY = ['Not my car!', 'My garden!', 'Kids these days…', 'I\'m calling my mum!', 'Hey! That was mine!', 'Ow!'];
const box = (w, h, d, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; return o; };

export function initStreet(G) {
  const { scene } = G;
  const _o = {}, _v = new THREE.Vector3();
  const lam = c => new THREE.MeshLambertMaterial({ color: c });
  const M = { tyre: lam(0x1a1a1a), dark: lam(0x2a2a2e), glass: lam(0x1d2630), white: lam(0xf2efe8), blue: lam(0x2f5fa8), grey: lam(0x555555),
    green: lam(0x2f6b3a), greenD: lam(0x24552e), lightF: new THREE.MeshBasicMaterial({ color: 0xfff4c0 }), lightR: new THREE.MeshBasicMaterial({ color: 0xd02020 }) };
  let carModel = null, propsModel = null;

  // ---------- Vehicle meshes ----------
  function wheel(r, w, x, y, z) {
    const g = new THREE.Group(); g.position.set(x, y, z);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 12), M.tyre); m.rotation.x = Math.PI / 2; m.castShadow = true; g.add(m);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.5, r * 0.5, w + 0.02, 8), M.grey); hub.rotation.x = Math.PI / 2; g.add(hub);
    return g;
  }
  function boxCar(paint) {   // stand-in until cars.glb arrives (or if it can't)
    const g = new THREE.Group(), pm = lam(paint), wheels = [];
    g.add(box(4.2, 0.75, 1.9, pm, 0, 0.62, 0), box(2.3, 0.62, 1.74, M.glass, -0.25, 1.3, 0), box(2.1, 0.08, 1.6, pm, -0.25, 1.64, 0));
    for (const sz of [-0.65, 0.65]) g.add(box(0.06, 0.14, 0.36, M.lightF, 2.11, 0.75, sz), box(0.06, 0.14, 0.36, M.lightR, -2.11, 0.75, sz));
    for (const [x, z] of [[1.35, 0.85], [1.35, -0.85], [-1.35, 0.85], [-1.35, -0.85]]) { const w = wheel(0.36, 0.26, x, 0.36, z); g.add(w); wheels.push(w); }
    return { g, wheels };
  }
  function modelCar(type, paint) {
    const src = carModel.scene.getObjectByName(type);
    if (!src) return boxCar(paint);
    const g = src.clone(true); g.position.set(0, 0, 0); g.rotation.set(0, 0, 0);
    const wheels = [];
    for (const s of ['FL', 'FR', 'RL', 'RR']) {
      let w = g.getObjectByName(`${type}_Wheel${s}`);
      if (!w) { const ws = carModel.scene.getObjectByName(`${type}_Wheel${s}`); if (ws) { w = ws.clone(true); g.add(w); } }
      if (w) wheels.push(w);
    }
    g.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = true;
      if (o.material && o.material.name === 'Paint') { o.material = o.material.clone(); o.material.color.setHex(paint); }
    });
    return { g, wheels };
  }
  let mailTex = null;
  function mailSide() {
    if (mailTex) return mailTex;
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128;
    const x = cv.getContext('2d');
    x.fillStyle = '#f2efe8'; x.fillRect(0, 0, 256, 128);
    x.fillStyle = '#2f5fa8'; x.fillRect(0, 92, 256, 14);
    x.fillStyle = '#c8302a'; x.fillRect(0, 106, 256, 8);
    x.fillStyle = '#2f5fa8'; x.font = 'bold 54px Arial Black, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('MAIL', 150, 50);
    x.strokeStyle = '#c8302a'; x.lineWidth = 5; x.strokeRect(22, 26, 62, 44);   // an envelope
    x.beginPath(); x.moveTo(22, 26); x.lineTo(53, 52); x.lineTo(84, 26); x.stroke();
    mailTex = new THREE.CanvasTexture(cv);
    if (THREE.SRGBColorSpace) mailTex.colorSpace = THREE.SRGBColorSpace;
    return mailTex;
  }
  function mailTruck() {
    const g = new THREE.Group(), wheels = [];
    const side = new THREE.MeshLambertMaterial({ map: mailSide() });
    const cargo = new THREE.Mesh(new THREE.BoxGeometry(3.7, 2.1, 2.25), [M.white, M.white, M.white, M.white, side, side]);
    cargo.position.set(-0.85, 1.75, 0); cargo.castShadow = true;
    g.add(box(5.5, 0.35, 2.1, M.dark, 0, 0.55, 0), cargo, box(1.75, 1.6, 2.2, M.blue, 1.95, 1.4, 0), box(0.06, 0.72, 1.9, M.glass, 2.83, 1.78, 0),
      box(1.0, 0.6, 2.24, M.glass, 2.05, 1.78, 0), box(0.2, 0.28, 2.15, M.grey, 2.88, 0.62, 0), box(0.12, 0.5, 2.0, M.grey, -2.78, 1.05, 0));
    for (const sz of [-0.8, 0.8]) g.add(box(0.06, 0.18, 0.34, M.lightF, 2.86, 0.95, sz), box(0.06, 0.2, 0.3, M.lightR, -2.72, 0.95, sz));
    for (const [x, z] of [[1.9, 0.98], [1.9, -0.98], [-1.75, 0.98], [-1.75, -0.98]]) { const w = wheel(0.45, 0.3, x, 0.45, z); g.add(w); wheels.push(w); }
    return { g, wheels };
  }
  function dressVehicle(v) {
    if (v.body) v.pivot.remove(v.body);
    const built = v.kind === 'mail' ? mailTruck() : carModel ? modelCar(CAR_TYPES[v.type], PAINT[v.paint]) : boxCar(PAINT[v.paint]);
    v.body = built.g; v.wheels = built.wheels; v.body.position.y = -v.h / 2;
    v.pivot.add(v.body);
  }

  // ---------- Vehicles ----------
  const vehicles = [];
  function makeVehicle(kind, lane, s) {
    const root = new THREE.Group(), pivot = new THREE.Group();
    root.add(pivot); scene.add(root);
    const mail = kind === 'mail';
    const v = { kind, lane, s, speed: 0, max: mail ? 6 : 7.5 + Math.random() * 1.5, type: Math.floor(Math.random() * 3), paint: Math.floor(Math.random() * PAINT.length),
      hl: mail ? 2.85 : 2.15, hw: mail ? 1.15 : 1.02, h: mail ? 2.7 : 1.7, root, pivot, body: null, wheels: [], state: 'drive', vel: new THREE.Vector3(),
      roll: 0, rollV: 0, yawV: 0, t: 0, stopT: 0, dropped: true, hx: 1, hz: 0, spin: 0 };
    pivot.position.y = v.h / 2;
    dressVehicle(v); place(v);
    vehicles.push(v);
    return v;
  }
  function place(v) {
    ringAt(LANES[v.lane], v.s, LANES[v.lane].dir, _o);
    v.root.position.set(_o.x, 0, _o.z); v.hx = _o.hx; v.hz = _o.hz; v.root.rotation.y = yawOf(_o.hx, _o.hz);
  }
  const truck = makeVehicle('mail', 0, 20);
  makeVehicle('car', 0, 105);
  makeVehicle('car', 1, 30);
  makeVehicle('car', 1, 125);
  let mailT = 28;

  // local coordinates of a point round a vehicle: f along its front, l to its right
  function local(v, x, z) {
    const dx = x - v.root.position.x, dz = z - v.root.position.z;
    return { f: dx * v.hx + dz * v.hz, l: -dx * v.hz + dz * v.hx };
  }
  const solidV = v => v.state !== 'gone' && v.state !== 'flip';
  function respawn(v) {
    const L = LANES[v.lane];
    let best = 0, bd = -1;
    for (let k = 0; k < 14; k++) {   // somewhere nobody is looking at it pop in
      const s = Math.random() * L.len; ringAt(L, s, L.dir, _o);
      let d = Infinity;
      for (const c of G.chars) d = Math.min(d, Math.hypot(c.pos.x - _o.x, c.pos.z - _o.z));
      for (const o of vehicles) if (o !== v) d = Math.min(d, Math.hypot(o.root.position.x - _o.x, o.root.position.z - _o.z) * 2);
      if (d > bd) { bd = d; best = s; }
    }
    v.s = best; v.state = 'drive'; v.speed = 0; v.roll = 0; v.pivot.rotation.x = 0; v.root.position.y = 0;
    if (v.kind === 'car') { v.type = Math.floor(Math.random() * 3); v.paint = Math.floor(Math.random() * PAINT.length); dressVehicle(v); }
    place(v);
  }
  function flip(v, p, R) {
    if (v.state === 'flip' || v.state === 'gone') return;
    const dx = v.root.position.x - p.x, dz = v.root.position.z - p.z, d = Math.max(0.5, Math.hypot(dx, dz));
    const hs = 2.5 + R * 0.5, vy = 8 + R * 0.9;
    v.state = 'flip'; v.t = 0; v.speed = 0;
    v.vel.set(dx / d * hs, vy, dz / d * hs);
    const T = 2 * vy / 20;
    v.rollV = (Math.random() < 0.5 ? -1 : 1) * Math.PI / T; v.yawV = (Math.random() - 0.5) * 2.5;
    if (v.kind === 'mail') v.dropped = true;
  }
  function updateVehicle(v, dt) {
    const P = v.root.position;
    if (v.state === 'flip') {
      v.t += dt; v.vel.y -= 20 * dt; P.addScaledVector(v.vel, dt);
      P.x = Math.max(-G.MAPX + 2, Math.min(G.MAPX - 2, P.x)); P.z = Math.max(-G.MAPZ + 2, Math.min(G.MAPZ - 2, P.z));
      v.roll += v.rollV * dt; v.pivot.rotation.x = v.roll; v.root.rotation.y += v.yawV * dt;
      if (P.y <= 0 && v.vel.y < 0) {   // lands on its roof
        P.y = 0; v.roll = Math.PI; v.pivot.rotation.x = v.roll; v.state = 'wreck'; v.t = 0;
        const yaw = v.root.rotation.y; v.hx = Math.cos(yaw); v.hz = -Math.sin(yaw);
        G.dust(P.x, 0.5, P.z, 2.2, 5, 0x8a8278, 2.2);
        G.shake(0.5, P);
        G.sfx('clang', P, { pitch: 0.8 }); G.sfx('thud', P);
      }
      return;
    }
    if (v.state === 'wreck') {
      v.t += dt;
      if (v.t < 9 && Math.random() < dt * 5) G.dust(P.x + (Math.random() - 0.5) * 2, 1.2, P.z + (Math.random() - 0.5) * 1.5, 0.7, 2.6, 0x3a3633, 3);
      if (v.t > 20) { P.y = -(v.t - 20) * 1.1; if (P.y < -v.h - 0.2) respawn(v); }
      return;
    }
    // driving: keep the lane, slow for whatever is ahead
    let target = v.max;
    if (v.stopT > 0) {
      v.stopT -= dt; target = 0;
      if (v.kind === 'mail' && !v.dropped && v.stopT < 1.7 && v.speed < 0.8) { v.dropped = true; dropParcel(v); }
    }
    for (const o of vehicles) {
      if (o === v || o.state === 'gone') continue;
      const q = local(v, o.root.position.x, o.root.position.z);
      if (q.f > 0 && q.f < v.hl + o.hl + 10 && Math.abs(q.l) < v.hw + o.hw + 0.25) target = Math.min(target, Math.max(0, (q.f - v.hl - o.hl - 2) * 1.1));
    }
    const near = (x, z) => { const q = local(v, x, z); return q.f > 0 && q.f < v.hl + 6 && Math.abs(q.l) < v.hw + 0.6; };
    let people = false;
    for (const c of G.chars) if (!c.ghost && near(c.pos.x, c.pos.z)) people = true;
    for (const n of npcs) if (near(n.pos.x, n.pos.z)) people = true;
    if (people) {
      target = Math.min(target, 2.4);   // creeps forward and bumps you out of the way
      if (v.speed > 1 && (v.honkT || 0) < G.clock()) { v.honkT = G.clock() + 3 + Math.random() * 3; G.sfx('honk', v.root.position, { pitch: v.kind === 'mail' ? 0.72 : 1 }); }
    }
    v.speed += Math.max(-11 * dt, Math.min(4 * dt, target - v.speed));
    v.s += v.speed * dt;
    place(v);
    v.spin -= v.speed * dt / (v.kind === 'mail' ? 0.45 : 0.36);
    for (const w of v.wheels) w.rotation.z = v.spin;
    // hits
    if (v.speed > 1.5) {
      for (const c of G.chars) {
        if (c.ghost || (c.carT || 0) > G.clock()) continue;
        const q = local(v, c.pos.x, c.pos.z);
        if (Math.abs(q.f) < v.hl + 0.4 && Math.abs(q.l) < v.hw + 0.4 && c.pos.y < v.h) {
          c.carT = G.clock() + 1.2;
          const side = q.l >= 0 ? 1 : -1, k = Math.min(1, v.speed / 8);
          G.knock(c, v.hx * v.speed * 1.2 - v.hz * side * 5, v.hz * v.speed * 1.2 + v.hx * side * 5, 4 + 3 * k, 0.5 + 0.5 * k, v.kind === 'mail' ? 'Run over by the mail truck!' : 'Hit by a car!');
          v.speed *= 0.4;
        }
      }
      for (const n of npcs) {
        if (n.state === 'down') continue;
        const q = local(v, n.pos.x, n.pos.z);
        if (Math.abs(q.f) < v.hl + 0.4 && Math.abs(q.l) < v.hw + 0.4) {
          knockNpc(n, v.hx * v.speed - v.hz * (q.l >= 0 ? 1 : -1) * 4, v.hz * v.speed + v.hx * (q.l >= 0 ? 1 : -1) * 4, 2.2);
          v.speed *= 0.5;
        }
      }
      for (const it of G.items) {
        if (it.pos.y > 1.2) continue;
        const q = local(v, it.pos.x, it.pos.z);
        if (Math.abs(q.f) < v.hl + 0.2 && Math.abs(q.l) < v.hw + 0.2) {
          const side = q.l >= 0 ? 1 : -1;
          it.vel.x = v.hx * v.speed * 0.9 - v.hz * side * 3; it.vel.z = v.hz * v.speed * 0.9 + v.hx * side * 3; it.vel.y = 3.5;
        }
      }
    }
  }
  // vehicles are solid: standing ones push you out of the way (the client does this for its own player)
  function pushChar(c) {
    if (c.ghost) return;
    for (const v of vehicles) {
      if (!solidV(v) || c.pos.y > v.h - 0.2) continue;
      const q = local(v, c.pos.x, c.pos.z), pf = v.hl + 0.42 - Math.abs(q.f), pl = v.hw + 0.42 - Math.abs(q.l);
      if (pf <= 0 || pl <= 0) continue;
      if (pl < pf) { const s = (q.l >= 0 ? 1 : -1) * pl; c.pos.x += -v.hz * s; c.pos.z += v.hx * s; }
      else { const s = (q.f >= 0 ? 1 : -1) * pf; c.pos.x += v.hx * s; c.pos.z += v.hz * s; }
    }
  }
  // does a flying bomb hit a vehicle here?
  function solidAt(p) {
    for (const v of vehicles) {
      if (!solidV(v) || p.y > v.h || p.y < v.root.position.y) continue;
      const q = local(v, p.x, p.z);
      if (Math.abs(q.f) < v.hl && Math.abs(q.l) < v.hw) return true;
    }
    return false;
  }

  // ---------- The mail truck's parcels ----------
  function dropParcel(v) {
    const rx = -v.hz, rz = v.hx, P = v.root.position;
    const kinds = [G.randomPart(), G.randomPart(), Math.random() < 0.45 ? G.rarePart() : G.randomPart()];
    const it = G.spawnItem('parcel', P.x - v.hx * (v.hl + 0.4), P.z - v.hz * (v.hl + 0.4), new THREE.Vector3(rx * 3 - v.hx * 1.5, 4.5, rz * 3 - v.hz * 1.5), 1.6, kinds.join('.'));
    G.say('📬 The mail truck dropped a parcel! Rip it open for parts.');
    return it;
  }

  // ---------- Neighbours ----------
  const npcs = [];
  function makeNpc(k) {
    const root = new THREE.Group(), tilt = new THREE.Group(); root.add(tilt);
    const mat = new THREE.MeshLambertMaterial({ color: SHIRTS[k % SHIRTS.length], transparent: true });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.38, 0.75, 4, 8), mat); body.position.y = 0.78; body.castShadow = true; tilt.add(body);
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.13, 0.1), new THREE.MeshBasicMaterial({ color: 0x111111 })); eye.position.set(0, 1.2, 0.36); tilt.add(eye);
    scene.add(root);
    const walk = WALKS[k % 2];
    const n = { k, root, g: tilt, body, eye, mat, pos: root.position, walk, s: Math.random() * walk.len, dir: Math.random() < 0.5 ? 1 : -1,
      state: 'walk', t: 3 + Math.random() * 6, downT: 0, off: new THREE.Vector3(), offV: new THREE.Vector3(), face: 0, tiltA: 0,
      held: null, heldKind: null, heldMesh: null, hand: null, oneShotT: 0, cheer: false, ghost: false, stun: 0, charge: -1, onGround: true, vy: 0,
      moving: true, walking: true, shirt: SHIRTS[k % SHIRTS.length], partT: 15 + Math.random() * 25, bob: 0, np: null };
    ringAt(walk, n.s, 1, _o); root.position.set(_o.x, 0, _o.z);
    npcs.push(n);
    if (Math.random() < 0.5) G.give(n, 'part', G.commonPart());
    G.attachModel(n);
    return n;
  }
  for (let k = 0; k < 6; k++) makeNpc(k);
  function dropFrom(n, vx, vz) {
    if (!n.held) return null;
    const kind = n.heldKind; G.clearHeld(n);
    return G.spawnItem('part', n.pos.x, n.pos.z, new THREE.Vector3(vx, 4.5, vz), 1.4, kind);
  }
  function knockNpc(n, vx, vz, t) {
    n.offV.x += vx; n.offV.z += vz;
    dropFrom(n, vx * 0.4 + (Math.random() - 0.5) * 2, vz * 0.4 + (Math.random() - 0.5) * 2);
    n.state = 'down'; n.downT = t;
  }
  function panic(n, p) {
    if (n.state === 'down') return;
    ringAt(n.walk, n.s, 1, _o);
    n.dir = (n.pos.x - p.x) * _o.hx + (n.pos.z - p.z) * _o.hz >= 0 ? 1 : -1;
    n.state = 'panic'; n.t = 3 + Math.random() * 2;
  }
  // a punch: the neighbour drops what they carry and stumbles off. Returns true if it hit one.
  function punchNpc(c) {
    const fx = Math.sin(c.face), fz = Math.cos(c.face);
    let best = null, bd = 1.9;
    for (const n of npcs) {
      if (n.state === 'down') continue;
      const dx = n.pos.x - c.pos.x, dz = n.pos.z - c.pos.z, d = Math.hypot(dx, dz);
      if (d < bd && (d < 0.7 || (dx * fx + dz * fz) / d > 0.35)) { bd = d; best = n; }
    }
    if (!best) return false;
    const had = best.held ? best.heldKind : null;
    knockNpc(best, fx * 4, fz * 4, 1.1);
    G.tell(c, had ? `You punched a ${G.partName(had)} out of a neighbour's hands.` : NPC_SAY[Math.floor(Math.random() * NPC_SAY.length)]);
    return true;
  }
  function nearestNpcWithPart(c, maxD) {
    let best = null, bd = maxD;
    for (const n of npcs) { if (!n.held || n.state === 'down') continue; const d = Math.hypot(n.pos.x - c.pos.x, n.pos.z - c.pos.z); if (d < bd) { bd = d; best = n; } }
    return best;
  }
  function updateNpc(n, dt) {
    n.t -= dt;
    let speed = 0;
    if (n.state === 'down') {
      n.downT -= dt;
      if (n.downT <= 0) { n.state = 'panic'; n.t = 2.5 + Math.random() * 2; }
    } else if (n.state === 'idle') {
      if (n.t <= 0) { n.state = 'walk'; n.t = 4 + Math.random() * 8; if (Math.random() < 0.3) n.dir = -n.dir; }
    } else if (n.state === 'panic') {
      speed = 4.6;
      if (n.t <= 0) { n.state = 'walk'; n.t = 4 + Math.random() * 6; }
    } else {
      speed = 1.25;
      if (n.t <= 0) { if (Math.random() < 0.35) { n.state = 'idle'; n.t = 1.5 + Math.random() * 3; } else n.t = 3 + Math.random() * 6; }
      if (!n.held && (n.partT -= dt) <= 0) { n.partT = 25 + Math.random() * 35; if (Math.random() < 0.5) G.give(n, 'part', G.commonPart()); }   // found some junk again
    }
    n.s += n.dir * speed * dt;
    ringAt(n.walk, n.s, 1, _o);
    // knockback slides them off the path; they drift back onto it
    n.offV.multiplyScalar(Math.exp(-3 * dt));
    n.off.addScaledVector(n.offV, dt);
    n.off.multiplyScalar(Math.exp(-1.2 * dt));
    for (const c of G.chars) {   // people walking into them nudge them aside
      if (c.ghost) continue;
      const dx = n.pos.x - c.pos.x, dz = n.pos.z - c.pos.z, d = Math.hypot(dx, dz);
      if (d < 0.8 && d > 1e-3) { n.offV.x += dx / d * 6 * dt; n.offV.z += dz / d * 6 * dt; }
    }
    n.pos.set(_o.x + n.off.x, 0, _o.z + n.off.z);
    const bx = n.pos.x, bz = n.pos.z;
    G.collide(n);   // lamps, trees, bins and walls
    n.off.x += n.pos.x - bx; n.off.z += n.pos.z - bz;
    const want = Math.atan2(_o.hx * n.dir, _o.hz * n.dir);
    let df = want - n.face; df = Math.atan2(Math.sin(df), Math.cos(df));
    if (n.state !== 'down') n.face += df * Math.min(1, dt * 8);
    n.moving = speed > 0.05; n.walking = n.state === 'walk';
  }
  function drawNpc(n, dt) {
    n.root.rotation.y = n.face;
    n.tiltA += ((n.state === 'down' ? -1.45 : 0) - n.tiltA) * Math.min(1, dt * (n.state === 'down' ? 12 : 4));
    n.g.rotation.x = n.tiltA;
    n.stun = n.state === 'down' ? 1 : 0;
    n.bob += dt * (n.moving ? 10 : 3);
    if (n.body) n.body.position.y = 0.78 + Math.abs(Math.sin(n.bob)) * (n.moving ? 0.1 : 0.02);
    G.animChar(n, dt);
  }

  // ---------- Dumpsters ----------
  const dumps = (G.dumpsters || []).map(d => {
    const g = new THREE.Group(); g.position.set(d.x, 0.12, d.z); g.rotation.y = d.ry; scene.add(g);
    const lidP = new THREE.Group(); lidP.position.set(0, 1.27, -0.55);
    lidP.add(box(1.96, 0.08, 1.16, M.greenD, 0, 0.03, 0.58));
    g.add(box(1.9, 1.1, 1.1, M.green, 0, 0.68, 0), box(1.7, 0.1, 0.1, M.dark, 0, 0.08, 0), lidP);
    return { ...d, g, lid: lidP, stock: 2, refill: 40, lidT: 0, lidA: 0 };
  });
  function dressDumps() {
    const src = propsModel && propsModel.scene.getObjectByName('Dumpster');
    if (!src) return;
    const lidSrc = propsModel.scene.getObjectByName('DumpsterLid');
    for (const d of dumps) {
      for (const ch of [...d.g.children]) d.g.remove(ch);
      const m = src.clone(true); m.position.set(0, 0, 0); m.rotation.set(0, 0, 0);
      let lid = m.getObjectByName('DumpsterLid');
      if (!lid && lidSrc) { lid = lidSrc.clone(true); m.add(lid); }
      m.traverse(o => { if (o.isMesh) o.castShadow = true; });
      d.g.position.y = 0.12; d.g.add(m); d.lid = lid || null;
    }
  }
  function dumpNear(c, r = 1.9) {
    let best = -1, bd = r;
    dumps.forEach((d, i) => { const dd = Math.hypot(c.pos.x - d.x, c.pos.z - d.z); if (dd < bd) { bd = dd; best = i; } });
    return best;
  }
  // dig through dumpster i: returns the part kind found (it goes into c's hands) or null
  function search(i, c) {
    const d = dumps[i]; if (!d) return null;
    d.lidT = 1.6; G.sfx('rummage', d);
    if (d.stock <= 0) { G.tell(c, 'Empty. It smells awful.'); return null; }
    d.stock--;
    const r = Math.random();
    if (r < 0.14) { G.tell(c, 'Just banana peels and one sock.'); return null; }
    const kind = r < 0.32 ? G.rarePart() : G.commonPart();
    G.give(c, 'part', kind);
    G.tell(c, `Found ${G.partName(kind)} in the dumpster!`);
    return kind;
  }
  function dumpTarget(c, maxD) {
    let best = null, bd = maxD;
    for (const d of dumps) { if (d.stock <= 0) continue; const dd = Math.hypot(c.pos.x - d.x, c.pos.z - d.z); if (dd < bd) { bd = dd; best = d; } }
    return best;
  }
  function drawDumps(dt) {
    for (const d of dumps) {
      d.lidT -= dt;
      d.lidA += ((d.lidT > 0 ? 1 : 0) - d.lidA) * Math.min(1, dt * 9);
      if (d.lid) d.lid.rotation.x = -1.2 * d.lidA;
    }
  }

  // ---------- Blasts ----------
  function onBlast(p, R) {
    if (R <= 0) return;
    for (const v of vehicles) {
      if (v.state !== 'drive' && v.state !== 'wreck') continue;
      const d = Math.hypot(v.root.position.x - p.x, v.root.position.y + 0.8 - p.y, v.root.position.z - p.z);
      if (v.state === 'drive' && d < R + 2.1) flip(v, p, R);
    }
    for (const n of npcs) {
      const d = Math.hypot(n.pos.x - p.x, n.pos.z - p.z);
      if (d < R * 1.7 + 0.8) { const k = 7 / Math.max(1, d); knockNpc(n, (n.pos.x - p.x) / Math.max(0.3, d) * k, (n.pos.z - p.z) / Math.max(0.3, d) * k, 2.4); }
      else if (d < R * 4 + 7) panic(n, p);
    }
  }

  // ---------- Per frame ----------
  function update(dt) {
    if (G.isClient()) { mirror(dt); return; }
    if ((mailT -= dt) <= 0) {
      if (truck.state === 'drive') { truck.stopT = 3.4; truck.dropped = false; mailT = 40 + Math.random() * 22; G.sfx('honk', truck.root.position, { pitch: 0.72 }); }
      else mailT = 5;
    }
    for (const v of vehicles) updateVehicle(v, dt);
    for (const n of npcs) { updateNpc(n, dt); drawNpc(n, dt); }
    for (const d of dumps) if (d.stock < 2 && (d.refill -= dt) <= 0) { d.stock++; d.refill = 40; }
    drawDumps(dt);
  }
  // the menu fly-over: cars drive and people stroll even before the match
  function idle(dt) {
    for (const v of vehicles) if (v.state === 'drive') { v.speed = v.max * 0.8; v.s += v.speed * dt; place(v); v.spin -= v.speed * dt / 0.4; for (const w of v.wheels) w.rotation.z = v.spin; }
    for (const n of npcs) { if (n.state === 'walk') { n.s += n.dir * 1.25 * dt; ringAt(n.walk, n.s, 1, _o); n.pos.set(_o.x, 0, _o.z); n.face = Math.atan2(_o.hx * n.dir, _o.hz * n.dir); } n.moving = true; n.walking = true; drawNpc(n, dt); }
  }

  // ---------- Online ----------
  const r2 = x => Math.round(x * 100) / 100;
  const NS = { walk: 0, idle: 1, panic: 2, down: 3 }, NS_ = ['walk', 'idle', 'panic', 'down'];
  function snap() {
    return {
      v: vehicles.map(v => [r2(v.root.position.x), r2(v.root.position.y), r2(v.root.position.z), r2(v.root.rotation.y), r2(v.roll), v.type, v.paint, r2(v.speed), v.state === 'wreck' ? 1 : v.state === 'flip' ? 2 : 0]),
      n: npcs.map(n => [r2(n.pos.x), r2(n.pos.z), r2(n.face), NS[n.state], n.held ? n.heldKind : '']),
      d: dumps.map(d => (d.lidT > 0 ? 1 : 0)).join(''),
    };
  }
  function apply(s) {
    if (!s) return;
    (s.v || []).forEach((e, i) => {
      const v = vehicles[i]; if (!v) return;
      if (v.kind === 'car' && (v.type !== e[5] || v.paint !== e[6])) { v.type = e[5]; v.paint = e[6]; dressVehicle(v); }
      v.np = v.np || new THREE.Vector3(); v.np.set(e[0], e[1], e[2]); v.nyaw = e[3]; v.nroll = e[4]; v.speed = e[7];
      const was = v.state;
      v.state = e[8] === 1 ? 'wreck' : e[8] === 2 ? 'flip' : 'drive';
      if (was === 'flip' && v.state === 'wreck') G.sfx('clang', v.np, { pitch: 0.8 });   // landed on its roof
    });
    (s.n || []).forEach((e, i) => {
      const n = npcs[i]; if (!n) return;
      n.np = n.np || new THREE.Vector3(); n.np.set(e[0], 0, e[1]); n.nface = e[2]; n.state = NS_[e[3]] || 'walk';
      const hk = e[4] || null;
      if ((n.heldKind || null) !== hk) { if (hk) G.give(n, 'part', hk); else G.clearHeld(n); }
    });
    if (typeof s.d === 'string') dumps.forEach((d, i) => { if (s.d[i] === '1') { if (d.lidT <= 0) G.sfx('rummage', d); d.lidT = Math.max(d.lidT, 0.3); } });
  }
  function mirror(dt) {
    const k = 1 - Math.exp(-14 * dt);
    const lerpA = (a, b) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
    for (const v of vehicles) {
      if (!v.np) continue;
      v.root.position.lerp(v.np, k); v.root.rotation.y = lerpA(v.root.rotation.y, v.nyaw); v.roll = lerpA(v.roll, v.nroll); v.pivot.rotation.x = v.roll;
      const yaw = v.root.rotation.y; v.hx = Math.cos(yaw); v.hz = -Math.sin(yaw);
      v.spin -= v.speed * dt / 0.4; for (const w of v.wheels) w.rotation.z = v.spin;
    }
    for (const n of npcs) {
      if (n.np) { n.pos.lerp(n.np, k); n.face = lerpA(n.face, n.nface); }
      n.moving = n.state === 'walk' || n.state === 'panic'; n.walking = n.state === 'walk';
      drawNpc(n, dt);
    }
    drawDumps(dt);
  }

  // ---------- Models from the Blender chat ----------
  function setCarModel(gltf) { carModel = gltf; for (const v of vehicles) if (v.kind === 'car') dressVehicle(v); }
  function setProps(gltf) { propsModel = gltf; dressDumps(); }
  function charModelReady() { for (const n of npcs) G.attachModel(n); }

  return { update, idle, onBlast, pushChar, solidAt, punchNpc, knockNpc, nearestNpcWithPart, dumpNear, search, dumpTarget, snap, apply,
    setCarModel, setProps, charModelReady, vehicles, npcs, dumps, truck, get mailT() { return mailT; }, set mailT(v) { mailT = v; } };
}
