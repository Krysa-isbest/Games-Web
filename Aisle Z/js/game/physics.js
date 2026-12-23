// Physics (Rapier, WASM): the shop's fixed colliders, the local player's character controller, and on the host the
// bodies of dropped and thrown items (design 21.1 lazy physics: a body exists only while an item moves, and is
// removed after 1 s at rest; then the item is a static model again).
// Fixed colliders are triangle meshes, never big boxes: Rapier's character controller sinks into large boxes
// (measured in Prism Plunderers).
let loading = null;
export function loadPhysics() {
  if (!loading) {
    loading = import('@dimforge/rapier3d-compat')
      .then(async m => { const R = m.default || m; await R.init(); return R; })
      .catch(e => { loading = null; throw e; });
  }
  return loading;
}
export const G = { WALL: 1, FIX: 2, PLAYER: 4, ITEM: 8, QUERY: 16 };
export const groups = (member, filter) => (((member & 0xffff) << 16) | (filter & 0xffff)) >>> 0;
const BOX_TRIS = [0, 4, 6, 0, 6, 2, 1, 3, 7, 1, 7, 5, 0, 1, 5, 0, 5, 4, 2, 6, 7, 2, 7, 3, 0, 2, 3, 0, 3, 1, 4, 5, 7, 4, 7, 6];
const GRAVITY = 9.81, BOUNCE = 0.15;

export class Physics {
  constructor(R) {
    this.R = R;
    this.world = new R.World({ x: 0, y: -GRAVITY, z: 0 });
    this.world.timestep = 1 / 60;
    this.ray = new R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    this.items = new Map();          // oid -> {body, col, rest, o, watch, v}
    this.hits = [];                  // hard hits of watched items since the last take: {o, speed, dir, flew}; reshape ends the watching
    this.acc = 0;
    this.static = [];
  }
  // boxes {x, y, z, w, h, d} (centres, full sizes) as fixed triangle meshes, in groups of 64
  addBoxes(list, member) {
    for (let i = 0; i < list.length; i += 64) {
      const v = [], ix = [];
      for (const b of list.slice(i, i + 64)) {
        const base = v.length / 3;
        for (let c = 0; c < 8; c++) v.push(b.x + (c & 1 ? 0.5 : -0.5) * b.w, b.y + (c & 2 ? 0.5 : -0.5) * b.h, b.z + (c & 4 ? 0.5 : -0.5) * b.d);
        for (const t of BOX_TRIS) ix.push(base + t);
      }
      const d = this.R.ColliderDesc.trimesh(new Float32Array(v), new Uint32Array(ix)).setCollisionGroups(groups(member, 0xffff));
      this.static.push(this.world.createCollider(d));
    }
  }
  // flat ground in 4 m tiles (big pieces make the controller sink)
  addGround(x0, z0, x1, z1) {
    const v = [], ix = [];
    for (let x = x0; x < x1; x += 4) for (let z = z0; z < z1; z += 4) {
      const b = v.length / 3, xa = Math.min(x + 4, x1), za = Math.min(z + 4, z1);
      v.push(x, 0, z, xa, 0, z, xa, 0, za, x, 0, za);
      ix.push(b, b + 2, b + 1, b, b + 3, b + 2);
    }
    this.static.push(this.world.createCollider(this.R.ColliderDesc.trimesh(new Float32Array(v), new Uint32Array(ix)).setCollisionGroups(groups(G.WALL, 0xffff))));
  }
  buildShop(shop, L) {
    this.clearShop();
    this.addGround(-1, -1, L.w + 1, L.h + 1);
    const walls = [], fixtures = [];
    for (const c of shop.colliders) { if (c.ground) continue; (c.fixture !== undefined ? fixtures : walls).push(c); }
    this.addBoxes(walls, G.WALL);
    this.addBoxes(fixtures, G.FIX);
  }
  clearShop() {
    for (const c of this.static) this.world.removeCollider(c, false);
    this.static = [];
    for (const it of this.items.values()) this.world.removeRigidBody(it.body);
    this.items.clear(); this.hits.length = 0;
  }
  // the same, but shelves and other furniture stop it too (pointing at things)
  castSolid(o, d, max) {
    this.ray.origin = o; this.ray.dir = d;
    const h = this.world.castRay(this.ray, max, true, undefined, groups(G.QUERY, G.WALL | G.FIX));
    return h ? h.timeOfImpact : max;
  }
  // first wall/door along a ray (the interaction ray is blocked by walls only, not by shelves)
  castWalls(o, d, max) {
    this.ray.origin = o; this.ray.dir = d;
    const h = this.world.castRay(this.ray, max, true, undefined, groups(G.QUERY, G.WALL));
    return h ? h.timeOfImpact : max;
  }

