// The world around the tunnel: the mountain and the valley in front of it (one heightfield, fine near the claim and
// coarser with distance), the old town of Hollow Peak down the road (village.js), crags round the portal, far
// mountains that close the view all round, the portal with its timber set, the rails, the workbench and the assay
// office, trees, lanterns, the sun and the light pool.
import * as THREE from 'three';
import { PZ, TH, S, ROCK_NOISE } from './grid.js';
import { PADS, COLL, roadX, deckTop, buildVillage, inFence, pushOut, builtAt, FENCE } from './village.js';

export { inFence, pushOut, builtAt, FENCE, roadX };
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function h2(x, y) { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vn(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = h2(xi, yi), b = h2(xi + 1, yi), c = h2(xi, yi + 1), d = h2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
// a seeded random for the crags and trees (the same rocks stand in everyone's yard)
let rs = 3;
const srnd = (a = 0, b = 1) => { rs = (rs + 0x6D2B79F5) | 0; let t = rs; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return a + (((t ^ (t >>> 14)) >>> 0) / 4294967296) * (b - a); };

export const YARD = { cx: 0, cz: 9, r: 15 };      // the flat yard
export const NOTCH = 2.6;                          // half width of the cut leading to the portal

// the ground before the town is levelled: the yard is flat, the mountain rises behind it, the road runs down a long
// valley with hills either side, and far off a ring of high mountains closes the view
export function groundRaw(x, z) {
  const n = vn(x * 0.07 + 10, z * 0.07 + 3), n2 = vn(x * 0.25, z * 0.25);
  let h = (n2 - 0.5) * 0.08;
  // the mountain: a cliff from z 2.5 back, then slopes up (gentler far behind, where it becomes a ridge)
  const back = Math.max(0, -z - 6);
  const cliff = smooth(2.5, -4.5, z) * (15 + 9 * n) + (back < 54 ? back * 0.55 : 29.7 + (back - 54) * 0.18);
  // the cut to the portal: no mountain for |x| < NOTCH while z > PZ - 0.25
  let cut = 1;
  if (z > PZ - 0.25) cut = smooth(NOTCH, NOTCH + 0.7, Math.abs(x));
  h += cliff * cut;
  // the valley: the yard, and the road valley running away from the mountain; hills rise either side
  const dY = Math.hypot(x - YARD.cx, (z - YARD.cz) * 0.85) - YARD.r;
  const w = 24 + Math.max(0, z - 80) * 0.05 + (vn(z * 0.03, 7.7) - 0.5) * 6;
  const dV = Math.abs(x - roadX(z) * 0.6) - w + Math.max(0, 9 - z) * 2.5;
  const d = Math.min(dY, dV), hill = d < 30 ? d : 30 + (d - 30) * 0.45;
  h += Math.max(0, hill) * (0.75 + 0.5 * n) + smooth(-2, 6, d) * 1.2;
  // the valley floor falls gently away down the road, and the road itself is worn a little lower
  h -= Math.max(0, z - 18) * 0.035;
  if (z > 11) h -= 0.07 * (1 - smooth(1.4, 2.6, Math.abs(x - roadX(z)))) * smooth(11, 14, z);
  // the far mountains, all round
  const Rr = Math.hypot(x, z - 40);
  if (Rr > 150) {
    const rid = 1 - Math.abs(vn(x * 0.011 + 3, z * 0.011) * 2 - 1);
    h += smooth(150, 290, Rr) * (60 + 110 * rid + 30 * vn(x * 0.04, z * 0.04));
  }
  return h;
}
// each building stands on ground levelled to the height at its middle
for (const p of PADS) p.y = groundRaw(p.x, p.z);
// ground height at (x, z)
export function groundH(x, z) {
  let h = groundRaw(x, z);
  for (const p of PADS) {
    const dx = x - p.x, dz = z - p.z;
    if (dx * dx + dz * dz > p.R2) continue;
    const lx = Math.abs(p.c * dx - p.s * dz) - p.hx, lz = Math.abs(p.s * dx + p.c * dz) - p.hz;
    const k = smooth(0, 3, Math.hypot(Math.max(0, lx), Math.max(0, lz)));
    h = p.y + (h - p.y) * k;
  }
  return h;
}
// what you stand on outside: the ground, or a floor or boardwalk in the town
export function floorH(x, z) { return Math.max(groundH(x, z), deckTop(x, z)); }
// where people can walk outside: steps of more than 0.45 m are walls
export function walkable(x, z, fromY) { return floorH(x, z) <= fromY + 0.45; }

// fog: as usual near you, thinner far off, so the far mountains stand in the haze instead of vanishing into it
const FAR_FOG = `#ifdef USE_FOG
  float rsFogD = vFogDepth * mix(1.0, 0.5, smoothstep(110.0, 260.0, vFogDepth));
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp(- fogDensity * fogDensity * rsFogD * rsFogD);
  #else
    float fogFactor = smoothstep(fogNear, fogFar, rsFogD);
  #endif
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
#endif`;
function farFog(m, key) {
  m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', FAR_FOG); };
  m.customProgramCacheKey = () => key;
  return m;
}
// the crags: broken rock in the same colours as the tunnel, plainer with distance
function cragMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRW;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vRW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
      #else
        vRW = (modelMatrix * vec4(transformed, 1.0)).xyz;
      #endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRW;\n' + ROCK_NOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { float near = 1.0 - smoothstep(25.0, 70.0, length(vRW - cameraPosition));
        vec3 far = mix(vec3(0.30, 0.285, 0.27), vec3(0.37, 0.35, 0.32), rNoise(vRW * vec3(0.06, 0.5, 0.06)));
        diffuseColor.rgb = mix(far, rockColour(vRW), near); }`)
      .replace('#include <fog_fragment>', FAR_FOG);
  };
  m.customProgramCacheKey = () => 'crag1';
  return m;
}
// a lump of broken rock: a sphere pushed about by noise, its foot flattened to sit on the ground
function cragGeo(sd, detail = 2) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + (vn(x * 1.6 + sd, y * 1.6 + z * 0.7) - 0.5) * 0.6 + (vn(y * 3.3 - sd, z * 3.3 + x) - 0.5) * 0.22;
    x *= k; y *= k; z *= k;
    if (y < -0.4) y = -0.4 + (y + 0.4) * 0.2;
    // a cleavage face on one side: broken rock has flat planes
    if (x > 0.55) x = 0.55 + (x - 0.55) * 0.3;
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g;
}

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

  // ---- the heightfield: half-metre squares round the claim and the town, wider and wider out to the far mountains ----
  {
    const axis = (c0, c1, lo, hi) => {
      const a = [];
      for (let v = c0; v <= c1 + 1e-6; v += 0.5) a.push(v);
      let s = 0.5, v = c1;
      while (v < hi) { s = Math.min(14, s * 1.16); v += s; a.push(v); }
      const b = []; s = 0.5; v = c0;
      while (v > lo) { s = Math.min(14, s * 1.16); v -= s; b.push(v); }
      return b.reverse().concat(a);
    };
    const xs = axis(-48, 48, -380, 380), zs = axis(-26, 84, -380, 420);
    const nx = xs.length, nz = zs.length;
    const pos = new Float32Array(nx * nz * 3), col = new Float32Array(nx * nz * 3), rk = new Float32Array(nx * nz), idx = [];
    const c = new THREE.Color(), dirt = new THREE.Color(), rock = new THREE.Color(), grass = new THREE.Color(), dry = new THREE.Color(), road = new THREE.Color(0x6f5c48);
    let q = 0;
    for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++, q++) {
      const x = xs[i], z = zs[k], y = groundH(x, z);
      pos[q * 3] = x; pos[q * 3 + 1] = y; pos[q * 3 + 2] = z;
      const slope = Math.min(2, Math.abs(groundH(x + 0.5, z) - y) + Math.abs(groundH(x, z + 0.5) - y));
      const n = vn(x * 0.6, z * 0.6);
      // dirt in the yard and the town, rock on the steep parts, dry grass on the valley floor, green up the slopes
      dirt.setHex(0x8a7358).multiplyScalar(0.85 + n * 0.25);
      rock.setHex(0x6e665c).multiplyScalar(0.8 + n * 0.35);
      grass.setHex(0x5d6a3c).multiplyScalar(0.8 + n * 0.3);
      dry.setHex(0x8f8650).multiplyScalar(0.8 + n * 0.3);
      c.copy(dirt);
      const rd = Math.abs(x - roadX(z));
      c.lerp(dry, smooth(13, 24, z) * smooth(3, 8, rd) * (0.45 + 0.5 * vn(x * 0.12, z * 0.12)));
      if (y > 3 && slope < 0.5) c.lerp(grass, 0.6);
      c.lerp(rock, smooth(0.15, 0.6, slope));
      if (z > 11) c.lerp(road, (1 - smooth(1.5, 2.5, rd)) * smooth(11, 14, z) * 0.8);
      col[q * 3] = c.r; col[q * 3 + 1] = c.g; col[q * 3 + 2] = c.b;
      rk[q] = smooth(0.45, 1.1, slope);
    }
    // leave out the triangles that would wall off the portal
    const keep = (x, z) => !(Math.abs(x) < NOTCH + 0.9 && z < PZ + 0.1 && z > PZ - 1.0);
    for (let k = 0; k < nz - 1; k++) for (let i = 0; i < nx - 1; i++) {
      const a = k * nx + i, b = a + 1, d = a + nx, e = d + 1;
      if (!keep((xs[i] + xs[i + 1]) / 2, (zs[k] + zs[k + 1]) / 2)) continue;
      idx.push(a, d, b, b, d, e);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aRock', new THREE.BufferAttribute(rk, 1));
    g.setIndex(idx);
    g.computeVertexNormals();
    // close up, the ground gets grain, pebbles and the tunnel's rock on its steep faces; far off it is plain colour
    const gm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.97, flatShading: true });
    gm.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aRock;\nvarying float vRock;\nvarying vec3 vGW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRock = aRock;\nvGW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vRock;\nvarying vec3 vGW;\n' + ROCK_NOISE)
        .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float near = 1.0 - smoothstep(20.0, 60.0, length(vGW - cameraPosition));
          vec3 rc = mix(vec3(0.33, 0.31, 0.29) * (0.85 + 0.3 * rNoise(vGW * 0.08)), rockColour(vGW), near);
          diffuseColor.rgb = mix(diffuseColor.rgb, rc * 1.1, vRock);
          if (near > 0.0) {
            float g1 = rNoise(vGW * 2.3), g2 = rNoise(vGW * 9.0);
            diffuseColor.rgb *= 1.0 + near * (1.0 - vRock) * ((g1 - 0.5) * 0.24 + (g2 - 0.5) * 0.16);
            float peb = smoothstep(0.78, 0.9, rNoise(vGW * 5.5 + 3.0)) * near * (1.0 - vRock);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.52, 0.49, 0.45), peb * 0.45);
          }
        }`)
        .replace('#include <fog_fragment>', FAR_FOG);
    };
    gm.customProgramCacheKey = () => 'ground2';
    W.ground = new THREE.Mesh(g, gm);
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
  // ---- the old town down the road (its walls and floors go into COLL and DECKS) ----
  W.village = buildVillage(scene, groundH).group;
  // ---- crags: a proper rock face round the portal, boulders along the foot of the cliff, outcrops on the hills,
  //      and spires on the far mountains. 'near' ones come down with the mountain in the ending. ----
  rs = 3;
  {
    const geos = [cragGeo(1.3), cragGeo(7.1), cragGeo(12.7)];
    const near = [], far = [];
    const add = (list, x, y, z, sx, sy, sz, ry = srnd(0, 6.28), rx = srnd(-0.15, 0.15), rz = srnd(-0.15, 0.15), r = 0) => {
      list.push({ x, y, z, sx, sy, sz, ry, rx, rz });
      if (r > 0) COLL.push({ x, z, r });
    };
    const cliffAt = (x, z) => groundRaw(x, z);
    // the cut's sides: blasted rock either side of the way in
    for (const s of [-1, 1]) for (const z of [1.7, 0.4, -0.9, -2.1]) {
      const ch = Math.max(1.2, cliffAt(s * 4.6, z));
      add(near, s * (3.5 + srnd(0, 0.25)), ch * 0.32, z + srnd(-0.2, 0.2), 0.72, ch * 0.5 + 0.5, srnd(0.8, 1.1), srnd(-0.3, 0.3) + (s > 0 ? Math.PI : 0), srnd(-0.08, 0.08), s * 0.06);
    }
    // the cheeks of the portal and the brow over it
    for (const s of [-1, 1]) { const ch = cliffAt(s * 5, PZ + 0.5); add(near, s * 4.9, ch * 0.45, PZ + 0.7, 1.5, ch * 0.55, 1.3, s > 0 ? Math.PI : 0, 0, s * 0.08); }
    add(near, 0, 7.4, PZ + 0.35, 4.2, 1.25, 1.35, 0.05, -0.12, 0.03);
    add(near, -1.2, 10.2, PZ - 0.6, 3.0, 1.6, 1.6, 1.7);
    // boulders along the foot of the cliff (these stop you)
    for (let x = 6; x < 30; x += srnd(2.2, 3.4)) for (const s of [-1, 1]) {
      const xx = s * x, z = 1.1 + srnd(-0.4, 0.5), sx = srnd(1.1, 2.3), sy = srnd(1.4, 3.6), sz = srnd(1.0, 1.8);
      add(near, xx, groundH(xx, z) + sy * 0.22, z, sx, sy, sz, undefined, -0.18, undefined, Math.min(sx, sz) * 0.85);
    }
    // up the cliff face and over the mountain
    for (let k = 0; k < 34; k++) { const x = srnd(4, 34) * (srnd() < 0.5 ? -1 : 1), z = srnd(-6, -0.6), s = srnd(1.4, 4.2); add(near, x, groundH(x, z) - s * 0.25, z, s * srnd(0.8, 1.3), s, s * srnd(0.8, 1.2)); }
    for (let k = 0; k < 30; k++) { const x = srnd(-46, 46), z = srnd(-62, -8), s = srnd(2.5, 7); add(near, x, groundH(x, z) - s * 0.3, z, s * srnd(0.8, 1.4), s * srnd(0.7, 1.2), s); }
    // outcrops on the valley sides (those inside the fence stop you)
    for (let k = 0; k < 34; k++) {
      const x = srnd(28, 95) * (srnd() < 0.5 ? -1 : 1), z = srnd(4, 140), s = srnd(1.8, 6);
      add(far, x, groundH(x, z) - s * 0.35, z, s * srnd(0.8, 1.3), s * srnd(0.7, 1.4), s, undefined, undefined, undefined, inFence(x, z) ? s * 0.8 : 0);
    }
    // spires on the far mountains, against the sky
    for (let k = 0; k < 40; k++) {
      const a = srnd(0, 6.28), r = srnd(215, 300), x = Math.sin(a) * r, z = 40 + Math.cos(a) * r, s = srnd(18, 42);
      add(far, x, groundH(x, z) - s * 0.3, z, s * srnd(0.7, 1.2), s * srnd(1.0, 2.0), s * srnd(0.7, 1.2));
    }
    const mat = cragMaterial(), m4 = new THREE.Matrix4(), qq = new THREE.Quaternion(), e = new THREE.Euler(), sv = new THREE.Vector3(), pv = new THREE.Vector3();
    const inst = (list) => geos.map((g, gi) => {
      const mine = list.filter((_, i) => i % 3 === gi);
      const im = new THREE.InstancedMesh(g, mat, Math.max(1, mine.length));
      mine.forEach((c, i) => { m4.compose(pv.set(c.x, c.y, c.z), qq.setFromEuler(e.set(c.rx, c.ry, c.rz)), sv.set(c.sx, c.sy, c.sz)); im.setMatrixAt(i, m4); });
      im.count = mine.length; im.castShadow = true; im.receiveShadow = true;
      im.computeBoundingSphere?.();
      scene.add(im);
      return im;
    });
    W.cliffRocks = inst(near);
    W.farRocks = inst(far);
  }
  // ---- pines: on the hills round the valley and up toward the far mountains, a few at the edges of the town ----
  {
    const trunk = new THREE.CylinderGeometry(0.12, 0.18, 1.6, 6); trunk.translate(0, 0.8, 0);
    const crown = new THREE.ConeGeometry(1.3, 4.2, 7); crown.translate(0, 3.4, 0);
    const N = 560;
    const tm = new THREE.InstancedMesh(trunk, farFog(new THREE.MeshStandardMaterial({ color: 0x4a3626, roughness: 1, flatShading: true }), 'pineT'), N);
    const cm = new THREE.InstancedMesh(crown, farFog(new THREE.MeshStandardMaterial({ color: 0x2f4a32, roughness: 1, flatShading: true }), 'pineC'), N);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    const nearPad = (x, z) => PADS.some(pd => Math.hypot(x - pd.x, z - pd.z) < Math.max(pd.hx, pd.hz) + 4);
    let n = 0;
    for (let tries = 0; tries < 9000 && n < N; tries++) {
      const x = srnd(-230, 230), z = srnd(3, 270);
      if (Math.hypot(x, z - 40) > 250) continue;
      if (Math.hypot(x - YARD.cx, (z - YARD.cz) * 0.85) < YARD.r + 2.5) continue;
      const fenced = inFence(x, z);
      if (fenced && (Math.abs(x - roadX(z)) < 15 || nearPad(x, z) || srnd() < 0.5)) continue;
      const y = groundH(x, z);
      if (Math.abs(groundH(x + 1, z) - y) + Math.abs(groundH(x, z + 1) - y) > 1.3) continue;
      if (Math.hypot(x, z - 40) < 60 && srnd() < 0.35) continue;
      const sc = srnd(0.7, 1.5);
      s.set(sc, sc * srnd(0.9, 1.25), sc); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), srnd(0, 6)); p.set(x, y - 0.1, z);
      m.compose(p, q, s);
      tm.setMatrixAt(n, m); cm.setMatrixAt(n, m); n++;
      if (fenced) COLL.push({ x, z, r: 0.22 * sc });
    }
    tm.count = cm.count = n;
    tm.castShadow = cm.castShadow = true;
    tm.computeBoundingSphere?.(); cm.computeBoundingSphere?.();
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
    this.scene = scene;
  }
  // how many lamps light the rock at once (a picture setting)
  resize(n) {
    while (this.pool.length > n) this.scene.remove(this.pool.pop());
    while (this.pool.length < n) { const l = new THREE.PointLight(0xffb35c, 0, 10, 1.6); l.castShadow = false; this.scene.add(l); this.pool.push(l); }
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
