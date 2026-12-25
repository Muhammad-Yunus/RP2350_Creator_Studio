import { Lock, PanelLeftClose, PanelLeftOpen, RefreshCw, Unlock } from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore.ts';

interface PinLabelDef {
  label: string;
  gpio?: number;
  kind: 'gpio' | 'power' | 'gnd' | 'ctrl' | 'adc';
  baseBg: string;
  baseText: string;
}

// Electrically accurate Raspberry Pi Pico 2 (RP2350A) 40-pin DIP pinout
// Left side: physical pins 1 -> 20 (top to bottom)
const LEFT_PINS: PinLabelDef[] = [
  { label: 'GP0', gpio: 0, kind: 'gpio', baseBg: '#2563EB', baseText: '#FFFFFF' },
  { label: 'GP1', gpio: 1, kind: 'gpio', baseBg: '#2563EB', baseText: '#FFFFFF' },
  { label: 'GND', kind: 'gnd', baseBg: '#1E293B', baseText: '#FFFFFF' },
  { label: 'GP2', gpio: 2, kind: 'gpio', baseBg: '#0EA5E9', baseText: '#FFFFFF' },
  { label: 'GP3', gpio: 3, kind: 'gpio', baseBg: '#10B981', baseText: '#FFFFFF' },
  { label: 'GP4', gpio: 4, kind: 'gpio', baseBg: '#059669', baseText: '#FFFFFF' },
  { label: 'GP5', gpio: 5, kind: 'gpio', baseBg: '#059669', baseText: '#FFFFFF' },
  { label: 'GND', kind: 'gnd', baseBg: '#1E293B', baseText: '#FFFFFF' },
  { label: 'GP6', gpio: 6, kind: 'gpio', baseBg: '#0D9488', baseText: '#FFFFFF' },
  { label: 'GP7', gpio: 7, kind: 'gpio', baseBg: '#0D9488', baseText: '#FFFFFF' },
  { label: 'GP8', gpio: 8, kind: 'gpio', baseBg: '#0284C7', baseText: '#FFFFFF' },
  { label: 'GP9', gpio: 9, kind: 'gpio', baseBg: '#0284C7', baseText: '#FFFFFF' },
  { label: 'GND', kind: 'gnd', baseBg: '#1E293B', baseText: '#FFFFFF' },
  { label: 'GP10', gpio: 10, kind: 'gpio', baseBg: '#06B6D4', baseText: '#FFFFFF' },
  { label: 'GP11', gpio: 11, kind: 'gpio', baseBg: '#06B6D4', baseText: '#FFFFFF' },
  { label: 'GP12', gpio: 12, kind: 'gpio', baseBg: '#7C3AED', baseText: '#FFFFFF' },
  { label: 'GP13', gpio: 13, kind: 'gpio', baseBg: '#7C3AED', baseText: '#FFFFFF' },
  { label: 'GND', kind: 'gnd', baseBg: '#1E293B', baseText: '#FFFFFF' },
  { label: 'GP14', gpio: 14, kind: 'gpio', baseBg: '#9333EA', baseText: '#FFFFFF' },
  { label: 'GP15', gpio: 15, kind: 'gpio', baseBg: '#9333EA', baseText: '#FFFFFF' },
];

