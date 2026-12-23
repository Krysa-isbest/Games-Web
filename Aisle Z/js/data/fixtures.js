// Fixture kinds (design 7.4). Pure data shared by the generator (slots) and the 3D builder (look + colliders).
// Local frame: origin = centre of the fixture's cells on the floor, local x = along the fixture, front = +z.
// One cell = 1 m. A wall-mounted fixture has its back against the wall at local z = -0.5.
// body: [x0, x1, z0, z1, height] in local metres (the collider box).
// mount: 'wall' (placed against a wall, facing away), 'island' (free-standing), 'fixed' variants never hold stock.
// faces: local directions whose neighbour cell must stay a free aisle: 0 front (+z), 2 back (-z), 1 (+x), 3 (-x).
// Slot boxes: {x, y, z, w, d, h, dir, kind}. (x, y, z) = bottom centre of the box. dir = the slot's own front,
// in local quarter turns (0 = +z). kind decides what may stand there (generate.js accepts()).

const L4 = [0.1, 0.55, 1.0, 1.45];          // shelf levels (top level stays below 1.8 m, so no stepladder is needed yet)
const C4 = [0.42, 0.42, 0.42, 0.48];        // clear height per level

function grid(levels, clears, cols, colW, z, d, dir, kind, x0 = 0) {
  const out = [];
  levels.forEach((y, li) => {
    for (let c = 0; c < cols; c++) {
      out.push({ x: x0 + (c - (cols - 1) / 2) * colW, y, z, w: colW - 0.02, d, h: clears[li], dir, kind, level: li });
    }
  });
  return out;
}

