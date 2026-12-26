export type SignalCategory = 'digital' | 'clock' | 'analog' | 'irq' | 'hstx';

export type NodeShape =
  | 'block'
  | 'opamp'
  | 'comparator'
  | 'amux'
  | 'gate_and'
  | 'gate_or'
  | 'gate_xor'
  | 'gate_not'
  | 'dff'
  | 'lut'
  | 'resistor'
  | 'thermistor'
  | 'vref'
  | 'pin'
  | 'isr'
  | 'capsense';

export type BlockHeaderTheme = 'blue' | 'green' | 'amber' | 'purple' | 'rose' | 'slate';

export type ArchitectureTarget = 'rp2350-arm-s' | 'rp2350-riscv';

export type PioOpcode = 'PULL' | 'OUT' | 'IN' | 'PUSH' | 'SET' | 'WAIT' | 'JMP' | 'NOP' | 'MOV' | 'IRQ';

export interface PioInstruction {
  id: string;
  label?: string;
  opcode: PioOpcode;
  operand: string;
  sideSet?: number | null;
  delay: number;
  comment?: string;
}

export interface PioProgramConfig {
  programName: string;
  pioBlock: 'PIO0' | 'PIO1' | 'PIO2';
  stateMachine: 'SM0' | 'SM1' | 'SM2' | 'SM3';
  clockDiv: number;
  fifoJoin: 'NONE' | 'TX' | 'RX';
  sideSetBits: number;
  wrapTarget: number;
  wrap: number;
  instructions: PioInstruction[];
  rawCode?: string;
  useRaw?: boolean;
}

export interface PortDef {
  id: string;
  label: string;
  side: 'left' | 'right' | 'top' | 'bottom';
  signal: SignalCategory;
}

export interface SchematicNodeData {
  [key: string]: unknown;
  instanceName: string;
  subtitle: string;
  catalogId: string;
  category: string;
  shape: NodeShape;
  headerTheme: BlockHeaderTheme;
  symbolKind?:
    | 'wave'
    | 'pio'
    | 'hstx'
    | 'adc'
    | 'pwm'
    | 'dma'
    | 'usb'
    | 'audio'
    | 'quaddec'
    | 'ws2812'
    | 'reg'
    | 'core'
    | 'security'
    | 'uart'
    | 'spi'
    | 'i2c'
    | 'message'
    | 'capsense'
    | 'code';
  inputs: PortDef[];
  outputs: PortDef[];
  properties: {
    pioBlock?: 'PIO0' | 'PIO1' | 'PIO2';
    stateMachine?: 'SM0' | 'SM1' | 'SM2' | 'SM3';
    clockDiv?: number;
    fifoJoin?: 'NONE' | 'TX' | 'RX';
    pin?: string;
    gpio?: number;
    pins?: number[];
    frequencyHz?: number;
    frequencyLabel?: string;
    dutyCycle?: number;
    resistanceOhms?: string;
    voltageRef?: string;
    resolutionBits?: number;
    sampleRateKsps?: number;
    adcChannel?: number;
    dmaChannel?: number;
    transferSize?: 'DMA_SIZE_8' | 'DMA_SIZE_16' | 'DMA_SIZE_32';
    pwmSlice?: number;
    pwmChannel?: 'A' | 'B';
    pwmWrap?: number;
    truthTable?: string;
    protocol?: string;
    uartBaudRate?: number;
    uartTxPin?: number;
    uartRxPin?: number;
    spiBaudRate?: number;
    i2cFreqHz?: number;
    messageText?: string;
    sendIntervalMs?: number;
    direction?: 'IN' | 'OUT' | 'BIDIR';
    pinOrientation?: 'RIGHT' | 'LEFT';
    pullMode?: 'NONE' | 'PULL_UP' | 'PULL_DOWN';
    driveStrength?: '2mA' | '4mA' | '8mA' | '12mA';
    slewRate?: 'SLOW' | 'FAST';
    interruptPriority?: number;
    edgeTrigger?: 'RISE' | 'FALL' | 'BOTH' | 'LEVEL_HIGH' | 'LEVEL_LOW';
    watchdogTimeoutMs?: number;
    triggerEdge?: 'RISING' | 'FALLING';
    gain?: string;
    hysteresis?: string;
    bitWidth?: number;
    initialValue?: number;
    outputMode?: 'TOGGLE' | 'STATIC_HIGH' | 'STATIC_LOW' | 'PULSE';
    toggleIntervalMs?: number;
    pulseWidthMs?: number;
    activeLevel?: 'HIGH' | 'LOW';
    coreMode?: string;
    notes?: string;
  };
  pioProgram?: PioProgramConfig;
}

/**
 * Returns the visual facing of a GPIO Pin Terminal:
 * - 'RIGHT': wire port box on the left (x=0), label on the right
 * - 'LEFT':  label on the left, wire port box on the right (x=176)
 */
