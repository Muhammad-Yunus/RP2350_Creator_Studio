export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

const GRID = 16;
const OBSTACLE_PAD = 12;
const PORT_STUB = 16;

function snap(v: number): number {
  return Math.round(v / GRID) * GRID;
}

function rectsOverlapSegment(p1: Point, p2: Point, rect: Rect): boolean {
  const minX = Math.min(p1.x, p2.x);
  const maxX = Math.max(p1.x, p2.x);
  const minY = Math.min(p1.y, p2.y);
  const maxY = Math.max(p1.y, p2.y);

  // Horizontal segment
  if (Math.abs(p1.y - p2.y) < 0.5) {
    const y = p1.y;
    if (y > rect.y && y < rect.y + rect.h) {
      return maxX > rect.x && minX < rect.x + rect.w;
    }
    return false;
  }

  // Vertical segment
  if (Math.abs(p1.x - p2.x) < 0.5) {
    const x = p1.x;
    if (x > rect.x && x < rect.x + rect.w) {
      return maxY > rect.y && minY < rect.y + rect.h;
    }
    return false;
  }

  return false;
}

function isSegmentClear(p1: Point, p2: Point, obstacles: Rect[]): boolean {
  for (const r of obstacles) {
    if (rectsOverlapSegment(p1, p2, r)) return false;
  }
  return true;
}

function isPolylineClear(pts: Point[], obstacles: Rect[]): boolean {
  for (let i = 0; i < pts.length - 1; i++) {
    if (!isSegmentClear(pts[i], pts[i + 1], obstacles)) return false;
  }
  return true;
}

function simplifyPolyline(pts: Point[]): Point[] {
  if (pts.length <= 2) return pts;
  const out: Point[] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = out[out.length - 1];
    const curr = pts[i];
    const next = pts[i + 1];
    // Drop zero-length duplicate points
    if (Math.abs(curr.x - prev.x) < 0.5 && Math.abs(curr.y - prev.y) < 0.5) continue;
    const sameX = Math.abs(prev.x - curr.x) < 0.5 && Math.abs(curr.x - next.x) < 0.5;
    const sameY = Math.abs(prev.y - curr.y) < 0.5 && Math.abs(curr.y - next.y) < 0.5;
    if (sameX || sameY) continue;
    out.push(curr);
  }
  const last = pts[pts.length - 1];
  const prevLast = out[out.length - 1];
  if (Math.abs(last.x - prevLast.x) >= 0.5 || Math.abs(last.y - prevLast.y) >= 0.5) {
    out.push(last);
  }
  return out;
}

function pointsToSvgPath(pts: Point[]): string {
  if (pts.length === 0) return '';
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    d += ` L ${pts[i].x.toFixed(1)} ${pts[i].y.toFixed(1)}`;
  }
  return d;
}

function isPointBlocked(x: number, y: number, obstacles: Rect[]): boolean {
  for (const r of obstacles) {
    if (x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h) {
      return true;
    }
  }
  return false;
}

/**
 * Deterministic obstacle-avoiding orthogonal router for schematic edges.
 * - Prefers straight horizontal lines (0 bends) when aligned and unobstructed.
 * - Next tries clean 2-bend Z-channels across open horizontal corridors.
 * - Falls back to bounded orthogonal A* with strong bend penalties for complex
 *   multi-block detours or backward signal connections.
 */
