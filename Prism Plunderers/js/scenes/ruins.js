// The Ruins (parts 5 and 6): an 800 m ruined city, played as a raid (js/game/raid.js, DESIGN 6). You come down in a
// drop pod at one of six drop zones on the edge with the starting kit; the Prism patrol the streets, guard their
// posts and nests, and wake up as you come near (world/ruins/spawner.js). The map (M) and the compass show the
// districts, the landmarks and the three extraction points. 20 minutes to get out at one of them, or lose what you
// carry.
// With a squad (part 12): everyone comes down together at one drop zone once all have loaded, the leader's game
// runs the Prism and the loot (net/world.js), you see your squad (net/remotes.js), and when you are out you can
// watch a teammate until the squad is out too.
import * as THREE from 'three';
import { createPlayScene } from './play.js';
import { buildRuins } from '../world/ruins/build.js';
import { PrismSpawner } from '../world/ruins/spawner.js';
import { createRaid, giveStartKit, RAID } from '../game/raid.js';
import { loadoutEmpty, takeLoadout, bagSlots } from '../game/economy.js';
import { P } from '../core/save.js';
import { playerStats } from '../game/stats.js';
import { skillMods } from '../game/skills.js';
import { threat, scaleGroups, podTypes, citadelPlan } from '../game/pacing.js';
import { findLanding } from '../game/prism/citadel.js';
import { rng, $, esc } from '../core/util.js';
import { bus } from '../core/events.js';
import { UI } from '../ui/screens.js';
import { NET } from '../net/net.js';
import { raidStatus, raidLoaded, raidGo, raidAbort, note, Squad } from '../net/squad.js';
import { createRemotes } from '../net/remotes.js';
import { createWorldSync } from '../net/world.js';

// what you go in with: your loadout (part 8: it leaves the stash for good), or the free starting kit when it is
// empty; the backpack is as big as yours
function raidKit(p) {
  if (!loadoutEmpty()) { takeLoadout(p); return; }
  p.inv.bag = Array(bagSlots()).fill(null); p.inv.bagBase = bagSlots();
  giveStartKit(p);
}

export const RUINS_SEED = 3000;
export const SQUAD_WAIT = 45;                                // the leader waits this long for everyone to load

// (part 12) where squad member i comes down: the shared seed picks the drop zone, the squad stands side by side
export function dropSpot(world, coop, i) {
  const sp = { ...world.spawnPoint(rng(coop.seed), null) };
  const side = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 3.2, yaw = sp.yaw || 0;
  sp.x += Math.cos(yaw) * side; sp.z -= Math.sin(yaw) * side;
  return sp;
}

