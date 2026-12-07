// Bunker 1 controls (Build B): the firing console on the desk, the ordnance computer, the wall monitor,
// the supply crate and the rocket rack. This file only builds and animates them, finds the one under the
// crosshair and moves the camera to a station; main.js decides what every control does.
//
// Bunker room (base.js): x -6..6, z -3.5..3.5, floor y 0.04, ceiling 2.8; the desk runs along the front
// wall (z -3.5..-2.85, top y 1.02) under the viewing slit; the door is in the back wall (z 3.5).
import * as THREE from 'three';
import { COLLIDERS } from './base.js';

export const REACH = 2.7;                 // how far a control can be clicked from (m)
const HAS_DOM = typeof document !== 'undefined' && !!document.createElement;
const STENCIL = '"Black Ops One", Impact, sans-serif';
const MONO = '"Share Tech Mono", ui-monospace, monospace';
const COND = '"Saira Condensed", "Arial Narrow", sans-serif';

// the console plate: W x D metres, tilted toward the operator
const W = 2.7, D = 0.56, TILT = 0.6;
// station camera poses: where the camera goes and what it looks at
export const VIEWS = {
  pc: { pos: [-5.02, 1.17, 1.3], at: [-5.75, 1.15, 1.3] },
  rack: { pos: [2.1, 1.45, 0.4], at: [5.7, 1.3, 0.4] },
  crate: { pos: [4.6, 2.3, 1.85], at: [4.45, 0.1, 2.58] },   // looking down into the open crate (it sits right of centre)
};

function canvasTex(w, h) {
  if (!HAS_DOM) return { c: null, g: null, t: null };
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return { c, g: c.getContext('2d'), t };
}
const std = (color, rough = 0.7, metal = 0.2, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });
function box(parent, w, h, d, x, y, z, mat) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
// a screen: an emissive canvas, readable in the dark bunker
function screen(cv, w, h) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: cv.t, color: cv.t ? 0xffffff : 0x223322, toneMapped: false }));
  return m;
}

export class Bunker {
  // defs: the console buttons [{ id, label, x, z, r, color, big, hold }] (x, z on the plate, metres)
  constructor(scene, defs) {
    this.group = new THREE.Group();
    this.group.name = 'bunker-controls';
    scene.add(this.group);
    this.targets = [];          // { id, kind: 'button' | 'pc' | 'rack' | 'crate' | 'monitor', obj, ... }
    this.buttons = new Map();
    this.ray = new THREE.Raycaster();
    this.ray.far = REACH;
    this.blend = 0; this.want = 0;
    this.viewPos = new THREE.Vector3(); this.viewQuat = new THREE.Quaternion();
    this.subs = {}; this.panelDirty = true;
    this.buildConsole(defs);
    this.buildPC();
    this.buildMonitor();
    this.buildRack();
    this.buildCrate();
    // they are solid
    COLLIDERS.push({ x0: 5.25, x1: 6, z0: -2.1, z1: 2.5, h: 2.5 });       // rack
    COLLIDERS.push({ x0: 3.72, x1: 4.88, z0: 2.24, z1: 2.86, h: 0.75 });  // crate
    COLLIDERS.push({ x0: -6, x1: -5.12, z0: 0.32, z1: 2.28, h: 0.82 });   // computer desk
  }

