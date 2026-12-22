// How the pieces of one stock slot are arranged (design 7.6). Pure: the generator uses it for the slot's capacity,
// the 3D builder for the piece positions, so both always agree. Index 0 is placed first; the highest index still
// present is the one removed first.
import { SHAPES, dimsOf } from '../data/shapes.js';
import { MODELS } from '../data/models.js';
import { SLOT_MAX } from '../data/fixtures.js';
import { hash32 } from '../core/rng.js';

// orientation: 0 standing (w,h,d)  1 standing turned 90 deg (d,h,w)  2 on its back, top towards -z (w,d,h)
//              3 on its side, top towards +x (h,w,d)
export function extents(dims, ori) {
  const [w, h, d] = dims;
  return ori === 0 ? [w, h, d] : ori === 1 ? [d, h, w] : ori === 2 ? [w, d, h] : [h, w, d];
}

// small things stand in an open cardboard display box at the front of the shelf (design 27.5). The result also has
// tray: { x, z, w, d (outer size), front, side, back (wall heights) } for the 3D side
export const TRAY_T = 0.003;
function inTray(it, slot, dims, max, salt) {
  const tr = MODELS[it.id].tray, e = extents(dims, tr.ori), T = TRAY_T;
  const gx = 0.004, gz = e[2] < 0.02 ? 0.012 : 0.004;                    // thin bars stand a little apart
  const nx = Math.min(tr.cols, Math.floor((slot.w - 0.02 - 2 * T - gx) / (e[0] + gx)));
  const nz = Math.min(tr.rows, Math.floor((slot.d - 0.02 - 2 * T - gz) / (e[2] + gz)));
  const ny = Math.min(tr.layers, Math.floor((slot.h - 0.02 - T) / e[1]));
  const cap = Math.min(max, nx * nz * ny);
  if (nx < 1 || nz < 1 || ny < 1) return null;
  const uz = Math.min(nz, Math.ceil(cap / (nx * ny))), uy = Math.ceil(cap / (nx * uz));
  const w = nx * (e[0] + gx) + gx + 2 * T, d = uz * (e[2] + gz) + gz + 2 * T, zf = slot.d / 2 - 0.01;
  const pts = [];
  let h = hash32(it.id, 77 + salt);
  const rnd = () => { h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0; h ^= h >>> 13; return (h >>> 0) / 4294967296; };
  for (let y = 0; y < uy; y++) for (let zr = 0; zr < uz; zr++) for (let xi = 0; xi < nx && pts.length < cap; xi++) {
    pts.push({ x: -w / 2 + T + gx + e[0] / 2 + xi * (e[0] + gx), y: T + e[1] * (y + 0.5) + 0.0005, z: zf - T - gz - e[2] / 2 - zr * (e[2] + gz), yaw: (rnd() - 0.5) * 0.03 });
  }
  const H = uy * e[1];
  return { ori: tr.ori, cap: pts.length, pts, ext: e, tray: { x: 0, z: zf - d / 2, w, d, front: H * 0.3, side: H * 0.5, back: Math.min(slot.h - 0.02, H * 1.15) } };
}

const LOOSE = { bin: 1, chest: 1, crate: 1 };
const TALL_IN_BIN = { bat: 1, longtool: 1, plank: 1, stick: 1 };
const cache = new Map();

// slot: {kind, w, d, h}; returns null when the item cannot go there, else {ori, cap, pts: [{x, y, z, yaw}]}
// (x, y, z) = piece centre in the slot's own frame (front = +z, y up from the slot floor)
export function pileFor(it, slot, salt = 0) {
  const key = it.id + '|' + slot.kind + '|' + slot.w + '|' + slot.d + '|' + slot.h + '|' + salt;
  if (cache.has(key)) return cache.get(key);
  const r = compute(it, slot, salt);
  cache.set(key, r);
  return r;
}

function compute(it, slot, salt) {
  const sh = SHAPES[it.shape], k = slot.kind, dims = dimsOf(it);
  const max = SLOT_MAX[k] || 12;
  if (k === 'shelf' && MODELS[it.id]?.tray) { const r = inTray(it, slot, dims, max, salt); if (r) return r; }
  let oris = [0, 1, 2, 3];
  if (k === 'hook' || k === 'grill') oris = [0];
  else if (k === 'rack') oris = [3];
  else if (k === 'pallet') oris = [0, 1];
  const loose = !!LOOSE[k];
  const stack = loose || k === 'pallet' || !!sh.stack;
  const gap = loose ? 0.004 : 0.008;
  let best = null;
  for (const o of oris) {
    const e = extents(dims, o);
    let H = slot.h;
    if (k === 'bin' && o === 0 && TALL_IN_BIN[it.shape]) H = 1.7;      // long things stand upright in a basket bin
    if (k === 'hook') {
      if (e[0] > slot.w + 0.08 || e[1] > slot.h + 0.06 || e[2] > 0.3) continue;
      best = { ori: 0, nx: 1, nz: 1, ny: 1, e, cap: 1, score: 1 };
      break;
    }
    const nx = Math.floor((slot.w + gap + 0.001) / (e[0] + gap));
    const nz = Math.floor((slot.d + gap + 0.001) / (e[2] + gap));
    let ny = stack ? Math.floor((H + 0.001) / e[1]) : (e[1] <= H + 0.001 ? 1 : 0);
    if (TALL_IN_BIN[it.shape] && k === 'bin') ny = Math.min(ny, 1);
    const cap = Math.min(max, nx * nz * ny);
    if (cap < 1) continue;
    const score = cap * (o === 0 ? 1.3 : 1);
    if (!best || score > best.score) best = { ori: o, nx, nz, ny, e, cap, score };
  }
  if (!best) return null;
  const { ori, nx, nz, ny, e, cap } = best;
  // grid actually used: shelves fill the width first (front-facing), loose piles spread over the floor
  let ux, uz, uy;
  if (loose) {
    ux = Math.min(nx, Math.max(1, Math.ceil(Math.sqrt(cap * nx / Math.max(1, nz)))));
    uz = Math.min(nz, Math.ceil(cap / ux));
  } else {
    ux = Math.min(nx, cap);
    uz = Math.min(nz, Math.ceil(cap / ux));
  }
  uy = Math.min(ny, Math.ceil(cap / (ux * uz)));
  const sx = k === 'hook' ? 0 : slot.w / ux, sz = slot.d / uz;
  const pts = [];
  let h = hash32(it.id, 77 + salt);
  const rnd = () => { h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0; h ^= h >>> 13; return (h >>> 0) / 4294967296; };
  for (let y = 0; y < uy && pts.length < cap; y++) {
    for (let zr = 0; zr < uz && pts.length < cap; zr++) {
      for (let xi = 0; xi < ux && pts.length < cap; xi++) {
        const jx = loose ? (rnd() - 0.5) * Math.max(0, sx - e[0]) * 0.8 : 0;
        const jz = loose ? (rnd() - 0.5) * Math.max(0, sz - e[2]) * 0.8 : 0;
        const yaw = loose ? (rnd() - 0.5) * 0.7 : (rnd() - 0.5) * 0.06;
        const px = k === 'hook' ? 0 : -slot.w / 2 + sx * (xi + 0.5) + jx;
        const pz = slot.d / 2 - sz * (zr + 0.5) + jz;                       // row 0 = front
        const py = k === 'hook' ? slot.h - e[1] / 2 : e[1] * (y + 0.5) + (loose && y > 0 ? -0.004 : 0);
        pts.push({ x: px, y: py, z: pz, yaw });
      }
    }
  }
  return { ori, cap: pts.length, pts, ext: e };
}
