/* ============================================================================
 * Zombie Base Defense — data/prestige.js
 * Infinite-scaling prestige upgrades, bought with Prestige Tokens. Permanent.
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD;
  const P = [
    { id: 'pdmg',   name: 'Overwhelming Force', icon: '💥', desc: '+5% tower damage per level',  cost: 2, growth: 1.5,  effect: { mulKey: 'towerDamage', mul: 1.05 } },
    { id: 'pcoin',  name: 'Golden Touch',       icon: '🪙', desc: '+8% coin income per level',    cost: 1, growth: 1.5,  effect: { mulKey: 'coinMul', mul: 1.08 } },
    { id: 'pres',   name: 'Enlightenment',      icon: '🔬', desc: '+8% research income per level', cost: 1, growth: 1.5, effect: { mulKey: 'researchMul', mul: 1.08 } },
    { id: 'php',    name: 'Fortress',           icon: '🏰', desc: '+10% Command Center HP per level', cost: 2, growth: 1.5, effect: { mulKey: 'coreHpMul', mul: 1.10 } },
    { id: 'prate',  name: 'Rapid Cycling',      icon: '⏱️', desc: '+3% fire rate per level',      cost: 2, growth: 1.55, effect: { mulKey: 'towerFireRate', mul: 1.03 } },
    { id: 'prange', name: 'Eagle Eyes',         icon: '🎯', desc: '+3% tower range per level',    cost: 2, growth: 1.55, effect: { mulKey: 'towerRange', mul: 1.03 } },
    { id: 'psplash',name: 'Bigger Booms',       icon: '🧨', desc: '+6% splash radius per level',  cost: 2, growth: 1.55, effect: { mulKey: 'splash', mul: 1.06 } },
    { id: 'pability',name: 'Quick Reflexes',    icon: '✨', desc: '−3% ability cooldown per level', cost: 3, growth: 1.6, effect: { mulKey: 'abilityCdMul', mul: 0.97 } },
    { id: 'ptoken', name: 'Ascension',          icon: '💠', desc: '+6% prestige tokens per level', cost: 3, growth: 1.7, effect: { mulKey: 'tokenMul', mul: 1.06 } },
    { id: 'psteel', name: 'Forge Master',       icon: '⛓️', desc: '+6% steel income per level',   cost: 1, growth: 1.5,  effect: { mulKey: 'steelMul', mul: 1.06 } },
    { id: 'pstart', name: 'War Chest',          icon: '💼', desc: '+300 starting coins per level', cost: 2, growth: 1.5,  effect: { addKey: 'startCoins', add: 300 } },
    { id: 'psell',  name: 'Salvage Expert',     icon: '♻️', desc: '+3% sell refund per level',    cost: 2, growth: 1.6,  effect: { addKey: 'sellRefund', add: 0.03 } },
    { id: 'pweak',  name: 'Giant Slayer',       icon: '🗡️', desc: '−4% boss HP per level',        cost: 4, growth: 1.7,  effect: { mulKey: 'bossHpMul', mul: 0.96 } },
  ];
  ZBD.data.prestige = P;
  ZBD.data.prestigeById = {}; P.forEach((u) => { ZBD.data.prestigeById[u.id] = u; });
})();
