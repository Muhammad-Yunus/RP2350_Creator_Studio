import { getPinOrientation, type SchematicEdge, type SchematicNode } from '../../shared/types.ts';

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

export interface RoutableEdge {
  id: string;
  netKey: string;
  sourceId: string;
  targetId: string;
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;
  sourceDir: 'left' | 'right';
  targetDir: 'left' | 'right';
  signal?: string;
}

export interface JunctionPoint {
  x: number;
  y: number;
  netKey: string;
  signal: string;
}

export interface RoutedResult {
  routes: Record<string, { path: string; points: Point[] }>;
  junctions: JunctionPoint[];
}

const GRID = 16;
const OBSTACLE_PAD = 12;
const PORT_STUB = 16;
const OVERLAP_PENALTY = GRID * 4000;

function snap(v: number): number {
  return Math.round(v / GRID) * GRID;
}

export function estimateNodeSize(node: SchematicNode): { w: number; h: number } {
  const measuredW = (node as SchematicNode & { measured?: { width?: number; height?: number } }).measured?.width;
  const measuredH = (node as SchematicNode & { measured?: { width?: number; height?: number } }).measured?.height;
  if (measuredW && measuredH) {
    return { w: measuredW, h: measuredH };
  }

  const shape = node.data?.shape;
  if (shape === 'pin' || shape === 'isr') return { w: 176, h: 32 };
  if (shape === 'opamp' || shape === 'comparator') return { w: 112, h: 96 };
  if (shape === 'amux') return { w: 80, h: 128 };
  if (shape === 'gate_and' || shape === 'gate_or' || shape === 'gate_xor' || shape === 'gate_not') return { w: 80, h: 64 };
  if (shape === 'resistor' || shape === 'thermistor') return { w: 96, h: 64 };
  if (shape === 'vref') return { w: 128, h: 32 };
  if (shape === 'dff') return { w: 80, h: 96 };
  if (shape === 'lut') return { w: 128, h: 128 };

  const leftCount =
    (node.data?.inputs || []).filter((p) => p.side === 'left').length +
    (node.data?.outputs || []).filter((p) => p.side === 'left').length;
  const rightCount =
    (node.data?.inputs || []).filter((p) => p.side === 'right').length +
    (node.data?.outputs || []).filter((p) => p.side === 'right').length;
  const rows = Math.max(leftCount, rightCount, 1);
  return { w: 176, h: 48 + rows * 32 };
}

