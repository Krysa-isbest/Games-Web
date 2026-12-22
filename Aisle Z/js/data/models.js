// Items that have a real model (design 27). Pure data: the generator uses the real size and the display tray, the host
// uses the reaction, the 3D side finds the meshes in models/<section>.glb (nodes "<id>" = detailed, "<id>.shelf" =
// simple version for the shelf, "<id>.open" = after its reaction).
//   d      real size [w, h, d] in metres, h up, label towards +z
//   tray   stands in an open cardboard display box on shelves: most columns, rows, layers; ori = pile.js orientation
//   react  { kind, speed: m/s of the hit that sets it off, d: size afterwards, mass: kg afterwards }
export const MODELS = {
  chips: { d: [0.2, 0.3, 0.09], react: { kind: 'pop', speed: 6.5, d: [0.2, 0.27, 0.05], mass: 0.02 } },
  pretzel_sticks: { d: [0.12, 0.2, 0.035] },
  chocolate: { d: [0.078, 0.165, 0.011], tray: { cols: 4, rows: 4, layers: 1, ori: 0 } },
  chewing_gum: { d: [0.078, 0.052, 0.014], tray: { cols: 4, rows: 4, layers: 1, ori: 0 } },
  gummy_bears: { d: [0.14, 0.2, 0.04] },
  lollipop: { d: [0.033, 0.12, 0.033], tray: { cols: 6, rows: 3, layers: 1, ori: 0 } },
  peanuts: { d: [0.12, 0.18, 0.05] },
  popcorn: { d: [0.13, 0.18, 0.06] },
  crackers: { d: [0.2, 0.054, 0.054] },
  wafer: { d: [0.15, 0.045, 0.016], tray: { cols: 2, rows: 4, layers: 4, ori: 2 } },
};
// sections whose models exist: models/<name>.glb is loaded only when a shop has one of its items
export const MODEL_SECTIONS = ['snacks'];

export const modelOf = it => MODELS[it.id] || null;
export const reactOf = it => MODELS[it.id]?.react || null;
// kg of one carried or lying piece; st = 1 after its reaction (an empty bag weighs almost nothing)
export const massOf = (it, st = 0) => (st && MODELS[it.id]?.react?.mass) || it.mass;
