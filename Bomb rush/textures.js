// Every texture is drawn on a canvas at load, so the game needs no image files.
// Most are light/white so the per-block colour tints them (one brick texture serves every brick colour).
import * as THREE from 'three';

const R = Math.random;
function make(w, h, draw, repeat = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
const gv = (v, a = 1) => `rgba(${v | 0},${v | 0},${v | 0},${a})`;
const rgb = (r, g, b, a = 1) => `rgba(${r | 0},${g | 0},${b | 0},${a})`;
function speck(g, w, h, n, lo, hi, size, a) {
  for (let i = 0; i < n; i++) { g.fillStyle = gv(lo + R() * (hi - lo), a); const s = 1 + R() * size; g.fillRect(R() * w, R() * h, s, s); }
}
function speckRGB(g, w, h, n, base, vary, size, a) {
  for (let i = 0; i < n; i++) {
    const k = (R() - 0.5) * vary;
    g.fillStyle = rgb(base[0] + k, base[1] + k, base[2] + k, a);
    const s = 1 + R() * size; g.fillRect(R() * w, R() * h, s, s);
  }
}
function crack(g, w, h, n, color, width) {
  g.strokeStyle = color; g.lineWidth = width;
  for (let i = 0; i < n; i++) {
    let x = R() * w, y = R() * h;
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 6; k++) { x += (R() - 0.5) * 40; y += (R() - 0.5) * 40; g.lineTo(x, y); }
    g.stroke();
  }
}

