// The backroom's machines (design 29): the rack of material bins over the workbench, the pipes that join it with the
// deconstructor and the storage cabinets, the signs that say what the machines do, the thing that goes down the hopper
// with sparks and noise, and the thing that grows on the bench. Only shown: the rules are in session.js.
import * as THREE from 'three';
import { ITEMS, ITEM } from '../data/items.js';
import { massOf } from '../data/models.js';
import { dimsOf } from '../data/shapes.js';
import { rot } from '../gen/generate.js';
import { SET } from '../core/settings.js';
import { t, itemName } from '../core/i18n.js';
import { MATERIALS, MATS, BIN, RECIPES, yieldOf, deconKind } from '../game/craft.js';
import { recipeName } from '../ui/bench.js';
import { Board, fit, HEAD, MONO, LCD, LCD_DIM, LCD_BG } from './counter.js';

const Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), UP = Y;
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const PIPE = 0.045;
// the noise of each way to take a thing apart: seconds between two sounds, seconds between two puffs of dust or sparks
const NOISE = { press: [0.6, 0.6], saw: [0.42, 0.12], grind: [0.42, 0.08] };

export class Backroom {
  constructor(scene, pool, fx) {
    this.scene = scene; this.pool = pool; this.fx = fx;
    this.root = null; this.boards = {}; this.trash = [];
    this.eat = null; this.made = null;            // things shown in the hopper and on the bench: {h, key, s, y}
    this.said = { decon: null, bench: null };     // the last result, for a few seconds: {text, t}
    this.noise = { decon: [0, 0], bench: [0, 0] };
    this.decon = null; this.bench = null;
  }
  // a point of a fixture (its own axes: x right, z to the front) in the world
  at(f, x, y, z, out = new THREE.Vector3()) { const [ox, oz] = rot(f.dir, x * (f.sx || 1), z); return out.set(f.cx + ox, y, f.cz + oz); }
  build(L, bins) {
    this.drop();
    const root = this.root = new THREE.Group(); root.name = 'backroom';
    const own = x => { this.trash.push(x); return x; };
    const dark = own(new THREE.MeshStandardMaterial({ color: 0x1c1e20, roughness: 0.5 })), tin = own(new THREE.MeshStandardMaterial({ color: 0x9aa3a9, roughness: 0.35, metalness: 0.7 }));
    this.decon = L.fixtures.find(f => f.kind === 'decon') || null; this.bench = L.fixtures.find(f => f.kind === 'workbench') || null;
    // a sign over a machine: a dark box on the wall with the picture on it. d = how far it sticks out
    const sign = (name, f, x, y, w, h, d, px) => {
      const s = f.sx || 1, b = this.boards[name] = new Board(w * s, h, px), m = b.mesh(), back = new THREE.Mesh(own(new THREE.BoxGeometry(w * s + 0.03, h + 0.03, d)), dark);
      m.rotation.y = back.rotation.y = f.dir * Math.PI / 2;
      this.at(f, x, y, -0.5 + d / 2, back.position); this.at(f, x, y, -0.5 + d + 0.0015, m.position);
      root.add(back, m);
    };
    if (this.decon) {
      sign('decon', this.decon, -0.07, 1.86, 0.72, 0.34, 0.05, 512);
      this.lamps = [[0.28, 0x35ff6a], [0.36, 0xff3b30]].map(([x, color]) => {
        const m = new THREE.Mesh(own(new THREE.CircleGeometry(0.0135, 14)), own(new THREE.MeshBasicMaterial({ color, toneMapped: false })));
        m.rotation.y = this.decon.dir * Math.PI / 2; this.at(this.decon, x, 0.74, 0.2465, m.position); m.visible = false; root.add(m); return m;
      });
    }
    if (this.bench) {
      sign('bench', this.bench, 0, 2.02, 0.96, 0.17, 0.05, 640);
      sign('bins', this.bench, 0, 2.42, 0.96, 0.56, 0.17, 960);
    }
    // the pipes: up to the ceiling, along the walls and down again
    const pipe = (a, b) => {
      const d = b.clone().sub(a), len = d.length();
      if (len < 0.01) return;
      const m = new THREE.Mesh(own(new THREE.CylinderGeometry(PIPE, PIPE, len, 12)), tin);
      m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(UP, d.normalize()); root.add(m);
    };
    const knee = own(new THREE.SphereGeometry(PIPE * 1.25, 12, 8)), joint = p => { const m = new THREE.Mesh(knee, tin); m.position.copy(p); root.add(m); };
    const join = (fa, a, fb, b, top) => {
      const a2 = a.clone().setY(top), b2 = b.clone().setY(top), c = fa.dir % 2 === 0 ? new THREE.Vector3(b.x, top, a.z) : new THREE.Vector3(a.x, top, b.z);
      pipe(a, a2); pipe(a2, c); pipe(c, b2); pipe(b2, b);
      for (const p of [a2, c, b2]) joint(p);
    };
    const cab = L.fixtures.filter(f => f.kind === 'cabinet');
    if (this.decon && this.bench) join(this.decon, this.at(this.decon, 0.38, 0.88, -0.42), this.bench, this.at(this.bench, 0.3, 2.7, -0.42), 3.22);
    if (this.bench && cab.length) {
      // the outer side of the cabinet that is the last one of the pair: the sign with the count hangs in the middle
      const f = cab[0], g = cab[1], away = g && g.dir === f.dir ? Math.sign(rot(f.dir, 1, 0)[0] * (f.cx - g.cx) + rot(f.dir, 1, 0)[1] * (f.cz - g.cz)) || 1 : 1;
      join(this.bench, this.at(this.bench, -0.3, 2.7, -0.42), f, this.at(f, 0.36 * away, 1.99, -0.4), 3.09);
    }
    this.scene.add(root);
    this.setBins(bins); this.paint({ decon: null, bench: null });
  }
  drop() {
    this.clearShown();
    if (!this.root) return;
    this.scene.remove(this.root);
    for (const b of Object.values(this.boards)) b.dispose();
    for (const x of this.trash) x.dispose();
    this.trash.length = 0; this.boards = {}; this.root = null; this.lamps = null;
    this.said.decon = this.said.bench = null;
  }
  clearShown() { for (const k of ['eat', 'made']) if (this[k]) { this.pool.remove(this[k].h); this[k] = null; } }

