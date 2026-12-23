// The backpack screen (design 26.8): two hands and eight places, up to twelve with upgrades from the workbench. Everything can be done by dragging, by clicking, and by
// keys. Drag an item to a hand or a place (what is there swaps), or out of the backpack to put it on the floor. While
// you drag, places that can take the item are green, others are dark and say why. The rules are carry.js.
import { t, kg, money, getLang } from '../core/i18n.js';
import { SET } from '../core/settings.js';
import { ITEMS } from '../data/items.js';
import { SECTIONS } from '../data/sections.js';
import { massOf } from '../data/models.js';
import { CARRY } from '../config.js';
import { canMove, quickTarget, isTwo, ruined, slotsOf, maxKgOf, sprintKgOf } from '../game/carry.js';
import { instName, keyName, slotKey } from './hud.js';
import { statLines } from './stats.js';

const $ = id => document.getElementById(id);
const DRAG_PX = 6;                    // the mouse moves this far with the button down: a drag, not a click
const COLS = 4;
const el = (tag, cls, parent) => { const e = document.createElement(tag); e.className = cls; parent?.append(e); return e; };
const setText = (e, s) => { if (e.textContent !== s) e.textContent = s; };
export function setPic(img, url) { img.hidden = !url; if (url && img.dataset.url !== url) { img.dataset.url = url; img.src = url; } }

// " · 29 Kč" for something not paid for yet, " · paid" for the team's own
const priceNote = (x, long) => (x.pr ? ' · ' + money(x.pr) : ruined(x.i, x.st) ? '' : ' · ' + (long ? t('inv.paid') : '✓'));

export class Backpack {
  // a: { move(u, to, k), drop(u), sort(), swap(), close(), toast(key) }; pics: { get(i, st) } -> picture address
  constructor(a, pics) {
    this.a = a; this.pics = pics;
    this.open = false; this.me = null;
    this.sel = 0;                     // the clicked item (instance number), 0 = none
    this.hover = null;                // the cell under the mouse
    this.press = null; this.drag = null; this.noClick = false;
    this.cells = [{ kind: 'off' }, { kind: 'main' }];
    for (let k = 0; k < CARRY.mostSlots; k++) this.cells.push({ kind: 'pack', k });
    this.cells.forEach((c, n) => this.makeCell(c, n));
    this.ghost = $('dragGhost');
    this.gPic = el('img', 'c-pic', this.ghost); this.gName = el('span', 'c-name', this.ghost);
    this.buttons = [['invOff', 'off'], ['invMain', 'main'], ['invPackBtn', 'pack']];
    for (const [id, to] of this.buttons) $(id).onclick = () => { if (this.sel) this.go(this.sel, to); };
    $('invDrop').onclick = () => { if (this.sel) this.a.drop(this.sel); };
    $('invSort').onclick = () => this.a.sort();
    $('invClose').onclick = () => this.a.close();
    $('inv').addEventListener('contextmenu', e => e.preventDefault());
    window.addEventListener('pointermove', e => this.onMove(e));
    window.addEventListener('pointerup', e => this.onUp(e));
    window.addEventListener('pointercancel', () => this.cancel());
    window.addEventListener('blur', () => this.cancel());
  }
  makeCell(c, n) {
    const b = c.el = el('button', 'card', $(c.kind === 'pack' ? 'invPack' : 'invHands'));
    b.type = 'button'; b.dataset.cell = String(n);
    c.lab = el('span', 'c-lab', b);
    c.pic = el('img', 'c-pic', b); c.pic.draggable = false; c.pic.alt = ''; c.pic.hidden = true;
    c.name = el('span', 'c-name', b);
    c.meta = el('span', 'c-meta', b);
    b.addEventListener('pointerdown', e => {
      const x = this.inst(c);
      if (e.button === 0 && x) this.press = { u: x.u, cell: c, x: e.clientX, y: e.clientY };
    });
    b.addEventListener('pointerenter', () => { this.hover = c; this.info(); });
    b.addEventListener('pointerleave', () => { if (this.hover === c) this.hover = null; this.info(); });
    b.addEventListener('focus', () => this.info());
    b.addEventListener('contextmenu', () => { const x = this.inst(c); if (x && !this.drag) this.quick(x.u); });
    b.addEventListener('dblclick', () => { const x = this.inst(c); if (x) this.quick(x.u); });
    b.addEventListener('click', e => {
      if (this.noClick) return;                                    // the end of a drag
      const x = this.inst(c);
      if (e.shiftKey && x) { this.quick(x.u); return; }
      if (!x) { if (this.sel) this.go(this.sel, c.kind, c.k); return; }   // an item is chosen: put it here
      this.sel = this.sel === x.u ? 0 : x.u;
      this.paint();
    });
  }

