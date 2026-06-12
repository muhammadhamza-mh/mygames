/* ============================================================
   tower.js — tower types, upgrade logic, targeting,
   projectiles, vector art (also used for UI card icons)
   ============================================================ */

const TOWER_TYPES = {
  xbow: {
    name: 'X-Bow', cost: 100, dmg: 12, interval: 0.35, range: 140,
    projSpeed: 580, color: '#9fd8ff', dark: '#4a7fa8',
    desc: 'Rapid single-target bolts. Reaches <b>Super Cannon</b> at max level.',
    dmgGrow: 1.17, rangeGrow: 4, rateGrow: 0.97,
  },
  torch: {
    name: 'Torch Tower', cost: 150, dmg: 6, interval: 0.4, range: 115,
    cone: 1.22 /* rad ≈ 70° */, burnDps: 8, burnDur: 2,
    color: '#ffb35c', dark: '#a86a2c',
    desc: 'Cone of fire + burning damage over time. <b>Burns through shields.</b>',
    dmgGrow: 1.15, rangeGrow: 3.5, rateGrow: 0.985, burnGrow: 1.15,
  },
  cannon: {
    name: 'Cannon', cost: 250, dmg: 60, interval: 1.6, range: 150,
    splash: 70, projSpeed: 380, color: '#cfd3dc', dark: '#5d6470',
    desc: 'High-damage explosive shells with splash. Slow reload.',
    dmgGrow: 1.16, rangeGrow: 4, rateGrow: 0.97, splashGrow: 2.5,
  },
  slow: {
    name: 'Slower', cost: 500, dmg: 5, interval: 0.9, range: 135,
    slow: 0.40, slowDur: 2.0, projSpeed: 300, splash: 46,
    color: '#7fe9ff', dark: '#2f8ba8',
    desc: 'Frost orbs that slow enemies by <b>40%</b> in a small area.',
    dmgGrow: 1.12, rangeGrow: 3.5, rateGrow: 0.985, slowGrow: 0.015, slowMax: 0.6,
  },
  super: {
    name: 'Super Cannon', cost: 5600, dmg: 330, interval: 0.55, range: 200,
    splash: 95, projSpeed: 540, color: '#ff8a5c', dark: '#a8442c',
    desc: 'Devastating twin-barrel artillery. The X-Bow\'s final form.',
    dmgGrow: 1.14, rangeGrow: 4.5, rateGrow: 0.975, splashGrow: 3, hidden: true,
  },
};

const MAX_LEVEL = 10;
const SELL_FEE = 3; // refund = total spent - 3

class Tower {
  constructor(type, c, r) {
    this.type = type;
    this.c = c; this.r = r;
    this.x = c * MapGen.CELL + MapGen.CELL / 2;
    this.y = r * MapGen.CELL + MapGen.CELL / 2;
    this.level = 1;
    this.spent = TOWER_TYPES[type].cost;
    this.cooldown = randf(0.05, 0.2);
    this.headAngle = -Math.PI / 2;
    this.recoil = 0;
    this.firingT = 0;       // torch flame visual timer
    this.target = null;
    this.placedT = 0;       // place pop-in anim
  }

  get def() { return TOWER_TYPES[this.type]; }

  /* ---- stats at current level ---- */
  damage()   { return this.def.dmg * Math.pow(this.def.dmgGrow, this.level - 1); }
  range()    { return this.def.range + this.def.rangeGrow * (this.level - 1); }
  interval() { return this.def.interval * Math.pow(this.def.rateGrow, this.level - 1); }
  splash()   { return this.def.splash ? this.def.splash + (this.def.splashGrow || 0) * (this.level - 1) : 0; }
  burnDps()  { return this.def.burnDps ? this.def.burnDps * Math.pow(this.def.burnGrow, this.level - 1) : 0; }
  slowPct()  { return this.def.slow ? Math.min(this.def.slowMax, this.def.slow + this.def.slowGrow * (this.level - 1)) : 0; }
  slowDur()  { return this.def.slowDur ? this.def.slowDur + 0.08 * (this.level - 1) : 0; }
  dps() {
    let d = this.damage() / this.interval();
    if (this.type === 'torch') d += this.burnDps();
    return d;
  }

