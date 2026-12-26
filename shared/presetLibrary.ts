import { BLOCK_CATALOG } from './catalog.ts';
import type {
  ArchitectureTarget,
  PioProgramConfig,
  PortDef,
  PresetDifficulty,
  PresetRecord,
  ProjectGraph,
  SchematicEdge,
  SchematicNode,
  SchematicNodeData,
  SignalCategory,
} from './types.ts';

const NOW = '2026-12-24T12:00:00.000Z';

function snap16(v: number): number {
  return Math.round(v / 16) * 16;
}

function mkNode(
  id: string,
  catalogId: string,
  x: number,
  y: number,
  overrides?: {
    instanceName?: string;
    subtitle?: string;
    headerTheme?: SchematicNodeData['headerTheme'];
    inputs?: PortDef[];
    outputs?: PortDef[];
    properties?: Partial<SchematicNodeData['properties']>;
    pioProgram?: PioProgramConfig;
  },
): SchematicNode {
  const item = BLOCK_CATALOG.find((c) => c.id === catalogId);
  if (!item) {
    throw new Error(`Unknown catalogId in presetLibrary: ${catalogId}`);
  }
  const data = structuredClone(item.template);
  if (overrides?.instanceName !== undefined) data.instanceName = overrides.instanceName;
  if (overrides?.subtitle !== undefined) data.subtitle = overrides.subtitle;
  if (overrides?.headerTheme !== undefined) data.headerTheme = overrides.headerTheme;
  if (overrides?.inputs !== undefined) data.inputs = overrides.inputs;
  if (overrides?.outputs !== undefined) data.outputs = overrides.outputs;
  if (overrides?.properties) {
    data.properties = { ...data.properties, ...overrides.properties };
  }
  if (overrides?.pioProgram) {
    data.pioProgram = overrides.pioProgram;
  }
  return {
    id,
    type: 'psocNode',
    position: { x: snap16(x), y: snap16(y) },
    data,
  };
}

function mkPin(
  id: string,
  name: string,
  gpio: number,
  dir: 'IN' | 'OUT',
  x: number,
  y: number,
  signal: SignalCategory = 'digital',
  theme: SchematicNodeData['headerTheme'] = 'green',
  extra?: Partial<SchematicNodeData['properties']>,
): SchematicNode {
  return mkNode(id, 'gpio_pin', x, y, {
    instanceName: `${name} [GP${gpio}]`,
    subtitle: `GPIO${gpio}`,
    headerTheme: theme,
    inputs: dir === 'OUT' ? [{ id: 'in', label: '', side: 'left', signal }] : [],
    outputs: dir === 'IN' ? [{ id: 'out', label: '', side: 'right', signal }] : [],
    properties: { pin: `GP${gpio}`, gpio, direction: dir, ...extra },
  });
}

function mkEdge(
  id: string,
  source: string,
  sourceHandle: string,
  target: string,
  targetHandle: string,
  signal: SignalCategory = 'digital',
): SchematicEdge {
  return {
    id,
    source,
    sourceHandle,
    target,
    targetHandle,
    type: 'orthogonal',
    data: { signal },
  };
}

function mkPreset(params: {
  id: string;
  name: string;
  description: string;
  category: string;
  difficulty: PresetDifficulty;
  architecture?: ArchitectureTarget;
  sysClockMhz?: number;
  enableUsbStdio?: boolean;
  enableUartStdio?: boolean;
  nodes: SchematicNode[];
  edges: SchematicEdge[];
}): PresetRecord {
  const arch = params.architecture ?? 'rp2350-arm-s';
  const graph: ProjectGraph = {
    id: params.id,
    slug: params.id,
    name: params.name,
    description: params.description,
    architecture: arch,
    sysClockMhz: params.sysClockMhz ?? 150,
    enableUsbStdio: params.enableUsbStdio ?? true,
    enableUartStdio: params.enableUartStdio ?? false,
    nodes: params.nodes,
    edges: params.edges,
    updatedAt: NOW,
  };
  return {
    id: params.id,
    slug: params.id,
    name: params.name,
    description: params.description,
    category: params.category,
    difficulty: params.difficulty,
    architecture: arch,
    graph,
  };
}

// =====================================================================
// SIMPLE PRESETS (7)
// =====================================================================

const blinkOnboardLed = mkPreset({
  id: 'blink_onboard_led',
  name: 'blink_onboard_led',
  difficulty: 'simple',
  category: 'Starter GPIO',
  description: 'Minimal RP2350 starter: blink the Raspberry Pi Pico 2 on-board green LED (GP25) directly from Control_LED.',
  nodes: [
    mkNode('ctrl_1', 'control_reg', 16, 16, {
      instanceName: 'Control_LED',
      subtitle: 'LED Toggle Reg',
      outputs: [{ id: 'c0', label: 'led_en', side: 'right', signal: 'digital' }],
      properties: {
        bitWidth: 2,
        initialValue: 1,
        outputMode: 'TOGGLE',
        toggleIntervalMs: 500,
        pulseWidthMs: 100,
        activeLevel: 'HIGH',
      },
    }),
    mkPin('pin_led', 'Pin_LED', 25, 'OUT', 288, 64, 'digital', 'green', { driveStrength: '4mA', slewRate: 'SLOW' }),
  ],
  edges: [
    mkEdge('e2', 'ctrl_1', 'c0', 'pin_led', 'in', 'digital'),
  ],
});

const buttonLedToggle = mkPreset({
  id: 'button_led_toggle',
  name: 'button_led_toggle',
  difficulty: 'simple',
  category: 'Starter GPIO',
  description: 'Push button on GP14 (pull-up) clocked into a D Flip-Flop latch to cleanly toggle the on-board LED on GP25.',
  nodes: [
    mkNode('clk_1', 'clock_pll_sys', 16, 112, { instanceName: 'Clock_SYS' }),
    mkPin('pin_btn', 'Pin_BTN', 14, 'IN', 16, 48, 'digital', 'blue', { pullMode: 'PULL_UP' }),
    mkNode('dff_1', 'dff', 272, 16, { instanceName: 'DFF_Toggle', properties: { triggerEdge: 'RISING' } }),
    mkPin('pin_led', 'Pin_LED', 25, 'OUT', 432, 48, 'digital', 'green'),
  ],
  edges: [
    mkEdge('e1', 'pin_btn', 'out', 'dff_1', 'd', 'digital'),
    mkEdge('e2', 'clk_1', 'clk_out', 'dff_1', 'clk', 'clock'),
    mkEdge('e3', 'dff_1', 'q', 'pin_led', 'in', 'digital'),
  ],
});

const pwmLedDimmer = mkPreset({
  id: 'pwm_led_dimmer',
  name: 'pwm_led_dimmer',
  difficulty: 'simple',
  category: 'PWM & Lighting',
  description: 'Hardware PWM Slice 7 Channel B dimmer driving an external LED on GP15 with configurable frequency and duty cycle.',
  nodes: [
    mkNode('ctrl_1', 'control_reg', 16, 16, {
      instanceName: 'Duty_Ctrl',
      subtitle: 'PWM Duty',
      outputs: [{ id: 'c0', label: 'duty_val', side: 'right', signal: 'digital' }],
      properties: { bitWidth: 8, initialValue: 102, dutyCycle: 40 },
    }),
    mkNode('pwm_1', 'pwm_slice', 272, 16, {
      instanceName: 'PWM_LED',
      subtitle: 'PWM7B · 1 kHz',
      properties: { pwmSlice: 7, pwmChannel: 'B', pwmWrap: 1000, dutyCycle: 40, frequencyLabel: '1 kHz' },
    }),
    mkPin('pin_led', 'Pin_PWM_LED', 15, 'OUT', 528, 64, 'digital', 'green', { driveStrength: '8mA' }),
  ],
  edges: [
    mkEdge('e1', 'ctrl_1', 'c0', 'pwm_1', 'duty', 'digital'),
    mkEdge('e2', 'pwm_1', 'out', 'pin_led', 'in', 'digital'),
  ],
});

