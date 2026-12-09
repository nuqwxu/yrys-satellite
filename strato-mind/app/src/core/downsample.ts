/** Прореживание для графиков: в каждой корзине оставляем минимум и максимум,
 *  чтобы выбросы не пропадали. Разрывы данных сохраняются как null — линия рвётся. */

export interface Pt { t: number; v: number | null }

export function downsample(points: Pt[], max = 400): Pt[] {
  if (points.length <= max) return points;
  const buckets = Math.floor(max / 2);
  const t0 = points[0].t;
  const span = points[points.length - 1].t - t0 || 1;
  const out: Pt[] = [];
  let i = 0;
  for (let b = 0; b < buckets; b++) {
    const end = t0 + (span * (b + 1)) / buckets;
    let lo: Pt | null = null, hi: Pt | null = null, hasNull = false, first: Pt | null = null;
    for (; i < points.length && (points[i].t <= end || b === buckets - 1); i++) {
      const p = points[i];
      first ??= p;
      if (p.v == null) { hasNull = true; continue; }
      if (!lo || p.v < lo.v!) lo = p;
      if (!hi || p.v > hi.v!) hi = p;
    }
    if (!first) continue;
    if (!lo || !hi) { out.push({ t: first.t, v: null }); continue; }
    if (hasNull) out.push({ t: first.t, v: null });
    if (lo === hi) out.push(lo);
    else out.push(...(lo.t < hi.t ? [lo, hi] : [hi, lo]));
  }
  return out;
}

/** Вставляет null там, где между точками пауза дольше gapMs — график не соединяет пропуск. */
export function breakGaps(points: Pt[], gapMs: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < points.length; i++) {
    if (i > 0 && points[i].t - points[i - 1].t > gapMs) out.push({ t: points[i - 1].t + 1, v: null });
    out.push(points[i]);
  }
  return out;
}

export function medianInterval(ts: number[]): number {
  if (ts.length < 2) return 1000;
  const d: number[] = [];
  for (let i = Math.max(1, ts.length - 200); i < ts.length; i++) d.push(ts[i] - ts[i - 1]);
  d.sort((a, b) => a - b);
  return Math.max(1, d[Math.floor(d.length / 2)]);
}
