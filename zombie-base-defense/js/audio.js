/* ============================================================================
 * Zombie Base Defense — audio.js
 * ----------------------------------------------------------------------------
 * Fully synthesised audio via the Web Audio API — no asset files. Procedural
 * SFX (shots, explosions, zaps, UI) plus a generative ambient/boss music pad.
 * Lazily initialised on the first user gesture (autoplay policy). Master / SFX
 * / music volumes + mute, persisted through game settings.
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD, U = ZBD.utils;

  const audio = {
    ctx: null, master: null, sfxGain: null, musicGain: null,
    ready: false, muted: false,
    vol: { master: 0.8, sfx: 0.7, music: 0.4 },
    _lastShot: 0, _musicNodes: [], _musicTimer: null, _intensity: 'calm',

    init() {
      if (this.ready) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain(); this.master.connect(this.ctx.destination);
      this.sfxGain = this.ctx.createGain(); this.sfxGain.connect(this.master);
      this.musicGain = this.ctx.createGain(); this.musicGain.connect(this.master);
      this.ready = true; this.applyVolumes();
    },
    resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); },
    applyVolumes() {
      if (!this.ready) return;
      this.master.gain.value = this.muted ? 0 : this.vol.master;
      this.sfxGain.gain.value = this.vol.sfx;
      this.musicGain.gain.value = this.vol.music;
    },
    setVolume(which, v) { this.vol[which] = U.clamp(v, 0, 1); this.applyVolumes(); ZBD.game && ZBD.game.requestSave && ZBD.game.requestSave(); },
    toggleMute() { this.muted = !this.muted; this.applyVolumes(); return this.muted; },

    // ---- low-level voices ----
    _env(node, t, a, d, peak) { const g = this.ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); node.connect(g); g.connect(this.sfxGain); return g; },
    _noise(dur) { const n = Math.floor(this.ctx.sampleRate * dur), buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate), data = buf.getChannelData(0); for (let i = 0; i < n; i++) data[i] = Math.random() * 2 - 1; const s = this.ctx.createBufferSource(); s.buffer = buf; return s; },

    sfx(name) {
      if (!this.ready || this.muted) return;
      const t = this.ctx.currentTime;
      switch (name) {
        case 'shot': { const s = this._noise(0.06); const f = this.ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 800; s.connect(f); this._env(f, t, 0.001, 0.05, 0.25); s.start(t); s.stop(t + 0.07); break; }
        case 'cannon': case 'explosion': { const s = this._noise(name === 'explosion' ? 0.5 : 0.2); const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(1200, t); f.frequency.exponentialRampToValueAtTime(80, t + 0.4); s.connect(f); this._env(f, t, 0.002, name === 'explosion' ? 0.5 : 0.2, 0.6); s.start(t); s.stop(t + 0.6); const o = this.ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(35, t + 0.3); this._env(o, t, 0.001, 0.3, 0.5); o.start(t); o.stop(t + 0.4); break; }
        case 'zap': { const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(1400, t); o.frequency.exponentialRampToValueAtTime(300, t + 0.12); this._env(o, t, 0.001, 0.12, 0.18); o.start(t); o.stop(t + 0.14); break; }
        case 'laser': { const o = this.ctx.createOscillator(); o.type = 'square'; o.frequency.setValueAtTime(700, t); o.frequency.linearRampToValueAtTime(900, t + 0.08); this._env(o, t, 0.001, 0.08, 0.12); o.start(t); o.stop(t + 0.1); break; }
        case 'click': { const o = this.ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = 520; this._env(o, t, 0.001, 0.05, 0.12); o.start(t); o.stop(t + 0.06); break; }
        case 'build': { const o = this.ctx.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(300, t); o.frequency.linearRampToValueAtTime(600, t + 0.1); this._env(o, t, 0.001, 0.12, 0.2); o.start(t); o.stop(t + 0.14); break; }
        case 'upgrade': { [523, 659, 784].forEach((fr, i) => { const o = this.ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = fr; this._env(o, t + i * 0.06, 0.001, 0.12, 0.18); o.start(t + i * 0.06); o.stop(t + i * 0.06 + 0.14); }); break; }
        case 'sell': { const o = this.ctx.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(500, t); o.frequency.linearRampToValueAtTime(260, t + 0.12); this._env(o, t, 0.001, 0.14, 0.18); o.start(t); o.stop(t + 0.16); break; }
        case 'wave': { [392, 523].forEach((fr, i) => { const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fr; this._env(o, t + i * 0.12, 0.01, 0.25, 0.16); o.start(t + i * 0.12); o.stop(t + i * 0.12 + 0.28); }); break; }
        case 'boss': { const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(70, t); o.frequency.linearRampToValueAtTime(50, t + 1.2); this._env(o, t, 0.05, 1.2, 0.5); o.start(t); o.stop(t + 1.3); break; }
        case 'gameover': { [330, 277, 233, 175].forEach((fr, i) => { const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fr; this._env(o, t + i * 0.18, 0.02, 0.3, 0.25); o.start(t + i * 0.18); o.stop(t + i * 0.18 + 0.34); }); break; }
        case 'ability': { const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(200, t); o.frequency.exponentialRampToValueAtTime(1200, t + 0.3); this._env(o, t, 0.01, 0.3, 0.25); o.start(t); o.stop(t + 0.32); break; }
        case 'achieve': { [659, 784, 1047].forEach((fr, i) => { const o = this.ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = fr; this._env(o, t + i * 0.08, 0.001, 0.2, 0.2); o.start(t + i * 0.08); o.stop(t + i * 0.08 + 0.22); }); break; }
      }
    },

    // throttled per-shot sound keyed by tower archetype
    towerFire(id) {
      if (!this.ready || this.muted) return;
      const now = performance.now(); if (now - this._lastShot < 45) return; this._lastShot = now;
      if (id === 'tesla' || id === 'plasma' || id === 'quantum') this.sfx('zap');
      else if (id === 'laser') this.sfx('laser');
      else if (id === 'rocket' || id === 'mortar' || id === 'nuclear') this.sfx('cannon');
      else if (id === 'flamethrower' || id === 'freeze' || id === 'poison' || id === 'acid') { /* soft, skip */ }
      else this.sfx('shot');
    },
    onWaveStart(boss) { this.resume(); this.sfx(boss ? 'boss' : 'wave'); this.setMusicIntensity(boss ? 'boss' : 'combat'); },

    /* ---- generative music pad (Phase 5 expands) ---- */
    setMusicIntensity(level) {
      if (!this.ready) return;
      this._intensity = level;
      if (!this._musicTimer) this.startMusic();
    },
    startMusic() {
      if (!this.ready || this._musicTimer) return;
      const chords = { calm: [[55, 82.4, 110], [49, 73.4, 98]], combat: [[55, 82.4, 110, 164.8], [65.4, 98, 130.8]], boss: [[41.2, 61.7, 82.4], [43.6, 65.4, 87.3]] };
      let idx = 0;
      const play = () => {
        const set = chords[this._intensity] || chords.calm; const chord = set[idx % set.length]; idx++;
        const t = this.ctx.currentTime, dur = this._intensity === 'boss' ? 2.2 : 3.4;
        chord.forEach((fr) => {
          const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fr;
          const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = this._intensity === 'boss' ? 500 : 320;
          const g = this.ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.12, t + 0.6); g.gain.linearRampToValueAtTime(0.0001, t + dur);
          o.connect(f); f.connect(g); g.connect(this.musicGain); o.start(t); o.stop(t + dur + 0.1);
        });
      };
      play(); this._musicTimer = setInterval(play, (this._intensity === 'boss' ? 2200 : 3400));
    },
    stopMusic() { if (this._musicTimer) { clearInterval(this._musicTimer); this._musicTimer = null; } },

    serialize() { return { vol: this.vol, muted: this.muted }; },
    load(s) { if (!s) return; if (s.vol) this.vol = Object.assign(this.vol, s.vol); this.muted = !!s.muted; this.applyVolumes(); },
  };

  ZBD.audio = audio;
})();
