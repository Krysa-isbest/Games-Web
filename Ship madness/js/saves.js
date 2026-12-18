// Saves (main menu tab, v0.6.34): what this browser keeps for Ship Madness, and copies of it.
// - Your save: the profile (name, colours, FFA + Campaign progress, the Sandbox loadout); settings and key binds too.
// - Export to a .json file or copy it; import from a file or pasted text. Everything read is checked and
//   repaired first (cleanProfile), so a broken or old file can't break the game.
// - Backups kept in this browser (up to MAX): save a copy, load, export, rename, delete.
// - Reset one part (FFA, Campaign, Sandbox, name and colours), all progress, or wipe everything.
// Every load, import or reset first keeps the save as it was in the "Before the last change" backup (an undo).
import { P, S, VERSION, PKEY, SKEY, saveProfile, defaultProfile, defaultSettings, newKit, newProg, newSandboxKit } from './state.js';
import { ACTIONS, BINDS, KEY as KKEY } from './keys.js';
import { SHIP_TYPES } from './ship.js';
import { WEAPONS } from './weapons.js';
import { levelInfo, resetMode } from './progression.js';
import { sfx } from './sfx.js';

const BKEY = 'shipmadness.backups';
const MAX = 12;                       // backups you save yourself (the automatic one doesn't count)
const FORMAT = 1;
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = o => JSON.parse(JSON.stringify(o));
const obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : null;
const num = (v, d, max = 1e9) => Number.isFinite(+v) && +v >= 0 ? Math.min(+v, max) : d;
const HEX = /^#[0-9a-f]{6}$/i;
const COLOURS = ['hull', 'trim', 'sail', 'shirt'];

let refresh = () => {};               // ui.js refreshProfile (the chip at the top of the menu)
let toast = () => {};
let pending = null;                   // a save read from a file / paste / backup, waiting for "Load it"
let pasteOpen = false, copyText = null;

export function initSaves(o) { refresh = o.refresh || refresh; toast = o.toast || toast; }

// ---------- checking what we read ----------
function cleanKit(raw, def) {
  const r = obj(raw) || {};
  const k = { ...def, ...r };
  k.ships = {};
  for (const [key, v] of Object.entries(obj(r.ships) || {})) if (SHIP_TYPES[key] && obj(v)) k.ships[key] = v;
  if (!Object.keys(k.ships).length) k.ships = clone(def.ships);
  if (typeof k.ship !== 'string' || !k.ships[k.ship]) k.ship = Object.keys(k.ships)[0];
  k.loadout = { ...def.loadout };
  for (const [slot, id] of Object.entries(obj(r.loadout) || {})) {
    if (slot === 'skill') { if (typeof id === 'string') k.loadout.skill = id; }
    else if (typeof id === 'string' && WEAPONS[id]) k.loadout[slot] = id;
  }
  k.att = obj(r.att) || {};
  if (k.crew != null && !Array.isArray(k.crew)) k.crew = [];
  if (k.vest != null) k.vest = Math.round(num(k.vest, 0, 3));
  return k;
}
export function cleanProfile(raw) {
  const r = obj(raw) || {}, p = defaultProfile();
  if (typeof r.name === 'string' && r.name.trim()) p.name = r.name.trim().slice(0, 16);
  for (const c of COLOURS) if (HEX.test(r[c])) p[c] = r[c];
  for (const m of ['ffa', 'camp']) {
    const g = obj(obj(r.prog)?.[m]);
    if (!g) continue;
    const d = newProg();
    p.prog[m] = { ...g, xp: Math.round(num(g.xp, 0)), ft: Math.round(num(g.ft, d.ft)), owned: Array.isArray(g.owned) ? g.owned.filter(x => typeof x === 'string') : d.owned, kit: cleanKit(g.kit, newKit()) };
  }
  if (obj(r.sandbox)) p.sandbox = cleanKit(r.sandbox, newSandboxKit());
  return p;
}
function cleanSettings(raw) {
  const d = defaultSettings(), out = {};
  for (const [k, v] of Object.entries(obj(raw) || {})) {
    if (k in d ? typeof v === typeof d[k] : typeof v === 'boolean') out[k] = v;      // (flags the game adds later are booleans)
  }
  return out;
}
function cleanKeys(raw) {
  const out = {};
  for (const [k, v] of Object.entries(obj(raw) || {})) if (ACTIONS[k] && typeof v === 'string' && v.length < 40) out[k] = v;
  return out;
}
// a file, pasted text or a backup → { profile, settings?, keys?, ver, at } (null = not a Ship Madness save)
function readSave(o) {
  o = obj(o);
  if (!o) return null;
  if (o.game === 'Ship Madness' && obj(o.profile)) {
    return { profile: cleanProfile(o.profile), settings: obj(o.settings) ? cleanSettings(o.settings) : null, keys: obj(o.keys) ? cleanKeys(o.keys) : null, ver: String(o.version || '?'), at: Date.parse(o.exported) || null };
  }
  if (obj(o.prog) || obj(o.sandbox)) return { profile: cleanProfile(o), settings: null, keys: null, ver: '?', at: null };    // a bare profile (copied out of the browser)
  return null;
}

