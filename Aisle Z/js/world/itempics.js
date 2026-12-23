// Small pictures of items for the hands, the backpack bar and the backpack screen: the real model, drawn once with the
// game's own renderer into a corner of the canvas and copied out, one per frame, before the frame itself is drawn.
// Each is drawn on black and on white: the difference gives the transparency.
import * as THREE from 'three';
import { ITEMS } from '../data/items.js';
import { getLang } from '../core/i18n.js';
import { itemLook } from './stockview.js';

const SIZE = 192;
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);

// how an item is turned for its picture, and the square it fills: label to the front, a little of the side and the
// top; long things lie across the corner. ext = size [w, h, d], min/max = box of the model -> { q, x, y, r, z }
export function picturePose(min, max, sc) {
  const w = (max.x - min.x) * sc[0], h = (max.y - min.y) * sc[1], d = (max.z - min.z) * sc[2], m = Math.max(w, h, d);
  _q.setFromAxisAngle(X, 0.32);
  if (h === m && h > 2.6 * Math.max(w, d)) _q.multiply(_q2.setFromAxisAngle(Z, -0.75));
  else if (w === m && w > 2.6 * Math.max(h, d)) _q.multiply(_q2.setFromAxisAngle(Z, 0.75));
  else if (d === m && d > 2.6 * Math.max(w, h)) _q.multiply(_q2.setFromAxisAngle(Z, 0.75)).multiply(_q2.setFromAxisAngle(Y, Math.PI / 2 - 0.3));
  _q.multiply(_q2.setFromAxisAngle(Y, d === m && d > 2.6 * Math.max(w, h) ? 0 : -0.5));
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z = 0;
  for (let c = 0; c < 8; c++) {
    _v.set((c & 1 ? max.x : min.x) * sc[0], (c & 2 ? max.y : min.y) * sc[1], (c & 4 ? max.z : min.z) * sc[2]).applyQuaternion(_q);
    x0 = Math.min(x0, _v.x); x1 = Math.max(x1, _v.x); y0 = Math.min(y0, _v.y); y1 = Math.max(y1, _v.y); z = Math.max(z, Math.abs(_v.z));
  }
  return { q: _q.clone(), x: (x0 + x1) / 2, y: (y0 + y1) / 2, r: Math.max(x1 - x0, y1 - y0) / 2 * 1.06, z };
}
// colour and transparency from the same picture on black (b) and on white (w), RGBA bytes; the result goes into b
export function cutOut(b, w) {
  for (let i = 0; i < b.length; i += 4) {
    const a = 255 - Math.max(0, Math.min(255, Math.round((w[i] - b[i] + w[i + 1] - b[i + 1] + w[i + 2] - b[i + 2]) / 3)));
    if (a > 0) for (let c = 0; c < 3; c++) b[i + c] = Math.min(255, b[i + c] * 255 / a);
    b[i + 3] = a;
  }
  return b;
}

export class ItemPics {
  constructor(renderer, mats, env, onReady) {
    this.r = renderer; this.mats = mats; this.onReady = onReady;
    this.scene = new THREE.Scene();
    this.scene.environment = env;
    // the same kinds of lights as the hands' scene (viewmodel.js), so no new shaders are made
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x9a917f, 1.6));
    const d = new THREE.DirectionalLight(0xffffff, 1.4); d.position.set(0.5, 1, 0.8); this.scene.add(d);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 20);
    this.done = new Map();           // key -> data URL, '' = could not be drawn
    this.queue = new Map();          // key -> [item index, st]
  }
  key(i, st) { return getLang() + '|' + i + '|' + (st ? 1 : 0) + '|' + itemLook(ITEMS[i], st ? 'open' : 'full', this.mats).key; }
  // the picture's address, or '' while it is not drawn yet (onReady tells when to ask again)
  get(i, st) {
    const k = this.key(i, st), url = this.done.get(k);
    if (url === undefined && !this.queue.has(k)) this.queue.set(k, [i, st]);
    return url || '';
  }
  // call before the frame is drawn: draws at most one waiting picture
  work() {
    const next = this.queue.entries().next();
    if (next.done) return;
    const [k, [i, st]] = next.value;
    this.queue.delete(k);
    let url = '';
    try { url = this.shoot(i, st); } catch (e) { console.warn('[itempics]', ITEMS[i].id, e); }
    this.done.set(k, url);
    this.onReady?.();
  }
  shoot(i, st) {
    const look = itemLook(ITEMS[i], st ? 'open' : 'full', this.mats), r = this.r, cv = r.domElement;
    const px = Math.min(SIZE, cv.width, cv.height);
    if (px < 16) return '';
    const geo = look.geo.clone();
    geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(Float32Array.from(look.cell), 4));
    if (!geo.boundingBox) geo.computeBoundingBox();
    const pose = picturePose(geo.boundingBox.min, geo.boundingBox.max, look.sc);
    const mesh = new THREE.InstancedMesh(geo, look.mat, 1);
    mesh.frustumCulled = false; mesh.receiveShadow = true;
    mesh.setMatrixAt(0, new THREE.Matrix4().compose(_v.set(0, 0, 0), pose.q, new THREE.Vector3().fromArray(look.sc)));
    const c = this.cam;
    c.left = c.bottom = -pose.r; c.right = c.top = pose.r; c.far = pose.z * 2 + 2; c.position.set(pose.x, pose.y, pose.z + 1);
    c.updateProjectionMatrix();
    this.scene.add(mesh);
    const view = r.getViewport(new THREE.Vector4()), color = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha(), s = px / r.getPixelRatio();
    const shot = hex => {
      const out = document.createElement('canvas'); out.width = out.height = px;
      const ctx = out.getContext('2d', { willReadFrequently: true });
      r.setClearColor(hex, 1); r.clear(); r.render(this.scene, c);
      ctx.drawImage(cv, 0, cv.height - px, px, px, 0, 0, px, px);
      return { out, ctx, data: ctx.getImageData(0, 0, px, px) };
    };
    try {
      r.setViewport(0, 0, s, s); r.setScissor(0, 0, s, s); r.setScissorTest(true);
      const b = shot(0x000000), w = shot(0xffffff);
      cutOut(b.data.data, w.data.data);
      b.ctx.putImageData(b.data, 0, 0);
      return b.out.toDataURL('image/png');
    } finally {
      r.setScissorTest(false); r.setViewport(view); r.setClearColor(color, alpha);
      this.scene.remove(mesh); mesh.dispose(); geo.dispose();
    }
  }
}
