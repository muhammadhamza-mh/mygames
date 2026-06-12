/* ============================================================
   enemy.js — enemy types, movement along routes, status
   effects (slow / burn), health bars, vector-drawn bodies
   ============================================================ */

const ENEMY_TYPES = {
  mini:   { name: 'Mini',   hp: 16,  speed: 72,  reward: 5,   score: 2,   radius: 8,  color: '#a4e34f', dark: '#6f9c2f' },
  fast:   { name: 'Fast',   hp: 26,  speed: 115, reward: 7,   score: 3,   radius: 9,  color: '#52c8ff', dark: '#2f86b5' },
  tank:   { name: 'Tank',   hp: 150, speed: 36,  reward: 18,  score: 8,   radius: 14, color: '#d09454', dark: '#8f6234' },
  shield: { name: 'Shield', hp: 62,  speed: 54,  reward: 15,  score: 7,   radius: 11, color: '#9b86ff', dark: '#5f4fb0', shield: 0.9 },
  split:  { name: 'Split',  hp: 58,  speed: 60,  reward: 10,  score: 6,   radius: 11, color: '#ff8ad8', dark: '#b2538f', splits: 2 },
  flying: { name: 'Flying', hp: 40,  speed: 72,  reward: 12,  score: 6,   radius: 10, color: '#ffd35c', dark: '#bd9430', flying: true },
  boss:   { name: 'BOSS',   hp: 800, speed: 26,  reward: 200, score: 100, radius: 21, color: '#ff5a5a', dark: '#a82e38', boss: true },
};

/* difficulty scaling per wave */
function hpMult(w)  { return (1 + 0.14 * (w - 1)) * Math.pow(1.052, w - 1); }
function spdMult(w) { return 1 + Math.min(0.45, 0.008 * (w - 1)); }
function rewMult(w) { return 1 + 0.045 * (w - 1); }

class Enemy {
  constructor(type, wave, routeIdx, opts = {}) {
    const def = ENEMY_TYPES[type];
    this.type = type;
    this.def = def;
    this.wave = wave;
    this.routeIdx = routeIdx;
    this.flying = !!def.flying;
    this.route = this.flying
      ? Game.map.flyRoutes[routeIdx]
      : Game.map.routes[routeIdx];
    this.hint = { i: 0 };

    const hpScale = opts.hpScale || 1;
    this.maxHp = Math.max(4, Math.round(def.hp * hpMult(wave) * hpScale));
    this.hp = this.maxHp;
    this.maxShield = def.shield ? Math.round(this.maxHp * def.shield) : 0;
    this.shield = this.maxShield;

    this.baseSpeed = def.speed * spdMult(wave) * randf(0.96, 1.04);
    this.s = opts.s !== undefined ? opts.s : 0;
    this.reward = opts.reward !== undefined
      ? opts.reward
      : Math.max(1, Math.round(def.reward * rewMult(wave)));
    this.scoreVal = Math.round(def.score * (1 + 0.04 * wave));

    this.radius = def.radius;
    this.laneOff = (def.boss || this.flying) ? 0 : randf(-9, 9);
    this.wobbleP = Math.random() * TAU;

    this.slowPct = 0; this.slowT = 0;
    this.burnDps = 0; this.burnT = 0;
    this.flash = 0;
    this.spawnT = 0;          // 0 -> SPAWN_DUR scale-in
    this.dmgAccum = 0; this.dmgAccumT = 0; this.dmgColor = '#fff';

    this.alive = true;
    this.x = 0; this.y = 0; this.angle = Math.PI / 2;
    this.syncPos();
  }

  get speed() { return this.baseSpeed * (1 - this.slowPct); }

  syncPos() {
    const p = MapGen.sample(this.route, this.s, this.hint);
    const wob = this.flying
      ? Math.sin(Game.time * 5 + this.wobbleP) * 3
      : Math.sin(this.s * 0.05 + this.wobbleP) * 2;
    const off = this.laneOff + wob;
    this.x = p.x + Math.cos(p.a + Math.PI / 2) * off;
    this.y = p.y + Math.sin(p.a + Math.PI / 2) * off;
    this.angle = angLerp(this.angle, p.a, 0.5);
  }

