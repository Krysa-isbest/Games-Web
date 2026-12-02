// Part 8: sounds. Every sound is made on the fly with Web Audio, so the game needs no sound files.
// To use your own sound instead, put e.g. boom.mp3 in the sounds folder and add its name to sounds/list.txt.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const SOUND_NAMES = ['boom', 'nuke', 'crack', 'glass', 'rumble', 'thud', 'punch', 'swish', 'whoosh', 'pickup', 'drop', 'ding',
  'honk', 'clang', 'zap', 'flash', 'ring', 'tick', 'beep', 'siren', 'rip', 'rummage', 'rattle', 'step', 'ghost', 'oof', 'win', 'lose', 'crackle'];

export function initSound(getVol) {
  let ctx = null, out = null, lp = null, noise = null, voices = 0;
  const lis = { x: 0, y: 0, z: 0, rx: 1, rz: 0 };
  const lastAt = {}, custom = {};

  // browsers only allow sound after a click or key press
  function unlock() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return;
    try { ctx = new AC(); } catch (e) { ctx = null; return; }
    out = ctx.createGain(); out.gain.value = getVol();
    lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 20000;   // slow motion muffles everything
    const comp = ctx.createDynamicsCompressor();   // big blasts don't crackle the speakers
    comp.threshold.value = -14; comp.ratio.value = 6;
    out.connect(lp); lp.connect(comp); comp.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    loadCustom();
  }
  async function loadCustom() {
    try {
      const r = await fetch('sounds/list.txt');
      if (!r.ok) return;
      const names = (await r.text()).split(/\s+/).map(s => s.replace(/\.mp3$/i, '').trim()).filter(n => SOUND_NAMES.includes(n));
      for (const n of names) {
        try { const b = await (await fetch(`sounds/${n}.mp3`)).arrayBuffer(); custom[n] = await ctx.decodeAudioData(b); } catch (e) { /* missing or broken file: keep the made-up one */ }
      }
    } catch (e) { /* no list: every sound is made up */ }
  }

  // ---------- Building blocks ----------
  function src(dest, t0, dur, rate = 1) {
    const s = ctx.createBufferSource(); s.buffer = noise; s.playbackRate.value = rate; s.connect(dest);
    s.start(t0, Math.random() * 1.5, dur + 0.05); return s;
  }
  function filt(type, freq, q, dest) {
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; if (q) f.Q.value = q; f.connect(dest); return f;
  }
  // a quick rise and a fading tail
  function env(dest, t0, a, peak, dur) {
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + a); g.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.max(a + 0.01, dur));
    g.connect(dest); return g;
  }
  // rise, stay, then fade
  function hold(dest, t0, a, peak, until, end) {
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(peak, t0 + a);
    g.gain.setValueAtTime(peak, t0 + until); g.gain.exponentialRampToValueAtTime(0.0001, t0 + end);
    g.connect(dest); return g;
  }
  function osc(type, f0, f1, t0, dur, dest) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t0);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    o.connect(dest); o.start(t0); o.stop(t0 + dur + 0.05); return o;
  }
  const rnd = (a, b) => a + Math.random() * (b - a);

  // ---------- The sounds: each draws into voice v from time t, returns how long it lasts ----------
  const R = {
    boom: { range: 160, gap: 0.03, fn(v, t, o) {
      const s = clamp(o.size || 1, 0.3, 4), dur = 0.7 + s * 0.5;
      const f = filt('lowpass', 2600, 0.7, env(v, t, 0.004, 0.9, dur));
      f.frequency.setValueAtTime(2400 + s * 500, t); f.frequency.exponentialRampToValueAtTime(80, t + dur);
      src(f, t, dur, 0.9);
      osc('sine', 120, 30, t, 0.6 + s * 0.15, env(v, t, 0.003, 1.0, 0.6 + s * 0.2));
      if (s > 1.4) src(filt('lowpass', 170, 0.5, env(v, t + 0.05, 0.25, 0.6, dur + 1.6)), t + 0.05, dur + 1.6, 0.6);
      return dur + (s > 1.4 ? 1.7 : 0);
    } },
    nuke: { range: 400, gap: 1, fn(v, t) {
      R.boom.fn(v, t, { size: 4 });
      src(filt('lowpass', 120, 0.5, hold(v, t, 0.6, 0.8, 2.5, 6)), t, 6, 0.5);
      osc('sine', 55, 22, t, 4, hold(v, t, 0.1, 0.7, 1.5, 4));
      return 6;
    } },
    crack: { range: 45, gap: 0.025, fn(v, t) {
      const d = rnd(0.05, 0.12);
      src(filt('bandpass', rnd(900, 2700), 1.2, env(v, t, 0.002, 0.5, d)), t, d, rnd(0.8, 1.3));
      osc('triangle', rnd(180, 300), 70, t, d, env(v, t, 0.002, 0.22, d));
      return d;
    } },
    crackle: { range: 22, gap: 0.05, fn(v, t) { const d = rnd(0.02, 0.05); src(filt('bandpass', rnd(1500, 4000), 1.5, env(v, t, 0.001, 0.25, d)), t, d); return d; } },
    glass: { range: 50, gap: 0.04, fn(v, t) {
      src(filt('highpass', 3500, 0.7, env(v, t, 0.002, 0.35, 0.18)), t, 0.18);
      for (let n = 0; n < 5; n++) { const t0 = t + Math.random() * 0.07, d = rnd(0.12, 0.42); osc('sine', rnd(2400, 6600), 0, t0, d, env(v, t0, 0.002, 0.11, d)); }
      return 0.5;
    } },
    rumble: { range: 120, gap: 1.0, fn(v, t, o) {
      const s = clamp(o.size || 1, 0.5, 3), d = 1.6 + s;
      src(filt('lowpass', 150, 0.6, hold(v, t, 0.25, 0.75, d * 0.4, d)), t, d, 0.6);
      for (let n = 0; n < 4 + s * 3; n++) R.crack.fn(v, t + Math.random() * d * 0.7);
      return d;
    } },
    thud: { range: 30, gap: 0.05, fn(v, t) {
      osc('sine', 95, 45, t, 0.16, env(v, t, 0.003, 0.7, 0.18));
      src(filt('lowpass', 500, 0.7, env(v, t, 0.002, 0.4, 0.1)), t, 0.1);
      return 0.2;
    } },
    punch: { range: 30, gap: 0.05, fn(v, t) {
      src(filt('lowpass', 900, 1, env(v, t, 0.002, 0.8, 0.09)), t, 0.09);
      osc('sine', 170, 60, t, 0.12, env(v, t, 0.002, 0.8, 0.13));
      return 0.15;
    } },
    swish: { range: 20, gap: 0.05, fn(v, t) {
      const f = filt('bandpass', 600, 1.5, env(v, t, 0.04, 0.3, 0.18)); f.frequency.setValueAtTime(600, t); f.frequency.exponentialRampToValueAtTime(2400, t + 0.18);
      src(f, t, 0.2); return 0.2;
    } },
    whoosh: { range: 30, gap: 0.05, fn(v, t) {
      const f = filt('bandpass', 300, 1.2, env(v, t, 0.06, 0.4, 0.32)); f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(1400, t + 0.3);
      src(f, t, 0.34); return 0.34;
    } },
    pickup: { range: 20, gap: 0.05, fn(v, t) {
      osc('sine', 620, 0, t, 0.06, env(v, t, 0.004, 0.18, 0.07));
      osc('sine', 930, 0, t + 0.06, 0.08, env(v, t + 0.06, 0.004, 0.18, 0.1));
      return 0.18;
    } },
    drop: { range: 20, gap: 0.05, fn(v, t) { osc('triangle', 260, 150, t, 0.1, env(v, t, 0.004, 0.25, 0.12)); return 0.13; } },
    ding: { range: 25, gap: 0.1, fn(v, t) {
      osc('sine', 1320, 0, t, 0.8, env(v, t, 0.004, 0.22, 0.8));
      osc('sine', 1980, 0, t, 0.5, env(v, t, 0.004, 0.1, 0.5));
      return 0.8;
    } },
    honk: { range: 60, gap: 0.6, fn(v, t, o) {
      const p = o.pitch || 1, f = filt('lowpass', 1500, 0.8, hold(v, t, 0.01, 0.22, 0.28, 0.36));
      osc('square', 350 * p, 0, t, 0.36, f); osc('square', 440 * p, 0, t, 0.36, f);
      return 0.4;
    } },
    clang: { range: 50, gap: 0.08, fn(v, t, o) {
      const p = o.pitch || 1;
      for (const fr of [310, 521, 873, 1190, 1630]) { const d = rnd(0.4, 1.1); osc('sine', fr * p, 0, t, d, env(v, t, 0.002, 0.16, d)); }
      src(filt('highpass', 1500, 0.7, env(v, t, 0.001, 0.4, 0.06)), t, 0.06);
      return 1.1;
    } },
    zap: { range: 45, gap: 0.08, fn(v, t) {
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      for (let n = 0; n < 8; n++) o.frequency.setValueAtTime(rnd(60, 220), t + n * 0.04);
      const g = env(v, t, 0.005, 0.3, 0.34); o.connect(filt('bandpass', 1800, 2, g)); o.start(t); o.stop(t + 0.36);
      src(filt('highpass', 4000, 0.7, env(v, t, 0.002, 0.25, 0.25)), t, 0.25);
      return 0.36;
    } },
    flash: { range: 90, gap: 0.05, fn(v, t) {
      src(filt('highpass', 700, 0.7, env(v, t, 0.002, 1, 0.35)), t, 0.35);
      osc('sine', 200, 60, t, 0.2, env(v, t, 0.002, 0.7, 0.22));
      return 0.4;
    } },
    ring: { range: 0, gap: 1, fn(v, t) { osc('sine', 4800, 0, t, 3, hold(v, t, 0.05, 0.06, 0.6, 3)); return 3; } },
    tick: { range: 25, gap: 0.05, fn(v, t) { osc('square', 1700, 0, t, 0.025, env(v, t, 0.001, 0.14, 0.03)); return 0.04; } },
    beep: { range: 25, gap: 0.1, fn(v, t) { osc('sine', 1050, 0, t, 0.09, env(v, t, 0.003, 0.2, 0.1)); return 0.1; } },
    siren: { range: 0, gap: 1, fn(v, t) {
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(520, t);
      for (let n = 1; n <= 4; n++) o.frequency.linearRampToValueAtTime(n % 2 ? 880 : 520, t + n * 0.4);
      o.connect(hold(v, t, 0.05, 0.28, 1.5, 1.8)); o.start(t); o.stop(t + 1.85);
      return 1.85;
    } },
    rip: { range: 25, gap: 0.1, fn(v, t) {
      for (let n = 0; n < 6; n++) { const t0 = t + n * 0.045; src(filt('bandpass', rnd(2000, 3500), 0.9, env(v, t0, 0.003, 0.4, 0.04)), t0, 0.045); }
      return 0.3;
    } },
    rummage: { range: 25, gap: 0.3, fn(v, t) {
      for (let n = 0; n < 5; n++) { const t0 = t + n * 0.11 + Math.random() * 0.04; src(filt('lowpass', rnd(500, 900), 0.8, env(v, t0, 0.005, 0.45, 0.08)), t0, 0.09); }
      R.clang.fn(v, t + 0.55, { pitch: 0.55 });
      return 1.2;
    } },
    rattle: { range: 20, gap: 0.04, fn(v, t) {
      src(filt('bandpass', 3000, 2, env(v, t, 0.001, 0.12, 0.03)), t, 0.03);
      src(filt('bandpass', 2300, 2, env(v, t + 0.05, 0.001, 0.08, 0.03)), t + 0.05, 0.03);
      return 0.09;
    } },
    step: { range: 15, gap: 0.08, fn(v, t) {
      src(filt('lowpass', 380, 0.7, env(v, t, 0.002, 0.18, 0.06)), t, 0.06, rnd(0.7, 1.1));
      return 0.07;
    } },
    ghost: { range: 0, gap: 1, fn(v, t) {
      const o = ctx.createOscillator(), lfo = ctx.createOscillator(), lg = ctx.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(330, t); o.frequency.exponentialRampToValueAtTime(150, t + 1.4);
      lfo.frequency.value = 6; lg.gain.value = 14; lfo.connect(lg); lg.connect(o.frequency);
      o.connect(hold(v, t, 0.1, 0.22, 1.0, 1.5)); o.start(t); lfo.start(t); o.stop(t + 1.55); lfo.stop(t + 1.55);
      return 1.55;
    } },
    oof: { range: 25, gap: 0.15, fn(v, t) {
      osc('sawtooth', 190, 105, t, 0.2, filt('bandpass', 650, 3, hold(v, t, 0.01, 0.35, 0.1, 0.22)));
      return 0.22;
    } },
    win: { range: 0, gap: 2, fn(v, t) {
      [523, 659, 784, 1047].forEach((f, n) => { const t0 = t + n * 0.13, d = n === 3 ? 0.7 : 0.25; osc('triangle', f, 0, t0, d, env(v, t0, 0.005, 0.25, d)); });
      return 1.2;
    } },
    lose: { range: 0, gap: 2, fn(v, t) {
      [392, 330, 262, 196].forEach((f, n) => { const t0 = t + n * 0.2, d = n === 3 ? 0.9 : 0.3; osc('triangle', f, 0, t0, d, env(v, t0, 0.005, 0.22, d)); });
      return 1.6;
    } },
  };

  // ---------- Playing ----------
  // pos: where it happens (null = right at you); opts: size, pitch, vol
  function play(name, pos = null, opts = {}) {
    if (!ctx || ctx.state !== 'running') return;
    const r = R[name]; if (!r) return;
    const now = ctx.currentTime;
    if (now - (lastAt[name] || -9) < r.gap) return;
    if (voices > 30) return;
    let g = opts.vol ?? 1, pan = 0, far = 0;
    if (pos && r.range > 0) {
      const dx = pos.x - lis.x, dy = (pos.y || 0) - lis.y, dz = pos.z - lis.z, d = Math.hypot(dx, dy, dz);
      if (d > r.range) return;
      g *= Math.pow(1 - d / r.range, 2);
      pan = d > 0.6 ? clamp((dx * lis.rx + dz * lis.rz) / d, -1, 1) * 0.8 : 0;
      far = d / r.range;
    }
    if (g < 0.004) return;
    lastAt[name] = now;
    const v = ctx.createGain(); v.gain.value = g;
    const tone = filt('lowpass', 400 + 19000 * Math.pow(1 - far, 2), 0.5, v);   // far away loses its highs
    let tail = v;
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; v.connect(p); tail = p; }
    tail.connect(out);
    let dur;
    if (custom[name]) {
      const s = ctx.createBufferSource(); s.buffer = custom[name]; s.playbackRate.value = opts.pitch || 1;
      s.connect(tone); s.start(now); dur = custom[name].duration;
    } else dur = r.fn(tone, now + 0.005, opts) || 0.5;
    voices++;
    setTimeout(() => { voices--; try { tone.disconnect(); v.disconnect(); } catch (e) { /* already gone */ } }, (dur + 0.3) * 1000);
  }
  // where the ears are: the camera, and which way is right
  function listen(p, right) {
    lis.x = p.x; lis.y = p.y; lis.z = p.z; lis.rx = right.x; lis.rz = right.z;
    if (out) out.gain.value = getVol();
  }
  // 0 = clear, 1 = heavily muffled (slow motion)
  function muffle(a) { if (lp) lp.frequency.setTargetAtTime(20000 * Math.pow(0.03, clamp(a, 0, 1)), ctx.currentTime, 0.05); }

  return { unlock, play, listen, muffle };
}
