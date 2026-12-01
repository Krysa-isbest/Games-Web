'use strict';
// The game itself: screens, input, the main loop, saving, and the glue between sim, sync, render and UI.
// Scenes: 'menu' -> 'select' (map choice; host or solo) or 'wait' (friend) -> 'play'.
RS.G = (() => {
    const G = { scene: 'menu', W: null, me: 0, mapId: 'subway', lastError: null, chatting: false };
    const D = RS.D, M = RS.Map;
    const $ = id => document.getElementById(id);
    const SAVE_KEY = 'rs_save_v1';

    // ---------- input ----------
    const keys = new Set();
    G.input = { mx: innerWidth / 2, my: innerHeight / 2, key: k => keys.has(k) };
    G.panelOpen = () => RS.UI.isOpen() || RS.Cutscene.running();

    // ---------- saving (host or solo only: the world lives on the host) ----------
    function loadSave() { try { const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); return s && s.v === 1 ? s : null; } catch (e) { return null; } }
    function writeSave() {
        if (RS.Sync.mode === 'client' || !RS.Sim.world()) return;
        try { localStorage.setItem(SAVE_KEY, JSON.stringify(RS.Sim.save())); } catch (e) { /* storage full or blocked */ }
    }
    G.writeSave = writeSave;
    const myName = () => ($('player-name').value || '').trim().slice(0, 16) || 'Catcher';

    // ---------- starting ----------
    function startWorld() {
        RS.Sim.newWorld(loadSave());
        G.W = RS.Sim.world();
        G.me = 0;
        RS.Sim.addPlayer(0, myName());
    }
    G.startSolo = () => {
        RS.Audio.unlock();
        try { localStorage.setItem('rs_name', myName()); } catch (e) {}
        RS.Sync.close();
        startWorld();
        toSelect();
    };
    G.startHost = async () => {
        RS.Audio.unlock();
        G.lastError = null;
        try { localStorage.setItem('rs_name', myName()); } catch (e) {}
        RS.UI.menuMsg('Opening a room…');
        setMenuBusy(true);
        try {
            startWorld();
            await RS.Sync.host();
            RS.UI.menuMsg('');
            toSelect();
        } catch (e) {
            RS.Sync.close();
            G.lastError = e.message || String(e);
            RS.UI.menuMsg(G.lastError, true);
        } finally { setMenuBusy(false); }
    };
    G.startJoin = async () => {
        RS.Audio.unlock();
        G.lastError = null;
        const code = ($('join-code').value || '').trim().toUpperCase();
        try { localStorage.setItem('rs_name', myName()); } catch (e) {}
        RS.UI.menuMsg('Connecting to ' + code + '…');
        setMenuBusy(true);
        try {
            await RS.Sync.join(code, myName());
            RS.UI.menuMsg('');
        } catch (e) {
            RS.Sync.close();
            G.lastError = e.message || String(e);
            RS.UI.menuMsg(G.lastError, true);
        } finally { setMenuBusy(false); }
    };
    function setMenuBusy(b) { ['btn-solo', 'btn-host', 'btn-join', 'btn-join-go'].forEach(id => { $(id).disabled = b; }); }

    function toSelect() {
        G.scene = 'select';
        RS.UI.renderMaps();
        RS.UI.screen('s-maps');
        RS.Sync.scene('select');
    }
    // host / solo picked a map
    G.enterMap = (id, forceIntro) => {
        if (RS.Sync.mode === 'client') return;
        G.mapId = id;
        const seen = (() => { try { return localStorage.getItem('rs_seen_' + id) === '1'; } catch (e) { return false; } })();
        if (!seen || forceIntro) playIntro(id, () => G.play());
        else G.play();
    };
    function playIntro(id, then) {
        RS.UI.screen('none');
        $('hud').classList.add('hidden');
        try { localStorage.setItem('rs_seen_' + id, '1'); } catch (e) {}
        RS.Cutscene.play(id, then);
    }
    G.play = () => {
        G.scene = 'play';
        RS.UI.screen(null);
        const p = G.W.players[G.me];
        RS.Player.reset(p ? p.x : M.spawn.x, p ? p.y : M.spawn.y);
        RS.R.cam.x = RS.Player.x; RS.R.cam.y = RS.Player.y;
        RS.Sync.scene('play');
        RS.UI.hotbar();
        let helped = true;
        try { helped = localStorage.getItem('rs_helped') === '1'; localStorage.setItem('rs_helped', '1'); } catch (e) {}
        if (!helped) { setTimeout(() => { if (G.scene === 'play' && !RS.UI.isOpen()) RS.UI.toast('Talk to Mags (the orange dot) with E. Catch rats with the net: left click or Space. "How to play" is in the pause menu (Esc).', 'info'); }, 1200); }
    };
    // friend side
    G.onWelcome = m => {
        RS.UI.menuMsg('');
        if (m.name) $('player-name').value = m.name;
        if (m.scene === 'play') clientPlay(); else toWait();
    };
    G.onScene = scene => {
        if (RS.Sync.mode !== 'client') return;
        if (scene === 'play' && G.scene !== 'play') clientPlay();
        else if (scene === 'select' && G.scene === 'play') toWait();
    };
    function toWait() { G.scene = 'wait'; RS.UI.screen('s-wait'); $('wait-text').textContent = 'The host is choosing a map. You\'ll go in together.'; }
    function clientPlay() {
        const seen = (() => { try { return localStorage.getItem('rs_seen_subway') === '1'; } catch (e) { return false; } })();
        if (!seen) { G.scene = 'cutscene'; playIntro('subway', () => G.play()); }
        else G.play();
    }
    G.onState = () => { /* panels refresh themselves when what they show changes (see loop) */ };
    G.netError = text => {
        G.lastError = text;
        if (RS.Sync.mode === 'client' || G.scene === 'wait') { G.quitToMenu(true); RS.UI.menuMsg(text, true); }
        else RS.UI.toast(text, 'bad');
    };
    G.quitToMenu = (silent) => {
        if (RS.Cutscene.running()) RS.Cutscene.end();
        writeSave();
        RS.Sync.close();
        if (RS.UI.isOpen()) RS.UI.close();
        G.scene = 'menu';
        G.W = null;
        RS.UI.screen('s-menu');
        RS.UI.saveInfo(loadSave());
        if (!silent) RS.UI.menuMsg('Progress saved.');
    };

    // ---------- events from the sim (host: straight from the world, friends: from the host) ----------
    G.onEvents = list => {
        list.forEach(e => {
            if (e.to !== undefined && e.to !== null && e.to !== G.me) return;
            switch (e.k) {
                case 'toast': RS.UI.toast(e.text, e.kind); break;
                case 'sfx': RS.Audio.play(e.s, e.x, e.y); break;
                case 'tp': if (e.pid === G.me) { RS.Player.x = e.x; RS.Player.y = e.y; if (RS.Sync.mode === 'client') RS.Player.stunT = Math.max(RS.Player.stunT, 0); } break;
                case 'train': { const L = M.lines[e.i]; RS.Audio.play('horn', Math.max(L.x0, Math.min(L.x1, RS.Player.x)), L.row); break; }
                case 'flood': { const z = M.zones.find(o => o.id === e.id); if (z) RS.Audio.play('water', z.x, z.y); break; }
                case 'story': RS.UI.toast('📖 Mags told you a new story: "' + D.STORY[e.id].title + '". Read it at Mags (Story tab).', 'best'); break;
                case 'ending': setTimeout(() => { if (G.scene === 'play') { if (RS.UI.isOpen()) RS.UI.close(); RS.Cutscene.play('ending', () => {}); } }, 1500); break;
            }
        });
    };

    // ---------- interacting (E / X) ----------
    function nearestTrap(W, r) {
        let best = null, bd = r;
        W.traps.forEach(t => { const d = Math.hypot(t.x - RS.Player.x, t.y - RS.Player.y); if (d < bd) { bd = d; best = t; } });
        return best;
    }
    function target() {
        const W = G.W, p = W && W.players[G.me];
        if (!p) return null;
        if (p.seat) return { k: 'exit' };
        if (p.push) return { k: 'release', id: p.push };
        const px = RS.Player.x, py = RS.Player.y;
        const tp = nearestTrap(W, 1.1);
        if (tp && tp.rat) return { k: 'trap', t: tp, text: '<b>E</b> take the ' + esc(D.ratName(tp.rat)) + ' out · <b>X</b> pick up the trap' };
        if (Math.hypot(px - M.mags.x, py - M.mags.y) < 2.1) return { k: 'mags', text: '<b>E</b> talk to Mags · sell, jobs, shop, bestiary' };
        if (px > M.storage.x0 - 0.5 && px < M.storage.x1 + 1.4 && py > M.storage.y0 - 0.5 && py < M.storage.y1 + 0.5) return { k: 'storage', text: '<b>E</b> storage (' + W.storage.length + '/' + D.STORAGE[W.storageLv].cap + ')' };
        let veh = null, vd = 1.9;
        W.vehicles.forEach(v => { if (v.gone) return; const d = Math.hypot(v.x - px, v.y - py); if (d < vd) { vd = d; veh = v; } });
        if (veh) return { k: 'vehicle', id: veh.id, text: '<b>E</b> ' + D.VEHICLES[veh.kind].name + ' (' + veh.cargo.length + '/' + D.VEHICLES[veh.kind].cargo + ' rats)' };
        if (tp) return { k: 'trap', t: tp, text: (!tp.bait && p.inv.bait > 0 ? '<b>E</b> bait the trap · ' : tp.bait ? 'Baited · ' : 'No bait · ') + '<b>X</b> pick up the ' + D.TRAPS[tp.tier].name };
        return null;
    }
    const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    function interact() {
        const t = target();
        if (!t) return;
        switch (t.k) {
            case 'exit': RS.Sync.act('veh', { op: 'exit' }); break;
            case 'release': RS.Sync.act('veh', { id: t.id, op: 'release' }); break;
            case 'mags': RS.UI.openTrader(); break;
            case 'storage': RS.UI.openStorage(); break;
            case 'vehicle': RS.UI.openVehicle(t.id); break;
            case 'trap': RS.Sync.act('trapUse', { id: t.t.id }); break;
        }
    }

    // ---------- panel refresh when what it shows changes ----------
    let sigT = 0, lastSig = '';
    function panelSig() {
        const W = G.W, p = W && W.players[G.me];
        if (!p) return '';
        const k = RS.UI.panelKind();
        if (k === 'map' || k === 'pause' || k === 'settings' || k === 'help' || k === 'story') return k;
        return [k, W.bank, p.bag.length, p.bag.map(D.ratKey).join(), W.storage.length, W.storageLv, JSON.stringify(p.inv), p.net, JSON.stringify(p.skills),
            JSON.stringify(W.owned), JSON.stringify(W.perks), JSON.stringify(W.unlocks), W.quest.i, JSON.stringify(W.quest.odd), Object.keys(W.best).length, W.story.length,
            W.vehicles.map(v => v.id + ':' + v.cargo.length + ':' + (v.gone ? Math.ceil(v.gone) : 0) + ':' + v.seats.join('.') + ':' + v.push + ':' + JSON.stringify(v.rack) + ':' + Math.round(v.x) + ',' + Math.round(v.y)).join('|')].join('#');
    }

    // ---------- main loop ----------
    let last = performance.now(), saveT = 30, t = 0;
    function step(dt, draw) {
        const host = RS.Sync.mode !== 'client';
        if (G.scene === 'play') {
            if (draw) RS.Player.update(dt, G.input);
            if (host) RS.Sim.update(dt);
        }
        RS.Sync.tick(dt);
        if (host && RS.Sim.world()) {
            const W = RS.Sim.world();
            if (W.ev.length) { const list = W.ev.slice(); W.ev.length = 0; if (draw || G.scene === 'play') G.onEvents(list); }
            saveT -= dt;
            if (saveT <= 0) { saveT = 30; writeSave(); }
        }
    }
    function frame(now) {
        const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
        step(dt, true);
        if (G.scene === 'play' && G.W) {
            const tg = RS.UI.isOpen() ? null : target();
            RS.UI.prompt(tg && tg.text ? tg.text : '');
            RS.Audio.update(dt, G.W);
            RS.R.frame(dt, t);
            RS.UI.hud(dt);
            if (RS.UI.isOpen()) {
                if (RS.UI.panelKind() === 'map') RS.UI.drawBigMap();
                sigT -= dt;
                if (sigT <= 0) { sigT = 0.25; const s = panelSig(); if (s !== lastSig) { if (lastSig) RS.UI.refresh(); lastSig = s; } }
                // walked away from a vehicle / Mags / storage: close its panel
                const k = RS.UI.panelKind();
                const far = (x, y, r) => Math.hypot(RS.Player.x - x, RS.Player.y - y) > r;
                if ((k === 'trader' && far(M.mags.x, M.mags.y, 4)) || (k === 'storage' && far(M.storage.x, M.storage.y, 5))) RS.UI.close();
                if (k === 'vehicle') { const v = G.W.vehicles.find(o => o.id === RS.UI.panelVehicle()); if (!v || v.gone || far(v.x, v.y, 3.2)) RS.UI.close(); }
            } else lastSig = '';
        }
        requestAnimationFrame(frame);
    }
    // keep the world running for friends while the host's tab is in the background
    let bgTimer = 0;
    document.addEventListener('visibilitychange', () => {
        clearInterval(bgTimer);
        if (document.hidden && RS.Sync.mode === 'host') {
            let lt = performance.now();
            bgTimer = setInterval(() => { const n = performance.now(); step(Math.min(0.1, (n - lt) / 1000), false); lt = n; last = n; }, 50);
        }
        if (document.hidden) writeSave();
    });
    addEventListener('beforeunload', writeSave);

    // ---------- keyboard + mouse ----------
    addEventListener('keydown', e => {
        const typing = e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA');
        if (RS.Cutscene.running()) {
            if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); RS.Cutscene.next(); }
            if (e.code === 'Escape') RS.Cutscene.end();
            return;
        }
        if (typing) { if (e.code === 'Enter' && e.target.id === 'join-code') G.startJoin(); return; }
        if (G.scene !== 'play') return;
        if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
        if (e.code === 'Escape') { if (RS.UI.isOpen()) RS.UI.close(); else RS.UI.openPause(); return; }
        if (RS.UI.isOpen()) {
            if ((e.code === 'KeyM' && RS.UI.panelKind() === 'map') || (e.code === 'KeyE' && RS.UI.panelKind() !== 'pause')) RS.UI.close();
            return;
        }
        keys.add(e.code);
        if (e.repeat) return;
        switch (e.code) {
            case 'Digit1': RS.Player.setTool('net'); break;
            case 'Digit2': RS.Player.setTool('trap'); break;
            case 'Digit3': RS.Player.setTool('lure'); break;
            case 'KeyQ': RS.Player.cycleTool(1); break;
            case 'Space': RS.Player.swing(); break;
            case 'KeyE': interact(); break;
            case 'KeyX': { const tp = nearestTrap(G.W, 1.3); if (tp) RS.Sync.act('trapTake', { id: tp.id }); break; }
            case 'KeyM': RS.UI.openMap(); break;
            case 'KeyH': RS.Sync.act('horn', {}); break;
        }
    });
    addEventListener('keyup', e => keys.delete(e.code));
    addEventListener('blur', () => keys.clear());
    addEventListener('mousemove', e => { G.input.mx = e.clientX; G.input.my = e.clientY; });
    $('cv').addEventListener('mousedown', e => {
        RS.Audio.unlock();
        if (G.scene !== 'play' || G.panelOpen()) return;
        if (e.button === 0) RS.Player.use();
        else if (e.button === 2) RS.Player.swing();
    });
    $('cv').addEventListener('contextmenu', e => e.preventDefault());
    $('cv').addEventListener('wheel', e => {
        if (G.scene !== 'play') return;
        RS.R.cam.zoom = Math.max(0.6, Math.min(1.6, RS.R.cam.zoom * (e.deltaY > 0 ? 0.92 : 1.08)));
    }, { passive: true });
    $('cutscene').addEventListener('click', e => { if (e.target.id === 'cs-skip') RS.Cutscene.end(); else RS.Cutscene.next(); });

    // ---------- boot ----------
    G.boot = () => {
        M.build('subway');
        RS.R.init($('cv'));
        RS.R.buildMap();
        RS.UI.init();
        try { const z = parseFloat(localStorage.getItem('rs_zoom')); if (isFinite(z)) RS.R.cam.zoom = z; } catch (e) {}
        let nm = '';
        try { nm = localStorage.getItem('rs_name') || ''; } catch (e) {}
        $('player-name').value = nm || 'Catcher ' + (10 + Math.random() * 89 | 0);
        RS.UI.saveInfo(loadSave());
        $('btn-solo').onclick = () => G.startSolo();
        $('btn-host').onclick = () => G.startHost();
        $('btn-join').onclick = () => { $('join-box').classList.remove('hidden'); $('join-code').focus(); };
        $('btn-join-cancel').onclick = () => { $('join-box').classList.add('hidden'); RS.Sync.close(); RS.UI.menuMsg(''); };
        $('btn-join-go').onclick = () => G.startJoin();
        $('btn-help').onclick = () => { RS.UI.openHelp(); };
        $('btn-settings').onclick = () => { RS.UI.openSettings(); };
        $('btn-new').onclick = () => {
            if (!loadSave()) { RS.UI.menuMsg('There is no saved game yet.'); return; }
            if (!confirm('Start over? This deletes your saved money, gear, jobs and bestiary.')) return;
            try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
            RS.UI.saveInfo(null); RS.UI.menuMsg('Saved game deleted. A fresh start!');
        };
        $('btn-maps-back').onclick = () => G.quitToMenu(true);
        $('btn-wait-leave').onclick = () => G.quitToMenu(true);
        $('join-code').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5); });
        requestAnimationFrame(frame);
    };
    return G;
})();
addEventListener('DOMContentLoaded', () => RS.G.boot());
