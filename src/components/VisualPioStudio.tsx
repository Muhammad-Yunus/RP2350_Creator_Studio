import { useMemo, useState } from 'react';
import { AlertCircle, ArrowDown, ArrowUp, CheckCircle2, Info, Plus, Trash2, Zap } from 'lucide-react';
import { compilePioProgramText } from '../../shared/codegen.ts';
import { maxDelayForSideSet, validateAndAssemblePio } from '../../shared/pioAssembler.ts';
import { simulatePioProgram } from '../../shared/pioSimulator.ts';
import type { PioInstruction, PioOpcode, PioProgramConfig } from '../../shared/types.ts';
import { useStudioStore } from '../store/useStudioStore.ts';
import { CodeMirrorSurface } from './CodeViewerPanel.tsx';

const OPCODES: PioOpcode[] = ['PULL', 'OUT', 'IN', 'PUSH', 'SET', 'WAIT', 'JMP', 'NOP', 'MOV', 'IRQ'];

function formatSimTime(ns: number): string {
  if (ns >= 1000) return `${(ns / 1000).toFixed(2)} µs`;
  return `${ns >= 100 ? Math.round(ns) : ns.toFixed(1)} ns`;
}

function PioCycleTimingSimulator({
  sourceText,
  sysClockMhz,
  clockDiv,
  sideSetBits,
  maxDelay,
}: {
  sourceText: string;
  sysClockMhz: number;
  clockDiv: number;
  sideSetBits: number;
  maxDelay: number;
}) {
  const [maxCycles, setMaxCycles] = useState<number>(48);
  const [txHex, setTxHex] = useState<string>('0xA55A00FF');
  const [inPin, setInPin] = useState<0 | 1>(0);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const txWord = useMemo(() => {
    const cleaned = txHex.trim();
    const parsed = cleaned.startsWith('0x') || cleaned.startsWith('0X') ? parseInt(cleaned, 16) : parseInt(cleaned, 10);
    return Number.isFinite(parsed) ? parsed >>> 0 : 0xa55a00ff;
  }, [txHex]);

  const sim = useMemo(
    () =>
      simulatePioProgram({
        sourceText,
        sysClockMhz,
        clockDiv,
        maxCycles,
        txWord,
        inputPin: inPin,
      }),
    [sourceText, sysClockMhz, clockDiv, maxCycles, txWord, inPin],
  );

  if (sim.cycles.length === 0) return null;

  const cellW = 16;
  const labelW = 62;
  const svgW = labelW + sim.cycles.length * cellW + 12;

  const sideLanes = Math.min(2, Math.max(0, sideSetBits));
  const lanes: Array<{ name: string; color: string; vals: number[]; isClock?: boolean }> = [
    { name: 'SM_CLK', color: '#3B82F6', vals: [], isClock: true },
  ];
  for (let b = 0; b < sideLanes; b++) {
    lanes.push({
      name: `SIDE[${b}]`,
      color: b === 0 ? '#34D399' : '#2DD4BF',
      vals: sim.cycles.map((c) => (c.sideVal >>> b) & 1),
    });
  }
  lanes.push({
    name: 'PIN[0]',
    color: '#FBBF24',
    vals: sim.cycles.map((c) => c.pinVal & 1),
  });
  if (sim.cycles.some((c) => c.irqVal > 0)) {
    lanes.push({
      name: 'IRQ',
      color: '#FB7185',
      vals: sim.cycles.map((c) => c.irqVal & 1),
    });
  }

  const rowH = 22;
  const headerH = 18;
  const pcBarH = 16;
  const svgH = headerH + lanes.length * rowH + pcBarH + 8;

  const buildWave = (vals: number[], yHigh: number, yLow: number) => {
    if (vals.length === 0) return '';
    let d = `M ${labelW} ${vals[0] ? yHigh : yLow}`;
    vals.forEach((v, i) => {
      const x = labelW + i * cellW;
      const y = v ? yHigh : yLow;
      d += ` L ${x} ${y} L ${x + cellW} ${y}`;
    });
    return d;
  };

  const clkPath = (() => {
    const yHigh = headerH + 4;
    const yLow = headerH + rowH - 5;
    let d = `M ${labelW} ${yLow}`;
    sim.cycles.forEach((_c, i) => {
      const x = labelW + i * cellW;
      d += ` L ${x} ${yHigh} L ${x + cellW / 2} ${yHigh} L ${x + cellW / 2} ${yLow} L ${x + cellW} ${yLow}`;
    });
    return d;
  })();

  // Group consecutive cycles running the same PC into instruction blocks
  const pcSpans: Array<{ start: number; end: number; pc: number; opcode: string; stalled: boolean; wrapped: boolean }> = [];
  for (let i = 0; i < sim.cycles.length; i++) {
    const c = sim.cycles[i];
    const last = pcSpans[pcSpans.length - 1];
    if (last && last.pc === c.pc && last.stalled === c.stalled && !sim.cycles[i - 1]?.wrapped) {
      last.end = i;
      if (c.wrapped) last.wrapped = true;
    } else {
      pcSpans.push({ start: i, end: i, pc: c.pc, opcode: c.opcode, stalled: c.stalled, wrapped: c.wrapped });
    }
  }

  const active = hoverIdx !== null ? sim.cycles[hoverIdx] : sim.cycles[sim.cycles.length - 1];
  const tickStep = Math.max(4, Math.ceil(8 / (cellW / 16)));

  return (
    <div className="bg-[#0F172A] border-t border-slate-800 px-3 py-2 text-slate-200 shrink-0">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-slate-300 mb-1.5">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-white">Cycle-Accurate PIO Simulator</span>
          <span className="text-slate-400 tabular-nums">
            {formatSimTime(sim.cycleNs)}/cyc · wrap {sim.wrapTarget}→{sim.wrap} · side={sideSetBits}b · max_d={maxDelay}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1 text-slate-400">
            <span>TX</span>
            <input
              type="text"
              value={txHex}
              onChange={(e) => setTxHex(e.target.value)}
              className="w-24 px-1 py-0.5 bg-slate-900 border border-slate-700 rounded-[2px] text-[10px] text-amber-300 font-mono focus:outline-none focus:border-slate-500"
              title="32-bit TX FIFO word shifted into OSR"
            />
          </label>
          <button
            type="button"
            onClick={() => setInPin(inPin === 0 ? 1 : 0)}
            className={`px-1.5 py-0.5 rounded-[2px] border text-[10px] cursor-pointer ${
              inPin === 1
                ? 'bg-emerald-500/20 border-emerald-500/60 text-emerald-300'
                : 'bg-slate-900 border-slate-700 text-slate-400'
            }`}
            title="Toggle external input pin level for IN / WAIT / JMP pin"
          >
            IN={inPin}
          </button>
          <select
            value={maxCycles}
            onChange={(e) => setMaxCycles(Number(e.target.value))}
            className="px-1 py-0.5 bg-slate-900 border border-slate-700 rounded-[2px] text-[10px] text-slate-200 cursor-pointer"
          >
            <option value={32}>32 cyc</option>
            <option value={48}>48 cyc</option>
            <option value={64}>64 cyc</option>
            <option value={96}>96 cyc</option>
          </select>
        </div>
      </div>

      <div className="overflow-x-auto rounded-[2px] border border-slate-800 bg-[#0B1220]">
        <svg
          width={svgW}
          height={svgH}
          className="block select-none"
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const mx = e.clientX - rect.left - labelW;
            const idx = Math.floor(mx / cellW);
            setHoverIdx(idx >= 0 && idx < sim.cycles.length ? idx : null);
          }}
          onMouseLeave={() => setHoverIdx(null)}
        >
          {/* Time ruler */}
          {sim.cycles.map((c, i) =>
            i % tickStep === 0 ? (
              <g key={`t_${i}`}>
                <line
                  x1={labelW + i * cellW}
                  y1={headerH - 4}
                  x2={labelW + i * cellW}
                  y2={svgH - 4}
                  stroke="#1E293B"
                  strokeWidth={0.8}
                />
                <text
                  x={labelW + i * cellW + 2}
                  y={11}
                  fill="#64748B"
                  fontSize="8.5"
                  fontFamily="ui-monospace, monospace"
                >
                  {formatSimTime(c.timeNs)}
                </text>
              </g>
            ) : null,
          )}

          {/* Grid dividers */}
          {sim.cycles.map((_c, i) => (
            <line
              key={`g_${i}`}
              x1={labelW + i * cellW}
              y1={headerH}
              x2={labelW + i * cellW}
              y2={headerH + lanes.length * rowH}
              stroke="#1E293B"
              strokeWidth={0.45}
            />
          ))}

          {/* Waveform lanes */}
          {lanes.map((lane, lIdx) => {
            const yTop = headerH + lIdx * rowH;
            const yHigh = yTop + 4;
            const yLow = yTop + rowH - 5;
            return (
              <g key={lane.name}>
                <text
                  x={6}
                  y={yTop + rowH / 2 + 3}
                  fill={lane.color}
                  fontSize="9"
                  fontWeight="600"
                  fontFamily="ui-monospace, monospace"
                >
                  {lane.name}
                </text>
                {lane.isClock ? (
                  <path d={clkPath} fill="none" stroke={lane.color} strokeWidth="1.4" />
                ) : (
                  <path d={buildWave(lane.vals, yHigh, yLow)} fill="none" stroke={lane.color} strokeWidth="1.6" />
                )}
              </g>
            );
          })}

          {/* PC / Opcode execution strip */}
          <text
            x={6}
            y={headerH + lanes.length * rowH + 12}
            fill="#94A3B8"
            fontSize="8.5"
            fontFamily="ui-monospace, monospace"
          >
            PC / OP
          </text>
          {pcSpans.map((sp, i) => {
            const x = labelW + sp.start * cellW;
            const w = (sp.end - sp.start + 1) * cellW;
            const y = headerH + lanes.length * rowH + 2;
            const fill = sp.stalled ? '#7F1D1D' : sp.wrapped ? '#312E81' : '#1E293B';
            const stroke = sp.stalled ? '#F87171' : sp.wrapped ? '#818CF8' : '#334155';
            return (
              <g key={`pc_${i}`}>
                <rect x={x + 0.5} y={y} width={Math.max(2, w - 1)} height={pcBarH - 2} rx={2} fill={fill} stroke={stroke} strokeWidth={0.8} />
                {w >= 26 && (
                  <text
                    x={x + w / 2}
                    y={y + 10}
                    textAnchor="middle"
                    fill="#E2E8F0"
                    fontSize="8"
                    fontFamily="ui-monospace, monospace"
                  >
                    {sp.stalled ? 'WAIT' : `${sp.pc}:${sp.opcode}`}
                  </text>
                )}
              </g>
            );
          })}

          {/* Hover cursor */}
          {hoverIdx !== null && (
            <line
              x1={labelW + hoverIdx * cellW + cellW / 2}
              y1={headerH}
              x2={labelW + hoverIdx * cellW + cellW / 2}
              y2={svgH - 2}
              stroke="#E2E8F0"
              strokeWidth={1}
              strokeDasharray="2 2"
            />
          )}
        </svg>
      </div>

      {active && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[9.5px] font-mono text-slate-400 mt-1 tabular-nums">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-white">#{active.cycle} ({formatSimTime(active.timeNs)})</span>
            <span className="text-sky-300">PC={active.pc} {active.opcode}</span>
            <span>X={active.x}</span>
            <span>Y={active.y}</span>
            <span>OSR_rem={active.osrRemaining}b</span>
            <span>SIDE=0b{active.sideVal.toString(2).padStart(Math.max(1, sideSetBits), '0')}</span>
            <span className="text-amber-300">PIN={active.pinVal}</span>
            {active.stalled && <span className="text-rose-400 font-semibold">STALLED</span>}
            {active.pushed && <span className="text-emerald-400 font-semibold">RX_PUSH</span>}
            {active.wrapped && <span className="text-indigo-300 font-semibold">WRAP</span>}
          </div>
          <span className="text-slate-500 truncate max-w-[260px]">{active.source}</span>
        </div>
      )}
    </div>
  );
}

