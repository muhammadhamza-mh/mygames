/* ============================================================================
 * Zombie Base Defense — systems/waves.js
 * ----------------------------------------------------------------------------
 * Procedural wave generator. For each wave it computes a spawn "budget" that
 * grows with the wave number, fills it with a varied composition drawn from the
 * enemy types unlocked so far, assigns spawn points, paces the spawns, and
 * applies wave (+night) stat multipliers. Every 10th wave is a boss wave.
 * Wave modifiers (Fast/Armored/Toxic/...) are layered in Phase 3.
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD, U = ZBD.utils, C = ZBD.config;

  const waves = {
    wave: 0, active: false, autoStart: true, prepTimer: 0,
    queue: [], spawnTimer: 0, spawnInterval: 1,
    total: 0, spawned: 0, modifier: null,

    reset() {
      this.wave = 0; this.active = false; this.queue.length = 0;
      this.spawnTimer = 0; this.total = 0; this.spawned = 0; this.modifier = null;
      this.prepTimer = C.waves.prepTime; this.extraWaveCount = 0;
      this.nextPreview = null;
      // pre-compute preview for wave 1 after a tick (data may not be loaded yet at reset time)
      setTimeout(() => { if (ZBD.data.zombies) this._buildPreview(1); }, 0);
    },

    // Send the next wave immediately while one is already active. Grants a coin bonus.
    earlyWave() {
      if (!this.active || this.extraWaveCount >= 2) return false;
      this.extraWaveCount++;
      const savedQueue = this.queue.slice();   // remaining spawns from current wave
      this.wave++;
      ZBD.game.wave = this.wave;
      this.build(this.wave);                   // fills this.queue with next wave
      const added = this.queue.length;
      this.queue = savedQueue.concat(this.queue); // current remainder first, then new wave
      this.total += added;
      const bonus = Math.floor(55 + this.wave * 12);
      ZBD.systems.economy.add('coins', bonus);
      ZBD.ui.hud && ZBD.ui.hud.toast('⚡ Early wave! +' + U.fmt(bonus) + '🪙', 'good', 1800);
      ZBD.ui.hud && ZBD.ui.hud.onWaveStart(this.wave, this.isBossWave(this.wave), this.modifier);
      ZBD.audio && ZBD.audio.onWaveStart && ZBD.audio.onWaveStart(this.isBossWave(this.wave));
      ZBD.environment && ZBD.environment.onWaveStart && ZBD.environment.onWaveStart(this.wave);
      return true;
    },

    isBossWave(w) { return w > 0 && w % C.waves.bossEvery === 0; },

    startNext() {
      if (this.active) return;
      this.wave++;
      ZBD.game.wave = this.wave;
      this.build(this.wave);
      this.active = true;
      this.spawnTimer = 0.4;
      ZBD.systems.modifiers && ZBD.systems.modifiers.onWaveStart && ZBD.systems.modifiers.onWaveStart(this);
      if (ZBD.ui.hud) ZBD.ui.hud.onWaveStart(this.wave, this.isBossWave(this.wave), this.modifier);
      ZBD.audio && ZBD.audio.onWaveStart && ZBD.audio.onWaveStart(this.isBossWave(this.wave));
      ZBD.environment && ZBD.environment.onWaveStart && ZBD.environment.onWaveStart(this.wave);
      // Announce newly introduced zombie types (every-5-wave unlocks)
      const w = this.wave;
      const newTypes = ZBD.data.zombies.filter(function (z) { return z.unlock === w && z.unlock !== 999; });
      if (newTypes.length > 0) {
        const names = newTypes.map(function (z) { return z.name; }).join(' & ');
        setTimeout(function () { ZBD.ui.hud && ZBD.ui.hud.toast('⚠ New enemy: ' + names + '!', 'warn', 3500); }, 1600);
      }
    },

    mul(w) {
      const night = ZBD.environment && ZBD.environment.isNight && ZBD.environment.isNight();
      const dn = C.dayNight;
      const diff = C.difficulty[(ZBD.game && ZBD.game.difficulty) || 'normal'] || C.difficulty.normal;
      let m = {
        hp: C.waves.hpMul(w) * (night ? dn.nightHpMul : 1) * diff.hpMul,
        speed: C.waves.speedMul(w) * (night ? dn.nightSpeedMul : 1) * diff.speedMul,
        dmg: C.waves.dmgMul(w) * diff.dmgMul,
        reward: C.waves.rewardMul(w),
      };
      if (this.modifier && this.modifier.statMul) m = this.modifier.statMul(m);
      return m;
    },

    build(w) {
      const boss = this.isBossWave(w);
      const diff = C.difficulty[(ZBD.game && ZBD.game.difficulty) || 'normal'] || C.difficulty.normal;
      let budget = C.waves.budget(w) * (boss ? 0.45 : 1) * diff.budgetMul;
      const pool = ZBD.data.zombies.filter((z) => z.unlock <= w && z.unlock !== 999);
      // optional wave modifier biases pool/composition
      this.modifier = (ZBD.systems.modifiers && ZBD.systems.modifiers.roll(w)) || null;
      if (this.modifier && this.modifier.budgetMul) budget *= this.modifier.budgetMul;

      const entries = [];
      let guard = 2000;
      while (budget > 0.5 && pool.length && guard-- > 0) {
        let z;
        if (this.modifier && this.modifier.pickType) z = this.modifier.pickType(pool, w) || U.pick(pool);
        else z = U.pick(pool);
        if (z.budget > budget) {
          // fall back to the cheapest available
          z = pool.reduce((a, b) => (b.budget < a.budget ? b : a));
          if (z.budget > budget) break;
        }
        entries.push(z.id); budget -= z.budget;
      }
      U.shuffle(entries);

      // choose active spawn points (more open as waves progress)
      const sps = ZBD.game.map.spawnPoints;
      const nActive = Math.min(sps.length, 1 + Math.floor(w / 7));
      const active = U.shuffle(sps.slice()).slice(0, nActive);

      this.queue = entries.map((id) => ({ id, sp: U.pick(active) }));
      if (boss) this.queue.push({ boss: true, sp: U.pick(active) }); // boss arrives last
      this.total = this.queue.length; this.spawned = 0;
      this.spawnInterval = C.waves.spawnInterval(w);
    },

    update(dt) {
      const g = ZBD.game;
      if (!this.active) {
        // between-wave prep: auto-start once the field is clear
        if (this.autoStart && g.zombies.length === 0) {
          this.prepTimer -= dt;
          if (this.prepTimer <= 0) this.startNext();
        }
        return;
      }
      // spawn from queue
      this.spawnTimer -= dt;
      let safety = 40;
      while (this.spawnTimer <= 0 && this.queue.length && safety-- > 0) {
        const e = this.queue.shift(); this.spawned++;
        const jx = U.range(-C.tile * 0.6, C.tile * 0.6), jy = U.range(-C.tile * 0.6, C.tile * 0.6);
        if (e.boss) g.spawnBoss(this.wave, e.sp);
        else g.spawnZombie(e.id, e.sp.x + jx, e.sp.y + jy, this.mul(this.wave));
        this.spawnTimer += this.spawnInterval;
      }
      // wave cleared?
      if (this.queue.length === 0 && g.zombies.length === 0) this.complete();
    },

    _buildPreview(w) {
      if (w < 1 || !ZBD.data || !ZBD.data.zombies) { this.nextPreview = null; return; }
      const boss = this.isBossWave(w);
      const diff = C.difficulty[(ZBD.game && ZBD.game.difficulty) || 'normal'] || C.difficulty.normal;
      const budget = C.waves.budget(w) * (boss ? 0.45 : 1) * diff.budgetMul;
      const pool = ZBD.data.zombies.filter(function (z) { return z.unlock <= w && z.unlock !== 999; });
      // Approximate total count using average budget cost
      const avgCost = pool.length ? pool.reduce(function (s, z) { return s + z.budget; }, 0) / pool.length : 1;
      const approxTotal = pool.length ? Math.max(1, Math.round(budget / avgCost)) : 0;
      // Unique types that can appear (show up to 6 most significant by budget)
      const types = pool.slice().sort(function (a, b) { return b.budget - a.budget; }).slice(0, 6);
      this.nextPreview = { boss: boss, approxTotal: approxTotal, types: types };
    },

    complete() {
      this.active = false; this.extraWaveCount = 0;
      const w = this.wave;
      const boss = this.isBossWave(w);
      const r = boss ? ZBD.systems.economy.bossReward(w) : ZBD.systems.economy.waveReward(w);
      ZBD.game.stats.highestWave = Math.max(ZBD.game.stats.highestWave, w);
      ZBD.game.stats.wavesCleared++;
      ZBD.systems.skills && ZBD.systems.skills.addPoints(boss ? 5 : 1);
      this.prepTimer = C.waves.prepTime;
      if (ZBD.ui.hud) ZBD.ui.hud.onWaveComplete(w, r, boss);
      ZBD.systems.achievements && ZBD.systems.achievements.check && ZBD.systems.achievements.check();
      ZBD.game.requestSave();
      if (w >= 100 && ZBD.systems.prestige) ZBD.systems.prestige.onReach100();
      this._buildPreview(w + 1);
    },

    // 0..1 progress through the active wave (for the HUD bar)
    progress() {
      if (!this.active && this.wave === 0) return 0;
      const remaining = this.queue.length + ZBD.game.zombies.length;
      return this.total ? U.clamp(1 - remaining / this.total, 0, 1) : (this.active ? 0 : 1);
    },
  };

  ZBD.systems.waves = waves;
})();
