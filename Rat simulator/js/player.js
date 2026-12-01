'use strict';
// The local player: moves on this computer (no waiting for the host), drives the vehicle they sit in,
// and sends their position. Catching, traps and lures are actions that the host decides.
RS.Player = (() => {
    const P = { x: 0, y: 0, ang: 0, mv: 0, stam: 100, stunT: 0, cd: 0, swingT: 0, tool: 'net', tired: false };
    const D = RS.D, M = RS.Map;
    const RAD = 0.3;
    P.TOOLS = ['net', 'trap', 'lure'];

    P.reset = (x, y) => { P.x = x; P.y = y; P.stam = 100; P.stunT = 0; P.cd = 0; P.swingT = 0; };
    const meP = () => RS.G.W && RS.G.W.players[RS.G.me];
    P.me = meP;
    P.stunned = () => P.stunT > 0 || (meP() && meP().stun > 0 && RS.Sync.mode !== 'client');
    P.vehicle = () => { const p = meP(); return p && p.seat ? RS.G.W.vehicles.find(v => v.id === p.seat.v) : null; };
    P.drivingId = () => {
        const p = meP();
        if (!p || !p.seat || p.seat.s !== 0) return null;
        const v = RS.G.W.vehicles.find(o => o.id === p.seat.v);
        return v && D.VEHICLES[v.kind].rail && !v.gone ? v.id : null;
    };
    P.cartPos = () => ({ x: P.x + Math.cos(P.ang) * 0.75, y: P.y + Math.sin(P.ang) * 0.75, ang: P.ang });

    function floodAt(x, y) {
        const z = M.zoneAt(Math.floor(x), Math.floor(y));
        if (!z) return 0;
        const f = RS.G.W.floods.find(o => o.id === z);
        return f ? f.lv : 0;
    }
    P.floodAt = floodAt;

    P.update = (dt, inp) => {
        const W = RS.G.W, me = meP();
        if (!W || !me) return;
        P.stunT = Math.max(0, P.stunT - dt);
        P.cd = Math.max(0, P.cd - dt);
        P.swingT = Math.max(0, P.swingT - dt);
        let ix = 0, iy = 0;
        if (!RS.G.panelOpen() && !RS.G.chatting) {
            if (inp.key('KeyW') || inp.key('ArrowUp')) iy -= 1;
            if (inp.key('KeyS') || inp.key('ArrowDown')) iy += 1;
            if (inp.key('KeyA') || inp.key('ArrowLeft')) ix -= 1;
            if (inp.key('KeyD') || inp.key('ArrowRight')) ix += 1;
        }
        const stunned = P.stunned();
        if (stunned) { ix = 0; iy = 0; }
        // aim at the mouse
        const m = RS.R.screenToWorld(inp.mx, inp.my);
        const v = P.vehicle();
        if (v && !v.gone) {
            const def = D.VEHICLES[v.kind];
            if (me.seat.s === 0 && def.rail) {
                RS.Sim.railStep(v, ix, iy, dt, def, floodAt(v.x, v.y) > 0.5);
                P.ang = Math.atan2(m.y - v.y, m.x - v.x);
            } else P.ang = Math.atan2(m.y - P.y, m.x - P.x);
            const sp = RS.Sim.seatPos(v, me.seat.s);
            P.x = sp.x; P.y = sp.y;
            P.mv = 0;
            P.stam = Math.min(100, P.stam + 20 * dt);
            if (RS.Sync.mode !== 'client') RS.Sim.setPlayer(RS.G.me, P.packet());
            return;
        }
        P.ang = Math.atan2(m.y - P.y, m.x - P.x);
        const len = Math.hypot(ix, iy);
        const pushing = !!me.push;
        let mv = 0, spd = 0;
        if (len > 0) {
            ix /= len; iy /= len;
            const sneak = inp.key('KeyC') || inp.key('ControlLeft');
            const sprint = (inp.key('ShiftLeft') || inp.key('ShiftRight')) && !sneak && !pushing && !P.tired;
            if (sneak) { mv = 3; spd = 1.8; }
            else if (sprint) { mv = 2; spd = 5.6 * D.skill(me, 'legs'); P.stam -= 26 / D.skill(me, 'legs') * dt; if (P.stam <= 0) { P.stam = 0; P.tired = true; } }
            else { mv = 1; spd = 3.6; }
            if (pushing) spd = Math.min(spd, 3.1);
            if (W.perks && W.perks.shoes) spd *= 1.1;
            const lv = floodAt(P.x, P.y);
            if (lv > 0) spd *= 1 - lv * 0.55 * D.skill(me, 'swim');
            M.move(P, ix * spd * dt, iy * spd * dt, RAD);
        }
        if (mv !== 2) { P.stam = Math.min(100, P.stam + 16 * dt); if (P.tired && P.stam > 35) P.tired = false; }
        P.mv = mv;
        // never stay stuck inside a wall (after a teleport, a vehicle exit...)
        M.pushOut(P, RAD);
        if (RS.Sync.mode !== 'client') RS.Sim.setPlayer(RS.G.me, P.packet());
    };

    P.packet = () => {
        const o = { x: Math.round(P.x * 1000) / 1000, y: Math.round(P.y * 1000) / 1000, ang: Math.round(P.ang * 100) / 100, mv: P.mv };
        const id = P.drivingId();
        if (id != null) {
            const v = RS.G.W.vehicles.find(q => q.id === id);
            if (v) o.veh = { a: v.a, b: v.b, p: Math.round(v.p * 1000) / 1000, spd: Math.round(v.spd * 100) / 100 };
        }
        return o;
    };

    // ---------- tools ----------
    P.setTool = t => { if (P.TOOLS.includes(t)) P.tool = t; RS.UI.hotbar(); };
    P.cycleTool = d => { const i = P.TOOLS.indexOf(P.tool); P.setTool(P.TOOLS[(i + d + P.TOOLS.length) % P.TOOLS.length]); };
    P.swing = () => {
        const me = meP();
        if (!me || P.stunned() || P.cd > 0) return;
        if (me.push) { RS.UI.toast('Let go of the cart first (E).', 'bad'); return; }
        if (me.seat) {
            const v = P.vehicle();
            if (!v || me.seat.s === 0 || !D.VEHICLES[v.kind].passengerNet) { RS.UI.toast(me.seat.s === 0 ? 'The driver can\'t swing the net. Let a friend ride with you!' : 'You can\'t swing from here.', 'bad'); return; }
        }
        const net = D.NETS[me.net] || D.NETS[0];
        P.cd = net.cd * D.skill(me, 'hands');
        P.swingT = 0.3;
        RS.Sync.act('swing', { ang: P.ang });
        if (RS.Sync.mode === 'client') RS.Audio.play('swing');
    };
    P.use = () => {
        if (P.tool === 'net') return P.swing();
        const me = meP();
        if (!me || P.stunned()) return;
        const m = RS.R.screenToWorld(RS.G.input.mx, RS.G.input.my);
        if (P.tool === 'trap') {
            if (!((me.inv.t1 || 0) + (me.inv.t2 || 0) + (me.inv.t3 || 0))) { RS.UI.toast('No traps left. Buy them from Mags, or take some from a vehicle\'s rack.', 'bad'); return; }
            let x = m.x, y = m.y;
            const d = Math.hypot(x - P.x, y - P.y);
            if (d > 2) { x = P.x + (x - P.x) / d * 2; y = P.y + (y - P.y) / d * 2; }
            RS.Sync.act('trap', { x, y });
        } else if (P.tool === 'lure') {
            if (!(me.inv.lure > 0)) { RS.UI.toast('No lures left. Mags sells them.', 'bad'); return; }
            RS.Sync.act('lure', { x: m.x, y: m.y });
        }
    };
    return P;
})();
