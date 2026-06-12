/* ============================================================================
 * Zombie Base Defense — main.js
 * Bootstrap. Defines ZBD.ui.init (initialises every UI controller) and starts
 * the game once the DOM is ready.
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD;

  ZBD.ui.init = function () {
    ZBD.ui.tooltip.init();
    ZBD.ui.hud.init();
    ZBD.ui.buildMenu.init();
    ZBD.ui.towerPanel.init();
    ZBD.ui.panels && ZBD.ui.panels.init && ZBD.ui.panels.init();
  };

  function boot() { ZBD.game.init(); }
  if (document.readyState !== 'loading') boot();
  else document.addEventListener('DOMContentLoaded', boot);
})();
