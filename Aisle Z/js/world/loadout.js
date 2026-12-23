// What moves and changes in the entrance hall (design 30): the team's things on the wall board with a tag under each, the
// backpacks in the open lockers, the basket of cardboard, and the cardboard zombie to practise on. The room itself comes from
// build.js, the street door and its sign from counter.js. Only shown: the rules are in session.js.
import * as THREE from 'three';
import { ITEMS } from '../data/items.js';
import { SECTIONS } from '../data/sections.js';
import { dimsOf } from '../data/shapes.js';
import { rot } from '../gen/generate.js';
import { WALL, LOCKER, placeX, placeY } from '../gen/vestibule.js';
import { STORE, SHIRTS, slotOf } from '../config.js';
import { SET } from '../core/settings.js';
import { t, kg, itemName } from '../core/i18n.js';
import { carried, maxKgOf } from '../game/carry.js';
import { armed } from '../game/weapons.js';
import { statText } from '../ui/stats.js';
import { instName } from '../ui/hud.js';
import { oriQuat } from './stockview.js';
import { Board, fit, shelfPose, HEAD, MONO, LCD, LCD_DIM, LCD_BG, RED } from './counter.js';
import { Numbers } from './numbers.js';

const Y = new THREE.Vector3(0, 1, 0);
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const PAPER = '#F4F1EA', INK = '#141414', YELLOW = '#FFD21F';
const SHEETS = 10;                                           // pieces of cardboard you can see in the basket
const css = c => '#' + c.toString(16).padStart(6, '0');
// a point of a fixture (its own axes: x right, z to the front) in the world
const at = (f, x, y, z, out = new THREE.Vector3()) => { const [ox, oz] = rot(f.dir, x, z); return out.set(f.cx + ox, y, f.cz + oz); };

// the cardboard zombie's outline, right half from the crotch up to the head (metres)
const HALF = [[0.03, 0.56], [0.03, 0.1], [0.21, 0.1], [0.21, 0.62], [0.24, 0.66], [0.24, 0.8], [0.36, 0.8], [0.36, 1.3], [0.06, 1.34], [0.06, 1.38], [0.16, 1.38], [0.16, 1.74]];
const ZW = 0.76, ZH = 1.8;                                   // what its picture covers
function drawZombie(c, W, H) {
  const X = x => (x / ZW + 0.5) * W, Yy = y => (1 - y / ZH) * H, box = (x0, x1, y0, y1, col) => { c.fillStyle = col; c.fillRect(X(x0), Yy(y1), X(x1) - X(x0), Yy(y0) - Yy(y1)); };
  c.fillStyle = '#b58e5a'; c.fillRect(0, 0, W, H);
  box(-0.36, 0.36, 0.8, 1.3, '#7f9a5c'); box(-0.25, 0.25, 0.6, 1.34, '#7d4a3c'); box(-0.21, 0.21, 0.1, 0.62, '#3d4655');
  box(-0.21, -0.03, 0.1, 0.19, '#2a2521'); box(0.03, 0.21, 0.1, 0.19, '#2a2521');
  for (const [x, y] of [[-0.25, 0.66], [-0.13, 0.62], [0.04, 0.67], [0.17, 0.63]]) box(x, x + 0.08, 0.6, y, '#3d4655');         // the torn edge of the shirt
  box(-0.16, 0.16, 1.36, 1.74, '#8dab67'); box(-0.16, 0.16, 1.67, 1.74, '#2f2a24'); box(-0.16, -0.12, 1.58, 1.7, '#2f2a24');
  box(-0.11, -0.02, 1.55, 1.63, PAPER); box(0.03, 0.12, 1.57, 1.63, PAPER); box(-0.07, -0.035, 1.565, 1.6, '#c0281f'); box(0.06, 0.09, 1.58, 1.61, '#c0281f');
  box(-0.09, 0.1, 1.42, 1.48, '#3a1512'); for (const x of [-0.07, -0.01, 0.05]) box(x, x + 0.025, 1.455, 1.48, PAPER);
  c.lineWidth = W * 0.02;
  for (const [y, r] of [[1.04, 0.17], [1.04, 0.1], [1.04, 0.035]]) { c.strokeStyle = r < 0.05 ? YELLOW : PAPER; c.beginPath(); c.arc(X(0), Yy(y), r / ZW * W, 0, Math.PI * 2); c.stroke(); }
  c.fillStyle = 'rgba(0,0,0,0.07)'; for (let y = 0; y < H; y += 7) c.fillRect(0, y, W, 1.5);                                 // corrugated
}

