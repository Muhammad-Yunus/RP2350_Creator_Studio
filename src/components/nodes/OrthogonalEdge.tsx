import { useMemo } from 'react';
import { BaseEdge, useNodes, type EdgeProps } from '@xyflow/react';
import { SIGNAL_COLORS, type SchematicEdge, type SchematicNode } from '../../../shared/types.ts';
import { routeOrthogonalEdge, type Rect } from '../../utils/orthogonalRouter.ts';

function estimateNodeSize(node: SchematicNode): { w: number; h: number } {
  // Prefer measured dimensions from React Flow when available
  const measuredW = (node as SchematicNode & { measured?: { width?: number; height?: number } }).measured?.width;
  const measuredH = (node as SchematicNode & { measured?: { width?: number; height?: number } }).measured?.height;
  if (measuredW && measuredH) {
    return { w: measuredW, h: measuredH };
  }

  const shape = node.data?.shape;
  if (shape === 'pin') return { w: 132, h: 26 };
  if (shape === 'isr') return { w: 152, h: 26 };
  if (shape === 'opamp' || shape === 'comparator') return { w: 108, h: 86 };
  if (shape === 'amux') return { w: 78, h: 96 };
  if (shape === 'gate_and' || shape === 'gate_or' || shape === 'gate_xor' || shape === 'gate_not') return { w: 76, h: 54 };
  if (shape === 'resistor' || shape === 'thermistor') return { w: 96, h: 52 };
  if (shape === 'vref') return { w: 96, h: 36 };
  if (shape === 'dff') return { w: 78, h: 84 };
  if (shape === 'lut') return { w: 124, h: 94 };

  const rows = Math.max(node.data?.inputs?.length || 0, node.data?.outputs?.length || 0, 1);
  return { w: 168, h: 45 + Math.max(60, rows * 30 + 12) };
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
  const signal = data?.signal || 'digital';
  const strokeColor = SIGNAL_COLORS[signal] || '#10B981';

  const { path } = useMemo(() => {
    const rects: Rect[] = allNodes.map((n) => {
      const sz = estimateNodeSize(n);
      return {
        id: n.id,
        x: n.position.x,
        y: n.position.y,
        w: sz.w,
        h: sz.h,
      };
    });

    // Deterministic slight lane offset per edge id so parallel vertical trunks stay legible
    let hash = 0;
    for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) | 0;
    const laneOffset = ((Math.abs(hash) % 5) - 2) * 8;

    return routeOrthogonalEdge({
      sourceX,
      sourceY,
      targetX,
      targetY,
      sourceId: source,
      targetId: target,
      nodes: rects,
      channelOffset: laneOffset,
    });
  }, [allNodes, id, source, target, sourceX, sourceY, targetX, targetY]);

  return (
    <BaseEdge
      id={id}
      path={path}
      style={{
        stroke: strokeColor,
        strokeWidth: selected ? 2.6 : 1.85,
        strokeLinejoin: 'miter',
        strokeLinecap: 'square',
      }}
    />
  );
}
