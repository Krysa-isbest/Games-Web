// The Blender models (models/*.glb, made by .tests/blender/*.py). They are loaded once at boot, before
// the base is built. Everything has a procedural stand-in, so a missing or broken file (or no network)
// only means that one thing keeps its old look.
import * as THREE from 'three';

export const MODEL_NAMES = [
  'bunker', 'quartermaster', 'command', 'radar', 'atc', 'messhall', 'hq', 'barracks', 'hangar', 'workshop',
  'generators', 'fuelfarm', 'watertower', 'mast', 'magazine', 'gatebooth', 'watchtower',
  'jeep', 'helicopter', 'cargoplane', 'parachute', 'crate', 'soldier', 'tsar',
];

// what the rest of the game asks: has(name), clone(name) (a fresh copy, skinned meshes too), clips(name)
export function emptyAssets() {
  return { has: () => false, clone: () => null, clips: () => [], beacons: [], count: 0 };
}

export async function loadAssets(onProgress, names = MODEL_NAMES, dir = 'models/') {
  const A = emptyAssets();
  if (typeof document === 'undefined') return A;
  let GLTFLoader, SkeletonUtils;
  try {
    ({ GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js'));
    SkeletonUtils = await import('three/addons/utils/SkeletonUtils.js');
  } catch (e) { console.warn('GLTFLoader unavailable, procedural models only', e); return A; }
  const loader = new GLTFLoader();
  const got = new Map();
  let done = 0;
  const one = (n) => loader.loadAsync(dir + n + '.glb')
    .then(g => { prep(g.scene); got.set(n, g); })
    .catch(e => console.warn('model ' + n + ' kept procedural:', e?.message || e))
    .finally(() => onProgress?.(++done, names.length));
  // never hang the boot on a slow file: whatever is in after 25 s is used
  await Promise.race([Promise.all(names.map(one)), new Promise(r => setTimeout(r, 25000))]);
  A.count = got.size;
  A.has = (n) => got.has(n);
  A.clone = (n) => {
    const g = got.get(n);
    if (!g) return null;
    let hasSkin = false;
    g.scene.traverse(o => { if (o.isSkinnedMesh) hasSkin = true; });
    return hasSkin ? SkeletonUtils.clone(g.scene) : g.scene.clone(true);
  };
  A.clips = (n) => got.get(n)?.animations || [];
  return A;
}

// shadows, and the few material fixes the exporter cannot carry
function prep(root) {
  root.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of ms) {
      const n = (m.name || '').toLowerCase();
      if (n.startsWith('glass')) { m.transparent = true; m.opacity = 0.5; m.depthWrite = false; m.roughness = 0.08; o.castShadow = false; }
      if (n.startsWith('dishwhite') || n.startsWith('canopy') || n.startsWith('chute')) m.side = THREE.DoubleSide;
      if (n.startsWith('beacon')) { m.emissive = new THREE.Color(0xff2010); m.emissiveIntensity = 2; m.toneMapped = false; o.castShadow = false; }
      if (n.startsWith('lamp') || n.startsWith('light')) { m.emissive = new THREE.Color(0xfff0c0); m.emissiveIntensity = 1.4; }
    }
  });
}

// Weathering for the buildings: world-space grime, rain streaks and a darker foot, so flat Blender
// colours read as concrete and painted steel. Patched into each material once.
const NOISE = `
float wHash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float wNoise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(wHash(i), wHash(i + vec3(1,0,0)), f.x), mix(wHash(i + vec3(0,1,0)), wHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(wHash(i + vec3(0,0,1)), wHash(i + vec3(1,0,1)), f.x), mix(wHash(i + vec3(0,1,1)), wHash(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
const weathered = new WeakSet();
export function weather(root) {
  root.traverse(o => {
    if (!o.isMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (weathered.has(m) || m.transparent || /beacon|lamp|light|glass|stripe|pennant|vest/i.test(m.name || '')) continue;
      weathered.add(m);
      m.onBeforeCompile = (sh) => {
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vWW;')
          .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vWW;' + NOISE)
          .replace('#include <color_fragment>', `#include <color_fragment>
{
  float big = wNoise(vWW * 0.35), small = wNoise(vWW * 3.1);
  float streak = wNoise(vec3(vWW.x * 2.2 + vWW.z * 2.2, vWW.y * 0.25, 0.5));
  float foot = 1.0 - smoothstep(0.0, 1.2, vWW.y);
  vec3 dust = vec3(0.62, 0.52, 0.38);
  diffuseColor.rgb *= 0.86 + 0.14 * big + 0.06 * (small - 0.5);
  diffuseColor.rgb *= 1.0 - 0.16 * smoothstep(0.55, 0.9, streak);
  diffuseColor.rgb = mix(diffuseColor.rgb, dust, foot * 0.45 + 0.08 * big);
}`);
      };
      m.customProgramCacheKey = () => 'weather';
      m.needsUpdate = true;
    }
  });
}
