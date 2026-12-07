// Range 7: the base. Bunker 1 sits at the origin and looks north (-Z) over the range; the fenced
// compound lies south of it. Everything here is immune to blasts. Procedural shapes for now
// (Blender models replace them in Part 7); static parts are merged into a few meshes by material.
import * as THREE from 'three';
import { CREW_COLORS } from './crew.js';

// ---------- layout (metres; x east, z south, the range is -Z) ----------
export const FENCE = { x0: -330, x1: 330, z0: 70, z1: 770 };
export const GATE = { x0: -9, x1: 9 };              // the gap in the north fence
export const NO_BUILD = 30;                         // nothing may be placed this close to the fence
export const BUNKER_CLEAR = 12;                     // ...or to the bunker
export const BUNKER = { x0: -6, x1: 6, z0: -3.5, z1: 3.5, h: 2.8 }; // the room inside
export const COUNTER = { x: -40, z: 101.2, r: 3.2 }; // stand here to use the Quartermaster's window
export const HELIPADS = [{ x: 92, z: 100 }, { x: 127, z: 100 }, { x: 162, z: 100 }];
export const RUNWAY = { x: 255, z0: 110, z1: 740, w: 36 };
export const PLANE_PARK = { x: 255, z: 722 };
export const HAND_REACH = 60;                        // devices further than this from you come by air

export function spawnPoint(slot = 0) { return { x: -3.75 + (slot % 6) * 1.5, z: -1.2, yaw: 0 }; }
export function motorPool(slot = 0) { return { x: -142 + (slot % 6) * 9.5, z: 109, yaw: 0 }; }

export const BUILDINGS = [
  { id: 'qm', kind: 'shop', label: 'QUARTERMASTER', x: -40, z: 110, w: 20, d: 13, h: 5.5 },
  { id: 'cmd', kind: 'command', label: 'RANGE CONTROL', x: 30, z: 120, w: 24, d: 16, h: 7.5 },
  { id: 'radar', kind: 'radar', label: 'RADAR', x: 62, z: 165, w: 8, d: 8, h: 12 },
  { id: 'atc', kind: 'atc', label: 'TOWER', x: 212, z: 160, w: 9, d: 9, h: 20 },
  { id: 'mess', kind: 'hall', label: 'MESS HALL', x: -92, z: 215, w: 28, d: 18, h: 5.5 },
  { id: 'bk1', kind: 'barracks', label: 'BARRACKS A', x: -205, z: 185, w: 38, d: 12, h: 4.4 },
  { id: 'bk2', kind: 'barracks', label: 'BARRACKS B', x: -205, z: 222, w: 38, d: 12, h: 4.4 },
  { id: 'bk3', kind: 'barracks', label: 'BARRACKS C', x: -205, z: 259, w: 38, d: 12, h: 4.4 },
  { id: 'hq', kind: 'office', label: 'HEADQUARTERS', x: -22, z: 215, w: 30, d: 16, h: 8 },
  { id: 'hg1', kind: 'hangar', label: 'HANGAR 1', x: 172, z: 262, w: 44, d: 46, h: 15 },
  { id: 'hg2', kind: 'hangar', label: 'HANGAR 2', x: 172, z: 338, w: 44, d: 46, h: 15 },
  { id: 'ws', kind: 'workshop', label: 'WORKSHOP', x: 62, z: 262, w: 32, d: 22, h: 7 },
  { id: 'fuel', kind: 'tanks', label: 'FUEL FARM', x: -225, z: 455, w: 62, d: 62, h: 11 },
  { id: 'water', kind: 'watertower', label: 'WATER', x: -75, z: 370, w: 10, d: 10, h: 26 },
  { id: 'mast', kind: 'mast', label: 'COMMS MAST', x: 25, z: 380, w: 7, d: 7, h: 60 },
  { id: 'gen', kind: 'shed', label: 'GENERATORS', x: 80, z: 440, w: 22, d: 12, h: 5 },
  { id: 'ig1', kind: 'igloo', label: 'MAGAZINE 1', x: -185, z: 655, w: 16, d: 24, h: 6.5 },
  { id: 'ig2', kind: 'igloo', label: 'MAGAZINE 2', x: -135, z: 655, w: 16, d: 24, h: 6.5 },
  { id: 'ig3', kind: 'igloo', label: 'MAGAZINE 3', x: -85, z: 655, w: 16, d: 24, h: 6.5 },
  { id: 'booth', kind: 'booth', label: 'GATE', x: 15, z: 80, w: 4, d: 4, h: 3 },
];
export const WATCHTOWERS = [[FENCE.x0 + 5, FENCE.z0 + 5], [FENCE.x1 - 5, FENCE.z0 + 5], [FENCE.x0 + 5, FENCE.z1 - 5], [FENCE.x1 - 5, FENCE.z1 - 5], [-24, FENCE.z0 + 6], [24, FENCE.z0 + 6]];
// ground strips: x0, x1, z0, z1, kind
export const ROADS = [
  [-2.5, 2.5, 4.3, 70, 'gravel'],                // track: gate to the bunker's back door
  [-5, 5, 70, 760, 'asphalt'],                   // main road
  [-160, 237, 130, 140, 'asphalt'],              // cross road
  [-155, -145, 140, 640, 'asphalt'],             // west road
  [-195, -60, 620, 630, 'asphalt'],              // to the magazines
  [-190, -155, 445, 455, 'asphalt'],             // to the fuel farm
  [5, 150, 300, 310, 'asphalt'],                 // to the hangars
  [-152, -86, 100, 124, 'concrete'],             // motor pool
  [74, 180, 84, 116, 'concrete'],                // helipads
  [194, 237, 230, 370, 'concrete'],              // hangar aprons
  [-58, -22, 96, 104, 'concrete'],               // in front of the Quartermaster
];

