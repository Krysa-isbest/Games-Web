// Blasting wire. Everything a wire can touch is a node: a charge, a plunger box, a splitter, a loose end or a
// splice (two wires twisted together). A wire runs between two nodes along the path it was laid (points on the
// floor), and is drawn as a thin cloth-red tube. While you lay one it unrolls behind you from the coil in your
// hand; a short sagging tail runs from the last point on the floor up to your hand.
import * as THREE from 'three';

const MAX = { charge: 2, det: 2, splitter: 3, end: 2, splice: 2 };   // a loose end takes one more wire and becomes a splice
const R = 0.0075;

// the track (z 8.3 .. -12.3, rails and sleepers): a wire crossing it lies over the rail heads, ramping down to
// the floor on either side, instead of going through the steel
function trackLift(x, z) {
  if (z > 8.3 || z < -12.3) return 0;
  const ax = Math.abs(x);
  return ax < 0.62 ? 0.19 : ax < 0.85 ? 0.19 * (0.85 - ax) / 0.23 : 0;
}
function tube(pts, r = R, sides = 5) {
  const pos = [], idx = [];
  const n = pts.length;
  if (n < 2) return new THREE.BufferGeometry();
  const t = new THREE.Vector3(), s = new THREE.Vector3(), u = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3(1, 0, 0);
  for (let i = 0; i < n; i++) {
    t.subVectors(pts[Math.min(i + 1, n - 1)], pts[Math.max(i - 1, 0)]);
    if (t.lengthSq() < 1e-10) t.set(0, 0, 1);
    t.normalize();
    s.crossVectors(Math.abs(t.y) > 0.9 ? side : up, t).normalize();
    u.crossVectors(t, s).normalize();
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      pos.push(pts[i].x + (s.x * Math.cos(a) + u.x * Math.sin(a)) * r, pts[i].y + (s.y * Math.cos(a) + u.y * Math.sin(a)) * r, pts[i].z + (s.z * Math.cos(a) + u.z * Math.sin(a)) * r);
    }
  }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) {
    const a = i * sides + k, b = i * sides + (k + 1) % sides, c = a + sides, d = b + sides;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function pathLength(pts) { let L = 0; for (let i = 1; i < pts.length; i++) L += pts[i].distanceTo(pts[i - 1]); return L; }

export class Wires {
  constructor(scene, A, floorY) {
    this.scene = scene; this.A = A; this.floorY = floorY;
    this.nodes = new Map();
    this.wires = [];
    this.nextId = 1;
    this.mat = new THREE.MeshStandardMaterial({ color: 0x7a2e22, roughness: 0.8 });
    this.brass = new THREE.MeshStandardMaterial({ color: 0xc9a24a, roughness: 0.35, metalness: 0.9 });
    this.lay = null;              // { wire, coil, last }
    this.tail = new THREE.Mesh(new THREE.BufferGeometry(), this.mat);
    this.tail.frustumCulled = false;
    scene.add(this.tail);
    this.onCut = null;
    // the circuit you look at: live (it reaches a plunger box) glows warm, dead (it does not) shows cold
    this.liveMat = new THREE.MeshStandardMaterial({ color: 0xb5462c, roughness: 0.6, emissive: 0xff7a2e, emissiveIntensity: 0.4 });
    this.deadMat = new THREE.MeshStandardMaterial({ color: 0x5e5552, roughness: 0.8, emissive: 0x3a5272, emissiveIntensity: 0.35 });
    this.lit = new Set();
    // the ghost line from the last laid point to the terminal you aim at: green if the coil reaches, red if not
    this.ghostOk = new THREE.MeshBasicMaterial({ color: 0x8fe39a, transparent: true, opacity: 0.6, depthWrite: false });
    this.ghostNo = new THREE.MeshBasicMaterial({ color: 0xff6a50, transparent: true, opacity: 0.6, depthWrite: false });
    this.ghost = new THREE.Mesh(new THREE.BufferGeometry(), this.ghostOk);
    this.ghost.frustumCulled = false; this.ghost.visible = false; this.ghost.renderOrder = 4;
    scene.add(this.ghost);
    this.ghostKey = '';
  }

  // ---- the circuit ----
  // every wire and node joined to node id (through anything: the whole circuit as you see it)
  component(id) {
    const nodes = new Set([id]), wires = new Set(), q = [id];
    while (q.length) {
      const n = q.shift();
      for (const w of this.wires) {
        if (w.a !== n && w.b !== n) continue;
        wires.add(w);
        const o = w.a === n ? w.b : w.a;
        if (o != null && !nodes.has(o)) { nodes.add(o); q.push(o); }
      }
    }
    return { nodes, wires };
  }
  // the way the current runs from a plunger box to each charge it fires (the same walk as network()):
  // [{ node, pts: floor path from the box to the charge, len }], nearest charge first
  paths(det) {
    const from = new Map([[det.id, null]]), q = [det.id], out = [];
    while (q.length) {
      const id = q.shift();
      for (const w of this.wires) {
        if (w.b == null) continue;
        const other = w.a === id ? w.b : w.b === id ? w.a : null;
        if (other == null || from.has(other)) continue;
        from.set(other, { prev: id, w });
        const n = this.nodes.get(other);
        if (!n) continue;
        if (n.kind === 'charge') {
          const pts = [];
          for (let at = other; from.get(at); at = from.get(at).prev) {
            const { prev, w: ww } = from.get(at);
            const seg = ww.a === prev ? ww.pts : [...ww.pts].reverse();     // from prev toward at
            pts.unshift(...(pts.length ? seg.slice(0, -1) : seg));
          }
          out.push({ node: n, pts, len: pathLength(pts) });
        }
        if (n.kind !== 'end' && n.kind !== 'det') q.push(other);
      }
    }
    return out.sort((a, b) => a.len - b.len);
  }
  // light up a set of wires (null: none); live = it reaches a plunger box
  glow(set, live, t = 0) {
    this.liveMat.emissiveIntensity = 0.32 + 0.22 * Math.sin(t * 5);
    for (const w of this.wires) {
      if (!w.mesh) continue;
      const m = set && set.has(w) ? (live ? this.liveMat : this.deadMat) : this.mat;
      if (w.mesh.material !== m) w.mesh.material = m;
    }
  }
  // the ghost line: pts (null hides it), ok = the coil reaches
  preview(pts, ok) {
    if (!pts) { this.ghost.visible = false; this.ghostKey = ''; return; }
    const key = pts.map(p => p.x.toFixed(2) + p.z.toFixed(2)).join() + ok;
    this.ghost.visible = true;
    this.ghost.material = ok ? this.ghostOk : this.ghostNo;
    if (key === this.ghostKey) return;
    this.ghostKey = key;
    // dashes 12 cm long with 8 cm gaps along the line
    const dashes = [];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], L = a.distanceTo(b);
      for (let s = 0; s < L; s += 0.2) {
        const d = [a.clone().lerp(b, s / L), a.clone().lerp(b, Math.min(1, (s + 0.12) / L))];
        for (const p of d) { const f = this.floorY(p.x, p.z) + trackLift(p.x, p.z); if (p.y < f + 0.3) p.y = Math.max(p.y, f + R * 1.4 + 0.012); }
        dashes.push(d);
      }
    }
    const pos = [], idx = [];
    for (const [a, b] of dashes) {
      const g = tube([a, b], R * 1.4, 4), base = pos.length / 3;
      pos.push(...g.attributes.position.array);
      for (const k of g.index.array) idx.push(k + base);
      g.dispose();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    this.ghost.geometry.dispose();
    this.ghost.geometry = geo;
  }

  // ---- nodes ----
  addNode(kind, at, foot, ref = null, id = null) {
    const n = { id: id ?? this.nextId++, kind, at: at.clone(), foot: foot.clone(), ref, obj: null };
    this.nextId = Math.max(this.nextId, n.id + 1);
    this.nodes.set(n.id, n);
    if (kind === 'end' || kind === 'splice') this.dress(n);
    return n;
  }
  degree(n) { let d = 0; for (const w of this.wires) { if (w.a === n.id) d++; if (w.b === n.id) d++; } return d; }
  free(n) { return this.degree(n) < MAX[n.kind]; }
  wiresOf(n) { return this.wires.filter(w => w.a === n.id || w.b === n.id); }

  // the look of loose ends and splices
  dress(n) {
    if (n.obj) { this.scene.remove(n.obj); n.obj = null; }
    if (n.kind === 'end') {
      const o = this.A.clone('wire_clip') || new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.012, 0.08), this.brass);
      o.position.copy(n.foot);
      o.position.y -= 0.006;
      const w = this.wiresOf(n)[0];
      if (w && w.pts.length > 1) {
        const p = w.a === n.id ? w.pts : [...w.pts].reverse();     // from the end into the wire
        const d = new THREE.Vector3().subVectors(p[0], p[Math.min(2, p.length - 1)]);
        o.rotation.y = Math.atan2(-d.x, -d.z);
      }
      n.obj = o;
    } else if (n.kind === 'splice') {
      const o = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.05, 8), this.brass);
      o.rotation.z = Math.PI / 2;
      o.position.copy(n.foot); o.position.y += 0.005;
      const w = this.wiresOf(n)[0];
      if (w) { const p = w.a === n.id ? w.pts : [...w.pts].reverse(); const d = new THREE.Vector3().subVectors(p[Math.min(2, p.length - 1)], p[0]); o.rotation.set(0, Math.atan2(d.x, d.z) + Math.PI / 2, Math.PI / 2, 'YXZ'); }
      n.obj = o;
    }
    if (n.obj) { n.obj.userData.node = n; this.scene.add(n.obj); }
  }

  // a node is going away (picked up or blown up): its wires end there as loose ends
  removeNode(n) {
    for (const w of this.wiresOf(n)) {
      const e = this.addNode('end', n.foot, n.foot);
      if (w.a === n.id) { w.a = e.id; w.pts[0] = n.foot.clone(); } else { w.b = e.id; w.pts[w.pts.length - 1] = n.foot.clone(); }
      this.draw(w);
      this.dress(e);
      this.rescue(e);
    }
    if (n.obj && (n.kind === 'end' || n.kind === 'splice')) this.scene.remove(n.obj);
    this.nodes.delete(n.id);
  }

  // ---- wires ----
  draw(w) {
    if (w.mesh) { w.mesh.geometry.dispose(); this.scene.remove(w.mesh); }
    w.mesh = new THREE.Mesh(tube(this.hug(w.pts)), this.mat);
    w.mesh.castShadow = false; w.mesh.receiveShadow = true;
    w.mesh.userData.wire = w;
    this.scene.add(w.mesh);
  }
  // the drawn wire lies ON the floor: the laid points are ~0.35 m apart, and a straight piece between them cut
  // through every bump of the rock, so it is resampled every 10 cm and each sample kept just above the floor
  hug(pts) {
    if (pts.length < 2) return pts;
    const out = [pts[0]], lift = R + 0.012;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], L = a.distanceTo(b), n = Math.max(1, Math.ceil(L / 0.1));
      for (let k = 1; k <= n; k++) {
        const p = a.clone().lerp(b, k / n);
        const end = (i === 1 && k === 0) || (i === pts.length - 1 && k === n);
        // only where the wire is near the floor (not the climb up to a box or charge in the wall)
        const f = this.floorY(p.x, p.z) + trackLift(p.x, p.z);
        if (!end && p.y < f + 0.3) p.y = Math.max(p.y, f + lift);
        out.push(p);
      }
    }
    return out;
  }
  length(w) { return pathLength(w.pts); }

  // start laying from a node with a coil item ({ m: metres })
  start(node, coil) {
    if (!this.free(node)) return false;
    if (node.kind === 'end') { node.kind = 'splice'; this.dress(node); }
    const w = { id: this.nextId++, a: node.id, b: null, pts: [node.at.clone(), node.foot.clone()], mesh: null };
    coil.m = Math.max(0, coil.m - node.at.distanceTo(node.foot));
    this.wires.push(w);
    this.lay = { wire: w, coil };
    this.draw(w);
    return true;
  }

  // called every frame while laying: feet = where the wire touches the floor now, hand = the coil in the hand
  update(feet, hand) {
    const L = this.lay;
    if (!L) { this.tail.visible = false; return null; }
    const w = L.wire, last = w.pts[w.pts.length - 1];
    let ev = null;
    const d = Math.hypot(feet.x - last.x, feet.z - last.z);
    if (d > 0.35) {
      let p = feet.clone();
      let len = p.distanceTo(last);
      if (len >= L.coil.m) {
        // the coil runs out here
        p = last.clone().lerp(p, L.coil.m / len);
        p.y = this.floorY(p.x, p.z);
        len = L.coil.m;
      }
      w.pts.push(p);
      L.coil.m = Math.max(0, L.coil.m - len);
      this.draw(w);
      ev = 'tick';
      if (L.coil.m <= 0.001) { L.coil.m = 0; this.end(p); return 'empty'; }
    }
    // the tail: a sagging curve from the floor up to the hand
    const pts = [], a = w.pts[w.pts.length - 1];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const p = new THREE.Vector3().lerpVectors(a, hand, t);
      p.y -= Math.sin(t * Math.PI) * 0.18 * Math.min(1, a.distanceTo(hand));
      if (i > 0 && i < 8) p.y = Math.max(p.y, this.floorY(p.x, p.z) + trackLift(p.x, p.z) + R + 0.012);
      pts.push(p);
    }
    this.tail.geometry.dispose();
    this.tail.geometry = tube(pts);
    this.tail.visible = true;
    return ev;
  }

  // connect the wire being laid to a node. Returns 'chain' when laying goes on from it (a charge or a splitter)
  connect(node) {
    const L = this.lay;
    if (!L || node.id === L.wire.a || !this.free(node)) return null;
    const w = L.wire, last = w.pts[w.pts.length - 1];
    const need = last.distanceTo(node.foot) + node.foot.distanceTo(node.at);
    if (need > L.coil.m + 0.6) return 'short';
    L.coil.m = Math.max(0, L.coil.m - need);
    w.pts.push(node.foot.clone(), node.at.clone());
    if (node.kind === 'end') { node.kind = 'splice'; }
    w.b = node.id;
    this.draw(w);
    if (node.kind === 'splice' || node.kind === 'end') this.dress(node);
    this.lay = null;
    this.tail.visible = false;
    if ((node.kind === 'charge' || node.kind === 'splitter') && L.coil.m > 0.5 && this.free(node)) { this.start(node, L.coil); return 'chain'; }
    return 'done';
  }

  // stop laying: the wire ends at p (a loose end on the floor)
  end(p) {
    const L = this.lay;
    if (!L) return null;
    const w = L.wire;
    if (w.pts[w.pts.length - 1].distanceTo(p) > 0.05) w.pts.push(p.clone());
    const e = this.addNode('end', p, p);
    w.b = e.id;
    this.lay = null;
    this.tail.visible = false;
    // a wire that went nowhere is simply reeled back
    if (this.length(w) < 0.3) { L.coil.m += this.length(w); this.drop(w); return null; }
    this.draw(w);
    this.dress(e);
    this.rescue(e);
    return e;
  }

  // a loose end or splice somewhere it cannot be reached (on the rails, sunk in the floor) is moved to where
  // the game's settle() says it can be; its wires run on to the new spot
  rescue(n) {
    if (!this.settle || (n.kind !== 'end' && n.kind !== 'splice')) return;
    const s = this.settle(n.foot.clone());
    if (s.distanceTo(n.foot) < 0.01) return;
    for (const w of this.wiresOf(n)) {
      if (w.a === n.id) w.pts.unshift(s.clone()); else w.pts.push(s.clone());
      this.draw(w);
    }
    n.foot.copy(s); n.at.copy(s);
    this.dress(n);
  }

  drop(w) {
    if (w.mesh) { this.scene.remove(w.mesh); w.mesh.geometry.dispose(); }
    this.wires = this.wires.filter(x => x !== w);
    for (const id of [w.a, w.b]) {
      const n = this.nodes.get(id);
      if (!n) continue;
      const d = this.degree(n);
      if (n.kind === 'end' && d === 0) { if (n.obj) this.scene.remove(n.obj); this.nodes.delete(n.id); }
      else if (n.kind === 'splice') {
        if (d === 0) { if (n.obj) this.scene.remove(n.obj); this.nodes.delete(n.id); }
        else if (d === 1) { n.kind = 'end'; this.dress(n); }
      }
    }
  }

  // reel a whole wire back in: returns the metres won back
  reel(w) {
    if (this.lay && this.lay.wire === w) return 0;
    const m = this.length(w);
    this.drop(w);
    return m;
  }

  // a blast at c with radius r cuts every wire passing near: the pieces outside stay, with loose ends
  cut(c, r) {
    let cuts = 0;
    for (const w of [...this.wires]) {
      if (this.lay && this.lay.wire === w) continue;
      const hit = w.pts.map(p => p.distanceTo(c) < r);
      if (!hit.some(Boolean)) continue;
      cuts++;
      // runs of points that survive
      const runs = [];
      let cur = null;
      w.pts.forEach((p, i) => { if (!hit[i]) { if (!cur) { cur = { i0: i, pts: [] }; runs.push(cur); } cur.pts.push(p); } else cur = null; });
      const a = w.a, b = w.b, n = w.pts.length;
      this.drop(w);
      for (const run of runs) {
        if (run.pts.length < 2 || pathLength(run.pts) < 0.25) continue;
        const startsAtA = run.i0 === 0, endsAtB = run.i0 + run.pts.length === n;
        const na = startsAtA && this.nodes.get(a) ? this.nodes.get(a) : this.addNode('end', run.pts[0], run.pts[0]);
        const nb = endsAtB && this.nodes.get(b) ? this.nodes.get(b) : this.addNode('end', run.pts[run.pts.length - 1], run.pts[run.pts.length - 1]);
        const nw = { id: this.nextId++, a: na.id, b: nb.id, pts: run.pts.map(p => p.clone()), mesh: null };
        this.wires.push(nw);
        this.draw(nw);
      }
    }
    this.tidy();
    return cuts;
  }

  // loose ends and splices follow their wire count: none = gone, one = a loose end, two = a splice
  tidy() {
    for (const n of [...this.nodes.values()]) {
      if (n.kind !== 'end' && n.kind !== 'splice') continue;
      const d = this.degree(n);
      if (!d) { if (n.obj) this.scene.remove(n.obj); this.nodes.delete(n.id); continue; }
      n.kind = d >= 2 ? 'splice' : 'end';
      this.dress(n);
    }
  }

  // everything a plunger box fires: walk the wires from it through splices and splitters (and charges, which pass
  // the current on along a chain)
  network(det) {
    const seen = new Set([det.id]), charges = [], q = [det.id];
    while (q.length) {
      const id = q.shift();
      for (const w of this.wires) {
        if (w.b == null) continue;
        const other = w.a === id ? w.b : w.b === id ? w.a : null;
        if (other == null || seen.has(other)) continue;
        seen.add(other);
        const n = this.nodes.get(other);
        if (!n) continue;
        if (n.kind === 'charge') charges.push({ node: n, hops: seen.size });
        if (n.kind !== 'end' && n.kind !== 'det') q.push(other);
      }
    }
    return charges;
  }

  // the wire under a ray (within 0.14 m of it), nearest along the ray
  pick(o, d, maxT) {
    let best = null;
    const u = new THREE.Vector3(), w0 = new THREE.Vector3();
    for (const w of this.wires) {
      for (let i = 1; i < w.pts.length; i++) {
        const a = w.pts[i - 1], b = w.pts[i];
        u.subVectors(b, a);
        w0.subVectors(o, a);
        const A = d.dot(d), B = d.dot(u), C = u.dot(u), D = d.dot(w0), E = u.dot(w0);
        const den = A * C - B * B;
        let sc, tc;
        if (den < 1e-9) { sc = 0; tc = C > 0 ? E / C : 0; } else { sc = (B * E - C * D) / den; tc = (A * E - B * D) / den; }
        tc = Math.max(0, Math.min(1, tc));
        sc = Math.max(0, (u.dot(d) * tc - d.dot(w0)) / A);
        if (sc > maxT) continue;
        const p1 = o.clone().addScaledVector(d, sc), p2 = a.clone().addScaledVector(u, tc);
        if (p1.distanceTo(p2) < 0.14 && (!best || sc < best.t)) best = { wire: w, t: sc, point: p2 };
      }
    }
    return best;
  }

  // ---- save ----
  // all: also the wires still being laid (for co-op mirrors)
  toJSON(all = false) {
    const r = (v) => [+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)];
    return {
      next: this.nextId,
      loose: [...this.nodes.values()].filter(n => n.kind === 'end' || n.kind === 'splice').map(n => ({ id: n.id, kind: n.kind, at: r(n.at), foot: r(n.foot) })),
      wires: this.wires.filter(w => all || w.b != null).map(w => ({ a: w.a, b: w.b, pts: w.pts.map(r) })),
    };
  }
  // everything goes (a co-op mirror rebuilds from the host's copy)
  clear() {
    for (const w of this.wires) if (w.mesh) { this.scene.remove(w.mesh); w.mesh.geometry.dispose(); }
    for (const n of this.nodes.values()) if (n.obj) this.scene.remove(n.obj);
    this.wires = []; this.nodes.clear(); this.lay = null; this.tail.visible = false;
  }
  load(d) {
    if (!d) return;
    const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
    for (const n of d.loose || []) this.addNode(n.kind, V(n.at), V(n.foot), null, n.id);
    for (const w of d.wires || []) {
      if (!this.nodes.has(w.a) || (w.b != null && !this.nodes.has(w.b))) continue;
      const nw = { id: this.nextId++, a: w.a, b: w.b, pts: w.pts.map(V), mesh: null };
      this.wires.push(nw);
      this.draw(nw);
    }
    for (const n of this.nodes.values()) if (n.kind === 'end' || n.kind === 'splice') { this.dress(n); this.rescue(n); }   // old saves: ends left on the rails come out
    this.nextId = Math.max(this.nextId, d.next || 1);
  }
}
