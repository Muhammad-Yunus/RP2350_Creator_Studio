import type {
  GeneratedFiles,
  PioInstruction,
  PioProgramConfig,
  ProjectGraph,
  SchematicNode,
} from './types.ts';
import { maxDelayForSideSet } from './pioAssembler.ts';

function sanitizeIdent(value: string): string {
  const cleaned = value.replace(/[^a-zA-Z0-9_]/g, '_').replace(/^(\d)/, '_$1');
  return cleaned || 'block';
}

function escapeCString(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n');
}

function sanitizeComment(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').replace(/\*\//g, '* /').trim();
}

export function formatPioInstruction(inst: PioInstruction, sideSetBits: number): string {
  const lines: string[] = [];
  if (inst.label && inst.label.trim()) {
    lines.push(`${sanitizeIdent(inst.label.trim())}:`);
  }
  const op = inst.opcode.toLowerCase();
  const operand = inst.operand.trim();
  const maxDelay = maxDelayForSideSet(sideSetBits);
  const parts = [`    ${op}${operand ? ' ' + operand : ''}`];
  if (sideSetBits > 0 && inst.sideSet !== null && inst.sideSet !== undefined) {
    parts.push(`side ${inst.sideSet}`);
  }
  if (inst.delay > 0) {
    parts.push(`[${Math.min(maxDelay, Math.max(0, inst.delay))}]`);
  }
  let line = parts.join(' ');
  if (inst.comment && inst.comment.trim()) {
    line = `${line.padEnd(32)} ; ${inst.comment.trim()}`;
  }
  lines.push(line);
  return lines.join('\n');
}

export function compilePioProgramText(config: PioProgramConfig): string {
  if (config.useRaw && config.rawCode) {
    return config.rawCode;
  }
  const prog = sanitizeIdent(config.programName || 'custom_pio').toLowerCase();
  const isInputProgram = config.fifoJoin === 'RX' || prog.includes('quad') || prog.includes('enc');
  const usesSetPins = config.instructions.some(
    (inst) => inst.opcode.toUpperCase() === 'SET' && /^\s*pins\b/i.test(inst.operand),
  );
  const usesJmpPin = config.instructions.some(
    (inst) => inst.opcode.toUpperCase() === 'JMP' && /^\s*pin\b/i.test(inst.operand),
  );
  const outPinWidth = config.instructions.reduce((maxW, inst) => {
    if (inst.opcode.toUpperCase() !== 'OUT') return maxW;
    const m = inst.operand.match(/^\s*pins\s*,\s*(\d+)/i);
    if (!m) return maxW;
    const n = parseInt(m[1], 10);
    return Number.isFinite(n) && n > maxW ? Math.min(32, n) : maxW;
  }, 1);
  const hasOutPins = config.instructions.some(
    (inst) => inst.opcode.toUpperCase() === 'OUT' && /^\s*pins\b/i.test(inst.operand),
  );
  const pinCount = Math.max(
    1,
    config.sideSetBits > 0 ? config.sideSetBits + (outPinWidth > 1 ? outPinWidth : 0) : outPinWidth,
    isInputProgram ? 2 : 1,
  );
  const lines: string[] = [];
  lines.push(`; RP2350 Creator Studio — Pico SDK 2.x PIO Program`);
  lines.push(`; Block: ${config.pioBlock} / ${config.stateMachine} | Side-set: ${config.sideSetBits}b | Max delay: ${maxDelayForSideSet(config.sideSetBits)}`);
  lines.push(`.program ${prog}`);
  if (config.sideSetBits > 0) {
    lines.push(`.side_set ${config.sideSetBits}`);
  }
  lines.push('');

  config.instructions.forEach((inst, idx) => {
    if (idx === config.wrapTarget) {
      lines.push('.wrap_target');
    }
    lines.push(formatPioInstruction(inst, config.sideSetBits));
    if (idx === config.wrap) {
      lines.push('.wrap');
    }
  });

  if (config.instructions.length > 0 && config.wrap >= config.instructions.length) {
    lines.push('.wrap');
  }

  lines.push('');
  lines.push(`% c-sdk {`);
  lines.push(`#include "hardware/pio.h"`);
  lines.push(`#include "hardware/clocks.h"`);
  lines.push(`static inline void ${prog}_program_init(PIO pio, uint sm, uint offset, uint pin_base, float clkdiv) {`);
  lines.push(`    pio_sm_config c = ${prog}_program_get_default_config(offset);`);
  lines.push(`    for (uint i = 0; i < ${pinCount}u; ++i) {`);
  lines.push(`        pio_gpio_init(pio, pin_base + i);`);
  lines.push(`    }`);
  lines.push(`    pio_sm_set_consecutive_pindirs(pio, sm, pin_base, ${pinCount}u, ${isInputProgram ? 'false' : 'true'});`);
  if (isInputProgram) {
    lines.push(`    sm_config_set_in_pins(&c, pin_base);`);
    if (config.sideSetBits > 0) {
      lines.push(`    sm_config_set_sideset_pins(&c, pin_base);`);
    }
    if (usesSetPins) {
      lines.push(`    sm_config_set_set_pins(&c, pin_base, 1);`);
    }
    if (usesJmpPin) {
      lines.push(`    sm_config_set_jmp_pin(&c, pin_base);`);
    }
  } else if (config.sideSetBits > 0) {
    lines.push(`    sm_config_set_sideset_pins(&c, pin_base);`);
    lines.push(`    sm_config_set_out_pins(&c, pin_base, ${outPinWidth});`);
    if (usesSetPins || !hasOutPins) {
      lines.push(`    sm_config_set_set_pins(&c, pin_base, 1);`);
    }
    if (usesJmpPin) {
      lines.push(`    sm_config_set_jmp_pin(&c, pin_base);`);
    }
    lines.push(`    sm_config_set_out_shift(&c, false, true, 24);`);
  } else {
    lines.push(`    sm_config_set_out_pins(&c, pin_base, ${outPinWidth});`);
    lines.push(`    sm_config_set_set_pins(&c, pin_base, 1);`);
    if (usesJmpPin) {
      lines.push(`    sm_config_set_jmp_pin(&c, pin_base);`);
    }
  }
  if (config.fifoJoin === 'TX') {
    lines.push(`    sm_config_set_fifo_join(&c, PIO_FIFO_JOIN_TX);`);
  } else if (config.fifoJoin === 'RX') {
    lines.push(`    sm_config_set_fifo_join(&c, PIO_FIFO_JOIN_RX);`);
  }
  lines.push(`    sm_config_set_clkdiv(&c, clkdiv);`);
  lines.push(`    pio_sm_init(pio, sm, offset, &c);`);
  lines.push(`    pio_sm_set_enabled(pio, sm, true);`);
  lines.push(`}`);
  lines.push(`%}`);
  return lines.join('\n');
}

function getPinNumber(node: SchematicNode): number | null {
  if (typeof node.data.properties.gpio === 'number' && Number.isInteger(node.data.properties.gpio)) {
    return node.data.properties.gpio;
  }
  const match = (node.data.properties.pin || node.data.instanceName || '').match(/GP(\d{1,2})/i);
  if (match) {
    const parsed = parseInt(match[1], 10);
    if (parsed >= 0 && parsed <= 29) return parsed;
  }
  return null;
}

