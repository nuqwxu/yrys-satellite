/** Статистика, поиск аномалий и сравнение с моделью атмосферы.
 *  Аномалия здесь — «стоит проверить», а не научный вывод. */
import { FIELD } from './sensors';
import { accelMagnitude, baroAltitude, G, type Get } from './derived';
import { isaPressure, isaTemperature } from './isa';
import { medianInterval } from './downsample';
import type { FieldKey, Measurement } from './types';

export interface Stats {
  key: FieldKey;
  n: number; missing: number; invalid: number; outOfSpec: number;
  min: number | null; max: number | null; mean: number | null; std: number | null;
}

export function stats(data: Measurement[], key: FieldKey, get: Get): Stats {
  let n = 0, missing = 0, invalid = 0, outOfSpec = 0, sum = 0, sq = 0;
  let min = Infinity, max = -Infinity;
  for (const m of data) {
    const f = m.flags[key];
    if (f === 'invalid') { invalid++; continue; }
    if (f === 'out_of_spec') outOfSpec++;
    const v = get(m, key);
    if (v == null) { missing++; continue; }
    n++; sum += v; sq += v * v;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const mean = n ? sum / n : null;
  const std = n > 1 ? Math.sqrt(Math.max(0, (sq - n * mean! * mean!) / (n - 1))) : null;
  return { key, n, missing, invalid, outOfSpec, min: n ? min : null, max: n ? max : null, mean, std };
}

export type AnomalyType =
  | 'invalid' | 'out_of_spec' | 'sensor_error' | 'spike' | 'flatline'
  | 'disagree' | 'gap' | 'lost' | 'saturation' | 'shock';

export interface Anomaly {
  type: AnomalyType;
  field?: FieldKey | string;
  from: number; to: number;
  count: number;
  severity: 'info' | 'warning' | 'error';
  value?: number;
}

const SEVERITY: Record<AnomalyType, Anomaly['severity']> = {
  invalid: 'error', sensor_error: 'error', out_of_spec: 'warning', spike: 'warning', flatline: 'warning',
  disagree: 'warning', gap: 'warning', lost: 'info', saturation: 'info', shock: 'info',
};

/** минимальный «скачок», меньше которого выброс не считается (защита от шума на ровных данных) */
const SPIKE_MIN: Partial<Record<FieldKey, number>> = { t_bme: 2, t_ds: 2, rh: 8, p: 3, lux: 2000 };
const FLAT_FIELDS: FieldKey[] = ['t_bme', 'rh', 'p', 't_ds'];

export function detectAnomalies(data: Measurement[], get: Get): Anomaly[] {
  const out: Anomaly[] = [];
  // подряд идущие события одного типа объединяются в один интервал
  const active = new Map<string, Anomaly>();
  if (!data.length) return out;
  const step = medianInterval(data.map((m) => m.t));

  const win: Partial<Record<FieldKey, number[]>> = {};
  const flat: Partial<Record<FieldKey, { v: number; n: number; from: number }>> = {};
  let disagreeRun = 0;
  const lastSeq = new Map<string, number>();

  data.forEach((m, i) => {
    const seen = new Set<string>();
    const mark = (type: AnomalyType, field?: string, value?: number) => {
      const id = `${type}:${field ?? ''}`;
      if (seen.has(id)) return;
      seen.add(id);
      const a = active.get(id);
      if (a) { a.to = m.t; a.count++; return; }
      const n: Anomaly = { type, field, from: m.t, to: m.t, count: 1, severity: SEVERITY[type], value };
      out.push(n);
      active.set(id, n);
    };

    if (i > 0 && m.t - data[i - 1].t > Math.max(3 * step, 3000)) {
      out.push({ type: 'gap', from: data[i - 1].t, to: m.t, count: 1, severity: 'warning' });
    }
    const bk = `${m.dev}:${m.boot}`;
    const ps = lastSeq.get(bk);
    if (ps != null && m.seq > ps + 1) {
      out.push({ type: 'lost', from: m.t, to: m.t, count: m.seq - ps - 1, severity: 'info' });
    }
    if (ps == null || m.seq > ps) lastSeq.set(bk, m.seq);

    for (const e of m.err) mark('sensor_error', e);
    for (const [k, f] of Object.entries(m.flags)) {
      if (f === 'invalid') mark('invalid', k, m.values[k as FieldKey] ?? undefined);
      else if (f === 'out_of_spec') mark('out_of_spec', k, m.values[k as FieldKey] ?? undefined);
    }
    const lux = get(m, 'lux');
    if (lux != null && lux >= 65535) mark('saturation', 'lux', lux);
    const a = accelMagnitude(m, get);
    if (a != null && a > 1.6 * G) mark('shock', 'accel', a);

    for (const k of Object.keys(SPIKE_MIN) as FieldKey[]) {
      const v = get(m, k);
      if (v == null) continue;
      const w = (win[k] ??= []);
      if (w.length >= 8) {
        const sorted = [...w].sort((x, y) => x - y);
        const med = sorted[sorted.length >> 1];
        const mad = [...w].map((x) => Math.abs(x - med)).sort((x, y) => x - y)[w.length >> 1];
        if (Math.abs(v - med) > Math.max(6 * 1.4826 * mad, SPIKE_MIN[k]!)) mark('spike', k, v);
      }
      w.push(v);
      if (w.length > 15) w.shift();
    }
    for (const k of FLAT_FIELDS) {
      const v = m.values[k];
      if (v == null) { delete flat[k]; continue; }
      const s = flat[k];
      if (s && s.v === v) {
        s.n++;
        if (s.n >= 30) mark('flatline', k, v);
      } else flat[k] = { v, n: 1, from: m.t };
    }
    const tb = get(m, 't_bme'), td = get(m, 't_ds');
    const tol = (FIELD.t_bme.accuracy + FIELD.t_ds.accuracy) * 2;
    if (tb != null && td != null && Math.abs(tb - td) > tol) {
      disagreeRun++;
      if (disagreeRun >= 5) mark('disagree', 't_bme/t_ds', tb - td);
    } else disagreeRun = 0;
    for (const id of active.keys()) if (!seen.has(id)) active.delete(id);
  });
  return out.sort((a, b) => a.from - b.from);
}

export interface IsaPoint { t: number; alt: number; altSource: 'gps' | 'sim' | 'baro'; tMeas: number | null; tIsa: number; pMeas: number | null; pIsa: number }

/** Сравнение с ISA. Высота: GPS, если есть; в симуляции — модельная; иначе барометрическая.
 *  Для барометрической высоты сравнивается только температура (давление по ней совпадёт по определению). */
export function isaComparison(data: Measurement[], get: Get, p0 = 1013.25): IsaPoint[] {
  const out: IsaPoint[] = [];
  for (const m of data) {
    const gps = get(m, 'alt_gps');
    let alt: number | null = null;
    let src: IsaPoint['altSource'] = 'baro';
    if (gps != null) { alt = gps; src = 'gps'; }
    else if (m.origin === 'sim' && m.sim) { alt = m.sim.alt; src = 'sim'; }
    else alt = baroAltitude(m, get, p0);
    if (alt == null) continue;
    out.push({
      t: m.t, alt, altSource: src,
      tMeas: get(m, 't_bme'), tIsa: isaTemperature(alt),
      pMeas: src === 'baro' ? null : get(m, 'p'), pIsa: isaPressure(alt),
    });
  }
  return out;
}

export function meanDiff(pts: IsaPoint[], which: 't' | 'p'): number | null {
  let s = 0, n = 0;
  for (const p of pts) {
    const meas = which === 't' ? p.tMeas : p.pMeas;
    if (meas == null) continue;
    s += meas - (which === 't' ? p.tIsa : p.pIsa);
    n++;
  }
  return n ? s / n : null;
}
