// Everything that breaks off: whole bricks that fly or fall and smash on landing ("chunks"),
// small shards that settle into rubble and later sink away ("fragments"), dust clouds,
// and big pieces like signs and awnings.
// All of it lives in fixed-size pools so a huge collapse can never slow the game down.
import * as THREE from 'three';
import { CS, cell, solidAt, eachCollider, blockSets } from './world.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3();
const GREY = new THREE.Color(0x9a9286);
let scene = null;
// Graphics setting "Debris amount" and "Dust and smoke clouds".
export const debrisCfg = { fragLimit: 2600, chunkChance: 0.22, dust: true, shardMul: 1 };
export function setDebrisLevel(level, dust) {
  const L = { low: [800, 0.08, 0.5], medium: [1600, 0.15, 0.75], high: [2600, 0.22, 1] }[level] || [2600, 0.22, 1];
  debrisCfg.fragLimit = L[0]; debrisCfg.chunkChance = L[1]; debrisCfg.shardMul = L[2]; debrisCfg.dust = !!dust;
}

// ---------- ground height (raised sidewalks, yards, floors) ----------
function groundAt(x, z) {
  let top = 0;
  eachCollider(x, x, z, z, c => { if (c.h < 0.3 && c.h > top) top = c.h; });
  return top;
}
// Top of whatever a falling piece with its bottom at (x, yb, z) has just reached: the brick it is in, or the ground.
// One lookup per piece per frame (pieces move less than a brick per frame).
const REST = { top: 0, block: false };
function restAt(x, yb, z) {
  const j = cell(yb);
  if (j >= 0 && solidAt(cell(x), j, cell(z), null)) { REST.top = (j + 1) * CS; REST.block = true; return REST; }
  REST.top = yb < 0.4 ? groundAt(x, z) : -1; REST.block = false;
  return REST;
}

// ---------- fragments: one instanced mesh, plain colours ----------
const FRAG_CAP = 2600;
let fragMesh = null;
const frags = [];
let recycleAt = 0;
function fragRemove(i) {
  const last = frags.pop();
  if (i < frags.length) { frags[i] = last; fragMesh.setColorAt(i, last.col); fragMesh.instanceColor.needsUpdate = true; }
}
export function spawnFrag(col, x, y, z, vx, vy, vz, size, thin = false) {
  if (debrisCfg.shardMul < 1 && Math.random() > debrisCfg.shardMul) return;
  if (frags.length >= debrisCfg.fragLimit) {
    // full: take over a piece that is already lying still
    let found = -1;
    for (let n = 0; n < 80 && found < 0; n++) { recycleAt = (recycleAt + 1) % frags.length; if (frags[recycleAt].settled) found = recycleAt; }
    if (found < 0) return;
    fragRemove(found);
  }
  const f = {
    p: new THREE.Vector3(x, y, z), v: new THREE.Vector3(vx, vy, vz),
    q: new THREE.Quaternion().setFromEuler(_e.set(Math.random() * 6, Math.random() * 6, Math.random() * 6)),
    spin: new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14),
    s: thin ? new THREE.Vector3(size * (0.8 + Math.random()), 0.025, size * (0.6 + Math.random() * 0.6))
      : new THREE.Vector3(size * (0.9 + Math.random() * 0.6), size * (0.45 + Math.random() * 0.25), size * (0.55 + Math.random() * 0.35)),
    col: col.clone(), settled: false, onBlock: false, rest: 14 + Math.random() * 12, fly: 7,
  };
  frags.push(f);
  fragMesh.setColorAt(frags.length - 1, f.col); fragMesh.instanceColor.needsUpdate = true;
}
function updateFrags(dt, G) {
  for (let i = frags.length - 1; i >= 0; i--) {
    const f = frags[i];
    if (!f.settled) {
      f.v.y -= G * dt; f.p.addScaledVector(f.v, dt);
      _e.set(f.spin.x * dt, f.spin.y * dt, f.spin.z * dt); f.q.multiply(_q.setFromEuler(_e));
      const half = f.s.y * 0.5, r = restAt(f.p.x, f.p.y - half, f.p.z);
      f.fly -= dt;
      if (f.p.y - half <= r.top || f.fly < 0) {
        if (f.p.y - half <= r.top) f.p.y = r.top + half;
        if (f.v.y < -2.5 && f.fly > 0) { f.v.y *= -0.3; f.v.x *= 0.55; f.v.z *= 0.55; f.spin.multiplyScalar(0.5); }
        else { f.v.set(0, 0, 0); f.settled = true; f.onBlock = r.block; }
      }
    } else {
      // rubble on a brick falls again if that brick is knocked out
      if (f.onBlock && !solidAt(cell(f.p.x), cell(f.p.y - f.s.y * 0.5 - 0.05), cell(f.p.z), null)) { f.settled = false; f.fly = 7; }
      f.rest -= dt;
      if (f.rest < 0) { f.p.y -= dt * 0.12; if (f.rest < -2.5) { fragRemove(i); continue; } }   // slowly sinks away
    }
    _m.compose(f.p, f.q, f.s); fragMesh.setMatrixAt(i, _m);
  }
  fragMesh.count = frags.length; fragMesh.visible = frags.length > 0;
  fragMesh.instanceMatrix.needsUpdate = true;
}

