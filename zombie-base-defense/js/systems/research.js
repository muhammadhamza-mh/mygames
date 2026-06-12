/* ============================================================================
 * Zombie Base Defense — systems/research.js
 * Per-run research: one project at a time, completing over time, then applying
 * its global effect (and any tower unlock). Reset on prestige/new game.
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD;

  const research = {
    done: {}, active: null,           // active = { id, t, dur }

    reset() { this.done = {}; this.active = null; },
    isDone(id) { return !!this.done[id]; },
    prereqMet(n) { return !n.prereq || this.done[n.prereq]; },
    canStart(n) { return n && !this.active && !this.isDone(n.id) && this.prereqMet(n) && ZBD.systems.economy.canAfford(n.cost); },

    start(id) {
      const n = ZBD.data.researchById[id];
      if (!this.canStart(n)) return false;
      ZBD.systems.economy.spend(n.cost);
      this.active = { id, t: 0, dur: n.time / (ZBD.game.mods.researchSpeedMul || 1) };
      ZBD.audio && ZBD.audio.sfx('click');
      return true;
    },
    update(dt) {
      if (!this.active) return;
      this.active.t += dt;
      if (this.active.t >= this.active.dur) { const id = this.active.id; this.active = null; this.complete(id); }
    },
    complete(id) {
      this.done[id] = true;
      const n = ZBD.data.researchById[id];
      if (n.unlock) { ZBD.game.unlocks[n.unlock] = true; ZBD.ui.buildMenu && ZBD.ui.buildMenu.refresh(); }
      ZBD.game.computeMods();
      ZBD.ui.hud && ZBD.ui.hud.toast('🔬 Researched: ' + n.name, 'good', 1800);
      ZBD.audio && ZBD.audio.sfx('upgrade');
      ZBD.systems.achievements && ZBD.systems.achievements.check && ZBD.systems.achievements.check();
      ZBD.game.requestSave();
    },
    applyMods(m) { for (const id in this.done) { const n = ZBD.data.researchById[id]; if (n) ZBD.applyEffect(m, n.effect, 1); } },
    progress() { return this.active ? this.active.t / this.active.dur : 0; },
    activeName() { return this.active ? ZBD.data.researchById[this.active.id].name : null; },
    count() { return Object.keys(this.done).length; },

    serialize() { return { done: Object.keys(this.done), active: this.active }; },
    load(s) {
      this.reset(); if (!s) return;
      (s.done || []).forEach((id) => { const n = ZBD.data.researchById[id]; if (n) { this.done[id] = true; if (n.unlock) ZBD.game.unlocks[n.unlock] = true; } });
      this.active = s.active || null;
    },
  };

  ZBD.systems.research = research;
})();
