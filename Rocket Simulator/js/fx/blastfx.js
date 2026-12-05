// Build D: the extra blast layers, each one draw call per explosion.
//  - flash:   the first instant, a white-hot star with rays and a long horizontal streak (HDR, bloom)
//  - wall:    the dust wall the shock front kicks up, racing out along the ground (a soft cylinder band)
//  - wilson:  the condensation cloud, a white shell riding the shock just after a big blast
// The shapes follow the physics (radius = the shock radius, strength = the overpressure); the look is
// pushed a little toward the cinema: brighter, punchier, still real in size and timing.
import * as THREE from 'three';
import { NOISE, FOG_PARS } from './glsl.js';

let quadGeo = null, wallGeo = null, shellGeo = null;

const LOGV = `#include <common>
#include <logdepthbuf_pars_vertex>`;
const LOGF = `#include <common>
#include <logdepthbuf_pars_fragment>`;

export function makeFlash(world) {
  if (!quadGeo) quadGeo = new THREE.PlaneGeometry(2, 2);
  const sh = world.shared;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uPos: { value: new THREE.Vector3() }, uSize: { value: 1 }, uColor: { value: new THREE.Color(1, 1, 1) }, uI: { value: 0 }, uRot: { value: 0 },
      uFogDensity: sh.uFogDensity },
    vertexShader: /* glsl */`
      ${LOGV}
      uniform vec3 uPos; uniform float uSize;
      varying vec2 vUv; varying float vDist;
      void main(){
        vUv = uv;
        vec4 mv = viewMatrix * vec4(uPos, 1.0);
        vDist = length(mv.xyz);
        // a little toward the camera, so the fireball does not cut the star in half
        mv.xyz += normalize(-mv.xyz) * min(uSize * 0.3, vDist * 0.5);
        mv.xy += position.xy * uSize;
        gl_Position = projectionMatrix * mv;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */`
      ${LOGF}
      uniform vec3 uColor; uniform float uI, uRot, uFogDensity;
      varying vec2 vUv; varying float vDist;
      void main(){
        #include <logdepthbuf_fragment>
        vec2 c = vUv * 2.0 - 1.0;
        float r = length(c);
        float core = exp(-r * r * 22.0) * 5.0 + exp(-r * r * 4.0) * 0.7;
        float a = atan(c.y, c.x) + uRot;
        float rays = pow(abs(cos(a * 3.0)), 80.0) * exp(-r * 3.0) * 1.4 + pow(abs(cos(a * 3.0 + 0.52)), 140.0) * exp(-r * 5.0) * 0.6;
        float streak = exp(-abs(c.y) * 55.0) * exp(-abs(c.x) * 1.8) * 1.3;
        float v = (core + rays + streak) * (1.0 - smoothstep(0.8, 1.0, r));
        float haze = exp(-pow(vDist * uFogDensity, 2.0));
        gl_FragColor = vec4(uColor * v * uI * haze, 1.0);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const m = new THREE.Mesh(quadGeo, mat);
  m.frustumCulled = false;
  m.renderOrder = 5;
  world.scene.add(m);
  return m;
}

