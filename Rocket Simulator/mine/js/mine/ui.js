// The mine's screen: four item slots, a prompt under the crosshair, the purse, a chalk log, the foreman's lines and
// the shift slip (the first shift), the assay office ledger and the pause card with the foreman's notebook.
const $ = (id) => document.getElementById(id);

export const ICONS = {
  charge: '<svg viewBox="0 0 48 48"><path d="M30 10 q6 -6 10 -2" stroke="#3a2a1c" stroke-width="2" fill="none"/><rect x="12" y="14" width="10" height="30" rx="3" transform="rotate(35 24 28)" fill="#b8402c"/><rect x="12" y="14" width="10" height="5" rx="2" transform="rotate(35 24 28)" fill="#c9a24a"/><path d="M14 33 l7 -10" stroke="#e8d6b0" stroke-width="1.4" opacity=".6"/></svg>',
  coil: '<svg viewBox="0 0 48 48"><circle cx="24" cy="26" r="16" fill="#8a6a45"/><circle cx="24" cy="26" r="12.5" fill="#7a2e22"/><circle cx="24" cy="26" r="10" fill="none" stroke="#9a4030" stroke-width="1.5"/><circle cx="24" cy="26" r="7" fill="none" stroke="#9a4030" stroke-width="1.5"/><circle cx="24" cy="26" r="3.5" fill="#c9a24a"/><path d="M10 14 q14 -12 28 0" stroke="#9aa0a6" stroke-width="2" fill="none"/><path d="M36 34 q6 4 4 10" stroke="#7a2e22" stroke-width="2.4" fill="none"/></svg>',
  det: '<svg viewBox="0 0 48 48"><rect x="10" y="24" width="28" height="18" rx="1.5" fill="#a5845c"/><rect x="9" y="22" width="30" height="4" fill="#7f6143"/><rect x="23" y="8" width="2.5" height="16" fill="#9aa0a6"/><rect x="13" y="6" width="22" height="4" rx="2" fill="#957352"/><circle cx="15" cy="23" r="1.6" fill="#c9a24a"/><circle cx="33" cy="23" r="1.6" fill="#c9a24a"/><rect x="18" y="31" width="12" height="5" fill="#c9a24a"/></svg>',
  splitter: '<svg viewBox="0 0 48 48"><rect x="8" y="26" width="32" height="12" rx="1.5" fill="#7f6143"/><rect x="7" y="36" width="34" height="3" fill="#5a4030"/><g fill="#c9a24a"><rect x="13" y="17" width="3" height="10"/><rect x="22.5" y="15" width="3" height="12"/><rect x="32" y="17" width="3" height="10"/><circle cx="14.5" cy="17" r="2.5"/><circle cx="24" cy="15" r="2.5"/><circle cx="33.5" cy="17" r="2.5"/></g><path d="M14 30 q-4 6 -10 8 M34 30 q4 6 10 8" stroke="#7a2e22" stroke-width="2" fill="none"/></svg>',
  bucket: '<svg viewBox="0 0 48 48"><path d="M10 20 Q24 4 38 20" stroke="#6e6a62" stroke-width="2.2" fill="none"/><path d="M11 20 L15 42 Q24 45 33 42 L37 20 Z" fill="#8d8a84"/><path d="M11 20 L15 42 Q24 45 33 42 L37 20 Z" fill="none" stroke="#4a4640" stroke-width="1.5"/><ellipse cx="24" cy="20" rx="13" ry="3.4" fill="#3a3632"/><path d="M13 27 H35 M14 35 H34" stroke="#6e6a62" stroke-width="1.2"/><circle cx="19" cy="18.5" r="3" fill="#3f8a62"/><circle cx="26" cy="17.5" r="3.4" fill="#55504a"/><circle cx="31" cy="19" r="2.4" fill="#c9a24a"/></svg>',
  lantern: '<svg viewBox="0 0 48 48"><path d="M17 8 q7 -6 14 0" stroke="#9aa0a6" stroke-width="2" fill="none"/><rect x="16" y="10" width="16" height="5" rx="1" fill="#6e6a62"/><rect x="17" y="15" width="14" height="18" rx="5" fill="#ffd27a" opacity=".85"/><path d="M24 30 q-3 -5 0 -10 q3 5 0 10" fill="#ff9a3a"/><rect x="17" y="15" width="14" height="18" rx="5" fill="none" stroke="#6e6a62" stroke-width="1.6"/><rect x="15" y="33" width="18" height="6" rx="1" fill="#6e6a62"/></svg>',
  timber: '<svg viewBox="0 0 48 48"><g transform="rotate(-20 24 24)"><rect x="6" y="14" width="36" height="6" rx="1" fill="#a5845c"/><rect x="6" y="21" width="36" height="6" rx="1" fill="#957352"/><rect x="6" y="28" width="36" height="6" rx="1" fill="#86653f"/><rect x="14" y="12" width="3" height="24" fill="#5b3a22"/><rect x="31" y="12" width="3" height="24" fill="#5b3a22"/></g></svg>',
  hands: '<svg viewBox="0 0 48 48"><path d="M14 40 q-4 -10 -3 -18 q1 -3 3 -1 l2 8 l1 -16 q1 -3 3 0 l1 13 l1 -15 q1 -3 3 0 l1 15 l1 -12 q1 -3 3 0 l0 14 l2 -6 q2 -3 3 0 q-1 10 -5 18 z" fill="none" stroke="#e8d6b0" stroke-width="2" stroke-linejoin="round"/></svg>',
};
export const ITEM_NAME = { charge: 'Plain stick', coil: 'Wire coil', det: 'Plunger box', splitter: 'Splitter', bucket: 'Ore bucket', lantern: 'Lantern', timber: 'Timber' };

