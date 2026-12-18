// Particles: voxel debris + brass casings (instanced cubes), soft sprites for splashes, spray, smoke, fire,
// flashes; tracers; a pooled light for explosions and muzzle flashes.
import * as THREE from 'three';
import { G, rand } from './state.js';
import { waveHeightFast } from './ocean.js';
import { groundHeight } from './islands.js';

export const VOXEL = 0.2;

// shared "voxel" look: darkened edges on every cube, so blocks read as blocks
export function voxelMaterial(opts = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0.02, ...opts });
  m.onBeforeCompile = sh => {
    sh.vertexShader = 'varying vec3 vBox;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvBox = position * ' + (2 / VOXEL).toFixed(4) + ';');
    sh.fragmentShader = 'varying vec3 vBox;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      vec3 ab = abs(vBox);
      float e = smoothstep(0.72, 1.0, ab.x) + smoothstep(0.72, 1.0, ab.y) + smoothstep(0.72, 1.0, ab.z) - 1.0;
      diffuseColor.rgb *= 1.0 - clamp(e, 0.0, 1.0) * 0.32;`);
  };
  return m;
}

// ---------- instanced cubes (debris, casings) ----------
class CubePool {
  constructor(scene, max, mat) {
    this.max = max; this.p = [];
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(VOXEL, VOXEL, VOXEL), mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.castShadow = true;
    for (let i = 0; i < max; i++) this.mesh.setColorAt(i, new THREE.Color(1, 1, 1));
    scene.add(this.mesh);
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.s = new THREE.Vector3(); this.v = new THREE.Vector3();
  }
  spawn(o) { if (this.p.length >= this.max) this.p.shift(); o.age = 0; o.rx = rand(0, 6); o.ry = rand(0, 6); this.p.push(o); }
  update(dt) {
    let n = 0;
    for (let i = this.p.length - 1; i >= 0; i--) {
      const o = this.p[i];
      o.age += dt;
      if (o.age >= o.life) { this.p.splice(i, 1); continue; }
      o.vy -= (o.g ?? 9.8) * dt;
      const dr = Math.exp(-(o.drag ?? 0.2) * dt);
      o.vx *= dr; o.vy *= dr; o.vz *= dr;
      o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt;
      if (o.floor != null && o.y < o.floor) { o.y = o.floor; o.vy *= -0.3; o.vx *= 0.5; o.vz *= 0.5; o.spin *= 0.5; }
      const sea = waveHeightFast(o.x, o.z);
      if (o.y < sea) {
        if (!o.wet) { o.wet = true; if (Math.random() < 0.4) FX.splash(o.x, sea, o.z, 0.3); }
        o.vy = Math.max(o.vy, -1.2) * 0.9; o.vx *= 0.9; o.vz *= 0.9; o.g = o.float ? -2 : 1.2;
        if (o.float && o.y > sea - 0.1) { o.y = sea - 0.1; o.vy = 0; }
      }
      const k = o.age / o.life;
      const sc = o.size * (k > 0.8 ? (1 - k) / 0.2 : 1);
      o.rx += o.spin * dt; o.ry += o.spin * dt * 0.7;
      this.q.setFromEuler(this.e.set(o.rx, o.ry, 0));
      this.m.compose(this.v.set(o.x, o.y, o.z), this.q, this.s.set(sc, sc, sc));
      this.mesh.setMatrixAt(n, this.m);
      this.mesh.setColorAt(n, o.color);
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

// ---------- gibs: small voxel debris (v0.6.13) ----------
// Chips, splinters, plates and glass shards from broken blocks. A piece flies, then either lands on the deck of
// the ship it came off and rides along with it (and fades after a while), or hits the sea: wood floats and
// drifts, steel and glass sink. Some burn. One InstancedMesh; a non-uniform scale makes the splinters and plates.
// Budget: at most `cap()` pieces alive and `budget` new ones a frame (both follow the Particles setting).
const GIB_MAX = 3000, GVS = VOXEL;
const STEEL = 0, WOOD = 1, GLASS = 2;
const AIR = 0, DECK = 1, FLOAT = 2, SINK = 3, REST = 4;     // REST: lying on an island (map debris, Part 9b)
const gm = new THREE.Matrix4(), gq = new THREE.Quaternion(), ge = new THREE.Euler(), gs = new THREE.Vector3(), gv = new THREE.Vector3(), gl = new THREE.Vector3(), CHAR = new THREE.Color('#1c1612');
class GibPool {
  constructor(scene) {
    this.p = []; this.budget = 300; this.burning = 0;
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(GVS, GVS, GVS), voxelMaterial(), GIB_MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.castShadow = true;
    for (let i = 0; i < GIB_MAX; i++) this.mesh.setColorAt(i, new THREE.Color(1, 1, 1));
    scene.add(this.mesh);
  }
  cap() { return Math.min(GIB_MAX, Math.round(2000 * (G.gibScale ?? 1))); }
  room() { return this.budget > 0; }
  spawn(o) {
    if (this.budget <= 0) return false;
    this.budget--;
    if (this.p.length >= this.cap()) { const i = (Math.random() * this.p.length) | 0; this.p[i] = this.p[this.p.length - 1]; this.p.pop(); }
    o.age = 0; o.st = AIR; o.chk = 0; o.ph = Math.random() * 6;
    this.p.push(o);
    return true;
  }
  clear() { this.p.length = 0; this.mesh.count = 0; }
  // a piece that was riding a deck goes back to flying (its block was shot away, or the ship is gone)
  loose(o, s) {
    o.st = AIR;
    if (s && !s.gone) { s.velocity(gv); o.vx = gv.x; o.vy = gv.y; o.vz = gv.z; } else { o.vx = o.vy = o.vz = 0; }
    o.wx = rand(-3, 3); o.wz = rand(-3, 3);
  }
  update(dt) {
    const sc = G.gibScale ?? 1;
    this.budget = Math.round(300 * sc);
    let n = 0, burning = 0;
    const p = this.p;
    for (let i = p.length - 1; i >= 0; i--) {
      const o = p[i];
      o.age += dt;
      if (o.age >= o.life) { p[i] = p[p.length - 1]; p.pop(); continue; }
      let deckM = null;
      if (o.st === DECK) {
        const s = o.ship;
        if (!s || s.gone || s.sunk || s.brk?.done) this.loose(o, null);
        else {
          gv.set(o.lx, o.ly, o.lz).applyMatrix4(s.group.matrixWorld);
          o.x = gv.x; o.y = gv.y; o.z = gv.z;
          o.chk -= dt;
          if (o.chk <= 0) {           // still something under it?
            o.chk = 0.3;
            if (!s.solidAt(o.lx, o.ly - o.sy * GVS * 0.5 - 0.06, o.lz)) this.loose(o, s);
          }
          // (in a hold below the waterline it stays put; only a ship going down washes it off)
          if (o.st === DECK && s.sinking && o.y < waveHeightFast(o.x, o.z)) { o.st = o.kind === WOOD ? FLOAT : SINK; o.vx = o.vy = o.vz = 0; }
          if (o.st === DECK) deckM = s.group.matrixWorld;
        }
      }
      if (o.st === AIR) {
        o.vy -= 9.8 * dt;
        const dr = Math.exp(-0.25 * dt);
        o.vx *= dr; o.vy *= dr; o.vz *= dr;
        o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt;
        o.rx += o.wx * dt; o.ry += o.wy * dt; o.rz += o.wz * dt;
        const s = o.ship;
        let inHull = false;
        if (s && !s.gone && !s.sunk && !s.brk?.done) {
          gl.set(o.x, o.y, o.z).applyMatrix4(s.inv);
          inHull = !s.sinking && s.insideHull(gl);       // inside a hull the sea doesn't count: it falls to the floor
          if (s.inBox(gl, 0.2)) {
            const [ci, cj, ck] = s.cellOf(gl.x, gl.y, gl.z);
            if (s.get(ci, cj, ck)) {
              if (o.vy <= 0.5 && !s.get(ci, cj + 1, ck)) {
                // landed: it lies flat on the block and rides with the ship from now on
                o.st = DECK; o.lx = gl.x; o.ly = (cj + 1) * GVS + o.sy * GVS * 0.5; o.lz = gl.z; o.chk = 0.3;
                o.lq = new THREE.Quaternion().setFromEuler(ge.set(rand(-0.08, 0.08), rand(0, 6.28), rand(-0.08, 0.08)));
                o.life = Math.min(o.life, o.age + rand(7, 13));
                deckM = s.group.matrixWorld;
              } else {                 // hit a wall: bounce back off it
                o.x -= o.vx * dt * 1.5; o.z -= o.vz * dt * 1.5; o.y -= o.vy * dt;
                o.vx *= -0.3; o.vz *= -0.3; o.vy *= 0.3;
              }
            }
          }
        }
        // map debris (land: true) comes to rest on the island and is gone a few seconds later
        if (o.st === AIR && o.land && o.vy < 0) {
          const gh = groundHeight(o.x, o.z, o.y + 0.5), half = o.sy * GVS * 0.5;
          if (gh > -0.3 && o.y - half < gh) { o.st = REST; o.y = gh + half; o.vx = o.vy = o.vz = 0; o.rx = rand(-0.1, 0.1); o.rz = rand(-0.1, 0.1); o.life = Math.min(o.life, o.age + rand(3, 6)); }
        }
        if (o.st === AIR && !inHull) {
          const sea = waveHeightFast(o.x, o.z);
          if (o.y < sea) {
            if (o.big || Math.random() < 0.12) FX.splash(o.x, sea, o.z, o.big ? 0.45 : 0.15);
            if (o.kind === WOOD || o.float) { o.st = FLOAT; o.life = Math.max(o.life, o.age + (o.floatLife ?? rand(12, 22))); }
            else { o.st = SINK; o.life = Math.min(o.life, o.age + rand(4, 7)); }
            if (o.burn > 0 && o.st === SINK) { o.burn = 0; FX.steam(o.x, sea + 0.1, o.z); }
            o.vx *= 0.3; o.vz *= 0.3; o.vy = o.st === SINK ? Math.max(o.vy * 0.2, -1) : 0;
          }
        }
      }
      if (o.st === FLOAT) {
        const sea = waveHeightFast(o.x, o.z), left = o.life - o.age;
        // bobbing on the waves; in its last 3 s it slowly goes under instead of popping out of existence
        const ty = sea - 0.02 - (left < 3 ? (3 - left) * 0.25 : 0);
        o.y += (ty - o.y) * Math.min(1, dt * 6);
        const dr = Math.exp(-0.6 * dt);
        o.vx *= dr; o.vz *= dr;
        o.x += o.vx * dt; o.z += o.vz * dt;
        o.wx *= dr; o.wy *= dr; o.wz *= dr;
        o.ry += o.wy * dt;
        o.rx += (0.14 * Math.sin(G.t * 1.6 + o.ph) - o.rx) * Math.min(1, dt * 2);
        o.rz += (0.14 * Math.cos(G.t * 1.3 + o.ph) - o.rz) * Math.min(1, dt * 2);
      } else if (o.st === SINK) {
        o.vy += ((o.kind === GLASS ? -1.4 : -0.8) - o.vy) * Math.min(1, dt * 2);
        const dr = Math.exp(-2 * dt);
        o.vx *= dr; o.vz *= dr;
        o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt;
        o.rx += o.wx * dt * 0.3; o.ry += o.wy * dt * 0.3; o.rz += o.wz * dt * 0.3;
      }
      // burning pieces trail fire and smoke (and char as they go)
      if (o.burn > 0 && o.st !== SINK) {
        o.burn -= dt; burning++;
        if (burning < 60 * sc && Math.random() < dt * (o.st === AIR ? 16 : 7) * (G.fxScale ?? 1)) FX.fire(o.x, o.y + 0.05, o.z, 0.3 + o.sz * 0.15);
        if (Math.random() < dt * 2) FX.smoke(o.x, o.y + 0.1, o.z, 0.3, true);
        o.color.lerp(CHAR, Math.min(1, dt * 0.25));
      }
      // size: shrinks away at the end of its life (floating and sinking pieces go under instead)
      const left = o.life - o.age;
      const k = o.st === FLOAT || o.st === SINK ? 1 : left < 0.8 ? left / 0.8 : 1;
      gs.set(o.sx * k, o.sy * k, o.sz * k);
      if (deckM) { gm.compose(gv.set(o.lx, o.ly, o.lz), o.lq, gs); gm.premultiply(deckM); }
      else { gq.setFromEuler(ge.set(o.rx, o.ry, o.rz)); gm.compose(gv.set(o.x, o.y, o.z), gq, gs); }
      this.mesh.setMatrixAt(n, gm);
      this.mesh.setColorAt(n, o.color);
      n++;
    }
    this.burning = burning;
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
// piece shapes, in voxels (x, y, z): y is always the thin side, so a piece lies flat on a deck or the water
function gibShape(kind, size) {
  const r = Math.random();
  if (kind === WOOD) return r < 0.75 ? [rand(0.14, 0.32) * size, rand(0.1, 0.2) * size, rand(0.6, 1.6) * size]      // splinters
    : [rand(0.4, 0.8) * size, rand(0.15, 0.3) * size, rand(0.4, 0.8) * size];                                     // board ends
  if (kind === GLASS) return [rand(0.08, 0.26) * size, rand(0.04, 0.09) * size, rand(0.08, 0.26) * size];
  if (r < 0.55) return [rand(0.35, 0.85) * size, rand(0.1, 0.26) * size, rand(0.35, 0.85) * size];                 // bent plates
  return [rand(0.25, 0.6) * size, rand(0.25, 0.55) * size, rand(0.25, 0.6) * size];                                // chunks
}

// ---------- soft sprites ----------
const spriteVert = `
  attribute vec3 aColor; attribute float aAlpha, aSize;
  uniform float uScale;
  varying vec3 vColor; varying float vAlpha;
  void main() {
    vColor = aColor; vAlpha = aAlpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uScale / max(-mv.z, 0.1);
    gl_Position = projectionMatrix * mv;
  }`;
const spriteFrag = `
  varying vec3 vColor; varying float vAlpha;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float r = length(c) * 2.0;
    if (r > 1.0) discard;
    float a = (1.0 - r * r) * vAlpha;
    gl_FragColor = vec4(vColor, a);
    #include <colorspace_fragment>
  }`;
class SpritePool {
  constructor(scene, max, additive) {
    this.max = max; this.p = [];
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 3); this.al = new Float32Array(max); this.sz = new Float32Array(max);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.al, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.sz, 1).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    this.uniforms = { uScale: { value: 800 } };
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: spriteVert, fragmentShader: spriteFrag, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 6 : 5;
    scene.add(this.points);
  }
  spawn(o) { if ((G.fxScale ?? 1) < 1 && Math.random() > G.fxScale) return; if (this.p.length >= this.max) this.p.shift(); o.age = 0; this.p.push(o); }
  update(dt) {
    let n = 0;
    for (let i = this.p.length - 1; i >= 0; i--) {
      const o = this.p[i];
      o.age += dt;
      if (o.age >= o.life) { this.p.splice(i, 1); continue; }
      o.vy -= (o.g ?? 9.8) * dt;
      const dr = Math.exp(-(o.drag ?? 0) * dt);
      o.vx *= dr; o.vy *= dr; o.vz *= dr;
      o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt;
      if (o.die && o.y < waveHeightFast(o.x, o.z) - 0.1) { this.p.splice(i, 1); continue; }
      const k = o.age / o.life;
      this.pos[n * 3] = o.x; this.pos[n * 3 + 1] = o.y; this.pos[n * 3 + 2] = o.z;
      const c = o.c2 ? o.color.clone().lerp(o.c2, k) : o.color;
      this.col[n * 3] = c.r; this.col[n * 3 + 1] = c.g; this.col[n * 3 + 2] = c.b;
      this.al[n] = (o.alpha ?? 1) * (k < 0.1 ? k / 0.1 : 1 - Math.pow(k, o.fadePow ?? 1.5));
      this.sz[n] = o.size * (1 + k * (o.grow ?? 0));
      n++;
    }
    const g = this.points.geometry;
    g.setDrawRange(0, n);
    for (const a of ['position', 'aColor', 'aAlpha', 'aSize']) g.attributes[a].needsUpdate = true;
  }
}

// ---------- ribbon trails (v0.6.16): shell tracers, smoke trails, rocket exhaust ----------
// Every trail is a list of points that age and fade; each frame all trails of a pool are drawn as one mesh of
// camera-facing ribbons (one draw call per pool). A trail lives on after its shell is gone until it has faded.
const TR_MAX = 12000;          // vertices per pool (2 per point)
let clock = 0;
const tA = new THREE.Vector3(), tB = new THREE.Vector3(), tS = new THREE.Vector3(), tC = new THREE.Vector3();
function edgeTexture() {
  const n = 32, d = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { const u = (i + 0.5) / n * 2 - 1; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255; d[i * 4 + 3] = Math.round(255 * Math.pow(Math.max(0, 1 - u * u), 1.3)); }
  const t = new THREE.DataTexture(d, n, 1, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}
class TrailPool {
  constructor(scene, additive) {
    this.list = [];
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(TR_MAX * 3); this.col = new Float32Array(TR_MAX * 4);
    const uv = new Float32Array(TR_MAX * 2);
    for (let i = 0; i < TR_MAX; i++) { uv[i * 2] = i & 1; uv[i * 2 + 1] = 0.5; }
    this.idx = new Uint16Array(TR_MAX * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(new THREE.BufferAttribute(this.idx, 1).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
      map: edgeTexture(), vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, fog: !additive,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 6 : 5;
    scene.add(this.mesh);
  }
  update(cam) {
    let v = 0, ix = 0;
    const P = this.pos, Cl = this.col, I = this.idx;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const tr = this.list[i], pts = tr.p;
      while (pts.length && clock - pts[0].t > tr.life) pts.shift();
      const n = pts.length + (tr.dead ? 0 : 1);           // + the head (where the shell is now)
      if (tr.dead && pts.length < 2) { this.list.splice(i, 1); continue; }
      if (n < 2 || v + n * 2 > TR_MAX) continue;
      const at = k => k < pts.length ? pts[k] : tr.h;
      const start = v;
      for (let k = 0; k < n; k++) {
        const p = at(k), a = at(Math.max(0, k - 1)), b = at(Math.min(n - 1, k + 1));
        const age = clock - p.t, f = Math.min(1, age / tr.life);
        const y = p.y + age * tr.rise;
        tA.set(b.x - a.x, b.y - a.y, b.z - a.z);
        tC.set(cam.x - p.x, cam.y - y, cam.z - p.z);
        tS.crossVectors(tA, tC);
        const l = tS.length();
        if (l < 1e-6) tS.set(0, 1, 0); else tS.multiplyScalar(1 / l);
        const w = (tr.w + age * tr.grow) * 0.5;
        let al = tr.a * Math.pow(1 - f, tr.fade);
        if (k === 0) al = 0;                                 // the tail end fades out
        for (const sgn of [-1, 1]) {
          P[v * 3] = p.x + tS.x * w * sgn; P[v * 3 + 1] = y + tS.y * w * sgn; P[v * 3 + 2] = p.z + tS.z * w * sgn;
          Cl[v * 4] = tr.c[0]; Cl[v * 4 + 1] = tr.c[1]; Cl[v * 4 + 2] = tr.c[2]; Cl[v * 4 + 3] = al;
          v++;
        }
      }
      for (let k = 0; k < n - 1; k++) {
        const q = start + k * 2;
        I[ix++] = q; I[ix++] = q + 1; I[ix++] = q + 2;
        I[ix++] = q + 1; I[ix++] = q + 3; I[ix++] = q + 2;
      }
    }
    const g = this.mesh.geometry;
    g.setDrawRange(0, ix);
    if (!ix && !this.was) return;
    this.was = ix > 0;
    // only the used part is uploaded
    for (const [a, c] of [[g.attributes.position, v * 3], [g.attributes.color, v * 4], [g.index, ix]]) {
      if (a.clearUpdateRanges) { a.clearUpdateRanges(); a.addUpdateRange(0, Math.max(1, c)); }
      a.needsUpdate = true;
    }
  }
}
// trail looks: w = width, grow = width per second, life = how long a point lasts, a = alpha, fade = fade curve,
// rise = smoke drifting up m/s, c = colour, minD = a new point every minD metres, max = most points, glow = additive
const TRAILS = {
  tracer: { glow: true, w: 0.16, grow: 0, life: 0.13, a: 1, fade: 1.2, rise: 0, c: [1, 0.62, 0.25], minD: 0.5, max: 20 },
  tracerBig: { glow: true, w: 0.24, grow: 0, life: 0.16, a: 1, fade: 1.2, rise: 0, c: [1, 0.66, 0.3], minD: 0.6, max: 24 },
  tracerAc: { glow: true, w: 0.08, grow: 0, life: 0.1, a: 1, fade: 1, rise: 0, c: [1, 0.85, 0.45], minD: 0.6, max: 16 },
  fuse: { glow: true, w: 0.07, grow: 0, life: 0.09, a: 0.7, fade: 1, rise: 0, c: [1, 0.55, 0.2], minD: 0.4, max: 12 },
  shellSmoke: { w: 0.12, grow: 0.9, life: 1.3, a: 0.32, fade: 1.4, rise: 0.35, c: [0.82, 0.81, 0.79], minD: 1.4, max: 60 },
  shellSmokeBig: { w: 0.2, grow: 1.2, life: 1.9, a: 0.36, fade: 1.4, rise: 0.35, c: [0.8, 0.79, 0.77], minD: 1.6, max: 70 },
  mortarSmoke: { w: 0.12, grow: 0.7, life: 1.1, a: 0.26, fade: 1.4, rise: 0.3, c: [0.7, 0.69, 0.67], minD: 1.2, max: 60 },
  rocketFlame: { glow: true, w: 0.26, grow: 0.6, life: 0.12, a: 1, fade: 1, rise: 0, c: [1, 0.58, 0.18], minD: 0.4, max: 20 },
  rocketSmoke: { w: 0.22, grow: 1.5, life: 2.6, a: 0.55, fade: 1.2, rise: 0.45, c: [0.92, 0.91, 0.88], minD: 1.0, max: 110 },
  flareGlow: { glow: true, w: 0.14, grow: 0.2, life: 0.35, a: 0.9, fade: 1, rise: 0, c: [1, 0.22, 0.15], minD: 0.3, max: 30 },
  flareSmoke: { w: 0.15, grow: 0.8, life: 1.8, a: 0.3, fade: 1.2, rise: 0.4, c: [0.95, 0.7, 0.7], minD: 0.6, max: 60 },
  incendGlow: { glow: true, w: 0.2, grow: 0.3, life: 0.3, a: 1, fade: 1, rise: 0, c: [1, 0.42, 0.1], minD: 0.4, max: 26 },
  incendSmoke: { w: 0.16, grow: 1, life: 1.6, a: 0.42, fade: 1.3, rise: 0.4, c: [0.3, 0.28, 0.26], minD: 1.0, max: 60 },
  bombSmoke: { w: 0.18, grow: 0.8, life: 1.2, a: 0.3, fade: 1.3, rise: 0.2, c: [0.6, 0.6, 0.58], minD: 1.0, max: 50 },
  streak: { w: 0.14, grow: 0.8, life: 1.4, a: 0.5, fade: 1.3, rise: 0.4, c: [0.22, 0.21, 0.2], minD: 0.35, max: 60 },
};

let cubes, gibs, soft, glow, tracers, tracerData = [], light, lightT = 0, trSmoke, trGlow;
const blasts = [];       // the last explosions (where, how big, when): broken blocks fly away from them
const streaks = [];      // burning bits thrown out of an explosion, each with a smoke trail
const C = c => new THREE.Color(c);
const FOAM = C('#e8f4f6'), SPRAY = C('#b8e2ec'), SMOKE = C('#5a5856'), DARK = C('#262422'), STEAM = C('#d8dcdc');
const FIRE = [C('#ffd36a'), C('#ff9a2e'), C('#ff5a1c')], EMBER = C('#ff6a1a'), BRASS = C('#c9a03c'), BLOOD = C('#8e0c0c');
const HOT = C('#fff4d6'), GUNSMOKE = C('#b4b0a8'), DIRT = C('#8a7350'), SAND = C('#c9b07c');

export const FX = {
  init(scene) {
    cubes = new CubePool(scene, 400, voxelMaterial());
    gibs = new GibPool(scene);
    soft = new SpritePool(scene, 3500, false);
    glow = new SpritePool(scene, 1500, true);
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(64 * 6), 3));
    tg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(64 * 6), 3));
    tracers = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    tracers.frustumCulled = false;
    scene.add(tracers);
    light = new THREE.PointLight('#ffb35a', 0, 60, 1.6);
    scene.add(light);
    trSmoke = new TrailPool(scene, false);
    trGlow = new TrailPool(scene, true);
  },
  update(dt) {
    const scale = innerHeight / (2 * Math.tan((G.camera.fov * Math.PI / 180) / 2));
    soft.uniforms.uScale.value = glow.uniforms.uScale.value = scale;
    cubes.update(dt); gibs.update(dt); soft.update(dt); glow.update(dt);
    clock += dt;
    updateStreaks(dt);
    trSmoke.update(G.camera.position); trGlow.update(G.camera.position);
    const pa = tracers.geometry.attributes.position, ca = tracers.geometry.attributes.color;
    for (let i = 0; i < 64; i++) {
      const t = tracerData[i];
      let b = 0;
      if (t) { t.life -= dt; b = Math.max(0, t.life / 0.07); if (t.life <= 0) tracerData[i] = null; else { pa.setXYZ(i * 2, t.a.x, t.a.y, t.a.z); pa.setXYZ(i * 2 + 1, t.b.x, t.b.y, t.b.z); } }
      ca.setXYZ(i * 2, b * 0.4, b * 0.32, b * 0.15); ca.setXYZ(i * 2 + 1, b, b * 0.85, b * 0.5);
    }
    pa.needsUpdate = true; ca.needsUpdate = true;
    if (lightT > 0) { lightT -= dt; light.intensity = Math.max(0, lightT) * light.userData.k; }
  },
  // one bigger piece flung up (sharks, run aground): kept for the old callers
  debris(x, y, z, color, power = 1) {
    FX.gibs(x, y, z, color, { n: 1, power: power * 0.8, size: 1.7, kind: Math.random() < 0.5 ? 'wood' : 'steel', life: rand(3, 6) });
  },
  // broken-block debris. o: n pieces, kind 'steel' | 'wood' | 'glass', from = a blast {x, y, z} they fly away
  // from (else up and out at random), power (speed), burn = chance a piece is on fire, ship = the ship it came
  // off (pieces can land on its deck), vel = a velocity to add (the ship's), size, life, float, big (splashes)
  gibs(x, y, z, color, o = {}) {
    if (!gibs || !gibs.room()) return 0;
    const cam = G.camera?.position;
    if (cam) { const d = Math.hypot(cam.x - x, cam.y - y, cam.z - z); if (d > 320 || (d > 170 && Math.random() < 0.7)) return 0; }
    const kind = o.kind === 'wood' ? WOOD : o.kind === 'glass' ? GLASS : STEEL;
    const n = o.n ?? 2, pw = o.power ?? 1, size = o.size ?? 1, f = o.from;
    let made = 0;
    for (let i = 0; i < n; i++) {
      let dx, dy, dz;
      if (f) { dx = x - f.x; dy = y - f.y; dz = z - f.z; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l; }
      else { dx = rand(-1, 1); dy = rand(0.2, 1); dz = rand(-1, 1); const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l; }
      const sp = (f ? rand(2.5, 8) : rand(1, 4)) * pw;
      const [sx, sy, sz] = o.shape || gibShape(kind, size);
      const c = color.clone().multiplyScalar(rand(0.82, 1.08));
      const burn = o.burn && Math.random() < o.burn ? rand(2, 6) : 0;
      if (burn) c.multiplyScalar(0.7);
      const ok = gibs.spawn({
        x: x + rand(-0.08, 0.08), y: y + rand(-0.08, 0.08), z: z + rand(-0.08, 0.08),
        vx: dx * sp + rand(-1.2, 1.2) + (o.vel?.x || 0), vy: dy * sp + rand(1, 3.5) * Math.min(1.4, pw + 0.3) + (o.vel?.y || 0), vz: dz * sp + rand(-1.2, 1.2) + (o.vel?.z || 0),
        sx, sy, sz, rx: rand(0, 6), ry: rand(0, 6), rz: rand(0, 6),
        wx: rand(-12, 12), wy: rand(-8, 8), wz: rand(-12, 12),
        life: o.life ?? (kind === GLASS ? rand(3, 5) : rand(6, 10)), kind, color: c, burn, ship: o.ship || null,
        float: !!o.float, floatLife: o.floatLife, big: !!o.big, land: !!o.land,
      });
      if (!ok) break;
      made++;
    }
    return made;
  },
  // bullet hits: a few tiny chips flicked off the surface, back toward the shooter's side
  chips(x, y, z, color, nx = 0, ny = 1, nz = 0, kind = 'steel') {
    const k = kind === 'wood' ? WOOD : kind === 'glass' ? GLASS : STEEL;
    const n = 2 + (Math.random() * 2 | 0);
    for (let i = 0; i < n; i++) {
      const sp = rand(2, 5);
      const ok = gibs?.spawn({
        x, y, z, vx: nx * sp + rand(-1.5, 1.5), vy: ny * sp + rand(1, 3), vz: nz * sp + rand(-1.5, 1.5),
        sx: rand(0.08, 0.22), sy: rand(0.05, 0.12), sz: k === WOOD ? rand(0.2, 0.5) : rand(0.08, 0.22),
        rx: rand(0, 6), ry: rand(0, 6), rz: rand(0, 6), wx: rand(-15, 15), wy: rand(-10, 10), wz: rand(-15, 15),
        life: rand(1.5, 3), kind: k, color: color.clone().multiplyScalar(rand(0.85, 1.1)), burn: 0, ship: null,
      });
      if (!ok) break;
    }
  },
  gibRoom() { return !!gibs && gibs.room(); },
  gibCount() { return gibs ? gibs.p.length : 0; },
  gibList() { return gibs ? gibs.p : []; },          // (the offline tests look at the pieces)
  clearGibs() { gibs?.clear(); blasts.length = 0; },
  // the explosion that just went off near this point (for which way debris flies), or null
  blastNear(x, y, z) {
    let best = null, bd = 1e9;
    for (const b of blasts) {
      if (G.t - b.t > 0.6) continue;
      const d = Math.hypot(b.x - x, b.y - y, b.z - z);
      if (d < b.r * 2.5 + 2 && d < bd) { bd = d; best = b; }
    }
    return best;
  },
  casing(x, y, z, vx, vy, vz, floor, size = 0.18) {
    cubes.spawn({ x, y, z, vx, vy, vz, life: 2.5, size, color: BRASS, spin: 20, drag: 0.5, floor });
  },
  // ---- trails: t = FX.trail('tracer', x, y, z); FX.trailTo(t, x, y, z) every frame; FX.trailEnd(t) when it's gone
  trail(kind, x, y, z) {
    const d = TRAILS[kind];
    if (!d || !trSmoke) return null;
    const sc = d.glow ? 1 : Math.max(0.45, Math.min(1, G.fxScale ?? 1));
    // Low particles: shorter smoke trails with fewer points
    const t = { ...d, life: d.life * sc, minD: d.minD * (sc < 1 ? 1.6 : 1), p: [{ x, y, z, t: clock }], h: { x, y, z, t: clock }, dead: false };
    (d.glow ? trGlow : trSmoke).list.push(t);
    return t;
  },
  trailTo(t, x, y, z) {
    if (!t || t.dead) return;
    t.h.x = x; t.h.y = y; t.h.z = z; t.h.t = clock;
    const l = t.p[t.p.length - 1];
    if (!l || Math.hypot(x - l.x, y - l.y, z - l.z) >= t.minD) { t.p.push({ x, y, z, t: clock }); if (t.p.length > t.max) t.p.shift(); }
  },
  trailEnd(t) {
    if (!t || t.dead) return;
    const l = t.p[t.p.length - 1];
    if (l && (l.x !== t.h.x || l.y !== t.h.y || l.z !== t.h.z)) t.p.push({ ...t.h });
    t.dead = true;
  },
  trailCount() { return (trSmoke?.list.length || 0) + (trGlow?.list.length || 0) + streaks.length; },
  clearTrails() { if (trSmoke) { trSmoke.list.length = 0; trGlow.list.length = 0; } streaks.length = 0; },
  // ---- a gun going off at (x, y, z) pointing along (dx, dy, dz); kind = the projectile ('ball', 'ac', 'heavy',
  // 'mortar', 'rocket', 'torpedo'); vx, vz = the ship's speed (the smoke is left behind as it sails on)
  muzzle(x, y, z, dx, dy, dz, kind = 'ball', vx = 0, vz = 0) {
    const S = { ac: 0.42, ball: 1, heavy: 1.55, mortar: 1.05, rocket: 0.55, torpedo: 0.6, flak: 0.6, incend: 1, cluster: 1.15, harpoon: 0.45 }[kind] ?? 1;
    const fx = G.fxScale ?? 1;
    // two directions across the barrel (for the ring of smoke and the side jets)
    let ux = dz, uy = 0, uz = -dx;
    const ul = Math.hypot(ux, uz); if (ul < 1e-4) { ux = 1; uz = 0; } else { ux /= ul; uz /= ul; }
    const wx = uy * dz - uz * dy, wy = uz * dx - ux * dz, wz = ux * dy - uy * dx;
    if (kind !== 'torpedo') {
      // the flash: a white-hot core and a short cone of fire along the barrel
      glow.spawn({ x, y, z, vx, vy: 0, vz, life: 0.06, size: 1.4 * S, color: HOT, g: 0 });
      for (let i = 1; i <= 5; i++) {
        const k = i * 0.26 * S;
        glow.spawn({ x: x + dx * k, y: y + dy * k, z: z + dz * k, vx: dx * 9 * S + vx, vy: dy * 9 * S, vz: dz * 9 * S + vz, drag: 14, life: 0.06 + i * 0.012, size: (1.3 - i * 0.17) * S, color: FIRE[0], c2: FIRE[2], g: 0 });
      }
      // muzzle brakes throw fire out to the sides
      if (kind === 'ball' || kind === 'heavy') for (const s of [-1, 1]) for (let i = 0; i < 2; i++) {
        glow.spawn({ x, y, z, vx: ux * s * rand(6, 9) * S + dx * 2 + vx, vy: rand(-0.5, 0.5), vz: uz * s * rand(6, 9) * S + dz * 2 + vz, drag: 12, life: rand(0.06, 0.1), size: rand(0.5, 0.7) * S, color: FIRE[0], c2: FIRE[1], g: 0 });
      }
      // sparks and burning powder
      for (let i = 0; i < (kind === 'ac' ? 2 : 6); i++) glow.spawn({ x, y, z, vx: dx * rand(8, 20) + rand(-2, 2) + vx, vy: dy * rand(8, 20) + rand(-1, 2), vz: dz * rand(8, 20) + rand(-2, 2) + vz, g: 9.8, drag: 1.2, life: rand(0.2, 0.5), size: rand(0.04, 0.07), color: EMBER });
    }
    // smoke: a cloud shoved out along the barrel that stops and hangs, and a ring around the muzzle
    const n = Math.round((kind === 'ac' ? 2 : kind === 'torpedo' ? 4 : 8) * Math.max(0.5, fx));
    for (let i = 0; i < n; i++) {
      const sp = rand(2, 13) * S;
      soft.spawn({ x: x + rand(-0.1, 0.1), y, z: z + rand(-0.1, 0.1), vx: dx * sp + vx + rand(-0.4, 0.4), vy: dy * sp + rand(0, 0.5), vz: dz * sp + vz + rand(-0.4, 0.4), drag: 2.6, g: -0.25, life: rand(1.8, 3.4) * Math.sqrt(S), size: rand(0.45, 0.85) * S, grow: 3, color: kind === 'torpedo' ? STEAM : Math.random() < 0.5 ? GUNSMOKE : SMOKE, alpha: kind === 'torpedo' ? 0.4 : 0.5, fadePow: 1 });
    }
    if (kind !== 'ac') for (let i = 0; i < 10 * Math.max(0.5, fx); i++) {
      const a = i / 10 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), sp = 2.6 * S;
      soft.spawn({ x, y, z, vx: (ux * c + wx * s) * sp + dx * 1.5 * S + vx, vy: (uy * c + wy * s) * sp + dy * 1.5 * S, vz: (uz * c + wz * s) * sp + dz * 1.5 * S + vz, drag: 3.2, g: -0.2, life: rand(1.2, 2.2), size: 0.4 * S, grow: 2.4, color: GUNSMOKE, alpha: 0.38, fadePow: 1 });
    }
    // the blast flattens the water under the muzzle
    const sea = waveHeightFast(x, z);
    if (kind !== 'ac' && kind !== 'mortar' && y - sea < 3.2 * S) {
      const cx = x + dx * 1.6 * S, cz = z + dz * 1.6 * S;
      for (let i = 0; i < 9; i++) { const a = rand(0, Math.PI * 2); soft.spawn({ x: cx, y: sea + 0.05, z: cz, vx: Math.cos(a) * rand(1.5, 3.5) * S + dx * 3, vy: 0, vz: Math.sin(a) * rand(1.5, 3.5) * S + dz * 3, g: 0, drag: 1.4, life: rand(1.5, 2.6), size: rand(0.6, 1.1) * S, color: FOAM, alpha: 0.5, grow: 1.4 }); }
      for (let i = 0; i < 8; i++) soft.spawn({ x: cx + rand(-0.6, 0.6), y: sea, z: cz + rand(-0.6, 0.6), vx: dx * rand(2, 5), vy: rand(1.5, 3.5) * S, vz: dz * rand(2, 5), life: rand(0.5, 0.9), size: rand(0.2, 0.4) * S, color: SPRAY, drag: 0.5, die: true, alpha: 0.8 });
    }
    if (kind !== 'torpedo') FX.flash(x, y, z, 14 * S);
  },
  // a rocket's back-blast out of the rear of its tube (dx.. points backwards)
  backblast(x, y, z, dx, dy, dz) {
    for (let i = 0; i < 4; i++) glow.spawn({ x, y, z, vx: dx * rand(6, 12), vy: dy * rand(6, 12), vz: dz * rand(6, 12), drag: 9, life: rand(0.08, 0.14), size: rand(0.4, 0.7), color: FIRE[0], c2: FIRE[2], g: 0 });
    for (let i = 0; i < 6; i++) soft.spawn({ x, y, z, vx: dx * rand(3, 9) + rand(-0.6, 0.6), vy: dy * rand(3, 9) + rand(0, 0.8), vz: dz * rand(3, 9) + rand(-0.6, 0.6), drag: 2.4, g: -0.3, life: rand(1.6, 2.8), size: rand(0.4, 0.7), grow: 3, color: STEAM, alpha: 0.45, fadePow: 1 });
  },
  // a shell landing in the sea: a white column thrown straight up that falls back, a crown, mist and foam
  shellSplash(x, y, z, s = 1) {
    const sq = Math.sqrt(s), up = s < 1 ? s : Math.pow(s, 0.4);
    const n = Math.min(70, Math.round((14 + s * 12) * Math.max(0.5, G.fxScale ?? 1)));
    for (let i = 0; i < n; i++) soft.spawn({ x: x + rand(-0.3, 0.3) * sq, y: y + 0.05, z: z + rand(-0.3, 0.3) * sq, vx: rand(-0.7, 0.7) * sq, vy: rand(4, 11) * up, vz: rand(-0.7, 0.7) * sq, g: 9.8, drag: 0.35, life: rand(1.4, 2.6), size: rand(0.45, 0.95) * sq, color: Math.random() < 0.7 ? FOAM : SPRAY, alpha: 0.9, grow: 0.9, die: true });
    for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; soft.spawn({ x, y: y + 0.05, z, vx: Math.cos(a) * rand(2.5, 5) * sq, vy: rand(2.5, 5.5) * up, vz: Math.sin(a) * rand(2.5, 5) * sq, g: 9.8, drag: 0.6, life: rand(0.9, 1.4), size: rand(0.25, 0.45) * sq, color: SPRAY, alpha: 0.85, die: true }); }
    for (let i = 0; i < 4; i++) soft.spawn({ x: x + rand(-0.8, 0.8) * sq, y: y + rand(0.5, 2.5) * up, z: z + rand(-0.8, 0.8) * sq, vx: rand(-0.3, 0.3), vy: rand(0.2, 0.7), vz: rand(-0.3, 0.3), g: 0, drag: 0.5, life: rand(2.5, 4), size: rand(1.3, 2.2) * sq, color: STEAM, alpha: 0.22, grow: 1.6, fadePow: 1 });
    for (let i = 0; i < 10; i++) { const a = rand(0, Math.PI * 2); soft.spawn({ x, y: y + 0.05, z, vx: Math.cos(a) * rand(1, 2.4) * sq, vy: 0, vz: Math.sin(a) * rand(1, 2.4) * sq, g: 0, drag: 1.2, life: rand(2.5, 4.5), size: rand(0.7, 1.3) * sq, color: FOAM, alpha: 0.55, grow: 1.6 }); }
  },
  splash(x, y, z, size = 1) {
    const n = Math.min(60, 8 + size * 14 | 0);
    for (let i = 0; i < n; i++) soft.spawn({ x: x + rand(-0.4, 0.4) * size, y, z: z + rand(-0.4, 0.4) * size, vx: rand(-2, 2) * size, vy: rand(3, 8) * Math.sqrt(size), vz: rand(-2, 2) * size, life: rand(0.6, 1.3), size: rand(0.25, 0.6) * Math.sqrt(size), color: Math.random() < 0.6 ? FOAM : SPRAY, drag: 0.5, die: true, alpha: 0.9 });
    for (let i = 0; i < 4 + size * 3; i++) soft.spawn({ x: x + rand(-1, 1) * size, y: y + 0.1, z: z + rand(-1, 1) * size, vx: rand(-0.6, 0.6), vy: rand(0.2, 0.8), vz: rand(-0.6, 0.6), life: rand(1, 2), size: rand(0.8, 1.6) * size, color: FOAM, g: 0, alpha: 0.5, grow: 1.5 });
  },
  spray(x, y, z, dx, dy, dz, power = 1) {
    soft.spawn({ x, y, z, vx: dx * rand(2.5, 4.5) * power + rand(-0.4, 0.4), vy: dy * 3 + rand(0, 1.2), vz: dz * rand(2.5, 4.5) * power + rand(-0.4, 0.4), life: 0.55, size: rand(0.12, 0.26), color: SPRAY, alpha: 0.85, g: 9.8 });
  },
  foam(x, y, z, s = 1) { soft.spawn({ x, y: y + 0.05, z, vx: rand(-0.3, 0.3), vy: 0, vz: rand(-0.3, 0.3), life: rand(1.2, 2.2), size: rand(0.5, 1) * s, g: 0, color: FOAM, alpha: 0.6, grow: 1 }); },
  smoke(x, y, z, s = 1, dark = false) {
    soft.spawn({ x, y, z, vx: rand(-0.5, 0.5), vy: rand(1.2, 2.6), vz: rand(-0.5, 0.5), life: rand(2, 4), size: rand(0.8, 1.5) * s, g: -0.3, drag: 0.7, color: dark || Math.random() < 0.4 ? DARK : SMOKE, alpha: 0.55, grow: 2.5, fadePow: 1 });
  },
  steam(x, y, z) { soft.spawn({ x, y, z, vx: rand(-0.3, 0.3), vy: rand(1, 2), vz: rand(-0.3, 0.3), life: rand(1, 2), size: rand(0.5, 0.9), g: -0.5, color: STEAM, alpha: 0.35, grow: 2 }); },
  fire(x, y, z, s = 1) {
    glow.spawn({ x, y, z, vx: rand(-0.4, 0.4), vy: rand(1, 2.5), vz: rand(-0.4, 0.4), life: rand(0.35, 0.8), size: rand(0.35, 0.7) * s, g: -1.5, color: FIRE[0], c2: FIRE[2], alpha: 0.9 });
    if (Math.random() < 0.15) glow.spawn({ x, y, z, vx: rand(-1, 1), vy: rand(2, 4), vz: rand(-1, 1), life: 1.2, size: 0.06, g: -0.5, color: EMBER });
  },
  bubbles(x, y, z, n = 4) {
    for (let i = 0; i < n; i++) soft.spawn({ x: x + rand(-0.15, 0.15), y: y + rand(-0.1, 0.1), z: z + rand(-0.15, 0.15), vx: rand(-0.2, 0.2), vy: rand(0.6, 1.2), vz: rand(-0.2, 0.2), life: rand(1.5, 3), size: rand(0.03, 0.08), g: -2.5, drag: 1.5, color: FOAM, alpha: 0.8, fadePow: 4 });
  },
  ash(x, y, z) {
    soft.spawn({ x, y, z, vx: rand(-0.4, 0.4), vy: -rand(0.6, 1.2), vz: rand(-0.4, 0.4), life: rand(5, 9), size: rand(0.05, 0.12), g: 0, drag: 0.2, color: Math.random() < 0.5 ? SMOKE : STEAM, alpha: 0.8, die: true });
  },
  blood(x, y, z) { for (let i = 0; i < 8; i++) soft.spawn({ x, y, z, vx: rand(-1.5, 1.5), vy: rand(0, 2), vz: rand(-1.5, 1.5), life: 0.6, size: rand(0.1, 0.25), color: BLOOD, alpha: 0.9 }); },
  spark(x, y, z) { for (let i = 0; i < 5; i++) glow.spawn({ x, y, z, vx: rand(-3, 3), vy: rand(0, 3), vz: rand(-3, 3), life: 0.2, size: 0.06, color: FIRE[0] }); },
  dust(x, y, z, color) { for (let i = 0; i < 3; i++) soft.spawn({ x, y, z, vx: rand(-0.6, 0.6), vy: rand(0, 0.8), vz: rand(-0.6, 0.6), life: 0.6, size: rand(0.15, 0.3), g: 0, color, alpha: 0.6, grow: 1.5 }); },
  // o.surf: 'ground' (an island: dirt and clods), 'hull' (a ship: more sparks); near the sea it throws up water
  explosion(x, y, z, r = 2, o = {}) {
    blasts.push({ x, y, z, r, t: G.t, power: 4 + r * 1.5, fire: 0.3 });
    if (blasts.length > 12) blasts.shift();
    const sq = Math.sqrt(r), fx = Math.max(0.5, G.fxScale ?? 1);
    const sea = waveHeightFast(x, z), wet = y < sea + 1.5 && o.surf !== 'ground';
    // the fireball: a white-hot flash, then fire rolling out and up
    glow.spawn({ x, y, z, vx: 0, vy: 0, vz: 0, life: 0.1, size: r * 4.6, color: HOT, g: 0 });
    glow.spawn({ x, y, z, vx: 0, vy: 0, vz: 0, life: 0.22, size: r * 3.6, color: FIRE[0], c2: FIRE[2], g: 0 });
    for (let i = 0; i < 16 + r * 10; i++) {
      const a = rand(0, Math.PI * 2), b = rand(-0.3, 1.2), sp = rand(3, 10) * sq;
      glow.spawn({ x, y, z, vx: Math.cos(a) * Math.cos(b) * sp, vy: Math.sin(b) * sp, vz: Math.sin(a) * Math.cos(b) * sp, life: rand(0.25, 0.7), size: rand(0.7, 1.5) * sq, color: FIRE[0], c2: FIRE[2], drag: 3.5, g: -1 });
    }
    // a shower of sparks
    for (let i = 0; i < (8 + r * 6) * (o.surf === 'hull' ? 1.6 : 1); i++) {
      const a = rand(0, Math.PI * 2), b = rand(0, 1.3), sp = rand(6, 15) * sq;
      glow.spawn({ x, y, z, vx: Math.cos(a) * Math.cos(b) * sp, vy: Math.sin(b) * sp, vz: Math.sin(a) * Math.cos(b) * sp, life: rand(0.4, 1.1), size: rand(0.05, 0.09), color: Math.random() < 0.5 ? FIRE[0] : EMBER, drag: 1, g: 9.8 });
    }
    // burning bits flung out on smoke trails
    if (r >= 1) for (let i = 0; i < Math.round((1 + r * 1.6) * fx); i++) {
      const a = rand(0, Math.PI * 2), b = rand(0.5, 1.35), sp = rand(7, 13) * Math.min(1.6, sq);
      addStreak(x, y + 0.2, z, Math.cos(a) * Math.cos(b) * sp, Math.sin(b) * sp, Math.sin(a) * Math.cos(b) * sp, rand(0.7, 1.4));
    }
    // smoke: a dark rolling column, a ring pushed out along the surface, a cloud that hangs for a while
    for (let i = 0; i < 8 + r * 4; i++) FX.smoke(x + rand(-r, r) * 0.5, y + rand(0, r) * 0.5, z + rand(-r, r) * 0.5, sq, i % 2 === 0);
    for (let i = 0; i < 12 * fx; i++) {
      const a = i / 12 * Math.PI * 2;
      soft.spawn({ x, y: y + 0.2, z, vx: Math.cos(a) * 7 * sq, vy: rand(0, 0.6), vz: Math.sin(a) * 7 * sq, drag: 4, g: 0, life: rand(0.8, 1.4), size: 0.6 * r, grow: 1.8, color: wet ? FOAM : o.surf === 'ground' ? SAND : GUNSMOKE, alpha: 0.35, fadePow: 1 });
    }
    for (let i = 0; i < 3; i++) soft.spawn({ x: x + rand(-0.5, 0.5) * r, y: y + r * rand(0.4, 1), z: z + rand(-0.5, 0.5) * r, vx: rand(-0.3, 0.3), vy: rand(0.6, 1.2), vz: rand(-0.3, 0.3), drag: 0.6, g: -0.1, life: rand(5, 7), size: r * rand(1.4, 2), grow: 1.6, color: DARK, alpha: 0.4, fadePow: 1 });
    // dirt and clods off an island
    if (o.surf === 'ground') {
      for (let i = 0; i < 10 + r * 6; i++) soft.spawn({ x, y, z, vx: rand(-3, 3) * sq, vy: rand(3, 9) * sq, vz: rand(-3, 3) * sq, drag: 1.4, g: 6, life: rand(1, 2), size: rand(0.5, 1) * sq, grow: 1.5, color: Math.random() < 0.5 ? DIRT : SAND, alpha: 0.7 });
      for (let i = 0; i < 6 + r * 4; i++) cubes.spawn({ x, y: y + 0.2, z, vx: rand(-4, 4) * sq, vy: rand(4, 9) * sq, vz: rand(-4, 4) * sq, life: rand(1.5, 2.5), size: rand(0.6, 1.4), color: Math.random() < 0.5 ? DIRT : SAND, spin: 8, drag: 0.3, floor: y - 0.1 });
    }
    FX.flash(x, y, z, 10 + r * 8);
    if (wet) FX.shellSplash(x, sea, z, r * 0.8);
    const d = G.camera.position.distanceTo(new THREE.Vector3(x, y, z));
    G.shake = Math.max(G.shake || 0, Math.min(1.2, r * 0.5 / (1 + d / 15)));
  },
  flash(x, y, z, peak = 10) { light.position.set(x, y, z); lightT = 0.12; light.userData.k = peak / 0.12; light.intensity = peak; },
  // any soft sprite (mist, spray, smoke) or a glowing one (embers), set up by the caller (the nuke uses these)
  sprite(o, additive = false) { (additive ? glow : soft).spawn(o); },
  tracer(a, b) {
    let i = tracerData.findIndex(t => !t);
    if (i < 0) i = Math.random() * 64 | 0;
    tracerData[i] = { a: a.clone(), b: b.clone(), life: 0.07 };
  },
};
for (let i = 0; i < 64; i++) tracerData.push(null);

function addStreak(x, y, z, vx, vy, vz, life) {
  if (streaks.length >= 40 || !trSmoke) return;
  const cam = G.camera?.position;
  if (cam && Math.hypot(cam.x - x, cam.y - y, cam.z - z) > 260) return;
  streaks.push({ x, y, z, vx, vy, vz, life, tr: FX.trail('streak', x, y, z) });
}
function updateStreaks(dt) {
  for (let i = streaks.length - 1; i >= 0; i--) {
    const s = streaks[i];
    s.vy -= 9.8 * dt;
    const dr = Math.exp(-0.5 * dt);
    s.vx *= dr; s.vy *= dr; s.vz *= dr;
    s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
    s.life -= dt;
    FX.trailTo(s.tr, s.x, s.y, s.z);
    if (Math.random() < dt * 40) glow.spawn({ x: s.x, y: s.y, z: s.z, vx: 0, vy: 0, vz: 0, life: 0.12, size: 0.28 * Math.min(1, s.life + 0.3), color: FIRE[0], c2: FIRE[2], g: 0 });
    const sea = waveHeightFast(s.x, s.z);
    if (s.life <= 0 || s.y < sea) {
      if (s.y < sea) { FX.steam(s.x, sea + 0.1, s.z); if (Math.random() < 0.5) FX.splash(s.x, sea, s.z, 0.2); }
      FX.trailEnd(s.tr);
      streaks.splice(i, 1);
    }
  }
}
