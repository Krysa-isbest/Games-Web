// Canvas atlases (design 20.6: many items, few meshes; each item differs by its label).
//  * product atlas: one cell per catalog item, drawn once at start. Geometry UVs: v 0.16..1 = the label,
//    v 0..0.12 = the "cap" colour (lids, metal heads, glass necks). See shapes3d.js.
//  * tag atlas: one price tag per (item, price) in this round, in the UI language (7.6).
//  * count atlas: "0 ks" .. "12 ks".
//  * sign atlas: one hanging sign per section (7.4 aisle sign), in the UI language.
import * as THREE from 'three';
import { ITEMS } from '../data/items.js';
import { SECTIONS } from '../data/sections.js';
import { hash32 } from '../core/rng.js';
import { itemName, t, money } from '../core/i18n.js';

export const ATLAS = 2048, CELL = 112, COLS = 18;
const PAD = 3;

// natural and material colours; other items get a colour from their section and id
const LOOK = {
  apple: ['#c8352b', '#6b8e23', 'fruit'], banana: ['#f2d23c', '#6b5a2b', 'fruit'], orange: ['#f08a1c', '#6b8e23', 'fruit'],
  lemon: ['#f4e04d', '#8a9a2b', 'fruit'], onion: ['#c79a5b', '#e8d5b0', 'fruit'], carrot: ['#ec7a1f', '#5d8f2a', 'fruit'],
  tomato: ['#d23a2a', '#4f7a26', 'fruit'], cucumber: ['#3f7a2e', '#9dbb5a', 'fruit'], pepper: ['#d8322a', '#3d6b22', 'fruit'],
  cabbage: ['#9fc46a', '#d8e8b0', 'fruit'], garlic: ['#efe9dc', '#cbbfa6', 'fruit'], lettuce: ['#7bb84a', '#cde59a', 'fruit'],
  pear: ['#b5c450', '#6b5a2b', 'fruit'], grapes: ['#5b2a4f', '#e8e8e8', 'tray'], rubber_ball: ['#e8402a', '#f4d21f', 'fruit'],
  easter_eggs: ['#e8b4d0', '#ffd21f', 'fruit'], pumpkin: ['#e07a1f', '#5d6b2a', 'fruit'],
  bread: ['#8a5a2b', '#c99a5b', 'bread'], toast_bread: ['#d9b27a', '#f1e1bf', 'bread'], rohlik: ['#d8a35c', '#f0d39a', 'bread'],
  baguette: ['#d29a52', '#f1d29a', 'bread'], croissant: ['#d99a45', '#f3cf8a', 'bread'], bagel: ['#c98a45', '#e8c48a', 'bread'],
  pretzel: ['#8a4f22', '#f4f1ea', 'bread'], donut: ['#d99a55', '#f4a8c8', 'bread'], buchta: ['#e0b070', '#f4e1b0', 'bread'],
  cake_slice: ['#f4e1c8', '#7a3b2a', 'bread'], hot_dog: ['#d8a35c', '#b5462f', 'bread'], salami: ['#9a3b35', '#e8d0c0', 'bread'],
  cooked_ham: ['#e8a0a0', '#f4f1ea', 'bread'], potatoes: ['#b58e5a', '#e8d5b0', 'sack'],
  frying_pan: ['#26282b', '#3a3d42', 'metal'], pot: ['#b8bcc2', '#26282b', 'metal'], pressure_cooker: ['#c2c6cc', '#26282b', 'metal'],
  kitchen_knife: ['#26282b', '#d8dce0', 'tool'], hunting_knife: ['#5a3b22', '#c8ccd0', 'tool'], shiv: ['#b8a88c', '#9aa0a6', 'tool'], machete: ['#26282b', '#b8bcc2', 'tool'],
  hammer: ['#c8a060', '#5a5f66', 'tool'], saw: ['#d8322a', '#c8ccd0', 'tool'], screwdriver: ['#f2c22a', '#c8ccd0', 'tool'],
  axe: ['#b58a55', '#5a5f66', 'tool'], fire_axe: ['#c9302a', '#d8322a', 'tool'], crowbar: ['#c9302a', '#2b2d30', 'tool'],
  sledgehammer: ['#b58a55', '#3a3d42', 'tool'], golf_club: ['#26282b', '#c8ccd0', 'tool'], shovel: ['#b58a55', '#5a5f66', 'tool'],
  rake: ['#b58a55', '#2f8a3a', 'tool'], baseball_bat: ['#c8965a', '#2b2d30', 'tool'], plank: ['#c8a070', '#b08a5a', 'tool'],
  fishing_rod: ['#26282b', '#c8ccd0', 'tool'], bike_pump: ['#2b2d30', '#c8ccd0', 'tool'], water_pistol: ['#3aa0e0', '#f2c22a', 'tool'],
  dog_leash: ['#c9302a', '#c8ccd0', 'tool'], ruler: ['#f4f1ea', '#2b2d30', 'tool'], cutting_board: ['#c8a070', '#b08a5a', 'tool'],
  football: ['#f4f1ea', '#202020', 'ball'], plush_bear: ['#9a6a3a', '#3a2a1a', 'plush'],
  beer_crate: ['#c9a02a', '#6b3f1a', 'crate'], lager: ['#5a3412', '#e8c86a', 'glass'], dark_beer: ['#2b1608', '#c9a02a', 'glass'],
  nealko: ['#4a6b1f', '#e8e0c0', 'glass'], red_wine: ['#3a0f1a', '#f4f1ea', 'glass'], white_wine: ['#a8b860', '#f4f1ea', 'glass'],
  sparkling_wine: ['#1f3a22', '#e8c86a', 'glass'], preserving_jar: ['#cfe3e8', '#c8ccd0', 'glass'], baking_dish: ['#cfe3e8', '#cfe3e8', 'glass'],
  baby_food: ['#f4c060', '#e8e8e8', 'glass'],
  milk: ['#f4f6f8', '#2f7fc1'], water: ['#bfe2f4', '#2f7fc1'], sparkling_water: ['#cde8f6', '#1a9e94'], cola: ['#3a1a10', '#d7262b'],
  television: ['#1d1f22', '#2b3a9f'], monitor: ['#1d1f22', '#2b3a9f'], laptop: ['#2a2c30', '#e8e8e8'], phone: ['#1d1f22', '#e8e8e8'],
  toilet_paper: ['#f4f6f8', '#3c78a8'], paper_towels: ['#f4f6f8', '#2a8f4a'], flour: ['#f1e6cf', '#2f7fc1'], sugar: ['#f4f4f4', '#2b3a9f'],
  rice: ['#f1ece0', '#c4302b'], salt: ['#f4f4f4', '#3f63c9'],
};
const glassShape = s => s === 'bottle' || s === 'wine' || s === 'jar';

