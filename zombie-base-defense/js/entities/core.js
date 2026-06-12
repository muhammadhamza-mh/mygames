/* ============================================================================
 * Zombie Base Defense — entities/core.js
 * Base Entity + the Command Center (the thing you defend) + Walls.
 * These are grid-anchored structures (not pooled). Zombies attack them.
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD, U = ZBD.utils, C = ZBD.config;

  /* --------------------------------------------------------- Entity base --- */
  function Entity(x, y) { this.x = x; this.y = y; this.alive = true; this.kind = 'entity'; }
  Entity.prototype.update = function () {};
  Entity.prototype.draw = function () {};
  ZBD.Entity = Entity;

  /* ----------------------------------------------------- Command Center ----
   * 5 upgrade levels (HP 1000 → 15000) with escalating visuals. */
  function CommandCenter(map) {
    this.kind = 'core';
    this.map = map;
    this.level = 0;
    this.maxHp = C.core.hpByLevel[0];
    this.hp = this.maxHp;
    this.x = map.coreCenter.x;
    this.y = map.coreCenter.y;
    this.r = (C.core.size * C.tile) * 0.42;
    this.hitFlash = 0;
    this.rot = 0;
  }
  CommandCenter.prototype.maxLevel = function () { return C.core.hpByLevel.length - 1; };
  CommandCenter.prototype.canUpgrade = function () { return this.level < this.maxLevel(); };
  CommandCenter.prototype.upgradeCost = function () { return C.core.upgradeCost[this.level]; };
  CommandCenter.prototype.applyUpgrade = function () {
    if (!this.canUpgrade()) return false;
    const frac = this.hp / this.maxHp;
    this.level++;
    this.maxHp = C.core.hpByLevel[this.level];
    this.hp = Math.min(this.maxHp, Math.max(this.hp, this.maxHp * frac));
    return true;
  };
  CommandCenter.prototype.takeDamage = function (d) {
    this.hp -= d;
    this.hitFlash = 1;
    if (this.hp <= 0) { this.hp = 0; this.alive = false; }
  };
  CommandCenter.prototype.update = function (dt) {
    this.rot += dt * 0.5;
    if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt * 3);
  };
  CommandCenter.prototype.draw = function (ctx) {
    const x = this.x, y = this.y, r = this.r, lv = this.level, T = C.theme;
    ctx.save();
    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath(); ctx.ellipse(x + 4, y + 8, r * 1.05, r * 0.7, 0, 0, U.TWO_PI); ctx.fill();
    // armoured base plate (octagon), tints brighter with level
    const baseCol = U.mix('#28323e', '#3a4b5e', lv / 4);
    ctx.fillStyle = baseCol; ctx.strokeStyle = U.mix('#46607a', T.accent2, lv / 4); ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) { const a = i / 8 * U.TWO_PI + Math.PI / 8, px = x + Math.cos(a) * r, py = y + Math.sin(a) * r; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    // perimeter turrets unlocked by level
    const turrets = lv;
    for (let i = 0; i < turrets; i++) {
      const a = i / Math.max(1, turrets) * U.TWO_PI + this.rot * 0.4;
      const tx = x + Math.cos(a) * r * 0.82, ty = y + Math.sin(a) * r * 0.82;
      ctx.fillStyle = '#1b2530'; ctx.beginPath(); ctx.arc(tx, ty, r * 0.16, 0, U.TWO_PI); ctx.fill();
      ctx.strokeStyle = T.accent2; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx + Math.cos(a) * r * 0.22, ty + Math.sin(a) * r * 0.22); ctx.stroke();
    }
    // rotating ring
    ctx.strokeStyle = U.rgba(T.accent2, 0.5); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, r * 0.62, this.rot, this.rot + Math.PI * 1.4); ctx.stroke();
    // glowing core
    const pulse = 0.6 + 0.4 * Math.sin(performance.now() / 320);
    const g = ctx.createRadialGradient(x, y, 2, x, y, r * 0.5);
    const coreCol = lv >= 4 ? T.accent3 : lv >= 2 ? T.accent2 : T.accent;
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.3, coreCol); g.addColorStop(1, U.rgba(coreCol, 0));
    ctx.globalAlpha = 0.5 + 0.5 * pulse; ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r * 0.5, 0, U.TWO_PI); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = coreCol;
    ctx.beginPath(); ctx.arc(x, y, r * 0.2 * pulse + r * 0.12, 0, U.TWO_PI); ctx.fill();
    // hit flash
    if (this.hitFlash > 0) { ctx.globalAlpha = this.hitFlash * 0.5; ctx.fillStyle = T.danger; ctx.beginPath(); ctx.arc(x, y, r, 0, U.TWO_PI); ctx.fill(); ctx.globalAlpha = 1; }
    // floating health bar
    const bw = r * 1.8, bh = 7, bx = x - bw / 2, by = y - r - 18, frac = this.hp / this.maxHp;
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(bx - 2, by - 2, bw + 4, bh + 4);
    ctx.fillStyle = U.hpColor(frac); ctx.fillRect(bx, by, bw * frac, bh);
    ctx.restore();
  };
  ZBD.CommandCenter = CommandCenter;

  /* ---------------------------------------------------------------- Wall ---
   * Blocks pathing; zombies attack it. 4 tiers with distinct looks. */
  function Wall(tx, ty, tierIndex) {
    this.kind = 'wall';
    this.tx = tx; this.ty = ty;
    const c = ZBD.game.map.tileCenter(tx, ty);
    this.x = c.x; this.y = c.y;
    this.setTier(tierIndex, true);
    this.hitFlash = 0;
    this.invested = this.def.cost.coins | 0;
    this.investedSteel = this.def.cost.steel | 0;
  }
  Wall.prototype.setTier = function (tierIndex, full) {
    const frac = full ? 1 : this.hp / this.maxHp;
    this.tierIndex = tierIndex;
    this.def = ZBD.data.walls[tierIndex];
    this.maxHp = this.def.hp;
    this.hp = this.maxHp * (full ? 1 : frac);
  };
  Wall.prototype.canUpgrade = function () { return this.tierIndex < ZBD.data.walls.length - 1; };
  Wall.prototype.takeDamage = function (d) {
    this.hp -= d; this.hitFlash = 1;
    if (this.hp <= 0) { this.hp = 0; this.alive = false; return true; }
    return false;
  };
  Wall.prototype.update = function (dt) { if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt * 4); };
  Wall.prototype.draw = function (ctx) {
    const s = C.tile, x = this.x - s / 2, y = this.y - s / 2, d = this.def, pad = 2;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(x + 3, y + 4, s, s);
    const g = ctx.createLinearGradient(x, y, x, y + s);
    g.addColorStop(0, d.color); g.addColorStop(1, d.color2);
    ctx.fillStyle = g; ctx.fillRect(x + pad, y + pad, s - pad * 2, s - pad * 2);
    // tier detailing
    ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 1.5;
    if (d.tier === 0) { ctx.beginPath(); for (let i = 1; i < 3; i++) { ctx.moveTo(x + pad, y + pad + i * (s - pad * 2) / 3); ctx.lineTo(x + s - pad, y + pad + i * (s - pad * 2) / 3); } ctx.stroke(); }
    else if (d.tier === 1) { ctx.beginPath(); ctx.moveTo(x + s / 2, y + pad); ctx.lineTo(x + s / 2, y + s / 2); ctx.moveTo(x + pad, y + s / 2); ctx.lineTo(x + s - pad, y + s / 2); ctx.moveTo(x + s * 0.3, y + s / 2); ctx.lineTo(x + s * 0.3, y + s - pad); ctx.moveTo(x + s * 0.7, y + s / 2); ctx.lineTo(x + s * 0.7, y + s - pad); ctx.stroke(); }
    else { // metal plates with rivets
      ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.strokeRect(x + pad + 2, y + pad + 2, s - pad * 2 - 4, s - pad * 2 - 4);
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      const rv = 3; for (const [rx, ry] of [[pad + 4, pad + 4], [s - pad - 4, pad + 4], [pad + 4, s - pad - 4], [s - pad - 4, s - pad - 4]]) { ctx.beginPath(); ctx.arc(x + rx, y + ry, rv, 0, U.TWO_PI); ctx.fill(); }
      if (d.tier === 3) { ctx.strokeStyle = U.rgba('#46b1ff', 0.5); ctx.strokeRect(x + pad + 5, y + pad + 5, s - pad * 2 - 10, s - pad * 2 - 10); }
    }
    // damage cracks
    const frac = this.hp / this.maxHp;
    if (frac < 0.6) { ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x + s * 0.3, y + pad); ctx.lineTo(x + s * 0.45, y + s * 0.5); ctx.lineTo(x + s * 0.35, y + s - pad); ctx.stroke(); }
    if (this.hitFlash > 0) { ctx.globalAlpha = this.hitFlash * 0.6; ctx.fillStyle = '#fff'; ctx.fillRect(x + pad, y + pad, s - pad * 2, s - pad * 2); ctx.globalAlpha = 1; }
    // health pip when damaged
    if (frac < 1) { ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(x + pad, y - 4, s - pad * 2, 3); ctx.fillStyle = U.hpColor(frac); ctx.fillRect(x + pad, y - 4, (s - pad * 2) * frac, 3); }
    ctx.restore();
  };
  ZBD.Wall = Wall;
})();
