// The mine's screen: four item slots, a prompt under the crosshair, the purse, a chalk log, the foreman's notes
// (first-time hints, switchable in Settings), the assay office ledger and the pause card.
const $ = (id) => document.getElementById(id);

export const ICONS = {
  charge: '<svg viewBox="0 0 48 48"><path d="M30 10 q6 -6 10 -2" stroke="#3a2a1c" stroke-width="2" fill="none"/><rect x="12" y="14" width="10" height="30" rx="3" transform="rotate(35 24 28)" fill="#b8402c"/><rect x="12" y="14" width="10" height="5" rx="2" transform="rotate(35 24 28)" fill="#c9a24a"/><path d="M14 33 l7 -10" stroke="#e8d6b0" stroke-width="1.4" opacity=".6"/></svg>',
  coil: '<svg viewBox="0 0 48 48"><circle cx="24" cy="26" r="16" fill="#8a6a45"/><circle cx="24" cy="26" r="12.5" fill="#7a2e22"/><circle cx="24" cy="26" r="10" fill="none" stroke="#9a4030" stroke-width="1.5"/><circle cx="24" cy="26" r="7" fill="none" stroke="#9a4030" stroke-width="1.5"/><circle cx="24" cy="26" r="3.5" fill="#c9a24a"/><path d="M10 14 q14 -12 28 0" stroke="#9aa0a6" stroke-width="2" fill="none"/><path d="M36 34 q6 4 4 10" stroke="#7a2e22" stroke-width="2.4" fill="none"/></svg>',
  det: '<svg viewBox="0 0 48 48"><rect x="10" y="24" width="28" height="18" rx="1.5" fill="#a5845c"/><rect x="9" y="22" width="30" height="4" fill="#7f6143"/><rect x="23" y="8" width="2.5" height="16" fill="#9aa0a6"/><rect x="13" y="6" width="22" height="4" rx="2" fill="#957352"/><circle cx="15" cy="23" r="1.6" fill="#c9a24a"/><circle cx="33" cy="23" r="1.6" fill="#c9a24a"/><rect x="18" y="31" width="12" height="5" fill="#c9a24a"/></svg>',
  splitter: '<svg viewBox="0 0 48 48"><rect x="8" y="26" width="32" height="12" rx="1.5" fill="#7f6143"/><rect x="7" y="36" width="34" height="3" fill="#5a4030"/><g fill="#c9a24a"><rect x="13" y="17" width="3" height="10"/><rect x="22.5" y="15" width="3" height="12"/><rect x="32" y="17" width="3" height="10"/><circle cx="14.5" cy="17" r="2.5"/><circle cx="24" cy="15" r="2.5"/><circle cx="33.5" cy="17" r="2.5"/></g><path d="M14 30 q-4 6 -10 8 M34 30 q4 6 10 8" stroke="#7a2e22" stroke-width="2" fill="none"/></svg>',
  pick: '<svg viewBox="0 0 48 48"><rect x="22" y="12" width="4" height="32" rx="1.5" fill="#957352" transform="rotate(-30 24 28)"/><path d="M6 18 Q22 4 42 14 L40 17 Q24 10 9 21 Z" fill="#5a5650" transform="rotate(-30 24 14)"/></svg>',
  lantern: '<svg viewBox="0 0 48 48"><path d="M17 8 q7 -6 14 0" stroke="#9aa0a6" stroke-width="2" fill="none"/><rect x="16" y="10" width="16" height="5" rx="1" fill="#6e6a62"/><rect x="17" y="15" width="14" height="18" rx="5" fill="#ffd27a" opacity=".85"/><path d="M24 30 q-3 -5 0 -10 q3 5 0 10" fill="#ff9a3a"/><rect x="17" y="15" width="14" height="18" rx="5" fill="none" stroke="#6e6a62" stroke-width="1.6"/><rect x="15" y="33" width="18" height="6" rx="1" fill="#6e6a62"/></svg>',
  timber: '<svg viewBox="0 0 48 48"><g transform="rotate(-20 24 24)"><rect x="6" y="14" width="36" height="6" rx="1" fill="#a5845c"/><rect x="6" y="21" width="36" height="6" rx="1" fill="#957352"/><rect x="6" y="28" width="36" height="6" rx="1" fill="#86653f"/><rect x="14" y="12" width="3" height="24" fill="#5b3a22"/><rect x="31" y="12" width="3" height="24" fill="#5b3a22"/></g></svg>',
  hands: '<svg viewBox="0 0 48 48"><path d="M14 40 q-4 -10 -3 -18 q1 -3 3 -1 l2 8 l1 -16 q1 -3 3 0 l1 13 l1 -15 q1 -3 3 0 l1 15 l1 -12 q1 -3 3 0 l0 14 l2 -6 q2 -3 3 0 q-1 10 -5 18 z" fill="none" stroke="#e8d6b0" stroke-width="2" stroke-linejoin="round"/></svg>',
};
export const ITEM_NAME = { charge: 'Plain stick', coil: 'Wire coil', det: 'Plunger box', splitter: 'Splitter', pick: 'Pick', lantern: 'Lantern', timber: 'Timber' };

