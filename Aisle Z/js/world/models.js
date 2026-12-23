// Real models (design 27.1). One file per shop section, models/<section>.glb, loaded only when a shop has one of its
// items, plus models/fixtures.glb and fixtures2.glb for the furniture. If a file is missing the game keeps the simple shapes.
// The files are plain glTF 2.0 made by .blender/lib.py, so a small reader is enough (no GLTFLoader):
//   items     uv = place in the item's label cell (packart.js), colour = (ambient light, roughness, metal)
//   fixtures  each part names its material: a key of mats() in build.js; uv in metres
import * as THREE from 'three';
import { ITEMS } from '../data/items.js';
import { MODELS, MODEL_SECTIONS } from '../data/models.js';
import { VERSION } from '../config.js';
import { SET } from '../core/settings.js';
import { PACKS, drawPack, packGrid } from './packart.js';

// ---------- reading .glb ----------
const TYPES = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const NORM = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
// -> Map(node name -> [{ mat, pos, nor, uv, surf, index }]), v already turned to run upwards. zombies.glb also has .clips,
// its movements: [{ kind, name, n: moments, len: s, loop, stride: m, rot: n x 13 quaternions, pos: n x the hips }]
export function parseGlb(buf) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('not a glb file');
  let js = null, bin = 0;
  for (let p = 12; p < dv.getUint32(8, true);) {
    const len = dv.getUint32(p, true), type = dv.getUint32(p + 4, true);
    if (type === 0x4e4f534a) js = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, p + 8, len)));
    else if (type === 0x004e4942) bin = p + 8;
    p += 8 + len;
  }
  const read = i => {
    const a = js.accessors[i], v = js.bufferViews[a.bufferView], T = TYPES[a.componentType], n = SIZE[a.type];
    const step = v.byteStride ? v.byteStride / T.BYTES_PER_ELEMENT : n;
    const src = new T(buf, bin + (v.byteOffset || 0) + (a.byteOffset || 0), (a.count - 1) * step + n);
    const k = a.normalized ? 1 / NORM[a.componentType] : 1;
    const out = a.type === 'SCALAR' ? new Uint16Array(a.count) : new Float32Array(a.count * n);
    for (let e = 0; e < a.count; e++) for (let c = 0; c < n; c++) out[e * n + c] = src[e * step + c] * k;
    return out;
  };
  const nodes = new Map();
  for (const nd of js.nodes) {
    nodes.set(nd.name, js.meshes[nd.mesh].primitives.map(p => {
      const uv = read(p.attributes.TEXCOORD_0);
      for (let i = 1; i < uv.length; i += 2) uv[i] = 1 - uv[i];
      return { mat: p.material === undefined ? '' : js.materials[p.material].name, pos: read(p.attributes.POSITION), nor: read(p.attributes.NORMAL), uv,
        surf: p.attributes.COLOR_0 === undefined ? null : read(p.attributes.COLOR_0), index: read(p.indices) };
    }));
  }
  nodes.clips = (js.extras?.clips || []).map(c => ({ ...c, rot: read(c.rot), pos: read(c.pos) }));
  return nodes;
}
function toGeometry(p) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(p.nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(p.uv, 2));
  if (p.surf) g.setAttribute('aSurf', new THREE.BufferAttribute(p.surf, 4));
  g.setIndex(new THREE.BufferAttribute(p.index, 1));
  g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}

// tests replace this with a reader from the disk
export const SOURCE = {
  async read(name) {
    const r = await fetch(new URL('../../models/' + name + '.glb', import.meta.url).href + '?v=' + VERSION);
    if (!r.ok) throw new Error('models/' + name + '.glb: HTTP ' + r.status);
    return r.arrayBuffer();
  },
};

// ---------- furniture ----------
const fixtures = new Map();             // node -> [{ mat, geo }] (not indexed, ready to be merged with boxes)
// two files; if one is missing or broken, only its own furniture keeps the simple shapes
export async function loadFixtures() {
  await Promise.all(['fixtures', 'fixtures2'].map(async file => {
    try {
      const got = [...parseGlb(await SOURCE.read(file))].map(([name, prims]) =>
        [name, prims.map(p => { const g = toGeometry(p), geo = g.toNonIndexed(); g.dispose(); return { mat: p.mat, geo }; })]);
      for (const [name, parts] of got) fixtures.set(name, parts);
    } catch (e) { console.warn('[models] ' + file + ' not loaded, using simple shapes', e); }
  }));
  return fixtures.size > 0;
}
// the zombies with their movements; null = the file is missing, then they are plain blocks
export const loadZombies = async () => { try { return parseGlb(await SOURCE.read('zombies')); } catch (e) { console.warn('[models] zombies not loaded, using simple shapes', e); return null; } };
export const fixtureParts = name => fixtures.get(name) || null;

// ---------- items ----------
const geos = new Map();                 // section/node name -> geometry
const sections = new Map();             // section -> { state: 'loading' | 'ready' | 'failed', mat, tex, cells: Map(id -> [u, v, du, dv]) }
const packed = sec => ITEMS.filter(it => it.section === sec && MODELS[it.id] && PACKS[it.id]);

