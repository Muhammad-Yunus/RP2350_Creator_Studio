import { useEffect, useMemo, useState } from 'react';
import { BaseEdge, EdgeLabelRenderer, useEdges, useNodes, type EdgeProps } from '@xyflow/react';
import { SIGNAL_COLORS, type SchematicEdge, type SchematicNode } from '../../../shared/types.ts';
import { routeOrthogonalEdge, type Point, type Rect } from '../../utils/orthogonalRouter.ts';

function estimateNodeSize(node: SchematicNode): { w: number; h: number } {
  // Prefer measured dimensions from React Flow when available
  const measuredW = (node as SchematicNode & { measured?: { width?: number; height?: number } }).measured?.width;
  const measuredH = (node as SchematicNode & { measured?: { width?: number; height?: number } }).measured?.height;
  if (measuredW && measuredH) {
    return { w: measuredW, h: measuredH };
  }

  const shape = node.data?.shape;
  if (shape === 'pin') return { w: 176, h: 32 };
  if (shape === 'isr') return { w: 176, h: 32 };
  if (shape === 'opamp' || shape === 'comparator') return { w: 112, h: 96 };
  if (shape === 'amux') return { w: 80, h: 128 };
  if (shape === 'gate_and' || shape === 'gate_or' || shape === 'gate_xor' || shape === 'gate_not') return { w: 80, h: 64 };
  if (shape === 'resistor' || shape === 'thermistor') return { w: 96, h: 64 };
  if (shape === 'vref') return { w: 128, h: 32 };
  if (shape === 'dff') return { w: 80, h: 96 };
  if (shape === 'lut') return { w: 128, h: 128 };

  const rows = Math.max(node.data?.inputs?.length || 0, node.data?.outputs?.length || 0, 1);
  return { w: 176, h: 48 + rows * 32 };
}

interface LabelCandidate {
  x: number;
  y: number;
  transform: string;
}

function rectIntersectsRect(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number,
): boolean {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

function getBestLabelPlacement(
  points: Point[],
  labelText: string,
  nodeRects: Rect[],
): { x: number; y: number; transform: string; maxLen: number } {
  if (points.length < 2) {
    return { x: points[0]?.x ?? 0, y: points[0]?.y ?? 0, transform: 'translate(-50%, -100%)', maxLen: 0 };
  }

  // Estimate pill bounding box for collision avoidance
  const estW = Math.max(28, labelText.length * 5.6 + 12);
  const estH = 14;
  const gap = 8;

  // Sort segments longest-first so we always pick the clearest straight wire run
  const segs: Array<{ a: Point; b: Point; len: number; isHoriz: boolean }> = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const dx = Math.abs(b.x - a.x);
    const dy = Math.abs(b.y - a.y);
    segs.push({ a, b, len: Math.hypot(dx, dy), isHoriz: dx >= dy });
  }
  segs.sort((s1, s2) => s2.len - s1.len);

  const maxLen = segs[0]?.len ?? 0;
  const candidates: Array<{ cand: LabelCandidate; box: [number, number, number, number] }> = [];

  for (const seg of segs) {
    if (seg.len < 40) break;
    const midX = (seg.a.x + seg.b.x) / 2;
    const midY = (seg.a.y + seg.b.y) / 2;
    const fractions = seg.len >= 96 ? [0.5, 0.32, 0.68] : [0.5];

    for (const t of fractions) {
      const cx = seg.a.x + (seg.b.x - seg.a.x) * t;
      const cy = seg.a.y + (seg.b.y - seg.a.y) * t;
      if (seg.isHoriz) {
        // Above wire first (preferred), then below wire
        candidates.push({
          cand: { x: cx, y: cy - gap, transform: 'translate(-50%, -100%)' },
          box: [cx - estW / 2, cy - gap - estH, estW, estH],
        });
        candidates.push({
          cand: { x: cx, y: cy + gap, transform: 'translate(-50%, 0%)' },
          box: [cx - estW / 2, cy + gap, estW, estH],
        });
      } else {
        // Right of vertical wire first, then left
        candidates.push({
          cand: { x: cx + gap, y: cy, transform: 'translate(0%, -50%)' },
          box: [cx + gap, cy - estH / 2, estW, estH],
        });
        candidates.push({
          cand: { x: cx - gap, y: cy, transform: 'translate(-100%, -50%)' },
          box: [cx - gap - estW, cy - estH / 2, estW, estH],
        });
      }
    }

    if (candidates.length === 0) {
      candidates.push({
        cand: { x: midX, y: midY - gap, transform: 'translate(-50%, -100%)' },
        box: [midX - estW / 2, midY - gap - estH, estW, estH],
      });
    }
  }

  for (const { cand, box } of candidates) {
    const hitsNode = nodeRects.some((r) =>
      rectIntersectsRect(box[0], box[1], box[2], box[3], r.x - 2, r.y - 2, r.w + 4, r.h + 4),
    );
    if (!hitsNode) {
      return { ...cand, maxLen };
    }
  }

  const fallback = candidates[0]?.cand ?? {
    x: (segs[0].a.x + segs[0].b.x) / 2,
    y: (segs[0].a.y + segs[0].b.y) / 2 - gap,
    transform: 'translate(-50%, -100%)',
  };
  return { ...fallback, maxLen };
}

