// Label art for weapons, tools and sport (design 27.1 batch 5). Same tools as the other label files. Things without a
// label use the two panels as a skin: the front = the wood of the handle, the back = the metal of the blade or head
// (its cutting edge is on the right). The models are in .blender/tools.py. The house brand is NONSTOP; no real brands.
import { rect, disc, poly, grad, wave, rays, title, small, TAU } from './packdraw.js';
import { own, lt, dk, line, ring, turned, ball } from './packfood.js';

const cs = L => L.lang === 'cs', tx = (L, p) => p[cs(L) ? 0 : 1];
const OAK = '#d9a868', ASH = '#e6c48c', DARKWOOD = '#7a4a26';
// wood with the grain running up
function wood(c, W, H, col, rnd, n = 26) { rect(c, grad(c, 0, 0, W, 0, [dk(col, 0.1), lt(col, 0.12), col, dk(col, 0.12)]), 0, 0, W, H); for (let i = 0; i < n; i++) { const x = rnd() * W, a = W * 0.02; line(c, i % 3 ? 'rgba(90,50,15,0.22)' : 'rgba(255,240,205,0.25)', W * (0.006 + rnd() * 0.014), [[x, 0], [x + (rnd() - 0.5) * a * 3, H * 0.35], [x + (rnd() - 0.5) * a * 3, H * 0.7], [x + (rnd() - 0.5) * a, H]]); } }
const woodSkin = col => (c, W, H, n, L, rnd) => wood(c, W, H, col, rnd);
// a blade: brushed steel, the ground edge on the right. paint = colour of its left part
const blade = (edge, paint, extra) => (c, W, H, n, L, rnd) => {
  rect(c, grad(c, 0, 0, W, 0, ['#98a1aa', '#c3cad0', '#aab2ba']), 0, 0, W, H); for (let i = 0; i < 40; i++) rect(c, i % 2 ? 'rgba(255,255,255,0.14)' : 'rgba(40,50,60,0.1)', 0, rnd() * H, W, H * 0.004);
  if (paint) { rect(c, paint, 0, 0, W * edge, H); rect(c, 'rgba(0,0,0,0.18)', W * (edge - 0.03), 0, W * 0.03, H); }
  rect(c, grad(c, W * edge, 0, W, 0, ['#d4dade', '#f8fafb']), W * edge, 0, W * (1 - edge), H); rect(c, 'rgba(40,50,60,0.35)', W * edge, 0, W * 0.008, H); if (extra) extra(c, W, H, L, rnd);
};
const upText = (c, s, x, y, w, h, col) => turned(c, x, y, -Math.PI / 2, () => title(c, s, 0, 0, w, h, { col, one: 1 }));
const plain = col => (c, W, H) => rect(c, col, 0, 0, W, H);

// ---------- weapons ----------
own('axe', 40, 690, '', ['#b3261e', '#23262a', '#d9a868', '#e6c48c'], woodSkin(OAK), blade(0.72, '#b3261e'), { BW: 176, BH: 128 });
own('fire_axe', 40, 880, '', ['#d3201c', '#f2c81c', '#e6c48c', '#efd6a4'], (c, W, H, n, L, rnd) => { wood(c, W, H, ASH, rnd); rect(c, '#d3201c', 0, H * 0.72, W, H * 0.2); rect(c, '#ffffff', 0, H * 0.715, W, H * 0.008); }, blade(0.78, '#d3201c'), { BW: 264, BH: 144 });
own('machete', 40, 134, '', ['#3c5a34', '#22262a', '#8a9098', '#c4cad0'], plain('#22262a'), blade(0.7, null, (c, W, H) => rect(c, 'rgba(50,60,70,0.4)', W * 0.12, H * 0.1, W * 0.05, H * 0.72)), { BW: 70, BH: 480 });
own('crowbar', 40, 700, '', ['#1f5fa8', '#24282e', '#c4cad0', '#8a9098'], plain('#1f5fa8'), plain('#c4cad0'));
own('sledgehammer', 44, 890, '', ['#3a4048', '#f2b01c', '#e6c48c', '#efd6a4'], woodSkin(ASH), plain('#3a4048'));
own('hunting_knife', 28, 116, '', ['#5a3a20', '#24282e', '#7a4a26', '#c4a070'], woodSkin(DARKWOOD), blade(0.62, null, (c, W, H) => rect(c, 'rgba(40,50,60,0.45)', W * 0.3, H * 0.3, W * 0.09, H * 0.6)), { BW: 33, BH: 174 });
// from the workbench: a strip of old steel with rust and file marks, the handle is wound with cloth
own('shiv', 24, 90, '', ['#b8a88c', '#6a3f22', '#cbbda2', '#8f8168'], (c, W, H, n, L, rnd) => {
  rect(c, '#bcae92', 0, 0, W, H);
  for (let i = -3; i < 16; i++) { const y = i * H / 13; poly(c, i % 2 ? '#c9bca2' : '#a99a7e', [[0, y + H * 0.05], [W, y], [W, y + H * 0.062], [0, y + H * 0.112]]); line(c, 'rgba(60,45,25,0.55)', W * 0.03, [[0, y + H * 0.05], [W, y]]); }
  for (let i = 0; i < 60; i++) rect(c, i % 3 ? 'rgba(255,250,235,0.2)' : 'rgba(70,50,30,0.2)', rnd() * W, rnd() * H, W * 0.09, H * 0.004);
  disc(c, 'rgba(90,25,18,0.45)', W * 0.62, H * 0.3, W * 0.2, H * 0.06);
}, blade(0.7, null, (c, W, H, L, rnd) => {
  for (let i = 0; i < 26; i++) disc(c, i % 3 ? 'rgba(130,70,30,0.4)' : 'rgba(80,42,20,0.5)', rnd() * W * 0.7, H * (0.25 + rnd() * 0.75), W * (0.02 + rnd() * 0.07), H * (0.004 + rnd() * 0.02));
  for (let i = 0; i < 18; i++) { const y = H * (0.05 + rnd() * 0.9); line(c, 'rgba(255,255,255,0.5)', W * 0.012, [[W * 0.72, y], [W, y - H * 0.02]]); }
}), { BW: 25, BH: 136 });
own('golf_club', 40, 900, '', ['#1c2a4a', '#c4202c', '#c4cad0', '#f4f4f0'], plain('#1c2a4a'), plain('#c4cad0'));

