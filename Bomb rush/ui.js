// Menus, settings and the workbench blueprint. Everything here is plain HTML styled in index.html.
import { PARTS, PART_KEYS, BOMBS, BOMB_KEYS, TIERS, TOOLS, TOOL_KEYS, needsText } from './recipes.js';
import { GFX_PRESETS } from './settings.js';
import { levelOf, MAX_LEVEL, TITLES, HATS, HAT_KEYS, PERKS, PERK_KEYS, perkSlots, SECOND_SLOT, fixProfile } from './profile.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- chalk sketches ----------
const sk = (vb, body, cls = '') => `<svg class="sk ${cls}" viewBox="${vb}" aria-hidden="true"><g filter="url(#chalk)">${body}</g></svg>`;
const PART_BODY = {
  pipe: '<path d="M14 25 L50 25 M14 39 L50 39"/><ellipse cx="14" cy="32" rx="4" ry="7"/><path d="M50 25 C55 27 55 37 50 39"/><path d="M8 22 L8 42 M11 22 L11 42 M53 22 L53 42 M56 22 L56 42"/>',
  wire: '<path d="M8 44 C8 30 18 30 18 38 C18 46 28 46 28 34 C28 24 38 24 38 34 C38 46 48 46 48 38 C48 30 58 30 58 44"/><path d="M58 44 Q60 54 52 56 M8 44 Q4 50 8 54"/>',
  powder: '<path d="M20 18 L20 50 Q32 55 44 50 L44 18"/><ellipse cx="32" cy="18" rx="12" ry="4"/><path d="M20 30 Q32 34 44 30 M20 40 Q32 44 44 40"/><path d="M32 14 Q34 6 41 5 M41 5 l3 -3 M41 5 l4 1 M41 5 l1 4"/>',
  battery: '<rect x="10" y="22" width="44" height="28" rx="3"/><rect x="16" y="15" width="8" height="7"/><rect x="40" y="15" width="8" height="7"/><path d="M17 36 h8 M21 32 v8 M39 36 h8"/>',
  tnt: '<rect x="10" y="20" width="44" height="8" rx="3"/><rect x="10" y="30" width="44" height="8" rx="3"/><rect x="10" y="40" width="44" height="8" rx="3"/><path d="M24 18 v32 M40 18 v32 M54 24 q6 -2 6 -10"/>',
  alu: '<path d="M8 46 L16 26 H48 L56 46 Z M16 26 L20 36 H52 M20 36 L8 46"/><path d="M26 30 l6 0 M36 30 l4 0"/>',
  chem: '<rect x="16" y="20" width="32" height="34" rx="4"/><path d="M22 20 v-6 h12 v6 M40 20 v-4 h5 v4 M24 30 l16 16 M40 30 l-16 16"/>',
  clock: '<circle cx="30" cy="34" r="13"/><circle cx="30" cy="34" r="4"/><path d="M30 15 v-5 M30 53 v5 M11 34 h-5 M49 34 h5 M17 21 l-4 -4 M43 47 l4 4 M43 21 l4 -4 M17 47 l-4 4"/><circle cx="52" cy="16" r="6"/>',
  fuel: '<rect x="20" y="18" width="24" height="38" rx="6"/><path d="M26 18 v-6 h12 v6 M20 30 h24 M20 44 h24"/><path d="M50 32 C56 26 58 20 54 14 C53 20 48 22 48 26"/>',
};
export const partSketch = (k, cls = '') => sk('0 0 64 64', PART_BODY[k], cls);
const FUSE = '<path d="M48 30 Q54 19 62 16"/><path d="M62 16 l4 -4 M62 16 l5 1 M62 16 l1 5 M62 16 l-4 -2"/>';
const BOMB_BODY = {
  basic: '<circle cx="40" cy="47" r="20"/>' + FUSE + '<path d="M29 42 A12 12 0 0 1 37 33"/>',
  big: '<circle cx="40" cy="48" r="26"/><path d="M50 26 Q56 14 64 12 M64 12 l4 -4 M64 12 l5 1 M64 12 l1 5"/><path d="M34 38 v12 M46 38 v12 M34 56 v1 M46 56 v1"/>',
  cluster: '<circle cx="40" cy="46" r="13"/><circle cx="17" cy="27" r="6"/><circle cx="63" cy="27" r="6"/><circle cx="17" cy="66" r="6"/><circle cx="63" cy="66" r="6"/><path d="M27 37 L22 32 M53 37 L58 32 M27 55 L22 61 M53 55 L58 61"/><path d="M44 33 Q48 24 54 22"/>',
  sticky: '<circle cx="40" cy="44" r="20"/>' + FUSE + '<path d="M24 56 Q26 66 24 72 M36 63 Q38 70 36 76 M50 60 Q52 68 50 72"/><path d="M20 50 Q26 62 40 64 Q54 62 60 50"/>',
  shock: '<circle cx="40" cy="47" r="20"/><path d="M43 33 L34 49 L42 49 L36 62"/><path d="M40 27 L40 12 M34 12 h12 M37 8 h6"/><path d="M60 30 l6 -4 M64 40 l8 0 M18 30 l-6 -4"/>',
  drill: '<circle cx="36" cy="47" r="19"/><path d="M55 39 L76 47 L55 55 Z"/><path d="M60 41 L62 53 M66 43 L68 51"/><path d="M30 29 Q30 18 38 14"/>',
  fire: '<circle cx="40" cy="50" r="19"/><path d="M40 31 C28 22 35 12 40 4 C44 13 54 18 44 31"/><path d="M40 28 C36 23 38 18 40 14 C42 19 46 22 42 28"/>',
  smoke: '<rect x="30" y="32" width="20" height="36" rx="4"/><path d="M34 32 v-6 h12 v6 M30 44 h20 M30 56 h20"/><path d="M50 24 C54 14 66 16 64 24 C72 24 72 34 64 34 M26 24 C22 14 12 18 14 26 C6 28 8 36 16 36"/>',
  bouncer: '<circle cx="40" cy="36" r="15"/><path d="M44 21 Q48 12 54 10"/><path d="M30 54 l20 4 -20 4 20 4 -20 4"/><path d="M6 72 Q14 50 22 72 M58 72 Q66 56 74 72"/>',
  mine: '<ellipse cx="40" cy="54" rx="26" ry="9"/><path d="M14 54 v6 Q40 72 66 60 v-6"/><circle cx="40" cy="48" r="4"/><path d="M28 30 q12 -10 24 0 M22 22 q18 -16 36 0"/>',
  frag: '<ellipse cx="40" cy="50" rx="16" ry="20"/><path d="M25 42 h30 M24 52 h32 M27 62 h26 M35 31 v38 M45 31 v38"/><path d="M36 28 h10 l8 -10"/>',
  firecracker: '<path d="M6 62 Q40 30 74 50"/><rect x="10" y="50" width="6" height="14" rx="2"/><rect x="24" y="40" width="6" height="14" rx="2"/><rect x="38" y="36" width="6" height="14" rx="2"/><rect x="52" y="38" width="6" height="14" rx="2"/><rect x="64" y="44" width="6" height="14" rx="2"/><path d="M70 40 l4 -6 M70 40 l6 0"/>',
  tnt: '<rect x="16" y="30" width="48" height="10" rx="4"/><rect x="16" y="42" width="48" height="10" rx="4"/><rect x="16" y="54" width="48" height="10" rx="4"/><path d="M30 28 v38 M50 28 v38"/><path d="M64 35 Q72 28 72 16 M72 16 l3 -4 M72 16 l4 2"/>',
  demolition: '<rect x="10" y="26" width="60" height="9" rx="4"/><rect x="10" y="37" width="60" height="9" rx="4"/><rect x="10" y="48" width="60" height="9" rx="4"/><rect x="10" y="59" width="60" height="9" rx="4"/><path d="M26 24 v46 M54 24 v46"/><path d="M36 10 v8 M44 10 v8 M40 10 v8"/>',
  breach: '<rect x="12" y="28" width="30" height="32" rx="3"/><path d="M18 36 h18 M18 44 h18"/><path d="M42 44 h28 M62 36 l8 8 -8 8"/><circle cx="36" cy="54" r="2"/>',
  thermite: '<rect x="30" y="16" width="20" height="32" rx="3"/><path d="M34 16 v-5 h12 v5"/><path d="M32 48 l-5 10 M40 48 v14 M48 48 l5 10"/><path d="M22 70 Q40 78 58 70"/><path d="M16 30 l-6 -2 M64 30 l6 -2"/>',
  flash: '<circle cx="40" cy="44" r="11"/><path d="M40 22 v-12 M40 66 v10 M18 44 h-12 M62 44 h12 M24 28 l-8 -8 M56 28 l8 -8 M24 60 l-8 8 M56 60 l8 8"/>',
  razor: '<circle cx="40" cy="44" r="14"/><path d="M40 30 l-3 -10 6 0 z M54 44 l10 -3 0 6 z M40 58 l3 10 -6 0 z M26 44 l-10 3 0 -6 z M50 34 l7 -7 3 4 z M30 54 l-7 7 -3 -4 z M50 54 l7 7 -4 3 z M30 34 l-7 -7 4 -3 z"/>',
  napalm: '<rect x="28" y="40" width="24" height="30" rx="4"/><path d="M40 38 C26 26 34 14 40 4 C46 16 58 24 44 38"/><path d="M22 40 C14 32 18 22 22 18 M58 40 C66 32 62 22 58 18"/><path d="M28 52 h24"/>',
  acid: '<path d="M34 10 h12 M36 10 v16 L22 62 Q20 72 28 72 H52 Q60 72 58 62 L44 26 V10"/><path d="M25 54 h30"/><circle cx="36" cy="62" r="3"/><circle cx="46" cy="66" r="2"/>',
  stink: '<path d="M18 50 C10 50 10 36 22 36 C22 24 40 22 44 32 C54 24 70 32 62 44 C72 48 66 60 56 58 H22 Z"/><path d="M28 64 q4 6 0 12 M40 62 q4 6 0 12 M52 64 q4 6 0 12"/>',
  timebomb: '<circle cx="40" cy="48" r="20"/><circle cx="40" cy="48" r="11"/><path d="M40 48 v-7 M40 48 l5 3"/><circle cx="24" cy="26" r="5"/><circle cx="56" cy="26" r="5"/><path d="M36 28 h8"/>',
  remote: '<circle cx="32" cy="50" r="17"/><path d="M32 33 v-14 M28 19 h8"/><rect x="54" y="40" width="16" height="26" rx="3"/><circle cx="62" cy="48" r="3"/><path d="M58 58 h8 M56 34 q6 -6 12 0"/>',
  roller: '<circle cx="40" cy="40" r="15"/><circle cx="24" cy="62" r="7"/><circle cx="56" cy="62" r="7"/><path d="M24 62 h32 M44 26 Q48 18 54 16"/><path d="M4 54 h10 M2 62 h10"/>',
  rocket: '<path d="M40 6 C52 16 52 42 48 56 H32 C28 42 28 16 40 6 Z"/><path d="M32 44 L22 60 L32 56 M48 44 L58 60 L48 56"/><circle cx="40" cy="28" r="5"/><path d="M36 60 q4 10 0 14 M44 60 q-4 10 0 14"/>',
  homing: '<path d="M34 10 C44 18 44 40 41 52 H27 C24 40 24 18 34 10 Z"/><path d="M27 42 L19 56 L27 53 M41 42 L49 56 L41 53"/><circle cx="64" cy="20" r="9"/><circle cx="64" cy="20" r="3"/><path d="M64 6 v8 M64 26 v8 M50 20 h8 M70 20 h8"/>',
  mirv: '<path d="M30 14 C40 22 40 44 37 56 H23 C20 44 20 22 30 14 Z"/><path d="M23 46 L15 60 L23 57 M37 46 L45 60 L37 57"/><circle cx="56" cy="20" r="5"/><circle cx="68" cy="32" r="5"/><circle cx="58" cy="42" r="5"/>',
  megabomb: '<circle cx="40" cy="48" r="27"/><circle cx="30" cy="44" r="5"/><circle cx="50" cy="44" r="5"/><path d="M33 58 h14 M37 58 v5 M43 58 v5"/><path d="M50 22 Q58 10 66 8 M66 8 l4 -4 M66 8 l5 1"/>',
  quake: '<path d="M4 58 H76"/><path d="M40 58 L34 66 L42 70 L36 78 M40 58 L48 64 L44 72"/><circle cx="40" cy="36" r="14"/><path d="M12 46 l-6 -4 M68 46 l6 -4 M16 36 l-8 -6 M64 36 l8 -6"/>',
  vortex: '<path d="M40 44 a4 4 0 1 1 4 4 a8 8 0 1 1 -8 -8 a12 12 0 1 1 12 12 a16 16 0 1 1 -16 -16 a20 20 0 1 1 20 20"/>',
};
export const bombSketch = (k, cls = '') => sk('0 0 80 80', BOMB_BODY[k], cls);
const TOOL_BODY = {
  repair: '<rect x="12" y="34" width="56" height="30" rx="3"/><path d="M28 34 v-8 h24 v8 M12 46 h56"/><path d="M34 52 h12 M40 46 v12"/><path d="M56 10 l10 10 -6 6 -10 -10 z M50 16 l-14 14"/>',
  steel: '<rect x="12" y="14" width="56" height="52" rx="2"/><path d="M12 40 h56 M40 14 v52"/><circle cx="18" cy="20" r="2.5"/><circle cx="62" cy="20" r="2.5"/><circle cx="18" cy="60" r="2.5"/><circle cx="62" cy="60" r="2.5"/><circle cx="34" cy="34" r="2"/><circle cx="46" cy="46" r="2"/>',
};
export const toolSketch = (k, cls = '') => sk('0 0 80 80', TOOL_BODY[k], cls);
const SCRIBBLE = '<path d="M14 40 C20 22 44 18 46 30 C48 42 30 40 32 52 M31 60 L32 62" />';
export const qSketch = (cls = '') => sk('0 0 64 64', SCRIBBLE, 'q ' + cls);
export const partIcon = k => `<span class="pi" style="color:${PARTS[k].color}">${partSketch(k)}</span>`;

