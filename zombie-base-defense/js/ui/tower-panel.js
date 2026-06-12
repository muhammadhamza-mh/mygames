/* ============================================================================
 * Zombie Base Defense — ui/tower-panel.js
 * The contextual panel for the selected building (tower / wall / command
 * center): live stats, targeting mode, upgrade (with next-level preview) and
 * sell. Rebuilds on selection; refreshes HP/affordability each frame.
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD, U = ZBD.utils, C = ZBD.config;

  const panel = {
    el: null, body: null, target: null,

    init() { this.el = U.$('tower-panel'); this.body = U.$('tp-body'); },

    hide() { this.target = null; this.el.classList.add('hidden'); },
    show(b) {
      this.target = b; this.el.classList.remove('hidden');
      if (b.kind === 'tower') this._tower(b);
      else if (b.kind === 'wall') this._wall(b);
      else if (b.kind === 'core') this._core(b);
    },

    _row(label, val, hl) { return '<div class="tp-row"><span>' + label + '</span><b class="' + (hl || '') + '">' + val + '</b></div>'; },

    _cmp(label, cur, nxt) {
      const arrow = nxt !== null && nxt !== undefined ? '<span class="tp-arr">→</span><b class="tp-nxt">' + nxt + '</b>' : '';
      return '<div class="tp-cmp-row"><span>' + label + '</span><b class="tp-cur">' + cur + '</b>' + arrow + '</div>';
    },

    _affordClass(cost) {
      return ZBD.systems.economy.canAfford(cost) ? '' : ' cant-afford';
    },

    _tower(t) {
      const d = t.def, L = t.level, up = t.canUpgrade() ? t.upgradeCost() : null;
      const g = d.growth;
      const curDPS = Math.round(t.damage * t.fireRate * (t.multi || 1));
      const nxtDmg  = up ? Math.round(t.damage * g.damage) : null;
      const nxtRate = up ? (t.fireRate * g.fireRate).toFixed(2) : null;
      const nxtRange= up ? ((t.range * g.range) / C.tile).toFixed(1) : null;
      const nxtDPS  = up ? Math.round(t.damage * g.damage * t.fireRate * g.fireRate * (t.multi || 1)) : null;

      let h = '<div class="tp-head"><span class="tp-name" style="color:' + d.glow + '">' + d.name + '</span><span class="tp-lv">Lv ' + L + ' / 5</span></div>';
      h += '<div class="tp-note">' + (d.levelNote && d.levelNote[L - 1] ? '★ ' + d.levelNote[L - 1] : '— ' + d.category) + '</div>';

      // HP bar (when damaged)
      if (t.hp < t.maxHp) h += '<div class="tp-hpbar"><div id="tp-hp" style="width:' + (t.hp / t.maxHp * 100).toFixed(1) + '%"></div></div>';

      // Stat comparison table
      h += '<div class="tp-cmp-wrap">';
      if (up) h += '<div class="tp-cmp-head">NOW &nbsp;→&nbsp; LV ' + (L + 1) + '</div>';
      h += this._cmp('Damage', Math.round(t.damage), nxtDmg);
      h += this._cmp('Rate', t.fireRate.toFixed(2) + '/s', nxtRate ? nxtRate + '/s' : null);
      h += this._cmp('Range', (t.range / C.tile).toFixed(1) + ' t', nxtRange ? nxtRange + ' t' : null);
      h += this._cmp('DPS ≈', U.fmt(curDPS), nxtDPS ? U.fmt(nxtDPS) : null);
      h += this._cmp('Kills', U.fmt(t.kills), null);
      h += '</div>';

      h += '<button class="tp-target" id="tp-target">🎯 ' + t.targeting + '</button>';
      h += '<div class="tp-actions">';
      if (up) {
        const ac = this._affordClass(up);
        h += '<button class="tp-up' + ac + '" id="tp-up">⬆ Lv ' + (L + 1) + '<small>🪙' + U.fmt(up.coins) + (up.steel ? ' ⛓' + U.fmt(up.steel) : '') + '</small></button>';
      } else {
        h += '<button class="tp-up" disabled>✓ MAX</button>';
      }
      h += '<button class="tp-sell" id="tp-sell">Sell<small>🪙' + U.fmt(Math.floor(t.invested * ZBD.game.mods.sellRefund)) + '</small></button>';
      h += '</div>';
      this.body.innerHTML = h;
      U.on(U.$('tp-target'), 'click', () => { t.cycleTargeting(); this.show(t); });
      if (up) U.on(U.$('tp-up'), 'click', () => { if (ZBD.systems.build.upgrade(t)) this.show(t); });
      U.on(U.$('tp-sell'), 'click', () => ZBD.systems.build.sell(t));
    },

    _wall(w) {
      const next = w.canUpgrade() ? ZBD.data.walls[w.tierIndex + 1] : null;
      const frac = w.hp / w.maxHp;
      let h = '<div class="tp-head"><span class="tp-name" style="color:' + w.def.color + '">' + w.def.name + '</span><span class="tp-lv">T' + (w.tierIndex + 1) + ' / 4</span></div>';
      h += '<div class="tp-hpbar"><div id="tp-hp" style="width:' + (frac * 100).toFixed(1) + '%"></div></div>';
      h += '<div class="tp-cmp-wrap">';
      h += this._cmp('HP', U.fmt(Math.ceil(w.hp)) + ' / ' + U.fmt(w.maxHp), next ? U.fmt(next.hp) : null);
      if (next) h += this._cmp('Upgrade', w.def.name, next.name);
      h += '</div>';
      h += '<div class="tp-actions">';
      if (next) {
        const ac = this._affordClass(next.cost);
        h += '<button class="tp-up' + ac + '" id="tp-up">⬆ ' + next.name + '<small>🪙' + U.fmt(next.cost.coins) + (next.cost.steel ? ' ⛓' + U.fmt(next.cost.steel) : '') + '</small></button>';
      } else {
        h += '<button class="tp-up" disabled>✓ MAX</button>';
      }
      h += '<button class="tp-sell" id="tp-sell">Sell<small>🪙' + U.fmt(Math.floor(w.invested * ZBD.game.mods.sellRefund)) + '</small></button>';
      h += '</div>';
      this.body.innerHTML = h;
      if (next) U.on(U.$('tp-up'), 'click', () => { if (ZBD.systems.build.upgrade(w)) this.show(w); });
      U.on(U.$('tp-sell'), 'click', () => ZBD.systems.build.sell(w));
    },

    _core(core) {
      const up = core.canUpgrade() ? core.upgradeCost() : null;
      const nextHp = up ? C.core.hpByLevel[core.level + 1] : null;
      let h = '<div class="tp-head"><span class="tp-name" style="color:' + C.theme.accent + '">Command Center</span><span class="tp-lv">Lv ' + (core.level + 1) + ' / 5</span></div>';
      h += '<div class="tp-hpbar"><div id="tp-hp" style="width:' + (core.hp / core.maxHp * 100).toFixed(1) + '%"></div></div>';
      h += '<div class="tp-cmp-wrap">';
      h += this._cmp('HP', U.fmt(Math.ceil(core.hp)) + ' / ' + U.fmt(core.maxHp), nextHp ? U.fmt(nextHp) : null);
      h += '</div>';
      h += '<div class="tp-note">Defend it at all costs.</div>';
      h += '<div class="tp-actions">';
      if (up) {
        const ac = this._affordClass(up);
        h += '<button class="tp-up wide' + ac + '" id="tp-up">⬆ Reinforce<small>🪙' + U.fmt(up.coins) + ' ⛓' + U.fmt(up.steel) + '</small></button>';
      } else {
        h += '<button class="tp-up wide" disabled>✓ MAX LEVEL</button>';
      }
      h += '</div>';
      this.body.innerHTML = h;
      if (up) U.on(U.$('tp-up'), 'click', () => {
        if (ZBD.systems.economy.spend(up)) { core.applyUpgrade(); ZBD.systems.particles.ring(core.x, core.y, core.r * 1.5, C.theme.accent); ZBD.audio && ZBD.audio.sfx('upgrade'); this.show(core); }
        else ZBD.ui.hud.toast('Not enough resources', 'bad');
      });
    },

    update() {
      const b = this.target; if (!b || this.el.classList.contains('hidden')) return;
      const hp = U.$('tp-hp');
      if (hp) hp.style.width = U.clamp(b.hp / b.maxHp, 0, 1) * 100 + '%';
      // Refresh afford state on upgrade button without full rebuild
      const upBtn = U.$('tp-up');
      if (upBtn && !upBtn.disabled && b.kind === 'tower' && b.canUpgrade()) {
        const cant = !ZBD.systems.economy.canAfford(b.upgradeCost());
        upBtn.classList.toggle('cant-afford', cant);
      }
    },
  };

  ZBD.ui.towerPanel = panel;
})();
