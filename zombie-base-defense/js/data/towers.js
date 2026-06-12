/* ============================================================================
 * Zombie Base Defense — data/towers.js
 * ----------------------------------------------------------------------------
 * The 15 towers. Pure data; mechanics live in entities/tower.js +
 * systems/combat.js which read these fields. Per-level stats are derived by
 * applying `growth` multipliers (see TowerStats in entities/tower.js), so every
 * tower has 5 levels with rising damage / range / fire-rate and the special
 * upgrades noted in `levelNote`.
 *
 * Common fields:
 *   cost{coins,steel}  unlock{wave}  targeting(default mode)
 *   damage  range(px)  fireRate(shots/s)  projSpeed(px/s, 0 = hitscan)
 *   dmgType: physical|fire|explosive|electric|freeze|poison|energy
 *   proj:    bullet|flame|rocket|tesla|freeze|poison|laser|mortar|acid|plasma|rail|nuke|quantum
 *   growth{damage,range,fireRate}  (per-level multipliers)
 *   + per-mechanic fields (splash, chain, pierce, slow, burn, poison, etc.)
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD;
  const G = { damage: 1.45, range: 1.05, fireRate: 1.08 }; // default growth

  ZBD.data.towers = [
    {
      id: 'machinegun', name: 'Machine Gun', short: 'MG', category: 'gun',
      desc: 'Cheap rapid-fire single-target. The backbone of any defence.',
      cost: { coins: 75 }, unlock: { wave: 0 }, targeting: 'first',
      damage: 6, range: 150, fireRate: 4, projSpeed: 720, dmgType: 'physical', proj: 'bullet',
      growth: { damage: 1.4, range: 1.06, fireRate: 1.12 },
      color: '#cfd6df', color2: '#6d7a86', glow: '#46b1ff',
      levelNote: ['', '+rate', '+dmg', '+range', 'Twin barrels'],
    },
    {
      id: 'sniper', name: 'Sniper Tower', short: 'SNP', category: 'gun',
      desc: 'Very long range, huge single hits. Prioritises the strongest enemy and can hit flyers.',
      cost: { coins: 170 }, unlock: { wave: 1 }, targeting: 'strongest',
      damage: 62, range: 360, fireRate: 0.6, projSpeed: 1700, dmgType: 'physical', proj: 'bullet',
      crit: 0.15, critMul: 2.5, hitsFlying: true,
      growth: { damage: 1.55, range: 1.06, fireRate: 1.1 },
      color: '#9fb4c7', color2: '#3f5060', glow: '#ffcf5c',
      levelNote: ['', '+crit', '+dmg', '+range', 'Headshot x4'],
    },
    {
      id: 'flamethrower', name: 'Flamethrower', short: 'FLM', category: 'gun',
      desc: 'Short cone of fire hitting many enemies and applying burn over time.',
      cost: { coins: 185 }, unlock: { wave: 2 }, targeting: 'first',
      damage: 5, range: 118, fireRate: 9, projSpeed: 0, dmgType: 'fire', proj: 'flame',
      cone: 0.5, burn: { dps: 9, dur: 2 },
      growth: { damage: 1.42, range: 1.06, fireRate: 1.05 },
      color: '#ff7a3c', color2: '#a83a14', glow: '#ff9a3c',
      levelNote: ['', '+burn', '+dmg', 'Wider cone', 'Inferno'],
    },
    {
      id: 'rocket', name: 'Rocket Launcher', short: 'RKT', category: 'explosive',
      desc: 'Slow guided rockets that explode for area damage. Ignores armour.',
      cost: { coins: 240, steel: 5 }, unlock: { wave: 3 }, targeting: 'strongest',
      damage: 46, range: 240, fireRate: 0.75, projSpeed: 340, dmgType: 'explosive', proj: 'rocket',
      splash: 56,
      growth: { damage: 1.5, range: 1.05, fireRate: 1.1 },
      color: '#c75b4a', color2: '#6e2a20', glow: '#ff7a3c',
      levelNote: ['', '+splash', '+dmg', '+range', 'Cluster'],
    },
    {
      id: 'tesla', name: 'Tesla Tower', short: 'TSL', category: 'energy',
      desc: 'Arcs lightning that chains between nearby enemies.',
      cost: { coins: 300, steel: 8 }, unlock: { wave: 4 }, targeting: 'closest',
      damage: 18, range: 172, fireRate: 1.5, projSpeed: 0, dmgType: 'electric', proj: 'tesla',
      chain: 3, chainByLevel: [3, 3, 4, 5, 6], chainFalloff: 0.82,
      growth: { damage: 1.46, range: 1.06, fireRate: 1.1 },
      color: '#6ad0ff', color2: '#2f6a8a', glow: '#9fe6ff',
      levelNote: ['', '+chain', '+dmg', '+chain', 'Overload'],
    },
    {
      id: 'freeze', name: 'Freeze Tower', short: 'FRZ', category: 'support',
      desc: 'Chilling blasts that slow enemies in a small area. Low damage, big control.',
      cost: { coins: 220 }, unlock: { wave: 3 }, targeting: 'first',
      damage: 4, range: 152, fireRate: 1.2, projSpeed: 420, dmgType: 'freeze', proj: 'freeze',
      splash: 44, slow: { factor: 0.5, dur: 1.6 },
      growth: { damage: 1.3, range: 1.06, fireRate: 1.08 },
      color: '#8fd8ff', color2: '#3a7fb0', glow: '#c8efff',
      levelNote: ['', '+slow', 'Bigger blast', '+dur', 'Deep Freeze'],
    },
    {
      id: 'poison', name: 'Poison Tower', short: 'PSN', category: 'support',
      desc: 'Fires toxic darts that stack damage-over-time on enemies.',
      cost: { coins: 260 }, unlock: { wave: 5 }, targeting: 'strongest',
      damage: 6, range: 162, fireRate: 1.1, projSpeed: 460, dmgType: 'poison', proj: 'poison',
      poison: { dps: 10, dur: 3, maxStacks: 5 },
      growth: { damage: 1.4, range: 1.06, fireRate: 1.08 },
      color: '#9bd04a', color2: '#4f7a1f', glow: '#c8ff6a',
      levelNote: ['', '+dps', '+stacks', '+dur', 'Plague'],
    },
    {
      id: 'laser', name: 'Laser Tower', short: 'LSR', category: 'energy',
      desc: 'Continuous beam whose damage ramps the longer it focuses one target.',
      cost: { coins: 340, steel: 10 }, unlock: { wave: 6 }, targeting: 'first',
      damage: 14, range: 220, fireRate: 8, projSpeed: 0, dmgType: 'energy', proj: 'laser',
      ramp: { max: 3, perSec: 1.2 },
      growth: { damage: 1.44, range: 1.06, fireRate: 1.04 },
      color: '#ff5470', color2: '#8a1f33', glow: '#ff86a0',
      levelNote: ['', '+ramp', '+dmg', '+range', 'Pulse Laser'],
    },
    {
      id: 'minigun', name: 'Minigun Tower', short: 'MIN', category: 'gun',
      desc: 'Spins up to a punishing fire rate the longer it keeps firing.',
      cost: { coins: 400, steel: 12 }, unlock: { wave: 7 }, targeting: 'first',
      damage: 9, range: 182, fireRate: 5, projSpeed: 820, dmgType: 'physical', proj: 'bullet',
      spinUp: { max: 2.6, perSec: 1.1 },
      growth: { damage: 1.42, range: 1.06, fireRate: 1.1 },
      color: '#aeb9c4', color2: '#54585e', glow: '#ffcf5c',
      levelNote: ['', 'Faster spin', '+dmg', '+range', 'Gatling'],
    },
    {
      id: 'mortar', name: 'Mortar', short: 'MTR', category: 'explosive',
      desc: 'Lobs shells over long range for heavy area damage. Has a minimum range.',
      cost: { coins: 380, steel: 10 }, unlock: { wave: 8 }, targeting: 'closest',
      damage: 72, range: 360, minRange: 92, fireRate: 0.4, projSpeed: 280, dmgType: 'explosive', proj: 'mortar',
      splash: 72,
      growth: { damage: 1.5, range: 1.05, fireRate: 1.1 },
      color: '#8a7f52', color2: '#4f4720', glow: '#ffcf5c',
      levelNote: ['', '+splash', '+dmg', '+range', 'Barrage'],
    },
    {
      id: 'acid', name: 'Acid Tower', short: 'ACD', category: 'support',
      desc: 'Corrosive rounds that strip armour and deal damage over time. Great vs heavies.',
      cost: { coins: 420, steel: 14 }, unlock: { wave: 9 }, targeting: 'strongest',
      damage: 12, range: 172, fireRate: 1.2, projSpeed: 500, dmgType: 'energy', proj: 'acid',
      armorShred: { amount: 4, dur: 4 }, poison: { dps: 8, dur: 3, maxStacks: 4 },
      growth: { damage: 1.42, range: 1.06, fireRate: 1.08 },
      color: '#b6ff3c', color2: '#5f7a14', glow: '#d8ff6a',
      levelNote: ['', '+shred', '+dps', '+range', 'Meltdown'],
    },
    {
      id: 'plasma', name: 'Plasma Tower', short: 'PLS', category: 'energy',
      desc: 'Superheated bolts with a small blast. Bonus damage to shielded foes.',
      cost: { coins: 600, steel: 20 }, unlock: { wave: 12 }, targeting: 'strongest',
      damage: 42, range: 230, fireRate: 1.6, projSpeed: 540, dmgType: 'energy', proj: 'plasma',
      splash: 38, bonusShield: 2.0,
      growth: { damage: 1.48, range: 1.06, fireRate: 1.09 },
      color: '#c46bff', color2: '#6a2f8a', glow: '#e0a0ff',
      levelNote: ['', '+splash', '+dmg', '+range', 'Ion Storm'],
    },
    {
      id: 'railgun', name: 'Railgun', short: 'RAIL', category: 'gun',
      desc: 'Charges, then fires a hypervelocity slug that pierces every enemy in a line.',
      cost: { coins: 900, steel: 35 }, unlock: { wave: 16 }, targeting: 'strongest',
      damage: 190, range: 470, fireRate: 0.35, projSpeed: 0, dmgType: 'physical', proj: 'rail',
      pierce: true,
      growth: { damage: 1.55, range: 1.05, fireRate: 1.1 },
      color: '#cfd6df', color2: '#3f5060', glow: '#46b1ff',
      levelNote: ['', '+dmg', '+range', 'Faster charge', 'Annihilator'],
    },
    {
      id: 'nuclear', name: 'Nuclear Tower', short: 'NUKE', category: 'explosive',
      desc: 'Devastating warheads that leave a lingering radiation field.',
      cost: { coins: 2200, steel: 120 }, unlock: { wave: 22 }, targeting: 'closest',
      damage: 420, range: 320, fireRate: 0.18, projSpeed: 220, dmgType: 'explosive', proj: 'nuke',
      splash: 120, radiation: { dps: 40, dur: 4, r: 110 },
      growth: { damage: 1.55, range: 1.05, fireRate: 1.12 },
      color: '#ffcf5c', color2: '#7a5a14', glow: '#ff7a3c',
      levelNote: ['', '+fallout', '+dmg', '+blast', 'Tsar'],
    },
    {
      id: 'quantum', name: 'Quantum Tower', short: 'QTM', category: 'energy',
      desc: 'End-game weapon: strikes multiple targets at once, ignoring all armour. Scales with research.',
      cost: { coins: 3500, steel: 200 }, unlock: { wave: 30 }, targeting: 'strongest',
      damage: 130, range: 280, fireRate: 2.5, projSpeed: 0, dmgType: 'energy', proj: 'quantum',
      multi: 4, multiByLevel: [4, 4, 5, 6, 8], ignoreArmor: true,
      growth: { damage: 1.5, range: 1.06, fireRate: 1.08 },
      color: '#46ffd9', color2: '#0f8a7a', glow: '#a0fff0',
      levelNote: ['', '+targets', '+dmg', '+targets', 'Singularity'],
    },
  ];

  ZBD.data.towerById = {};
  ZBD.data.towers.forEach((t, i) => { t.index = i; t.growth = t.growth || G; ZBD.data.towerById[t.id] = t; });
})();
