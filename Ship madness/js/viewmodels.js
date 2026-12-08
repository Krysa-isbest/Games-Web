// First-person guns, gadgets, tools and hands (v0.6.15, remaster part 5). Built in code, nothing to load:
// a gun's outline is a side profile (z, y; -z = forward) cut out and extruded to its width with a small bevel,
// plus round parts. Moving parts (slide, bolt, charging handle, pump, cylinder, feed cover, magazine) are their
// own groups, so the fire and reload animations can move them, and the left hand follows a reload timeline
// (poseRig). The whole viewmodel is drawn in front of the world (a depth trick in the vertex shader), so it
// never sinks into a wall.
import * as THREE from 'three';

// ---------- materials ----------
// squeeze the viewmodel's depth into the first few centimetres in front of the camera
const DEPTH = '#include <project_vertex>\n  gl_Position.z = -gl_Position.w + 0.12 * (gl_Position.z + gl_Position.w);';
export function vmMat(m) {
  m.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', DEPTH); };
  m.customProgramCacheKey = () => 'viewmodel';
  return m;
}
const S = (color, o = {}) => vmMat(new THREE.MeshStandardMaterial({ color, roughness: 0.55, ...o }));
export const VM = {
  steel: S('#4a4d53', { metalness: 0.45, roughness: 0.36 }),
  blued: S('#26292e', { metalness: 0.5, roughness: 0.34 }),
  poly: S('#1f2023', { roughness: 0.75 }),
  wood: S('#7d4b26', { roughness: 0.52 }),
  woodDark: S('#58331a', { roughness: 0.58 }),
  olive: S('#4c5538', { roughness: 0.7 }),
  bake: S('#7c3b1d', { roughness: 0.45 }),
  brass: S('#c9a03c', { metalness: 0.7, roughness: 0.3 }),
  rubber: S('#151515', { roughness: 0.95 }),
  shell: S('#a1221a', { roughness: 0.5 }),
  tan: S('#c8b88a', { roughness: 0.85 }),
  tape: S('#3b3f45', { roughness: 0.8 }),
  yellow: S('#e3c228', { roughness: 0.5 }),
  red: S('#b8281c', { roughness: 0.5 }),
  green: S('#1f4d2a', { roughness: 0.4 }),
  scopeGlass: S('#2d5f7a', { metalness: 0.9, roughness: 0.05 }),
  lens: vmMat(new THREE.MeshStandardMaterial({ color: '#8fd0e6', metalness: 0.2, roughness: 0.05, transparent: true, opacity: 0.16, depthWrite: false })),
  dot: vmMat(new THREE.MeshBasicMaterial({ color: '#ff2a2a' })),
  glow: vmMat(new THREE.MeshBasicMaterial({ color: '#ff3a2a', transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false })),
  led: vmMat(new THREE.MeshBasicMaterial({ color: '#ff3020' })),
  glove: S('#2b2723', { roughness: 0.85 }),
  sleeve: S('#2f6fb3', { roughness: 0.92 }),
  cuff: S('#1c1c1e', { roughness: 0.9 }),
  water: vmMat(new THREE.MeshStandardMaterial({ color: '#2f6f6a', roughness: 0.1, transparent: true, opacity: 0.9 })),
  bucket: S('#6d737a', { metalness: 0.5, roughness: 0.4, side: THREE.DoubleSide }),
};

