// Smoke, dust and cloud puffs: one pooled, depth-sorted billboard system.
// Each puff is lit by the sun (fake sphere normal), can glow with heat (blackbody), and fades with haze.
// Free puffs drift with wind, drag and buoyancy. "Held" puffs are positioned by their owner each frame
// (the mushroom cloud's vortex ring), then released to drift.
import * as THREE from 'three';
import { NOISE, BLACKBODY, FOG_PARS } from './glsl.js';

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
    this.order = new Uint32Array(N);
    this.depth = new Float32Array(N);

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
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uFogColor: sh.uFogColor, uFogDensity: sh.uFogDensity,
        uSunDir: sh.uSunDir, uSunColor: sh.uSunColor, uAmbient: sh.uAmbient,
        uFlash: { value: new THREE.Color(0, 0, 0) },
      },
      vertexShader: /* glsl */`
        #include <common>
        #include <logdepthbuf_pars_vertex>
        attribute vec3 iPos; attribute vec4 iCol; attribute vec4 iMisc; attribute float iShade;
        varying vec2 vUv; varying vec4 vCol; varying float vHeat; varying float vSeed; varying float vShade;
        varying float vDist; varying vec3 vSunV;
        uniform vec3 uSunDir;
        void main(){
          vUv = uv; vCol = iCol; vHeat = iMisc.z; vSeed = iMisc.w; vShade = iShade;
          vec4 mv = viewMatrix * vec4(iPos, 1.0);
          float c = cos(iMisc.y), s = sin(iMisc.y);
          vec2 q = vec2(c * position.x - s * position.y, s * position.x + c * position.y);
          mv.xy += q * iMisc.x;
          vDist = length(mv.xyz);
          vSunV = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
          // rotate the light into the puff's own frame so its shading spins with the texture
          vSunV.xy = vec2(c * vSunV.x + s * vSunV.y, -s * vSunV.x + c * vSunV.y);
          gl_Position = projectionMatrix * mv;
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: /* glsl */`
        varying vec2 vUv; varying vec4 vCol; varying float vHeat; varying float vSeed; varying float vShade;
        varying float vDist; varying vec3 vSunV;
        uniform vec3 uSunColor; uniform vec3 uAmbient; uniform vec3 uFlash;
        #include <common>
        #include <logdepthbuf_pars_fragment>
        ${NOISE}
        ${BLACKBODY}
        ${FOG_PARS}
        void main(){
          #include <logdepthbuf_fragment>
          vec2 c = vUv * 2.0 - 1.0;
          float r = length(c);
          if (r > 1.0) discard;
          vec3 sp = vec3(c * 1.6, vSeed * 7.31);
          float n = fbm3(sp);
          float n2 = snoise(sp * 3.1 + 11.0);
          // billowy edge: the noise eats into the disc
          float dens = smoothstep(1.0, 0.25, r + n * 0.38 + n2 * 0.08);
          dens *= 0.75 + 0.35 * n;
          if (dens < 0.01) discard;
          // fake sphere normal, bumped by the noise, lit by the sun
          vec3 nrm = normalize(vec3(c + vec2(n, n2) * 0.45, sqrt(max(0.0, 1.0 - r * r)) + 0.15));
          float lam = clamp(dot(nrm, vSunV) * 0.6 + 0.45, 0.0, 1.0);
          // thicker centres self-shadow, and the owner can darken undersides (vShade)
          float occl = 1.0 - vShade * 0.65;
          vec3 lit = vCol.rgb * (uAmbient * (0.55 + 0.45 * occl) + uSunColor * lam * occl * 1.05) + vCol.rgb * uFlash;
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
      this.depth[i] = dx * dx + dy * dy + dz * dz;
      this.order[n++] = i;
    }
    // back to front
    const ord = this.order.subarray(0, n), depth = this.depth;
    ord.sort((a, b) => depth[b] - depth[a]);
    const P = this.aPos.array, C = this.aCol.array, M = this.aMisc.array, S = this.aShade.array;
    for (let j = 0; j < n; j++) {
      const i = ord[j];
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
    this.aPos.needsUpdate = this.aCol.needsUpdate = this.aMisc.needsUpdate = this.aShade.needsUpdate = true;
  }
}
