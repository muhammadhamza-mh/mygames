/* ============================================================================
 * Zombie Base Defense — systems/abilities.js
 * ----------------------------------------------------------------------------
 * The 8 special abilities: cooldown management, target-aiming flow, all effect
 * handlers (air strike, freeze, EMP, barrage, mines, heal, orbital, nuke),
 * the DOM hotbar (cooldown rings, lock state, hotkeys) and world-space drawing
 * of reticles / mines / orbital sweep. Activated from the hotbar or hotkeys;
 * the map tap (input.js) confirms the target.
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD, U = ZBD.utils, C = ZBD.config;

  const abilities = {
    cd: {}, aiming: null, mines: [], barrages: [], orbital: null, _bar: null, _btns: {},

    init() { this.reset(); this.initHotbar(); },
    reset() { this.cd = {}; this.aiming = null; this.mines = []; this.barrages = []; this.orbital = null; },

    unlocked(d) { return (ZBD.game.maxWave || 0) >= d.unlock; },
    ready(id) { return (this.cd[id] || 0) <= 0; },

    activate(id) {
      const d = ZBD.data.abilityById[id];
      if (!this.unlocked(d)) { ZBD.ui.hud.toast(d.name + ' unlocks at Wave ' + d.unlock, 'warn'); return; }
      if (!this.ready(id)) return;
      ZBD.systems.build.cancel();
      if (d.targeted) { this.aiming = id; ZBD.ui.hud.toast('Select a target for ' + d.name, 'warn', 1200); }
      else this.cast(id, ZBD.game.core.x, ZBD.game.core.y);
    },
    cancelAiming() { this.aiming = null; },

    cast(id, x, y) {
      const d = ZBD.data.abilityById[id], g = ZBD.game, P = ZBD.systems.particles, K = ZBD.systems.combat;
      if (!this.ready(id) || !this.unlocked(d)) return false;
      const scale = 1 + g.wave * 0.2, dmg = d.dmg * scale;
      switch (d.kind) {
        case 'airstrike':
          for (let i = 0; i < 7; i++) { const px = x + U.range(-d.radius, d.radius), py = y + U.range(-d.radius, d.radius); P.explosion(px, py, 32, '#ff7a3c'); K.areaDamage(px, py, 40, dmg, 'explosive', {}, null); }
          ZBD.renderer.shake(10, 0.4); break;
        case 'freeze':
          K.areaDamage(x, y, d.radius, dmg, 'freeze', {}, null);
          K.queryCircle(x, y, d.radius, (z) => { z.applySlow(0.85, 3.5); z.applyStun(1.2); });
          P.ring(x, y, d.radius, '#bfeaff'); for (let i = 0; i < 14; i++) P.emit({ x, y, vx: U.range(-180, 180), vy: U.range(-180, 180), life: 0.6, size: U.range(2, 4), color: '#bfeaff', additive: true }); break;
        case 'emp':
          K.queryCircle(x, y, d.radius, (z) => { z.applyStun(3); P.spark(z.x, z.y, 0, '#9fe6ff'); });
          P.ring(x, y, d.radius, '#9fe6ff'); P.ring(x, y, d.radius * 0.6, '#9fe6ff'); break;
        case 'barrage':
          this.barrages.push({ x, y, r: d.radius, dmg, left: 12, t: 0 }); break;
        case 'mines':
          for (let i = 0; i < 6; i++) this.mines.push({ x: x + U.range(-d.radius, d.radius), y: y + U.range(-d.radius, d.radius), dmg, armed: 0.5 }); break;
        case 'heal': {
          const h = g.core.maxHp * 0.25; g.core.hp = Math.min(g.core.maxHp, g.core.hp + h);
          P.ring(g.core.x, g.core.y, g.core.r * 1.5, '#39d98a'); P.text(g.core.x, g.core.y - g.core.r, '+' + U.fmt(h), '#39d98a', { size: 16 }); break;
        }
        case 'orbital': this.orbital = { x, y, ang: 0, t: 2.6, dmg: dmg, r: d.radius }; break;
        case 'nuke':
          P.explosion(x, y, d.radius * 0.8, '#ffd27a'); K.areaDamage(x, y, d.radius, dmg, 'explosive', {}, null);
          K.addField(x, y, d.radius * 0.7, dmg * 0.08, 4, 'fire', null); ZBD.renderer.shake(28, 0.8);
          for (let i = 0; i < 30; i++) P.emit({ x, y, vx: U.range(-300, 300), vy: U.range(-300, 300), life: U.range(0.4, 0.9), size: U.range(2, 6), color: i % 2 ? '#ff7a3c' : '#ffe08a', additive: true }); break;
      }
      this.cd[id] = d.cooldown * (g.mods.abilityCdMul || 1);
      g.stats.abilitiesUsed++;
      ZBD.audio && ZBD.audio.sfx('ability');
      ZBD.systems.achievements && ZBD.systems.achievements.check();
      return true;
    },

    // map tap confirms an aimed ability (called from input)
    onMapTap(wx, wy) {
      if (!this.aiming) return false;
      const id = this.aiming; this.aiming = null; this.cast(id, wx, wy); return true;
    },

    update(dt) {
      for (const id in this.cd) if (this.cd[id] > 0) this.cd[id] = Math.max(0, this.cd[id] - dt);
      const K = ZBD.systems.combat, P = ZBD.systems.particles;
      // barrages
      for (let i = this.barrages.length - 1; i >= 0; i--) {
        const b = this.barrages[i]; b.t -= dt;
        if (b.t <= 0 && b.left > 0) { b.t = 0.16; b.left--; const px = b.x + U.range(-b.r, b.r), py = b.y + U.range(-b.r, b.r); P.explosion(px, py, 26, '#ff7a3c'); K.areaDamage(px, py, 36, b.dmg, 'explosive', {}, null); }
        if (b.left <= 0) { this.barrages.splice(i, 1); }
      }
      // mines
      for (let i = this.mines.length - 1; i >= 0; i--) {
        const m = this.mines[i]; if (m.armed > 0) { m.armed -= dt; continue; }
        let hit = false; K.queryCircle(m.x, m.y, 30, () => { hit = true; });
        if (hit) { P.explosion(m.x, m.y, 40, '#ffce54'); K.areaDamage(m.x, m.y, 58, m.dmg, 'explosive', {}, null); this.mines.splice(i, 1); }
      }
      // orbital sweep
      if (this.orbital) {
        const o = this.orbital; o.t -= dt; o.ang += dt * 3.2;
        K.areaDamage(o.x, o.y, o.r, o.dmg * dt * 6, 'energy', {}, null);
        if (Math.random() < 0.6) P.emit({ x: o.x + U.range(-o.r, o.r), y: o.y + U.range(-o.r, o.r), life: 0.4, size: 3, color: '#ff86a0', additive: true });
        if (o.t <= 0) this.orbital = null;
      }
    },

    draw(ctx) {
      // aiming reticle
      if (this.aiming) {
        const d = ZBD.data.abilityById[this.aiming], x = ZBD.input.mouseWX, y = ZBD.input.mouseWY;
        ctx.save(); ctx.strokeStyle = U.rgba('#46b1ff', 0.8); ctx.fillStyle = U.rgba('#46b1ff', 0.1); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, d.radius, 0, U.TWO_PI); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x - 10, y); ctx.lineTo(x + 10, y); ctx.moveTo(x, y - 10); ctx.lineTo(x, y + 10); ctx.stroke(); ctx.restore();
      }
      // mines
      for (let i = 0; i < this.mines.length; i++) { const m = this.mines[i]; ctx.fillStyle = m.armed > 0 ? '#888' : '#ffce54'; ctx.beginPath(); ctx.arc(m.x, m.y, 5, 0, U.TWO_PI); ctx.fill(); ctx.fillStyle = '#ff5470'; ctx.beginPath(); ctx.arc(m.x, m.y, 2, 0, U.TWO_PI); ctx.fill(); }
      // orbital beams
      if (this.orbital) {
        const o = this.orbital; ctx.save(); ctx.globalCompositeOperation = 'lighter';
        for (let k = 0; k < 3; k++) { const a = o.ang + k * 2.09; ctx.strokeStyle = U.rgba('#ff86a0', 0.6); ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(o.x + Math.cos(a) * o.r, o.y + Math.sin(a) * o.r); ctx.stroke(); }
        ctx.fillStyle = U.rgba('#ff86a0', 0.12); ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, U.TWO_PI); ctx.fill(); ctx.restore();
      }
    },

    /* ---------------------------------------------------------- hotbar ---- */
    initHotbar() {
      this._bar = U.$('ability-bar'); if (!this._bar) return;
      this._bar.innerHTML = ''; this._btns = {};
      ZBD.data.abilities.forEach((d) => {
        const b = U.el('button', 'ability');
        b.innerHTML = '<span class="ab-key">' + d.key + '</span><span class="ab-ico">' + d.icon + '</span><span class="ab-cd"></span><span class="ab-lock"></span>';
        ZBD.ui.tooltip && ZBD.ui.tooltip.bind(b, () => '<h4>' + d.name + '</h4><div class="tip-desc">' + d.desc + '</div><div class="tip-row"><span>Cooldown</span><b>' + d.cooldown + 's</b></div>' + (this.unlocked(d) ? '' : '<div class="tip-sub">Unlocks at Wave ' + d.unlock + '</div>'));
        U.on(b, 'click', () => this.activate(d.id));
        this._bar.appendChild(b); this._btns[d.id] = b;
      });
      U.on(window, 'keydown', (e) => { const d = ZBD.data.abilities.find((a) => a.key.toLowerCase() === e.key.toLowerCase()); if (d && !e.repeat) this.activate(d.id); });
    },
    updateHotbar() {
      if (!this._bar) return;
      for (let i = 0; i < ZBD.data.abilities.length; i++) {
        const d = ZBD.data.abilities[i], b = this._btns[d.id]; if (!b) continue;
        const un = this.unlocked(d), cd = this.cd[d.id] || 0, frac = un ? cd / d.cooldown : 0;
        b.classList.toggle('ready', un && cd <= 0); b.classList.toggle('aiming', this.aiming === d.id);
        b.disabled = !un || cd > 0;
        b.querySelector('.ab-cd').style.setProperty('--cd', (frac * 100) + '%');
        const lk = b.querySelector('.ab-lock'); lk.textContent = un ? '' : '🔒' + d.unlock;
      }
    },
  };

  ZBD.systems.abilities = abilities;
})();
