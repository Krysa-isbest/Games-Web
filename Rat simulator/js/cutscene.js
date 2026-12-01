'use strict';
// Short drawn cutscenes: a few animated panels with typed-out captions. Click or Space = next, Skip = end.
RS.Cutscene = (() => {
    const C = {};
    let cv, c, panels = [], idx = 0, t = 0, typed = 0, done = null, running = false, raf = 0, last = 0;

    // ---------- scenery helpers ----------
    const rain = (w, h, n, a) => { c.strokeStyle = 'rgba(170,190,220,' + a + ')'; c.lineWidth = 1; for (let i = 0; i < n; i++) { const x = (i * 97 + t * 400) % (w + 100) - 50, y = (i * 53 + t * 900) % (h + 50) - 25; c.beginPath(); c.moveTo(x, y); c.lineTo(x - 6, y + 18); c.stroke(); } };
    const eyes = (x, y, s, col) => { c.fillStyle = col || '#ff3b2f'; c.beginPath(); c.arc(x - s, y, s * 0.55, 0, 7); c.arc(x + s, y, s * 0.55, 0, 7); c.fill(); };
    const person = (x, y, s, col, lamp) => {
        c.fillStyle = '#0b0b10';
        c.beginPath(); c.arc(x, y - s * 1.75, s * 0.32, 0, 7); c.fill();
        c.fillRect(x - s * 0.4, y - s * 1.45, s * 0.8, s * 1.0);
        c.fillRect(x - s * 0.35, y - s * 0.5, s * 0.28, s * 0.5); c.fillRect(x + s * 0.07, y - s * 0.5, s * 0.28, s * 0.5);
        c.fillStyle = col; c.fillRect(x - s * 0.4, y - s * 1.45, s * 0.8, s * 0.12);
        if (lamp) {
            const g = c.createRadialGradient(x + s * 0.3, y - s * 1.75, 0, x + s * 0.3, y - s * 1.75, s * 6);
            g.addColorStop(0, 'rgba(255,240,180,0.35)'); g.addColorStop(1, 'rgba(255,240,180,0)');
            c.fillStyle = g; c.beginPath(); c.moveTo(x + s * 0.3, y - s * 1.75); c.arc(x + s * 0.3, y - s * 1.75, s * 6, lamp - 0.35, lamp + 0.35); c.fill();
        }
    };
    const tunnel = (w, h) => {
        c.fillStyle = '#07080b'; c.fillRect(0, 0, w, h);
        const g = c.createRadialGradient(w / 2, h * 0.55, 10, w / 2, h * 0.55, w * 0.6);
        g.addColorStop(0, '#1b1d23'); g.addColorStop(1, '#050507'); c.fillStyle = g;
        c.beginPath(); c.ellipse(w / 2, h * 0.62, w * 0.55, h * 0.62, 0, Math.PI, 0); c.lineTo(w, h); c.lineTo(0, h); c.fill();
        c.strokeStyle = '#3a3f46'; c.lineWidth = 4;
        c.beginPath(); c.moveTo(w * 0.42, h * 0.62); c.lineTo(w * 0.1, h); c.moveTo(w * 0.58, h * 0.62); c.lineTo(w * 0.9, h); c.stroke();
        c.strokeStyle = '#3a2a1e'; c.lineWidth = 6;
        for (let k = 0; k < 9; k++) { const p = Math.pow(k / 8, 1.8), y = h * 0.62 + p * h * 0.38, hw = w * (0.08 + p * 0.4); c.beginPath(); c.moveTo(w / 2 - hw, y); c.lineTo(w / 2 + hw, y); c.stroke(); }
    };

    // ---------- the scenes ----------
    const SCENES = {
        subway: [
            { text: 'Six years ago the city closed the Old Line. Nobody ever said why.', draw: (w, h) => {
                const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#0a0d1c'); g.addColorStop(1, '#232338'); c.fillStyle = g; c.fillRect(0, 0, w, h);
                c.fillStyle = '#0d0f18';
                for (let i = 0; i < 14; i++) { const bw = w / 12, bh = h * (0.25 + ((i * 37) % 10) / 22); c.fillRect(i * bw - 10, h * 0.75 - bh, bw - 6, bh); for (let wy = 0; wy < 7; wy++) for (let wx = 0; wx < 3; wx++) if ((i * 7 + wy * 3 + wx) % 4 === 0) { c.fillStyle = 'rgba(255,210,120,' + (0.4 + 0.2 * Math.sin(t + i + wy)) + ')'; c.fillRect(i * bw + wx * bw / 3.4, h * 0.75 - bh + 12 + wy * 20, 6, 9); c.fillStyle = '#0d0f18'; } }
                c.fillStyle = '#141414'; c.fillRect(0, h * 0.75, w, h * 0.25);
                // the boarded entrance
                const ex = w * 0.5, ey = h * 0.75;
                c.fillStyle = '#20242c'; c.fillRect(ex - 110, ey - 120, 220, 120);
                c.fillStyle = '#05060a'; c.fillRect(ex - 85, ey - 95, 170, 95);
                c.fillStyle = '#6b4e33'; for (let k = 0; k < 4; k++) { c.save(); c.translate(ex, ey - 50 + k * 18 - 25); c.rotate(k % 2 ? 0.12 : -0.1); c.fillRect(-95, -6, 190, 12); c.restore(); }
                c.fillStyle = '#c0392b'; c.fillRect(ex - 120, ey - 150, 240, 30); c.fillStyle = '#fff'; c.font = 'bold 18px system-ui'; c.textAlign = 'center'; c.fillText('OLD LINE  ·  CLOSED', ex, ey - 129);
                rain(w, h, 120, 0.35);
            } },
            { text: 'Rent is due. Word on the street: somebody down there pays cash for rats.', draw: (w, h) => {
                c.fillStyle = '#0c0d12'; c.fillRect(0, 0, w, h);
                c.fillStyle = '#1b1e25'; c.fillRect(0, h * 0.78, w, h * 0.22);
                c.fillStyle = '#2b2f38'; c.fillRect(w * 0.1, h * 0.1, w * 0.8, h * 0.68);
                c.fillStyle = '#05060a'; c.fillRect(w * 0.18, h * 0.22, w * 0.64, h * 0.56);
                // the torn flyer
                c.save(); c.translate(w * 0.72, h * 0.32); c.rotate(0.06 + Math.sin(t * 2) * 0.01);
                c.fillStyle = '#e8e0c8'; c.fillRect(-70, -50, 140, 100);
                c.fillStyle = '#222'; c.font = 'bold 17px system-ui'; c.textAlign = 'center'; c.fillText('CASH FOR RATS', 0, -22);
                c.font = '12px system-ui'; c.fillText('Any size. Any colour.', 0, 0); c.fillText('Ask for MAGS', 0, 18); c.fillText('Signal Room, Old Line', 0, 34);
                c.restore();
                const bob = Math.sin(t * 3) * 2;
                person(w * 0.36, h * 0.82 + bob, 46, '#ffb02e', -0.3);
                person(w * 0.48, h * 0.82 - bob, 44, '#4cc9f0', -0.5);
                rain(w, h, 60, 0.2);
            } },
            { text: 'There are a LOT of rats down here. And some of them... shine.', draw: (w, h) => {
                tunnel(w, h);
                for (let i = 0; i < 26; i++) { const x = (i * 131) % w, y = h * 0.5 + ((i * 71) % 100) / 100 * h * 0.45, blink = Math.sin(t * 2 + i * 1.7) > -0.7; if (blink) eyes(x, y, 3 + (i % 3), 'rgba(255,60,40,0.85)'); }
                const gx = w * 0.5 + Math.sin(t * 1.3) * 60, gy = h * 0.8;
                const g = c.createRadialGradient(gx, gy, 0, gx, gy, 80); g.addColorStop(0, 'rgba(255,215,80,0.5)'); g.addColorStop(1, 'rgba(255,215,80,0)');
                c.fillStyle = g; c.beginPath(); c.arc(gx, gy, 80, 0, 7); c.fill();
                RS.R.drawRat(c, gx, gy, Math.cos(t * 1.3) > 0 ? 0 : Math.PI, { ty: 'runner', fu: 'brown', sz: 'big', ma: 'gold', ex: 'none' }, { t, s: 130, moving: true, portrait: true });
            } },
            { text: 'MAGS: "New catchers? Good. I pay for every rat. More for the strange ones."', draw: (w, h) => {
                c.fillStyle = '#120d0a'; c.fillRect(0, 0, w, h);
                c.fillStyle = '#2a1e16'; c.fillRect(0, h * 0.7, w, h * 0.3);
                c.fillStyle = '#1e1a18'; c.fillRect(w * 0.15, h * 0.12, w * 0.7, h * 0.12);
                for (let i = 0; i < 16; i++) { c.fillStyle = ['#c33', '#3c3', '#cc3'][i % 3]; c.globalAlpha = Math.sin(t * 3 + i) > 0 ? 1 : 0.3; c.beginPath(); c.arc(w * 0.18 + i * w * 0.04, h * 0.18, 5, 0, 7); c.fill(); }
                c.globalAlpha = 1;
                // fire barrel
                const fx = w * 0.62, fy = h * 0.72;
                const g = c.createRadialGradient(fx, fy - 40, 0, fx, fy - 40, 260); g.addColorStop(0, 'rgba(255,140,40,0.45)'); g.addColorStop(1, 'rgba(255,120,40,0)');
                c.fillStyle = g; c.fillRect(0, 0, w, h);
                c.fillStyle = '#3a3a3e'; c.fillRect(fx - 34, fy - 60, 68, 90);
                for (let i = 0; i < 7; i++) { c.fillStyle = i % 2 ? 'rgba(255,180,50,0.9)' : 'rgba(255,90,20,0.85)'; c.beginPath(); c.ellipse(fx + Math.sin(t * 7 + i) * 12, fy - 70 - i * 6 - Math.abs(Math.sin(t * 9 + i)) * 14, 12 - i, 18 - i * 1.5, 0, 0, 7); c.fill(); }
                // Mags
                const mx = w * 0.4, my = h * 0.75;
                c.fillStyle = '#5b4a3a'; c.beginPath(); c.ellipse(mx, my - 60, 62, 80, 0, 0, 7); c.fill();
                c.fillStyle = '#7a3b3b'; c.fillRect(mx - 46, my - 130, 92, 18);
                c.fillStyle = '#d9a982'; c.beginPath(); c.arc(mx, my - 160, 34, 0, 7); c.fill();
                c.fillStyle = '#ddd'; c.beginPath(); c.arc(mx - 30, my - 150, 14, 0, 7); c.arc(mx + 30, my - 150, 14, 0, 7); c.fill();
                c.fillStyle = '#c94f6d'; c.beginPath(); c.arc(mx, my - 168, 36, Math.PI, 0); c.fill(); c.fillRect(mx - 36, my - 172, 72, 8);
                c.fillStyle = '#e7d9c3'; c.beginPath(); c.arc(mx, my - 206, 10, 0, 7); c.fill();
                c.fillStyle = '#222'; c.beginPath(); c.arc(mx - 12, my - 160, 3, 0, 7); c.arc(mx + 12, my - 160, 3, 0, 7); c.fill();
                c.strokeStyle = '#6b3b2b'; c.lineWidth = 2; c.beginPath(); c.arc(mx, my - 148, 10, 0.2, Math.PI - 0.2); c.stroke();
            } },
            { text: 'MAGS: "And mind the tracks, love. The trains still run."', draw: (w, h) => {
                tunnel(w, h);
                const k = Math.min(1, t / 4.5), r = 10 + k * k * w * 0.35;
                const g = c.createRadialGradient(w / 2, h * 0.62, 0, w / 2, h * 0.62, r * 2.5); g.addColorStop(0, 'rgba(255,255,230,' + (0.3 + k * 0.6) + ')'); g.addColorStop(1, 'rgba(255,255,230,0)');
                c.fillStyle = g; c.fillRect(0, 0, w, h);
                c.fillStyle = '#fff'; c.beginPath(); c.arc(w / 2 - r * 0.5, h * 0.62, 4 + k * 30, 0, 7); c.arc(w / 2 + r * 0.5, h * 0.62, 4 + k * 30, 0, 7); c.fill();
                if ((t * 6 | 0) % 2) { c.fillStyle = '#ff2a20'; c.beginPath(); c.arc(w * 0.08, h * 0.3, 10, 0, 7); c.arc(w * 0.92, h * 0.3, 10, 0, 7); c.fill(); }
                c.save(); c.translate((Math.random() - 0.5) * k * 8, (Math.random() - 0.5) * k * 8); c.restore();
            }, horn: true },
            { text: '', title: true, draw: (w, h) => {
                c.fillStyle = '#07080b'; c.fillRect(0, 0, w, h);
                c.textAlign = 'center'; c.fillStyle = '#e6be3c'; c.font = '600 18px system-ui'; c.fillText('MAP 1', w / 2, h * 0.42);
                c.fillStyle = '#fff'; c.font = '800 ' + Math.round(Math.min(90, w / 9)) + 'px system-ui'; c.fillText('THE SUBWAY', w / 2, h * 0.42 + Math.min(90, w / 9) + 6);
                c.fillStyle = 'rgba(255,255,255,0.6)'; c.font = '16px system-ui'; c.fillText('Catch rats. Sell them to Mags. Mind the trains.', w / 2, h * 0.42 + Math.min(90, w / 9) + 44);
            } }
        ],
        ending: [
            { text: 'MAGS: "Diamond. Clear as ice. This one came up through the pump room, from the old sewers."', draw: (w, h) => {
                c.fillStyle = '#0a0c12'; c.fillRect(0, 0, w, h);
                const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, 260); g.addColorStop(0, 'rgba(150,230,255,0.4)'); g.addColorStop(1, 'rgba(150,230,255,0)');
                c.fillStyle = g; c.fillRect(0, 0, w, h);
                RS.R.drawRat(c, w / 2, h / 2, Math.sin(t) * 0.3, { ty: 'runner', fu: 'white', sz: 'big', ma: 'diamond', ex: 'none' }, { t, s: 220, portrait: true });
            } },
            { text: 'MAGS: "That\'s where it all comes from. Below us. My knees won\'t take me down there. But yours will."', draw: (w, h) => {
                c.fillStyle = '#06080a'; c.fillRect(0, 0, w, h);
                c.fillStyle = '#1a2a1e'; c.beginPath(); c.ellipse(w / 2, h * 0.6, 140, 110, 0, 0, 7); c.fill();
                c.fillStyle = '#020302'; c.beginPath(); c.ellipse(w / 2, h * 0.6, 110, 85, 0, 0, 7); c.fill();
                for (let i = 0; i < 8; i++) { const a = i / 8 * 6.28 + t * 0.4; c.fillStyle = 'rgba(120,255,140,' + (0.25 + 0.2 * Math.sin(t * 3 + i)) + ')'; c.beginPath(); c.arc(w / 2 + Math.cos(a) * 60, h * 0.6 + Math.sin(a) * 40, 6, 0, 7); c.fill(); }
                c.strokeStyle = '#555'; c.lineWidth = 6; for (let k = 0; k < 5; k++) { c.beginPath(); c.moveTo(w / 2 - 50, h * 0.32 + k * 28); c.lineTo(w / 2 + 50, h * 0.32 + k * 28); c.stroke(); }
            } },
            { text: '', title: true, draw: (w, h) => {
                c.fillStyle = '#07080b'; c.fillRect(0, 0, w, h);
                c.textAlign = 'center'; c.fillStyle = '#7dff9a'; c.font = '600 18px system-ui'; c.fillText('THE SUBWAY STORY IS DONE', w / 2, h * 0.4);
                c.fillStyle = '#fff'; c.font = '800 ' + Math.round(Math.min(70, w / 11)) + 'px system-ui'; c.fillText('THE SEWERS', w / 2, h * 0.4 + Math.min(70, w / 11) + 6);
                c.fillStyle = 'rgba(255,255,255,0.6)'; c.font = '16px system-ui'; c.fillText('Coming in a later update. Mags has odd jobs for you until then.', w / 2, h * 0.4 + Math.min(70, w / 11) + 44);
            } }
        ]
    };

    C.play = (id, onDone) => {
        const box = document.getElementById('cutscene');
        cv = document.getElementById('cs-cv'); c = cv.getContext('2d');
        panels = SCENES[id] || [];
        idx = 0; t = 0; typed = 0; done = onDone; running = true;
        box.classList.add('show');
        resize();
        last = performance.now();
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(loop);
        if (panels[0] && panels[0].horn) RS.Audio.play('horn');
    };
    C.running = () => running;
    function resize() { cv.width = innerWidth; cv.height = innerHeight; }
    addEventListener('resize', () => { if (running) resize(); });
    C.next = () => {
        if (!running) return;
        const p = panels[idx];
        if (p && typed < p.text.length) { typed = p.text.length; return; }
        idx++; t = 0; typed = 0;
        if (idx >= panels.length) return C.end();
        if (panels[idx].horn) RS.Audio.play('horn');
        RS.Audio.play('click');
    };
    C.end = () => {
        if (!running) return;
        running = false;
        cancelAnimationFrame(raf);
        document.getElementById('cutscene').classList.remove('show');
        const d = done; done = null;
        if (d) d();
    };
    function loop(now) {
        if (!running) return;
        const dt = Math.min(0.05, (now - last) / 1000); last = now;
        t += dt;
        const p = panels[idx];
        if (!p) return C.end();
        typed = Math.min(p.text.length, typed + dt * 38);
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.textAlign = 'left';
        p.draw(cv.width, cv.height);
        // fade in each panel
        if (t < 0.5) { c.fillStyle = 'rgba(0,0,0,' + (1 - t / 0.5) + ')'; c.fillRect(0, 0, cv.width, cv.height); }
        document.getElementById('cs-text').textContent = p.text.slice(0, Math.floor(typed));
        document.getElementById('cs-text').style.display = p.text ? '' : 'none';
        // move on by itself after a while
        const wait = p.title ? 3.5 : 2.4 + p.text.length / 38;
        if (t > wait) C.next();
        raf = requestAnimationFrame(loop);
    }
    return C;
})();
