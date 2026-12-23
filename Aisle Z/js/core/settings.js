// Player settings (design 19.6), stored per device in localStorage, never synced. Slice 1 applies: language,
// mouse sensitivity, invert Y, field of view, text size, high contrast, reduce motion, render scale, shadows,
// frame cap, show FPS, toggle sprint/crouch. The other fields are stored for later slices.
const KEY = 'zombieStore.settings.v1';

export const DEFAULTS = {
  lang: null, name: '',
  sens: 1.0, invertY: false, fov: 75,
  textScale: 100, highContrast: false, reduceMotion: false, photosens: false,
  toggleSprint: false, toggleCrouch: false,
  preset: 'medium', renderScale: 100, shadows: 'medium', frameCap: 0, showFps: false, aa: 'fxaa',
  volMaster: 80, volSfx: 80, volUi: 70, volAmb: 60, volMusic: 50,
  keys: { forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', jump: 'Space', sprint: 'ShiftLeft', crouch: 'KeyC',      // not Ctrl: Ctrl+W (crouch + forward) closes the browser tab

    use: 'KeyE', putBack: 'KeyF', drop: 'KeyQ', swap: 'KeyX', inventory: 'Tab',
    unpack: 'KeyB', block: 'KeyR', look: 'KeyV', point: 'KeyG', wave: 'KeyH', thumb: 'KeyT' },
};
export const PRESETS = {
  low: { renderScale: 75, shadows: 'off', aa: 'off' },
  medium: { renderScale: 100, shadows: 'medium', aa: 'fxaa' },
  high: { renderScale: 100, shadows: 'high', aa: 'msaa4' },
};
export const SET = structuredClone(DEFAULTS);

export function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || '{}');
    Object.assign(SET, structuredClone(DEFAULTS), s);
    SET.keys = Object.assign({}, DEFAULTS.keys, s.keys || {});
  } catch { /* first start or broken storage */ }
  return SET;
}
export function saveSettings() { try { localStorage.setItem(KEY, JSON.stringify(SET)); } catch { /* private mode */ } }
export function applyPreset(name) { if (PRESETS[name]) Object.assign(SET, PRESETS[name]); SET.preset = name; }