interface WireDisplay {
  text: string;
  isLiveDigital?: boolean;
  isHigh?: boolean;
  tooltip?: string;
}

function useCtrlToggleState(
  enabled: boolean,
  mode: 'TOGGLE' | 'PULSE',
  intervalMs: number,
  pulseWidthMs: number,
): boolean {
  const [logicalOn, setLogicalOn] = useState(true);

  useEffect(() => {
    if (!enabled) return;
    const safeInterval = Math.max(50, intervalMs);
    const safePulse = Math.min(safeInterval, Math.max(20, pulseWidthMs));
    let cancelled = false;
    let timerId: number | undefined;

    if (mode === 'TOGGLE') {
      timerId = window.setInterval(() => {
        if (!cancelled) setLogicalOn((prev) => !prev);
      }, safeInterval);
    } else {
      const cycle = () => {
        if (cancelled) return;
        setLogicalOn(true);
        timerId = window.setTimeout(() => {
          if (cancelled) return;
          setLogicalOn(false);
          timerId = window.setTimeout(cycle, Math.max(20, safeInterval - safePulse));
        }, safePulse);
      };
      cycle();
    }

    return () => {
      cancelled = true;
      if (timerId !== undefined) {
        window.clearInterval(timerId);
        window.clearTimeout(timerId);
      }
    };
  }, [enabled, mode, intervalMs, pulseWidthMs]);

  return logicalOn;
}

