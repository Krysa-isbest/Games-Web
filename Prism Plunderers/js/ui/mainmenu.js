// The lobby (main menu): the splash, the tab bar, the top bar values, the progress card, the squad slots and
// the keyboard shortcuts (Q / E switch tabs, Tab opens Raider, Esc goes back to Play).
import { P, Stash, saveProfile } from '../core/save.js';
import { bus } from '../core/events.js';
import { Sound, uiSfx } from '../core/sound.js';
import { $, esc } from '../core/util.js';
import { UI } from './screens.js';
import { initLobby, showTab, openLoadout, loadoutOpen } from './lobby.js';
import { openSettings } from './settings.js';
import { loadoutEmpty, loadout } from '../game/economy.js';
import { ITEMS } from '../game/items.js';
import { NET } from '../net/net.js';
import { Squad, setReady, allReady, startRaid } from '../net/squad.js';

const TABS = ['play', 'workshop', 'raider', 'skills', 'trader'];
// the build order (NEXT-CHAT.md). DONE = how many parts are finished.
const PARTS = ['Foundation', 'Player', 'Prism enemies', 'Weapons and items', 'The Ruins', 'Raid rules', 'Performance', 'Lobby and workshop', 'Skill tree', 'Menus and settings', 'Difficulty', 'Multiplayer'];
const DONE = 12;
const LINES = ['2999. They landed. We shot first.', '3000. They came back. All of them.'];
const SOON = 'Co-op comes with the multiplayer update.';

let tab = 'play', onPlay = () => {};

export function initMainMenu({ play }) {
  onPlay = play;
  renderSlots();                        // first: renderTop writes your initial into the first slot
  renderSteps();
  renderTop();
  initLobby({ refresh: renderTop });
  UI.onOpen('main', () => { renderTop(); setTab(tab, true); });
  bus.on('save:reset', renderTop);

  document.querySelectorAll('#tabs button').forEach(b => b.addEventListener('click', () => setTab(b.dataset.tab)));
  $('btn-play').onclick = () => playPressed();
  // (part 12) the squad: the slots, Ready for a friend, Start for the leader; the leader's start takes everyone in
  bus.on('squad', () => { renderSlots(); renderTop(); renderPlay(); });
  bus.on('squad:start', m => { if (!Squad.host) onPlay({ coop: m }); });
  renderPlay();
  $('bb-settings').onclick = () => openSettings();
  $('tb-me').onclick = () => UI.go('save');
  // where Play takes you: a raid in The Ruins, or the test range (free play, the full kit)
  const renderDest = () => { $('dest-name').textContent = P.dest === 'test' ? 'Test range' : 'The Ruins'; };
  renderDest();
  $('dest').onclick = () => {
    P.dest = P.dest === 'test' ? 'ruins' : 'test';
    saveProfile();
    renderDest();
    UI.toast(P.dest === 'test' ? 'Play now opens the test range (free play, the full kit).' : 'Play now starts a raid in The Ruins: 20 minutes to get out with what you find.');
  };
  $('sq-invite').onclick = () => UI.go('squad');
  $('bb-chat').onclick = () => UI.go('squad');
  $('bb-friends').onclick = () => UI.toast(SOON);

  addEventListener('keydown', onKey);
  bus.on('input:escape', () => { if (UI.current === 'main' && tab !== 'play' && !loadoutOpen()) setTab('play'); });
  splash();
}

// ---------- top bar and nameplate ----------
function renderTop() {
  $('tb-cr').textContent = P.credits.toLocaleString('en-US');
  $('tb-sp').textContent = P.skills.points;
  $('tb-init').textContent = (P.name[0] || 'P').toUpperCase();
  $('np-name').textContent = P.name;
  if (meInit) meInit.textContent = (P.name[0] || 'P').toUpperCase();
  // what you take into the next raid, under the Play button
  const L = loadout(), gear = Object.values(L.equip).filter(Boolean).map(it => ITEMS[it.id].name);
  $('play-kit').textContent = loadoutEmpty() ? 'Loadout empty: the free starting kit' : `Loadout: ${gear.join(', ') || 'no gear'}` + (gear.length ? '' : ' (Tab to change it)');
}

