import type { TelemetryChannelMeta, TelemetrySample } from '../../shared/types.ts';

export type DigitalTriggerMode = 'rising' | 'falling' | 'both';
export type AnalogTriggerMode = 'cross_up' | 'cross_down' | 'delta_spike';
export type TriggerAction = 'mark' | 'hold';

export interface TriggerConfig {
  enabled: boolean;
  channelKey: string;
  digitalMode: DigitalTriggerMode;
  analogMode: AnalogTriggerMode;
  threshold: number;
  action: TriggerAction;
}

export interface TriggerEvent {
  id: string;
  sampleIdx: number;
  tick: number;
  ts: number;
  channelKey: string;
  summary: string;
  value: number;
}

export type DecoderProtocol = 'none' | 'uart' | 'spi' | 'i2c' | 'pwm' | 'parallel';

export interface DecoderConfig {
  protocol: DecoderProtocol;
  primaryKey: string;   // UART RX/TX, SPI MOSI, I2C SDA, PWM Signal
  secondaryKey: string; // SPI CLK, I2C SCL
  csKey: string;        // Optional SPI CS (empty = always active)
  bitOrder: 'lsb' | 'msb';
  spiMode: 0 | 1 | 2 | 3;
}

export interface DecodedEvent {
  id: string;
  sampleStart: number;
  sampleEnd: number;
  tick: number;
  ts: number;
  kind: 'frame' | 'start' | 'stop' | 'ack' | 'nack' | 'pulse' | 'bus';
  label: string;
  detail: string;
  color: string;
}

export function createDefaultTriggerConfig(): TriggerConfig {
  return {
    enabled: false,
    channelKey: '',
    digitalMode: 'rising',
    analogMode: 'cross_up',
    threshold: 2048,
    action: 'mark',
  };
}

export function createDefaultDecoderConfig(): DecoderConfig {
  return {
    protocol: 'none',
    primaryKey: '',
    secondaryKey: '',
    csKey: '',
    bitOrder: 'lsb',
    spiMode: 0,
  };
}

function toHex(val: number, digits = 2): string {
  return `0x${val.toString(16).toUpperCase().padStart(digits, '0')}`;
}

/**
 * Evaluates universal trigger conditions (digital edge OR analog crossing / spike)
 * across captured real Web Serial samples.
 */
export function evaluateTriggers(
  samples: TelemetrySample[],
  channels: TelemetryChannelMeta[],
  config: TriggerConfig,
  vrefVolts: number,
): TriggerEvent[] {
  if (!config.enabled || samples.length < 2 || channels.length === 0) return [];
  const ch = channels.find((c) => c.key === config.channelKey) || channels[0];
  if (!ch) return [];

  const events: TriggerEvent[] = [];
  const tag = ch.pin || ch.label;

  let chMax = -Infinity;
  let hasFraction = false;
  if (ch.kind !== 'digital') {
    for (const s of samples) {
      const v = s.values[ch.key];
      if (v === undefined) continue;
      if (v > chMax) chMax = v;
      if (!Number.isInteger(v)) hasFraction = true;
    }
  }
  const isVoltScale = hasFraction && chMax <= 5.5;

  for (let i = 1; i < samples.length; i++) {
    const prev = samples[i - 1].values[ch.key];
    const cur = samples[i].values[ch.key];
    if (prev === undefined || cur === undefined) continue;

    if (ch.kind === 'digital') {
      const pBit = prev ? 1 : 0;
      const cBit = cur ? 1 : 0;
      if (pBit === cBit) continue;
      const isRise = pBit === 0 && cBit === 1;
      const matched =
        config.digitalMode === 'both' ||
        (config.digitalMode === 'rising' && isRise) ||
        (config.digitalMode === 'falling' && !isRise);
      if (matched) {
        events.push({
          id: `trg_${samples[i].tick}_${i}`,
          sampleIdx: i,
          tick: samples[i].tick,
          ts: samples[i].ts,
          channelKey: ch.key,
          value: cBit,
          summary: `${isRise ? '↑' : '↓'} ${tag}`,
        });
      }
    } else {
      const thr = config.threshold;
      const vStr = isVoltScale ? `${cur.toFixed(2)}V` : `${((cur * vrefVolts) / 4095).toFixed(2)}V`;
      if (config.analogMode === 'cross_up' && prev < thr && cur >= thr) {
        events.push({
          id: `trg_${samples[i].tick}_${i}`,
          sampleIdx: i,
          tick: samples[i].tick,
          ts: samples[i].ts,
          channelKey: ch.key,
          value: cur,
          summary: `↗ ${tag} ${Math.round(cur)} (${vStr})`,
        });
      } else if (config.analogMode === 'cross_down' && prev > thr && cur <= thr) {
        events.push({
          id: `trg_${samples[i].tick}_${i}`,
          sampleIdx: i,
          tick: samples[i].tick,
          ts: samples[i].ts,
          channelKey: ch.key,
          value: cur,
          summary: `↘ ${tag} ${Math.round(cur)} (${vStr})`,
        });
      } else if (config.analogMode === 'delta_spike' && Math.abs(cur - prev) >= Math.max(1, thr)) {
        const delta = cur - prev;
        events.push({
          id: `trg_${samples[i].tick}_${i}`,
          sampleIdx: i,
          tick: samples[i].tick,
          ts: samples[i].ts,
          channelKey: ch.key,
          value: cur,
          summary: `Δ ${tag} ${delta >= 0 ? '+' : ''}${Math.round(delta)}`,
        });
      }
    }
  }
  return events;
}

