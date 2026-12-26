import { create } from 'zustand';
import {
  addEdge,
  type Connection,
  type EdgeChangeset,
  type NodeChangeset,
} from '@xyflow/react';
import {
  getPinOrientation,
  type ArchitectureTarget,
  type BuildHistoryItem,
  type DiskFileInfo,
  type DrcDiagnostic,
  type PioProgramConfig,
  type PresetRecord,
  type ProjectGraph,
  type ProjectSummary,
  type SchematicEdge,
  type SchematicNode,
  type SchematicNodeData,
  type SignalCategory,
  type TelemetryChannelMeta,
  type TelemetrySample,
  type ToolchainStatus,
} from '../../shared/types.ts';
import { BLOCK_CATALOG, type CatalogItem } from '../../shared/catalog.ts';
import { analyzeSchematic, type ResourceUsage } from '../../shared/drc.ts';

export type WorkspaceMode = 'schematic' | 'split' | 'code' | 'pio' | 'presets';
export type RightTab = 'probe' | 'properties';
export type BottomTab = 'log' | 'serial' | 'problems';

export interface LogEntry {
  id: string;
  ts: string;
  level: 'info' | 'warn' | 'error' | 'success' | 'stdout' | 'stderr';
  source: string;
  text: string;
  progressKey?: string;
}

interface GraphSnapshot {
  nodes: SchematicNode[];
  edges: SchematicEdge[];
}

const EMPTY_GRAPH: ProjectGraph = {
  id: '',
  slug: '',
  name: '',
  description: '',
  architecture: 'rp2350-arm-s',
  sysClockMhz: 150,
  nodes: [],
  edges: [],
  updatedAt: '',
};

const EMPTY_ANALYSIS = analyzeSchematic(EMPTY_GRAPH);
const MAX_HISTORY = 30;
const DEFAULT_CAPTURE_DEPTH = 1000;

function nowTime(): string {
  return new Date().toLocaleTimeString('en-US', { hour12: false });
}

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

const UI_PREFS_KEY = 'rp2350_studio_ui_prefs_v1';

interface UiPrefs {
  pinoutPanelCollapsed: boolean;
  libraryPanelCollapsed: boolean;
  bottomPanelCollapsed: boolean;
  bottomPanelHeight: number;
  rightPanelWidth: number;
}

const DEFAULT_UI_PREFS: UiPrefs = {
  pinoutPanelCollapsed: false,
  libraryPanelCollapsed: false,
  bottomPanelCollapsed: false,
  bottomPanelHeight: 178,
  rightPanelWidth: 264,
};

function loadUiPrefs(): UiPrefs {
  if (typeof window === 'undefined') return DEFAULT_UI_PREFS;
  try {
    const raw = window.localStorage.getItem(UI_PREFS_KEY);
    if (!raw) return DEFAULT_UI_PREFS;
    const parsed = JSON.parse(raw) as Partial<UiPrefs>;
    return {
      pinoutPanelCollapsed: Boolean(parsed.pinoutPanelCollapsed),
      libraryPanelCollapsed: Boolean(parsed.libraryPanelCollapsed),
      bottomPanelCollapsed: Boolean(parsed.bottomPanelCollapsed),
      bottomPanelHeight: Math.min(480, Math.max(96, Number(parsed.bottomPanelHeight) || DEFAULT_UI_PREFS.bottomPanelHeight)),
      rightPanelWidth: Math.min(640, Math.max(240, Number(parsed.rightPanelWidth) || DEFAULT_UI_PREFS.rightPanelWidth)),
    };
  } catch {
    return DEFAULT_UI_PREFS;
  }
}

function saveUiPrefs(prefs: UiPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(UI_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore quota / storage errors
  }
}

const initialUiPrefs = loadUiPrefs();


interface StudioState {
  // Bootstrap state (no fake fallback)
  isBootstrapping: boolean;
  bootstrapError: string | null;

  // Project metadata
  projectSlug: string;
  projectName: string;
  projectDescription: string;
  architecture: ArchitectureTarget;
  sysClockMhz: number;
  enableUsbStdio: boolean;
  enableUartStdio: boolean;
  dirty: boolean;
  lastSavedAt: string | null;
  diskFiles: DiskFileInfo[];

  // Graph & undo/redo
  nodes: SchematicNode[];
  edges: SchematicEdge[];
  historyPast: GraphSnapshot[];
  historyFuture: GraphSnapshot[];
  selectedNodeId: string | null;
  activePioNodeId: string | null;

  // Derived DRC & Resources
  diagnostics: DrcDiagnostic[];
  resources: ResourceUsage;

  // Layout & UI state
  workspaceMode: WorkspaceMode;
  rightTab: RightTab;
  bottomTab: BottomTab;
  showNodePreviews: boolean;
  pinoutLocked: boolean;
  searchQuery: string;
  baudRate: number;
  autoScroll: boolean;
  activePresetId: string | null;
  settingsOpen: boolean;
  newProjectOpen: boolean;
  saveCopyOpen: boolean;
  helpOpen: boolean;
  pinoutPanelCollapsed: boolean;
  libraryPanelCollapsed: boolean;
  bottomPanelCollapsed: boolean;
  bottomPanelHeight: number;
  rightPanelWidth: number;

  // Backend data
  projectsList: ProjectSummary[];
  presetsList: PresetRecord[];
  buildHistory: BuildHistoryItem[];
  toolchain: (ToolchainStatus & { writableProjects?: boolean; sdkVersion?: string | null }) | null;
  isSaving: boolean;
  isBuilding: boolean;
  isFlashing: boolean;
  lastBuildStatus: string;
  uf2Available: boolean;

  // Logs & Real Web Serial Telemetry
  systemLogs: LogEntry[];
  serialLines: LogEntry[];
  serialConnected: boolean;
  serialPortLabel: string | null;
  telemetrySamples: TelemetrySample[];
  telemetryChannels: TelemetryChannelMeta[];
  captureDepth: number;

