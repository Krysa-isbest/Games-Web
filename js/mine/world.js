// The world around the tunnel: the mountain and the yard in front of it (one heightfield), the portal with its
// timber set, the rails, the workbench and the assay office, trees, lanterns, the sun and the light pool.
import * as THREE from 'three';
import { PZ, TH, S, ROCK_NOISE } from './grid.js';

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function h2(x, y) { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vn(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = h2(xi, yi), b = h2(xi + 1, yi), c = h2(xi, yi + 1), d = h2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export const YARD = { cx: 0, cz: 9, r: 15 };      // the flat yard
export const NOTCH = 2.6;                          // half width of the cut leading to the portal

// ground height at (x, z): the yard is flat, the mountain rises behind it, the valley closes around it
export function groundH(x, z) {
  const n = vn(x * 0.07 + 10, z * 0.07 + 3), n2 = vn(x * 0.25, z * 0.25);
  let h = (n2 - 0.5) * 0.08;
  // the mountain: a cliff from z 2.5 back, then slopes up
  const cliff = smooth(2.5, -4.5, z) * (15 + 9 * n) + Math.max(0, -z - 6) * 0.55;
  // the cut to the portal: no mountain for |x| < NOTCH while z > PZ - 0.25
  let cut = 1;
  if (z > PZ - 0.25) cut = smooth(NOTCH, NOTCH + 0.7, Math.abs(x));
  h += cliff * cut;
  // the valley rim around the yard
  const dx = x - YARD.cx, dz = (z - YARD.cz) * 0.85, r = Math.hypot(dx, dz);
  h += Math.max(0, r - YARD.r) * (0.9 + 0.5 * n) + smooth(YARD.r - 2, YARD.r + 6, r) * 1.2;
  return h;
}
// where people can walk outside: steps of more than 0.45 m are walls
export function walkable(x, z, fromY) { return groundH(x, z) <= fromY + 0.45; }

export function buildWorld(scene, A) {
  const W = {};
  // ---- sky and fog ----
  scene.background = new THREE.Color(0x9fb4c6);
  scene.fog = new THREE.FogExp2(0x9fb4c6, 0.012);
  const skyGeo = new THREE.SphereGeometry(400, 24, 12);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uDark: { value: 0 } },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uDark; varying vec3 vP;
      void main(){ float h = normalize(vP).y; vec3 top = vec3(0.32, 0.5, 0.72), hor = vec3(0.86, 0.82, 0.74);
        vec3 c = mix(hor, top, smoothstep(-0.02, 0.5, h)); c = mix(c, vec3(0.55, 0.5, 0.44), smoothstep(0.0, -0.2, h));
        gl_FragColor = vec4(c * (1.0 - uDark * 0.9), 1.0); }`,
  });
  W.sky = new THREE.Mesh(skyGeo, skyMat);
  W.sky.renderOrder = -10;
  scene.add(W.sky);

  // ---- lights ----
  W.hemi = new THREE.HemisphereLight(0xdfe8f0, 0x6a5a48, 0.9);
  scene.add(W.hemi);
  W.sun = new THREE.DirectionalLight(0xfff0d8, 2.4);
  W.sun.position.set(14, 30, 22);
  W.sun.castShadow = true;
  W.sun.shadow.mapSize.set(2048, 2048);
  const sc = W.sun.shadow.camera;
  sc.left = -26; sc.right = 26; sc.top = 26; sc.bottom = -26; sc.near = 1; sc.far = 200;
  W.sun.shadow.bias = -0.0004; W.sun.shadow.normalBias = 0.03;
  scene.add(W.sun, W.sun.target);

  // ---- the heightfield ----
  {
    const x0 = -60, x1 = 60, z0 = -70, z1 = 45, st = 0.5;
    const nx = Math.round((x1 - x0) / st), nz = Math.round((z1 - z0) / st);
    const pos = [], col = [], idx = [];
    const c = new THREE.Color();
    for (let k = 0; k <= nz; k++) for (let i = 0; i <= nx; i++) {
      const x = x0 + i * st, z = z0 + k * st, y = groundH(x, z);
      pos.push(x, y, z);
      const slope = Math.min(1, Math.abs(groundH(x + 0.5, z) - y) + Math.abs(groundH(x, z + 0.5) - y));
      const n = vn(x * 0.6, z * 0.6);
      // dirt in the yard, rock on the steep parts, a little grass up on the slopes
      const dirt = new THREE.Color(0x8a7358).multiplyScalar(0.85 + n * 0.25);
      const rock = new THREE.Color(0x6e665c).multiplyScalar(0.8 + n * 0.35);
      const grass = new THREE.Color(0x5d6a3c).multiplyScalar(0.8 + n * 0.3);
      c.copy(dirt).lerp(rock, smooth(0.15, 0.6, slope));
      if (y > 3 && slope < 0.5) c.lerp(grass, 0.6);
      col.push(c.r, c.g, c.b);
    }
    // leave out the triangles that would wall off the portal
    const keep = (x, z) => !(Math.abs(x) < NOTCH + 0.9 && z < PZ + 0.1 && z > PZ - 1.0);
    for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
      const a = k * (nx + 1) + i, b = a + 1, d = a + nx + 1, e = d + 1;
      const mx = x0 + (i + 0.5) * st, mz = z0 + (k + 0.5) * st;
      if (!keep(mx, mz)) continue;
      idx.push(a, d, b, b, d, e);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    W.ground = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.97, flatShading: true }));
    W.ground.receiveShadow = true; W.ground.castShadow = true;
    scene.add(W.ground);
  }

  // ---- the rock face above and around the portal (closes the cut) ----
  {
    const pos = [], idx = [], st = 0.35, x0 = -(NOTCH + 1.0), x1 = NOTCH + 1.0, y1 = 19;
    const nx = Math.round((x1 - x0) / st), ny = Math.round(y1 / st);
    const hole = (x, y) => Math.abs(x) < 1.22 && y < TH - 0.05;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) pos.push(x0 + i * st, j * st, PZ + 0.02);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x = x0 + (i + 0.5) * st, y = (j + 0.5) * st;
      if (hole(x, y)) continue;
      const a = j * (nx + 1) + i, b = a + 1, d = a + nx + 1, e = d + 1;
      idx.push(a, b, d, b, e, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true });
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRW;\n' + ROCK_NOISE)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vec3 wq = (modelMatrix * vec4(transformed, 1.0)).xyz;
          float edge = smoothstep(0.0, 0.6, abs(wq.x) - 1.22) + smoothstep(0.0, 0.6, wq.y - ${TH.toFixed(2)});
          transformed.z += (rNoise(wq * 1.1) * 0.55 + rNoise(wq * 3.4) * 0.15) * clamp(edge, 0.25, 1.0);
          vRW = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRW;\n' + ROCK_NOISE)
        .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb = rockColour(vRW);');
    };
    m.customProgramCacheKey = () => 'portalFace';
    W.face = new THREE.Mesh(g, m);
    W.face.castShadow = true; W.face.receiveShadow = true;
    scene.add(W.face);
  }

  // ---- props ----
  const put = (name, x, y, z, ry = 0, s = 1) => {
    const o = A.clone(name);
    if (!o) return null;
    o.position.set(x, y, z); o.rotation.y = ry; o.scale.setScalar(s);
    scene.add(o);
    return o;
  };
  W.lights = [];   // light sources for the pool: { pos, color, intensity, dist, flick }
  const lanternAt = (x, y, z) => {
    put('lantern', x, y, z, Math.random() * 6);
    W.lights.push({ pos: new THREE.Vector3(x, y - 0.215, z), color: 0xffb35c, intensity: 7, dist: 11, flick: Math.random() * 10 });
  };
  // portal timber set and a few support sets inside (just timbering for now)
  const set = (z, lag = true) => {
    put('sup_post', 0, 0, z); put('sup_post', 0, 0, z, Math.PI); put('sup_cap', 0, 0, z);
    if (lag) put('sup_lagging', 0, 0, z);
  };
  set(PZ + 0.12, false);
  for (let n = 1; n <= 6; n++) set(PZ - 0.2 - n * 1.2, true);
  lanternAt(0.55, 2.4, PZ + 0.25);
  lanternAt(-0.6, 2.35, PZ - 0.2 - 2 * 1.2);
  lanternAt(0.6, 2.35, PZ - 0.2 - 5 * 1.2);
  // a portal sign board
  {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128;
    const g = cv.getContext('2d');
    g.fillStyle = '#5a4030'; g.fillRect(0, 0, 512, 128);
    for (let i = 0; i < 9; i++) { g.fillStyle = `rgba(0,0,0,${0.05 + Math.random() * 0.08})`; g.fillRect(0, i * 14 + Math.random() * 6, 512, 2); }
    g.fillStyle = '#e8dcc0'; g.font = 'bold 54px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('HOLLOW PEAK No. 3', 256, 58);
    g.font = 'italic 22px Georgia, serif'; g.fillText('est. 1859 · closed 1881', 256, 102);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const b = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.5, 0.05), [0, 0, 0, 0, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }), 0].map(m => m || new THREE.MeshStandardMaterial({ color: 0x4a3426, roughness: 0.9 })));
    b.position.set(0, 3.15, PZ + 0.45); b.rotation.x = -0.08;
    b.castShadow = true;
    scene.add(b);
  }
  // rails: straights from the yard into the tunnel, a buffer at each end
  W.railZ = [8.0, -12.0];
  for (let z = 8; z > -12; z -= 2) put('rail_straight', 0, 0, z);
  put('rail_end', 0, 0, 8.0, Math.PI);
  put('rail_end', 0, 0, -12.0);
  // the workbench (left of the track, its front facing the track) and the assay office (right)
  W.bench = { pos: new THREE.Vector3(-3.3, 0, 5.6), ry: -Math.PI / 2 };
  W.benchObj = put('wb_bench', W.bench.pos.x, 0, W.bench.pos.z, W.bench.ry);
  W.counter = { pos: new THREE.Vector3(3.3, 0, 5.6), ry: Math.PI / 2 };
  W.counterObj = put('wb_bench', W.counter.pos.x, 0, W.counter.pos.z, W.counter.ry);
  // on the bench: a turntable (the assembly comes with the workbench part), and a few sticks in its crate
  put('wb_turntable_base', W.bench.pos.x + 0.05, 0.95, W.bench.pos.z, W.bench.ry);
  W.turntable = put('wb_turntable', W.bench.pos.x + 0.05, 0.95, W.bench.pos.z, W.bench.ry);
  // the office: a painted sign on two posts over the counter, a lantern, ore on display
  {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 160;
    const g = cv.getContext('2d');
    g.fillStyle = '#e6dcc2'; g.fillRect(0, 0, 512, 160);
    g.strokeStyle = '#3a2a1c'; g.lineWidth = 8; g.strokeRect(8, 8, 496, 144);
    g.fillStyle = '#7a2e22'; g.font = 'bold 50px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('ASSAY OFFICE', 256, 62);
    g.fillStyle = '#2a2018'; g.font = 'italic 26px Georgia, serif'; g.fillText('ore bought · supplies sold', 256, 116);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: 0.9 });
    const board = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.62, 0.05), [wood, wood, wood, wood, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }), wood]);
    board.position.y = 2.45; board.castShadow = true;
    sign.add(board);
    for (const x of [-0.9, 0.9]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.8, 0.1), wood); p.position.set(x, 1.4, -0.05); p.castShadow = true; sign.add(p); }
    sign.position.set(W.counter.pos.x + 0.55, 0, W.counter.pos.z);
    sign.rotation.y = -Math.PI / 2;
    scene.add(sign);
    lanternAt(W.counter.pos.x + 0.55, 2.0, W.counter.pos.z + 0.95);
    for (const [n, dz] of [['ore_gold_quartz', -0.6], ['ore_copper', -0.35], ['ore_coal', 0.75]]) put(n, W.counter.pos.x + 0.1, 0.99, W.counter.pos.z + dz);
  }
  lanternAt(W.bench.pos.x - 0.1, 2.0, W.bench.pos.z - 1.1);
  {
    const wood = new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: 0.9 });
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.3, 0.1), wood);
    p.position.set(W.bench.pos.x - 0.1, 1.15, W.bench.pos.z - 1.1); p.castShadow = true; scene.add(p);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.5), wood); arm.position.set(W.bench.pos.x - 0.1, 2.25, W.bench.pos.z - 1.1); scene.add(arm);
    const p2 = p.clone(); p2.position.set(W.counter.pos.x + 0.55, 1.15, W.counter.pos.z + 0.95); scene.add(p2);
  }
  // scattered rock and rubble along the mountain foot
  const rnd = (a, b) => a + Math.random() * (b - a);
  for (let i = 0; i < 16; i++) {
    const x = (Math.random() < 0.5 ? -1 : 1) * rnd(4.5, 14), z = rnd(1.5, 4.5);
    put(Math.random() < 0.3 ? 'rock_large' : Math.random() < 0.5 ? 'rock_medium_a' : 'rock_medium_b', x, groundH(x, z) + 0.15, z, rnd(0, 6), rnd(0.8, 1.6));
  }
  put('rubble_stone', -7.5, groundH(-7.5, 2.8), 2.8, 0.4, 1.3);
  put('rubble_stone', 8.5, groundH(8.5, 3), 3.0, 2.1, 1.1);
  put('mine_cart', 9.5, groundH(9.5, 6.5), 6.5, 1.1)?.rotation.set(0.2, 1.1, 1.75);   // an old cart on its side
  // pines on the valley rim and the slopes
  {
    const trunk = new THREE.CylinderGeometry(0.12, 0.18, 1.6, 6); trunk.translate(0, 0.8, 0);
    const crown = new THREE.ConeGeometry(1.3, 4.2, 7); crown.translate(0, 3.4, 0);
    const N = 110;
    const tm = new THREE.InstancedMesh(trunk, new THREE.MeshStandardMaterial({ color: 0x4a3626, roughness: 1, flatShading: true }), N);
    const cm = new THREE.InstancedMesh(crown, new THREE.MeshStandardMaterial({ color: 0x2f4a32, roughness: 1, flatShading: true }), N);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    let n = 0;
    for (let tries = 0; tries < 2000 && n < N; tries++) {
      const a = Math.random() * Math.PI * 2, r = rnd(YARD.r + 1.5, YARD.r + 22);
      const x = YARD.cx + Math.cos(a) * r, z = YARD.cz + Math.sin(a) * r / 0.85;
      if (z < -1) continue;
      const y = groundH(x, z);
      if (Math.abs(groundH(x + 1, z) - y) > 1.4) continue;
      const sc = rnd(0.7, 1.4);
      s.set(sc, sc * rnd(0.9, 1.2), sc); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd(0, 6)); p.set(x, y - 0.1, z);
      m.compose(p, q, s);
      tm.setMatrixAt(n, m); cm.setMatrixAt(n, m); n++;
    }
    tm.count = cm.count = n;
    tm.castShadow = cm.castShadow = true;
    scene.add(tm, cm);
  }
  return W;
}

// A small pool of point lights moved to the nearest light sources each frame (inside there are many lanterns).
export class LightPool {
  constructor(scene, n = 6) {
    this.pool = [];
    for (let i = 0; i < n; i++) {
      const l = new THREE.PointLight(0xffb35c, 0, 10, 1.6);
      l.castShadow = false;
      scene.add(l);
      this.pool.push(l);
    }
    this.sources = [];
    this.t = 0;
  }
  update(dt, eye) {
    this.t += dt;
    const near = this.sources.map(s => [s, s.pos.distanceToSquared(eye)]).sort((a, b) => a[1] - b[1]).slice(0, this.pool.length);
    for (let i = 0; i < this.pool.length; i++) {
      const l = this.pool[i], e = near[i];
      if (!e) { l.intensity = 0; continue; }
      const s = e[0];
      l.position.copy(s.pos);
      l.color.setHex(s.color);
      l.distance = s.dist;
      const fl = s.flick != null ? 0.9 + 0.07 * Math.sin(this.t * 9 + s.flick) + 0.05 * Math.sin(this.t * 23 + s.flick * 3) : 1;
      // fade out the far ones so swapping is not seen
      const far = Math.sqrt(e[1]);
      l.intensity = s.intensity * fl * Math.min(1, Math.max(0, (34 - far) / 8));
    }
  }
}
