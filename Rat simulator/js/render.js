'use strict';
// Drawing. The map is painted once onto a big canvas (32 px per tile), then every frame we draw the
// visible part of it, the moving things, and a darkness layer with holes cut out for the lights.
RS.R = (() => {
    const R = {};
    const D = RS.D, M = RS.Map;
    const TS = 32;
    let cv, ctx, mapCv = null, lightCv, lctx, miniCv = null;
    const cam = { x: 60, y: 40, z: 40, zoom: 1 };
    R.cam = cam;
    let dpr = 1;
    R.TS = TS;

    R.init = canvas => {
        cv = canvas; ctx = cv.getContext('2d');
        lightCv = document.createElement('canvas'); lctx = lightCv.getContext('2d');
        R.resize();
        addEventListener('resize', R.resize);
    };
    R.resize = () => {
        dpr = Math.min(1.5, window.devicePixelRatio || 1);
        cv.width = Math.floor(innerWidth * dpr); cv.height = Math.floor(innerHeight * dpr);
        lightCv.width = Math.ceil(cv.width / 2); lightCv.height = Math.ceil(cv.height / 2);
    };
    R.screenToWorld = (sx, sy) => ({ x: (sx * dpr - cv.width / 2) / cam.z + cam.x, y: (sy * dpr - cv.height / 2) / cam.z + cam.y });
    const wx = x => (x - cam.x) * cam.z + cv.width / 2;
    const wy = y => (y - cam.y) * cam.z + cv.height / 2;

    // ---------- small helpers ----------
    function hash(x, y, s) { let h = (x * 374761393 + y * 668265263 + (s || 0) * 982451653) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
    function shade(hex, f) {
        const n = parseInt(hex.slice(1), 16);
        let r = n >> 16 & 255, g = n >> 8 & 255, b = n & 255;
        r = Math.max(0, Math.min(255, r * f | 0)); g = Math.max(0, Math.min(255, g * f | 0)); b = Math.max(0, Math.min(255, b * f | 0));
        return 'rgb(' + r + ',' + g + ',' + b + ')';
    }
    function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }

    // ---------- the map, painted once ----------
    R.buildMap = () => {
        const { W, H } = M.size();
        const T = M.T;
        mapCv = document.createElement('canvas');
        mapCv.width = W * TS; mapCv.height = H * TS;
        const c = mapCv.getContext('2d');
        c.fillStyle = '#0d0e11'; c.fillRect(0, 0, mapCv.width, mapCv.height);
        const t = (x, y) => M.tile(x, y);
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
            const k = t(x, y), px = x * TS, py = y * TS, h = hash(x, y);
            if (k === T.ROCK) {
                c.fillStyle = h < 0.5 ? '#141519' : '#16171c'; c.fillRect(px, py, TS, TS);
                // wall face where the floor is just below (gives the walls some height)
                if (!M.solidT(t(x, y + 1))) {
                    c.fillStyle = '#2a2622'; c.fillRect(px, py + TS * 0.45, TS, TS * 0.55);
                    c.fillStyle = '#332e29';
                    for (let r = 0; r < 3; r++) {
                        const off = (r % 2) * 8;
                        for (let bx = -8 + off; bx < TS; bx += 16) c.fillRect(px + bx + 1, py + TS * 0.45 + r * 6 + 1, 14, 4);
                    }
                    c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(px, py + TS - 3, TS, 3);
                }
                continue;
            }
            if (k === T.PILLAR) {
                c.fillStyle = '#6d6b66'; c.fillRect(px, py, TS, TS);
                c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(px + 6, py + 8, TS - 4, TS - 4);
                c.fillStyle = '#9b978d'; c.fillRect(px + 3, py + 3, TS - 8, TS - 8);
                c.fillStyle = '#b4b0a5'; c.fillRect(px + 3, py + 3, TS - 8, 4);
                continue;
            }
            if (k === T.TRACK) {
                c.fillStyle = h < 0.5 ? '#2a2724' : '#2d2a26'; c.fillRect(px, py, TS, TS);
                for (let i = 0; i < 14; i++) { c.fillStyle = hash(x, y, i) < 0.5 ? '#38342f' : '#221f1c'; c.fillRect(px + hash(x, y, i + 20) * TS, py + hash(x, y, i + 40) * TS, 2, 2); }
            } else if (k === T.PLAT) {
                c.fillStyle = '#67655f'; c.fillRect(px, py, TS, TS);
                c.fillStyle = 'rgba(255,255,255,0.05)'; c.fillRect(px, py, TS / 2 - 1, TS / 2 - 1); c.fillRect(px + TS / 2, py + TS / 2, TS / 2 - 1, TS / 2 - 1);
                c.fillStyle = 'rgba(0,0,0,0.12)'; c.fillRect(px, py + TS - 1, TS, 1); c.fillRect(px + TS - 1, py, 1, TS);
                // yellow safety edge by the tracks
                if (t(x, y + 1) === T.TRACK || t(x, y - 1) === T.TRACK) {
                    const ey = t(x, y + 1) === T.TRACK ? py + TS - 7 : py + 1;
                    c.fillStyle = '#d9b43c'; c.fillRect(px, ey, TS, 6);
                    c.fillStyle = '#b8952a'; for (let d = 2; d < TS; d += 5) c.fillRect(px + d, ey + 2, 2, 2);
                }
            } else if (k === T.CAMP) {
                c.fillStyle = '#4c3a2a'; c.fillRect(px, py, TS, TS);
                c.fillStyle = '#5a4532'; for (let pl = 0; pl < 4; pl++) c.fillRect(px, py + pl * 8 + 1, TS, 6);
                c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(px + ((y * 13) % 4) * 8, py, 1, TS);
            } else {
                c.fillStyle = h < 0.33 ? '#393b3f' : h < 0.66 ? '#3c3e42' : '#37393d'; c.fillRect(px, py, TS, TS);
                c.fillStyle = 'rgba(0,0,0,0.16)'; c.fillRect(px, py + TS - 1, TS, 1); c.fillRect(px + TS - 1, py, 1, TS);
                for (let i = 0; i < 6; i++) { c.fillStyle = 'rgba(255,255,255,0.04)'; c.fillRect(px + hash(x, y, i + 3) * TS, py + hash(x, y, i + 9) * TS, 2, 2); }
                if (k === T.ALCOVE) {
                    c.fillStyle = '#3a2a22'; c.fillRect(px, py, TS, TS);
                    c.strokeStyle = '#c9a227'; c.lineWidth = 2; c.strokeRect(px + 2, py + 2, TS - 4, TS - 4);
                }
            }
            if (M.zoneAt(x, y)) { c.fillStyle = 'rgba(40,80,90,0.18)'; c.fillRect(px, py, TS, TS); if (h < 0.06) { c.fillStyle = '#222'; c.fillRect(px + 8, py + 8, 16, 16); c.fillStyle = '#444'; for (let g = 0; g < 4; g++) c.fillRect(px + 9, py + 10 + g * 4, 14, 1); } }
            // soft shadow along walls
            const sh = (dx, dy) => M.solidT(t(x + dx, y + dy));
            c.fillStyle = 'rgba(0,0,0,0.28)';
            if (sh(0, -1)) c.fillRect(px, py, TS, 7);
            if (sh(-1, 0)) c.fillRect(px, py, 5, TS);
            if (sh(1, 0)) c.fillRect(px + TS - 5, py, 5, TS);
        }
        // rails: sleepers, then two steel lines, joined to rail neighbours
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
            if (!M.isRail(x, y)) continue;
            const px = x * TS, py = y * TS, cx = px + TS / 2, cy = py + TS / 2;
            const L = M.isRail(x - 1, y), Rr = M.isRail(x + 1, y), U = M.isRail(x, y - 1), Dn = M.isRail(x, y + 1);
            const horiz = L || Rr, vert = U || Dn;
            c.fillStyle = '#4a3626';
            if (horiz) for (let s = 2; s < TS; s += 10) c.fillRect(px + s, cy - 12, 5, 24);
            if (vert) for (let s = 2; s < TS; s += 10) c.fillRect(cx - 12, py + s, 24, 5);
            c.fillStyle = '#8d939a';
            if (horiz) { const x0 = L ? px : cx - 8, x1 = Rr ? px + TS : cx + 8; c.fillRect(x0, cy - 8, x1 - x0, 3); c.fillRect(x0, cy + 6, x1 - x0, 3); }
            if (vert) { const y0 = U ? py : cy - 8, y1 = Dn ? py + TS : cy + 8; c.fillRect(cx - 8, y0, 3, y1 - y0); c.fillRect(cx + 6, y0, 3, y1 - y0); }
            c.fillStyle = 'rgba(255,255,255,0.12)';
            if (horiz) { c.fillRect(px, cy - 8, TS, 1); c.fillRect(px, cy + 6, TS, 1); }
        }
        // decoration
        M.decor.forEach(d => {
            const px = d.x * TS, py = d.y * TS;
            c.save(); c.translate(px, py);
            if (d.k === 'trash') { c.rotate(d.a); c.fillStyle = ['#5b4a3a', '#3f4a3a', '#6a6a6a', '#7a3d2a'][Math.floor(d.s * 4) % 4]; c.fillRect(-4 * d.s, -3 * d.s, 8 * d.s, 6 * d.s); }
            else if (d.k === 'puddle') { c.fillStyle = 'rgba(70,90,110,0.35)'; c.beginPath(); c.ellipse(0, 0, 12 * d.s, 7 * d.s, d.a, 0, 7); c.fill(); c.fillStyle = 'rgba(200,220,255,0.08)'; c.beginPath(); c.ellipse(-3, -2, 5 * d.s, 2 * d.s, d.a, 0, 7); c.fill(); }
            else if (d.k === 'paper') { c.rotate(d.a); c.fillStyle = 'rgba(220,215,200,0.55)'; c.fillRect(-5, -4, 10, 8); c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(-3, -2, 6, 1); c.fillRect(-3, 1, 5, 1); }
            else if (d.k === 'crack') { c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 1; c.beginPath(); c.moveTo(-8 * d.s, 0); c.lineTo(-2, 3); c.lineTo(3, -2); c.lineTo(9 * d.s, 2); c.stroke(); }
            else if (d.k === 'graffiti') {
                const cols = ['#e04f8a', '#4fd1e0', '#e0c84f', '#8ae04f', '#b07aff'];
                c.strokeStyle = cols[Math.floor(d.c * cols.length)]; c.lineWidth = 3; c.globalAlpha = 0.55; c.lineCap = 'round';
                c.beginPath(); for (let i = 0; i < 6; i++) { const gx = -14 + i * 5.5, gy = -12 + Math.sin(i * 2 + d.c * 9) * 4; if (i) c.lineTo(gx, gy); else c.moveTo(gx, gy); } c.stroke();
                c.globalAlpha = 1;
            }
            else if (d.k === 'bench') { c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(-24, -4, 50, 12); c.fillStyle = '#5a4630'; c.fillRect(-26, -7, 52, 10); c.fillStyle = '#6e573d'; c.fillRect(-26, -7, 52, 3); c.fillStyle = '#2e2e30'; c.fillRect(-22, 3, 4, 4); c.fillRect(18, 3, 4, 4); }
            c.restore();
        });
        // station name plates on the walls
        M.signs.forEach(s => {
            c.save(); c.translate(s.x * TS, s.y * TS);
            c.font = 'bold 13px system-ui, sans-serif';
            const w = c.measureText(s.name.toUpperCase()).width + 20;
            c.fillStyle = 'rgba(0,0,0,0.4)'; c.fillRect(-w / 2 + 2, -9, w, 20);
            c.fillStyle = '#1d4f91'; c.fillRect(-w / 2, -11, w, 20);
            c.fillStyle = '#fff'; c.fillRect(-w / 2, -11, w, 2);
            c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(s.name.toUpperCase(), 0, -1);
            c.restore();
        });
        // rat holes
        M.nests.forEach(n => {
            c.save(); c.translate(n.x * TS + n.dx * 6, n.y * TS + n.dy * 6);
            c.rotate(Math.atan2(n.dy, n.dx));
            c.fillStyle = '#060606'; c.beginPath(); c.ellipse(0, 0, 6, 9, 0, 0, 7); c.fill();
            c.fillStyle = 'rgba(60,45,30,0.6)'; c.beginPath(); c.ellipse(-4, 0, 3, 10, 0, 0, 7); c.fill();
            c.restore();
        });
        drawCamp(c);
        // the depot marker on the Service Line
        c.fillStyle = 'rgba(230,190,60,0.35)';
        c.fillRect(M.depot.tx * TS - 2, (M.depot.ty - 5) * TS, TS + 4, 8 * TS);
        c.font = 'bold 10px system-ui'; c.fillStyle = '#e6be3c'; c.textAlign = 'center';
        c.fillText('DEPOT', (M.depot.tx + 0.5) * TS, (M.depot.ty - 5.3) * TS);
        buildMini();
    };

    function drawCamp(c) {
        const s = TS;
        // storage cages along the west wall
        for (let i = 0; i < 4; i++) {
            const x = M.storage.x0 * s + 2, y = (35.2 + i * 2.2) * s;
            c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(x + 3, y + 3, s * 1.9, s * 1.8);
            c.fillStyle = '#3a3f44'; c.fillRect(x, y, s * 1.9, s * 1.8);
            c.strokeStyle = '#8b9299'; c.lineWidth = 2; c.strokeRect(x + 1, y + 1, s * 1.9 - 2, s * 1.8 - 2);
            c.lineWidth = 1; for (let b = 6; b < s * 1.9; b += 6) { c.beginPath(); c.moveTo(x + b, y); c.lineTo(x + b, y + s * 1.8); c.stroke(); }
        }
        c.font = 'bold 10px system-ui'; c.fillStyle = '#c8cdd2'; c.textAlign = 'center';
        c.fillText('STORAGE', (M.storage.x0 + 1) * s, 35 * s - 4);
        // Mags' corner: mattress, crates, books, the old signal panel on the wall
        c.fillStyle = '#6b5a8a'; c.fillRect(62.6 * s, 35.2 * s, s * 2.2, s * 1.2); c.fillStyle = '#857aa8'; c.fillRect(62.6 * s, 35.2 * s, s * 0.6, s * 1.2);
        c.fillStyle = '#7a5a36'; c.fillRect(59 * s, 35 * s, s * 1, s * 0.9); c.fillStyle = '#93704a'; c.fillRect(59 * s, 35 * s, s, 4);
        c.fillStyle = '#7a5a36'; c.fillRect(60.1 * s, 35.1 * s, s * 0.7, s * 0.7);
        ['#a33', '#36a', '#3a6', '#aa3'].forEach((col, i) => { c.fillStyle = col; c.fillRect(59.1 * s + i * 7, 34.75 * s, 6, 9); });
        c.fillStyle = '#222'; c.fillRect(58.5 * s, 34.05 * s, s * 4.5, s * 0.38);
        for (let i = 0; i < 12; i++) { c.fillStyle = ['#c33', '#3c3', '#cc3'][i % 3]; c.beginPath(); c.arc(58.8 * s + i * 11.5, 34.25 * s, 2.5, 0, 7); c.fill(); }
        // rug
        c.fillStyle = 'rgba(150,50,40,0.5)'; c.fillRect(59.5 * s, 38.3 * s, s * 3.5, s * 2.2);
        c.strokeStyle = 'rgba(230,190,120,0.5)'; c.lineWidth = 2; c.strokeRect(59.7 * s, 38.5 * s, s * 3.1, s * 1.8);
        // shopping trolley full of stuff
        c.fillStyle = '#777'; c.fillRect(63.3 * s, 38 * s, s * 1.3, s * 0.9); c.fillStyle = '#555'; for (let i = 0; i < 5; i++) c.fillRect(63.3 * s + i * 8, 38 * s, 1, s * 0.9);
        c.fillStyle = '#4a6a8a'; c.fillRect(63.5 * s, 38.1 * s, 14, 10); c.fillStyle = '#8a4a4a'; c.fillRect(64 * s, 38.3 * s, 12, 12);
    }

    // ---------- minimap ----------
    function buildMini() {
        const { W, H } = M.size();
        miniCv = document.createElement('canvas'); miniCv.width = W; miniCv.height = H;
        const c = miniCv.getContext('2d'), img = c.createImageData(W, H), T = M.T;
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
            const k = M.tile(x, y), i = (y * W + x) * 4;
            let col = [12, 13, 16];
            if (k === T.TRACK) col = M.isRail(x, y) ? [120, 110, 95] : [70, 64, 58];
            else if (k === T.PLAT) col = [150, 146, 136];
            else if (k === T.CAMP) col = [200, 140, 70];
            else if (k === T.FLOOR || k === T.ALCOVE) col = [86, 90, 98];
            else if (k === T.PILLAR) col = [40, 40, 40];
            if (M.zoneAt(x, y) && !M.solidT(k)) col = [col[0] * 0.6, col[1] * 0.8, col[2] * 1.2 + 30];
            img.data[i] = col[0]; img.data[i + 1] = col[1]; img.data[i + 2] = col[2]; img.data[i + 3] = 255;
        }
        c.putImageData(img, 0, 0);
    }
    // draws the map into any canvas (small corner map or the big M map)
    R.drawMinimap = (c, w, h, big) => {
        if (!miniCv) return;
        const G = RS.G, Wd = G.W, { W, H } = M.size();
        const s = Math.min(w / W, h / H), ox = (w - W * s) / 2, oy = (h - H * s) / 2;
        c.clearRect(0, 0, w, h);
        c.imageSmoothingEnabled = false;
        c.drawImage(miniCv, ox, oy, W * s, H * s);
        const X = x => ox + x * s, Y = y => oy + y * s;
        if (!Wd) return;
        // water
        Wd.floods.forEach(f => { if (f.lv > 0.05) { const z = M.zones.find(o => o.id === f.id); c.fillStyle = 'rgba(60,140,255,' + (0.5 * f.lv) + ')'; c.beginPath(); c.arc(X(z.x), Y(z.y), 9 * s, 0, 7); c.fill(); } });
        // trains
        Wd.trains.forEach(tr => {
            const L = M.lines[tr.i];
            if (tr.ph === 1 && (Date.now() / 250 | 0) % 2) { c.fillStyle = 'rgba(255,60,60,0.6)'; c.fillRect(X(L.x0), Y(L.y0), (L.x1 - L.x0) * s, 3 * s); }
            if (tr.ph === 2) { const lo = tr.dir > 0 ? tr.x - 12 : tr.x; c.fillStyle = '#ff4040'; c.fillRect(X(lo), Y(L.y0), 12 * s, 3 * s); }
        });
        Wd.traps.forEach(t => { c.fillStyle = t.rat ? '#7dff7d' : '#c8c8c8'; c.fillRect(X(t.x) - 1.5, Y(t.y) - 1.5, 3, 3); });
        Wd.vehicles.forEach(v => { if (!v.gone) { c.fillStyle = '#ffd34a'; c.fillRect(X(v.x) - 2.5, Y(v.y) - 2.5, 5, 5); } });
        // Mags
        c.fillStyle = '#ff9f43'; c.beginPath(); c.arc(X(M.mags.x), Y(M.mags.y), big ? 5 : 3.5, 0, 7); c.fill();
        if (big) {
            c.font = 'bold 12px system-ui'; c.textAlign = 'center'; c.fillStyle = 'rgba(255,255,255,0.75)';
            M.labels.forEach(l => { if (!l.line) c.fillText(l.name, X(l.x), Y(l.y) - 4); });
            c.fillStyle = 'rgba(255,200,120,0.6)'; c.font = '11px system-ui';
            M.labels.forEach(l => { if (l.line) c.fillText(l.name, X(l.x), Y(l.y) - 6); });
        }
        Object.values(Wd.players).forEach(p => {
            const me = p.pid === G.me, pos = me ? RS.Player : p;
            c.fillStyle = p.col || '#fff'; c.strokeStyle = '#000'; c.lineWidth = 1;
            c.beginPath(); c.arc(X(pos.x), Y(pos.y), me ? (big ? 6 : 4) : (big ? 5 : 3), 0, 7); c.fill(); c.stroke();
            if (big) { c.fillStyle = '#fff'; c.font = '11px system-ui'; c.fillText(p.name, X(pos.x), Y(pos.y) - 9); }
        });
    };

    // ---------- rats (also used for the bestiary pictures) ----------
    // x, y in pixels, s = pixels per tile
    R.drawRat = (c, x, y, ang, it, o) => {
        o = o || {};
        const t = o.t || 0, sz = D.SIZES[it.sz] || D.SIZES.normal, fur = D.FURS[it.fu] || D.FURS.brown, mat = D.MATS[it.ma] || D.MATS.none;
        const s = (o.s || TS) * sz.scale;
        let alpha = o.alpha == null ? 1 : o.alpha;
        if (it.ex === 'ghost' && !o.portrait) alpha *= o.moving ? 0.42 : 0.16;
        else if (it.ex === 'ghost') alpha *= 0.55;
        c.save();
        c.globalAlpha = alpha;
        c.translate(x, y);
        c.rotate(ang);
        let body = fur.col, dark = fur.dark;
        if (it.ma !== 'none') {
            if (it.ma === 'rainbow') { const hue = (t * 120 + x * 0.3) % 360; body = 'hsl(' + hue + ',85%,62%)'; dark = 'hsl(' + ((hue + 60) % 360) + ',75%,45%)'; }
            else { body = mat.col; dark = shade(mat.col, 0.7); }
        }
        // shadow
        c.fillStyle = 'rgba(0,0,0,0.3)'; c.beginPath(); c.ellipse(0.02 * s, 0.05 * s, 0.22 * s, 0.12 * s, 0, 0, 7); c.fill();
        if (o.sleep) {
            // curled up in a ball, tail around
            c.strokeStyle = '#d99a9a'; c.lineWidth = Math.max(1, 0.035 * s); c.beginPath(); c.arc(0, 0, 0.17 * s, 0.3, 4.2); c.stroke();
            c.fillStyle = body; c.beginPath(); c.arc(0, 0, 0.15 * s, 0, 7); c.fill();
            c.fillStyle = dark; c.beginPath(); c.arc(0.08 * s, -0.02 * s, 0.07 * s, 0, 7); c.fill();
            c.fillStyle = '#e8a0a8'; c.beginPath(); c.arc(0.1 * s, -0.08 * s, 0.03 * s, 0, 7); c.fill();
        } else {
            const wig = Math.sin(t * (o.moving ? 18 : 4)) * (o.moving ? 0.08 : 0.03);
            // tail
            c.strokeStyle = '#d99a9a'; c.lineWidth = Math.max(1, 0.035 * s); c.lineCap = 'round';
            c.beginPath(); c.moveTo(-0.16 * s, 0); c.quadraticCurveTo(-0.32 * s, (wig * 3 + 0.08) * s, -0.46 * s, (wig * 5 - 0.02) * s); c.stroke();
            // feet
            if (o.moving) {
                c.fillStyle = '#e0a0a0';
                const f = Math.sin(t * 22) * 0.04 * s;
                c.beginPath(); c.arc(0.08 * s + f, 0.09 * s, 0.025 * s, 0, 7); c.arc(0.08 * s - f, -0.09 * s, 0.025 * s, 0, 7); c.fill();
                c.beginPath(); c.arc(-0.08 * s - f, 0.09 * s, 0.025 * s, 0, 7); c.arc(-0.08 * s + f, -0.09 * s, 0.025 * s, 0, 7); c.fill();
            }
            // body
            c.fillStyle = body; c.beginPath(); c.ellipse(0, 0, 0.19 * s, 0.11 * s, 0, 0, 7); c.fill();
            c.fillStyle = dark; c.beginPath(); c.ellipse(-0.04 * s, 0, 0.11 * s, 0.07 * s, 0, 0, 7); c.fill();
            // head
            c.fillStyle = body; c.beginPath(); c.moveTo(0.12 * s, -0.08 * s); c.quadraticCurveTo(0.34 * s, 0, 0.12 * s, 0.08 * s); c.closePath(); c.fill();
            c.fillStyle = '#e8a0a8'; c.beginPath(); c.arc(0.31 * s, 0, 0.022 * s, 0, 7); c.fill();
            // ears
            c.fillStyle = dark; c.beginPath(); c.arc(0.12 * s, -0.085 * s, 0.045 * s, 0, 7); c.arc(0.12 * s, 0.085 * s, 0.045 * s, 0, 7); c.fill();
            c.fillStyle = '#e8a0a8'; c.beginPath(); c.arc(0.125 * s, -0.085 * s, 0.025 * s, 0, 7); c.arc(0.125 * s, 0.085 * s, 0.025 * s, 0, 7); c.fill();
            // eyes
            c.fillStyle = it.ex === 'glowing' ? '#b6ff9a' : '#111'; c.beginPath(); c.arc(0.21 * s, -0.04 * s, 0.017 * s, 0, 7); c.arc(0.21 * s, 0.04 * s, 0.017 * s, 0, 7); c.fill();
        }
        // metal shine and sparkles
        if (it.ma !== 'none' && it.ma !== 'rusty') {
            c.globalCompositeOperation = 'lighter';
            c.fillStyle = 'rgba(255,255,255,' + (0.18 + 0.12 * Math.sin(t * 3 + x)) + ')';
            c.beginPath(); c.ellipse(0.02 * s, -0.04 * s, 0.1 * s, 0.03 * s, 0, 0, 7); c.fill();
            if (it.ma === 'gold' || it.ma === 'diamond' || it.ma === 'rainbow') {
                for (let i = 0; i < 3; i++) {
                    const ph = (t * 1.7 + i * 0.37 + x * 0.01) % 1;
                    if (ph > 0.5) continue;
                    const sx = (hash(i, it.ma.length, Math.floor(t * 1.7 + i * 0.37)) - 0.5) * 0.36 * s, sy = (hash(i + 5, 3, Math.floor(t * 1.7 + i * 0.37)) - 0.5) * 0.2 * s, k = Math.sin(ph * Math.PI * 2) * 0.05 * s;
                    c.fillStyle = '#fff'; c.fillRect(sx - k, sy - 0.6, k * 2, 1.2); c.fillRect(sx - 0.6, sy - k, 1.2, k * 2);
                }
            }
            c.globalCompositeOperation = 'source-over';
        }
        if (it.ma === 'rusty') { c.fillStyle = 'rgba(70,30,10,0.35)'; for (let i = 0; i < 4; i++) { c.beginPath(); c.arc((hash(i, 1) - 0.5) * 0.25 * s, (hash(i, 2) - 0.5) * 0.14 * s, 0.025 * s, 0, 7); c.fill(); } }
        if (it.ex === 'glowing') { c.strokeStyle = 'rgba(150,255,120,' + (0.5 + 0.3 * Math.sin(t * 4)) + ')'; c.lineWidth = Math.max(1, 0.02 * s); c.beginPath(); c.ellipse(0, 0, 0.23 * s, 0.14 * s, 0, 0, 7); c.stroke(); }
        c.restore();
    };

    function drawPlayer(c, p, pos, t, isMe) {
        const z = cam.z, x = wx(pos.x), y = wy(pos.y);
        const ang = pos.ang;
        c.save(); c.translate(x, y);
        // name tag (drawn later above the dark too, here only the body)
        c.rotate(ang);
        c.fillStyle = 'rgba(0,0,0,0.3)'; c.beginPath(); c.ellipse(0.04 * z, 0.05 * z, 0.32 * z, 0.26 * z, 0, 0, 7); c.fill();
        const walking = pos.mv && pos.mv !== 0 && !p.seat;
        if (walking) {
            const k = Math.sin(t * (pos.mv === 2 ? 16 : 10)) * 0.12 * z;
            c.fillStyle = '#2a2a33';
            c.beginPath(); c.ellipse(k, -0.12 * z, 0.1 * z, 0.06 * z, 0, 0, 7); c.ellipse(-k, 0.12 * z, 0.1 * z, 0.06 * z, 0, 0, 7); c.fill();
        }
        // body
        c.fillStyle = p.col || '#ccc'; c.beginPath(); c.ellipse(0, 0, 0.17 * z, 0.3 * z, 0, 0, 7); c.fill();
        c.fillStyle = shade(p.col || '#cccccc', 0.75); c.beginPath(); c.ellipse(-0.06 * z, 0, 0.09 * z, 0.26 * z, 0, 0, 7); c.fill();
        // backpack (cage)
        c.fillStyle = '#5a5f66'; c.fillRect(-0.24 * z, -0.13 * z, 0.12 * z, 0.26 * z);
        // net pole + hoop (swinging = sweep across)
        const sw = p.swing > 0 ? (1 - p.swing / 0.3) : -1;
        const netA = sw >= 0 ? -1.1 + sw * 2.2 : 0.55;
        if (!p.seat || p.seat.s > 0) {
            if (!p.push) {
                c.save(); c.rotate(netA);
                c.strokeStyle = '#a07a4a'; c.lineWidth = Math.max(1.5, 0.05 * z); c.beginPath(); c.moveTo(0.1 * z, 0.18 * z); c.lineTo(0.85 * z, 0.18 * z); c.stroke();
                const net = D.NETS[p.net | 0] || D.NETS[0];
                c.strokeStyle = (p.net | 0) === 3 ? '#f0c040' : (p.net | 0) === 2 ? '#c0c8d0' : '#888';
                c.lineWidth = Math.max(1.5, 0.04 * z);
                c.beginPath(); c.ellipse(1.05 * z, 0.18 * z, 0.22 * z, 0.16 * z, 0, 0, 7); c.stroke();
                c.fillStyle = 'rgba(220,220,220,0.18)'; c.fill();
                c.restore();
                if (net && sw >= 0) {
                    c.strokeStyle = 'rgba(255,255,255,' + (0.35 * (1 - sw)) + ')'; c.lineWidth = 0.06 * z;
                    c.beginPath(); c.arc(0, 0, (net.reach + 0.1) * z, -1.0, -1.0 + sw * 2.0); c.stroke();
                }
            }
        }
        // hands
        c.fillStyle = '#e0b48a';
        c.beginPath(); c.arc(0.16 * z, 0.18 * z, 0.06 * z, 0, 7); c.arc(0.16 * z, -0.16 * z, 0.06 * z, 0, 7); c.fill();
        // head + cap
        c.fillStyle = '#e0b48a'; c.beginPath(); c.arc(0.02 * z, 0, 0.14 * z, 0, 7); c.fill();
        c.fillStyle = shade(p.col || '#cccccc', 0.55); c.beginPath(); c.arc(-0.01 * z, 0, 0.14 * z, Math.PI * 0.5, Math.PI * 1.5); c.fill();
        c.fillRect(0.02 * z, -0.1 * z, 0.14 * z, 0.2 * z);
        // head lamp
        c.fillStyle = '#ffe9a0'; c.beginPath(); c.arc(0.14 * z, 0, 0.03 * z, 0, 7); c.fill();
        c.restore();
        if ((p.stun > 0 || p.stunned) && !isMe) drawStars(c, x, y - 0.4 * z, t);
        if (isMe && RS.Player.stunned()) drawStars(c, x, y - 0.4 * z, t);
    }
    function drawStars(c, x, y, t) {
        c.fillStyle = '#ffe14a';
        for (let i = 0; i < 3; i++) { const a = t * 5 + i * 2.1; c.beginPath(); c.arc(x + Math.cos(a) * 0.25 * cam.z, y + Math.sin(a) * 0.08 * cam.z, 0.05 * cam.z, 0, 7); c.fill(); }
    }

    function drawTrap(c, tp, t) {
        const z = cam.z, x = wx(tp.x), y = wy(tp.y), s = 0.27 * z;
        c.save(); c.translate(x, y);
        if (tp.rat) c.translate(Math.sin(t * 30) * 0.02 * z, 0);
        c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(-s + 2, -s + 3, s * 2, s * 2);
        c.fillStyle = tp.tier === 3 ? '#2b2f33' : 'rgba(60,64,70,0.75)'; c.fillRect(-s, -s, s * 2, s * 2);
        if (tp.bait) { c.fillStyle = '#f2c94c'; c.beginPath(); c.moveTo(-s * 0.4, s * 0.3); c.lineTo(s * 0.4, s * 0.3); c.lineTo(s * 0.3, -s * 0.2); c.closePath(); c.fill(); c.fillStyle = '#d4a530'; c.beginPath(); c.arc(0, s * 0.1, s * 0.08, 0, 7); c.fill(); }
        if (tp.rat) R.drawRat(c, 0, 0, -0.6, tp.rat, { t, s: z * 0.7 / Math.max(0.8, D.SIZES[tp.rat.sz].scale), portrait: true });
        c.strokeStyle = tp.tier === 3 ? '#9aa3ad' : tp.tier === 2 ? '#c8d2dc' : '#b4b4b4'; c.lineWidth = tp.tier === 3 ? 2.5 : 1.2;
        c.strokeRect(-s, -s, s * 2, s * 2);
        const step = tp.tier === 2 ? s / 4 : s / 2;
        c.lineWidth = tp.tier === 3 ? 2 : 1;
        for (let b = -s + step; b < s; b += step) { c.beginPath(); c.moveTo(b, -s); c.lineTo(b, s); c.stroke(); if (tp.tier === 2) { c.beginPath(); c.moveTo(-s, b); c.lineTo(s, b); c.stroke(); } }
        c.restore();
    }

    function drawVehicle(c, v, t) {
        const z = cam.z, x = wx(v.x), y = wy(v.y);
        const def = D.VEHICLES[v.kind];
        c.save(); c.translate(x, y); c.rotate(v.ang || 0);
        c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(-0.85 * z + 3, -0.5 * z + 4, 1.7 * z, 1 * z);
        if (v.kind === 'cart') {
            c.fillStyle = '#222'; [[-0.3, -0.32], [0.3, -0.32], [-0.3, 0.32], [0.3, 0.32]].forEach(([a, b]) => { c.beginPath(); c.arc(a * z, b * z, 0.07 * z, 0, 7); c.fill(); });
            c.fillStyle = '#6c7378'; c.fillRect(-0.42 * z, -0.3 * z, 0.84 * z, 0.6 * z);
            c.strokeStyle = '#9aa1a6'; c.lineWidth = 1; for (let i = -0.42; i < 0.42; i += 0.12) { c.beginPath(); c.moveTo(i * z, -0.3 * z); c.lineTo(i * z, 0.3 * z); c.stroke(); }
            c.strokeStyle = '#444'; c.lineWidth = 3; c.beginPath(); c.moveTo(-0.42 * z, -0.25 * z); c.lineTo(-0.6 * z, -0.25 * z); c.lineTo(-0.6 * z, 0.25 * z); c.lineTo(-0.42 * z, 0.25 * z); c.stroke();
        } else if (v.kind === 'handcar') {
            c.fillStyle = '#3a2c20'; c.fillRect(-0.62 * z, -0.42 * z, 1.24 * z, 0.84 * z);
            c.fillStyle = '#6b4e33'; for (let i = 0; i < 6; i++) c.fillRect((-0.6 + i * 0.2) * z, -0.4 * z, 0.17 * z, 0.8 * z);
            c.fillStyle = '#222'; [[-0.42, -0.45], [0.42, -0.45], [-0.42, 0.45], [0.42, 0.45]].forEach(([a, b]) => c.fillRect(a * z - 4, b * z - 2, 8, 4));
            const pump = Math.sin(t * (2 + (v.spd || 0) * 2)) * 0.3;
            c.fillStyle = '#555'; c.fillRect(-0.05 * z, -0.1 * z, 0.1 * z, 0.2 * z);
            c.strokeStyle = '#999'; c.lineWidth = 4; c.beginPath(); c.moveTo(-0.35 * z * Math.cos(pump), 0); c.lineTo(0.35 * z * Math.cos(pump), 0); c.stroke();
        } else {
            c.fillStyle = '#1a1a1a'; [[-0.6, -0.5], [0.6, -0.5], [-0.6, 0.5], [0.6, 0.5]].forEach(([a, b]) => c.fillRect(a * z - 5, b * z - 2, 10, 4));
            rr(c, -0.9 * z, -0.48 * z, 1.8 * z, 0.96 * z, 0.12 * z); c.fillStyle = '#e0b520'; c.fill();
            c.fillStyle = '#2a2a2a'; c.fillRect(-0.9 * z, -0.06 * z, 1.8 * z, 0.12 * z);
            c.fillStyle = '#9fd3ef'; c.fillRect(0.45 * z, -0.38 * z, 0.3 * z, 0.76 * z);
            c.fillStyle = '#c99a10'; c.fillRect(-0.7 * z, -0.4 * z, 1.0 * z, 0.8 * z);
            c.fillStyle = '#fff6c0'; c.beginPath(); c.arc(0.88 * z, -0.28 * z, 0.06 * z, 0, 7); c.arc(0.88 * z, 0.28 * z, 0.06 * z, 0, 7); c.fill();
        }
        // cargo: little rat heads
        const n = (v.cargo || []).length;
        if (n) {
            for (let i = 0; i < Math.min(n, 8); i++) { const it = v.cargo[i]; c.fillStyle = D.MATS[it.ma].col || D.FURS[it.fu].col; c.beginPath(); c.arc((-0.3 + (i % 4) * 0.18) * z, (-0.1 + (i >> 2) * 0.2) * z, 0.06 * z, 0, 7); c.fill(); }
        }
        c.restore();
        if (n) { c.font = 'bold ' + Math.round(0.28 * z) + 'px system-ui'; c.textAlign = 'center'; c.fillStyle = '#fff'; c.fillText(n + '/' + def.cargo, x, y - 0.7 * z); }
    }

    function drawTrain(c, tr, t) {
        if (tr.ph !== 2) return;
        const L = M.lines[tr.i], z = cam.z;
        const lo = tr.dir > 0 ? tr.x - tr.len : tr.x;
        const x0 = wx(lo), y0 = wy(L.y0 + 0.15), w = tr.len * z, h = 2.7 * z;
        c.fillStyle = 'rgba(0,0,0,0.4)'; c.fillRect(x0 + 6, y0 + 8, w, h);
        const cars = 3, cw = w / cars;
        for (let k = 0; k < cars; k++) {
            const cx = x0 + k * cw;
            rr(c, cx + 2, y0, cw - 4, h, 0.25 * z); c.fillStyle = '#b8bec6'; c.fill();
            c.fillStyle = '#2f5fa8'; c.fillRect(cx + 2, y0 + h * 0.62, cw - 4, h * 0.12);
            c.fillStyle = '#d7dce2'; c.fillRect(cx + 2, y0 + 2, cw - 4, h * 0.12);
            for (let wnd = 0.1; wnd < 0.95; wnd += 0.16) { c.fillStyle = 'rgba(255,236,170,0.85)'; c.fillRect(cx + cw * wnd, y0 + h * 0.22, cw * 0.1, h * 0.3); }
        }
        const fx = tr.dir > 0 ? x0 + w : x0;
        c.fillStyle = '#ff3b30'; c.fillRect(tr.dir > 0 ? x0 : x0 + w - 6, y0 + h * 0.2, 6, h * 0.6);
        c.fillStyle = '#fff'; c.beginPath(); c.arc(fx, y0 + h * 0.25, 0.12 * z, 0, 7); c.arc(fx, y0 + h * 0.75, 0.12 * z, 0, 7); c.fill();
        // speed streaks
        c.strokeStyle = 'rgba(255,255,255,0.15)'; c.lineWidth = 2;
        for (let i = 0; i < 6; i++) { const sy = y0 + h * (0.1 + i * 0.16), sx = tr.dir > 0 ? x0 : x0 + w; c.beginPath(); c.moveTo(sx, sy); c.lineTo(sx - tr.dir * (1.5 + hash(i, 3, Math.floor(t * 20)) * 2) * z, sy); c.stroke(); }
    }

    // ---------- every frame ----------
    const smooth = (o, dt, k) => {
        if (!isFinite(o.x)) return false;
        if (o.rx === undefined || !isFinite(o.rx) || Math.hypot(o.x - o.rx, o.y - o.ry) > 4) { o.rx = o.x; o.ry = o.y; o.ra = o.ang || 0; }
        const f = 1 - Math.exp(-dt * k);
        const mx = o.x - o.rx, my = o.y - o.ry;
        o.moving = Math.hypot(mx, my) > 0.01 || o.st === 2;
        o.rx += mx * f; o.ry += my * f;
        let da = (o.ang || 0) - (o.ra || 0); while (da > Math.PI) da -= Math.PI * 2; while (da < -Math.PI) da += Math.PI * 2;
        o.ra = (o.ra || 0) + da * f;
        return true;
    };

    R.frame = (dt, t) => {
        const G = RS.G, Wd = G.W;
        if (!Wd || !mapCv) return;
        const host = RS.Sync.mode !== 'client';
        const me = RS.Player;
        // camera
        cam.z = Math.max(cv.width / 28, cv.height / 16) * cam.zoom;
        const tx = me.x, ty = me.y;
        cam.x += (tx - cam.x) * Math.min(1, dt * 8); cam.y += (ty - cam.y) * Math.min(1, dt * 8);
        if (Math.hypot(tx - cam.x, ty - cam.y) > 15) { cam.x = tx; cam.y = ty; }
        const z = cam.z;
        const vx0 = cam.x - cv.width / 2 / z - 1, vy0 = cam.y - cv.height / 2 / z - 1, vx1 = cam.x + cv.width / 2 / z + 1, vy1 = cam.y + cv.height / 2 / z + 1;
        const vis = (x, y, m) => x > vx0 - m && x < vx1 + m && y > vy0 - m && y < vy1 + m;

        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = '#08090b'; ctx.fillRect(0, 0, cv.width, cv.height);
        ctx.imageSmoothingEnabled = z < TS;
        // the map
        const sx = (cam.x - cv.width / 2 / z) * TS, sy = (cam.y - cv.height / 2 / z) * TS, sw = cv.width / z * TS, sh = cv.height / z * TS;
        ctx.drawImage(mapCv, sx, sy, sw, sh, 0, 0, cv.width, cv.height);

        // water
        const { W: MW } = M.size();
        Wd.floods.forEach(f => {
            if (f.lv <= 0.01) return;
            ctx.fillStyle = 'rgba(30,80,120,' + (0.25 + 0.4 * f.lv) + ')';
            for (let y = Math.max(0, vy0 | 0); y < vy1; y++) for (let x = Math.max(0, vx0 | 0); x < vx1; x++) {
                if (M.zoneAt(x, y) !== f.id || M.solid(x, y)) continue;
                ctx.fillRect(wx(x), wy(y), z + 1, z + 1);
            }
            ctx.strokeStyle = 'rgba(180,220,255,' + (0.18 * f.lv) + ')'; ctx.lineWidth = 1.5;
            for (let y = Math.max(0, vy0 | 0); y < vy1; y++) for (let x = Math.max(0, vx0 | 0); x < vx1; x++) {
                if (M.zoneAt(x, y) !== f.id || M.solid(x, y) || hash(x, y, 7) > 0.3) continue;
                const ph = (t * 0.6 + hash(x, y, 8)) % 1;
                ctx.beginPath(); ctx.ellipse(wx(x + 0.5), wy(y + 0.5), ph * 0.45 * z, ph * 0.25 * z, 0, 0, 7); ctx.stroke();
            }
        });

        // train warning lamps along the tunnel walls
        Wd.trains.forEach(tr => {
            if (tr.ph === 0) return;
            const L = M.lines[tr.i], on = (t * 4 | 0) % 2 === 0;
            if (!on) return;
            ctx.fillStyle = '#ff2a20';
            for (let x = Math.ceil(vx0 / 6) * 6; x < vx1; x += 6) {
                if (x < L.x0 || x > L.x1) continue;
                ctx.beginPath(); ctx.arc(wx(x + 0.5), wy(L.y0 + 0.12), 0.09 * z, 0, 7); ctx.arc(wx(x + 0.5), wy(L.y1 + 0.88), 0.09 * z, 0, 7); ctx.fill();
            }
        });

        // lures
        Wd.lures.forEach(l => {
            if (!vis(l.x, l.y, 10)) return;
            const x = wx(l.x), y = wy(l.y);
            ctx.strokeStyle = 'rgba(255,220,120,0.5)'; ctx.lineWidth = 2;
            for (let k = 0; k < 3; k++) { const ph = (t * 1.2 + k / 3) % 1; ctx.globalAlpha = 1 - ph; ctx.beginPath(); ctx.arc(x, y, ph * l.r * 0.4 * z, 0, 7); ctx.stroke(); }
            ctx.globalAlpha = 1;
            ctx.fillStyle = '#333'; ctx.fillRect(x - 0.12 * z, y - 0.09 * z, 0.24 * z, 0.18 * z);
            ctx.fillStyle = '#ffcc44'; ctx.beginPath(); ctx.arc(x, y, 0.06 * z, 0, 7); ctx.fill();
        });

        // traps
        Wd.traps.forEach(tp => { if (vis(tp.x, tp.y, 1)) drawTrap(ctx, tp, t); });

        // vehicles
        Wd.vehicles.forEach(v => {
            if (v.gone) return;
            const mine = RS.Player.drivingId() === v.id || (v.kind === 'cart' && v.push === G.me);
            if (!host && !mine) smooth(v, dt, 14);
            const pos = mine && v.kind === 'cart' ? RS.Player.cartPos() : (!host && !mine && v.rx !== undefined ? { x: v.rx, y: v.ry, ang: v.ra } : v);
            if (!vis(pos.x, pos.y, 2)) return;
            drawVehicle(ctx, Object.assign({}, v, { x: pos.x, y: pos.y, ang: pos.ang }), t);
        });

        // rats
        const glowers = [];
        Wd.rats.forEach(r => {
            if (!isFinite(r.x)) return;
            if (!host) smooth(r, dt, 14); else { r.moving = r.st === 2 || r.st === 0 || r.st === 3 || r.st === 4 || r.st === 5 || r.st === 6; }
            const x = host ? r.x : r.rx, y = host ? r.y : r.ry, a = host ? r.ang : r.ra;
            if (!vis(x, y, 1)) return;
            const moving = host ? (r.lx !== undefined && Math.hypot(r.x - r.lx, r.y - r.ly) > 0.002) : r.moving;
            if (host) { r.lx = r.x; r.ly = r.y; }
            R.drawRat(ctx, wx(x), wy(y), a, r, { t: t + r.id, s: z, sleep: r.st === 1, moving });
            if (r.st === 1) { ctx.fillStyle = 'rgba(200,220,255,0.8)'; ctx.font = 'bold ' + Math.round(0.22 * z) + 'px system-ui'; ctx.fillText('z', wx(x) + 0.15 * z + Math.sin(t * 2 + r.id) * 3, wy(y) - 0.25 * z - ((t + r.id) % 1.5) * 0.2 * z); }
            if (r.st === 6) { ctx.strokeStyle = 'rgba(200,230,255,0.5)'; ctx.beginPath(); ctx.arc(wx(x), wy(y), 0.3 * z, 0, 7); ctx.stroke(); }
            if (r.ex === 'glowing') glowers.push({ x, y });
            if (r.ma === 'gold' || r.ma === 'diamond' || r.ma === 'rainbow') glowers.push({ x, y, soft: true });
        });

        // players
        const plist = Object.values(Wd.players);
        plist.forEach(p => {
            const isMe = p.pid === G.me;
            let pos;
            if (isMe) pos = { x: me.x, y: me.y, ang: me.ang, mv: me.mv };
            else { if (!host) smooth(p, dt, 16); pos = host ? p : { x: p.rx, y: p.ry, ang: p.ra, mv: p.mv }; if (host) p.swingT = p.swing; }
            if (!vis(pos.x, pos.y, 2)) return;
            const view = isMe ? Object.assign({}, p, { swing: me.swingT, push: p.push, seat: p.seat }) : Object.assign({}, p, { swing: p.swing });
            drawPlayer(ctx, view, pos, t, isMe);
        });
        // swing timers of friends' animations (friend side only, host has them in the sim)
        if (!host) plist.forEach(p => { if (p.swing > 0) p.swing = Math.max(0, p.swing - dt); });

        // trains above everything on the floor
        Wd.trains.forEach(tr => { if (tr.ph === 2 && !host) tr.x += tr.dir * tr.spd * dt * 0.5; drawTrain(ctx, tr, t); });

        // ---------- darkness + lights ----------
        const ls = lightCv.width / cv.width;
        lctx.setTransform(1, 0, 0, 1, 0, 0);
        lctx.globalCompositeOperation = 'source-over';
        lctx.fillStyle = 'rgba(3,4,8,0.93)';
        lctx.fillRect(0, 0, lightCv.width, lightCv.height);
        lctx.globalCompositeOperation = 'destination-out';
        const hole = (x, y, r, a) => {
            if (!vis(x, y, r)) return;
            const X = wx(x) * ls, Y = wy(y) * ls, Rr = r * z * ls;
            const g = lctx.createRadialGradient(X, Y, 0, X, Y, Rr);
            g.addColorStop(0, 'rgba(0,0,0,' + a + ')'); g.addColorStop(0.55, 'rgba(0,0,0,' + (a * 0.6) + ')'); g.addColorStop(1, 'rgba(0,0,0,0)');
            lctx.fillStyle = g; lctx.beginPath(); lctx.arc(X, Y, Rr, 0, 7); lctx.fill();
        };
        const cone = (x, y, ang, r, spread, a) => {
            const X = wx(x) * ls, Y = wy(y) * ls, Rr = r * z * ls;
            const g = lctx.createRadialGradient(X, Y, 0, X, Y, Rr);
            g.addColorStop(0, 'rgba(0,0,0,' + a + ')'); g.addColorStop(0.7, 'rgba(0,0,0,' + (a * 0.55) + ')'); g.addColorStop(1, 'rgba(0,0,0,0)');
            lctx.fillStyle = g; lctx.beginPath(); lctx.moveTo(X, Y); lctx.arc(X, Y, Rr, ang - spread, ang + spread); lctx.closePath(); lctx.fill();
        };
        M.lights.forEach(L => {
            const f = L.flick ? (Math.sin(t * 13 + L.x) * Math.sin(t * 7.3 + L.y) > 0.6 - L.flick ? 0.55 : 1) : 1;
            hole(L.x, L.y, L.r, L.a * f);
        });
        const lightMul = Wd.perks && Wd.perks.headlamp ? 1.25 : 1;
        plist.forEach(p => {
            const isMe = p.pid === G.me;
            const pos = isMe ? me : (host ? p : { x: p.rx, y: p.ry, ang: p.ra });
            if (!isFinite(pos.x)) return;
            const eyes = D.skill(p, 'eyes') * lightMul;
            hole(pos.x, pos.y, 2.4, 0.85);
            cone(pos.x, pos.y, pos.ang, 7.5 * eyes, 0.5, 0.95);
        });
        glowers.forEach(g => hole(g.x, g.y, g.soft ? 0.9 : 2.2, g.soft ? 0.45 : 0.8));
        Wd.lures.forEach(l => hole(l.x, l.y, 1.4, 0.6));
        Wd.vehicles.forEach(v => { if (!v.gone && v.kind === 'railcar') cone(v.x, v.y, v.ang, 11, 0.35, 0.9); });
        Wd.trains.forEach(tr => {
            if (tr.ph !== 2) return;
            const L = M.lines[tr.i], fx = tr.dir > 0 ? tr.x : tr.x;
            cone(fx, L.row + 0.5, tr.dir > 0 ? 0 : Math.PI, 16, 0.3, 1);
            hole(tr.x - tr.dir * tr.len / 2, L.row + 0.5, 7, 0.7);
        });
        // the fire in the camp flickers
        hole(M.fire.x, M.fire.y, 3 + Math.sin(t * 9) * 0.3, 0.6);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(lightCv, 0, 0, cv.width, cv.height);

        // warm and coloured light on top
        ctx.globalCompositeOperation = 'lighter';
        M.lights.forEach(L => {
            if (!vis(L.x, L.y, L.r)) return;
            const X = wx(L.x), Y = wy(L.y), Rr = L.r * z * 0.8;
            const g = ctx.createRadialGradient(X, Y, 0, X, Y, Rr);
            g.addColorStop(0, 'rgba(' + L.col + ',0.12)'); g.addColorStop(1, 'rgba(' + L.col + ',0)');
            ctx.fillStyle = g; ctx.beginPath(); ctx.arc(X, Y, Rr, 0, 7); ctx.fill();
        });
        glowers.forEach(gl => {
            if (gl.soft) return;
            const X = wx(gl.x), Y = wy(gl.y), Rr = 1.6 * z;
            const g = ctx.createRadialGradient(X, Y, 0, X, Y, Rr);
            g.addColorStop(0, 'rgba(120,255,110,0.35)'); g.addColorStop(1, 'rgba(120,255,110,0)');
            ctx.fillStyle = g; ctx.beginPath(); ctx.arc(X, Y, Rr, 0, 7); ctx.fill();
        });
        {
            const X = wx(M.fire.x), Y = wy(M.fire.y), Rr = 2.6 * z;
            const g = ctx.createRadialGradient(X, Y, 0, X, Y, Rr);
            g.addColorStop(0, 'rgba(255,140,40,' + (0.22 + Math.sin(t * 11) * 0.04) + ')'); g.addColorStop(1, 'rgba(255,120,40,0)');
            ctx.fillStyle = g; ctx.beginPath(); ctx.arc(X, Y, Rr, 0, 7); ctx.fill();
        }
        ctx.globalCompositeOperation = 'source-over';

        // things that should read in the dark: the fire, Mags, name tags, trap markers
        drawFire(ctx, t);
        drawMags(ctx, t);
        plist.forEach(p => {
            const isMe = p.pid === G.me;
            const pos = isMe ? me : (host ? p : { x: p.rx, y: p.ry });
            if (!isFinite(pos.x) || !vis(pos.x, pos.y, 2)) return;
            ctx.font = '600 ' + Math.max(11, Math.round(0.26 * z)) + 'px system-ui'; ctx.textAlign = 'center';
            ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillText(p.name, wx(pos.x) + 1, wy(pos.y) - 0.5 * z + 1);
            ctx.fillStyle = p.col; ctx.fillText(p.name, wx(pos.x), wy(pos.y) - 0.5 * z);
        });
        Wd.traps.forEach(tp => {
            if (!tp.rat || !vis(tp.x, tp.y, 1)) return;
            const b = Math.sin(t * 5) * 0.06 * z;
            ctx.fillStyle = '#7dff7d'; ctx.beginPath(); ctx.moveTo(wx(tp.x), wy(tp.y) - 0.4 * z + b); ctx.lineTo(wx(tp.x) - 0.1 * z, wy(tp.y) - 0.58 * z + b); ctx.lineTo(wx(tp.x) + 0.1 * z, wy(tp.y) - 0.58 * z + b); ctx.fill();
        });
        // aim helpers for the trap and lure tools
        const tool = RS.Player.tool;
        if (G.scene === 'play' && !G.panelOpen() && (tool === 'trap' || tool === 'lure')) {
            const m = R.screenToWorld(G.input.mx, G.input.my);
            let ax = m.x, ay = m.y;
            const max = tool === 'trap' ? 2 : 7, d = Math.hypot(ax - me.x, ay - me.y);
            if (d > max) { ax = me.x + (ax - me.x) / d * max; ay = me.y + (ay - me.y) / d * max; }
            const hit = M.ray(me.x, me.y, ax, ay);
            ctx.strokeStyle = tool === 'trap' ? 'rgba(200,220,255,0.6)' : 'rgba(255,210,120,0.6)'; ctx.setLineDash([4, 4]); ctx.lineWidth = 1.5;
            ctx.beginPath(); ctx.moveTo(wx(me.x), wy(me.y)); ctx.lineTo(wx(hit.x), wy(hit.y)); ctx.stroke(); ctx.setLineDash([]);
            ctx.beginPath(); ctx.arc(wx(hit.x), wy(hit.y), (tool === 'trap' ? 0.3 : 0.5) * z, 0, 7); ctx.stroke();
        }
    };

    function drawFire(c, t) {
        const x = wx(M.fire.x), y = wy(M.fire.y), z = cam.z;
        c.fillStyle = '#3d3d40'; c.beginPath(); c.arc(x, y, 0.32 * z, 0, 7); c.fill();
        c.strokeStyle = '#59595e'; c.lineWidth = 2; c.stroke();
        for (let i = 0; i < 6; i++) {
            const a = t * 3 + i, r = (0.18 + 0.08 * Math.sin(t * 9 + i * 2)) * z;
            c.fillStyle = i % 2 ? 'rgba(255,170,40,0.9)' : 'rgba(255,90,20,0.85)';
            c.beginPath(); c.arc(x + Math.cos(a) * 0.08 * z, y + Math.sin(a) * 0.08 * z, r * 0.6, 0, 7); c.fill();
        }
        c.fillStyle = 'rgba(255,240,180,0.9)'; c.beginPath(); c.arc(x, y, 0.08 * z, 0, 7); c.fill();
    }
    // Mags: sitting by her signal panel, wrapped in a big coat and a knitted hat
    function drawMags(c, t) {
        const z = cam.z, x = wx(M.mags.x), y = wy(M.mags.y);
        c.save(); c.translate(x, y);
        c.fillStyle = 'rgba(0,0,0,0.3)'; c.beginPath(); c.ellipse(3, 4, 0.36 * z, 0.3 * z, 0, 0, 7); c.fill();
        c.fillStyle = '#5b4a3a'; c.beginPath(); c.ellipse(0, 0.04 * z, 0.34 * z, 0.28 * z, 0, 0, 7); c.fill();          // coat
        c.fillStyle = '#7a3b3b'; c.fillRect(-0.3 * z, -0.06 * z, 0.6 * z, 0.1 * z);                                  // scarf
        c.fillStyle = '#d9a982'; c.beginPath(); c.arc(0, 0.06 * z, 0.13 * z, 0, 7); c.fill();                         // face (looking down)
        c.fillStyle = '#c94f6d'; c.beginPath(); c.arc(0, 0.0, 0.14 * z, Math.PI, 0); c.fill();                       // knitted hat
        c.fillStyle = '#e7d9c3'; c.beginPath(); c.arc(0, -0.15 * z, 0.05 * z, 0, 7); c.fill();                       // pompom
        c.fillStyle = '#ddd'; c.beginPath(); c.arc(-0.12 * z, 0.15 * z, 0.05 * z, 0, 7); c.arc(0.12 * z, 0.15 * z, 0.05 * z, 0, 7); c.fill(); // grey hair
        c.restore();
        c.font = '700 ' + Math.max(12, Math.round(0.28 * z)) + 'px system-ui'; c.textAlign = 'center';
        c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillText('Mags', x + 1, y - 0.5 * z + 1);
        c.fillStyle = '#ffb46b'; c.fillText('Mags', x, y - 0.5 * z);
        const near = Math.hypot(RS.Player.x - M.mags.x, RS.Player.y - M.mags.y) < 2.2;
        if (!near) { c.fillStyle = '#ffd34a'; c.font = '700 ' + Math.round(0.4 * z) + 'px system-ui'; c.fillText('$', x, y - 0.85 * z + Math.sin(t * 3) * 3); }
    }

    return R;
})();
