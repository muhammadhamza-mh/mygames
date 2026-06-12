/* ============================================================
   game.js — state machine, fixed-step sim loop, renderer
   (static map layer, portals/gates, entities, placement UI)
   ============================================================ */

const Game = {
  canvas: null, ctx: null,
  staticLayer: null,
  effDpr: 1,

  map: null,
  phase: 'menu',          // menu | playing | gameover
  paused: false,
  speed: 1, targetSpeed: 1,
  auto: false,

  lives: 20, score: 0, best: 0, kills: 0,
  time: 0,

  mouse: { x: 0, y: 0, c: -1, r: -1, inside: false },
  selected: null,
  placing: null,
  occupied: new Map(),
  gateFlash: [],
  notifiedSeed: '',

  /* ================= boot ================= */
  init() {
    SaveSys.load();
    this.best = SaveSys.data.best;
    this.auto = !!SaveSys.data.settings.auto;

    this.canvas = document.getElementById('game');
    this.ctx = this.canvas.getContext('2d');
    this.staticLayer = document.createElement('canvas');

    this.buildMap(MapGen.dailySeed());
    UI.init();
    UI.syncAuto();

    window.addEventListener('resize', () => this.fitStage());
    this.fitStage();

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.phase === 'playing' && !this.paused) this.togglePause();
    });
    window.addEventListener('beforeunload', () => this.saveProgress());
    setInterval(() => this.checkDailyRollover(), 30000);

    UI.showStart();
    requestAnimationFrame(ts => this.frame(ts));
  },

  buildMap(seed) {
    this.map = MapGen.generate(seed);
    SaveSys.syncDaily(seed);
    this.gateFlash = this.map.routes.map(() => 0);
    this.occupied.clear();
    this.renderStatic();
  },

  fitStage() {
    const s = clamp(Math.min((innerWidth - 18) / 1024, (innerHeight - 18) / 886), 0.4, 1.6);
    document.getElementById('stage').style.transform =
      `translate(-50%,-50%) scale(${s})`;
    const dpr = clamp((window.devicePixelRatio || 1) * s, 1, 2.5);
    if (Math.abs(dpr - this.effDpr) > 0.05) {
      this.effDpr = dpr;
      this.canvas.width = Math.round(MapGen.W * dpr);
      this.canvas.height = Math.round(MapGen.H * dpr);
      this.renderStatic();
    }
  },

  /* ================= flow ================= */
  start() {
    this.checkDailyRollover();
    this.phase = 'playing';
    this.paused = false;
    this.lives = 20;
    this.score = 0;
    this.kills = 0;
    this.time = 0;
    this.selected = null;
    this.placing = null;
    this.occupied.clear();
    this.gateFlash = this.map.routes.map(() => 0);

    Enemies.reset();
    Towers.reset();
    Projectiles.reset();
    Effects.reset();
    Waves.reset();
    Economy.reset(250);

    UI.hideStart();
    UI.hideGameOver();
    UI.showPause(false);
    UI.closePanel();
    UI.refreshAll();
    UI.banner('DEFEND!', `Daily map · ${this.map.seed}`);
    if (SaveSys.data.settings.musicOn) AudioSys.startMusic();
  },

  restart() {
    UI.showPause(false);
    UI.hideGameOver();
    this.start();
  },

  toMenu() {
    if (this.phase === 'playing' || this.phase === 'gameover') this.saveProgress();
    this.phase = 'menu';
    this.paused = false;
    this.placing = null;
    this.selected = null;
    UI.setPlacing(null);
    UI.closePanel();
    UI.showPause(false);
    UI.hideGameOver();
    this.checkDailyRollover();
    UI.showStart();
    UI.refreshMenuStats();
  },

  gameOver() {
    if (this.phase !== 'playing') return;
    this.phase = 'gameover';
    UI.setPlacing(null);
    this.selectTower(null);
    const newBest = SaveSys.recordRun(this.score, Waves.wave, this.map.seed);
    Effects.addShake(14);
    AudioSys.play('gameover');
    const stats = { score: this.score, best: SaveSys.data.best, wave: Waves.wave, kills: this.kills, newBest };
    setTimeout(() => { if (this.phase === 'gameover') UI.showGameOver(stats); }, 900);
  },

  togglePause() {
    if (this.phase !== 'playing') return;
    this.paused = !this.paused;
    UI.showPause(this.paused);
    AudioSys.play('click');
  },

  setSpeed(n) {
    this.targetSpeed = n;
    UI.syncSpeed();
  },

  setAuto(b) {
    this.auto = b;
    SaveSys.data.settings.auto = b;
    SaveSys.save();
    UI.syncAuto();
    UI.refreshNextBtn();
  },

  saveProgress() {
    if (this.score > 0) SaveSys.recordRun(this.score, Waves.wave, this.map.seed);
    else SaveSys.save();
  },

  checkDailyRollover() {
    const today = MapGen.dailySeed();
    if (this.map && this.map.seed === today) return;
    if (this.phase === 'menu' || !this.map) {
      this.buildMap(today);
      if (UI.ready) {
        UI.showStart();
        UI.toast('🗓️ A new daily map has arrived!');
      }
    } else if (this.notifiedSeed !== today) {
      this.notifiedSeed = today;
      UI.toast('🗓️ New daily map available — it loads after this run!');
    }
  },

  /* ================= gameplay hooks ================= */
  cellKey(c, r) { return c + ',' + r; },

  canPlaceAt(c, r) {
    if (c < 0 || c >= MapGen.COLS || r < 0 || r >= MapGen.ROWS) return false;
    const k = this.cellKey(c, r);
    return !this.map.pathCells.has(k) && !this.occupied.has(k);
  },

  tryPlaceAt(c, r) {
    if (this.phase !== 'playing' || !this.placing) return false;
    const type = this.placing;
    const def = TOWER_TYPES[type];
    if (!this.canPlaceAt(c, r)) {
      AudioSys.play('deny');
      return false;
    }
    if (!Economy.canAfford(def.cost)) {
      AudioSys.play('deny');
      UI.toast(`Need 🪙${def.cost} for ${def.name}`);
      UI.setPlacing(null);
      return false;
    }
    const t = Towers.place(type, c, r);
    if (!t) return false;
    UI.updateCards();
    if (!Economy.canAfford(def.cost)) UI.setPlacing(null); // can't afford another
    return true;
  },

  selectTower(t) {
    this.selected = t || null;
    if (t) UI.openPanel();
    else UI.closePanel();
  },

  loseLife(enemy) {
    if (this.phase !== 'playing') return;
    this.lives--;
    Waves.livesLostThisWave = true;
    this.gateFlash[enemy.routeIdx] = 0.7;
    UI.refreshLives();
    UI.damageFlash();
    Effects.addShake(7);
    const gate = this.map.routes[enemy.routeIdx];
    const gx = gate.points[gate.points.length - 1].x;
    Effects.text(gx, MapGen.H - 46, '-1 ❤', '#ff5a6e', 17, 1.1);
    AudioSys.play('leak');
    if (this.lives <= 0) {
      this.lives = 0;
      UI.refreshLives();
      this.gameOver();
    }
  },

  addScore(n) {
    this.score += n;
    if (this.score > this.best) this.best = this.score;
    UI.refreshScore();
  },

  onEnemyKilled(e) {
    this.kills++;
    this.addScore(e.scoreVal);
  },

  /* ================= main loop ================= */
  _last: 0, _acc: 0,

  frame(ts) {
    requestAnimationFrame(t => this.frame(t));
    const now = ts / 1000;
    const dt = Math.min(0.05, now - (this._last || now));
    this._last = now;

    // eased speed transition
    this.speed += (this.targetSpeed - this.speed) * Math.min(1, dt * 9);
    if (Math.abs(this.speed - this.targetSpeed) < 0.01) this.speed = this.targetSpeed;

    const STEP = 1 / 60, MAXSUB = 16;
    if (this.phase === 'playing' && !this.paused) {
      this._acc += dt * this.speed;
      let n = 0;
      while (this._acc >= STEP && n < MAXSUB) {
        this.update(STEP);
        this._acc -= STEP;
        n++;
      }
      if (n >= MAXSUB) this._acc = 0; // don't spiral on slow frames
    } else if (this.phase === 'gameover') {
      Effects.update(dt); // let death particles finish behind the overlay
    } else if (this.phase === 'menu') {
      this.time += dt * 0.45; // gentle idle animation behind the start screen
      Effects.update(dt);
    }

    this.render();
  },

  update(dt) {
    this.time += dt;
    Waves.update(dt);
    Enemies.update(dt);
    Towers.update(dt);
    Projectiles.update(dt);
    Effects.update(dt);
    for (let i = 0; i < this.gateFlash.length; i++) {
      if (this.gateFlash[i] > 0) this.gateFlash[i] -= dt;
    }
  },

  /* ================= static map layer ================= */
  renderStatic() {
    if (!this.map) return;
    const { CELL, COLS, ROWS, W, H } = MapGen;
    const th = this.map.theme;
    const layer = this.staticLayer;
    const dpr = this.effDpr;
    layer.width = Math.round(W * dpr);
    layer.height = Math.round(H * dpr);
    const g = layer.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cellHash = (c, r) => {
      const v = Math.sin(c * 127.1 + r * 311.7) * 43758.5453;
      return v - Math.floor(v);
    };

    // grass tiles
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        g.fillStyle = (c + r) % 2 === 0 ? th.g1 : th.g2;
        g.fillRect(c * CELL, r * CELL, CELL, CELL);
        // speckles
        const h = cellHash(c, r);
        g.fillStyle = th.speck;
        g.globalAlpha = 0.35;
        for (let i = 0; i < 3; i++) {
          const hx = cellHash(c + i * 7, r + i * 3);
          const hy = cellHash(c + i * 13, r + i * 11);
          g.fillRect(c * CELL + 6 + hx * (CELL - 14), r * CELL + 6 + hy * (CELL - 14), 2.5, 2.5);
        }
        g.globalAlpha = 1;
        if (h > 0.82) {
          g.globalAlpha = 0.12;
          g.fillStyle = '#000';
          g.fillRect(c * CELL + 10, r * CELL + 10, CELL - 20, CELL - 20);
          g.globalAlpha = 1;
        }
      }
    }

    // placement grid lines
    g.strokeStyle = 'rgba(0,0,0,0.10)';
    g.lineWidth = 1;
    g.beginPath();
    for (let c = 1; c < COLS; c++) { g.moveTo(c * CELL + 0.5, 0); g.lineTo(c * CELL + 0.5, H); }
    for (let r = 1; r < ROWS; r++) { g.moveTo(0, r * CELL + 0.5); g.lineTo(W, r * CELL + 0.5); }
    g.stroke();

    // roads
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (const route of this.map.routes) {
      const pts = route.points;
      const trace = () => {
        g.beginPath();
        g.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
      };
      g.strokeStyle = th.pathEdge; g.lineWidth = 42; trace(); g.stroke();
      g.strokeStyle = th.path; g.lineWidth = 34; trace(); g.stroke();
      // worn center line
      g.strokeStyle = th.pathLine;
      g.lineWidth = 2.5;
      g.setLineDash([9, 13]);
      trace(); g.stroke();
      g.setLineDash([]);
    }

    // decorations
    for (const d of this.map.decos) {
      const x = d.c * CELL + CELL / 2 + d.ox;
      const y = d.r * CELL + CELL / 2 + d.oy;
      g.save();
      g.translate(x, y);
      g.scale(d.s, d.s);
      switch (d.kind) {
        case 'tree':
          g.fillStyle = 'rgba(0,0,0,0.2)';
          g.beginPath(); g.ellipse(2, 4, 9, 4, 0, 0, TAU); g.fill();
          g.fillStyle = '#5d4a36';
          g.fillRect(-1.5, -2, 3, 7);
          g.fillStyle = th.deco1;
          g.beginPath(); g.arc(0, -6, 8, 0, TAU); g.fill();
          g.fillStyle = th.deco2;
          g.beginPath(); g.arc(-2.5, -8.5, 4, 0, TAU); g.fill();
          break;
        case 'rock':
          g.fillStyle = 'rgba(0,0,0,0.18)';
          g.beginPath(); g.ellipse(1.5, 3, 7, 3, 0, 0, TAU); g.fill();
          g.fillStyle = th.rock;
          g.beginPath();
          g.moveTo(-6, 2); g.lineTo(-4, -4); g.lineTo(1, -6); g.lineTo(6, -2); g.lineTo(5, 3);
          g.closePath(); g.fill();
          g.fillStyle = 'rgba(255,255,255,0.22)';
          g.beginPath(); g.moveTo(-3, -3); g.lineTo(0, -4.5); g.lineTo(2, -2); g.closePath(); g.fill();
          break;
        case 'bush':
          g.fillStyle = th.deco1;
          g.beginPath(); g.arc(-3, 0, 4.5, 0, TAU); g.fill();
          g.beginPath(); g.arc(3, 1, 4, 0, TAU); g.fill();
          g.fillStyle = th.deco2;
          g.beginPath(); g.arc(0, -2, 4, 0, TAU); g.fill();
          break;
        case 'flowers':
          for (let i = 0; i < 4; i++) {
            g.fillStyle = i % 2 ? th.deco2 : '#fff';
            g.beginPath();
            g.arc((i % 2) * 8 - 4, Math.floor(i / 2) * 7 - 3, 1.8, 0, TAU);
            g.fill();
          }
          break;
      }
      g.restore();
    }
  },

  /* ================= dynamic render ================= */
  render() {
    if (!this.map) return;
    const ctx = this.ctx;
    const { CELL, W, H } = MapGen;
    const dpr = this.effDpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const so = Effects.shakeOffset();
    ctx.save();
    ctx.translate(so.x, so.y);

    // static layer (drawImage rescales backing store into logical units)
    ctx.drawImage(this.staticLayer, 0, 0, W, H);

    this.drawChevrons(ctx);
    this.drawPortalsAndGates(ctx);

    // selected tower range
    if (this.selected) this.drawRange(ctx, this.selected.x, this.selected.y, this.selected.range(), this.selected.def.color);

    // placement highlight (under entities)
    const placingValid = this.placing && this.mouse.inside && this.phase === 'playing' && !this.paused;
    if (placingValid) {
      const { c, r } = this.mouse;
      const ok = this.canPlaceAt(c, r);
      ctx.fillStyle = ok ? 'rgba(88,232,123,0.22)' : 'rgba(255,90,110,0.25)';
      ctx.fillRect(c * CELL, r * CELL, CELL, CELL);
      ctx.strokeStyle = ok ? 'rgba(88,232,123,0.85)' : 'rgba(255,90,110,0.9)';
      ctx.lineWidth = 2;
      ctx.strokeRect(c * CELL + 1, r * CELL + 1, CELL - 2, CELL - 2);
      if (ok) {
        const def = TOWER_TYPES[this.placing];
        this.drawRange(ctx, c * CELL + CELL / 2, r * CELL + CELL / 2, def.range, def.color);
      }
    }

    Towers.draw(ctx);
    Enemies.draw(ctx, 'ground');
    Projectiles.draw(ctx);
    Enemies.draw(ctx, 'air');

    // placement ghost on top
    if (placingValid && this.canPlaceAt(this.mouse.c, this.mouse.r)) {
      const def = TOWER_TYPES[this.placing];
      ctx.save();
      ctx.globalAlpha = 0.65;
      ctx.translate(this.mouse.c * CELL + CELL / 2, this.mouse.r * CELL + CELL / 2);
      TowerArt.base(ctx, def, undefined);
      TowerArt.head(ctx, this.placing, def, -Math.PI / 2, 0, this.time, false);
      ctx.restore();
    }

    // selected tower glow ring
    if (this.selected) {
      const t = this.selected;
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.lineDashOffset = -this.time * 22;
      ctx.strokeRect(t.c * CELL + 3, t.r * CELL + 3, CELL - 6, CELL - 6);
      ctx.setLineDash([]);
    }

    Effects.draw(ctx);
    ctx.restore();
  },

  drawRange(ctx, x, y, range, color) {
    ctx.fillStyle = 'rgba(78,225,255,0.07)';
    ctx.beginPath();
    ctx.arc(x, y, range, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = color || 'rgba(78,225,255,0.5)';
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    ctx.arc(x, y, range, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  },

  drawChevrons(ctx) {
    const SPACING = 58;
    const off = (this.time * 36) % SPACING;
    ctx.fillStyle = 'rgba(255,255,255,0.20)';
    for (const route of this.map.routes) {
      const hint = { i: 0 };
      for (let s = off; s < route.total; s += SPACING) {
        const p = MapGen.sample(route, s, hint);
        if (p.y < -10 || p.y > MapGen.H + 10) continue;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.a);
        ctx.beginPath();
        ctx.moveTo(5, 0); ctx.lineTo(-3, -5.5); ctx.lineTo(-1, 0); ctx.lineTo(-3, 5.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
  },

  drawPortalsAndGates(ctx) {
    const t = this.time;
    this.map.routes.forEach((route, i) => {
      // spawn portal (top)
      const sx = route.points[0].x;
      ctx.save();
      ctx.translate(sx, 9);
      ctx.scale(1, 0.6);
      const glow = 0.55 + Math.sin(t * 3 + i) * 0.2;
      ctx.fillStyle = `rgba(110,80,200,${0.30 * glow})`;
      ctx.beginPath(); ctx.arc(0, 0, 26, 0, TAU); ctx.fill();
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = `rgba(170,140,255,${0.85 * glow})`;
      ctx.beginPath(); ctx.arc(0, 0, 19, t * 2.2, t * 2.2 + 3.9); ctx.stroke();
      ctx.strokeStyle = `rgba(120,220,255,${0.7 * glow})`;
      ctx.beginPath(); ctx.arc(0, 0, 13, -t * 3.1, -t * 3.1 + 3.4); ctx.stroke();
      ctx.fillStyle = `rgba(30,16,60,0.85)`;
      ctx.beginPath(); ctx.arc(0, 0, 9, 0, TAU); ctx.fill();
      ctx.restore();

      // exit gate (bottom)
      const gx = route.points[route.points.length - 1].x;
      const flash = clamp(this.gateFlash[i] / 0.7, 0, 1);
      ctx.save();
      ctx.translate(gx, MapGen.H);
      ctx.fillStyle = '#2e3247';
      ctx.fillRect(-30, -16, 60, 16);
      ctx.fillStyle = '#404663';
      ctx.fillRect(-34, -34, 13, 34);
      ctx.fillRect(21, -34, 13, 34);
      // battlements
      for (const bx of [-34, -29, -24, 21, 26, 31]) {
        ctx.fillRect(bx, -38, 4, 5);
      }
      // arch (the way "in")
      ctx.fillStyle = flash > 0 ? `rgba(${120 + 135 * flash},30,46,1)` : '#171a28';
      ctx.beginPath();
      ctx.moveTo(-13, 0);
      ctx.lineTo(-13, -14);
      ctx.arc(0, -14, 13, Math.PI, 0);
      ctx.lineTo(13, 0);
      ctx.closePath();
      ctx.fill();
      // flag
      ctx.strokeStyle = '#8a92ad';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(27, -34); ctx.lineTo(27, -52); ctx.stroke();
      ctx.fillStyle = flash > 0 ? '#ff5a6e' : '#4ee1ff';
      const wave = Math.sin(t * 5 + i) * 2;
      ctx.beginPath();
      ctx.moveTo(27, -52);
      ctx.lineTo(40, -48 + wave);
      ctx.lineTo(27, -44);
      ctx.closePath();
      ctx.fill();
      if (flash > 0) {
        ctx.globalAlpha = flash * 0.5;
        ctx.fillStyle = '#ff3050';
        ctx.fillRect(-40, -56, 80, 56);
        ctx.globalAlpha = 1;
      }
      ctx.restore();
    });
  },
};

document.addEventListener('DOMContentLoaded', () => Game.init());