// ---------- small helpers ----------
function onAll(sel, ev, fn) { const l = document.querySelectorAll ? document.querySelectorAll(sel) : []; for (const el of l) el.addEventListener(ev, () => fn(el)); }

// ---------- settings panel (shared by the main menu and the pause menu) ----------
let O = null;   // options handed in by the game
let setTab = 'game';
function gset(k, isNum = false) { return (s, v) => { s.gfx[k] = isNum ? +v : v; s.gfx.preset = 'custom'; }; }
const ROWS = {
  game: [
    { label: 'Mouse sensitivity', type: 'range', min: 0.2, max: 3, step: 0.05, get: s => s.sens, set: (s, v) => { s.sens = +v; }, fmt: v => (+v).toFixed(2) },
    { label: 'Field of view', type: 'range', min: 60, max: 100, step: 1, get: s => s.fov, set: (s, v) => { s.fov = +v; }, fmt: v => v + '°' },
    { label: 'Invert mouse Y', type: 'toggle', get: s => s.invert, set: (s, v) => { s.invert = v; } },
    { label: 'Camera', type: 'select', options: [['fp', 'First person'], ['tp', 'Third person']], get: s => s.view, set: (s, v) => { s.view = v; } },
    { label: 'Music volume', type: 'range', min: 0, max: 1, step: 0.05, get: s => s.musicVol, set: (s, v) => { s.musicVol = +v; }, fmt: v => Math.round(v * 100) + '%' },
    { label: 'Sound volume', type: 'range', min: 0, max: 1, step: 0.05, get: s => s.sfxVol, set: (s, v) => { s.sfxVol = +v; }, fmt: v => Math.round(v * 100) + '%' },
    { label: 'Slow motion when a house falls', type: 'toggle', get: s => s.slowmo, set: (s, v) => { s.slowmo = v; } },
  ],
  gfx: [
    { label: 'Quality preset', type: 'select', preset: true, options: [['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra'], ['custom', 'Custom']], get: s => s.gfx.preset, set: (s, v) => { if (GFX_PRESETS[v]) Object.assign(s.gfx, GFX_PRESETS[v]); s.gfx.preset = v; } },
    { label: 'Render scale', type: 'range', min: 0.5, max: 1.5, step: 0.05, get: s => s.gfx.scale, set: gset('scale', true), fmt: v => Math.round(v * 100) + '%' },
    { label: 'Shadows', type: 'select', options: [['off', 'Off'], ['low', 'Low'], ['high', 'High'], ['ultra', 'Ultra']], get: s => s.gfx.shadows, set: gset('shadows') },
    { label: 'Soft shadows', type: 'toggle', get: s => s.gfx.soft, set: gset('soft') },
    { label: 'Shadow distance', type: 'range', min: 25, max: 60, step: 1, get: s => s.gfx.shadowDist, set: gset('shadowDist', true), fmt: v => v + ' m' },
    { label: 'View distance', type: 'range', min: 100, max: 250, step: 5, get: s => s.gfx.viewDist, set: gset('viewDist', true), fmt: v => v + ' m' },
    { label: 'Texture filtering', type: 'select', options: [['1', 'Off'], ['4', '4x'], ['8', '8x'], ['16', '16x']], get: s => String(s.gfx.aniso), set: gset('aniso', true) },
    { label: 'Debris amount', type: 'select', options: [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], get: s => s.gfx.debris, set: gset('debris') },
    { label: 'Dust and smoke clouds', type: 'toggle', get: s => s.gfx.dust, set: gset('dust') },
    { label: 'Antialiasing', type: 'toggle', note: 'after reload', get: s => s.gfx.aa, set: gset('aa') },
    { label: 'Brightness', type: 'range', min: 0.6, max: 1.4, step: 0.05, get: s => s.gfx.brightness, set: (s, v) => { s.gfx.brightness = +v; }, fmt: v => Math.round(v * 100) + '%' },
    { label: 'FPS counter', type: 'toggle', get: s => s.gfx.fps, set: (s, v) => { s.gfx.fps = v; } },
  ],
};
const CONTROLS = [
  ['WASD', 'Move'], ['Mouse', 'Look'], ['Space', 'Jump'], ['Hold left click', 'Charge a throw, release to throw'],
  ['E', 'Pick up · open the blueprint at your workbench · take a bomb · push or let go of a cart'], ['Hold E', 'Steal · enter the nuke code · dig through a dumpster'],
  ['Q', 'Drop (at a cart: put your part in, or let go)'], ['F / right click', 'Punch'],
  ['1 2 3 / mouse wheel', 'Pull a bomb out of a pocket, or put the one in your hands away'],
  ['As a ghost: 1 / 2', 'Ghost / spectate (spectating: click next player, right click previous)'], ['V', 'First / third person'], ['Esc', 'Pause'],
  ['G (or click with empty hands)', 'Set off your remote bombs'], ['Hold left click with a material', 'Throw it (lands in a house = straight into its storage)'],
  ['Blueprint: 1 2 3 4', 'Add pipe / wires / gunpowder / battery'], ['5 6 7 8 9', 'Add TNT / aluminium / chemicals / clockwork / rocket fuel'], ['Backspace', 'Take the last part back out'],
  ['R', 'Same mix as last time'], ['Enter', 'Build'], ['E or right click', 'Close the blueprint'],
  ['Advanced mode: E with a Repair Kit', 'Rebuild the broken bricks around you (inside your house)'], ['E with a Steel Plate', 'Plate the wall of your house you are looking at'],
];
function rowHTML(r, i) {
  const v = r.get(O.settings);
  let ctl = '';
  if (r.type === 'range') ctl = `<input type="range" id="set_${i}" min="${r.min}" max="${r.max}" step="${r.step}" value="${v}"><b id="setv_${i}">${esc(r.fmt(v))}</b>`;
  else if (r.type === 'toggle') ctl = `<button class="tog ${v ? 'on' : ''}" id="set_${i}">${v ? 'ON' : 'OFF'}</button>`;
  else ctl = `<select id="set_${i}">${r.options.map(([val, lab]) => `<option value="${val}" ${String(v) === val ? 'selected' : ''}>${esc(lab)}</option>`).join('')}</select>`;
  return `<div class="row"><span>${esc(r.label)}${r.note ? ` <i>(${esc(r.note)})</i>` : ''}</span><div class="ctl">${ctl}</div></div>`;
}
function renderSettings() {
  const body = $('setBody'); if (!body) return;
  for (const b of document.querySelectorAll ? document.querySelectorAll('#setTabs [data-tab]') : []) b.classList.toggle('on', b.dataset.tab === setTab);
  if (setTab === 'controls') { body.innerHTML = `<table class="keys">${CONTROLS.map(([k, d]) => `<tr><td><kbd>${esc(k)}</kbd></td><td>${esc(d)}</td></tr>`).join('')}</table>`; return; }
  const rows = ROWS[setTab];
  body.innerHTML = rows.map(rowHTML).join('');
  rows.forEach((r, i) => {
    const el = $('set_' + i); if (!el) return;
    const changed = () => {
      O.save(); O.apply();
      if (r.preset) renderSettings();
      else if (setTab === 'gfx') { const p = $('set_0'); if (p) p.value = O.settings.gfx.preset; }
    };
    if (r.type === 'range') el.addEventListener('input', () => { r.set(O.settings, el.value); $('setv_' + i).textContent = r.fmt(+el.value); changed(); });
    else if (r.type === 'toggle') el.addEventListener('click', () => { const nv = !r.get(O.settings); r.set(O.settings, nv); el.classList.toggle('on', nv); el.textContent = nv ? 'ON' : 'OFF'; changed(); });
    else el.addEventListener('change', () => { r.set(O.settings, el.value); changed(); });
  });
}
export function refreshSettings() { renderSettings(); }
function mountSettings(where) { const w = $('settingsWrap'), t = $(where); if (w && t && w.parentNode !== t) t.appendChild(w); renderSettings(); }