// ---------- what's stored ----------
const snap = () => ({ profile: clone(P), settings: clone(S), keys: clone(BINDS) });
const fileOf = (d, name) => ({ game: 'Ship Madness', format: FORMAT, version: VERSION, exported: new Date().toISOString(), name: name || undefined, profile: d.profile, settings: d.settings || undefined, keys: d.keys || undefined });
function backups() { try { const b = JSON.parse(localStorage.getItem(BKEY)); return Array.isArray(b) ? b.filter(x => obj(x) && obj(x.data)) : []; } catch { return []; } }
function putBackups(list) {
  try { localStorage.setItem(BKEY, JSON.stringify(list)); return true; }
  catch { toast('The browser has no room left for more backups. Delete one, or export it to a file.', 'bad'); return false; }
}
function addBackup(name, data, auto = false) {
  const list = backups().filter(b => !(auto && b.auto));
  if (!auto && list.filter(b => !b.auto).length >= MAX) { toast(`You have ${MAX} backups already. Delete one first.`, 'warn'); return false; }
  const b = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: String(name).slice(0, 40), at: Date.now(), ver: VERSION, auto, data };
  if (auto) list.unshift(b); else list.push(b);
  return putBackups(list);
}
const undoPoint = () => addBackup('Before the last change', snap(), true);
const kb = s => (new Blob([s || '']).size / 1024).toFixed(1) + ' KB';
const when = t => t ? new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'unknown date';

// put a profile in place of the current one (same object: every module holds P)
function setProfile(p) {
  for (const k of Object.keys(P)) delete P[k];
  Object.assign(P, p);
  saveProfile(); refresh();
}
// settings and keys are read once at start-up: store them, then start the game again
function storeAndRestart(settings, keys) {
  if (settings) localStorage.setItem(SKEY, JSON.stringify({ ...defaultSettings(), ...settings }));
  if (keys) localStorage.setItem(KKEY, JSON.stringify(keys));
  toast('Restarting the game to apply the settings and keys…', 'good');
  setTimeout(() => location.reload(), 1200);
}

// ---------- files ----------
function download(data, name) {
  const safe = String(name || P.name).replace(/[^\w-]+/g, '_').slice(0, 24) || 'save';
  const day = new Date().toISOString().slice(0, 10);
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = `ship-madness-${safe}-${day}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast('💾 Save exported to your downloads.', 'good');
}
function readText(text, from) {
  let o = null;
  try { o = JSON.parse(text); } catch { /* below */ }
  const d = readSave(o);
  if (!d) { toast('That is not a Ship Madness save.', 'bad'); return; }
  pending = { ...d, from };
  pasteOpen = false;
  render();
}
function pickFile() {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = '.json,application/json,text/plain';
  inp.onchange = async () => {
    const f = inp.files?.[0];
    if (!f) return;
    if (f.size > 2e6) { toast('That file is too big to be a save.', 'bad'); return; }
    readText(await f.text(), `the file "${f.name}"`);
  };
  inp.click();
}
async function copyNow() {
  const text = JSON.stringify(fileOf(snap()));
  try { await navigator.clipboard.writeText(text); toast('📋 Save copied. Paste it anywhere to keep it.', 'good'); copyText = null; }
  catch { copyText = text; toast('The browser would not copy it: select the text below and copy it yourself.', 'warn'); }
  render();
}

// ---------- applying ----------
function loadPending() {
  const d = pending, want = id => $(id)?.checked;
  const useP = want('sv-use-p'), useS = d.settings && want('sv-use-s'), useK = d.keys && want('sv-use-k');
  if (!useP && !useS && !useK) { toast('Tick what to load first.', 'warn'); return; }
  undoPoint();
  pending = null;
  if (useP) setProfile(d.profile);
  sfx.coin?.();
  if (useS || useK) return storeAndRestart(useS ? d.settings : null, useK ? d.keys : null);
  toast(`✅ Loaded ${d.profile.name}'s save.`, 'good');
  render();
}
const RESETS = {
  ffa: ['Reset Free-for-all progress', 'Level, FT, unlocks and loadout back to the start.', () => resetMode('ffa')],
  camp: ['Reset Campaign progress', 'Level, FT, unlocks, crew and loadout back to the start.', () => resetMode('camp')],
  sandbox: ['Reset the Sandbox loadout', 'The Sandbox ship and weapons as they were at first.', () => { P.sandbox = newSandboxKit(); saveProfile(); }],
  look: ['Reset name and colours', 'Back to "Sailor" with the default ship colours.', () => { const d = defaultProfile(); P.name = d.name; for (const c of COLOURS) P[c] = d[c]; saveProfile(); }],
  all: ['Reset all progress', 'The whole profile as on the first day. Settings and keys stay.', () => setProfile(defaultProfile())],
};
function doReset(k) {
  undoPoint();
  RESETS[k][2]();
  refresh(); sfx.click?.();
  toast(`${RESETS[k][0]}: done. The old save is in your backups as "Before the last change".`, 'warn');
  render();
}
function wipeAll() {
  for (const k of [PKEY, SKEY, KKEY, BKEY, 'shipmadness.tips']) localStorage.removeItem(k);
  toast('Everything is deleted. Starting fresh…', 'warn');
  setTimeout(() => location.reload(), 1000);
}

