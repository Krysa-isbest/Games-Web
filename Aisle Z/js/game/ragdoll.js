// Falling bodies (design 13.4 and 32.4). Pure math, no three.js and no Rapier: fifteen points held together by distances, the
// ground and the boxes of the street push them out. Every machine lets its own bodies fall; only the blow that started it
// comes from the host, so nothing about it goes over the net. Used by world/zombies.js, also for cut-off arms and legs.
const G = 9.81, H = 1 / 60, TURNS = 8, FAST = 12 * H, QUIET = 0.045 * H, LONG = 4;      // step s, passes per step, m per step at most, still when slower, s until it rests anyway
const W = 0, N = 1, HD = 2, SR = 3, SL = 4, ER = 5, EL = 6, HR = 7, HL = 8, PR = 9, PL = 10, KR = 11, KL = 12, AR = 13, AL = 14;

// ---------- small vector help on plain numbers ----------
const rotX = (q, k, x, y, z) => { const i = q[k], j = q[k + 1], l = q[k + 2], w = q[k + 3], a = 2 * (j * z - l * y), b = 2 * (l * x - i * z), c = 2 * (i * y - j * x); O[0] = x + w * a + j * c - l * b; O[1] = y + w * b + l * a - i * c; O[2] = z + w * c + i * b - j * a; return O; };
const O = [0, 0, 0];
// axes (right, up, back), all of length 1 -> quaternion into q at k
function axes(q, k, ax, ay, az, bx, by, bz, cx, cy, cz) {
  const t = ax + by + cz; let x, y, z, w, s;
  if (t > 0) { s = Math.sqrt(t + 1) * 2; w = s / 4; x = (bz - cy) / s; y = (cx - az) / s; z = (ay - bx) / s; }
  else if (ax > by && ax > cz) { s = Math.sqrt(1 + ax - by - cz) * 2; w = (bz - cy) / s; x = s / 4; y = (bx + ay) / s; z = (cx + az) / s; }
  else if (by > cz) { s = Math.sqrt(1 + by - ax - cz) * 2; w = (cx - az) / s; x = (bx + ay) / s; y = s / 4; z = (cy + bz) / s; }
  else { s = Math.sqrt(1 + cz - ax - by) * 2; w = (ay - bx) / s; x = (cx + az) / s; y = (cy + bz) / s; z = s / 4; }
  q[k] = x; q[k + 1] = y; q[k + 2] = z; q[k + 3] = w;
}
// up = exactly u, right = as near to r as that allows
function upRight(q, k, ux, uy, uz, rx, ry, rz) {
  let l = Math.hypot(ux, uy, uz) || 1; ux /= l; uy /= l; uz /= l;
  l = rx * ux + ry * uy + rz * uz; rx -= ux * l; ry -= uy * l; rz -= uz * l; l = Math.hypot(rx, ry, rz);
  if (l < 1e-4) { rx = uy; ry = uz; rz = ux; const d = rx * ux + ry * uy + rz * uz; rx -= ux * d; ry -= uy * d; rz -= uz * d; l = Math.hypot(rx, ry, rz) || 1; }
  rx /= l; ry /= l; rz /= l;
  axes(q, k, rx, ry, rz, ux, uy, uz, ry * uz - rz * uy, rz * ux - rx * uz, rx * uy - ry * ux);
}
// a bone that hangs along -y and points along d, its front (-z) towards f, or towards g if f says nothing
function hang(q, k, dx, dy, dz, fx, fy, fz, gx, gy, gz) {
  const l = Math.hypot(dx, dy, dz) || 1, ux = -dx / l, uy = -dy / l, uz = -dz / l;
  let d = fx * ux + fy * uy + fz * uz; fx -= ux * d; fy -= uy * d; fz -= uz * d;
  if (Math.hypot(fx, fy, fz) < 1e-3) { d = gx * ux + gy * uy + gz * uz; fx = gx - ux * d; fy = gy - uy * d; fz = gz - uz * d; }
  // right = up x back, back = -front
  upRight(q, k, ux, uy, uz, uy * -fz - uz * -fy, uz * -fx - ux * -fz, ux * -fy - uy * -fx);
}