const uartSerialHello = mkPreset({
  id: 'uart_serial_hello',
  name: 'uart_serial_hello',
  difficulty: 'simple',
  category: 'Serial & USB',
  description: 'Periodic "Hello, Pico 2!" message generator wired into PL011 UART0 (GP0 TX / GP1 RX) at 115200 baud.',
  enableUsbStdio: false,
  enableUartStdio: true,
  nodes: [
    mkNode('msg_1', 'text_message', 16, 16, {
      instanceName: 'Hello_Msg',
      subtitle: '"Hello, Pico 2!" · 1 s',
      properties: { messageText: 'Hello, Pico 2!', sendIntervalMs: 1000 },
    }),
    mkNode('uart_1', 'hw_uart', 256, 16, {
      instanceName: 'UART0_Console',
      subtitle: '115200 8N1',
      properties: { protocol: 'UART0 8N1', uartBaudRate: 115200 },
    }),
    mkNode('pin_rx', 'gpio_pin', 496, 64, {
      instanceName: 'Pin_UART_RX [GP1]',
      subtitle: 'GPIO1',
      headerTheme: 'blue',
      inputs: [],
      outputs: [{ id: 'out', label: '', side: 'left', signal: 'digital' }],
      properties: { pin: 'GP1', gpio: 1, direction: 'IN', pullMode: 'PULL_UP' },
    }),
    mkPin('pin_tx', 'Pin_UART_TX', 0, 'OUT', 496, 96, 'digital', 'blue', { driveStrength: '4mA' }),
  ],
  edges: [
    mkEdge('e0', 'msg_1', 'msg_out', 'uart_1', 'data_in', 'digital'),
    mkEdge('e2', 'uart_1', 'tx', 'pin_tx', 'in', 'digital'),
    mkEdge('e1', 'pin_rx', 'out', 'uart_1', 'rx', 'digital'),
  ],
});

const adcPotMonitor = mkPreset({
  id: 'adc_pot_monitor',
  name: 'adc_pot_monitor',
  difficulty: 'simple',
  category: 'Analog & Sensors',
  description: 'Single-channel 12-bit SAR ADC reading a potentiometer on GP26 (ADC0) with precision Vref and live USB CDC output.',
  sysClockMhz: 48,
  nodes: [
    mkPin('pin_pot', 'Pin_POT', 26, 'IN', 16, 64, 'analog', 'amber'),
    mkNode('vref_1', 'vref', 64, 96, { instanceName: 'Vref_3V3', properties: { voltageRef: '3.30V' } }),
    mkNode('adc_1', 'adc_sar', 256, 16, {
      instanceName: 'ADC_POT',
      subtitle: '12-bit 500 ksps',
      properties: { adcChannel: 0, resolutionBits: 12, sampleRateKsps: 500 },
    }),
    mkNode('usb_1', 'tinyusb_cdc', 512, 48, { instanceName: 'USB_Monitor' }),
  ],
  edges: [
    mkEdge('e1', 'pin_pot', 'out', 'adc_1', 'vplus', 'analog'),
    mkEdge('e2', 'vref_1', 'out', 'adc_1', 'vref', 'analog'),
    mkEdge('e3', 'adc_1', 'data', 'usb_1', 'tx', 'digital'),
  ],
});

const usbCdcTelemetry = mkPreset({
  id: 'usb_cdc_telemetry',
  name: 'usb_cdc_telemetry',
  difficulty: 'simple',
  category: 'Serial & USB',
  description: 'TinyUSB CDC ACM virtual serial heartbeat streaming live RP2350 telemetry frames directly to the studio Live Probe.',
  nodes: [
    mkNode('clk_usb', 'clock_pll_usb', 16, 16, { instanceName: 'Clock_USB' }),
    mkNode('ctrl_1', 'control_reg', 16, 128, {
      instanceName: 'Telemetry_Reg',
      subtitle: 'Heartbeat Bits',
      outputs: [{ id: 'c0', label: 'tx_frame', side: 'right', signal: 'digital' }],
    }),
    mkNode('usb_1', 'tinyusb_cdc', 272, 112, {
      instanceName: 'TinyUSB_CDC_0',
      subtitle: 'CDC ACM 115200',
      properties: { protocol: 'CDC ACM 115200' },
    }),
    mkNode('core_1', 'core_config', 272, 16, { instanceName: 'Core_SYS' }),
  ],
  edges: [
    mkEdge('e1', 'clk_usb', 'clk_out', 'core_1', 'clk', 'clock'),
    mkEdge('e2', 'ctrl_1', 'c0', 'usb_1', 'tx', 'digital'),
  ],
});

const gpioLogicAndGate = mkPreset({
  id: 'gpio_logic_and_gate',
  name: 'gpio_logic_and_gate',
  difficulty: 'simple',
  category: 'Starter GPIO',
  description: 'Dual-button hardware safety interlock using an IEEE AND gate (GP2 & GP3) driving an actuator/LED output on GP16.',
  nodes: [
    mkPin('pin_a', 'Pin_BtnA', 2, 'IN', 16, 16, 'digital', 'green', { pullMode: 'PULL_DOWN' }),
    mkPin('pin_b', 'Pin_BtnB', 3, 'IN', 16, 48, 'digital', 'green', { pullMode: 'PULL_DOWN' }),
    mkNode('and_1', 'gate_and', 272, 16, { instanceName: 'AND_Interlock' }),
    mkPin('pin_out', 'Pin_Relay', 16, 'OUT', 432, 32, 'digital', 'rose', { driveStrength: '8mA' }),
  ],
  edges: [
    mkEdge('e1', 'pin_a', 'out', 'and_1', 'a', 'digital'),
    mkEdge('e2', 'pin_b', 'out', 'and_1', 'b', 'digital'),
    mkEdge('e3', 'and_1', 'out', 'pin_out', 'in', 'digital'),
  ],
});

// =====================================================================
// INTERMEDIATE PRESETS (7)
// =====================================================================

const ws2812NeopixelStrip = mkPreset({
  id: 'ws2812_neopixel_strip',
  name: 'ws2812_neopixel_strip',
  difficulty: 'intermediate',
  category: 'PWM & Lighting',
  description: 'Dedicated PIO0 SM0 800 kHz WS2812B NeoPixel RGB strip driver on GP16 fed by autonomous 32-bit DMA transfers.',
  nodes: [
    mkNode('clk_1', 'clock_pll_sys', 16, 16, { instanceName: 'Clock_SYS' }),
    mkNode('ctrl_1', 'control_reg', 16, 128, {
      instanceName: 'Frame_Trigger',
      outputs: [{ id: 'c0', label: 'drq', side: 'right', signal: 'digital' }],
    }),
    mkNode('dma_1', 'dma_channel', 256, 128, {
      instanceName: 'DMA_LED_TX',
      subtitle: 'Pixel Buffer DMA',
      properties: { dmaChannel: 0, transferSize: 'DMA_SIZE_32', protocol: '32-bit paced transfer' },
    }),
    mkNode('pio_led', 'ws2812_driver', 512, 16, {
      instanceName: 'PIO_WS2812',
      subtitle: '800 kHz GRB',
      properties: { pioBlock: 'PIO0', stateMachine: 'SM0', clockDiv: 18.75, fifoJoin: 'TX', protocol: 'WS2812B 800 kHz GRB' },
    }),
    mkPin('pin_led', 'Pin_NeoPixel', 16, 'OUT', 752, 64, 'digital', 'green', { slewRate: 'FAST', driveStrength: '8mA' }),
  ],
  edges: [
    mkEdge('e1', 'clk_1', 'clk_out', 'pio_led', 'clk', 'clock'),
    mkEdge('e2', 'ctrl_1', 'c0', 'dma_1', 'drq', 'digital'),
    mkEdge('e3', 'dma_1', 'tr_out', 'pio_led', 'tx', 'digital'),
    mkEdge('e4', 'pio_led', 'out', 'pin_led', 'in', 'digital'),
  ],
});

