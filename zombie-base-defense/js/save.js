/* ============================================================================
 * Zombie Base Defense — save.js
 * LocalStorage persistence. Serialisation lives in game.serialize()/applySave()
 * (it owns the collections); this module handles storage, autosave cadence and
 * export/import/reset. Versioned + defensive so a corrupt save never bricks.
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD, C = ZBD.config;

  const save = {
    key: C.saveKey, _accum: 0,

    write() {
      try { localStorage.setItem(this.key, JSON.stringify(ZBD.game.serialize())); return true; }
      catch (e) { console.warn('[ZBD] save failed', e); return false; }
    },
    read() {
      try { const s = localStorage.getItem(this.key); return s ? JSON.parse(s) : null; }
      catch (e) { console.warn('[ZBD] load failed', e); return null; }
    },
    exists() { try { return !!localStorage.getItem(this.key); } catch (e) { return false; } },
    clear() { try { localStorage.removeItem(this.key); } catch (e) {} },

    // called from the game loop (real seconds)
    tick(dt) {
      this._accum += dt;
      if (this._accum >= C.autosaveInterval) { this._accum = 0; if (!ZBD.game.gameOver) { this.write(); ZBD.ui.hud && ZBD.ui.hud.toast('Autosaved', 'good', 900); } }
    },
    request() { this._accum = Math.max(this._accum, C.autosaveInterval - 2); }, // save soon-ish

    exportString() { try { return btoa(unescape(encodeURIComponent(JSON.stringify(ZBD.game.serialize())))); } catch (e) { return ''; } },
    importString(str) {
      try { const data = JSON.parse(decodeURIComponent(escape(atob(str.trim())))); ZBD.game.applySave(data); this.write(); return true; }
      catch (e) { return false; }
    },
  };

  ZBD.save = save;
})();