/**
 * Real protocol decoder operating directly on captured digital transitions.
 * Produces frames/events for UART, SPI, I2C, PWM cycle analysis, or Parallel Bus.
 */
export function decodeProtocol(
  samples: TelemetrySample[],
  channels: TelemetryChannelMeta[],
  config: DecoderConfig,
): DecodedEvent[] {
  if (config.protocol === 'none' || samples.length < 2) return [];
  const digital = channels.filter((c) => c.kind === 'digital');
  if (digital.length === 0) return [];

  const events: DecodedEvent[] = [];

  if (config.protocol === 'parallel') {
    const busChs = digital.slice(0, 8);
    let prevVal: number | null = null;
    for (let i = 0; i < samples.length; i++) {
      let val = 0;
      busChs.forEach((ch, bitIdx) => {
        if (samples[i].values[ch.key]) val |= 1 << bitIdx;
      });
      if (prevVal === null || val !== prevVal) {
        const hexDigits = Math.max(1, Math.ceil(busChs.length / 4));
        const bin = val.toString(2).padStart(busChs.length, '0');
        events.push({
          id: `bus_${i}`,
          sampleStart: i,
          sampleEnd: i,
          tick: samples[i].tick,
          ts: samples[i].ts,
          kind: 'bus',
          label: toHex(val, hexDigits),
          detail: `0b${bin} (${val})`,
          color: '#38BDF8',
        });
        prevVal = val;
      }
    }
    return events;
  }

  if (config.protocol === 'pwm') {
    const sigCh = digital.find((c) => c.key === config.primaryKey) || digital[0];
    let riseIdx: number | null = null;
    let fallIdx: number | null = null;
    for (let i = 1; i < samples.length; i++) {
      const p = samples[i - 1].values[sigCh.key] ? 1 : 0;
      const c = samples[i].values[sigCh.key] ? 1 : 0;
      if (p === 0 && c === 1) {
        if (riseIdx !== null && fallIdx !== null && fallIdx > riseIdx) {
          const periodMs = samples[i].ts - samples[riseIdx].ts;
          const highMs = samples[fallIdx].ts - samples[riseIdx].ts;
          const duty = periodMs > 0 ? Math.round((highMs / periodMs) * 100) : 0;
          const freqStr = periodMs > 0 ? `${(1000 / periodMs).toFixed(1)} Hz` : `${i - riseIdx} smp`;
          events.push({
            id: `pwm_${i}`,
            sampleStart: riseIdx,
            sampleEnd: i,
            tick: samples[riseIdx].tick,
            ts: samples[riseIdx].ts,
            kind: 'pulse',
            label: `${duty}%`,
            detail: `${freqStr} · ${highMs}/${periodMs}ms`,
            color: '#FBBF24',
          });
        }
        riseIdx = i;
        fallIdx = null;
      } else if (p === 1 && c === 0 && riseIdx !== null && fallIdx === null) {
        fallIdx = i;
      }
    }
    return events;
  }

  if (config.protocol === 'uart') {
    const lineCh = digital.find((c) => c.key === config.primaryKey) || digital[0];
    // Estimate bit period from shortest non-zero transition run across capture
    const runs: number[] = [];
    let runStart = 0;
    for (let i = 1; i < samples.length; i++) {
      const p = samples[i - 1].values[lineCh.key] ? 1 : 0;
      const c = samples[i].values[lineCh.key] ? 1 : 0;
      if (p !== c) {
        if (i - runStart > 0) runs.push(i - runStart);
        runStart = i;
      }
    }
    const bitLen = runs.length > 0 ? Math.max(1, Math.min(...runs)) : 1;
    let i = 1;
    while (i < samples.length) {
      const p = samples[i - 1].values[lineCh.key] ? 1 : 0;
      const c = samples[i].values[lineCh.key] ? 1 : 0;
      // Start bit: falling edge 1 -> 0
      if (p === 1 && c === 0) {
        const frameEnd = i + Math.round(bitLen * 9.5);
        if (frameEnd >= samples.length) break;
        let byteVal = 0;
        for (let b = 0; b < 8; b++) {
          const samplePos = Math.min(samples.length - 1, Math.round(i + bitLen * (b + 1.5)));
          const bit = samples[samplePos].values[lineCh.key] ? 1 : 0;
          if (config.bitOrder === 'lsb') byteVal |= bit << b;
          else byteVal |= bit << (7 - b);
        }
        const chDisp = byteVal >= 32 && byteVal <= 126 ? ` '${String.fromCharCode(byteVal)}'` : '';
        events.push({
          id: `uart_${i}`,
          sampleStart: i,
          sampleEnd: frameEnd,
          tick: samples[i].tick,
          ts: samples[i].ts,
          kind: 'frame',
          label: toHex(byteVal),
          detail: `${config.bitOrder.toUpperCase()}${chDisp} · ${byteVal}`,
          color: '#38BDF8',
        });
        i = frameEnd;
      } else {
        i++;
      }
    }
    return events;
  }

  if (config.protocol === 'spi') {
    const mosiCh = digital.find((c) => c.key === config.primaryKey) || digital[0];
    const clkCh =
      digital.find((c) => c.key === config.secondaryKey && c.key !== mosiCh.key) ||
      digital.find((c) => c.key !== mosiCh.key);
    if (!clkCh) return [];
    const csCh = config.csKey ? digital.find((c) => c.key === config.csKey) : undefined;
    const cpol = (config.spiMode >> 1) & 1;
    const cpha = config.spiMode & 1;
    const sampleOnRise = cpol === cpha;

    let bitCount = 0;
    let byteVal = 0;
    let frameStart = 0;
    for (let i = 1; i < samples.length; i++) {
      if (csCh && samples[i].values[csCh.key]) {
        bitCount = 0;
        byteVal = 0;
        continue;
      }
      const pClk = samples[i - 1].values[clkCh.key] ? 1 : 0;
      const cClk = samples[i].values[clkCh.key] ? 1 : 0;
      if (pClk === cClk) continue;
      const isRise = pClk === 0 && cClk === 1;
      if (isRise !== sampleOnRise) continue;

      const bit = samples[i].values[mosiCh.key] ? 1 : 0;
      if (bitCount === 0) frameStart = i;
      if (config.bitOrder === 'msb') byteVal = (byteVal << 1) | bit;
      else byteVal |= bit << bitCount;
      bitCount++;
      if (bitCount === 8) {
        events.push({
          id: `spi_${i}`,
          sampleStart: frameStart,
          sampleEnd: i,
          tick: samples[frameStart].tick,
          ts: samples[frameStart].ts,
          kind: 'frame',
          label: toHex(byteVal),
          detail: `Mode ${config.spiMode} · ${config.bitOrder.toUpperCase()} (${byteVal})`,
          color: '#A78BFA',
        });
        bitCount = 0;
        byteVal = 0;
      }
    }
    return events;
  }

  if (config.protocol === 'i2c') {
    const sdaCh = digital.find((c) => c.key === config.primaryKey) || digital[0];
    const sclCh =
      digital.find((c) => c.key === config.secondaryKey && c.key !== sdaCh.key) ||
      digital.find((c) => c.key !== sdaCh.key);
    if (!sclCh) return [];

    let inFrame = false;
    let bitIdx = 0;
    let byteVal = 0;
    let byteStart = 0;
    let isAddrByte = true;

    for (let i = 1; i < samples.length; i++) {
      const pSda = samples[i - 1].values[sdaCh.key] ? 1 : 0;
      const cSda = samples[i].values[sdaCh.key] ? 1 : 0;
      const pScl = samples[i - 1].values[sclCh.key] ? 1 : 0;
      const cScl = samples[i].values[sclCh.key] ? 1 : 0;

      // START: SDA falls while SCL is high
      if (pSda === 1 && cSda === 0 && cScl === 1) {
        inFrame = true;
        bitIdx = 0;
        byteVal = 0;
        isAddrByte = true;
        events.push({
          id: `i2c_s_${i}`,
          sampleStart: i,
          sampleEnd: i,
          tick: samples[i].tick,
          ts: samples[i].ts,
          kind: 'start',
          label: 'START',
          detail: 'SDA↓ SCL=1',
          color: '#34D399',
        });
        continue;
      }
      // STOP: SDA rises while SCL is high
      if (pSda === 0 && cSda === 1 && cScl === 1 && inFrame) {
        inFrame = false;
        events.push({
          id: `i2c_p_${i}`,
          sampleStart: i,
          sampleEnd: i,
          tick: samples[i].tick,
          ts: samples[i].ts,
          kind: 'stop',
          label: 'STOP',
          detail: 'SDA↑ SCL=1',
          color: '#FB7185',
        });
        continue;
      }
      // Sample SDA on rising edge of SCL
      if (inFrame && pScl === 0 && cScl === 1) {
        if (bitIdx === 0) byteStart = i;
        if (bitIdx < 8) {
          byteVal = (byteVal << 1) | cSda;
          bitIdx++;
        } else {
          const ack = cSda === 0;
          if (isAddrByte) {
            const addr = byteVal >> 1;
            const rw = byteVal & 1 ? 'R' : 'W';
            events.push({
              id: `i2c_b_${i}`,
              sampleStart: byteStart,
              sampleEnd: i,
              tick: samples[byteStart].tick,
              ts: samples[byteStart].ts,
              kind: ack ? 'ack' : 'nack',
              label: `${toHex(addr)} ${rw}`,
              detail: ack ? 'ADDR · ACK' : 'ADDR · NACK',
              color: ack ? '#38BDF8' : '#FB7185',
            });
            isAddrByte = false;
          } else {
            events.push({
              id: `i2c_d_${i}`,
              sampleStart: byteStart,
              sampleEnd: i,
              tick: samples[byteStart].tick,
              ts: samples[byteStart].ts,
              kind: ack ? 'frame' : 'nack',
              label: toHex(byteVal),
              detail: ack ? 'DATA · ACK' : 'DATA · NACK',
              color: ack ? '#A78BFA' : '#FB7185',
            });
          }
          bitIdx = 0;
          byteVal = 0;
        }
      }
    }
    return events;
  }

  return [];
}