// ---- the foreman's notes ----
export const NOTES = {
  welcome: ['The No. 3 tunnel', 'The workbench is on your left: plain sticks of dynamite are free there. The assay office on the right buys every piece of ore and sells wire and tools. The tunnel is straight ahead.'],
  bench: ['The workbench', 'Press <kbd>E</kbd> to open the bench and put a charge together. A plain stick costs nothing; it is weak, so use several together.'],
  assembly: ['Putting a charge together', 'Click a part of the charge, or its name on the left, and a drawer of parts slides out. A better part is stocked once for money, then each charge costs a little. Drag to turn the table.'],
  slots: ['Your pockets', '<kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> hold one thing each, <kbd>4</kbd> is empty hands. <kbd>G</kbd> puts down what you hold, <kbd>Q</kbd> picks a placed thing back up.'],
  charge: ['Setting a charge', 'Walk up to the rock and click to set the stick in a drill hole. Ore shows in the rock as coloured flecks: black coal, rust-red iron, green copper, grey silver, yellow gold.'],
  det: ['The plunger box', 'Click the floor to set it down, well back from the charges and round a corner if you can. <kbd>E</kbd> on it pushes the handle and fires everything wired to it.'],
  coil: ['Laying wire', 'Click a charge to clip the wire on, then walk: it unrolls behind you. Click the next charge to chain it, click the plunger box to finish. <kbd>Right-click</kbd> drops the end where you stand.'],
  wireEnd: ['Out of wire', 'The end lies on the floor. Hold a fresh coil, click the loose end and the new wire is spliced on; carry on from there.'],
  reel: ['Wire is not for ever', 'Look at any wire and press <kbd>E</kbd> to reel it back onto your coil. Then lay it again where you want it.'],
  splitter: ['The splitter', 'Set it on the floor and run a wire into it. Two more wires can leave it: everything on them fires together.'],
  fire: ['Ready to fire', 'Your charges are wired to a plunger box. Stand well back, and keep out of the line of the tunnel. Then <kbd>E</kbd> on the box.'],
  cut: ['A wire was cut', 'A blast cuts any wire lying close to it. Splice on to the loose end, or reel it in and lay a new one.'],
  ore: ['Ore on the floor', 'With empty hands (<kbd>4</kbd>) press <kbd>E</kbd> to carry a piece. Click throws it, <kbd>E</kbd> on the cart drops it in the tub.'],
  pick: ['The pick', 'Swing at a vein (the coloured flecks) to knock pieces loose. Plain rock is too hard for a pick: blast it.'],
  cart: ['The ore cart', 'With empty hands, <kbd>E</kbd> on the cart takes its handle; <kbd>W</kbd> and <kbd>S</kbd> roll it, <kbd>E</kbd> lets go. With a charge in hand, <kbd>E</kbd> on its rack stores it there (6 fit).'],
  sell: ['The assay office', 'Carry ore here and press <kbd>E</kbd>, or roll a full cart to the end of the track by the counter and sell the whole load.'],
  hard: ['Hard rock', 'The deeper rock is harder. Set several sticks close together on one wire: their blasts add up.'],
  knock: ['Too close', 'The blast knocked you down. Lay a longer wire and fire from further back.'],
  dark: ['Into the dark', 'Your cap lamp lights a few yards. A lantern lights far more: hold one and click a wall to hang it.'],
  roof: ['Mind the roof', 'Every blast loads the roof over you; the gauge under the place name shows how it is. Where the tunnel has no timbering, the roof can give way. Buy timber at the office and raise a support set.'],
  collapse: ['The roof is going!', 'A countdown has started. Run up, get timber, and raise all four pieces of a support set in that part before it ends: two posts, the cap and the lagging. If it comes down, the tunnel fills with rock again.'],
  timber: ['Raising a support set', 'Click the tunnel floor where the set should stand: it is laid across the way you face. Each click raises the next timber: two posts, the cap, then the lagging. One timber bundle has four pieces.'],
  fell: ['The roof came down', 'That part is full of fallen rock now, harder than before and with only stone and coal in it. Blast through again, and shore it up this time.'],
  find: ['A rare find!', 'The old mountain hides more than ore: gems, fossils, lost miners’ things. Carry it to the office: it sells high, and the first one sold makes the assayer trust you with his best parts.'],
  licence: ['The best parts', 'The assayer will now stock the best parts at the bench: 60 % dynamite, waterproof fuse, bundles of six, and copper pipe (that one comes on the wagon from the next town).'],
  great: ['The mountain shot', 'The office will sell you a crate of fifty sticks. Set it at least 25 m into the tunnel, wire it to a plunger box far out in the yard, and the whole face of Hollow Peak comes down. That is the end of the claim.'],
  crew: ['A crew', 'Others can work this claim with you: Esc, then the Crew tab. Open the claim and send them the code. The purse is shared.'],
  wagon: ['On the wagon', 'Copper comes from the next town on the horse wagon. It is paid for; when it rolls into the yard the bench is stocked.'],
  nail: ['Nailing', 'Watch the bar: strike (click) when the hammer is over the green. Three good strikes nail a board.'],
  loan: ['Credit', 'The loan is repaid from your sales: three dimes of every dollar you earn go to the office until it is cleared.'],
  jobs: ['Short of money?', 'The office has carpentry work in the yard. Take a job, carry boards from the pile and nail them down: a fixed fee when it is done.'],
  shop: ['Buying', 'Bought things go into a free slot. With no free slot they wait on the counter for you.'],
};

