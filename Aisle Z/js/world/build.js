// Builds the shop from a layout (generate.js): floors, walls, doors, ceiling and lights, every fixture, aisle
// signs, and the static colliders. Fixture parts are merged per material, so the whole building is a few draw
// calls (design 21.1). Fridge doors are separate meshes because they swing open when you reach in.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FIX } from '../data/fixtures.js';
import { SECTIONS } from '../data/sections.js';
import { rot, DX, DZ } from '../gen/generate.js';
import { WALL, LOCKER } from '../gen/vestibule.js';
import { CEILING } from '../config.js';
import { cellBasic } from './stockview.js';
import { buildSignAtlas } from './labels.js';
import { fixtureParts } from './models.js';

// ---------- canvas textures ----------
function canvasTex(size, draw, repeat = 1) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  draw(cv.getContext('2d'), size);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  t.repeat.set(repeat, repeat);
  return t;
}
const rnd = (() => { let a = 1234567; return () => { a = Math.imul(a ^ (a >>> 15), 2246822507) >>> 0; a = (a ^ (a >>> 13)) >>> 0; return a / 4294967296; /* >>> 0 keeps it 0..1 */ }; })();
const TEX = {};
function textures() {
  if (TEX.terrazzo) return TEX;
  TEX.terrazzo = canvasTex(512, (c, s) => {
    c.fillStyle = '#d6d2c8'; c.fillRect(0, 0, s, s);
    const cols = ['#8f8a80', '#b9b3a6', '#6f6a62', '#e9e5dc', '#a39070', '#7d8a8f'];
    for (let i = 0; i < 2600; i++) { c.fillStyle = cols[i % cols.length]; c.globalAlpha = 0.35 + rnd() * 0.5; const r = 1 + rnd() * 3.5; c.beginPath(); c.ellipse(rnd() * s, rnd() * s, r, r * (0.5 + rnd() * 0.6), rnd() * 3, 0, 7); c.fill(); }
    c.globalAlpha = 0.5; c.strokeStyle = '#a8a397'; c.lineWidth = 2; c.strokeRect(0, 0, s, s);
  });
  TEX.concrete = canvasTex(512, (c, s) => {
    c.fillStyle = '#8d8a84'; c.fillRect(0, 0, s, s);
    for (let i = 0; i < 6000; i++) { c.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.06)'; c.fillRect(rnd() * s, rnd() * s, 2 + rnd() * 6, 2 + rnd() * 6); }
  });
  TEX.tile = canvasTex(256, (c, s) => {
    c.fillStyle = '#e9ecec'; c.fillRect(0, 0, s, s);
    c.strokeStyle = '#b9c0c2'; c.lineWidth = 3;
    for (let i = 0; i <= 4; i++) { c.beginPath(); c.moveTo(i * s / 4, 0); c.lineTo(i * s / 4, s); c.stroke(); c.beginPath(); c.moveTo(0, i * s / 4); c.lineTo(s, i * s / 4); c.stroke(); }
  });
  TEX.peg = canvasTex(256, (c, s) => {
    c.fillStyle = '#cdb68e'; c.fillRect(0, 0, s, s);
    c.fillStyle = '#5a4630';
    for (let y = 8; y < s; y += 16) for (let x = 8; x < s; x += 16) { c.beginPath(); c.arc(x, y, 2.4, 0, 7); c.fill(); }
  });
  TEX.perf = canvasTex(256, (c, s) => {
    c.fillStyle = '#e9ecee'; c.fillRect(0, 0, s, s);
    c.fillStyle = '#b8bec4';
    for (let y = 6; y < s; y += 12) for (let x = 6; x < s; x += 12) c.fillRect(x - 1.5, y - 1.5, 3, 3);
  });
  TEX.wood = canvasTex(256, (c, s) => {
    c.fillStyle = '#b48a5c'; c.fillRect(0, 0, s, s);
    for (let i = 0; i < 60; i++) { c.strokeStyle = `rgba(80,50,25,${0.1 + rnd() * 0.2})`; c.lineWidth = 1 + rnd() * 2; c.beginPath(); const y = rnd() * s; c.moveTo(0, y); c.bezierCurveTo(s * 0.3, y + rnd() * 8 - 4, s * 0.6, y + rnd() * 8 - 4, s, y); c.stroke(); }
  });
  TEX.cardboard = canvasTex(256, (c, s) => {
    c.fillStyle = '#b58e5a'; c.fillRect(0, 0, s, s);
    c.fillStyle = 'rgba(0,0,0,0.1)'; for (let i = 0; i < s; i += 6) c.fillRect(0, i, s, 1);
    c.fillStyle = 'rgba(60,40,20,0.5)'; c.fillRect(0, s * 0.46, s, 10);
  });
  return TEX;
}
function mats() {
  const T = textures();
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const M = {
    floor: std({ map: T.terrazzo, roughness: 0.35, metalness: 0 }),
    concrete: std({ map: T.concrete, roughness: 0.85 }),
    tile: std({ map: T.tile, roughness: 0.3 }),
    wallShop: std({ color: 0xe8ecef, roughness: 0.85 }),
    wallBack: std({ color: 0x6b5444, roughness: 0.9 }),
    wallVest: std({ color: 0x8f9a8c, roughness: 0.9 }),
    wallCold: std({ color: 0xdfeef5, roughness: 0.5 }),
    wallDrinks: std({ color: 0xd2e3df, roughness: 0.85 }),
    wallStore: std({ color: 0x9c9282, roughness: 0.95 }),
    wallWc: std({ map: T.tile, roughness: 0.4 }),
    skirting: std({ color: 0x4a4f55, roughness: 0.6 }),
    ceiling: std({ color: 0xf2f3f1, roughness: 0.95 }),
    lamp: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    lampWarm: new THREE.MeshBasicMaterial({ color: 0xffe2b0 }),
    metal: std({ color: 0xd8dcdf, roughness: 0.45, metalness: 0.35 }),
    metalDark: std({ color: 0x3b4045, roughness: 0.5, metalness: 0.4 }),
    panel: std({ map: T.perf, roughness: 0.7 }),
    rail: std({ color: 0x2b2f33, roughness: 0.4 }),
    wood: std({ map: T.wood, roughness: 0.75 }),
    woodDark: std({ color: 0x5b4030, roughness: 0.8 }),
    pegboard: std({ map: T.peg, roughness: 0.8 }),
    fridgeBody: std({ color: 0xf1f3f4, roughness: 0.4, metalness: 0.1 }),
    fridgeIn: new THREE.MeshBasicMaterial({ color: 0xf6fbff }),
    freezerIn: new THREE.MeshBasicMaterial({ color: 0xe4f2fb }),
    glass: std({ color: 0xcfe6ee, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.16, depthWrite: false }),
    frost: std({ color: 0xe6f3f8, roughness: 0.2, transparent: true, opacity: 0.3, depthWrite: false }),
    black: std({ color: 0x1c1e20, roughness: 0.5 }),
    red: std({ color: 0xd7262b, roughness: 0.55 }),
    yellow: std({ color: 0xffd21f, roughness: 0.55 }),
    counter: std({ color: 0x8a6a48, roughness: 0.6 }),
    counterTop: std({ color: 0xd9d4c7, roughness: 0.3 }),
    rackOrange: std({ color: 0xe0661c, roughness: 0.5, metalness: 0.2 }),
    rackBlue: std({ color: 0x1f4fa0, roughness: 0.5, metalness: 0.2 }),
    cardboard: std({ map: T.cardboard, roughness: 0.9 }),
    locker: std({ color: 0x4d6b5a, roughness: 0.5, metalness: 0.3 }),
    cork: std({ color: 0xb08a5a, roughness: 0.95 }),
    screen: new THREE.MeshBasicMaterial({ color: 0x1d4a6a }),
    ceramic: std({ color: 0xf4f4f2, roughness: 0.15 }),
    steel: std({ color: 0xb9bdc2, roughness: 0.25, metalness: 0.8 }),
    strip: std({ color: 0xd9eef5, roughness: 0.2, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }),
    doorWood: std({ color: 0x8a6a4a, roughness: 0.6 }),
    doorFrame: std({ color: 0x2b2f33, roughness: 0.4, metalness: 0.5 }),
    night: new THREE.MeshBasicMaterial({ color: 0x0b1420 }),
    mirror: std({ color: 0xdfe8ea, roughness: 0.06, metalness: 1 }),
    green: new THREE.MeshBasicMaterial({ color: 0x35d25a }),
  };
  for (const [k, m] of Object.entries(M)) {
    m.name = k;
    // surfaces that touch flush (a board to the edge of its post, two rooms' walls at a corner) lie in one plane:
    // a fixed depth priority per material decides which one shows, so it never blinks (z-fighting)
    const z = ZTIER[k];
    if (z) { m.polygonOffset = true; m.polygonOffsetFactor = -z; m.polygonOffsetUnits = -z; }
    // less room reflection on plain matte surfaces, so the key light's shadows read (metal and glass keep it)
    if (m.isMeshStandardMaterial && m.metalness < 0.3 && !m.transparent) m.envMapIntensity = 0.4;
  }
  return M;
}
// depth priority per material (higher wins). Materials that meet in one plane must differ: the world test
// (.tests/world-smoke.mjs) lists every visible pair and fails if two in one plane share a priority.
export const ZTIER = {
  metal: 0, metalDark: 1, red: 2, panel: 3, skirting: 3, black: 0, rail: 1, wood: 0, woodDark: 1, rackBlue: 1, rackOrange: 0,
  steel: 0, yellow: 1, counterTop: 1, freezerIn: 1, fridgeBody: 2, doorFrame: 0, glass: 1,
  wallShop: 0, wallBack: 1, wallVest: 2, wallCold: 3, wallDrinks: 4, wallStore: 5, wallWc: 6,
};