  // eleven bins in two rows, each with a window that shows how full it is
  setBins(bins) {
    this.boards.bins?.paint(JSON.stringify([bins, t('mat.wood')]), (c, W, H) => {
      c.fillStyle = '#2b3034'; c.fillRect(0, 0, W, H);
      const cw = W / 6, ch = H / 2;
      MATS.forEach((m, k) => {
        const x = (k % 6) * cw, y = Math.floor(k / 6) * ch, n = bins?.[m] || 0, wy = y + ch * 0.1, wh = ch * 0.5, fill = n ? Math.max(0.08, Math.sqrt(n / BIN)) : 0;
        c.fillStyle = '#4a5258'; c.fillRect(x + 5, y + 5, cw - 10, ch - 10);
        c.fillStyle = '#121416'; c.fillRect(x + 14, wy, cw - 28, wh);
        c.fillStyle = MATERIALS[m]; c.fillRect(x + 14, wy + wh * (1 - fill), cw - 28, wh * fill);
        c.fillStyle = '#F4F1EA'; c.fillRect(x + 10, y + ch * 0.66, cw - 20, ch * 0.25);
        c.textAlign = 'center'; fit(c, t('mat.' + m).toUpperCase(), x + cw / 2, y + ch * 0.79, cw - 28, 30, 600, HEAD, '#141414');
        c.lineWidth = 8; c.lineJoin = 'round'; c.strokeStyle = '#121416'; c.font = `700 60px ${MONO}`; c.strokeText(String(n), x + cw / 2, wy + wh / 2 + 2);
        c.fillStyle = n >= BIN ? '#FFD21F' : n ? '#F4F1EA' : '#6b7278'; c.fillText(String(n), x + cw / 2, wy + wh / 2 + 2);
      });
      c.fillStyle = '#33393e'; c.fillRect(5 * cw + 5, ch + 5, cw - 10, ch - 10);
    });
  }
  // a machine has finished: its sign says what came out, and it falls out of the chute
  done(k, text, colors) {
    this.said[k] = { text, t: 5 };
    const f = this[k];
    if (!f || !this.root) return;
    const p = k === 'decon' ? this.at(f, 0, 0.42, 0.26) : this.at(f, 0, 1, -0.1);
    const n = new THREE.Vector3(...(k === 'decon' ? [rot(f.dir, 0, 1)[0], 0.4, rot(f.dir, 0, 1)[1]] : [0, 1, 0])).normalize();
    for (const c of colors) this.fx.splash(p, n, c, SET.reduceMotion ? 2 : 6, 0.5);
    this.fx.sound(p, 'beep', 0.5, 1.2);
  }
  paint(jobs) {
    const bar = (c, x, y, w, h, k) => { c.strokeStyle = LCD_DIM; c.lineWidth = 3; c.strokeRect(x, y, w, h); c.fillStyle = LCD; c.fillRect(x + 5, y + 5, (w - 10) * k, h - 10); };
    const step = j => (j ? Math.round(j.t / j.d * 25) / 25 : 0);
    const a = jobs.decon, b = jobs.bench, sa = this.said.decon?.text || '', sb = this.said.bench?.text || '';
    this.boards.decon?.paint(JSON.stringify([a?.i, step(a), sa, t('decon.title')]), (c, W, H) => {
      c.fillStyle = LCD_BG; c.fillRect(0, 0, W, H); c.textAlign = 'center';
      fit(c, t('decon.title').toUpperCase(), W / 2, H * 0.22, W - 30, 54, 600, HEAD, '#FFD21F');
      fit(c, a ? itemName(ITEMS[a.i]) : sa || t('decon.idle'), W / 2, H * 0.54, W - 30, a || sa ? 40 : 34, 500, MONO, a || sa ? LCD : LCD_DIM);
      if (a) bar(c, 30, H * 0.74, W - 60, H * 0.15, step(a));
    });
    this.boards.bench?.paint(JSON.stringify([b?.r, step(b), sb, t('bench.title')]), (c, W, H) => {
      c.fillStyle = LCD_BG; c.fillRect(0, 0, W, H); c.textAlign = 'center';
      fit(c, b ? recipeName(RECIPES[b.r]) : sb || t('bench.title').toUpperCase(), W / 2, b ? H * 0.36 : H / 2 + 2, W - 30, b ? 48 : 60, 600, HEAD, b || sb ? LCD : '#FFD21F');
      if (b) bar(c, 30, H * 0.7, W - 60, H * 0.2, step(b));
    });
  }

