// The five Prism robots: every number that decides how they see, move, fight and break (DESIGN.md section 10).
//
// armor: the share of damage the body shrugs off (low 10 %, medium 30 %, heavy 50 %).
// parts: hit spheres in the model's space (the model faces +z). A part with hp breaks on its own (thrusters);
//        mult multiplies damage there (weak points); armor on a part replaces the body's armor.
// sight / fov / recog: how far it sees, its field of view in degrees, and how long you must be in sight
//        before it recognises you as an enemy. Crouching cuts the sight range.
export const PRISM = {
  fink: {
    name: 'Fink', hp: 200, armor: 0.1, flyer: true, radius: 0.32, eye: [0, 0, 0],
    sight: 30, fov: 360, recog: 0, scan: 3, call: 10, callCooldown: 30, speed: 2, dodgeSpeed: 6.5, alt: 4.5,
    parts: [
      { name: 'body', at: [0, 0.06, 0], r: 0.26 },
      { name: 'thruster', at: [0, -0.24, 0], r: 0.11, hp: 40, armor: 0 },
    ],
    bar: 0.5, loot: 'fink',
  },
  fly: {
    name: 'Fly', hp: 150, armor: 0.1, flyer: true, radius: 0.36, eye: [0, 0, 0.3],
    sight: 34, fov: 240, recog: 2, speed: 6.5, accel: 9, orbit: [8, 15], alt: [2.5, 5],
    lock: 3, shots: 3, shotGap: 0.14, damage: 15, boltSpeed: 42, spread: 1.0, cool: [1.0, 2.5],
    parts: [
      { name: 'body', at: [0, 0, 0], r: 0.3 },
      { name: 'visor', at: [0, 0.02, 0.31], r: 0.1, mult: 1.5, armor: 0 },
      { name: 'thrusterL', at: [0.42, 0, -0.04], r: 0.16, hp: 35, armor: 0 },
      { name: 'thrusterR', at: [-0.42, 0, -0.04], r: 0.16, hp: 35, armor: 0 },
    ],
    bar: 0.45, loot: 'fly',
  },
  swatter: {
    name: 'Swatter', hp: 500, armor: 0.3, flyer: true, radius: 0.7, eye: [0, 0.05, 0.6],
    sight: 42, fov: 240, recog: 2, speed: 4.5, accel: 5, keep: [16, 22], alt: [4, 6],
    lock: 4, shots: [30, 40], rate: 14, damage: 5, spread: 3, spreadGrow: 0.15, overheat: 4, cool: 1.5, hotMult: 1.3,
    parts: [
      { name: 'body', at: [0, 0, 0], r: 0.58 },
      { name: 'visor', at: [0, 0.06, 0.62], r: 0.16, mult: 1.5, armor: 0 },
      { name: 'gun', at: [0, -0.45, 0.35], r: 0.22 },
      { name: 'thrusterL', at: [0.86, 0, -0.05], r: 0.32, hp: 80, armor: 0 },
      { name: 'thrusterR', at: [-0.86, 0, -0.05], r: 0.32, hp: 80, armor: 0 },
    ],
    bar: 0.9, loot: 'swatter',
  },
  scatter: {
    name: 'Scatter', hp: 50, armor: 0.1, flyer: false, radius: 0.26, center: 0.3, eye: [0, 0.32, 0.2],
    sight: 16, fov: 220, recog: 1, speed: 3.6, reach: 7.5, windup: 1, fuse: 0.7, stick: 200, cluster: [60, 120], bombs: [4, 6], spread: 4,
    parts: [{ name: 'body', at: [0, 0.3, 0], r: 0.3 }],
    bar: 0.6, loot: 'scatter',
  },
  roach: {
    name: 'Roach', hp: 1500, armor: 0.5, flyer: false, radius: 1.0, center: 1.05, eye: [0, 0.9, 1.6],
    sight: 40, fov: 160, recog: 5, speed: 2.2, turn: 1.2, flySpeed: 6, keep: [9, 14],
    charge: 3, beam: 5, beamTick: 0.1, beamDamage: 4, beamTurn: 0.9, stompRange: 2.6, stompWind: 2, stompRadius: 2, stompDamage: 100,
    flightEvery: 22, rockets: 5, rocketGap: 1.4, rocketDamage: 50, rocketRadius: 2.5, gasRadius: 4, gasTime: 10, empRadius: 9, empTime: 4,
    parts: [
      { name: 'front', at: [0, 1.0, 0.75], r: 0.78 },
      { name: 'middle', at: [0, 1.05, -0.1], r: 0.82 },
      { name: 'rear', at: [0, 1.0, -0.95], r: 0.75 },
      { name: 'visor', at: [0, 0.9, 1.58], r: 0.24, mult: 1.5, armor: 0 },
      { name: 'hatch', at: [0, 1.65, -0.1], r: 0.42, mult: 2, armor: 0, open: true },   // only while it flies
    ],
    bar: 2.2, loot: 'roach',
  },
  // ---------- the update after part 12 (DESIGN 10.7): the Stormer, a heavy air unit ----------
  // Plates (plate: true) can be shot off; under each one the hull (a "core" part inside the plate's sphere) takes
  // 1.8 times the damage. The thruster underneath is only open once both underside plates are gone (needs), and
  // losing it brings the Stormer down. The two side cannons fire in turn (right, then left 4 s later), the lightning
  // cannon on top charges for 1.6 s (its tell) and strikes for 200 every 20 s, the bay lets out 4 Flies when the
  // fight starts and 4 more every 30 s.
  stormer: {
    name: 'Stormer', hp: 3000, armor: 0.5, flyer: true, radius: 2.7, eye: [0, -0.1, 2.5], boss: true,
    sight: 75, fov: 360, recog: 3, speed: 3.6, accel: 2.4, keep: [24, 34], alt: [12, 15],
    cannonDamage: 80, cannonRadius: 3.5, cannonInner: 1, cannonGap: 4, cannonSpeed: 34,
    zapDamage: 200, zapCooldown: 20, zapCharge: 1.6, zapRange: 70,
    swarm: 4, swarmEvery: 30, swarmMax: 8,
    parts: [
      { name: 'hull', at: [0, 0, 0], r: 2.0 },
      { name: 'visor', at: [0, -0.05, 2.45], r: 0.45, mult: 1.5, armor: 0.1 },
      { name: 'coreF', at: [0, 0.35, 1.5], r: 0.85, mult: 1.8, armor: 0.15 },
      { name: 'coreB', at: [0, 0.35, -1.5], r: 0.85, mult: 1.8, armor: 0.15 },
      { name: 'coreL', at: [1.5, 0.35, 0], r: 0.85, mult: 1.8, armor: 0.15 },
      { name: 'coreR', at: [-1.5, 0.35, 0], r: 0.85, mult: 1.8, armor: 0.15 },
      { name: 'plateF', at: [0, 0.55, 1.75], r: 1.0, hp: 260, armor: 0.4, plate: true },
      { name: 'plateB', at: [0, 0.55, -1.75], r: 1.0, hp: 260, armor: 0.4, plate: true },
      { name: 'plateL', at: [1.75, 0.55, 0], r: 1.0, hp: 260, armor: 0.4, plate: true },
      { name: 'plateR', at: [-1.75, 0.55, 0], r: 1.0, hp: 260, armor: 0.4, plate: true },
      { name: 'plateD1', at: [0.75, -1.35, 0], r: 0.85, hp: 320, armor: 0.4, plate: true },
      { name: 'plateD2', at: [-0.75, -1.35, 0], r: 0.85, hp: 320, armor: 0.4, plate: true },
      { name: 'thruster', at: [0, -1.85, 0], r: 0.7, hp: 900, armor: 0.2, needs: ['plateD1', 'plateD2'] },
      { name: 'cannonL', at: [2.55, -0.15, 0.55], r: 0.6, hp: 520, armor: 0.35 },
      { name: 'cannonR', at: [-2.55, -0.15, 0.55], r: 0.6, hp: 520, armor: 0.35 },
      { name: 'zapper', at: [0, 1.45, 0.3], r: 0.6, hp: 520, armor: 0.35 },
    ],
    bar: 3.2, loot: 'stormer',
  },
  // (the update after part 12, DESIGN 10.8) the Citadel: a 30 m tower that flies in mid-raid and lands. 15,000 health
  // under very heavy armour (a hit on the hull does 15 %). Its weak spots break in order: the three core panels
  // (front and sides), then the two fabrication bays (shielded until the panels are gone), then the top core
  // (under armoured petals until the bays are gone); destroying the top core starts the destruction phase. A weak
  // spot's damage goes to the tower in full, and breaking one takes a big piece more (breakDmg), so the bar is
  // nearly empty when the top core goes. Hull hits never bring it down on their own (its brain does, at the end).
  citadel: {
    name: 'Citadel', hp: 15000, armor: 0.85, tower: true, radius: 9, center: 7, height: 31, eye: [0, 27, 0], boss: true,
    sight: 170, fov: 360, recog: 0, speed: 0,
    // the arrival: from 140 m up in 10 s; the red circle shows 4 s before it lands; the shockwave
    arriveFrom: 140, arriveTime: 10, landWarn: 4, shockRadius: 16, shockInner: 9, shockDamage: 120,
    // the fabrication bays: each builds a robot every 20 s (12 s enraged), in turn Fly, Scatter, Fink; at most 10 of
    // its robots at a time
    build: ['fly', 'scatter', 'fink'], buildEvery: 20, buildEnraged: 12, buildMax: 10,
    // homing missiles: a volley of 4 every 12 s (6 s enraged), 60 each; one hit brings a missile down, a dodge roll
    // makes it miss
    missiles: 4, missileEvery: 12, missileEnraged: 6, missileGap: 0.3, missileRange: 170, missileDamage: 60, missileRadius: 3, missileInner: 1,
    missileSpeed: 19, missileTurn: 2.3, missileLife: 9,
    // the lightning cannon on the spire: 250, every 15 s, after a 2 s charge (the tip glows)
    zapDamage: 250, zapCooldown: 15, zapCharge: 2, zapRange: 120,
    // the defence turrets: under 24 m, bursts of 6 shots (8 each), then a rest
    turretRange: 24, turretDamage: 8, turretGap: 0.16, turretBurst: 6, turretRest: 1.5, turretSpread: 0.07,
    // an EMP whenever a weak spot breaks; enraged below 25 %; the destruction phase: 6 s, then a blast
    empRadius: 30, empTime: 5, enrage: 0.25, collapse: 6, finalRadius: 22, finalInner: 9, finalDamage: 160,
    parts: [
      { name: 'hull', at: [0, 3.5, 0], r: 8.2 },
      { name: 'hull2', at: [0, 10, 0], r: 6.2 },
      { name: 'hull3', at: [0, 16, 0], r: 4.6 },
      { name: 'hull4', at: [0, 21.5, 0], r: 3.2 },
      { name: 'cap', at: [0, 26, 0], r: 1.9, until: ['bayL', 'bayR'] },           // the petals over the top core
      { name: 'spire', at: [0, 29.3, 0], r: 0.9 },
      { name: 'coreF', at: [0, 10.2, 5.7], r: 1.6, hp: 1000, mult: 1.5, armor: 0.25, toBody: 1, breakDmg: 1000, plate: true, weak: true },
      { name: 'coreL', at: [5.7, 10.2, 0], r: 1.6, hp: 1000, mult: 1.5, armor: 0.25, toBody: 1, breakDmg: 1000, plate: true, weak: true },
      { name: 'coreR', at: [-5.7, 10.2, 0], r: 1.6, hp: 1000, mult: 1.5, armor: 0.25, toBody: 1, breakDmg: 1000, plate: true, weak: true },
      { name: 'bayL', at: [6.0, 2.6, -6.0], r: 2.0, hp: 1500, mult: 1.5, armor: 0.25, toBody: 1, breakDmg: 1500, plate: true, weak: true, needs: ['coreF', 'coreL', 'coreR'] },
      { name: 'bayR', at: [-6.0, 2.6, -6.0], r: 2.0, hp: 1500, mult: 1.5, armor: 0.25, toBody: 1, breakDmg: 1500, plate: true, weak: true, needs: ['coreF', 'coreL', 'coreR'] },
      { name: 'topCore', at: [0, 26, 0], r: 1.7, hp: 2500, mult: 2, armor: 0.2, toBody: 1, weak: true, needs: ['bayL', 'bayR'] },
      { name: 'turretL', at: [4.6, 6.6, 4.6], r: 0.9, hp: 600, armor: 0.3 },
      { name: 'turretR', at: [-4.6, 6.6, 4.6], r: 0.9, hp: 600, armor: 0.3 },
      { name: 'turretB', at: [0, 6.6, -6.4], r: 0.9, hp: 600, armor: 0.3 },
    ],
    bar: 32, loot: 'citadel',
  },
};

// Who comes out of a drop pod in the test range (DESIGN: Fly groups, Swatters and Scatters by zone)
export const REINFORCEMENTS = ['fly', 'fly', 'fly', 'swatter'];
