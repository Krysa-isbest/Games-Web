// Printed packaging for items that have a real model (design 27.1). Drawn on a canvas at run time in the UI language,
// so the .glb files carry no pictures. One cell per item, 2:1:
//   u 0..0.5      front panel, drawn in millimetres of the real front (so round things stay round on the model)
//   u 0.5..0.875  back panel
//   u 0.875..1    eight flat colours, top to bottom: body, accent, foil, dark, product 1, product 2, white, cardboard
// The models' UVs (.blender/lib.py F(), B(), SW()) use the same layout. y runs down here, v runs up there.
import { ITEMS } from '../data/items.js';
import { itemName } from '../core/i18n.js';

export const CELL_W = 1024, CELL_H = 512;
const FONT = 'Oswald, Arial Narrow, sans-serif';
const TAU = Math.PI * 2;

// ---------- small drawing helpers (units: mm of the panel) ----------
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const rect = (c, col, x, y, w, h) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
function disc(c, col, x, y, rx, ry = rx, rot = 0) { c.fillStyle = col; c.beginPath(); c.ellipse(x, y, rx, ry, rot, 0, TAU); c.fill(); }
function poly(c, col, pts) { c.fillStyle = col; c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.closePath(); c.fill(); }
function grad(c, x0, y0, x1, y1, stops) { const g = c.createLinearGradient(x0, y0, x1, y1); stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s)); return g; }
// a filled shape below a wave line
function wave(c, col, W, H, y, amp, len, ph = 0) {
  c.fillStyle = col; c.beginPath(); c.moveTo(0, H);
  for (let i = 0; i <= 24; i++) { const x = W * i / 24; c.lineTo(x, y + Math.sin(x / len * TAU + ph) * amp); }
  c.lineTo(W, H); c.closePath(); c.fill();
}
function rays(c, col, cx, cy, r, n) { for (let i = 0; i < n; i++) { const a = i / n * TAU, b = (i + 0.5) / n * TAU; poly(c, col, [[cx, cy], [cx + Math.cos(a) * r, cy + Math.sin(a) * r], [cx + Math.cos(b) * r, cy + Math.sin(b) * r]]); } }
function splitName(s) {
  const w = s.split(' ');
  if (w.length < 2) return [s];
  let best = null, bw = 1e9;
  for (let i = 1; i < w.length; i++) { const a = w.slice(0, i).join(' '), b = w.slice(i).join(' '), m = Math.max(a.length, b.length); if (m < bw) { bw = m; best = [a, b]; } }
  return best;
}
// one or two lines of text, as large as fits in maxW x maxH, centred on (x, y)
function title(c, text, x, y, maxW, maxH, o = {}) {
  const lines = o.one ? [text] : (() => { const two = splitName(text); return two.length > 1 && maxH > maxW * 0.22 ? two : [text]; })();
  let s = maxH / (lines.length * 1.12);
  c.font = `600 ${s}px ${FONT}`;
  const widest = Math.max(...lines.map(l => c.measureText(l).width));
  if (widest > maxW) { s *= maxW / widest; c.font = `600 ${s}px ${FONT}`; }
  c.save(); c.translate(x, y); if (o.rot) c.rotate(o.rot);
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
  lines.forEach((l, i) => {
    const ly = (i - (lines.length - 1) / 2) * s * 1.12;
    if (o.edge) { c.strokeStyle = o.edge; c.lineWidth = s * (o.edgeW || 0.2); c.strokeText(l, 0, ly); }
    c.fillStyle = o.col || '#fff'; c.fillText(l, 0, ly);
  });
  c.restore();
  return s;
}
function small(c, text, x, y, size, col, align = 'center') { c.font = `400 ${size}px ${FONT}`; c.textAlign = align; c.textBaseline = 'middle'; c.fillStyle = col; c.fillText(text, x, y); }
function crimp(c, W, y0, y1, dark = 'rgba(0,0,0,0.16)', light = 'rgba(255,255,255,0.2)') {
  const h = y1 - y0, n = 6;
  for (let i = 0; i < n; i++) { rect(c, dark, 0, y0 + h * (i + 0.05) / n, W, h * 0.42 / n); rect(c, light, 0, y0 + h * (i + 0.5) / n, W, h * 0.3 / n); }
}

