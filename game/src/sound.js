// Boom Blocks — synthesised sound effects.
// No audio files: every sound is built from oscillators and filtered noise
// through the Web Audio API, so the game still runs fully offline. The
// context is created lazily on the first user gesture (browsers block audio
// before that) and every method is a no-op until then, so headless runs and
// screenshot mode stay silent and error-free.
// v4: the sound set is unchanged — rumble and clank (the v3 additions) are
// exercised by the self-test on every run, themed backdrop or not.
// v6: unchanged again. The feel pass is visual (hit-stop, flash, squash,
// floating score); the audio bed it lands on was already right.

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.lastThudAt = 0;
    this.lastSplashAt = 0;
    this.lastBoomAt = 0;
    this.lastRumbleAt = 0;
    this.lastClankAt = 0;
  }

  /** Create the context. Call from a pointer or key gesture. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
    } catch (err) {
      // No audio on this machine / browser: stay silent, never throw.
      this.ctx = null;
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.5;
  }

  get enabled() {
    return !!this.ctx && !this.muted && this.ctx.state === 'running';
  }

  /** A burst of white noise through a low-pass filter. */
  noiseBurst(duration, filterFreq, gainValue, filterType = 'lowpass') {
    if (!this.enabled) return;
    const ctx = this.ctx;
    const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = filterFreq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainValue, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start();
  }

  /** A short sine blip that slides from one pitch to another. */
  tone(fromFreq, toFreq, duration, gainValue, type = 'sine') {
    if (!this.enabled) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(fromFreq, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, toFreq), ctx.currentTime + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainValue, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start();
    osc.stop(ctx.currentTime + duration + 0.02);
  }

  /** Explosion: a deep thump plus a noise blast and a low sub-thump a
   * beat later, so big blasts feel heavy instead of just loud. Chain
   * reactions that land within 120 ms of each other share one boom
   * instead of stacking five. */
  boom() {
    if (!this.enabled) return;
    const now = performance.now();
    if (now - this.lastBoomAt < 120) return;
    this.lastBoomAt = now;
    this.tone(140, 36, 0.5, 0.9);
    this.noiseBurst(0.45, 900, 0.7);
    setTimeout(() => this.tone(82, 30, 0.42, 0.55), 45);
  }

  /** Collapse rumble: a long, low noise roll for when a whole structure
   * comes down — the sound of a tower giving up. Throttled hard: one
   * rumble per collapse, never a machine-gun of them. */
  rumble() {
    if (!this.enabled) return;
    const now = performance.now();
    if (now - this.lastRumbleAt < 700) return;
    this.lastRumbleAt = now;
    this.noiseBurst(0.85, 190, 0.6);
    setTimeout(() => this.noiseBurst(0.5, 140, 0.35), 160);
  }

  /** A bright metallic clank for the hardest impacts (strength 0–1):
   * steel on steel, where a thud would be too soft. The 0.6 floor keeps
   * ordinary knocks on the thud path, so a clank still means something. */
  clank(strength) {
    if (!this.enabled) return;
    const now = performance.now();
    if (now - this.lastClankAt < 80) return;
    if (strength < 0.6) return;
    this.lastClankAt = now;
    this.tone(1250 + Math.random() * 500, 700, 0.07, 0.1 + 0.14 * strength, 'square');
    this.noiseBurst(0.05, 2600, 0.12, 'highpass');
  }

  /** Collision thud, throttled so a collapsing tower does not machine-gun. */
  thud(strength) {
    if (!this.enabled) return;
    const now = performance.now();
    if (now - this.lastThudAt < 90) return;
    if (strength < 0.22) return;
    this.lastThudAt = now;
    this.noiseBurst(0.09, 320, 0.25 + 0.45 * strength);
  }

  /** Water splash: a short band of hissed noise. */
  splash() {
    if (!this.enabled) return;
    const now = performance.now();
    if (now - this.lastSplashAt < 160) return;
    this.lastSplashAt = now;
    this.noiseBurst(0.22, 1400, 0.22, 'bandpass');
  }

  /** A soft pop when a body is placed. */
  pop() {
    this.tone(520, 240, 0.08, 0.18, 'triangle');
  }

  /** A click for buttons and tool switches. */
  click() {
    this.tone(880, 660, 0.05, 0.12, 'square');
  }

  /** A rising four-note arpeggio for a challenge win. */
  win() {
    if (!this.enabled) return;
    const notes = [523, 659, 784, 1047];
    notes.forEach((freq, i) => {
      setTimeout(() => this.tone(freq, freq, 0.22, 0.25, 'triangle'), i * 110);
    });
  }

  /** A low two-note sigh for a challenge loss. */
  lose() {
    this.tone(330, 220, 0.3, 0.2, 'triangle');
    setTimeout(() => this.tone(220, 147, 0.4, 0.2, 'triangle'), 180);
  }
}