// ---- the foreman's notebook (in the pause card; nothing pops up while you work) ----
export const NOTES = {
  welcome: ['The No. 3 tunnel', 'The workbench is on your left: plain sticks of dynamite are free there. The assay office on the right buys every piece of ore and sells wire, buckets and timber. The tunnel is straight ahead.'],
  bench: ['The workbench', 'Press <kbd>E</kbd> to open the bench and put a charge together. A plain stick costs nothing; it is weak, so use several together.'],
  assembly: ['Putting a charge together', 'Click a part of the charge, or its name on the left, and a drawer of parts slides out. A better part is stocked once for money, then each charge costs a little. Drag to turn the table.'],
  slots: ['Your pockets', '<kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> hold one thing each, <kbd>4</kbd> is empty hands. <kbd>G</kbd> puts down what you hold, <kbd>Q</kbd> picks a placed thing back up.'],
  charge: ['Setting a charge', 'Walk up to the rock and click to set the stick in a drill hole. Ore shows in the rock as coloured flecks: black coal, rust-red iron, green copper, grey silver, yellow gold.'],
  det: ['The plunger box', 'Click the floor to set it down, well back from the charges and round a corner if you can. <kbd>E</kbd> on it pushes the handle and fires everything wired to it.'],
  coil: ['Laying wire', 'Click a charge to clip the wire on, then walk: it unrolls behind you. Look at the next charge or the plunger box: a dashed line shows the way, green if the coil reaches, red if not. Click to connect. <kbd>Right-click</kbd> drops the end where you stand.'],
  wireEnd: ['Out of wire', 'The end lies on the floor. Hold a fresh coil, click the loose end and the new wire is spliced on; carry on from there.'],
  reel: ['Wire is not for ever', 'Look at any wire and press <kbd>E</kbd> to reel it back onto your coil. Then lay it again where you want it.'],
  splitter: ['The splitter', 'Set it on the floor and run a wire into it. Two more wires can leave it: everything on them fires together.'],
  fire: ['Ready to fire', 'Your charges are wired to a plunger box. Look at any part of the circuit: it glows, and a brass tag shows each charge’s turn. Stand well back, out of the line of the tunnel, then <kbd>E</kbd> on the box.'],
  timing: ['The timing dial', 'Look at a plunger box and press <kbd>R</kbd> (or right-click) to turn its dial: all together, or a ripple, one charge after another a quarter or half a second apart.'],
  cut: ['A wire was cut', 'A blast cuts any wire lying close to it. Splice on to the loose end, or reel it in and lay a new one.'],
  ore: ['Ore on the floor', 'With empty hands (<kbd>4</kbd>) press <kbd>E</kbd> to carry a piece. Click throws it, <kbd>E</kbd> on the cart drops it in the tub.'],
  bucket: ['The ore bucket', 'Hold it and press <kbd>E</kbd> (or click) on ore to scoop it in: five pieces fit. <kbd>E</kbd> on the cart tips it into the tub, the office buys the lot at once, and <kbd>G</kbd> tips it out on the floor. Stone does not go in: carry that by hand.'],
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
  great: ['The mountain shot', 'Once the claim has earned $4,000, the office will sell you a crate of fifty sticks. Set it at least 25 m into the tunnel, wire it to a plunger box far out in the yard, and the whole face of Hollow Peak comes down. That is the end of the claim.'],
  crew: ['A crew', 'Others can work this claim with you: Esc, then the Crew tab. Open the claim and send them the code. The purse is shared.'],
  wagon: ['On the wagon', 'Copper comes from the next town on the horse wagon. It is paid for; when it rolls into the yard the bench is stocked.'],
  nail: ['Nailing', 'Each board takes two nails, one over each joist. Hold the mouse button to raise the hammer and let go to strike. Start every nail with a light tap to set it: a full swing on a loose nail bends it. Then drive it home with full swings, but do not hold too long: the arm tires and the hammer glances off.'],
  loan: ['Credit', 'The loan is repaid from your sales: three dimes of every dollar you earn go to the office until it is cleared.'],
  jobs: ['Short of money?', 'The office has carpentry work in the yard. Take a job, carry boards from the pile and nail them down: a small fee when it is done. After a job the office has no more work for about five minutes.'],
  shop: ['Buying', 'Bought things go into a free slot. With every slot full the office will not sell: put something down first (<kbd>G</kbd>).'],
};