// a material for all items of one section: label texture by instance cell, light, roughness and metal by vertex
function sectionMaterial(sec, tex) {
  const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 1, metalness: 1, envMapIntensity: 0.6 });
  m.name = 'models-' + sec;
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aCell;\nattribute vec4 aSurf;\nvarying vec3 vSurf;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n  vSurf = aSurf.rgb;\n#ifdef USE_MAP\n  vMapUv = uv * aCell.zw + aCell.xy;\n#endif');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSurf;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n  diffuseColor.rgb *= vSurf.r;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor *= vSurf.g;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor *= vSurf.b;');
  };
  m.customProgramCacheKey = () => 'models';
  return m;
}
const QUALITY = { low: 0.5, medium: 0.75, high: 1 };
function drawLabels(sec, lang) {
  const list = packed(sec), g = packGrid(sec, list.length), { cols, rows } = g, q = QUALITY[SET.preset] || 0.75;
  const w = g.w * q, h = g.h * q;
  const cv = document.createElement('canvas'); cv.width = w * cols; cv.height = h * rows;
  const ctx = cv.getContext('2d'), cells = new Map();
  list.forEach((it, k) => {
    const cx = k % cols, cy = Math.floor(k / cols);
    drawPack(ctx, it.id, cx * w, cy * h, w, h, lang);
    cells.set(it.id, [cx / cols, 1 - (cy + 1) / rows, 1 / cols, 1 / rows]);
  });
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return { tex, cells };
}
// loads the sections this shop needs; done() is called when some arrived (rebuild the stock then): files that come in
// quick succession share one call
let soon = 0;
export const loadSections = (L, lang, done) => loadItems(L.slots.map(s => s.it), lang, done);
// the same for a list of item numbers (what the team owns may come from an earlier shop)
export function loadItems(list, lang, done) {
  const want = new Set(list.map(i => ITEMS[i].section));
  return Promise.all(MODEL_SECTIONS.filter(s => want.has(s) && !sections.has(s)).map(async sec => {
    const rec = { state: 'loading', mat: null, tex: null, cells: null };
    sections.set(sec, rec);
    try {
      const nodes = parseGlb(await SOURCE.read(sec));
      const { tex, cells } = drawLabels(sec, lang());
      for (const [name, prims] of nodes) geos.set(sec + '/' + name, toGeometry(prims[0]));
      Object.assign(rec, { state: 'ready', tex, cells, mat: sectionMaterial(sec, tex) });
    } catch (e) { rec.state = 'failed'; console.warn('[models] section ' + sec + ' not loaded, using simple shapes', e); return; }
    if (done) { clearTimeout(soon); soon = setTimeout(done, 150); }
  }));
}
// another language or texture quality: draw the labels again
export function redrawLabels(lang) {
  for (const [sec, r] of sections) {
    if (r.state !== 'ready') continue;
    const old = r.tex;
    r.tex = drawLabels(sec, lang).tex;
    r.mat.map = r.tex; r.mat.needsUpdate = true;
    old.dispose();
  }
}
// kind: 'full' (in hands, on the floor) | 'shelf' | 'open' (after its reaction). null = no model, use the simple shape
export function modelLook(it, kind) {
  const r = MODELS[it.id] && sections.get(it.section);
  if (!r || r.state !== 'ready') return null;
  const name = it.section + '/' + (MODELS[it.id].m || it.id) + (kind === 'full' ? '' : '.' + kind), geo = geos.get(name), cell = r.cells.get(it.id);
  return geo && cell ? { key: name, geo, mat: r.mat, cell } : null;
}
export function modelPart(it, part) {       // small extra parts, like one loose chip
  const r = sections.get(it.section), geo = geos.get(it.section + '/' + (MODELS[it.id]?.m || it.id) + '.' + part);
  return r?.state === 'ready' && geo ? { geo, mat: r.mat, cell: r.cells.get(it.id) } : null;
}
// the shape for the yellow outline of something you can look into (broken bottle, burst bag): without its darker
// inner faces, which would fill the opening with yellow
const shells = new Map();
export function outerShell(key, geo) {
  if (!shells.has(key)) {
    const g = geo.clone(), s = geo.attributes.aSurf, ix = geo.index.array, keep = [];
    for (let i = 0; i < ix.length; i += 3) if (s.getX(ix[i]) > 0.83) keep.push(ix[i], ix[i + 1], ix[i + 2]);
    g.setIndex(keep); shells.set(key, g);
  }
  return shells.get(key);
}
// the colour of what spills or bursts out of an item
export const packMess = it => PACKS[it.id]?.mess || packColors(it)[3];
export const packDry = it => !!PACKS[it.id]?.dry;      // empty glass (a jar, a dish): breaks without a puddle
// two colours of an item's package (display boxes, crumbs without a model)
export const packColors = it => PACKS[it.id]?.col || ['#c19a66', '#c19a66', '#e0b050', '#c08a30'];