  upgradeCost() {
    if (this.level >= MAX_LEVEL) return null;
    return Math.max(5, Math.round(this.def.cost * 0.55 * Math.pow(1.42, this.level - 1) / 5) * 5);
  }

  upgrade() {
    const cost = this.upgradeCost();
    if (cost === null || !Economy.trySpend(cost)) return false;
    this.level++;
    this.spent += cost;
    Effects.ring(this.x, this.y, 10, 140, '#58e87b', 0.45);
    Effects.burst(this.x, this.y, '#9dffba', 12, 130, 2.5, 0.5);
    AudioSys.play('upgrade');
    return true;
  }

  canSuper() { return this.type === 'xbow' && this.level >= MAX_LEVEL; }

  superUpgrade() {
    if (!this.canSuper() || !Economy.trySpend(TOWER_TYPES.super.cost)) return false;
    this.type = 'super';
    this.level = 1;
    this.spent += TOWER_TYPES.super.cost;
    Effects.explosion(this.x, this.y, 40, '#ffb35c');
    Effects.ring(this.x, this.y, 12, 260, '#ffd35c', 0.6);
    Effects.addShake(6);
    AudioSys.play('super');
    return true;
  }

  sellRefund() { return Math.max(0, this.spent - SELL_FEE); }

  /* ---- combat ---- */
  findTarget() {
    const rng = this.range();
    let best = null, bestRemaining = Infinity;
    for (const e of Enemies.list) {
      if (!e.alive || e.spawnT < 0.1) continue;
      const d = dist(this.x, this.y, e.x, e.y);
      if (d > rng + e.radius) continue;
      const remaining = e.route.total - e.s;
      if (remaining < bestRemaining) { bestRemaining = remaining; best = e; }
    }
    return best;
  }

  update(dt) {
    if (this.placedT < 0.3) this.placedT += dt;
    if (this.recoil > 0) this.recoil = Math.max(0, this.recoil - dt * 5);
    if (this.cooldown > 0) this.cooldown -= dt;

    if (!this.target || !this.target.alive ||
        dist(this.x, this.y, this.target.x, this.target.y) > this.range() + 14) {
      this.target = this.findTarget();
    }

    if (this.target) {
      const ta = Math.atan2(this.target.y - this.y, this.target.x - this.x);
      this.headAngle = angLerp(this.headAngle, ta, dt * 11);
      if (this.cooldown <= 0) {
        this.fire();
        this.cooldown = this.interval();
      }
    }

    // torch breath visual
    if (this.firingT > 0) {
      this.firingT -= dt;
      const m = this.muzzle(14);
      Effects.flame(m.x, m.y, this.headAngle, this.def.cone * 0.9, this.range() * 0.55);
      Effects.flame(m.x, m.y, this.headAngle, this.def.cone * 0.9, this.range() * 0.55);
    }
  }

  muzzle(len) {
    return {
      x: this.x + Math.cos(this.headAngle) * len,
      y: this.y + Math.sin(this.headAngle) * len,
    };
  }

  fire() {
    const t = this.target;
    switch (this.type) {
      case 'xbow': {
        Projectiles.bolt(this, t);
        this.recoil = 1;
        const m = this.muzzle(16);
        Effects.muzzle(m.x, m.y, this.headAngle, '#cfeaff');
        AudioSys.play('shoot', { vol: 0.8 });
        break;
      }
      case 'torch': {
        this.firingT = 0.3;
        const cone = this.def.cone, dmg = this.damage();
        const burn = this.burnDps(), rng = this.range();
        for (const e of Enemies.list) {
          if (!e.alive) continue;
          const d = dist(this.x, this.y, e.x, e.y);
          if (d > rng + e.radius) continue;
          const ea = Math.atan2(e.y - this.y, e.x - this.x);
          if (Math.abs(angDiff(this.headAngle, ea)) < cone / 2 + 0.12) {
            e.takeDamage(dmg, { color: '#ffb35c' });
            e.applyBurn(burn, this.def.burnDur);
          }
        }
        AudioSys.play('flame', { vol: 0.8 });
        break;
      }
      case 'cannon': {
        Projectiles.shell(this, t, false);
        this.recoil = 1;
        const m = this.muzzle(20);
        Effects.muzzle(m.x, m.y, this.headAngle, '#ffe2a8');
        AudioSys.play('cannon', { vol: 0.9 });
        break;
      }
      case 'slow': {
        Projectiles.orb(this, t);
        Effects.ring(this.x, this.y, 8, 90, 'rgba(127,233,255,0.8)', 0.35);
        AudioSys.play('frost', { vol: 0.7 });
        break;
      }
      case 'super': {
        Projectiles.shell(this, t, true);
        this.recoil = 1;
        const m = this.muzzle(24);
        Effects.muzzle(m.x, m.y, this.headAngle, '#ffd2a8');
        Effects.addShake(1.5);
        AudioSys.play('super', { vol: 0.85 });
        break;
      }
    }
  }