export function routeOrthogonalEdge(params: {
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;
  sourceId: string;
  targetId: string;
  nodes: Rect[];
  channelOffset?: number;
  sourceDir?: 'left' | 'right';
  targetDir?: 'left' | 'right';
}): { path: string; points: Point[] } {
  const {
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourceId,
    targetId,
    nodes,
    channelOffset = 0,
    sourceDir = 'right',
    targetDir = 'left',
  } = params;
  const sVec = sourceDir === 'left' ? -1 : 1;
  const tVec = targetDir === 'left' ? -1 : 1;

  const start: Point = { x: sourceX, y: sourceY };
  const end: Point = { x: targetX, y: targetY };

  // Build padded obstacle list excluding source/target interiors so ports remain reachable
  const obstacles: Rect[] = nodes
    .filter((n) => n.id !== sourceId && n.id !== targetId)
    .map((n) => ({
      id: n.id,
      x: n.x - OBSTACLE_PAD,
      y: n.y - OBSTACLE_PAD,
      w: n.w + OBSTACLE_PAD * 2,
      h: n.h + OBSTACLE_PAD * 2,
    }));

  // Also protect source/target bodies slightly on interior-only check during A*
  const allBodies: Rect[] = nodes.map((n) => ({
    id: n.id,
    x: n.x - 4,
    y: n.y - 4,
    w: n.w + 8,
    h: n.h + 8,
  }));

  // 1) Dead-straight horizontal wire (0 bends) if essentially level, facing each other, and clear
  if (
    Math.abs(sourceY - targetY) <= 2.5 &&
    sourceDir !== targetDir &&
    sVec * (targetX - sourceX) > 0
  ) {
    const levelY = snap((sourceY + targetY) / 2);
    const pts = [
      { x: snap(sourceX), y: levelY },
      { x: snap(targetX), y: levelY },
    ];
    if (isPolylineClear(pts, obstacles)) {
      return { path: pointsToSvgPath(pts), points: pts };
    }
  }

  // 2) Clean 2-bend Z-channel for facing ports (works both left->right and right->left)
  if (sourceDir !== targetDir && sVec * (targetX - sourceX) >= PORT_STUB * 1.5) {
    const loX = Math.min(sourceX, targetX);
    const hiX = Math.max(sourceX, targetX);
    const minX = Math.ceil((loX + PORT_STUB) / GRID) * GRID;
    const maxX = Math.floor((hiX - PORT_STUB) / GRID) * GRID;
    const mid = snap((sourceX + targetX) / 2 + snap(channelOffset));
    const candidateXs: number[] = [];
    const seen = new Set<number>();
    const addCandidate = (raw: number) => {
      const gx = snap(raw);
      if (gx >= minX && gx <= maxX && !seen.has(gx)) {
        seen.add(gx);
        candidateXs.push(gx);
      }
    };

    if (minX <= maxX) {
      addCandidate(Math.max(minX, Math.min(maxX, mid)));
      for (let gx = minX; gx <= maxX; gx += GRID) {
        addCandidate(gx);
      }
    } else {
      candidateXs.push(snap((sourceX + targetX) / 2));
    }

    const sPt = { x: snap(sourceX), y: snap(sourceY) };
    const tPt = { x: snap(targetX), y: snap(targetY) };
    for (const cx of candidateXs) {
      const pts = simplifyPolyline([
        sPt,
        { x: cx, y: sPt.y },
        { x: cx, y: tPt.y },
        tPt,
      ]);
      if (isPolylineClear(pts, obstacles)) {
        return { path: pointsToSvgPath(pts), points: pts };
      }
    }
  }

  // 3) Clean bracket / U-channel respecting exit & entry directions
  const sPt: Point = { x: snap(sourceX), y: snap(sourceY) };
  const tPt: Point = { x: snap(targetX), y: snap(targetY) };
  const exitPt: Point = { x: sPt.x + sVec * PORT_STUB, y: sPt.y };
  const enterPt: Point = { x: tPt.x + tVec * PORT_STUB, y: tPt.y };

  // Same-side C-bracket (e.g. uart.data_out -> uart.data_in echo loopback on the left edge)
  if (sourceDir === targetDir) {
    const bracketX = sourceDir === 'left' ? Math.min(exitPt.x, enterPt.x) : Math.max(exitPt.x, enterPt.x);
    const pts = simplifyPolyline([
      sPt,
      { x: bracketX, y: sPt.y },
      { x: bracketX, y: tPt.y },
      tPt,
    ]);
    if (isPolylineClear(pts, obstacles)) {
      return { path: pointsToSvgPath(pts), points: pts };
    }
  }

  const sourceRect = nodes.find((n) => n.id === sourceId);
  const targetRect = nodes.find((n) => n.id === targetId);
  if (sourceRect && targetRect) {
    const candidateYs: number[] = [];
    const seenY = new Set<number>();
    const addY = (raw: number) => {
      const gy = snap(raw);
      if (!seenY.has(gy)) {
        seenY.add(gy);
        candidateYs.push(gy);
      }
    };
    const midBetweenVertical =
      sourceRect.y > targetRect.y + targetRect.h
        ? (targetRect.y + targetRect.h + sourceRect.y) / 2
        : targetRect.y > sourceRect.y + sourceRect.h
          ? (sourceRect.y + sourceRect.h + targetRect.y) / 2
          : null;
    if (midBetweenVertical !== null) {
      addY(midBetweenVertical);
    }
    // Grid-snapped outer bypasses directly above/below both blocks
    addY(Math.min(sourceRect.y, targetRect.y) - GRID * 2);
    addY(Math.max(sourceRect.y + sourceRect.h, targetRect.y + targetRect.h) + GRID * 2);

    for (const cy of candidateYs) {
      const pts = simplifyPolyline([
        sPt,
        { x: exitPt.x, y: sPt.y },
        { x: exitPt.x, y: cy },
        { x: enterPt.x, y: cy },
        { x: enterPt.x, y: tPt.y },
        tPt,
      ]);
      if (isPolylineClear(pts, allBodies)) {
        return { path: pointsToSvgPath(pts), points: pts };
      }
    }
  }

  // 4) Bounded orthogonal A* pathfinder around ALL bodies (never crosses source/target interiors)
  const gStart: Point = { x: snap(exitPt.x), y: snap(exitPt.y) };
  const gEnd: Point = { x: snap(enterPt.x), y: snap(enterPt.y) };

  // Bounding box around all nodes + start/end with outer highway margins
  let minBx = Math.min(gStart.x, gEnd.x);
  let maxBx = Math.max(gStart.x, gEnd.x);
  let minBy = Math.min(gStart.y, gEnd.y);
  let maxBy = Math.max(gStart.y, gEnd.y);
  for (const r of allBodies) {
    minBx = Math.min(minBx, r.x);
    maxBx = Math.max(maxBx, r.x + r.w);
    minBy = Math.min(minBy, r.y);
    maxBy = Math.max(maxBy, r.y + r.h);
  }
  const margin = GRID * 4;
  minBx = snap(minBx - margin);
  maxBx = snap(maxBx + margin);
  minBy = snap(minBy - margin);
  maxBy = snap(maxBy + margin);

  // Build padded A* obstacle set: OTHER nodes get full OBSTACLE_PAD, while source/target
  // bodies are strictly protected (+4px) so wires can never backtrack over their own block.
  const paddedAllObstacles: Rect[] = nodes.map((n) => {
    const pad = n.id === sourceId || n.id === targetId ? 4 : OBSTACLE_PAD;
    return {
      id: n.id,
      x: n.x - pad,
      y: n.y - pad,
      w: n.w + pad * 2,
      h: n.h + pad * 2,
    };
  });

  const searchObstacles =
    !isPointBlocked(gStart.x, gStart.y, paddedAllObstacles) &&
    !isPointBlocked(gEnd.x, gEnd.y, paddedAllObstacles)
      ? paddedAllObstacles
      : allBodies;

  type NodeKey = string;
  // Direction: 0=right, 1=left, 2=down, 3=up
  const dirs = [
    { dx: GRID, dy: 0, dir: 0 },
    { dx: -GRID, dy: 0, dir: 1 },
    { dx: 0, dy: GRID, dir: 2 },
    { dx: 0, dy: -GRID, dir: 3 },
  ];

  const keyOf = (x: number, y: number, dir: number): NodeKey => `${x},${y},${dir}`;
  const gScore = new Map<NodeKey, number>();
  const cameFrom = new Map<NodeKey, { x: number; y: number; dir: number; prev: NodeKey | null }>();
  const open: Array<{ x: number; y: number; dir: number; f: number; g: number; k: NodeKey }> = [];

  const startDir = sourceDir === 'left' ? 1 : 0;
  const startKey = keyOf(gStart.x, gStart.y, startDir);
  gScore.set(startKey, 0);
  cameFrom.set(startKey, { x: gStart.x, y: gStart.y, dir: startDir, prev: null });
  open.push({
    x: gStart.x,
    y: gStart.y,
    dir: startDir,
    g: 0,
    f: Math.abs(gEnd.x - gStart.x) + Math.abs(gEnd.y - gStart.y),
    k: startKey,
  });

  const closed = new Set<NodeKey>();
  let foundKey: NodeKey | null = null;
  let iterations = 0;
  const maxIterations = 3200;

  while (open.length > 0 && iterations < maxIterations) {
    iterations++;
    // Pop lowest f-score
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[bestIdx].f) bestIdx = i;
    }
    const cur = open.splice(bestIdx, 1)[0];
    if (closed.has(cur.k)) continue;
    closed.add(cur.k);

    if (cur.x === gEnd.x && cur.y === gEnd.y) {
      foundKey = cur.k;
      break;
    }

    for (const d of dirs) {
      const nx = cur.x + d.dx;
      const ny = cur.y + d.dy;
      if (nx < minBx || nx > maxBx || ny < minBy || ny > maxBy) continue;
      if (nx !== gEnd.x || ny !== gEnd.y) {
        if (isPointBlocked(nx, ny, searchObstacles)) continue;
        if (!isSegmentClear({ x: cur.x, y: cur.y }, { x: nx, y: ny }, searchObstacles)) continue;
      }

      // Strongly penalize bends so wires prefer long clean straight corridors
      const isTurn = cur.dir !== d.dir;
      const stepCost = GRID + (isTurn ? GRID * 3.5 : 0);
      const nk = keyOf(nx, ny, d.dir);
      const tentativeG = cur.g + stepCost;
      const prevBest = gScore.get(nk);
      if (prevBest === undefined || tentativeG < prevBest) {
        gScore.set(nk, tentativeG);
        cameFrom.set(nk, { x: nx, y: ny, dir: d.dir, prev: cur.k });
        const h = Math.abs(gEnd.x - nx) + Math.abs(gEnd.y - ny);
        open.push({ x: nx, y: ny, dir: d.dir, g: tentativeG, f: tentativeG + h, k: nk });
      }
    }
  }

  if (foundKey) {
    const raw: Point[] = [];
    let k: NodeKey | null = foundKey;
    while (k) {
      const info = cameFrom.get(k);
      if (!info) break;
      raw.push({ x: info.x, y: info.y });
      k = info.prev;
    }
    raw.reverse();

    // Collapse tiny snap offsets on the initial horizontal run & final horizontal run
    if (raw.length >= 2 && Math.abs(raw[0].y - raw[1].y) < 0.5) {
      let idx = 0;
      const origY = raw[0].y;
      while (idx < raw.length && Math.abs(raw[idx].y - origY) < 0.5) {
        const candidate = { x: raw[idx].x, y: sourceY };
        if (isPointBlocked(candidate.x, candidate.y, allBodies)) break;
        idx++;
      }
      if (idx >= 2) {
        for (let i = 0; i < idx; i++) raw[i] = { x: raw[i].x, y: sourceY };
      }
    }
    if (raw.length >= 2 && Math.abs(raw[raw.length - 1].y - raw[raw.length - 2].y) < 0.5) {
      let idx = raw.length - 1;
      const origY = raw[idx].y;
      while (idx >= 0 && Math.abs(raw[idx].y - origY) < 0.5) {
        const candidate = { x: raw[idx].x, y: targetY };
        if (isPointBlocked(candidate.x, candidate.y, allBodies)) break;
        idx--;
      }
      if (raw.length - 1 - idx >= 1) {
        for (let i = idx + 1; i < raw.length; i++) raw[i] = { x: raw[i].x, y: targetY };
      }
    }

    // Stitch exact handle coordinates seamlessly to the snapped corridor path
    const stitched: Point[] = [start];
    if (raw.length > 0) {
      stitched.push({ x: raw[0].x, y: sourceY });
      stitched.push(...raw);
      stitched.push({ x: raw[raw.length - 1].x, y: targetY });
    }
    stitched.push(end);

    const simplified = simplifyPolyline(stitched);
    return { path: pointsToSvgPath(simplified), points: simplified };
  }

  // 5) Clean outer U-route above or below all obstacles if grid search ever exhausts
  const routeTopY = minBy + GRID;
  const routeBotY = maxBy - GRID;
  const midY = (sourceY + targetY) / 2;
  const laneY = Math.abs(midY - routeTopY) < Math.abs(midY - routeBotY) ? routeTopY : routeBotY;
  const fallbackPts = simplifyPolyline([
    start,
    exitPt,
    { x: exitPt.x, y: laneY },
    { x: enterPt.x, y: laneY },
    enterPt,
    end,
  ]);
  return { path: pointsToSvgPath(fallbackPts), points: fallbackPts };
}