  // ---------- the local player ----------
  makePlayer(pos, radius, height) {
    const R = this.R;
    const half = (height - 2 * radius) / 2;
    const body = this.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(pos.x, pos.y + height / 2, pos.z));
    const col = this.world.createCollider(R.ColliderDesc.capsule(half, radius).setCollisionGroups(groups(G.PLAYER, G.WALL | G.FIX)), body);
    const ctl = this.world.createCharacterController(0.02);
    ctl.setUp({ x: 0, y: 1, z: 0 });
    ctl.setMaxSlopeClimbAngle(45 * Math.PI / 180);
    ctl.enableAutostep(0.3, 0.2, false);
    ctl.enableSnapToGround(0.3);
    ctl.setApplyImpulsesToDynamicBodies(false);
    ctl.setSlideEnabled(true);
    this.player = { body, col, ctl, radius, height, half };
    return this.player;
  }
  // the feet stay where they are, so the middle of the capsule moves too
  setPlayerHeight(h, pos) {
    const p = this.player; if (!p || Math.abs(p.height - h) < 1e-4) return;
    p.half = (h - 2 * p.radius) / 2; p.height = h;
    p.col.setHalfHeight(p.half);
    this.teleportPlayer(pos);
  }
  // can the capsule stand at this height here (for standing up from a crouch)?
  fits(pos, h) {
    const p = this.player;
    const shape = new this.R.Capsule((h - 2 * p.radius) / 2, p.radius - 0.02);
    return !this.world.intersectionWithShape({ x: pos.x, y: pos.y + h / 2 + 0.03, z: pos.z }, { x: 0, y: 0, z: 0, w: 1 }, shape, undefined, groups(G.QUERY, G.WALL | G.FIX));
  }
  movePlayer(pos, want) {
    const p = this.player;
    const go = w => {
      p.ctl.computeColliderMovement(p.col, w, undefined, groups(G.PLAYER, G.WALL | G.FIX));
      const c = p.ctl.computedMovement();
      return { x: c.x, y: c.y, z: c.z, h: Math.hypot(c.x, c.z), g: p.ctl.computedGrounded() };
    };
    // the controller sometimes trips over an edge between two floor triangles and stands still for a step (measured:
    // once in 140 m). Pushed a hair up instead of down it gets over; against a real wall both tries end the same
    let m = go(want);
    const wantH = Math.hypot(want.x, want.z);
    if (want.y < 0 && m.g && wantH > 1e-4 && m.h < wantH * 0.95) {
      const m2 = go({ x: want.x, y: 0.002, z: want.z });
      if (m2.h > m.h * 1.05 && m2.y < 0.01) m = { ...m2, g: true };
    }
    pos.x += m.x; pos.y += m.y; pos.z += m.z;
    // move the collider now, not at the next world step: at high frame rates several frames pass between steps,
    // and the next move must start from where the player really is (items do not collide with players)
    p.body.setTranslation({ x: pos.x, y: pos.y + p.height / 2, z: pos.z }, true);
    this.world.propagateModifiedBodyPositionsToColliders();
    return { m, grounded: m.g };
  }
  teleportPlayer(pos) {
    const p = this.player; if (!p) return;
    p.body.setTranslation({ x: pos.x, y: pos.y + p.height / 2, z: pos.z }, true);
    this.world.propagateModifiedBodyPositionsToColliders();
  }

  // ---------- dropped and thrown items (host) ----------
  // watch = the hit speed (m/s) worth reporting in hits, 0 = none
  addItem(o, ext, mass, vel, watch = 0) {
    const R = this.R;
    const body = this.world.createRigidBody(R.RigidBodyDesc.dynamic()
      .setTranslation(o.x, o.y, o.z).setRotation({ x: o.q[0], y: o.q[1], z: o.q[2], w: o.q[3] })
      .setLinvel(vel?.[0] || 0, vel?.[1] || 0, vel?.[2] || 0)
      .setAngvel({ x: (Math.random() - 0.5) * 6, y: (Math.random() - 0.5) * 6, z: (Math.random() - 0.5) * 6 })
      .setCcdEnabled(true).setLinearDamping(0.05).setAngularDamping(0.3));
    const col = this.world.createCollider(this.itemBox(ext, mass), body);
    this.items.set(o.o, { body, col, rest: 0, o, watch, v: null });
  }
  itemBox(ext, mass) {
    return this.R.ColliderDesc.cuboid(Math.max(0.01, ext[0] / 2), Math.max(0.01, ext[1] / 2), Math.max(0.01, ext[2] / 2))
      .setMass(Math.max(0.02, mass)).setFriction(0.7).setRestitution(BOUNCE)
      .setCollisionGroups(groups(G.ITEM, G.WALL | G.FIX | G.ITEM));
  }
  // an item that changed its form (a popped bag): new size and mass, and it loses most of its speed
  reshape(oid, ext, mass) {
    const it = this.items.get(oid);
    if (!it) return;                       // at rest already: only the picture changes
    this.world.removeCollider(it.col, true);
    it.col = this.world.createCollider(this.itemBox(ext, mass), it.body);
    const v = it.body.linvel(), w = it.body.angvel();
    it.body.setLinvel({ x: v.x * 0.35, y: v.y * 0.35, z: v.z * 0.35 }, true);
    it.body.setAngvel({ x: w.x * 0.4, y: w.y * 0.4, z: w.z * 0.4 }, true);
    it.watch = 0; it.rest = 0;
  }
  // a hit = the speed an item loses within one step (gravity taken out)
  watchHits(before) {
    for (const it of this.items.values()) {
      if (!it.watch) continue;
      const v = it.body.linvel();
      if (before) { it.v = { x: v.x, y: v.y, z: v.z }; continue; }
      const dx = v.x - it.v.x, dy = v.y - it.v.y + GRAVITY / 60, dz = v.z - it.v.z, d = Math.hypot(dx, dy, dz);
      const speed = d / (1 + BOUNCE);
      if (speed >= it.watch) { this.hits.push({ o: it.o.o, speed, flew: Math.hypot(it.v.x, it.v.y, it.v.z), dir: [dx / d, dy / d, dz / d] }); }
    }
  }
  // a thrown thing met a zombie: it bounces off a little and drops there
  stopItem(oid) { const it = this.items.get(oid); if (it) { const v = it.body.linvel(); it.body.setLinvel({ x: v.x * -0.12, y: Math.min(1, Math.abs(v.y) * 0.2), z: v.z * -0.12 }, true); } }
  removeItem(oid) { const it = this.items.get(oid); if (it) { this.world.removeRigidBody(it.body); this.items.delete(oid); } }
  // fixed 60 Hz steps; returns the objects that moved this frame (for the snapshot), marks rested ones
  step(dt) {
    this.acc = Math.min(this.acc + dt, 0.1);
    let steps = 0;
    while (this.acc >= 1 / 60) { this.watchHits(true); this.world.step(); this.watchHits(false); this.acc -= 1 / 60; steps++; }
    const moved = [];
    if (!steps) return moved;
    for (const [oid, it] of this.items) {
      const t = it.body.translation(), r = it.body.rotation(), o = it.o;
      o.x = t.x; o.y = t.y; o.z = t.z; o.q = [r.x, r.y, r.z, r.w];
      if (o.y < -2) { o.y = 0.2; it.body.setTranslation({ x: o.x, y: 0.3, z: o.z }, true); }
      const v = it.body.linvel(), w = it.body.angvel();
      o.spd = Math.hypot(v.x, v.y, v.z);
      const still = o.spd < 0.05 && Math.hypot(w.x, w.y, w.z) < 0.1;
      it.rest = still ? it.rest + steps / 60 : 0;
      o.moving = it.rest < 1;
      moved.push(o);
      if (!o.moving) this.removeItem(oid);           // at rest for 1 s: a static model again
    }
    return moved;
  }
}