// ---------- geometry helpers ----------
function part(g, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); return m; }
const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
// a round part along z: rBack at the shooter's end, rFront at the muzzle end
const CYL = (rBack, l, s = 12, rFront = rBack) => new THREE.CylinderGeometry(rBack, rFront, l, s).rotateX(Math.PI / 2);
const RING = (r, t, s = 16) => new THREE.TorusGeometry(r, t, 6, s);            // in the x-y plane (round the z axis)
// a side profile [[z, y], ...] (holes too) extruded to width w, centred on x = 0, edges bevelled
function prof(pts, w, holes = [], bev = 0.0018) {
  const sh = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  for (const h of holes) sh.holes.push(new THREE.Path(h.map(([z, y]) => new THREE.Vector2(z, y))));
  const d = Math.max(0.001, w - 2 * bev);
  const g = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelOffset: -bev, bevelSegments: 1, curveSegments: 6 });
  g.rotateY(-Math.PI / 2);          // shape x -> z, the extrusion -> -x
  g.translate(d / 2, 0, 0);
  return g;
}
// a magazine's outline: top at (0, 0), `len` long, `wz` deep, curving forward by `bend` at the bottom
function magPts(wz, len, bend, n = 6) {
  const a = [], b = [];
  for (let i = 0; i <= n; i++) { const t = i / n, z = -bend * t * t, y = -len * t; a.push([z - wz / 2, y]); b.push([z + wz / 2, y]); }
  return [...a, ...b.reverse()];
}
const frontPost = (g, z, top, base, mat) => part(g, B(0.0035, top - base, 0.004), mat, 0, (top + base) / 2, z);
function rearNotch(g, z, top, mat) {
  for (const sx of [-1, 1]) part(g, B(0.004, 0.011, 0.006), mat, sx * 0.0058, top - 0.0055, z);
  part(g, B(0.022, 0.005, 0.007), mat, 0, top - 0.013, z);
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const rest = o => { o.userData.p0 = o.position.clone(); o.userData.r0 = o.rotation.clone(); return o; };

// ---------- the guns ----------
// every builder returns { g, muzzle, sightY, eject, rig }. rig: grip (right hand), fore (left hand, or null for
// one hand), reload kind, the moving parts and where the hand takes them, pose (the gun's tilt while reloading),
// rail (where an optic sits), opticParent.
function pistol() {
  const g = new THREE.Group(), slide = new THREE.Group(); g.add(slide);
  part(slide, prof([[0.03, 0.024], [0.03, 0.064], [0.024, 0.07], [-0.163, 0.07], [-0.175, 0.062], [-0.175, 0.024]], 0.03), VM.blued);
  for (let i = 0; i < 5; i++) for (const sx of [-1, 1]) part(slide, B(0.002, 0.03, 0.0025), VM.poly, sx * 0.0152, 0.047, 0.004 + i * 0.0055);
  part(slide, B(0.003, 0.014, 0.032), VM.poly, 0.0146, 0.058, -0.04);
  part(slide, CYL(0.0065, 0.01, 10), VM.steel, 0, 0.046, -0.172);
  frontPost(slide, -0.162, 0.078, 0.069, VM.blued);
  rearNotch(slide, 0.02, 0.079, VM.blued);
  part(g, prof([[0.035, 0.024], [-0.16, 0.024], [-0.16, 0.006], [-0.075, 0.006], [-0.07, -0.032], [-0.03, -0.036], [0.0, -0.014], [0.035, 0.002]], 0.028,
    [[[-0.064, 0.0], [-0.012, 0.0], [-0.016, -0.02], [-0.034, -0.028], [-0.06, -0.025]]]), VM.poly);
  part(g, prof([[0.044, 0.006], [0.004, 0.006], [0.014, -0.1], [0.024, -0.11], [0.058, -0.108], [0.062, -0.096], [0.05, -0.004]], 0.031), VM.poly);
  part(g, B(0.006, 0.022, 0.006), VM.steel, 0, -0.012, -0.03, 0.25);
  const mag = new THREE.Group(); mag.position.set(0, 0.0, 0.026); g.add(mag);
  part(mag, B(0.022, 0.1, 0.03), VM.steel, 0, -0.05, 0.006, -0.113);
  part(mag, B(0.03, 0.01, 0.042), VM.poly, 0, -0.108, 0.013, -0.113);
  const D = V(0, -0.994, 0.113);
  return { g, muzzle: V(0, 0.046, -0.18), sightY: 0.078, eject: V(0.02, 0.06, -0.04), rig: {
    grip: V(0, -0.05, 0.034), fore: V(-0.024, -0.078, 0.036), reload: 'mag', mag, magDir: D, magAt: V(0, -0.11, 0.04),
    slide, slideBack: 0.03, lockBack: true, handle: slide, handleAt: V(0, 0.06, 0.032), handlePull: V(0, 0, 0.03), handleIfEmpty: true,
    pose: { rz: 0.55, rx: -0.2, py: -0.01 }, rail: { y: 0.07, z: -0.05 }, opticParent: slide } };
}

function revolver() {
  const g = new THREE.Group();
  part(g, CYL(0.011, 0.17, 12), VM.blued, 0, 0.05, -0.145);
  part(g, B(0.012, 0.01, 0.17), VM.blued, 0, 0.063, -0.145);
  part(g, B(0.016, 0.016, 0.15), VM.blued, 0, 0.034, -0.135);
  frontPost(g, -0.222, 0.079, 0.066, VM.blued);
  part(g, B(0.024, 0.008, 0.075), VM.blued, 0, 0.07, -0.025);             // top strap
  part(g, B(0.024, 0.012, 0.075), VM.blued, 0, 0.012, -0.025);            // bottom of the frame
  part(g, B(0.03, 0.066, 0.014), VM.blued, 0, 0.04, 0.012);               // recoil shield
  part(g, prof([[0.045, 0.0], [0.045, 0.058], [0.034, 0.072], [0.018, 0.072], [0.018, 0.006]], 0.028), VM.blued);
  rearNotch(g, 0.008, 0.08, VM.blued);
  part(g, prof([[0.045, 0.006], [0.016, 0.004], [0.012, -0.04], [0.022, -0.092], [0.04, -0.104], [0.062, -0.098], [0.066, -0.06], [0.056, -0.01]], 0.034), VM.wood);
  part(g, prof([[0.016, 0.006], [-0.036, 0.006], [-0.032, -0.026], [0.012, -0.026]], 0.008, [[[0.008, 0.0], [-0.028, 0.0], [-0.025, -0.02], [0.006, -0.02]]]), VM.blued);
  part(g, B(0.006, 0.02, 0.006), VM.steel, 0, -0.006, -0.012, 0.2);
  // the crane swings the cylinder out to the left
  const crane = new THREE.Group(); crane.position.set(-0.012, 0.022, -0.03); g.add(crane);
  part(crane, B(0.006, 0.022, 0.008), VM.blued, 0.004, 0.008, -0.03);
  const cyl = new THREE.Group(); cyl.position.set(0.012, 0.02, 0); crane.add(cyl);
  part(cyl, CYL(0.021, 0.056, 12), VM.blued);
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2, x = Math.cos(a) * 0.0125, y = Math.sin(a) * 0.0125;
    part(cyl, CYL(0.0048, 0.004, 8), VM.brass, x, y, 0.027);
    part(cyl, CYL(0.0045, 0.002, 8), VM.poly, x, y, -0.0285);
    part(cyl, B(0.004, 0.004, 0.04), VM.poly, Math.cos(a + 0.52) * 0.0205, Math.sin(a + 0.52) * 0.0205, 0, 0, 0, a + 0.52);
  }
  const hammer = new THREE.Group(); hammer.position.set(0, 0.05, 0.03); g.add(hammer);
  part(hammer, B(0.008, 0.02, 0.01), VM.blued, 0, 0.008, 0.002, -0.3);
  part(hammer, B(0.012, 0.004, 0.012), VM.blued, 0, 0.018, 0.008);
  // the speed loader in the left hand
  const loader = new THREE.Group(); g.add(loader); loader.visible = false;
  part(loader, CYL(0.019, 0.012, 12), VM.poly, 0, 0, 0.012);
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; part(loader, CYL(0.0045, 0.03, 8), VM.brass, Math.cos(a) * 0.0125, Math.sin(a) * 0.0125, -0.01); }
  return { g, muzzle: V(0, 0.05, -0.235), sightY: 0.079, eject: null, rig: {
    grip: V(0, -0.045, 0.038), fore: V(-0.024, -0.075, 0.038), reload: 'revolver', crane, cyl, hammer, loader, noEject: true,
    pose: { rz: 0.6, rx: 0.55, py: 0.02 }, rail: { y: 0.074, z: -0.12 } } };
}

