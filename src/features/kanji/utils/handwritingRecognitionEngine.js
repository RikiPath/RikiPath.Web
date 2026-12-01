import { getKanaMeta } from '../components/kanaFamilies.js';

const RESAMPLE_N = 10;
const GRID_SIZE = 8;
const MAX_HUNGARIAN_DIM = 18;

// Normalized template caches keyed by `${script}:${version}`.
const datasetCache = new Map();
const rawJsonPromises = new Map();

function loadKanaDatasetJson() {
  if (!rawJsonPromises.has('kana')) {
    rawJsonPromises.set('kana', import('@/data/kanaRecognitionIndex.json').then((mod) => mod.default || mod));
  }
  return rawJsonPromises.get('kana');
}

function loadKanjiDatasetJson() {
  if (!rawJsonPromises.has('kanji')) {
    rawJsonPromises.set('kanji', import('@/data/kanjiRecognitionIndex.json').then((mod) => mod.default || mod));
  }
  return rawJsonPromises.get('kanji');
}

function isHiraganaChar(ch) {
  const cp = ch.codePointAt(0);
  return cp >= 0x3040 && cp <= 0x309f;
}

function isKatakanaChar(ch) {
  const cp = ch.codePointAt(0);
  return cp >= 0x30a0 && cp <= 0x30ff;
}

function resamplePolyline(points, n = RESAMPLE_N) {
  if (!points.length) return [];
  if (points.length === 1) {
    return Array.from({ length: n }, () => [points[0][0], points[0][1]]);
  }
  const cum = [0];
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
    cum.push(total);
  }
  if (total < 1e-6) {
    return Array.from({ length: n }, () => [points[0][0], points[0][1]]);
  }
  const out = new Array(n);
  let seg = 0;
  for (let k = 0; k < n; k += 1) {
    const target = (total * k) / (n - 1);
    while (seg < cum.length - 2 && cum[seg + 1] < target) seg += 1;
    const span = cum[seg + 1] - cum[seg];
    const t = span > 1e-6 ? (target - cum[seg]) / span : 0;
    const a = points[seg];
    const b = points[seg + 1];
    out[k] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }
  return out;
}

function computePolylineLength(points) {
  let len = 0;
  for (let i = 1; i < points.length; i += 1) {
    len += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  }
  return len;
}