export function makeWall(world, seed) {
  if (!wallGeo) { wallGeo = new THREE.CylinderGeometry(1, 1, 1, 160, 1, true); wallGeo.translate(0, 0.5, 0); }
  const sh = world.shared;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uFogColor: sh.uFogColor, uFogDensity: sh.uFogDensity, uSunDir: sh.uSunDir, uSunColor: sh.uSunColor, uAmbient: sh.uAmbient,
      uStrength: { value: 0 }, uSeed: { value: seed }, uTime: { value: 0 }, uCol: { value: new THREE.Color(0.8, 0.69, 0.54) }, uBright: { value: 0 } },
    vertexShader: /* glsl */`
      ${LOGV}
      varying vec2 vUv; varying vec3 vN; varying float vDist;
      void main(){
        vUv = uv;
        vN = normalize(mat3(modelMatrix) * normal);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vDist = length(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */`
      ${LOGF}
      uniform vec3 uSunDir, uSunColor, uAmbient, uCol;
      uniform float uStrength, uSeed, uTime, uBright;
      varying vec2 vUv; varying vec3 vN; varying float vDist;
      ${NOISE}
      ${FOG_PARS}
      void main(){
        #include <logdepthbuf_fragment>
        float h = vUv.y;
        // billowing dust, rolling outward and up; ragged top edge
        float n = fbm3(vec3(vUv.x * 46.0, h * 2.4 - uTime * 0.35, uSeed));
        float top = 0.55 + 0.45 * (n * 0.5 + 0.5);
        float body = (1.0 - smoothstep(top * 0.35, top, h)) * (0.6 + 0.4 * n);
        float a = clamp(body * uStrength, 0.0, 0.92);
        if (a < 0.01) discard;
        float lam = abs(dot(normalize(vN), uSunDir)) * 0.5 + 0.5;
        vec3 col = uCol * (uAmbient * 0.9 + uSunColor * lam * 0.75) * (0.85 + 0.25 * n);
        // the front edge is lighter: compressed air, and dust caught in the sun
        col += uCol * uSunColor * uBright * (1.0 - h) * 0.4;
        gl_FragColor = vec4(applyHaze(col, vDist), a);
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(wallGeo, mat);
  m.frustumCulled = false;
  m.renderOrder = 3;
  world.scene.add(m);
  return m;
}

export function makeWilson(world, seed) {
  if (!shellGeo) shellGeo = new THREE.SphereGeometry(1, 64, 32);
  const sh = world.shared;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uFogColor: sh.uFogColor, uFogDensity: sh.uFogDensity, uSunDir: sh.uSunDir, uSunColor: sh.uSunColor, uAmbient: sh.uAmbient,
      uStrength: { value: 0 }, uSeed: { value: seed }, uTime: { value: 0 }, uGround: { value: 0 } },
    vertexShader: /* glsl */`
      ${LOGV}
      varying vec3 vP; varying vec3 vN; varying vec3 vView; varying float vDist; varying float vY;
      void main(){
        vP = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vY = wp.y;
        vN = normalize(mat3(modelMatrix) * normal);
        vView = normalize(cameraPosition - wp.xyz);
        vDist = length(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */`
      ${LOGF}
      uniform vec3 uSunDir, uSunColor, uAmbient;
      uniform float uStrength, uSeed, uTime, uGround;
      varying vec3 vP; varying vec3 vN; varying vec3 vView; varying float vDist; varying float vY;
      ${NOISE}
      ${FOG_PARS}
      void main(){
        #include <logdepthbuf_fragment>
        if (vY < uGround) discard;
        float mu = abs(dot(normalize(vN), vView));
        float n = fbm3(vP * 3.2 + vec3(uSeed, uTime * 0.2, 0.0));
        // a thin shell: seen edge-on it is dense, face-on nearly clear; the noise tears it into cloud
        float shell = pow(1.0 - mu, 2.2) * 0.9 + 0.12;
        float a = clamp(shell * smoothstep(-0.25, 0.45, n) * uStrength, 0.0, 0.85);
        if (a < 0.01) discard;
        float lam = clamp(dot(normalize(vN), uSunDir) * 0.5 + 0.6, 0.0, 1.0);
        vec3 col = vec3(0.93, 0.94, 0.96) * (uAmbient + uSunColor * lam * 0.8);
        gl_FragColor = vec4(applyHaze(col, vDist), a);
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(shellGeo, mat);
  m.frustumCulled = false;
  m.renderOrder = 4;
  world.scene.add(m);
  return m;
}

// compile all three at boot (the first blast then does not stutter); returns a cleanup function
export function warmBlastFx(world) {
  const list = [makeFlash(world), makeWall(world, 1), makeWilson(world, 1)];
  for (const m of list) m.position.set(0, -1e5, 0);
  // out of the scene, but the materials stay alive: disposing them deleted the programs just compiled
  // (nothing else used them yet), so the first blast compiled them all again (Part E)
  return () => { for (const m of list) world.scene.remove(m); };
}
export function disposeFx(world, m) { if (!m) return; world.scene.remove(m); m.material.dispose(); }