// ---------- chunks: whole bricks (textured) that fly or fall and smash when they land ----------
const CHUNK_CAP = 260;
const chunkPools = new Map();
function chunkRemove(pool, i) {
  const last = pool.list.pop();
  if (i < pool.list.length) { pool.list[i] = last; pool.mesh.setColorAt(i, last.b.color); pool.mesh.instanceColor.needsUpdate = true; }
}
// Returns false when the pool is full (the caller then just shatters the brick on the spot).
export function launchChunk(b, p, v, spinAmt = 8) {
  const pool = chunkPools.get(b.set.mk);
  if (!pool || pool.list.length >= CHUNK_CAP) return false;
  pool.list.push({ b, p: p.clone(), v: v.clone(), q: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), b.rot),
    spin: new THREE.Vector3((Math.random() - 0.5) * spinAmt, (Math.random() - 0.5) * spinAmt, (Math.random() - 0.5) * spinAmt), life: 0 });
  pool.mesh.setColorAt(pool.list.length - 1, b.color); pool.mesh.instanceColor.needsUpdate = true;
  return true;
}
function updateChunks(dt, G) {
  for (const pool of chunkPools.values()) {
    const L = pool.list;
    for (let i = L.length - 1; i >= 0; i--) {
      const c = L[i];
      c.v.y -= G * dt; c.p.addScaledVector(c.v, dt); c.life += dt;
      _e.set(c.spin.x * dt, c.spin.y * dt, c.spin.z * dt); c.q.multiply(_q.setFromEuler(_e));
      const r = restAt(c.p.x, c.p.y - CS * 0.5, c.p.z);
      if ((c.p.y - CS * 0.5 <= r.top && c.life > 0.08) || c.life > 4) {
        c.p.y = Math.max(c.p.y, r.top + CS * 0.3);
        smash(c.b, c.p, Math.min(1, Math.abs(c.v.y) / 12));
        chunkRemove(pool, i); continue;
      }
      _m.compose(c.p, c.q, _s.set(1, 1, 1)); pool.mesh.setMatrixAt(i, _m);
    }
    pool.mesh.count = L.length; pool.mesh.visible = L.length > 0;
    pool.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ---------- the colour a brick breaks into ----------
export function shardColor(b, out) {
  if (b.wasSteel) return out.set(0x9aa2aa);
  if (b.set.frag) return out.copy(b.set.frag);
  return out.copy(b.color).multiplyScalar(0.85);
}
const _col = new THREE.Color(), _dcol = new THREE.Color();
// A brick breaking apart at p with the given extra velocity (blast) — shards plus maybe a puff of dust.
export function shatter(b, p, vx, vy, vz, dustChance = 0.18) {
  shardColor(b, _col);
  if (b.set.glass) {
    for (let n = 0; n < 4; n++) spawnFrag(_col, p.x + (Math.random() - 0.5) * 0.3, p.y + (Math.random() - 0.5) * 0.3, p.z + (Math.random() - 0.5) * 0.3,
      vx * (0.6 + Math.random() * 0.8) + (Math.random() - 0.5) * 3, vy * (0.6 + Math.random() * 0.8) + Math.random() * 2, vz * (0.6 + Math.random() * 0.8) + (Math.random() - 0.5) * 3, 0.07 + Math.random() * 0.08, true);
    return;
  }
  const n = 1 + (Math.random() < 0.45 ? 1 : 0) + (Math.random() < 0.15 ? 1 : 0);
  for (let k = 0; k < n; k++) spawnFrag(_col, p.x + (Math.random() - 0.5) * 0.3, p.y + (Math.random() - 0.5) * 0.3, p.z + (Math.random() - 0.5) * 0.3,
    vx * (0.6 + Math.random() * 0.7) + (Math.random() - 0.5) * 2.5, vy * (0.6 + Math.random() * 0.7) + Math.random() * 2, vz * (0.6 + Math.random() * 0.7) + (Math.random() - 0.5) * 2.5,
    0.12 + Math.random() * 0.16);
  if (b.set.dust && Math.random() < dustChance) dustOf(b, p, 0.9 + Math.random() * 0.8);
}
// A chunk hitting the ground: breaks into a few pieces with a puff.
function smash(b, p, hard) {
  shardColor(b, _col);
  const n = b.set.glass ? 4 : 2 + (Math.random() < 0.5 ? 1 : 0);
  for (let k = 0; k < n; k++) spawnFrag(_col, p.x + (Math.random() - 0.5) * 0.35, p.y + 0.05, p.z + (Math.random() - 0.5) * 0.35,
    (Math.random() - 0.5) * 3, 1 + Math.random() * 2.5 * (0.4 + hard), (Math.random() - 0.5) * 3, b.set.glass ? 0.08 + Math.random() * 0.06 : 0.12 + Math.random() * 0.14, b.set.glass);
  if (b.set.dust && Math.random() < 0.55) dustOf(b, p, 1.0 + Math.random() * 0.9);
}
function dustOf(b, p, size) {
  if (!debrisCfg.dust) return;
  _dcol.copy(b.set.frag || b.color).lerp(GREY, 0.55).multiplyScalar(1.05);
  spawnDust(p.x, p.y, p.z, size, size * (2.2 + Math.random()), _dcol, 2.2 + Math.random() * 1.6, (Math.random() - 0.5) * 0.8, 0.3 + Math.random() * 0.5, (Math.random() - 0.5) * 0.8, 0.55);
}

// ---------- dust and smoke: camera-facing soft puffs in a ring buffer ----------
const DUST_CAP = 900;
let dustGeo = null, dustAttr = null;
const puffs = [];
let dustNext = 0;
const DUST_VS = `
  attribute vec3 offset; attribute float size; attribute float alpha; attribute vec3 tint; attribute float seed;
  varying vec2 vUv; varying float vA; varying vec3 vC; varying float vS;
  #include <fog_pars_vertex>
  void main() {
    vUv = uv; vA = alpha; vC = tint; vS = seed;
    vec4 mvPosition = modelViewMatrix * vec4( offset, 1.0 );
    float c = cos( seed * 6.28 ), s = sin( seed * 6.28 );
    mvPosition.xy += mat2( c, s, -s, c ) * position.xy * size;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;
const DUST_FS = `
  varying vec2 vUv; varying float vA; varying vec3 vC; varying float vS;
  #include <fog_pars_fragment>
  void main() {
    vec2 d = vUv - 0.5;
    float r = length( d ) * 2.0;
    float ang = atan( d.y, d.x );
    float edge = 0.78 + 0.13 * sin( ang * 5.0 + vS * 40.0 ) + 0.07 * sin( ang * 11.0 + vS * 13.0 );
    float a = smoothstep( edge, edge * 0.25, r ) * vA;
    if ( a < 0.01 ) discard;
    gl_FragColor = vec4( vC * ( 0.82 + 0.35 * ( 0.5 + d.y ) ), a );
    #include <fog_fragment>
    #include <colorspace_fragment>
  }`;
export function spawnDust(x, y, z, size0, size1, color, life, vx, vy, vz, alpha = 0.6) {
  const p = puffs[dustNext];
  dustNext = (dustNext + 1) % DUST_CAP;
  p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.s0 = size0; p.s1 = size1; p.life = life; p.t = 0; p.a = alpha;
  p.r = color.r; p.g = color.g; p.b = color.b; p.seed = Math.random();
}
function updateDust(dt) {
  const off = dustAttr.offset.array, sz = dustAttr.size.array, al = dustAttr.alpha.array, ti = dustAttr.tint.array, se = dustAttr.seed.array;
  const drag = Math.exp(-1.6 * dt);
  for (let n = 0; n < DUST_CAP; n++) {
    const p = puffs[n];
    if (p.t >= p.life) { if (al[n] !== 0) { al[n] = 0; sz[n] = 0; } continue; }
    p.t += dt;
    const u = Math.min(1, p.t / p.life);
    p.vx *= drag; p.vz *= drag; p.vy = p.vy * drag + 0.25 * dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    off[n * 3] = p.x; off[n * 3 + 1] = p.y; off[n * 3 + 2] = p.z;
    sz[n] = p.s0 + (p.s1 - p.s0) * (1 - (1 - u) * (1 - u));
    al[n] = p.a * (u < 0.08 ? u / 0.08 : Math.pow(1 - (u - 0.08) / 0.92, 1.6));
    ti[n * 3] = p.r; ti[n * 3 + 1] = p.g; ti[n * 3 + 2] = p.b; se[n] = p.seed;
  }
  for (const k in dustAttr) dustAttr[k].needsUpdate = true;
}

// ---------- big pieces (signs, awnings) ----------
const bigs = [];
export function dropMesh(obj, v, spin) { bigs.push({ obj, v, spin, life: 7 }); }
function updateBigs(dt, G) {
  for (let k = bigs.length - 1; k >= 0; k--) {
    const d = bigs[k], o = d.obj;
    d.v.y -= G * dt; o.position.addScaledVector(d.v, dt);
    o.rotation.x += d.spin.x * dt; o.rotation.z += d.spin.z * dt;
    const g = groundAt(o.position.x, o.position.z) + 0.15;
    if (o.position.y < g) { o.position.y = g; d.v.multiplyScalar(0.4); d.v.y = Math.abs(d.v.y) * 0.3; d.spin.multiplyScalar(0.5); }
    d.life -= dt;
    if (d.life < 1.5) o.position.y -= dt * 0.25;   // sinks away
    if (d.life <= 0) { if (o.parent) o.parent.remove(o); bigs.splice(k, 1); }
  }
}

// ---------- setup and update ----------
export function initDebris(sc) {
  scene = sc;
  fragMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0xffffff }), FRAG_CAP);
  fragMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  fragMesh.setColorAt(0, new THREE.Color(1, 1, 1));
  fragMesh.castShadow = true; fragMesh.receiveShadow = true; fragMesh.frustumCulled = false; fragMesh.count = 0;
  scene.add(fragMesh);
  // chunk pools reuse each block material's texture, mapped onto the brick itself (not the world)
  for (const s of blockSets().values()) {
    const g = s.geo.clone(), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * CS, uv.getY(i) * CS);
    const mat = s.material.clone();   // a clone keeps the texture but not the world-position mapping
    const m = new THREE.InstancedMesh(g, mat, CHUNK_CAP);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.setColorAt(0, new THREE.Color(1, 1, 1));
    m.castShadow = true; m.frustumCulled = false; m.count = 0; m.visible = false;
    scene.add(m);
    chunkPools.set(s.mk, { mesh: m, list: [] });
  }
  // dust
  const quad = new THREE.PlaneGeometry(1, 1);
  dustGeo = new THREE.InstancedBufferGeometry();
  dustGeo.index = quad.index; dustGeo.setAttribute('position', quad.attributes.position); dustGeo.setAttribute('uv', quad.attributes.uv);
  dustAttr = {
    offset: new THREE.InstancedBufferAttribute(new Float32Array(DUST_CAP * 3), 3),
    size: new THREE.InstancedBufferAttribute(new Float32Array(DUST_CAP), 1),
    alpha: new THREE.InstancedBufferAttribute(new Float32Array(DUST_CAP), 1),
    tint: new THREE.InstancedBufferAttribute(new Float32Array(DUST_CAP * 3), 3),
    seed: new THREE.InstancedBufferAttribute(new Float32Array(DUST_CAP), 1),
  };
  for (const k in dustAttr) { dustAttr[k].setUsage(THREE.DynamicDrawUsage); dustGeo.setAttribute(k, dustAttr[k]); }
  dustGeo.instanceCount = DUST_CAP;
  for (let n = 0; n < DUST_CAP; n++) puffs.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s0: 0, s1: 0, life: 0, t: 1, a: 0, r: 0, g: 0, b: 0, seed: 0 });
  const dustMat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog]),
    vertexShader: DUST_VS, fragmentShader: DUST_FS, transparent: true, depthWrite: false, fog: true,
  });
  const dust = new THREE.Mesh(dustGeo, dustMat);
  dust.frustumCulled = false; dust.renderOrder = 2;
  scene.add(dust);
}
export function updateDebris(dt, G) {
  updateChunks(dt, G);
  updateFrags(dt, G);
  updateDust(dt);
  updateBigs(dt, G);
}
export function debrisStats() {
  let chunks = 0; for (const p of chunkPools.values()) chunks += p.list.length;
  return { frags: frags.length, chunks, puffs: puffs.filter(p => p.t < p.life).length, bigs: bigs.length };
}