  // Actions
  setWorkspaceMode: (mode: WorkspaceMode) => void;
  setRightTab: (tab: RightTab) => void;
  setBottomTab: (tab: BottomTab) => void;
  setShowNodePreviews: (v: boolean) => void;
  togglePinoutLocked: () => void;
  setSearchQuery: (q: string) => void;
  setBaudRate: (b: number) => void;
  setAutoScroll: (v: boolean) => void;
  setSettingsOpen: (v: boolean) => void;
  setNewProjectOpen: (v: boolean) => void;
  setSaveCopyOpen: (v: boolean) => void;
  setHelpOpen: (v: boolean) => void;
  setPinoutPanelCollapsed: (v: boolean) => void;
  setLibraryPanelCollapsed: (v: boolean) => void;
  setBottomPanelCollapsed: (v: boolean) => void;
  setBottomPanelHeight: (h: number) => void;
  setRightPanelWidth: (w: number) => void;
  setArchitecture: (arch: ArchitectureTarget) => void;
  setSysClockMhz: (mhz: number) => void;
  setStdioFlags: (usb: boolean, uart: boolean) => void;

  // Logs & Telemetry
  addSystemLog: (level: LogEntry['level'], text: string, source?: string) => void;
  upsertSystemLog: (progressKey: string, level: LogEntry['level'], text: string, source?: string) => void;
  addSerialLine: (level: LogEntry['level'], text: string, source?: string) => void;
  clearLogs: () => void;
  clearTelemetry: () => void;
  setCaptureDepth: (depth: number) => void;
  pushTelemetrySample: (sample: TelemetrySample, channels?: TelemetryChannelMeta[]) => void;
  setSerialStatus: (connected: boolean, label?: string | null) => void;

  // Graph actions
  onNodesChange: (changes: NodeChangeset<SchematicNode>) => void;
  onEdgesChange: (changes: EdgeChangeset<SchematicEdge>) => void;
  onConnect: (connection: Connection) => void;
  selectNode: (nodeId: string | null) => void;
  openNodeInPio: (nodeId: string) => void;
  setActivePioNodeId: (nodeId: string | null) => void;
  addNodeFromCatalog: (item: CatalogItem, position?: { x: number; y: number }) => void;
  addNodeById: (catalogId: string, position?: { x: number; y: number }) => void;
  updateNodeData: (nodeId: string, patch: Partial<SchematicNodeData>) => void;
  updateNodeProperty: (nodeId: string, key: string, value: unknown) => void;
  rotatePinOrientation: (nodeId: string) => void;
  updatePioProgram: (nodeId: string, program: PioProgramConfig) => void;
  deleteNode: (nodeId: string) => void;
  deleteSelected: () => void;
  undo: () => void;
  redo: () => void;
  recomputeAnalysis: () => void;
  loadGraph: (graph: ProjectGraph, markClean?: boolean) => void;

  // API actions
  bootstrap: () => Promise<void>;
  refreshProjects: () => Promise<void>;
  fetchToolchain: () => Promise<void>;
  loadProjectBySlug: (slug: string) => Promise<void>;
  saveCurrentProject: () => Promise<boolean>;
  createNewProject: (params: {
    slug: string;
    name: string;
    description?: string;
    presetId?: string;
    architecture?: ArchitectureTarget;
    sysClockMhz?: number;
    enableUsbStdio?: boolean;
    enableUartStdio?: boolean;
    nodes?: SchematicNode[];
    edges?: SchematicEdge[];
  }) => Promise<{ ok: boolean; error?: string }>;
  savePresetAsNewProject: (slug: string, name: string) => Promise<{ ok: boolean; error?: string }>;
  resetActivePreset: () => void;
  deleteProject: (slug: string) => Promise<{ ok: boolean; error?: string }>;
  loadPresetIntoProject: (preset: PresetRecord) => Promise<void>;
  runBuild: () => Promise<void>;
  runFlash: () => Promise<void>;
}

function buildGraphFromState(
  s: Pick<
    StudioState,
    | 'projectSlug'
    | 'projectName'
    | 'projectDescription'
    | 'architecture'
    | 'sysClockMhz'
    | 'enableUsbStdio'
    | 'enableUartStdio'
    | 'nodes'
    | 'edges'
  >
): ProjectGraph {
  return {
    id: s.projectSlug,
    slug: s.projectSlug,
    name: s.projectName,
    description: s.projectDescription,
    architecture: s.architecture,
    sysClockMhz: s.sysClockMhz,
    enableUsbStdio: s.enableUsbStdio,
    enableUartStdio: s.enableUartStdio,
    nodes: s.nodes,
    edges: s.edges,
    updatedAt: new Date().toISOString(),
  };
}

function pushUndo(s: StudioState): GraphSnapshot[] {
  const snap: GraphSnapshot = {
    nodes: structuredClone(s.nodes),
    edges: structuredClone(s.edges),
  };
  return [...s.historyPast.slice(-(MAX_HISTORY - 1)), snap];
}

