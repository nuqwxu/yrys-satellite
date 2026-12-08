/** Подготовка данных для графиков и плиток: прореживание журнала и производные величины. */
import type { LogEntry } from './engine';
import { haversineKm } from './flight';

export type ChartRow = Record<string, number | null>;

export function chartRows(log: LogEntry[], maxPoints = 240): ChartRow[] {
  const n = log.length;
  if (n === 0) return [];
  // накопленные суммы отправленных / принятых пакетов → потери в скользящем окне 60 с
  const sent = new Int32Array(n + 1);
  const recv = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) {
    sent[i + 1] = sent[i] + (log[i].sent ? 1 : 0);
    recv[i + 1] = recv[i] + (log[i].received ? 1 : 0);
  }
  const stride = Math.max(1, Math.ceil(n / maxPoints));
  const rows: ChartRow[] = [];
  const push = (i: number) => {
    const e = log[i];
    const from = Math.max(0, i + 1 - 60);
    const s = sent[i + 1] - sent[from];
    const r = recv[i + 1] - recv[from];
    rows.push({
      tMin: e.t / 60,
      altGps: e.mAlt === null ? null : e.mAlt / 1000,
      altBaro: e.mAltBaro === null ? null : e.mAltBaro / 1000,
      tempExt: e.mTempExt,
      tempInt: e.mTempInt,
      pressure: e.mPress,
      humidity: e.mHum,
      vbat: e.mVbat,
      soc: e.soc,
      rssi: e.rssi,
      loss: s > 0 ? (1 - r / s) * 100 : null,
    });
  };
  for (let i = 0; i < n; i += stride) push(i);
  if ((n - 1) % stride !== 0) push(n - 1);
  return rows;
}

/** Скорости, которые бортовой компьютер получил бы из GPS: разность за 10 секунд. */
export function gpsSpeeds(log: LogEntry[]): { vz: number | null; vh: number | null } {
  const n = log.length;
  if (n < 11) return { vz: null, vh: null };
  const a = log[n - 11];
  const b = log[n - 1];
  if (a.mAlt === null || b.mAlt === null || a.mLat === null || b.mLat === null || a.mLon === null || b.mLon === null) {
    return { vz: null, vh: null };
  }
  const dt = b.t - a.t;
  return {
    vz: (b.mAlt - a.mAlt) / dt,
    vh: (haversineKm(a.mLat, a.mLon, b.mLat, b.mLon) * 1000) / dt,
  };
}

export function trackPoints(log: LogEntry[], maxPoints = 600): [number, number][] {
  const n = log.length;
  if (n === 0) return [];
  const stride = Math.max(1, Math.ceil(n / maxPoints));
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i += stride) pts.push([log[i].lat, log[i].lon]);
  pts.push([log[n - 1].lat, log[n - 1].lon]);
  return pts;
}

export function lostPoints(log: LogEntry[], maxPoints = 300): [number, number][] {
  const pts: [number, number][] = [];
  for (const e of log) if (e.sent && !e.received) pts.push([e.lat, e.lon]);
  if (pts.length <= maxPoints) return pts;
  const stride = Math.ceil(pts.length / maxPoints);
  return pts.filter((_, i) => i % stride === 0);
}
