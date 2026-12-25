import type { DrcDiagnostic, ProjectGraph } from './types.ts';
import { compilePioProgramText } from './codegen.ts';
import { validateAndAssemblePio } from './pioAssembler.ts';

export interface ResourceUsage {
  pioBlocksUsed: number;
  pioBlocksTotal: number;
  smUsed: number;
  smTotal: number;
  dmaUsed: number;
  dmaTotal: number;
  pwmUsed: number;
  hstxUsed: boolean;
  usbUsed: boolean;
  adcUsed: number;
  activePins: Record<number, { label: string; color: string; category: string; nodeId: string }>;
  estFlashBytes: number;
  estSramBytes: number;
}

const SIGNAL_HEX: Record<string, string> = {
  digital: '#10B981',
  clock: '#2563EB',
  analog: '#D97706',
  irq: '#DC2626',
  hstx: '#7C3AED',
};

export function extractGpioFromNode(label: string, gpioProp?: number): number | null {
  if (typeof gpioProp === 'number' && Number.isInteger(gpioProp) && gpioProp >= 0 && gpioProp <= 28) {
    return gpioProp;
  }
  const m = label.match(/GP(\d{1,2})/i);
  if (m) {
    const n = parseInt(m[1], 10);
    if (n >= 0 && n <= 28) return n;
  }
  return null;
}

