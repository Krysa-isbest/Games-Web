// Menus, HUD, toasts, minimap, results, the campaign map and shop.
import { G, P, S, VERSION, saveProfile, MAP_HALF } from './state.js';
import { SHIP_TYPES, THROTTLE_NAME } from './ship.js';
import { WEAPONS, SLOTS, NUKE_R, NUKE_REACH } from './weapons.js';
import { cannonOf } from './cannons.js';
import { ISLANDS, POIS, shoreHeight, placeNear } from './islands.js';
import { sfx } from './sfx.js';
import { levelInfo, prog } from './progression.js';
import { NODE, reachableOf, SHIP_SHOP, DOCK_SHOP, personalShop } from './modes.js';
import { openGarage } from './garage.js';
import { openSettings, closeSettings, initSettings } from './settings.js';
import { kn } from './keys.js';
import { talking } from './voice.js';
import { openOnline } from './lobby.js';
import { initSaves, render as renderSaves } from './saves.js';

const $ = id => document.getElementById(id);
const SCREENS = ['menu', 'sandbox', 'ffa', 'camp', 'online', 'garage', 'settings', 'pause', 'results'];
const SUB = new Set(['garage', 'settings']);
let back = 'menu', current = null, H = null;

export function show(id) {
  if (current === 'settings' && id !== 'settings') closeSettings();
  for (const s of SCREENS) $(s).classList.toggle('hidden', s !== id);
  if (id === 'menu') { refreshProfile(); if (!$('tab-saves').classList.contains('hidden')) renderSaves(); }
  if (id === 'settings') openSettings();
  if (id === 'online') openOnline();
  if (!SUB.has(id)) back = id || back;
  if (id !== current) sfx.whoosh?.();
  current = id;
}
export const currentScreen = () => current;
export const hideScreens = () => { if (current === 'settings') closeSettings(); for (const s of SCREENS) $(s).classList.add('hidden'); current = null; };

export function toast(text, kind = '') {
  const d = document.createElement('div');
  d.className = 'toast ' + kind; d.textContent = text;
  $('toasts').append(d);
  while ($('toasts').children.length > 5) $('toasts').firstChild.remove();
  setTimeout(() => d.classList.add('out'), 3800);
  setTimeout(() => d.remove(), 4400);
}

function lvl(mode) { const p = prog(mode), li = levelInfo(p.xp); return { ...li, ft: p.ft }; }
export function refreshProfile() {
  const f = lvl('ffa'), c = lvl('camp');
  $('profile').innerHTML = `<div class="avatar" style="background:${P.shirt}">${(P.name[0] || 'S').toUpperCase()}</div>
    <div><div class="pc-name">${P.name}</div><div class="pc-rows">
      <div>⚔️ FFA Lv ${f.level} · <b>${f.ft} FT</b><span class="mini"><i style="width:${f.into / f.need * 100}%"></i></span></div>
      <div>🧭 Campaign Lv ${c.level} · <b>${c.ft} FT</b><span class="mini"><i style="width:${c.into / c.need * 100}%"></i></span></div>
    </div></div>`;
  $('mc-ffa').textContent = `Level ${f.level} · ${f.ft} FT`;
  $('mc-camp').textContent = `Level ${c.level} · ${c.ft} FT`;
}
const segVal = id => $(id).dataset.value;

export function buildHelp() {
  $('help').innerHTML = `<h3>Controls</h3>
    <p><b>${kn('forward')}${kn('left')}${kn('back')}${kn('right')}</b> move · <b>${kn('sprint')}</b> sprint · <b>${kn('jump')}</b> jump / swim up · <b>${kn('crouch')}</b> crouch / dive deeper · walk into a ladder to climb it</p>
    <p><b>${kn('use')}</b> use (helm, deck gun, planks, items, crates) · <b>${kn('drop')}</b> drop</p>
    <p><b>LMB</b> shoot · <b>RMB</b> aim · <b>${kn('reload')}</b> reload · <b>${kn('slot1')}–${kn('slot4')}</b> weapons · <b>${kn('detonate')}</b> detonate C4</p>
    <p><b>Tools:</b> ${kn('slot5')} bucket · ${kn('slot6')} hammer (one block at a time, free) · ${kn('slot7')} wrench (the engine core in the stern hold)</p>
    <p><b>Helm:</b> ${kn('forward')}/${kn('back')} throttle (tap or hold) · ${kn('left')}/${kn('right')} rudder · ${kn('jump')} brake · ${kn('anchor')} anchor · ${kn('view')} camera · ${kn('use')} let go</p>
    <p><b>Deck gun:</b> mouse aims the barrel · LMB fire · RMB zoom · the mortar is aimed from above (mouse up = further)</p>
    <p><b>Supply crates:</b> swim to one in the sea and open it with ${kn('use')}; climb back aboard by a ladder.</p>
    <p><b>Holes:</b> plank from the storage (stern hold) patches a hole. <b>Water:</b> bucket in the flood water, throw it over the railing. <b>Fire:</b> full bucket on it.</p>
    <p><b>Islands:</b> cliffs can't be climbed: land on a beach or a cove. From the water you can climb onto the jetty or a low rock; dive (${kn('crouch')}) to swim under the jetty.</p>
    <p><b>${kn('map')}</b> big map · <b>${kn('admin')}</b> admin (sandbox) · <b>${kn('help')}</b> this card · <b>${kn('ptt')}</b> push to talk · <b>Esc</b> pause</p>`;
}

