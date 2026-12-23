// The street outside the shop (design 13.1 and 31): always the same map, 120 x 120 m. Pure data, in the format of a layout from
// generate.js as far as the rest of the game asks for it (no walls, fixtures or slots), plus
//   surf    one letter per square metre: g grass, r road, k car park, p pavement
//   props   what stands around, world/street.js draws it
//   blocks  {x0, z0, x1, z1, h}: everything you cannot walk through; the physics and the zombies' path finding use the same list
//   nests   where zombies come from
// x to the east, z to the south. The shop is in the north and looks south, over its forecourt to the road.
// The path finding works on whole metres and asks at the middle of each square: thin things stand on .5, gaps are 2 m or wider.
export const SIZE = 120;
export const SHOP = { x0: 50, z0: 12, x1: 70, z1: 24, h: 4.4, door: 60 };
export const HOUSES = [
  { x0: 20, z0: 56, x1: 32, z1: 66, h: 3.3, wall: 0x8a8272, roof: 0x4a2f28, door: 26, lit: [1] },
  { x0: 78, z0: 56, x1: 92, z1: 67, h: 3.5, wall: 0x6f7d80, roof: 0x33383d, door: 85, lit: [] },
];
const FENCES = [[2, 14], [17, 24], [28, 44], [48, 56], [64, 76], [79, 83], [87, 99], [107, 118]];      // along z = 52.5
export const LAMPS = [[14.5, 38.5], [36.5, 38.5], [60.5, 38.5], [82.5, 38.5], [104.5, 38.5], [26.5, 50.5], [72.5, 50.5]];
const TREES = [[8.5, 30.5], [14.5, 20.5], [24.5, 12.5], [40.5, 14.5], [80.5, 14.5], [92.5, 18.5], [106.5, 30.5], [112.5, 12.5], [10.5, 62.5], [40.5, 60.5], [50.5, 72.5], [62.5, 60.5],
  [70.5, 78.5], [96.5, 74.5], [112.5, 64.5], [20.5, 84.5], [36.5, 92.5], [56.5, 98.5], [84.5, 96.5], [110.5, 98.5], [6.5, 104.5], [98.5, 112.5], [44.5, 110.5]];
const HEDGES = [[52, 58, 56.5], [66, 74, 56.5], [36, 44, 69.5], [96, 99, 60.5]];                         // x from, x to, z
const NESTS = [[20.5, 18.5], [16.5, 43.5], [36.5, 56.5], [44.5, 64.5], [58.5, 68.5], [70.5, 64.5], [96.5, 54.5], [103.5, 43.5], [104.5, 24.5], [98.5, 12.5], [24.5, 33.5], [34.5, 8.5]];

export function street() {
  const surf = new Array(SIZE * SIZE).fill('g'), blocks = [], props = [];
  const paint = (x0, z0, x1, z1, c) => { for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) surf[z * SIZE + x] = c; };
  const block = (x0, z0, x1, z1, h) => blocks.push({ x0, z0, x1, z1, h });
  paint(0, 38, SIZE, 40, 'p'); paint(0, 48, SIZE, 50, 'p');
  paint(100, 48, 106, SIZE, 'r'); paint(0, 40, SIZE, 48, 'r');
  paint(48, 24, 72, 38, 'p'); paint(72, 25, 98, 38, 'k');
  for (const h of HOUSES) paint(h.door - 1, 50, h.door + 1, h.z0, 'p');

  block(SHOP.x0, SHOP.z0, SHOP.x1, SHOP.z1, SHOP.h);
  for (const h of HOUSES) { block(h.x0, h.z0, h.x1, h.z1, h.h + 2); props.push({ kind: 'house', ...h }); }
  for (const [a, b] of FENCES) { block(a, 52.44, b, 52.56, 1.35); props.push({ kind: 'fence', x0: a, x1: b, z: 52.5 }); }
  for (const [x, z] of LAMPS) { block(x - 0.1, z - 0.1, x + 0.1, z + 0.1, 5); props.push({ kind: 'lamp', x, z }); }
  TREES.forEach(([x, z], n) => { block(x - 0.22, z - 0.22, x + 0.22, z + 0.22, 3); props.push({ kind: 'tree', x, z, n }); });
  for (const [a, b, z] of HEDGES) { block(a, z - 0.4, b, z + 0.4, 1.15); props.push({ kind: 'hedge', x0: a, x1: b, z }); }
  // beside the shop: the dumpster; further on the shed
  block(46.4, 18.6, 48.8, 20, 1.35); props.push({ kind: 'dumpster', x0: 46.4, z0: 18.6, x1: 48.8, z1: 20 });
  block(30, 22, 34, 26, 2.6); props.push({ kind: 'shed', x0: 30, z0: 22, x1: 34, z1: 26 });
  // the bus stop: a glass back and two sides, a bench, the sign on its pole
  block(38.45, 35.44, 42.55, 35.56, 2.4); block(38.45, 35.44, 38.55, 36.9, 2.4); block(42.45, 35.44, 42.55, 36.9, 2.4); block(39.2, 35.75, 41.8, 36.15, 0.46);
  block(44.42, 37.42, 44.58, 37.58, 2.8); props.push({ kind: 'bus', x0: 38.45, x1: 42.55, z0: 35.44, z1: 36.9, px: 44.5, pz: 37.5 });
  for (const x of [52.4, 67.6]) block(x - 0.33, 24.42, x + 0.33, 25.08, 0.82);      // the litter bins by the shop windows
  // two cars: one parked, one left standing on the road. A low part and the cabin
  for (const c of [{ x: 79.5, z: 31, along: 'z', color: 0x7a2a26 }, { x: 33, z: 45.8, along: 'x', color: 0x9aa3a9 }]) {
    const L = 2.15, W = 0.9, z = c.along === 'z', box = (l0, l1, h) => (z ? block(c.x - W, c.z + l0, c.x + W, c.z + l1, h) : block(c.x + l0, c.z - W, c.x + l1, c.z + W, h));
    box(-L, L, 0.92); box(-1.0, 1.35, 1.48); props.push({ kind: 'car', ...c });
  }
  // the edge of the map: walls nobody sees
  block(-1, -1, 0.4, SIZE + 1, 14); block(SIZE - 0.4, -1, SIZE + 1, SIZE + 1, 14); block(-1, -1, SIZE + 1, 0.4, 14); block(-1, SIZE - 0.4, SIZE + 1, SIZE + 1, 14);

  const spawn = [{ x: 58.8, z: 26 }, { x: 61.2, z: 26 }, { x: 58.2, z: 27.4 }, { x: 61.8, z: 27.4 }];
  spawn.door = null;
  return { room: 'street', seed: 0, tier: null, mood: 'normal', w: SIZE, h: SIZE, letter: [], walls: [], doors: [], fixtures: [], slots: [], groups: [], spawn, things: [], wall: [],
    surf, props, blocks, nests: NESTS.map(([x, z]) => ({ x, z })) };
}