// ---------- points, distances, the ground ----------
class Points {
  constructor(n, blocks) {
    this.n = n; this.p = new Float64Array(n * 3); this.q = new Float64Array(n * 3); this.r = new Float64Array(n).fill(0.06); this.w = new Float64Array(n).fill(1);
    this.links = []; this.all = blocks || []; this.near = null; this.acc = 0; this.t = 0; this.quiet = 0; this.rest = false;
  }
  put(i, x, y, z) { const k = i * 3; this.p[k] = this.q[k] = x; this.p[k + 1] = this.q[k + 1] = y; this.p[k + 2] = this.q[k + 2] = z; }
  gap(a, b) { const p = this.p; a *= 3; b *= 3; return Math.hypot(p[a] - p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2]); }
  // between lo and hi of what it is now (or of d); hard 0..1
  link(a, b, lo = 1, hi = 1, d = this.gap(a, b), hard = 1) { const l = { a, b, lo: lo * d, hi: hi * d, hard }; this.links.push(l); return l; }
  kick(i, x, y, z) { const k = i * 3; this.q[k] -= x * H; this.q[k + 1] -= y * H; this.q[k + 2] -= z * H; this.wake(); }
  wake() { this.rest = false; this.t = Math.min(this.t, LONG - 1.5); this.quiet = 0; this.near = null; }
  // only the boxes around it count
  around() { const x = this.p[0], z = this.p[2]; this.near = this.all.filter(b => x > b.x0 - 5 && x < b.x1 + 5 && z > b.z0 - 5 && z < b.z1 + 5); }
  update(dt) {
    if (this.rest) return false;
    this.acc = Math.min(this.acc + dt, 0.1);
    while (this.acc >= H && !this.rest) { this.acc -= H; this.step(); }
    return true;
  }
  settle() { for (let i = 0; i < 260 && !this.rest; i++) this.step(); this.rest = true; }
  step() {
    const { p, q, r, w, n } = this;
    if (!this.near) this.around();
    let most = 0;
    for (let i = 0; i < n * 3; i += 3) {
      let x = p[i] - q[i], y = p[i + 1] - q[i + 1], z = p[i + 2] - q[i + 2]; const l = Math.hypot(x, y, z);
      if (!Number.isFinite(l)) { this.broken = this.rest = true; return; }       // never seen, but a body must not vanish or take the frame with it
      most = Math.max(most, l);
      const k = l > FAST ? FAST / l : 0.992; x *= k; y *= k; z *= k;
      q[i] = p[i]; q[i + 1] = p[i + 1]; q[i + 2] = p[i + 2];
      p[i] += x; p[i + 1] += y - G * H * H; p[i + 2] += z;
    }
    for (let k = 0; k < TURNS; k++) {
      for (const c of this.links) {
        const a = c.a * 3, b = c.b * 3, x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2], d = Math.hypot(x, y, z) || 1e-6, to = d < c.lo ? c.lo : d > c.hi ? c.hi : d;
        if (to === d) continue;
        const m = (d - to) / d / (w[c.a] + w[c.b]) * c.hard, ma = m * w[c.a], mb = m * w[c.b];
        p[a] += x * ma; p[a + 1] += y * ma; p[a + 2] += z * ma; p[b] -= x * mb; p[b + 1] -= y * mb; p[b + 2] -= z * mb;
      }
      if (this.shape && k % 4 === 0) this.shape();
      for (let i = 0; i < n; i++) this.out(i * 3, r[i], k === TURNS - 1);
    }
    this.t += H; this.quiet = this.t > 0.8 && most < QUIET + G * H * H * 0.4 ? this.quiet + H : 0;
    if (this.quiet > 0.35 || this.t > LONG) this.rest = true;
  }
  // out of the ground and out of the boxes; the last pass also brakes what slides
  out(i, r, last) {
    const { p, q } = this;
    // no bounce, and what started a little too deep comes out without a jump
    if (p[i + 1] < r + 1e-4) { p[i + 1] = Math.max(r, p[i + 1]); if (last) { this.rub(i, 0.35); q[i + 1] = Math.max(q[i + 1], p[i + 1]); } }
    for (const b of this.near) {
      if (p[i + 1] >= b.h + r || p[i] <= b.x0 - r || p[i] >= b.x1 + r || p[i + 2] <= b.z0 - r || p[i + 2] >= b.z1 + r) continue;
      const l = p[i] - b.x0 + r, ri = b.x1 + r - p[i], f = p[i + 2] - b.z0 + r, k = b.z1 + r - p[i + 2], up = b.h + r - p[i + 1], m = Math.min(l, ri, f, k);
      if (up < m || q[i + 1] >= b.h + r - 0.02) { p[i + 1] = b.h + r; if (last) { this.rub(i, 0.35); q[i + 1] = Math.max(q[i + 1], p[i + 1]); } }
      else { if (m === l) p[i] = b.x0 - r; else if (m === ri) p[i] = b.x1 + r; else if (m === f) p[i + 2] = b.z0 - r; else p[i + 2] = b.z1 + r; if (last) { this.rub(i, 0.2); const c = m === l || m === ri ? i : i + 2; q[c] = p[c]; } }
    }
  }
  rub(i, k) { const { p, q } = this; q[i] += (p[i] - q[i]) * k; q[i + 1] += (p[i + 1] - q[i + 1]) * k; q[i + 2] += (p[i + 2] - q[i + 2]) * k; }
}

