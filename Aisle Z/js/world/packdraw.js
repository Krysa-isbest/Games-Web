// Drawing helpers for the printed packaging: used by packart.js (snacks, cells) and packfood.js (food and drinks).
const FONT = 'Oswald, Arial Narrow, sans-serif';
export const TAU = Math.PI * 2;

// ---------- small drawing helpers (units: mm of the panel) ----------
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const rect = (c, col, x, y, w, h) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
export function disc(c, col, x, y, rx, ry = rx, rot = 0) { c.fillStyle = col; c.beginPath(); c.ellipse(x, y, rx, ry, rot, 0, TAU); c.fill(); }
export function poly(c, col, pts) { c.fillStyle = col; c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.closePath(); c.fill(); }
export function grad(c, x0, y0, x1, y1, stops) { const g = c.createLinearGradient(x0, y0, x1, y1); stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s)); return g; }
// a filled shape below a wave line
export function wave(c, col, W, H, y, amp, len, ph = 0) {
  c.fillStyle = col; c.beginPath(); c.moveTo(0, H);
  for (let i = 0; i <= 24; i++) { const x = W * i / 24; c.lineTo(x, y + Math.sin(x / len * TAU + ph) * amp); }
  c.lineTo(W, H); c.closePath(); c.fill();
}
export function rays(c, col, cx, cy, r, n) { for (let i = 0; i < n; i++) { const a = i / n * TAU, b = (i + 0.5) / n * TAU; poly(c, col, [[cx, cy], [cx + Math.cos(a) * r, cy + Math.sin(a) * r], [cx + Math.cos(b) * r, cy + Math.sin(b) * r]]); } }
export function splitName(s) {
  const w = s.split(' ');
  if (w.length < 2) return [s];
  let best = null, bw = 1e9;
  for (let i = 1; i < w.length; i++) { const a = w.slice(0, i).join(' '), b = w.slice(i).join(' '), m = Math.max(a.length, b.length); if (m < bw) { bw = m; best = [a, b]; } }
  return best;
}
// one or two lines of text, as large as fits in maxW x maxH, centred on (x, y)
export function title(c, text, x, y, maxW, maxH, o = {}) {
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
export function small(c, text, x, y, size, col, align = 'center') { c.font = `400 ${size}px ${FONT}`; c.textAlign = align; c.textBaseline = 'middle'; c.fillStyle = col; c.fillText(text, x, y); }
export function crimp(c, W, y0, y1, dark = 'rgba(0,0,0,0.16)', light = 'rgba(255,255,255,0.2)') {
  const h = y1 - y0, n = 6;
  for (let i = 0; i < n; i++) { rect(c, dark, 0, y0 + h * (i + 0.05) / n, W, h * 0.42 / n); rect(c, light, 0, y0 + h * (i + 0.5) / n, W, h * 0.3 / n); }
}

// ---------- food drawings ----------
export function chip(c, x, y, r, rot) {
  disc(c, 'rgba(80,35,0,0.35)', x + r * 0.08, y + r * 0.12, r, r * 0.74, rot);
  disc(c, '#d98a1e', x, y, r, r * 0.74, rot);
  disc(c, '#f4c24a', x, y, r * 0.88, r * 0.62, rot);
  disc(c, '#fbdc82', x - Math.cos(rot) * r * 0.2, y - r * 0.1, r * 0.48, r * 0.27, rot);
  for (let i = 0; i < 5; i++) { const a = i * 2.4 + x; disc(c, 'rgba(160,90,20,0.55)', x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.32, r * 0.05); }
}
export function peanut(c, x, y, r, rot) {
  c.save(); c.translate(x, y); c.rotate(rot);
  for (const [col, k] of [['#8a5a22', 1.08], ['#d9a55a', 1]]) { disc(c, col, -r * 0.62, 0, r * 0.62 * k, r * 0.56 * k); disc(c, col, r * 0.62, 0, r * 0.68 * k, r * 0.6 * k); rect(c, col, -r * 0.6, -r * 0.4 * k, r * 1.2, r * 0.8 * k); }
  c.strokeStyle = 'rgba(120,70,20,0.6)'; c.lineWidth = r * 0.06;
  for (const k of [-0.28, 0, 0.28]) { c.beginPath(); c.moveTo(-r * 1.05, k * r); c.bezierCurveTo(-r * 0.4, k * r * 1.5, r * 0.3, k * r * 0.6, r * 1.1, k * r); c.stroke(); }
  disc(c, 'rgba(255,240,200,0.5)', -r * 0.7, -r * 0.24, r * 0.3, r * 0.12);
  c.restore();
}
export function popcorn(c, x, y, r, rnd) {
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + rnd(); disc(c, '#e3c98a', x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.5 + r * 0.06, r * 0.5); }
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + rnd(); disc(c, i % 2 ? '#fff6dc' : '#fffdf4', x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.45, r * 0.44); }
  disc(c, '#e0a63a', x + r * 0.1, y + r * 0.14, r * 0.17);
}
export function bear(c, x, y, s, col, rot) {
  c.save(); c.translate(x, y); c.rotate(rot);
  for (const [cc, k] of [['rgba(60,20,0,0.3)', 1.1], [col, 1]]) {
    for (const q of [-1, 1]) { disc(c, cc, q * s * 0.3, -s * 0.88, s * 0.17 * k); disc(c, cc, q * s * 0.45, -s * 0.08, s * 0.2 * k, s * 0.17 * k); disc(c, cc, q * s * 0.3, s * 0.62, s * 0.24 * k, s * 0.27 * k); }
    disc(c, cc, 0, s * 0.16, s * 0.46 * k, s * 0.54 * k); disc(c, cc, 0, -s * 0.58, s * 0.38 * k, s * 0.35 * k);
  }
  disc(c, 'rgba(255,255,255,0.45)', -s * 0.15, -s * 0.7, s * 0.12, s * 0.08); disc(c, 'rgba(255,255,255,0.35)', -s * 0.18, 0, s * 0.12, s * 0.2);
  c.restore();
}
export function cracker(c, x, y, r) {
  disc(c, 'rgba(0,0,0,0.3)', x + r * 0.07, y + r * 0.1, r);
  for (let i = 0; i < 20; i++) { const a = i / 20 * TAU; disc(c, '#c98a35', x + Math.cos(a) * r * 0.9, y + Math.sin(a) * r * 0.9, r * 0.14); }
  disc(c, '#c98a35', x, y, r * 0.92); disc(c, '#edc06c', x, y, r * 0.84);
  for (const [a, b] of [[0, 0], [-0.4, -0.3], [0.4, -0.3], [-0.4, 0.3], [0.4, 0.3], [0, -0.58], [0, 0.58]]) disc(c, '#a56a24', x + a * r, y + b * r, r * 0.06);
}
export function chocoSquare(c, x, y, s) {
  rect(c, '#2a130a', x, y, s, s); rect(c, '#6a3a20', x + s * 0.03, y + s * 0.03, s * 0.94, s * 0.94);
  poly(c, '#85502f', [[x + s * 0.03, y + s * 0.03], [x + s * 0.97, y + s * 0.03], [x + s * 0.8, y + s * 0.2], [x + s * 0.2, y + s * 0.2]]);
  poly(c, '#3d1f10', [[x + s * 0.03, y + s * 0.97], [x + s * 0.97, y + s * 0.97], [x + s * 0.8, y + s * 0.8], [x + s * 0.2, y + s * 0.8]]);
  rect(c, '#5a2f19', x + s * 0.2, y + s * 0.2, s * 0.6, s * 0.6);
}
export function leaf(c, x, y, r, rot, col) {
  c.save(); c.translate(x, y); c.rotate(rot); c.fillStyle = col; c.beginPath(); c.moveTo(-r, 0); c.bezierCurveTo(-r * 0.4, -r * 0.75, r * 0.5, -r * 0.6, r, 0); c.bezierCurveTo(r * 0.5, r * 0.6, -r * 0.4, r * 0.75, -r, 0); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = r * 0.07; c.beginPath(); c.moveTo(-r, 0); c.lineTo(r * 0.8, 0);
  for (const k of [-0.4, 0, 0.4]) { c.moveTo(k * r, 0); c.lineTo((k + 0.25) * r, -r * 0.32); c.moveTo(k * r, 0); c.lineTo((k + 0.25) * r, r * 0.32); }
  c.stroke(); c.restore();
}

