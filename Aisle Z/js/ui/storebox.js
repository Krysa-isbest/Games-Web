// The storage cabinet's list (design 9.0) and selling at the till (10.2): the same 24 places as on the shelves of the
// two cabinets, eight in a row. Click a thing to take it out, or, at the till, click twice to sell it (there are no
// refunds, so the first click only asks). At the deconstructor the same list says what each thing falls into, and the second
// click puts it in (9.1). Below it are the bins with materials.
import { t, kg, money } from '../core/i18n.js';
import { SET } from '../core/settings.js';
import { ITEMS } from '../data/items.js';
import { SECTIONS } from '../data/sections.js';
import { massOf } from '../data/models.js';
import { STORE } from '../config.js';
import { sellPrice } from '../game/carry.js';
import { yieldOf } from '../game/craft.js';
import { matChips, matText, binRow } from './bench.js';
import { setPic } from './backpack.js';
import { statText } from './stats.js';
import { instName, keyName } from './hud.js';

const $ = id => document.getElementById(id);
const el = (tag, cls, parent) => { const e = document.createElement(tag); e.className = cls; parent.append(e); return e; };

export class StoreBox {
  // a: { take(k, u), sell(k, u), decon(k, u), close() }; pics: { get(i, st) } -> picture address
  constructor(a, pics) {
    this.a = a; this.pics = pics;
    this.open = false; this.mode = 'store'; this.store = []; this.S = null;
    this.armed = 0;                    // the thing whose sale or end waits for the second click
    this.hover = -1; this.cells = []; this.sayT = 0;
    for (let k = 0; k < STORE.places; k++) {
      const b = el('button', 'card', $('boxGrid')), col = k % STORE.cols, c = { el: b };
      b.type = 'button'; b.dataset.place = String(k);
      b.style.gridColumn = String(col + 1 + (col >= STORE.cols / 2 ? 1 : 0));        // a gap between the two cabinets
      b.style.gridRow = String(Math.floor(k / STORE.cols) + 1);
      c.pic = el('img', 'c-pic', b); c.pic.draggable = false; c.pic.alt = ''; c.pic.hidden = true;
      c.price = el('span', 'c-price', b);
      c.name = el('span', 'c-name', b);
      c.meta = el('span', 'c-meta', b);
      c.out = el('div', 'c-out', b);
      b.addEventListener('pointerenter', () => { this.hover = k; this.hint(); });
      b.addEventListener('pointerleave', () => { if (this.hover === k) { this.hover = -1; this.hint(); } });
      b.addEventListener('focus', () => this.hint());
      b.onclick = () => this.pick(k);
      this.cells.push(c);
    }
    $('boxClose').onclick = () => this.a.close();
    $('box').addEventListener('contextmenu', e => e.preventDefault());
  }
  // mode: 'store' = take things out | 'sell' = at the till | 'decon' = into the deconstructor; S: the session (store, wallet, bins, jobs)
  show(mode, S) {
    this.open = true; this.mode = mode; this.armed = 0; this.hover = -1; this.sayT = 0;
    $('box').hidden = false;
    $('box').classList.toggle('sell', mode === 'sell');
    $('box').classList.toggle('decon', mode === 'decon');
    this.update(S);
  }
  hide() { this.open = false; this.armed = 0; clearTimeout(this.sayTimer); $('box').hidden = true; }
  update(S) {
    const store = this.store = S.store; this.S = S;
    const sell = this.mode === 'sell', dec = this.mode === 'decon';
    if (this.armed && !store.some(x => x && x.u === this.armed)) this.armed = 0;
    $('boxTitle').textContent = t(sell ? 'sell.title' : dec ? 'decon.title' : S.L?.room ? 'load.wall' : 'store.title');
    this.tick();
    $('boxClose').textContent = `${t('inv.close')} (${keyName(SET.keys.inventory)})`;
    this.cells.forEach((c, k) => {
      const x = store[k] || null, it = x ? ITEMS[x.i] : null, price = x && sell ? sellPrice(x) : 0, out = x && dec ? Object.entries(yieldOf(x)) : [], armed = !!x && x.u === this.armed;
      c.el.classList.toggle('empty', !x);
      c.el.classList.toggle('no', !!x && (sell && !price || dec && !out.length));
      c.el.classList.toggle('armed', armed);
      c.el.style.setProperty('--c', it ? SECTIONS[it.section]?.color || '#999' : 'transparent');
      c.name.textContent = x ? instName(x) : '';
      c.meta.textContent = !x ? '' : sell && !price ? t('sell.no') : dec && !out.length ? t('decon.no') : kg(massOf(it, x.st)) + (it.twoHanded ? ' · 2×' : '');
      c.price.hidden = !price && !(dec && armed); c.price.textContent = price ? (armed ? t('sell.sure') + ' ' : '+') + money(price) : dec && armed ? t('decon.sure') : '';
      matChips(c.out, out);
      setPic(c.pic, x ? this.pics.get(x.i, x.st) : '');
    });
    $('boxMats').hidden = sell;
    if (!sell) binRow($('boxMats'), S.bins);
    this.hint();
  }
  // the corner display: money, how full the storage is, or how far the machine is (every frame)
  tick() {
    const S = this.S, j = S.jobs.decon;
    const s = this.mode === 'sell' ? `${t('hud.wallet')}: ${money(S.wallet)}` : this.mode === 'decon' ? (j ? `${t('decon.working')} ${Math.round(j.t / j.d * 100)} %` : t('bench.free')) : `${S.store.filter(Boolean).length}/${STORE.places}`;
    if ($('boxCount').textContent !== s) $('boxCount').textContent = s;
  }
  hint() {
    if (this.sayT) return;
    const f = document.activeElement?.dataset?.place, on = this.store[this.hover >= 0 ? this.hover : f === undefined ? -1 : +f] || null, x = this.mode === 'decon' ? on : null, out = x ? Object.entries(yieldOf(x)) : [];
    $('boxHint').classList.remove('bad');
    $('boxHint').textContent = on && this.mode === 'store' ? instName(on) + ': ' + statText(on) : out.length ? instName(x) + ' → ' + matText(out) : t(!this.store.some(Boolean) ? 'store.empty' : this.mode === 'sell' ? 'sell.help' : this.mode === 'decon' ? 'decon.help' : 'store.help');
  }
  // a refusal or a message, for a moment instead of the help line
  say(text) {
    clearTimeout(this.sayTimer); this.sayT = 1;
    $('boxHint').textContent = text; $('boxHint').classList.add('bad');
    this.sayTimer = setTimeout(() => { this.sayT = 0; if (this.open) this.hint(); }, 2500);
  }
  pick(k) {
    const x = this.store[k];
    if (!x) return;
    if (this.mode === 'store') { this.a.take(k, x.u); return; }
    const dec = this.mode === 'decon', no = dec ? (!Object.keys(yieldOf(x)).length ? 'deny.noParts' : this.S.jobs.decon ? 'deny.busy' : '') : sellPrice(x) ? '' : 'deny.noSell';
    if (no) { this.say(t(no)); return; }
    if (this.armed === x.u) { this.armed = 0; if (dec) this.a.decon(k, x.u); else this.a.sell(k, x.u); } else this.armed = x.u;
    this.update(this.S);
  }
  // the arrows move, E does the same as a click on the thing under the mouse; true = used
  key(code) {
    const f = document.activeElement?.dataset?.place, at = f === undefined ? -1 : +f, C = STORE.cols, last = STORE.places - 1;
    if (code === SET.keys.use) { const k = this.hover >= 0 ? this.hover : at; if (k >= 0 && this.store[k]) this.pick(k); else this.a.close(); return true; }
    if (!code.startsWith('Arrow')) return false;
    let to = at;
    if (at < 0) to = 0;
    else if (code === 'ArrowLeft') to = Math.max(0, at - 1);
    else if (code === 'ArrowRight') to = Math.min(last, at + 1);
    else if (code === 'ArrowUp') to = at >= C ? at - C : at;
    else if (code === 'ArrowDown') to = at + C <= last ? at + C : at;
    this.hover = -1; this.cells[to].el.focus();
    return true;
  }
}
