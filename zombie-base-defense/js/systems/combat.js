/* ============================================================================
 * Zombie Base Defense — systems/combat.js
 * ----------------------------------------------------------------------------
 * The combat core. Owns projectiles (pooled), a uniform spatial grid for fast
 * target/AoE queries, tower target acquisition, every projectile & hitscan
 * behaviour (bullet, rocket, mortar, plasma, freeze, poison, acid, nuke,
 * flame-cone, tesla-chain, laser, railgun-pierce, quantum-multi), status-effect
 * application, splash & lingering radiation fields, and transient beam visuals.
 * Towers call combat.fire(tower,target); the game loop calls combat.update/draw.
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD, U = ZBD.utils, C = ZBD.config;

  const DMG_COLOR = { physical: '#ffffff', fire: '#ff7a3c', explosive: '#ffb347', electric: '#9fe6ff', freeze: '#bfeaff', poison: '#b6ff3c', energy: '#e0a0ff' };

  /* ----------------------------------------------------------- Projectile -- */
  function Projectile() { this.reset(); }
  Projectile.prototype.reset = function () {
    this.alive = false; this.mode = 'home'; this.kind = 'bullet';
    this.x = this.y = this.sx = this.sy = this.tx = this.ty = 0; this.vx = this.vy = 0;
    this.speed = 400; this.t = 0; this.dur = 1; this.arc = 0;
    this.dmg = 0; this.type = 'physical'; this.splash = 0; this.owner = null; this.target = null;
    this.fx = null; this.life = 2; this.color = '#fff'; this.r = 3;
  };

  const combat = {
    projPool: null, projs: [], beams: [], fields: [],
    grid: { cell: 56, cols: 0, rows: 0, b: null },

    init() {
      this.projPool = new U.Pool(() => new Projectile(), (p) => p.reset());
      const cell = this.grid.cell;
      this.grid.cols = Math.ceil(C.worldW / cell) + 1;
      this.grid.rows = Math.ceil(C.worldH / cell) + 1;
      this.grid.b = new Array(this.grid.cols * this.grid.rows);
      for (let i = 0; i < this.grid.b.length; i++) this.grid.b[i] = [];
    },
    clear() { this.projs.length = 0; this.beams.length = 0; this.fields.length = 0; },

    /* -------------------------------------------------------- spatial grid - */
    buildGrid(zombies) {
      const g = this.grid; for (let i = 0; i < g.b.length; i++) g.b[i].length = 0;
      for (let i = 0; i < zombies.length; i++) {
        const z = zombies[i]; if (!z.alive) continue;
        if (z.flags && z.flags.invisible) z.detected = false;
        const cx = U.clamp((z.x / g.cell) | 0, 0, g.cols - 1), cy = U.clamp((z.y / g.cell) | 0, 0, g.rows - 1);
        g.b[cy * g.cols + cx].push(z);
      }
    },
    queryCircle(x, y, r, cb) {
      const g = this.grid, r2 = r * r;
      const x0 = U.clamp(((x - r) / g.cell) | 0, 0, g.cols - 1), x1 = U.clamp(((x + r) / g.cell) | 0, 0, g.cols - 1);
      const y0 = U.clamp(((y - r) / g.cell) | 0, 0, g.rows - 1), y1 = U.clamp(((y + r) / g.cell) | 0, 0, g.rows - 1);
      for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
        const bucket = g.b[cy * g.cols + cx];
        for (let i = 0; i < bucket.length; i++) { const z = bucket[i]; if (z.alive && U.dist2(x, y, z.x, z.y) <= r2) cb(z); }
      }
    },

    /* ------------------------------------------------------- acquire target - */
    acquire(tower) {
      let best = null, bestScore = -Infinity, mode = tower.targeting;
      const map = ZBD.game.map, minR2 = tower.minRange * tower.minRange;
      const range = tower.range * (ZBD.environment ? ZBD.environment.rangeMul() : 1);
      this.queryCircle(tower.x, tower.y, range, (z) => {
        const d2 = U.dist2(tower.x, tower.y, z.x, z.y);
        if (minR2 && d2 < minR2) return;
        if (z.flags.invisible) {
          const det = z.flags.detect || 0;
          if (Math.sqrt(d2) > det) return; // can't see it yet
          z.detected = true;
        }
        let score;
        switch (mode) {
          case 'closest': score = -d2; break;
          case 'strongest': score = z.hp; break;
          case 'weakest': score = -z.hp; break;
          case 'last': { const i = map.idx((z.x / C.tile) | 0, (z.y / C.tile) | 0); score = map.dist[i] || 0; break; }
          default: { const i = map.idx((z.x / C.tile) | 0, (z.y / C.tile) | 0); score = -(map.dist[i] || 0); } // 'first'
        }
        if (score > bestScore) { bestScore = score; best = z; }
      });
      return best;
    },

    /* --------------------------------------------------------------- fire --- */
    fire(tower, target) {
      const d = tower.def, P = ZBD.systems.particles;
      const bx = tower.x + Math.cos(tower.angle) * C.tile * 0.42, by = tower.y + Math.sin(tower.angle) * C.tile * 0.42;
      const fx = this._payload(tower);
      ZBD.audio && ZBD.audio.towerFire && ZBD.audio.towerFire(d.id);

      switch (d.proj) {
        case 'bullet': case 'rocket': case 'plasma': case 'freeze': case 'poison': case 'acid':
          P.muzzle(bx, by, tower.angle, d.glow);
          this._spawnHoming(tower, target, bx, by, fx); break;
        case 'mortar': case 'nuke':
          P.muzzle(bx, by, tower.angle, d.glow);
          this._spawnBallistic(tower, target, bx, by, fx); break;
        case 'flame': this._flameCone(tower, target, fx); break;
        case 'tesla': this._teslaChain(tower, target, fx); break;
        case 'laser': this._laser(tower, target, fx); break;
        case 'rail': this._rail(tower, target, fx); break;
        case 'quantum': this._quantum(tower, target, fx); break;
      }
    },

    // gather a tower's on-hit effect payload
    _payload(t) {
      return { slow: t.slow, burn: t.burn, poison: t.poison, armorShred: t.armorShred, radiation: t.radiation,
        ignoreArmor: t.def.ignoreArmor, bonusShield: t.def.bonusShield, crit: t.crit, critMul: t.critMul };
    },

    _projColor(kind) {
      switch (kind) {
        case 'rocket': return '#ff7a3c'; case 'plasma': return '#e0a0ff'; case 'freeze': return '#bfeaff';
        case 'poison': return '#b6ff3c'; case 'acid': return '#d8ff6a'; case 'mortar': return '#ffcf5c'; case 'nuke': return '#ffd27a';
        default: return '#ffe08a';
      }
    },
    _spawnHoming(tower, target, bx, by, fx) {
      const p = this.projPool.obtain(); p.alive = true; p.mode = 'home'; p.kind = tower.def.proj;
      p.x = bx; p.y = by; p.target = target; p.tx = target.x; p.ty = target.y;
      p.speed = tower.projSpeed; p.dmg = this._roll(tower); p.type = tower.def.dmgType;
      p.splash = tower.splash; p.owner = tower; p.fx = fx; p.life = 3; p.color = this._projColor(p.kind);
      p.r = p.kind === 'rocket' ? 4 : p.kind === 'plasma' ? 5 : 3;
      this.projs.push(p);
    },
    _spawnBallistic(tower, target, bx, by, fx) {
      const p = this.projPool.obtain(); p.alive = true; p.mode = 'ballistic'; p.kind = tower.def.proj;
      p.sx = bx; p.sy = by; p.x = bx; p.y = by; p.tx = target.x; p.ty = target.y;
      const dist = U.dist(bx, by, target.x, target.y);
      p.dur = Math.max(0.35, dist / tower.projSpeed); p.t = 0; p.arc = Math.min(120, dist * 0.35);
      p.dmg = this._roll(tower); p.type = tower.def.dmgType; p.splash = tower.splash; p.owner = tower; p.fx = fx;
      p.color = this._projColor(p.kind); p.r = p.kind === 'nuke' ? 7 : 5;
      this.projs.push(p);
    },
    _roll(tower) {
      let dmg = tower.damage;
      if (tower.crit && U.rand() < tower.crit) dmg *= tower.critMul, tower._lastCrit = true; else tower._lastCrit = false;
      return dmg;
    },

    /* ---------------- hitscan weapons ---------------- */
    _flameCone(tower, target, fx) {
      const half = (tower.def.cone || 0.5) * (1 + (tower.level - 1) * 0.06), range = tower.range, base = tower.angle;
      this.queryCircle(tower.x, tower.y, range, (z) => {
        const a = U.angle(tower.x, tower.y, z.x, z.y); let da = Math.abs(((a - base + Math.PI) % U.TWO_PI) - Math.PI);
        if (da <= half) this.damage(z, tower.damage, tower.def.dmgType, fx, tower);
      });
      // visual: stream of fire particles
      const P = ZBD.systems.particles;
      for (let i = 0; i < 5; i++) { const a = base + U.range(-half, half), dd = U.range(range * 0.3, range); P.emit({ x: tower.x + Math.cos(a) * 14, y: tower.y + Math.sin(a) * 14, vx: Math.cos(a) * 260, vy: Math.sin(a) * 260, life: dd / 300, size: U.range(3, 6), color: i % 2 ? '#ff9a3c' : '#ffd27a', additive: true, drag: 0.96 }); }
    },
    _teslaChain(tower, target, fx) {
      const hits = [target]; let cur = target, dmg = tower.damage, falloff = tower.def.chainFalloff || 0.82;
      this.beam(tower.x, tower.y, target.x, target.y, '#9fe6ff', 0.12, 3, 'arc');
      this.damage(target, dmg, 'electric', fx, tower);
      for (let c = 0; c < tower.chain; c++) {
        let next = null, nd = 150 * 150;
        this.queryCircle(cur.x, cur.y, 150, (z) => { if (hits.indexOf(z) >= 0) return; const d2 = U.dist2(cur.x, cur.y, z.x, z.y); if (d2 < nd) { nd = d2; next = z; } });
        if (!next) break;
        dmg *= falloff;
        this.beam(cur.x, cur.y, next.x, next.y, '#9fe6ff', 0.12, 2.5, 'arc');
        this.damage(next, dmg, 'electric', fx, tower); hits.push(next); cur = next;
      }
    },
    _laser(tower, target, fx) {
      const dmg = tower.damage * (tower.ramp || 1);
      this.beam(tower.x, tower.y, target.x, target.y, tower.def.glow, 0.09, 2.5 + (tower.ramp || 1), 'laser');
      this.damage(target, dmg, 'energy', fx, tower);
      ZBD.systems.particles.hit(target.x, target.y, tower.def.glow);
    },
    _rail(tower, target, fx) {
      const a = U.angle(tower.x, tower.y, target.x, target.y), len = tower.range;
      const ex = tower.x + Math.cos(a) * len, ey = tower.y + Math.sin(a) * len;
      this.beam(tower.x, tower.y, ex, ey, '#bfe0ff', 0.18, 4, 'rail');
      // hit everything within a thin corridor of the line
      const w = 18;
      this.queryCircle((tower.x + ex) / 2, (tower.y + ey) / 2, len / 2 + 30, (z) => {
        const d = this._distToSeg(z.x, z.y, tower.x, tower.y, ex, ey);
        if (d < w + z.size) this.damage(z, tower.damage, 'physical', fx, tower);
      });
      if (ZBD.renderer) ZBD.renderer.shake(4, 0.15);
    },
    _quantum(tower, target, fx) {
      const picks = []; const seen = [];
      this.queryCircle(tower.x, tower.y, tower.range, (z) => seen.push(z));
      seen.sort((a, b) => b.hp - a.hp);
      const n = Math.min(tower.multi, seen.length);
      for (let i = 0; i < n; i++) {
        const z = seen[i]; picks.push(z);
        this.beam(tower.x, tower.y, z.x, z.y, tower.def.glow, 0.14, 2.5, 'laser');
        this.damage(z, tower.damage, 'energy', Object.assign({ ignoreArmor: true }, fx), tower);
        ZBD.systems.particles.spark(z.x, z.y, 0, tower.def.glow);
      }
    },

    /* ----------------------------------------------- damage application ---- */
    damage(z, dmg, type, fx, owner) {
      if (!z || !z.alive) return;
      fx = fx || {};
      if (type === 'fire' && ZBD.environment) dmg *= ZBD.environment.fireMul();
      if (fx.bonusShield && z.flags && z.flags.shield) dmg *= fx.bonusShield;
      const dealt = z.takeDamage(dmg, type, { ignoreArmor: fx.ignoreArmor });
      if (owner) { owner.damageDealt += dealt; }
      const g = ZBD.game; g.stats.damageDone += dealt;
      // status effects
      if (fx.slow) z.applySlow(fx.slow.factor, fx.slow.dur);
      if (fx.burn) z.applyBurn(fx.burn.dps, fx.burn.dur);
      if (fx.poison) z.applyPoison(fx.poison.dps, fx.poison.dur, fx.poison.maxStacks);
      if (fx.armorShred) z.applyShred(fx.armorShred.amount, fx.armorShred.dur);
      // fx: damage number (throttled for small hits to limit spam)
      const big = dealt >= 20 || (owner && owner._lastCrit);
      if (big || U.rand() < 0.5) ZBD.systems.particles.text(z.x, z.y - z.size, (owner && owner._lastCrit ? '✷' : '') + U.fmt(dealt), DMG_COLOR[type] || '#fff', { size: big ? 15 : 12 });
      ZBD.systems.particles.hit(z.x, z.y, DMG_COLOR[type] || '#fff');
      if (!z.alive && owner) owner.kills++;
    },
    areaDamage(x, y, r, dmg, type, fx, owner) {
      this.queryCircle(x, y, r, (z) => {
        const falloff = 1 - 0.45 * (U.dist(x, y, z.x, z.y) / r);
        this.damage(z, dmg * falloff, type, fx, owner);
      });
    },

    /* ------------------------------------------------------------ beams ---- */
    beam(x1, y1, x2, y2, color, life, width, style) { this.beams.push({ x1, y1, x2, y2, color, life, maxLife: life, width, style }); },
    addField(x, y, r, dps, dur, type, owner) { if (this.fields.length < 40) this.fields.push({ x, y, r, dps, timer: dur, type: type || 'fire', owner }); },

    _distToSeg(px, py, ax, ay, bx, by) {
      const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
      let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0; t = U.clamp(t, 0, 1);
      return U.dist(px, py, ax + dx * t, ay + dy * t);
    },

    /* ----------------------------------------------------------- update ---- */
    update(dt) {
      const P = this.projs;
      for (let i = P.length - 1; i >= 0; i--) {
        const p = P[i]; let impact = false;
        if (p.mode === 'ballistic') {
          p.t += dt / p.dur;
          p.x = U.lerp(p.sx, p.tx, p.t); p.y = U.lerp(p.sy, p.ty, p.t);
          if (p.t >= 1) impact = true;
        } else { // homing
          if (p.target && p.target.alive) { p.tx = p.target.x; p.ty = p.target.y; }
          const a = U.angle(p.x, p.y, p.tx, p.ty), step = p.speed * dt;
          const d = U.dist(p.x, p.y, p.tx, p.ty);
          if (d <= step + 4) { p.x = p.tx; p.y = p.ty; impact = true; }
          else { p.x += Math.cos(a) * step; p.y += Math.sin(a) * step; }
          if (p.kind === 'rocket' || p.kind === 'nuke') ZBD.systems.particles.emit({ x: p.x, y: p.y, life: 0.25, size: 3, color: '#ff9a3c', additive: true, vx: U.range(-10, 10), vy: U.range(-10, 10) });
          p.life -= dt; if (p.life <= 0) impact = true;
        }
        if (impact) { this._impact(p); this.projPool.recycle(p); P[i] = P[P.length - 1]; P.pop(); }
      }
      // beams decay
      for (let i = this.beams.length - 1; i >= 0; i--) { const b = this.beams[i]; b.life -= dt; if (b.life <= 0) { this.beams[i] = this.beams[this.beams.length - 1]; this.beams.pop(); } }
      // mine trigger check
      const mines = ZBD.game.mines;
      if (mines.length) {
        const zombies = ZBD.game.zombies;
        for (let mi = mines.length - 1; mi >= 0; mi--) {
          const mine = mines[mi];
          for (let zi = 0; zi < zombies.length; zi++) {
            const z = zombies[zi]; if (!z.alive) continue;
            if (U.dist(mine.x, mine.y, z.x, z.y) < mine.def.triggerR + z.size * 0.5) {
              this._detonateMine(mine);
              mines[mi] = mines[mines.length - 1]; mines.pop();
              break;
            }
          }
        }
      }
      // lingering fields (radiation etc.)
      for (let i = this.fields.length - 1; i >= 0; i--) {
        const f = this.fields[i]; f.timer -= dt;
        this.areaDamage(f.x, f.y, f.r, f.dps * dt, f.type, { dot: true }, f.owner);
        if (Math.random() < 0.3) ZBD.systems.particles.emit({ x: f.x + U.range(-f.r, f.r), y: f.y + U.range(-f.r, f.r), life: 0.5, size: 3, color: f.type === 'fire' ? '#7aff7a' : '#b6ff3c', additive: true, vy: -20 });
        if (f.timer <= 0) { this.fields[i] = this.fields[this.fields.length - 1]; this.fields.pop(); }
      }
    },
    _detonateMine(mine) {
      const d = mine.def, P = ZBD.systems.particles;
      P.explosion(mine.x, mine.y, d.radius * 0.55, d.glow);
      if (ZBD.renderer) ZBD.renderer.shake(d.type === 'explosive' ? 7 : 3, 0.22);
      ZBD.audio && ZBD.audio.sfx && ZBD.audio.sfx(d.type === 'explosive' ? 'explode' : 'hit');
      const fx = {};
      if (d.slow) fx.slow = d.slow;
      if (d.poison) fx.poison = d.poison;
      this.areaDamage(mine.x, mine.y, d.radius, d.damage, d.type, fx, null);
    },

    _impact(p) {
      const P = ZBD.systems.particles;
      if (p.splash > 0) {
        P.explosion(p.x, p.y, p.splash * (p.kind === 'nuke' ? 1.2 : 0.6), this._projColor(p.kind));
        this.areaDamage(p.x, p.y, p.splash, p.dmg, p.type, p.fx, p.owner);
        if (p.fx && p.fx.slow) this.queryCircle(p.x, p.y, p.splash, (z) => z.applySlow(p.fx.slow.factor, p.fx.slow.dur));
        if (p.fx && p.fx.radiation) this.addField(p.x, p.y, p.fx.radiation.r, p.fx.radiation.dps, p.fx.radiation.dur, 'poison', p.owner);
      } else {
        if (p.target && p.target.alive) this.damage(p.target, p.dmg, p.type, p.fx, p.owner);
        else { P.hit(p.x, p.y, this._projColor(p.kind)); this.areaDamage(p.x, p.y, 10, p.dmg, p.type, p.fx, p.owner); }
      }
      if (p.kind === 'nuke' && ZBD.renderer) ZBD.renderer.shake(20, 0.5);
    },

    /* ------------------------------------------------------------- draw ---- */
    draw(ctx) {
      // fields
      for (let i = 0; i < this.fields.length; i++) {
        const f = this.fields[i], a = U.clamp(f.timer / 1.5, 0, 0.5);
        ctx.globalAlpha = a; ctx.fillStyle = f.type === 'fire' ? '#7aff7a' : '#b6ff3c';
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, U.TWO_PI); ctx.fill();
      }
      ctx.globalAlpha = 1;
      // beams
      ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
      for (let i = 0; i < this.beams.length; i++) {
        const b = this.beams[i], a = b.life / b.maxLife;
        ctx.globalAlpha = a; ctx.strokeStyle = b.color; ctx.lineWidth = b.width * 2.2; ctx.globalAlpha = a * 0.3;
        ctx.beginPath(); ctx.moveTo(b.x1, b.y1);
        if (b.style === 'arc') this._jagged(ctx, b.x1, b.y1, b.x2, b.y2); else ctx.lineTo(b.x2, b.y2);
        ctx.stroke();
        ctx.globalAlpha = a; ctx.lineWidth = b.width; ctx.strokeStyle = '#fff';
        ctx.beginPath(); ctx.moveTo(b.x1, b.y1);
        if (b.style === 'arc') this._jagged(ctx, b.x1, b.y1, b.x2, b.y2); else ctx.lineTo(b.x2, b.y2);
        ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
      // projectiles
      for (let i = 0; i < this.projs.length; i++) {
        const p = this.projs[i];
        let dy = 0;
        if (p.mode === 'ballistic') { dy = -Math.sin(Math.PI * p.t) * p.arc; ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 0.7, 0, U.TWO_PI); ctx.fill(); }
        const py = p.y + dy;
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, py, p.r * 1.6, 0, U.TWO_PI); ctx.globalAlpha = 0.5; ctx.fill(); ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(p.x, py, p.r * 0.7, 0, U.TWO_PI); ctx.fill();
      }
    },
    _jagged(ctx, x1, y1, x2, y2) {
      const seg = 5, dx = (x2 - x1) / seg, dy = (y2 - y1) / seg;
      for (let i = 1; i < seg; i++) { const j = (Math.random() - 0.5) * 12; ctx.lineTo(x1 + dx * i - dy / U.dist(0, 0, dx, dy) * j, y1 + dy * i + dx / U.dist(0, 0, dx, dy) * j); }
      ctx.lineTo(x2, y2);
    },
    count() { return this.projs.length; },
  };

  ZBD.systems.combat = combat;
})();