// the notebook's order: the work from the first stick to the end of the claim
const NOTEBOOK = ['welcome', 'slots', 'bench', 'assembly', 'charge', 'det', 'coil', 'fire', 'timing', 'splitter', 'reel', 'wireEnd', 'cut', 'hard', 'knock',
  'ore', 'bucket', 'cart', 'sell', 'shop', 'dark', 'roof', 'timber', 'collapse', 'fell', 'find', 'licence', 'wagon', 'jobs', 'nail', 'loan', 'crew', 'great'];

// the settings and their first values
export const SETTINGS0 = {
  sens: 1,
  vol: 0.7, vBlast: 0.7, vFx: 0.8, vAmb: 0.6, vMusic: 0.5, vWind: 0.4, music: 'some', ring: true,
  quality: 'high', view: 'far', res: 1, shadowQ: 'high', lamps: 6, fxq: 'full', fov: 75, shake: 'full', aa: true,
};
// the picture presets (each sets these; touching one of them by hand makes the quality your own)
export const PRESETS = {
  low: { view: 'near', res: 0.7, shadowQ: 'off', lamps: 3, fxq: 'light', aa: false },
  medium: { view: 'mid', res: 0.85, shadowQ: 'low', lamps: 6, fxq: 'full', aa: false },
  high: { view: 'far', res: 1, shadowQ: 'high', lamps: 6, fxq: 'full', aa: true },
  ultra: { view: 'far', res: 1, shadowQ: 'ultra', lamps: 8, fxq: 'full', aa: true },
};
export function matchPreset(s) {
  for (const [k, p] of Object.entries(PRESETS)) if (Object.entries(p).every(([key, v]) => s[key] === v)) return k;
  return 'custom';
}

