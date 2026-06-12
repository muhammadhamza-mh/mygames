/* ============================================================================
 * Zombie Base Defense — data/bosses.js
 * The 10 bosses (waves 10, 20 … 100). Behaviour lives in entities/boss.js;
 * these define identity, base stats and which abilities each boss uses.
 * Final HP = baseHp * waveHpMul(wave) * modifiers, so bosses scale forever.
 *
 * Abilities: 'slam' (AoE smash on your structures), 'summon' (spawn minions),
 * 'shield' (temporary damage reduction), 'charge' (speed burst to core),
 * 'toxic' (drops damaging pools), 'emp' (disables nearby towers), 'enrage'
 * (rage below 30% HP).
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD;
  const R = (o) => Object.assign({ physical: 0, fire: 0, poison: 0, freeze: 0, electric: 0, energy: 0 }, o || {});

  ZBD.data.bosses = [
    { id: 'crusher', name: 'THE CRUSHER', wave: 10, baseHp: 620, speed: 26, damage: 60, attackRate: 0.7, armor: 8, size: 34,
      color: '#b85c3c', color2: '#5e2814', reward: 12, resist: R({ physical: 0.2 }), abilities: ['slam', 'enrage'],
      desc: 'A hulking brute that smashes your defences.' },
    { id: 'giant', name: 'THE GIANT', wave: 20, baseHp: 900, speed: 24, damage: 80, attackRate: 0.7, armor: 14, size: 40,
      color: '#6f8a52', color2: '#37502a', reward: 16, resist: R({ physical: 0.3 }), abilities: ['slam', 'summon', 'enrage'],
      desc: 'Towering and relentless, it calls lesser dead to its side.' },
    { id: 'devourer', name: 'THE DEVOURER', wave: 30, baseHp: 1250, speed: 32, damage: 90, attackRate: 0.9, armor: 10, size: 38,
      color: '#9a3c6a', color2: '#5e1f3c', reward: 22, resist: R({ poison: 0.4 }), abilities: ['summon', 'charge', 'enrage'],
      desc: 'It feeds on the living and charges without warning.' },
    { id: 'biotitan', name: 'BIO TITAN', wave: 40, baseHp: 1600, speed: 28, damage: 105, attackRate: 0.8, armor: 12, size: 42,
      color: '#6abf3c', color2: '#2f6a14', reward: 28, resist: R({ poison: 0.8, fire: -0.2 }), abilities: ['toxic', 'summon', 'enrage'],
      desc: 'A festering colossus leaking corrosive sludge.' },
    { id: 'necroking', name: 'NECRO KING', wave: 50, baseHp: 2000, speed: 26, damage: 120, attackRate: 0.8, armor: 16, size: 40,
      color: '#7a5fd0', color2: '#3a2f7a', reward: 36, resist: R({ poison: 0.3, energy: 0.2 }), abilities: ['summon', 'shield', 'slam'],
      desc: 'Raises endless hordes behind a necrotic shield.' },
    { id: 'doombringer', name: 'DOOM BRINGER', wave: 60, baseHp: 2400, speed: 30, damage: 140, attackRate: 0.9, armor: 18, size: 44,
      color: '#c43c3c', color2: '#6e1414', reward: 44, resist: R({ physical: 0.3, fire: 0.3 }), abilities: ['slam', 'emp', 'enrage'],
      desc: 'Its presence shorts out your towers.' },
    { id: 'frostwarden', name: 'FROST WARDEN', wave: 70, baseHp: 2800, speed: 28, damage: 150, attackRate: 0.8, armor: 16, size: 42,
      color: '#5fb8d0', color2: '#2f6a8a', reward: 52, resist: R({ freeze: 0.9, energy: 0.2 }), abilities: ['shield', 'charge', 'emp'],
      desc: 'Armoured in ice, shielded and swift.' },
    { id: 'plaguemother', name: 'PLAGUE MOTHER', wave: 80, baseHp: 3200, speed: 27, damage: 165, attackRate: 0.8, armor: 16, size: 46,
      color: '#9bd04a', color2: '#4f7a1f', reward: 60, resist: R({ poison: 1, physical: 0.2 }), abilities: ['toxic', 'summon', 'enrage', 'shield'],
      desc: 'Births the swarm and drowns the field in poison.' },
    { id: 'leviathan', name: 'THE LEVIATHAN', wave: 90, baseHp: 3700, speed: 30, damage: 185, attackRate: 0.9, armor: 22, size: 50,
      color: '#3c7ac4', color2: '#143e6e', reward: 70, resist: R({ physical: 0.35, freeze: 0.4 }), abilities: ['slam', 'charge', 'shield', 'enrage'],
      desc: 'An unstoppable leviathan of rotting flesh and steel.' },
    { id: 'omega', name: 'OMEGA ZOMBIE', wave: 100, baseHp: 4300, speed: 30, damage: 220, attackRate: 1.0, armor: 26, size: 56,
      color: '#caa24a', color2: '#7a611f', reward: 90, resist: R({ physical: 0.3, fire: 0.3, poison: 0.3, freeze: 0.4, electric: 0.3, energy: 0.2 }),
      abilities: ['slam', 'summon', 'shield', 'charge', 'toxic', 'emp', 'enrage'],
      desc: 'The final horror. It has every power of those before it.' },
  ];
  ZBD.data.bossById = {};
  ZBD.data.bosses.forEach((b) => { b.flags = b.flags || {}; ZBD.data.bossById[b.id] = b; });
  // pick the boss for a given wave (cycles bosses beyond wave 100)
  ZBD.data.bossForWave = function (wave) {
    const list = ZBD.data.bosses, n = Math.max(1, Math.round(wave / 10));
    return list[(n - 1) % list.length];
  };
})();
