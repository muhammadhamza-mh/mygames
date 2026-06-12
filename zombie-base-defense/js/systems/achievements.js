/* ============================================================================
 * Zombie Base Defense — systems/achievements.js
 * Tracks unlocked achievements, grants rewards on unlock, and scans (throttled)
 * against the live statistics. Persists the unlocked set.
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD;

  const ach = {
    unlocked: {}, _last: 0,

    value(stat) { const g = ZBD.game; return g.stats[stat] || 0; },
    progress(a) { return Math.min(1, this.value(a.stat) / a.threshold); },
    countUnlocked() { return Object.keys(this.unlocked).length; },

    // throttled scan (called from many places + every frame)
    check(force) {
      const now = performance.now();
      if (!force && now - this._last < 400) return;
      this._last = now;
      const list = ZBD.data.achievements;
      for (let i = 0; i < list.length; i++) {
        const a = list[i];
        if (!this.unlocked[a.id] && this.value(a.stat) >= a.threshold) this.unlock(a);
      }
    },
    unlock(a) {
      this.unlocked[a.id] = true;
      const e = ZBD.systems.economy, r = a.reward || {};
      if (r.coins) e.add('coins', r.coins);
      if (r.research) e.add('research', r.research);
      if (r.tokens) e.add('tokens', r.tokens);
      if (r.skill) ZBD.systems.skills.addPoints(r.skill);
      ZBD.ui.hud && ZBD.ui.hud.toast('🏆 ' + a.name, 'good', 2200);
      ZBD.audio && ZBD.audio.sfx('achieve');
      ZBD.game.requestSave();
    },

    serialize() { return { unlocked: Object.keys(this.unlocked) }; },
    load(s) { this.unlocked = {}; if (!s) return; (s.unlocked || []).forEach((id) => { this.unlocked[id] = true; }); },
  };

  ZBD.systems.achievements = ach;
})();
