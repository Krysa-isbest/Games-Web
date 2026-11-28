// Your squadmates in a raid (part 12). Each game sends its own raider's state 15 times a second (the leader relays
// it), and every game draws the others as raiders, a little behind real time so the motion is smooth. Also here:
// their shots (a tracer and the sound), name tags over their heads, the team list, reviving a downed teammate,
// chat in the raid (T), pings going round, and what the spectator camera and the robots' lasers need to know.
import * as THREE from 'three';
import { Raider } from '../game/raider.js';
import { MODEL_OF } from '../game/weapon-models.js';
import { angDiff } from '../game/move-math.js';
import { BODY, ROLL } from '../game/stats.js';
import { ITEMS } from '../game/items.js';
import { Sfx } from '../game/sfx.js';
import { revivePlayer, REVIVE_TIME } from '../game/damage.js';
import { Input } from '../core/input.js';
import { bus } from '../core/events.js';
import { P, S } from '../core/save.js';
import { $, esc } from '../core/util.js';
import { send, on, NET } from './net.js';
import { raidStatus, chat, note, Squad } from './squad.js';

const SEND = 1 / 15, DELAY = 0.12;
const r2 = v => Math.round(v * 100) / 100;
const lerp = (a, b, t) => a + (b - a) * t;
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _v = new THREE.Vector3();
const STANDING = s => !!s && !s.h && (s.m === 'move' || s.m === 'roll' || s.m === 'slide');

