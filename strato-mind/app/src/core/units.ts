import type { FieldKey } from './types';

export type TempUnit = 'C' | 'F' | 'K';
export type PressUnit = 'hPa' | 'kPa' | 'mmHg';
export type AccelUnit = 'ms2' | 'g';
export interface Units { temp: TempUnit; press: PressUnit; accel: AccelUnit }
export const DEFAULT_UNITS: Units = { temp: 'C', press: 'hPa', accel: 'ms2' };

const TEMP = new Set<FieldKey>(['t_bme', 't_ds', 't_mpu']);
const ACC = new Set<FieldKey>(['ax', 'ay', 'az']);

export function convert(k: FieldKey | 'temp' | 'press' | 'accel', v: number, u: Units): number {
  if (k === 'temp' || TEMP.has(k as FieldKey)) return u.temp === 'F' ? v * 1.8 + 32 : u.temp === 'K' ? v + 273.15 : v;
  if (k === 'press' || k === 'p') return u.press === 'kPa' ? v / 10 : u.press === 'mmHg' ? v * 0.750062 : v;
  if (k === 'accel' || ACC.has(k as FieldKey)) return u.accel === 'g' ? v / 9.80665 : v;
  return v;
}

/** Перевод разности (погрешности, смещения): без сдвига нуля */
export function convertDelta(k: FieldKey, v: number, u: Units): number {
  if (TEMP.has(k)) return u.temp === 'F' ? v * 1.8 : v;
  return convert(k, v, u);
}

export function unitLabel(k: FieldKey | 'temp' | 'press' | 'accel', u: Units, lang: 'ru' | 'en', base = ''): string {
  if (k === 'temp' || TEMP.has(k as FieldKey)) return u.temp === 'K' ? 'K' : `°${u.temp}`;
  if (k === 'press' || k === 'p') return lang === 'ru' ? { hPa: 'гПа', kPa: 'кПа', mmHg: 'мм рт. ст.' }[u.press] : u.press;
  if (k === 'accel' || ACC.has(k as FieldKey)) return u.accel === 'g' ? 'g' : lang === 'ru' ? 'м/с²' : 'm/s²';
  if (lang === 'ru') return ({ lx: 'лк', '°/s': '°/с', m: 'м', '%': '%' } as Record<string, string>)[base] ?? base;
  return base;
}

export function fmt(v: number | null | undefined, digits: number): string {
  if (v == null || !Number.isFinite(v)) return '—';
  const s = v.toFixed(digits);
  return /^-0(\.0+)?$/.test(s) ? s.slice(1) : s;
}
