// Seeded random numbers (design 7.1: mulberry32 from roundSeed). Same seed -> same numbers on every client.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// string -> uint32 (FNV-1a), used to fork independent streams so adding a feature later does not shift every number
export function hash32(str, seed = 2166136261) {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}

export class RNG {
  constructor(seed) { this.seed = seed >>> 0; this.next = mulberry32(this.seed); }
  fork(label) { return new RNG(hash32(label, this.seed ^ 0x9E3779B9)); }
  float() { return this.next(); }
  range(a, b) { return a + (b - a) * this.next(); }
  int(a, b) { return a + Math.floor(this.next() * (b - a + 1)); }          // inclusive
  chance(p) { return this.next() < p; }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(this.next() * (i + 1)); const t = arr[i]; arr[i] = arr[j]; arr[j] = t; }
    return arr;
  }
  // weighted pick from [{w, ...}] or with a weight function
  weighted(arr, wf = o => o.w) {
    let sum = 0;
    for (const o of arr) sum += Math.max(0, wf(o));
    if (sum <= 0) return arr.length ? arr[0] : undefined;
    let r = this.next() * sum;
    for (const o of arr) { r -= Math.max(0, wf(o)); if (r < 0) return o; }
    return arr[arr.length - 1];
  }
  // draw k distinct items, probability proportional to weight, without replacement
  drawDistinct(arr, k, wf) {
    const pool = arr.slice(), out = [];
    while (out.length < k && pool.length) {
      const o = this.weighted(pool, wf);
      out.push(o); pool.splice(pool.indexOf(o), 1);
    }
    return out;
  }
}

export function newSeed() {
  const a = new Uint32Array(1);
  (globalThis.crypto || { getRandomValues: x => { x[0] = (Math.random() * 4294967296) >>> 0; return x; } }).getRandomValues(a);
  return a[0] >>> 0;
}
