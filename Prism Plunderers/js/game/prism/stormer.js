// Stormer (DESIGN 10.7; the designer's Stormer.txt): a heavy air unit, 3000 health and heavy armour. It hovers high
// and circles you 24-34 m away. Its two side cannons fire massive explosive shells in turn (the right one, then the
// left 4 s later, 80 damage each with a blast); the lightning cannon on top charges for 1.6 s (it glows: the tell)
// and strikes for 200 every 20 s; the bay lets out 4 Flies when the fight starts and 4 more every 30 s. Its plates
// can be shot off (the hull under them takes more), and the crystal thruster underneath opens once both underside
// plates are gone: lose it and the Stormer comes down. A broken cannon stops firing.
import * as THREE from 'three';
import { PRISM } from './defs.js';
import { perceive, flyToward, turnToward, toWorld } from './robot.js';
import { groundY, patrol, checkFall, fallStep, finishFlyer, animateFlyer } from './drone.js';
import { yawOf } from '../move-math.js';

const D = PRISM.stormer, TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;

export const stormer = {
  init(r, ctx) {
    r.keep = lerp(D.keep[0], D.keep[1], ctx.rnd());
    r.alt = lerp(D.alt[0], D.alt[1], ctx.rnd());
    r.orbitA = ctx.rnd() * TAU; r.orbitW = (0.05 + 0.04 * ctx.rnd()) * (ctx.rnd() < 0.5 ? -1 : 1);
    r.side = -1;                         // -1: the right cannon first
    r.cannonT = 2.5; r.zapT = 7; r.zapCharge = -1; r.swarmT = 0; r.started = false;
  },
  step(r, ctx, dt) {
    const was = r.falling;
    checkFall(r);
    if (r.falling) {
      if (!was) { r.st = 0; ctx.director.sound('boom_big', r.pos); }      // (it comes down: fallStep allows 6 s for that)
      r.zapCharge = -1; fallStep(r, ctx, dt); return;
    }
    perceive(r, ctx, dt);
    const p = ctx.player;
    if (!r.hostile || !p) {
      patrol(r, ctx, dt, 18, D.alt[0], 2.2);
      r.zapCharge = -1;
      if (r.aware > 0 && r.sees && p) turnToward(r, yawOf(p.pos.x - r.pos.x, p.pos.z - r.pos.z), 0.8, dt);
    } else {
      // the fight starts: the first swarm
      if (!r.started) { r.started = true; release(r, ctx, p, D.swarm); r.swarmT = D.swarmEvery; ctx.director.sound('swarm', r.pos); }
      const tgt = r.sees ? p.pos : (r.lastSeen || p.pos);
      // it circles you from where it is: a point a little ahead round the circle, keep metres out (so it never
      // crosses over you to reach the far side; too close, and the point pushes it back out)
      r.orbitA = Math.atan2(r.pos.z - tgt.z, r.pos.x - tgt.x) + Math.sign(r.orbitW) * 0.35;
      const gy = groundY(r, ctx);
      flyToward(r, tgt.x + Math.cos(r.orbitA) * r.keep, Math.max(gy, tgt.y) + r.alt, tgt.z + Math.sin(r.orbitA) * r.keep, D.speed, D.accel, dt);
      turnToward(r, yawOf(tgt.x - r.pos.x, tgt.z - r.pos.z), 0.9, dt);
      // the cannons, in turn
      r.cannonT -= dt;
      if (r.cannonT <= 0 && r.sees && !p.dead) {
        const name = r.side < 0 ? 'cannonR' : 'cannonL';
        if (!r.broken[name]) {
          const m = toWorld(r, r.side < 0 ? -2.55 : 2.55, -0.15, 1.5);
          const lead = 0.35, aim = { x: p.pos.x + (p.vel?.x || 0) * lead + (ctx.rnd() - 0.5) * 1.5, y: p.pos.y + 0.6, z: p.pos.z + (p.vel?.z || 0) * lead + (ctx.rnd() - 0.5) * 1.5 };
          ctx.director.fireShell(m, aim, r);
        }
        r.side = -r.side;
        r.cannonT = D.cannonGap;
      }
      // the lightning cannon: charge (the tell), then strike
      if (r.zapCharge >= 0) {
        r.zapCharge += dt;
        if (r.broken.zapper) r.zapCharge = -1;
        else if (r.zapCharge >= D.zapCharge) {
          ctx.director.lightning(toWorld(r, 0, 1.55, 1.5), p, D.zapDamage, 'Stormer lightning');
          r.zapCharge = -1; r.zapT = D.zapCooldown;
        }
      } else {
        r.zapT -= dt;
        if (r.zapT <= 0 && r.sees && !r.broken.zapper && !p.dead && Math.hypot(p.pos.x - r.pos.x, p.pos.z - r.pos.z) < D.zapRange) {
          r.zapCharge = 0; ctx.director.sound('zapcharge', r.pos);
        }
      }
      // the swarm bay
      r.swarmT -= dt;
      if (r.swarmT <= 0) { release(r, ctx, p, D.swarm); r.swarmT = D.swarmEvery; ctx.director.sound('swarm', r.pos); }
    }
    // keep well above the ground and the roofs under it
    const gy = groundY(r, ctx);
    if (r.pos.y < gy + 7 && r.vel.y < 2) r.vel.y += 6 * dt;
    finishFlyer(r, ctx, dt);
  },
  animate(view, r, dt, alpha, dir) {
    animateFlyer(view, r, dt, alpha, dir);
    if (view.wrecked) return;
    for (const [name, g] of Object.entries(view.plates)) { const on = !r.broken[name]; if (g.visible !== on) g.visible = on; }
    const t = dir.time, k = r.zapCharge >= 0 ? Math.min(1, r.zapCharge / D.zapCharge) : 0;
    view.zapGlow.emissiveIntensity = r.dead || r.broken.zapper ? 0 : k > 0 ? 2 + 7 * k + Math.sin(t * 50) * 1.2 : 1.2;
    view.zapRing.scale.setScalar(1 + k * 0.6);
    if (k > 0 && Math.random() < 0.35) { view.zapMuzzle.getWorldPosition(_m); dir.fx.sparks(_m, 0xd9b8ff, 2, 3); }
    for (const [name, ring] of [['cannonL', view.ringL], ['cannonR', view.ringR]]) ring.visible = !r.broken[name] && !r.dead;
    view.coreMat.emissiveIntensity = r.dead ? 0 : 1.6 + Math.sin(t * 3 + r.phase) * 0.4;
  },
};

// the bay lets out n Flies (at most swarmMax of this Stormer's at a time), already after you
function release(r, ctx, p, n) {
  const mine = ctx.robots.filter(o => o.group === 'storm' + r.id && !o.dead).length;
  n = Math.min(n, D.swarmMax - mine);
  for (let i = 0; i < n; i++) {
    const at = toWorld(r, (i - (n - 1) / 2) * 1.3, -1.4, -2.2);
    ctx.director.spawn('fly', at, { yaw: r.yaw, hostile: true, target: p ? p.pos : r.pos, group: 'storm' + r.id });
  }
}
const _m = new THREE.Vector3();
