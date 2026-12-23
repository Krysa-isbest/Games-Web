// The numbers of a weapon as text (design 30.3), for prompts, the backpack, the storage list and the tags on the wall board.
import { t, getLang } from '../core/i18n.js';
import { statsOf } from '../game/weapons.js';

const num = (v, d = 1) => { const s = v.toFixed(d); return getLang() === 'cs' ? s.replace('.', ',') : s; };
// one line: "Damage 7 · Throw 7", and for things made for hitting "· 60 hits"
export function statText(x) {
  const s = statsOf(x);
  if (s.packed) return t('stat.packed') + ' · ' + t('stat.throw', { n: s.thrown });
  return [t('stat.hit', { n: s.hit }), t('stat.throw', { n: s.thrown }), s.lasts ? t('stat.lasts', { n: s.lasts }) : ''].filter(Boolean).join(' · ');
}
// everything, one number per line
export function statLines(x) {
  const s = statsOf(x);
  if (s.packed) return [t('stat.packed'), t('stat.throw', { n: s.thrown })];
  return [t('stat.hit', { n: s.hit }), t('stat.throw', { n: s.thrown }), t('stat.time', { n: num(s.time, 2) }), t('stat.reach', { n: num(s.reach) }), s.lasts ? t('stat.lasts', { n: s.lasts }) : ''].filter(Boolean);
}
