/* ============================================================================
 * Zombie Base Defense — data/zombies.js
 * ----------------------------------------------------------------------------
 * The 15 enemy archetypes. Each is data only; behaviour is implemented in
 * entities/enemies.js + systems/combat.js, driven by these fields.
 *
 * Fields:
 *   hp, speed(px/s), damage(per attack), attackRate(attacks/s), armor(flat,
 *   physical only), reward(coin units), budget(wave-budget cost), size(radius),
 *   unlock(first wave it can appear), color/color2(vector art),
 *   resist{ physical,fire,poison,freeze,electric,energy } (0..1 fraction; <0 = weakness),
 *   flags{ flying, invisible, detect(px), regen(hp/s), fast,
 *          explode{r,dmg}, toxicTrail, shield(0..1), summon }
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD;
  const R = (o) => Object.assign({ physical: 0, fire: 0, poison: 0, freeze: 0, electric: 0, energy: 0 }, o || {});

  ZBD.data.zombies = [
    { id: 'basic', name: 'Walker', hp: 30, speed: 40, damage: 8, attackRate: 1, armor: 0,
      reward: 1, budget: 1, size: 11, unlock: 1, color: '#7a9b5e', color2: '#4f6b3a', resist: R() },

    { id: 'fast', name: 'Sprinter', hp: 22, speed: 80, damage: 6, attackRate: 1.3, armor: 0,
      reward: 1, budget: 1, size: 9, unlock: 5, color: '#9bd06a', color2: '#5c8a3a', resist: R(), flags: { fast: true } },

    { id: 'exploder', name: 'Bloater', hp: 48, speed: 50, damage: 10, attackRate: 1, armor: 0,
      reward: 2, budget: 2, size: 13, unlock: 10, color: '#c2d24a', color2: '#7a8a22',
      resist: R(), flags: { explode: { r: 64, dmg: 45 } } },

    { id: 'tank', name: 'Brute', hp: 240, speed: 26, damage: 26, attackRate: 0.7, armor: 5,
      reward: 4, budget: 5, size: 17, unlock: 15, color: '#5f7a52', color2: '#37502f', resist: R({ physical: 0.15 }) },

    { id: 'toxic', name: 'Spitter', hp: 64, speed: 38, damage: 9, attackRate: 1, armor: 0,
      reward: 2, budget: 2, size: 12, unlock: 20, color: '#7ad04a', color2: '#3f7a22',
      resist: R({ poison: 1, fire: -0.2 }), flags: { toxicTrail: true } },

    { id: 'runner', name: 'Hound', hp: 30, speed: 122, damage: 8, attackRate: 1.6, armor: 0,
      reward: 1, budget: 1.5, size: 9, unlock: 25, color: '#d09b6a', color2: '#8a5c3a', resist: R(), flags: { fast: true } },

    { id: 'armored', name: 'Juggernaut', hp: 130, speed: 34, damage: 15, attackRate: 0.8, armor: 12,
      reward: 3, budget: 3, size: 14, unlock: 30, color: '#8a8f96', color2: '#54585e',
      resist: R({ physical: 0.45, energy: -0.1 }) },

    { id: 'crawler', name: 'Crawler', hp: 16, speed: 66, damage: 5, attackRate: 1.4, armor: 0,
      reward: 1, budget: 0.7, size: 8, unlock: 35, color: '#a3865e', color2: '#6b5639', resist: R() },

    { id: 'mutant', name: 'Mutant', hp: 170, speed: 36, damage: 18, attackRate: 0.9, armor: 2,
      reward: 3, budget: 4, size: 15, unlock: 40, color: '#9a5fd0', color2: '#5e2f8a',
      resist: R({ poison: 0.5 }), flags: { regen: 7 } },

    { id: 'electric', name: 'Charged', hp: 95, speed: 46, damage: 12, attackRate: 1, armor: 0,
      reward: 3, budget: 3, size: 13, unlock: 45, color: '#5fb8d0', color2: '#2f7a8a',
      resist: R({ electric: 0.85, energy: 0.2 }) },

    { id: 'invisible', name: 'Phantom', hp: 72, speed: 62, damage: 12, attackRate: 1, armor: 0,
      reward: 3, budget: 3, size: 11, unlock: 50, color: '#aeb9c4', color2: '#6d7a86',
      resist: R(), flags: { invisible: true, detect: 120 } },

    { id: 'regen', name: 'Reviver', hp: 150, speed: 38, damage: 12, attackRate: 0.9, armor: 1,
      reward: 3, budget: 3.5, size: 14, unlock: 55, color: '#d05f8a', color2: '#8a2f54',
      resist: R(), flags: { regen: 16 } },

    { id: 'flying', name: 'Harpy', hp: 85, speed: 72, damage: 10, attackRate: 1, armor: 0,
      reward: 3, budget: 3, size: 12, unlock: 60, color: '#6a7ad0', color2: '#3a4a8a',
      resist: R(), flags: { flying: true } },

    { id: 'ancient', name: 'Ancient', hp: 850, speed: 30, damage: 42, attackRate: 0.7, armor: 18,
      reward: 10, budget: 12, size: 20, unlock: 65, color: '#caa24a', color2: '#7a611f',
      resist: R({ physical: 0.3, fire: 0.3, poison: 0.3, freeze: 0.5, electric: 0.3 }), flags: { regen: 10 } },

    { id: 'minion', name: 'Boss Minion', hp: 55, speed: 56, damage: 10, attackRate: 1.1, armor: 1,
      reward: 1, budget: 1.2, size: 10, unlock: 999, color: '#b06a6a', color2: '#7a3a3a', resist: R() },
  ];

  ZBD.data.zombieById = {};
  ZBD.data.zombies.forEach((z) => { z.flags = z.flags || {}; ZBD.data.zombieById[z.id] = z; });
})();
