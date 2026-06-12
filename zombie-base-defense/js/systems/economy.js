/* ============================================================================
 * Zombie Base Defense — systems/economy.js
 * Resource wallet helpers (coins / steel / research / prestige tokens) plus the
 * reward curves for kills, wave clears and bosses. All income passes through
 * the global modifier multipliers (set by research / skills / prestige).
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD, C = ZBD.config;

  const economy = {
    canAfford(cost) {
      const r = ZBD.game.res;
      return r.coins >= (cost.coins || 0) && r.steel >= (cost.steel || 0) &&
             r.research >= (cost.research || 0) && r.tokens >= (cost.tokens || 0);
    },
    spend(cost) {
      if (!this.canAfford(cost)) return false;
      const r = ZBD.game.res;
      r.coins -= cost.coins || 0; r.steel -= cost.steel || 0; r.research -= cost.research || 0; r.tokens -= cost.tokens || 0;
      return true;
    },
    add(type, amt) {
      const g = ZBD.game; g.res[type] = (g.res[type] || 0) + amt;
      if (type === 'coins') g.stats.coinsEarned += amt;
      else if (type === 'research') g.stats.researchEarned += amt;
      else if (type === 'steel') g.stats.steelEarned += amt;
      else if (type === 'tokens') g.stats.tokensEarned += amt;
    },
    refund(coins, steel) { this.add('coins', coins | 0); if (steel) this.add('steel', steel | 0); },

    killReward(z, night) {
      const g = ZBD.game, m = g.mods, e = C.economy;
      let coins = e.killCoinBase * z.reward * (m.coinMul || 1) * C.waves.rewardMul(g.wave || 1);
      if (night) coins *= C.dayNight.nightKillBonus;
      this.add('coins', coins);
      this.add('research', e.researchPerKill * z.reward * (m.researchMul || 1));
      g.stats.totalKills++;
      return coins;
    },
    waveReward(w) {
      const g = ZBD.game, m = g.mods, e = C.economy;
      const coins = (e.waveClearBase + e.waveClearPerWave * w) * (m.coinMul || 1);
      const steel = (e.steelPerWave + Math.floor(w / 3)) * (m.steelMul || 1);
      const research = e.researchPerWave * (m.researchMul || 1);
      this.add('coins', coins); this.add('steel', steel); this.add('research', research);
      return { coins, steel, research };
    },
    bossReward(w) {
      const g = ZBD.game, m = g.mods, e = C.economy;
      const coins = (e.waveClearBase + e.waveClearPerWave * w) * 5 * (m.coinMul || 1);
      const steel = e.bossSteel * (1 + w / 30) * (m.steelMul || 1);
      const research = e.bossResearch * (1 + w / 25) * (m.researchMul || 1);
      const tokens = Math.max(1, Math.floor(w / 20)); // small prestige-token bonus per boss
      this.add('coins', coins); this.add('steel', steel); this.add('research', research); this.add('tokens', tokens);
      g.stats.bossKills++;
      return { coins, steel, research, tokens };
    },
  };

  ZBD.systems.economy = economy;
})();
