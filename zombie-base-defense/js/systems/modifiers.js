/* ============================================================================
 * Zombie Base Defense — systems/modifiers.js
 * Rolls an optional wave modifier (from data/wavedata.js) for non-boss waves,
 * with frequency and eligibility rising with the wave number.
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD, U = ZBD.utils, C = ZBD.config;

  const modifiers = {
    roll(w) {
      if (w % C.waves.bossEvery === 0) return null;          // keep boss waves clean
      if (!U.chance(C.waves.modifierChance(w))) return null;
      const list = (ZBD.data.waveModifiers || []).filter((x) => w >= (x.minWave || 3));
      if (!list.length) return null;
      return U.weighted(list, 'weight');
    },
    onWaveStart() {},
  };

  ZBD.systems.modifiers = modifiers;
})();
