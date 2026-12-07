// Synthesized sound (Web Audio, no files). Every blast is layered: crack, body, rumble, sub thump.
// The caller triggers it when the shock front actually reaches the listener, with the overpressure
// there: loudness comes from sound pressure level, air absorbs the highs with distance, and a loud
// enough blast muffles everything for a few seconds (ears).
export class Audio {
  constructor() {
    this.ctx = null;
    this.volume = 0.8;
    this.rate = 1; // follows slow motion
  }

  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = ctx.createGain(); this.master.gain.value = this.volume;
    this.muffle = ctx.createBiquadFilter(); this.muffle.type = 'lowpass'; this.muffle.frequency.value = 20000; this.muffle.Q.value = 0.4;
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -14; this.comp.knee.value = 10; this.comp.ratio.value = 8; this.comp.attack.value = 0.002; this.comp.release.value = 0.4;
    this.master.connect(this.muffle).connect(this.comp).connect(ctx.destination);
    // noise buffers
    const len = ctx.sampleRate * 6;
    this.white = ctx.createBuffer(1, len, ctx.sampleRate);
    this.brown = ctx.createBuffer(1, len, ctx.sampleRate);
    const w = this.white.getChannelData(0), b = this.brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const x = Math.random() * 2 - 1;
      w[i] = x;
      last = (last + 0.02 * x) / 1.02;
      b[i] = last * 3.5;
    }
    // desert wind bed
    const wind = this.noise(this.brown, true);
    const wf = ctx.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 380; wf.Q.value = 0.6;
    const amb = this.ambience ?? 1;
    const wg = ctx.createGain(); wg.gain.value = 0.05 * amb;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.13;
    const lg = ctx.createGain(); lg.gain.value = 0.03 * amb;
    this.windLfo = lg;
    lfo.connect(lg).connect(wg.gain);
    wind.connect(wf).connect(wg).connect(this.master);
    wind.start(); lfo.start();
    this.windGain = wg;
  }

  setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; }
  // desert wind bed loudness (0..2), a setting
  setAmbience(a) {
    this.ambience = a;
    if (this.windGain) this.windGain.gain.setTargetAtTime(0.05 * a, this.ctx.currentTime, 0.1);
    if (this.windLfo) this.windLfo.gain.value = 0.03 * a;
  }

  // UI tones: 'cash' (a payout, two quick ticks), 'tier' (clearance granted, a rising fanfare), 'deny'
  ui(kind) {
    if (!this.ctx) return;
    const ctx = this.ctx, now = ctx.currentTime + 0.01;
    const notes = kind === 'tier' ? [[523, 0], [659, 0.12], [784, 0.24], [1047, 0.38]] : kind === 'deny' ? [[220, 0], [180, 0.1]]
      : kind === 'alarm' ? [[880, 0], [660, 0.2], [880, 0.4], [660, 0.6]] : kind === 'radio' ? [[1200, 0], [900, 0.07]] : kind === 'click' ? [[340, 0], [180, 0.025]] : [[1568, 0], [2093, 0.06]];
    const len = kind === 'tier' ? 0.5 : kind === 'alarm' ? 0.18 : kind === 'click' ? 0.035 : 0.12;
    for (const [f, t] of notes) {
      const o = ctx.createOscillator();
      o.type = kind === 'deny' || kind === 'alarm' ? 'square' : 'triangle';
      o.frequency.value = f;
      const g = ctx.createGain();
      const peak = (kind === 'tier' ? 0.12 : kind === 'deny' || kind === 'alarm' ? 0.05 : 0.06) * this.volume + 0.0002;
      g.gain.setValueAtTime(0.0001, now + t);
      g.gain.exponentialRampToValueAtTime(peak, now + t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + t + len);
      // straight to the compressor: not muffled by blast deafness, so the UI always answers
      o.connect(g).connect(this.comp);
      o.start(now + t); o.stop(now + t + len + 0.05);
    }
  }

  // Build C: an air-raid siren wail (the Tsar countdown), straight to the compressor like the UI tones
  siren(len = 2.4) {
    if (!this.ctx) return;
    const ctx = this.ctx, now = ctx.currentTime + 0.01, peak = 0.07 * this.volume + 0.0002;
    for (const [type, mul] of [['sawtooth', 1], ['square', 1.5]]) {
      const o = ctx.createOscillator(); o.type = type;
      o.frequency.setValueAtTime(300 * mul, now);
      o.frequency.linearRampToValueAtTime(760 * mul, now + len * 0.55);
      o.frequency.linearRampToValueAtTime(320 * mul, now + len);
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1700;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(peak / mul, now + 0.25);
      g.gain.setValueAtTime(peak / mul, now + len - 0.4);
      g.gain.exponentialRampToValueAtTime(0.0001, now + len);
      o.connect(f).connect(g).connect(this.comp);
      o.start(now); o.stop(now + len + 0.05);
    }
  }

  noise(buf, loop = false) {
    const s = this.ctx.createBufferSource();
    s.buffer = buf; s.loop = loop;
    s.loopStart = 0; s.loopEnd = buf.duration;
    return s;
  }

  // One layer: noise -> filter -> gain envelope
  layer(buf, type, freq, q, peak, attack, decay, when, rate = 1) {
    const ctx = this.ctx;
    const src = this.noise(buf);
    src.playbackRate.value = rate;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), when + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, when + attack + decay);
    src.connect(f).connect(g).connect(this.master);
    src.start(when, Math.random() * 3);
    src.stop(when + attack + decay + 0.1);
    return { src, f, g };
  }

  // ps: overpressure at the listener (kPa), dist: metres, td: positive phase (s), size: 0..1 (log of yield)
  blast({ ps, dist, td, size, kind }) {
    if (!this.ctx) return;
    const ctx = this.ctx, now = ctx.currentTime + 0.01;
    const r = this.rate;
    const spl = 20 * Math.log10(Math.max(ps * 1000, 1e-6) / 20e-6);
    // loudness: 60 dB -> barely audible, 150+ dB -> full scale
    const loud = Math.min(1, Math.max(0, (spl - 55) / 95));
    const gain = Math.pow(loud, 1.6);
    // air absorption: highs die with distance
    const hf = Math.max(250, 18000 / (1 + dist / 400));
    // v1.2: a deep BOOM, easy on the ears: the body sits low, the crack is a soft muffled snap (no hiss)
    const bodyF = Math.max(70, Math.min(520, 420 / (1 + size * 4) * (1 + 300 / (dist + 300))));
    const decay = Math.max(0.25, td * 6) * (1 + size * 2) / r;
    // snap (only when the highs survive the distance)
    if (hf > 1200) this.layer(this.brown, 'bandpass', Math.min(hf, 1400), 0.9, gain * 0.35 * Math.min(1, hf / 6000), 0.003, 0.05 + td * 0.6 / r, now, r);
    // body
    this.layer(this.brown, 'lowpass', Math.min(bodyF, hf), 0.9, gain * 1.4, 0.006 + td * 0.2, decay, now, r);
    // the boom: a pitched drop, felt as much as heard
    {
      const o = ctx.createOscillator(); o.type = 'sine';
      const f0 = (95 - 45 * size) * r, len = (0.5 + size * 2.5) / r;
      o.frequency.setValueAtTime(f0, now);
      o.frequency.exponentialRampToValueAtTime(Math.max(18, f0 * 0.35), now + len);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(gain * 1.1 + 0.0002, now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, now + len);
      o.connect(g).connect(this.master);
      o.start(now); o.stop(now + len + 0.05);
    }
    // rumble: long, rolling, louder for big yields and far away (echoes off the mountains)
    const rumbleLen = (1.5 + size * 22) / r;
    const rb = this.layer(this.brown, 'lowpass', 110 + 60 * (1 - size), 0.5, gain * (0.5 + size * 0.9), 0.05 + size * 0.4, rumbleLen, now + 0.03, r * 0.8);
    // rolling: random swells
    for (let i = 0; i < 6 + size * 10; i++) {
      const t = now + 0.2 + Math.random() * rumbleLen * 0.7;
      rb.g.gain.setTargetAtTime(gain * (0.2 + Math.random() * 0.6) * (0.5 + size), t, 0.15 + Math.random() * 0.4);
    }
    // sub thump: pressure you feel
    if (size > 0.15) {
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(62 * r, now);
      o.frequency.exponentialRampToValueAtTime(22 * r, now + 0.6 + size);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(gain * 0.9 * size + 0.0002, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 1 + size * 3);
      o.connect(g).connect(this.master);
      o.start(now); o.stop(now + 1.2 + size * 3);
    }
    // fuel blasts: a roaring whoosh of burning gas
    if (kind === 'fuel') this.layer(this.brown, 'bandpass', 300, 0.6, gain * 0.9, 0.15, 2.5 / r, now, r);
    // hearing damage above ~140 dB
    if (spl > 140) this.ears(Math.min(1, (spl - 140) / 30));
    // distant blasts still shake the wind bed a bit
    const amb = this.ambience ?? 1;
    if (this.windGain) this.windGain.gain.setTargetAtTime((0.05 + gain * 0.1) * amb, now, 0.2);
    if (this.windGain) this.windGain.gain.setTargetAtTime(0.05 * amb, now + 2, 1.5);
  }

  // Muffled hearing after a very loud blast. k: 0..1 (v1.2: no ringing tone any more, it hurt real ears)
  ears(k) {
    const ctx = this.ctx, now = ctx.currentTime;
    const f = this.muffle.frequency;
    f.cancelScheduledValues(now);
    f.setValueAtTime(f.value, now);
    f.exponentialRampToValueAtTime(Math.max(350, 2500 * (1 - k)), now + 0.03);
    f.exponentialRampToValueAtTime(20000, now + 2 + k * 5);
  }

  // Fireworks
  thump(dist) { // mortar launch
    if (!this.ctx) return;
    const g = this.distGain(dist, 0.7);
    this.layer(this.brown, 'lowpass', 220, 1, g, 0.003, 0.25, this.ctx.currentTime, this.rate);
  }
  whistle(dist, dur) {
    if (!this.ctx) return;
    const ctx = this.ctx, now = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'triangle';
    o.frequency.setValueAtTime(900 * this.rate, now);
    o.frequency.exponentialRampToValueAtTime(2400 * this.rate, now + dur);
    const vib = ctx.createOscillator(); vib.frequency.value = 18; const vg = ctx.createGain(); vg.gain.value = 40;
    vib.connect(vg).connect(o.frequency);
    const g = ctx.createGain();
    const p = this.distGain(dist, 0.1);
    g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(p, now + 0.1);
    g.gain.setValueAtTime(p, now + dur - 0.1); g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    o.connect(g).connect(this.master); o.start(now); o.stop(now + dur + 0.05); vib.start(now); vib.stop(now + dur + 0.05);
  }
  hiss(dist, dur) { // fountain / rocket motor
    if (!this.ctx) return;
    this.layer(this.white, 'bandpass', 2400, 0.5, this.distGain(dist, 0.25), 0.05, dur, this.ctx.currentTime, this.rate);
  }
  crackle(dist, dur, n = 40) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime, p = this.distGain(dist, 0.25);
    for (let i = 0; i < n; i++) this.layer(this.white, 'highpass', 2000 + Math.random() * 3000, 1, p * (0.4 + Math.random() * 0.6), 0.001, 0.02, now + Math.random() * dur, this.rate);
  }
  // Rocket motor: a roaring, crackling burn. size 0..1
  roar(dist, dur, size) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime, r = this.rate;
    const g = Math.max(0.0003, (0.25 + size * 0.6) / (1 + dist / (80 + size * 600)));
    const hf = Math.max(300, 9000 / (1 + dist / 500));
    this.layer(this.brown, 'lowpass', Math.min(hf, 250 + 500 * (1 - size)), 0.6, g * 1.4, 0.08, dur / r + 0.6, now, r);
    this.layer(this.white, 'bandpass', Math.min(hf, 1400), 0.5, g * 0.5, 0.05, dur / r + 0.3, now, r);
    // ignition crack
    this.layer(this.white, 'highpass', Math.min(hf, 2500), 0.7, g * 0.6, 0.002, 0.08, now, r);
  }
  distGain(dist, base) { return Math.max(0.0003, base / (1 + dist / 60)); }

  // A bump (the jeep hitting a wall). k: 0..1
  thud(k) {
    if (!this.ctx) return;
    this.layer(this.brown, 'lowpass', 160, 1, 0.3 * k + 0.0003, 0.004, 0.3, this.ctx.currentTime, 1);
  }

  // A running engine: 'jeep', 'rotor' (helicopter blade slap and turbine) or 'prop' (cargo plane).
  // Returns { set(gain, pitch), stop() }; the caller sets the loudness from the distance.
  loop(kind) {
    if (!this.ctx) return null;
    const ctx = this.ctx, out = ctx.createGain();
    out.gain.value = 0.0001;
    const srcs = [];
    let tune;
    const lp = (f, q = 0.7) => { const b = ctx.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = f; b.Q.value = q; return b; };
    if (kind === 'jeep') {
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      const o2 = ctx.createOscillator(); o2.type = 'square';
      const f = lp(400, 3), g2 = ctx.createGain(); g2.gain.value = 0.45;
      const n = this.noise(this.brown, true), nf = lp(250), ng = ctx.createGain(); ng.gain.value = 0.9;
      o.connect(f); o2.connect(g2).connect(f); n.connect(nf).connect(ng).connect(out);
      f.connect(out);
      srcs.push(o, o2, n);
      tune = (p, t) => { o.frequency.setTargetAtTime(32 + p * 75, t, 0.08); o2.frequency.setTargetAtTime(16 + p * 37, t, 0.08); f.frequency.setTargetAtTime(300 + p * 1100, t, 0.08); };
    } else {
      const rotor = kind === 'rotor';
      const n = this.noise(this.brown, true), f = lp(rotor ? 240 : 520);
      const am = ctx.createGain(); am.gain.value = rotor ? 0.4 : 0.7;
      const lfo = ctx.createOscillator(); lfo.frequency.value = rotor ? 18 : 34;
      const lg = ctx.createGain(); lg.gain.value = rotor ? 0.6 : 0.25;
      lfo.connect(lg).connect(am.gain);
      n.connect(f).connect(am).connect(out);
      const w = ctx.createOscillator(); w.type = rotor ? 'sine' : 'sawtooth'; w.frequency.value = rotor ? 2300 : 92;
      const wf = lp(rotor ? 6000 : 300), wg = ctx.createGain(); wg.gain.value = rotor ? 0.025 : 0.25;
      w.connect(wf).connect(wg).connect(out);
      srcs.push(n, lfo, w);
      tune = (p, t) => { lfo.frequency.setTargetAtTime((rotor ? 18 : 34) * p, t, 0.2); w.frequency.setTargetAtTime((rotor ? 2300 : 92) * (0.6 + 0.4 * p), t, 0.3); };
    }
    out.connect(this.master);
    for (const s of srcs) s.start();
    let stopped = false;
    return {
      set: (gain, pitch = 1) => {
        if (stopped) return;
        const t = ctx.currentTime;
        out.gain.setTargetAtTime(Math.max(0.0001, gain), t, 0.08);
        tune(Math.max(0.05, pitch) * Math.min(1.2, Math.max(0.4, this.rate)), t);
      },
      stop: () => {
        if (stopped) return;
        stopped = true;
        out.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.1);
        setTimeout(() => { for (const s of srcs) try { s.stop(); } catch { /* already stopped */ } out.disconnect(); }, 500);
      },
    };
  }
}