export function initUI(h) {
  H = h;
  initSettings(h);
  $('ver').textContent = VERSION;
  // navigation
  document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => {
    const go = b.dataset.go;
    if (go === 'back') return show(back);
    if (go === 'garage') openGarage(b.dataset.mode || 'ffa');
    show(go);
  }));
  document.querySelectorAll('.nav-btn[data-tab]').forEach(b => b.onclick = () => {
    document.querySelectorAll('.nav-btn').forEach(x => x.classList.toggle('on', x === b));
    for (const t of ['play', 'news', 'saves']) $('tab-' + t).classList.toggle('hidden', t !== b.dataset.tab);
    if (b.dataset.tab === 'saves') renderSaves();
    sfx.click();
  });
  initSaves({ refresh: refreshProfile, toast });
  // segmented option groups
  document.querySelectorAll('.screen .seg[data-value]').forEach(seg => {
    const sync = () => seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.v === seg.dataset.value));
    seg.querySelectorAll('button').forEach(b => b.onclick = () => { seg.dataset.value = b.dataset.v; sync(); sfx.click(); });
    sync();
  });
  // hover / click sounds everywhere in the menus
  let lastHover = null;
  document.addEventListener('mouseover', e => { const b = e.target.closest('button, .mode-card'); if (b && b !== lastHover && !G.running) { lastHover = b; sfx.hover(); } });
  document.addEventListener('click', e => { if (e.target.closest('button, .mode-card')) sfx.click(); });
  // splash
  $('splash').onclick = () => { $('splash').classList.add('out'); setTimeout(() => $('splash').remove(), 700); h.firstClick?.(); show('menu'); };

  $('sb-start').onclick = () => h.start('sandbox', { sea: +segVal('sb-sea'), sharks: +segVal('sb-sharks'), enemies: segVal('sb-enemies') === '1', advanced: segVal('sb-adv') === '1' });
  $('ffa-start').onclick = () => h.start('ffa', { rivals: +segVal('ffa-rivals'), layout: segVal('ffa-layout'), sea: +segVal('ffa-sea'), advanced: segVal('ffa-adv') === '1' });
  $('camp-start').onclick = () => h.start('camp', { diff: segVal('camp-diff'), advanced: segVal('camp-adv') === '1' });
  $('sb-admin-key').textContent = kn('admin');
  $('p-resume').onclick = () => h.resume();
  $('p-quit').onclick = () => h.quit();
  $('r-again').onclick = () => h.again();
  $('r-garage').onclick = () => { h.quit(); openGarage(G.lastMode === 'camp' ? 'camp' : 'ffa'); show('garage'); };
  $('r-menu').onclick = () => h.quit();
  $('r-lobby').onclick = () => h.toLobby();
  buildHelp();
  refreshProfile();
}
// ---------- results ----------
export function showResults(r) {
  G.lastMode = r.mode;
  const li = levelInfo(prog(r.mode).xp);
  $('res-title').textContent = r.title;
  $('res-body').innerHTML = r.lines.map(l => `<p>${l}</p>`).join('') +
    (r.ft || r.xp ? `<p class="gain">+${r.ft} FT · +${r.xp} XP</p>` : '') +
    (r.levels?.length ? `<p class="gain">⭐ Level up! Now level ${r.levels.at(-1)}</p>` : '') +
    (r.unlocks?.length ? `<p class="gain">🔓 Unlocked to buy: ${r.unlocks.join(', ')}</p>` : '') +
    `<div class="bar"><span>Lv ${li.level}</span><div class="track"><div class="fill xp" style="width:${li.into / li.need * 100}%"></div></div><small>${li.into}/${li.need}</small></div>`;
  const online = G.net.role !== 'solo';
  $('r-again').classList.toggle('hidden', online);
  $('r-lobby').classList.toggle('hidden', !online);
  $('r-lobby').textContent = G.net.role === 'host' ? '↩ Everyone back to the lobby' : '↩ Back to the lobby';
  H.toResults();
  show('results');
}

