// How an item is held and swung (design 6 and 26.9). Pure data, no three.js.
// Things with a handle stand upright in their model: the handle at the bottom, the side that strikes towards +x.
//   y     where the main hand holds, metres above the bottom of the item. Two hands: the lower one (left hand)
//   up    two hands: the upper one (right hand). free = also used by a one-handed item while the other hand is empty
//   x     sideways place of the handle, from the middle of the model
//   move  chop: from above | slash: from the side with the edge first | sweep: wide, from the shoulder | stab: straight
// Everything else has no handle ("body") and is swung as a clumsy push. How the hand holds it (hold):
//   two    both palms on the sides          hook   a bag: a fist around its top edge, it hangs
//   wrap   around the side, thumb in front   under  a box in the palm    pinch  small things between the fingers
//   bar    a fist around the middle of something long that lies    stick  the same for something thin that stands
import { dimsOf } from './shapes.js';

const GRIPS = {
  axe: { y: 0.13, x: -0.046, move: 'chop' }, fire_axe: { y: 0.11, up: 0.45, x: -0.01, move: 'chop' }, sledgehammer: { y: 0.12, up: 0.5, move: 'chop' },
  machete: { y: 0.1, x: -0.006, move: 'slash' }, hunting_knife: { y: 0.06, move: 'stab' }, shiv: { y: 0.045, move: 'stab' }, kitchen_knife: { y: 0.055, x: -0.008, move: 'stab' },
  crowbar: { y: 0.13, up: 0.34, free: 1, x: -0.044, move: 'chop' }, golf_club: { y: 0.09, up: 0.2, free: 1, x: -0.038, move: 'sweep' }, baseball_bat: { y: 0.07, up: 0.17, free: 1, move: 'sweep' },
  hammer: { y: 0.08, move: 'chop' }, saw: { y: 0.05, x: 0.021, move: 'slash' }, ruler: { y: 0.05, move: 'slash' }, plank: { y: 0.16, up: 0.52, face: 1, move: 'sweep' },
  bike_pump: { y: 0.12, move: 'chop' }, fishing_rod: { y: 0.09, up: 0.32, x: -0.026, move: 'sweep' }, shovel: { y: 0.14, up: 0.58, face: 1, move: 'sweep' }, rake: { y: 0.2, up: 0.7, x: -0.03, move: 'chop' },
  frying_pan: { y: 0.42, down: 1, face: 1, move: 'chop' }, torch: { y: 0.07, move: 'chop' }, water_pistol: null, dog_leash: null,
};
const BY_SHAPE = { longtool: { y: 0.13, up: 0.5, move: 'chop' }, blade: { y: 0.1, move: 'slash' }, bat: { y: 0.09, move: 'sweep' }, tool: { y: 0.09, move: 'chop' }, pan: { y: 0.42, down: 1, face: 1, move: 'chop' } };

const HOOK = new Set(['bag', 'sack', 'bigsack']), HOLD = { rope: 'hook', skipping_rope: 'hook', dog_leash: 'hook', jump_cables: 'hook', water_pistol: 'wrap', mug: 'wrap', lollipop: 'pinch', candles: 'pinch' };
function holdOf(it, w, h, d) {
  if (it.twoHanded) return 'two';
  if (HOLD[it.id]) return HOLD[it.id];
  if (HOOK.has(it.shape)) return 'hook';
  if (Math.max(w, h, d) <= 0.105 && Math.min(w, h, d) <= 0.035) return 'pinch';
  if (w > 2.2 * Math.max(h, d) && Math.max(h, d) <= 0.066) return 'bar';
  if (h > 2.2 * w && Math.max(w, d) <= 0.06) return 'stick';
  if (h < d * 0.9 || d > 0.112) return 'under';
  return 'wrap';
}

// a box or a pot this wide is carried in both arms while the other hand is empty
export const wideLoad = g => !!g.body && g.hold === 'under' && g.w > 0.2 && g.h > 0.06;

const cache = new Map();
// -> { body: true, hold, w, h, d } or { y, up, x, move, free, down, w, h, d }: y and up from the middle of the model.
// down = the handle is at the top of the model (a pan hangs by it), so it is held upside down.
// face = hits with its broad side (+z)
// st = 2: without its packaging it has another size
export function gripOf(it, st = 0) {
  const key = it.idx * 2 + (st === 2 ? 1 : 0);
  let g = cache.get(key);
  if (!g) {
    const [w, h, d] = dimsOf(it, st === 2 ? 2 : 0), r = it.id in GRIPS ? GRIPS[it.id] : BY_SHAPE[it.shape];
    g = r && h > w * 0.9 ? { ...r, x: r.x || 0, y: r.y - h / 2, up: r.up === undefined ? null : r.up - h / 2, w, h, d } : { body: true, move: 'push', hold: holdOf(it, w, h, d), w, h, d };
    if (!g.body && !it.twoHanded && !r.free) g.up = null;
    cache.set(key, g);
  }
  return g;
}
// seconds of one swing: light things are quick, heavy ones slow, two hands a little slower
export const swingTime = (kg, two) => (two ? 0.56 + 0.09 * Math.min(5, kg) : 0.4 + 0.1 * Math.min(3, kg));
// how far a swing reaches, metres from the eyes
export const swingReach = it => (it ? 0.95 + Math.min(0.75, it.len * 0.7) : 0.9);
