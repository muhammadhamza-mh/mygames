/* ============================================================================
 * Zombie Base Defense — entities/boss.js
 * The Boss entity — extends Zombie (so it moves / takes damage / is killed like
 * any enemy) and layers on phased abilities (slam, summon, shield, charge,
 * toxic pools, EMP, enrage). ZBD.spawnRealBoss() builds the wave's boss and is
 * picked up by game.spawnBoss(). Drawn larger with auras; HP shown via the HUD
 * boss bar plus a world health ring.
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD, U = ZBD.utils, C = ZBD.config;
  const Zombie = ZBD.Zombie;

  function Boss() { Zombie.call(this); this.kind = 'zombie'; this.isBoss = true; }
  Boss.prototype = Object.create(Zombie.prototype);
  Boss.prototype.constructor = Boss;

  const CD = { slam: 4.2, summon: 6.5, shield: 11, charge: 7.5, toxic: 3.6, emp: 9 };

  Boss.prototype.spawnBoss = function (def, x, y, wave) {
    this.reset();
    this.def = def; this.id = def.id; this.alive = true; this.isBoss = true;
    this.x = x; this.y = y; this.wave = wave;
    const hpMul = C.waves.hpMul(wave) * ((ZBD.game.mods && ZBD.game.mods.bossHpMul) || 1);
    this.maxHp = def.baseHp * hpMul; this.hp = this.maxHp;
    this.baseSpeed = def.speed; this.damage = def.damage * C.waves.dmgMul(wave);
    this.attackRate = def.attackRate; this.armor = def.armor; this.reward = def.reward;
    this.size = def.size; this.flags = def.flags || {}; this.resist = def.resist;
    this.regen = this.flags.regen || 0; this.spawnT = 0.6;
    this.abilities = def.abilities || []; this.cd = {}; this.enraged = false;
    this.shieldTimer = 0; this.chargeTimer = 0;
    this.abilities.forEach((a, i) => { if (CD[a]) this.cd[a] = (CD[a] * 0.5) + i * 0.6; });
    return this;
  };

  Boss.prototype.takeDamage = function (amount, type, opts) {
    if (this.shieldTimer > 0) amount *= 0.4;
    return Zombie.prototype.takeDamage.call(this, amount, type, opts);
  };

  Boss.prototype.update = function (dt) {
    if (!this.alive) return;
    if (this.shieldTimer > 0) this.shieldTimer -= dt;
    if (this.chargeTimer > 0) this.chargeTimer -= dt;
    // enrage phase
    if (!this.enraged && this.hp / this.maxHp < 0.3 && this.abilities.indexOf('enrage') >= 0) {
      this.enraged = true; this.baseSpeed *= 1.35; this.damage *= 1.3;
      ZBD.systems.particles.explosion(this.x, this.y, this.size * 1.4, '#ff5470');
      ZBD.ui.hud && ZBD.ui.hud.toast(this.def.name + ' ENRAGES!', 'bad', 1600);
    }
    // abilities
    for (let i = 0; i < this.abilities.length; i++) {
      const ab = this.abilities[i]; if (ab === 'enrage' || !(ab in this.cd)) continue;
      this.cd[ab] -= dt; if (this.cd[ab] <= 0) { this.cd[ab] = CD[ab]; this._exec(ab); }
    }
    // movement (charge boosts speed) via base zombie logic
    const boost = this.chargeTimer > 0 ? 1.9 : 1, saved = this.baseSpeed;
    this.baseSpeed *= boost;
    Zombie.prototype.update.call(this, dt);
    this.baseSpeed = saved;
  };

  Boss.prototype._exec = function (ab) {
    const g = ZBD.game, P = ZBD.systems.particles;
    if (ab === 'slam') {
      const r = this.size * 3 + 50; P.ring(this.x, this.y, r, '#ff7a3c'); P.explosion(this.x, this.y, this.size, '#ff7a3c'); ZBD.renderer.shake(12, 0.35);
      g._explodeBuildings(this.x, this.y, r, this.damage * 1.4);
    } else if (ab === 'summon') {
      const n = 3 + Math.floor(this.wave / 20);
      for (let i = 0; i < n; i++) g.spawnZombie('minion', this.x + U.range(-30, 30), this.y + U.range(-30, 30), ZBD.systems.waves.mul(this.wave));
      P.poof(this.x, this.y, '#b06a6a');
    } else if (ab === 'shield') { this.shieldTimer = 4.5; P.ring(this.x, this.y, this.size * 1.4, '#6ad0ff'); }
    else if (ab === 'charge') { this.chargeTimer = 2.2; P.burst(this.x, this.y, 12, { color: '#ffd27a', additive: true, spdMin: 40, spdMax: 160 }); }
    else if (ab === 'toxic') { ZBD.systems.combat.addField(this.x, this.y, 76, this.damage * 0.3, 5, 'poison', null); P.poof(this.x, this.y, '#9bd04a'); }
    else if (ab === 'emp') {
      const r = 150; for (let i = 0; i < g.towers.length; i++) { const t = g.towers[i]; if (U.dist(this.x, this.y, t.x, t.y) < r) { t.empTimer = 3; P.spark(t.x, t.y, 0, '#9fe6ff'); } }
      P.ring(this.x, this.y, r, '#9fe6ff');
    }
  };

  Boss.prototype.draw = function (ctx) {
    const x = this.x, y = this.y, r = this.size, d = this.def, now = performance.now();
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.beginPath(); ctx.ellipse(x, y + r * 0.7, r * 1.1, r * 0.5, 0, 0, U.TWO_PI); ctx.fill();
    if (this.enraged) { ctx.fillStyle = U.rgba('#ff5470', 0.16 + 0.08 * Math.sin(now / 110)); ctx.beginPath(); ctx.arc(x, y, r * 1.5, 0, U.TWO_PI); ctx.fill(); }
    if (this.shieldTimer > 0) { ctx.fillStyle = U.rgba('#6ad0ff', 0.14); ctx.beginPath(); ctx.arc(x, y, r * 1.3, 0, U.TWO_PI); ctx.fill(); ctx.strokeStyle = U.rgba('#6ad0ff', 0.7); ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, r * 1.3, 0, U.TWO_PI); ctx.stroke(); }
    // spikes
    ctx.fillStyle = d.color2; const sp = 12;
    for (let i = 0; i < sp; i++) { const a = i / sp * U.TWO_PI + now / 2000; ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * r * 0.9, y + Math.sin(a) * r * 0.9); ctx.lineTo(x + Math.cos(a - 0.12) * r, y + Math.sin(a - 0.12) * r); ctx.lineTo(x + Math.cos(a) * r * 1.25, y + Math.sin(a) * r * 1.25); ctx.closePath(); ctx.fill(); }
    // body
    const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.2, x, y, r);
    g.addColorStop(0, d.color); g.addColorStop(1, d.color2);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, U.TWO_PI); ctx.fill();
    // crown
    ctx.fillStyle = '#ffce54'; const cw = r * 0.7;
    ctx.beginPath(); ctx.moveTo(x - cw, y - r * 0.85); ctx.lineTo(x - cw, y - r * 1.2); ctx.lineTo(x - cw * 0.45, y - r * 0.95); ctx.lineTo(x, y - r * 1.35); ctx.lineTo(x + cw * 0.45, y - r * 0.95); ctx.lineTo(x + cw, y - r * 1.2); ctx.lineTo(x + cw, y - r * 0.85); ctx.closePath(); ctx.fill();
    // eyes
    const ea = this.face;
    ctx.fillStyle = '#fff'; ctx.shadowColor = '#ff2020'; ctx.shadowBlur = 12;
    const ox = Math.cos(ea) * r * 0.35, px = -Math.sin(ea) * r * 0.28, py = Math.cos(ea) * r * 0.28, oy = Math.sin(ea) * r * 0.35;
    ctx.beginPath(); ctx.arc(x + ox + px, y + oy + py, r * 0.14, 0, U.TWO_PI); ctx.arc(x + ox - px, y + oy - py, r * 0.14, 0, U.TWO_PI); ctx.fill();
    ctx.shadowBlur = 0;
    if (this.hitFlash > 0) { ctx.globalAlpha = this.hitFlash * 0.6; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, r, 0, U.TWO_PI); ctx.fill(); ctx.globalAlpha = 1; }
    // world health ring
    const frac = U.clamp(this.hp / this.maxHp, 0, 1);
    ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(x, y, r + 8, 0, U.TWO_PI); ctx.stroke();
    ctx.strokeStyle = U.hpColor(frac); ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(x, y, r + 8, -Math.PI / 2, -Math.PI / 2 + frac * U.TWO_PI); ctx.stroke();
    ctx.restore();
  };

  ZBD.Boss = Boss;
  ZBD.spawnRealBoss = function (wave, sp) {
    const def = ZBD.data.bossForWave(wave);
    const b = new Boss(); b.spawnBoss(def, sp.x, sp.y, wave);
    ZBD.game.zombies.push(b); ZBD.game.boss = b;
    ZBD.ui.hud && ZBD.ui.hud.showBossBar(b, def.name);
    ZBD.audio && ZBD.audio.sfx && ZBD.audio.sfx('boss');
    ZBD.ui.hud && ZBD.ui.hud.toast('☠ ' + def.name + ' approaches!', 'bad', 2200);
    return b;
  };
})();