function smg() {
  const g = new THREE.Group();
  part(g, prof([[0.03, 0.012], [0.03, 0.066], [0.02, 0.074], [-0.2, 0.074], [-0.212, 0.064], [-0.212, 0.012]], 0.048), VM.blued);
  part(g, prof([[-0.212, 0.018], [-0.212, 0.062], [-0.3, 0.06], [-0.312, 0.05], [-0.312, 0.026], [-0.298, 0.016]], 0.054), VM.poly);
  part(g, CYL(0.009, 0.07), VM.blued, 0, 0.042, -0.345);
  part(g, CYL(0.011, 0.014, 10), VM.steel, 0, 0.042, -0.382);
  part(g, B(0.014, 0.012, 0.02), VM.blued, 0, 0.078, -0.29);
  part(g, RING(0.011, 0.0025), VM.blued, 0, 0.09, -0.29);
  frontPost(g, -0.29, 0.09, 0.078, VM.blued);
  part(g, B(0.02, 0.012, 0.024), VM.blued, 0, 0.079, 0.0);
  part(g, RING(0.0055, 0.002, 12), VM.blued, 0, 0.09, 0.0);
  part(g, prof([[0.05, 0.014], [-0.11, 0.014], [-0.11, 0.002], [-0.075, 0.0], [-0.068, -0.03], [-0.01, -0.033], [0.004, -0.012], [0.05, 0.0]], 0.04,
    [[[-0.062, -0.004], [-0.012, -0.004], [-0.016, -0.024], [-0.06, -0.024]]]), VM.poly);
  part(g, prof([[0.048, 0.002], [0.006, 0.0], [0.016, -0.092], [0.026, -0.1], [0.058, -0.096], [0.06, -0.086]], 0.034), VM.poly);
  part(g, B(0.006, 0.02, 0.006), VM.steel, 0, -0.01, -0.03, 0.25);
  // retractable stock
  part(g, B(0.046, 0.04, 0.02), VM.blued, 0, 0.04, 0.035);
  for (const sx of [-1, 1]) part(g, CYL(0.005, 0.22, 6), VM.steel, sx * 0.019, 0.045, 0.14);
  part(g, B(0.05, 0.085, 0.016), VM.rubber, 0, 0.028, 0.255);
  const handle = new THREE.Group(); handle.position.set(-0.026, 0.066, -0.25); g.add(handle);
  part(handle, B(0.014, 0.006, 0.008), VM.steel, -0.007, 0, 0); part(handle, B(0.008, 0.012, 0.012), VM.poly, -0.016, 0, 0);
  const mag = new THREE.Group(); mag.position.set(0, 0.012, -0.135); g.add(mag);
  part(mag, prof(magPts(0.04, 0.17, 0.05), 0.028), VM.blued);
  return { g, muzzle: V(0, 0.042, -0.39), sightY: 0.09, eject: V(0.03, 0.06, -0.08), rig: {
    grip: V(0, -0.045, 0.032), fore: V(0, 0.004, -0.265), reload: 'mag', mag, magDir: V(0, -0.96, -0.28).normalize(), magAt: V(0, -0.1, -0.16),
    handle, handleAt: V(-0.042, 0.066, -0.25), handlePull: V(0, 0, 0.07), carrierBack: 0,
    pose: { rz: 0.45, rx: -0.12, py: 0 }, rail: { y: 0.074, z: -0.1, lift: 0.018 } } };          // (a claw mount: clears the front sight ring)
}

function ak() {
  const g = new THREE.Group();
  part(g, prof([[0.045, 0.008], [0.045, 0.062], [0.035, 0.07], [-0.245, 0.07], [-0.245, 0.008]], 0.05), VM.blued);
  part(g, prof([[0.042, 0.062], [0.042, 0.074], [0.03, 0.08], [-0.23, 0.08], [-0.235, 0.07], [-0.235, 0.062]], 0.046), VM.steel);
  part(g, B(0.03, 0.014, 0.04), VM.blued, 0, 0.077, -0.215);
  part(g, B(0.02, 0.006, 0.05), VM.blued, 0, 0.085, -0.2);
  rearNotch(g, -0.19, 0.094, VM.blued);
  part(g, prof([[-0.25, 0.004], [-0.25, 0.056], [-0.425, 0.052], [-0.435, 0.04], [-0.435, 0.014], [-0.42, 0.002]], 0.058), VM.wood);
  part(g, prof([[-0.255, 0.058], [-0.255, 0.084], [-0.41, 0.082], [-0.418, 0.072], [-0.418, 0.058]], 0.042), VM.wood);
  part(g, CYL(0.009, 0.06), VM.steel, 0, 0.07, -0.445);
  part(g, B(0.028, 0.05, 0.028), VM.blued, 0, 0.058, -0.46);
  part(g, CYL(0.0105, 0.44, 12, 0.0095), VM.blued, 0, 0.042, -0.465);
  part(g, B(0.022, 0.024, 0.03), VM.blued, 0, 0.058, -0.632);
  frontPost(g, -0.632, 0.093, 0.07, VM.blued);
  for (const sx of [-1, 1]) part(g, B(0.003, 0.026, 0.012), VM.blued, sx * 0.0095, 0.081, -0.632);
  part(g, CYL(0.013, 0.05, 10), VM.blued, 0, 0.042, -0.71);
  part(g, prof([[0.042, 0.008], [0.012, 0.008], [0.022, -0.095], [0.03, -0.104], [0.062, -0.1], [0.064, -0.09], [0.05, 0.004]], 0.032), VM.woodDark);
  part(g, prof([[0.012, 0.01], [-0.075, 0.01], [-0.07, -0.028], [-0.004, -0.026], [0.012, -0.006]], 0.01, [[[0.004, 0.0], [-0.066, 0.0], [-0.062, -0.02], [-0.006, -0.018]]]), VM.blued);
  part(g, B(0.006, 0.024, 0.006), VM.steel, 0, -0.008, -0.022, 0.25);
  part(g, prof([[0.045, 0.064], [0.33, 0.034], [0.33, -0.092], [0.31, -0.096], [0.12, -0.035], [0.06, -0.01], [0.045, 0.01]], 0.044), VM.wood);
  part(g, B(0.046, 0.13, 0.008), VM.blued, 0, -0.029, 0.334);
  part(g, B(0.004, 0.012, 0.09), VM.steel, 0.027, 0.038, -0.03);
  const carrier = new THREE.Group(); g.add(carrier);
  part(carrier, B(0.006, 0.016, 0.11), VM.steel, 0.027, 0.056, -0.09);
  part(carrier, new THREE.CylinderGeometry(0.006, 0.006, 0.03, 8).rotateZ(Math.PI / 2), VM.steel, 0.043, 0.056, -0.135);
  const mag = new THREE.Group(); mag.position.set(0, 0.01, -0.152); g.add(mag);
  part(mag, prof(magPts(0.058, 0.21, 0.085), 0.03), VM.bake);
  for (let i = 1; i < 4; i++) part(mag, B(0.031, 0.004, 0.05), VM.bake, 0, -0.05 * i, -0.085 * (0.05 * i / 0.21) ** 2 * 1);
  return { g, muzzle: V(0, 0.042, -0.74), sightY: 0.093, eject: V(0.03, 0.065, -0.09), rig: {
    grip: V(0, -0.045, 0.032), fore: V(0, 0.0, -0.34), reload: 'mag', mag, magDir: V(0, -0.927, -0.375), magAt: V(0, -0.116, -0.19),
    handle: carrier, carrier, carrierBack: 0.06, handleAt: V(0.055, 0.056, -0.135), handlePull: V(0, 0, 0.09),
    pose: { rz: 0.45, rx: -0.1, py: -0.01 }, rail: { y: 0.08, z: -0.1 } } };
}

