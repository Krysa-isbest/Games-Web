// Player settings, kept in this browser between visits.
export const GFX_PRESETS = {
  low: { scale: 0.75, shadows: 'off', soft: false, shadowDist: 30, viewDist: 120, aniso: 1, debris: 'low', dust: false, aa: false },
  medium: { scale: 1, shadows: 'low', soft: false, shadowDist: 34, viewDist: 150, aniso: 4, debris: 'medium', dust: true, aa: true },
  high: { scale: 1, shadows: 'high', soft: true, shadowDist: 42, viewDist: 175, aniso: 8, debris: 'high', dust: true, aa: true },
  ultra: { scale: 1.25, shadows: 'ultra', soft: true, shadowDist: 56, viewDist: 230, aniso: 16, debris: 'high', dust: true, aa: true },
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const num = (v, d) => (Number.isFinite(+v) ? +v : d);

export function loadSettings() {
  const s = { sens: 1, fov: 80, invert: false, view: 'fp', bots: 3, minutes: 5, mode: 'classic', teams: 'ffa', team: 0, musicVol: 0.7, sfxVol: 0.8, slowmo: true, gfx: { preset: 'high', ...GFX_PRESETS.high, brightness: 1, fps: false } };
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem('bombrush.settings') || 'null'); } catch (e) { /* storage blocked */ }
  if (raw && typeof raw === 'object') {
    for (const k of ['sens', 'fov', 'invert', 'view', 'bots', 'minutes', 'mode', 'teams', 'team', 'musicVol', 'sfxVol', 'slowmo']) if (k in raw) s[k] = raw[k];
    if (raw.gfx && typeof raw.gfx === 'object') for (const k in s.gfx) if (k in raw.gfx) s.gfx[k] = raw.gfx[k];
  }
  s.sens = clamp(num(s.sens, 1), 0.2, 3);
  s.fov = clamp(num(s.fov, 80), 60, 100);
  s.invert = !!s.invert;
  if (s.view !== 'tp') s.view = 'fp';
  s.bots = clamp(Math.round(num(s.bots, 3)), 0, 3);
  s.minutes = [3, 5, 8].includes(+s.minutes) ? +s.minutes : 5;
  if (s.mode !== 'advanced') s.mode = 'classic';
  if (s.teams !== '2v2') s.teams = 'ffa';
  s.team = s.team === 1 ? 1 : 0;   // 0 blue, 1 red
  s.musicVol = clamp(num(s.musicVol, 0.7), 0, 1);
  s.sfxVol = clamp(num(s.sfxVol, 0.8), 0, 1);
  s.slowmo = s.slowmo !== false;
  const g = s.gfx;
  if (!['low', 'medium', 'high', 'ultra', 'custom'].includes(g.preset)) g.preset = 'high';
  g.scale = clamp(num(g.scale, 1), 0.5, 1.5);
  if (!['off', 'low', 'high', 'ultra'].includes(g.shadows)) g.shadows = 'high';
  g.soft = !!g.soft;
  g.shadowDist = clamp(num(g.shadowDist, 42), 25, 60);
  g.viewDist = clamp(num(g.viewDist, 175), 100, 250);
  g.aniso = [1, 4, 8, 16].includes(+g.aniso) ? +g.aniso : 8;
  if (!['low', 'medium', 'high'].includes(g.debris)) g.debris = 'high';
  g.dust = !!g.dust; g.aa = !!g.aa; g.fps = !!g.fps;
  g.brightness = clamp(num(g.brightness, 1), 0.6, 1.4);
  return s;
}
export function saveSettings(s) {
  try { localStorage.setItem('bombrush.settings', JSON.stringify(s)); } catch (e) { /* storage blocked */ }
}
