// The money corner and the way out (design 28): the till's lit display, the signs over the till, the backroom door and
// the storage, the sign over the front door that says who the team waits for, the front door that slides open when
// everybody leaves, and the team's things standing in the storage cabinets. Only shown: the rules are in session.js.
import * as THREE from 'three';
import { ITEMS } from '../data/items.js';
import { dimsOf } from '../data/shapes.js';
import { extents } from '../gen/pile.js';
import { rot } from '../gen/generate.js';
import { CEILING, STORE } from '../config.js';
import { SET } from '../core/settings.js';
import { t, money } from '../core/i18n.js';
import { oriQuat } from './stockview.js';

const Y = new THREE.Vector3(0, 1, 0);
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
export const HEAD = 'Oswald, Arial Narrow, sans-serif', MONO = '"IBM Plex Mono", Consolas, monospace';
export const LCD = '#B8F25A', LCD_DIM = '#6f8a5a', LCD_BG = '#0E140C', RED = '#ff6a55';

// text that gets smaller until it fits
export function fit(c, text, x, y, maxW, px, weight, family, color) {
  c.fillStyle = color;
  do { c.font = `${weight} ${px}px ${family}`; } while (c.measureText(text).width > maxW && --px > 12);
  c.fillText(text, x, y);
}

// a flat sign: a picture that is drawn again only when what it says changes
export class Board {
  constructor(w, h, px) {
    this.cv = document.createElement('canvas'); this.cv.width = px; this.cv.height = Math.round(px * h / w);
    this.tex = new THREE.CanvasTexture(this.cv); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    this.mat = new THREE.MeshBasicMaterial({ map: this.tex, toneMapped: false });
    this.geo = new THREE.PlaneGeometry(w, h);
    this.key = null;
  }
  mesh() { return new THREE.Mesh(this.geo, this.mat); }
  paint(key, draw) {
    if (key === this.key) return;
    this.key = key;
    const c = this.cv.getContext('2d');
    c.textBaseline = 'middle';
    draw(c, this.cv.width, this.cv.height);
    this.tex.needsUpdate = true;
  }
  dispose() { this.tex.dispose(); this.mat.dispose(); this.geo.dispose(); }
}

// ---------- things in the cabinet ----------
// one place in the cabinet (fixtures2.py cabinet: 0.956 m wide inside, boards at these heights, top row first)
const SPOT = { w: 0.225, h: 0.56, d: 0.53, step: 0.239, front: 0.06 };
const BOARDS = [1.3805, 0.7305, 0.0805];
// how a thing stands on its place: upright if it fits, else turned or lying, and smaller only when nothing else helps
export function shelfPose(dims, spot = SPOT) {
  let best = null;
  for (const o of [0, 1, 2, 3]) {
    const e = extents(dims, o), s = Math.min(1, spot.w / e[0], spot.h / e[1], spot.d / e[2]);
    if (!best || s > best.s * 1.02) best = { o, s, e };
  }
  return best;
}

