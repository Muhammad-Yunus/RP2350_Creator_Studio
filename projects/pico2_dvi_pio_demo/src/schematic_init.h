/**
 * @file schematic_init.h
 * @brief Auto-generated RP2350A hardware map for pico2_dvi_pio_demo
 */
#ifndef SCHEMATIC_INIT_H
#define SCHEMATIC_INIT_H

#include <stdint.h>
#include <stdbool.h>
#include "pico/stdlib.h"

#define RP2350_SYS_CLOCK_MHZ         150u
#define RP2350_SYS_CLOCK_HZ          (150000000u)
#define RP2350_TARGET_ARCH           "rp2350-riscv"

// --- Schematic GPIO Pin Assignments ---
#define PIN_PIN_DVI_CLK__GP14_           14u  // GP14
#define PIN_PIN_DVI_D0__GP12_            12u  // GP12
#define PIN_PIN_DVI_D1__GP13_            13u  // GP13
#define PIN_PIN_DVI_D2__GP15_            15u  // GP15
#define PIN_PIN_ADC0__GP26_              26u  // GP26
#define PIN_PIN_WS2812__GP16_            16u  // GP16
#define PIN_PIN_ENCA__GP2_               2u  // GP2
#define PIN_PIN_ENCB__GP3_               3u  // GP3

// --- Runtime Handles ---
extern int g_dma_channels[1];

// --- Peripheral Initialization API ---
void schematic_init_clocks(void);
void schematic_init_gpio(void);
void schematic_init_peripherals(void);
void schematic_emit_telemetry(uint32_t tick, uint16_t adc_raw);

#endif // SCHEMATIC_INIT_H