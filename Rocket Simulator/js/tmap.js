// The tactical map (M): a top-down plotting table of the range. Shaded terrain, the base plan, the
// devices with their link lines and safety rings (red: lethal, yellow dashed: injury / front row,
// magenta: fallout drift for nuclear devices), predicted rocket paths, aircraft on delivery runs,
// the players and the wind. Left click orders the selected device flown to a spot, right click
// links a device into the current group, F recalls one (back to stock).
import * as THREE from 'three';
import * as P from './physics.js';
import { groundHeight, WORLD_R } from './world.js';
import { FENCE, BUILDINGS, ROADS, RUNWAY, HELIPADS, noBuild } from './base.js';
import { kindFor, etaFor } from './vehicles.js';
import { predictFlight } from './rocket.js';
import { CREW_COLORS } from './crew.js';
import { fmtMoney } from './economy.js';

const $ = (id) => document.getElementById(id);
export function fmtClock(s) {
  s = Math.max(0, Math.round(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`;
}
const MONO = '"Share Tech Mono", ui-monospace, monospace';
const STENCIL = '"Black Ops One", Impact, sans-serif';

// h: { state() -> { me, crew, jeeps, devices, craters, fleet, wind, selected, selB, eco, elevOf, current },
//      onOrder(x, z, yaw), onLink(dev), onRecall(dev), onGroup(i), onClose() }
export function createMap(h) {
  const root = $('tmap'), cv = $('tmapCanvas'), g = cv.getContext('2d');
  const side = $('tmapSide');
  let open = false;
  const view = { cx: 0, cz: -500, s: 0.25 };          // centre (world) and scale (px per metre)
  let W = 0, H = 0, dpr = 1;
  const hover = { on: false, sx: 0, sy: 0, x: 0, z: 0 };
  let drag = null;
  let rings = 'all';                                   // all | group | off
  let heading = null;                                  // rocket heading for orders (null: away from the base)
  const keys = new Set();
  let ghostFlight = null, ghostKey = '', ghostT = 0;
  let sideT = 0;

  // ---------- terrain layer (re-rendered when the view settles) ----------
  const terr = document.createElement('canvas'), tg = terr.getContext('2d');
  let terrView = null, terrDue = 0;
  function renderTerrain() {
    const f = 3, w = Math.max(1, Math.ceil(W / f)), hh = Math.max(1, Math.ceil(H / f));
    terr.width = w; terr.height = hh;
    const img = tg.createImageData(w, hh), d = img.data;
    const px = f / view.s;
    for (let j = 0; j < hh; j++) {
      for (let i = 0; i < w; i++) {
        const x = view.cx + (i * f - W / 2) / view.s, z = view.cz + (j * f - H / 2) / view.s;
        const r = Math.hypot(x, z);
        let R, G, B;
        if (r > WORLD_R) { R = 40; G = 34; B = 26; }
        else {
          let shade = 1, hgt = 0;
          if (r > 2900) {
            hgt = groundHeight(x, z);
            const hx = groundHeight(x + px, z), hz = groundHeight(x, z + px);
            shade = Math.min(1.35, Math.max(0.5, 1 + ((hx - hgt) + (hz - hgt)) / px * 18));
          }
          const n = (Math.sin(x * 0.013 + z * 0.007) * 0.5 + Math.sin(x * 0.0041 - z * 0.0063) * 0.5) * 0.04;
          const rock = Math.min(1, Math.max(0, (hgt - 120) / 900));
          R = (201 * (1 - rock) + 128 * rock) * (shade + n);
          G = (168 * (1 - rock) + 98 * rock) * (shade + n);
          B = (118 * (1 - rock) + 72 * rock) * (shade + n);
        }
        const k = (j * w + i) * 4;
        d[k] = R * 0.62; d[k + 1] = G * 0.62; d[k + 2] = B * 0.62; d[k + 3] = 255;
      }
    }
    tg.putImageData(img, 0, 0);
    terrView = { ...view, W, H };
  }
  function drawTerrain() {
    if (!terrView) return;
    const t = terrView;
    // where the old image lands in the current view
    const x0 = t.cx - t.W / 2 / t.s, z0 = t.cz - t.H / 2 / t.s;
    const sx = W / 2 + (x0 - view.cx) * view.s, sy = H / 2 + (z0 - view.cz) * view.s;
    g.imageSmoothingEnabled = true;
    g.drawImage(terr, sx, sy, t.W / t.s * view.s, t.H / t.s * view.s);
  }

  // ---------- transforms ----------
  const SX = (x) => W / 2 + (x - view.cx) * view.s;
  const SY = (z) => H / 2 + (z - view.cz) * view.s;
  const WX = (sx) => view.cx + (sx - W / 2) / view.s;
  const WZ = (sy) => view.cz + (sy - H / 2) / view.s;
  function zoomAt(f, sx, sy) {
    const x = WX(sx), z = WZ(sy);
    view.s = Math.min(6, Math.max(0.0012, view.s * f));
    view.cx = x - (sx - W / 2) / view.s; view.cz = z - (sy - H / 2) / view.s;
    terrDue = performance.now() + 160;
  }
  function centre(x, z) { view.cx = x; view.cz = z; terrDue = performance.now() + 60; }

  // a "nice" length near n (1, 2, 5 × 10^k)
  function nice(n) { const p = Math.pow(10, Math.floor(Math.log10(n))), m = n / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; }
  const km = (m) => m >= 1000 ? (m / 1000).toLocaleString('en-US', { maximumFractionDigits: 1 }) + ' km' : Math.round(m) + ' m';

  // hatching for lethal zones
  const hatch = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 10;
    const x = c.getContext('2d'); x.strokeStyle = 'rgba(229,58,36,.55)'; x.lineWidth = 2;
    x.beginPath(); x.moveTo(0, 10); x.lineTo(10, 0); x.moveTo(-2, 2); x.lineTo(2, -2); x.moveTo(8, 12); x.lineTo(12, 8); x.stroke();
    return g.createPattern(c, 'repeat');
  })();

  // ---------- drawing ----------
  function draw(dt) {
    if (!open) return;
    // continuous panning with the keys
    const pan = 600 / view.s * dt;
    if (keys.has('KeyW') || keys.has('ArrowUp')) { view.cz -= pan; terrDue = performance.now() + 160; }
    if (keys.has('KeyS') || keys.has('ArrowDown')) { view.cz += pan; terrDue = performance.now() + 160; }
    if (keys.has('KeyA') || keys.has('ArrowLeft')) { view.cx -= pan; terrDue = performance.now() + 160; }
    if (keys.has('KeyD') || keys.has('ArrowRight')) { view.cx += pan; terrDue = performance.now() + 160; }
    if (terrDue && performance.now() > terrDue) { terrDue = 0; renderTerrain(); }
    const st = h.state();
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#1b1a14'; g.fillRect(0, 0, W, H);
    drawTerrain();
    drawGrid();
    drawRangeRings();
    drawCraters(st);
    drawBase();
    if (rings !== 'off') drawSafety(st);
    drawDevices(st);
    drawFleet(st);
    drawPlayers(st);
    drawHover(st);
    drawWindRose(st);
    drawScale();
    sideT -= dt;
    if (sideT <= 0) { sideT = 0.25; renderSide(st); }
  }

  function drawGrid() {
    const step = nice(110 / view.s);
    g.lineWidth = 1;
    g.font = `11px ${MONO}`; g.fillStyle = 'rgba(239,232,216,.55)';
    const x0 = Math.floor(WX(0) / step) * step, z0 = Math.floor(WZ(0) / step) * step;
    for (let x = x0; x < WX(W) + step; x += step) {
      const sx = Math.round(SX(x)) + 0.5;
      g.strokeStyle = Math.abs(x) < step / 2 ? 'rgba(255,122,26,.35)' : 'rgba(239,232,216,.09)';
      g.beginPath(); g.moveTo(sx, 0); g.lineTo(sx, H); g.stroke();
      g.fillText(km(Math.abs(x)) + (x < 0 ? ' W' : x > 0 ? ' E' : ''), sx + 4, H - 8);
    }
    for (let z = z0; z < WZ(H) + step; z += step) {
      const sy = Math.round(SY(z)) + 0.5;
      g.strokeStyle = Math.abs(z) < step / 2 ? 'rgba(255,122,26,.35)' : 'rgba(239,232,216,.09)';
      g.beginPath(); g.moveTo(0, sy); g.lineTo(W, sy); g.stroke();
      g.fillText(km(Math.abs(z)) + (z < 0 ? ' N' : z > 0 ? ' S' : ''), 6, sy - 4);
    }
  }
  function drawRangeRings() {
    g.setLineDash([6, 6]); g.lineWidth = 1;
    g.font = `10px ${MONO}`;
    for (const r of [1000, 2000, 5000, 10000, 20000, 50000, 100000]) {
      const pr = r * view.s;
      if (pr < 40 || pr > Math.max(W, H) * 3) continue;
      g.strokeStyle = 'rgba(239,232,216,.16)';
      g.beginPath(); g.arc(SX(0), SY(0), pr, 0, Math.PI * 2); g.stroke();
      g.fillStyle = 'rgba(239,232,216,.4)';
      g.fillText(km(r), SX(0) + 4, SY(0) - pr - 4);
    }
    g.setLineDash([]);
  }
  function drawCraters(st) {
    for (const c of st.craters) {
      const sr = Math.max(c.scorchR || 0, c.craterR || 0) * view.s;
      if (sr < 0.8) continue;
      g.fillStyle = 'rgba(20,16,12,.35)';
      g.beginPath(); g.arc(SX(c.x), SY(c.z), sr, 0, Math.PI * 2); g.fill();
      if (c.craterR * view.s > 2) {
        g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 1.5;
        g.beginPath(); g.arc(SX(c.x), SY(c.z), c.craterR * view.s, 0, Math.PI * 2); g.stroke();
      }
    }
  }
  function rect(x0, x1, z0, z1) { g.rect(SX(x0), SY(z0), (x1 - x0) * view.s, (z1 - z0) * view.s); }
  function drawBase() {
    const s = view.s;
    // fence
    g.strokeStyle = 'rgba(239,232,216,.65)'; g.lineWidth = 1.5; g.setLineDash([4, 3]);
    g.beginPath(); rect(FENCE.x0, FENCE.x1, FENCE.z0, FENCE.z1); g.stroke(); g.setLineDash([]);
    if (s < 0.05) {
      g.fillStyle = 'rgba(239,232,216,.25)'; g.beginPath(); rect(FENCE.x0, FENCE.x1, FENCE.z0, FENCE.z1); g.fill();
      label('RANGE 7', SX(0), SY(FENCE.z1) + 14, '#efe8d8', 12, true);
      marker(0, 0, '#f2c230', 'BUNKER');
      return;
    }
    for (const [x0, x1, z0, z1, kind] of ROADS) {
      g.fillStyle = kind === 'gravel' ? 'rgba(156,140,112,.8)' : kind === 'concrete' ? 'rgba(140,137,127,.75)' : 'rgba(59,59,54,.85)';
      g.beginPath(); rect(x0, x1, z0, z1); g.fill();
    }
    g.fillStyle = 'rgba(52,52,47,.95)'; g.beginPath(); rect(RUNWAY.x - RUNWAY.w / 2, RUNWAY.x + RUNWAY.w / 2, RUNWAY.z0, RUNWAY.z1); g.fill();
    if (s > 0.12) {
      g.strokeStyle = 'rgba(233,230,220,.7)'; g.setLineDash([10 * s * 3, 10 * s * 3]); g.beginPath(); g.moveTo(SX(RUNWAY.x), SY(RUNWAY.z0)); g.lineTo(SX(RUNWAY.x), SY(RUNWAY.z1)); g.stroke(); g.setLineDash([]);
    }
    for (const b of BUILDINGS) {
      g.fillStyle = b.kind === 'shop' ? 'rgba(242,194,48,.9)' : 'rgba(207,195,164,.85)';
      g.strokeStyle = 'rgba(20,20,15,.8)'; g.lineWidth = 1;
      g.beginPath();
      if (b.kind === 'tanks') { for (const [tx, tz] of [[-14, -14], [14, -14], [-14, 14], [14, 14]]) { g.moveTo(SX(b.x + tx + 9.5), SY(b.z + tz)); g.arc(SX(b.x + tx), SY(b.z + tz), 9.5 * s, 0, Math.PI * 2); } }
      else rect(b.x - b.w / 2, b.x + b.w / 2, b.z - b.d / 2, b.z + b.d / 2);
      g.fill(); g.stroke();
      if (s > 0.45 || (b.kind === 'shop' && s > 0.12)) label(b.label, SX(b.x), SY(b.z + b.d / 2) + 11, b.kind === 'shop' ? '#ffe08a' : '#efe8d8', 10);
    }
    for (const [i, p] of HELIPADS.entries()) { g.strokeStyle = '#efe8d8'; g.lineWidth = 1; g.beginPath(); g.arc(SX(p.x), SY(p.z), Math.max(3, 10 * s), 0, Math.PI * 2); g.stroke(); if (s > 0.3) label('H' + (i + 1), SX(p.x), SY(p.z) + 3, '#efe8d8', 10); }
    // bunker
    g.fillStyle = 'rgba(185,177,156,.95)'; g.strokeStyle = '#f2c230'; g.lineWidth = 1.5;
    g.beginPath(); rect(-6.8, 6.8, -5.7, 4.3); g.fill(); g.stroke();
    label('BUNKER 1', SX(0), SY(-5.7) - 8, '#f2c230', 11, true);
    if (s > 0.12) label('MOTOR POOL', SX(-119), SY(122) + 10, '#efe8d8', 10);
  }
  function label(t, x, y, col, size = 11, stencil = false) {
    g.font = `${size}px ${stencil ? STENCIL : MONO}`;
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.lineWidth = 3; g.strokeStyle = 'rgba(14,15,10,.85)'; g.strokeText(t, x, y);
    g.fillStyle = col; g.fillText(t, x, y);
    g.textAlign = 'left';
  }
  function marker(x, z, col, t) {
    g.fillStyle = col; g.beginPath(); g.arc(SX(x), SY(z), 4, 0, Math.PI * 2); g.fill();
    if (t) label(t, SX(x), SY(z) - 8, col, 10);
  }

  // rings: lethal (red, hatched), injury (yellow, dashed); fallout drift for nuclear devices
  function drawRings(x, z, B, alpha, wind, nuclear) {
    const sx = SX(x), sy = SY(z), rr = B.redR * view.s, ry = B.yellowR * view.s;
    if (ry < 1.5) return;
    g.globalAlpha = alpha;
    if (nuclear && wind) {
      const L = Math.min(250000, B.cloudTop * 5 * (wind.speed / 4.5 + 0.3)), w = Math.max(B.yellowR * 0.5, B.cloudTop * 0.6);
      const a = Math.atan2(wind.dir.y, wind.dir.x);
      g.save(); g.translate(sx, sy); g.rotate(a);
      const grd = g.createLinearGradient(0, 0, L * view.s, 0);
      grd.addColorStop(0, 'rgba(211,107,255,.28)'); grd.addColorStop(1, 'rgba(211,107,255,0)');
      g.fillStyle = grd;
      g.beginPath(); g.ellipse(L * view.s * 0.5, 0, L * view.s * 0.55, w * view.s * 0.5, 0, 0, Math.PI * 2); g.fill();
      g.setLineDash([3, 5]); g.strokeStyle = 'rgba(211,107,255,.55)'; g.lineWidth = 1; g.stroke(); g.setLineDash([]);
      if (L * view.s > 80) { g.fillStyle = 'rgba(232,180,255,.8)'; g.font = `10px ${MONO}`; g.fillText('FALLOUT', L * view.s * 0.55, 3); }
      g.restore();
    }
    g.fillStyle = 'rgba(242,194,48,.07)'; g.beginPath(); g.arc(sx, sy, ry, 0, Math.PI * 2); g.fill();
    g.setLineDash([7, 5]); g.strokeStyle = 'rgba(242,194,48,.95)'; g.lineWidth = 1.5; g.stroke(); g.setLineDash([]);
    if (rr >= 1) {
      g.fillStyle = hatch; g.beginPath(); g.arc(sx, sy, rr, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(229,58,36,.95)'; g.lineWidth = 2; g.stroke();
    }
    g.globalAlpha = 1;
  }
  function devBlast(d, devices) { return devices.blastPoint(d); }
  const isNuke = (it) => (it.kind === 'rocket' ? it.payload?.kind : it.kind) === 'nuclear';
  function drawSafety(st) {
    const cur = st.devices.groups[st.current];
    for (const d of st.devices.list) {
      if (d.fired) continue;
      const inCur = cur.slots.some(s => s.dev === d);
      if (rings === 'group' && !inCur) continue;
      const p = devBlast(d, st.devices);
      drawRings(p.x, p.z, d.B, inCur || !cur.slots.length ? 1 : 0.5, st.wind, isNuke(d.item));
    }
  }
  function drawDevices(st) {
    const dv = st.devices;
    // rocket paths
    for (const d of dv.list) {
      if (d.fired || !d.flight) continue;
      const pts = d.flight.points, n = pts.length, step = Math.max(1, Math.floor(n / 200));
      g.strokeStyle = 'rgba(255,176,96,.85)'; g.setLineDash([5, 4]); g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(SX(pts[0].x), SY(pts[0].z));
      for (let i = step; i < n; i += step) g.lineTo(SX(pts[i].x), SY(pts[i].z));
      g.lineTo(SX(d.flight.impact.x), SY(d.flight.impact.z)); g.stroke(); g.setLineDash([]);
      cross(SX(d.flight.impact.x), SY(d.flight.impact.z), '#ffb060');
    }
    // link lines in firing order
    for (const gr of dv.groups) {
      if (gr.slots.length < 2) continue;
      g.strokeStyle = gr.css; g.lineWidth = 2; g.globalAlpha = 0.85;
      g.beginPath();
      gr.slots.forEach((s, k) => { const x = SX(s.dev.pos.x), y = SY(s.dev.pos.z); if (k) g.lineTo(x, y); else g.moveTo(x, y); });
      g.stroke(); g.globalAlpha = 1;
    }
    for (const d of dv.list) {
      if (d.fired) continue;
      const x = SX(d.pos.x), y = SY(d.pos.z), gr = dv.groupOf(d);
      const col = gr ? gr.css : '#cfc9be';
      g.save(); g.translate(x, y); g.rotate(Math.PI / 4);
      g.fillStyle = d.pending ? (Math.sin(performance.now() / 90) > 0 ? '#ff3a20' : '#2a0a04') : 'rgba(14,15,10,.9)';
      g.fillRect(-6, -6, 12, 12);
      g.strokeStyle = col; g.lineWidth = 2; g.strokeRect(-6, -6, 12, 12);
      g.restore();
      if (gr) { g.font = `10px ${STENCIL}`; g.fillStyle = col; g.textAlign = 'center'; g.fillText(gr.name + (gr.slots.findIndex(s => s.dev === d) + 1), x, y + 3.5); g.textAlign = 'left'; }
      if (view.s > 0.04 || d === hoverDev) label(d.item.name, x, y - 11, '#efe8d8', 10);
    }
  }
  function cross(x, y, col) { g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); g.moveTo(x - 5, y - 5); g.lineTo(x + 5, y + 5); g.moveTo(x + 5, y - 5); g.lineTo(x - 5, y + 5); g.stroke(); }

  function drawFleet(st) {
    for (const d of st.fleet.list) {
      const x = SX(d.pos.x), y = SY(d.pos.z);
      const left = d.plan.dropT - d.t;
      if (!d.dropped && !d.cancelled) {
        g.strokeStyle = 'rgba(116,192,67,.7)'; g.setLineDash([2, 4]); g.lineWidth = 1.2;
        g.beginPath(); g.moveTo(x, y); g.lineTo(SX(d.x), SY(d.z)); g.stroke(); g.setLineDash([]);
        g.strokeStyle = '#74c043'; g.lineWidth = 1.5; g.strokeRect(SX(d.x) - 5, SY(d.z) - 5, 10, 10);
        label(`ETA ${fmtClock(left)}`, SX(d.x), SY(d.z) + 18, '#b7e69a', 10);
      }
      g.save(); g.translate(x, y); g.rotate(-d.heading);
      g.strokeStyle = '#b7e69a'; g.fillStyle = 'rgba(14,15,10,.85)'; g.lineWidth = 1.5;
      if (d.kind === 'heli') {
        g.beginPath(); g.arc(0, 0, 6, 0, Math.PI * 2); g.fill(); g.stroke();
        g.beginPath(); g.moveTo(-8, -8); g.lineTo(8, 8); g.moveTo(8, -8); g.lineTo(-8, 8); g.moveTo(0, 6); g.lineTo(0, 13); g.stroke();
      } else {
        g.beginPath(); g.moveTo(0, -9); g.lineTo(0, 9); g.moveTo(-11, -1); g.lineTo(11, -1); g.moveTo(-4, 8); g.lineTo(4, 8); g.stroke();
      }
      g.restore();
    }
  }
  function drawPlayers(st) {
    for (const j of st.jeeps) {
      if (j.parked && view.s < 0.3) continue;
      g.save(); g.translate(SX(j.x), SY(j.z)); g.rotate(-j.yaw);
      g.fillStyle = 'rgba(79,86,50,.95)'; g.strokeStyle = CREW_COLORS[j.slot % CREW_COLORS.length]; g.lineWidth = 1.5;
      const k = Math.max(1, 3.9 * view.s / 7);
      g.fillRect(-3.5 * k, -6 * k, 7 * k, 12 * k); g.strokeRect(-3.5 * k, -6 * k, 7 * k, 12 * k);
      g.restore();
    }
    for (const p of st.crew) {
      const x = SX(p.x), y = SY(p.z), col = CREW_COLORS[p.slot % CREW_COLORS.length];
      if (p.dead) { cross(x, y, col); label(p.name + ' · KIA', x, y - 10, col, 10); continue; }
      g.save(); g.translate(x, y); g.rotate(-p.yaw);
      g.fillStyle = col; g.strokeStyle = '#0e0f0a'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(0, -9); g.lineTo(6, 6); g.lineTo(0, 3); g.lineTo(-6, 6); g.closePath(); g.fill(); g.stroke();
      g.restore();
      label(p.me ? 'YOU' : p.name, x, y + 18, col, 10);
    }
  }

  // what an order at the cursor would do
  function orderInfo(st, x, z) {
    if (Math.hypot(x, z) > WORLD_R * 0.6) return { bad: 'OUTSIDE THE RANGE' };
    if (noBuild(x, z)) return { bad: 'NO-GO · THE BASE AND THE BUNKER ARE OFF LIMITS' };
    const kind = kindFor(x, z);
    const why = st.fleet.canOrder(kind);
    return { kind, eta: etaFor(x, z), busy: why };
  }
  // rockets point away from the bunker unless turned with Q / E
  function orderYaw(x, z) { return heading != null ? heading : Math.atan2(-x, -z); }
  function drawHover(st) {
    if (!hover.on || drag?.moved) return;
    const x = hover.x, z = hover.z, sx = hover.sx, sy = hover.sy;
    const info = orderInfo(st, x, z);
    const it = st.selected;
    if (!info.bad) {
      drawRings(x, z, st.selB, 0.75, st.wind, isNuke(it));
      if (it.kind === 'rocket') {
        const yaw = orderYaw(x, z);
        const key = `${it.id}|${Math.round(x)}|${Math.round(z)}|${yaw.toFixed(2)}|${st.elevOf(it)}`;
        if (key !== ghostKey && performance.now() - ghostT > 90) {
          ghostKey = key; ghostT = performance.now();
          ghostFlight = predictFlight(it.rocket, new THREE.Vector3(x, groundHeight(x, z), z), yaw, st.elevOf(it));
        }
        if (ghostFlight) {
          const pts = ghostFlight.points, n = pts.length, step = Math.max(1, Math.floor(n / 150));
          g.strokeStyle = 'rgba(255,176,96,.7)'; g.setLineDash([4, 4]); g.lineWidth = 1.2;
          g.beginPath(); g.moveTo(SX(pts[0].x), SY(pts[0].z));
          for (let i = step; i < n; i += step) g.lineTo(SX(pts[i].x), SY(pts[i].z));
          g.stroke(); g.setLineDash([]);
          const ip = ghostFlight.impact;
          drawRings(ip.x, ip.z, st.selB, 0.6, st.wind, isNuke(it));
          cross(SX(ip.x), SY(ip.z), '#ffb060');
        }
      }
    }
    // crosshair and readout
    g.strokeStyle = info.bad ? 'rgba(229,58,36,.9)' : 'rgba(239,232,216,.8)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(sx - 14, sy); g.lineTo(sx - 4, sy); g.moveTo(sx + 4, sy); g.lineTo(sx + 14, sy); g.moveTo(sx, sy - 14); g.lineTo(sx, sy - 4); g.moveTo(sx, sy + 4); g.lineTo(sx, sy + 14); g.stroke();
    const me = st.me;
    const lines = [
      `${km(Math.hypot(x, z))} FROM BUNKER · ${km(Math.hypot(x - me.x, z - me.z))} FROM YOU`,
      info.bad ? info.bad : `${info.kind === 'heli' ? 'HELICOPTER' : 'CARGO PLANE · PARACHUTE'} · ETA ${fmtClock(info.eta)}${info.busy ? ' · ' + info.busy.error + ' (' + fmtClock(info.busy.wait) + ')' : ''}`,
    ];
    if (hoverDev) lines.unshift(`${hoverDev.item.name.toUpperCase()} · RMB LINK · F RECALL`);
    g.font = `11px ${MONO}`;
    const tw = Math.max(...lines.map(l => g.measureText(l).width)) + 14;
    let bx = sx + 18, by = sy + 18;
    if (bx + tw > W - 10) bx = sx - 18 - tw;
    if (by + lines.length * 15 + 8 > H - 10) by = sy - 18 - lines.length * 15 - 8;
    g.fillStyle = 'rgba(14,15,10,.82)'; g.fillRect(bx, by, tw, lines.length * 15 + 8);
    g.strokeStyle = info.bad ? 'rgba(229,58,36,.8)' : 'rgba(217,199,161,.35)'; g.strokeRect(bx + 0.5, by + 0.5, tw - 1, lines.length * 15 + 7);
    lines.forEach((l, i) => { g.fillStyle = i === lines.length - 1 && info.bad ? '#ff9c8c' : i === lines.length - 1 && info.busy ? '#ffe08a' : '#efe8d8'; g.fillText(l, bx + 7, by + 16 + i * 15); });
  }
  function drawWindRose(st) {
    const cx = W - 70, cy = 70, R = 44, w = st.wind;
    g.fillStyle = 'rgba(14,15,10,.78)'; g.beginPath(); g.arc(cx, cy, R + 10, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(217,199,161,.4)'; g.lineWidth = 1; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke();
    g.font = `11px ${STENCIL}`; g.textAlign = 'center'; g.fillStyle = '#ff7a1a';
    g.fillText('N', cx, cy - R + 13); g.fillStyle = 'rgba(239,232,216,.7)'; g.fillText('S', cx, cy + R - 5); g.fillText('E', cx + R - 9, cy + 4); g.fillText('W', cx - R + 9, cy + 4);
    // arrow: where the wind (and the smoke and fallout) goes
    const a = Math.atan2(w.dir.y, w.dir.x), L = R * 0.72;
    g.save(); g.translate(cx, cy); g.rotate(a);
    g.strokeStyle = '#efe8d8'; g.fillStyle = '#efe8d8'; g.lineWidth = 2.5;
    g.beginPath(); g.moveTo(-L, 0); g.lineTo(L - 8, 0); g.stroke();
    g.beginPath(); g.moveTo(L, 0); g.lineTo(L - 12, -6); g.lineTo(L - 12, 6); g.closePath(); g.fill();
    g.restore();
    const from = (Math.atan2(-w.dir.x, w.dir.y) * 180 / Math.PI + 360) % 360;
    g.font = `11px ${MONO}`; g.fillStyle = '#efe8d8';
    g.fillText(`WIND ${w.speed.toFixed(1)} m/s`, cx, cy + R + 24);
    g.fillStyle = 'rgba(239,232,216,.6)'; g.fillText(`FROM ${String(Math.round(from)).padStart(3, '0')}°`, cx, cy + R + 38);
    g.textAlign = 'left';
  }
  function drawScale() {
    const len = nice(140 / view.s), px = len * view.s, x = 24, y = H - 34;
    g.fillStyle = 'rgba(14,15,10,.78)'; g.fillRect(x - 8, y - 18, px + 16, 30);
    g.strokeStyle = '#efe8d8'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(x, y - 4); g.lineTo(x, y + 4); g.lineTo(x + px, y + 4); g.lineTo(x + px, y - 4); g.stroke();
    g.font = `11px ${MONO}`; g.fillStyle = '#efe8d8'; g.fillText(km(len), x + 2, y - 6);
  }

  // ---------- side panel ----------
  function renderSide(st) {
    const it = st.selected, eco = st.eco;
    const stock = eco.stockOf(it), locked = !eco.unlocked(it);
    const stockTxt = locked ? '🔒 LOCKED' : eco.sandbox ? 'SANDBOX · FREE' : stock === Infinity ? 'FREE KIT' : stock ? `×${stock} IN STOCK` : 'NONE IN STOCK · BUY AT THE QUARTERMASTER';
    const helis = st.fleet.helis.filter(x => !x.busy).length;
    const rw = st.fleet.runwayBusyFor();
    $('tmItem').textContent = it.name;
    $('tmYield').textContent = P.fmtYield(it.yieldKg);
    $('tmStock').textContent = stockTxt;
    $('tmStock').className = locked || !stock ? 'bad' : '';
    $('tmRings').textContent = `${P.fmtDist(st.selB.redR)} lethal · ${P.fmtDist(st.selB.yellowR)} injury`;
    $('tmHelis').textContent = `${helis}/3 ON THE PADS`;
    $('tmPlane').textContent = rw > 0 ? `TAXIING · ${fmtClock(rw)}` : 'READY ON THE RUNWAY';
    $('tmHeading').textContent = it.kind === 'rocket' ? (heading == null ? 'AWAY FROM BASE (AUTO)' : `${String(Math.round(((-heading * 180 / Math.PI) % 360 + 360) % 360)).padStart(3, '0')}°`) : '—';
    $('tmRingMode').textContent = rings.toUpperCase();
    // the launch-angle strip (rockets only): the angle, a needle, the range and the flight time
    const gi = st.gauge;
    $('tmElevRow').classList.toggle('hidden', !gi);
    if (gi) {
      $('tmElev').textContent = `${gi.elev}°`;
      $('tmElevNeedle').style.transform = `rotate(-${gi.elev}deg)`;
      $('tmElevInfo').textContent = `RANGE ${P.fmtDist(gi.range)} · FLIGHT ${gi.time.toFixed(1)} s`;
    }
    // group chips
    const chips = $('tmGroups');
    chips.innerHTML = '';
    st.devices.groups.forEach((gr, i) => {
      const b = document.createElement('button');
      b.className = 'chip' + (i === st.current ? ' on' : '') + (gr.slots.length ? ' has' : '');
      b.style.color = gr.css; b.textContent = gr.name; b.title = `Group ${gr.name} · ${gr.slots.length} linked`;
      b.onclick = () => h.onGroup(i);
      chips.appendChild(b);
    });
    // flights
    const fl = $('tmFlights');
    fl.innerHTML = '';
    if (!st.fleet.list.length) fl.innerHTML = '<div class="tm-none">No aircraft out.</div>';
    for (const d of st.fleet.list) {
      const row = document.createElement('div');
      row.className = 'tm-flight';
      const name = st.itemName(d.item);
      const what = d.cancelled ? 'CANCELLED · RETURNING' : d.dropped ? (d.kind === 'heli' ? 'DELIVERED · RETURNING' : 'DELIVERED') : (d.kind === 'plane' && d.t >= d.plan.releaseT ? 'UNDER CANOPY · ' : 'ETA ') + fmtClock(d.plan.dropT - d.t);
      row.innerHTML = `<i class="${d.kind}"></i><b></b><span></span>`;
      row.querySelector('b').textContent = name;
      row.querySelector('span').textContent = what;
      row.onclick = () => centre(d.pos.x, d.pos.z);
      fl.appendChild(row);
    }
  }

  // ---------- input ----------
  let hoverDev = null;
  function devAt(sx, sy) {
    const st = h.state();
    let best = null, bd = 14;
    for (const d of st.devices.list) {
      if (d.fired) continue;
      const dd = Math.hypot(SX(d.pos.x) - sx, SY(d.pos.z) - sy);
      if (dd < bd) { bd = dd; best = d; }
    }
    return best;
  }
  cv.addEventListener('mousemove', (e) => {
    const r = cv.getBoundingClientRect();
    hover.on = true; hover.sx = e.clientX - r.left; hover.sy = e.clientY - r.top;
    hover.x = WX(hover.sx); hover.z = WZ(hover.sy);
    hoverDev = devAt(hover.sx, hover.sy);
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) > 5) drag.moved = true;
      if (drag.moved) { view.cx = drag.cx - dx / view.s; view.cz = drag.cz - dy / view.s; terrDue = performance.now() + 160; }
    }
  });
  cv.addEventListener('mouseleave', () => { hover.on = false; hoverDev = null; });
  cv.addEventListener('mousedown', (e) => {
    e.preventDefault();
    drag = { x: e.clientX, y: e.clientY, cx: view.cx, cz: view.cz, moved: false, button: e.button };
  });
  addEventListener('mouseup', (e) => {
    if (!drag || !open) { drag = null; return; }
    const d = drag; drag = null;
    if (d.moved) return;
    const r = cv.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top;
    if (d.button === 2) { const dev = devAt(sx, sy); if (dev) h.onLink(dev); return; }
    if (d.button === 0) {
      const x = WX(sx), z = WZ(sy);
      h.onOrder(x, z, orderYaw(x, z));
    }
  });
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = cv.getBoundingClientRect();
    zoomAt(e.deltaY < 0 ? 1.25 : 0.8, e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });
  $('tmClose').onclick = () => h.onClose();
  $('tmMe').onclick = () => { const st = h.state(); centre(st.me.x, st.me.z); };
  $('tmBase').onclick = () => { centre(0, 300); view.s = 0.6; terrDue = performance.now(); };
  $('tmRingBtn').onclick = () => { rings = rings === 'all' ? 'group' : rings === 'group' ? 'off' : 'all'; sideT = 0; };
  $('tmAuto').onclick = () => { heading = null; sideT = 0; };
  $('tmElevUp').onclick = () => { h.onElev(5); sideT = 0; };
  $('tmElevDown').onclick = () => { h.onElev(-5); sideT = 0; };

  function resize() {
    dpr = Math.min(2, devicePixelRatio || 1);
    const r = cv.getBoundingClientRect();
    W = r.width; H = r.height;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    terrDue = performance.now();
  }
  addEventListener('resize', () => { if (open) resize(); });

  // keys while the map is open: returns true when the map used the key
  function key(e) {
    if (e.type === 'keyup') { keys.delete(e.code); return true; }
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) { keys.add(e.code); e.preventDefault(); return true; }
    if (e.repeat && !['Equal', 'Minus', 'NumpadAdd', 'NumpadSubtract', 'KeyQ', 'KeyE'].includes(e.code)) return ['KeyM', 'Escape'].includes(e.code);
    switch (e.code) {
      case 'KeyM': case 'Escape': h.onClose(); return true;
      case 'Equal': case 'NumpadAdd': zoomAt(1.25, W / 2, H / 2); return true;
      case 'Minus': case 'NumpadSubtract': zoomAt(0.8, W / 2, H / 2); return true;
      case 'KeyC': { const st = h.state(); centre(st.me.x, st.me.z); return true; }
      case 'KeyZ': rings = rings === 'all' ? 'group' : rings === 'group' ? 'off' : 'all'; sideT = 0; return true;
      case 'KeyQ': case 'KeyE': {
        const st = h.state();
        if (st.selected.kind !== 'rocket') return true;
        if (heading == null) heading = hover.on ? orderYaw(hover.x, hover.z) : 0;
        heading += (e.code === 'KeyQ' ? 1 : -1) * Math.PI / 24;
        sideT = 0;
        return true;
      }
      case 'KeyF': if (hoverDev) h.onRecall(hoverDev); return true;
      // v1.5: the rocket's launch angle works on the map too
      case 'BracketLeft': case 'BracketRight': h.onElev(e.code === 'BracketRight' ? 5 : -5); sideT = 0; return true;
    }
    return false;
  }

  return {
    isOpen: () => open,
    open() {
      open = true;
      root.classList.remove('hidden');
      resize();
      const st = h.state();
      centre(st.me.x, st.me.z);
      renderTerrain();
      sideT = 0;
    },
    close() { open = false; root.classList.add('hidden'); keys.clear(); drag = null; },
    draw, key,
  };
}