// Right side: physical pins 40 -> 21 (top to bottom)
const RIGHT_PINS: PinLabelDef[] = [
  { label: 'VBUS', kind: 'power', baseBg: '#DC2626', baseText: '#FFFFFF' },
  { label: 'VSYS', kind: 'power', baseBg: '#EA580C', baseText: '#FFFFFF' },
  { label: 'GND', kind: 'gnd', baseBg: '#1E293B', baseText: '#FFFFFF' },
  { label: '3V3_EN', kind: 'ctrl', baseBg: '#F97316', baseText: '#FFFFFF' },
  { label: '3V3', kind: 'power', baseBg: '#EF4444', baseText: '#FFFFFF' },
  { label: 'ADC_VREF', kind: 'ctrl', baseBg: '#64748B', baseText: '#FFFFFF' },
  { label: 'GP28 [ADC2]', gpio: 28, kind: 'adc', baseBg: '#D97706', baseText: '#FFFFFF' },
  { label: 'GND', kind: 'gnd', baseBg: '#1E293B', baseText: '#FFFFFF' },
  { label: 'GP27 [ADC1]', gpio: 27, kind: 'adc', baseBg: '#D97706', baseText: '#FFFFFF' },
  { label: 'GP26 [ADC0]', gpio: 26, kind: 'adc', baseBg: '#D97706', baseText: '#FFFFFF' },
  { label: 'RUN', kind: 'ctrl', baseBg: '#64748B', baseText: '#FFFFFF' },
  { label: 'GP22', gpio: 22, kind: 'gpio', baseBg: '#2563EB', baseText: '#FFFFFF' },
  { label: 'GND', kind: 'gnd', baseBg: '#1E293B', baseText: '#FFFFFF' },
  { label: 'GP21', gpio: 21, kind: 'gpio', baseBg: '#2563EB', baseText: '#FFFFFF' },
  { label: 'GP20', gpio: 20, kind: 'gpio', baseBg: '#2563EB', baseText: '#FFFFFF' },
  { label: 'GP19', gpio: 19, kind: 'gpio', baseBg: '#0EA5E9', baseText: '#FFFFFF' },
  { label: 'GP18', gpio: 18, kind: 'gpio', baseBg: '#0EA5E9', baseText: '#FFFFFF' },
  { label: 'GND', kind: 'gnd', baseBg: '#1E293B', baseText: '#FFFFFF' },
  { label: 'GP17', gpio: 17, kind: 'gpio', baseBg: '#10B981', baseText: '#FFFFFF' },
  { label: 'GP16', gpio: 16, kind: 'gpio', baseBg: '#10B981', baseText: '#FFFFFF' },
];

// Exact vertical center percentages of the 20 castellated pads inside pico2-board.jpg
const FIRST_PIN_PCT = 6.9;
const LAST_PIN_PCT = 95.1;
const PIN_STEP_PCT = (LAST_PIN_PCT - FIRST_PIN_PCT) / 19;