// ---------- queries ----------
export function insideFence(x, z, m = 0) { return x > FENCE.x0 - m && x < FENCE.x1 + m && z > FENCE.z0 - m && z < FENCE.z1 + m; }
export function inBunker(p) { return p.x > BUNKER.x0 && p.x < BUNKER.x1 && p.z > BUNKER.z0 && p.z < BUNKER.z1 && p.y < 4; }
// devices may not be put down in the base or right next to the bunker
export function noBuild(x, z) { return Math.hypot(x, z) < BUNKER_CLEAR || insideFence(x, z, NO_BUILD); }
// the base is immune: a blast this close leaves no crater under it (r: the crater radius)
export function noCrater(x, z, r) { return Math.hypot(x, z) < BUNKER_CLEAR + r * 1.6 || insideFence(x, z, r * 1.6 + 8); }
export function nearCounter(p) { return Math.hypot(p.x - COUNTER.x, p.z - COUNTER.z) < COUNTER.r; }

// ---------- collision: axis-aligned boxes on the ground ----------
export const COLLIDERS = [];
function solid(x0, x1, z0, z1, h) { COLLIDERS.push({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), h }); }
{
  // bunker: walls with the slit in front, the door at the back, sandbags and the desk inside
  solid(-6.8, 6.8, -5.7, -3.5, 3.5);                // front wall + sandbags
  solid(-6.8, -6, -4.3, 4.3, 3.5); solid(6, 6.8, -4.3, 4.3, 3.5);
  solid(-6.8, -1.1, 3.5, 4.3, 3.5); solid(1.1, 6.8, 3.5, 4.3, 3.5);
  solid(-5.6, 5.6, -3.5, -2.85, 1);                 // the desk under the slit
  for (const b of BUILDINGS) solid(b.x - b.w / 2, b.x + b.w / 2, b.z - b.d / 2, b.z + b.d / 2, b.h);
  solid(-50, -30, 102.8, 103.5, 1.1);               // Quartermaster counter
  // fence, with the gate gap in the north side
  const F = FENCE, t = 0.25;
  solid(F.x0, GATE.x0, F.z0 - t, F.z0 + t, 3); solid(GATE.x1, F.x1, F.z0 - t, F.z0 + t, 3);
  solid(F.x0, F.x1, F.z1 - t, F.z1 + t, 3);
  solid(F.x0 - t, F.x0 + t, F.z0, F.z1, 3); solid(F.x1 - t, F.x1 + t, F.z0, F.z1, 3);
  for (const [x, z] of WATCHTOWERS) solid(x - 2, x + 2, z - 2, z + 2, 10);
}

// Push a circle (radius r) at feet position p out of every box it is in (p.y below the box top).
// Returns true when something was hit.
export function collide(p, r) {
  let hit = false;
  for (const c of COLLIDERS) {
    if (p.y > c.h - 0.3) continue;
    const x0 = c.x0 - r, x1 = c.x1 + r, z0 = c.z0 - r, z1 = c.z1 + r;
    if (p.x <= x0 || p.x >= x1 || p.z <= z0 || p.z >= z1) continue;
    const dl = p.x - x0, dr = x1 - p.x, dn = p.z - z0, ds = z1 - p.z;
    const m = Math.min(dl, dr, dn, ds);
    if (m === dl) p.x = x0; else if (m === dr) p.x = x1; else if (m === dn) p.z = z0; else p.z = z1;
    hit = true;
  }
  return hit;
}

// ---------- building the meshes ----------
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
function M(x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) {
  return _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz));
}

