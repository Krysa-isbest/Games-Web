// Settings: schema, presets, storage. The settings window is built from the schema (ui.js),
// and main.js applies each value to the renderer, post effects, camera, audio and UI.
const KEY = 'rocketsim.settings.v2';

export const PRESETS = {
  low:    { renderScale: 0.75, aa: 0, shadows: 'off',    shadowSoft: false, shadowDist: 80,  bloom: true,  bloomStrength: 0.4,  bloomRadius: 0.4,  distortion: true,  particles: 0.5, groundDetail: false, fx: 'low' },
  medium: { renderScale: 1,    aa: 4, shadows: 'medium', shadowSoft: true,  shadowDist: 120, bloom: true,  bloomStrength: 0.55, bloomRadius: 0.55, distortion: true,  particles: 1,   groundDetail: true,  fx: 'medium' },
  high:   { renderScale: 1,    aa: 4, shadows: 'high',   shadowSoft: true,  shadowDist: 180, bloom: true,  bloomStrength: 0.6,  bloomRadius: 0.6,  distortion: true,  particles: 1.4, groundDetail: true,  fx: 'high' },
  ultra:  { renderScale: 1.5,  aa: 8, shadows: 'high',   shadowSoft: true,  shadowDist: 300, bloom: true,  bloomStrength: 0.65, bloomRadius: 0.65, distortion: true,  particles: 2,   groundDetail: true,  fx: 'high' },
};

export const DEFAULTS = {
  preset: 'medium',
  ...PRESETS.medium,
  maxFps: 0,
  fov: 60,
  haze: 1,
  toneMapping: 'aces',
  autoExposure: true,
  bright: 1,
  vignette: true,
  showFps: true,
  showStats: false,
  volume: 0.8,
  ambience: 1,
  sensitivity: 1,
  invertY: false,
  flash: 1,
  shake: 1,
  uiScale: 1,
  instantDelivery: true,
};

