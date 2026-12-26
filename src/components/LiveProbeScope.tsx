import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { TelemetryChannelMeta, TelemetrySample } from '../../shared/types.ts';
import type { DecodedEvent, TriggerConfig, TriggerEvent } from '../utils/probeEngine.ts';

const CHANNEL_PALETTE = [
  '#F59E0B', // amber
  '#38BDF8', // sky
  '#34D399', // emerald
  '#A78BFA', // violet
  '#FB7185', // rose
  '#2DD4BF', // teal
  '#FACC15', // yellow
  '#60A5FA', // blue
];

const WINDOW_SIZES = [16, 24, 40, 60, 100, 160, 250, 400, 600, 1000];

function formatAnalogVal(raw: number, unit: 'raw' | 'volt', vrefVolts: number): string {
  if (unit === 'volt') {
    const v = raw <= 5 ? raw : (raw * vrefVolts) / 4095;
    return `${v.toFixed(2)}V`;
  }
  return Number.isInteger(raw) ? String(raw) : raw.toFixed(2);
}

function niceAnalogBounds(
  values: number[],
  scaleMode: 'fixed12' | 'auto',
  unit: 'raw' | 'volt',
  vrefVolts: number,
): { min: number; max: number } {
  if (scaleMode === 'fixed12') {
    return unit === 'volt' ? { min: 0, max: vrefVolts } : { min: 0, max: 4095 };
  }
  if (values.length === 0) {
    return unit === 'volt' ? { min: 0, max: vrefVolts } : { min: 0, max: 4095 };
  }
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of values) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  if (lo === hi) {
    const pad = unit === 'volt' ? 0.25 : 64;
    return {
      min: Math.max(0, lo - pad),
      max: unit === 'volt' ? Math.min(3.3, hi + pad) : Math.max(lo + pad, Math.min(4095, hi + pad)),
    };
  }
  const span = hi - lo;
  const pad = span * 0.12;
  return { min: Math.max(0, lo - pad), max: hi + pad };
}

interface ScopeInnerProps {
  samples: TelemetrySample[];
  channels: TelemetryChannelMeta[];
  connected: boolean;
  expanded: boolean;
  vrefVolts: number;
  triggerConfig?: TriggerConfig;
  triggerEvents?: TriggerEvent[];
  decodedEvents?: DecodedEvent[];
  jumpToTickReq?: { tick: number; nonce: number } | null;
  dotMode: 'auto' | 'on' | 'off';
  onToggleExpand: () => void;
  onClear?: () => void;
}