  draw(ctx) {
    const pop = this.placedT < 0.3 ? easeOutBack(clamp(this.placedT / 0.3, 0, 1)) : 1;
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.scale(pop, pop);
    TowerArt.base(ctx, this.def, this.level);
    TowerArt.head(ctx, this.type, this.def, this.headAngle, this.recoil, Game.time, this.firingT > 0);
    ctx.restore();
  }
}

/* ============ shared tower drawing (towers + UI icons) ============ */
const TowerArt = {
  base(ctx, def, level) {
    const s = 23;
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    this.rr(ctx, -s + 2.5, -s + 4, s * 2, s * 2, 8); ctx.fill();
    const g = ctx.createLinearGradient(-s, -s, s, s);
    g.addColorStop(0, '#3a4458');
    g.addColorStop(1, '#252c3c');
    ctx.fillStyle = g;
    this.rr(ctx, -s, -s, s * 2, s * 2, 8); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1.5;
    this.rr(ctx, -s, -s, s * 2, s * 2, 8); ctx.stroke();
    ctx.fillStyle = def.color;
    ctx.globalAlpha = 0.16;
    this.rr(ctx, -s + 4, -s + 4, s * 2 - 8, s * 2 - 8, 6); ctx.fill();
    ctx.globalAlpha = 1;
    // corner bolts
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    for (const [bx, by] of [[-s + 5, -s + 5], [s - 5, -s + 5], [-s + 5, s - 5], [s - 5, s - 5]]) {
      ctx.beginPath(); ctx.arc(bx, by, 1.7, 0, TAU); ctx.fill();
    }
    if (level !== undefined) this.pips(ctx, level, s);
  },

  pips(ctx, level, s) {
    if (level >= MAX_LEVEL) {
      // gold star at max level
      ctx.fillStyle = '#ffd35c';
      ctx.save();
      ctx.translate(0, s - 4.5);
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + i * Math.PI / 5;
        const rr = i % 2 === 0 ? 4.6 : 2;
        ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath(); ctx.fill();
      ctx.restore();
      return;
    }
    const n = level - 1;
    if (n <= 0) return;
    const w = 4.4;
    const x0 = -(n - 1) * w / 2;
    ctx.fillStyle = '#7fe9a8';
    for (let i = 0; i < n; i++) {
      ctx.beginPath();
      ctx.arc(x0 + i * w, s - 4.5, 1.6, 0, TAU);
      ctx.fill();
    }
  },

  head(ctx, type, def, angle, recoil, time, firing) {
    ctx.save();
    ctx.rotate(angle);
    const rec = (recoil || 0) * 5;
    switch (type) {
      case 'xbow': {
        ctx.translate(-rec, 0);
        ctx.strokeStyle = '#e8f2ff';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(4, 0, 13, -1.25, 1.25); ctx.stroke();   // bow limbs
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.lineWidth = 1.2;
        const tipX = 4 + Math.cos(1.25) * 13, tipY = Math.sin(1.25) * 13;
        ctx.beginPath(); ctx.moveTo(tipX, -tipY); ctx.lineTo(-7 + rec * 0.6, 0); ctx.lineTo(tipX, tipY); ctx.stroke();
        ctx.fillStyle = '#5d4a36';
        ctx.fillRect(-12, -3, 24, 6);                                    // stock
        ctx.fillStyle = def.color;
        ctx.fillRect(2, -1.4, 15, 2.8);                                  // loaded bolt
        ctx.beginPath(); ctx.moveTo(19, 0); ctx.lineTo(15, -3.4); ctx.lineTo(15, 3.4); ctx.closePath(); ctx.fill();
        break;
      }
      case 'torch': {
        ctx.fillStyle = '#6e5a44';
        ctx.beginPath(); ctx.arc(0, 0, 11, 0, TAU); ctx.fill();
        ctx.fillStyle = '#4a3c2c';
        ctx.beginPath(); ctx.arc(0, 0, 7.5, 0, TAU); ctx.fill();
        const fl = 1 + Math.sin(time * 13) * 0.25 + (firing ? 0.5 : 0);
        const grd = ctx.createRadialGradient(3, 0, 1, 3, 0, 10 * fl);
        grd.addColorStop(0, '#fff3b0');
        grd.addColorStop(0.45, '#ffb340');
        grd.addColorStop(1, 'rgba(255,90,30,0)');
        ctx.fillStyle = grd;
        ctx.beginPath(); ctx.arc(3, 0, 10 * fl, 0, TAU); ctx.fill();
        ctx.fillStyle = '#ffd98a';
        ctx.beginPath(); ctx.arc(3, 0, 3.2 * fl, 0, TAU); ctx.fill();
        break;
      }
      case 'cannon': {
        ctx.translate(-rec, 0);
        ctx.fillStyle = '#39414f';
        ctx.beginPath(); ctx.arc(0, 0, 12, 0, TAU); ctx.fill();
        ctx.fillStyle = '#586274';
        ctx.fillRect(0, -5.5, 24, 11);                                   // barrel
        ctx.fillStyle = '#2c333f';
        ctx.fillRect(21, -6.5, 5, 13);                                   // muzzle ring
        ctx.fillStyle = '#6c7689';
        ctx.beginPath(); ctx.arc(0, 0, 7, 0, TAU); ctx.fill();
        break;
      }
      case 'slow': {
        const bob = Math.sin(time * 3) * 1.6;
        ctx.rotate(-angle);                                              // crystal doesn't rotate
        ctx.translate(0, bob);
        const pul = 0.75 + Math.sin(time * 4) * 0.25;
        ctx.fillStyle = `rgba(127,233,255,${0.18 * pul})`;
        ctx.beginPath(); ctx.arc(0, 0, 16, 0, TAU); ctx.fill();
        ctx.fillStyle = def.color;
        ctx.strokeStyle = '#d8f8ff';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(0, -14); ctx.lineTo(8, 0); ctx.lineTo(0, 14); ctx.lineTo(-8, 0);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(3.4, 0); ctx.lineTo(0, 4); ctx.lineTo(-2, 0);
        ctx.closePath(); ctx.fill();
        break;
      }
      case 'super': {
        ctx.translate(-rec * 1.3, 0);
        ctx.fillStyle = '#4a3340';
        ctx.beginPath(); ctx.arc(0, 0, 14, 0, TAU); ctx.fill();
        ctx.fillStyle = '#7a4a3a';
        ctx.fillRect(-2, -10, 28, 8);                                    // twin barrels
        ctx.fillRect(-2, 2, 28, 8);
        ctx.fillStyle = '#3a2730';
        ctx.fillRect(23, -11, 5, 9);
        ctx.fillRect(23, 2, 5, 9);
        const pul = 0.6 + Math.sin(time * 6) * 0.4;
        ctx.fillStyle = `rgba(255,170,90,${0.5 + 0.4 * pul})`;
        ctx.beginPath(); ctx.arc(0, 0, 6 + pul * 2, 0, TAU); ctx.fill(); // energy core
        ctx.fillStyle = '#ffe9c0';
        ctx.beginPath(); ctx.arc(0, 0, 3, 0, TAU); ctx.fill();
        break;
      }
    }
    ctx.restore();
  },

  /* simplified icon for UI cards / drag ghost */
  icon(ctx, type, size) {
    const def = TOWER_TYPES[type];
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.translate(size / 2, size / 2);
    ctx.scale(size / 56, size / 56);
    this.base(ctx, def, undefined);
    this.head(ctx, type, def, -Math.PI / 2, 0, 1.2, false);
    ctx.restore();
  },

  rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  },
};