export class MineUI {
  constructor(sound) {
    this.sound = sound;
    const saved = readJSON('rs-mine-settings') || {};
    this.settings = Object.assign({}, SETTINGS0, saved);
    // older saves had one volume and a shadows switch
    if (saved.shadows === false && !saved.shadowQ) this.settings.shadowQ = 'off';
    delete this.settings.shadows; delete this.settings.hints;
    this.settings.quality = matchPreset(this.settings);
    this.logT = [];
    this.sayT = 0;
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
      const nb = it?.t === 'bucket' ? (it.b || []).length : 0;
      const n = it?.t === 'coil' ? `${it.m.toFixed(it.m < 10 ? 1 : 0)} m` : it?.t === 'timber' ? `×${it.n}` : it?.t === 'bucket' ? `${nb}/5` : '';
      const lbl = i === 3 ? 'Empty hands' : it ? (it.t === 'coil' ? `Wire coil · ${it.m.toFixed(1)} m` : it.t === 'bucket' ? `Ore bucket · ${nb ? nb + ' of 5' : 'empty'}` : (it.name || ITEM_NAME[it.t])) : 'Empty';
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
    if (bump) for (const id of ['purse', 'lgPurse']) { const p = $(id); p.classList.remove('bump'); void p.offsetWidth; p.classList.add('bump'); }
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

  // ---- the foreman speaks (a line at the foot of the screen, like a film's words) ----
  say(who, text) {
    const el = $('say');
    if (!text) { el.classList.add('hidden'); this.sayT = 0; return; }
    el.innerHTML = `<b>${who}</b><span>${text}</span>`;
    el.classList.remove('hidden', 'out', 'in'); void el.offsetWidth; el.classList.add('in');
    this.sayT = 4 + text.replace(/<[^>]+>/g, '').length / 16;
  }
  // the shift slip: the one job at hand (null hides it)
  task(step, of, text) {
    const el = $('task');
    if (text == null) { el.classList.add('hidden'); return; }
    const same = el.dataset.t === text;
    el.dataset.t = text;
    el.innerHTML = `<small>First shift · ${step} of ${of}</small><b>${text}</b>`;
    el.classList.remove('hidden');
    if (!same) { el.classList.remove('fresh'); void el.offsetWidth; el.classList.add('fresh'); }
  }
  tick(dt) {
    if (this.sayT > 0 && (this.sayT -= dt) <= 0) $('say').classList.add('out');
  }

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
    // the foreman's notebook: every note, to read when you like
    $('notebook').innerHTML = NOTEBOOK.map(k => NOTES[k] ? `<article><h4>${NOTES[k][0]}</h4><p>${NOTES[k][1]}</p></article>` : '').join('');
    // sliders, each with its value written beside it
    const pct = (v) => Math.round(v * 100) + ' %';
    const sliders = [['sVol', 'oVol', 'vol', pct], ['sBlast', 'oBlast', 'vBlast', pct], ['sFx', 'oFx', 'vFx', pct], ['sAmb', 'oAmb', 'vAmb', pct], ['sWind', 'oWind', 'vWind', pct], ['sMusic', 'oMusic', 'vMusic', pct],
      ['sRes', 'oRes', 'res', pct], ['sFov', 'oFov', 'fov', (v) => v + '°'], ['sSens', 'oSens', 'sens', (v) => '×' + (+v).toFixed(2)]];
    for (const [id, , key] of sliders) {
      const el = $(id);
      if (!el) continue;     // an older index.html without this slider must not stop the game
      el.oninput =() => { S[key] = +el.value; this.settingChanged(key, h); };
    }
    // switches
    for (const [id, key] of [['sRing', 'ring'], ['sAA', 'aa']]) {
      const el = $(id);
      el.onchange = () => { S[key] = el.checked; this.settingChanged(key, h); if (key === 'aa') this.log('SMOOTH EDGES CHANGE AFTER A RELOAD'); };
    }
    // strips of buttons
    document.querySelectorAll('#menu .seg').forEach(seg => {
      const key = seg.dataset.key;
      seg.querySelectorAll('button').forEach(b => b.onclick = (e) => {
        e.preventDefault();
        const v = key === 'lamps' ? +b.dataset.v : b.dataset.v;
        if (key === 'quality') { const aa = S.aa; Object.assign(S, PRESETS[v]); S.quality = v; if (S.aa !== aa) this.log('SMOOTH EDGES CHANGE AFTER A RELOAD'); this.settingChanged('quality', h); return; }
        S[key] = v; this.settingChanged(key, h);
      });
    });
    this.showSettings = () => {
      for (const [id, out, key, fmt] of sliders) { if (!$(id)) continue; $(id).value = S[key]; $(out).textContent = fmt(S[key]); }
      $('sRing').checked = S.ring; $('sAA').checked = S.aa;
      document.querySelectorAll('#menu .seg').forEach(seg => seg.querySelectorAll('button').forEach(b => b.classList.toggle('on', String(S[seg.dataset.key]) === b.dataset.v)));
      $('qCustom').classList.toggle('hidden', S.quality !== 'custom');
    };
    this.showSettings();
    // the whole row toggles its switch
    document.querySelectorAll('#menu .row .sw').forEach(sw => sw.onclick = (e) => { e.preventDefault(); const i = sw.previousElementSibling; i.checked = !i.checked; i.onchange(); });
  }
  // one setting was changed by hand: a picture setting makes the quality your own unless it matches a preset
  settingChanged(key, h) {
    const S = this.settings;
    if (key !== 'quality' && Object.hasOwn(PRESETS.high, key)) S.quality = matchPreset(S);
    this.showSettings();
    h.apply();
    this.saveSettings();
    const slider = ['vol', 'vBlast', 'vFx', 'vAmb', 'vWind', 'vMusic', 'res', 'fov', 'sens'].includes(key);
    if (!slider && this.sound?.clack) this.sound.clack(0.4);
  }
  showMenu(on) {
    this.menuOpen = on;
    $('menu').classList.toggle('hidden', !on);
    if (!on) $('mConfirm').classList.add('hidden');
  }