const quaddecRotaryCounter = mkPreset({
  id: 'quaddec_rotary_counter',
  name: 'quaddec_rotary_counter',
  difficulty: 'intermediate',
  category: 'Motor & Control',
  description: 'Zero-CPU quadrature rotary encoder decoded by PIO0 SM1 (GP2/GP3) with XOR edge detect triggering an interrupt flag.',
  nodes: [
    mkNode('clk_1', 'clock_pll_sys', 16, 16, { instanceName: 'Clock_SYS' }),
    mkPin('pin_a', 'Pin_EncA', 2, 'IN', 16, 160, 'digital', 'green', { pullMode: 'PULL_UP' }),
    mkPin('pin_b', 'Pin_EncB', 3, 'IN', 16, 192, 'digital', 'green', { pullMode: 'PULL_UP' }),
    mkNode('quad_1', 'quad_decoder', 256, 112, {
      instanceName: 'PIO_QuadDec',
      properties: { pioBlock: 'PIO0', stateMachine: 'SM1', clockDiv: 1.0, fifoJoin: 'RX' },
      pioProgram: {
        programName: 'quaddec_cnt',
        pioBlock: 'PIO0',
        stateMachine: 'SM1',
        clockDiv: 1.0,
        fifoJoin: 'RX',
        sideSetBits: 0,
        wrapTarget: 0,
        wrap: 2,
        instructions: [
          { id: 'q1', opcode: 'IN', operand: 'pins, 2', delay: 0, comment: 'Sample A/B pins' },
          { id: 'q2', opcode: 'PUSH', operand: 'iffull noblock', delay: 0, comment: 'Send count word' },
          { id: 'q3', opcode: 'NOP', operand: '', delay: 1, comment: 'Settle' },
        ],
      },
    }),
    mkNode('stat_1', 'status_reg', 512, 112, {
      instanceName: 'Status_Enc',
      inputs: [{ id: 'cnt', label: 'count_in', side: 'left', signal: 'digital' }],
    }),
    mkNode('xor_1', 'gate_xor', 752, 160, {
      instanceName: 'XOR_Edge',
      outputs: [{ id: 'out', label: 'out', side: 'right', signal: 'irq' }],
    }),
    mkNode('isr_1', 'isr_flag', 896, 176, {
      instanceName: 'ISR_Enc_Step',
      properties: { interruptPriority: 1, edgeTrigger: 'BOTH' },
    }),
  ],
  edges: [
    mkEdge('e1', 'pin_a', 'out', 'quad_1', 'quadA', 'digital'),
    mkEdge('e2', 'pin_b', 'out', 'quad_1', 'quadB', 'digital'),
    mkEdge('e3', 'quad_1', 'count', 'stat_1', 'cnt', 'digital'),
    mkEdge('e4', 'stat_1', 's0', 'xor_1', 'a', 'digital'),
    mkEdge('e5', 'stat_1', 's1', 'xor_1', 'b', 'digital'),
    mkEdge('e6', 'xor_1', 'out', 'isr_1', 'irq', 'irq'),
  ],
});

const ntcTempAlarmPwm = mkPreset({
  id: 'ntc_temp_alarm_pwm',
  name: 'ntc_temp_alarm_pwm',
  difficulty: 'intermediate',
  category: 'Analog & Sensors',
  description: 'NTC thermistor divider (GP27/ADC1) monitored by SAR ADC and hardware comparator over-temp ISR with 25 kHz PWM cooling fan.',
  sysClockMhz: 48,
  nodes: [
    mkNode('vref_1', 'vref', 16, 48, { instanceName: 'Vref_1V25', properties: { voltageRef: '1.25V' } }),
    mkPin('pin_ntc', 'Pin_NTC', 27, 'IN', 16, 144, 'analog', 'amber'),
    mkNode('therm_1', 'thermistor', 256, 128, { instanceName: 'NTC_10K', properties: { resistanceOhms: '10kΩ NTC' } }),
    mkNode('res_1', 'resistor', 416, 128, { instanceName: 'R_Pull', properties: { resistanceOhms: '10K' } }),
    mkNode('comp_1', 'comparator', 592, 32, { instanceName: 'Comp_OT', properties: { hysteresis: '50mV' } }),
    mkNode('isr_ot', 'isr_flag', 784, 64, { instanceName: 'ISR_OverTemp', properties: { interruptPriority: 0, edgeTrigger: 'RISE' } }),
    mkNode('adc_1', 'adc_sar', 592, 176, {
      instanceName: 'ADC_Temp',
      properties: { adcChannel: 1, resolutionBits: 12, sampleRateKsps: 250 },
    }),
    mkNode('pwm_fan', 'pwm_slice', 848, 208, {
      instanceName: 'PWM_Fan',
      subtitle: '25 kHz Fan',
      properties: { pwmSlice: 7, pwmChannel: 'B', pwmWrap: 1000, dutyCycle: 75, frequencyLabel: '25 kHz' },
    }),
    mkPin('pin_fan', 'Pin_Fan', 15, 'OUT', 1088, 256, 'digital', 'green'),
  ],
  edges: [
    mkEdge('e1', 'vref_1', 'out', 'comp_1', 'vp', 'analog'),
    mkEdge('e2', 'vref_1', 'out', 'adc_1', 'vref', 'analog'),
    mkEdge('e3', 'pin_ntc', 'out', 'therm_1', 'top', 'analog'),
    mkEdge('e4', 'therm_1', 'bot', 'res_1', 'a', 'analog'),
    mkEdge('e5', 'res_1', 'b', 'comp_1', 'vn', 'analog'),
    mkEdge('e6', 'res_1', 'b', 'adc_1', 'vplus', 'analog'),
    mkEdge('e7', 'comp_1', 'out', 'isr_ot', 'irq', 'irq'),
    mkEdge('e8', 'adc_1', 'data', 'pwm_fan', 'duty', 'digital'),
    mkEdge('e9', 'pwm_fan', 'out', 'pin_fan', 'in', 'digital'),
  ],
});

const dshotEscMotor = mkPreset({
  id: 'dshot_esc_motor',
  name: 'dshot_esc_motor',
  difficulty: 'intermediate',
  category: 'Motor & Control',
  description: 'Digital DShot600 brushless ESC throttle transmitter driven by PIO2 SM0 and paced by DMA channel 2 on GP10.',
  nodes: [
    mkNode('clk_1', 'clock_pll_sys', 16, 16, { instanceName: 'Clock_SYS' }),
    mkNode('ctrl_1', 'control_reg', 16, 128, {
      instanceName: 'Throttle_Reg',
      outputs: [{ id: 'c0', label: 'cmd_word', side: 'right', signal: 'digital' }],
    }),
    mkNode('dma_1', 'dma_channel', 256, 128, {
      instanceName: 'DMA_ESC',
      properties: { dmaChannel: 2, transferSize: 'DMA_SIZE_16', protocol: '16-bit paced transfer' },
    }),
    mkNode('dshot_1', 'onewire_ir_dshot', 512, 128, {
      instanceName: 'DShot600_PIO',
      subtitle: 'DShot600',
      properties: { pioBlock: 'PIO2', stateMachine: 'SM0', clockDiv: 2.0, protocol: 'DShot600' },
      pioProgram: {
        programName: 'dshot600',
        pioBlock: 'PIO2',
        stateMachine: 'SM0',
        clockDiv: 2.0,
        fifoJoin: 'TX',
        sideSetBits: 0,
        wrapTarget: 0,
        wrap: 2,
        instructions: [
          { id: 'd1', opcode: 'PULL', operand: 'block', delay: 0, comment: 'Fetch 16-bit frame' },
          { id: 'd2', opcode: 'OUT', operand: 'pins, 1', delay: 3, comment: 'Emit bit' },
          { id: 'd3', opcode: 'JMP', operand: '!osre 1', delay: 1, comment: 'Next bit' },
        ],
      },
    }),
    mkPin('pin_esc', 'Pin_ESC_PWM', 10, 'OUT', 752, 176, 'digital', 'green', { slewRate: 'FAST' }),
  ],
  edges: [
    mkEdge('e1', 'ctrl_1', 'c0', 'dma_1', 'drq', 'digital'),
    mkEdge('e2', 'dma_1', 'tr_out', 'dshot_1', 'tx', 'digital'),
    mkEdge('e3', 'dshot_1', 'sig', 'pin_esc', 'in', 'digital'),
  ],
});

