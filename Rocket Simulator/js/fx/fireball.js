// The fireball: a displaced sphere whose colour comes from its physical temperature (blackbody).
// Turbulent cells are hotter and cooler than the mean; soot spreads over it as it cools (conventional
// and fuel blasts are sooty, nuclear ones are not); the limb darkens like a real hot sphere.
import * as THREE from 'three';
import { NOISE, BLACKBODY, FOG_PARS } from './glsl.js';

let sharedGeo = null;

export function makeFireball(world, seed) {
  if (!sharedGeo) sharedGeo = new THREE.IcosahedronGeometry(1, 24);
  const sh = world.shared;
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uFogColor: sh.uFogColor, uFogDensity: sh.uFogDensity,
      uTime: { value: 0 }, uTemp: { value: 6000 }, uSoot: { value: 0 }, uSeed: { value: seed },
      uOpacity: { value: 1 }, uTurb: { value: 0.18 }, uFlatten: { value: 0 }, uTint: { value: 1 },
    },
    vertexShader: /* glsl */`
      uniform float uTime, uSeed, uTurb, uFlatten;
      varying vec3 vN; varying vec3 vP; varying vec3 vView; varying float vDisp; varying float vDist;
      #include <common>
      #include <logdepthbuf_pars_vertex>
      ${NOISE}
      void main(){
        vec3 p = position;
        vec3 q = p * 2.2 + vec3(uSeed, uSeed * 0.7, -uSeed) + vec3(0.0, -uTime * 0.6, 0.0);
        float d = fbm3(q) * uTurb + snoise(p * 6.0 + uTime * 0.9 + uSeed) * uTurb * 0.25;
        vDisp = d;
        p += normal * d;
        // a rising fireball flattens at the bottom and rolls over on top
        p.y *= 1.0 - uFlatten * 0.25 * (1.0 - p.y);
        vP = position;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vN = normalize(mat3(modelMatrix) * normal);
        vView = normalize(cameraPosition - wp.xyz);
        vDist = length(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime, uTemp, uSoot, uSeed, uOpacity, uTint;
      varying vec3 vN; varying vec3 vP; varying vec3 vView; varying float vDisp; varying float vDist;
      #include <common>
      #include <logdepthbuf_pars_fragment>
      ${NOISE}
      ${BLACKBODY}
      ${FOG_PARS}
      void main(){
        #include <logdepthbuf_fragment>
        vec3 q = vP * 3.4 + vec3(uSeed) + vec3(0.0, -uTime * 0.8, 0.0);
        float cells = fbm5(q);
        float mu = clamp(dot(normalize(vN), vView), 0.0, 1.0);
        // limb darkening: the edge is seen through cooler outer gas
        float limb = 0.55 + 0.45 * pow(mu, 0.6);
        float t = uTemp * limb * (0.86 + 0.28 * (cells * 0.5 + 0.5)) * (1.0 + vDisp * 0.4);
        vec3 col = blackbody(t) * glowAmount(t) * uTint;
        // soot: black rolling smoke over a cooling chemical fireball
        float sootN = fbm3(vP * 2.6 + vec3(uSeed * 1.3, -uTime * 0.5, 0.0)) * 0.5 + 0.5;
        float soot = smoothstep(1.0 - uSoot, 1.0 - uSoot + 0.18, sootN);
        col = mix(col, vec3(0.025, 0.02, 0.018) * (0.6 + 0.4 * mu), soot * 0.92);
        col = applyHaze(col, vDist);
        float a = uOpacity * mix(1.0, 0.85, soot) * smoothstep(0.0, 0.25, mu + 0.08);
        gl_FragColor = vec4(col, a);
      }`,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(sharedGeo, mat);
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  world.scene.add(mesh);
  return mesh;
}
