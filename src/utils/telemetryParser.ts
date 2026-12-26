import type { TelemetryChannelKind, TelemetryChannelMeta, TelemetrySample } from '../../shared/types.ts';

export interface ParsedTelemetryFrame {
  sample: TelemetrySample;
  channels: TelemetryChannelMeta[];
  sourceFormat: 'keyvalue' | 'adc_eq' | 'raw' | 'legacy_tel';
}

const ANALOG_KEY_RE = /(adc|pot|volt|vcc|vref|temp|ntc|analog|sensor|curr|press|lux|pwm_duty|ain|mv|db|hz)/i;
const PIN_TAG_RE = /^(.*?)\[(GP\d+|TEMP|A\d+)\]$/i;

function splitKeyAndPin(rawKey: string): { label: string; pin?: string } {
  const m = rawKey.trim().match(PIN_TAG_RE);
  if (m) {
    return { label: m[1].replace(/_/g, ' ').trim() || rawKey, pin: m[2].toUpperCase() };
  }
  const gpInline = rawKey.match(/_(GP\d+)$/i);
  if (gpInline) {
    return { label: rawKey.slice(0, gpInline.index).replace(/_/g, ' ').trim() || rawKey, pin: gpInline[1].toUpperCase() };
  }
  return { label: rawKey.trim(), pin: undefined };
}

function inferKind(key: string, rawToken: string, num: number): TelemetryChannelKind {
  if (ANALOG_KEY_RE.test(key)) return 'analog';
  if (rawToken.includes('.') || num < 0 || num > 1) return 'analog';
  return 'digital';
}

/**
 * Adaptive Web Serial telemetry parser supporting:
 * 1) Arduino Serial Plotter key:value pairs: "ADC_POT[GP26]:2048" or "Pin_BTN[GP14]:0,Pin_LED[GP25]:1"
 * 2) UART ADC shorthand: "ADC=2048"
 * 3) Raw numeric values (single or comma/tab separated): "2048" or "2048,1024"
 * 4) Legacy RP2350 TEL frames: "TEL:<tick>,<c0>,<c1>,<c2>,<c3>,<adc>"
 */
export function parseTelemetryLine(rawLine: string, fallbackTick: number): ParsedTelemetryFrame | null {
  const trimmed = rawLine.trim();
  if (!trimmed) return null;

  // Ignore RP2350 boot banners and plain human messages
  if (trimmed.startsWith('[RP2350]') || trimmed.startsWith('[') || trimmed.startsWith('>')) {
    return null;
  }

  const ts = Date.now();

  // 4) Legacy TEL:<tick>,<c0>,<c1>,<c2>,<c3>,<adc>
  const telMatch = trimmed.match(/^TEL:(\d+),([01]),([01]),([01]),([01]),(\d+)$/);
  if (telMatch) {
    const tick = parseInt(telMatch[1], 10);
    const c0 = parseInt(telMatch[2], 10);
    const c1 = parseInt(telMatch[3], 10);
    const c2 = parseInt(telMatch[4], 10);
    const c3 = parseInt(telMatch[5], 10);
    const adc = parseInt(telMatch[6], 10);
    const values: Record<string, number> = {
      ADC: adc,
      CH0: c0,
      CH1: c1,
      CH2: c2,
      CH3: c3,
    };
    const channels: TelemetryChannelMeta[] = [
      { key: 'ADC', label: 'ADC', kind: 'analog', unit: 'raw' },
      { key: 'CH0', label: 'CH0', kind: 'digital' },
      { key: 'CH1', label: 'CH1', kind: 'digital' },
      { key: 'CH2', label: 'CH2', kind: 'digital' },
      { key: 'CH3', label: 'CH3', kind: 'digital' },
    ];
    return { sample: { ts, tick, values }, channels, sourceFormat: 'legacy_tel' };
  }

  // 2) "ADC=2048"
  const adcEqMatch = trimmed.match(/^ADC\s*=\s*(-?\d+(?:\.\d+)?)$/i);
  if (adcEqMatch) {
    const val = Number(adcEqMatch[1]);
    if (!Number.isFinite(val)) return null;
    return {
      sample: { ts, tick: fallbackTick, values: { ADC: val } },
      channels: [{ key: 'ADC', label: 'ADC', kind: 'analog', unit: 'raw' }],
      sourceFormat: 'adc_eq',
    };
  }

  // 1) Arduino Serial Plotter key:value pairs (comma, tab, or whitespace separated)
  const parts = trimmed.split(/[\s,;\t]+/).filter(Boolean);
  if (parts.length > 0 && parts.every((pt) => /^[A-Za-z0-9_[\]-]+:-?\d+(?:\.\d+)?$/.test(pt))) {
    const values: Record<string, number> = {};
    const channels: TelemetryChannelMeta[] = [];
    let tick = fallbackTick;
    for (const pt of parts) {
      const colonIdx = pt.indexOf(':');
      const key = pt.slice(0, colonIdx);
      const rawNum = pt.slice(colonIdx + 1);
      const num = Number(rawNum);
      if (!Number.isFinite(num)) return null;
      if (key.toLowerCase() === 'tick' && parts.length > 1) {
        tick = Math.round(num);
        continue;
      }
      const { label, pin } = splitKeyAndPin(key);
      const kind = inferKind(key, rawNum, num);
      values[key] = num;
      channels.push({ key, label, pin, kind, unit: kind === 'analog' ? 'raw' : undefined });
    }
    if (channels.length === 0) return null;
    return { sample: { ts, tick, values }, channels, sourceFormat: 'keyvalue' };
  }

  // 3) Raw numbers: "2048" or "2048,1024" or "1.65 3.10"
  if (parts.length > 0 && parts.length <= 8 && parts.every((pt) => /^-?\d+(?:\.\d+)?$/.test(pt))) {
    const values: Record<string, number> = {};
    const channels: TelemetryChannelMeta[] = [];
    parts.forEach((pt, idx) => {
      const num = Number(pt);
      const key = parts.length === 1 ? 'Value' : `CH${idx}`;
      const kind = inferKind(key, pt, num);
      values[key] = num;
      channels.push({ key, label: key, kind, unit: kind === 'analog' ? 'raw' : undefined });
    });
    return { sample: { ts, tick: fallbackTick, values }, channels, sourceFormat: 'raw' };
  }

  return null;
}
