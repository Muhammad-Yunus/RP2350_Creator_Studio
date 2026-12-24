/**
 * @file main.c
 * @brief Entry point for pico2_dvi_pio_demo (Raspberry Pi Pico 2 / RP2350A)
 * Architecture: rp2350-riscv | System Clock: 150 MHz
 */
#include <stdio.h>
#include "pico/stdlib.h"
#include "schematic_init.h"
#include "hardware/adc.h"

int main(void) {
    schematic_init_clocks();
    stdio_init_all();
    schematic_init_gpio();
    schematic_init_peripherals();

    printf("[RP2350] Booted %s (%s @ %u MHz)\n", "pico2_dvi_pio_demo", RP2350_TARGET_ARCH, RP2350_SYS_CLOCK_MHZ);

    uint32_t tick = 0u;
    while (true) {
        uint16_t adc_raw = adc_read();
        schematic_emit_telemetry(tick, adc_raw);
        tick++;
        sleep_ms(50);
    }
    return 0;
}