function lmg() {
  const g = new THREE.Group();
  part(g, prof([[0.06, 0.0], [0.06, 0.082], [-0.22, 0.082], [-0.232, 0.07], [-0.232, 0.0]], 0.07), VM.blued);
  const cover = new THREE.Group(); cover.position.set(0, 0.082, 0.055); g.add(cover);
  part(cover, prof([[0, 0], [0, 0.02], [-0.255, 0.018], [-0.265, 0]], 0.066), VM.poly);
  rearNotch(cover, -0.012, 0.031, VM.blued);
  part(g, CYL(0.025, 0.36, 14), VM.poly, 0, 0.045, -0.41);
  for (let z = -0.25; z > -0.58; z -= 0.045) part(g, RING(0.025, 0.0025, 14), VM.blued, 0, 0.045, z);
  part(g, CYL(0.012, 0.24, 12), VM.blued, 0, 0.045, -0.71);
  part(g, CYL(0.016, 0.05, 10), VM.blued, 0, 0.045, -0.855);
  part(g, B(0.02, 0.05, 0.02), VM.blued, 0, 0.07, -0.8);
  frontPost(g, -0.8, 0.113, 0.095, VM.blued);
  for (const sx of [-1, 1]) part(g, CYL(0.005, 0.3, 6), VM.steel, sx * 0.012, 0.014, -0.7);
  part(g, prof([[0.042, 0.004], [0.012, 0.004], [0.022, -0.095], [0.03, -0.104], [0.062, -0.1], [0.064, -0.09], [0.05, 0.0]], 0.034), VM.poly);
  part(g, prof([[0.012, 0.006], [-0.075, 0.006], [-0.07, -0.03], [-0.004, -0.028], [0.012, -0.008]], 0.01, [[[0.004, -0.004], [-0.066, -0.004], [-0.062, -0.022], [-0.006, -0.02]]]), VM.blued);
  part(g, B(0.006, 0.024, 0.006), VM.steel, 0, -0.012, -0.024, 0.25);
  part(g, prof([[0.06, 0.07], [0.34, 0.05], [0.34, -0.08], [0.32, -0.085], [0.2, -0.03], [0.06, -0.01]], 0.045,
    [[[0.12, 0.04], [0.28, 0.03], [0.28, -0.04], [0.2, -0.01], [0.12, 0.0]]]), VM.poly);
  part(g, B(0.048, 0.13, 0.014), VM.rubber, 0, -0.015, 0.345);
  const handle = new THREE.Group(); handle.position.set(0.04, 0.04, -0.16); g.add(handle);
  part(handle, B(0.012, 0.006, 0.006), VM.steel, 0.006, 0, 0); part(handle, B(0.008, 0.016, 0.014), VM.poly, 0.014, 0, 0);
  const mag = new THREE.Group(); mag.position.set(-0.02, 0.0, -0.1); g.add(mag);
  part(mag, B(0.1, 0.13, 0.13), VM.olive, -0.03, -0.065, 0);
  part(mag, B(0.104, 0.02, 0.134), VM.olive, -0.03, -0.13, 0);
  for (let i = 0; i < 4; i++) part(mag, new THREE.CylinderGeometry(0.0045, 0.0045, 0.03, 6).rotateZ(Math.PI / 2), VM.brass, 0.012, 0.004 - i * 0.001, -0.03 + i * 0.02);
  return { g, muzzle: V(0, 0.045, -0.885), sightY: 0.113, eject: V(0.03, 0.0, -0.05), rig: {
    grip: V(0, -0.045, 0.032), fore: V(0, 0.004, -0.33), reload: 'mag', mag, magDir: V(-0.25, -0.97, 0).normalize(), magAt: V(-0.07, -0.1, -0.1),
    cover, handle, handleAt: V(0.06, 0.04, -0.16), handlePull: V(0, 0, 0.1), carrierBack: 0,
    pose: { rz: 0.35, rx: -0.08, py: -0.02 }, rail: { y: 0.02, z: -0.115 }, opticParent: cover } };       // (rail in the cover's own space)
}

function shotgun() {
  const g = new THREE.Group();
  part(g, prof([[0.045, 0.004], [0.045, 0.068], [0.03, 0.078], [-0.14, 0.078], [-0.152, 0.068], [-0.152, 0.004]], 0.05), VM.blued);
  part(g, B(0.003, 0.022, 0.05), VM.poly, 0.0255, 0.05, -0.06);
  part(g, B(0.02, 0.003, 0.06), VM.poly, 0, 0.0035, -0.06);
  part(g, CYL(0.0135, 0.6, 14), VM.blued, 0, 0.058, -0.45);
  part(g, B(0.008, 0.006, 0.58), VM.blued, 0, 0.0745, -0.45);
  part(g, new THREE.SphereGeometry(0.0035, 8, 6), VM.brass, 0, 0.0795, -0.735);
  part(g, CYL(0.012, 0.52, 12), VM.blued, 0, 0.022, -0.41);
  part(g, CYL(0.013, 0.02, 12), VM.steel, 0, 0.022, -0.68);
  part(g, prof([[0.045, 0.072], [0.34, 0.046], [0.34, -0.088], [0.318, -0.094], [0.13, -0.04], [0.075, -0.04], [0.062, -0.008], [0.045, 0.0]], 0.046), VM.wood);
  part(g, B(0.048, 0.135, 0.02), VM.rubber, 0, -0.021, 0.35);
  part(g, prof([[0.04, 0.006], [-0.032, 0.006], [-0.028, -0.028], [0.036, -0.03], [0.046, -0.004]], 0.012, [[[0.032, -0.002], [-0.024, -0.002], [-0.021, -0.021], [0.03, -0.022]]]), VM.blued);
  part(g, B(0.006, 0.02, 0.006), VM.steel, 0, -0.01, 0.006, 0.25);
  const pump = new THREE.Group(); pump.position.set(0, 0.022, -0.36); g.add(pump);
  part(pump, CYL(0.022, 0.17, 12), VM.wood);
  for (let z = -0.06; z <= 0.061; z += 0.02) part(pump, RING(0.0222, 0.0022, 14), VM.woodDark, 0, 0, z);
  for (const sx of [-1, 1]) part(pump, B(0.004, 0.008, 0.2), VM.steel, sx * 0.017, 0.01, 0.17);
  const shell = new THREE.Group(); g.add(shell); shell.visible = false;
  part(shell, CYL(0.009, 0.06, 10), VM.shell); part(shell, CYL(0.0095, 0.012, 10), VM.brass, 0, 0, 0.032);
  return { g, muzzle: V(0, 0.058, -0.76), sightY: 0.082, eject: V(0.03, 0.05, -0.06), rig: {
    grip: V(0, -0.03, 0.085), fore: V(0, -0.006, -0.36), reload: 'shell', pump, pumpBack: 0.09, shell, port: V(0, -0.006, -0.05), noEject: true,
    pose: { rz: 0.55, rx: 0.12, py: -0.02 }, rail: { y: 0.078, z: -0.07 } } };
}

