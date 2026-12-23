// The movement of a swing as a few key poses (design 26.9). Used by your own arms (viewmodel.js); the other players'
// figures use strikeAngle(). A pose says where the main hand is and how the handle points:
//   [time 0..1, x, y, z, tip, lean, turn, twist, slide, ease]
//   tip   0 = handle upright, 1.57 = pointing away from you, below 0 = tipped back over the shoulder
//   lean  sideways, above 0 = to the left    turn  around you, above 0 = to the left
//   twist around the handle, 1.57 = the edge leads to the left
//   slide two hands: 0 = apart, 1 = the upper hand slid down to the lower one
//   ease  how the pose is reached: 'out' slows down (wind-up), 'in' speeds up (strike), 's' both
// Times and angles are the same at every frame rate: a pose depends only on how far the swing is.
export const REST = {
  one: [0.26, -0.27, -0.44, 0.5, 0.1, 0.1, 0, 0], stab: [0.25, -0.25, -0.42, 1.05, 0.05, 0.12, 0, 0],
  two: [0.0, -0.44, -0.42, 0.41, -0.51, 0, 0, 0], shoulder: [0.1, -0.4, -0.42, 0.15, -0.42, 0, 0, 0], push: [0.26, -0.18, -0.52, 0, 0, 0, 0, 0], push2: [0, 0, 0, 0, 0, 0, 0, 0], fist: [0.23, -0.25, -0.43, 0, 0, 0, 0, 0],
};
const HIT = 0.5;                                    // every strike lands at this part of its time
const MOVES = {
  chop: { rest: 'one', k: [[0.32, 0.31, -0.03, -0.34, -0.6, -0.16, 0, 0, 0, 'out'], [HIT, 0.1, -0.14, -0.58, 1.42, 0.12, 0.1, 0, 0, 'in'], [0.64, 0.05, -0.33, -0.52, 1.95, 0.16, 0.12, 0, 0, 'out']] },
  slash: { rest: 'one', k: [[0.32, 0.37, -0.05, -0.36, 0.8, -0.35, -1.15, 0.9, 0, 'out'], [HIT, 0.12, -0.15, -0.58, 1.38, 0, 0.05, 1.1, 0, 'in'], [0.66, -0.13, -0.29, -0.46, 1.6, 0, 1.05, 1.2, 0, 'out']] },
  sweep: { rest: 'one', k: [[0.32, 0.36, -0.12, -0.32, 0.95, -0.25, -1.7, 1.2, 0, 'out'], [HIT, 0.1, -0.17, -0.55, 1.4, 0, -0.05, 1.45, 0, 'in'], [0.68, -0.17, -0.22, -0.44, 1.35, 0, 1.25, 1.5, 0, 'out']] },
  stab: { rest: 'stab', k: [[0.34, 0.29, -0.2, -0.26, 1.3, 0, 0.1, 0, 0, 'out'], [HIT, 0.05, -0.12, -0.72, 1.52, 0, 0.04, 0, 0, 'in'], [0.6, 0.06, -0.13, -0.68, 1.5, 0, 0.04, 0, 0, 's']] },
  chop2: { rest: 'two', k: [[0.36, 0.1, -0.12, -0.4, -0.72, -0.35, 0, 0, 0.15, 'out'], [HIT, 0.01, -0.3, -0.44, 1.36, -0.03, 0, 0, 0.7, 'in'], [0.64, -0.02, -0.44, -0.42, 1.9, 0, 0.04, 0, 0.8, 'out']] },
  sweep2: { rest: 'shoulder', k: [[0.36, 0.26, -0.19, -0.34, 0.9, -0.2, -1.75, 1.2, 0, 'out'], [HIT, 0.04, -0.22, -0.46, 1.4, 0, -0.08, 1.5, 0, 'in'], [0.7, -0.2, -0.25, -0.38, 1.25, 0, 1.35, 1.6, 0, 'out']] },
  // things without a handle: x y z move the thing itself, tip turns it
  push: { rest: 'push', k: [[0.34, 0.3, -0.04, -0.42, -0.45, 0, -0.15, 0, 0, 'out'], [HIT, 0.08, -0.12, -0.76, 0.75, 0, 0.15, 0, 0, 'in'], [0.64, 0.06, -0.24, -0.68, 1.0, 0, 0.2, 0, 0, 'out']] },
  push2: { rest: 'push2', k: [[0.36, 0, 0.2, 0.05, -0.3, 0, 0, 0, 0, 'out'], [HIT, 0, 0.1, -0.3, 0.55, 0, 0, 0, 0, 'in'], [0.66, 0, -0.02, -0.26, 0.7, 0, 0, 0, 0, 'out']] },
  fist: { rest: 'fist', k: [[0.32, 0.29, -0.24, -0.27, 0, 0, 0, 0, 0, 'out'], [HIT, 0.03, -0.09, -0.74, 0, 0, 0, 0, 0, 'in'], [0.6, 0.05, -0.11, -0.7, 0, 0, 0, 0, 0, 's']] },
};
export const HIT_AT = HIT, WHOOSH_AT = 0.36;
// blocking (design 27.0h): the thing is held across in front of you. With both hands the pose is the left hand's
const BLOCK = { one: [0.21, -0.2, -0.42, 0.12, 1.2, 0.1, 0, 0], stab: [0.17, -0.17, -0.4, 0.1, 1.0, 0.1, 0, 0], two: [-0.21, -0.17, -0.44, 0.1, -1.32, 0, 0, 0], shoulder: [-0.21, -0.17, -0.44, 0.1, -1.32, 0, 0, 0],
  push: [0.13, -0.08, -0.42, 0.12, 0, 0.05, 0, 0], push2: [0, 0.17, 0.0, 0.1, 0, 0, 0, 0], fist: [0.13, -0.1, -0.37, 0, 0, 0, 0, 0] };
