/* ============================================================================
 * Zombie Base Defense — data/walls.js
 * Four wall tiers. Walls block zombie pathing; zombies attack them to break
 * through. Upgrading a wall replaces it with the next tier. Visuals change per
 * tier (drawn in entities/core.js).
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD;
  ZBD.data.walls = [
    { id: 'wood',     name: 'Wood Wall',     tier: 0, cost: { coins: 25 },                hp: 100,   color: '#8a5a2b', color2: '#5e3d1c', icon: '🪵' },
    { id: 'stone',    name: 'Stone Wall',    tier: 1, cost: { coins: 100 },               hp: 500,   color: '#9298a0', color2: '#5b6066', icon: '🧱' },
    { id: 'steel',    name: 'Steel Wall',    tier: 2, cost: { coins: 500, steel: 12 },    hp: 2000,  color: '#b4c0cc', color2: '#6d7a86', icon: '⛓️' },
    { id: 'titanium', name: 'Titanium Wall', tier: 3, cost: { coins: 2500, steel: 70 },   hp: 10000, color: '#d6dde6', color2: '#8a93a0', icon: '🛡️' },
  ];
  ZBD.data.wallById = {};
  ZBD.data.walls.forEach((w, i) => { w.index = i; ZBD.data.wallById[w.id] = w; });
})();