export default function createRuins() {
  return createPlayScene({
    id: 'ruins', label: 'The Ruins · raid', loading: 'Dropping into The Ruins', seed: RUINS_SEED,
    sky: { fog: 0.0042, shadowSpan: 60, far: 300 }, near: 0.1, far: 800, drawRange: 240,
    build: (scene, phys, glow) => buildRuins(scene, phys, glow, RUINS_SEED),
    kit: raidKit,
    stats: () => playerStats(skillMods()),                  // (part 9: the skill tree)
    playerId: () => NET.id,                                  // (part 12: in a squad, your id in it)
    spawn: (api, world) => {
      const c = api.params.coop;
      if (!c || !world.spawnPoint) return null;
      return dropSpot(world, c, Math.max(0, (c.members || []).findIndex(m => m.id === NET.id)));
    },
    setup: api => {
      const coop = api.params.coop || null;
      // (part 11: difficulty grows with your raids; v0.16: a squad plays at the leader's level, sent with the start)
      const t = coop && Number.isFinite(coop.raids) ? threat(coop.raids) : threat();
      api.prism.reinforcements = podTypes(t);
      const spawner = new PrismSpawner(api.prism, scaleGroups(api.world.layout.prism, t));
      const guest = !!coop && NET.role === 'guest', host = !!coop && NET.role === 'host';
      // a squad: you stay (and can watch) while someone else is still in; the leader's game runs their Prism
      const othersIn = () => Squad.members.some(m => m.id !== NET.id && m.status === 'raid');
      const outLine = { extracted: 'extracted', dead: 'died', timeout: 'ran out of time', left: 'left the raid' };
      const mateSpots = coop ? (coop.members || []).map((m, i) => ({ m, i })).filter(q => q.m.id !== NET.id).map(q => dropSpot(api.world, coop, q.i)) : [];
      const raid = createRaid(api, {
        seed: coop ? coop.seed : ((Date.now() & 0xffff) ^ (P.stats.raids * 7919)) >>> 0, threat: t,
        stay: coop ? othersIn : null, wait: !!coop, mates: mateSpots,
        onOut: coop ? result => { raidStatus('out'); note(`${P.name} ${outLine[result] || 'is out'}`); } : null,
      });
      const mates = coop ? createRemotes(api, coop, api.footing) : null;
      const shared = coop ? createWorldSync(api, mates, raid) : null;     // (the Prism and the loot: the leader's)
      const offs = [];
      if (coop) {
        // everyone loads, then the pods fall together
        const goNow = () => raid.go();
        offs.push(bus.on('squad:go', goNow));
        const check = () => { if (host && (coop.members || []).every(m => Squad.loaded.has(m.id) || !Squad.members.some(q => q.id === m.id))) raidGo(); };
        if (host) offs.push(bus.on('squad:loaded', check), bus.on('squad:drop', check));
        raidLoaded();
        if (Squad.go) goNow(); else check();
        // the leader gone, or the leader left the raid: like leaving (DESIGN 5), you keep only the safe pocket
        const end = why => { if (raid.raid.done) return; UI.toast(why, 'bad'); raid.quit(); raid.quit(); };
        if (guest) offs.push(bus.on('squad:left', () => end('The squad leader is gone: the raid is over.')), bus.on('squad:abort', () => end('The squad leader left the raid: it is over.')));
      }
      // (the update after part 12) the Citadel: a mid-raid event from threat level Hunted on, in the leader's game. It
      // comes down 60-140 m from one of the squad, on open level ground, well away from the drop zones and pads.
      const cit = guest ? null : citadelPlan(t, Math.random);
      const citadelTry = () => {
        const ps = (shared ? shared.players() : [api.player]).filter(q => q && !q.dead && !q.out);
        const L = api.world.layout, who = ps[Math.floor(Math.random() * ps.length)];
        const site = who && findLanding(api.phys, who.pos, Math.random, { avoid: [...L.spawns, ...L.extracts] });
        if (site) { cit.done = true; api.prism.citadelIn(site, who); return; }
        if (++cit.tries >= 8) cit.done = true; else cit.at += 15;           // (nowhere open near you yet: soon again)
      };
      // the map: your squad, the pings, and the Citadel once it is here
      const mapDots = () => {
        const list = mates ? mates.dots() : [];
        for (const r of api.prism.robots) if (r.type === 'citadel' && !r.dead) list.push({ x: r.pos.x, z: r.pos.z, kind: 'boss', label: 'C' });
        return list;
      };
      // the spectator camera, behind a teammate who is still in
      const specFrom = new THREE.Vector3(), specAt = new THREE.Vector3(), specWant = new THREE.Vector3();
      let specOn = false, waitPopT = 0, leaveArm = 0;
      const spec = $('hud-spec');
      const showSpec = text => { if (!spec) return; spec.classList.toggle('hidden', !text); if (text && spec.textContent !== text) spec.textContent = text; };
      return {
        spawner, raid: raid.raid, raidApi: raid, mates, shared,
        frozen: raid.frozen, hideRaider: raid.hideRaider, died: raid.died, deathText: raid.deathText,
        quit: () => {
          // the leader leaving while the squad is still in ends their raid: ask first
          if (host && raid.raid.out && othersIn() && leaveArm <= 0) { leaveArm = 4; $('pz-quit').textContent = 'Leave? The raid ends for your squad'; return; }
          raid.quit();
        },
        camera: (camera, dt) => {
          const q = raid.raid.out && mates ? mates.spectate() : null;
          if (q) {
            const fx = -Math.sin(q.f), fz = -Math.cos(q.f);
            specWant.set(q.x - fx * 4.6, q.y + 2.5, q.z - fz * 4.6);
            if (!specOn) specFrom.copy(specWant); else specFrom.lerp(specWant, 1 - Math.exp(-4 * dt));
            specOn = true;
            specAt.set(q.x, q.y + 1.3, q.z);
            camera.position.copy(specFrom);
            camera.lookAt(specAt);
            showSpec(`Watching ${q.name} · you are out, your things are in your stash · Esc, then Back to the lobby to leave now`);
            return true;
          }
          specOn = false;
          showSpec(raid.raid.out ? 'You are out · waiting for your squad' : '');
          return raid.camera(camera, dt);
        },
        mapDots,
        citadel: cit,
        step: dt => {
          if (!guest) spawner.step(dt, shared ? shared.players() : api.player);
          if (cit && !cit.done && raid.raid.phase === 'live' && RAID.time - raid.raid.left >= cit.at) citadelTry();
          if (host && raid.raid.phase === 'wait' && raid.raid.waitT > SQUAD_WAIT) raidGo();        // not everyone loaded: go anyway
          raid.step(dt); mates?.step(dt, api.player, raid.hideRaider()); shared?.step(dt);
          if (leaveArm > 0 && (leaveArm -= dt) <= 0) $('pz-quit').textContent = 'Back to the lobby';
          if (coop && raid.raid.phase === 'wait' && (waitPopT -= dt) <= 0) {
            waitPopT = 3;
            const n = (coop.members || []).length, inN = host ? (coop.members || []).filter(m => Squad.loaded.has(m.id)).length : 0;
            api.hud.pop(host ? `Waiting for your squad · ${inN} of ${n} in` : 'Waiting for your squad to load', 'weak');
          }
        },
        frame: dt => {
          raid.frame(dt); mates?.frame(dt);
          if (raid.raid.out) { $('death').classList.add('hidden'); if (!leaveArm) $('pz-quit').textContent = 'Back to the lobby'; }
        },
        debug: () => spawner.debug() + '\n' + raid.debug() + `   map: ${api.world.stats.boxes} boxes, ${api.world.stats.colliders} colliders, ${api.world.stats.meshes} meshes, ${api.world.stats.containers} containers` +
          (mates ? `   squad: ${mates.mates.size} others seen` : ''),
        dispose: () => {
          for (const off of offs) off();
          if (host && othersIn()) raidAbort();                 // the leader's game goes: the raid is over for the squad
          showSpec('');
          raid.dispose(); shared?.dispose();
          if (mates) { mates.dispose(); raidStatus('lobby'); }
        },
      };
    },
  });
}
