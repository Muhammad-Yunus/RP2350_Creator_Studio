/**
 * Cycle-accurate RP2350 PIO Instruction Simulator.
 * Executes real assembled .pio programs honoring .wrap_target/.wrap, JMP conditions,
 * X/Y counters, OSR/ISR shifts, multi-bit side_set, [delay], WAIT, and IRQ flags.
 */

export interface PioSimCycle {
  cycle: number;
  timeNs: number;
  pc: number;
  opcode: string;
  source: string;
  sideVal: number;
  pinVal: number;
  irqVal: number;
  x: number;
  y: number;
  osrRemaining: number;
  isrBits: number;
  pushed: boolean;
  stalled: boolean;
  wrapped: boolean;
}

export interface PioSimResult {
  cycles: PioSimCycle[];
  cycleNs: number;
  effectiveFreqMhz: number;
  sideSetBits: number;
  wrapTarget: number;
  wrap: number;
  programName: string;
  instructionCount: number;
}

interface SimInst {
  pc: number;
  opcode: string;
  operand: string;
  sideSet: number | null;
  delay: number;
  source: string;
}

function parseIntLoose(raw: string): number | null {
  const t = raw.trim();
  if (/^0x[0-9a-f]+$/i.test(t)) return parseInt(t, 16);
  if (/^0b[01]+$/i.test(t)) return parseInt(t.slice(2), 2);
  if (/^\d+$/.test(t)) return parseInt(t, 10);
  return null;
}

function bitReverse32(v: number): number {
  let out = 0;
  let n = v >>> 0;
  for (let i = 0; i < 32; i++) {
    out = (out << 1) | (n & 1);
    n >>>= 1;
  }
  return out >>> 0;
}

function parseProgramForSim(sourceText: string): {
  programName: string;
  sideSetBits: number;
  wrapTarget: number;
  wrap: number;
  labels: Record<string, number>;
  insts: SimInst[];
} {
  const lines = sourceText.split(/\r?\n/);
  const labels: Record<string, number> = {};
  const insts: SimInst[] = [];

  let programName = 'unnamed';
  let sideSetBits = 0;
  let wrapTarget = 0;
  let wrap = -1;
  let inCSdk = false;

  for (const rawLine of lines) {
    let line = rawLine;
    if (line.trim().startsWith('% c-sdk')) {
      inCSdk = true;
      continue;
    }
    if (inCSdk) {
      if (line.trim() === '%}') inCSdk = false;
      continue;
    }
    const cIdx = line.indexOf(';');
    if (cIdx !== -1) line = line.slice(0, cIdx);
    line = line.trim();
    if (!line) continue;

    if (line.startsWith('.program ')) {
      programName = line.slice('.program '.length).trim().split(/\s+/)[0] || 'unnamed';
      continue;
    }
    if (line.startsWith('.side_set ')) {
      const m = line.match(/^\.side_set\s+(\d+)/);
      if (m) sideSetBits = Math.max(0, Math.min(5, parseInt(m[1], 10)));
      continue;
    }
    if (line.startsWith('.wrap_target')) {
      wrapTarget = insts.length;
      continue;
    }
    if (line.startsWith('.wrap')) {
      wrap = Math.max(0, insts.length - 1);
      continue;
    }
    if (line.startsWith('.')) continue;

    const labelMatch = line.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*:\s*(.*)$/);
    if (labelMatch) {
      labels[labelMatch[1]] = insts.length;
      line = labelMatch[2].trim();
      if (!line) continue;
    }

    let delay = 0;
    const delayMatch = line.match(/\[([^\]]+)\]\s*$/);
    if (delayMatch) {
      const d = parseIntLoose(delayMatch[1]);
      if (d !== null && d >= 0) delay = d;
      line = line.slice(0, delayMatch.index).trim();
    }

    let sideSet: number | null = null;
    const sideMatch = line.match(/\bside\s+(\S+)\s*$/i);
    if (sideMatch) {
      const s = parseIntLoose(sideMatch[1]);
      if (s !== null && s >= 0) sideSet = s;
      line = line.slice(0, sideMatch.index).trim();
    }

    const firstSpace = line.search(/\s/);
    const opcode = (firstSpace === -1 ? line : line.slice(0, firstSpace)).toUpperCase();
    const operand = firstSpace === -1 ? '' : line.slice(firstSpace + 1).trim();

    insts.push({
      pc: insts.length,
      opcode,
      operand,
      sideSet,
      delay,
      source: rawLine.trim(),
    });
  }

  if (wrap < 0 || wrap >= insts.length) {
    wrap = Math.max(0, insts.length - 1);
  }
  if (wrapTarget >= insts.length) {
    wrapTarget = 0;
  }

  return { programName, sideSetBits, wrapTarget, wrap, labels, insts };
}