// ---------- a whole body ----------
// The thirteen bones as everywhere (world/zombies.js): 0 pelvis, 1 chest, 2 head, 3 4 upper arms, 5 6 forearms, 7 8 thighs,
// 9 10 shins, 11 12 feet, the right one first. wp: their joints, wq: how they are turned, both in the world.
export class Ragdoll extends Points {
  constructor(K, size, wp, wq, blocks, vx = 0, vz = 0) {
    super(15, blocks);
    this.K = K; this.s = size;
    const at = (i, b, x, y, z) => { rotX(wq, b * 4, x * size, y * size, z * size); this.put(i, wp[b * 3] + O[0], wp[b * 3 + 1] + O[1], wp[b * 3 + 2] + O[2]); };
    at(W, 1, 0, 0, 0); at(N, 1, 0, K.neck, 0); at(HD, 2, 0, K.head, 0);
    at(SR, 1, K.wide, K.sh, 0); at(SL, 1, -K.wide, K.sh, 0); at(ER, 3, 0, -K.upper, 0); at(EL, 4, 0, -K.upper, 0); at(HR, 5, 0, -K.fore, 0); at(HL, 6, 0, -K.fore, 0);
    at(PR, 0, K.legX, 0, 0); at(PL, 0, -K.legX, 0, 0); at(KR, 7, 0, -K.thigh, 0); at(KL, 8, 0, -K.thigh, 0); at(AR, 9, 0, -K.shin, 0); at(AL, 10, 0, -K.shin, 0);
    for (let i = 0; i < 15; i++) { this.q[i * 3] -= vx * H; this.q[i * 3 + 2] -= vz * H; }
    const s = size, set = (v, ...list) => { for (const i of list) this.r[i] = v * s; }, heavy = (v, ...list) => { for (const i of list) this.w[i] = v; };
    set(K.td * 0.92, W, N, SR, SL, PR, PL); set(K.hw * 0.85, HD); set(K.aw, ER, EL, HR, HL); set(K.lw, KR, KL); set(K.ankle * 0.9, AR, AL);
    heavy(0.45, W, N, SR, SL, PR, PL); heavy(0.8, HD, KR, KL);
    // bones and the two stiff plates of the trunk
    const D = (x, y) => Math.hypot(x, y) * s;
    this.link(W, N, 1, 1, K.neck * s); this.link(N, HD, 1, 1, K.head * s); this.link(SR, SL, 1, 1, 2 * K.wide * s); this.link(PR, PL, 1, 1, 2 * K.legX * s);
    for (const S of [SR, SL]) { this.link(W, S, 1, 1, D(K.wide, K.sh)); this.link(N, S, 1, 1, D(K.wide, K.neck - K.sh)); }
    for (const P of [PR, PL]) this.link(W, P, 1, 1, D(K.legX, K.waist));
    for (const [a, b, l] of [[SR, ER, K.upper], [SL, EL, K.upper], [ER, HR, K.fore], [EL, HL, K.fore], [PR, KR, K.thigh], [PL, KL, K.thigh], [KR, AR, K.shin], [KL, AL, K.shin]]) this.link(a, b, 1, 1, l * s);
    // how far it bends and twists
    const up = K.waist + K.sh;
    for (const [S, P, o] of [[SR, PR, K.wide - K.legX], [SL, PL, K.wide - K.legX], [SR, PL, K.wide + K.legX], [SL, PR, K.wide + K.legX]]) this.link(S, P, 0.7, 1.08, D(o, up), 0.6);
    for (const P of [PR, PL]) this.link(N, P, 0.72, 1.02, D(K.legX, K.waist + K.neck), 0.6);
    this.neck = [SR, SL].map(S => this.link(HD, S, 0.78, 1.16, D(K.wide, K.neck - K.sh + K.head), 0.5)); this.neck.push(this.link(HD, W, 0.86, 1.01, (K.neck + K.head) * s, 0.5));
    for (const [S, X] of [[SR, HR], [SL, HL]]) this.link(S, X, 0.36, 1, (K.upper + K.fore) * s);
    for (const [P, A] of [[PR, AR], [PL, AL]]) this.link(P, A, 0.42, 0.998, (K.thigh + K.shin) * s);
    for (const k of [KR, KL]) this.link(N, k, 0.42, 9, (K.waist + K.neck + K.thigh) * s, 0.5);
    this.link(KR, KL, 1, 9, K.lw * 1.9 * s, 0.5); this.link(AR, AL, 1, 9, K.lw * 1.5 * s, 0.5);
    for (const e of [ER, EL, HR, HL]) this.link(W, e, 1, 9, (K.tw + K.aw) * 0.9 * s, 0.4);
    this.loose = false;
  }
  // knees bend forwards and elbows backwards
  shape() {
    const p = this.p, front = (a, b, m1, m2) => {              // the front of a plate: up x right
      a *= 3; b *= 3; const ux = m2[0] - m1[0], uy = m2[1] - m1[1], uz = m2[2] - m1[2], rx = p[a] - p[b], ry = p[a + 1] - p[b + 1], rz = p[a + 2] - p[b + 2];
      let x = uy * rz - uz * ry, y = uz * rx - ux * rz, z = ux * ry - uy * rx; const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l];
    }, at = i => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]], mid = (a, b) => [0, 1, 2].map(c => (p[a * 3 + c] + p[b * 3 + c]) / 2);
    const hip = front(PR, PL, mid(PR, PL), at(W)), chest = front(SR, SL, at(W), at(N));
    const push = (a, m, b, f, sign) => {
      a *= 3; m *= 3; b *= 3;
      const d = ((p[m] - (p[a] + p[b]) / 2) * f[0] + (p[m + 1] - (p[a + 1] + p[b + 1]) / 2) * f[1] + (p[m + 2] - (p[a + 2] + p[b + 2]) / 2) * f[2]) * sign;
      if (d >= 0) return;
      for (let c = 0; c < 3; c++) { const v = f[c] * sign * -d * 0.35; p[m + c] += v; p[a + c] -= v / 2; p[b + c] -= v / 2; }
    };
    push(PR, KR, AR, hip, 1); push(PL, KL, AL, hip, 1); push(SR, ER, HR, chest, -1); push(SL, EL, HL, chest, -1);
  }
  // a blow. part: 0 body, 1 head, 2 3 arms, 4 5 legs (right, left); (x, z) its direction, f in m/s
  impulse(part, x, z, f) {
    const l = Math.hypot(x, z); if (l > 1e-3) { x /= l; z /= l; } else { x = z = 0; }
    const hit = [[W, N, SR, SL], [HD, N], [SR, ER, HR], [SL, EL, HL], [PR, KR, AR], [PL, KL, AL]][part] || [W, N], big = part === 1 ? 1.5 : part ? 1.1 : 1;
    for (let i = 0; i < 15; i++) { const k = i >= KR ? 0.05 : i >= PR ? 0.3 : 0.45; this.kick(i, x * f * k, f * 0.08, z * f * k); }
    for (const i of hit) this.kick(i, x * f * 0.6 * big, f * 0.16, z * f * 0.6 * big);
    if (part === 1 && !this.loose) { this.loose = true; for (const c of this.neck) { c.lo *= 0.75; c.hi *= 1.12; c.hard = 0.25; } }
  }
  // an arm or leg is off: its points weigh nothing any more. i as in z.limbs: 0 right arm, 1 left arm, 2 right leg, 3 left leg
  cut(i) { const k = [HR, HL, AR, AL][i]; this.r[k] = 0.012; this.w[k] = 3; }
  // the bones as they lie now
  bones(wp, wq) {
    if (this.broken) return;
    const p = this.p, set = (b, x, y, z) => { wp[b * 3] = x; wp[b * 3 + 1] = y; wp[b * 3 + 2] = z; }, copy = (b, i) => set(b, p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
    const d = (a, b, c) => p[b * 3 + c] - p[a * 3 + c];
    set(0, (p[27] + p[30]) / 2, (p[28] + p[31]) / 2, (p[29] + p[32]) / 2); copy(1, W); copy(2, N);
    upRight(wq, 0, p[0] - wp[0], p[1] - wp[1], p[2] - wp[2], d(PL, PR, 0), d(PL, PR, 1), d(PL, PR, 2));
    upRight(wq, 4, d(W, N, 0), d(W, N, 1), d(W, N, 2), d(SL, SR, 0), d(SL, SR, 1), d(SL, SR, 2));
    upRight(wq, 8, d(N, HD, 0), d(N, HD, 1), d(N, HD, 2), d(SL, SR, 0), d(SL, SR, 1), d(SL, SR, 2));
    const front = b => { rotX(wq, b * 4, 0, 0, -1); return [O[0], O[1], O[2]]; }, up = b => { rotX(wq, b * 4, 0, 1, 0); return [O[0], O[1], O[2]]; }, cf = front(1), cu = up(1), hf = front(0), hu = up(0);
    for (let k = 0; k < 2; k++) {
      const S = SR + k, E = ER + k, Q = HR + k, P = PR + k, K = KR + k, A = AR + k, m = c => (p[S * 3 + c] + p[Q * 3 + c]) / 2 - p[E * 3 + c], j = c => p[K * 3 + c] - (p[P * 3 + c] + p[A * 3 + c]) / 2;
      copy(3 + k, S); copy(5 + k, E); copy(7 + k, P); copy(9 + k, K); copy(11 + k, A);
      const ax = m(0) * 4 + cf[0] * 0.2, ay = m(1) * 4 + cf[1] * 0.2, az = m(2) * 4 + cf[2] * 0.2, lx = j(0) * 4 + hf[0] * 0.2, ly = j(1) * 4 + hf[1] * 0.2, lz = j(2) * 4 + hf[2] * 0.2;
      hang(wq, (3 + k) * 4, d(S, E, 0), d(S, E, 1), d(S, E, 2), ax, ay, az, ...cu); hang(wq, (5 + k) * 4, d(E, Q, 0), d(E, Q, 1), d(E, Q, 2), ax, ay, az, ...cu);
      hang(wq, (7 + k) * 4, d(P, K, 0), d(P, K, 1), d(P, K, 2), lx, ly, lz, ...hu); hang(wq, (9 + k) * 4, d(K, A, 0), d(K, A, 1), d(K, A, 2), lx, ly, lz, ...hu);
      // the foot hangs a little: 25 degrees further than the shin (a turn about its own x)
      const s = -0.216, c = 0.976, a = (9 + k) * 4, b = (11 + k) * 4, x = wq[a], y = wq[a + 1], z = wq[a + 2], w = wq[a + 3];
      wq[b] = x * c + w * s; wq[b + 1] = y * c + z * s; wq[b + 2] = z * c - y * s; wq[b + 3] = w * c - x * s;
    }
  }
}

