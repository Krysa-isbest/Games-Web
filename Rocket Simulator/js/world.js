// The empty test range: sky, sun, desert ground (polar mesh, dense near the bunker), far mountain ring,
// wind, and the ground shader that draws craters, scorch, fused glass and danger rings.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { NOISE } from './fx/glsl.js';

export const MAX_CRATERS = 24;

// ---------- small JS value noise for the terrain ----------
function hash2(x, y) {
  let h = x * 374761393 + y * 668265263;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return (a + (b - a) * u) + ((c + (d - c) * u) - (a + (b - a) * u)) * v;
}
function fbm2(x, y, oct) {
  let s = 0, a = 0.5;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x, y); x = x * 2.03 + 17.1; y = y * 2.03 + 3.7; a *= 0.5; }
  return s;
}

const FLAT_R = 3000;        // flat test range around the bunker
const DUNE_R = 9000;        // dunes fully grown from here
const MOUNT_IN = 112000;    // mountain ring (low, far: they look short on the horizon)
const MOUNT_OUT = 150000;
export const WORLD_R = 175000;

export function groundHeight(x, z) {
  const r = Math.hypot(x, z);
  let h = 0;
  if (r > FLAT_R) {
    const a = 9 * smoothstep(FLAT_R, DUNE_R, r);
    // long dune crests across the wind, plus mottling
    const d1 = Math.sin(x * 0.0021 + z * 0.0009 + fbm2(x * 0.0004, z * 0.0004, 3) * 6);
    h += a * (0.6 * Math.abs(d1) + 0.4 * fbm2(x * 0.0011, z * 0.0011, 3));
  }
  if (r > MOUNT_IN) {
    const m = smoothstep(MOUNT_IN, MOUNT_IN + 18000, r);
    const th = Math.atan2(z, x);
    const ridge = 1 - Math.abs(fbm2(Math.cos(th) * 9 + 50, Math.sin(th) * 9 + 50, 4) * 2 - 1);
    const bumps = fbm2(x * 0.00006, z * 0.00006, 4);
    h += m * (500 + 2600 * ridge * ridge * (0.5 + bumps));
  }
  return h;
}
function smoothstep(a, b, x) { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); }

