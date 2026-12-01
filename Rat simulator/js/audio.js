'use strict';
// All sounds are made with WebAudio (no sound files). Sounds with a position get quieter with distance.
RS.Audio = (() => {
    const A = { vol: 0.7, music: 0.5 };
    let ac = null, master = null, amb = null, rumble = null, rumbleGain = null, noiseBuf = null;
    try { const v = parseFloat(localStorage.getItem('rs_vol')); if (isFinite(v)) A.vol = v; const m = parseFloat(localStorage.getItem('rs_amb')); if (isFinite(m)) A.music = m; } catch (e) {}

    A.unlock = () => {
        if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
        try {
            ac = new (window.AudioContext || window.webkitAudioContext)();
            master = ac.createGain(); master.gain.value = A.vol; master.connect(ac.destination);
            noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
            const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
            startAmbience();
        } catch (e) { ac = null; }
    };
    A.setVol = v => { A.vol = v; if (master) master.gain.value = v; try { localStorage.setItem('rs_vol', v); } catch (e) {} };
    A.setAmb = v => { A.music = v; if (amb) amb.gain.value = 0.06 * v; try { localStorage.setItem('rs_amb', v); } catch (e) {} };

    function noise(dur, f, q, type, g0, out) {
        const s = ac.createBufferSource(); s.buffer = noiseBuf;
        const fl = ac.createBiquadFilter(); fl.type = type || 'bandpass'; fl.frequency.value = f; fl.Q.value = q || 1;
        const g = ac.createGain(); const t = ac.currentTime;
        g.gain.setValueAtTime(g0, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
        s.connect(fl); fl.connect(g); g.connect(out || master);
        s.start(t, Math.random()); s.stop(t + dur + 0.05);
        return fl;
    }
    function tone(f0, f1, dur, type, g0, out, delay) {
        const o = ac.createOscillator(); o.type = type || 'sine';
        const g = ac.createGain(); const t = ac.currentTime + (delay || 0);
        o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(g0, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g); g.connect(out || master);
        o.start(t); o.stop(t + dur + 0.05);
    }
    function squeak(out, g, delay) {
        const f = 2400 + Math.random() * 1800;
        tone(f, f * (1.2 + Math.random() * 0.4), 0.07 + Math.random() * 0.05, 'triangle', g || 0.08, out, delay);
        if (Math.random() < 0.6) tone(f * 1.1, f * 0.9, 0.06, 'triangle', (g || 0.08) * 0.8, out, (delay || 0) + 0.09);
    }

    function startAmbience() {
        // a low tunnel drone plus a quiet rumble that gets loud when a train passes
        amb = ac.createGain(); amb.gain.value = 0.06 * A.music; amb.connect(master);
        const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
        const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 180;
        s.connect(f); f.connect(amb); s.start();
        const o = ac.createOscillator(); o.frequency.value = 52; const og = ac.createGain(); og.gain.value = 0.25; o.connect(og); og.connect(amb); o.start();
        rumble = ac.createBufferSource(); rumble.buffer = noiseBuf; rumble.loop = true;
        const rf = ac.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 260;
        rumbleGain = ac.createGain(); rumbleGain.gain.value = 0;
        rumble.connect(rf); rf.connect(rumbleGain); rumbleGain.connect(master); rumble.start();
    }

    // volume from distance to the local player (null position = full volume)
    function near(x, y, range) {
        if (x == null || !RS.Player) return 1;
        const d = Math.hypot(x - RS.Player.x, y - RS.Player.y);
        return Math.max(0, 1 - d / (range || 14));
    }
    A.play = (name, x, y) => {
        if (!ac) return;
        const v = near(x, y, name === 'horn' || name === 'crash' ? 40 : 15);
        if (v <= 0.02) return;
        const out = ac.createGain(); out.gain.value = v; out.connect(master);
        switch (name) {
            case 'swing': noise(0.18, 900, 0.8, 'bandpass', 0.25, out); break;
            case 'catch': noise(0.08, 300, 1, 'lowpass', 0.4, out); squeak(out, 0.1); break;
            case 'squeak': squeak(out, 0.05); break;
            case 'snap': noise(0.06, 2500, 2, 'bandpass', 0.5, out); tone(900, 300, 0.08, 'square', 0.06, out); squeak(out, 0.08, 0.05); break;
            case 'clank': tone(240, 120, 0.25, 'square', 0.1, out); noise(0.2, 1200, 3, 'bandpass', 0.3, out); break;
            case 'place': noise(0.07, 1800, 2, 'bandpass', 0.25, out); tone(500, 380, 0.06, 'triangle', 0.08, out); break;
            case 'cage': noise(0.15, 1500, 4, 'bandpass', 0.3, out); break;
            case 'lure': for (let i = 0; i < 4; i++) squeak(out, 0.07, i * 0.12); break;
            case 'cash': tone(1320, 1320, 0.09, 'square', 0.05, out); tone(1760, 1760, 0.16, 'square', 0.05, out, 0.08); break;
            case 'fanfare': [523, 659, 784, 1046].forEach((f, i) => tone(f, f, 0.22, 'triangle', 0.09, out, i * 0.11)); break;
            case 'best': [880, 1175].forEach((f, i) => tone(f, f, 0.18, 'sine', 0.08, out, i * 0.09)); break;
            case 'hit': noise(0.4, 200, 0.5, 'lowpass', 0.8, out); tone(120, 40, 0.4, 'sine', 0.3, out); break;
            case 'crash': noise(0.7, 600, 0.6, 'lowpass', 0.9, out); tone(90, 30, 0.6, 'sawtooth', 0.15, out); break;
            case 'steal': squeak(out, 0.1); noise(0.2, 2000, 3, 'bandpass', 0.2, out); break;
            case 'horn': {
                [311, 370].forEach(f => {
                    const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
                    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
                    const g = ac.createGain(); const t = ac.currentTime;
                    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09, t + 0.05);
                    g.gain.setValueAtTime(0.09, t + 0.9); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
                    o.connect(lp); lp.connect(g); g.connect(out); o.start(t); o.stop(t + 1.3);
                });
                break;
            }
            case 'water': noise(1.5, 500, 0.4, 'lowpass', 0.25, out); break;
            case 'click': tone(700, 600, 0.04, 'square', 0.04, out); break;
            case 'error': tone(220, 180, 0.15, 'square', 0.06, out); break;
            case 'step': noise(0.04, 400, 1, 'lowpass', 0.05, out); break;
        }
    };
    // every frame: train rumble, lure squeaks, the odd rat squeak in the dark
    let squeakT = 0, lureT = 0;
    A.update = (dt, W) => {
        if (!ac || !W) return;
        let rum = 0;
        W.trains.forEach(tr => {
            if (tr.ph !== 2) return;
            const L = RS.Map.lines[tr.i];
            const d = Math.hypot(tr.x - tr.dir * 6 - RS.Player.x, L.row - RS.Player.y);
            rum = Math.max(rum, Math.max(0, 1 - d / 35));
        });
        rumbleGain.gain.value += (rum * 0.8 - rumbleGain.gain.value) * Math.min(1, dt * 6);
        lureT -= dt;
        if (lureT <= 0) { lureT = 0.45; W.lures.forEach(l => { const v = near(l.x, l.y, 16); if (v > 0.05) { const g = ac.createGain(); g.gain.value = v; g.connect(master); squeak(g, 0.06); } }); }
        squeakT -= dt;
        if (squeakT <= 0) {
            squeakT = 1.5 + Math.random() * 3;
            const r = W.rats[Math.random() * W.rats.length | 0];
            if (r && isFinite(r.x)) A.play('squeak', r.x, r.y);
        }
    };
    return A;
})();
