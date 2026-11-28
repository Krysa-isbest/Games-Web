// Small controls bound to a setting in S. Each one saves on change and then calls onChange(key).
// The settings menu (a later part) is built from these too.
import { S, saveSettings } from '../core/save.js';
import { uiSfx } from '../core/sound.js';
import { esc } from '../core/util.js';

function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; }
function commit(key, value, onChange) { S[key] = value; saveSettings(); onChange?.(key); }

// one of several choices. options: [[value, label], ...]
export function seg(key, options, onChange) {
  const box = el('div', 'seg');
  for (const [v, label] of options) {
    const b = el('button', S[key] === v ? 'on' : '', esc(label));
    b.type = 'button';
    b.onclick = () => {
      commit(key, v, onChange);
      for (const o of box.children) o.classList.toggle('on', o === b);
      uiSfx.click();
    };
    box.append(b);
  }
  return box;
}
// on / off
export function toggle(key, onChange) {
  const b = el('button', 'sw' + (S[key] ? ' on' : ''), '<i></i>');
  b.type = 'button';
  b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', String(!!S[key]));
  b.onclick = () => {
    commit(key, !S[key], onChange);
    b.classList.toggle('on', S[key]); b.setAttribute('aria-checked', String(S[key]));
    uiSfx.click();
  };
  return b;
}
// a number. fmt turns the value into the text shown next to the slider.
export function slider(key, { min, max, step, fmt = v => String(v) }, onChange) {
  const box = el('div', 'slider'), inp = el('input'), out = el('span', 'val', esc(fmt(S[key])));
  inp.type = 'range'; inp.min = min; inp.max = max; inp.step = step; inp.value = S[key];
  // --p = how full the bar is, for browsers that cannot colour the filled part by themselves
  const fill = () => inp.style.setProperty('--p', ((S[key] - min) / (max - min) * 100).toFixed(1) + '%');
  inp.oninput = () => { commit(key, +inp.value, onChange); out.textContent = fmt(S[key]); fill(); };
  fill();
  box.append(inp, out);
  return box;
}
// a line of text (or a number with num: true), saved as you type
export function text(key, { placeholder = '', num = false, width = 220 } = {}, onChange) {
  const inp = el('input', 'txt');
  inp.type = num ? 'number' : 'text';
  inp.value = S[key] ?? '';
  inp.placeholder = placeholder;
  inp.spellcheck = false; inp.autocomplete = 'off';
  inp.style.width = width + 'px';
  inp.oninput = () => commit(key, num ? +inp.value || 0 : inp.value, onChange);
  return inp;
}
// label on the left, control on the right, optional hint under the label
export function row(label, control, hint = '') {
  const r = el('div', 'row');
  r.append(el('div', 'row-l', `<b>${esc(label)}</b>${hint ? `<small>${esc(hint)}</small>` : ''}`), control);
  return r;
}
export const heading = text => el('h3', 'sect', esc(text));
export { el };