export function getNodeHandlePosition(
  node: SchematicNode,
  handleId: string | null | undefined,
  isSource: boolean,
): { x: number; y: number; dir: 'left' | 'right' } {
  const { w } = estimateNodeSize(node);
  const s = node.data?.shape;
  if (s === 'pin') {
    const orient = getPinOrientation(node.data);
    const portOnLeft = orient === 'RIGHT';
    return {
      x: node.position.x + (portOnLeft ? 0 : w),
      y: node.position.y + 16,
      dir: portOnLeft ? 'left' : 'right',
    };
  }
  if (s === 'isr') return { x: node.position.x, y: node.position.y + 16, dir: 'left' };
  if (s === 'vref') return { x: node.position.x + w, y: node.position.y + 16, dir: 'right' };
  if (s === 'opamp' || s === 'comparator') {
    if (!isSource) {
      const idx = Math.max(0, (node.data.inputs || []).findIndex((p) => p.id === handleId));
      return { x: node.position.x, y: node.position.y + (idx === 0 ? 32 : 64), dir: 'left' };
    }
    return { x: node.position.x + w, y: node.position.y + 48, dir: 'right' };
  }
  if (s === 'amux') {
    if (!isSource) {
      const idx = Math.max(0, (node.data.inputs || []).findIndex((p) => p.id === handleId));
      return { x: node.position.x, y: node.position.y + 32 + idx * 32, dir: 'left' };
    }
    return { x: node.position.x + w, y: node.position.y + 64, dir: 'right' };
  }
  if (s === 'gate_and' || s === 'gate_or' || s === 'gate_xor' || s === 'gate_not') {
    if (!isSource) {
      if (s === 'gate_not') return { x: node.position.x, y: node.position.y + 32, dir: 'left' };
      const idx = Math.max(0, (node.data.inputs || []).findIndex((p) => p.id === handleId));
      return { x: node.position.x, y: node.position.y + (idx === 0 ? 16 : 48), dir: 'left' };
    }
    return { x: node.position.x + w, y: node.position.y + 32, dir: 'right' };
  }
  if (s === 'resistor' || s === 'thermistor') {
    return isSource
      ? { x: node.position.x + w, y: node.position.y + 32, dir: 'right' }
      : { x: node.position.x, y: node.position.y + 32, dir: 'left' };
  }
  if (s === 'dff') {
    if (!isSource) {
      const idx = Math.max(0, (node.data.inputs || []).findIndex((p) => p.id === handleId));
      return { x: node.position.x, y: node.position.y + (idx === 0 ? 48 : 80), dir: 'left' };
    }
    return { x: node.position.x + w, y: node.position.y + 48, dir: 'right' };
  }
  if (s === 'lut') {
    if (!isSource) {
      const idx = Math.max(0, (node.data.inputs || []).findIndex((p) => p.id === handleId));
      return { x: node.position.x, y: node.position.y + 48 + idx * 32, dir: 'left' };
    }
    const idx = Math.max(0, (node.data.outputs || []).findIndex((p) => p.id === handleId));
    return { x: node.position.x + w, y: node.position.y + 80 + idx * 32, dir: 'right' };
  }

  const left = [
    ...(node.data.inputs || []).filter((p) => p.side === 'left'),
    ...(node.data.outputs || []).filter((p) => p.side === 'left'),
  ];
  const right = [
    ...(node.data.inputs || []).filter((p) => p.side === 'right'),
    ...(node.data.outputs || []).filter((p) => p.side === 'right'),
  ];
  const li = left.findIndex((p) => p.id === handleId);
  if (li >= 0) return { x: node.position.x, y: node.position.y + 64 + li * 32, dir: 'left' };
  const ri = right.findIndex((p) => p.id === handleId);
  if (ri >= 0) return { x: node.position.x + w, y: node.position.y + 64 + ri * 32, dir: 'right' };

  return {
    x: node.position.x + (isSource ? w : 0),
    y: node.position.y + 64,
    dir: isSource ? 'right' : 'left',
  };
}

export function buildRoutableEdges(nodes: SchematicNode[], edges: SchematicEdge[]): RoutableEdge[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const out: RoutableEdge[] = [];
  for (const e of edges) {
    const s = byId.get(e.source);
    const t = byId.get(e.target);
    if (!s || !t) continue;
    const sp = getNodeHandlePosition(s, e.sourceHandle, true);
    const tp = getNodeHandlePosition(t, e.targetHandle, false);
    out.push({
      id: e.id,
      netKey: `${e.source}:${e.sourceHandle || ''}`,
      sourceId: e.source,
      targetId: e.target,
      sourceX: sp.x,
      sourceY: sp.y,
      targetX: tp.x,
      targetY: tp.y,
      sourceDir: sp.dir,
      targetDir: tp.dir,
      signal: e.data?.signal || 'digital',
    });
  }
  return out;
}