// tests only: when BUILD_DEBUG.boxes is an array, every box part is recorded there (material, world box, size)
export const BUILD_DEBUG = { boxes: null };
// collects box parts per material in world space, then merges each material into one mesh
class Parts {
  constructor() { this.by = new Map(); }
  add(mat, geo) {
    if (!this.by.has(mat)) this.by.set(mat, []);
    this.by.get(mat).push(geo);
    if (BUILD_DEBUG.boxes && geo.type === 'BoxGeometry') {
      geo.computeBoundingBox();
      const p = geo.parameters;
      BUILD_DEBUG.boxes.push({ mat, box: geo.boundingBox.clone(), vol: p.width * p.height * p.depth });
    }
  }
  // local box [x0, x1, y0, y1, z0, z1] of a fixture at (cx, cz) facing dir
  box(mat, f, b, uvScale = 0) {
    const w = b[1] - b[0], h = b[3] - b[2], d = b[5] - b[4];
    if (w <= 0 || h <= 0 || d <= 0) return;
    const g = new THREE.BoxGeometry(w, h, d);
    if (uvScale) worldUV(g, w, h, d, uvScale);
    g.translate((b[0] + b[1]) / 2, (b[2] + b[3]) / 2, (b[4] + b[5]) / 2);
    if (f?.sx) g.scale(f.sx, 1, 1);                // narrower in a corner (generate.js)
    if (f) { g.rotateY(f.dir * Math.PI / 2); g.translate(f.cx, 0, f.cz); }
    this.add(mat, g);
  }
  // a furniture model (models/fixtures*.glb) at a fixture, turned by extra quarter turns; false = not loaded
  model(M, f, name, turn = 0) {
    const parts = fixtureParts(name);
    if (!parts) return false;
    for (const p of parts) this.geo(M[p.mat], { cx: f.cx, cz: f.cz, dir: f.dir + turn, sx: f.sx }, p.geo.clone());
    return true;
  }
  geo(mat, f, g) { if (f?.sx) g.scale(f.sx, 1, 1); if (f) { g.rotateY(f.dir * Math.PI / 2); g.translate(f.cx, 0, f.cz); } this.add(mat, g); }
  meshes(shadowMats) {
    const out = [];
    for (const [mat, list] of this.by) {
      const g = mergeGeometries(list.map(x => (x.index ? x.toNonIndexed() : x)), false);
      for (const x of list) x.dispose();
      const m = new THREE.Mesh(g, mat);
      m.castShadow = shadowMats.has(mat); m.receiveShadow = !mat.transparent;
      m.matrixAutoUpdate = false; m.updateMatrix();
      out.push(m);
    }
    return out;
  }
}
// box uvs in metres (for tiling textures)
function worldUV(g, w, h, d, s) {
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let i = f * 4; i < f * 4 + 4; i++) uv.setXY(i, uv.getX(i) * dims[f][0] / s, uv.getY(i) * dims[f][1] / s);
}

