// Blast physics for the test range. Pure functions, no three.js, so they can be tested headless.
// Units: metres, seconds, kilograms of TNT, kPa, joules. Real formulas (see design.md 7.4b):
//  - Kinney-Graham overpressure and positive-phase fits in scaled distance Z = R / W^(1/3)
//  - Rankine-Hugoniot shock speed from overpressure, integrated for arrival time
//  - Sedov-Taylor fireball growth, Glasstone-style nuclear fireball / cloud scaling
//  - Stefan-Boltzmann radiated power, inverse-square thermal fluence

export const P0 = 101.325;        // kPa, sea-level air
export const C0 = 343;            // m/s, speed of sound
export const RHO = 1.225;         // kg/m3
export const G = 9.81;
export const TNT_J = 4.184e6;     // J per kg TNT
export const KT = 1e6;            // kg TNT per kiloton
export const SIGMA = 5.670e-8;    // Stefan-Boltzmann
export const SURFACE_FACTOR = 1.8; // hemispherical reflection: a surface burst acts like 1.8x the charge in free air

// ---------- formatting helpers (shared by the UI) ----------
export function fmtYield(kg) {
  if (kg >= 1e9) return (kg / 1e9).toFixed(kg >= 1e10 ? 0 : 1) + ' Mt';
  if (kg >= 1e6) return +(kg / 1e6).toPrecision(3) + ' kt';
  if (kg >= 1e3) return +(kg / 1e3).toPrecision(3) + ' t';
  if (kg >= 1) return +kg.toPrecision(3) + ' kg';
  return +(kg * 1000).toPrecision(3) + ' g';
}
export function fmtDist(m) {
  if (m >= 10000) return (m / 1000).toFixed(1) + ' km';
  if (m >= 1000) return (m / 1000).toFixed(2) + ' km';
  if (m >= 10) return m.toFixed(0) + ' m';
  return m.toFixed(1) + ' m';
}
export function fmtTime(s) {
  if (s < 1) return (s * 1000).toFixed(s < 0.01 ? 2 : 0) + ' ms';
  if (s < 120) return s.toFixed(2) + ' s';
  return Math.floor(s / 60) + ' min ' + Math.round(s % 60) + ' s';
}
export function fmtPressure(kpa) {
  const psi = kpa * 0.145038;
  const k = kpa >= 100 ? kpa.toFixed(0) : kpa >= 1 ? kpa.toFixed(1) : kpa.toFixed(3);
  const p = psi >= 10 ? psi.toFixed(0) : psi >= 0.1 ? psi.toFixed(2) : psi.toFixed(4);
  return k + ' kPa / ' + p + ' psi';
}

// ---------- blast wave ----------
// Kinney & Graham (1985), free-air incident overpressure, Z in m/kg^(1/3). Returns kPa.
export function overpressureZ(Z) {
  Z = Math.max(Z, 0.05);
  const a = 808 * (1 + (Z / 4.5) ** 2);
  const b = Math.sqrt(1 + (Z / 0.048) ** 2) * Math.sqrt(1 + (Z / 0.32) ** 2) * Math.sqrt(1 + (Z / 1.35) ** 2);
  return P0 * a / b;
}
// Kinney & Graham positive phase duration. Returns seconds for charge W (kg, already reflection-scaled).
export function positivePhaseZ(Z, W) {
  Z = Math.max(Z, 0.05);
  const num = 980 * (1 + (Z / 0.54) ** 10);
  const den = (1 + (Z / 0.02) ** 3) * (1 + (Z / 0.74) ** 6) * Math.sqrt(1 + (Z / 6.9) ** 2);
  return (num / den) * Math.cbrt(W) / 1000;
}
// Rankine-Hugoniot for air (gamma 1.4): shock front speed from overpressure.
export function shockSpeed(ps) {
  return C0 * Math.sqrt(1 + (2.4 / 2.8) * ps / P0);
}
// Peak dynamic (wind) pressure behind the front, kPa, and the matching wind speed.
export function dynamicPressure(ps) {
  return 2.5 * ps * ps / (7 * P0 + ps);
}
export function blastWind(ps) {
  const q = dynamicPressure(ps) * 1000;
  return Math.sqrt(2 * q / RHO);
}
// Friedlander waveform: pressure at time tau after arrival.
export function friedlander(ps, td, tau) {
  if (tau < 0) return 0;
  const x = tau / td;
  const b = 1.2;
  return ps * (1 - x) * Math.exp(-b * x); // goes slightly negative after td: the suction phase
}

