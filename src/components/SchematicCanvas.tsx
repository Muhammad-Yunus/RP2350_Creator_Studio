import React, { useCallback, useMemo, useRef } from 'react';
import {
  ReactFlow,
  Background,
  BackgroundVariant,
  MiniMap,
  ReactFlowProvider,
  ViewportPortal,
  useReactFlow,
  type NodeTypes,
  type EdgeTypes,
} from '@xyflow/react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  Maximize2,
  Minus,
  Plus,
  RotateCcw,
  Save,
} from 'lucide-react';
import { PsocNode } from './nodes/PsocNode.tsx';
import { OrthogonalEdge, SchematicRouteContext } from './nodes/OrthogonalEdge.tsx';
import { useStudioStore } from '../store/useStudioStore.ts';
import { HEADER_THEMES, SIGNAL_COLORS, type SchematicNode } from '../../shared/types.ts';
import {
  buildRoutableEdges,
  estimateNodeSize,
  routeAllSchematicEdges,
  type Rect,
} from '../utils/orthogonalRouter.ts';

const nodeTypes: NodeTypes = {
  psocNode: PsocNode as unknown as NodeTypes[string],
};

const edgeTypes: EdgeTypes = {
  orthogonal: OrthogonalEdge as unknown as EdgeTypes[string],
};

