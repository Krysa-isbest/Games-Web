// Printed packaging for items that have a real model (design 27.1). Drawn on a canvas at run time in the UI language,
// so the .glb files carry no pictures. One cell per item, 2:1:
//   u 0..0.5      front panel, drawn in millimetres of the real front (so round things stay round on the model)
//   u 0.5..0.875  back panel
//   u 0.875..1    eight flat colours, top to bottom: body, accent, foil, dark, product 1, product 2, white, cardboard
// The models' UVs (.blender/lib.py F(), B(), SW()) use the same layout. y runs down here, v runs up there.
import { ITEMS } from '../data/items.js';
import { itemName } from '../core/i18n.js';
import { rng, rect, disc, poly, grad, wave, rays, title, small, crimp, chip, peanut, popcorn, bear, cracker, chocoSquare, leaf, backPanel, G } from './packdraw.js';
import { FOOD } from './packfood.js';
import './packhome.js';                // these four add their packs to FOOD
import './packtools.js';
import './packrest.js';
import './packrest2.js';

// ---------- the packs: W, H = the front in mm (BW, BH the back, if it differs); col = body, accent, product 1, product 2 ----------
const SNACKS = {
  chips: { W: 200, H: 300, g: '150 g', col: ['#d8281f', '#ffc524', '#f4c24a', '#d98a1e'],
    front(c, W, H, n, L, rnd) {
      rect(c, grad(c, 0, 0, 0, H, ['#ffce35', '#fba818']), 0, 0, W, H);
      rays(c, 'rgba(255,240,170,0.55)', W / 2, 105, 260, 18);
      wave(c, '#a5130f', W, H, 183, 9, 210, 0.4); wave(c, '#d8281f', W, H, 191, 9, 210, 0.4);
      const spots = [];
      for (let i = 0; i < 26; i++) spots.push([18 + rnd() * (W - 36), 208 + rnd() * 62, 19 + rnd() * 8, (rnd() - 0.5) * 1.6]);
      spots.sort((a, b) => a[1] - b[1]).forEach(p => chip(c, ...p));
      title(c, n, W / 2, 104, W * 0.82, 92, { rot: -0.09, col: '#fff', edge: '#b0140f', edgeW: 0.24 });
      disc(c, '#1f6b34', 158, 172, 25); disc(c, '#fff', 158, 172, 22.5); title(c, L.salted, 158, 172, 36, 13, { col: '#1f6b34', one: 1 });
      title(c, 'NONSTOP', W / 2, 38, 62, 17, { col: '#b0140f', one: 1 });
      small(c, this.g, 26, 276, 10, '#fff');
      crimp(c, W, 0, 19); crimp(c, W, H - 19, H);
    } },
  pretzel_sticks: { W: 120, H: 200, g: '100 g', col: ['#14756f', '#f4e3bd', '#a4581c', '#f7f2e6'],
    front(c, W, H, n, L, rnd) {
      rect(c, '#14756f', 0, 0, W, H); rect(c, '#f4e3bd', 0, 22, W, 58); rect(c, '#e0a63a', 0, 79, W, 3); rect(c, '#e0a63a', 0, 20, W, 3);
      title(c, 'NONSTOP', W / 2, 11, 44, 11, { col: '#f4e3bd', one: 1 });
      title(c, n, W / 2, 47, W * 0.84, 38, { col: '#7a3510' });
      small(c, L.oven, W / 2, 72, 7, '#14756f');
      // the window (the detailed model cuts a real one here): x 18..102, y 94..178
      rect(c, '#0d4e4a', 16, 92, 88, 88); rect(c, '#5c2c0c', 18, 94, 84, 84);
      for (let i = 0; i < 12; i++) {
        const x = 19 + i * 6.95;
        rect(c, grad(c, x, 0, x + 6.4, 0, ['#7a3c10', '#c9762c', '#8f4a16']), x, 94, 6.4, 84);
        for (let k = 0; k < 6; k++) rect(c, '#fbf6ea', x + 1 + rnd() * 3.6, 96 + rnd() * 79, 1.3, 1.3);
      }
      small(c, this.g, W / 2, 190, 8, '#f4e3bd');
    } },
  chocolate: { W: 78, H: 165, g: '100 g', col: ['#4a1f3d', '#e8b64a', '#6a3a20', '#3d1f10'],
    front(c, W, H, n, L) {
      rect(c, grad(c, 0, 0, W, H, ['#5e2a4e', '#35132b']), 0, 0, W, H);
      c.strokeStyle = '#e8b64a'; c.lineWidth = 0.9; c.strokeRect(5, 13, W - 10, H - 26); c.lineWidth = 0.35; c.strokeRect(6.6, 14.6, W - 13.2, H - 29.2);
      title(c, 'NONSTOP', W / 2, 24, 28, 8, { col: '#e8b64a', one: 1 });
      title(c, n, W / 2, 46, W * 0.76, 24, { col: '#fbeecb' });
      rect(c, '#e8b64a', W / 2 - 14, 60, 28, 0.6); title(c, L.milk, W / 2, 66, 40, 6.5, { col: '#e8b64a', one: 1 });
      for (let j = 0; j < 3; j++) for (let i = 0; i < 2; i++) chocoSquare(c, W / 2 - 22 + i * 22, 77 + j * 22, 21.4);
      small(c, this.g, W / 2, 147, 5, '#e8b64a');
    } },
  chewing_gum: { W: 78, H: 52, g: '14 g', col: ['#12a19a', '#ffffff', '#eafaf6', '#0b6f6a'],
    front(c, W, H, n, L) {
      rect(c, grad(c, 0, 0, W, H, ['#1cc0b4', '#0b7f7c']), 0, 0, W, H);
      poly(c, '#ffffff', [[0, 34], [W, 24], [W, 28], [0, 38]]); poly(c, '#bff2ea', [[0, 39], [W, 29], [W, 31], [0, 41]]);
      leaf(c, 64, 41, 9, -0.6, '#2f9a3e'); leaf(c, 54, 44, 7, 0.5, '#45b552');
      title(c, n, W / 2, 17, W * 0.84, 17, { col: '#fff', edge: '#076560', edgeW: 0.16 });
      title(c, L.mint, 19, 44, 24, 8, { col: '#fff', one: 1 });
    } },
  gummy_bears: { W: 140, H: 200, g: '200 g', col: ['#ffb81c', '#e2231a', '#e2231a', '#3aa845'],
    front(c, W, H, n, L, rnd) {
      rect(c, grad(c, 0, 0, 0, H, ['#ffd84a', '#ff9d14']), 0, 0, W, H);
      rect(c, '#e2231a', 0, 0, W, 27); disc(c, '#7a0f0a', W / 2 - 9, 13.5, 4.5); disc(c, '#7a0f0a', W / 2 + 9, 13.5, 4.5); rect(c, '#7a0f0a', W / 2 - 9, 11, 18, 5); disc(c, '#7a0f0a', W / 2, 10, 5);
      disc(c, 'rgba(255,255,255,0.35)', W / 2, 62, 62, 28);
      title(c, n, W / 2, 62, W * 0.84, 44, { col: '#fff', edge: '#c0180f', edgeW: 0.24, rot: -0.05 });
      small(c, L.fruit, W / 2, 95, 8, '#8a1a08');
      const cols = ['#e2231a', '#3aa845', '#f77f00', '#ffe14d', '#f4f0dc', '#c2185b'];
      for (let j = 0; j < 4; j++) for (let i = 0; i < 5; i++) bear(c, 16 + i * 27 + (j % 2) * 5, 118 + j * 21 + rnd() * 3, 13, cols[(i * 2 + j * 3) % 6], (rnd() - 0.5) * 1.1);
      crimp(c, W, H - 9, H); small(c, this.g, 124, 36, 7, '#8a1a08');
    } },
  lollipop: { W: 97, H: 49, g: '', col: ['#e2284a', '#ffffff', '#ff7a94', '#f4f4f4'],
    front(c, W, H) {
      rect(c, '#e2284a', 0, 0, W, H);
      for (let i = -1; i < 7; i++) { c.strokeStyle = i % 2 ? '#fff' : '#ffb3c2'; c.lineWidth = 6.2; c.beginPath(); c.moveTo(i * W / 6, H); c.bezierCurveTo(i * W / 6 + 14, H * 0.7, i * W / 6 + 2, H * 0.3, i * W / 6 + W / 6, 0); c.stroke(); }
    } },
  peanuts: { W: 120, H: 180, g: '200 g', col: ['#2b4a2a', '#f0c04a', '#d9a55a', '#8a5a22'],
    front(c, W, H, n, L, rnd) {
      rect(c, grad(c, 0, 0, 0, H, ['#3d6a39', '#1e3a20']), 0, 0, W, H);
      rect(c, '#f0c04a', 0, 14, W, 1.6); rect(c, '#1a2f1a', 0, 0, W, 14);
      disc(c, '#f0c04a', W / 2, 60, 53, 34); disc(c, '#f8e8b8', W / 2, 60, 50.5, 31.5);
      title(c, 'NONSTOP', W / 2, 40, 34, 8.5, { col: '#2b4a2a', one: 1 });
      title(c, n, W / 2, 61, 84, 26, { col: '#7a3d10' });
      small(c, L.roasted, W / 2, 79, 6.4, '#2b4a2a');
      const s = [];
      for (let i = 0; i < 22; i++) s.push([10 + rnd() * (W - 20), 110 + rnd() * 56, 11 + rnd() * 3, rnd() * 3.1]);
      s.sort((a, b) => a[1] - b[1]).forEach(p => peanut(c, ...p));
      small(c, this.g, W / 2, 174, 7, '#f0c04a');
    } },
  popcorn: { W: 130, H: 180, g: '3 × 100 g', col: ['#d11f26', '#fff4dc', '#fff6dc', '#e0a63a'],
    front(c, W, H, n, L, rnd) {
      rect(c, '#fff4dc', 0, 0, W, H);
      for (let i = 0; i < 5; i++) rect(c, '#d11f26', i * W / 5 + 0, 0, W / 10, H);
      rect(c, '#1d2b57', 0, 0, W, 40);
      for (let j = 0; j < 3; j++) for (let i = 0; i < 9; i++) popcorn(c, i * 16.5 - (j % 2) * 8 + rnd() * 3, 40 - j * 10 + rnd() * 4, 9.5, rnd);
      disc(c, '#1d2b57', W / 2, 102, 58, 37); disc(c, '#fff', W / 2, 102, 55, 34); disc(c, '#ffd21f', W / 2, 102, 52.5, 31.5);
      title(c, n, W / 2, 98, 88, 36, { col: '#c0151c' });
      small(c, L.butter, W / 2, 124, 7, '#1d2b57');
      rect(c, '#1d2b57', 0, 160, W, 20); small(c, this.g, W / 2, 170, 9, '#ffd21f');
    } },
  crackers: { W: 200, H: 85, g: '150 g', col: ['#1f3f8f', '#ffb02e', '#edc06c', '#c98a35'],
    front(c, W, H, n, L) {
      rect(c, grad(c, 0, 0, 0, H, ['#16306f', '#2c56b8', '#16306f']), 0, 0, W, H);
      rect(c, '#ffb02e', 0, 11, W, 2.4); rect(c, '#ffb02e', 0, H - 13.4, W, 2.4);
      cracker(c, 42, 42, 19); cracker(c, 160, 40, 17); cracker(c, 176, 50, 14); cracker(c, 28, 52, 13);
      title(c, n, 101, 38, 72, 30, { col: '#fff', edge: '#0d1f4a', edgeW: 0.18 });
      small(c, L.oven, 101, 60, 7.5, '#ffb02e'); small(c, this.g, 101, 18.5, 6, '#fff');
    } },
  wafer: { W: 150, H: 45, g: '50 g', col: ['#b3202a', '#ffd06a', '#e2b36a', '#5a2f19'],
    front(c, W, H, n, L) {
      rect(c, grad(c, 0, 0, W, 0, ['#8a1420', '#d0303a', '#8a1420']), 0, 0, W, H);
      poly(c, '#ffd06a', [[96, 0], [108, 0], [94, H], [82, H]]); poly(c, '#4a2412', [[108, 0], [W, 0], [W, H], [94, H]]);
      for (let i = 0; i < 4; i++) { rect(c, '#e2b36a', 108, 12 + i * 5.6, 28, 3.4); rect(c, '#7a4322', 108, 15.4 + i * 5.6, 28, 2.2); }
      for (let i = 0; i < 9; i++) rect(c, 'rgba(120,70,20,0.45)', 109 + i * 3.1, 12, 0.5, 20.2);
      disc(c, '#b98a4a', 126, 37, 3.4, 2.8); disc(c, '#b98a4a', 118, 38, 3, 2.6);
      title(c, n, 50, 20, 68, 22, { col: '#fff', edge: '#6a0c14', edgeW: 0.16, rot: -0.03 });
      small(c, L.hazel, 50, 36, 5.4, '#ffd06a');
      for (const x0 of [0, W - 8]) for (let i = 0; i < 6; i++) rect(c, i % 2 ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.18)', x0 + i * 8 / 6, 0, 8 / 6, H);
    } },
};
export const PACKS = { ...SNACKS, ...FOOD };