function hsl(h, s, l) { return `hsl(${(h % 360 + 360) % 360},${s}%,${l}%)`; }
function itemColors(it) {
  const L = LOOK[it.id];
  if (L) return { bg: L[0], fg: L[1], style: L[2] || 'pack' };
  const h = hash32(it.id);
  const sec = SECTIONS[it.section].color;
  const base = new THREE.Color(sec);
  const hs = {}; base.getHSL(hs);
  const hue = hs.h * 360 + ((h % 70) - 35);
  const light = 30 + (h >>> 8) % 35, sat = 45 + (h >>> 16) % 40;
  return { bg: hsl(hue, sat, light), fg: hsl(hue + 180, 70, light > 50 ? 20 : 88), style: 'pack', alt: hsl(hue + 30, sat, Math.min(90, light + 30)) };
}
export const capColor = it => {
  const L = LOOK[it.id];
  if (L) return L[1];
  if (glassShape(it.shape)) return '#c9a02a';
  return null;
};

function fitText(ctx, text, maxW, size, font, minSize = 8) {
  let s = size;
  ctx.font = `${font} ${s}px Oswald, Arial Narrow, sans-serif`;
  while (ctx.measureText(text).width > maxW && s > minSize) { s -= 1; ctx.font = `${font} ${s}px Oswald, Arial Narrow, sans-serif`; }
  return s;
}
function wrap2(ctx, text, maxW) {
  const words = text.split(' ');
  if (ctx.measureText(text).width <= maxW || words.length < 2) return [text];
  let best = [text], bestW = 1e9;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' '), b = words.slice(i).join(' ');
    const w = Math.max(ctx.measureText(a).width, ctx.measureText(b).width);
    if (w < bestW) { bestW = w; best = [a, b]; }
  }
  return best;
}

