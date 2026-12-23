// Main menu (the storefront), lobby (a till receipt) and the settings board (design 19.1, 19.6).
import { t } from '../core/i18n.js';
import { SET, saveSettings, applyPreset } from '../core/settings.js';
import { VERSION, DATA_VERSION, SHIRTS, slotOf } from '../config.js';
import { keyName } from './hud.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const css = c => '#' + c.toString(16).padStart(6, '0');

export class Menu {
  // cb: { host(name), join(name, code), solo(name), settings(), start(), ready(v), leave(), size(v) }
  constructor(cb) {
    this.cb = cb;
    this.busy = false;
    $('verTxt').textContent = 'v' + VERSION;
    $('lobbyVer').textContent = 'v' + VERSION + ' · ' + DATA_VERSION;
    const name = () => { const n = $('nameIn').value.trim().slice(0, 16) || t('menu.namePh'); SET.name = $('nameIn').value.trim().slice(0, 16); saveSettings(); return n; };
    $('nameIn').value = SET.name || '';
    $('btnHost').onclick = () => !this.busy && cb.host(name());
    $('btnJoin').onclick = () => !this.busy && cb.join(name(), $('codeIn').value);
    $('codeIn').onkeydown = e => { if (e.key === 'Enter') $('btnJoin').click(); };
    $('btnSolo').onclick = () => !this.busy && cb.solo(name());
    $('btnSettings').onclick = () => cb.settings();
    $('btnStart').onclick = () => cb.start();
    $('btnReady').onclick = () => cb.ready();
    $('btnLeave').onclick = () => cb.leave();
    $('btnCopy').onclick = () => {
      const code = $('lobbyCode').textContent;
      (navigator.clipboard?.writeText(code) || Promise.reject()).then(() => { $('btnCopy').textContent = t('lobby.copied'); setTimeout(() => { $('btnCopy').textContent = t('lobby.copy'); }, 1500); }, () => {});
    };
    for (const b of $('sizeSeg').children) b.onclick = () => cb.size(b.dataset.v);
  }
  setBusy(v) {
    this.busy = v;
    for (const id of ['btnHost', 'btnJoin', 'btnSolo']) $(id).disabled = v;
    if (v) this.msg('menu.connecting');
  }
  msg(key, vars) {
    const el = $('menuMsg');
    if (!key) { el.hidden = true; return; }
    el.hidden = false;
    el.textContent = key.includes('.') && !key.includes(' ') ? t(key, vars) : key;
  }
  show(which) {            // 'menu' | 'lobby' | null
    $('menu').hidden = which !== 'menu';
    $('lobby').hidden = which !== 'lobby';
  }
  lobby(session, code) {
    const host = session.isHost;
    $('lobbyCode').textContent = session.net.role === 'solo' ? '—' : code || '—';
    $('btnCopy').hidden = session.net.role === 'solo';
    const ol = $('lobbyPlayers'); ol.textContent = '';
    const waiting = [];
    for (const p of session.players.values()) {
      const li = document.createElement('li');
      const ok = p.pid === 'p0' || p.ready;
      if (!ok) waiting.push(p.name);
      li.innerHTML = `<i class="ap" style="background:${css(SHIRTS[slotOf(p.pid)])}"></i><span class="ln">${esc(p.name)}${p.pid === 'p0' ? ' (' + esc(t('lobby.host')) + ')' : ''}${p.pid === session.me ? ' ◂' : ''}</span>` +
        `<span class="st ${ok ? 'ok' : 'no'}">${esc(ok ? t('lobby.ready') : t('lobby.notReady'))}</span>`;
      ol.append(li);
    }
    for (const b of $('sizeSeg').children) { b.classList.toggle('on', b.dataset.v === session.sizePick); b.disabled = !host; }
    const running = session.state === 'SHOP' || session.state === 'TRANSITION';
    $('lobbyWait').textContent = running ? t('lobby.running') : waiting.length ? t('lobby.waiting', { names: waiting.join(', ') }) : '';
    $('btnStart').hidden = !host;
    $('btnStart').disabled = !session.allReady();
    $('btnReady').hidden = host;
    const me = session.players.get(session.me);
    $('readyTxt').textContent = me?.ready ? t('lobby.notReady') : t('lobby.ready');
  }
}

// ---------- settings board ----------
const NUM = (key, min, max, step, fmt = v => v) => ({ key, type: 'range', min, max, step, fmt });
const TOG = key => ({ key, type: 'toggle' });
const SEL = (key, opts) => ({ key, type: 'select', opts });
const TABS = {
  general: [SEL('lang', [['cs', 'Čeština'], ['en', 'English']])],
  controls: [NUM('sens', 0.2, 3, 0.05, v => v.toFixed(2)), TOG('invertY'), NUM('fov', 60, 100, 1, v => v + '°'), { type: 'keys' }],
  access: [NUM('textScale', 80, 150, 10, v => v + ' %'), TOG('highContrast'), TOG('reduceMotion'), TOG('photosens'), TOG('toggleSprint'), TOG('toggleCrouch')],
  graphics: [SEL('preset', [['low', 'set.low'], ['medium', 'set.medium'], ['high', 'set.high'], ['custom', 'set.custom']]), NUM('renderScale', 50, 100, 5, v => v + ' %'),
    SEL('shadows', [['off', 'set.off'], ['low', 'set.low'], ['medium', 'set.medium'], ['high', 'set.high']]),
    SEL('frameCap', [[0, 'set.unlimited'], [30, '30'], [60, '60'], [90, '90'], [120, '120'], [144, '144']]), TOG('showFps'),
    SEL('aa', [['off', 'set.off'], ['fxaa', 'set.medium'], ['msaa4', 'set.high']]), { type: 'note', key: 'set.aaNote' }],
  audio: [NUM('volMaster', 0, 100, 5, v => v + ' %'), NUM('volSfx', 0, 100, 5, v => v + ' %'), NUM('volUi', 0, 100, 5, v => v + ' %'),
    NUM('volAmb', 0, 100, 5, v => v + ' %'), NUM('volMusic', 0, 100, 5, v => v + ' %'), { type: 'note', key: 'set.audioNote' }],
};
const LABEL = { lang: 'set.lang', sens: 'set.sens', invertY: 'set.invertY', fov: 'set.fov', textScale: 'set.textScale', highContrast: 'set.contrast',
  reduceMotion: 'set.motion', photosens: 'set.photo', toggleSprint: 'set.toggleSprint', toggleCrouch: 'set.toggleCrouch', preset: 'set.preset',
  renderScale: 'set.scale', shadows: 'set.shadows', frameCap: 'set.frameCap', showFps: 'set.showFps', aa: 'set.aa',
  volMaster: 'set.vol.master', volSfx: 'set.vol.sfx', volUi: 'set.vol.ui', volAmb: 'set.vol.amb', volMusic: 'set.vol.music' };
