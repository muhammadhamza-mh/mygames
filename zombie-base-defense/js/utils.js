/* ============================================================================
 * Zombie Base Defense — utils.js
 * ----------------------------------------------------------------------------
 * Small, dependency-free helpers used everywhere: seedable RNG, math/geometry,
 * easing, colour helpers, number/time formatting, a generic object Pool, and
 * a few DOM conveniences. Attached to ZBD.utils.
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD;
  const U = {};
  const TWO_PI = Math.PI * 2;
  U.TWO_PI = TWO_PI;

  /* ----------------------------------------------------------------- RNG ----
   * Deterministic mulberry32 so runs/maps can be reproduced from a seed. */
  let _state = (Date.now() >>> 0) || 1;
  U.seed = function (s) { _state = (s >>> 0) || 1; };
  U.rand = function () {
    _state |= 0; _state = (_state + 0x6D2B79F5) | 0;
    let t = Math.imul(_state ^ (_state >>> 15), 1 | _state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  U.range = function (a, b) { return a + U.rand() * (b - a); };
  U.int = function (a, b) { return Math.floor(a + U.rand() * (b - a + 1)); };
  U.chance = function (p) { return U.rand() < p; };
  U.pick = function (arr) { return arr[(U.rand() * arr.length) | 0]; };
  U.shuffle = function (arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = (U.rand() * (i + 1)) | 0;
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  };
  // Weighted pick: items is [{w:Number, ...}] — returns one item by weight.
  U.weighted = function (items, key) {
    key = key || 'w';
    let total = 0;
    for (let i = 0; i < items.length; i++) total += items[i][key] || 0;
    let r = U.rand() * total;
    for (let i = 0; i < items.length; i++) {
      r -= items[i][key] || 0;
      if (r <= 0) return items[i];
    }
    return items[items.length - 1];
  };

  /* -------------------------------------------------------------- math ----- */
  U.clamp = function (v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; };
  U.lerp = function (a, b, t) { return a + (b - a) * t; };
  U.invLerp = function (a, b, v) { return b === a ? 0 : (v - a) / (b - a); };
  U.dist2 = function (ax, ay, bx, by) { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; };
  U.dist = function (ax, ay, bx, by) { return Math.sqrt(U.dist2(ax, ay, bx, by)); };
  U.angle = function (ax, ay, bx, by) { return Math.atan2(by - ay, bx - ax); };
  // Shortest angular step from a toward b, limited by `max` radians.
  U.angleApproach = function (a, b, max) {
    let d = (b - a) % TWO_PI;
    if (d > Math.PI) d -= TWO_PI; else if (d < -Math.PI) d += TWO_PI;
    if (d > max) d = max; else if (d < -max) d = -max;
    return a + d;
  };
  U.sign = function (v) { return v < 0 ? -1 : v > 0 ? 1 : 0; };

  /* ------------------------------------------------------------ easing ----- */
  U.easeOutQuad = function (t) { return t * (2 - t); };
  U.easeInQuad = function (t) { return t * t; };
  U.easeOutCubic = function (t) { return 1 - Math.pow(1 - t, 3); };
  U.easeInOutQuad = function (t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; };
  U.easeOutBack = function (t) { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };

  /* ------------------------------------------------------------ colour ----- */
  U.hexToRgb = function (hex) {
    hex = hex.replace('#', '');
    if (hex.length === 3) hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    const n = parseInt(hex.slice(0, 6), 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  };
  U.rgba = function (hex, a) { const c = U.hexToRgb(hex); return 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + a + ')'; };
  U.mix = function (hexA, hexB, t) {
    const a = U.hexToRgb(hexA), b = U.hexToRgb(hexB);
    const r = Math.round(U.lerp(a.r, b.r, t)), g = Math.round(U.lerp(a.g, b.g, t)), bl = Math.round(U.lerp(a.b, b.b, t));
    return 'rgb(' + r + ',' + g + ',' + bl + ')';
  };
  // Pick a colour along the green->yellow->red health gradient (frac 1..0).
  U.hpColor = function (frac) {
    const T = ZBD.config.theme;
    return frac > 0.5 ? U.mix(T.hpMid, T.hpHi, (frac - 0.5) * 2) : U.mix(T.hpLo, T.hpMid, frac * 2);
  };

  /* --------------------------------------------------------- formatting ---- */
  const UNITS = ['', 'k', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx'];
  U.fmt = function (n) {
    n = Math.floor(n);
    const neg = n < 0; if (neg) n = -n;
    if (n < 1000) return (neg ? '-' : '') + n;
    let u = 0, v = n;
    while (v >= 1000 && u < UNITS.length - 1) { v /= 1000; u++; }
    const s = v < 10 ? v.toFixed(2) : v < 100 ? v.toFixed(1) : Math.floor(v).toString();
    return (neg ? '-' : '') + s + UNITS[u];
  };
  U.fmtTime = function (sec) {
    sec = Math.max(0, Math.floor(sec));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    const pad = (x) => (x < 10 ? '0' + x : '' + x);
    return h > 0 ? h + ':' + pad(m) + ':' + pad(s) : m + ':' + pad(s);
  };

  /* ------------------------------------------------------------- Pool ------
   * Generic free-list object pool. The owning system keeps its own array of
   * "active" objects; obtain() pulls a fresh/recycled instance and recycle()
   * returns it. Avoids GC churn for projectiles/particles/zombies. */
  function Pool(factory, reset) {
    this.factory = factory;
    this.reset = reset || function () {};
    this.free = [];
    this.created = 0;
  }
  Pool.prototype.obtain = function () {
    let o;
    if (this.free.length) o = this.free.pop();
    else { o = this.factory(); this.created++; }
    return o;
  };
  Pool.prototype.recycle = function (o) { this.reset(o); this.free.push(o); };
  Pool.prototype.prime = function (n) { for (let i = 0; i < n; i++) this.free.push(this.factory()); this.created += n; };
  U.Pool = Pool;

  /* -------------------------------------------------------------- DOM ------- */
  U.$ = function (id) { return document.getElementById(id); };
  U.el = function (tag, cls, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  };
  U.on = function (node, ev, fn, opts) { node.addEventListener(ev, fn, opts || false); };
  U.now = function () { return performance.now(); };

  ZBD.utils = U;
})();
