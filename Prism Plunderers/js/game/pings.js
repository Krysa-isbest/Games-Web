// Pings (part 12, DESIGN 12): the middle mouse button marks the spot (or the robot) under the crosshair for 12 s,
// with a label and the distance on the HUD, and a dot on the map. In a squad your squadmates see yours and you see
// theirs (net/remotes.js sends them); solo they still work as your own markers. One ping per player at a time.
import * as THREE from 'three';
import { PRISM } from './prism/defs.js';
import { G } from '../core/physics.js';
import { $, esc } from '../core/util.js';
import { S } from '../core/save.js';
import { Sfx } from './sfx.js';

export const PING = { life: 12, range: 260 };
const _v = new THREE.Vector3();

export class Pings {
  constructor() {
    this.list = [];                         // [{ who, name, x, y, z, kind: 'spot' | 'enemy', label, t, rid, e }]
    this.box = $('hud-pings');
    if (this.box) this.box.innerHTML = '';
  }
  // what the crosshair points at: a robot (an enemy ping on it) or a wall / the ground; null: nothing within range
  cast(p, cmd, prism, phys) {
    if (!cmd.aimO || !cmd.aimD) return null;
    const hit = prism.shoot(cmd.aimO, cmd.aimD, PING.range);
    if (hit.robot) return { x: hit.robot.pos.x, y: hit.robot.pos.y + 0.6, z: hit.robot.pos.z, kind: 'enemy', label: PRISM[hit.robot.type].name, rid: hit.robot.id };
    const w = phys.ray(cmd.aimO, cmd.aimD, PING.range, G.WORLD);
    if (!w) return null;
    return { x: cmd.aimO.x + cmd.aimD.x * w.t, y: cmd.aimO.y + cmd.aimD.y * w.t, z: cmd.aimO.z + cmd.aimD.z * w.t, kind: 'spot', label: '' };
  }
  // a ping from someone (who = their id; yours too)
  add(pg, who, name) {
    const old = this.list.find(q => q.who === who);
    if (old) this.drop(old);
    const q = { who, name: name || '', x: +pg.x, y: +pg.y, z: +pg.z, kind: pg.kind === 'enemy' ? 'enemy' : 'spot', label: String(pg.label || '').slice(0, 24), rid: pg.rid ?? null, t: PING.life, e: null };
    if (this.box) {
      q.e = document.createElement('div');
      q.e.className = 'ping ' + q.kind;
      this.box.append(q.e);
    }
    this.list.push(q);
    Sfx.ping(q.kind === 'enemy');
    return q;
  }
  drop(q) { const i = this.list.indexOf(q); if (i >= 0) this.list.splice(i, 1); q.e?.remove?.(); }
  // every frame: count down, follow a pinged robot, place the markers
  frame(dt, camera, p, prism) {
    const W = innerWidth / (S.hud || 1), H = innerHeight / (S.hud || 1);
    for (const q of [...this.list]) {
      q.t -= dt;
      if (q.t <= 0) { this.drop(q); continue; }
      if (q.rid !== null && prism) { const r = prism.robots.find(o => o.id === q.rid && !o.dead); if (r) { q.x = r.pos.x; q.y = r.pos.y + 0.6; q.z = r.pos.z; } }
      if (!q.e || !camera) continue;
      _v.set(q.x, q.y + 0.4, q.z).project(camera);
      const on = _v.z < 1 && Math.abs(_v.x) < 1.05 && Math.abs(_v.y) < 1.05;
      q.e.style.opacity = on ? String(Math.min(1, q.t / 1.5)) : '0';
      if (!on) continue;
      q.e.style.transform = `translate(${((_v.x + 1) / 2 * W).toFixed(0)}px, ${((1 - _v.y) / 2 * H).toFixed(0)}px)`;
      const d = p ? Math.round(Math.hypot(q.x - p.pos.x, q.y - p.pos.y, q.z - p.pos.z)) : 0;
      const html = `<i></i><b>${esc(q.label || (q.name ? q.name : 'Here'))}</b><span>${q.name && q.label ? esc(q.name) + ' · ' : ''}${d} m</span>`;
      if (q.html !== html) { q.html = html; q.e.innerHTML = html; }
    }
  }
  // for the map
  dots() { return this.list.map(q => ({ x: q.x, z: q.z, kind: 'ping ' + q.kind, label: '' })); }
  dispose() { for (const q of [...this.list]) this.drop(q); }
}
