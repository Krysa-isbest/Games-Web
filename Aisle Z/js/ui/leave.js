// Between two places (design 11, 15.2): the picture fades to black and a till receipt says how it went. After the raid it is
// the results of everybody, and it stays until all have pressed CONTINUE.
import { t, money } from '../core/i18n.js';
import { SET } from '../core/settings.js';
import { STORE } from '../config.js';
import { WAVES } from '../data/zombies.js';

const $ = id => document.getElementById(id);

export class LeaveScreen {
  // go: what CONTINUE does
  constructor(go) {
    this.on = false; this.timer = 0;
    $('btnGoOn').addEventListener('click', () => { this.waiting(); go(); });
  }
  get asks() { return this.on && !$('btnGoOn').hidden; }
  waiting() { $('btnGoOn').hidden = true; $('fadeNext').textContent = t('leave.waitAll'); }
  // sum from the host, or null for somebody who has just joined. After the shop { ph: 'shop', rd, paid, sold, lost, forgot, w, n },
  // after the hall { ph: 'hall', rd, forgot, w, n }, after the raid { ph: 'raid', rd, waves, raid, kills, coins, forgot, left, w, n,
  // pl: [[name, kills, dealt, taken, used, broken, coins, deaths, Runners, Brutes], ...] }
  show(sum) {
    clearTimeout(this.timer);
    this.on = true;
    const night = sum?.ph === 'raid', hall = sum?.ph === 'hall';
    $('fadeTitle').textContent = !sum ? t('leave.wait') : t(night ? (sum.waves >= WAVES.length ? 'leave.titleNight' : 'leave.titleLost') : hall ? 'leave.titleHall' : 'leave.title', { n: sum.rd });
    $('fadeNext').textContent = !sum ? '' : t(night ? 'leave.next' : hall ? 'leave.toStreet' : 'leave.toHall');
    $('btnGoOn').hidden = !night;
    this.table(night ? sum.pl : null);
    $('fade').classList.toggle('results', night);
    const ol = $('fadeRows'); ol.textContent = '';
    const row = (key, val, cls = '') => {
      const li = document.createElement('li'), a = document.createElement('span'), b = document.createElement('span');
      li.className = cls; a.className = 'ln'; a.textContent = t(key); b.className = 'st'; b.textContent = val;
      li.append(a, b); ol.append(li);
    };
    if (sum) {
      if (sum.ph === 'shop') row('leave.paid', '−' + money(sum.paid));
      if (sum.sold) row('leave.sold', '+' + money(sum.sold));
      if (night) { row('leave.kills', String(sum.kills)); row('leave.waves', sum.waves + '/' + WAVES.length); row('leave.raid', '+' + money(sum.raid)); row('leave.coins', '+' + money(sum.coins)); }
      if (sum.lost) row('leave.lost', sum.lost + ' ' + t('tag.pcs'), 'bad');
      if (sum.left) row('leave.street', sum.left + ' ' + t('tag.pcs'), 'bad');
      if (sum.forgot) row(night || hall ? 'leave.noRoom' : 'leave.forgot', sum.forgot + ' ' + t('tag.pcs'), 'bad');
      row('leave.store', `${sum.n}/${STORE.places}`);
      row('hud.wallet', money(sum.w), 'total');
    }
    const f = $('fade');
    f.hidden = false;
    void f.offsetWidth;                      // laid out once while still clear, else the fade does not run
    f.classList.toggle('now', !!SET.reduceMotion);
    f.classList.add('on');
  }
  // one column per player, one line per number
  table(pl) {
    const T = $('fadeTable'); T.textContent = ''; T.hidden = !pl?.length;
    if (!pl) return;
    const line = (tag, cells) => { const tr = document.createElement('tr'); for (const c of cells) { const td = document.createElement(tag); td.textContent = c; tr.append(td); } T.append(tr); };
    line('th', ['', ...pl.map(p => p[0])]);
    // [text, where in the player's list]; Runners and Brutes only when there were any
    for (const [s, k] of [['res.kills', 1], ['res.fast', 8], ['res.big', 9], ['res.dealt', 2], ['res.taken', 3], ['res.used', 4], ['res.broken', 5], ['res.coins', 6], ['res.deaths', 7]])
      if (k < 8 || pl.some(p => p[k])) line('td', [t(s), ...pl.map(p => (k === 6 ? money(p[k]) : String(p[k] || 0)))]);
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