// ---------- campaign map / shop overlay ----------
export function closeOverlay() { $('overlay').classList.add('hidden'); }
let mapState = null;
export function campaignMap(st, hostUI) {
  mapState = st;
  const ov = $('overlay');
  ov.classList.remove('hidden');
  const reach = reachableOf(st.map, st.cur);
  const nextCol = st.cur ? st.cur.c + 1 : 0;
  const W = 760, Hh = 360, colX = i => 50 + i * (W - 100) / 6, rowY = (n, i) => Hh / 2 + (i - (n - 1) / 2) * 110;
  let lines = '';
  st.map.forEach((col, ci) => col.forEach((nd, i) => nd.next.forEach(j => {
    const nx = st.map[ci + 1];
    if (!nx) return;
    lines += `<line x1="${colX(ci)}" y1="${rowY(col.length, i)}" x2="${colX(ci + 1)}" y2="${rowY(nx.length, j)}" class="${st.cur && ci === st.cur.c && i === st.cur.i ? 'hot' : ''}"/>`;
  })));
  let nodes = '';
  st.map.forEach((col, ci) => col.forEach((nd, i) => {
    const can = ci === nextCol && reach.includes(i);
    const done = st.cur && (ci < st.cur.c || (ci === st.cur.c && i === st.cur.i));
    const here = st.cur && ci === st.cur.c && i === st.cur.i;
    nodes += `<button class="node ${can ? 'can' : ''} ${done ? 'done' : ''} ${here ? 'here' : ''} ${nd.type}" style="left:${colX(ci)}px;top:${rowY(col.length, i)}px" data-c="${ci}" data-i="${i}">${NODE[nd.type].icon}<span class="votes" data-vi="${can ? i : -1}"></span></button>`;
  }));
  const online = G.net.role !== 'solo';
  ov.innerHTML = `<div class="ov-box map">
    <h2>🧭 Choose your next stop</h2>
    <p class="note">${st.d} · Your campaign FT: <b>${prog('camp').ft}</b> · Hull ${Math.round(st.hull * 100)}% · Water ${Math.round(st.flood * 100)}% · 🪵 ${st.planks}</p>
    <div class="mapwrap" style="width:${W}px;height:${Hh}px"><svg width="${W}" height="${Hh}">${lines}</svg>${nodes}</div>
    <div class="legend">${Object.values(NODE).map(n => `<span>${n.icon} ${n.name}</span>`).join('')}</div>
    <div id="map-info" class="note">${online ? 'Everyone votes: click a glowing stop. When all have voted, the crew sails.' : 'Hover a stop to see what it is. Click a glowing one to sail there.'}</div>
    <div class="row">${hostUI && online ? '<button id="map-force">⚓ Decide now (host)</button>' : ''}<button id="map-quit">🚪 ${hostUI ? 'Abandon the run' : 'Leave the game'}</button></div></div>`;
  ov.querySelectorAll('.node').forEach(b => {
    const nd = st.map[+b.dataset.c][+b.dataset.i];
    b.onmouseenter = () => { $('map-info').textContent = `${NODE[nd.type].icon} ${NODE[nd.type].name}: ${NODE[nd.type].desc}`; };
    if (b.classList.contains('can')) b.onclick = () => { const i = +b.dataset.i; if (hostUI) G.game.vote(G.net.id, i); else G.game.vote(i); };
  });
  $('map-quit').onclick = () => H.quit();
  const f = $('map-force'); if (f) f.onclick = () => G.game.decide();
  campaignVotes(st.votes || {});
}
export function campaignVotes(votes) {
  document.querySelectorAll('.votes').forEach(el => {
    const i = +el.dataset.vi;
    const who = Object.entries(votes).filter(([, v]) => v === i).map(([pid]) => G.players.find(p => p.id === pid)?.name || pid);
    el.textContent = who.length ? who.length : '';
    el.title = who.join(', ');
    el.parentElement.classList.toggle('mine', votes[G.net.id] === i);
  });
}
// what the crew already paid for at this dock / harbour (host keeps it, everyone sees it): nobody pays twice
let paidList = [], paidRedraw = null;
const esc = t => String(t ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
export function campaignPaid(list) { paidList = list || []; paidRedraw?.(); }
const paidBy = id => paidList.filter(x => x.id === id).map(x => esc(x.by));
const ONCE = new Set(['dock', 'repair']);        // these can only be bought once per stop
const doneList = () => paidList.length ? `<p class="note paid">Already paid by the crew: ${paidList.map(x => `<b>${esc(x.name)}</b> (${esc(x.by)})`).join(' · ')}</p>` : '';
// host: the real game object; guests: their own personal items + ship items through the host
export function campaignShop(game, hostUI) {
  const ov = $('overlay');
  ov.classList.remove('hidden');
  paidList = [];
  const draw = () => {
    const me = G.me, ft = prog('camp').ft;
    const ship = SHIP_SHOP.map(it => ({ ...it, ship: true, ok: () => !(ONCE.has(it.id) && paidBy(it.id).length) }));
    const items = [...ship, ...personalShop(me)];
    const btn = it => { const by = it.ship && ONCE.has(it.id) ? paidBy(it.id) : []; return by.length ? `✅ Done by ${by[0]}` : it.price ? it.price + ' FT' : 'Free'; };
    ov.innerHTML = `<div class="ov-box shopbox"><h2>🛒 Harbour shop</h2>
      <p class="note">Your campaign FT: <b>${ft}</b> · ❤️ ${Math.ceil(me.hp)}. Ship items help the whole crew; anyone can pay.</p>
      <div class="shop-list">${items.map((it, n) => `<div class="shop-item"><span>${it.name}</span><button data-n="${n}" ${!it.ok() || ft < it.price ? 'disabled' : ''}>${btn(it)}</button></div>`).join('')}</div>
      ${doneList()}
      <div class="row">${hostUI ? '<button id="shop-leave" class="primary">⛵ Set sail</button>' : '<span class="note">Waiting for the host to set sail…</span>'}</div></div>`;
    ov.querySelectorAll('[data-n]').forEach(b => b.onclick = async () => {
      const it = items[+b.dataset.n], p = prog('camp');
      if (p.ft < it.price) return;
      let ok;
      if (it.ship) ok = hostUI ? G.game.shipBuy(it.id) : await G.netAct('shopShip', it.id);
      else { ok = it.ok(); if (ok) it.buy(); }
      if (ok) { p.ft -= it.price; saveProfile(); sfx.coin(); } else toast(it.ship && paidBy(it.id).length ? `${paidBy(it.id)[0]} already paid for that.` : 'That cannot be bought right now.');
      draw();
    });
    const l = $('shop-leave'); if (l) l.onclick = () => game.leaveShop();
  };
  paidRedraw = () => { if (ov.querySelector('.shopbox h2')?.textContent.includes('Harbour')) draw(); };
  draw();
}
// after a fight: a small dock. 2 free planks, a cheap repair. Host: real game object; guests: through the host.
export function campaignDock(game, hostUI) {
  const ov = $('overlay');
  ov.classList.remove('hidden');
  paidList = [];
  const draw = () => {
    const ft = prog('camp').ft, s = G.me?.home || G.ships.find(x => x.team === 'player' && !x.sunk);
    const st = s?.stats();
    const fine = st && st.hull > 0.995 && st.flood < 0.01 && st.engine > 99.5;
    const btn = it => { const by = paidBy(it.id); return by.length ? [`✅ Done by ${by[0]}`, true] : fine ? ['Nothing to fix', true] : [it.price + ' FT', ft < it.price]; };
    ov.innerHTML = `<div class="ov-box shopbox"><h2>⚓ Back at the dock</h2>
      <p class="note">The harbour master threw in <b>2 free planks</b>. Your campaign FT: <b>${ft}</b>${st ? ` · Hull ${Math.round(st.hull * 100)}% · Water ${Math.round(st.flood * 100)}% · Engine ${Math.round(st.engine)}%` : ''}</p>
      <div class="shop-list">${DOCK_SHOP.map((it, n) => { const [t, off] = btn(it); return `<div class="shop-item"><span>🔧 ${it.name}</span><button data-n="${n}" ${off ? 'disabled' : ''}>${t}</button></div>`; }).join('')}</div>
      ${doneList()}
      <div class="row">${hostUI ? '<button id="dock-leave" class="primary">🧭 To the map</button>' : '<span class="note">Waiting for the host…</span>'}</div></div>`;
    ov.querySelectorAll('[data-n]').forEach(b => b.onclick = async () => {
      const it = DOCK_SHOP[+b.dataset.n], p = prog('camp');
      if (p.ft < it.price || paidBy(it.id).length) return;
      const ok = hostUI ? G.game.shipBuy(it.id) : await G.netAct('shopShip', it.id);
      if (ok) { p.ft -= it.price; saveProfile(); sfx.coin(); toast('🔧 The dock crew patched you up.', 'good'); }
      else toast(paidBy(it.id).length ? `${paidBy(it.id)[0]} already paid for the repair.` : 'Someone already paid for the repair.');
      draw();
    });
    const l = $('dock-leave'); if (l) l.onclick = () => game.leaveDock();
  };
  paidRedraw = () => { if (ov.querySelector('.shopbox h2')?.textContent.includes('dock')) draw(); };
  draw();
}
// ---------- HUD ----------
let mapT = 0, nukeHtml = '';
export function updateHUD(dt) {
  const me = G.me;
  $('hud').classList.toggle('hidden', !G.running);
  $('mic-ind').classList.toggle('hidden', !(G.running && talking()));
  if (!G.running || !me) return;
  $('hp-fill').style.width = Math.max(0, me.hp) + '%';
  $('hp-num').textContent = Math.max(0, Math.ceil(me.hp));
  $('o2').classList.toggle('hidden', me.oxygen >= 0.999);
  $('o2-fill').style.width = me.oxygen * 100 + '%';
  const s = me.inv[me.slot], def = s && WEAPONS[s.id];
  let w = '';
  if (me.holding) w = `<b>${me.holding.def.name}</b>`;
  else if (def?.tool) w = `<b>${def.name}</b>` + (s.id === 'bucket' ? ` <span class="small">${s.amount > 0.05 ? Math.round(s.amount / s.cap * 100) + '% full' : 'empty'}</span>` : '');
  else if (def) w = `<b>${def.name}</b> ` + (s.mag != null ? `<span>${s.mag}</span> / ${G.admin.infAmmo ? '∞' : s.reserve}${me.gun.reload > 0 ? ' <em>reloading…</em>' : ''}` : `× ${s.count}`);
  const slots = SLOTS.map((k, i) => me.inv[k] ? `<i class="${me.slot === k ? 'on' : ''}${WEAPONS[me.inv[k].id].tool ? ' tool' : ''}">${kn('slot' + (i + 1))} ${WEAPONS[me.inv[k].id].name}</i>` : '').join('');
  $('weapon').innerHTML = w + `<div class="slots">${slots}</div>` + (G.c4s.some(c => c.owner === me) ? `<div class="c4">💣 ${kn('detonate')} = detonate C4</div>` : '');
  const ship = me.stationShip();
  const sp = $('ship-panel');
  sp.classList.toggle('hidden', !ship);
  if (ship) {
    const st = ship.stats();
    const comps = ship.comps.map(c => `<div class="comp${ship.leakComps?.[c.i] ? ' leaking' : ''}" title="${c.name}${ship.leakComps?.[c.i] ? ' (leaking!)' : ''}"><div style="height:${Math.min(100, c.vol / c.cap * 100)}%"></div></div>`).join('');
    // engine telegraph: astern .. stop .. full, the needle is the throttle, the rudder below
    const tPos = (st.throttle + 1) / 4 * 100, rPos = 50 + ship.rudder * 45;
    sp.innerHTML = `<b>${ship.name}</b>${ship.sinking ? ' <em class="bad">SINKING!</em>' : ''}
      <div class="bar"><span>Hull</span><div class="track"><div class="fill hull" style="width:${st.hull * 100}%"></div></div><small>${Math.round(st.hull * 100)}%</small></div>
      <div class="bar"><span>Water</span><div class="track"><div class="fill water" style="width:${st.flood * 100}%"></div></div><small>${Math.round(st.flood * 100)}%</small></div>
      <div class="bar"><span>Engine</span><div class="track"><div class="fill eng${st.engineDown ? ' dead' : ''}" style="width:${st.engine}%"></div></div><small>${st.engineDown ? 'DOWN' : Math.round(st.engine) + '%'}</small></div>
      <div class="comps">${comps}<small>stern · mid · bow</small></div>
      ${st.engineDown ? `<div class="fire">⚙️ Engine down! Wrench (${kn('slot7')}) on its core in the stern hold</div>` : st.engine < 97 ? `<div class="leak">⚙️ Engine hit: ${Math.round(st.engine)}% power</div>` : ''}
      ${st.leak > 0.05 ? `<div class="leak">💧 Leaking ${st.leak.toFixed(1)} m³/s</div>` : ''}
      ${st.fires ? `<div class="fire">🔥 ${st.fires} fire${st.fires > 1 ? 's' : ''} on board! (bucket)</div>` : ''}
      <div class="telegraph"><div class="tg-scale"><span>ASTERN</span><span>STOP</span><span>SLOW</span><span>HALF</span><span>FULL</span></div><div class="tg-track"><i style="left:${tPos}%"></i></div><div class="tg-rudder"><i style="left:${rPos}%"></i></div></div>
      <div class="sp">${THROTTLE_NAME(st.throttle)} · ${(Math.abs(st.speed) * 1.94).toFixed(0)} kn${st.anchor !== 'up' ? ` · ⚓ ${st.anchor === 'down' ? 'anchored' : st.anchor}` : ''} · 🪵 ${ship.storage?.planks ?? 0} · 💥 ${ship.guns} pairs</div>`;
  }
  // deck gun sight
  const gs = $('gunsight');
  gs.classList.toggle('hidden', me.mode !== 'cannon' || !me.alive);
  if (me.mode === 'cannon') {
    const c = me.station.c, T = cannonOf(c);
    const ready = c.over ? 0 : 1 - Math.min(1, c.cd / (T.reload || 1));
    $('gs-name').textContent = T.name.toUpperCase();
    $('gs-reload').style.width = (ready * 100) + '%';
    $('gs-reload').classList.toggle('ok', ready >= 1);
    $('gs-heat').parentElement.classList.toggle('hidden', !T.heat);
    if (T.heat) { $('gs-heat').style.width = Math.min(100, (c.heat || 0) / T.heat * 100) + '%'; $('gs-heat').classList.toggle('over', !!c.over); }
    $('gs-state').textContent = c.over ? 'OVERHEATED' : ready >= 1 ? 'READY' : 'RELOADING';
    $('gs-zoom').textContent = (me.gunAim?.far ? 'TOO FAR: NO LANDING  ' : `LANDS AT ${me.gunRange ?? 0} m  `) + (me.gunZoom > 1.3 ? `ZOOM ${me.gunZoom.toFixed(1)}×` : '');
    gs.classList.toggle('mortar', c.type === 'mortar');       // top-down view: the landing ring is the sight
    // in range or not: the enemy ship in front of the gun against how far this gun can throw; green = on target
    const a = me.gunAim, tg = $('gs-target');
    gs.classList.toggle('hit', !!a?.onTarget);
    tg.className = !a ? '' : a.onTarget ? 'hit' : a.brk ? 'ok' : a.target == null ? '' : a.inRange ? 'ok' : 'far';
    tg.textContent = !a ? '' : a.onTarget ? 'ON TARGET' : a.brk ? `🧱 ${a.brk.name.toUpperCase()} · ${a.brk.pct}% LEFT` : a.target == null ? `MAX RANGE ${a.max} m`
      : `TARGET ${a.target} m · ${a.inRange ? 'IN RANGE' : `OUT OF RANGE (max ${a.max} m)`}`;
  }
  const mh = G.game?.hud?.() || '';
  $('mode-hud').innerHTML = mh; $('mode-hud').classList.toggle('hidden', !mh);
  $('prompt').textContent = me.alive ? me.prompt : '';
  $('prompt').classList.toggle('hidden', !me.prompt || !me.alive);
  // crosshair with spread
  const cross = $('cross');
  cross.classList.toggle('hidden', (me.mode !== 'walk' && me.mode !== 'ladder') || me.scoped || !me.alive || me.gun.ads > 0.8);
  const px = innerHeight / (2 * Math.tan(G.camera.fov * Math.PI / 360));
  cross.style.setProperty('--gap', (6 + me.gun.spread * px) + 'px');
  $('scope').classList.toggle('hidden', !me.scoped);
  G.hitMarker = Math.max(0, (G.hitMarker || 0) - dt);
  $('hitmark').style.opacity = G.hitMarker > 0 ? 1 : 0;
  $('hitmark').style.color = G.hitHead ? '#ffcf4a' : '#ff4d4d';
  $('hurt').style.opacity = me.hurtT > 0 ? me.hurtT * 1.5 : (me.hp < 30 && me.alive ? 0.25 : 0);
  $('dead').classList.toggle('hidden', me.alive);
  $('dead-t').textContent = me.out ? (G.spec?.name ? `You are out. Watching ${G.spec.name} · LMB next · RMB previous · mouse to look around` : 'You are out. Spectating…') : me.held ? 'No ship left: you come back when a crewmate captures one.' : `Back in ${Math.ceil(me.respawnT)}…`;
  $('nuke').classList.toggle('hidden', !G.nuke);
  if (G.nuke) {         // the countdown, and how far you are from ground zero
    const p = me.worldPos(), d = Math.hypot(p.x - G.nuke.x, p.z - G.nuke.z);
    const where = d < NUKE_R ? '<small class="bad">YOU ARE IN THE RED CIRCLE: GET OUT!</small>'
      : `<small>${Math.round(d)} m from ground zero${d < NUKE_REACH ? ': still too close' : ''}</small>`;
    const html = `☢️ NUKE IN ${Math.max(0, Math.ceil(G.nuke.t))}${where}`;
    if (html !== nukeHtml) { nukeHtml = html; $('nuke').innerHTML = html; }
  }
  if (G.flashScreen > 0) G.flashScreen = Math.max(0, G.flashScreen - dt * 0.5);
  $('flash').style.opacity = G.flashScreen || 0;
  mapT -= dt;
  if (mapT <= 0) { mapT = 0.15; drawMap($('minimap'), false); if (bigOpen()) drawMap($('bigmap').querySelector('canvas'), true); }
}

// ---------- maps ----------
const TEAM_COL = { enemy: '#ff4d4d', player: '#5fd4ff', neutral: '#cfcfcf', rival1: '#f0c419', rival2: '#62e0d0', rival3: '#ff8a3a' };
// the land and sea, drawn once per size from the baked island heights: depth, beaches, grass, rock, hill shading
const mapBgs = new Map();
function mapBg(W) {
  if (mapBgs.has(W)) return mapBgs.get(W);
  const cv = document.createElement('canvas'); cv.width = cv.height = W;
  const c = cv.getContext('2d'), img = c.createImageData(W, W), d = img.data, k = MAP_HALF * 2 / W;
  const hAt = (px, py) => shoreHeight(-MAP_HALF + (px + 0.5) * k, -MAP_HALF + (py + 0.5) * k);
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * Math.min(1, Math.max(0, t)));
  const DEEP = [10, 38, 58], SHAL = [38, 128, 138], SAND = [224, 204, 146], GRASS = [92, 140, 60], HIGH = [128, 124, 108];
  for (let py = 0; py < W; py++) for (let px = 0; px < W; px++) {
    const h = hAt(px, py), o = (py * W + px) * 4;
    let col, a = 255;
    if (h < -0.5) { col = mix(DEEP, SHAL, Math.pow((h + 16) / 15.5, 2.2)); a = 200; }
    else {
      col = h < 1.7 ? SAND : mix(GRASS, HIGH, (h - 6) / 12);
      // hill shading: the light comes from the top left
      const sl = (h - hAt(Math.max(0, px - 1), Math.max(0, py - 1))) / (k * 1.41);
      col = col.map(v => v * Math.min(1.35, Math.max(0.55, 1 + sl * 0.35)));
      if (sl > 1.4 || sl < -1.4) col = mix(col, [70, 66, 60], 0.35);       // cliffs read darker
    }
    d[o] = col[0]; d[o + 1] = col[1]; d[o + 2] = col[2]; d[o + 3] = a;
  }
  c.putImageData(img, 0, 0);
  mapBgs.set(W, cv);
  return cv;
}
const bigOpen = () => !$('bigmap').classList.contains('hidden');
export function toggleBigMap(open = !bigOpen()) {
  $('bigmap').classList.toggle('hidden', !open);
  if (open) drawMap($('bigmap').querySelector('canvas'), true);
}
let placeShown = null;
function drawMap(cv, big) {
  const c = cv.getContext('2d'), W = cv.width, k = W / (MAP_HALF * 2), u = big ? 2.2 : 1;
  const X = x => (x + MAP_HALF) * k, Y = z => (z + MAP_HALF) * k;
  c.clearRect(0, 0, W, W);
  c.drawImage(mapBg(W), 0, 0);
  if (big) {      // island names
    c.textAlign = 'center'; c.font = '600 13px Barlow, sans-serif';
    for (const i of ISLANDS) if (i.name) { c.fillStyle = 'rgba(0,0,0,0.55)'; c.fillText(i.name, X(i.x) + 1, Y(i.z) + i.r * k + 15); c.fillStyle = '#f4ecd2'; c.fillText(i.name, X(i.x), Y(i.z) + i.r * k + 14); }
  }
  // places to find
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `${big ? 20 : 11}px sans-serif`;
  for (const p of POIS) c.fillText(p.icon, X(p.x), Y(p.z));
  if (big) {
    c.font = 'italic 12px Barlow, sans-serif'; c.fillStyle = '#ffe9a8';
    for (const p of POIS) c.fillText(p.name, X(p.x), Y(p.z) - 18);
  }
  c.textBaseline = 'alphabetic';
  for (const cr of G.crates) { const p = cr.state === 'deck' ? { x: cr.ship.x, z: cr.ship.z } : cr.wp; if (!p) continue; c.fillStyle = cr.loot === 'nuke' ? '#ffe14a' : '#f39a2b'; c.fillRect(X(p.x) - 1.5 * u, Y(p.z) - 1.5 * u, 3 * u, 3 * u); }
  for (const s of G.ships) {
    if (s.sunk) continue;
    c.save(); c.translate(X(s.x), Y(s.z)); c.rotate(-s.yaw);
    c.fillStyle = s.ghost ? '#3dff9e' : TEAM_COL[s.team] || '#ccc';
    c.fillRect(-s.hw * k * 1.4, -s.hl * k, s.hw * k * 2.8, s.hl * k * 2);
    c.restore();
  }
  if (G.nuke) { c.strokeStyle = '#ff2a1a'; c.lineWidth = 2; c.beginPath(); c.arc(X(G.nuke.x), Y(G.nuke.z), 50 * k, 0, 7); c.stroke(); }
  const z = G.game?.zone;
  if (z) { c.strokeStyle = '#b48cff'; c.lineWidth = 2; c.beginPath(); c.arc(X(z.x), Y(z.z), z.r * k, 0, 7); c.stroke(); }
  const me = G.me;
  if (me) {
    const p = me.worldPos();
    const a = me.mode === 'walk' ? me.worldYaw() : (me.stationShip()?.yaw ?? 0) + Math.PI;
    c.save(); c.translate(X(p.x), Y(p.z)); c.rotate(-a);
    // where you're looking
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 30 * u);
    g.addColorStop(0, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 30 * u, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5); c.closePath(); c.fill();
    c.fillStyle = '#fff'; c.strokeStyle = 'rgba(0,0,0,0.6)'; c.lineWidth = 1;
    c.beginPath(); c.moveTo(0, -5 * u); c.lineTo(3.5 * u, 4 * u); c.lineTo(-3.5 * u, 4 * u); c.closePath(); c.fill(); c.stroke();
    c.restore();
    if (!big) {        // the name of the place you're at, under the minimap
      const name = placeNear(p.x, p.z) || '';
      if (name !== placeShown) { placeShown = name; $('map-name').textContent = name; $('map-name').classList.toggle('hidden', !name); }
    }
  }
}
export { saveProfile, SHIP_TYPES };