export class MineUI {
  constructor(sound) {
    this.sound = sound;
    this.settings = Object.assign({ hints: true, vol: 0.8, sens: 1, fov: 75, shadows: true }, readJSON('rs-mine-settings'));
    this.seen = readJSON('rs-mine-notes') || {};
    this.noteQ = [];
    this.notes = [];
    this.logT = [];
    this.storeOpen = false; this.menuOpen = false;
  }
  saveSettings() { try { localStorage.setItem('rs-mine-settings', JSON.stringify(this.settings)); } catch { /* private mode */ } }

  // ---- slots ----
  renderSlots(inv, active) {
    const el = $('slots');
    let h = '';
    for (let i = 0; i < 4; i++) {
      const it = i < 3 ? inv[i] : null;
      const ic = i === 3 ? ICONS.hands : it ? ICONS[it.t] : '';
      const n = it?.t === 'coil' ? `${it.m.toFixed(it.m < 10 ? 1 : 0)} m` : it?.t === 'timber' ? `×${it.n}` : '';
      const lbl = i === 3 ? 'Empty hands' : it ? (it.t === 'coil' ? `Wire coil · ${it.m.toFixed(1)} m` : (it.name || ITEM_NAME[it.t])) : 'Empty';
      h += `<div class="slot${i === active ? ' on' : ''}${i === 3 ? ' hands' : ''}"><span class="k">${i + 1}</span>${ic}<span class="n">${n}</span><span class="lbl">${lbl}</span></div>`;
    }
    el.innerHTML = h;
  }

  prompt(html) {
    const el = $('prompt');
    if (!html) { el.classList.add('hidden'); $('cross').classList.remove('on'); return; }
    if (el.innerHTML !== html) el.innerHTML = html;
    el.classList.remove('hidden');
    $('cross').classList.add('on');
  }
  wireMeter(m) {
    const el = $('wireMeter');
    if (m == null) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    el.querySelector('b').textContent = m.toFixed(1) + ' m';
    el.classList.toggle('low', m < 3);
  }
  money(v, bump) {
    $('money').textContent = '$' + Math.floor(v).toLocaleString('en-US');
    $('storeMoney').textContent = '$' + Math.floor(v).toLocaleString('en-US');
    if (bump) { const p = $('purse'); p.classList.remove('bump'); void p.offsetWidth; p.classList.add('bump'); }
  }
  where(name, sub) { $('whereName').textContent = name; $('whereSub').textContent = sub || ''; }