  update(dt) {
    if (this.spawnT < 0.4) this.spawnT += dt;

    // status effects
    if (this.slowT > 0) {
      this.slowT -= dt;
      if (this.slowT <= 0) this.slowPct = 0;
      else if (Math.random() < dt * 7) Effects.snowflake(this.x, this.y - 6);
    }
    if (this.burnT > 0) {
      this.burnT -= dt;
      this.hp -= this.burnDps * dt;            // burn melts straight through shields
      this.dmgAccum += this.burnDps * dt;
      this.dmgColor = '#ff9040';
      this.dmgAccumT = Math.max(this.dmgAccumT, 0.05);
      if (Math.random() < dt * 10) {
        Effects.flame(this.x + randf(-5, 5), this.y + randf(-5, 5), -Math.PI / 2, 0.7, 22);
      }
      if (this.hp <= 0) { this.die(); return; }
      if (this.burnT <= 0) this.burnDps = 0;
    }
    if (this.flash > 0) this.flash -= dt;

    // merged damage number flush
    if (this.dmgAccumT > 0) {
      this.dmgAccumT -= dt;
      if (this.dmgAccumT <= 0 && this.dmgAccum >= 1) {
        Effects.dmgText(this.x, this.y - this.radius, this.dmgAccum, this.dmgColor);
        this.dmgAccum = 0;
      }
    }

    // movement
    this.s += this.speed * dt;
    if (this.s >= this.route.total) {
      this.alive = false;
      Game.loseLife(this);
      return;
    }
    this.syncPos();
  }

  takeDamage(amount, opts = {}) {
    if (!this.alive) return;
    let remaining = amount;
    let color = opts.color || '#ffffff';
    if (this.shield > 0) {
      const absorbed = Math.min(this.shield, remaining);
      this.shield -= absorbed;
      remaining -= absorbed;
      color = '#9fd0ff';
      if (this.shield <= 0) {
        Effects.ring(this.x, this.y, this.radius + 4, 120, '#9fd0ff', 0.35);
        Effects.burst(this.x, this.y, '#9fd0ff', 8, 110, 2.5, 0.4);
      }
    }
    if (remaining > 0) this.hp -= remaining;
    this.flash = 0.09;
    this.dmgAccum += amount;
    this.dmgColor = color;
    this.dmgAccumT = 0.1;
    AudioSys.play('hit', { vol: 0.4 });
    if (this.hp <= 0) this.die();
  }

  applySlow(pct, dur) {
    if (pct >= this.slowPct) {
      this.slowPct = Math.min(0.85, pct);
      this.slowT = Math.max(this.slowT, dur);
    }
  }

  applyBurn(dps, dur) {
    this.burnDps = Math.min(dps * 3, this.burnDps + dps); // stacks, capped
    this.burnT = Math.max(this.burnT, dur);
  }

  die() {
    if (!this.alive) return;
    this.alive = false;
    if (this.dmgAccum >= 1) Effects.dmgText(this.x, this.y - this.radius, this.dmgAccum, this.dmgColor);

    Economy.add(this.reward, { x: this.x, y: this.y - 6 });
    Game.onEnemyKilled(this);
    Effects.deathBurst(this.x, this.y, this.def.color, !!this.def.boss);
    AudioSys.play(this.def.boss ? 'boss' : 'death', { vol: this.def.boss ? 1 : 0.7 });

    if (this.def.boss) {
      Effects.coinShower(this.x, this.y, 26);
      AudioSys.play('victory');
    }
    if (this.def.splits && !this.flying) {
      for (let i = 0; i < this.def.splits; i++) {
        Enemies.spawn('mini', this.wave, this.routeIdx, {
          s: Math.max(0, this.s - 6 - i * 14),
          hpScale: 0.55,
          reward: 3,
        });
      }
    }
  }