// ---------- the tab ----------
function line(p) {
  const f = levelInfo(p.prog.ffa.xp), c = levelInfo(p.prog.camp.xp);
  return `⚔️ FFA Lv <b>${f.level}</b> · ${p.prog.ffa.ft} FT &nbsp; 🧭 Campaign Lv <b>${c.level}</b> · ${p.prog.camp.ft} FT`;
}
function who(p) { return `<span class="sv-dot" style="background:${esc(p.shirt)}">${esc((p.name[0] || 'S').toUpperCase())}</span><b>${esc(p.name)}</b>`; }
function pendingCard() {
  if (!pending) return '';
  const d = pending, p = d.profile;
  return `<div class="card-glass sv-card sv-pending">
    <h3>📂 Load from ${esc(d.from)}</h3>
    <div class="sv-who">${who(p)}<small>${d.ver !== '?' ? 'from ' + esc(d.ver) : ''}${d.at ? ' · saved ' + when(d.at) : ''}</small></div>
    <p class="sv-line">${line(p)}</p>
    <label class="sv-tick"><input type="checkbox" id="sv-use-p" checked> Progress, unlocks, loadouts, name and colours</label>
    <label class="sv-tick ${d.settings ? '' : 'off'}"><input type="checkbox" id="sv-use-s" ${d.settings ? '' : 'disabled'}> Settings (graphics, sound, mouse)${d.settings ? '' : ' · not in this save'}</label>
    <label class="sv-tick ${d.keys ? '' : 'off'}"><input type="checkbox" id="sv-use-k" ${d.keys ? '' : 'disabled'}> Key binds${d.keys ? '' : ' · not in this save'}</label>
    <p class="sv-note">This replaces what you have now. Your current save goes into the backups as "Before the last change" first, so you can go back. Settings and keys restart the game.</p>
    <div class="sv-row"><button id="sv-load" class="primary">Load it</button><button id="sv-keep">Keep it as a backup instead</button><button id="sv-cancel">Cancel</button></div>
  </div>`;
}
export function render() {
  const box = $('tab-saves');
  if (!box) return;
  const list = backups(), mine = list.filter(b => !b.auto), auto = list.find(b => b.auto);
  const used = kb(localStorage.getItem(PKEY)) , bused = kb(localStorage.getItem(BKEY));
  const item = b => {
    const p = cleanProfile(b.data.profile);
    return `<div class="sv-item ${b.auto ? 'auto' : ''}" data-id="${esc(b.id)}">
      <div class="sv-item-top">${b.auto ? `<b class="sv-undo">↩ ${esc(b.name)}</b>` : `<input class="sv-rename" value="${esc(b.name)}" maxlength="40" title="Click to rename">`}<small>${when(b.at)} · ${esc(b.ver || '?')}</small></div>
      <div class="sv-who small">${who(p)}<span class="sv-line">${line(p)}</span></div>
      <div class="sv-row"><button data-b="load">Load</button><button data-b="export">⬇ Export</button><button data-b="del" class="sv-danger">Delete</button></div>
    </div>`;
  };
  box.innerHTML = `<h2 class="section-title">Saves</h2>
  <div class="sv-grid">
    <div class="sv-col">
      ${pendingCard()}
      <div class="card-glass sv-card">
        <h3>💾 Your save</h3>
        <div class="sv-who">${who(P)}<small>in this browser · ${used}</small></div>
        <p class="sv-line">${line(P)}</p>
        <p class="sv-note">The game saves by itself after every match and every purchase. It lives in this browser only: clearing the browser's data deletes it. Export it to keep a copy, or to carry it to another computer.</p>
        <div class="sv-row">
          <button id="sv-export" class="primary">⬇ Export to a file</button>
          <button id="sv-copy">📋 Copy</button>
          <button id="sv-import">📂 Load a file</button>
          <button id="sv-paste">📝 Paste</button>
        </div>
        ${copyText ? `<textarea class="sv-text" readonly>${esc(copyText)}</textarea>` : ''}
        ${pasteOpen ? `<textarea id="sv-paste-in" class="sv-text" placeholder="Paste a Ship Madness save here"></textarea><div class="sv-row"><button id="sv-paste-go" class="primary">Read it</button><button id="sv-paste-x">Cancel</button></div>` : ''}
        <p class="sv-note">Exports include your settings and key binds too. When you load one, you choose which parts to take.</p>
      </div>
      <div class="card-glass sv-card">
        <h3>🧹 Reset</h3>
        <p class="sv-note">Click a button twice to do it. Every reset keeps the old save as the "Before the last change" backup.</p>
        <div class="sv-resets">${Object.entries(RESETS).map(([k, [n, d]]) => `<button data-reset="${k}" class="sv-danger" title="${esc(d)}">${esc(n)}</button>`).join('')}</div>
        <div class="sv-row"><button id="sv-wipe" class="sv-danger sv-wipe" title="Progress, settings, key binds and every backup: like the first time you played">☠ Delete everything</button></div>
      </div>
    </div>
    <div class="sv-col">
      <div class="card-glass sv-card">
        <h3>🗂 Backups in this browser <small>${mine.length}/${MAX} · ${bused}</small></h3>
        <div class="sv-row"><input id="sv-newname" class="sv-input" maxlength="40" placeholder="Backup name" value="${esc(P.name)} · ${esc(new Date().toLocaleDateString())}"><button id="sv-backup" class="primary">＋ Save a backup now</button></div>
        <div class="sv-list">
          ${auto ? item(auto) : ''}
          ${mine.length ? mine.slice().reverse().map(item).join('') : '<p class="sv-note">No backups yet. A backup is a copy of your save you can go back to, say before you try something new.</p>'}
        </div>
      </div>
    </div>
  </div>`;
  wire(box);
}