/* ============ projectiles ============ */
const Projectiles = {
  list: [],

  reset() { this.list.length = 0; },

  bolt(tower, enemy) {
    const m = tower.muzzle(16);
    this.list.push({
      kind: 'bolt', x: m.x, y: m.y,
      vx: Math.cos(tower.headAngle) * tower.def.projSpeed,
      vy: Math.sin(tower.headAngle) * tower.def.projSpeed,
      speed: tower.def.projSpeed,
      target: enemy, dmg: tower.damage(),
      life: 1.6, trail: [],
      color: '#cfeaff',
    });
  },

  shell(tower, enemy, isSuper) {
    const m = tower.muzzle(22);
    // lead the target
    const d0 = dist(m.x, m.y, enemy.x, enemy.y);
    const tFly = clamp(d0 / tower.def.projSpeed, 0.08, 1.4);
    const sPred = clamp(enemy.s + enemy.speed * tFly, 0, enemy.route.total);
    const aim = MapGen.sample(enemy.route, sPred, { i: 0 });
    this.list.push({
      kind: isSuper ? 'supershell' : 'shell',
      x: m.x, y: m.y, sx: m.x, sy: m.y,
      tx: aim.x, ty: aim.y,
      t: 0, dur: dist(m.x, m.y, aim.x, aim.y) / tower.def.projSpeed + 0.001,
      dmg: tower.damage(), splash: tower.splash(),
      life: 3,
    });
  },

  orb(tower, enemy) {
    const a0 = Math.atan2(enemy.y - (tower.y - 12), enemy.x - tower.x);
    this.list.push({
      kind: 'orb', x: tower.x, y: tower.y - 12,
      vx: Math.cos(a0) * tower.def.projSpeed,
      vy: Math.sin(a0) * tower.def.projSpeed,
      speed: tower.def.projSpeed,
      target: enemy, dmg: tower.damage(),
      slowPct: tower.slowPct(), slowDur: tower.slowDur(), splash: tower.splash(),
      life: 2.2, phase: Math.random() * TAU,
    });
  },

  splashDamage(x, y, radius, dmg, color) {
    for (const e of Enemies.list) {
      if (!e.alive) continue;
      const d = dist(x, y, e.x, e.y);
      if (d <= radius + e.radius) {
        const fall = 1 - 0.55 * clamp(d / radius, 0, 1);
        e.takeDamage(dmg * fall, { color });
      }
    }
  },

  update(dt) {
    const l = this.list;
    for (let i = l.length - 1; i >= 0; i--) {
      const p = l[i];
      p.life -= dt;
      if (p.life <= 0) { l.splice(i, 1); continue; }

      if (p.kind === 'bolt' || p.kind === 'orb') {
        const t = p.target;
        if (t && t.alive) {
          const a = Math.atan2(t.y - p.y, t.x - p.x);
          p.vx = Math.cos(a) * p.speed;
          p.vy = Math.sin(a) * p.speed;
        }
        if (p.kind === 'bolt') {
          p.trail.push(p.x, p.y);
          if (p.trail.length > 10) p.trail.splice(0, 2);
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;

        if (t && t.alive && dist(p.x, p.y, t.x, t.y) < t.radius + 5) {
          if (p.kind === 'bolt') {
            t.takeDamage(p.dmg);
            Effects.burst(p.x, p.y, '#cfeaff', 4, 80, 1.8, 0.25);
          } else {
            t.takeDamage(p.dmg, { color: '#7fe9ff' });
            t.applySlow(p.slowPct, p.slowDur);
            Effects.frostHit(p.x, p.y);
            for (const e of Enemies.list) {
              if (e !== t && e.alive && dist(p.x, p.y, e.x, e.y) < p.splash + e.radius) {
                e.applySlow(p.slowPct * 0.85, p.slowDur * 0.8);
              }
            }
          }
          l.splice(i, 1);
        }
      } else { // shell / supershell — flies to a fixed point, then explodes
        p.t += dt;
        const k = clamp(p.t / p.dur, 0, 1);
        p.x = lerp(p.sx, p.tx, k);
        p.y = lerp(p.sy, p.ty, k) - Math.sin(k * Math.PI) * 26; // visual arc
        if (k >= 1) {
          const isSuper = p.kind === 'supershell';
          this.splashDamage(p.tx, p.ty, p.splash, p.dmg, isSuper ? '#ffb35c' : '#ffd35c');
          Effects.explosion(p.tx, p.ty, isSuper ? 34 : 22, isSuper ? '#ff8a3d' : '#ffae3d');
          Effects.addShake(isSuper ? 5 : 2.2);
          l.splice(i, 1);
        }
      }
    }
  },

  draw(ctx) {
    for (const p of this.list) {
      switch (p.kind) {
        case 'bolt': {
          // arrow trail
          const tr = p.trail;
          if (tr.length >= 4) {
            ctx.strokeStyle = 'rgba(160,220,255,0.5)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(tr[0], tr[1]);
            for (let j = 2; j < tr.length; j += 2) ctx.lineTo(tr[j], tr[j + 1]);
            ctx.lineTo(p.x, p.y);
            ctx.stroke();
          }
          const a = Math.atan2(p.vy, p.vx);
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(a);
          ctx.fillStyle = '#e8f4ff';
          ctx.fillRect(-7, -1.3, 11, 2.6);
          ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(3, -3.2); ctx.lineTo(3, 3.2); ctx.closePath(); ctx.fill();
          ctx.restore();
          break;
        }
        case 'orb': {
          const pul = 1 + Math.sin(Game.time * 14 + p.phase) * 0.2;
          ctx.fillStyle = 'rgba(127,233,255,0.3)';
          ctx.beginPath(); ctx.arc(p.x, p.y, 8 * pul, 0, TAU); ctx.fill();
          ctx.fillStyle = '#bdf3ff';
          ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, TAU); ctx.fill();
          break;
        }
        default: { // shell / supershell
          const isSuper = p.kind === 'supershell';
          ctx.fillStyle = 'rgba(0,0,0,0.25)';
          ctx.beginPath();
          ctx.ellipse(lerp(p.sx, p.tx, clamp(p.t / p.dur, 0, 1)), lerp(p.sy, p.ty, clamp(p.t / p.dur, 0, 1)) + 6, 5, 2.5, 0, 0, TAU);
          ctx.fill();
          ctx.fillStyle = isSuper ? '#ff9a5c' : '#3a3f4c';
          ctx.beginPath(); ctx.arc(p.x, p.y, isSuper ? 6.5 : 5, 0, TAU); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.5)';
          ctx.beginPath(); ctx.arc(p.x - 1.5, p.y - 1.5, 1.8, 0, TAU); ctx.fill();
          break;
        }
      }
    }
  },
};