export function PicoPinoutPanel() {
  const {
    resources,
    architecture,
    pinoutLocked,
    pinoutPanelCollapsed,
    setPinoutPanelCollapsed,
    setArchitecture,
    togglePinoutLocked,
    recomputeAnalysis,
    selectNode,
    addSystemLog,
  } = useStudioStore();

  const renderPinTag = (pin: PinLabelDef, side: 'left' | 'right', idx: number) => {
    const active = pin.gpio !== undefined ? resources.activePins[pin.gpio] : undefined;
    const isActive = Boolean(active);
    const bg = active
      ? active.color
      : `color-mix(in srgb, ${pin.baseBg} 13%, #FFFFFF)`;
    const text = active
      ? '#FFFFFF'
      : `color-mix(in srgb, ${pin.baseBg} 68%, #0F172A)`;
    const borderColor = active
      ? active.color
      : `color-mix(in srgb, ${pin.baseBg} 30%, #FFFFFF)`;
    const lineColor = active
      ? active.color
      : `color-mix(in srgb, ${pin.baseBg} 32%, #FFFFFF)`;
    const topPct = FIRST_PIN_PCT + idx * PIN_STEP_PCT;

    return (
      <div
        key={`${side}_${idx}_${pin.label}`}
        style={{ top: `${topPct}%` }}
        className={`absolute left-0 right-0 -translate-y-1/2 flex items-center ${
          side === 'left' ? 'justify-end' : 'justify-start'
        }`}
      >
        {side === 'right' && (
          <span
            className={`w-[7px] shrink-0 pointer-events-none ${isActive ? 'h-[2px]' : 'h-[1px]'}`}
            style={{ backgroundColor: lineColor }}
          />
        )}
        <button
          type="button"
          onClick={() => {
            if (active) {
              selectNode(active.nodeId);
            } else if (pin.gpio !== undefined) {
              addSystemLog('info', `Pin GP${pin.gpio} is currently unassigned.`, 'pinout');
            }
          }}
          title={active ? `${pin.label} → ${active.label} (${active.category})` : `${pin.label} (unassigned)`}
          className={`font-mono text-[8.5px] px-1.5 h-[13px] leading-[11px] rounded-[2.5px] whitespace-nowrap border transition-all hover:scale-105 cursor-pointer text-center tabular-nums ${
            isActive ? 'z-20 font-bold' : 'font-medium opacity-80 hover:opacity-100'
          }`}
          style={{
            backgroundColor: bg,
            color: text,
            borderColor,
            boxShadow: active ? `0 0 0 1px #FFFFFF, 0 1px 4px ${active.color}88` : undefined,
          }}
        >
          {pin.label}
        </button>
        {side === 'left' && (
          <span
            className={`w-[7px] shrink-0 pointer-events-none ${isActive ? 'h-[2px]' : 'h-[1px]'}`}
            style={{ backgroundColor: lineColor }}
          />
        )}
      </div>
    );
  };

  if (pinoutPanelCollapsed) {
    return (
      <aside className="w-[30px] bg-white border-r border-slate-200 flex flex-col items-center shrink-0 overflow-hidden select-none">
        <button
          type="button"
          onClick={() => setPinoutPanelCollapsed(false)}
          title="Expand Device Preview & Pinout Configurator"
          aria-label="Expand Device Preview & Pinout Configurator"
          className="w-full h-full py-3 flex flex-col items-center gap-2.5 text-slate-600 hover:text-[#C51A4A] hover:bg-[#FCE7ED]/50 transition-colors cursor-pointer"
        >
          <PanelLeftOpen className="w-3.5 h-3.5 shrink-0" />
          <span className="[writing-mode:vertical-rl] rotate-180 font-display text-[10.5px] font-bold tracking-wider text-slate-700 whitespace-nowrap">
            Device Preview &amp; Pinout Configurator
          </span>
        </button>
      </aside>
    );
  }

  return (
    <aside className="w-[300px] bg-white border-r border-slate-200 flex flex-col shrink-0 overflow-hidden">
      {/* Header matching mockup */}
      <div className="px-2.5 py-2 flex items-center justify-between gap-1 shrink-0">
        <h2 className="font-display text-[10.5px] font-bold tracking-tight text-slate-900 leading-tight truncate">
          Device Preview &amp; Pinout Configurator
        </h2>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              recomputeAnalysis();
              const s = useStudioStore.getState();
              if (!s.dirty && s.projectSlug) {
                void s.loadProjectBySlug(s.projectSlug);
              }
            }}
            className="p-1 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-[4px] cursor-pointer"
            title="Sync pinout with disk and re-run DRC"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={togglePinoutLocked}
            className="p-1 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-[4px] cursor-pointer"
            title={pinoutLocked ? 'Unlock pin assignments' : 'Lock pin assignments'}
          >
            {pinoutLocked ? <Lock className="w-3.5 h-3.5 text-[#C51A4A]" /> : <Unlock className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => setPinoutPanelCollapsed(true)}
            className="p-1 text-slate-500 hover:text-[#C51A4A] hover:bg-slate-100 rounded-[4px] cursor-pointer"
            title="Collapse Device Preview & Pinout Configurator"
            aria-label="Collapse Device Preview & Pinout Configurator"
          >
            <PanelLeftClose className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Interactive Real Raspberry Pi Pico 2 Board with Flush-Connected Pin Callouts */}
      <div className="flex-1 overflow-y-auto px-1 py-1.5 flex flex-col items-center min-h-0">
        <div className="my-auto flex flex-col items-center">
          <div className="flex items-stretch justify-center">
            {/* Left 20 pins tucked into photo's white side margin so ticks touch gold pads */}
            <div className="relative z-10 -mr-[9px] w-[46px] h-[420px] shrink-0">
              {LEFT_PINS.map((p, idx) => renderPinTag(p, 'left', idx))}
            </div>

            {/* Official Pico 2 top-down PCB photo */}
            <div className="relative h-[420px] flex items-center justify-center shrink-0">
              <img
                src="/assets/pico2-board.jpg"
                alt="Raspberry Pi Pico 2 (RP2350A) top-down board view"
                referrerPolicy="no-referrer"
                className="h-[420px] w-auto object-contain select-none pointer-events-none mix-blend-multiply"
              />
            </div>

            {/* Right 20 pins tucked into photo's white side margin so ticks touch gold pads */}
            <div className="relative z-10 -ml-[9px] w-[82px] h-[420px] shrink-0">
              {RIGHT_PINS.map((p, idx) => renderPinTag(p, 'right', idx))}
            </div>
          </div>

          {/* SWD DEBUG bottom callout centered directly under the PCB silkscreen */}
          <div className="flex flex-col items-center mt-0.5 mr-[36px]">
            <span className="w-[1px] h-1.5 bg-slate-300" />
            <span className="font-mono text-[8px] font-medium px-2 py-[1.5px] rounded-[2.5px] bg-slate-100 text-slate-500 border border-slate-200 tracking-wider">
              DEBUG (SWD)
            </span>
          </div>
        </div>
      </div>

      {/* Bottom Inset Resources Card (matching mockup card geometry & badge colors) */}
      <div className="mx-2.5 mb-2 p-2.5 rounded-[8px] border border-slate-200 bg-slate-50/60 shrink-0">
        <div className="text-[12px] font-display font-bold text-slate-900 mb-1">
          Resources
        </div>
        <div className="text-[10px] text-slate-600 space-y-0.5 mb-1.5 leading-snug">
          <div>
            <span className="font-semibold text-slate-800">SoC:</span>{' '}
            <span>RP2350A (Dual Cortex-M33 / Hazard3 RISC-V)</span>
          </div>
          <div className="tabular-nums">
            <span className="font-semibold text-slate-800">Memory:</span>{' '}
            <span>520KB SRAM | 4MB Flash</span>
          </div>
        </div>

        {/* Core Architecture Switcher */}
        <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-200/80 rounded-[5px] mb-1.5">
          <button
            type="button"
            onClick={() => setArchitecture('rp2350-arm-s')}
            className={`py-1 text-[9.5px] font-semibold rounded-[4px] transition-colors cursor-pointer whitespace-nowrap ${
              architecture === 'rp2350-arm-s'
                ? 'bg-white text-[#881337] shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            ARM Cortex-M33
          </button>
          <button
            type="button"
            onClick={() => setArchitecture('rp2350-riscv')}
            className={`py-1 text-[9.5px] font-semibold rounded-[4px] transition-colors cursor-pointer whitespace-nowrap ${
              architecture === 'rp2350-riscv'
                ? 'bg-white text-[#1E3A8A] shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            RISC-V Hazard3
          </button>
        </div>

        {/* Utilization Badges matching mockup pastel tints */}
        <div className="flex flex-wrap gap-1 font-mono text-[9.5px] font-semibold tabular-nums">
          <span className="px-1.5 py-0.5 rounded-[4px] bg-[#FCE7ED] text-[#9F1239]">
            PIO ({resources.pioBlocksUsed}/{resources.pioBlocksTotal})
          </span>
          <span className="px-1.5 py-0.5 rounded-[4px] bg-[#D1FAE5] text-[#065F46]">
            SM ({resources.smUsed}/{resources.smTotal})
          </span>
          <span className="px-1.5 py-0.5 rounded-[4px] bg-[#DCFCE7] text-[#166534]">
            DMA ({resources.dmaUsed}/{resources.dmaTotal})
          </span>
          <span className={`px-1.5 py-0.5 rounded-[4px] ${resources.pwmUsed > 0 ? 'bg-[#CCFBF1] text-[#115E59]' : 'bg-slate-100 text-slate-500'}`}>
            PWM{resources.pwmUsed > 0 ? ` (${resources.pwmUsed})` : ''}
          </span>
          <span className={`px-1.5 py-0.5 rounded-[4px] ${resources.hstxUsed ? 'bg-[#F3E8FF] text-[#6B21A8]' : 'bg-[#F3E8FF]/60 text-[#7E22CE]/70'}`}>
            HSTX
          </span>
          <span className={`px-1.5 py-0.5 rounded-[4px] ${resources.usbUsed ? 'bg-[#DBEAFE] text-[#1E40AF]' : 'bg-slate-100 text-slate-500'}`}>
            USB
          </span>
          <span className={`px-1.5 py-0.5 rounded-[4px] ${resources.adcUsed > 0 ? 'bg-[#FEF3C7] text-[#92400E]' : 'bg-[#FEF3C7]/60 text-[#92400E]/70'}`}>
            ADC{resources.adcUsed > 0 ? ` (${resources.adcUsed})` : ''}
          </span>
        </div>
      </div>
    </aside>
  );
}