export function buildTextures() {
  const T = {};
  T.brick = make(128, 128, (g, w, h) => {
    g.fillStyle = gv(140); g.fillRect(0, 0, w, h);
    const rows = 4, rh = h / rows, bw = w / 2;
    for (let r = 0; r < rows; r++) {
      const off = r % 2 ? bw / 2 : 0;
      for (let k = -1; k < 3; k++) {
        const s = 200 + R() * 55, x = k * bw + off;
        g.fillStyle = rgb(s, s * 0.97, s * 0.94); g.fillRect(x + 2, r * rh + 2, bw - 4, rh - 4);
        g.fillStyle = gv(255, 0.16); g.fillRect(x + 2, r * rh + 2, bw - 4, 3);
        g.fillStyle = gv(0, 0.12); g.fillRect(x + 2, r * rh + rh - 5, bw - 4, 3);
      }
    }
    speck(g, w, h, 600, 80, 255, 2, 0.22);
  });
  T.siding = make(128, 128, (g, w, h) => {
    const n = 6, bh = h / n;
    for (let i = 0; i < n; i++) {
      const y = i * bh;
      g.fillStyle = gv(232 + R() * 18); g.fillRect(0, y, w, bh);
      g.fillStyle = gv(255, 0.6); g.fillRect(0, y, w, 2);
      g.fillStyle = gv(150, 0.9); g.fillRect(0, y + bh - 4, w, 4);
    }
    speck(g, w, h, 300, 180, 255, 1, 0.2);
  });
  T.shingle = make(128, 128, (g, w, h) => {
    g.fillStyle = gv(80); g.fillRect(0, 0, w, h);
    const rows = 4, th = h / rows, tw = 32;
    for (let r = 0; r < rows; r++) {
      const off = r % 2 ? tw / 2 : 0;
      for (let k = -1; k < 5; k++) {
        const s = 175 + R() * 60, x = k * tw + off;
        g.fillStyle = gv(s); g.fillRect(x + 1, r * th + 1, tw - 2, th - 3);
        g.fillStyle = gv(0, 0.25); g.fillRect(x + 1, r * th + th - 7, tw - 2, 4);
      }
    }
    speck(g, w, h, 500, 60, 255, 1.5, 0.25);
  });
  T.concrete = make(128, 128, (g, w, h) => {
    g.fillStyle = gv(218); g.fillRect(0, 0, w, h);
    speck(g, w, h, 1500, 140, 255, 2, 0.3);
    for (let i = 0; i < 5; i++) {
      const x = R() * w, y = R() * h, r = 10 + R() * 30;
      const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, gv(150, 0.15)); gr.addColorStop(1, gv(150, 0));
      g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
  });
  T.gravel = make(128, 128, (g, w, h) => {
    g.fillStyle = gv(160); g.fillRect(0, 0, w, h);
    speck(g, w, h, 3000, 90, 240, 3, 0.6);
  });
  T.glass = make(128, 128, (g, w, h) => {
    g.fillStyle = gv(244); g.fillRect(0, 0, w, h);
    for (const [x, y] of [[12, 12], [68, 12], [12, 68], [68, 68]]) {
      const gr = g.createLinearGradient(0, y, 0, y + 48); gr.addColorStop(0, '#86aacb'); gr.addColorStop(1, '#3a5670');
      g.fillStyle = gr; g.fillRect(x, y, 48, 48);
      g.fillStyle = 'rgba(255,255,255,0.28)';
      g.beginPath(); g.moveTo(x + 8, y + 48); g.lineTo(x + 26, y); g.lineTo(x + 36, y); g.lineTo(x + 18, y + 48); g.fill();
    }
    g.fillStyle = gv(120); g.fillRect(8, 118, 112, 4);
  });
  T.shopGlass = make(128, 128, (g, w, h) => {
    g.fillStyle = gv(55); g.fillRect(0, 0, w, h);
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#36586a'); gr.addColorStop(1, '#16252e');
    g.fillStyle = gr; g.fillRect(6, 6, w - 12, h - 12);
    for (const sy of [44, 84, 120]) {
      for (let x = 8; x < w - 12; x += 8 + R() * 6) {
        const bw = 5 + R() * 8, bh = 8 + R() * 16;
        g.fillStyle = `hsl(${R() * 360},${50 + R() * 30}%,${45 + R() * 20}%)`; g.fillRect(x, sy - bh - 2, bw, bh);
        x += bw;
      }
      g.fillStyle = gv(120); g.fillRect(6, sy - 2, w - 12, 4);
    }
    g.fillStyle = 'rgba(255,255,255,0.18)';
    g.beginPath(); g.moveTo(10, h - 6); g.lineTo(60, 6); g.lineTo(84, 6); g.lineTo(34, h - 6); g.fill();
  });
  T.door = make(128, 128, (g, w, h) => {
    for (let i = 0; i < 4; i++) {
      const x = i * 32;
      g.fillStyle = rgb(118 + R() * 20, 76 + R() * 12, 42 + R() * 8); g.fillRect(x, 0, 32, h);
      g.strokeStyle = rgb(80, 50, 26, 0.5); g.lineWidth = 1;
      for (let k = 0; k < 4; k++) { g.beginPath(); const gx = x + 4 + R() * 24; g.moveTo(gx, 0); g.lineTo(gx + (R() - 0.5) * 6, h); g.stroke(); }
      g.fillStyle = rgb(50, 30, 14); g.fillRect(x, 0, 2, h);
    }
  });
  T.shutter = make(128, 128, (g, w, h) => {
    for (let y = 0; y < h; y += 8) {
      g.fillStyle = gv(200); g.fillRect(0, y, w, 4);
      g.fillStyle = gv(150); g.fillRect(0, y + 4, w, 4);
      g.fillStyle = gv(95); g.fillRect(0, y + 7, w, 1);
    }
    speckRGB(g, w, h, 160, [140, 90, 50], 40, 2, 0.35);
  });
  T.crate = make(128, 128, (g, w, h) => {
    g.fillStyle = '#a87a48'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(70,45,20,0.35)'; g.lineWidth = 1;
    for (let y = 0; y < h; y += 21) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    g.strokeStyle = '#7a5530'; g.lineWidth = 14; g.strokeRect(7, 7, w - 14, h - 14);
    g.beginPath(); g.moveTo(14, 14); g.lineTo(w - 14, h - 14); g.stroke();
    g.fillStyle = '#3a3a3a';
    for (const [x, y] of [[7, 7], [w - 7, 7], [7, h - 7], [w - 7, h - 7]]) { g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }
  });
  T.fence = make(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#efe9dc';
    g.fillRect(0, 44, w, 10); g.fillRect(0, 98, w, 10);
    for (let i = 0; i < 5; i++) {
      const x = i * 25.6 + 5;
      g.fillStyle = gv(225 + R() * 25);
      g.beginPath(); g.moveTo(x, 128); g.lineTo(x, 22); g.lineTo(x + 8, 10); g.lineTo(x + 16, 22); g.lineTo(x + 16, 128); g.fill();
      g.fillStyle = gv(0, 0.15); g.fillRect(x + 12, 22, 4, 106);
    }
  });
  T.asphalt = make(256, 256, (g, w, h) => {
    g.fillStyle = gv(72); g.fillRect(0, 0, w, h);
    speck(g, w, h, 7000, 30, 130, 2, 0.5);
    for (let i = 0; i < 6; i++) {
      const x = R() * w, y = R() * h, r = 20 + R() * 40;
      const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, gv(40, 0.18)); gr.addColorStop(1, gv(40, 0));
      g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    crack(g, w, h, 3, gv(35, 0.6), 1);
  });
  T.sidewalk = make(128, 128, (g, w, h) => {
    g.fillStyle = gv(198); g.fillRect(0, 0, w, h);
    speck(g, w, h, 900, 150, 245, 2, 0.3);
    g.fillStyle = gv(140); g.fillRect(0, 0, w, 2); g.fillRect(0, 64, w, 2); g.fillRect(0, 0, 2, h); g.fillRect(64, 0, 2, h);
  });
  T.grass = make(128, 128, (g, w, h) => {
    g.fillStyle = '#5a8a38'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1800; i++) {
      g.fillStyle = `hsl(${85 + R() * 30},${40 + R() * 25}%,${25 + R() * 25}%)`;
      g.fillRect(R() * w, R() * h, 1, 2 + R() * 4);
    }
  });
  T.dirt = make(128, 128, (g, w, h) => {
    g.fillStyle = '#86694a'; g.fillRect(0, 0, w, h);
    speckRGB(g, w, h, 2000, [130, 102, 72], 60, 2.5, 0.6);
    speckRGB(g, w, h, 120, [170, 160, 140], 40, 3, 0.8);
  });
  T.alley = make(256, 256, (g, w, h) => {
    g.fillStyle = gv(142); g.fillRect(0, 0, w, h);
    speck(g, w, h, 4000, 90, 200, 2, 0.35);
    crack(g, w, h, 7, gv(80, 0.7), 1.5);
    g.fillStyle = gv(110); g.fillRect(0, 0, w, 2); g.fillRect(0, 128, w, 2);
  });
  T.floor = make(128, 128, (g, w, h) => {
    for (let i = 0; i < 8; i++) {
      g.fillStyle = rgb(150 + R() * 25, 110 + R() * 15, 70 + R() * 10); g.fillRect(0, i * 16, w, 16);
      g.fillStyle = rgb(80, 55, 30, 0.6); g.fillRect(0, i * 16 + 15, w, 1);
      g.fillRect(((i * 37) % 4) * 32 + 16, i * 16, 1, 16);
    }
  });
  T.steel = make(128, 128, (g, w, h) => {   // brushed steel plates with rivets (2 plates per metre)
    const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, gv(235)); gr.addColorStop(1, gv(200));
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) { g.fillStyle = gv(180 + R() * 70, 0.18); g.fillRect(0, y, w, 1); }
    g.fillStyle = gv(110); g.fillRect(0, 0, w, 2); g.fillRect(0, 63, w, 2); g.fillRect(0, 0, 2, h); g.fillRect(63, 0, 2, h);
    for (const [x, y] of [[8, 8], [56, 8], [8, 56], [56, 56], [72, 8], [120, 8], [72, 56], [120, 56], [8, 72], [56, 72], [8, 120], [56, 120], [72, 72], [120, 72], [72, 120], [120, 120]]) {
      g.fillStyle = gv(120); g.beginPath(); g.arc(x, y, 3.2, 0, 7); g.fill();
      g.fillStyle = gv(250); g.beginPath(); g.arc(x - 0.8, y - 0.8, 1.3, 0, 7); g.fill();
    }
  });
  T.facade = make(64, 64, (g, w, h) => {
    g.fillStyle = gv(235); g.fillRect(0, 0, w, h);
    speck(g, w, h, 200, 170, 255, 1, 0.3);
    const lit = R() < 0.3;
    g.fillStyle = lit ? '#f4d98a' : '#3e5466'; g.fillRect(14, 14, 36, 34);
    g.fillStyle = gv(200); g.fillRect(12, 48, 40, 4);
  });
  return T;
}

