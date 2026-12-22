// UI language (design 19.6.1). Strings live in js/lang/cs.js and en.js. A key missing in the chosen language falls
// back to English and logs a warning once. Item names come from the item data (name cs / en).
import { CS } from '../lang/cs.js';
import { EN } from '../lang/en.js';

const TABLES = { cs: CS, en: EN };
let LANG = 'cs';
const warned = new Set();
export const getLang = () => LANG;
export function setLang(l) { LANG = TABLES[l] ? l : 'en'; document.documentElement.lang = LANG; }
export function defaultLang() { return (navigator.language || '').toLowerCase().startsWith('cs') ? 'cs' : 'en'; }

export function t(key, vars) {
  let s = TABLES[LANG][key];
  if (s === undefined) {
    s = EN[key];
    if (!warned.has(LANG + key)) { warned.add(LANG + key); console.warn('[i18n] missing ' + LANG + ' key ' + key); }
    if (s === undefined) s = key;
  }
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
  return s;
}
export const itemName = (it, lang = LANG) => (lang === 'cs' ? it.cs : it.en);
// Czech "1 240 Kč", English "1,240 Kč" (19.6.1); bare = without the currency
export function money(v, lang = LANG, bare = false) {
  const n = Math.round(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, lang === 'cs' ? '\u00a0' : ',');
  return bare ? n : n + '\u00a0Kč';
}
export function kg(v, lang = LANG) { if (v > 0 && v < 0.1) return Math.round(v * 1000) + ' g'; const s = v.toFixed(1); return (lang === 'cs' ? s.replace('.', ',') : s) + ' kg'; }

// fill every [data-t] element of the page
export function applyDom(root = document) {
  for (const el of root.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
  for (const el of root.querySelectorAll('[data-tp]')) el.placeholder = t(el.dataset.tp);
  for (const el of root.querySelectorAll('[data-tt]')) el.title = t(el.dataset.tt);
}
