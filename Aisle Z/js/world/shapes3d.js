// Product geometry (design 20.6): one low-poly geometry per base shape, centred on its bounding box, at the shape's
// proportions (shapes.js d). An item is drawn as its shape scaled to its length, with its own atlas cell (labels.js).
// UVs: 'lab' = the item label (cell v 0.16..1), 'side' = a thin strip of the label (body colour), 'cap' = the cap
// colour (cell v 0..0.12).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SHAPES } from '../data/shapes.js';

const LAB = [0, 0.16, 1, 1], SIDE = [0.03, 0.3, 0.09, 0.8], CAPR = [0.45, 0.02, 0.55, 0.1];
function mapUV(g, r) {
  g = g.index ? g.toNonIndexed() : g;
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, r[0] + uv.getX(i) * (r[2] - r[0]), r[1] + uv.getY(i) * (r[3] - r[1]));
  return g;
}
const lab = g => mapUV(g, LAB), side = g => mapUV(g, SIDE), cap = g => mapUV(g, CAPR);
const at = (g, x, y, z) => { g.translate(x, y, z); return g; };

// a box whose six faces each get a uv region (order +x -x +y -y +z -z)
function box(w, h, d, faces) {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  const uv = g.attributes.uv;
  for (let f = 0; f < 6; f++) {
    const r = faces[f] === 'lab' ? LAB : faces[f] === 'cap' ? CAPR : SIDE;
    for (let i = f * 6; i < f * 6 + 6; i++) uv.setXY(i, r[0] + uv.getX(i) * (r[2] - r[0]), r[1] + uv.getY(i) * (r[3] - r[1]));
  }
  return g;
}
// open cylinder side (label) + caps; theta starts at PI so the label centre (u 0.5) faces +z
function cyl(rt, rb, h, seg = 18, top = 'cap', bottom = 'cap', sideUV = 'lab') {
  const parts = [];
  const s = new THREE.CylinderGeometry(rt, rb, h, seg, 1, true, Math.PI, Math.PI * 2);
  parts.push(sideUV === 'lab' ? lab(s) : sideUV === 'cap' ? cap(s) : side(s));
  if (top) { const c = new THREE.CircleGeometry(rt, seg); c.rotateX(-Math.PI / 2); c.translate(0, h / 2, 0); parts.push(top === 'lab' ? lab(c) : cap(c)); }
  if (bottom) { const c = new THREE.CircleGeometry(rb, seg); c.rotateX(Math.PI / 2); c.translate(0, -h / 2, 0); parts.push(bottom === 'lab' ? lab(c) : cap(c)); }
  return merge(parts);
}
function ellipsoid(w, h, d, uv = 'lab', ws = 14, hs = 10) {
  const g = new THREE.SphereGeometry(0.5, ws, hs);
  g.scale(w, h, d);
  return uv === 'lab' ? lab(g) : uv === 'cap' ? cap(g) : side(g);
}
function merge(parts) {
  const g = mergeGeometries(parts.map(p => (p.index ? p.toNonIndexed() : p)), false);
  for (const p of parts) p.dispose();
  return g;
}
// soft pillow (bags, sacks): a box with segments whose sides bulge and whose top and bottom pinch
function pillow(w, h, d) {
  const g = box(w, h, d, ['side', 'side', 'side', 'side', 'lab', 'lab']);
  const p = g.attributes.position;
  // add segments by subdividing is costly; instead squeeze the top and bottom edges toward the middle in z
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / (h / 2);
    if (Math.abs(y) > 0.99) p.setZ(i, p.getZ(i) * 0.35);
  }
  g.computeVertexNormals();
  return g;
}

