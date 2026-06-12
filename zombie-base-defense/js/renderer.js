/* ============================================================================
 * Zombie Base Defense — renderer.js
 * ----------------------------------------------------------------------------
 * Owns the camera (pan/zoom + world↔screen transforms), a pre-rendered static
 * map layer (terrain/obstacles/grid blitted each frame), entity draw order,
 * frustum culling, and screen shake. HUD/menus are DOM (drawn elsewhere).
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD, U = ZBD.utils, C = ZBD.config;

  const renderer = {
    canvas: null, ctx: null, dpr: 1, W: 0, H: 0,
    cam: { x: 0, y: 0, zoom: 1 },
    shakeMag: 0, shakeT: 0, sx: 0, sy: 0,
    staticCv: null, staticCtx: null,

    init(canvas) {
      this.canvas = canvas; this.ctx = canvas.getContext('2d');
      this.staticCv = document.createElement('canvas');
      this.staticCtx = this.staticCv.getContext('2d');
      this.cam.zoom = C.camera.defaultZoom;
      this.resize();
      U.on(window, 'resize', () => this.resize());
    },
    resize() {
      this.dpr = Math.min(2, window.devicePixelRatio || 1);
      const r = this.canvas.getBoundingClientRect();
      this.W = r.width; this.H = r.height;
      this.canvas.width = Math.round(this.W * this.dpr);
      this.canvas.height = Math.round(this.H * this.dpr);
    },
    buildStatic() {
      const map = ZBD.game.map;
      this.staticCv.width = C.worldW; this.staticCv.height = C.worldH;
      map.drawStatic(this.staticCtx);
    },

    /* --------------------------------------------------------- camera ----- */
    clampCam() {
      this.cam.zoom = U.clamp(this.cam.zoom, C.camera.minZoom, C.camera.maxZoom);
      this.cam.x = U.clamp(this.cam.x, 0, C.worldW);
      this.cam.y = U.clamp(this.cam.y, 0, C.worldH);
    },
    centerOn(x, y) { this.cam.x = x; this.cam.y = y; this.clampCam(); },
    panBy(dxScreen, dyScreen) { this.cam.x -= dxScreen / this.cam.zoom; this.cam.y -= dyScreen / this.cam.zoom; this.clampCam(); },
    zoomBy(factor, sx, sy) {
      const before = this.screenToWorld(sx, sy);
      this.cam.zoom = U.clamp(this.cam.zoom * factor, C.camera.minZoom, C.camera.maxZoom);
      const after = this.screenToWorld(sx, sy);
      this.cam.x += before.x - after.x; this.cam.y += before.y - after.y; this.clampCam();
    },
    screenToWorld(sx, sy) {
      return { x: (sx - this.W / 2 - this.sx) / this.cam.zoom + this.cam.x, y: (sy - this.H / 2 - this.sy) / this.cam.zoom + this.cam.y };
    },
    worldToScreen(wx, wy) {
      return { x: (wx - this.cam.x) * this.cam.zoom + this.W / 2 + this.sx, y: (wy - this.cam.y) * this.cam.zoom + this.H / 2 + this.sy };
    },
    shake(mag, dur) { if (mag > this.shakeMag) { this.shakeMag = mag; this.shakeT = dur; } },

    /* ---------------------------------------------------------- render ---- */
    render(dt) {
      const ctx = this.ctx, g = ZBD.game;
      // shake decay
      if (this.shakeT > 0) {
        this.shakeT -= dt; const m = this.shakeMag * Math.max(0, this.shakeT);
        this.sx = U.range(-m, m); this.sy = U.range(-m, m);
        if (this.shakeT <= 0) { this.shakeMag = 0; this.sx = this.sy = 0; }
      }
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.fillStyle = C.theme.bg0; ctx.fillRect(0, 0, this.W, this.H);

      ctx.save();
      ctx.translate(this.W / 2 + this.sx, this.H / 2 + this.sy);
      ctx.scale(this.cam.zoom, this.cam.zoom);
      ctx.translate(-this.cam.x, -this.cam.y);

      // view rect (for culling)
      const halfW = (this.W / 2) / this.cam.zoom, halfH = (this.H / 2) / this.cam.zoom, mg = 40;
      const vx0 = this.cam.x - halfW - mg, vy0 = this.cam.y - halfH - mg, vx1 = this.cam.x + halfW + mg, vy1 = this.cam.y + halfH + mg;
      const vis = (e, r) => e.x + (r || 0) >= vx0 && e.x - (r || 0) <= vx1 && e.y + (r || 0) >= vy0 && e.y - (r || 0) <= vy1;

      // static world
      ctx.drawImage(this.staticCv, 0, 0);
      this._drawSpawns(ctx, g.map);

      // walls, towers, core, mines, zombies
      for (let i = 0; i < g.walls.length; i++) if (vis(g.walls[i], C.tile)) g.walls[i].draw(ctx);
      for (let i = 0; i < g.towers.length; i++) if (vis(g.towers[i], C.tile)) g.towers[i].draw(ctx);
      if (g.core) g.core.draw(ctx);
      for (let i = 0; i < g.mines.length; i++) { const m = g.mines[i]; if (vis(m, 20)) this._drawMine(ctx, m); }
      for (let i = 0; i < g.zombies.length; i++) if (vis(g.zombies[i], g.zombies[i].size + 6)) g.zombies[i].draw(ctx);

      // selected tower range
      if (g.selected && g.selected.kind === 'tower') g.selected.drawRange(ctx);

      // combat (fields, beams, projectiles) + particles
      ZBD.systems.combat.draw(ctx);
      ZBD.systems.particles.draw(ctx);
      ZBD.systems.abilities && ZBD.systems.abilities.draw && ZBD.systems.abilities.draw(ctx);

      // build ghost
      ZBD.systems.build.draw(ctx);

      // floating damage text (drawn in world space, screen-sized font)
      ZBD.systems.particles.drawText(ctx);

      ctx.restore();

      // screen-space overlays
      if (ZBD.environment && ZBD.environment.drawOverlay) ZBD.environment.drawOverlay(ctx, this.W, this.H);
      this._vignette(ctx);
    },
    _drawSpawns(ctx, map) {
      const t = performance.now() / 400;
      const spt = (C.spawnProtectTiles || 3) * C.tile;
      for (const s of map.spawnPoints) {
        const pulse = 0.4 + 0.3 * Math.sin(t + s.tx);
        // Spawn portal glow
        ctx.strokeStyle = U.rgba(C.theme.danger, 0.4 + pulse * 0.3); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(s.x, s.y, C.tile * 0.5 + pulse * 6, 0, U.TWO_PI); ctx.stroke();
        ctx.fillStyle = U.rgba(C.theme.danger, 0.12); ctx.beginPath(); ctx.arc(s.x, s.y, C.tile * 0.5, 0, U.TWO_PI); ctx.fill();
        // Spawn exclusion zone (always shown, subtle)
        ctx.strokeStyle = U.rgba(C.theme.danger, 0.14 + pulse * 0.06); ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 5]); ctx.beginPath(); ctx.arc(s.x, s.y, spt, 0, U.TWO_PI); ctx.stroke(); ctx.setLineDash([]);
      }
    },
    _drawMine(ctx, mine) {
      const d = mine.def, t = performance.now() / 800;
      const pulse = 0.65 + 0.35 * Math.sin(t + mine.x * 0.008);
      ctx.save();
      ctx.shadowBlur = 10; ctx.shadowColor = d.glow;
      // outer pulse ring
      ctx.strokeStyle = U.rgba(d.glow, 0.45 * pulse); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(mine.x, mine.y, 15 + pulse * 2, 0, U.TWO_PI); ctx.stroke();
      // disc body
      const grad = ctx.createRadialGradient(mine.x, mine.y - 3, 1, mine.x, mine.y, 10);
      grad.addColorStop(0, U.rgba(d.glow, 0.95)); grad.addColorStop(1, U.rgba(d.color, 0.75));
      ctx.fillStyle = grad; ctx.shadowBlur = 6;
      ctx.beginPath(); ctx.arc(mine.x, mine.y, 10, 0, U.TWO_PI); ctx.fill();
      // center dot
      ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.shadowBlur = 4; ctx.shadowColor = '#fff';
      ctx.beginPath(); ctx.arc(mine.x, mine.y, 2.5, 0, U.TWO_PI); ctx.fill();
      ctx.shadowBlur = 0; ctx.restore();
    },

    _vignette(ctx) {
      const g = ctx.createRadialGradient(this.W / 2, this.H / 2, Math.min(this.W, this.H) * 0.3, this.W / 2, this.H / 2, Math.max(this.W, this.H) * 0.7);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.4)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, this.W, this.H);
    },
  };

  ZBD.renderer = renderer;
})();
