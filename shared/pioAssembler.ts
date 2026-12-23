import type { PioAssembledLine, PioAssemblyResult, PioProgramConfig } from './types.ts';

/**
 * Real RP2040 / RP2350 PIO instruction encoder & validator.
 * Follows the official Raspberry Pi RP2350 datasheet §11.4 instruction encoding:
 *   [15:13] opcode (3 bits)
 *   [12:8]  delay / side-set (5 bits total: top N = side_set, low 5-N = delay)
 *   [7:0]   opcode-specific payload (8 bits)
 */

const VALID_OPCODES = new Set(['JMP', 'WAIT', 'IN', 'OUT', 'PUSH', 'PULL', 'MOV', 'IRQ', 'SET', 'NOP']);

const JMP_CONDITIONS: Record<string, number> = {
  '': 0b000,
  '!x': 0b001,
  'x--': 0b010,
  '!y': 0b011,
  'y--': 0b100,
  'x!=y': 0b101,
  'pin': 0b110,
  '!osre': 0b111,
};

const IN_SOURCES: Record<string, number> = {
  pins: 0b000,
  x: 0b001,
  y: 0b010,
  null: 0b011,
  isr: 0b110,
  osr: 0b111,
};

const OUT_DESTS: Record<string, number> = {
  pins: 0b000,
  x: 0b001,
  y: 0b010,
  null: 0b011,
  pindirs: 0b100,
  pc: 0b101,
  isr: 0b110,
  exec: 0b111,
};

const SET_DESTS: Record<string, number> = {
  pins: 0b000,
  x: 0b001,
  y: 0b010,
  pindirs: 0b100,
};

const MOV_DESTS: Record<string, number> = {
  pins: 0b000,
  x: 0b001,
  y: 0b010,
  pindirs: 0b011,
  exec: 0b100,
  pc: 0b101,
  isr: 0b110,
  osr: 0b111,
};

const MOV_SOURCES: Record<string, number> = {
  pins: 0b000,
  x: 0b001,
  y: 0b010,
  null: 0b011,
  status: 0b101,
  isr: 0b110,
  osr: 0b111,
};

export function maxDelayForSideSet(sideSetBits: number): number {
  const clamped = Math.max(0, Math.min(5, Math.floor(sideSetBits)));
  return (1 << (5 - clamped)) - 1;
}

function parseIntStrict(raw: string): number | null {
  const trimmed = raw.trim();
  if (/^0x[0-9a-f]+$/i.test(trimmed)) return parseInt(trimmed, 16);
  if (/^0b[01]+$/i.test(trimmed)) return parseInt(trimmed.slice(2), 2);
  if (/^\d+$/.test(trimmed)) return parseInt(trimmed, 10);
  return null;
}