function resolveWireDisplay(
  src: SchematicNode | undefined,
  tgt: SchematicNode | undefined,
  allNodes: SchematicNode[],
  allEdges: SchematicEdge[],
  liveLogicalOn: boolean,
): WireDisplay | null {
  if (!src) return null;
  const sp = src.data.properties;
  const scat = src.data.catalogId;
  const isTgtPwm = Boolean(tgt && (tgt.data.catalogId === 'pwm_slice' || tgt.data.symbolKind === 'pwm'));

  if (scat === 'control_reg') {
    if (isTgtPwm && tgt) {
      const duty = sp.dutyCycle ?? tgt.data.properties.dutyCycle ?? 50;
      return { text: `${duty}%`, tooltip: `PWM duty cycle: ${duty}%` };
    }
    const mode = sp.outputMode || 'TOGGLE';
    const activeHigh = sp.activeLevel !== 'LOW';
    if (mode === 'TOGGLE' || mode === 'PULSE') {
      const physHigh = activeHigh ? liveLogicalOn : !liveLogicalOn;
      const intervalMs = Math.min(60000, Math.max(10, Math.round(sp.toggleIntervalMs ?? 500)));
      const hz = (mode === 'TOGGLE' ? 500 / intervalMs : 1000 / intervalMs).toFixed(intervalMs >= 1000 ? 2 : 1).replace(/\.0$/, '');
      return {
        text: physHigh ? '1 · HIGH' : '0 · LOW',
        isLiveDigital: true,
        isHigh: physHigh,
        tooltip: mode === 'TOGGLE' ? `Toggle ${intervalMs} ms (${hz} Hz)` : `Pulse ${sp.pulseWidthMs ?? 100}/${intervalMs} ms`,
      };
    }
    if (mode === 'STATIC_HIGH') {
      const physHigh = activeHigh;
      return { text: physHigh ? '1 · HIGH' : '0 · LOW', isLiveDigital: true, isHigh: physHigh };
    }
    if (mode === 'STATIC_LOW') {
      const physHigh = !activeHigh;
      return { text: physHigh ? '1 · HIGH' : '0 · LOW', isLiveDigital: true, isHigh: physHigh };
    }
  }

  if (scat === 'pwm_slice' || src.data.symbolKind === 'pwm') {
    const dutyEdge = allEdges.find((e) => {
      if (e.target !== src.id) return false;
      const inSrc = allNodes.find((n) => n.id === e.source);
      return Boolean(inSrc && inSrc.data.catalogId === 'control_reg' && (e.targetHandle === 'duty' || e.data?.signal !== 'clock'));
    });
    const dutySrc = dutyEdge ? allNodes.find((n) => n.id === dutyEdge.source) : undefined;
    const duty = dutySrc?.data.properties.dutyCycle ?? sp.dutyCycle;
    const parts: string[] = [];
    if (sp.frequencyLabel) parts.push(sp.frequencyLabel);
    if (duty !== undefined) parts.push(`${duty}%`);
    return parts.length > 0 ? { text: parts.join(' · ') } : null;
  }

  if (scat === 'clock_pll_sys' || scat === 'clock_pll_usb') {
    const text = sp.frequencyLabel || (sp.frequencyHz ? `${Math.round(sp.frequencyHz / 1_000_000)} MHz` : null);
    return text ? { text } : null;
  }

  if (src.data.shape === 'pin' && sp.direction === 'IN') {
    if (sp.pullMode === 'PULL_UP') return { text: 'PULL-UP' };
    if (sp.pullMode === 'PULL_DOWN') return { text: 'PULL-DN' };
    return null;
  }

  if (src.data.shape === 'dff') {
    return { text: sp.triggerEdge === 'FALLING' ? '↓ TOG' : '↑ TOG' };
  }

  if (scat === 'watchdog_reset' && sp.watchdogTimeoutMs) {
    return { text: `${sp.watchdogTimeoutMs} ms` };
  }

  if ((scat === 'hw_uart_spi_i2c' || src.data.symbolKind === 'uart') && sp.uartBaudRate) {
    return { text: `${sp.uartBaudRate}` };
  }

  return null;
}