export class Loadout {
  constructor(scene, pool) {
    this.scene = scene; this.pool = pool;
    this.root = null; this.boards = {}; this.trash = [];
    this.items = new Map();                                  // 'w' + place or 'l' + locker + ':' + place -> {h, key}
    this.numbers = new Numbers(scene); this.lean = 0; this.leanV = 0; this.last = null;
    this.targetAt = null;
  }
  // S: the session; nothing is built for a shop
  build(L, S) {
    this.drop();
    if (L.room !== 'vestibule' || !S) return;
    const root = this.root = new THREE.Group(); root.name = 'loadout';
    const own = this.own = x => { this.trash.push(x); return x; };
    const dark = own(new THREE.MeshStandardMaterial({ color: 0x1c1e20, roughness: 0.5 })), card = own(new THREE.MeshStandardMaterial({ color: 0xb58e5a, roughness: 0.92 })), wood = own(new THREE.MeshStandardMaterial({ color: 0x5b4030, roughness: 0.8 }));
    // a sign on a dark plate, d = how thick, z = its back
    const sign = (name, f, x, y, z, w, h, px, d = 0.03) => {
      const b = this.boards[name] = new Board(w, h, px), m = b.mesh(), back = new THREE.Mesh(own(new THREE.BoxGeometry(w + 0.03, h + 0.03, d)), dark);
      m.rotation.y = back.rotation.y = f.dir * Math.PI / 2;
      at(f, x, y, z + d / 2, back.position); at(f, x, y, z + d + 0.0015, m.position);
      root.add(back, m);
    };
    // the wall board: one strip of tags under each shelf
    WALL.rows.forEach((y, r) => { const b = this.boards['row' + r] = new Board(WALL.cells, 0.1, 4096), m = b.mesh(); m.rotation.y = WALL.dir * Math.PI / 2; at(WALL, 0, y - 0.0725, -0.1175, m.position); root.add(m); });
    sign('count', WALL, 0, 2.52, -0.5, 1.6, 0.24, 640);
    // the lockers' name plates
    this.stalls = L.fixtures.filter(f => f.kind === 'stall');
    for (const f of this.stalls) sign('name' + f.v.n, f, 0, 1.71, -0.06, 0.84, 0.3, 512);
    // the shop door is locked; the display over the target
    const right = z => ({ cx: L.w - 0.575, cz: z, dir: 3 });
    sign('closed', right(1.5), 0, 2.5, -0.5, 0.9, 0.24, 384);
    this.boards.closed.paint('x', (c, w, h) => { c.fillStyle = '#D7262B'; c.fillRect(0, 0, w, h); c.textAlign = 'center'; fit(c, t('load.closed').toUpperCase(), w / 2, h / 2 + 3, w - 30, 62, 600, HEAD, PAPER); });
    sign('target', right(L.target.z), 0, 2.28, -0.5, 1.1, 0.42, 640);
    // the basket
    const bin = L.fixtures.find(f => f.kind === 'bin');
    sign('bin', { cx: bin.cx, cz: WALL.cz, dir: 2 }, 0, 1.4, -0.5, 0.8, 0.34, 512);
    const sheet = own(new THREE.BoxGeometry(0.5, 0.022, 0.36));
    this.sheets = Array.from({ length: SHEETS }, (_, k) => { const m = new THREE.Mesh(sheet, card); m.position.set(bin.cx + (k % 3 - 1) * 0.035, 0.285 + k * 0.042, bin.cz + (k % 2 - 0.5) * 0.05); m.rotation.set((k % 3 - 1) * 0.03, (k * 37 % 11 - 5) * 0.03, (k % 2 - 0.5) * 0.05); m.receiveShadow = true; m.visible = false; root.add(m); return m; });
    this.buildTarget(L.target, card, wood);
    this.scene.add(root);
    this.setStore(S.store); this.setPlayers(S); this.setBins(S.bins); this.paintTarget();
  }
  buildTarget(T, card, wood) {
    const own = this.own, g = new THREE.Group(), tilt = this.tilt = new THREE.Group(), box = (w, h, d, x, y, z, parent) => { const m = new THREE.Mesh(own(new THREE.BoxGeometry(w, h, d)), wood); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); };
    const cv = document.createElement('canvas'); cv.width = 304; cv.height = 720; drawZombie(cv.getContext('2d'), cv.width, cv.height);
    const tex = own(new THREE.CanvasTexture(cv)); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.repeat.set(1 / ZW, 1 / ZH); tex.offset.set(0.5, 0);      // the shape's uv are metres
    const out = [...HALF, ...HALF.map(([x, y]) => [-x, y]).reverse()].map(([x, y]) => new THREE.Vector2(x, y));
    const geo = own(new THREE.ExtrudeGeometry(new THREE.Shape(out), { depth: 0.03, bevelEnabled: false })); geo.translate(0, 0, -0.015);
    const m = new THREE.Mesh(geo, [own(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92 })), card]); m.castShadow = m.receiveShadow = true;
    box(0.56, 0.05, 0.34, 0, 0.025, 0, g); box(0.05, 1.1, 0.025, -0.1, 0.65, -0.03, tilt); box(0.05, 1.1, 0.025, 0.1, 0.65, -0.03, tilt);
    tilt.add(m); g.add(tilt); g.position.set(T.x, 0, T.z); g.rotation.y = T.dir * Math.PI / 2;
    this.root.add(g); this.target = T; this.targetAt = new THREE.Vector3(T.x, 1.1, T.z);
  }
  drop() {
    for (const it of this.items.values()) this.pool.remove(it.h);
    this.items.clear();
    this.numbers.clear(); this.lean = this.leanV = 0; this.last = null; this.targetAt = null; this.tilt = null;
    if (!this.root) return;
    this.scene.remove(this.root);
    for (const b of Object.values(this.boards)) b.dispose();
    for (const x of this.trash) x.dispose();
    this.trash.length = 0; this.boards = {}; this.root = null;
  }

  // ---------- things on shelves ----------
  // want: Map(key -> {x: thing, f, spot, px, py, back}); what is there already and unchanged stays
  show(prefix, want) {
    for (const [k, it] of [...this.items]) if (k.startsWith(prefix)) { const w = want.get(k); if (!w || it.key !== w.x.u + ':' + (w.x.st || 0)) { this.pool.remove(it.h); this.items.delete(k); } }
    for (const [k, w] of want) {
      if (this.items.has(k)) continue;
      const x = w.x, h = this.pool.add(x.i, x.st), ps = shelfPose(dimsOf(ITEMS[x.i], x.st), w.spot);
      _q.setFromAxisAngle(Y, w.f.dir * Math.PI / 2).multiply(oriQuat(ps.o, _q2));
      this.pool.set(h, at(w.f, w.px, w.py + ps.e[1] * ps.s / 2 + 0.001, w.back + ps.e[2] * ps.s / 2, _p), _q, ps.s);
      this.items.set(k, { h, key: x.u + ':' + (x.st || 0) });
    }
  }
  setStore(list) {
    if (!this.root) return;
    const want = new Map();
    list.forEach((x, k) => { if (x) want.set('w' + k, { x, f: WALL, spot: WALL.spot, px: placeX(k), py: placeY(k), back: WALL.back }); });
    this.show('w', want);
    const C = STORE.cols, n = list.filter(Boolean).length;
    WALL.rows.forEach((_, r) => {
      const row = Array.from({ length: C }, (_, c) => list[r * C + c] || null);
      this.boards['row' + r].paint(JSON.stringify([row.map(x => x && [x.i, x.st]), t('stat.packed')]), (c, w, h) => {
        const cw = w / C;
        c.fillStyle = '#241a12'; c.fillRect(0, 0, w, h);
        row.forEach((x, k) => {
          if (!x) return;
          const x0 = k * cw + 8, tw = cw - 16;
          c.fillStyle = PAPER; c.fillRect(x0, 4, tw, h - 8); c.fillStyle = SECTIONS[ITEMS[x.i].section]?.color || '#999'; c.fillRect(x0, 4, 12, h - 8);
          c.textAlign = 'left'; fit(c, instName(x), x0 + 24, h * 0.31, tw - 34, 38, 600, HEAD, INK); fit(c, statText(x), x0 + 24, h * 0.73, tw - 34, 27, 500, MONO, '#5a5248');
        });
      });
    });
    this.boards.count.paint(n + t('store.name'), (c, w, h) => { c.fillStyle = LCD_BG; c.fillRect(0, 0, w, h); c.textAlign = 'center'; fit(c, `${t('store.name').toUpperCase()}  ${n}/${STORE.places}`, w / 2, h / 2 + 3, w - 30, 70, 700, MONO, n >= STORE.places ? RED : LCD); });
  }
  // the lockers: whoever wears this shirt, what is in the backpack, the weight, a weapon or not
  setPlayers(S) {
    if (!this.root) return;
    const want = new Map(), LC = LOCKER, who = [...S.players.values()];
    for (const f of this.stalls) {
      const s = f.v.n, p = who.find(q => slotOf(q.pid) === s) || null;
      p?.pack.forEach((x, k) => { if (x) want.set('l' + s + ':' + k, { x, f, spot: LC.spot, px: (k % LC.cols - (LC.cols - 1) / 2) * LC.step, py: LC.rows[Math.floor(k / LC.cols)], back: LC.back }); });
      const w = p ? S.weight(p) : 0, has = !!p && armed(p), n = p ? carried(p).length : 0;
      this.boards['name' + s].paint(JSON.stringify([p?.name, kg(w), n, has, p?.out, t('load.free')]), (c, W, H) => {
        c.fillStyle = p ? PAPER : '#2b3034'; c.fillRect(0, 0, W, H); c.fillStyle = css(SHIRTS[s]); c.fillRect(0, 0, W, H * 0.13);
        c.textAlign = 'left';
        if (!p) { c.textAlign = 'center'; fit(c, t('load.free').toUpperCase(), W / 2, H * 0.58, W - 40, 60, 600, HEAD, '#8a9196'); return; }
        fit(c, p.name.toUpperCase(), 20, H * 0.36, W - 40, 58, 600, HEAD, INK);
        fit(c, `${kg(w)} / ${kg(maxKgOf(p))} · ${n} ${t('tag.pcs')}`, 20, H * 0.63, W - 40, 32, 500, MONO, '#4a443c');
        fit(c, p.out ? t('lobby.ready') : t(has ? 'load.armed' : 'load.unarmed'), 20, H * 0.85, W - 40, 32, 700, MONO, p.out ? '#1f7a33' : has ? '#4a443c' : '#c0281f');
      });
    }
    this.show('l', want);
  }
  setBins(bins) {
    if (!this.root) return;
    const n = bins?.cardboard || 0;
    this.sheets.forEach((m, k) => { m.visible = k < Math.ceil(n / 2); });
    this.boards.bin.paint(n + t('mat.cardboard'), (c, w, h) => {
      c.fillStyle = '#b58e5a'; c.fillRect(0, 0, w, h); c.textAlign = 'center';
      fit(c, `${t('mat.cardboard').toUpperCase()}  ${n}`, w / 2, h * 0.36, w - 30, 74, 600, HEAD, INK); fit(c, t('load.binHint'), w / 2, h * 0.76, w - 30, 30, 500, MONO, '#3a2c18');
    });
  }

  // ---------- the practice target ----------
  paintTarget() {
    const l = this.last;
    this.boards.target.paint(JSON.stringify([l, t('load.dummy')]), (c, w, h) => {
      c.fillStyle = LCD_BG; c.fillRect(0, 0, w, h); c.textAlign = 'center';
      fit(c, l ? itemName(ITEMS[l.i]) : t('load.dummy').toUpperCase(), w / 2, h * 0.26, w - 40, 46, 500, l ? MONO : HEAD, l ? LCD_DIM : YELLOW);
      fit(c, l ? t(l.th ? 'stat.throw' : 'stat.hit', { n: l.n }) + (l.hd ? ' · ' + t('load.head') : '') : t('load.dummyHint'), w / 2, h * 0.68, w - 40, l ? 84 : 36, 700, MONO, l ? LCD : LCD_DIM);
    });
  }
  // m: {i, n, hd, th} from the host; from: who did it (for the side it leans to)
  hit(m, from) {
    if (!this.root) return;
    const T = this.target, [fx, fz] = rot(T.dir, 0, 1), side = from && (from.pos.x - T.x) * fx + (from.pos.z - T.z) * fz < 0 ? -1 : 1;
    this.leanV -= side * Math.min(5, 1.2 + m.n * 0.16) * (SET.reduceMotion ? 0.3 : 1);
    this.last = { i: m.i, n: m.n, hd: m.hd, th: m.th }; this.paintTarget();
    this.numbers.add(m.n, T.x + (Math.random() - 0.5) * 0.2, m.hd ? 1.8 : 1.3, T.z + (Math.random() - 0.5) * 0.3, !!m.hd);
  }
  update(dt) {
    if (!this.root) return;
    // the target swings back on its stand
    for (let left = Math.min(dt, 0.1); left > 1e-4; left -= 0.01) { const h = Math.min(0.01, left); this.leanV += (-150 * this.lean - 7 * this.leanV) * h; this.lean += this.leanV * h; }
    this.lean = Math.max(-0.5, Math.min(0.5, this.lean)); this.tilt.rotation.x = this.lean;
    this.numbers.update(dt);
  }
}