// ---------- blueprint catalogue (main menu and workbench) ----------
const TIER_NAME = Object.fromEntries(TIERS);
const stars = n => '★'.repeat(n) + '☆'.repeat(5 - n);
// compact: blueprint strip (icons only); otherwise the menu cards with names, grouped by tier
function catalogHTML(known, fresh, compact = false, sel = null) {
  const card = k => {
    const b = BOMBS[k], act = compact ? `data-act="info:${k}"` : `data-bomb="${k}"`, on = sel === k ? 'sel' : '';
    if (!known.has(k)) return `<div class="card unknown t-${b.tier} ${on}" ${act}>${qSketch()}${compact ? '' : `<b>???</b><i>${TIER_NAME[b.tier]}</i>`}</div>`;
    return `<div class="card t-${b.tier} ${on} ${fresh && fresh.has(k) ? 'fresh' : ''}" ${act}>${bombSketch(k)}${compact ? '' : `<b>${esc(b.name)}</b>`}</div>`;
  };
  if (compact) return BOMB_KEYS.map(card).join('');
  return TIERS.map(([t, name]) => `<h4 class="tierh t-${t}">${name} <span>${BOMB_KEYS.filter(k => BOMBS[k].tier === t && known.has(k)).length}/${BOMB_KEYS.filter(k => BOMBS[k].tier === t).length}</span></h4>
    <div class="cat">${BOMB_KEYS.filter(k => BOMBS[k].tier === t).map(card).join('')}</div>`).join('');
}
// the details you get by clicking a bomb: damage, blast size, what it does and how to make it
export function bombDetailHTML(k, known) {
  const b = BOMBS[k], isKnown = known.has(k);
  return `<div class="bdetail t-${b.tier}">
    ${isKnown ? bombSketch(k, 'big') : qSketch('big')}
    <div><b>${isKnown ? esc(b.name) : '???'}</b> <span class="tier">${TIER_NAME[b.tier]}</span>
    <div class="dmg"><span title="Damage">${stars(b.dmg)}</span> ${b.R ? `<i>blast ${b.R} m</i>` : '<i>no blast</i>'}</div>
    <p>${isKnown ? esc(b.desc) : 'You have not built this one yet. Try new mixes at your workbench.'}</p>
    <p class="recipe">${isKnown ? 'Recipe: ' + esc(b.hint) : b.tier === 'common' ? 'Made from common junk.' : b.tier === 'rare' ? 'Needs a rare material.' : 'Needs rocket fuel or two rare materials.'}</p></div></div>`;
}
let menuSel = null;
export function refreshCatalog() {
  const c = $('menuCatalog'); if (!c) return;
  c.innerHTML = catalogHTML(O.known, null, false, menuSel);
  const d = $('menuBombInfo'); if (d) d.innerHTML = menuSel ? bombDetailHTML(menuSel, O.known) : '<p class="hintp">Click a bomb to see what it does.</p>';
}