export function OrthogonalEdge({
  id,
  source,
  target,
  sourceX,
  sourceY,
  targetX,
  targetY,
  selected,
  data,
}: EdgeProps<SchematicEdge>) {
  const allNodes = useNodes<SchematicNode>();
  const allEdges = useEdges<SchematicEdge>();
  const signal = data?.signal || 'digital';
  const strokeColor = SIGNAL_COLORS[signal] || '#10B981';

  const srcNode = useMemo(() => allNodes.find((n) => n.id === source), [allNodes, source]);
  const tgtNode = useMemo(() => allNodes.find((n) => n.id === target), [allNodes, target]);

  const isLiveCtrlEdge = Boolean(
    srcNode &&
      srcNode.data.catalogId === 'control_reg' &&
      !(tgtNode && (tgtNode.data.catalogId === 'pwm_slice' || tgtNode.data.symbolKind === 'pwm')) &&
      ((srcNode.data.properties.outputMode || 'TOGGLE') === 'TOGGLE' ||
        srcNode.data.properties.outputMode === 'PULSE'),
  );
  const ctrlMode = srcNode?.data.properties.outputMode === 'PULSE' ? 'PULSE' : 'TOGGLE';
  const ctrlIntervalMs = Math.min(60000, Math.max(50, Math.round(srcNode?.data.properties.toggleIntervalMs ?? 500)));
  const ctrlPulseMs = Math.min(ctrlIntervalMs, Math.max(20, Math.round(srcNode?.data.properties.pulseWidthMs ?? 100)));

  const liveLogicalOn = useCtrlToggleState(isLiveCtrlEdge, ctrlMode, ctrlIntervalMs, ctrlPulseMs);

  const nodeRects = useMemo<Rect[]>(
    () =>
      allNodes.map((n) => {
        const sz = estimateNodeSize(n);
        return {
          id: n.id,
          x: n.position.x,
          y: n.position.y,
          w: sz.w,
          h: sz.h,
        };
      }),
    [allNodes],
  );

  const { path, points } = useMemo(() => {
    let hash = 0;
    for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) | 0;
    const laneOffset = ((Math.abs(hash) % 3) - 1) * 16;

    return routeOrthogonalEdge({
      sourceX,
      sourceY,
      targetX,
      targetY,
      sourceId: source,
      targetId: target,
      nodes: nodeRects,
      channelOffset: laneOffset,
    });
  }, [nodeRects, id, source, target, sourceX, sourceY, targetX, targetY]);

  const display = useMemo(
    () => resolveWireDisplay(srcNode, tgtNode, allNodes, allEdges, liveLogicalOn),
    [srcNode, tgtNode, allNodes, allEdges, liveLogicalOn],
  );

  const labelPos = useMemo(
    () => getBestLabelPlacement(points, display?.text || '', nodeRects),
    [points, display?.text, nodeRects],
  );
  const showLabel = Boolean(display) && labelPos.maxLen >= 40;

  const isLowDigital = Boolean(display?.isLiveDigital && !display.isHigh);
  const isHighDigital = Boolean(display?.isLiveDigital && display.isHigh);

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        style={{
          stroke: isLowDigital ? '#94A3B8' : strokeColor,
          strokeWidth: selected ? 2.6 : isHighDigital ? 2.2 : 1.85,
          strokeLinejoin: 'miter',
          strokeLinecap: 'square',
          transition: display?.isLiveDigital ? 'stroke 120ms ease' : undefined,
        }}
      />
      {showLabel && !isLowDigital && (
        <path
          d={path}
          fill="none"
          stroke="#FFFFFF"
          strokeOpacity={0.78}
          strokeWidth={selected ? 2.0 : 1.35}
          className="wire-flow-pulse pointer-events-none"
        />
      )}
      {showLabel && display && (
        <EdgeLabelRenderer>
          <div
            title={display.tooltip}
            style={{
              position: 'absolute',
              left: `${labelPos.x}px`,
              top: `${labelPos.y}px`,
              transform: labelPos.transform,
              borderColor: isHighDigital ? strokeColor : isLowDigital ? '#CBD5E1' : strokeColor,
              backgroundColor: isHighDigital ? strokeColor : isLowDigital ? '#F8FAFC' : 'rgba(255,255,255,0.95)',
              color: isHighDigital ? '#FFFFFF' : isLowDigital ? '#64748B' : strokeColor,
              zIndex: selected ? 1001 : 1000,
              transition: display.isLiveDigital ? 'background-color 120ms ease, color 120ms ease, border-color 120ms ease' : undefined,
            }}
            className="nodrag nopan pointer-events-none font-mono text-[8.5px] font-bold leading-none px-1.5 py-[2.5px] rounded-[3px] border shadow-[0_1px_3px_rgba(15,23,42,0.14)] whitespace-nowrap tabular-nums"
          >
            {display.text}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}
