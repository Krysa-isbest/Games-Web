// Part 7: shopping carts. They stand outside some of the stores. Push one (E), and it scoops up the junk
// it rolls over (4 parts). Push it into your house and it unloads. A fast cart knocks people over.
// Bombs and cars tip it over and the parts spill. The host (or a solo game) runs them; friends mirror.
import * as THREE from 'three';

export const CART_CAP = 4;
const REACH_C = 0.62;     // a cart is a circle this big for walls and people
const AHEAD = 1.05;       // the cart's middle, in front of whoever pushes it
const BED_Y = 0.52;       // the floor of the basket
const RAM_SPEED = 4.4;    // faster than this, a cart knocks people over
const HANDLES = [0xc8302a, 0x2f5fa8, 0xd9a520, 0x3f7a4a, 0xe07a20];

export function initCarts(G) {
  const { scene } = G;
  const lam = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });
  // wire mesh: a grid drawn on a canvas, holes cut out with alphaTest
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const x2 = cv.getContext('2d'); x2.strokeStyle = '#d8dde2'; x2.lineWidth = 5;
  for (let n = 0; n <= 64; n += 16) { x2.beginPath(); x2.moveTo(n, 0); x2.lineTo(n, 64); x2.stroke(); x2.beginPath(); x2.moveTo(0, n); x2.lineTo(64, n); x2.stroke(); }
  const wireTex = new THREE.CanvasTexture(cv); wireTex.wrapS = wireTex.wrapT = THREE.RepeatWrapping;
  const M = { wire: lam(0xc4cad0, { map: wireTex, alphaTest: 0.5, side: THREE.DoubleSide }), steel: lam(0xb8bec4), dark: lam(0x2a2a2e), tyre: lam(0x1a1a1a) };
  const bx = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; return o; };
  const panel = (w, h, rep, x, y, z, ry, rx = 0) => {
    const t = wireTex.clone(); t.needsUpdate = true; t.repeat.set(rep[0], rep[1]);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), M.wire.clone()); m.material.map = t;
    m.position.set(x, y, z); m.rotation.set(rx, ry, 0); return m;
  };

  // local +Z is the front (away from the pusher); the handle is at -Z
  function cartMesh(handleCol) {
    const g = new THREE.Group();
    const W = 0.62, L = 0.92, y0 = BED_Y, y1 = 1.0;
    g.add(panel(W, L, [4, 6], 0, y0, 0, 0, -Math.PI / 2));                         // basket floor
    g.add(panel(L, y1 - y0, [6, 3], -W / 2, (y0 + y1) / 2, 0, Math.PI / 2));        // sides
    g.add(panel(L, y1 - y0, [6, 3], W / 2, (y0 + y1) / 2, 0, Math.PI / 2));
    g.add(panel(W, y1 - y0, [4, 3], 0, (y0 + y1) / 2, L / 2, 0));                   // front and back
    g.add(panel(W, y1 - y0, [4, 3], 0, (y0 + y1) / 2, -L / 2, 0));
    for (const sx of [-W / 2, W / 2]) g.add(bx(0.03, 0.03, L, M.steel, sx, y1, 0), bx(0.03, 0.03, L, M.steel, sx, y0, 0));   // rims
    for (const sz of [-L / 2, L / 2]) g.add(bx(W, 0.03, 0.03, M.steel, 0, y1, sz), bx(W, 0.03, 0.03, M.steel, 0, y0, sz));
    for (const [sx, sz] of [[-W / 2, -L / 2], [W / 2, -L / 2], [-W / 2, L / 2], [W / 2, L / 2]]) g.add(bx(0.03, y1 - 0.1, 0.03, M.steel, sx, (y1 + 0.1) / 2, sz * 0.92));   // legs
    g.add(bx(W * 0.9, 0.03, L * 0.9, M.steel, 0, 0.18, 0));                          // the bottom rack
    for (const sx of [-0.2, 0.2]) g.add(bx(0.03, 0.2, 0.03, M.steel, sx, y1 + 0.08, -L / 2 - 0.08));   // handle posts
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, W * 0.8, 8), lam(handleCol));
    grip.rotation.z = Math.PI / 2; grip.position.set(0, y1 + 0.18, -L / 2 - 0.1); grip.castShadow = true; g.add(grip);
    for (const [sx, sz] of [[-0.24, -0.36], [0.24, -0.36], [-0.24, 0.36], [0.24, 0.36]]) {   // casters
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.04, 10), M.tyre);
      w.rotation.z = Math.PI / 2; w.position.set(sx, 0.07, sz); g.add(w);
      g.add(bx(0.02, 0.1, 0.02, M.dark, sx, 0.14, sz));
    }
    return g;
  }

  // ---------- The carts: one outside every other store, beside the shop door ----------
  const carts = [];
  G.stores.forEach((st, k) => {
    if (k % 2) return;
    const side = (k % 4 === 0 ? 1 : -1);
    const p = st.L(side * 3.3, st.hd + 1.4), yaw = Math.atan2(st.s.x * side, st.s.z * side);
    const root = new THREE.Group(), tilt = new THREE.Group(), load = new THREE.Group();
    tilt.add(cartMesh(HANDLES[carts.length % HANDLES.length]), load); root.add(tilt);
    root.position.set(p.x, 0, p.z); root.rotation.y = yaw; scene.add(root);
    carts.push({ i: carts.length, root, tilt, load, pos: root.position, yaw, vel: new THREE.Vector3(), vy: 0, parts: [], pusher: null,
      state: 'ok', tipT: 0, roll: 0, rollTo: 0, last: root.position.clone(), speed: 0, loadKey: '', np: null, nyaw: 0, nroll: 0, house: null, team: undefined, ghost: false });
  });

  // the junk lying in the basket
  function drawLoad(c) {
    const key = c.parts.join('.');
    if (key === c.loadKey) return;
    c.loadKey = key;
    for (const ch of [...c.load.children]) c.load.remove(ch);
    c.parts.forEach((k, n) => {
      const m = G.partMesh(k);
      m.position.set((n % 2 ? 0.14 : -0.14), BED_Y + G.partOff(k) + Math.floor(n / 2) * 0.16, n < 2 ? 0.2 : -0.18);
      m.rotation.y = n * 1.3; c.load.add(m);
    });
  }
  const fwdX = y => Math.sin(y), fwdZ = y => Math.cos(y);

  // ---------- Pushing ----------
  function grab(ch, c) {
    if (!c || c.state !== 'ok' || ch.ghost) return false;
    if (c.pusher && c.pusher !== ch) return false;
    if (ch.cart && ch.cart !== c) release(ch);
    c.pusher = ch; ch.cart = c;
    c.yaw = Math.atan2(c.pos.x - ch.pos.x, c.pos.z - ch.pos.z);
    return true;
  }
  function release(ch, push = 0) {
    const c = ch.cart; if (!c) return;
    ch.cart = null;
    if (c.pusher === ch) { c.pusher = null; c.vel.set(fwdX(c.yaw) * push, 0, fwdZ(c.yaw) * push); }
  }
  // the cart someone looks at, close enough to grab
  function lookCart(ch, eye, dir, reach) {
    let best = null, bs = -Infinity;
    for (const c of carts) {
      if (c.state !== 'ok' || (c.pusher && c.pusher !== ch)) continue;
      const dx = c.pos.x - eye.x, dy = c.pos.y + 0.8 - eye.y, dz = c.pos.z - eye.z, d = Math.hypot(dx, dy, dz);
      if (d > reach || d < 1e-3) continue;
      const dot = (dx * dir.x + dy * dir.y + dz * dir.z) / d;
      if (dot < (d < 1.3 ? 0.2 : 0.6)) continue;
      const s = dot - d * 0.05; if (s > bs) { bs = s; best = c; }
    }
    return best;
  }
  // a part in your hands goes into the basket you push
  function putIn(ch) {
    const c = ch.cart;
    if (!c || ch.held !== 'part' || c.parts.length >= CART_CAP) return false;
    c.parts.push(ch.heldKind); G.clearHeld(ch); drawLoad(c);
    return true;
  }
  // the cart sits in front of whoever pushes it; walls stop it, and the pusher with it
  const proxy = { pos: new THREE.Vector3(), ghost: false, house: null, team: undefined };
  function follow(c, ch, dt, local) {
    let df = ch.face - c.yaw; df = Math.atan2(Math.sin(df), Math.cos(df));
    c.yaw += Math.max(-4 * dt, Math.min(4 * dt, df));   // (slow enough that spinning it doesn't count as ramming)
    const tx = ch.pos.x + fwdX(c.yaw) * AHEAD, tz = ch.pos.z + fwdZ(c.yaw) * AHEAD;
    proxy.pos.set(tx, ch.pos.y, tz); proxy.house = ch.house; proxy.team = ch.team;
    G.collideCart(proxy, REACH_C);
    const ox = proxy.pos.x - tx, oz = proxy.pos.z - tz;
    if (local && (ox || oz)) { ch.pos.x += ox; ch.pos.z += oz; G.collide(ch); }
    c.pos.set(ch.pos.x + fwdX(c.yaw) * AHEAD, ch.pos.y, ch.pos.z + fwdZ(c.yaw) * AHEAD);
    if (!local) { c.pos.x = proxy.pos.x; c.pos.z = proxy.pos.z; }
    c.pos.y = G.floorAt(c.pos.x, ch.pos.y + 0.2, c.pos.z);   // stays on the ground when you jump
  }
  // a cart nobody pushes rolls to a stop, falls, and gets shoved by people walking into it
  function roll(c, dt) {
    c.vel.multiplyScalar(Math.max(0, 1 - 2.5 * dt));
    c.pos.x += c.vel.x * dt; c.pos.z += c.vel.z * dt;
    c.vy -= 20 * dt; c.pos.y += c.vy * dt;
    proxy.pos.copy(c.pos); proxy.house = null; proxy.team = undefined;
    G.collideCart(proxy, REACH_C);
    if (proxy.pos.x !== c.pos.x || proxy.pos.z !== c.pos.z) { c.vel.x *= -0.3; c.vel.z *= -0.3; }
    c.pos.x = proxy.pos.x; c.pos.z = proxy.pos.z;
    const fl = G.floorAt(c.pos.x, c.pos.y, c.pos.z);
    if (c.pos.y <= fl) { c.pos.y = fl; c.vy = 0; }
  }
  // people can't walk through a cart. A free one gets shoved along; a pushed one shoves you.
  function pushChar(ch) {
    if (ch.ghost) return;
    for (const c of carts) {
      if (c === ch.cart || c.state === 'gone') continue;
      if (Math.abs(ch.pos.y - c.pos.y) > 1.1) continue;
      const dx = ch.pos.x - c.pos.x, dz = ch.pos.z - c.pos.z, d = Math.hypot(dx, dz), min = REACH_C + G.RAD - 0.12;
      if (d >= min || d < 1e-4) continue;
      const o = min - d, nx = dx / d, nz = dz / d;
      if (!c.pusher && c.state === 'ok' && !G.isClient()) { c.pos.x -= nx * o * 0.7; c.pos.z -= nz * o * 0.7; ch.pos.x += nx * o * 0.3; ch.pos.z += nz * o * 0.3; }
      else { ch.pos.x += nx * o; ch.pos.z += nz * o; }
    }
  }

  // ---------- Tipping over ----------
  function tip(c, vx, vz, vy, by) {
    if (c.state !== 'ok') return;
    if (c.pusher) { c.pusher.cart = null; c.pusher = null; }
    c.state = 'tipped'; c.tipT = 5; c.rollTo = (Math.random() < 0.5 ? -1 : 1) * Math.PI / 2;
    G.sfx('clang', c.pos, { pitch: 1.7 });
    c.vel.set(vx, 0, vz); c.vy = vy;
    for (const k of c.parts) {
      const a = Math.random() * Math.PI * 2, s = 2 + Math.random() * 3;
      G.spawnItem('part', c.pos.x, c.pos.z, new THREE.Vector3(vx * 0.5 + Math.cos(a) * s, 4 + Math.random() * 3, vz * 0.5 + Math.sin(a) * s), c.pos.y + 0.9, k);
    }
    if (c.parts.length && by) G.say(`💥 ${by} tipped over a cart full of junk!`);
    c.parts = []; drawLoad(c);
  }
  function onBlast(p, R) {
    if (R <= 0) return;
    for (const c of carts) {
      const dx = c.pos.x - p.x, dz = c.pos.z - p.z, d = Math.hypot(dx, c.pos.y + 0.5 - p.y, dz);
      if (d > R * 1.6 + 1) continue;
      const k = 10 / (d + 1) + 3, h = Math.max(0.3, Math.hypot(dx, dz));
      tip(c, dx / h * k, dz / h * k, 5, 'A bomb');
    }
  }
  function carHits() {
    for (const v of G.vehicles()) {
      if (v.state !== 'drive' || v.speed < 1.5) continue;
      for (const c of carts) {
        if (c.state !== 'ok') continue;
        const dx = c.pos.x - v.root.position.x, dz = c.pos.z - v.root.position.z;
        const f = dx * v.hx + dz * v.hz, l = -dx * v.hz + dz * v.hx;
        if (Math.abs(f) < v.hl + 0.4 && Math.abs(l) < v.hw + 0.4) {
          const side = l >= 0 ? 1 : -1;
          tip(c, v.hx * v.speed * 1.3 - v.hz * side * 4, v.hz * v.speed * 1.3 + v.hx * side * 4, 5, v.kind === 'mail' ? 'The mail truck' : 'A car');
        }
      }
    }
  }

  // ---------- Scooping, unloading, ramming ----------
  function scoop(c) {
    if (c.parts.length >= CART_CAP) return;
    for (let n = G.items.length - 1; n >= 0 && c.parts.length < CART_CAP; n--) {
      const it = G.items[n];
      if (it.type !== 'part' || it.chute) continue;
      const dx = it.pos.x - c.pos.x, dz = it.pos.z - c.pos.z;
      if (dx * dx + dz * dz > 0.5 * 0.5) continue;
      const rel = it.pos.y - c.pos.y;
      // rolling over junk on the ground, or a part thrown into the basket
      if ((c.speed > 0.6 && rel < 0.7 && Math.abs(it.vel.y) < 1) || (it.thrown && rel > BED_Y - 0.1 && rel < 1.4 && it.vel.y < 0)) {
        c.parts.push(it.kind); G.removeItem(it); G.sfx('rattle', c.pos);
      }
    }
    drawLoad(c);
  }
  function unload(c) {
    const ch = c.pusher;
    if (!ch || !c.parts.length) return;
    const h = ch.house;
    if (h.destroyed || !G.inside(h, c.pos)) return;
    const n = c.parts.length;
    for (const k of c.parts) h.parts[k]++;
    c.parts = []; drawLoad(c); G.refreshPile(h); G.sfx('ding', c.pos);
    G.tell(ch,`🛒 Unloaded ${n} part${n > 1 ? 's' : ''} at home.`);
  }
  function ram(c) {
    if (c.speed < RAM_SPEED) return;
    const vx = (c.pos.x - c.last.x), vz = (c.pos.z - c.last.z), vl = Math.hypot(vx, vz) || 1;
    const hx = vx / vl, hz = vz / vl, by = c.pusher;
    for (const o of G.chars) {
      if (o === by || o.ghost || (o.cartT || 0) > G.clock() || G.isMate(by, o)) continue;
      const dx = o.pos.x - c.pos.x, dz = o.pos.z - c.pos.z;
      if (Math.hypot(dx, dz) > REACH_C + G.RAD + 0.05 || Math.abs(o.pos.y - c.pos.y) > 1) continue;
      if (dx * hx + dz * hz < 0) continue;   // only what is in front of it
      o.cartT = G.clock() + 1;
      const side = (-dx * hz + dz * hx) >= 0 ? 1 : -1;
      G.knock(o, hx * 7 - hz * side * 3, hz * 7 + hx * side * 3, 3.5, 0.6, by ? `Rammed by ${by.name}'s cart!` : 'Hit by a runaway cart!');
      if (by) G.tell(by, `You rammed ${o.name}!`);
    }
    for (const n of G.npcs()) {
      if (n.state === 'down') continue;
      const dx = n.pos.x - c.pos.x, dz = n.pos.z - c.pos.z;
      if (Math.hypot(dx, dz) < REACH_C + 0.4 && dx * hx + dz * hz > 0) G.knockNpc(n, hx * 6, hz * 6, 1.6);
    }
  }

  function draw(c, dt) {
    c.root.rotation.y = c.yaw;
    c.roll += (c.rollTo - c.roll) * Math.min(1, dt * 9);
    c.tilt.rotation.z = c.roll;
    c.tilt.position.y = Math.abs(Math.sin(c.roll)) * 0.31;
  }

  // ---------- Per frame (host / solo) ----------
  function update(dt) {
    if (G.isClient()) { mirror(dt); return; }
    for (const c of carts) {
      c.last.copy(c.pos);
      const ch = c.pusher;
      if (ch && (ch.ghost || ch.stun > 0.25 || ch.cart !== c || !G.chars.includes(ch))) { if (ch.cart === c) ch.cart = null; c.pusher = null; }
      if (c.state === 'tipped') {
        roll(c, dt);
        if ((c.tipT -= dt) <= 0) { c.state = 'ok'; c.rollTo = 0; }
      } else if (c.pusher) follow(c, c.pusher, dt, !c.pusher.remote);
      else roll(c, dt);
      c.speed = Math.hypot(c.pos.x - c.last.x, c.pos.z - c.last.z) / Math.max(1e-4, dt);
      if (c.state === 'ok') { scoop(c); unload(c); ram(c); }
      draw(c, dt);
    }
    carHits();
  }
  function idle(dt) { for (const c of carts) draw(c, dt); }

  // ---------- Online ----------
  const r2 = x => Math.round(x * 100) / 100;
  function snap() {
    return carts.map(c => [r2(c.pos.x), r2(c.pos.y), r2(c.pos.z), r2(c.yaw), c.state === 'tipped' ? r2(c.rollTo) : 0, c.pusher ? c.pusher.i : -1, c.parts.join('.')]);
  }
  // friends: everyone's carts come from the host, but the one you push follows you right here
  function apply(s, me, bySlot, lockUntil) {
    if (!Array.isArray(s)) return;
    s.forEach((e, i) => {
      const c = carts[i]; if (!c) return;
      c.np = c.np || new THREE.Vector3(); c.np.set(e[0], e[1], e[2]); c.nyaw = e[3]; c.rollTo = e[4]; c.state = e[4] ? 'tipped' : 'ok';
      let who = e[5] >= 0 ? bySlot(e[5]) || null : null;
      if (who === me && G.clock() < lockUntil) who = null;        // you just let go; the host hasn't heard yet
      if (me.cart === c && who !== me && G.clock() >= lockUntil) me.cart = null;
      if (c.pusher && c.pusher !== who && c.pusher.cart === c) c.pusher.cart = null;
      c.pusher = who; if (who) who.cart = c;
      c.parts = e[6] ? e[6].split('.') : []; drawLoad(c);
    });
  }
  function mirror(dt) {
    const k = 1 - Math.exp(-14 * dt), me = G.chars[0];
    for (const c of carts) {
      c.last.copy(c.pos);
      if (me && c.pusher === me && c.state === 'ok') follow(c, me, dt, true);
      else if (c.np) { c.pos.lerp(c.np, k); c.yaw += Math.atan2(Math.sin(c.nyaw - c.yaw), Math.cos(c.nyaw - c.yaw)) * k; }
      draw(c, dt);
    }
  }

  // ---------- Bots ----------
  // a free cart worth walking to: 2+ loose parts lie near it. Grabs it once there. Returns where to walk, or null.
  function botWant(ch) {
    const ai = ch.ai;
    if ((ai.cartCD || 0) > G.clock() || ch.held) return null;
    let best = null, bd = 14;
    for (const c of carts) {
      if (c.state !== 'ok' || c.pusher) continue;
      const d = Math.hypot(c.pos.x - ch.pos.x, c.pos.z - ch.pos.z);
      if (d >= bd) continue;
      let loose = 0;
      for (const it of G.items) if (it.type === 'part' && !it.chute && Math.hypot(it.pos.x - c.pos.x, it.pos.z - c.pos.z) < 22) loose++;
      if (loose >= 2) { bd = d; best = c; }
    }
    if (!best) { ai.cartCD = G.clock() + 4; return null; }
    if (bd < 1.5) { grab(ch, best); ai.cartT = 0; ai.cartGoal = null; return null; }
    return best.pos;
  }
  // pushing a cart: drive over loose parts, go home when it's full (or after a while), let go once it's empty at home
  function botDrive(ch, dt) {
    const c = ch.cart, ai = ch.ai, h = ch.house;
    ai.cartT = (ai.cartT || 0) + dt;
    if (!c || c.state !== 'ok') { ch.cart = null; return null; }
    if (!c.parts.length && G.inside(h, ch.pos)) { release(ch); ai.cartCD = G.clock() + 15; return null; }
    if (ai.cartT > 50) { release(ch); ai.cartCD = G.clock() + 20; return null; }   // stuck somewhere: give up
    if (c.parts.length >= CART_CAP || (c.parts.length && ai.cartT > 30)) return h.center;
    let best = null, bd = 25;
    for (const it of G.items) {
      if (it.type !== 'part' || it.chute || it.pos.y > c.pos.y + 0.8 || !G.reachable(ch, it)) continue;
      const d = Math.hypot(it.pos.x - c.pos.x, it.pos.z - c.pos.z);
      if (d < bd) { bd = d; best = it; }
    }
    if (best !== ai.cartItem) { ai.cartItem = best; ai.cartItemT = 0; }
    if (best && (ai.cartItemT += dt) > 8) { ai.skip.set(best, G.clock() + 25); ai.cartItem = null; best = null; }   // can't roll over it (against a wall?): forget it
    if (best) return best.pos;
    if (c.parts.length) return h.center;
    release(ch); ai.cartCD = G.clock() + 15; return null;
  }

  return { carts, update, idle, grab, release, lookCart, putIn, pushChar, onBlast, snap, apply, botWant, botDrive, CART_CAP };
}