// ---------- product atlas ----------
export function cellUV(idx) {
  const cx = idx % COLS, cy = Math.floor(idx / COLS);
  const x0 = cx * CELL + PAD, y0 = cy * CELL + PAD, s = CELL - 2 * PAD;
  // canvas y grows down, texture v grows up (flipY): v0 = 1 - (y0 + s) / ATLAS
  return [x0 / ATLAS, 1 - (y0 + s) / ATLAS, s / ATLAS, s / ATLAS];
}
export function buildProductAtlas(lang) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = ATLAS;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, ATLAS, ATLAS);
  for (const it of ITEMS) drawProduct(ctx, it, lang);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return { tex, canvas: cv };
}
function drawProduct(ctx, it, lang) {
  const cx = (it.idx % COLS) * CELL + PAD, cy = Math.floor(it.idx / COLS) * CELL + PAD, S = CELL - 2 * PAD;
  const c = itemColors(it);
  const capH = Math.round(S * 0.12), labTop = cy, labH = Math.round(S * 0.84);   // v 0.16..1 is the top 84 %
  ctx.save();
  ctx.beginPath(); ctx.rect(cx, cy, S, S); ctx.clip();
  // cap strip (bottom of the cell)
  ctx.fillStyle = capColor(it) || c.fg; ctx.fillRect(cx, cy + S - capH - 2, S, capH + 2);
  ctx.fillStyle = c.bg; ctx.fillRect(cx, labTop, S, labH + 2);
  const h = hash32(it.id, 7);
  const rnd = (() => { let a = h; return () => { a = Math.imul(a ^ (a >>> 15), 2246822507) >>> 0; a = (a ^ (a >>> 13)) >>> 0; return a / 4294967296; /* >>> 0 keeps it 0..1 (^ alone gives a signed number) */ }; })();
  if (c.style === 'fruit' || c.style === 'bread' || c.style === 'ball' || c.style === 'plush') {
    // natural surface: speckles and soft light, no text
    for (let i = 0; i < 140; i++) {
      ctx.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '0,0,0'},${0.04 + rnd() * 0.08})`;
      ctx.beginPath(); ctx.arc(cx + rnd() * S, labTop + rnd() * labH, 1 + rnd() * 3, 0, 7); ctx.fill();
    }
    if (c.style === 'bread') { ctx.strokeStyle = c.fg; ctx.lineWidth = 3; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(cx + S * (0.2 + i * 0.25), labTop + labH * 0.3); ctx.lineTo(cx + S * (0.32 + i * 0.25), labTop + labH * 0.7); ctx.stroke(); } }
    if (c.style === 'ball') { ctx.fillStyle = c.fg; for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.arc(cx + S * (0.15 + (i % 3) * 0.35), labTop + labH * (0.3 + Math.floor(i / 3) * 0.4), S * 0.08, 0, 7); ctx.fill(); } }
  } else if (c.style === 'tool' || c.style === 'metal') {
    // handle colour with grain or grip lines
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    for (let i = 0; i < 12; i++) ctx.fillRect(cx, labTop + rnd() * labH, S, 1 + rnd() * 2);
  } else if (c.style === 'crate') {
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; for (let i = 0; i < 4; i++) ctx.fillRect(cx, labTop + labH * (0.12 + i * 0.24), S, 3);
    ctx.fillStyle = '#f4f1ea'; fitText(ctx, itemName(it, lang).split(' ')[0].toUpperCase(), S * 0.8, 22, '600');
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(itemName(it, lang).split(' ')[0].toUpperCase(), cx + S / 2, labTop + labH * 0.5);
  } else {
    // packaging: coloured body, a white or tinted band with the name, an accent stripe, a little "logo"
    const glass = c.style === 'glass';
    const bandY = labTop + labH * (glass ? 0.38 : 0.3), bandH = labH * (glass ? 0.36 : 0.42);
    ctx.fillStyle = c.alt || 'rgba(255,255,255,0.18)'; ctx.fillRect(cx, labTop + labH * 0.06, S, labH * 0.07);
    ctx.fillStyle = glass ? '#f1ead2' : (h & 1 ? '#f4f1ea' : c.fg);
    ctx.fillRect(cx, bandY, S, bandH);
    ctx.fillStyle = glass ? '#3a1a10' : (h & 1 ? '#141414' : c.bg);
    const name = itemName(it, lang).toUpperCase();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    let size = fitText(ctx, name, S * 0.9, 20, '600', 10);
    const lines = size < 13 ? (ctx.font = `600 16px Oswald, Arial Narrow, sans-serif`, wrap2(ctx, name, S * 0.9)) : [name];
    if (lines.length === 2) { size = Math.min(fitText(ctx, lines[0], S * 0.9, 16, '600', 8), fitText(ctx, lines[1], S * 0.9, 16, '600', 8)); ctx.font = `600 ${size}px Oswald, Arial Narrow, sans-serif`; }
    lines.forEach((ln, i) => ctx.fillText(ln, cx + S / 2, bandY + bandH * (lines.length === 1 ? 0.5 : 0.3 + i * 0.42)));
    // logo dot and stripe
    ctx.fillStyle = c.fg; ctx.beginPath(); ctx.arc(cx + S * 0.22, labTop + labH * 0.2, S * 0.07, 0, 7); ctx.fill();
    ctx.fillStyle = c.alt || c.fg; ctx.fillRect(cx, labTop + labH * 0.84, S, labH * 0.05);
  }
  ctx.restore();
}

// ---------- price tags (per round, per language) ----------
const TW = 256, TH = 64, TCOLS = ATLAS / TW;
export function buildTagAtlas(entries, lang) {   // entries: [{key, it, price, promo}]
  const rows = Math.ceil(Math.max(1, entries.length) / TCOLS);
  const H = Math.min(4096, 1 << Math.ceil(Math.log2(Math.max(64, rows * TH))));
  const cv = document.createElement('canvas'); cv.width = ATLAS; cv.height = H;
  const ctx = cv.getContext('2d');
  const map = new Map();
  entries.forEach((e, k) => {
    const x = (k % TCOLS) * TW, y = Math.floor(k / TCOLS) * TH;
    if (y + TH > H) return;
    ctx.fillStyle = e.promo ? '#D7262B' : '#FFD21F'; ctx.fillRect(x + 1, y + 1, TW - 2, TH - 2);
    ctx.fillStyle = e.promo ? '#F4F1EA' : '#141414';
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const name = itemName(e.it, lang);
    const sz = fitText(ctx, name, TW * 0.56, 22, '600', 11);
    const lines = sz < 15 ? (ctx.font = '600 17px Oswald, Arial Narrow, sans-serif', wrap2(ctx, name, TW * 0.56)) : [name];
    if (lines.length === 2) { const s2 = Math.min(fitText(ctx, lines[0], TW * 0.56, 17, '600', 9), fitText(ctx, lines[1], TW * 0.56, 17, '600', 9)); ctx.font = `600 ${s2}px Oswald, Arial Narrow, sans-serif`; }
    lines.forEach((ln, i) => ctx.fillText(ln, x + 8, y + (lines.length === 1 ? TH / 2 : 18 + i * 26)));
    ctx.textAlign = 'right';
    ctx.font = '700 28px "IBM Plex Mono", Consolas, monospace';
    const p = money(e.price, lang, true);
    let ps = 28; while (ctx.measureText(p).width > TW * 0.4 && ps > 14) { ps--; ctx.font = `700 ${ps}px "IBM Plex Mono", Consolas, monospace`; }
    ctx.fillText(p, x + TW - 8, y + TH / 2 - 4);
    ctx.font = '500 12px "IBM Plex Mono", Consolas, monospace';
    ctx.fillText(e.promo ? t('tag.sale') : 'Kč', x + TW - 8, y + TH - 10);
    map.set(e.key, [x / ATLAS, 1 - (y + TH) / H, TW / ATLAS, TH / H]);
  });
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return { tex, map };
}
export function buildCountAtlas(lang) {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 64;
  const ctx = cv.getContext('2d');
  const W = 1024 / 16;
  for (let n = 0; n <= 12; n++) {
    ctx.fillStyle = n === 0 ? '#D7262B' : '#F4F1EA'; ctx.fillRect(n * W + 1, 1, W - 2, 62);
    ctx.fillStyle = n === 0 ? '#F4F1EA' : '#141414';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '700 24px "IBM Plex Mono", Consolas, monospace'; ctx.fillText(String(n), n * W + W / 2, 24);
    ctx.font = '500 13px "IBM Plex Mono", Consolas, monospace'; ctx.fillText(t('tag.pcs'), n * W + W / 2, 50);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { tex, uv: n => [n * W / 1024, 0, W / 1024, 1] };
}
// ---------- hanging section signs ----------
export function buildSignAtlas(lang) {
  const keys = Object.keys(SECTIONS).concat(['_sale']);
  const SW = 512, SH = 128, cols = 4;
  const cv = document.createElement('canvas'); cv.width = SW * cols; cv.height = SH * Math.ceil(keys.length / cols);
  const ctx = cv.getContext('2d');
  const map = new Map();
  keys.forEach((k, i) => {
    const x = (i % cols) * SW, y = Math.floor(i / cols) * SH;
    const sale = k === '_sale';
    ctx.fillStyle = sale ? '#D7262B' : '#141414'; ctx.fillRect(x, y, SW, SH);
    ctx.fillStyle = sale ? '#FFD21F' : SECTIONS[k].color; ctx.fillRect(x, y, 22, SH);
    ctx.fillStyle = '#F4F1EA'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const name = sale ? t('sign.sale') : (lang === 'cs' ? SECTIONS[k].cs : SECTIONS[k].en);
    fitText(ctx, name.toUpperCase(), SW - 60, 64, '600', 20);
    ctx.fillText(name.toUpperCase(), x + 40, y + SH / 2 + 3);
    map.set(k, [x / cv.width, 1 - (y + SH) / cv.height, SW / cv.width, SH / cv.height]);
  });
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return { tex, map };
}