// ---------- hand tools ----------
own('hammer', 34, 318, '', ['#c4202c', '#2a2e34', '#d9a868', '#e6c48c'], woodSkin(OAK), plain('#2a2e34'));
own('saw', 40, 40, '', ['#e8702a', '#24282e', '#c4cad0', '#8a9098'], plain('#e8702a'), (c, W, H, n, L, rnd) => { blade(0.86)(c, W, H, n, L, rnd); upText(c, 'NONSTOP', W * 0.4, H * 0.6, H * 0.4, W * 0.24, '#c4501c'); upText(c, cs(L) ? 'NA DŘEVO' : 'FOR WOOD', W * 0.62, H * 0.6, H * 0.3, W * 0.1, '#4a525a'); }, { BW: 124, BH: 432 });
own('ruler', 35, 300, '', ['#f0cf6a', '#24282e', '#f0cf6a', '#d8b04a'], (c, W, H, n, L, rnd) => {
  wood(c, W, H, '#f4d676', rnd, 12); for (let i = 0; i <= 290; i += 2) { const y = H - 5 - i, k = i % 10 === 0 ? 10 : i % 10 === 4 ? 0 : 5; if (k) rect(c, '#2a2014', W - k, y - 0.25, k, 0.5); }
  for (let i = 0; i < 30; i++) turned(c, W - 14, H - 5 - i * 10, 0, () => small(c, String(i), 0, 0, 6, '#2a2014')); upText(c, 'NONSTOP 30 cm', W * 0.2, H / 2, 90, 8, '#a5281c');
});
own('plank', 100, 1200, '', ['#e2bd84', '#c89a5c', '#e2bd84', '#d2a468'], (c, W, H, n, L, rnd) => { wood(c, W, H, '#e2bd84', rnd, 34); for (const [a, b] of [[0.3, 0.22], [0.68, 0.61], [0.4, 0.86]]) { ring(c, '#b07c40', 2, W * a, H * b, 11, 17); disc(c, '#8a5626', W * a, H * b, 6, 9); } }, (c, W, H, n, L, rnd) => { wood(c, W, H, '#dcb478', rnd, 34); disc(c, '#8a5626', W * 0.6, H * 0.4, 6, 10); });
// hanging cards: a dark head with the hole, the thing is in front of the rest
const card = (a, b, head, name, sub, more) => (c, W, H, n, L, rnd) => {
  rect(c, grad(c, 0, 0, 0, H, [lt(a, 0.12), dk(a, 0.18)]), 0, 0, W, H); poly(c, b, [[0, H * 0.9], [W, H * 0.8], [W, H * 0.83], [0, H * 0.93]]); rect(c, '#1f2328', 0, 0, W, head); rect(c, b, 0, head, W, W * 0.02);
  disc(c, '#f4f4f0', W / 2 - 8, 8, 3); disc(c, '#f4f4f0', W / 2 + 8, 8, 3); rect(c, '#f4f4f0', W / 2 - 8, 5, 16, 6); title(c, 'NONSTOP', W * 0.17, 8, W * 0.24, 8, { col: b, one: 1 });
  const k = (head - 13) / 30; title(c, tx(L, name), W / 2, 13 + k * 11, W * 0.9, Math.min(20, k * 19), { col: '#ffffff', one: 1 }); if (sub) small(c, tx(L, sub), W / 2, 13 + k * 24.5, Math.min(8, k * 7), b); if (more) more(c, W, H, L, rnd);
};
own('screwdriver', 80, 260, '1 ks', ['#d8481c', '#24282e', '#c4cad0', '#ffd23c'], card('#f2b01c', '#ffd23c', 30, ['ŠROUBOVÁK', 'SCREWDRIVER'], null, (c, W, H, L) => { upText(c, tx(L, ['KŘÍŽOVÝ PH2', 'CROSS PH2']), W * 0.13, H * 0.56, 130, 11, '#1f2328'); upText(c, tx(L, ['MAGNETICKÝ HROT', 'MAGNETIC TIP']), W * 0.88, H * 0.56, 120, 9, '#7a3a08'); }), null, { use: 'tool' });
own('adhesive_tape', 105, 150, '33 m', ['#1f6fb0', '#ffd23c', '#e8dcb4', '#c8b88a'], card('#2f8ad0', '#ffd23c', 42, ['LEPICÍ PÁSKA', 'STICKY TAPE'], ['PRŮHLEDNÁ, 33 m', 'CLEAR, 33 m']), null, { use: 'tool' });
own('cable_ties', 90, 230, '50 ks', ['#3a7a3c', '#ffd23c', '#2a2e34', '#f4f4f0'], card('#5aa04a', '#ffd23c', 52, ['STAHOVÁKY', 'CABLE TIES'], ['200 mm, 50 KUSŮ', '200 mm, 50 PCS']), null, { use: 'tool' });
own('padlock', 95, 150, '1 ks', ['#24405a', '#ffd23c', '#d8a838', '#a87c1c'], card('#3a6a94', '#ffd23c', 46, ['VISACÍ ZÁMEK', 'PADLOCK'], ['MOSAZ, 2 KLÍČE', 'BRASS, 2 KEYS']), null, { use: 'tool' });
own('skipping_rope', 110, 230, '2,8 m', ['#e0306a', '#2fb0c4', '#ffd23c', '#f4f4f0'], card('#3a2f8a', '#ffd23c', 30, ['ŠVIHADLO', 'SKIPPING ROPE'], null, (c, W, H, L) => { title(c, '2,8 m', W * 0.5, H * 0.955, W * 0.4, 13, { col: '#ffffff', one: 1 }); }), null, { use: 'home' });