function rectsOverlapSegment(p1: Point, p2: Point, rect: Rect): boolean {
  const minX = Math.min(p1.x, p2.x);
  const maxX = Math.max(p1.x, p2.x);
  const minY = Math.min(p1.y, p2.y);
  const maxY = Math.max(p1.y, p2.y);

  if (Math.abs(p1.y - p2.y) < 0.5) {
    const y = p1.y;
    if (y > rect.y && y < rect.y + rect.h) {
      return maxX > rect.x && minX < rect.x + rect.w;
    }
    return false;
  }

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

export function pointsToSvgPath(pts: Point[]): string {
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
 * Tracks every occupied 16px horizontal and vertical grid unit segment per net.
 * Distinct nets never share a collinear segment; perpendicular crossings are free.
 */
class TrackGrid {
  private segs = new Map<string, Set<string>>();

  private keyH(y: number, xStart: number): string {
    return `H:${y}:${xStart}`;
  }

  private keyV(x: number, yStart: number): string {
    return `V:${x}:${yStart}`;
  }

  private visitUnitKeys(p1: Point, p2: Point, cb: (key: string) => boolean | void): boolean {
    const x1 = snap(p1.x);
    const y1 = snap(p1.y);
    const x2 = snap(p2.x);
    const y2 = snap(p2.y);

    if (y1 === y2 && x1 !== x2) {
      const lo = Math.min(x1, x2);
      const hi = Math.max(x1, x2);
      for (let x = lo; x < hi; x += GRID) {
        if (cb(this.keyH(y1, x)) === false) return false;
      }
      return true;
    }

    if (x1 === x2 && y1 !== y2) {
      const lo = Math.min(y1, y2);
      const hi = Math.max(y1, y2);
      for (let y = lo; y < hi; y += GRID) {
        if (cb(this.keyV(x1, y)) === false) return false;
      }
      return true;
    }

    return true;
  }

  countConflicts(p1: Point, p2: Point, netKey: string): number {
    let conflicts = 0;
    this.visitUnitKeys(p1, p2, (key) => {
      const owners = this.segs.get(key);
      if (owners) {
        for (const o of owners) {
          if (o !== netKey) {
            conflicts++;
            break;
          }
        }
      }
    });
    return conflicts;
  }

  hasSameNet(p1: Point, p2: Point, netKey: string): boolean {
    let found = false;
    this.visitUnitKeys(p1, p2, (key) => {
      const owners = this.segs.get(key);
      if (owners?.has(netKey)) {
        found = true;
        return false;
      }
    });
    return found;
  }

  polylineConflicts(pts: Point[], netKey: string): number {
    let total = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      total += this.countConflicts(pts[i], pts[i + 1], netKey);
    }
    return total;
  }

  addPolyline(pts: Point[], netKey: string): void {
    for (let i = 0; i < pts.length - 1; i++) {
      this.visitUnitKeys(pts[i], pts[i + 1], (key) => {
        let set = this.segs.get(key);
        if (!set) {
          set = new Set<string>();
          this.segs.set(key, set);
        }
        set.add(netKey);
      });
    }
  }
}

interface AStarEntry {
  x: number;
  y: number;
  dir: number;
  f: number;
  g: number;
  k: string;
}

class MinHeap {
  private items: AStarEntry[] = [];

  get size(): number {
    return this.items.length;
  }

  push(item: AStarEntry): void {
    this.items.push(item);
    let idx = this.items.length - 1;
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (this.items[parent].f <= this.items[idx].f) break;
      [this.items[parent], this.items[idx]] = [this.items[idx], this.items[parent]];
      idx = parent;
    }
  }

  pop(): AStarEntry | undefined {
    const top = this.items[0];
    const last = this.items.pop();
    if (this.items.length > 0 && last) {
      this.items[0] = last;
      let idx = 0;
      const len = this.items.length;
      while (true) {
        let smallest = idx;
        const left = idx * 2 + 1;
        const right = left + 1;
        if (left < len && this.items[left].f < this.items[smallest].f) smallest = left;
        if (right < len && this.items[right].f < this.items[smallest].f) smallest = right;
        if (smallest === idx) break;
        [this.items[idx], this.items[smallest]] = [this.items[smallest], this.items[idx]];
        idx = smallest;
      }
    }
    return top;
  }
}