  // ---------- what is where ----------
  inst(c) {
    if (!this.me || !c) return null;
    if (c.kind === 'pack') return this.me.pack[c.k] || null;
    return this.me.hands[c.kind === 'main' ? 0 : 1] || null;
  }
  find(u) { return this.me && u ? [...this.me.hands, ...this.me.pack].find(x => x && x.u === u) || null : null; }
  active() {                                                       // the item the keys act on
    const f = document.activeElement?.dataset?.cell;
    return this.inst(this.hover) || this.find(this.sel) || (f !== undefined ? this.inst(this.cells[+f]) : null);
  }

  show(me, weight) {
    this.open = true; this.sel = 0; this.hover = null;
    for (const c of this.cells) c.u = undefined;                   // no "just arrived" animation for what was there
    $('inv').hidden = false;
    $('invClose').textContent = `${t('inv.close')} (${keyName(SET.keys.inventory)})`;
    this.update(me, weight);
  }
  hide() { this.cancel(); this.open = false; this.sel = 0; this.hover = null; $('inv').hidden = true; }
  update(me, weight) {
    this.me = me;
    if (this.sel && !this.find(this.sel)) this.sel = 0;
    if (this.drag && !this.find(this.drag.u)) this.cancel();       // taken away meanwhile
    const two = isTwo(me), most = maxKgOf(me), sprint = sprintKgOf(me);
    for (const c of this.cells) {
      c.el.hidden = c.kind === 'pack' && c.k >= slotsOf(me);
      const x = this.inst(c), it = x ? ITEMS[x.i] : null, held = !!(two && c.kind === 'off');
      c.el.classList.toggle('empty', !x);
      c.el.classList.toggle('both', held);
      c.el.style.setProperty('--c', it ? SECTIONS[it.section]?.color || '#999' : 'transparent');
      setText(c.lab, c.kind === 'pack' ? String(c.k + 1) : t(c.kind === 'main' ? 'hud.main' : 'hud.off'));
      setText(c.name, x ? instName(x) : c.kind === 'pack' ? '' : t('hud.empty'));
      setText(c.meta, x ? kg(massOf(it, x.st)) + (it.twoHanded ? ' · 2×' : '') + priceNote(x) : '');
      setPic(c.pic, x ? this.pics.get(x.i, x.st) : '');
      const u = x ? x.u : 0;
      if (c.u !== undefined && u && u !== c.u) { c.el.classList.remove('land'); void c.el.offsetWidth; c.el.classList.add('land'); }
      c.u = u;
    }
    const n = me.pack.filter(Boolean).length;
    setText($('invCount'), `${n}/${slotsOf(me)}`);
    setText($('invWeight'), `${kg(weight)} / ${kg(most)}`);
    $('invBar').style.width = Math.min(100, weight / most * 100) + '%';
    $('invTick').style.left = sprint / most * 100 + '%';
    $('invMeter').classList.toggle('slow', weight > sprint);
    setText($('invSlow'), weight > sprint ? t('hud.noSprint') : '');
    $('invSort').disabled = n < 1;
    this.paint();
  }
  // colours: chosen, being dragged, where it can go
  paint() {
    const d = this.drag;
    for (const c of this.cells) {
      const x = this.inst(c), mine = !!(x && d && x.u === d.u);
      const can = d && !mine ? canMove(this.me, d.u, c.kind, c.k).ok : false;
      c.el.classList.toggle('sel', !!(x && !d && x.u === this.sel));
      c.el.classList.toggle('from', mine);
      c.el.classList.toggle('can', can);
      c.el.classList.toggle('cant', !!d && !mine && !can);
      c.el.classList.toggle('over', !!d && d.over === c && !mine);
    }
    for (const [id, to] of this.buttons) {
      const f = this.sel ? this.cells.find(c => this.inst(c)?.u === this.sel) : null;
      $(id).disabled = !f || (to === 'pack' ? f.kind === 'pack' : f.kind === to) || !canMove(this.me, this.sel, to).ok;
    }
    $('invDrop').disabled = !this.sel;
    $('inv').classList.toggle('dragging', !!d);
    $('inv').classList.toggle('tofloor', !!d && d.floor);
    this.info(); this.hint();
  }
  info() {
    if (!this.me) return;
    const x = this.drag ? this.find(this.drag.u) : this.active(), it = x ? ITEMS[x.i] : null;
    $('invInfo').classList.toggle('none', !x);
    setPic($('infoPic'), x ? this.pics.get(x.i, x.st) : '');
    setText($('infoName'), x ? instName(x) : t('inv.pick'));
    setText($('infoSec'), it ? SECTIONS[it.section]?.[getLang()] || '' : '');
    setText($('infoMeta'), x ? `${t('inv.weight')}: ${kg(massOf(it, x.st))}${priceNote(x, true)}` : '');
    setText($('infoStats'), x ? statLines(x).join('\n') : '');
    setText($('infoTwo'), it?.twoHanded ? t('deny.twoHanded') : '');
  }
  hint() {
    const d = this.drag, K = SET.keys;
    let s;
    if (d?.floor) s = t('inv.toFloor');
    else if (d?.over && this.inst(d.over)?.u !== d.u) { const r = canMove(this.me, d.u, d.over.kind, d.over.k); s = r.ok ? t(this.inst(d.over) ? 'inv.swap' : 'inv.here') : t(r.why); }
    else s = t('inv.help', { q: keyName(K.drop), x: keyName(K.swap) });
    setText($('invHint'), s);
  }