// texts that several packs use
export const G = lang => (lang === 'cs' ? { lang, salted: 'SOLENÉ', mint: 'MÁTA', roasted: 'PRAŽENÉ A SOLENÉ', butter: 'S MÁSLEM', milk: 'MLÉČNÁ', fruit: 'OVOCNÁ PŘÍCHUŤ', oven: 'KŘUPAVÉ Z PECE', hazel: 'S OŘÍŠKY', by: 'Vyrobeno pro večerku', info: 'VÝŽIVOVÉ ÚDAJE', rows: ['Energie', 'Tuky', 'Sacharidy', 'Bílkoviny', 'Sůl'],
  use: { clean: ['POUŽITÍ', 'Řeďte podle návodu', 'Používejte rukavice', 'Nemíchejte s jinými čističi', 'Uchovávejte mimo dosah dětí'], care: ['POUŽITÍ', 'Pro každodenní péči', 'Dermatologicky testováno', 'Jen k vnějšímu použití', 'Skladujte v suchu'], med: ['INFORMACE', 'Čtěte příbalový leták', 'Skladujte do 25 °C', 'Uchovávejte mimo dosah dětí', 'Poraďte se s lékárníkem'], home: ['INFORMACE', 'Pro domácnost', 'Skladujte v suchu', 'Chraňte před ohněm', 'Obal vraťte k recyklaci'], tool: ['POZOR', 'Noste ochranné brýle', 'Čtěte návod k použití', 'Držte mimo dosah dětí', 'Baterii neházejte do ohně'], elec: ['NÁVOD', 'Chraňte před vodou', 'Záruka 2 roky', 'Nevhazujte do popelnice', 'Jen pro domácí použití'], toy: ['UPOZORNĚNÍ', 'Vhodné od 3 let', 'Obsahuje malé části', 'Hrajte si pod dohledem', 'Obal vraťte k recyklaci'] } }
  : { lang, salted: 'SALTED', mint: 'MINT', roasted: 'ROASTED & SALTED', butter: 'BUTTERED', milk: 'MILK', fruit: 'FRUIT FLAVOUR', oven: 'OVEN BAKED', hazel: 'WITH HAZELNUTS', by: 'Made for the corner shop', info: 'NUTRITION FACTS', rows: ['Energy', 'Fat', 'Carbohydrates', 'Protein', 'Salt'],
  use: { clean: ['HOW TO USE', 'Dilute as directed', 'Wear gloves', 'Do not mix with other cleaners', 'Keep away from children'], care: ['HOW TO USE', 'For daily care', 'Dermatologically tested', 'For external use only', 'Store in a dry place'], med: ['INFORMATION', 'Read the leaflet', 'Store below 25 °C', 'Keep away from children', 'Ask your pharmacist'], home: ['INFORMATION', 'For household use', 'Store in a dry place', 'Keep away from fire', 'Please recycle the pack'], tool: ['WARNING', 'Wear safety glasses', 'Read the manual', 'Keep away from children', 'Keep batteries out of fire'], elec: ['INSTRUCTIONS', 'Keep away from water', '2-year warranty', 'Do not throw in the bin', 'For home use only'], toy: ['PLEASE NOTE', 'For ages 3 and up', 'Contains small parts', 'Play with an adult near', 'Please recycle the pack'] } });

