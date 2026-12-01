'use strict';
// Co-op on top of RS.Net. The host runs RS.Sim; friends keep a copy of the world ("mirror") made from
// two kinds of messages: 'st' (reliable: money, bags, traps, quests, bestiary, the rat list) whenever
// something changed, and 'sn' (fast: positions of rats, players, vehicles, trains, water) 12 times a second.
// Friends send their own position 20 times a second ('p') and everything else as actions ('act').
RS.Sync = (() => {
    const Y = { mode: 'off', code: null, myPid: -1 };
    const D = RS.D;
    const enc = it => D.ratKey(it);
    const dec = s => { const a = String(s).split('|'); return { ty: a[0], fu: a[1], sz: a[2], ma: a[3], ex: a[4] }; };
    const r2 = v => Math.round(v * 100) / 100;
    let snapT = 0, stateT = 0, beatT = 0, sendT = 0;
    let joinWait = null;

    // ---------- encoding (host) ----------
    Y.encodeState = W => ({
        bank: W.bank, storageLv: W.storageLv, perks: W.perks, unlocks: W.unlocks, owned: W.owned, discounts: W.discounts,
        best: W.best, bestDone: W.bestDone, quest: W.quest, story: W.story, ended: W.ended, stats: W.stats,
        storage: W.storage.map(enc),
        pl: Object.values(W.players).map(p => ({ pid: p.pid, name: p.name, col: p.col, bag: p.bag.map(enc), inv: p.inv, net: p.net, skills: p.skills, stun: r2(p.stun), seat: p.seat, push: p.push })),
        tr: W.traps.map(t => [t.id, t.tier, r2(t.x), r2(t.y), t.bait ? 1 : 0, t.rat ? enc(t.rat) : 0, t.owner]),
        lu: W.lures.map(l => [l.id, r2(l.x), r2(l.y), l.r, r2(l.t)]),
        vh: W.vehicles.map(v => ({ id: v.id, kind: v.kind, seats: v.seats, cargo: v.cargo.map(enc), rack: v.rack, push: v.push, gone: v.gone > 0 ? r2(v.gone) : 0 })),
        rr: W.rats.map(r => [r.id, r.ty, r.fu, r.sz, r.ma, r.ex])
    });
    Y.encodeSnap = W => {
        const r = [], p = [], v = [], t = [], f = [];
        W.rats.forEach(o => r.push(o.id, Math.round(o.x * 100), Math.round(o.y * 100), o.st, Math.round(o.ang * 100)));
        Object.values(W.players).forEach(o => p.push(o.pid, Math.round(o.x * 100), Math.round(o.y * 100), Math.round(o.ang * 100), o.mv, o.swing > 0 ? 1 : 0, o.stun > 0 ? 1 : 0));
        W.vehicles.forEach(o => v.push(o.id, Math.round((o.x || 0) * 100), Math.round((o.y || 0) * 100), Math.round((o.ang || 0) * 100),
            o.a ? o.a[0] : 0, o.a ? o.a[1] : 0, o.b ? o.b[0] : 0, o.b ? o.b[1] : 0, Math.round((o.p || 0) * 1000), Math.round((o.spd || 0) * 100)));
        W.trains.forEach(o => t.push(o.ph, Math.round(o.x * 10), o.dir, Math.round(o.t * 10)));
        W.floods.forEach(o => f.push(Math.round(o.lv * 100), o.ph));
        return { r, p, v, t, f, tm: Math.round(W.t * 10) };
    };

    // ---------- decoding (friend) ----------
    function blankMirror() {
        return {
            t: 0, mirror: true, bank: 0, storage: [], storageLv: 0, perks: {}, unlocks: {}, owned: {}, discounts: {},
            best: {}, bestDone: {}, quest: { i: 0, odd: null }, story: [], ended: false, stats: {},
            players: {}, rats: [], traps: [], lures: [], vehicles: [],
            trains: RS.Map.lines.map((L, i) => ({ i, ph: 0, x: 0, dir: 1, t: 0, len: 12, spd: 17 })),
            floods: RS.Map.zones.map(z => ({ id: z.id, lv: 0, ph: 0 })), ev: []
        };
    }
    Y.blankMirror = blankMirror;
    function applyState(W, s) {
        ['bank', 'storageLv', 'perks', 'unlocks', 'owned', 'discounts', 'best', 'bestDone', 'quest', 'story', 'ended', 'stats'].forEach(k => { if (s[k] !== undefined) W[k] = s[k]; });
        W.storage = (s.storage || []).map(dec);
        const seen = new Set();
        (s.pl || []).forEach(o => {
            seen.add(o.pid);
            const p = W.players[o.pid] || (W.players[o.pid] = { pid: o.pid, x: RS.Map.spawn.x, y: RS.Map.spawn.y, ang: 0, mv: 0, swing: 0 });
            Object.assign(p, { name: o.name, col: o.col, bag: (o.bag || []).map(dec), inv: o.inv || {}, net: o.net | 0, skills: o.skills || {}, stun: o.stun || 0, seat: o.seat, push: o.push });
        });
        Object.keys(W.players).forEach(k => { if (!seen.has(+k)) delete W.players[k]; });
        W.traps = (s.tr || []).map(a => ({ id: a[0], tier: a[1], x: a[2], y: a[3], bait: !!a[4], rat: a[5] ? dec(a[5]) : null, owner: a[6] }));
        const oldL = new Map(W.lures.map(l => [l.id, l]));
        W.lures = (s.lu || []).map(a => Object.assign(oldL.get(a[0]) || {}, { id: a[0], x: a[1], y: a[2], r: a[3], t: a[4] }));
        const oldV = new Map(W.vehicles.map(v => [v.id, v]));
        W.vehicles = (s.vh || []).map(o => Object.assign(oldV.get(o.id) || { x: RS.Map.spawn.x, y: RS.Map.spawn.y, ang: 0, a: [0, 0], b: [0, 0], p: 0, spd: 0 },
            { id: o.id, kind: o.kind, seats: o.seats, cargo: (o.cargo || []).map(dec), rack: o.rack, push: o.push, gone: o.gone }));
        const oldR = new Map(W.rats.map(r => [r.id, r]));
        W.rats = (s.rr || []).map(a => oldR.get(a[0]) || { id: a[0], ty: a[1], fu: a[2], sz: a[3], ma: a[4], ex: a[5], x: NaN, y: NaN, ang: 0, st: 0 });
    }
    function applySnap(W, s) {
        const byId = new Map(W.rats.map(r => [r.id, r]));
        const R = s.r || [];
        for (let i = 0; i + 4 < R.length; i += 5) {
            const r = byId.get(R[i]);
            if (!r) continue;
            const x = R[i + 1] / 100, y = R[i + 2] / 100;
            if (!isFinite(r.x)) { r.rx = x; r.ry = y; }
            r.x = x; r.y = y; r.st = R[i + 3]; r.ang = R[i + 4] / 100;
        }
        const P = s.p || [];
        for (let i = 0; i + 6 < P.length; i += 7) {
            const p = W.players[P[i]];
            if (!p) continue;
            p.x = P[i + 1] / 100; p.y = P[i + 2] / 100; p.ang = P[i + 3] / 100; p.mv = P[i + 4];
            if (P[i + 5] && !p.swingSeen) { p.swing = 0.3; } p.swingSeen = !!P[i + 5];
            p.stunned = !!P[i + 6];
        }
        const V = s.v || [];
        for (let i = 0; i + 9 < V.length; i += 10) {
            const v = W.vehicles.find(o => o.id === V[i]);
            if (!v) continue;
            // the driver moves their own vehicle; everyone else takes the host's copy
            if (RS.Player && RS.Player.drivingId() === v.id) continue;
            v.x = V[i + 1] / 100; v.y = V[i + 2] / 100; v.ang = V[i + 3] / 100;
            v.a = [V[i + 4], V[i + 5]]; v.b = [V[i + 6], V[i + 7]]; v.p = V[i + 8] / 1000; v.spd = V[i + 9] / 100;
        }
        const T = s.t || [];
        W.trains.forEach((tr, k) => { if (T[k * 4] === undefined) return; tr.ph = T[k * 4]; tr.x = T[k * 4 + 1] / 10; tr.dir = T[k * 4 + 2]; tr.t = T[k * 4 + 3] / 10; });
        const F = s.f || [];
        W.floods.forEach((f, k) => { if (F[k * 2] === undefined) return; f.lv = F[k * 2] / 100; f.ph = F[k * 2 + 1]; });
        W.t = (s.tm || 0) / 10;
    }

    Y.applyState = applyState;   // (used by the offline tests)
    Y.applySnap = applySnap;

    // ---------- host ----------
    const pidOf = id => id;   // a friend's player id is their link id (the host is 0)
    Y.host = async () => {
        const code = await RS.Net.host();
        Y.mode = 'host'; Y.code = code; Y.myPid = 0;
        RS.Net.onMsg = hostMsg;
        RS.Net.onJoin = () => {};
        RS.Net.onLeave = id => {
            const W = RS.Sim.world(), p = W && W.players[pidOf(id)];
            if (p) { W.ev.push({ k: 'toast', text: p.name + ' left the game.', kind: 'info' }); RS.Sim.removePlayer(pidOf(id)); }
        };
        RS.Net.onError = t => RS.G.netError(t);
        return code;
    };
    function hostMsg(id, m) {
        const W = RS.Sim.world();
        if (!W) return;
        const pid = pidOf(id);
        switch (m.t) {
            case 'hello': {
                if (m.ver !== RS.VERSION) {
                    RS.Net.send(id, { t: 'reject', why: 'Your game is version ' + m.ver + ' and the host has ' + RS.VERSION + '. Refresh the page (Ctrl+F5) to update.' });
                    return;
                }
                let name = String(m.name || 'Catcher').replace(/[<>]/g, '').trim().slice(0, 16) || 'Catcher';
                const names = Object.values(W.players).map(p => p.name);
                if (names.includes(name)) { let k = 2; while (names.includes(name + ' ' + k)) k++; name = name + ' ' + k; }
                if (W.players[pid]) RS.Sim.removePlayer(pid);
                RS.Sim.addPlayer(pid, name);
                RS.Net.send(id, { t: 'welcome', pid, scene: RS.G.scene === 'play' ? 'play' : 'select', ver: RS.VERSION, name });
                RS.Net.send(id, { t: 'st', s: Y.encodeState(W) });
                RS.Net.send(id, { t: 'sn', s: Y.encodeSnap(W) });
                W.ev.push({ k: 'toast', text: name + ' joined the game.', kind: 'good' });
                return;
            }
            case 'p': if (W.players[pid]) RS.Sim.setPlayer(pid, m); return;
            case 'act': if (W.players[pid]) RS.Sim.act(pid, m.a, m.d); return;
        }
    }
    // called by the game every frame (host: also when the tab is hidden)
    Y.tick = dt => {
        if (Y.mode === 'host') {
            const W = RS.Sim.world();
            if (!W || !RS.Net.count()) return;     // (the game clears W.ev after showing the host's own events)
            // events (toasts, sounds, teleports) right away
            if (W.ev.length) {
                const list = W.ev.slice();
                RS.Net.ids().forEach(id => {
                    const pid = pidOf(id);
                    const mine = list.filter(e => (e.to === undefined || e.to === null || e.to === pid) && (e.k !== 'tp' || e.pid === pid));
                    if (mine.length) RS.Net.send(id, { t: 'ev', e: mine });
                });
            }
            snapT -= dt; stateT -= dt; beatT -= dt;
            if (RS.G.scene === 'play' && snapT <= 0) { snapT = 1 / 12; RS.Net.broadcast({ t: 'sn', s: Y.encodeSnap(W) }, null, true); }
            if ((W.dirty && stateT <= 0) || beatT <= 0) { stateT = 0.2; beatT = 3; W.dirty = false; RS.Net.broadcast({ t: 'st', s: Y.encodeState(W) }); }
        } else if (Y.mode === 'client') {
            sendT -= dt;
            if (sendT <= 0 && Y.myPid >= 0 && RS.G.scene === 'play' && RS.Player) { sendT = 0.05; RS.Net.broadcast(Object.assign({ t: 'p' }, RS.Player.packet()), null, true); }
        }
    };
    Y.scene = scene => { if (Y.mode === 'host') RS.Net.broadcast({ t: 'scene', scene }); };

    // ---------- friend ----------
    Y.join = async (code, name) => {
        await RS.Net.join(code);
        Y.mode = 'client'; Y.code = String(code).toUpperCase(); Y.myPid = -1;
        RS.G.W = blankMirror();
        RS.Net.onMsg = (id, m) => clientMsg(m);
        RS.Net.onLeave = () => { if (Y.mode === 'client') { Y.close(); RS.G.netError('The host left the game.'); } };
        RS.Net.onError = t => RS.G.netError(t);
        return new Promise((res, rej) => {
            const timer = setTimeout(() => { joinWait = null; rej(new Error('The host did not let us in. Try again.')); }, 15000);
            joinWait = { res: v => { clearTimeout(timer); joinWait = null; res(v); }, rej: e => { clearTimeout(timer); joinWait = null; rej(e); } };
            RS.Net.broadcast({ t: 'hello', name, ver: RS.VERSION });
        });
    };
    function clientMsg(m) {
        const W = RS.G.W;
        switch (m.t) {
            case 'welcome': Y.myPid = m.pid; RS.G.me = m.pid; if (joinWait) joinWait.res(m); RS.G.onWelcome(m); return;
            case 'reject': if (joinWait) joinWait.rej(new Error(m.why)); else RS.G.netError(m.why); Y.close(); return;
            case 'st': if (W) { applyState(W, m.s); RS.G.onState(); } return;
            case 'sn': if (W) applySnap(W, m.s); return;
            case 'ev': RS.G.onEvents(m.e || []); return;
            case 'scene': RS.G.onScene(m.scene); return;
        }
    }
    // an action: run it on the host (directly when we are the host)
    Y.act = (a, d) => {
        if (Y.mode === 'client') RS.Net.broadcast({ t: 'act', a, d });
        else RS.Sim.act(RS.G.me, a, d);
    };

    Y.close = () => {
        RS.Net.close();
        Y.mode = 'off'; Y.code = null; Y.myPid = -1;
    };
    return Y;
})();