const st7789SpiDisplay = mkPreset({
  id: 'st7789_spi_display',
  name: 'st7789_spi_display',
  difficulty: 'intermediate',
  category: 'Video & Display',
  description: 'High-speed 62.5 MHz DMA-backed ST7789 240×320 SPI TFT LCD with PWM backlight dimming on GP20.',
  nodes: [
    mkNode('clk_1', 'clock_pll_sys', 16, 16, { instanceName: 'Clock_SYS' }),
    mkNode('tft_1', 'st7789_spi', 272, 16, {
      instanceName: 'ST7789_LCD',
      subtitle: '240x320 SPI',
      properties: { protocol: 'SPI 62.5 MHz (DMA)' },
    }),
    mkPin('pin_dc', 'Pin_LCD_DC', 17, 'OUT', 528, 64, 'digital', 'purple'),
    mkNode('ctrl_bl', 'control_reg', 16, 160, {
      instanceName: 'BL_Ctrl',
      subtitle: 'PWM Duty',
      outputs: [{ id: 'c0', label: 'bright', side: 'right', signal: 'digital' }],
      properties: { bitWidth: 8, initialValue: 217, dutyCycle: 85 },
    }),
    mkNode('pwm_bl', 'pwm_slice', 272, 160, {
      instanceName: 'PWM_Backlight',
      subtitle: '20 kHz BL',
      properties: { pwmSlice: 2, pwmChannel: 'A', pwmWrap: 1000, dutyCycle: 85, frequencyLabel: '20 kHz' },
    }),
    mkPin('pin_bl', 'Pin_LCD_BL', 20, 'OUT', 528, 208, 'digital', 'green'),
  ],
  edges: [
    mkEdge('e1', 'clk_1', 'clk_out', 'tft_1', 'spi', 'clock'),
    mkEdge('e2', 'tft_1', 'dc', 'pin_dc', 'in', 'digital'),
    mkEdge('e3', 'ctrl_bl', 'c0', 'pwm_bl', 'duty', 'digital'),
    mkEdge('e4', 'pwm_bl', 'out', 'pin_bl', 'in', 'digital'),
  ],
});

const watchdogSafeHeartbeat = mkPreset({
  id: 'watchdog_safe_heartbeat',
  name: 'watchdog_safe_heartbeat',
  difficulty: 'intermediate',
  category: 'System & Safety',
  description: 'Fail-safe RP2350 supervisor pairing a 2000 ms hardware Watchdog timer with a fault ISR, status register, and heartbeat LED.',
  nodes: [
    mkNode('clk_1', 'clock_pll_sys', 16, 16, { instanceName: 'Clock_SYS' }),
    mkNode('ctrl_1', 'control_reg', 16, 144, {
      instanceName: 'Kick_Reg',
      outputs: [
        { id: 'c0', label: 'wdt_kick', side: 'right', signal: 'digital' },
        { id: 'c1', label: 'led_ok', side: 'right', signal: 'digital' },
      ],
      properties: {
        bitWidth: 2,
        initialValue: 1,
        outputMode: 'TOGGLE',
        toggleIntervalMs: 250,
        pulseWidthMs: 50,
        activeLevel: 'HIGH',
      },
    }),
    mkNode('wdt_1', 'watchdog_reset', 272, 144, {
      instanceName: 'Watchdog_Sup',
      subtitle: 'WDT 2000ms',
      properties: { watchdogTimeoutMs: 2000, notes: 'Resets RP2350 if main loop stalls > 2s' },
    }),
    mkNode('isr_wdt', 'isr_flag', 528, 192, {
      instanceName: 'ISR_WDT_Fault',
      properties: { interruptPriority: 0, edgeTrigger: 'RISE' },
    }),
    mkPin('pin_ok', 'Pin_HB_LED', 25, 'OUT', 528, 224, 'digital', 'green'),
  ],
  edges: [
    mkEdge('e1', 'ctrl_1', 'c0', 'wdt_1', 'kick', 'digital'),
    mkEdge('e2', 'wdt_1', 'rst', 'isr_wdt', 'irq', 'irq'),
    mkEdge('e3', 'ctrl_1', 'c1', 'pin_ok', 'in', 'digital'),
  ],
});

const lutDebounceKeypad = mkPreset({
  id: 'lut_debounce_keypad',
  name: 'lut_debounce_keypad',
  difficulty: 'intermediate',
  category: 'Serial & USB',
  description: '3-button keypad filtered through a programmable Boolean LUT and clocked DFF debouncer sending reports via TinyUSB HID.',
  nodes: [
    mkPin('pin_k0', 'Pin_Key0', 6, 'IN', 16, 48, 'digital', 'green', { pullMode: 'PULL_UP' }),
    mkPin('pin_k1', 'Pin_Key1', 7, 'IN', 16, 80, 'digital', 'green', { pullMode: 'PULL_UP' }),
    mkPin('pin_k2', 'Pin_Key2', 8, 'IN', 16, 112, 'digital', 'green', { pullMode: 'PULL_UP' }),
    mkNode('lut_1', 'lut', 256, 16, { instanceName: 'LUT_Decode', properties: { truthTable: '1110' } }),
    mkNode('clk_usb', 'clock_pll_usb', 16, 192, { instanceName: 'Clock_USB' }),
    mkNode('dff_1', 'dff', 448, 48, { instanceName: 'DFF_Debounce', properties: { triggerEdge: 'RISING' } }),
    mkNode('hid_1', 'tinyusb_hid', 592, 32, {
      instanceName: 'USB_HID_Keys',
      subtitle: 'HID Keyboard',
      properties: { protocol: 'HID Keyboard Boot' },
    }),
  ],
  edges: [
    mkEdge('e1', 'pin_k0', 'out', 'lut_1', 'in0', 'digital'),
    mkEdge('e2', 'pin_k1', 'out', 'lut_1', 'in1', 'digital'),
    mkEdge('e3', 'pin_k2', 'out', 'lut_1', 'in2', 'digital'),
    mkEdge('e4', 'lut_1', 'out0', 'dff_1', 'd', 'digital'),
    mkEdge('e5', 'clk_usb', 'clk_out', 'dff_1', 'clk', 'clock'),
    mkEdge('e6', 'dff_1', 'q', 'hid_1', 'rep', 'digital'),
  ],
});

// =====================================================================
// ADVANCE PRESETS (6)
// =====================================================================

const dualPioRgbMatrix = mkPreset({
  id: 'dual_pio_rgb_matrix',
  name: 'dual_pio_rgb_matrix',
  difficulty: 'advance',
  category: 'Video & Display',
  description: 'Dual synchronized PIO state machines (PIO0 SM0 + PIO1 SM1) driving parallel WS2812B LED matrix lanes with dual DMA channels.',
  nodes: [
    mkNode('clk_1', 'clock_pll_sys', 16, 16, { instanceName: 'Clock_SYS' }),
    mkNode('ctrl_1', 'control_reg', 16, 128, {
      instanceName: 'Sync_Ctrl',
      outputs: [
        { id: 'c0', label: 'dma_a', side: 'right', signal: 'digital' },
        { id: 'c1', label: 'dma_b', side: 'right', signal: 'digital' },
      ],
    }),
    mkNode('dma_a', 'dma_channel', 256, 128, { instanceName: 'DMA_LaneA', properties: { dmaChannel: 0, transferSize: 'DMA_SIZE_32' } }),
    mkNode('dma_b', 'dma_channel', 256, 272, { instanceName: 'DMA_LaneB', properties: { dmaChannel: 1, transferSize: 'DMA_SIZE_32' } }),
    mkNode('pio_a', 'ws2812_driver', 512, 48, {
      instanceName: 'PIO_MatrixA',
      properties: { pioBlock: 'PIO0', stateMachine: 'SM0', clockDiv: 18.75, fifoJoin: 'TX' },
      pioProgram: {
        programName: 'matrix_lane_a',
        pioBlock: 'PIO0',
        stateMachine: 'SM0',
        clockDiv: 18.75,
        fifoJoin: 'TX',
        sideSetBits: 1,
        wrapTarget: 0,
        wrap: 3,
        instructions: [
          { id: 'a1', label: 'bitloop', opcode: 'OUT', operand: 'x, 1', sideSet: 0, delay: 2, comment: 'Shift bit A' },
          { id: 'a2', opcode: 'JMP', operand: '!x zero_a', sideSet: 1, delay: 1, comment: 'Branch' },
          { id: 'a3', opcode: 'JMP', operand: 'bitloop', sideSet: 1, delay: 4, comment: 'One pulse' },
          { id: 'a4', label: 'zero_a', opcode: 'NOP', operand: '', sideSet: 0, delay: 4, comment: 'Zero tail' },
        ],
      },
    }),
    mkNode('pio_b', 'ws2812_driver', 512, 224, {
      instanceName: 'PIO_MatrixB',
      properties: { pioBlock: 'PIO1', stateMachine: 'SM1', clockDiv: 18.75, fifoJoin: 'TX' },
      pioProgram: {
        programName: 'matrix_lane_b',
        pioBlock: 'PIO1',
        stateMachine: 'SM1',
        clockDiv: 18.75,
        fifoJoin: 'TX',
        sideSetBits: 1,
        wrapTarget: 0,
        wrap: 3,
        instructions: [
          { id: 'b1', label: 'bitloop', opcode: 'OUT', operand: 'x, 1', sideSet: 0, delay: 2, comment: 'Shift bit B' },
          { id: 'b2', opcode: 'JMP', operand: '!x zero_b', sideSet: 1, delay: 1, comment: 'Branch' },
          { id: 'b3', opcode: 'JMP', operand: 'bitloop', sideSet: 1, delay: 4, comment: 'One pulse' },
          { id: 'b4', label: 'zero_b', opcode: 'NOP', operand: '', sideSet: 0, delay: 4, comment: 'Zero tail' },
        ],
      },
    }),
    mkPin('pin_a', 'Pin_LaneA', 16, 'OUT', 752, 96, 'digital', 'green'),
    mkPin('pin_b', 'Pin_LaneB', 17, 'OUT', 752, 272, 'digital', 'green'),
  ],
  edges: [
    mkEdge('e1', 'clk_1', 'clk_out', 'pio_a', 'clk', 'clock'),
    mkEdge('e2', 'clk_1', 'clk_out', 'pio_b', 'clk', 'clock'),
    mkEdge('e3', 'ctrl_1', 'c0', 'dma_a', 'drq', 'digital'),
    mkEdge('e4', 'ctrl_1', 'c1', 'dma_b', 'drq', 'digital'),
    mkEdge('e5', 'dma_a', 'tr_out', 'pio_a', 'tx', 'digital'),
    mkEdge('e6', 'dma_b', 'tr_out', 'pio_b', 'tx', 'digital'),
    mkEdge('e7', 'pio_a', 'out', 'pin_a', 'in', 'digital'),
    mkEdge('e8', 'pio_b', 'out', 'pin_b', 'in', 'digital'),
  ],
});