export function createRemotes(api, coop, footing) {
  const mates = new Map();                 // id -> { name, raider, buf: [{ t, s }], tag, row, look, revive }
  let sendT = 0, clock = 0, uiT = 0, chatOpen = false;
  const names = new Map((coop.members || []).map(m => [m.id, m.name]));
  const tags = $('hud-tags'), team = $('hud-team'), log = $('hud-chatlog'), chatIn = $('hud-chatin');
  if (tags) tags.innerHTML = '';
  if (team) { team.innerHTML = ''; team.classList.remove('hidden'); }
  if (log) log.innerHTML = '';
  const offs = [];

  function mate(id, n) {
    let q = mates.get(id);
    if (q) return q;
    const raider = new Raider({ shadows: true });
    api.scene.add(raider.root);
    q = { id, name: names.get(id) || n || 'Plunderer', raider, buf: [], gearSig: '', look: { id, pos: { x: 0, y: 0, z: 0 }, height: BODY.stand, dead: false }, tag: null, row: null, revive: null };
    if (tags) { q.tag = document.createElement('div'); q.tag.className = 'ntag'; tags.append(q.tag); }
    if (team) { q.row = document.createElement('div'); q.row.className = 'tm'; team.append(q.row); }
    mates.set(id, q);
    return q;
  }
  function drop(id) {
    const q = mates.get(id);
    if (!q) return;
    if (q.revive) api.world.items.remove(q.revive);
    q.tag?.remove?.(); q.row?.remove?.();
    api.scene.remove(q.raider.root);
    q.raider.dispose();
    mates.delete(id);
  }
  const last = q => q.buf.length ? q.buf[q.buf.length - 1].s : null;

  on('st', (m, from) => {
    const id = m.id || from;
    if (id === NET.id) return;
    const q = mate(id, m.n);
    q.buf.push({ t: clock, s: m.s });
    if (q.buf.length > 20) q.buf.shift();
  });
  on('st:gone', m => drop(m.id));
  offs.push(bus.on('squad:drop', id => drop(id)));
  on('revive', (m, from) => {
    if (!revivePlayer(api.player)) return;
    const who = mates.get(m.by || from)?.name || 'A teammate';
    api.hud.pop(`${who} got you back up`, 'good');
    note(`${who} got ${P.name} back up`);
  });
  // your own moments for the squad's chat
  offs.push(bus.on('player:down', t => { if (t === api.player) note(`${P.name} is down`); }));
  // your shots, for everyone else's screen
  offs.push(bus.on('wpn:shot', (pl, s) => {
    if (pl !== api.player || s.launch) return;                              // (a Breacher shell flies as a grenade: 'nade')
    send('*', { t: 'fx', id: NET.id, a: [r2(s.muzzle.x), r2(s.muzzle.y), r2(s.muzzle.z)], b: [r2(s.point.x), r2(s.point.y), r2(s.point.z)], md: ITEMS[s.id]?.model || '', w: s.wall ? 1 : 0, q: s.pellet ? 1 : 0 });
  }));
  on('fx', m => {
    const q = mates.get(m.id);
    const from = q && q.raider.muzzle(last(q)?.w || 'weapon1', _a) ? _a : _a.set(m.a[0], m.a[1], m.a[2]);
    _b.set(m.b[0], m.b[1], m.b[2]);
    const coil = m.md === 'carbine' || m.md === 'lance';
    api.prism.fx.tracer(from, _b, coil ? 0xe2d0ff : 0xfff0c8, m.md === 'lance' ? 0.05 : 0.016, 0.05);
    if (!m.q) api.prism.fx.flash(from, coil ? 0xc49bff : 0xffd58a, coil ? 0.5 : 0.42, 0.05);
    if (m.w) api.prism.fx.sparks(_b, 0xffd8a0, 3, 2.5);
    const p = api.player;
    if (p && !m.q) Sfx.remoteShot(m.md, Math.hypot(from.x - p.pos.x, from.y - p.pos.y, from.z - p.pos.z));
  });
  // pings: yours go round, theirs come in
  offs.push(bus.on('ping:local', pg => send('*', { t: 'ping', id: NET.id, x: r2(pg.x), y: r2(pg.y), z: r2(pg.z), kind: pg.kind, label: pg.label, rid: pg.rid ?? null })));
  on('ping', m => { if (m.id !== NET.id) api.pings?.add(m, m.id, mates.get(m.id)?.name || names.get(m.id) || ''); });
  // the chat during the raid: T opens a line, Enter sends it, Esc closes it; the last lines show for 10 s
  offs.push(bus.on('squad:chat', l => {
    if (!log) return;
    const e = document.createElement('p');
    e.innerHTML = l.from ? `<b>${esc(l.from)}</b> ${esc(l.text)}` : `<i>${esc(l.text)}</i>`;
    log.append(e);
    while (log.children.length > 6) log.firstChild.remove();
    setTimeout(() => e.remove?.(), 10000);
  }));
  function openChat() {
    if (!chatIn || chatOpen) return;
    chatOpen = true;
    chatIn.value = '';
    chatIn.classList.remove('hidden');
    chatIn.focus?.();
  }
  function closeChat() { if (!chatIn) return; chatOpen = false; chatIn.classList.add('hidden'); chatIn.blur?.(); }
  if (chatIn) {
    chatIn.onkeydown = e => { if (e.key === 'Enter') { chat(chatIn.value); closeChat(); } };
    chatIn.onblur = () => { if (chatOpen) closeChat(); };
  }
  raidStatus('raid');

  return {
    mates,
    get chatOpen() { return chatOpen; },
    openChat, closeChat,
    // for the robots' lasers (director.targetOf): where a squadmate is drawn
    view(id) { const q = mates.get(id); return q ? q.look : null; },
    // the spectator camera: someone still in the raid (the first of them)
    spectate() {
      for (const q of mates.values()) { const s = last(q); if (STANDING(s) || (s && s.m === 'down')) return { name: q.name, x: q.look.pos.x, y: q.look.pos.y, z: q.look.pos.z, f: q.raider.root.rotation.y - Math.PI }; }
      return null;
    },
    // the map: your squad
    dots() { return [...mates.values()].filter(q => { const s = last(q); return s && !s.h; }).map(q => ({ x: q.look.pos.x, z: q.look.pos.z, kind: 'mate' + (last(q).m === 'down' ? ' down' : ''), label: (q.name[0] || '?').toUpperCase() })); },
    // every simulation step: send my state now and then; who can be revived; can anyone revive me; T for the chat
    step(dt, p, hidden) {
      clock += dt;
      if (p) p.coop = [...mates.values()].some(q => STANDING(last(q)));
      if (Input.pressed('chat') && Squad.on && !chatOpen) openChat();
      for (const [id, q] of mates) {
        const s = last(q), down = !!s && s.m === 'down';
        if (down && !q.revive) {
          q.revive = api.world.items.add({ id: 'revive-' + id, pos: { x: s.x, y: s.y + 0.3, z: s.z }, radius: 1.9, hold: REVIVE_TIME, fixed: true, keep: true,
            label: () => `Revive ${q.name} (${q.bleed ?? ''} s left)`, use: () => send(id, { t: 'revive', by: NET.id }) });
        } else if (!down && q.revive) { api.world.items.remove(q.revive); q.revive = null; }
        if (q.revive && s) { q.revive.pos.x = s.x; q.revive.pos.y = s.y + 0.3; q.revive.pos.z = s.z; q.bleed = s.b; }
        // being revived: say who and how far
        if (p && p.downed && s && s.rv && s.rv[0] === NET.id) p.focusText = `${q.name} is reviving you · ${Math.round(s.rv[1] * 100)}%`;
      }
      sendT -= dt;
      if (sendT > 0 || !p) return;
      sendT = SEND;
      const e = p.inv?.equip || {}, k = it => it ? MODEL_OF[it.id] || null : null;
      const rv = p.use && p.use.id.startsWith('revive-') ? [p.use.id.slice(7), r2(Math.min(1, p.use.t / p.use.hold))] : null;
      send('*', { t: 'st', id: NET.id, s: {
        x: r2(p.pos.x), y: r2(p.pos.y), z: r2(p.pos.z), vx: r2(p.vel.x), vy: r2(p.vel.y), vz: r2(p.vel.z), f: r2(p.facing),
        m: p.mode, c: p.crouch ? 1 : 0, sp: p.sprinting ? 1 : 0, a: p.aiming || p.firing ? 1 : 0, g: p.grounded ? 1 : 0,
        r: r2(p.rollT), d: r2(p.deathT), dn: r2(p.downT || 0), b: Math.ceil(p.bleed || 0), h: hidden || p.out ? 1 : 0, ly: r2(p.look.yaw), lp: r2(p.look.pitch), w: p.wpn?.active || 'unarmed',
        gear: [k(e.weapon1), k(e.weapon2), k(e.melee)], hp: Math.round(p.health), mh: p.maxHealth, sh: p.shield ? Math.round(p.shield.hp) : 0, rv } });
    },
    // every drawn frame: the others, about 0.12 s behind; their name tags; the team list a few times a second
    frame(dt) {
      const at = clock - DELAY, cam = api.camera, me = api.player;
      const W = innerWidth / (S.hud || 1), H = innerHeight / (S.hud || 1);
      uiT -= dt;
      const ui = uiT <= 0;
      if (ui) uiT = 0.25;
      for (const q of mates.values()) {
        const b = q.buf;
        if (!b.length) continue;
        let i = b.length - 1;
        while (i > 0 && b[i - 1].t > at) i--;
        const A = b[Math.max(0, i - 1)], B = b[i], span = B.t - A.t, k = span > 1e-4 ? Math.min(1, Math.max(0, (at - A.t) / span)) : 1;
        const s = B.s, sa = A.s;
        const x = lerp(sa.x, s.x, k), y = lerp(sa.y, s.y, k), z = lerp(sa.z, s.z, k), f = sa.f + angDiff(sa.f, s.f) * k;
        const R = q.raider;
        R.root.visible = !s.h;
        R.root.position.set(x, y - BODY.offset, z);
        R.root.rotation.y = f + Math.PI;
        q.look.pos.x = x; q.look.pos.y = y; q.look.pos.z = z;
        q.look.height = s.c ? BODY.crouch : s.m === 'move' ? BODY.stand : BODY.low; q.look.dead = s.m === 'dead';
        const sig = s.gear.join(',');
        if (sig !== q.gearSig) { q.gearSig = sig; R.setGear({ weapon1: s.gear[0], weapon2: s.gear[1], melee: s.gear[2] }); }
        const fx = -Math.sin(f), fz = -Math.cos(f), speed = Math.hypot(s.vx, s.vz);
        R.update(dt, {
          mode: s.m, speed, fwd: s.vx * fx + s.vz * fz, side: -(s.vx * -fz + s.vz * fx), grounded: !!s.g, vy: s.vy,
          crouch: !!s.c, sprint: !!s.sp, aim: !!s.a, rollT: (s.r || 0) / ROLL.time, deathT: s.d, downT: s.dn, lookYaw: angDiff(f, s.ly), lookPitch: s.lp,
          using: !!s.rv, hand: { active: s.w, draw: 1, reloadK: -1, swingK: -1, throwK: -1, nade: false, shots: 0 }, ground: footing,
        });
        // the name tag over the head (through walls, like a squad marker)
        if (q.tag && cam) {
          _v.set(x, y + (s.m === 'down' || s.m === 'dead' ? 0.9 : 2.15), z).project(cam);
          const on = !s.h && _v.z < 1 && Math.abs(_v.x) < 1.05 && Math.abs(_v.y) < 1.05;
          q.tag.style.opacity = on ? '1' : '0';
          if (on) q.tag.style.transform = `translate(${((_v.x + 1) / 2 * W).toFixed(0)}px, ${((1 - _v.y) / 2 * H).toFixed(0)}px)`;
          if (ui) {
            const d = me ? Math.round(Math.hypot(x - me.pos.x, z - me.pos.z)) : 0;
            const st = s.m === 'down' ? `Down · ${s.b} s` : s.m === 'dead' ? 'Dead' : `${d} m`;
            const html = `<b>${esc(q.name)}</b><span>${esc(st)}</span><i><s style="width:${Math.max(0, Math.min(100, s.hp / (s.mh || 500) * 100)).toFixed(0)}%"></s></i>`;
            if (q.tagHtml !== html) { q.tagHtml = html; q.tag.innerHTML = html; q.tag.className = 'ntag' + (s.m === 'down' ? ' down' : s.m === 'dead' ? ' dead' : ''); }
          }
        }
        if (ui && q.row) {
          const st = s.h ? (s.m === 'dead' ? 'Dead' : 'Out') : s.m === 'down' ? `Down · ${s.b} s` : s.m === 'dead' ? 'Dead' : '';
          const html = `<b>${esc(q.name)}</b><i><s style="width:${Math.max(0, Math.min(100, s.hp / (s.mh || 500) * 100)).toFixed(0)}%"></s><u style="width:${Math.max(0, Math.min(100, (s.sh || 0) / 4)).toFixed(0)}%"></u></i><span>${esc(st)}</span>`;
          if (q.rowHtml !== html) { q.rowHtml = html; q.row.innerHTML = html; q.row.className = 'tm' + (s.m === 'down' ? ' down' : s.m === 'dead' ? ' dead' : s.h ? ' out' : ''); }
        }
      }
    },
    dispose() {
      send('*', { t: 'st:gone', id: NET.id });
      for (const id of [...mates.keys()]) drop(id);
      for (const off of offs) off();
      for (const t of ['st', 'st:gone', 'revive', 'fx', 'ping']) on(t, null);
      closeChat();
      if (team) team.classList.add('hidden');
      if (chatIn) { chatIn.onkeydown = null; chatIn.onblur = null; }
    },
  };
}