function computeStrokeFeature(normPts) {
  const resampled = resamplePolyline(normPts, RESAMPLE_N);
  const pts = new Float64Array(RESAMPLE_N * 2);
  const dirs = new Float64Array((RESAMPLE_N - 1) * 2);

  let length = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (let i = 0; i < RESAMPLE_N; i += 1) {
    const x = resampled[i][0];
    const y = resampled[i][1];
    pts[i * 2] = x;
    pts[i * 2 + 1] = y;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  let signedAngleSum = 0;
  let prevDx = 0;
  let prevDy = 0;
  let hasPrev = false;

  for (let i = 0; i < RESAMPLE_N - 1; i += 1) {
    const dx = pts[(i + 1) * 2] - pts[i * 2];
    const dy = pts[(i + 1) * 2 + 1] - pts[i * 2 + 1];
    const segLen = Math.hypot(dx, dy);
    length += segLen;
    if (segLen > 1e-5) {
      const ux = dx / segLen;
      const uy = dy / segLen;
      dirs[i * 2] = ux;
      dirs[i * 2 + 1] = uy;
      if (hasPrev) {
        const dot = Math.max(-1, Math.min(1, prevDx * ux + prevDy * uy));
        const cross = prevDx * uy - prevDy * ux;
        signedAngleSum += Math.atan2(cross, dot);
      }
      prevDx = ux;
      prevDy = uy;
      hasPrev = true;
    }
  }

  const startX = pts[0];
  const startY = pts[1];
  const endX = pts[(RESAMPLE_N - 1) * 2];
  const endY = pts[(RESAMPLE_N - 1) * 2 + 1];
  const midIdx = Math.floor(RESAMPLE_N / 2);
  const midX = pts[midIdx * 2];
  const midY = pts[midIdx * 2 + 1];
  const chord = Math.hypot(endX - startX, endY - startY);
  const signedTurn = signedAngleSum / (2 * Math.PI);
  const isClosed = length > 0.14 && chord / Math.max(length, 1e-4) < 0.42;

  return {
    pts,
    dirs,
    startX,
    startY,
    endX,
    endY,
    midX,
    midY,
    length,
    chord,
    signedTurn,
    isClosed,
    cx: (minX + maxX) * 0.5,
    cy: (minY + maxY) * 0.5,
  };
}

function buildInkGrid(strokeFeatures) {
  const grid = new Float64Array(GRID_SIZE * GRID_SIZE);
  const kernel = [-1, 0, 1];
  const scale = GRID_SIZE - 1;

  for (const stroke of strokeFeatures) {
    const { pts } = stroke;
    for (let i = 0; i < RESAMPLE_N; i += 1) {
      const gx = pts[i * 2] * scale;
      const gy = pts[i * 2 + 1] * scale;
      const bx = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(gx)));
      const by = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(gy)));
      for (const oy of kernel) {
        const yy = by + oy;
        if (yy < 0 || yy >= GRID_SIZE) continue;
        for (const ox of kernel) {
          const xx = bx + ox;
          if (xx < 0 || xx >= GRID_SIZE) continue;
          const dist2 = ox * ox + oy * oy;
          const weight = dist2 === 0 ? 1.0 : dist2 === 1 ? 0.52 : 0.25;
          grid[yy * GRID_SIZE + xx] += weight;
        }
      }
    }
  }

  let norm2 = 0;
  for (let i = 0; i < grid.length; i += 1) norm2 += grid[i] * grid[i];
  const norm = Math.sqrt(norm2);
  if (norm > 1e-6) {
    for (let i = 0; i < grid.length; i += 1) grid[i] /= norm;
  }
  return grid;
}

/**
 * Filter noise taps without removing legitimate dakuten ticks, handakuten rings, or Kanji dots.
 */
export function filterNoiseStrokes(rawStrokes = [], canvasSize = 300) {
  if (!Array.isArray(rawStrokes) || rawStrokes.length === 0) return [];
  const size = Math.max(100, Number(canvasSize) || 300);

  const normalized = [];
  for (const raw of rawStrokes) {
    if (!Array.isArray(raw) || raw.length === 0) continue;
    const pts = [];
    for (const p of raw) {
      const x = Array.isArray(p) ? Number(p[0]) : Number(p?.x);
      const y = Array.isArray(p) ? Number(p[1]) : Number(p?.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      const prev = pts[pts.length - 1];
      if (!prev || Math.hypot(x - prev[0], y - prev[1]) > 0.25) {
        pts.push([x, y]);
      }
    }
    if (pts.length === 0) continue;
    normalized.push(pts);
  }

  if (normalized.length === 0) return [];

  const stats = normalized.map((pts) => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const [x, y] of pts) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const diag = Math.hypot(maxX - minX, maxY - minY);
    const len = computePolylineLength(pts);
    return { pts, diag, len };
  });

  if (stats.length === 1) {
    const only = stats[0];
    if (only.len < Math.max(7, size * 0.025) && only.diag < Math.max(7, size * 0.025)) {
      return [];
    }
    return [only.pts];
  }

  const microLen = Math.max(3, size * 0.01);
  const kept = stats.filter((s) => s.len >= microLen || s.diag >= microLen);
  return kept.map((s) => s.pts);
}

/**
 * Aspect-preserving bounding-box normalization centered inside [0..1] x [0..1].
 * Never stretches X/Y independently or auto-rotates so confusing characters stay distinct.
 */
export function buildGlyphSignature(strokesPoints) {
  if (!Array.isArray(strokesPoints) || strokesPoints.length === 0) return null;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const stroke of strokesPoints) {
    for (const [x, y] of stroke) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (!Number.isFinite(minX)) return null;

  const w = maxX - minX;
  const h = maxY - minY;
  const span = Math.max(w, h, 1e-4);
  const cx = minX + w * 0.5;
  const cy = minY + h * 0.5;

  const normStrokes = strokesPoints.map((stroke) => {
    const mapped = stroke.map(([x, y]) => [
      (x - cx) / span + 0.5,
      (y - cy) / span + 0.5,
    ]);
    return computeStrokeFeature(mapped);
  });

  const aspect = Math.log((w / span + 0.08) / (h / span + 0.08));
  const grid = buildInkGrid(normStrokes);

  return {
    strokes: normStrokes,
    grid,
    aspect,
    strokeCount: normStrokes.length,
  };
}

