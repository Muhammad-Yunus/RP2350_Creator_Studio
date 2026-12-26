import { useMemo, useState } from 'react';
import { Activity, Binary, Download, Zap } from 'lucide-react';
import type { TelemetryChannelMeta, TelemetrySample } from '../../shared/types.ts';
import type { ParsedTelemetryFrame } from '../utils/telemetryParser.ts';
import type {
  AnalogTriggerMode,
  DecodedEvent,
  DecoderConfig,
  DecoderProtocol,
  DigitalTriggerMode,
  TriggerAction,
  TriggerConfig,
  TriggerEvent,
} from '../utils/probeEngine.ts';

const CHANNEL_PALETTE = [
  '#F59E0B',
  '#38BDF8',
  '#34D399',
  '#A78BFA',
  '#FB7185',
  '#2DD4BF',
  '#FACC15',
  '#60A5FA',
];

const VREF_PRESETS = [3.3, 3.0, 2.5, 2.048, 1.25];
const DEPTH_OPTIONS = [250, 1000, 2500, 5000];

const FORMAT_LABELS: Record<ParsedTelemetryFrame['sourceFormat'], string> = {
  keyvalue: 'key:value',
  adc_eq: 'ADC=',
  raw: 'raw CSV',
  legacy_tel: 'legacy TEL',
};

type ProbeSubTab = 'metrics' | 'trigger' | 'decode';

const FIELD_CLS =
  'w-full px-2 py-1 font-mono text-[10.5px] border border-slate-200 rounded-[5px] bg-white focus:outline-none focus:border-[#C51A4A] disabled:bg-slate-100 disabled:text-slate-400';

interface LiveProbeAnalyticsProps {
  samples: TelemetrySample[];
  channels: TelemetryChannelMeta[];
  parserFormat: ParsedTelemetryFrame['sourceFormat'] | null;
  vrefVolts: number;
  onChangeVref: (v: number) => void;
  dotMode: 'auto' | 'on' | 'off';
  onChangeDotMode: (m: 'auto' | 'on' | 'off') => void;
  captureDepth: number;
  onChangeCaptureDepth: (d: number) => void;
  triggerConfig: TriggerConfig;
  onChangeTrigger: (cfg: TriggerConfig) => void;
  triggerEvents: TriggerEvent[];
  decoderConfig: DecoderConfig;
  onChangeDecoder: (cfg: DecoderConfig) => void;
  decodedEvents: DecodedEvent[];
  onJumpToTick?: (tick: number) => void;
  projectSlug: string;
}