// ---------- food drawings ----------
function chip(c, x, y, r, rot) {
  disc(c, 'rgba(80,35,0,0.35)', x + r * 0.08, y + r * 0.12, r, r * 0.74, rot);
  disc(c, '#d98a1e', x, y, r, r * 0.74, rot);
  disc(c, '#f4c24a', x, y, r * 0.88, r * 0.62, rot);
  disc(c, '#fbdc82', x - Math.cos(rot) * r * 0.2, y - r * 0.1, r * 0.48, r * 0.27, rot);
  for (let i = 0; i < 5; i++) { const a = i * 2.4 + x; disc(c, 'rgba(160,90,20,0.55)', x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.32, r * 0.05); }
}
function peanut(c, x, y, r, rot) {
  c.save(); c.translate(x, y); c.rotate(rot);
  for (const [col, k] of [['#8a5a22', 1.08], ['#d9a55a', 1]]) { disc(c, col, -r * 0.62, 0, r * 0.62 * k, r * 0.56 * k); disc(c, col, r * 0.62, 0, r * 0.68 * k, r * 0.6 * k); rect(c, col, -r * 0.6, -r * 0.4 * k, r * 1.2, r * 0.8 * k); }
  c.strokeStyle = 'rgba(120,70,20,0.6)'; c.lineWidth = r * 0.06;
  for (const k of [-0.28, 0, 0.28]) { c.beginPath(); c.moveTo(-r * 1.05, k * r); c.bezierCurveTo(-r * 0.4, k * r * 1.5, r * 0.3, k * r * 0.6, r * 1.1, k * r); c.stroke(); }
  disc(c, 'rgba(255,240,200,0.5)', -r * 0.7, -r * 0.24, r * 0.3, r * 0.12);
  c.restore();
}
function popcorn(c, x, y, r, rnd) {
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + rnd(); disc(c, '#e3c98a', x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.5 + r * 0.06, r * 0.5); }
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + rnd(); disc(c, i % 2 ? '#fff6dc' : '#fffdf4', x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.45, r * 0.44); }
  disc(c, '#e0a63a', x + r * 0.1, y + r * 0.14, r * 0.17);
}
function bear(c, x, y, s, col, rot) {
  c.save(); c.translate(x, y); c.rotate(rot);
  for (const [cc, k] of [['rgba(60,20,0,0.3)', 1.1], [col, 1]]) {
    for (const q of [-1, 1]) { disc(c, cc, q * s * 0.3, -s * 0.88, s * 0.17 * k); disc(c, cc, q * s * 0.45, -s * 0.08, s * 0.2 * k, s * 0.17 * k); disc(c, cc, q * s * 0.3, s * 0.62, s * 0.24 * k, s * 0.27 * k); }
    disc(c, cc, 0, s * 0.16, s * 0.46 * k, s * 0.54 * k); disc(c, cc, 0, -s * 0.58, s * 0.38 * k, s * 0.35 * k);
  }
  disc(c, 'rgba(255,255,255,0.45)', -s * 0.15, -s * 0.7, s * 0.12, s * 0.08); disc(c, 'rgba(255,255,255,0.35)', -s * 0.18, 0, s * 0.12, s * 0.2);
  c.restore();
}
function cracker(c, x, y, r) {
  disc(c, 'rgba(0,0,0,0.3)', x + r * 0.07, y + r * 0.1, r);
  for (let i = 0; i < 20; i++) { const a = i / 20 * TAU; disc(c, '#c98a35', x + Math.cos(a) * r * 0.9, y + Math.sin(a) * r * 0.9, r * 0.14); }
  disc(c, '#c98a35', x, y, r * 0.92); disc(c, '#edc06c', x, y, r * 0.84);
  for (const [a, b] of [[0, 0], [-0.4, -0.3], [0.4, -0.3], [-0.4, 0.3], [0.4, 0.3], [0, -0.58], [0, 0.58]]) disc(c, '#a56a24', x + a * r, y + b * r, r * 0.06);
}
function chocoSquare(c, x, y, s) {
  rect(c, '#2a130a', x, y, s, s); rect(c, '#6a3a20', x + s * 0.03, y + s * 0.03, s * 0.94, s * 0.94);
  poly(c, '#85502f', [[x + s * 0.03, y + s * 0.03], [x + s * 0.97, y + s * 0.03], [x + s * 0.8, y + s * 0.2], [x + s * 0.2, y + s * 0.2]]);
  poly(c, '#3d1f10', [[x + s * 0.03, y + s * 0.97], [x + s * 0.97, y + s * 0.97], [x + s * 0.8, y + s * 0.8], [x + s * 0.2, y + s * 0.8]]);
  rect(c, '#5a2f19', x + s * 0.2, y + s * 0.2, s * 0.6, s * 0.6);
}
function leaf(c, x, y, r, rot, col) {
  c.save(); c.translate(x, y); c.rotate(rot); c.fillStyle = col; c.beginPath(); c.moveTo(-r, 0); c.bezierCurveTo(-r * 0.4, -r * 0.75, r * 0.5, -r * 0.6, r, 0); c.bezierCurveTo(r * 0.5, r * 0.6, -r * 0.4, r * 0.75, -r, 0); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = r * 0.07; c.beginPath(); c.moveTo(-r, 0); c.lineTo(r * 0.8, 0);
  for (const k of [-0.4, 0, 0.4]) { c.moveTo(k * r, 0); c.lineTo((k + 0.25) * r, -r * 0.32); c.moveTo(k * r, 0); c.lineTo((k + 0.25) * r, r * 0.32); }
  c.stroke(); c.restore();
}

