// Renderer, image look and lights (design 20.1, 19.6.4). ACES tone mapping, sRGB output, a room environment map for
// reflections on glass and metal, soft sky light, one shadowed key light sized to the store, and a warm or cold point
// light in each walled room. Shadows only from fixtures and loose items (stock never casts: thousands of pieces).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SET } from '../core/settings.js';
import { CEILING } from '../config.js';

const SHADOW_SIZE = { off: 0, low: 1024, medium: 2048, high: 4096 };
const ROOM_LIGHT = { V: 0xfff1d8, Z: 0xffd8a8, R: 0xcfe6ff, D: 0xfff4e0, K: 0xffdcae, W: 0xf2f6ff };

export function makeRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: SET.aa !== 'off', powerPreference: 'high-performance', stencil: false });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.autoClear = false;
  applyScale(renderer);
  return renderer;
}
export function applyScale(renderer) {
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1) * Math.max(0.5, Math.min(1, SET.renderScale / 100)));
}

// ---------- the night outside (design 31) ----------
const HAZE = 0x1b2536;                                       // the colour far things fade into
// the sky all around: stars, the moon, and behind the haze the blocks of flats of the town with a few lit windows
function skyTexture() {
  const W = 2048, H = 1024, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d'), g = c.createLinearGradient(0, 0, 0, H * 0.52);
  g.addColorStop(0, '#070b14'); g.addColorStop(0.6, '#101a2c'); g.addColorStop(1, '#22304a');
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  let a = 9; const r = () => { a = (Math.imul(a, 1103515245) + 12345) & 0x7fffffff; return a / 0x7fffffff; };
  for (let i = 0; i < 700; i++) { c.fillStyle = `rgba(230,236,255,${0.2 + r() * 0.6})`; const s = r() < 0.08 ? 2 : 1; c.fillRect(r() * W, r() * H * 0.42, s, s); }
  const mx = W * 0.68, my = H * 0.27, m = c.createRadialGradient(mx, my, 10, mx, my, 130); m.addColorStop(0, 'rgba(210,222,245,0.5)'); m.addColorStop(1, 'rgba(210,222,245,0)'); c.fillStyle = m; c.fillRect(mx - 130, my - 130, 260, 260);
  c.fillStyle = '#e9eef7'; c.beginPath(); c.arc(mx, my, 19, 0, 7); c.fill(); c.fillStyle = '#c9d2e2'; for (const [x, y, s] of [[-6, -4, 4], [5, 3, 5], [2, -9, 3]]) { c.beginPath(); c.arc(mx + x, my + y, s, 0, 7); c.fill(); }
  for (let x = 0; x < W;) {
    const w = 26 + r() * 74, h = 12 + r() * (r() < 0.3 ? 62 : 30), y = H * 0.5 - h;
    c.fillStyle = '#131c2b'; c.fillRect(x, y, w, h + 14);
    for (let v = y + 4; v < H * 0.5 - 4; v += 6) for (let u = x + 4; u < x + w - 5; u += 6) if (r() < 0.07) { c.fillStyle = r() < 0.7 ? '#a9803f' : '#7d93a8'; c.fillRect(u, v, 2.5, 3); }
    x += w + (r() < 0.4 ? 12 + r() * 40 : 0);
  }
  c.fillStyle = '#' + HAZE.toString(16).padStart(6, '0'); c.fillRect(0, H * 0.503, W, H);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.mapping = THREE.EquirectangularReflectionMapping;
  return t;
}

