/* IRONWRECK — Synthesized Web Audio Engine (Zero External Dependencies) */
window.IRONWRECK = window.IRONWRECK || {};

(function (IW) {
  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.sfxGain = null;
      this.engineGain = null;
      this.musicGain = null;
      this.noiseBuffer = null;

      this.volSfx = 0.8;
      this.volEngine = 0.65;
      this.volMusic = 0.35;
      this.muted = false;
      this.initialized = false;

      // Live engine nodes
      this.engOsc1 = null;
      this.engOsc2 = null;
      this.engFilter = null;
      this.engAmp = null;

      // Live screech nodes
      this.screechFilter = null;
      this.screechAmp = null;

      // Ambient industrial pulse
      this.musicTimer = null;
      this.musicStep = 0;
    }

    unlock() {
      if (this.initialized) {
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;

      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.sfxGain = this.ctx.createGain();
        this.engineGain = this.ctx.createGain();
        this.musicGain = this.ctx.createGain();

        this.sfxGain.connect(this.master);
        this.engineGain.connect(this.master);
        this.musicGain.connect(this.master);
        this.master.connect(this.ctx.destination);

        // Pre-bake white noise buffer
        const len = this.ctx.sampleRate * 1.5;
        this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = this.noiseBuffer.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

        this._setupEngineLoop();
        this._setupScreechLoop();
        this._setupAmbientLoop();
        this.applyVolumes();
        this.initialized = true;
      } catch (e) {
        // Ignore Web Audio failures on restricted devices
      }
    }

    _setupEngineLoop() {
      const ctx = this.ctx;
      this.engOsc1 = ctx.createOscillator();
      this.engOsc2 = ctx.createOscillator();
      this.engFilter = ctx.createBiquadFilter();
      this.engAmp = ctx.createGain();

      this.engOsc1.type = 'sawtooth';
      this.engOsc2.type = 'triangle';
      this.engOsc1.frequency.value = 52;
      this.engOsc2.frequency.value = 26;

      this.engFilter.type = 'lowpass';
      this.engFilter.frequency.value = 240;
      this.engFilter.Q.value = 3.2;

      this.engAmp.gain.value = 0.0;

      this.engOsc1.connect(this.engFilter);
      this.engOsc2.connect(this.engFilter);
      this.engFilter.connect(this.engAmp);
      this.engAmp.connect(this.engineGain);

      this.engOsc1.start();
      this.engOsc2.start();
    }

    _setupScreechLoop() {
      const ctx = this.ctx;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;

      this.screechFilter = ctx.createBiquadFilter();
      this.screechFilter.type = 'bandpass';
      this.screechFilter.frequency.value = 1450;
      this.screechFilter.Q.value = 9.0;

      this.screechAmp = ctx.createGain();
      this.screechAmp.gain.value = 0;

      src.connect(this.screechFilter);
      this.screechFilter.connect(this.screechAmp);
      this.screechAmp.connect(this.sfxGain);
      src.start();
    }

    _setupAmbientLoop() {
      // Subtle dark industrial bass pulse during play
      const notes = [41.2, 41.2, 48.99, 36.71];
      this.musicTimer = setInterval(() => {
        if (!this.ctx || this.muted || this.volMusic <= 0.01 || !this._playingMusic) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const flt = this.ctx.createBiquadFilter();
        const g = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(notes[this.musicStep % notes.length], now);
        flt.type = 'lowpass';
        flt.frequency.setValueAtTime(220, now);
        flt.frequency.exponentialRampToValueAtTime(75, now + 0.42);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.14, now + 0.03);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
        osc.connect(flt);
        flt.connect(g);
        g.connect(this.musicGain);
        osc.start(now);
        osc.stop(now + 0.48);
        this.musicStep++;
      }, 500);
    }

    setMusicActive(active) {
      this._playingMusic = active;
    }

    setVolumes(sfx, engine, music) {
      this.volSfx = sfx;
      this.volEngine = engine;
      this.volMusic = music;
      this.applyVolumes();
    }

    setMuted(m) {
      this.muted = m;
      this.applyVolumes();
    }

    applyVolumes() {
      if (!this.initialized) return;
      const now = this.ctx.currentTime;
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.85, now, 0.04);
      this.sfxGain.gain.setTargetAtTime(this.volSfx, now, 0.04);
      this.engineGain.gain.setTargetAtTime(this.volEngine * 0.45, now, 0.05);
      this.musicGain.gain.setTargetAtTime(this.volMusic * 0.45, now, 0.08);
    }

    updateEngine(active, speedRatio, boosting, driftSlip, pitchMult) {
      if (!this.initialized || !this.engAmp) return;
      const now = this.ctx.currentTime;
      if (!active) {
        this.engAmp.gain.setTargetAtTime(0, now, 0.08);
        this.screechAmp.gain.setTargetAtTime(0, now, 0.05);
        return;
      }
      const pm = pitchMult || 1;
      const clamped = Math.min(1.5, Math.max(0, speedRatio));
      const baseHz = (46 + clamped * 118 + (boosting ? 42 : 0)) * pm;
      this.engOsc1.frequency.setTargetAtTime(baseHz, now, 0.05);
      this.engOsc2.frequency.setTargetAtTime(baseHz * 0.5, now, 0.05);
      this.engFilter.frequency.setTargetAtTime(210 + clamped * 620 + (boosting ? 480 : 0), now, 0.06);
      this.engAmp.gain.setTargetAtTime(0.16 + clamped * 0.14 + (boosting ? 0.08 : 0), now, 0.06);

      // Tire screech based on lateral slip
      const screechLevel = Math.min(0.24, Math.max(0, (driftSlip - 0.15) * 0.36));
      this.screechFilter.frequency.setTargetAtTime(1250 + Math.min(700, driftSlip * 500), now, 0.05);
      this.screechAmp.gain.setTargetAtTime(screechLevel, now, 0.04);
    }

    _burstNoise(duration, filterType, freqStart, freqEnd, gainPeak) {
      if (!this.initialized || this.muted || !this.noiseBuffer) return;
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const flt = this.ctx.createBiquadFilter();
      flt.type = filterType;
      flt.frequency.setValueAtTime(freqStart, now);
      if (freqEnd) flt.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(gainPeak, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + duration);
      src.connect(flt); flt.connect(g); g.connect(this.sfxGain);
      src.start(now); src.stop(now + duration + 0.02);
    }

    playMG() {
      if (!this.initialized || this.muted) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(210 + (Math.random() - 0.5) * 35, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.065);
      g.gain.setValueAtTime(0.22, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      osc.connect(g); g.connect(this.sfxGain);
      osc.start(now); osc.stop(now + 0.075);
      this._burstNoise(0.055, 'highpass', 1400, 700, 0.16);
    }

    playRocket() {
      if (!this.initialized || this.muted) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.24);
      g.gain.setValueAtTime(0.32, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.connect(g); g.connect(this.sfxGain);
      osc.start(now); osc.stop(now + 0.27);
      this._burstNoise(0.38, 'bandpass', 900, 260, 0.3);
    }

    playEnergy() {
      if (!this.initialized || this.muted) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1180, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.32);
      g.gain.setValueAtTime(0.28, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      osc.connect(g); g.connect(this.sfxGain);
      osc.start(now); osc.stop(now + 0.35);
      this._burstNoise(0.18, 'bandpass', 2400, 500, 0.16);
    }

    playMineDrop() {
      if (!this.initialized || this.muted) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.setValueAtTime(780, now + 0.08);
      g.gain.setValueAtTime(0.12, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(g); g.connect(this.sfxGain);
      osc.start(now); osc.stop(now + 0.19);
    }

    playExplosion(scale) {
      if (!this.initialized || this.muted) return;
      const s = scale || 1;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(125, now);
      osc.frequency.exponentialRampToValueAtTime(22, now + 0.55 * s);
      g.gain.setValueAtTime(0.55 * Math.min(1.2, s), now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.62 * s);
      osc.connect(g); g.connect(this.sfxGain);
      osc.start(now); osc.stop(now + 0.65 * s);

      this._burstNoise(0.68 * s, 'lowpass', 950, 110, 0.52 * Math.min(1.2, s));
      this._burstNoise(0.26 * s, 'bandpass', 2100, 400, 0.25);
    }

    playHitSpark() {
      if (!this.initialized || this.muted) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1900 + Math.random() * 900, now);
      osc.frequency.exponentialRampToValueAtTime(600, now + 0.07);
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.connect(g); g.connect(this.sfxGain);
      osc.start(now); osc.stop(now + 0.085);
    }

    playCrash(intensity) {
      if (!this.initialized || this.muted) return;
      const v = Math.min(1, Math.max(0.15, intensity || 0.5));
      this._burstNoise(0.22, 'lowpass', 720, 120, 0.36 * v);
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(92, now);
      osc.frequency.exponentialRampToValueAtTime(28, now + 0.16);
      g.gain.setValueAtTime(0.25 * v, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(g); g.connect(this.sfxGain);
      osc.start(now); osc.stop(now + 0.19);
    }

    playBoost() {
      if (!this.initialized || this.muted) return;
      this._burstNoise(0.32, 'bandpass', 600, 2200, 0.2);
    }

    playPowerup() {
      if (!this.initialized || this.muted) return;
      const now = this.ctx.currentTime;
      [523, 659, 784, 1046].forEach((hz, idx) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        const t = now + idx * 0.055;
        osc.frequency.setValueAtTime(hz, t);
        g.gain.setValueAtTime(0.15, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        osc.connect(g); g.connect(this.sfxGain);
        osc.start(t); osc.stop(t + 0.2);
      });
    }

    playUI(type) {
      if (!this.initialized || this.muted) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      if (type === 'connect') {
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.setValueAtTime(660, now + 0.08);
        g.gain.setValueAtTime(0.14, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        osc.connect(g); g.connect(this.sfxGain);
        osc.start(now); osc.stop(now + 0.25);
      } else {
        osc.frequency.setValueAtTime(type === 'back' ? 320 : 620, now);
        osc.frequency.exponentialRampToValueAtTime(type === 'back' ? 210 : 880, now + 0.045);
        g.gain.setValueAtTime(0.08, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
        osc.connect(g); g.connect(this.sfxGain);
        osc.start(now); osc.stop(now + 0.06);
      }
    }
  }

  IW.sound = new SoundEngine();
})(window.IRONWRECK);
