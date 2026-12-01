'use strict';
// Menus, the HUD and all the panels (Mags' trader, storage, vehicles, pause, settings, help, map).
RS.UI = (() => {
    const U = {};
    const D = RS.D, M = RS.Map;
    const $ = id => document.getElementById(id);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const money = n => '$' + Math.round(n).toLocaleString('en-US');
    U.money = money;
    let panel = null;          // { kind, tab, ... }
    let magsLine = '';
    let keepQuest = true;
    try { keepQuest = localStorage.getItem('rs_keep') !== '0'; } catch (e) {}
    U.bestPage = 'runner';

    // ---------- screens ----------
    U.screen = id => {
        document.querySelectorAll('.screen').forEach(s => s.classList.toggle('show', s.id === id));
        $('hud').classList.toggle('hidden', id !== null);
    };
    U.menuMsg = (t, bad) => { const m = $('menu-msg'); m.textContent = t || ''; m.className = bad ? 'bad' : ''; };

    // ---------- toasts ----------
    U.toast = (text, kind) => {
        const box = $('toasts');
        const el = document.createElement('div');
        el.className = 'toast ' + (kind || 'info');
        el.textContent = text;
        box.appendChild(el);
        while (box.children.length > 6) box.firstChild.remove();
        setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 400); }, kind === 'best' || kind === 'warn' ? 5500 : 4200);
        if (kind === 'bad') RS.Audio.play('error');
        if (kind === 'best') RS.Audio.play('best');
    };

    // ---------- grouping rats for lists ----------
    function group(list) {
        const m = new Map();
        list.forEach(it => { const k = D.ratKey(it); const g = m.get(k); if (g) g.n++; else m.set(k, { k, it, n: 1, price: D.price(it) }); });
        return [...m.values()].sort((a, b) => b.price - a.price);
    }
    const ratLine = (g, extra) => `<div class="row rat-row"><canvas class="pic" width="54" height="34" data-rat="${g.k}"></canvas><span class="nm">${esc(D.ratName(g.it))}</span><span class="cnt">×${g.n}</span><span class="pr">${money(g.price)}</span>${extra || ''}</div>`;
    function drawPics(root, dark) {
        root.querySelectorAll('canvas.pic').forEach(cv => {
            const [ty, fu, sz, ma, ex] = cv.dataset.rat.split('|');
            const c = cv.getContext('2d');
            c.clearRect(0, 0, cv.width, cv.height);
            const it = { ty, fu, sz, ma, ex };
            const sc = cv.height * 1.2 / Math.max(0.9, D.SIZES[sz].scale * 0.9);
            RS.R.drawRat(c, cv.width * 0.55, cv.height * 0.55, 0, it, { t: 1.3, s: sc, portrait: true });
            if (cv.dataset.locked) { c.globalCompositeOperation = 'source-atop'; c.fillStyle = 'rgba(10,10,14,0.92)'; c.fillRect(0, 0, cv.width, cv.height); c.globalCompositeOperation = 'source-over'; }
        });
    }

    // ---------- HUD ----------
    let promptText = '';
    U.prompt = t => { if (t !== promptText) { promptText = t; $('prompt').innerHTML = t; $('prompt').style.display = t ? '' : 'none'; } };
    U.hotbar = () => {
        const W = RS.G.W, p = W && W.players[RS.G.me];
        if (!p) return;
        const inv = p.inv || {}, tool = RS.Player.tool;
        const traps = (inv.t1 || 0) + (inv.t2 || 0) + (inv.t3 || 0);
        const trapTxt = [inv.t3 ? inv.t3 + ' iron' : '', inv.t2 ? inv.t2 + ' mesh' : '', inv.t1 ? inv.t1 + ' snap' : ''].filter(Boolean).join(' · ') || 'none';
        $('hotbar').innerHTML = [
            `<div class="slot ${tool === 'net' ? 'on' : ''}" data-tool="net"><b>1</b><span class="ic">🥅</span><span>${esc(D.NETS[p.net].name)}</span><small>click / Space</small></div>`,
            `<div class="slot ${tool === 'trap' ? 'on' : ''}" data-tool="trap"><b>2</b><span class="ic">🪤</span><span>${traps} trap${traps === 1 ? '' : 's'}</span><small>${trapTxt} · 🧀${inv.bait || 0}</small></div>`,
            `<div class="slot ${tool === 'lure' ? 'on' : ''}" data-tool="lure"><b>3</b><span class="ic">📢</span><span>${inv.lure || 0} lure${inv.lure === 1 ? '' : 's'}</span><small>throw at the mouse</small></div>`
        ].join('');
    };
    let hudT = 0;
    U.hud = (dt) => {
        const G = RS.G, W = G.W, p = W && W.players[G.me];
        if (!p) return;
        hudT -= dt;
        // stamina + noise every frame, the rest 5 times a second
        const st = $('stam').firstChild; st.style.width = RS.Player.stam + '%'; st.className = RS.Player.tired ? 'tired' : '';
        const mv = RS.Player.mv;
        const nz = $('noise');
        nz.textContent = p.seat ? (p.seat.s === 0 ? '🚂 Driving · WASD on the rails · E get off' : '🪑 Riding · you can swing the net · E get off') : p.push ? '🛒 Pushing the cart · E let go' : mv === 3 ? '🤫 Sneaking (quiet)' : mv === 2 ? '🏃 Running (loud!)' : '';
        nz.style.display = nz.textContent ? '' : 'none';
        // banner: trains and floods
        let ban = '', danger = false;
        W.trains.forEach(tr => {
            const L = M.lines[tr.i];
            const onIt = M.lineAt(RS.Player.x, RS.Player.y) === tr.i;
            if (tr.ph === 1) { ban = '🚇 Train on ' + L.name + ' in ' + Math.ceil(tr.t) + ' s' + (onIt ? ' — GET OFF THE TRACKS!' : ''); danger = danger || onIt; }
            else if (tr.ph === 2 && onIt) { ban = '🚇 TRAIN! Into an alcove or onto a platform!'; danger = true; }
        });
        if (!ban) W.floods.forEach(f => { if (f.ph === 1 || f.ph === 2) { const z = M.zones.find(o => o.id === f.id); ban = '💧 ' + (f.ph === 1 ? 'Water rising in ' : 'Flooded: ') + z.name; } });
        const b = $('banner');
        b.textContent = ban; b.style.display = ban ? '' : 'none'; b.classList.toggle('danger', danger);
        if (hudT > 0) return;
        hudT = 0.2;
        $('bank').innerHTML = money(W.bank) + '<small>party bank</small>';
        const n = Object.keys(W.players).length;
        $('room').textContent = RS.Sync.mode === 'off' ? 'Solo' : 'Room ' + RS.Sync.code + ' · ' + n + ' player' + (n > 1 ? 's' : '');
        const q = RS.Sim.currentQuest(W);
        $('quest-mini').innerHTML = q ? '<b>Mags wants:</b> ' + esc(q.need) + ' <span class="' + (RS.Sim.questCount(p, W) >= q.n ? 'ok' : '') + '">(' + Math.min(q.n, RS.Sim.questCount(p, W)) + '/' + q.n + ')</span>' : '';
        const cap = D.skill(p, 'pockets');
        $('bag-n').innerHTML = '🎒 Bag <b>' + p.bag.length + '/' + cap + '</b>' + (p.bag.length >= cap ? ' <span class="full">FULL</span>' : '');
        const rare = p.bag.filter(D.isRare).slice(-4);
        $('bag-list').textContent = rare.map(D.ratName).join(', ');
        U.hotbar();
        U.drawMini();
    };
    U.drawMini = () => { const c = $('mini'); RS.R.drawMinimap(c.getContext('2d'), c.width, c.height, false); };

    // ---------- panels ----------
    U.isOpen = () => !!panel;
    U.close = () => { panel = null; $('panel').classList.add('hidden'); RS.Audio.play('click'); };
    function open(kind, extra) {
        panel = Object.assign({ kind }, extra || {});
        $('panel').classList.remove('hidden');
        U.refresh(true);
    }
    U.openTrader = tab => { magsLine = D.MAGS_LINES[Math.random() * D.MAGS_LINES.length | 0]; open('trader', { tab: tab || 'sell' }); };
    U.openStorage = () => open('storage');
    U.openVehicle = id => open('vehicle', { id });
    U.openPause = () => open('pause');
    U.openSettings = () => open('settings');
    U.openHelp = () => open('help');
    U.openMap = () => open('map');
    U.openStory = id => open('story', { id });
    U.panelKind = () => panel && panel.kind;
    U.panelVehicle = () => panel && panel.id;

    const TABS = [['sell', 'Sell'], ['jobs', 'Jobs'], ['catchers', 'Catchers'], ['vehicles', 'Vehicles'], ['storage', 'Storage'], ['skills', 'Skills'], ['bestiary', 'Bestiary'], ['story', 'Story']];
    U.refresh = (first) => {
        if (!panel) return;
        const body = $('panel-body'), scroll = first ? 0 : body.scrollTop;
        const W = RS.G.W, p = W && W.players[RS.G.me];
        let title = '', tabs = '', html = '';
        $('panel').dataset.kind = panel.kind;
        if (panel.kind === 'trader' && p) {
            title = '🔥 Mags\' Signal Room <span class="bank-chip">' + money(W.bank) + '</span>';
            tabs = TABS.map(([k, n]) => `<button class="tab ${panel.tab === k ? 'on' : ''}" data-tab="${k}">${n}</button>`).join('');
            html = `<p class="mags">“${esc(magsLine)}”</p>` + traderTab(panel.tab, W, p);
        } else if (panel.kind === 'storage' && p) { title = '📦 Storage'; html = storageHtml(W, p); }
        else if (panel.kind === 'vehicle' && p) {
            const v = W.vehicles.find(o => o.id === panel.id);
            if (!v || v.gone) { U.close(); return; }
            title = '🚃 ' + D.VEHICLES[v.kind].name; html = vehicleHtml(W, p, v);
        }
        else if (panel.kind === 'pause') { title = 'Paused'; html = pauseHtml(); }
        else if (panel.kind === 'settings') { title = 'Settings'; html = settingsHtml(); }
        else if (panel.kind === 'help') { title = 'How to play'; html = helpHtml(); }
        else if (panel.kind === 'map') { title = 'Map of the Old Line'; html = '<canvas id="bigmap" width="980" height="560"></canvas><p class="muted">Orange dot: Mags. Yellow squares: vehicles. Red: trains. Blue: flooding. Grey dots: traps (green = a rat inside).</p>'; }
        else if (panel.kind === 'story') { const s = D.STORY[panel.id]; title = '📖 ' + (s ? s.title : ''); html = s ? `<p class="story">${esc(s.text)}</p><p class="muted">— Mags</p><div class="btns"><button data-a="close" class="pri">Close</button></div>` : ''; }
        $('panel-title').innerHTML = title;
        $('panel-tabs').innerHTML = tabs;
        $('panel-tabs').style.display = tabs ? '' : 'none';
        body.innerHTML = html;
        drawPics(body);
        body.scrollTop = scroll;
        if (panel.kind === 'map') U.drawBigMap();
    };
    U.drawBigMap = () => { const c = $('bigmap'); if (c) RS.R.drawMinimap(c.getContext('2d'), c.width, c.height, true); };

    // ---------- trader tabs ----------
    function traderTab(tab, W, p) {
        const haggle = D.skill(p, 'haggle');
        if (tab === 'sell') {
            const q = RS.Sim.currentQuest(W);
            const bagG = group(p.bag), stoG = group(W.storage);
            const total = l => money(l.reduce((s, it) => s + Math.round(D.price(it) * haggle), 0));
            let h = `<label class="chk"><input type="checkbox" id="keep-q" ${keepQuest ? 'checked' : ''}> Keep the rats Mags' job needs${q ? ' (' + esc(q.need) + ')' : ''}</label>`;
            h += `<h3>Your bag <small>${p.bag.length} rats · ${total(p.bag)}</small></h3>`;
            h += bagG.length ? bagG.map(g => ratLine(g, `<button class="sm" data-a="sellone" data-src="bag" data-k="${g.k}">Sell</button>`)).join('') + `<div class="btns"><button class="pri" data-a="sell" data-src="bag">Sell the bag</button></div>` : '<p class="muted">Empty. Go catch something!</p>';
            h += `<h3>Storage <small>${W.storage.length} rats · ${total(W.storage)}</small></h3>`;
            h += stoG.length ? stoG.map(g => ratLine(g, `<button class="sm" data-a="sellone" data-src="storage" data-k="${g.k}">Sell</button>`)).join('') + `<div class="btns"><button class="pri" data-a="sell" data-src="storage">Sell the storage</button></div>` : '<p class="muted">The storage is empty.</p>';
            W.vehicles.filter(v => !v.gone && v.cargo.length && Math.hypot(v.x - M.mags.x, v.y - M.mags.y) < 12).forEach(v => {
                h += `<h3>${esc(D.VEHICLES[v.kind].name)} cargo <small>${v.cargo.length} rats · ${total(v.cargo)}</small></h3><div class="btns"><button class="pri" data-a="sell" data-src="cargo" data-vid="${v.id}">Sell the cargo</button></div>`;
            });
            if (haggle > 1) h += `<p class="muted">Haggler: you get ×${haggle} when you sell.</p>`;
            return h;
        }
        if (tab === 'jobs') {
            const q = RS.Sim.currentQuest(W);
            let h = '';
            if (q) {
                const have = RS.Sim.questCount(p, W);
                h += `<div class="quest"><div class="qt">${q.main ? 'Job ' + (q.idx + 1) + ' of ' + D.QUESTS.length : 'Odd job'}: <b>${esc(q.title)}</b></div>
                    <p class="ask">“${esc(q.ask)}”</p>
                    <div class="qrow"><span>Wanted: <b>${esc(q.need)}</b></span><span class="${have >= q.n ? 'ok' : ''}">You have ${Math.min(have, q.n)}/${q.n} (bag + storage)</span></div>
                    <div class="qrow"><span>Reward: <b>${esc(q.rtext)}</b></span></div>
                    <div class="btns"><button class="pri" data-a="quest" ${have >= q.n ? '' : 'disabled'}>Hand them over</button></div></div>`;
            }
            const done = W.quest.i;
            h += `<h3>Done <small>${Math.min(done, D.QUESTS.length)}/${D.QUESTS.length} jobs · ${W.story.length}/${D.STORY_KEYS.length} story pages</small></h3>`;
            h += D.QUESTS.slice(0, done).map(qq => `<div class="row done">✔ ${esc(qq.title)} <small>${esc(qq.need)}</small></div>`).join('') || '<p class="muted">Nothing yet.</p>';
            if (W.ended) h += '<p class="good">You finished the Subway story! The Sewers come in a later update.</p>';
            h += '<p class="muted">Job rewards only come from handing over the rats Mags asks for. Selling never gives them.</p>';
            return h;
        }
        if (tab === 'catchers') {
            let h = '<h3>Nets <small>yours only</small></h3>';
            D.NETS.forEach((n, i) => {
                const st = i === p.net ? '<span class="tag on">In your hands</span>' : i < p.net ? '<span class="tag">Older</span>' : `<button data-a="buy" data-what="net" data-i="${i}">Buy ${money(n.price)}</button>`;
                h += `<div class="row item"><div><b>${esc(n.name)}</b><small>${esc(n.desc)} Reach ${n.reach} m.</small></div>${st}</div>`;
            });
            h += '<h3>Traps <small>placed with 2, bait goes in by itself</small></h3>';
            [1, 2, 3].forEach(t => {
                const T = D.TRAPS[t], locked = T.unlock && !W.unlocks[T.unlock];
                const qn = D.QUESTS.findIndex(q => q.reward.unlock === T.unlock);
                h += `<div class="row item"><div><b>${esc(T.name)}</b> <small class="have">you have ${p.inv['t' + t] || 0}</small><small>${esc(T.desc)}</small></div>` +
                    (locked ? `<span class="tag">Unlocks with Mags' job “${esc(D.QUESTS[qn].title)}”</span>` : `<span><button data-a="buy" data-what="trap" data-tier="${t}" data-n="1">Buy 1 · ${money(T.price)}</button> <button data-a="buy" data-what="trap" data-tier="${t}" data-n="5">5 · ${money(T.price * 5)}</button></span>`) + '</div>';
            });
            h += '<h3>Supplies</h3>';
            ['bait', 'lure'].forEach(k => {
                const it = D.ITEMS[k];
                h += `<div class="row item"><div><b>${esc(it.name)}</b> <small class="have">you have ${p.inv[k] || 0}</small><small>${esc(it.desc)}</small></div><button data-a="buy" data-what="${k}">Buy ${money(it.price)}</button></div>`;
            });
            return h;
        }
        if (tab === 'vehicles') {
            let h = '<p class="muted">Vehicles belong to the whole party. Rail vehicles wait at the depot on the Service Line, right outside the camp door.</p>';
            D.VEH_KEYS.forEach(k => {
                const def = D.VEHICLES[k], v = W.vehicles.find(o => o.kind === k);
                const price = Math.round(def.price * (W.discounts[k] ? 0.5 : 1));
                const st = W.owned[k] ? (v && v.gone ? `<span class="tag bad">Wrecked · back in ${Math.ceil(v.gone)} s</span>` : '<span class="tag on">Owned</span>')
                    : `<button data-a="buy" data-what="veh" data-kind="${k}">Buy ${money(price)}${W.discounts[k] ? ' (half price!)' : ''}</button>`;
                const freeQ = D.QUESTS.find(q => q.reward.free === k);
                h += `<div class="row item"><div><b>${esc(def.name)}</b><small>${esc(def.desc)}</small>${!W.owned[k] && freeQ ? `<small class="good">Or get it free from Mags' job “${esc(freeQ.title)}”.</small>` : ''}</div>${st}</div>`;
            });
            return h;
        }
        if (tab === 'storage') {
            const cur = D.STORAGE[W.storageLv], next = D.STORAGE[W.storageLv + 1];
            let h = `<p>The storage cages hold <b>${W.storage.length}/${cur.cap}</b> rats. Rats in storage never go bad, and they count for Mags' jobs.</p>`;
            h += next ? `<div class="row item"><div><b>Bigger cages</b><small>Room for ${next.cap} rats.</small></div><button data-a="buy" data-what="storage">Upgrade ${money(next.price)}</button></div>` : '<p class="good">The storage is as big as it gets.</p>';
            h += `<div class="row item"><div><b>Lockbox</b><small>Thieves sneak into the camp when nobody's home and open a cage. A lockbox stops them.</small></div>${W.perks.lockbox ? '<span class="tag on">Fitted</span>' : `<button data-a="buy" data-what="lockbox">Buy ${money(D.LOCKBOX_PRICE)}</button>`}</div>`;
            const perks = Object.keys(W.perks).filter(k => W.perks[k]);
            if (perks.length) h += '<h3>Party perks</h3>' + perks.map(k => `<div class="row">✔ ${esc(D.PERKS[k] || k)}</div>`).join('');
            return h;
        }
        if (tab === 'skills') {
            let h = '<p class="muted">Skills are yours only. They are paid from the party bank.</p>';
            D.SKILL_KEYS.forEach(k => {
                const sk = D.SKILLS[k], lv = p.skills[k] || 0, max = sk.prices.length;
                const dots = Array.from({ length: max }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('');
                h += `<div class="row item"><div><b>${esc(sk.name)}</b> <span class="dots">${dots}</span><small>${esc(sk.desc)} Now: ${esc(sk.fmt(sk.vals[lv]))}${lv < max ? ' → ' + esc(sk.fmt(sk.vals[lv + 1])) : ''}</small></div>` +
                    (lv < max ? `<button data-a="buy" data-what="skill" data-k="${k}">Level ${lv + 1} · ${money(sk.prices[lv])}</button>` : '<span class="tag on">Max</span>') + '</div>';
            });
            return h;
        }
        if (tab === 'bestiary') return bestiaryHtml(W);
        if (tab === 'story') {
            if (!W.story.length) return '<p class="muted">Mags tells you about herself as you finish her jobs.</p>';
            return W.story.map(id => `<div class="row item"><div><b>${esc(D.STORY[id].title)}</b></div><button data-a="story" data-id="${id}">Read</button></div>`).join('');
        }
        return '';
    }

    function bestiaryHtml(W) {
        const ty = U.bestPage;
        const entries = D.bestEntries(ty);
        const found = entries.filter(e => W.best[e.k]).length;
        let h = '<div class="subtabs">' + D.TYPE_KEYS.map(k => {
            const n = D.bestEntries(k).filter(e => W.best[e.k]).length;
            return `<button class="tab ${k === ty ? 'on' : ''}" data-best="${k}">${D.TYPES[k].name} <small>${n}/16</small></button>`;
        }).join('') + '</div>';
        const pg = D.BEST_PAGES[ty];
        h += `<div class="best-head"><p>${esc(D.TYPES[ty].desc)}</p><div class="bar"><i style="width:${found / entries.length * 100}%"></i></div>
              <small>${found}/${entries.length} found · Complete the page: ${esc(pg.text)} + ${money(pg.money)} ${W.bestDone[ty] ? '<b class="good">✔ done</b>' : ''}</small></div>`;
        const sections = [['base', 'The rat'], ['fu', 'Coats'], ['sz', 'Sizes'], ['ma', 'Materials'], ['ex', 'Oddities']];
        sections.forEach(([cat, name]) => {
            const list = entries.filter(e => e.cat === cat);
            const sec = D.BEST_SECTIONS[cat];
            h += `<h3>${name}${sec ? ` <small>all of them: +${money(sec.money)} ${W.bestDone[ty + ':' + cat] ? '✔' : ''}</small>` : ''}</h3><div class="best-grid">`;
            list.forEach(e => {
                const it = { ty, fu: 'brown', sz: 'normal', ma: 'none', ex: 'none' };
                if (cat !== 'base') it[cat] = e.val;
                const got = W.best[e.k];
                const tbl = { fu: D.FURS, sz: D.SIZES, ma: D.MATS, ex: D.EXTRAS }[cat];
                const def = tbl ? tbl[e.val] : null;
                const nm = cat === 'base' ? D.TYPES[ty].name : def.name + ' ' + D.TYPES[ty].name;
                const mult = def ? '×' + def.mult : 'base ' + money(D.TYPES[ty].base);
                const desc = def && def.desc ? def.desc : '';
                h += `<div class="best ${got ? 'got' : 'locked'}"><canvas class="pic" width="90" height="56" data-rat="${D.ratKey(it)}" ${got ? '' : 'data-locked="1"'}></canvas>
                    <b>${got ? esc(nm) : '???'}</b><small>${got ? esc(mult) + ' · e.g. ' + money(D.price(it)) : 'Not caught yet'}</small>
                    ${got && desc ? `<small class="desc">${esc(desc)}</small>` : ''}${got ? `<small class="by">first caught by ${esc(got.by)}</small>` : ''}</div>`;
            });
            h += '</div>';
        });
        return h;
    }

    function storageHtml(W, p) {
        const cap = D.STORAGE[W.storageLv].cap;
        let h = `<p>Storage: <b>${W.storage.length}/${cap}</b> rats. Your bag: <b>${p.bag.length}</b>.</p>`;
        h += `<div class="btns"><button class="pri" data-a="deposit" ${p.bag.length ? '' : 'disabled'}>Put your bag in the storage</button></div>`;
        RS.Sim.vehicleNearStorage(W).filter(v => v.cargo.length).forEach(v => {
            h += `<div class="btns"><button data-a="veh" data-op="toStorage" data-id="${v.id}">Unload the ${esc(D.VEHICLES[v.kind].name)} (${v.cargo.length})</button></div>`;
        });
        if (!W.perks.lockbox) h += '<p class="warn">Without a Lockbox, Thieves sneak in and open cages when nobody is in the camp.</p>';
        const g = group(W.storage);
        h += '<h3>In the cages</h3>' + (g.length ? g.map(x => ratLine(x)).join('') : '<p class="muted">Empty.</p>');
        h += '<p class="muted">Sell from the storage at Mags (Sell tab). Upgrade it in her Storage tab.</p>';
        return h;
    }

    function vehicleHtml(W, p, v) {
        const def = D.VEHICLES[v.kind];
        const used = v.rack[1] + v.rack[2] + v.rack[3];
        let h = `<p class="muted">${esc(def.desc)}</p><p>Cargo <b>${v.cargo.length}/${def.cargo}</b> rats · Trap rack <b>${used}/${def.rack}</b> (${v.rack[1]} snap, ${v.rack[2]} mesh, ${v.rack[3]} iron)</p><div class="btns">`;
        if (def.rail) {
            h += `<button class="pri" data-a="veh" data-op="drive" data-id="${v.id}" ${v.seats[0] == null ? '' : 'disabled'}>${v.seats[0] == null ? 'Drive' : 'Someone is driving'}</button>`;
            if (def.seats > 1) h += `<button data-a="veh" data-op="ride" data-id="${v.id}" ${v.seats.some((s, i) => i > 0 && s == null) ? '' : 'disabled'}>Ride (swing the net)</button>`;
        } else {
            h += v.push === RS.G.me ? `<button class="pri" data-a="veh" data-op="release" data-id="${v.id}">Let go</button>` : `<button class="pri" data-a="veh" data-op="push" data-id="${v.id}" ${v.push != null ? 'disabled' : ''}>Push it</button>`;
        }
        h += `<button data-a="veh" data-op="unload" data-id="${v.id}" ${p.bag.length ? '' : 'disabled'}>Load your bag (${p.bag.length})</button></div>`;
        h += '<h3>Trap rack</h3><div class="btns">';
        [1, 2, 3].forEach(t => {
            if (v.rack[t]) h += `<button class="sm" data-a="veh" data-op="take" data-tier="${t}" data-id="${v.id}">Take a ${D.TRAPS[t].name}</button>`;
            if (p.inv['t' + t] > 0) h += `<button class="sm" data-a="veh" data-op="put" data-tier="${t}" data-id="${v.id}">Put a ${D.TRAPS[t].name} on the rack</button>`;
        });
        h += '</div>';
        if (Math.hypot(v.x - M.storage.x, v.y - M.storage.y) <= 9 && v.cargo.length) h += `<div class="btns"><button data-a="veh" data-op="toStorage" data-id="${v.id}">Move the cargo into the storage</button></div>`;
        if (def.rail) h += '<p class="muted">Driving: WASD along the rails. Press sideways at a crossing to turn. Trains smash vehicles on Line 1 and Line 2. The Service Line has no trains.</p>';
        return h;
    }

    function pauseHtml() {
        const code = RS.Sync.code;
        return `${code ? `<p>Room code: <b class="code">${code}</b> <button class="sm" data-a="copy">Copy</button></p><p class="muted">Friends can join at any time with this code (Join co-op).</p>` : '<p class="muted">Playing solo. To play with friends, go back to the menu and pick Host co-op. Your progress is kept.</p>'}
            <div class="btns col"><button class="pri" data-a="close">Resume</button><button data-a="help">How to play</button><button data-a="settings">Settings</button><button data-a="leave">${RS.Sync.mode === 'client' ? 'Leave the game' : 'Save and quit to the menu'}</button></div>`;
    }
    function settingsHtml() {
        return `<label class="rng">Sound volume <input type="range" min="0" max="1" step="0.05" value="${RS.Audio.vol}" data-set="vol"></label>
            <label class="rng">Tunnel ambience <input type="range" min="0" max="1" step="0.05" value="${RS.Audio.music}" data-set="amb"></label>
            <label class="rng">Zoom <input type="range" min="0.6" max="1.6" step="0.05" value="${RS.R.cam.zoom}" data-set="zoom"></label>
            <div class="btns"><button class="pri" data-a="${RS.G.scene === 'play' ? 'pause' : 'close'}">Done</button></div>`;
    }
    function helpHtml() {
        const k = (a, b) => `<div class="row"><span class="key">${a}</span><span>${b}</span></div>`;
        return `<div class="help">
            ${k('WASD', 'Move (and drive along the rails)')}${k('Shift', 'Run (loud!)')}${k('C / Ctrl', 'Sneak (quiet: creep up on Sleepers)')}
            ${k('Mouse', 'Aim')}${k('Left click', 'Use the tool in your hand')}${k('Space', 'Swing the net, whatever you hold')}
            ${k('1 2 3 / Q', 'Net · Trap · Lure')}${k('E', 'Talk to Mags, storage, vehicles, empty or bait a trap, get off')}${k('X', 'Pick a trap back up')}
            ${k('M', 'Big map')}${k('H', 'Horn (Railcar)')}${k('Mouse wheel', 'Zoom')}${k('Esc', 'Pause')}
            </div>
            <h3>The basics</h3>
            <p>Catch rats with your net, traps and lures, then sell them to <b>Mags</b> in her Signal Room. The money goes into the party bank. Spend it on better nets, traps, vehicles, storage and skills.</p>
            <p><b>Rats notice you.</b> Running is loud and wakes Sleepers. Sneak (C) to get close. Runners see you from far away and run for the nearest hole, so put a trap between them and their nest. A baited trap pulls rats in, and a Sound Lure pulls them from further away.</p>
            <p><b>Mutations</b> make rats worth more: Small, Big and Huge sizes, metal coats from Rusty to Diamond and Rainbow, and Glowing or Ghost rats. A Big rat needs a Sturdy Net, a Huge one a Steel Net or an Iron Cage. Small ones slip out of Snap Cages.</p>
            <p><b>Trains</b> run on Line 1 and Line 2. When the red lights flash, get into an alcove (yellow box) or onto a platform. A train knocks you down and half your bag runs away. It smashes vehicles and traps too.</p>
            <p><b>Water</b> rises in the Drainage Hall and the Pump Room now and then. It slows you down, but fresh rats wash in when it drains.</p>
            <p><b>Mags' jobs</b> give special rewards and her story. New rats go in her <b>bestiary</b>. Finish a page for a perk for the whole party.</p>`;
    }

    // ---------- clicks inside panels ----------
    function onPanelClick(e) {
        const tab = e.target.closest('[data-tab]');
        if (tab) { panel.tab = tab.dataset.tab; RS.Audio.play('click'); U.refresh(true); return; }
        const bp = e.target.closest('[data-best]');
        if (bp) { U.bestPage = bp.dataset.best; RS.Audio.play('click'); U.refresh(true); return; }
        const b = e.target.closest('[data-a]');
        if (!b || b.disabled) return;
        const a = b.dataset.a, ds = b.dataset;
        RS.Audio.play('click');
        switch (a) {
            case 'close': U.close(); return;
            case 'pause': U.openPause(); return;
            case 'help': U.openHelp(); return;
            case 'settings': U.openSettings(); return;
            case 'leave': U.close(); RS.G.quitToMenu(); return;
            case 'copy': try { navigator.clipboard.writeText(RS.Sync.code); U.toast('Room code copied.', 'info'); } catch (er) {} return;
            case 'story': U.openStory(ds.id); return;
            case 'sell': RS.Sync.act('sell', { src: ds.src, vid: ds.vid ? +ds.vid : undefined, keep: keepQuest }); return;
            case 'sellone': RS.Sync.act('sell', { src: ds.src, only: [ds.k], keep: false }); return;
            case 'quest': RS.Sync.act('quest', {}); return;
            case 'deposit': RS.Sync.act('deposit', {}); return;
            case 'buy': RS.Sync.act('buy', { what: ds.what, i: ds.i != null ? +ds.i : undefined, tier: ds.tier ? +ds.tier : undefined, n: ds.n ? +ds.n : undefined, kind: ds.kind, k: ds.k }); return;
            case 'veh': {
                RS.Sync.act('veh', { id: +ds.id, op: ds.op, tier: ds.tier ? +ds.tier : undefined });
                if (ds.op === 'drive' || ds.op === 'ride' || ds.op === 'push' || ds.op === 'release') U.close();
                return;
            }
        }
    }
    function onPanelInput(e) {
        const el = e.target;
        if (el.id === 'keep-q') { keepQuest = el.checked; try { localStorage.setItem('rs_keep', keepQuest ? '1' : '0'); } catch (er) {} return; }
        const s = el.dataset.set;
        if (s === 'vol') RS.Audio.setVol(+el.value);
        else if (s === 'amb') RS.Audio.setAmb(+el.value);
        else if (s === 'zoom') { RS.R.cam.zoom = +el.value; try { localStorage.setItem('rs_zoom', el.value); } catch (er) {} }
    }

    // ---------- map select ----------
    U.renderMaps = () => {
        const W = RS.G.W;
        $('room-maps').innerHTML = RS.Sync.mode === 'host' ? `Room code <b class="code">${RS.Sync.code}</b> · friends can join now` : '';
        $('map-list').innerHTML = D.MAPS.map(m => {
            const open = m.open || (m.id === 'sewers' && false);
            return `<div class="map-card ${open ? '' : 'locked'}" data-map="${m.id}"><div class="map-art map-${m.id}"></div><h3>${esc(m.name)}</h3><p>${esc(m.blurb)}</p>${open ? `<div class="btns"><button class="pri" data-go="${m.id}">Play</button><button data-intro="${m.id}">Watch the intro</button></div>` : '<span class="tag">🔒 Locked</span>'}</div>`;
        }).join('');
        if (W && W.ended) $('map-list').insertAdjacentHTML('beforeend', '');
    };

    U.saveInfo = save => {
        const el = $('save-info');
        if (!save) { el.textContent = 'No saved game yet. Your progress saves by itself.'; return; }
        const best = Object.keys(save.best || {}).length;
        el.innerHTML = `Saved game: <b>${money(save.bank || 0)}</b> · job ${Math.min((save.quest && save.quest.i) || 0, D.QUESTS.length)}/${D.QUESTS.length} · ${best} bestiary entries`;
    };

    U.init = () => {
        $('panel-body').addEventListener('click', onPanelClick);
        $('panel-tabs').addEventListener('click', onPanelClick);
        $('panel-body').addEventListener('input', onPanelInput);
        $('panel-body').addEventListener('change', onPanelInput);
        $('panel-x').addEventListener('click', () => U.close());
        $('panel').addEventListener('mousedown', e => { if (e.target.id === 'panel') U.close(); });
        $('hotbar').addEventListener('click', e => { const s = e.target.closest('[data-tool]'); if (s) RS.Player.setTool(s.dataset.tool); });
        $('map-list').addEventListener('click', e => {
            const go = e.target.closest('[data-go]'); if (go) { RS.G.enterMap(go.dataset.go, false); return; }
            const intro = e.target.closest('[data-intro]'); if (intro) RS.G.enterMap(intro.dataset.intro, true);
        });
        $('ver').textContent = RS.VERSION;
    };
    return U;
})();