  /* ---------------- drawing ---------------- */
  draw(ctx) {
    const t = clamp(this.spawnT / 0.4, 0, 1);
    const scale = t < 1 ? easeOutBack(t) : 1;

    ctx.save();
    ctx.translate(this.x, this.y);

    // slow aura
    if (this.slowPct > 0) {
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = '#7fe9ff';
      ctx.beginPath();
      ctx.arc(0, 0, this.radius + 5, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    ctx.rotate(this.angle);
    ctx.scale(scale, scale);
    this.drawBody(ctx);

    // hit flash overlay
    if (this.flash > 0) {
      ctx.globalAlpha = clamp(this.flash / 0.09, 0, 1) * 0.75;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, this.radius + 1, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    this.drawBars(ctx);
  }

  drawBody(ctx) {
    const d = this.def, r = this.radius;
    ctx.lineWidth = 2;
    switch (this.type) {
      case 'mini': {
        ctx.fillStyle = d.color;
        ctx.strokeStyle = d.dark;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, TAU);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#1d2a12';
        ctx.beginPath(); ctx.arc(r * 0.42, -r * 0.3, 1.6, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.arc(r * 0.42, r * 0.3, 1.6, 0, TAU); ctx.fill();
        break;
      }
      case 'fast': {
        ctx.fillStyle = d.color;
        ctx.strokeStyle = d.dark;
        ctx.beginPath();
        ctx.moveTo(r * 1.3, 0);
        ctx.lineTo(-r * 0.9, -r * 0.85);
        ctx.lineTo(-r * 0.4, 0);
        ctx.lineTo(-r * 0.9, r * 0.85);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.beginPath(); ctx.arc(r * 0.45, 0, 2, 0, TAU); ctx.fill();
        break;
      }
      case 'tank': {
        ctx.fillStyle = d.dark;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = i / 6 * TAU + Math.PI / 6;
          ctx.lineTo(Math.cos(a) * (r + 2), Math.sin(a) * (r + 2));
        }
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = d.color;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = i / 6 * TAU + Math.PI / 6;
          ctx.lineTo(Math.cos(a) * (r - 2.5), Math.sin(a) * (r - 2.5));
        }
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = d.dark;
        ctx.strokeRect(-r * 0.45, -r * 0.45, r * 0.9, r * 0.9);
        break;
      }
      case 'shield': {
        ctx.fillStyle = d.color;
        ctx.strokeStyle = d.dark;
        ctx.beginPath(); ctx.arc(0, 0, r * 0.85, 0, TAU);
        ctx.fill(); ctx.stroke();
        if (this.shield > 0) {
          const spin = Game.time * 1.6;
          ctx.strokeStyle = 'rgba(150,210,255,0.9)';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          for (let i = 0; i < 6; i++) {
            const a0 = spin + i / 6 * TAU, a1 = a0 + TAU / 6 * 0.62;
            ctx.moveTo(Math.cos(a0) * (r + 3.5), Math.sin(a0) * (r + 3.5));
            ctx.arc(0, 0, r + 3.5, a0, a1);
          }
          ctx.stroke();
        }
        break;
      }
      case 'split': {
        ctx.fillStyle = d.color;
        ctx.strokeStyle = d.dark;
        ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU);
        ctx.fill(); ctx.stroke();
        const pulse = 1 + Math.sin(Game.time * 6 + this.wobbleP) * 0.12;
        ctx.fillStyle = d.dark;
        ctx.beginPath(); ctx.arc(-r * 0.32, -r * 0.28, r * 0.3 * pulse, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.arc(r * 0.1, r * 0.3, r * 0.3 * pulse, 0, TAU); ctx.fill();
        break;
      }
      case 'flying': {
        const flap = Math.sin(Game.time * 16 + this.wobbleP) * 0.5;
        ctx.fillStyle = 'rgba(255,225,140,0.75)';
        ctx.beginPath();
        ctx.moveTo(-r * 0.2, 0);
        ctx.quadraticCurveTo(-r * 0.5, -r * (1.5 + flap), r * 0.55, -r * (0.85 + flap));
        ctx.quadraticCurveTo(r * 0.05, -r * 0.25, -r * 0.2, 0);
        ctx.moveTo(-r * 0.2, 0);
        ctx.quadraticCurveTo(-r * 0.5, r * (1.5 + flap), r * 0.55, r * (0.85 + flap));
        ctx.quadraticCurveTo(r * 0.05, r * 0.25, -r * 0.2, 0);
        ctx.fill();
        ctx.fillStyle = this.def.color;
        ctx.strokeStyle = this.def.dark;
        ctx.beginPath();
        ctx.moveTo(r * 1.15, 0); ctx.lineTo(0, -r * 0.55);
        ctx.lineTo(-r * 0.9, 0); ctx.lineTo(0, r * 0.55);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        break;
      }
      case 'boss': {
        const spikes = 9;
        const pulse = 1 + Math.sin(Game.time * 3) * 0.05;
        ctx.fillStyle = 'rgba(255,70,70,0.18)';
        ctx.beginPath(); ctx.arc(0, 0, (r + 9) * pulse, 0, TAU); ctx.fill();
        ctx.fillStyle = d.dark;
        ctx.beginPath();
        for (let i = 0; i < spikes * 2; i++) {
          const a = i / (spikes * 2) * TAU;
          const rr = i % 2 === 0 ? r + 5 : r - 3;
          ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = d.color;
        ctx.beginPath(); ctx.arc(0, 0, r - 4, 0, TAU); ctx.fill();
        ctx.fillStyle = '#5e0f17';
        ctx.beginPath(); ctx.arc(r * 0.3, -r * 0.22, 2.8, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.arc(r * 0.3, r * 0.22, 2.8, 0, TAU); ctx.fill();
        // crown
        ctx.fillStyle = '#ffd35c';
        ctx.beginPath();
        ctx.moveTo(-r * 0.65, -r * 0.45); ctx.lineTo(-r * 0.2, -r * 0.78);
        ctx.lineTo(-r * 0.05, -r * 0.45); ctx.lineTo(0.18 * r, -r * 0.85);
        ctx.lineTo(r * 0.32, -r * 0.45);
        ctx.closePath(); ctx.fill();
        break;
      }
    }
  }

  drawBars(ctx) {
    if (this.hp >= this.maxHp && this.shield >= this.maxShield) return;
    const w = Math.max(20, this.radius * 2.4);
    const x = this.x - w / 2, y = this.y - this.radius - 9;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(x - 1, y - 1, w + 2, 5);
    const hpK = clamp(this.hp / this.maxHp, 0, 1);
    ctx.fillStyle = hpK > 0.5 ? '#58e87b' : hpK > 0.25 ? '#ffd35c' : '#ff5a6e';
    ctx.fillRect(x, y, w * hpK, 3);
    if (this.maxShield > 0 && this.shield > 0) {
      ctx.fillStyle = '#7fc4ff';
      ctx.fillRect(x, y - 3, w * clamp(this.shield / this.maxShield, 0, 1), 2);
    }
  }
}

/* ---------------- manager ---------------- */
const Enemies = {
  list: [],

  reset() { this.list.length = 0; },

  spawn(type, wave, routeIdx, opts = {}) {
    const e = new Enemy(type, wave, routeIdx, opts);
    this.list.push(e);
    if (!opts.quiet) {
      const p = MapGen.sample(e.route, e.s, { i: 0 });
      Effects.spawnPortalPulse(p.x, Math.max(10, p.y), e.def.boss ? '#ff7a7a' : '#8fe8ff');
    }
    return e;
  },

  update(dt) {
    const l = this.list;
    for (let i = l.length - 1; i >= 0; i--) {
      const e = l[i];
      if (e.alive) e.update(dt);
      if (!e.alive) l.splice(i, 1);
    }
  },

  /* layer: 'ground' | 'air' */
  draw(ctx, layer) {
    const air = layer === 'air';
    for (const e of this.list) {
      if (e.flying !== air) continue;
      if (air) {
        // drop shadow on the ground
        ctx.globalAlpha = 0.25;
        ctx.fillStyle = '#000';
        ctx.beginPath();
        ctx.ellipse(e.x + 7, e.y + 14, e.radius * 0.9, e.radius * 0.45, 0, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      e.draw(ctx);
    }
  },
};