function encodeInstruction(
  opcode: string,
  operand: string,
  labels: Record<string, number>,
  pc: number
): { wordPayload: number; opcodeBits: number; error?: string } {
  const op = opcode.toUpperCase();
  const args = operand
    .replace(/,/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (op === 'NOP') {
    // Official pioasm encodes NOP as MOV y, y (opcode 101, dest 010, op 00, src 010)
    return { opcodeBits: 0b101, wordPayload: 0b01000010 };
  }

  if (op === 'JMP') {
    if (args.length === 0 || args.length > 2) {
      return { opcodeBits: 0b000, wordPayload: 0, error: 'JMP requires [cond] <target>.' };
    }
    const hasCond = args.length === 2;
    const condStr = hasCond ? args[0].toLowerCase() : '';
    const targetStr = hasCond ? args[1] : args[0];
    if (!(condStr in JMP_CONDITIONS)) {
      return { opcodeBits: 0b000, wordPayload: 0, error: `Invalid JMP condition "${condStr}".` };
    }
    let addr = parseIntStrict(targetStr);
    if (addr === null) {
      if (targetStr in labels) {
        addr = labels[targetStr];
      } else {
        return { opcodeBits: 0b000, wordPayload: 0, error: `Undefined JMP target label "${targetStr}".` };
      }
    }
    if (addr < 0 || addr > 31) {
      return { opcodeBits: 0b000, wordPayload: 0, error: `JMP address ${addr} out of range [0..31].` };
    }
    return { opcodeBits: 0b000, wordPayload: (JMP_CONDITIONS[condStr] << 5) | (addr & 0x1f) };
  }

  if (op === 'WAIT') {
    // WAIT <pol:0|1> <gpio|pin|irq> <index>
    if (args.length < 3) {
      return { opcodeBits: 0b001, wordPayload: 0, error: 'WAIT requires <0|1> <gpio|pin|irq> <index>.' };
    }
    const pol = parseIntStrict(args[0]);
    if (pol !== 0 && pol !== 1) {
      return { opcodeBits: 0b001, wordPayload: 0, error: 'WAIT polarity must be 0 or 1.' };
    }
    const srcMap: Record<string, number> = { gpio: 0b00, pin: 0b01, irq: 0b10 };
    const srcKey = args[1].toLowerCase();
    if (!(srcKey in srcMap)) {
      return { opcodeBits: 0b001, wordPayload: 0, error: `Invalid WAIT source "${args[1]}".` };
    }
    const idx = parseIntStrict(args[2]);
    if (idx === null || idx < 0 || idx > 31) {
      return { opcodeBits: 0b001, wordPayload: 0, error: `Invalid WAIT index "${args[2]}".` };
    }
    return { opcodeBits: 0b001, wordPayload: (pol << 7) | (srcMap[srcKey] << 5) | (idx & 0x1f) };
  }

  if (op === 'IN') {
    if (args.length !== 2) {
      return { opcodeBits: 0b010, wordPayload: 0, error: 'IN requires <source>, <bit_count>.' };
    }
    const src = args[0].toLowerCase();
    if (!(src in IN_SOURCES)) {
      return { opcodeBits: 0b010, wordPayload: 0, error: `Invalid IN source "${args[0]}".` };
    }
    const bits = parseIntStrict(args[1]);
    if (bits === null || bits < 1 || bits > 32) {
      return { opcodeBits: 0b010, wordPayload: 0, error: `IN bit count must be 1..32 (got "${args[1]}").` };
    }
    return { opcodeBits: 0b010, wordPayload: (IN_SOURCES[src] << 5) | (bits === 32 ? 0 : bits) };
  }

  if (op === 'OUT') {
    if (args.length !== 2) {
      return { opcodeBits: 0b011, wordPayload: 0, error: 'OUT requires <dest>, <bit_count>.' };
    }
    const dst = args[0].toLowerCase();
    if (!(dst in OUT_DESTS)) {
      return { opcodeBits: 0b011, wordPayload: 0, error: `Invalid OUT destination "${args[0]}".` };
    }
    const bits = parseIntStrict(args[1]);
    if (bits === null || bits < 1 || bits > 32) {
      return { opcodeBits: 0b011, wordPayload: 0, error: `OUT bit count must be 1..32 (got "${args[1]}").` };
    }
    return { opcodeBits: 0b011, wordPayload: (OUT_DESTS[dst] << 5) | (bits === 32 ? 0 : bits) };
  }

  if (op === 'PUSH') {
    let ifFull = 0;
    let block = 1;
    for (const a of args) {
      const k = a.toLowerCase();
      if (k === 'iffull') ifFull = 1;
      else if (k === 'noblock') block = 0;
      else if (k === 'block') block = 1;
      else return { opcodeBits: 0b100, wordPayload: 0, error: `Unknown PUSH flag "${a}".` };
    }
    return { opcodeBits: 0b100, wordPayload: (ifFull << 6) | (block << 5) };
  }

  if (op === 'PULL') {
    let ifEmpty = 0;
    let block = 1;
    for (const a of args) {
      const k = a.toLowerCase();
      if (k === 'ifempty') ifEmpty = 1;
      else if (k === 'noblock') block = 0;
      else if (k === 'block') block = 1;
      else return { opcodeBits: 0b100, wordPayload: 0, error: `Unknown PULL flag "${a}".` };
    }
    return { opcodeBits: 0b100, wordPayload: 0x80 | (ifEmpty << 6) | (block << 5) };
  }

  if (op === 'MOV') {
    if (args.length < 2) {
      return { opcodeBits: 0b101, wordPayload: 0, error: 'MOV requires <dest>, [op]<src>.' };
    }
    const dst = args[0].toLowerCase();
    if (!(dst in MOV_DESTS)) {
      return { opcodeBits: 0b101, wordPayload: 0, error: `Invalid MOV destination "${args[0]}".` };
    }
    let srcRaw = args[1].toLowerCase();
    let mod = 0b00;
    if (srcRaw.startsWith('~') || srcRaw.startsWith('!')) {
      mod = 0b01;
      srcRaw = srcRaw.slice(1);
    } else if (srcRaw.startsWith('::')) {
      mod = 0b10;
      srcRaw = srcRaw.slice(2);
    }
    if (!(srcRaw in MOV_SOURCES)) {
      return { opcodeBits: 0b101, wordPayload: 0, error: `Invalid MOV source "${args[1]}".` };
    }
    return { opcodeBits: 0b101, wordPayload: (MOV_DESTS[dst] << 5) | (mod << 3) | MOV_SOURCES[srcRaw] };
  }

  if (op === 'IRQ') {
    let clr = 0;
    let wait = 0;
    let idxToken: string | null = null;
    let rel = 0;
    for (const a of args) {
      const k = a.toLowerCase();
      if (k === 'clear') clr = 1;
      else if (k === 'wait') wait = 1;
      else if (k === 'nowait' || k === 'set') { /* default */ }
      else if (k === 'rel') rel = 0x10;
      else idxToken = k;
    }
    const idx = idxToken !== null ? parseIntStrict(idxToken) : 0;
    if (idx === null || idx < 0 || idx > 7) {
      return { opcodeBits: 0b110, wordPayload: 0, error: `Invalid IRQ index "${idxToken ?? ''}" (expected 0..7).` };
    }
    return { opcodeBits: 0b110, wordPayload: (clr << 6) | (wait << 5) | rel | (idx & 0x07) };
  }

  if (op === 'SET') {
    if (args.length !== 2) {
      return { opcodeBits: 0b111, wordPayload: 0, error: 'SET requires <dest>, <value 0..31>.' };
    }
    const dst = args[0].toLowerCase();
    if (!(dst in SET_DESTS)) {
      return { opcodeBits: 0b111, wordPayload: 0, error: `Invalid SET destination "${args[0]}".` };
    }
    const val = parseIntStrict(args[1]);
    if (val === null || val < 0 || val > 31) {
      return { opcodeBits: 0b111, wordPayload: 0, error: `SET value must be 0..31 (got "${args[1]}").` };
    }
    return { opcodeBits: 0b111, wordPayload: (SET_DESTS[dst] << 5) | (val & 0x1f) };
  }

  return { opcodeBits: 0, wordPayload: 0, error: `Unsupported opcode "${opcode}" at PC=${pc}.` };
}

export function validateAndAssemblePio(sourceText: string): PioAssemblyResult {
  const rawLines = sourceText.split(/\r?\n/);
  const errors: Array<{ line: number; pc?: number; message: string }> = [];
  const labels: Record<string, number> = {};
  const parsed: Array<{
    lineNum: number;
    pc: number;
    opcode: string;
    operand: string;
    sideSet: number | null;
    delay: number;
    label?: string;
    raw: string;
  }> = [];

  let programName = 'unnamed';
  let sideSetBits = 0;
  let inCSdkBlock = false;
  let pendingLabel: string | undefined;
  let pc = 0;

  // Pass 1: directives, labels, syntax extraction
  for (let i = 0; i < rawLines.length; i++) {
    const lineNum = i + 1;
    let line = rawLines[i];

    if (line.trim().startsWith('% c-sdk')) {
      inCSdkBlock = true;
      continue;
    }
    if (inCSdkBlock) {
      if (line.trim() === '%}') inCSdkBlock = false;
      continue;
    }

    // Strip ; comments
    const commentIdx = line.indexOf(';');
    if (commentIdx !== -1) line = line.slice(0, commentIdx);
    line = line.trim();
    if (!line) continue;

    // Directives
    if (line.startsWith('.program ')) {
      programName = line.slice('.program '.length).trim().split(/\s+/)[0] || 'unnamed';
      continue;
    }
    if (line.startsWith('.side_set ')) {
      const m = line.match(/^\.side_set\s+(\d+)/);
      if (m) {
        const val = parseInt(m[1], 10);
        if (val < 0 || val > 5) {
          errors.push({ line: lineNum, message: `.side_set must be between 0 and 5 (got ${val}).` });
        } else {
          sideSetBits = val;
        }
      }
      continue;
    }
    if (line.startsWith('.wrap_target') || line.startsWith('.wrap') || line.startsWith('.origin')) {
      continue;
    }
    if (line.startsWith('.')) {
      errors.push({ line: lineNum, message: `Unrecognized directive "${line}".` });
      continue;
    }

    // Label prefix (e.g. "bitloop:" or "do_zero: nop [4]")
    const labelMatch = line.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*:\s*(.*)$/);
    if (labelMatch) {
      const lbl = labelMatch[1];
      if (lbl in labels) {
        errors.push({ line: lineNum, pc, message: `Duplicate label "${lbl}".` });
      } else {
        labels[lbl] = pc;
      }
      pendingLabel = lbl;
      line = labelMatch[2].trim();
      if (!line) continue;
    }

    // Parse optional [delay] at end
    let delay = 0;
    const delayMatch = line.match(/\[([^\]]+)\]\s*$/);
    if (delayMatch) {
      const d = parseIntStrict(delayMatch[1]);
      if (d === null || d < 0) {
        errors.push({ line: lineNum, pc, message: `Invalid delay specifier "[${delayMatch[1]}]".` });
      } else {
        delay = d;
      }
      line = line.slice(0, delayMatch.index).trim();
    }

    // Parse optional "side <val>"
    let sideSet: number | null = null;
    const sideMatch = line.match(/\bside\s+(\S+)\s*$/i);
    if (sideMatch) {
      const sVal = parseIntStrict(sideMatch[1]);
      if (sVal === null || sVal < 0) {
        errors.push({ line: lineNum, pc, message: `Invalid side-set value "${sideMatch[1]}".` });
      } else {
        sideSet = sVal;
      }
      line = line.slice(0, sideMatch.index).trim();
    }

    const firstSpace = line.search(/\s/);
    const opcode = (firstSpace === -1 ? line : line.slice(0, firstSpace)).toUpperCase();
    const operand = firstSpace === -1 ? '' : line.slice(firstSpace + 1).trim();

    if (!VALID_OPCODES.has(opcode)) {
      errors.push({ line: lineNum, pc, message: `Unknown PIO instruction "${opcode}".` });
    }

    parsed.push({
      lineNum,
      pc,
      opcode,
      operand,
      sideSet,
      delay,
      label: pendingLabel,
      raw: rawLines[i].trim(),
    });
    pendingLabel = undefined;
    pc += 1;
  }

  const maxDelay = maxDelayForSideSet(sideSetBits);
  if (parsed.length > 32) {
    errors.push({
      line: parsed[32].lineNum,
      pc: 32,
      message: `Program "${programName}" has ${parsed.length} instructions; RP2350 PIO memory limit is 32 instructions per block.`,
    });
  }

  // Pass 2: encode to 16-bit machine words and verify side-set + delay budgets
  const assembled: PioAssembledLine[] = [];
  for (const item of parsed) {
    let lineErr: string | undefined;

    if (item.sideSet !== null) {
      if (sideSetBits === 0) {
        lineErr = `Instruction uses "side ${item.sideSet}" but .side_set is 0.`;
      } else if (item.sideSet >= 1 << sideSetBits) {
        lineErr = `side value ${item.sideSet} exceeds ${sideSetBits}-bit .side_set max (${(1 << sideSetBits) - 1}).`;
      }
    }
    if (!lineErr && item.delay > maxDelay) {
      lineErr = `Delay [${item.delay}] exceeds max [${maxDelay}] when .side_set is ${sideSetBits} bit(s) (5 bits shared total).`;
    }

    const enc = encodeInstruction(item.opcode, item.operand, labels, item.pc);
    if (!lineErr && enc.error) lineErr = enc.error;
    if (lineErr) {
      errors.push({ line: item.lineNum, pc: item.pc, message: lineErr });
    }

    const sideBits = item.sideSet !== null ? (item.sideSet & ((1 << sideSetBits) - 1)) << (5 - sideSetBits) : 0;
    const delayField = sideBits | (item.delay & maxDelay);
    const word = ((enc.opcodeBits & 0x7) << 13) | ((delayField & 0x1f) << 8) | (enc.wordPayload & 0xff);

    assembled.push({
      pc: item.pc,
      word,
      hex: `0x${word.toString(16).padStart(4, '0')}`,
      source: item.raw,
      label: item.label,
      opcode: item.opcode,
      delay: item.delay,
      sideSet: item.sideSet,
      error: lineErr,
    });
  }

  return {
    valid: errors.length === 0,
    programName,
    sideSetBits,
    maxDelay,
    instructionCount: parsed.length,
    lines: assembled,
    errors,
    labels,
  };
}

export function validatePioConfig(config: PioProgramConfig, renderedText: string): PioAssemblyResult {
  return validateAndAssemblePio(renderedText);
}