// ---------- thermal ----------
export function blackbodyEfficacy(T) { // lumens per watt, rough fit of a blackbody's luminous efficacy
  if (T < 700) return 0;
  const x = Math.log(T / 6600) / 0.8;
  return 95 * Math.exp(-x * x);
}
// Blackbody colour (sRGB 0..1), Tanner Helland's fit. Same as the GLSL version in fx/glsl.js.
export function blackbodyRGB(T) {
  const t = Math.min(Math.max(T, 800), 40000) / 100;
  let r, g, b;
  if (t <= 66) { r = 1; g = 0.3900816 * Math.log(t) - 0.6318414; }
  else { r = 1.292936 * Math.pow(t - 60, -0.1332047); g = 1.1298909 * Math.pow(t - 60, -0.0755148); }
  if (t >= 66) b = 1; else if (t <= 19) b = 0; else b = 0.5432068 * Math.log(t - 10) - 1.1962541;
  const c = v => Math.min(Math.max(v, 0), 1);
  return [c(r), c(g), c(b)];
}
// Clear desert air: transmittance over a path.
export function transmittance(R) { return Math.exp(-R / 40000); }

// ---------- the item model ----------
// kind: 'he' (conventional), 'fuel' (fuel-air / hydrocarbon fireball), 'nuclear', 'firework'
// yieldKg: TNT equivalent of the whole energy release
export function makeBlast(item) {
  const kind = item.kind;
  const W = item.yieldKg;                         // total, kg TNT
  const E = W * TNT_J;                            // joules
  const blastFrac = kind === 'nuclear' ? 0.5 : kind === 'fuel' ? 0.4 : 1.0;
  const thermFrac = kind === 'nuclear' ? 0.35 : kind === 'fuel' ? 0.25 : kind === 'firework' ? 0.05 : 0.03;
  const airburst = (item.burstHeight || 0) > 0;
  const Wb = W * blastFrac * (airburst ? 1 : SURFACE_FACTOR); // effective free-air charge for the fits
  const cbW = Math.cbrt(Wb);
  const kt = W / KT;
  const B = { item, kind, W, E, blastFrac, thermFrac, Wb, cbW, kt, airburst };

  // Fireball
  if (kind === 'nuclear') {
    B.fbRmax = 70 * Math.pow(kt, 0.4);            // Glasstone: R(ft) = 230 W^0.4
    B.tMin = 0.0025 * Math.pow(kt, 0.36);         // first temperature minimum (breakaway)
    B.t2max = 0.032 * Math.sqrt(kt);              // second thermal maximum
    B.fbLife = 12 * B.t2max + 2;                  // luminous phase
    B.emissivity = 1;
  } else if (kind === 'fuel') {
    const fuelKg = item.fuelKg || W * 2;
    B.fbRmax = 2.9 * Math.cbrt(fuelKg);           // CCPS: D = 5.8 M^(1/3)
    B.fbLife = 0.45 * Math.cbrt(fuelKg) + 0.3;    // CCPS: t = 0.45 M^(1/3)
    B.emissivity = 0.35;
    B.fuelKg = fuelKg;
  } else {
    B.fbRmax = 1.6 * Math.cbrt(Math.max(W, 1e-4));
    B.fbLife = 0.09 * Math.cbrt(Math.max(W, 1e-4)) + 0.04;
    B.emissivity = 0.15;
  }
  // Time when the Sedov-Taylor sphere reaches the max fireball radius.
  B.tGrow = Math.sqrt(Math.pow(B.fbRmax / 1.033, 5) * RHO / Math.max(E * blastFrac, 1));
  if (kind === 'fuel') B.tGrow = B.fbLife * 0.25; // a deflagration grows slower than a detonation

  // Cloud: top height H (m) and initial rise speed
  if (kind === 'nuclear') {
    B.cloudTop = 1000 * logInterp(kt, [[0.001, 1.2], [0.01, 2.2], [0.1, 3.6], [1, 5.6], [10, 9.5], [100, 15], [1000, 21], [10000, 35], [50000, 62], [100000, 72]]);
    B.riseV = 45 * Math.pow(kt, 0.11);
  } else if (kind === 'fuel') {
    B.cloudTop = 30 * Math.pow(B.fuelKg, 0.3) + 20;
    B.riseV = 8 * Math.pow(B.fuelKg, 0.12);
  } else {
    B.cloudTop = 18 * Math.pow(Math.max(W, 0.001), 0.3) + 2;
    B.riseV = 6 * Math.pow(Math.max(W, 0.001), 0.15);
  }
  B.riseTau = B.cloudTop / B.riseV;
  B.mushroom = kind === 'nuclear' || W >= 1000 || (kind === 'fuel' && B.fuelKg >= 500);

  // Crater (surface bursts). Sand: wide and shallow.
  if (airburst || kind === 'firework') { B.craterR = 0; B.craterD = 0; }
  else if (kind === 'nuclear') { B.craterR = 0.3 * cbW / Math.cbrt(SURFACE_FACTOR); B.craterD = B.craterR * 0.38; }
  else if (kind === 'fuel') { B.craterR = 0.15 * cbW; B.craterD = B.craterR * 0.15; }
  else { B.craterR = 0.5 * Math.cbrt(W); B.craterD = B.craterR * 0.4; }
  B.craterTime = kind === 'nuclear' ? 0.5 * Math.sqrt(B.craterR / G) * 4 : Math.sqrt(Math.max(B.craterR, 0.01) / G) * 1.5;

  // Ground marks
  B.glassR = kind === 'nuclear' && !airburst ? 0.8 * B.fbRmax : 0;
  B.scorchR = kind === 'nuclear' ? radiusForFluence(B, 1.0e6) : (airburst ? 0 : B.fbRmax * (kind === 'fuel' ? 1.6 : 1.4));

  // Shock table: radius vs time, built by integrating dr / U(r)
  B.shock = buildShockTable(B);
  // Danger rings (design 11d-3): red = would be hurt badly, yellow = injury
  B.redR = Math.max(radiusForPressure(B, 35), radiusForFluence(B, 3.35e5));
  B.yellowR = Math.max(radiusForPressure(B, 7), radiusForFluence(B, 1.26e5), B.redR * 1.2);
  return B;
}