  log(text, kind = '') {
    const el = $('log');
    const d = document.createElement('div');
    d.className = kind; d.textContent = text;
    el.appendChild(d);
    while (el.children.length > 5) el.firstChild.remove();
    setTimeout(() => { d.style.opacity = '0'; setTimeout(() => d.remove(), 1000); }, 5000);
  }

  // ---- notes: each one once, if the notes are on ----
  note(key) {
    if (!this.settings.hints || this.seen[key] || !NOTES[key]) return;
    if (this.noteQ.includes(key) || this.notes.some(n => n.key === key)) return;
    this.noteQ.push(key);
  }
  updateNotes(dt) {
    for (const n of this.notes) n.t -= dt;
    for (const n of this.notes.filter(n => n.t <= 0)) this.closeNote(n);
    if (this.noteQ.length && this.notes.length < 2) {
      const key = this.noteQ.shift();
      if (!this.settings.hints) { this.noteQ = []; return; }
      const [title, text] = NOTES[key];
      const el = document.createElement('div');
      el.className = 'note';
      el.innerHTML = `<h4>${title}</h4><p>${text}</p><span class="sig">— the foreman</span>`;
      $('notes').appendChild(el);
      const n = { key, el, t: 12 + text.length / 30 };
      this.notes.push(n);
      this.seen[key] = 1;
      try { localStorage.setItem('rs-mine-notes', JSON.stringify(this.seen)); } catch { /* private mode */ }
      this.sound.paper();
    }
  }
  closeNote(n) {
    this.notes = this.notes.filter(x => x !== n);
    n.el.classList.add('out');
    setTimeout(() => n.el.remove(), 400);
  }
  clearNotes() { this.noteQ = []; for (const n of [...this.notes]) this.closeNote(n); }

  // ---- the pause card ----
  bindMenu(h) {
    const S = this.settings;
    const tabs = document.querySelectorAll('#menu .tabs button');
    tabs.forEach(b => b.onclick = () => {
      tabs.forEach(x => x.classList.toggle('on', x === b));
      document.querySelectorAll('#menu .tab').forEach(t => t.classList.toggle('hidden', t.dataset.tab !== b.dataset.tab));
    });
    $('mResume').onclick = h.resume;
    $('mSave').onclick = () => { h.save(); this.log('SAVED', 'good'); };
    $('mNew').onclick = () => $('mConfirm').classList.remove('hidden');
    $('mConfirmNo').onclick = () => $('mConfirm').classList.add('hidden');
    $('mConfirmYes').onclick = h.restart;
    const hints = $('sHints'); hints.checked = S.hints;
    hints.onchange = () => { S.hints = hints.checked; if (!S.hints) this.clearNotes(); this.saveSettings(); };
    $('sHintsReset').onclick = () => { this.seen = {}; try { localStorage.removeItem('rs-mine-notes'); } catch { /* */ } S.hints = true; hints.checked = true; this.saveSettings(); this.log('THE FOREMAN WILL EXPLAIN IT ALL AGAIN', 'good'); };
    const vol = $('sVol'); vol.value = S.vol; vol.oninput = () => { S.vol = +vol.value; h.apply(); this.saveSettings(); };
    const sens = $('sSens'); sens.value = S.sens; sens.oninput = () => { S.sens = +sens.value; this.saveSettings(); };
    const fov = $('sFov'); fov.value = S.fov; fov.oninput = () => { S.fov = +fov.value; h.apply(); this.saveSettings(); };
    const sh = $('sShadows'); sh.checked = S.shadows; sh.onchange = () => { S.shadows = sh.checked; h.apply(); this.saveSettings(); };
    // the whole row toggles its switch
    document.querySelectorAll('#menu .row .sw').forEach(sw => sw.onclick = (e) => { e.preventDefault(); const i = sw.previousElementSibling; i.checked = !i.checked; i.onchange(); });
  }
  showMenu(on) {
    this.menuOpen = on;
    $('menu').classList.toggle('hidden', !on);
    if (!on) $('mConfirm').classList.add('hidden');
  }

