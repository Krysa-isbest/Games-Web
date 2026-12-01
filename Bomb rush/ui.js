// Menus, settings and the workbench blueprint. Everything here is plain HTML styled in index.html.
import { PARTS, PART_KEYS, BOMBS, BOMB_KEYS } from './recipes.js';
import { GFX_PRESETS } from './settings.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- chalk sketches ----------
const sk = (vb, body, cls = '') => `<svg class="sk ${cls}" viewBox="${vb}" aria-hidden="true"><g filter="url(#chalk)">${body}</g></svg>`;
const PART_BODY = {
  pipe: '<path d="M14 25 L50 25 M14 39 L50 39"/><ellipse cx="14" cy="32" rx="4" ry="7"/><path d="M50 25 C55 27 55 37 50 39"/><path d="M8 22 L8 42 M11 22 L11 42 M53 22 L53 42 M56 22 L56 42"/>',
  wire: '<path d="M8 44 C8 30 18 30 18 38 C18 46 28 46 28 34 C28 24 38 24 38 34 C38 46 48 46 48 38 C48 30 58 30 58 44"/><path d="M58 44 Q60 54 52 56 M8 44 Q4 50 8 54"/>',
  powder: '<path d="M20 18 L20 50 Q32 55 44 50 L44 18"/><ellipse cx="32" cy="18" rx="12" ry="4"/><path d="M20 30 Q32 34 44 30 M20 40 Q32 44 44 40"/><path d="M32 14 Q34 6 41 5 M41 5 l3 -3 M41 5 l4 1 M41 5 l1 4"/>',
  battery: '<rect x="10" y="22" width="44" height="28" rx="3"/><rect x="16" y="15" width="8" height="7"/><rect x="40" y="15" width="8" height="7"/><path d="M17 36 h8 M21 32 v8 M39 36 h8"/>',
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
};
export const bombSketch = (k, cls = '') => sk('0 0 80 80', BOMB_BODY[k], cls);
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
  ['E', 'Pick up · open the blueprint at your workbench · take a bomb'], ['Hold E', 'Steal · enter the nuke code'],
  ['Q', 'Drop'], ['F / right click', 'Punch'], ['V', 'First / third person'], ['Esc', 'Pause'],
  ['Blueprint: 1 2 3 4', 'Add pipe / wires / gunpowder / battery'], ['Backspace', 'Take the last part back out'],
  ['R', 'Same mix as last time'], ['Enter', 'Build'], ['E or right click', 'Close the blueprint'],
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
function catalogHTML(known, fresh) {
  return BOMB_KEYS.map(k => {
    const b = BOMBS[k];
    if (!known.has(k)) return `<div class="card unknown">${qSketch()}<b>???</b><i>not built yet</i></div>`;
    return `<div class="card ${fresh && fresh.has(k) ? 'fresh' : ''}">${bombSketch(k)}<b>${esc(b.name)}</b><i>${esc(b.hint)}</i></div>`;
  }).join('');
}
export function refreshCatalog() { const c = $('menuCatalog'); if (c) c.innerHTML = catalogHTML(O.known, null); }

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
}
export function initUI(opts) {
  O = opts;
  onAll('[data-panel]', 'click', el => openPanel(el.dataset.panel));
  onAll('[data-bots]', 'click', el => { O.settings.bots = +el.dataset.bots; O.save(); renderPlay(); });
  onAll('[data-min]', 'click', el => { O.settings.minutes = +el.dataset.min; O.save(); renderPlay(); });
  onAll('#setTabs [data-tab]', 'click', el => { setTab = el.dataset.tab; renderSettings(); });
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
export function showEnd(title, rows) {
  $('endTitle').textContent = title;
  $('endTable').innerHTML = rows.map(r => `<tr><td>${esc(r.name)}</td><td><b>${r.score}</b></td><td>${r.win ? '🏆' : ''}</td></tr>`).join('');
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
  const sig = JSON.stringify([st.stock, st.slots, st.result, [...st.known], [...st.fresh], st.crafting >= 0, st.bombs, st.canRepeat, st.handsFull, st.msg]);
  if (sig !== bpSig) {
    bpSig = sig;
    const crafting = st.crafting >= 0, full = st.slots.length === 5;
    $('bpStock').innerHTML = PART_KEYS.map((k, i) => {
      const n = st.stock[k], can = n > 0 && !full && !crafting;
      return `<div class="part ${n > 0 ? 'have' : 'none'} ${can ? '' : 'off'}" data-act="add:${k}" style="--c:${PARTS[k].color}">
        <span class="key">${i + 1}</span>${partSketch(k)}<span class="nm">${esc(PARTS[k].name)}</span>
        <span class="ct">${n > 0 ? '×' + n : ''}</span>${n > 0 ? '<span class="tick">✓</span>' : qSketch('miss')}</div>`;
    }).join('');
    $('bpSlots').innerHTML = [0, 1, 2, 3, 4].map(i => {
      const k = st.slots[i];
      return k ? `<div class="slot filled ${crafting ? 'off' : ''}" data-act="rem:${i}" style="--c:${PARTS[k].color}">${partSketch(k)}</div>`
        : `<div class="slot empty">${qSketch()}</div>`;
    }).join('');
    const known = st.result && st.known.has(st.result);
    $('bpResult').innerHTML = !full ? `<div class="res wait"><span class="eq">=</span><i>${5 - st.slots.length} more part${st.slots.length === 4 ? '' : 's'}</i></div>`
      : known ? `<div class="res">${bombSketch(st.result, 'draw')}<b>${esc(BOMBS[st.result].name)}</b><i>${esc(BOMBS[st.result].note)}</i></div>`
        : `<div class="res unknown">${qSketch('big')}<b>???</b><i>Never built this mix. Build it to find out.</i></div>`;
    $('bpBuild').className = `stamp ${full && !crafting ? '' : 'off'} ${crafting ? 'busy' : ''}`;
    $('bpBuild').textContent = crafting ? 'BUILDING…' : 'BUILD';
    $('bpRepeat').className = `chalkbtn ${st.canRepeat && !crafting ? '' : 'off'}`;
    $('bpShelf').innerHTML = st.bombs.length ? st.bombs.map((k, i) => `<div class="shelfbomb ${st.handsFull ? 'off' : ''}" data-act="take:${i}" title="${esc(BOMBS[k].name)}">${bombSketch(k)}<i>${esc(BOMBS[k].name)}</i></div>`).join('')
      : '<p class="empty">Nothing built yet.</p>';
    $('bpCat').innerHTML = catalogHTML(st.known, st.fresh);
    $('bpMsg').textContent = st.msg || '';
  }
  // the result sketch draws itself while building
  const d = document.querySelector ? document.querySelector('#bpResult .draw') : null;
  if (d) d.style.setProperty('--p', st.crafting >= 0 ? st.crafting.toFixed(3) : '1');
  $('bpProg').style.width = (st.crafting >= 0 ? st.crafting * 100 : 0) + '%';
  updateHover();
}