function buildTemplateFromFlatStrokes(flatStrokes) {
  const polylines = flatStrokes.map((flat) => {
    const pts = [];
    for (let i = 0; i < flat.length; i += 2) {
      pts.push([flat[i], flat[i + 1]]);
    }
    return pts;
  });
  return buildGlyphSignature(polylines);
}

export async function loadRecognitionIndex(script) {
  const normalizedScript = script === 'hiragana' || script === 'katakana' ? script : 'kanji';
  const raw = normalizedScript === 'kanji' ? await loadKanjiDatasetJson() : await loadKanaDatasetJson();
  const cacheKey = `${normalizedScript}:${raw.version}`;
  if (datasetCache.has(cacheKey)) {
    return datasetCache.get(cacheKey);
  }

  const byStrokeCount = new Map();
  let totalCount = 0;

  for (const [char, flatStrokes] of Object.entries(raw.entries || {})) {
    if (normalizedScript === 'hiragana' && !isHiraganaChar(char)) continue;
    if (normalizedScript === 'katakana' && !isKatakanaChar(char)) continue;
    if (!Array.isArray(flatStrokes) || flatStrokes.length === 0) continue;

    const sig = buildTemplateFromFlatStrokes(flatStrokes);
    if (!sig) continue;
    sig.char = char;

    const count = sig.strokeCount;
    if (!byStrokeCount.has(count)) byStrokeCount.set(count, []);
    byStrokeCount.get(count).push(sig);
    totalCount += 1;
  }

  const bundle = {
    script: normalizedScript,
    version: raw.version,
    source: raw.source,
    totalCount,
    byStrokeCount,
  };
  datasetCache.set(cacheKey, bundle);
  return bundle;
}

function strokePairCost(u, r, totalStrokeMax) {
  const uPts = u.pts;
  const rPts = r.pts;
  const uDirs = u.dirs;
  const rDirs = r.dirs;

  let fwdSq = 0;
  let revSq = 0;
  for (let i = 0; i < RESAMPLE_N; i += 1) {
    const ux = uPts[i * 2];
    const uy = uPts[i * 2 + 1];
    const rx = rPts[i * 2];
    const ry = rPts[i * 2 + 1];
    const dx = ux - rx;
    const dy = uy - ry;
    fwdSq += dx * dx + dy * dy;

    const ri = RESAMPLE_N - 1 - i;
    const rdx = ux - rPts[ri * 2];
    const rdy = uy - rPts[ri * 2 + 1];
    revSq += rdx * rdx + rdy * rdy;
  }

  const fwdDist = Math.sqrt(fwdSq / RESAMPLE_N);
  const revDist = Math.sqrt(revSq / RESAMPLE_N);

  const dirCount = RESAMPLE_N - 1;
  let fwdCos = 0;
  let revCos = 0;
  for (let i = 0; i < dirCount; i += 1) {
    const ux = uDirs[i * 2];
    const uy = uDirs[i * 2 + 1];
    fwdCos += ux * rDirs[i * 2] + uy * rDirs[i * 2 + 1];
    const ri = dirCount - 1 - i;
    revCos += ux * -rDirs[ri * 2] + uy * -rDirs[ri * 2 + 1];
  }

  const dirMismatch = Math.max(0, Math.min(1, 0.5 * (1 - fwdCos / dirCount)));
  const revDirMismatch = Math.max(0, Math.min(1, 0.5 * (1 - revCos / dirCount)));

  const startEndDist = 0.5 * (
    Math.hypot(u.startX - r.startX, u.startY - r.startY) +
    Math.hypot(u.endX - r.endX, u.endY - r.endY)
  );
  const revStartEndDist = 0.5 * (
    Math.hypot(u.startX - r.endX, u.startY - r.endY) +
    Math.hypot(u.endX - r.startX, u.endY - r.startY)
  );

  const lenDiff = Math.abs(u.length - r.length) / Math.max(0.24, u.length, r.length);
  const turnDiff = Math.min(1, Math.abs(Math.abs(u.signedTurn) - Math.abs(r.signedTurn)))
    + (u.isClosed !== r.isClosed ? 0.3 : 0);

  const fwdCost =
    0.38 * fwdDist +
    0.30 * dirMismatch +
    0.16 * startEndDist +
    0.08 * lenDiff +
    0.08 * turnDiff;

  // Keep directional pairs (シ/ツ, ソ/ン) strictly separated on low-stroke characters,
  // while gently tolerating occasional reversed strokes in complex Kanji.
  const reversePenalty = totalStrokeMax <= 3 ? 0.48 : 0.25;
  const revCost =
    0.38 * revDist +
    0.30 * revDirMismatch +
    0.16 * revStartEndDist +
    0.08 * lenDiff +
    0.08 * turnDiff +
    reversePenalty;

  return fwdCost <= revCost ? fwdCost : revCost;
}

