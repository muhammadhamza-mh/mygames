/* ============================================================
   waves.js — endless wave compositions, concurrent spawn
   groups, manual NEXT / AUTO mode (bonus = wave × 5)
   ============================================================ */

const Waves = {
  wave: 0,
  state: 'idle',            // idle | spawning | active | intermission
  groups: [],
  autoTimer: 3,
  livesLostThisWave: false,

  reset() {
    this.wave = 0;
    this.state = 'idle';
    this.groups = [];
    this.autoTimer = 3;
    this.livesLostThisWave = false;
  },

  isBossWave(w) { return w > 0 && w % 10 === 0; },

  /* concurrent spawn groups for wave w */
  composition(w) {
    const g = [];
    const ivScale = Math.max(0.5, 1 - 0.008 * w);
    const add = (type, count, interval, delay) => {
      count = Math.floor(count);
      if (count > 0) g.push({ type, count, interval: interval * ivScale, delay: delay || 0 });
    };

    if (this.isBossWave(w)) {
      add('boss', 1 + Math.floor(w / 30), 3.2, 1.2);
      add('fast', Math.min(26, 4 + w * 0.5), 0.55, 0.4);
      if (w >= 20) add('shield', 1 + w / 12, 1.2, 2.0);
      if (w >= 30) add('flying', 2 + w * 0.12, 1.0, 3.0);
      return g;
    }

    add('mini', Math.max(4, 8 + w * 1.2 - (w > 8 ? (w - 8) * 1.5 : 0)), 0.55, 0);
    if (w >= 2) add('fast', 2 + w * 0.9, 0.48, 0.7);
    if (w >= 3) add('tank', 1 + (w - 3) * 0.55, 1.3, 1.0);
    if (w >= 5 && w % 3 === 2) add('flying', 2 + (w - 5) * 0.6, 0.85, 0.6);
    if (w >= 6 && w % 2 === 0) add('split', 1 + (w - 6) * 0.5, 1.05, 0.8);
    if (w >= 7) add('shield', 1 + (w - 7) * 0.45, 1.2, 1.1);
    if (w >= 13) add('mini', w * 1.4, 0.3, 2.2);     // late swarm pressure
    return g;
  },

  /* aggregated counts for the wave-preview UI */
  preview(w) {
    const agg = {};
    for (const grp of this.composition(w)) {
      agg[grp.type] = (agg[grp.type] || 0) + grp.count;
    }
    return Object.entries(agg).map(([type, count]) => ({ type, count }));
  },

  totalCount(w) {
    return this.composition(w).reduce((a, g) => a + g.count, 0);
  },

  canStart() { return this.state === 'idle' || this.state === 'intermission'; },

  /* called by NEXT button (manual) or auto countdown */
  requestNext(opts = {}) {
    if (!this.canStart()) return false;
    const next = this.wave + 1;
    this.wave = next;
    this.livesLostThisWave = false;
    this.autoTimer = null;
    this.groups = this.composition(next).map(grp => ({
      ...grp,
      spawned: 0,
      timer: grp.delay,
    }));
    this.state = 'spawning';

    if (opts.autoBonus) {
      const bonus = next * 5;
      Economy.add(bonus, { silent: true });
      Effects.text(MapGen.W - 130, MapGen.H - 40, `AUTO BONUS +${bonus}🪙`, '#ffd35c', 14, 1.4);
      AudioSys.play('coin');
    }

    const boss = this.isBossWave(next);
    UI.banner(boss ? `BOSS WAVE ${next}` : `WAVE ${next}`, boss ? '⚠ BOSS INCOMING ⚠' : `${this.totalCount(next)} enemies`, boss);
    AudioSys.play(boss ? 'boss' : 'wave');
    if (boss) Effects.addShake(5);

    UI.refreshWave();
    UI.refreshNextBtn();
    UI.updateWavePreview();
    return true;
  },

  completeWave() {
    const w = this.wave;
    Game.addScore(50 + 10 * w);
    if (!this.livesLostThisWave) {
      Game.addScore(100 + 5 * w);
      Effects.text(MapGen.W / 2, MapGen.H * 0.3, 'PERFECT WAVE!', '#58e87b', 26, 1.6);
      Effects.text(MapGen.W / 2, MapGen.H * 0.3 + 28, `+${100 + 5 * w} score`, '#aef3c4', 14, 1.5);
    }
    if (this.isBossWave(w)) AudioSys.play('victory');
    this.state = 'intermission';
    this.autoTimer = Game.auto ? 2.5 : null;
    UI.refreshWave();
    UI.refreshNextBtn();
    UI.updateWavePreview();
    Game.saveProgress();
  },

  update(dt) {
    if (this.state === 'spawning') {
      let done = true;
      for (const g of this.groups) {
        if (g.spawned >= g.count) continue;
        done = false;
        g.timer -= dt;
        while (g.timer <= 0 && g.spawned < g.count) {
          const routeIdx = randi(0, Game.map.routes.length - 1);
          Enemies.spawn(g.type, this.wave, routeIdx);
          g.spawned++;
          g.timer += g.interval;
        }
      }
      if (done) this.state = 'active';
      UI.refreshWave();
    } else if (this.state === 'active') {
      if (Enemies.list.length === 0) this.completeWave();
      else UI.refreshWave();
    } else { // idle / intermission
      if (Game.auto) {
        if (this.autoTimer === null) this.autoTimer = 1.5;
        this.autoTimer -= dt;
        UI.refreshNextBtn();
        if (this.autoTimer <= 0) this.requestNext({ autoBonus: true });
      } else if (this.autoTimer !== null) {
        this.autoTimer = null;
        UI.refreshNextBtn();
      }
    }
  },
};