const B = {
  box: ([w, h, d]) => box(w, h, d, ['side', 'side', 'side', 'side', 'lab', 'lab']),
  topbox: ([w, h, d]) => box(w, h, d, ['side', 'side', 'lab', 'side', 'side', 'side']),
  cyl: ([w, h]) => cyl(w / 2, w / 2, h),
  cylTop: ([w, h]) => cyl(w / 2, w / 2, h, 22, 'lab', 'cap', 'side'),
  bottle: ([w, h], neck = 0.3, body = 0.6) => {
    const r = w / 2, y0 = -h / 2;
    const bodyH = h * body, shH = h * 0.14, neckH = h * (1 - body - 0.14 - 0.05), capH = h * 0.05;
    return merge([
      at(cyl(r, r, bodyH, 16, null, 'cap', 'lab'), 0, y0 + bodyH / 2, 0),
      at(cyl(r * neck * 1.1, r, shH, 16, null, null, 'side'), 0, y0 + bodyH + shH / 2, 0),
      at(cyl(r * neck, r * neck * 1.1, neckH, 12, null, null, 'side'), 0, y0 + bodyH + shH + neckH / 2, 0),
      at(cyl(r * neck * 1.15, r * neck * 1.15, capH, 12, 'cap', null, 'cap'), 0, h / 2 - capH / 2, 0),
    ]);
  },
  pet: ([w, h]) => B.bottle([w, h], 0.38, 0.66),
  jar: ([w, h]) => merge([at(cyl(w / 2, w / 2, h * 0.84, 18, null, 'cap', 'lab'), 0, -h * 0.08, 0), at(cyl(w * 0.47, w * 0.47, h * 0.16, 18, 'cap', null, 'cap'), 0, h / 2 - h * 0.08, 0)]),
  spray: ([w, h]) => merge([at(cyl(w / 2, w / 2, h * 0.78, 16, null, 'cap', 'lab'), 0, -h * 0.11, 0), at(cyl(w * 0.32, w * 0.45, h * 0.22, 12, 'cap', null, 'cap'), 0, h / 2 - h * 0.11, 0)]),
  carton: ([w, h, d]) => merge([at(box(w, h * 0.88, d, ['lab', 'lab', 'side', 'side', 'lab', 'lab']), 0, -h * 0.06, 0), at(box(w, h * 0.12, d * 0.3, ['side', 'side', 'side', 'side', 'side', 'side']), 0, h / 2 - h * 0.06, 0), at(cyl(w * 0.14, w * 0.14, h * 0.05, 10, 'cap', null, 'cap'), 0, h * 0.4, d * 0.25)]),
  blister: ([w, h, d]) => merge([at(box(w, h, d * 0.2, ['side', 'side', 'side', 'side', 'lab', 'lab']), 0, 0, -d * 0.4), at(box(w * 0.6, h * 0.5, d * 0.8, ['cap', 'cap', 'cap', 'cap', 'cap', 'cap']), 0, -h * 0.12, d * 0.1)]),
  bag: ([w, h, d]) => pillow(w, h, d),
  loaf: ([w, h, d]) => {
    const g = new THREE.SphereGeometry(0.5, 14, 10); g.scale(w, h * 1.6, d);
    const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, Math.max(p.getY(i), -h * 0.45));
    g.computeVertexNormals();
    return squash(lab(g), h);
  },
  ball: ([w, h, d]) => ellipsoid(w, h, d, 'lab', 12, 8),
  veg: ([w, h, d]) => ellipsoid(w, h, d, 'lab', 10, 8),
  pot: ([w, h]) => merge([cyl(w / 2, w / 2 * 0.96, h * 0.8, 20, 'lab', 'lab', 'lab'), at(cyl(w / 2 * 1.02, w / 2 * 1.02, h * 0.08, 20, 'cap', null, 'cap'), 0, h * 0.44, 0),
    at(box(w * 0.16, h * 0.08, w * 0.08, Array(6).fill('cap')), w * 0.55, h * 0.25, 0), at(box(w * 0.16, h * 0.08, w * 0.08, Array(6).fill('cap')), -w * 0.55, h * 0.25, 0)]),
  pan: ([w, h, d]) => {
    const r = w / 2;
    const disc = cyl(r, r * 0.92, d, 20, 'lab', 'lab', 'lab'); disc.rotateX(Math.PI / 2); disc.translate(0, -h / 2 + r, 0);
    return merge([disc, at(box(w * 0.12, h - w, d * 0.5, Array(6).fill('cap')), 0, -h / 2 + w + (h - w) / 2, 0)]);
  },
  tool: ([w, h, d]) => merge([at(cyl(d * 0.42, d * 0.48, h * 0.86, 8, 'lab', 'lab', 'lab'), 0, -h * 0.07, 0), at(box(w, h * 0.14, d, Array(6).fill('cap')), 0, h / 2 - h * 0.07, 0)]),
  longtool: ([w, h, d]) => merge([at(cyl(0.018 * h / 1.2, 0.02 * h / 1.2, h * 0.88, 8, 'lab', 'lab', 'lab'), 0, -h * 0.06, 0), at(box(w, h * 0.12, d, Array(6).fill('cap')), 0, h / 2 - h * 0.06, 0)]),
  blade: ([w, h, d]) => merge([at(box(w * 0.55, h * 0.36, d * 1.6, Array(6).fill('lab')), 0, -h / 2 + h * 0.18, 0), at(taper(box(w, h * 0.64, d * 0.6, Array(6).fill('cap')), h * 0.64), 0, h / 2 - h * 0.32, 0)]),
  bat: ([w, h]) => merge([cyl(w / 2, w * 0.18, h * 0.96, 12, 'lab', null, 'lab'), at(cyl(w * 0.3, w * 0.3, h * 0.04, 10, null, 'cap', 'cap'), 0, -h / 2 + h * 0.02, 0)]),
  plush: ([w, h, d]) => merge([at(ellipsoid(w * 0.9, h * 0.6, d), 0, -h * 0.2, 0), at(ellipsoid(w * 0.62, h * 0.4, d * 0.75), 0, h * 0.28, 0),
    at(ellipsoid(w * 0.2, h * 0.14, d * 0.3, 'lab', 8, 6), w * 0.24, h * 0.44, 0), at(ellipsoid(w * 0.2, h * 0.14, d * 0.3, 'lab', 8, 6), -w * 0.24, h * 0.44, 0),
    at(ellipsoid(w * 0.16, h * 0.08, d * 0.2, 'cap', 8, 6), 0, h * 0.24, d * 0.36)]),
  crate: ([w, h, d]) => {
    const parts = [box(w, h * 0.82, d, ['lab', 'lab', 'side', 'side', 'lab', 'lab'])];
    parts[0].translate(0, -h * 0.09, 0);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) parts.push(at(cyl(w * 0.04, w * 0.05, h * 0.18, 6, 'cap', null, 'cap'), (i - 1.5) * w * 0.23, h / 2 - h * 0.09, (j - 1) * d * 0.3));
    return merge(parts);
  },
};
function taper(g, h) {        // narrow the top of a blade
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const k = (p.getY(i) / h) + 0.5; p.setX(i, p.getX(i) * (1 - 0.65 * Math.max(0, k))); }
  g.computeVertexNormals();
  return g;
}
function squash(g, h) { g.computeBoundingBox(); const bb = g.boundingBox; g.translate(0, -(bb.min.y + bb.max.y) / 2, 0); const s = h / (bb.max.y - bb.min.y); g.scale(1, s, 1); return g; }

