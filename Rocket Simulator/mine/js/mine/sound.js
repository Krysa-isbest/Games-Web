// The mine's sound (Web Audio, no files). Blasts are short and sharp, then the tunnel answers: a long convolution
// tail plus a repeating delay echo that rings down the drifts. Outside there is wind and one far echo off the
// valley. Small sounds: the pick, the plunger, wire, coins, footsteps, the cart, water drips.
export class MineSound {
  constructor() { this.ctx = null; this.volume = 0.8; this.inside = 0; }

  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = ctx.createGain(); this.master.gain.value = this.volume;
    this.muffle = ctx.createBiquadFilter(); this.muffle.type = 'lowpass'; this.muffle.frequency.value = 20000;
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -16; this.comp.ratio.value = 6; this.comp.attack.value = 0.003; this.comp.release.value = 0.35;
    this.master.connect(this.muffle).connect(this.comp).connect(ctx.destination);
    // noise
    const len = ctx.sampleRate * 4;
    this.white = ctx.createBuffer(1, len, ctx.sampleRate);
    this.brown = ctx.createBuffer(1, len, ctx.sampleRate);
    const w = this.white.getChannelData(0), b = this.brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const x = Math.random() * 2 - 1; w[i] = x; last = (last + 0.02 * x) / 1.02; b[i] = last * 3.5; }
    // the tunnel: a long tail with early reflections, and a delay loop for the ringing echoes
    this.verb = ctx.createConvolver();
    this.verb.buffer = this.impulse(3.6, [0.07, 0.16, 0.29, 0.47, 0.71, 1.02]);
    this.verbIn = ctx.createGain(); this.verbIn.gain.value = 0;
    this.verbIn.connect(this.verb).connect(this.master);
    this.echoIn = ctx.createGain(); this.echoIn.gain.value = 0;
    const d = ctx.createDelay(2); d.delayTime.value = 0.36;
    const fb = ctx.createGain(); fb.gain.value = 0.48;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1500;
    this.echoIn.connect(d); d.connect(lp).connect(fb).connect(d);
    const eo = ctx.createGain(); eo.gain.value = 0.7; lp.connect(eo).connect(this.master);
    // the valley echo outside: one late, soft repeat
    this.farIn = ctx.createGain(); this.farIn.gain.value = 0;
    const fd = ctx.createDelay(3); fd.delayTime.value = 1.15;
    const flp = ctx.createBiquadFilter(); flp.type = 'lowpass'; flp.frequency.value = 900;
    const fg = ctx.createGain(); fg.gain.value = 0.35;
    this.farIn.connect(fd).connect(flp).connect(fg).connect(this.master);
    // beds: wind (outside) and a low room tone (inside)
    const wind = this.noise(this.brown, true);
    const wf = ctx.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 420; wf.Q.value = 0.5;
    this.windG = ctx.createGain(); this.windG.gain.value = 0.05;
    wind.connect(wf).connect(this.windG).connect(this.master); wind.start();
    const room = this.noise(this.brown, true);
    const rf = ctx.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 120;
    this.roomG = ctx.createGain(); this.roomG.gain.value = 0;
    room.connect(rf).connect(this.roomG).connect(this.master); room.start(0, 1.3);
    // the cart's rumble, driven by its speed
    const cart = this.noise(this.brown, true);
    const cf = ctx.createBiquadFilter(); cf.type = 'bandpass'; cf.frequency.value = 160; cf.Q.value = 0.8;
    this.cartG = ctx.createGain(); this.cartG.gain.value = 0;
    cart.connect(cf).connect(this.cartG).connect(this.master); cart.connect(this.verbIn); cart.start(0, 2.1);
    this.dripT = 2;
  }

  impulse(sec, taps) {
    const ctx = this.ctx, n = Math.floor(ctx.sampleRate * sec);
    const buf = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const a = buf.getChannelData(ch);
      for (let i = 0; i < n; i++) { const t = i / ctx.sampleRate; a[i] = (Math.random() * 2 - 1) * Math.pow(1 - t / sec, 3.2) * 0.35; }
      for (const tp of taps) {
        const i0 = Math.floor((tp + (ch ? 0.011 : 0)) * ctx.sampleRate);
        for (let i = 0; i < 400 && i0 + i < n; i++) a[i0 + i] += (Math.random() * 2 - 1) * Math.exp(-i / 90) * 0.9 * (1 - tp / sec);
      }
    }
    return buf;
  }

  noise(buf, loop = false) { const s = this.ctx.createBufferSource(); s.buffer = buf; s.loop = loop; return s; }
  setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; }

  // 0 outside .. 1 deep inside
  setInside(f) {
    this.inside = f;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.windG.gain.setTargetAtTime(0.05 * (1 - f) + 0.006, t, 0.3);
    this.roomG.gain.setTargetAtTime(0.05 * f, t, 0.3);
  }

  // a burst of filtered noise; send: how much goes into the tunnel echo
  burst({ buf = 'white', type = 'lowpass', f = 1000, q = 0.7, f2 = null, a = 0.002, len = 0.3, peak = 0.3, at = 0, verb = 0, echo = 0, far = 0, rate = 1 }) {
    if (!this.ctx) return;
    const ctx = this.ctx, now = ctx.currentTime + 0.005 + at;
    const s = this.noise(buf === 'white' ? this.white : this.brown);
    s.playbackRate.value = rate;
    const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, now); fl.Q.value = q;
    if (f2) fl.frequency.exponentialRampToValueAtTime(f2, now + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), now + a);
    g.gain.exponentialRampToValueAtTime(0.0001, now + a + len);
    s.connect(fl).connect(g).connect(this.master);
    if (verb) { const v = ctx.createGain(); v.gain.value = verb; g.connect(v).connect(this.verbIn); this.verbIn.gain.value = 1; }
    if (echo) { const e = ctx.createGain(); e.gain.value = echo; g.connect(e).connect(this.echoIn); this.echoIn.gain.value = 1; }
    if (far) { const e = ctx.createGain(); e.gain.value = far; g.connect(e).connect(this.farIn); this.farIn.gain.value = 1; }
    s.start(now, Math.random() * 2); s.stop(now + a + len + 0.1);
  }
  tone(f, len, peak, type = 'triangle', at = 0, f2 = null, verb = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx, now = ctx.currentTime + 0.005 + at;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, now);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, now + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(peak, now + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, now + len);
    o.connect(g).connect(this.master);
    if (verb) { const v = ctx.createGain(); v.gain.value = verb; g.connect(v).connect(this.verbIn); this.verbIn.gain.value = 1; }
    o.start(now); o.stop(now + len + 0.05);
  }

  // dist: metres from the listener; power: 1 = one plain stick; inside: is the blast in the tunnel
  blast(dist, power, inside) {
    if (!this.ctx) return;
    const at = dist / 343;
    const loud = Math.min(1.2, (0.6 + 0.25 * Math.log2(1 + power)) * 14 / (10 + dist));
    const tun = inside ? 1 : 0.15;
    this.burst({ f: 2400, type: 'highpass', len: 0.09, peak: loud * 0.9, at, verb: 0.5 * tun, echo: 0.4 * tun, far: 1 - tun });              // crack
    this.burst({ buf: 'brown', f: 900, f2: 120, len: 0.7, peak: loud * 1.3, at, a: 0.004, verb: 0.9 * tun, echo: 0.7 * tun, far: (1 - tun) * 1.2 }); // body
    this.burst({ buf: 'brown', f: 90, len: 2.6, peak: loud * 0.9, at: at + 0.02, a: 0.03, verb: 0.6 * tun });                                    // rumble
    this.tone(55, 0.5, loud * 0.5, 'sine', at, 32);                                                                                              // thump
    // falling rock after
    for (let i = 0; i < 14; i++) {
      this.burst({ f: 1200 + Math.random() * 2600, type: 'bandpass', q: 2, len: 0.05 + Math.random() * 0.08, peak: loud * (0.06 + Math.random() * 0.12), at: at + 0.25 + Math.random() * 1.8, verb: 0.4 * tun });
    }
    // close blasts dull the ears for a moment
    if (dist < 9) {
      const t = this.ctx.currentTime + at;
      this.muffle.frequency.cancelScheduledValues(t);
      this.muffle.frequency.setValueAtTime(dist < 4 ? 300 : 900, t);
      this.muffle.frequency.exponentialRampToValueAtTime(20000, t + (dist < 4 ? 5 : 2.5));
      if (dist < 5) this.tone(3800, 4.5, 0.03, 'sine', at);
    }
  }

  // three hammer knocks on timber
  hammer() { for (let i = 0; i < 3; i++) { this.burst({ buf: 'brown', f: 500, type: 'bandpass', q: 1.2, len: 0.08, peak: 0.22, at: i * 0.22, verb: 0.5 * this.inside }); this.tone(220 + i * 8, 0.06, 0.05, 'triangle', i * 0.22); } }
  // the roof groans: a slow low creak of timber and rock
  creak(v = 1) {
    if (!this.ctx) return;
    const ctx = this.ctx, now = ctx.currentTime + 0.01, len = 0.8 + Math.random() * 1.2;
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    const f0 = 60 + Math.random() * 50;
    o.frequency.setValueAtTime(f0, now); o.frequency.linearRampToValueAtTime(f0 * (0.7 + Math.random() * 0.6), now + len);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 14 + Math.random() * 12;
    const lg = ctx.createGain(); lg.gain.value = 18; lfo.connect(lg).connect(o.frequency);
    const fl = ctx.createBiquadFilter(); fl.type = 'bandpass'; fl.frequency.value = 340; fl.Q.value = 3;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(0.08 * v, now + 0.2); g.gain.exponentialRampToValueAtTime(0.0001, now + len);
    o.connect(fl).connect(g).connect(this.master);
    const vg = ctx.createGain(); vg.gain.value = 0.8; g.connect(vg).connect(this.verbIn); this.verbIn.gain.value = 1;
    o.start(now); lfo.start(now); o.stop(now + len + 0.1); lfo.stop(now + len + 0.1);
    for (let i = 0; i < 3; i++) this.burst({ f: 1500 + Math.random() * 2000, type: 'bandpass', q: 2, len: 0.05, peak: 0.05 * v, at: Math.random() * len, verb: 0.6 });
  }
  hammer1(good) { if (good) { this.burst({ buf: 'brown', f: 600, type: 'bandpass', q: 1.2, len: 0.08, peak: 0.25 }); this.tone(1400, 0.08, 0.05, 'square'); } else { this.tone(900, 0.25, 0.05, 'square', 0, 500); } }
  // the wagon rolls in: hooves, a bell, creaking wheels
  wagon() {
    for (let i = 0; i < 16; i++) this.burst({ buf: 'brown', f: 400, type: 'bandpass', q: 1.5, len: 0.05, peak: 0.06 + i * 0.006, at: i * 0.19 + (i % 2) * 0.07 });
    for (let i = 0; i < 3; i++) this.tone(1320, 0.5, 0.04, 'sine', 0.4 + i * 0.6, 1300);
  }
  pick(ore) {
    this.tone(ore ? 1900 : 2600, 0.12, 0.08, 'square', 0, ore ? 1500 : 2200, 0.5 * this.inside);
    this.burst({ f: 3000, type: 'bandpass', q: 1.5, len: 0.06, peak: 0.16, verb: 0.4 * this.inside });
  }
  plunger() {
    for (let i = 0; i < 6; i++) this.burst({ f: 2500, type: 'bandpass', q: 3, len: 0.02, peak: 0.08, at: i * 0.018 });
    this.burst({ buf: 'brown', f: 300, len: 0.12, peak: 0.25, at: 0.12 });
  }
  dud() { this.burst({ f: 2000, type: 'bandpass', q: 2, len: 0.03, peak: 0.1, at: 0.12 }); this.tone(180, 0.15, 0.05, 'square', 0.15); }
  wireClip() { this.burst({ f: 3500, type: 'bandpass', q: 4, len: 0.03, peak: 0.12 }); this.tone(2400, 0.05, 0.03, 'triangle', 0.02); }
  wireTick() { this.burst({ f: 5000, type: 'highpass', len: 0.015, peak: 0.025 }); }
  reel() { for (let i = 0; i < 10; i++) this.burst({ f: 4000, type: 'bandpass', q: 3, len: 0.015, peak: 0.05, at: i * 0.035 }); }
  coins() { [[1568, 0], [2093, 0.07], [2637, 0.14]].forEach(([f, t]) => this.tone(f, 0.18, 0.06, 'triangle', t)); }
  deny() { this.tone(220, 0.12, 0.05, 'square'); this.tone(180, 0.12, 0.05, 'square', 0.1); }
  paper() { this.burst({ f: 3200, type: 'bandpass', q: 0.6, len: 0.22, peak: 0.07, a: 0.05 }); }
  thud(v = 1) { this.burst({ buf: 'brown', f: 260, len: 0.12, peak: 0.12 * v, verb: 0.3 * this.inside }); }
  clack(v = 1) { this.burst({ f: 1800 + Math.random() * 1500, type: 'bandpass', q: 2.5, len: 0.05, peak: 0.08 * v, verb: 0.3 * this.inside }); }
  step(run) { this.burst({ buf: 'brown', f: 700 + Math.random() * 300, type: 'bandpass', q: 0.9, len: 0.07, peak: run ? 0.07 : 0.045, verb: 0.15 * this.inside }); }
  setCart(speed) { if (this.cartG) this.cartG.gain.setTargetAtTime(Math.min(0.12, Math.abs(speed) * 0.04), this.ctx.currentTime, 0.1); }

  update(dt) {
    if (!this.ctx) return;
    // water drips inside, now and then, with the tunnel tail
    if (this.inside > 0.5 && (this.dripT -= dt) < 0) {
      this.dripT = 1.5 + Math.random() * 5;
      const f = 900 + Math.random() * 900;
      this.tone(f, 0.12, 0.02 + Math.random() * 0.02, 'sine', 0, f * 1.6, 0.9);
    }
  }
}
