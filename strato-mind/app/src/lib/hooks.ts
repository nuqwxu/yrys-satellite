import { useEffect, useMemo, useRef, useState } from 'react';
import { makeGetter } from '../core/derived';
import { FIELD } from '../core/sensors';
import { convert, unitLabel } from '../core/units';
import type { FieldKey, Measurement } from '../core/types';
import { useStore } from '../store/store';

export function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

export function useGetter() {
  const cal = useStore((s) => s.settings.cal);
  return useMemo(() => makeGetter(cal), [cal]);
}

/** Перевод значения в выбранные единицы + подпись единицы */
export function useUnits() {
  const units = useStore((s) => s.settings.units);
  const lang = useStore((s) => s.settings.lang);
  return useMemo(() => ({
    conv: (k: FieldKey, v: number | null | undefined) => (v == null ? null : convert(k, v, units)),
    unit: (k: FieldKey) => unitLabel(k, units, lang, FIELD[k]?.unit ?? ''),
    units, lang,
  }), [units, lang]);
}

export function useLast(data: Measurement[]): Measurement | null {
  return data.length ? data[data.length - 1] : null;
}

/** Измерение устарело, если с момента получения прошло больше staleSec */
export function useStale(last: Measurement | null) {
  const staleSec = useStore((s) => s.settings.staleSec);
  const now = useNow(1000);
  if (!last) return { stale: false, age: null as number | null };
  const age = (now - last.rx) / 1000;
  return { stale: age > staleSec, age };
}

export function fmtAge(age: number | null, lang: 'ru' | 'en') {
  if (age == null) return '—';
  if (age < 1.5) return lang === 'ru' ? 'только что' : 'just now';
  if (age < 90) return lang === 'ru' ? `${Math.round(age)} с назад` : `${Math.round(age)} s ago`;
  if (age < 5400) return lang === 'ru' ? `${Math.round(age / 60)} мин назад` : `${Math.round(age / 60)} min ago`;
  return lang === 'ru' ? `${Math.round(age / 3600)} ч назад` : `${Math.round(age / 3600)} h ago`;
}

export function fmtTime(t: number, withDate = false) {
  const d = new Date(t);
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return withDate ? `${d.toLocaleDateString()} ${time}` : time;
}

export function fmtDuration(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${m}:${String(ss).padStart(2, '0')}`;
}

/** Значение, обновляемое не чаще, чем раз в ms (тяжёлые расчёты на живом потоке) */
export function useThrottled<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  const last = useRef(0);
  useEffect(() => {
    if (value === v) return;
    const id = setTimeout(() => { last.current = Date.now(); setV(value); }, Math.max(0, last.current + ms - Date.now()));
    return () => clearTimeout(id);
  }, [value, v, ms]);
  return v;
}