/**
 * Minimum-cost bipartite matching (O(n^3) Jonker-Volgenant / Hungarian variant).
 * Solves rectangular rows <= cols directly when rows <= cols, or transposes cleanly.
 */
function solveAssignment(matrix, rows, cols) {
  const transposed = rows > cols;
  const R = transposed ? cols : rows;
  const C = transposed ? rows : cols;

  // 1-indexed arrays for classic O(R^2 * C) shortest-augmenting-path Hungarian
  const u = new Float64Array(R + 1);
  const v = new Float64Array(C + 1);
  const p = new Int32Array(C + 1);
  const way = new Int32Array(C + 1);

  for (let i = 1; i <= R; i += 1) {
    p[0] = i;
    let j0 = 0;
    const minv = new Float64Array(C + 1).fill(Infinity);
    const used = new Uint8Array(C + 1);
    do {
      used[j0] = 1;
      const i0 = p[j0];
      let delta = Infinity;
      let j1 = 0;
      for (let j = 1; j <= C; j += 1) {
        if (used[j]) continue;
        const val = transposed ? matrix[j - 1][i0 - 1] : matrix[i0 - 1][j - 1];
        const cur = val - u[i0] - v[j];
        if (cur < minv[j]) {
          minv[j] = cur;
          way[j] = j0;
        }
        if (minv[j] < delta) {
          delta = minv[j];
          j1 = j;
        }
      }
      for (let j = 0; j <= C; j += 1) {
        if (used[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else {
          minv[j] -= delta;
        }
      }
      j0 = j1;
    } while (p[j0] !== 0);

    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0 !== 0);
  }

  let totalCost = 0;
  const rowToCol = new Int32Array(rows).fill(-1);
  for (let j = 1; j <= C; j += 1) {
    if (p[j] <= 0) continue;
    if (transposed) {
      const rIdx = j - 1;
      const cIdx = p[j] - 1;
      rowToCol[rIdx] = cIdx;
      totalCost += matrix[rIdx][cIdx];
    } else {
      const rIdx = p[j] - 1;
      const cIdx = j - 1;
      rowToCol[rIdx] = cIdx;
      totalCost += matrix[rIdx][cIdx];
    }
  }
  return { totalCost, rowToCol };
}

function solveGreedyAssignment(matrix, rows, cols) {
  const pairs = [];
  for (let i = 0; i < rows; i += 1) {
    for (let j = 0; j < cols; j += 1) {
      pairs.push({ i, j, c: matrix[i][j] });
    }
  }
  pairs.sort((a, b) => a.c - b.c);
  const usedR = new Uint8Array(rows);
  const usedC = new Uint8Array(cols);
  const rowToCol = new Int32Array(rows).fill(-1);
  let totalCost = 0;
  let matched = 0;
  const target = Math.min(rows, cols);
  for (const item of pairs) {
    if (usedR[item.i] || usedC[item.j]) continue;
    usedR[item.i] = 1;
    usedC[item.j] = 1;
    rowToCol[item.i] = item.j;
    totalCost += item.c;
    matched += 1;
    if (matched === target) break;
  }
  return { totalCost, rowToCol };
}

function gridCosineDistance(gridA, gridB) {
  let dot = 0;
  for (let i = 0; i < gridA.length; i += 1) dot += gridA[i] * gridB[i];
  return Math.max(0, 1 - dot);
}

function scoreCandidate(user, tpl, precomputedGridDist) {
  const k = user.strokeCount;
  const t = tpl.strokeCount;
  const m = Math.min(k, t);
  const M = Math.max(k, t);

  const matrix = new Array(k);
  for (let i = 0; i < k; i += 1) {
    const row = new Float64Array(t);
    for (let j = 0; j < t; j += 1) {
      row[j] = strokePairCost(user.strokes[i], tpl.strokes[j], M);
    }
    matrix[i] = row;
  }

  const { totalCost, rowToCol } = M <= MAX_HUNGARIAN_DIM
    ? solveAssignment(matrix, k, t)
    : solveGreedyAssignment(matrix, k, t);

  const avgStrokeCost = totalCost / m;

  // Order inversion fraction (small tie-breaker; tolerates swapped stroke order).
  let inversions = 0;
  let pairsCount = 0;
  if (m >= 2) {
    const matchedCols = [];
    for (let i = 0; i < k; i += 1) {
      if (rowToCol[i] >= 0) matchedCols.push(rowToCol[i]);
    }
    for (let a = 0; a < matchedCols.length; a += 1) {
      for (let b = a + 1; b < matchedCols.length; b += 1) {
        pairsCount += 1;
        if (matchedCols[a] > matchedCols[b]) inversions += 1;
      }
    }
  }
  const orderPenalty = pairsCount > 0 ? inversions / pairsCount : 0;

  const gridDist = precomputedGridDist ?? gridCosineDistance(user.grid, tpl.grid);
  const aspectDiff = Math.min(1, Math.abs(user.aspect - tpl.aspect) / 2.2);

  // Proportional penalty when drawn stroke count differs from reference.
  const strokeDiff = Math.abs(k - t);
  const countPenalty = strokeDiff === 0 ? 0 : (0.095 * strokeDiff + 0.03) / Math.max(1, Math.sqrt(M));

  return (
    0.58 * avgStrokeCost +
    0.22 * gridDist +
    0.05 * aspectDiff +
    0.04 * orderPenalty +
    countPenalty
  );
}

const MAX_ACCEPT_DISTANCE = {
  hiragana: 0.24,
  katakana: 0.24,
  kanji: 0.25,
};

function getStrokeTolerance(k, script) {
  if (script === 'hiragana' || script === 'katakana') {
    return k <= 2 ? 1 : 2;
  }
  if (k <= 2) return 1;
  if (k <= 5) return 1;
  if (k <= 10) return 2;
  return 3;
}

/**
 * Recognize handwritten strokes against KanjiVG vector stroke index.
 * Pure client-side: no network calls, no progress mutation, no AI tokens.
 */
export async function recognizeHandwriting({
  rawStrokes,
  canvasSize = 300,
  script = 'kanji',
  limit = 10,
  catalogByChar = null,
} = {}) {
  const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const normalizedScript = script === 'hiragana' || script === 'katakana' ? script : 'kanji';

  const cleaned = filterNoiseStrokes(rawStrokes, canvasSize);
  if (cleaned.length === 0) {
    return { candidates: [], elapsedMs: 0, datasetCount: 0, emptyInput: true };
  }

  const userSig = buildGlyphSignature(cleaned);
  if (!userSig) {
    return { candidates: [], elapsedMs: 0, datasetCount: 0, emptyInput: true };
  }

  const bundle = await loadRecognitionIndex(normalizedScript);
  const k = userSig.strokeCount;
  const tol = getStrokeTolerance(k, normalizedScript);

  const pool = [];
  for (let t = Math.max(1, k - tol); t <= k + tol; t += 1) {
    const bucket = bundle.byStrokeCount.get(t);
    if (!bucket) continue;
    for (const tpl of bucket) {
      const gDist = gridCosineDistance(userSig.grid, tpl.grid);
      const aDiff = Math.min(1, Math.abs(userSig.aspect - tpl.aspect) / 2.2);
      const sDiff = Math.abs(k - tpl.strokeCount) / Math.max(1, Math.sqrt(Math.max(k, tpl.strokeCount)));
      const coarse = 0.72 * gDist + 0.14 * aDiff + 0.14 * sDiff;
      pool.push({ tpl, gDist, coarse });
    }
  }

  // Fallback widen tolerance ±1 if exact tolerance bucket produced too few candidates (e.g. merged strokes)
  if (pool.length < 15) {
    const wider = tol + 1;
    for (const t of [k - wider, k + wider]) {
      if (t < 1) continue;
      const bucket = bundle.byStrokeCount.get(t);
      if (!bucket) continue;
      for (const tpl of bucket) {
        const gDist = gridCosineDistance(userSig.grid, tpl.grid);
        const aDiff = Math.min(1, Math.abs(userSig.aspect - tpl.aspect) / 2.2);
        const sDiff = Math.abs(k - tpl.strokeCount) / Math.max(1, Math.sqrt(Math.max(k, tpl.strokeCount)));
        pool.push({ tpl, gDist, coarse: 0.72 * gDist + 0.14 * aDiff + 0.14 * sDiff });
      }
    }
  }

  // On large Kanji pools (> 380 candidates), keep top 360 coarse spatial matches + all inLibrary entries
  let shortlist = pool;
  if (pool.length > 380) {
    pool.sort((a, b) => a.coarse - b.coarse);
    if (catalogByChar && catalogByChar.size > 0) {
      const picked = new Set(pool.slice(0, 320));
      for (let i = 320; i < pool.length; i += 1) {
        if (catalogByChar.has(pool[i].tpl.char)) picked.add(pool[i]);
      }
      shortlist = [...picked];
    } else {
      shortlist = pool.slice(0, 360);
    }
  }

  const maxDist = MAX_ACCEPT_DISTANCE[normalizedScript];
  const scored = [];

  for (const item of shortlist) {
    let dist = scoreCandidate(userSig, item.tpl, item.gDist);
    // Tiny tie-break preference for Kanji that exist in the learner's RikiPath library
    const libEntry = catalogByChar?.get(item.tpl.char) || null;
    if (libEntry && dist <= maxDist) {
      dist = Math.max(0, dist - 0.012);
    }
    if (dist <= maxDist) {
      scored.push({
        char: item.tpl.char,
        strokeCount: item.tpl.strokeCount,
        distance: dist,
        libEntry,
      });
    }
  }

  scored.sort((a, b) => a.distance - b.distance || a.strokeCount - b.strokeCount);

  const candidates = scored.slice(0, limit).map((hit) => {
    if (normalizedScript === 'hiragana' || normalizedScript === 'katakana') {
      const meta = getKanaMeta(hit.char);
      return {
        char: hit.char,
        character: hit.char,
        script: normalizedScript,
        strokeCount: hit.strokeCount,
        romaji: meta?.romaji || '',
        rowName: meta?.rowName || '',
        variantType: meta?.variantType || 'basic',
        inLibrary: Boolean(meta),
        _distance: Number(hit.distance.toFixed(4)),
      };
    }

    const entry = hit.libEntry;
    return {
      char: hit.char,
      character: hit.char,
      script: 'kanji',
      strokeCount: entry?.strokeCount || hit.strokeCount,
      kanjiId: entry?.kanjiId ?? null,
      sinoVietnamese: entry?.sinoVietnamese || '',
      meaning: entry?.meaning || '',
      jlptLevelName: entry?.jlptLevelName || '',
      jlptLevels: entry?.jlptLevels || [],
      inLibrary: Boolean(entry),
      item: entry || null,
      _distance: Number(hit.distance.toFixed(4)),
    };
  });

  const endMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    candidates,
    elapsedMs: Number((endMs - startMs).toFixed(2)),
    datasetCount: bundle.totalCount,
    emptyInput: false,
  };
}