function runTrackAStar(params: {
  sPt: Point;
  tPt: Point;
  gStart: Point;
  gEnd: Point;
  startDir: number;
  endDir: number;
  minBx: number;
  maxBx: number;
  minBy: number;
  maxBy: number;
  searchObstacles: Rect[];
  tracks: TrackGrid;
  netKey: string;
  maxIterations: number;
}): { points: Point[]; conflicts: number } | null {
  const {
    sPt,
    tPt,
    gStart,
    gEnd,
    startDir,
    minBx,
    maxBx,
    minBy,
    maxBy,
    searchObstacles,
    tracks,
    netKey,
    maxIterations,
  } = params;

  const dirs = [
    { dx: GRID, dy: 0, dir: 0 },
    { dx: -GRID, dy: 0, dir: 1 },
    { dx: 0, dy: GRID, dir: 2 },
    { dx: 0, dy: -GRID, dir: 3 },
  ];

  const keyOf = (x: number, y: number, dir: number): string => `${x},${y},${dir}`;
  const gScore = new Map<string, number>();
  const cameFrom = new Map<string, { x: number; y: number; dir: number; prev: string | null }>();
  const closed = new Set<string>();
  const heap = new MinHeap();

  const startKey = keyOf(gStart.x, gStart.y, startDir);
  gScore.set(startKey, 0);
  cameFrom.set(startKey, { x: gStart.x, y: gStart.y, dir: startDir, prev: null });
  heap.push({
    x: gStart.x,
    y: gStart.y,
    dir: startDir,
    g: 0,
    f: Math.abs(gEnd.x - gStart.x) + Math.abs(gEnd.y - gStart.y),
    k: startKey,
  });

  let foundKey: string | null = null;
  let iterations = 0;

  while (heap.size > 0 && iterations < maxIterations) {
    iterations++;
    const cur = heap.pop()!;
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

      const isTurn = cur.dir !== d.dir;
      const segConflicts = tracks.countConflicts({ x: cur.x, y: cur.y }, { x: nx, y: ny }, netKey);
      const sameNetBonus = segConflicts === 0 && tracks.hasSameNet({ x: cur.x, y: cur.y }, { x: nx, y: ny }, netKey) ? -2 : 0;
      const stepCost = GRID + (isTurn ? GRID * 4 : 0) + segConflicts * OVERLAP_PENALTY + sameNetBonus;

      const nk = keyOf(nx, ny, d.dir);
      const tentativeG = cur.g + stepCost;
      const prevBest = gScore.get(nk);
      if (prevBest === undefined || tentativeG < prevBest) {
        gScore.set(nk, tentativeG);
        cameFrom.set(nk, { x: nx, y: ny, dir: d.dir, prev: cur.k });
        const h = Math.abs(gEnd.x - nx) + Math.abs(gEnd.y - ny);
        heap.push({ x: nx, y: ny, dir: d.dir, g: tentativeG, f: tentativeG + h, k: nk });
      }
    }
  }

  if (!foundKey) return null;

  const raw: Point[] = [];
  let k: string | null = foundKey;
  while (k) {
    const info = cameFrom.get(k);
    if (!info) break;
    raw.push({ x: info.x, y: info.y });
    k = info.prev;
  }
  raw.reverse();

  const stitched = simplifyPolyline([sPt, ...raw, tPt]);
  const conflicts = tracks.polylineConflicts(stitched, netKey);
  return { points: stitched, conflicts };
}