// ---------- the packs: W, H = the front in mm; col = body, accent, product 1, product 2 ----------
const G = lang => (lang === 'cs' ? { salted: 'SOLENÉ', mint: 'MÁTA', roasted: 'PRAŽENÉ A SOLENÉ', butter: 'S MÁSLEM', milk: 'MLÉČNÁ', fruit: 'OVOCNÁ PŘÍCHUŤ', oven: 'KŘUPAVÉ Z PECE', hazel: 'S OŘÍŠKY', by: 'Vyrobeno pro večerku', info: 'VÝŽIVOVÉ ÚDAJE', rows: ['Energie', 'Tuky', 'Sacharidy', 'Bílkoviny', 'Sůl'] }
  : { salted: 'SALTED', mint: 'MINT', roasted: 'ROASTED & SALTED', butter: 'BUTTERED', milk: 'MILK', fruit: 'FRUIT FLAVOUR', oven: 'OVEN BAKED', hazel: 'WITH HAZELNUTS', by: 'Made for the corner shop', info: 'NUTRITION FACTS', rows: ['Energy', 'Fat', 'Carbohydrates', 'Protein', 'Salt'] });

export const PACKS = {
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

function backPanel(c, P, W, H, name, L, rnd) {
  rect(c, P.col[0], 0, 0, W, H);
  rect(c, 'rgba(0,0,0,0.12)', 0, H * 0.5, W, H * 0.5);
  const m = Math.min(W, H) * 0.12, land = W > H * 1.3;
  const nw = land ? W * 0.3 : W - 2 * m;
  title(c, name, land ? m + nw / 2 : W / 2, land ? H * 0.32 : H * 0.17, nw, land ? H * 0.3 : H * 0.12, { col: '#fff' });
  // nutrition table
  const tx = land ? W * 0.4 : m, ty = land ? H * 0.22 : H * 0.28, tw = land ? W * 0.3 : W - 2 * m, th = land ? H * 0.56 : H * 0.3;
  rect(c, '#f7f4ea', tx, ty, tw, th);
  const r = th / 6.4;
  small(c, L.info, tx + tw / 2, ty + r * 0.75, r * 0.72, '#141414');
  L.rows.forEach((s, i) => {
    const y = ty + r * (1.7 + i * 0.93);
    rect(c, 'rgba(0,0,0,0.35)', tx + tw * 0.04, y - r * 0.5, tw * 0.92, r * 0.05);
    small(c, s, tx + tw * 0.06, y, r * 0.58, '#222', 'left');
    small(c, i ? (rnd() * 40 + 1).toFixed(1) + ' g' : Math.round(1500 + rnd() * 900) + ' kJ', tx + tw * 0.94, y, r * 0.58, '#222', 'right');
  });
  // barcode
  const bx = land ? W * 0.75 : W * 0.5, by = land ? H * 0.3 : H * 0.68, bw = land ? W * 0.18 : W * 0.38, bh = land ? H * 0.4 : H * 0.15;
  rect(c, '#fff', bx, by, bw, bh);
  for (let x = bx + bw * 0.07; x < bx + bw * 0.92;) { const w = bw * (0.012 + rnd() * 0.022); rect(c, '#111', x, by + bh * 0.1, w, bh * 0.68); x += w + bw * (0.012 + rnd() * 0.02); }
  small(c, '8 590' + Math.floor(100000 + rnd() * 899999), bx + bw / 2, by + bh * 0.89, bh * 0.15, '#111');
  title(c, L.by, land ? m * 0.6 + nw / 2 : W * 0.5, land ? H * 0.7 : H * 0.91, land ? nw : W * 0.6, Math.min(W, H) * (land ? 0.3 : 0.055), { col: '#fff', one: !land });
  if (!land) small(c, P.g, W * 0.26, H * 0.75, W * 0.09, '#fff');
}

// draws one item's cell with its top-left corner at (x, y), w x h pixels
export function drawPack(ctx, id, x, y, w, h, lang) {
  const P = PACKS[id], it = ITEMS.find(i => i.id === id);
  const name = itemName(it, lang).toUpperCase(), L = G(lang);
  const panel = (px, pw, fn) => {
    ctx.save(); ctx.beginPath(); ctx.rect(px, y, pw, h); ctx.clip();
    ctx.translate(px, y); ctx.scale(pw / P.W, h / P.H);
    fn(); ctx.restore();
  };
  panel(x, w * 0.5, () => P.front(ctx, P.W, P.H, name, L, rng(it.idx * 977 + 5)));
  panel(x + w * 0.5, w * 0.375, () => backPanel(ctx, P, P.W, P.H, name, L, rng(it.idx * 31 + 9)));
  const cols = [P.col[0], P.col[1], '#d5d9de', '#1c1e20', P.col[2], P.col[3], '#f6f4ee', '#c19a66'];
  cols.forEach((c, i) => rect(ctx, c, x + w * 0.875, y + h * i / 8, w * 0.125, h / 8 + 0.5));
}
// atlas place of the k-th of n items: 2 columns
export const packGrid = n => ({ cols: 2, rows: Math.ceil(n / 2) });