export class Lights {
  constructor(renderer, scene) {
    this.renderer = renderer; this.scene = scene;
    const pm = new THREE.PMREMGenerator(renderer);
    this.env = pm.fromScene(new RoomEnvironment(renderer), 0.04).texture;
    pm.dispose();
    this.indoors = new THREE.Color(0x0d0f12); this.out = false; this.lamps = [];
    scene.environment = this.env;
    scene.background = this.indoors;                      // the night outside the windows
    this.hemi = new THREE.HemisphereLight(0xf4f6ff, 0x5a5346, 0.45);
    scene.add(this.hemi);
    // the key light is tilted (about 40 degrees) so shelves throw shadows into the aisles where you see them;
    // straight down, every shadow hid under its own shelf
    this.key = new THREE.DirectionalLight(0xfff8ee, 2.4);
    this.key.shadow.bias = -0.0005; this.key.shadow.normalBias = 0.03;
    scene.add(this.key, this.key.target);
    this.rooms = [];
    this.applyShadows();
  }
  applyShadows() {
    const size = SHADOW_SIZE[SET.shadows] || 0;
    this.key.castShadow = size > 0;
    this.renderer.shadowMap.enabled = size > 0;
    if (size && this.key.shadow.mapSize.x !== size) {
      this.key.shadow.mapSize.set(size, size);
      this.key.shadow.map?.dispose(); this.key.shadow.map = null;
    }
    // every material has to recompile when shadows switch on or off
    this.scene.traverse(o => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; });
  }
  // fit the key light's shadow box to this store, and put a light in each walled room
  // the street: moonlight, haze, and the lamps closest to you
  outside(shop) {
    if (!this.sky) {
      this.sky = skyTexture();
      const pm = new THREE.PMREMGenerator(this.renderer); this.nightEnv = pm.fromEquirectangular(this.sky).texture; pm.dispose();
    }
    this.out = true; this.lamps = shop.lamps;
    this.scene.background = this.sky; this.scene.environment = this.nightEnv; this.scene.fog = new THREE.Fog(HAZE, 16, 82);
    this.hemi.color.set(0x93a8cf); this.hemi.groundColor.set(0x353a30); this.hemi.intensity = 1.25;
    this.key.color.set(0xb4c8ee); this.key.intensity = 1.5;
    for (const l of this.rooms) this.scene.remove(l);
    this.rooms = Array.from({ length: Math.min(shop.lamps.length, SET.preset === 'low' ? 3 : 5) }, () => { const l = new THREE.PointLight(0xffffff, 0, 17, 1.6); this.scene.add(l); return l; });
    const c = this.key.shadow.camera; c.left = c.bottom = -26; c.right = c.top = 26; c.near = 1; c.far = 90; c.updateProjectionMatrix();
    this.renderer.shadowMap.needsUpdate = true;
  }
  // every frame out there: the shadows stay around you (30 m, design 21.1) and the lights sit in the nearest lamps
  follow(x, z) {
    if (!this.out) return;
    const step = 52 / Math.max(256, this.key.shadow.mapSize.x) * 8, X = Math.round(x / step) * step, Z = Math.round(z / step) * step;      // in steps, else the edges of the shadows crawl
    this.key.target.position.set(X, 0, Z); this.key.position.set(X - 18, 34, Z + 16); this.key.target.updateMatrixWorld();
    const near = [...this.lamps].sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
    this.rooms.forEach((l, k) => { const p = near[k]; l.position.set(p.x, p.y, p.z); l.color.set(p.color); l.intensity = p.near ? 22 : 34; });
  }
  fit(L, shop) {
    if (L.room === 'street') { this.outside(shop); return; }
    if (this.out) {
      this.out = false; this.lamps = [];
      this.scene.background = this.indoors; this.scene.environment = this.env; this.scene.fog = null;
      this.hemi.color.set(0xf4f6ff); this.hemi.groundColor.set(0x5a5346); this.hemi.intensity = 0.45;
      this.key.color.set(0xfff8ee); this.key.intensity = 2.4;
    }
    const cx = L.w / 2, cz = L.h / 2;
    const dir = new THREE.Vector3(0.55, 1, 0.42).normalize();          // toward the light
    this.key.position.set(cx, CEILING / 2, cz).addScaledVector(dir, 25);
    this.key.target.position.set(cx, CEILING / 2, cz);
    // shadow box: the store's 8 corners seen from the light
    this.key.updateMatrixWorld(); this.key.target.updateMatrixWorld();
    const view = new THREE.Matrix4().lookAt(this.key.position, this.key.target.position, new THREE.Vector3(0, 1, 0)).invert();
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const x of [0, L.w]) for (const y of [0, CEILING]) for (const z of [0, L.h]) {
      const p = new THREE.Vector3(x, y, z).sub(this.key.position).applyMatrix4(view);
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
    }
    const c = this.key.shadow.camera;
    c.left = x0 - 0.5; c.right = x1 + 0.5; c.bottom = y0 - 0.5; c.top = y1 + 0.5; c.near = 5; c.far = 50;
    c.updateProjectionMatrix();
    for (const l of this.rooms) this.scene.remove(l);
    this.rooms = [];
    const acc = new Map();
    for (let z = 0; z < L.h; z++) for (let x = 0; x < L.w; x++) {
      const ch = L.letter[z * L.w + x];
      if (!ROOM_LIGHT[ch]) continue;
      const a = acc.get(ch) || { x: 0, z: 0, n: 0 };
      a.x += x + 0.5; a.z += z + 0.5; a.n++;
      acc.set(ch, a);
    }
    for (const [ch, a] of acc) {
      if (this.rooms.length >= 6) break;
      const l = new THREE.PointLight(ROOM_LIGHT[ch], 14, Math.max(5, Math.sqrt(a.n) * 2.2), 2);
      l.position.set(a.x / a.n, CEILING - 0.4, a.z / a.n);
      this.scene.add(l);
      this.rooms.push(l);
    }
    this.renderer.shadowMap.needsUpdate = true;
  }
}