const WALL_T = 0.15;
const REGION_WALL = { f: 'wallShop', V: 'wallVest', Z: 'wallBack', R: 'wallCold', D: 'wallDrinks', K: 'wallStore', W: 'wallWc' };
const REGION_FLOOR = { f: 'floor', V: 'tile', Z: 'concrete', R: 'tile', D: 'floor', K: 'concrete', W: 'tile' };

export function buildShop(L, lang) {
  const M = mats();
  const P = new Parts();
  const root = new THREE.Group(); root.name = 'shop';
  const colliders = [], occluders = [];
  const fridgeDoors = [];
  let front = null;                 // the front door's sliding leaves: { leaves: [{o, x, z, s}], ax, az, slide }
  const regionOf = (x, z) => (x < 0 || z < 0 || x >= L.w || z >= L.h || L.letter[z * L.w + x] === '#') ? '#' : (/[VZRDKW]/.test(L.letter[z * L.w + x]) ? L.letter[z * L.w + x] : 'f');

  // ---- floors and ceilings per region ----
  for (let z = 0; z < L.h; z++) for (let x = 0; x < L.w; x++) {
    const r = regionOf(x, z);
    if (r === '#') continue;
    const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2); g.translate(x + 0.5, 0, z + 0.5);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + uv.getX(i)) / 2, (z + 1 - uv.getY(i)) / 2);
    P.add(M[REGION_FLOOR[r]], g);
    const c = new THREE.PlaneGeometry(1, 1); c.rotateX(Math.PI / 2); c.translate(x + 0.5, CEILING, z + 0.5);
    P.add(M.ceiling, c);
  }
  // the void (unused pockets) and the outside: dark "night" boxes so no gap shows
  colliders.push({ x: L.w / 2, y: -0.25, z: L.h / 2, w: L.w + 2, h: 0.5, d: L.h + 2, ground: true });
  colliders.push({ x: L.w / 2, y: CEILING + 0.1, z: L.h / 2, w: L.w + 2, h: 0.2, d: L.h + 2 });
  // ceiling light panels: every 2 m on the shop floor, one per room
  const lights = [];
  for (let z = 0; z < L.h; z += 2) for (let x = 0; x < L.w; x += 2) {
    const r = regionOf(x, z);
    if (r === '#') continue;
    if (r !== 'f' && (x + z) % 4 !== 0) continue;
    const g = new THREE.BoxGeometry(r === 'f' ? 1.2 : 0.6, 0.04, 0.3); g.translate(x + 0.5 + (r === 'f' ? 0.5 : 0), CEILING - 0.02, z + 0.5);
    P.add(r === 'Z' || r === 'K' ? M.lampWarm : M.lamp, g);
    lights.push({ x: x + 1, z: z + 1, r });
  }

  // ---- walls (one thin box per side, so each room gets its own colour) ----
  const wallBox = (w, side, y0, y1, matKey) => {
    const hx = w.ax === w.bx;
    const t = WALL_T / 2;
    let x0, x1, z0, z1;
    if (hx) { x0 = side < 0 ? w.ax - t : w.ax; x1 = side < 0 ? w.ax : w.ax + t; z0 = w.az; z1 = w.bz; }
    else { z0 = side < 0 ? w.az - t : w.az; z1 = side < 0 ? w.az : w.az + t; x0 = w.ax; x1 = w.bx; }
    if (hx) { z0 -= t; z1 += t; } else { x0 -= t; x1 += t; }
    const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
    worldUV(g, x1 - x0, y1 - y0, z1 - z0, 1);
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    P.add(M[matKey], g);
  };
  const wallSides = (seg, y0, y1, skirting = true) => {
    if (seg.left !== '#') wallBox(seg, -1, y0, y1, REGION_WALL[seg.left] || 'wallShop');
    if (seg.right !== '#') wallBox(seg, 1, y0, y1, REGION_WALL[seg.right] || 'wallShop');
    if (!skirting) return;
    if (seg.left !== '#') skirt(seg, -1);
    if (seg.right !== '#') skirt(seg, 1);
  };
  const skirt = (w, side) => {
    const hx = w.ax === w.bx, t = WALL_T / 2 + 0.012;
    const g = hx ? new THREE.BoxGeometry(0.024, 0.1, w.bz - w.az) : new THREE.BoxGeometry(w.bx - w.ax, 0.1, 0.024);
    g.translate(hx ? w.ax + side * t : (w.ax + w.bx) / 2, 0.05, hx ? (w.az + w.bz) / 2 : w.az + side * t);
    P.add(M.skirting, g);
  };
  for (const w of L.walls) {
    wallSides(w, 0, CEILING);
    const hx = w.ax === w.bx;
    const c = { x: (w.ax + w.bx) / 2, y: CEILING / 2, z: (w.az + w.bz) / 2, w: hx ? WALL_T : w.bx - w.ax + WALL_T, h: CEILING, d: hx ? w.bz - w.az + WALL_T : WALL_T };
    colliders.push(c); occluders.push(c);
  }
  // doors: a lintel above, and the door itself
  const DOOR_H = 2.15;
  for (const d of L.doors) {
    const hx = d.axis === 'v';
    const seg = hx ? { ax: d.line, az: d.from, bx: d.line, bz: d.to } : { ax: d.from, az: d.line, bx: d.to, bz: d.line };
    const ra = hx ? regionOf(d.line - 1, d.from) : regionOf(d.from, d.line - 1), rb = hx ? regionOf(d.line, d.from) : regionOf(d.from, d.line);
    seg.left = ra; seg.right = rb;
    wallSides(seg, DOOR_H, CEILING, false);        // the lintel; no skirting board across the doorway
    const lc = { x: d.x, y: (DOOR_H + CEILING) / 2, z: d.z, w: hx ? WALL_T : d.w, h: CEILING - DOOR_H, d: hx ? d.w : WALL_T };
    colliders.push(lc); occluders.push(lc);
    const f = { cx: d.x, cz: d.z, dir: hx ? 1 : 0 };      // local x runs along the door line
    const half = d.w / 2;
    if (d.kind === 'front' || d.kind === 'outer') {
      const c = { x: d.x, y: DOOR_H / 2, z: d.z, w: hx ? 0.1 : d.w, h: DOOR_H, d: hx ? d.w : 0.1 };
      colliders.push(c); occluders.push(c);
      if (d.kind === 'front') {          // counter.js opens it when the team leaves
        P.box(M.doorFrame, f, [-half, half, DOOR_H - 0.06, DOOR_H, -0.05, 0.05]);
        front = { leaves: [], ax: hx ? 0 : 1, az: hx ? -1 : 0, slide: half - 0.02 };
        for (const s of [-1, 1]) {
          const o = new THREE.Group(), g = new THREE.Group(), box = (mat, x0, x1, y0, y1, t) => {
            const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, t), mat); m.position.set(s * (x0 + x1) / 2, (y0 + y1) / 2, 0); m.receiveShadow = !mat.transparent; g.add(m);
          };
          const top = DOOR_H - 0.062;
          box(M.doorFrame, 0.002, 0.05, 0.01, top, 0.06); box(M.doorFrame, half - 0.05, half, 0.01, top, 0.06);
          box(M.doorFrame, 0.05, half - 0.05, 0.01, 0.11, 0.058); box(M.doorFrame, 0.05, half - 0.05, top - 0.07, top, 0.058);
          box(M.glass, 0.05, half - 0.05, 0.11, top - 0.07, 0.016); box(M.steel, 0.07, 0.095, 0.85, 1.25, 0.09);
          g.rotation.y = f.dir * Math.PI / 2;
          o.add(g); o.position.set(d.x, 0, d.z); root.add(o);
          front.leaves.push({ o, x: d.x, z: d.z, s });
        }
        continue;
      }
      // closed glass door with a dark frame
      P.box(M.doorFrame, f, [-half, half, DOOR_H - 0.06, DOOR_H, -0.04, 0.04]);
      P.box(M.doorFrame, f, [-half, -half + 0.06, 0, DOOR_H, -0.04, 0.04]);
      P.box(M.doorFrame, f, [half - 0.06, half, 0, DOOR_H, -0.04, 0.04]);
      P.box(M.doorFrame, f, [-half, half, 0, 0.1, -0.04, 0.04]);
      P.box(M.doorFrame, f, [-0.02, 0.02, 0.1, DOOR_H, -0.04, 0.04]);
      P.box(M.night, f, [-half + 0.06, half - 0.06, 0.1, DOOR_H - 0.06, -0.01, 0.01]);
      P.box(M.steel, f, [-0.16, -0.04, 0.95, 1.0, 0.04, 0.08]);
    } else if (d.kind === 'backroom' || d.kind === 'door') {
      // a wooden door standing open (swung 80 degrees into the room behind)
      const leaf = new THREE.BoxGeometry(d.w - 0.08, DOOR_H - 0.04, 0.04);
      leaf.translate((d.w - 0.08) / 2, DOOR_H / 2, 0);
      leaf.rotateY(-80 * Math.PI / 180);
      leaf.translate(-half + 0.04, 0, 0);
      P.geo(M.doorWood, f, leaf);
      P.box(M.doorFrame, f, [-half, half, DOOR_H - 0.05, DOOR_H, -0.08, 0.08]);
    } else if (d.kind === 'cold') {
      // plastic strip curtain
      for (let k = 0; k < 7; k++) P.box(M.strip, f, [-half + 0.07 + k * (d.w - 0.14) / 6 - 0.06, -half + 0.07 + k * (d.w - 0.14) / 6 + 0.06, 0.05, DOOR_H - 0.05, -0.005 + (k % 2) * 0.01, 0.005 + (k % 2) * 0.01]);
      P.box(M.steel, f, [-half, half, DOOR_H - 0.06, DOOR_H, -0.03, 0.03]);
    }
  }
  // shop windows along outer walls of the sales floor (night outside)
  for (const w of L.walls) {
    if (!((w.left === '#' && w.right === 'f') || (w.right === '#' && w.left === 'f'))) continue;
    const hx = w.ax === w.bx, len = hx ? w.bz - w.az : w.bx - w.ax;
    if (len < 3 || !(w.az === 0 && !hx)) continue;            // only the street side (z = 0)
    const side = w.right === 'f' ? 1 : -1;
    for (let a = w.ax + 0.5; a + 1.5 <= w.bx - 0.3; a += 2) {
      if (L.fixtures.some(f => FIX[f.kind].mount === 'wall' && f.dir === 0 && f.cell[1] === 0 && f.cx + 0.5 > a - 0.05 && f.cx - 0.5 < a + 1.55)) continue;   // furniture stands there
      const g = new THREE.PlaneGeometry(1.5, 1.4);
      if (side < 0) g.rotateY(Math.PI);                 // turn first, then move (turning after moving swings it around the origin)
      g.translate(a + 0.75, 1.55, w.az + side * (WALL_T / 2 + 0.005));
      P.add(M.night, g);
      P.add(M.doorFrame, (() => { const b = new THREE.BoxGeometry(1.6, 0.05, 0.03); b.translate(a + 0.75, 0.83, w.az + side * (WALL_T / 2 + 0.015)); return b; })());
    }
  }

  // ---- fixtures ----
  for (const f of L.fixtures) {
    const spec = FIX[f.kind];
    buildFixture(P, M, f, L, fridgeDoors);
    const b = spec.body;                       // [x0, x1, z0, z1, height] in the fixture's frame
    const sx = f.sx || 1, [ax, az] = rot(f.dir, b[0] * sx, b[2]), [bx, bz] = rot(f.dir, b[1] * sx, b[3]);
    colliders.push({ x: f.cx + (ax + bx) / 2, y: b[4] / 2, z: f.cz + (az + bz) / 2, w: Math.abs(bx - ax), h: b[4], d: Math.abs(bz - az), fixture: f.i });
  }

  // ---- aisle signs: above gondola runs, on the wall above shelf runs, above fridges ----
  const signs = buildSignAtlas(lang);
  const signList = [];
  for (const g of L.groups) {
    const fs = g.fx.map(i => L.fixtures[i]);
    if (!fs.length || g.kind === 'floor' || g.kind === 'impulse' || g.kind === 'cage' || g.kind === 'produce' && fs.length < 2) continue;
    let x = 0, z = 0; for (const f of fs) { x += f.cx; z += f.cz; } x /= fs.length; z /= fs.length;
    const f0 = fs[0];
    if (g.kind === 'gondola') {
      // hang across the run, readable from both cross aisles
      signList.push({ sec: g.section, x, y: 2.55, z, yaw: (f0.dir + 1) * Math.PI / 2, both: true });
    } else {
      const [ox, oz] = rot(f0.dir, 0, -0.5 + 0.015);
      signList.push({ sec: g.section, x: x + ox, y: 2.35, z: z + oz, yaw: f0.dir * Math.PI / 2, both: false });
    }
  }
  for (const f of L.fixtures) {
    if (f.kind === 'promo' || f.v.end) {
      const [ox, oz] = f.v.end ? rot(f.dir, f.v.end * 0.31, 0) : [0, 0];
      signList.push({ sec: '_sale', x: f.cx + ox, y: f.kind === 'promo' ? 1.85 : 1.62, z: f.cz + oz, yaw: (f.v.end ? f.dir + (f.v.end > 0 ? 1 : 3) : f.dir) * Math.PI / 2, both: !f.v.end, small: true });
    }
  }
  const signGeo = new THREE.PlaneGeometry(1.4, 0.35);
  const n = signList.reduce((a, s) => a + (s.both ? 2 : 1), 0);
  signGeo.setAttribute('aCell', new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, n) * 4), 4));
  const signMesh = new THREE.InstancedMesh(signGeo, cellBasic({ map: signs.tex, toneMapped: false }, 'sign'), Math.max(1, n));
  signMesh.count = n;
  {
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
    let k = 0;
    for (const sg of signList) {
      for (const flip of sg.both ? [0, 1] : [0]) {
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), sg.yaw + flip * Math.PI);
        const off = sg.both ? (flip ? -0.012 : 0.012) : 0;
        p.set(sg.x + Math.sin(sg.yaw) * off, sg.y, sg.z + Math.cos(sg.yaw) * off);
        s.setScalar(sg.small ? 0.42 : 1);
        signMesh.setMatrixAt(k, m4.compose(p, q, s));
        signGeo.attributes.aCell.array.set(signs.map.get(sg.sec) || [0, 0, 0, 0], k * 4);
        k++;
      }
      if (sg.both && !sg.small) {             // two wires up to the ceiling
        for (const sx of [-0.6, 0.6]) {
          const wire = new THREE.BoxGeometry(0.008, CEILING - sg.y - 0.17, 0.008);
          wire.translate(sg.x + Math.cos(sg.yaw) * sx, (CEILING + sg.y + 0.17) / 2, sg.z - Math.sin(sg.yaw) * sx);
          P.add(M.metalDark, wire);
        }
      }
    }
  }
  signMesh.frustumCulled = false;
  root.add(signMesh);

  const shadowMats = new Set([M.metal, M.metalDark, M.panel, M.wood, M.woodDark, M.fridgeBody, M.counter, M.rackOrange, M.rackBlue, M.cardboard, M.locker, M.black, M.red, M.doorWood, M.steel, M.ceramic]);
  for (const m of P.meshes(shadowMats)) root.add(m);
  for (const d of fridgeDoors) root.add(d);
  return { root, colliders, occluders, fridgeDoors, front, lights, signTex: signs.tex, mats: M };
}