// ---------- a cut-off arm or leg ----------
// two points: where it was cut and its other end. wp, wq: joint and turn of the bone; long, r in m
export class Piece extends Points {
  constructor(wp, wq, b, long, r, blocks, x, z) {
    super(2, blocks);
    this.long = long;
    rotX(wq, b * 4, 0, -long, 0);
    this.put(0, wp[b * 3], wp[b * 3 + 1], wp[b * 3 + 2]); this.put(1, wp[b * 3] + O[0], wp[b * 3 + 1] + O[1], wp[b * 3 + 2] + O[2]);
    rotX(wq, b * 4, 0, 0, -1); this.f = [O[0], O[1], O[2]];
    this.r.fill(r); this.link(0, 1, 1, 1, long);
    this.kick(0, x * 1.6, 1.9, z * 1.6); this.kick(1, x * 0.5, 0.9, z * 0.5);
  }
  // writes the bone at b, and at foot (if there is one) what sits on its end
  bones(wp, wq, b, foot = -1) {
    if (this.broken) return;
    const p = this.p, f = this.f;
    for (let c = 0; c < 3; c++) wp[b * 3 + c] = p[c];
    hang(wq, b * 4, p[3] - p[0], p[4] - p[1], p[5] - p[2], f[0], f[1], f[2], 0, 1, 0);
    rotX(wq, b * 4, 0, 0, -1); f[0] = O[0]; f[1] = O[1]; f[2] = O[2];
    if (foot < 0) return;
    for (let c = 0; c < 3; c++) wp[foot * 3 + c] = p[3 + c];
    for (let c = 0; c < 4; c++) wq[foot * 4 + c] = wq[b * 4 + c];
  }
}
