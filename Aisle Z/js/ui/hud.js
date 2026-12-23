// In-shop HUD (design 19.2, 19.3): crosshair, the price tag of what you aim at with its keys, the wallet on the till
// display, hands and backpack, weight, messages on the till display, FPS. The backpack screen (Tab) is backpack.js.
import { t, itemName, money, kg } from '../core/i18n.js';
import { SET } from '../core/settings.js';
import { ITEMS } from '../data/items.js';
import { massOf, reactOf } from '../data/models.js';
import { SECTIONS } from '../data/sections.js';
import { CARRY } from '../config.js';
import { isTwo, slotsOf, maxKgOf, sprintKgOf } from '../game/carry.js';
import { statsOf } from '../game/weapons.js';
import { WAVES } from '../data/zombies.js';
import { Backpack, setPic } from './backpack.js';
import { StoreBox } from './storebox.js';
import { Bench } from './bench.js';

const $ = id => document.getElementById(id);
const KEYNAME = { Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'R-Shift', ControlLeft: 'Ctrl', ControlRight: 'R-Ctrl', AltLeft: 'Alt', Tab: 'Tab',
  Escape: 'Esc', Enter: 'Enter', Backspace: '⌫', CapsLock: 'Caps', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };
export function keyName(code) {
  if (!code) return '—';
  if (KEYNAME[code]) return KEYNAME[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'Num' + code.slice(6);
  return code;
}
// the number keys 1 to 9 = the places of the backpack (a small one has only 8, a bigger one more than there are keys); -1 = another key
export function slotKey(code) { const m = /^(?:Digit|Numpad)([1-9])$/.exec(code); return m ? +m[1] - 1 : -1; }
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// name of one carried or lying piece, with what happened to it: "Potato chips (empty bag)"
export const instName = x => itemName(ITEMS[x.i]) + (x.st ? ' (' + t('item.' + (x.st === 2 ? 'bare' : reactOf(ITEMS[x.i])?.kind || 'pop')) + ')' : '');
const secColor = it => SECTIONS[it.section]?.color || '#999';

export class Hud {
  constructor(actions, pics) {
    this.pics = pics;
    this.root = $('hud');
    this.promptKey = '';
    this.slots = [];
    for (let i = 0; i < CARRY.mostSlots; i++) {
      const el = document.createElement('div'), img = document.createElement('img'), no = document.createElement('b');
      img.hidden = true; img.alt = ''; no.textContent = String(i + 1);
      el.append(img, no); $('packBar').append(el);
      this.slots.push({ el, img });
    }
    for (const id of ['handMain', 'handOff']) {
      const img = document.createElement('img'), wear = document.createElement('div'); img.className = 'h-pic'; img.hidden = true; img.alt = '';
      wear.className = 'h-wear'; wear.append(document.createElement('i')); $(id).append(img, wear);
    }
    this.bag = new Backpack({ ...actions, toast: key => this.toast(key) }, pics);     // actions: move(u, to, k), drop(u), sort(), swap(), close()
    this.box = new StoreBox(actions, pics);                                           // actions: take(k, u), sell(k, u), decon(k, u), close()
    this.bench = new Bench(actions, pics);                                            // actions: craft(k), close()
  }
  get invOpen() { return this.bag.open || this.box.open || this.bench.open; }        // a screen that needs the mouse: the backpack, the storage or the workbench
  openInv(me, weight) { this.bag.show(me, weight); }
  // mode: 'store' | 'sell' | 'decon' = the storage list, 'bench' = the workbench; S: the session (store, wallet, bins, jobs)
  openBox(mode, S, me) { if (mode === 'bench') this.bench.show(S, me); else this.box.show(mode, S); }
  // the storage, the bins or a machine changed
  refreshBox(S, me) { if (this.box.open) this.box.update(S); if (this.bench.open) this.bench.update(S, me); }
  tick() { if (this.box.open) this.box.tick(); if (this.bench.open) this.bench.tick(); }
  closeInv() { this.bag.hide(); this.box.hide(); this.bench.hide(); }
  screenKey(code) { return (this.box.open ? this.box : this.bench.open ? this.bench : this.bag).key(code); }
  show(v) { this.root.hidden = !v; if (!v) { this.setPrompt(null); $('toasts').textContent = ''; this.setRaid(null); } }
  // ---------- the raid ----------
  // S: the session, me: your player; null = no raid
  setRaid(S, me) {
    const r = S?.raid;
    this.root.classList.toggle('raid', !!r);
    $('raidInfo').hidden = $('hp').hidden = !r;
    if (!r) { $('watching').hidden = true; $('hurt').style.opacity = 0; this.pain = 0; return; }
    const left = Math.max(0, (r.end - performance.now()) / 1000), of = WAVES.length;
    const text = r.ph === 'wave' ? t('raid.wave', { n: r.n, of, left: r.left }) : r.ph === 'rest' ? t('raid.rest', { n: r.n + 1, of, s: Math.ceil(left) }) : t('raid.loot', { s: Math.ceil(left) });
    if ($('raidInfo').textContent !== text) $('raidInfo').textContent = text;
    $('raidInfo').classList.toggle('loot', r.ph === 'loot');
    const hp = Math.max(0, Math.ceil(me?.hp ?? 0));
    $('hpNum').textContent = String(hp); $('hpBar').style.width = hp + '%'; $('hp').classList.toggle('low', hp <= 30);
  }
  hurt(n) { this.pain = Math.min(1, (this.pain || 0) + 0.25 + n * 0.03); }
  // every frame: the red edge fades; with little health some of it stays
  painTick(dt, hp) { this.pain = Math.max(0, (this.pain || 0) - dt * 1.4); $('hurt').style.opacity = Math.max(SET.photosens ? this.pain * 0.4 : this.pain, hp > 0 && hp <= 30 ? 0.35 : hp <= 0 ? 0.5 : 0).toFixed(2); }
  // you are dead: who are you looking at ('' = you fly freely)
  setWatching(text) { const el = $('watching'); el.hidden = text === null; if (text !== null && el.textContent !== text) el.textContent = text; }
  clickPlay(v) { $('clickPlay').hidden = !v; }
  setHelp(isHost) {
    const K = SET.keys, k = c => `<b>${esc(keyName(c))}</b>`;
    const parts = [
      `${k(K.forward)}${k(K.left)}${k(K.back)}${k(K.right)}`, `${k(K.sprint)} ${esc(t('key.sprint'))}`, `${k(K.crouch)} ${esc(t('key.crouch'))}`,
      `${k(K.jump)} ${esc(t('key.jump'))}`, `${k(K.use)} ${esc(t('hud.take'))}`, `${k(K.putBack)} ${esc(t('hud.put'))}`, `${k(K.drop)} ${esc(t('key.drop'))}`,
      `<b>RMB</b> ${esc(t('hud.throw'))}`, `${k(K.swap)} ${esc(t('key.swap'))}`, `${k(K.unpack)} ${esc(t('key.unpack'))}`, `${k(K.block)} ${esc(t('key.block'))}`, `${k(K.look)} ${esc(t('key.look'))}`, `${k(K.point)}${k(K.wave)}${k(K.thumb)} ${esc(t('hud.gestures'))}`, `${k(K.inventory)} ${esc(t('key.inventory'))}`, `<b>1–${CARRY.packSlots}</b> ${esc(t('hud.slots'))}`, `<b>Esc</b> ${esc(t('set.title'))}`,
    ];
    if (isHost) parts.push(`<b>F8</b> ${esc(t('hud.hostNext'))}`, `<b>F7</b> ${esc(t('hud.hostSkip'))}`);
    $('help').innerHTML = parts.join(' · ');
  }
  setWallet(v) { $('walletV').textContent = money(v); }
  setCart(n, total) { $('cartTxt').hidden = !n; if (n) $('cartTxt').textContent = t('hud.cart', { n, sum: money(total) }); }
  setOut(text) { $('outInfo').hidden = !text; $('outInfo').textContent = text || ''; }
  setRound(n, tier, mood) {
    const sz = tier ? t('size.' + tier) : '';
    $('roundInfo').textContent = [t('hud.round', { n }), sz, mood].filter(Boolean).join(' · ');
  }
  // a key is being held for something: 0..1 done, 0 = nothing
  setHold(v) { const el = $('holdBar'); el.hidden = !(v > 0); if (v > 0) el.firstElementChild.style.width = Math.round(Math.min(1, v) * 100) + '%'; }
  setFps(n) { const el = $('fps'); el.hidden = !SET.showFps; if (SET.showFps) el.textContent = t('hud.fps', { n }); }
  // info: { name, price, promo, meta, keys: [{k, label, bad}] } or null
  setPrompt(info) {
    const el = $('prompt');
    $('cross').classList.toggle('on', !!info);
    if (!info) { if (!el.hidden) el.hidden = true; this.promptKey = ''; return; }
    const key = JSON.stringify(info);
    if (key === this.promptKey) return;
    this.promptKey = key;
    el.hidden = false;
    $('ptName').textContent = info.name;
    $('ptPrice').textContent = info.price != null ? money(info.price) : '';
    $('ptSale').hidden = !info.promo; $('ptSale').textContent = t('tag.sale');
    el.querySelector('.pt-tag').classList.toggle('promo', !!info.promo);
    $('ptMeta').textContent = info.meta || '';
    $('ptKeys').innerHTML = info.keys.map(x => `<span class="key${x.bad ? ' bad' : ''}">${x.k ? `<b>${esc(keyName(x.k))}</b>` : ''}${esc(x.label)}</span>`).join('');
  }
  toast(key, vars) {
    const over = this.box.open ? this.box : this.bench.open ? this.bench : null;
    if (over) { over.say(t(key, vars)); return; }                    // the screen covers the messages
    const box = $('toasts');
    const el = document.createElement('div');
    el.className = 'lcd';
    el.textContent = key.includes('.') && !key.includes(' ') ? t(key, vars) : key;
    // the same message again: restart it instead of stacking copies
    for (const o of box.children) if (o.textContent === el.textContent) o.remove();
    box.prepend(el);
    while (box.children.length > 4) box.lastChild.remove();
    setTimeout(() => el.classList.add('out'), 2300);
    setTimeout(() => el.remove(), 2800);
  }
  setCarry(me, weight) {
    if (!me) return;
    const two = isTwo(me);
    const fill = (el, inst, extra) => {
      const it = inst ? ITEMS[inst.i] : null;
      const sp = el.querySelector('.h-item');
      sp.textContent = it ? instName(inst) + (extra || '') : t('hud.empty');
      sp.classList.toggle('empty', !it);
      el.style.borderTopColor = it ? secColor(it) : '';
      setPic(el.querySelector('.h-pic'), it ? this.pics.get(inst.i, inst.st) : '');
      const s = it ? statsOf(inst) : null, wear = el.querySelector('.h-wear');
      wear.hidden = !s?.lasts; if (s?.lasts) { wear.firstChild.style.width = Math.round((1 - s.worn) * 100) + '%'; wear.classList.toggle('low', s.worn > 0.75); }
    };
    fill($('handMain'), me.hands[0], two ? ' ×2' : '');
    fill($('handOff'), two ? null : me.hands[1]);
    this.slots.forEach((s, i) => {
      const inst = me.pack[i];
      s.el.hidden = i >= slotsOf(me);
      s.el.classList.toggle('f', !!inst);
      s.el.style.borderColor = inst ? secColor(ITEMS[inst.i]) : '';
      setPic(s.img, inst ? this.pics.get(inst.i, inst.st) : '');
    });
    const slow = weight > sprintKgOf(me);
    $('weightTxt').textContent = `${kg(weight)} / ${kg(maxKgOf(me))}` + (slow ? ' · ' + t('hud.noSprint') : '');
    $('weightTxt').classList.toggle('heavy', slow);
    if (this.bag.open) this.bag.update(me, weight);
  }
}
