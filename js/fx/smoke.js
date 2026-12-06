// Smoke, dust and cloud puffs: one pooled, depth-sorted billboard system.
// Each puff is lit by the sun (fake sphere normal), lit orange by nearby fire (Build D), can glow with
// heat (blackbody), and fades with haze. Free puffs drift with wind, drag and buoyancy. "Held" puffs are
// positioned by their owner each frame (the mushroom cloud's vortex ring), then released to drift.
//
// Build D speed-up: the billow noise (5 noise calls per pixel before) is baked once into a 4x4 atlas of
// 16 puff shapes (bake(renderer)); a puff now costs one texture read per pixel. The depth sort uses packed
// numeric keys (native typed-array sort), and only the live part of each buffer is uploaded.
import * as THREE from 'three';
import { NOISE, BLACKBODY, FOG_PARS } from './glsl.js';

export const MAX_FIRES = 4;

export class SmokeSystem {
  constructor(world, capacity = 7000) {
    this.world = world;
    this.cap = capacity;
    const N = capacity;
    this.px = new Float32Array(N); this.py = new Float32Array(N); this.pz = new Float32Array(N);
    this.vx = new Float32Array(N); this.vy = new Float32Array(N); this.vz = new Float32Array(N);
    this.size = new Float32Array(N); this.grow = new Float32Array(N);
    this.age = new Float32Array(N); this.life = new Float32Array(N);
    this.alpha = new Float32Array(N); this.fadeIn = new Float32Array(N);
    this.rot = new Float32Array(N); this.rotV = new Float32Array(N);
    this.cr = new Float32Array(N); this.cg = new Float32Array(N); this.cb = new Float32Array(N);
    this.heat = new Float32Array(N); this.heatK = new Float32Array(N);
    this.drag = new Float32Array(N); this.buoy = new Float32Array(N);
    this.shade = new Float32Array(N); this.seed = new Float32Array(N);
    this.held = new Uint8Array(N); this.alive = new Uint8Array(N);
    this.free = [];
    for (let i = N - 1; i >= 0; i--) this.free.push(i);
    // sort keys: distance (1/64 m steps) * SHIFT + index, sorted natively
    this.SHIFT = 2 ** Math.ceil(Math.log2(Math.max(2, N)));
    this.keys = new Float64Array(N);

    const quad = new THREE.PlaneGeometry(1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute('position', quad.attributes.position);
    g.setAttribute('uv', quad.attributes.uv);
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aMisc = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4).setUsage(THREE.DynamicDrawUsage); // size, rot, heat, seed
    this.aShade = new THREE.InstancedBufferAttribute(new Float32Array(N), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iPos', this.aPos);
    g.setAttribute('iCol', this.aCol);
    g.setAttribute('iMisc', this.aMisc);
    g.setAttribute('iShade', this.aShade);
    g.instanceCount = 0;
    this.geo = g;

    const sh = world.shared;
    // fire light: up to MAX_FIRES hot sources (fireballs, fuel fires) light the smoke around them
    this.fires = Array.from({ length: MAX_FIRES }, () => new THREE.Vector4());
    this.fireCols = Array.from({ length: MAX_FIRES }, () => new THREE.Vector3());
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uFogColor: sh.uFogColor, uFogDensity: sh.uFogDensity,
        uSunDir: sh.uSunDir, uSunColor: sh.uSunColor, uAmbient: sh.uAmbient,
        uFlash: { value: new THREE.Color(0, 0, 0) },
        uAtlas: { value: null },
        uFire: { value: this.fires }, uFireC: { value: this.fireCols }, uFireN: { value: 0 },
      },
      vertexShader: /* glsl */`
        #include <common>
        #include <logdepthbuf_pars_vertex>
        attribute vec3 iPos; attribute vec4 iCol; attribute vec4 iMisc; attribute float iShade;
        varying vec2 vUv; varying vec4 vCol; varying float vHeat; varying float vShade;
        varying float vDist; varying vec3 vSunV; varying vec2 vTile; varying vec3 vFire; varying vec3 vFireV;
        uniform vec3 uSunDir;
        uniform vec4 uFire[${MAX_FIRES}]; uniform vec3 uFireC[${MAX_FIRES}]; uniform int uFireN;
        void main(){
          vUv = uv; vCol = iCol; vHeat = iMisc.z; vShade = iShade;
          float tile = mod(floor(iMisc.w * 7.0), 16.0);
          vTile = vec2(mod(tile, 4.0), floor(tile / 4.0)) * 0.25;
          vec4 mv = viewMatrix * vec4(iPos, 1.0);
          float c = cos(iMisc.y), s = sin(iMisc.y);
          vec2 q = vec2(c * position.x - s * position.y, s * position.x + c * position.y);
          mv.xy += q * iMisc.x;
          vDist = length(mv.xyz);
          vSunV = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
          // rotate the light into the puff's own frame so its shading spins with the texture
          vSunV.xy = vec2(c * vSunV.x + s * vSunV.y, -s * vSunV.x + c * vSunV.y);
          // fire light, per puff (cheap: in the vertex shader)
          vec3 fl = vec3(0.0), fd = vec3(0.0);
          for (int k = 0; k < ${MAX_FIRES}; k++) {
            if (k >= uFireN) break;
            vec3 d = uFire[k].xyz - iPos;
            float R = uFire[k].w, d2 = dot(d, d);
            float w = R * R / (d2 + R * R);
            fl += uFireC[k] * w;
            fd += d * inversesqrt(d2 + 1e-4) * w * (uFireC[k].r + uFireC[k].g);
          }
          vFire = fl;
          vFireV = (viewMatrix * vec4(fd, 0.0)).xyz;
          vFireV.xy = vec2(c * vFireV.x + s * vFireV.y, -s * vFireV.x + c * vFireV.y);
          gl_Position = projectionMatrix * mv;
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: /* glsl */`
        varying vec2 vUv; varying vec4 vCol; varying float vHeat; varying float vShade;
        varying float vDist; varying vec3 vSunV; varying vec2 vTile; varying vec3 vFire; varying vec3 vFireV;
        uniform vec3 uSunColor; uniform vec3 uAmbient; uniform vec3 uFlash;
        uniform sampler2D uAtlas;
        #include <common>
        #include <logdepthbuf_pars_fragment>
        ${BLACKBODY}
        ${FOG_PARS}
        void main(){
          #include <logdepthbuf_fragment>
          vec2 c = vUv * 2.0 - 1.0;
          float r = length(c);
          if (r > 1.0) discard;
          // the baked billow: r = density, g/b = the two noise fields
          vec4 tx = texture2D(uAtlas, vTile + 0.125 + (vUv - 0.5) * 0.23);
          float dens = tx.r;
          if (dens < 0.01) discard;
          float n = tx.g * 2.0 - 1.0, n2 = tx.b * 2.0 - 1.0;
          // fake sphere normal, bumped by the noise, lit by the sun
          vec3 nrm = normalize(vec3(c + vec2(n, n2) * 0.45, sqrt(max(0.0, 1.0 - r * r)) + 0.15));
          float lam = clamp(dot(nrm, vSunV) * 0.6 + 0.45, 0.0, 1.0);
          // thicker centres self-shadow, and the owner can darken undersides (vShade)
          float occl = 1.0 - vShade * 0.65;
          vec3 lit = vCol.rgb * (uAmbient * (0.55 + 0.45 * occl) + uSunColor * lam * occl * 1.05) + vCol.rgb * uFlash;
          // lit from the fire: the side facing it glows orange
          float fl2 = dot(vFireV, vFireV);
          float ff = fl2 > 1e-8 ? clamp(dot(nrm, vFireV * inversesqrt(fl2)) * 0.6 + 0.5, 0.0, 1.0) : 0.5;
          lit += (vCol.rgb + 0.05) * vFire * (0.3 + 0.7 * ff);
          // heat glow: hot gas inside the puff, hottest where it is densest
          vec3 glow = vec3(0.0);
          if (vHeat > 800.0) {
            float t = vHeat * (0.82 + 0.3 * (n * 0.5 + 0.5) * dens);
            glow = blackbody(t) * glowAmount(t) * (0.35 + 0.65 * dens);
          }
          vec3 col = lit + glow;
          col = applyHaze(col, vDist);
          float a = clamp(dens * vCol.a, 0.0, 1.0);
          gl_FragColor = vec4(col, a);
        }`,
      transparent: true,
      depthWrite: false,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    world.scene.add(this.mesh);
    this._w = new THREE.Vector3();
    this.count = 0;
  }

  // Bake the 16 puff shapes once (the same noise the shader used to run per pixel, per frame).
  bake(renderer) {
    const rt = new THREE.WebGLRenderTarget(512, 512, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    const mat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }`,
      fragmentShader: /* glsl */`
        varying vec2 vUv;
        ${NOISE}
        void main(){
          vec2 cell = floor(vUv * 4.0), lu = fract(vUv * 4.0);
          float tile = cell.x + cell.y * 4.0;
          vec2 c = (lu * 2.0 - 1.0) / 0.92;
          float r = length(c);
          vec3 sp = vec3(c * 1.6, tile * 7.31 + 3.7);
          float n = fbm3(sp);
          float n2 = snoise(sp * 3.1 + 11.0);
          float dens = smoothstep(1.0, 0.25, r + n * 0.38 + n2 * 0.08) * (0.75 + 0.35 * n);
          if (r > 1.0) dens = 0.0;
          gl_FragColor = vec4(clamp(dens, 0.0, 1.0), n * 0.5 + 0.5, n2 * 0.5 + 0.5, 1.0);
        }`,
      depthTest: false, depthWrite: false,
    });
    const sc = new THREE.Scene();
    const q = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    q.frustumCulled = false;
    sc.add(q);
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(rt);
    renderer.render(sc, new THREE.Camera());
    renderer.setRenderTarget(prev);
    mat.dispose(); q.geometry.dispose();
    this.mat.uniforms.uAtlas.value = rt.texture;
    this.atlas = rt;
  }

  // fires: [{ x, y, z, R, r, g, b }] (the hottest first); only MAX_FIRES are used
  setFires(list) {
    const n = Math.min(MAX_FIRES, list.length);
    for (let k = 0; k < n; k++) {
      const f = list[k];
      this.fires[k].set(f.x, f.y, f.z, Math.max(0.1, f.R));
      this.fireCols[k].set(f.r, f.g, f.b);
    }
    this.mat.uniforms.uFireN.value = n;
  }

  // Spawn a puff. o: { x,y,z, vx,vy,vz, size, grow, life, alpha, r,g,b, heat, heatK, drag, buoy, shade, held, fadeIn }
  spawn(o) {
    if (!this.free.length) return -1;
    const i = this.free.pop();
    this.alive[i] = 1;
    this.px[i] = o.x; this.py[i] = o.y; this.pz[i] = o.z;
    this.vx[i] = o.vx || 0; this.vy[i] = o.vy || 0; this.vz[i] = o.vz || 0;
    this.size[i] = o.size; this.grow[i] = o.grow || 0;
    this.age[i] = 0; this.life[i] = o.life;
    this.alpha[i] = o.alpha ?? 0.8; this.fadeIn[i] = o.fadeIn ?? Math.min(0.25, o.life * 0.1);
    this.rot[i] = Math.random() * 6.283; this.rotV[i] = (Math.random() - 0.5) * (o.spin ?? 0.3);
    this.cr[i] = o.r; this.cg[i] = o.g; this.cb[i] = o.b;
    this.heat[i] = o.heat || 0; this.heatK[i] = o.heatK || 1;
    this.drag[i] = o.drag ?? 0.6; this.buoy[i] = o.buoy || 0;
    this.shade[i] = o.shade || 0; this.seed[i] = Math.random() * 100;
    this.held[i] = o.held ? 1 : 0;
    this.count++;
    return i;
  }
  kill(i) { if (this.alive[i]) { this.alive[i] = 0; this.free.push(i); this.count--; } }
  clear() { for (let i = 0; i < this.cap; i++) this.kill(i); }

  update(dt, camera) {
    const w = this._w, windAt = this.world.windAt;
    let n = 0;
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    const keys = this.keys, SH = this.SHIFT;
    for (let i = 0; i < this.cap; i++) {
      if (!this.alive[i]) continue;
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) { this.kill(i); continue; }
      if (!this.held[i]) {
        windAt(this.py[i], w);
        const k = Math.exp(-this.drag[i] * dt);
        this.vx[i] = w.x + (this.vx[i] - w.x) * k;
        this.vz[i] = w.z + (this.vz[i] - w.z) * k;
        this.vy[i] = this.vy[i] * k + this.buoy[i] * dt;
        this.px[i] += this.vx[i] * dt; this.py[i] += this.vy[i] * dt; this.pz[i] += this.vz[i] * dt;
        if (this.py[i] < this.size[i] * 0.3) { this.py[i] = this.size[i] * 0.3; if (this.vy[i] < 0) this.vy[i] = 0; }
      }
      this.size[i] += this.grow[i] * dt;
      this.rot[i] += this.rotV[i] * dt;
      if (this.heat[i] > 0) this.heat[i] *= Math.exp(-this.heatK[i] * dt);
      const dx = this.px[i] - cx, dy = this.py[i] - cy, dz = this.pz[i] - cz;
      keys[n++] = Math.floor(Math.sqrt(dx * dx + dy * dy + dz * dz) * 64) * SH + i;
    }
    // back to front: sort near-to-far, then write from the far end
    const ks = keys.subarray(0, n);
    ks.sort();
    const P = this.aPos.array, C = this.aCol.array, M = this.aMisc.array, S = this.aShade.array;
    for (let j = 0; j < n; j++) {
      const key = ks[n - 1 - j];
      const i = key - Math.floor(key / SH) * SH;
      const t = this.age[i], L = this.life[i];
      let a = this.alpha[i];
      if (t < this.fadeIn[i]) a *= t / this.fadeIn[i];
      const fo = L * 0.45;
      if (t > L - fo) a *= (L - t) / fo;
      P[j * 3] = this.px[i]; P[j * 3 + 1] = this.py[i]; P[j * 3 + 2] = this.pz[i];
      C[j * 4] = this.cr[i]; C[j * 4 + 1] = this.cg[i]; C[j * 4 + 2] = this.cb[i]; C[j * 4 + 3] = a;
      M[j * 4] = this.size[i]; M[j * 4 + 1] = this.rot[i]; M[j * 4 + 2] = this.heat[i]; M[j * 4 + 3] = this.seed[i];
      S[j] = this.shade[i];
    }
    this.geo.instanceCount = n;
    upload(this.aPos, n * 3); upload(this.aCol, n * 4); upload(this.aMisc, n * 4); upload(this.aShade, n);
  }
}

// upload only the first `count` floats of a dynamic buffer
export function upload(attr, count) {
  if (count <= 0) return;   // nothing drawn: no upload at all (an empty range would upload everything)
  if (attr.addUpdateRange) { attr.clearUpdateRanges(); attr.addUpdateRange(0, count); }
  else if (attr.updateRange) { attr.updateRange.offset = 0; attr.updateRange.count = count; }
  attr.needsUpdate = true;
}