const vgaResistorDac = mkPreset({
  id: 'vga_resistor_dac_640x480',
  name: 'vga_resistor_dac_640x480',
  difficulty: 'advance',
  category: 'Video & Display',
  description: '640×480@60Hz VGA resistor-DAC video generator via PIO1 SM0 with DMA framebuffer streaming and line completion ISR.',
  nodes: [
    mkNode('clk_1', 'clock_pll_sys', 16, 16, { instanceName: 'Clock_150MHz' }),
    mkNode('vga_1', 'pio_vga', 272, 16, {
      instanceName: 'PIO_VGA_0',
      subtitle: '640x480@60Hz',
      properties: { pioBlock: 'PIO1', stateMachine: 'SM0', protocol: 'VGA 640x480@60Hz' },
      pioProgram: {
        programName: 'vga_hsync_rgb',
        pioBlock: 'PIO1',
        stateMachine: 'SM0',
        clockDiv: 6.0,
        fifoJoin: 'TX',
        sideSetBits: 1,
        wrapTarget: 0,
        wrap: 5,
        instructions: [
          { id: 'v0', opcode: 'PULL', operand: 'noblock', sideSet: 1, delay: 0, comment: 'Fetch scanline pixel word' },
          { id: 'v1', opcode: 'SET', operand: 'x, 7', sideSet: 1, delay: 0, comment: 'Active pixel burst' },
          { id: 'v2', label: 'pixel', opcode: 'OUT', operand: 'pins, 1', sideSet: 1, delay: 1, comment: 'Shift RGB bit' },
          { id: 'v3', opcode: 'JMP', operand: 'x-- pixel', sideSet: 1, delay: 0, comment: 'Next pixel' },
          { id: 'v4', opcode: 'IRQ', operand: 'set 0', sideSet: 0, delay: 7, comment: 'HSYNC low + line IRQ' },
          { id: 'v5', opcode: 'IRQ', operand: 'clear 0', sideSet: 1, delay: 3, comment: 'Back porch (HSYNC high)' },
        ],
      },
    }),
    mkNode('dma_1', 'dma_channel', 544, 16, {
      instanceName: 'DMA_Scanline',
      properties: { dmaChannel: 0, transferSize: 'DMA_SIZE_32', protocol: 'Ping-Pong Ring Buffer' },
    }),
    mkPin('pin_rgb', 'Pin_VGA_RGB', 10, 'OUT', 800, 128, 'digital', 'purple'),
    mkPin('pin_sync', 'Pin_VGA_Sync', 11, 'OUT', 544, 176, 'clock', 'blue'),
    mkNode('isr_line', 'isr_flag', 800, 64, {
      instanceName: 'ISR_VBlank',
      properties: { interruptPriority: 1, edgeTrigger: 'RISE' },
    }),
  ],
  edges: [
    mkEdge('e1', 'clk_1', 'clk_out', 'vga_1', 'clk', 'clock'),
    mkEdge('e2', 'vga_1', 'rgb', 'dma_1', 'drq', 'digital'),
    mkEdge('e3', 'vga_1', 'sync', 'pin_sync', 'in', 'clock'),
    mkEdge('e4', 'dma_1', 'tr_out', 'pin_rgb', 'in', 'digital'),
    mkEdge('e5', 'dma_1', 'nrq', 'isr_line', 'irq', 'irq'),
  ],
});

const closedLoopServoPid = mkPreset({
  id: 'closed_loop_servo_pid',
  name: 'closed_loop_servo_pid',
  difficulty: 'advance',
  category: 'Motor & Control',
  description: 'Closed-loop servo controller combining QuadDec encoder feedback (GP2/GP3), ADC current sensing (GP26), PWM drive (GP15), and fault ISR.',
  nodes: [
    mkNode('clk_1', 'clock_pll_sys', 16, 304, {
      instanceName: 'Clock_PLL_SYS',
      properties: { frequencyHz: 150000000, frequencyLabel: '150 MHz' },
    }),
    mkPin('pin_a', 'Pin_EncA', 2, 'IN', 16, 48, 'digital', 'green', { pullMode: 'PULL_UP' }),
    mkPin('pin_b', 'Pin_EncB', 3, 'IN', 16, 80, 'digital', 'green', { pullMode: 'PULL_UP' }),
    mkNode('quad_1', 'quad_decoder', 256, 16, {
      instanceName: 'QuadDec_Pos',
      properties: { pioBlock: 'PIO0', stateMachine: 'SM1', clockDiv: 1.0, fifoJoin: 'RX' },
      pioProgram: {
        programName: 'quaddec_pos',
        pioBlock: 'PIO0',
        stateMachine: 'SM1',
        clockDiv: 1.0,
        fifoJoin: 'RX',
        sideSetBits: 0,
        wrapTarget: 0,
        wrap: 2,
        instructions: [
          { id: 'q1', opcode: 'IN', operand: 'pins, 2', delay: 0, comment: 'Sample A/B pins' },
          { id: 'q2', opcode: 'PUSH', operand: 'iffull noblock', delay: 0, comment: 'Emit count word' },
          { id: 'q3', opcode: 'NOP', operand: '', delay: 1, comment: 'Settle' },
        ],
      },
    }),
    mkPin('pin_cur', 'Pin_Current', 26, 'IN', 16, 208, 'analog', 'amber'),
    mkNode('vref_1', 'vref', 64, 240, { instanceName: 'Vref_2V048', properties: { voltageRef: '2.048V' } }),
    mkNode('adc_cur', 'adc_sar', 256, 160, {
      instanceName: 'ADC_Current',
      properties: { adcChannel: 0, resolutionBits: 12, sampleRateKsps: 500 },
    }),
    mkNode('pwm_drv', 'pwm_slice', 528, 16, {
      instanceName: 'PWM_Motor',
      subtitle: '20 kHz H-Bridge',
      properties: { pwmSlice: 7, pwmChannel: 'B', pwmWrap: 2000, dutyCycle: 50, frequencyLabel: '20 kHz' },
    }),
    mkPin('pin_pwm', 'Pin_Motor_PWM', 15, 'OUT', 768, 64, 'digital', 'green', { slewRate: 'FAST', driveStrength: '12mA' }),
    mkNode('comp_oc', 'comparator', 528, 176, { instanceName: 'Comp_OC', properties: { hysteresis: '100mV' } }),
    mkNode('isr_oc', 'isr_flag', 768, 208, { instanceName: 'ISR_OverCurr', properties: { interruptPriority: 0, edgeTrigger: 'RISE' } }),
  ],
  edges: [
    mkEdge('e1', 'pin_a', 'out', 'quad_1', 'quadA', 'digital'),
    mkEdge('e2', 'pin_b', 'out', 'quad_1', 'quadB', 'digital'),
    mkEdge('e3', 'quad_1', 'count', 'pwm_drv', 'duty', 'digital'),
    mkEdge('e4', 'pwm_drv', 'out', 'pin_pwm', 'in', 'digital'),
    mkEdge('e5', 'pin_cur', 'out', 'adc_cur', 'vplus', 'analog'),
    mkEdge('e6', 'pin_cur', 'out', 'comp_oc', 'vp', 'analog'),
    mkEdge('e7', 'vref_1', 'out', 'adc_cur', 'vref', 'analog'),
    mkEdge('e8', 'vref_1', 'out', 'comp_oc', 'vn', 'analog'),
    mkEdge('e9', 'comp_oc', 'out', 'isr_oc', 'irq', 'irq'),
  ],
});

