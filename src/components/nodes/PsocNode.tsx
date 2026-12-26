import React, { useEffect } from 'react';
import { Handle, Position, useUpdateNodeInternals, type NodeProps } from '@xyflow/react';
import {
  getPinOrientation,
  HEADER_THEMES,
  SIGNAL_COLORS,
  type SchematicNode,
  type SchematicNodeData,
} from '../../../shared/types.ts';
import { useStudioStore } from '../../store/useStudioStore.ts';

/**
 * Exact 16px grid geometry contract shared with OrthogonalEdge.tsx and presets.
 * Every outer node wrapper is borderless so Handle positions (left: 0, right: 0,
 * top: 16 * k) land precisely on the 16px schematic grid intersections.
 */
export const BLOCK_WIDTH = 176; // 11 * 16
export const PIN_WIDTH = 176;   // 11 * 16
export const ISR_WIDTH = 176;   // 11 * 16

export function getBlockHeight(inputCount: number, outputCount: number): number {
  const rows = Math.max(inputCount, outputCount, 1);
  return 48 + rows * 32; // header(32) + subtitle(16) + rows * 32
}

function InternalSymbol({ kind, accent }: { kind?: SchematicNodeData['symbolKind']; accent: string }) {
  switch (kind) {
    case 'wave':
      return (
        <svg viewBox="0 0 64 24" className="w-11 h-5 mx-auto">
          <path
            d="M4 19 L4 6 L14 6 L14 19 L24 19 L24 6 L34 6 L34 19 L44 19 L44 6 L54 6 L54 19 L60 19"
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
        <div className="flex flex-col items-center justify-center leading-tight">
          <span className="font-mono text-[10px] font-semibold" style={{ color: accent }}>±ΔΣ</span>
          <span className="text-[8.5px] text-slate-600 tabular-nums">12-bit</span>
        </div>
      );
    case 'pwm':
      return (
        <svg viewBox="0 0 64 24" className="w-11 h-4 mx-auto">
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
        <svg viewBox="0 0 54 26" className="w-11 h-6 mx-auto">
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
        <svg viewBox="0 0 58 24" className="w-11 h-5 mx-auto">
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
    case 'uart':
      return (
        <div className="flex flex-col items-center justify-center leading-tight">
          <svg viewBox="0 0 48 18" className="w-10 h-4 mx-auto">
            <path d="M4 13 H12 L15 5 H23 L26 13 H34 L37 5 H44" fill="none" stroke={accent} strokeWidth="1.5" />
          </svg>
          <span className="font-mono text-[8px] font-semibold text-slate-600">TX/RX</span>
        </div>
      );
    case 'spi':
      return (
        <div className="flex flex-col items-center justify-center leading-tight">
          <svg viewBox="0 0 48 20" className="w-10 h-4 mx-auto">
            <path d="M4 8 H10 V3 H16 V8 H22 V3 H28 V8 H34 V3 H40 V8 H44" fill="none" stroke={accent} strokeWidth="1.3" />
            <path d="M4 16 H14 L18 12 H30 L34 16 H44" fill="none" stroke={accent} strokeWidth="1.3" opacity="0.7" />
          </svg>
          <span className="font-mono text-[8px] font-semibold text-slate-600">SPI</span>
        </div>
      );
    case 'i2c':
      return (
        <div className="flex flex-col items-center justify-center leading-tight">
          <svg viewBox="0 0 48 20" className="w-10 h-4 mx-auto">
            <path d="M4 6 H44 M4 14 H44" fill="none" stroke={accent} strokeWidth="1.3" strokeDasharray="3 2" />
            <circle cx="16" cy="6" r="2" fill={accent} />
            <circle cx="32" cy="14" r="2" fill={accent} />
          </svg>
          <span className="font-mono text-[8px] font-semibold text-slate-600">SDA/SCL</span>
        </div>
      );
    case 'message':
      return (
        <svg viewBox="0 0 48 24" className="w-10 h-5 mx-auto">
          <rect x="6" y="4" width="32" height="14" rx="2" fill={accent} fillOpacity="0.12" stroke={accent} strokeWidth="1.4" />
          <line x1="11" y1="9" x2="31" y2="9" stroke={accent} strokeWidth="1.4" />
          <line x1="11" y1="13" x2="25" y2="13" stroke={accent} strokeWidth="1.4" opacity="0.7" />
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

function PinDirectionGlyph({
  direction,
  orientation,
  color,
}: {
  direction: 'IN' | 'OUT' | 'BIDIR';
  orientation: 'RIGHT' | 'LEFT';
  color: string;
}) {
  if (direction === 'BIDIR') {
    return (
      <svg width="16" height="12" viewBox="0 0 16 12" className="shrink-0" aria-label="Bidirectional pin">
        <line x1="4.5" y1="6" x2="11.5" y2="6" stroke={color} strokeWidth="1.5" />
        <polygon points="0.8,6 5.2,2.6 5.2,9.4" fill={color} />
        <polygon points="15.2,6 10.8,2.6 10.8,9.4" fill={color} />
      </svg>
    );
  }
  // OUT points away from the schematic wire (toward the label/outside world);
  // IN points from the label/outside world back toward the schematic wire.
  const pointsRight = (orientation === 'RIGHT' && direction === 'OUT') || (orientation === 'LEFT' && direction === 'IN');
  return (
    <svg
      width="13"
      height="12"
      viewBox="0 0 13 12"
      className="shrink-0"
      aria-label={direction === 'OUT' ? 'Output pin' : 'Input pin'}
    >
      {pointsRight ? (
        <>
          <line x1="0.5" y1="6" x2="8.5" y2="6" stroke={color} strokeWidth="1.5" />
          <polygon points="12.5,6 7.5,2.4 7.5,9.6" fill={color} />
        </>
      ) : (
        <>
          <line x1="4.5" y1="6" x2="12.5" y2="6" stroke={color} strokeWidth="1.5" />
          <polygon points="0.5,6 5.5,2.4 5.5,9.6" fill={color} />
        </>
      )}
    </svg>
  );
}

export function PsocNode({ id, data }: NodeProps<SchematicNode>) {
  const showPreviews = useStudioStore((s) => s.showNodePreviews);
  const openNodeInPio = useStudioStore((s) => s.openNodeInPio);
  const updateNodeInternals = useUpdateNodeInternals();
  const theme = HEADER_THEMES[data.headerTheme] || HEADER_THEMES.green;

  const pinOrientation = data.shape === 'pin' ? getPinOrientation(data) : null;
  const pinDirection = data.shape === 'pin' ? (data.properties.direction || 'OUT') : null;
  const pinPortsKey =
    data.shape === 'pin'
      ? `${pinOrientation}:${pinDirection}:${data.inputs.map((p) => `${p.id}-${p.side}`).join(',')}:${data.outputs
          .map((p) => `${p.id}-${p.side}`)
          .join(',')}`
      : '';

  useEffect(() => {
    if (data.shape === 'pin') {
      updateNodeInternals(id);
    }
  }, [data.shape, id, pinPortsKey, updateNodeInternals]);

  const handleDoubleClick = (e: React.MouseEvent) => {
    if (data.pioProgram) {
      e.stopPropagation();
      openNodeInPio(id);
    }
  };

  // --- PHYSICAL GPIO PIN TERMINAL (176x32, handle centered at y=16) ---
  if (data.shape === 'pin') {
    const hasOut = data.outputs.length > 0;
    const hasIn = data.inputs.length > 0;
    const orientation = pinOrientation || 'RIGHT';
    const direction = pinDirection || 'OUT';
    const portOnLeft = orientation === 'RIGHT';
    const handlePos = portOnLeft ? Position.Left : Position.Right;
    const stroke = theme.accent;

    const padSvg = (
      <svg width="14" height="14" viewBox="0 0 14 14" className="shrink-0">
        <rect x="1" y="1" width="12" height="12" fill="#FFFFFF" stroke={stroke} strokeWidth="1.5" />
        <line x1="1" y1="1" x2="13" y2="13" stroke={stroke} strokeWidth="1.1" />
        <line x1="13" y1="1" x2="1" y2="13" stroke={stroke} strokeWidth="1.1" />
      </svg>
    );
    const arrowSvg = <PinDirectionGlyph direction={direction} orientation={orientation} color={stroke} />;
    const labelSpan = (
      <span className="font-mono text-[10px] font-medium text-slate-800 whitespace-nowrap truncate max-w-[134px] bg-white/95 px-1.5 h-[22px] leading-[20px] border border-slate-200 rounded-[2px]">
        {data.instanceName}
      </span>
    );

    return (
      <div className="schematic-selected-ring relative w-[176px] h-[32px] select-none">
        <div className={`w-full h-full flex items-center gap-1 ${portOnLeft ? 'justify-start' : 'justify-end'}`}>
          {portOnLeft ? (
            <>
              {padSvg}
              {arrowSvg}
              {labelSpan}
            </>
          ) : (
            <>
              {labelSpan}
              {arrowSvg}
              {padSvg}
            </>
          )}
        </div>
        {hasIn && (
          <Handle
            type="target"
            position={handlePos}
            id={data.inputs[0].id}
            style={{
              background: SIGNAL_COLORS[data.inputs[0].signal] || stroke,
              ...(portOnLeft ? { left: 0 } : { right: 0 }),
              top: 16,
              zIndex: hasOut ? 1 : 2,
            }}
          />
        )}
        {hasOut && (
          <Handle
            type="source"
            position={handlePos}
            id={data.outputs[0].id}
            style={{
              background: SIGNAL_COLORS[data.outputs[0].signal] || stroke,
              ...(portOnLeft ? { left: 0 } : { right: 0 }),
              top: 16,
              zIndex: 2,
            }}
          />
        )}
      </div>
    );
  }

  // --- INTERRUPT FLAG (176x32, handle at left=0, top=16) ---
  if (data.shape === 'isr') {
    return (
      <div className="schematic-selected-ring relative w-[176px] h-[32px] select-none">
        <div className="w-full h-full flex items-center justify-start gap-1.5">
          <div className="w-3.5 h-3.5 bg-[#DC2626] border border-[#991B1B] shrink-0" />
          <span className="font-mono text-[10px] font-semibold text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] px-1.5 h-[22px] leading-[20px] rounded-[2px] whitespace-nowrap truncate max-w-[152px]">
            {data.instanceName}
          </span>
        </div>
        {data.inputs[0] && (
          <Handle
            type="target"
            position={Position.Left}
            id={data.inputs[0].id}
            style={{ background: SIGNAL_COLORS.irq, left: 0, top: 16 }}
          />
        )}
      </div>
    );
  }

  // --- OPAMP / COMPARATOR (112x96, handles at y=32, 64 / y=48) ---
  if (data.shape === 'opamp' || data.shape === 'comparator') {
    return (
      <div className="schematic-selected-ring relative w-[112px] h-[96px] select-none">
        <div className="absolute -top-4 left-0 right-0 text-center text-[10.5px] font-semibold text-slate-800 whitespace-nowrap">
          {data.instanceName}
        </div>
        <svg viewBox="0 0 112 96" className="w-full h-full overflow-visible">
          <polygon
            points="16,12 96,48 16,84"
            fill="#FEF3C7"
            stroke="#D97706"
            strokeWidth="2"
            strokeLinejoin="miter"
          />
          <text x="24" y="36" fontSize="13" fontWeight="700" fill="#92400E">+</text>
          <text x="25" y="68" fontSize="15" fontWeight="700" fill="#92400E">−</text>
          {data.shape === 'comparator' && (
            <path d="M40 56 H48 V40 H56" fill="none" stroke="#92400E" strokeWidth="1.5" />
          )}
          <line x1="0" y1="32" x2="16" y2="32" stroke="#D97706" strokeWidth="1.6" />
          <line x1="0" y1="64" x2="16" y2="64" stroke="#D97706" strokeWidth="1.6" />
          <line x1="96" y1="48" x2="112" y2="48" stroke={data.shape === 'comparator' ? '#DC2626' : '#D97706'} strokeWidth="1.6" />
        </svg>
        <Handle
          type="target"
          position={Position.Left}
          id={data.inputs[0]?.id || 'vp'}
          style={{ left: 0, top: 32, background: SIGNAL_COLORS.analog }}
        />
        <Handle
          type="target"
          position={Position.Left}
          id={data.inputs[1]?.id || 'vn'}
          style={{ left: 0, top: 64, background: SIGNAL_COLORS.analog }}
        />
        <Handle
          type="source"
          position={Position.Right}
          id={data.outputs[0]?.id || 'out'}
          style={{ right: 0, top: 48, background: SIGNAL_COLORS[data.outputs[0]?.signal || 'analog'] }}
        />
      </div>
    );
  }

  // --- AMUX (80x128, symmetric handles at y=32, 64, 96 / out y=64) ---
  if (data.shape === 'amux') {
    return (
      <div className="schematic-selected-ring relative w-[80px] h-[128px] select-none">
        <div className="absolute -top-4 left-0 right-0 text-center text-[10.5px] font-semibold text-slate-800 whitespace-nowrap">
          {data.instanceName}
        </div>
        <svg viewBox="0 0 80 128" className="w-full h-full overflow-visible">
          <polygon
            points="16,12 64,28 64,100 16,116"
            fill="#FEF3C7"
            stroke="#D97706"
            strokeWidth="2"
            strokeLinejoin="miter"
          />
          <text x="22" y="36" fontSize="10" fontWeight="600" fill="#78350F">0</text>
          <text x="22" y="68" fontSize="10" fontWeight="600" fill="#78350F">1</text>
          <text x="22" y="100" fontSize="9.5" fontWeight="600" fill="#78350F">sel</text>
          <line x1="0" y1="32" x2="16" y2="32" stroke="#D97706" strokeWidth="1.6" />
          <line x1="0" y1="64" x2="16" y2="64" stroke="#D97706" strokeWidth="1.6" />
          <line x1="0" y1="96" x2="16" y2="96" stroke="#10B981" strokeWidth="1.6" />
          <line x1="64" y1="64" x2="80" y2="64" stroke="#D97706" strokeWidth="1.6" />
        </svg>
        <Handle type="target" position={Position.Left} id={data.inputs[0]?.id || 'in0'} style={{ left: 0, top: 32, background: SIGNAL_COLORS.analog }} />
        <Handle type="target" position={Position.Left} id={data.inputs[1]?.id || 'in1'} style={{ left: 0, top: 64, background: SIGNAL_COLORS.analog }} />
        <Handle type="target" position={Position.Left} id={data.inputs[2]?.id || 'sel'} style={{ left: 0, top: 96, background: SIGNAL_COLORS.digital }} />
        <Handle type="source" position={Position.Right} id={data.outputs[0]?.id || 'out'} style={{ right: 0, top: 64, background: SIGNAL_COLORS.analog }} />
      </div>
    );
  }

  // --- IEEE LOGIC GATES (80x64, handles at y=16,48 or y=32 / out y=32) ---
  if (
    data.shape === 'gate_and' ||
    data.shape === 'gate_or' ||
    data.shape === 'gate_xor' ||
    data.shape === 'gate_not'
  ) {
    return (
      <div className="schematic-selected-ring relative w-[80px] h-[64px] select-none">
        <div className="absolute -top-4 left-0 right-0 text-center text-[10px] font-semibold text-slate-800 whitespace-nowrap">
          {data.instanceName}
        </div>
        <svg viewBox="0 0 80 64" className="w-full h-full overflow-visible">
          {data.shape === 'gate_and' && (
            <path d="M16 10 H36 A22 22 0 0 1 36 54 H16 Z" fill="#F4FBF8" stroke="#334155" strokeWidth="1.8" />
          )}
          {data.shape === 'gate_or' && (
            <path d="M14 10 Q28 32 14 54 H32 Q52 54 64 32 Q52 10 32 10 Z" fill="#F4FBF8" stroke="#334155" strokeWidth="1.8" />
          )}
          {data.shape === 'gate_xor' && (
            <>
              <path d="M8 10 Q22 32 8 54" fill="none" stroke="#334155" strokeWidth="1.8" />
              <path d="M16 10 Q30 32 16 54 H32 Q52 54 64 32 Q52 10 32 10 Z" fill="#F4FBF8" stroke="#334155" strokeWidth="1.8" />
            </>
          )}
          {data.shape === 'gate_not' && (
            <>
              <polygon points="16,10 56,32 16,54" fill="#F4FBF8" stroke="#334155" strokeWidth="1.8" />
              <circle cx="60" cy="32" r="4" fill="#FFFFFF" stroke="#334155" strokeWidth="1.8" />
            </>
          )}
          {data.shape === 'gate_not' ? (
            <line x1="0" y1="32" x2="16" y2="32" stroke="#10B981" strokeWidth="1.6" />
          ) : (
            <>
              <line x1="0" y1="16" x2="19" y2="16" stroke="#10B981" strokeWidth="1.6" />
              <line x1="0" y1="48" x2="19" y2="48" stroke="#10B981" strokeWidth="1.6" />
            </>
          )}
          <line
            x1={data.shape === 'gate_and' ? 58 : 64}
            y1="32"
            x2="80"
            y2="32"
            stroke={SIGNAL_COLORS[data.outputs[0]?.signal || 'digital']}
            strokeWidth="1.6"
          />
        </svg>
        {data.shape === 'gate_not' ? (
          <Handle type="target" position={Position.Left} id={data.inputs[0]?.id || 'a'} style={{ left: 0, top: 32, background: SIGNAL_COLORS.digital }} />
        ) : (
          <>
            <Handle type="target" position={Position.Left} id={data.inputs[0]?.id || 'a'} style={{ left: 0, top: 16, background: SIGNAL_COLORS.digital }} />
            <Handle type="target" position={Position.Left} id={data.inputs[1]?.id || 'b'} style={{ left: 0, top: 48, background: SIGNAL_COLORS.digital }} />
          </>
        )}
        <Handle
          type="source"
          position={Position.Right}
          id={data.outputs[0]?.id || 'out'}
          style={{ right: 0, top: 32, background: SIGNAL_COLORS[data.outputs[0]?.signal || 'digital'] }}
        />
      </div>
    );
  }

  // --- RESISTOR / THERMISTOR (96x64, handles centered at y=32) ---
  if (data.shape === 'resistor' || data.shape === 'thermistor') {
    const isTherm = data.shape === 'thermistor';
    return (
      <div className="schematic-selected-ring relative w-[96px] h-[64px] select-none">
        <div className="absolute top-0 left-0 right-0 text-center text-[10px] font-semibold text-slate-800 whitespace-nowrap leading-[16px]">
          {data.instanceName}
        </div>
        <svg viewBox="0 0 96 64" className="w-full h-full overflow-visible">
          <line x1="0" y1="32" x2="16" y2="32" stroke="#D97706" strokeWidth="1.6" />
          <path
            d="M16 32 L22 21 L30 43 L38 21 L46 43 L54 21 L62 43 L70 21 L76 32"
            fill="none"
            stroke="#475569"
            strokeWidth="1.8"
            strokeLinejoin="miter"
          />
          {isTherm && (
            <>
              <rect x="19" y="19" width="54" height="26" fill="#FEF3C7" fillOpacity="0.4" stroke="#D97706" strokeWidth="1.1" />
              <line x1="20" y1="46" x2="72" y2="18" stroke="#7C3AED" strokeWidth="1.5" />
            </>
          )}
          <line x1="76" y1="32" x2="96" y2="32" stroke="#D97706" strokeWidth="1.6" />
        </svg>
        <div className="absolute bottom-0 left-0 right-0 text-center font-mono text-[9.5px] text-slate-600 leading-[16px] whitespace-nowrap">
          {data.properties.resistanceOhms || data.subtitle}
        </div>
        <Handle type="target" position={Position.Left} id={data.inputs[0]?.id || 'a'} style={{ left: 0, top: 32, background: SIGNAL_COLORS.analog }} />
        <Handle type="source" position={Position.Right} id={data.outputs[0]?.id || 'b'} style={{ right: 0, top: 32, background: SIGNAL_COLORS.analog }} />
      </div>
    );
  }

  // --- VREF (128x32, handle at right=0, top=16) ---
  if (data.shape === 'vref') {
    return (
      <div className="schematic-selected-ring relative w-[128px] h-[32px] select-none">
        <div className="w-full h-full flex items-center gap-1.5 px-2 bg-[#FFFDF5] border border-[#D97706] rounded-[2px] box-border">
          <div className="w-2.5 h-2.5 border border-[#D97706] bg-[#FEF3C7] shrink-0" />
          <div className="flex items-center gap-1.5 min-w-0 truncate">
            <span className="text-[10.5px] font-semibold text-slate-900 truncate">{data.instanceName}</span>
            <span className="font-mono text-[9px] text-[#92400E] shrink-0">
              {data.properties.voltageRef || data.subtitle}
            </span>
          </div>
        </div>
        <Handle type="source" position={Position.Right} id={data.outputs[0]?.id || 'out'} style={{ right: 0, top: 16, background: SIGNAL_COLORS.analog }} />
      </div>
    );
  }

  // --- DFF (80x96, header=32, D=48, CLK=80, Q=48) ---
  if (data.shape === 'dff') {
    return (
      <div className="schematic-selected-ring relative w-[80px] h-[96px] select-none">
        <div className="w-full h-full flex flex-col bg-[#F8FBFF] border-[1.5px] border-[#2563EB] rounded-[2px] box-border overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.06)]">
          <div className="h-[32px] px-1.5 flex items-center justify-center text-[10px] font-semibold bg-[#DBEAFE] text-[#1E3A8A] border-b border-[#2563EB] shrink-0 truncate">
            {data.instanceName}
          </div>
          <div className="flex-1 flex flex-col px-2 text-[9.5px] font-mono text-slate-700">
            <div className="h-[32px] flex items-center justify-between">
              <span>D</span>
              <span>Q</span>
            </div>
            <div className="h-[32px] flex items-center gap-0.5">
              <span className="inline-block w-0 h-0 border-t-[4px] border-t-transparent border-b-[4px] border-b-transparent border-l-[6px] border-l-[#2563EB]" />
              <span className="text-[9px]">CLK</span>
            </div>
          </div>
        </div>
        <Handle type="target" position={Position.Left} id={data.inputs[0]?.id || 'd'} style={{ left: 0, top: 48, background: SIGNAL_COLORS.digital }} />
        <Handle type="target" position={Position.Left} id={data.inputs[1]?.id || 'clk'} style={{ left: 0, top: 80, background: SIGNAL_COLORS.clock }} />
        <Handle type="source" position={Position.Right} id={data.outputs[0]?.id || 'q'} style={{ right: 0, top: 48, background: SIGNAL_COLORS.digital }} />
      </div>
    );
  }

  // --- LUT (128x128, header=32, in0=48, in1=80, in2=112, out0=80) ---
  if (data.shape === 'lut') {
    const bits = (data.properties.truthTable || '0110').padEnd(4, '0').slice(0, 4);
    return (
      <div className="schematic-selected-ring relative w-[128px] h-[128px] select-none">
        <div className="w-full h-full flex flex-col bg-[#F4FBF8] border-[1.5px] border-[#10B981] rounded-[2px] box-border overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.06)]">
          <div className="h-[32px] px-2 flex items-center justify-center text-[10.5px] font-semibold bg-[#D1FAE5] text-[#064E3B] border-b border-[#10B981] shrink-0 truncate">
            {data.instanceName}
          </div>
          <div className="relative h-[96px] px-2 flex items-center justify-between gap-1">
            <div className="flex flex-col text-[9.5px] font-mono text-slate-600 h-full">
              {data.inputs.slice(0, 3).map((p) => (
                <span key={p.id} className="h-[32px] flex items-center leading-none">
                  {p.label}
                </span>
              ))}
            </div>
            <div className="grid grid-cols-2 border border-[#10B981] bg-white font-mono text-[9.5px] text-slate-800 tabular-nums shrink-0">
              {bits.split('').map((b, i) => (
                <span key={i} className="w-4 h-4 flex items-center justify-center border-[0.5px] border-emerald-200">
                  {b}
                </span>
              ))}
            </div>
            <div className="flex flex-col text-[9.5px] font-mono text-slate-600 text-right justify-center h-full">
              <span className="h-[32px] flex items-center justify-end leading-none">
                {data.outputs[0]?.label || 'out0'}
              </span>
            </div>
          </div>
        </div>
        {data.inputs.slice(0, 3).map((p, idx) => (
          <Handle
            key={p.id}
            type="target"
            position={Position.Left}
            id={p.id}
            style={{ left: 0, top: 48 + idx * 32, background: SIGNAL_COLORS[p.signal] }}
          />
        ))}
        {data.outputs.map((p, idx) => (
          <Handle
            key={p.id}
            type="source"
            position={Position.Right}
            id={p.id}
            style={{ right: 0, top: 80 + idx * 32, background: SIGNAL_COLORS[p.signal] }}
          />
        ))}
      </div>
    );
  }

  // --- STANDARD SHARP-CORNERED PSoC PERIPHERAL BLOCK ---
  // Fixed 176px width (11*16), header=32px, subtitle=16px, body = rowCount * 32px.
  // Every handle lands strictly at y = 64 + idx * 32 on the borderless outer wrapper.
  const leftPorts = [
    ...data.inputs.filter((p) => p.side !== 'right').map((p) => ({ ...p, handleType: 'target' as const })),
    ...data.outputs.filter((p) => p.side === 'left').map((p) => ({ ...p, handleType: 'source' as const })),
  ];
  const rightPorts = [
    ...data.outputs.filter((p) => p.side !== 'left').map((p) => ({ ...p, handleType: 'source' as const })),
    ...data.inputs.filter((p) => p.side === 'right').map((p) => ({ ...p, handleType: 'target' as const })),
  ];
  const rowCount = Math.max(leftPorts.length, rightPorts.length, 1);
  const bodyH = rowCount * 32;
  const totalH = 48 + bodyH;

  return (
    <div
      onDoubleClick={handleDoubleClick}
      className="schematic-selected-ring relative select-none"
      style={{ width: BLOCK_WIDTH, height: totalH }}
      title={data.pioProgram ? 'Double-click to open in Visual PIO Studio' : undefined}
    >
      <div
        className="w-full h-full flex flex-col rounded-[3px] border-[1.5px] box-border overflow-hidden shadow-[0_1px_3px_rgba(15,23,42,0.08)] transition-shadow hover:shadow-[0_3px_8px_rgba(15,23,42,0.12)]"
        style={{ borderColor: theme.border, backgroundColor: theme.bodyBg }}
      >
        {/* Colored Header Bar (32px exact) */}
        <div
          className="px-2.5 h-[32px] border-b flex items-center justify-between gap-1.5 shrink-0 box-border"
          style={{ backgroundColor: theme.bg, borderColor: theme.border }}
        >
          <span className="font-display text-[11px] font-bold leading-tight truncate" style={{ color: theme.text }}>
            {data.instanceName}
          </span>
          {data.pioProgram && (
            <span className="font-mono text-[8.5px] font-semibold px-1 bg-white/80 rounded-[2px] shrink-0" style={{ color: theme.text }}>
              {data.properties.pioBlock || data.pioProgram.pioBlock}
            </span>
          )}
        </div>

        {/* Subtitle Bar (16px exact) */}
        <div className="px-2 h-[16px] flex items-center justify-center text-[9px] text-slate-600 font-medium truncate shrink-0 leading-none">
          {data.subtitle}
        </div>

        {/* Body (rowCount * 32px exact) */}
        <div className="relative flex items-start justify-between px-2" style={{ height: bodyH }}>
          {/* Left port labels aligned strictly to 32px slots */}
          <div className="flex flex-col text-[9.5px] font-mono text-slate-700 shrink-0 z-10">
            {leftPorts.map((p) => (
              <span key={`${p.handleType}_${p.id}`} className="h-[32px] flex items-center leading-none whitespace-nowrap">
                {p.label}
              </span>
            ))}
          </div>

          {/* Center vector symbol */}
          {showPreviews && (
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-10">
              <InternalSymbol kind={data.symbolKind} accent={theme.accent} />
              {data.properties.frequencyLabel && rowCount >= 2 && (
                <span className="font-mono text-[8.5px] text-slate-500 mt-0.5 tabular-nums whitespace-nowrap">
                  {data.properties.frequencyLabel}
                </span>
              )}
            </div>
          )}

          {/* Right port labels aligned strictly to 32px slots */}
          <div className="flex flex-col text-[9.5px] font-mono text-slate-700 text-right shrink-0 z-10">
            {rightPorts.map((p) => (
              <span key={`${p.handleType}_${p.id}`} className="h-[32px] flex items-center justify-end leading-none whitespace-nowrap">
                {p.label}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Left Handles (borderless outer coordinates -> exact 16px grid) */}
      {leftPorts.map((p, idx) => (
        <Handle
          key={`${p.handleType}_${p.id}`}
          type={p.handleType}
          position={Position.Left}
          id={p.id}
          style={{
            left: 0,
            top: 64 + idx * 32,
            background: SIGNAL_COLORS[p.signal] || theme.accent,
          }}
        />
      ))}

      {/* Right Handles (borderless outer coordinates -> exact 16px grid) */}
      {rightPorts.map((p, idx) => (
        <Handle
          key={`${p.handleType}_${p.id}`}
          type={p.handleType}
          position={Position.Right}
          id={p.id}
          style={{
            right: 0,
            top: 64 + idx * 32,
            background: SIGNAL_COLORS[p.signal] || theme.accent,
          }}
        />
      ))}
    </div>
  );
}