export class Counter {
  constructor(scene, pool) {
    this.scene = scene; this.pool = pool;
    this.root = null; this.boards = {}; this.items = new Map();     // place -> {h, key}
    this.cabs = []; this.front = null; this.tillAt = null; this.doorAt = null;
    this.till = { cart: 0, n: 0, team: 0, wallet: 0 }; this.flashText = null; this.flashT = 0;
    this.open = 0; this.wantOpen = false;
  }
  build(shop, L) {
    this.drop();
    const root = this.root = new THREE.Group(); root.name = 'counter';
    const board = (name, w, h, px) => (this.boards[name] = new Board(w, h, px));
    const dark = this.dark = new THREE.MeshStandardMaterial({ color: 0x1c1e20, roughness: 0.5 });
    this.boxes = [];
    const box = (w, h, d, x, y, z, yaw = 0) => { const g = new THREE.BoxGeometry(w, h, d), m = new THREE.Mesh(g, dark); m.position.set(x, y, z); m.rotation.y = yaw; this.boxes.push(g); root.add(m); return m; };
    // a sign on a wall, facing (nx, nz): a dark box with the picture on it
    const onWall = (b, x, y, z, nx, nz) => {
      const yaw = Math.atan2(nx, nz), { width: w, height: h } = b.geo.parameters, m = b.mesh();
      box(w + 0.05, h + 0.05, 0.05, x + nx * 0.1, y, z + nz * 0.1, yaw);
      m.position.set(x + nx * 0.1265, y, z + nz * 0.1265); m.rotation.y = yaw;
      root.add(m);
    };

    const till = L.fixtures.find(f => f.kind === 'till');
    this.tillAt = till ? new THREE.Vector3(till.cx, 1.2, till.cz) : null;
    if (till) {
      // on the display of the register model (fixtures.py till: tilted back, 31 x 20 cm)
      const b = board('till', 0.312, 0.202, 512), m = b.mesh(), g = b.geo;
      g.translate(0, 0, 0.0145); g.rotateX(-0.2); g.translate(-0.04, 1.225, -0.082);
      m.rotation.y = till.dir * Math.PI / 2; m.position.set(till.cx, 0, till.cz);
      root.add(m);
      // the hanging sign, readable from the shop and from behind the counter
      const s = board('tillSign', 1.3, 0.34, 512), yaw = till.dir * Math.PI / 2, [fx, fz] = rot(till.dir, 0, 1), y = 2.62;
      box(1.34, 0.38, 0.03, till.cx, y, till.cz, yaw);
      for (const k of [1, -1]) { const p = s.mesh(); p.position.set(till.cx + fx * 0.0165 * k, y, till.cz + fz * 0.0165 * k); p.rotation.y = yaw + (k < 0 ? Math.PI : 0); root.add(p); }
      for (const k of [-0.55, 0.55]) { const [ox, oz] = rot(till.dir, k, 0), top = y + 0.19; box(0.01, CEILING - top, 0.01, till.cx + ox, (CEILING + top) / 2, till.cz + oz); }
      s.paint('till', (c, w, h) => { c.fillStyle = '#1f7a33'; c.fillRect(0, 0, w, h); c.textAlign = 'center'; fit(c, t('till.name').toUpperCase(), w / 2, h / 2 + 4, w - 40, 92, 600, HEAD, '#F4F1EA'); });
    }
    const back = L.doors.find(d => d.kind === 'backroom');
    if (back) {
      const v = back.axis === 'v', first = v ? L.letter[back.from * L.w + back.line] : L.letter[back.line * L.w + back.from], n = first === 'Z' ? -1 : 1;
      const s = board('backSign', 0.9, 0.24, 384);
      s.paint('store', (c, w, h) => { c.fillStyle = '#3A2E24'; c.fillRect(0, 0, w, h); c.textAlign = 'center'; fit(c, t('store.name').toUpperCase(), w / 2, h / 2 + 3, w - 30, 62, 600, HEAD, '#FFD21F'); });
      onWall(s, back.x, 2.4, back.z, v ? n : 0, v ? 0 : n);
    }
    // the storage: two cabinets side by side, the left one (as you look at it) first
    this.cabs = L.fixtures.filter(f => f.kind === 'cabinet');
    if (this.cabs.length === 2 && this.cabs[0].dir === this.cabs[1].dir) {
      const [ax, az] = rot(this.cabs[0].dir, 1, 0), at = f => f.cx * ax + f.cz * az;
      this.cabs.sort((a, b) => at(a) - at(b));
    }
    if (this.cabs.length) {
      const f = this.cabs[0], x = this.cabs.reduce((a, c) => a + c.cx, 0) / this.cabs.length, z = this.cabs.reduce((a, c) => a + c.cz, 0) / this.cabs.length;
      const [fx, fz] = rot(f.dir, 0, 1);
      onWall(board('count', 1.1, 0.24, 512), x - fx * 0.575, 2.24, z - fz * 0.575, fx, fz);      // the back of a cabinet touches the wall's surface
    }
    const d = L.spawn.door;                        // the street has no way out
    this.doorAt = d ? new THREE.Vector3(d.x, 1.2, d.z) : null;
    if (d) onWall(board('door', 1.5, 0.42, 768), d.x, 2.8, d.z, d.nx, d.nz);
    this.front = shop.front || null;
    this.open = 0; this.wantOpen = false; this.flashText = null;
    this.scene.add(root);
    this.drawTill(); this.setDoor({}); this.setStore([]);
  }
  drop() {
    for (const it of this.items.values()) this.pool.remove(it.h);
    this.items.clear();
    if (!this.root) return;
    this.scene.remove(this.root);
    for (const b of Object.values(this.boards)) b.dispose();
    for (const g of this.boxes) g.dispose();
    this.dark.dispose();
    this.boards = {}; this.root = null;
  }

