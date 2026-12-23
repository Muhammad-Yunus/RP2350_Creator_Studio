import { useMemo, useState } from 'react';
import { AlertCircle, ArrowDown, ArrowUp, CheckCircle2, Plus, Trash2, Zap } from 'lucide-react';
import { compilePioProgramText } from '../../shared/codegen.ts';
import { maxDelayForSideSet, validateAndAssemblePio } from '../../shared/pioAssembler.ts';
import type { PioInstruction, PioOpcode, PioProgramConfig } from '../../shared/types.ts';
import { useStudioStore } from '../store/useStudioStore.ts';
import { CodeMirrorSurface } from './CodeViewerPanel.tsx';

const OPCODES: PioOpcode[] = ['PULL', 'OUT', 'IN', 'PUSH', 'SET', 'WAIT', 'JMP', 'NOP', 'MOV', 'IRQ'];

function StaticPioTiming({ assembled, sideSetBits }: { assembled: ReturnType<typeof validateAndAssemblePio>; sideSetBits: number }) {
  const cycles = useMemo(() => {
    const out: Array<{ pc: number; opcode: string; side: number; pinHigh: number }> = [];
    let sideState = 0;
    let pinState = 0;
    for (const line of assembled.lines) {
      if (sideSetBits > 0 && line.sideSet !== null) {
        sideState = line.sideSet;
      }
      if (line.opcode === 'SET' && /pins,\s*1/.test(line.source)) pinState = 1;
      if (line.opcode === 'SET' && /pins,\s*0/.test(line.source)) pinState = 0;
      const total = 1 + Math.max(0, line.delay);
      for (let c = 0; c < total && out.length < 48; c++) {
        out.push({ pc: line.pc, opcode: line.opcode, side: sideState > 0 ? 1 : 0, pinHigh: pinState });
      }
    }
    return out;
  }, [assembled, sideSetBits]);

  if (cycles.length === 0) return null;

  const cellW = 14;
  const width = Math.max(260, cycles.length * cellW + 16);

  const buildWave = (vals: number[], yHigh: number, yLow: number) => {
    let d = `M 8 ${vals[0] ? yHigh : yLow}`;
    vals.forEach((v, i) => {
      const x = 8 + i * cellW;
      const y = v ? yHigh : yLow;
      d += ` L ${x} ${y} L ${x + cellW} ${y}`;
    });
    return d;
  };

  const clkPath = (() => {
    let d = 'M 8 18';
    cycles.forEach((_c, i) => {
      const x = 8 + i * cellW;
      d += ` L ${x} 6 L ${x + cellW / 2} 6 L ${x + cellW / 2} 18 L ${x + cellW} 18`;
    });
    return d;
  })();

  return (
    <div className="bg-[#0F172A] border-t border-slate-800 px-3 py-2 text-slate-200 shrink-0">
      <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 mb-1.5">
        <span>Static PIO Cycle Derivation ({cycles.length} cycles across {assembled.instructionCount} ops)</span>
        <span className="tabular-nums">side_set={sideSetBits}b · max_delay={assembled.maxDelay}</span>
      </div>
      <div className="overflow-x-auto">
        <svg width={width} height={70} className="block">
          <path d={clkPath} fill="none" stroke="#3B82F6" strokeWidth="1.4" />
          <path d={buildWave(cycles.map((c) => c.side), 26, 40)} fill="none" stroke="#34D399" strokeWidth="1.6" />
          <path d={buildWave(cycles.map((c) => c.pinHigh), 50, 64)} fill="none" stroke="#FBBF24" strokeWidth="1.6" />
          {cycles.map((c, i) => (
            <line key={i} x1={8 + i * cellW} y1={4} x2={8 + i * cellW} y2={66} stroke="#1E293B" strokeWidth="0.7" />
          ))}
        </svg>
      </div>
      <div className="flex items-center gap-4 text-[9.5px] font-mono text-slate-400 mt-1">
        <span className="text-blue-400">SM_CLK</span>
        <span className="text-emerald-400">SIDE_SET</span>
        <span className="text-amber-400">SET_PIN</span>
      </div>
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
          <StaticPioTiming assembled={assembled} sideSetBits={prog.sideSetBits} />
        </div>
      </div>
    </div>
  );
}
