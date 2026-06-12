/* ============================================================================
 * Zombie Base Defense — data/wavedata.js
 * Wave modifiers that occasionally spice up a wave (shown on the wave banner).
 * Each can bias the enemy composition (pickType), scale stats (statMul) and the
 * spawn budget (budgetMul). Selection logic is in systems/modifiers.js.
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD, U = ZBD.utils;
  const prefer = (ids, p) => (pool) => { const f = pool.filter((z) => ids.indexOf(z.id) >= 0); return f.length && U.chance(p || 0.7) ? U.pick(f) : U.pick(pool); };

  ZBD.data.waveModifiers = [
    { id: 'fast', name: 'Fast Wave', color: '#9bd06a', minWave: 4, weight: 1.2,
      statMul: (m) => { m.speed *= 1.28; return m; }, pickType: prefer(['fast', 'runner', 'crawler'], 0.7) },
    { id: 'armored', name: 'Armored Wave', color: '#8a8f96', minWave: 6, weight: 1,
      statMul: (m) => { m.hp *= 1.3; return m; }, pickType: prefer(['armored', 'tank'], 0.7) },
    { id: 'explosive', name: 'Explosive Wave', color: '#c2d24a', minWave: 5, weight: 1,
      pickType: prefer(['exploder'], 0.6) },
    { id: 'darkness', name: 'Darkness Wave', color: '#5a4f8a', minWave: 8, weight: 0.8,
      statMul: (m) => { m.hp *= 1.12; m.speed *= 1.12; return m; } },
    { id: 'toxic', name: 'Toxic Wave', color: '#7ad04a', minWave: 6, weight: 1,
      statMul: (m) => { m.hp *= 1.1; return m; }, pickType: prefer(['toxic', 'mutant'], 0.65) },
    { id: 'swarm', name: 'Swarm Wave', color: '#d09b6a', minWave: 5, weight: 1.1,
      budgetMul: 1.7, statMul: (m) => { m.hp *= 0.6; return m; }, pickType: prefer(['crawler', 'basic', 'fast'], 0.75) },
    { id: 'elite', name: 'Elite Wave', color: '#ffce54', minWave: 9, weight: 0.9,
      budgetMul: 0.75, statMul: (m) => { m.hp *= 1.7; m.dmg *= 1.2; m.reward *= 1.5; return m; } },
    { id: 'chaos', name: 'Chaos Wave', color: '#c46bff', minWave: 12, weight: 0.7,
      statMul: (m) => { m.hp *= U.range(0.8, 1.5); m.speed *= U.range(0.9, 1.4); return m; } },
  ];
})();