// Merges many small shapes into one mesh with vertex colours
class Batch {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.uv = []; }
  add(geo, m4, color) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(m4);
    const p = g.attributes.position.array, n = g.attributes.normal.array, uv = g.attributes.uv ? g.attributes.uv.array : null;
    const c = new THREE.Color(color);
    for (let i = 0; i < p.length; i++) { this.pos.push(p[i]); this.nor.push(n[i]); }
    for (let i = 0; i < p.length / 3; i++) { this.col.push(c.r, c.g, c.b); this.uv.push(uv ? uv[i * 2] : 0, uv ? uv[i * 2 + 1] : 0); }
    g.dispose();
  }
  mesh(mat, shadows = true) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat);
    m.castShadow = shadows; m.receiveShadow = true;
    return m;
  }
}
const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 20),
  cyl8: new THREE.CylinderGeometry(1, 1, 1, 8),
  arch: new THREE.CylinderGeometry(1, 1, 1, 28, 1, false, 0, Math.PI),
  cone4: new THREE.CylinderGeometry(0, 1, 1, 4),
  plane: new THREE.PlaneGeometry(1, 1),
  sph: new THREE.SphereGeometry(1, 16, 10),
};
// a box by its bounds
function blk(b, x0, x1, y0, y1, z0, z1, color) { b.add(G.box, M((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, 0, x1 - x0, y1 - y0, z1 - z0), color); }
function cylY(b, x, y0, y1, z, r, color, geo = G.cyl) { b.add(geo, M(x, (y0 + y1) / 2, z, 0, r, y1 - y0, r), color); }
// a gable roof (ridge along x or z) over a box top at height y
function gable(b, x, z, w, d, y, rise, color, alongX = true) {
  const g = new THREE.BufferGeometry();
  const hw = alongX ? w / 2 : d / 2, hd = alongX ? d / 2 : w / 2;
  // ridge along local x; slopes toward +-z
  const v = [
    -hw, 0, -hd, hw, 0, -hd, hw, rise, 0, -hw, 0, -hd, hw, rise, 0, -hw, rise, 0,   // north slope
    -hw, 0, hd, -hw, rise, 0, hw, rise, 0, -hw, 0, hd, hw, rise, 0, hw, 0, hd,        // south slope
    -hw, 0, -hd, -hw, rise, 0, -hw, 0, hd,                                              // gable ends
    hw, 0, -hd, hw, 0, hd, hw, rise, 0,
  ];
  // the list above winds inward: swap two corners of each triangle so the faces point out
  for (let i = 0; i < v.length; i += 9) for (let k = 0; k < 3; k++) { const t = v[i + 3 + k]; v[i + 3 + k] = v[i + 6 + k]; v[i + 6 + k] = t; }
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  b.add(g, M(x, y, z, alongX ? 0 : Math.PI / 2, 1.04, 1, 1.06), color);
  g.dispose();
}

// canvas signs (redrawn once the stencil font has loaded)
const signs = [];
function signTexture(draw, w, h) {
  if (typeof document === 'undefined' || !document.createElement) return null;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext && c.getContext('2d');
  if (!g) return null;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  const redraw = () => { g.clearRect(0, 0, w, h); draw(g, w, h); t.needsUpdate = true; };
  redraw();
  signs.push(redraw);
  return t;
}
function plate(lines, { bg = '#25291a', fg = '#efe8d8', stripe = true, accent = '#f2c230' } = {}) {
  return (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    if (stripe) {
      g.save(); g.beginPath(); g.rect(0, 0, w, h * 0.12); g.clip();
      for (let x = -h; x < w + h; x += 28) { g.fillStyle = accent; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 14, 0); g.lineTo(x + 14 - h * 0.12, h * 0.12); g.lineTo(x - h * 0.12, h * 0.12); g.fill(); }
      g.restore();
    }
    g.strokeStyle = 'rgba(239,232,216,.35)'; g.lineWidth = 4; g.strokeRect(6, 6, w - 12, h - 12);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    const n = lines.length;
    lines.forEach((l, i) => {
      const big = i === 0;
      g.font = `${big ? '' : ''}${Math.round(h * (big ? (n > 1 ? 0.34 : 0.5) : 0.17))}px ${big ? '"Black Ops One", Impact' : '"Share Tech Mono", monospace'}, sans-serif`;
      const y = n === 1 ? h * 0.56 : big ? h * 0.42 : h * (0.42 + 0.27 * i);
      g.fillText(l, w / 2, y, w - 30);
    });
  };
}
function addSign(group, tex, x, y, z, w, h, ry = 0) {
  if (!tex) return;
  const m = new THREE.Mesh(G.plane, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, metalness: 0.05 }));
  m.position.set(x, y, z); m.rotation.y = ry; m.scale.set(w, h, 1);
  m.castShadow = false; m.receiveShadow = true;
  group.add(m);
  return m;
}

function chainLinkTexture() {
  return signTexture((g, w, h) => {
    g.strokeStyle = 'rgba(190,195,190,0.95)'; g.lineWidth = 2;
    for (let i = -h; i < w + h; i += 16) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke();
      g.beginPath(); g.moveTo(i + h, 0); g.lineTo(i, h); g.stroke();
    }
  }, 64, 64);
}
function helipadTexture() {
  return signTexture((g, w, h) => {
    g.fillStyle = '#7c7a72'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#efe8d8'; g.lineWidth = 10; g.beginPath(); g.arc(w / 2, h / 2, w * 0.4, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#efe8d8'; g.font = `${Math.round(h * 0.5)}px "Black Ops One", Impact, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('H', w / 2, h * 0.53);
    g.strokeStyle = '#f2c230'; g.lineWidth = 6; g.strokeRect(5, 5, w - 10, h - 10);
  }, 256, 256);
}
function runwayTexture() {
  return signTexture((g, w, h) => {
    g.fillStyle = '#34342f'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2000; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.04})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    g.fillStyle = '#e9e6dc';
    for (let y = 120; y < h - 120; y += 40) g.fillRect(w / 2 - 1.5, y, 3, 22);    // centre line
    for (const y0 of [8, h - 40]) for (let k = 0; k < 8; k++) { const x = 8 + k * (w - 16) / 8; if (k === 3 || k === 4) continue; g.fillRect(x + 1, y0, (w - 16) / 8 - 4, 32); } // thresholds
    g.fillRect(4, 0, 2, h); g.fillRect(w - 6, 0, 2, h);
    g.font = '30px "Black Ops One", Impact, sans-serif'; g.textAlign = 'center';
    g.save(); g.translate(w / 2, 70); g.fillText('36', 0, 12); g.restore();
    g.save(); g.translate(w / 2, h - 70); g.rotate(Math.PI); g.fillText('18', 0, 12); g.restore();
  }, 64, 1024);
}

// which Blender model stands for each building kind (assets.js); a missing one keeps the procedural look
const GLB_FOR = { shop: 'quartermaster', command: 'command', radar: 'radar', atc: 'atc', hall: 'messhall', office: 'hq', barracks: 'barracks',
  hangar: 'hangar', workshop: 'workshop', tanks: 'fuelfarm', watertower: 'watertower', mast: 'mast', shed: 'generators', igloo: 'magazine', booth: 'gatebooth' };

