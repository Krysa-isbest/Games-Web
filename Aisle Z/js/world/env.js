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

export class Lights {
  constructor(renderer, scene) {
    this.renderer = renderer; this.scene = scene;
    const pm = new THREE.PMREMGenerator(renderer);
    this.env = pm.fromScene(new RoomEnvironment(renderer), 0.04).texture;
    pm.dispose();
    scene.environment = this.env;
    scene.background = new THREE.Color(0x0d0f12);         // the night outside the windows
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
  fit(L) {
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
