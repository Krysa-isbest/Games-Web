// The test range: walk the course as your raider, in third person, and fight the Prism in the arena to the
// north (a robot console there spawns each of them; they patrol the arena until they notice you). Running,
// sprinting and stamina, jumping, crouching, sliding, the dodge roll, falling, health and the three shields can
// all be tried, against training sentries, a gas pit and the five Prism robots, with stations to swap shields,
// repair them and heal. You start with the full kit; the supply crate by the spawn restocks it.
// Everything about playing (the player, weapons, inventory, HUD...) is in play.js.
// (v0.16) With a squad: the leader picks the test range and everyone comes along (side by side at the spawn). The
// leader's game runs the Prism (net/world.js, as in The Ruins); a friend's console buttons are sent to the leader
// ('console'), the Invincible switch is everyone's own. When the leader leaves, the squad goes back to the lobby.
import { createPlayScene } from './play.js';
import { buildRange } from '../world/range.js';
import { NET, on, send, broadcast } from '../net/net.js';
import { Squad, raidStatus, raidAbort } from '../net/squad.js';
import { createRemotes } from '../net/remotes.js';
import { createWorldSync } from '../net/world.js';
import { bus } from '../core/events.js';
import { Scenes } from '../core/scenes.js';
import { UI } from '../ui/screens.js';

export { KIT, giveKit } from './play.js';
const MAX_ROBOTS = 24;

export default function createTestRange() {
  return createPlayScene({
    id: 'test', label: 'Test range', loading: 'Loading the test range', seed: 2999,
    build: (scene, phys, glow) => buildRange(scene, phys, glow),
    playerId: () => NET.id,
    // (a squad: side by side at the spawn, in squad order)
    spawn: (api, world) => {
      const c = api.params.coop;
      if (!c || !world.spawn) return null;
      const n = (c.members || []).length || 1, i = Math.max(0, (c.members || []).findIndex(m => m.id === NET.id));
      return { ...world.spawn, x: world.spawn.x + (i - (n - 1) / 2) * 2.2 };
    },
    setup: api => {
      const coop = api.params.coop || null;
      const host = !!coop && NET.role === 'host', guest = !!coop && NET.role === 'guest';
      const mates = coop ? createRemotes(api, coop, api.footing) : null;
      const shared = coop ? createWorldSync(api, mates, null) : null;
      const offs = [];
      const run = consoleButtons(api, guest);
      if (host) {
        on('console', (m, from) => { const q = shared.players().find(x => x.id === from); run(+m.i, q ? q.pos : null); });
        offs.push(() => on('console', null));
      }
      if (guest) {
        on('rangeClear', () => api.prism.clear());
        offs.push(() => on('rangeClear', null));
        // the leader gone, or the leader left the range: back to the lobby
        const end = why => { UI.toast(why, 'bad'); Scenes.go('menu'); };
        offs.push(bus.on('squad:left', () => end('The squad leader is gone.')), bus.on('squad:abort', () => end('The squad leader left the test range.')));
      }
      const othersIn = () => Squad.members.some(m => m.id !== NET.id && m.status === 'raid');
      return {
        mates, shared,
        mapDots: mates ? () => mates.dots() : null,
        step: dt => { mates?.step(dt, api.player, false); shared?.step(dt); },
        frame: dt => { mates?.frame(dt); },
        dispose: () => {
          for (const off of offs) off();
          if (host && othersIn()) raidAbort();
          shared?.dispose();
          if (mates) { mates.dispose(); raidStatus('lobby'); }
        },
      };
    },
  });
}

// ---------- the robot console in the arena ----------
// Returns run(i, pos): what button i does (the leader runs a friend's presses; pos: where the presser stands)
function consoleButtons(api, guest) {
  const range = api.world, prism = api.prism, A = range.arena, s = A.spots, R = A.routes;
  const full = () => { if (prism.robots.length >= MAX_ROBOTS) { api.hud.pop('Too many robots: clear some first', 'bad'); return true; } return false; };
  const facing = Math.PI;                         // towards the console
  const spread = i => ({ x: (i - 1) * 2.2, z: (i % 2) * 1.6 });
  let g = 0;
  const actions = [
    ['Spawn a Fink', () => prism.spawn('fink', s.fink, { yaw: facing, route: R.fink })],
    ['Spawn 3 Flies', () => {
      const grp = 'flies' + (++g);
      for (let i = 0; i < 3; i++) prism.spawn('fly', { x: s.fly.x + (i - 1) * 1.8, y: s.fly.y + i * 0.4, z: s.fly.z }, { yaw: facing, group: grp, route: R.fly, routeOff: spread(i) });
    }],
    ['Spawn a Swatter with 2 Flies', () => {
      const grp = 'swat' + (++g);
      prism.spawn('swatter', s.swatter, { yaw: facing, group: grp, route: R.swatter });
      [-2.5, 2.5].forEach((dx, i) => prism.spawn('fly', { x: s.swatter.x + dx, y: s.swatter.y - 1, z: s.swatter.z + 1 }, { yaw: facing, group: grp, route: R.swatter, routeOff: { x: dx * 1.4, z: 3 + i } }));
    }],
    ['Wake 3 Scatters in the nest', () => s.scatter.forEach(q => prism.spawn('scatter', q, { yaw: -Math.PI / 2 }))],
    ['Spawn a Roach', () => prism.spawn('roach', s.roach, { yaw: facing, route: R.roach })],
    ['Call a drop pod on yourself', (p, pos) => prism.reinforce(pos || api.player.pos, null)],
    ['Clear all robots', () => { prism.clear(); if (NET.role === 'host') broadcast({ t: 'rangeClear' }); api.hud.pop('Arena cleared', 'good'); }],
    [p => `Invincible: ${p.god ? 'on' : 'off'} (press to switch)`, p => { p.god = !p.god; api.hud.pop(p.god ? 'Invincible: on' : 'Invincible: off', p.god ? 'good' : ''); }],
    // (the update after part 12) the big ones
    ['Spawn a Stormer (3000 health; it keeps 24-34 m away, high up)', () => prism.spawn('stormer', s.stormer, { yaw: facing, hover: { r: 14, alt: 14 } })],
    ['Bring in the Citadel (it flies in and lands east of the arena)', () => {
      if (prism.robots.some(r => r.type === 'citadel' && !r.dead)) { api.hud.pop('The Citadel is already here', 'bad'); return; }
      prism.citadelIn(s.citadel, api.player);
    }],
  ];
  const OWN = 7;                                  // (the Invincible switch: everyone's own, never sent)
  // where each button stands on the console, left to right (the ids stay as they were: console0 ... console9)
  const POST = [0, 1, 2, 3, 4, 7, 8, 9, 5, 6];
  const spawns = i => i < 6 || i >= 8;
  actions.forEach(([label, act], i) => {
    const post = A.posts[POST[i]];
    range.items.add({
      id: 'console' + i, pos: post, radius: 0.95, hold: 0,
      label: typeof label === 'function' ? label : () => label,
      use: p => {
        if (guest && i !== OWN) {                 // (a friend: the leader's game runs the Prism)
          send('p0', { t: 'console', i });
          if (i === 6) prism.clear();
          api.hud.pop('Sent to the squad leader', '');
          return;
        }
        if (spawns(i) && full()) return;
        act(p, null);
      },
    });
  });
  return (i, pos) => {
    if (!actions[i] || i === OWN) return;
    if (spawns(i) && full()) return;
    actions[i][1](api.player, pos);
  };
}
