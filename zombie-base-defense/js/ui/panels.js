/* ============================================================================
 * Zombie Base Defense — ui/panels.js
 * ----------------------------------------------------------------------------
 * The six modal panels: Research, Skills, Prestige, Achievements, Statistics,
 * Settings. Rendered into #modal-root. Opening a panel pauses the simulation
 * (via game.menuOpen). Content is data-driven from the data/* + systems/*.
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD, U = ZBD.utils, C = ZBD.config;

  const panels = {
    root: null, current: null, rTab: null, sTab: null, _activeRes: undefined,

    init() { this.root = U.$('modal-root'); },

    open(name) {
      if (this.current === name) { this.close(); return; }
      this.current = name; ZBD.game.menuOpen = true; this.render();
    },
    close() { this.current = null; this.root.innerHTML = ''; ZBD.game.menuOpen = false; },
    closeAll() { this.close(); },

    render() {
      const name = this.current; if (!name) return;
      let title, icon, sub = '', body = '';
      if (name === 'research') { icon = '🔬'; title = 'Research'; sub = U.fmt(Math.floor(ZBD.game.res.research)) + ' RP'; body = this._research(); }
      else if (name === 'skills') { icon = '🌳'; title = 'Skill Tree'; sub = ZBD.systems.skills.points + ' Skill Points'; body = this._skills(); }
      else if (name === 'prestige') { icon = '💠'; title = 'Prestige'; sub = U.fmt(Math.floor(ZBD.game.res.tokens)) + ' Tokens · ' + ZBD.systems.prestige.count + ' prestiges'; body = this._prestige(); }
      else if (name === 'achievements') { icon = '🏆'; title = 'Achievements'; sub = ZBD.systems.achievements.countUnlocked() + ' / ' + ZBD.data.achievements.length; body = this._achievements(); }
      else if (name === 'stats') { icon = '📊'; title = 'Statistics'; body = this._stats(); }
      else if (name === 'settings') { icon = '⚙'; title = 'Settings'; body = this._settings(); }

      this.root.innerHTML =
        '<div class="modal-back" id="m-back"><div class="modal" id="m-modal">' +
        '<div class="modal-head"><span class="mh-icon">' + icon + '</span><h2>' + title + '</h2>' +
        '<span class="mh-sub" id="m-sub">' + sub + '</span><button class="modal-close" id="m-close">✕</button></div>' +
        '<div class="modal-body">' + body + '</div></div></div>';

      U.on(U.$('m-close'), 'click', () => this.close());
      U.on(U.$('m-back'), 'click', (e) => { if (e.target.id === 'm-back') this.close(); });
      this._bind(name);
    },

    /* ----------------------------------------------------- RESEARCH ------- */
    _research() {
      if (!this.rTab) this.rTab = ZBD.data.researchCats[0].name;
      let h = '<div class="modal-tabs">';
      ZBD.data.researchCats.forEach((c) => { h += '<button class="modal-tab' + (c.name === this.rTab ? ' active' : '') + '" data-rtab="' + c.name + '">' + c.icon + ' ' + c.name + '</button>'; });
      h += '</div><div class="node-grid">';
      const R = ZBD.systems.research;
      ZBD.data.research.filter((n) => n.cat === this.rTab).forEach((n) => {
        const done = R.isDone(n.id), active = R.active && R.active.id === n.id;
        const locked = !R.prereqMet(n), afford = R.canStart(n);
        const cls = done ? 'owned' : active ? 'busy' : locked ? 'locked' : afford ? 'affordable' : '';
        h += '<div class="node ' + cls + '" data-res="' + n.id + '"' + (active ? ' style="--p:' + (R.progress() * 100) + '%"' : '') + '>' +
          '<div class="n-ico">' + n.icon + '</div><div class="n-name">' + n.name + '</div>' +
          '<div class="n-desc">' + ZBD.data.effectText(n.effect) + '</div>' +
          '<div class="n-cost">' + (done ? 'Researched' : active ? Math.ceil(R.active.dur - R.active.t) + 's left' : '🔬' + U.fmt(n.cost.research) + (n.cost.steel ? ' ⛓' + n.cost.steel : '') + ' · ' + n.time + 's') + '</div></div>';
      });
      return h + '</div>';
    },

    /* ------------------------------------------------------- SKILLS -------- */
    _skills() {
      const S = ZBD.systems.skills;
      let h = '<div class="branch-cols">';
      ZBD.data.skillBranches.forEach((br) => {
        h += '<div class="branch"><h3>' + br.icon + ' ' + br.name + '</h3>';
        ZBD.data.skills.filter((n) => n.branch === br.name).forEach((n) => {
          const lv = S.level(n.id), max = lv >= n.maxLevel, locked = !S.prereqMet(n), afford = S.canBuy(n.id);
          const cls = max ? 'owned' : locked ? 'locked' : afford ? 'affordable' : '';
          h += '<div class="node ' + cls + '" data-skill="' + n.id + '">' +
            '<div class="n-name">' + n.icon + ' ' + n.name + ' <small>' + lv + '/' + n.maxLevel + '</small></div>' +
            '<div class="n-desc">' + ZBD.data.effectText(n.effect) + '</div>' +
            '<div class="n-cost">' + (max ? 'MAXED' : '🌳 ' + S.costFor(n.id) + ' SP') + '</div></div>';
        });
        h += '</div>';
      });
      return h + '</div>';
    },

    /* ----------------------------------------------------- PRESTIGE -------- */
    _prestige() {
      const PR = ZBD.systems.prestige, can = PR.canPrestige(), gain = PR.tokenGain();
      let h = '<div class="prestige-top">' +
        '<button class="big-btn" id="do-prestige"' + (can ? '' : ' disabled') + '>♾ Prestige Now ' + (can ? '(+' + gain + ' 💠)' : '(reach Wave 100)') + '</button>' +
        '<p class="set-sub">Prestige resets your run (towers, research, resources & wave) but grants permanent Prestige Tokens to spend below. Skills & achievements are kept.</p></div>';
      h += '<div class="node-grid">';
      ZBD.data.prestige.forEach((u) => {
        const lv = PR.level(u.id), afford = PR.canBuy(u.id);
        h += '<div class="node ' + (afford ? 'affordable' : '') + '" data-prestige="' + u.id + '">' +
          '<div class="n-ico">' + u.icon + '</div><div class="n-name">' + u.name + ' <small>Lv ' + lv + '</small></div>' +
          '<div class="n-desc">' + u.desc + '</div><div class="n-cost">💠 ' + U.fmt(PR.costFor(u.id)) + '</div></div>';
      });
      return h + '</div>';
    },

    /* -------------------------------------------------- ACHIEVEMENTS ------- */
    _achievements() {
      const A = ZBD.systems.achievements;
      let h = '<div class="ach-grid">';
      ZBD.data.achievements.forEach((a) => {
        const done = !!A.unlocked[a.id], p = A.progress(a) * 100;
        h += '<div class="ach ' + (done ? 'done' : '') + '"><div class="a-ico">' + a.icon + '</div><div style="flex:1">' +
          '<div class="a-name">' + a.name + (done ? ' ✓' : '') + '</div><div class="a-desc">' + a.desc + '</div>' +
          '<div class="a-prog"><div style="width:' + p + '%"></div></div></div></div>';
      });
      return h + '</div>';
    },

    /* ------------------------------------------------------- STATS --------- */
    _stats() {
      const s = ZBD.game.stats, R = [
        ['Highest Wave', s.highestWave], ['Total Kills', U.fmt(s.totalKills)], ['Bosses Slain', U.fmt(s.bossKills)],
        ['Waves Cleared', U.fmt(s.wavesCleared)], ['Towers Built', U.fmt(s.towersBuilt)], ['Damage Dealt', U.fmt(s.damageDone)],
        ['Coins Earned', U.fmt(s.coinsEarned)], ['Research Earned', U.fmt(s.researchEarned)], ['Steel Earned', U.fmt(s.steelEarned)],
        ['Tokens Earned', U.fmt(s.tokensEarned)], ['Prestiges', U.fmt(s.prestiges)], ['Abilities Used', U.fmt(s.abilitiesUsed)],
        ['Skill Points', ZBD.systems.skills.points], ['Research Done', ZBD.systems.research.count()], ['Play Time', U.fmtTime(s.playTime)],
      ];
      let h = '<div class="stat-grid">';
      R.forEach((r) => { h += '<div class="stat"><b>' + r[1] + '</b><span>' + r[0] + '</span></div>'; });
      return h + '</div>';
    },

    /* ----------------------------------------------------- SETTINGS -------- */
    _settings() {
      const g = ZBD.game, a = ZBD.audio, vol = a.vol;
      const seg = (cur) => ['low', 'medium', 'high'].map((q) => '<button data-q="' + q + '" class="' + (cur === q ? 'active' : '') + '">' + q[0].toUpperCase() + q.slice(1) + '</button>').join('');
      const sw = (on, id) => '<div class="switch ' + (on ? 'on' : '') + '" data-sw="' + id + '"><i></i></div>';
      return '' +
        '<div class="set-row"><div><label>Graphics Quality</label><div class="set-sub">Particle density & effects</div></div><div class="seg" id="set-q">' + seg(g.quality) + '</div></div>' +
        '<div class="set-row"><div><label>Particle Effects</label></div>' + sw(g.settings.particles !== false, 'particles') + '</div>' +
        '<div class="set-row"><div><label>FPS Counter</label></div>' + sw(g.settings.showFps, 'fps') + '</div>' +
        '<div class="set-row"><div><label>Master Volume</label></div><input class="slider" type="range" min="0" max="100" value="' + Math.round(vol.master * 100) + '" data-vol="master"></div>' +
        '<div class="set-row"><div><label>SFX Volume</label></div><input class="slider" type="range" min="0" max="100" value="' + Math.round(vol.sfx * 100) + '" data-vol="sfx"></div>' +
        '<div class="set-row"><div><label>Music Volume</label></div><input class="slider" type="range" min="0" max="100" value="' + Math.round(vol.music * 100) + '" data-vol="music"></div>' +
        '<div class="set-row"><div><label>Mute</label></div>' + sw(a.muted, 'mute') + '</div>' +
        '<div class="set-row"><div><label>Fullscreen</label></div><button class="ctl" id="set-fs">Toggle</button></div>' +
        '<div class="set-row"><div><label>New Game</label><div class="set-sub">Abandon run · keep skills &amp; achievements</div></div><button class="ctl set-newgame" id="set-newgame">↩ New Game</button></div>' +
        '<div class="set-row"><div><label>Save Management</label><div class="set-sub">Autosaves every 30s</div></div><div style="display:flex;gap:6px"><button class="ctl" id="sv-export">Export</button><button class="ctl" id="sv-import">Import</button><button class="ctl" id="sv-reset" style="color:var(--danger)">Reset</button></div></div>' +
        '<textarea id="sv-io" placeholder="Save code appears here / paste to import" style="width:100%;height:64px;margin-top:8px;background:var(--panel);color:var(--text);border:1px solid var(--border);border-radius:8px;padding:8px;font-size:11px"></textarea>';
    },

    /* -------------------------------------------------- event binding ----- */
    _bind(name) {
      const body = this.root.querySelector('.modal-body');
      if (name === 'research') {
        body.querySelectorAll('[data-rtab]').forEach((b) => U.on(b, 'click', () => { this.rTab = b.dataset.rtab; this.render(); }));
        body.querySelectorAll('[data-res]').forEach((el) => U.on(el, 'click', () => {
          const id = el.dataset.res;
          if (ZBD.systems.research.start(id)) this.render();
          else if (ZBD.systems.research.active) ZBD.ui.hud.toast('Finish current research first', 'warn');
          else ZBD.ui.hud.toast('Requires prerequisite or more RP', 'warn');
        }));
      } else if (name === 'skills') {
        body.querySelectorAll('[data-skill]').forEach((el) => U.on(el, 'click', () => { if (ZBD.systems.skills.buy(el.dataset.skill)) this.render(); }));
      } else if (name === 'prestige') {
        const dp = U.$('do-prestige'); if (dp) U.on(dp, 'click', () => { if (ZBD.systems.prestige.doPrestige()) { this.close(); } });
        body.querySelectorAll('[data-prestige]').forEach((el) => U.on(el, 'click', () => { if (ZBD.systems.prestige.buy(el.dataset.prestige)) this.render(); }));
      } else if (name === 'settings') {
        body.querySelectorAll('#set-q button').forEach((b) => U.on(b, 'click', () => { ZBD.game.setQuality(b.dataset.q); this.render(); }));
        body.querySelectorAll('[data-sw]').forEach((el) => U.on(el, 'click', () => {
          const k = el.dataset.sw;
          if (k === 'particles') ZBD.game.settings.particles = !(ZBD.game.settings.particles !== false);
          else if (k === 'fps') { ZBD.game.settings.showFps = !ZBD.game.settings.showFps; ZBD.ui.hud.refresh(); }
          else if (k === 'mute') ZBD.audio.toggleMute();
          ZBD.game.requestSave(); this.render();
        }));
        body.querySelectorAll('[data-vol]').forEach((sl) => U.on(sl, 'input', () => ZBD.audio.setVolume(sl.dataset.vol, sl.value / 100)));
        U.on(U.$('set-fs'), 'click', () => { if (!document.fullscreenElement) document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); else document.exitFullscreen(); });
        U.on(U.$('set-newgame'), 'click', () => {
          if (window.confirm('Abandon this run and start a new game?\n(Skills & achievements are kept.)')) {
            this.close(); ZBD.game.restart();
          }
        });
        U.on(U.$('sv-export'), 'click', () => { U.$('sv-io').value = ZBD.save.exportString(); U.$('sv-io').select(); ZBD.ui.hud.toast('Save code exported below', 'good'); });
        U.on(U.$('sv-import'), 'click', () => { if (ZBD.save.importString(U.$('sv-io').value)) { ZBD.ui.hud.toast('Save imported', 'good'); this.close(); } else ZBD.ui.hud.toast('Invalid save code', 'bad'); });
        U.on(U.$('sv-reset'), 'click', () => { if (window.confirm('Erase ALL progress (including skills & prestige)?')) { ZBD.save.clear(); location.reload(); } });
      }
    },

    update() {
      // live RP-left countdown on the active research node (game is paused while open,
      // so this is mostly static; kept for the subtitle freshness).
      if (this.current === 'research' && ZBD.systems.research.active) {
        const sub = U.$('m-sub'); if (sub) sub.textContent = U.fmt(Math.floor(ZBD.game.res.research)) + ' RP';
      }
    },
  };

  ZBD.ui.panels = panels;
})();
