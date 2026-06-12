/* ============================================================================
 * Zombie Base Defense — input.js
 * Unified pointer input (mouse + touch via Pointer Events): camera pan, pinch
 * & wheel zoom, build placement (tap towers / drag walls), selection, plus
 * keyboard pan and shortcuts. Translates screen coords to world via renderer.
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD, U = ZBD.utils, C = ZBD.config;

  const input = {
    canvas: null, pointers: new Map(), keys: {},
    panning: false, placing: false, moved: 0, lastX: 0, lastY: 0,
    pinchDist: 0, mouseWX: 0, mouseWY: 0, lastTile: -1,

    init(canvas) {
      this.canvas = canvas;
      const opt = { passive: false };
      U.on(canvas, 'pointerdown', (e) => this.down(e), opt);
      U.on(window, 'pointermove', (e) => this.move(e), opt);
      U.on(window, 'pointerup', (e) => this.up(e), opt);
      U.on(window, 'pointercancel', (e) => this.up(e), opt);
      U.on(canvas, 'wheel', (e) => this.wheel(e), opt);
      U.on(canvas, 'contextmenu', (e) => e.preventDefault());
      U.on(window, 'keydown', (e) => this.key(e, true));
      U.on(window, 'keyup', (e) => this.key(e, false));
    },

    _pos(e) { const r = this.canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; },

    down(e) {
      if (ZBD.game.gameOver || ZBD.game.menuOpen) return;
      this.canvas.setPointerCapture && this.canvas.setPointerCapture(e.pointerId);
      const p = this._pos(e); this.pointers.set(e.pointerId, p);
      this.lastX = p.x; this.lastY = p.y; this.moved = 0;

      if (this.pointers.size === 2) { // begin pinch
        const pts = [...this.pointers.values()];
        this.pinchDist = U.dist(pts[0].x, pts[0].y, pts[1].x, pts[1].y);
        this.panning = false; this.placing = false; return;
      }
      const b = ZBD.systems.build;
      if (b.mode && e.button !== 2) {
        this.placing = true; this.lastTile = -1;
        this._placeAtScreen(p.x, p.y);
      } else {
        this.panning = true; // left-drag (no build) or right-drag pans
      }
    },

    move(e) {
      const had = this.pointers.has(e.pointerId);
      const p = this._pos(e);
      if (had) this.pointers.set(e.pointerId, p);
      // track world mouse for ghost/tooltip; screen pos for edge pan
      this.screenX = p.x; this.screenY = p.y;
      const w = ZBD.renderer.screenToWorld(p.x, p.y); this.mouseWX = w.x; this.mouseWY = w.y;
      ZBD.systems.build.updateGhost(w.x, w.y);

      if (this.pointers.size === 2) { // pinch zoom
        const pts = [...this.pointers.values()];
        const d = U.dist(pts[0].x, pts[0].y, pts[1].x, pts[1].y);
        if (this.pinchDist > 0) ZBD.renderer.zoomBy(d / this.pinchDist, (pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2);
        this.pinchDist = d; return;
      }
      if (!had) return;
      const dx = p.x - this.lastX, dy = p.y - this.lastY; this.moved += Math.abs(dx) + Math.abs(dy);
      this.lastX = p.x; this.lastY = p.y;
      if (this.placing) { this._placeAtScreen(p.x, p.y); }
      else if (this.panning) { ZBD.renderer.panBy(dx, dy); }
    },

    up(e) {
      const wasTap = this.moved < 8;
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinchDist = 0;
      if (this.placing) { this.placing = false; return; }
      if (this.panning) {
        this.panning = false;
        if (wasTap && e.button !== 2) this._tapSelect(this.lastX, this.lastY);
      }
    },

    wheel(e) { e.preventDefault(); const p = this._pos(e); ZBD.renderer.zoomBy(e.deltaY < 0 ? 1.12 : 0.89, p.x, p.y); },

    _placeAtScreen(sx, sy) {
      const w = ZBD.renderer.screenToWorld(sx, sy), t = ZBD.game.map.worldToTile(w.x, w.y);
      const idx = t.ty * C.grid + t.tx;
      if (idx === this.lastTile) return; // avoid re-placing on same tile while dragging
      this.lastTile = idx;
      const b = ZBD.systems.build;
      const ok = b.placeAt(t.tx, t.ty);
      // towers: single placement per tap is fine; walls keep placing as you drag
      if (ok && b.mode && b.mode.kind === 'tower') { /* keep mode active to place more */ }
    },
    _tapSelect(sx, sy) {
      const w = ZBD.renderer.screenToWorld(sx, sy), map = ZBD.game.map, t = map.worldToTile(w.x, w.y);
      if (ZBD.systems.abilities && ZBD.systems.abilities.aiming) { ZBD.systems.abilities.onMapTap(w.x, w.y); return; }
      if (map.isCore(t.tx, t.ty)) { ZBD.game.select(ZBD.game.core); return; }
      const b = map.buildingAt(t.tx, t.ty);
      if (b) ZBD.game.select(b); else ZBD.game.deselect();
    },

    key(e, down) {
      const k = e.key.toLowerCase(); this.keys[k] = down;
      if (!down) return;
      if (k === 'escape') { if (ZBD.systems.abilities && ZBD.systems.abilities.aiming) ZBD.systems.abilities.cancelAiming(); else if (ZBD.systems.build.mode) ZBD.systems.build.cancel(); else ZBD.game.deselect(); if (ZBD.ui.panels) ZBD.ui.panels.closeAll(); }
      else if (k === ' ') { e.preventDefault(); ZBD.game.toggleStartOrPause(); }
      else if (k === 'p') ZBD.game.togglePause();
      else if (k === 'u' && ZBD.game.selected) ZBD.systems.build.upgrade(ZBD.game.selected);
      else if (k === '1') ZBD.game.setSpeed(1);
      else if (k === '2') ZBD.game.setSpeed(2);
      else if (k === '3') ZBD.game.setSpeed(3);
    },

    // continuous keyboard + edge panning, called from the game loop
    panKeys(dt) {
      let dx = 0, dy = 0; const s = C.camera.panSpeed * dt;
      if (this.keys['a'] || this.keys['arrowleft']) dx += s;
      if (this.keys['d'] || this.keys['arrowright']) dx -= s;
      if (this.keys['w'] || this.keys['arrowup']) dy += s;
      if (this.keys['s'] || this.keys['arrowdown']) dy -= s;
      // edge-of-screen mouse pan
      if (C.camera.edgePan && this.screenX !== undefined && !ZBD.game.paused) {
        const zone = C.camera.edgePanZone, R = ZBD.renderer;
        const sx = this.screenX, sy = this.screenY;
        if (sx < zone) dx += s * (1 - sx / zone);
        else if (sx > R.W - zone) dx -= s * (1 - (R.W - sx) / zone);
        if (sy < zone) dy += s * (1 - sy / zone);
        else if (sy > R.H - zone) dy -= s * (1 - (R.H - sy) / zone);
      }
      if (dx || dy) ZBD.renderer.panBy(dx, dy);
    },
  };

  ZBD.input = input;
})();