export const useStudioStore = create<StudioState>((set, get) => ({
  isBootstrapping: true,
  bootstrapError: null,

  projectSlug: '',
  projectName: '',
  projectDescription: '',
  architecture: 'rp2350-arm-s',
  sysClockMhz: 150,
  enableUsbStdio: true,
  enableUartStdio: false,
  dirty: false,
  lastSavedAt: null,
  diskFiles: [],

  nodes: [],
  edges: [],
  historyPast: [],
  historyFuture: [],
  selectedNodeId: null,
  activePioNodeId: null,

  diagnostics: EMPTY_ANALYSIS.diagnostics,
  resources: EMPTY_ANALYSIS.resources,

  workspaceMode: 'schematic',
  rightTab: 'probe',
  bottomTab: 'log',
  showNodePreviews: true,
  pinoutLocked: false,
  searchQuery: '',
  baudRate: 115200,
  autoScroll: true,
  activePresetId: null,
  settingsOpen: false,
  newProjectOpen: false,
  saveCopyOpen: false,
  helpOpen: false,
  pinoutPanelCollapsed: initialUiPrefs.pinoutPanelCollapsed,
  libraryPanelCollapsed: initialUiPrefs.libraryPanelCollapsed,
  bottomPanelCollapsed: initialUiPrefs.bottomPanelCollapsed,
  bottomPanelHeight: initialUiPrefs.bottomPanelHeight,
  rightPanelWidth: initialUiPrefs.rightPanelWidth,

  projectsList: [],
  presetsList: [],
  buildHistory: [],
  toolchain: null,
  isSaving: false,
  isBuilding: false,
  isFlashing: false,
  lastBuildStatus: 'never',
  uf2Available: false,

  systemLogs: [],
  serialLines: [],
  serialConnected: false,
  serialPortLabel: null,
  telemetrySamples: [],
  telemetryChannels: [],
  captureDepth: DEFAULT_CAPTURE_DEPTH,

  setWorkspaceMode: (mode) => set({ workspaceMode: mode }),
  setRightTab: (tab) => set({ rightTab: tab }),
  setBottomTab: (tab) => set({ bottomTab: tab }),
  setShowNodePreviews: (v) => set({ showNodePreviews: v }),
  togglePinoutLocked: () => {
    const next = !get().pinoutLocked;
    set({ pinoutLocked: next });
    get().addSystemLog('info', next ? 'Pinout assignments locked.' : 'Pinout assignments unlocked.', 'pinout');
  },
  setSearchQuery: (q) => set({ searchQuery: q }),
  setBaudRate: (b) => set({ baudRate: b }),
  setAutoScroll: (v) => set({ autoScroll: v }),
  setSettingsOpen: (v) => set({ settingsOpen: v }),
  setNewProjectOpen: (v) => set({ newProjectOpen: v }),
  setSaveCopyOpen: (v) => set({ saveCopyOpen: v }),
  setHelpOpen: (v) => set({ helpOpen: v }),
  setPinoutPanelCollapsed: (v) => {
    set({ pinoutPanelCollapsed: v });
    const s = get();
    saveUiPrefs({
      pinoutPanelCollapsed: v,
      libraryPanelCollapsed: s.libraryPanelCollapsed,
      bottomPanelCollapsed: s.bottomPanelCollapsed,
      bottomPanelHeight: s.bottomPanelHeight,
      rightPanelWidth: s.rightPanelWidth,
    });
  },
  setLibraryPanelCollapsed: (v) => {
    set({ libraryPanelCollapsed: v });
    const s = get();
    saveUiPrefs({
      pinoutPanelCollapsed: s.pinoutPanelCollapsed,
      libraryPanelCollapsed: v,
      bottomPanelCollapsed: s.bottomPanelCollapsed,
      bottomPanelHeight: s.bottomPanelHeight,
      rightPanelWidth: s.rightPanelWidth,
    });
  },
  setBottomPanelCollapsed: (v) => {
    set({ bottomPanelCollapsed: v });
    const s = get();
    saveUiPrefs({
      pinoutPanelCollapsed: s.pinoutPanelCollapsed,
      libraryPanelCollapsed: s.libraryPanelCollapsed,
      bottomPanelCollapsed: v,
      bottomPanelHeight: s.bottomPanelHeight,
      rightPanelWidth: s.rightPanelWidth,
    });
  },
  setBottomPanelHeight: (h) => {
    const clamped = Math.min(480, Math.max(96, Math.round(h)));
    set({ bottomPanelHeight: clamped });
    const s = get();
    saveUiPrefs({
      pinoutPanelCollapsed: s.pinoutPanelCollapsed,
      libraryPanelCollapsed: s.libraryPanelCollapsed,
      bottomPanelCollapsed: s.bottomPanelCollapsed,
      bottomPanelHeight: clamped,
      rightPanelWidth: s.rightPanelWidth,
    });
  },
  setRightPanelWidth: (w) => {
    const clamped = Math.min(640, Math.max(240, Math.round(w)));
    set({ rightPanelWidth: clamped });
    const s = get();
    saveUiPrefs({
      pinoutPanelCollapsed: s.pinoutPanelCollapsed,
      libraryPanelCollapsed: s.libraryPanelCollapsed,
      bottomPanelCollapsed: s.bottomPanelCollapsed,
      bottomPanelHeight: s.bottomPanelHeight,
      rightPanelWidth: clamped,
    });
  },

  setArchitecture: (arch) => {
    set({ architecture: arch, dirty: true });
    get().addSystemLog('info', `Target core switched to ${arch === 'rp2350-riscv' ? 'RISC-V Hazard3' : 'ARM Cortex-M33'} (${arch}).`, 'board');
  },

  setSysClockMhz: (mhz) => {
    set({ sysClockMhz: Math.min(250, Math.max(12, Math.round(mhz))), dirty: true });
  },

  setStdioFlags: (usb, uart) => {
    set({ enableUsbStdio: usb, enableUartStdio: uart, dirty: true });
    get().addSystemLog('info', `Stdio transport updated: USB=${usb ? 'ON' : 'OFF'}, UART=${uart ? 'ON' : 'OFF'}.`, 'config');
  },

  addSystemLog: (level, text, source = 'studio') =>
    set((s) => ({
      systemLogs: [...s.systemLogs.slice(-1000), { id: makeId('log'), ts: nowTime(), level, source, text }],
    })),

  upsertSystemLog: (progressKey, level, text, source = 'studio') =>
    set((s) => {
      const idx = s.systemLogs.findIndex((entry) => entry.progressKey === progressKey);
      if (idx >= 0) {
        const next = s.systemLogs.slice();
        next[idx] = { ...next[idx], ts: nowTime(), level, source, text };
        return { systemLogs: next };
      }
      return {
        systemLogs: [...s.systemLogs.slice(-1000), { id: makeId('log'), ts: nowTime(), level, source, text, progressKey }],
      };
    }),

  addSerialLine: (level, text, source = 'serial') =>
    set((s) => ({
      serialLines: [...s.serialLines.slice(-400), { id: makeId('ser'), ts: nowTime(), level, source, text }],
    })),

  clearLogs: () => {
    if (get().bottomTab === 'serial') set({ serialLines: [] });
    else set({ systemLogs: [] });
  },

  clearTelemetry: () => set({ telemetrySamples: [], telemetryChannels: [] }),

  setCaptureDepth: (depth) =>
    set((s) => {
      const clamped = Math.min(5000, Math.max(100, Math.round(depth)));
      return {
        captureDepth: clamped,
        telemetrySamples: s.telemetrySamples.slice(-clamped),
      };
    }),

  pushTelemetrySample: (sample, incomingChannels) =>
    set((s) => {
      const nextChannels = s.telemetryChannels.slice();
      const idxByKey = new Map(nextChannels.map((c, i) => [c.key, i]));
      const incomingMap = new Map((incomingChannels || []).map((c) => [c.key, c]));
      for (const [key, val] of Object.entries(sample.values)) {
        const meta = incomingMap.get(key);
        const mustBeAnalog = !Number.isInteger(val) || val < 0 || val > 1;
        const existingIdx = idxByKey.get(key);
        if (existingIdx === undefined) {
          idxByKey.set(key, nextChannels.length);
          nextChannels.push(
            meta
              ? { ...meta, kind: mustBeAnalog ? 'analog' : meta.kind }
              : { key, label: key, kind: mustBeAnalog ? 'analog' : 'digital', unit: mustBeAnalog ? 'raw' : undefined },
          );
        } else if (mustBeAnalog && nextChannels[existingIdx].kind !== 'analog') {
          nextChannels[existingIdx] = { ...nextChannels[existingIdx], kind: 'analog', unit: 'raw' };
        }
      }
      return {
        telemetrySamples: [...s.telemetrySamples.slice(-(s.captureDepth - 1)), sample],
        telemetryChannels: nextChannels,
      };
    }),

  setSerialStatus: (connected, label = null) => set({ serialConnected: connected, serialPortLabel: label }),

  onNodesChange: (changes) => {
    set((s) => {
      const nextNodes = changes.applyTo(s.nodes) as SchematicNode[];
      const structural = nextNodes.length !== s.nodes.length;
      const analysis = analyzeSchematic(buildGraphFromState({ ...s, nodes: nextNodes }));
      return {
        nodes: nextNodes,
        dirty: structural ? true : s.dirty,
        diagnostics: analysis.diagnostics,
        resources: analysis.resources,
      };
    });
  },

  onEdgesChange: (changes) => {
    set((s) => {
      const nextEdges = changes.applyTo(s.edges) as SchematicEdge[];
      const analysis = analyzeSchematic(buildGraphFromState({ ...s, edges: nextEdges }));
      return {
        edges: nextEdges,
        dirty: true,
        diagnostics: analysis.diagnostics,
        resources: analysis.resources,
      };
    });
  },

  onConnect: (connection) => {
    const s = get();
    if (!connection.source || !connection.target) return;
    const isUartEchoLoop =
      connection.source === connection.target &&
      connection.sourceHandle === 'data_out' &&
      connection.targetHandle === 'data_in';
    if (connection.source === connection.target && !isUartEchoLoop) {
      s.addSystemLog('warn', `Ignored self-loop connection on ${connection.source}.`, 'drc');
      return;
    }
    const exists = s.edges.some(
      (e) =>
        e.source === connection.source &&
        e.sourceHandle === (connection.sourceHandle || 'out') &&
        e.target === connection.target &&
        e.targetHandle === (connection.targetHandle || 'in')
    );
    if (exists) {
      s.addSystemLog('warn', 'Connection already exists between those pins.', 'drc');
      return;
    }

    const sourceNode = s.nodes.find((n) => n.id === connection.source);
    const sourcePort = sourceNode?.data.outputs.find((p) => p.id === connection.sourceHandle);
    const targetNode = s.nodes.find((n) => n.id === connection.target);
    const targetPort = targetNode?.data.inputs.find((p) => p.id === connection.targetHandle);

    const srcGp = sourceNode?.data.properties.gpio;
    const isAdcCapablePinToAnalog = Boolean(
      sourceNode?.data.shape === 'pin' &&
        targetPort?.signal === 'analog' &&
        typeof srcGp === 'number' &&
        srcGp >= 26 &&
        srcGp <= 29,
    );

    if (sourcePort && targetPort && sourcePort.signal !== targetPort.signal && !isAdcCapablePinToAnalog) {
      s.addSystemLog(
        'warn',
        `Cross-domain wire: ${sourcePort.signal} (${sourceNode?.data.instanceName}.${sourcePort.label}) -> ${targetPort.signal} (${targetNode?.data.instanceName}.${targetPort.label}).`,
        'drc'
      );
    }

    const signal: SignalCategory = isAdcCapablePinToAnalog ? 'analog' : sourcePort?.signal || 'digital';
    const newEdge: SchematicEdge = {
      id: makeId('edge'),
      source: connection.source,
      sourceHandle: connection.sourceHandle || 'out',
      target: connection.target,
      targetHandle: connection.targetHandle || 'in',
      type: 'orthogonal',
      data: { signal },
    };
    const nextEdges = addEdge(newEdge, s.edges) as SchematicEdge[];
    const analysis = analyzeSchematic(buildGraphFromState({ ...s, edges: nextEdges }));
    set({
      historyPast: pushUndo(s),
      historyFuture: [],
      edges: nextEdges,
      dirty: true,
      diagnostics: analysis.diagnostics,
      resources: analysis.resources,
    });
    s.addSystemLog('info', `Wired ${sourceNode?.data.instanceName || connection.source} -> ${targetNode?.data.instanceName || connection.target} (${signal})`, 'canvas');
  },

  selectNode: (nodeId) => {
    const s = get();
    const node = s.nodes.find((n) => n.id === nodeId);
    set({
      selectedNodeId: nodeId,
      activePioNodeId: node?.data.pioProgram ? node.id : s.activePioNodeId,
    });
  },

  openNodeInPio: (nodeId) => {
    set({ selectedNodeId: nodeId, activePioNodeId: nodeId, workspaceMode: 'pio' });
  },

  setActivePioNodeId: (nodeId) => set({ activePioNodeId: nodeId }),

  addNodeFromCatalog: (item, position) => {
    const s = get();
    const count = s.nodes.filter((n) => n.data.catalogId === item.id).length + 1;
    const id = makeId(item.id);
    const clonedData = structuredClone(item.template);
    const baseName = clonedData.instanceName.replace(/_\d+$/, '').replace(/_X$/, '');
    if (clonedData.shape !== 'pin') {
      clonedData.instanceName = `${baseName}_${count}`;
      if (clonedData.pioProgram) {
        clonedData.pioProgram.programName = `${clonedData.pioProgram.programName}_${count}`.toLowerCase();
      }
    } else {
      const usedGp = new Set(s.nodes.map((n) => n.data.properties.gpio).filter((g): g is number => typeof g === 'number'));
      const freeGp = [20, 21, 22, 6, 7, 8, 9, 10, 11, 17, 18, 19, 28, 27, 26].find((gp) => !usedGp.has(gp)) ?? 20;
      clonedData.properties.gpio = freeGp;
      clonedData.properties.pin = `GP${freeGp}`;
      clonedData.instanceName = `Pin_IO${count} [GP${freeGp}]`;
      clonedData.subtitle = `GPIO${freeGp}`;
    }

    const pos = position || {
      x: 160 + (s.nodes.length % 5) * 48,
      y: 120 + (s.nodes.length % 4) * 48,
    };

    const newNode: SchematicNode = { id, type: 'psocNode', position: pos, data: clonedData };
    const nextNodes = [...s.nodes, newNode];
    const analysis = analyzeSchematic(buildGraphFromState({ ...s, nodes: nextNodes }));
    set({
      historyPast: pushUndo(s),
      historyFuture: [],
      nodes: nextNodes,
      selectedNodeId: id,
      rightTab: 'properties',
      activePioNodeId: clonedData.pioProgram ? id : s.activePioNodeId,
      dirty: true,
      diagnostics: analysis.diagnostics,
      resources: analysis.resources,
    });
    s.addSystemLog('info', `Placed ${clonedData.instanceName} (${item.category})`, 'canvas');
  },

  addNodeById: (catalogId, position) => {
    const item = BLOCK_CATALOG.find((c) => c.id === catalogId);
    if (!item) {
      get().addSystemLog('error', `Unknown catalog component "${catalogId}".`, 'canvas');
      return;
    }
    get().addNodeFromCatalog(item, position);
  },

  updateNodeData: (nodeId, patch) => {
    set((s) => {
      const nextNodes = s.nodes.map((n) => (n.id === nodeId ? { ...n, data: { ...n.data, ...patch } } : n));
      const analysis = analyzeSchematic(buildGraphFromState({ ...s, nodes: nextNodes }));
      return {
        historyPast: pushUndo(s),
        historyFuture: [],
        nodes: nextNodes,
        dirty: true,
        diagnostics: analysis.diagnostics,
        resources: analysis.resources,
      };
    });
  },

  updateNodeProperty: (nodeId, key, value) => {
    const cur = get();
    if (key === 'gpio' && cur.pinoutLocked) {
      cur.addSystemLog('warn', 'Pinout is locked. Unlock it in the Device Preview panel to reassign GPIOs.', 'pinout');
      return;
    }
    set((s) => {
      const nextNodes = s.nodes.map((n) => {
        if (n.id !== nodeId) return n;
        const nextProps = { ...n.data.properties, [key]: value };
        let nextName = n.data.instanceName;
        if (key === 'gpio' && typeof value === 'number') {
          nextProps.pin = `GP${value}`;
          if (n.data.shape === 'pin') {
            nextName = nextName.includes('[GP')
              ? nextName.replace(/\[GP\d+\]/, `[GP${value}]`)
              : `${nextName} [GP${value}]`;
          }
        }
        let nextInputs = n.data.inputs;
        let nextOutputs = n.data.outputs;
        if ((key === 'direction' || key === 'pinOrientation') && n.data.shape === 'pin') {
          const sig = n.data.inputs[0]?.signal || n.data.outputs[0]?.signal || 'digital';
          const curDir = (key === 'direction' ? value : n.data.properties.direction || 'OUT') as
            | 'IN'
            | 'OUT'
            | 'BIDIR';
          const curOrientation =
            key === 'pinOrientation' && (value === 'RIGHT' || value === 'LEFT')
              ? value
              : getPinOrientation(n.data);
          const portSide = curOrientation === 'RIGHT' ? 'left' : 'right';
          nextProps.pinOrientation = curOrientation;
          if (curDir === 'OUT') {
            nextInputs = [{ id: 'in', label: '', side: portSide, signal: sig }];
            nextOutputs = [];
          } else if (curDir === 'IN') {
            nextInputs = [];
            nextOutputs = [{ id: 'out', label: '', side: portSide, signal: sig }];
          } else if (curDir === 'BIDIR') {
            nextInputs = [{ id: 'in', label: '', side: portSide, signal: sig }];
            nextOutputs = [{ id: 'out', label: '', side: portSide, signal: sig }];
          }
        }
        return {
          ...n,
          data: {
            ...n.data,
            instanceName: nextName,
            inputs: nextInputs,
            outputs: nextOutputs,
            properties: nextProps,
            pioProgram:
              n.data.pioProgram && (key === 'pioBlock' || key === 'stateMachine' || key === 'clockDiv' || key === 'fifoJoin')
                ? { ...n.data.pioProgram, [key]: value }
                : n.data.pioProgram,
          },
        };
      });
      const analysis = analyzeSchematic(buildGraphFromState({ ...s, nodes: nextNodes }));
      return {
        historyPast: pushUndo(s),
        historyFuture: [],
        nodes: nextNodes,
        dirty: true,
        diagnostics: analysis.diagnostics,
        resources: analysis.resources,
      };
    });
  },

  rotatePinOrientation: (nodeId) => {
    const target = get().nodes.find((n) => n.id === nodeId);
    if (!target || target.data.shape !== 'pin') return;
    const nextOrientation = getPinOrientation(target.data) === 'RIGHT' ? 'LEFT' : 'RIGHT';
    get().updateNodeProperty(nodeId, 'pinOrientation', nextOrientation);
  },

  updatePioProgram: (nodeId, program) => {
    set((s) => {
      const nextNodes = s.nodes.map((n) =>
        n.id === nodeId
          ? {
              ...n,
              data: {
                ...n.data,
                pioProgram: program,
                properties: {
                  ...n.data.properties,
                  pioBlock: program.pioBlock,
                  stateMachine: program.stateMachine,
                  clockDiv: program.clockDiv,
                  fifoJoin: program.fifoJoin,
                },
              },
            }
          : n
      );
      const analysis = analyzeSchematic(buildGraphFromState({ ...s, nodes: nextNodes }));
      return {
        nodes: nextNodes,
        dirty: true,
        diagnostics: analysis.diagnostics,
        resources: analysis.resources,
      };
    });
  },

  deleteNode: (nodeId) => {
    const target = get().nodes.find((n) => n.id === nodeId);
    if (!target) return;
    set((s) => {
      const nextNodes = s.nodes.filter((n) => n.id !== nodeId);
      const nextEdges = s.edges.filter((e) => e.source !== nodeId && e.target !== nodeId);
      const analysis = analyzeSchematic(buildGraphFromState({ ...s, nodes: nextNodes, edges: nextEdges }));
      return {
        historyPast: pushUndo(s),
        historyFuture: [],
        nodes: nextNodes,
        edges: nextEdges,
        selectedNodeId: s.selectedNodeId === nodeId ? null : s.selectedNodeId,
        activePioNodeId:
          s.activePioNodeId === nodeId ? nextNodes.find((n) => n.data.pioProgram)?.id || null : s.activePioNodeId,
        dirty: true,
        diagnostics: analysis.diagnostics,
        resources: analysis.resources,
      };
    });
    get().addSystemLog('info', `Removed ${target.data.instanceName}`, 'canvas');
  },

  deleteSelected: () => {
    const id = get().selectedNodeId;
    if (id) get().deleteNode(id);
  },

  undo: () => {
    if (get().historyPast.length === 0) return;
    set((s) => {
      if (s.historyPast.length === 0) return s;
      const prev = s.historyPast[s.historyPast.length - 1];
      const nextPast = s.historyPast.slice(0, -1);
      const curSnap: GraphSnapshot = { nodes: structuredClone(s.nodes), edges: structuredClone(s.edges) };
      const analysis = analyzeSchematic(buildGraphFromState({ ...s, nodes: prev.nodes, edges: prev.edges }));
      return {
        nodes: prev.nodes,
        edges: prev.edges,
        historyPast: nextPast,
        historyFuture: [curSnap, ...s.historyFuture.slice(0, MAX_HISTORY - 1)],
        dirty: true,
        diagnostics: analysis.diagnostics,
        resources: analysis.resources,
      };
    });
    get().addSystemLog('info', 'Undo schematic change.', 'edit');
  },

  redo: () => {
    if (get().historyFuture.length === 0) return;
    set((s) => {
      if (s.historyFuture.length === 0) return s;
      const [next, ...rest] = s.historyFuture;
      const curSnap: GraphSnapshot = { nodes: structuredClone(s.nodes), edges: structuredClone(s.edges) };
      const analysis = analyzeSchematic(buildGraphFromState({ ...s, nodes: next.nodes, edges: next.edges }));
      return {
        nodes: next.nodes,
        edges: next.edges,
        historyPast: [...s.historyPast.slice(-(MAX_HISTORY - 1)), curSnap],
        historyFuture: rest,
        dirty: true,
        diagnostics: analysis.diagnostics,
        resources: analysis.resources,
      };
    });
    get().addSystemLog('info', 'Redo schematic change.', 'edit');
  },

  recomputeAnalysis: () => {
    const s = get();
    const analysis = analyzeSchematic(buildGraphFromState(s));
    set({ diagnostics: analysis.diagnostics, resources: analysis.resources });
    s.addSystemLog(
      analysis.diagnostics.some((d) => d.severity === 'error') ? 'warn' : 'success',
      `DRC check complete: ${analysis.diagnostics.filter((d) => d.severity === 'error').length} error(s), ${analysis.diagnostics.filter((d) => d.severity === 'warning').length} warning(s).`,
      'drc'
    );
  },

  loadGraph: (graph, markClean = true) => {
    const analysis = analyzeSchematic(graph);
    const firstPio = graph.nodes.find((n) => n.data.pioProgram)?.id || null;
    set({
      projectSlug: graph.slug,
      projectName: graph.name,
      projectDescription: graph.description,
      architecture: graph.architecture,
      sysClockMhz: graph.sysClockMhz,
      enableUsbStdio: graph.enableUsbStdio ?? true,
      enableUartStdio: graph.enableUartStdio ?? false,
      nodes: graph.nodes,
      edges: graph.edges,
      historyPast: [],
      historyFuture: [],
      selectedNodeId: firstPio || graph.nodes[0]?.id || null,
      activePioNodeId: firstPio,
      activePresetId: null,
      dirty: !markClean,
      lastSavedAt: graph.updatedAt,
      diagnostics: analysis.diagnostics,
      resources: analysis.resources,
    });
  },

  bootstrap: async () => {
    set({ isBootstrapping: true, bootstrapError: null });
    try {
      const [projRes, presetRes, tcRes] = await Promise.all([
        fetch('/api/projects'),
        fetch('/api/presets'),
        fetch('/api/system/toolchain'),
      ]);

      if (!projRes.ok) {
        const body = await projRes.json().catch(() => ({}));
        throw new Error(body.error || `GET /api/projects failed (${projRes.status})`);
      }
      if (!presetRes.ok) {
        const body = await presetRes.json().catch(() => ({}));
        throw new Error(body.error || `GET /api/presets failed (${presetRes.status})`);
      }

      const projData = (await projRes.json()) as { projects: ProjectSummary[] };
      const presetData = (await presetRes.json()) as { presets: PresetRecord[] };
      const tcData = tcRes.ok ? ((await tcRes.json()) as ToolchainStatus) : null;

      set({
        projectsList: projData.projects || [],
        presetsList: presetData.presets || [],
        toolchain: tcData,
      });

      const firstSlug = projData.projects[0]?.slug;
      if (!firstSlug) {
        throw new Error('No projects found in SQLite database registry.');
      }

      await get().loadProjectBySlug(firstSlug);
      set({ isBootstrapping: false, bootstrapError: null });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to connect to RP2350 Creator Studio backend.';
      set({ isBootstrapping: false, bootstrapError: msg });
      get().addSystemLog('error', `Startup error: ${msg}`, 'boot');
    }
  },

  refreshProjects: async () => {
    const res = await fetch('/api/projects');
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || `Failed to list projects (${res.status})`);
    }
    const data = (await res.json()) as { projects: ProjectSummary[] };
    set({ projectsList: data.projects || [] });
  },

  fetchToolchain: async () => {
    try {
      const res = await fetch('/api/system/toolchain');
      if (!res.ok) {
        throw new Error(`Toolchain check returned HTTP ${res.status}`);
      }
      const data = (await res.json()) as ToolchainStatus;
      set({ toolchain: data });
      get().addSystemLog(
        data.canRealBuild ? 'success' : 'warn',
        data.canRealBuild
          ? 'Pico SDK 2.x native toolchain ready.'
          : 'Toolchain incomplete on host; project export ZIP and PIO validation remain active.',
        'toolchain'
      );
    } catch (err) {
      get().addSystemLog('error', err instanceof Error ? err.message : 'Failed to query toolchain.', 'toolchain');
    }
  },

  loadProjectBySlug: async (slug) => {
    const res = await fetch(`/api/projects/${encodeURIComponent(slug)}`);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      const msg = body.error || `Could not open project "${slug}" (HTTP ${res.status}).`;
      get().addSystemLog('error', msg, 'fs');
      throw new Error(msg);
    }
    const data = (await res.json()) as {
      graph: ProjectGraph;
      project: ProjectSummary | null;
      diskFiles?: DiskFileInfo[];
      hasUf2?: boolean;
    };
    get().loadGraph(data.graph, true);
    set({
      lastBuildStatus: data.project?.lastBuildStatus || 'never',
      uf2Available: Boolean(data.hasUf2),
      diskFiles: data.diskFiles || [],
    });
    get().addSystemLog(
      'info',
      `Loaded ./projects/${slug}/ (${data.graph.nodes.length} blocks, ${data.graph.edges.length} nets, ${(data.diskFiles || []).length} files on disk)`,
      'fs'
    );

    const histRes = await fetch(`/api/projects/${encodeURIComponent(slug)}/builds`);
    if (histRes.ok) {
      const histData = (await histRes.json()) as { builds: BuildHistoryItem[] };
      set({ buildHistory: histData.builds || [] });
    }
  },

  saveCurrentProject: async () => {
    const s = get();
    if (!s.projectSlug) return false;
    if (s.activePresetId) {
      set({ saveCopyOpen: true });
      s.addSystemLog('info', 'Built-in presets are static. Save as a new project copy to persist your edits.', 'presets');
      return false;
    }
    set({ isSaving: true });
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(s.projectSlug)}/save`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: s.projectName,
          description: s.projectDescription,
          architecture: s.architecture,
          sysClockMhz: s.sysClockMhz,
          enableUsbStdio: s.enableUsbStdio,
          enableUartStdio: s.enableUartStdio,
          nodes: s.nodes,
          edges: s.edges,
        }),
      });
      const data = (await res.json()) as {
        saved?: boolean;
        filesWritten?: string[];
        diskFiles?: DiskFileInfo[];
        updatedAt?: string;
        error?: string;
      };
      if (!res.ok || !data.saved) {
        s.addSystemLog('error', `Save failed: ${data.error || `HTTP ${res.status}`}`, 'fs');
        return false;
      }
      set({
        dirty: false,
        lastSavedAt: data.updatedAt || new Date().toISOString(),
        diskFiles: data.diskFiles || s.diskFiles,
      });
      s.addSystemLog('success', `Persisted ./projects/${s.projectSlug}/ (${(data.filesWritten || []).join(', ')})`, 'fs');
      await get().refreshProjects();
      return true;
    } catch (err) {
      s.addSystemLog('error', `Save failed: ${err instanceof Error ? err.message : 'Network error'}`, 'fs');
      return false;
    } finally {
      set({ isSaving: false });
    }
  },

  createNewProject: async (params) => {
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const data = (await res.json()) as { graph?: ProjectGraph; error?: string };
      if (!res.ok || !data.graph) {
        const msg = data.error || `Create project failed (HTTP ${res.status})`;
        get().addSystemLog('error', msg, 'projects');
        return { ok: false, error: msg };
      }
      await get().refreshProjects();
      await get().loadProjectBySlug(data.graph.slug);
      get().addSystemLog('success', `Created ./projects/${data.graph.slug}/`, 'projects');
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Network error creating project';
      get().addSystemLog('error', msg, 'projects');
      return { ok: false, error: msg };
    }
  },

  deleteProject: async (slug) => {
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(slug)}`, { method: 'DELETE' });
      const data = (await res.json()) as { deleted?: boolean; error?: string };
      if (!res.ok || !data.deleted) {
        const msg = data.error || `Delete failed (HTTP ${res.status})`;
        get().addSystemLog('error', msg, 'projects');
        return { ok: false, error: msg };
      }
      await get().refreshProjects();
      const remaining = get().projectsList;
      if (get().projectSlug === slug && remaining[0]) {
        await get().loadProjectBySlug(remaining[0].slug);
      }
      get().addSystemLog('info', `Deleted project ./projects/${slug}/`, 'projects');
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Network error deleting project';
      get().addSystemLog('error', msg, 'projects');
      return { ok: false, error: msg };
    }
  },

  savePresetAsNewProject: async (slug, name) => {
    const s = get();
    const result = await get().createNewProject({
      slug,
      name,
      description: s.projectDescription,
      architecture: s.architecture,
      presetId: s.activePresetId || undefined,
      sysClockMhz: s.sysClockMhz,
      enableUsbStdio: s.enableUsbStdio,
      enableUartStdio: s.enableUartStdio,
      nodes: structuredClone(s.nodes),
      edges: structuredClone(s.edges),
    });
    if (result.ok) {
      set({ saveCopyOpen: false, activePresetId: null, workspaceMode: 'schematic' });
    }
    return result;
  },

  resetActivePreset: () => {
    const s = get();
    if (!s.activePresetId) return;
    const preset = s.presetsList.find((p) => p.id === s.activePresetId);
    if (!preset) return;
    const cloned = structuredClone(preset.graph);
    const analysis = analyzeSchematic(cloned);
    const firstPio = cloned.nodes.find((n) => n.data.pioProgram)?.id || null;
    set({
      historyPast: pushUndo(s),
      historyFuture: [],
      projectSlug: cloned.slug,
      projectName: cloned.name,
      projectDescription: cloned.description,
      architecture: cloned.architecture,
      sysClockMhz: cloned.sysClockMhz,
      enableUsbStdio: cloned.enableUsbStdio ?? true,
      enableUartStdio: cloned.enableUartStdio ?? false,
      nodes: cloned.nodes,
      edges: cloned.edges,
      selectedNodeId: firstPio || cloned.nodes[0]?.id || null,
      activePioNodeId: firstPio,
      dirty: false,
      diagnostics: analysis.diagnostics,
      resources: analysis.resources,
    });
    s.addSystemLog('info', `Reloaded static preset "${preset.name}".`, 'presets');
  },

  loadPresetIntoProject: async (preset) => {
    const s = get();
    // Always open built-in presets as a clean static template draft so neither
    // the preset nor any existing saved project copy is ever overwritten.
    const cloned = structuredClone(preset.graph);
    const analysis = analyzeSchematic(cloned);
    const firstPio = cloned.nodes.find((n) => n.data.pioProgram)?.id || null;
    set({
      historyPast: pushUndo(s),
      historyFuture: [],
      projectSlug: cloned.slug,
      projectName: cloned.name,
      projectDescription: cloned.description,
      architecture: cloned.architecture,
      sysClockMhz: cloned.sysClockMhz,
      enableUsbStdio: cloned.enableUsbStdio ?? true,
      enableUartStdio: cloned.enableUartStdio ?? false,
      nodes: cloned.nodes,
      edges: cloned.edges,
      selectedNodeId: firstPio || cloned.nodes[0]?.id || null,
      activePioNodeId: firstPio,
      activePresetId: preset.id,
      dirty: false,
      lastBuildStatus: 'never',
      uf2Available: false,
      diskFiles: [],
      buildHistory: [],
      diagnostics: analysis.diagnostics,
      resources: analysis.resources,
      workspaceMode: 'schematic',
    });
    s.addSystemLog('info', `Opened static preset "${preset.name}". Saving creates a new project copy under ./projects/.`, 'presets');
  },

  runBuild: async () => {
    const s = get();
    if (s.isBuilding || !s.projectSlug) return;
    if (s.activePresetId) {
      set({ saveCopyOpen: true });
      s.addSystemLog('info', 'Save this static preset as a new project copy before building.', 'presets');
      return;
    }
    set({ isBuilding: true, bottomTab: 'log' });
    const saved = await get().saveCurrentProject();
    if (!saved) {
      set({ isBuilding: false });
      return;
    }

    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(s.projectSlug)}/build`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ architecture: s.architecture }),
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        get().addSystemLog('error', errBody.error || `Build failed to start (HTTP ${res.status}).`, 'build');
        set({ isBuilding: false });
        return;
      }
      if (!res.body) {
        get().addSystemLog('error', 'Server did not return SSE build stream.', 'build');
        set({ isBuilding: false });
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let sawDone = false;

      const processEvent = (rawEvt: string) => {
        const line = rawEvt.split(/\r?\n/).find((l) => l.startsWith('data: '));
        if (!line) return;
        try {
          const payload = JSON.parse(line.slice(6)) as {
            type: string;
            message: string;
            status?: string;
            uf2Available?: boolean;
          };
          if (payload.type === 'done') {
            sawDone = true;
            const lvl = payload.status === 'success' ? 'success' : 'error';
            get().addSystemLog(lvl, payload.message, 'build');
            set({
              lastBuildStatus: payload.status || 'unknown',
              uf2Available: Boolean(payload.uf2Available),
            });
          } else if (payload.type === 'warn' || payload.type === 'stderr') {
            get().addSystemLog('warn', payload.message, 'build');
          } else if (payload.type === 'error') {
            get().addSystemLog('error', payload.message, 'build');
          } else {
            get().addSystemLog('info', payload.message, 'build');
          }
        } catch (parseErr) {
          get().addSystemLog('warn', `Malformed build event: ${String(parseErr)}`, 'build');
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split(/\r?\n\r?\n/);
        buffer = events.pop() || '';
        for (const rawEvt of events) {
          processEvent(rawEvt);
        }
      }

      buffer += decoder.decode();
      if (buffer.trim()) {
        for (const rawEvt of buffer.split(/\r?\n\r?\n/)) {
          if (rawEvt.trim()) processEvent(rawEvt);
        }
      }

      if (!sawDone) {
        get().addSystemLog('error', 'Build stream ended unexpectedly before completion event.', 'build');
      }

      await get().refreshProjects();
      const histRes = await fetch(`/api/projects/${encodeURIComponent(s.projectSlug)}/builds`);
      if (histRes.ok) {
        const histData = (await histRes.json()) as { builds: BuildHistoryItem[] };
        set({ buildHistory: histData.builds || [] });
      }
    } catch (err) {
      get().addSystemLog('error', `Build stream error: ${err instanceof Error ? err.message : 'Unknown error'}`, 'build');
    } finally {
      set({ isBuilding: false });
    }
  },

  runFlash: async () => {
    const s = get();
    if (!s.projectSlug || s.isFlashing) return;
    if (s.activePresetId) {
      set({ saveCopyOpen: true });
      s.addSystemLog('info', 'Save this static preset as a new project copy before building & flashing.', 'presets');
      return;
    }
    set({ isFlashing: true, bottomTab: 'log', bottomPanelCollapsed: false });
    // Clear previous progressKey marker so a fresh flash starts its own progress line
    set((state) => ({
      systemLogs: state.systemLogs.map((entry) =>
        entry.progressKey === 'picotool-progress' ? { ...entry, progressKey: undefined } : entry
      ),
    }));
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(s.projectSlug)}/flash`, {
        method: 'POST',
      });

      const contentType = res.headers.get('content-type') || '';
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        get().addSystemLog('error', errBody.error || `Flash failed (HTTP ${res.status}).`, 'flash');
        return;
      }

      if (contentType.includes('text/event-stream') && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        const handleEvent = (rawEvt: string) => {
          const line = rawEvt.split(/\r?\n/).find((l) => l.startsWith('data: '));
          if (!line) return;
          try {
            const evt = JSON.parse(line.slice(6)) as {
              type: string;
              level?: LogEntry['level'];
              message?: string;
              progressKey?: string;
              ok?: boolean;
              error?: string;
            };
            if (evt.type === 'log' && evt.message) {
              const lvl = evt.level || 'info';
              if (evt.progressKey) {
                get().upsertSystemLog(evt.progressKey, lvl, evt.message, 'flash');
              } else {
                get().addSystemLog(lvl, evt.message, 'flash');
              }
            } else if (evt.type === 'done') {
              if (evt.ok) {
                get().addSystemLog('success', evt.message || 'Flash complete.', 'flash');
              } else {
                get().addSystemLog('error', evt.error || evt.message || 'Flash failed.', 'flash');
              }
            }
          } catch {
            // ignore malformed event chunk
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const events = buffer.split(/\r?\n\r?\n/);
          buffer = events.pop() || '';
          for (const rawEvt of events) handleEvent(rawEvt);
        }
        if (buffer.trim()) handleEvent(buffer);
      } else {
        const data = (await res.json()) as { ok?: boolean; method?: string; target?: string; output?: string; error?: string };
        if (!data.ok) {
          get().addSystemLog('error', data.error || 'Flash failed.', 'flash');
        } else if (data.method === 'bootsel') {
          get().addSystemLog('success', `Flashed via BOOTSEL (${data.target || 'USB drive'}): ${data.output || 'Complete'}`, 'flash');
        } else {
          get().addSystemLog('success', `Flashed via picotool: ${data.output || 'Complete'}`, 'flash');
        }
      }
    } catch (err) {
      get().addSystemLog('error', err instanceof Error ? err.message : 'Flash request failed.', 'flash');
    } finally {
      set({ isFlashing: false });
    }
  },
}));
