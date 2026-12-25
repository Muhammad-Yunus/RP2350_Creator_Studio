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

    // Deterministic grid-aligned lane offset per edge id (multiples of 16px)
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