export function analyzeSchematic(graph: ProjectGraph): {
  diagnostics: DrcDiagnostic[];
  resources: ResourceUsage;
} {
  const diagnostics: DrcDiagnostic[] = [];
  const pinOwners = new Map<number, Array<{ nodeId: string; name: string }>>();
  const smOwners = new Map<string, Array<{ nodeId: string; name: string }>>();
  const pioProgramNames = new Map<string, Array<{ nodeId: string; name: string }>>();
  const pioBlocks = new Set<string>();
  const activePins: ResourceUsage['activePins'] = {};

  let dmaUsed = 0;
  let pwmUsed = 0;
  let hstxUsed = false;
  let usbUsed = false;
  let adcUsed = 0;
  let clockCount = 0;

  for (const node of graph.nodes) {
    const d = node.data;
    const isHstx = d.symbolKind === 'hstx' || d.catalogId.includes('hstx');
    const isUsb = d.symbolKind === 'usb' || d.catalogId.includes('usb');
    const isDma = d.symbolKind === 'dma' || d.catalogId.includes('dma');
    const isPwm = d.symbolKind === 'pwm' || d.catalogId.includes('pwm');
    const isAdc = d.symbolKind === 'adc' || d.catalogId.includes('adc');
    const isClock = d.symbolKind === 'wave' || d.catalogId.includes('clock');

    if (isHstx) hstxUsed = true;
    if (isUsb) usbUsed = true;
    if (isDma) dmaUsed += 1;
    if (isPwm) pwmUsed += 1;
    if (isAdc) adcUsed += 1;
    if (isClock) clockCount += 1;

    // PIO allocation & real assembly validation
    if (d.pioProgram) {
      const pName = (d.pioProgram.programName || d.instanceName).toLowerCase();
      const nameList = pioProgramNames.get(pName) || [];
      nameList.push({ nodeId: node.id, name: d.instanceName });
      pioProgramNames.set(pName, nameList);

      const rendered = compilePioProgramText(d.pioProgram);
      const asm = validateAndAssemblePio(rendered);
      for (const err of asm.errors) {
        diagnostics.push({
          id: `pio_err_${node.id}_${err.line}_${err.pc ?? 0}`,
          severity: 'error',
          code: 'PIO_ASM_ERROR',
          nodeId: node.id,
          message: `${d.instanceName} (${d.pioProgram.programName}.pio line ${err.line}): ${err.message}`,
        });
      }
    }

    if (d.properties.pioBlock && d.properties.stateMachine) {
      pioBlocks.add(d.properties.pioBlock);
      const key = `${d.properties.pioBlock}_${d.properties.stateMachine}`;
      const list = smOwners.get(key) || [];
      list.push({ nodeId: node.id, name: d.instanceName });
      smOwners.set(key, list);
    }

    if (d.shape === 'pin') {
      const gp = extractGpioFromNode(d.properties.pin || d.instanceName, d.properties.gpio);
      if (gp !== null) {
        const list = pinOwners.get(gp) || [];
        list.push({ nodeId: node.id, name: d.instanceName });
        pinOwners.set(gp, list);

        const sig =
          d.inputs[0]?.signal ||
          d.outputs[0]?.signal ||
          (d.headerTheme === 'purple' ? 'hstx' : d.headerTheme === 'amber' ? 'analog' : d.headerTheme === 'blue' ? 'clock' : 'digital');
        activePins[gp] = {
          label: d.instanceName,
          color: SIGNAL_HEX[sig] || '#10B981',
          category: sig,
          nodeId: node.id,
        };
      }
    }

    // Real RP2350 ADC pin legality check (only GP26..GP28 have ADC channels)
    if (isAdc && typeof d.properties.gpio === 'number') {
      if (d.properties.gpio < 26 || d.properties.gpio > 28) {
        diagnostics.push({
          id: `adc_invalid_pin_${node.id}`,
          severity: 'error',
          code: 'DRC_ADC_PIN',
          nodeId: node.id,
          gpio: d.properties.gpio,
          message: `${d.instanceName} assigned to GP${d.properties.gpio}. RP2350A SAR ADC inputs exist only on GP26–GP28.`,
        });
      } else if (!activePins[d.properties.gpio]) {
        activePins[d.properties.gpio] = {
          label: d.instanceName,
          color: SIGNAL_HEX.analog,
          category: 'analog',
          nodeId: node.id,
        };
      }
    }

    // Real RP2350 HSTX pin legality check (only GP12..GP19)
    if (isHstx && Array.isArray(d.properties.pins)) {
      for (const gp of d.properties.pins) {
        if (gp < 12 || gp > 19) {
          diagnostics.push({
            id: `hstx_invalid_pin_${node.id}_${gp}`,
            severity: 'error',
            code: 'DRC_HSTX_PIN',
            nodeId: node.id,
            gpio: gp,
            message: `${d.instanceName} references GP${gp}. RP2350A HSTX outputs are limited to GP12–GP19.`,
          });
        } else if (!activePins[gp]) {
          activePins[gp] = {
            label: d.instanceName,
            color: SIGNAL_HEX.hstx,
            category: 'hstx',
            nodeId: node.id,
          };
        }
      }
    }
  }

  // Pin conflict check
  for (const [gp, owners] of pinOwners.entries()) {
    if (owners.length > 1) {
      diagnostics.push({
        id: `pin_conflict_${gp}`,
        severity: 'error',
        code: 'DRC_PIN_CONFLICT',
        gpio: gp,
        nodeId: owners[0].nodeId,
        message: `GP${gp} is assigned to multiple pin terminals: ${owners.map((o) => o.name).join(', ')}.`,
      });
    }
  }

  // Duplicate PIO SM check
  for (const [key, owners] of smOwners.entries()) {
    if (owners.length > 1) {
      diagnostics.push({
        id: `sm_conflict_${key}`,
        severity: 'error',
        code: 'DRC_SM_CONFLICT',
        nodeId: owners[0].nodeId,
        message: `PIO slot ${key.replace('_', ' ')} is shared by ${owners.map((o) => o.name).join(' and ')}.`,
      });
    }
  }

  // Duplicate PIO program name warning
  for (const [name, owners] of pioProgramNames.entries()) {
    if (owners.length > 1) {
      diagnostics.push({
        id: `pio_dup_name_${name}`,
        severity: 'warning',
        code: 'DRC_PIO_DUP_NAME',
        nodeId: owners[0].nodeId,
        message: `Multiple PIO blocks share program name "${name}"; codegen will auto-suffix the second .pio file.`,
      });
    }
  }

  // Missing clock warning
  if ((hstxUsed || pioBlocks.size > 0) && clockCount === 0) {
    diagnostics.push({
      id: 'missing_clock',
      severity: 'warning',
      code: 'DRC_NO_CLOCK',
      message: 'No Clock Source (PLL_SYS/PLL_USB) block placed; codegen defaults to system clock config.',
    });
  }

  // Unconnected ISR warning
  const connectedTargets = new Set(graph.edges.map((e) => e.target));
  for (const node of graph.nodes) {
    if (node.data.shape === 'isr' && !connectedTargets.has(node.id)) {
      diagnostics.push({
        id: `unconn_isr_${node.id}`,
        severity: 'warning',
        code: 'DRC_ISR_FLOATING',
        nodeId: node.id,
        message: `Interrupt flag ${node.data.instanceName} has no incoming trigger net.`,
      });
    }
  }

  // Interconnect validity checks: dangling handles, multi-driver inputs, signal domain mismatches
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const inputDrivers = new Map<string, { nodeId: string; nodeName: string; handleLabel: string; sources: string[] }>();

  for (const edge of graph.edges) {
    const srcNode = nodeMap.get(edge.source);
    const tgtNode = nodeMap.get(edge.target);
    if (!srcNode || !tgtNode) {
      diagnostics.push({
        id: `dangling_edge_${edge.id}`,
        severity: 'error',
        code: 'DRC_DANGLING_EDGE',
        message: `Net "${edge.id}" references a missing source or target block.`,
      });
      continue;
    }

    const srcHandle = edge.sourceHandle
      ? srcNode.data.outputs.find((o) => o.id === edge.sourceHandle)
      : srcNode.data.outputs[0];
    const tgtHandle = edge.targetHandle
      ? tgtNode.data.inputs.find((i) => i.id === edge.targetHandle)
      : tgtNode.data.inputs[0];

    if (!srcHandle || !tgtHandle) {
      diagnostics.push({
        id: `dangling_handle_${edge.id}`,
        severity: 'error',
        code: 'DRC_DANGLING_HANDLE',
        nodeId: !srcHandle ? srcNode.id : tgtNode.id,
        message: `Net "${edge.id}" (${srcNode.data.instanceName} → ${tgtNode.data.instanceName}) references an invalid port handle.`,
      });
      continue;
    }

    const driverKey = `${tgtNode.id}::${tgtHandle.id}`;
    const existing = inputDrivers.get(driverKey) || {
      nodeId: tgtNode.id,
      nodeName: tgtNode.data.instanceName,
      handleLabel: tgtHandle.label || tgtHandle.id,
      sources: [],
    };
    existing.sources.push(`${srcNode.data.instanceName}.${srcHandle.label || srcHandle.id}`);
    inputDrivers.set(driverKey, existing);

    if (srcHandle.signal !== tgtHandle.signal) {
      const srcIsPin = srcNode.data.shape === 'pin';
      const tgtIsPin = tgtNode.data.shape === 'pin';
      const isPinToAnalog =
        (srcIsPin && srcHandle.signal === 'digital' && tgtHandle.signal === 'analog') ||
        (tgtIsPin && tgtHandle.signal === 'digital' && srcHandle.signal === 'analog');
      const pinNodeForAnalog = srcIsPin ? srcNode : tgtNode;
      const analogGp = isPinToAnalog
        ? extractGpioFromNode(pinNodeForAnalog.data.properties.pin || pinNodeForAnalog.data.instanceName, pinNodeForAnalog.data.properties.gpio)
        : null;
      const isValidAdcPin = isPinToAnalog && analogGp !== null && analogGp >= 26 && analogGp <= 29;

      if (!isValidAdcPin) {
        const severeMismatch =
          (srcHandle.signal === 'analog' && tgtHandle.signal !== 'analog') ||
          (tgtHandle.signal === 'analog' && srcHandle.signal !== 'analog') ||
          (srcHandle.signal === 'hstx' && tgtHandle.signal !== 'hstx') ||
          (tgtHandle.signal === 'hstx' && srcHandle.signal !== 'hstx');
        const message =
          isPinToAnalog && analogGp !== null
            ? `${pinNodeForAnalog.data.instanceName} (GP${analogGp}) is not ADC-capable. Assign GP26–GP28 (ADC0–ADC2) for analog input.`
            : `Signal domain mismatch on ${srcNode.data.instanceName}.${srcHandle.label || srcHandle.id} (${srcHandle.signal}) → ${tgtNode.data.instanceName}.${tgtHandle.label || tgtHandle.id} (${tgtHandle.signal}).`;
        diagnostics.push({
          id: `sig_mismatch_${edge.id}`,
          severity: severeMismatch ? 'error' : 'warning',
          code: 'DRC_SIGNAL_MISMATCH',
          nodeId: tgtNode.id,
          message,
        });
      }
    }
  }

  for (const [key, info] of inputDrivers.entries()) {
    if (info.sources.length > 1) {
      diagnostics.push({
        id: `multi_driver_${key}`,
        severity: 'error',
        code: 'DRC_MULTI_DRIVER',
        nodeId: info.nodeId,
        message: `Input ${info.nodeName}.${info.handleLabel} has multiple drivers: ${info.sources.join(', ')}.`,
      });
    }
  }

  // Hardware limit checks
  if (dmaUsed > 16) {
    diagnostics.push({
      id: 'dma_limit',
      severity: 'error',
      code: 'DRC_DMA_LIMIT',
      message: `Design requires ${dmaUsed} DMA channels; RP2350A has 16 channels.`,
    });
  }

  // Estimate firmware footprint deterministically from graph blocks
  const estFlashBytes =
    68400 +
    graph.nodes.length * 2900 +
    (usbUsed ? 34200 : 0) +
    (hstxUsed ? 21400 : 0) +
    smOwners.size * 1850 +
    dmaUsed * 1120;

  const estSramBytes =
    18400 +
    graph.nodes.length * 640 +
    (usbUsed ? 8192 : 0) +
    (hstxUsed ? 16384 : 0) +
    dmaUsed * 1024;

  return {
    diagnostics,
    resources: {
      pioBlocksUsed: Math.min(3, pioBlocks.size),
      pioBlocksTotal: 3,
      smUsed: Math.min(12, smOwners.size),
      smTotal: 12,
      dmaUsed,
      dmaTotal: 16,
      pwmUsed,
      hstxUsed,
      usbUsed,
      adcUsed,
      activePins,
      estFlashBytes,
      estSramBytes,
    },
  };
}