// ---------- fixtures, one builder per kind (local frame: front +z, wall-mounted backs at z = -0.5) ----------
function shelfUnit(P, M, f, { z0, z1, levels, top = 1.95, back = 'panel', boards = 'metal', posts = 'metalDark', x0 = -0.5, x1 = 0.5, rail = true, base = 0.1 }) {
  P.box(M[posts], f, [x0, x0 + 0.025, 0, top, z0, z1]);
  P.box(M[posts], f, [x1 - 0.025, x1, 0, top, z0, z1]);
  if (back) P.box(M[back], f, [x0 + 0.025, x1 - 0.025, 0, top, z0, z0 + 0.02], 0.6);
  P.box(M[posts], f, [x0 + 0.025, x1 - 0.025, 0, base, z0 + 0.02, z1]);
  for (const y of levels) {
    if (y > base + 0.01) P.box(M[boards], f, [x0 + 0.025, x1 - 0.025, y - 0.022, y, z0 + 0.02, z1]);
    if (rail) P.box(M.rail, f, [x0 + 0.025, x1 - 0.025, y - 0.055, y, z1, z1 + 0.012]);
  }
  P.box(M[boards], f, [x0, x1, top - 0.03, top, z0, z1]);
}
const L4 = [0.1, 0.55, 1.0, 1.45];
function buildFixture(P, M, f, L, fridgeDoors) {
  const k = f.kind;
  // the model has the name of the kind (coffee, grill and impulse include their counter, crate and boxes their crates)
  if (k !== 'gondola' && k !== 'fridge' && k !== 'upright' && P.model(M, f, k)) return;
  if (k === 'gondola' && P.model(M, f, f.v.end ? 'gondola_end' : 'gondola', f.v.end < 0 ? 2 : 0)) return;
  if (k === 'shelf') shelfUnit(P, M, f, { z0: -0.5, z1: 0.0, levels: L4 });
  else if (k === 'bay') shelfUnit(P, M, f, { z0: -0.5, z1: 0.08, levels: L4, top: 2.0, back: null, boards: 'wood', posts: 'rackBlue', rail: false });
  else if (k === 'bread') shelfUnit(P, M, f, { z0: -0.5, z1: 0, levels: [0.4, 0.82, 1.24], top: 1.6, back: 'wood', boards: 'wood', posts: 'woodDark', base: 0.3 });
  else if (k === 'cage') {
    shelfUnit(P, M, f, { z0: -0.5, z1: -0.05, levels: L4, back: 'panel', posts: 'black', boards: 'metalDark' });
    for (let i = 0; i <= 10; i++) P.box(M.black, f, [-0.48 + i * 0.096, -0.475 + i * 0.096, 0.1, 1.9, -0.05, -0.04]);
  } else if (k === 'fridge' || k === 'upright') {
    const frz = k === 'upright';
    if (P.model(M, f, k)) {
      const door = new THREE.Group();
      for (const p of fixtureParts('fridge_door') || []) door.add(new THREE.Mesh(p.geo, p.mat === 'glass' && frz ? M.frost : M[p.mat]));
      hangDoor(door, f, fridgeDoors);
      return;
    }
    P.box(M.fridgeBody, f, [-0.5, -0.46, 0, 2.05, -0.5, 0.2]);
    P.box(M.fridgeBody, f, [0.46, 0.5, 0, 2.05, -0.5, 0.2]);
    P.box(M.fridgeBody, f, [-0.46, 0.46, 1.9, 2.05, -0.5, 0.2]);
    P.box(M.black, f, [-0.46, 0.46, 0, 0.2, -0.46, 0.2]);
    P.box(frz ? M.freezerIn : M.fridgeIn, f, [-0.46, 0.46, 0.2, 1.9, -0.5, -0.46]);
    P.box(M.lamp, f, [-0.44, 0.44, 1.86, 1.89, 0.0, 0.08]);
    const lv = frz ? L4.map(y => y + 0.08) : [0.22, 0.78, 1.34];
    for (const y of lv) { P.box(M.glass, f, [-0.46, 0.46, y - 0.012, y, -0.46, 0.15]); P.box(M.rail, f, [-0.46, 0.46, y - 0.05, y, 0.15, 0.162]); }
    // the door: hinged on the left edge, swings open locally when you reach in (separate mesh)
    const door = new THREE.Group();
    const frame = new THREE.Mesh(mergeGeometries([
      new THREE.BoxGeometry(0.04, 1.7, 0.03).translate(0.02, 0.85, 0), new THREE.BoxGeometry(0.04, 1.7, 0.03).translate(0.9, 0.85, 0),
      new THREE.BoxGeometry(0.92, 0.04, 0.03).translate(0.46, 0.02, 0), new THREE.BoxGeometry(0.92, 0.04, 0.03).translate(0.46, 1.68, 0),
      new THREE.BoxGeometry(0.03, 0.4, 0.05).translate(0.86, 0.95, 0.03)]), M.doorFrame);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(0.86, 1.64, 0.008).translate(0.46, 0.85, 0), frz ? M.frost : M.glass);
    door.add(frame, pane);
    hangDoor(door, f, fridgeDoors);
  } else if (k === 'peg' || k === 'phonewall') {
    P.box(k === 'peg' ? M.pegboard : M.panel, f, [-0.5, 0.5, 0.3, 2.05, -0.5, -0.47], 0.5);
    P.box(M.metalDark, f, [-0.5, 0.5, 0, 0.3, -0.5, -0.3]);
    for (const si of f.slots) {
      const s = L.slots[si];
      const lx = rot((4 - f.dir) & 3, s.x - f.cx, s.z - f.cz)[0] / (f.sx || 1);
      const hy = s.y + s.h;
      P.box(M.steel, f, [lx - 0.004, lx + 0.004, hy - 0.004, hy + 0.004, -0.47, -0.3]);
    }
  } else if (k === 'bigrack') {
    for (const [x, z] of [[-0.48, -0.48], [0.44, -0.48], [-0.48, 0.34], [0.44, 0.34]]) P.box(M.rackOrange, f, [x, x + 0.05, 0, 2.4, z, z + 0.05]);
    for (const y of [0.12, 0.95, 1.75]) {
      P.box(M.rackBlue, f, [-0.48, 0.48, y - 0.08, y - 0.02, 0.32, 0.4]);
      P.box(M.rackBlue, f, [-0.48, 0.48, y - 0.08, y - 0.02, -0.5, -0.42]);
      P.box(M.wood, f, [-0.45, 0.45, y - 0.02, y, -0.46, 0.36]);
    }
  } else if (k === 'weaponrack') {
    P.box(M.woodDark, f, [-0.5, 0.5, 0.3, 1.95, -0.5, -0.46]);
    P.box(M.red, f, [-0.5, 0.5, 1.95, 2.1, -0.5, -0.44]);
    for (const y of [0.42, 0.72, 1.02, 1.32, 1.62]) for (const x of [-0.32, 0.32]) P.box(M.steel, f, [x - 0.015, x + 0.015, y - 0.03, y - 0.01, -0.46, -0.36]);
  } else if (k === 'gondola') {
    const e = f.v.end || 0, len = e ? 0.62 : 1.0, xc = e ? -e * (1 - len) / 2 : 0, x0 = xc - len / 2, x1 = xc + len / 2;
    P.box(M.panel, f, [x0, x1, 0.1, 1.95, -0.03, 0.03], 0.6);
    P.box(M.metalDark, f, [x0, x1, 0, 0.1, -0.4, 0.4]);
    for (const y of L4) for (const sgn of [1, -1]) {
      if (y > 0.11) P.box(M.metal, f, sgn > 0 ? [x0, x1, y - 0.022, y, 0.03, 0.4] : [x0, x1, y - 0.022, y, -0.4, -0.03]);
      P.box(M.rail, f, sgn > 0 ? [x0, x1, y - 0.055, y, 0.4, 0.412] : [x0, x1, y - 0.055, y, -0.412, -0.4]);
    }
    P.box(M.metal, f, [x0, x1, 1.92, 1.95, -0.4, 0.4]);
    if (e) {
      const ex0 = e > 0 ? x1 : 0.5 * e, ex1 = e > 0 ? 0.5 : x0;
      const a = Math.min(ex0, ex1), b = Math.max(ex0, ex1);
      P.box(M.panel, f, e > 0 ? [a, a + 0.03, 0.1, 1.5, -0.4, 0.4] : [b - 0.03, b, 0.1, 1.5, -0.4, 0.4]);
      P.box(M.metalDark, f, [a, b, 0, 0.12, -0.4, 0.4]);
      for (const y of [0.6, 1.08]) P.box(M.metal, f, [a, b, y - 0.022, y, -0.4, 0.4]);
      for (const y of [0.12, 0.6, 1.08]) P.box(M.red, f, e > 0 ? [b - 0.012, b, y - 0.05, y, -0.4, 0.4] : [a, a + 0.012, y - 0.05, y, -0.4, 0.4]);
      P.box(M.red, f, [a, b, 1.45, 1.5, -0.4, 0.4]);
    }
  } else if (k === 'stand') {
    P.box(M.metalDark, f, [-0.03, 0.03, 0, 1.5, -0.03, 0.03]);
    for (const y of [0.3, 0.72, 1.14]) P.box(M.wood, f, [-0.3, 0.3, y - 0.025, y, -0.28, 0.28]);
    P.box(M.metalDark, f, [-0.25, 0.25, 0, 0.03, -0.25, 0.25]);
  } else if (k === 'promo') {
    P.box(M.red, f, [-0.42, 0.42, 0, 0.35, -0.26, 0.26]);
    P.box(M.red, f, [-0.42, 0.42, 0.35, 1.25, -0.26, -0.22]);
    P.box(M.yellow, f, [-0.42, 0.42, 0.8, 0.82, -0.22, 0.26]);
    P.box(M.metalDark, f, [-0.02, 0.02, 1.25, 1.7, -0.25, -0.22]);
  } else if (k === 'bin') {
    P.box(M.metalDark, f, [-0.4, 0.4, 0, 0.25, -0.3, 0.3]);
    for (const [a, b, c, d] of [[-0.4, 0.4, 0.28, 0.3], [-0.4, 0.4, -0.3, -0.28]]) P.box(M.metal, f, [a, b, 0.25, 0.72, c, d]);
    for (const [a, b] of [[-0.4, -0.38], [0.38, 0.4]]) P.box(M.metal, f, [a, b, 0.25, 0.72, -0.28, 0.28]);
    P.box(M.yellow, f, [-0.4, 0.4, 0.66, 0.72, 0.3, 0.31]);
  } else if (k === 'case') {
    P.box(M.counter, f, [-0.5, 0.5, 0, 0.3, -0.32, 0.32]);
    P.box(M.glass, f, [-0.5, 0.5, 0.3, 1.02, -0.32, 0.32]);
    P.box(M.glass, f, [-0.48, 0.48, 0.64, 0.66, -0.3, 0.3]);
    P.box(M.doorFrame, f, [-0.5, 0.5, 1.0, 1.02, -0.32, 0.32]);
    P.box(M.lamp, f, [-0.45, 0.45, 0.98, 1.0, -0.05, 0.05]);
  } else if (k === 'crate') {
    P.box(M.woodDark, f, [-0.5, 0.5, 0, 0.4, 0.0, 0.42]);
    P.box(M.woodDark, f, [-0.5, 0.5, 0, 0.7, -0.45, 0.0]);
    for (const si of f.slots) crateAround(P, M.wood, L.slots[si], 0.2);
  } else if (k === 'chest') {
    P.box(M.fridgeBody, f, [-0.9, 0.9, 0, 0.42, -0.42, 0.42]);
    P.box(M.fridgeBody, f, [-0.9, 0.9, 0.42, 0.85, 0.38, 0.42]);
    P.box(M.fridgeBody, f, [-0.9, 0.9, 0.42, 0.85, -0.42, -0.38]);
    P.box(M.fridgeBody, f, [-0.9, -0.86, 0.42, 0.85, -0.38, 0.38]);
    P.box(M.fridgeBody, f, [0.86, 0.9, 0.42, 0.85, -0.38, 0.38]);
    P.box(M.freezerIn, f, [-0.86, 0.86, 0.41, 0.42, -0.38, 0.38]);
    P.box(M.frost, f, [-0.86, 0.0, 0.84, 0.85, -0.38, 0.38]);
    P.box(M.frost, f, [0.0, 0.86, 0.86, 0.87, -0.38, 0.38]);
    P.box(M.black, f, [-0.9, 0.9, 0, 0.06, -0.4, 0.4]);
  } else if (k === 'pallet') {
    for (const x of [-0.45, 0, 0.45]) P.box(M.wood, f, [x - 0.05, x + 0.05, 0, 0.1, -0.4, 0.4]);
    for (let i = 0; i < 6; i++) P.box(M.wood, f, [-0.5, 0.5, 0.1, 0.14, -0.4 + i * 0.152, -0.4 + i * 0.152 + 0.1]);
  } else if (k === 'boxes') {
    for (const si of f.slots) crateAround(P, M.cardboard, L.slots[si], 0.32);
    P.box(M.cardboard, f, [-0.48, 0.48, 0.0, 0.04, -0.38, 0.38]);
    P.box(M.cardboard, f, [-0.48, 0.48, 0.4, 0.48, -0.38, 0.38]);
  } else if (k === 'counter' || k === 'till' || k === 'impulse' || k === 'coffee' || k === 'grill') {
    const wall = k === 'coffee' || k === 'grill';
    const z0 = wall ? -0.5 : -0.32, z1 = wall ? 0.1 : 0.32;
    if (!P.model(M, f, wall ? 'counter_wall' : 'counter')) {
      P.box(M.counter, f, [-0.5, 0.5, 0, 0.9, z0, z1]);
      P.box(M.counterTop, f, [-0.5, 0.5, 0.9, 0.95, z0 - 0.02, z1 + 0.03]);
    }
    if (k === 'till') {
      P.box(M.black, f, [-0.2, 0.2, 0.95, 1.05, -0.25, 0.1]);
      P.box(M.black, f, [-0.12, 0.12, 1.05, 1.32, -0.1, -0.06]);
      P.box(M.screen, f, [-0.1, 0.1, 1.08, 1.29, -0.06, -0.055]);
      P.box(M.black, f, [0.25, 0.42, 0.95, 1.0, 0.0, 0.2]);
    } else if (k === 'impulse') {
      for (const y of [0.95, 1.2]) P.box(M.metal, f, [-0.5, 0.5, y - 0.012, y, 0.1, 0.32]);
      P.box(M.metalDark, f, [-0.5, -0.48, 0.95, 1.45, 0.1, 0.32]);
      P.box(M.metalDark, f, [0.48, 0.5, 0.95, 1.45, 0.1, 0.32]);
      P.box(M.red, f, [-0.5, 0.5, 1.42, 1.48, 0.1, 0.32]);
    } else if (k === 'coffee') {
      P.box(M.black, f, [-0.28, 0.28, 0.95, 1.6, -0.45, -0.05]);
      P.box(M.steel, f, [-0.1, 0.1, 1.1, 1.18, -0.05, 0.05]);
      P.box(M.screen, f, [-0.2, 0.2, 1.35, 1.5, -0.051, -0.049]);
    } else if (k === 'grill') {
      P.box(M.steel, f, [-0.45, 0.45, 0.95, 0.97, -0.4, 0.0]);
      for (let i = 0; i < 4; i++) { const g = new THREE.CylinderGeometry(0.02, 0.02, 0.84, 10); g.rotateZ(Math.PI / 2); g.translate(0, 0.98, -0.32 + i * 0.09); P.geo(M.steel, f, g); }
      P.box(M.glass, f, [-0.45, 0.45, 0.97, 1.25, -0.42, -0.4]);
      P.box(M.red, f, [-0.45, 0.45, 1.25, 1.32, -0.45, 0.0]);
    }
  } else if (k === 'locker') {
    P.box(M.locker, f, [-0.46, 0.46, 0.05, 1.9, -0.5, -0.02]);
    P.box(M.black, f, [-0.005, 0.005, 0.1, 1.85, -0.02, -0.015]);
    for (const x of [-0.08, 0.08]) P.box(M.steel, f, [x - 0.01, x + 0.01, 1.0, 1.15, -0.02, 0.0]);
  } else if (k === 'board') {
    P.box(M.cork, f, [-0.45, 0.45, 1.0, 1.9, -0.5, -0.46]);
    P.box(M.woodDark, f, [-0.47, 0.47, 0.98, 1.92, -0.5, -0.47]);
  } else if (k === 'monitor') {
    P.box(M.black, f, [-0.4, 0.4, 1.45, 1.95, -0.5, -0.42]);
    P.box(M.screen, f, [-0.37, 0.37, 1.48, 1.92, -0.42, -0.415]);
  } else if (k === 'workbench') {
    P.box(M.wood, f, [-0.5, 0.5, 0.86, 0.92, -0.5, 0.2]);
    for (const [x, z] of [[-0.46, -0.46], [0.42, -0.46], [-0.46, 0.14], [0.42, 0.14]]) P.box(M.metalDark, f, [x, x + 0.04, 0, 0.86, z, z + 0.04]);
    P.box(M.wood, f, [-0.46, 0.46, 0.2, 0.23, -0.46, 0.16]);
    P.box(M.metalDark, f, [0.25, 0.42, 0.92, 1.05, 0.05, 0.2]);
    P.box(M.pegboard, f, [-0.5, 0.5, 1.0, 1.9, -0.5, -0.47], 0.5);
  } else if (k === 'decon') {
    P.box(M.steel, f, [-0.42, 0.42, 0, 0.9, -0.5, 0.25]);
    P.box(M.metalDark, f, [-0.3, 0.3, 0.9, 1.25, -0.4, 0.15]);
    P.box(M.yellow, f, [-0.42, 0.42, 0.85, 0.9, 0.24, 0.27]);
    P.box(M.red, f, [0.32, 0.36, 0.9, 1.2, 0.1, 0.14]);
  } else if (k === 'cabinet') {
    P.box(M.metalDark, f, [-0.5, 0.5, 0, 2.0, -0.5, -0.45]);
    for (const x of [-0.5, 0.47]) P.box(M.metalDark, f, [x, x + 0.03, 0, 2.0, -0.5, 0.1]);
    for (const y of [0.05, 0.7, 1.35, 1.97]) P.box(M.metal, f, [-0.47, 0.47, y, y + 0.03, -0.45, 0.1]);
  } else if (k === 'armory') {                     // the wall board of the entrance hall; loadout.js puts the things and the tags on it
    P.box(M.pegboard, f, [-0.5, 0.5, 0.1, 2.2, -0.5, -0.47], 0.5);
    P.box(M.woodDark, f, [-0.5, 0.5, 0, 0.1, -0.5, -0.14]);
    P.box(M.woodDark, f, [-0.5, 0.5, 2.2, 2.24, -0.5, -0.12]);
    for (const y of WALL.rows) { P.box(M.wood, f, [-0.5, 0.5, y - 0.022, y, -0.47, -0.12]); P.box(M.woodDark, f, [-0.5, 0.5, y - 0.123, y - 0.022, -0.14, -0.12]); }
    if (f.v.end) P.box(M.woodDark, f, f.v.end < 0 ? [-0.53, -0.5, 0, 2.24, -0.5, -0.12] : [0.5, 0.53, 0, 2.24, -0.5, -0.12]);
  } else if (k === 'stall') {                      // an open locker
    P.box(M.locker, f, [-0.46, 0.46, 0.08, 1.88, -0.5, -0.48]);
    for (const x of [-0.46, 0.44]) P.box(M.locker, f, [x, x + 0.02, 0.08, 1.88, -0.48, -0.04]);
    P.box(M.locker, f, [-0.44, 0.44, 1.5, 1.88, -0.48, -0.06]);
    P.box(M.locker, f, [-0.46, 0.46, 1.88, 1.9, -0.5, -0.04]);
    P.box(M.black, f, [-0.46, 0.46, 0, 0.08, -0.5, -0.07]);
    for (const y of LOCKER.rows) P.box(M.metalDark, f, [-0.44, 0.44, y - 0.018, y, -0.48, -0.05]);
  } else if (k === 'dummy') { /* the practice target moves: loadout.js */
  } else if (k === 'toilet') {
    P.box(M.ceramic, f, [-0.18, 0.18, 0, 0.42, -0.3, 0.15]);
    P.box(M.ceramic, f, [-0.2, 0.2, 0.42, 0.8, -0.5, -0.3]);
  } else if (k === 'sink') {
    P.box(M.ceramic, f, [-0.28, 0.28, 0.75, 0.88, -0.5, -0.08]);
    P.box(M.steel, f, [-0.02, 0.02, 0.88, 1.0, -0.45, -0.4]);
    P.box(M.screen, f, [-0.25, 0.25, 1.2, 1.8, -0.5, -0.49]);
  }
}
function hangDoor(door, f, list) {      // hinged on the left edge of the cabinet
  const [hx, hz] = rot(f.dir, -0.46 * (f.sx || 1), 0.21);
  door.position.set(f.cx + hx, 0.2, f.cz + hz);
  door.rotation.y = f.dir * Math.PI / 2; door.scale.x = f.sx || 1;
  door.userData = { base: f.dir * Math.PI / 2, open: 0, fixture: f.i };
  list.push(door);
}
// thin walls around a slot box (wooden crates, cardboard boxes), in world space
function crateAround(P, mat, s, h) {
  const t = 0.012;
  const hw = s.w / 2 + t, hd = s.d / 2 + t;
  const fake = { cx: s.x, cz: s.z, dir: s.yaw };
  P.box(mat, fake, [-hw, hw, s.y - t, s.y, -hd, hd]);
  P.box(mat, fake, [-hw, hw, s.y, s.y + h, hd - t, hd]);
  P.box(mat, fake, [-hw, hw, s.y, s.y + h * 1.2, -hd, -hd + t]);
  P.box(mat, fake, [-hw, -hw + t, s.y, s.y + h, -hd, hd]);
  P.box(mat, fake, [hw - t, hw, s.y, s.y + h, -hd, hd]);
}
export const sectionColor = s => SECTIONS[s]?.color || '#888';
void DX; void DZ;