function logInterp(x, table) {
  const lx = Math.log(x);
  if (x <= table[0][0]) return table[0][1] * Math.pow(x / table[0][0], 0.25);
  for (let i = 1; i < table.length; i++) {
    if (x <= table[i][0]) {
      const a = Math.log(table[i - 1][0]), b = Math.log(table[i][0]);
      const f = (lx - a) / (b - a);
      return Math.exp(Math.log(table[i - 1][1]) * (1 - f) + Math.log(table[i][1]) * f);
    }
  }
  const last = table[table.length - 1];
  return last[1] * Math.pow(x / last[0], 0.1);
}

export function scaledDistance(B, R) { return R / B.cbW; }
export function overpressureAt(B, R) { return overpressureZ(R / B.cbW); }
export function positivePhaseAt(B, R) { return positivePhaseZ(R / B.cbW, B.Wb); }
export function fluenceAt(B, R) {
  R = Math.max(R, B.fbRmax);
  return B.thermFrac * B.E * transmittance(R) / (4 * Math.PI * R * R);
}

function bisect(f, target, lo, hi) { // f decreasing in R
  if (f(lo) < target) return 0;
  for (let i = 0; i < 60; i++) {
    const mid = Math.sqrt(lo * hi);
    if (f(mid) > target) lo = mid; else hi = mid;
  }
  return Math.sqrt(lo * hi);
}
export function radiusForPressure(B, kpa) { return bisect(R => overpressureAt(B, R), kpa, B.cbW * 0.05, B.cbW * 2000); }
export function radiusForFluence(B, q) { return bisect(R => fluenceAt(B, R), q, Math.max(B.fbRmax, 0.01), 5e6); }

export function buildShockTable(B) {
  const r0 = B.cbW * 0.06, r1 = B.cbW * 600;
  const n = 220;
  const r = new Float64Array(n), t = new Float64Array(n);
  // Start time from Sedov-Taylor at r0 so tiny radii are not instant.
  const Eb = Math.max(B.E * B.blastFrac, 1);
  r[0] = r0; t[0] = Math.sqrt(Math.pow(r0 / 1.033, 5) * RHO / Eb);
  const k = Math.pow(r1 / r0, 1 / (n - 1));
  for (let i = 1; i < n; i++) {
    r[i] = r[i - 1] * k;
    const rm = 0.5 * (r[i] + r[i - 1]);
    t[i] = t[i - 1] + (r[i] - r[i - 1]) / shockSpeed(overpressureAt(B, rm));
  }
  return { r, t, n };
}
// Shock front radius at time t (seconds after detonation)
export function shockRadius(B, time) {
  const s = B.shock;
  if (time <= s.t[0]) return s.r[0] * Math.pow(Math.max(time, 0) / s.t[0], 0.4);
  if (time >= s.t[s.n - 1]) return s.r[s.n - 1] + (time - s.t[s.n - 1]) * C0;
  let lo = 0, hi = s.n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (s.t[m] <= time) lo = m; else hi = m; }
  const f = (time - s.t[lo]) / (s.t[hi] - s.t[lo]);
  return s.r[lo] + f * (s.r[hi] - s.r[lo]);
}
// Time the shock reaches distance R
export function arrivalTime(B, R) {
  const s = B.shock;
  if (R <= s.r[0]) return s.t[0] * Math.pow(R / s.r[0], 2.5);
  if (R >= s.r[s.n - 1]) return s.t[s.n - 1] + (R - s.r[s.n - 1]) / C0;
  let lo = 0, hi = s.n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (s.r[m] <= R) lo = m; else hi = m; }
  const f = (R - s.r[lo]) / (s.r[hi] - s.r[lo]);
  return s.t[lo] + f * (s.t[hi] - s.t[lo]);
}

