/* ============================================================================
 * Zombie Base Defense — config.js
 * ----------------------------------------------------------------------------
 * Establishes the global `ZBD` namespace and holds ALL balance constants and
 * scaling formulas. This is the single source of truth for tuning the game:
 * an economy/systems designer can re-balance the entire game from this file.
 *
 * Loaded first (before every other script). Everything else hangs off ZBD.
 * ==========================================================================*/
(function () {
  'use strict';

  // Root namespace shared by every module. Plain global so the game runs from
  // file:// with simple ordered <script> tags (no bundler / no ES modules).
  const ZBD = (window.ZBD = window.ZBD || {});
  ZBD.data = ZBD.data || {};      // static content (towers, zombies, ...)
  ZBD.systems = ZBD.systems || {};// gameplay systems
  ZBD.ui = ZBD.ui || {};          // DOM UI controllers

  const TILE = 44;  // world-pixels per grid cell
  const GRID = 40;  // 40 x 40 buildable grid

  const CONFIG = {
    version: '1.0.0',
    saveKey: 'zbd_save_v1',
    autosaveInterval: 30,            // seconds between autosaves

    // ---------------------------------------------------------------- map ----
    grid: GRID,
    tile: TILE,
    worldW: GRID * TILE,
    worldH: GRID * TILE,

    // Command Center footprint: a `size`x`size` block centered on the grid.
    core: {
      size: 3,
      tx: Math.floor(GRID / 2) - 1,  // top-left tile X (19)
      ty: Math.floor(GRID / 2) - 1,  // top-left tile Y (19)
      hpByLevel: [1000, 2000, 4000, 8000, 15000],
      // cost to upgrade FROM level i (0-based) TO i+1
      upgradeCost: [
        { coins: 600,   steel: 25 },
        { coins: 1800,  steel: 70 },
        { coins: 4500,  steel: 180 },
        { coins: 11000, steel: 450 },
      ],
    },

    spawnCount: 4,                   // enemy spawn points along the edges

    // ------------------------------------------------------------- camera ----
    camera: { minZoom: 0.42, maxZoom: 2.2, defaultZoom: 0.85, panSpeed: 720, edgePan: true, edgePanZone: 60 },

    // ---------------------------------------------------- start resources ----
    start: { coins: 320, steel: 0, research: 0, tokens: 0 },

    // ------------------------------------------------------------ economy ----
    economy: {
      killCoinBase: 4,        // coins per "1 reward unit" zombie killed
      waveClearBase: 45,      // flat coins for clearing a wave
      waveClearPerWave: 14,   // + this * waveNumber
      researchPerKill: 0.4,   // research points per kill (fractional, accrues)
      researchPerWave: 6,
      steelPerWave: 2,        // steel on wave clear (+ scales with wave)
      bossSteel: 60,
      bossResearch: 40,
      sellRefund: 0.6,        // fraction of invested cost returned when selling
    },

    // ---------------------------------------------- wave gen / difficulty ----
    waves: {
      bossEvery: 10,
      baseBudget: 18,          // higher base = more zombies from wave 1
      prepTime: 8,
      budget(w) { return Math.floor(this.baseBudget * Math.pow(1.20, w - 1) + w * 4.5); },
      hpMul(w)    { return 1 + (w - 1) * 0.16 + Math.pow(w / 10, 2.2); },
      speedMul(w) { return Math.min(2.8, 1 + (w - 1) * 0.017); },
      dmgMul(w)   { return 1 + (w - 1) * 0.11; },
      rewardMul(w){ return 1 + (w - 1) * 0.05; },
      spawnInterval(w) { return Math.max(0.11, 0.84 - w * 0.012); },
      modifierChance(w) { return w < 3 ? 0 : Math.min(0.78, 0.09 + w * 0.016); },
    },

    spawnProtectTiles: 3,      // radius (in tiles) around portals where building is blocked

    // ----------------------------------------------------------- day/night ----
    dayNight: {
      wavesPerPhase: 3,
      nightHpMul: 1.12,
      nightSpeedMul: 1.05,
      nightKillBonus: 1.22,    // coin multiplier for night kills
      transition: 1.6,         // seconds of visual fade
    },

    // -------------------------------------------------- graphics presets ----
    quality: {
      low:    { particleScale: 0.35, maxParticles: 500,  shadows: false, glow: false },
      medium: { particleScale: 0.7,  maxParticles: 1600, shadows: true,  glow: true  },
      high:   { particleScale: 1.0,  maxParticles: 4000, shadows: true,  glow: true  },
    },

    // ----------------------------------------- theme palette (vector art) ----
    theme: {
      bg0: '#070b12', bg1: '#0e1622',
      grass0: '#16241a', grass1: '#1e3324', grass2: '#27432e',
      dirt0: '#2a2820', dirt1: '#36322704',
      grid: 'rgba(120,210,170,0.05)',
      buildable: 'rgba(70,200,150,0.10)',
      buildOK: 'rgba(70,220,150,0.30)',
      buildBad: 'rgba(255,90,110,0.30)',
      accent: '#39d98a', accent2: '#46b1ff', accent3: '#c46bff',
      danger: '#ff5470', warn: '#ffcf5c', text: '#e7f0f7',
      coin: '#ffce54', steel: '#aebfce', research: '#46b1ff', token: '#c46bff',
      hpHi: '#46e08a', hpMid: '#ffcf5c', hpLo: '#ff5470',
    },

    // ---------------------------------------------------- pool capacities ----
    pool: { zombies: 800, projectiles: 1800, particles: 4500, texts: 500 },

    // selection / interaction
    ui: { tooltipDelay: 240, longPress: 420 },

    // -------------------------------------------------- difficulty presets ----
    difficulty: {
      easy:   { label: 'Easy',   icon: '🌿', budgetMul: 0.72, hpMul: 0.78, speedMul: 0.88, dmgMul: 0.72, startCoinBonus: 180,  startSteelBonus: 0,  color: '#46e08a', desc: 'More forgiving — still demands real strategy.' },
      normal: { label: 'Normal', icon: '⚔️',  budgetMul: 1.15, hpMul: 1.15, speedMul: 1.05, dmgMul: 1.10, startCoinBonus: -60,  startSteelBonus: 0,  color: '#46b1ff', desc: 'Intense and unforgiving. The intended experience.' },
      hard:   { label: 'Hard',   icon: '💀', budgetMul: 1.50, hpMul: 1.35, speedMul: 1.15, dmgMul: 1.25, startCoinBonus: -60,  startSteelBonus: 25, color: '#ff5470', desc: 'Relentless pressure. Strong multi-layer strategy required.' },
    },

    // ------------------------------------------------------- landmine traps ----
    mines: [
      { id: 'frag',  name: 'Frag Mine',  short: 'Frag',  color: '#ff7a3c', glow: '#ffaa60',
        cost: { coins: 40 }, damage: 90,  radius: 90,  triggerR: 22, type: 'explosive',
        desc: 'Detonates on contact — heavy blast damage in a wide radius.' },
      { id: 'cryo',  name: 'Cryo Mine',  short: 'Cryo',  color: '#60d8ff', glow: '#90ecff',
        cost: { coins: 55 }, damage: 15,  radius: 100, triggerR: 22, type: 'freeze',
        slow: { factor: 0.22, dur: 3.5 }, desc: 'Releases a cryo-burst that slows all zombies in range.' },
      { id: 'toxic', name: 'Toxic Mine', short: 'Toxic', color: '#7adb3a', glow: '#b0ff60',
        cost: { coins: 50 }, damage: 25,  radius: 85,  triggerR: 20, type: 'poison',
        poison: { dps: 8, dur: 5, maxStacks: 5 }, desc: 'Releases toxic gas — poisons zombies for 5 seconds.' },
    ],
  };

  CONFIG.mineById = {};
  CONFIG.mines.forEach(function (m) { CONFIG.mineById[m.id] = m; });

  ZBD.config = CONFIG;
})();