export function simulatePioProgram(params: {
  sourceText: string;
  sysClockMhz: number;
  clockDiv: number;
  maxCycles?: number;
  txWord?: number;
  inputPin?: 0 | 1;
  shiftRight?: boolean;
  autopullThreshold?: number;
}): PioSimResult {
  const {
    sourceText,
    sysClockMhz,
    clockDiv,
    maxCycles = 64,
    txWord = 0xa55a00ff,
    inputPin = 0,
    shiftRight = false,
    autopullThreshold = 24,
  } = params;

  const parsed = parseProgramForSim(sourceText);
  const safeDiv = Math.max(1, clockDiv || 1);
  const effectiveFreqMhz = sysClockMhz / safeDiv;
  const cycleNs = effectiveFreqMhz > 0 ? 1000 / effectiveFreqMhz : 0;

  if (parsed.insts.length === 0) {
    return {
      cycles: [],
      cycleNs,
      effectiveFreqMhz,
      sideSetBits: parsed.sideSetBits,
      wrapTarget: parsed.wrapTarget,
      wrap: parsed.wrap,
      programName: parsed.programName,
      instructionCount: 0,
    };
  }

  const cycles: PioSimCycle[] = [];
  const sideMask = parsed.sideSetBits > 0 ? (1 << parsed.sideSetBits) - 1 : 0;

  // Initial SM register state
  let pc = 0;
  let x = 0;
  let y = 0;
  let osr = txWord >>> 0;
  let osrShiftCount = 0;
  let isr = 0;
  let isrShiftCount = 0;
  let pinVal = 0;
  let sideVal = 0;
  let irqFlags = 0;
  let pullToggle = 0;

  const refillOsr = () => {
    // Alternate pattern slightly on successive pulls so repeated frames remain visibly distinct
    const word = pullToggle % 2 === 0 ? txWord >>> 0 : ((txWord ^ 0x0f0f0f0f) >>> 0);
    pullToggle++;
    osr = word;
    osrShiftCount = 0;
  };

  while (cycles.length < maxCycles) {
    const inst = parsed.insts[pc] || parsed.insts[0];
    const args = inst.operand
      .replace(/,/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean);

    if (parsed.sideSetBits > 0 && inst.sideSet !== null) {
      sideVal = inst.sideSet & sideMask;
    }

    let nextPc = pc + 1;
    let wrapped = false;
    let stalled = false;
    let pushed = false;
    const op = inst.opcode;

    if (op === 'PULL') {
      const ifEmpty = args.some((a) => a.toLowerCase() === 'ifempty');
      if (!ifEmpty || osrShiftCount >= autopullThreshold) {
        refillOsr();
      }
    } else if (op === 'OUT') {
      const dst = (args[0] || '').toLowerCase();
      const rawBits = parseIntLoose(args[1] || '1') ?? 1;
      const bits = rawBits === 0 ? 32 : Math.max(1, Math.min(32, rawBits));

      // Handle autopull when threshold reached
      if (osrShiftCount >= autopullThreshold) {
        refillOsr();
      }

      const mask = bits === 32 ? 0xffffffff : (1 << bits) - 1;
      let val = 0;
      if (shiftRight) {
        val = (osr & mask) >>> 0;
        osr = bits === 32 ? 0 : osr >>> bits;
      } else {
        val = bits === 32 ? osr >>> 0 : (osr >>> (32 - bits)) & mask;
        osr = bits === 32 ? 0 : (osr << bits) >>> 0;
      }
      osrShiftCount = Math.min(32, osrShiftCount + bits);

      if (dst === 'pins') pinVal = val & 1;
      else if (dst === 'x') x = val >>> 0;
      else if (dst === 'y') y = val >>> 0;
      else if (dst === 'isr') {
        isr = val >>> 0;
        isrShiftCount = bits;
      } else if (dst === 'pc') {
        nextPc = val % parsed.insts.length;
      }
    } else if (op === 'IN') {
      const src = (args[0] || '').toLowerCase();
      const rawBits = parseIntLoose(args[1] || '1') ?? 1;
      const bits = rawBits === 0 ? 32 : Math.max(1, Math.min(32, rawBits));
      const mask = bits === 32 ? 0xffffffff : (1 << bits) - 1;

      let srcVal = 0;
      if (src === 'pins') srcVal = inputPin;
      else if (src === 'x') srcVal = x;
      else if (src === 'y') y = y >>> 0, srcVal = y;
      else if (src === 'isr') srcVal = isr;
      else if (src === 'osr') srcVal = osr;
      else srcVal = 0;

      const chunk = (srcVal & mask) >>> 0;
      isr = bits === 32 ? chunk : (((isr << bits) | chunk) >>> 0);
      isrShiftCount = Math.min(32, isrShiftCount + bits);
    } else if (op === 'PUSH') {
      pushed = true;
      isr = 0;
      isrShiftCount = 0;
    } else if (op === 'SET') {
      const dst = (args[0] || '').toLowerCase();
      const val = Math.max(0, Math.min(31, parseIntLoose(args[1] || '0') ?? 0));
      if (dst === 'pins') pinVal = val & 1;
      else if (dst === 'x') x = val;
      else if (dst === 'y') y = val;
    } else if (op === 'MOV') {
      const dst = (args[0] || '').toLowerCase();
      let srcRaw = (args[1] || '').toLowerCase();
      let inv = false;
      let rev = false;
      if (srcRaw.startsWith('~') || srcRaw.startsWith('!')) {
        inv = true;
        srcRaw = srcRaw.slice(1);
      } else if (srcRaw.startsWith('::')) {
        rev = true;
        srcRaw = srcRaw.slice(2);
      }
      let val = 0;
      if (srcRaw === 'pins') val = inputPin;
      else if (srcRaw === 'x') val = x;
      else if (srcRaw === 'y') val = y;
      else if (srcRaw === 'isr') val = isr;
      else if (srcRaw === 'osr') val = osr;
      if (inv) val = (~val) >>> 0;
      if (rev) val = bitReverse32(val);

      if (dst === 'pins') pinVal = val & 1;
      else if (dst === 'x') x = val >>> 0;
      else if (dst === 'y') y = val >>> 0;
      else if (dst === 'isr') isr = val >>> 0;
      else if (dst === 'osr') {
        osr = val >>> 0;
        osrShiftCount = 0;
      }
    } else if (op === 'JMP') {
      const hasCond = args.length === 2;
      const cond = hasCond ? args[0].toLowerCase() : '';
      const targetStr = hasCond ? args[1] : args[0] || '';
      const targetAddr =
        parseIntLoose(targetStr) ?? (targetStr in parsed.labels ? parsed.labels[targetStr] : null);

      let take = false;
      if (cond === '') take = true;
      else if (cond === '!x') take = x === 0;
      else if (cond === 'x--') {
        take = x !== 0;
        x = (x - 1) >>> 0;
      } else if (cond === '!y') take = y === 0;
      else if (cond === 'y--') {
        take = y !== 0;
        y = (y - 1) >>> 0;
      } else if (cond === 'x!=y') take = x !== y;
      else if (cond === 'pin') take = inputPin === 1;
      else if (cond === '!osre') take = osrShiftCount < autopullThreshold;

      if (take && targetAddr !== null && targetAddr >= 0 && targetAddr < parsed.insts.length) {
        nextPc = targetAddr;
      }
    } else if (op === 'WAIT') {
      const pol = parseIntLoose(args[0] || '1') ?? 1;
      const src = (args[1] || 'pin').toLowerCase();
      const idx = parseIntLoose(args[2] || '0') ?? 0;
      let met = true;
      if (src === 'pin' || src === 'gpio') met = inputPin === pol;
      else if (src === 'irq') met = (((irqFlags >>> (idx & 7)) & 1) === pol);
      if (!met) {
        stalled = true;
        nextPc = pc;
      }
    } else if (op === 'IRQ') {
      const isClear = args.some((a) => a.toLowerCase() === 'clear');
      const idxTok = args.find((a) => parseIntLoose(a) !== null);
      const idx = (idxTok ? parseIntLoose(idxTok) ?? 0 : 0) & 7;
      if (isClear) irqFlags &= ~(1 << idx);
      else irqFlags |= 1 << idx;
    }

    // Apply wrap when naturally advancing past .wrap (including non-taken conditional JMP on .wrap)
    if (!stalled && nextPc === pc + 1 && pc === parsed.wrap) {
      nextPc = parsed.wrapTarget;
      wrapped = true;
    } else if (!stalled && nextPc >= parsed.insts.length) {
      nextPc = parsed.wrapTarget;
      wrapped = true;
    }

    const totalCycles = stalled ? 1 : 1 + Math.max(0, inst.delay);
    for (let c = 0; c < totalCycles && cycles.length < maxCycles; c++) {
      cycles.push({
        cycle: cycles.length,
        timeNs: cycles.length * cycleNs,
        pc,
        opcode: op,
        source: inst.source,
        sideVal,
        pinVal,
        irqVal: irqFlags ? 1 : 0,
        x,
        y,
        osrRemaining: Math.max(0, 32 - osrShiftCount),
        isrBits: isrShiftCount,
        pushed: c === 0 && pushed,
        stalled,
        wrapped: c === totalCycles - 1 && wrapped,
      });
    }

    pc = nextPc;
  }

  return {
    cycles,
    cycleNs,
    effectiveFreqMhz,
    sideSetBits: parsed.sideSetBits,
    wrapTarget: parsed.wrapTarget,
    wrap: parsed.wrap,
    programName: parsed.programName,
    instructionCount: parsed.insts.length,
  };
}