function sniper() {
  const g = new THREE.Group();
  part(g, CYL(0.018, 0.24, 14), VM.blued, 0, 0.045, -0.06);
  part(g, CYL(0.0135, 0.64, 12, 0.0095), VM.blued, 0, 0.045, -0.5);
  part(g, CYL(0.017, 0.065, 10), VM.blued, 0, 0.045, -0.852);
  for (const z of [-0.84, -0.864]) for (const sx of [-1, 1]) part(g, B(0.004, 0.01, 0.012), VM.poly, sx * 0.016, 0.045, z);
  part(g, prof([[0.37, 0.042], [0.37, -0.1], [0.35, -0.106], [0.19, -0.052], [0.1, -0.046], [0.088, -0.1], [0.046, -0.106], [0.03, -0.012], [-0.41, -0.004], [-0.425, 0.012], [-0.425, 0.03], [0.06, 0.03]], 0.05), VM.olive);
  part(g, B(0.03, 0.025, 0.14), VM.olive, 0, 0.054, 0.22);
  part(g, B(0.05, 0.15, 0.016), VM.rubber, 0, -0.03, 0.378);
  part(g, prof([[0.03, 0.0], [-0.03, 0.0], [-0.026, -0.03], [0.028, -0.03]], 0.012, [[[0.024, -0.004], [-0.024, -0.004], [-0.021, -0.024], [0.022, -0.024]]]), VM.blued);
  // the scope
  part(g, CYL(0.016, 0.24, 16), VM.blued, 0, 0.11, -0.07);
  part(g, CYL(0.018, 0.07, 16, 0.026), VM.blued, 0, 0.11, -0.225);
  part(g, new THREE.CircleGeometry(0.024, 16), VM.scopeGlass, 0, 0.11, -0.2605, 0, Math.PI, 0);
  part(g, CYL(0.021, 0.05, 16, 0.017), VM.blued, 0, 0.11, 0.07);
  part(g, new THREE.CircleGeometry(0.018, 16), VM.scopeGlass, 0, 0.11, 0.0955);
  part(g, new THREE.CylinderGeometry(0.009, 0.009, 0.02, 10), VM.blued, 0, 0.134, -0.07);
  part(g, new THREE.CylinderGeometry(0.009, 0.009, 0.02, 10).rotateZ(Math.PI / 2), VM.blued, 0.024, 0.11, -0.07);
  for (const z of [-0.01, -0.14]) { part(g, B(0.03, 0.04, 0.014), VM.blued, 0, 0.08, z); part(g, RING(0.017, 0.004), VM.blued, 0, 0.11, z); }
  // the bolt: lift the handle, pull it back, push it home, turn it down
  const bolt = new THREE.Group(); bolt.position.set(0, 0.045, 0.0); g.add(bolt);
  part(bolt, CYL(0.009, 0.1, 10), VM.steel, 0, 0, 0.03);
  part(bolt, new THREE.CylinderGeometry(0.004, 0.004, 0.045, 6).rotateZ(Math.PI / 2), VM.steel, 0.028, 0, 0.04);
  const knob = part(bolt, new THREE.SphereGeometry(0.009, 10, 8), VM.blued, 0.052, -0.006, 0.045);
  const mag = new THREE.Group(); mag.position.set(0, 0.026, -0.06); g.add(mag);
  part(mag, B(0.032, 0.05, 0.07), VM.blued, 0, -0.025, 0);
  return { g, muzzle: V(0, 0.045, -0.89), sightY: 0.11, eject: V(0.025, 0.06, 0.0), rig: {
    grip: V(0, -0.05, 0.062), fore: V(0, -0.012, -0.3), reload: 'mag', mag, magDir: V(0, -1, 0), magAt: V(0, -0.03, -0.06),
    bolt, knob, boltBack: 0.09, boltUp: 1.1, noEject: true,
    pose: { rz: 0.4, rx: -0.1, py: -0.01 }, rail: null } };
}

function grenade() {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  part(body, new THREE.SphereGeometry(0.03, 14, 10).scale(1, 1.18, 1), VM.olive, 0, 0, -0.06);
  part(body, RING(0.0302, 0.0018, 18), VM.olive, 0, 0, -0.06, Math.PI / 2);
  for (const r of [0, Math.PI / 2]) part(body, RING(0.0302, 0.0016, 18).scale(1, 1.18, 1), VM.olive, 0, 0, -0.06, 0, r);
  part(body, new THREE.CylinderGeometry(0.011, 0.012, 0.022, 10), VM.steel, 0, 0.042, -0.06);
  part(body, B(0.008, 0.055, 0.012), VM.steel, 0.016, 0.026, -0.06, 0, 0, -0.28);
  const pin = new THREE.Group(); pin.position.set(-0.016, 0.048, -0.06); body.add(pin);
  part(pin, RING(0.011, 0.0016, 14), VM.steel, -0.008, 0, 0, 0, Math.PI / 2);
  return { g, muzzle: V(0, 0, -0.1), sightY: 0.05, eject: null, rig: { grip: V(0.004, -0.034, -0.05), fore: null, reload: null, body, pin, oneHand: true } };
}
function c4() {
  const g = new THREE.Group();
  part(g, B(0.15, 0.05, 0.1), VM.tan, 0, 0.0, -0.06);
  for (const x of [-0.045, 0.045]) part(g, B(0.016, 0.054, 0.104), VM.tape, x, 0, -0.06);
  part(g, B(0.05, 0.03, 0.035), VM.poly, 0.0, 0.035, -0.06);
  part(g, B(0.008, 0.008, 0.008), VM.led, 0.012, 0.052, -0.06);
  for (const [c, x] of [[VM.red, -0.012], [VM.green, -0.004]]) part(g, new THREE.TorusGeometry(0.02, 0.0018, 4, 10, Math.PI), c, x, 0.035, -0.04, 0, Math.PI / 2, 0);
  return { g, muzzle: V(0, 0, -0.12), sightY: 0.05, eject: null, rig: { grip: V(0.03, -0.035, -0.03), fore: null, reload: null, oneHand: true } };
}
function flare() {
  const g = new THREE.Group();
  part(g, CYL(0.018, 0.22, 12), VM.red, 0, 0, -0.07);
  part(g, CYL(0.02, 0.03, 12), VM.poly, 0, 0, -0.195);
  part(g, CYL(0.019, 0.02, 12), VM.yellow, 0, 0, 0.045);
  part(g, B(0.03, 0.01, 0.06), VM.yellow, 0, 0.02, -0.02);
  return { g, muzzle: V(0, 0, -0.22), sightY: 0.05, eject: null, rig: { grip: V(0, -0.02, -0.04), fore: null, reload: null, oneHand: true } };
}
function remote() {
  const g = new THREE.Group();
  part(g, prof([[0.03, 0.0], [0.03, 0.035], [0.022, 0.04], [-0.12, 0.04], [-0.13, 0.03], [-0.13, 0.0]], 0.07), VM.yellow);
  part(g, B(0.05, 0.004, 0.04), VM.green, 0, 0.042, -0.02);
  part(g, CYL(0.012, 0.01, 12), VM.poly, 0, 0.045, -0.085, Math.PI / 2);
  part(g, new THREE.CylinderGeometry(0.009, 0.009, 0.012, 12), VM.led, 0, 0.048, -0.085);
  part(g, new THREE.CylinderGeometry(0.003, 0.004, 0.12, 6), VM.poly, 0.026, 0.09, 0.0);
  part(g, new THREE.SphereGeometry(0.006, 8, 6), VM.poly, 0.026, 0.15, 0.0);
  return { g, muzzle: V(0, 0, -0.14), sightY: 0.05, eject: null, rig: { grip: V(0, -0.02, -0.03), fore: null, reload: null, oneHand: true } };
}
function bucket() {
  const g = new THREE.Group();
  part(g, new THREE.CylinderGeometry(0.14, 0.1, 0.24, 14, 1, true), VM.bucket, -0.05, -0.05, -0.12);
  part(g, new THREE.CircleGeometry(0.1, 14).rotateX(-Math.PI / 2), VM.bucket, -0.05, -0.17, -0.12);
  for (const y of [0.065, -0.02, -0.11]) part(g, new THREE.TorusGeometry(0.14 - (0.065 - y) * 0.17, 0.004, 4, 20), VM.bucket, -0.05, y, -0.12, Math.PI / 2);
  const w = part(g, new THREE.CircleGeometry(0.13, 14).rotateX(-Math.PI / 2), VM.water, -0.05, 0.03, -0.12);
  w.visible = false; g.userData.water = w;
  part(g, new THREE.TorusGeometry(0.14, 0.006, 4, 14, Math.PI), VM.steel, -0.05, 0.07, -0.12, 0, Math.PI / 2, 0);
  return { g, muzzle: V(0, 0, -0.2), sightY: 0.05, eject: null, rig: { grip: V(0.085, 0.04, -0.1), fore: null, reload: null, oneHand: true } };          // a hand on the rim
}
function hammerTool() {
  const g = new THREE.Group();
  part(g, B(0.028, 0.034, 0.34), VM.wood, 0, 0, -0.05);
  part(g, B(0.03, 0.036, 0.07), VM.rubber, 0, 0, 0.07);
  part(g, B(0.04, 0.04, 0.1), VM.steel, 0.02, 0.0, -0.215, 0, Math.PI / 2, 0);
  part(g, CYL(0.022, 0.03, 12), VM.steel, 0.07, 0.0, -0.215, 0, Math.PI / 2, 0);
  for (const sz of [-1, 1]) part(g, B(0.012, 0.03, 0.07), VM.steel, -0.065, 0.0, -0.215 + sz * 0.01, 0, sz * 0.18, 0.5);
  return { g, muzzle: V(0, 0, -0.25), sightY: 0.05, eject: null, rig: { grip: V(0, -0.02, 0.06), fore: null, reload: null, oneHand: true } };
}
function wrench() {
  const g = new THREE.Group();
  part(g, prof([[0.12, -0.012], [0.12, 0.012], [-0.2, 0.01], [-0.2, -0.01]], 0.022), VM.red);
  part(g, B(0.035, 0.022, 0.12), VM.steel, 0, 0, -0.24);
  part(g, B(0.075, 0.022, 0.03), VM.steel, 0, 0, -0.31);
  part(g, B(0.02, 0.022, 0.06), VM.steel, 0.03, 0, -0.345);
  part(g, B(0.02, 0.022, 0.05), VM.steel, -0.026, 0, -0.34);
  part(g, CYL(0.009, 0.03, 10), VM.steel, 0, 0, -0.26, 0, Math.PI / 2, 0);
  return { g, muzzle: V(0, 0, -0.33), sightY: 0.05, eject: null, rig: { grip: V(0, -0.0, 0.04), fore: null, reload: null, oneHand: true } };
}
const BUILD = { pistol, revolver, smg, ak, lmg, shotgun, sniper, grenade, c4, flare, nuke: remote, bucket, hammer: hammerTool, wrench };

