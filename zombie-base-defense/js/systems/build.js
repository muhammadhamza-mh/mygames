/* ============================================================================
 * Zombie Base Defense — systems/build.js
 * Placement of towers & walls (grid-snapped ghost preview, affordability and
 * unlock validation), selling (partial refund) and upgrading. Building changes
 * the walkable grid, so every placement/removal recomputes the flow field.
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD, U = ZBD.utils, C = ZBD.config;

  const build = {
    mode: null,                         // { kind:'tower'|'wall', id }
    ghost: { tx: 0, ty: 0, valid: false, show: false },

    setBuild(kind, id) {
      if (this.mode && this.mode.kind === kind && this.mode.id === id) { this.cancel(); return; }
      this.mode = { kind, id }; this.ghost.show = true; ZBD.game.deselect();
      ZBD.audio && ZBD.audio.sfx && ZBD.audio.sfx('click');
    },
    cancel() { this.mode = null; this.ghost.show = false; },

    defFor(mode) {
      if (mode.kind === 'wall') return ZBD.data.wallById[mode.id];
      if (mode.kind === 'mine') return C.mineById[mode.id];
      return ZBD.data.towerById[mode.id];
    },
    costFor(mode) { return this.defFor(mode).cost; },

    isUnlocked(def, kind) {
      if (kind === 'wall') return true;
      const g = ZBD.game;
      if (g.unlocks && g.unlocks[def.id]) return true;
      return (g.maxWave || 0) >= ((def.unlock && def.unlock.wave) || 0);
    },

    updateGhost(wx, wy) {
      if (!this.mode) { this.ghost.show = false; return; }
      const t = ZBD.game.map.worldToTile(wx, wy);
      this.ghost.tx = t.tx; this.ghost.ty = t.ty; this.ghost.show = true;
      this.ghost.valid = this.canPlace(t.tx, t.ty);
    },
    _nearSpawn(tx, ty) {
      const spt = C.spawnProtectTiles || 3;
      for (const sp of ZBD.game.map.spawnPoints) {
        const dx = tx - sp.tx, dy = ty - sp.ty;
        if (Math.sqrt(dx * dx + dy * dy) < spt) return true;
      }
      return false;
    },
    canPlace(tx, ty) {
      if (!this.mode) return false;
      const map = ZBD.game.map;
      if (!map.isBuildable(tx, ty)) return false;
      if (this._nearSpawn(tx, ty)) return false;
      const def = this.defFor(this.mode);
      if (!this.isUnlocked(def, this.mode.kind)) return false;
      return ZBD.systems.economy.canAfford(def.cost);
    },

    placeAt(tx, ty) {
      if (!this.canPlace(tx, ty)) {
        if (this.mode && !ZBD.systems.economy.canAfford(this.defFor(this.mode).cost)) ZBD.ui.hud && ZBD.ui.hud.toast('Not enough resources', 'bad');
        return false;
      }
      const g = ZBD.game, def = this.defFor(this.mode);
      // Mines: lightweight placement, no grid modification
      if (this.mode.kind === 'mine') {
        ZBD.systems.economy.spend(def.cost);
        g.spawnMine(tx, ty, def);
        const c = g.map.tileCenter(tx, ty);
        ZBD.systems.particles.poof(c.x, c.y, def.glow);
        ZBD.audio && ZBD.audio.sfx && ZBD.audio.sfx('build');
        return true;
      }
      ZBD.systems.economy.spend(def.cost);
      let ent;
      if (this.mode.kind === 'wall') { ent = new ZBD.Wall(tx, ty, def.index); g.walls.push(ent); }
      else { ent = new ZBD.Tower(tx, ty, def.id); g.towers.push(ent); g.stats.towersBuilt++; }
      g.map.setBuilding(tx, ty, ent);
      g.map.recomputeFlow();
      ZBD.systems.particles.poof(ent.x, ent.y, '#9fe6ff');
      ZBD.audio && ZBD.audio.sfx && ZBD.audio.sfx('build');
      ZBD.systems.achievements && ZBD.systems.achievements.check && ZBD.systems.achievements.check();
      return true;
    },

    sell(b) {
      const g = ZBD.game, m = g.mods, refund = (m.sellRefund != null ? m.sellRefund : C.economy.sellRefund);
      ZBD.systems.economy.refund(Math.floor((b.invested || 0) * refund), Math.floor((b.investedSteel || 0) * refund));
      g.removeBuilding(b);
      if (g.selected === b) g.deselect();
      ZBD.systems.particles.poof(b.x, b.y, '#ffce54');
      ZBD.audio && ZBD.audio.sfx && ZBD.audio.sfx('sell');
    },

    upgrade(b) {
      const econ = ZBD.systems.economy;
      if (b.kind === 'tower') {
        if (!b.canUpgrade()) return false;
        const cost = b.upgradeCost();
        if (!econ.spend(cost)) { ZBD.ui.hud && ZBD.ui.hud.toast('Not enough resources', 'bad'); return false; }
        b.applyUpgrade(); ZBD.systems.particles.ring(b.x, b.y, C.tile, b.def.glow);
      } else { // wall → next tier
        if (!b.canUpgrade()) return false;
        const next = ZBD.data.walls[b.tierIndex + 1];
        if (!econ.spend(next.cost)) { ZBD.ui.hud && ZBD.ui.hud.toast('Not enough resources', 'bad'); return false; }
        b.invested += next.cost.coins || 0; b.investedSteel += next.cost.steel || 0;
        b.setTier(b.tierIndex + 1, false);
        ZBD.systems.particles.ring(b.x, b.y, C.tile, b.def.color);
      }
      ZBD.audio && ZBD.audio.sfx && ZBD.audio.sfx('upgrade');
      return true;
    },

    // draw the placement ghost (called by renderer in world space)
    draw(ctx) {
      if (!this.mode) return;
      ctx.save();
      // Spawn protection exclusion zones (shown whenever in build mode)
      const spt = (C.spawnProtectTiles || 3) * C.tile;
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = 'rgba(255,70,90,0.55)'; ctx.lineWidth = 1.8;
      ctx.fillStyle = 'rgba(255,70,90,0.09)';
      for (const sp of ZBD.game.map.spawnPoints) {
        ctx.beginPath(); ctx.arc(sp.x, sp.y, spt, 0, U.TWO_PI);
        ctx.fill(); ctx.stroke();
      }
      ctx.setLineDash([]);

      if (!this.ghost.show) { ctx.restore(); return; }
      const map = ZBD.game.map, tx = this.ghost.tx, ty = this.ghost.ty;
      if (!map.inside(tx, ty)) { ctx.restore(); return; }
      const c = map.tileCenter(tx, ty), s = C.tile, ok = this.ghost.valid;
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = ok ? C.theme.buildOK : C.theme.buildBad;
      ctx.fillRect(c.x - s / 2, c.y - s / 2, s, s);
      ctx.globalAlpha = 1; ctx.strokeStyle = ok ? C.theme.accent : C.theme.danger; ctx.lineWidth = 2;
      ctx.strokeRect(c.x - s / 2 + 1, c.y - s / 2 + 1, s - 2, s - 2);
      // Show "no-build" label for spawn zone
      if (!ok && this._nearSpawn(tx, ty)) {
        ctx.fillStyle = C.theme.danger; ctx.font = 'bold 11px system-ui'; ctx.textAlign = 'center';
        ctx.fillText('⛔ Spawn Zone', c.x, c.y - s * 0.6);
        ctx.textAlign = 'left';
      }
      // preview range for towers
      if (this.mode.kind === 'tower') {
        const def = this.defFor(this.mode);
        const range = def.range * (ZBD.game.mods.towerRange || 1);
        ctx.strokeStyle = U.rgba(def.glow, 0.5); ctx.fillStyle = U.rgba(def.glow, 0.05);
        ctx.beginPath(); ctx.arc(c.x, c.y, range, 0, U.TWO_PI); ctx.fill(); ctx.stroke();
        if (def.minRange) { ctx.strokeStyle = U.rgba(C.theme.danger, 0.4); ctx.beginPath(); ctx.arc(c.x, c.y, def.minRange, 0, U.TWO_PI); ctx.stroke(); }
      }
      // preview trigger + blast radius for mines
      if (this.mode.kind === 'mine') {
        const def = this.defFor(this.mode);
        ctx.strokeStyle = U.rgba(C.theme.warn, 0.85); ctx.fillStyle = U.rgba(C.theme.warn, 0.08);
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(c.x, c.y, def.triggerR, 0, U.TWO_PI); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = U.rgba(def.glow, 0.5); ctx.fillStyle = U.rgba(def.glow, 0.06);
        ctx.lineWidth = 1; ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.arc(c.x, c.y, def.radius, 0, U.TWO_PI); ctx.fill(); ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    },
  };

  ZBD.systems.build = build;
})();
