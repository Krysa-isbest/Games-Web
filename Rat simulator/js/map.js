'use strict';
// The map: a tile grid (1 tile = 1 m), built from rectangles. Everything in the game uses tile units.
// Tile (x, y) covers [x, x+1) × [y, y+1); its centre is (x + 0.5, y + 0.5).
RS.Map = (() => {
    const M = {};
    const ROCK = 0, FLOOR = 1, TRACK = 2, PLAT = 3, CAMP = 4, ALCOVE = 5, PILLAR = 6;
    M.T = { ROCK, FLOOR, TRACK, PLAT, CAMP, ALCOVE, PILLAR };

    let W = 0, H = 0, tiles = null, rail = null, zone = null;
    M.lights = []; M.nests = []; M.labels = []; M.lines = []; M.zones = []; M.signs = []; M.decor = [];

    const idx = (x, y) => y * W + x;
    const inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
    M.tile = (x, y) => inside(x, y) ? tiles[idx(x, y)] : ROCK;
    M.solidT = t => t === ROCK || t === PILLAR;
    M.solid = (x, y) => M.solidT(M.tile(x, y));
    M.walk = (x, y) => !M.solid(x, y);
    M.isRail = (x, y) => inside(x, y) && rail[idx(x, y)] === 1;
    M.zoneAt = (x, y) => inside(x, y) ? zone[idx(x, y)] : 0;
    M.size = () => ({ W, H });

    // tiny seeded random, so every player builds the same map
    function rng(seed) {
        let s = seed >>> 0;
        return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    }
    M.rng = rng;

    // ---------- building ----------
    function carve(x0, y0, x1, y1, t, force) {
        for (let y = Math.max(1, y0); y <= Math.min(H - 2, y1); y++)
            for (let x = Math.max(1, x0); x <= Math.min(W - 2, x1); x++) {
                const i = idx(x, y);
                if (force || tiles[i] === ROCK) tiles[i] = t;
            }
    }
    function setZone(x0, y0, x1, y1, z) {
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (inside(x, y) && !M.solidT(tiles[idx(x, y)])) zone[idx(x, y)] = z;
    }
    function light(x, y, r, col, a, flick) { M.lights.push({ x, y, r, col, a: a == null ? 0.9 : a, flick: flick || 0 }); }

    M.build = id => {
        // only the Subway exists for now
        W = 140; H = 80;
        tiles = new Uint8Array(W * H); rail = new Uint8Array(W * H); zone = new Uint8Array(W * H);
        M.lights = []; M.nests = []; M.labels = []; M.lines = []; M.zones = []; M.signs = []; M.decor = [];

        // --- tunnels (trains run on Line 1 and Line 2; the Service Line has none) ---
        carve(2, 17, 137, 19, TRACK, true);
        carve(2, 59, 137, 61, TRACK, true);
        carve(67, 20, 69, 58, TRACK, true);
        for (let x = 2; x <= 137; x++) { rail[idx(x, 18)] = 1; rail[idx(x, 60)] = 1; }
        for (let y = 17; y <= 61; y++) rail[idx(68, y)] = 1;
        M.lines = [
            { name: 'Line 1', row: 18, y0: 17, y1: 19, x0: 2, x1: 137 },
            { name: 'Line 2', row: 60, y0: 59, y1: 61, x0: 2, x1: 137 }
        ];

        // --- stations ---
        const plat = (x0, y0, x1, y1, name, side) => {
            carve(x0, y0, x1, y1, PLAT, true);
            // pillars down the middle (cover from trains is the alcoves; these just break up the view)
            const py = side === 'below' ? y0 + 2 : y1 - 2;
            for (let x = x0 + 4; x <= x1 - 3; x += 6) tiles[idx(x, py)] = PILLAR;
            for (let x = x0 + 2; x <= x1 - 1; x += 5) light(x + 0.5, (side === 'below' ? y0 + 1 : y1 - 1) + 0.5, 6.5, '255,226,170', 0.85, x % 3 === 0 ? 0.25 : 0);
            M.labels.push({ name, x: (x0 + x1) / 2 + 0.5, y: (y0 + y1) / 2 + 0.5, big: true });
            M.signs.push({ name, x: (x0 + x1) / 2 + 0.5, y: side === 'below' ? y1 + 0.5 : y0 + 0.5 });
            for (let x = x0 + 3; x <= x1 - 3; x += 9) M.decor.push({ k: 'bench', x: x + 1, y: side === 'below' ? y1 - 0.15 : y0 + 0.15 });
        };
        plat(14, 20, 40, 24, 'Canal Street', 'below');
        plat(92, 12, 118, 16, 'Market Square', 'above');
        plat(14, 54, 40, 58, 'Old Depot', 'above');
        plat(96, 62, 122, 66, 'Harbor', 'below');
        carve(22, 25, 32, 30, FLOOR); light(27.5, 28, 6, '255,226,170', 0.7);
        carve(100, 6, 110, 11, FLOOR); light(105.5, 8.5, 6, '255,226,170', 0.7);
        carve(20, 47, 30, 53, FLOOR); light(25.5, 50, 6, '255,210,150', 0.6, 0.3);
        carve(104, 67, 114, 73, FLOOR); light(109.5, 70, 6, '255,226,170', 0.7);

        // --- Mags' camp: the old Signal Room ---
        carve(56, 34, 65, 44, CAMP, true);
        carve(66, 38, 66, 40, FLOOR, true);
        light(60.5, 41.5, 7.5, '255,150,60', 1, 0.35);          // fire barrel
        light(61.5, 36, 5, '255,220,160', 0.7);
        light(57.5, 39.5, 4, '255,220,160', 0.5);
        M.labels.push({ name: 'Mags\' Signal Room', x: 60.5, y: 34.8, big: true, camp: true });
        M.camp = { x0: 56, y0: 34, x1: 65, y1: 44 };
        M.spawn = { x: 61.5, y: 40.5 };
        M.mags = { x: 61.5, y: 36.6 };
        M.storage = { x: 57.6, y: 39.5, x0: 56.2, y0: 35, x1: 58.6, y1: 44 };
        M.fire = { x: 60.5, y: 41.5 };
        M.depot = { tx: 68, ty: 39 };                            // rail vehicles wait here
        M.cartSpawn = { x: 63.5, y: 42.5 };

        // --- corridors and rooms (only cut through rock, so tunnels keep their tracks) ---
        const room = (x0, y0, x1, y1, name, lit) => {
            carve(x0, y0, x1, y1, FLOOR);
            if (name) M.labels.push({ name, x: (x0 + x1) / 2 + 0.5, y: (y0 + y1) / 2 + 0.5 });
            if (lit) light((x0 + x1) / 2 + 0.5, (y0 + y1) / 2 + 0.5, lit.r, lit.c, lit.a, lit.f);
        };
        const hall = (x0, y0, x1, y1) => {
            carve(x0, y0, x1, y1, FLOOR);
            const len = Math.max(x1 - x0, y1 - y0);
            for (let s = 7; s < len; s += 15) {
                const horiz = x1 - x0 >= y1 - y0;
                light(horiz ? x0 + s + 0.5 : (x0 + x1) / 2 + 0.5, horiz ? (y0 + y1) / 2 + 0.5 : y0 + s + 0.5, 4, '220,230,255', 0.45, (s % 2) ? 0.5 : 0.15);
            }
        };
        hall(26, 31, 27, 46);                 // Canal hall -> Old Depot hall
        hall(39, 25, 40, 27); hall(41, 26, 66, 27);  // Canal platform -> Service Line
        room(10, 4, 30, 12, 'Ticket Hall', { r: 7, c: '255,220,160', a: 0.6, f: 0.2 });
        hall(18, 13, 19, 16);                 // stairs down to Line 1
        hall(31, 8, 66, 9); carve(67, 8, 69, 16, FLOOR);   // top corridor + shaft
        hall(70, 10, 99, 11);                 // shaft -> Market hall
        hall(119, 13, 125, 14); hall(124, 15, 125, 58); hall(123, 62, 125, 63);  // east corridor
        room(95, 32, 115, 44, 'Pump Room', { r: 7, c: '120,180,255', a: 0.5, f: 0.4 });
        hall(70, 37, 94, 38); hall(116, 40, 123, 41);
        room(40, 45, 60, 53, 'Drainage Hall', { r: 8, c: '140,255,160', a: 0.45, f: 0.3 });
        hall(61, 48, 66, 49); hall(31, 50, 39, 51);
        room(4, 28, 14, 40, 'Storeroom', { r: 5, c: '255,220,160', a: 0.4, f: 0.6 });
        hall(15, 28, 21, 29); hall(8, 41, 9, 58);
        room(40, 66, 60, 74, 'Sewer Access', { r: 6, c: '160,255,170', a: 0.4, f: 0.5 });
        hall(48, 62, 49, 65); hall(61, 70, 72, 71); hall(71, 62, 72, 69); hall(73, 64, 95, 65);
        room(126, 4, 136, 12, 'Signal Box', { r: 5, c: '255,120,100', a: 0.5, f: 0.2 });
        hall(111, 8, 125, 9); hall(124, 10, 125, 12);
        room(128, 64, 136, 74, 'Boiler Room', { r: 6, c: '255,140,80', a: 0.55, f: 0.45 });
        hall(130, 62, 131, 63);
        room(78, 22, 88, 28, 'Break Room', { r: 5, c: '255,230,180', a: 0.55 });
        hall(82, 20, 83, 21); hall(84, 29, 85, 31);
        M.labels.push({ name: 'Line 1', x: 52, y: 18.5, line: true }, { name: 'Line 1', x: 110, y: 18.5, line: true });
        M.labels.push({ name: 'Line 2', x: 30, y: 60.5, line: true }, { name: 'Line 2', x: 90, y: 60.5, line: true });
        M.labels.push({ name: 'Service Line', x: 68.5, y: 30, line: true, vert: true });

        // --- safety alcoves in the tunnel walls (step in when a train comes) ---
        for (let x = 5; x < 134; x += 9) {
            if (M.tile(x, 16) === ROCK && M.tile(x + 1, 16) === ROCK) { carve(x, 16, x + 1, 16, ALCOVE, true); light(x + 1, 16.4, 2.2, '255,60,50', 0.6); }
            if (M.tile(x, 62) === ROCK && M.tile(x + 1, 62) === ROCK) { carve(x, 62, x + 1, 62, ALCOVE, true); light(x + 1, 62.6, 2.2, '255,60,50', 0.6); }
        }
        // alcoves on the Service Line too (no trains, but they look right)
        for (const y of [23, 30, 51, 55]) if (M.tile(66, y) === ROCK && M.tile(66, y + 1) === ROCK) carve(66, y, 66, y + 1, ALCOVE, true);

        // --- flood zones ---
        setZone(40, 45, 60, 53, 1); setZone(61, 48, 66, 49, 1); setZone(67, 44, 69, 58, 1);
        setZone(95, 32, 115, 44, 2); setZone(88, 37, 94, 38, 2);
        M.zones = [
            { id: 1, name: 'the Drainage Hall', x: 52, y: 49 },
            { id: 2, name: 'the Pump Room', x: 105, y: 38 }
        ];

        // --- decoration (drawn only) ---
        const r = rng(1234);
        for (let i = 0; i < 260; i++) {
            const x = 2 + r() * (W - 4), y = 2 + r() * (H - 4);
            if (!M.walk(x | 0, y | 0)) continue;
            const t = M.tile(x | 0, y | 0);
            const k = r();
            if (t === TRACK) M.decor.push({ k: k < 0.6 ? 'trash' : 'puddle', x, y, s: 0.5 + r() * 0.8, a: r() * 6.28 });
            else if (t !== CAMP) M.decor.push({ k: k < 0.35 ? 'trash' : k < 0.6 ? 'puddle' : k < 0.8 ? 'paper' : 'crack', x, y, s: 0.5 + r() * 0.9, a: r() * 6.28 });
        }
        for (let i = 0; i < 26; i++) {
            const x = 3 + r() * (W - 6) | 0, y = 3 + r() * (H - 6) | 0;
            if (M.walk(x, y) && M.tile(x, y) !== CAMP) {
                // graffiti goes on a wall next to the floor
                if (M.solid(x, y - 1)) M.decor.push({ k: 'graffiti', x: x + 0.5, y: y + 0.08, s: 1 + r(), c: r() });
            }
        }

        // --- rat nests: holes in walls, spread out, away from the camp ---
        const cands = [];
        for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
            const t = M.tile(x, y);
            if (M.solidT(t) || t === CAMP || t === ALCOVE) continue;
            const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]].filter(([dx, dy]) => M.tile(x + dx, y + dy) === ROCK);
            if (!dirs.length) continue;
            if (Math.hypot(x - 60, y - 39) < 13) continue;
            cands.push({ x, y, d: dirs[(x * 7 + y * 3) % dirs.length] });
        }
        const nr = rng(77);
        for (let n = 0; n < 4000 && M.nests.length < 26; n++) {
            const c = cands[nr() * cands.length | 0];
            if (M.nests.some(o => Math.hypot(o.tx - c.x, o.ty - c.y) < 9)) continue;
            M.nests.push({ tx: c.x, ty: c.y, x: c.x + 0.5 + c.d[0] * 0.32, y: c.y + 0.5 + c.d[1] * 0.32, dx: c.d[0], dy: c.d[1], zone: zone[idx(c.x, c.y)] });
        }

        M.campField = M.field(Math.floor(M.storage.x), Math.floor(M.storage.y), 400);
        M.id = id || 'subway';
        return M;
    };

    // ---------- path fields: BFS distance from a tile (4 neighbours), up to maxD steps ----------
    M.field = (tx, ty, maxD) => {
        const f = new Int16Array(W * H).fill(32767);
        if (!inside(tx, ty) || M.solid(tx, ty)) return f;
        const q = new Int32Array(W * H);
        let h = 0, t = 0;
        f[idx(tx, ty)] = 0; q[t++] = idx(tx, ty);
        while (h < t) {
            const i = q[h++], d = f[i];
            if (d >= maxD) continue;
            const x = i % W, y = (i / W) | 0;
            if (x > 0 && !M.solidT(tiles[i - 1]) && f[i - 1] > d + 1) { f[i - 1] = d + 1; q[t++] = i - 1; }
            if (x < W - 1 && !M.solidT(tiles[i + 1]) && f[i + 1] > d + 1) { f[i + 1] = d + 1; q[t++] = i + 1; }
            if (y > 0 && !M.solidT(tiles[i - W]) && f[i - W] > d + 1) { f[i - W] = d + 1; q[t++] = i - W; }
            if (y < H - 1 && !M.solidT(tiles[i + W]) && f[i + W] > d + 1) { f[i + W] = d + 1; q[t++] = i + W; }
        }
        return f;
    };
    M.fieldAt = (f, x, y) => { const tx = Math.floor(x), ty = Math.floor(y); return inside(tx, ty) ? f[idx(tx, ty)] : 32767; };
    // the next point to walk to, down the field
    M.fieldStep = (f, x, y) => {
        const tx = Math.floor(x), ty = Math.floor(y);
        if (!inside(tx, ty)) return null;
        let best = f[idx(tx, ty)], bx = tx, by = ty;
        if (best === 32767) return null;
        const n = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (const [dx, dy] of n) {
            const nx = tx + dx, ny = ty + dy;
            if (!inside(nx, ny)) continue;
            const v = f[idx(nx, ny)];
            if (v < best) { best = v; bx = nx; by = ny; }
        }
        return { x: bx + 0.5, y: by + 0.5, d: best };
    };

    // ---------- movement with collision (circle against solid tiles) ----------
    function push(e, r) {
        const x0 = Math.floor(e.x - r), x1 = Math.floor(e.x + r), y0 = Math.floor(e.y - r), y1 = Math.floor(e.y + r);
        for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
            if (!M.solid(tx, ty)) continue;
            const cx = Math.max(tx, Math.min(tx + 1, e.x)), cy = Math.max(ty, Math.min(ty + 1, e.y));
            let dx = e.x - cx, dy = e.y - cy;
            const d2 = dx * dx + dy * dy;
            if (d2 >= r * r) continue;
            if (d2 > 1e-10) {
                const d = Math.sqrt(d2), p = (r - d) / d;
                e.x += dx * p; e.y += dy * p;
            } else {
                // centre inside the tile: push out the shortest way
                const l = e.x - tx, rr = tx + 1 - e.x, u = e.y - ty, b = ty + 1 - e.y, m = Math.min(l, rr, u, b);
                if (m === l) e.x = tx - r; else if (m === rr) e.x = tx + 1 + r; else if (m === u) e.y = ty - r; else e.y = ty + 1 + r;
            }
        }
    }
    M.move = (e, dx, dy, r) => {
        const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 0.2));
        let hit = false;
        for (let i = 0; i < steps; i++) {
            const bx = e.x, by = e.y;
            e.x += dx / steps; push(e, r);
            e.y += dy / steps; push(e, r);
            if (Math.abs(e.x - bx - dx / steps) > 1e-4 || Math.abs(e.y - by - dy / steps) > 1e-4) hit = true;
        }
        return hit;
    };
    M.pushOut = push;

    // ray from a to b; returns the last free point before a wall
    M.ray = (ax, ay, bx, by) => {
        const d = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(d / 0.1));
        let lx = ax, ly = ay;
        for (let i = 1; i <= n; i++) {
            const x = ax + (bx - ax) * i / n, y = ay + (by - ay) * i / n;
            if (M.solid(Math.floor(x), Math.floor(y))) return { x: lx, y: ly, hit: true };
            lx = x; ly = y;
        }
        return { x: bx, y: by, hit: false };
    };
    M.clearLine = (ax, ay, bx, by) => !M.ray(ax, ay, bx, by).hit;

    // the line whose train band covers this point (or null)
    M.lineAt = (x, y) => {
        for (let i = 0; i < M.lines.length; i++) { const L = M.lines[i]; if (y >= L.y0 && y < L.y1 + 1 && x >= L.x0 - 1 && x < L.x1 + 2) return i; }
        return -1;
    };
    // nearest walkable tile centre that is not on a train line (used when a train knocks you away)
    M.safeNear = (x, y) => {
        const sx = Math.floor(x), sy = Math.floor(y);
        for (let r = 1; r < 12; r++) {
            let best = null, bd = 1e9;
            for (let ty = sy - r; ty <= sy + r; ty++) for (let tx = sx - r; tx <= sx + r; tx++) {
                if (M.solid(tx, ty) || M.lineAt(tx + 0.5, ty + 0.5) >= 0) continue;
                const d = Math.hypot(tx + 0.5 - x, ty + 0.5 - y);
                if (d < bd) { bd = d; best = { x: tx + 0.5, y: ty + 0.5 }; }
            }
            if (best) return best;
        }
        return { x: M.spawn.x, y: M.spawn.y };
    };
    M.nearestWalk = (x, y) => {
        if (M.walk(Math.floor(x), Math.floor(y))) return { x, y };
        const sx = Math.floor(x), sy = Math.floor(y);
        for (let r = 1; r < 8; r++) for (let ty = sy - r; ty <= sy + r; ty++) for (let tx = sx - r; tx <= sx + r; tx++)
            if (M.walk(tx, ty)) return { x: tx + 0.5, y: ty + 0.5 };
        return { x: M.spawn.x, y: M.spawn.y };
    };
    M.inCamp = (x, y) => x >= M.camp.x0 && x < M.camp.x1 + 1 && y >= M.camp.y0 && y < M.camp.y1 + 1;
    M.raw = () => ({ tiles, rail, zone, W, H });
    return M;
})();
