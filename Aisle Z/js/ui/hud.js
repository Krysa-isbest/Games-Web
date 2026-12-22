// In-shop HUD (design 19.2, 19.3): crosshair, the price tag of what you aim at with its keys, the wallet on the till
// display, hands and backpack, weight, messages on the till display, FPS. And the backpack screen (Tab).
import { t, itemName, money, kg } from '../core/i18n.js';
import { SET } from '../core/settings.js';
import { ITEMS } from '../data/items.js';
import { massOf, reactOf } from '../data/models.js';
import { SECTIONS } from '../data/sections.js';
import { CARRY } from '../config.js';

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
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// name of one carried or lying piece, with what happened to it: "Potato chips (empty bag)"
export const instName = x => itemName(ITEMS[x.i]) + (x.st ? ' (' + t('item.' + (reactOf(ITEMS[x.i])?.kind || 'pop')) + ')' : '');
const secColor = it => SECTIONS[it.section]?.color || '#999';

export class Hud {
  constructor(actions) {
    this.a = actions;              // { move(u, to), drop(u), closeInv() }
    this.root = $('hud');
    this.promptKey = '';
    this.sel = null;               // selected instance in the backpack screen
    this.invOpen = false;
    for (let i = 0; i < CARRY.packSlots; i++) $('packBar').append(document.createElement('i'));
    $('invMain').onclick = () => this.sel && this.a.move(this.sel, 'main');
    $('invOff').onclick = () => this.sel && this.a.move(this.sel, 'off');
    $('invPackBtn').onclick = () => this.sel && this.a.move(this.sel, 'pack');
    $('invDrop').onclick = () => { if (this.sel) { this.a.drop(this.sel); this.sel = null; } };
    $('invClose').onclick = () => this.a.closeInv();
  }
  show(v) { this.root.hidden = !v; if (!v) { this.setPrompt(null); $('toasts').textContent = ''; } }
  clickPlay(v) { $('clickPlay').hidden = !v; }
  setHelp(isHost) {
    const K = SET.keys, k = c => `<b>${esc(keyName(c))}</b>`;
    const parts = [
      `${k(K.forward)}${k(K.left)}${k(K.back)}${k(K.right)}`, `${k(K.sprint)} ${esc(t('key.sprint'))}`, `${k(K.crouch)} ${esc(t('key.crouch'))}`,
      `${k(K.jump)} ${esc(t('key.jump'))}`, `${k(K.use)} ${esc(t('hud.take'))}`, `${k(K.putBack)} ${esc(t('hud.put'))}`, `${k(K.drop)} ${esc(t('key.drop'))}`,
      `<b>RMB</b> ${esc(t('hud.throw'))}`, `${k(K.swap)} ${esc(t('key.swap'))}`, `${k(K.inventory)} ${esc(t('key.inventory'))}`, `<b>Esc</b> ${esc(t('set.title'))}`,
    ];
    if (isHost) parts.push(`<b>F8</b> ${esc(t('hud.hostNext'))}`);
    $('help').innerHTML = parts.join(' · ');
  }
  setWallet(v) { $('walletV').textContent = money(v); }
  setRound(n, tier, mood) {
    const sz = tier ? t('size.' + tier) : '';
    $('roundInfo').textContent = [t('hud.round', { n }), sz, mood].filter(Boolean).join(' · ');
  }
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
    const two = me.hands[0] && me.hands[1] && me.hands[0].u === me.hands[1].u;
    const fill = (el, inst, extra) => {
      const it = inst ? ITEMS[inst.i] : null;
      const sp = el.querySelector('.h-item');
      sp.textContent = it ? instName(inst) + (extra || '') : t('hud.empty');
      sp.classList.toggle('empty', !it);
      el.style.borderTopColor = it ? secColor(it) : '';
    };
    fill($('handMain'), me.hands[0], two ? ' ×2' : '');
    fill($('handOff'), two ? null : me.hands[1]);
    const cells = $('packBar').children;
    for (let i = 0; i < cells.length; i++) {
      const inst = me.pack[i];
      cells[i].classList.toggle('f', !!inst);
      cells[i].style.background = inst ? secColor(ITEMS[inst.i]) : '';
    }
    $('weightTxt').textContent = `${kg(weight)} / ${kg(CARRY.maxKg)}`;
    $('weightTxt').classList.toggle('heavy', weight > CARRY.maxKg * 0.8);
    if (this.invOpen) this.renderInv(me, weight);
  }

  // ---------- backpack screen ----------
  openInv(me, weight) { this.invOpen = true; $('inv').hidden = false; this.sel = null; this.renderInv(me, weight); }
  closeInv() { this.invOpen = false; $('inv').hidden = true; this.sel = null; }
  renderInv(me, weight) {
    const two = me.hands[0] && me.hands[1] && me.hands[0].u === me.hands[1].u;
    const all = [...me.hands, ...me.pack].filter(Boolean);
    if (this.sel && !all.some(x => x.u === this.sel)) this.sel = null;
    const card = (inst, lab) => {
      const b = document.createElement('button');
      b.className = 'card';
      if (!inst) { b.classList.add('empty'); b.innerHTML = `<span class="c-lab">${esc(lab || '')}</span><span class="c-name">—</span>`; return b; }
      const it = ITEMS[inst.i];
      b.style.setProperty('--c', secColor(it));
      b.innerHTML = `<span class="c-lab">${esc(lab || '')}</span><span class="c-name">${esc(instName(inst))}</span><span class="c-meta">${esc(kg(massOf(it, inst.st)))}${it.twoHanded ? ' · 2×' : ''}</span>`;
      if (this.sel === inst.u) b.classList.add('sel');
      b.onclick = () => { this.sel = this.sel === inst.u ? null : inst.u; this.renderInv(me, weight); };
      return b;
    };
    const hands = $('invHands'); hands.textContent = '';
    hands.append(card(me.hands[0], t('hud.main')), card(two ? null : me.hands[1], t('hud.off')));
    const pack = $('invPack'); pack.textContent = '';
    for (let i = 0; i < CARRY.packSlots; i++) pack.append(card(me.pack[i] || null, String(i + 1)));
    $('invWeight').textContent = `${kg(weight)} / ${kg(CARRY.maxKg)}`;
    for (const id of ['invMain', 'invOff', 'invPackBtn', 'invDrop']) $(id).disabled = !this.sel;
    $('invPick').textContent = this.sel ? instName(all.find(x => x.u === this.sel)) : t('inv.pick');
  }
}
