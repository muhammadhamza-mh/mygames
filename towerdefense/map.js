/* ============================================================
   map.js — daily seeded map generation + route sampling
   Pure logic (no DOM) so it can be unit-tested headlessly.

   A map = 1-2 routes. Each route is a list of grid cells from
   row 0 to row ROWS-1 (random serpentine walk: rows only ever
   increase => provably never self-intersects), smoothed into a
   dense polyline with cumulative arc length for s-based motion.
   ============================================================ */

const MapGen = (() => {
  const CELL = 64, COLS = 16, ROWS = 12;
  const W = COLS * CELL, H = ROWS * CELL;

  /* ---- seeded RNG ---- */
  function hashString(s) {
    let h = 1779033703 ^ s.length;
    for (let i = 0; i < s.length; i++) {
      h = Math.imul(h ^ s.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  }

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* same UTC date => same map for every player */
  function dailySeed() {
    return new Date().toISOString().slice(0, 10); // YYYY-MM-DD
  }

  /* ---- path walk: from (startCol,startRow) down to bottom row ----
     Alternates short vertical descents with horizontal runs.
     Rows are non-decreasing, horizontal runs are monotonic within
     a row => no cell is ever visited twice. */
  function genWalkFrom(rng, startCol, startRow) {
    const cells = [[startCol, startRow]];
    let c = startCol, r = startRow;
    while (r < ROWS - 1) {
      // vertical descent: 1-2 cells (slight bias to 1 keeps more turns)
      const down = Math.min(ROWS - 1 - r, rng() < 0.6 ? 1 : 2);
      for (let i = 0; i < down; i++) { r++; cells.push([c, r]); }
      if (r >= ROWS - 1) break;
      // horizontal run (85% chance)
      if (rng() < 0.85) {
        const leftSpace = c - 1;
        const rightSpace = COLS - 2 - c;
        let dir = rng() < 0.5 ? -1 : 1;
        if (dir < 0 && leftSpace < 2) dir = 1;
        if (dir > 0 && rightSpace < 2) dir = -1;
        const space = dir < 0 ? leftSpace : rightSpace;
        if (space >= 1) {
          const len = 1 + Math.floor(rng() * Math.min(space, 6));
          for (let i = 0; i < len; i++) { c += dir; cells.push([c, r]); }
        }
      }
    }
    return cells;
  }

  const genWalk = (rng, startCol) => genWalkFrom(rng, startCol, 0);

  /* ---- corner smoothing: polyline -> rounded dense polyline ---- */
  function smoothPolyline(pts, rad) {
    const out = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      const A = pts[i - 1], P = pts[i], B = pts[i + 1];
      const v1x = A.x - P.x, v1y = A.y - P.y;
      const v2x = B.x - P.x, v2y = B.y - P.y;
      const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
      const cross = v1x * v2y - v1y * v2x;
      if (Math.abs(cross) < 0.001 || l1 < 0.001 || l2 < 0.001) {
        out.push(P); // collinear — keep as-is
        continue;
      }
      const d = Math.min(rad, l1 * 0.5, l2 * 0.5);
      const P1 = { x: P.x + (v1x / l1) * d, y: P.y + (v1y / l1) * d };
      const P2 = { x: P.x + (v2x / l2) * d, y: P.y + (v2y / l2) * d };
      const STEPS = 7;
      out.push(P1);
      for (let s = 1; s < STEPS; s++) {
        const t = s / STEPS, a = (1 - t) * (1 - t), b = 2 * t * (1 - t), cc = t * t;
        out.push({ x: a * P1.x + b * P.x + cc * P2.x, y: a * P1.y + b * P.y + cc * P2.y });
      }
      out.push(P2);
    }
    out.push(pts[pts.length - 1]);
    return out;
  }

  /* build a sampleable route object from raw points */
  function finalizeRoute(points, cells) {
    const cum = [0];
    for (let i = 1; i < points.length; i++) {
      cum.push(cum[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
    }
    return { points, cum, total: cum[cum.length - 1], cells: cells || [] };
  }

  function buildRoute(cells) {
    const cx = c => c * CELL + CELL / 2;
    const pts = [{ x: cx(cells[0][0]), y: -CELL * 0.7 }];
    for (const [c, r] of cells) pts.push({ x: cx(c), y: cx(r) });
    const last = cells[cells.length - 1];
    pts.push({ x: cx(last[0]), y: H + CELL * 0.7 });
    const smooth = smoothPolyline(pts, CELL * 0.38);
    return finalizeRoute(smooth, cells);
  }

  /* straight overhead lane for flying enemies (start x -> end x) */
  function buildFlyRoute(route) {
    const p0 = route.points[0], p1 = route.points[route.points.length - 1];
    const a = { x: p0.x, y: -CELL * 0.7 }, b = { x: p1.x, y: H + CELL * 0.7 };
    const pts = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      // gentle S-sway so flyers don't look like they're on rails
      const sway = Math.sin(t * Math.PI * 2) * CELL * 0.5;
      pts.push({ x: lerp(a.x, b.x, t) + sway, y: lerp(a.y, b.y, t) });
    }
    return finalizeRoute(pts, []);
  }

  /* sample position+angle at arc length s (hint = persistent index cache) */
  function sample(route, s, hint) {
    const { points, cum, total } = route;
    s = clamp(s, 0, total);
    let i = hint && hint.i ? hint.i : 0;
    if (i >= cum.length - 1) i = cum.length - 2;
    while (i > 0 && cum[i] > s) i--;
    while (i < cum.length - 2 && cum[i + 1] < s) i++;
    if (hint) hint.i = i;
    const segLen = cum[i + 1] - cum[i] || 1;
    const t = (s - cum[i]) / segLen;
    const p0 = points[i], p1 = points[i + 1];
    return {
      x: lerp(p0.x, p1.x, t),
      y: lerp(p0.y, p1.y, t),
      a: Math.atan2(p1.y - p0.y, p1.x - p0.x),
    };
  }

  /* ---- daily color themes ---- */
  const THEMES = [
    { name: 'Verdant Meadow', g1: '#3e7c45', g2: '#46894d', speck: '#56a05c', path: '#b3905f', pathEdge: '#7d6242', pathLine: '#caa878', deco1: '#2e6336', deco2: '#7fb96a', rock: '#8d9099', water: '#3f7fae' },
    { name: 'Amber Autumn', g1: '#7d6b38', g2: '#8a7740', speck: '#a08c4a', path: '#9c6b4a', pathEdge: '#6e4a33', pathLine: '#b98a64', deco1: '#a85f28', deco2: '#d28c3a', rock: '#7d7468', water: '#4a6f96' },
    { name: 'Frozen Reach', g1: '#9fb6c9', g2: '#aabfd1', speck: '#c3d6e4', path: '#6f87a0', pathEdge: '#54687e', pathLine: '#8ba3bb', deco1: '#3c6e58', deco2: '#e8f2f8', rock: '#6e7a88', water: '#7fb6d9' },
    { name: 'Dusty Badlands', g1: '#b59465', g2: '#bf9f6e', speck: '#d0b07c', path: '#8a6647', pathEdge: '#64492f', pathLine: '#a3815e', deco1: '#5d7a3a', deco2: '#90a84e', rock: '#94826b', water: '#3f8a96' },
  ];

  /* ---- full map generation from a seed string ---- */
  function generate(seedStr) {
    const rng = mulberry32(hashString(seedStr));
    const theme = THEMES[Math.floor(rng() * THEMES.length)];

    const modeRoll = rng();
    const mode = modeRoll < 0.5 ? 'single' : modeRoll < 0.78 ? 'split' : 'dual';

    const startA = 2 + Math.floor(rng() * (COLS - 4));
    const cellsA = genWalk(rng, startA);
    const routesCells = [cellsA];

    if (mode === 'split' && cellsA.length > 8) {
      // share the first few cells, then branch off on its own walk
      const idx = 2 + Math.floor(rng() * Math.min(5, Math.floor(cellsA.length / 3)));
      const prefix = cellsA.slice(0, idx + 1);
      const [bc, br] = cellsA[idx];
      if (br < ROWS - 3) {
        const tail = genWalkFrom(rng, bc, br);
        routesCells.push(prefix.concat(tail.slice(1)));
      }
    } else if (mode === 'dual') {
      let c2 = 2 + Math.floor(rng() * (COLS - 4)), guard = 0;
      while (Math.abs(c2 - startA) < 5 && guard++ < 20) {
        c2 = 2 + Math.floor(rng() * (COLS - 4));
      }
      routesCells.push(genWalk(rng, c2));
    }

    const routes = routesCells.map(buildRoute);
    const flyRoutes = routes.map(buildFlyRoute);

    const pathCells = new Set();
    for (const cells of routesCells) {
      for (const [c, r] of cells) pathCells.add(c + ',' + r);
    }

    // cosmetic props on a few free cells (drawn off-center, never block builds)
    const decos = [];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (pathCells.has(c + ',' + r)) continue;
        if (rng() < 0.14) {
          const roll = rng();
          decos.push({
            c, r,
            kind: roll < 0.4 ? 'tree' : roll < 0.6 ? 'rock' : roll < 0.85 ? 'bush' : 'flowers',
            ox: (rng() - 0.5) * CELL * 0.5,
            oy: (rng() - 0.5) * CELL * 0.5,
            s: 0.7 + rng() * 0.5,
          });
        }
      }
    }

    return { seed: seedStr, mode, theme, routes, flyRoutes, pathCells, decos };
  }

  return { CELL, COLS, ROWS, W, H, dailySeed, generate, sample, THEMES };
})();
