// Blast effects in the mine: a hot flash, a burst of rock chips, and rock dust that billows out, hangs in the air
// and rolls slowly down the tunnel (it is lit by the lamps, and thick dust closes in the fog around you).
import * as THREE from 'three';
import { TH } from './grid.js';

function softTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  // a little lumpiness
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.12})`; g.beginPath(); g.arc(Math.random() * 64, Math.random() * 64, 3 + Math.random() * 6, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c);
  return t;
}

class Cloud {
  // a Points cloud with per-particle size, alpha and colour, drawn with a soft texture
  constructor(scene, max, blending, tex) {
    this.max = max;
    this.n = 0;
    this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3);
    this.age = new Float32Array(max); this.life = new Float32Array(max);
    this.s0 = new Float32Array(max); this.s1 = new Float32Array(max);
    this.a0 = new Float32Array(max);
    this.col = new Float32Array(max * 3);
    const g = new THREE.BufferGeometry();
    this.posA = new THREE.BufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.sizeA = new THREE.BufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    this.alphaA = new THREE.BufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    this.colA = new THREE.BufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.posA); g.setAttribute('aSize', this.sizeA); g.setAttribute('aAlpha', this.alphaA); g.setAttribute('aCol', this.colA);
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending,
      uniforms: { uTex: { value: tex }, uScale: { value: 600 } },
      vertexShader: `attribute float aSize; attribute float aAlpha; attribute vec3 aCol; varying float vA; varying vec3 vC;
        uniform float uScale;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
          gl_PointSize = aSize * uScale / max(0.3, -mv.z); vA = aAlpha * smoothstep(0.15, 0.9, -mv.z); vC = aCol; }`,
      fragmentShader: `uniform sampler2D uTex; varying float vA; varying vec3 vC;
        void main(){ vec4 t = texture2D(uTex, gl_PointCoord); gl_FragColor = vec4(vC, t.a * vA); if (gl_FragColor.a < 0.004) discard; }`,
    });
    this.obj = new THREE.Points(g, this.mat);
    this.obj.frustumCulled = false;
    this.obj.renderOrder = 5;
    scene.add(this.obj);
  }
  spawn(x, y, z, vx, vy, vz, life, s0, s1, a0, r, g, b) {
    let i = this.n < this.max ? this.n++ : Math.floor(Math.random() * this.max);
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z;
    this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz;
    this.age[i] = 0; this.life[i] = life; this.s0[i] = s0; this.s1[i] = s1; this.a0[i] = a0;
    this.col[i * 3] = r; this.col[i * 3 + 1] = g; this.col[i * 3 + 2] = b;
  }
  kill(i) {
    const j = --this.n;
    if (i === j) return;
    for (const [arr, w] of [[this.p, 3], [this.v, 3], [this.col, 3], [this.age, 1], [this.life, 1], [this.s0, 1], [this.s1, 1], [this.a0, 1]]) for (let c = 0; c < w; c++) arr[i * w + c] = arr[j * w + c];
  }
}

export class MineFX {
  constructor(scene, grid) {
    this.grid = grid;
    const tex = softTex();
    this.dust = new Cloud(scene, 2600, THREE.NormalBlending, tex);
    this.fire = new Cloud(scene, 400, THREE.AdditiveBlending, tex);
    this.chips = new Cloud(scene, 1600, THREE.NormalBlending, tex);
    this.embers = new Cloud(scene, 500, THREE.AdditiveBlending, tex);   // hot bits that fly, fall and fade
    this.flash = new THREE.PointLight(0xffc070, 0, 22, 1.4);
    scene.add(this.flash);
    this.flashT = 0;
    this.light = 1;          // how lit the dust looks (set from the lamps around the camera)
    this.nearDust = 0;       // dust density at the camera, for the fog
    this.detail = 1;         // 1 = full, 0.5 = light (a picture setting: fewer, bigger particles)
  }

  // one charge goes off at p (Vector3), n: the face it was set in (Vector3), power 1 = a plain stick
  blast(p, n, power = 1, dust = 1) {
    const out = n.clone();
    this.flash.position.copy(p).addScaledVector(out, 0.5);
    this.flash.intensity = 90 * Math.min(2.5, power);
    this.flashT = 0.22;
    const D = this.detail, big = D < 1 ? 1.3 : 1;
    // fireball: short, small, hot
    for (let i = 0; i < 40 * D; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(2 + Math.random() * 5).addScaledVector(out, 3);
      this.fire.spawn(p.x, p.y, p.z, v.x, v.y, v.z, 0.12 + Math.random() * 0.15, 0.3, 1.2 + power * 0.4, 0.9, 1.0, 0.62 + Math.random() * 0.2, 0.3);
    }
    // embers: hot bits thrown out of the hole; they arc, bounce and go dark
    for (let i = 0; i < (36 + power * 10) * D; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.2, Math.random() - 0.5).normalize().multiplyScalar(3 + Math.random() * 7).addScaledVector(out, 4);
      this.embers.spawn(p.x, p.y, p.z, v.x, v.y, v.z, 0.5 + Math.random() * 0.9, 0.06, 0.03, 0.9, 1.0, 0.55 + Math.random() * 0.25, 0.18);
    }
    // the shock along the floor: a ring of dust thrown flat out from under the blast
    const ring = Math.round(40 * D);
    for (let i = 0; i < ring; i++) {
      const a = (i / ring) * Math.PI * 2, sp = 5 + Math.random() * 4;
      const tone = 0.5 + Math.random() * 0.15;
      this.dust.spawn(p.x, 0.25 + Math.random() * 0.2, p.z, Math.cos(a) * sp, 0.2, Math.sin(a) * sp, 3 + Math.random() * 3, 0.4 * big, (1.6 + Math.random()) * big, 0.3, tone, tone * 0.93, tone * 0.84);
    }
    // chips: fast, dark, they fall
    for (let i = 0; i < 230 * D; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize().multiplyScalar(4 + Math.random() * 12).addScaledVector(out, 5);
      const c = 0.18 + Math.random() * 0.15;
      this.chips.spawn(p.x, p.y, p.z, v.x, v.y, v.z, 0.7 + Math.random() * 0.9, 0.035, 0.03, 1, c, c * 0.92, c * 0.85);
    }
    // dust: the main event. A thick core, then billows that push out along the open tunnel and hang
    const N = Math.round(260 * D * Math.min(2.4, (0.7 + power * 0.4) * dust));
    for (let i = 0; i < N; i++) {
      const sp = Math.random() < 0.6 ? 1 + Math.random() * 3 : 3 + Math.random() * 6;
      const v = new THREE.Vector3(Math.random() - 0.5, (Math.random() - 0.4) * 0.6, Math.random() - 0.5).normalize().multiplyScalar(sp).addScaledVector(out, 1.5 + Math.random() * 2.5);
      const tone = 0.55 + Math.random() * 0.2;
      this.dust.spawn(p.x + (Math.random() - 0.5) * 0.4, p.y + (Math.random() - 0.5) * 0.4, p.z + (Math.random() - 0.5) * 0.4, v.x, v.y, v.z,
        14 + Math.random() * 16, (0.5 + Math.random() * 0.6) * big, (2.2 + Math.random() * 2.0) * big, 0.34 + Math.random() * 0.2, tone, tone * 0.93, tone * 0.84);
    }
  }

  // a small puff (the pick, a rock landing)
  puff(p, n = 6, s = 0.3) {
    for (let i = 0; i < n; i++) {
      const t = 0.5 + Math.random() * 0.15;
      this.dust.spawn(p.x, p.y, p.z, (Math.random() - 0.5) * 0.8, Math.random() * 0.4, (Math.random() - 0.5) * 0.8, 1.6 + Math.random(), s * 0.5, s * 2, 0.35, t, t * 0.93, t * 0.85);
    }
  }
  sparks(p, n = 8) {
    for (let i = 0; i < n; i++) this.fire.spawn(p.x, p.y, p.z, (Math.random() - 0.5) * 4, Math.random() * 3, (Math.random() - 0.5) * 4, 0.15 + Math.random() * 0.15, 0.04, 0.02, 1, 1, 0.75, 0.35);
  }
  // the current running along a wire: a hot white head and a few sparks that spit off and fall
  trail(p) {
    this.fire.spawn(p.x, p.y + 0.02, p.z, 0, 0.1, 0, 0.12, 0.09, 0.02, 1, 1, 0.92, 0.7);
    for (let i = 0; i < 2; i++) this.embers.spawn(p.x, p.y + 0.02, p.z, (Math.random() - 0.5) * 1.6, 0.6 + Math.random() * 1.4, (Math.random() - 0.5) * 1.6, 0.2 + Math.random() * 0.25, 0.025, 0.01, 0.9, 1, 0.7, 0.3);
  }

  update(dt, eye) {
    const G = this.grid;
    // flash
    if (this.flashT > 0) { this.flashT -= dt; this.flash.intensity *= Math.pow(0.0005, dt); if (this.flashT <= 0) this.flash.intensity = 0; }
    // dust
    let near = 0;
    const d = this.dust;
    for (let i = d.n - 1; i >= 0; i--) {
      d.age[i] += dt;
      if (d.age[i] >= d.life[i]) { d.kill(i); continue; }
      const k3 = i * 3;
      const drag = Math.pow(0.18, dt);
      d.v[k3] *= drag; d.v[k3 + 1] *= drag; d.v[k3 + 2] *= drag;
      // a slow churn, settling a little, and a draught toward the mouth
      const t = d.age[i];
      d.v[k3] += Math.sin(t * 0.7 + i) * 0.06 * dt; d.v[k3 + 2] += (Math.cos(t * 0.6 + i * 1.3) * 0.06 + 0.035) * dt;
      d.v[k3 + 1] += (t > 4 ? -0.012 : 0.02) * dt;
      let x = d.p[k3] + d.v[k3] * dt, y = d.p[k3 + 1] + d.v[k3 + 1] * dt, z = d.p[k3 + 2] + d.v[k3 + 2] * dt;
      if (G.solidAt(x, d.p[k3 + 2])) { x = d.p[k3]; d.v[k3] *= -0.3; }
      if (G.solidAt(x, z)) { z = d.p[k3 + 2]; d.v[k3 + 2] *= -0.3; }
      if (y > TH - 0.3) { y = TH - 0.3; d.v[k3 + 1] *= -0.2; }
      if (y < 0.15) { y = 0.15; d.v[k3 + 1] = Math.abs(d.v[k3 + 1]) * 0.2; }
      d.p[k3] = x; d.p[k3 + 1] = y; d.p[k3 + 2] = z;
      const dd = (x - eye.x) ** 2 + (y - eye.y) ** 2 + (z - eye.z) ** 2;
      const fade = Math.min(1, t / 0.4) * Math.min(1, (d.life[i] - t) / 5);
      if (dd < 9) near += fade * 0.012 * (1 - dd / 9);
    }
    this.nearDust += (Math.min(1, near) - this.nearDust) * Math.min(1, dt * 2);
    this.write(d, (i, t, f) => Math.min(1, t / 0.4) * Math.min(1, (d.life[i] - t) / 5) * d.a0[i], this.light);
    // fire
    const fr = this.fire;
    for (let i = fr.n - 1; i >= 0; i--) {
      fr.age[i] += dt;
      if (fr.age[i] >= fr.life[i]) { fr.kill(i); continue; }
      const k3 = i * 3, drag = Math.pow(0.02, dt);
      for (let c = 0; c < 3; c++) { fr.v[k3 + c] *= drag; fr.p[k3 + c] += fr.v[k3 + c] * dt; }
    }
    this.write(fr, (i, t, f) => fr.a0[i] * (1 - f), 1);
    // chips
    const ch = this.chips;
    for (let i = ch.n - 1; i >= 0; i--) {
      ch.age[i] += dt;
      if (ch.age[i] >= ch.life[i]) { ch.kill(i); continue; }
      const k3 = i * 3;
      ch.v[k3 + 1] -= 9.8 * dt;
      let x = ch.p[k3] + ch.v[k3] * dt, y = ch.p[k3 + 1] + ch.v[k3 + 1] * dt, z = ch.p[k3 + 2] + ch.v[k3 + 2] * dt;
      if (G.solidAt(x, z)) { x = ch.p[k3]; z = ch.p[k3 + 2]; ch.v[k3] *= -0.4; ch.v[k3 + 2] *= -0.4; }
      if (y < 0.02) { y = 0.02; ch.v[k3 + 1] *= -0.3; ch.v[k3] *= 0.5; ch.v[k3 + 2] *= 0.5; }
      if (y > TH - 0.05) { y = TH - 0.05; ch.v[k3 + 1] = -Math.abs(ch.v[k3 + 1]) * 0.3; }
      ch.p[k3] = x; ch.p[k3 + 1] = y; ch.p[k3 + 2] = z;
    }
    this.write(ch, () => 1, this.light);
    // embers: like chips, but glowing, and they fade as they cool
    const em = this.embers;
    for (let i = em.n - 1; i >= 0; i--) {
      em.age[i] += dt;
      if (em.age[i] >= em.life[i]) { em.kill(i); continue; }
      const k3 = i * 3;
      em.v[k3 + 1] -= 9.8 * dt;
      let x = em.p[k3] + em.v[k3] * dt, y = em.p[k3 + 1] + em.v[k3 + 1] * dt, z = em.p[k3 + 2] + em.v[k3 + 2] * dt;
      if (G.solidAt(x, z)) { x = em.p[k3]; z = em.p[k3 + 2]; em.v[k3] *= -0.4; em.v[k3 + 2] *= -0.4; }
      if (y < 0.02) { y = 0.02; em.v[k3 + 1] *= -0.35; em.v[k3] *= 0.6; em.v[k3 + 2] *= 0.6; }
      if (y > TH - 0.05) { y = TH - 0.05; em.v[k3 + 1] = -Math.abs(em.v[k3 + 1]) * 0.3; }
      em.p[k3] = x; em.p[k3 + 1] = y; em.p[k3 + 2] = z;
    }
    this.write(em, (i, t, f) => em.a0[i] * (1 - f * f), 1);
  }

  write(c, alphaOf, light) {
    const P = c.posA.array, Sz = c.sizeA.array, Al = c.alphaA.array, Co = c.colA.array;
    for (let i = 0; i < c.n; i++) {
      const t = c.age[i], f = t / c.life[i];
      P[i * 3] = c.p[i * 3]; P[i * 3 + 1] = c.p[i * 3 + 1]; P[i * 3 + 2] = c.p[i * 3 + 2];
      Sz[i] = c.s0[i] + (c.s1[i] - c.s0[i]) * Math.min(1, Math.sqrt(f * 2.2));
      Al[i] = alphaOf(i, t, f);
      const fl = this.flashT > 0 ? Math.min(3, this.flash.intensity / 40) : 0;
      Co[i * 3] = c.col[i * 3] * (light + fl); Co[i * 3 + 1] = c.col[i * 3 + 1] * (light + fl * 0.8); Co[i * 3 + 2] = c.col[i * 3 + 2] * (light + fl * 0.6);
    }
    c.obj.geometry.setDrawRange(0, c.n);
    c.posA.needsUpdate = c.sizeA.needsUpdate = c.alphaA.needsUpdate = c.colA.needsUpdate = true;
  }
}
