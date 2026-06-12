/* ============================================================================
 * Zombie Base Defense — ui/build-menu.js
 * The bottom build dock: buttons for every wall & tower, grouped, with cost,
 * lock state (by unlock wave), affordability dimming, active-selection
 * highlight and rich tooltips. Clicking arms build mode.
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD, U = ZBD.utils, C = ZBD.config;

  const menu = {
    dock: null, items: [],

    init() { this.dock = U.$('build-dock'); this.refresh(); },

    refresh() {
      this.dock.innerHTML = ''; this.items = [];
      this.dock.appendChild(this._group('WALLS', ZBD.data.walls.map((w) => ({ kind: 'wall', def: w }))));
      this.dock.appendChild(this._group('TOWERS', ZBD.data.towers.map((t) => ({ kind: 'tower', def: t }))));
      if (C.mines && C.mines.length) this.dock.appendChild(this._group('TRAPS', C.mines.map((m) => ({ kind: 'mine', def: m }))));
    },

    _group(title, list) {
      const g = U.el('div', 'dock-group');
      g.appendChild(U.el('div', 'dock-title', title));
      const row = U.el('div', 'dock-row');
      list.forEach((it) => row.appendChild(this._btn(it)));
      g.appendChild(row); return g;
    },

    _btn(it) {
      const def = it.def, b = U.el('button', 'build-btn');
      b.style.setProperty('--accent', def.glow || def.color);
      const cost = def.cost;
      const costHtml = '🪙' + U.fmt(cost.coins) + (cost.steel ? ' <span class="c-steel">⛓' + U.fmt(cost.steel) + '</span>' : '');
      b.innerHTML =
        '<span class="bb-icon" style="background:' + def.color + '"></span>' +
        '<span class="bb-name">' + (def.short || def.name) + '</span>' +
        '<span class="bb-cost">' + costHtml + '</span>' +
        '<span class="bb-lock">🔒</span>';
      ZBD.ui.tooltip.bind(b, () => this._tip(it));
      U.on(b, 'click', () => {
        if (it.kind === 'tower' && !ZBD.systems.build.isUnlocked(def, 'tower')) { ZBD.ui.hud.toast(def.name + ' unlocks at Wave ' + def.unlock.wave, 'warn'); return; }
        ZBD.systems.build.setBuild(it.kind, def.id);
      });
      this.items.push({ it, b });
      return b;
    },

    _tip(it) {
      const d = it.def;
      if (it.kind === 'mine') {
        let s = '<h4>' + d.name + '</h4><div class="tip-desc">' + d.desc + '</div>';
        s += '<div class="tip-row"><span>Damage</span><b>' + d.damage + '</b></div>';
        s += '<div class="tip-row"><span>Blast Radius</span><b>' + (d.radius / C.tile).toFixed(1) + ' t</b></div>';
        if (d.slow) s += '<div class="tip-row"><span>Slow</span><b>' + Math.round((1 - d.slow.factor) * 100) + '% × ' + d.slow.dur + 's</b></div>';
        if (d.poison) s += '<div class="tip-row"><span>Poison</span><b>' + d.poison.dps + ' dps × ' + d.poison.dur + 's</b></div>';
        s += '<div class="tip-type">' + d.type + ' · one-use</div>';
        return s;
      }
      if (it.kind === 'wall') return '<h4>' + d.name + '</h4><div class="tip-row"><span>HP</span><b>' + U.fmt(d.hp) + '</b></div><div class="tip-sub">Blocks zombies — they must break through.</div>';
      const dps = (d.damage * d.fireRate * (d.multi || 1)).toFixed(0);
      let s = '<h4>' + d.name + '</h4><div class="tip-desc">' + d.desc + '</div>';
      s += '<div class="tip-row"><span>Damage</span><b>' + d.damage + '</b></div>';
      s += '<div class="tip-row"><span>Fire Rate</span><b>' + d.fireRate + '/s</b></div>';
      s += '<div class="tip-row"><span>Range</span><b>' + Math.round(d.range / C.tile * 10) / 10 + ' tiles</b></div>';
      s += '<div class="tip-row"><span>~DPS</span><b>' + U.fmt(dps) + '</b></div>';
      const tags = [];
      if (d.splash) tags.push('Splash'); if (d.chain) tags.push('Chain ' + d.chain); if (d.pierce) tags.push('Piercing');
      if (d.multi > 1) tags.push('Multi ' + d.multi); if (d.slow) tags.push('Slow'); if (d.burn) tags.push('Burn');
      if (d.poison) tags.push('Poison'); if (d.armorShred) tags.push('Armor Shred'); if (d.ignoreArmor) tags.push('Ignores Armor');
      if (tags.length) s += '<div class="tip-tags">' + tags.map((t) => '<span>' + t + '</span>').join('') + '</div>';
      s += '<div class="tip-type t-' + d.dmgType + '">' + d.dmgType + '</div>';
      return s;
    },

    update() {
      const g = ZBD.game, econ = ZBD.systems.economy, mode = ZBD.systems.build.mode;
      for (let i = 0; i < this.items.length; i++) {
        const { it, b } = this.items[i], def = it.def;
        const unlocked = ZBD.systems.build.isUnlocked(def, it.kind);
        const afford = econ.canAfford(def.cost);
        b.classList.toggle('locked', !unlocked);
        b.classList.toggle('cant-afford', unlocked && !afford);
        b.classList.toggle('active', !!mode && mode.kind === it.kind && mode.id === def.id);
        const lock = b.querySelector('.bb-lock');
        if (lock) lock.textContent = unlocked ? '' : '🔒 W' + (def.unlock ? def.unlock.wave : '?');
      }
    },
  };

  ZBD.ui.buildMenu = menu;
})();
