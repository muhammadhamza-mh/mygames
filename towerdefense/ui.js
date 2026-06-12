/* ============================================================
   ui.js — DOM bindings: HUD, tower bar (drag & drop + click
   to place), tower panel, menus, settings, keyboard input
   ============================================================ */

const UI = (() => {
  const $ = id => document.getElementById(id);
  let el = {};
  let ready = false;

  // drag state
  let dragging = false;
  let dragMoved = 0;
  let dragStartX = 0, dragStartY = 0;
  let ghostType = null;

  // caches to avoid DOM churn every frame
  let lastWaveText = '', lastStatusText = '', lastNextKey = '';
  let toastTimer = null, countdownTimer = null;

  const BUYABLE = ['xbow', 'torch', 'cannon', 'slow'];

  /* ================= init ================= */
  function init() {
    el = {
      canvas: $('game'),
      scoreVal: $('scoreVal'), bestVal: $('bestVal'),
      coinsVal: $('coinsVal'), coinsChip: $('coinsChip'),
      livesVal: $('livesVal'), livesChip: $('livesChip'),
      waveVal: $('waveVal'), waveStatus: $('waveStatus'), wavePreview: $('wavePreview'),
      waveBanner: $('waveBanner'), bannerTitle: $('bannerTitle'), bannerSub: $('bannerSub'),
      towerPanel: $('towerPanel'), panelName: $('panelName'), panelLevel: $('panelLevel'),
      panelPips: $('panelPips'), panelPath: $('panelPath'), panelStats: $('panelStats'),
      btnUpgrade: $('btnUpgrade'), btnSuper: $('btnSuper'), btnSell: $('btnSell'),
      btnClosePanel: $('btnClosePanel'),
      towerBar: $('towerBar'),
      btnNext: $('btnNext'), nextLabel: $('nextLabel'), nextSub: $('nextSub'),
      autoChk: $('autoChk'), btnPause: $('btnPause'),
      dmgFlash: $('dmgFlash'), toast: $('toast'),
      startScreen: $('startScreen'), seedChip: $('seedChip'), mapCountdown: $('mapCountdown'),
      menuBest: $('menuBest'), menuDailyBest: $('menuDailyBest'),
      btnPlay: $('btnPlay'), btnMenuSettings: $('btnMenuSettings'),
      pauseMenu: $('pauseMenu'), btnResume: $('btnResume'), btnRestartP: $('btnRestartP'),
      btnSettingsP: $('btnSettingsP'), btnExitP: $('btnExitP'),
      settingsModal: $('settingsModal'),
      volMaster: $('volMaster'), volSfx: $('volSfx'), volMusic: $('volMusic'),
      chkMusic: $('chkMusic'), selQuality: $('selQuality'), chkDmg: $('chkDmg'),
      btnResetBest: $('btnResetBest'), btnCloseSettings: $('btnCloseSettings'),
      gameOverScreen: $('gameOverScreen'), goScore: $('goScore'), goBest: $('goBest'),
      goWave: $('goWave'), goKills: $('goKills'), goNewBest: $('goNewBest'),
      btnRetry: $('btnRetry'), btnExitGo: $('btnExitGo'),
      dragGhost: $('dragGhost'),
      speedBtns: Array.from(document.querySelectorAll('#speedSeg .spd')),
    };

    buildCards();
    applySettingsToControls();
    wireEvents();
    ready = true;
    refreshAll();
  }

  /* ================= tower cards ================= */
  function buildCards() {
    el.towerBar.innerHTML = '';
    BUYABLE.forEach((type, i) => {
      const def = TOWER_TYPES[type];
      const card = document.createElement('div');
      card.className = 'tcard';
      card.dataset.type = type;
      card.innerHTML = `
        <kbd>${i + 1}</kbd>
        <canvas width="52" height="52"></canvas>
        <div class="tname">${def.name}</div>
        <div class="tcost">🪙${def.cost}</div>
        <div class="ttip">
          <div class="tt-name">${def.name}</div>
          ${def.desc}<br>
          <b>DMG</b> ${def.dmg} · <b>RATE</b> ${def.interval}s · <b>RNG</b> ${def.range}
          ${def.splash ? `· <b>SPLASH</b> ${def.splash}` : ''}
          ${def.slow ? `· <b>SLOW</b> ${Math.round(def.slow * 100)}%` : ''}
          ${def.burnDps ? `· <b>BURN</b> ${def.burnDps}/s` : ''}
          <br><span style="opacity:.7">Drag onto a green tile, or click then click the map.</span>
        </div>`;
      const cv = card.querySelector('canvas');
      TowerArt.icon(cv.getContext('2d'), type, 52);
      card.addEventListener('pointerdown', e => {
        if (e.button !== 0) return;
        e.preventDefault();
        onCardDown(type, card, e);
      });
      el.towerBar.appendChild(card);
    });
  }

  function cardFor(type) {
    return el.towerBar.querySelector(`.tcard[data-type="${type}"]`);
  }

  function updateCards() {
    for (const card of el.towerBar.children) {
      const def = TOWER_TYPES[card.dataset.type];
      card.classList.toggle('disabled', !Economy.canAfford(def.cost));
      card.classList.toggle('grabbed', Game.placing === card.dataset.type);
    }
  }

  /* ================= placement (drag & drop + sticky click) ================= */
  function onCardDown(type, card, e) {
    if (Game.phase !== 'playing') return;
    const def = TOWER_TYPES[type];
    if (!Economy.canAfford(def.cost)) {
      AudioSys.play('deny');
      toast(`Need 🪙${def.cost} for ${def.name}`);
      return;
    }
    AudioSys.play('click');
    setPlacing(type);
    dragging = true;
    dragMoved = 0;
    dragStartX = e.clientX; dragStartY = e.clientY;
    moveGhost(e.clientX, e.clientY);
  }

  function setPlacing(type) {
    Game.placing = type;
    if (type) {
      Game.selectTower(null);
      if (ghostType !== type) {
        ghostType = type;
        const gc = el.dragGhost.querySelector('canvas');
        TowerArt.icon(gc.getContext('2d'), type, 56);
      }
    } else {
      el.dragGhost.classList.add('hidden');
    }
    updateCards();
  }

  function moveGhost(cx, cy) {
    if (!Game.placing) return;
    // ghost div only while pointer is over DOM UI; on canvas we draw in-world
    if (Game.mouse.inside) {
      el.dragGhost.classList.add('hidden');
    } else {
      el.dragGhost.classList.remove('hidden');
      el.dragGhost.style.left = cx + 'px';
      el.dragGhost.style.top = cy + 'px';
    }
  }

  function updateMouseFromEvent(e) {
    const rect = el.canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width * MapGen.W;
    const y = (e.clientY - rect.top) / rect.height * MapGen.H;
    const inside = x >= 0 && x < MapGen.W && y >= 0 && y < MapGen.H &&
      e.clientX >= rect.left && e.clientX <= rect.right &&
      e.clientY >= rect.top && e.clientY <= rect.bottom;
    Game.mouse.x = x; Game.mouse.y = y;
    Game.mouse.c = Math.floor(x / MapGen.CELL);
    Game.mouse.r = Math.floor(y / MapGen.CELL);
    Game.mouse.inside = inside;
  }

  function wirePointer() {
    document.addEventListener('pointermove', e => {
      updateMouseFromEvent(e);
      if (dragging) {
        dragMoved = Math.max(dragMoved, Math.hypot(e.clientX - dragStartX, e.clientY - dragStartY));
      }
      moveGhost(e.clientX, e.clientY);
    });

    document.addEventListener('pointerup', e => {
      if (e.button !== 0) return;
      updateMouseFromEvent(e);
      if (dragging) {
        dragging = false;
        if (dragMoved >= 8) {
          // true drag — drop attempt, then exit placement mode either way
          if (Game.mouse.inside) Game.tryPlaceAt(Game.mouse.c, Game.mouse.r);
          setPlacing(null);
        }
        // small movement = click: keep sticky placing, ghost follows cursor
      }
    });

    el.canvas.addEventListener('pointerdown', e => {
      if (Game.phase !== 'playing') return;
      updateMouseFromEvent(e);
      if (e.button === 2) {
        if (Game.placing) setPlacing(null);
        else Game.selectTower(null);
        return;
      }
      if (e.button !== 0) return;
      if (dragging) return; // drop handled on pointerup
      if (Game.placing) {
        Game.tryPlaceAt(Game.mouse.c, Game.mouse.r);
        return;
      }
      // select / deselect towers
      const t = Towers.at(Game.mouse.c, Game.mouse.r);
      Game.selectTower(t);
      if (t) AudioSys.play('click');
    });

    el.canvas.addEventListener('contextmenu', e => e.preventDefault());
    document.addEventListener('pointerdown', () => AudioSys.unlock(), { once: true });
  }

  /* ================= keyboard ================= */
  function wireKeyboard() {
    document.addEventListener('keydown', e => {
      if (e.repeat) return;
      const k = e.key.toLowerCase();

      if (k === 'escape') {
        if (!el.settingsModal.classList.contains('hidden')) showSettings(false);
        else if (Game.phase === 'playing' && Game.paused) Game.togglePause();
        else if (Game.placing) setPlacing(null);
        else if (Game.selected) Game.selectTower(null);
        else if (Game.phase === 'playing') Game.togglePause();
        return;
      }
      if (Game.phase !== 'playing') return;

      if (k >= '1' && k <= '4') {
        const type = BUYABLE[+k - 1];
        if (Game.placing === type) setPlacing(null);
        else if (Economy.canAfford(TOWER_TYPES[type].cost)) { setPlacing(type); AudioSys.play('click'); }
        else { AudioSys.play('deny'); toast(`Need 🪙${TOWER_TYPES[type].cost} for ${TOWER_TYPES[type].name}`); }
      } else if (k === ' ') {
        e.preventDefault();
        if (Game.paused) Game.togglePause();
        else if (Waves.canStart()) Waves.requestNext({});
        else Game.togglePause();
      } else if (k === 'f') {
        const order = [1, 2, 4, 8];
        Game.setSpeed(order[(order.indexOf(Game.targetSpeed) + 1) % order.length]);
      } else if (k === 'a') {
        el.autoChk.checked = !el.autoChk.checked;
        Game.setAuto(el.autoChk.checked);
      } else if (k === 'p') {
        Game.togglePause();
      } else if (k === 'm') {
        const s = SaveSys.data.settings;
        s.volMaster = s.volMaster > 0 ? 0 : (parseInt(el.volMaster.value, 10) || 80) / 100;
        AudioSys.applyVolumes();
        toast(s.volMaster === 0 ? '🔇 Muted' : '🔊 Sound on');
      }
    });
  }

  /* ================= buttons / menus ================= */
  function wireEvents() {
    wirePointer();
    wireKeyboard();

    el.btnPlay.addEventListener('click', () => { AudioSys.unlock(); AudioSys.play('click'); Game.start(); });
    el.btnMenuSettings.addEventListener('click', () => { AudioSys.play('click'); showSettings(true); });

    el.btnNext.addEventListener('click', () => {
      if (Game.phase === 'playing' && Waves.canStart()) {
        AudioSys.play('click');
        Waves.requestNext({});
      }
    });

    el.speedBtns.forEach(b =>
      b.addEventListener('click', () => { AudioSys.play('click'); Game.setSpeed(+b.dataset.s); }));

    el.autoChk.addEventListener('change', () => Game.setAuto(el.autoChk.checked));
    el.btnPause.addEventListener('click', () => Game.togglePause());

    // tower panel
    el.btnClosePanel.addEventListener('click', () => Game.selectTower(null));
    el.btnUpgrade.addEventListener('click', () => {
      const t = Game.selected;
      if (t && t.upgrade()) { refreshPanel(); updateCards(); }
      else AudioSys.play('deny');
    });
    el.btnSuper.addEventListener('click', () => {
      const t = Game.selected;
      if (t && t.superUpgrade()) { refreshPanel(); updateCards(); toast('⭐ SUPER CANNON deployed!'); }
      else AudioSys.play('deny');
    });
    el.btnSell.addEventListener('click', () => {
      const t = Game.selected;
      if (!t) return;
      Towers.sell(t);
      Game.selectTower(null);
      updateCards();
    });

    // pause menu
    el.btnResume.addEventListener('click', () => Game.togglePause());
    el.btnRestartP.addEventListener('click', () => { AudioSys.play('click'); Game.restart(); });
    el.btnSettingsP.addEventListener('click', () => { AudioSys.play('click'); showSettings(true); });
    el.btnExitP.addEventListener('click', () => { AudioSys.play('click'); Game.toMenu(); });

    // game over
    el.btnRetry.addEventListener('click', () => { AudioSys.play('click'); Game.restart(); });
    el.btnExitGo.addEventListener('click', () => { AudioSys.play('click'); Game.toMenu(); });

    // settings
    const s = SaveSys.data.settings;
    el.volMaster.addEventListener('input', () => { s.volMaster = el.volMaster.value / 100; AudioSys.applyVolumes(); SaveSys.save(); });
    el.volSfx.addEventListener('input', () => { s.volSfx = el.volSfx.value / 100; AudioSys.applyVolumes(); SaveSys.save(); });
    el.volMusic.addEventListener('input', () => { s.volMusic = el.volMusic.value / 100; AudioSys.applyVolumes(); SaveSys.save(); });
    el.chkMusic.addEventListener('change', () => { AudioSys.setMusicOn(el.chkMusic.checked); SaveSys.save(); });
    el.selQuality.addEventListener('change', () => { s.quality = el.selQuality.value; SaveSys.save(); });
    el.chkDmg.addEventListener('change', () => { s.dmgNumbers = el.chkDmg.checked; SaveSys.save(); });
    el.btnResetBest.addEventListener('click', () => {
      SaveSys.resetBest();
      Game.best = 0;
      refreshScore(); refreshMenuStats();
      toast('Best score reset');
    });
    el.btnCloseSettings.addEventListener('click', () => { AudioSys.play('click'); showSettings(false); });

    // settings switch spans (checkbox is display:none)
    document.querySelectorAll('.switch[data-for]').forEach(sw => {
      sw.addEventListener('click', () => {
        const chk = $(sw.dataset.for);
        chk.checked = !chk.checked;
        chk.dispatchEvent(new Event('change'));
      });
    });
  }

  function applySettingsToControls() {
    const s = SaveSys.data.settings;
    el.volMaster.value = Math.round(s.volMaster * 100);
    el.volSfx.value = Math.round(s.volSfx * 100);
    el.volMusic.value = Math.round(s.volMusic * 100);
    el.chkMusic.checked = s.musicOn;
    el.selQuality.value = s.quality;
    el.chkDmg.checked = s.dmgNumbers;
    el.autoChk.checked = !!s.auto;
  }

  /* ================= HUD refresh ================= */
  function refreshAll() {
    refreshCoins(); refreshLives(); refreshScore(); refreshWave();
    refreshNextBtn(); updateWavePreview(); syncSpeed(); updateCards();
  }

  function refreshCoins() {
    el.coinsVal.textContent = fmtNum(Economy.coins);
    el.coinsChip.classList.remove('flash');
    void el.coinsChip.offsetWidth;
    el.coinsChip.classList.add('flash');
    updateCards();
    if (Game.selected) refreshPanel();
  }

  function refreshLives() {
    el.livesVal.textContent = Game.lives;
    el.livesChip.classList.toggle('critical', Game.lives <= 5 && Game.lives > 0);
  }

  function livesHitAnim() {
    el.livesChip.classList.remove('pulse');
    void el.livesChip.offsetWidth;
    el.livesChip.classList.add('pulse');
  }

  function refreshScore() {
    el.scoreVal.textContent = fmtNum(Game.score);
    el.bestVal.textContent = fmtNum(Game.best);
  }

  function refreshWave() {
    const wt = String(Waves.wave);
    if (wt !== lastWaveText) { el.waveVal.textContent = wt; lastWaveText = wt; }
    let st;
    if (Waves.state === 'spawning' || Waves.state === 'active') st = `· ${Enemies.list.length} left`;
    else if (Waves.state === 'intermission') st = '· cleared';
    else st = '· ready';
    if (st !== lastStatusText) { el.waveStatus.textContent = st; lastStatusText = st; }
  }

  function refreshNextBtn() {
    let label, sub = '', enabled = false, key;
    if (Game.phase !== 'playing') {
      label = '▶ NEXT WAVE';
      key = 'off';
    } else if (Waves.canStart()) {
      enabled = true;
      label = Waves.wave === 0 ? '▶ START WAVE 1' : `▶ WAVE ${Waves.wave + 1}`;
      if (Game.auto && Waves.autoTimer !== null) {
        sub = `AUTO IN ${Math.max(0, Waves.autoTimer).toFixed(1)}s · +${(Waves.wave + 1) * 5}🪙`;
        key = 'auto' + sub;
      } else {
        sub = Waves.wave === 0 ? 'BUILD YOUR DEFENSE FIRST' : 'MANUAL · NO BONUS';
        key = 'ready' + label;
      }
    } else {
      label = `WAVE ${Waves.wave} RUNNING`;
      sub = `${Enemies.list.length} ENEMIES LEFT`;
      key = 'run' + Enemies.list.length;
    }
    if (key === lastNextKey) return;
    lastNextKey = key;
    el.nextLabel.textContent = label;
    el.nextSub.textContent = sub;
    el.btnNext.disabled = !enabled;
    el.btnNext.classList.toggle('ready', enabled);
  }

  function updateWavePreview() {
    if (Game.phase === 'playing' && Waves.canStart()) {
      const items = Waves.preview(Waves.wave + 1);
      el.wavePreview.innerHTML = 'Next: ' + items.map(it =>
        `<span class="pv"><i style="background:${ENEMY_TYPES[it.type].color}"></i>${it.count}</span>`
      ).join('');
    } else {
      el.wavePreview.innerHTML = '';
    }
  }

  function syncSpeed() {
    el.speedBtns.forEach(b => b.classList.toggle('active', +b.dataset.s === Game.targetSpeed));
  }

  function syncAuto() { el.autoChk.checked = Game.auto; }

  /* ================= tower panel ================= */
  function openPanel() { el.towerPanel.classList.remove('hidden'); refreshPanel(); }
  function closePanel() { el.towerPanel.classList.add('hidden'); }

  function refreshPanel() {
    const t = Game.selected;
    if (!t) return;
    const def = t.def;
    el.panelName.textContent = def.name;
    el.panelName.style.color = def.color;
    el.panelLevel.textContent = t.level >= MAX_LEVEL ? 'LEVEL MAX' : `LEVEL ${t.level} / ${MAX_LEVEL}`;

    // upgrade pips
    if (el.panelPips.children.length !== MAX_LEVEL) {
      el.panelPips.innerHTML = '<i></i>'.repeat(MAX_LEVEL);
    }
    Array.from(el.panelPips.children).forEach((pip, i) => {
      pip.className = i < t.level ? (t.level >= MAX_LEVEL ? 'max' : 'on') : '';
    });

    el.panelPath.innerHTML = t.type === 'xbow'
      ? `Upgrade Path: X-Bow → <b>⭐ Super Cannon</b> (at Lv ${MAX_LEVEL})`
      : t.type === 'super' ? 'Upgrade Path: <b>⭐ Final Form</b>' : 'Upgrade Path: Mastery';

    // stats grid
    const fmt1 = v => v >= 100 ? Math.round(v) : Math.round(v * 10) / 10;
    let stats = `
      <div class="st"><span>DAMAGE</span><b>${fmt1(t.damage())}</b></div>
      <div class="st"><span>FIRE RATE</span><b>${t.interval().toFixed(2)}s</b></div>
      <div class="st"><span>RANGE</span><b>${Math.round(t.range())}</b></div>
      <div class="st"><span>DPS</span><b>${fmt1(t.dps())}</b></div>`;
    if (t.splash()) stats += `<div class="st"><span>SPLASH</span><b>${Math.round(t.splash())}</b></div>`;
    if (t.def.burnDps) stats += `<div class="st"><span>BURN</span><b>${fmt1(t.burnDps())}/s</b></div>`;
    if (t.def.slow) stats += `<div class="st"><span>SLOW</span><b>${Math.round(t.slowPct() * 100)}%</b></div>
      <div class="st"><span>SLOW TIME</span><b>${t.slowDur().toFixed(1)}s</b></div>`;
    el.panelStats.innerHTML = stats;

    // buttons
    const upCost = t.upgradeCost();
    if (upCost === null) {
      el.btnUpgrade.textContent = '★ MAX LEVEL';
      el.btnUpgrade.disabled = true;
    } else {
      el.btnUpgrade.innerHTML = `⬆ UPGRADE — 🪙${upCost}`;
      el.btnUpgrade.disabled = !Economy.canAfford(upCost);
    }
    if (t.canSuper()) {
      el.btnSuper.classList.remove('hidden');
      el.btnSuper.innerHTML = `⭐ SUPER CANNON — 🪙${TOWER_TYPES.super.cost}`;
      el.btnSuper.disabled = !Economy.canAfford(TOWER_TYPES.super.cost);
    } else {
      el.btnSuper.classList.add('hidden');
    }
    el.btnSell.innerHTML = `💰 SELL — +🪙${t.sellRefund()}`;
  }

  /* ================= banner / toast / overlays ================= */
  function banner(title, sub, boss) {
    el.bannerTitle.textContent = title;
    el.bannerSub.textContent = sub || '';
    el.waveBanner.classList.remove('hidden', 'show', 'boss');
    if (boss) el.waveBanner.classList.add('boss');
    void el.waveBanner.offsetWidth;
    el.waveBanner.classList.add('show');
  }

  function toast(msg, dur = 2600) {
    el.toast.textContent = msg;
    el.toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.add('hidden'), dur);
  }

  function damageFlash() {
    el.dmgFlash.classList.add('hit');
    livesHitAnim();
    setTimeout(() => el.dmgFlash.classList.remove('hit'), 70);
  }

  function refreshMenuStats() {
    el.menuBest.textContent = fmtNum(SaveSys.data.best);
    const d = SaveSys.data.daily;
    el.menuDailyBest.textContent = d.bestScore > 0
      ? `${fmtNum(d.bestScore)} (W${d.bestWave})` : '—';
  }

  function showStart() {
    el.seedChip.textContent = 'Map Seed: ' + Game.map.seed + ' · ' + Game.map.theme.name;
    refreshMenuStats();
    el.startScreen.classList.remove('hidden');
    clearInterval(countdownTimer);
    const tick = () => {
      const now = new Date();
      const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
      let ms = next - now;
      const h = Math.floor(ms / 3600000); ms -= h * 3600000;
      const m = Math.floor(ms / 60000); ms -= m * 60000;
      const sec = Math.floor(ms / 1000);
      el.mapCountdown.textContent =
        `New map in ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
    };
    tick();
    countdownTimer = setInterval(tick, 1000);
  }

  function hideStart() {
    el.startScreen.classList.add('hidden');
    clearInterval(countdownTimer);
  }

  function showPause(on) { el.pauseMenu.classList.toggle('hidden', !on); }
  function showSettings(on) { el.settingsModal.classList.toggle('hidden', !on); }

  function showGameOver(stats) {
    el.goScore.textContent = fmtNum(stats.score);
    el.goBest.textContent = fmtNum(stats.best);
    el.goWave.textContent = stats.wave;
    el.goKills.textContent = fmtNum(stats.kills);
    el.goNewBest.classList.toggle('hidden', !stats.newBest);
    el.gameOverScreen.classList.remove('hidden');
  }

  function hideGameOver() { el.gameOverScreen.classList.add('hidden'); }

  return {
    get ready() { return ready; },
    init, refreshAll, refreshCoins, refreshLives, refreshScore, refreshWave,
    refreshNextBtn, updateWavePreview, updateCards, syncSpeed, syncAuto,
    openPanel, closePanel, refreshPanel,
    banner, toast, damageFlash,
    showStart, hideStart, showPause, showSettings, showGameOver, hideGameOver,
    refreshMenuStats, setPlacing,
  };
})();
