// Base shapes (design 20.6: about 300 items share about 30 shapes). Pure data, shared by the generator (pile
// capacity) and the 3D builder (geometry). d = proportions [w, h, d] in metres, h is up when the item stands on a shelf.
// An item's real size = d scaled so the longest side equals the item's length (items.js).
// Flags: stack = may be stacked in layers; hang = can hang on a hook; bulk = crate pallets only;
//        shelf = may stand on a shelf; bin = may go in a basket bin; glass = breakable glass (design 5.3)
import { MODELS } from './models.js';
export const SHAPES = {
  can:      { d: [0.075, 0.11, 0.075], geo: 'cyl', stack: 1, shelf: 1 },
  dcan:     { d: [0.066, 0.122, 0.066], geo: 'cyl', stack: 1, shelf: 1 },
  tin:      { d: [0.09, 0.05, 0.09], geo: 'cyl', stack: 1, shelf: 1 },
  tub:      { d: [0.1, 0.075, 0.1], geo: 'cyl', stack: 1, shelf: 1 },
  jar:      { d: [0.085, 0.12, 0.085], geo: 'jar', shelf: 1, glass: 1 },
  spray:    { d: [0.06, 0.2, 0.06], geo: 'spray', shelf: 1 },
  bottle:   { d: [0.065, 0.24, 0.065], geo: 'bottle', shelf: 1, glass: 1 },
  wine:     { d: [0.08, 0.31, 0.08], geo: 'bottle', shelf: 1, glass: 1 },
  pet:      { d: [0.08, 0.26, 0.08], geo: 'bottle', shelf: 1 },
  bigpet:   { d: [0.105, 0.32, 0.105], geo: 'bottle', shelf: 1 },
  carton:   { d: [0.07, 0.2, 0.07], geo: 'carton', shelf: 1 },
  box:      { d: [0.19, 0.28, 0.07], geo: 'box', shelf: 1 },
  sbox:     { d: [0.12, 0.07, 0.06], geo: 'box', stack: 1, shelf: 1 },
  fbox:     { d: [0.3, 0.05, 0.3], geo: 'box', stack: 1, shelf: 1 },
  appl:     { d: [0.32, 0.3, 0.24], geo: 'box', stack: 1, shelf: 1 },
  bigbox:   { d: [0.5, 0.36, 0.36], geo: 'box', stack: 1 },
  tvbox:    { d: [1.05, 0.68, 0.13], geo: 'box' },
  device:   { d: [0.09, 0.17, 0.025], geo: 'box', shelf: 1, hang: 1 },
  blister:  { d: [0.12, 0.2, 0.025], geo: 'blister', hang: 1, shelf: 1 },
  flat:     { d: [0.21, 0.3, 0.02], geo: 'box', shelf: 1 },
  bag:      { d: [0.2, 0.27, 0.08], geo: 'bag', shelf: 1, bin: 1 },
  sack:     { d: [0.16, 0.26, 0.09], geo: 'bag', shelf: 1 },
  bigsack:  { d: [0.32, 0.48, 0.16], geo: 'bag' },
  tube:     { d: [0.04, 0.18, 0.04], geo: 'cyl', shelf: 1 },
  tray:     { d: [0.2, 0.05, 0.14], geo: 'box', stack: 1, shelf: 1 },
  loaf:     { d: [0.26, 0.11, 0.12], geo: 'loaf', shelf: 1 },
  roll:     { d: [0.17, 0.05, 0.05], geo: 'loaf', shelf: 1, stack: 1 },
  fruit:    { d: [0.08, 0.08, 0.08], geo: 'ball', shelf: 1, stack: 1 },
  veg:      { d: [0.04, 0.04, 0.18], geo: 'veg', shelf: 1, stack: 1 },
  tp:       { d: [0.22, 0.2, 0.22], geo: 'box', shelf: 1, stack: 1 },
  pot:      { d: [0.24, 0.15, 0.24], geo: 'pot', shelf: 1 },
  pan:      { d: [0.27, 0.48, 0.05], geo: 'pan', hang: 1 },
  tool:     { d: [0.12, 0.32, 0.035], geo: 'tool', hang: 1 },
  longtool: { d: [0.22, 1.2, 0.05], geo: 'longtool', hang: 1, bin: 1 },
  blade:    { d: [0.06, 0.5, 0.012], geo: 'blade', hang: 1 },
  bat:      { d: [0.07, 0.85, 0.07], geo: 'bat', hang: 1, bin: 1 },
  ball:     { d: [0.22, 0.22, 0.22], geo: 'ball', bin: 1 },
  plush:    { d: [0.2, 0.26, 0.16], geo: 'plush', shelf: 1, bin: 1 },
  pjar:     { d: [0.085, 0.12, 0.085], geo: 'jar', shelf: 1 },
  stick:    { d: [0.6, 0.065, 0.065], geo: 'loaf', shelf: 1, bin: 1 },
  slim:     { d: [0.2, 0.045, 0.04], geo: 'box', shelf: 1, stack: 1, hang: 1 },
  disc:     { d: [0.27, 0.035, 0.27], geo: 'cyl', shelf: 1, stack: 1 },
  plank:    { d: [0.1, 1.2, 0.025], geo: 'box', bin: 1 },
  crate:    { d: [0.4, 0.29, 0.3], geo: 'crate', bulk: 1 },
  pack:     { d: [0.27, 0.33, 0.18], geo: 'box', bulk: 1 },
};

export const shapeOf = it => SHAPES[it.shape];
// the item's real size [w, h, d] in metres; st = 1 after its reaction (a popped bag), 2 = without its packaging. Items
// with a real model bring their own size (models.js), the others get their shape's proportions
export function dimsOf(it, st = 0) {
  const m = MODELS[it.id];
  if (m) return (st === 2 ? m.bare?.d : st && m.react?.d) || m.d;
  const p = SHAPES[it.shape].d, s = it.len / Math.max(p[0], p[1], p[2]);
  return [p[0] * s, p[1] * s, p[2] * s];
}
