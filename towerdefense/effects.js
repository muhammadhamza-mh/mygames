/* ============================================================
   effects.js — pooled particles, floating texts, camera shake
   ============================================================ */

const Effects = (() => {
  /* ---- particle pool ---- */
  const MAX_HIGH = 650, MAX_LOW = 260;
  const particles = [];
  const pool = [];

  /* ---- floating text pool ---- */
  const texts = [];
  const textPool = [];
  const MAX_TEXTS = 90;

  let shakeMag = 0;

  const maxParticles = () =>
    SaveSys.data.settings.quality === 'low' ? MAX_LOW : MAX_HIGH;

  function getP() {
    const p = pool.pop() || {};
    p.x = 0; p.y = 0; p.vx = 0; p.vy = 0;
    p.life = 0; p.maxLife = 1;
    p.size = 3; p.size0 = 3;
    p.color = '#fff';
    p.kind = 'dot';        // dot | spark | smoke | flame | ring | snow
    p.gravity = 0;
    p.drag = 0;
    p.rot = 0; p.vrot = 0;
    p.grow = 0;            // px/s size change
    return p;
  }

  function emit(p) {
    if (particles.length >= maxParticles()) {
      // recycle the oldest
      pool.push(particles.shift());
    }
    particles.push(p);
  }

  function spawn(x, y, opts) {
    const p = getP();
    p.x = x; p.y = y;
    Object.assign(p, opts);
    p.maxLife = p.life;
    p.size0 = p.size;
    emit(p);
  }

  /* =========== public spawners =========== */

  function burst(x, y, color, n, speed, size, life) {
    n = SaveSys.data.settings.quality === 'low' ? Math.ceil(n / 2) : n;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const sp = speed * randf(0.3, 1);
      spawn(x, y, {
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: (life || 0.55) * randf(0.6, 1.2),
        size: (size || 3) * randf(0.7, 1.4),
        color, kind: 'dot', drag: 2.4,
      });
    }
  }

  function explosion(x, y, radius, color) {
    const q = SaveSys.data.settings.quality === 'low';
    spawn(x, y, { life: 0.32, size: radius * 0.35, grow: radius * 2.6, color: '#fff7e0', kind: 'ring' });
    spawn(x, y, { life: 0.22, size: radius * 0.6, color: 'rgba(255,236,180,0.9)', kind: 'flash' });
    burst(x, y, color || '#ffae3d', q ? 8 : 16, radius * 3.4, 3.5, 0.5);
    burst(x, y, '#ffe9b0', q ? 4 : 9, radius * 2.2, 2.2, 0.35);
    if (!q) {
      for (let i = 0; i < 5; i++) {
        spawn(x + randf(-8, 8), y + randf(-8, 8), {
          vx: randf(-22, 22), vy: randf(-46, -14),
          life: randf(0.7, 1.2), size: randf(7, 13),
          color: 'rgba(70,62,58,0.45)', kind: 'smoke', grow: 9, drag: 1.4,
        });
      }
    }
  }

  function flame(x, y, angle, spread, dist) {
    if (Math.random() < (SaveSys.data.settings.quality === 'low' ? 0.4 : 1)) {
      const a = angle + randf(-spread / 2, spread / 2);
      const sp = randf(0.55, 1) * dist * 2.0;
      spawn(x, y, {
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: randf(0.3, 0.55), size: randf(5, 9),
        color: choice(['#ffba4a', '#ff8a3d', '#ff6230', '#ffd98a']),
        kind: 'flame', drag: 1.9, grow: -7,
      });
    }
  }

  function frostHit(x, y) {
    burst(x, y, '#aef1ff', 7, 90, 2.5, 0.45);
    spawn(x, y, { life: 0.35, size: 6, grow: 70, color: '#7fe9ff', kind: 'ring' });
  }

  function snowflake(x, y) {
    spawn(x, y, {
      vx: randf(-9, 9), vy: randf(-18, -7),
      life: randf(0.5, 0.9), size: randf(1.6, 2.8),
      color: '#cdf4ff', kind: 'snow', gravity: 14,
    });
  }

  function muzzle(x, y, angle, color) {
    spawn(x, y, {
      vx: Math.cos(angle) * 60, vy: Math.sin(angle) * 60,
      life: 0.1, size: 7, color: color || '#fff2c0', kind: 'flash',
    });
  }

  function ring(x, y, startR, growSpeed, color, life) {
    spawn(x, y, { life: life || 0.5, size: startR, grow: growSpeed, color, kind: 'ring' });
  }

  function deathBurst(x, y, color, big) {
    burst(x, y, color, big ? 30 : 13, big ? 240 : 130, big ? 4.5 : 3, big ? 0.85 : 0.55);
    spawn(x, y, { life: big ? 0.5 : 0.3, size: 4, grow: big ? 300 : 130, color, kind: 'ring' });
    if (big) addShake(9);
  }

  function spawnPortalPulse(x, y, color) {
    ring(x, y, 6, 110, color || '#8fe8ff', 0.4);
  }

  /* coin shower for boss kills */
  function coinShower(x, y, n) {
    for (let i = 0; i < n; i++) {
      spawn(x + randf(-12, 12), y + randf(-12, 12), {
        vx: randf(-90, 90), vy: randf(-200, -90),
        life: randf(0.7, 1.15), size: randf(2.5, 4),
        color: choice(['#ffd35c', '#ffe9a0', '#f7b733']),
        kind: 'dot', gravity: 330, drag: 0.4,
      });
    }
  }

  /* =========== floating texts =========== */
  function text(x, y, str, color, size, life) {
    let t;
    if (texts.length >= MAX_TEXTS) t = texts.shift();
    else t = textPool.pop() || {};
    t.x = x + randf(-6, 6); t.y = y;
    t.str = str; t.color = color || '#fff';
    t.size = size || 13;
    t.life = t.maxLife = life || 0.9;
    t.vy = -42;
    texts.push(t);
  }

  function dmgText(x, y, amount, color) {
    if (!SaveSys.data.settings.dmgNumbers) return;
    const v = Math.round(amount);
    if (v < 1) return;
    text(x, y - 10, String(v), color || '#ffffff', v >= 100 ? 15 : 11.5, 0.65);
  }

  function coinText(x, y, n) {
    text(x, y - 4, '+' + fmtNum(n) + '🪙', '#ffd35c', 13, 1.0);
  }

  /* =========== shake =========== */
  function addShake(m) { shakeMag = Math.min(18, shakeMag + m); }

  function shakeOffset() {
    if (shakeMag < 0.1) return { x: 0, y: 0 };
    return { x: randf(-shakeMag, shakeMag), y: randf(-shakeMag, shakeMag) };
  }

  /* =========== sim =========== */
  function update(dt) {
    shakeMag *= Math.exp(-7 * dt);

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { pool.push(p); particles.splice(i, 1); continue; }
      if (p.drag) { const d = Math.exp(-p.drag * dt); p.vx *= d; p.vy *= d; }
      if (p.gravity) p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.grow) p.size = Math.max(0.4, p.size + p.grow * dt);
      p.rot += p.vrot * dt;
    }

    for (let i = texts.length - 1; i >= 0; i--) {
      const t = texts[i];
      t.life -= dt;
      if (t.life <= 0) { textPool.push(texts.splice(i, 1)[0]); continue; }
      t.y += t.vy * dt;
      t.vy *= Math.exp(-1.6 * dt);
    }
  }

  /* =========== draw =========== */
  function draw(ctx) {
    for (const p of particles) {
      const k = p.life / p.maxLife;
      ctx.globalAlpha = Math.min(1, k * 1.6);
      switch (p.kind) {
        case 'ring':
          ctx.strokeStyle = p.color;
          ctx.lineWidth = Math.max(1, 3 * k);
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, TAU);
          ctx.stroke();
          break;
        case 'flash':
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (0.6 + 0.4 * k), 0, TAU);
          ctx.fill();
          break;
        case 'smoke':
          ctx.fillStyle = p.color;
          ctx.globalAlpha = k * 0.5;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, TAU);
          ctx.fill();
          break;
        case 'flame': {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * k, 0, TAU);
          ctx.fill();
          break;
        }
        case 'snow':
          ctx.fillStyle = p.color;
          ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
          break;
        default: // dot / spark
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (0.5 + 0.5 * k), 0, TAU);
          ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    // floating texts
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const t of texts) {
      const k = t.life / t.maxLife;
      ctx.globalAlpha = Math.min(1, k * 2);
      ctx.font = `800 ${t.size}px "Segoe UI", system-ui, sans-serif`;
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.strokeText(t.str, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.str, t.x, t.y);
    }
    ctx.globalAlpha = 1;
  }

  function reset() {
    while (particles.length) pool.push(particles.pop());
    while (texts.length) textPool.push(texts.pop());
    shakeMag = 0;
  }

  return {
    update, draw, reset,
    burst, explosion, flame, frostHit, snowflake, muzzle, ring,
    deathBurst, spawnPortalPulse, coinShower,
    text, dmgText, coinText,
    addShake, shakeOffset,
  };
})();