const nail = (c, x, y, r, rot) => turned(c, x, y, rot, () => { poly(c, '#6a747e', [[-r * 0.09, -r * 0.9], [r * 0.09, -r * 0.9], [r * 0.09, r * 0.8], [0, r], [-r * 0.09, r * 0.8]]); rect(c, '#d4dadf', -r * 0.05, -r * 0.85, r * 0.05, r * 1.6); rect(c, '#8a949e', -r * 0.26, -r, r * 0.52, r * 0.12); });
const screw = (c, x, y, r, rot) => turned(c, x, y, rot, () => { poly(c, '#b8862c', [[-r * 0.32, -r], [r * 0.32, -r], [r * 0.12, -r * 0.7], [r * 0.1, r * 0.7], [0, r], [-r * 0.1, r * 0.7], [-r * 0.12, -r * 0.7]]); for (let i = 0; i < 8; i++) line(c, i % 2 ? '#f0cc6a' : '#8a6018', r * 0.07, [[-r * 0.16, -r * 0.45 + i * r * 0.16], [r * 0.16, -r * 0.53 + i * r * 0.16]]); });
const smallBox = (a, b, name, sub, g, draw) => (c, W, H, n, L, rnd) => { rect(c, grad(c, 0, 0, 0, H, [lt(a, 0.12), dk(a, 0.15)]), 0, 0, W, H); poly(c, '#f4f1e6', [[W * 0.6, 0], [W, 0], [W, H], [W * 0.52, H]]); poly(c, b, [[W * 0.58, 0], [W * 0.6, 0], [W * 0.52, H], [W * 0.5, H]]); for (let i = 0; i < 5; i++) draw(c, W * (0.65 + i * 0.066), H * (0.44 + (i % 2) * 0.1), H * 0.32, (rnd() - 0.5) * 0.5); title(c, 'NONSTOP', W * 0.14, H * 0.13, W * 0.2, H * 0.11, { col: b, one: 1 }); title(c, tx(L, name), W * 0.28, H * 0.46, W * 0.46, H * 0.36, { col: '#ffffff', one: 1 }); small(c, tx(L, sub), W * 0.28, H * 0.75, H * 0.12, b); small(c, g, W * 0.82, H * 0.91, H * 0.11, dk(a, 0.3)); };
own('nails_box', 120, 70, '500 g', ['#a5281c', '#ffd23c', '#c4cad0', '#8a9098'], smallBox('#a5281c', '#ffd23c', ['HŘEBÍKY', 'NAILS'], ['STAVEBNÍ 100 mm', 'STEEL 100 mm'], '500 g', nail), null, { use: 'tool' });
own('screws', 120, 70, '100 ks', ['#1f5a8a', '#ffd23c', '#d8a838', '#a87c1c'], smallBox('#1f5a8a', '#ffd23c', ['VRUTY', 'SCREWS'], ['DO DŘEVA 5 × 60 mm', 'FOR WOOD 5 × 60 mm'], '100 ks', screw), null, { use: 'tool' });
const tapeDisc = (a, b) => (c, W, H, n, L) => { rect(c, a, 0, 0, W, H); ring(c, b, 2, W / 2, H / 2, W * 0.44); disc(c, '#14171a', W / 2, H / 2, W * 0.13); ring(c, b, 1.4, W / 2, H / 2, W * 0.15); title(c, tx(L, ['STŘÍBRNÁ PÁSKA', 'DUCT TAPE']), W / 2, H * 0.24, W * 0.56, H * 0.2, { col: '#ffffff' }); title(c, 'NONSTOP', W * 0.5, H * 0.73, W * 0.44, H * 0.1, { col: b, one: 1 }); small(c, '50 mm × 25 m', W / 2, H * 0.835, H * 0.06, '#ffffff'); };
own('duct_tape', 110, 110, '25 m', ['#c4281c', '#ffd23c', '#a8b0b8', '#7a828a'], tapeDisc('#c4281c', '#ffd23c'), tapeDisc('#8a1c14', '#ffd23c'), { BW: 110, BH: 110 });
const band = (a, b, name, sub) => (c, W, H, n, L) => { rect(c, grad(c, 0, 0, 0, H, [lt(a, 0.12), dk(a, 0.15)]), 0, 0, W, H); rect(c, b, 0, H * 0.06, W, H * 0.035); rect(c, b, 0, H * 0.905, W, H * 0.035); title(c, 'NONSTOP', W / 2, H * 0.2, W * 0.3, H * 0.13, { col: b, one: 1 }); title(c, tx(L, name), W / 2, H * 0.48, W * 0.88, H * 0.34, { col: '#ffffff', one: 1 }); small(c, tx(L, sub), W / 2, H * 0.77, H * 0.14, b); };
own('garden_hose', 110, 80, '20 m', ['#2f8a3c', '#f2c81c', '#1f6a2c', '#c4cad0'], band('#1f5a2c', '#f2c81c', ['HADICE', 'GARDEN HOSE'], ['20 m, 1/2"', '20 m, 1/2"']), null, { BW: 110, BH: 80, use: 'tool' });
own('rope', 152, 76, '15 m', ['#24405a', '#e8702a', '#e6cf9c', '#c8a868'], band('#24405a', '#ff9a4a', ['LANO', 'ROPE'], ['15 m, UNESE 200 kg', '15 m, HOLDS 200 kg']), null, { BW: 152, BH: 76, use: 'tool' });
own('wire', 60, 26, '10 m', ['#24282e', '#f2b01c', '#c4cad0', '#8a9098'], (c, W, H, n, L) => { rect(c, '#24282e', 0, 0, W, H); rect(c, '#f2b01c', 0, H * 0.84, W, H * 0.08); title(c, tx(L, ['DRÁT', 'WIRE']), W * 0.36, H * 0.44, W * 0.5, H * 0.5, { col: '#ffffff', one: 1 }); small(c, '10 m', W * 0.8, H * 0.32, 6, '#f2b01c'); small(c, 'NONSTOP', W * 0.8, H * 0.62, 4.4, '#ffffff'); }, null);
own('paint_can', 257, 164, '2,5 l', ['#f4f4f0', '#2f7fc4', '#3f9ad8', '#1f6aa8'], (c, W, H, n, L, rnd) => {
  rect(c, '#f4f4f0', 0, 0, W, H); rect(c, grad(c, 0, 0, 0, H, ['#58b0ea', '#1f6aa8']), 0, H * 0.5, W, H * 0.5); wave(c, '#3f9ad8', W, H * 0.62, H * 0.5, H * 0.04, W * 0.34, 0.4); for (let i = 0; i < 9; i++) { const x = W * (0.05 + i * 0.115), l = H * (0.05 + rnd() * 0.16); rect(c, '#3f9ad8', x - 4, H * 0.55, 8, l); disc(c, '#3f9ad8', x, H * 0.55 + l, 4); }
  title(c, 'NONSTOP', W / 2, H * 0.1, W * 0.2, H * 0.08, { col: '#c4281c', one: 1 }); title(c, tx(L, ['BARVA', 'PAINT']), W / 2, H * 0.3, W * 0.4, H * 0.26, { col: '#1f3a5a', one: 1 }); small(c, tx(L, ['NA KOV I DŘEVO, MODRÁ', 'METAL AND WOOD, BLUE']), W / 2, H * 0.465, H * 0.05, '#1f3a5a'); title(c, '2,5 l', W * 0.5, H * 0.88, W * 0.16, H * 0.12, { col: '#ffffff', one: 1 });
}, null, { use: 'tool' });