// ---------- the "road to the first raid" card ----------
function renderSteps() {
  $('ev-steps').innerHTML = PARTS.map((p, i) => `<i class="${i < DONE ? 'done' : i === DONE ? 'now' : ''}" title="${esc(p)}">${i + 1}</i>`).join('');
  $('ev-steps').style.setProperty('--done', `calc((100% - 44px) * ${DONE / (PARTS.length - 1)})`);
  $('ev-note').innerHTML = `${DONE} of ${PARTS.length} done. Next up: <b>${esc(PARTS[DONE] || 'the first raid')}</b>`;
}

// ---------- squad: you plus up to three friends (part 12) ----------
let meInit = null;                      // the letter in your squad slot
function renderSlots() {
  const box = $('slots');
  box.innerHTML = '';
  const me = document.createElement('div');
  me.className = 'slot me'; me.title = Squad.on ? (Squad.host ? 'You, the squad leader' : 'You') : 'You, the squad leader';
  me.innerHTML = Squad.on && !Squad.host ? '' : '<svg><use href="#i-crown"/></svg>';
  meInit = document.createElement('span');
  me.append(meInit);
  box.append(me);
  const others = Squad.on ? Squad.members.filter(m => m.id !== NET.id) : [];
  for (const m of others) {
    const s = document.createElement('button');
    s.className = 'slot mate' + (m.ready || m.host ? ' ready' : '');
    s.title = `${m.name}${m.host ? ' (leader)' : ''} · ${m.status === 'raid' ? 'in a raid' : m.ready || m.host ? 'ready' : 'not ready'}${m.ping ? ` · ${m.ping} ms` : ''}`;
    s.innerHTML = (m.host ? '<svg><use href="#i-crown"/></svg>' : '') + `<span>${esc((m.name[0] || '?').toUpperCase())}</span>`;
    s.onclick = () => UI.go('squad');
    box.append(s);
  }
  for (let i = others.length; i < 3; i++) {
    const b = document.createElement('button');
    b.className = 'slot add'; b.title = 'Invite a friend';
    b.innerHTML = '<svg><use href="#i-plus"/></svg>';
    b.onclick = () => UI.go('squad');
    box.append(b);
  }
  const row = $('sq-invite');
  if (row) row.innerHTML = Squad.on ? `<span>Squad</span><b>${Squad.size} / 4</b>` : '<span>Invite friends</span><b>Co-op</b>';
}
// the Play button: solo as before; in a squad the leader starts (when everyone is ready), a friend toggles Ready
function renderPlay() {
  const t = document.querySelector?.('#btn-play .pl-t');
  if (!t) return;
  if (!Squad.on) { t.textContent = 'Play'; return; }
  const me = Squad.members.find(m => m.id === NET.id);
  t.textContent = Squad.host ? (allReady() ? (P.dest === 'test' ? 'Start (test range)' : 'Start raid') : 'Waiting...') : me?.ready ? 'Ready ✓' : 'Ready';
}
function playPressed() {
  if (!Squad.on) { onPlay(); return; }
  if (!Squad.host) { const me = Squad.members.find(m => m.id === NET.id); setReady(!me?.ready); uiSfx.click(); return; }
  if (Squad.inRaid) { UI.toast('Your squad is still in a raid.'); return; }
  if (!allReady()) { UI.toast(`Waiting for ${Squad.members.filter(m => !m.host && !m.ready).map(m => m.name).join(', ')} to be ready.`); return; }
  const m = startRaid();
  if (m) onPlay({ coop: m });
}