// geometry kind per shape name
const KIND = {
  can: 'cyl', dcan: 'cyl', tin: 'cylTop', tub: 'cylTop', tube: 'cyl', disc: 'cylTop',
  jar: 'jar', pjar: 'jar', spray: 'spray', bottle: 'bottle', wine: 'bottle', pet: 'pet', bigpet: 'pet',
  carton: 'carton', box: 'box', sbox: 'box', slim: 'topbox', fbox: 'topbox', appl: 'box', bigbox: 'box', tvbox: 'box',
  device: 'box', flat: 'box', pack: 'box', tp: 'box', plank: 'box', tray: 'topbox',
  blister: 'blister', bag: 'bag', sack: 'bag', bigsack: 'bag',
  loaf: 'loaf', roll: 'loaf', stick: 'loaf', fruit: 'ball', ball: 'ball', veg: 'veg',
  pot: 'pot', pan: 'pan', tool: 'tool', longtool: 'longtool', blade: 'blade', bat: 'bat', plush: 'plush', crate: 'crate',
};
// what the surface looks like (material class in stockview.js)
export const FINISH = {
  bottle: 'glass', wine: 'glass', jar: 'glass', can: 'metal', dcan: 'metal', tin: 'metal', spray: 'metal', pot: 'metal', pan: 'metal',
  pet: 'gloss', bigpet: 'gloss', pjar: 'gloss', blister: 'gloss', device: 'gloss', tvbox: 'paper',
};
const cache = new Map();
export function shapeGeometry(shape) {
  let g = cache.get(shape);
  if (g) return g;
  const d = SHAPES[shape].d;
  const kind = KIND[shape] || 'box';
  g = (B[kind] || B.box)(d);
  if (shape === 'wine') { g.dispose(); g = B.bottle(d, 0.26, 0.56); }
  g.computeBoundingBox(); g.computeBoundingSphere();
  cache.set(shape, g);
  return g;
}
export const maxDim = shape => Math.max(...SHAPES[shape].d);
