'use strict';
// The game world. Only the host (or a solo player) runs this; friends get copies through RS.Sync.
// Everything that changes money, bags, rats, traps, quests or the bestiary happens in S.act() here,
// so a friend's click and the host's own click go through exactly the same code.
RS.Sim = (() => {
    const S = {};
    const D = RS.D, M = RS.Map;
    let W = null;
    const rnd = Math.random;
    const ST = { wander: 0, sleep: 1, flee: 2, lure: 3, bait: 4, steal: 5, swim: 6 };
    S.ST = ST;
    S.ST_NAMES = Object.keys(ST);
    S.world = () => W;

    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
    const itemOf = r => ({ ty: r.ty, fu: r.fu, sz: r.sz, ma: r.ma, ex: r.ex });
    S.ratRadius = r => 0.17 * D.SIZES[r.sz].scale;
    S.bagCap = p => D.skill(p, 'pockets');
    S.storageCap = () => D.STORAGE[W.storageLv].cap;
    const ev = e => { W.ev.push(e); };
    const toast = (text, kind, to) => ev({ k: 'toast', text, kind: kind || 'info', to });
    const sfx = (s, x, y, to) => ev({ k: 'sfx', s, x, y, to });
    const dirty = () => { W.dirty = true; };

    // ---------- world ----------
    S.newWorld = save => {
        W = {
            t: 0, nextId: 1, mapId: 'subway',
            bank: 0, storage: [], storageLv: 0, perks: {}, unlocks: {}, owned: {}, discounts: {},
            best: {}, bestDone: {}, quest: { i: 0, odd: null }, story: [], ended: false,
            stats: { caught: 0, earned: 0, escaped: 0, sold: 0 },
            saved: {},
            players: {}, rats: [], traps: [], lures: [], vehicles: [], trains: [], floods: [],
            ev: [], dirty: true, spawnT: 0
        };
        if (save) {
            ['bank', 'storage', 'storageLv', 'perks', 'unlocks', 'owned', 'discounts', 'best', 'bestDone', 'quest', 'story', 'ended', 'stats', 'saved']
                .forEach(k => { if (save[k] !== undefined) W[k] = save[k]; });
            W.storage = (W.storage || []).filter(it => it && D.TYPES[it.ty]);
        }
        M.lines.forEach((L, i) => W.trains.push({ i, ph: 0, t: 25 + i * 22 + rnd() * 15, x: 0, dir: i ? -1 : 1, len: 12, spd: 17 }));
        M.zones.forEach((z, i) => W.floods.push({ id: z.id, ph: 0, t: 45 + i * 35 + rnd() * 20, lv: 0 }));
        // the tiles of each flood zone (for washed-in rats)
        const raw = M.raw();
        S.zoneTiles = {};
        for (let i = 0; i < raw.W * raw.H; i++) if (raw.zone[i]) (S.zoneTiles[raw.zone[i]] = S.zoneTiles[raw.zone[i]] || []).push(i);
        D.VEH_KEYS.forEach(k => { if (W.owned[k]) spawnVehicle(k); });
        if (W.ended && !W.quest.odd) newOddJob();
        // start with a full map of rats
        for (let i = 0; i < targetRats(1); i++) spawnRat(M.nests[i % M.nests.length], 1, true);
        return W;
    };

    S.save = () => {
        const saved = Object.assign({}, W.saved);
        Object.values(W.players).forEach(p => { saved[p.name] = packPlayer(p); });
        return {
            v: 1, savedAt: Date.now(), bank: W.bank, storage: W.storage, storageLv: W.storageLv, perks: W.perks, unlocks: W.unlocks,
            owned: W.owned, discounts: W.discounts, best: W.best, bestDone: W.bestDone, quest: W.quest, story: W.story, ended: W.ended,
            stats: W.stats, saved
        };
    };
    const packPlayer = p => ({ bag: p.bag, inv: p.inv, net: p.net, skills: p.skills });

    // ---------- players ----------
    S.addPlayer = (pid, name) => {
        const s = W.saved[name] || {};
        const off = [[0, 0], [0.9, 0], [-0.9, 0], [0, 0.9]][pid % 4];
        const p = {
            pid, name, col: D.COLORS[pid % D.COLORS.length],
            x: M.spawn.x + off[0], y: M.spawn.y + off[1], ang: -Math.PI / 2, mv: 0,
            bag: (s.bag || []).filter(it => it && D.TYPES[it.ty]),
            inv: Object.assign({}, D.START_INV, s.inv || {}),
            net: s.net || 0, skills: Object.assign({}, s.skills || {}),
            stun: 0, seat: null, push: null, swing: 0, cd: 0, tpT: 0
        };
        W.players[pid] = p;
        dirty();
        return p;
    };
    S.removePlayer = pid => {
        const p = W.players[pid];
        if (!p) return;
        leaveVehicle(p);
        W.saved[p.name] = packPlayer(p);
        delete W.players[pid];
        dirty();
    };
    // position from the player's own game (ignored while seated or just knocked away by a train)
    S.setPlayer = (pid, d) => {
        const p = W.players[pid];
        if (!p) return;
        if (!p.seat && p.tpT <= 0 && typeof d.x === 'number' && typeof d.y === 'number' && isFinite(d.x) && isFinite(d.y)) { p.x = d.x; p.y = d.y; }
        if (typeof d.ang === 'number' && isFinite(d.ang)) p.ang = d.ang;
        p.mv = d.mv | 0;
        // a driver steers their own vehicle
        if (d.veh && p.seat && p.seat.s === 0) {
            const v = W.vehicles.find(o => o.id === p.seat.v);
            if (v && !v.gone && D.VEHICLES[v.kind].rail && Array.isArray(d.veh.a) && Array.isArray(d.veh.b)) {
                if (M.isRail(d.veh.a[0], d.veh.a[1]) && M.isRail(d.veh.b[0], d.veh.b[1])) {
                    v.a = [d.veh.a[0], d.veh.a[1]]; v.b = [d.veh.b[0], d.veh.b[1]];
                    v.p = Math.max(0, Math.min(1, +d.veh.p || 0)); v.spd = Math.max(0, +d.veh.spd || 0);
                    S.railPos(v);
                }
            }
        }
    };
    const noiseOf = p => {
        if (p.seat) { const v = W.vehicles.find(o => o.id === p.seat.v); return v ? (v.kind === 'railcar' ? 6 : 4) * (v.spd > 0.3 ? 1 : 0.2) : 0; }
        const q = D.skill(p, 'quiet');
        if (p.push) return 3.5;
        return [0, 3, 6.5, 1][p.mv] * (p.mv === 2 ? Math.max(q, 0.7) : q);
    };

    // ---------- rats ----------
    function targetRats(n) { return Math.min(46, 22 + 7 * (Math.max(1, n) - 1)); }
    function spawnRat(nest, boost, scatter) {
        if (!nest) return null;
        const tr = rnd();
        const ty = tr < 0.4 ? 'runner' : tr < 0.75 ? 'sleeper' : 'thief';
        const r = {
            id: W.nextId++, ty, fu: D.roll(D.FURS, rnd), sz: D.roll(D.SIZES, rnd, boost), ma: D.roll(D.MATS, rnd, boost), ex: D.roll(D.EXTRAS, rnd, boost),
            x: nest.x, y: nest.y, ang: rnd() * 6.28, st: ST.wander, t: 1 + rnd() * 3, tx: nest.x, ty2: nest.y,
            threat: null, fleeT: 0, tgt: 0, ignore: {}, think: rnd() * 0.3
        };
        if (scatter) {
            for (let k = 0; k < 12; k++) {
                const x = nest.x + (rnd() - 0.5) * 8, y = nest.y + (rnd() - 0.5) * 8;
                if (M.walk(Math.floor(x), Math.floor(y)) && M.clearLine(nest.x, nest.y, x, y) && !M.inCamp(x, y)) { r.x = x; r.y = y; break; }
            }
        }
        if (rnd() < D.TYPES[ty].sleepy) { r.st = ST.sleep; r.t = 20 + rnd() * 40; }
        W.rats.push(r);
        dirty();
        return r;
    }
    // a rat item turned back into a live rat (spilled from a bag, a cage or a vehicle)
    function releaseRat(it, x, y, threat) {
        const r = { id: W.nextId++, ty: it.ty, fu: it.fu, sz: it.sz, ma: it.ma, ex: it.ex, x, y, ang: rnd() * 6.28, st: ST.flee, t: 0, tx: x, ty2: y,
            threat: threat || { x: x + rnd() - 0.5, y: y + rnd() - 0.5 }, fleeT: 3 + rnd() * 2, tgt: 0, ignore: {}, think: 0 };
        const fixed = M.nearestWalk(x, y); r.x = fixed.x + (rnd() - 0.5) * 0.4; r.y = fixed.y + (rnd() - 0.5) * 0.4;
        M.pushOut(r, 0.15);
        W.rats.push(r);
        dirty();
        return r;
    }
    function removeRat(r) { const i = W.rats.indexOf(r); if (i >= 0) W.rats.splice(i, 1); dirty(); }

    function floodLevelAt(x, y) {
        const z = M.zoneAt(Math.floor(x), Math.floor(y));
        if (!z) return 0;
        const f = W.floods.find(o => o.id === z);
        return f ? f.lv : 0;
    }
    S.floodLevelAt = floodLevelAt;

    function steer(r, tx, ty, spd, dt, rad) {
        const dx = tx - r.x, dy = ty - r.y, d = Math.hypot(dx, dy);
        if (d < 0.02) return true;
        const a = Math.atan2(dy, dx);
        r.ang += angDiff(a, r.ang) * Math.min(1, dt * 10);
        const step = Math.min(d, spd * dt);
        const hit = M.move(r, dx / d * step, dy / d * step, rad);
        return hit;
    }

    function fleeDir(r, rad) {
        const th = r.threat;
        let a = Math.atan2(r.y - th.y, r.x - th.x);
        // run for a nearby hole that is not behind the threat
        let best = null, bd = 7;
        for (const n of M.nests) {
            const d = Math.hypot(n.x - r.x, n.y - r.y);
            if (d >= bd) continue;
            const ax = n.x - r.x, ay = n.y - r.y, bx = r.x - th.x, by = r.y - th.y;
            if ((ax * bx + ay * by) / (d * (Math.hypot(bx, by) || 1) || 1) > -0.25 && M.clearLine(r.x, r.y, n.x, n.y)) { best = n; bd = d; }
        }
        if (best) return { a: Math.atan2(best.y - r.y, best.x - r.x), nest: best };
        // otherwise away from the threat, sliding round walls
        const tries = [0, 0.5, -0.5, 1.0, -1.0, 1.6, -1.6, 2.2, -2.2];
        for (const o of tries) {
            const aa = a + o + (rnd() - 0.5) * 0.15;
            const px = r.x + Math.cos(aa) * (0.5 + rad), py = r.y + Math.sin(aa) * (0.5 + rad);
            if (M.walk(Math.floor(px), Math.floor(py))) return { a: aa };
        }
        return { a };
    }

    function updateRat(r, dt) {
        const T = D.TYPES[r.ty], Z = D.SIZES[r.sz], MA = D.MATS[r.ma];
        const rad = S.ratRadius(r);
        r.think -= dt;
        const players = Object.values(W.players);
        // ---- notice players ----
        if (r.think <= 0) {
            r.think = 0.15 + rnd() * 0.1;
            let near = null, nd = 1e9;
            for (const p of players) { const d = dist(p, r); if (d < nd) { nd = d; near = p; } }
            if (near) {
                const noise = noiseOf(near);
                if (r.st === ST.sleep) {
                    const deep = (r.ty === 'sleeper' ? 0.55 : 0.8) * (W.perks.lullaby ? 0.6 : 1);
                    if (nd < noise * deep || nd < 0.7) scare(r, near, 2.5);
                } else if (r.st !== ST.swim) {
                    const sneaky = near.mv === 3 ? 0.45 : near.mv === 0 && !near.seat ? 0.7 : 1;
                    const sight = T.sight * (MA.sight || 1) * sneaky;
                    const seen = nd < sight && M.clearLine(r.x, r.y, near.x, near.y);
                    if (seen || nd < noise) scare(r, near, 2.2 + rnd() * 1.5);
                }
            }
            // lures and baited traps pull calm rats
            if (r.st === ST.wander || r.st === ST.bait || r.st === ST.steal) {
                let lure = null;
                for (const l of W.lures) if (M.fieldAt(l.field, r.x, r.y) <= l.r) { lure = l; break; }
                if (lure) { r.st = ST.lure; r.tgt = lure.id; }
                else if (r.st === ST.wander) {
                    for (const tp of W.traps) {
                        if (!tp.bait || tp.rat || !tp.field || (r.ignore[tp.id] || 0) > W.t) continue;
                        if (M.fieldAt(tp.field, r.x, r.y) <= 6) { r.st = ST.bait; r.tgt = tp.id; break; }
                    }
                    // thieves go for the storage when nobody is home
                    if (r.st === ST.wander && r.ty === 'thief' && W.storage.length && !W.perks.lockbox && rnd() < 0.04) {
                        const home = players.some(p => dist(p, M.storage) < 7);
                        if (!home && M.fieldAt(M.campField, r.x, r.y) < 70) r.st = ST.steal;
                    }
                }
            }
            if (r.st === ST.sleep && W.lures.some(l => dist(l, r) < 4)) { r.st = ST.wander; r.t = 2; }
            // deep water: swim out
            if (floodLevelAt(r.x, r.y) > 0.5 && r.st !== ST.swim) { r.st = ST.swim; }
        }

        // ---- move ----
        const speedMul = Z.speed * (1 - floodLevelAt(r.x, r.y) * 0.45);
        switch (r.st) {
            case ST.sleep:
                r.t -= dt;
                if (r.t <= 0) { r.st = ST.wander; r.t = 8 + rnd() * 12; r.awakeFor = r.t; }
                break;
            case ST.wander: {
                r.t -= dt;
                if (r.t <= 0 || Math.hypot(r.tx - r.x, r.ty2 - r.y) < 0.15) {
                    if (T.sleepy && rnd() < T.sleepy * 0.35) { r.st = ST.sleep; r.t = 25 + rnd() * 35; break; }
                    for (let k = 0; k < 6; k++) {
                        const a = rnd() * 6.28, d = 1 + rnd() * 3.5, x = r.x + Math.cos(a) * d, y = r.y + Math.sin(a) * d;
                        if (M.walk(Math.floor(x), Math.floor(y)) && !M.inCamp(x, y) && M.clearLine(r.x, r.y, x, y)) { r.tx = x; r.ty2 = y; break; }
                    }
                    r.t = 1.5 + rnd() * 3.5;
                    r.pause = rnd() < 0.4 ? 0.5 + rnd() * 1.5 : 0;
                }
                if (r.pause > 0) { r.pause -= dt; break; }
                if (steer(r, r.tx, r.ty2, T.wander * speedMul, dt, rad)) r.t = 0;
                break;
            }
            case ST.flee: {
                r.fleeT -= dt;
                if (!r.threat) r.threat = { x: r.x + rnd() - 0.5, y: r.y + rnd() - 0.5 };
                const f = fleeDir(r, rad);
                const spd = T.flee * speedMul * (MA.flee || 1);
                r.ang += angDiff(f.a, r.ang) * Math.min(1, dt * 12);
                M.move(r, Math.cos(f.a) * spd * dt, Math.sin(f.a) * spd * dt, rad);
                if (f.nest && Math.hypot(f.nest.x - r.x, f.nest.y - r.y) < 0.45) {
                    // gone down the hole
                    removeRat(r); W.stats.escaped++;
                    return;
                }
                if (r.fleeT <= 0) {
                    const far = players.every(p => dist(p, r) > 7);
                    if (far) { r.st = ST.wander; r.t = 0; r.threat = null; }
                    else r.fleeT = 0.8;
                }
                break;
            }
            case ST.lure: {
                const l = W.lures.find(o => o.id === r.tgt);
                if (!l) { r.st = ST.wander; r.t = 0; break; }
                const d = dist(r, l);
                if (d < 0.9) {
                    // circle round the lure, sniffing
                    r.orb = (r.orb || rnd() * 6.28) + dt * 1.5;
                    steer(r, l.x + Math.cos(r.orb) * 0.6, l.y + Math.sin(r.orb) * 0.6, 0.8 * speedMul, dt, rad);
                } else {
                    const s = M.fieldStep(l.field, r.x, r.y);
                    if (!s) { r.st = ST.wander; r.t = 0; break; }
                    steer(r, s.d <= 1 ? l.x : s.x, s.d <= 1 ? l.y : s.y, T.wander * 1.5 * speedMul, dt, rad);
                }
                break;
            }
            case ST.bait: {
                const tp = W.traps.find(o => o.id === r.tgt);
                if (!tp || !tp.bait || tp.rat) { r.st = ST.wander; r.t = 0; break; }
                const s = M.fieldStep(tp.field, r.x, r.y);
                if (!s) { r.st = ST.wander; r.t = 0; break; }
                steer(r, s.d <= 1 ? tp.x : s.x, s.d <= 1 ? tp.y : s.y, T.wander * 1.3 * speedMul, dt, rad);
                break;
            }
            case ST.steal: {
                if (!W.storage.length || W.perks.lockbox) { r.st = ST.wander; r.t = 0; break; }
                const s = M.fieldStep(M.campField, r.x, r.y);
                if (!s) { r.st = ST.wander; r.t = 0; break; }
                if (s.d <= 1) {
                    const home = players.some(p => dist(p, M.storage) < 5);
                    if (home) { r.threat = { x: M.storage.x, y: M.storage.y }; r.st = ST.flee; r.fleeT = 3; break; }
                    // open a cage: one stored rat gets out, and the thief runs off
                    const it = W.storage.splice(rnd() * W.storage.length | 0, 1)[0];
                    if (it) {
                        releaseRat(it, M.storage.x + 0.6, M.storage.y + (rnd() - 0.5), { x: M.storage.x - 1, y: M.storage.y });
                        toast('A Thief opened a storage cage! A ' + D.ratName(it) + ' got out. (A Lockbox stops this.)', 'bad');
                        sfx('steal', M.storage.x, M.storage.y);
                    }
                    r.threat = { x: M.storage.x - 1, y: M.storage.y }; r.st = ST.flee; r.fleeT = 4;
                    dirty();
                    break;
                }
                steer(r, s.x, s.y, T.wander * 1.4 * speedMul, dt, rad);
                break;
            }
            case ST.swim: {
                const lv = floodLevelAt(r.x, r.y);
                if (lv < 0.3) { r.st = ST.wander; r.t = 0; break; }
                // swim away from the zone centre
                const z = M.zones.find(o => o.id === M.zoneAt(Math.floor(r.x), Math.floor(r.y)));
                if (z) { r.threat = { x: z.x, y: z.y }; const f = fleeDir(r, rad); M.move(r, Math.cos(f.a) * 1.4 * dt, Math.sin(f.a) * 1.4 * dt, rad); r.ang = f.a; }
                else r.st = ST.wander;
                break;
            }
        }
        // ---- walking into a trap ----
        for (const tp of W.traps) {
            if (tp.rat || (r.ignore[tp.id] || 0) > W.t) continue;
            if (Math.abs(tp.x - r.x) < 0.38 && Math.abs(tp.y - r.y) < 0.38) { triggerTrap(tp, r); break; }
        }
    }
    function scare(r, p, t) {
        if (r.st !== ST.flee) sfx('squeak', r.x, r.y);
        r.st = ST.flee; r.threat = { x: p.x, y: p.y }; r.fleeT = t;
    }

    function triggerTrap(tp, r) {
        const T = D.TRAPS[tp.tier];
        if (r.sz === 'small' && !T.small) {
            r.ignore[tp.id] = W.t + 25;
            if (tp.bait && r.st === ST.bait) { tp.bait = false; tp.field = null; }
            r.st = ST.wander; r.t = 0; dirty();
            return;
        }
        if (r.sz === 'huge' && !T.huge) {
            r.ignore[tp.id] = W.t + 25;
            tp.bait = false; tp.field = null;
            r.threat = { x: tp.x, y: tp.y }; r.st = ST.flee; r.fleeT = 2;
            sfx('clank', tp.x, tp.y); dirty();
            return;
        }
        if (r.ty === 'thief' && tp.bait && !W.perks.sticky && rnd() < T.steal) {
            r.ignore[tp.id] = W.t + 30;
            tp.bait = false; tp.field = null;
            r.threat = { x: tp.x, y: tp.y }; r.st = ST.flee; r.fleeT = 2;
            dirty();
            return;
        }
        tp.rat = itemOf(r);
        tp.field = null;
        removeRat(r);
        sfx('snap', tp.x, tp.y);
        const owner = W.players[tp.owner];
        caught(tp.rat, owner ? owner.name : null, 'trap');
    }

    // bestiary + stats for every catch
    function caught(it, byName, how) {
        W.stats.caught++;
        const keys = D.bestKeysOf(it);
        const fresh = keys.filter(k => !W.best[k]);
        fresh.forEach(k => { W.best[k] = { by: byName || '?', at: Date.now() }; });
        if (fresh.length) {
            const nice = fresh.map(k => { const [ty, cat, val] = k.split(':'); return cat === 'base' ? D.TYPES[ty].name : ({ fu: D.FURS, sz: D.SIZES, ma: D.MATS, ex: D.EXTRAS }[cat][val].name + ' ' + D.TYPES[ty].name); });
            toast('New in the bestiary: ' + nice.join(', '), 'best');
            checkBestiary(it.ty);
        }
        if (how === 'trap') toast((byName ? byName + '\'s' : 'A') + ' trap caught a ' + D.ratName(it) + '!', D.isRare(it) ? 'good' : 'info');
        else if (D.isRare(it)) toast(byName + ' caught a ' + D.ratName(it) + '! ($' + D.price(it) + ')', 'good');
        dirty();
    }
    function checkBestiary(ty) {
        const entries = D.bestEntries(ty);
        Object.keys(D.BEST_SECTIONS).forEach(cat => {
            const key = ty + ':' + cat;
            if (W.bestDone[key]) return;
            if (entries.filter(e => e.cat === cat).every(e => W.best[e.k])) {
                W.bestDone[key] = true;
                W.bank += D.BEST_SECTIONS[cat].money;
                toast('Bestiary: all ' + D.TYPES[ty].name + ' ' + D.BEST_SECTIONS[cat].name.toLowerCase() + ' found! +$' + D.BEST_SECTIONS[cat].money, 'best');
                sfx('cash');
            }
        });
        if (!W.bestDone[ty] && entries.every(e => W.best[e.k])) {
            const pg = D.BEST_PAGES[ty];
            W.bestDone[ty] = true;
            W.perks[pg.perk] = true;
            W.bank += pg.money;
            toast('Bestiary page complete: ' + D.TYPES[ty].name + '! ' + pg.text + ', +$' + pg.money, 'best');
            sfx('fanfare');
        }
        dirty();
    }

    // ---------- trains ----------
    function updateTrains(dt) {
        W.trains.forEach(tr => {
            const L = M.lines[tr.i];
            tr.t -= dt;
            if (tr.ph === 0) {
                if (tr.t <= 0) { tr.ph = 1; tr.t = 7; tr.dir = -tr.dir; ev({ k: 'train', i: tr.i }); toast('🚇 Train coming on ' + L.name + '! Get off the tracks.', 'warn'); dirty(); }
            } else if (tr.ph === 1) {
                if (tr.t <= 0) { tr.ph = 2; tr.x = tr.dir > 0 ? L.x0 - 3 : L.x1 + 4; dirty(); }
            } else {
                tr.x += tr.dir * tr.spd * dt;
                const lo = tr.dir > 0 ? tr.x - tr.len : tr.x, hi = tr.dir > 0 ? tr.x : tr.x + tr.len;
                const inSpan = (x, y, pad) => M.lineAt(x, y) === tr.i && x > lo - pad && x < hi + pad;
                Object.values(W.players).forEach(p => { if (!p.seat && inSpan(p.x, p.y, 0.35)) hitPlayer(p, tr); });
                W.vehicles.forEach(v => { if (!v.gone && D.VEHICLES[v.kind].rail && inSpan(v.x, v.y, 0.6)) wreck(v, 'a train'); });
                for (let i = W.traps.length - 1; i >= 0; i--) {
                    const tp = W.traps[i];
                    if (!inSpan(tp.x, tp.y, 0.3)) continue;
                    W.traps.splice(i, 1);
                    if (tp.rat) releaseRat(tp.rat, tp.x, tp.y + (tp.y < (L.y0 + L.y1) / 2 + 0.5 ? -1.2 : 1.2));
                    const o = W.players[tp.owner];
                    toast('A train smashed ' + (o ? o.name + '\'s' : 'a') + ' ' + D.TRAPS[tp.tier].name + '. Don\'t put traps on the tracks!', 'bad');
                    dirty();
                }
                for (let i = W.lures.length - 1; i >= 0; i--) if (inSpan(W.lures[i].x, W.lures[i].y, 0.3)) { W.lures.splice(i, 1); dirty(); }
                // rats on the tracks jump aside
                W.rats.forEach(r => { if (inSpan(r.x, r.y, 1.5)) { r.threat = { x: r.x, y: (L.y0 + L.y1) / 2 + 0.5 }; r.st = ST.flee; r.fleeT = 1.5; } });
                if ((tr.dir > 0 && lo > L.x1 + 3) || (tr.dir < 0 && hi < L.x0 - 3)) { tr.ph = 0; tr.t = 50 + rnd() * 35; dirty(); }
            }
        });
    }
    function hitPlayer(p, tr) {
        if (p.tpT > 0) return;
        const s = M.safeNear(p.x, p.y);
        // drop half the bag: those rats run off
        const lose = Math.ceil(p.bag.length / 2);
        for (let k = 0; k < lose; k++) {
            const it = p.bag.splice(rnd() * p.bag.length | 0, 1)[0];
            if (it) releaseRat(it, s.x + (rnd() - 0.5), s.y + (rnd() - 0.5));
        }
        if (p.push) { const c = W.vehicles.find(v => v.id === p.push); if (c) c.push = null; p.push = null; }
        p.x = s.x; p.y = s.y; p.stun = 2.5; p.tpT = 0.8;
        ev({ k: 'tp', pid: p.pid, x: s.x, y: s.y });
        sfx('hit', s.x, s.y);
        toast(p.name + ' got hit by a train!' + (lose ? ' ' + lose + ' rat' + (lose > 1 ? 's' : '') + ' got away.' : ''), 'bad');
        dirty();
    }

    // ---------- floods ----------
    function updateFloods(dt) {
        W.floods.forEach(f => {
            const z = M.zones.find(o => o.id === f.id);
            f.t -= dt;
            if (f.ph === 0) { if (f.t <= 0) { f.ph = 1; f.t = 14; toast('💧 Water is rising in ' + z.name + '!', 'warn'); ev({ k: 'flood', id: f.id }); dirty(); } }
            else if (f.ph === 1) { f.lv = 1 - Math.max(0, f.t) / 14; if (f.t <= 0) { f.ph = 2; f.t = 22; f.lv = 1; dirty(); } }
            else if (f.ph === 2) { if (f.t <= 0) { f.ph = 3; f.t = 14; dirty(); } }
            else {
                f.lv = Math.max(0, f.t) / 14;
                if (f.t <= 0) {
                    f.ph = 0; f.t = 60 + rnd() * 45; f.lv = 0;
                    // fresh rats washed in, with better odds of mutations
                    const tilesZ = S.zoneTiles[f.id] || [];
                    const n = Math.min(4 + (rnd() * 3 | 0), Math.max(0, targetRats(Object.keys(W.players).length) + 6 - W.rats.length));
                    const { W: MW } = M.size();
                    for (let k = 0; k < n && tilesZ.length; k++) {
                        const i = tilesZ[rnd() * tilesZ.length | 0];
                        const r = spawnRat({ x: i % MW + 0.5, y: (i / MW | 0) + 0.5 }, 2.4, false);
                        if (r) { r.st = ST.wander; r.t = 0; }
                    }
                    toast('The water went down in ' + z.name + '. Fresh rats washed in!', 'good');
                    dirty();
                }
            }
        });
    }

    // ---------- vehicles ----------
    function spawnVehicle(kind) {
        const def = D.VEHICLES[kind];
        let v = W.vehicles.find(o => o.kind === kind);
        if (!v) { v = { id: W.nextId++, kind, cargo: [], rack: { 1: 0, 2: 0, 3: 0 }, seats: new Array(def.seats).fill(null), push: null }; W.vehicles.push(v); }
        v.gone = 0; v.spd = 0; v.p = 1;
        if (def.rail) {
            const ty = kind === 'handcar' ? M.depot.ty + 2 : M.depot.ty - 3;
            v.a = [M.depot.tx, ty - 1]; v.b = [M.depot.tx, ty];
            S.railPos(v);
        } else { v.x = M.cartSpawn.x; v.y = M.cartSpawn.y; v.ang = 0; }
        dirty();
        return v;
    }
    // rail position from a, b and progress p
    S.railPos = v => {
        v.x = v.a[0] + 0.5 + (v.b[0] - v.a[0]) * v.p;
        v.y = v.a[1] + 0.5 + (v.b[1] - v.a[1]) * v.p;
        v.ang = Math.atan2(v.b[1] - v.a[1], v.b[0] - v.a[0]);
    };
    // driving along the rails (run by the driver's own game). ix, iy = WASD direction.
    S.railStep = (v, ix, iy, dt, def, slow) => {
        let dx = v.b[0] - v.a[0], dy = v.b[1] - v.a[1];
        const max = slow ? 1.6 : def.speed;
        // starting off a stop on a node: allow turning into any rail next to it
        if (v.p >= 0.999 && v.spd < 0.1 && (ix || iy)) {
            const cx = Math.abs(ix) >= Math.abs(iy) ? Math.sign(ix) : 0, cy = cx ? 0 : Math.sign(iy);
            const nx = v.b[0] + cx, ny = v.b[1] + cy;
            if ((cx || cy) && M.isRail(nx, ny) && !(nx === v.a[0] && ny === v.a[1])) { v.a = [v.b[0], v.b[1]]; v.b = [nx, ny]; v.p = 0; v.spd = 0.15; dx = cx; dy = cy; }
        }
        const thr = ix * dx + iy * dy;
        if (thr > 0.3) v.spd = Math.min(max, v.spd + def.accel * dt);
        else if (thr < -0.3) {
            if (v.spd > 0.15) v.spd = Math.max(0, v.spd - def.accel * 2.2 * dt);
            else { const a = v.a; v.a = v.b; v.b = a; v.p = 1 - v.p; v.spd = 0.15; }
        } else v.spd = Math.max(0, v.spd - def.accel * 0.5 * dt);
        if (v.spd > max) v.spd = Math.max(max, v.spd - def.accel * 2 * dt);
        v.p += v.spd * dt;
        let guard = 0;
        while (v.p >= 1 && guard++ < 8) {
            const cx = v.b[0], cy = v.b[1], ddx = cx - v.a[0], ddy = cy - v.a[1];
            // turn if the player presses sideways and there is a rail that way
            let px = 0, py = 0;
            if (ddx !== 0) py = Math.abs(iy) > 0.3 ? Math.sign(iy) : 0; else px = Math.abs(ix) > 0.3 ? Math.sign(ix) : 0;
            let next = null;
            if ((px || py) && M.isRail(cx + px, cy + py)) next = [cx + px, cy + py];
            else if (M.isRail(cx + ddx, cy + ddy)) next = [cx + ddx, cy + ddy];
            if (!next) { v.p = 1; v.spd = 0; break; }
            v.a = [cx, cy]; v.b = next; v.p -= 1;
        }
        S.railPos(v);
    };
    function seatPos(v, s) {
        const c = Math.cos(v.ang), sn = Math.sin(v.ang);
        const off = [[-0.45, 0], [0.4, 0], [0, -0.45], [0, 0.45]][s] || [0, 0];
        return { x: v.x + c * off[0] - sn * off[1], y: v.y + sn * off[0] + c * off[1] };
    }
    S.seatPos = seatPos;
    function leaveVehicle(p) {
        if (p.seat) {
            const v = W.vehicles.find(o => o.id === p.seat.v);
            if (v) {
                v.seats[p.seat.s] = null;
                // step off to the side of the vehicle
                const c = Math.cos(v.ang), sn = Math.sin(v.ang);
                let spot = null;
                for (const side of [1, -1, 2, -2]) {
                    const x = v.x - sn * 0.75 * side, y = v.y + c * 0.75 * side;
                    if (M.walk(Math.floor(x), Math.floor(y))) { spot = { x, y }; break; }
                }
                spot = spot || M.nearestWalk(v.x, v.y);
                p.x = spot.x; p.y = spot.y; p.tpT = 0.4;
                ev({ k: 'tp', pid: p.pid, x: p.x, y: p.y });
            }
            p.seat = null;
        }
        if (p.push) { const v = W.vehicles.find(o => o.id === p.push); if (v) v.push = null; p.push = null; }
        dirty();
    }
    function wreck(v, by) {
        const def = D.VEHICLES[v.kind];
        const s = M.safeNear(v.x, v.y);
        v.seats.forEach((pid, i) => {
            if (pid == null) return;
            const p = W.players[pid];
            v.seats[i] = null;
            if (!p) return;
            p.seat = null; p.x = s.x + (rnd() - 0.5) * 0.6; p.y = s.y + (rnd() - 0.5) * 0.6; p.stun = 2; p.tpT = 0.8;
            ev({ k: 'tp', pid, x: p.x, y: p.y });
        });
        const lose = Math.ceil(v.cargo.length / 2);
        for (let k = 0; k < lose; k++) {
            const it = v.cargo.splice(rnd() * v.cargo.length | 0, 1)[0];
            if (it) releaseRat(it, s.x + (rnd() - 0.5) * 1.5, s.y + (rnd() - 0.5) * 1.5);
        }
        v.gone = 12; v.spd = 0;
        sfx('crash', v.x, v.y);
        toast('The ' + def.name + ' got smashed by ' + by + '!' + (lose ? ' ' + lose + ' rats escaped from the cargo.' : '') + ' It\'s back at the depot in 12 s.', 'bad');
        dirty();
    }
    function updateVehicles(dt) {
        W.vehicles.forEach(v => {
            if (v.gone > 0) {
                v.gone -= dt;
                if (v.gone <= 0) { spawnVehicle(v.kind); toast('The ' + D.VEHICLES[v.kind].name + ' is back at the depot.', 'info'); }
                return;
            }
            const def = D.VEHICLES[v.kind];
            if (!def.rail) {
                const p = v.push != null ? W.players[v.push] : null;
                if (v.push != null && !p) v.push = null;
                if (p) {
                    v.ang = p.ang;
                    const x = p.x + Math.cos(p.ang) * 0.75, y = p.y + Math.sin(p.ang) * 0.75;
                    v.x = x; v.y = y;
                }
            } else if (v.seats[0] == null && v.spd > 0) {
                // nobody driving: roll to a stop
                S.railStep(v, 0, 0, dt, def, false);
            }
            v.seats.forEach((pid, i) => {
                if (pid == null) return;
                const p = W.players[pid];
                if (!p) { v.seats[i] = null; return; }
                const sp = seatPos(v, i);
                p.x = sp.x; p.y = sp.y;
            });
        });
    }

    // ---------- every frame ----------
    S.update = dt => {
        if (!W) return;
        W.t += dt;
        const players = Object.values(W.players);
        players.forEach(p => {
            p.stun = Math.max(0, p.stun - dt); p.cd = Math.max(0, p.cd - dt);
            p.swing = Math.max(0, p.swing - dt); p.tpT = Math.max(0, p.tpT - dt);
        });
        for (let i = W.rats.length - 1; i >= 0; i--) { const r = W.rats[i]; if (r) updateRat(r, dt); }
        for (let i = W.lures.length - 1; i >= 0; i--) { const l = W.lures[i]; l.t -= dt; if (l.t <= 0) { W.lures.splice(i, 1); dirty(); } }
        updateTrains(dt);
        updateFloods(dt);
        updateVehicles(dt);
        // new rats from the holes, out of sight of everyone
        W.spawnT -= dt;
        if (W.spawnT <= 0) {
            W.spawnT = 1.4;
            if (W.rats.length < targetRats(players.length)) {
                const ok = M.nests.filter(n => players.every(p => Math.hypot(p.x - n.x, p.y - n.y) > 10) && (!n.zone || floodLevelAt(n.x, n.y) < 0.2));
                const n = ok[rnd() * ok.length | 0];
                if (n) spawnRat(n, n.zone ? 1.6 : 1, false);
            }
        }
    };

    // ---------- quests ----------
    function newOddJob() {
        const j = D.ODD_JOBS[rnd() * D.ODD_JOBS.length | 0];
        const n = j.n[0] + (rnd() * (j.n[1] - j.n[0] + 1) | 0);
        const sample = { ty: 'runner', fu: 'brown', sz: 'normal', ma: 'none', ex: 'none' };
        sample[j.cat] = j.val;
        W.quest.odd = { cat: j.cat, val: j.val, n, money: Math.round(D.price(sample) * n * 2 + 40) };
        dirty();
    }
    // the job Mags wants now: { title, ask, n, m, rtext, main }
    S.currentQuest = (w) => {
        w = w || W;
        if (w.quest.i < D.QUESTS.length) { const q = D.QUESTS[w.quest.i]; return Object.assign({ main: true, idx: w.quest.i }, q); }
        const o = w.quest.odd;
        if (!o) return null;
        return { main: false, title: 'Odd job', n: o.n, need: D.oddName(o), m: it => it[o.cat] === o.val,
            ask: 'Bring me ' + D.oddName(o) + '. The Collector asked for them.', rtext: '$' + o.money, reward: { money: o.money } };
    };
    function applyReward(rw, p) {
        const got = [];
        if (rw.money) { W.bank += rw.money; got.push('$' + rw.money); }
        ['bait', 'lure', 't1', 't2', 't3'].forEach(k => { if (rw[k]) { p.inv[k] = (p.inv[k] || 0) + rw[k]; } });
        if (rw.unlock) W.unlocks[rw.unlock] = true;
        if (rw.storage && W.storageLv < rw.storage) W.storageLv = rw.storage;
        if (rw.free) {
            if (W.owned[rw.free]) W.bank += D.VEHICLES[rw.free].price;
            else { W.owned[rw.free] = true; spawnVehicle(rw.free); }
        }
        if (rw.perk) {
            if (W.perks[rw.perk] && rw.perk === 'lockbox') W.bank += D.LOCKBOX_PRICE;
            W.perks[rw.perk] = true;
        }
        if (rw.discount) {
            if (W.owned[rw.discount]) W.bank += Math.round(D.VEHICLES[rw.discount].price / 2);
            else W.discounts[rw.discount] = true;
        }
        if (rw.story && !W.story.includes(rw.story)) { W.story.push(rw.story); ev({ k: 'story', id: rw.story }); }
        if (rw.ending) { W.ended = true; ev({ k: 'ending' }); }
        return got;
    }
    // matching rats in a list, cheapest first, at most n
    function pickMatching(list, m, n) {
        return list.map((it, i) => ({ it, i })).filter(o => m(o.it)).sort((a, b) => D.price(a.it) - D.price(b.it)).slice(0, n);
    }
    S.questCount = (p, w) => {
        w = w || W;
        const q = S.currentQuest(w);
        if (!q) return 0;
        return (p ? p.bag.filter(q.m).length : 0) + w.storage.filter(q.m).length;
    };

    // ---------- actions (from the local player or a friend) ----------
    S.act = (pid, a, d) => {
        const p = W.players[pid];
        if (!p || !a) return;
        d = d || {};
        const say = (text, kind) => toast(text, kind || 'bad', pid);
        const pay = cost => { if (W.bank < cost) { say('Not enough money. You need $' + cost + '.'); return false; } W.bank -= cost; sfx('cash', null, null, pid); return true; };
        const near = (o, r) => Math.hypot(o.x - p.x, o.y - p.y) <= r;
        const atMags = () => near(M.mags, 4.5);
        switch (a) {
            case 'swing': {
                if (p.stun > 0 || p.cd > 0.2 || p.push) return;
                if (p.seat) {
                    const v = W.vehicles.find(o => o.id === p.seat.v);
                    if (!v || p.seat.s === 0 || !D.VEHICLES[v.kind].passengerNet) return;
                }
                const net = D.NETS[p.net];
                const reach = net.reach + D.skill(p, 'arms');
                const ang = typeof d.ang === 'number' ? d.ang : p.ang;
                p.cd = net.cd * D.skill(p, 'hands'); p.swing = 0.3; p.ang = ang;
                // the swing is a bit noisy
                W.rats.forEach(r => { if (r.st !== ST.flee && dist(r, p) < 2.6 && r.st !== ST.sleep) { r.threat = { x: p.x, y: p.y }; r.fleeT = 2; r.st = ST.flee; } });
                const hits = W.rats.map(r => ({ r, d: dist(r, p) }))
                    .filter(o => o.d <= reach + S.ratRadius(o.r) && Math.abs(angDiff(Math.atan2(o.r.y - p.y, o.r.x - p.x), ang)) <= 1.0 && M.clearLine(p.x, p.y, o.r.x, o.r.y))
                    .sort((x, y) => x.d - y.d).slice(0, net.multi);
                sfx('swing', p.x, p.y);
                let n = 0;
                for (const { r } of hits) {
                    if (D.SIZES[r.sz].need > net.str) {
                        say('That ' + D.ratName(r) + ' is too strong for your ' + net.name + '! You need a ' + D.NETS[D.SIZES[r.sz].need - 1].name + '.');
                        r.threat = { x: p.x, y: p.y }; r.st = ST.flee; r.fleeT = 3;
                        continue;
                    }
                    if (p.bag.length >= S.bagCap(p)) { say('Your bag is full! Take the rats to the storage, a vehicle, or sell them to Mags.'); break; }
                    const it = itemOf(r);
                    removeRat(r);
                    p.bag.push(it);
                    n++;
                    sfx('catch', p.x, p.y);
                    caught(it, p.name, 'net');
                }
                if (n) dirty();
                return;
            }
            case 'trap': {
                if (p.seat || p.push) return;
                const tier = [3, 2, 1].find(t => (p.inv['t' + t] || 0) > 0 && (!d.tier || d.tier === t));
                if (!tier) { say('You have no traps. Buy some from Mags (Catchers tab).'); return; }
                let x = +d.x, y = +d.y;
                if (!isFinite(x) || !isFinite(y) || Math.hypot(x - p.x, y - p.y) > 2) { x = p.x + Math.cos(p.ang) * 0.8; y = p.y + Math.sin(p.ang) * 0.8; }
                const spot = M.ray(p.x, p.y, x, y);
                x = spot.x; y = spot.y;
                if (M.inCamp(x, y)) { say('Not in the camp, the rats never come in here.'); return; }
                if (W.traps.some(t => Math.hypot(t.x - x, t.y - y) < 0.7)) { say('There is already a trap there.'); return; }
                p.inv['t' + tier]--;
                const tp = { id: W.nextId++, tier, x, y, bait: false, rat: null, owner: pid, field: null };
                if (p.inv.bait > 0) { p.inv.bait--; tp.bait = true; tp.field = M.field(Math.floor(x), Math.floor(y), 8); }
                W.traps.push(tp);
                sfx('place', x, y);
                if (M.lineAt(x, y) >= 0) say('Careful: that trap is on the tracks. A train will smash it.', 'warn');
                dirty();
                return;
            }
            case 'trapUse': {
                const tp = W.traps.find(t => t.id === d.id);
                if (!tp || !near(tp, 1.6)) return;
                if (tp.rat) {
                    if (p.bag.length >= S.bagCap(p)) { say('Your bag is full!'); return; }
                    p.bag.push(tp.rat); tp.rat = null;
                    sfx('catch', tp.x, tp.y, pid);
                }
                if (!tp.bait && p.inv.bait > 0) { p.inv.bait--; tp.bait = true; tp.field = M.field(Math.floor(tp.x), Math.floor(tp.y), 8); sfx('place', tp.x, tp.y, pid); }
                dirty();
                return;
            }
            case 'trapTake': {
                const tp = W.traps.find(t => t.id === d.id);
                if (!tp || !near(tp, 1.6)) return;
                if (tp.rat) {
                    if (p.bag.length >= S.bagCap(p)) { say('Your bag is full! Empty the trap first.'); return; }
                    p.bag.push(tp.rat);
                }
                W.traps.splice(W.traps.indexOf(tp), 1);
                p.inv['t' + tp.tier] = (p.inv['t' + tp.tier] || 0) + 1;
                if (tp.bait) p.inv.bait++;
                sfx('place', tp.x, tp.y, pid);
                dirty();
                return;
            }
            case 'lure': {
                if (p.inv.lure <= 0) { say('No lures left. Mags sells them.'); return; }
                let x = +d.x, y = +d.y;
                if (!isFinite(x) || !isFinite(y)) return;
                const dd = Math.hypot(x - p.x, y - p.y), maxD = 7;
                if (dd > maxD) { x = p.x + (x - p.x) / dd * maxD; y = p.y + (y - p.y) / dd * maxD; }
                const spot = M.ray(p.x, p.y, x, y);
                p.inv.lure--;
                const wm = D.skill(p, 'whisper') * (W.perks.whistle ? 1.5 : 1);
                const l = { id: W.nextId++, x: spot.x, y: spot.y, r: Math.round(9 * wm), t: 14 * D.skill(p, 'whisper'), owner: pid };
                l.field = M.field(Math.floor(l.x), Math.floor(l.y), l.r + 1);
                W.lures.push(l);
                W.rats.forEach(r => { if (r.st === ST.sleep && dist(r, l) < 4) { r.st = ST.wander; r.t = 1; } });
                sfx('lure', l.x, l.y);
                dirty();
                return;
            }
            case 'deposit': {
                if (!near(M.storage, 3.5)) return;
                const cap = S.storageCap();
                let n = 0;
                while (p.bag.length && W.storage.length < cap) { W.storage.push(p.bag.pop()); n++; }
                if (!n) say(p.bag.length ? 'The storage is full! Upgrade it at Mags (Storage tab).' : 'Your bag is empty.');
                else { toast('Put ' + n + ' rat' + (n > 1 ? 's' : '') + ' in the storage.' + (p.bag.length ? ' The storage is full!' : ''), 'info', pid); sfx('cage', M.storage.x, M.storage.y, pid); }
                dirty();
                return;
            }
            case 'sell': {
                if (!atMags()) { say('Go to Mags to sell.'); return; }
                let src = null;
                if (d.src === 'bag') src = p.bag;
                else if (d.src === 'storage') src = W.storage;
                else if (d.src === 'cargo') { const v = W.vehicles.find(o => o.id === d.vid); if (v && !v.gone && dist(v, M.mags) < 12) src = v.cargo; }
                if (!src || !src.length) { say('Nothing to sell there.'); return; }
                // keep the rats the current quest wants
                let keep = new Set();
                if (d.keep) {
                    const q = S.currentQuest();
                    if (q) {
                        const have = (d.src === 'bag' ? 0 : p.bag.filter(q.m).length) + (d.src === 'storage' ? 0 : W.storage.filter(q.m).length);
                        const need = Math.max(0, q.n - have);
                        pickMatching(src, q.m, need).forEach(o => keep.add(o.i));
                    }
                }
                if (Array.isArray(d.only)) { const only = new Set(d.only); src.forEach((it, i) => { if (!only.has(D.ratKey(it))) keep.add(i); }); }
                const mult = D.skill(p, 'haggle');
                let total = 0, n = 0;
                for (let i = src.length - 1; i >= 0; i--) {
                    if (keep.has(i)) continue;
                    total += Math.round(D.price(src[i]) * mult);
                    src.splice(i, 1); n++;
                }
                if (!n) { say('Everything there is kept for Mags\' job.'); return; }
                W.bank += total; W.stats.earned += total; W.stats.sold += n;
                toast(p.name + ' sold ' + n + ' rat' + (n > 1 ? 's' : '') + ' for $' + total + '.', 'good');
                sfx('cash');
                dirty();
                return;
            }
            case 'quest': {
                if (!atMags()) return;
                const q = S.currentQuest();
                if (!q) return;
                const fromBag = pickMatching(p.bag, q.m, q.n);
                const fromSto = pickMatching(W.storage, q.m, q.n - fromBag.length);
                if (fromBag.length + fromSto.length < q.n) { say('Mags needs ' + q.need + '. You have ' + (fromBag.length + fromSto.length) + '.'); return; }
                fromBag.map(o => o.i).sort((x, y) => y - x).forEach(i => p.bag.splice(i, 1));
                fromSto.map(o => o.i).sort((x, y) => y - x).forEach(i => W.storage.splice(i, 1));
                applyReward(q.reward, p);
                toast('Job done: "' + q.title + '". Reward: ' + q.rtext + '.', 'good');
                sfx('fanfare');
                if (q.main) { W.quest.i++; if (W.quest.i >= D.QUESTS.length) newOddJob(); }
                else newOddJob();
                dirty();
                return;
            }
            case 'buy': {
                if (!atMags()) { say('Go to Mags to buy things.'); return; }
                const w = d.what;
                if (w === 'net') {
                    const i = d.i | 0, net = D.NETS[i];
                    if (!net || i <= p.net) return;
                    if (!pay(net.price)) return;
                    p.net = i; toast('You bought the ' + net.name + '.', 'good', pid);
                } else if (w === 'trap') {
                    const t = D.TRAPS[d.tier], n = Math.max(1, Math.min(10, d.n | 0));
                    if (!t || (t.unlock && !W.unlocks[t.unlock])) return;
                    if (!pay(t.price * n)) return;
                    p.inv['t' + d.tier] = (p.inv['t' + d.tier] || 0) + n;
                } else if (w === 'bait' || w === 'lure') {
                    const it = D.ITEMS[w];
                    if (!pay(it.price)) return;
                    p.inv[w] = (p.inv[w] || 0) + it.give;
                } else if (w === 'veh') {
                    const def = D.VEHICLES[d.kind];
                    if (!def || W.owned[d.kind]) return;
                    if (!pay(Math.round(def.price * (W.discounts[d.kind] ? 0.5 : 1)))) return;
                    W.owned[d.kind] = true; spawnVehicle(d.kind);
                    toast('The party bought the ' + def.name + '! It waits ' + (def.rail ? 'on the Service Line next to the camp.' : 'in the camp.'), 'good');
                } else if (w === 'storage') {
                    const next = D.STORAGE[W.storageLv + 1];
                    if (!next) return;
                    if (!pay(next.price)) return;
                    W.storageLv++;
                    toast('Storage upgraded: room for ' + next.cap + ' rats.', 'good');
                } else if (w === 'lockbox') {
                    if (W.perks.lockbox) return;
                    if (!pay(D.LOCKBOX_PRICE)) return;
                    W.perks.lockbox = true;
                    toast('Lockbox fitted: Thieves can\'t open the storage any more.', 'good');
                } else if (w === 'skill') {
                    const sk = D.SKILLS[d.k];
                    if (!sk) return;
                    const lv = p.skills[d.k] || 0;
                    if (lv >= sk.prices.length) return;
                    if (!pay(sk.prices[lv])) return;
                    p.skills[d.k] = lv + 1;
                    toast(sk.name + ' is now level ' + (lv + 1) + '.', 'good', pid);
                }
                dirty();
                return;
            }
            case 'horn': {
                if (!p.seat || W.t - (p.hornT || -9) < 1.4) return;
                const v = W.vehicles.find(o => o.id === p.seat.v);
                if (v && v.kind === 'railcar') { p.hornT = W.t; sfx('horn', v.x, v.y); W.rats.forEach(r => { if (dist(r, v) < 8 && r.st !== ST.flee) { r.threat = { x: v.x, y: v.y }; r.st = ST.flee; r.fleeT = 2; } }); }
                return;
            }
            case 'veh': {
                const v = W.vehicles.find(o => o.id === d.id);
                if (d.op === 'exit') { leaveVehicle(p); return; }
                if (!v || v.gone) return;
                const def = D.VEHICLES[v.kind];
                const close = near(v, 2.2) || (p.seat && p.seat.v === v.id);
                if (!close) return;
                if (d.op === 'drive' || d.op === 'ride') {
                    if (p.seat || p.push || !def.rail) return;
                    const s = d.op === 'drive' ? (v.seats[0] == null ? 0 : -1) : v.seats.findIndex((o, i) => i > 0 && o == null);
                    if (s < 0) { say(d.op === 'drive' ? 'Someone is already driving.' : 'No free seat.'); return; }
                    v.seats[s] = pid; p.seat = { v: v.id, s };
                } else if (d.op === 'push') {
                    if (p.seat || p.push || def.rail) return;
                    if (v.push != null && W.players[v.push]) { say('Someone is already pushing it.'); return; }
                    v.push = pid; p.push = v.id;
                } else if (d.op === 'release') {
                    if (p.push === v.id) { v.push = null; p.push = null; }
                } else if (d.op === 'unload') {
                    let n = 0;
                    while (p.bag.length && v.cargo.length < def.cargo) { v.cargo.push(p.bag.pop()); n++; }
                    say(n ? 'Loaded ' + n + ' rat' + (n > 1 ? 's' : '') + ' into the ' + def.name + '.' : (p.bag.length ? 'The ' + def.name + ' is full.' : 'Your bag is empty.'), n ? 'info' : 'bad');
                } else if (d.op === 'take') {
                    const t = d.tier | 0;
                    if (!v.rack[t]) return;
                    v.rack[t]--; p.inv['t' + t] = (p.inv['t' + t] || 0) + 1;
                } else if (d.op === 'put') {
                    const t = d.tier | 0, used = v.rack[1] + v.rack[2] + v.rack[3];
                    if (!(p.inv['t' + t] > 0)) return;
                    if (used >= def.rack) { say('The trap rack is full.'); return; }
                    p.inv['t' + t]--; v.rack[t]++;
                } else if (d.op === 'toStorage') {
                    if (dist(v, M.storage) > 9) { say('Park the ' + def.name + ' closer to the storage.'); return; }
                    const cap = S.storageCap();
                    let n = 0;
                    while (v.cargo.length && W.storage.length < cap) { W.storage.push(v.cargo.pop()); n++; }
                    say(n ? 'Moved ' + n + ' rats into the storage.' : 'The storage is full.', n ? 'info' : 'bad');
                }
                dirty();
                return;
            }
        }
    };
    S.vehicleNearStorage = (w) => (w || W).vehicles.filter(v => !v.gone && dist(v, M.storage) <= 9);
    return S;
})();