const trngSha256UsbVault = mkPreset({
  id: 'trng_sha256_usb_vault',
  name: 'trng_sha256_usb_vault',
  difficulty: 'advance',
  category: 'System & Safety',
  description: 'RP2350 hardware TRNG & SHA-256 cryptographic engine paired with Watchdog supervision and TinyUSB CDC command interface.',
  nodes: [
    mkNode('clk_1', 'clock_pll_sys', 16, 16, { instanceName: 'Clock_SYS' }),
    mkNode('ctrl_1', 'control_reg', 16, 128, {
      instanceName: 'Vault_Cmd',
      outputs: [
        { id: 'c0', label: 'hash_req', side: 'right', signal: 'digital' },
        { id: 'c1', label: 'wdt_kick', side: 'right', signal: 'digital' },
      ],
    }),
    mkNode('sec_1', 'security_trng', 272, 112, {
      instanceName: 'RP2350_Crypto',
      subtitle: 'SHA-256 + TRNG',
      properties: { protocol: 'SHA-256 + TRNG' },
    }),
    mkNode('wdt_1', 'watchdog_reset', 272, 224, {
      instanceName: 'Watchdog_Sec',
      properties: { watchdogTimeoutMs: 1000 },
    }),
    mkNode('usb_1', 'tinyusb_cdc', 544, 112, {
      instanceName: 'USB_Vault_CDC',
      properties: { protocol: 'CDC ACM 115200' },
    }),
    mkNode('isr_tamper', 'isr_flag', 544, 272, {
      instanceName: 'ISR_Fault',
      properties: { interruptPriority: 0, edgeTrigger: 'RISE' },
    }),
  ],
  edges: [
    mkEdge('e1', 'ctrl_1', 'c0', 'sec_1', 'req', 'digital'),
    mkEdge('e2', 'ctrl_1', 'c1', 'wdt_1', 'kick', 'digital'),
    mkEdge('e3', 'sec_1', 'digest', 'usb_1', 'tx', 'digital'),
    mkEdge('e4', 'wdt_1', 'rst', 'isr_tamper', 'irq', 'irq'),
  ],
});

const multiChannelAdcDmaScope = mkPreset({
  id: 'multi_channel_adc_dma_scope',
  name: 'multi_channel_adc_dma_scope',
  difficulty: 'advance',
  category: 'Analog & Sensors',
  description: '2-channel analog oscilloscope frontend: buffered AMux feeding 12-bit 500 ksps SAR ADC with dual ping-pong DMA channels and TinyUSB CDC stream.',
  sysClockMhz: 150,
  nodes: [
    mkPin('pin_ch0', 'Pin_Scope_CH0', 26, 'IN', 16, 48, 'analog', 'amber'),
    mkPin('pin_ch1', 'Pin_Scope_CH1', 27, 'IN', 16, 80, 'analog', 'amber'),
    mkNode('ctrl_mux', 'control_reg', 16, 128, {
      instanceName: 'Mux_Sel',
      outputs: [{ id: 'c0', label: 'sel_ch', side: 'right', signal: 'digital' }],
    }),
    mkNode('amux_1', 'amux', 256, 32, { instanceName: 'AMux_Scope' }),
    mkNode('op_1', 'opamp', 416, 64, { instanceName: 'Opamp_Buf', properties: { gain: '2x' } }),
    mkNode('vref_1', 'vref', 400, 192, { instanceName: 'Vref_2V5', properties: { voltageRef: '2.50V' } }),
    mkNode('adc_1', 'adc_sar', 608, 128, {
      instanceName: 'ADC_Scope',
      properties: { adcChannel: 0, resolutionBits: 12, sampleRateKsps: 500 },
    }),
    mkNode('dma_0', 'dma_channel', 864, 128, {
      instanceName: 'DMA_Ping',
      properties: { dmaChannel: 0, transferSize: 'DMA_SIZE_16', protocol: 'Ping-Pong Ring Buffer' },
    }),
    mkNode('usb_1', 'tinyusb_cdc', 1104, 160, {
      instanceName: 'USB_Scope',
      properties: { protocol: 'CDC ACM 115200' },
    }),
    mkNode('isr_dma', 'isr_flag', 1104, 288, {
      instanceName: 'ISR_Buf_Ready',
      properties: { interruptPriority: 1, edgeTrigger: 'RISE' },
    }),
  ],
  edges: [
    mkEdge('e1', 'pin_ch0', 'out', 'amux_1', 'in0', 'analog'),
    mkEdge('e2', 'pin_ch1', 'out', 'amux_1', 'in1', 'analog'),
    mkEdge('e3', 'ctrl_mux', 'c0', 'amux_1', 'sel', 'digital'),
    mkEdge('e4', 'amux_1', 'out', 'op_1', 'vp', 'analog'),
    mkEdge('e5', 'op_1', 'out', 'adc_1', 'vplus', 'analog'),
    mkEdge('e6', 'vref_1', 'out', 'adc_1', 'vref', 'analog'),
    mkEdge('e7', 'adc_1', 'soc', 'dma_0', 'drq', 'digital'),
    mkEdge('e8', 'dma_0', 'tr_out', 'usb_1', 'tx', 'digital'),
    mkEdge('e9', 'dma_0', 'nrq', 'isr_dma', 'irq', 'irq'),
  ],
});

