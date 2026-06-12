/* ============================================================================
 * Zombie Base Defense — ui/tooltip.js
 * Lightweight hover/long-press tooltip. bind(el, htmlOrFn) shows rich HTML near
 * the element; auto-positions to stay on screen. Used by the build menu, tower
 * panel and meta panels.
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD, U = ZBD.utils;

  const tooltip = {
    el: null, cur: null,
    init() { this.el = U.$('tooltip'); },
    bind(node, content) {
      const enter = () => this.show(typeof content === 'function' ? content() : content, node);
      U.on(node, 'pointerenter', enter);
      U.on(node, 'pointerleave', () => this.hide());
      U.on(node, 'pointerdown', () => setTimeout(() => this.hide(), 1800));
    },
    show(html, node) {
      if (!this.el || !html) return;
      this.el.innerHTML = html; this.el.classList.remove('hidden');
      const r = node.getBoundingClientRect(), tr = this.el.getBoundingClientRect();
      let x = r.left + r.width / 2 - tr.width / 2;
      let y = r.top - tr.height - 10;
      if (y < 6) y = r.bottom + 10;
      x = U.clamp(x, 6, window.innerWidth - tr.width - 6);
      this.el.style.left = x + 'px'; this.el.style.top = y + 'px';
    },
    hide() { if (this.el) this.el.classList.add('hidden'); },
  };

  ZBD.ui.tooltip = tooltip;
})();
