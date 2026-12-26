import React, { useMemo, useState } from 'react';
import {
  Activity,
  FileCode2,
  Lock,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Trash2,
  Usb,
} from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore.ts';
import { serialSession } from './BottomTerminalPanel.tsx';
import { LiveProbeScope } from './LiveProbeScope.tsx';
import { LiveProbeAnalytics } from './LiveProbeAnalytics.tsx';
import { parseTelemetryLine, type ParsedTelemetryFrame } from '../utils/telemetryParser.ts';
import {
  createDefaultDecoderConfig,
  createDefaultTriggerConfig,
  decodeProtocol,
  evaluateTriggers,
  type DecoderConfig,
  type TriggerConfig,
} from '../utils/probeEngine.ts';
import { getPinOrientation, type SchematicEdge, type SchematicNode } from '../../shared/types.ts';

const CLOCK_PRESETS = [
  { label: '12 MHz (Crystal)', hz: 12_000_000 },
  { label: '48 MHz (USB / ADC)', hz: 48_000_000 },
  { label: '96 MHz', hz: 96_000_000 },
  { label: '120 MHz', hz: 120_000_000 },
  { label: '125 MHz (RP2040 Compat)', hz: 125_000_000 },
  { label: '133 MHz', hz: 133_000_000 },
  { label: '150 MHz (RP2350 Default)', hz: 150_000_000 },
  { label: '200 MHz (Overclock)', hz: 200_000_000 },
  { label: '250 MHz (High Perf)', hz: 250_000_000 },
];

const CORE_MODES = [
  'Dual Cortex-M33 (150 MHz)',
  'Dual Hazard3 RISC-V (150 MHz)',
  'Hybrid M33 + Hazard3',
  'Single Cortex-M33 Low Power',
];

const PROTOCOL_OPTIONS_BY_CATALOG: Record<string, string[]> = {
  hw_uart: ['UART0 8N1', 'UART1 8N1'],
  hw_uart_spi_i2c: ['UART0 8N1', 'UART1 8N1'],
  hw_spi: [
    'SPI0 Mode 0',
    'SPI0 Mode 1',
    'SPI0 Mode 2',
    'SPI0 Mode 3',
    'SPI1 Mode 0',
    'SPI1 Mode 1',
    'SPI1 Mode 2',
    'SPI1 Mode 3',
  ],
  hw_i2c: ['I2C0 400 kHz', 'I2C0 100 kHz', 'I2C1 400 kHz', 'I2C1 100 kHz'],
  onewire_ir_dshot: ['DShot150', 'DShot300', 'DShot600', '1-Wire DS18B20', 'NEC IR 38 kHz'],
  hstx_dvi: ['DVI 640x480@60Hz', 'DVI 320x240@60Hz', 'DVI 720p Reduced'],
  pio_vga: ['VGA 640x480@60Hz', 'VGA 320x240@60Hz', 'SVGA 800x600@56Hz'],
  st7789_spi: ['SPI 62.5 MHz (DMA)', 'SPI 31.25 MHz', 'SPI 15 MHz'],
  tinyusb_cdc: ['CDC ACM 115200', 'CDC ACM Dual Port', 'CDC + MSC Composite'],
  tinyusb_hid: ['HID Keyboard Boot', 'HID Mouse', 'HID Gamepad', 'CDC + HID Composite'],
  security_trng: ['SHA-256 + TRNG', 'SHA-256 Only', 'TRNG Only'],
  dma_channel: ['32-bit paced transfer', '16-bit paced transfer', '8-bit stream transfer', 'Ping-Pong Ring Buffer'],
  ws2812_driver: ['WS2812B 800 kHz GRB', 'SK6812 800 kHz RGBW', 'WS2811 400 kHz RGB'],
  pio_spi_qspi: ['I2S Stereo 48 kHz 16-bit', 'I2S Stereo 44.1 kHz 24-bit', 'SPI Master Mode 0', 'QSPI 4-bit Fast'],
};

const BAUD_RATE_OPTIONS = [9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600];
const SPI_SPEED_OPTIONS = [
  { label: '1 MHz', hz: 1_000_000 },
  { label: '4 MHz', hz: 4_000_000 },
  { label: '10 MHz', hz: 10_000_000 },
  { label: '20 MHz', hz: 20_000_000 },
  { label: '31.25 MHz', hz: 31_250_000 },
  { label: '62.5 MHz', hz: 62_500_000 },
];
const I2C_FREQ_OPTIONS = [
  { label: '100 kHz (Standard)', hz: 100_000 },
  { label: '400 kHz (Fast)', hz: 400_000 },
  { label: '1 MHz (Fast+)', hz: 1_000_000 },
];
const PWM_FREQ_OPTIONS = ['50 Hz (Servo)', '490 Hz', '1 kHz', '10 kHz', '20 kHz', '25 kHz (Fan)', '50 kHz', '100 kHz'];
const VREF_OPTIONS = ['1.024V', '1.25V', '2.048V', '2.50V', '3.00V', '3.30V'];
const RESISTOR_OPTIONS = ['220Ω', '330Ω', '1K', '2.2K', '4.7K', '10K', '47K', '100K', '10kΩ NTC', '100kΩ NTC'];
const LUT_PRESETS = [
  { label: '0110 (XOR)', value: '0110' },
  { label: '1000 (AND)', value: '1000' },
  { label: '1110 (OR)', value: '1110' },
  { label: '0111 (NAND)', value: '0111' },
  { label: '0001 (NOR)', value: '0001' },
  { label: '1001 (XNOR)', value: '1001' },
];
const PIO_CLKDIV_PRESETS = [1, 2, 4, 8, 12.5, 18.75, 25, 50, 100];
const WATCHDOG_OPTIONS = [250, 500, 1000, 2000, 4000, 8000];

const FIELD_CLS =
  'w-full px-2.5 py-1.5 font-mono text-[11px] border border-slate-200 rounded-[6px] bg-white focus:outline-none focus:border-[#C51A4A] disabled:bg-slate-100 disabled:text-slate-400';