export function LiveProbeAnalytics({
  samples,
  channels,
  parserFormat,
  vrefVolts,
  onChangeVref,
  dotMode,
  onChangeDotMode,
  captureDepth,
  onChangeCaptureDepth,
  triggerConfig,
  onChangeTrigger,
  triggerEvents,
  decoderConfig,
  onChangeDecoder,
  decodedEvents,
  onJumpToTick,
  projectSlug,
}: LiveProbeAnalyticsProps) {
  const [subTab, setSubTab] = useState<ProbeSubTab>('metrics');

  const digitalChannels = useMemo(() => channels.filter((c) => c.kind === 'digital'), [channels]);
  const triggerChannel = useMemo(
    () => channels.find((c) => c.key === triggerConfig.channelKey) || channels[0] || null,
    [channels, triggerConfig.channelKey],
  );

  const sampleRateHz = useMemo(() => {
    if (samples.length < 2) return null;
    const recent = samples.slice(-Math.min(60, samples.length));
    const dtMs = recent[recent.length - 1].ts - recent[0].ts;
    if (dtMs <= 0) return null;
    return ((recent.length - 1) * 1000) / dtMs;
  }, [samples]);

  const metrics = useMemo(() => {
    return channels.map((ch, idx) => {
      const color = CHANNEL_PALETTE[idx % CHANNEL_PALETTE.length];
      if (ch.kind === 'analog') {
        const vals: number[] = [];
        let min = Infinity;
        let max = -Infinity;
        let sum = 0;
        let maxIdx = -1;
        for (let i = 0; i < samples.length; i++) {
          const v = samples[i].values[ch.key];
          if (v === undefined) continue;
          vals.push(v);
          if (v < min) min = v;
          if (v > max) {
            max = v;
            maxIdx = i;
          }
          sum += v;
        }
        const avg = vals.length > 0 ? sum / vals.length : 0;
        let variance = 0;
        for (const v of vals) {
          const d = v - avg;
          variance += d * d;
        }
        const rms = vals.length > 0 ? Math.sqrt(variance / vals.length) : 0;
        const cur = vals.length > 0 ? vals[vals.length - 1] : null;
        const isVoltScale = vals.length > 0 && max <= 5.5 && vals.some((v) => !Number.isInteger(v));
        return {
          ch,
          color,
          kind: 'analog' as const,
          cur,
          min: vals.length > 0 ? min : 0,
          max: vals.length > 0 ? max : 0,
          pkPk: vals.length > 0 ? max - min : 0,
          avg,
          rms,
          peakTick: maxIdx >= 0 ? samples[maxIdx].tick : null,
          isVoltScale,
        };
      }

      let highCount = 0;
      let rising = 0;
      let falling = 0;
      let total = 0;
      let prev: number | null = null;
      const risingTs: number[] = [];
      for (const s of samples) {
        const raw = s.values[ch.key];
        if (raw === undefined) continue;
        const bit = raw ? 1 : 0;
        total++;
        if (bit) highCount++;
        if (prev !== null && bit !== prev) {
          if (bit === 1) {
            rising++;
            risingTs.push(s.ts);
          } else {
            falling++;
          }
        }
        prev = bit;
      }
      let freqHz: number | null = null;
      if (risingTs.length >= 2) {
        const spanMs = risingTs[risingTs.length - 1] - risingTs[0];
        if (spanMs > 0) freqHz = ((risingTs.length - 1) * 1000) / spanMs;
      }
      return {
        ch,
        color,
        kind: 'digital' as const,
        cur: prev,
        dutyPct: total > 0 ? (highCount / total) * 100 : 0,
        rising,
        falling,
        freqHz,
      };
    });
  }, [channels, samples]);

  const toVoltStr = (raw: number, isVoltScale = false): string => {
    const v = isVoltScale ? raw : (raw * vrefVolts) / 4095;
    return `${v.toFixed(2)}V`;
  };

  const csvEscape = (value: unknown): string => `"${String(value).replace(/"/g, '""')}"`;

  const handleExportCsv = () => {
    if (samples.length === 0 || channels.length === 0) return;
    const header = ['timestamp_ms', 'tick', ...channels.map((c) => c.key)].join(',');
    const rows = samples.map((s) =>
      [s.ts, s.tick, ...channels.map((c) => (s.values[c.key] !== undefined ? s.values[c.key] : ''))].join(','),
    );
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${projectSlug || 'pico2'}_capture.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportEvents = () => {
    const rows: string[] = ['kind,tick,timestamp_ms,label,detail'];
    for (const ev of decodedEvents) {
      rows.push(`decode:${ev.kind},${ev.tick},${ev.ts},${csvEscape(ev.label)},${csvEscape(ev.detail)}`);
    }
    for (const ev of triggerEvents) {
      rows.push(`trigger,${ev.tick},${ev.ts},${csvEscape(ev.summary)},${csvEscape(ev.value)}`);
    }
    if (rows.length <= 1) return;
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${projectSlug || 'pico2'}_events.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const hasEvents = decodedEvents.length > 0 || triggerEvents.length > 0;

  return (
    <div className="flex-1 flex flex-col min-h-0">
      {/* Sub-navigation bar */}
      <div className="grid grid-cols-3 border-b border-slate-200 bg-slate-50/60 shrink-0 text-[10.5px] font-medium">
        <button
          type="button"
          onClick={() => setSubTab('metrics')}
          className={`flex items-center justify-center gap-1 py-1.5 border-b-2 cursor-pointer transition-colors ${
            subTab === 'metrics'
              ? 'border-[#C51A4A] text-[#C51A4A] bg-white font-semibold'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <Activity className="w-3 h-3" />
          <span>Metrics</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('trigger')}
          className={`flex items-center justify-center gap-1 py-1.5 border-b-2 cursor-pointer transition-colors ${
            subTab === 'trigger'
              ? 'border-[#C51A4A] text-[#C51A4A] bg-white font-semibold'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <Zap className="w-3 h-3" />
          <span>Trigger</span>
          {triggerEvents.length > 0 && (
            <span className="font-mono text-[9px] text-[#C51A4A] tabular-nums">{triggerEvents.length}</span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setSubTab('decode')}
          className={`flex items-center justify-center gap-1 py-1.5 border-b-2 cursor-pointer transition-colors ${
            subTab === 'decode'
              ? 'border-[#C51A4A] text-[#C51A4A] bg-white font-semibold'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <Binary className="w-3 h-3" />
          <span>Decode</span>
          {decodedEvents.length > 0 && (
            <span className="font-mono text-[9px] text-sky-700 tabular-nums">{decodedEvents.length}</span>
          )}
        </button>
      </div>

      {/* Scrollable Tab Body */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {/* --- METRICS TAB --- */}
        {subTab === 'metrics' && (
          <>
            <div className="flex items-center justify-between gap-2 font-mono text-[9.5px] tabular-nums text-slate-500">
              <span>{parserFormat ? `Parser: ${FORMAT_LABELS[parserFormat]}` : 'Parser: auto-detect'}</span>
              <span>{sampleRateHz !== null ? `${sampleRateHz.toFixed(1)} S/s` : `${samples.length} pts`}</span>
            </div>

            {metrics.length === 0 ? (
              <div className="px-2.5 py-2.5 rounded-[6px] border border-dashed border-slate-200 bg-slate-50/70 text-[10.5px] text-slate-500 leading-relaxed">
                Live measurements for analog (<span className="font-mono text-slate-700">min/max/pk-pk/RMS</span>) and
                digital (<span className="font-mono text-slate-700">duty/edges/freq</span>) signals appear automatically
                once serial data streams in.
              </div>
            ) : (
              <div className="space-y-2">
                {metrics.map((m) =>
                  m.kind === 'analog' ? (
                    <div
                      key={m.ch.key}
                      className="p-2 rounded-[6px] border border-slate-200 bg-slate-50/70 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ background: m.color }} />
                          <span className="font-mono text-[10.5px] font-semibold text-slate-800 truncate">
                            {m.ch.label}
                          </span>
                          {m.ch.pin && <span className="font-mono text-[9px] text-slate-500">{m.ch.pin}</span>}
                        </div>
                        <span className="font-mono text-[10px] font-bold text-slate-900 tabular-nums shrink-0">
                          {m.cur !== null ? `${m.isVoltScale ? m.cur.toFixed(2) : Math.round(m.cur)} (${toVoltStr(m.cur, m.isVoltScale)})` : '—'}
                        </span>
                      </div>
                      <div className="grid grid-cols-4 gap-1 font-mono text-[9.5px] tabular-nums">
                        <div className="bg-white border border-slate-200/80 rounded-[4px] px-1.5 py-1">
                          <div className="text-[8px] text-slate-400">MIN</div>
                          <div className="font-semibold text-slate-800">{Math.round(m.min)}</div>
                        </div>
                        <div className="bg-white border border-slate-200/80 rounded-[4px] px-1.5 py-1">
                          <div className="text-[8px] text-slate-400">MAX</div>
                          <div className="font-semibold text-slate-800">{Math.round(m.max)}</div>
                        </div>
                        <div className="bg-white border border-slate-200/80 rounded-[4px] px-1.5 py-1">
                          <div className="text-[8px] text-slate-400">PK-PK</div>
                          <div className="font-semibold text-slate-800">{Math.round(m.pkPk)}</div>
                        </div>
                        <div className="bg-white border border-slate-200/80 rounded-[4px] px-1.5 py-1">
                          <div className="text-[8px] text-slate-400">AVG</div>
                          <div className="font-semibold text-slate-800">{Math.round(m.avg)}</div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between font-mono text-[9px] text-slate-500 tabular-nums">
                        <span>
                          σ {m.rms.toFixed(1)} · Vpp {toVoltStr(m.pkPk, m.isVoltScale)}
                        </span>
                        {m.peakTick !== null && <span>peak #{m.peakTick}</span>}
                      </div>
                    </div>
                  ) : (
                    <div
                      key={m.ch.key}
                      className="p-2 rounded-[6px] border border-slate-200 bg-slate-50/70 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ background: m.color }} />
                          <span className="font-mono text-[10.5px] font-semibold text-slate-800 truncate">
                            {m.ch.label}
                          </span>
                          {m.ch.pin && <span className="font-mono text-[9px] text-slate-500">{m.ch.pin}</span>}
                        </div>
                        <span
                          className={`font-mono text-[10px] font-bold tabular-nums ${
                            m.cur ? 'text-emerald-700' : 'text-slate-500'
                          }`}
                        >
                          {m.cur === null ? '—' : m.cur ? 'HIGH' : 'LOW'}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1 font-mono text-[9.5px] tabular-nums">
                        <div className="bg-white border border-slate-200/80 rounded-[4px] px-1.5 py-1">
                          <div className="text-[8px] text-slate-400">DUTY</div>
                          <div className="font-semibold text-slate-800">{m.dutyPct.toFixed(0)}%</div>
                        </div>
                        <div className="bg-white border border-slate-200/80 rounded-[4px] px-1.5 py-1">
                          <div className="text-[8px] text-slate-400">EDGES</div>
                          <div className="font-semibold text-slate-800">
                            ↑{m.rising} ↓{m.falling}
                          </div>
                        </div>
                        <div className="bg-white border border-slate-200/80 rounded-[4px] px-1.5 py-1">
                          <div className="text-[8px] text-slate-400">FREQ</div>
                          <div className="font-semibold text-slate-800">
                            {m.freqHz !== null ? `${m.freqHz.toFixed(1)}Hz` : '—'}
                          </div>
                        </div>
                      </div>
                    </div>
                  ),
                )}
              </div>
            )}

            {/* Display Calibration */}
            <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-slate-200/80">
              <label className="block">
                <span className="block text-[10px] font-medium text-slate-600 mb-1">Analog Vref</span>
                <select
                  value={String(vrefVolts)}
                  onChange={(e) => onChangeVref(Number(e.target.value))}
                  className={FIELD_CLS}
                >
                  {VREF_PRESETS.map((v) => (
                    <option key={v} value={String(v)}>
                      {v.toFixed(v === 2.048 ? 3 : 2)} V
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="block text-[10px] font-medium text-slate-600 mb-1">Sample Dots</span>
                <select
                  value={dotMode}
                  onChange={(e) => onChangeDotMode(e.target.value as 'auto' | 'on' | 'off')}
                  className={FIELD_CLS}
                >
                  <option value="auto">Auto</option>
                  <option value="on">Always On</option>
                  <option value="off">Off</option>
                </select>
              </label>
            </div>
          </>
        )}

        {/* --- TRIGGER TAB (Universal Digital & Analog Event Detector) --- */}
        {subTab === 'trigger' && (
          <>
            <label className="flex items-center justify-between px-2.5 py-1.5 rounded-[6px] border border-slate-200 bg-slate-50/80 cursor-pointer">
              <span className="text-[11px] font-semibold text-slate-800">Enable Trigger Detector</span>
              <input
                type="checkbox"
                checked={triggerConfig.enabled}
                onChange={(e) =>
                  onChangeTrigger({
                    ...triggerConfig,
                    enabled: e.target.checked,
                    channelKey: triggerConfig.channelKey || channels[0]?.key || '',
                  })
                }
                className="accent-[#C51A4A]"
              />
            </label>

            <div className="space-y-2">
              <label className="block">
                <span className="block text-[10px] font-medium text-slate-600 mb-1">Target Channel</span>
                <select
                  value={triggerChannel?.key || ''}
                  disabled={channels.length === 0}
                  onChange={(e) => onChangeTrigger({ ...triggerConfig, channelKey: e.target.value })}
                  className={FIELD_CLS}
                >
                  {channels.length === 0 ? (
                    <option value="">Awaiting serial channels...</option>
                  ) : (
                    channels.map((ch) => (
                      <option key={ch.key} value={ch.key}>
                        {ch.label}
                        {ch.pin ? ` [${ch.pin}]` : ''} ({ch.kind})
                      </option>
                    ))
                  )}
                </select>
              </label>

              {triggerChannel?.kind === 'digital' ? (
                <label className="block">
                  <span className="block text-[10px] font-medium text-slate-600 mb-1">Edge Condition</span>
                  <select
                    value={triggerConfig.digitalMode}
                    onChange={(e) =>
                      onChangeTrigger({ ...triggerConfig, digitalMode: e.target.value as DigitalTriggerMode })
                    }
                    className={FIELD_CLS}
                  >
                    <option value="rising">Rising Edge (0 → 1)</option>
                    <option value="falling">Falling Edge (1 → 0)</option>
                    <option value="both">Any Edge (0 ↔ 1)</option>
                  </select>
                </label>
              ) : (
                <>
                  <label className="block">
                    <span className="block text-[10px] font-medium text-slate-600 mb-1">Analog Condition</span>
                    <select
                      value={triggerConfig.analogMode}
                      onChange={(e) =>
                        onChangeTrigger({ ...triggerConfig, analogMode: e.target.value as AnalogTriggerMode })
                      }
                      className={FIELD_CLS}
                    >
                      <option value="cross_up">Crosses Above Threshold (↗)</option>
                      <option value="cross_down">Crosses Below Threshold (↘)</option>
                      <option value="delta_spike">Step / Spike Delta (|Δ| ≥ level)</option>
                    </select>
                  </label>
                  <div className="p-2 rounded-[6px] border border-slate-200 bg-slate-50/70 space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-600">
                      <span>{triggerConfig.analogMode === 'delta_spike' ? 'Min Delta' : 'Threshold'}</span>
                      <span>
                        {triggerConfig.threshold} ({toVoltStr(triggerConfig.threshold)})
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={1}
                        max={4095}
                        step={16}
                        value={triggerConfig.threshold}
                        onChange={(e) => onChangeTrigger({ ...triggerConfig, threshold: Number(e.target.value) })}
                        className="flex-1 h-1.5 accent-[#C51A4A] cursor-pointer"
                      />
                      <input
                        type="number"
                        min={1}
                        max={4095}
                        value={triggerConfig.threshold}
                        onChange={(e) =>
                          onChangeTrigger({
                            ...triggerConfig,
                            threshold: Math.max(1, Math.min(4095, Number(e.target.value) || 1)),
                          })
                        }
                        className="w-[54px] px-1.5 py-0.5 font-mono text-[10px] border border-slate-200 rounded-[4px] bg-white text-right tabular-nums"
                      />
                    </div>
                  </div>
                </>
              )}

              <label className="block">
                <span className="block text-[10px] font-medium text-slate-600 mb-1">On Trigger Action</span>
                <select
                  value={triggerConfig.action}
                  onChange={(e) => onChangeTrigger({ ...triggerConfig, action: e.target.value as TriggerAction })}
                  className={FIELD_CLS}
                >
                  <option value="mark">Mark Events (Continuous)</option>
                  <option value="hold">Single-Shot Hold (Auto-Pause)</option>
                </select>
              </label>
            </div>

            {/* Trigger Event Log */}
            <div className="space-y-1 pt-1 border-t border-slate-200/80">
              <div className="flex items-center justify-between text-[10px] font-semibold text-slate-700">
                <span>Detected Events</span>
                <span className="font-mono text-[9.5px] text-slate-500 tabular-nums">{triggerEvents.length}</span>
              </div>
              {triggerEvents.length === 0 ? (
                <div className="px-2 py-2 rounded-[5px] border border-dashed border-slate-200 text-[10px] text-slate-500">
                  {triggerConfig.enabled
                    ? 'Armed — waiting for matching condition.'
                    : 'Enable trigger to detect edges, crossings, or spikes.'}
                </div>
              ) : (
                <div className="max-h-[150px] overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-[5px] bg-white font-mono text-[10px] tabular-nums">
                  {triggerEvents
                    .slice()
                    .reverse()
                    .slice(0, 40)
                    .map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => onJumpToTick?.(ev.tick)}
                        className="w-full px-2 py-1 flex items-center justify-between gap-2 hover:bg-slate-50 text-left cursor-pointer"
                      >
                        <span className="text-[#C51A4A] font-semibold truncate">{ev.summary}</span>
                        <span className="text-slate-400 shrink-0">#{ev.tick}</span>
                      </button>
                    ))}
                </div>
              )}
            </div>
          </>
        )}

        {/* --- DECODE TAB (Protocol Decoders & Event Collector) --- */}
        {subTab === 'decode' && (
          <>
            <label className="block">
              <span className="block text-[10px] font-medium text-slate-600 mb-1">Protocol Decoder</span>
              <select
                value={decoderConfig.protocol}
                onChange={(e) =>
                  onChangeDecoder({
                    ...decoderConfig,
                    protocol: e.target.value as DecoderProtocol,
                    primaryKey: decoderConfig.primaryKey || digitalChannels[0]?.key || '',
                    secondaryKey: decoderConfig.secondaryKey || digitalChannels[1]?.key || '',
                  })
                }
                className={FIELD_CLS}
              >
                <option value="none">Off</option>
                <option value="uart">UART (Async Serial)</option>
                <option value="spi">SPI (Sync Serial)</option>
                <option value="i2c">I2C (2-Wire SDA/SCL)</option>
                <option value="pwm">PWM (Duty &amp; Period)</option>
                <option value="parallel">Parallel Digital Bus</option>
              </select>
            </label>

            {decoderConfig.protocol !== 'none' && digitalChannels.length === 0 && (
              <div className="px-2.5 py-2 rounded-[5px] border border-amber-200 bg-amber-50 text-[10px] text-amber-800 leading-relaxed">
                No digital channels in current stream yet. Protocol decoders analyze digital logic signals (e.g.{' '}
                <span className="font-mono">SDA/SCL</span>, <span className="font-mono">SCK/MOSI</span>,{' '}
                <span className="font-mono">TX/RX</span>, <span className="font-mono">PWM</span>).
              </div>
            )}

            {decoderConfig.protocol !== 'none' && digitalChannels.length > 0 && (
              <div className="space-y-1.5">
                {decoderConfig.protocol !== 'parallel' && (
                  <label className="block">
                    <span className="block text-[10px] font-medium text-slate-600 mb-1">
                      {decoderConfig.protocol === 'i2c'
                        ? 'SDA Line'
                        : decoderConfig.protocol === 'spi'
                          ? 'MOSI / MISO Line'
                          : decoderConfig.protocol === 'uart'
                            ? 'RX / TX Line'
                            : 'Signal Line'}
                    </span>
                    <select
                      value={decoderConfig.primaryKey || digitalChannels[0]?.key || ''}
                      onChange={(e) => onChangeDecoder({ ...decoderConfig, primaryKey: e.target.value })}
                      className={FIELD_CLS}
                    >
                      {digitalChannels.map((ch) => (
                        <option key={ch.key} value={ch.key}>
                          {ch.label}
                          {ch.pin ? ` [${ch.pin}]` : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {(decoderConfig.protocol === 'i2c' || decoderConfig.protocol === 'spi') && (
                  <label className="block">
                    <span className="block text-[10px] font-medium text-slate-600 mb-1">
                      {decoderConfig.protocol === 'i2c' ? 'SCL Clock Line' : 'SCK Clock Line'}
                    </span>
                    <select
                      value={decoderConfig.secondaryKey || digitalChannels[1]?.key || ''}
                      disabled={digitalChannels.length < 2}
                      onChange={(e) => onChangeDecoder({ ...decoderConfig, secondaryKey: e.target.value })}
                      className={FIELD_CLS}
                    >
                      {digitalChannels.length < 2 ? (
                        <option value="">Need a 2nd digital channel</option>
                      ) : (
                        digitalChannels.map((ch) => (
                          <option key={ch.key} value={ch.key}>
                            {ch.label}
                            {ch.pin ? ` [${ch.pin}]` : ''}
                          </option>
                        ))
                      )}
                    </select>
                  </label>
                )}

                {decoderConfig.protocol === 'spi' && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="block">
                      <span className="block text-[10px] font-medium text-slate-600 mb-1">SPI Mode</span>
                      <select
                        value={String(decoderConfig.spiMode)}
                        onChange={(e) =>
                          onChangeDecoder({ ...decoderConfig, spiMode: Number(e.target.value) as 0 | 1 | 2 | 3 })
                        }
                        className={FIELD_CLS}
                      >
                        <option value="0">Mode 0 (0,0)</option>
                        <option value="1">Mode 1 (0,1)</option>
                        <option value="2">Mode 2 (1,0)</option>
                        <option value="3">Mode 3 (1,1)</option>
                      </select>
                    </label>
                    <label className="block">
                      <span className="block text-[10px] font-medium text-slate-600 mb-1">CS (Optional)</span>
                      <select
                        value={decoderConfig.csKey}
                        onChange={(e) => onChangeDecoder({ ...decoderConfig, csKey: e.target.value })}
                        className={FIELD_CLS}
                      >
                        <option value="">Always Active</option>
                        {digitalChannels.map((ch) => (
                          <option key={ch.key} value={ch.key}>
                            {ch.pin || ch.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                )}

                {(decoderConfig.protocol === 'uart' || decoderConfig.protocol === 'spi') && (
                  <label className="block">
                    <span className="block text-[10px] font-medium text-slate-600 mb-1">Bit Order</span>
                    <select
                      value={decoderConfig.bitOrder}
                      onChange={(e) =>
                        onChangeDecoder({ ...decoderConfig, bitOrder: e.target.value as 'lsb' | 'msb' })
                      }
                      className={FIELD_CLS}
                    >
                      <option value="lsb">LSB First</option>
                      <option value="msb">MSB First</option>
                    </select>
                  </label>
                )}
              </div>
            )}

            {/* Decoded Frames Table */}
            <div className="space-y-1 pt-1 border-t border-slate-200/80">
              <div className="flex items-center justify-between text-[10px] font-semibold text-slate-700">
                <span>Decoded Frames</span>
                <span className="font-mono text-[9.5px] text-slate-500 tabular-nums">{decodedEvents.length}</span>
              </div>
              {decoderConfig.protocol === 'none' ? (
                <div className="px-2 py-2 rounded-[5px] border border-dashed border-slate-200 text-[10px] text-slate-500">
                  Pick a decoder above to parse UART bytes, SPI transfers, I2C frames, PWM cycles, or parallel bus
                  values.
                </div>
              ) : decodedEvents.length === 0 ? (
                <div className="px-2 py-2 rounded-[5px] border border-dashed border-slate-200 text-[10px] text-slate-500">
                  Waiting for complete {decoderConfig.protocol.toUpperCase()} transitions in captured buffer...
                </div>
              ) : (
                <div className="max-h-[160px] overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-[5px] bg-white font-mono text-[10px] tabular-nums">
                  {decodedEvents
                    .slice()
                    .reverse()
                    .slice(0, 60)
                    .map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => onJumpToTick?.(ev.tick)}
                        className="w-full px-2 py-1 flex items-center justify-between gap-2 hover:bg-slate-50 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-bold shrink-0" style={{ color: ev.color }}>
                            {ev.label}
                          </span>
                          <span className="text-slate-500 truncate">{ev.detail}</span>
                        </div>
                        <span className="text-slate-400 shrink-0">#{ev.tick}</span>
                      </button>
                    ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Persistent Collector / Export Bar */}
      <div className="px-3 py-2 border-t border-slate-200 bg-slate-50/70 space-y-1.5 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-medium text-slate-600">Capture Depth</span>
          <select
            value={String(captureDepth)}
            onChange={(e) => onChangeCaptureDepth(Number(e.target.value))}
            className="px-1.5 py-0.5 font-mono text-[10px] border border-slate-200 rounded-[4px] bg-white focus:outline-none focus:border-[#C51A4A]"
          >
            {DEPTH_OPTIONS.map((d) => (
              <option key={d} value={String(d)}>
                {d} pts
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={samples.length === 0}
            className="h-[26px] flex items-center justify-center gap-1 rounded-[5px] border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-medium text-[10.5px] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Download className="w-3 h-3 text-slate-500" />
            <span>Raw CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportEvents}
            disabled={!hasEvents}
            className="h-[26px] flex items-center justify-center gap-1 rounded-[5px] border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-medium text-[10.5px] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Download className="w-3 h-3 text-slate-500" />
            <span>Events CSV</span>
          </button>
        </div>
      </div>
    </div>
  );
}