// type: select | range | toggle. preset: true = part of the graphics preset (editing it switches to Custom)
export const SCHEMA = [
  { tab: 'Graphics', key: 'preset', label: 'Preset', type: 'select', options: [['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra'], ['custom', 'Custom']], note: 'Sets everything marked ◆ below' },
  { tab: 'Graphics', key: 'renderScale', label: 'Render scale ◆', type: 'range', min: 0.5, max: 2, step: 0.05, fmt: v => Math.round(v * 100) + ' %', preset: true },
  { tab: 'Graphics', key: 'aa', label: 'Anti-aliasing ◆', type: 'select', options: [[0, 'Off'], [2, 'MSAA 2×'], [4, 'MSAA 4×'], [8, 'MSAA 8×']], preset: true, num: true },
  { tab: 'Graphics', key: 'shadows', label: 'Shadows ◆', type: 'select', options: [['off', 'Off'], ['low', 'Low (1024)'], ['medium', 'Medium (2048)'], ['high', 'High (4096)']], preset: true },
  { tab: 'Graphics', key: 'shadowSoft', label: 'Soft shadows ◆', type: 'toggle', preset: true },
  { tab: 'Graphics', key: 'shadowDist', label: 'Shadow distance ◆', type: 'range', min: 40, max: 400, step: 10, fmt: v => v + ' m', preset: true },
  { tab: 'Graphics', key: 'fx', label: 'Explosion detail ◆', type: 'select', options: [['low', 'Low · fastest'], ['medium', 'Medium'], ['high', 'High · every effect']], preset: true, note: 'Flash, dust wall, condensation cloud, dirt jets, burning debris, fire-lit smoke. Low keeps the classic look, only faster' },
  { tab: 'Graphics', key: 'particles', label: 'Particle density ◆', type: 'range', min: 0.25, max: 2, step: 0.05, fmt: v => Math.round(v * 100) + ' %', preset: true, note: 'Smoke, dust, debris and sparks per blast' },
  { tab: 'Graphics', key: 'bloom', label: 'Bloom ◆', type: 'toggle', preset: true },
  { tab: 'Graphics', key: 'bloomStrength', label: 'Bloom strength ◆', type: 'range', min: 0, max: 1.5, step: 0.05, fmt: v => v.toFixed(2), preset: true },
  { tab: 'Graphics', key: 'bloomRadius', label: 'Bloom radius ◆', type: 'range', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2), preset: true },
  { tab: 'Graphics', key: 'distortion', label: 'Shock distortion ◆', type: 'toggle', preset: true },
  { tab: 'Graphics', key: 'groundDetail', label: 'Sand ripples ◆', type: 'toggle', preset: true },
  { tab: 'Graphics', key: 'maxFps', label: 'Frame rate limit', type: 'select', options: [[0, 'Unlimited'], [30, '30'], [60, '60'], [90, '90'], [120, '120'], [144, '144']], num: true },
  { tab: 'Display', key: 'fov', label: 'Field of view', type: 'range', min: 45, max: 100, step: 1, fmt: v => v + '°' },
  { tab: 'Display', key: 'haze', label: 'Atmospheric haze', type: 'range', min: 0, max: 3, step: 0.05, fmt: v => Math.round(v * 100) + ' %' },
  { tab: 'Display', key: 'toneMapping', label: 'Tone mapping', type: 'select', options: [['aces', 'ACES Filmic'], ['agx', 'AgX'], ['reinhard', 'Reinhard'], ['cineon', 'Cineon']] },
  { tab: 'Display', key: 'autoExposure', label: 'Eye adaptation', type: 'toggle', note: 'The view darkens after a bright flash, like real eyes' },
  { tab: 'Display', key: 'bright', label: 'Brightness', type: 'range', min: 0.4, max: 1.8, step: 0.01, fmt: v => Math.round(v * 100) + ' %' },
  { tab: 'Display', key: 'vignette', label: 'Vignette', type: 'toggle' },
  { tab: 'Display', key: 'showFps', label: 'Show FPS', type: 'toggle' },
  { tab: 'Display', key: 'showStats', label: 'Show render stats', type: 'toggle', note: 'Draw calls, triangles and live particles' },
  { tab: 'Display', key: 'uiScale', label: 'Interface size', type: 'range', min: 0.75, max: 1.4, step: 0.05, fmt: v => Math.round(v * 100) + ' %' },
  { tab: 'Audio', key: 'volume', label: 'Master volume', type: 'range', min: 0, max: 1, step: 0.01, fmt: v => Math.round(v * 100) + ' %' },
  { tab: 'Audio', key: 'ambience', label: 'Desert wind', type: 'range', min: 0, max: 2, step: 0.05, fmt: v => Math.round(v * 100) + ' %' },
  { tab: 'Controls', key: 'sensitivity', label: 'Mouse sensitivity', type: 'range', min: 0.2, max: 3, step: 0.05, fmt: v => v.toFixed(2) + '×' },
  { tab: 'Controls', key: 'invertY', label: 'Invert mouse Y', type: 'toggle' },
  { tab: 'Controls', key: 'instantDelivery', label: 'Instant air delivery', type: 'toggle', note: 'Ordered devices are on the ground at once. Off: watch the helicopter or the cargo plane fly them out (online the host\'s setting counts)' },
  { tab: 'Comfort', key: 'flash', label: 'Flash intensity', type: 'range', min: 0, max: 1, step: 0.05, fmt: v => Math.round(v * 100) + ' %', note: 'The white-out when a fireball is brighter than the sun' },
  { tab: 'Comfort', key: 'shake', label: 'Camera shake', type: 'range', min: 0, max: 1.5, step: 0.05, fmt: v => Math.round(v * 100) + ' %' },
];

export function loadSettings() {
  const s = { ...DEFAULTS };
  try {
    Object.assign(s, JSON.parse(localStorage.getItem(KEY) || '{}'));
    // carry over the Part 1 settings
    const old = JSON.parse(localStorage.getItem('rocketsim.settings.v1') || 'null');
    if (old && !localStorage.getItem(KEY)) {
      if (PRESETS[old.quality]) Object.assign(s, PRESETS[old.quality], { preset: old.quality });
      s.volume = old.volume ?? s.volume; s.bright = old.bright ?? s.bright;
      if (old.reduceFlash) s.flash = 0.25;
      if (old.reduceShake) s.shake = 0.25;
    }
  } catch { /* private mode or broken JSON: defaults */ }
  return s;
}
export function saveSettings(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* full or private */ } }

// Change one value; presets fan out, preset-bound values switch the preset to Custom.
export function setSetting(s, key, value) {
  if (key === 'preset') {
    s.preset = value;
    if (PRESETS[value]) Object.assign(s, PRESETS[value]);
  } else {
    s[key] = value;
    const f = SCHEMA.find(x => x.key === key);
    if (f && f.preset) s.preset = 'custom';
  }
  saveSettings(s);
}
