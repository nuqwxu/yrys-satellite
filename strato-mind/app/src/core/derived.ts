/** Вычисляемые величины. Каждая помечается в интерфейсе как «вычислено», а не «измерено». */
import { pressureAltitude } from './isa';
import type { FieldKey, Measurement } from './types';

export type Calibration = Partial<Record<FieldKey, number>>;
export type Get = (m: Measurement, k: FieldKey) => number | null;

/** Значение с калибровочным смещением; некорректные значения (flag=invalid) не возвращаются. */
export function makeGetter(cal: Calibration): Get {
  return (m, k) => {
    const v = m.values[k];
    if (v == null || m.flags[k] === 'invalid') return null;
    return v + (cal[k] ?? 0);
  };
}

export const G = 9.80665;

/** Модуль ускорения, м/с² */
export function accelMagnitude(m: Measurement, get: Get): number | null {
  const ax = get(m, 'ax'), ay = get(m, 'ay'), az = get(m, 'az');
  if (ax == null || ay == null || az == null) return null;
  return Math.hypot(ax, ay, az);
}

/** Крен и тангаж из вектора тяжести (верно, пока спутник не движется с ускорением). Градусы. */
export function tilt(m: Measurement, get: Get): { roll: number; pitch: number; reliable: boolean } | null {
  const ax = get(m, 'ax'), ay = get(m, 'ay'), az = get(m, 'az');
  if (ax == null || ay == null || az == null) return null;
  const roll = (Math.atan2(ay, az) * 180) / Math.PI;
  const pitch = (Math.atan2(-ax, Math.hypot(ay, az)) * 180) / Math.PI;
  // если |a| заметно отличается от g, есть собственное ускорение → наклон определён неточно
  const reliable = Math.abs(Math.hypot(ax, ay, az) - G) < 1.5;
  return { roll, pitch, reliable };
}

/** Барометрическая высота по МСА, м (вычислено, зависит от погоды). */
export function baroAltitude(m: Measurement, get: Get, p0 = 1013.25): number | null {
  const p = get(m, 'p');
  if (p == null || p <= 0) return null;
  return pressureAltitude(p, p0);
}

/** Точка росы (формула Магнуса), °C */
export function dewPoint(t: number, rh: number): number | null {
  if (rh <= 0) return null;
  const a = 17.62, b = 243.12;
  const gamma = Math.log(rh / 100) + (a * t) / (b + t);
  return (b * gamma) / (a - gamma);
}
