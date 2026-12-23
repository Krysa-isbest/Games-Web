// The workbench screen (design 29): a pegboard with one pinned slip per recipe. Each says what it makes, what it takes
// (have / need, counted from the shared bins) and how long it takes. One click starts the bench. Also the row of material
// bins that the storage and the deconstructor show.
import { t, itemName } from '../core/i18n.js';
import { SET } from '../core/settings.js';
import { ITEM } from '../data/items.js';
import { CARRY } from '../config.js';
import { MATERIALS, MATS, RECIPES, UP_MAX, BIN, hasAll } from '../game/craft.js';
import { setPic } from './backpack.js';
import { keyName } from './hud.js';

const $ = id => document.getElementById(id);
const el = (tag, cls, parent) => { const e = document.createElement(tag); e.className = cls; parent.append(e); return e; };
const COLS = 5;

export const recipeName = r => (r.item ? itemName(ITEM[r.item]) : t('bench.' + r.id));
// "3× steel, 1× plastic"; list = [[material, number], ...]
export const matText = list => list.map(([m, n]) => n + '× ' + t('mat.' + m).toLowerCase()).join(', ');
// a colour patch with a number, one per material
export function matChips(parent, list) {
  parent.textContent = '';
  for (const [m, text, bad] of list) {
    const c = el('span', 'mat' + (bad ? ' bad' : ''), parent);
    c.style.setProperty('--m', MATERIALS[m]); c.title = t('mat.' + m); c.textContent = text;
  }
}
// all the bins side by side: colour, name, number
export function binRow(parent, bins) {
  if (!parent.children.length) for (const m of MATS) { const b = el('div', 'bin', parent); b.style.setProperty('--m', MATERIALS[m]); el('b', '', b); el('span', '', b); }
  MATS.forEach((m, k) => {
    const b = parent.children[k], n = bins[m] || 0;
    b.classList.toggle('none', !n); b.classList.toggle('full', n >= BIN);
    b.children[0].textContent = String(n); b.children[1].textContent = t('mat.' + m);
  });
}

export class Bench {
  // a: { craft(k), close() }; pics: { get(i, st) } -> picture address
  constructor(a, pics) {
    this.a = a; this.pics = pics; this.open = false; this.S = null; this.me = null; this.sayT = 0;
    this.slips = RECIPES.map((r, k) => {
      const b = el('button', 'slip', $('benchGrid')), s = { el: b, r };
      b.type = 'button'; b.dataset.recipe = String(k);
      el('i', 's-pin', b);
      const top = el('div', 's-top', b);
      s.pic = el('img', 's-pic', top); s.pic.draggable = false; s.pic.alt = ''; s.pic.hidden = true;
      s.badge = el('span', 's-badge', top);
      s.name = el('span', 's-name', b); s.note = el('span', 's-note', b);
      s.need = el('div', 's-need', b);
      s.foot = el('span', 's-foot', b); s.bar = el('i', 's-bar', b);
      b.onclick = () => this.make(k);
      return s;
    });
    $('benchClose').onclick = () => this.a.close();
    $('bench').addEventListener('contextmenu', e => e.preventDefault());
  }
  show(S, me) { this.open = true; this.sayT = 0; $('bench').hidden = false; this.update(S, me); }
  hide() { this.open = false; clearTimeout(this.sayTimer); $('bench').hidden = true; }
  // why this recipe cannot start now ('' = it can)
  why(r) {
    if (r.up && this.me && this.me.up[r.up] >= UP_MAX) return 'deny.upMax';
    if (!hasAll(this.S.bins, r.need)) return 'deny.noMats';
    if (this.S.jobs.bench) return 'deny.busy';
    if (r.item && this.S.room() < 1) return 'deny.storeFull';
    if (r.mat && this.S.bins[r.mat] >= BIN) return 'deny.binsFull';
    return '';
  }
  update(S, me) {
    this.S = S; this.me = me;
    const job = S.jobs.bench;
    $('benchClose').textContent = `${t('inv.close')} (${keyName(SET.keys.inventory)})`;
    for (const s of this.slips) {
      const r = s.r, why = this.why(r), on = !!job && RECIPES[job.r] === r;
      s.el.classList.toggle('no', !!why && why !== 'deny.busy' && !on);
      s.el.classList.toggle('on', on);
      s.name.textContent = recipeName(r);
      setPic(s.pic, r.item ? this.pics.get(ITEM[r.item].idx, 0) : '');
      s.badge.hidden = !!r.item;
      s.badge.textContent = r.mat ? r.n + '×' : r.up === 'slots' ? '+' + CARRY.upSlots : r.up === 'kg' ? '+' + CARRY.upKg + ' kg' : '';
      s.note.textContent = r.up ? t('bench.forYou', { n: me ? me.up[r.up] : 0, max: UP_MAX }) : t(r.item ? 'bench.toStore' : 'bench.toBins');
      matChips(s.need, Object.entries(r.need).map(([m, n]) => [m, `${t('mat.' + m)} ${S.bins[m]}/${n}`, S.bins[m] < n]));
      s.foot.textContent = on ? t('bench.working') : why && why !== 'deny.busy' ? t(why) : r.time + ' s';
    }
    binRow($('benchMats'), S.bins);
    this.tick();
    if (!this.sayT) this.hint();
  }
  // every frame while the screen is open: the bar on the slip that is being made
  tick() {
    const job = this.S?.jobs.bench;
    for (const s of this.slips) s.bar.style.width = job && RECIPES[job.r] === s.r ? Math.round(job.t / job.d * 100) + '%' : '0';
    $('benchState').textContent = job ? Math.round(job.t / job.d * 100) + ' %' : t('bench.free');
  }
  hint() { $('benchHint').classList.remove('bad'); $('benchHint').textContent = t(Object.values(this.S.bins).some(Boolean) ? 'bench.help' : 'bench.empty'); }
  say(text) {
    clearTimeout(this.sayTimer); this.sayT = 1;
    $('benchHint').textContent = text; $('benchHint').classList.add('bad');
    this.sayTimer = setTimeout(() => { this.sayT = 0; if (this.open) this.hint(); }, 3000);
  }
  make(k) {
    const why = this.why(RECIPES[k]);
    if (why) this.say(t(why)); else this.a.craft(k);
  }
  // the arrows move, 1 to 5 or E make; true = used
  key(code) {
    const f = document.activeElement?.dataset?.recipe, at = f === undefined ? -1 : +f, last = RECIPES.length - 1, no = /^(?:Digit|Numpad)([1-9])$/.exec(code);
    if (no) { if (+no[1] - 1 <= last) this.make(+no[1] - 1); return true; }
    if (code === SET.keys.use) { if (at >= 0) this.make(at); else this.a.close(); return true; }
    if (!code.startsWith('Arrow')) return false;
    const step = code === 'ArrowLeft' ? -1 : code === 'ArrowRight' ? 1 : code === 'ArrowUp' ? -COLS : COLS, to = at < 0 ? 0 : at + step;
    if (to >= 0 && to <= last) this.slips[to].el.focus();
    return true;
  }
}