// ---------- attachments ----------
function redDot(parent, rail) {
  const y0 = rail.y, z0 = rail.z, c = y0 + 0.026;            // the window's middle = the new sight line
  const g = new THREE.Group(); parent.add(g);
  part(g, B(0.03, 0.008, 0.055), VM.poly, 0, y0 + 0.004, z0);
  // a hood with a round window (seen from behind), 3.5 cm long
  const sh = new THREE.Shape();
  sh.moveTo(-0.019, y0 + 0.006); sh.lineTo(0.019, y0 + 0.006); sh.lineTo(0.019, c + 0.012);
  sh.quadraticCurveTo(0.019, c + 0.021, 0.008, c + 0.021); sh.lineTo(-0.008, c + 0.021);
  sh.quadraticCurveTo(-0.019, c + 0.021, -0.019, c + 0.012); sh.closePath();
  const hole = new THREE.Path(); hole.absarc(0, c, 0.0135, 0, Math.PI * 2, true); sh.holes.push(hole);
  const hood = new THREE.ExtrudeGeometry(sh, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.0015, bevelSize: 0.0015, bevelOffset: -0.0015, bevelSegments: 1, curveSegments: 16 });
  hood.translate(0, 0, z0 - 0.0175);
  part(g, hood, VM.poly);
  part(g, B(0.006, 0.006, 0.01), VM.poly, 0.021, c + 0.004, z0);                         // brightness knob
  part(g, new THREE.CircleGeometry(0.0135, 20), VM.lens, 0, c, z0 - 0.016);
  part(g, new THREE.CircleGeometry(0.0011, 10), VM.dot, 0, c, z0 - 0.0155);
  part(g, new THREE.CircleGeometry(0.0034, 14), VM.glow, 0, c, z0 - 0.0154);
  return c;
}
function scope4(parent, rail) {
  const c = rail.y + 0.032, z0 = rail.z;
  const g = new THREE.Group(); parent.add(g);
  for (const dz of [-0.035, 0.035]) { part(g, B(0.026, c - rail.y, 0.012), VM.blued, 0, (c + rail.y) / 2 - 0.004, z0 + dz); part(g, RING(0.0145, 0.0035), VM.blued, 0, c, z0 + dz); }
  part(g, CYL(0.0135, 0.16, 16), VM.blued, 0, c, z0);
  part(g, CYL(0.0135, 0.04, 16, 0.02), VM.blued, 0, c, z0 - 0.1);
  part(g, new THREE.CircleGeometry(0.019, 16), VM.scopeGlass, 0, c, z0 - 0.1205, 0, Math.PI, 0);
  part(g, CYL(0.018, 0.035, 16, 0.0135), VM.blued, 0, c, z0 + 0.097);
  part(g, new THREE.CylinderGeometry(0.007, 0.007, 0.016, 10), VM.blued, 0, c + 0.018, z0);
  return c;
}

