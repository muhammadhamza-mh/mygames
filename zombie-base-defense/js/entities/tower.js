/* ============================================================================
 * Zombie Base Defense — entities/tower.js
 * The Tower entity: level-scaled stats (with global-modifier hooks for
 * research/skills/prestige), targeting, fire cadence (incl. minigun spin-up and
 * laser ramp), turret aiming and tiered procedural visuals. Actual damage /
 * projectiles are produced by systems/combat.js via combat.fire(tower,target).
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD, U = ZBD.utils, C = ZBD.config;

  const TARGET_MODES = ['first', 'last', 'closest', 'strongest', 'weakest'];

  function Tower(tx, ty, defId) {
    this.kind = 'tower';
    this.def = ZBD.data.towerById[defId];
    this.tx = tx; this.ty = ty;
    const c = ZBD.game.map.tileCenter(tx, ty);
    this.x = c.x; this.y = c.y;
    this.level = 1;
    this.targeting = this.def.targeting || 'first';
    this.cool = 0; this.angle = -Math.PI / 2; this.target = null; this.lastTarget = null;
    this.spin = 1; this.ramp = 1; this.charge = 0; this.firedFlash = 0; this.hitFlash = 0; this.alive = true;
    this.invested = this.def.cost.coins | 0; this.investedSteel = this.def.cost.steel | 0;
    this.kills = 0; this.damageDealt = 0;
    this.recompute();
    this.maxHp = this.hpFor(this.level); this.hp = this.maxHp;
  }
  Tower.MODES = TARGET_MODES;

  // Towers are destructible structures — zombies that path into them attack them.
  Tower.prototype.hpFor = function (level) { return Math.round(280 + (level - 1) * 170); };
  Tower.prototype.takeDamage = function (d) { this.hp -= d; this.hitFlash = 1; if (this.hp <= 0) { this.hp = 0; this.alive = false; return true; } return false; };

  Tower.prototype.maxLevel = function () { return 5; };
  Tower.prototype.canUpgrade = function () { return this.level < 5; };

  // Re-derive runtime stats from base * growth^(level-1) * global modifiers.
  Tower.prototype.recompute = function () {
    const d = this.def, L = this.level - 1, g = d.growth, m = (ZBD.game && ZBD.game.mods) || ZBD.defaultMods();
    const typeMul = (m.dmgByType && m.dmgByType[d.dmgType]) || 1;
    const catMul = (m.dmgByCat && m.dmgByCat[d.category]) || 1;
    this.damage = d.damage * Math.pow(g.damage, L) * m.towerDamage * typeMul * catMul;
    this.range = d.range * Math.pow(g.range, L) * m.towerRange;
    this.fireRate = d.fireRate * Math.pow(g.fireRate, L) * m.towerFireRate;
    this.projSpeed = d.projSpeed || 0;
    this.splash = (d.splash || 0) * (m.splash || 1);
    this.minRange = d.minRange || 0;
    this.chain = d.chainByLevel ? d.chainByLevel[L] : (d.chain || 0);
    this.multi = d.multiByLevel ? d.multiByLevel[L] : (d.multi || 1);
    this.crit = (d.crit || 0) + (this.level >= 2 && d.id === 'sniper' ? 0.1 : 0);
    this.critMul = d.critMul || 2;
    // special effect payloads scale a touch with level
    const lvBoost = 1 + L * 0.12;
    if (d.slow) this.slow = { factor: Math.min(0.85, d.slow.factor + L * 0.04), dur: d.slow.dur + L * 0.15 };
    if (d.burn) this.burn = { dps: d.burn.dps * lvBoost, dur: d.burn.dur + L * 0.2 };
    if (d.poison) this.poison = { dps: d.poison.dps * lvBoost, dur: d.poison.dur + L * 0.2, maxStacks: d.poison.maxStacks + (this.level >= 3 ? 2 : 0) };
    if (d.armorShred) this.armorShred = { amount: d.armorShred.amount + L, dur: d.armorShred.dur };
    if (d.radiation) this.radiation = { dps: d.radiation.dps * lvBoost, dur: d.radiation.dur, r: d.radiation.r };
    this.ramping = d.ramp; this.spinning = d.spinUp;
  };

  Tower.prototype.upgradeCost = function () {
    const base = this.def.cost, L = this.level;
    return { coins: Math.round(base.coins * (0.55 + 0.62 * L)), steel: Math.round((base.steel || 0) * (0.5 + 0.6 * L)) };
  };
  Tower.prototype.applyUpgrade = function () {
    if (!this.canUpgrade()) return false;
    const cost = this.upgradeCost();
    this.invested += cost.coins; this.investedSteel += cost.steel;
    this.level++; this.recompute(); this.firedFlash = 1; return true;
  };
  Tower.prototype.cycleTargeting = function () {
    const i = TARGET_MODES.indexOf(this.targeting);
    this.targeting = TARGET_MODES[(i + 1) % TARGET_MODES.length];
  };

  /* ----------------------------------------------------------- update ----- */
  Tower.prototype.update = function (dt) {
    const combat = ZBD.systems.combat;
    if (this.firedFlash > 0) this.firedFlash = Math.max(0, this.firedFlash - dt * 6);
    if (this.empTimer > 0) { this.empTimer -= dt; return; } // disabled by boss EMP

    const target = combat.acquire(this);
    this.target = target;

    // spin-up / ramp bookkeeping
    if (this.spinning) {
      if (target) this.spin = Math.min(this.spinning.max, this.spin + this.spinning.perSec * dt);
      else this.spin = Math.max(1, this.spin - this.spinning.perSec * 1.6 * dt);
    }
    if (this.ramping) {
      if (target && target === this.lastTarget) this.ramp = Math.min(this.ramping.max, this.ramp + this.ramping.perSec * dt);
      else this.ramp = 1;
    }

    if (target) {
      const a = U.angle(this.x, this.y, target.x, target.y);
      this.angle = U.angleApproach(this.angle, a, dt * 14);
    }

    const effRate = this.fireRate * (this.spinning ? this.spin : 1);
    this.cool -= dt;
    if (target && this.cool <= 0) {
      // aim must be roughly on target for slow turrets to fire
      combat.fire(this, target);
      this.firedFlash = 1;
      this.cool += 1 / Math.max(0.05, effRate);
      if (this.cool < 0) this.cool = 0; // avoid runaway with huge rates
      this.lastTarget = target;
    } else if (!target) {
      if (this.cool < 0) this.cool = 0;
      this.lastTarget = null;
    }
  };

  /* ------------------------------------------------------------- draw ----- */
  Tower.prototype.draw = function (ctx) {
    const x = this.x, y = this.y, s = C.tile, d = this.def, lv = this.level;
    ctx.save();

    // Drop shadow
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath(); ctx.ellipse(x + 3, y + 5, s * 0.44, s * 0.18, 0, 0, U.TWO_PI); ctx.fill();

    // Unique static base
    this._base(ctx, x, y, s, d, lv);

    // Level pips
    for (let i = 0; i < lv; i++) { ctx.fillStyle = d.glow; ctx.fillRect(x - s * 0.36 + i * 4.5, y + s * 0.32, 3.5, 3.5); }

    // Hit flash
    if (this.hitFlash > 0) {
      ctx.globalAlpha = this.hitFlash * 0.55; ctx.fillStyle = '#ff4060';
      ctx.beginPath(); ctx.arc(x, y, s * 0.44, 0, U.TWO_PI); ctx.fill(); ctx.globalAlpha = 1;
    }

    // Rotating turret
    ctx.save(); ctx.translate(x, y); ctx.rotate(this.angle);
    this._turret(ctx, s, d, lv);
    if (this.firedFlash > 0) { ctx.globalAlpha = this.firedFlash; this._flash(ctx, s, d, lv); ctx.globalAlpha = 1; }
    ctx.restore();

    // HP bar (only when damaged)
    if (this.hp < this.maxHp) {
      const frac = this.hp / this.maxHp, bw = s * 0.88, bx = x - bw / 2, by = y - s * 0.52;
      ctx.fillStyle = 'rgba(0,0,0,0.8)'; ctx.fillRect(bx - 1, by - 1, bw + 2, 6);
      ctx.fillStyle = U.hpColor(frac); ctx.fillRect(bx, by, bw * frac, 4);
    }
    ctx.restore();
  };

  Tower.prototype._base = function (ctx, x, y, s, d, lv) {
    const id = d.id, gl = d.glow, r = s * 0.42;
    const gr = ctx.createLinearGradient(x, y - r, x, y + r);

    if (id === 'machinegun') {
      gr.addColorStop(0, '#3a424e'); gr.addColorStop(1, '#1e2630');
      ctx.fillStyle = gr; this._oct(ctx, x, y, r); ctx.fill();
      for (let i = 0; i < 7; i++) { const a = (i / 7) * U.TWO_PI; ctx.fillStyle = '#5a5030'; ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * r * 0.74, y + Math.sin(a) * r * 0.74, r * 0.17, r * 0.12, a, 0, U.TWO_PI); ctx.fill(); }
      ctx.strokeStyle = U.rgba(gl, 0.35); ctx.lineWidth = 1.5; this._oct(ctx, x, y, r); ctx.stroke();

    } else if (id === 'sniper') {
      gr.addColorStop(0, '#2e3b4a'); gr.addColorStop(1, '#1a2532');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, r, 0, U.TWO_PI); ctx.fill();
      ctx.fillStyle = '#232c38'; ctx.beginPath(); ctx.arc(x, y, r * 0.7, 0, U.TWO_PI); ctx.fill();
      ctx.fillStyle = '#2e3b4a';
      for (let i = 0; i < 8; i++) { const a = (i / 8) * U.TWO_PI, cx = x + Math.cos(a) * r * 0.85, cy = y + Math.sin(a) * r * 0.85; ctx.fillRect(cx - 4, cy - 4, 8, 8); }
      ctx.strokeStyle = U.rgba(gl, 0.28); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, r * 0.7, 0, U.TWO_PI); ctx.stroke();

    } else if (id === 'flamethrower') {
      gr.addColorStop(0, '#3a2018'); gr.addColorStop(1, '#1e1008');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, r, 0, U.TWO_PI); ctx.fill();
      ctx.save(); ctx.beginPath(); ctx.arc(x, y, r * 0.88, 0, U.TWO_PI); ctx.clip();
      for (let i = -4; i <= 4; i++) { ctx.fillStyle = i % 2 === 0 ? 'rgba(255,190,30,0.2)' : 'transparent'; ctx.fillRect(x - r + (i + 4) * r * 0.22, y - r, r * 0.22, r * 2); }
      ctx.restore();
      [[-r * 0.37, '#4a3020'], [r * 0.37, '#3a2015']].forEach(([tx, c]) => {
        ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(x + tx, y, r * 0.21, r * 0.44, 0, 0, U.TWO_PI); ctx.fill();
        ctx.strokeStyle = '#e05020'; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(x + tx, y, r * 0.21, r * 0.44, 0, 0, U.TWO_PI); ctx.stroke();
      });
      ctx.strokeStyle = U.rgba(gl, 0.4); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, r, 0, U.TWO_PI); ctx.stroke();

    } else if (id === 'rocket') {
      gr.addColorStop(0, '#4a4230'); gr.addColorStop(1, '#2a2418');
      ctx.fillStyle = gr; this._oct(ctx, x, y, r); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      for (let i = 0; i < 4; i++) { const a = (i / 4) * U.TWO_PI + Math.PI / 4; ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5, r * 0.18, r * 0.08, a, 0, U.TWO_PI); ctx.fill(); }
      ctx.strokeStyle = U.rgba(gl, 0.3); ctx.lineWidth = 1.5; this._oct(ctx, x, y, r); ctx.stroke();

    } else if (id === 'tesla') {
      gr.addColorStop(0, '#2a3248'); gr.addColorStop(1, '#16202e');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, r, 0, U.TWO_PI); ctx.fill();
      [0.88, 0.68, 0.45].forEach((ri, i) => { ctx.fillStyle = i % 2 === 0 ? '#c8d0e0' : '#3a4050'; ctx.beginPath(); ctx.arc(x, y, r * ri, 0, U.TWO_PI); ctx.fill(); });
      ctx.fillStyle = '#1a2030'; ctx.beginPath(); ctx.arc(x, y, r * 0.28, 0, U.TWO_PI); ctx.fill();
      ctx.strokeStyle = U.rgba(gl, 0.6); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, r * 0.28, 0, U.TWO_PI); ctx.stroke();

    } else if (id === 'freeze') {
      gr.addColorStop(0, '#b8e8ff'); gr.addColorStop(1, '#4888b8');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, r, 0, U.TWO_PI); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 1;
      for (let i = 0; i < 6; i++) { const a = (i / 6) * U.TWO_PI; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * r * 0.88, y + Math.sin(a) * r * 0.88); ctx.stroke(); }
      ctx.fillStyle = 'rgba(200,240,255,0.55)';
      for (let i = 0; i < 6; i++) { const a = (i / 6) * U.TWO_PI, sx = x + Math.cos(a) * r * 0.9, sy = y + Math.sin(a) * r * 0.9; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + Math.cos(a) * r * 0.22, sy + Math.sin(a) * r * 0.22); ctx.lineTo(sx - Math.sin(a) * r * 0.08, sy + Math.cos(a) * r * 0.08); ctx.closePath(); ctx.fill(); }
      ctx.strokeStyle = U.rgba(gl, 0.55); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, r, 0, U.TWO_PI); ctx.stroke();

    } else if (id === 'poison') {
      gr.addColorStop(0, '#2a4818'); gr.addColorStop(1, '#162810');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, r, 0, U.TWO_PI); ctx.fill();
      [0.42, 0.65, 0.88].forEach((ri) => { ctx.strokeStyle = U.rgba(gl, 0.22); ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y, r * ri, 0, U.TWO_PI); ctx.stroke(); });
      const bt = performance.now() / 900;
      for (let i = 0; i < 4; i++) { const ba = (i / 4) * U.TWO_PI + bt * 0.4, bsz = r * (0.1 + Math.abs(Math.sin(bt + i * 1.5)) * 0.08); ctx.fillStyle = U.rgba(gl, 0.3); ctx.beginPath(); ctx.arc(x + Math.cos(ba) * r * 0.52, y + Math.sin(ba) * r * 0.52, bsz, 0, U.TWO_PI); ctx.fill(); }
      ctx.strokeStyle = U.rgba(gl, 0.5); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, r, 0, U.TWO_PI); ctx.stroke();

    } else if (id === 'laser') {
      gr.addColorStop(0, '#2a1a1a'); gr.addColorStop(1, '#120808');
      ctx.fillStyle = gr; this._oct(ctx, x, y, r); ctx.fill();
      ctx.strokeStyle = U.rgba(gl, 0.3); ctx.lineWidth = 0.8;
      for (let i = 0; i < 4; i++) { const a = (i / 4) * U.TWO_PI; ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * r * 0.2, y + Math.sin(a) * r * 0.2); ctx.lineTo(x + Math.cos(a) * r * 0.85, y + Math.sin(a) * r * 0.85); ctx.stroke(); }
      const lg = ctx.createRadialGradient(x, y, 0, x, y, r * 0.32); lg.addColorStop(0, '#fff'); lg.addColorStop(0.4, gl); lg.addColorStop(1, 'rgba(255,80,80,0)');
      ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(x, y, r * 0.32, 0, U.TWO_PI); ctx.fill();
      ctx.strokeStyle = U.rgba(gl, 0.5); ctx.lineWidth = 1.5; this._oct(ctx, x, y, r); ctx.stroke();

    } else if (id === 'minigun') {
      gr.addColorStop(0, '#363e4a'); gr.addColorStop(1, '#1e2530');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, r, 0, U.TWO_PI); ctx.fill();
      ctx.strokeStyle = '#4a5460'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(x, y, r * 0.58, 0, U.TWO_PI); ctx.stroke();
      ctx.strokeStyle = '#2a3040'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, r * 0.35, 0, U.TWO_PI); ctx.stroke();
      ctx.strokeStyle = U.rgba(gl, 0.35); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, r, 0, U.TWO_PI); ctx.stroke();

    } else if (id === 'mortar') {
      gr.addColorStop(0, '#4a4a38'); gr.addColorStop(1, '#2a2a20');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, r, 0, U.TWO_PI); ctx.fill();
      ctx.strokeStyle = '#5a5a40'; ctx.lineWidth = 3;
      for (let i = 0; i < 3; i++) { const a = (i / 3) * U.TWO_PI; ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * r * 0.28, y + Math.sin(a) * r * 0.28); ctx.lineTo(x + Math.cos(a) * r * 0.92, y + Math.sin(a) * r * 0.92); ctx.stroke(); }
      ctx.strokeStyle = U.rgba(gl, 0.3); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, r, 0, U.TWO_PI); ctx.stroke();

    } else if (id === 'acid') {
      gr.addColorStop(0, '#3a3820'); gr.addColorStop(1, '#1e1e10');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, r, 0, U.TWO_PI); ctx.fill();
      ctx.fillStyle = 'rgba(180,90,20,0.35)';
      for (let i = 0; i < 4; i++) { const a = (i / 4) * U.TWO_PI + 0.4; ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, r * 0.12, r * 0.22, a + 0.8, 0, U.TWO_PI); ctx.fill(); }
      ctx.fillStyle = U.rgba(gl, 0.3);
      for (let i = 0; i < 3; i++) { const a = (i / 3) * U.TWO_PI; ctx.beginPath(); ctx.arc(x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6, r * 0.1, 0, U.TWO_PI); ctx.fill(); }
      ctx.strokeStyle = U.rgba(gl, 0.5); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, r, 0, U.TWO_PI); ctx.stroke();

    } else if (id === 'plasma') {
      gr.addColorStop(0, '#3a1a5a'); gr.addColorStop(1, '#1a0830');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, r, 0, U.TWO_PI); ctx.fill();
      const pt = performance.now() / 1300;
      for (let i = 0; i < 3; i++) { ctx.strokeStyle = U.rgba(gl, 0.25 + i * 0.08); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(x, y, r * (0.52 + i * 0.11), r * 0.22, pt + (i / 3) * Math.PI, 0, U.TWO_PI); ctx.stroke(); }
      const pcg = ctx.createRadialGradient(x, y, 0, x, y, r * 0.38); pcg.addColorStop(0, '#fff'); pcg.addColorStop(0.5, gl); pcg.addColorStop(1, 'rgba(180,80,255,0)');
      ctx.fillStyle = pcg; ctx.beginPath(); ctx.arc(x, y, r * 0.38, 0, U.TWO_PI); ctx.fill();
      ctx.strokeStyle = U.rgba(gl, 0.55); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, r, 0, U.TWO_PI); ctx.stroke();

    } else if (id === 'railgun') {
      gr.addColorStop(0, '#1a2a3a'); gr.addColorStop(1, '#0e1820');
      ctx.fillStyle = gr; this._oct(ctx, x, y, r); ctx.fill();
      ctx.setLineDash([4, 4]);
      for (let i = 0; i < 3; i++) { ctx.strokeStyle = U.rgba(gl, 0.38 - i * 0.08); ctx.lineWidth = 2 - i * 0.4; ctx.beginPath(); ctx.arc(x, y, r * (0.5 + i * 0.15), 0, U.TWO_PI); ctx.stroke(); }
      ctx.setLineDash([]);
      ctx.strokeStyle = U.rgba(gl, 0.5); ctx.lineWidth = 1.5; this._oct(ctx, x, y, r); ctx.stroke();

    } else if (id === 'nuclear') {
      gr.addColorStop(0, '#3a3010'); gr.addColorStop(1, '#1e1808');
      ctx.fillStyle = gr; this._oct(ctx, x, y, r); ctx.fill();
      ctx.save(); ctx.beginPath(); ctx.arc(x, y, r * 0.96, 0, U.TWO_PI); ctx.clip();
      for (let i = -4; i <= 4; i++) { ctx.fillStyle = i % 2 === 0 ? 'rgba(255,200,0,0.18)' : 'transparent'; ctx.fillRect(x - r + (i + 4) * r * 0.22, y - r, r * 0.22, r * 2); }
      ctx.restore();
      const nt = performance.now() / 3200;
      ctx.strokeStyle = U.rgba(gl, 0.5); ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) { const a1 = (i / 3) * U.TWO_PI + nt, a2 = a1 + Math.PI * 0.48; ctx.beginPath(); ctx.moveTo(x + Math.cos(a1) * r * 0.18, y + Math.sin(a1) * r * 0.18); ctx.arc(x, y, r * 0.18, a1, a2); ctx.arc(x, y, r * 0.42, a2, a1, true); ctx.closePath(); ctx.stroke(); }
      ctx.strokeStyle = U.rgba(gl, 0.5); ctx.lineWidth = 2; this._oct(ctx, x, y, r); ctx.stroke();

    } else if (id === 'quantum') {
      const qt = performance.now() / 2200;
      for (let qi = 0; qi < 3; qi++) { const qa = qt + (qi / 3) * U.TWO_PI, qo = r * 0.08; ctx.globalAlpha = 0.28 + qi * 0.12; ctx.fillStyle = ['#c8a0ff', '#a0c8ff', '#ffc8ff'][qi]; ctx.beginPath(); ctx.arc(x + Math.cos(qa) * qo, y + Math.sin(qa) * qo, r * 0.82, 0, U.TWO_PI); ctx.fill(); }
      ctx.globalAlpha = 1;
      for (let i = 0; i < 4; i++) { ctx.strokeStyle = U.rgba(gl, 0.18 + Math.sin(qt + i) * 0.12); ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y, r * (0.28 + i * 0.17), 0, U.TWO_PI); ctx.stroke(); }
      ctx.strokeStyle = U.rgba(gl, 0.65); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, r, 0, U.TWO_PI); ctx.stroke();

    } else {
      gr.addColorStop(0, '#2a3440'); gr.addColorStop(1, '#161d26');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, r, 0, U.TWO_PI); ctx.fill();
      ctx.strokeStyle = U.rgba(gl, 0.35); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, r, 0, U.TWO_PI); ctx.stroke();
    }
  };

  Tower.prototype._turret = function (ctx, s, d, lv) {
    const id = d.id, gl = d.glow, c1 = d.color, c2 = d.color2;
    const sz = 1 + (lv - 1) * 0.07;
    const bL = s * (0.28 + lv * 0.025) * sz;
    const bW = s * 0.09 * sz;

    // Common turret hub
    ctx.fillStyle = c2; ctx.beginPath(); ctx.arc(0, 0, s * 0.22 * sz, 0, U.TWO_PI); ctx.fill();
    ctx.fillStyle = c1; ctx.beginPath(); ctx.arc(0, 0, s * 0.15 * sz, 0, U.TWO_PI); ctx.fill();

    if (id === 'machinegun') {
      ctx.fillStyle = '#3a424e'; this._round(ctx, -bW * 0.6, -bW * (lv >= 3 ? 1.35 : 0.65), bL * 0.8, bW * (lv >= 3 ? 2.7 : 1.3), 3); ctx.fill();
      ctx.fillStyle = '#2a2f36';
      if (lv >= 3) { ctx.fillRect(0, -bW * 1.15, bL, bW * 0.75); ctx.fillRect(0, bW * 0.4, bL, bW * 0.75); }
      else ctx.fillRect(0, -bW * 0.4, bL, bW * 0.8);
      ctx.fillStyle = gl;
      if (lv >= 3) { ctx.fillRect(bL - 4, -bW * 1.15, 5, bW * 0.75); ctx.fillRect(bL - 4, bW * 0.4, 5, bW * 0.75); }
      else ctx.fillRect(bL - 4, -bW * 0.4, 5, bW * 0.8);

    } else if (id === 'sniper') {
      ctx.fillStyle = '#2a2f36'; ctx.fillRect(0, -bW * 0.28, bL * 1.35, bW * 0.56);
      ctx.fillStyle = '#3a4450'; ctx.beginPath(); ctx.ellipse(bL * 0.55, 0, bW * 0.75, bW * 0.45, 0, 0, U.TWO_PI); ctx.fill();
      ctx.fillStyle = '#1a1f24'; ctx.fillRect(bL * 1.05, -bW * 0.42, bL * 0.3, bW * 0.84);
      ctx.fillStyle = gl; ctx.fillRect(bL * 1.3, -bW * 0.28, 5, bW * 0.56);

    } else if (id === 'flamethrower') {
      ctx.fillStyle = '#3a2010'; this._round(ctx, 0, -bW * 0.65, bL * 0.55, bW * 1.3, 4); ctx.fill();
      ctx.fillStyle = '#503020';
      ctx.beginPath(); ctx.moveTo(bL * 0.55, -bW * 0.95); ctx.lineTo(bL * 0.92, -bW * 1.5); ctx.lineTo(bL * 0.92, bW * 1.5); ctx.lineTo(bL * 0.55, bW * 0.95); ctx.closePath(); ctx.fill();
      ctx.fillStyle = gl; ctx.globalAlpha = 0.4 + Math.sin(performance.now() / 80) * 0.15;
      ctx.beginPath(); ctx.arc(bL * 0.92, 0, bW * 1.55, 0, U.TWO_PI); ctx.fill(); ctx.globalAlpha = 1;

    } else if (id === 'rocket') {
      ctx.fillStyle = '#4a4230'; this._round(ctx, 0, -bW * 1.9, bL * 0.88, bW * 3.8, 4); ctx.fill();
      [[-bW, 1], [bW, 1]].forEach(([my, _]) => {
        ctx.fillStyle = '#1a1a10'; ctx.beginPath(); ctx.ellipse(bL * 0.62, my, bW * 0.68, bW * 0.68, 0, 0, U.TWO_PI); ctx.fill();
        if (lv >= 2) { ctx.fillStyle = '#c04020'; ctx.beginPath(); ctx.ellipse(bL * 0.62, my, bW * 0.4, bW * 0.4, 0, 0, U.TWO_PI); ctx.fill(); }
      });
      ctx.strokeStyle = U.rgba(gl, 0.4); ctx.lineWidth = 1.5; this._round(ctx, 0, -bW * 1.9, bL * 0.88, bW * 3.8, 4); ctx.stroke();

    } else if (id === 'tesla') {
      // Electric discharge tendrils (no barrel, full 360°)
      const t = performance.now() * 0.0025;
      for (let i = 0; i < lv + 2; i++) {
        const a = (i / (lv + 2)) * U.TWO_PI + t;
        const len = s * (0.26 + Math.abs(Math.sin(t * 1.3 + i))) * 0.14 * sz;
        const mid1x = Math.cos(a) * len * 0.5 + (Math.random() - 0.5) * 8;
        const mid1y = Math.sin(a) * len * 0.5 + (Math.random() - 0.5) * 8;
        ctx.strokeStyle = U.rgba(gl, 0.55 + Math.random() * 0.4); ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(Math.cos(a) * s * 0.15, Math.sin(a) * s * 0.15); ctx.lineTo(mid1x, mid1y); ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len); ctx.stroke();
      }
      const tg = ctx.createRadialGradient(0, 0, 0, 0, 0, s * 0.22); tg.addColorStop(0, '#fff'); tg.addColorStop(0.4, gl); tg.addColorStop(1, 'rgba(160,220,255,0)');
      ctx.fillStyle = tg; ctx.beginPath(); ctx.arc(0, 0, s * 0.22 * sz, 0, U.TWO_PI); ctx.fill();

    } else if (id === 'freeze') {
      // Snowflake emitter (6-armed)
      ctx.strokeStyle = '#c8f0ff'; ctx.lineWidth = 2.5;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * U.TWO_PI;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * bL * 0.82, Math.sin(a) * bL * 0.82); ctx.stroke();
        const mx = Math.cos(a) * bL * 0.5, my = Math.sin(a) * bL * 0.5, pa = a + Math.PI * 0.5;
        ctx.beginPath(); ctx.moveTo(mx - Math.cos(pa) * bW * 0.7, my - Math.sin(pa) * bW * 0.7); ctx.lineTo(mx + Math.cos(pa) * bW * 0.7, my + Math.sin(pa) * bW * 0.7); ctx.stroke();
      }
      const fg = ctx.createRadialGradient(0, 0, 0, 0, 0, s * 0.2); fg.addColorStop(0, '#fff'); fg.addColorStop(1, U.rgba(gl, 0));
      ctx.fillStyle = fg; ctx.beginPath(); ctx.arc(0, 0, s * 0.2 * sz, 0, U.TWO_PI); ctx.fill();

    } else if (id === 'poison') {
      ctx.fillStyle = '#3a5820'; this._round(ctx, 0, -bW * 0.55, bL * 0.68, bW * 1.1, 3); ctx.fill();
      ctx.fillStyle = '#1a2810'; ctx.beginPath(); ctx.arc(bL * 0.65, -bW * 0.2, bW * 0.3, 0, U.TWO_PI); ctx.fill(); ctx.beginPath(); ctx.arc(bL * 0.65, bW * 0.2, bW * 0.3, 0, U.TWO_PI); ctx.fill();
      const dt = (performance.now() / 350) % 1;
      ctx.fillStyle = gl; ctx.globalAlpha = 0.65 - dt * 0.35;
      ctx.beginPath(); ctx.arc(bL * 0.65, bW * 0.65 + dt * bW * 0.9, bW * (0.28 - dt * 0.1), 0, U.TWO_PI); ctx.fill(); ctx.globalAlpha = 1;

    } else if (id === 'laser') {
      ctx.fillStyle = '#2a0808'; ctx.fillRect(0, -bW * 0.24, bL * 0.82, bW * 0.48);
      ctx.fillStyle = '#3a1818'; ctx.fillRect(0, -bW * 0.52, bL * 0.82, bW * 0.14); ctx.fillRect(0, bW * 0.38, bL * 0.82, bW * 0.14);
      const lg = ctx.createRadialGradient(bL * 0.82, 0, 0, bL * 0.82, 0, bW * 1.3); lg.addColorStop(0, '#fff'); lg.addColorStop(0.3, gl); lg.addColorStop(1, 'rgba(255,80,80,0)');
      ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(bL * 0.82, 0, bW * 1.3, 0, U.TWO_PI); ctx.fill();

    } else if (id === 'minigun') {
      // Gatling: 6 rotating barrels
      const gSpin = performance.now() * 0.004 * this.spin;
      for (let i = 0; i < 6; i++) {
        const ba = (i / 6) * U.TWO_PI + gSpin;
        const bx = Math.cos(ba) * bW * 0.72, by = Math.sin(ba) * bW * 0.72;
        ctx.save(); ctx.translate(bx, by);
        ctx.fillStyle = '#2a2f36'; ctx.fillRect(0, -bW * 0.22, bL * 0.88, bW * 0.44);
        ctx.fillStyle = '#3a4450'; ctx.fillRect(bL * 0.78, -bW * 0.25, bW * 0.3, bW * 0.5);
        ctx.restore();
      }
      ctx.fillStyle = '#4a5460'; ctx.beginPath(); ctx.arc(0, 0, bW * 0.85, 0, U.TWO_PI); ctx.fill();
      ctx.fillStyle = '#2a2f36'; ctx.beginPath(); ctx.arc(0, 0, bW * 0.48, 0, U.TWO_PI); ctx.fill();

    } else if (id === 'mortar') {
      const mW = bW * 2.4, mL = bL * 0.62;
      ctx.fillStyle = '#4a4a30'; this._round(ctx, 0, -mW / 2, mL, mW, 6); ctx.fill();
      ctx.strokeStyle = '#6a6a40'; ctx.lineWidth = 2;
      ctx.fillStyle = '#1a1a10'; ctx.beginPath(); ctx.ellipse(mL, 0, mW * 0.48, mW * 0.48, 0, 0, U.TWO_PI); ctx.fill(); ctx.stroke();

    } else if (id === 'acid') {
      ctx.fillStyle = '#384018'; this._round(ctx, 0, -bW * 0.52, bL * 0.65, bW * 1.04, 3); ctx.fill();
      ctx.fillStyle = U.rgba(gl, 0.35);
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(bL * (0.18 + i * 0.2), (i % 2 ? 1 : -1) * bW * 0.28, bW * 0.18, 0, U.TWO_PI); ctx.fill(); }
      const at = (performance.now() / 520) % 1;
      ctx.fillStyle = gl; ctx.globalAlpha = 0.7 - at * 0.4;
      ctx.beginPath(); ctx.arc(bL * 0.62, bW * 0.52 + at * bW * 0.85, bW * (0.26 - at * 0.1), 0, U.TWO_PI); ctx.fill(); ctx.globalAlpha = 1;

    } else if (id === 'plasma') {
      const pR = s * 0.26 * sz;
      ctx.strokeStyle = c1; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(bL * 0.48, 0, pR * 0.38, pR, 0, 0, U.TWO_PI); ctx.stroke();
      const pg = ctx.createRadialGradient(bL * 0.48, 0, 0, bL * 0.48, 0, pR * 1.15); pg.addColorStop(0, '#fff'); pg.addColorStop(0.35, gl); pg.addColorStop(1, 'rgba(180,80,255,0)');
      ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(bL * 0.48, 0, pR * 1.15, 0, U.TWO_PI); ctx.fill();

    } else if (id === 'railgun') {
      ctx.fillStyle = '#2a3a4a';
      ctx.fillRect(0, -bW * 1.35, bL * 1.12, bW * 0.78);
      ctx.fillRect(0, bW * 0.58, bL * 1.12, bW * 0.78);
      ctx.strokeStyle = U.rgba(gl, 0.55); ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) { const rx = bL * (0.14 + i * 0.22); ctx.beginPath(); ctx.moveTo(rx, -bW * 1.4); ctx.lineTo(rx, bW * 1.4); ctx.stroke(); }
      const rg = ctx.createLinearGradient(0, 0, bL, 0); rg.addColorStop(0, 'transparent'); rg.addColorStop(0.7, U.rgba(gl, 0.28)); rg.addColorStop(1, U.rgba(gl, 0.85));
      ctx.fillStyle = rg; ctx.fillRect(0, -bW * 0.58, bL * 1.12, bW * 1.16);

    } else if (id === 'nuclear') {
      ctx.fillStyle = c1; this._round(ctx, 0, -bW * 0.95, bL * 0.5, bW * 1.9, 4); ctx.fill();
      [[-bW * 0.38, 1], [bW * 0.38, -1]].forEach(([vy]) => {
        ctx.fillStyle = '#1a1800'; ctx.beginPath(); ctx.arc(bL * 0.33, vy, bW * 0.34, 0, U.TWO_PI); ctx.fill();
        ctx.fillStyle = U.rgba(gl, 0.55); ctx.beginPath(); ctx.arc(bL * 0.33, vy, bW * 0.16, 0, U.TWO_PI); ctx.fill();
      });
      ctx.strokeStyle = gl; ctx.lineWidth = 1.5; this._round(ctx, 0, -bW * 0.95, bL * 0.5, bW * 1.9, 4); ctx.stroke();

    } else if (id === 'quantum') {
      const qt = performance.now() / 1600;
      for (let qi = 2; qi >= 0; qi--) { const qa = qt + (qi / 3) * U.TWO_PI, qx = Math.cos(qa) * 2.5, qy = Math.sin(qa) * 2.5; ctx.globalAlpha = qi === 0 ? 0.92 : 0.28; ctx.save(); ctx.translate(qx, qy); ctx.fillStyle = qi === 0 ? c1 : gl; ctx.fillRect(0, -bW * 0.28, bL * 0.9, bW * 0.56); ctx.restore(); }
      ctx.globalAlpha = 1;
      const qg = ctx.createRadialGradient(bL * 0.88, 0, 0, bL * 0.88, 0, bW * 1.5); qg.addColorStop(0, '#fff'); qg.addColorStop(0.4, gl); qg.addColorStop(1, 'rgba(200,160,255,0)');
      ctx.fillStyle = qg; ctx.beginPath(); ctx.arc(bL * 0.88, 0, bW * 1.5, 0, U.TWO_PI); ctx.fill();

    } else {
      ctx.fillStyle = '#2a2f36'; ctx.fillRect(0, -bW / 2, bL, bW);
      ctx.fillStyle = gl; ctx.fillRect(bL - 4, -bW / 2, 4, bW);
    }
  };

  Tower.prototype._flash = function (ctx, s, d, lv) {
    const id = d.id, gl = d.glow, sz = 1 + (lv - 1) * 0.07, bL = s * (0.28 + lv * 0.025) * sz;
    if (id === 'laser' || id === 'railgun') {
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 3 * this.firedFlash; ctx.beginPath(); ctx.moveTo(bL * 0.8, 0); ctx.lineTo(bL * 2.2, 0); ctx.stroke();
      ctx.strokeStyle = gl; ctx.lineWidth = 7 * this.firedFlash; ctx.beginPath(); ctx.moveTo(bL * 0.8, 0); ctx.lineTo(bL * 1.6, 0); ctx.stroke();
    } else if (id === 'tesla' || id === 'freeze' || id === 'plasma' || id === 'quantum') {
      const mg = ctx.createRadialGradient(0, 0, 0, 0, 0, s * 0.42); mg.addColorStop(0, U.rgba('#fff', 0.8)); mg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(0, 0, s * 0.42, 0, U.TWO_PI); ctx.fill();
    } else {
      const mg = ctx.createRadialGradient(bL, 0, 0, bL, 0, s * 0.28 * this.firedFlash); mg.addColorStop(0, '#fff'); mg.addColorStop(0.4, gl); mg.addColorStop(1, 'rgba(255,200,0,0)');
      ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(bL, 0, s * 0.28 * this.firedFlash, 0, U.TWO_PI); ctx.fill();
    }
  };

  Tower.prototype.drawRange = function (ctx) {
    ctx.save();
    ctx.strokeStyle = U.rgba(this.def.glow, 0.5); ctx.fillStyle = U.rgba(this.def.glow, 0.06); ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(this.x, this.y, this.range, 0, U.TWO_PI); ctx.fill(); ctx.stroke();
    if (this.minRange) { ctx.strokeStyle = U.rgba(C.theme.danger, 0.5); ctx.beginPath(); ctx.arc(this.x, this.y, this.minRange, 0, U.TWO_PI); ctx.stroke(); }
    ctx.restore();
  };

  Tower.prototype._round = function (ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  };

  Tower.prototype._oct = function (ctx, x, y, r) {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) { const a = (i / 8) * U.TWO_PI - Math.PI / 8; i === 0 ? ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r) : ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
    ctx.closePath();
  };

  ZBD.Tower = Tower;
})();
