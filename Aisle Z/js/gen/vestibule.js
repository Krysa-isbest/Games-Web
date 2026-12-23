// The entrance hall between the shop and the street (design 12 and 30): always the same room, 7 x 5 m, in the same format as
// a shop from generate.js, so the building, the physics and the aiming work on it unchanged. Pure data.
//   z = 0  the street door       x = 7  the door back to the shop (closed) and the practice target
//   x = 0  four open lockers     z = 5  the wall board with the team's storage, and the basket for cardboard
// More than generate.js gives: room, things [{type, k, b}] to aim at (player.js), target {x, z, body, head} boxes, wall
import { STORE } from '../config.js';

const W = 7, H = 5, OUT = 0.575;                             // OUT: middle of a wall fixture to the wall's middle line
// the wall board: five fixtures side by side, 24 places like in the storage. rows: height of the shelves, top one first
export const WALL = { cx: 3.4, cz: H - OUT, dir: 2, cells: 5, step: 0.625, rows: [1.66, 1.0, 0.34], spot: { w: 0.58, h: 0.5, d: 0.33 }, back: -0.465 };
// inside a locker: the backpack's places, four in a row
export const LOCKER = { cols: 4, step: 0.217, rows: [1.06, 0.58, 0.1], spot: { w: 0.205, h: 0.42, d: 0.4 }, back: -0.475 };
export const placeX = k => (k % STORE.cols - (STORE.cols - 1) / 2) * WALL.step;       // along the board, to the right of who looks at it
export const placeY = k => WALL.rows[Math.floor(k / STORE.cols)];

export function vestibule() {
  const fixtures = [], things = [];
  const add = (kind, cx, cz, dir, v = {}) => fixtures.push({ i: fixtures.length, kind, cx, cz, dir, v, cell: [Math.floor(cx), Math.floor(cz)], slots: [], section: null, region: 'V', group: -1 });
  for (let n = 0; n < 4; n++) {
    const z = 0.6 + n;
    add('stall', OUT, z, 1, { n });
    things.push({ type: 'locker', k: n, b: [0.07, 0, z - 0.46, 0.58, 1.9, z + 0.46] });
  }
  for (let n = 0; n < WALL.cells; n++) add('armory', WALL.cx + (WALL.cells - 1) / 2 - n, WALL.cz, WALL.dir, { end: n === 0 ? -1 : n === WALL.cells - 1 ? 1 : 0 });
  for (let k = 0; k < STORE.places; k++) {
    const x = WALL.cx - placeX(k), y = placeY(k);
    things.push({ type: 'place', k, b: [x - 0.305, y - 0.125, WALL.cz + 0.11, x + 0.305, y + 0.53, WALL.cz + 0.5] });
  }
  const tx = 6.1, tz = 3.1;
  add('dummy', tx, tz, 3);
  add('bin', 6.4, 4.5, 2);
  things.push({ type: 'dummy', k: 0, b: [tx - 0.1, 0.05, tz - 0.36, tx + 0.1, 1.76, tz + 0.36] });
  const spawn = [{ x: 5.7, z: 1.1 }, { x: 5.7, z: 2.0 }, { x: 4.8, z: 1.1 }, { x: 4.8, z: 2.0 }];
  spawn.door = { x: 4, z: 0, nx: 0, nz: 1 };
  return {
    room: 'vestibule', seed: 0, tier: null, mood: 'normal', w: W, h: H, letter: new Array(W * H).fill('V'),
    walls: [
      { ax: 0, az: 0, bx: 3, bz: 0, left: '#', right: 'V' }, { ax: 5, az: 0, bx: W, bz: 0, left: '#', right: 'V' },
      { ax: 0, az: H, bx: W, bz: H, left: 'V', right: '#' }, { ax: 0, az: 0, bx: 0, bz: H, left: '#', right: 'V' },
      { ax: W, az: 0, bx: W, bz: 1, left: 'V', right: '#' }, { ax: W, az: 2, bx: W, bz: H, left: 'V', right: '#' },
    ],
    doors: [{ axis: 'h', line: 0, from: 3, to: 5, kind: 'front', room: null, w: 2, x: 4, z: 0 }, { axis: 'v', line: W, from: 1, to: 2, kind: 'outer', room: null, w: 1, x: W, z: 1.5 }],
    fixtures, slots: [], groups: [], spawn, things,
    target: { x: tx, z: tz, dir: 3, body: [tx - 0.05, 0.1, tz - 0.36, tx + 0.05, 1.36, tz + 0.36], head: [tx - 0.05, 1.36, tz - 0.17, tx + 0.05, 1.76, tz + 0.17] },
    // where to stand for the board: one point per fixture
    wall: fixtures.filter(f => f.kind === 'armory').map(f => ({ x: f.cx, z: f.cz })),
  };
}