  // ---- the assay office ----
  // st: { money, carried: {name, price} | null, cart: { n, value, near } , items: [{ key, name, sub, cost, icon }] }
  renderStore(st, h) {
    let s = '';
    if (st.carried) s += `<div class="sellrow"><div><b>${st.carried.name}</b><small>the piece in your hands</small></div><button class="pbtn" id="sellHand">Sell · $${st.carried.price}</button></div>`;
    if (st.cart.near) {
      s += st.cart.n
        ? `<div class="sellrow"><div><b>The cart's load</b><small>${st.cart.n} pieces${st.cart.stone ? `, ${st.cart.stone} of them plain stone (tipped out free)` : ''}</small></div><button class="pbtn" id="sellCart">Sell · $${st.cart.value}</button></div>`
        : `<div class="sellrow"><div><b>The cart is empty</b><small>fill it in the tunnel and roll it back here</small></div></div>`;
    } else s += `<div class="sellrow"><div><b>No cart at the counter</b><small>roll it to the end of the track by the office to sell its load</small></div></div>`;
    $('sellBox').innerHTML = s;
    $('priceTable').innerHTML = st.prices.map(p => `<tr class="${p.known ? '' : 'dim'}"><td>${p.known ? p.name : '— not yet found —'}</td><td>$${p.price} a piece</td></tr>`).join('');
    $('buyList').innerHTML = st.items.map(it => `<div class="buyrow">${it.icon}<div><b>${it.name}</b><small>${it.sub}</small></div><span class="cost">$${it.cost}</span><button class="pbtn" data-buy="${it.key}" ${st.money < it.cost ? 'disabled' : ''}>Buy</button></div>`).join('');
    if ($('sellHand')) $('sellHand').onclick = h.sellHand;
    if ($('sellCart')) $('sellCart').onclick = h.sellCart;
    document.querySelectorAll('[data-buy]').forEach(b => b.onclick = () => h.buy(b.dataset.buy));
    $('buyNote').textContent = st.note || '';
    // work in the yard
    const jb = st.job;
    $('jobBox').innerHTML = jb
      ? `<div class="sellrow"><div><b>${jb.name}</b><small>${jb.left} of ${jb.boards} boards still to lay and nail · pays $${jb.pay}</small></div><button class="pbtn" id="jobQuit">Give it up</button></div>`
      : st.jobs.map(j => `<div class="sellrow"><div><b>${j.name}</b><small>${j.sub} · pays $${j.pay}</small></div><button class="pbtn" data-job="${j.id}">Take it</button></div>`).join('');
    document.querySelectorAll('[data-job]').forEach(b => b.onclick = () => h.job(b.dataset.job));
    if ($('jobQuit')) $('jobQuit').onclick = () => h.job(null);
    // credit
    $('loanBox').innerHTML = st.debt > 0
      ? `<div class="sellrow"><div><b>You owe $${Math.ceil(st.debt)}</b><small>three dimes of every dollar you earn go to the office until it is paid</small></div><button class="pbtn" id="loanPay" ${st.money < 1 ? 'disabled' : ''}>Pay $${Math.min(Math.floor(st.money), Math.ceil(st.debt))}</button></div>`
      : [200, 500].map(v => `<div class="sellrow"><div><b>Borrow $${v}</b><small>pay back $${Math.round(v * 1.1)} · 30% of each sale until clear</small></div><button class="pbtn" data-loan="${v}">Sign</button></div>`).join('');
    document.querySelectorAll('[data-loan]').forEach(b => b.onclick = () => h.loan(+b.dataset.loan));
    if ($('loanPay')) $('loanPay').onclick = () => h.pay();
  }
  debt(v) { const d = $('debt'); d.classList.toggle('hidden', !(v > 0)); d.textContent = v > 0 ? `owes $${Math.ceil(v)}` : ''; }
  showStore(on) { this.storeOpen = on; $('store').classList.toggle('hidden', !on); }
}

function readJSON(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } }
