/* ============================================================================
 * Zombie Base Defense — systems/skills.js
 * Permanent skill points + owned skill levels. Bought levels feed the global
 * modifier set. Persists across runs and prestige.
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD;

  const skills = {
    points: 0, owned: {},                 // id -> level

    level(id) { return this.owned[id] || 0; },
    def(id) { return ZBD.data.skillById[id]; },
    prereqMet(d) { return !d.prereq || this.level(d.prereq) > 0; },
    costFor(id) { const d = this.def(id); return Math.ceil(d.cost * (this.level(id) + 1)); },
    canBuy(id) { const d = this.def(id); return d && this.level(id) < d.maxLevel && this.prereqMet(d) && this.points >= this.costFor(id); },

    buy(id) {
      if (!this.canBuy(id)) return false;
      this.points -= this.costFor(id);
      this.owned[id] = (this.owned[id] || 0) + 1;
      ZBD.game.computeMods(); ZBD.audio && ZBD.audio.sfx('upgrade'); ZBD.game.requestSave();
      return true;
    },
    addPoints(n) { this.points += n; },
    spentCount() { let c = 0; for (const k in this.owned) c += this.owned[k]; return c; },
    applyMods(m) { for (const id in this.owned) { const d = this.def(id); if (d) ZBD.applyEffect(m, d.effect, this.owned[id]); } },

    serialize() { return { points: this.points, owned: this.owned }; },
    load(s) { this.points = 0; this.owned = {}; if (!s) return; this.points = s.points || 0; this.owned = s.owned || {}; },
  };

  ZBD.systems.skills = skills;
})();