  // ---------- the till ----------
  // info: { cart, n, team, wallet }  your unpaid total and number of things, the whole team's, the money
  setTill(info) { this.till = info; this.drawTill(); }
  flash(text, bad = false) { this.flashText = { text, bad }; this.flashT = 3; this.drawTill(); }
  drawTill() {
    const b = this.boards.till;
    if (!b) return;
    const i = this.till, f = this.flashText;
    b.paint(JSON.stringify([i, f]), (c, w, h) => {
      c.fillStyle = LCD_BG; c.fillRect(0, 0, w, h);
      if (f) {
        const lines = f.text.split('\n'); c.textAlign = 'center';
        lines.forEach((s, k) => fit(c, s, w / 2, h / 2 + (k - (lines.length - 1) / 2) * 84, w - 36, 68, 700, MONO, f.bad ? RED : LCD));
        return;
      }
      c.textAlign = 'left'; fit(c, i.n ? t('till.yours', { n: i.n }) : t('till.hello'), 20, 40, w - 40, 32, 500, MONO, LCD_DIM);
      c.textAlign = 'right'; fit(c, money(i.cart), w - 20, 126, w - 40, 104, 700, MONO, i.cart > i.wallet ? RED : LCD);
      c.strokeStyle = LCD_DIM; c.lineWidth = 2; c.setLineDash([8, 8]); c.beginPath(); c.moveTo(20, 198); c.lineTo(w - 20, 198); c.stroke(); c.setLineDash([]);
      [[t('till.team'), i.team], [t('hud.wallet'), i.wallet]].forEach(([s, v], k) => {
        c.textAlign = 'left'; fit(c, s, 20, 232 + k * 52, w * 0.5, 34, 500, MONO, LCD_DIM);
        c.textAlign = 'right'; fit(c, money(v), w - 20, 232 + k * 52, w * 0.46, 40, 700, MONO, LCD);
      });
    });
  }

  // ---------- the way out ----------
  // info: { out: how many want to go, all: how many there are, names: who is missing }
  setDoor({ out = 0, all = 1, names = '' }) {
    this.boards.door?.paint(JSON.stringify([out, all, names]), (c, w, h) => {
      c.fillStyle = out ? LCD_BG : '#1f7a33'; c.fillRect(0, 0, w, h);
      c.textAlign = 'center';
      fit(c, (out ? t('door.count', { n: out, all }) : t('door.sign')).toUpperCase(), w / 2, h * 0.34, w - 40, 84, 600, HEAD, out ? LCD : '#F4F1EA');
      fit(c, out ? t('door.wait', { names }) : t('door.hint'), w / 2, h * 0.76, w - 40, 44, 500, MONO, out ? LCD : '#cfe8d4');
    });
  }
  openDoor(v) { this.wantOpen = v; }

  // ---------- the storage ----------
  setStore(list) {
    for (const [k, it] of [...this.items]) {
      const x = list[k];
      if (!x || it.key !== x.u + ':' + (x.st || 0)) { this.pool.remove(it.h); this.items.delete(k); }
    }
    let n = 0;
    for (let k = 0; k < STORE.places; k++) {
      const x = list[k];
      if (!x) continue;
      n++;
      const col = k % STORE.cols, half = STORE.cols / 2, f = this.cabs[Math.floor(col / half)];
      if (!f || this.items.has(k)) continue;
      const h = this.pool.add(x.i, x.st), ps = shelfPose(dimsOf(ITEMS[x.i], x.st)), sx = f.sx || 1;
      const [ox, oz] = rot(f.dir, (col % half - (half - 1) / 2) * SPOT.step * sx, SPOT.front - ps.e[2] * ps.s / 2);
      _q.setFromAxisAngle(Y, f.dir * Math.PI / 2).multiply(oriQuat(ps.o, _q2));
      this.pool.set(h, _p.set(f.cx + ox, BOARDS[Math.floor(k / STORE.cols)] + ps.e[1] * ps.s / 2 + 0.001, f.cz + oz), _q, ps.s);
      this.items.set(k, { h, key: x.u + ':' + (x.st || 0) });
    }
    this.boards.count?.paint(String(n), (c, w, h) => {
      c.fillStyle = LCD_BG; c.fillRect(0, 0, w, h); c.textAlign = 'center';
      fit(c, `${t('store.name').toUpperCase()}  ${n}/${STORE.places}`, w / 2, h / 2 + 3, w - 30, 66, 700, MONO, n >= STORE.places ? RED : LCD);
    });
  }

  update(dt) {
    if (this.flashText && (this.flashT -= dt) <= 0) { this.flashText = null; this.drawTill(); }
    const goal = this.wantOpen ? 1 : 0;
    if (!this.front || Math.abs(goal - this.open) < 1e-3) return;
    this.open = SET.reduceMotion ? goal : this.open + Math.max(-dt / 0.8, Math.min(dt / 0.8, goal - this.open));
    const e = this.open * this.open * (3 - 2 * this.open), { leaves, ax, az, slide } = this.front;
    for (const l of leaves) l.o.position.set(l.x + ax * l.s * slide * e, 0, l.z + az * l.s * slide * e);
  }
}
