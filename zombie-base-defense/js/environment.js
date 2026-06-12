/* ============================================================================
 * Zombie Base Defense — environment.js
 * ----------------------------------------------------------------------------
 * Day/Night cycle (flips every few waves with a smooth visual transition; night
 * buffs enemies + boosts kill coins) and a Weather system (Rain, Storm, Fog,
 * Acid Rain, Heat Wave) with both visual overlays and real gameplay hooks:
 *   rain  → zombies slowed     fog  → tower range reduced
 *   acid  → DoT to all zombies storm→ random lightning strikes + slow
 *   heat  → fire damage boosted night → enemies stronger, more coins
 * Read by waves (isNight), combat (rangeMul/fireMul), zombies (zombieSpeedMul).
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD, U = ZBD.utils, C = ZBD.config;

  const WEATHERS = ['rain', 'storm', 'fog', 'acid', 'heat'];
  const LABEL = { clear: 'Clear', rain: '🌧 Rain', storm: '⛈ Storm', fog: '🌫 Fog', acid: '☣ Acid Rain', heat: '🔥 Heat Wave' };

  const env = {
    _night: false, trans: 0, weather: 'clear', weatherTimer: 0,
    drops: [], flash: 0, _acid: 0, _strike: 0,

    init() { this.reset(); },
    reset() { this._night = false; this.trans = 0; this.weather = 'clear'; this.weatherTimer = 18; this.flash = 0; this._acid = 0; this._strike = 2; this.drops = []; },

    isNight() { return this._night; },
    phaseName() { return this._night ? 'Night' : 'Day'; },
    weatherName() { return LABEL[this.weather] || 'Clear'; },
    zombieSpeedMul() { return this.weather === 'rain' ? 0.92 : this.weather === 'storm' ? 0.9 : 1; },
    rangeMul() { return this.weather === 'fog' ? 0.78 : 1; },
    fireMul() { return this.weather === 'heat' ? 1.3 : 1; },

    onWaveStart(wave) {
      const per = C.dayNight.wavesPerPhase;
      const night = Math.floor((wave - 1) / per) % 2 === 1;
      if (night !== this._night) { this._night = night; this.trans = C.dayNight.transition; }
      // roll weather each wave (clears between)
      if (wave >= 4 && U.chance(0.42)) { this.weather = U.pick(WEATHERS); this.weatherTimer = U.range(16, 32); ZBD.ui.hud && ZBD.ui.hud.toast(LABEL[this.weather], 'warn', 1600); }
      else { this.weather = 'clear'; }
    },

    update(dt) {
      if (this.trans > 0) this.trans -= dt;
      if (this.flash > 0) this.flash -= dt * 3;
      if (this.weather !== 'clear') {
        this.weatherTimer -= dt;
        if (this.weatherTimer <= 0) this.weather = 'clear';
        else this._weatherTick(dt);
      }
    },
    _weatherTick(dt) {
      const g = ZBD.game;
      if (this.weather === 'acid') {
        this._acid -= dt;
        if (this._acid <= 0) {
          this._acid = 0.4; const dps = (5 + g.wave * 0.4);
          for (let i = 0; i < g.zombies.length; i++) g.zombies[i].takeDamage(dps * 0.4, 'poison', { dot: true });
        }
      } else if (this.weather === 'storm') {
        this._strike -= dt;
        if (this._strike <= 0 && g.zombies.length) {
          this._strike = U.range(1.2, 2.2); this.flash = 0.6;
          const z = g.zombies[(Math.random() * g.zombies.length) | 0];
          ZBD.systems.combat.beam(z.x, z.y - 600, z.x, z.y, '#bfe0ff', 0.2, 4, 'rail');
          ZBD.systems.combat.areaDamage(z.x, z.y, 60, 30 + g.wave * 2, 'electric', {}, null);
          ZBD.systems.particles.explosion(z.x, z.y, 30, '#9fe6ff'); ZBD.renderer.shake(6, 0.2);
        }
      }
    },

    // screen-space overlay drawn after the world
    drawOverlay(ctx, W, H) {
      // night tint (eased by transition)
      let nightA = this._night ? 1 : 0;
      if (this.trans > 0) { const t = 1 - this.trans / C.dayNight.transition; nightA = this._night ? t : 1 - t; }
      if (nightA > 0.01) { ctx.fillStyle = 'rgba(8,14,40,' + (0.42 * nightA) + ')'; ctx.fillRect(0, 0, W, H); }

      if (this.weather === 'fog') { ctx.fillStyle = 'rgba(150,160,170,0.16)'; ctx.fillRect(0, 0, W, H); }
      else if (this.weather === 'heat') { ctx.fillStyle = 'rgba(255,120,40,0.06)'; ctx.fillRect(0, 0, W, H); }
      else if (this.weather === 'acid') { ctx.fillStyle = 'rgba(120,200,40,0.07)'; ctx.fillRect(0, 0, W, H); }

      if (this.weather === 'rain' || this.weather === 'storm') this._drawRain(ctx, W, H, this.weather === 'storm');
      if (this.flash > 0) { ctx.fillStyle = 'rgba(220,235,255,' + (this.flash * 0.5) + ')'; ctx.fillRect(0, 0, W, H); }
    },
    _drawRain(ctx, W, H, heavy) {
      const n = heavy ? 220 : 140;
      while (this.drops.length < n) this.drops.push({ x: Math.random() * W, y: Math.random() * H, l: 8 + Math.random() * 14, s: 600 + Math.random() * 400 });
      if (this.drops.length > n) this.drops.length = n;
      ctx.strokeStyle = heavy ? 'rgba(180,200,230,0.5)' : 'rgba(160,185,220,0.4)'; ctx.lineWidth = 1.2;
      ctx.beginPath();
      const dt = 1 / 60, sl = heavy ? 4 : 2;
      for (let i = 0; i < this.drops.length; i++) {
        const d = this.drops[i]; d.y += d.s * dt; d.x += sl;
        if (d.y > H) { d.y = -d.l; d.x = Math.random() * W; }
        ctx.moveTo(d.x, d.y); ctx.lineTo(d.x - sl, d.y - d.l);
      }
      ctx.stroke();
    },

    serialize() { return { night: this._night, weather: this.weather, wt: this.weatherTimer }; },
    load(s) { if (!s) return; this._night = !!s.night; this.weather = s.weather || 'clear'; this.weatherTimer = s.wt || 0; },
  };

  ZBD.environment = env;
})();