// the standard back of a pack: name, nutrition table (or directions, P.use = clean, care, med, home, tool, elec, toy), barcode
export function backPanel(c, P, W, H, name, L, rnd) {
  rect(c, P.col[0], 0, 0, W, H);
  rect(c, 'rgba(0,0,0,0.12)', 0, H * 0.5, W, H * 0.5);
  const m = Math.min(W, H) * 0.12, land = W > H * 1.3;
  const nw = land ? W * 0.3 : W - 2 * m;
  title(c, name, land ? m + nw / 2 : W / 2, land ? H * 0.32 : H * 0.17, nw, land ? H * 0.3 : H * 0.12, { col: '#fff' });
  // nutrition table
  const tx = land ? W * 0.4 : m, ty = land ? H * 0.22 : H * 0.28, tw = land ? W * 0.3 : W - 2 * m, th = land ? H * 0.56 : H * 0.3;
  rect(c, '#f7f4ea', tx, ty, tw, th);
  const r = th / 6.4;
  const use = P.use && L.use[P.use];
  small(c, use ? use[0] : L.info, tx + tw / 2, ty + r * 0.75, r * 0.72, '#141414');
  if (use) use.slice(1).forEach((s, i) => { const y = ty + r * (1.95 + i * 1.12); rect(c, 'rgba(0,0,0,0.35)', tx + tw * 0.04, y - r * 0.56, tw * 0.92, r * 0.05); small(c, s, tx + tw * 0.06, y, Math.min(r * 0.62, tw * 0.88 / (s.length * 0.5)), '#222', 'left'); });
  else L.rows.forEach((s, i) => {
    const y = ty + r * (1.7 + i * 0.93);
    rect(c, 'rgba(0,0,0,0.35)', tx + tw * 0.04, y - r * 0.5, tw * 0.92, r * 0.05);
    small(c, s, tx + tw * 0.06, y, r * 0.58, '#222', 'left');
    small(c, i ? (rnd() * 40 + 1).toFixed(1) + ' g' : Math.round(1500 + rnd() * 900) + ' kJ', tx + tw * 0.94, y, r * 0.58, '#222', 'right');
  });
  // barcode
  const bx = land ? W * 0.75 : W * 0.5, by = land ? H * 0.3 : H * 0.68, bw = land ? W * 0.18 : W * 0.38, bh = land ? H * 0.4 : H * 0.15;
  rect(c, '#fff', bx, by, bw, bh);
  for (let x = bx + bw * 0.07; x < bx + bw * 0.92;) { const w = bw * (0.012 + rnd() * 0.022); rect(c, '#111', x, by + bh * 0.1, w, bh * 0.68); x += w + bw * (0.012 + rnd() * 0.02); }
  small(c, '8 590' + Math.floor(100000 + rnd() * 899999), bx + bw / 2, by + bh * 0.89, Math.min(bh * 0.15, bw * 0.17), '#111');
  title(c, L.by, land ? m * 0.6 + nw / 2 : W * 0.5, land ? H * 0.7 : H * 0.91, land ? nw : W * 0.6, Math.min(W, H) * (land ? 0.3 : 0.055), { col: '#fff', one: !land });
  if (!land) small(c, P.g, W * 0.26, H * 0.75, W * 0.09, '#fff');
}