// ---------- power tools: one family, one look ----------
const POW = ['#6b46c1', '#26282e', '#ffb81c', '#8a8f98'], PW = POW[0], PD = POW[1], PY = POW[2];
const kit = (c, x, y, r) => ({ p: (col, q) => poly(c, col, q.map(([a, b]) => [x + a * r, y + b * r])), d: (col, a, b, w, h = w, t = 0) => disc(c, col, x + a * r, y + b * r, w * r, h * r, t), l: (col, w, q) => line(c, col, w * r, q.map(([a, b]) => [x + a * r, y + b * r])), b: (col, a, b, w, h) => rect(c, col, x + a * r, y + b * r, w * r, h * r) });
const packD = (k, a, b, w = 0.62, h = 0.26) => { k.b(PD, a, b, w, h); k.b(PW, a, b + h * 0.38, w, h * 0.24); };
const gun = impact => (c, x, y, r) => { const k = kit(c, x, y, r), f = impact ? 0.2 : 0.35; k.p(PD, [[-0.42, -0.2], [0, -0.2], [-0.12, 0.6], [-0.56, 0.6]]); k.d(PY, -0.02, 0, 0.09, 0.15); packD(k, -0.8, 0.52, 0.76, 0.3); k.b(PW, -0.72, -0.62, 0.72 + f, 0.46); k.d(PD, -0.72, -0.39, 0.12, 0.23); k.b(PD, f - 0.12, -0.62, 0.12, 0.46); if (impact) { k.b('#c4cad0', f, -0.5, 0.2, 0.22); k.b('#8a929a', f + 0.2, -0.43, 0.36, 0.08); } else { k.b('#3a3e44', f, -0.56, 0.22, 0.34); k.b('#c4cad0', f + 0.22, -0.5, 0.08, 0.22); k.b('#8a929a', f + 0.3, -0.42, 0.4, 0.06); } k.b('rgba(255,255,255,0.25)', -0.66, -0.58, 0.6 + f, 0.07); };
const sawD = (c, x, y, r) => { const k = kit(c, x, y, r), q = []; for (let i = 0; i < 44; i++) { const a = i / 44 * TAU, w = i % 2 ? 0.6 : 0.53; q.push([0.1 + Math.cos(a) * w, 0.2 + Math.sin(a) * w]); } k.p('#c4cad0', q); k.d('#8a929a', 0.1, 0.2, 0.15); k.b('#8a929a', -0.9, 0.42, 1.9, 0.07); k.l(PD, 0.2, [[0.45, -0.25], [0.1, -0.68], [-0.45, -0.64], [-0.78, -0.2]]); packD(k, -1, 0, 0.42, 0.34); const g = [[-0.55, 0.36]]; for (let i = 0; i <= 14; i++) { const a = Math.PI * (1 + i / 14); g.push([0.1 + Math.cos(a) * 0.65, 0.18 + Math.sin(a) * 0.65]); } g.push([0.75, 0.36]); k.p(PW, g); k.d(PD, 0.1, 0.1, 0.22); };
const grindD = (c, x, y, r) => { const k = kit(c, x, y, r); packD(k, -1, -0.24, 0.3, 0.48); k.b(PD, -0.74, -0.16, 0.6, 0.3); k.b(PW, -0.2, -0.24, 0.6, 0.46); k.b('#a5adb5', 0.38, -0.26, 0.36, 0.46); k.b('#6a7078', 0.44, 0.18, 0.26, 0.1); k.d('#4a4e54', 0.57, 0.34, 0.42, 0.07); k.d(PY, 0.57, 0.34, 0.16, 0.03); k.l('#ffb81c', 0.03, [[0.95, 0.38], [1.1, 0.6]]); k.l('#ff7a1c', 0.03, [[0.9, 0.4], [0.98, 0.68]]); };
const jigD = (c, x, y, r) => { const k = kit(c, x, y, r); k.l(PD, 0.2, [[0.58, -0.2], [0.5, -0.6], [-0.4, -0.62], [-0.72, -0.2]]); packD(k, -0.98, -0.3, 0.34, 0.5); k.b(PW, -0.66, -0.26, 1.2, 0.46); k.b('#a5adb5', 0.54, -0.2, 0.18, 0.4); k.b('#8a929a', -0.6, 0.3, 1.45, 0.07); k.p('#c4cad0', [[0.52, 0.2], [0.62, 0.2], [0.6, 0.86], [0.52, 0.78]]); };
const sandD = (c, x, y, r) => { const k = kit(c, x, y, r); k.b('#d8b070', -0.62, 0.56, 1.24, 0.06); k.b(PD, -0.62, 0.4, 1.24, 0.16); k.p(PW, [[-0.5, 0.4], [0.5, 0.4], [0.38, -0.3], [-0.38, -0.3]]); k.d(PD, 0, -0.36, 0.44, 0.26); packD(k, -0.98, -0.42, 0.4, 0.36); k.b('#3a3e44', 0.5, 0.06, 0.42, 0.28); };
const blowD = (c, x, y, r) => { const k = kit(c, x, y, r); k.p(PD, [[-0.2, -0.05], [0.95, 0.24], [0.95, 0.38], [-0.2, 0.32]]); k.l(PD, 0.13, [[-0.3, -0.12], [-0.36, -0.42], [-0.72, -0.44], [-0.84, -0.05]]); k.d(PW, -0.56, 0.12, 0.34); k.b(PW, -0.56, -0.12, 0.4, 0.4); k.d(PD, -0.56, 0.12, 0.2); packD(k, -1.05, -0.12, 0.26, 0.42); for (const [a, b] of [[1.02, 0.12], [1.04, 0.3], [1.02, 0.5]]) k.l('rgba(255,255,255,0.8)', 0.03, [[a, b], [a + 0.18, b + 0.05]]); };
const setD = (c, x, y, r) => { gun(0)(c, x - r * 0.55, y - r * 0.25, r * 0.5); grindD(c, x + r * 0.6, y - r * 0.35, r * 0.45); sawD(c, x - r * 0.45, y + r * 0.55, r * 0.42); jigD(c, x + r * 0.62, y + r * 0.5, r * 0.42); };
// the dark bar with the word sits at x 4..50 %, y 3..17 %: the bare tools and the battery print the same piece
const power = (id, W, H, sub, draw, size = 0.27) => own(id, W, H, '18 V', POW, (c, W, H, n, L) => {
  rect(c, grad(c, 0, 0, W, H, ['#8460dc', '#4a2c94']), 0, 0, W, H); poly(c, '#f4f1ea', [[W * 0.56, 0], [W, 0], [W, H], [W * 0.44, H]]); poly(c, PY, [[W * 0.54, 0], [W * 0.56, 0], [W * 0.44, H], [W * 0.42, H]]); rays(c, 'rgba(107,70,193,0.08)', W * 0.74, H * 0.5, Math.min(W * 0.26, H * 0.46), 16);
  rect(c, PD, W * 0.02, H * 0.015, W * 0.5, H * 0.17); title(c, 'NONSTOP', W * 0.27, H * 0.1, W * 0.38, H * 0.11, { col: PY, one: 1 });
  title(c, n, W * 0.24, H * 0.42, W * 0.4, H * 0.32, { col: '#ffffff' }); small(c, tx(L, sub), W * 0.23, H * 0.67, Math.min(H * 0.07, W * 0.38 / (tx(L, sub).length * 0.5)), '#ffe0a0'); disc(c, PY, W * 0.12, H * 0.85, Math.min(W, H) * 0.095); title(c, '18 V', W * 0.12, H * 0.855, Math.min(W, H) * 0.15, H * 0.09, { col: PD, one: 1 }); small(c, tx(L, ['S BATERIÍ', 'WITH BATTERY']), W * 0.31, H * 0.86, Math.min(H * 0.06, W * 0.036), '#ffffff'); draw(c, W * 0.74, H * 0.52, Math.min(W * size * 0.86, H * 0.42));
}, null, { BW: W, BH: H, use: 'tool' });
power('cordless_drill', 340, 290, ['2 RYCHLOSTI, 50 Nm', '2 SPEEDS, 50 Nm'], gun(0)); power('impact_driver', 300, 260, ['180 Nm, NA VRUTY', '180 Nm, FOR SCREWS'], gun(1)); power('circular_saw', 430, 300, ['KOTOUČ 165 mm', '165 mm BLADE'], sawD);
power('angle_grinder', 400, 180, ['KOTOUČ 125 mm', '125 mm DISC'], grindD); power('jigsaw', 360, 280, ['ŘEŽE DO 65 mm', 'CUTS UP TO 65 mm'], jigD); power('orbital_sander', 280, 240, ['KOTOUČ 125 mm', '125 mm PAD'], sandD);
power('leaf_blower', 720, 280, ['200 km/h', '200 km/h'], blowD); power('power_tool_set', 600, 420, ['4 STROJE A 2 BATERIE', '4 TOOLS AND 2 BATTERIES'], setD, 0.3);
const logoOnly = (a, b) => (c, W, H) => { rect(c, a, 0, 0, W, H); rect(c, dk(a, 0.35), W * 0.02, H * 0.015, W * 0.5, H * 0.17); title(c, 'NONSTOP', W * 0.27, H * 0.1, W * 0.4, H * 0.11, { col: b, one: 1 }); };
own('bench_vise', 300, 180, '', ['#2c5aa0', '#24282e', '#c4cad0', '#8a9098'], logoOnly('#2c5aa0', '#ffffff'), plain('#2c5aa0'));
own('tool_bag', 116, 56, '', ['#3a4a5a', '#e8702a', '#24282e', '#c4cad0'], (c, W, H, n, L) => { rect(c, '#24282e', 0, 0, W, H); ring(c, '#e8702a', 1, W / 2, H / 2, W * 0.6); rect(c, '#e8702a', 0, 0, W, 3); rect(c, '#e8702a', 0, H - 3, W, 3); title(c, 'NONSTOP', W / 2, H * 0.44, W * 0.8, H * 0.46, { col: '#ffffff', one: 1 }); small(c, tx(L, ['NÁŘADÍ', 'TOOLS']), W / 2, H * 0.76, 9, '#ff9a4a'); }, null);