export function getPinOrientation(data: Pick<SchematicNodeData, 'inputs' | 'outputs' | 'properties'>): 'RIGHT' | 'LEFT' {
  const explicit = data.properties.pinOrientation;
  if (explicit === 'RIGHT' || explicit === 'LEFT') return explicit;
  if (data.outputs.length > 0 && data.inputs.length === 0) {
    return data.outputs[0].side === 'left' ? 'RIGHT' : 'LEFT';
  }
  if (data.inputs.length > 0 && data.outputs.length === 0) {
    return data.inputs[0].side === 'right' ? 'LEFT' : 'RIGHT';
  }
  return data.properties.direction === 'IN' ? 'LEFT' : 'RIGHT';
}

export interface SchematicNode {
  id: string;
  type: 'psocNode';
  position: { x: number; y: number };
  data: SchematicNodeData;
}

export interface SchematicEdge {
  id: string;
  source: string;
  sourceHandle: string;
  target: string;
  targetHandle: string;
  type: 'orthogonal';
  data?: {
    signal: SignalCategory;
    label?: string;
  };
}

export interface ProjectGraph {
  id: string;
  slug: string;
  name: string;
  description: string;
  architecture: ArchitectureTarget;
  sysClockMhz: number;
  enableUsbStdio?: boolean;
  enableUartStdio?: boolean;
  nodes: SchematicNode[];
  edges: SchematicEdge[];
  updatedAt: string;
}

export interface DiskFileInfo {
  path: string;
  sizeBytes: number;
  sha256: string;
  modifiedAt: string;
}

export interface PioAssembledLine {
  pc: number;
  word: number;
  hex: string;
  source: string;
  label?: string;
  opcode: string;
  delay: number;
  sideSet: number | null;
  error?: string;
}

export interface PioAssemblyResult {
  valid: boolean;
  programName: string;
  sideSetBits: number;
  maxDelay: number;
  instructionCount: number;
  lines: PioAssembledLine[];
  errors: Array<{ line: number; pc?: number; message: string }>;
  labels: Record<string, number>;
}

export type TelemetryChannelKind = 'analog' | 'digital';

export interface TelemetryChannelMeta {
  key: string;
  label: string;
  pin?: string;
  kind: TelemetryChannelKind;
  unit?: string;
}

export interface TelemetrySample {
  ts: number;
  tick: number;
  values: Record<string, number>;
}

export interface ProjectSummary {
  id: number;
  slug: string;
  name: string;
  description: string;
  architecture: ArchitectureTarget;
  sysClockMhz: number;
  presetId: string | null;
  nodeCount: number;
  edgeCount: number;
  lastBuildStatus: string;
  lastBuildAt: string | null;
  uf2Path: string | null;
  createdAt: string;
  updatedAt: string;
}

export type PresetDifficulty = 'simple' | 'intermediate' | 'advance';

export interface PresetRecord {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: string;
  difficulty?: PresetDifficulty;
  architecture: ArchitectureTarget;
  graph: ProjectGraph;
}

export interface DrcDiagnostic {
  id: string;
  severity: 'error' | 'warning' | 'info';
  code: string;
  message: string;
  nodeId?: string;
  gpio?: number;
}

export interface GeneratedFiles {
  cmakeLists: string;
  mainC: string;
  schematicInitH: string;
  peripheralsC: string;
  pioFiles: Array<{ filename: string; content: string; nodeId: string }>;
}

export interface ToolchainStatus {
  cmake: { installed: boolean; version: string | null; path: string | null };
  ninja: { installed: boolean; version: string | null; path: string | null };
  make: { installed: boolean; version: string | null; path: string | null };
  armGcc: { installed: boolean; version: string | null; path: string | null };
  riscvGcc: { installed: boolean; version: string | null; path: string | null };
  picotool: { installed: boolean; version: string | null; path: string | null };
  picoSdkPath: string | null;
  picoSdkExists: boolean;
  canRealBuild: boolean;
}

export interface BuildHistoryItem {
  id: number;
  projectSlug: string;
  platform: string;
  status: string;
  durationMs: number;
  uf2Bytes: number;
  logExcerpt: string;
  createdAt: string;
}

export const SIGNAL_COLORS: Record<SignalCategory, string> = {
  digital: '#10B981',
  clock: '#2563EB',
  analog: '#D97706',
  irq: '#DC2626',
  hstx: '#7C3AED',
};

export const HEADER_THEMES: Record<
  BlockHeaderTheme,
  { bg: string; border: string; text: string; bodyBg: string; accent: string }
> = {
  blue: { bg: '#DBEAFE', border: '#2563EB', text: '#1E3A8A', bodyBg: '#F8FBFF', accent: '#2563EB' },
  green: { bg: '#D1FAE5', border: '#10B981', text: '#064E3B', bodyBg: '#F4FBF8', accent: '#059669' },
  amber: { bg: '#FEF3C7', border: '#D97706', text: '#78350F', bodyBg: '#FFFDF5', accent: '#D97706' },
  purple: { bg: '#EDE9FE', border: '#7C3AED', text: '#4C1D95', bodyBg: '#FAF8FF', accent: '#7C3AED' },
  rose: { bg: '#FCE7ED', border: '#C51A4A', text: '#881337', bodyBg: '#FFF7F9', accent: '#C51A4A' },
  slate: { bg: '#E2E8F0', border: '#475569', text: '#0F172A', bodyBg: '#F8FAFC', accent: '#475569' },
};