/* ============ tower manager ============ */
const Towers = {
  list: [],

  reset() { this.list.length = 0; },

  place(type, c, r) {
    const def = TOWER_TYPES[type];
    if (!def || !Game.canPlaceAt(c, r)) return null;
    if (!Economy.trySpend(def.cost)) return null;
    const t = new Tower(type, c, r);
    this.list.push(t);
    Game.occupied.set(c + ',' + r, t);
    Effects.ring(t.x, t.y, 8, 150, 'rgba(255,255,255,0.7)', 0.4);
    Effects.burst(t.x, t.y, '#cfd8ea', 10, 110, 2.5, 0.4);
    AudioSys.play('place');
    return t;
  },

  sell(t) {
    const refund = t.sellRefund();
    const idx = this.list.indexOf(t);
    if (idx < 0) return;
    this.list.splice(idx, 1);
    Game.occupied.delete(t.c + ',' + t.r);
    Economy.add(refund, { x: t.x, y: t.y, silent: true });
    Effects.burst(t.x, t.y, '#ffd35c', 14, 140, 3, 0.5);
    Effects.ring(t.x, t.y, 10, 120, '#ffd35c', 0.4);
    AudioSys.play('sell');
  },

  at(c, r) { return Game.occupied.get(c + ',' + r) || null; },

  update(dt) { for (const t of this.list) t.update(dt); },

  draw(ctx) { for (const t of this.list) t.draw(ctx); },
};