// ---------- polar ground mesh ----------
function buildGround() {
  const SEG = 256;
  const radii = [0];
  let r = 0.6;
  while (r < WORLD_R) { radii.push(r); r *= 1.028; }
  radii.push(WORLD_R);
  const rings = radii.length;
  const verts = 1 + (rings - 1) * SEG;
  const pos = new Float32Array(verts * 3);
  pos[1] = groundHeight(0, 0);
  let k = 3;
  for (let i = 1; i < rings; i++) {
    for (let s = 0; s < SEG; s++) {
      const a = (s / SEG) * Math.PI * 2 + (i % 2) * (Math.PI / SEG);
      const x = Math.cos(a) * radii[i], z = Math.sin(a) * radii[i];
      pos[k++] = x; pos[k++] = groundHeight(x, z); pos[k++] = z;
    }
  }
  const idx = [];
  for (let s = 0; s < SEG; s++) idx.push(0, 1 + ((s + 1) % SEG), 1 + s);
  for (let i = 1; i < rings - 1; i++) {
    const a0 = 1 + (i - 1) * SEG, b0 = 1 + i * SEG;
    for (let s = 0; s < SEG; s++) {
      const s1 = (s + 1) % SEG;
      idx.push(a0 + s, a0 + s1, b0 + s);
      idx.push(a0 + s1, b0 + s1, b0 + s);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

// ---------- ground material (shared by the ground and crater meshes) ----------
export function makeGroundMaterial(shared, isCrater) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uCr = shared.uCr;
    sh.uniforms.uCr2 = shared.uCr2;
    sh.uniforms.uCrCount = shared.uCrCount;
    sh.uniforms.uMarker = shared.uMarker;
    sh.uniforms.uMarkerOn = shared.uMarkerOn;
    sh.uniforms.uTime = shared.uTime;
    sh.uniforms.uRipple = shared.uRipple;
    sh.uniforms.uIsCrater = { value: isCrater ? 1 : 0 };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vWPos;
uniform vec4 uCr[${MAX_CRATERS}];
uniform vec4 uCr2[${MAX_CRATERS}];
uniform int uCrCount;
uniform vec4 uMarker;
uniform float uMarkerOn;
uniform float uTime;
uniform float uRipple;
uniform float uIsCrater;
${NOISE}
float ripple(vec2 p){
  float w = snoise(vec3(p * 0.02, 1.0)) * 4.0;
  return sin(dot(p, vec2(0.83, 0.55)) * 3.1 + w) * 0.5 + 0.5;
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float gGlass = 0.0;
vec3 gEmis = vec3(0.0);
{
  vec2 p = vWPos.xz;
  float camD = length(cameraPosition - vWPos);
  // sand: large patches, medium mottling, fine grain
  float n1 = snoise(vec3(p * 0.0007, 0.0));
  float n2 = snoise(vec3(p * 0.012, 3.0));
  float n3 = snoise(vec3(p * 0.35, 7.0)) * (1.0 - smoothstep(30.0, 120.0, camD));
  vec3 sandA = vec3(0.74, 0.58, 0.40);
  vec3 sandB = vec3(0.83, 0.70, 0.52);
  vec3 sand = mix(sandA, sandB, n1 * 0.5 + 0.5);
  // Build C: a richer desert. Darker gravel plains (desert pavement), a rusty iron tint, pale
  // cracked caliche crusts, and pebbles close up.
  float near = 1.0 - smoothstep(40.0, 160.0, camD);
  float plain = smoothstep(0.15, 0.55, snoise(vec3(p * 0.0021, 21.0)));
  sand = mix(sand, vec3(0.56, 0.45, 0.34) * (0.9 + 0.1 * n2), plain * 0.55);
  float rust = smoothstep(0.2, 0.7, snoise(vec3(p * 0.0045, 31.0)));
  sand = mix(sand, sand * vec3(1.06, 0.88, 0.76), rust * 0.5);
  float crust = smoothstep(0.38, 0.62, snoise(vec3(p * 0.006, 11.0)));
  if (crust > 0.0) {
    vec3 cal = vec3(0.87, 0.81, 0.69) * (0.95 + 0.05 * n2);
    // polygon cracks: thin lines where two noise fields cross zero
    float k1 = abs(snoise(vec3(p * 0.45, 41.0))), k2 = abs(snoise(vec3(p * 0.9, 43.0)));
    float crack = (1.0 - smoothstep(0.0, 0.05, k1)) + 0.6 * (1.0 - smoothstep(0.0, 0.04, k2));
    cal *= 1.0 - 0.35 * clamp(crack, 0.0, 1.0) * near;
    sand = mix(sand, cal, crust * 0.8);
  }
  float peb = snoise(vec3(p * 2.3, 51.0));
  sand *= 1.0 - 0.28 * smoothstep(0.55, 0.75, peb) * near * (1.0 - crust * 0.6);
  sand *= 0.93 + 0.07 * n2 + 0.05 * n3;
  // far: rock in the mountains
  float rock = smoothstep(80.0, 600.0, vWPos.y);
  sand = mix(sand, vec3(0.46, 0.36, 0.28) * (0.85 + 0.15 * n2), rock);
  vec3 col = sand;
  for (int i = 0; i < ${MAX_CRATERS}; i++) {
    if (i >= uCrCount) break;
    vec4 c = uCr[i];
    vec4 c2 = uCr2[i];
    float d = distance(p, c.xy);
    if (uIsCrater < 0.5 && d < c.z) discard;
    float jag = snoise(vec3(p / max(c.w, 1.0) * 6.0, float(i))) * 0.12;
    // scorch: soot and burnt ground, mottled
    if (c.w > 0.0) {
      float s = 1.0 - smoothstep(c.w * 0.35, c.w, d * (1.0 + jag));
      float streak = 0.75 + 0.25 * snoise(vec3(atan(p.y - c.y, p.x - c.x) * 6.0, d / max(c.w, 1.0) * 3.0, float(i)));
      col *= mix(1.0, 0.30, s * streak);
      // Build D: embers glowing in the fresh scorch, cooling over c2.w seconds
      if (c2.w > 0.0 && s > 0.05 && c2.z < c2.w) {
        float hot = 1.0 - c2.z / c2.w;
        float em = smoothstep(0.5, 0.85, snoise(vec3(p * (12.0 / max(c.w, 1.0)), float(i) * 3.1 + c2.z * 0.15)));
        gEmis += vec3(1.0, 0.3, 0.05) * em * s * hot * hot * 2.2;
      }
    }
    // fused sand glass under a nuclear fireball
    if (c2.x > 0.0) {
      float g = 1.0 - smoothstep(c2.x * 0.75, c2.x, d * (1.0 + jag));
      vec3 glass = mix(vec3(0.16, 0.24, 0.15), vec3(0.28, 0.33, 0.20), snoise(vec3(p * 0.05, 5.0)) * 0.5 + 0.5);
      col = mix(col, glass, g);
      gGlass = max(gGlass, g);
      // still glowing for a while after the blast
      float hot = g * clamp(1.0 - c2.z / 90.0, 0.0, 1.0);
      gEmis += vec3(1.0, 0.25, 0.04) * hot * hot * 3.0;
    }
    // fresh ejecta blanket: lighter, churned sand around the lip
    if (c2.y > 0.0) {
      float e = smoothstep(c2.y * 0.9, c2.y * 1.2, d) * (1.0 - smoothstep(c2.y * 1.6, c2.y * 2.6, d * (1.0 + jag * 2.0)));
      col = mix(col, vec3(0.86, 0.76, 0.60) * (0.9 + 0.1 * n2), e * 0.55);
      if (d < c2.y * 1.05) col *= 0.82 + 0.1 * n3;
    }
  }
  // danger rings for the placed item
  if (uMarkerOn > 0.5) {
    float d = distance(p, uMarker.xy);
    float w = max(fwidth(d) * 1.6, 0.0);
    float red = uMarker.z, yel = uMarker.w;
    float lineR = 1.0 - smoothstep(w, w * 2.5 + red * 0.004, abs(d - red));
    float lineY = 1.0 - smoothstep(w, w * 2.5 + yel * 0.004, abs(d - yel));
    // dashed yellow line so it reads without colour too
    float ang = atan(p.y - uMarker.y, p.x - uMarker.x);
    float dash = step(0.0, sin(ang * 48.0));
    float pulse = 0.75 + 0.25 * sin(uTime * 3.0);
    float fillR = (1.0 - smoothstep(red * 0.98, red, d)) * 0.18;
    float fillY = (1.0 - smoothstep(yel * 0.98, yel, d)) * (1.0 - fillR * 5.0) * 0.07;
    // hatching inside the red zone
    float hatch = step(0.5, fract((p.x + p.y) / max(red * 0.06, 0.05))) * fillR;
    col = mix(col, vec3(0.9, 0.1, 0.05), fillR + hatch * 0.5);
    col = mix(col, vec3(1.0, 0.8, 0.1), fillY);
    gEmis += vec3(1.0, 0.12, 0.05) * lineR * pulse * 1.5 + vec3(1.0, 0.75, 0.1) * lineY * dash * pulse * 1.2;
    float gz = 1.0 - smoothstep(w, w * 3.0 + red * 0.01, d);
    gEmis += vec3(1.0, 0.5, 0.1) * gz * 2.0;
  }
  diffuseColor.rgb *= col;
}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.22, gGlass);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  // wind ripples in the sand as a bump, faded out with distance
  float camD = length(cameraPosition - vWPos);
  float fade = (1.0 - smoothstep(15.0, 90.0, camD)) * uRipple;
  if (fade > 0.0) {
    vec2 p = vWPos.xz;
    float e = 0.05;
    float h0 = ripple(p), hx = ripple(p + vec2(e, 0.0)), hz = ripple(p + vec2(0.0, e));
    vec3 gW = vec3(-(hx - h0) / e, 0.0, -(hz - h0) / e) * 0.06 * fade;
    normal = normalize(normal + (viewMatrix * vec4(gW, 0.0)).xyz);
  }
}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance += gEmis;`);
  };
  mat.customProgramCacheKey = () => 'ground' + (isCrater ? 'C' : 'G');
  return mat;
}

// ---------- the world ----------
export function createWorld(renderer) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.25, 700000);

  // shared uniforms for the custom shaders
  const fogColor = new THREE.Color(0xc4c6c2);
  const shared = {
    uFogColor: { value: fogColor },
    uFogDensity: { value: 1 / 190000 },
    uCr: { value: Array.from({ length: MAX_CRATERS }, () => new THREE.Vector4()) },
    uCr2: { value: Array.from({ length: MAX_CRATERS }, () => new THREE.Vector4()) },
    uCrCount: { value: 0 },
    uMarker: { value: new THREE.Vector4(0, 0, 10, 20) },
    uMarkerOn: { value: 0 },
    uTime: { value: 0 },
    uRipple: { value: 1 },   // sand ripples on/off (graphics setting)
    uSunDir: { value: new THREE.Vector3() },
    uSunColor: { value: new THREE.Color(1, 0.96, 0.9) },
    uAmbient: { value: new THREE.Color(0.42, 0.45, 0.5) },
  };
  scene.fog = new THREE.FogExp2(fogColor, shared.uFogDensity.value);

  // Sky (Preetham)
  const sky = new Sky();
  sky.scale.setScalar(450000);
  const su = sky.material.uniforms;
  su.turbidity.value = 3.2;
  su.rayleigh.value = 1.1;
  su.mieCoefficient.value = 0.004;
  su.mieDirectionalG.value = 0.82;
  const elev = THREE.MathUtils.degToRad(34), azim = THREE.MathUtils.degToRad(205);
  const sunDir = new THREE.Vector3().setFromSphericalCoords(1, Math.PI / 2 - elev, azim);
  su.sunPosition.value.copy(sunDir);
  scene.add(sky);
  shared.uSunDir.value.copy(sunDir);

  const sun = new THREE.DirectionalLight(0xfff3e2, 3.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -90; sc.right = 90; sc.top = 90; sc.bottom = -90; sc.near = 10; sc.far = 6000;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0xb9d2ee, 0xb8976c, 0.9);
  scene.add(hemi);

  const groundMat = makeGroundMaterial(shared, false);
  const ground = new THREE.Mesh(buildGround(), groundMat);
  ground.receiveShadow = true;
  scene.add(ground);

  // ground-zero marker: pole, flag, and a tripod; scaled with view distance so it stays visible
  const marker = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x2d2a22, roughness: 0.7 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 1.6, 8), poleMat);
  pole.position.y = 0.8;
  const flagMat = new THREE.MeshStandardMaterial({ color: 0xff6a10, emissive: 0xff4a00, emissiveIntensity: 0.6, side: THREE.DoubleSide, roughness: 0.8 });
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.28), flagMat);
  flag.position.set(0.23, 1.45, 0);
  for (let i = 0; i < 3; i++) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.7, 6), poleMat);
    const a = i * Math.PI * 2 / 3;
    leg.position.set(Math.cos(a) * 0.15, 0.3, Math.sin(a) * 0.15);
    leg.rotation.set(Math.sin(a) * 0.45, 0, -Math.cos(a) * 0.45);
    marker.add(leg);
  }
  marker.add(pole, flag);
  marker.visible = false;
  scene.add(marker);

  // wind: steady westerly that strengthens with altitude (toward a jet stream)
  const wind = { dir: new THREE.Vector2(1, 0.25).normalize(), speed: 4.5 };
  function windAt(y, out) {
    const s = wind.speed * (1 + Math.min(y, 12000) / 1500) * (y > 12000 ? 1.15 : 1);
    out.set(wind.dir.x * s, 0, wind.dir.y * s);
    return out;
  }

  function update(dt, time) {
    shared.uTime.value = time;
    // shadow box follows the camera
    const t = new THREE.Vector3(camera.position.x, groundHeight(camera.position.x, camera.position.z), camera.position.z);
    sun.target.position.copy(t);
    sun.position.copy(t).addScaledVector(sunDir, 2500);
    flag.rotation.y = Math.sin(time * 2.3) * 0.25;
    if (marker.visible) {
      const d = camera.position.distanceTo(marker.position);
      marker.scale.setScalar(Math.max(1, d * 0.012));
    }
  }

  return { scene, camera, sky, sun, hemi, ground, groundMat, shared, sunDir, marker, wind, windAt, update };
}