export function signTex(text, bg, fg, edge) {
  return make(512, 96, (g, w, h) => {
    g.fillStyle = edge; g.fillRect(0, 0, w, h);
    g.fillStyle = bg; g.fillRect(8, 8, w - 16, h - 16);
    g.fillStyle = '#fff3c4';
    for (let x = 18; x < w - 8; x += 26) {
      g.beginPath(); g.arc(x, 4.5, 3, 0, 7); g.fill();
      g.beginPath(); g.arc(x, h - 4.5, 3, 0, 7); g.fill();
    }
    g.font = 'bold 58px Impact, "Arial Black", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,0.5)'; g.strokeText(text, w / 2, h / 2 + 3);
    g.fillStyle = fg; g.fillText(text, w / 2, h / 2 + 2);
  }, false);
}
export function labelTex(text, color) {
  return make(256, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.font = 'bold 40px Impact, "Arial Black", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 7; g.strokeStyle = 'rgba(0,0,0,0.75)'; g.strokeText(text, w / 2, h / 2);
    g.fillStyle = color; g.fillText(text, w / 2, h / 2);
  }, false);
}
export function awningTex(c1, c2) {
  return make(128, 32, (g, w, h) => {
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? c2 : c1; g.fillRect(i * 16, 0, 16, h); }
    g.fillStyle = 'rgba(0,0,0,0.15)'; g.fillRect(0, h - 4, w, 4);
  });
}
