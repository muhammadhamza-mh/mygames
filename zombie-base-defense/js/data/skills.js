/* ============================================================================
 * Zombie Base Defense — data/skills.js
 * Permanent skill tree: 100+ nodes across 6 branches. Skills persist across
 * runs/prestige and are bought with Skill Points (earned each wave & boss).
 * Multi-level; effects scale with level via ZBD.applyEffect.
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD;
  const ROM = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII'];
  const S = [], byId = {};

  const BRANCHES = {
    Combat:     { icon: '⚔️', n: 17, eff: [{ mulKey: 'towerDamage', mul: 1.03 }, { dmgType: 'physical', mul: 1.04 }, { dmgCat: 'gun', mul: 1.04 }, { dmgType: 'fire', mul: 1.05 }, { dmgCat: 'explosive', mul: 1.04 }, { mulKey: 'towerDamage', mul: 1.025 }] },
    Economy:    { icon: '💰', n: 17, eff: [{ mulKey: 'coinMul', mul: 1.04 }, { mulKey: 'researchMul', mul: 1.04 }, { addKey: 'startCoins', add: 80 }, { mulKey: 'steelMul', mul: 1.05 }] },
    Engineering:{ icon: '🔧', n: 17, eff: [{ mulKey: 'towerFireRate', mul: 1.025 }, { mulKey: 'splash', mul: 1.05 }, { mulKey: 'towerRange', mul: 1.02 }, { addKey: 'sellRefund', add: 0.01 }] },
    Research:   { icon: '🔬', n: 17, eff: [{ mulKey: 'researchMul', mul: 1.05 }, { mulKey: 'researchSpeedMul', mul: 1.05 }, { dmgType: 'energy', mul: 1.04 }, { dmgType: 'electric', mul: 1.04 }] },
    Defense:    { icon: '🛡️', n: 17, eff: [{ mulKey: 'coreHpMul', mul: 1.05 }, { mulKey: 'towerRange', mul: 1.03 }, { addKey: 'sellRefund', add: 0.015 }, { mulKey: 'coreHpMul', mul: 1.035 }] },
    Prestige:   { icon: '💠', n: 17, eff: [{ mulKey: 'tokenMul', mul: 1.04 }, { mulKey: 'towerDamage', mul: 1.02 }, { mulKey: 'coinMul', mul: 1.03 }, { mulKey: 'abilityCdMul', mul: 0.985 }] },
  };

  Object.keys(BRANCHES).forEach((br) => {
    const b = BRANCHES[br]; let prev = null;
    for (let i = 1; i <= b.n; i++) {
      const eff = Object.assign({}, b.eff[(i - 1) % b.eff.length]);
      const id = br.toLowerCase() + i;
      const node = {
        id, name: br + ' ' + ROM[i], branch: br, icon: b.icon, effect: eff,
        cost: 1 + Math.floor((i - 1) / 4), maxLevel: i === 1 ? 8 : 5, prereq: prev, tier: i,
      };
      S.push(node); byId[id] = node; prev = id;
    }
  });

  ZBD.data.skills = S;
  ZBD.data.skillById = byId;
  ZBD.data.skillBranches = Object.keys(BRANCHES).map((k) => ({ name: k, icon: BRANCHES[k].icon }));
})();