function routeSingleEdge(
  edge: RoutableEdge,
  nodes: Rect[],
  tracks: TrackGrid,
  preferredOffset = 0,
): { path: string; points: Point[] } {
  const {
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourceId,
    targetId,
    sourceDir,
    targetDir,
    netKey,
  } = edge;

  const sVec = sourceDir === 'left' ? -1 : 1;
  const tVec = targetDir === 'left' ? -1 : 1;

  const sPt: Point = { x: snap(sourceX), y: snap(sourceY) };
  const tPt: Point = { x: snap(targetX), y: snap(targetY) };
  const exitPt: Point = { x: sPt.x + sVec * PORT_STUB, y: sPt.y };
  const enterPt: Point = { x: tPt.x + tVec * PORT_STUB, y: tPt.y };

  const obstacles: Rect[] = nodes
    .filter((n) => n.id !== sourceId && n.id !== targetId)
    .map((n) => ({
      id: n.id,
      x: n.x - OBSTACLE_PAD,
      y: n.y - OBSTACLE_PAD,
      w: n.w + OBSTACLE_PAD * 2,
      h: n.h + OBSTACLE_PAD * 2,
    }));

  const bodyObstacles: Rect[] = nodes
    .filter((n) => n.id !== sourceId && n.id !== targetId)
    .map((n) => ({
      id: n.id,
      x: n.x - 4,
      y: n.y - 4,
      w: n.w + 8,
      h: n.h + 8,
    }));

  const allBodies: Rect[] = nodes.map((n) => ({
    id: n.id,
    x: n.x - 4,
    y: n.y - 4,
    w: n.w + 8,
    h: n.h + 8,
  }));

  // 1) Straight horizontal wire (0 bends) if aligned, facing, clear, and track-free
  if (
    Math.abs(sourceY - targetY) <= 2.5 &&
    sourceDir !== targetDir &&
    sVec * (targetX - sourceX) > 0
  ) {
    const levelY = snap((sourceY + targetY) / 2);
    const pts = [
      { x: sPt.x, y: levelY },
      { x: tPt.x, y: levelY },
    ];
    if (isPolylineClear(pts, obstacles) && tracks.polylineConflicts(pts, netKey) === 0) {
      return { path: pointsToSvgPath(pts), points: pts };
    }
  }

  // 2) Clean 2-bend Z-channel across ANY conflict-free grid track between source and target
  if (sourceDir !== targetDir && sVec * (targetX - sourceX) >= PORT_STUB * 1.5) {
    const loX = Math.min(sPt.x, tPt.x);
    const hiX = Math.max(sPt.x, tPt.x);
    const minX = loX + PORT_STUB;
    const maxX = hiX - PORT_STUB;
    const targetMid = snap((sPt.x + tPt.x) / 2 + preferredOffset);

    if (minX <= maxX) {
      let bestPts: Point[] | null = null;
      let bestScore = Infinity;

      for (let cx = minX; cx <= maxX; cx += GRID) {
        const pts = simplifyPolyline([
          sPt,
          { x: cx, y: sPt.y },
          { x: cx, y: tPt.y },
          tPt,
        ]);
        if (!isPolylineClear(pts, obstacles)) continue;
        const conflicts = tracks.polylineConflicts(pts, netKey);
        if (conflicts > 0) continue;

        // Score prefers centered tracks separated cleanly from previous lanes
        const distScore = Math.abs(cx - targetMid) * 0.25;
        const reuseBonus = tracks.hasSameNet({ x: cx, y: sPt.y }, { x: cx, y: tPt.y }, netKey) ? -40 : 0;
        const score = distScore + reuseBonus;
        if (score < bestScore) {
          bestScore = score;
          bestPts = pts;
        }
      }

      if (bestPts) {
        return { path: pointsToSvgPath(bestPts), points: bestPts };
      }

      // Retry with tighter body clearance before resorting to long detour
      for (let cx = minX; cx <= maxX; cx += GRID) {
        const pts = simplifyPolyline([
          sPt,
          { x: cx, y: sPt.y },
          { x: cx, y: tPt.y },
          tPt,
        ]);
        if (!isPolylineClear(pts, bodyObstacles)) continue;
        if (tracks.polylineConflicts(pts, netKey) > 0) continue;
        return { path: pointsToSvgPath(pts), points: pts };
      }
    }
  }

  // 3) Same-side C-bracket (e.g. loopback / same-side ports) searching outward tracks
  if (sourceDir === targetDir) {
    const dirSign = sourceDir === 'left' ? -1 : 1;
    const baseBracketX =
      sourceDir === 'left' ? Math.min(exitPt.x, enterPt.x) : Math.max(exitPt.x, enterPt.x);
    for (let step = 0; step < 6; step++) {
      const bx = baseBracketX + dirSign * step * GRID;
      const pts = simplifyPolyline([
        sPt,
        { x: bx, y: sPt.y },
        { x: bx, y: tPt.y },
        tPt,
      ]);
      if (isPolylineClear(pts, bodyObstacles) && tracks.polylineConflicts(pts, netKey) === 0) {
        return { path: pointsToSvgPath(pts), points: pts };
      }
    }
  }

  // 4) Clean horizontal bypass corridor (above/below/between source & target) if conflict-free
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

    if (sourceRect.y > targetRect.y + targetRect.h) {
      const lo = snap(targetRect.y + targetRect.h + GRID);
      const hi = snap(sourceRect.y - GRID);
      for (let y = lo; y <= hi; y += GRID) addY(y);
    } else if (targetRect.y > sourceRect.y + sourceRect.h) {
      const lo = snap(sourceRect.y + sourceRect.h + GRID);
      const hi = snap(targetRect.y - GRID);
      for (let y = lo; y <= hi; y += GRID) addY(y);
    }
    const topBase = snap(Math.min(sourceRect.y, targetRect.y) - GRID * 2);
    const botBase = snap(Math.max(sourceRect.y + sourceRect.h, targetRect.y + targetRect.h) + GRID * 2);
    for (let k = 0; k < 5; k++) addY(topBase - k * GRID);
    for (let k = 0; k < 5; k++) addY(botBase + k * GRID);

    for (const cy of candidateYs) {
      const pts = simplifyPolyline([
        sPt,
        { x: exitPt.x, y: sPt.y },
        { x: exitPt.x, y: cy },
        { x: enterPt.x, y: cy },
        { x: enterPt.x, y: tPt.y },
        tPt,
      ]);
      if (isPolylineClear(pts, allBodies) && tracks.polylineConflicts(pts, netKey) === 0) {
        return { path: pointsToSvgPath(pts), points: pts };
      }
    }
  }

  // 5) Track-aware bounded orthogonal A* with generous outer highway margin
  let minBx = Math.min(exitPt.x, enterPt.x);
  let maxBx = Math.max(exitPt.x, enterPt.x);
  let minBy = Math.min(exitPt.y, enterPt.y);
  let maxBy = Math.max(exitPt.y, enterPt.y);
  for (const r of allBodies) {
    minBx = Math.min(minBx, r.x);
    maxBx = Math.max(maxBx, r.x + r.w);
    minBy = Math.min(minBy, r.y);
    maxBy = Math.max(maxBy, r.y + r.h);
  }
  const margin = GRID * 8;
  minBx = snap(minBx - margin);
  maxBx = snap(maxBx + margin);
  minBy = snap(minBy - margin);
  maxBy = snap(maxBy + margin);

  const paddedAllObstacles: Rect[] = nodes.map((n) => {
    const pad = n.id === sourceId || n.id === targetId ? 4 : OBSTACLE_PAD;
    return { id: n.id, x: n.x - pad, y: n.y - pad, w: n.w + pad * 2, h: n.h + pad * 2 };
  });

  const startDir = sourceDir === 'left' ? 1 : 0;
  const endDir = targetDir === 'left' ? 0 : 1;

  // Try padded obstacles first for generous whitespace; fall back to tight body protection if needed
  const useTightFirst =
    isPointBlocked(exitPt.x, exitPt.y, paddedAllObstacles) ||
    isPointBlocked(enterPt.x, enterPt.y, paddedAllObstacles);

  const res1 = runTrackAStar({
    sPt,
    tPt,
    gStart: exitPt,
    gEnd: enterPt,
    startDir,
    endDir,
    minBx,
    maxBx,
    minBy,
    maxBy,
    searchObstacles: useTightFirst ? allBodies : paddedAllObstacles,
    tracks,
    netKey,
    maxIterations: 7000,
  });

  if (res1 && res1.conflicts === 0) {
    return { path: pointsToSvgPath(res1.points), points: res1.points };
  }

  if (!useTightFirst) {
    const res2 = runTrackAStar({
      sPt,
      tPt,
      gStart: exitPt,
      gEnd: enterPt,
      startDir,
      endDir,
      minBx,
      maxBx,
      minBy,
      maxBy,
      searchObstacles: allBodies,
      tracks,
      netKey,
      maxIterations: 9000,
    });
    if (res2 && (!res1 || res2.conflicts < res1.conflicts)) {
      return { path: pointsToSvgPath(res2.points), points: res2.points };
    }
  }

  if (res1) {
    return { path: pointsToSvgPath(res1.points), points: res1.points };
  }

  // 6) Final outer highway bypass searching free Y tracks above/below all nodes
  const midY = (sPt.y + tPt.y) / 2;
  const startTop = Math.abs(midY - minBy) < Math.abs(midY - maxBy);
  const tryYs: number[] = [];
  for (let step = 1; step <= 8; step++) {
    tryYs.push(startTop ? minBy + step * GRID : maxBy - step * GRID);
    tryYs.push(startTop ? maxBy - step * GRID : minBy + step * GRID);
  }
  for (const laneY of tryYs) {
    const pts = simplifyPolyline([
      sPt,
      exitPt,
      { x: exitPt.x, y: laneY },
      { x: enterPt.x, y: laneY },
      enterPt,
      tPt,
    ]);
    if (tracks.polylineConflicts(pts, netKey) === 0) {
      return { path: pointsToSvgPath(pts), points: pts };
    }
  }

  const fallbackPts = simplifyPolyline([
    sPt,
    exitPt,
    { x: exitPt.x, y: minBy + GRID },
    { x: enterPt.x, y: minBy + GRID },
    enterPt,
    tPt,
  ]);
  return { path: pointsToSvgPath(fallbackPts), points: fallbackPts };
}

