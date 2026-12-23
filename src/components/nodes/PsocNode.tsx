import React from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import {
  HEADER_THEMES,
  SIGNAL_COLORS,
  type SchematicNode,
  type SchematicNodeData,
} from '../../../shared/types.ts';
import { useStudioStore } from '../../store/useStudioStore.ts';

function InternalSymbol({ kind, accent }: { kind?: SchematicNodeData['symbolKind']; accent: string }) {
  switch (kind) {
    case 'wave':
      return (
        <svg viewBox="0 0 64 26" className="w-12 h-5 mx-auto">
          <path
            d="M4 20 L4 7 L14 7 L14 20 L24 20 L24 7 L34 7 L34 20 L44 20 L44 7 L54 7 L54 20 L60 20"
            fill="none"
            stroke={accent}
            strokeWidth="1.75"
            strokeLinejoin="miter"
          />
        </svg>
      );
    case 'hstx':
      return (
        <svg viewBox="0 0 56 32" className="w-11 h-7 mx-auto">
          <rect x="8" y="4" width="40" height="22" rx="1.5" fill="none" stroke={accent} strokeWidth="1.6" />
          <path d="M16 15 H40 M22 10 L16 15 L22 20 M34 10 L40 15 L34 20" fill="none" stroke={accent} strokeWidth="1.2" opacity="0.7" />
          <line x1="22" y1="29" x2="34" y2="29" stroke={accent} strokeWidth="1.8" />
          <line x1="28" y1="26" x2="28" y2="29" stroke={accent} strokeWidth="1.8" />
        </svg>
      );
    case 'adc':
      return (
        <div className="flex flex-col items-center justify-center leading-tight py-1">
          <span className="font-mono text-[11px] font-semibold" style={{ color: accent }}>±ΔΣ</span>
          <span className="text-[9px] text-slate-600 tabular-nums">12-bit</span>
          <span className="text-[9px] text-slate-500 tabular-nums">500 ksps</span>
        </div>
      );
    case 'pwm':
      return (
        <svg viewBox="0 0 64 24" className="w-12 h-5 mx-auto">
          <path
            d="M2 19 V6 H16 V19 H22 V6 H36 V19 H42 V6 H56 V19 H62"
            fill="none"
            stroke={accent}
            strokeWidth="1.6"
          />
        </svg>
      );
    case 'dma':
      return (
        <svg viewBox="0 0 54 26" className="w-12 h-6 mx-auto">
          <path d="M6 8 H44 M38 3 L45 8 L38 13" fill="none" stroke={accent} strokeWidth="1.6" strokeLinecap="square" />
          <path d="M48 18 H10 M16 13 L9 18 L16 23" fill="none" stroke={accent} strokeWidth="1.6" strokeLinecap="square" opacity="0.75" />
        </svg>
      );
    case 'usb':
      return (
        <svg viewBox="0 0 56 26" className="w-11 h-6 mx-auto">
          <line x1="8" y1="13" x2="46" y2="13" stroke={accent} strokeWidth="1.8" />
          <circle cx="9" cy="13" r="3" fill={accent} />
          <polygon points="48,13 42,9.5 42,16.5" fill={accent} />
          <path d="M18 13 L25 6 H33" fill="none" stroke={accent} strokeWidth="1.4" />
          <circle cx="34" cy="6" r="2.2" fill={accent} />
          <path d="M22 13 L29 20 H36" fill="none" stroke={accent} strokeWidth="1.4" />
          <rect x="35" y="18" width="4" height="4" fill={accent} />
        </svg>
      );
    case 'audio':
      return (
        <svg viewBox="0 0 46 30" className="w-10 h-6 mx-auto">
          <polygon points="6,11 14,11 23,4 23,26 14,19 6,19" fill={accent} fillOpacity="0.2" stroke={accent} strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M28 10 Q32 15 28 20 M33 6 Q40 15 33 24" fill="none" stroke={accent} strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case 'ws2812':
      return (
        <svg viewBox="0 0 58 24" className="w-12 h-5 mx-auto">
          <path d="M2 18 H8 V7 H14 V18 H22 V7 H32 V18 H38 V7 H44 V18 H56" fill="none" stroke={accent} strokeWidth="1.6" />
        </svg>
      );
    case 'quaddec':
      return (
        <svg viewBox="0 0 48 26" className="w-10 h-6 mx-auto">
          <path d="M4 10 H12 V4 H24 V10 H36 V4 H44" fill="none" stroke={accent} strokeWidth="1.4" />
          <path d="M4 22 H18 V16 H30 V22 H44" fill="none" stroke="#2563EB" strokeWidth="1.4" opacity="0.85" />
        </svg>
      );
    case 'capsense':
      return (
        <svg viewBox="0 0 44 40" className="w-9 h-8 mx-auto">
          <circle cx="22" cy="20" r="14" fill="none" stroke={accent} strokeWidth="1.3" strokeDasharray="3 2" />
          <circle cx="22" cy="20" r="8" fill={accent} fillOpacity="0.18" stroke={accent} strokeWidth="1.4" />
          <line x1="22" y1="20" x2="31" y2="11" stroke={accent} strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'core':
      return (
        <svg viewBox="0 0 40 32" className="w-9 h-7 mx-auto">
          <rect x="10" y="6" width="20" height="20" rx="1" fill={accent} fillOpacity="0.12" stroke={accent} strokeWidth="1.5" />
          <rect x="15" y="11" width="10" height="10" fill={accent} fillOpacity="0.25" stroke={accent} strokeWidth="1" />
          {[10, 16, 22].map((y) => (
            <React.Fragment key={y}>
              <line x1="5" y1={y} x2="10" y2={y} stroke={accent} strokeWidth="1.4" />
              <line x1="30" y1={y} x2="35" y2={y} stroke={accent} strokeWidth="1.4" />
            </React.Fragment>
          ))}
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 48 24" className="w-10 h-5 mx-auto">
          <rect x="4" y="4" width="40" height="16" fill="none" stroke={accent} strokeWidth="1.2" strokeDasharray="2 2" />
          <line x1="12" y1="12" x2="36" y2="12" stroke={accent} strokeWidth="1.4" />
        </svg>
      );
  }
}

export function PsocNode({ id, data }: NodeProps<SchematicNode>) {
  const showPreviews = useStudioStore((s) => s.showNodePreviews);
  const openNodeInPio = useStudioStore((s) => s.openNodeInPio);
  const theme = HEADER_THEMES[data.headerTheme] || HEADER_THEMES.green;

  const handleDoubleClick = (e: React.MouseEvent) => {
    if (data.pioProgram) {
      e.stopPropagation();
      openNodeInPio(id);
    }
  };

  // --- PHYSICAL GPIO PIN TERMINAL (PSoC square cross-box) ---
  if (data.shape === 'pin') {
    const hasOut = data.outputs.length > 0;
    const hasIn = data.inputs.length > 0;
    const stroke = theme.accent;
    return (
      <div className="schematic-selected-ring flex items-center gap-1.5 px-1 py-0.5 select-none">
        {hasIn && (
          <Handle
            type="target"
            position={Position.Left}
            id={data.inputs[0].id}
            style={{ background: SIGNAL_COLORS[data.inputs[0].signal] || stroke, left: -5 }}
          />
        )}
        {!hasOut && (
          <svg width="14" height="14" viewBox="0 0 14 14" className="shrink-0">
            <rect x="1" y="1" width="12" height="12" fill="#FFFFFF" stroke={stroke} strokeWidth="1.5" />
            <line x1="1" y1="1" x2="13" y2="13" stroke={stroke} strokeWidth="1.1" />
            <line x1="13" y1="1" x2="1" y2="13" stroke={stroke} strokeWidth="1.1" />
          </svg>
        )}
        <span className="font-mono text-[10.5px] font-medium text-slate-800 whitespace-nowrap bg-white/90 px-1 border border-slate-200 rounded-[2px]">
          {data.instanceName}
        </span>
        {hasOut && (
          <svg width="14" height="14" viewBox="0 0 14 14" className="shrink-0">
            <rect x="1" y="1" width="12" height="12" fill="#FFFFFF" stroke={stroke} strokeWidth="1.5" />
            <line x1="1" y1="1" x2="13" y2="13" stroke={stroke} strokeWidth="1.1" />
            <line x1="13" y1="1" x2="1" y2="13" stroke={stroke} strokeWidth="1.1" />
          </svg>
        )}
        {hasOut && (
          <Handle
            type="source"
            position={Position.Right}
            id={data.outputs[0].id}
            style={{ background: SIGNAL_COLORS[data.outputs[0].signal] || stroke, right: -5 }}
          />
        )}
      </div>
    );
  }

  // --- INTERRUPT FLAG (Crimson terminal marker) ---
  if (data.shape === 'isr') {
    return (
      <div className="schematic-selected-ring flex items-center gap-1.5 px-1 py-0.5 select-none">
        {data.inputs[0] && (
          <Handle
            type="target"
            position={Position.Left}
            id={data.inputs[0].id}
            style={{ background: SIGNAL_COLORS.irq, left: -5 }}
          />
        )}
        <div className="w-3.5 h-3.5 bg-[#DC2626] border border-[#991B1B] shrink-0" />
        <span className="font-mono text-[10.5px] font-semibold text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] px-1.5 py-0.5 rounded-[2px] whitespace-nowrap">
          {data.instanceName}
        </span>
      </div>
    );
  }

  // --- OPAMP / COMPARATOR (Classic triangle symbol) ---
  if (data.shape === 'opamp' || data.shape === 'comparator') {
    return (
      <div className="schematic-selected-ring relative w-[108px] h-[86px] select-none">
        <div className="absolute -top-4 left-0 right-0 text-center text-[10.5px] font-semibold text-slate-800 whitespace-nowrap">
          {data.instanceName}
        </div>
        <svg viewBox="0 0 108 86" className="w-full h-full overflow-visible">
          <polygon
            points="14,10 92,43 14,76"
            fill="#FEF3C7"
            stroke="#D97706"
            strokeWidth="2"
            strokeLinejoin="miter"
          />
          <text x="22" y="34" fontSize="13" fontWeight="700" fill="#92400E">+</text>
          <text x="23" y="61" fontSize="15" fontWeight="700" fill="#92400E">−</text>
          {data.shape === 'comparator' && (
            <path d="M40 50 H48 V36 H56" fill="none" stroke="#92400E" strokeWidth="1.5" />
          )}
          <line x1="0" y1="29" x2="14" y2="29" stroke="#D97706" strokeWidth="1.6" />
          <line x1="0" y1="57" x2="14" y2="57" stroke="#D97706" strokeWidth="1.6" />
          <line x1="92" y1="43" x2="108" y2="43" stroke={data.shape === 'comparator' ? '#DC2626' : '#D97706'} strokeWidth="1.6" />
        </svg>
        <Handle
          type="target"
          position={Position.Left}
          id={data.inputs[0]?.id || 'vp'}
          style={{ top: 29, background: SIGNAL_COLORS.analog }}
        />
        <Handle
          type="target"
          position={Position.Left}
          id={data.inputs[1]?.id || 'vn'}
          style={{ top: 57, background: SIGNAL_COLORS.analog }}
        />
        <Handle
          type="source"
          position={Position.Right}
          id={data.outputs[0]?.id || 'out'}
          style={{ top: 43, background: SIGNAL_COLORS[data.outputs[0]?.signal || 'analog'] }}
        />
      </div>
    );
  }

  // --- AMUX (Classic trapezoid symbol) ---
  if (data.shape === 'amux') {
    return (
      <div className="schematic-selected-ring relative w-[78px] h-[96px] select-none">
        <div className="absolute -top-4 left-0 right-0 text-center text-[10.5px] font-semibold text-slate-800 whitespace-nowrap">
          {data.instanceName}
        </div>
        <svg viewBox="0 0 78 96" className="w-full h-full overflow-visible">
          <polygon
            points="12,8 66,22 66,74 12,88"
            fill="#FEF3C7"
            stroke="#D97706"
            strokeWidth="2"
            strokeLinejoin="miter"
          />
          <text x="19" y="30" fontSize="10" fontWeight="600" fill="#78350F">0</text>
          <text x="19" y="54" fontSize="10" fontWeight="600" fill="#78350F">1</text>
          <text x="19" y="75" fontSize="9.5" fontWeight="600" fill="#78350F">sel</text>
          <line x1="0" y1="26" x2="12" y2="26" stroke="#D97706" strokeWidth="1.5" />
          <line x1="0" y1="50" x2="12" y2="50" stroke="#D97706" strokeWidth="1.5" />
          <line x1="0" y1="71" x2="12" y2="71" stroke="#10B981" strokeWidth="1.5" />
          <line x1="66" y1="48" x2="78" y2="48" stroke="#D97706" strokeWidth="1.6" />
        </svg>
        <Handle type="target" position={Position.Left} id={data.inputs[0]?.id || 'in0'} style={{ top: 26, background: SIGNAL_COLORS.analog }} />
        <Handle type="target" position={Position.Left} id={data.inputs[1]?.id || 'in1'} style={{ top: 50, background: SIGNAL_COLORS.analog }} />
        <Handle type="target" position={Position.Left} id={data.inputs[2]?.id || 'sel'} style={{ top: 71, background: SIGNAL_COLORS.digital }} />
        <Handle type="source" position={Position.Right} id={data.outputs[0]?.id || 'out'} style={{ top: 48, background: SIGNAL_COLORS.analog }} />
      </div>
    );
  }

  // --- IEEE LOGIC GATES (AND / OR / XOR / NOT) ---
  if (
    data.shape === 'gate_and' ||
    data.shape === 'gate_or' ||
    data.shape === 'gate_xor' ||
    data.shape === 'gate_not'
  ) {
    return (
      <div className="schematic-selected-ring relative w-[76px] h-[54px] select-none">
        <div className="absolute -top-4 left-0 right-0 text-center text-[10px] font-semibold text-slate-800 whitespace-nowrap">
          {data.instanceName}
        </div>
        <svg viewBox="0 0 76 54" className="w-full h-full overflow-visible">
          {data.shape === 'gate_and' && (
            <path d="M16 9 H36 A18 18 0 0 1 36 45 H16 Z" fill="#F4FBF8" stroke="#334155" strokeWidth="1.8" />
          )}
          {data.shape === 'gate_or' && (
            <path d="M14 9 Q26 27 14 45 H30 Q50 45 60 27 Q50 9 30 9 Z" fill="#F4FBF8" stroke="#334155" strokeWidth="1.8" />
          )}
          {data.shape === 'gate_xor' && (
            <>
              <path d="M9 9 Q21 27 9 45" fill="none" stroke="#334155" strokeWidth="1.8" />
              <path d="M16 9 Q28 27 16 45 H30 Q50 45 60 27 Q50 9 30 9 Z" fill="#F4FBF8" stroke="#334155" strokeWidth="1.8" />
            </>
          )}
          {data.shape === 'gate_not' && (
            <>
              <polygon points="16,9 52,27 16,45" fill="#F4FBF8" stroke="#334155" strokeWidth="1.8" />
              <circle cx="56" cy="27" r="4" fill="#FFFFFF" stroke="#334155" strokeWidth="1.8" />
            </>
          )}
          {data.shape === 'gate_not' ? (
            <line x1="0" y1="27" x2="16" y2="27" stroke="#10B981" strokeWidth="1.5" />
          ) : (
            <>
              <line x1="0" y1="18" x2="17" y2="18" stroke="#10B981" strokeWidth="1.5" />
              <line x1="0" y1="36" x2="17" y2="36" stroke="#10B981" strokeWidth="1.5" />
            </>
          )}
          <line x1={data.shape === 'gate_and' ? 54 : 60} y1="27" x2="76" y2="27" stroke={SIGNAL_COLORS[data.outputs[0]?.signal || 'digital']} strokeWidth="1.5" />
        </svg>
        {data.shape === 'gate_not' ? (
          <Handle type="target" position={Position.Left} id={data.inputs[0]?.id || 'a'} style={{ top: 27, background: SIGNAL_COLORS.digital }} />
        ) : (
          <>
            <Handle type="target" position={Position.Left} id={data.inputs[0]?.id || 'a'} style={{ top: 18, background: SIGNAL_COLORS.digital }} />
            <Handle type="target" position={Position.Left} id={data.inputs[1]?.id || 'b'} style={{ top: 36, background: SIGNAL_COLORS.digital }} />
          </>
        )}
        <Handle
          type="source"
          position={Position.Right}
          id={data.outputs[0]?.id || 'out'}
          style={{ top: 27, background: SIGNAL_COLORS[data.outputs[0]?.signal || 'digital'] }}
        />
      </div>
    );
  }

  // --- RESISTOR (Classic zigzag) ---
  if (data.shape === 'resistor' || data.shape === 'thermistor') {
    const isTherm = data.shape === 'thermistor';
    return (
      <div className="schematic-selected-ring relative flex flex-col items-center select-none w-[96px] py-1">
        <span className="text-[10px] font-semibold text-slate-800 whitespace-nowrap">{data.instanceName}</span>
        <svg viewBox="0 0 96 34" className="w-[96px] h-[34px] overflow-visible">
          <line x1="0" y1="17" x2="16" y2="17" stroke="#D97706" strokeWidth="1.6" />
          <path
            d="M16 17 L22 7 L30 27 L38 7 L46 27 L54 7 L62 27 L70 7 L76 17"
            fill="none"
            stroke="#475569"
            strokeWidth="1.8"
            strokeLinejoin="miter"
          />
          {isTherm && (
            <>
              <rect x="19" y="5" width="54" height="24" fill="#FEF3C7" fillOpacity="0.4" stroke="#D97706" strokeWidth="1.1" />
              <line x1="20" y1="30" x2="72" y2="4" stroke="#7C3AED" strokeWidth="1.5" />
            </>
          )}
          <line x1="76" y1="17" x2="96" y2="17" stroke="#D97706" strokeWidth="1.6" />
        </svg>
        <span className="font-mono text-[9.5px] text-slate-600">{data.properties.resistanceOhms || data.subtitle}</span>
        <Handle type="target" position={Position.Left} id={data.inputs[0]?.id || 'a'} style={{ top: 34, background: SIGNAL_COLORS.analog }} />
        <Handle type="source" position={Position.Right} id={data.outputs[0]?.id || 'b'} style={{ top: 34, background: SIGNAL_COLORS.analog }} />
      </div>
    );
  }

  // --- VREF ---
  if (data.shape === 'vref') {
    return (
      <div className="schematic-selected-ring relative flex items-center gap-1.5 px-2 py-1 bg-[#FFFDF5] border border-[#D97706] rounded-[2px] select-none">
        <div className="w-2.5 h-2.5 border border-[#D97706] bg-[#FEF3C7]" />
        <div className="leading-tight">
          <div className="text-[10.5px] font-semibold text-slate-900">{data.instanceName}</div>
          <div className="font-mono text-[9.5px] text-[#92400E]">{data.properties.voltageRef || data.subtitle}</div>
        </div>
        <Handle type="source" position={Position.Right} id={data.outputs[0]?.id || 'out'} style={{ background: SIGNAL_COLORS.analog }} />
      </div>
    );
  }

  // --- DFF (D Flip-Flop) ---
  if (data.shape === 'dff') {
    return (
      <div className="schematic-selected-ring relative w-[78px] bg-[#F8FBFF] border-[1.5px] border-[#2563EB] rounded-[2px] select-none">
        <div className="px-1.5 py-0.5 text-[10px] font-semibold text-center bg-[#DBEAFE] text-[#1E3A8A] border-b border-[#2563EB]">
          {data.instanceName}
        </div>
        <div className="relative h-[58px] px-2 flex flex-col justify-between py-2 text-[10px] font-mono text-slate-700">
          <div className="flex items-center justify-between">
            <span>D</span>
            <span>Q</span>
          </div>
          <div className="flex items-center gap-0.5">
            <span className="inline-block w-0 h-0 border-t-[4px] border-t-transparent border-b-[4px] border-b-transparent border-l-[6px] border-l-[#2563EB]" />
            <span className="text-[9px]">CLK</span>
          </div>
        </div>
        <Handle type="target" position={Position.Left} id={data.inputs[0]?.id || 'd'} style={{ top: 36, background: SIGNAL_COLORS.digital }} />
        <Handle type="target" position={Position.Left} id={data.inputs[1]?.id || 'clk'} style={{ top: 62, background: SIGNAL_COLORS.clock }} />
        <Handle type="source" position={Position.Right} id={data.outputs[0]?.id || 'q'} style={{ top: 36, background: SIGNAL_COLORS.digital }} />
      </div>
    );
  }

  // --- LUT (Look-Up Table with mini truth table) ---
  if (data.shape === 'lut') {
    const bits = (data.properties.truthTable || '0110').padEnd(4, '0').slice(0, 4);
    return (
      <div className="schematic-selected-ring relative w-[124px] bg-[#F4FBF8] border-[1.5px] border-[#10B981] rounded-[2px] select-none">
        <div className="px-2 py-0.5 text-[10.5px] font-semibold text-center bg-[#D1FAE5] text-[#064E3B] border-b border-[#10B981]">
          {data.instanceName}
        </div>
        <div className="relative px-2 py-2 flex items-center justify-between gap-2 min-h-[68px]">
          <div className="flex flex-col gap-1.5 text-[9.5px] font-mono text-slate-600">
            {data.inputs.map((p) => (
              <span key={p.id}>{p.label}</span>
            ))}
          </div>
          <div className="grid grid-cols-2 border border-[#10B981] bg-white font-mono text-[9.5px] text-slate-800 tabular-nums">
            {bits.split('').map((b, i) => (
              <span key={i} className="w-4 h-4 flex items-center justify-center border-[0.5px] border-emerald-200">
                {b}
              </span>
            ))}
          </div>
          <div className="text-[9.5px] font-mono text-slate-600">{data.outputs[0]?.label || 'out0'}</div>
        </div>
        {data.inputs.map((p, idx) => (
          <Handle
            key={p.id}
            type="target"
            position={Position.Left}
            id={p.id}
            style={{ top: 34 + idx * 17, background: SIGNAL_COLORS[p.signal] }}
          />
        ))}
        {data.outputs.map((p, idx) => (
          <Handle
            key={p.id}
            type="source"
            position={Position.Right}
            id={p.id}
            style={{ top: 52 + idx * 16, background: SIGNAL_COLORS[p.signal] }}
          />
        ))}
      </div>
    );
  }

  // --- STANDARD SHARP-CORNERED PSoC PERIPHERAL BLOCK ---
  const rowCount = Math.max(data.inputs.length, data.outputs.length, 1);
  const bodyMinH = Math.max(60, rowCount * 30 + 12);

  return (
    <div
      onDoubleClick={handleDoubleClick}
      className="schematic-selected-ring rounded-[3px] border-[1.5px] select-none shadow-[0_1px_3px_rgba(15,23,42,0.08)] transition-shadow hover:shadow-[0_3px_8px_rgba(15,23,42,0.12)] min-w-[166px]"
      style={{ borderColor: theme.border, backgroundColor: theme.bodyBg }}
      title={data.pioProgram ? 'Double-click to open in Visual PIO Studio' : undefined}
    >
      {/* Colored Header Bar */}
      <div
        className="px-2.5 h-[24px] border-b flex items-center justify-between gap-2 rounded-t-[2px]"
        style={{ backgroundColor: theme.bg, borderColor: theme.border }}
      >
        <span className="font-display text-[11px] font-bold leading-tight truncate" style={{ color: theme.text }}>
          {data.instanceName}
        </span>
        {data.pioProgram && (
          <span className="font-mono text-[8.5px] font-semibold px-1 bg-white/80 rounded-[2px]" style={{ color: theme.text }}>
            {data.properties.pioBlock || data.pioProgram.pioBlock}
          </span>
        )}
      </div>

      {/* Subtitle */}
      <div className="px-2.5 h-[18px] flex items-center justify-center text-[9.5px] text-slate-600 font-medium truncate">
        {data.subtitle}
      </div>

      {/* Body: Left ports | Vector symbol | Right ports */}
      <div className="relative px-2 py-1.5 flex items-center justify-between gap-2" style={{ minHeight: bodyMinH }}>
        <div className="flex flex-col justify-around self-stretch text-[9.5px] font-mono text-slate-700 shrink-0">
          {data.inputs.map((p) => (
            <span key={p.id} className="leading-[14px] h-[14px] flex items-center">
              {p.label}
            </span>
          ))}
        </div>

        {showPreviews && (
          <div className="flex-1 flex flex-col items-center justify-center px-1">
            <InternalSymbol kind={data.symbolKind} accent={theme.accent} />
            {data.properties.frequencyLabel && (
              <span className="font-mono text-[9px] text-slate-600 mt-0.5 tabular-nums whitespace-nowrap">
                {data.properties.frequencyLabel}
              </span>
            )}
          </div>
        )}

        <div className="flex flex-col justify-around self-stretch text-[9.5px] font-mono text-slate-700 text-right shrink-0">
          {data.outputs.map((p) => (
            <span key={p.id} className="leading-[14px] h-[14px] flex items-center justify-end">
              {p.label}
            </span>
          ))}
        </div>

        {/* Left Input Handles */}
        {data.inputs.map((p, idx) => {
          const offsetPct = data.inputs.length === 1 ? 50 : ((idx + 0.5) / data.inputs.length) * 100;
          return (
            <Handle
              key={p.id}
              type="target"
              position={Position.Left}
              id={p.id}
              style={{
                top: `${offsetPct}%`,
                background: SIGNAL_COLORS[p.signal] || theme.accent,
              }}
            />
          );
        })}

        {/* Right Output Handles */}
        {data.outputs.map((p, idx) => {
          const offsetPct = data.outputs.length === 1 ? 50 : ((idx + 0.5) / data.outputs.length) * 100;
          return (
            <Handle
              key={p.id}
              type="source"
              position={Position.Right}
              id={p.id}
              style={{
                top: `${offsetPct}%`,
                background: SIGNAL_COLORS[p.signal] || theme.accent,
              }}
            />
          );
        })}
      </div>
    </div>
  );
}
