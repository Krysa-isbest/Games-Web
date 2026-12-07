// The range's saveable state: devices waiting to fire (with their link groups and delays) and the
// craters with their scorch marks. Kept apart from main.js so it can be tested without a browser.
import * as THREE from 'three';
import * as P from './physics.js';
import { itemById } from './catalog.js';
import { MAX_LINK } from './devices.js';

const r3 = (v) => Math.round(v * 1000) / 1000;

// withArmed: also devices already counting down in a chain (online sync: they are about to go off there too)
export function snapshotRange(devices, craters, withArmed = false) {
  // fired and armed (pending) devices are gone or about to be: only the ones still waiting are saved
  const devs = devices.list.filter(d => !d.fired && (withArmed || !d.pending));
  const index = new Map(devs.map((d, i) => [d, i]));
  return {
    devices: devs.map(d => ({ id: d.id, item: d.item.id, x: r3(d.pos.x), y: r3(d.pos.y), z: r3(d.pos.z), yaw: r3(d.yaw), elev: d.elev })),
    groups: devices.groups.map(g => ({ slots: g.slots.filter(s => index.has(s.dev)).map(s => ({ d: index.get(s.dev), delay: s.delay })) })),
    current: devices.current,
    craters: craters.serialize(),
  };
}

// Rebuild into empty devices and craters. Items the catalog no longer has are skipped.
// Returns the devices made, in save order (null for a skipped one).
export function rebuildRange(devices, craters, d) {
  for (const c of d.craters || []) {
    if (!(c.yieldKg > 0)) continue;
    const B = P.makeBlast({ kind: c.kind, yieldKg: c.yieldKg, fuelKg: c.fuelKg, burstHeight: c.burstHeight });
    craters.restore(B, c.x, c.z, c.age || 0, c.scorchT || 0.2);
  }
  const made = (d.devices || []).map(s => {
    const it = itemById(s.item);
    if (!it) return null;
    const elev = s.elev ?? it.rocket?.elev ?? 45;
    return devices.place(it, new THREE.Vector3(s.x, s.y, s.z), s.yaw || 0, elev, Number.isInteger(s.id) ? s.id : null);
  });
  (d.groups || []).forEach((g, gi) => {
    const grp = devices.groups[gi];
    if (!grp) return;
    for (const s of g.slots || []) {
      const dev = made[s.d];
      if (!dev || grp.slots.length >= MAX_LINK || devices.groupOf(dev)) continue;
      grp.slots.push({ dev, delay: grp.slots.length ? Math.max(0, Math.min(30, +s.delay || 0)) : 0 });
    }
  });
  devices.setCurrent(d.current || 0);
  return made;
}