const riscvHazard3PioStudio = mkPreset({
  id: 'risc_v_hazard3_pio_studio',
  name: 'risc_v_hazard3_pio_studio',
  difficulty: 'advance',
  architecture: 'rp2350-riscv',
  sysClockMhz: 150,
  category: 'Video & PIO',
  description: 'Hazard3 RISC-V (rp2350-riscv) showcase combining HSTX DVI TMDS video (GP12–GP15), PIO0 WS2812 LEDs (GP16), and I2S audio clock.',
  nodes: [
    mkNode('clk_1', 'clock_pll_sys', 16, 16, { instanceName: 'Clock_150MHz' }),
    mkNode('core_rv', 'core_config', 16, 128, {
      instanceName: 'Hazard3_RV32',
      subtitle: 'Dual RISC-V',
      properties: { coreMode: 'Dual Hazard3 RISC-V (150 MHz)' },
    }),
    mkNode('hstx_0', 'hstx_dvi', 304, 16, {
      instanceName: 'HSTX_DVI_RV',
      inputs: [
        { id: 'hsync', label: 'hsync', side: 'left', signal: 'clock' },
        { id: 'vsync', label: 'vsync', side: 'left', signal: 'digital' },
      ],
      properties: { pins: [12, 13, 14, 15], protocol: 'DVI 640x480@60Hz' },
    }),
    mkPin('pin_d2', 'Pin_DVI_CLK', 14, 'OUT', 560, 64, 'hstx', 'purple'),
    mkPin('pin_d0', 'Pin_DVI_D0', 12, 'OUT', 560, 96, 'hstx', 'purple'),
    mkPin('pin_d1', 'Pin_DVI_D1', 13, 'OUT', 560, 128, 'hstx', 'purple'),
    mkPin('pin_d3', 'Pin_DVI_D2', 15, 'OUT', 560, 160, 'hstx', 'purple'),
    mkNode('pio_led', 'ws2812_driver', 304, 224, {
      instanceName: 'PIO_LED_RV',
      properties: { pioBlock: 'PIO0', stateMachine: 'SM0', clockDiv: 18.75, fifoJoin: 'TX' },
      pioProgram: {
        programName: 'riscv_ws2812',
        pioBlock: 'PIO0',
        stateMachine: 'SM0',
        clockDiv: 18.75,
        fifoJoin: 'TX',
        sideSetBits: 1,
        wrapTarget: 0,
        wrap: 3,
        instructions: [
          { id: 'r1', label: 'bitloop', opcode: 'OUT', operand: 'x, 1', sideSet: 0, delay: 2, comment: 'Shift bit' },
          { id: 'r2', opcode: 'JMP', operand: '!x do_zero', sideSet: 1, delay: 1, comment: 'Branch' },
          { id: 'r3', opcode: 'JMP', operand: 'bitloop', sideSet: 1, delay: 4, comment: 'One pulse' },
          { id: 'r4', label: 'do_zero', opcode: 'NOP', operand: '', sideSet: 0, delay: 4, comment: 'Zero tail' },
        ],
      },
    }),
    mkPin('pin_led', 'Pin_WS2812', 16, 'OUT', 560, 272, 'digital', 'green'),
  ],
  edges: [
    mkEdge('e1', 'clk_1', 'clk_out', 'hstx_0', 'hsync', 'clock'),
    mkEdge('e2', 'clk_1', 'clk_out', 'pio_led', 'clk', 'clock'),
    mkEdge('e3', 'core_rv', 'bus', 'hstx_0', 'vsync', 'digital'),
    mkEdge('e4', 'hstx_0', 'tmds_clk', 'pin_d2', 'in', 'hstx'),
    mkEdge('e5', 'hstx_0', 'tmds_d0', 'pin_d0', 'in', 'hstx'),
    mkEdge('e6', 'hstx_0', 'tmds_d1', 'pin_d1', 'in', 'hstx'),
    mkEdge('e7', 'hstx_0', 'tmds_d2', 'pin_d3', 'in', 'hstx'),
    mkEdge('e8', 'pio_led', 'out', 'pin_led', 'in', 'digital'),
  ],
});

// --- New Peripheral & PIO Presets (Simple / Intermediate / Advance) ---

const servoSweep50hz = mkPreset({
  id: 'servo_sweep_50hz',
  name: 'servo_sweep_50hz',
  difficulty: 'simple',
  category: 'Motion & Actuators',
  description: 'Hardware 50 Hz RP2350 PWM driver for standard RC servos (1.0–2.0 ms pulse width) wired to GP15 with duty control register.',
  nodes: [
    mkNode('ctrl_1', 'control_reg', 16, 16, {
      instanceName: 'Servo_Angle',
      subtitle: 'Pulse Width',
      outputs: [{ id: 'c0', label: 'angle_cmd', side: 'right', signal: 'digital' }],
      properties: { bitWidth: 8, initialValue: 128, dutyCycle: 7.5 },
    }),
    mkNode('servo_1', 'rc_servo_50hz', 272, 16, {
      instanceName: 'Servo_GP15',
      subtitle: '50 Hz · 1.5 ms',
      properties: { pwmWrap: 20000, dutyCycle: 7.5, frequencyLabel: '50 Hz', protocol: 'RC Servo 50Hz' },
    }),
    mkPin('pin_servo', 'Pin_Servo', 15, 'OUT', 528, 64, 'digital', 'green', { driveStrength: '8mA' }),
  ],
  edges: [
    mkEdge('e1', 'ctrl_1', 'c0', 'servo_1', 'duty', 'digital'),
    mkEdge('e2', 'servo_1', 'out', 'pin_servo', 'in', 'digital'),
  ],
});

const ssd1306OledI2cDisplay = mkPreset({
  id: 'ssd1306_oled_i2c_display',
  name: 'ssd1306_oled_i2c_display',
  difficulty: 'simple',
  category: 'Sensors & Displays',
  description: '128×64 SSD1306 monochrome OLED display driven over hardware I2C0 (GP4 SDA / GP5 SCL, addr 0x3C) with real Pico SDK init sequence.',
  nodes: [
    mkNode('msg_1', 'text_message', 16, 16, {
      instanceName: 'OLED_Text',
      subtitle: '"Pico 2 OLED" · 1 s',
      properties: { messageText: 'Pico 2 OLED', sendIntervalMs: 1000 },
    }),
    mkNode('i2c_0', 'hw_i2c', 272, 16, {
      instanceName: 'I2C0_OLED',
      subtitle: '400 kHz Fast',
      outputs: [
        { id: 'sda', label: 'sda_pin', side: 'right', signal: 'digital' },
        { id: 'scl', label: 'scl_pin', side: 'right', signal: 'digital' },
        { id: 'data_out', label: 'i2c_bus', side: 'right', signal: 'digital' },
      ],
      properties: { protocol: 'I2C0 400 kHz', i2cFreqHz: 400_000 },
    }),
    mkPin('pin_sda', 'Pin_SDA', 4, 'OUT', 544, 16, 'digital', 'blue', { pullMode: 'PULL_UP' }),
    mkPin('pin_scl', 'Pin_SCL', 5, 'OUT', 544, 64, 'digital', 'blue', { pullMode: 'PULL_UP' }),
    mkNode('oled_1', 'ssd1306_oled', 544, 128, {
      instanceName: 'OLED_SSD1306',
      subtitle: 'I2C 0x3C · 128×64',
    }),
  ],
  edges: [
    mkEdge('e1', 'msg_1', 'msg_out', 'i2c_0', 'data_in', 'digital'),
    mkEdge('e2', 'i2c_0', 'sda', 'pin_sda', 'in', 'digital'),
    mkEdge('e3', 'i2c_0', 'scl', 'pin_scl', 'in', 'digital'),
    mkEdge('e4', 'i2c_0', 'data_out', 'oled_1', 'i2c_in', 'digital'),
  ],
});

const hcSr04UltrasonicRange = mkPreset({
  id: 'hc_sr04_ultrasonic_range',
  name: 'hc_sr04_ultrasonic_range',
  difficulty: 'intermediate',
  category: 'Sensors & Displays',
  description: 'PIO2/SM3 HC-SR04 ultrasonic rangefinder timing 10 µs TRIG (GP16) and ECHO pulse width (GP17) at 1 µs resolution with USB CDC output.',
  nodes: [
    mkNode('clk_1', 'clock_pll_sys', 16, 16, { instanceName: 'Clock_150MHz' }),
    mkPin('pin_echo', 'Pin_ECHO', 17, 'IN', 16, 144, 'digital', 'amber', { pullMode: 'PULL_DOWN' }),
    mkNode('sr04_1', 'hc_sr04', 288, 64, {
      instanceName: 'HC_SR04_1',
      subtitle: 'PIO Echo Timer',
    }),
    mkPin('pin_trig', 'Pin_TRIG', 16, 'OUT', 560, 48, 'digital', 'green'),
    mkNode('usb_1', 'tinyusb_cdc', 560, 112, { instanceName: 'USB_Range' }),
  ],
  edges: [
    mkEdge('e1', 'pin_echo', 'out', 'sr04_1', 'echo', 'digital'),
    mkEdge('e2', 'sr04_1', 'trig', 'pin_trig', 'in', 'digital'),
    mkEdge('e3', 'sr04_1', 'dist', 'usb_1', 'tx', 'digital'),
  ],
});

