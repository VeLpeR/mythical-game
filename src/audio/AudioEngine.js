/**
 * Zero-asset Web Audio API procedural soundscape:
 * - Unlocks cleanly on first user gesture (zero autoplay warnings)
 * - Low-register Tanpura drone that shifts pitch & harmonic intensity in combat / boss arenas
 * - Dynamic Tabla percussion rhythm
 * - Synthesized SFX for Khadga slashes, Gada impacts, metallic parries, elemental Astras, and shrine bells
 */
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.droneGain = null;
    this.droneFilter = null;
    this.muted = false;
    this.volumeLevel = 0.36;
    this.initialized = false;
    this.inCombat = false;
    this.inBossArena = false;
    this._tablaTimer = 0;
    this._tablaStep = 0;
    this._biomeTimer = 0;
    this._currentBiome = 'Gurukul Village';
    this._droneOscs = [];
    this._baseDroneFreqs = [98.0, 146.83, 196.0, 196.6]; // G2 - D3 - G3
    this._noiseBuffer = null;
    this._gestureBound = false;

    this._bindFirstGestureUnlock();
  }

  _bindFirstGestureUnlock() {
    if (this._gestureBound || typeof window === 'undefined') return;
    this._gestureBound = true;
    const unlock = () => {
      this.init();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
  }

  init() {
    if (typeof navigator !== 'undefined' && navigator.userActivation && !navigator.userActivation.hasBeenActive) {
      return;
    }
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.volumeLevel;
    this.masterGain.connect(this.ctx.destination);

    this.droneFilter = this.ctx.createBiquadFilter();
    this.droneFilter.type = 'lowpass';
    this.droneFilter.frequency.value = 380;
    this.droneFilter.Q.value = 2.2;

    this.droneGain = this.ctx.createGain();
    this.droneGain.gain.value = 0.14;
    this.droneFilter.connect(this.droneGain);
    this.droneGain.connect(this.masterGain);

    this._noiseBuffer = this._createNoiseBuffer(1.0);
    this._startTanpuraDrone();
    this.initialized = true;
  }

  _createNoiseBuffer(seconds) {
    const len = Math.floor(this.ctx.sampleRate * seconds);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  _startTanpuraDrone() {
    if (!this.ctx) return;
    this._baseDroneFreqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = idx % 2 === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.value = f;
      g.gain.value = idx === 0 ? 0.28 : 0.14;
      osc.connect(g);
      g.connect(this.droneFilter);
      osc.start();
      this._droneOscs.push(osc);
    });
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volumeLevel, this.ctx.currentTime, 0.05);
    }
    return this.muted;
  }

  setMasterVolume(vol) {
    this.volumeLevel = Math.max(0, Math.min(1, Number(vol) || 0));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.volumeLevel, this.ctx.currentTime, 0.05);
    }
  }

  update(dt, inCombat, inBossArena = false, regionName = 'Gurukul Village') {
    this.inCombat = inCombat;
    this.inBossArena = inBossArena;
    this._currentBiome = regionName || 'Gurukul Village';
    if (!this.initialized || this.muted || !this.ctx || this.ctx.state !== 'running') return;

    const t = this.ctx.currentTime;
    // Dynamic Tanpura pitch & harmonic intensity shift in combat / boss arenas
    const pitchMult = inBossArena ? 1.122 : inCombat ? 1.059 : 1.0; // Shift up minor 2nd / major 2nd tension
    const cutoff = inBossArena ? 680 : inCombat ? 510 : 360;
    const targetGain = inBossArena ? 0.22 : inCombat ? 0.17 : 0.13;

    this.droneFilter.frequency.setTargetAtTime(cutoff, t, 0.35);
    this.droneGain.gain.setTargetAtTime(targetGain, t, 0.35);
    this._droneOscs.forEach((osc, i) => {
      osc.frequency.setTargetAtTime(this._baseDroneFreqs[i] * pitchMult, t, 0.45);
    });

    // Subtle biome atmosphere chimes / elemental breeze pulses when exploring
    this._biomeTimer += dt;
    if (!this.inCombat && this._biomeTimer >= 4.2) {
      this._biomeTimer = 0;
      this._playBiomeAmbience(this._currentBiome);
    }

    if (this.inCombat) {
      this._tablaTimer += dt;
      const stepDur = inBossArena ? 0.18 : 0.22;
      if (this._tablaTimer >= stepDur) {
        this._tablaTimer = 0;
        this._playTablaBeat(this._tablaStep % 8);
        this._tablaStep++;
      }
    } else {
      this._tablaTimer = 0;
    }
  }

  _playBiomeAmbience(biome) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    if (biome.includes('Agni') || biome.includes('Citadel')) {
      // Soft volcanic ember crackle
      if (!this._noiseBuffer) return;
      const src = this.ctx.createBufferSource();
      src.buffer = this._noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(biome.includes('Agni') ? 1600 : 280, t);
      bp.Q.value = 3.5;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.03, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.masterGain);
      src.start(t);
      src.stop(t + 0.38);
      return;
    }
    // Gentle temple / forest / water pentatonic shimmer
    const scale = biome.includes('Varuna') || biome.includes('Naga')
      ? [293.66, 392.0, 440.0, 587.33]
      : biome.includes('Vayu')
      ? [329.63, 493.88, 659.25]
      : [261.63, 329.63, 392.0, 523.25];
    const freq = scale[Math.floor(Math.random() * scale.length)];
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.032, t + 0.18);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + 1.25);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 1.3);
  }

  _playTablaBeat(step) {
    const t = this.ctx.currentTime;
    if (step === 2 || step === 6) return;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    if (step === 0 || step === 1 || step === 7) {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(116, t);
      osc.frequency.exponentialRampToValueAtTime(58, t + 0.14);
      gain.gain.setValueAtTime(0.17, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(355, t);
      osc.frequency.exponentialRampToValueAtTime(260, t + 0.08);
      gain.gain.setValueAtTime(0.095, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    }

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.18);
  }

  playSwing(heavy = false, weaponId = 'khadga') {
    if (!this.initialized || this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;

    // Air slash filtered noise
    if (this._noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this._noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(heavy ? 480 : 1200, t);
      bp.frequency.exponentialRampToValueAtTime(heavy ? 180 : 420, t + (heavy ? 0.22 : 0.12));
      bp.Q.value = 1.8;

      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(heavy ? 0.24 : 0.16, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + (heavy ? 0.23 : 0.13));
      src.connect(bp);
      bp.connect(ng);
      ng.connect(this.masterGain);
      src.start(t);
      src.stop(t + 0.24);
    }

    // Weighty Gada low-end body or sharp Khadga whistle
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const isMace = weaponId === 'gada' || weaponId === 'vajra_gada';
    osc.type = isMace || heavy ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(isMace ? 155 : 340, t);
    osc.frequency.exponentialRampToValueAtTime(isMace ? 48 : 115, t + (heavy ? 0.2 : 0.11));
    gain.gain.setValueAtTime(heavy ? 0.2 : 0.12, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + (heavy ? 0.21 : 0.12));
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.22);
  }

  playHit(armorBreak = false, heavy = false) {
    if (!this.initialized || this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = armorBreak ? 'sawtooth' : 'square';
    osc.frequency.setValueAtTime(armorBreak ? 240 : heavy ? 120 : 155, t);
    osc.frequency.exponentialRampToValueAtTime(38, t + (heavy ? 0.18 : 0.13));
    gain.gain.setValueAtTime(armorBreak ? 0.26 : heavy ? 0.22 : 0.15, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + (heavy ? 0.19 : 0.14));
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.2);
  }

  playParry() {
    if (!this.initialized || this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    // Metallic bell partials (inharmonic clang + golden ring)
    [940, 1485, 2240, 3110].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.18 / (i + 1), t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.44);
    });
  }

  playAstraChime(astraId) {
    if (!this.initialized || this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;

    // Elemental burst texture
    if (this._noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this._noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      const ng = this.ctx.createGain();

      if (astraId === 'agneyastra') {
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1600, t);
        filter.frequency.exponentialRampToValueAtTime(220, t + 0.55);
      } else if (astraId === 'varunastra') {
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(320, t);
        filter.frequency.exponentialRampToValueAtTime(1400, t + 0.5);
        filter.Q.value = 3.0;
      } else {
        filter.type = 'highpass';
        filter.frequency.setValueAtTime(900, t);
        filter.frequency.exponentialRampToValueAtTime(2400, t + 0.45);
      }
      ng.gain.setValueAtTime(0.24, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
      src.connect(filter);
      filter.connect(ng);
      ng.connect(this.masterGain);
      src.start(t);
      src.stop(t + 0.62);
    }

    const chords = {
      agneyastra: [293.66, 440, 587.33],
      varunastra: [261.63, 392, 523.25],
      vayavyastra: [329.63, 493.88, 659.25],
      brahmastra: [98.0, 196.0, 293.66, 440, 587.33, 880],
    };
    const notes = chords[astraId] || [293.66, 440];
    notes.forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = astraId === 'brahmastra' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t + idx * 0.035);
      gain.gain.setValueAtTime(0.15, t + idx * 0.035);
      gain.gain.exponentialRampToValueAtTime(0.001, t + (astraId === 'brahmastra' ? 1.25 : 0.8));
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t + idx * 0.035);
      osc.stop(t + 1.3);
    });
  }

  playShrineBell() {
    if (!this.initialized || this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    [392.0, 783.99, 1174.66, 1567.98].forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.15 / (idx * 0.6 + 1), t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 1.15);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 1.2);
    });
  }
}