  // ---- the assay office ----
  // st: { money, debt, carried, cart, prices, items, note, free, jobs, job }; h: what the buttons do
  renderStore(st, h) {
    const stamp = (kind, key) => this.lastAct && this.lastAct.kind === kind && this.lastAct.key === key && performance.now() - this.lastAct.t < 900 ? ' stamped' : '';
    const act = (kind, key, fn) => () => { this.lastAct = { kind, key, t: performance.now() }; fn(); };
    // ---- we buy: what you carry, the cart ----
    let s = '';
    if (st.carried) {
      const c = st.carried;
      s += `<div class="sellcard${stamp('sell', 'hand')}">${oreSwatch(c.col, c.find)}<div class="sc-t"><b>${esc(c.name)}</b><small>the piece in your hands</small></div>
        <button class="stampbtn${c.price ? '' : ' plain'}" id="sellHand">${c.price ? `Sell <em>$${c.price}</em>` : 'Hand it over'}</button><i class="paid">${c.price ? 'Paid' : 'Tossed'}</i></div>`;
    }
    if (st.bucket) {
      const k = st.bucket;
      s += `<div class="sellcard${stamp('sell', 'bucket')}">${BUCKET_SVG}<div class="sc-t"><b>Your ore bucket</b><small>${k.n} ${k.n === 1 ? 'piece' : 'pieces'} · ${esc(k.what)}</small><span class="fillbar"><i style="width:${k.n * 20}%"></i></span></div>
        <button class="stampbtn" id="sellBucket">Sell <em>$${k.value}</em></button><i class="paid">Paid</i></div>`;
    }
    if (st.cart.near) {
      const n = st.cart.n, fill = Math.min(1, n / 48);
      s += n
        ? `<div class="sellcard cartcard${stamp('sell', 'cart')}">${CART_SVG}<div class="sc-t"><b>The cart's load</b><small>${n} ${n === 1 ? 'piece' : 'pieces'}${st.cart.stone ? ` · ${st.cart.stone} plain stone, tipped out free` : ''}</small><span class="fillbar"><i style="width:${(fill * 100).toFixed(0)}%"></i></span></div>
          <button class="stampbtn" id="sellCart">Sell <em>$${st.cart.value}</em></button><i class="paid">Paid</i></div>`
        : `<div class="sellcard dim">${CART_SVG}<div class="sc-t"><b>The cart is empty</b><small>fill it in the tunnel and roll it back here</small></div></div>`;
    } else s += `<div class="sellcard dim">${CART_SVG}<div class="sc-t"><b>No cart at the counter</b><small>roll it down the track to the buffer by the office</small></div></div>`;
    if (!st.carried && !st.bucket) s += `<p class="sc-hint">Carry a piece in with empty hands (<kbd>4</kbd>, then <kbd>E</kbd> on the ore), bring a full bucket, or roll the cart down.</p>`;
    $('sellBox').innerHTML = s;
    $('priceTable').innerHTML = st.prices.map(p => `<div class="pr${p.known ? '' : ' unknown'}${p.find ? ' find' : ''}">${oreSwatch(p.known ? p.col : null, p.find, true)}<span>${p.known ? esc(p.name) : p.find ? 'a curiosity · not yet found' : 'not yet found'}</span><b>$${p.price}</b></div>`).join('');
    // ---- we sell: cards ----
    $('pocketLine').textContent = st.free ? `${st.free} free ${st.free === 1 ? 'pocket' : 'pockets'} · click a card to buy` : 'your pockets are full: put something down first';
    $('buyList').innerHTML = st.items.map(it => {
      const poor = st.money < it.cost, full = !st.free;
      const why = full ? 'pockets full' : poor ? `need $${it.cost - Math.floor(st.money)} more` : '';
      return `<button class="buycard${poor ? ' poor' : ''}${full ? ' full' : ''}${it.great ? ' great' : ''}${stamp('buy', it.key)}" data-buy="${it.key}" ${poor || full ? 'aria-disabled="true"' : ''}>
        <span class="bc-ico">${it.icon}</span><b>${esc(it.name)}</b><small>${esc(it.sub)}</small>
        <span class="tag">$${it.cost}</span>${it.have ? `<span class="have">you have ${it.have}</span>` : ''}${why ? `<span class="why">${why}</span>` : ''}<i class="paid">Paid</i></button>`;
    }).join('');
    if ($('sellHand')) $('sellHand').onclick = act('sell', 'hand', h.sellHand);
    if ($('sellCart')) $('sellCart').onclick = act('sell', 'cart', h.sellCart);
    if ($('sellBucket')) $('sellBucket').onclick = act('sell', 'bucket', h.sellBucket);
    document.querySelectorAll('[data-buy]').forEach(b => b.onclick = () => {
      if (b.getAttribute('aria-disabled')) { b.classList.remove('nope'); void b.offsetWidth; b.classList.add('nope'); this.sound?.deny?.(); return; }
      act('buy', b.dataset.buy, () => h.buy(b.dataset.buy))();
    });
    $('buyNote').textContent = st.note || '';
    // ---- yard work: notices pinned on the board ----
    const jb = st.job;
    $('jobBox').innerHTML = jb
      ? `<div class="notice taken"><i class="pin"></i><b>${esc(jb.name)}</b><small>${jb.left} of ${jb.boards} boards still to lay and nail</small><span class="pay">$${jb.pay} when done</span>
          <span class="boards">${'▮'.repeat(jb.boards - jb.left)}${'▯'.repeat(jb.left)}</span><button class="pbtn small ghost" id="jobQuit">Give it up</button></div>`
      : st.jobCd > 0
        ? `<div class="notice note rest"><b>No work on the board</b><small>The yard is done for now. The office pins new work up after a spell in the mine.</small><span class="pay">back in ${clock(st.jobCd)}</span></div>`
        : st.jobs.map(j => `<div class="notice"><i class="pin"></i><b>${esc(j.name)}</b><small>${esc(j.sub)}</small><span class="pay">$${j.pay}</span><button class="pbtn small" data-job="${j.id}">Take the job</button></div>`).join('');
    document.querySelectorAll('[data-job]').forEach(b => b.onclick = () => h.job(b.dataset.job));
    if ($('jobQuit')) $('jobQuit').onclick = () => h.job(null);
    // ---- credit: a promissory note ----
    $('loanBox').innerHTML = st.debt > 0
      ? `<div class="notice note"><b>You owe the office $${Math.ceil(st.debt)}</b><small>Three dimes of every dollar you earn go to the office until it is paid.</small>
          <button class="pbtn small" id="loanPay" ${st.money < 1 ? 'disabled' : ''}>Pay $${Math.min(Math.floor(st.money), Math.ceil(st.debt))} now</button></div>`
      : [200, 500].map(v => `<div class="notice note"><b>Borrow $${v}</b><small>Pay back $${Math.round(v * 1.1)}. The office takes 30 % of each sale until it is clear.</small>
          <span class="sigline">Sign here <button class="signbtn" data-loan="${v}">✒ sign</button></span></div>`).join('');
    document.querySelectorAll('[data-loan]').forEach(b => b.onclick = () => h.loan(+b.dataset.loan));
    if ($('loanPay')) $('loanPay').onclick = () => h.pay();
    // tab marks
    const tabs = document.querySelectorAll('#lgTabs button');
    tabs[1].dataset.mark = jb ? `${jb.left} left` : st.jobCd > 0 ? clock(st.jobCd) : '';
    tabs[2].dataset.mark = st.debt > 0 ? `owe $${Math.ceil(st.debt)}` : '';
    const sd = $('storeDebt'); sd.classList.toggle('hidden', !(st.debt > 0)); sd.textContent = st.debt > 0 ? `owes $${Math.ceil(st.debt)}` : '';
  }
  debt(v) { const d = $('debt'); d.classList.toggle('hidden', !(v > 0)); d.textContent = v > 0 ? `owes $${Math.ceil(v)}` : ''; }
  showStore(on) {
    this.storeOpen = on; $('store').classList.toggle('hidden', !on);
    if (!this.tabsBound) {
      this.tabsBound = true;
      const tabs = document.querySelectorAll('#lgTabs button');
      tabs.forEach(b => b.onclick = () => this.storePage(b.dataset.page));
    }
    if (on) this.storePage('trade');
  }
  storePage(p) {
    document.querySelectorAll('#lgTabs button').forEach(b => b.classList.toggle('on', b.dataset.page === p));
    document.querySelectorAll('#store .lg-page').forEach(d => d.classList.toggle('hidden', d.dataset.page !== p));
    this.sound?.paper?.();
  }
}