function ComponentPropertiesForm({
  selectedNode,
  nodes,
  edges,
  compact,
  pinoutLocked,
  onUpdateData,
  onUpdateProperty,
  onOpenPio,
  onDelete,
}: {
  selectedNode: SchematicNode | null;
  nodes: SchematicNode[];
  edges: SchematicEdge[];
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

  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const p = selectedNode.data.properties;
  const cat = selectedNode.data.catalogId;
  const shape = selectedNode.data.shape;
  const isClock = cat === 'clock_pll_sys' || cat === 'clock_pll_usb';
  const isCore = cat === 'core_config';
  const isWatchdog = cat === 'watchdog_reset';
  const isAdc = cat === 'adc_sar' || selectedNode.data.symbolKind === 'adc';
  const isPwm = cat === 'pwm_slice' || selectedNode.data.symbolKind === 'pwm';
  const isDma = cat === 'dma_channel' || selectedNode.data.symbolKind === 'dma';
  const hasPioProgram = Boolean(selectedNode.data.pioProgram);
  const isUartBlock = !hasPioProgram && (cat === 'hw_uart' || cat === 'hw_uart_spi_i2c' || selectedNode.data.symbolKind === 'uart');
  const isSpiBlock = !hasPioProgram && (cat === 'hw_spi' || selectedNode.data.symbolKind === 'spi');
  const isI2cBlock =
    !hasPioProgram &&
    !['ssd1306_oled', 'mpu6050_imu', 'bme280_env'].includes(cat) &&
    (cat === 'hw_i2c' || selectedNode.data.symbolKind === 'i2c');
  const isMessageBlock = cat === 'text_message' || selectedNode.data.symbolKind === 'message';
  const isSerialBlock = isUartBlock || isSpiBlock || isI2cBlock;
  const isReg = cat === 'control_reg' || cat === 'status_reg';
  const protocolOptions = PROTOCOL_OPTIONS_BY_CATALOG[cat];

  // Context-aware wiring links to prevent duplicate settings
  const pwmOutPinNode = isPwm
    ? edges
        .filter((e) => e.source === selectedNode.id)
        .map((e) => nodeById.get(e.target))
        .find((n) => n && n.data.shape === 'pin' && n.data.properties.direction !== 'IN') || null
    : null;
  const pwmDutyCtrlNode = isPwm
    ? edges
        .filter((e) => e.target === selectedNode.id && (e.targetHandle === 'duty' || e.data?.signal !== 'clock'))
        .map((e) => nodeById.get(e.source))
        .find((n) => n && n.data.catalogId === 'control_reg') || null
    : null;
  const ctrlPwmTargetNodes =
    cat === 'control_reg'
      ? edges
          .filter((e) => e.source === selectedNode.id)
          .map((e) => nodeById.get(e.target))
          .filter(
            (n): n is SchematicNode =>
              Boolean(n && (n.data.catalogId === 'pwm_slice' || n.data.symbolKind === 'pwm')),
          )
      : [];
  const isCtrlDrivingPwm = ctrlPwmTargetNodes.length > 0;
  const adcInPinNode = (() => {
    if (!isAdc) return null;
    const glue = new Set(['opamp', 'amux', 'resistor', 'thermistor', 'comparator']);
    const visited = new Set<string>([selectedNode.id]);
    const queue: string[] = [selectedNode.id];
    while (queue.length > 0) {
      const curId = queue.shift()!;
      for (const e of edges) {
        if (e.target !== curId) continue;
        const src = nodeById.get(e.source);
        if (!src || visited.has(src.id)) continue;
        visited.add(src.id);
        if (src.data.shape === 'pin') return src;
        if (glue.has(src.data.catalogId)) queue.push(src.id);
      }
    }
    return null;
  })();
  const findConnectedPin = (handleId: string, dir: 'source' | 'target'): SchematicNode | null => {
    const match = edges.find((e) =>
      dir === 'source'
        ? e.source === selectedNode.id && e.sourceHandle === handleId
        : e.target === selectedNode.id && e.targetHandle === handleId,
    );
    if (!match) return null;
    const other = nodeById.get(dir === 'source' ? match.target : match.source);
    return other && other.data.shape === 'pin' ? other : null;
  };
  const uartTxPinNode = isUartBlock ? findConnectedPin('tx', 'source') : null;
  const uartRxPinNode = isUartBlock ? findConnectedPin('rx', 'target') : null;
  const spiPinLinks = isSpiBlock
    ? [
        { label: 'SCK', node: findConnectedPin('sck', 'source') },
        { label: 'MOSI', node: findConnectedPin('mosi', 'source') },
        { label: 'CS', node: findConnectedPin('cs', 'source') },
        { label: 'MISO', node: findConnectedPin('miso', 'target') },
      ].filter((x): x is { label: string; node: SchematicNode } => Boolean(x.node))
    : [];
  const i2cPinLinks = isI2cBlock
    ? [
        { label: 'SDA', node: findConnectedPin('sda', 'source') },
        { label: 'SCL', node: findConnectedPin('scl', 'source') },
      ].filter((x): x is { label: string; node: SchematicNode } => Boolean(x.node))
    : [];
  const isPioBlock =
    Boolean(selectedNode.data.pioProgram) ||
    cat === 'pio_sm' ||
    cat === 'custom_pio_asm' ||
    cat === 'pio_spi_qspi' ||
    cat === 'ws2812_driver' ||
    cat === 'quad_decoder' ||
    cat === 'onewire_ir_dshot';
  const pioPinLinks = isPioBlock
    ? (() => {
        const seen = new Set<string>();
        const list: Array<{ label: string; node: SchematicNode }> = [];
        for (const e of edges) {
          if (e.source === selectedNode.id) {
            const tgt = nodeById.get(e.target);
            if (tgt && tgt.data.shape === 'pin' && !seen.has(tgt.id)) {
              seen.add(tgt.id);
              list.push({ label: (e.sourceHandle || 'OUT').toUpperCase(), node: tgt });
            }
          } else if (e.target === selectedNode.id) {
            const src = nodeById.get(e.source);
            if (src && src.data.shape === 'pin' && !seen.has(src.id)) {
              seen.add(src.id);
              list.push({ label: (e.targetHandle || 'IN').toUpperCase(), node: src });
            }
          }
        }
        return list;
      })()
    : [];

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
          className={FIELD_CLS}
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

      {/* --- CLOCK SOURCE --- */}
      {isClock && (
        <label className="block">
          <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Clock Frequency Preset</span>
          <select
            value={p.frequencyLabel || '150 MHz'}
            onChange={(e) => {
              const found = CLOCK_PRESETS.find((c) => `${c.hz / 1_000_000} MHz` === e.target.value);
              onUpdateProperty(selectedNode.id, 'frequencyLabel', e.target.value);
              if (found) onUpdateProperty(selectedNode.id, 'frequencyHz', found.hz);
            }}
            className={FIELD_CLS}
          >
            {CLOCK_PRESETS.map((c) => (
              <option key={c.hz} value={`${c.hz / 1_000_000} MHz`}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
      )}

      {/* --- CORE CONFIG --- */}
      {isCore && (
        <label className="block">
          <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Core Architecture Mode</span>
          <select
            value={p.coreMode || CORE_MODES[0]}
            onChange={(e) => onUpdateProperty(selectedNode.id, 'coreMode', e.target.value)}
            className={FIELD_CLS}
          >
            {CORE_MODES.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>
      )}

      {/* --- WATCHDOG --- */}
      {isWatchdog && (
        <label className="block">
          <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Watchdog Timeout</span>
          <select
            value={p.watchdogTimeoutMs ?? 1000}
            onChange={(e) => onUpdateProperty(selectedNode.id, 'watchdogTimeoutMs', Number(e.target.value))}
            className={FIELD_CLS}
          >
            {WATCHDOG_OPTIONS.map((ms) => (
              <option key={ms} value={ms}>
                {ms} ms
              </option>
            ))}
          </select>
        </label>
      )}

      {/* --- PROTOCOL ENUM --- */}
      {(protocolOptions || (!compact && p.protocol !== undefined)) && (
        <label className="block">
          <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Protocol / Mode</span>
          {protocolOptions ? (
            <select
              value={p.protocol || protocolOptions[0]}
              onChange={(e) => onUpdateProperty(selectedNode.id, 'protocol', e.target.value)}
              className={FIELD_CLS}
            >
              {!protocolOptions.includes(p.protocol || '') && p.protocol && (
                <option value={p.protocol}>{p.protocol}</option>
              )}
              {protocolOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          ) : (
            <input
              type="text"
              value={p.protocol || ''}
              onChange={(e) => onUpdateProperty(selectedNode.id, 'protocol', e.target.value)}
              className={FIELD_CLS}
            />
          )}
        </label>
      )}

      {/* --- UART --- */}
      {!compact && isUartBlock && (
        <>
          <label className="block">
            <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Baud Rate</span>
            <select
              value={p.uartBaudRate ?? 115200}
              onChange={(e) => onUpdateProperty(selectedNode.id, 'uartBaudRate', Number(e.target.value))}
              className={FIELD_CLS}
            >
              {BAUD_RATE_OPTIONS.map((b) => (
                <option key={b} value={b}>
                  {b} baud
                </option>
              ))}
            </select>
          </label>
          <div className="px-2.5 py-1.5 rounded-[6px] border border-slate-200 bg-slate-50/80 space-y-0.5">
            <div className="text-[10px] font-medium text-slate-500">Connected Pin Terminals</div>
            {uartTxPinNode || uartRxPinNode ? (
              <>
                {uartTxPinNode && (
                  <div className="font-mono text-[11px] font-semibold text-slate-800 truncate">
                    TX: {uartTxPinNode.data.instanceName}
                  </div>
                )}
                {uartRxPinNode && (
                  <div className="font-mono text-[11px] font-semibold text-slate-800 truncate">
                    RX: {uartRxPinNode.data.instanceName}
                  </div>
                )}
              </>
            ) : (
              <div className="text-[10.5px] text-slate-500">
                Hubungkan Pin Terminal ke <span className="font-mono text-slate-700">tx_pin</span> &amp;{' '}
                <span className="font-mono text-slate-700">rx_pin</span> di kanvas.
              </div>
            )}
          </div>
        </>
      )}

      {/* --- SPI MASTER --- */}
      {!compact && isSpiBlock && (
        <>
          <label className="block">
            <span className="block text-[10.5px] font-medium text-slate-600 mb-1">SPI Clock Speed</span>
            <select
              value={p.spiBaudRate ?? 10_000_000}
              onChange={(e) => onUpdateProperty(selectedNode.id, 'spiBaudRate', Number(e.target.value))}
              className={FIELD_CLS}
            >
              {SPI_SPEED_OPTIONS.map((opt) => (
                <option key={opt.hz} value={opt.hz}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
          <div className="px-2.5 py-1.5 rounded-[6px] border border-slate-200 bg-slate-50/80 space-y-0.5">
            <div className="text-[10px] font-medium text-slate-500">Connected Pin Terminals</div>
            {spiPinLinks.length > 0 ? (
              spiPinLinks.map((item) => (
                <div key={item.label} className="font-mono text-[11px] font-semibold text-slate-800 truncate">
                  {item.label}: {item.node.data.instanceName}
                </div>
              ))
            ) : (
              <div className="text-[10.5px] text-slate-500">
                Hubungkan Pin Terminal ke <span className="font-mono text-slate-700">sck_pin</span>,{' '}
                <span className="font-mono text-slate-700">mosi_pin</span>,{' '}
                <span className="font-mono text-slate-700">cs_pin</span>,{' '}
                <span className="font-mono text-slate-700">miso_pin</span>.
              </div>
            )}
          </div>
        </>
      )}

      {/* --- I2C MASTER --- */}
      {!compact && isI2cBlock && (
        <>
          <label className="block">
            <span className="block text-[10.5px] font-medium text-slate-600 mb-1">I2C Bus Frequency</span>
            <select
              value={p.i2cFreqHz ?? 400_000}
              onChange={(e) => onUpdateProperty(selectedNode.id, 'i2cFreqHz', Number(e.target.value))}
              className={FIELD_CLS}
            >
              {I2C_FREQ_OPTIONS.map((opt) => (
                <option key={opt.hz} value={opt.hz}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
          <div className="px-2.5 py-1.5 rounded-[6px] border border-slate-200 bg-slate-50/80 space-y-0.5">
            <div className="text-[10px] font-medium text-slate-500">Connected Pin Terminals</div>
            {i2cPinLinks.length > 0 ? (
              i2cPinLinks.map((item) => (
                <div key={item.label} className="font-mono text-[11px] font-semibold text-slate-800 truncate">
                  {item.label}: {item.node.data.instanceName}
                </div>
              ))
            ) : (
              <div className="text-[10.5px] text-slate-500">
                Hubungkan Pin Terminal ke <span className="font-mono text-slate-700">sda_pin</span> &amp;{' '}
                <span className="font-mono text-slate-700">scl_pin</span> di kanvas.
              </div>
            )}
          </div>
        </>
      )}

      {/* --- MESSAGE GENERATOR --- */}
      {!compact && isMessageBlock && (
        <>
          <label className="block">
            <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Message Text</span>
            <input
              type="text"
              value={p.messageText ?? 'Hello, Pico 2!'}
              onChange={(e) => {
                const next = e.target.value;
                const iv = Math.min(60000, Math.max(50, Math.round(p.sendIntervalMs ?? 1000)));
                const ivLabel = iv >= 1000 && iv % 1000 === 0 ? `${iv / 1000} s` : `${iv} ms`;
                onUpdateProperty(selectedNode.id, 'messageText', next);
                onUpdateData(selectedNode.id, { subtitle: `"${next}" · ${ivLabel}` });
              }}
              className={FIELD_CLS}
            />
          </label>
          <label className="block">
            <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Send Interval (ms)</span>
            <input
              type="number"
              min={50}
              max={60000}
              step={50}
              value={p.sendIntervalMs ?? 1000}
              onChange={(e) => {
                const iv = Math.min(60000, Math.max(50, Number(e.target.value) || 1000));
                const txt = p.messageText ?? 'Hello, Pico 2!';
                const ivLabel = iv >= 1000 && iv % 1000 === 0 ? `${iv / 1000} s` : `${iv} ms`;
                onUpdateProperty(selectedNode.id, 'sendIntervalMs', iv);
                onUpdateData(selectedNode.id, { subtitle: `"${txt}" · ${ivLabel}` });
              }}
              className={FIELD_CLS}
            />
          </label>
          <div className="px-2.5 py-1.5 rounded-[6px] border border-slate-200 bg-slate-50/80 text-[10.5px] text-slate-500">
            Hubungkan <span className="font-mono text-slate-700">msg_out</span> ke{' '}
            <span className="font-mono text-slate-700">data_in</span> pada blok UART. Untuk mode{' '}
            <strong className="text-slate-700">Echo</strong>, hapus blok ini lalu tarik kabel{' '}
            <span className="font-mono text-slate-700">data_out → data_in</span>.
          </div>
        </>
      )}

      {/* --- PIO STATE MACHINE --- */}
      {selectedNode.data.pioProgram && (
        <>
          <div className="grid grid-cols-2 gap-1.5">
            <label className="block">
              <span className="block text-[10.5px] font-medium text-slate-600 mb-1">PIO Block</span>
              <select
                value={p.pioBlock || selectedNode.data.pioProgram.pioBlock}
                onChange={(e) => onUpdateProperty(selectedNode.id, 'pioBlock', e.target.value)}
                className={FIELD_CLS}
              >
                <option value="PIO0">PIO0</option>
                <option value="PIO1">PIO1</option>
                <option value="PIO2">PIO2</option>
              </select>
            </label>

            <label className="block">
              <span className="block text-[10.5px] font-medium text-slate-600 mb-1">State Machine</span>
              <select
                value={p.stateMachine || selectedNode.data.pioProgram.stateMachine}
                onChange={(e) => onUpdateProperty(selectedNode.id, 'stateMachine', e.target.value)}
                className={FIELD_CLS}
              >
                <option value="SM0">SM0</option>
                <option value="SM1">SM1</option>
                <option value="SM2">SM2</option>
                <option value="SM3">SM3</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <label className="block">
              <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Clock Div</span>
              <input
                type="number"
                min={1}
                max={65535}
                step={0.25}
                value={p.clockDiv ?? selectedNode.data.pioProgram.clockDiv}
                onChange={(e) => onUpdateProperty(selectedNode.id, 'clockDiv', Math.max(1, Number(e.target.value) || 1))}
                className={FIELD_CLS}
              />
            </label>

            <label className="block">
              <span className="block text-[10.5px] font-medium text-slate-600 mb-1">FIFO Join</span>
              <select
                value={p.fifoJoin || selectedNode.data.pioProgram.fifoJoin}
                onChange={(e) => onUpdateProperty(selectedNode.id, 'fifoJoin', e.target.value)}
                className={FIELD_CLS}
              >
                <option value="NONE">NONE</option>
                <option value="TX">TX</option>
                <option value="RX">RX</option>
              </select>
            </label>
          </div>

          {!compact && (
            <label className="block">
              <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Clock Div Preset</span>
              <select
                value={String(p.clockDiv ?? selectedNode.data.pioProgram.clockDiv)}
                onChange={(e) => onUpdateProperty(selectedNode.id, 'clockDiv', Number(e.target.value))}
                className={FIELD_CLS}
              >
                {PIO_CLKDIV_PRESETS.map((div) => (
                  <option key={div} value={String(div)}>
                    ÷ {div}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className="px-2.5 py-1.5 rounded-[6px] border border-slate-200 bg-slate-50/80 space-y-0.5">
            <div className="text-[10px] font-medium text-slate-500">Connected Pin Terminals</div>
            {pioPinLinks.length > 0 ? (
              pioPinLinks.map((item) => (
                <div key={item.node.id} className="font-mono text-[11px] font-semibold text-slate-800 truncate">
                  {item.label}: {item.node.data.instanceName}
                </div>
              ))
            ) : (
              <div className="text-[10.5px] text-slate-500">
                Hubungkan <span className="font-mono text-slate-700">GPIO Pin Terminal</span> ke port PIO di kanvas.
              </div>
            )}
          </div>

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

      {/* --- CONNECTED PIN TERMINALS (for PIO blocks without pioProgram attached) --- */}
      {isPioBlock && !selectedNode.data.pioProgram && (
        <div className="px-2.5 py-1.5 rounded-[6px] border border-slate-200 bg-slate-50/80 space-y-0.5">
          <div className="text-[10px] font-medium text-slate-500">Connected Pin Terminals</div>
          {pioPinLinks.length > 0 ? (
            pioPinLinks.map((item) => (
              <div key={item.node.id} className="font-mono text-[11px] font-semibold text-slate-800 truncate">
                {item.label}: {item.node.data.instanceName}
              </div>
            ))
          ) : (
            <div className="text-[10.5px] text-slate-500">
              Hubungkan <span className="font-mono text-slate-700">GPIO Pin Terminal</span> ke port PIO di kanvas.
            </div>
          )}
        </div>
      )}

      {/* --- GPIO PIN ASSIGNMENT (strictly GPIO Pin Terminal only) --- */}
      {shape === 'pin' && (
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
            value={p.gpio ?? 16}
            onChange={(e) => onUpdateProperty(selectedNode.id, 'gpio', Number(e.target.value))}
            className={FIELD_CLS}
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

      {/* --- GPIO PIN ELECTRICAL SETTINGS --- */}
      {!compact && shape === 'pin' && (
        <>
          <div className="block">
            <span className="flex items-center justify-between text-[10.5px] font-medium text-slate-600 mb-1">
              <span>Pin Orientation</span>
              <kbd className="font-mono text-[9.5px] text-slate-500 bg-slate-100 border border-slate-200 rounded px-1 py-0 leading-[14px]">
                R
              </kbd>
            </span>
            <div className="flex items-center gap-1.5">
              <select
                value={getPinOrientation(selectedNode.data)}
                onChange={(e) => onUpdateProperty(selectedNode.id, 'pinOrientation', e.target.value)}
                className={FIELD_CLS}
              >
                <option value="RIGHT">Label Right (Port ←)</option>
                <option value="LEFT">Label Left (Port →)</option>
              </select>
              <button
                type="button"
                title="Rotate / Flip Pin (R)"
                aria-label="Rotate / Flip Pin"
                onClick={() =>
                  onUpdateProperty(
                    selectedNode.id,
                    'pinOrientation',
                    getPinOrientation(selectedNode.data) === 'RIGHT' ? 'LEFT' : 'RIGHT',
                  )
                }
                className="shrink-0 h-[30px] w-[30px] flex items-center justify-center rounded-[5px] border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <label className="block">
              <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Direction</span>
              <select
                value={p.direction || 'OUT'}
                onChange={(e) => onUpdateProperty(selectedNode.id, 'direction', e.target.value)}
                className={FIELD_CLS}
              >
                <option value="OUT">Output</option>
                <option value="IN">Input</option>
                <option value="BIDIR">Bidirectional</option>
              </select>
            </label>
            <label className="block">
              <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Pull Resistor</span>
              <select
                value={p.pullMode || 'NONE'}
                onChange={(e) => onUpdateProperty(selectedNode.id, 'pullMode', e.target.value)}
                className={FIELD_CLS}
              >
                <option value="NONE">None (Floating)</option>
                <option value="PULL_UP">Pull-Up</option>
                <option value="PULL_DOWN">Pull-Down</option>
              </select>
            </label>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <label className="block">
              <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Drive Strength</span>
              <select
                value={p.driveStrength || '4mA'}
                onChange={(e) => onUpdateProperty(selectedNode.id, 'driveStrength', e.target.value)}
                className={FIELD_CLS}
              >
                <option value="2mA">2 mA</option>
                <option value="4mA">4 mA</option>
                <option value="8mA">8 mA</option>
                <option value="12mA">12 mA</option>
              </select>
            </label>
            <label className="block">
              <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Slew Rate</span>
              <select
                value={p.slewRate || 'SLOW'}
                onChange={(e) => onUpdateProperty(selectedNode.id, 'slewRate', e.target.value)}
                className={FIELD_CLS}
              >
                <option value="SLOW">Slow</option>
                <option value="FAST">Fast</option>
              </select>
            </label>
          </div>
        </>
      )}

      {/* --- PWM SLICE --- */}
      {isPwm && (
        <>
          {pwmOutPinNode ? (
            <div className="px-2.5 py-1.5 rounded-[6px] border border-slate-200 bg-slate-50/80">
              <div className="text-[10px] font-medium text-slate-500">Output Pin Terminal</div>
              <div className="font-mono text-[11px] font-semibold text-slate-800 truncate">
                {pwmOutPinNode.data.instanceName}
                {pwmOutPinNode.data.properties.gpio !== undefined && (
                  <span className="text-slate-500">
                    {' '}
                    · PWM{Math.floor(pwmOutPinNode.data.properties.gpio / 2)}
                    {pwmOutPinNode.data.properties.gpio % 2 === 0 ? 'A' : 'B'}
                  </span>
                )}
              </div>
            </div>
          ) : (
            <div className="px-2.5 py-1.5 rounded-[6px] border border-slate-200 bg-slate-50/80 text-[10.5px] text-slate-500">
              Hubungkan <span className="font-mono text-slate-700">GPIO Pin Terminal</span> ke{' '}
              <span className="font-mono text-slate-700">pwm_out</span> di kanvas. Slice &amp; channel mengikuti pin
              secara otomatis.
            </div>
          )}
          {!compact && (
            <>
              <label className="block">
                <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Frequency Preset</span>
                <select
                  value={PWM_FREQ_OPTIONS.find((f) => f.startsWith(p.frequencyLabel || '')) || PWM_FREQ_OPTIONS[5]}
                  onChange={(e) =>
                    onUpdateProperty(selectedNode.id, 'frequencyLabel', e.target.value.replace(/\s*\(.*\)$/, ''))
                  }
                  className={FIELD_CLS}
                >
                  {PWM_FREQ_OPTIONS.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Wrap Counter (TOP)</span>
                <select
                  value={p.pwmWrap ?? 1000}
                  onChange={(e) => onUpdateProperty(selectedNode.id, 'pwmWrap', Number(e.target.value))}
                  className={FIELD_CLS}
                >
                  {[255, 500, 1000, 2000, 4095, 10000, 65535].map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
        </>
      )}

      {/* --- GENERIC FREQUENCY LABEL (non-clock, non-PWM) --- */}
      {!isClock && !isPwm && p.frequencyLabel !== undefined && (
        <label className="block">
          <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Frequency</span>
          <input
            type="text"
            value={p.frequencyLabel}
            onChange={(e) => onUpdateProperty(selectedNode.id, 'frequencyLabel', e.target.value)}
            className={FIELD_CLS}
          />
        </label>
      )}

      {!compact && isPwm && pwmDutyCtrlNode ? (
        <div className="px-2.5 py-1.5 rounded-[6px] border border-slate-200 bg-slate-50/80">
          <div className="text-[10px] font-medium text-slate-500">Duty Cycle Source</div>
          <div className="font-mono text-[11px] font-semibold text-slate-800 truncate tabular-nums">
            {pwmDutyCtrlNode.data.properties.dutyCycle ?? p.dutyCycle ?? 50}% from {pwmDutyCtrlNode.data.instanceName}
          </div>
        </div>
      ) : (
        !compact && !isCtrlDrivingPwm && p.dutyCycle !== undefined && (
          <label className="block">
            <div className="flex justify-between text-[10.5px] font-medium text-slate-600 mb-1">
              <span>Duty Cycle</span>
              <span className="font-mono tabular-nums">{p.dutyCycle}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={p.dutyCycle}
              onChange={(e) => onUpdateProperty(selectedNode.id, 'dutyCycle', Number(e.target.value))}
              className="w-full accent-[#C51A4A]"
            />
          </label>
        )
      )}

      {/* --- ADC SAR --- */}
      {!compact && isAdc && (
        <>
          {adcInPinNode ? (
            <div className="px-2.5 py-1.5 rounded-[6px] border border-slate-200 bg-slate-50/80">
              <div className="text-[10px] font-medium text-slate-500">Input Pin Terminal</div>
              <div className="font-mono text-[11px] font-semibold text-slate-800 truncate">
                {adcInPinNode.data.instanceName}
                {adcInPinNode.data.properties.gpio !== undefined &&
                  adcInPinNode.data.properties.gpio >= 26 &&
                  adcInPinNode.data.properties.gpio <= 28 && (
                    <span className="text-slate-500"> · ADC{adcInPinNode.data.properties.gpio - 26}</span>
                  )}
              </div>
            </div>
          ) : (
            <div className="px-2.5 py-1.5 rounded-[6px] border border-slate-200 bg-slate-50/80 text-[10.5px] text-slate-500">
              Hubungkan Pin Terminal analog (<span className="font-mono text-slate-700">GP26–GP28</span>) ke{' '}
              <span className="font-mono text-slate-700">vplus</span> di kanvas.
            </div>
          )}
          <div className="grid grid-cols-2 gap-1.5">
            <label className="block">
              <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Resolution</span>
              <select
                value={p.resolutionBits ?? 12}
                onChange={(e) => onUpdateProperty(selectedNode.id, 'resolutionBits', Number(e.target.value))}
                className={FIELD_CLS}
              >
                <option value={8}>8-bit</option>
                <option value={10}>10-bit</option>
                <option value={12}>12-bit</option>
              </select>
            </label>
            <label className="block">
              <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Sample Rate</span>
              <select
                value={p.sampleRateKsps ?? 500}
                onChange={(e) => onUpdateProperty(selectedNode.id, 'sampleRateKsps', Number(e.target.value))}
                className={FIELD_CLS}
              >
                <option value={50}>50 ksps</option>
                <option value={100}>100 ksps</option>
                <option value={250}>250 ksps</option>
                <option value={500}>500 ksps</option>
              </select>
            </label>
          </div>
        </>
      )}

      {/* --- DMA CONTROLLER --- */}
      {!compact && isDma && (
        <div className="grid grid-cols-2 gap-1.5">
          <label className="block">
            <span className="block text-[10.5px] font-medium text-slate-600 mb-1">DMA Channel</span>
            <select
              value={p.dmaChannel ?? 0}
              onChange={(e) => onUpdateProperty(selectedNode.id, 'dmaChannel', Number(e.target.value))}
              className={FIELD_CLS}
            >
              {Array.from({ length: 16 }, (_, i) => (
                <option key={i} value={i}>
                  CH{i}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Transfer Width</span>
            <select
              value={p.transferSize || 'DMA_SIZE_32'}
              onChange={(e) => onUpdateProperty(selectedNode.id, 'transferSize', e.target.value)}
              className={FIELD_CLS}
            >
              <option value="DMA_SIZE_8">8-bit</option>
              <option value="DMA_SIZE_16">16-bit</option>
              <option value="DMA_SIZE_32">32-bit</option>
            </select>
          </label>
        </div>
      )}

      {/* --- ISR FLAG --- */}
      {!compact && shape === 'isr' && (
        <div className="grid grid-cols-2 gap-1.5">
          <label className="block">
            <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Priority</span>
            <select
              value={p.interruptPriority ?? 1}
              onChange={(e) => onUpdateProperty(selectedNode.id, 'interruptPriority', Number(e.target.value))}
              className={FIELD_CLS}
            >
              <option value={0}>0 (Highest)</option>
              <option value={1}>1 (High)</option>
              <option value={2}>2 (Normal)</option>
              <option value={3}>3 (Lowest)</option>
            </select>
          </label>
          <label className="block">
            <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Edge Trigger</span>
            <select
              value={p.edgeTrigger || 'RISE'}
              onChange={(e) => onUpdateProperty(selectedNode.id, 'edgeTrigger', e.target.value)}
              className={FIELD_CLS}
            >
              <option value="RISE">Rising Edge</option>
              <option value="FALL">Falling Edge</option>
              <option value="BOTH">Both Edges</option>
              <option value="LEVEL_HIGH">Level High</option>
              <option value="LEVEL_LOW">Level Low</option>
            </select>
          </label>
        </div>
      )}

      {/* --- DFF --- */}
      {!compact && shape === 'dff' && (
        <label className="block">
          <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Clock Trigger Edge</span>
          <select
            value={p.triggerEdge || 'RISING'}
            onChange={(e) => onUpdateProperty(selectedNode.id, 'triggerEdge', e.target.value)}
            className={FIELD_CLS}
          >
            <option value="RISING">Rising Edge (↑)</option>
            <option value="FALLING">Falling Edge (↓)</option>
          </select>
        </label>
      )}

      {/* --- CONTROL / STATUS REGISTER --- */}
      {!compact && isReg && (
        <div className="space-y-2">
          <div className={cat === 'control_reg' && !isCtrlDrivingPwm ? 'grid grid-cols-2 gap-1.5' : ''}>
            <label className="block">
              <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Bit Width</span>
              <select
                value={p.bitWidth ?? 2}
                onChange={(e) => onUpdateProperty(selectedNode.id, 'bitWidth', Number(e.target.value))}
                className={FIELD_CLS}
              >
                <option value={2}>2-bit</option>
                <option value={3}>3-bit</option>
                <option value={4}>4-bit</option>
                <option value={8}>8-bit</option>
              </select>
            </label>
            {cat === 'control_reg' && !isCtrlDrivingPwm && (
              <label className="block">
                <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Initial Value</span>
                <select
                  value={p.initialValue ?? 0}
                  onChange={(e) => onUpdateProperty(selectedNode.id, 'initialValue', Number(e.target.value))}
                  className={FIELD_CLS}
                >
                  <option value={0}>0x00</option>
                  <option value={1}>0x01</option>
                  <option value={2}>0x02</option>
                  <option value={3}>0x03</option>
                  <option value={255}>0xFF</option>
                </select>
              </label>
            )}
          </div>

          {cat === 'control_reg' && isCtrlDrivingPwm && (
            <div className="space-y-2 p-2 rounded-[6px] border border-slate-200 bg-slate-50/70">
              <div className="flex items-center justify-between text-[10px] text-slate-600">
                <span className="font-semibold text-slate-700">PWM Duty Cycle</span>
                <span className="font-mono font-bold text-[#C51A4A] tabular-nums">
                  {p.dutyCycle ?? ctrlPwmTargetNodes[0].data.properties.dutyCycle ?? 50}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={p.dutyCycle ?? ctrlPwmTargetNodes[0].data.properties.dutyCycle ?? 50}
                onChange={(e) => {
                  const pct = Number(e.target.value);
                  onUpdateProperty(selectedNode.id, 'dutyCycle', pct);
                  onUpdateProperty(selectedNode.id, 'initialValue', Math.round((pct / 100) * 255));
                }}
                className="w-full accent-[#C51A4A]"
              />
              <div className="text-[10px] text-slate-500 truncate">
                Drives: {ctrlPwmTargetNodes.map((n) => n.data.instanceName).join(', ')}
              </div>
            </div>
          )}

          {cat === 'control_reg' && !isCtrlDrivingPwm && (
            <>
              <div className="grid grid-cols-2 gap-1.5">
                <label className="block">
                  <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Output Mode</span>
                  <select
                    value={p.outputMode || 'TOGGLE'}
                    onChange={(e) => onUpdateProperty(selectedNode.id, 'outputMode', e.target.value)}
                    className={FIELD_CLS}
                  >
                    <option value="TOGGLE">Toggle / Blink</option>
                    <option value="PULSE">Periodic Pulse</option>
                    <option value="STATIC_HIGH">Static HIGH</option>
                    <option value="STATIC_LOW">Static LOW</option>
                  </select>
                </label>
                <label className="block">
                  <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Active Level</span>
                  <select
                    value={p.activeLevel || 'HIGH'}
                    onChange={(e) => onUpdateProperty(selectedNode.id, 'activeLevel', e.target.value)}
                    className={FIELD_CLS}
                  >
                    <option value="HIGH">Active High</option>
                    <option value="LOW">Active Low</option>
                  </select>
                </label>
              </div>

              {(p.outputMode || 'TOGGLE') === 'TOGGLE' || p.outputMode === 'PULSE' ? (
                <div className="grid grid-cols-2 gap-1.5">
                  <label className="block">
                    <span
                      className="block text-[10.5px] font-medium text-slate-600 mb-1"
                      title="Shortcut pilihan cepat yang langsung mengisi nilai Interval/Period (ms)"
                    >
                      {p.outputMode === 'PULSE' ? 'Period Preset' : 'Blink Preset'}
                    </span>
                    <select
                      value={[50, 100, 200, 250, 500, 1000, 2000, 5000].includes(p.toggleIntervalMs ?? 500) ? String(p.toggleIntervalMs ?? 500) : ''}
                      onChange={(e) => {
                        if (e.target.value) onUpdateProperty(selectedNode.id, 'toggleIntervalMs', Number(e.target.value));
                      }}
                      className={FIELD_CLS}
                    >
                      <option value="">Custom</option>
                      <option value="50">50 ms (10 Hz)</option>
                      <option value="100">100 ms (5 Hz)</option>
                      <option value="200">200 ms (2.5 Hz)</option>
                      <option value="250">250 ms (2 Hz)</option>
                      <option value="500">500 ms (1 Hz)</option>
                      <option value="1000">1000 ms (0.5 Hz)</option>
                      <option value="2000">2000 ms (0.25 Hz)</option>
                      <option value="5000">5000 ms (0.1 Hz)</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="block text-[10.5px] font-medium text-slate-600 mb-1">
                      {p.outputMode === 'PULSE' ? 'Period (ms)' : 'Interval (ms)'}
                    </span>
                    <input
                      type="number"
                      min={10}
                      max={60000}
                      step={10}
                      value={p.toggleIntervalMs ?? 500}
                      onChange={(e) =>
                        onUpdateProperty(
                          selectedNode.id,
                          'toggleIntervalMs',
                          Math.min(60000, Math.max(10, Math.round(Number(e.target.value) || 10)))
                        )
                      }
                      className={FIELD_CLS}
                    />
                  </label>
                </div>
              ) : null}

              {p.outputMode === 'PULSE' && (
                <label className="block">
                  <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Pulse Width (ms)</span>
                  <input
                    type="number"
                    min={5}
                    max={p.toggleIntervalMs ?? 500}
                    step={5}
                    value={p.pulseWidthMs ?? 100}
                    onChange={(e) =>
                      onUpdateProperty(
                        selectedNode.id,
                        'pulseWidthMs',
                        Math.min(p.toggleIntervalMs ?? 500, Math.max(5, Math.round(Number(e.target.value) || 5)))
                      )
                    }
                    className={FIELD_CLS}
                  />
                </label>
              )}
            </>
          )}
        </div>
      )}

      {/* --- OPAMP / COMPARATOR --- */}
      {!compact && shape === 'opamp' && (
        <label className="block">
          <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Amplifier Gain</span>
          <select
            value={p.gain || '1x (Buffer)'}
            onChange={(e) => onUpdateProperty(selectedNode.id, 'gain', e.target.value)}
            className={FIELD_CLS}
          >
            <option value="1x (Buffer)">1x (Buffer)</option>
            <option value="2x">2x</option>
            <option value="4x">4x</option>
            <option value="8x">8x</option>
            <option value="16x">16x</option>
          </select>
        </label>
      )}
      {!compact && shape === 'comparator' && (
        <label className="block">
          <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Hysteresis</span>
          <select
            value={p.hysteresis || '50mV'}
            onChange={(e) => onUpdateProperty(selectedNode.id, 'hysteresis', e.target.value)}
            className={FIELD_CLS}
          >
            <option value="0mV (Off)">0 mV (Off)</option>
            <option value="20mV">20 mV</option>
            <option value="50mV">50 mV</option>
            <option value="100mV">100 mV</option>
          </select>
        </label>
      )}

      {/* --- LUT --- */}
      {!compact && shape === 'lut' && (
        <>
          <label className="block">
            <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Truth Table Preset</span>
            <select
              value={LUT_PRESETS.some((l) => l.value === (p.truthTable || '0110')) ? p.truthTable || '0110' : ''}
              onChange={(e) => {
                if (e.target.value) onUpdateProperty(selectedNode.id, 'truthTable', e.target.value);
              }}
              className={FIELD_CLS}
            >
              <option value="">Custom</option>
              {LUT_PRESETS.map((l) => (
                <option key={l.value} value={l.value}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Truth Table (4 bits)</span>
            <input
              type="text"
              maxLength={4}
              value={p.truthTable || '0110'}
              onChange={(e) => onUpdateProperty(selectedNode.id, 'truthTable', e.target.value.replace(/[^01]/g, ''))}
              className={FIELD_CLS}
            />
          </label>
        </>
      )}

      {/* --- RESISTOR / THERMISTOR --- */}
      {!compact && (shape === 'resistor' || shape === 'thermistor') && (
        <label className="block">
          <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Resistance Value</span>
          <select
            value={p.resistanceOhms || '10K'}
            onChange={(e) => onUpdateProperty(selectedNode.id, 'resistanceOhms', e.target.value)}
            className={FIELD_CLS}
          >
            {!RESISTOR_OPTIONS.includes(p.resistanceOhms || '') && p.resistanceOhms && (
              <option value={p.resistanceOhms}>{p.resistanceOhms}</option>
            )}
            {RESISTOR_OPTIONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
      )}

      {/* --- VREF --- */}
      {!compact && shape === 'vref' && (
        <label className="block">
          <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Reference Voltage</span>
          <select
            value={p.voltageRef || '1.024V'}
            onChange={(e) => onUpdateProperty(selectedNode.id, 'voltageRef', e.target.value)}
            className={FIELD_CLS}
          >
            {!VREF_OPTIONS.includes(p.voltageRef || '') && p.voltageRef && (
              <option value={p.voltageRef}>{p.voltageRef}</option>
            )}
            {VREF_OPTIONS.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </label>
      )}

      {/* --- DESIGN NOTES --- */}
      {!compact && (
        <label className="block pt-1 border-t border-slate-100">
          <span className="block text-[10.5px] font-medium text-slate-600 mb-1">Design Notes</span>
          <textarea
            rows={2}
            value={p.notes || ''}
            onChange={(e) => onUpdateProperty(selectedNode.id, 'notes', e.target.value)}
            placeholder="Optional block documentation..."
            className="w-full px-2.5 py-1.5 text-[11px] border border-slate-200 rounded-[6px] bg-white focus:outline-none focus:border-[#C51A4A] resize-y"
          />
        </label>
      )}
    </div>
  );
}

export function RightInspectorPanel() {
  const [parserFormat, setParserFormat] = useState<ParsedTelemetryFrame['sourceFormat'] | null>(null);
  const [vrefVolts, setVrefVolts] = useState<number>(3.3);
  const [dotMode, setDotMode] = useState<'auto' | 'on' | 'off'>('auto');
  const [triggerConfig, setTriggerConfig] = useState<TriggerConfig>(createDefaultTriggerConfig);
  const [decoderConfig, setDecoderConfig] = useState<DecoderConfig>(createDefaultDecoderConfig);
  const [jumpToTickReq, setJumpToTickReq] = useState<{ tick: number; nonce: number } | null>(null);

  const {
    projectSlug,
    rightTab,
    nodes,
    edges,
    selectedNodeId,
    baudRate,
    pinoutLocked,
    serialConnected,
    serialPortLabel,
    telemetrySamples,
    telemetryChannels,
    captureDepth,
    rightPanelWidth,
    setRightPanelWidth,
    setRightTab,
    setBottomTab,
    setSerialStatus,
    addSerialLine,
    addSystemLog,
    pushTelemetrySample,
    clearTelemetry,
    setCaptureDepth,
    updateNodeData,
    updateNodeProperty,
    openNodeInPio,
    deleteNode,
  } = useStudioStore();

  const triggerEvents = useMemo(
    () => evaluateTriggers(telemetrySamples, telemetryChannels, triggerConfig, vrefVolts),
    [telemetrySamples, telemetryChannels, triggerConfig, vrefVolts],
  );
  const decodedEvents = useMemo(
    () => decodeProtocol(telemetrySamples, telemetryChannels, decoderConfig),
    [telemetrySamples, telemetryChannels, decoderConfig],
  );

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) || null;

  const handleConnectWebSerial = async () => {
    if (serialConnected || serialSession.port) {
      serialSession.closing = true;
      const activeReader = serialSession.reader;
      const activeLoop = serialSession.readLoopPromise;
      const activeWriter = serialSession.writer;
      const activePort = serialSession.port;

      try {
        if (activeReader) {
          await activeReader.cancel().catch(() => {});
        }
        if (activeLoop) {
          await activeLoop.catch(() => {});
        }
        if (activeWriter) {
          await activeWriter.close().catch(() => {});
          try {
            activeWriter.releaseLock();
          } catch {
            // already released
          }
        }
        if (activePort?.close) {
          await activePort.close();
        }
      } catch (err) {
        addSystemLog('warn', `Serial close warning: ${err instanceof Error ? err.message : String(err)}`, 'serial');
      } finally {
        serialSession.reader = null;
        serialSession.readLoopPromise = null;
        serialSession.writer = null;
        serialSession.port = null;
        serialSession.closing = false;
        setSerialStatus(false, null);
      }
      addSerialLine('info', 'Disconnected from Pico 2 Web Serial.', 'serial');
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
      serialSession.closing = false;
      serialSession.port = port;
      if (port.writable) {
        serialSession.writer = port.writable.getWriter();
      }
      setSerialStatus(true, `USB CDC @ ${baudRate}`);
      setBottomTab('serial');
      addSerialLine('success', `Connected to Pico 2 Web Serial at ${baudRate} baud.`, 'serial');

      if (port.readable) {
        const reader = port.readable.getReader();
        serialSession.reader = reader;
        const decoder = new TextDecoder();
        let partial = '';
        let rxSeq = 0;
        const loop = (async () => {
          try {
            while (!serialSession.closing) {
              const { value, done } = await reader.read();
              if (done || serialSession.closing) break;
              partial += decoder.decode(value, { stream: true });
              const lines = partial.split(/\r?\n/);
              partial = lines.pop() || '';
              for (const line of lines) {
                if (serialSession.closing) break;
                if (!line.trim()) continue;
                const parsed = parseTelemetryLine(line, rxSeq);
                if (parsed) {
                  rxSeq = parsed.sample.tick + 1;
                  setParserFormat(parsed.sourceFormat);
                  pushTelemetrySample(parsed.sample, parsed.channels);
                  if (parsed.sourceFormat !== 'legacy_tel') {
                    addSerialLine('info', line, 'pico2');
                  }
                } else {
                  addSerialLine('info', line, 'pico2');
                }
              }
            }
          } catch (readErr) {
            if (!serialSession.closing) {
              addSerialLine('error', `Serial read stopped: ${readErr instanceof Error ? readErr.message : String(readErr)}`, 'serial');
            }
          } finally {
            try {
              reader.releaseLock();
            } catch {
              // already released
            }
            if (serialSession.reader === reader) {
              serialSession.reader = null;
            }
            if (!serialSession.closing) {
              serialSession.port = null;
              serialSession.writer = null;
              serialSession.readLoopPromise = null;
              setSerialStatus(false, null);
            }
          }
        })();
        serialSession.readLoopPromise = loop;
      }
    } catch (err) {
      serialSession.closing = true;
      try {
        if (serialSession.writer) {
          serialSession.writer.releaseLock();
        }
      } catch {
        // ignore writer release errors during cleanup
      }
      serialSession.writer = null;
      try {
        if (serialSession.reader) {
          await serialSession.reader.cancel();
        }
      } catch {
        // ignore reader cancel errors during cleanup
      }
      serialSession.reader = null;
      if (serialSession.port) {
        try {
          await serialSession.port.close?.();
        } catch {
          // ignore close errors during cleanup
        }
      }
      serialSession.port = null;
      serialSession.readLoopPromise = null;
      serialSession.closing = false;
      setSerialStatus(false, null);
      addSystemLog('warn', err instanceof Error ? err.message : 'Serial port selection canceled.', 'serial');
    }
  };

  const handleResizeMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = rightPanelWidth;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const delta = startX - moveEvent.clientX; // dragging left widens
      setRightPanelWidth(startW + delta);
    };
    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  return (
    <aside
      style={{ width: rightPanelWidth }}
      className="relative bg-white border-l border-slate-200 flex flex-col shrink-0 overflow-hidden"
    >
      {/* Left-edge drag handle to resize right panel */}
      <div
        onMouseDown={handleResizeMouseDown}
        onDoubleClick={() => setRightPanelWidth(264)}
        title="Drag left/right to resize panel (double-click to reset)"
        className="absolute top-0 bottom-0 -left-[3px] w-[6px] cursor-col-resize z-20 hover:bg-[#C51A4A]/25 transition-colors"
      />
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
                  <Usb className="w-3.5 h-3.5" />
                  <span>{serialConnected ? 'Disconnect' : 'Connect'}</span>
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

              <LiveProbeScope
                samples={telemetrySamples}
                channels={telemetryChannels}
                connected={serialConnected}
                vrefVolts={vrefVolts}
                triggerConfig={triggerConfig}
                triggerEvents={triggerEvents}
                decodedEvents={decodedEvents}
                jumpToTickReq={jumpToTickReq}
                dotMode={dotMode}
                onClear={() => {
                  clearTelemetry();
                  setParserFormat(null);
                }}
              />
            </div>

            {/* Bottom: Adaptive Measurements, Universal Trigger & Protocol Decoder */}
            <LiveProbeAnalytics
              samples={telemetrySamples}
              channels={telemetryChannels}
              parserFormat={parserFormat}
              vrefVolts={vrefVolts}
              onChangeVref={setVrefVolts}
              dotMode={dotMode}
              onChangeDotMode={setDotMode}
              captureDepth={captureDepth}
              onChangeCaptureDepth={setCaptureDepth}
              triggerConfig={triggerConfig}
              onChangeTrigger={setTriggerConfig}
              triggerEvents={triggerEvents}
              decoderConfig={decoderConfig}
              onChangeDecoder={setDecoderConfig}
              decodedEvents={decodedEvents}
              onJumpToTick={(tick) => setJumpToTickReq({ tick, nonce: Date.now() })}
              projectSlug={projectSlug}
            />
          </>
        )}

        {rightTab === 'properties' && (
          <div className="p-3">
            <ComponentPropertiesForm
              selectedNode={selectedNode}
              nodes={nodes}
              edges={edges}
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
