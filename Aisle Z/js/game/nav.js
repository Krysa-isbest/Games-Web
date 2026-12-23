// Finding the way on the street (design 13.3). Pure rules, no three.js. For every place somebody walks to there is one map of
// distances over all square metres (a "field"); any number of zombies follow it downhill. That is cheaper than a path for each.
const R = 0.36;                                              // how far a body keeps from walls, metres
const FAR = 65535, KEEP = 48;                                // fields kept
const STEPS = [[1, 0, 5], [-1, 0, 5], [0, 1, 5], [0, -1, 5], [1, 1, 7], [1, -1, 7], [-1, 1, 7], [-1, -1, 7]];

// does the line from a to b meet the box? Both 0..1 along the line, y only when the box has a height to look over
function crosses(ax, az, bx, bz, x0, z0, x1, z1, ay = 0, by = 0, h = Infinity) {
  let t0 = 0, t1 = 1;
  for (const [p, d, lo, hi] of [[ax, bx - ax, x0, x1], [az, bz - az, z0, z1]]) {
    if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) return false; continue; }
    let a = (lo - p) / d, b = (hi - p) / d;
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    if (t0 > t1) return false;
  }
  return Math.min(ay + (by - ay) * t0, ay + (by - ay) * t1) < h;       // the line passes over it
}

export class Nav {
  constructor(L) {
    this.w = L.w; this.h = L.h; this.blocks = L.blocks;
    this.shut = new Uint8Array(this.w * this.h);
    for (const b of L.blocks) {
      for (let z = Math.max(0, Math.floor(b.z0 - R)); z <= Math.min(this.h - 1, Math.ceil(b.z1 + R)); z++) for (let x = Math.max(0, Math.floor(b.x0 - R)); x <= Math.min(this.w - 1, Math.ceil(b.x1 + R)); x++)
        if (x + 0.5 > b.x0 - R && x + 0.5 < b.x1 + R && z + 0.5 > b.z0 - R && z + 0.5 < b.z1 + R) this.shut[z * this.w + x] = 1;
    }
    this.fields = new Map();                                  // cell -> distances, the one used last at the end
  }
  cell(x, z) { return Math.max(0, Math.min(this.h - 1, Math.floor(z))) * this.w + Math.max(0, Math.min(this.w - 1, Math.floor(x))); }
  free(x, z) { return !this.shut[this.cell(x, z)]; }
  // nobody in the way for a body walking straight from a to b?
  clear(ax, az, bx, bz) {
    for (const b of this.blocks) if (crosses(ax, az, bx, bz, b.x0 - R * 0.9, b.z0 - R * 0.9, b.x1 + R * 0.9, b.z1 + R * 0.9)) return false;
    return true;
  }
  // can eyes at a see b? Low things do not hide what is behind them
  sees(ax, ay, az, bx, by, bz) {
    for (const b of this.blocks) if (b.h > 0.6 && crosses(ax, az, bx, bz, b.x0, b.z0, b.x1, b.z1, ay, by, b.h)) return false;
    return true;
  }
  fieldTo(x, z) {
    const goal = this.cell(x, z), old = this.fields.get(goal);
    if (old) { this.fields.delete(goal); this.fields.set(goal, old); return old; }
    const w = this.w, h = this.h, f = new Uint16Array(w * h).fill(FAR), rings = [[]];
    const put = (c, d) => { if (d < f[c]) { f[c] = d; (rings[d] ||= []).push(c); } };
    if (!this.shut[goal]) put(goal, 0);
    else {                                                    // somebody stands on a car or right at a wall: the free places around it
      const gx = goal % w, gz = Math.floor(goal / w);
      for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) { const X = gx + dx, Z = gz + dz; if (X >= 0 && Z >= 0 && X < w && Z < h && !this.shut[Z * w + X]) put(Z * w + X, Math.round(Math.hypot(dx, dz) * 5)); }
    }
    for (let d = 0; d < rings.length; d++) for (const c of rings[d] || []) {
      if (f[c] !== d) continue;
      const cx = c % w, cz = (c - cx) / w;
      for (const [dx, dz, cost] of STEPS) {
        const X = cx + dx, Z = cz + dz;
        if (X < 0 || Z < 0 || X >= w || Z >= h || this.shut[Z * w + X]) continue;
        if (dx && dz && (this.shut[cz * w + X] || this.shut[Z * w + cx])) continue;       // not through a corner
        put(Z * w + X, d + cost);
      }
    }
    this.fields.set(goal, f);
    if (this.fields.size > KEEP) this.fields.delete(this.fields.keys().next().value);
    return f;
  }
  // where to walk next to get from here to there: the farthest point of the way that is in a straight line, or null
  next(x, z, gx, gz) {
    if (this.clear(x, z, gx, gz)) return { x: gx, z: gz };
    const f = this.fieldTo(gx, gz), w = this.w;
    let c = this.cell(x, z), best = null;
    for (let n = 0; n < 7; n++) {
      const cx = c % w, cz = (c - cx) / w;
      let to = -1, d = f[c];
      for (const [dx, dz] of STEPS) {
        const X = cx + dx, Z = cz + dz;
        if (X < 0 || Z < 0 || X >= w || Z >= this.h || f[Z * w + X] >= d) continue;
        if (dx && dz && (this.shut[cz * w + X] || this.shut[Z * w + cx])) continue;
        d = f[Z * w + X]; to = Z * w + X;
      }
      if (to < 0) break;
      c = to;
      const p = { x: c % w + 0.5, z: Math.floor(c / w) + 0.5 };
      if (best && !this.clear(x, z, p.x, p.z)) break;
      best = p;
    }
    return best;
  }
  // a body that got into a wall comes out again, by the shortest way. p: {x, z}, moved in place
  push(p, r = R) {
    for (const b of this.blocks) {
      if (p.x <= b.x0 - r || p.x >= b.x1 + r || p.z <= b.z0 - r || p.z >= b.z1 + r) continue;
      const nx = Math.max(b.x0, Math.min(b.x1, p.x)), nz = Math.max(b.z0, Math.min(b.z1, p.z)), dx = p.x - nx, dz = p.z - nz, d = Math.hypot(dx, dz);
      if (d >= r) continue;
      if (d > 1e-6) { p.x = nx + dx / d * r; p.z = nz + dz / d * r; continue; }
      const out = [[p.x - b.x0, -1, 0], [b.x1 - p.x, 1, 0], [p.z - b.z0, 0, -1], [b.z1 - p.z, 0, 1]].sort((a, c) => a[0] - c[0])[0];
      p.x += out[1] * (out[0] + r); p.z += out[2] * (out[0] + r);
    }
  }
}
