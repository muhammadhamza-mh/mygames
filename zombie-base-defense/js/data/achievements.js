/* ============================================================================
 * Zombie Base Defense — data/achievements.js
 * 100+ achievements generated from tiered "families", each tracking a real
 * statistic with escalating thresholds and rewards (coins / research / tokens /
 * skill points). Checked by systems/achievements.js.
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD, U = ZBD.utils;
  const A = [], byId = {};

  // family: prefix, stat, icon, thresholds[], names[] (optional)
  const FAMS = [
    { p: 'kill', stat: 'totalKills', icon: '🧟', t: [100, 500, 1000, 5000, 10000, 50000, 100000, 500000, 1e6, 5e6, 1e7, 5e7, 1e8], base: 'Slayer' },
    { p: 'wave', stat: 'highestWave', icon: '🌊', t: [5, 10, 20, 30, 40, 50, 60, 75, 100, 125, 150, 200, 250], base: 'Survivor' },
    { p: 'boss', stat: 'bossKills', icon: '☠️', t: [1, 3, 5, 10, 20, 30, 50, 75, 100, 150], base: 'Boss Hunter' },
    { p: 'build', stat: 'towersBuilt', icon: '🏗️', t: [10, 50, 100, 250, 500, 1000, 2500, 5000], base: 'Engineer' },
    { p: 'coin', stat: 'coinsEarned', icon: '🪙', t: [1e4, 1e5, 1e6, 1e7, 1e8, 1e9, 1e10, 1e11], base: 'Tycoon' },
    { p: 'res', stat: 'researchEarned', icon: '🔬', t: [100, 1000, 1e4, 1e5, 1e6, 1e7], base: 'Scientist' },
    { p: 'steel', stat: 'steelEarned', icon: '⛓️', t: [500, 5000, 50000, 5e5, 5e6], base: 'Industrialist' },
    { p: 'tok', stat: 'tokensEarned', icon: '💠', t: [5, 25, 100, 500, 2000], base: 'Ascendant' },
    { p: 'prest', stat: 'prestiges', icon: '♾️', t: [1, 3, 5, 10, 25, 50, 100], base: 'Reborn' },
    { p: 'dmg', stat: 'damageDone', icon: '💥', t: [1e4, 1e6, 1e8, 1e10, 1e12, 1e14, 1e16], base: 'Destroyer' },
    { p: 'abil', stat: 'abilitiesUsed', icon: '✨', t: [10, 50, 200, 1000, 5000, 20000], base: 'Tactician' },
    { p: 'time', stat: 'playTime', icon: '⏱️', t: [300, 1800, 3600, 10800, 36000, 72000], base: 'Dedicated', time: true },
    { p: 'clr', stat: 'wavesCleared', icon: '🏁', t: [10, 50, 100, 250, 500, 1000], base: 'Veteran' },
  ];
  const ROM = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

  FAMS.forEach((f) => {
    f.t.forEach((thr, i) => {
      const tier = i + 1;
      const reward = {};
      reward.coins = Math.round(50 * Math.pow(2.4, i));
      if (tier % 2 === 0) reward.research = Math.round(20 * Math.pow(2, i));
      if (tier % 3 === 0) reward.skill = 1;
      if (tier >= 6) reward.tokens = tier - 5;
      const label = f.time ? U.fmtTime(thr) : U.fmt(thr);
      const verb = { totalKills: 'Kill', highestWave: 'Reach wave', bossKills: 'Defeat', towersBuilt: 'Build', coinsEarned: 'Earn', researchEarned: 'Earn', steelEarned: 'Earn', tokensEarned: 'Earn', prestiges: 'Prestige', damageDone: 'Deal', abilitiesUsed: 'Use abilities', playTime: 'Play for', wavesCleared: 'Clear' }[f.stat];
      const unit = { totalKills: 'zombies', bossKills: 'bosses', towersBuilt: 'towers', coinsEarned: 'coins', researchEarned: 'research', steelEarned: 'steel', tokensEarned: 'tokens', prestiges: 'times', damageDone: 'damage', wavesCleared: 'waves' }[f.stat] || '';
      const desc = f.stat === 'highestWave' ? 'Reach wave ' + thr : f.stat === 'playTime' ? 'Play for ' + label : verb + ' ' + label + ' ' + unit;
      const node = { id: f.p + tier, name: f.base + ' ' + ROM[tier], desc, cat: f.base, icon: f.icon, stat: f.stat, threshold: thr, reward };
      A.push(node); byId[node.id] = node;
    });
  });

  ZBD.data.achievements = A;
  ZBD.data.achievementById = byId;
})();
