/* ============================================================================
 * Zombie Base Defense — data/abilities.js
 * The 8 player abilities (hotbar). Unlock by wave; cooldown reducible via
 * research/skills/prestige. Behaviour in systems/abilities.js.
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD;
  ZBD.data.abilities = [
    { id: 'airstrike', name: 'Air Strike',      icon: '✈️', key: 'Q', desc: 'Carpet-bomb a target area.',          cooldown: 16, unlock: 0,  targeted: true,  radius: 95,  dmg: 120, kind: 'airstrike' },
    { id: 'freeze',    name: 'Freeze Blast',     icon: '❄️', key: 'W', desc: 'Freeze & slow all enemies in range.',  cooldown: 22, unlock: 3,  targeted: true,  radius: 130, dmg: 30,  kind: 'freeze' },
    { id: 'emp',       name: 'EMP',              icon: '🔌', key: 'E', desc: 'Stun every zombie in a large area.',   cooldown: 30, unlock: 5,  targeted: true,  radius: 185, dmg: 0,   kind: 'emp' },
    { id: 'barrage',   name: 'Missile Barrage',  icon: '🚀', key: 'R', desc: 'Rain a salvo of missiles.',           cooldown: 28, unlock: 7,  targeted: true,  radius: 120, dmg: 90,  kind: 'barrage' },
    { id: 'mines',     name: 'Mine Deploy',      icon: '💣', key: 'A', desc: 'Scatter proximity mines.',            cooldown: 24, unlock: 9,  targeted: true,  radius: 80,  dmg: 170, kind: 'mines' },
    { id: 'heal',      name: 'Repair Drone',     icon: '🛠️', key: 'S', desc: 'Restore Command Center HP.',          cooldown: 35, unlock: 11, targeted: false, radius: 0,   dmg: 0,   kind: 'heal' },
    { id: 'orbital',   name: 'Orbital Laser',    icon: '🛰️', key: 'D', desc: 'Sweep a devastating energy beam.',    cooldown: 45, unlock: 15, targeted: true,  radius: 125, dmg: 70,  kind: 'orbital' },
    { id: 'nuke',      name: 'Tactical Nuke',    icon: '☢️', key: 'F', desc: 'Annihilate everything in a huge blast.', cooldown: 60, unlock: 20, targeted: true, radius: 190, dmg: 900, kind: 'nuke' },
  ];
  ZBD.data.abilityById = {};
  ZBD.data.abilities.forEach((a) => { ZBD.data.abilityById[a.id] = a; });
})();