export const blockOf = name => BLOCK[MOVES[name].rest];
const EASE = { in: t => t * t * t * 0.55 + t * 0.45 * t, out: t => 1 - (1 - t) * (1 - t), s: t => t * t * (3 - 2 * t) };

export const restOf = name => REST[MOVES[name].rest];
// the pose of a swing at time a (0..1), written into out[0..7]. amp < 1 = calmer (reduce motion)
export function swingPose(name, a, out, amp = 1) {
  const M = MOVES[name], rest = REST[M.rest], ks = M.k;
  let i = 0; while (i < ks.length && a >= ks[i][0]) i++;
  const p = i ? ks[i - 1] : null, n = ks[i] || null, t0 = p ? p[0] : 0, t1 = n ? n[0] : 1;
  const e = EASE[n ? n[9] : 's'](Math.max(0, Math.min(1, (a - t0) / (t1 - t0))));
  for (let c = 0; c < 8; c++) {
    const from = p ? rest[c] + (p[c + 1] - rest[c]) * amp : rest[c], to = n ? rest[c] + (n[c + 1] - rest[c]) * amp : rest[c];
    out[c] = from + (to - from) * e;
  }
  return out;
}
// from the pose in out back to rest, for a swing that something stopped
export function mixRest(name, a, out) {
  const rest = REST[MOVES[name].rest], e = EASE.s(Math.max(0, Math.min(1, (a - HIT) / (1 - HIT))));
  for (let c = 0; c < 8; c++) out[c] += (rest[c] - out[c]) * e;
  return out;
}
// other players: how far forward the arms and the thing in them are turned, 0 = held normally (radians)
export function strikeAngle(a) {
  if (a <= 0 || a >= 1) return 0;
  if (a < 0.34) return -1.25 * EASE.out(a / 0.34);
  if (a < HIT) return -1.25 + 2.0 * EASE.in((a - 0.34) / (HIT - 0.34));
  return 0.75 * (1 - EASE.s((a - HIT) / (1 - HIT)));
}
