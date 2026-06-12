/* ============================================================================
 * Zombie Base Defense — entities/enemies.js
 * The Zombie entity (pooled). Data-driven from ZBD.data.zombies, with a full
 * status-effect model, flow-field movement, wall/core attacking, and
 * procedural per-archetype rendering. The Boss class (extends Zombie) is added
 * in Phase 3.
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD, U = ZBD.utils, C = ZBD.config;

  function Zombie() { this.kind = 'zombie'; this.reset(); }

  Zombie.prototype.reset = function () {
    this.alive = false; this.def = null; this.id = '';
    this.x = this.y = 0; this.vx = this.vy = 0; this.face = 0;
    this.hp = this.maxHp = 1; this.baseSpeed = 30; this.damage = 5; this.attackRate = 1;
    this.armor = 0; this.reward = 1; this.size = 11; this.flags = null; this.resist = null;
    this.attackTimer = 0; this.hitFlash = 0; this.wob = U.rand() * 6.28; this.spawnT = 0;
    // status
    this.slowFactor = 0; this.slowTimer = 0; this.stunTimer = 0;
    this.burnDps = 0; this.burnTimer = 0; this.poisonStacks = 0; this.poisonDpsPer = 0; this.poisonTimer = 0;
    this.shred = 0; this.shredTimer = 0; this.regen = 0;
    this.detected = false; this.fireTick = 0; this.trailTick = 0; this.isBoss = false;
  };

  Zombie.prototype.spawn = function (def, x, y, mul) {
    mul = mul || { hp: 1, speed: 1, dmg: 1, reward: 1 };
    this.def = def; this.id = def.id; this.alive = true; this.x = x; this.y = y;
    this.maxHp = def.hp * (mul.hp || 1); this.hp = this.maxHp;
    this.baseSpeed = def.speed * (mul.speed || 1);
    this.damage = def.damage * (mul.dmg || 1); this.attackRate = def.attackRate;
    this.armor = def.armor || 0; this.reward = (def.reward || 1) * (mul.reward || 1);
    this.size = def.size; this.flags = def.flags || {}; this.resist = def.resist;
    this.regen = this.flags.regen || 0; this.spawnT = 0.35; this.detected = !this.flags.invisible;
    return this;
  };

  /* ----------------------------------------------------- status effects --- */
  Zombie.prototype.applySlow = function (factor, dur) { if (factor >= this.slowFactor) { this.slowFactor = factor; this.slowTimer = Math.max(this.slowTimer, dur); } else this.slowTimer = Math.max(this.slowTimer, dur * 0.6); };
  Zombie.prototype.applyStun = function (dur) { this.stunTimer = Math.max(this.stunTimer, dur); };
  Zombie.prototype.applyBurn = function (dps, dur) { this.burnDps = Math.max(this.burnDps, dps); this.burnTimer = Math.max(this.burnTimer, dur); };
  Zombie.prototype.applyPoison = function (dps, dur, maxStacks) {
    this.poisonDpsPer = Math.max(this.poisonDpsPer, dps);
    this.poisonStacks = Math.min(maxStacks || 5, this.poisonStacks + 1); this.poisonTimer = Math.max(this.poisonTimer, dur);
  };
  Zombie.prototype.applyShred = function (amt, dur) { this.shred = Math.min(this.armor, this.shred + amt); this.shredTimer = Math.max(this.shredTimer, dur); };

  // amount, type; opts{dot, ignoreArmor}. Returns damage actually dealt.
  Zombie.prototype.takeDamage = function (amount, type, opts) {
    if (!this.alive) return 0;
    opts = opts || {};
    const r = this.resist ? (this.resist[type] || 0) : 0;
    let dmg = amount * (1 - r);
    if (!opts.dot) {
      const armor = opts.ignoreArmor ? 0 : (type === 'physical' ? Math.max(0, this.armor - this.shred) : 0);
      dmg -= armor;
    }
    dmg = Math.max(opts.dot ? 0 : 1, dmg);
    if (dmg <= 0) return 0;
    this.hp -= dmg; this.hitFlash = 1;
    if (this.hp <= 0) { this.hp = 0; this.alive = false; }
    return dmg;
  };

  Zombie.prototype.effSpeed = function () {
    if (this.stunTimer > 0) return 0;
    let s = this.baseSpeed * (1 - this.slowFactor);
    if (this.spawnT > 0) s *= 0.4; // brief slow on spawn
    if (ZBD.environment) s *= ZBD.environment.zombieSpeedMul();
    return s;
  };

  /* ----------------------------------------------------------- update ----- */
  Zombie.prototype.update = function (dt) {
    if (!this.alive) return;
    const g = ZBD.game, map = g.map, P = ZBD.systems.particles;
    if (this.spawnT > 0) this.spawnT -= dt;
    if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt * 4);

    // ---- timers / DoT ----
    if (this.slowTimer > 0) { this.slowTimer -= dt; if (this.slowTimer <= 0) this.slowFactor = 0; }
    if (this.stunTimer > 0) this.stunTimer -= dt;
    if (this.shredTimer > 0) { this.shredTimer -= dt; if (this.shredTimer <= 0) this.shred = 0; }
    if (this.burnTimer > 0) {
      this.burnTimer -= dt; this.takeDamage(this.burnDps * dt, 'fire', { dot: true });
      if ((this.fireTick -= dt) <= 0) { this.fireTick = 0.06; P.emit({ x: this.x + U.range(-4, 4), y: this.y - 4, vy: -40, life: 0.3, size: U.range(2, 4), color: '#ff7a3c', additive: true }); }
      if (this.burnTimer <= 0) this.burnDps = 0;
    }
    if (this.poisonTimer > 0) {
      this.poisonTimer -= dt; this.takeDamage(this.poisonStacks * this.poisonDpsPer * dt, 'poison', { dot: true });
      if (this.poisonTimer <= 0) this.poisonStacks = 0;
    }
    if (this.regen > 0 && this.hp > 0 && this.hp < this.maxHp) this.hp = Math.min(this.maxHp, this.hp + this.regen * dt);
    if (!this.alive) return; // died to DoT

    if (this.flags.toxicTrail && (this.trailTick -= dt) <= 0) { this.trailTick = 0.18; P.poof(this.x, this.y, 'rgba(122,208,74,0.5)'); }

    const speed = this.effSpeed();
    const interval = this.attackTimer > 0 ? 0 : 1 / Math.max(0.1, this.attackRate);
    if (this.attackTimer > 0) this.attackTimer -= dt;

    // ---- flying: straight to core, ignore walls ----
    if (this.flags.flying) {
      const d = U.dist(this.x, this.y, g.core.x, g.core.y);
      if (d < g.core.r + this.size + 2) { this._attackCore(dt); }
      else { const a = U.angle(this.x, this.y, g.core.x, g.core.y); this.x += Math.cos(a) * speed * dt; this.y += Math.sin(a) * speed * dt; this.face = a; }
      return;
    }

    // ---- core in reach? ----
    if (U.dist(this.x, this.y, g.core.x, g.core.y) < g.core.r + this.size + 2) { this._attackCore(dt); return; }

    // ---- follow flow field; attack blocking building ----
    const guide = map.guideAt(this.x, this.y);
    if (guide.building && guide.building.alive !== false) {
      const b = guide.building;
      if (U.dist(this.x, this.y, b.x, b.y) < this.size + C.tile * 0.5 + 2) { this._attackBuilding(b, dt); return; }
    }
    // small wander to avoid perfect stacking
    const wob = Math.sin((this.wob += dt * 4)) * 0.18;
    const ca = Math.cos(wob), sa = Math.sin(wob);
    const dx = guide.dx * ca - guide.dy * sa, dy = guide.dx * sa + guide.dy * ca;
    this.x += dx * speed * dt; this.y += dy * speed * dt;
    if (speed > 1) this.face = Math.atan2(dy, dx);
  };

  Zombie.prototype._attackCore = function (dt) {
    if (this.stunTimer > 0) return;
    if (this.attackTimer <= 0) {
      this.attackTimer = 1 / Math.max(0.1, this.attackRate);
      ZBD.game.core.takeDamage(this.damage);
      ZBD.systems.particles.hit(this.x, this.y, '#ff5470');
    }
  };
  Zombie.prototype._attackBuilding = function (b, dt) {
    if (this.stunTimer > 0) return;
    if (this.attackTimer <= 0) {
      this.attackTimer = 1 / Math.max(0.1, this.attackRate);
      const dead = b.takeDamage(this.damage);
      ZBD.systems.particles.hit((this.x + b.x) / 2, (this.y + b.y) / 2, '#ffce54');
      if (dead) ZBD.game.removeBuilding(b);
    }
  };

  /* ------------------------------------------ per-archetype draw helpers -- */

  // Core humanoid: body + arms + head + eyes. Returns head position {hx,hy}.
  function _hum(ctx, x, y, r, bc, hc, face, wob, as) {
    as = as === undefined ? 1 : as;
    const cos = Math.cos(face), sin = Math.sin(face);
    const perp = face + Math.PI * 0.5, pc = Math.cos(perp), ps = Math.sin(perp);
    const breathe = 1 + Math.sin(wob) * 0.07;
    // Arms
    ctx.fillStyle = hc;
    ctx.beginPath(); ctx.ellipse(x - pc * r * 0.72, y - ps * r * 0.72, r * 0.13 * as, r * 0.33 * as * breathe, perp, 0, U.TWO_PI); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x + pc * r * 0.72, y + ps * r * 0.72, r * 0.13 * as, r * 0.33 * as * breathe, perp, 0, U.TWO_PI); ctx.fill();
    // Torso
    ctx.fillStyle = bc;
    ctx.beginPath(); ctx.ellipse(x, y, r * 0.54 * breathe, r * 0.7 * breathe, face, 0, U.TWO_PI); ctx.fill();
    // Head
    const hx = x + cos * r * 0.65, hy = y + sin * r * 0.65;
    ctx.fillStyle = hc; ctx.beginPath(); ctx.arc(hx, hy, r * 0.42, 0, U.TWO_PI); ctx.fill();
    // Eyes
    const epx = -sin * r * 0.14, epy = cos * r * 0.14;
    ctx.fillStyle = '#ff2222';
    ctx.beginPath(); ctx.arc(hx + cos * r * 0.2 + epx, hy + sin * r * 0.2 + epy, r * 0.1, 0, U.TWO_PI); ctx.fill();
    ctx.beginPath(); ctx.arc(hx + cos * r * 0.2 - epx, hy + sin * r * 0.2 - epy, r * 0.1, 0, U.TWO_PI); ctx.fill();
    return { hx, hy };
  }

  const _ZD = {};

  _ZD.basic = function (ctx, x, y, r, d, z) {
    _hum(ctx, x, y, r, d.color, d.color2, z.face, z.wob);
    // Torn clothing strip
    const perp = z.face + Math.PI * 0.5;
    ctx.fillStyle = 'rgba(20,12,5,0.45)';
    ctx.beginPath(); ctx.ellipse(x - Math.cos(perp) * r * 0.3, y - Math.sin(perp) * r * 0.3, r * 0.1, r * 0.48, z.face, 0, U.TWO_PI); ctx.fill();
  };

  _ZD.fast = function (ctx, x, y, r, d, z) {
    const cos = Math.cos(z.face), sin = Math.sin(z.face);
    // Speed trail
    for (let i = 1; i <= 3; i++) {
      ctx.fillStyle = U.rgba(d.color, (4 - i) * 0.07);
      ctx.beginPath(); ctx.ellipse(x - cos * r * i * 0.65, y - sin * r * i * 0.65, r * 0.38, r * 0.24, z.face, 0, U.TWO_PI); ctx.fill();
    }
    // Lean body
    const perp = z.face + Math.PI * 0.5, pc = Math.cos(perp), ps = Math.sin(perp), breathe = 1 + Math.sin(z.wob) * 0.09;
    ctx.fillStyle = d.color2;
    ctx.beginPath(); ctx.ellipse(x - pc * r * 0.52, y - ps * r * 0.52, r * 0.11, r * 0.28, perp, 0, U.TWO_PI); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x + pc * r * 0.52, y + ps * r * 0.52, r * 0.11, r * 0.28, perp, 0, U.TWO_PI); ctx.fill();
    ctx.fillStyle = d.color;
    ctx.beginPath(); ctx.ellipse(x, y, r * 0.38 * breathe, r * 0.58, z.face, 0, U.TWO_PI); ctx.fill();
    const hx = x + cos * r * 0.78, hy = y + sin * r * 0.78;
    ctx.fillStyle = d.color2; ctx.beginPath(); ctx.arc(hx, hy, r * 0.3, 0, U.TWO_PI); ctx.fill();
    ctx.fillStyle = '#ff5500';
    ctx.beginPath(); ctx.arc(hx + cos * r * 0.14 + (-sin) * r * 0.1, hy + sin * r * 0.14 + cos * r * 0.1, r * 0.09, 0, U.TWO_PI); ctx.fill();
    ctx.beginPath(); ctx.arc(hx + cos * r * 0.14 - (-sin) * r * 0.1, hy + sin * r * 0.14 - cos * r * 0.1, r * 0.09, 0, U.TWO_PI); ctx.fill();
  };

  _ZD.tank = function (ctx, x, y, r, d, z) {
    const breathe = 1 + Math.sin(z.wob) * 0.04;
    ctx.fillStyle = d.color2; ctx.beginPath(); ctx.ellipse(x, y, r * 0.92 * breathe, r * 0.88 * breathe, 0, 0, U.TWO_PI); ctx.fill();
    ctx.fillStyle = d.color; ctx.beginPath(); ctx.ellipse(x, y, r * 0.76 * breathe, r * 0.72 * breathe, 0, 0, U.TWO_PI); ctx.fill();
    const cos = Math.cos(z.face), sin = Math.sin(z.face);
    const hx = x + cos * r * 0.7, hy = y + sin * r * 0.7;
    ctx.fillStyle = d.color2; ctx.beginPath(); ctx.arc(hx, hy, r * 0.32, 0, U.TWO_PI); ctx.fill();
    ctx.fillStyle = '#ff0000';
    ctx.beginPath(); ctx.arc(hx + cos * r * 0.12 + (-sin) * r * 0.1, hy + sin * r * 0.12 + cos * r * 0.1, r * 0.1, 0, U.TWO_PI); ctx.fill();
    ctx.beginPath(); ctx.arc(hx + cos * r * 0.12 - (-sin) * r * 0.1, hy + sin * r * 0.12 - cos * r * 0.1, r * 0.1, 0, U.TWO_PI); ctx.fill();
  };

  _ZD.exploder = function (ctx, x, y, r, d, z) {
    const pulse = 1 + Math.sin(z.wob * 2.2) * 0.09;
    ctx.fillStyle = d.color; ctx.beginPath(); ctx.ellipse(x, y, r * 0.88 * pulse, r * 0.92 * pulse, 0, 0, U.TWO_PI); ctx.fill();
    const t = performance.now() / 550;
    ctx.strokeStyle = U.rgba('#ffe050', 0.45 + Math.sin(t) * 0.25); ctx.lineWidth = 1.5;
    for (let i = 0; i < 5; i++) { const a = (i / 5) * U.TWO_PI; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * r * 0.7, y + Math.sin(a) * r * 0.7); ctx.stroke(); }
    ctx.fillStyle = U.rgba('#ffe050', 0.6 + Math.sin(t * 1.4) * 0.28);
    for (let i = 0; i < 4; i++) { const a = (i / 4) * U.TWO_PI + t * 0.35; ctx.beginPath(); ctx.arc(x + Math.cos(a) * r * 0.52, y + Math.sin(a) * r * 0.52, r * 0.17, 0, U.TWO_PI); ctx.fill(); }
    const hx = x + Math.cos(z.face) * r * 0.65, hy = y + Math.sin(z.face) * r * 0.65;
    ctx.fillStyle = d.color2; ctx.beginPath(); ctx.arc(hx, hy, r * 0.32, 0, U.TWO_PI); ctx.fill();
    ctx.fillStyle = '#ff4400'; ctx.beginPath(); ctx.arc(hx, hy, r * 0.14, 0, U.TWO_PI); ctx.fill();
  };

  _ZD.toxic = function (ctx, x, y, r, d, z) {
    _hum(ctx, x, y, r, d.color, d.color2, z.face, z.wob);
    ctx.globalAlpha = 0.28; ctx.fillStyle = '#50ff20';
    ctx.beginPath(); ctx.ellipse(x, y, r * 1.12, r * 1.12, 0, 0, U.TWO_PI); ctx.fill(); ctx.globalAlpha = 1;
    // Drip streams
    const t = performance.now() / 420;
    for (let i = 0; i < 3; i++) {
      const da = (i / 3) * U.TWO_PI + 0.8;
      const dy = (t * r * 0.35 + i * r * 0.55) % (r * 1.6);
      ctx.fillStyle = U.rgba(d.color, 0.55 - dy / (r * 1.6) * 0.45);
      ctx.beginPath(); ctx.arc(x + Math.cos(da) * r * 0.42, y + r * 0.28 + dy, r * 0.14 * (1 - dy / (r * 1.6) * 0.5), 0, U.TWO_PI); ctx.fill();
    }
  };

  _ZD.runner = function (ctx, x, y, r, d, z) {
    _ZD.fast(ctx, x, y, r * 0.85, d, z);
    // Elongated leg hint behind
    const cos = Math.cos(z.face + Math.PI), sin = Math.sin(z.face + Math.PI);
    ctx.fillStyle = d.color2; ctx.beginPath(); ctx.ellipse(x + cos * r * 0.55, y + sin * r * 0.55, r * 0.12, r * 0.38, z.face, 0, U.TWO_PI); ctx.fill();
  };

  _ZD.armored = function (ctx, x, y, r, d, z) {
    _hum(ctx, x, y, r, d.color, d.color2, z.face, z.wob);
    const cos = Math.cos(z.face), sin = Math.sin(z.face);
    const perp = z.face + Math.PI * 0.5, pc = Math.cos(perp), ps = Math.sin(perp);
    // Chest plate
    ctx.fillStyle = '#8a9aaa'; ctx.beginPath(); ctx.ellipse(x, y, r * 0.48, r * 0.42, z.face, 0, U.TWO_PI); ctx.fill();
    // Shoulder pads
    ctx.beginPath(); ctx.ellipse(x - pc * r * 0.52, y - ps * r * 0.52, r * 0.24, r * 0.18, perp, 0, U.TWO_PI); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x + pc * r * 0.52, y + ps * r * 0.52, r * 0.24, r * 0.18, perp, 0, U.TWO_PI); ctx.fill();
    // Rivets
    ctx.fillStyle = '#5a6a7a';
    for (let i = 0; i < 4; i++) { const a = (i / 4) * U.TWO_PI; ctx.beginPath(); ctx.arc(x + Math.cos(a) * r * 0.3, y + Math.sin(a) * r * 0.3, r * 0.055, 0, U.TWO_PI); ctx.fill(); }
  };

  _ZD.crawler = function (ctx, x, y, r, d, z) {
    const breathe = 1 + Math.sin(z.wob) * 0.06;
    // Wide flat body
    ctx.fillStyle = d.color; ctx.beginPath(); ctx.ellipse(x, y, r * breathe, r * 0.52 * breathe, z.face, 0, U.TWO_PI); ctx.fill();
    ctx.fillStyle = d.color2; ctx.beginPath(); ctx.ellipse(x, y, r * 0.68 * breathe, r * 0.32 * breathe, z.face, 0, U.TWO_PI); ctx.fill();
    // 6 leg stubs
    const perp = z.face + Math.PI * 0.5, pc = Math.cos(perp), ps = Math.sin(perp), cos = Math.cos(z.face), sin = Math.sin(z.face);
    ctx.fillStyle = d.color2;
    for (let i = 0; i < 3; i++) {
      const off = (i - 1) * r * 0.52, legWave = Math.sin(z.wob + i * 2.1) * r * 0.18;
      const bx = x + cos * off, by = y + sin * off;
      ctx.beginPath(); ctx.ellipse(bx - pc * r * 0.78 - pc * legWave, by - ps * r * 0.78 - ps * legWave, r * 0.11, r * 0.28, perp + 0.35, 0, U.TWO_PI); ctx.fill();
      ctx.beginPath(); ctx.ellipse(bx + pc * r * 0.78 + pc * legWave, by + ps * r * 0.78 + ps * legWave, r * 0.11, r * 0.28, perp - 0.35, 0, U.TWO_PI); ctx.fill();
    }
    const hx = x + Math.cos(z.face) * r * 0.92, hy = y + Math.sin(z.face) * r * 0.92;
    ctx.fillStyle = d.color2; ctx.beginPath(); ctx.arc(hx, hy, r * 0.3, 0, U.TWO_PI); ctx.fill();
    ctx.fillStyle = '#ff2020';
    ctx.beginPath(); ctx.arc(hx + Math.cos(z.face) * r * 0.1 + (-Math.sin(z.face)) * r * 0.1, hy + Math.sin(z.face) * r * 0.1 + Math.cos(z.face) * r * 0.1, r * 0.09, 0, U.TWO_PI); ctx.fill();
    ctx.beginPath(); ctx.arc(hx + Math.cos(z.face) * r * 0.1 - (-Math.sin(z.face)) * r * 0.1, hy + Math.sin(z.face) * r * 0.1 - Math.cos(z.face) * r * 0.1, r * 0.09, 0, U.TWO_PI); ctx.fill();
  };

  _ZD.mutant = function (ctx, x, y, r, d, z) {
    const breathe = 1 + Math.sin(z.wob) * 0.08;
    const perp = z.face + Math.PI * 0.5, pc = Math.cos(perp), ps = Math.sin(perp);
    ctx.fillStyle = d.color; ctx.beginPath(); ctx.ellipse(x, y, r * 0.64 * breathe, r * 0.74 * breathe, z.face, 0, U.TWO_PI); ctx.fill();
    // Tumor mass on left side
    const tx = x - pc * r * 0.82, ty = y - ps * r * 0.82;
    ctx.fillStyle = U.mix(d.color, '#880060', 0.45);
    ctx.beginPath(); ctx.ellipse(tx, ty, r * 0.55, r * 0.48, z.face + 0.3, 0, U.TWO_PI); ctx.fill();
    ctx.beginPath(); ctx.ellipse(tx - pc * r * 0.38, ty - ps * r * 0.38, r * 0.3, r * 0.25, z.face, 0, U.TWO_PI); ctx.fill();
    // Extra arm on tumor side
    ctx.fillStyle = d.color2; ctx.beginPath(); ctx.ellipse(tx, ty - ps * r * 0.55, r * 0.12, r * 0.44 * breathe, perp, 0, U.TWO_PI); ctx.fill();
    // Normal arm on right
    ctx.beginPath(); ctx.ellipse(x + pc * r * 0.7, y + ps * r * 0.7, r * 0.12, r * 0.32 * breathe, perp, 0, U.TWO_PI); ctx.fill();
    const hx = x + Math.cos(z.face) * r * 0.68, hy = y + Math.sin(z.face) * r * 0.68;
    ctx.fillStyle = d.color2; ctx.beginPath(); ctx.arc(hx, hy, r * 0.38, 0, U.TWO_PI); ctx.fill();
    ctx.fillStyle = '#ff2020'; ctx.beginPath(); ctx.arc(hx + Math.cos(z.face) * r * 0.15, hy + Math.sin(z.face) * r * 0.15, r * 0.12, 0, U.TWO_PI); ctx.fill();
  };

  _ZD.electric = function (ctx, x, y, r, d, z) {
    ctx.globalAlpha = 0.28; ctx.fillStyle = '#4080ff';
    ctx.beginPath(); ctx.ellipse(x, y, r * 1.1, r * 1.1, 0, 0, U.TWO_PI); ctx.fill(); ctx.globalAlpha = 1;
    _hum(ctx, x, y, r, d.color, d.color2, z.face, z.wob);
    // Lightning arcs
    const t = performance.now() * 0.0028;
    ctx.strokeStyle = U.rgba('#9fe6ff', 0.75); ctx.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) {
      const a = ((t + i * 1.57) % U.TWO_PI);
      const len = r * (0.92 + Math.random() * 0.35);
      ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * r * 0.48, y + Math.sin(a) * r * 0.48);
      ctx.lineTo(x + Math.cos(a) * len * 0.65 + (Math.random() - 0.5) * r * 0.38, y + Math.sin(a) * len * 0.65 + (Math.random() - 0.5) * r * 0.38);
      ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); ctx.stroke();
    }
  };

  _ZD.invisible = function (ctx, x, y, r, d, z) {
    // Same shape as basic — alpha handled in main draw
    _ZD.basic(ctx, x, y, r, d, z);
    // Subtle distortion rings
    ctx.strokeStyle = 'rgba(180,220,255,0.25)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(x, y, r * 1.05, 0, U.TWO_PI); ctx.stroke();
  };

  _ZD.regen = function (ctx, x, y, r, d, z) {
    const t = performance.now() / 750;
    ctx.globalAlpha = 0.3 + Math.sin(t) * 0.12; ctx.fillStyle = '#50ff70';
    ctx.beginPath(); ctx.ellipse(x, y, r * 1.18, r * 1.18, 0, 0, U.TWO_PI); ctx.fill(); ctx.globalAlpha = 1;
    _hum(ctx, x, y, r, d.color, d.color2, z.face, z.wob);
    if (z.hp < z.maxHp) {
      ctx.fillStyle = '#80ff50'; ctx.globalAlpha = 0.8;
      ctx.fillRect(x - r * 0.06, y - r * 0.32, r * 0.12, r * 0.64);
      ctx.fillRect(x - r * 0.32, y - r * 0.06, r * 0.64, r * 0.12);
      ctx.globalAlpha = 1;
    }
  };

  _ZD.flying = function (ctx, x, y, r, d, z) {
    const t = performance.now() / 140;
    const wFlap = Math.sin(t + z.wob) * r * 0.42;
    const perp = z.face + Math.PI * 0.5, pc = Math.cos(perp), ps = Math.sin(perp);
    // Wings
    ctx.fillStyle = U.rgba(d.color2, 0.78);
    ctx.beginPath(); ctx.ellipse(x - pc * r - pc * Math.abs(wFlap) * 0.25, y - ps * r - ps * Math.abs(wFlap) * 0.25, r * 0.88, r * 0.28 + Math.abs(wFlap) * 0.12, perp + wFlap * 0.016, 0, U.TWO_PI); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x + pc * r + pc * Math.abs(wFlap) * 0.25, y + ps * r + ps * Math.abs(wFlap) * 0.25, r * 0.88, r * 0.28 + Math.abs(wFlap) * 0.12, perp - wFlap * 0.016, 0, U.TWO_PI); ctx.fill();
    // Wing veins
    ctx.strokeStyle = U.rgba(d.color, 0.5); ctx.lineWidth = 0.8;
    for (let i = 0; i < 3; i++) {
      const va = perp + (i - 1) * 0.35;
      ctx.beginPath(); ctx.moveTo(x - pc * r * 0.3, y - ps * r * 0.3); ctx.lineTo(x - pc * r * 0.9, y - ps * r * 0.9); ctx.stroke();
    }
    _hum(ctx, x, y, r * 0.72, d.color, d.color2, z.face, z.wob, 0.55);
  };

  _ZD.minion = function (ctx, x, y, r, d, z) {
    _hum(ctx, x, y, r, d.color, d.color2, z.face, z.wob, 0.65);
  };

  _ZD.ancient = function (ctx, x, y, r, d, z) {
    const breathe = 1 + Math.sin(z.wob) * 0.05;
    // Bone armor outer shell
    ctx.fillStyle = '#7a7265'; ctx.globalAlpha = 0.85;
    ctx.beginPath(); ctx.ellipse(x, y, r * breathe, r * 1.06 * breathe, 0, 0, U.TWO_PI); ctx.fill(); ctx.globalAlpha = 1;
    // Inner body
    ctx.fillStyle = d.color; ctx.beginPath(); ctx.ellipse(x, y, r * 0.74 * breathe, r * 0.8 * breathe, 0, 0, U.TWO_PI); ctx.fill();
    // Bone crown spikes (7)
    ctx.fillStyle = '#a89880';
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * U.TWO_PI, sx = x + Math.cos(a) * r * 0.9, sy = y + Math.sin(a) * r * 0.9;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + Math.cos(a) * r * 0.3, sy + Math.sin(a) * r * 0.3);
      ctx.lineTo(sx - Math.sin(a) * r * 0.08, sy + Math.cos(a) * r * 0.08); ctx.closePath(); ctx.fill();
    }
    // Head
    const hx = x + Math.cos(z.face) * r * 0.55, hy = y + Math.sin(z.face) * r * 0.55;
    ctx.fillStyle = d.color2; ctx.beginPath(); ctx.arc(hx, hy, r * 0.4, 0, U.TWO_PI); ctx.fill();
    // Amber ancient eyes with glow
    ctx.fillStyle = '#ff9020';
    const epx = -Math.sin(z.face) * r * 0.14, epy = Math.cos(z.face) * r * 0.14;
    ctx.beginPath(); ctx.arc(hx + Math.cos(z.face) * r * 0.18 + epx, hy + Math.sin(z.face) * r * 0.18 + epy, r * 0.12, 0, U.TWO_PI); ctx.fill();
    ctx.beginPath(); ctx.arc(hx + Math.cos(z.face) * r * 0.18 - epx, hy + Math.sin(z.face) * r * 0.18 - epy, r * 0.12, 0, U.TWO_PI); ctx.fill();
    ctx.globalAlpha = 0.4; ctx.fillStyle = '#ff9020';
    ctx.beginPath(); ctx.arc(hx + Math.cos(z.face) * r * 0.18, hy + Math.sin(z.face) * r * 0.18, r * 0.28, 0, U.TWO_PI); ctx.fill(); ctx.globalAlpha = 1;
  };

  /* ------------------------------------------------------------- draw ----- */
  Zombie.prototype.draw = function (ctx) {
    if (!this.alive) return;
    const x = this.x, y = this.y, r = this.size, d = this.def, fl = this.flags;
    const alpha = (fl.invisible && !this.detected) ? 0.22 : 1;
    const lift = fl.flying ? (Math.sin(performance.now() / 190 + this.wob) * 3.5 + 6) : 0;
    const cy = y - lift;

    ctx.save();
    ctx.globalAlpha = alpha;

    // Shadow
    ctx.globalAlpha = alpha * 0.42; ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.ellipse(x, y + r * 0.55, r * 0.88, r * 0.34, 0, 0, U.TWO_PI); ctx.fill();
    ctx.globalAlpha = alpha;

    // Per-type draw at lifted cy position
    const fn = _ZD[d.id] || _ZD.basic;
    fn(ctx, x, cy, r, d, this);

    // Status overlays
    if (this.burnTimer > 0) {
      ctx.globalAlpha = alpha * 0.38; ctx.fillStyle = '#ff6820';
      ctx.beginPath(); ctx.ellipse(x, cy, r * 1.1, r * 1.15, 0, 0, U.TWO_PI); ctx.fill(); ctx.globalAlpha = alpha;
    }
    if (this.slowFactor > 0 && this.slowTimer > 0) {
      ctx.globalAlpha = alpha * 0.42; ctx.fillStyle = '#60d0ff';
      ctx.beginPath(); ctx.ellipse(x, cy, r * 1.08, r * 1.12, 0, 0, U.TWO_PI); ctx.fill(); ctx.globalAlpha = alpha;
    }
    if (this.poisonStacks > 0) {
      ctx.globalAlpha = alpha * 0.28; ctx.fillStyle = '#80dd20';
      ctx.beginPath(); ctx.ellipse(x, cy, r * 1.06, r * 1.1, 0, 0, U.TWO_PI); ctx.fill(); ctx.globalAlpha = alpha;
    }
    if (this.stunTimer > 0) {
      ctx.globalAlpha = alpha * 0.45; ctx.fillStyle = '#ffe040';
      ctx.beginPath(); ctx.arc(x, cy, r * 1.05, 0, U.TWO_PI); ctx.fill(); ctx.globalAlpha = alpha;
      const st = performance.now() / 380;
      ctx.fillStyle = '#fff';
      for (let i = 0; i < 3; i++) { const sa = st + (i / 3) * U.TWO_PI; ctx.globalAlpha = alpha * 0.9; ctx.beginPath(); ctx.arc(x + Math.cos(sa) * r * 1.22, cy - Math.abs(Math.sin(sa)) * r * 0.5 - r * 0.25, r * 0.1, 0, U.TWO_PI); ctx.fill(); }
      ctx.globalAlpha = alpha;
    }
    if (this.hitFlash > 0) {
      ctx.globalAlpha = alpha * this.hitFlash * 0.72; ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.ellipse(x, cy, r * 1.04, r * 1.08, 0, 0, U.TWO_PI); ctx.fill(); ctx.globalAlpha = alpha;
    }

    // Health bar
    if (this.hp < this.maxHp) {
      const frac = this.hp / this.maxHp, bw = r * 2.6, bx = x - bw / 2, by = cy - r * 1.55 - 4;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(bx - 1, by - 1, bw + 2, 5);
      ctx.fillStyle = U.hpColor(frac); ctx.fillRect(bx, by, bw * frac, 3);
    }
    ctx.restore();
  };

  ZBD.Zombie = Zombie;
})();