// draws one item's cell with its top-left corner at (x, y), w x h pixels
export function drawPack(ctx, id, x, y, w, h, lang) {
  const P = PACKS[id], it = ITEMS.find(i => i.id === id);
  const L = G(lang), name = P.short ? P.short[lang === 'cs' ? 0 : 1] : itemName(it, lang).toUpperCase(), BW = P.BW || P.W, BH = P.BH || P.H;
  const panel = (px, pw, W, H, fn) => {
    ctx.save(); ctx.beginPath(); ctx.rect(px, y, pw, h); ctx.clip();
    ctx.translate(px, y); ctx.scale(pw / W, h / H);
    fn(); ctx.restore();
  };
  panel(x, w * 0.5, P.W, P.H, () => P.front(ctx, P.W, P.H, name, L, rng(it.idx * 977 + 5)));
  const r = rng(it.idx * 31 + 9);
  panel(x + w * 0.5, w * 0.375, BW, BH, () => (P.back ? P.back(ctx, BW, BH, name, L, r) : backPanel(ctx, P, BW, BH, name, L, r)));
  const cols = [P.col[0], P.col[1], '#d5d9de', '#1c1e20', P.col[2], P.col[3], '#f6f4ee', '#c19a66'];
  cols.forEach((c, i) => rect(ctx, c, x + w * 0.875, y + h * i / 8, w * 0.125, h / 8 + 0.5));
}
// one atlas per section: columns, rows and the size of a cell in pixels (at the highest texture quality)
const CELLS = { snacks: [2, 1024], bakery: [4, 512], produce: [4, 512] };
export function packGrid(sec, n) { const [cols, w] = CELLS[sec] || [4, 640]; return { cols, rows: Math.ceil(n / cols), w, h: w / 2 }; }
