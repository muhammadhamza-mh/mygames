/* ============================================================================
 * Zombie Base Defense — systems/prestige.js
 * Prestige: unlocked at wave 100, resets the run for permanent Prestige Tokens,
 * spent on infinite-scaling upgrades. Tokens & upgrades persist forever.
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD;

  const prestige = {
    owned: {}, count: 0, _notified: false,

    level(id) { return this.owned[id] || 0; },
    def(id) { return ZBD.data.prestigeById[id]; },
    costFor(id) { const d = this.def(id); return Math.ceil(d.cost * Math.pow(d.growth || 1.6, this.level(id))); },
    canBuy(id) { const d = this.def(id); return d && ZBD.game.res.tokens >= this.costFor(id); },

    buy(id) {
      if (!this.canBuy(id)) return false;
      ZBD.game.res.tokens -= this.costFor(id);
      this.owned[id] = (this.owned[id] || 0) + 1;
      ZBD.game.computeMods(); ZBD.audio && ZBD.audio.sfx('upgrade'); ZBD.game.requestSave();
      return true;
    },
    applyMods(m) { for (const id in this.owned) { const d = this.def(id); if (d) ZBD.applyEffect(m, d.effect, this.owned[id]); } },

    canPrestige() { return (ZBD.game.maxWave || 0) >= 100 || (ZBD.game.stats.highestWave || 0) >= 100; },
    tokenGain() { const w = Math.max(ZBD.game.maxWave, ZBD.game.stats.highestWave); return Math.max(1, Math.floor(Math.pow(w / 10, 1.6) * (ZBD.game.mods.tokenMul || 1))); },
    onReach100() { if (!this._notified) { this._notified = true; ZBD.ui.hud && ZBD.ui.hud.toast('♾ Prestige available — open the Prestige menu!', 'good', 3200); } },

    doPrestige() {
      if (!this.canPrestige()) { ZBD.ui.hud && ZBD.ui.hud.toast('Reach Wave 100 to prestige', 'warn'); return 0; }
      const gain = this.tokenGain();
      this.count++; ZBD.game.stats.prestiges++;
      ZBD.systems.economy.add('tokens', gain);     // tracked + added to wallet (kept through newGame)
      this._notified = false;
      ZBD.game.newGame(true);                       // keep permanent meta; reset the run
      ZBD.ui.hud && ZBD.ui.hud.toast('♾ PRESTIGE! +' + gain + ' tokens', 'good', 3000);
      ZBD.audio && ZBD.audio.sfx('achieve');
      ZBD.systems.achievements && ZBD.systems.achievements.check(true);
      ZBD.game.requestSave();
      return gain;
    },

    serialize() { return { owned: this.owned, count: this.count }; },
    load(s) { this.owned = {}; this.count = 0; if (!s) return; this.owned = s.owned || {}; this.count = s.count || 0; },
  };

  ZBD.systems.prestige = prestige;
})();
