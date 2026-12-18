// Modern voxel ships (0.2 m blocks): tugboats to cruise ships. Building, destruction, repair, compartments
// that flood through holes, buoyancy, driving (momentum, drift, anchor), the engine room, collisions, fires,
// and the bought deck guns. (The stern crane was removed in v0.6.17: crates are grabbed by swimming.)
import * as THREE from 'three';
import { G, P, clamp, damp, rand, angDiff, MAP_HALF, isGuest, isHost } from './state.js';
import { waveHeight, NORMAL_TEX, SKY } from './ocean.js';
import { groundHeight } from './islands.js';
import { FX, voxelMaterial, VOXEL } from './fx.js';
import { sfx } from './sfx.js';
import { CANNONS, buildMount, cannonOf, poseMount } from './cannons.js';
import { breakOff, planBreak, tickBreak, brokenRemove, flotsam, eachNb, checkSnap } from './wreck.js';

export const VS = VOXEL;           // 0.2 m
const C = 1 / VS;                  // cells per metre
const M = m => Math.round(m * C);  // metres -> cells
const AREA = (0.25 / VS) ** 2;     // how many more blocks cover the same area than at the old 0.25 m size
export const PLANK_FIX = Math.round(60 * AREA);     // blocks one plank can patch
// the plank storage crate in the stern hold: x from the centre line, z = metres from the stern, its size
export const STORAGE = { x: -1.0, z: 1.9, w: 0.9, l: 1.8 };
export const FURN_K = AREA;                          // furniture patch multiplier

// level = unlock level. sup = superstructure from z0 to z1 (fraction of the length, 0 = stern);
// each tier: h = height (m), f / b = front / back inset (m), w = width (fraction of the beam), win = window style.
// shape: b = bottom width, bow = where the bow starts narrowing, st = stern narrowing,
//   rake = how far the stem slopes back at the keel (fraction of the half length), flare = how much fuller the
//   bow gets towards the deck, aft = how far the transom is cut up at the keel (m), bulb = a bulbous bow (its
//   half width as a fraction of the beam's half width).
// hullWin = rows of windows in the hull (y0..y1 m above the keel), fore = raised forecastle at the bow.
// Looks (remaster part 2): sweep = the hull stripe rises towards the bow, rust = rust streaks (0..1),
//   livery = a band of the stripe colour under the superstructure roofs.
export const SHIP_TYPES = {
  tug: { name: 'Tugboat', level: 1, L: 16, W: 6.4, hold: 3, maxGuns: 1, speed: 1.0, turn: 1.45, crew: 2, deck: 'steel', shape: { b: 0.74, bow: 0.5, st: 0.3, rake: 0.1, flare: 1.2 },
    sup: { z0: 0.44, z1: 0.72, tiers: [{ h: 2.5, w: 0.46, win: 'rows' }, { h: 2.3, f: -0.2, b: 1.0, w: 0.66, win: 'glass' }] },
    fore: { z0: 0.9, h: 0.8 }, funnel: { z: 0.47, r: 0.3, h: 2.6, n: 2 }, extras: ['fenders', 'bitt', 'towarch', 'knees', 'liferaft', 'searchlight', 'bollards', 'rings'], crane: 0.17, rust: 0.7,
    desc: 'Small and tough. Wraparound wheelhouse, towing arch, fenders all round. 1 gun pair.' },
  yacht: { name: 'Motor yacht', level: 3, L: 22, W: 6, hold: 2.75, maxGuns: 2, speed: 1.4, turn: 1.25, crew: 2, deck: 'teak', shape: { b: 0.58, bow: 0.3, st: 0.08, rake: 0.2, flare: 1.4, aft: 0.3 },
    sup: { z0: 0.22, z1: 0.7, tiers: [{ h: 2.5, w: 0.44, win: 'band' }, { h: 2.2, f: 1.8, b: 1.0, w: 0.4, win: 'band' }, { h: 2, f: 3.6, b: 2.4, w: 0.3, win: 'glass' }] },
    hullWin: [{ y0: 1.65, y1: 1.95, z0: 0.3, z1: 0.68, step: 2.2, len: 1.6 }], arch: true, extras: ['swim', 'sunbeds', 'satcom', 'bollards'], crane: 0.1, sweep: 1,
    desc: 'Fast and sleek. Three swept decks, hull windows, a swim platform. Up to 2 gun pairs.' },
  trawler: { name: 'Fishing trawler', level: 5, L: 24, W: 7, hold: 3.5, maxGuns: 2, speed: 1.0, turn: 1.05, crew: 3, deck: 'steel', shape: { b: 0.78, bow: 0.48, st: 0.2, rake: 0.08, flare: 1.5, aft: 0.2 },
    sup: { z0: 0.6, z1: 0.83, tiers: [{ h: 2.75, w: 0.48, win: 'rows' }, { h: 2.4, f: 0.2, b: 0.8, w: 0.6, win: 'glass' }] },
    funnel: { z: 0.62, r: 0.32, h: 3, n: 1 }, extras: ['gantry', 'drum', 'mast', 'floats', 'boxes', 'liferaft', 'searchlight', 'bollards', 'rings'], crane: 0.24, rust: 1,
    desc: 'A wide wheelhouse, a big open work deck, A-frame gantry and net drum. Up to 2 gun pairs.' },
  ferry: { name: 'Ferry', level: 8, L: 34, W: 10, hold: 4, maxGuns: 3, speed: 0.95, turn: 0.9, crew: 3, deck: 'steel', shape: { b: 0.82, bow: 0.55, st: 0.05, rake: 0.1, flare: 1, aft: 0.3 },
    sup: { z0: 0.14, z1: 0.8, tiers: [{ h: 2.75, w: 0.62, win: 'rows' }, { h: 2.75, f: 1, b: 0.5, w: 0.62, win: 'rows' }, { h: 2.5, f: 3, b: 4, w: 0.9, win: 'glass' }] },
    hullWin: [{ y0: 2.45, y1: 2.95, z0: 0.12, z1: 0.82, step: 1.2, len: 0.8 }], funnel: { z: 0.28, r: 0.5, h: 3.2, n: 2 }, extras: ['lifeboats', 'ramp', 'satcom', 'bollards', 'rings'], crane: 0.07,
    sweep: 0.8, rust: 0.25, livery: true,
    desc: 'Long and roomy. A bridge with wings, car-deck windows, twin funnels, lifeboats. Up to 3 gun pairs.' },
  cargo: { name: 'Container ship', level: 12, L: 44, W: 11, hold: 5, maxGuns: 4, speed: 0.8, turn: 0.75, crew: 4, deck: 'steel', shape: { b: 0.9, bow: 0.62, st: 0.04, rake: 0.08, flare: 0.8, aft: 0.5, bulb: 0.22 },
    sup: { z0: 0.04, z1: 0.17, tiers: [{ h: 2.75, w: 0.62, win: 'rows' }, { h: 2.75, w: 0.62, win: 'rows' }, { h: 2.75, w: 0.6, win: 'rows' }, { h: 2.75, w: 0.58, win: 'rows' }, { h: 2.5, f: 0.25, w: 0.82, win: 'glass' }] },
    funnel: { z: 0.06, r: 0.9, h: 3.8, n: 1 }, containers: { to: 0.87, high: 2 }, extras: ['cranes', 'foremast', 'satcom', 'bollards', 'rings'], crane: 0.92, rust: 0.6,
    desc: 'A tall bridge tower and walls of containers. Up to 4 gun pairs.' },
  cruise: { name: 'Cruise ship', level: 16, L: 58, W: 13, hold: 5.5, maxGuns: 5, speed: 0.85, turn: 0.7, crew: 5, deck: 'teak', shape: { b: 0.85, bow: 0.6, st: 0.18, rake: 0.1, flare: 1, aft: 0.4, bulb: 0.2 },
    sup: { z0: 0.08, z1: 0.84, tiers: [{ h: 2.75, w: 0.72, win: 'rows' }, { h: 2.75, f: 0.6, w: 0.74, win: 'balcony' }, { h: 2.75, f: 1.6, b: 0.4, w: 0.74, win: 'balcony' }, { h: 2.75, f: 3, b: 0.8, w: 0.72, win: 'balcony' }, { h: 2.75, f: 5, b: 2, w: 0.68, win: 'balcony' }, { h: 2.5, f: 7.5, b: 14, w: 0.5, win: 'glass' }] },
    hullWin: [{ y0: 3.25, y1: 3.75, z0: 0.06, z1: 0.86, step: 1.0, len: 0.6 }, { y0: 4.05, y1: 4.55, z0: 0.06, z1: 0.86, step: 1.0, len: 0.6 }],
    funnel: { z: 0.13, r: 1.1, h: 4.2, n: 1 }, extras: ['lifeboats', 'pool', 'slide', 'satcom', 'bollards', 'rings'], crane: 0.04, sweep: 1, livery: true,
    desc: 'A floating city: six decks, rows of cabins, a pool and a waterslide. Up to 5 gun pairs.' },

  // ---- warships (cat: 'war'): expensive, late, heavily plated (plate = built-in plating, see hpOf), with a
  // naval-gun turret on the bow, and on the bigger ones one on the stern as well. pre = the hull-number letter ----
  patrol: { cat: 'war', name: 'Patrol boat', level: 10, L: 20, W: 5.6, hold: 2.8, maxGuns: 1, speed: 1.5, turn: 1.4, crew: 2, deck: 'steel', shape: { b: 0.6, bow: 0.35, st: 0.1, rake: 0.16, flare: 1.6, aft: 0.3 },
    sup: { z0: 0.4, z1: 0.6, tiers: [{ h: 2.3, w: 0.5, win: 'rows' }, { h: 2.1, f: 0.3, b: 0.6, w: 0.44, win: 'glass' }] },
    funnel: { z: 0.43, r: 0.3, h: 1.6, n: 1 }, extras: ['navmast', 'liferaft', 'searchlight', 'bollards'], crane: 0.1, turrets: ['bow'], plate: 0.5, pre: 'P',
    desc: 'Small, very fast and plated. A naval gun turret on the bow, 1 gun pair.' },
  corvette: { cat: 'war', name: 'Corvette', level: 13, L: 30, W: 7.2, hold: 3.4, maxGuns: 2, speed: 1.3, turn: 1.15, crew: 3, deck: 'steel', shape: { b: 0.62, bow: 0.38, st: 0.08, rake: 0.18, flare: 1.6, aft: 0.4 },
    sup: { z0: 0.36, z1: 0.6, tiers: [{ h: 2.5, w: 0.5, win: 'rows' }, { h: 2.3, f: 0.5, b: 1, w: 0.44, win: 'glass' }] },
    funnel: { z: 0.42, r: 0.55, h: 2.2, n: 1 }, extras: ['navmast', 'vls', 'ciws', 'liferaft', 'decoys', 'bollards'], crane: 0.08, turrets: ['bow'], plate: 0.9, pre: 'K',
    desc: 'A fast escort with thick plating and a bow turret. Up to 2 gun pairs.' },
  frigate: { cat: 'war', name: 'Frigate', level: 16, L: 40, W: 8.8, hold: 4, maxGuns: 2, speed: 1.15, turn: 0.95, crew: 4, deck: 'steel', shape: { b: 0.66, bow: 0.42, st: 0.06, rake: 0.2, flare: 1.8, aft: 0.5, bulb: 0.1 },
    sup: { z0: 0.34, z1: 0.62, tiers: [{ h: 2.75, w: 0.56, win: 'rows' }, { h: 2.5, f: 0.8, b: 1.5, w: 0.5, win: 'rows' }, { h: 2.3, f: 1.2, b: 3, w: 0.44, win: 'glass' }] },
    funnel: { z: 0.4, r: 0.7, h: 2.6, n: 1 }, extras: ['navmast', 'vls', 'ciws', 'helipad', 'liferaft', 'decoys', 'satcom', 'bollards'], crane: 0.06, turrets: ['bow', 'stern'], plate: 1.3, pre: 'F',
    desc: 'Heavy plating and turrets fore and aft. Up to 2 gun pairs.' },
  destroyer: { cat: 'war', name: 'Destroyer', level: 19, L: 52, W: 10, hold: 4.6, maxGuns: 3, speed: 1.1, turn: 0.85, crew: 5, deck: 'steel', shape: { b: 0.68, bow: 0.44, st: 0.05, rake: 0.2, flare: 1.8, aft: 0.5, bulb: 0.1 },
    sup: { z0: 0.32, z1: 0.62, tiers: [{ h: 2.75, w: 0.58, win: 'rows' }, { h: 2.75, f: 1, b: 2, w: 0.52, win: 'rows' }, { h: 2.5, f: 1.5, b: 4, w: 0.46, win: 'glass' }] },
    funnel: { z: 0.38, r: 0.8, h: 3, n: 2 }, extras: ['navmast', 'vls', 'ciws', 'helipad', 'panels', 'liferaft', 'decoys', 'satcom', 'bollards'], crane: 0.05, turrets: ['bow', 'stern'], plate: 1.6, pre: 'D',
    desc: 'The heaviest plating at sea, turrets fore and aft and up to 3 gun pairs.' },
};
export const isWarship = key => SHIP_TYPES[key]?.cat === 'war';
// what the upgrades do per level (Garage numbers come from here too)
export const ARMOR_PER_LVL = 0.5;          // hull blocks take +50 % more hits per plating level
export const PUMP_RATES = [0, 1.5, 3.2, 5.5];  // m³/s
export const ENGINE_LVL = { speed: 0.15, acc: 0.25, turn: 0.12 };   // per engine-tuning level
export const RACK_STACK = [1, 2, 3, 4];        // planks carried per trip from the storage, per plank-racks level
export const RACK_CAP = [12, 16, 20, 24];      // planks the storage holds
// ENGC = the engine's casing (tough), ENGK = its core (what actually drives the ship)
// FRAME = the ribs and deck beams inside the holds (above head height)
export const T = { EMPTY: 0, HULL: 1, DECK: 2, BULK: 3, STAIR: 4, CABIN: 5, RAIL: 6, PAINT: 7, ROOF: 8, PORT: 9, CONT: 10, ENGC: 11, ENGK: 12, FRAME: 13 };
const BASE_HP = [0, 4, 3, 3, 2, 3, 2, 4, 3, 2, 3, 7, 3, 3];
// paint markings on top of a block's own colour (Ship.mark): names, safety lines, the helipad, missile hatches...
const MK = { TXT: 1, YEL: 2, HAZ: 3, HELI: 4, PAD: 5, VLS: 6, VLSF: 7, DRAFT: 8, RUST: 9, HAWSE: 10, BAND: 11, BULW: 12, FLOOR: 13, SEAM: 14 };
// a 3x5 pixel font for the names painted on the hulls (rows top to bottom)
const FONT = {
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111', F: '111100110100100',
  G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010', K: '101101110101101', L: '100100100100111',
  M: '101111111101101', N: '110101101101101', O: '010101101101010', P: '110101110100100', Q: '010101101110011', R: '110101110101101',
  S: '011100010001110', T: '111010010010010', U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101',
  Y: '101101010010010', Z: '111001010100111', 0: '111101101101111', 1: '010110010010111', 2: '110001010100111', 3: '110001010001110',
  4: '101101111001001', 5: '111100110001110', 6: '011100111101111', 7: '111001010010010', 8: '111101111101111', 9: '111101111001110',
  '-': '000000111000000', '.': '000000000000010', ' ': '000000000000000',
};
const HULL_NAMES = ['SEA WOLF', 'IRON GULL', 'NORTHWIND', 'MARLIN', 'PETREL', 'OLD SALT', 'MERIDIAN', 'HALCYON', 'KRAKEN', 'TIDE RUNNER',
  'NEPTUNE', 'ALBATROSS', 'OCEAN STAR', 'SEA BISCUIT', 'STORMCROW', 'SALTY DOG', 'BLUE HERON', 'VALKYRIE', 'CORMORANT', 'BARNACLE',
  'POSEIDON', 'MAELSTROM', 'SEA LION', 'WAVE DANCER', 'ORCA', 'GALE', 'TRITON', 'SANDPIPER', 'RED TIDE', 'NAUTILUS'];
const hashStr = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const ARMORED = new Set([T.HULL, T.PAINT]);
const LEAK = 0.07 / AREA;
const SPEEDS = [-5.5, 0, 4, 7.5, 11];   // throttle -1 .. 3 (fractions in between)
const thrSpeed = t => { const i = clamp(t + 1, 0, 4), a = Math.floor(Math.min(i, 3.999)); return SPEEDS[a] + (SPEEDS[a + 1] - SPEEDS[a]) * (i - a); };
export const THROTTLE_NAME = t => t < -0.05 ? 'Astern' : t < 0.05 ? 'Stop' : t < 1.4 ? 'Slow ahead' : t < 2.4 ? 'Half ahead' : 'Full ahead';
const CONT_COLS = ['#b8382b', '#2f6db3', '#e0a02a', '#3d8a4a', '#8a8f96', '#c8642a', '#5a3d8a', '#d8d4c8'];

export const TEAM_COLORS = {
  enemy: { hull: '#2a2a2e', trim: '#b9b4a8', sail: '#a01e1e' },
  neutral: { hull: '#5a6670', trim: '#e6e2d8', sail: '#d8a020' },
  ghost: { hull: '#141c18', trim: '#2c3a33', sail: '#3dff9e' },
  rival1: { hull: '#1f4e6e', trim: '#f2efe6', sail: '#f0c419' },
  rival2: { hull: '#4b2b4f', trim: '#efe9f5', sail: '#62e0d0' },
  rival3: { hull: '#3e4a2a', trim: '#f3efe2', sail: '#ff8a3a' },
};
export const playerColors = () => ({ hull: P.hull, trim: P.trim, sail: P.sail });
export const SHAPE0 = { b: 0.8, bow: 0.55, st: 0.05 };

// the hull's half width at height yN (0 keel .. 1 deck) and length zN (-1 stern .. 1 bow). Negative = no hull.
// ocean.js has the same function in GLSL (it keeps the sea out of the hulls): change both together.
// sh.aftN = sh.aft / the half length (the Ship works it out).
export function hullHalf(yN, zN, hw, sh = SHAPE0) {
  const y = clamp(yN, 0, 1);
  let w = hw * (sh.b + (1 - sh.b) * Math.sqrt(y));
  const zb = zN + (sh.rake || 0) * Math.pow(1 - y, 1.5);          // a raked stem: the bow ends further aft low down
  if (zb > sh.bow) { const b = (zb - sh.bow) / (1 - sh.bow); w *= 1 - Math.pow(b, 2 + (sh.flare || 0) * y * y) * 0.92; }
  const zs = zN - (sh.aftN || 0) * (1 - y) * (1 - y);             // the transom is cut up at the keel
  if (zs < -0.8) { const s = (-zs - 0.8) / 0.2; w *= 1 - s * s * sh.st; }
  if (zs < -1) w = -1;
  if (sh.bulb && zN > 0.84) {                                      // a bulbous bow under the waterline
    const dy = (y - 0.26) / 0.16, tip = 0.985;
    if (Math.abs(dy) < 1 && zN < tip) {
      const along = zN < 0.94 ? 1 : Math.sqrt(1 - ((zN - 0.94) / (tip - 0.94)) ** 2);
      w = Math.max(w, hw * sh.bulb * Math.sqrt(1 - dy * dy) * along);
    }
  }
  return w;
}

