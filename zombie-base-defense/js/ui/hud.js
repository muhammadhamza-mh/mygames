/* ============================================================================
 * Zombie Base Defense — ui/hud.js
 * The persistent heads-up display: resource bar, wave counter (with day/night
 * + progress), start/pause/speed controls, boss health bar, top-menu buttons,
 * toast notifications, FPS readout and the game-over screen. DOM-based; reads
 * live state from ZBD.game / ZBD.systems each frame.
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD, U = ZBD.utils, C = ZBD.config;

  const hud = {
    el: {}, _toasts: null, _bossShown: false,

    init() {
      const $ = U.$;
      this.el = {
        coins: $('res-coins'), steel: $('res-steel'), research: $('res-research'), tokens: $('res-tokens'),
        waveNum: $('wave-num'), phase: $('wave-phase'), prog: $('wave-prog-fill'), weather: $('wave-weather'),
        start: $('btn-start'), pause: $('btn-pause'), early: $('btn-early'),
        spd: [$('spd-1'), $('spd-2'), $('spd-3')],
        bossbar: $('bossbar'), bossName: $('boss-name'), bossHp: $('boss-hp-fill'),
        fps: $('fps'), gameover: $('gameover'), goStats: $('go-stats'),
        preview: $('wave-preview'),
      };
      this._toasts = $('toasts');

      U.on(this.el.start, 'click', () => { if (!ZBD.systems.waves.active) ZBD.systems.waves.startNext(); else ZBD.game.togglePause(); });
      U.on(this.el.pause, 'click', () => ZBD.game.togglePause());
      if (this.el.early) U.on(this.el.early, 'click', () => ZBD.systems.waves.earlyWave());
      this.el.spd.forEach((b, i) => U.on(b, 'click', () => ZBD.game.setSpeed(i + 1)));
      // top menu buttons -> panels (panels module added in Phase 4)
      [['btn-research', 'research'], ['btn-skills', 'skills'], ['btn-prestige', 'prestige'],
       ['btn-achievements', 'achievements'], ['btn-stats', 'stats'], ['btn-settings', 'settings']].forEach(([id, name]) => {
        const b = U.$(id); if (b) U.on(b, 'click', () => this.openPanel(name));
      });
      U.on(U.$('btn-restart'), 'click', () => { this.el.gameover.classList.add('hidden'); ZBD.game.restart(); });
      this.refresh();
    },

    openPanel(name) {
      ZBD.audio && ZBD.audio.sfx && ZBD.audio.sfx('click');
      if (ZBD.ui.panels && ZBD.ui.panels.open) ZBD.ui.panels.open(name);
      else this.toast(name[0].toUpperCase() + name.slice(1) + ' unlocks soon', 'warn');
    },

    refresh() {
      const g = ZBD.game;
      this.el.pause.textContent = g.paused ? '▶' : '❚❚';
      this.el.spd.forEach((b, i) => b.classList.toggle('active', g.speed === i + 1 && !g.paused));
      if (this.el.fps) this.el.fps.classList.toggle('hidden', !g.settings.showFps);
    },

    update() {
      const g = ZBD.game, w = ZBD.systems.waves;
      this.el.coins.textContent = U.fmt(g.res.coins);
      this.el.steel.textContent = U.fmt(g.res.steel);
      this.el.research.textContent = U.fmt(g.res.research);
      this.el.tokens.textContent = U.fmt(g.res.tokens);

      this.el.waveNum.textContent = w.wave || 0;
      const phase = ZBD.environment && ZBD.environment.phaseName ? ZBD.environment.phaseName() : 'Day';
      this.el.phase.textContent = phase;
      this.el.phase.className = 'wave-phase ' + (phase === 'Night' ? 'night' : 'day');
      if (this.el.weather) { const wx = ZBD.environment && ZBD.environment.weatherName && ZBD.environment.weatherName(); this.el.weather.textContent = wx && wx !== 'Clear' ? wx : ''; }

      if (w.active) {
        if (this.el.preview) this.el.preview.classList.add('hidden');
        this.el.prog.style.width = (w.progress() * 100).toFixed(1) + '%';
        this.el.start.textContent = g.paused ? '▶ Resume' : 'Wave ' + w.wave;
        this.el.start.classList.toggle('pulse', false);
        // Early wave button
        const canEarly = !g.paused && (w.extraWaveCount || 0) < 2;
        if (this.el.early) {
          this.el.early.classList.toggle('hidden', !canEarly);
          if (canEarly) this.el.early.textContent = '⚡ +Wave (' + (2 - (w.extraWaveCount || 0)) + ')';
        }
      } else {
        this.el.prog.style.width = '0%';
        const t = Math.max(0, Math.ceil(w.prepTimer));
        this.el.start.textContent = '▶ Start Wave ' + (w.wave + 1) + ' (' + t + 's)';
        this.el.start.classList.toggle('pulse', true);
        if (this.el.early) this.el.early.classList.add('hidden');
        this._showPreview(w.nextPreview, w.wave + 1);
      }

      if (this._bossShown && g.boss && g.boss.alive) this.el.bossHp.style.width = U.clamp(g.boss.hp / g.boss.maxHp, 0, 1) * 100 + '%';
      if (g.settings.showFps && this.el.fps) this.el.fps.textContent = g.fps + ' FPS · ' + g.zombies.length + 'z · ' + ZBD.systems.combat.count() + 'p';
      this.refresh();
      ZBD.ui.buildMenu && ZBD.ui.buildMenu.update();
      ZBD.ui.towerPanel && ZBD.ui.towerPanel.update();
    },

    _showPreview(prev, nextWave) {
      const el = this.el.preview; if (!el) return;
      if (!prev) { el.classList.add('hidden'); return; }
      const boss = prev.boss;
      let h = '<span class="wp-prev-label">Next wave ' + nextWave + (boss ? ' ☠' : '') + ' · ~' + prev.approxTotal + ' zombies</span>';
      if (prev.types && prev.types.length) {
        h += '<span class="wp-prev-types">';
        prev.types.forEach(function (z) { h += '<span class="wp-prev-chip" style="border-color:' + z.color + ';color:' + z.color + '">' + z.name + '</span>'; });
        h += '</span>';
      }
      el.innerHTML = h; el.classList.remove('hidden');
    },

    onWaveStart(wave, boss, modifier) {
      this.toast((boss ? '☠ BOSS — ' : '') + 'Wave ' + wave + (modifier ? ' · ' + modifier.name : ''), boss ? 'bad' : 'good', 1800);
    },
    onWaveComplete(wave, reward, boss) {
      this.toast('Wave ' + wave + ' cleared!  +' + U.fmt(reward.coins) + '🪙' + (reward.steel ? ' +' + U.fmt(reward.steel) + '⛓' : ''), 'good', 1800);
    },

    showBossBar(z, name) { this._bossShown = true; this.el.bossName.textContent = name; this.el.bossbar.classList.remove('hidden'); },
    hideBossBar() { this._bossShown = false; this.el.bossbar.classList.add('hidden'); },

    toast(msg, type, dur) {
      const t = U.el('div', 'toast ' + (type || ''), msg);
      this._toasts.appendChild(t);
      requestAnimationFrame(() => t.classList.add('show'));
      setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 350); }, dur || 1500);
    },

    showGameOver() {
      const s = ZBD.game.stats;
      this.el.goStats.innerHTML =
        '<div><b>' + (s.highestWave) + '</b><span>Highest Wave</span></div>' +
        '<div><b>' + U.fmt(s.totalKills) + '</b><span>Zombies Killed</span></div>' +
        '<div><b>' + U.fmt(s.bossKills) + '</b><span>Bosses Slain</span></div>' +
        '<div><b>' + U.fmt(s.damageDone) + '</b><span>Damage Dealt</span></div>' +
        '<div><b>' + U.fmtTime(s.playTime) + '</b><span>Time Survived</span></div>';
      this.el.gameover.classList.remove('hidden');
    },
  };

  ZBD.ui.hud = hud;
})();