const mpu6050Bme280SensorHub = mkPreset({
  id: 'mpu6050_bme280_sensor_hub',
  name: 'mpu6050_bme280_sensor_hub',
  difficulty: 'intermediate',
  category: 'Sensors & Displays',
  description: 'Shared hardware I2C0 bus (GP4/GP5) driving MPU-6050 6-axis IMU (0x68 + DRDY IRQ), BME280 env sensor (0x76), and SSD1306 OLED (0x3C).',
  nodes: [
    mkNode('i2c_0', 'hw_i2c', 16, 112, {
      instanceName: 'I2C0_Hub',
      subtitle: '400 kHz Shared Bus',
      outputs: [
        { id: 'sda', label: 'sda_pin', side: 'right', signal: 'digital' },
        { id: 'scl', label: 'scl_pin', side: 'right', signal: 'digital' },
        { id: 'data_out', label: 'i2c_bus', side: 'right', signal: 'digital' },
      ],
      properties: { protocol: 'I2C0 400 kHz', i2cFreqHz: 400_000 },
    }),
    mkPin('pin_sda', 'Pin_SDA', 4, 'OUT', 304, 16, 'digital', 'blue', { pullMode: 'PULL_UP' }),
    mkPin('pin_scl', 'Pin_SCL', 5, 'OUT', 304, 64, 'digital', 'blue', { pullMode: 'PULL_UP' }),
    mkNode('imu_1', 'mpu6050_imu', 304, 128, { instanceName: 'IMU_MPU6050' }),
    mkNode('bme_1', 'bme280_env', 304, 272, { instanceName: 'ENV_BME280' }),
    mkNode('oled_1', 'ssd1306_oled', 304, 416, { instanceName: 'OLED_SSD1306' }),
    mkNode('isr_imu', 'isr_flag', 608, 192, { instanceName: 'ISR_IMU_DRDY', properties: { interruptPriority: 1, edgeTrigger: 'RISE' } }),
  ],
  edges: [
    mkEdge('e1', 'i2c_0', 'sda', 'pin_sda', 'in', 'digital'),
    mkEdge('e2', 'i2c_0', 'scl', 'pin_scl', 'in', 'digital'),
    mkEdge('e3', 'i2c_0', 'data_out', 'imu_1', 'i2c_in', 'digital'),
    mkEdge('e4', 'i2c_0', 'data_out', 'bme_1', 'i2c_in', 'digital'),
    mkEdge('e5', 'i2c_0', 'data_out', 'oled_1', 'i2c_in', 'digital'),
    mkEdge('e6', 'imu_1', 'irq', 'isr_imu', 'irq', 'irq'),
  ],
});

const pioUartManchesterLink = mkPreset({
  id: 'pio_uart_manchester_link',
  name: 'pio_uart_manchester_link',
  difficulty: 'intermediate',
  category: 'Protocol Emulation',
  description: 'Dual PIO2 protocol transmitters running Soft-UART 115200 8N1 (SM1, GP8) and self-clocking Manchester TX (SM2, GP9) simultaneously.',
  nodes: [
    mkNode('clk_1', 'clock_pll_sys', 16, 16, { instanceName: 'Clock_150MHz' }),
    mkNode('ctrl_1', 'control_reg', 16, 144, {
      instanceName: 'TX_Feed',
      subtitle: 'Dual Stream',
      outputs: [
        { id: 'c0', label: 'uart_tx', side: 'right', signal: 'digital' },
        { id: 'c1', label: 'manch_tx', side: 'right', signal: 'digital' },
      ],
    }),
    mkNode('puart_1', 'pio_uart_tx', 304, 32, { instanceName: 'PIO_UART_TX' }),
    mkNode('manch_1', 'pio_manchester_tx', 304, 192, { instanceName: 'PIO_Manch_TX' }),
    mkPin('pin_tx', 'Pin_SoftTX', 8, 'OUT', 576, 80, 'digital', 'green'),
    mkPin('pin_manch', 'Pin_Manch', 9, 'OUT', 576, 240, 'digital', 'green'),
  ],
  edges: [
    mkEdge('e1', 'ctrl_1', 'c0', 'puart_1', 'tx', 'digital'),
    mkEdge('e2', 'ctrl_1', 'c1', 'manch_1', 'tx', 'digital'),
    mkEdge('e3', 'puart_1', 'out', 'pin_tx', 'in', 'digital'),
    mkEdge('e4', 'manch_1', 'out', 'pin_manch', 'in', 'digital'),
  ],
});

const stepperHub75RobotPanel = mkPreset({
  id: 'stepper_hub75_robot_panel',
  name: 'stepper_hub75_robot_panel',
  difficulty: 'advance',
  category: 'Motion & Actuators',
  description: 'Multi-PIO robotics controller uniting HUB75 RGB matrix (PIO1/SM1), STEP/DIR stepper (PIO0/SM2 + IRQ), 50 Hz servo, HC-SR04 sonar (PIO2/SM3), and DMA.',
  nodes: [
    mkNode('clk_1', 'clock_pll_sys', 16, 16, { instanceName: 'Clock_150MHz' }),
    mkNode('ctrl_1', 'control_reg', 16, 160, {
      instanceName: 'Motion_Cmd',
      subtitle: '3-Channel Cmd',
      outputs: [
        { id: 'c0', label: 'rgb_word', side: 'right', signal: 'digital' },
        { id: 'c1', label: 'step_cmd', side: 'right', signal: 'digital' },
        { id: 'c2', label: 'servo_ang', side: 'right', signal: 'digital' },
      ],
      properties: { bitWidth: 3, dutyCycle: 7.5 },
    }),
    mkPin('pin_echo', 'Pin_ECHO', 17, 'IN', 16, 464, 'digital', 'amber', { pullMode: 'PULL_DOWN' }),
    mkNode('hub_1', 'pio_hub75', 304, 16, { instanceName: 'HUB75_Panel' }),
    mkNode('step_1', 'pio_stepper', 304, 160, { instanceName: 'Stepper_X' }),
    mkNode('servo_1', 'rc_servo_50hz', 304, 304, { instanceName: 'Gripper_Servo' }),
    mkNode('sr04_1', 'hc_sr04', 304, 432, { instanceName: 'Sonar_Front' }),
    mkPin('pin_hub', 'Pin_HUB75', 18, 'OUT', 592, 64, 'digital', 'purple'),
    mkPin('pin_step', 'Pin_STEP', 2, 'OUT', 592, 192, 'digital', 'green'),
    mkNode('isr_move', 'isr_flag', 592, 240, { instanceName: 'ISR_StepDone', properties: { interruptPriority: 1, edgeTrigger: 'RISE' } }),
    mkPin('pin_servo', 'Pin_Servo', 15, 'OUT', 592, 352, 'digital', 'green'),
    mkPin('pin_trig', 'Pin_TRIG', 16, 'OUT', 592, 464, 'digital', 'green'),
    mkNode('dma_1', 'dma_channel', 592, 528, { instanceName: 'DMA_Sonar' }),
  ],
  edges: [
    mkEdge('e1', 'clk_1', 'clk_out', 'hub_1', 'clk', 'clock'),
    mkEdge('e2', 'ctrl_1', 'c0', 'hub_1', 'drq', 'digital'),
    mkEdge('e3', 'ctrl_1', 'c1', 'step_1', 'cmd', 'digital'),
    mkEdge('e4', 'ctrl_1', 'c2', 'servo_1', 'duty', 'digital'),
    mkEdge('e5', 'pin_echo', 'out', 'sr04_1', 'echo', 'digital'),
    mkEdge('e6', 'hub_1', 'panel', 'pin_hub', 'in', 'digital'),
    mkEdge('e7', 'step_1', 'step', 'pin_step', 'in', 'digital'),
    mkEdge('e8', 'step_1', 'done', 'isr_move', 'irq', 'irq'),
    mkEdge('e9', 'servo_1', 'out', 'pin_servo', 'in', 'digital'),
    mkEdge('e10', 'sr04_1', 'trig', 'pin_trig', 'in', 'digital'),
    mkEdge('e11', 'sr04_1', 'dist', 'dma_1', 'drq', 'digital'),
  ],
});

export const EXTENDED_PRESETS: PresetRecord[] = [
  // Simple (9)
  blinkOnboardLed,
  buttonLedToggle,
  pwmLedDimmer,
  uartSerialHello,
  adcPotMonitor,
  usbCdcTelemetry,
  gpioLogicAndGate,
  servoSweep50hz,
  ssd1306OledI2cDisplay,
  // Intermediate (10)
  ws2812NeopixelStrip,
  quaddecRotaryCounter,
  ntcTempAlarmPwm,
  dshotEscMotor,
  st7789SpiDisplay,
  watchdogSafeHeartbeat,
  lutDebounceKeypad,
  hcSr04UltrasonicRange,
  mpu6050Bme280SensorHub,
  pioUartManchesterLink,
  // Advance (7)
  dualPioRgbMatrix,
  vgaResistorDac,
  closedLoopServoPid,
  trngSha256UsbVault,
  multiChannelAdcDmaScope,
  riscvHazard3PioStudio,
  stepperHub75RobotPanel,
];

