// The workbench (mine Part 2). A charge is a recipe of six modules; each changes the model and the blast.
// At the bench the view moves onto the turntable: the charge turns slowly between two jaws, you click a part of
// it (or its name) and a drawer of choices slides up. Better parts are bought once to stock the bench, then
// cost a little for every charge made. Plain parts are free.
import * as THREE from 'three';

// module -> options. unlock: one-time price to stock it; each: per charge (per stick for casing and filling).
// (v2.6: the unlocks cost half as much again as before, so the claim takes longer to work up)
export const PARTS = {
  casing: { name: 'Casing', opts: [
    { id: 'paper', name: 'Paper', sub: 'cheap, soaks up damp', unlock: 0, each: 0, power: 1.0, safety: 0, dust: 1.0 },
    { id: 'wax', name: 'Waxed cloth', sub: 'keeps the damp out', unlock: 60, each: 2, power: 1.1, safety: 1, dust: 1.0 },
    { id: 'tin', name: 'Tin tube', sub: 'tight: the blast pushes harder', unlock: 180, each: 5, power: 1.35, safety: 1, dust: 0.9 },
    { id: 'copper', name: 'Copper pipe', sub: 'the strongest shell there is', need: 'rare', wagon: true, unlock: 450, each: 12, power: 1.6, safety: 2, dust: 0.8 },
  ] },
  fill: { name: 'Filling', opts: [
    { id: 'plain', name: 'Plain powder', sub: 'weak, but free', unlock: 0, each: 0, power: 1.0, safety: 0, dust: 1.0 },
    { id: 'g20', name: 'Dynamite 20 %', sub: 'green band', unlock: 45, each: 2, power: 1.25, safety: 0, dust: 1.0 },
    { id: 'g40', name: 'Dynamite 40 %', sub: 'yellow band', unlock: 165, each: 5, power: 1.6, safety: 0, dust: 1.1 },
    { id: 'g60', name: 'Dynamite 60 %', sub: 'red band · touchy', need: 'rare', unlock: 390, each: 10, power: 2.0, safety: -1, dust: 1.2 },
  ] },
  fuse: { name: 'Fuse & cap', opts: [
    { id: 'short', name: 'Short black fuse', sub: 'misfires now and then', unlock: 0, each: 0, misfire: 0.12, safety: 0 },
    { id: 'long', name: 'Long fuse', sub: 'goes off 0.6 s later', unlock: 40, each: 1, misfire: 0.06, delay: 0.6, safety: 0 },
    { id: 'safety', name: 'Safety fuse', sub: 'never misfires', unlock: 105, each: 3, misfire: 0, safety: 1 },
    { id: 'waterproof', name: 'Waterproof fuse', sub: 'sealed: sure and a little stronger', need: 'rare', unlock: 225, each: 5, misfire: 0, safety: 1, power: 1.05 },
  ] },
  end: { name: 'End', opts: [
    { id: 'none', name: 'Bare end', sub: 'nothing on it', unlock: 0, each: 0 },
    { id: 'plug', name: 'Clay plug', sub: 'tamped: stronger, far less dust', unlock: 70, each: 1, power: 1.15, dust: 0.6 },
    { id: 'tip', name: 'Shaped tip', sub: 'a copper cone: hits harder, smaller hole', unlock: 135, each: 4, power: 1.35, radius: 0.8 },
  ] },
  bundle: { name: 'Bundle', opts: [
    { id: 'b1', name: 'One stick', sub: '', unlock: 0, each: 0, sticks: 1 },
    { id: 'b3', name: 'Bundle of 3', sub: 'three sticks tied together', unlock: 120, each: 1, sticks: 3 },
    { id: 'b6', name: 'Bundle of 6', sub: 'one and five round it', need: 'rare', unlock: 390, each: 2, sticks: 6 },
  ] },
  handle: { name: 'Handle', opts: [
    { id: 'none', name: 'No handle', sub: '', unlock: 0, each: 0 },
    { id: 'crimp', name: 'Crimped handle', sub: 'safer to set: blasts nearby rarely set it off', unlock: 55, each: 1, safety: 1 },
  ] },
};
export const MODULES = ['casing', 'fill', 'fuse', 'end', 'bundle', 'handle'];
export const PLAIN = { casing: 'paper', fill: 'plain', fuse: 'short', end: 'none', bundle: 'b1', handle: 'none' };
export const opt = (m, id) => PARTS[m].opts.find(o => o.id === id) || PARTS[m].opts[0];

