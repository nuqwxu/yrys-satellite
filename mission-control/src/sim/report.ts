/** Итоговый отчёт миссии и экспорт CSV. */
import type { SimEngine, LogEntry } from './engine';
import { haversineKm } from './flight';
import type { TelemetryFrame } from '../telemetry/protocol';

export interface Objective {
  id: 'stratosphere' | 'profile' | 'telemetry' | 'power' | 'landing';
  passed: boolean;
  value: string;
}

export interface MissionReport {
  durationS: number;
  maxAltitude: number;
  burstAltitude: number | null;
  ascentTimeS: number | null;
  meanAscentRate: number | null;
  landingSpeed: number | null;
  driftKm: number;
  landingLat: number;
  landingLon: number;
  minTempExt: number | null;
  minTempInt: number | null;
  minPressure: number | null;
  minHumidity: number | null;
  socEnd: number;
  minVoltage: number | null;
  energyWh: number;
  samples: number;
  sdRecords: number;
  sdBytes: number;
  sdCoverage: number; // % секунд полёта, сохранённых на карту
  packetsSent: number;
  packetsReceived: number;
  packetLoss: number; // %
  radioCoverage: number; // % секунд полёта, покрытых принятыми пакетами
  maxDistanceKm: number;
  minRssi: number | null;
  faultEvents: number;
  objectives: Objective[];
}

const minOf = (log: LogEntry[], pick: (e: LogEntry) => number | null): number | null => {
  let m: number | null = null;
  for (const e of log) {
    const v = pick(e);
    if (v !== null && (m === null || v < m)) m = v;
  }
  return m;
};

export function buildReport(engine: SimEngine): MissionReport {
  const { log, counters: c, cfg } = engine;
  const last = log[log.length - 1];
  const durationS = last ? last.t : 0;
  let energyWh = 0;
  let maxDistanceKm = 0;
  let minRssi: number | null = null;
  for (const e of log) {
    if (e.mVbat !== null && e.mCurrent !== null) energyWh += (e.mVbat * e.mCurrent) / 1000 / 3600;
    if (e.distanceKm > maxDistanceKm) maxDistanceKm = e.distanceKm;
    if (e.received && (minRssi === null || e.rssi < minRssi)) minRssi = e.rssi;
  }
  const sdCoverage = durationS ? (c.sdRecords / durationS) * 100 : 0;
  const packetLoss = c.packetsSent ? (1 - c.packetsReceived / c.packetsSent) * 100 : 0;
  const expectedPackets = Math.floor(durationS / cfg.telemetryIntervalS);
  const radioCoverage = expectedPackets ? (c.packetsReceived / expectedPackets) * 100 : 0;
  const socEnd = last ? last.soc : 100;
  const landed = engine.finished;
  const poweredToEnd = engine.battery.alive;

  const objectives: Objective[] = [
    { id: 'stratosphere', passed: c.maxAlt >= 11000, value: `${(c.maxAlt / 1000).toFixed(1)} km` },
    { id: 'profile', passed: landed && sdCoverage >= 95, value: `${sdCoverage.toFixed(1)} %` },
    { id: 'telemetry', passed: landed && radioCoverage >= 80, value: `${radioCoverage.toFixed(1)} %` },
    { id: 'power', passed: landed && poweredToEnd, value: `${socEnd.toFixed(0)} %` },
    {
      id: 'landing',
      passed: landed && c.landingSpeed !== null && c.landingSpeed <= 7,
      value: c.landingSpeed !== null ? `${c.landingSpeed.toFixed(1)} m/s` : '—',
    },
  ];

  return {
    durationS,
    maxAltitude: c.maxAlt,
    burstAltitude: c.burstAlt,
    ascentTimeS: c.burstTime,
    meanAscentRate: c.burstAlt !== null && c.burstTime ? (c.burstAlt - cfg.groundElevation) / c.burstTime : null,
    landingSpeed: c.landingSpeed,
    driftKm: last ? haversineKm(cfg.launchLat, cfg.launchLon, last.lat, last.lon) : 0,
    landingLat: last ? last.lat : cfg.launchLat,
    landingLon: last ? last.lon : cfg.launchLon,
    minTempExt: minOf(log, (e) => e.mTempExt),
    minTempInt: minOf(log, (e) => e.mTempInt),
    minPressure: minOf(log, (e) => e.mPress),
    minHumidity: minOf(log, (e) => e.mHum),
    socEnd,
    minVoltage: minOf(log, (e) => e.mVbat),
    energyWh,
    samples: c.samples,
    sdRecords: c.sdRecords,
    sdBytes: c.sdBytes,
    sdCoverage,
    packetsSent: c.packetsSent,
    packetsReceived: c.packetsReceived,
    packetLoss,
    radioCoverage,
    maxDistanceKm,
    minRssi,
    faultEvents: engine.events.filter((e) => e.level === 'error').length,
    objectives,
  };
}

const cell = (v: number | null | undefined, digits: number) =>
  v === null || v === undefined || !Number.isFinite(v) ? '' : v.toFixed(digits);

export const SD_CSV_HEADER =
  'data_source,t_s,phase,lat,lon,alt_gps_m,alt_baro_m,temp_ext_c,pressure_hpa,humidity_pct,temp_int_c,' +
  'vbat_v,current_ma,flags,radio_sent,radio_received,rssi_dbm,snr_db,' +
  'model_alt_m,model_temp_c,model_pressure_hpa,model_humidity_pct,model_battery_pct';

/** Содержимое файла на MicroSD (только сохранённые записи) + столбцы истинных значений модели. */
export function sdLogToCsv(log: LogEntry[]): string {
  const rows = [SD_CSV_HEADER];
  for (const e of log) {
    if (!e.saved) continue;
    rows.push(
      [
        'SIMULATION', e.t, e.phase, cell(e.mLat, 6), cell(e.mLon, 6), cell(e.mAlt, 0), cell(e.mAltBaro, 0),
        cell(e.mTempExt, 2), cell(e.mPress, 2), cell(e.mHum, 1), cell(e.mTempInt, 2), cell(e.mVbat, 3),
        cell(e.mCurrent, 1), e.flags, e.sent ? 1 : 0, e.received ? 1 : 0,
        e.sent ? cell(e.rssi, 0) : '', e.sent ? cell(e.snr, 1) : '',
        cell(e.alt, 1), cell(e.tAir, 2), cell(e.pAir, 2), cell(e.rhAir, 1), cell(e.soc, 1),
      ].join(','),
    );
  }
  return rows.join('\r\n') + '\r\n';
}

export const FRAME_CSV_HEADER =
  'data_source,seq,t_s,lat,lon,alt_m,temp_ext_c,pressure_hpa,humidity_pct,temp_int_c,vbat_v,flags,rssi_dbm,snr_db';

/** Пакеты, принятые наземной станцией (симуляция или настоящий приёмник). */
export function framesToCsv(frames: TelemetryFrame[], source: 'SIMULATION' | 'LIVE'): string {
  const rows = [FRAME_CSV_HEADER];
  for (const f of frames) {
    rows.push(
      [
        source, f.seq, f.t, cell(f.lat, 6), cell(f.lon, 6), cell(f.alt, 0), cell(f.tempExt, 2), cell(f.pressure, 2),
        cell(f.humidity, 1), cell(f.tempInt, 2), cell(f.vbat, 3), f.flags, cell(f.rssi, 0), cell(f.snr, 1),
      ].join(','),
    );
  }
  return rows.join('\r\n') + '\r\n';
}

export function downloadText(filename: string, text: string, mime = 'text/csv'): void {
  // BOM нужен Excel, чтобы открыть CSV в UTF-8; в JSON он не нужен
  const blob = new Blob([mime === 'text/csv' ? '﻿' + text : text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