function ScopeSurface({
  samples,
  channels,
  connected,
  expanded,
  vrefVolts,
  triggerConfig,
  triggerEvents = [],
  decodedEvents = [],
  jumpToTickReq,
  dotMode,
  onToggleExpand,
  onClear,
}: ScopeInnerProps) {
  const [windowSize, setWindowSize] = useState<number>(80);
  const [isLive, setIsLive] = useState<boolean>(true);
  const [viewEnd, setViewEnd] = useState<number>(0);
  const [unit, setUnit] = useState<'raw' | 'volt'>('raw');
  const [yScaleMode, setYScaleMode] = useState<'fixed12' | 'auto'>('fixed12');
  const [hiddenKeys, setHiddenKeys] = useState<Record<string, boolean>>({});
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [trigHeld, setTrigHeld] = useState<boolean>(false);
  const lastSeenTrigIdRef = useRef<string | null>(null);
  const dragRef = useRef<{ startX: number; startEnd: number; width: number } | null>(null);

  const total = samples.length;

  // Single-shot hold: pause live follow immediately when a new trigger fires
  useEffect(() => {
    if (!triggerConfig?.enabled || triggerConfig.action !== 'hold') {
      if (trigHeld) setTrigHeld(false);
      return;
    }
    const latestEvt = triggerEvents[triggerEvents.length - 1];
    if (!latestEvt) {
      lastSeenTrigIdRef.current = null;
      return;
    }
    if (isLive && latestEvt.id !== lastSeenTrigIdRef.current) {
      lastSeenTrigIdRef.current = latestEvt.id;
      setIsLive(false);
      setViewEnd(total);
      setTrigHeld(true);
    }
  }, [triggerConfig?.enabled, triggerConfig?.action, triggerEvents, isLive, total, trigHeld]);

  // Jump timeline to a clicked event from Trigger / Decode log
  useEffect(() => {
    if (!jumpToTickReq) return;
    const idx = samples.findIndex((s) => s.tick === jumpToTickReq.tick);
    if (idx < 0) return;
    const nextEnd = Math.min(total, Math.max(windowSize, idx + Math.floor(windowSize / 2)));
    setIsLive(false);
    setTrigHeld(false);
    setViewEnd(nextEnd);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpToTickReq?.nonce]);
  const effectiveEnd = isLive ? total : Math.min(total, Math.max(Math.min(windowSize, total), viewEnd));
  const effectiveStart = Math.max(0, effectiveEnd - windowSize);
  const visible = useMemo(
    () => samples.slice(effectiveStart, effectiveEnd),
    [samples, effectiveStart, effectiveEnd],
  );

  const coloredChannels = useMemo(
    () =>
      channels.map((ch, idx) => ({
        ...ch,
        color: CHANNEL_PALETTE[idx % CHANNEL_PALETTE.length],
        visible: !hiddenKeys[ch.key],
      })),
    [channels, hiddenKeys],
  );

  const analogChannels = coloredChannels.filter((c) => c.kind === 'analog' && c.visible);
  const digitalChannels = coloredChannels.filter((c) => c.kind === 'digital' && c.visible);
  const hasAnalog = coloredChannels.some((c) => c.kind === 'analog');

  // Map raw value according to display unit
  const toDisplay = (raw: number): number => {
    if (unit === 'volt') return raw <= 5 ? raw : (raw * vrefVolts) / 4095;
    return raw;
  };

  // Compute analog Y bounds + stats across visible window
  const analogStats = useMemo(() => {
    const vals: number[] = [];
    for (const ch of analogChannels) {
      for (const s of visible) {
        const v = s.values[ch.key];
        if (v !== undefined) vals.push(toDisplay(v));
      }
    }
    const bounds = niceAnalogBounds(vals, yScaleMode, unit, vrefVolts);
    if (vals.length === 0) {
      return { bounds, min: 0, max: 0, avg: 0, cur: null as number | null };
    }
    let min = Infinity;
    let max = -Infinity;
    let sum = 0;
    for (const v of vals) {
      if (v < min) min = v;
      if (v > max) max = v;
      sum += v;
    }
    const cur = vals[vals.length - 1];
    return { bounds, min, max, avg: sum / vals.length, cur };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analogChannels, visible, yScaleMode, unit, vrefVolts]);

  const zoomStep = (dir: -1 | 1) => {
    const curIdx = WINDOW_SIZES.findIndex((w) => w >= windowSize);
    const safeIdx = curIdx === -1 ? WINDOW_SIZES.length - 1 : curIdx;
    const nextIdx = Math.min(WINDOW_SIZES.length - 1, Math.max(0, safeIdx + dir));
    setWindowSize(WINDOW_SIZES[nextIdx]);
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (total === 0) return;
    if (Math.abs(e.deltaY) >= Math.abs(e.deltaX)) {
      e.preventDefault();
      zoomStep(e.deltaY > 0 ? 1 : -1);
    } else if (Math.abs(e.deltaX) > 2 && total > windowSize) {
      e.preventDefault();
      const shift = Math.round(e.deltaX / 6);
      const next = Math.min(total, Math.max(windowSize, effectiveEnd + shift));
      setIsLive(next >= total);
      setViewEnd(next);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (total <= windowSize) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startEnd: effectiveEnd,
      width: e.currentTarget.getBoundingClientRect().width || 240,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>, plotPadLeft: number, svgW: number, plotW: number) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * svgW;
    const clamped = Math.min(plotPadLeft + plotW, Math.max(plotPadLeft, relX));
    if (visible.length > 0) {
      const frac = (clamped - plotPadLeft) / plotW;
      const idx = Math.round(frac * Math.max(0, visible.length - 1));
      setHoverIdx(Math.min(visible.length - 1, Math.max(0, idx)));
    }
    if (dragRef.current && total > windowSize) {
      const dx = e.clientX - dragRef.current.startX;
      const sampleShift = Math.round((-dx / dragRef.current.width) * windowSize);
      const next = Math.min(total, Math.max(windowSize, dragRef.current.startEnd + sampleShift));
      setIsLive(next >= total);
      setViewEnd(next);
    }
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const toggleChannel = (key: string) => {
    setHiddenKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const canScroll = total > windowSize;
  const maxScroll = Math.max(0, total - windowSize);
  const scrollVal = Math.max(0, Math.min(maxScroll, effectiveStart));

  const svgW = expanded ? 920 : 280;
  const padL = expanded ? 50 : 38;
  const padR = 8;
  const plotW = svgW - padL - padR;

  const analogH = expanded ? 280 : 128;
  const analogPadT = 10;
  const analogPadB = 18;
  const analogPlotH = analogH - analogPadT - analogPadB;

  const digitalLaneH = expanded ? 52 : 34;

  const hoverSample = hoverIdx !== null && visible[hoverIdx] ? visible[hoverIdx] : null;
  const hoverX =
    hoverIdx !== null && visible.length > 1
      ? padL + (hoverIdx / (visible.length - 1)) * plotW
      : hoverIdx !== null
        ? padL + plotW / 2
        : null;

  const xTicks = useMemo(() => {
    if (visible.length < 2) return [];
    const count = expanded ? 6 : 3;
    const list: Array<{ x: number; label: string }> = [];
    for (let i = 0; i <= count; i++) {
      const idx = Math.round((i / count) * (visible.length - 1));
      const s = visible[idx];
      const x = padL + (idx / (visible.length - 1)) * plotW;
      const dtSec = ((s.ts - visible[visible.length - 1].ts) / 1000).toFixed(1);
      list.push({ x, label: i === count ? 'now' : `${dtSec}s` });
    }
    return list;
  }, [visible, expanded, padL, plotW]);

  const showDots =
    dotMode === 'on' ? visible.length > 0 : dotMode === 'off' ? false : visible.length > 0 && visible.length <= (expanded ? 90 : 40);

  return (
    <div
      className={`bg-[#0F172A] border border-[#243047] rounded-[8px] text-slate-200 select-none shadow-inner flex flex-col ${
        expanded ? 'h-full w-full p-4 gap-3' : 'p-2.5 gap-2'
      }`}
    >
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 pb-1.5 border-b border-[#1E293B]">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              if (isLive) {
                setIsLive(false);
                setTrigHeld(false);
                setViewEnd(total);
              } else {
                const latestEvt = triggerEvents[triggerEvents.length - 1];
                lastSeenTrigIdRef.current = latestEvt ? latestEvt.id : null;
                setTrigHeld(false);
                setIsLive(true);
                setViewEnd(total);
              }
            }}
            title={isLive ? 'Pause capture view' : 'Resume live follow / re-arm trigger'}
            className={`flex items-center gap-1 h-[22px] px-2 rounded-[4px] font-mono text-[9.5px] font-semibold border cursor-pointer transition-colors ${
              trigHeld
                ? 'bg-[#C51A4A]/20 text-rose-300 border-[#C51A4A]/50 hover:bg-[#C51A4A]/30'
                : isLive
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/25'
                  : 'bg-amber-500/15 text-amber-300 border-amber-500/40 hover:bg-amber-500/25'
            }`}
          >
            {isLive ? <Pause className="w-2.5 h-2.5" /> : <Play className="w-2.5 h-2.5" />}
            <span>{trigHeld ? 'TRIG HOLD' : isLive ? 'LIVE' : 'PAUSED'}</span>
          </button>

          <button
            type="button"
            onClick={() => zoomStep(-1)}
            title="Zoom in (mouse wheel up)"
            aria-label="Zoom in"
            className="w-[22px] h-[22px] flex items-center justify-center rounded-[4px] border border-[#334155] bg-[#1E293B] hover:bg-[#334155] text-slate-200 cursor-pointer"
          >
            <ZoomIn className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => zoomStep(1)}
            title="Zoom out (mouse wheel down)"
            aria-label="Zoom out"
            className="w-[22px] h-[22px] flex items-center justify-center rounded-[4px] border border-[#334155] bg-[#1E293B] hover:bg-[#334155] text-slate-200 cursor-pointer"
          >
            <ZoomOut className="w-3 h-3" />
          </button>
          <span className="font-mono text-[9px] text-slate-400 tabular-nums px-1">
            {Math.min(windowSize, Math.max(total, windowSize))}pt
          </span>
        </div>

        <div className="flex items-center gap-1">
          {hasAnalog && (
            <>
              <button
                type="button"
                onClick={() => setUnit((u) => (u === 'raw' ? 'volt' : 'raw'))}
                title="Switch Y-axis between raw ADC counts and Voltage (3.3V ref)"
                className="h-[22px] px-1.5 rounded-[4px] font-mono text-[9px] font-semibold border border-[#334155] bg-[#1E293B] hover:bg-[#334155] text-amber-300 cursor-pointer"
              >
                {unit === 'raw' ? 'RAW' : 'VOLT'}
              </button>
              <button
                type="button"
                onClick={() => setYScaleMode((m) => (m === 'fixed12' ? 'auto' : 'fixed12'))}
                title="Toggle Y-axis between fixed 12-bit scale (0-4095) and auto-fit range"
                className="h-[22px] px-1.5 rounded-[4px] font-mono text-[9px] font-semibold border border-[#334155] bg-[#1E293B] hover:bg-[#334155] text-slate-300 cursor-pointer"
              >
                {yScaleMode === 'fixed12' ? '12b' : 'AUTO'}
              </button>
            </>
          )}
          {expanded && onClear && (
            <button
              type="button"
              onClick={onClear}
              disabled={total === 0}
              title="Clear captured buffer"
              className="w-[22px] h-[22px] flex items-center justify-center rounded-[4px] border border-[#334155] bg-[#1E293B] hover:bg-[#334155] text-slate-300 cursor-pointer disabled:opacity-40"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          )}
          <button
            type="button"
            onClick={onToggleExpand}
            title={expanded ? 'Exit fullscreen view' : 'Expand Oscilloscope & Logic Analyzer'}
            aria-label={expanded ? 'Collapse scope' : 'Expand scope'}
            className="w-[22px] h-[22px] flex items-center justify-center rounded-[4px] border border-[#334155] bg-[#1E293B] hover:bg-[#334155] text-slate-200 cursor-pointer"
          >
            {expanded ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
          </button>
        </div>
      </div>

      {/* Adaptive Channel Legend Chips */}
      {coloredChannels.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {coloredChannels.map((ch) => {
            const latestVal = (hoverSample || samples[total - 1])?.values[ch.key];
            const valStr =
              latestVal === undefined
                ? '—'
                : ch.kind === 'analog'
                  ? formatAnalogVal(latestVal, unit, vrefVolts)
                  : latestVal
                    ? 'HIGH'
                    : 'LOW';
            return (
              <button
                key={ch.key}
                type="button"
                onClick={() => toggleChannel(ch.key)}
                title={`Click to ${ch.visible ? 'hide' : 'show'} ${ch.key}`}
                className={`flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] border font-mono text-[9.5px] cursor-pointer transition-opacity ${
                  ch.visible
                    ? 'bg-[#1E293B] border-[#334155] text-slate-100'
                    : 'bg-[#0F172A] border-[#1E293B] text-slate-500 opacity-50'
                }`}
              >
                <span className="w-2 h-2 rounded-full shrink-0" style={{ background: ch.color }} />
                <span className="font-semibold truncate max-w-[92px]">{ch.label}</span>
                {ch.pin && <span className="text-[8.5px] text-slate-400">{ch.pin}</span>}
                <span className="font-bold tabular-nums" style={{ color: ch.visible ? ch.color : undefined }}>
                  {valStr}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Main Plot Area */}
      {channels.length === 0 || total === 0 ? (
        <div
          className={`flex flex-col items-center justify-center text-center border border-dashed border-[#243047] rounded-[6px] bg-[#0B1220] px-3 ${
            expanded ? 'flex-1 min-h-[260px]' : 'h-[136px]'
          }`}
        >
          <div className="font-mono text-[10.5px] text-slate-300 font-medium">
            {connected ? 'Listening for real serial data...' : 'Disconnected — awaiting Pico 2 stream'}
          </div>
          <div className="font-mono text-[9px] text-slate-500 mt-1 max-w-[260px] leading-relaxed">
            Channels appear automatically from what your firmware prints (e.g.{' '}
            <span className="text-amber-300/90">ADC_POT[GP26]:2048</span> or{' '}
            <span className="text-emerald-300/90">Pin_LED[GP25]:1</span>).
          </div>
        </div>
      ) : (
        <div
          onWheel={handleWheel}
          onMouseLeave={() => setHoverIdx(null)}
          className={`flex flex-col gap-2 bg-[#0B1220] border border-[#1E293B] rounded-[6px] p-1.5 ${
            expanded ? 'flex-1 min-h-0 overflow-y-auto' : ''
          }`}
        >
          {/* Analog Oscilloscope Plot */}
          {analogChannels.length > 0 && (
            <div className="flex flex-col">
              <div className="flex items-center justify-between px-1 pb-0.5 font-mono text-[8.5px] text-slate-400 tabular-nums">
                <span className="uppercase tracking-wide font-semibold text-amber-300/90">
                  Analog Oscilloscope ({unit === 'volt' ? 'V' : 'ADC Raw'})
                </span>
                <span>
                  min {analogStats.min.toFixed(unit === 'volt' ? 2 : 0)} · max{' '}
                  {analogStats.max.toFixed(unit === 'volt' ? 2 : 0)} · avg{' '}
                  {analogStats.avg.toFixed(unit === 'volt' ? 2 : 0)}
                </span>
              </div>
              <svg
                viewBox={`0 0 ${svgW} ${analogH}`}
                className={`w-full ${canScroll ? 'cursor-grab active:cursor-grabbing' : 'cursor-crosshair'}`}
                style={{ height: analogH }}
                onPointerDown={handlePointerDown}
                onPointerMove={(e) => handlePointerMove(e, padL, svgW, plotW)}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
              >
                <defs>
                  {analogChannels.map((ch) => (
                    <linearGradient key={ch.key} id={`grad-${ch.key.replace(/[^a-z0-9]/gi, '_')}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={ch.color} stopOpacity="0.28" />
                      <stop offset="100%" stopColor={ch.color} stopOpacity="0.02" />
                    </linearGradient>
                  ))}
                </defs>

                {/* Horizontal Y-Axis gridlines & labels */}
                {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                  const y = analogPadT + (1 - t) * analogPlotH;
                  const val = analogStats.bounds.min + t * (analogStats.bounds.max - analogStats.bounds.min);
                  const lbl = unit === 'volt' ? `${val.toFixed(2)}V` : String(Math.round(val));
                  return (
                    <g key={t}>
                      <line
                        x1={padL}
                        y1={y}
                        x2={padL + plotW}
                        y2={y}
                        stroke={t === 0 || t === 1 ? '#334155' : '#1E293B'}
                        strokeWidth="1"
                        strokeDasharray={t === 0 ? undefined : '2 3'}
                      />
                      <text
                        x={padL - 5}
                        y={y + 3}
                        textAnchor="end"
                        fill="#64748B"
                        fontSize={expanded ? '10' : '8.5'}
                        fontFamily="ui-monospace, monospace"
                      >
                        {lbl}
                      </text>
                    </g>
                  );
                })}

                {/* Vertical time ticks */}
                {xTicks.map((tk, i) => (
                  <g key={i}>
                    <line
                      x1={tk.x}
                      y1={analogPadT}
                      x2={tk.x}
                      y2={analogPadT + analogPlotH}
                      stroke="#1E293B"
                      strokeWidth="1"
                    />
                    <text
                      x={tk.x}
                      y={analogH - 4}
                      textAnchor={i === 0 ? 'start' : i === xTicks.length - 1 ? 'end' : 'middle'}
                      fill="#64748B"
                      fontSize={expanded ? '9.5' : '8'}
                      fontFamily="ui-monospace, monospace"
                    >
                      {tk.label}
                    </text>
                  </g>
                ))}

                {/* Analog waveform paths */}
                {analogChannels.map((ch) => {
                  const { min, max } = analogStats.bounds;
                  const span = Math.max(1e-6, max - min);
                  const pts: Array<{ x: number; y: number; raw: number }> = [];
                  visible.forEach((s, idx) => {
                    const raw = s.values[ch.key];
                    if (raw === undefined) return;
                    const disp = toDisplay(raw);
                    const x =
                      visible.length > 1
                        ? padL + (idx / (visible.length - 1)) * plotW
                        : padL + plotW / 2;
                    const norm = Math.max(0, Math.min(1, (disp - min) / span));
                    const y = analogPadT + (1 - norm) * analogPlotH;
                    pts.push({ x, y, raw });
                  });
                  if (pts.length === 0) return null;
                  const lineD = pts
                    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
                    .join(' ');
                  const baseY = analogPadT + analogPlotH;
                  const areaD = `${lineD} L ${pts[pts.length - 1].x.toFixed(1)} ${baseY.toFixed(1)} L ${pts[0].x.toFixed(1)} ${baseY.toFixed(1)} Z`;
                  const gradId = `grad-${ch.key.replace(/[^a-z0-9]/gi, '_')}`;
                  return (
                    <g key={ch.key}>
                      <path d={areaD} fill={`url(#${gradId})`} />
                      <path d={lineD} fill="none" stroke={ch.color} strokeWidth={expanded ? 2 : 1.75} strokeLinejoin="round" />
                      {(showDots || pts.length === 1) &&
                        pts.map((p, i) => (
                          <circle key={i} cx={p.x} cy={p.y} r={expanded ? 2.6 : 2} fill={ch.color} />
                        ))}
                    </g>
                  );
                })}

                {/* Analog Trigger Threshold Line (only when trigger targets an analog channel with crossing mode) */}
                {(() => {
                  if (!triggerConfig?.enabled || triggerConfig.analogMode === 'delta_spike') return null;
                  const trigCh = channels.find((c) => c.key === triggerConfig.channelKey) || channels[0];
                  if (!trigCh || trigCh.kind !== 'analog') return null;
                  const tDisp = toDisplay(triggerConfig.threshold);
                  const { min, max } = analogStats.bounds;
                  if (tDisp < min || tDisp > max) return null;
                  const norm = (tDisp - min) / Math.max(1e-6, max - min);
                  const ty = analogPadT + (1 - norm) * analogPlotH;
                  return (
                    <g>
                      <line
                        x1={padL}
                        y1={ty}
                        x2={padL + plotW}
                        y2={ty}
                        stroke="#FB7185"
                        strokeWidth="1.2"
                        strokeDasharray="4 3"
                      />
                      <text
                        x={padL + plotW - 3}
                        y={Math.max(analogPadT + 8, ty - 3)}
                        textAnchor="end"
                        fill="#FDA4AF"
                        fontSize={expanded ? '9.5' : '7.5'}
                        fontFamily="ui-monospace, monospace"
                      >
                        TRIG {formatAnalogVal(triggerConfig.threshold, unit, vrefVolts)}
                      </text>
                    </g>
                  );
                })()}

                {/* Visible Trigger Hit Markers on Analog Plot */}
                {triggerEvents
                  .filter((ev) => ev.sampleIdx >= effectiveStart && ev.sampleIdx < effectiveEnd)
                  .slice(-24)
                  .map((ev) => {
                    const localIdx = ev.sampleIdx - effectiveStart;
                    const tx =
                      visible.length > 1 ? padL + (localIdx / (visible.length - 1)) * plotW : padL + plotW / 2;
                    return (
                      <line
                        key={ev.id}
                        x1={tx}
                        y1={analogPadT}
                        x2={tx}
                        y2={analogPadT + analogPlotH}
                        stroke="#FB7185"
                        strokeWidth="1"
                        strokeOpacity="0.65"
                      />
                    );
                  })}

                {/* Crosshair hover line & highlighted dots */}
                {hoverX !== null && hoverSample && (
                  <g>
                    <line
                      x1={hoverX}
                      y1={analogPadT}
                      x2={hoverX}
                      y2={analogPadT + analogPlotH}
                      stroke="#94A3B8"
                      strokeWidth="1"
                      strokeDasharray="3 2"
                    />
                    {analogChannels.map((ch) => {
                      const raw = hoverSample.values[ch.key];
                      if (raw === undefined) return null;
                      const disp = toDisplay(raw);
                      const { min, max } = analogStats.bounds;
                      const norm = Math.max(0, Math.min(1, (disp - min) / Math.max(1e-6, max - min)));
                      const y = analogPadT + (1 - norm) * analogPlotH;
                      return (
                        <circle
                          key={ch.key}
                          cx={hoverX}
                          cy={y}
                          r="3.8"
                          fill="#0F172A"
                          stroke={ch.color}
                          strokeWidth="2"
                        />
                      );
                    })}
                  </g>
                )}
              </svg>
            </div>
          )}

          {/* Digital Logic Analyzer Lanes */}
          {digitalChannels.length > 0 && (
            <div className="flex flex-col gap-1">
              <div className="px-1 font-mono text-[8.5px] uppercase tracking-wide font-semibold text-emerald-300/90">
                Digital Logic Analyzer
              </div>
              {digitalChannels.map((ch) => {
                const yHi = 6;
                const yLo = digitalLaneH - 7;
                let lineD = '';
                let fillD = '';
                visible.forEach((s, idx) => {
                  const val = s.values[ch.key] ? 1 : 0;
                  const x =
                    visible.length > 1 ? padL + (idx / (visible.length - 1)) * plotW : padL + plotW / 2;
                  const y = val ? yHi : yLo;
                  if (idx === 0) {
                    lineD = `M ${x.toFixed(1)} ${y}`;
                    fillD = `M ${x.toFixed(1)} ${yLo} L ${x.toFixed(1)} ${y}`;
                  } else {
                    const prevVal = visible[idx - 1].values[ch.key] ? 1 : 0;
                    const prevY = prevVal ? yHi : yLo;
                    lineD += ` L ${x.toFixed(1)} ${prevY} L ${x.toFixed(1)} ${y}`;
                    fillD += ` L ${x.toFixed(1)} ${prevY} L ${x.toFixed(1)} ${y}`;
                  }
                });
                if (visible.length > 0) {
                  fillD += ` L ${(padL + plotW).toFixed(1)} ${yLo} Z`;
                }
                return (
                  <svg
                    key={ch.key}
                    viewBox={`0 0 ${svgW} ${digitalLaneH}`}
                    className={`w-full ${canScroll ? 'cursor-grab active:cursor-grabbing' : 'cursor-crosshair'}`}
                    style={{ height: digitalLaneH }}
                    onPointerDown={handlePointerDown}
                    onPointerMove={(e) => handlePointerMove(e, padL, svgW, plotW)}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                  >
                    <line x1={padL} y1={yLo} x2={padL + plotW} y2={yLo} stroke="#1E293B" strokeWidth="1" strokeDasharray="2 3" />
                    <line x1={padL} y1={yHi} x2={padL + plotW} y2={yHi} stroke="#1E293B" strokeWidth="1" strokeDasharray="2 3" />
                    <text x={padL - 5} y={yHi + 3} textAnchor="end" fill="#64748B" fontSize="8" fontFamily="ui-monospace, monospace">
                      1
                    </text>
                    <text x={padL - 5} y={yLo + 3} textAnchor="end" fill="#64748B" fontSize="8" fontFamily="ui-monospace, monospace">
                      0
                    </text>
                    <text
                      x={4}
                      y={digitalLaneH / 2 + 2.5}
                      fill={ch.color}
                      fontSize="8.5"
                      fontWeight="600"
                      fontFamily="ui-monospace, monospace"
                    >
                      {ch.pin || ch.label.slice(0, 6)}
                    </text>
                    {fillD && <path d={fillD} fill={ch.color} fillOpacity="0.12" />}
                    {lineD && <path d={lineD} fill="none" stroke={ch.color} strokeWidth={expanded ? 1.9 : 1.6} strokeLinejoin="miter" />}
                    {triggerEvents
                      .filter((ev) => ev.channelKey === ch.key && ev.sampleIdx >= effectiveStart && ev.sampleIdx < effectiveEnd)
                      .slice(-24)
                      .map((ev) => {
                        const localIdx = ev.sampleIdx - effectiveStart;
                        const tx =
                          visible.length > 1 ? padL + (localIdx / (visible.length - 1)) * plotW : padL + plotW / 2;
                        return (
                          <g key={ev.id}>
                            <line x1={tx} y1={2} x2={tx} y2={digitalLaneH - 2} stroke="#FB7185" strokeWidth="1" strokeOpacity="0.8" />
                            <polygon points={`${tx},2 ${tx - 3},6 ${tx + 3},6`} fill="#FB7185" />
                          </g>
                        );
                      })}
                    {hoverX !== null && (
                      <line x1={hoverX} y1={2} x2={hoverX} y2={digitalLaneH - 2} stroke="#94A3B8" strokeWidth="1" strokeDasharray="3 2" />
                    )}
                  </svg>
                );
              })}

              {/* Decoded Protocol Annotation Strip */}
              {decodedEvents.some((ev) => ev.sampleEnd >= effectiveStart && ev.sampleStart < effectiveEnd) && (
                <div className="pt-1 mt-0.5 border-t border-[#1E293B] flex flex-wrap items-center gap-1 px-1">
                  {decodedEvents
                    .filter((ev) => ev.sampleEnd >= effectiveStart && ev.sampleStart < effectiveEnd)
                    .slice(0, expanded ? 28 : 10)
                    .map((ev) => (
                      <span
                        key={ev.id}
                        title={`#${ev.tick} · ${ev.detail}`}
                        className="font-mono text-[8.5px] font-semibold px-1.5 py-0.5 rounded-[3px] border bg-[#0F172A]"
                        style={{ color: ev.color, borderColor: `${ev.color}55` }}
                      >
                        {ev.label}
                      </span>
                    ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Horizontal Pan Scrubber Bar */}
      {canScroll && (
        <div className="flex items-center gap-2 px-0.5">
          <span className="font-mono text-[8.5px] text-slate-400 tabular-nums whitespace-nowrap">
            {effectiveStart}–{effectiveEnd} / {total}
          </span>
          <input
            type="range"
            min={0}
            max={maxScroll}
            value={scrollVal}
            onChange={(e) => {
              const start = Number(e.target.value);
              const nextEnd = Math.min(total, start + windowSize);
              setIsLive(nextEnd >= total);
              setViewEnd(nextEnd);
            }}
            aria-label="Pan waveform timeline"
            className="flex-1 h-1.5 accent-[#C51A4A] cursor-pointer"
          />
        </div>
      )}

      {/* Status Footer */}
      <div className="pt-1.5 border-t border-[#1E293B] flex items-center justify-between gap-2 text-[9px] font-mono tabular-nums text-slate-400">
        {hoverSample ? (
          <span className="text-slate-200 truncate">
            Cursor #{hoverSample.tick} ·{' '}
            {coloredChannels
              .filter((c) => c.visible && hoverSample.values[c.key] !== undefined)
              .map((c) =>
                `${c.pin || c.label}=${
                  c.kind === 'analog'
                    ? formatAnalogVal(hoverSample.values[c.key], unit, vrefVolts)
                    : hoverSample.values[c.key]
                      ? '1'
                      : '0'
                }`,
              )
              .join('  ')}
          </span>
        ) : (
          <span>
            {total} pts · {channels.length} ch{channels.length === 1 ? '' : 's'}
            {samples[total - 1] ? ` · #${samples[total - 1].tick}` : ''}
          </span>
        )}
        <span className="shrink-0 text-slate-500">
          {canScroll ? 'Drag / wheel' : 'Wheel zoom'}
        </span>
      </div>
    </div>
  );
}

export function LiveProbeScope({
  samples,
  channels,
  connected,
  vrefVolts = 3.3,
  triggerConfig,
  triggerEvents,
  decodedEvents,
  jumpToTickReq,
  dotMode = 'auto',
  onClear,
}: {
  samples: TelemetrySample[];
  channels: TelemetryChannelMeta[];
  connected: boolean;
  vrefVolts?: number;
  triggerConfig?: TriggerConfig;
  triggerEvents?: TriggerEvent[];
  decodedEvents?: DecodedEvent[];
  jumpToTickReq?: { tick: number; nonce: number } | null;
  dotMode?: 'auto' | 'on' | 'off';
  onClear: () => void;
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <>
      <ScopeSurface
        samples={samples}
        channels={channels}
        connected={connected}
        expanded={false}
        vrefVolts={vrefVolts}
        triggerConfig={triggerConfig}
        triggerEvents={triggerEvents}
        decodedEvents={decodedEvents}
        jumpToTickReq={jumpToTickReq}
        dotMode={dotMode}
        onToggleExpand={() => setExpanded(true)}
      />

      {expanded && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-[2px] flex items-center justify-center p-6"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setExpanded(false);
          }}
        >
          <div className="w-full max-w-[1120px] h-[82vh] max-h-[760px] flex flex-col">
            <ScopeSurface
              samples={samples}
              channels={channels}
              connected={connected}
              expanded
              vrefVolts={vrefVolts}
              triggerConfig={triggerConfig}
              triggerEvents={triggerEvents}
              decodedEvents={decodedEvents}
              jumpToTickReq={jumpToTickReq}
              dotMode={dotMode}
              onToggleExpand={() => setExpanded(false)}
              onClear={onClear}
            />
          </div>
        </div>
      )}
    </>
  );
}