// ---------- sport ----------
own('baseball_bat', 90, 568, '', ['#d9a868', '#24282e', '#c4202c', '#c08a48'], (c, W, H, n, L, rnd) => { wood(c, W, H, ASH, rnd, 30); rect(c, '#8a2018', 0, H * 0.93, W, H * 0.01); rect(c, '#8a2018', 0, H * 0.46, W, H * 0.006); disc(c, '#8a2018', W / 2, H * 0.24, W * 0.23, H * 0.11); ring(c, '#f4e6c4', 1.4, W / 2, H * 0.24, W * 0.2, H * 0.1); upText(c, 'NONSTOP', W / 2, H * 0.24, H * 0.16, W * 0.2, '#f4e6c4'); });
own('football', 100, 100, '', ['#f4f4f0', '#1f2328', '#f4f4f0', '#1f2328'], plain('#f4f4f0'), plain('#1f2328'));
own('frisbee', 200, 200, '', ['#ff6a2c', '#1f2a5a', '#ffd23c', '#ffffff'], (c, W, H, n, L) => { rect(c, '#ff6a2c', 0, 0, W, H); disc(c, '#1f2a5a', W / 2, H / 2, W * 0.47); rays(c, '#ffd23c', W / 2, H / 2, W * 0.46, 14); disc(c, '#ff6a2c', W / 2, H / 2, W * 0.34); ring(c, '#ffffff', 3, W / 2, H / 2, W * 0.34); title(c, 'NONSTOP', W / 2, H * 0.47, W * 0.54, H * 0.2, { col: '#ffffff', edge: '#1f2a5a', edgeW: 0.16, one: 1 }); small(c, '175 g', W / 2, H * 0.62, 12, '#1f2a5a'); });
own('bike_pump', 53, 290, '', ['#1f7fc4', '#24282e', '#c4cad0', '#8a9098'], (c, W, H, n, L) => { rect(c, grad(c, 0, 0, 0, H, ['#3a9ae0', '#1a6098']), 0, 0, W, H); poly(c, '#ffffff', [[0, H * 0.86], [W, H * 0.8], [W, H * 0.82], [0, H * 0.88]]); upText(c, 'NONSTOP', W * 0.62, H * 0.42, H * 0.5, W * 0.34, '#ffffff'); }, null);
own('bike_lock', 108, 122, '1 ks', ['#c4281c', '#24282e', '#c4cad0', '#8a9098'], (c, W, H, n, L) => { rect(c, grad(c, 0, 0, 0, H, ['#e0402c', '#8a1c14']), 0, 0, W, H); title(c, 'NONSTOP', W / 2, H * 0.12, W * 0.44, H * 0.09, { col: '#ffd23c', one: 1 }); title(c, tx(L, ['ZÁMEK NA KOLO', 'BIKE LOCK']), W / 2, H * 0.36, W * 0.84, H * 0.3, { col: '#ffffff' }); for (let i = 0; i < 10; i++) rect(c, i < 8 ? '#ffd23c' : 'rgba(255,255,255,0.3)', W * (0.14 + i * 0.074), H * 0.62, W * 0.055, H * 0.1); small(c, tx(L, ['STUPEŇ OCHRANY 8/10', 'SECURITY LEVEL 8/10']), W / 2, H * 0.8, H * 0.07, '#ffffff'); }, null, { BW: 108, BH: 122, use: 'home' });
const stitched = (a, b, name, sub, draw) => (c, W, H, n, L, rnd) => { rect(c, grad(c, 0, 0, 0, H, [lt(a, 0.12), a, dk(a, 0.2)]), 0, 0, W, H); rect(c, b, 0, H * 0.3, W * 0.1, H * 0.4); const x = W * 0.35, y = H * 0.36, w = W * 0.3, h = H * 0.3; rect(c, '#f4f1e6', x, y, w, h); rect(c, b, x, y, w, h * 0.08); title(c, tx(L, name), W / 2, y + h * 0.42, w * 0.86, h * 0.42, { col: dk(a, 0.3), one: 1 }); small(c, 'NONSTOP', W / 2, y + h * 0.18, h * 0.13, '#c4281c'); small(c, tx(L, sub), W / 2, y + h * 0.8, Math.min(h * 0.17, w * 0.9 / (tx(L, sub).length * 0.5)), '#2a2e34'); if (draw) draw(c, W, H, rnd); };
own('sleeping_bag', 446, 352, '', ['#2c5a8a', '#e8702a', '#24405a', '#c4cad0'], stitched('#2c5a8a', '#e8702a', ['SPACÁK', 'SLEEPING BAG'], ['DO −5 °C, 200 cm', 'TO −5 °C, 200 cm']), null, { BW: 446, BH: 352, use: 'home' });
own('tent', 596, 242, '', ['#3a7a3c', '#f2b01c', '#24282e', '#c4cad0'], stitched('#3a7a3c', '#f2b01c', ['STAN', 'TENT'], ['PRO 2 OSOBY, 210 × 140 cm', 'FOR 2, 210 × 140 cm']), null, { BW: 596, BH: 242, use: 'home' });
own('fishing_rod', 40, 100, '', ['#1f3a5a', '#c4202c', '#c89a5c', '#e6c48c'], plain('#1f3a5a'), plain('#c89a5c'));
own('camping_stove', 320, 120, '1 ks', ['#c4401c', '#3a3e44', '#2f8ae0', '#c4cad0'], (c, W, H, n, L, rnd) => {
  rect(c, grad(c, 0, 0, W, 0, ['#d8501c', '#8a2410']), 0, 0, W, H); poly(c, '#24305a', [[W * 0.62, 0], [W, 0], [W, H], [W * 0.56, H]]); rect(c, '#5a1c0c', W * 0.02, H * 0.015, W * 0.5, H * 0.17); title(c, 'NONSTOP', W * 0.27, H * 0.1, W * 0.38, H * 0.11, { col: '#ffd23c', one: 1 });
  title(c, n, W * 0.29, H * 0.48, W * 0.5, H * 0.36, { col: '#ffffff', one: 1 }); small(c, tx(L, ['1 HOŘÁK, 2,2 kW, NA KARTUŠI', '1 BURNER, 2.2 kW, GAS CANISTER']), W * 0.29, H * 0.8, H * 0.085, '#ffe0a0'); const x = W * 0.8, y = H * 0.62;
  for (let i = 0; i < 9; i++) { const a = (i - 4) * 0.2; poly(c, i % 2 ? '#7ac8ff' : '#2f8ae0', [[x + a * 60 - 5, y], [x + a * 60 + 5, y], [x + a * 72, y - H * (0.28 - Math.abs(a) * 0.12)]]); } rect(c, '#3a3e44', x - 58, y, 116, 7); rect(c, '#c4cad0', x - 50, y + 7, 100, 22); ball('#24282e')(c, x + 36, y + 18, 7);
}, null, { BW: 320, BH: 120, use: 'tool' });
// used again by packrest.js and packrest2.js
export { cs, tx, wood, woodSkin, blade, upText, plain, card, smallBox, band, kit };