export const FIX = {
  // ---- stock, wall-mounted ----
  shelf:   { cells: 1, mount: 'wall', faces: [0], body: [-0.5, 0.5, -0.5, 0.0, 1.95],
             slots: () => grid(L4, C4, 2, 0.48, -0.25, 0.44, 0, 'shelf') },
  bay:     { cells: 1, mount: 'wall', faces: [0], body: [-0.5, 0.5, -0.5, 0.08, 2.0],
             slots: () => grid(L4, C4, 2, 0.48, -0.21, 0.54, 0, 'shelf') },
  cage:    { cells: 1, mount: 'wall', faces: [0], body: [-0.5, 0.5, -0.5, -0.05, 1.95],
             slots: () => grid(L4, C4, 2, 0.46, -0.28, 0.4, 0, 'shelf') },
  fridge:  { cells: 1, mount: 'wall', faces: [0], body: [-0.5, 0.5, -0.5, 0.22, 2.05], glassDoor: true,
             slots: () => grid([0.22, 0.78, 1.34], [0.5, 0.5, 0.5], 4, 0.23, -0.16, 0.6, 0, 'shelf') },
  upright: { cells: 1, mount: 'wall', faces: [0], body: [-0.5, 0.5, -0.5, 0.22, 2.05], glassDoor: true, frost: true,
             slots: () => grid(L4.map(y => y + 0.08), [0.38, 0.38, 0.38, 0.4], 2, 0.44, -0.16, 0.6, 0, 'shelf') },
  bread:   { cells: 1, mount: 'wall', faces: [0], body: [-0.5, 0.5, -0.5, 0.0, 1.6],
             slots: () => grid([0.4, 0.82, 1.24], [0.36, 0.36, 0.34], 3, 0.32, -0.25, 0.44, 0, 'shelf') },
  peg:     { cells: 1, mount: 'wall', faces: [0], body: [-0.5, 0.5, -0.5, -0.44, 2.1],
             slots: () => {
               const out = [];
               [1.4, 0.85].forEach((y, li) => { for (let c = 0; c < 3; c++) out.push({ x: (c - 1) * 0.32, y, z: -0.36, w: 0.3, d: 0.14, h: 0.5, dir: 0, kind: 'hook', level: li }); });
               return out;
             } },
  phonewall: { cells: 1, mount: 'wall', faces: [0], body: [-0.5, 0.5, -0.5, -0.44, 2.1],
             slots: () => {
               const out = [];
               [1.5, 1.18, 0.86].forEach((y, li) => { for (let c = 0; c < 3; c++) out.push({ x: (c - 1) * 0.32, y, z: -0.38, w: 0.3, d: 0.1, h: 0.3, dir: 0, kind: 'hook', level: li }); });
               return out;
             } },
  bigrack: { cells: 1, mount: 'wall', faces: [0], body: [-0.5, 0.5, -0.5, 0.38, 2.4],
             slots: () => grid([0.12, 0.95, 1.75], [0.78, 0.75, 0.6], 1, 0.98, -0.06, 0.84, 0, 'big') },
  weaponrack: { cells: 1, mount: 'wall', faces: [0], body: [-0.5, 0.5, -0.5, -0.38, 2.0],
             slots: () => [0.42, 0.72, 1.02, 1.32, 1.62].map((y, li) => ({ x: 0, y, z: -0.43, w: 0.98, d: 0.12, h: 0.28, dir: 0, kind: 'rack', level: li })) },

  // ---- stock, free-standing ----
  gondola: { cells: 1, mount: 'island', faces: [0, 2], body: [-0.5, 0.5, -0.4, 0.4, 1.95],
             // end: 0 none, 1 = end cap at local +x, -1 = at local -x (design 7.4 end cap, built into the end cell)
             slots: (v = {}) => {
               const e = v.end || 0, len = e ? 0.62 : 1.0, x0 = e ? -e * (1 - len) / 2 : 0, cw = len / 2;
               const s = grid(L4, C4, 2, cw, 0.2, 0.36, 0, 'shelf', x0).concat(grid(L4, C4, 2, cw, -0.2, 0.36, 2, 'shelf', x0));
               if (e) {
                 // end-cap slots face along +x (dir 1) or -x (dir 3); their width runs along local z
                 const ex = e * (0.5 - 0.19);
                 for (const [li, y] of [0.12, 0.6, 1.08].entries()) for (let c = 0; c < 2; c++) {
                   s.push({ x: ex, y, z: (c - 0.5) * 0.39, w: 0.37, d: 0.32, h: 0.44, dir: e > 0 ? 1 : 3, kind: 'shelf', level: li, endcap: 1 });
                 }
               }
               return s;
             } },
  stand:   { cells: 1, mount: 'island', faces: [0], body: [-0.3, 0.3, -0.3, 0.3, 1.5],
             slots: () => grid([0.3, 0.72, 1.14], [0.38, 0.38, 0.34], 1, 0.58, 0, 0.54, 0, 'shelf') },
  promo:   { cells: 1, mount: 'island', faces: [0], body: [-0.42, 0.42, -0.26, 0.26, 1.7], promo: true,
             slots: () => grid([0.35, 0.82], [0.42, 0.42], 2, 0.4, 0, 0.48, 0, 'shelf') },
  bin:     { cells: 1, mount: 'island', faces: [0], body: [-0.42, 0.42, -0.32, 0.32, 0.72],
             slots: () => [{ x: 0, y: 0.25, z: 0, w: 0.74, d: 0.54, h: 0.45, dir: 0, kind: 'bin', level: 0 }] },
  case:    { cells: 1, mount: 'island', faces: [0], body: [-0.5, 0.5, -0.32, 0.32, 1.02], glassCase: true,
             slots: () => grid([0.32, 0.66], [0.3, 0.3], 3, 0.32, 0, 0.5, 0, 'case') },
  crate:   { cells: 1, mount: 'island', faces: [0], body: [-0.5, 0.5, -0.45, 0.45, 0.95],
             slots: () => grid([0.42], [0.26], 2, 0.48, 0.2, 0.4, 0, 'crate').concat(grid([0.72], [0.26], 2, 0.48, -0.2, 0.4, 0, 'crate')) },
  chest:   { cells: 2, mount: 'island', faces: [0], body: [-0.9, 0.9, -0.42, 0.42, 0.85], lidGlass: true,
             slots: () => grid([0.42], [0.34], 3, 0.58, 0.19, 0.36, 0, 'chest').concat(grid([0.42], [0.34], 3, 0.58, -0.19, 0.36, 0, 'chest')) },
  pallet:  { cells: 1, mount: 'island', faces: [0], body: [-0.5, 0.5, -0.42, 0.42, 0.14],
             slots: () => grid([0.15], [1.25], 2, 0.5, 0, 0.82, 0, 'pallet') },
  boxes:   { cells: 1, mount: 'island', faces: [0], body: [-0.48, 0.48, -0.4, 0.4, 0.9],
             slots: () => grid([0.04, 0.48], [0.36, 0.36], 2, 0.48, 0, 0.74, 0, 'shelf') },

  // ---- cashier and bakery (stock on fixed furniture) ----
  impulse: { cells: 1, mount: 'island', faces: [0], body: [-0.5, 0.5, -0.32, 0.32, 0.95],
             slots: () => grid([0.95, 1.2], [0.22, 0.22], 3, 0.32, 0.2, 0.2, 0, 'shelf') },
  grill:   { cells: 1, mount: 'wall', faces: [0], body: [-0.5, 0.5, -0.5, 0.1, 0.9],
             slots: () => [0, 1, 2, 3].map(i => ({ x: 0, y: 0.97, z: -0.32 + i * 0.09, w: 0.8, d: 0.07, h: 0.08, dir: 0, kind: 'grill', level: 0 })) },

  // ---- fixed, no stock ----
  till:      { cells: 1, mount: 'island', faces: [0], fixed: true, body: [-0.5, 0.5, -0.32, 0.32, 0.95] },
  counter:   { cells: 1, mount: 'island', faces: [], fixed: true, body: [-0.5, 0.5, -0.32, 0.32, 0.95] },
  coffee:    { cells: 1, mount: 'wall', faces: [0], fixed: true, body: [-0.5, 0.5, -0.5, 0.1, 0.9] },
  locker:    { cells: 1, mount: 'wall', faces: [0], fixed: true, body: [-0.5, 0.5, -0.5, -0.02, 1.9] },
  board:     { cells: 1, mount: 'wall', faces: [0], fixed: true, body: [-0.5, 0.5, -0.5, -0.45, 2.0] },
  monitor:   { cells: 1, mount: 'wall', faces: [0], fixed: true, body: [-0.45, 0.45, -0.5, -0.38, 2.0] },
  workbench: { cells: 1, mount: 'wall', faces: [0], fixed: true, body: [-0.5, 0.5, -0.5, 0.2, 0.92] },
  decon:     { cells: 1, mount: 'wall', faces: [0], fixed: true, body: [-0.45, 0.45, -0.5, 0.3, 1.25] },
  cabinet:   { cells: 1, mount: 'wall', faces: [0], fixed: true, body: [-0.5, 0.5, -0.5, 0.1, 2.0] },
  toilet:    { cells: 1, mount: 'wall', faces: [0], fixed: true, body: [-0.22, 0.22, -0.5, 0.2, 0.8] },
  sink:      { cells: 1, mount: 'wall', faces: [0], fixed: true, body: [-0.3, 0.3, -0.5, -0.05, 0.9] },

  // ---- the entrance hall only (vestibule.js) ----
  armory:    { cells: 1, mount: 'wall', faces: [0], fixed: true, body: [-0.5, 0.5, -0.5, -0.12, 2.24] },
  stall:     { cells: 1, mount: 'wall', faces: [0], fixed: true, body: [-0.46, 0.46, -0.5, -0.04, 1.9] },
  dummy:     { cells: 1, mount: 'island', faces: [0], fixed: true, body: [-0.36, 0.36, -0.05, 0.05, 1.76] },
};

// most pieces one slot may hold (design 7.4 "max count per slot")
export const SLOT_MAX = { shelf: 12, hook: 1, bin: 12, chest: 12, crate: 12, pallet: 6, rack: 1, big: 4, case: 1, grill: 8 };