const clock = (s) => { const c = Math.ceil(s); return `${Math.floor(c / 60)}:${String(c % 60).padStart(2, '0')}`; };
const BUCKET_SVG = '<svg class="sw-cart" viewBox="0 0 48 48" width="40" height="40"><path d="M10 18 Q24 3 38 18" stroke="#4a4640" stroke-width="2" fill="none"/><path d="M11 18 L15 41 Q24 44 33 41 L37 18 Z" fill="#8d8a84" stroke="#2a2018" stroke-width="1.4"/><ellipse cx="24" cy="18" rx="13" ry="3.4" fill="#3a3632"/><path d="M13 26 H35 M14 34 H34" stroke="#6e6a62" stroke-width="1.2"/></svg>';
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// a lump of ore drawn in its colours (col: [r, g, b] 0..1 of the vein; null = not yet found)
function oreSwatch(col, find, small) {
  const w = small ? 26 : 40, h = small ? 20 : 32;
  if (find) return `<svg class="sw-ore" viewBox="0 0 40 32" width="${w}" height="${h}"><path d="M20 3 L33 12 L28 28 L12 28 L7 12 Z" fill="${col ? '#8a5ca8' : '#b8a888'}" stroke="#2a2018" stroke-width="1.3"/><path d="M20 3 L20 28 M7 12 L33 12" stroke="rgba(255,255,255,.35)" stroke-width="1"/></svg>`;
  const c = col ? `rgb(${col.map(v => Math.round(v * 255)).join(',')})` : '#b8a888';
  const specks = col ? `<circle cx="14" cy="15" r="2.4" fill="${c}"/><circle cx="23" cy="12" r="1.8" fill="${c}"/><circle cx="26" cy="20" r="2.6" fill="${c}"/><circle cx="17" cy="22" r="1.5" fill="${c}"/><path d="M9 19 Q20 14 31 17" stroke="${c}" stroke-width="2" fill="none"/>` : '<text x="20" y="22" text-anchor="middle" font-size="13" fill="#6a5a48">?</text>';
  return `<svg class="sw-ore" viewBox="0 0 40 32" width="${w}" height="${h}"><path d="M5 22 L10 9 L22 5 L34 11 L36 23 L24 29 L11 28 Z" fill="${col ? '#55504a' : '#cdbf9e'}" stroke="#2a2018" stroke-width="1.3"/>${specks}</svg>`;
}
const CART_SVG = '<svg class="sw-cart" viewBox="0 0 48 34" width="44" height="32"><path d="M5 8 H43 L39 24 H9 Z" fill="#6a5a4a" stroke="#2a2018" stroke-width="1.5"/><path d="M9 8 L13 2 H35 L39 8" fill="#55504a" stroke="#2a2018" stroke-width="1.2"/><circle cx="15" cy="27" r="4" fill="#3a3430" stroke="#2a2018"/><circle cx="33" cy="27" r="4" fill="#3a3430" stroke="#2a2018"/><path d="M2 31 H46" stroke="#4a3a2a" stroke-width="2"/></svg>';

function readJSON(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } }
