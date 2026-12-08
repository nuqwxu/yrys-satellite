/**
 * Формат телеметрического пакета YRYS (ASCII, как NMEA).
 *
 *   $YRYS,seq,t,lat,lon,alt,tExt,press,hum,tInt,vbat,flags*CS
 *
 *   seq    — номер пакета                      t     — секунды от включения
 *   lat/lon — градусы (6 знаков)               alt   — высота GPS, м
 *   tExt   — наружная температура, °C          press — давление, гПа
 *   hum    — влажность, %                      tInt  — температура в корпусе, °C
 *   vbat   — напряжение аккумулятора, В        flags — битовая маска состояния
 *   CS     — XOR всех символов между «$» и «*», две шестнадцатеричные цифры
 *
 * Пустое поле означает «датчик не ответил». Наземный приёмник (ESP32 + LoRa)
 * печатает принятую строку в USB-порт и может дописать «;RSSI=-97;SNR=8.5».
 * Один и тот же код разбирает пакеты симулятора и настоящего спутника.
 */

export const FLAG = {
  BME_FAULT: 1,
  DS_FAULT: 2,
  GPS_NO_FIX: 4,
  SD_FAULT: 8,
  PRESS_OUT_OF_RANGE: 16,
  TEMP_OUT_OF_RANGE: 32,
} as const;

export interface TelemetryFrame {
  seq: number;
  t: number;
  lat: number | null;
  lon: number | null;
  alt: number | null;
  tempExt: number | null;
  pressure: number | null;
  humidity: number | null;
  tempInt: number | null;
  vbat: number | null;
  flags: number;
  rssi?: number;
  snr?: number;
}

export function checksum(body: string): string {
  let cs = 0;
  for (let i = 0; i < body.length; i++) cs ^= body.charCodeAt(i);
  return cs.toString(16).toUpperCase().padStart(2, '0');
}

const f = (v: number | null, digits: number) => (v === null || !Number.isFinite(v) ? '' : v.toFixed(digits));

export function encodeFrame(fr: TelemetryFrame): string {
  const body = [
    'YRYS', fr.seq, Math.round(fr.t), f(fr.lat, 6), f(fr.lon, 6), f(fr.alt, 0), f(fr.tempExt, 2),
    f(fr.pressure, 2), f(fr.humidity, 1), f(fr.tempInt, 2), f(fr.vbat, 3), fr.flags,
  ].join(',');
  return `$${body}*${checksum(body)}`;
}

export type ParseResult = { ok: true; frame: TelemetryFrame } | { ok: false; error: 'format' | 'checksum' | 'fields' };

export function parseLine(line: string): ParseResult {
  const parts = line.trim().split(';');
  const m = /^\$(YRYS,[^*]*)\*([0-9A-Fa-f]{2})$/.exec(parts[0].trim());
  if (!m) return { ok: false, error: 'format' };
  if (checksum(m[1]) !== m[2].toUpperCase()) return { ok: false, error: 'checksum' };
  const c = m[1].split(',');
  if (c.length !== 12) return { ok: false, error: 'fields' };
  const num = (s: string): number | null => {
    if (s === '') return null;
    const v = Number(s);
    return Number.isFinite(v) ? v : null;
  };
  const seq = num(c[1]);
  const t = num(c[2]);
  const flags = num(c[11]);
  if (seq === null || t === null || flags === null) return { ok: false, error: 'fields' };
  const frame: TelemetryFrame = {
    seq, t, lat: num(c[3]), lon: num(c[4]), alt: num(c[5]), tempExt: num(c[6]), pressure: num(c[7]),
    humidity: num(c[8]), tempInt: num(c[9]), vbat: num(c[10]), flags,
  };
  for (const extra of parts.slice(1)) {
    const [k, v] = extra.split('=');
    const val = Number(v);
    if (!Number.isFinite(val)) continue;
    if (k.trim().toUpperCase() === 'RSSI') frame.rssi = val;
    if (k.trim().toUpperCase() === 'SNR') frame.snr = val;
  }
  return { ok: true, frame };
}