function SchematicCanvasInner() {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const { screenToFlowPosition, zoomIn, zoomOut, fitView } = useReactFlow();

  const {
    nodes,
    edges,
    diagnostics,
    showNodePreviews,
    isSaving,
    dirty,
    activePresetId,
    onNodesChange,
    onEdgesChange,
    onConnect,
    selectNode,
    setRightTab,
    addNodeById,
    setShowNodePreviews,
    saveCurrentProject,
    resetActivePreset,
    setBottomTab,
  } = useStudioStore();

  const errorCount = diagnostics.filter((d) => d.severity === 'error').length;

  const routedResult = useMemo(() => {
    const rects: Rect[] = nodes.map((n) => {
      const sz = estimateNodeSize(n);
      return { id: n.id, x: n.position.x, y: n.position.y, w: sz.w, h: sz.h };
    });
    const routable = buildRoutableEdges(nodes, edges);
    return routeAllSchematicEdges({ nodes: rects, edges: routable });
  }, [nodes, edges]);

  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  }, []);

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      const catalogId = event.dataTransfer.getData('application/rp2350-block');
      if (!catalogId) return;
      const position = screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });
      addNodeById(catalogId, {
        x: Math.round(position.x / 16) * 16,
        y: Math.round(position.y / 16) * 16,
      });
    },
    [addNodeById, screenToFlowPosition]
  );

  return (
    <div ref={wrapperRef} className="relative flex-1 h-full schematic-canvas-bg overflow-hidden">
      {/* Floating Top Bar */}
      <div className="absolute top-3 left-3.5 right-3.5 flex items-center justify-between gap-2 pointer-events-none z-20">
        <button
          type="button"
          onClick={() => setBottomTab('problems')}
          className={`pointer-events-auto flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] font-semibold rounded-[6px] border shadow-xs cursor-pointer transition-colors ${
            errorCount === 0
              ? 'bg-[#ECFDF5] text-[#047857] border-[#86EFAC] hover:bg-[#D1FAE5]'
              : 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA] hover:bg-[#FEE2E2]'
          }`}
        >
          {errorCount === 0 ? (
            <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981]" />
          ) : (
            <AlertTriangle className="w-3.5 h-3.5 text-[#DC2626]" />
          )}
          <span className="tabular-nums">
            {errorCount === 0 ? `DRC Valid (${edges.length} links)` : `${errorCount} DRC Error${errorCount === 1 ? '' : 's'}`}
          </span>
        </button>

        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowNodePreviews(!showNodePreviews)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] font-medium bg-white text-slate-700 border border-slate-200 rounded-[6px] shadow-xs hover:bg-slate-50 cursor-pointer"
          >
            {showNodePreviews ? <Eye className="w-3.5 h-3.5 text-slate-500" /> : <EyeOff className="w-3.5 h-3.5 text-slate-400" />}
            <span>Node Previews</span>
          </button>

          {activePresetId && (
            <button
              type="button"
              onClick={() => resetActivePreset()}
              title="Reload untouched static preset template"
              className="flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] font-medium bg-white text-slate-700 border border-slate-200 rounded-[6px] shadow-xs hover:bg-slate-50 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
              <span>Reset Preset</span>
            </button>
          )}

          <button
            type="button"
            disabled={isSaving}
            onClick={() => void saveCurrentProject()}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] font-semibold rounded-[6px] border shadow-xs cursor-pointer transition-colors ${
              dirty || activePresetId
                ? 'bg-[#FCE7ED] text-[#881337] border-[#FBCFE8] hover:bg-[#FBCFE8]/60'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Save className="w-3.5 h-3.5" />
            <span>{isSaving ? 'Saving...' : activePresetId ? 'Save as Copy' : 'Save Graph'}</span>
          </button>
        </div>
      </div>

      {/* React Flow Schematic Canvas */}
      <SchematicRouteContext.Provider value={routedResult}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onNodeClick={(_e, node) => selectNode(node.id)}
          onNodeDoubleClick={(_e, node) => {
            selectNode(node.id);
            if (!node.data.pioProgram) {
              setRightTab('properties');
            }
          }}
          onPaneClick={() => selectNode(null)}
          onDrop={onDrop}
          onDragOver={onDragOver}
          snapToGrid
          snapGrid={[16, 16]}
          fitView
          fitViewOptions={{ padding: 0.2 }}
          deleteKeyCode={['Backspace', 'Delete']}
          defaultEdgeOptions={{ type: 'orthogonal' }}
        >
          <Background
            id="minor-grid"
            variant={BackgroundVariant.Lines}
            gap={16}
            lineWidth={1}
            color="#E2E8F0"
            bgColor="#F8FAFC"
          />
          <Background
            id="major-grid"
            variant={BackgroundVariant.Lines}
            gap={80}
            lineWidth={1}
            color="#CBD5E1"
            bgColor="transparent"
          />
          {routedResult.junctions.length > 0 && (
            <ViewportPortal>
              <svg
                className="pointer-events-none overflow-visible"
                style={{ position: 'absolute', left: 0, top: 0, width: 1, height: 1, zIndex: 5 }}
              >
                {routedResult.junctions.map((j) => (
                  <circle
                    key={`${j.netKey}_${j.x}_${j.y}`}
                    cx={j.x}
                    cy={j.y}
                    r={3.2}
                    fill={SIGNAL_COLORS[j.signal as keyof typeof SIGNAL_COLORS] || '#10B981'}
                    stroke="#FFFFFF"
                    strokeWidth={0.9}
                  />
                ))}
              </svg>
            </ViewportPortal>
          )}
          <MiniMap
            position="bottom-left"
            style={{ left: 54, bottom: 12, width: 112, height: 74 }}
            nodeColor={(n) => {
              const node = n as SchematicNode;
              return HEADER_THEMES[node.data?.headerTheme || 'green']?.border || '#10B981';
            }}
            maskColor="rgba(241, 245, 249, 0.72)"
          />
        </ReactFlow>
      </SchematicRouteContext.Provider>

      {/* Floating Bottom-Left Zoom Controls */}
      <div className="absolute left-3 bottom-3 z-20 flex flex-col bg-white border border-slate-200 rounded-[6px] shadow-sm overflow-hidden">
        <button
          type="button"
          onClick={() => void zoomIn({ duration: 150 })}
          className="w-8 h-[30px] flex items-center justify-center text-slate-600 hover:bg-slate-100 border-b border-slate-200 cursor-pointer"
          title="Zoom in"
          aria-label="Zoom in"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => void zoomOut({ duration: 150 })}
          className="w-8 h-[30px] flex items-center justify-center text-slate-600 hover:bg-slate-100 border-b border-slate-200 cursor-pointer"
          title="Zoom out"
          aria-label="Zoom out"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => void fitView({ padding: 0.2, duration: 180 })}
          className="w-8 h-[30px] flex items-center justify-center text-slate-600 hover:bg-slate-100 cursor-pointer"
          title="Fit to canvas"
          aria-label="Fit to canvas"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

export function SchematicCanvas() {
  return (
    <ReactFlowProvider>
      <SchematicCanvasInner />
    </ReactFlowProvider>
  );
}
