/**
 * @file peripherals.c
 * @brief Auto-generated Pico SDK 2.x peripheral initialization for pico2_dvi_pio_demo
 */
#include <stdio.h>
#include "schematic_init.h"
#include "hardware/clocks.h"
#include "hardware/gpio.h"
#include "hardware/pio.h"
#include "ws2812.pio.h"
#include "quaddec.pio.h"
#include "hardware/adc.h"
#include "hardware/dma.h"
#include "hardware/irq.h"

int g_dma_channels[1] = { -1 };

static volatile uint32_t g_isr_isr_encoder_change_hits = 0u;
void __not_in_flash_func(isr_isr_encoder_change_handler)(void) {
    g_isr_isr_encoder_change_hits++;
}

void schematic_init_clocks(void) {
    set_sys_clock_khz(RP2350_SYS_CLOCK_MHZ * 1000u, true);
}

void schematic_init_gpio(void) {
    gpio_init(14u); // Pin_DVI_CLK [GP14]
    gpio_set_dir(14u, GPIO_OUT);
    gpio_init(12u); // Pin_DVI_D0 [GP12]
    gpio_set_dir(12u, GPIO_OUT);
    gpio_init(13u); // Pin_DVI_D1 [GP13]
    gpio_set_dir(13u, GPIO_OUT);
    gpio_init(15u); // Pin_DVI_D2 [GP15]
    gpio_set_dir(15u, GPIO_OUT);
    gpio_init(26u); // Pin_ADC0 [GP26]
    gpio_set_dir(26u, GPIO_IN);
    gpio_init(16u); // Pin_WS2812 [GP16]
    gpio_set_dir(16u, GPIO_OUT);
    gpio_init(2u); // Pin_EncA [GP2]
    gpio_set_dir(2u, GPIO_IN);
    gpio_init(3u); // Pin_EncB [GP3]
    gpio_set_dir(3u, GPIO_IN);
}

void schematic_init_peripherals(void) {
    // PIO State Machines
    { // PIO_SM_0
        uint offset = pio_add_program(pio0, &ws2812_program);
        ws2812_program_init(pio0, 0u, offset, 16u, 18.75f);
    }
    { // PIO_SM_1
        uint offset = pio_add_program(pio0, &quaddec_program);
        quaddec_program_init(pio0, 1u, offset, 2u, 1.00f);
    }
    // 12-bit SAR ADC (initialized once)
    adc_init();
    adc_gpio_init(26u); // ADC_SAR_0
    adc_select_input(0u);
    // HSTX TMDS lanes (RP2350 GP12..GP15)
    for (uint pin = 12u; pin <= 15u; ++pin) {
        gpio_set_function(pin, GPIO_FUNC_HSTX);
    }
    // Claim DMA channels with default 32-bit config
    { // DMA_Video_0
        int ch = dma_claim_unused_channel(true);
        dma_channel_config cfg = dma_channel_get_default_config(ch);
        channel_config_set_transfer_data_size(&cfg, DMA_SIZE_32);
        g_dma_channels[0] = ch;
    }
}

void schematic_emit_telemetry(uint32_t tick, uint16_t adc_raw) {
    printf("TEL:%lu,%u,%u,%u,%u,%u\n",
           (unsigned long)tick, (unsigned)(gpio_get(14u)), (unsigned)(gpio_get(12u)), (unsigned)(gpio_get(13u)), (unsigned)(gpio_get(15u)), (unsigned)adc_raw);
}