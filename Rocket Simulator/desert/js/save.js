// Save slots in the browser (localStorage: synchronous, so saving is instant).
// An index lists every slot's summary; each slot's full state is stored under its own key.
// Every save carries a version, so an old save can be checked (or refused) after an update.
export const SAVE_VERSION = 1;
const INDEX = 'rocketsim.saves.v1';
const PREFIX = 'rocketsim.save.';

function readIndex() {
  try { const a = JSON.parse(localStorage.getItem(INDEX) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; }
}
function writeIndex(a) { localStorage.setItem(INDEX, JSON.stringify(a)); }

// Newest first
export function listSaves() { return readIndex().sort((a, b) => b.updated - a.updated); }

export function readSave(id) {
  try {
    const d = JSON.parse(localStorage.getItem(PREFIX + id) || 'null');
    if (!d) return { error: 'This save is missing its data.' };
    if (d.version > SAVE_VERSION) return { error: `Made by a newer version (save v${d.version}, game v${SAVE_VERSION}).` };
    return { data: migrate(d) };
  } catch { return { error: 'This save is damaged and cannot be read.' }; }
}
function migrate(d) { return d; } // v1 is the first version

function summary(id, name, data, created) {
  return {
    id, name, created, updated: Date.now(), version: SAVE_VERSION,
    played: data.played || 0,
    devices: (data.devices || []).length,
    craters: (data.craters || []).length,
    chains: (data.groups || []).filter(g => g.slots && g.slots.length).length,
    money: data.progress?.money ?? null,
    tier: data.progress?.tier ?? null,
    mode: data.progress?.mode ?? null,
  };
}

// Write a slot (new when id is null). Returns the summary, or { error }.
export function writeSave(id, name, data) {
  const idx = readIndex();
  let entry = id ? idx.find(e => e.id === id) : null;
  const sid = entry ? entry.id : 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  data.version = SAVE_VERSION;
  data.name = name || entry?.name || 'Range';
  try {
    localStorage.setItem(PREFIX + sid, JSON.stringify(data));
  } catch {
    return { error: 'The browser storage is full. Delete or export an old save.' };
  }
  const s = summary(sid, data.name, data, entry ? entry.created : Date.now());
  const next = idx.filter(e => e.id !== sid);
  next.push(s);
  writeIndex(next);
  return s;
}

export function renameSave(id, name) {
  const idx = readIndex();
  const e = idx.find(x => x.id === id);
  if (!e) return;
  e.name = name.trim().slice(0, 40) || e.name;
  writeIndex(idx);
  const r = readSave(id);
  if (r.data) { r.data.name = e.name; localStorage.setItem(PREFIX + id, JSON.stringify(r.data)); }
}

// Instant and permanent (the user decided: no trash)
export function deleteSave(id) {
  localStorage.removeItem(PREFIX + id);
  writeIndex(readIndex().filter(e => e.id !== id));
}

export function nextName() {
  const names = new Set(readIndex().map(e => e.name));
  let n = 1;
  while (names.has('Range ' + n)) n++;
  return 'Range ' + n;
}

export function exportSave(id) {
  const r = readSave(id);
  if (!r.data) return r.error;
  const blob = new Blob([JSON.stringify({ rocketSimulatorSave: true, ...r.data }, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = (r.data.name || 'save').replace(/[^\w\- ]+/g, '_') + '.rocketsave.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  return null;
}

export async function importSave(file) {
  let d;
  try { d = JSON.parse(await file.text()); } catch { return { error: 'That file is not a save.' }; }
  if (!d || !d.rocketSimulatorSave) return { error: 'That file is not a Rocket Simulator save.' };
  if (d.version > SAVE_VERSION) return { error: `Made by a newer version (save v${d.version}).` };
  delete d.rocketSimulatorSave;
  const names = new Set(readIndex().map(e => e.name));
  let name = d.name || 'Imported';
  if (names.has(name)) name += ' (imported)';
  return writeSave(null, name, d);
}

export function fmtPlayed(sec) {
  const m = Math.floor(sec / 60);
  if (m < 1) return '< 1 min';
  if (m < 60) return m + ' min';
  return Math.floor(m / 60) + ' h ' + (m % 60) + ' min';
}
export function fmtWhen(t) {
  const d = new Date(t), now = new Date();
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return 'Today ' + time;
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return 'Yesterday ' + time;
  return d.toLocaleDateString([], { day: 'numeric', month: 'short', year: d.getFullYear() !== now.getFullYear() ? 'numeric' : undefined }) + ' ' + time;
}
