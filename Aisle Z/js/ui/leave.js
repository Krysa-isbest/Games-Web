// Leaving the shop (design 11): the picture fades to black and a till receipt says how the round went.
import { t, money } from '../core/i18n.js';
import { SET } from '../core/settings.js';
import { STORE } from '../config.js';

const $ = id => document.getElementById(id);

export class LeaveScreen {
  constructor() { this.on = false; this.timer = 0; }
  // sum: { rd, paid, sold, lost, forgot, raid, w, n } from the host, or null for somebody who has just joined
  show(sum) {
    clearTimeout(this.timer);
    this.on = true;
    $('fadeTitle').textContent = sum ? t('leave.title', { n: sum.rd }) : t('leave.wait');
    const ol = $('fadeRows'); ol.textContent = '';
    const row = (key, val, cls = '') => {
      const li = document.createElement('li'), a = document.createElement('span'), b = document.createElement('span');
      li.className = cls; a.className = 'ln'; a.textContent = t(key); b.className = 'st'; b.textContent = val;
      li.append(a, b); ol.append(li);
    };
    if (sum) {
      row('leave.paid', '−' + money(sum.paid));
      if (sum.sold) row('leave.sold', '+' + money(sum.sold));
      if (sum.raid) row('leave.raid', '+' + money(sum.raid));
      if (sum.lost) row('leave.lost', sum.lost + ' ' + t('tag.pcs'), 'bad');
      if (sum.forgot) row('leave.forgot', sum.forgot + ' ' + t('tag.pcs'), 'bad');
      row('leave.store', `${sum.n}/${STORE.places}`);
      row('hud.wallet', money(sum.w), 'total');
    }
    const f = $('fade');
    f.hidden = false;
    void f.offsetWidth;                      // laid out once while still clear, else the fade does not run
    f.classList.toggle('now', !!SET.reduceMotion);
    f.classList.add('on');
  }
  hide(now = false) {
    if (!this.on) return;
    this.on = false;
    const f = $('fade');
    f.classList.remove('on');
    clearTimeout(this.timer);
    if (now) f.hidden = true; else this.timer = setTimeout(() => { f.hidden = true; }, 900);
  }
}