// ---------- fireball state over time ----------
// Returns { R, T } : radius (m) and surface temperature (K)
export function fireballState(B, t) {
  let R, T;
  if (t <= 0) return { R: 0, T: 0 };
  const grow = Math.min(1, Math.pow(t / B.tGrow, 0.4));
  R = B.fbRmax * grow;
  if (B.kind === 'nuclear') {
    if (t < B.tMin) {
      T = 3000 + 60000 * Math.exp(-t / (B.tMin * 0.12)); // first pulse: very short, very hot
    } else if (t < B.t2max) {
      const f = Math.log(t / B.tMin) / Math.log(B.t2max / B.tMin);
      T = 3000 + 4700 * smooth(f);                        // fireball turns transparent again: second max
    } else {
      T = 7700 * Math.pow(t / B.t2max, -0.55);
    }
    R *= 1 + 0.12 * Math.min(1, Math.max(0, t / B.t2max - 1) / 10);
  } else if (B.kind === 'fuel') {
    const f = t / B.fbLife;
    T = f < 1 ? 1450 - 250 * f : 1200 * Math.exp(-(f - 1) * 3);
    R *= 1 + 0.25 * Math.min(f, 1.5);
  } else {
    const f = t / B.fbLife;
    T = 3300 * Math.exp(-f * 1.4);
  }
  return { R, T: Math.max(T, 0) };
}
function smooth(x) { x = Math.min(Math.max(x, 0), 1); return x * x * (3 - 2 * x); }

// Radiated power (W) by Stefan-Boltzmann, capped by the energy actually available.
export function radiatedPower(B, t) {
  const { R, T } = fireballState(B, t);
  if (R <= 0 || T < 600) return 0;
  const p = B.emissivity * SIGMA * T ** 4 * 4 * Math.PI * R * R;
  const cap = B.thermFrac * B.E / Math.max(B.fbLife * 0.15, t * 2, 1e-3) * 1.5;
  return Math.min(p, cap);
}
// Luminous intensity (candela) of the fireball
export function luminousIntensity(B, t) {
  const { T } = fireballState(B, t);
  return radiatedPower(B, t) * blackbodyEfficacy(T) / (4 * Math.PI);
}

// ---------- cloud ----------
// Cap centre height and radius over time. t measured from detonation.
export function cloudState(B, t) {
  const fb = fireballState(B, t);
  const tLift = B.kind === 'nuclear' ? B.t2max * 2 : B.fbLife * 0.3;
  const tt = Math.max(0, t - tLift);
  const Hc = B.cloudTop * 0.82;
  const h0 = B.fbRmax * (B.airburst ? 1 : 0.9) + (B.item.burstHeight || 0);
  const k = 1 - Math.exp(-tt / B.riseTau);
  const h = h0 + (Hc - h0) * k;
  const vRise = (Hc - h0) / B.riseTau * Math.exp(-tt / B.riseTau);
  const spread = B.cloudTop > 14000 ? 1 + 0.9 * Math.min(1, Math.max(0, tt / B.riseTau - 0.8)) : 1;
  const capR = (B.fbRmax * 1.05 + 0.28 * B.cloudTop * Math.pow(k, 1.2)) * spread;
  return { h, vRise, capR, k, tLift, fbR: fb.R };
}

// ---------- observer ----------
// What happens to someone standing at distance R
export function observerReport(B, R) {
  const ps = overpressureAt(B, R);
  const q = fluenceAt(B, R);
  const spl = 20 * Math.log10(Math.max(ps * 1000, 1e-9) / 20e-6);
  let status = 'SAFE';
  if (ps > 100 || q > 6.3e5) status = 'LETHAL';
  else if (ps > 14 || q > 1.26e5) status = 'INJURY';
  else if (ps > 0.2 || spl > 140) status = 'HEARING';
  return {
    R, ps, q, spl, status,
    Z: R / B.cbW,
    td: positivePhaseAt(B, R),
    tArr: arrivalTime(B, R),
    wind: blastWind(ps),
  };
}