export function generateProjectFiles(graph: ProjectGraph): GeneratedFiles {
  const safeSlug = sanitizeIdent(graph.slug || 'pico2_project').toLowerCase();
  const pioFiles: Array<{ filename: string; content: string; nodeId: string }> = [];
  const usedPioFilenames = new Map<string, number>();

  const pinNodes = graph.nodes.filter((n) => n.data.shape === 'pin');
  const pioNodes = graph.nodes.filter((n) => n.data.pioProgram);
  const adcNodes = graph.nodes.filter((n) => n.data.symbolKind === 'adc' || n.data.catalogId.includes('adc'));
  const pwmNodes = graph.nodes.filter((n) => n.data.symbolKind === 'pwm' || n.data.catalogId.includes('pwm'));
  const dmaNodes = graph.nodes.filter((n) => n.data.symbolKind === 'dma' || n.data.catalogId.includes('dma'));
  const hstxNodes = graph.nodes.filter((n) => n.data.symbolKind === 'hstx' || n.data.catalogId.includes('hstx'));
  const usbNodes = graph.nodes.filter((n) => n.data.symbolKind === 'usb' || n.data.catalogId.includes('usb'));
  const I2C_DEVICE_CATALOGS = new Set(['ssd1306_oled', 'mpu6050_imu', 'bme280_env']);
  const uartNodes = graph.nodes.filter(
    (n) =>
      !n.data.pioProgram &&
      (n.data.symbolKind === 'uart' || n.data.catalogId === 'hw_uart' || n.data.catalogId === 'hw_uart_spi_i2c'),
  );
  const spiNodes = graph.nodes.filter((n) => !n.data.pioProgram && (n.data.symbolKind === 'spi' || n.data.catalogId === 'hw_spi'));
  const i2cNodes = graph.nodes.filter(
    (n) =>
      !n.data.pioProgram &&
      (n.data.catalogId === 'hw_i2c' || (n.data.symbolKind === 'i2c' && !I2C_DEVICE_CATALOGS.has(n.data.catalogId))),
  );
  const ssd1306Nodes = graph.nodes.filter((n) => n.data.catalogId === 'ssd1306_oled');
  const mpu6050Nodes = graph.nodes.filter((n) => n.data.catalogId === 'mpu6050_imu');
  const bme280Nodes = graph.nodes.filter((n) => n.data.catalogId === 'bme280_env');
  const hasI2cDevices = ssd1306Nodes.length > 0 || mpu6050Nodes.length > 0 || bme280Nodes.length > 0;
  const wdtNodes = graph.nodes.filter((n) => n.data.catalogId.includes('watchdog'));
  const isrNodes = graph.nodes.filter((n) => n.data.shape === 'isr');

  const enableUsbStdio = graph.enableUsbStdio !== undefined ? graph.enableUsbStdio : true;
  const enableUartStdio = graph.enableUartStdio !== undefined ? graph.enableUartStdio : uartNodes.length > 0 && !enableUsbStdio;

  const usedGpio = new Set<number>();
  const pinDefines: string[] = [];

  for (const pn of pinNodes) {
    const gp = getPinNumber(pn);
    if (gp !== null && !usedGpio.has(gp)) {
      usedGpio.add(gp);
      const macro = `PIN_${sanitizeIdent(pn.data.instanceName).toUpperCase()}`;
      pinDefines.push(`#define ${macro.padEnd(32)} ${gp}u  // GP${gp}`);
    }
  }

  // Deduplicate .pio filenames safely if user placed two blocks with same name
  const pioMeta: Array<{ node: SchematicNode; progName: string; filename: string }> = [];
  for (const node of pioNodes) {
    const prog = node.data.pioProgram!;
    const baseName = sanitizeIdent(prog.programName || node.data.instanceName).toLowerCase();
    const seen = usedPioFilenames.get(baseName) || 0;
    usedPioFilenames.set(baseName, seen + 1);
    const uniqueName = seen === 0 ? baseName : `${baseName}_${seen + 1}`;
    const filename = `${uniqueName}.pio`;
    const normalizedProg = seen === 0 ? prog : { ...prog, programName: uniqueName };
    pioFiles.push({
      filename,
      content: compilePioProgramText(normalizedProg),
      nodeId: node.id,
    });
    pioMeta.push({ node, progName: uniqueName, filename });
  }

  const linkLibs = ['pico_stdlib', 'hardware_clocks', 'hardware_gpio'];
  if (pioFiles.length > 0) linkLibs.push('hardware_pio');
  if (adcNodes.length > 0) linkLibs.push('hardware_adc');
  if (pwmNodes.length > 0) linkLibs.push('hardware_pwm');
  if (dmaNodes.length > 0) linkLibs.push('hardware_dma');
  if (isrNodes.length > 0) linkLibs.push('hardware_irq');
  if (uartNodes.length > 0) linkLibs.push('hardware_uart');
  if (spiNodes.length > 0) linkLibs.push('hardware_spi');
  if (i2cNodes.length > 0 || hasI2cDevices) linkLibs.push('hardware_i2c');
  if (wdtNodes.length > 0) linkLibs.push('hardware_watchdog');
  if (hstxNodes.length > 0) linkLibs.push('hardware_structs');

  const cmakeLines = [
    `# Generated by RP2350 Creator Studio`,
    `# Project: ${sanitizeComment(graph.name)}`,
    `cmake_minimum_required(VERSION 3.20)`,
    ``,
    `set(CMAKE_C_STANDARD 11)`,
    `set(CMAKE_CXX_STANDARD 17)`,
    `set(PICO_BOARD pico2 CACHE STRING "Target board")`,
    `set(PICO_PLATFORM ${graph.architecture} CACHE STRING "RP2350 core architecture")`,
    ``,
    `# Locate Pico SDK 2.x directly via PICO_SDK_PATH`,
    `if(DEFINED ENV{PICO_SDK_PATH} AND (NOT PICO_SDK_PATH))`,
    `    set(PICO_SDK_PATH $ENV{PICO_SDK_PATH})`,
    `endif()`,
    `if(NOT PICO_SDK_PATH)`,
    `    message(FATAL_ERROR "PICO_SDK_PATH is not set. Point it to your Pico SDK 2.x checkout.")`,
    `endif()`,
    `include("\${PICO_SDK_PATH}/external/pico_sdk_import.cmake")`,
    ``,
    `project(${safeSlug} C CXX ASM)`,
    `pico_sdk_init()`,
    ``,
    `add_executable(${safeSlug}`,
    `    src/main.c`,
    `    src/generated/peripherals.c`,
    `)`,
    ``,
    `target_include_directories(${safeSlug} PRIVATE`,
    `    \${CMAKE_CURRENT_LIST_DIR}/src`,
    `    \${CMAKE_CURRENT_LIST_DIR}/src/generated`,
    `)`,
    ``,
  ];

  for (const pf of pioFiles) {
    cmakeLines.push(`pico_generate_pio_header(${safeSlug} \${CMAKE_CURRENT_LIST_DIR}/pio/${pf.filename})`);
  }
  if (pioFiles.length > 0) cmakeLines.push('');

  cmakeLines.push(`target_link_libraries(${safeSlug} PRIVATE`);
  for (const lib of linkLibs) {
    cmakeLines.push(`    ${lib}`);
  }
  cmakeLines.push(`)`);
  cmakeLines.push('');
  cmakeLines.push(`# USB CDC enabled=${enableUsbStdio || usbNodes.length > 0}, UART stdio=${enableUartStdio}`);
  cmakeLines.push(`pico_enable_stdio_usb(${safeSlug} ${enableUsbStdio || usbNodes.length > 0 ? '1' : '0'})`);
  cmakeLines.push(`pico_enable_stdio_uart(${safeSlug} ${enableUartStdio ? '1' : '0'})`);
  cmakeLines.push(`pico_add_extra_outputs(${safeSlug})`);

  const headerLines = [
    `/**`,
    ` * @file schematic_init.h`,
    ` * @brief Auto-generated RP2350A hardware map for ${sanitizeComment(graph.name)}`,
    ` */`,
    `#ifndef SCHEMATIC_INIT_H`,
    `#define SCHEMATIC_INIT_H`,
    ``,
    `#include <stdint.h>`,
    `#include <stdbool.h>`,
    `#include "pico/stdlib.h"`,
    ``,
    `#define RP2350_SYS_CLOCK_MHZ         ${graph.sysClockMhz}u`,
    `#define RP2350_SYS_CLOCK_HZ          (${graph.sysClockMhz}000000u)`,
    `#define RP2350_TARGET_ARCH           "${graph.architecture}"`,
    ``,
    `// --- Schematic GPIO Pin Assignments ---`,
    ...(pinDefines.length > 0 ? pinDefines : ['// No physical pin terminals placed']),
    ``,
    `// --- Runtime Handles ---`,
    `extern int g_dma_channels[${Math.max(1, dmaNodes.length)}];`,
    ``,
    `// --- Peripheral Initialization API ---`,
    `void schematic_init_clocks(void);`,
    `void schematic_init_gpio(void);`,
    `void schematic_init_peripherals(void);`,
    `void schematic_emit_telemetry(uint32_t tick, uint16_t adc_raw);`,
    ``,
    `#endif // SCHEMATIC_INIT_H`,
  ];

  const periphLines = [
    `/**`,
    ` * @file peripherals.c`,
    ` * @brief Auto-generated Pico SDK 2.x peripheral initialization for ${sanitizeComment(graph.name)}`,
    ` */`,
    `#include <stdio.h>`,
    `#include "schematic_init.h"`,
    `#include "hardware/clocks.h"`,
    `#include "hardware/gpio.h"`,
  ];
  if (pioFiles.length > 0) {
    periphLines.push(`#include "hardware/pio.h"`);
    for (const pf of pioFiles) {
      periphLines.push(`#include "${pf.filename}.h"`);
    }
  }
  if (adcNodes.length > 0) periphLines.push(`#include "hardware/adc.h"`);
  if (pwmNodes.length > 0) periphLines.push(`#include "hardware/pwm.h"`);
  if (dmaNodes.length > 0) periphLines.push(`#include "hardware/dma.h"`);
  if (uartNodes.length > 0) periphLines.push(`#include "hardware/uart.h"`);
  if (spiNodes.length > 0) periphLines.push(`#include "hardware/spi.h"`);
  if (i2cNodes.length > 0 || hasI2cDevices) periphLines.push(`#include "hardware/i2c.h"`);
  if (wdtNodes.length > 0) periphLines.push(`#include "hardware/watchdog.h"`);
  if (isrNodes.length > 0) periphLines.push(`#include "hardware/irq.h"`);
  periphLines.push('');
  periphLines.push(`int g_dma_channels[${Math.max(1, dmaNodes.length)}] = { -1 };`);
  periphLines.push('');

  for (const isr of isrNodes) {
    const fn = sanitizeIdent(isr.data.instanceName).toLowerCase();
    const prio = isr.data.properties.interruptPriority ?? 1;
    const edge = isr.data.properties.edgeTrigger || 'RISE';
    periphLines.push(`// Priority=${prio}, Trigger=${edge}`);
    periphLines.push(`static volatile uint32_t g_isr_${fn}_hits = 0u;`);
    periphLines.push(`void __not_in_flash_func(isr_${fn}_handler)(void) {`);
    periphLines.push(`    g_isr_${fn}_hits++;`);
    periphLines.push(`}`);
    periphLines.push('');
  }

  periphLines.push(`void schematic_init_clocks(void) {`);
  periphLines.push(`    set_sys_clock_khz(RP2350_SYS_CLOCK_MHZ * 1000u, true);`);
  periphLines.push(`}`);
  periphLines.push('');

  periphLines.push(`void schematic_init_gpio(void) {`);
  const configuredGp = new Set<number>();
  for (const pn of pinNodes) {
    const gp = getPinNumber(pn);
    if (gp === null || configuredGp.has(gp)) continue;
    configuredGp.add(gp);
    const isOut = pn.data.properties.direction === 'OUT';
    const pull = pn.data.properties.pullMode || 'NONE';
    const drive = pn.data.properties.driveStrength;
    const slew = pn.data.properties.slewRate;
    periphLines.push(`    gpio_init(${gp}u); // ${pn.data.instanceName}`);
    periphLines.push(`    gpio_set_dir(${gp}u, ${isOut ? 'GPIO_OUT' : 'GPIO_IN'});`);
    if (pull === 'PULL_UP') periphLines.push(`    gpio_pull_up(${gp}u);`);
    else if (pull === 'PULL_DOWN') periphLines.push(`    gpio_pull_down(${gp}u);`);
    if (drive) {
      periphLines.push(`    gpio_set_drive_strength(${gp}u, GPIO_DRIVE_STRENGTH_${drive.toUpperCase()});`);
    }
    if (slew) {
      periphLines.push(`    gpio_set_slew_rate(${gp}u, GPIO_SLEW_RATE_${slew.toUpperCase()});`);
    }
  }
  periphLines.push(`}`);
  periphLines.push('');

  periphLines.push(`void schematic_init_peripherals(void) {`);

  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
  const resolvePioPin = (pioNode: (typeof pioMeta)[number]['node']): number => {
    const outEdge = graph.edges.find((e) => {
      if (e.source !== pioNode.id) return false;
      const tgt = nodeById.get(e.target);
      return Boolean(tgt && tgt.data.shape === 'pin');
    });
    if (outEdge) {
      const gp = getPinNumber(nodeById.get(outEdge.target)!);
      if (gp !== null) return gp;
    }
    const inEdge = graph.edges.find((e) => {
      if (e.target !== pioNode.id) return false;
      const src = nodeById.get(e.source);
      return Boolean(src && src.data.shape === 'pin');
    });
    if (inEdge) {
      const gp = getPinNumber(nodeById.get(inEdge.source)!);
      if (gp !== null) return gp;
    }
    return pioNode.data.properties.gpio ?? 16;
  };

  if (pioMeta.length > 0) {
    periphLines.push(`    // PIO State Machines`);
    for (const pm of pioMeta) {
      const cfg = pm.node.data.pioProgram!;
      const pioInst = cfg.pioBlock.toLowerCase();
      const smIdx = cfg.stateMachine.replace('SM', '');
      const pin = resolvePioPin(pm.node);
      const clkDiv = Math.max(1.0, Number(cfg.clockDiv || 1));
      periphLines.push(`    { // ${pm.node.data.instanceName}`);
      periphLines.push(`        uint offset = pio_add_program(${pioInst}, &${pm.progName}_program);`);
      periphLines.push(`        ${pm.progName}_program_init(${pioInst}, ${smIdx}u, offset, ${pin}u, ${clkDiv.toFixed(2)}f);`);
      periphLines.push(`    }`);
    }
  }

  const ANALOG_GLUE_CATALOGS = new Set(['opamp', 'amux', 'resistor', 'thermistor', 'comparator']);
  const resolveAdcPin = (adc: (typeof adcNodes)[number]): { gp: number; ch: number } => {
    const visited = new Set<string>([adc.id]);
    const queue: string[] = [adc.id];
    while (queue.length > 0) {
      const curId = queue.shift()!;
      for (const e of graph.edges) {
        if (e.target !== curId) continue;
        const src = nodeById.get(e.source);
        if (!src || visited.has(src.id)) continue;
        visited.add(src.id);
        if (src.data.shape === 'pin') {
          const termGp = getPinNumber(src);
          if (termGp !== null && termGp >= 26 && termGp <= 28) {
            return { gp: termGp, ch: termGp - 26 };
          }
        } else if (ANALOG_GLUE_CATALOGS.has(src.data.catalogId)) {
          queue.push(src.id);
        }
      }
    }
    const rawGp = adc.data.properties.gpio ?? 26;
    const gp = rawGp >= 26 && rawGp <= 28 ? rawGp : 26;
    const ch =
      adc.data.properties.adcChannel === 4
        ? 4
        : gp - 26;
    return { gp, ch };
  };

  if (adcNodes.length > 0) {
    periphLines.push(`    // 12-bit SAR ADC (initialized once)`);
    periphLines.push(`    adc_init();`);
    const adcPinsInit = new Set<number>();
    for (const adc of adcNodes) {
      const { gp } = resolveAdcPin(adc);
      if (!adcPinsInit.has(gp)) {
        adcPinsInit.add(gp);
        periphLines.push(`    adc_gpio_init(${gp}u); // ${adc.data.instanceName}`);
      }
    }
    const { ch: firstAdcCh } = resolveAdcPin(adcNodes[0]);
    periphLines.push(`    adc_select_input(${firstAdcCh}u);`);
  }
  const resolvePwmOutPin = (pwm: (typeof pwmNodes)[number]): { gp: number; fromTerminal: boolean; pinName: string | null } => {
    const outEdge = graph.edges.find((e) => {
      if (e.source !== pwm.id) return false;
      const tgt = nodeById.get(e.target);
      return Boolean(tgt && tgt.data.shape === 'pin' && tgt.data.properties.direction !== 'IN');
    });
    if (outEdge) {
      const tgt = nodeById.get(outEdge.target)!;
      const gp = getPinNumber(tgt);
      if (gp !== null) {
        return { gp, fromTerminal: true, pinName: tgt.data.instanceName };
      }
    }
    return { gp: pwm.data.properties.gpio ?? 15, fromTerminal: false, pinName: null };
  };
  const resolvePwmDuty = (pwm: (typeof pwmNodes)[number]): { duty: number; sourceName: string | null } => {
    const dutyEdge = graph.edges.find((e) => {
      if (e.target !== pwm.id) return false;
      const src = nodeById.get(e.source);
      return Boolean(src && src.data.catalogId === 'control_reg' && (e.targetHandle === 'duty' || e.data?.signal !== 'clock'));
    });
    if (dutyEdge) {
      const src = nodeById.get(dutyEdge.source)!;
      if (src.data.properties.dutyCycle !== undefined) {
        return {
          duty: Math.min(100, Math.max(0, src.data.properties.dutyCycle)),
          sourceName: src.data.instanceName,
        };
      }
    }
    return { duty: Math.min(100, Math.max(0, pwm.data.properties.dutyCycle ?? 50)), sourceName: null };
  };

  if (pwmNodes.length > 0) {
    periphLines.push(`    // PWM Slices`);
    const sysHz = graph.sysClockMhz * 1_000_000;
    const parseFreqHz = (label?: string): number | null => {
      if (!label) return null;
      const m = label.match(/([\d.]+)\s*(hz|khz|mhz)/i);
      if (!m) return null;
      const n = Number(m[1]);
      if (!Number.isFinite(n) || n <= 0) return null;
      const unit = m[2].toLowerCase();
      return unit === 'mhz' ? n * 1_000_000 : unit === 'khz' ? n * 1_000 : n;
    };
    for (const pwm of pwmNodes) {
      const outPin = resolvePwmOutPin(pwm);
      const dutyInfo = resolvePwmDuty(pwm);
      const gp = outPin.gp;
      const duty = dutyInfo.duty;
      const wrap = Math.min(65535, Math.max(10, Math.round(pwm.data.properties.pwmWrap ?? 1000)));
      const level = Math.round((duty / 100) * wrap);
      const targetHz = parseFreqHz(pwm.data.properties.frequencyLabel);
      const clkDiv = targetHz
        ? Math.min(255.9375, Math.max(1.0, sysHz / (targetHz * (wrap + 1))))
        : null;
      const chanExpr = outPin.fromTerminal
        ? `pwm_gpio_to_channel(${gp}u)`
        : pwm.data.properties.pwmChannel === 'A'
          ? 'PWM_CHAN_A'
          : pwm.data.properties.pwmChannel === 'B'
            ? 'PWM_CHAN_B'
            : `pwm_gpio_to_channel(${gp}u)`;
      const commentParts = [
        pwm.data.properties.frequencyLabel || '',
        `duty ${duty}%${dutyInfo.sourceName ? ` from ${dutyInfo.sourceName}` : ''}`,
        outPin.pinName ? `-> ${outPin.pinName}` : `-> GP${gp}`,
      ].filter(Boolean);
      periphLines.push(`    { // ${pwm.data.instanceName} (${commentParts.join(', ')})`);
      periphLines.push(`        gpio_set_function(${gp}u, GPIO_FUNC_PWM);`);
      periphLines.push(`        uint slice = pwm_gpio_to_slice_num(${gp}u);`);
      if (clkDiv !== null) {
        periphLines.push(`        pwm_set_clkdiv(slice, ${clkDiv.toFixed(4)}f);`);
      }
      periphLines.push(`        pwm_set_wrap(slice, ${wrap}u);`);
      periphLines.push(`        pwm_set_chan_level(slice, ${chanExpr}, ${level}u);`);
      periphLines.push(`        pwm_set_enabled(slice, true);`);
      periphLines.push(`    }`);
    }
  }

  if (hstxNodes.length > 0) {
    periphLines.push(`    // HSTX TMDS lanes (RP2350 GP12..GP15)`);
    periphLines.push(`    for (uint pin = 12u; pin <= 15u; ++pin) {`);
    periphLines.push(`        gpio_set_function(pin, GPIO_FUNC_HSTX);`);
    periphLines.push(`    }`);
  }

  const resolveUartPins = (u: (typeof uartNodes)[number]): { txPin: number; rxPin: number } => {
    const isUart1 = (u.data.properties.protocol || '').toUpperCase().startsWith('UART1');
    const txEdge = graph.edges.find((e) => {
      if (e.source !== u.id) return false;
      const tgt = nodeById.get(e.target);
      return Boolean(tgt && tgt.data.shape === 'pin' && (e.sourceHandle === 'tx' || tgt.data.properties.direction !== 'IN'));
    });
    const rxEdge = graph.edges.find((e) => {
      if (e.target !== u.id) return false;
      const src = nodeById.get(e.source);
      return Boolean(src && src.data.shape === 'pin' && (e.targetHandle === 'rx' || src.data.properties.direction === 'IN'));
    });
    const txGp = txEdge ? getPinNumber(nodeById.get(txEdge.target)!) : null;
    const rxGp = rxEdge ? getPinNumber(nodeById.get(rxEdge.source)!) : null;
    return {
      txPin: txGp ?? u.data.properties.uartTxPin ?? (isUart1 ? 4 : 0),
      rxPin: rxGp ?? u.data.properties.uartRxPin ?? (isUart1 ? 5 : 1),
    };
  };

  if (uartNodes.length > 0) {
    for (const u of uartNodes) {
      const isUart1 = (u.data.properties.protocol || '').toUpperCase().startsWith('UART1');
      const inst = isUart1 ? 'uart1' : 'uart0';
      const baud = Math.max(1200, Math.round(u.data.properties.uartBaudRate ?? 115200));
      const { txPin, rxPin } = resolveUartPins(u);
      periphLines.push(`    // Hardware ${inst.toUpperCase()} (${baud} baud)`);
      periphLines.push(`    uart_init(${inst}, ${baud}u);`);
      periphLines.push(`    gpio_set_function(${txPin}u, GPIO_FUNC_UART);`);
      periphLines.push(`    gpio_set_function(${rxPin}u, GPIO_FUNC_UART);`);
    }
  }

  const findTerminalGp = (nodeId: string, handleId: string, dir: 'source' | 'target'): number | null => {
    const edge = graph.edges.find((e) =>
      dir === 'source' ? e.source === nodeId && e.sourceHandle === handleId : e.target === nodeId && e.targetHandle === handleId,
    );
    if (!edge) return null;
    const other = nodeById.get(dir === 'source' ? edge.target : edge.source);
    return other && other.data.shape === 'pin' ? getPinNumber(other) : null;
  };

  const resolveSpiPins = (s: (typeof spiNodes)[number]) => {
    const isSpi1 = (s.data.properties.protocol || '').toUpperCase().startsWith('SPI1');
    return {
      sckPin: findTerminalGp(s.id, 'sck', 'source') ?? (isSpi1 ? 10 : 18),
      mosiPin: findTerminalGp(s.id, 'mosi', 'source') ?? (isSpi1 ? 11 : 19),
      misoPin: findTerminalGp(s.id, 'miso', 'target') ?? (isSpi1 ? 8 : 16),
      csPin: findTerminalGp(s.id, 'cs', 'source') ?? (isSpi1 ? 9 : 17),
    };
  };

  if (spiNodes.length > 0) {
    for (const s of spiNodes) {
      const proto = (s.data.properties.protocol || 'SPI0 Mode 0').toUpperCase();
      const isSpi1 = proto.startsWith('SPI1');
      const inst = isSpi1 ? 'spi1' : 'spi0';
      const baud = Math.max(10_000, Math.round(s.data.properties.spiBaudRate ?? 10_000_000));
      const modeMatch = proto.match(/MODE\s*([0-3])/);
      const mode = modeMatch ? Number(modeMatch[1]) : 0;
      const cpol = mode >= 2 ? 'SPI_CPOL_1' : 'SPI_CPOL_0';
      const cpha = mode % 2 === 1 ? 'SPI_CPHA_1' : 'SPI_CPHA_0';
      const { sckPin, mosiPin, misoPin, csPin } = resolveSpiPins(s);
      periphLines.push(`    // Hardware ${inst.toUpperCase()} (${baud} Hz, Mode ${mode})`);
      periphLines.push(`    spi_init(${inst}, ${baud}u);`);
      periphLines.push(`    spi_set_format(${inst}, 8u, ${cpol}, ${cpha}, SPI_MSB_FIRST);`);
      periphLines.push(`    gpio_set_function(${sckPin}u, GPIO_FUNC_SPI);`);
      periphLines.push(`    gpio_set_function(${mosiPin}u, GPIO_FUNC_SPI);`);
      periphLines.push(`    gpio_set_function(${misoPin}u, GPIO_FUNC_SPI);`);
      periphLines.push(`    gpio_init(${csPin}u);`);
      periphLines.push(`    gpio_set_dir(${csPin}u, GPIO_OUT);`);
      periphLines.push(`    gpio_put(${csPin}u, 1);`);
    }
  }

  const resolveI2cPins = (ic: (typeof i2cNodes)[number]) => {
    const isI2c1 = (ic.data.properties.protocol || '').toUpperCase().startsWith('I2C1');
    return {
      sdaPin: findTerminalGp(ic.id, 'sda', 'source') ?? (isI2c1 ? 6 : 4),
      sclPin: findTerminalGp(ic.id, 'scl', 'source') ?? (isI2c1 ? 7 : 5),
    };
  };

  if (i2cNodes.length > 0) {
    for (const ic of i2cNodes) {
      const isI2c1 = (ic.data.properties.protocol || '').toUpperCase().startsWith('I2C1');
      const inst = isI2c1 ? 'i2c1' : 'i2c0';
      const freq = Math.max(10_000, Math.round(ic.data.properties.i2cFreqHz ?? 400_000));
      const { sdaPin, sclPin } = resolveI2cPins(ic);
      periphLines.push(`    // Hardware ${inst.toUpperCase()} (${freq} Hz)`);
      periphLines.push(`    i2c_init(${inst}, ${freq}u);`);
      periphLines.push(`    gpio_set_function(${sdaPin}u, GPIO_FUNC_I2C);`);
      periphLines.push(`    gpio_set_function(${sclPin}u, GPIO_FUNC_I2C);`);
      periphLines.push(`    gpio_pull_up(${sdaPin}u);`);
      periphLines.push(`    gpio_pull_up(${sclPin}u);`);
    }
  }

  const resolveI2cDeviceBus = (devNode: SchematicNode): string => {
    const visited = new Set<string>([devNode.id]);
    const queue: string[] = [devNode.id];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const e of graph.edges) {
        if (e.target !== cur) continue;
        const src = nodeById.get(e.source);
        if (!src || visited.has(src.id)) continue;
        visited.add(src.id);
        if (i2cNodes.some((ic) => ic.id === src.id)) {
          return (src.data.properties.protocol || '').toUpperCase().startsWith('I2C1') ? 'i2c1' : 'i2c0';
        }
        queue.push(src.id);
      }
    }
    if (i2cNodes.length > 0) {
      return (i2cNodes[0].data.properties.protocol || '').toUpperCase().startsWith('I2C1') ? 'i2c1' : 'i2c0';
    }
    return 'i2c0';
  };

  if (hasI2cDevices && i2cNodes.length === 0) {
    periphLines.push(`    // Default I2C0 bus for wired I2C device(s) (no explicit hw_i2c block placed)`);
    periphLines.push(`    i2c_init(i2c0, 400000u);`);
    periphLines.push(`    gpio_set_function(4u, GPIO_FUNC_I2C);`);
    periphLines.push(`    gpio_set_function(5u, GPIO_FUNC_I2C);`);
    periphLines.push(`    gpio_pull_up(4u);`);
    periphLines.push(`    gpio_pull_up(5u);`);
  }

  for (const oled of ssd1306Nodes) {
    const bus = resolveI2cDeviceBus(oled);
    periphLines.push(`    { // ${oled.data.instanceName} — SSD1306 128x64 OLED (I2C 0x3C on ${bus})`);
    periphLines.push(`        static const uint8_t oled_init_cmds[] = {`);
    periphLines.push(`            0x00, 0xAE, 0xD5, 0x80, 0xA8, 0x3F, 0x8D, 0x14, 0xAF`);
    periphLines.push(`        };`);
    periphLines.push(`        i2c_write_blocking(${bus}, 0x3Cu, oled_init_cmds, sizeof(oled_init_cmds), false);`);
    periphLines.push(`    }`);
  }

  for (const imu of mpu6050Nodes) {
    const bus = resolveI2cDeviceBus(imu);
    periphLines.push(`    { // ${imu.data.instanceName} — MPU-6050 6-Axis IMU (I2C 0x68 on ${bus})`);
    periphLines.push(`        const uint8_t wake_cmd[2] = { 0x6Bu, 0x00u }; // PWR_MGMT_1 = 0 (wake)`);
    periphLines.push(`        i2c_write_blocking(${bus}, 0x68u, wake_cmd, 2u, false);`);
    periphLines.push(`        const uint8_t who_reg = 0x75u; // WHO_AM_I`);
    periphLines.push(`        uint8_t who_val = 0u;`);
    periphLines.push(`        i2c_write_blocking(${bus}, 0x68u, &who_reg, 1u, true);`);
    periphLines.push(`        i2c_read_blocking(${bus}, 0x68u, &who_val, 1u, false);`);
    periphLines.push(`        printf("[MPU6050] WHO_AM_I = 0x%02X\\n", who_val);`);
    periphLines.push(`    }`);
  }

  for (const bme of bme280Nodes) {
    const bus = resolveI2cDeviceBus(bme);
    periphLines.push(`    { // ${bme.data.instanceName} — BME280 Env Sensor (I2C 0x76 on ${bus})`);
    periphLines.push(`        const uint8_t id_reg = 0xD0u; // CHIP_ID (expected 0x60)`);
    periphLines.push(`        uint8_t chip_id = 0u;`);
    periphLines.push(`        i2c_write_blocking(${bus}, 0x76u, &id_reg, 1u, true);`);
    periphLines.push(`        i2c_read_blocking(${bus}, 0x76u, &chip_id, 1u, false);`);
    periphLines.push(`        printf("[BME280] CHIP_ID = 0x%02X\\n", chip_id);`);
    periphLines.push(`    }`);
  }

  if (dmaNodes.length > 0) {
    periphLines.push(`    // Claim DMA channels with configured transfer width`);
    dmaNodes.forEach((d, idx) => {
      const txSize = d.data.properties.transferSize || 'DMA_SIZE_32';
      periphLines.push(`    { // ${d.data.instanceName}`);
      periphLines.push(`        int ch = dma_claim_unused_channel(true);`);
      periphLines.push(`        dma_channel_config cfg = dma_channel_get_default_config(ch);`);
      periphLines.push(`        channel_config_set_transfer_data_size(&cfg, ${txSize});`);
      periphLines.push(`        g_dma_channels[${idx}] = ch;`);
      periphLines.push(`    }`);
    });
  }

  if (wdtNodes.length > 0) {
    const timeoutMs = Math.min(8388, Math.max(100, Math.round(wdtNodes[0].data.properties.watchdogTimeoutMs ?? 1000)));
    periphLines.push(`    // Hardware Watchdog Supervisor`);
    periphLines.push(`    watchdog_enable(${timeoutMs}u, true);`);
  }

  periphLines.push(`}`);
  periphLines.push('');

  // Schematic-truthful serial telemetry (Arduino Serial Plotter key:value format)
  // Emits ONLY real analog ADC and digital GPIO channels actually wired on the schematic.
  const sanitizeTelLabel = (raw: string): string =>
    raw
      .replace(/\[\s*GP\d+\s*\]/gi, '')
      .trim()
      .replace(/[^A-Za-z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'CH';

  const telEntries: Array<{ key: string; expr: string; adcCh?: number }> = [];
  const claimedAnalogGp = new Set<number>();
  const usedTelKeys = new Set<string>();
  const uniqueTelKey = (base: string): string => {
    let k = base;
    let n = 2;
    while (usedTelKeys.has(k)) {
      k = `${base}_${n++}`;
    }
    usedTelKeys.add(k);
    return k;
  };

  for (const adc of adcNodes) {
    const { gp, ch } = resolveAdcPin(adc);
    claimedAnalogGp.add(gp);
    const label = sanitizeTelLabel(adc.data.instanceName || 'ADC');
    const key = uniqueTelKey(ch === 4 ? `${label}[TEMP]` : `${label}[GP${gp}]`);
    telEntries.push({
      key,
      expr: adcNodes.length > 1 ? `adc_ch_${telEntries.length}` : `(unsigned)adc_raw`,
      adcCh: adcNodes.length > 1 ? ch : undefined,
    });
  }

  for (const pn of pinNodes) {
    if (telEntries.length >= 8) break;
    const gp = getPinNumber(pn);
    if (gp === null || claimedAnalogGp.has(gp)) continue;
    const isAnalogPin =
      pn.data.inputs.some((p) => p.signal === 'analog') ||
      pn.data.outputs.some((p) => p.signal === 'analog');
    if (isAnalogPin) continue;
    const label = sanitizeTelLabel(pn.data.instanceName || `GP${gp}`);
    const key = uniqueTelKey(`${label}[GP${gp}]`);
    telEntries.push({ key, expr: `(unsigned)gpio_get(${gp}u)` });
  }

  periphLines.push(`void schematic_emit_telemetry(uint32_t tick, uint16_t adc_raw) {`);
  periphLines.push(`    (void)tick;`);
  if (telEntries.length === 0) {
    periphLines.push(`    (void)adc_raw;`);
    periphLines.push(`    // No ADC or digital GPIO Pin Terminals on schematic — nothing to stream.`);
  } else {
    if (adcNodes.length > 1) {
      periphLines.push(`    (void)adc_raw;`);
      telEntries.forEach((entry, idx) => {
        if (entry.adcCh !== undefined) {
          periphLines.push(`    adc_select_input(${entry.adcCh}u);`);
          periphLines.push(`    unsigned adc_ch_${idx} = (unsigned)adc_read();`);
        }
      });
    } else if (adcNodes.length === 0) {
      periphLines.push(`    (void)adc_raw;`);
    }
    const fmt = telEntries.map((e) => `${e.key}:%u`).join(',');
    const args = telEntries.map((e) => e.expr).join(', ');
    periphLines.push(`    printf("${fmt}\\n", ${args});`);
  }
  periphLines.push(`}`);

  // Determine GPIO pins already claimed by dedicated hardware peripherals so we never fight them with gpio_put()
  const peripheralGp = new Set<number>();
  for (const pwm of pwmNodes) peripheralGp.add(resolvePwmOutPin(pwm).gp);
  for (const u of uartNodes) {
    const { txPin, rxPin } = resolveUartPins(u);
    peripheralGp.add(txPin);
    peripheralGp.add(rxPin);
  }
  for (const s of spiNodes) {
    const { sckPin, mosiPin, misoPin, csPin } = resolveSpiPins(s);
    peripheralGp.add(sckPin);
    peripheralGp.add(mosiPin);
    peripheralGp.add(misoPin);
    peripheralGp.add(csPin);
  }
  for (const ic of i2cNodes) {
    const { sdaPin, sclPin } = resolveI2cPins(ic);
    peripheralGp.add(sdaPin);
    peripheralGp.add(sclPin);
  }
  for (const pm of pioMeta) peripheralGp.add(resolvePioPin(pm.node));
  if (hstxNodes.length > 0) {
    for (let p = 12; p <= 15; p++) peripheralGp.add(p);
  }

  interface CtrlOutSpec {
    gp: number;
    name: string;
    ctrlName: string;
    mode: 'TOGGLE' | 'STATIC_HIGH' | 'STATIC_LOW' | 'PULSE';
    intervalMs: number;
    pulseMs: number;
    activeHigh: boolean;
  }

  interface DffLatchSpec {
    outGp: number;
    inGp: number;
    pullUp: boolean;
    triggerEdge: 'RISING' | 'FALLING';
    dffName: string;
    inName: string;
    outName: string;
  }

  const ctrlOutputs: CtrlOutSpec[] = [];
  const mirrorPins: Array<{ outGp: number; inGp: number; invert: boolean; name: string }> = [];
  const dffLatches: DffLatchSpec[] = [];
  const seenOutGp = new Set<number>();

  for (const edge of graph.edges) {
    const src = nodeById.get(edge.source);
    const tgt = nodeById.get(edge.target);
    if (!src || !tgt || tgt.data.shape !== 'pin' || tgt.data.properties.direction !== 'OUT') continue;
    const outGp = getPinNumber(tgt);
    if (outGp === null || peripheralGp.has(outGp) || seenOutGp.has(outGp)) continue;

    if (src.data.catalogId === 'control_reg') {
      seenOutGp.add(outGp);
      const sp = src.data.properties;
      const intervalMs = Math.min(60000, Math.max(10, Math.round(sp.toggleIntervalMs ?? 500)));
      const pulseMs = Math.min(intervalMs, Math.max(5, Math.round(sp.pulseWidthMs ?? 100)));
      ctrlOutputs.push({
        gp: outGp,
        name: tgt.data.instanceName,
        ctrlName: src.data.instanceName,
        mode: sp.outputMode || 'TOGGLE',
        intervalMs,
        pulseMs,
        activeHigh: sp.activeLevel !== 'LOW',
      });
    } else if (src.data.shape === 'dff') {
      const dEdge = graph.edges.find(
        (e) => e.target === src.id && (e.targetHandle === 'd' || e.data?.signal !== 'clock'),
      );
      const inNode = dEdge ? nodeById.get(dEdge.source) : undefined;
      if (inNode && inNode.data.shape === 'pin' && inNode.data.properties.direction === 'IN') {
        const inGp = getPinNumber(inNode);
        if (inGp !== null) {
          seenOutGp.add(outGp);
          dffLatches.push({
            outGp,
            inGp,
            pullUp: inNode.data.properties.pullMode === 'PULL_UP',
            triggerEdge: src.data.properties.triggerEdge === 'FALLING' ? 'FALLING' : 'RISING',
            dffName: src.data.instanceName,
            inName: inNode.data.instanceName,
            outName: tgt.data.instanceName,
          });
        }
      }
    } else if (src.data.shape === 'pin' && src.data.properties.direction === 'IN') {
      const inGp = getPinNumber(src);
      if (inGp !== null) {
        seenOutGp.add(outGp);
        mirrorPins.push({
          outGp,
          inGp,
          invert: src.data.properties.pullMode === 'PULL_UP',
          name: tgt.data.instanceName,
        });
      }
    }
  }

  interface UartDataJob {
    inst: string;
    name: string;
    kind: 'ECHO' | 'ADC' | 'CTRL' | 'MSG';
    srcName: string;
    msgText?: string;
    intervalMs?: number;
  }
  const uartDataJobs: UartDataJob[] = [];
  for (const u of uartNodes) {
    const isUart1 = (u.data.properties.protocol || '').toUpperCase().startsWith('UART1');
    const inst = isUart1 ? 'uart1' : 'uart0';
    const dataEdge = graph.edges.find((e) => e.target === u.id && e.targetHandle === 'data_in');
    if (!dataEdge) continue;
    const src = nodeById.get(dataEdge.source);
    if (!src) continue;
    if (src.id === u.id && dataEdge.sourceHandle === 'data_out') {
      uartDataJobs.push({ inst, name: u.data.instanceName, kind: 'ECHO', srcName: src.data.instanceName });
    } else if (src.data.catalogId === 'text_message' || src.data.symbolKind === 'message') {
      const msgText = src.data.properties.messageText ?? 'Hello, Pico 2!';
      const intervalMs = Math.min(60000, Math.max(50, Math.round(src.data.properties.sendIntervalMs ?? 1000)));
      uartDataJobs.push({ inst, name: u.data.instanceName, kind: 'MSG', srcName: src.data.instanceName, msgText, intervalMs });
    } else if (src.data.symbolKind === 'adc' || src.data.catalogId === 'adc_sar') {
      uartDataJobs.push({ inst, name: u.data.instanceName, kind: 'ADC', srcName: src.data.instanceName });
    } else if (src.data.catalogId === 'control_reg') {
      uartDataJobs.push({ inst, name: u.data.instanceName, kind: 'CTRL', srcName: src.data.instanceName });
    }
  }
  const hasUartEcho = uartDataJobs.some((u) => u.kind === 'ECHO');
  const hasUartAdc = uartDataJobs.some((u) => u.kind === 'ADC');
  const hasUartCtrl = uartDataJobs.some((u) => u.kind === 'CTRL');
  const hasUartMsg = uartDataJobs.some((u) => u.kind === 'MSG');
  const hasUartDataFlow = uartDataJobs.length > 0;
  const suppressUartTelemetry = hasUartDataFlow && enableUartStdio && !enableUsbStdio;

  const hasTimedCtrl = ctrlOutputs.some((c) => c.mode === 'TOGGLE' || c.mode === 'PULSE');
  const hasDff = dffLatches.length > 0;
  const hasMainTimer = hasTimedCtrl || hasDff || hasUartAdc || hasUartCtrl || hasUartMsg;
  const minInterval = ctrlOutputs
    .filter((c) => c.mode === 'TOGGLE' || c.mode === 'PULSE')
    .reduce((acc, c) => Math.min(acc, c.mode === 'PULSE' ? Math.min(c.intervalMs, c.pulseMs) : c.intervalMs), 50);
  let loopSleepMs = hasTimedCtrl ? Math.max(5, Math.min(50, Math.floor(minInterval / 2))) : 50;
  if (hasDff) {
    loopSleepMs = Math.min(loopSleepMs, 10);
  }
  if (hasUartEcho) {
    loopSleepMs = Math.min(loopSleepMs, 5);
  }

  const mainLines = [
    `/**`,
    ` * @file main.c`,
    ` * @brief Entry point for ${sanitizeComment(graph.name)} (Raspberry Pi Pico 2 / RP2350A)`,
    ` * Architecture: ${graph.architecture} | System Clock: ${graph.sysClockMhz} MHz`,
    ` */`,
    `#include <stdio.h>`,
    `#include "pico/stdlib.h"`,
    `#include "schematic_init.h"`,
  ];
  if (adcNodes.length > 0) mainLines.push(`#include "hardware/adc.h"`);
  if (wdtNodes.length > 0) mainLines.push(`#include "hardware/watchdog.h"`);
  if (hasUartDataFlow) mainLines.push(`#include "hardware/uart.h"`);
  mainLines.push(
    ``,
    `int main(void) {`,
    `    schematic_init_clocks();`,
    `    stdio_init_all();`,
    `    schematic_init_gpio();`,
    `    schematic_init_peripherals();`,
    ``,
    `    printf("[RP2350] Booted %s (%s @ %u MHz)\\n", "${escapeCString(sanitizeComment(graph.name))}", RP2350_TARGET_ARCH, RP2350_SYS_CLOCK_MHZ);`,
    ``,
  );

  // Static control_reg outputs are applied immediately on boot
  for (const co of ctrlOutputs) {
    if (co.mode === 'STATIC_HIGH' || co.mode === 'STATIC_LOW') {
      const logicalOn = co.mode === 'STATIC_HIGH';
      const phys = co.activeHigh ? logicalOn : !logicalOn;
      mainLines.push(`    gpio_put(${co.gp}u, ${phys ? 'true' : 'false'}); // ${co.ctrlName} -> ${co.name} (${co.mode}${co.activeHigh ? '' : ', active-low'})`);
    }
  }

  mainLines.push(`    uint32_t tick = 0u;`);
  ctrlOutputs.forEach((co, idx) => {
    if (co.mode === 'TOGGLE') {
      mainLines.push(`    bool ctrl_${idx}_state = false;`);
      mainLines.push(`    uint32_t ctrl_${idx}_last_ms = 0u; // ${co.ctrlName} interval: ${co.intervalMs} ms`);
    }
  });
  dffLatches.forEach((dl, idx) => {
    mainLines.push(`    bool dff_${idx}_q = false;`);
    mainLines.push(`    bool dff_${idx}_raw_prev = false;`);
    mainLines.push(`    bool dff_${idx}_debounced = false;`);
    mainLines.push(`    uint32_t dff_${idx}_edge_ms = 0u; // ${dl.dffName}: ${dl.inName} -> ${dl.outName} (${dl.triggerEdge}, ${dl.pullUp ? 'PULL_UP' : 'PULL_DOWN/HIGH'})`);
  });
  uartDataJobs.forEach((uj, idx) => {
    if (uj.kind === 'ADC' || uj.kind === 'CTRL' || uj.kind === 'MSG') {
      mainLines.push(`    uint32_t uart_tx_${idx}_last_ms = 0u; // ${uj.srcName} -> ${uj.name}.data_in`);
    }
  });
  if (hasMainTimer && !suppressUartTelemetry) {
    mainLines.push(`    uint32_t last_tel_ms = 0u;`);
  }

  mainLines.push(`    while (true) {`);
  if (wdtNodes.length > 0) {
    mainLines.push(`        watchdog_update();`);
  }
  if (hasMainTimer) {
    mainLines.push(`        uint32_t now_ms = to_ms_since_boot(get_absolute_time());`);
  }
  ctrlOutputs.forEach((co, idx) => {
    if (co.mode === 'TOGGLE') {
      mainLines.push(`        if ((now_ms - ctrl_${idx}_last_ms) >= ${co.intervalMs}u) {`);
      mainLines.push(`            ctrl_${idx}_last_ms = now_ms;`);
      mainLines.push(`            ctrl_${idx}_state = !ctrl_${idx}_state;`);
      mainLines.push(`            gpio_put(${co.gp}u, ${co.activeHigh ? `ctrl_${idx}_state` : `!ctrl_${idx}_state`}); // ${co.ctrlName} -> ${co.name} (TOGGLE ${co.intervalMs} ms)`);
      mainLines.push(`        }`);
    } else if (co.mode === 'PULSE') {
      mainLines.push(`        {`);
      mainLines.push(`            bool pulse_on = (now_ms % ${co.intervalMs}u) < ${co.pulseMs}u;`);
      mainLines.push(`            gpio_put(${co.gp}u, ${co.activeHigh ? 'pulse_on' : '!pulse_on'}); // ${co.ctrlName} -> ${co.name} (PULSE ${co.pulseMs}/${co.intervalMs} ms)`);
      mainLines.push(`        }`);
    }
  });
  dffLatches.forEach((dl, idx) => {
    const readExpr = dl.pullUp ? `!gpio_get(${dl.inGp}u)` : `gpio_get(${dl.inGp}u)`;
    const edgeCond = dl.triggerEdge === 'FALLING' ? `!dff_${idx}_debounced` : `dff_${idx}_debounced`;
    mainLines.push(
      `        {`,
      `            bool dff_${idx}_in = ${readExpr}; // ${dl.inName} (${dl.pullUp ? 'active-low PULL_UP' : 'active-high'})`,
      `            if (dff_${idx}_in != dff_${idx}_raw_prev) {`,
      `                dff_${idx}_raw_prev = dff_${idx}_in;`,
      `                dff_${idx}_edge_ms = now_ms;`,
      `            }`,
      `            if ((now_ms - dff_${idx}_edge_ms) >= 20u && dff_${idx}_in != dff_${idx}_debounced) {`,
      `                dff_${idx}_debounced = dff_${idx}_in;`,
      `                if (${edgeCond}) { // ${dl.dffName} toggle on ${dl.triggerEdge} edge`,
      `                    dff_${idx}_q = !dff_${idx}_q;`,
      `                    gpio_put(${dl.outGp}u, dff_${idx}_q); // ${dl.outName}`,
      `                }`,
      `            }`,
      `        }`,
    );
  });
  uartDataJobs.forEach((uj, idx) => {
    if (uj.kind === 'ECHO') {
      mainLines.push(
        `        while (uart_is_readable(${uj.inst})) { // ${uj.name} data_out -> data_in echo`,
        `            char ch = (char)uart_getc(${uj.inst});`,
        `            uart_putc_raw(${uj.inst}, ch);`,
        `            if (ch == '\\r') uart_putc_raw(${uj.inst}, '\\n');`,
        `        }`,
      );
    } else if (uj.kind === 'ADC') {
      mainLines.push(
        `        if ((now_ms - uart_tx_${idx}_last_ms) >= 200u) {`,
        `            uart_tx_${idx}_last_ms = now_ms;`,
        `            uint16_t raw = adc_read();`,
        `            char buf[32];`,
        `            snprintf(buf, sizeof(buf), "ADC=%u\\r\\n", (unsigned)raw);`,
        `            uart_puts(${uj.inst}, buf); // ${uj.srcName} -> ${uj.name}.data_in`,
        `        }`,
      );
    } else if (uj.kind === 'CTRL') {
      mainLines.push(
        `        if ((now_ms - uart_tx_${idx}_last_ms) >= 500u) {`,
        `            uart_tx_${idx}_last_ms = now_ms;`,
        `            uart_puts(${uj.inst}, "CTRL\\r\\n"); // ${uj.srcName} -> ${uj.name}.data_in`,
        `        }`,
      );
    } else if (uj.kind === 'MSG') {
      const escaped = (uj.msgText || 'Hello, Pico 2!')
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .replace(/\r/g, '\\r')
        .replace(/\n/g, '\\n');
      const iv = uj.intervalMs ?? 1000;
      mainLines.push(
        `        if ((now_ms - uart_tx_${idx}_last_ms) >= ${iv}u) {`,
        `            uart_tx_${idx}_last_ms = now_ms;`,
        `            uart_puts(${uj.inst}, "${escaped}\\r\\n"); // ${uj.srcName} -> ${uj.name}.data_in`,
        `        }`,
      );
    }
  });
  for (const mp of mirrorPins) {
    mainLines.push(
      `        gpio_put(${mp.outGp}u, ${mp.invert ? '!' : ''}gpio_get(${mp.inGp}u)); // ${mp.name}`
    );
  }
  if (hasMainTimer) {
    if (!suppressUartTelemetry) {
      mainLines.push(
        `        if ((now_ms - last_tel_ms) >= 50u) {`,
        `            last_tel_ms = now_ms;`,
        adcNodes.length > 0 ? `            uint16_t adc_raw = adc_read();` : `            uint16_t adc_raw = 0u;`,
        `            schematic_emit_telemetry(tick, adc_raw);`,
        `            tick++;`,
        `        }`,
      );
    }
    mainLines.push(`        sleep_ms(${loopSleepMs}u);`);
  } else {
    if (!suppressUartTelemetry) {
      mainLines.push(
        adcNodes.length > 0 ? `        uint16_t adc_raw = adc_read();` : `        uint16_t adc_raw = 0u;`,
        `        schematic_emit_telemetry(tick, adc_raw);`,
        `        tick++;`,
      );
    }
    mainLines.push(`        sleep_ms(${loopSleepMs}u);`);
  }
  mainLines.push(`    }`, `    return 0;`, `}`);

  return {
    cmakeLists: cmakeLines.join('\n'),
    mainC: mainLines.join('\n'),
    schematicInitH: headerLines.join('\n'),
    peripheralsC: periphLines.join('\n'),
    pioFiles,
  };
}