// what a recipe does. power: 1 = one plain stick
export function stats(r) {
  r = Object.assign({}, PLAIN, r);
  const c = opt('casing', r.casing), f = opt('fill', r.fill), fu = opt('fuse', r.fuse), e = opt('end', r.end), b = opt('bundle', r.bundle), h = opt('handle', r.handle);
  const sticks = b.sticks;
  const power = c.power * f.power * (fu.power || 1) * (e.power || 1) * Math.pow(sticks, 0.75);
  const radius = 1.9 * Math.pow(power, 0.3) * (e.radius || 1);
  const safety = Math.max(0, (c.safety || 0) + (f.safety || 0) + (fu.safety || 0) + (h.safety || 0));
  const dust = c.dust * f.dust * (e.dust || 1) * Math.pow(sticks, 0.5);
  const cost = (c.each + f.each) * sticks + fu.each + e.each + b.each + h.each;
  return { power, radius, safety, dust, cost, misfire: Math.max(0, fu.misfire - safety * 0.02), delay: fu.delay || 0, sticks };
}
export function nameOf(r) {
  r = Object.assign({}, PLAIN, r);
  const parts = [];
  if (r.bundle !== 'b1') parts.push(r.bundle === 'b3' ? '3-bundle' : '6-bundle');
  if (r.fill !== 'plain') parts.push(opt('fill', r.fill).name.replace('Dynamite ', ''));
  parts.push(opt('casing', r.casing).name.toLowerCase());
  if (r.end === 'tip') parts.push('shaped'); if (r.end === 'plug') parts.push('plugged');
  const n = parts.join(' ');
  return r.casing === 'paper' && r.fill === 'plain' && r.bundle === 'b1' && r.end === 'none' ? 'Plain stick' : n.charAt(0).toUpperCase() + n.slice(1);
}

// the model of a recipe. Origin: the middle of the stick, its axis +y (the cap and fuse at the top)
const CASING_MODEL = { paper: 'dyn_casing_paper', wax: 'dyn_casing_wax', tin: 'dyn_casing_tin', copper: 'dyn_casing_copper' };
export function buildCharge(A, r) {
  r = Object.assign({}, PLAIN, r);
  const g = new THREE.Group();
  const R = 0.014;
  // where the sticks stand (x, z): one, three touching, or one with five round it
  const pos = r.bundle === 'b1' ? [[0, 0]]
    : r.bundle === 'b3' ? [0, 1, 2].map(k => { const a = (90 + 120 * k) * Math.PI / 180, q = 2 * R / Math.sqrt(3); return [q * Math.cos(a), q * Math.sin(a)]; })
    : [[0, 0], ...[0, 1, 2, 3, 4].map(k => { const a = (90 + 72 * k) * Math.PI / 180; return [2 * R * Math.cos(a), 2 * R * Math.sin(a)]; })];
  const add = (name, part, x = 0, z = 0) => { const o = A.clone(name); if (o) { o.position.set(x, 0, z); o.traverse(m => { m.userData.part = part; }); g.add(o); } return o; };
  pos.forEach(([x, z], i) => {
    add(CASING_MODEL[r.casing], 'casing', x, z);
    if (r.fill !== 'plain') add('dyn_band_' + r.fill.slice(1), 'fill', x, z);
    if (r.end === 'tip') add('dyn_tip_shaped', 'end', x, z);
    if (r.end === 'plug') add('dyn_plug_clay', 'end', x, z);
    if (i === 0) {
      add('dyn_cap', 'fuse', x, z);
      add('dyn_fuse_' + r.fuse, 'fuse', x, z);
      if (r.handle === 'crimp') add('dyn_handle_crimp', 'handle', x, z);
    }
  });
  if (pos.length > 1) {
    // twine ties round the bundle
    const rr = (r.bundle === 'b3' ? 2 * R / Math.sqrt(3) : 2 * R) + R + 0.001;
    const twine = new THREE.MeshStandardMaterial({ color: 0xb59a6a, roughness: 0.95 });
    for (const y of [-0.068, 0.062]) for (let k = 0; k < 3; k++) {
      const t = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.0017, 6, 40), twine);
      t.rotation.x = Math.PI / 2; t.position.y = y + k * 0.0021; t.userData.part = 'bundle';
      g.add(t);
    }
  }
  if (!g.children.length) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.2, 10), new THREE.MeshStandardMaterial({ color: 0xb8402c, roughness: 0.8 }));
    m.userData.part = 'casing'; g.add(m);
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
// ---------------- the assembly screen ----------------
const $ = (id) => document.getElementById(id);
const fmt = (v) => '$' + v;