export const _test = { readSave, fileOf, snap, addBackup, backups, doReset };       // (.tests/test12.mjs)

// two clicks for anything that deletes (the button asks "Sure?" for 3 s)
function twice(btn, fn) {
  if (btn.dataset.arm) { delete btn.dataset.arm; btn.classList.remove('arm'); return fn(); }
  const txt = btn.textContent;
  btn.dataset.arm = '1'; btn.classList.add('arm'); btn.textContent = 'Sure? Click again';
  setTimeout(() => { if (btn.isConnected && btn.dataset.arm) { delete btn.dataset.arm; btn.classList.remove('arm'); btn.textContent = txt; } }, 3000);
}
function wire(box) {
  const on = (id, fn) => { const e = $(id); if (e) e.onclick = fn; };
  on('sv-export', () => download(fileOf(snap())));
  on('sv-copy', copyNow);
  on('sv-import', pickFile);
  on('sv-paste', () => { pasteOpen = !pasteOpen; copyText = null; render(); $('sv-paste-in')?.focus(); });
  on('sv-paste-go', () => readText($('sv-paste-in').value, 'pasted text'));
  on('sv-paste-x', () => { pasteOpen = false; render(); });
  on('sv-load', loadPending);
  on('sv-keep', () => { if (addBackup(`${pending.profile.name} (from ${pending.from.replace(/^the file /, '')})`.slice(0, 40), { profile: pending.profile, settings: pending.settings, keys: pending.keys })) { pending = null; toast('Kept as a backup.', 'good'); render(); } });
  on('sv-cancel', () => { pending = null; render(); });
  on('sv-backup', () => { if (addBackup($('sv-newname').value.trim() || 'Backup', snap())) { sfx.coin?.(); toast('🗂 Backup saved.', 'good'); render(); } });
  on('sv-wipe', e => twice(e.currentTarget, wipeAll));
  box.querySelectorAll('[data-reset]').forEach(b => b.onclick = () => twice(b, () => doReset(b.dataset.reset)));
  box.querySelectorAll('.sv-item').forEach(el => {
    const id = el.dataset.id, find = () => backups().find(b => b.id === id);
    el.querySelector('.sv-rename')?.addEventListener('change', e => {
      const list = backups(), b = list.find(x => x.id === id);
      if (b) { b.name = e.target.value.trim().slice(0, 40) || 'Backup'; putBackups(list); }
    });
    el.querySelectorAll('[data-b]').forEach(btn => btn.onclick = () => {
      const b = find();
      if (!b) return render();
      const k = btn.dataset.b;
      if (k === 'load') { const d = readSave(fileOf(b.data)); if (d) { pending = { ...d, at: b.at, ver: b.ver || '?', from: `the backup "${b.name}"` }; render(); box.scrollTop = 0; } }
      else if (k === 'export') download({ ...fileOf(b.data, b.name), exported: new Date(b.at).toISOString() }, b.name);
      else if (k === 'del') twice(btn, () => { putBackups(backups().filter(x => x.id !== id)); render(); });
    });
  });
}
