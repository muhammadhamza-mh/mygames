/* ============================================================
   save.js — shared micro-utilities (loaded first) + LocalStorage
   ============================================================ */

/* ---- shared helpers used across all modules ---- */
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const dist = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);
const randf = (a, b) => a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
const choice = arr => arr[Math.floor(Math.random() * arr.length)];
const TAU = Math.PI * 2;

function angDiff(a, b) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}
function angLerp(a, b, t) { return a + angDiff(a, b) * clamp(t, 0, 1); }

function fmtNum(n) {
  n = Math.round(n);
  if (n >= 100000) return (n / 1000).toFixed(0) + 'k';
  if (n >= 10000) return (n / 1000).toFixed(1) + 'k';
  return String(n);
}

function easeOutBack(t) {
  const c = 1.70158;
  t = t - 1;
  return 1 + (c + 1) * t * t * t + c * t * t;
}

/* ---- persistence ---- */
const SaveSys = {
  KEY: 'endless_bastion_v1',

  data: null,

  defaults() {
    return {
      best: 0,
      settings: {
        volMaster: 0.8,
        volSfx: 0.9,
        volMusic: 0.45,
        musicOn: true,
        quality: 'high',
        dmgNumbers: true,
        auto: false,
      },
      daily: { seed: '', bestScore: 0, bestWave: 0 },
    };
  },

  load() {
    let d = this.defaults();
    try {
      const raw = localStorage.getItem(this.KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        d.best = parsed.best || 0;
        Object.assign(d.settings, parsed.settings || {});
        Object.assign(d.daily, parsed.daily || {});
      }
    } catch (e) { /* private mode / corrupt save — use defaults */ }
    this.data = d;
    return d;
  },

  save() {
    try { localStorage.setItem(this.KEY, JSON.stringify(this.data)); }
    catch (e) { /* storage unavailable */ }
  },

  /* record results for the current run; returns true if new all-time best */
  recordRun(score, wave, seed) {
    let newBest = false;
    if (score > this.data.best) { this.data.best = score; newBest = true; }
    if (this.data.daily.seed !== seed) {
      this.data.daily = { seed, bestScore: 0, bestWave: 0 };
    }
    if (score > this.data.daily.bestScore) this.data.daily.bestScore = score;
    if (wave > this.data.daily.bestWave) this.data.daily.bestWave = wave;
    this.save();
    return newBest;
  },

  /* ensure daily record matches today's seed (clears stale day) */
  syncDaily(seed) {
    if (this.data.daily.seed !== seed) {
      this.data.daily = { seed, bestScore: 0, bestWave: 0 };
      this.save();
    }
  },

  resetBest() {
    this.data.best = 0;
    this.data.daily.bestScore = 0;
    this.data.daily.bestWave = 0;
    this.save();
  },
};
