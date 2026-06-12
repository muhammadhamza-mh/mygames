/* ============================================================================
 * Zombie Base Defense — map.js
 * ----------------------------------------------------------------------------
 * The game world: a GRID x GRID tile map with
 *   • procedural obstacle generation (trees / rocks / debris) that never fully
 *     walls the base in (connectivity is validated and repaired),
 *   • a Command Center footprint in the centre,
 *   • edge spawn points,
 *   • FLOW-FIELD pathfinding: a single Dijkstra distance field from the core is
 *     computed once and re-used by every zombie (O(1) per zombie per frame).
 *
 * Buildings (walls/towers) are treated as high-cost-but-passable in the field,
 * so the field always yields a direction; when a zombie's next step lands on a
 * building it ATTACKS it instead of entering — giving the classic "wall them
 * off and they chew through" behaviour. Terrain obstacles are impassable.
 * ==========================================================================*/
(function () {
  'use strict';
  const ZBD = window.ZBD, U = ZBD.utils, C = ZBD.config;

  const OPEN = 1, DIAG = Math.SQRT2;
  const BUILD_PENALTY = 8;        // cost multiplier for routing through a building
  // 8-connected neighbours: dx, dy, baseCost, isDiagonal
  const NB = [
    [1, 0, OPEN, 0], [-1, 0, OPEN, 0], [0, 1, OPEN, 0], [0, -1, OPEN, 0],
    [1, 1, DIAG, 1], [1, -1, DIAG, 1], [-1, 1, DIAG, 1], [-1, -1, DIAG, 1],
  ];

  function GameMap() {
    this.G = C.grid;
    this.tile = C.tile;
    this.tiles = null;            // Array of tile objects
    this.dist = null;             // Float32Array flow distances
    this.next = null;             // Int32Array: index of next tile toward core
    this.spawnPoints = [];        // [{tx,ty,x,y,edge}]
    this.decorations = [];        // [{tx,ty,type,seed,size}]
  }

  GameMap.prototype.idx = function (tx, ty) { return ty * this.G + tx; };
  GameMap.prototype.inside = function (tx, ty) { return tx >= 0 && ty >= 0 && tx < this.G && ty < this.G; };
  GameMap.prototype.tileAt = function (tx, ty) { return this.inside(tx, ty) ? this.tiles[this.idx(tx, ty)] : null; };
  GameMap.prototype.worldToTile = function (wx, wy) { return { tx: Math.floor(wx / this.tile), ty: Math.floor(wy / this.tile) }; };
  GameMap.prototype.tileCenter = function (tx, ty) { return { x: (tx + 0.5) * this.tile, y: (ty + 0.5) * this.tile }; };

  /* ----------------------------------------------------------- generate ---- */
  GameMap.prototype.generate = function (seed) {
    if (seed != null) U.seed(seed);
    const G = this.G, N = G * G;
    this.tiles = new Array(N);
    this.decorations = [];

    for (let i = 0; i < N; i++) {
      const r = U.rand();
      this.tiles[i] = {
        obstacle: null,           // null | 'tree' | 'rock' | 'debris'
        building: null,           // null | entity (wall/tower)
        core: false,
        type: r < 0.5 ? 'grass0' : r < 0.85 ? 'grass1' : 'grass2',
        seed: (U.rand() * 1e9) | 0,
      };
    }

    // --- Command Center footprint (centre) ---
    const cs = C.core.size, cx = C.core.tx, cy = C.core.ty;
    for (let y = cy; y < cy + cs; y++)
      for (let x = cx; x < cx + cs; x++)
        this.tileAt(x, y).core = true;
    this.coreCenter = { x: (cx + cs / 2) * this.tile, y: (cy + cs / 2) * this.tile };
    this.coreTx = cx; this.coreTy = cy; this.coreSize = cs;

    // --- spawn points along edges (evenly spread) ---
    this.spawnPoints = [];
    const edges = [
      { edge: 'top', f: (t) => ({ tx: Math.floor(t * (G - 1)), ty: 0 }) },
      { edge: 'bottom', f: (t) => ({ tx: Math.floor(t * (G - 1)), ty: G - 1 }) },
      { edge: 'left', f: (t) => ({ tx: 0, ty: Math.floor(t * (G - 1)) }) },
      { edge: 'right', f: (t) => ({ tx: G - 1, ty: Math.floor(t * (G - 1)) }) },
    ];
    for (let i = 0; i < C.spawnCount; i++) {
      const e = edges[i % edges.length];
      const t = 0.5 + (Math.floor(i / edges.length) * 0.28) * (i % 2 ? 1 : -1);
      const p = e.f(U.clamp(t, 0.12, 0.88));
      const c = this.tileCenter(p.tx, p.ty);
      this.spawnPoints.push({ tx: p.tx, ty: p.ty, x: c.x, y: c.y, edge: e.edge });
    }

    // --- scatter obstacles, keeping a clear ring around the core & spawns ---
    this._scatterObstacles();
    this._ensureConnectivity();
    this.recomputeFlow();
  };

  GameMap.prototype._clearRadius = function (tx, ty, r) {
    for (let y = ty - r; y <= ty + r; y++)
      for (let x = tx - r; x <= tx + r; x++) {
        const t = this.tileAt(x, y);
        if (t && U.dist(x, y, tx, ty) <= r) { t.obstacle = null; }
      }
  };

  GameMap.prototype._scatterObstacles = function () {
    const G = this.G;
    const protect = (tx, ty) => {
      // never block: core+ring, spawn+ring, the outer-most ring (movement lane)
      if (tx <= 0 || ty <= 0 || tx >= G - 1 || ty >= G - 1) return true;
      if (this.tileAt(tx, ty).core) return true;
      if (U.dist(tx, ty, this.coreTx + 1, this.coreTy + 1) < this.coreSize + 2.5) return true;
      for (const s of this.spawnPoints) if (U.dist(tx, ty, s.tx, s.ty) < 3.5) return true;
      return false;
    };

    // Tree clusters
    const clusters = U.int(10, 16);
    for (let c = 0; c < clusters; c++) {
      const cxv = U.int(3, G - 4), cyv = U.int(3, G - 4), n = U.int(3, 8);
      for (let k = 0; k < n; k++) {
        const tx = cxv + U.int(-2, 2), ty = cyv + U.int(-2, 2);
        const t = this.tileAt(tx, ty);
        if (t && !t.obstacle && !protect(tx, ty)) {
          t.obstacle = 'tree';
          this.decorations.push({ tx, ty, type: 'tree', seed: t.seed, size: U.range(0.8, 1.2) });
        }
      }
    }
    // Rocks (singles / pairs) and debris
    const rocks = U.int(18, 30);
    for (let i = 0; i < rocks; i++) {
      const tx = U.int(2, G - 3), ty = U.int(2, G - 3), t = this.tileAt(tx, ty);
      if (t && !t.obstacle && !protect(tx, ty)) {
        const type = U.chance(0.6) ? 'rock' : 'debris';
        t.obstacle = type;
        this.decorations.push({ tx, ty, type, seed: t.seed, size: U.range(0.7, 1.15) });
      }
    }
  };

  // Flood-fill over terrain only (ignoring buildings) to verify every spawn can
  // reach the core; if not, carve a straight corridor to the core.
  GameMap.prototype._ensureConnectivity = function () {
    for (const s of this.spawnPoints) {
      if (!this._reachable(s.tx, s.ty)) this._carveCorridor(s.tx, s.ty);
    }
  };
  GameMap.prototype._reachable = function (sx, sy) {
    const G = this.G, seen = new Uint8Array(G * G), q = [this.idx(sx, sy)];
    seen[q[0]] = 1;
    while (q.length) {
      const i = q.pop(), tx = i % G, ty = (i / G) | 0;
      if (this.tiles[i].core) return true;
      for (const nb of NB) {
        const nx = tx + nb[0], ny = ty + nb[1];
        if (!this.inside(nx, ny)) continue;
        const j = this.idx(nx, ny);
        if (seen[j] || this.tiles[j].obstacle) continue;
        seen[j] = 1; q.push(j);
      }
    }
    return false;
  };
  GameMap.prototype._carveCorridor = function (sx, sy) {
    let x = sx, y = sy;
    const tx = this.coreTx + 1, ty = this.coreTy + 1, guard = this.G * 3;
    for (let k = 0; k < guard && (x !== tx || y !== ty); k++) {
      const t = this.tileAt(x, y); if (t) t.obstacle = null;
      this._clearRadius(x, y, 0); // ensure self clear
      if (x < tx) x++; else if (x > tx) x--;
      if (y < ty) y++; else if (y > ty) y--;
    }
  };

  /* ------------------------------------------------- building accessors ---- */
  GameMap.prototype.isObstacle = function (tx, ty) { const t = this.tileAt(tx, ty); return !t || !!t.obstacle; };
  GameMap.prototype.buildingAt = function (tx, ty) { const t = this.tileAt(tx, ty); return t ? t.building : null; };
  GameMap.prototype.isCore = function (tx, ty) { const t = this.tileAt(tx, ty); return !!t && t.core; };
  GameMap.prototype.isBuildable = function (tx, ty) {
    const t = this.tileAt(tx, ty);
    return !!t && !t.obstacle && !t.building && !t.core;
  };
  GameMap.prototype.setBuilding = function (tx, ty, ent) {
    const t = this.tileAt(tx, ty); if (t) t.building = ent;
  };
  GameMap.prototype.clearBuilding = function (tx, ty) {
    const t = this.tileAt(tx, ty); if (t) t.building = null;
  };

  /* ------------------------------------------------------- flow field ------
   * Dijkstra from the core over the whole grid. Terrain obstacles are walls
   * (skipped); buildings are passable at BUILD_PENALTY cost so the field is
   * defined everywhere reachable and zombies can decide to break through. */
  GameMap.prototype.recomputeFlow = function () {
    const G = this.G, N = G * G;
    if (!this.dist) { this.dist = new Float32Array(N); this.next = new Int32Array(N); }
    const dist = this.dist, next = this.next, tiles = this.tiles;
    for (let i = 0; i < N; i++) { dist[i] = Infinity; next[i] = -1; }

    // Binary min-heap of tile indices keyed by dist[].
    const heap = [];
    const push = (i) => {
      heap.push(i); let c = heap.length - 1;
      while (c > 0) { const p = (c - 1) >> 1; if (dist[heap[p]] <= dist[heap[c]]) break; const t = heap[p]; heap[p] = heap[c]; heap[c] = t; c = p; }
    };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) { heap[0] = last; let c = 0; const n = heap.length;
        for (;;) { let l = c * 2 + 1, r = l + 1, s = c;
          if (l < n && dist[heap[l]] < dist[heap[s]]) s = l;
          if (r < n && dist[heap[r]] < dist[heap[s]]) s = r;
          if (s === c) break; const t = heap[s]; heap[s] = heap[c]; heap[c] = t; c = s; } }
      return top;
    };

    // Seed: tiles immediately around the core (zombies path to the core's edge).
    for (let y = this.coreTy - 1; y <= this.coreTy + this.coreSize; y++)
      for (let x = this.coreTx - 1; x <= this.coreTx + this.coreSize; x++) {
        if (!this.inside(x, y)) continue;
        const t = this.tileAt(x, y);
        if (t.core || t.obstacle) continue;
        const i = this.idx(x, y); dist[i] = 0; push(i);
      }

    while (heap.length) {
      const i = pop(), tx = i % G, ty = (i / G) | 0, d = dist[i];
      for (let k = 0; k < 8; k++) {
        const nb = NB[k], nx = tx + nb[0], ny = ty + nb[1];
        if (!this.inside(nx, ny)) continue;
        const j = this.idx(nx, ny), nt = tiles[j];
        if (nt.obstacle || nt.core) continue;
        // prevent diagonal corner-cutting through obstacles
        if (nb[3]) {
          if (this.isObstacle(tx + nb[0], ty) && this.isObstacle(tx, ty + nb[1])) continue;
        }
        const step = nb[2] * (nt.building ? BUILD_PENALTY : 1);
        const nd = d + step;
        if (nd < dist[j]) { dist[j] = nd; next[j] = i; push(j); }
      }
    }
  };

  // For a world position, return movement guidance toward the core.
  // { dx, dy, building }  — building is set when the next step is blocked by one.
  GameMap.prototype.guideAt = function (wx, wy) {
    const tx = Math.floor(wx / this.tile), ty = Math.floor(wy / this.tile);
    if (!this.inside(tx, ty)) {
      // outside grid: head straight for core
      const a = U.angle(wx, wy, this.coreCenter.x, this.coreCenter.y);
      return { dx: Math.cos(a), dy: Math.sin(a), building: null };
    }
    const i = this.idx(tx, ty), ni = this.next[i];
    if (ni < 0) {
      const a = U.angle(wx, wy, this.coreCenter.x, this.coreCenter.y);
      return { dx: Math.cos(a), dy: Math.sin(a), building: null };
    }
    const nx = ni % this.G, ny = (ni / this.G) | 0;
    const nt = this.tiles[ni];
    const c = this.tileCenter(nx, ny);
    const a = Math.atan2(c.y - wy, c.x - wx);
    return { dx: Math.cos(a), dy: Math.sin(a), building: nt.building };
  };

  /* ------------------------------------------------- static layer draw ----
   * Renders terrain + obstacles to the offscreen canvas (called by renderer
   * once per map change). Procedural vector art keyed off each tile's seed. */
  GameMap.prototype.drawStatic = function (ctx) {
    const G = this.G, T = this.tile, theme = C.theme;
    // ground
    for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
      const t = this.tiles[this.idx(x, y)];
      ctx.fillStyle = theme[t.type] || theme.grass0;
      ctx.fillRect(x * T, y * T, T, T);
    }
    // subtle grid
    ctx.strokeStyle = theme.grid; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i <= G; i++) { ctx.moveTo(i * T, 0); ctx.lineTo(i * T, G * T); ctx.moveTo(0, i * T); ctx.lineTo(G * T, i * T); }
    ctx.stroke();
    // decorations
    for (const d of this.decorations) {
      const cx = (d.tx + 0.5) * T, cy = (d.ty + 0.5) * T;
      if (d.type === 'tree') this._drawTree(ctx, cx, cy, T * 0.5 * d.size, d.seed);
      else if (d.type === 'rock') this._drawRock(ctx, cx, cy, T * 0.42 * d.size, d.seed);
      else this._drawDebris(ctx, cx, cy, T * 0.45 * d.size, d.seed);
    }
  };
  // deterministic per-decoration rng
  function srand(seed) { let s = seed >>> 0; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  GameMap.prototype._drawTree = function (ctx, x, y, r, seed) {
    const rnd = srand(seed);
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath(); ctx.ellipse(x + r * 0.18, y + r * 0.5, r * 0.9, r * 0.4, 0, 0, U.TWO_PI); ctx.fill();
    ctx.fillStyle = '#3a2a1c';
    ctx.fillRect(x - r * 0.12, y - r * 0.1, r * 0.24, r * 0.7);
    const blobs = 3 + (rnd() * 2 | 0);
    for (let i = 0; i < blobs; i++) {
      const a = rnd() * 6.28, rr = r * (0.5 + rnd() * 0.45);
      const bx = x + Math.cos(a) * r * 0.3, by = y - r * 0.3 + Math.sin(a) * r * 0.25;
      const g = ctx.createRadialGradient(bx - rr * 0.3, by - rr * 0.3, rr * 0.2, bx, by, rr);
      g.addColorStop(0, '#3f7a3e'); g.addColorStop(1, '#1f3d22');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(bx, by, rr, 0, U.TWO_PI); ctx.fill();
    }
    ctx.restore();
  };
  GameMap.prototype._drawRock = function (ctx, x, y, r, seed) {
    const rnd = srand(seed), n = 6 + (rnd() * 3 | 0);
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.ellipse(x + 2, y + r * 0.4, r * 1.05, r * 0.45, 0, 0, U.TWO_PI); ctx.fill();
    ctx.beginPath();
    for (let i = 0; i < n; i++) { const a = (i / n) * 6.28, rr = r * (0.7 + rnd() * 0.4); const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
    ctx.closePath();
    const g = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
    g.addColorStop(0, '#6b7178'); g.addColorStop(1, '#3c4146');
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.restore();
  };
  GameMap.prototype._drawDebris = function (ctx, x, y, r, seed) {
    const rnd = srand(seed), n = 4 + (rnd() * 4 | 0);
    ctx.save();
    for (let i = 0; i < n; i++) {
      const a = rnd() * 6.28, d = rnd() * r, px = x + Math.cos(a) * d, py = y + Math.sin(a) * d, s = r * (0.18 + rnd() * 0.3);
      ctx.fillStyle = rnd() < 0.5 ? '#5a4a36' : '#4a4038';
      ctx.save(); ctx.translate(px, py); ctx.rotate(rnd() * 6.28); ctx.fillRect(-s / 2, -s / 2, s, s * 0.7); ctx.restore();
    }
    ctx.restore();
  };

  ZBD.GameMap = GameMap;
})();
