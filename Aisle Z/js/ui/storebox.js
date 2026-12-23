// The storage cabinet's list (design 9.0) and selling at the till (10.2): the same 24 places as on the shelves of the
// two cabinets, eight in a row. Click a thing to take it out, or, at the till, click twice to sell it (there are no
// refunds, so the first click only asks).
import { t, kg, money } from '../core/i18n.js';
import { SET } from '../core/settings.js';
import { ITEMS } from '../data/items.js';
import { SECTIONS } from '../data/sections.js';
import { massOf } from '../data/models.js';
import { STORE } from '../config.js';
import { sellPrice } from '../game/carry.js';
import { setPic } from './backpack.js';
import { instName, keyName } from './hud.js';

const $ = id => document.getElementById(id);
const el = (tag, cls, parent) => { const e = document.createElement(tag); e.className = cls; parent.append(e); return e; };

export class StoreBox {
  // a: { take(k, u), sell(k, u), close() }; pics: { get(i, st) } -> picture address
  constructor(a, pics) {
    this.a = a; this.pics = pics;
    this.open = false; this.mode = 'store'; this.store = []; this.wallet = 0;
    this.armed = 0;                    // the thing whose sale waits for the second click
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
      b.addEventListener('pointerenter', () => { this.hover = k; });
      b.addEventListener('pointerleave', () => { if (this.hover === k) this.hover = -1; });
      b.onclick = () => this.pick(k);
      this.cells.push(c);
    }
    $('boxClose').onclick = () => this.a.close();
    $('box').addEventListener('contextmenu', e => e.preventDefault());
  }
  show(mode, store, wallet) {          // mode: 'store' = take things out | 'sell' = at the till
    this.open = true; this.mode = mode; this.armed = 0; this.hover = -1; this.sayT = 0;
    $('box').hidden = false;
    $('box').classList.toggle('sell', mode === 'sell');
    this.update(store, wallet);
  }
  hide() { this.open = false; this.armed = 0; clearTimeout(this.sayTimer); $('box').hidden = true; }
  update(store, wallet) {
    this.store = store; this.wallet = wallet;
    const sell = this.mode === 'sell', n = store.filter(Boolean).length;
    if (this.armed && !store.some(x => x && x.u === this.armed)) this.armed = 0;
    $('boxTitle').textContent = t(sell ? 'sell.title' : 'store.title');
    $('boxCount').textContent = sell ? `${t('hud.wallet')}: ${money(wallet)}` : `${n}/${STORE.places}`;
    $('boxClose').textContent = `${t('inv.close')} (${keyName(SET.keys.inventory)})`;
    this.cells.forEach((c, k) => {
      const x = store[k] || null, it = x ? ITEMS[x.i] : null, price = x && sell ? sellPrice(x) : 0, armed = !!x && x.u === this.armed;
      c.el.classList.toggle('empty', !x);
      c.el.classList.toggle('no', !!x && sell && !price);
      c.el.classList.toggle('armed', armed);
      c.el.style.setProperty('--c', it ? SECTIONS[it.section]?.color || '#999' : 'transparent');
      c.name.textContent = x ? instName(x) : '';
      c.meta.textContent = !x ? '' : sell && !price ? t('sell.no') : kg(massOf(it, x.st)) + (it.twoHanded ? ' · 2×' : '');
      c.price.hidden = !price; c.price.textContent = price ? (armed ? t('sell.sure') + ' ' : '+') + money(price) : '';
      setPic(c.pic, x ? this.pics.get(x.i, x.st) : '');
    });
    if (!this.sayT) this.hint();
  }
  hint() {
    const sell = this.mode === 'sell', any = this.store.some(Boolean);
    $('boxHint').classList.remove('bad');
    $('boxHint').textContent = t(!any ? 'store.empty' : sell ? 'sell.help' : 'store.help');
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
    if (!sellPrice(x)) { this.say(t('deny.noSell')); return; }
    if (this.armed === x.u) { this.armed = 0; this.a.sell(k, x.u); } else this.armed = x.u;
    this.update(this.store, this.wallet);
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