  // ---------- acting ----------
  go(u, to, k) {
    const r = canMove(this.me, u, to, k);
    if (!r.ok) { this.a.toast(r.why); return; }
    this.sel = 0;
    this.a.move(u, to, k);
    this.paint();
  }
  quick(u) { const to = quickTarget(this.me, u); if (to) this.go(u, to); }

  // ---------- dragging ----------
  cellAt(x, y) { const c = document.elementFromPoint(x, y)?.closest?.('[data-cell]'); return c ? this.cells[+c.dataset.cell] : null; }
  onMove(e) {
    if (!this.open || (!this.press && !this.drag)) return;
    if (!this.drag) {
      const p = this.press;
      if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < DRAG_PX) return;
      const x = this.find(p.u);
      if (!x) { this.press = null; return; }
      this.drag = { u: p.u, over: null, floor: false };
      this.sel = 0;
      setPic(this.gPic, this.pics.get(x.i, x.st)); setText(this.gName, instName(x));
      this.ghost.style.setProperty('--c', SECTIONS[ITEMS[x.i].section]?.color || '#999');
      this.ghost.hidden = false;
    }
    const d = this.drag, over = this.cellAt(e.clientX, e.clientY);
    const floor = !over && !document.elementFromPoint(e.clientX, e.clientY)?.closest?.('#bag');
    this.ghost.style.transform = `translate(${e.clientX}px, ${e.clientY}px) translate(-50%, -50%) rotate(-4deg)`;
    if (d.over !== over || d.floor !== floor || !d.painted) { d.over = over; d.floor = floor; d.painted = true; this.paint(); }
  }
  onUp(e) {
    if (e.button > 0 && this.drag) return;                         // another button while dragging
    const d = this.drag;
    if (!d) { this.press = null; return; }
    const over = this.cellAt(e.clientX, e.clientY), floor = !over && !document.elementFromPoint(e.clientX, e.clientY)?.closest?.('#bag');
    this.cancel();
    this.noClick = true; setTimeout(() => { this.noClick = false; }, 0);
    if (floor) this.a.drop(d.u);
    else if (over && this.inst(over)?.u !== d.u) this.go(d.u, over.kind, over.k);
  }
  cancel() {
    const was = this.drag;
    this.press = this.drag = null; this.ghost.hidden = true;
    if (was && this.me) this.paint();
  }

  // ---------- keys ---------- (true = used)
  key(code) {
    const K = SET.keys, x = this.active(), n = slotKey(code);
    if (code === K.swap) this.a.swap();
    else if (code === K.drop) { if (x) { this.cancel(); this.a.drop(x.u); } }
    else if (code === K.use) { if (x) this.quick(x.u); }
    else if (n >= 0) { if (x) this.go(x.u, 'pack', n); }
    else if (code.startsWith('Arrow')) {
      const now = document.activeElement?.dataset?.cell, i = now === undefined ? -1 : +now, last = 1 + slotsOf(this.me);
      let to = i < 0 ? 2 : i;
      if (i >= 0) {
        if (code === 'ArrowLeft') to = Math.max(0, i - 1);
        else if (code === 'ArrowRight') to = Math.min(last, i + 1);
        else if (code === 'ArrowUp') to = i >= 2 + COLS ? i - COLS : i >= 2 ? (i - 2 < COLS / 2 ? 0 : 1) : i;
        else to = i < 2 ? 2 + i * COLS / 2 : Math.min(last, i + COLS);
      }
      this.hover = null; this.cells[to].el.focus();
    } else return false;
    return true;
  }
}