  // ---------- the firing console ----------
  buildConsole(defs) {
    const plate = this.plate = new THREE.Group();
    plate.position.set(0, 1.17, -3.13);
    plate.rotation.x = TILT;
    this.group.add(plate);
    const dark = std(0x24271c, 0.6, 0.5);
    box(plate, W + 0.08, 0.07, D + 0.08, 0, -0.04, 0, dark);                     // the housing
    box(this.group, W + 0.08, 0.32, 0.07, 0, 1.17, -3.36, dark);                  // riser at the back
    for (const s of [-1, 1]) box(this.group, 0.05, 0.3, 0.46, s * (W / 2 + 0.02), 1.15, -3.14, dark);
    // label face: one canvas for all the engraving
    this.face = canvasTex(1024, 212);
    const fm = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({
      map: this.face.t, color: this.face.t ? 0xffffff : 0x3c4129, roughness: 0.8, metalness: 0.1,
      emissive: 0xffffff, emissiveMap: this.face.t, emissiveIntensity: this.face.t ? 0.55 : 0 }));
    fm.rotation.x = -Math.PI / 2;
    fm.position.y = 0.0;
    fm.receiveShadow = true;
    plate.add(fm);
    this.defs = defs;
    for (const d of defs) {
      const r = d.r || 0.042;
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.45, r * 1.55, 0.016, 24), d.big ? std(0xd8a21c, 0.6, 0.3) : std(0x15160f, 0.5, 0.6));
      collar.position.set(d.x, 0.008, d.z);
      plate.add(collar);
      const mat = std(d.color, 0.45, 0.1, { emissive: d.color, emissiveIntensity: 0.15 });
      let cap, rest;
      if (d.big) {
        // the big red one: a hazard-yellow pedestal, a chrome ring and a mushroom cap
        const ped = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.7, r * 1.95, 0.03, 8), std(0xd8a21c, 0.55, 0.35));
        ped.position.set(d.x, 0.015, d.z);
        ped.castShadow = ped.receiveShadow = true;
        plate.add(ped);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 1.2, 0.007, 8, 32), std(0xc9ccd2, 0.25, 0.9));
        ring.rotation.x = Math.PI / 2;
        ring.position.set(d.x, 0.032, d.z);
        plate.add(ring);
        const prof = [[0, 0.056], [0.6, 0.053], [0.92, 0.045], [1.06, 0.032], [1.08, 0.02], [0.78, 0.014], [0.72, 0]].map(([x, y]) => new THREE.Vector2(x * r, y));
        cap = new THREE.Mesh(new THREE.LatheGeometry(prof, 32), mat);
        rest = 0.03;
      } else {
        cap = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.04, 0.034, 24), mat);
        rest = 0.017 + 0.016;
      }
      cap.position.set(d.x, rest, d.z);
      cap.castShadow = true;
      plate.add(cap);
      const b = { id: d.id, kind: 'button', obj: cap, def: d, rest, travel: d.big ? 0.022 : 0.013, press: 0, held: false, lit: 0, blink: false, mat, base: d.color };
      // a red steel flip cover over the big one (open while you aim at it), and a warning beacon above it
      if (d.big) {
        const red = std(0x5e1a12, 0.45, 0.6), S = r * 3.3;
        const guard = new THREE.Group();
        guard.position.set(d.x, 0.1, d.z - S / 2);
        box(guard, S, 0.007, S, 0, 0, S / 2, red);                                    // the lid
        for (const k of [-1, 0, 1]) box(guard, S * 0.9, 0.009, 0.012, 0, 0.001, S / 2 + k * 0.035, std(0xd8a21c, 0.6, 0.3)); // hazard bars on it
        for (const s of [-1, 1]) box(guard, 0.006, 0.06, S, s * S / 2, -0.03, S / 2, red);  // its sides
        box(guard, S, 0.06, 0.006, 0, -0.03, S, red);                                 // the front skirt
        box(guard, r * 1.2, 0.012, 0.03, 0, -0.005, S + 0.018, std(0xc9ccd2, 0.25, 0.9)); // the finger tab
        const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, S, 10), std(0x8a8c90, 0.3, 0.9));
        hinge.rotation.z = Math.PI / 2;
        guard.add(hinge);
        plate.add(guard);
        b.guard = guard; b.guardT = 0;
        const bx = new THREE.Group();
        bx.position.set(d.x, 1.33, -3.36);
        this.group.add(bx);
        box(bx, 0.12, 0.03, 0.12, 0, 0.015, 0, std(0x15160f, 0.5, 0.6));
        b.beacon = new THREE.MeshStandardMaterial({ color: 0xff2a14, roughness: 0.2, transparent: true, opacity: 0.9, emissive: 0xff2a14, emissiveIntensity: 0.1 });
        const dome = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), b.beacon);
        dome.position.y = 0.03;
        bx.add(dome);
        for (let k = 0; k < 4; k++) {                                                 // the wire cage
          const w = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.003, 4, 16, Math.PI), std(0x2a2b24, 0.5, 0.7));
          w.position.y = 0.03; w.rotation.y = k * Math.PI / 4;
          bx.add(w);
        }
      }
      this.buttons.set(d.id, b);
      this.targets.push(b);
    }
  }
  // the dynamic text under a button (group letter, time scale, fuse...)
  setSub(id, text) { if (this.subs[id] !== text) { this.subs[id] = text; this.panelDirty = true; } }
  setLit(id, on, blink = false) { const b = this.buttons.get(id); if (b) { b.lit = on ? 1 : 0; b.blink = blink; } }
  drawPanel() {
    this.panelDirty = false;
    const { g, c, t } = this.face;
    if (!g) return;
    const PX = c.width / W, PZ = c.height / D;
    const X = (x) => (x + W / 2) * PX, Y = (z) => (z + D / 2) * PZ;
    g.fillStyle = '#3a3f28'; g.fillRect(0, 0, c.width, c.height);
    // brushed panel, screws, an engraved frame
    for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.025})`; g.fillRect(0, Math.random() * c.height, c.width, 1); }
    g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 3; g.strokeRect(8, 8, c.width - 16, c.height - 16);
    g.strokeStyle = 'rgba(217,199,161,.25)'; g.lineWidth = 1; g.strokeRect(11, 11, c.width - 22, c.height - 22);
    for (const [x, y] of [[20, 20], [c.width - 20, 20], [20, c.height - 20], [c.width - 20, c.height - 20]]) {
      g.fillStyle = '#1c1e14'; g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill();
      g.strokeStyle = '#7d7a62'; g.beginPath(); g.moveTo(x - 3, y); g.lineTo(x + 3, y); g.stroke();
    }
    g.fillStyle = 'rgba(239,232,216,.75)'; g.font = `15px ${STENCIL}`; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText('RANGE 7 · BUNKER 1 · FIRING CONSOLE', 30, 26);
    // section boxes
    const sect = (x0, x1, name) => {
      g.strokeStyle = 'rgba(217,199,161,.35)'; g.lineWidth = 1.5;
      g.strokeRect(X(x0), 42, X(x1) - X(x0), c.height - 58);
      g.fillStyle = '#3a3f28'; g.fillRect(X(x0) + 8, 36, g.measureText(name).width + 10, 12);
      g.fillStyle = 'rgba(217,199,161,.8)'; g.font = `11px ${MONO}`; g.fillText(name, X(x0) + 13, 42);
    };
    g.font = `11px ${MONO}`;
    sect(-1.32, -0.3, 'TIME');
    sect(-0.26, 0.42, 'RANGE');
    sect(0.46, 1.32, 'DETONATOR');
    // hazard stripes around the big button
    const fire = this.defs.find(d => d.big);
    if (fire) {
      const cx = X(fire.x), cy = Y(fire.z), R = (fire.r || 0.07) * 1.9 * PX;
      g.save(); g.beginPath(); g.arc(cx, cy, R, 0, 7); g.clip();
      for (let k = -12; k < 12; k++) { g.fillStyle = k % 2 ? '#d8a21c' : '#141410'; g.beginPath(); g.moveTo(cx + k * 12, cy - R); g.lineTo(cx + k * 12 + 12, cy - R); g.lineTo(cx + k * 12 - 2 * R + 12, cy + R); g.lineTo(cx + k * 12 - 2 * R, cy + R); g.fill(); }
      g.restore();
    }
    // a label under every button, and its live value
    g.textAlign = 'center';
    for (const d of this.defs) {
      const x = X(d.x), y = Y(d.z) + (d.r || 0.042) * 1.6 * PZ + 9;
      g.fillStyle = d.hold ? '#ff8a6a' : '#efe8d8';
      g.font = `${d.big ? 17 : 13}px ${STENCIL}`;
      g.fillText(d.label, x, y);
      const s = this.subs[d.id];
      if (s) {
        g.font = `12px ${MONO}`;
        const w = g.measureText(s).width + 10;
        g.fillStyle = '#10120b'; g.fillRect(x - w / 2, y + 9, w, 15);
        g.fillStyle = '#ffb000'; g.fillText(s, x, y + 17);
      }
    }
    if (t) t.needsUpdate = true;
  }

  // ---------- the ordnance computer (left wall) ----------
  buildPC() {
    const G = this.group;
    const wood = std(0x5d5340, 0.85, 0.05), steel = std(0x3b3e36, 0.5, 0.6), beige = std(0xbcb29a, 0.6, 0.1);
    box(G, 0.86, 0.04, 1.95, -5.56, 0.78, 1.3, wood);                            // desk
    for (const z of [0.4, 2.2]) for (const x of [-5.92, -5.2]) box(G, 0.05, 0.76, 0.05, x, 0.4, z, steel);
    box(G, 0.4, 0.42, 0.2, -5.6, 0.25, 0.72, beige);                              // tower under the desk
    box(G, 0.22, 0.05, 0.3, -5.75, 0.825, 1.3, beige);                            // monitor foot
    box(G, 0.06, 0.24, 0.06, -5.78, 0.95, 1.3, beige);
    box(G, 0.16, 0.56, 0.78, -5.8, 1.15, 1.3, beige);                             // the CRT body
    box(G, 0.3, 0.42, 0.56, -5.92, 1.14, 1.3, beige);
    box(G, 0.2, 0.025, 0.52, -5.38, 0.81, 1.3, beige);                            // keyboard
    box(G, 0.09, 0.02, 0.06, -5.36, 0.805, 1.75, std(0x2a2a26, 0.5, 0.2));        // mouse
    this.pcScreen = canvasTex(512, 360);
    const s = screen(this.pcScreen, 0.66, 0.46);
    s.position.set(-5.716, 1.16, 1.3);
    s.rotation.y = Math.PI / 2;
    G.add(s);
    this.targets.push({ id: 'pc', kind: 'pc', obj: s });
    this.pcT = 0;
  }
  drawPC(money, t) {
    const { g, c, t: tex } = this.pcScreen;
    if (!g) return;
    g.fillStyle = '#0b1a12'; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#1d3b26'; for (let y = 0; y < c.height; y += 3) g.fillRect(0, y, c.width, 1);
    g.fillStyle = '#7dff9a'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `44px ${STENCIL}`; g.fillText('RANGE-OS', c.width / 2, 92);
    g.font = `18px ${MONO}`; g.fillStyle = '#4fbf6a'; g.fillText('ORDNANCE REQUISITION TERMINAL', c.width / 2, 134);
    g.fillText('v7.2 · BUNKER 1', c.width / 2, 158);
    g.font = `22px ${MONO}`; g.fillStyle = '#7dff9a'; g.fillText(money, c.width / 2, 214);
    if (Math.floor(t * 1.6) % 2 === 0) { g.font = `24px ${STENCIL}`; g.fillText('▶ CLICK TO LOG IN', c.width / 2, 282); }
    g.strokeStyle = '#2f6b40'; g.lineWidth = 3; g.strokeRect(14, 14, c.width - 28, c.height - 28);
    tex.needsUpdate = true;
  }

  // ---------- the wall monitor (left wall, by the slit) ----------
  buildMonitor() {
    const G = this.group;
    box(G, 0.06, 0.86, 1.44, -5.96, 1.8, -1.9, std(0x1a1b17, 0.5, 0.5));
    for (const z of [-2.4, -1.4]) box(G, 0.1, 0.06, 0.06, -5.95, 2.27, z, std(0x3b3e36, 0.5, 0.6));
    this.mon = canvasTex(640, 360);
    const s = screen(this.mon, 1.34, 0.754);
    s.position.set(-5.925, 1.8, -1.9);
    s.rotation.y = Math.PI / 2;
    G.add(s);
    this.targets.push({ id: 'monitor', kind: 'monitor', obj: s });
  }
  // rows: [[label, value, cls]]; head: the title line; state: SAFE | ARMED | HOT ...
  drawMonitor(head, state, rows, foot) {
    const { g, c, t } = this.mon;
    if (!g) return;
    g.fillStyle = '#0d0f0a'; g.fillRect(0, 0, c.width, c.height);
    const hot = /HOT|LIVE|DANGER|LETHAL/.test(state), armed = /ARMED/.test(state);
    g.fillStyle = hot ? '#e53a24' : armed ? '#ffb000' : '#3fbf5f';
    g.fillRect(0, 0, c.width, 46);
    g.fillStyle = '#0d0f0a'; g.textBaseline = 'middle'; g.textAlign = 'left';
    g.font = `26px ${STENCIL}`; g.fillText(head, 18, 24);
    g.textAlign = 'right'; g.font = `20px ${STENCIL}`; g.fillText(state, c.width - 18, 24);
    g.textAlign = 'left';
    rows.forEach(([k, v, cls], i) => {
      const y = 78 + i * 34;
      g.fillStyle = 'rgba(239,232,216,.55)'; g.font = `19px ${COND}`; g.fillText(k.toUpperCase(), 22, y);
      g.textAlign = 'right'; g.font = `24px ${MONO}`;
      g.fillStyle = cls === 'bad' ? '#ff6a4a' : cls === 'warn' ? '#ffb000' : '#efe8d8';
      g.fillText(v, c.width - 22, y);
      g.textAlign = 'left';
      g.fillStyle = 'rgba(239,232,216,.07)'; g.fillRect(18, y + 16, c.width - 36, 1);
    });
    if (foot) { g.fillStyle = 'rgba(239,232,216,.45)'; g.font = `15px ${MONO}`; g.fillText(foot, 22, c.height - 18); }
    for (let y = 0; y < c.height; y += 4) { g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, y, c.width, 1); }
    t.needsUpdate = true;
  }

  // ---------- the rocket rack (right wall) ----------
  buildRack() {
    const G = this.group, steel = std(0x4a4e3c, 0.6, 0.6), olive = std(0x3f4428, 0.75, 0.3);
    for (const z of [-2.05, 2.45]) for (const x of [5.3, 5.95]) box(G, 0.06, 2.5, 0.06, x, 1.25, z, steel);
    this.levels = [0.42, 1.02, 1.62, 2.22];
    for (const y of this.levels) {
      box(G, 0.7, 0.04, 4.56, 5.62, y, 0.2, olive);
      for (const z of [-1.55, -0.55, 0.45, 1.45, 2.2]) box(G, 0.6, 0.05, 0.05, 5.62, y + 0.045, z, steel);   // cradles
    }
    box(G, 0.04, 2.3, 4.5, 5.97, 1.3, 0.2, std(0x2c2f22, 0.9, 0.1));            // back board
    const tube = new THREE.CylinderGeometry(0.075, 0.075, 0.52, 14);
    tube.rotateZ(Math.PI / 2);
    const nose = new THREE.ConeGeometry(0.075, 0.16, 14);
    nose.rotateZ(Math.PI / 2);                                                 // the tip points to -x (the room)
    const fin = new THREE.BoxGeometry(0.1, 0.2, 0.012);
    this.slots = [];
    for (let l = 0; l < 4; l++) for (let k = 0; k < 4; k++) {
      const z = -1.05 + k * 1.0, y = this.levels[l] + 0.13;
      const mat = std(0x5b6138, 0.55, 0.3, { emissive: 0xffb000, emissiveIntensity: 0 });
      const band = std(0xb3261e, 0.6, 0.2);
      const g = new THREE.Group();
      g.position.set(5.62, y, z);
      const body = new THREE.Mesh(tube, mat); body.castShadow = true; g.add(body);
      const tip = new THREE.Mesh(nose, band); tip.position.x = -0.34; g.add(tip);
      const f1 = new THREE.Mesh(fin, mat); f1.position.x = 0.22; g.add(f1);
      const f2 = new THREE.Mesh(fin, mat); f2.position.x = 0.22; f2.rotation.x = Math.PI / 2; g.add(f2);
      g.visible = false;
      G.add(g);
      this.slots.push({ g, mat, band, item: null, sel: false, pos: new THREE.Vector3(5.5, y, z) });
    }
    // one invisible box catches the crosshair for the whole rack
    const hit = new THREE.Mesh(new THREE.BoxGeometry(0.7, 2.4, 4.5), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.set(5.62, 1.3, 0.2);
    G.add(hit);
    this.targets.push({ id: 'rack', kind: 'rack', obj: hit });
  }
  // list: [{ item, n }] in order; fills the slots top shelf first
  setRack(list, colorOf) {
    let i = 0;
    for (const { item, n } of list) for (let k = 0; k < n && i < this.slots.length; k++, i++) {
      const s = this.slots[i];
      if (s.item !== item) s.sel = false;
      s.item = item;
      s.g.visible = true;
      s.band.color.set(colorOf(item));
      const big = Math.min(1.25, 0.75 + Math.log10(1 + item.yieldKg) * 0.08);
      s.g.scale.set(1, big, big);
    }
    for (; i < this.slots.length; i++) { const s = this.slots[i]; s.item = null; s.sel = false; s.g.visible = false; }
    this.paintRack();
  }
  paintRack() { for (const s of this.slots) s.mat.emissiveIntensity = s.sel ? 0.9 : 0; }
  rackCount() { return this.slots.filter(s => s.item).length; }
  selected() { return this.slots.filter(s => s.item && s.sel).map(s => s.item); }
  clearSelection() { for (const s of this.slots) s.sel = false; this.paintRack(); }
  // the rack's rockets on screen (for the box select): [{ slot, sx, sy }]
  slotsOnScreen(camera, w, h) {
    const v = new THREE.Vector3(), out = [];
    for (const s of this.slots) {
      if (!s.item) continue;
      v.copy(s.pos).project(camera);
      if (v.z > 1) continue;
      out.push({ slot: s, sx: (v.x * 0.5 + 0.5) * w, sy: (-v.y * 0.5 + 0.5) * h });
    }
    return out;
  }
  // a dragged box (screen px): select what is inside; a click (tiny box) toggles the nearest rocket
  boxSelect(camera, w, h, x0, y0, x1, y1, add) {
    const list = this.slotsOnScreen(camera, w, h);
    const ax = Math.min(x0, x1), bx = Math.max(x0, x1), ay = Math.min(y0, y1), by = Math.max(y0, y1);
    if (bx - ax < 6 && by - ay < 6) {
      let best = null, bd = 60;
      for (const o of list) { const d = Math.hypot(o.sx - x0, o.sy - y0); if (d < bd) { bd = d; best = o; } }
      if (!add) for (const o of list) if (o !== best) o.slot.sel = false;
      if (best) best.slot.sel = !best.slot.sel;
    } else {
      for (const o of list) {
        const inside = o.sx >= ax && o.sx <= bx && o.sy >= ay && o.sy <= by;
        if (inside) o.slot.sel = true; else if (!add) o.slot.sel = false;
      }
    }
    this.paintRack();
    return this.selected().length;
  }

  // ---------- the supply crate (back right, by the door) ----------
  buildCrate() {
    const G = this.group, wood = std(0x5b6138, 0.85, 0.1), dark = std(0x3f4428, 0.85, 0.1);
    const c = this.crate = new THREE.Group();
    c.position.set(4.3, 0.04, 2.55);
    G.add(c);
    // (v1.2: hollow, so the open crate shows what is inside; it was a solid block)
    box(c, 1.1, 0.04, 0.56, 0, 0.02, 0, wood);                                      // floor
    for (const z of [-0.26, 0.26]) box(c, 1.1, 0.5, 0.04, 0, 0.25, z, wood);         // front and back
    for (const x of [-0.53, 0.53]) box(c, 0.04, 0.5, 0.48, x, 0.25, 0, wood);        // ends
    for (const x of [-0.53, 0.53]) box(c, 0.05, 0.52, 0.58, x, 0.26, 0, dark);
    box(c, 1.0, 0.012, 0.5, 0, 0.12, 0, std(0x23261c, 1, 0));                       // the inside floor shows when open
    // the lid hinges on its back edge
    const hinge = this.lid = new THREE.Group();
    hinge.position.set(0, 0.5, 0.28);
    c.add(hinge);
    box(hinge, 1.14, 0.05, 0.6, 0, 0.025, -0.3, wood);
    const tag = canvasTex(256, 64);
    if (tag.g) {
      tag.g.fillStyle = '#d9c7a1'; tag.g.fillRect(0, 0, 256, 64);
      tag.g.fillStyle = '#1c1e14'; tag.g.font = `30px ${STENCIL}`; tag.g.textAlign = 'center'; tag.g.textBaseline = 'middle';
      tag.g.fillText('ORDNANCE', 128, 34);
      tag.t.needsUpdate = true;
    }
    const tm = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.125), new THREE.MeshStandardMaterial({ map: tag.t, color: tag.t ? 0xffffff : 0xd9c7a1, roughness: 0.9 }));
    tm.position.set(0, 0.28, -0.283);
    tm.rotation.y = Math.PI;
    c.add(tm);
    // what is inside: a few boxes that show when it is open and stocked
    this.crateBits = [];
    for (let k = 0; k < 6; k++) {
      const b = box(c, 0.28, 0.16, 0.2, -0.33 + (k % 3) * 0.33, 0.2 + Math.floor(k / 3) * 0.17, 0.08 - (k % 2) * 0.12, std(k % 2 ? 0x8a5b3c : 0x6b6a4a, 0.8, 0.1));
      b.visible = false;
      this.crateBits.push(b);
    }
    this.crateOpen = 0; this.crateT = 0; this.crateN = 0;
    const hit = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.6, 0.6), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.y = 0.3;
    c.add(hit);
    this.targets.push({ id: 'crate', kind: 'crate', obj: hit });
  }
  // n: devices in stock (not free ones); the lid pops when it goes up (a delivery)
  setCrate(n) {
    if (n > this.crateN) this.openCrate(3);
    this.crateN = n;
    this.crateBits.forEach((b, i) => { b.visible = i < Math.min(6, Math.ceil(n / 2)); });
  }
  openCrate(s) { this.crateT = Math.max(this.crateT, s); }

  // ---------- aiming and pressing ----------
  // the control under the crosshair, within reach
  aim(origin, dir) {
    this.ray.set(origin, dir);
    let best = null, bd = Infinity;
    for (const t of this.targets) {
      const h = this.ray.intersectObject(t.obj, false)[0];
      if (h && h.distance < bd) { bd = h.distance; best = t; }
    }
    if (this.aimed && this.aimed !== best && this.aimed.held) this.aimed.held = false;
    this.aimed = best;
    return best;
  }
  press(b) { if (b && b.kind === 'button') b.press = 1; }

  // ---------- the camera at a station ----------
  zoomTo(name) {
    const v = VIEWS[name];
    this.viewPos.set(...v.pos);
    const m = new THREE.Matrix4().lookAt(this.viewPos, new THREE.Vector3(...v.at), new THREE.Vector3(0, 1, 0));
    this.viewQuat.setFromRotationMatrix(m);
    this.want = 1;
  }
  zoomOut() { this.want = 0; }
  get zoomed() { return this.blend > 0.97; }
  get zooming() { return this.blend > 0.001 || this.want > 0; }
  // after the normal camera is set: blend it toward the station's view
  applyView(camera, dt) {
    const sp = dt / 0.55;
    this.blend = this.want > this.blend ? Math.min(this.want, this.blend + sp) : Math.max(this.want, this.blend - sp);
    if (this.blend <= 0) return false;
    const e = this.blend * this.blend * (3 - 2 * this.blend);
    camera.position.lerp(this.viewPos, e);
    camera.quaternion.slerp(this.viewQuat, e);
    return true;
  }

  // ---------- every frame ----------
  update(dt, t) {
    for (const b of this.buttons.values()) {
      if (b.held) b.press = 1;
      else b.press = Math.max(0, b.press - dt * 7);
      b.obj.position.y = b.rest - b.travel * b.press;
      const glow = b.lit ? (b.blink ? (Math.sin(t * 9) > 0 ? 1 : 0.25) : 1) : 0;
      b.mat.emissiveIntensity = 0.12 + glow * 1.6 + b.press * 0.8;
      if (b.guard) {
        // held open while aimed at or just pressed; it snaps shut a moment after
        b.guardT += ((this.aimed === b || b.press > 0.05 ? 1 : 0) - b.guardT) * Math.min(1, dt * (this.aimed === b ? 10 : 5));
        b.guard.rotation.x = -b.guardT * 2.3;
      }
      if (b.beacon) b.beacon.emissiveIntensity = 0.1 + (b.lit ? (Math.sin(t * 7) > 0 ? 3 : 0.3) : 0) + b.press * 4;
    }
    if (this.panelDirty) this.drawPanel();
    // the crate lid
    this.crateT = Math.max(0, this.crateT - dt);
    this.crateOpen += ((this.crateT > 0 ? 1 : 0) - this.crateOpen) * Math.min(1, dt * 6);
    // (v1.2: the sign was wrong, the lid swung down through the crate; it lifts up toward the wall now)
    this.lid.rotation.x = this.crateOpen * 1.75;
  }
}