// ---------- tabs ----------
function setTab(id, quiet = false) {
  if (!TABS.includes(id)) return;
  const changed = id !== tab;
  tab = id;
  $('s-main').dataset.tab = id;
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === id));
  if (id !== 'play' && !showTab(id)) $('tabpage').innerHTML = page(id);
  bus.emit('lobby:tab', id);
  if (changed && !quiet) uiSfx.click();
}
const cell = (k, v, empty = false) => `<div><small>${esc(k)}</small><b class="${empty ? 'empty' : ''}">${esc(v)}</b></div>`;
function page(id) {
  const lo = P.loadout;
  const slot = (k, v) => cell(k, v || 'Empty', !v);
  const P_ = {
    workshop: ['Workshop', 'Craft guns, heals, shield cells and repair kits from the scrap you bring back. Upgrade the benches to unlock better recipes.',
      cell('Bench level', P.workshop.level) + cell('Recipes known', P.workshop.known.length) + cell('Items in stash', Stash.total())],
    raider: ['Raider', 'Your loadout for the next raid. Weapons, shields and the backpack come with the weapons update.',
      slot('Weapon 1', lo.weapon1) + slot('Weapon 2', lo.weapon2) + slot('Melee', lo.melee) + slot('Shield', lo.shield) + slot('Backpack', lo.bag.length ? lo.bag.length + ' items' : '')],
    skills: ['Skills', 'Three paths: Mobility, Conditioning and Survival. You earn points by surviving and getting out, not only by fighting.',
      cell('Skill points', P.skills.points) + cell('Mobility', 'Locked', true) + cell('Conditioning', 'Locked', true) + cell('Survival', 'Locked', true)],
    trader: ['Trader', 'Sell the valuables you bring back for Scrap Credits, and buy materials and gear.',
      cell('Scrap Credits', P.credits.toLocaleString('en-US') + ' cr') + cell('Earned in total', P.stats.earned.toLocaleString('en-US') + ' cr')],
  }[id];
  return `<span class="chip">Coming soon</span><h2>${P_[0]}</h2><p>${P_[1]}</p><div class="tp-grid">${P_[2]}</div>`;
}

// ---------- keyboard ----------
function onKey(e) {
  if (UI.current !== 'main' || document.getElementById('splash') || e.repeat || loadoutOpen()) return;
  const t = e.target;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
  const i = TABS.indexOf(tab);
  if (e.code === 'KeyQ') setTab(TABS[(i + TABS.length - 1) % TABS.length]);
  else if (e.code === 'KeyE') setTab(TABS[(i + 1) % TABS.length]);
  else if (e.code === 'Tab') { e.preventDefault(); openLoadout(); }
  else if (e.code === 'KeyT') $('bb-chat').click();
}

// ---------- splash: two typed lines, then the title ----------
function splash() {
  const sp = $('splash'), out = $('sp-type');
  let done = false, timer = 0, line = null;
  const later = (fn, ms) => { timer = setTimeout(fn, ms); };
  function type(li = 0, ci = 0) {
    if (done) return;
    if (li >= LINES.length) { sp.classList.add('show'); later(() => sp.classList.add('ready'), 1200); return; }
    if (ci === 0) { line = document.createElement('span'); out.append(line); }
    line.textContent += LINES[li][ci];
    if (ci + 1 < LINES[li].length) later(() => type(li, ci + 1), LINES[li][ci] === '.' ? 260 : 36);
    else later(() => type(li + 1, 0), 600);
  }
  later(() => type(), 500);
  const go = e => {
    if (done) return;
    done = true; clearTimeout(timer);
    e?.preventDefault?.();
    removeEventListener('pointerdown', go, true); removeEventListener('keydown', go, true);
    sp.classList.add('show', 'out');
    Sound.init();                       // the first click or key: the sound can start now
    uiSfx.whoosh();
    setTimeout(() => sp.remove(), 950);
  };
  addEventListener('pointerdown', go, true);
  addEventListener('keydown', go, true);
}
