// Procedural Web Audio sound engine (rotor, turbine, weapons, alarms, explosions).
export class AudioSys {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuf = null;
    this.muted = false;
    this.engine = null;
    this.beepT = 0;
    this.beepKind = '';
    this.lastHitT = -10;
  }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.55;
    this.master.connect(this.ctx.destination);
    // white noise buffer
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.02 * w) / 1.02;
      d[i] = w * 0.6 + last * 2.2;
    }
    this.noiseBuf = buf;
    this._buildEngine();
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.55, this.ctx.currentTime, 0.05);
  }

  _buildEngine() {
    const c = this.ctx;
    const eg = {};
    // rotor thump: looped low noise through lowpass
    const rs = c.createBufferSource(); rs.buffer = this.noiseBuf; rs.loop = true;
    const rf = c.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 260; rf.Q.value = 0.9;
    const rg = c.createGain(); rg.gain.value = 0;
    rs.connect(rf); rf.connect(rg); rg.connect(this.master); rs.start();
    // turbine whine: sawtooth through bandpass
    const to = c.createOscillator(); to.type = 'sawtooth'; to.frequency.value = 180;
    const tf = c.createBiquadFilter(); tf.type = 'bandpass'; tf.frequency.value = 520; tf.Q.value = 1.4;
    const tg = c.createGain(); tg.gain.value = 0;
    to.connect(tf); tf.connect(tg); tg.connect(this.master); to.start();
    // jet: bandpassed noise
    const js = c.createBufferSource(); js.buffer = this.noiseBuf; js.loop = true;
    const jf = c.createBiquadFilter(); jf.type = 'bandpass'; jf.frequency.value = 820; jf.Q.value = 0.5;
    const jg = c.createGain(); jg.gain.value = 0;
    js.connect(jf); jf.connect(jg); jg.connect(this.master); js.start();
    this.engine = { rs, rf, rg, to, tf, tg, js, jf, jg };
  }

  update(game, dt) {
    if (!this.ctx || !this.engine) return;
    const e = this.engine, now = this.ctx.currentTime;
    const p = game.player, ac = game.ac;
    const flying = game.state === 'flying' && !p.onGround && !game.paused;
    const thr = p.throttle;
    const speed = p.speed || 0;
    const plane = p.mode === 'plane';
    const rotorOn = flying && !plane;
    const bladeHz = ac.id === 'blackhawk' ? 4.9 : ac.id === 'osprey' ? 3.9 : ac.id === 'lhx' ? 5.9 : 5.2;
    const lfo = rotorOn ? (0.62 + 0.38 * Math.sin(now * Math.PI * 2 * (bladeHz + thr * 1.4))) : 0;
    e.rg.gain.setTargetAtTime(rotorOn ? (0.28 + 0.35 * thr) * lfo : 0, now, 0.06);
    e.rf.frequency.setTargetAtTime(210 + thr * 190 + speed * 0.15, now, 0.1);
    e.tg.gain.setTargetAtTime(flying ? (plane ? 0.015 : 0.022 + 0.03 * thr) : 0, now, 0.12);
    e.to.frequency.setTargetAtTime(150 + thr * 190 + speed * (plane ? 0.9 : 0.35), now, 0.15);
    e.tf.frequency.setTargetAtTime(plane ? 900 : 480 + speed * 1.2, now, 0.15);
    e.jg.gain.setTargetAtTime(flying && plane ? 0.16 + 0.2 * thr : 0, now, 0.15);
    e.jf.frequency.setTargetAtTime(600 + thr * 700 + speed * 0.4, now, 0.2);

    // threat alarms
    this.beepT -= dt;
    let kind = '';
    if (flying && game.threats) {
      if (game.threats.missiles.length) kind = 'missile';
      else if (game.threats.locking.length) kind = 'lock';
    }
    if (kind && this.beepT <= 0) {
      this.beepT = kind === 'missile' ? 0.22 : 0.55;
      if (kind === 'missile') { this._beep(1180, 0.09, 0.16, 'square'); }
      else this._beep(760, 0.07, 0.09, 'square');
    }
    if (!kind) this.beepT = Math.min(this.beepT, 0.05);
  }

  silenceEngine() {
    if (!this.ctx || !this.engine) return;
    const e = this.engine, now = this.ctx.currentTime;
    e.rg.gain.setTargetAtTime(0, now, 0.1);
    e.tg.gain.setTargetAtTime(0, now, 0.1);
    e.jg.gain.setTargetAtTime(0, now, 0.1);
  }

  _beep(freq, dur, vol = 0.15, type = 'square') {
    if (!this.ctx) return;
    const c = this.ctx, now = c.currentTime;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    o.connect(g); g.connect(this.master); o.start(now); o.stop(now + dur + 0.02);
  }

  _noise(dur, vol, type, f0, f1, q = 1, attack = 0.005) {
    if (!this.ctx) return;
    const c = this.ctx, now = c.currentTime;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf;
    s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, now);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), now + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(vol, now + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    s.connect(f); f.connect(g); g.connect(this.master);
    s.start(now, Math.random() * 1.5); s.stop(now + dur + 0.05);
  }

  _tone(type, f0, f1, dur, vol, delay = 0) {
    if (!this.ctx) return;
    const c = this.ctx, now = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, now);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), now + dur);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    o.connect(g); g.connect(this.master);
    o.start(now); o.stop(now + dur + 0.03);
  }

  play(name, vol = 1, delay = 0) {
    if (!this.ctx) return;
    if (delay > 0) { setTimeout(() => { if (this.ctx) this.play(name, vol, 0); }, delay * 1000); return; }
    vol = Math.max(0, Math.min(2, vol));
    switch (name) {
      case 'cannon': this._noise(0.09, 0.34 * vol, 'bandpass', 950, 320, 0.8); this._tone('square', 130, 55, 0.07, 0.26 * vol); break;
      case 'minigun': this._noise(0.05, 0.2 * vol, 'bandpass', 1400, 600, 0.9); this._tone('square', 190, 90, 0.04, 0.13 * vol); break;
      case 'rocket': this._noise(0.7, 0.4 * vol, 'bandpass', 420, 1700, 0.9, 0.02); this._tone('sawtooth', 220, 90, 0.4, 0.1 * vol); break;
      case 'missile': this._noise(1.1, 0.4 * vol, 'bandpass', 600, 2200, 1.1, 0.03); this._tone('sawtooth', 320, 140, 0.8, 0.09 * vol); break;
      case 'launch': this._noise(0.8, 0.35 * vol, 'bandpass', 300, 1500, 1.0, 0.03); this._tone('square', 280, 620, 0.5, 0.08 * vol); break;
      case 'explosion': this._noise(0.95, 0.75 * vol, 'lowpass', 1100, 70, 0.7, 0.008); this._tone('sine', 85, 28, 0.6, 0.5 * vol); break;
      case 'explosion_far': this._noise(0.6, 0.3 * vol, 'lowpass', 420, 70, 0.6, 0.01); this._tone('sine', 70, 30, 0.35, 0.18 * vol); break;
      case 'hit': this._noise(0.18, 0.5 * vol, 'bandpass', 1900, 500, 2.2); this._tone('square', 170, 70, 0.14, 0.3 * vol); break;
      case 'click': this._beep(520, 0.035, 0.09 * vol, 'square'); break;
      case 'radio': this._beep(1300, 0.045, 0.08 * vol, 'square'); this._beep(1700, 0.05, 0.07 * vol, 'square'); break;
      case 'chaff': this._noise(0.18, 0.3 * vol, 'highpass', 2200, 900, 0.7); break;
      case 'flare': this._noise(0.3, 0.25 * vol, 'bandpass', 900, 300, 0.8); this._tone('sine', 500, 180, 0.2, 0.1 * vol); break;
      case 'alarm': this._beep(880, 0.09, 0.13 * vol, 'square'); break;
      case 'pullup': this._beep(600, 0.12, 0.14 * vol, 'square'); break;
      case 'done': this._beep(700, 0.09, 0.13, 'square'); this._beep(1050, 0.09, 0.13, 'square'); this._beep(1400, 0.16, 0.15, 'square'); break;
    }
  }
}
