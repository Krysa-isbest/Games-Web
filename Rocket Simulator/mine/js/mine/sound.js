// The mine's sound (Web Audio, no files) and its guitar music (two mp3 tracks in audio/).
// Blasts are short and sharp, then the tunnel answers: a long convolution tail plus a delay echo down the drifts.
// Around you it stays quiet: outside a soft gusting breeze, inside a cave draught that breathes in and out, a low
// room tone, drips, and now and then the rock settling. Every sound belongs to one channel with its own slider:
// blast (blasts and the rock), fx (tools, wire, steps, the cart, the office), amb (the mine around you), music.
export const MUSIC = [
  { id: 'canyon', url: 'audio/canyon-lullaby.mp3', name: 'Canyon Lullaby' },
  { id: 'shafts', url: 'audio/shafts-of-the-old-mine.mp3', name: 'Shafts of the Old Mine' },
];

export class MineSound {
  constructor() {
    this.ctx = null; this.volume = 0.7; this.inside = 0;
    this.lv = { blast: 0.7, fx: 0.8, amb: 0.6, music: 0.5, wind: 0.4 };
    this.musicMode = 'some';         // 'off' | 'some' (now and then) | 'always'
    this.ring = true;                // the ringing in the ears after a close blast
    this.t = 0;
    // music state
    this.mus = null; this.musFade = 0; this.musGap = 6; this.duck = 1; this.musOn = false; this.musLast = '';
  }
  L(bus) { return this.lv[bus] ?? 1; }

  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = ctx.createGain(); this.master.gain.value = this.volume;
    this.muffle = ctx.createBiquadFilter(); this.muffle.type = 'lowpass'; this.muffle.frequency.value = 20000;
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -18; this.comp.ratio.value = 6; this.comp.attack.value = 0.003; this.comp.release.value = 0.35;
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
    const fb = ctx.createGain(); fb.gain.value = 0.4;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400;
    this.echoIn.connect(d); d.connect(lp).connect(fb).connect(d);
    const eo = ctx.createGain(); eo.gain.value = 0.5; lp.connect(eo).connect(this.master);
    // the valley echo outside: one late, soft repeat
    this.farIn = ctx.createGain(); this.farIn.gain.value = 0;
    const fd = ctx.createDelay(3); fd.delayTime.value = 1.15;
    const flp = ctx.createBiquadFilter(); flp.type = 'lowpass'; flp.frequency.value = 900;
    const fg = ctx.createGain(); fg.gain.value = 0.3;
    this.farIn.connect(fd).connect(flp).connect(fg).connect(this.master);
    // beds (all on the 'amb' channel, set in update()):
    // a soft breeze in the yard that comes and goes in gusts
    const wind = this.noise(this.brown, true);
    const wf = ctx.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = 520;
    const wf2 = ctx.createBiquadFilter(); wf2.type = 'highpass'; wf2.frequency.value = 90;
    this.windG = ctx.createGain(); this.windG.gain.value = 0;
    wind.connect(wf).connect(wf2).connect(this.windG).connect(this.master); wind.start();
    // the cave draught: a hollow, breathing hush through the drift (low and narrow, with a little of the tail)
    const dr = this.noise(this.brown, true);
    this.drF = ctx.createBiquadFilter(); this.drF.type = 'bandpass'; this.drF.frequency.value = 210; this.drF.Q.value = 0.9;
    this.drG = ctx.createGain(); this.drG.gain.value = 0;
    dr.connect(this.drF).connect(this.drG).connect(this.master);
    const drv = ctx.createGain(); drv.gain.value = 0.35; this.drG.connect(drv).connect(this.verbIn);
    dr.start(0, 0.7);
    // a low room tone inside
    const room = this.noise(this.brown, true);
    const rf = ctx.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 110;
    this.roomG = ctx.createGain(); this.roomG.gain.value = 0;
    room.connect(rf).connect(this.roomG).connect(this.master); room.start(0, 1.3);
    // the cart's rumble, driven by its speed ('fx')
    const cart = this.noise(this.brown, true);
    const cf = ctx.createBiquadFilter(); cf.type = 'bandpass'; cf.frequency.value = 160; cf.Q.value = 0.8;
    this.cartG = ctx.createGain(); this.cartG.gain.value = 0;
    // (v2.7.1: the echo is fed AFTER the cart's gain; the raw noise used to go straight into the tunnel tail, so
    // once any echoing sound had opened it, a loud rushing "wind" played everywhere, all the time)
    const cv = ctx.createGain(); cv.gain.value = 0.5;
    cart.connect(cf).connect(this.cartG).connect(this.master); this.cartG.connect(cv).connect(this.verbIn); cart.start(0, 2.1);
    this.cartV = 0;
    this.dripT = 2; this.settleT = 14; this.moanT = 30; this.gustT = 0; this.gust = 0.6; this.bedT = 0;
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
  // master volume (0..1)
  setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; }
  // the settings: { vol, vBlast, vFx, vAmb, vMusic, music, ring }
  setLevels(s) {
    this.setVolume(s.vol);
    this.lv.blast = s.vBlast; this.lv.fx = s.vFx; this.lv.amb = s.vAmb; this.lv.music = s.vMusic;
    this.lv.wind = s.vWind ?? 0.4;
    this.musicMode = s.music; this.ring = s.ring;
    this.bedT = 0;     // set the beds again now
    // the music answers at once, even from the pause card
    if (this.mus && this.musOn) {
      if (s.music === 'off') { this.mus.pause(); this.musOn = false; this.musFade = 0; this.musGap = 4; }
      else this.musicStep(0);
    }
  }

  // 0 outside .. 1 deep inside
  setInside(f) { this.inside = f; }

  // a burst of filtered noise; verb/echo/far: how much goes into the tunnel tail, the echo, the valley echo
  burst({ buf = 'white', type = 'lowpass', f = 1000, q = 0.7, f2 = null, a = 0.002, len = 0.3, peak = 0.3, at = 0, verb = 0, echo = 0, far = 0, rate = 1, bus = 'fx' }) {
    if (!this.ctx) return;
    peak *= this.L(bus);
    if (peak < 0.0003) return;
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
  tone(f, len, peak, type = 'triangle', at = 0, f2 = null, verb = 0, bus = 'fx') {
    if (!this.ctx) return;
    peak *= this.L(bus);
    if (peak < 0.0003) return;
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
    const loud = Math.min(1.1, (0.55 + 0.22 * Math.log2(1 + power)) * 14 / (10 + dist));
    const tun = inside ? 1 : 0.15, B = 'blast';
    this.burst({ f: 2400, type: 'highpass', len: 0.09, peak: loud * 0.8, at, verb: 0.5 * tun, echo: 0.35 * tun, far: 1 - tun, bus: B });              // crack
    this.burst({ buf: 'brown', f: 900, f2: 120, len: 0.7, peak: loud * 1.2, at, a: 0.004, verb: 0.85 * tun, echo: 0.6 * tun, far: (1 - tun) * 1.2, bus: B }); // body
    this.burst({ buf: 'brown', f: 90, len: 2.6, peak: loud * 0.85, at: at + 0.02, a: 0.03, verb: 0.55 * tun, bus: B });                                   // rumble
    this.tone(55, 0.5, loud * 0.45, 'sine', at, 32, 0, B);                                                                                                // thump
    // falling rock after
    for (let i = 0; i < 14; i++) {
      this.burst({ f: 1200 + Math.random() * 2600, type: 'bandpass', q: 2, len: 0.05 + Math.random() * 0.08, peak: loud * (0.05 + Math.random() * 0.1), at: at + 0.25 + Math.random() * 1.8, verb: 0.4 * tun, bus: B });
    }
    // close blasts dull the ears for a moment (and, if it is on, a short ringing)
    if (dist < 9 && this.L(B) > 0.05) {
      const t = this.ctx.currentTime + at;
      this.muffle.frequency.cancelScheduledValues(t);
      this.muffle.frequency.setValueAtTime(dist < 4 ? 380 : 1000, t);
      this.muffle.frequency.exponentialRampToValueAtTime(20000, t + (dist < 4 ? 4 : 2));
      if (dist < 4 && this.ring) this.tone(3800, 3, 0.015, 'sine', at, null, 0, B);
    }
    // the music steps back for a moment
    this.duck = Math.min(this.duck, 0.3);
  }

  // three hammer knocks on timber
  hammer() { for (let i = 0; i < 3; i++) { this.burst({ buf: 'brown', f: 500, type: 'bandpass', q: 1.2, len: 0.08, peak: 0.22, at: i * 0.22, verb: 0.5 * this.inside }); this.tone(220 + i * 8, 0.06, 0.05, 'triangle', i * 0.22); } }
  // the roof groans: a slow low creak of timber and rock ('blast': it is the rock)
  creak(v = 1) {
    if (!this.ctx) return;
    const k = this.L('blast');
    if (k < 0.02) return;
    const ctx = this.ctx, now = ctx.currentTime + 0.01, len = 0.8 + Math.random() * 1.2;
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    const f0 = 60 + Math.random() * 50;
    o.frequency.setValueAtTime(f0, now); o.frequency.linearRampToValueAtTime(f0 * (0.7 + Math.random() * 0.6), now + len);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 14 + Math.random() * 12;
    const lg = ctx.createGain(); lg.gain.value = 18; lfo.connect(lg).connect(o.frequency);
    const fl = ctx.createBiquadFilter(); fl.type = 'bandpass'; fl.frequency.value = 340; fl.Q.value = 3;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.07 * v * k), now + 0.2); g.gain.exponentialRampToValueAtTime(0.0001, now + len);
    o.connect(fl).connect(g).connect(this.master);
    const vg = ctx.createGain(); vg.gain.value = 0.8; g.connect(vg).connect(this.verbIn); this.verbIn.gain.value = 1;
    o.start(now); lfo.start(now); o.stop(now + len + 0.1); lfo.stop(now + len + 0.1);
    for (let i = 0; i < 3; i++) this.burst({ f: 1500 + Math.random() * 2000, type: 'bandpass', q: 2, len: 0.05, peak: 0.045 * v, at: Math.random() * len, verb: 0.6, bus: 'blast' });
  }
  hammer1(good) { if (good) { this.burst({ buf: 'brown', f: 600, type: 'bandpass', q: 1.2, len: 0.08, peak: 0.25 }); this.tone(1400, 0.08, 0.05, 'square'); } else { this.tone(900, 0.25, 0.05, 'square', 0, 500); } }
  // the wagon rolls in: hooves, a bell, creaking wheels
  wagon() {
    for (let i = 0; i < 16; i++) this.burst({ buf: 'brown', f: 400, type: 'bandpass', q: 1.5, len: 0.05, peak: 0.06 + i * 0.006, at: i * 0.19 + (i % 2) * 0.07 });
    for (let i = 0; i < 3; i++) this.tone(1320, 0.5, 0.04, 'sine', 0.4 + i * 0.6, 1300);
  }
  // a hammer on a nail: 'tap' sets it, 'weak' and 'hard' drive it (a ringing head, the board answering),
  // 'bend' is the nail folding over with a twang, 'dent' the hammer glancing off into the wood
  nail(kind = 'hard') {
    if (kind === 'bend') { this.tone(1250, 0.32, 0.05, 'sawtooth', 0, 420); this.burst({ buf: 'brown', f: 520, type: 'bandpass', q: 1.2, len: 0.07, peak: 0.12 }); return; }
    if (kind === 'dent') { this.burst({ buf: 'brown', f: 300, len: 0.14, peak: 0.2 }); this.burst({ f: 1400, type: 'bandpass', q: 1, len: 0.05, peak: 0.05 }); return; }
    const k = kind === 'tap' ? 0.35 : kind === 'weak' ? 0.65 : 1;
    this.burst({ f: 3800, type: 'bandpass', q: 6, len: 0.02, peak: 0.1 * k });
    this.tone(2350 + Math.random() * 120, 0.07 + 0.1 * k, 0.04 * k, 'triangle');
    this.burst({ buf: 'brown', f: 520, type: 'bandpass', q: 1.3, len: 0.09, peak: 0.26 * k, at: 0.008 });
  }
  // ore into the tin bucket (n pieces in it now: the pitch drops as it fills), or 'tip' it all out
  bucket(n = 1) {
    if (n === 'tip') { for (let i = 0; i < 7; i++) this.burst({ buf: 'brown', f: 700 + Math.random() * 500, type: 'bandpass', q: 1.5, len: 0.06, peak: 0.09, at: i * 0.045 + Math.random() * 0.02 }); this.tone(620, 0.3, 0.03, 'triangle', 0); return; }
    this.tone(980 - n * 70, 0.22, 0.045, 'triangle', 0, 900 - n * 70);
    this.burst({ f: 2600, type: 'bandpass', q: 3, len: 0.05, peak: 0.1 });
    this.burst({ buf: 'brown', f: 600, type: 'bandpass', q: 1.4, len: 0.06, peak: 0.08, at: 0.02 });
  }
  plunger() {
    for (let i = 0; i < 6; i++) this.burst({ f: 2500, type: 'bandpass', q: 3, len: 0.02, peak: 0.08, at: i * 0.018 });
    this.burst({ buf: 'brown', f: 300, len: 0.12, peak: 0.25, at: 0.12 });
    // the magneto inside winds up as the rack goes down
    this.tone(160, 0.22, 0.025, 'sawtooth', 0, 900);
  }
  dud() { this.burst({ f: 2000, type: 'bandpass', q: 2, len: 0.03, peak: 0.1, at: 0.12 }); this.tone(180, 0.15, 0.05, 'square', 0.15); }
  wireClip() { this.burst({ f: 3500, type: 'bandpass', q: 4, len: 0.03, peak: 0.12 }); this.tone(2400, 0.05, 0.03, 'triangle', 0.02); }
  wireTick() { this.burst({ f: 5000, type: 'highpass', len: 0.015, peak: 0.025 }); }
  // the coil is nearly out (m metres left): the wire draws tight, a thin creak that climbs as it runs short
  wireTense(m) {
    const f = 700 + (3 - Math.max(0, Math.min(3, m))) * 380;
    this.tone(f, 0.09, 0.018, 'sawtooth', 0, f * 1.12);
    this.burst({ f: 4200, type: 'bandpass', q: 5, len: 0.02, peak: 0.03 });
  }
  // the last of the coil pays out: a dull twang
  wireSnap() { this.tone(330, 0.35, 0.05, 'triangle', 0, 180); this.burst({ f: 2600, type: 'bandpass', q: 3, len: 0.04, peak: 0.08 }); }
  // a wire made fast: 'det' screws onto the brass posts of the box, 'join' twists two wires, 'clip' snaps on a charge
  wireConnect(kind = 'clip') {
    if (kind === 'det') {
      for (let i = 0; i < 3; i++) this.burst({ f: 3000 + i * 400, type: 'bandpass', q: 4, len: 0.025, peak: 0.06, at: i * 0.05 });
      this.burst({ buf: 'brown', f: 420, type: 'bandpass', q: 1.5, len: 0.09, peak: 0.12, at: 0.16 });
      this.tone(1800, 0.06, 0.03, 'triangle', 0.17);
    } else if (kind === 'join') {
      for (let i = 0; i < 5; i++) this.burst({ f: 4500, type: 'bandpass', q: 3, len: 0.012, peak: 0.045, at: i * 0.03 });
      this.tone(2600, 0.05, 0.025, 'triangle', 0.16);
    } else { this.burst({ f: 3500, type: 'bandpass', q: 4, len: 0.03, peak: 0.12 }); this.burst({ f: 2200, type: 'bandpass', q: 4, len: 0.03, peak: 0.08, at: 0.06 }); this.tone(2400, 0.05, 0.03, 'triangle', 0.02); }
  }
  // the circuit is closed: the galvanometer needle on the box jumps, a small brass bell answers (n charges)
  circuit(n = 1) {
    this.burst({ f: 6000, type: 'highpass', len: 0.01, peak: 0.05 });
    const f = 1320;
    this.tone(f, 0.7, 0.03, 'sine', 0.06);
    this.tone(f * 2.01, 0.4, 0.012, 'sine', 0.06);
    if (n > 1) this.tone(f * 1.5, 0.6, 0.02, 'sine', 0.16);
  }
  // the timing dial on the box clicks round
  dial() { this.burst({ f: 2600, type: 'bandpass', q: 6, len: 0.02, peak: 0.08 }); this.burst({ f: 1900, type: 'bandpass', q: 6, len: 0.02, peak: 0.05, at: 0.045 }); }
  // the current crackling along the wire (quiet; called often while it runs)
  fizz() { this.burst({ f: 5000 + Math.random() * 3000, type: 'bandpass', q: 1.2, len: 0.03 + Math.random() * 0.03, peak: 0.012 + Math.random() * 0.012, verb: 0.2 * this.inside }); }
  reel() { for (let i = 0; i < 10; i++) this.burst({ f: 4000, type: 'bandpass', q: 3, len: 0.015, peak: 0.05, at: i * 0.035 }); }
  coins() { [[1568, 0], [2093, 0.07], [2637, 0.14]].forEach(([f, t]) => this.tone(f, 0.18, 0.06, 'triangle', t)); }
  deny() { this.tone(220, 0.12, 0.05, 'square'); this.tone(180, 0.12, 0.05, 'square', 0.1); }
  paper() { this.burst({ f: 3200, type: 'bandpass', q: 0.6, len: 0.22, peak: 0.07, a: 0.05 }); }
  thud(v = 1) { this.burst({ buf: 'brown', f: 260, len: 0.12, peak: 0.12 * v, verb: 0.3 * this.inside }); }
  clack(v = 1) { this.burst({ f: 1800 + Math.random() * 1500, type: 'bandpass', q: 2.5, len: 0.05, peak: 0.08 * v, verb: 0.3 * this.inside }); }
  step(run) { this.burst({ buf: 'brown', f: 700 + Math.random() * 300, type: 'bandpass', q: 0.9, len: 0.07, peak: run ? 0.06 : 0.04, verb: 0.15 * this.inside }); }
  setCart(speed) { this.cartV = Math.abs(speed); if (this.cartG) this.cartG.gain.setTargetAtTime(Math.min(0.1, this.cartV * 0.035) * this.L('fx'), this.ctx.currentTime, 0.1); }

  update(dt) {
    this.musicStep(dt);
    if (!this.ctx) return;
    this.t += dt;
    const f = this.inside, A = this.L('amb'), now = this.ctx.currentTime;
    // the beds, set a few times a second
    if ((this.bedT -= dt) <= 0) {
      this.bedT = 0.25;
      if ((this.gustT -= 0.25) <= 0) { this.gustT = 3 + Math.random() * 5; this.gust = 0.25 + Math.random() * 0.75; }
      // the yard: a breeze that rises and falls in gusts
      // (v2.7.1: no wind outside any more, the yard is still)
      this.windG.gain.setTargetAtTime(0, now, 0.5);
      // inside: the draught breathes, slow and uneven (kept faint)
      const breath = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(this.t * 0.55) * Math.sin(this.t * 0.21 + 1.3));
      // the draught and the room tone have their own slider, "Cave wind"; only inside (f = 0 outside)
      const Wd = this.L('wind') * A;
      this.drG.gain.setTargetAtTime(0.006 * breath * f * Wd, now, 1.2);
      this.drF.frequency.setTargetAtTime(180 + 70 * breath, now, 1.5);
      this.roomG.gain.setTargetAtTime(0.012 * f * Wd, now, 0.6);
    }
    if (f > 0.5 && A > 0.01) {
      // water drips, now and then, with the tunnel tail
      if ((this.dripT -= dt) < 0) {
        this.dripT = 2 + Math.random() * 6;
        const fr = 900 + Math.random() * 900;
        this.tone(fr, 0.12, 0.012 + Math.random() * 0.014, 'sine', 0, fr * 1.6, 0.9, 'amb');
      }
      // the rock settling somewhere: a few tiny ticks far off
      if ((this.settleT -= dt) < 0) {
        this.settleT = 14 + Math.random() * 26;
        const n = 2 + Math.floor(Math.random() * 3);
        for (let i = 0; i < n; i++) this.burst({ f: 1600 + Math.random() * 1800, type: 'bandpass', q: 2.5, len: 0.03, peak: 0.01 + Math.random() * 0.01, at: i * (0.08 + Math.random() * 0.25), verb: 0.9, bus: 'amb' });
      }
      // a long low breath of air through the far drifts
      if ((this.moanT -= dt) < 0) {
        this.moanT = 25 + Math.random() * 30;
        this.burst({ buf: 'brown', type: 'bandpass', f: 200, f2: 320, q: 1.4, a: 1.8, len: 2.6, peak: 0.014, verb: 0.7, bus: 'amb' });
      }
    }
  }

  // ---- the guitar ----
  // Now and then (or always) a track plays, quietly: the canyon tune in the yard, the old-mine tune inside.
  // A plain <audio> element (no Web Audio), so it works from a file too; its volume follows the sliders.
  musicStep(dt) {
    this.duck = Math.min(1, this.duck + dt * 0.25);
    const mode = this.musicMode;
    if (!this.mus) {
      if (!this.ctx || mode === 'off' || typeof Audio === 'undefined') return;
      this.mus = new Audio(); this.mus.preload = 'auto';
      this.mus.addEventListener('ended', () => { this.musOn = false; this.musGap = this.musicMode === 'always' ? 4 + Math.random() * 6 : 45 + Math.random() * 75; });
      this.mus.addEventListener('error', () => { this.musOn = false; this.musGap = 120; });
    }
    const a = this.mus;
    if (mode === 'off') {
      this.musFade = Math.max(0, this.musFade - dt * 0.5);
      if (this.musOn && this.musFade <= 0) { a.pause(); this.musOn = false; this.musGap = 4; }
    } else if (!this.musOn) {
      if ((this.musGap -= dt) <= 0) {
        // pick by where you are: the canyon tune in the yard, the old-mine tune in the tunnel
        const tr = this.inside > 0.5 ? MUSIC[1] : MUSIC[0];
        this.musLast = tr.id;
        a.src = tr.url; a.currentTime = 0; this.musFade = 0; this.musOn = true;
        const p = a.play(); if (p && p.catch) p.catch(() => { this.musOn = false; this.musGap = 10; });
      }
    } else this.musFade = Math.min(1, this.musFade + dt * 0.25);
    if (this.musOn) a.volume = Math.max(0, Math.min(1, this.volume * this.L('music') * 0.55 * this.musFade * (0.4 + 0.6 * this.duck)));
  }
}
