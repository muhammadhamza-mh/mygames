/* ============================================================
   economy.js — coins: earn, spend, floating coin feedback
   ============================================================ */

const Economy = {
  coins: 0,

  reset(n) {
    this.coins = n;
    if (UI.ready) UI.refreshCoins();
  },

  canAfford(n) { return this.coins >= n; },

  /* add coins; pass {x, y} for a floating "+N" at a world position */
  add(n, opts = {}) {
    if (n <= 0) return;
    this.coins += n;
    if (opts.x !== undefined) Effects.coinText(opts.x, opts.y, n);
    if (!opts.silent) AudioSys.play('coin', { vol: 0.55 });
    if (UI.ready) UI.refreshCoins();
  },

  trySpend(n) {
    if (this.coins < n) return false;
    this.coins -= n;
    if (UI.ready) UI.refreshCoins();
    return true;
  },
};