// ---------- main menu, pause, end ----------
let panel = null;
function openPanel(name) {
  panel = panel === name ? null : name;
  for (const p of document.querySelectorAll ? document.querySelectorAll('.clip[data-name]') : []) p.classList.toggle('open', p.dataset.name === panel);
  for (const b of document.querySelectorAll ? document.querySelectorAll('[data-panel]') : []) b.classList.toggle('on', b.dataset.panel === panel);
  if (panel === 'settings') mountSettings('menuSettings');
  if (panel === 'blueprints') refreshCatalog();
}
function renderPlay() {
  const s = O.settings;
  for (const b of document.querySelectorAll ? document.querySelectorAll('[data-bots]') : []) b.classList.toggle('on', +b.dataset.bots === s.bots);
  for (const b of document.querySelectorAll ? document.querySelectorAll('[data-min]') : []) b.classList.toggle('on', +b.dataset.min === s.minutes);
  for (const b of document.querySelectorAll ? document.querySelectorAll('[data-mode]') : []) b.classList.toggle('on', b.dataset.mode === s.mode);
  for (const b of document.querySelectorAll ? document.querySelectorAll('[data-teams]') : []) b.classList.toggle('on', b.dataset.teams === s.teams);
  for (const b of document.querySelectorAll ? document.querySelectorAll('[data-team]') : []) b.classList.toggle('on', +b.dataset.team === s.team);
  const tr = $('teamRow'); if (tr) tr.style.display = s.teams === '2v2' ? '' : 'none';
  const td = $('teamsDesc'); if (td) td.textContent = s.teams === '2v2'
    ? 'Two houses against two. Your teammate lives closest to you. Bots fill the empty spots; the team with the most points wins.'
    : 'Everyone for themselves.';
  const md = $('modeDesc'); if (md) md.textContent = s.mode === 'advanced'
    ? 'Advanced: build Repair Kits and Steel Plates on your blueprint to fix and armour your house. Bots do it too.'
    : 'Classic: just bombs. Whatever gets blown up stays blown up.';
}
// ---------- Part 9: the demolition licence (level, XP, title, hat, perks) ----------
function renderProfile() {
  const box = $('profile'), p = O.profile; if (!box || !p) return;
  const L = levelOf(p.xp), lvl = L.level, slots = perkSlots(lvl);
  const chip = (attr, key, label, on, lockLvl) => lockLvl > lvl
    ? `<button disabled title="Unlocks at level ${lockLvl}">🔒 ${esc(label)} <small>Lv ${lockLvl}</small></button>`
    : `<button ${attr}="${esc(key)}" class="${on ? 'on' : ''}">${esc(label)}</button>`;
  const perkDesc = p.perks.length ? p.perks.map(k => `<b>${esc(PERKS[k].name)}:</b> ${esc(PERKS[k].desc)}`).join('<br>') : 'No perk picked.';
  box.innerHTML = `<div class="licence">
    <div class="lic-top"><b class="lvl">LV ${lvl}</b><span class="ttl">${esc(p.title)}</span><span class="stamp">BOMB RUSH · LICENSED</span></div>
    <div class="xpbar"><i style="width:${lvl >= MAX_LEVEL ? 100 : Math.round(L.into / L.need * 100)}%"></i></div>
    <div class="xptxt">${lvl >= MAX_LEVEL ? `Max level. ${p.xp} XP in total.` : `${L.into} / ${L.need} XP to level ${lvl + 1}. Every brick you knock out is 1 XP.`}</div>
    <div class="lic-row"><span>Title</span><div class="chips">${TITLES.filter(t => t[0] <= lvl).map(t => chip('data-ptitle', t[1], t[1], p.title === t[1], 0)).join('')}</div></div>
    <div class="lic-row"><span>Hat</span><div class="chips">${HAT_KEYS.map(k => chip('data-phat', k, HATS[k].name, p.hat === k, HATS[k].lvl)).join('')}</div></div>
    <div class="lic-row"><span>Perk (${slots} slot${slots > 1 ? 's' : ''}${slots < 2 ? `, a 2nd at level ${SECOND_SLOT}` : ''})</span><div class="chips">${PERK_KEYS.map(k => chip('data-pperk', k, PERKS[k].name, p.perks.includes(k), PERKS[k].lvl)).join('')}</div>
      <p class="perkdesc">${perkDesc}</p></div>
  </div>`;
}
function profileClick(e) {
  const t = e.target && e.target.closest ? e.target.closest('button') : null, p = O.profile;
  if (!t || t.disabled || !p) return;
  if (t.dataset.ptitle) p.title = t.dataset.ptitle;
  else if (t.dataset.phat) p.hat = t.dataset.phat;
  else if (t.dataset.pperk) {
    const k = t.dataset.pperk;
    if (p.perks.includes(k)) p.perks = p.perks.filter(x => x !== k);
    else { p.perks.push(k); while (p.perks.length > perkSlots(levelOf(p.xp).level)) p.perks.shift(); }   // full: the oldest pick goes
  } else return;
  fixProfile(p);
  if (O.onProfile) O.onProfile();
  renderProfile();
}
export function initUI(opts) {
  O = opts;
  const pr = $('profile'); if (pr && pr.addEventListener) pr.addEventListener('click', profileClick);
  renderProfile();
  onAll('[data-panel]', 'click', el => openPanel(el.dataset.panel));
  onAll('[data-bots]', 'click', el => { O.settings.bots = +el.dataset.bots; O.save(); renderPlay(); });
  onAll('[data-min]', 'click', el => { O.settings.minutes = +el.dataset.min; O.save(); renderPlay(); });
  onAll('[data-mode]', 'click', el => { O.settings.mode = el.dataset.mode; O.save(); renderPlay(); if (O.onTeams) O.onTeams(); });
  onAll('[data-teams]', 'click', el => { O.settings.teams = el.dataset.teams; O.save(); renderPlay(); if (O.onTeams) O.onTeams(); });
  onAll('[data-team]', 'click', el => { O.settings.team = +el.dataset.team; O.save(); renderPlay(); if (O.onTeams) O.onTeams(); });
  onAll('#setTabs [data-tab]', 'click', el => { setTab = el.dataset.tab; renderSettings(); });
  const mc = $('menuCatalog');
  if (mc && mc.addEventListener) mc.addEventListener('click', e => { const t = e.target && e.target.closest ? e.target.closest('[data-bomb]') : null; if (t) { menuSel = menuSel === t.dataset.bomb ? null : t.dataset.bomb; refreshCatalog(); } });
  const go = $('go'); if (go) go.onclick = () => O.onStart();
  const nm = $('newMap'); if (nm) nm.onclick = () => O.onNewMap(null);
  const us = $('useSeed'); if (us) us.onclick = () => { const v = parseInt($('seedIn').value, 10); if (v >= 0) O.onNewMap(v); };
  const r = $('resume'); if (r) r.onclick = () => O.onResume();
  const ps = $('pauseSet'); if (ps) ps.onclick = () => { const w = $('pauseSettings'); const on = !w.classList.contains('open'); w.classList.toggle('open', on); if (on) mountSettings('pauseSettings'); };
  for (const id of ['quit', 'endMenu']) { const q = $(id); if (q) q.onclick = () => O.onQuit(); }
  $('seed').textContent = O.seed; $('seed2').textContent = O.seed;
  $('ver').textContent = O.version;
  renderPlay();
  refreshCatalog();
}
export function showMenu(on) {
  $('menu').classList.toggle('hidden', !on);
  $('hud').style.display = on ? 'none' : 'block';   // no timer or crosshair behind the menu
  if (!on) openPanel(null);
}
export function showPause(on) {
  $('pause').style.display = on ? 'flex' : 'none';
  if (!on) $('pauseSettings').classList.remove('open');
}
export function showEnd(title, rows, xpHtml = '') {
  $('endTitle').textContent = title;
  $('endTable').innerHTML = rows.map(r => `<tr><td>${esc(r.name)}${r.rank ? ` <span class="rank">${esc(r.rank)}</span>` : ''}</td><td><b>${r.score}</b></td><td>${r.win ? '🏆' : ''}</td></tr>`).join('');
  const x = $('endXp'); if (x) x.innerHTML = xpHtml;   // (built by game.js from numbers and fixed names only)
  $('end').style.display = 'flex';
}
export function setFps(on, n) { const f = $('fps'); f.style.display = on ? 'block' : 'none'; if (on) f.textContent = n + ' fps'; }

