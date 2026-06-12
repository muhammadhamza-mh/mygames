/* ============================================================================
 * Zombie Base Defense — entities/effects.js
 * Particle + FloatingText classes and the pooled ParticleSystem
 * (ZBD.systems.particles) with high-level spawn helpers used across the game:
 * blood, hits, explosions, expanding rings, smoke, sparks, muzzle flashes and
 * floating damage numbers. Quality-aware (caps + density scale).
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD, U = ZBD.utils;

  function Particle() { this.reset(); }
  Particle.prototype.reset = function () {
    this.x = this.y = this.vx = this.vy = 0;
    this.life = this.maxLife = 1; this.size = 2; this.grav = 0; this.drag = 1;
    this.color = '#fff'; this.additive = false; this.shape = 'circle'; this.spin = 0; this.rot = 0; this.fade = 1;
  };
  Particle.prototype.update = function (dt) {
    this.vy += this.grav * dt; this.vx *= Math.pow(this.drag, dt * 60); this.vy *= Math.pow(this.drag, dt * 60);
    this.x += this.vx * dt; this.y += this.vy * dt; this.rot += this.spin * dt; this.life -= dt;
    return this.life > 0;
  };

  function FloatingText() { this.x = this.y = 0; this.vy = -28; this.life = this.maxLife = 0.9; this.text = ''; this.color = '#fff'; this.size = 14; }

  const PS = {
    parts: [], texts: [],
    pool: null, tpool: null,
    init() {
      this.pool = new U.Pool(() => new Particle(), (p) => p.reset());
      this.tpool = new U.Pool(() => new FloatingText());
    },
    _q() {
      const q = (ZBD.game && ZBD.game.qx) || { particleScale: 1, maxParticles: 3000 };
      if (ZBD.game && ZBD.game.settings && ZBD.game.settings.particles === false) return { particleScale: q.particleScale * 0.15, maxParticles: q.maxParticles };
      return q;
    },
    clear() { this.parts.length = 0; this.texts.length = 0; },

    // ---- low-level emit ----
    emit(o) {
      const q = this._q();
      if (this.parts.length >= q.maxParticles) return null;
      const p = this.pool.obtain();
      p.x = o.x; p.y = o.y; p.vx = o.vx || 0; p.vy = o.vy || 0;
      p.life = p.maxLife = o.life || 0.6; p.size = o.size || 2; p.grav = o.grav || 0;
      p.drag = o.drag != null ? o.drag : 0.92; p.color = o.color || '#fff';
      p.additive = !!o.additive; p.shape = o.shape || 'circle'; p.spin = o.spin || 0; p.rot = o.rot || 0; p.fade = o.fade != null ? o.fade : 1;
      this.parts.push(p); return p;
    },
    burst(x, y, n, opts) {
      opts = opts || {}; n = Math.max(1, Math.round(n * this._q().particleScale));
      for (let i = 0; i < n; i++) {
        const a = opts.dir != null ? opts.dir + U.range(-(opts.spread || Math.PI), (opts.spread || Math.PI)) : U.rand() * U.TWO_PI;
        const sp = U.range(opts.spdMin || 30, opts.spdMax || 120);
        this.emit({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
          life: U.range(opts.lifeMin || 0.3, opts.lifeMax || 0.7), size: U.range(opts.sizeMin || 1.5, opts.sizeMax || 3.5),
          color: opts.color || '#fff', additive: opts.additive, grav: opts.grav || 0, drag: opts.drag, shape: opts.shape });
      }
    },

    // ---- high-level helpers ----
    blood(x, y, color) { this.burst(x, y, 7, { color: color || '#8a1f1f', spdMin: 20, spdMax: 130, sizeMin: 1.5, sizeMax: 3.5, lifeMin: 0.3, lifeMax: 0.6, grav: 220, drag: 0.9 }); },
    hit(x, y, color) { this.burst(x, y, 5, { color: color || '#ffd', spdMin: 40, spdMax: 160, sizeMin: 1, sizeMax: 2.4, lifeMin: 0.15, lifeMax: 0.35, additive: true }); },
    muzzle(x, y, dir, color) { this.burst(x, y, 4, { color: color || '#ffd27a', dir, spread: 0.4, spdMin: 120, spdMax: 260, sizeMin: 1.5, sizeMax: 3, lifeMin: 0.06, lifeMax: 0.16, additive: true }); },
    spark(x, y, dir, color) { this.burst(x, y, 6, { color: color || '#9fe6ff', dir, spread: 0.9, spdMin: 80, spdMax: 240, sizeMin: 1, sizeMax: 2.2, lifeMin: 0.1, lifeMax: 0.3, additive: true }); },
    smoke(x, y, color) { this.burst(x, y, 4, { color: color || 'rgba(120,120,120,0.5)', spdMin: 5, spdMax: 35, sizeMin: 4, sizeMax: 9, lifeMin: 0.6, lifeMax: 1.3, grav: -20, drag: 0.96, shape: 'smoke' }); },
    explosion(x, y, r, color) {
      color = color || '#ff7a3c';
      this.ring(x, y, r, color);
      this.burst(x, y, 18, { color, spdMin: 60, spdMax: r * 6, sizeMin: 2, sizeMax: 5, lifeMin: 0.25, lifeMax: 0.6, additive: true, drag: 0.88 });
      this.burst(x, y, 8, { color: '#ffe08a', spdMin: 30, spdMax: r * 3, sizeMin: 2, sizeMax: 6, lifeMin: 0.2, lifeMax: 0.5, additive: true });
      this.smoke(x, y); this.smoke(x + U.range(-8, 8), y + U.range(-8, 8));
      if (ZBD.renderer) ZBD.renderer.shake(Math.min(14, r * 0.12), 0.3);
    },
    ring(x, y, r, color) {
      const p = this.emit({ x, y, life: 0.4, size: 6, color: color || '#fff', additive: true, shape: 'ring', drag: 1 });
      if (p) { p._r0 = 4; p._r1 = r; }
    },
    poof(x, y, color) { this.burst(x, y, 6, { color: color || '#9bd04a', spdMin: 10, spdMax: 60, sizeMin: 3, sizeMax: 7, lifeMin: 0.4, lifeMax: 0.9, drag: 0.92, shape: 'smoke' }); },

    text(x, y, str, color, opts) {
      opts = opts || {};
      const t = this.tpool.obtain();
      t.x = x + (opts.jitter !== false ? U.range(-6, 6) : 0); t.y = y; t.vy = opts.vy || -34;
      t.life = t.maxLife = opts.life || 0.85; t.text = str; t.color = color || '#fff'; t.size = opts.size || 13;
      this.texts.push(t);
    },

    update(dt) {
      const P = this.parts;
      for (let i = P.length - 1; i >= 0; i--) {
        const p = P[i];
        if (p.shape === 'ring') { p.life -= dt; if (p.life <= 0) { this.pool.recycle(p); P[i] = P[P.length - 1]; P.pop(); } continue; }
        if (!p.update(dt)) { this.pool.recycle(p); P[i] = P[P.length - 1]; P.pop(); }
      }
      const Tx = this.texts;
      for (let i = Tx.length - 1; i >= 0; i--) {
        const t = Tx[i]; t.y += t.vy * dt; t.vy *= 0.92; t.life -= dt;
        if (t.life <= 0) { this.tpool.recycle(t); Tx[i] = Tx[Tx.length - 1]; Tx.pop(); }
      }
    },

    draw(ctx) {
      // non-additive first
      ctx.globalCompositeOperation = 'source-over';
      for (let pass = 0; pass < 2; pass++) {
        ctx.globalCompositeOperation = pass ? 'lighter' : 'source-over';
        const P = this.parts;
        for (let i = 0; i < P.length; i++) {
          const p = P[i]; if (!!p.additive !== !!pass) continue;
          const a = Math.max(0, (p.life / p.maxLife)) * p.fade;
          ctx.globalAlpha = a; ctx.fillStyle = p.color;
          if (p.shape === 'ring') {
            const t = 1 - p.life / p.maxLife, r = U.lerp(p._r0, p._r1, U.easeOutQuad(t));
            ctx.globalAlpha = a * (1 - t); ctx.strokeStyle = p.color; ctx.lineWidth = 3 * (1 - t) + 1;
            ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, U.TWO_PI); ctx.stroke();
          } else if (p.shape === 'smoke') {
            ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1 + (1 - p.life / p.maxLife)), 0, U.TWO_PI); ctx.fill();
          } else if (p.shape === 'square') {
            ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size); ctx.restore();
          } else {
            ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, U.TWO_PI); ctx.fill();
          }
        }
      }
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    },
    drawText(ctx) {
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (let i = 0; i < this.texts.length; i++) {
        const t = this.texts[i], a = U.clamp(t.life / t.maxLife, 0, 1);
        ctx.globalAlpha = a; ctx.font = 'bold ' + t.size + 'px system-ui, sans-serif';
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.strokeText(t.text, t.x, t.y);
        ctx.fillStyle = t.color; ctx.fillText(t.text, t.x, t.y);
      }
      ctx.globalAlpha = 1;
    },
    count() { return this.parts.length; },
  };

  ZBD.systems.particles = PS;
})();