  // jobs: session.jobs
  update(dt, jobs) {
    if (!this.root) return;
    for (const k of ['decon', 'bench']) if (this.said[k] && ((this.said[k].t -= dt) <= 0 || jobs[k])) this.said[k] = null;
    this.paint(jobs);
    if (this.decon) this.runDecon(dt, jobs.decon);
    if (this.bench) this.runBench(dt, jobs.bench);
  }
  every(k, i, dt, sec) { const n = this.noise[k]; n[i] -= dt; if (n[i] > 0) return false; n[i] = sec; return true; }
  runDecon(dt, j) {
    const f = this.decon, key = j ? j.i + ':' + (j.st || 0) + ':' + j.p : '';
    if (this.eat && (this.eat.key !== key || j.t < this.eat.t - 0.5)) { this.pool.remove(this.eat.h); this.eat = null; }       // done, or the next thing already
    if (this.lamps) { this.lamps[0].visible = !j; this.lamps[1].visible = !!j && (SET.reduceMotion || j.t % 0.6 < 0.4); }
    if (!j) { this.noise.decon[0] = this.noise.decon[1] = 0; return; }
    const it = ITEMS[j.i], d = dimsOf(it, j.st), k = j.t / j.d;
    if (!this.eat) this.eat = { h: this.pool.add(j.i, j.st), key, s: Math.min(1, 0.36 / Math.max(d[0], d[2]), 0.6 / d[1]) };
    this.eat.t = j.t;
    // the thing sinks into the hopper, shaking, and gets smaller where the rollers have it
    const s = this.eat.s * (1 - 0.55 * k), calm = SET.reduceMotion, shake = calm ? 0 : 0.006;
    this.at(f, -0.04 + Math.sin(j.t * 61) * shake, 1.2 - k * 0.34 + d[1] * s * 0.5 * (1 - k), -0.12 + Math.sin(j.t * 47) * shake, _p);
    _q.setFromAxisAngle(Y, f.dir * Math.PI / 2).multiply(_q2.setFromAxisAngle(Z, calm ? 0 : Math.sin(j.t * 9) * 0.12));
    this.pool.set(this.eat.h, _p, _q, k > 0.97 ? 0.001 : s);
    const kind = deconKind(massOf(it, j.st)), [snd, puff] = NOISE[kind], at = this.at(f, -0.04, 1.2, -0.12, _p);
    if (this.every('decon', 0, dt, snd)) this.fx.sound(at, kind, 0.5);
    if (this.every('decon', 1, dt, puff * (calm ? 4 : 1))) {
      const c = MATERIALS[Object.keys(yieldOf(j))[0]] || '#cccccc';
      if (kind === 'press') this.fx.puff(at, UP, '#d8dade', 0.7);
      else this.fx.splash(at, UP, kind === 'grind' ? '#ffc247' : c, 2, kind === 'grind' ? 1.1 : 0.7);
    }
  }
  runBench(dt, j) {
    const f = this.bench, r = j ? RECIPES[j.r] : null, key = r ? r.id : '';
    if (this.made && this.made.key !== key) { this.pool.remove(this.made.h); this.made = null; }
    if (!j) { this.noise.bench[0] = this.noise.bench[1] = 0; return; }
    if (r.item) {
      const it = ITEM[r.item], d = dimsOf(it, 0), lie = d[1] > 1.6 * d[0], s = 0.25 + 0.75 * j.t / j.d;
      if (!this.made) this.made = { h: this.pool.add(it.idx, 0), key };
      this.at(f, -0.06, 0.922 + (lie ? d[0] : d[1]) * s / 2, -0.1, _p);
      _q.setFromAxisAngle(Y, f.dir * Math.PI / 2);
      if (lie) _q.multiply(_q2.setFromAxisAngle(Z, Math.PI / 2));
      this.pool.set(this.made.h, _p, _q, s);
    }
    const at = this.at(f, -0.06, 0.95, -0.1, _p);
    if (this.every('bench', 0, dt, 0.45)) this.fx.sound(at, 'thud', 0.4, 1.7);
    if (this.every('bench', 1, dt, SET.reduceMotion ? 2 : 0.45)) this.fx.splash(at, UP, MATERIALS[Object.keys(r.need)[0]], 2, 0.5);
  }
}