// ---------- chat + kill feed ----------
const nameOf = id => G.players.find(p => p.id === id)?.name || G.lobby?.players.find(p => p.id === id)?.name || id;
const colorOf = id => G.lobby?.players.find(p => p.id === id)?.shirt || '#fff';
export function chatLine(id, text) {
  const d = document.createElement('div');
  d.innerHTML = `<b style="color:${colorOf(id)}"></b><span></span>`;
  d.querySelector('b').textContent = nameOf(id) + ':';
  d.querySelector('span').textContent = text;
  $('chat-log').append(d);
  while ($('chat-log').children.length > 8) $('chat-log').firstChild.remove();
  setTimeout(() => d.classList.add('old'), 9000);
  sfx.click();
}
export function killLine(m) {
  const d = document.createElement('div');
  const icon = { shark: '🦈', drown: '🌊', boom: '💥', cannon: '💥', fire: '🔥', storm: '⚡', nuke: '☢️' }[m.kind] || '🔫';
  d.textContent = m.by ? `${m.by} ${icon} ${m.victim}` : `${icon} ${m.victim}`;
  if (m.bid === G.net.id || m.vid === G.net.id) d.className = 'me';
  $('killfeed').append(d);
  while ($('killfeed').children.length > 6) $('killfeed').firstChild.remove();
  setTimeout(() => d.remove(), 7000);
}