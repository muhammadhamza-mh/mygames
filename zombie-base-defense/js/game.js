/* ============================================================================
 * Zombie Base Defense — game.js
 * ----------------------------------------------------------------------------
 * The central game object: state, the fixed-timestep simulation loop (with
 * 1x/2x/3x speed + pause), wiring of every system, spawn/death handling,
 * selection, save serialisation and game-over. ZBD.game is the hub the rest of
 * the code talks to.
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD, U = ZBD.utils, C = ZBD.config;
  const STEP = 1 / 60;

  // Default global modifier set (research/skills/prestige extend this).
  ZBD.defaultMods = function () {
    return {
      towerDamage: 1, towerRange: 1, towerFireRate: 1, splash: 1,
      dmgByType: {}, dmgByCat: {},
      coinMul: 1, researchMul: 1, steelMul: 1, coreHpMul: 1, bossHpMul: 1,
      abilityCdMul: 1, researchSpeedMul: 1, tokenMul: 1,
      sellRefund: C.economy.sellRefund, startCoins: 0, startSteel: 0,
    };
  };

  // Declarative effect applier shared by research / skills / prestige.
  // eff may set: {mulKey,mul} {addKey,add} {dmgType,mul} {dmgCat,mul}; level scales multiplicatively.
  ZBD.applyEffect = function (m, eff, level) {
    if (!eff) return; level = level || 1;
    if (eff.mulKey) m[eff.mulKey] = (m[eff.mulKey] || 1) * Math.pow(eff.mul, level);
    if (eff.addKey) m[eff.addKey] = (m[eff.addKey] || 0) + eff.add * level;
    if (eff.dmgType) { m.dmgByType[eff.dmgType] = (m.dmgByType[eff.dmgType] || 1) * Math.pow(eff.tmul || eff.mul, level); }
    if (eff.dmgCat) { m.dmgByCat[eff.dmgCat] = (m.dmgByCat[eff.dmgCat] || 1) * Math.pow(eff.cmul || eff.mul, level); }
  };

  function statsDefault() {
    return { totalKills: 0, bossKills: 0, highestWave: 0, prestiges: 0, towersBuilt: 0,
      damageDone: 0, coinsEarned: 0, researchEarned: 0, steelEarned: 0, tokensEarned: 0,
      playTime: 0, abilitiesUsed: 0, wavesCleared: 0 };
  }

  const game = {
    map: null, core: null, boss: null,
    res: { coins: 0, steel: 0, research: 0, tokens: 0 },
    wave: 0, maxWave: 0, seed: 1,
    towers: [], walls: [], zombies: [], mines: [],
    zombiePool: null,
    selected: null, paused: false, gameOver: false, menuOpen: false,
    speed: 1, playTime: 0, _acc: 0, _last: 0, fps: 60, _fpsAcc: 0, _fpsN: 0,
    mods: null, quality: 'medium', qx: null,
    settings: { quality: 'medium', showFps: false, particles: true },
    stats: statsDefault(),
    unlocks: {},
    difficulty: 'normal',

    /* ------------------------------------------------------------- init --- */
    init() {
      this.qx = C.quality[this.quality];
      this.mods = ZBD.defaultMods();
      const canvas = U.$('game');
      ZBD.renderer.init(canvas);
      ZBD.systems.combat.init();
      ZBD.systems.particles.init();
      this.zombiePool = new U.Pool(() => new ZBD.Zombie(), (z) => z.reset());
      this.zombiePool.prime(120);
      ZBD.input.init(canvas);
      ZBD.ui.init && ZBD.ui.init();
      ZBD.environment && ZBD.environment.init && ZBD.environment.init();
      ZBD.systems.abilities && ZBD.systems.abilities.init && ZBD.systems.abilities.init();

      // audio unlocks on first interaction
      const startAudio = () => { ZBD.audio.init(); ZBD.audio.resume(); window.removeEventListener('pointerdown', startAudio); window.removeEventListener('keydown', startAudio); };
      U.on(window, 'pointerdown', startAudio); U.on(window, 'keydown', startAudio);

      const startLoop = () => { this._last = performance.now(); requestAnimationFrame((t) => this.frame(t)); };
      if (ZBD.save.exists()) {
        const data = ZBD.save.read();
        if (data) { this.applySave(data); startLoop(); }
        else this.showDifficultyScreen(() => { this.newGame(); startLoop(); });
      } else {
        this.showDifficultyScreen(() => { this.newGame(); startLoop(); });
      }
    },

    computeMods() {
      const m = ZBD.defaultMods();
      ZBD.systems.skills && ZBD.systems.skills.applyMods && ZBD.systems.skills.applyMods(m);
      ZBD.systems.research && ZBD.systems.research.applyMods && ZBD.systems.research.applyMods(m);
      ZBD.systems.prestige && ZBD.systems.prestige.applyMods && ZBD.systems.prestige.applyMods(m);
      this.mods = m;
      // refresh tower stats with new modifiers
      for (let i = 0; i < this.towers.length; i++) this.towers[i].recompute();
      if (this.core) { const frac = this.core.hp / this.core.maxHp; this.core.maxHp = C.core.hpByLevel[this.core.level] * m.coreHpMul; this.core.hp = this.core.maxHp * frac; }
      return m;
    },

    setQuality(name) { if (!C.quality[name]) return; this.quality = name; this.settings.quality = name; this.qx = C.quality[name]; this.requestSave(); },

    showDifficultyScreen(callback) {
      const sel = { v: this.difficulty || 'normal' };
      const screen = document.createElement('div');
      screen.id = 'diff-screen';
      const render = () => {
        screen.innerHTML = '';
        const card = document.createElement('div'); card.className = 'diff-card';
        const title = document.createElement('div'); title.className = 'diff-title'; title.textContent = '⚔ SELECT DIFFICULTY'; card.appendChild(title);
        const opts = document.createElement('div'); opts.className = 'diff-opts';
        ['easy', 'normal', 'hard'].forEach((k) => {
          const d = C.difficulty[k];
          const opt = document.createElement('div');
          opt.className = 'diff-opt' + (sel.v === k ? ' sel' : '');
          if (sel.v === k) opt.style.cssText = 'border-color:' + d.color + ';box-shadow:0 0 14px ' + U.rgba(d.color, 0.3);
          opt.innerHTML = '<div class="di">' + d.icon + '</div><div class="dn" style="color:' + d.color + '">' + d.label + '</div><div class="dd">' + d.desc + '</div>';
          opt.onclick = () => { sel.v = k; render(); };
          opts.appendChild(opt);
        });
        card.appendChild(opts);
        const btn = document.createElement('button'); btn.className = 'diff-start'; btn.textContent = '▶ BEGIN';
        btn.onclick = () => { this.difficulty = sel.v; screen.remove(); callback(); };
        card.appendChild(btn);
        screen.appendChild(card);
      };
      render(); document.body.appendChild(screen);
    },

    /* --------------------------------------------------------- new game --- */
    newGame(keepMeta) {
      this.seed = (Math.random() * 1e9) | 0;
      this.map = new ZBD.GameMap(); this.map.generate(this.seed);
      this.computeMods();
      this.core = new ZBD.CommandCenter(this.map);
      this.core.maxHp = C.core.hpByLevel[0] * this.mods.coreHpMul; this.core.hp = this.core.maxHp;
      const _diff = C.difficulty[this.difficulty] || C.difficulty.normal;
      this.res = { coins: C.start.coins + (this.mods.startCoins || 0) + _diff.startCoinBonus, steel: C.start.steel + (_diff.startSteelBonus || 0) + (this.mods.startSteel || 0), research: C.start.research, tokens: this.res.tokens || 0 };
      // Update difficulty badge
      const _db = document.getElementById('diff-badge');
      if (_db) { _db.textContent = _diff.label; _db.style.color = _diff.color; _db.style.background = U.rgba(_diff.color, 0.18); }
      this.towers.length = 0; this.walls.length = 0; this.zombies.length = 0; this.mines.length = 0;
      this.boss = null; this.selected = null; this.gameOver = false; this.paused = false; this.speed = 1;
      this.wave = 0; this.maxWave = 0; this.playTime = 0;
      if (!keepMeta) this.stats = statsDefault();
      ZBD.systems.combat.clear(); ZBD.systems.particles.clear();
      ZBD.systems.waves.reset();
      ZBD.systems.research && ZBD.systems.research.reset && ZBD.systems.research.reset();
      ZBD.systems.abilities && ZBD.systems.abilities.reset && ZBD.systems.abilities.reset();
      this.res.steel += (this.mods.startSteel || 0);
      ZBD.environment && ZBD.environment.reset && ZBD.environment.reset();
      ZBD.renderer.buildStatic(); ZBD.renderer.centerOn(this.core.x, this.core.y);
      ZBD.ui.hud && ZBD.ui.hud.hideBossBar();
      ZBD.ui.hud && ZBD.ui.hud.refresh && ZBD.ui.hud.refresh();
      ZBD.ui.buildMenu && ZBD.ui.buildMenu.refresh();
    },

    /* ---------------------------------------------------------- spawning -- */
    spawnZombie(id, x, y, mul) {
      const def = ZBD.data.zombieById[id]; if (!def) return null;
      const z = this.zombiePool.obtain(); z.spawn(def, x, y, mul); this.zombies.push(z); return z;
    },
    spawnMine(tx, ty, def) {
      const c = this.map.tileCenter(tx, ty);
      this.mines.push({ x: c.x, y: c.y, tx, ty, def });
    },

    spawnBoss(wave, sp) {
      // Real boss roster arrives in Phase 3; this scaled elite keeps boss waves working.
      if (ZBD.spawnRealBoss) return ZBD.spawnRealBoss(wave, sp);
      const mul = ZBD.systems.waves.mul(wave);
      const z = this.spawnZombie('ancient', sp.x, sp.y, mul);
      z.isBoss = true; z.maxHp = z.hp = z.maxHp * (6 + wave * 0.4); z.damage *= 2.4; z.size = 30; z.reward *= 8; z.armor += wave;
      this.boss = z;
      ZBD.ui.hud && ZBD.ui.hud.showBossBar(z, 'Wave ' + wave + ' Boss');
      ZBD.audio && ZBD.audio.sfx && ZBD.audio.sfx('boss');
      return z;
    },

    removeBuilding(b) {
      let arr = b.kind === 'wall' ? this.walls : this.towers, i = arr.indexOf(b);
      if (i >= 0) { arr[i] = arr[arr.length - 1]; arr.pop(); }
      this.map.clearBuilding(b.tx, b.ty); this.map.recomputeFlow();
      if (this.selected === b) this.deselect();
    },

    onZombieKilled(z) {
      const night = ZBD.environment && ZBD.environment.isNight && ZBD.environment.isNight();
      ZBD.systems.economy.killReward(z, night);
      ZBD.systems.particles.blood(z.x, z.y, U.mix(z.def.color2, '#7a1f1f', 0.5));
      ZBD.systems.particles.burst(z.x, z.y, z.isBoss ? 40 : 6, { color: z.def.color, spdMin: 20, spdMax: z.isBoss ? 320 : 120, lifeMin: 0.3, lifeMax: 0.7, additive: true });
      if (z.flags.explode) {
        const ex = z.flags.explode; ZBD.systems.particles.explosion(z.x, z.y, ex.r * 0.5, '#c2d24a');
        this._explodeBuildings(z.x, z.y, ex.r, ex.dmg);
      }
      if (z.isBoss) { this.boss = null; ZBD.ui.hud && ZBD.ui.hud.hideBossBar(); ZBD.systems.particles.explosion(z.x, z.y, 80, '#ffce54'); ZBD.renderer.shake(20, 0.6); }
      ZBD.systems.achievements && ZBD.systems.achievements.check && ZBD.systems.achievements.check();
    },
    _explodeBuildings(x, y, r, dmg) {
      for (const arr of [this.walls, this.towers]) {
        for (let i = arr.length - 1; i >= 0; i--) { const b = arr[i]; if (U.dist(x, y, b.x, b.y) <= r) { if (b.takeDamage(dmg)) this.removeBuilding(b); } }
      }
      if (U.dist(x, y, this.core.x, this.core.y) <= r + this.core.r) this.core.takeDamage(dmg);
    },

    /* ---------------------------------------------------------- update ---- */
    update(dt) {
      this.playTime += dt; this.stats.playTime = this.playTime;
      if (this.wave > this.maxWave) this.maxWave = this.wave;
      ZBD.environment && ZBD.environment.update && ZBD.environment.update(dt);
      ZBD.systems.research && ZBD.systems.research.update && ZBD.systems.research.update(dt);
      ZBD.systems.waves.update(dt);
      ZBD.systems.combat.buildGrid(this.zombies);
      for (let i = 0; i < this.towers.length; i++) this.towers[i].update(dt);
      for (let i = 0; i < this.walls.length; i++) this.walls[i].update(dt);
      for (let i = 0; i < this.zombies.length; i++) this.zombies[i].update(dt);
      ZBD.systems.combat.update(dt);
      ZBD.systems.abilities && ZBD.systems.abilities.update && ZBD.systems.abilities.update(dt);
      // process dead zombies
      const Z = this.zombies;
      for (let i = Z.length - 1; i >= 0; i--) {
        const z = Z[i];
        if (!z.alive) { this.onZombieKilled(z); if (!z.isBoss) this.zombiePool.recycle(z); Z[i] = Z[Z.length - 1]; Z.pop(); }
      }
      ZBD.systems.particles.update(dt);
      this.core.update(dt);
      ZBD.systems.achievements && ZBD.systems.achievements.check && ZBD.systems.achievements.check();
      if (this.core.hp <= 0 && !this.gameOver) this.doGameOver();
    },

    /* ------------------------------------------------------- frame loop --- */
    frame(t) {
      const realRaw = (t - this._last) / 1000; this._last = t;
      const real = Math.min(0.1, realRaw); // clamp to avoid spiral after tab switch
      // fps
      this._fpsAcc += realRaw; this._fpsN++;
      if (this._fpsAcc >= 0.5) { this.fps = Math.round(this._fpsN / this._fpsAcc); this._fpsAcc = 0; this._fpsN = 0; }

      if (!this.paused && !this.gameOver && !this.menuOpen) {
        ZBD.input.panKeys(real);
        this._acc += real;
        let steps = 0;
        while (this._acc >= STEP && steps < 6) {
          for (let s = 0; s < this.speed; s++) this.update(STEP);
          this._acc -= STEP; steps++;
        }
        ZBD.save.tick(realRaw);
      } else {
        ZBD.input.panKeys(real);
      }

      ZBD.renderer.render(real);
      ZBD.ui.hud && ZBD.ui.hud.update(real);
      ZBD.ui.panels && ZBD.ui.panels.update && ZBD.ui.panels.update();
      requestAnimationFrame((tt) => this.frame(tt));
    },

    /* -------------------------------------------------- selection / flow -- */
    select(b) { this.selected = b; ZBD.ui.towerPanel && ZBD.ui.towerPanel.show(b); ZBD.audio && ZBD.audio.sfx && ZBD.audio.sfx('click'); },
    deselect() { this.selected = null; ZBD.ui.towerPanel && ZBD.ui.towerPanel.hide(); },
    togglePause() { this.paused = !this.paused; ZBD.ui.hud && ZBD.ui.hud.refresh(); },
    setSpeed(n) { this.speed = n; this.paused = false; ZBD.ui.hud && ZBD.ui.hud.refresh(); },
    toggleStartOrPause() { if (!ZBD.systems.waves.active) { ZBD.systems.waves.startNext(); } else this.togglePause(); },
    requestSave() { ZBD.save.request(); },

    doGameOver() {
      this.gameOver = true; this.boss = null;
      ZBD.ui.hud && ZBD.ui.hud.hideBossBar();
      ZBD.audio && ZBD.audio.sfx && ZBD.audio.sfx('gameover');
      ZBD.audio && ZBD.audio.stopMusic && ZBD.audio.stopMusic();
      ZBD.renderer.shake(24, 0.8);
      ZBD.ui.hud && ZBD.ui.hud.showGameOver();
    },
    restart() { this.showDifficultyScreen(() => { this.newGame(true); ZBD.save.write(); }); },

    /* ---------------------------------------------------- serialization --- */
    serialize() {
      return {
        v: 1, seed: this.seed, res: this.res, wave: this.wave, maxWave: this.maxWave, difficulty: this.difficulty,
        core: { level: this.core.level, hp: this.core.hp },
        towers: this.towers.map((t) => ({ tx: t.tx, ty: t.ty, id: t.def.id, level: t.level, targeting: t.targeting, invested: t.invested, investedSteel: t.investedSteel })),
        walls: this.walls.map((w) => ({ tx: w.tx, ty: w.ty, tier: w.tierIndex, hp: w.hp, invested: w.invested, investedSteel: w.investedSteel })),
        stats: this.stats, settings: this.settings, quality: this.quality, unlocks: this.unlocks,
        env: ZBD.environment && ZBD.environment.serialize ? ZBD.environment.serialize() : null,
        audio: ZBD.audio ? ZBD.audio.serialize() : null,
        research: ZBD.systems.research && ZBD.systems.research.serialize ? ZBD.systems.research.serialize() : null,
        skills: ZBD.systems.skills && ZBD.systems.skills.serialize ? ZBD.systems.skills.serialize() : null,
        prestige: ZBD.systems.prestige && ZBD.systems.prestige.serialize ? ZBD.systems.prestige.serialize() : null,
        achievements: ZBD.systems.achievements && ZBD.systems.achievements.serialize ? ZBD.systems.achievements.serialize() : null,
      };
    },
    applySave(d) {
      try {
        // meta first (affects mods), then rebuild the run
        ZBD.systems.skills && ZBD.systems.skills.load && ZBD.systems.skills.load(d.skills);
        ZBD.systems.prestige && ZBD.systems.prestige.load && ZBD.systems.prestige.load(d.prestige);
        ZBD.systems.achievements && ZBD.systems.achievements.load && ZBD.systems.achievements.load(d.achievements);
        this.unlocks = d.unlocks || {};
        this.difficulty = d.difficulty || 'normal';
        this.seed = d.seed || ((Math.random() * 1e9) | 0);
        this.quality = d.quality || 'medium'; this.qx = C.quality[this.quality] || C.quality.medium;
        this.settings = Object.assign(this.settings, d.settings || {});
        ZBD.audio && ZBD.audio.load && ZBD.audio.load(d.audio);

        this.map = new ZBD.GameMap(); this.map.generate(this.seed);
        ZBD.systems.research && ZBD.systems.research.load && ZBD.systems.research.load(d.research);
        this.computeMods();

        this.core = new ZBD.CommandCenter(this.map);
        this.core.level = (d.core && d.core.level) || 0;
        this.core.maxHp = C.core.hpByLevel[this.core.level] * this.mods.coreHpMul;
        this.core.hp = Math.min(this.core.maxHp, (d.core && d.core.hp) || this.core.maxHp);

        this.res = Object.assign({ coins: 0, steel: 0, research: 0, tokens: 0 }, d.res || {});
        this.stats = Object.assign(statsDefault(), d.stats || {});
        this.wave = d.wave || 0; this.maxWave = d.maxWave || this.wave; this.playTime = this.stats.playTime || 0;

        this.towers.length = 0; this.walls.length = 0; this.zombies.length = 0; this.boss = null;
        (d.towers || []).forEach((t) => { const tw = new ZBD.Tower(t.tx, t.ty, t.id); tw.level = t.level || 1; tw.targeting = t.targeting || tw.targeting; tw.invested = t.invested || tw.invested; tw.investedSteel = t.investedSteel || 0; tw.recompute(); this.towers.push(tw); this.map.setBuilding(t.tx, t.ty, tw); });
        (d.walls || []).forEach((w) => { const wl = new ZBD.Wall(w.tx, w.ty, w.tier || 0); if (w.hp != null) wl.hp = w.hp; wl.invested = w.invested || wl.invested; wl.investedSteel = w.investedSteel || 0; this.walls.push(wl); this.map.setBuilding(w.tx, w.ty, wl); });
        this.map.recomputeFlow();

        ZBD.systems.combat.clear(); ZBD.systems.particles.clear();
        ZBD.systems.waves.reset(); ZBD.systems.waves.wave = this.wave;
        ZBD.environment && ZBD.environment.reset && ZBD.environment.reset(); ZBD.environment && ZBD.environment.load && ZBD.environment.load(d.env);
        this.gameOver = false; this.paused = false; this.speed = 1; this.selected = null;
        ZBD.renderer.buildStatic(); ZBD.renderer.centerOn(this.core.x, this.core.y);
        ZBD.ui.hud && ZBD.ui.hud.hideBossBar();
        ZBD.ui.hud && ZBD.ui.hud.refresh && ZBD.ui.hud.refresh();
        ZBD.ui.buildMenu && ZBD.ui.buildMenu.refresh();
      } catch (e) { console.warn('[ZBD] applySave failed, starting fresh', e); this.newGame(); }
    },
  };

  ZBD.game = game;
})();