// A: the loaded models (assets.js), or nothing for the procedural base. weather(obj): grime for a model.
export function buildBase(scene, A = null, weather = null) {
  const group = new THREE.Group();
  group.name = 'base';
  const blds = [];              // models that can fall down (the Tsar ending): { obj, x, z, h, t, tx, tz }
  const glowMats = new Set();   // their beacon materials, blinked with the mast's
  let dish = null;              // the radar's turning dish (model)
  const addGlb = (name, x, z, h, ry = 0, falls = true) => {
    const o = A?.has(name) ? A.clone(name) : null;
    if (!o) return null;
    o.position.set(x, 0, z);
    o.rotation.y = ry;
    group.add(o);
    weather?.(o);
    o.traverse(c => { if (c.isMesh) for (const m of Array.isArray(c.material) ? c.material : [c.material]) if (/^beacon/i.test(m.name || '')) glowMats.add(m); });
    if (falls) blds.push({ obj: o, x, z, h, t: -1, tx: 0, tz: 0 });
    return o;
  };
  const B = { con: new Batch(), met: new Batch(), win: new Batch(), lit: new Batch(), gnd: new Batch() };
  const C = {
    concrete: 0xb9b19c, concreteDark: 0x8f8875, sand: 0xc6a77a, bag: 0xc9b48c, earth: 0xa8895e,
    wall: 0xcfc3a4, wallTan: 0xbfa77d, olive: 0x5b6138, oliveDark: 0x3f4428, roof: 0x7b7a6e, roofRust: 0x8a5b3c,
    steel: 0x9aa0a4, white: 0xe6e4dc, red: 0xb3261e, dark: 0x2a2c27, door: 0x3d4233, asphalt: 0x3b3b36, gravel: 0x9c8c70, pad: 0x8c897f,
  };

  // ----- bunker 1 -----
  if (addGlb('bunker', 0, 0, 3.5, 0, false)) { /* the model */ }
  else {
    const b = B.con;
    blk(b, -6.8, 6.8, 0, 1.35, -4.3, -3.5, C.concrete);           // front wall below the slit
    blk(b, -6.8, 6.8, 1.95, 2.8, -4.3, -3.5, C.concrete);         // above the slit
    blk(b, -6.8, -4.8, 1.35, 1.95, -4.3, -3.5, C.concrete);
    blk(b, 4.8, 6.8, 1.35, 1.95, -4.3, -3.5, C.concrete);
    for (const x of [-1.6, 1.6]) blk(b, x - 0.12, x + 0.12, 1.35, 1.95, -4.3, -3.5, C.concreteDark); // slit posts
    blk(b, -6.8, -6, 0, 2.8, -3.5, 4.3, C.concrete); blk(b, 6, 6.8, 0, 2.8, -3.5, 4.3, C.concrete);
    blk(b, -6.8, -1.1, 0, 2.8, 3.5, 4.3, C.concrete); blk(b, 1.1, 6.8, 0, 2.8, 3.5, 4.3, C.concrete);
    blk(b, -1.1, 1.1, 2.2, 2.8, 3.5, 4.3, C.concrete);            // door lintel
    blk(b, -7.3, 7.3, 2.8, 3.5, -4.8, 4.8, C.concreteDark);        // roof slab
    blk(b, -6, 6, 0, 0.04, -3.5, 3.5, 0x6d685a);                   // floor
    blk(b, -5.6, 5.6, 0.95, 1.02, -3.5, -2.85, 0x5a5546);          // desk top
    blk(b, -5.6, 5.6, 0, 0.95, -3.4, -3.25, 0x4a4639);             // desk front
    // sandbags in front (staggered rows) and on the roof edge
    for (let row = 0; row < 4; row++) for (let k = 0; k < 18; k++) {
      const x = -6.6 + k * 0.78 + (row % 2) * 0.39;
      if (x > 6.6) continue;
      b.add(G.box, M(x, 0.16 + row * 0.3, -4.95 + row * 0.1, (k % 3 - 1) * 0.05, 0.74, 0.28, 1.2 - row * 0.2), row % 2 ? C.bag : 0xbfa982);
    }
    for (let k = 0; k < 18; k++) b.add(G.box, M(-6.6 + k * 0.78, 3.62, -4.5, 0.04 * (k % 2), 0.74, 0.26, 0.5), C.bag);
    // gear on the desk: field telephone, detonator box, binoculars
    blk(B.met, -3.2, -2.8, 1.02, 1.2, -3.3, -3.0, C.oliveDark);
    blk(B.met, 2.2, 2.9, 1.02, 1.28, -3.35, -2.95, C.olive);
    blk(B.lit, 2.45, 2.65, 1.28, 1.31, -3.2, -3.1, 0xff3a20);
    for (const x of [-4.2, 4.2]) { cylY(B.met, x, 1.02, 1.6, -3.2, 0.06, C.dark); blk(B.met, x - 0.18, x + 0.18, 1.55, 1.7, -3.35, -3.1, C.dark); }
    // lamp
    blk(B.lit, -0.4, 0.4, 2.72, 2.78, -0.2, 0.2, 0xfff0c0);
  }

  // ----- buildings -----
  for (const bd of BUILDINGS) {
    const { x, z, w, d, h } = bd, x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
    const model = addGlb(GLB_FOR[bd.kind], x, z, h);
    if (model) {
      if (bd.kind === 'radar') model.traverse(o => { if (o.name === 'Dish') dish = o; });
      continue;
    }
    const b = B.con;
    switch (bd.kind) {
      case 'shop': {
        blk(b, x0, x1, 0, h, z0, z1, C.wallTan);
        blk(B.met, x0 - 0.3, x1 + 0.3, h, h + 0.35, z0 - 0.3, z1 + 0.3, C.roof);
        // service window, counter, awning, shelves inside the window
        blk(B.win, x - 6, x + 6, 1.1, 2.9, z0 - 0.02, z0 + 0.02, 0x23261c);
        blk(b, x - 10, x + 10, 0, 1.1, z0 - 0.7, z0, C.concreteDark);
        blk(B.met, x - 7, x + 7, 3.2, 3.35, z0 - 2.6, z0, C.olive);
        for (let k = 0; k < 4; k++) blk(B.met, x - 6.4 + k * 3.4, x - 6.2 + k * 3.4, 1.1, 3.25, z0 - 2.5, z0 - 2.3, C.dark);
        for (let k = 0; k < 3; k++) blk(B.met, x - 5.5, x + 5.5, 1.5 + k * 0.5, 1.56 + k * 0.5, z0 + 0.04, z0 + 0.6, C.oliveDark);
        // crates stacked by the side
        for (let k = 0; k < 5; k++) blk(B.met, x1 + 0.4 + (k % 2) * 1.3, x1 + 1.6 + (k % 2) * 1.3, Math.floor(k / 2) * 1.1, Math.floor(k / 2) * 1.1 + 1.05, z0 + 1 + (k % 3), z0 + 2.2 + (k % 3), k % 2 ? C.olive : C.oliveDark);
        break;
      }
      case 'command': {
        blk(b, x0, x1, 0, h, z0, z1, C.wall);
        blk(b, x0 - 0.2, x1 + 0.2, h, h + 0.6, z0 - 0.2, z1 + 0.2, C.concreteDark);
        blk(B.win, x0 + 1, x1 - 1, 4.4, 6.2, z0 - 0.03, z0 + 0.03, 0x2a3a44);
        blk(B.win, x0 + 1, x1 - 1, 1.2, 2.6, z0 - 0.03, z0 + 0.03, 0x2a3a44);
        for (let k = 0; k < 3; k++) blk(B.met, x0 + 3 + k * 5, x0 + 5.5 + k * 5, h + 0.6, h + 1.8, z + 2, z + 4.5, C.steel); // AC units
        cylY(B.met, x1 - 3, h + 0.6, h + 14, z1 - 3, 0.12, C.steel, G.cyl8);
        blk(B.met, x - 1.6, x + 1.6, 0, 2.4, z0 - 0.08, z0 + 0.02, C.door);
        break;
      }
      case 'radar': {
        blk(b, x0, x1, 0, 3, z0, z1, C.concrete);
        for (const [lx, lz] of [[x0 + 0.6, z0 + 0.6], [x1 - 0.6, z0 + 0.6], [x0 + 0.6, z1 - 0.6], [x1 - 0.6, z1 - 0.6]]) cylY(B.met, lx, 3, 9, lz, 0.18, C.steel, G.cyl8);
        blk(B.met, x0, x1, 9, 9.4, z0, z1, C.steel);
        break;
      }
      case 'atc': {
        blk(b, x0 + 1.5, x1 - 1.5, 0, h - 4, z0 + 1.5, z1 - 1.5, C.wall);
        blk(B.win, x0, x1, h - 4, h - 1, z0, z1, 0x3a5060);
        for (const [lx, lz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) blk(b, lx - 0.2, lx + 0.2, h - 4, h - 1, lz - 0.2, lz + 0.2, C.wall);
        blk(b, x0 - 0.5, x1 + 0.5, h - 1, h - 0.4, z0 - 0.5, z1 + 0.5, C.concreteDark);
        cylY(B.met, x, h - 0.4, h + 4, z, 0.08, C.steel, G.cyl8);
        blk(B.lit, x - 0.15, x + 0.15, h + 4, h + 4.3, z - 0.15, z + 0.15, 0xff2a10);
        break;
      }
      case 'hall': case 'office': {
        blk(b, x0, x1, 0, h, z0, z1, bd.kind === 'hall' ? C.wallTan : C.wall);
        if (bd.kind === 'hall') gable(B.met, x, z, w, d, h, 2.6, C.roofRust);
        else blk(b, x0 - 0.2, x1 + 0.2, h, h + 0.5, z0 - 0.2, z1 + 0.2, C.concreteDark);
        const n = Math.floor(w / 4);
        for (let k = 0; k < n; k++) {
          const wx = x0 + 2 + k * (w - 4) / Math.max(1, n - 1);
          for (const fz of [z0 - 0.03, z1 + 0.03]) {
            blk(B.win, wx - 0.7, wx + 0.7, 1.4, 2.6, fz - 0.02, fz + 0.02, 0x2b3640);
            if (bd.kind === 'office') blk(B.win, wx - 0.7, wx + 0.7, 4.6, 5.8, fz - 0.02, fz + 0.02, 0x2b3640);
          }
        }
        blk(B.met, x - 1.2, x + 1.2, 0, 2.3, z0 - 0.1, z0 + 0.02, C.door);
        break;
      }
      case 'barracks': {
        blk(b, x0, x1, 0.4, h, z0, z1, C.wall);
        blk(b, x0 - 0.3, x1 + 0.3, 0, 0.4, z0 - 0.3, z1 + 0.3, C.concreteDark);
        gable(B.met, x, z, w, d, h, 2.2, C.roof);
        for (let k = 0; k < 8; k++) {
          const wx = x0 + 2.5 + k * (w - 5) / 7;
          for (const fz of [z0 - 0.03, z1 + 0.03]) blk(B.win, wx - 0.6, wx + 0.6, 1.5, 2.6, fz - 0.02, fz + 0.02, 0x2b3640);
        }
        blk(B.met, x1 - 0.02, x1 + 0.1, 0.4, 2.6, z - 0.9, z + 0.9, C.door);
        break;
      }
      case 'hangar': {
        // arched roof along x, doors facing the runway (+x)
        B.met.add(G.arch, M(x, 0, z, 0, 1, 1, 1).multiply(new THREE.Matrix4().makeScale(w, h, d / 2)).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2)), C.roof);
        blk(B.met, x1 - 0.1, x1 + 0.15, 0, h * 0.8, z - d * 0.38, z + d * 0.38, C.oliveDark);
        for (let k = 1; k < 6; k++) blk(B.met, x1 + 0.15, x1 + 0.25, 0, h * 0.8, z - d * 0.38 + k * d * 0.76 / 6 - 0.1, z - d * 0.38 + k * d * 0.76 / 6 + 0.1, C.dark);
        blk(b, x0 - 0.5, x1 + 0.5, 0, 0.5, z0 - 0.5, z1 + 0.5, C.concreteDark);
        break;
      }
      case 'workshop': case 'shed': {
        blk(b, x0, x1, 0, h, z0, z1, bd.kind === 'shed' ? C.concrete : C.wallTan);
        gable(B.met, x, z, w, d, h, bd.kind === 'shed' ? 1.2 : 2.4, C.roofRust, false);
        blk(B.met, x - 5, x + 5, 0, h * 0.75, z0 - 0.1, z0 + 0.02, C.dark);
        if (bd.kind === 'shed') for (let k = 0; k < 3; k++) cylY(B.met, x0 + 4 + k * 6, h, h + 3, z + 2, 0.35, C.dark, G.cyl8);
        break;
      }
      case 'tanks': {
        // bund wall and four tanks
        blk(b, x0, x1, 0, 1.2, z0, z0 + 0.6, C.concrete); blk(b, x0, x1, 0, 1.2, z1 - 0.6, z1, C.concrete);
        blk(b, x0, x0 + 0.6, 0, 1.2, z0, z1, C.concrete); blk(b, x1 - 0.6, x1, 0, 1.2, z0, z1, C.concrete);
        for (const [tx, tz] of [[-14, -14], [14, -14], [-14, 14], [14, 14]]) {
          cylY(B.met, x + tx, 0, 10, z + tz, 9.5, C.white);
          B.met.add(G.sph, M(x + tx, 10, z + tz, 0, 9.5, 1.4, 9.5), C.white);
          cylY(B.met, x + tx, 3, 3.6, z + tz, 9.6, C.red);
        }
        blk(B.met, x - 20, x + 20, 1.5, 1.9, z - 0.3, z + 0.3, C.steel);
        break;
      }
      case 'watertower': {
        for (const [lx, lz] of [[-3.5, -3.5], [3.5, -3.5], [-3.5, 3.5], [3.5, 3.5]]) cylY(B.met, x + lx, 0, 18, z + lz, 0.25, C.steel, G.cyl8);
        cylY(B.met, x, 18, 25, z, 5, C.olive);
        B.met.add(G.cone4, M(x, 26, z, Math.PI / 4, 5.6, 2, 5.6), C.oliveDark);
        break;
      }
      case 'mast': {
        for (let k = 0; k < 6; k++) {
          const y0 = k * 10, r0 = 2.6 - k * 0.38, r1 = 2.6 - (k + 1) * 0.38;
          B.met.add(new THREE.CylinderGeometry(r1, r0, 10, 3, 1, true), M(x, y0 + 5, z), k % 2 ? C.white : C.red);
        }
        blk(b, x0, x1, 0, 0.6, z0, z1, C.concrete);
        break;
      }
      case 'igloo': {
        B.con.add(G.arch, M(x, 0, z, 0, 1, 1, 1).multiply(new THREE.Matrix4().makeScale(w / 2, h, d)).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2)), C.earth);
        blk(b, x - w / 2 - 1, x + w / 2 + 1, 0, h + 0.4, z0 - 0.6, z0, C.concrete);
        blk(B.met, x - 2, x + 2, 0, 3.2, z0 - 0.7, z0 - 0.6, C.door);
        break;
      }
      case 'booth': {
        blk(b, x0, x1, 0, 1.1, z0, z1, C.wall);
        blk(B.win, x0, x1, 1.1, 2.4, z0, z1, 0x3a5060);
        blk(B.met, x0 - 0.4, x1 + 0.4, 2.4, 2.8, z0 - 0.4, z1 + 0.4, C.roof);
        break;
      }
    }
  }

  // posts for the danger sign by the bunker, and a line of barrels marking the edge of the range
  for (const x of [11.9, 14.1]) cylY(B.met, x, 0, 2.3, -4.05, 0.05, C.steel, G.cyl8);
  for (let k = 0; k < 9; k++) {
    const x = -48 + k * 12;
    cylY(B.met, x, 0, 0.9, -14, 0.3, k % 2 ? C.red : C.white);
  }

  // ----- watchtowers -----
  for (const [x, z] of WATCHTOWERS) {
    if (addGlb('watchtower', x, z, 10)) continue;
    for (const [lx, lz] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) cylY(B.met, x + lx, 0, 7, z + lz, 0.12, C.steel, G.cyl8);
    blk(B.con, x - 2.2, x + 2.2, 7, 7.3, z - 2.2, z + 2.2, C.concreteDark);
    blk(B.con, x - 2.2, x + 2.2, 7.3, 8.3, z - 2.2, z - 2.05, C.wall); blk(B.con, x - 2.2, x + 2.2, 7.3, 8.3, z + 2.05, z + 2.2, C.wall);
    blk(B.con, x - 2.2, x - 2.05, 7.3, 8.3, z - 2.2, z + 2.2, C.wall); blk(B.con, x + 2.05, x + 2.2, 7.3, 8.3, z - 2.2, z + 2.2, C.wall);
    for (const [px, pz] of [[-2.1, -2.1], [2.1, -2.1], [-2.1, 2.1], [2.1, 2.1]]) blk(B.con, x + px - 0.1, x + px + 0.1, 8.3, 9.6, z + pz - 0.1, z + pz + 0.1, C.wall);
    B.met.add(G.cone4, M(x, 10.1, z, Math.PI / 4, 3.6, 1, 3.6), C.roof);
  }

  // ----- motor pool carport -----
  {
    const x0 = -150, x1 = -88, z0 = 103, z1 = 118;
    for (const x of [x0 + 1, (x0 + x1) / 2, x1 - 1]) for (const z of [z0 + 0.5, z1 - 0.5]) cylY(B.met, x, 0, 4.2, z, 0.14, C.steel, G.cyl8);
    blk(B.met, x0, x1, 4.2, 4.45, z0 - 1, z1 + 0.5, C.olive);
  }

  // ----- the fence: posts, chain link, barbed arms -----
  const F = FENCE;
  const runs = [[F.x0, F.z0, GATE.x0, F.z0], [GATE.x1, F.z0, F.x1, F.z0], [F.x1, F.z0, F.x1, F.z1], [F.x1, F.z1, F.x0, F.z1], [F.x0, F.z1, F.x0, F.z0]];
  const linkTex = chainLinkTexture();
  for (const [ax, az, bx, bz] of runs) {
    const len = Math.hypot(bx - ax, bz - az), n = Math.ceil(len / 6);
    const ang = Math.atan2(-(bz - az), bx - ax);
    for (let k = 0; k <= n; k++) {
      const t = k / n, px = ax + (bx - ax) * t, pz = az + (bz - az) * t;
      cylY(B.met, px, 0, 2.95, pz, 0.05, C.steel, G.cyl8);
    }
    if (linkTex) {
      const t = linkTex.clone(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(len / 1.2, 2.4 / 1.2); t.needsUpdate = true;
      const mesh = new THREE.Mesh(G.plane, new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.6, depthWrite: true }));
      mesh.position.set((ax + bx) / 2, 1.25, (az + bz) / 2); mesh.rotation.y = ang; mesh.scale.set(len, 2.5, 1);
      group.add(mesh);
    }
  }
  // gate posts and sliding gate (open)
  for (const x of [GATE.x0, GATE.x1]) blk(B.con, x - 0.4, x + 0.4, 0, 3.2, F.z0 - 0.4, F.z0 + 0.4, C.wall);
  blk(B.met, GATE.x1 + 0.5, GATE.x1 + 18, 0.2, 2.4, F.z0 + 0.6, F.z0 + 0.7, C.steel);

  // ----- ground: roads, aprons, runway, helipads -----
  for (const [x0, x1, z0, z1, kind] of ROADS) {
    const col = kind === 'gravel' ? C.gravel : kind === 'concrete' ? C.pad : C.asphalt;
    B.gnd.add(G.plane, M((x0 + x1) / 2, kind === 'concrete' ? 0.05 : 0.04, (z0 + z1) / 2, 0, x1 - x0, z1 - z0, 1, -Math.PI / 2), col);
  }
  const groundMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const ground = B.gnd.mesh(groundMat, false);
  group.add(ground);
  const rwTex = runwayTexture();
  if (rwTex) {
    const rw = new THREE.Mesh(G.plane, new THREE.MeshStandardMaterial({ map: rwTex, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    rw.rotation.x = -Math.PI / 2; rw.position.set(RUNWAY.x, 0.06, (RUNWAY.z0 + RUNWAY.z1) / 2); rw.scale.set(RUNWAY.w, RUNWAY.z1 - RUNWAY.z0, 1);
    rw.receiveShadow = true;
    group.add(rw);
  }
  const hTex = helipadTexture();
  if (hTex) for (const p of HELIPADS) {
    const m = new THREE.Mesh(G.plane, new THREE.MeshStandardMaterial({ map: hTex, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    m.rotation.x = -Math.PI / 2; m.position.set(p.x, 0.07, p.z); m.scale.set(24, 24, 1); m.receiveShadow = true;
    group.add(m);
  }

  // ----- merged meshes -----
  const conMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
  const metMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.55 });
  const winMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.4, emissive: 0x0b1014 });
  const litMat = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0xffffff, emissiveIntensity: 1.2, roughness: 0.4 });
  group.add(B.con.mesh(conMat), B.met.mesh(metMat), B.win.mesh(winMat, false), B.lit.mesh(litMat, false));

  // ----- signs -----
  addSign(group, signTexture(plate(['BUNKER 1', 'OBSERVATION · SAFE ROOM']), 512, 160), 0, 2.45, 4.32, 2.6, 0.8, 0);
  addSign(group, signTexture(plate(['QUARTERMASTER', 'REQUISITIONS · ORDNANCE ISSUE']), 768, 192), -40, 4.35, 103.45, 9, 2.25, Math.PI);
  addSign(group, signTexture(plate(['RANGE 7', 'RESTRICTED AREA · AUTHORIZED PERSONNEL ONLY']), 1024, 192), 0, 4.6, F.z0 - 0.5, 14, 2.6, Math.PI);
  addSign(group, signTexture(plate(['MOTOR POOL']), 512, 128), -119, 5.2, 102.4, 6, 1.5, Math.PI);
  addSign(group, signTexture(plate(['RANGE CONTROL']), 512, 128), 30, 6.9, 111.95, 7, 1.75, Math.PI);
  addSign(group, signTexture(plate(['DANGER', 'LIVE FIRE RANGE · BLAST AREA'], { bg: '#8a1c10', accent: '#111' }), 512, 192), 13, 1.8, -4, 2.6, 1, Math.PI);
  for (const [i, bd] of BUILDINGS.filter(b => b.kind === 'hangar').entries()) addSign(group, signTexture(plate([String(i + 1)], { stripe: false, bg: '#3f4428' }), 128, 128), bd.x + bd.w / 2 + 0.3, bd.h * 0.62, bd.z, 4, 4, Math.PI / 2);
  if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) document.fonts.ready.then(() => signs.forEach(f => f()));

  // ----- moving parts: radar dish, windsock, mast beacons -----
  const radar = new THREE.Group();
  if (!dish) {
    const r = BUILDINGS.find(b => b.id === 'radar');
    radar.position.set(r.x, 9.4, r.z);
    const m = new THREE.MeshStandardMaterial({ color: 0xd9d7cf, roughness: 0.4, metalness: 0.5, side: THREE.DoubleSide });
    const dish = new THREE.Mesh(new THREE.SphereGeometry(4.5, 20, 8, 0, Math.PI * 2, 0, 0.75), m);
    dish.rotation.x = -Math.PI / 2 + 0.35; dish.position.set(0, 2.6, 0.8); dish.castShadow = true;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.35, 2.4, 10), m);
    post.position.y = 1.2; post.castShadow = true;
    radar.add(dish, post);
    group.add(radar);
  }
  const sock = new THREE.Group();
  {
    const p = HELIPADS[0];
    sock.position.set(p.x - 18, 0, p.z - 16);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 7, 8), new THREE.MeshStandardMaterial({ color: 0xcfcfc8, metalness: 0.6, roughness: 0.4 }));
    pole.position.y = 3.5; pole.castShadow = true;
    const cloth = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.18, 3.2, 12, 4, true), new THREE.MeshStandardMaterial({ color: 0xff6a10, roughness: 0.8, side: THREE.DoubleSide, emissive: 0x401000 }));
    cloth.rotation.z = Math.PI / 2; cloth.position.x = 1.6;
    const arm = new THREE.Group(); arm.position.y = 6.8; arm.add(cloth);
    sock.add(pole, arm);
    sock.userData.arm = arm;
    group.add(sock);
  }
  const mast = BUILDINGS.find(b => b.id === 'mast');
  const beaconMat = new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0xff2010, emissiveIntensity: 2 });
  for (const y of [30, 60.4]) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.4, 10, 8), beaconMat); m.position.set(mast.x, y, mast.z); group.add(m); }

  // a warm lamp inside Bunker 1, so the room (and its console) can be seen
  const lamp = new THREE.PointLight(0xffdcae, 9, 10, 2);
  lamp.position.set(0, 2.45, -0.4);
  group.add(lamp);
  // and a tall marker mast on the bunker roof with a flashing light, so it is easy to find from the range
  {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 9, 8), new THREE.MeshStandardMaterial({ color: 0xd8d4c8, metalness: 0.6, roughness: 0.4 }));
    pole.position.set(5.6, 3.5 + 4.5, 3.6);
    pole.castShadow = true;
    const flagM = new THREE.MeshStandardMaterial({ color: 0xff6a10, emissive: 0x802000, side: THREE.DoubleSide, roughness: 0.8 });
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.0), flagM);
    flag.position.set(5.6 + 0.82, 11.9, 3.6);
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), beaconMat);
    top.position.set(5.6, 12.6, 3.6);
    group.add(pole, flag, top);
  }
  scene.add(group);

  const sm = (x) => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
  return {
    group,
    buildings: blds,
    // the Tsar ending: every model the shock front (centred on gx, gz) has passed falls down, away from it.
    // onFall(b): once per building as it starts (main puts up the dust)
    collapse(gx, gz, shockR, onFall) {
      for (const b of blds) {
        if (b.t >= 0) continue;
        const d = Math.hypot(b.x - gx, b.z - gz);
        if (shockR < d) continue;
        b.t = 0;
        const k = 0.35 + 0.25 * Math.random();
        b.tx = -(b.z - gz) / d * k; b.tz = (b.x - gx) / d * k;   // the top leans away from ground zero
        onFall?.(b);
      }
    },
    restore() { for (const b of blds) { b.t = -1; b.obj.position.y = 0; b.obj.rotation.x = 0; b.obj.rotation.z = 0; b.obj.visible = true; } },
    // wind: { dir: Vector2, speed }
    update(dt, time, wind) {
      if (dish) dish.rotation.y += dt * 0.9;
      else radar.rotation.y += dt * 0.9;
      for (const b of blds) {
        if (b.t < 0) continue;
        b.t += dt;
        const e = sm(b.t / 2.6);
        b.obj.position.y = -b.h * 0.8 * e;
        b.obj.rotation.x = b.tx * e; b.obj.rotation.z = b.tz * e;
        if (b.t > 6) b.obj.visible = false;
      }
      const arm = sock.userData.arm;
      const want = Math.atan2(-wind.dir.y, wind.dir.x);            // the sock streams downwind
      let dy = want - arm.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      arm.rotation.y += dy * Math.min(1, dt * 1.5) + Math.sin(time * 3.1) * 0.004;
      arm.rotation.z = -1.2 / (1 + wind.speed * 0.35) + Math.sin(time * 2.3) * 0.03; // limp in light wind
      beaconMat.emissiveIntensity = (Math.sin(time * 3) > 0.2) ? 3 : 0.15;
      for (const m of glowMats) m.emissiveIntensity = beaconMat.emissiveIntensity;
    },
  };
}

// a jeep's crew colour (for its stripe and the map)
export const jeepColor = (slot) => CREW_COLORS[slot % CREW_COLORS.length];
