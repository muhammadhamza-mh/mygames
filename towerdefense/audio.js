/* ============================================================
   audio.js — WebAudio synthesized SFX + ambient music
   No external files; all sounds generated procedurally.
   ============================================================ */

const AudioSys = (() => {
  let ctx = null;
  let masterGain = null, sfxGain = null, musicGain = null;
  let noiseBuf = null;
  let musicTimer = null, musicStep = 0;
  const lastPlayed = {};   // per-sound throttle timestamps
  let activeVoices = 0;
  const MAX_VOICES = 24;

  /* per-sound minimum gap in ms (important at 8× speed) */
  const THROTTLE = {
    shoot: 50, cannon: 90, flame: 120, frost: 80, death: 55, coin: 70,
    hit: 60, place: 80, upgrade: 120, sell: 120, wave: 400, leak: 180,
    boss: 600, victory: 800, gameover: 1000, click: 40, deny: 150, super: 300,
  };

  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      masterGain = ctx.createGain();
      sfxGain = ctx.createGain();
      musicGain = ctx.createGain();
      sfxGain.connect(masterGain);
      musicGain.connect(masterGain);
      masterGain.connect(ctx.destination);
      // pre-render 1s of white noise
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      applyVolumes();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return true;
  }

  function applyVolumes() {
    if (!ctx) return;
    const s = SaveSys.data.settings;
    masterGain.gain.value = s.volMaster;
    sfxGain.gain.value = s.volSfx;
    musicGain.gain.value = s.musicOn ? s.volMusic * 0.5 : 0;
  }

  function unlock() {
    if (ensure() && SaveSys.data.settings.musicOn && !musicTimer) startMusic();
  }

  /* ---- synth building blocks ---- */
  function env(t0, attack, dur, peak) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    return g;
  }

  function osc(type, f0, f1, t0, dur, peak, dest) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
    const g = env(t0, 0.004, dur, peak);
    o.connect(g); g.connect(dest);
    o.start(t0); o.stop(t0 + dur + 0.05);
    countVoice(o);
  }

  function noise(t0, dur, peak, filterFreq, dest, q) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = filterFreq;
    f.Q.value = q || 0.9;
    const g = env(t0, 0.003, dur, peak);
    src.connect(f); f.connect(g); g.connect(dest);
    src.start(t0); src.stop(t0 + dur + 0.05);
    countVoice(src);
  }

  function thump(t0, f0, dur, peak, dest) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(f0, t0);
    o.frequency.exponentialRampToValueAtTime(28, t0 + dur);
    const g = env(t0, 0.004, dur, peak);
    o.connect(g); g.connect(dest);
    o.start(t0); o.stop(t0 + dur + 0.05);
    countVoice(o);
  }

  function countVoice(node) {
    activeVoices++;
    node.onended = () => { activeVoices--; };
  }

  /* ---- sound definitions ---- */
  const SOUNDS = {
    shoot(t, v) {
      noise(t, 0.07, 0.14 * v, 2600, sfxGain, 1.4);
      osc('square', 720 * randf(0.9, 1.1), 230, t, 0.07, 0.045 * v, sfxGain);
    },
    cannon(t, v) {
      thump(t, 150, 0.34, 0.5 * v, sfxGain);
      noise(t, 0.22, 0.3 * v, 420, sfxGain, 0.6);
      noise(t + 0.01, 0.1, 0.16 * v, 2000, sfxGain, 0.8);
    },
    super(t, v) {
      thump(t, 190, 0.45, 0.6 * v, sfxGain);
      noise(t, 0.3, 0.35 * v, 300, sfxGain, 0.5);
      osc('sawtooth', 100, 36, t, 0.4, 0.12 * v, sfxGain);
    },
    flame(t, v) {
      noise(t, 0.25, 0.07 * v, 900 * randf(0.8, 1.25), sfxGain, 0.5);
    },
    frost(t, v) {
      osc('sine', 1500, 480, t, 0.18, 0.1 * v, sfxGain);
      osc('sine', 2240, 760, t + 0.02, 0.15, 0.05 * v, sfxGain);
    },
    hit(t, v) {
      noise(t, 0.035, 0.06 * v, 3300, sfxGain, 1.8);
    },
    death(t, v) {
      osc('square', 330 * randf(0.85, 1.18), 70, t, 0.16, 0.1 * v, sfxGain);
      noise(t, 0.1, 0.08 * v, 1300, sfxGain, 1);
    },
    coin(t, v) {
      osc('sine', 1318, 1318, t, 0.06, 0.08 * v, sfxGain);
      osc('sine', 1975, 1975, t + 0.055, 0.1, 0.07 * v, sfxGain);
    },
    place(t, v) {
      thump(t, 240, 0.14, 0.3 * v, sfxGain);
      noise(t, 0.06, 0.08 * v, 1800, sfxGain, 1);
    },
    upgrade(t, v) {
      [523, 659, 784, 1046].forEach((f, i) =>
        osc('triangle', f, f, t + i * 0.055, 0.13, 0.09 * v, sfxGain));
    },
    sell(t, v) {
      osc('sine', 880, 880, t, 0.07, 0.08 * v, sfxGain);
      osc('sine', 587, 587, t + 0.07, 0.12, 0.08 * v, sfxGain);
    },
    wave(t, v) {
      osc('sawtooth', 196, 247, t, 0.3, 0.07 * v, sfxGain);
      osc('sawtooth', 294, 370, t + 0.16, 0.34, 0.07 * v, sfxGain);
      osc('triangle', 392, 494, t + 0.32, 0.4, 0.08 * v, sfxGain);
    },
    boss(t, v) {
      osc('sawtooth', 98, 92, t, 0.7, 0.13 * v, sfxGain);
      osc('sawtooth', 49, 46, t, 0.8, 0.16 * v, sfxGain);
      thump(t + 0.05, 90, 0.5, 0.35 * v, sfxGain);
    },
    leak(t, v) {
      osc('sawtooth', 180, 70, t, 0.3, 0.14 * v, sfxGain);
      thump(t, 110, 0.25, 0.3 * v, sfxGain);
    },
    victory(t, v) {
      [523, 659, 784, 1046, 1318].forEach((f, i) =>
        osc('triangle', f, f, t + i * 0.085, 0.22, 0.08 * v, sfxGain));
    },
    gameover(t, v) {
      [392, 311, 262, 196, 131].forEach((f, i) =>
        osc('sawtooth', f, f * 0.97, t + i * 0.21, 0.4, 0.08 * v, sfxGain));
      thump(t + 1.0, 80, 0.9, 0.3 * v, sfxGain);
    },
    click(t, v) {
      noise(t, 0.025, 0.05 * v, 2400, sfxGain, 2);
    },
    deny(t, v) {
      osc('square', 220, 180, t, 0.09, 0.05 * v, sfxGain);
      osc('square', 165, 140, t + 0.08, 0.11, 0.05 * v, sfxGain);
    },
  };

  function play(name, opts = {}) {
    if (!ctx || ctx.state !== 'running') return;
    if (activeVoices > MAX_VOICES) return;
    const now = performance.now();
    const gap = THROTTLE[name] || 60;
    if (lastPlayed[name] && now - lastPlayed[name] < gap) return;
    lastPlayed[name] = now;
    const fn = SOUNDS[name];
    if (fn) fn(ctx.currentTime, opts.vol !== undefined ? opts.vol : 1);
  }

  /* ---- ambient generative music ---- */
  const CHORDS = [
    [110.0, 164.8, 220.0, 261.6],   // Am
    [87.3, 130.8, 174.6, 220.0],    // F
    [98.0, 146.8, 196.0, 246.9],    // G
    [82.4, 123.5, 164.8, 207.7],    // E(ish)
  ];
  const PENTA = [220, 261.6, 293.7, 329.6, 392, 440, 523.3];

  function musicBar() {
    if (!ctx || ctx.state !== 'running') return;
    const s = SaveSys.data.settings;
    if (!s.musicOn) return;
    const t = ctx.currentTime + 0.05;
    const chord = CHORDS[musicStep % CHORDS.length];
    musicStep++;
    // soft pad
    chord.forEach(f => {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f;
      o.detune.value = randf(-6, 6);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.05, t + 1.4);
      g.gain.linearRampToValueAtTime(0.035, t + 3.2);
      g.gain.linearRampToValueAtTime(0.0001, t + 4.4);
      const f2 = ctx.createBiquadFilter();
      f2.type = 'lowpass'; f2.frequency.value = 900;
      o.connect(f2); f2.connect(g); g.connect(musicGain);
      o.start(t); o.stop(t + 4.6);
    });
    // sparse melody notes
    for (let i = 0; i < 2; i++) {
      if (Math.random() < 0.65) {
        const nt = t + 0.4 + Math.random() * 3.2;
        const f = choice(PENTA);
        const o = ctx.createOscillator();
        o.type = 'sine'; o.frequency.value = f * 2;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, nt);
        g.gain.linearRampToValueAtTime(0.035, nt + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, nt + 1.6);
        o.connect(g); g.connect(musicGain);
        o.start(nt); o.stop(nt + 1.7);
      }
    }
  }

  function startMusic() {
    if (!ensure() || musicTimer) return;
    musicBar();
    musicTimer = setInterval(musicBar, 4200);
  }

  function stopMusic() {
    if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
  }

  function setMusicOn(on) {
    SaveSys.data.settings.musicOn = on;
    applyVolumes();
    if (on) startMusic(); else stopMusic();
  }

  return { unlock, play, applyVolumes, startMusic, stopMusic, setMusicOn };
})();