// builds a viewmodel: { g, muzzle, sightY, eject, rig }
export function buildGun(id, att = {}) {
  const m = (BUILD[id] || remote)();
  const R = m.rig;
  if (att.optic && R.rail) {
    const par = R.opticParent || m.g;
    let rail = R.rail;
    if (rail.lift) { part(par, B(0.026, rail.lift, 0.05), VM.blued, 0, rail.y + rail.lift / 2, rail.z); rail = { y: rail.y + rail.lift, z: rail.z }; }
    m.sightY = (att.optic === 'scope4' ? scope4 : redDot)(par, rail) + (par === m.g ? 0 : par.position.y);
  }
  if (att.muzzle === 'suppressor') {
    part(m.g, CYL(0.021, 0.17, 14), VM.poly, m.muzzle.x, m.muzzle.y, m.muzzle.z - 0.085);
    part(m.g, RING(0.021, 0.002, 14), VM.blued, m.muzzle.x, m.muzzle.y, m.muzzle.z - 0.02);
    m.muzzle.z -= 0.17;
  }
  if (att.muzzle === 'comp') {
    part(m.g, CYL(0.016, 0.05, 8), VM.steel, m.muzzle.x, m.muzzle.y, m.muzzle.z - 0.025);
    for (const sx of [-1, 1]) part(m.g, B(0.004, 0.008, 0.03), VM.poly, sx * 0.015, m.muzzle.y + 0.006, m.muzzle.z - 0.025);
    m.muzzle.z -= 0.05;
  }
  if (att.mag === 'extmag' && R.mag) { R.mag.scale.y = 1.4; R.magAt.y = R.mag.position.y + (R.magAt.y - R.mag.position.y) * 1.4; }
  if (att.grip === 'grip' && R.fore) {
    part(m.g, new THREE.CylinderGeometry(0.013, 0.015, 0.075, 10), VM.poly, R.fore.x, R.fore.y - 0.045, R.fore.z);
    R.fore = R.fore.clone(); R.fore.y -= 0.06;
  }
  for (const k of ['slide', 'handle', 'carrier', 'mag', 'pump', 'cover', 'bolt', 'crane', 'cyl', 'hammer', 'pin', 'body']) if (R[k]) rest(R[k]);
  m.g.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false; } });
  return m;
}

// ---------- hands ----------
// an arm: the hand at the group's origin, the sleeve running along +z to the shoulder (scaled to reach)
export function makeArm(left) {
  const a = new THREE.Group(), s = left ? -1 : 1;
  part(a, B(0.068, 0.028, 0.075), VM.glove, 0, 0, 0.0);
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 0.0165 * s;
    part(a, B(0.015, 0.02, 0.03), VM.glove, x, -0.008, -0.047, -0.55);
    part(a, B(0.014, 0.018, 0.022), VM.glove, x, -0.028, -0.06, -1.5);
  }
  part(a, B(0.02, 0.02, 0.05), VM.glove, 0.038 * s, 0.002, -0.02, 0, -0.5 * s, 0);
  part(a, B(0.074, 0.04, 0.04), VM.cuff, 0, 0, 0.05);
  const sleeve = part(a, B(0.082, 0.082, 1).translate(0, 0, 0.5), VM.sleeve, 0, 0, 0.065);
  a.userData.sleeve = sleeve;
  a.traverse(o => { if (o.isMesh) { o.castShadow = false; o.frustumCulled = false; } });
  return a;
}
const mA = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0);
export function setArm(a, hand, shoulder) {
  a.position.copy(hand);
  mA.lookAt(shoulder, hand, UP);                 // +z from the hand towards the shoulder
  a.quaternion.setFromRotationMatrix(mA);
  a.userData.sleeve.scale.z = Math.max(0.05, hand.distanceTo(shoulder) - 0.065);
}
export const SHOULDER_R = new THREE.Vector3(0.2, -0.34, 0.5), SHOULDER_L = new THREE.Vector3(-0.27, -0.36, 0.45);

// ---------- animation ----------
const ease = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
const seg = (k, a, b) => ease((k - a) / (b - a));
const pulse = (t, up, down) => t < 0 ? 0 : t < up ? t / up : t < up + down ? 1 - ease((t - up) / down) : 0;
const OUT = { rx: 0, ry: 0, rz: 0, px: 0, py: 0, pz: 0, eject: 0, dump: false, release: false, hand: new THREE.Vector3(), left: false };
const t1 = new THREE.Vector3(), t2 = new THREE.Vector3(), t3 = new THREE.Vector3();
// the bolt of a bolt-action at u (0..1): up, back, home, down. Returns how far back it is (0..1)
function boltPose(R, u) {
  const up = seg(u, 0, 0.2) * (1 - seg(u, 0.8, 1)), back = seg(u, 0.22, 0.48) * (1 - seg(u, 0.52, 0.78));
  R.bolt.rotation.z = up * R.boltUp; R.bolt.position.z = R.bolt.userData.p0.z + back * R.boltBack;
  return back;
}
const knobAt = (R, out) => out.copy(R.knob.position).applyEuler(R.bolt.rotation).add(R.bolt.position);

