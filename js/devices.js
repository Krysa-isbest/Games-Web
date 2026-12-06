// Placed devices, link groups (chains of up to 10 with a delay per step), link lines and beacons.
import * as THREE from 'three';
import * as P from './physics.js';
import { buildModel, poseRocket } from './models.js';
import { predictFlight } from './rocket.js';
import { blastItem } from './catalog.js';

export const MAX_LINK = 10;
export const MAX_DEVICES = 40;
export const GROUP_COLORS = ['#ff7a1a', '#3ec7ff', '#ff4fd8', '#9be33a', '#ffd23a', '#a27bff'];
export const GROUP_NAMES = 'ABCDEF';
export const DEFAULT_DELAY = 0.5;
export const SPENT_LIFE = 60;   // s of game time a spent launcher stays on the range

function beaconTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.translate(32, 32);
  g.rotate(Math.PI / 4);
  g.strokeStyle = '#ffffff'; g.lineWidth = 6;
  g.strokeRect(-17, -17, 34, 34);
  g.fillStyle = 'rgba(255,255,255,0.55)';
  g.fillRect(-8, -8, 16, 16);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Devices {
  constructor(world) {
    this.world = world;
    this.list = [];
    this.nextId = 1;
    this.groups = GROUP_COLORS.map((css, i) => ({ i, name: GROUP_NAMES[i], css, color: new THREE.Color(css), slots: [] }));
    this.current = 0;
    this.onChange = () => {};
    const n = GROUP_COLORS.length * MAX_LINK * 2;
    this.lineGeo = new THREE.BufferGeometry();
    this.lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.lineGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.lineGeo.setDrawRange(0, 0);
    this.lines = new THREE.LineSegments(this.lineGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95, depthTest: false, fog: false }));
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 9;
    world.scene.add(this.lines);
    this.tex = typeof document !== 'undefined' && document.createElement ? beaconTexture() : null;
  }

  // id: given by the multiplayer host (or a save), so every screen calls a device by the same number
  place(item, pos, yaw, elev, id) {
    if (this.list.filter(d => !d.fired).length >= MAX_DEVICES) return null;
    if (id == null || this.byId(id)) id = this.nextId;
    this.nextId = Math.max(this.nextId, id + 1);
    const model = buildModel(item);
    model.position.copy(pos);
    model.rotation.y = yaw;
    if (item.kind === 'rocket') poseRocket(model, item, elev);
    this.world.scene.add(model);
    const beacon = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex, color: 0xcfc9be, depthTest: false, sizeAttenuation: false, transparent: true, fog: false }));
    beacon.scale.set(0.022, 0.022, 1);
    beacon.renderOrder = 10;
    beacon.position.copy(pos);
    beacon.position.y += model.userData.height + Math.max(0.35, model.userData.radius * 0.35);
    this.world.scene.add(beacon);
    const dev = { id, item, pos: pos.clone(), yaw, elev, model, beacon, fired: false, B: P.makeBlast(blastItem(item)) };
    if (item.kind === 'rocket') dev.flight = predictFlight(item.rocket, pos, yaw, elev);
    this.list.push(dev);
    this.refresh();
    return dev;
  }

  // Where this device's blast will happen (rockets: the predicted impact)
  blastPoint(dev) { return dev.flight ? dev.flight.impact : dev.pos; }

  remove(dev) {
    this.unlink(dev, true);
    this.world.scene.remove(dev.model, dev.beacon);
    dev.beacon.material.dispose();
    const i = this.list.indexOf(dev);
    if (i >= 0) this.list.splice(i, 1);
    this.refresh();
  }
  // a fired device: its beacon goes, the model may stay (spent tubes, empty rails)
  spend(dev, keepModel) {
    dev.fired = true;
    dev.spentAge = 0;
    this.unlink(dev, true);
    this.world.scene.remove(dev.beacon);
    if (!keepModel) this.world.scene.remove(dev.model);
    this.refresh();
  }
  // spent devices: an empty rail or tube stays SPENT_LIFE s of game time, then sinks into the sand
  // and leaves the list (it can never be picked up: aim() skips fired devices)
  ageSpent(dt) {
    for (const d of [...this.list]) {
      if (!d.fired || d.spentAge == null) continue;
      d.spentAge += dt;
      const k = (d.spentAge - SPENT_LIFE) / 2;
      if (k > 0) d.model.position.y = d.pos.y - k * (d.model.userData.height + 0.5);
      if (k >= 1) this.remove(d);
    }
  }
  // the ground is reset: every spent model goes now
  dropSpent() { for (const d of [...this.list]) if (d.fired) this.remove(d); }
  clearAll() {
    for (const d of [...this.list]) { this.world.scene.remove(d.model, d.beacon); d.beacon.material.dispose(); }
    this.list.length = 0;
    this.nextId = 1;
    this.groups.forEach(g => g.slots.length = 0);
    this.refresh();
  }

  // The device the crosshair is on: smallest angle to the ray, inside a cone that never gets thinner
  // than ~0.8 degrees (so far devices are still easy to hit).
  aim(origin, dir) {
    let best = null, bestScore = 1;
    const v = new THREE.Vector3();
    for (const d of this.list) {
      if (d.fired) continue;
      v.copy(d.pos); v.y += d.model.userData.height * 0.5;
      v.sub(origin);
      const dist = v.length();
      if (dist < 0.2) continue;
      const ang = Math.acos(Math.min(1, v.dot(dir) / dist));
      const tol = Math.max(Math.atan(d.model.userData.radius * 1.4 / dist), 0.014);
      const score = ang / tol;
      if (score < bestScore) { bestScore = score; best = d; }
    }
    return best;
  }

  groupOf(dev) { return this.groups.find(g => g.slots.some(s => s.dev === dev)) || null; }
  byId(id) { return this.list.find(d => d.id === id) || null; }

  // The link groups as plain data ([[id, delay], ...] per group), and back: multiplayer keeps them equal
  groupsTable() { return this.groups.map(g => g.slots.map(s => [s.dev.id, s.delay])); }
  setGroups(table) {
    this.groups.forEach((g, i) => {
      g.slots = [];
      for (const [id, delay] of table[i] || []) {
        const dev = this.byId(id);
        if (dev && !dev.fired && g.slots.length < MAX_LINK && !this.groupOf(dev)) g.slots.push({ dev, delay: g.slots.length ? delay : 0 });
      }
    });
    this.refresh();
  }

  // Right click with the detonator: toggle the device in a group (the current one). Returns a log message.
  link(dev, gi = this.current) {
    const g = this.groups[gi];
    const own = this.groupOf(dev);
    if (own === g) { this.unlink(dev); return `UNLINKED ${dev.item.name.toUpperCase()} FROM ${g.name}`; }
    if (g.slots.length >= MAX_LINK) return `GROUP ${g.name} IS FULL (${MAX_LINK}/${MAX_LINK})`;
    if (own) this.unlink(dev, true);
    g.slots.push({ dev, delay: g.slots.length ? DEFAULT_DELAY : 0 });
    this.refresh();
    return `LINKED ${dev.item.name.toUpperCase()} → ${g.name} (${g.slots.length}/${MAX_LINK})`;
  }
  unlink(dev, quiet) {
    for (const g of this.groups) {
      const k = g.slots.findIndex(s => s.dev === dev);
      if (k >= 0) { g.slots.splice(k, 1); if (g.slots.length) g.slots[0].delay = 0; }
    }
    if (!quiet) this.refresh();
  }
  clearGroup(i) { this.groups[i].slots.length = 0; this.refresh(); }
  setCurrent(i) { this.current = Math.max(0, Math.min(this.groups.length - 1, i)); this.refresh(); }
  nextFreeGroup() {
    const g = this.groups.find(x => !x.slots.length && x.i !== this.current) || this.groups[(this.current + 1) % this.groups.length];
    this.setCurrent(g.i);
    return g;
  }
  setDelay(gi, k, d) { const s = this.groups[gi].slots[k]; if (s) { s.delay = Math.max(0, Math.min(30, Math.round(d * 10) / 10)); this.refresh(); } }
  move(gi, from, to) {
    const sl = this.groups[gi].slots;
    if (from === to || from < 0 || to < 0 || from >= sl.length || to >= sl.length) return;
    const [s] = sl.splice(from, 1);
    sl.splice(to, 0, s);
    sl.forEach((x, i) => { if (i === 0) x.delay = 0; else if (x.delay === 0) x.delay = DEFAULT_DELAY; });
    this.refresh();
  }

  refresh() {
    // beacon colours
    for (const d of this.list) {
      if (d.fired) continue;
      const g = this.groupOf(d);
      d.beacon.material.color.set(g ? g.css : '#cfc9be');
      d.group = g ? g.i : -1;
    }
    // link lines: device to device in chain order, from just above each device
    const P3 = this.lineGeo.attributes.position.array, C3 = this.lineGeo.attributes.color.array;
    let n = 0;
    for (const g of this.groups) {
      for (let k = 1; k < g.slots.length; k++) {
        const a = g.slots[k - 1].dev, b = g.slots[k].dev;
        for (const [d, o] of [[a, 0], [b, 1]]) {
          const i = (n * 2 + o) * 3;
          P3[i] = d.beacon.position.x; P3[i + 1] = d.beacon.position.y; P3[i + 2] = d.beacon.position.z;
          C3[i] = g.color.r * 1.6; C3[i + 1] = g.color.g * 1.6; C3[i + 2] = g.color.b * 1.6;
        }
        n++;
      }
    }
    this.lineGeo.setDrawRange(0, n * 2);
    this.lineGeo.attributes.position.needsUpdate = true;
    this.lineGeo.attributes.color.needsUpdate = true;
    this.onChange();
  }

  // Beacons: the aimed device pulses, the current group's devices blink gently
  update(time, aimed) {
    for (const d of this.list) {
      if (d.fired) continue;
      let s = 0.022;
      if (d === aimed) s = 0.034 + Math.sin(time * 10) * 0.005;
      else if (d.group === this.current) s = 0.024 + Math.sin(time * 4) * 0.002;
      d.beacon.scale.set(s, s, 1);
    }
  }
}
