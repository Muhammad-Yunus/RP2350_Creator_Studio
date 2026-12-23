import { useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronRight,
  FileCode2,
  Link2,
  Lock,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  Usb,
} from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore.ts';
import { serialSession } from './BottomTerminalPanel.tsx';
import type { SchematicNode, TelemetrySample } from '../../shared/types.ts';

function parseTelemetryLine(raw: string): TelemetrySample | null {
  // Format emitted by generated RP2350 firmware: TEL:<tick>,<ch0>,<ch1>,<ch2>,<ch3>,<adc_raw>
  const m = raw.trim().match(/^TEL:(\d+),([01]),([01]),([01]),([01]),(\d+)$/);
  if (!m) return null;
  return {
    ts: Date.now(),
    tick: parseInt(m[1], 10),
    ch0: parseInt(m[2], 10),
    ch1: parseInt(m[3], 10),
    ch2: parseInt(m[4], 10),
    ch3: parseInt(m[5], 10),
    adcRaw: parseInt(m[6], 10),
  };
}

function RealLogicTraceView({
  samples,
  connected,
}: {
  samples: TelemetrySample[];
  connected: boolean;
}) {
  const buildPath = (extractor: (s: TelemetrySample) => number) => {
    if (samples.length === 0) return 'M 0 16 L 180 16';
    const w = 180;
    const step = samples.length > 1 ? w / (samples.length - 1) : w;
    let d = '';
    samples.forEach((s, idx) => {
      const x = idx * step;
      const y = extractor(s) ? 3 : 16;
      if (idx === 0) {
        d += `M 0 ${y}`;
      } else {
        const prevY = extractor(samples[idx - 1]) ? 3 : 16;
        d += ` L ${x.toFixed(1)} ${prevY} L ${x.toFixed(1)} ${y}`;
      }
    });
    return d;
  };

  const latest = samples[samples.length - 1];
  const channels: Array<{ ch: string; name: string; color: string; read: (s: TelemetrySample) => number }> = [
    { ch: 'CH0', name: 'CLK', color: '#3B82F6', read: (s) => s.ch0 },
    { ch: 'CH1', name: 'DATA', color: '#A78BFA', read: (s) => s.ch1 },
    { ch: 'CH2', name: 'PIO_TX', color: '#34D399', read: (s) => s.ch2 },
    { ch: 'CH3', name: 'PWM', color: '#FBBF24', read: (s) => s.ch3 },
  ];

  return (
    <div className="bg-[#181C2B] border border-[#2B3147] rounded-[8px] px-3 py-2.5 text-slate-200 select-none shadow-inner">
      <div className="space-y-2 font-mono text-[9.5px]">
        {channels.map((row) => (
          <div key={row.ch} className="grid grid-cols-[44px_1fr] items-center gap-2">
            <div className="leading-tight">
              <div className="text-[8.5px] font-bold text-slate-400">{row.ch}</div>
              <div className="text-[9px] font-semibold" style={{ color: row.color }}>
                {row.name}
              </div>
            </div>
            <svg viewBox="0 0 180 20" className="w-full h-[22px] overflow-visible">
              <line x1="0" y1="16" x2="180" y2="16" stroke="#2D354F" strokeWidth="1" strokeDasharray="3 3" />
              <path
                d={buildPath(row.read)}
                fill="none"
                stroke={samples.length > 0 ? row.color : `${row.color}55`}
                strokeWidth="1.6"
                strokeLinejoin="miter"
              />
            </svg>
          </div>
        ))}
      </div>

      <div className="pt-2 mt-2 border-t border-[#2B3147] flex items-center justify-between text-[9px] font-mono tabular-nums">
        {samples.length === 0 ? (
          <span className="text-slate-400">
            {connected ? 'Listening for TEL: frames...' : 'Disconnected — awaiting TEL: stream'}
          </span>
        ) : (
          <>
            <span className="text-slate-400">
              {samples.length} pts · Tick #{latest?.tick ?? 0}
            </span>
            {latest && latest.adcRaw !== undefined && (
              <span className="text-amber-300">
                ADC {latest.adcRaw} ({((latest.adcRaw * 3.3) / 4095).toFixed(2)}V)
              </span>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function ComponentPropertiesForm({
  selectedNode,
  compact,
  pinoutLocked,
  onUpdateData,
  onUpdateProperty,
  onOpenPio,
  onDelete,
}: {
  selectedNode: SchematicNode | null;
  compact?: boolean;
  pinoutLocked: boolean;
  onUpdateData: (id: string, patch: Partial<SchematicNode['data']>) => void;
  onUpdateProperty: (id: string, key: string, value: unknown) => void;
  onOpenPio: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  if (!selectedNode) {
    return (
      <div className="text-center py-6 px-2 text-slate-500 text-[11.5px]">
        Select any block on the schematic canvas to inspect or edit its parameters.
      </div>
    );
  }

  return (
    <div className="space-y-2.5 text-[11.5px]">
      {!compact && (
        <div className="flex items-center justify-between border-b border-slate-200 pb-2">
          <div className="min-w-0">
            <h3 className="font-display text-[12.5px] font-semibold text-slate-900 truncate">
              {selectedNode.data.instanceName}
            </h3>
            <div className="text-[10.5px] text-slate-500">{selectedNode.data.category}</div>
          </div>
          <button
            type="button"
            onClick={() => onDelete(selectedNode.id)}
            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-[5px] cursor-pointer"
            title="Delete component"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <label className="block">
        <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Instance Name</span>
        <input
          type="text"
          value={selectedNode.data.instanceName}
          onChange={(e) => onUpdateData(selectedNode.id, { instanceName: e.target.value })}
          className="w-full px-2.5 py-1.5 font-mono text-[11.5px] border border-slate-200 rounded-[6px] bg-white focus:outline-none focus:border-[#C51A4A]"
        />
      </label>

      {!compact && (
        <label className="block">
          <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Subtitle / Mode</span>
          <input
            type="text"
            value={selectedNode.data.subtitle}
            onChange={(e) => onUpdateData(selectedNode.id, { subtitle: e.target.value })}
            className="w-full px-2.5 py-1.5 text-[11.5px] border border-slate-200 rounded-[6px] bg-white focus:outline-none focus:border-[#C51A4A]"
          />
        </label>
      )}

      {selectedNode.data.pioProgram && (
        <>
          <label className="block">
            <span className="block text-[10.5px] font-medium text-slate-600 mb-1">PIO Block</span>
            <select
              value={selectedNode.data.properties.pioBlock || selectedNode.data.pioProgram.pioBlock}
              onChange={(e) => onUpdateProperty(selectedNode.id, 'pioBlock', e.target.value)}
              className="w-full px-2.5 py-1.5 font-mono text-[11px] border border-slate-200 rounded-[6px] bg-white focus:outline-none focus:border-[#C51A4A]"
            >
              <option value="PIO0">PIO0</option>
              <option value="PIO1">PIO1</option>
              <option value="PIO2">PIO2</option>
            </select>
          </label>

          <label className="block">
            <span className="block text-[10.5px] font-medium text-slate-600 mb-1">State Machine</span>
            <select
              value={selectedNode.data.properties.stateMachine || selectedNode.data.pioProgram.stateMachine}
              onChange={(e) => onUpdateProperty(selectedNode.id, 'stateMachine', e.target.value)}
              className="w-full px-2.5 py-1.5 font-mono text-[11px] border border-slate-200 rounded-[6px] bg-white focus:outline-none focus:border-[#C51A4A]"
            >
              <option value="SM0">SM0</option>
              <option value="SM1">SM1</option>
              <option value="SM2">SM2</option>
              <option value="SM3">SM3</option>
            </select>
          </label>

          <label className="block">
            <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Clock Div</span>
            <input
              type="number"
              min={1}
              max={65535}
              step={0.25}
              value={selectedNode.data.properties.clockDiv ?? selectedNode.data.pioProgram.clockDiv}
              onChange={(e) => onUpdateProperty(selectedNode.id, 'clockDiv', Math.max(1, Number(e.target.value) || 1))}
              className="w-full px-2.5 py-1.5 font-mono text-[11px] border border-slate-200 rounded-[6px] bg-white focus:outline-none focus:border-[#C51A4A]"
            />
          </label>

          <label className="block">
            <span className="block text-[10.5px] font-medium text-slate-600 mb-1">FIFO Join</span>
            <select
              value={selectedNode.data.properties.fifoJoin || selectedNode.data.pioProgram.fifoJoin}
              onChange={(e) => onUpdateProperty(selectedNode.id, 'fifoJoin', e.target.value)}
              className="w-full px-2.5 py-1.5 font-mono text-[11px] border border-slate-200 rounded-[6px] bg-white focus:outline-none focus:border-[#C51A4A]"
            >
              <option value="NONE">NONE</option>
              <option value="TX">TX</option>
              <option value="RX">RX</option>
            </select>
          </label>

          <button
            type="button"
            onClick={() => onOpenPio(selectedNode.id)}
            className="w-full flex items-center justify-center gap-1.5 py-1.5 bg-[#FCE7ED] hover:bg-[#FBCFE8] text-[#881337] font-semibold text-[11.5px] rounded-[6px] border border-[#FBCFE8] cursor-pointer"
          >
            <FileCode2 className="w-3.5 h-3.5" />
            <span>Open in Visual PIO Studio</span>
          </button>
        </>
      )}

      {(selectedNode.data.properties.gpio !== undefined || selectedNode.data.shape === 'pin') && (
        <label className="block">
          <span className="flex items-center justify-between text-[10.5px] font-medium text-slate-600 mb-1">
            <span>GPIO Pin Assignment</span>
            {pinoutLocked && (
              <span className="flex items-center gap-1 text-[#C51A4A]">
                <Lock className="w-3 h-3" /> Locked
              </span>
            )}
          </span>
          <select
            disabled={pinoutLocked}
            value={selectedNode.data.properties.gpio ?? 16}
            onChange={(e) => onUpdateProperty(selectedNode.id, 'gpio', Number(e.target.value))}
            className="w-full px-2.5 py-1.5 font-mono text-[11px] border border-slate-200 rounded-[6px] bg-white disabled:bg-slate-100 disabled:text-slate-400"
          >
            {Array.from({ length: 29 }, (_, gp) => (
              <option key={gp} value={gp}>
                GP{gp}
                {gp >= 26 ? ` (ADC${gp - 26})` : ''}
                {gp >= 12 && gp <= 15 ? ` (HSTX${gp - 12})` : ''}
              </option>
            ))}
          </select>
        </label>
      )}

      {!compact && selectedNode.data.shape === 'pin' && (
        <label className="block">
          <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Direction</span>
          <select
            value={selectedNode.data.properties.direction || 'OUT'}
            onChange={(e) => onUpdateProperty(selectedNode.id, 'direction', e.target.value)}
            className="w-full px-2.5 py-1.5 font-mono text-[11px] border border-slate-200 rounded-[6px] bg-white"
          >
            <option value="OUT">Output</option>
            <option value="IN">Input</option>
            <option value="BIDIR">Bidirectional</option>
          </select>
        </label>
      )}

      {selectedNode.data.properties.frequencyLabel !== undefined && (
        <label className="block">
          <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Frequency</span>
          <input
            type="text"
            value={selectedNode.data.properties.frequencyLabel}
            onChange={(e) => onUpdateProperty(selectedNode.id, 'frequencyLabel', e.target.value)}
            className="w-full px-2.5 py-1.5 font-mono text-[11px] border border-slate-200 rounded-[6px] bg-white"
          />
        </label>
      )}

      {!compact && selectedNode.data.properties.dutyCycle !== undefined && (
        <label className="block">
          <div className="flex justify-between text-[10.5px] font-medium text-slate-600 mb-1">
            <span>Duty Cycle</span>
            <span className="font-mono tabular-nums">{selectedNode.data.properties.dutyCycle}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={selectedNode.data.properties.dutyCycle}
            onChange={(e) => onUpdateProperty(selectedNode.id, 'dutyCycle', Number(e.target.value))}
            className="w-full accent-[#C51A4A]"
          />
        </label>
      )}

      {!compact && selectedNode.data.shape === 'lut' && (
        <label className="block">
          <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Truth Table (4 bits)</span>
          <input
            type="text"
            maxLength={4}
            value={selectedNode.data.properties.truthTable || '0110'}
            onChange={(e) => onUpdateProperty(selectedNode.id, 'truthTable', e.target.value.replace(/[^01]/g, ''))}
            className="w-full px-2.5 py-1.5 font-mono text-[11.5px] border border-slate-200 rounded-[6px] bg-white"
          />
        </label>
      )}

      {!compact && (selectedNode.data.shape === 'resistor' || selectedNode.data.shape === 'thermistor') && (
        <label className="block">
          <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Resistance Value</span>
          <input
            type="text"
            value={selectedNode.data.properties.resistanceOhms || '10K'}
            onChange={(e) => onUpdateProperty(selectedNode.id, 'resistanceOhms', e.target.value)}
            className="w-full px-2.5 py-1.5 font-mono text-[11px] border border-slate-200 rounded-[6px] bg-white"
          />
        </label>
      )}

      {!compact && selectedNode.data.shape === 'vref' && (
        <label className="block">
          <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Reference Voltage</span>
          <input
            type="text"
            value={selectedNode.data.properties.voltageRef || '1.024V'}
            onChange={(e) => onUpdateProperty(selectedNode.id, 'voltageRef', e.target.value)}
            className="w-full px-2.5 py-1.5 font-mono text-[11px] border border-slate-200 rounded-[6px] bg-white"
          />
        </label>
      )}
    </div>
  );
}

export function RightInspectorPanel() {
  const [propsExpanded, setPropsExpanded] = useState(true);

  const {
    rightTab,
    nodes,
    selectedNodeId,
    baudRate,
    pinoutLocked,
    serialConnected,
    serialPortLabel,
    telemetrySamples,
    setRightTab,
    setBottomTab,
    setSerialStatus,
    addSerialLine,
    addSystemLog,
    pushTelemetrySample,
    clearTelemetry,
    updateNodeData,
    updateNodeProperty,
    openNodeInPio,
    deleteNode,
  } = useStudioStore();

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) || null;

  const handleConnectWebSerial = async () => {
    if (serialConnected && serialSession.port) {
      try {
        await serialSession.writer?.close();
        await serialSession.port.close?.();
      } catch (err) {
        addSystemLog('warn', `Serial close warning: ${err instanceof Error ? err.message : String(err)}`, 'serial');
      }
      serialSession.port = null;
      serialSession.writer = null;
      setSerialStatus(false, null);
      addSystemLog('info', 'Disconnected Web Serial port.', 'serial');
      return;
    }

    const nav = navigator as Navigator & {
      serial?: {
        requestPort: () => Promise<{
          open: (opts: { baudRate: number }) => Promise<void>;
          readable?: ReadableStream<Uint8Array> | null;
          writable?: WritableStream<Uint8Array> | null;
          close: () => Promise<void>;
        }>;
      };
    };

    if (!nav.serial) {
      setBottomTab('serial');
      addSerialLine('error', 'Web Serial API is not supported in this browser. Use Chrome or Edge over HTTPS/localhost.', 'serial');
      return;
    }

    try {
      const port = await nav.serial.requestPort();
      await port.open({ baudRate });
      serialSession.port = port;
      if (port.writable) {
        serialSession.writer = port.writable.getWriter();
      }
      setSerialStatus(true, `USB CDC @ ${baudRate}`);
      setBottomTab('serial');
      addSerialLine('success', `Connected to Pico 2 Web Serial at ${baudRate} baud.`, 'serial');

      if (port.readable) {
        const reader = port.readable.getReader();
        const decoder = new TextDecoder();
        let partial = '';
        void (async () => {
          try {
            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              partial += decoder.decode(value, { stream: true });
              const lines = partial.split(/\r?\n/);
              partial = lines.pop() || '';
              for (const line of lines) {
                if (!line.trim()) continue;
                const sample = parseTelemetryLine(line);
                if (sample) {
                  pushTelemetrySample(sample);
                } else {
                  addSerialLine('info', line, 'pico2');
                }
              }
            }
          } catch (readErr) {
            addSerialLine('error', `Serial read stopped: ${readErr instanceof Error ? readErr.message : String(readErr)}`, 'serial');
            setSerialStatus(false, null);
          } finally {
            reader.releaseLock();
          }
        })();
      }
    } catch (err) {
      addSystemLog('warn', err instanceof Error ? err.message : 'Serial port selection canceled.', 'serial');
    }
  };

  return (
    <aside className="w-[264px] bg-white border-l border-slate-200 flex flex-col shrink-0 overflow-hidden">
      {/* Dual-Tab Header matching mockup */}
      <div className="h-[38px] border-b border-slate-200 grid grid-cols-2 shrink-0 bg-white">
        <button
          type="button"
          onClick={() => setRightTab('probe')}
          className={`flex items-center justify-center gap-1.5 text-[11.5px] font-medium border-b-2 transition-colors cursor-pointer ${
            rightTab === 'probe'
              ? 'border-[#C51A4A] text-[#C51A4A] font-semibold'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <Activity className="w-3.5 h-3.5" />
          <span>Live Probe</span>
        </button>
        <button
          type="button"
          onClick={() => setRightTab('properties')}
          className={`flex items-center justify-center gap-1.5 text-[11.5px] font-medium border-b-2 transition-colors cursor-pointer ${
            rightTab === 'properties'
              ? 'border-[#C51A4A] text-[#C51A4A] font-semibold'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>Block Properties</span>
        </button>
      </div>

      {/* Inspector Content */}
      <div className="flex-1 overflow-y-auto flex flex-col">
        {rightTab === 'probe' && (
          <>
            {/* Top: Live Logic Analyzer / Telemetry Card */}
            <div className="p-3 space-y-2.5 border-b border-slate-200 shrink-0">
              <div>
                <h3 className="font-display text-[12px] font-bold text-slate-900">
                  Live Logic Analyzer / Telemetry
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {serialConnected ? `Active: ${serialPortLabel}` : 'Web Serial hardware telemetry capture'}
                </p>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleConnectWebSerial()}
                  className={`flex-1 flex items-center justify-center gap-1.5 h-[30px] px-2.5 text-[11.5px] font-semibold rounded-[6px] transition-colors cursor-pointer shadow-xs ${
                    serialConnected
                      ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                      : 'bg-[#C51A4A] hover:bg-[#9E143B] text-white'
                  }`}
                >
                  {serialConnected ? <Usb className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
                  <span>{serialConnected ? 'Disconnect USB' : 'Connect Pico 2 (USB)'}</span>
                </button>
                <button
                  type="button"
                  onClick={clearTelemetry}
                  disabled={telemetrySamples.length === 0}
                  title="Clear captured telemetry buffer"
                  className="w-[30px] h-[30px] flex items-center justify-center border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 rounded-[6px] cursor-pointer disabled:opacity-40"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>

              <RealLogicTraceView samples={telemetrySamples} connected={serialConnected} />
            </div>

            {/* Bottom: Stacked Collapsible Component Properties (exact mockup layout) */}
            <div className="flex-1 flex flex-col min-h-0">
              <button
                type="button"
                onClick={() => setPropsExpanded((v) => !v)}
                className="px-3 py-2.5 flex items-center justify-between text-[12px] font-display font-bold text-slate-900 hover:bg-slate-50 cursor-pointer shrink-0"
              >
                <span>Component Properties</span>
                {propsExpanded ? (
                  <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
                )}
              </button>

              {propsExpanded && (
                <div className="px-3 pb-3 flex-1 overflow-y-auto">
                  <ComponentPropertiesForm
                    selectedNode={selectedNode}
                    compact
                    pinoutLocked={pinoutLocked}
                    onUpdateData={updateNodeData}
                    onUpdateProperty={updateNodeProperty}
                    onOpenPio={openNodeInPio}
                    onDelete={deleteNode}
                  />
                </div>
              )}
            </div>
          </>
        )}

        {rightTab === 'properties' && (
          <div className="p-3">
            <ComponentPropertiesForm
              selectedNode={selectedNode}
              pinoutLocked={pinoutLocked}
              onUpdateData={updateNodeData}
              onUpdateProperty={updateNodeProperty}
              onOpenPio={openNodeInPio}
              onDelete={deleteNode}
            />
          </div>
        )}
      </div>
    </aside>
  );
}