const boxGeo = new THREE.BoxGeometry(VS, VS, VS);
// flood water in the holds: murky bilge water with an oily sheen, it sloshes and ripples with the ship
const WATER_U = { uTime: { value: 0 }, uNorm: { value: NORMAL_TEX }, uSun: { value: SKY.sunDir } };
function makeWaterMat() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { ...WATER_U, uAmp: { value: 0.03 } },
    vertexShader: `uniform float uTime; uniform float uAmp; varying vec3 vW; varying float vH;
      void main(){
        vec4 w = modelMatrix * vec4(position, 1.0);
        float h = sin(w.x * 2.3 + uTime * 2.1) * 0.5 + sin(w.z * 1.7 - uTime * 1.6) * 0.5 + sin((w.x + w.z) * 3.7 + uTime * 3.4) * 0.25;
        w.y += h * uAmp; vH = h; vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `uniform float uTime; uniform sampler2D uNorm; uniform vec3 uSun; varying vec3 vW; varying float vH;
      void main(){
        vec2 n = (texture2D(uNorm, vW.xz * 0.45 + uTime * 0.06).xy * 2.0 - 1.0) * 0.6 + (texture2D(uNorm, vW.xz * 1.3 - uTime * 0.09).xy * 2.0 - 1.0) * 0.4;
        vec3 N = normalize(vec3(n.x + vH * 0.15, 1.0, n.y));
        vec3 V = normalize(cameraPosition - vW);
        if (!gl_FrontFacing) {   // seen from under the flood water
          float up = pow(max(-V.y, 0.0), 2.0);
          gl_FragColor = vec4(mix(vec3(0.03, 0.07, 0.06), vec3(0.22, 0.3, 0.24), up) + n.x * 0.04, 0.92);
          #include <colorspace_fragment>
          return;
        }
        float fres = 0.05 + 0.95 * pow(1.0 - max(dot(N, V), 0.0), 4.0);
        vec3 deep = vec3(0.04, 0.09, 0.08), murk = vec3(0.17, 0.2, 0.14);
        vec3 col = mix(deep, murk, 0.35 + 0.25 * n.y);
        col = mix(col, vec3(0.32, 0.38, 0.36), fres * 0.7);
        // an oily rainbow sheen and the lamp / sun glinting off the ripples
        float sheen = smoothstep(0.55, 0.95, texture2D(uNorm, vW.xz * 0.22 + vec2(uTime * 0.01)).z);
        col += vec3(0.35, 0.18, 0.4) * sheen * 0.12 * (0.5 + 0.5 * sin(vW.x * 3.0 + vW.z * 2.0 + uTime));
        col += vec3(1.0, 0.85, 0.6) * pow(max(dot(reflect(-V, N), normalize(uSun + vec3(0.0, 1.5, 0.0))), 0.0), 60.0) * 0.45;
        // foam where the slosh piles up, and floating scum
        float foam = smoothstep(0.62, 0.9, texture2D(uNorm, vW.xz * 1.6 + uTime * 0.15).z) * (0.12 + max(vH, 0.0) * 0.25);
        float scum = smoothstep(0.8, 0.95, texture2D(uNorm, vW.xz * 0.6 - uTime * 0.02).w) * 0.15;
        gl_FragColor = vec4(col + foam + scum * vec3(0.5, 0.45, 0.3), 0.9);
        #include <colorspace_fragment>
      }`,
  });
}
const steel = new THREE.MeshStandardMaterial({ color: '#4a4f55', roughness: 0.45, metalness: 0.7 });
const dark = new THREE.MeshStandardMaterial({ color: '#1d1f22', roughness: 0.5, metalness: 0.5 });
const white = new THREE.MeshStandardMaterial({ color: '#e8e6e0', roughness: 0.6 });
const orange = new THREE.MeshStandardMaterial({ color: '#ff7a1a', roughness: 0.6 });
const yellow = new THREE.MeshStandardMaterial({ color: '#e0a82a', roughness: 0.5, metalness: 0.35 });
const engineM = new THREE.MeshStandardMaterial({ color: '#3f5a4a', roughness: 0.45, metalness: 0.6 });
const glassM = new THREE.MeshStandardMaterial({ color: '#1d3442', metalness: 0.8, roughness: 0.1 });
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), m4 = new THREE.Matrix4();
const vS = new THREE.Vector3(), gibCol = new THREE.Color();
// the blast breaking blocks right now (host, inside damageSphere): their debris flies away from it
let CUT = null;
// a piece of a ship breaks off when it can't reach the main body within this many blocks (wreck.js)
const LOOSE_MAX = 1500;
const LOOSE_MAX_ADV = 4000;          // Advanced games: bigger cut-out pieces come away too (Part 9a)
const cTmp = new THREE.Color();
const NB6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
// deck gear knocked off a ship, tumbling into the sea (all ships share the list; main.js calls updateFallingProps)
const FALLING = [];
let uid = 0, signTex = null;
const ANCHOR = ['up', 'dropping', 'down', 'raising'];

export class Ship {
  constructor(key, o = {}) {
    const def = SHIP_TYPES[key];
    const team = o.team || 'neutral';
    this.id = o.id ?? ++uid; uid = Math.max(uid, this.id); this.key = key; this.def = def; this.team = team; this.name = o.name || def.name;
    this.ghost = !!o.ghost;
    this.guns = clamp(o.guns ?? 0, 0, def.maxGuns);
    this.gunTypes = (o.gunTypes || []).slice(0, this.guns);
    this.armor = o.armor || 0; this.pump = o.pump || 0; this.engine = o.engine || 0; this.racks = o.racks || 0; this.lifeboat = o.lifeboat || 0; this.hpMult = o.hpMult || 1;
    this.nx = Math.round(def.W * C / 2) * 2; this.nz = Math.round(def.L * C); this.H = Math.round(def.hold * C);
    this.tierH = def.sup.tiers.map(t => Math.round(t.h * C));
    // (+6 at the top: room for the railings round the highest roof)
    this.ny = Math.max(this.H + M(3.5), this.H + 1 + this.tierH.reduce((s, h) => s + h + 1, 0) + 6);
    this.hw = this.nx * VS / 2; this.hl = this.nz * VS / 2;
    this.shape = { ...def.shape, aftN: (def.shape.aft || 0) / this.hl };
    this.props = new Map(); this.falls = [];       // deck gear that falls off when the blocks under it go
    this.cut = []; this.brk = null;                 // blocks just broken (checked for loose pieces), the break-up
    this.deckTop = (this.H + 1) * VS; this.draft = this.H * VS * 0.52;
    this.colors = o.colors || (team === 'player' ? playerColors() : TEAM_COLORS[this.ghost ? 'ghost' : team] || TEAM_COLORS.neutral);
    this.x = o.x || 0; this.z = o.z || 0; this.yaw = o.yaw || 0;
    this.y = -this.draft; this.vy = 0; this.pitch = 0; this.vp = 0; this.roll = 0; this.vr = 0;
    this.speed = 0; this.side = 0; this.yr = 0; this.throttle = 0; this.rudder = 0; this.rudderIn = 0; this.kx = 0; this.kz = 0;
    this.driver = null; this.sinking = false; this.sunk = false; this.gone = false; this.sinkT = 0;
    this.lastHitBy = null; this.flood = 0; this.leakRate = 0; this.fires = []; this.fireT = 0;
    this.engineHp = 100; this.anchor = { state: 'up', t: 0, x: 0, z: 0 };
    this.group = new THREE.Group();
    this.inv = new THREE.Matrix4();
    this.holes = new Set();
    this.bulkHoles = [0, 0];
    this.dirty = false;
    this.build();
    this.buildProps();
    this.updateMatrices();
    G.scene.add(this.group);
  }

  // ---------- grid helpers ----------
  idx(i, j, k) { return i + this.nx * (j + this.ny * k); }
  xOf(i) { return (i - this.nx / 2 + 0.5) * VS; }
  yOf(j) { return (j + 0.5) * VS; }
  zOf(k) { return (k - this.nz / 2 + 0.5) * VS; }
  zAt(m) { return -this.hl + m; }
  cellOf(x, y, z) { return [Math.floor(x / VS + this.nx / 2), Math.floor(y / VS), Math.floor(z / VS + this.nz / 2)]; }
  get(i, j, k) {
    if (i < 0 || j < 0 || k < 0 || i >= this.nx || j >= this.ny || k >= this.nz) return 0;
    return this.cells[this.idx(i, j, k)];
  }
  solidAt(x, y, z) { const [i, j, k] = this.cellOf(x, y, z); return this.get(i, j, k); }
  ijk(n) { const nx = this.nx, ny = this.ny; return [n % nx, ((n / nx) | 0) % ny, (n / (nx * ny)) | 0]; }
  toLocal(v) { return v.applyMatrix4(this.inv); }
  toWorld(v) { return v.applyMatrix4(this.group.matrixWorld); }
  dirToWorld(v) { return v.transformDirection(this.group.matrixWorld); }
  dirToLocal(v) { return v.transformDirection(this.inv); }
  velocity(out = new THREE.Vector3()) {
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    return out.set(Math.sin(this.yaw) * this.speed + rx * this.side + this.kx, this.vy, Math.cos(this.yaw) * this.speed + rz * this.side + this.kz);
  }
  inBox(lp, m = 0) { return Math.abs(lp.x) < this.hw + m && Math.abs(lp.z) < this.hl + m && lp.y > -m - 0.3 && lp.y < this.ny * VS + m; }
  halfAt(yN, zN) { return hullHalf(yN, zN, this.hw, this.shape); }
  insideHull(lp) {
    if (lp.y < 0 || lp.y > this.deckTop || Math.abs(lp.z) > this.hl) return false;
    if (this.snapped && (lp.z - this.snapped.z) * this.snapped.side > 0) return false;     // that half is gone (Part 9a)
    return Math.abs(lp.x) < this.halfAt(lp.y / this.deckTop, lp.z / this.hl);
  }
  compOfK(k) { return k <= this.bulks[0] ? 0 : k <= this.bulks[1] ? 1 : 2; }
  compAtLocal(lp) {
    if (!this.insideHull(lp) || lp.y >= this.H * VS) return null;
    const k = Math.floor(lp.z / VS + this.nz / 2);
    if (k === this.bulks[0] || k === this.bulks[1]) return null;
    return this.comps[this.compOfK(k)];
  }
  // hull plating multiplies how many hits a hull block takes (upgrade levels + a warship's built-in plate)
  hpOf(t) { return Math.min(255, Math.round(BASE_HP[t] * (ARMORED.has(t) ? 1 + this.armor * ARMOR_PER_LVL + (this.def.plate || 0) : 1) * this.hpMult)); }
  deckEdge(k, side) {
    let edge = side > 0 ? 0 : this.nx - 1;
    for (let i = 0; i < this.nx; i++) if (this.In(i, this.H, k)) { if (side > 0) edge = i; else { edge = i; break; } }
    return this.xOf(edge);
  }
  // how far from the centre line the deck is blocked by the superstructure / containers at row k (metres)
  blockedAt(k) {
    let b = 0;
    for (const t of this.tiers) if (k >= t.k0 && k <= t.k1) b = Math.max(b, t.half * VS);
    if (this.cont && k >= this.cont.k0 && k <= this.cont.k1) b = Math.max(b, this.cont.half * VS);
    return b;
  }

  // ---------- building ----------
  build() {
    const { nx, ny, nz, H, def } = this;
    const N = nx * ny * nz;
    this.cells = new Uint8Array(N); this.orig = new Uint8Array(N); this.hp = new Uint8Array(N); this.shell = new Uint8Array(N);
    this.inst = new Int32Array(N).fill(-1);
    this.contCol = new Uint8Array(N);
    // looks: painted markings, soot round the holes, and blocks patched up with planks (repair scars)
    this.mark = new Uint8Array(N); this.soot = new Uint8Array(N); this.patched = new Uint8Array(N);
    const ins = new Uint8Array(N);
    for (let k = 0; k < nz; k++) for (let j = 0; j <= H; j++) for (let i = 0; i < nx; i++)
      if (Math.abs(this.xOf(i)) <= this.halfAt(this.yOf(j) / this.deckTop, this.zOf(k) / this.hl)) ins[this.idx(i, j, k)] = 1;
    const In = (i, j, k) => i >= 0 && i < nx && k >= 0 && k < nz && j >= 0 && j <= H && ins[this.idx(i, j, k)] === 1;
    this.In = In;
    const mid = nx / 2;
    const set = (i, j, k, t) => { if (i >= 0 && i < nx && j >= 0 && j < ny && k >= 0 && k < nz) this.orig[this.idx(i, j, k)] = t; };

    // superstructure tiers
    const sup = def.sup;
    let base = H;
    this.tiers = sup.tiers.map((ts, t) => {
      const hc = this.tierH[t];
      const tier = { k0: Math.round(sup.z0 * nz + (ts.b || 0) * C), k1: Math.round(sup.z1 * nz - (ts.f || 0) * C), half: Math.round(ts.w * nx / 2), base, h: hc, win: ts.win || 'rows' };
      base += hc + 1;
      return tier;
    });
    const t0 = this.tiers[0];
    this.cab = t0.k1; this.cabinFront = this.zOf(t0.k1) + VS / 2;
    // stairs down to the hold, inside the first tier just behind its front door (2 blocks forward per step when there is room)
    const wide = t0.half >= M(2.2), sw2 = wide ? M(0.8) : M(0.6);
    const stairI = Array.from({ length: sw2 * 2 }, (_, n) => mid - sw2 + n);
    const run = clamp(Math.floor((t0.k1 - t0.k0 - M(1)) / H), 1, 2), SL = run * H;
    const sk = t0.k1 - 1 - SL;
    this.stair = { k0: sk, k1: sk + SL - 1, run, wide, i0: stairI[0], i1: stairI.at(-1) };
    // bulkheads (kept clear of the stairs)
    const fixB = b => (b >= sk - M(0.5) && b <= sk + SL + M(0.3)) ? (sk - M(0.7) > M(1.2) ? sk - M(0.7) : sk + SL + M(0.5)) : b;
    let b0 = fixB(Math.round(nz * 0.32)), b1 = fixB(Math.round(nz * 0.66));
    if (b1 - b0 < M(2)) b1 = Math.min(nz - M(1.2), b0 + M(2.5));
    this.bulks = [b0, b1];
    this.ladK = clamp(t0.k1 + M(1.75), M(2), Math.round(nz * 0.8));
    // where the stern crane stood (removed in v0.6.17): still kept clear, so guns, railing posts and the
    // helipad stay where they were
    this.craneK = Math.round(nz * def.crane);
    const jd = Math.floor(this.draft / VS);
    this.jd = jd;
    const doorH = M(2.1);
    const hullWin = def.hullWin || [];
    const isWin = (j, k) => hullWin.some(w => { const y = this.yOf(j), f = k / nz; return y >= w.y0 && y <= w.y1 && f >= w.z0 && f <= w.z1 && (k % M(w.step)) < M(w.len); });

    // hull + deck + bulkheads + stairs
    for (let k = 0; k < nz; k++) for (let j = 0; j <= H; j++) for (let i = 0; i < nx; i++) {
      if (!In(i, j, k)) continue;
      const n = this.idx(i, j, k);
      const side = !In(i - 1, j, k) || !In(i + 1, j, k);
      const edge = j === 0 || side || !In(i, j, k - 1) || !In(i, j, k + 1) || !In(i, j - 1, k);
      if (j === H) {
        if (stairI.includes(i) && k >= sk && k < sk + SL) continue;
        set(i, j, k, T.DECK); this.shell[n] = 1; continue;
      }
      if (edge) { set(i, j, k, side && j > jd + 1 && isWin(j, k) ? T.PORT : j < jd ? T.PAINT : T.HULL); this.shell[n] = 1; continue; }
      if (k === b0 || k === b1) { if (!(stairI.includes(i) && j <= doorH)) set(i, j, k, T.BULK); continue; }
      if (stairI.includes(i)) { const s = Math.floor((k - sk) / run); if (k >= sk && k < sk + SL && s >= 1 && j <= s) set(i, j, k, T.STAIR); }
    }
    this.buildEngineBlocks(In, set, stairI, sk, SL, b0);
    // the hold's skeleton: ribs up the hull sides and beams under the deck every 1.2 m. All of it above head
    // height (from 2.2 m up), so it never gets in the way of walking, and none over the stairs or the bulkheads.
    {
      const jF = M(2.2);
      for (let k = M(0.6); k < nz - M(0.6); k += M(1.2)) {
        if (Math.abs(k - b0) <= 1 || Math.abs(k - b1) <= 1 || (k >= sk - M(0.8) && k <= sk + SL + M(0.6))) continue;
        for (let j = jF; j < H; j++) {
          if (j === H - 1) { for (let i = 0; i < nx; i++) if (In(i, j, k) && !this.orig[this.idx(i, j, k)] && !this.shell[this.idx(i, j, k)]) set(i, j, k, T.FRAME); continue; }
          let lo = -1, hi = -1;
          for (let i = 0; i < nx; i++) if (In(i, j, k) && !this.orig[this.idx(i, j, k)]) { if (lo < 0) lo = i; hi = i; }
          if (lo >= 0 && hi - lo > M(1.5)) { set(lo, j, k, T.FRAME); set(hi, j, k, T.FRAME); }
        }
      }
    }
    // containers
    if (def.containers) {
      const cw = M(2.4), cl = M(6), lh = M(2.6), across = Math.max(1, Math.floor(def.W * 0.72 / 2.4)), ch = lh * (def.containers.high || 1);
      const k0 = Math.round(nz * 0.24), k1 = Math.round(nz * (def.containers.to || 0.82));
      const rows = Math.floor((k1 - k0) / (cl + 1));
      this.cont = { k0, k1: k0 + rows * (cl + 1), half: across * cw / 2 };
      let col = 0;
      for (let r = 0; r < rows; r++) for (let a = 0; a < across; a++) {
        const ci = mid - (across * cw) / 2 + a * cw, ck = k0 + r * (cl + 1), cc = (col++ * 5 + r) % CONT_COLS.length;
        for (let k = ck; k < ck + cl; k++) for (let j = H + 1; j <= H + ch; j++) for (let i = ci; i < ci + cw; i++) {
          if (!In(i, H, k)) continue;
          const jj = (j - H - 1) % lh, level = Math.floor((j - H - 1) / lh);
          if ((r + a) % 3 === 2 && level > 0) continue;   // a few stacks are only one high
          const wall = i === ci || i === ci + cw - 1 || k === ck || k === ck + cl - 1 || jj === 0 || jj === lh - 1;
          if (wall) { set(i, j, k, T.CONT); this.contCol[this.idx(i, j, k)] = (cc + level * 3) % CONT_COLS.length; }
        }
      }
    }
    // warship turrets on the centre line: the bow one well ahead of the helm console, the stern one behind the
    // superstructure
    this.turrets = (def.turrets || []).map(pos => {
      const k = pos === 'bow' ? clamp(Math.max(Math.round(nz * 0.76), t0.k1 + M(4.4)), 0, Math.round(nz * 0.86))
        : clamp(Math.min(Math.round(nz * 0.22), t0.k0 - M(2.4)), M(3.5), nz);
      return { pos, k };
    });
    // guns: spread along the walkways where there is room
    const cand = [];
    for (let k = Math.round(nz * 0.1); k <= Math.round(nz * 0.8); k += M(1)) {
      if (Math.abs(k - this.ladK) < M(2) || Math.abs(k - this.craneK) < M(2.6) || this.turrets.some(t => Math.abs(k - t.k) < M(2.8))) continue;
      const room = Math.min(this.deckEdge(k, 1), -this.deckEdge(k, -1)) - 1.45 - this.blockedAt(k);
      if (room > 0 && this.zOf(k) / this.hl < 0.62) cand.push(k);
    }
    this.gunK = [];
    for (let n = 0; n < this.guns && cand.length; n++) this.gunK.push(cand[Math.min(cand.length - 1, Math.round((n + 0.5) / this.guns * cand.length - 0.5))]);
    // railings: solid bulwark at the bow, posts + top bar elsewhere. Without a forecastle the bow bulwark sweeps
    // up towards the stem (a sheer line), painted in the hull colour.
    const R = M(1);
    let bowJ = H + R;
    // gaps in the side railing for the ladder and the gun mounts; the railing gets a post where it meets a gap
    // (v0.6.13: a short piece between two gaps used to be a top bar floating in the air)
    const gapAt = k => Math.abs(k - this.ladK) <= M(0.75) || this.gunK.some(gk => Math.abs(k - gk) <= M(0.75));
    for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
      if (!In(i, H, k)) continue;
      const side = !In(i - 1, H, k) || !In(i + 1, H, k), end = !In(i, H, k - 1) || !In(i, H, k + 1);
      if (!side && !end) continue;
      const zN = this.zOf(k) / this.hl;
      if (side && gapAt(k)) continue;
      const solid = zN > 0.7, post = side ? k % M(1.2) === 0 || gapAt(k - 1) || gapAt(k + 1) : i % M(1.2) === 0;
      const top = H + R + (solid && !def.fore ? Math.round(M(0.7) * Math.pow((zN - 0.7) / 0.3, 1.6)) : 0);
      bowJ = Math.max(bowJ, top);
      for (let j = H + 1; j <= top; j++) if (solid || post || j === top) { set(i, j, k, T.RAIL); if (solid) this.mark[this.idx(i, j, k)] = MK.BULW; }
    }
    this.bowTop = (bowJ + 1) * VS;
    // (no railing around the stairwell: players got stuck on it)
    // raised forecastle at the bow, with steps up its back
    if (def.fore) {
      const kf = Math.round(def.fore.z0 * nz), fh = M(def.fore.h);
      this.fore = { k0: kf, top: (H + fh + 2) * VS };
      for (let k = kf; k < nz; k++) for (let i = 0; i < nx; i++) {
        if (!In(i, H, k)) continue;
        const per = !In(i - 1, H, k) || !In(i + 1, H, k) || !In(i, H, k + 1) || k === kf;
        for (let j = H + 1; j <= H + fh + 3; j++) set(i, j, k, 0);
        if (per) for (let j = H + 1; j <= H + fh; j++) set(i, j, k, T.HULL);
        set(i, H + fh + 1, k, T.DECK);
        if (per && k !== kf) for (let j = H + fh + 2; j <= H + fh + 3; j++) set(i, j, k, T.RAIL);
      }
      // the steps sit to port, away from the helm console
      for (let s = 1; s <= fh; s++) for (let i = mid - M(1.6); i < mid - M(0.6); i++) for (let j = H + 1; j <= H + s; j++) set(i, j, kf - fh - 1 + s, T.STAIR);
    }
    // superstructure walls, windows, doors, roofs
    const inset = M(0.5), dh = M(0.6);
    const feet = this.tiers.map(tr => (i, k) => k >= tr.k0 && k <= tr.k1 && i >= mid - tr.half && i < mid + tr.half && In(i, H, k) && In(i - inset, H, k) && In(i + inset, H, k));
    this.feet = feet;
    this.tiers.forEach((tr, t) => {
      const foot = feet[t];
      for (let k = tr.k0; k <= tr.k1; k++) for (let i = 0; i < nx; i++) {
        if (!foot(i, k)) continue;
        if (t > 0 && !this.orig[this.idx(i, tr.base, k)]) set(i, tr.base, k, T.ROOF);   // floor under overhangs (bridge wings)
        const front = !foot(i, k + 1), back = !foot(i, k - 1), sideW = !foot(i - 1, k) || !foot(i + 1, k);
        if (front || back || sideW) for (let j = tr.base + 1; j <= tr.base + tr.h; j++) {
          const jj = j - tr.base, y = jj * VS;
          const centre = i >= mid - dh && i < mid + dh;
          const door = t === 0 && jj <= doorH && (((front || back) && centre) || (sideW && !front && !back && k >= tr.k1 - M(1.8) && k <= tr.k1 - M(0.8)));
          if (door) continue;
          const corner = sideW && (front || back), onSide = sideW && !front && !back;
          let win = false;
          if (tr.win === 'glass') win = !corner && y >= 0.8 && jj <= tr.h - 2 && (onSide ? k % M(1.4) !== 0 : i % M(1.4) !== 0);
          else if (tr.win === 'band') win = !corner && y >= 0.8 && y <= Math.min(1.6, (tr.h - 2) * VS) && (onSide ? k % M(3) !== 0 : i % M(3) !== 0);
          else if (tr.win === 'balcony') win = y >= 0.8 && y <= Math.min(1.8, (tr.h - 2) * VS) && (onSide ? k % M(1) !== 0 : i % M(1) !== 0);
          else win = y >= 1.0 && y <= Math.min(1.6, (tr.h - 2) * VS) && (onSide ? k % 6 !== 0 : i % 5 !== 0);
          set(i, j, k, win ? T.PORT : T.CABIN);
          if (def.livery && !win && jj === tr.h) this.mark[this.idx(i, j, k)] = MK.BAND;     // the company colour under the roof
        }
        set(i, tr.base + tr.h + 1, k, T.ROOF);
      }
      // a sun visor over the bridge windows: the roof sticks out one block at the front
      if (tr.win === 'glass') for (let i = 0; i < nx; i++) if (foot(i, tr.k1) && !this.orig[this.idx(i, tr.base + tr.h + 1, tr.k1 + 1)]) set(i, tr.base + tr.h + 1, tr.k1 + 1, T.ROOF);
    });
    // railings round the open parts of every roof (posts and a top bar, 0.8 m), not under a higher deck
    {
      const RR = M(0.8);
      this.tiers.forEach((tr, t) => {
        const jr = tr.base + tr.h + 1;
        const roof = (i, k) => i >= 0 && i < nx && k >= 0 && k < nz && this.orig[this.idx(i, jr, k)] === T.ROOF;
        const covered = (i, k) => feet.some((f, u) => u > t && f(i, k));
        for (let k = tr.k0 - 1; k <= tr.k1 + 1; k++) for (let i = 0; i < nx; i++) {
          if (k < 0 || k >= nz || !roof(i, k) || covered(i, k)) continue;
          const sideW = !roof(i - 1, k) || !roof(i + 1, k), endW = !roof(i, k - 1) || !roof(i, k + 1);
          if (!sideW && !endW) continue;
          const post = sideW && !endW ? k % M(1.2) === 0 : i % M(1.2) === 0 || sideW;
          for (let j = jr + 1; j <= jr + RR; j++) if ((post || j === jr + RR) && !this.orig[this.idx(i, j, k)]) set(i, j, k, T.RAIL);
        }
      });
    }

    this.paintMarks(In, stairI, sk, SL);

    // instances
    let count = 0;
    for (let n = 0; n < N; n++) if (this.orig[n]) count++;
    const mat = voxelMaterial(this.ghost ? { emissive: new THREE.Color('#0b3a24'), emissiveIntensity: 0.6 } : {});
    this.mesh = new THREE.InstancedMesh(boxGeo, mat, count);
    this.mesh.castShadow = true; this.mesh.receiveShadow = true;
    this.shellTotal = 0;
    this.engCore = []; this.engCells = [];
    let id = 0;
    for (let n = 0; n < N; n++) {
      const t = this.orig[n];
      if (!t) continue;
      const [i, j, k] = this.ijk(n);
      this.cells[n] = t; this.hp[n] = this.hpOf(t); this.inst[n] = id;
      this.mesh.setMatrixAt(id, m4.makeTranslation(this.xOf(i), this.yOf(j), this.zOf(k)));
      if (this.shell[n]) this.shellTotal++;
      if (this.eng[n]) { this.engCells.push(n); if (this.eng[n] === 2) this.engCore.push(n); }
      id++;
    }
    this.shellLeft = this.shellTotal;
    this.coreTotal = this.engCore.length; this.coreLeft = this.coreTotal; this.engDead = false; this.fixAcc = 0;
    this.recolor();
    this.mesh.computeBoundingSphere();
    this.group.add(this.mesh);
    this.findLoose();

    // compartments + their water surfaces
    const ranges = [[1, b0 - 1], [b0 + 1, b1 - 1], [b1 + 1, nz - 2]];
    this.comps = ranges.map(([k0, k1], ci) => {
      const cz = (this.zOf(k0) + this.zOf(k1)) / 2;
      const rows = [];
      for (let j = 1; j < H; j++) {
        const pos = [];
        let area = 0;
        for (let k = k0; k <= k1; k++) {
          let rn = -1;
          for (let i = 0; i <= nx; i++) {
            const open = i < nx && In(i, j, k) && !this.orig[this.idx(i, j, k)];
            if (open) { area += VS * VS; if (rn < 0) rn = i; }
            else if (rn >= 0) {
              const x0 = this.xOf(rn) - VS / 2, x1 = this.xOf(i - 1) + VS / 2, z0 = this.zOf(k) - VS / 2 - cz, z1 = z0 + VS;
              // split long runs so the ripples have vertices to move
              const parts = Math.max(1, Math.round((x1 - x0) / 0.6));
              for (let p = 0; p < parts; p++) {
                const a = x0 + (x1 - x0) * p / parts, b = x0 + (x1 - x0) * (p + 1) / parts;
                pos.push(a, 0, z0, a, 0, z1, b, 0, z0, b, 0, z0, a, 0, z1, b, 0, z1);
              }
              rn = -1;
            }
          }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        rows.push({ area: Math.max(area, 0.01), geo });
      }
      const cap = rows.reduce((s, r) => s + r.area * VS, 0);
      const water = new THREE.Mesh(rows[0].geo, makeWaterMat());
      water.visible = false; water.renderOrder = 2; water.frustumCulled = false;
      this.group.add(water);
      return { i: ci, k0, k1, cz, rows, cap, vol: 0, level: VS, water, row: 0, sl: 0, slp: 0, name: ['Stern', 'Middle', 'Bow'][ci] };
    });
    this.cap = this.comps.reduce((s, c) => s + c.cap, 0);
    const smid = sk + Math.floor(SL / 2);
    this.openings = [{ lp: new THREE.Vector3(0, this.deckTop - 0.1, this.zOf(smid)), comp: this.compOfK(smid), size: Math.round(40 * AREA) }];
  }

  // the engine: a block of voxels in the stern hold, clear of the plank storage, the stairs and the hull.
  // A tough casing (ENGC) around a core (ENGK). Breaking the core slows the ship down, all of it gone stops
  // it (engineFactor); the wrench puts the core back.
  buildEngineBlocks(In, set, stairI, sk, SL, b0) {
    const { H, def } = this, mid = this.nx / 2;
    this.eng = new Uint8Array(this.orig.length);
    const sternLen = (b0 - 1) * VS;
    let ew = M(clamp(this.hw * 0.5, 1.2, 2.4)); ew += ew % 2;
    const eh = Math.min(H - M(1.4), M(clamp(def.hold * 0.45, 1.0, 1.8)));
    let el = M(clamp(sternLen * 0.42, 1.6, 3.6));
    const kMin = M(3.0);                          // the plank storage crate sits in the first 3 m
    const nearStairs = (i, k) => i >= stairI[0] - 1 && i <= stairI.at(-1) + 1 && k >= sk - 2 && k < sk + SL + 2;
    // the block plus a one-block gap all round has to be open hold space
    const fits = (i0, k0) => {
      if (k0 + el > b0 - 1) return false;
      for (let k = k0 - 1; k <= k0 + el; k++) for (let i = i0 - 1; i <= i0 + ew; i++) for (let j = 1; j <= eh + 1; j++)
        if (!In(i, j, k) || this.orig[this.idx(i, j, k)] || nearStairs(i, k)) return false;
      return true;
    };
    // ...it can't sit on the plank storage crate...
    const cell = (x, z) => [Math.floor(x / VS + this.nx / 2), Math.floor(z / VS + this.nz / 2)];
    const [ci0, ck0] = cell(STORAGE.x - STORAGE.w / 2, this.zAt(STORAGE.z - STORAGE.l / 2));
    const [ci1, ck1] = cell(STORAGE.x + STORAGE.w / 2, this.zAt(STORAGE.z + STORAGE.l / 2));
    const onCrate = (i0, k0) => i0 <= ci1 && i0 + ew - 1 >= ci0 && k0 <= ck1 && k0 + el - 1 >= ck0;
    // ...and a player (the same 0.8 m footprint and standing height as player.js) must still be able to walk from
    // the bulkhead door to the crate and up to the engine (before: the tug's engine sat 0.4 m behind the door)
    const jTop = Math.min(M(1.8), H - 1), nx = this.nx;
    const walks = (i0, k0) => {
      const inEng = (i, j, k) => i >= i0 && i < i0 + ew && k >= k0 && k < k0 + el && j <= eh + 2;
      const free = (i, k) => {
        if (!In(i, 1, k)) return false;
        for (let j = 1; j <= jTop; j++) if (this.orig[this.idx(i, j, k)] || inEng(i, j, k)) return false;
        return true;
      };
      const body = (i, k) => { for (let a = -1; a <= 2; a++) for (let c = -1; c <= 2; c++) if (!free(i + a, k + c)) return false; return true; };
      const seen = new Uint8Array(nx * (b0 + 1)), q = [];
      for (const i of stairI) if (body(i, b0 - 2)) { seen[(b0 - 2) * nx + i] = 1; q.push(i, b0 - 2); }
      const gap = (i, k, a0, a1, b0_, b1_) => Math.hypot(Math.max(a0 - i, 0, i - a1), Math.max(b0_ - k, 0, k - b1_));
      let crate = false, engine = false;
      while (q.length && !(crate && engine)) {
        const k = q.pop(), i = q.pop();
        if (gap(i, k, ci0, ci1, ck0, ck1) <= M(1.3)) crate = true;
        if (gap(i, k, i0, i0 + ew - 1, k0, k0 + el - 1) <= M(1.0)) engine = true;
        for (const [di, dk] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const ni = i + di, nk = k + dk;
          if (ni < 1 || nk < 1 || ni >= nx - 2 || nk > b0 - 2 || seen[nk * nx + ni] || !body(ni, nk)) continue;
          seen[nk * nx + ni] = 1; q.push(ni, nk);
        }
      }
      return crate && engine;
    };
    // the first spot (aft first, centre line first) that leaves the hold walkable; shrink the engine if none does.
    // Only if no size works at all, fall back to the old rule (it just has to fit).
    let place = null;
    const ew0 = ew, el0 = el;
    for (const needWalk of [true, false]) {
      if (!needWalk) { ew = ew0; el = el0; }
      for (let tries = 0; tries < 4 && !place; tries++) {
        for (const off of [0, 4, -4, 8, -8, 12, -12, 16, -16]) {
          const i0 = mid - ew / 2 + off;
          for (let k0 = kMin; k0 + el <= b0 - 1 && !place; k0++) if (fits(i0, k0) && !onCrate(i0, k0) && (!needWalk || walks(i0, k0))) place = [i0, k0];
          if (place) break;
        }
        if (!place) { ew = Math.max(M(0.8), ew - 2); el = Math.max(M(1.2), el - 2); }
      }
      if (place) break;
    }
    const [i0, k0] = place || [mid - ew / 2, Math.min(kMin, Math.max(1, b0 - 1 - el))];
    for (let k = k0; k < k0 + el; k++) for (let j = 1; j <= eh; j++) for (let i = i0; i < i0 + ew; i++) {
      if (!In(i, j, k) || this.orig[this.idx(i, j, k)]) continue;
      const outer = i === i0 || i === i0 + ew - 1 || j === 1 || j === eh || k === k0 || k === k0 + el - 1;
      set(i, j, k, outer ? T.ENGC : T.ENGK); this.eng[this.idx(i, j, k)] = outer ? 1 : 2;
    }
    // four cylinder heads on top (casing)
    for (let c = 0; c < 4; c++) {
      const kk = k0 + 1 + Math.floor((c + 0.5) * (el - 2) / 4);
      for (const di of [-1, 0]) for (let j = eh + 1; j <= eh + 2; j++) {
        const i = i0 + ew / 2 + di;
        if (j < H - 2 && In(i, j, kk) && !this.orig[this.idx(i, j, kk)]) { set(i, j, kk, T.ENGC); this.eng[this.idx(i, j, kk)] = 1; }
      }
    }
    this.engBox = { i0, k0, w: ew, l: el, h: eh };
    this.engineSize = new THREE.Vector3(ew * VS, eh * VS, el * VS);
    this.engineLp = new THREE.Vector3(this.xOf(i0) - VS / 2 + ew * VS / 2, VS, this.zOf(k0) - VS / 2 + el * VS / 2);     // bottom centre
    this.engineC = this.engineLp.clone().add(new THREE.Vector3(0, eh * VS / 2, 0));                                         // middle
  }

  // the name the hull carries: the owner's name on a player's ship ("Petr's tugboat" -> PETR), FERRYMAN on the
  // ghost ship, otherwise a name picked from the ship's id (the same on every screen)
  // (picked among the names up to `max` letters, so it fits on the bow)
  hullName(max = 99) {
    if (this.ghost) return 'FERRYMAN';
    const clean = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().split('').filter(c => FONT[c]).join('').replace(/\s+/g, ' ').trim();
    const own = /^(.+?)'s /i.exec(this.name || '');
    const pool = HULL_NAMES.filter(n => n.length <= max);
    const list = pool.length ? pool : HULL_NAMES;
    return (own ? clean(own[1]).slice(0, 12) : '') || list[hashStr(this.key + '|' + this.id + '|' + this.name) % list.length];
  }
  hullNumber() { return this.def.pre + (10 + hashStr(this.key + '#' + this.id + '|' + this.name) % 90); }

  // paint on the blocks (colour only, nothing here changes the shape): the name on the bow and the stern (a hull
  // number on warships), draft marks, the hawse pipe, rust streaks, yellow walkway lines and hazard stripes round the
  // stairwell, the floor inside the superstructure, a helipad and missile hatches on the bigger warships
  paintMarks(In, stairI, sk, SL) {
    const { nx, nz, H, def, jd } = this, mid = nx / 2, ex = def.extras || [];
    const war = def.cat === 'war';
    const sideCell = (j, k, s, any = false) => {
      if (k < 0 || k >= nz) return -1;
      for (let a = 0; a < nx; a++) {
        const n = this.idx(s > 0 ? nx - 1 - a : a, j, k), t = this.orig[n];
        if (t) return t === T.HULL || (any && t === T.PAINT) ? n : -1;
      }
      return -1;
    };
    const sternCell = (i, j) => {
      if (i < 0 || i >= nx) return -1;
      for (let k = 0; k < nz; k++) { const n = this.idx(i, j, k), t = this.orig[n]; if (t) return t === T.HULL ? n : -1; }
      return -1;
    };
    const glyphs = s => [...s].map(c => FONT[c] || FONT[' ']);
    const textW = (s, sc) => (s.length * 4 - 1) * sc;
    const pix = (g, c, r, sc) => { const ch = Math.floor(c / (4 * sc)), col = Math.floor((c % (4 * sc)) / sc); return col < 3 && g[ch][Math.floor(r / sc) * 3 + col] === '1'; };
    const wins = (def.hullWin || []).map(w => ({ j0: Math.ceil(w.y0 / VS - 0.5), j1: Math.floor(w.y1 / VS - 0.5), k0: Math.floor(w.z0 * nz), k1: Math.ceil(w.z1 * nz) }));
    const jT = H - 1;
    // the name along both sides, its front end at column kF (reads bow to stern on starboard, stern to bow on port).
    // Hull windows may only cut into the bottom row of the letters.
    const sideText = (s, kF, kMin) => {
      for (const sc of [2, 1]) {
        const W = textW(s, sc), kLo = kF - W + 1, jLo = jT - 5 * sc + 1;
        if (kLo < kMin || jLo < jd + 2 || wins.some(w => w.k1 >= kLo && w.k0 <= kF && w.j1 >= jLo + sc && w.j0 <= jT)) continue;
        const g = glyphs(s);
        for (const side of [1, -1]) for (let c = 0; c < W; c++) {
          const k = side > 0 ? kF - c : kLo + c;
          for (let r = 0; r < 5 * sc; r++) if (pix(g, c, r, sc)) { const n = sideCell(jT - r, k, side); if (n >= 0) this.mark[n] = MK.TXT; }
        }
        return true;
      }
      return false;
    };
    // the name across the transom (seen from behind it reads towards port)
    const sternText = s => {
      const W = textW(s, 1), i0 = Math.round(mid - W / 2);
      if (W > nx - 6 || jT - 4 < jd + 2) return false;
      const g = glyphs(s);
      for (let c = 0; c < W; c++) for (let r = 0; r < 5; r++) if (pix(g, c, r, 1)) { const n = sternCell(i0 + W - 1 - c, jT - r); if (n >= 0) this.mark[n] = MK.TXT; }
      return true;
    };
    const kF = Math.round(nz * 0.88), kMin = Math.round(nz * 0.45);
    const name = this.hullName(Math.floor((kF - kMin + 2) / 4)), first = name.split(' ')[0];
    if (war) sideText(this.hullNumber(), Math.round(nz * 0.86), kMin);
    else if (!sideText(name, kF, kMin)) sideText(first, kF, kMin);
    if (!sternText(name)) sternText(first);
    // draft marks (white ticks at the waterline, bow and stern)
    for (const f of [0.05, 0.94]) for (const s of [1, -1]) for (let j = Math.max(1, jd - 6); j <= jd + 3; j += 2) {
      const n = sideCell(j, Math.round(nz * f), s, true); if (n >= 0) this.mark[n] = MK.DRAFT;
    }
    // the hawse pipe the anchor chain runs through, with a rust run under it
    const kh = Math.round(nz * 0.91), jh = Math.floor((this.deckTop - 0.55) / VS);
    for (const s of [1, -1]) for (let dk = 0; dk < 2; dk++) {
      for (let j = jh - 1; j <= jh; j++) { const n = sideCell(j, kh + dk, s, true); if (n >= 0) this.mark[n] = MK.HAWSE; }
      if (def.rust) for (let j = jh - 2; j > Math.max(jd + 1, jh - 2 - Math.round(6 * def.rust)); j--) { const n = sideCell(j, kh + dk, s, true); if (n >= 0 && !this.mark[n]) this.mark[n] = MK.RUST; }
    }
    // rust streaks running down from the deck edge
    if (def.rust) for (let k = 2; k < nz - 2; k++) for (const s of [1, -1]) {
      const h = hashStr('r' + k * 3 + s + this.key);
      if ((h % 1000) / 1000 > def.rust * 0.1) continue;
      const len = 2 + (h >> 10) % Math.max(2, Math.round(9 * def.rust));
      for (let j = jT; j > Math.max(jd + 1, jT - len); j--) { const n = sideCell(j, k, s, true); if (n >= 0 && !this.mark[n]) this.mark[n] = MK.RUST; }
    }
    // the deck
    const open = (i, k) => !this.orig[this.idx(i, H + 1, k)];
    const deck = (i, k) => this.orig[this.idx(i, H, k)] === T.DECK;
    const inHole = (i, k) => stairI.includes(i) && k >= sk && k < sk + SL;
    const walkLines = !war && def.deck === 'steel';
    for (let k = 1; k < nz - 1; k++) for (let i = 1; i < nx - 1; i++) {
      if (!deck(i, k)) continue;
      const n = this.idx(i, H, k);
      let haz = false;
      for (let a = -1; a <= 1 && !haz; a++) for (let b = -1; b <= 1; b++) if (inHole(i + a, k + b)) { haz = true; break; }
      if (haz) { this.mark[n] = MK.HAZ; continue; }
      if (this.feet[0](i, k)) { this.mark[n] = MK.FLOOR; continue; }
      if (walkLines && open(i, k) && In(i - 1, H, k) && In(i + 1, H, k) && (!In(i - 2, H, k) || !In(i + 2, H, k)) && Math.abs(this.zOf(k) / this.hl) < 0.8) this.mark[n] = MK.YEL;
    }
    // container ship: the hatch-cover seams between the container bays
    if (this.cont) for (let k = this.cont.k0; k <= this.cont.k1; k++) if ((k - this.cont.k0) % (M(6) + 1) === M(6)) for (let i = 0; i < nx; i++) if (deck(i, k) && !this.mark[this.idx(i, H, k)]) this.mark[this.idx(i, H, k)] = MK.SEAM;
    // helipad between the old crane spot and the stern turret
    const st = this.turrets.find(t => t.pos === 'stern');
    if (ex.includes('helipad') && st) {
      const zC = this.zOf(this.craneK) + 0.6, zT = this.zOf(st.k) - 1.0, zc = (zC + zT) / 2, r = Math.min(this.hw - 1.0, (zT - zC) / 2);
      if (r >= 1.8) {
        this.helipad = { z: zc, r };
        for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
          if (!deck(i, k) || !open(i, k)) continue;
          const dx = Math.abs(this.xOf(i)), dz = Math.abs(this.zOf(k) - zc), d = Math.hypot(dx, dz);
          if (d > r) continue;
          const H_ = (dx >= 0.5 && dx <= 0.8 && dz < 1.0) || (dz < 0.15 && dx < 0.8);
          this.mark[this.idx(i, H, k)] = d > r - 0.3 || H_ ? MK.HELI : MK.PAD;
        }
      }
    }
    // missile hatches (a grid of lids) between the helm console and the bow turret
    const bt = this.turrets.find(t => t.pos === 'bow');
    if (ex.includes('vls') && bt) {
      const z0 = this.cabinFront + 2.9, z1 = this.zOf(bt.k) - 2.1;
      if (z1 - z0 >= 0.8) {
        const k0 = Math.ceil(z0 / VS + nz / 2), k1 = Math.floor(z1 / VS + nz / 2), wHalf = M(1.2);
        for (let k = k0; k <= k1; k++) for (let i = mid - wHalf; i < mid + wHalf; i++) {
          if (!deck(i, k) || !open(i, k) || !In(i - M(0.6), H, k) || !In(i + M(0.6), H, k)) continue;
          this.mark[this.idx(i, H, k)] = (i - mid + wHalf) % 3 === 0 || (k - k0) % 3 === 0 ? MK.VLSF : MK.VLS;
        }
      }
    }
  }

  // the colour of one block: its type, the ship's colours, painted markings, then the scars (soot round holes,
  // plank patches where it was repaired)
  colorOf(n, c) {
    const t = this.orig[n], p = this.pal, H = this.H, def = this.def;
    const nx = this.nx, ny = this.ny, i = n % nx, j = ((n / nx) | 0) % ny, k = (n / (nx * ny)) | 0;
    const mk = this.mark[n];
    let jit = 0.95 + (((n * 2654435761) >>> 0) % 1000) / 1000 * 0.07;
    // warships: a faint splinter camouflage in shades of their own colour across the hull and the superstructure
    const camo = () => { const f = (k * 0.35 + j * 1.0 + 6 * Math.sin(k * 0.045)) / M(2.4); return [1, 0.88, 0.78][((Math.floor(f) % 3) + 3) % 3]; };
    if (t === T.HULL) {
      const sw = def.sweep ? Math.round(def.sweep * M(0.6) * Math.max(0, this.zOf(k) / this.hl - 0.2) / 0.8) : 0;
      if (!p.war && j >= p.s0 + sw && j < p.s1 + sw && j < H) c.copy(p.stripe);
      else if (j <= this.jd + 1) c.copy(p.boot);
      else c.copy(p.hull).multiplyScalar(p.war ? camo() : 1);
    } else if (t === T.PAINT) c.copy(p.paint);
    else if (t === T.DECK) {
      if (p.teak) { const plank = Math.floor(i * VS / 0.4); c.copy(p.deck).multiplyScalar((plank % 2 ? 1 : 0.9) * (0.92 + ((plank * 7919) % 13) / 100) * ((k + plank * 7) % M(4) === 0 ? 0.78 : 1)); }
      else c.copy(p.deck).multiplyScalar(i % M(2) === 0 || k % M(2.4) === 0 ? 0.85 : 1);
      jit = 1;
    } else if (t === T.BULK) c.copy(p.bulk);
    else if (t === T.STAIR) c.copy(p.bulk).multiplyScalar(j % 2 ? 0.8 : 1);
    else if (t === T.FRAME) c.copy(p.frame).multiplyScalar(j === H - 1 ? 0.9 : 1);
    else if (t === T.CABIN) c.copy(p.cabin).multiplyScalar(p.war ? camo() : 1);
    else if (t === T.RAIL) c.copy(mk === MK.BULW ? (j + 1 < ny && this.orig[n + nx] === T.RAIL ? p.hull : p.trim) : p.trim);
    else if (t === T.PORT) { c.copy(j <= H ? p.porthole : p.glass); jit = 1; }
    else if (t === T.CONT) c.copy(p.conts[this.contCol[n]]).multiplyScalar(k % 2 ? 0.86 : 1);
    else if (t === T.ENGC) c.copy(p.engCasing).multiplyScalar(j % 3 === 0 ? 0.82 : k % 4 === 0 ? 0.9 : 1);    // ribbed engine block
    else if (t === T.ENGK) { c.copy(p.engCore).multiplyScalar((i + j + k) % 2 ? 0.85 : 1.1); jit = 1; }        // glowing copper core
    else c.copy(p.roof);
    // markings
    if (mk && mk !== MK.BULW) {
      if (mk === MK.TXT) c.copy(p.txt);
      else if (mk === MK.YEL) c.copy(p.yellow);
      else if (mk === MK.HAZ) c.copy((i + k) % 4 < 2 ? p.yellow : p.black);
      else if (mk === MK.HELI) c.copy(p.white);
      else if (mk === MK.PAD) c.copy(p.pad);
      else if (mk === MK.VLS) c.copy(p.vls);
      else if (mk === MK.VLSF) c.copy(p.vlsf);
      else if (mk === MK.DRAFT) c.copy(p.white);
      else if (mk === MK.HAWSE) c.copy(p.black);
      else if (mk === MK.RUST) c.lerp(p.rust, 0.35 + ((n * 40503) % 7) / 20);
      else if (mk === MK.BAND && t === T.CABIN) c.copy(p.stripe);
      else if (mk === MK.FLOOR) c.copy(p.floor).multiplyScalar(p.teak ? 1 : (Math.floor(i / 2) + Math.floor(k / 2)) % 2 ? 0.86 : 1);
      else if (mk === MK.SEAM) c.multiplyScalar(0.7);
      jit = mk === MK.RUST ? jit : 1;
    }
    // scars: a plank patch over a repaired block (not the engine), soot round holes
    if (this.patched[n] && t !== T.ENGC && t !== T.ENGK) {
      const board = (t === T.DECK || t === T.ROOF || t === T.FRAME) ? i + (k >> 2) : j + (k >> 3);
      c.copy(p.patch).multiplyScalar([1, 0.86, 0.94, 0.8][board % 4]);
    }
    if (this.soot[n]) c.lerp(p.soot, this.soot[n] * 0.22);
    return c.multiplyScalar(jit);
  }
  paintCell(n) {
    if (this.inst[n] < 0) return;
    this.mesh.setColorAt(this.inst[n], this.colorOf(n, cTmp));
    this.colDirty = true;
  }
  // soot spreads to the blocks round a hole (and to the one under / over it)
  scorch(n) {
    const nx = this.nx, ny = this.ny, i = n % nx, j = ((n / nx) | 0) % ny, k = (n / (nx * ny)) | 0;
    for (const [a, b, c] of NB6) {
      const ii = i + a, jj = j + b, kk = k + c;
      if (ii < 0 || jj < 0 || kk < 0 || ii >= nx || jj >= ny || kk >= this.nz) continue;
      const m = this.idx(ii, jj, kk);
      if (!this.cells[m] || this.soot[m] >= 3) continue;
      this.soot[m]++; this.paintCell(m);
    }
  }
  // back to factory paint (the dock / a full repair)
  clearScars() {
    this.soot.fill(0); this.patched.fill(0);
    this.recolor();
  }

  recolor(colors) {
    if (colors) this.colors = colors;
    const C3 = x => new THREE.Color(x), gh = this.ghost, def = this.def;
    const hull = C3(this.colors.hull), trim = C3(this.colors.trim), stripe = C3(this.colors.sail);
    const war = def.cat === 'war' && !gh, teak = def.deck === 'teak';
    const cabin = war ? hull.clone().lerp(trim, 0.5) : trim.clone();
    const lum = hull.r * 0.2126 + hull.g * 0.7152 + hull.b * 0.0722;
    this.pal = {
      war, teak, hull, trim, stripe, cabin,
      deck: C3(gh ? '#2f3530' : teak ? '#b08a58' : war ? '#5b615f' : '#77807a'),
      bulk: C3('#5a5f62'), frame: C3(gh ? '#26302b' : '#676d70'), paint: C3(gh ? '#16201b' : '#8a2a22'),
      glass: C3(gh ? '#3dff9e' : '#1d3442'), porthole: C3(gh ? '#3dff9e' : '#8fc4dc'),
      roof: cabin.clone().multiplyScalar(war ? 0.8 : 0.82), boot: C3('#1c1c1e'),
      conts: CONT_COLS.map(C3), engCasing: C3('#3f5a4a'), engCore: C3('#e0782a'),
      txt: C3(gh ? '#3dff9e' : lum > 0.25 ? '#1a1c1e' : '#f2efe6'),
      yellow: C3('#e0b024'), black: C3('#161718'), white: C3('#f0efe9'), pad: C3('#3c4542'), vls: C3('#2a2e30'), vlsf: C3('#868c8e'),
      rust: C3('#7a3e1c'), floor: C3(teak ? '#a08c70' : '#55626d'), patch: C3('#9a7448'), soot: C3('#17120f'),
      s0: this.H - M(0.75), s1: this.H - M(0.25),
    };
    for (let n = 0; n < this.orig.length; n++) if (this.orig[n]) this.mesh.setColorAt(this.inst[n], this.colorOf(n, cTmp));
    this.mesh.instanceColor.needsUpdate = true;
    if (this.stripeMat) this.stripeMat.color.set(this.colors.sail);
    if (this.hazeMat) this.hazeMat.color.copy(this.pal.cabin);
    if (this.flag) this.flag.material.color.set(this.colors.sail);
  }

  // ---------- deck gear that sits on the blocks ----------
  // A group for a piece of gear standing on (or hanging from) the blocks round x, y, z (ship space, y = where it
  // touches). When over half of those blocks are shot away it falls off into the sea; repairing them brings it back.
  propOn(x, y, z, r = 0.4) {
    const g = new THREE.Group();
    this.group.add(g);
    const [ci, cj, ck] = this.cellOf(x, y, z), rc = Math.max(1, Math.round(r / VS)), cells = [];
    for (let k = ck - rc; k <= ck + rc; k++) for (let i = ci - rc; i <= ci + rc; i++) for (let j = cj - 3; j <= cj + 1; j++) {
      if (i < 0 || j < 0 || k < 0 || i >= this.nx || j >= this.ny || k >= this.nz) continue;
      const n = this.idx(i, j, k);
      if (this.orig[n]) cells.push(n);
    }
    if (!cells.length) return g;
    const rec = { g, lp: new THREE.Vector3(x, y, z), left: cells.filter(n => this.cells[n]).length, need: Math.ceil(cells.length * 0.5), down: false };
    for (const n of cells) { let a = this.props.get(n); if (!a) this.props.set(n, a = []); a.push(rec); }
    if (rec.left < rec.need) { rec.down = true; g.visible = false; }
    return g;
  }
  // knocked off: hide it on the ship and send a copy tumbling into the sea
  dropProp(r) {
    r.down = true; r.g.visible = false;
    if (this.sunk || !G.scene || !r.g.children.length) return;
    const w = new THREE.Group(), inner = r.g.clone(true);
    inner.visible = true; inner.position.copy(r.lp).negate();
    w.add(inner);
    this.group.matrixWorld.decompose(v1, w.quaternion, v2);
    w.position.copy(this.toWorld(v1.copy(r.lp)));
    G.scene.add(w);
    const out = this.dirToWorld(v3.set(Math.sign(r.lp.x) || rand(-1, 1), 0.2, rand(-0.4, 0.4)).normalize());
    const vel = this.velocity(new THREE.Vector3()).addScaledVector(out, rand(2, 4.5));
    vel.y += rand(2.5, 4.5);
    FALLING.push({ o: w, v: vel, spin: new THREE.Vector3(rand(-2.5, 2.5), rand(-1, 1), rand(-2.5, 2.5)), t: 0, wet: false });
    if (FALLING.length > 30) { FALLING[0].o.parent?.remove(FALLING[0].o); FALLING.shift(); }
    const p = w.position;
    FX.smoke(p.x, p.y, p.z, 0.6, true);
    for (let i = 0; i < 3; i++) FX.spark(p.x, p.y, p.z);
    sfx.crash?.(p);
  }

  buildProps() {
    const dt = this.deckTop, def = this.def, war = def.cat === 'war';
    const add = (geo, mat, x, y, z, parent = this.group) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
    const top = this.tiers.at(-1), roofY = (top.base + top.h + 2) * VS;
    this.stripeMat = new THREE.MeshStandardMaterial({ color: this.colors.sail, roughness: 0.5, emissive: this.ghost ? '#0f5' : '#000', emissiveIntensity: this.ghost ? 0.4 : 0 });
    this.hazeMat = new THREE.MeshStandardMaterial({ color: this.pal.cabin, roughness: 0.6, metalness: 0.2 });
    // funnel (warships: in their grey, the others in the company colour)
    if (def.funnel) {
      const f = def.funnel, fz = this.zOf(Math.round(def.funnel.z * this.nz));
      const xs = f.n === 2 ? [-f.r * 1.6, f.r * 1.6] : [0];
      for (const fx of xs) {
        const fy = (this.topAt(fx, fz, true) ?? dt);
        const g = this.propOn(fx, fy, fz, f.r);
        const body = add(new THREE.CylinderGeometry(f.r, f.r * 1.15, f.h, 16), war ? this.hazeMat : this.stripeMat, fx, fy + f.h / 2, fz, g); body.scale.z = 1.6; body.rotation.x = -0.12;
        const cap = add(new THREE.CylinderGeometry(f.r * 1.02, f.r * 1.02, f.h * 0.16, 16), dark, fx, fy + f.h * 0.93, fz - f.h * 0.05, g); cap.scale.z = 1.6; cap.rotation.x = -0.12;
        const band = add(new THREE.CylinderGeometry(f.r * 1.03, f.r * 1.03, f.h * 0.1, 16), war ? dark : white, fx, fy + f.h * 0.6, fz - f.h * 0.035, g); band.scale.z = 1.6; band.rotation.x = -0.12;
        // the exhaust pipes poking out of the top and a ship's horn on the front
        for (const s of [-1, 1]) add(new THREE.CylinderGeometry(f.r * 0.16, f.r * 0.16, f.h * 0.22, 8), dark, fx + s * f.r * 0.35, fy + f.h * 1.04, fz - f.h * 0.1, g);
        add(new THREE.CylinderGeometry(0.05, 0.12, 0.45, 8).rotateX(Math.PI / 2), yellow, fx, fy + f.h * 0.78, fz + f.r * 1.75 - f.h * 0.06, g);
        this.smokeLp = new THREE.Vector3(fx, fy + f.h + 0.2, fz - f.h * 0.1);
        this.funnelG = g;
      }
    }
    this.buildExtras(add, dt, roofY);
    // radar mast on the top tier, with the navigation lights on the roof corners
    const rz = this.zOf(top.k1) - 1.2, rg = this.propOn(0, roofY, rz, 0.3);
    add(new THREE.CylinderGeometry(0.06, 0.08, 2.4, 6), white, 0, roofY + 1.2, rz, rg);
    this.radar = add(new THREE.BoxGeometry(1.6, 0.12, 0.2), dark, 0, roofY + 2.45, rz, rg);
    add(new THREE.BoxGeometry(1.2, 0.08, 0.08), white, 0, roofY + 1.6, rz, rg);
    add(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#fff4d0', emissiveIntensity: 2 }), 0, roofY + 1.75, rz + 0.08, rg);   // masthead light
    for (const [s, col] of [[1, '#ff2a2a'], [-1, '#22ff55']]) {
      const lx = s * top.half * VS, lz = this.zOf(top.k1);
      add(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 2 }), lx, roofY - 0.1, lz, this.propOn(lx - s * 0.1, roofY - 0.1, lz, 0.2));
    }
    if (def.arch) {   // yacht radar arch
      const az = this.zOf(top.k0) + 0.6, ag = this.propOn(0, roofY, az, top.half * VS);
      for (const s of [1, -1]) { const leg = add(new THREE.BoxGeometry(0.2, 1.6, 0.6), white, s * (top.half * VS - 0.3), roofY + 0.7, az, ag); leg.rotation.z = s * 0.25; }
      add(new THREE.BoxGeometry(top.half * VS * 2 - 0.2, 0.25, 0.7), white, 0, roofY + 1.5, az, ag);
      this.archTop = { y: roofY + 1.62, z: az, g: ag };
    }
    // lifeboats along the sides, each in a pair of davits
    if (def.extras?.includes('lifeboats')) {
      const t1 = this.tiers[1] || this.tiers[0], y = (t1.base + 3) * VS;
      for (let k = t1.k0 + M(3); k < t1.k1 - M(2.5); k += M(5.5)) for (const s of [1, -1]) {
        const x = s * (t1.half * VS + 0.55), z = this.zOf(k), g = this.propOn(s * t1.half * VS, y, z, 0.6);
        const lb = add(new THREE.CapsuleGeometry(0.55, 2.4, 4, 10), orange, x, y, z, g);
        lb.rotation.x = Math.PI / 2; lb.scale.set(1, 1, 0.7);
        add(new THREE.BoxGeometry(1.0, 0.12, 2.6), white, x, y + 0.36, z, g);                 // the canopy's white top
        for (const dz of [-1.2, 1.2]) {
          const arm = add(new THREE.BoxGeometry(0.1, 1.5, 0.1), steel, s * (t1.half * VS + 0.3), y + 0.5, z + dz, g); arm.rotation.z = -s * 0.5;
          add(new THREE.CylinderGeometry(0.012, 0.012, 0.6, 4), dark, x, y + 0.75, z + dz, g);
        }
      }
    }
    // stern flag
    const fg = this.propOn(0, dt, -this.hl + 0.5, 0.3);
    add(new THREE.CylinderGeometry(0.03, 0.04, 2.6, 6), steel, 0, dt + 1.3, -this.hl + 0.5, fg);
    this.flag = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.7, 6, 1), new THREE.MeshStandardMaterial({ color: this.colors.sail, side: THREE.DoubleSide }));
    this.flag.geometry.translate(0, 0, -0.6); this.flag.rotation.y = Math.PI / 2;
    this.flag.position.set(0, dt + 2.3, -this.hl + 0.5);
    fg.add(this.flag);
    // bow light on a little pole, over the bulwark
    const by = this.fore ? this.fore.top + 1.2 : Math.max(dt + 1.2, this.bowTop + 0.35), bz = this.hl - 0.6;
    const blg = this.propOn(0, this.topAt(0, bz, true) ?? dt, bz, 0.3);
    add(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#ffe9b0', emissiveIntensity: 2 }), 0, by, bz, blg);
    const poleB = this.topAt(0, bz, true) ?? dt;
    if (by - poleB > 0.2) add(new THREE.CylinderGeometry(0.03, 0.04, by - poleB, 6), steel, 0, (by + poleB) / 2 - 0.05, bz, blg);
    this.lampLp = new THREE.Vector3(0, this.deckTop - 0.6, this.zOf(this.stair.k0 + 3));
    // a sign over the stairwell and a lamp bulb you can actually see
    if (!signTex) {
      const c = document.createElement('canvas'); c.width = 256; c.height = 64;
      const x = c.getContext('2d');
      x.fillStyle = '#e0a82a'; x.fillRect(0, 0, 256, 64); x.fillStyle = '#1d1f22'; x.fillRect(6, 6, 244, 52);
      x.fillStyle = '#e0a82a'; x.font = 'bold 36px sans-serif'; x.textAlign = 'center'; x.fillText('⬇ HOLD', 128, 45);
      signTex = new THREE.CanvasTexture(c);
    }
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.25), new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide }));
    sign.position.set(0, dt + 2.1, this.zOf(this.stair.k1) + 0.3);
    this.group.add(sign);
    add(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#ffd9a0', emissiveIntensity: 3 }), 0, this.deckTop - 0.35, this.zOf(this.stair.k0 + 3));

    // helm console in front of the superstructure: wheel, throttle telegraph, a little screen
    const t0 = this.tiers[0];
    const hx = Math.min(1.5, t0.half * VS * 0.6);
    this.wheelLp = new THREE.Vector3(hx, dt, this.cabinFront + 2.0);
    this.driverLp = new THREE.Vector3(hx, dt, this.cabinFront + 0.8);
    const hg = new THREE.Group(); hg.position.copy(this.wheelLp);
    add(new THREE.BoxGeometry(0.8, 0.95, 0.45), white, 0, 0.47, 0, hg);
    const panel = add(new THREE.BoxGeometry(0.78, 0.05, 0.5), dark, 0, 1.0, -0.05, hg); panel.rotation.x = -0.5;
    add(new THREE.BoxGeometry(0.3, 0.1, 0.02), new THREE.MeshBasicMaterial({ color: '#4fd1ff' }), 0, 1.03, -0.12, hg).rotation.x = -0.5;
    this.wheel = new THREE.Group();
    this.wheel.add(new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.025, 6, 18), dark));
    for (let s = 0; s < 3; s++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.02, 0.02), dark); sp.rotation.z = s * Math.PI / 3; this.wheel.add(sp); }
    this.wheel.position.set(0, 1.12, -0.32); this.wheel.rotation.x = -0.5;
    this.throttleLever = add(new THREE.BoxGeometry(0.04, 0.18, 0.04), new THREE.MeshStandardMaterial({ color: '#d33' }), 0.28, 1.1, -0.05, hg);
    hg.add(this.wheel);
    this.group.add(hg);

    this.buildEngine(add);
    this.buildAnchor(add, dt);

    // deck guns (bought); every pair can be a different type
    this.cannons = [];
    this.gunK.forEach((k, n) => {
      const type = CANNONS[this.gunTypes[n]] ? this.gunTypes[n] : 'deckgun';
      for (const side of [1, -1]) {
        const x = this.deckEdge(k, side) - side * 1.0;
        const Y = CANNONS[type].yaw;
        const c = { side, pair: n, type, lp: new THREE.Vector3(x, dt, this.zOf(k)), yaw: 0, ymin: -Y, ymax: Y, pitch: CANNONS[type].pitch, cd: 0, heat: 0, over: false, user: null };
        const { g, pivot, parts } = buildMount(type, side);
        g.position.copy(c.lp);
        c.group = g; c.pivot = pivot; c.parts = parts;
        this.group.add(g);
        this.cannons.push(c);
      }
    });
    // warship turrets: the naval gun, built in (not a bought gun pair). yaw 0 = to starboard (+x), so the bow
    // turret faces +z at yaw π/2 and swings almost all the way round from there
    for (const t of this.turrets) {
      const N = CANNONS.naval, mid = t.pos === 'bow' ? Math.PI / 2 : -Math.PI / 2;
      const c = { side: 1, pair: -1, turret: t.pos, type: 'naval', lp: new THREE.Vector3(0, dt, this.zOf(t.k)), yaw: mid, ymin: mid - N.yaw, ymax: mid + N.yaw, standDz: t.pos === 'bow' ? -1.6 : 1.6, pitch: N.pitch, cd: 0, heat: 0, over: false, user: null };
      const { g, pivot, parts } = buildMount('naval', 1);
      g.position.copy(c.lp);
      c.group = g; c.pivot = pivot; c.parts = parts;
      this.group.add(g);
      this.cannons.push(c);
    }

    // boarding ladders (steel) on both sides
    this.ladders = [];
    const lz = this.zOf(this.ladK);
    for (const side of [1, -1]) {
      const lx = this.deckEdge(this.ladK, side) + side * (VS / 2 + 0.05);
      const bottom = this.draft - 2.2, len = dt - bottom + 0.9;
      const lg = new THREE.Group();
      for (const dz of [-0.3, 0.3]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, len, 5), steel); r.position.set(0, len / 2, dz); lg.add(r); }
      for (let y = 0.3; y < len - 0.8; y += 0.33) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.6, 5), steel); r.rotation.x = Math.PI / 2; r.position.set(0, y, 0); lg.add(r); }
      // grab handles over the deck edge
      for (const dz of [-0.3, 0.3]) { const h = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.025, 5, 10, Math.PI), steel); h.position.set(-side * 0.2, len - 0.7, dz); h.rotation.y = Math.PI / 2; lg.add(h); }
      lg.position.set(lx, bottom, lz);
      this.group.add(lg);
      this.ladders.push({ side, x: lx, z: lz, bottom, top: dt });
    }
  }

  // the engine room: the block itself is voxels (buildEngineBlocks); these are the bits around it
  buildEngine(add) {
    const { x: w, y: h, z: l } = this.engineSize;
    const g = new THREE.Group(); g.position.copy(this.engineLp);
    add(new THREE.CylinderGeometry(Math.min(0.45, h * 0.4), Math.min(0.45, h * 0.4), 0.14, 18).rotateX(Math.PI / 2), dark, 0, h * 0.45, -l / 2 - 0.08, g);   // flywheel
    add(new THREE.CylinderGeometry(0.07, 0.07, 1.4, 8), dark, 0, h * 0.3, -l / 2 - 0.8, g).rotation.x = Math.PI / 2;                                         // prop shaft
    const ph = Math.max(0.3, this.deckTop - VS - h - 0.25);
    add(new THREE.CylinderGeometry(0.09, 0.09, ph, 8), steel, w / 2 - 0.25, h + 0.15 + ph / 2, l / 2 - 0.35, g);                                             // exhaust up through the deck
    add(new THREE.BoxGeometry(0.06, 0.35, 0.45), dark, -w / 2 - 0.04, h * 0.6, l * 0.2, g);
    this.engineGauge = add(new THREE.CircleGeometry(0.09, 12), new THREE.MeshBasicMaterial({ color: '#7dff9a' }), -w / 2 - 0.075, h * 0.6, l * 0.2, g);
    this.engineGauge.rotation.y = -Math.PI / 2;
    this.engineLamp = add(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: '#ff2a1a' }), w / 2 - 0.25, h + 0.1, -l / 2 + 0.3, g);
    this.engineLamp.visible = false;
    this.group.add(g);
  }

  // anchor at the bow; the chain runs out when you drop it
  buildAnchor(add, dt) {
    const zN = 0.82, z = zN * this.hl, x = this.halfAt(0.85, zN) + 0.06;
    this.anchorLp = new THREE.Vector3(x, dt - 0.5, z);
    const g = new THREE.Group();
    add(new THREE.BoxGeometry(0.08, 0.7, 0.08), dark, 0, -0.35, 0, g);
    add(new THREE.TorusGeometry(0.28, 0.05, 6, 12, Math.PI), dark, 0, -0.62, 0, g).rotation.z = Math.PI;
    add(new THREE.BoxGeometry(0.06, 0.06, 0.5), dark, 0, -0.08, 0, g);
    g.position.copy(this.anchorLp);
    this.anchorMesh = g;
    this.chain = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 5), dark);
    this.chain.visible = false;
    this.group.add(g, this.chain);
  }

  // type-specific equipment that makes every ship look different. Every piece sits in a propOn() group, so it
  // falls off when the blocks under it are shot away.
  buildExtras(add, dt, roofY) {
    const ex = this.def.extras || [], war = this.def.cat === 'war';
    const P = (x, y, z, r) => this.propOn(x, y, z, r);
    const rubber = new THREE.MeshStandardMaterial({ color: '#151515', roughness: 0.9 });
    const green = new THREE.MeshStandardMaterial({ color: '#2f6b3a', roughness: 0.8 });
    const poolMat = new THREE.MeshStandardMaterial({ color: '#2fb4d8', roughness: 0.1, metalness: 0.2, emissive: '#0a4a5a', emissiveIntensity: 0.4 });
    const roofOf = t => (t.base + t.h + 2) * VS;
    const top = this.tiers.at(-1), t0 = this.tiers[0], half = top.half * VS;
    const kz = z => Math.round(z / VS + this.nz / 2);
    const freeSide = k => Math.abs(k - this.ladK) > M(1.4) && !this.gunK.some(g => Math.abs(k - g) < M(1.6)) && Math.abs(k - this.craneK) > M(2);
    if (ex.includes('fenders')) {
      for (let z = -this.hl + 1; z < this.hl - 1.5; z += 1.3) for (const s of [1, -1]) {
        const k = kz(z), x = this.deckEdge(k, s);
        const tyre = add(new THREE.TorusGeometry(0.32, 0.13, 8, 14), rubber, x + s * 0.28, dt - 0.55, z, P(x, dt - 0.3, z, 0.2));
        tyre.rotation.y = Math.PI / 2;
      }
      add(new THREE.BoxGeometry(1.6, 1.1, 0.5), rubber, 0, (this.fore ? this.fore.top - 0.4 : dt - 0.2), this.hl - 0.1, P(0, dt - 0.4, this.hl - 0.4, 0.5));
    }
    if (ex.includes('knees')) {          // tug: the tall rubber push knees on the stem
      const yTop = (this.fore ? this.fore.top : dt) + 0.3, yBot = dt - 1.6;
      for (const s of [1, -1]) {
        let z = this.hl - 0.3;
        for (let k = this.nz - 1; k > 0; k--) if (this.halfAt(0.8, this.zOf(k) / this.hl) >= 0.55) { z = this.zOf(k) + 0.1; break; }
        add(new THREE.BoxGeometry(0.34, yTop - yBot, 0.4), rubber, s * 0.55, (yTop + yBot) / 2, z, P(s * 0.5, dt - 0.4, z - 0.2, 0.3));
      }
    }
    if (ex.includes('bitt')) {
      const z = this.zAt(1.4), g = P(0, dt, z, 0.4);
      for (const s of [1, -1]) add(new THREE.CylinderGeometry(0.16, 0.18, 0.7, 10), steel, s * 0.35, dt + 0.35, z, g);
      add(new THREE.BoxGeometry(0.9, 0.1, 0.12), steel, 0, dt + 0.6, z, g);
    }
    if (ex.includes('towarch')) {
      const z = this.zAt(3.4), h = 2.3, x = this.hw - 1.0, g = P(0, dt, z, x);
      for (const s of [1, -1]) add(new THREE.BoxGeometry(0.22, h, 0.22), steel, s * x, dt + h / 2, z, g);
      const bar = add(new THREE.CylinderGeometry(0.11, 0.11, x * 2 + 0.2, 10), steel, 0, dt + h, z, g); bar.rotation.z = Math.PI / 2;
      const wg = P(0, dt, this.zAt(5.2), 0.6);
      const winch = add(new THREE.CylinderGeometry(0.4, 0.4, 1.3, 14), new THREE.MeshStandardMaterial({ color: '#b02a1e' }), 0, dt + 0.5, this.zAt(5.2), wg); winch.rotation.z = Math.PI / 2;
      for (const s of [1, -1]) add(new THREE.BoxGeometry(0.1, 0.9, 0.9), steel, s * 0.7, dt + 0.45, this.zAt(5.2), wg);
    }
    if (ex.includes('swim')) {
      const g = P(0, this.draft + 0.4, -this.hl + 0.2, 0.8);
      add(new THREE.BoxGeometry(this.hw * 1.5, 0.14, 1.3), white, 0, this.draft + 0.35, -this.hl - 0.6, g);
      add(new THREE.BoxGeometry(this.hw * 1.2, 0.1, 0.1), steel, 0, this.draft + 0.9, -this.hl - 1.2, g);
    }
    if (ex.includes('sunbeds')) for (const s of [1, -1]) {
      const z = this.zOf(Math.round(this.nz * 0.8)), g = P(s * 0.55, dt, z, 0.4);
      add(new THREE.BoxGeometry(0.7, 0.25, 1.9), white, s * 0.55, dt + 0.13, z, g);
      const back = add(new THREE.BoxGeometry(0.7, 0.08, 0.6), white, s * 0.55, dt + 0.4, z - 0.75, g); back.rotation.x = -0.6;
    }
    if (ex.includes('gantry')) {
      const z = -this.hl + 1.1, h = 5.2, x = this.hw - 0.7, g = P(0, dt, z, x);
      const orangeM = new THREE.MeshStandardMaterial({ color: '#e0701e', roughness: 0.5, metalness: 0.3 });
      for (const s of [1, -1]) { const leg = add(new THREE.BoxGeometry(0.3, h, 0.3), orangeM, s * x, dt + h / 2, z, g); leg.rotation.x = -0.18; }
      add(new THREE.BoxGeometry(x * 2 + 0.3, 0.35, 0.35), orangeM, 0, dt + h - 0.1, z - 0.45, g);
      for (const s of [1, -1]) add(new THREE.CylinderGeometry(0.15, 0.15, 0.25, 10).rotateZ(Math.PI / 2), steel, s * 1.2, dt + h - 0.5, z - 0.45, g);
      if (ex.includes('floats')) {      // a string of orange net floats hanging off the gantry
        const fm = new THREE.MeshStandardMaterial({ color: '#ff6a1a', roughness: 0.5 });
        for (let n = 0; n < 7; n++) {
          const fx = -x * 0.8 + n * x * 1.6 / 6, sag = Math.sin(n / 6 * Math.PI) * 0.35;
          add(new THREE.SphereGeometry(0.17, 10, 8), fm, fx, dt + h - 0.5 - sag, z - 0.45, g);
        }
      }
    }
    if (ex.includes('drum')) {
      const g = P(0, dt, this.zAt(3.1), 1.0);
      const drum = add(new THREE.CylinderGeometry(0.75, 0.75, 2.6, 18), green, 0, dt + 0.95, this.zAt(3.1), g); drum.rotation.z = Math.PI / 2;
      for (const s of [1, -1]) { const cap = add(new THREE.CylinderGeometry(0.95, 0.95, 0.08, 18), steel, s * 1.32, dt + 0.95, this.zAt(3.1), g); cap.rotation.z = Math.PI / 2; }
      add(new THREE.BoxGeometry(2.4, 0.2, 2.2), green, 1.6, dt + 0.1, this.zAt(9), P(1.6, dt, this.zAt(9), 0.8));    // nets on deck
    }
    if (ex.includes('boxes')) {          // trawler: stacks of blue fish boxes on the starboard side of the work deck
      const bm = [new THREE.MeshStandardMaterial({ color: '#2f6fb3', roughness: 0.7 }), new THREE.MeshStandardMaterial({ color: '#d8d4c8', roughness: 0.7 })];
      const bx = this.hw - 1.4, bz = this.zAt(6.5), g = P(bx, dt, bz, 0.6);
      for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) for (let c = 0; c < 3 - ((a + b) % 2); c++)
        add(new THREE.BoxGeometry(0.58, 0.28, 0.44), bm[c === 2 ? 1 : 0], bx + (a - 0.5) * 0.6, dt + 0.14 + c * 0.29, bz + (b - 0.5) * 0.46, g);
    }
    if (ex.includes('mast')) {
      const y = roofOf(top), z = this.zOf(top.k0) + 0.5, g = P(0, y, z, 0.3);
      add(new THREE.CylinderGeometry(0.1, 0.14, 5, 8), white, 0, y + 2.5, z, g);
      for (const s of [1, -1]) { const boom = add(new THREE.CylinderGeometry(0.06, 0.06, 7, 6), steel, s * 2.9, y + 2.4, z, g); boom.rotation.z = s * 1.05; }
    }
    if (ex.includes('navmast')) {      // warships: a tall tripod mast with a yardarm, a radar dish and a rotating array
      const y = roofOf(top), z = this.zOf(top.k0) + 0.7, H = 3 + this.hl * 0.12, g = P(0, y, z, 0.5);
      add(new THREE.CylinderGeometry(0.09, 0.13, H, 8), steel, 0, y + H / 2, z, g);
      for (const s of [1, -1]) { const leg = add(new THREE.CylinderGeometry(0.05, 0.06, H * 0.8, 6), steel, s * 0.45, y + H * 0.38, z - 0.3, g); leg.rotation.z = s * 0.14; }
      add(new THREE.BoxGeometry(2.6, 0.07, 0.07), steel, 0, y + H * 0.8, z, g);
      add(new THREE.BoxGeometry(1.3, 0.5, 0.12), white, 0, y + H + 0.3, z, g).rotation.x = -0.2;
      add(new THREE.BoxGeometry(0.5, 0.18, 0.5), steel, 0, y + H * 0.62, z + 0.25, g);                       // a platform half way up
      for (const s of [1, -1]) add(new THREE.SphereGeometry(0.06, 6, 4), new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#ffe9b0', emissiveIntensity: 2 }), s * 1.25, y + H * 0.8, z, g);
      for (const s of [1, -1]) add(new THREE.CylinderGeometry(0.012, 0.02, 2.2, 4), dark, s * 1.2, y + H * 0.8 + 1.1, z, g);   // whip aerials
    }
    if (ex.includes('ramp')) {
      const g = P(0, dt, -this.hl + 0.3, 1.0);
      const ramp = add(new THREE.BoxGeometry(this.hw * 1.1, 2.4, 0.2), steel, 0, dt + 1.0, -this.hl - 0.15, g); ramp.rotation.x = 0.12;
      for (const s of [1, -1]) add(new THREE.BoxGeometry(0.12, 2.8, 0.12), steel, s * this.hw * 0.58, dt + 1.4, -this.hl + 0.1, g);
    }
    if (ex.includes('cranes') && this.cont) {
      const yellowM = new THREE.MeshStandardMaterial({ color: '#e0b020', roughness: 0.5, metalness: 0.3 });
      for (const f of [0.38, 0.62]) {
        const z = this.zOf(Math.round(this.cont.k0 + (this.cont.k1 - this.cont.k0) * f)), g = P(this.hw - 1.0, dt, z, 0.6);
        add(new THREE.CylinderGeometry(0.45, 0.6, 7, 10), yellowM, this.hw - 1.0, dt + 3.5, z, g);
        add(new THREE.BoxGeometry(0.9, 1, 0.9), yellowM, this.hw - 1.0, dt + 7.2, z, g);
        const jib = add(new THREE.BoxGeometry(0.3, 0.3, 9), yellowM, this.hw - 2.6, dt + 8, z + 2.5, g); jib.rotation.set(-0.35, -0.4, 0);
      }
    }
    if (ex.includes('foremast')) {       // container ship: a mast on the bow with a light and a crow's nest
      const z = this.hl * 0.84, y = this.topAt(0, z, true) ?? dt, g = P(0, y, z, 0.4);
      add(new THREE.CylinderGeometry(0.12, 0.2, 6, 8), yellow, 0, y + 3, z, g);
      add(new THREE.CylinderGeometry(0.45, 0.4, 0.5, 10), yellow, 0, y + 4.6, z, g);
      add(new THREE.BoxGeometry(1.8, 0.08, 0.08), steel, 0, y + 5.3, z, g);
      add(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#fff4d0', emissiveIntensity: 2 }), 0, y + 6.1, z, g);
    }
    if (ex.includes('pool')) {
      const t = this.tiers[4] || this.tiers.at(-2), y = roofOf(t), z = this.zOf(Math.round(t.k0 + M(4.5))), g = P(0, y, z + 3.5, 2.5);
      add(new THREE.BoxGeometry(6, 0.45, 7), white, 0, y + 0.22, z + 3.5, g);
      add(new THREE.BoxGeometry(5.4, 0.1, 6.4), poolMat, 0, y + 0.42, z + 3.5, g);
      for (const s of [1, -1]) for (let i = 0; i < 3; i++) add(new THREE.BoxGeometry(0.6, 0.2, 1.7), new THREE.MeshStandardMaterial({ color: ['#e8e2d4', '#2f7ab5'][i % 2] }), s * 3.6, y + 0.1, z + 1 + i * 2.2, g);
      if (ex.includes('slide')) {
        const ty = roofOf(top);
        const pts = [];
        for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI * 3.2, r = 2.2; pts.push(new THREE.Vector3(Math.cos(a) * r - this.hw * 0.45, ty + 1.5 - i / 40 * (ty + 1.5 - y - 0.6), z + 6 + Math.sin(a) * r)); }
        add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, 0.35, 8, false), new THREE.MeshStandardMaterial({ color: '#ff8a1a', roughness: 0.4, side: THREE.DoubleSide }), 0, 0, 0, P(-this.hw * 0.45 + 2.2, y, z + 6, 1.2));
      }
    }
    // ---- smaller gear (remaster part 2) ----
    if (ex.includes('bollards')) {       // twin mooring bollards near the bow and the stern, both sides
      for (const f of [-0.86, 0.6]) {
        let k = kz(f * this.hl);
        for (let n = 0; n < 12 && !freeSide(k); n++) k += f < 0 ? M(0.5) : -M(0.5);
        if (!freeSide(k)) continue;
        for (const s of [1, -1]) {
          const x = this.deckEdge(k, s) - s * 0.5, z = this.zOf(k), g = P(x, dt, z, 0.3);
          add(new THREE.BoxGeometry(0.32, 0.06, 0.9), dark, x, dt + 0.03, z, g);
          for (const dz of [-0.25, 0.25]) {
            add(new THREE.CylinderGeometry(0.11, 0.12, 0.42, 10), dark, x, dt + 0.24, z + dz, g);
            add(new THREE.CylinderGeometry(0.15, 0.15, 0.05, 10), dark, x, dt + 0.46, z + dz, g);
          }
        }
      }
    }
    if (ex.includes('rings')) {          // life rings hanging on the outside of the railings
      const ringM = new THREE.MeshStandardMaterial({ color: '#ff5a1a', roughness: 0.6 });
      for (const f of [-0.45, 0.05, 0.45]) {
        const k = kz(f * this.hl);
        if (!freeSide(k)) continue;
        for (const s of [1, -1]) {
          const ri = Math.floor(this.deckEdge(k, s) / VS + this.nx / 2);
          if (this.orig[this.idx(ri, this.H + M(1), k)] !== T.RAIL) continue;
          const x = this.deckEdge(k, s) + s * (VS / 2 + 0.06), z = this.zOf(k), g = P(this.deckEdge(k, s), dt + 0.6, z, 0.25);
          const ring = add(new THREE.TorusGeometry(0.28, 0.07, 6, 16), ringM, x, dt + 0.55, z, g); ring.rotation.y = Math.PI / 2;
        }
      }
    }
    if (ex.includes('liferaft')) {       // life-raft canisters in cradles on the top roof
      const raftM = new THREE.MeshStandardMaterial({ color: '#e9e6dc', roughness: 0.5 });
      const z = (this.zOf(top.k0) + this.zOf(top.k1)) / 2 + (this.def.extras.includes('mast') ? 0.8 : 0);
      for (const s of [1, -1]) {
        const x = s * Math.max(0.6, half - 0.5), g = P(x, roofY, z, 0.4);
        const can = add(new THREE.CapsuleGeometry(0.24, 0.5, 4, 10), raftM, x, roofY + 0.32, z, g); can.rotation.z = Math.PI / 2;
        add(new THREE.BoxGeometry(0.85, 0.08, 0.5), steel, x, roofY + 0.08, z, g);
        add(new THREE.BoxGeometry(0.06, 0.5, 0.06), steel, x, roofY + 0.32, z + 0.27, g);
      }
    }
    if (ex.includes('searchlight')) {    // searchlights on the bridge roof corners
      const lens = new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#fff2c8', emissiveIntensity: 1.2 });
      for (const s of [1, -1]) {
        const x = s * Math.max(0.5, half - 0.35), z = this.zOf(top.k1) - 0.3, g = P(x, roofY, z, 0.2);
        add(new THREE.CylinderGeometry(0.05, 0.08, 0.35, 6), dark, x, roofY + 0.17, z, g);
        add(new THREE.CylinderGeometry(0.16, 0.13, 0.32, 10).rotateX(Math.PI / 2), dark, x, roofY + 0.45, z, g);
        add(new THREE.CircleGeometry(0.13, 10), lens, x, roofY + 0.45, z + 0.165, g);
      }
    }
    if (ex.includes('satcom')) {         // a satellite dome
      const domeM = new THREE.MeshStandardMaterial({ color: '#f2f0ea', roughness: 0.4 });
      const at = this.archTop ? [0, this.archTop.y, this.archTop.z] : [-Math.max(0.6, half * 0.45), roofY, this.zOf(top.k0) + 0.9];
      const g = this.archTop ? this.archTop.g : P(at[0], at[1], at[2], 0.3);
      add(new THREE.CylinderGeometry(0.1, 0.14, 0.5, 8), steel, at[0], at[1] + 0.25, at[2], g);
      add(new THREE.SphereGeometry(0.42, 14, 10), domeM, at[0], at[1] + 0.82, at[2], g);
    }
    if (ex.includes('ciws') && this.tiers[1]) {   // warships: a close-in gun (white dome) on the open roof behind the bridge
      const t1 = this.tiers[1], y = roofOf(t0), z = this.zOf(t0.k0) + Math.max(0.5, (t1.k0 - t0.k0) * VS / 2), g = P(0, y, z, 0.4);
      add(new THREE.BoxGeometry(0.8, 0.3, 0.8), this.hazeMat, 0, y + 0.15, z, g);
      add(new THREE.CylinderGeometry(0.32, 0.36, 0.5, 12), this.hazeMat, 0, y + 0.55, z, g);
      const dome = add(new THREE.SphereGeometry(0.36, 12, 10), white, 0, y + 1.0, z + 0.05, g); dome.scale.y = 1.35;
      add(new THREE.CylinderGeometry(0.07, 0.07, 0.9, 8).rotateX(Math.PI / 2), dark, 0, y + 0.7, z - 0.6, g);
    }
    if (ex.includes('decoys')) {         // warships: decoy launchers (a block of tubes) on the bridge roof corners
      for (const s of [1, -1]) {
        const x = s * Math.max(0.6, half - 0.45), z = this.zOf(top.k1) - 0.9, g = P(x, roofY, z, 0.3);
        add(new THREE.BoxGeometry(0.5, 0.12, 0.5), steel, x, roofY + 0.06, z, g);
        for (let a = 0; a < 3; a++) for (let b = 0; b < 2; b++) {
          const tube = add(new THREE.CylinderGeometry(0.06, 0.06, 0.45, 8), dark, x + (a - 1) * 0.13, roofY + 0.3 + b * 0.13, z, g);
          tube.rotation.x = 0.7; tube.rotation.z = -s * 0.4;
        }
      }
    }
    if (ex.includes('panels') && this.tiers[1]) {   // destroyer: flat radar arrays on the second deck, front and sides
      const t1 = this.tiers[1], pm = new THREE.MeshStandardMaterial({ color: '#3d4448', roughness: 0.45, metalness: 0.4 });
      const y = (t1.base + t1.h / 2 + 1) * VS, zf = this.zOf(t1.k1) + VS / 2, h1 = t1.half * VS;
      for (const s of [1, -1]) {
        const a = add(new THREE.CylinderGeometry(0.8, 0.8, 0.08, 8).rotateX(Math.PI / 2), pm, s * h1 * 0.5, y, zf + 0.05, P(s * h1 * 0.5, y - 0.4, zf - 0.1, 0.5));
        a.rotation.z = Math.PI / 8;
        const zs = this.zOf(t1.k1) - 1.2;
        const b = add(new THREE.CylinderGeometry(0.8, 0.8, 0.08, 8).rotateZ(Math.PI / 2), pm, s * (h1 + 0.05), y, zs, P(s * (h1 - 0.1), y - 0.4, zs, 0.5));
        b.rotation.x = Math.PI / 8;
      }
    }
    void war;
  }

  // crew stand along the walkways
  crewSpots(n) {
    const out = [];
    for (let i = 0; i < n; i++) {
      const k = Math.round(this.nz * (0.15 + 0.6 * (i + 0.5) / n));
      const side = i % 2 ? 1 : -1;
      const x = side * Math.max(0.5, Math.min(Math.abs(this.deckEdge(k, side)) - 0.8, this.blockedAt(k) + 0.6));
      out.push(new THREE.Vector3(x, this.deckTop, this.zOf(k)));
    }
    return out;
  }
  // where players appear: the open deck around the helm console, never inside the bridge
  spawnSpot(i = 0) {
    const w = this.wheelLp, o = [[-0.9, 0.9], [0.95, 0.9], [-1.7, 1.6], [1.7, 1.6], [0, 2.4], [-2.4, 2.4]][i % 6];
    return new THREE.Vector3(clamp(w.x + o[0], -this.hw + 0.9, this.hw - 0.9), this.deckTop, Math.min(this.hl - 1.5, w.z + o[1]));
  }

  // ---------- damage / repair ----------
  // what a block is made of, for its debris: teak decks, plank patches and the ghost ship are wood, windows glass
  isWood(n) { return (this.orig[n] === T.DECK && !!this.pal?.teak) || !!this.patched[n] || this.ghost; }
  gibKind(n) { return this.orig[n] === T.PORT ? 'glass' : this.isWood(n) ? 'wood' : 'steel'; }
  // flag: 0 = broken (debris), 3 = it came off with a loose piece (the chunk is the debris)
  removeCell(n, fx = true, flag = 0) {
    const t = this.cells[n];
    if (!t) return;
    this.cells[n] = 0;
    if (isHost()) G.voxOut.push(this.id, n, flag);
    this.mesh.setMatrixAt(this.inst[n], ZERO);
    if (this.brk?.done) brokenRemove(this, n);
    if (!flag && !isGuest() && this.cut.length < 4000) this.cut.push(n);
    this.dirty = true;
    if (this.shell[n]) { this.holes.add(n); this.shellLeft--; }
    if (this.eng[n]) { this.engT = 0; if (this.eng[n] === 2) { this.coreLeft--; this.engineChanged(); } }
    const [i, j, k] = this.ijk(n);
    if (t === T.BULK) this.bulkHoles[k === this.bulks[0] ? 0 : 1]++;
    this.scorch(n);
    const pr = this.props.get(n);
    if (pr) for (const r of pr) { r.left--; if (!r.down && r.left < r.need) this.dropProp(r); }
    // debris: 2-3 small pieces per block (within the frame's budget), flying away from the blast that did it
    if (fx && FX.gibRoom()) {
      v1.set(this.xOf(i), this.yOf(j), this.zOf(k));
      this.toWorld(v1);
      this.mesh.getColorAt(this.inst[n], gibCol);
      const b = CUT || FX.blastNear(v1.x, v1.y, v1.z), kind = this.gibKind(n);
      FX.gibs(v1.x, v1.y, v1.z, gibCol, {
        n: kind === 'steel' ? 2 : 3, kind, from: b, power: b ? clamp(b.power / 6, 0.6, 1.5) : 0.5,
        burn: b ? (b.fire > 0.2 ? 0.2 : 0.06) : 0, ship: this, vel: this.velocity(vS),
      });
    }
  }
  // blocks that aren't joined to the main body even on a new ship (none today, by edges): they never break off.
  // Only the host needs it (guests are told what breaks off).
  findLoose() {
    this.loose = new Set();
    if (isGuest()) return;
    const { nx, ny, nz } = this, nxy = nx * ny, orig = this.orig, N = orig.length;
    const seen = new Uint8Array(N), q = new Int32Array(this.mesh.count), D = [], O = [];
    // index steps to the 18 neighbours (blocks on the grid's edge check the bounds instead)
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) { const m = Math.abs(a) + Math.abs(b) + Math.abs(c); if (m && m <= 2) { D.push(a + nx * (b + ny * c)); O.push([a, b, c]); } }
    const comps = [];
    for (let s0 = 0; s0 < N; s0++) {
      if (!orig[s0] || seen[s0]) continue;
      let h = 0, t = 0;
      q[t++] = s0; seen[s0] = 1;
      while (h < t) {
        const c = q[h++], i = c % nx, j = ((c / nx) | 0) % ny, k = (c / nxy) | 0;
        if (i > 0 && j > 0 && k > 0 && i < nx - 1 && j < ny - 1 && k < nz - 1) {
          for (let d = 0; d < 18; d++) { const m = c + D[d]; if (orig[m] && !seen[m]) { seen[m] = 1; q[t++] = m; } }
        } else for (const [a, b, e] of O) {
          const ii = i + a, jj = j + b, kk = k + e;
          if (ii < 0 || jj < 0 || kk < 0 || ii >= nx || jj >= ny || kk >= nz) continue;
          const m = ii + nx * (jj + ny * kk);
          if (orig[m] && !seen[m]) { seen[m] = 1; q[t++] = m; }
        }
      }
      comps.push(q.slice(0, t));
    }
    comps.sort((a, b) => b.length - a.length);
    for (let c = 1; c < comps.length; c++) for (const n of comps[c]) this.loose.add(n);
  }
  // after blocks are shot away (host): every block next to a new hole tries to reach the main body; a piece that
  // can't within LOOSE_MAX blocks breaks off. Its blocks go to guests with flag 3, and every screen drops the chunk.
  detach() {
    const cut = this.cut;
    this.cut = [];
    if (this.brk || this.sinking || this.sunk || !cut.length) return;
    if (G.advanced) this.snapDue = true;          // look at the cross-sections again soon (wreck.js checkSnap)
    const cells = this.cells, loose = this.loose, attached = new Set(), taken = new Set(), islands = [];
    for (const r of cut) eachNb(this, r, m => {
      if (!cells[m] || attached.has(m) || taken.has(m)) return;
      const comp = [m], inComp = new Set(comp);
      let anchored = loose.has(m);
      for (let h = 0; h < comp.length && !anchored; h++) {
        if (comp.length > (G.advanced ? LOOSE_MAX_ADV : LOOSE_MAX)) { anchored = true; break; }
        eachNb(this, comp[h], x => {
          if (anchored || !cells[x] || inComp.has(x)) return;
          if (attached.has(x) || loose.has(x)) { anchored = true; return; }
          inComp.add(x); comp.push(x);
        });
      }
      if (anchored) for (const c of comp) attached.add(c);
      else { for (const c of comp) taken.add(c); islands.push(comp); }
    });
    for (const isl of islands) {
      for (const c of isl) this.removeCell(c, false, 3);
      const [i, j, k] = this.ijk(isl[0]);
      v1.set(this.xOf(i), this.yOf(j), this.zOf(k)); this.toWorld(v1);
      breakOff(this, isl, FX.blastNear(v1.x, v1.y, v1.z));
    }
    return islands;
  }
  // a guest: the host says these blocks came off as loose pieces
  dropChunks(list) {
    if (!list.length) return;
    for (const n of list) this.removeCell(n, false, 3);
    const [i, j, k] = this.ijk(list[0]);
    v1.set(this.xOf(i), this.yOf(j), this.zOf(k)); this.toWorld(v1);
    const big = this.lost?.[list[0]] ? { side: this.snapped.side } : null;      // the half that snapped off
    breakOff(this, list, big ? null : FX.blastNear(v1.x, v1.y, v1.z), big);
  }
  // patch = it was fixed in a hurry (planks, the hammer, the crew): it shows as a plank patch until the dock
  restoreCell(n, patch = true) {
    const t = this.orig[n];
    if (!t || this.cells[n] || this.brk?.done || this.lost?.[n]) return false;       // a ship snapped in two can't be patched
    const [i, j, k] = this.ijk(n);
    this.cells[n] = t; this.hp[n] = this.hpOf(t);
    if (isHost()) G.voxOut.push(this.id, n, patch ? 1 : 2);
    this.mesh.setMatrixAt(this.inst[n], m4.makeTranslation(this.xOf(i), this.yOf(j), this.zOf(k)));
    this.dirty = true;
    this.patched[n] = patch ? 1 : 0; this.soot[n] = 0; this.paintCell(n);
    const pr = this.props.get(n);
    if (pr) for (const r of pr) { r.left++; if (r.down && r.left >= r.need) { r.down = false; r.g.visible = true; } }
    if (this.shell[n]) { this.holes.delete(n); this.shellLeft++; }
    if (this.eng[n] === 2) { this.coreLeft++; this.engineChanged(); }
    if (t === T.BULK) { const b = k === this.bulks[0] ? 0 : 1; this.bulkHoles[b] = Math.max(0, this.bulkHoles[b] - 1); }
    return true;
  }
  damageCell(n, amount, by) {
    if (!this.cells[n] || isGuest()) return false;
    if (by) this.lastHitBy = by;
    if (this.hp[n] > amount) { this.hp[n] -= amount; return false; }
    this.removeCell(n);
    return true;
  }
  damageSphere(wp, radius, power, by, fire = 0) {
    if (isGuest()) return 0;
    const lp = this.toLocal(v2.copy(wp));
    if (!this.inBox(lp, radius + 1)) return 0;
    if (by) this.lastHitBy = by;
    const cx = lp.x, cy = lp.y, cz = lp.z;
    const [ci, cj, ck] = this.cellOf(cx, cy, cz), rc = Math.ceil(radius / VS);
    let removed = 0;
    CUT = { x: wp.x, y: wp.y, z: wp.z, r: radius, power, fire };
    for (let k = ck - rc; k <= ck + rc; k++) for (let j = cj - rc; j <= cj + rc; j++) for (let i = ci - rc; i <= ci + rc; i++) {
      if (!this.get(i, j, k)) continue;
      const d = Math.hypot(this.xOf(i) - cx, this.yOf(j) - cy, this.zOf(k) - cz);
      if (d > radius) continue;
      if (this.damageCell(this.idx(i, j, k), Math.ceil(power * (1 - d / radius * 0.7)), by)) removed++;
    }
    CUT = null;
    if (fire && Math.random() < fire) this.ignite(v1.set(cx, cy, cz), true);
    return removed;
  }
  // the core blocks left -> engineHp (0..100); the moment the last of it goes, it blows (on every screen)
  engineChanged() {
    this.engineHp = this.coreTotal ? Math.round(this.coreLeft / this.coreTotal * 100) : 100;
    const dead = this.engineFactor() <= 0;
    if (dead && !this.engDead) {
      v1.copy(this.engineC); this.toWorld(v1);
      FX.explosion(v1.x, v1.y, v1.z, 0.7); sfx.crash(v1);
      if (G.me && (G.me.frame === this || G.me.stationShip?.() === this)) G.toast?.('⚙️ The engine is wrecked! Fix its core with the wrench in the stern hold.', 'bad');
      if (!isGuest()) this.onEngine?.(this);
    }
    this.engDead = dead;
  }
  // knock out `amount` % of the core (and the top of the casing first, so you can see the damage). Admin / tests.
  damageEngine(amount) {
    if (isGuest()) return;
    const { i0, k0, w, l, h } = this.engBox;
    for (let k = k0 + 1; k < k0 + l - 1; k++) for (let i = i0 + 1; i < i0 + w - 1; i++) if ((i + k) % 3) this.removeCell(this.idx(i, h, k));
    let n = Math.ceil(amount / 100 * this.coreTotal);
    for (const c of this.engCore) { if (n <= 0) break; if (this.cells[c]) { this.removeCell(c); n--; } }
  }
  // the wrench (and AI crews): put `amount` % of the core back. True when that got a dead engine running again.
  repairEngine(amount) {
    if (isGuest()) return false;
    const was = this.engDead;
    this.fixAcc += Math.max(0, amount) / 100 * this.coreTotal;
    for (const c of this.engCore) { if (this.fixAcc < 1) break; if (!this.cells[c] && this.restoreCell(c)) this.fixAcc--; }
    if (this.coreLeft >= this.coreTotal) this.fixAcc = 0;
    return was && !this.engDead;
  }
  // `local` = the point is already in ship space (aiming and online repairs use ship space, so a moving ship
  // or network lag can't shift where the repair lands)
  repairAt(p, radius, max, chance = 1, local = false) {
    if (isGuest()) return 0;
    const list = this.repairPreview(p, radius, 9999, local);
    let fixed = 0;
    for (const n of list) {
      if (fixed >= max) break;
      if (Math.random() > chance) continue;
      if (this.restoreCell(n)) fixed++;
    }
    return fixed;
  }
  // the blocks a repair at this point would restore (for the green preview)
  repairPreview(p, radius, max, local = false) {
    const lp = local ? v2.copy(p) : this.toLocal(v2.copy(p));
    const [ci, cj, ck] = this.cellOf(lp.x, lp.y, lp.z), rc = Math.ceil(radius / VS);
    const list = [];
    for (let k = ck - rc; k <= ck + rc; k++) for (let j = cj - rc; j <= cj + rc; j++) for (let i = ci - rc; i <= ci + rc; i++) {
      if (i < 0 || j < 0 || k < 0 || i >= this.nx || j >= this.ny || k >= this.nz) continue;
      const n = this.idx(i, j, k);
      if (!this.orig[n] || this.cells[n] || this.eng[n] === 2 || this.lost?.[n]) continue;      // the engine core: only the wrench
      const d = Math.hypot(this.xOf(i) - lp.x, this.yOf(j) - lp.y, this.zOf(k) - lp.z);
      if (d <= radius) list.push([d, n]);
    }
    return list.sort((a, b) => a[0] - b[0]).slice(0, max).map(x => x[1]);
  }
  missingNear(wp, radius) {
    const lp = this.toLocal(v2.copy(wp));
    const [ci, cj, ck] = this.cellOf(lp.x, lp.y, lp.z), rc = Math.ceil(radius / VS);
    for (let k = ck - rc; k <= ck + rc; k++) for (let j = cj - rc; j <= cj + rc; j++) for (let i = ci - rc; i <= ci + rc; i++) {
      if (i < 0 || j < 0 || k < 0 || i >= this.nx || j >= this.ny || k >= this.nz) continue;
      const n = this.idx(i, j, k);
      if (this.orig[n] && !this.cells[n] && this.eng[n] !== 2 && !this.lost?.[n] && Math.hypot(this.xOf(i) - lp.x, this.yOf(j) - lp.y, this.zOf(k) - lp.z) <= radius) return true;
    }
    return false;
  }
  // a full repair (the dock, admin): fresh paint too, no patches or soot left
  repairAll() {
    this.unsnap();
    for (let n = 0; n < this.orig.length; n++) this.restoreCell(n, false);
    this.fires.length = 0;
    this.clearScars();
    if (isHost()) G.netFx?.({ k: 'scrub', id: this.id });
  }
  // partial repair: every hole in the hull below the deck is sealed first (so the ship never leaves leaking),
  // then a share `f` of everything else (decks, cabins, railings)
  repairFraction(f) {
    for (const n of [...this.holes]) { const j = ((n / this.nx) | 0) % this.ny; if (j < this.H) this.restoreCell(n); }
    for (let n = 0; n < this.orig.length; n++) if (this.orig[n] && !this.cells[n] && this.eng[n] !== 2 && Math.random() < f) this.restoreCell(n);
    this.repairEngine(f * 100);
  }
  // a full refit builds the lost half back (the dock, admin); guests are told by the 'scrub' fx
  unsnap() {
    if (!this.snapped) return;
    this.snapped = null; this.lost = null; this.snapDue = false;
    for (const c of this.cannons) if (c.lost) { c.lost = false; c.group.visible = true; }
  }
  pumpAll() { if (this.brk?.done) return; for (const c of this.comps) c.vol = 0; this.sinking = false; this.sinkT = 0; this.brk = null; }

  // ---------- fire ----------
  // the top of the blocks at x, z (noRail: look through railings, for placing deck gear)
  topAt(x, z, noRail = false) {
    const [i, , k] = this.cellOf(x, 0, z);
    for (let j = this.ny - 1; j >= 0; j--) { const t = this.get(i, j, k); if (t && !(noRail && t === T.RAIL)) return (j + 1) * VS; }
    return null;
  }
  ignite(lp, local = false) {
    if (isGuest()) return;
    if (this.fires.length >= 10 || this.sunk) return;
    const p = local ? lp.clone() : this.toLocal(lp.clone());
    const y = this.topAt(p.x, p.z);
    if (y == null) return;
    p.y = y;
    if (this.fires.some(f => f.lp.distanceTo(p) < 0.8)) return;
    this.fires.push({ lp: p, t: 0 });
  }
  extinguish(p, radius, local = false) {
    const lp = local ? v1.copy(p) : this.toLocal(v1.copy(p));
    const before = this.fires.length;
    this.fires = this.fires.filter(f => f.lp.distanceTo(lp) > radius);
    return before - this.fires.length;
  }
  updateFires(dt) {
    if (!this.fires.length) return;
    this.fireT -= dt;
    const tick = this.fireT <= 0;
    if (tick) this.fireT = 1.2;
    for (const f of [...this.fires]) {
      f.t += dt;
      const w = this.toWorld(v1.copy(f.lp));
      if (w.y < waveHeight(w.x, w.z) || (G.seaAmp > 1.8 && Math.random() < dt * 0.02)) { this.fires.splice(this.fires.indexOf(f), 1); FX.steam(w.x, w.y, w.z); continue; }
      if (Math.random() < dt * 14) FX.fire(w.x + rand(-0.3, 0.3), w.y + 0.1, w.z + rand(-0.3, 0.3), 1.2);
      if (Math.random() < dt * 3) FX.smoke(w.x, w.y + 1.2, w.z, 0.8, true);
      if (Math.random() < dt * 2) sfx.crackle(w);
      if (tick) {
        const [i, j, k] = this.cellOf(f.lp.x, f.lp.y - 0.1, f.lp.z);
        if (this.get(i, j, k)) this.damageCell(this.idx(i, j, k), 1, null);
        else { const y = this.topAt(f.lp.x, f.lp.z); if (y == null) { this.fires.splice(this.fires.indexOf(f), 1); continue; } f.lp.y = y; }
        if (Math.random() < 0.07 && this.fires.length < 10) this.ignite(v2.set(f.lp.x + rand(-1.5, 1.5), 0, f.lp.z + rand(-1.5, 1.5)), true);
      }
    }
  }

  // ---------- ray cast (Amanatides & Woo) in world space ----------
  raycast(origin, dir, maxDist) {
    const o = this.toLocal(v1.copy(origin)), d = this.dirToLocal(v2.copy(dir));
    const bx = this.hw, by = this.ny * VS, bz = this.hl;
    let t0 = 0, t1 = maxDist;
    for (const [oo, dd, lo, hi] of [[o.x, d.x, -bx, bx], [o.y, d.y, 0, by], [o.z, d.z, -bz, bz]]) {
      if (Math.abs(dd) < 1e-9) { if (oo < lo || oo > hi) return null; continue; }
      let a = (lo - oo) / dd, b = (hi - oo) / dd;
      if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, b);
      if (t0 > t1) return null;
    }
    const t = t0 + 1e-4;
    let [i, j, k] = this.cellOf(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t);
    i = clamp(i, 0, this.nx - 1); j = clamp(j, 0, this.ny - 1); k = clamp(k, 0, this.nz - 1);
    const sx = Math.sign(d.x), sy = Math.sign(d.y), sz = Math.sign(d.z);
    const next = (c, s, half, oo, dd) => s === 0 ? Infinity : ((c + (s > 0 ? 1 : 0)) * VS - half - oo) / dd;
    let tx = next(i, sx, bx, o.x, d.x), ty = next(j, sy, 0, o.y, d.y), tz = next(k, sz, bz, o.z, d.z);
    const dx = sx ? VS / Math.abs(d.x) : Infinity, dy = sy ? VS / Math.abs(d.y) : Infinity, dz = sz ? VS / Math.abs(d.z) : Infinity;
    let tc = t0, axis = -1;
    for (let guard = 0; guard < 3000; guard++) {
      if (i < 0 || j < 0 || k < 0 || i >= this.nx || j >= this.ny || k >= this.nz || tc > t1) return null;
      const n = this.idx(i, j, k);
      if (this.cells[n]) {
        const normal = new THREE.Vector3(axis === 0 ? -sx : 0, axis === 1 ? -sy : 0, axis === 2 ? -sz : 0);
        if (axis < 0) normal.set(0, 1, 0);
        const point = new THREE.Vector3().copy(origin).addScaledVector(dir, tc);
        return { ship: this, dist: tc, n, point, normal: this.dirToWorld(normal) };
      }
      if (tx < ty && tx < tz) { i += sx; tc = tx; tx += dx; axis = 0; }
      else if (ty < tz) { j += sy; tc = ty; ty += dy; axis = 1; }
      else { k += sz; tc = tz; tz += dz; axis = 2; }
    }
    return null;
  }

  // the hole the crosshair points at: walk the ray block by block and return the first missing block it passes
  // through. If it hits solid first, take the missing block right next to that spot (aiming at the rim of a hole).
  rayHole(origin, dir, maxDist) {
    const o = this.toLocal(v1.copy(origin)), d = this.dirToLocal(v2.copy(dir));
    const bx = this.hw, by = this.ny * VS, bz = this.hl;
    let t0 = 0, t1 = maxDist;
    for (const [oo, dd, lo, hi] of [[o.x, d.x, -bx, bx], [o.y, d.y, 0, by], [o.z, d.z, -bz, bz]]) {
      if (Math.abs(dd) < 1e-9) { if (oo < lo || oo > hi) return null; continue; }
      let a = (lo - oo) / dd, b = (hi - oo) / dd;
      if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, b);
      if (t0 > t1) return null;
    }
    const t = t0 + 1e-4;
    let [i, j, k] = this.cellOf(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t);
    i = clamp(i, 0, this.nx - 1); j = clamp(j, 0, this.ny - 1); k = clamp(k, 0, this.nz - 1);
    const sx = Math.sign(d.x), sy = Math.sign(d.y), sz = Math.sign(d.z);
    const next = (c, s, half, oo, dd) => s === 0 ? Infinity : ((c + (s > 0 ? 1 : 0)) * VS - half - oo) / dd;
    let tx = next(i, sx, bx, o.x, d.x), ty = next(j, sy, 0, o.y, d.y), tz = next(k, sz, bz, o.z, d.z);
    const dx = sx ? VS / Math.abs(d.x) : Infinity, dy = sy ? VS / Math.abs(d.y) : Infinity, dz = sz ? VS / Math.abs(d.z) : Infinity;
    let tc = t0;
    const at = n => { const [a, b, c] = this.ijk(n); return { n, dist: tc, lp: new THREE.Vector3(this.xOf(a), this.yOf(b), this.zOf(c)) }; };
    for (let guard = 0; guard < 400; guard++) {
      if (i < 0 || j < 0 || k < 0 || i >= this.nx || j >= this.ny || k >= this.nz || tc > t1) return null;
      const n = this.idx(i, j, k);
      if (this.cells[n]) {           // solid: is there a hole right at the rim?
        const m = this.repairPreview(v3.set(o.x + d.x * tc, o.y + d.y * tc, o.z + d.z * tc), 0.35, 1, true)[0];
        return m == null ? null : at(m);
      }
      if (this.orig[n] && this.eng[n] !== 2) return at(n);   // a missing block on the ray (not the engine core: wrench)
      if (tx < ty && tx < tz) { i += sx; tc = tx; tx += dx; }
      else if (ty < tz) { j += sy; tc = ty; ty += dy; }
      else { k += sz; tc = tz; tz += dz; }
    }
    return null;
  }

  // ---------- simulation ----------
  updateMatrices() {
    this.group.position.set(this.x, this.y, this.z);
    this.group.rotation.set(-this.pitch, this.yaw, this.roll, 'YXZ');
    this.group.updateMatrixWorld(true);
    this.inv.copy(this.group.matrixWorld).invert();
  }
  levelOf(c) {
    let rem = c.vol;
    for (let r = 0; r < c.rows.length; r++) {
      const a = c.rows[r].area, rv = a * VS;
      if (rem <= rv || r === c.rows.length - 1) return [(r + 1) * VS + Math.min(rem / a, VS), r];
      rem -= rv;
    }
    return [VS, 0];
  }
  updateFlood(dt) {
    const m = this.group.matrixWorld;
    for (const c of this.comps) {
      [c.level, c.row] = this.levelOf(c);
      v1.set(0, c.level, c.cz).applyMatrix4(m);
      c.levelW = v1.y;
    }
    let leaks = 0;
    const flow = (c, wx, wy, wz, size, inward) => {
      const sea = waveHeight(wx, wz);
      if (wy >= sea) return;
      const head = sea - Math.max(wy, c.levelW);
      if (head <= 0) return;
      const f = LEAK * size * Math.sqrt(head) * dt;
      c.vol += f; leaks += f / dt;
      if (inward && Math.random() < dt * 1.3 * (G.fxScale ?? 1)) FX.spray(wx, wy, wz, inward.x, inward.y, inward.z, Math.min(1.6, 0.6 + head));
    };
    const skip = this.holes.size > 600 ? 3 : this.holes.size > 300 ? 2 : 1;
    let n0 = 0;
    for (const n of this.holes) {
      if (skip > 1 && (n0++ % skip)) continue;
      const [i, j, k] = this.ijk(n);
      v1.set(this.xOf(i), this.yOf(j), this.zOf(k)).applyMatrix4(m);
      v3.set(-Math.sign(this.xOf(i)) * 0.6, j === 0 ? 1 : 0.1, 0);
      this.dirToWorld(v3);
      flow(this.comps[this.compOfK(k)], v1.x, v1.y, v1.z, skip, v3);
    }
    for (const o of this.openings) { if (this.snapped && (o.lp.z - this.snapped.z) * this.snapped.side > 0) continue; v1.copy(o.lp).applyMatrix4(m); flow(this.comps[o.comp], v1.x, v1.y, v1.z, o.size, null); }
    this.leakRate = leaks;
    if (this.pump) {
      const rate = PUMP_RATES[this.pump] * dt, tot = this.comps.reduce((s, c) => s + c.vol, 0);
      if (tot > 0) for (const c of this.comps) c.vol -= rate * c.vol / tot;
    }
    for (let b = 0; b < 2; b++) {
      const a = this.comps[b], c = this.comps[b + 1];
      const diff = a.level - c.level;
      if (Math.abs(diff) < 0.005) continue;
      let f = 3 * (1 + this.bulkHoles[b] * 0.04 / AREA) * Math.sqrt(Math.abs(diff)) * dt;
      f = Math.min(f, Math.abs(diff) * Math.min(a.rows[0].area, c.rows[0].area) * 0.5);
      if (diff > 0) { a.vol -= f; c.vol += f; } else { a.vol += f; c.vol -= f; }
    }
    for (const c of this.comps) if (c.vol > c.cap) {
      const extra = c.vol - c.cap; c.vol = c.cap;
      const nb = this.comps.filter(o => Math.abs(o.i - c.i) === 1 && o.vol < o.cap);
      for (const o of nb) o.vol += extra / nb.length;
    }
    let tot = 0;
    for (const c of this.comps) { c.vol = Math.max(0, c.vol); tot += c.vol; }
    this.flood = tot / this.cap;
    if (!this.sinking && this.flood > 0.9) { this.sinking = true; planBreak(this); this.onSink?.(this); }
  }

  // ---------- engine + anchor ----------
  // the share of the engine core still there = the share of top speed you get; under 6 % it won't run at all
  engineFactor() {
    if (!this.coreTotal) return 1;
    const f = this.coreLeft / this.coreTotal;
    return f < 0.06 ? 0 : f;
  }
  toggleAnchor() {
    const a = this.anchor;
    if (a.state === 'up') { a.state = 'dropping'; a.t = 0; sfx.anchor?.(this.toWorld(v1.copy(this.anchorLp))); return true; }
    if (a.state === 'down') { a.state = 'raising'; a.t = 0; sfx.anchor?.(this.toWorld(v1.copy(this.anchorLp))); return true; }
    return false;
  }
  updateAnchor(dt) {
    const a = this.anchor;
    if (a.state === 'dropping') { a.t += dt; if (a.t > 2.2) { a.state = 'down'; a.x = this.x; a.z = this.z; } }
    else if (a.state === 'raising') { a.t += dt; if (a.t > 2.8) a.state = 'up'; }
    if (a.state === 'down') {
      // the chain holds you: you swing a little around the anchor but you stay
      const dx = a.x - this.x, dz = a.z - this.z, d = Math.hypot(dx, dz);
      if (d > 4) { this.kx += dx / d * (d - 4) * 0.8 * dt; this.kz += dz / d * (d - 4) * 0.8 * dt; }
      this.side *= Math.exp(-2 * dt);
    }
  }
  updateEngine(dt) {
    // AI crews patch their own engine after a while
    if (this.ai && this.coreLeft < this.coreTotal && !this.sinking) { this.engT = (this.engT || 0) + dt; if (this.engT > 25) this.repairEngine(4 * dt); }
  }

  update(dt) {
    if (this.gone) return;
    if (isGuest()) return this.netUpdate(dt);
    const def = this.def;
    if (this.cut.length) this.detach();
    if (this.snapDue) { this.snapT = (this.snapT || 0) - dt; if (this.snapT <= 0) { this.snapT = 0.4; this.snapDue = false; checkSnap(this); } }
    if (this.sinking) {
      this.sinkT += dt;
      for (const c of this.comps) c.vol = Math.min(c.cap, c.vol + c.cap * 0.1 * dt);
      this.throttle = 0;
    }
    this.updateEngine(dt); this.updateAnchor(dt);
    const anchored = this.anchor.state === 'down';
    const eng = this.engineFactor();
    let target = this.sinking ? 0 : thrSpeed(anchored ? 0 : this.throttle) * def.speed * (1 + this.engine * ENGINE_LVL.speed) * (1 - this.flood * 0.7) * eng;
    if (this.aground > 0 && target > 0) target = 0;            // stuck on the sand: only reverse gets you off
    // momentum (v0.6.4: much snappier). The prop pushes hard while the gap to the wanted speed is big and eases
    // off near it; big ships still take longer. Reversing the prop, the brake and the anchor stop you fast.
    const heavy = clamp(this.hl / 12, 1, 2.2), hs = Math.sqrt(heavy);
    const reversing = Math.sign(target) * Math.sign(this.speed) < 0 && Math.abs(this.speed) > 0.3;
    const slowing = Math.abs(target) < Math.abs(this.speed) - 0.05;
    const gap = target - this.speed;
    let acc = ((reversing ? 2.2 : slowing ? 1.0 : 1.3) + Math.abs(gap) * (slowing ? 0.18 : 0.32)) / hs * (1 + this.engine * ENGINE_LVL.acc);
    if (this.brake) acc = Math.max(acc, (3.2 + Math.abs(this.speed) * 0.3) / hs);
    if (anchored || this.anchor.state === 'dropping') acc = Math.max(acc, 3);
    this.speed += clamp(gap, -acc * dt, acc * dt);
    // the rudder swings over quickly
    this.rudder = damp(this.rudder, this.rudderIn, 4.5 / hs, dt);
    const sp = this.speed;
    // the rudder needs water flowing past it (full bite from ~4 m/s); the prop wash and a bow thruster still turn
    // you slowly when you are almost stopped
    const flow = clamp(Math.abs(sp) / 4, 0, 1);
    const wash = Math.abs(this.throttle) > 0.05 && eng > 0 && !anchored ? 0.1 * Math.sign(this.throttle) : 0;
    const thruster = eng > 0 && !anchored ? 0.1 * (1 - flow) : 0;
    const yrT = -this.rudder * def.turn * (1 + this.engine * ENGINE_LVL.turn) * (0.36 * flow * Math.sign(sp || 1) + wash + thruster) * (this.ai ? 0.75 : 1);
    this.yr = damp(this.yr, yrT, 3 / hs, dt);
    this.yaw += this.yr * dt;
    // the hull slides out a little in a turn; the keel bites and stops it quickly (no more driving on ice)
    this.side = damp(this.side, -this.yr * sp * 0.16, 2.6, dt);
    // knockback from collisions and blasts drifts off
    this.kx *= Math.exp(-0.8 * dt); this.kz *= Math.exp(-0.8 * dt);
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    this.x += (Math.sin(this.yaw) * sp + rx * this.side + this.kx) * dt;
    this.z += (Math.cos(this.yaw) * sp + rz * this.side + this.kz) * dt;
    for (const ax of ['x', 'z']) if (Math.abs(this[ax]) > MAP_HALF) { this[ax] = Math.sign(this[ax]) * MAP_HALF; this.speed *= 0.9; }

    const [heave, pitchT, rollT] = this.waveTargets();
    this.vy += ((heave - this.y) * 6 - this.vy * 3) * dt; this.y += this.vy * dt;
    this.vp += ((pitchT - this.pitch) * 5 - this.vp * 3) * dt; this.pitch += this.vp * dt;
    this.vr += ((rollT - this.roll) * 5 - this.vr * 2.6) * dt; this.roll += this.vr * dt;
    this.updateMatrices();
    if (!this.sunk) { this.updateFlood(dt); this.updateFires(dt); }
    if (this.sinking && !this.sunk && this.y + this.deckTop < waveHeight(this.x, this.z) - 3) { this.sunk = true; this.fires.length = 0; flotsam(this); this.onSunk?.(this); }
    if (this.sunk && this.y < -50) { this.gone = true; G.scene.remove(this.group); }
    this.updateVisuals(dt);
  }

  // where the waves (and the flooding) want the hull: [height, pitch, roll]. Guests work this out themselves
  // from the same waves, so the rocking is smooth on every screen.
  waveTargets() {
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    const L = this.hl * 0.7, W = this.hw * 0.8;
    const hB = waveHeight(this.x + fx * L, this.z + fz * L), hS = waveHeight(this.x - fx * L, this.z - fz * L);
    const hP = waveHeight(this.x + rx * W, this.z + rz * W), hR = waveHeight(this.x - rx * W, this.z - rz * W);
    const big = clamp(this.hl / 10, 1, 3);      // big ships rock less
    const sinkT = this.sinkT || 0;
    // (a ship snapped in two goes down a little slower, so you see both halves rear up)
    const sinkOff = Math.pow(this.flood, 1.25) * (this.deckTop - this.draft + 0.8) + (this.sinking ? sinkT * sinkT * (this.brk?.done ? 0.22 : 0.35) : 0);
    const heave = (hB + hS + hP + hR) / 4 - this.draft - sinkOff;
    const [st, , bw] = this.comps;
    const floodPitch = (st.vol / st.cap - bw.vol / bw.cap) * 0.14 + (this.sinking ? -Math.min(0.5, sinkT * 0.04) * Math.sign(bw.vol - st.vol || 1) : 0);
    let holeRoll = 0;
    for (const n of this.holes) { const i = n % this.nx, j = ((n / this.nx) | 0) % this.ny; if (this.yOf(j) < this.draft + 0.5) holeRoll += Math.sign(this.xOf(i)); }
    const pitchT = Math.atan2(hB - hS, 2 * L) * 0.85 / Math.sqrt(big) + floodPitch;
    const rollT = Math.atan2(hP - hR, 2 * W) * 0.85 / big - clamp(holeRoll * 0.001 / AREA * this.flood * 4, -0.25, 0.25) + this.yr * this.speed * 0.012;
    return [heave, pitchT, rollT];
  }

  // which holes are under the sea right now (for the red leak markers and the ship panel)
  updateLeaks() {
    const m = this.group.matrixWorld;
    this.leakCells = []; this.leakComps = [false, false, false];
    this.smokeHoles = [];
    for (const n of this.holes) {
      const [i, j, k] = this.ijk(n);
      if (j >= this.H) continue;
      v1.set(this.xOf(i), this.yOf(j), this.zOf(k)).applyMatrix4(m);
      if (v1.y > waveHeight(v1.x, v1.z) + 0.1) { if (this.smokeHoles.length < 24 && (n * 7) % 5 === 0) this.smokeHoles.push(n); continue; }
      this.leakComps[this.compOfK(k)] = true;
      if (this.leakCells.length < 500) this.leakCells.push(n);
    }
  }
  updateVisuals(dt) {
    this.leakT = (this.leakT ?? Math.random() * 0.3) - dt;
    if (this.leakT <= 0) { this.leakT = 0.3; this.updateLeaks(); }
    WATER_U.uTime.value = G.t;
    const tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(-this.pitch, 0, this.roll, 'YXZ')).invert();
    const slosh = new THREE.Quaternion(), se = new THREE.Euler();
    if (this.brk) tickBreak(this, dt);
    for (const c of this.comps) {
      c.water.visible = c.vol > 0.05 && !this.sunk && !this.brk?.done;
      if (!c.water.visible) continue;
      c.water.geometry = c.rows[Math.min(c.row, c.rows.length - 1)].geo;
      // the water lags behind the ship's rocking, so it sloshes from side to side
      c.sl = damp(c.sl, clamp(-this.vr * 0.5, -0.07, 0.07), 2.5, dt);
      c.slp = damp(c.slp, clamp(this.vp * 0.5 + (this.speed - (c.lastSp ?? this.speed)) * 0.05, -0.05, 0.05), 2.5, dt);
      c.lastSp = this.speed;
      c.water.position.set(0, c.level + Math.sin(G.t * 1.7 + c.i) * 0.015, c.cz);
      se.set(c.slp, 0, c.sl); slosh.setFromEuler(se);
      c.water.quaternion.copy(tilt).multiply(slosh);
      c.water.material.uniforms.uAmp.value = 0.02 + Math.min(0.09, Math.abs(this.vr) * 0.35 + Math.abs(this.vp) * 0.35 + Math.abs(this.speed) * 0.003 + G.seaAmp * 0.008 + (this.leakComps?.[c.i] ? 0.02 : 0));
    }
    if (this.dirty) { this.mesh.instanceMatrix.needsUpdate = true; this.dirty = false; }
    if (this.colDirty) { this.mesh.instanceColor.needsUpdate = true; this.colDirty = false; }
    // a badly holed ship smokes from its wounds (dark below a third of the hull left, with sparks)
    const hull = this.shellLeft / this.shellTotal;
    if (hull < 0.8 && !this.sunk && this.smokeHoles?.length && Math.random() < dt * (0.8 - hull) * 8 * (G.fxScale ?? 1)) {
      const n = this.smokeHoles[(Math.random() * this.smokeHoles.length) | 0], [i, j, k] = this.ijk(n);
      v1.set(this.xOf(i), this.yOf(j), this.zOf(k)); this.toWorld(v1);
      FX.smoke(v1.x, v1.y, v1.z, 0.45 + (0.8 - hull), hull < 0.45);
      if (hull < 0.35 && Math.random() < 0.25) FX.spark(v1.x, v1.y, v1.z);
    }
    this.wheel.rotation.z = -this.rudder * 2.5;
    this.throttleLever.rotation.x = -this.throttle * 0.25;
    this.radar.rotation.y += dt * 2;
    if (this.flag) {
      const fp = this.flag.geometry.attributes.position;
      for (let i = 0; i < fp.count; i++) { const z = fp.getZ(i); fp.setX(i, Math.sin(G.t * 6 + z * 3) * 0.12 * (-z / 1.2)); }
      fp.needsUpdate = true;
    }
    const eng = this.engineFactor();
    if (this.smokeLp && this.funnelG?.visible !== false && !this.sinking && eng > 0 && Math.random() < dt * (1.5 + Math.abs(this.throttle) * 2) * (G.fxScale ?? 1)) { v1.copy(this.smokeLp); this.toWorld(v1); FX.smoke(v1.x, v1.y, v1.z, 0.8, true); }
    // engine room: gauge colour, a warning lamp, smoke and sparks when it's hit
    this.engineGauge.material.color.set(this.engineHp > 60 ? '#7dff9a' : this.engineHp > 0 ? '#ffcf4a' : '#ff3a2a');
    this.engineLamp.visible = this.engineHp < 60 && Math.sin(G.t * 8) > 0;
    if (this.engineHp < 60 && !this.sunk && Math.random() < dt * (this.engineHp <= 0 ? 5 : 1.5)) {
      v1.copy(this.engineC); v1.y += this.engineSize.y * 0.6; v1.x += rand(-0.4, 0.4); this.toWorld(v1);
      FX.smoke(v1.x, v1.y, v1.z, 0.5, true);
      if (this.engineHp <= 0 && Math.random() < 0.4) FX.spark(v1.x, v1.y, v1.z);
    }
    // anchor chain
    const a = this.anchor;
    const out = a.state === 'up' ? 0 : a.state === 'dropping' ? Math.min(1, a.t / 2.2) : a.state === 'down' ? 1 : Math.max(0, 1 - a.t / 2.8);
    const len = out * (this.draft + 7);
    this.anchorMesh.position.set(this.anchorLp.x, this.anchorLp.y - len, this.anchorLp.z);
    this.chain.visible = len > 0.05;
    if (this.chain.visible) { this.chain.scale.y = len; this.chain.position.set(this.anchorLp.x, this.anchorLp.y - len / 2, this.anchorLp.z); }
    for (const c of this.cannons) {
      c.group.rotation.y = -c.yaw * c.side;
      if (poseMount(c, G.t) === 'eject') this.ejectCase(c);      // pitch, recoil, rockets, torpedo loading
      const ct = CANNONS[c.type], was = c.cd;
      c.cd = Math.max(0, c.cd - dt);
      // the breech clanks shut on a fresh round (big guns only: you hear when it's ready)
      if (was > 0 && c.cd === 0 && ct.reload >= 2 && !this.sinking && G.camera && c.shotT != null) {
        const p = c.group.getWorldPosition(v1);
        if (p.distanceTo(G.camera.position) < 25) sfx.breech(p.clone());
      }
      if (ct.heat) { c.heat = Math.max(0, c.heat - dt * (c.over ? ct.heat / 3.5 : 2.5)); if (c.over && c.heat <= 0) c.over = false; }
    }
    if (!this.sinking && Math.abs(this.speed) > 2 && Math.random() < Math.abs(this.speed) * dt * 1.5) {
      const s = Math.random() < 0.5 ? 1 : -1;
      v1.set(s * this.hw * 0.7, this.draft, this.hl * 0.85); this.toWorld(v1);
      FX.foam(v1.x, waveHeight(v1.x, v1.z), v1.z, 0.8);
    }
    if (this.sinking && !this.sunk && Math.random() < dt * 8) {
      v1.set(rand(-this.hw, this.hw), this.deckTop, rand(-this.hl, this.hl)); this.toWorld(v1);
      FX.foam(v1.x, waveHeight(v1.x, v1.z), v1.z, 1.5);
      if (Math.random() < 0.3) FX.splash(v1.x, waveHeight(v1.x, v1.z), v1.z, 0.5);
    }
  }
  // ---------- networking ----------
  // the pose goes 20x a second on the fast channel; the rest only when it changes (reliable)
  netPose() {
    const r = v => Math.round(v * 100) / 100;
    return [this.id, r(this.x), r(this.y), r(this.z), Math.round(this.yaw * 1000) / 1000, r(this.pitch), r(this.roll), r(this.speed), r(this.throttle), r(this.rudder),
      Math.round(this.side * 1000) / 1000, Math.round(this.yr * 1000) / 1000, r(this.kx), r(this.kz)];
  }
  netSlow() {
    const r = v => Math.round(v * 100) / 100, h = v => Math.floor(v * 2) / 2;      // reload and heat in half steps (guests count them down)
    return [this.id, this.comps.map(c => r(c.vol)), this.sinking ? 1 : 0, this.sunk ? 1 : 0, this.fires.map(f => [r(f.lp.x), r(f.lp.y), r(f.lp.z)]),
      this.cannons.map(c => [r(c.yaw), r(c.pitch), h(c.cd), h(c.heat || 0), c.over ? 1 : 0]), this.driver?.id ?? null, this.storage?.planks ?? 0, this.team,
      Math.round(this.engineHp), ANCHOR.indexOf(this.anchor.state)];
  }
  // dead reckoning: move a pose on by dt with its speed, turn rate, side slip and knockback
  reckon(n, dt) {
    n.yaw += n.yr * dt;
    const rx = Math.cos(n.yaw), rz = -Math.sin(n.yaw);
    n.x += (Math.sin(n.yaw) * n.sp + rx * n.side + n.kx) * dt;
    n.z += (Math.cos(n.yaw) * n.sp + rz * n.side + n.kz) * dt;
    const f = Math.exp(-0.8 * dt); n.kx *= f; n.kz *= f;
  }
  // guests: a new pose from the host. `lead` = how old it is by our clock, so it's carried forward to now.
  // We don't jump to it: the difference to where we show the ship fades out over a moment.
  applyPose(a, lead = 0) {
    const [, x, y, z, yaw, pitch, roll, speed, thr, rud, side, yr, kx, kz] = a;
    const n = { x, z, yaw, sp: speed, side: side || 0, yr: yr || 0, kx: kx || 0, kz: kz || 0, age: 0 };
    if (lead > 0) this.reckon(n, lead);
    if (!this.net || Math.hypot(n.x - this.x, n.z - this.z) > 8) {
      this.x = n.x; this.z = n.z; this.yaw = n.yaw; this.ex = this.ez = this.eyaw = 0;
      if (!this.net) { this.by = y; this.pitch = pitch; this.roll = roll; this.dy = 0; this.vy = this.vp = this.vr = 0; }
    } else { this.ex = this.x - n.x; this.ez = this.z - n.z; this.eyaw = angDiff(n.yaw, this.yaw); }
    this.dyT = y - (this.by ?? y);
    if (Math.abs(this.dyT - (this.dy || 0)) > 3) this.dy = this.dyT;
    this.net = n;
    this.speed = speed; this.rudder = rud; this.side = n.side; this.yr = n.yr;
    if (this.driverId !== G.net.id) this.throttle = thr;     // when I'm at the helm, my own throttle wins
  }
  applySlow(a) {
    const [, vols, sinking, sunk, fires, guns, driver, planks, team, eng, anch] = a;
    vols.forEach((v, i) => { if (this.comps[i]) this.comps[i].vol = v; });
    if (sinking && !this.sinking) { this.sinking = true; planBreak(this); this.onSink?.(this); }
    else if (!sinking && this.sinking && !sunk && !this.brk?.done) { this.sinking = false; this.sinkT = 0; this.brk = null; }     // pumped out at the dock
    if (sunk && !this.sunk) { this.sunk = true; flotsam(this); this.onSunk?.(this); }
    this.fires = fires.map(f => ({ lp: new THREE.Vector3(f[0], f[1], f[2]), t: 0 }));
    guns.forEach((g, i) => { const c = this.cannons[i]; if (!c) return; if (c.user !== G.me) { c.yaw = g[0]; c.pitch = g[1]; c.heat = g[3] || 0; c.over = !!g[4]; } c.cd = Math.max(c.user === G.me ? c.cd : 0, g[2]); });
    this.driverId = driver;
    if (this.storage) this.storage.planks = planks;
    this.team = team;
    void eng;            // engineHp follows the engine-core blocks, which come with the voxel updates
    if (anch != null && ANCHOR[anch] !== this.anchor.state) { this.anchor.state = ANCHOR[anch]; this.anchor.t = 0; }
  }
  netUpdate(dt) {
    const n = this.net;
    if (n) {
      // the host's pose moves on with its last known motion (for up to 0.75 s without news)...
      if (n.age < 0.75) this.reckon(n, dt);
      n.age += dt;
      // ...and the gap left by the last correction fades out
      const f = Math.exp(-dt * 4);
      this.ex *= f; this.ez *= f; this.eyaw *= f;
      this.x = n.x + this.ex; this.z = n.z + this.ez; this.yaw = n.yaw + this.eyaw;
      // the rocking comes from our own copy of the same waves; only the height is nudged toward the host's
      if (this.sinking) this.sinkT = (this.sinkT || 0) + dt;
      const [heave, pitchT, rollT] = this.waveTargets();
      this.vy += ((heave - this.by) * 6 - this.vy * 3) * dt; this.by += this.vy * dt;
      this.vp += ((pitchT - this.pitch) * 5 - this.vp * 3) * dt; this.pitch += this.vp * dt;
      this.vr += ((rollT - this.roll) * 5 - this.vr * 2.6) * dt; this.roll += this.vr * dt;
      this.dy = damp(this.dy, this.dyT, 2, dt);
      this.y = this.by + this.dy;
    }
    if (this.anchor.state === 'dropping' || this.anchor.state === 'raising') this.anchor.t += dt;
    this.updateMatrices();
    const m = this.group.matrixWorld;
    for (const c of this.comps) { [c.level, c.row] = this.levelOf(c); v1.set(0, c.level, c.cz).applyMatrix4(m); c.levelW = v1.y; }
    let tot = 0; for (const c of this.comps) tot += c.vol; this.flood = tot / this.cap;
    // fire visuals only
    for (const f of this.fires) { if (Math.random() < dt * 10) { const w = this.toWorld(v1.copy(f.lp)); FX.fire(w.x + rand(-0.3, 0.3), w.y + 0.1, w.z + rand(-0.3, 0.3), 1.2); if (Math.random() < 0.2) FX.smoke(w.x, w.y + 1.2, w.z, 0.8, true); } }
    if (this.sunk && this.y < -50) { this.gone = true; G.scene.remove(this.group); }
    this.updateVisuals(dt);
  }
  netSpawn() {
    return { id: this.id, key: this.key, o: { team: this.team, guns: this.guns, gunTypes: this.gunTypes, armor: this.armor, pump: this.pump, engine: this.engine, racks: this.racks, lifeboat: this.lifeboat, ghost: this.ghost, hpMult: this.hpMult, name: this.name, x: this.x, z: this.z, yaw: this.yaw, colors: this.colors } };
  }

  // a spent case out of the breech after a shot: the deck gun's flies out the back, the autocannon's drop below
  ejectCase(c) {
    const ac = c.type === 'autocannon' || c.type === 'flak';      // the twins (v0.6.32: flak too)
    const b = c.parts?.[ac ? (c.shots & 1 ? 'breechB' : 'breechA') : 'breech'];
    if (!b || !G.camera || this.sinking) return;
    const p = b.getWorldPosition(new THREE.Vector3());
    if (p.distanceTo(G.camera.position) > 70) return;
    const [, dir] = this.cannonMuzzle(c, new THREE.Vector3(), new THREE.Vector3());
    const vel = this.velocity(new THREE.Vector3());
    const floor = c.group.getWorldPosition(new THREE.Vector3()).y + 0.04;
    if (ac) FX.casing(p.x, p.y, p.z, vel.x + rand(-0.6, 0.6), rand(-1.5, 0), vel.z + rand(-0.6, 0.6), floor, 0.22);
    else FX.casing(p.x, p.y, p.z, vel.x - dir.x * rand(1.6, 2.6) + rand(-0.4, 0.4), rand(1.2, 2.2), vel.z - dir.z * rand(1.6, 2.6) + rand(-0.4, 0.4), floor, 0.5);
    if (p.distanceTo(G.camera.position) < 25 && (!ac || Math.random() < 0.35)) sfx.clink(p, ac ? 0 : 1, ac ? 0.12 : 0.45);
  }
  cannonMuzzle(c, pos = new THREE.Vector3(), dir = new THREE.Vector3()) {
    const dx = c.side * Math.cos(c.yaw), dz = Math.sin(c.yaw);
    dir.set(dx * Math.cos(c.pitch), Math.sin(c.pitch), dz * Math.cos(c.pitch));
    pos.copy(c.lp).add(v3.set(0, 0.66, 0)).addScaledVector(dir, cannonOf(c).muzzle);
    this.toWorld(pos); this.dirToWorld(dir);
    return [pos, dir];
  }
  stats() { return { hull: this.shellLeft / this.shellTotal, flood: this.flood, leak: this.leakRate, speed: this.speed, throttle: this.throttle, fires: this.fires.length, engine: this.engineHp, engineDown: this.engineFactor() <= 0, anchor: this.anchor.state }; }
}

// ---------- ship <-> ship and ship <-> island collisions ----------
// Hulls collide by their real outline. The heavier ship shoves the lighter one, damage is torn out where they
// touch (scaled by impact speed and mass), bows are tougher than sides. Islands: you run aground.
const hitCool = new Map();
const mass = s => s.hl * s.hw * s.def.hold;
// v0.6.33: a ship that snapped in two (wreck.js) only has the half that's left: `keeps` = this local z is on it
const keeps = (s, lz) => !s.snapped || (lz - s.snapped.z) * s.snapped.side <= 0;
function outline(s) {
  const pts = [], n = Math.max(6, Math.round(s.hl / 1.5));
  for (let i = 0; i <= n; i++) {
    const zN = -0.97 + 1.94 * i / n, z = zN * s.hl, w = s.halfAt(0.6, zN) * 0.97;
    if (!keeps(s, z)) continue;
    pts.push([w, z], [-w, z]);
    if (i === n) pts.push([0, s.hl * 0.99]);
  }
  if (s.snapped) { const z = s.snapped.z, w = s.halfAt(0.6, clamp(z / s.hl, -1, 1)) * 0.97; pts.push([w, z], [-w, z], [0, z]); }     // the broken end
  return pts;
}
const toWorld2 = (s, lx, lz) => [s.x + Math.cos(s.yaw) * lx + Math.sin(s.yaw) * lz, s.z - Math.sin(s.yaw) * lx + Math.cos(s.yaw) * lz];
const toLocal2 = (s, wx, wz) => { const dx = wx - s.x, dz = wz - s.z; return [Math.cos(s.yaw) * dx - Math.sin(s.yaw) * dz, Math.sin(s.yaw) * dx + Math.cos(s.yaw) * dz]; };
function impact(s, wx, wz, rel, by, scale) {
  const lz = toLocal2(s, wx, wz)[1];
  const bow = lz / s.hl > 0.75 ? 0.45 : 1;         // the bow is built to take it
  const r = clamp(0.7 + rel * 0.12, 0.8, 2.6);
  s.damageSphere(v3.set(wx, s.y + s.draft + 0.2, wz), r, rel * 1.1 * scale * bow, by, 0.08);
}
export function shipCollisions(dt) {
  const ships = G.ships.filter(s => !s.sunk);
  // islands: run aground
  for (const s of ships) {
    s.aground = Math.max(0, (s.aground || 0) - dt);
    for (const [lx, lz] of outline(s)) {
      const [wx, wz] = toWorld2(s, lx, lz);
      const g = groundHeight(wx, wz);
      if (g < s.y + 0.35) continue;
      // push away down the slope of the shore (off a flat jetty, wreck or rock top: from the contact back towards the middle)
      let nx = groundHeight(wx - 1, wz) - groundHeight(wx + 1, wz), nz = groundHeight(wx, wz - 1) - groundHeight(wx, wz + 1);
      if (Math.hypot(nx, nz) < 0.05) { nx = s.x - wx; nz = s.z - wz; }
      const d = Math.hypot(nx, nz) || 1; nx /= d; nz /= d;
      const into = -(Math.sin(s.yaw) * s.speed * nx + Math.cos(s.yaw) * s.speed * nz);      // speed towards the island
      s.x += nx * 0.12; s.z += nz * 0.12;
      if (into > 2.5 && !hitCool.get(s.id)) {
        hitCool.set(s.id, 0.7);
        sfx.crash(v1.set(wx, 0, wz)); G.shake = Math.max(G.shake || 0, Math.min(1, into * 0.08));
        s.damageSphere(v1.set(wx, s.y + 0.6, wz), 1.2 + into * 0.08, into * 0.9, null);       // the bottom tears open: leaks
        for (let i = 0; i < 12; i++) FX.debris(wx, s.y + s.draft, wz, new THREE.Color('#c9b07a'), 0.8);
        FX.splash(wx, s.y + s.draft, wz, 1.5);
        G.netFx?.({ k: 'splash', p: [wx, s.y + s.draft, wz], s: 1.5 });
      }
      if (into > 0) { s.speed *= 0.2; s.side *= 0.3; s.aground = 1.5; }
      break;
    }
  }
  // ship against ship
  for (let a = 0; a < ships.length; a++) for (let b = a + 1; b < ships.length; b++) {
    const A = ships[a], B = ships[b];
    if (Math.hypot(A.x - B.x, A.z - B.z) > A.hl + B.hl + 2) continue;
    let best = null;
    for (const [P, Q] of [[A, B], [B, A]]) {
      for (const [lx, lz] of outline(P)) {
        const [wx, wz] = toWorld2(P, lx, lz);
        const [qx, qz] = toLocal2(Q, wx, wz);
        if (Math.abs(qz) >= Q.hl) continue;
        const w = Q.halfAt(0.6, qz / Q.hl);
        if (Math.abs(qx) >= w) continue;
        // how far in from the nearest end (a snapped ship's broken end counts as an end)
        let zl = Q.hl - Math.abs(qz), zs = Math.sign(qz) || 1;
        if (Q.snapped) { const e = (Q.snapped.z - qz) * Q.snapped.side; if (e <= 0) continue; if (e < zl) { zl = e; zs = Q.snapped.side; } }
        const depth = Math.min(w - Math.abs(qx), zl);
        if (!best || depth > best.depth) {
          const side = w - Math.abs(qx) < zl;
          const lnx = side ? Math.sign(qx) || 1 : 0, lnz = side ? 0 : zs;     // (dead centre: push either way rather than not at all)
          const n = [Math.cos(Q.yaw) * lnx + Math.sin(Q.yaw) * lnz, -Math.sin(Q.yaw) * lnx + Math.cos(Q.yaw) * lnz];  // from Q towards P's point
          best = { depth, wx, wz, P, Q, n };
        }
      }
    }
    if (!best) continue;
    const { P, Q, n, depth, wx, wz } = best;
    const mp = mass(P), mq = mass(Q), tot = mp + mq;
    P.x += n[0] * depth * mq / tot; P.z += n[1] * depth * mq / tot;
    Q.x -= n[0] * depth * mp / tot; Q.z -= n[1] * depth * mp / tot;
    const vp = P.velocity(v1), vq = Q.velocity(v2);
    const rel = -((vp.x - vq.x) * n[0] + (vp.z - vq.z) * n[1]);     // closing speed
    if (rel <= 0) continue;
    P.kx += n[0] * rel * mq / tot; P.kz += n[1] * rel * mq / tot;
    Q.kx -= n[0] * rel * mp / tot; Q.kz -= n[1] * rel * mp / tot;
    P.speed *= 1 - 0.6 * mq / tot; Q.speed *= 1 - 0.6 * mp / tot;
    P.vr += (Math.random() - 0.5) * rel * 0.02 * mq / tot; Q.vr += (Math.random() - 0.5) * rel * 0.02 * mp / tot;
    const key = Math.min(A.id, B.id) * 100000 + Math.max(A.id, B.id);
    if (rel > 1.8 && !hitCool.get(key)) {
      hitCool.set(key, 0.8);
      sfx.crash(v3.set(wx, 0, wz));
      G.shake = Math.max(G.shake || 0, Math.min(1.2, rel * 0.1));
      impact(P, wx, wz, rel, Q.driver, mq / tot * 2);
      impact(Q, wx, wz, rel, P.driver, mp / tot * 2);
      for (let i = 0; i < 6 + rel * 2; i++) FX.spark(wx, P.y + P.draft + 0.5, wz);
    }
  }
  for (const [k, t] of hitCool) { if (t - dt <= 0) hitCool.delete(k); else hitCool.set(k, t - dt); }
}
export function spawnShip(key, opts) { const s = new Ship(key, opts); G.ships.push(s); G.netHook?.('spawn', 'ship', s); return s; }
export function despawnShip(s) { G.scene.remove(s.group); s.gone = true; G.ships = G.ships.filter(x => x !== s); G.netHook?.('despawn', 'ship', s); }
// deck gear knocked off a ship: it tumbles through the air, splashes in and sinks (7 s, then it's gone)
export function updateFallingProps(dt) {
  for (let i = FALLING.length - 1; i >= 0; i--) {
    const f = FALLING[i], p = f.o.position;
    f.t += dt;
    const sea = waveHeight(p.x, p.z);
    if (p.y > sea) f.v.y -= 9.8 * dt;
    else {
      if (!f.wet) { f.wet = true; FX.splash(p.x, sea, p.z, 0.8); sfx.splash?.(p, 0.6); }
      f.v.multiplyScalar(Math.exp(-3 * dt)); f.v.y -= 1.2 * dt; f.spin.multiplyScalar(Math.exp(-2 * dt));
    }
    p.addScaledVector(f.v, dt);
    f.o.rotation.x += f.spin.x * dt; f.o.rotation.y += f.spin.y * dt; f.o.rotation.z += f.spin.z * dt;
    if (f.t > 7) { f.o.parent?.remove(f.o); FALLING.splice(i, 1); }
  }
}
export function clearFallingProps() { for (const f of FALLING) f.o.parent?.remove(f.o); FALLING.length = 0; }
export function removeGoneShips() { for (let i = G.ships.length - 1; i >= 0; i--) if (G.ships[i].gone) { G.netHook?.('despawn', 'ship', G.ships[i]); G.ships.splice(i, 1); } }
let lamp = null;
export function updateLamps(cam) {
  if (!lamp) { lamp = new THREE.PointLight('#ffb35a', 0, 14, 1.5); G.scene.add(lamp); }
  let best = null, bd = 60;
  for (const s of G.ships) { const d = Math.hypot(s.x - cam.position.x, s.z - cam.position.z); if (!s.sunk && d < bd) { bd = d; best = s; } }
  lamp.intensity = best ? 3.2 : 0;
  if (best) { lamp.color.set(best.ghost ? '#5dffb0' : '#ffd9a0'); lamp.position.copy(best.lampLp); best.toWorld(lamp.position); }
}