export function VisualPioStudio() {
  const {
    nodes,
    activePioNodeId,
    sysClockMhz,
    setActivePioNodeId,
    updatePioProgram,
    addNodeById,
    setWorkspaceMode,
  } = useStudioStore();

  const pioNodes = nodes.filter((n) => n.data.pioProgram);
  const hstxNodes = nodes.filter((n) => n.data.catalogId === 'hstx_dvi');
  const currentNode = pioNodes.find((n) => n.id === activePioNodeId) || pioNodes[0] || null;
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  if (!currentNode || !currentNode.data.pioProgram) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-[#F8FAFC] p-8 text-center">
        <h3 className="font-display text-base font-semibold text-slate-900 mb-1">
          No PIO State Machine Blocks in Schematic
        </h3>
        <p className="text-[12.5px] text-slate-600 max-w-md mb-4">
          Add a PIO State Machine, WS2812 driver, QuadDec decoder, or Custom .pio block to launch the Visual PIO Studio.
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => addNodeById('pio_sm')}
            className="px-3 py-1.5 bg-[#C51A4A] hover:bg-[#9E143B] text-white text-[12px] font-semibold rounded-[3px] cursor-pointer"
          >
            Add PIO State Machine
          </button>
          <button
            type="button"
            onClick={() => setWorkspaceMode('schematic')}
            className="px-3 py-1.5 bg-white border border-slate-300 text-slate-700 text-[12px] font-medium rounded-[3px] hover:bg-slate-50 cursor-pointer"
          >
            Back to Schematic
          </button>
        </div>
      </div>
    );
  }

  const prog = currentNode.data.pioProgram;
  const generatedCode = compilePioProgramText(prog);
  const assembled = useMemo(() => validateAndAssemblePio(generatedCode), [generatedCode]);
  const maxDelay = maxDelayForSideSet(prog.sideSetBits);
  const effectiveFreqMhz = sysClockMhz / Math.max(1, prog.clockDiv || 1);

  const patchProgram = (patch: Partial<PioProgramConfig>) => {
    updatePioProgram(currentNode.id, { ...prog, ...patch });
  };

  const updateInstruction = (idx: number, patch: Partial<PioInstruction>) => {
    const next = prog.instructions.map((inst, i) => (i === idx ? { ...inst, ...patch } : inst));
    patchProgram({ instructions: next, useRaw: false });
  };

  const addInstruction = () => {
    const newInst: PioInstruction = {
      id: `inst_${Date.now().toString(36)}`,
      label: '',
      opcode: 'NOP',
      operand: '',
      sideSet: prog.sideSetBits > 0 ? 0 : null,
      delay: 0,
      comment: '',
    };
    const next = [...prog.instructions, newInst];
    patchProgram({ instructions: next, wrap: Math.max(prog.wrap, next.length - 1), useRaw: false });
  };

  const removeInstruction = (idx: number) => {
    const next = prog.instructions.filter((_, i) => i !== idx);
    patchProgram({ instructions: next, wrap: Math.max(0, Math.min(prog.wrap, next.length - 1)), useRaw: false });
  };

  const moveInstruction = (from: number, to: number) => {
    if (to < 0 || to >= prog.instructions.length || from === to) return;
    const next = [...prog.instructions];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    patchProgram({ instructions: next, useRaw: false });
  };

  return (
    <div className="flex-1 h-full flex flex-col bg-white overflow-hidden">
      {/* Top Toolbar */}
      <div className="px-3 py-2 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2">
          <span className="font-display text-[12.5px] font-semibold text-slate-900">Visual PIO Studio</span>
          <select
            value={currentNode.id}
            onChange={(e) => setActivePioNodeId(e.target.value)}
            className="font-mono text-[11.5px] px-2 py-1 bg-white border border-slate-300 rounded-[2px] text-slate-800"
          >
            {pioNodes.map((n) => (
              <option key={n.id} value={n.id}>
                {n.data.instanceName} ({n.data.pioProgram?.programName}.pio)
              </option>
            ))}
          </select>
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-semibold rounded-[2px] border ${
              assembled.valid
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-red-50 text-red-800 border-red-200'
            }`}
          >
            {assembled.valid ? <CheckCircle2 className="w-3 h-3" /> : <AlertCircle className="w-3 h-3" />}
            {assembled.valid ? 'pioasm OK' : `${assembled.errors.length} error(s)`}
          </span>
          {hstxNodes.length > 0 && (
            <span
              className="hidden xl:inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium bg-purple-50 text-purple-800 border border-purple-200 rounded-[2px]"
              title="On RP2350 hardware, HSTX DVI is a dedicated TMDS peripheral (GP12–GP15), not a PIO state machine."
            >
              <Info className="w-3 h-3" />
              {hstxNodes.map((n) => n.data.instanceName).join(', ')} uses hardware HSTX (not PIO)
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
          <label className="flex items-center gap-1">
            <span className="text-slate-500">PIO:</span>
            <select
              value={prog.pioBlock}
              onChange={(e) => patchProgram({ pioBlock: e.target.value as PioProgramConfig['pioBlock'] })}
              className="px-1.5 py-0.5 bg-white border border-slate-300 rounded-[2px]"
            >
              <option value="PIO0">PIO0</option>
              <option value="PIO1">PIO1</option>
              <option value="PIO2">PIO2</option>
            </select>
          </label>

          <label className="flex items-center gap-1">
            <span className="text-slate-500">SM:</span>
            <select
              value={prog.stateMachine}
              onChange={(e) => patchProgram({ stateMachine: e.target.value as PioProgramConfig['stateMachine'] })}
              className="px-1.5 py-0.5 bg-white border border-slate-300 rounded-[2px]"
            >
              <option value="SM0">SM0</option>
              <option value="SM1">SM1</option>
              <option value="SM2">SM2</option>
              <option value="SM3">SM3</option>
            </select>
          </label>

          <label className="flex items-center gap-1">
            <span className="text-slate-500">FIFO:</span>
            <select
              value={prog.fifoJoin}
              onChange={(e) => patchProgram({ fifoJoin: e.target.value as PioProgramConfig['fifoJoin'] })}
              className="px-1.5 py-0.5 bg-white border border-slate-300 rounded-[2px]"
            >
              <option value="NONE">NONE</option>
              <option value="TX">TX (8 deep)</option>
              <option value="RX">RX (8 deep)</option>
            </select>
          </label>

          <label className="flex items-center gap-1">
            <span className="text-slate-500">Side-set:</span>
            <select
              value={prog.sideSetBits}
              onChange={(e) => {
                const bits = Number(e.target.value);
                const nextMaxDelay = maxDelayForSideSet(bits);
                const clamped = prog.instructions.map((i) => ({
                  ...i,
                  delay: Math.min(i.delay, nextMaxDelay),
                  sideSet: bits > 0 ? Math.min(i.sideSet ?? 0, (1 << bits) - 1) : null,
                }));
                patchProgram({ sideSetBits: bits, instructions: clamped, useRaw: false });
              }}
              className="px-1.5 py-0.5 bg-white border border-slate-300 rounded-[2px]"
            >
              <option value={0}>0b (d:0..31)</option>
              <option value={1}>1b (d:0..15)</option>
              <option value={2}>2b (d:0..7)</option>
            </select>
          </label>

          <label className="flex items-center gap-1">
            <span className="text-slate-500">ClkDiv:</span>
            <input
              type="number"
              min={1}
              max={65535}
              step={0.25}
              value={prog.clockDiv}
              onChange={(e) => patchProgram({ clockDiv: Math.max(1, Number(e.target.value) || 1) })}
              className="w-16 px-1.5 py-0.5 bg-white border border-slate-300 rounded-[2px]"
            />
          </label>

          <span className="flex items-center gap-1 px-2 py-0.5 bg-[#FCE7ED] text-[#881337] rounded-[2px] font-semibold tabular-nums">
            <Zap className="w-3 h-3" />
            {effectiveFreqMhz >= 1 ? `${effectiveFreqMhz.toFixed(2)} MHz` : `${(effectiveFreqMhz * 1000).toFixed(1)} kHz`}
          </span>
        </div>
      </div>

      {/* Dual Pane */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        {/* Left: Structured Instruction Builder with Real 16-bit Hex Words */}
        <div className="flex flex-col min-h-0 overflow-hidden">
          <div className="px-3 py-2 border-b border-slate-200 flex items-center justify-between bg-white shrink-0">
            <span className="text-[11.5px] font-semibold text-slate-800">
              Instruction Sequence ({prog.instructions.length}/32 slots)
            </span>
            <button
              type="button"
              disabled={prog.instructions.length >= 32}
              onClick={addInstruction}
              className="flex items-center gap-1 px-2 py-1 bg-[#C51A4A] hover:bg-[#9E143B] disabled:opacity-50 text-white text-[11px] font-semibold rounded-[2px] cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>Add Instruction</span>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1.5 bg-[#F8FAFC]">
            {prog.instructions.map((inst, idx) => {
              const encoded = assembled.lines[idx];
              return (
                <div
                  key={inst.id}
                  draggable
                  onDragStart={() => setDragIdx(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragIdx !== null) moveInstruction(dragIdx, idx);
                    setDragIdx(null);
                  }}
                  className={`bg-white border rounded-[3px] p-2 space-y-1.5 transition-colors ${
                    encoded?.error ? 'border-red-300 bg-red-50/40' : 'border-slate-200 hover:border-[#C51A4A]/50'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[10px] font-semibold text-slate-400 w-5 text-center tabular-nums">
                      {String(idx).padStart(2, '0')}
                    </span>

                    <input
                      type="text"
                      value={inst.label || ''}
                      onChange={(e) => updateInstruction(idx, { label: e.target.value.replace(/[^a-zA-Z0-9_]/g, '') })}
                      placeholder="label:"
                      className="font-mono text-[10.5px] px-1.5 py-1 border border-slate-200 rounded-[2px] w-16 text-slate-700 focus:outline-none focus:border-[#C51A4A]"
                    />

                    <select
                      value={inst.opcode}
                      onChange={(e) => updateInstruction(idx, { opcode: e.target.value as PioOpcode })}
                      className="font-mono text-[11px] font-semibold text-[#881337] bg-[#FCE7ED] border border-[#FBCFE8] rounded-[2px] px-1.5 py-1"
                    >
                      {OPCODES.map((op) => (
                        <option key={op} value={op}>{op}</option>
                      ))}
                    </select>

                    <input
                      type="text"
                      value={inst.operand}
                      onChange={(e) => updateInstruction(idx, { operand: e.target.value })}
                      placeholder="operand"
                      className="font-mono text-[11px] px-1.5 py-1 border border-slate-200 rounded-[2px] w-24 focus:outline-none focus:border-[#C51A4A]"
                    />

                    {prog.sideSetBits > 0 && (
                      <label className="flex items-center gap-1 text-[10px] font-mono text-slate-600">
                        <span>side</span>
                        <input
                          type="number"
                          min={0}
                          max={(1 << prog.sideSetBits) - 1}
                          value={inst.sideSet ?? 0}
                          onChange={(e) =>
                            updateInstruction(idx, {
                              sideSet: Math.min((1 << prog.sideSetBits) - 1, Math.max(0, Number(e.target.value) || 0)),
                            })
                          }
                          className="w-9 px-1 py-1 border border-slate-200 rounded-[2px]"
                        />
                      </label>
                    )}

                    <label className="flex items-center gap-1 text-[10px] font-mono text-slate-600">
                      <span>d</span>
                      <input
                        type="number"
                        min={0}
                        max={maxDelay}
                        value={inst.delay}
                        onChange={(e) =>
                          updateInstruction(idx, {
                            delay: Math.min(maxDelay, Math.max(0, Number(e.target.value) || 0)),
                          })
                        }
                        className="w-10 px-1 py-1 border border-slate-200 rounded-[2px]"
                        title={`Max delay ${maxDelay} with ${prog.sideSetBits}-bit side_set`}
                      />
                    </label>

                    {encoded && !prog.useRaw && (
                      <span
                        className="font-mono text-[10px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded-[2px] tabular-nums"
                        title="Assembled 16-bit RP2350 PIO instruction word"
                      >
                        {encoded.hex}
                      </span>
                    )}

                    <div className="flex items-center gap-0.5 ml-auto">
                      <button type="button" onClick={() => moveInstruction(idx, idx - 1)} className="p-1 text-slate-400 hover:text-slate-800 cursor-pointer" title="Move up">
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button type="button" onClick={() => moveInstruction(idx, idx + 1)} className="p-1 text-slate-400 hover:text-slate-800 cursor-pointer" title="Move down">
                        <ArrowDown className="w-3 h-3" />
                      </button>
                      <button type="button" onClick={() => removeInstruction(idx)} className="p-1 text-slate-400 hover:text-red-600 cursor-pointer" title="Delete instruction">
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  {encoded?.error && !prog.useRaw && (
                    <div className="text-[10.5px] font-mono text-red-700 pl-6">{encoded.error}</div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Synchronized .pio Code Editor + Assembly Errors + Static Timing */}
        <div className="flex flex-col min-h-0 overflow-hidden">
          <div className="px-3 py-2 border-b border-slate-200 flex items-center justify-between bg-white shrink-0">
            <span className="font-mono text-[11.5px] font-semibold text-slate-800">
              pio/{prog.programName}.pio
            </span>
            <span className="text-[10.5px] text-slate-500">
              {prog.useRaw ? 'Manual .pio mode' : 'Synced with visual builder'}
            </span>
          </div>
          {!assembled.valid && (
            <div className="bg-red-50 border-b border-red-200 px-3 py-1.5 text-[11px] font-mono text-red-800 max-h-20 overflow-y-auto shrink-0">
              {assembled.errors.map((err, i) => (
                <div key={i}>Line {err.line}: {err.message}</div>
              ))}
            </div>
          )}
          <div className="flex-1 min-h-0">
            <CodeMirrorSurface
              value={generatedCode}
              onChange={(nextText) => patchProgram({ rawCode: nextText, useRaw: true })}
            />
          </div>
          <PioCycleTimingSimulator
            sourceText={generatedCode}
            sysClockMhz={sysClockMhz}
            clockDiv={prog.clockDiv}
            sideSetBits={prog.sideSetBits}
            maxDelay={maxDelay}
          />
        </div>
      </div>
    </div>
  );
}