// pose the model's moving parts and the left hand. o: { since (s since the last shot), prev (since a frame ago),
// shots, empty (mag empty now), k (reload progress 0..1 or -1), rlEmpty (it was empty when the reload began),
// tilt (0..1, eased reload pose), pumpK (-1 or 0..1), throwK (-1 or 0..1), poke (0..1) }. Returns the gun's own
// offset (rx, ry, rz, px, py, pz) and events: eject (casings to throw now), dump (revolver), release (grenade).
export function poseRig(m, o) {
  const R = m.rig, out = OUT;
  out.rx = out.ry = out.rz = out.px = out.py = out.pz = 0; out.eject = 0; out.dump = false; out.release = false;
  out.left = !!R.fore;
  const hand = out.hand.copy(R.fore || V(-0.12, -0.3, 0.1));
  const cross = tE => o.prev < tE && o.since >= tE;
  for (const k of ['slide', 'handle', 'carrier', 'mag', 'pump', 'bolt']) if (R[k]) { R[k].position.copy(R[k].userData.p0); R[k].rotation.copy(R[k].userData.r0); }
  if (R.mag) R.mag.visible = true;
  // ---- after each shot
  const t = o.since;
  if (R.slide) R.slide.position.z += R.slideBack * (o.empty && R.lockBack && o.k < 0 ? 1 : pulse(t, 0.015, 0.06));
  if (R.carrier && R.carrierBack) R.carrier.position.z += R.carrierBack * pulse(t, 0.012, 0.045);
  if (R.cyl) { R.cyl.rotation.z = Math.PI / 3 * (o.shots - 1 + seg(t, 0, 0.1)); if (R.hammer) R.hammer.rotation.x = -0.7 * (t < 0.04 ? 1 - t / 0.04 : 0); }          // the hammer falls
  if (R.pump && o.pumpK >= 0) {
    const b = Math.sin(Math.min(1, o.pumpK) * Math.PI);
    R.pump.position.z += R.pumpBack * b; hand.z += R.pumpBack * b;
    if (o.pumpPrev < 0.45 && o.pumpK >= 0.45) out.eject = 1;
  }
  if (R.bolt && o.k < 0) {
    const u = (t - 0.3) / 0.7;
    if (u > 0 && u < 1 && o.shots > 0) { boltPose(R, u); knobAt(R, hand); out.rz += 0.12 * Math.sin(u * Math.PI); out.left = true; }
    if (cross(0.3 + 0.7 * 0.48) && o.shots > 0) out.eject = 1;
  }
  // ---- reloading
  const k = o.k;
  if (k >= 0 && R.reload === 'mag') {
    const D = R.magDir, at = R.magAt;
    const off = k < 0.16 ? 0 : k < 0.22 ? 0.05 * seg(k, 0.16, 0.22) : k < 0.42 ? 0.05 + 0.55 * seg(k, 0.22, 0.42) : k < 0.6 ? 0.6 - 0.5 * seg(k, 0.42, 0.6) : k < 0.68 ? 0.1 * (1 - seg(k, 0.6, 0.68)) : 0;
    R.mag.position.addScaledVector(D, off);
    const pull = R.handle && (!R.handleIfEmpty || o.rlEmpty);
    const hAt = R.bolt ? knobAt(R, t3) : R.handleAt ? t3.copy(R.handleAt) : null;
    if (k < 0.16) hand.lerpVectors(R.fore || hand, at, seg(k, 0.03, 0.16));
    else if (k < 0.68) hand.copy(at).addScaledVector(D, off);
    else if ((pull || R.bolt) && hAt) {
      if (R.bolt) {
        const u = seg(k, 0.74, 0.92);
        if (k >= 0.74) boltPose(R, u);
        knobAt(R, t3);
        hand.lerpVectors(at, t3, seg(k, 0.68, 0.74));
        if (k > 0.92) hand.lerpVectors(t3, R.fore, seg(k, 0.92, 1));
      } else {
        const hp = k < 0.76 ? 0 : k < 0.84 ? seg(k, 0.76, 0.84) : 1 - seg(k, 0.84, 0.87);
        if (!R.lockBack) R.handle.position.addScaledVector(R.handlePull, hp);
        if (k < 0.76) hand.lerpVectors(at, hAt, seg(k, 0.68, 0.76));
        else if (k < 0.87) hand.copy(hAt).addScaledVector(R.handlePull, hp);
        else hand.lerpVectors(hAt, R.fore, seg(k, 0.87, 1));
      }
    } else hand.lerpVectors(at, R.fore, seg(k, 0.68, 0.85));
    if (R.cover) R.cover.rotation.x = 1.15 * seg(k, 0.04, 0.14) * (1 - seg(k, 0.68, 0.74));
    // a pistol that ran dry: the slide stays locked back until the hand releases it
    if (R.lockBack && o.rlEmpty) R.slide.position.z = R.slide.userData.p0.z + R.slideBack * (k < 0.84 ? 1 : 1 - seg(k, 0.84, 0.87));
    out.py -= 0.012 * pulse(k - 0.665, 0.01, 0.05);
    out.left = true;
  } else if (k >= 0 && R.reload === 'shell') {
    const below = t1.set(0.0, -0.1, -0.12), port = R.port;
    if (k < 0.3) hand.lerpVectors(R.fore, below, seg(k, 0, 0.3));
    else if (k < 0.65) hand.lerpVectors(below, port, seg(k, 0.3, 0.65));
    else if (k < 0.8) hand.copy(port).add(t2.set(0, 0.008, 0.03 * seg(k, 0.65, 0.8)));
    else hand.lerpVectors(t2.copy(port).add(t3.set(0, 0.008, 0.03)), R.fore, seg(k, 0.8, 1));
    R.shell.visible = k > 0.22 && k < 0.8;
    R.shell.position.copy(hand).add(t2.set(0, 0.014, -0.025));
    out.left = true;
  } else if (k >= 0 && R.reload === 'revolver') {
    const out1 = seg(k, 0.04, 0.16) * (1 - seg(k, 0.8, 0.88));
    R.crane.rotation.z = 1.25 * out1;
    if (o.prevK < 0.24 && k >= 0.24) out.dump = true;
    // the back of the cylinder where it is now
    const back = t3.set(0.012, 0.02, 0.045).applyAxisAngle(t2.set(0, 0, 1), R.crane.rotation.z).add(R.crane.position);
    const front = t1.set(-0.035, 0.028, -0.06), low = t2.set(-0.07, -0.24, 0.1);
    if (k < 0.16) hand.lerpVectors(R.fore, front, seg(k, 0.02, 0.16));
    else if (k < 0.3) hand.copy(front);
    else if (k < 0.45) hand.lerpVectors(front, low, seg(k, 0.3, 0.45));
    else if (k < 0.66) hand.lerpVectors(low, back.clone().add(V(0, 0, 0.04)), seg(k, 0.45, 0.66));
    else if (k < 0.74) hand.copy(back).add(V(0, 0, 0.04 - 0.02 * seg(k, 0.66, 0.74)));
    else if (k < 0.88) hand.lerpVectors(back.clone().add(V(0, 0, 0.02)), front, seg(k, 0.74, 0.86));
    else hand.lerpVectors(front, R.fore, seg(k, 0.88, 1));
    R.loader.visible = k > 0.45 && k < 0.74;
    R.loader.position.copy(hand).add(V(0, 0, -0.035));
    out.left = true;
  }
  if (R.reload === 'shell' && k < 0) R.shell.visible = false;
  if (R.reload === 'revolver' && k < 0) { R.loader.visible = false; R.crane.rotation.z = 0; }
  if (R.cover && k < 0) R.cover.rotation.x = 0;
  // the gun's own tilt while reloading
  if (R.pose && o.tilt > 0) { out.rz += R.pose.rz * o.tilt; out.rx += R.pose.rx * o.tilt; out.py += R.pose.py * o.tilt; }
  // grenade: pull the pin with the left hand, wind up, throw (released at 0.75)
  if (R.pin) {
    const q = o.throwK;
    R.pin.position.copy(R.pin.userData.p0);
    R.body.visible = !(q >= 0.75);
    if (q >= 0) {
      const pinAt = t1.copy(R.pin.userData.p0);
      const away = t2.set(-0.14, -0.04, 0.06);
      if (q < 0.22) hand.lerpVectors(V(-0.12, -0.3, 0.1), pinAt, seg(q, 0, 0.22));
      else { hand.lerpVectors(pinAt, away, seg(q, 0.22, 0.42)); R.pin.position.copy(hand); }
      out.left = q < 0.6;
      const wind = seg(q, 0.3, 0.7) * (1 - seg(q, 0.72, 0.86));
      out.rx += -0.55 * wind + 0.8 * seg(q, 0.72, 0.86) * (1 - seg(q, 0.86, 1));
      out.py += 0.07 * wind; out.pz += 0.14 * wind - 0.22 * seg(q, 0.72, 0.86) * (1 - seg(q, 0.86, 1));
      out.px -= 0.04 * wind;
      if (o.prevThrow < 0.75 && q >= 0.75) out.release = true;
    }
  }
  if (o.poke > 0) { const p = Math.sin(o.poke * Math.PI); out.pz -= 0.09 * p; out.rx += 0.25 * p; }
  return out;
}