export class Bench {
  // turntable: the rotating platter object in the world; ctx: { money(), spend(v), give(item), sound, ui, unlocked:Set }
  constructor(scene, A, turntable, ctx) {
    this.A = A; this.ctx = ctx;
    this.recipe = Object.assign({}, PLAIN);
    this.open = false; this.t = 0; this.sel = null; this.hover = null;
    this.spin = 0; this.spinV = 0.5; this.drag = null;
    this.table = turntable || new THREE.Group();
    this.baseRy = this.table.rotation.y;
    // the charge stands clamped on the platter
    this.holder = new THREE.Group();
    this.holder.position.y = 0.19;
    this.table.add(this.holder);
    this.jaws = [A.clone('wb_jaw'), A.clone('wb_jaw')];
    this.jaws.forEach((j, i) => { if (!j) return; j.rotation.y = i ? Math.PI : 0; this.table.add(j); });
    // invisible handles for the empty modules (the end and the handle), so they can be clicked
    const ghost = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
    this.ghosts = [['end', 0, -0.11, 0.03], ['handle', 0.0, 0.115, 0.024]].map(([part, x, y, r]) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), ghost);
      m.position.set(x, y, 0); m.userData.part = part; this.holder.add(m); return m;
    });
    this.ray = new THREE.Raycaster();
    this.rebuild();
    this.bindDom();
  }

  rebuild() {
    if (this.model) this.holder.remove(this.model);
    this.model = buildCharge(this.A, this.recipe);
    this.holder.add(this.model);
    // jaws close on the stick (or the bundle)
    const r = { b1: 0.014, b3: 0.03, b6: 0.044 }[this.recipe.bundle];
    this.jaws.forEach((j, i) => { if (j) j.position.x = (i ? -1 : 1) * r; });
    this.highlight(this.sel);
  }

  highlight(part) {
    this.model?.traverse(o => {
      if (!o.isMesh) return;
      const on = part && o.userData.part === part;
      if (!o.userData.baseMat) o.userData.baseMat = o.material;
      if (on) {
        if (!o.userData.hiMat) { o.userData.hiMat = o.userData.baseMat.clone(); o.userData.hiMat.emissive = new THREE.Color(0xffa040); o.userData.hiMat.emissiveIntensity = 0.35; }
        o.material = o.userData.hiMat;
      } else o.material = o.userData.baseMat;
    });
  }

  // ---- DOM ----
  bindDom() {
    $('bnDone').onclick = () => this.ctx.close();
    $('bnMake1').onclick = () => this.press(1);
    $('bnMake3').onclick = () => this.press(3);
    $('bnPlain').onclick = () => { this.recipe = Object.assign({}, PLAIN); this.rebuild(); this.render(); this.ctx.sound.clack(0.4); };
    $('bnTrayClose').onclick = () => this.select(null);
  }
  render() {
    const r = this.recipe, s = stats(r), money = this.ctx.money();
    $('bnMods').innerHTML = MODULES.map((m, i) => `<button class="bn-mod${this.sel === m ? ' on' : ''}${r[m] !== PLAIN[m] ? ' set' : ''}" data-mod="${m}" title="${PARTS[m].name} (key ${i + 1})">
      <kbd class="bn-key">${i + 1}</kbd><span class="bn-mt"><small>${PARTS[m].name}</small><b>${opt(m, r[m]).name}</b></span><span class="bn-chev">${this.sel === m ? '▾' : '›'}</span></button>`).join('');
    document.querySelectorAll('[data-mod]').forEach(b => {
      b.onclick = () => this.select(this.sel === b.dataset.mod ? null : b.dataset.mod);
      b.onmouseenter = () => { if (!this.sel) this.highlight(b.dataset.mod); };
      b.onmouseleave = () => { if (!this.sel) this.highlight(null); };
    });
    $('bnName').textContent = nameOf(r);
    const bar = (v, max) => `<i style="width:${Math.min(100, v / max * 100).toFixed(0)}%"></i>`;
    $('bnBars').innerHTML = `
      <div><span>Power</span><em>${bar(Math.log2(1 + s.power), Math.log2(1 + 16))}</em><b>${s.power.toFixed(1)}×</b></div>
      <div><span>Blast reach</span><em>${bar(s.radius, 5)}</em><b>${s.radius.toFixed(1)} m</b></div>
      <div><span>Safety</span><em>${bar(s.safety, 5)}</em><b>${['none', 'fair', 'good', 'very good', 'excellent', 'excellent'][Math.min(5, s.safety)]}</b></div>
      <div><span>Dust</span><em>${bar(s.dust, 3)}</em><b>${s.dust < 0.8 ? 'little' : s.dust < 1.4 ? 'some' : 'thick'}</b></div>
      <div><span>Misfires</span><em>${bar(s.misfire * 100, 12)}</em><b>${s.misfire ? Math.round(s.misfire * 100) + ' %' : 'never'}</b></div>`;
    $('bnCost').textContent = s.cost ? fmt(s.cost) + ' a charge' : 'free';
    // the two make buttons are brass stamps: the price on a pill, and why not when they cannot
    const free = this.ctx.free ? this.ctx.free() : 3;
    const stamp = (id, n, label) => {
      const cost = s.cost * n, b = $(id);
      const why = free < 1 ? 'no free pocket' : money < cost ? `need ${fmt(Math.ceil(cost - money))} more` : n > 1 && free < n ? `room for ${free} only` : '';
      const off = free < 1 || money < cost;
      b.innerHTML = `<span class="bs-l">${label}</span><em class="bs-pill">${cost ? fmt(cost) : 'free'}</em>${why ? `<small class="bs-why">${why}</small>` : ''}`;
      b.classList.toggle('off', off); b.setAttribute('aria-disabled', off ? 'true' : 'false');
    };
    stamp('bnMake1', 1, 'Make one'); stamp('bnMake3', 3, 'Make three');
    $('bnPlain').disabled = MODULES.every(m => r[m] === PLAIN[m]);
    $('bnPurse').textContent = fmt(Math.floor(money));
    // the drawer
    const tray = $('bnTray');
    if (!this.sel) { tray.classList.remove('open'); return; }
    tray.classList.add('open');
    $('bnTrayName').textContent = PARTS[this.sel].name;
    const U = this.ctx.unlocked;
    $('bnOpts').innerHTML = PARTS[this.sel].opts.map(o => {
      const have = !o.unlock || U.has(this.sel + ':' + o.id), cur = r[this.sel] === o.id;
      const key = this.sel + ':' + o.id, needRare = !have && o.need === 'rare' && this.ctx.rareSold() < 1;
      const onWagon = !have && o.wagon && this.ctx.wagon()?.key === key;
      const t = stats(Object.assign({}, r, { [this.sel]: o.id }));
      const dp = t.power / s.power;
      const delta = cur ? '' : dp > 1.005 ? `▲ power ×${dp.toFixed(2)}` : dp < 0.995 ? `▼ power ×${dp.toFixed(2)}` : '';
      return `<button class="bn-opt${cur ? ' cur' : ''}${have ? '' : ' locked'}${dp < 0.995 && !cur ? ' down' : ''}" data-opt="${o.id}" ${!have && (money < o.unlock || needRare || onWagon || (o.wagon && this.ctx.wagon())) ? 'disabled' : ''}>
        ${cur ? '<i class="fitted">Fitted</i>' : ''}<b>${o.name}</b><small>${o.sub || '&nbsp;'}</small><span class="d">${delta}</span>
        <span class="p">${have ? (o.each ? fmt(o.each) + (this.sel === 'casing' || this.sel === 'fill' ? ' a stick' : ' each') : 'free') : needRare ? 'needs a rare find sold at the office' : onWagon ? 'on the wagon · ' + Math.ceil(this.ctx.wagon().t) + ' s' : o.wagon ? 'order by wagon · ' + fmt(o.unlock) : 'stock it · ' + fmt(o.unlock)}</span></button>`;
    }).join('');
    document.querySelectorAll('[data-opt]').forEach(b => b.onclick = () => this.choose(this.sel, b.dataset.opt));
  }
  // a make stamp pressed (by click or Enter): a stamp that cannot shakes, and make() says why
  press(n) {
    const b = $(n === 1 ? 'bnMake1' : 'bnMake3');
    b.classList.remove('nope', 'thud'); void b.offsetWidth;
    b.classList.add(b.classList.contains('off') ? 'nope' : 'thud');
    this.make(n);
  }
  // keys while the bench is open: 1-6 open a part's drawer, Enter makes one, Shift+Enter three
  key(e) {
    const d = /^Digit([1-6])$/.exec(e.code) || /^Numpad([1-6])$/.exec(e.code);
    if (d) { const m = MODULES[+d[1] - 1]; this.select(this.sel === m ? null : m); return true; }
    if (e.code === 'Enter' || e.code === 'NumpadEnter') { this.press(e.shiftKey ? 3 : 1); return true; }
    return false;
  }
  select(m) {
    this.sel = m;
    this.highlight(m);
    this.ctx.sound.clack(0.35);
    this.render();
  }
  choose(m, id) {
    const o = opt(m, id), key = m + ':' + id;
    if (o.unlock && !this.ctx.unlocked.has(key)) {
      if (this.ctx.money() < o.unlock || (o.need === 'rare' && this.ctx.rareSold() < 1)) { this.ctx.sound.deny(); return; }
      // copper comes from the next town on the horse wagon: paid now, stocked when it rolls in
      if (o.wagon) { if (this.ctx.wagon()) { this.ctx.sound.deny(); return; } this.ctx.orderWagon(key, o.unlock, o.name); this.render(); return; }
      // a co-op guest: the host stocks it from the shared purse
      if (this.ctx.remote) { this.ctx.remote('stock', { m, id }); return; }
      this.ctx.spend(o.unlock);
      this.ctx.unlocked.add(key);
      this.ctx.sound.coins();
      this.ctx.ui.log(`STOCKED: ${o.name.toUpperCase()}`, 'good');
    }
    this.recipe[m] = id;
    this.ctx.sound.clack(0.6);
    this.rebuild();
    this.spinV = 2.2;
    this.render();
  }
  make(n) {
    if (this.ctx.remote) { this.ctx.remote('make', { recipe: Object.assign({}, this.recipe), n }); return; }
    const s = stats(this.recipe);
    let made = 0;
    for (let i = 0; i < n; i++) {
      if (this.ctx.money() < s.cost) break;
      const item = { t: 'charge', r: Object.assign({}, this.recipe), name: nameOf(this.recipe) };
      if (!this.ctx.give(item)) break;
      this.ctx.spend(s.cost);
      made++;
    }
    if (!made) { this.ctx.sound.deny(); this.ctx.ui.log(this.ctx.money() < s.cost ? 'NOT ENOUGH MONEY' : 'NO FREE SLOT · PUT SOMETHING DOWN FIRST', 'bad'); return; }
    this.ctx.sound.paper();
    this.ctx.ui.log(`MADE ${made} × ${nameOf(this.recipe).toUpperCase()}${s.cost ? ' · $' + s.cost * made : ''}`, 'good');
    this.render();
  }

  // pointer on the 3D view while open: hover lights a part, a click opens its drawer, a drag spins the table
  pointer(e, type, camera, canvas) {
    const rect = canvas.getBoundingClientRect();
    const nd = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    if (type === 'down') { this.drag = { x: e.clientX, moved: 0, t: performance.now(), v: 0 }; return; }
    if (type === 'move' && this.drag) {
      const dx = e.clientX - this.drag.x, now = performance.now();
      const vel = dx * 0.012 / Math.max(0.008, (now - this.drag.t) / 1000);
      this.drag.x = e.clientX; this.drag.t = now; this.drag.moved += Math.abs(dx);
      this.drag.v = this.drag.v * 0.6 + vel * 0.4;
      this.spin += dx * 0.012; this.spinV = 0;
      this.table.rotation.y = this.baseRy + this.spin;   // follow the pointer live
      if (this.drag.moved >= 6) canvas.style.cursor = 'grabbing';
      return;
    }
    this.ray.setFromCamera(nd, camera);
    const hit = this.ray.intersectObjects([this.model, ...this.ghosts], true).find(h => h.object.userData.part);
    const part = hit?.object.userData.part || null;
    if (type === 'move') {
      if (part !== this.hover) { this.hover = part; if (!this.sel) this.highlight(part); canvas.style.cursor = part ? 'pointer' : 'grab'; }
    } else if (type === 'up') {
      const click = !this.drag || this.drag.moved < 6;
      // a flick keeps the table turning; a still release lets it settle back to its slow turn
      if (this.drag && !click && performance.now() - this.drag.t < 90) this.spinV = Math.max(-6, Math.min(6, this.drag.v));
      this.drag = null;
      canvas.style.cursor = part ? 'pointer' : 'grab';
      if (click && part) this.select(part === this.sel ? null : part);
    }
  }

  update(dt) {
    if (this.drag) { this.table.rotation.y = this.baseRy + this.spin; return; }
    this.spinV += ((this.open ? 0.45 : 0.25) - this.spinV) * Math.min(1, dt * 1.5);
    this.spin += this.spinV * dt;
    this.table.rotation.y = this.baseRy + this.spin;
  }

  toJSON() { return this.recipe; }
}