/**
 * Globally routes all schematic edges together so distinct signals never share
 * a collinear 16px grid line segment. Same-net fan-outs cleanly share trunks
 * and return junction dot coordinates at T/cross branch points.
 */
export function routeAllSchematicEdges(params: {
  nodes: Rect[];
  edges: RoutableEdge[];
}): RoutedResult {
  const { nodes, edges } = params;
  const tracks = new TrackGrid();
  const routes: Record<string, { path: string; points: Point[] }> = {};

  const obstaclesByEdge = (e: RoutableEdge) =>
    nodes
      .filter((n) => n.id !== e.sourceId && n.id !== e.targetId)
      .map((n) => ({
        id: n.id,
        x: n.x - OBSTACLE_PAD,
        y: n.y - OBSTACLE_PAD,
        w: n.w + OBSTACLE_PAD * 2,
        h: n.h + OBSTACLE_PAD * 2,
      }));

  // Classify edges so straight level runs claim tracks first, followed by short
  // forward Z-channels ordered monotonically, then detours & long buses last.
  const enriched = edges.map((e) => {
    const sVec = e.sourceDir === 'left' ? -1 : 1;
    const isStraight =
      Math.abs(e.sourceY - e.targetY) <= 2.5 &&
      e.sourceDir !== e.targetDir &&
      sVec * (e.targetX - e.sourceX) > 0 &&
      isSegmentClear(
        { x: snap(e.sourceX), y: snap((e.sourceY + e.targetY) / 2) },
        { x: snap(e.targetX), y: snap((e.sourceY + e.targetY) / 2) },
        obstaclesByEdge(e),
      );
    const isForwardZ = !isStraight && e.sourceDir !== e.targetDir && sVec * (e.targetX - e.sourceX) >= PORT_STUB * 1.5;
    const dist = Math.abs(e.targetX - e.sourceX) + Math.abs(e.targetY - e.sourceY);
    const priority = isStraight ? 0 : isForwardZ ? 1 : 2;
    return { e, priority, dist };
  });

  enriched.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    if (a.priority === 1 && a.e.sourceId === b.e.sourceId) {
      return a.e.sourceY - b.e.sourceY;
    }
    if (a.dist !== b.dist) return a.dist - b.dist;
    return a.e.sourceY - b.e.sourceY;
  });

  // Track unit-segment directions per net to place crisp junction dots at fan-out branches
  const netVertexDirs = new Map<string, { x: number; y: number; netKey: string; signal: string; dirs: Set<string> }>();
  const registerJunctionDirs = (pts: Point[], netKey: string, signal: string) => {
    const mark = (x: number, y: number, d: string) => {
      const k = `${netKey}|${x},${y}`;
      let rec = netVertexDirs.get(k);
      if (!rec) {
        rec = { x, y, netKey, signal, dirs: new Set<string>() };
        netVertexDirs.set(k, rec);
      }
      rec.dirs.add(d);
    };
    for (let i = 0; i < pts.length - 1; i++) {
      const x1 = snap(pts[i].x);
      const y1 = snap(pts[i].y);
      const x2 = snap(pts[i + 1].x);
      const y2 = snap(pts[i + 1].y);
      if (y1 === y2 && x1 !== x2) {
        const step = x2 > x1 ? GRID : -GRID;
        for (let x = x1; x !== x2; x += step) {
          mark(x, y1, step > 0 ? 'R' : 'L');
          mark(x + step, y1, step > 0 ? 'L' : 'R');
        }
      } else if (x1 === x2 && y1 !== y2) {
        const step = y2 > y1 ? GRID : -GRID;
        for (let y = y1; y !== y2; y += step) {
          mark(x1, y, step > 0 ? 'D' : 'U');
          mark(x1, y + step, step > 0 ? 'U' : 'D');
        }
      }
    }
  };

  for (const { e } of enriched) {
    const routed = routeSingleEdge(e, nodes, tracks, 0);
    tracks.addPolyline(routed.points, e.netKey);
    registerJunctionDirs(routed.points, e.netKey, e.signal || 'digital');
    routes[e.id] = routed;
  }

  const junctions: JunctionPoint[] = [];
  for (const rec of netVertexDirs.values()) {
    if (rec.dirs.size >= 3) {
      junctions.push({ x: rec.x, y: rec.y, netKey: rec.netKey, signal: rec.signal });
    }
  }

  return { routes, junctions };
}

/**
 * Single-edge fallback wrapper for isolated callers.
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
  return routeSingleEdge(
    {
      id: '__single__',
      netKey: '__single__',
      sourceId,
      targetId,
      sourceX,
      sourceY,
      targetX,
      targetY,
      sourceDir,
      targetDir,
    },
    nodes,
    new TrackGrid(),
    channelOffset,
  );
}
