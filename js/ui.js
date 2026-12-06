// The console UI: ordnance list, instruments, time and view controls, detonator, log, settings, scope.
import { CATALOG } from './catalog.js';
import * as P from './physics.js';
import { SCHEMA } from './settings.js';
import { tierOf, priceOf, isFree, TIERS, itemsOfTier, fmtMoney, SELL_BACK } from './economy.js';

const $ = (id) => document.getElementById(id);
export const TIME_SCALES = [0, 0.1, 0.25, 0.5, 1, 2, 5, 10, 30, 60];

export function createUI(h, settings) {
  // ----- ordnance -----
  let group = 1;
  let selectedId = null;
  const tabs = $('groupTabs'), list = $('itemList');
  function renderTabs() {
    tabs.innerHTML = '';
    CATALOG.forEach((g, i) => {
      const b = document.createElement('button');
      b.textContent = g.group.toUpperCase();
      if (i === group) b.className = 'on';
      b.onclick = () => { group = i; renderTabs(); renderList(); };
      tabs.appendChild(b);
    });
  }
  function renderList() {
    const eco = h.getEco();
    list.innerHTML = '';
    for (const it of CATALOG[group].items) {
      const el = document.createElement('div');
      const locked = !eco.unlocked(it);
      el.className = 'item' + (it.id === selectedId ? ' on' : '') + (locked ? ' locked' : '');
      el.dataset.kind = it.kind;
      el.innerHTML = `<div class="nm"></div><div class="yl"></div><div class="nt"></div><div class="pr"><span class="tier"></span><span class="cost"></span><span class="stk"></span></div>`;
      el.querySelector('.nm').textContent = it.name;
      el.querySelector('.yl').textContent = P.fmtYield(it.yieldKg);
      el.querySelector('.nt').textContent = it.note;
      const t = tierOf(it), cost = el.querySelector('.cost'), stk = el.querySelector('.stk');
      el.querySelector('.tier').textContent = 'T' + t;
      if (eco.sandbox) { cost.textContent = 'SANDBOX'; cost.className = 'cost free'; }
      else if (isFree(it)) { cost.textContent = 'FREE'; cost.className = 'cost free'; }
      else { cost.textContent = fmtMoney(priceOf(it)); cost.className = 'cost' + (eco.money < priceOf(it) ? ' short' : ''); }
      const n = eco.stockOf(it);
      stk.textContent = locked ? TIERS[t].name.toUpperCase() : n === Infinity ? '' : n ? `×${n} IN STOCK` : 'NONE IN STOCK';
      if (!locked && !n) { stk.classList.add('none'); el.classList.add('empty'); }
      el.title = locked ? `Locked: clear tier ${t} (${TIERS[t].name}) at the Quartermaster in the base` : '';
      el.onclick = () => h.onSelect(it);
      list.appendChild(el);
    }
  }
  renderTabs(); renderList();

  // ----- team bank (counts up and down to the real value) -----
  const bankEl = $('bank');
  let bankShown = null, bankTarget = 0, bankRaf = 0;
  function setBank(eco) {
    bankEl.classList.toggle('sandbox', eco.sandbox);
    $('bankLabel').textContent = eco.sandbox ? 'SANDBOX' : 'TEAM BANK';
    $('bankTier').textContent = eco.sandbox ? 'ALL TIERS' : 'TIER ' + eco.tier;
    $('bankTier').title = eco.sandbox ? 'Everything unlocked and free' : TIERS[eco.tier].name;
    if (eco.sandbox) { $('bankMoney').textContent = 'FREE'; bankShown = null; return; }
    const target = eco.money;
    if (bankShown == null) { bankShown = target; $('bankMoney').textContent = fmtMoney(target); bankTarget = target; return; }
    if (target === bankTarget) return;
    bankEl.classList.remove('up', 'down');
    void bankEl.offsetWidth;
    bankEl.classList.add(target > bankTarget ? 'up' : 'down');
    bankTarget = target;
    const from = bankShown, t0 = performance.now(), dur = 700;
    cancelAnimationFrame(bankRaf);
    const step = (now) => {
      const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      bankShown = from + (target - from) * e;
      $('bankMoney').textContent = fmtMoney(bankShown);
      if (k < 1) bankRaf = requestAnimationFrame(step);
      else setTimeout(() => bankEl.classList.remove('up', 'down'), 500);
    };
    bankRaf = requestAnimationFrame(step);
  }
  // open the shop on a tier (default: the next one to clear)
  function openShop(tier) {
    if (!openModal('shop')) return false;
    const eco = h.getEco();
    shopTier = tier ?? Math.min(eco.tier + 1, TIERS.length - 1);
    renderShop();
    return true;
  }
  // the shop is the Quartermaster's counter in the base: main decides if you are standing there
  bankEl.onclick = () => h.onShop();
  $('shopBtn').onclick = () => h.onShop();
  $('selShop').onclick = () => h.onShop(selItem ? tierOf(selItem) : undefined);

  // the selected device: price and stock line
  let selItem = null;
  function updateSelStock() {
    if (!selItem) return;
    const eco = h.getEco(), it = selItem, t = tierOf(it);
    const txt = $('selStockText');
    const locked = !eco.unlocked(it);
    txt.classList.toggle('locked', locked);
    if (locked) txt.textContent = `🔒 TIER ${t} · ${TIERS[t].name.toUpperCase()}`;
    else if (eco.sandbox) txt.textContent = 'SANDBOX · FREE';
    else if (isFree(it)) txt.textContent = 'FREE KIT · ALWAYS AVAILABLE';
    else { const n = eco.stockOf(it); txt.textContent = `${n ? '×' + n + ' IN STOCK' : 'NONE IN STOCK · BUY IT AT THE QUARTERMASTER (B)'} · ${fmtMoney(priceOf(it))}`; }
  }
  // everything that shows money, stock or locks
  function refreshEconomy() {
    const eco = h.getEco();
    setBank(eco);
    renderList();
    updateSelStock();
    if (!$('shop').classList.contains('hidden')) renderShop();
  }

  // ----- shop -----
  let shopTier = 1;
  $('shopClose').onclick = () => $('shop').classList.add('hidden');
  function renderShop() {
    const eco = h.getEco();
    $('shopBank').textContent = eco.sandbox ? 'SANDBOX · EVERYTHING FREE' : 'BANK ' + fmtMoney(eco.money);
    const next = eco.nextTier();
    // tier list
    const nav = $('shopTiers');
    nav.innerHTML = '';
    TIERS.forEach((T, t) => {
      const b = document.createElement('button');
      const cleared = t <= eco.tier, isNext = next && next.t === t;
      b.className = (t === shopTier ? 'on ' : '') + (cleared ? 'cleared' : isNext ? 'next' : 'locked');
      b.innerHTML = `<span class="tn">${t}</span><span class="tt"></span><span class="ts"></span>`;
      b.querySelector('.tt').textContent = T.name;
      b.querySelector('.ts').textContent = cleared ? '✓ CLEARED' : isNext ? (next.ok ? 'READY TO CLEAR' : `RESEARCH ${next.have}/${next.need}`) : 'LOCKED';
      b.onclick = () => { shopTier = t; renderShop(); };
      nav.appendChild(b);
    });
    // clearance box
    const T = TIERS[shopTier], box = $('shopClear');
    box.innerHTML = `<h3></h3><p></p>`;
    box.querySelector('h3').textContent = `TIER ${shopTier} · ${T.name.toUpperCase()}`;
    box.querySelector('p').textContent = T.note;
    if (shopTier <= eco.tier) {
      const s = document.createElement('span'); s.className = 'stamp-ok'; s.textContent = eco.sandbox ? 'SANDBOX' : 'CLEARED'; box.appendChild(s);
    } else {
      const req = document.createElement('div'); req.className = 'req';
      const have = eco.research[shopTier - 1] || 0;
      const pct = Math.min(100, have / T.need * 100);
      req.innerHTML = `<span>Research: tests of tier ${shopTier - 1} devices</span><b class="${have >= T.need ? 'ok' : 'no'}">${Math.min(have, T.need)} / ${T.need}</b>
        <div class="bar"><i class="${have >= T.need ? 'done' : ''}" style="width:${pct}%"></i></div>
        <span>Clearance fee</span><b class="${eco.money >= T.fee ? 'ok' : 'no'}">${fmtMoney(T.fee)}</b>`;
      box.appendChild(req);
      if (shopTier > eco.tier + 1) {
        const p = document.createElement('p'); p.style.marginTop = '8px'; p.textContent = `Clear tier ${eco.tier + 1} first.`; box.appendChild(p);
      } else {
        const b = document.createElement('button'); b.className = 'btn big';
        b.textContent = `CLEAR TIER ${shopTier} · ${fmtMoney(T.fee)}`;
        b.disabled = !(next && next.ok);
        b.onclick = () => h.onUnlock();
        box.appendChild(b);
      }
    }
    // items
    const wrap = $('shopItems');
    wrap.innerHTML = '';
    for (const it of itemsOfTier(shopTier)) {
      const row = document.createElement('div');
      const locked = !eco.unlocked(it), free = isFree(it) || eco.sandbox, p = priceOf(it);
      row.className = 'shop-row' + (locked ? ' locked' : '');
      row.innerHTML = `<span class="sn"></span><span class="sd"></span><span class="sy"></span><span class="sp"></span><span class="sb"></span>`;
      row.querySelector('.sn').textContent = it.name;
      row.querySelector('.sd').textContent = it.note;
      // v1.3: a warning when the next test of this device would lose money (tested too many times in a row)
      if (!eco.sandbox && !locked) {
        const nt = eco.nextTest(it);
        if (nt.loses) {
          const w = document.createElement('span');
          w.className = 'rep-warn';
          w.textContent = `⚠ TESTED ${nt.n}× IN A ROW · THE NEXT TEST PAYS ${nt.factor}× · A LOSS · TEST ${nt.others} OTHER DEVICE${nt.others === 1 ? '' : 'S'} FIRST`;
          row.querySelector('.sd').appendChild(w);
          row.classList.add('repeat');
        } else if (nt.n >= 1 && !isFree(it)) {
          const w = document.createElement('span');
          w.className = 'rep-warn soft';
          w.textContent = `REPEAT · THE NEXT TEST PAYS ${nt.factor}× · ONE MORE AND IT LOSES MONEY`;
          row.querySelector('.sd').appendChild(w);
        }
      }
      row.querySelector('.sy').textContent = P.fmtYield(it.yieldKg);
      row.querySelector('.sp').innerHTML = free ? 'FREE' : `${fmtMoney(p)}<small>sells ${fmtMoney(Math.round(p * SELL_BACK))}</small>`;
      const sb = row.querySelector('.sb');
      const mk = (text, fn, dis, cls = '') => { const b = document.createElement('button'); b.className = 'mini ' + cls; b.textContent = text; b.disabled = dis; b.onclick = fn; sb.appendChild(b); };
      if (free) {
        mk('SELECT', () => { h.onSelect(it); $('shop').classList.add('hidden'); }, locked);
      } else {
        const n = eco.stock[it.id] || 0;
        mk('SELL', () => h.onSell(it, 1), !n, 'ghost');
        const s = document.createElement('span'); s.className = 'stk'; s.textContent = n ? '×' + n : '—'; sb.appendChild(s);
        mk('BUY', () => h.onBuy(it, 1), locked || eco.money < p);
        mk('×5', () => h.onBuy(it, 5), locked || eco.money < p * 2);
        mk('SELECT', () => { h.onSelect(it); $('shop').classList.add('hidden'); }, locked, 'ghost');
      }
      wrap.appendChild(row);
    }
    const st = eco.stats;
    $('shopFoot').innerHTML = eco.sandbox ? '<span>Sandbox: everything is free, nothing is paid. Start a career from the boot screen for the shop.</span>'
      : `<span>Earned <b>${fmtMoney(st.earned)}</b></span><span>Spent <b>${fmtMoney(st.spent)}</b></span><span>Tests <b>${st.blasts}</b></span><span>Biggest <b>${st.biggest ? P.fmtYield(st.biggest) : '—'}</b></span>
         <span>Picking up or clearing a device puts it back in stock. Unused stock sells back at ${Math.round(SELL_BACK * 100)} %. A fresh test pays 1.8× the price (plus a first-test bonus and the close-watching bonuses), so it never loses money. The same device again pays 1.2×, then 0.85× and 0.6× (a loss, marked ⚠ here) until you have tested 3 other devices.</span>`;
  }

  // ----- test reports, floating money, tier banner -----
  function showReport(r) {
    const el = document.createElement('div');
    el.className = 'report';
    el.innerHTML = `<h4></h4><div class="rsub"></div>`;
    el.querySelector('h4').textContent = r.title;
    el.querySelector('.rsub').textContent = r.sub;
    for (const l of r.lines) {
      const d = document.createElement('div');
      d.className = 'rl' + (l.cls ? ' ' + l.cls : '');
      d.innerHTML = '<span></span><b></b>';
      d.firstChild.textContent = l.label;
      d.lastChild.textContent = l.amount ? '+' + fmtMoney(l.amount) : '';
      el.appendChild(d);
    }
    const t = document.createElement('div');
    t.className = 'rt';
    t.innerHTML = `<span>PAID</span><span>${fmtMoney(r.total)}</span>`;
    el.appendChild(t);
    if (r.stamp) { const s = document.createElement('div'); s.className = 'stamp'; s.textContent = r.stamp; el.appendChild(s); }
    const box = $('reports');
    box.prepend(el);
    while (box.children.length > 3) box.lastChild.remove();
    setTimeout(() => el.remove(), 9700);
  }
  function floatText(x, y, text, cls = '') {
    const el = document.createElement('div');
    el.className = 'float ' + cls;
    el.textContent = text;
    el.style.left = Math.max(60, Math.min(innerWidth - 60, x)) + 'px';
    el.style.top = Math.max(80, Math.min(innerHeight - 140, y)) + 'px';
    $('floats').appendChild(el);
    setTimeout(() => el.remove(), 2500);
  }
  function banner(kicker, title, sub) {
    const b = $('banner');
    $('bannerKicker').textContent = kicker;
    $('bannerTitle').textContent = title;
    $('bannerSub').textContent = sub;
    b.classList.add('hidden');
    void b.offsetWidth;
    b.classList.remove('hidden');
    clearTimeout(banner.t);
    banner.t = setTimeout(() => b.classList.add('hidden'), 4500);
  }

  $('autoBtn').onclick = () => h.onAuto();
  $('clearBtn').onclick = () => h.onClear();
  // full reset: hold the button for 1.2 s (the bar fills), let go early and nothing happens
  {
    const b = $('resetBtn');
    let t0 = 0, raf = 0;
    const stop = () => { cancelAnimationFrame(raf); t0 = 0; b.style.setProperty('--hold', '0'); };
    const step = () => {
      const k = (performance.now() - t0) / 1200;
      b.style.setProperty('--hold', Math.min(1, k).toFixed(3));
      if (k >= 1) { stop(); h.onFullReset(); return; }
      raf = requestAnimationFrame(step);
    };
    b.onpointerdown = (e) => { e.preventDefault(); t0 = performance.now(); raf = requestAnimationFrame(step); };
    b.onpointerup = b.onpointerleave = b.onpointercancel = stop;
  }
  $('fireBtn').onclick = () => h.onFire();

  // ----- tools -----
  const toolBtns = [...document.querySelectorAll('#tools .seg')];
  toolBtns.forEach(b => b.onclick = () => h.onTool(b.dataset.tool));
  function setTool(t) {
    toolBtns.forEach(b => b.classList.toggle('on', b.dataset.tool === t));
    $('crosshair').classList.toggle('det', t === 'det');
  }

  // ----- chain panel -----
  let dragFrom = -1;
  function renderChain(dev) {
    const chips = $('groupChips');
    chips.innerHTML = '';
    dev.groups.forEach(g => {
      const c = document.createElement('button');
      c.className = 'chip' + (g.i === dev.current ? ' on' : '') + (g.slots.length ? ' has' : '');
      c.style.color = g.css;
      c.textContent = g.name;
      c.title = `Group ${g.name} · ${g.slots.length} linked`;
      c.onclick = () => h.onGroup(g.i);
      chips.appendChild(c);
    });
    const g = dev.groups[dev.current];
    $('chainCount').textContent = `${g.slots.length}/10`;
    $('chainCount').style.color = g.css;
    const slots = $('slots');
    slots.innerHTML = '';
    if (!g.slots.length) {
      const e = document.createElement('div');
      e.className = 'slot empty-hint';
      e.textContent = `Group ${g.name} is empty. Take the DETONATOR (2) and right click devices to link them in firing order.`;
      slots.appendChild(e);
      return;
    }
    let t = 0;
    for (let k = 0; k < 10; k++) {
      const s = g.slots[k];
      const el = document.createElement('div');
      el.className = 'slot' + (s ? ' full' : '');
      el.style.setProperty('--gc', g.css);
      if (s) {
        t += s.delay;
        el.draggable = true;
        el.innerHTML = `<span class="num">${k + 1} · T+${t.toFixed(1)}s</span><span class="nm"></span>
          <div class="dl"><button data-d="-1" title="Less delay">−</button><b>${k === 0 ? 'start' : '+' + s.delay.toFixed(1) + 's'}</b><button data-d="1" title="More delay">+</button></div>
          <button class="x" title="Unlink">✕</button>`;
        el.querySelector('.nm').textContent = s.dev.item.name;
        el.querySelectorAll('.dl button').forEach(b => {
          if (k === 0) b.disabled = true;
          b.onclick = (e) => { e.stopPropagation(); const step = e.shiftKey ? 1 : s.delay >= 2 ? 0.5 : 0.1; h.onDelay(g.i, k, s.delay + step * +b.dataset.d); };
        });
        el.querySelector('.x').onclick = (e) => { e.stopPropagation(); h.onUnlink(s.dev); };
        el.addEventListener('dragstart', (e) => { dragFrom = k; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(k)); });
      } else el.innerHTML = `<span class="num">${k + 1}</span>`;
      el.addEventListener('dragover', (e) => { if (dragFrom >= 0) { e.preventDefault(); el.classList.add('drag-over'); } });
      el.addEventListener('dragleave', () => el.classList.remove('drag-over'));
      el.addEventListener('drop', (e) => { e.preventDefault(); el.classList.remove('drag-over'); if (dragFrom >= 0) h.onMove(g.i, dragFrom, Math.min(k, g.slots.length - 1)); dragFrom = -1; });
      slots.appendChild(el);
    }
  }

  // ----- crosshair -----
  function setLocked(on) {
    document.body.classList.toggle('locked', on);
    $('crosshair').classList.toggle('hidden', !on);
  }
  function setLockHint(show) { $('lockHint').classList.toggle('hidden', !show); }
  function setAim(toolText, aimHtml, onDevice) {
    $('toolLabel').textContent = toolText;
    $('aimLabel').innerHTML = aimHtml;
    $('crosshair').classList.toggle('on-device', !!onDevice);
  }
  function setRocketInfo(info) {
    $('selRocket').classList.toggle('hidden', !info);
    if (!info) return;
    $('selElev').textContent = info.elev + '°';
    $('selRange').textContent = P.fmtDist(info.range) + ' · apex ' + P.fmtDist(info.apex);
    $('selFlight').textContent = P.fmtTime(info.time);
    const f = $('selFuse');
    f.textContent = info.hob > 0 ? `AIRBURST · ${P.fmtDist(info.hob)} UP` : 'IMPACT · CRATER';
    f.className = info.hob > 0 ? 'air' : '';
  }

  // v1.3: the launch-angle dial by the crosshair (info: { elev, range, time, hob } or null)
  {
    const t = $('agTicks');
    let s = '';
    for (let a = 0; a <= 90; a += 15) {
      const r = a * Math.PI / 180, c = Math.cos(r), n = Math.sin(r), big = a % 45 === 0;
      s += `<line x1="${10 + 78 * c}" y1="${92 - 78 * n}" x2="${10 + (big ? 66 : 71) * c}" y2="${92 - (big ? 66 : 71) * n}"/>`;
      if (big) s += `<text x="${10 + 90 * c - 6}" y="${92 - 90 * n + 3}">${a}</text>`;
    }
    t.innerHTML = s;
  }
  let gaugeKey = '', gaugeElev = null;
  function setGauge(info) {
    const key = info ? `${info.elev}|${Math.round(info.range)}|${info.time.toFixed(1)}|${info.hob}` : '';
    if (key === gaugeKey) return;
    gaugeKey = key;
    const el = $('angleGauge');
    el.classList.toggle('hidden', !info);
    if (!info) { gaugeElev = null; return; }
    const r = info.elev * Math.PI / 180;
    const nd = $('agNeedle');
    nd.setAttribute('x2', 10 + 66 * Math.cos(r)); nd.setAttribute('y2', 92 - 66 * Math.sin(r));
    $('agDeg').textContent = info.elev + '°';
    $('agInfo').textContent = `${P.fmtDist(info.range)} · ${P.fmtTime(info.time)}${info.hob > 0 ? ' · AIR' : ''}`;
    // a short flash when the angle changes
    if (gaugeElev != null && gaugeElev !== info.elev) { el.classList.add('nudge'); clearTimeout(setGauge.t); setGauge.t = setTimeout(() => el.classList.remove('nudge'), 250); }
    gaugeElev = info.elev;
  }
  let spaceHtml = '';
  function setSpaceTag(html) {
    if (html === spaceHtml) return;
    spaceHtml = html;
    $('spaceTag').classList.toggle('hidden', !html);
    if (html) $('spaceText').innerHTML = html;
  }

  // ----- views -----
  const viewBtns = [...document.querySelectorAll('#views .seg')];
  viewBtns.forEach(b => b.onclick = () => h.onView(b.dataset.view));
  function setView(v) { viewBtns.forEach(b => b.classList.toggle('on', b.dataset.view === v)); }

  // ----- time -----
  const segs = $('timeSegs');
  const timeBtns = TIME_SCALES.map((s, i) => {
    const b = document.createElement('button');
    b.className = 'seg' + (s === 0 ? ' pause' : '');
    b.textContent = s === 0 ? '❚❚' : (s < 1 ? s + '×' : s + '×');
    b.title = s === 0 ? 'Pause (P)' : s < 1 ? 'Slow motion' : s === 1 ? 'Real time' : 'Fast forward';
    b.onclick = () => h.onTime(i);
    segs.appendChild(b);
    return b;
  });
  function setTime(i) { timeBtns.forEach((b, j) => b.classList.toggle('on', j === i)); }

  // ----- settings window (built from the schema) -----
  const dlg = $('settings');
  const tabsEl = $('setTabs'), bodyEl = $('setBody');
  const tabNames = [...new Set(SCHEMA.map(f => f.tab))];
  let tab = tabNames[0];
  function openModal(id, on) {
    const el = $(id);
    const show = on ?? el.classList.contains('hidden');
    document.querySelectorAll('.modal').forEach(m => m.classList.add('hidden'));
    el.classList.toggle('hidden', !show);
    if (show) h.onModal();
    return show;
  }
  $('settingsBtn').onclick = () => { if (openModal('settings')) renderSettings(); };
  $('settingsClose').onclick = () => dlg.classList.add('hidden');
  $('setReset').onclick = () => { h.onResetSettings(); renderSettings(); };
  function renderSettings() {
    tabsEl.innerHTML = '';
    for (const t of tabNames) {
      const b = document.createElement('button');
      b.textContent = t.toUpperCase();
      if (t === tab) b.className = 'on';
      b.onclick = () => { tab = t; renderSettings(); };
      tabsEl.appendChild(b);
    }
    bodyEl.innerHTML = '';
    for (const f of SCHEMA.filter(x => x.tab === tab)) {
      const row = document.createElement('div');
      row.className = 'set' + (f.key === 'preset' ? ' preset' : '');
      const lab = document.createElement('span');
      lab.textContent = f.label;
      row.appendChild(lab);
      const val = document.createElement('span');
      val.className = 'val';
      let ctl;
      const v = settings[f.key];
      if (f.type === 'select') {
        ctl = document.createElement('select');
        for (const [ov, ol] of f.options) { const o = document.createElement('option'); o.value = ov; o.textContent = ol; ctl.appendChild(o); }
        ctl.value = String(v);
        ctl.onchange = () => { h.onSetting(f.key, f.num ? +ctl.value : ctl.value); renderSettings(); };
      } else if (f.type === 'range') {
        ctl = document.createElement('input');
        ctl.type = 'range'; ctl.min = f.min; ctl.max = f.max; ctl.step = f.step; ctl.value = v;
        val.textContent = f.fmt ? f.fmt(+v) : v;
        ctl.oninput = () => { val.textContent = f.fmt ? f.fmt(+ctl.value) : ctl.value; h.onSetting(f.key, +ctl.value); };
        ctl.onchange = () => renderSettings(); // the preset may have switched to Custom
      } else {
        ctl = document.createElement('div');
        ctl.className = 'toggle' + (v ? ' on' : '');
        ctl.setAttribute('role', 'switch'); ctl.setAttribute('aria-checked', String(!!v)); ctl.tabIndex = 0;
        const flip = () => { h.onSetting(f.key, !settings[f.key]); renderSettings(); };
        ctl.onclick = flip;
        ctl.onkeydown = (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flip(); } };
        val.textContent = v ? 'ON' : 'OFF';
      }
      row.appendChild(ctl);
      row.appendChild(val);
      if (f.note) { const n = document.createElement('span'); n.className = 'sn'; n.textContent = f.note; row.appendChild(n); }
      bodyEl.appendChild(row);
    }
  }

  // ----- saves window -----
  let confirmId = null, confirmTimer = 0, renameId = null;
  $('savesBtn').onclick = () => { if (openModal('saves')) renderSaves(); };
  $('savesClose').onclick = () => $('saves').classList.add('hidden');
  $('newSaveBtn').onclick = () => { h.onNewSave($('newSaveName').value.trim()); $('newSaveName').value = ''; renderSaves(); };
  $('newSaveName').onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') $('newSaveBtn').click(); };
  $('saveNowBtn').onclick = () => { h.onSaveNow(); renderSaves(); };
  $('importFile').onchange = async (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) { await h.onImport(f); renderSaves(); } };
  function renderSaves() {
    const { saves, activeId } = h.getSaves();
    const act = saves.find(s => s.id === activeId);
    $('activeSave').textContent = act ? '· PLAYING: ' + act.name : '· NOT SAVED YET';
    const list = $('saveList');
    list.innerHTML = '';
    if (!saves.length) { list.innerHTML = '<div class="save-empty">No saves yet. Your range is saved automatically after the first blast, or press SAVE NOW.</div>'; return; }
    for (const s of saves) {
      const row = document.createElement('div');
      row.className = 'save-row' + (s.id === activeId ? ' current' : '');
      const nm = document.createElement('div');
      nm.className = 'sname';
      if (renameId === s.id) {
        const inp = document.createElement('input');
        inp.value = s.name; inp.maxLength = 40;
        inp.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') inp.blur(); if (e.key === 'Escape') { renameId = null; renderSaves(); } };
        inp.onblur = () => { if (renameId === s.id) { h.onRename(s.id, inp.value); renameId = null; renderSaves(); } };
        nm.appendChild(inp);
        setTimeout(() => { inp.focus(); inp.select(); }, 0);
      } else nm.textContent = s.name;
      const meta = document.createElement('div');
      meta.className = 'smeta';
      meta.textContent = `${h.fmtWhen(s.updated)} · played ${h.fmtPlayed(s.played)} · ${s.devices} device${s.devices === 1 ? '' : 's'} · ${s.chains} chain${s.chains === 1 ? '' : 's'} · ${s.craters} crater${s.craters === 1 ? '' : 's'}${s.mode === 'sandbox' ? ' · sandbox' : (s.money != null ? ' · ' + fmtMoney(s.money) : '') + (s.tier != null ? ' · tier ' + s.tier : '')}`;
      const btns = document.createElement('div');
      btns.className = 'sbtns';
      const mk = (label, cls, fn, title) => { const b = document.createElement('button'); b.textContent = label; if (cls) b.className = cls; if (title) b.title = title; b.onclick = fn; btns.appendChild(b); return b; };
      mk('LOAD', 'load', () => { h.onLoad(s.id); $('saves').classList.add('hidden'); });
      mk('RENAME', '', () => { renameId = s.id; renderSaves(); });
      mk('EXPORT', '', () => h.onExport(s.id), 'Download this save as a file');
      const del = mk(confirmId === s.id ? 'CONFIRM' : 'DELETE', confirmId === s.id ? 'del confirm' : 'del', () => {
        if (confirmId === s.id) { clearTimeout(confirmTimer); confirmId = null; h.onDelete(s.id); renderSaves(); return; }
        confirmId = s.id;
        clearTimeout(confirmTimer);
        confirmTimer = setTimeout(() => { confirmId = null; renderSaves(); }, 4000);
        renderSaves();
      });
      void del;
      row.append(nm, btns, meta);
      if (confirmId === s.id) {
        const c = document.createElement('div');
        c.className = 'sconfirm';
        c.textContent = `Delete "${s.name}" for good? ${s.devices} devices, ${s.craters} craters, ${h.fmtPlayed(s.played)} played. Click CONFIRM.`;
        row.appendChild(c);
      }
      list.appendChild(row);
    }
  }
  function flashSaved(ok = true, text) {
    const el = $('savedInd');
    el.lastChild.textContent = text || (ok ? 'SAVED' : 'SAVE FAILED');
    el.classList.toggle('err', !ok);
    el.classList.add('show');
    clearTimeout(flashSaved.t);
    flashSaved.t = setTimeout(() => el.classList.remove('show'), 1600);
  }
  function setStats(text) { const el = $('stats'); el.classList.toggle('hidden', !text); el.textContent = text || ''; }
  function setFpsVisible(on) { $('fpsBox').style.display = on ? '' : 'none'; }

  // ----- log -----
  const logEl = $('log');
  function log(msg, cls = '') {
    const d = document.createElement('div');
    d.textContent = msg;
    if (cls) d.className = cls;
    logEl.prepend(d);
    while (logEl.children.length > 6) logEl.lastChild.remove();
    setTimeout(() => d.remove(), 10500);
  }

  // ----- scope -----
  const sc = $('scope'), g = sc.getContext('2d');
  function drawScope(s) {
    const W = sc.width, H = sc.height;
    g.fillStyle = '#0b1408'; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(116,192,67,.14)'; g.lineWidth = 1;
    for (let x = 0; x <= W; x += W / 10) { g.beginPath(); g.moveTo(x + .5, 0); g.lineTo(x + .5, H); g.stroke(); }
    for (let y = 0; y <= H; y += H / 6) { g.beginPath(); g.moveTo(0, y + .5); g.lineTo(W, y + .5); g.stroke(); }
    const y0 = H * 0.72;
    g.strokeStyle = 'rgba(116,192,67,.4)'; g.beginPath(); g.moveTo(0, y0); g.lineTo(W, y0); g.stroke();
    g.font = '11px "Share Tech Mono", monospace';
    if (!s) {
      g.fillStyle = 'rgba(183,230,154,.7)'; g.fillText('NO SHOCK · AWAITING DETONATION', 10, 16);
      return;
    }
    const span = Math.max(s.td * 4, 0.004);
    const x0 = W * 0.18;
    const sx = (W - x0) / span;
    const sy = (y0 - 18) / Math.max(s.ps, 1e-9);
    g.strokeStyle = '#8df06a'; g.lineWidth = 2; g.shadowColor = '#8df06a'; g.shadowBlur = 6;
    g.beginPath();
    for (let px = 0; px <= W; px++) {
      const tau = (px - x0) / sx;
      const p = P.friedlander(s.ps, s.td, tau);
      const y = y0 - p * sy;
      if (px === 0) g.moveTo(px, y); else g.lineTo(px, y);
    }
    g.stroke(); g.shadowBlur = 0;
    // sweep cursor: where we are now on the wave
    if (s.since != null) {
      const cx = x0 + s.since * sx;
      if (cx >= 0 && cx <= W) {
        g.strokeStyle = 'rgba(255,122,26,.9)'; g.lineWidth = 1;
        g.beginPath(); g.moveTo(cx, 0); g.lineTo(cx, H); g.stroke();
      }
    }
    g.fillStyle = 'rgba(183,230,154,.9)';
    g.fillText('PEAK ' + P.fmtPressure(s.ps), 8, 14);
    g.fillText('+' + P.fmtTime(s.td) + ' PHASE', 8, H - 6);
    g.textAlign = 'right';
    g.fillText(s.label, W - 8, 14);
    g.fillText('SPAN ' + P.fmtTime(span), W - 8, H - 6);
    g.textAlign = 'left';
  }

  // ----- setters -----
  function setSelected(it, B, markerDist) {
    selectedId = it.id;
    const gi = CATALOG.findIndex(gr => gr.items.includes(it));
    if (gi !== group) { group = gi; renderTabs(); }
    renderList();
    $('selName').textContent = it.name;
    $('selYield').textContent = P.fmtYield(it.yieldKg) + (it.kind === 'rocket' ? ' TNT warhead' : it.kind === 'nuclear' || it.kind === 'he' ? ' TNT' : '');
    $('selRed').textContent = P.fmtDist(B.redR);
    $('selYellow').textContent = P.fmtDist(B.yellowR);
    $('selCloud').textContent = P.fmtDist(B.cloudTop);
    selItem = it;
    updateSelStock();
  }
  function setArmed(on) { $('guard').classList.toggle('armed', on); }
  function setRange(state) {
    const l = $('rangeLamp');
    l.classList.toggle('armed', state === 'armed');
    l.classList.toggle('hot', state === 'hot');
    $('rangeState').textContent = state === 'hot' ? 'RANGE HOT' : state === 'armed' ? 'DEVICE ARMED' : 'RANGE CLEAR';
  }
  function setClock(t) {
    if (t == null) { $('clock').textContent = 'T+ --:--.--'; return; }
    const m = Math.floor(t / 60), s = t - m * 60;
    $('clock').textContent = 'T+ ' + String(m).padStart(2, '0') + ':' + s.toFixed(2).padStart(5, '0');
  }
  function setWind(angle, speed) {
    $('windArrow').style.transform = `rotate(${angle}rad)`;
    $('windSpeed').textContent = speed.toFixed(1) + ' m/s';
  }
  function setFps(f) { $('fps').textContent = f; }
  function setMoveSpeed(v) { setMoveText('DRONE', v >= 1000 ? (v / 1000).toFixed(1) + ' km/s' : Math.round(v) + ' m/s'); }
  function setMoveText(label, value) { $('moveLabel').textContent = label; $('moveSpeed').textContent = value; }

  // ----- Part 6: danger strip, the E prompt, killed in action -----
  let dangerKey = '';
  // d: null or { level: 'lethal' | 'armed' | 'front' | 'safe' | 'incoming', title, text }
  function setDanger(d) {
    const el = $('danger');
    const key = d ? d.level + d.title + d.text : '';
    if (key === dangerKey) return;
    dangerKey = key;
    el.classList.toggle('hidden', !d);
    if (!d) return;
    el.dataset.l = d.level;
    $('dangerTitle').textContent = d.title;
    $('dangerText').textContent = d.text;
  }
  function setPrompt(t) {
    const el = $('prompt');
    el.classList.toggle('hidden', !t);
    if (t) $('promptText').textContent = t;
  }
  function showKia(r) {
    const el = $('kia');
    el.classList.remove('hidden', 'out');
    $('kiaWhat').textContent = r.what;
    $('kiaDist').textContent = r.dist;
    $('kiaCause').textContent = r.cause;
    $('kiaPs').textContent = r.ps;
  }
  function setKiaCount(s) { $('kiaCount').textContent = s > 0 ? `RESPAWN IN BUNKER 1 · ${Math.ceil(s)}` : 'RESPAWNING…'; }
  function hideKia() { const el = $('kia'); el.classList.add('out'); setTimeout(() => { if (el.classList.contains('out')) el.classList.add('hidden'); }, 700); }

  function setObserver(r, predicted) {
    const st = $('obsStatus');
    if (!r) {
      st.dataset.s = 'SAFE';
      $('obsStatusText').textContent = 'NO DEVICE';
      ['iDist', 'iZ', 'iPs', 'iArr', 'iTd', 'iWind', 'iQ', 'iSpl'].forEach(id => $(id).textContent = '—');
      return;
    }
    st.dataset.s = r.status;
    $('obsStatusText').textContent = (predicted ? 'PREDICTED · ' : '') + r.status;
    $('iDist').textContent = P.fmtDist(r.R);
    $('iZ').textContent = r.Z.toFixed(r.Z < 10 ? 2 : 1) + ' m/kg⅓';
    $('iPs').textContent = P.fmtPressure(r.ps);
    $('iPs').classList.toggle('hot', r.ps > 7);
    $('iArr').textContent = r.arrLabel;
    $('iTd').textContent = P.fmtTime(r.td);
    $('iWind').textContent = r.wind >= 1 ? (r.wind * 3.6).toFixed(0) + ' km/h' : '< 4 km/h';
    const cal = r.q / 41840;
    $('iQ').textContent = cal >= 0.01 ? cal.toFixed(cal < 1 ? 2 : 1) + ' cal/cm²' : '≈ 0';
    $('iQ').classList.toggle('hot', cal > 3);
    $('iSpl').textContent = Math.round(r.spl) + ' dB';
    $('iSpl').classList.toggle('hot', r.spl > 140);
  }

  function setLive(d) {
    if (!d) { ['iFb', 'iTemp', 'iShock', 'iCloud', 'iCrater'].forEach(id => $(id).textContent = '—'); $('iTempSw').style.background = '#222'; $('iTempSw').style.color = 'transparent'; return; }
    $('iFb').textContent = d.fbR > 0 ? P.fmtDist(d.fbR) + ' radius' : 'gone';
    $('iTemp').textContent = d.T > 600 ? Math.round(d.T).toLocaleString('en-US') + ' K' : 'ambient';
    const c = P.blackbodyRGB(Math.max(d.T, 900));
    const css = `rgb(${c.map(v => Math.round(v * 255)).join(',')})`;
    $('iTempSw').style.background = d.T > 900 ? css : '#222';
    $('iTempSw').style.color = d.T > 900 ? css : 'transparent';
    $('iShock').textContent = d.shockR < d.shockMax ? P.fmtDist(d.shockR) + ' · ' + P.fmtPressure(d.shockPs).split(' / ')[0] : 'passed';
    $('iCloud').textContent = P.fmtDist(d.cloudH) + ' / ' + P.fmtDist(d.cloudTop);
    $('iCrater').textContent = d.craterR > 0 ? P.fmtDist(d.craterR) + ' × ' + P.fmtDist(d.craterD) + ' deep' : 'none';
  }

  return { setMoveText, setDanger, setPrompt, showKia, setKiaCount, hideKia,
    setSelected, setArmed, setRange, setClock, setWind, setFps, setMoveSpeed, setObserver, setLive, setView, setTime, log, drawScope,
    setTool, renderChain, setLocked, setLockHint, setAim, setRocketInfo, setGauge, setSpaceTag,
    openModal, renderSettings, renderSaves, flashSaved, setStats, setFpsVisible,
    refreshEconomy, openShop, renderShop, showReport, floatText, banner };
}
