// Shock front distortion: a post-process pass that bends the image in a thin shell around each
// active shock front (radius from the physics table), stronger for higher overpressure at the front.
import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

export const MAX_SHOCKS = 6;

export function makeShockPass() {
  const pass = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      uRes: { value: new THREE.Vector2(1, 1) },
      uShock: { value: Array.from({ length: MAX_SHOCKS }, () => new THREE.Vector4()) }, // screen x, y (px), radius px, strength
      uShock2: { value: Array.from({ length: MAX_SHOCKS }, () => new THREE.Vector4()) }, // width px, ground y px, 0, 0
      uCount: { value: 0 },
    },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tDiffuse;
      uniform vec2 uRes;
      uniform vec4 uShock[${MAX_SHOCKS}];
      uniform vec4 uShock2[${MAX_SHOCKS}];
      uniform int uCount;
      varying vec2 vUv;
      void main(){
        vec2 px = vUv * uRes;
        vec2 off = vec2(0.0);
        float lift = 0.0;
        for (int i = 0; i < ${MAX_SHOCKS}; i++) {
          if (i >= uCount) break;
          vec4 s = uShock[i];
          vec4 s2 = uShock2[i];
          vec2 d = px - s.xy;
          float r = length(d);
          float w = s2.x;
          float x = (r - s.z) / w;
          // a compressed shell: sharp outer edge, softer trailing side
          float shell = x > 0.0 ? exp(-x * x * 4.0) : exp(-x * x * 0.7);
          // the front is a hemisphere on the ground: below the ground line it is much weaker
          float below = smoothstep(s2.y - w, s2.y + w * 3.0, px.y) ;
          float k = shell * s.w * mix(0.25, 1.0, below);
          off += (d / max(r, 1.0)) * k * w * 0.6;
          lift += shell * s.w * 0.09 * below;   // Build D: the compressed shell catches a little more light
        }
        vec4 c = texture2D(tDiffuse, (px - off) / uRes);
        c.rgb *= 1.0 + lift;
        gl_FragColor = c;
      }`,
  });
  return pass;
}
