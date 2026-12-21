// Floor plans (design 7.3). 1 character = 1 m. Rows are listed from the highest z down, so rows[0] is z = h - 1.
// Letters: . floor, S shelf line, V vestibule, C cashier, Z backroom, F fridge wall, R freezer, D drinks room,
// B bakery, P produce, H hardware, K storeroom, W WC.
// Door edges: 'v:x:z' = the wall line x between cells (x-1, z) and (x, z); 'h:x:z' = the line z between (x, z-1) and (x, z).
export const PLANS = {
  A: {
    name: { cs: 'Malá', en: 'Small' }, tier: 'small', w: 14, h: 10,
    rows: [
      '..............',
      '..............',
      '..............',
      'F....S...S....',
      'F....S...S....',
      'F....S...S....',
      'F....S...S.ZZZ',
      'VVVV...CCCCZZZ',
      'VVVV...CCCCZZZ',
      'VVVV...CCCCZZZ',
    ],
    optional: {},
    doors: [
      { e: 'h:1:0', kind: 'outer' }, { e: 'h:2:0', kind: 'outer' },
      { e: 'v:4:1', kind: 'front' },
      { e: 'v:11:1', kind: 'backroom' },
    ],
  },
  B: {
    name: { cs: 'Střední', en: 'Medium' }, tier: 'medium', w: 20, h: 14,
    rows: [
      'WW.......HHHH.......',
      'WW.......HHHH...DDDD',
      'RRR.............DDDD',
      'RRR..PPPP.......DDDD',
      'RRR..PPPP.......DDDD',
      'RRR.............DDDD',
      'F...............KKKK',
      'F.....S...S.....KKKK',
      'F.....S...S.....KKKK',
      'F.....S...S.....KKKK',
      'F.....S...S.....ZZZZ',
      'VVVV........CCCCZZZZ',
      'VVVV....BBB.CCCCZZZZ',
      'VVVV....BBB.CCCCZZZZ',
    ],
    optional: { R: 0.5, D: 0.6, H: 0.5, K: 0.6 },
    doors: [
      { e: 'h:1:0', kind: 'outer' }, { e: 'h:2:0', kind: 'outer' },
      { e: 'v:4:1', kind: 'front' },
      { e: 'v:16:1', kind: 'backroom' },
      { e: 'v:3:9', kind: 'cold', room: 'R' },
      { e: 'v:16:9', kind: 'opening', room: 'D' }, { e: 'v:16:10', kind: 'opening', room: 'D' }, { e: 'v:16:11', kind: 'opening', room: 'D' },
      { e: 'v:16:5', kind: 'door', room: 'K' },
      { e: 'v:2:12', kind: 'door', room: 'W' },
    ],
  },
  C: {
    name: { cs: 'Dlouhá', en: 'Long' }, tier: 'large', w: 22, h: 12,
    rows: [
      '....HHHH........DDDDDD',
      'RRR.HHHH........DDDDDD',
      'RRR.....PPPP....DDDDDD',
      'RRR.....PPPP....DDDDDD',
      'RRR.............DDDDDD',
      'F.....S.....S...DDDDDD',
      'F.....S.....S...DDDDDD',
      'F.....S.....S...DDDDDD',
      'F.....S.....S...ZZZZ..',
      'VVVV........CCCCZZZZ..',
      'VVVV....BBB.CCCCZZZZ..',
      'VVVV....BBB.CCCCZZZZ..',
    ],
    optional: { R: 0.7, H: 0.6 },
    doors: [
      { e: 'h:1:0', kind: 'outer' }, { e: 'h:2:0', kind: 'outer' },
      { e: 'v:4:1', kind: 'front' },
      { e: 'v:16:1', kind: 'backroom' },
      { e: 'v:3:8', kind: 'cold', room: 'R' },
      { e: 'v:16:7', kind: 'opening', room: 'D' }, { e: 'v:16:8', kind: 'opening', room: 'D' },
      { e: 'v:16:9', kind: 'opening', room: 'D' }, { e: 'v:16:10', kind: 'opening', room: 'D' },
    ],
  },
};

// size tiers (design 7.5.1). Tiny and Huge have no plan yet, so they are not drawn.
export const TIERS = {
  small: { plan: 'A', n: [45, 60], weight: 25 },
  medium: { plan: 'B', n: [90, 120], weight: 30 },
  large: { plan: 'C', n: [150, 200], weight: 20 },
};

// rooms with walls around them; every other letter is open shop floor
export const WALLED = new Set(['V', 'Z', 'R', 'D', 'K', 'W']);
