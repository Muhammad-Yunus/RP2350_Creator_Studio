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
  const pinCount = Math.max(1, config.sideSetBits > 0 ? config.sideSetBits : isInputProgram ? 2 : 1);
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
  } else if (config.sideSetBits > 0) {
    lines.push(`    sm_config_set_sideset_pins(&c, pin_base);`);
    lines.push(`    sm_config_set_out_pins(&c, pin_base, 1);`);
    lines.push(`    sm_config_set_out_shift(&c, false, true, 24);`);
  } else {
    lines.push(`    sm_config_set_out_pins(&c, pin_base, 1);`);
    lines.push(`    sm_config_set_set_pins(&c, pin_base, 1);`);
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
  const uartNodes = graph.nodes.filter((n) => n.data.symbolKind === 'uart' || n.data.catalogId.includes('uart'));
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
  if (wdtNodes.length > 0) linkLibs.push('hardware_watchdog');
  if (hstxNodes.length > 0) linkLibs.push('hardware_structs');

  const cmakeLines = [
    `# Generated by RP2350 Creator Studio`,
    `# Project: ${graph.name}`,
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
    ` * @brief Auto-generated RP2350A hardware map for ${graph.name}`,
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
    ` * @brief Auto-generated Pico SDK 2.x peripheral initialization for ${graph.name}`,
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

  if (pioMeta.length > 0) {
    periphLines.push(`    // PIO State Machines`);
    for (const pm of pioMeta) {
      const cfg = pm.node.data.pioProgram!;
      const pioInst = cfg.pioBlock.toLowerCase();
      const smIdx = cfg.stateMachine.replace('SM', '');
      const pin = pm.node.data.properties.gpio ?? 16;
      const clkDiv = Math.max(1.0, Number(cfg.clockDiv || 1));
      periphLines.push(`    { // ${pm.node.data.instanceName}`);
      periphLines.push(`        uint offset = pio_add_program(${pioInst}, &${pm.progName}_program);`);
      periphLines.push(`        ${pm.progName}_program_init(${pioInst}, ${smIdx}u, offset, ${pin}u, ${clkDiv.toFixed(2)}f);`);
      periphLines.push(`    }`);
    }
  }

  if (adcNodes.length > 0) {
    periphLines.push(`    // 12-bit SAR ADC (initialized once)`);
    periphLines.push(`    adc_init();`);
    const adcPinsInit = new Set<number>();
    for (const adc of adcNodes) {
      const rawGp = adc.data.properties.gpio ?? 26;
      const gp = rawGp >= 26 && rawGp <= 28 ? rawGp : 26;
      if (!adcPinsInit.has(gp)) {
        adcPinsInit.add(gp);
        periphLines.push(`    adc_gpio_init(${gp}u); // ${adc.data.instanceName}`);
      }
    }
    const firstAdcCh =
      adcNodes[0].data.properties.adcChannel !== undefined
        ? Math.max(0, Math.min(4, adcNodes[0].data.properties.adcChannel))
        : Math.max(26, Math.min(28, adcNodes[0].data.properties.gpio ?? 26)) - 26;
    periphLines.push(`    adc_select_input(${firstAdcCh}u);`);
  }

  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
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

  if (uartNodes.length > 0) {
    for (const u of uartNodes) {
      const isUart1 = (u.data.properties.protocol || '').toUpperCase().startsWith('UART1');
      const inst = isUart1 ? 'uart1' : 'uart0';
      const baud = Math.max(1200, Math.round(u.data.properties.uartBaudRate ?? 115200));
      const txPin = u.data.properties.uartTxPin ?? (isUart1 ? 4 : 0);
      const rxPin = u.data.properties.uartRxPin ?? (isUart1 ? 5 : 1);
      periphLines.push(`    // Hardware ${inst.toUpperCase()} (${baud} baud)`);
      periphLines.push(`    uart_init(${inst}, ${baud}u);`);
      periphLines.push(`    gpio_set_function(${txPin}u, GPIO_FUNC_UART);`);
      periphLines.push(`    gpio_set_function(${rxPin}u, GPIO_FUNC_UART);`);
    }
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

  // Real structured telemetry matching Live Probe Web Serial parser
  periphLines.push(`void schematic_emit_telemetry(uint32_t tick, uint16_t adc_raw) {`);
  const probeGp = pinNodes.slice(0, 4).map((p) => getPinNumber(p)).filter((v): v is number => v !== null);
  const c0 = probeGp[0] !== undefined ? `gpio_get(${probeGp[0]}u)` : `(tick & 1u)`;
  const c1 = probeGp[1] !== undefined ? `gpio_get(${probeGp[1]}u)` : `((tick >> 1) & 1u)`;
  const c2 = probeGp[2] !== undefined ? `gpio_get(${probeGp[2]}u)` : `((tick >> 2) & 1u)`;
  const c3 = probeGp[3] !== undefined ? `gpio_get(${probeGp[3]}u)` : `((tick >> 3) & 1u)`;
  periphLines.push(`    printf("TEL:%lu,%u,%u,%u,%u,%u\\n",`);
  periphLines.push(`           (unsigned long)tick, (unsigned)(${c0}), (unsigned)(${c1}), (unsigned)(${c2}), (unsigned)(${c3}), (unsigned)adc_raw);`);
  periphLines.push(`}`);

  // Determine GPIO pins already claimed by dedicated hardware peripherals so we never fight them with gpio_put()
  const peripheralGp = new Set<number>();
  for (const pwm of pwmNodes) peripheralGp.add(resolvePwmOutPin(pwm).gp);
  for (const u of uartNodes) {
    const isUart1 = (u.data.properties.protocol || '').toUpperCase().startsWith('UART1');
    peripheralGp.add(u.data.properties.uartTxPin ?? (isUart1 ? 4 : 0));
    peripheralGp.add(u.data.properties.uartRxPin ?? (isUart1 ? 5 : 1));
  }
  for (const pm of pioMeta) peripheralGp.add(pm.node.data.properties.gpio ?? 16);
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

  const hasTimedCtrl = ctrlOutputs.some((c) => c.mode === 'TOGGLE' || c.mode === 'PULSE');
  const hasDff = dffLatches.length > 0;
  const hasMainTimer = hasTimedCtrl || hasDff;
  const minInterval = ctrlOutputs
    .filter((c) => c.mode === 'TOGGLE' || c.mode === 'PULSE')
    .reduce((acc, c) => Math.min(acc, c.mode === 'PULSE' ? Math.min(c.intervalMs, c.pulseMs) : c.intervalMs), 50);
  let loopSleepMs = hasTimedCtrl ? Math.max(5, Math.min(50, Math.floor(minInterval / 2))) : 50;
  if (hasDff) {
    loopSleepMs = Math.min(loopSleepMs, 10);
  }

  const mainLines = [
    `/**`,
    ` * @file main.c`,
    ` * @brief Entry point for ${graph.name} (Raspberry Pi Pico 2 / RP2350A)`,
    ` * Architecture: ${graph.architecture} | System Clock: ${graph.sysClockMhz} MHz`,
    ` */`,
    `#include <stdio.h>`,
    `#include "pico/stdlib.h"`,
    `#include "schematic_init.h"`,
  ];
  if (adcNodes.length > 0) mainLines.push(`#include "hardware/adc.h"`);
  if (wdtNodes.length > 0) mainLines.push(`#include "hardware/watchdog.h"`);
  mainLines.push(
    ``,
    `int main(void) {`,
    `    schematic_init_clocks();`,
    `    stdio_init_all();`,
    `    schematic_init_gpio();`,
    `    schematic_init_peripherals();`,
    ``,
    `    printf("[RP2350] Booted %s (%s @ %u MHz)\\n", "${graph.name}", RP2350_TARGET_ARCH, RP2350_SYS_CLOCK_MHZ);`,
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
  if (hasMainTimer) {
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
  for (const mp of mirrorPins) {
    mainLines.push(
      `        gpio_put(${mp.outGp}u, ${mp.invert ? '!' : ''}gpio_get(${mp.inGp}u)); // ${mp.name}`
    );
  }
  if (hasMainTimer) {
    mainLines.push(
      `        if ((now_ms - last_tel_ms) >= 50u) {`,
      `            last_tel_ms = now_ms;`,
      adcNodes.length > 0 ? `            uint16_t adc_raw = adc_read();` : `            uint16_t adc_raw = 0u;`,
      `            schematic_emit_telemetry(tick, adc_raw);`,
      `            tick++;`,
      `        }`,
      `        sleep_ms(${loopSleepMs}u);`,
    );
  } else {
    mainLines.push(
      adcNodes.length > 0 ? `        uint16_t adc_raw = adc_read();` : `        uint16_t adc_raw = 0u;`,
      `        schematic_emit_telemetry(tick, adc_raw);`,
      `        tick++;`,
      `        sleep_ms(50u);`,
    );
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
