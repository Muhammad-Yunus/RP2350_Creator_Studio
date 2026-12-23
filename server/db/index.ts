import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import * as schema from './schema.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'rp2350_studio.sqlite');
export const sqlite = new Database(DB_PATH);
sqlite.pragma('journal_mode = WAL');
sqlite.pragma('foreign_keys = ON');

export const db = drizzle(sqlite, { schema });

export function initDatabase(): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      architecture TEXT NOT NULL DEFAULT 'rp2350-arm-s',
      sys_clock_mhz INTEGER NOT NULL DEFAULT 150,
      preset_id TEXT,
      node_count INTEGER NOT NULL DEFAULT 0,
      edge_count INTEGER NOT NULL DEFAULT 0,
      last_build_status TEXT NOT NULL DEFAULT 'never',
      last_build_at TEXT,
      uf2_path TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS presets (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      architecture TEXT NOT NULL DEFAULT 'rp2350-arm-s',
      graph_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pin_rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      gpio INTEGER NOT NULL,
      peripheral TEXT NOT NULL,
      func_label TEXT NOT NULL,
      exclusive_group TEXT,
      notes TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS build_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_slug TEXT NOT NULL,
      platform TEXT NOT NULL,
      status TEXT NOT NULL,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      uf2_bytes INTEGER NOT NULL DEFAULT 0,
      log_excerpt TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
  `);

  const ruleCountRow = sqlite.prepare('SELECT COUNT(*) as cnt FROM pin_rules').get() as { cnt: number };
  if (ruleCountRow.cnt === 0) {
    const insertRule = sqlite.prepare(
      'INSERT INTO pin_rules (gpio, peripheral, func_label, exclusive_group, notes) VALUES (?, ?, ?, ?, ?)'
    );
    const rules: Array<[number, string, string, string | null, string]> = [
      [12, 'HSTX', 'HSTX0 / TMDS_D0', 'hstx_bus', 'RP2350 High-Speed Serial Transmit lane 0'],
      [13, 'HSTX', 'HSTX1 / TMDS_D1', 'hstx_bus', 'RP2350 High-Speed Serial Transmit lane 1'],
      [14, 'HSTX', 'HSTX2 / TMDS_CLK', 'hstx_bus', 'RP2350 High-Speed Serial Transmit clock'],
      [15, 'HSTX', 'HSTX3 / TMDS_D2', 'hstx_bus', 'RP2350 High-Speed Serial Transmit lane 2'],
      [16, 'HSTX', 'HSTX4', null, 'HSTX alternate output'],
      [17, 'HSTX', 'HSTX5', null, 'HSTX alternate output'],
      [18, 'HSTX', 'HSTX6', null, 'HSTX alternate output'],
      [19, 'HSTX', 'HSTX7', null, 'HSTX alternate output'],
      [26, 'ADC', 'ADC0', 'adc_0', '12-bit SAR ADC channel 0 (3.3V max)'],
      [27, 'ADC', 'ADC1', 'adc_1', '12-bit SAR ADC channel 1 (3.3V max)'],
      [28, 'ADC', 'ADC2', 'adc_2', '12-bit SAR ADC channel 2 (3.3V max)'],
      [0, 'UART0', 'UART0_TX / I2C0_SDA / SPI0_RX', null, 'Default debug UART0 TX'],
      [1, 'UART0', 'UART0_RX / I2C0_SCL / SPI0_CSn', null, 'Default debug UART0 RX'],
      [25, 'SYS', 'ONBOARD_LED', 'onboard_led', 'Pico 2 onboard green LED'],
    ];
    const tx = sqlite.transaction(() => {
      for (const r of rules) {
        insertRule.run(...r);
      }
    });
    tx();
  }
}