// ---------- the workbench blueprint ----------
// Driven by a chalk cursor that the (still locked) mouse moves, so the match never pauses.
let bpSig = '', hoverEl = null;
const cur = { x: 0, y: 0 };
export function bpOpen() {
  $('bp').classList.add('open');
  const r = $('bpPaper').getBoundingClientRect();
  cur.x = r.left + r.width / 2; cur.y = r.top + r.height * 0.45;
  bpSig = '';
  placeCursor();
}
export function bpClose() { $('bp').classList.remove('open'); if (hoverEl) hoverEl.classList.remove('hover'); hoverEl = null; }
function placeCursor() { const c = $('bpCursor'); c.style.left = cur.x + 'px'; c.style.top = cur.y + 'px'; }
function updateHover() {
  const el = document.elementFromPoint ? document.elementFromPoint(cur.x, cur.y) : null;
  const t = el && el.closest ? el.closest('[data-act]') : null;
  if (t === hoverEl) return;
  if (hoverEl) hoverEl.classList.remove('hover');
  hoverEl = t;
  if (hoverEl) hoverEl.classList.add('hover');
}
export function bpMove(dx, dy) {
  const r = $('bp').getBoundingClientRect();
  cur.x = Math.max(r.left + 4, Math.min(r.right - 4, cur.x + dx));
  cur.y = Math.max(r.top + 4, Math.min(r.bottom - 4, cur.y + dy));
  placeCursor(); updateHover();
}
export function bpClick() { updateHover(); return hoverEl && !hoverEl.classList.contains('off') ? hoverEl.dataset.act : null; }
// st: { stock, slots, result, known, fresh, crafting (0..1 or -1), bombs, canRepeat, handsFull, msg }
export function bpRender(st) {
  const sig = JSON.stringify([st.stock, st.slots, st.result, [...st.known], [...st.fresh], st.crafting >= 0, st.bombs, st.canRepeat, st.handsFull, st.msg, st.info, st.advanced, st.tools, st.toolCan, st.craftTool]);
  if (sig !== bpSig) {
    bpSig = sig;
    const crafting = st.crafting >= 0, full = st.slots.length === 5;
    $('bpStock').innerHTML = PART_KEYS.map((k, i) => {
      const n = st.stock[k], can = n > 0 && !full && !crafting, rare = PARTS[k].tier !== 'common';
      return `<div class="part ${n > 0 ? 'have' : 'none'} ${rare ? 'rare' : ''} ${can ? '' : 'off'}" data-act="add:${k}" style="--c:${PARTS[k].color}">
        <span class="key">${i + 1}</span>${partSketch(k)}<span class="nm">${esc(PARTS[k].name)}</span>
        <span class="ct">${n > 0 ? '×' + n : ''}</span>${n > 0 ? '<span class="tick">✓</span>' : qSketch('miss')}</div>`;
    }).join('');
    $('bpSlots').innerHTML = [0, 1, 2, 3, 4].map(i => {
      const k = st.slots[i];
      return k ? `<div class="slot filled ${crafting ? 'off' : ''}" data-act="rem:${i}" style="--c:${PARTS[k].color}">${partSketch(k)}</div>`
        : `<div class="slot empty">${qSketch()}</div>`;
    }).join('');
    const known = st.result && st.known.has(st.result);
    $('bpResult').innerHTML = st.craftTool ? `<div class="res">${toolSketch(st.craftTool, 'draw')}<b>${esc(TOOLS[st.craftTool].name)}</b><i>${esc(TOOLS[st.craftTool].use)}</i></div>`
      : st.info ? bombDetailHTML(st.info, st.known) : !full ? `<div class="res wait"><span class="eq">=</span><i>${5 - st.slots.length} more part${st.slots.length === 4 ? '' : 's'}</i></div>`
      : known ? `<div class="res">${bombSketch(st.result, 'draw')}<b>${esc(BOMBS[st.result].name)}</b><i>${esc(BOMBS[st.result].note)}</i></div>`
        : `<div class="res unknown">${qSketch('big')}<b>???</b><i>Never built this mix. Build it to find out.</i></div>`;
    $('bpBuild').className = `stamp ${full && !crafting ? '' : 'off'} ${crafting ? 'busy' : ''}`;
    $('bpBuild').textContent = crafting ? 'BUILDING…' : 'BUILD';
    $('bpRepeat').className = `chalkbtn ${st.canRepeat && !crafting ? '' : 'off'}`;
    const tools = st.tools || [];
    $('bpShelf').innerHTML = st.bombs.length || tools.length
      ? st.bombs.map((k, i) => `<div class="shelfbomb ${st.handsFull ? 'off' : ''}" data-act="take:${i}" title="${esc(BOMBS[k].name)}">${bombSketch(k)}<i>${esc(BOMBS[k].name)}</i></div>`).join('') +
        tools.map((k, i) => `<div class="shelfbomb tool ${st.handsFull ? 'off' : ''}" data-act="takeTool:${i}" title="${esc(TOOLS[k].name)}">${toolSketch(k)}<i>${esc(TOOLS[k].name)}</i></div>`).join('')
      : '<p class="empty">Nothing built yet.</p>';
    // advanced mode: fixed tool recipes
    const tb = $('bpTools');
    if (tb) {
      tb.style.display = st.advanced ? 'block' : 'none';
      if (st.advanced) tb.innerHTML = '<h3>Tools</h3>' + TOOL_KEYS.map(k => {
        const can = st.toolCan && st.toolCan[k] && !crafting, busy = st.craftTool === k;
        return `<div class="toolrow ${can ? '' : 'off'} ${busy ? 'busy' : ''}" data-act="tool:${k}">${toolSketch(k)}<div><b>${esc(TOOLS[k].name)}</b><i>${esc(needsText(TOOLS[k].needs))}</i></div><span class="mini">${busy ? '…' : 'BUILD'}</span></div>`;
      }).join('');
    }
    $('bpCat').innerHTML = catalogHTML(st.known, st.fresh, true, st.info);
    $('bpCatCount').textContent = `${[...st.known].length} of ${BOMB_KEYS.length} · click one for details`;
    $('bpMsg').textContent = st.msg || '';
  }
  // the result sketch draws itself while building
  const d = document.querySelector ? document.querySelector('#bpResult .draw') : null;
  if (d) d.style.setProperty('--p', st.crafting >= 0 ? st.crafting.toFixed(3) : '1');
  $('bpProg').style.width = (st.crafting >= 0 ? st.crafting * 100 : 0) + '%';
  updateHover();
}
