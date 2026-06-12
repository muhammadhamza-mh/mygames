/* ============================================================================
 * Zombie Base Defense — data/research.js
 * ----------------------------------------------------------------------------
 * The research tree: 80+ nodes across 7 categories, generated as prerequisite
 * chains with escalating cost/time and real global effects (declarative, fed to
 * ZBD.applyEffect). Research is per-run (reset on prestige) and takes time.
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD;
  const ROM = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
  const R = [], byId = {};

  // category -> per-tier effect template (cycled) + flavour
  const CATS = {
    Economy:   { icon: '💰', tiers: 12, eff: [{ mulKey: 'coinMul', mul: 1.08 }, { mulKey: 'researchMul', mul: 1.08 }, { addKey: 'startCoins', add: 150 }, { mulKey: 'steelMul', mul: 1.1 }] },
    Defense:   { icon: '🛡️', tiers: 12, eff: [{ mulKey: 'coreHpMul', mul: 1.1 }, { mulKey: 'towerRange', mul: 1.04 }, { addKey: 'sellRefund', add: 0.02 }, { mulKey: 'coreHpMul', mul: 1.08 }] },
    Military:  { icon: '🎖️', tiers: 12, eff: [{ mulKey: 'towerDamage', mul: 1.06 }, { dmgCat: 'gun', mul: 1.08 }, { mulKey: 'towerDamage', mul: 1.05 }, { dmgCat: 'explosive', mul: 1.08 }] },
    Energy:    { icon: '⚡', tiers: 12, eff: [{ dmgCat: 'energy', mul: 1.08 }, { mulKey: 'towerFireRate', mul: 1.05 }, { dmgType: 'electric', mul: 1.1 }, { dmgType: 'energy', mul: 1.08 }] },
    Technology:{ icon: '🔧', tiers: 12, eff: [{ mulKey: 'towerFireRate', mul: 1.05 }, { mulKey: 'splash', mul: 1.08 }, { mulKey: 'abilityCdMul', mul: 0.94 }, { mulKey: 'researchSpeedMul', mul: 1.1 }] },
    'Advanced Weapons': { icon: '🚀', tiers: 12, eff: [{ dmgType: 'fire', mul: 1.1 }, { dmgType: 'poison', mul: 1.1 }, { mulKey: 'towerDamage', mul: 1.05 }, { dmgType: 'freeze', mul: 1.1 }],
      unlocks: { 3: 'plasma', 6: 'railgun', 9: 'nuclear', 12: 'quantum' } },
    Special:   { icon: '✨', tiers: 12, eff: [{ mulKey: 'towerDamage', mul: 1.04, dmgCat: 'support', cmul: 1.06 }, { mulKey: 'coinMul', mul: 1.06 }, { mulKey: 'towerRange', mul: 1.03 }, { mulKey: 'tokenMul', mul: 1.05 }] },
  };

  Object.keys(CATS).forEach((cat) => {
    const c = CATS[cat]; let prev = null;
    for (let i = 1; i <= c.tiers; i++) {
      const eff = Object.assign({}, c.eff[(i - 1) % c.eff.length]);
      const id = cat.replace(/[^A-Za-z]/g, '').toLowerCase() + i;
      const cost = { research: Math.round(35 * Math.pow(1.52, i - 1)) };
      if (i % 4 === 0) cost.steel = Math.round(8 * i);
      const node = { id, name: cat + ' ' + ROM[i], cat, icon: c.icon, cost, time: Math.min(180, 14 + i * 11), prereq: prev, effect: eff };
      if (c.unlocks && c.unlocks[i]) { node.unlock = c.unlocks[i]; node.name = 'Unlock ' + ZBD.data.towerById[c.unlocks[i]].name; }
      R.push(node); byId[id] = node; prev = id;
    }
  });

  ZBD.data.research = R;
  ZBD.data.researchById = byId;
  ZBD.data.researchCats = Object.keys(CATS).map((k) => ({ name: k, icon: CATS[k].icon }));

  // human-readable effect summary (used by the panel)
  ZBD.data.effectText = function (eff) {
    if (!eff) return '';
    const parts = [];
    const pct = (m) => (m >= 1 ? '+' + Math.round((m - 1) * 100) + '%' : '−' + Math.round((1 - m) * 100) + '%');
    const NAME = { coinMul: 'Coins', researchMul: 'Research', steelMul: 'Steel', towerDamage: 'Tower Damage', towerRange: 'Range', towerFireRate: 'Fire Rate', splash: 'Splash', coreHpMul: 'Base HP', abilityCdMul: 'Ability Cooldown', researchSpeedMul: 'Research Speed', tokenMul: 'Token Gain', sellRefund: 'Sell Refund' };
    if (eff.mulKey) parts.push(pct(eff.mul) + ' ' + (NAME[eff.mulKey] || eff.mulKey));
    if (eff.addKey) parts.push('+' + (eff.addKey === 'sellRefund' ? Math.round(eff.add * 100) + '%' : eff.add) + ' ' + (NAME[eff.addKey] || eff.addKey));
    if (eff.dmgType) parts.push(pct(eff.tmul || eff.mul) + ' ' + eff.dmgType + ' dmg');
    if (eff.dmgCat) parts.push(pct(eff.cmul || eff.mul) + ' ' + eff.dmgCat + ' dmg');
    return parts.join(', ');
  };
})();