const GRAPHICS = new Set(['renderScale', 'shadows', 'aa']);
const KEYS = ['forward', 'back', 'left', 'right', 'jump', 'sprint', 'crouch', 'use', 'putBack', 'drop', 'swap', 'inventory', 'block', 'look', 'point', 'wave', 'thumb'];

export class SettingsBoard {
  // onChange(key) after a value changed; onClose(); onQuit()
  constructor(onChange, onClose, onQuit) {
    this.onChange = onChange; this.onClose = onClose; this.onQuit = onQuit;
    this.tab = 'general'; this.capture = null; this.open = false;
    $('setClose').onclick = () => onClose();
    $('btnResume').onclick = () => onClose();
    $('btnQuit').onclick = () => onQuit();
    // rebinding: the next key pressed (Esc cancels); captured before the game sees it
    window.addEventListener('keydown', e => {
      if (!this.capture) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.code !== 'Escape') {
        for (const k of KEYS) if (SET.keys[k] === e.code && k !== this.capture) SET.keys[k] = SET.keys[this.capture];     // swap a clash
        SET.keys[this.capture] = e.code;
        saveSettings(); this.onChange('keys');
      }
      this.capture = null;
      this.render();
    }, true);
  }
  show(inGame) {
    this.open = true; this.inGame = inGame;
    $('settings').hidden = false;
    $('setFoot').hidden = !inGame;
    this.render();
  }
  hide() { this.open = false; this.capture = null; $('settings').hidden = true; }
  render() {
    const tabs = $('setTabs'); tabs.textContent = '';
    for (const k of Object.keys(TABS)) {
      const b = document.createElement('button');
      b.textContent = t('set.tab.' + k);
      b.classList.toggle('on', k === this.tab);
      b.onclick = () => { this.tab = k; this.capture = null; this.render(); };
      tabs.append(b);
    }
    const body = $('setBody'); body.textContent = '';
    for (const spec of TABS[this.tab]) body.append(this.row(spec));
  }
  set(key, v) {
    if (key === 'preset') applyPreset(v);
    else { SET[key] = v; if (GRAPHICS.has(key)) SET.preset = 'custom'; }
    saveSettings();
    this.onChange(key);
    this.render();
  }
  row(spec) {
    if (spec.type === 'note') { const p = document.createElement('p'); p.className = 'note'; p.textContent = t(spec.key); return p; }
    if (spec.type === 'keys') {
      const box = document.createElement('div');
      const h = document.createElement('p'); h.className = 'note'; h.textContent = t('set.keys'); box.append(h);
      for (const k of KEYS) {
        const r = document.createElement('div'); r.className = 'row';
        const lab = document.createElement('span'); lab.textContent = t('key.' + k);
        const b = document.createElement('button'); b.className = 'keybtn' + (this.capture === k ? ' wait' : '');
        b.textContent = this.capture === k ? t('set.pressKey') : keyName(SET.keys[k]);
        b.onclick = () => { this.capture = k; this.render(); };
        r.append(lab, b); box.append(r);
      }
      return box;
    }
    const r = document.createElement('div'); r.className = 'row';
    const lab = document.createElement('span'); lab.textContent = t(LABEL[spec.key]);
    const ctl = document.createElement('div'); ctl.className = 'ctl';
    if (spec.type === 'range') {
      const inp = document.createElement('input'); inp.type = 'range'; inp.min = spec.min; inp.max = spec.max; inp.step = spec.step; inp.value = SET[spec.key];
      const val = document.createElement('span'); val.className = 'val'; val.textContent = spec.fmt(+SET[spec.key]);
      inp.oninput = () => { val.textContent = spec.fmt(+inp.value); SET[spec.key] = +inp.value; this.onChange(spec.key, true); };
      inp.onchange = () => this.set(spec.key, +inp.value);
      ctl.append(inp, val);
    } else if (spec.type === 'toggle') {
      const b = document.createElement('button'); b.className = 'tog' + (SET[spec.key] ? ' on' : '');
      b.setAttribute('aria-pressed', SET[spec.key] ? 'true' : 'false');
      b.onclick = () => this.set(spec.key, !SET[spec.key]);
      ctl.append(b);
    } else if (spec.type === 'select') {
      const s = document.createElement('select');
      for (const [v, l] of spec.opts) { const o = document.createElement('option'); o.value = v; o.textContent = l.includes('.') ? t(l) : l; s.append(o); }
      s.value = String(SET[spec.key] ?? '');
      s.onchange = () => this.set(spec.key, typeof spec.opts[0][0] === 'number' ? +s.value : s.value);
      ctl.append(s);
    }
    r.append(lab, ctl);
    return r;
  }
}
