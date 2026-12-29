import { memo, useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { FLIGHT_TEXT } from '../../content/flight';
import { fmt, useT } from '../../i18n';
import { isaTemperature } from '../../sim/atmosphere';
import type { LogEntry } from '../../sim/engine';
import { FLAG } from '../../telemetry/protocol';

interface Point { km: number; t: number; out: boolean }

/** Замеры на подъёме: не чаще одного на 250 м, иначе точки сливаются. Берём показания датчиков, а не истинные значения модели. */
export function soundingPoints(log: LogEntry[], stepKm = 0.25): Point[] {
  const out: Point[] = [];
  let next = -Infinity;
  for (const e of log) {
    if (e.phase !== 'ascent' || e.mAlt === null || e.mTempExt === null) continue;
    const km = e.mAlt / 1000;
    if (km < next) continue;
    next = km + stepKm;
    out.push({ km, t: e.mTempExt, out: !!(e.flags & FLAG.TEMP_OUT_OF_RANGE) });
  }
  return out;
}

/** Границы шкалы температуры: обычно −80…40 °C, но если замеры выходят дальше, шкала расширяется — точки не прижимаем к краю. */
export function tempRange(pts: { t: number }[]): [number, number] {
  let lo = -80;
  let hi = 40;
  for (const p of pts) { if (p.t < lo) lo = Math.floor(p.t / 20) * 20; if (p.t > hi) hi = Math.ceil(p.t / 20) * 20; }
  return [lo, hi];
}

/**
 * Главный научный график полёта: температура по горизонтали, высота по вертикали — так рисуют зондирование атмосферы.
 * Пунктир — стандартная атмосфера, с ней сравниваем. Замеры холоднее −40 °C показаны пустыми кружками: датчик там работает вне паспорта.
 */
export const AtmosProfile = memo(function AtmosProfile({ log, version, topKm }: { log: LogEntry[]; version: number; topKm: number }) {
  const { t: tr, lang } = useT();
  const kmUnit = tr('u.km');
  const c = FLIGHT_TEXT[lang];
  const pts = useMemo(() => soundingPoints(log), [log, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const top = Math.max(12, Math.ceil(Math.max(topKm, pts[pts.length - 1]?.km ?? 0) / 5) * 5);
  const [lo, hi] = useMemo(() => tempRange(pts), [pts]);
  const X = (t: number) => ((t - lo) / (hi - lo)) * 100;
  const temps = Array.from({ length: (hi - lo) / 20 - 1 }, (_, i) => lo + 20 * (i + 1));
  const Y = (km: number) => 100 - (km / top) * 100;
  const isa = useMemo(() => {
    const d: string[] = [];
    for (let km = 0; km <= top; km += 0.5) d.push(`${d.length ? 'L' : 'M'}${X(isaTemperature(km * 1000) - 273.15).toFixed(2)} ${(100 - (km / top) * 100).toFixed(2)}`);
    return d.join('');
  }, [top, lo, hi]); // eslint-disable-line react-hooks/exhaustive-deps
  const [pick, setPick] = useState<number | null>(null);
  const at = pick === null ? null : pts[Math.min(pick, pts.length - 1)] ?? null;
  const last = pts[pts.length - 1];
  const shown = at ?? last;

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!pts.length) return;
    const box = e.currentTarget.getBoundingClientRect();
    const km = (1 - (e.clientY - box.top) / box.height) * top;
    let best = 0;
    pts.forEach((p, i) => { if (Math.abs(p.km - km) < Math.abs(pts[best].km - km)) best = i; });
    setPick(best);
  };
  const onKey = (e: KeyboardEvent) => {
    const end = pts.length - 1;
    const to = ({ ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10, Home: -Infinity, End: Infinity } as Record<string, number>)[e.key];
    if (end < 0 || to === undefined) return;
    e.preventDefault();
    setPick((i) => Math.min(end, Math.max(0, (i ?? end) + to)));
  };
  const levels = Array.from({ length: Math.floor(top / 5) }, (_, i) => (i + 1) * 5);

  return (
    <figure className="ap">
      <figcaption>
        <h2>{c.profile} <em className="sim-mark">{tr('sim.badge')}</em></h2>
        <p>{c.profileLead}</p>
      </figcaption>
      <div className="ap-plot"
        {...(shown ? {
          role: 'slider', tabIndex: 0, 'aria-orientation': 'vertical' as const, 'aria-label': c.read, 'aria-valuemin': 0, 'aria-valuemax': Math.round(last.km * 10) / 10, 'aria-valuenow': Math.round(shown.km * 10) / 10,
          'aria-valuetext': `${fmt(shown.km, 1, lang)} ${kmUnit}, ${fmt(shown.t, 1, lang)} °C${shown.out ? `, ${c.outside}` : ''}`,
        } : { role: 'img', 'aria-label': c.wait })}
        onPointerMove={onMove} onPointerLeave={() => setPick(null)} onKeyDown={onKey} onBlur={() => setPick(null)}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {levels.map((km) => <path key={km} className="ap-grid" d={`M0 ${Y(km)}H100`} />)}
          {temps.map((t) => <path key={t} className={`ap-grid ${t === 0 ? 'is-zero' : ''}`} d={`M${X(t)} 0V100`} />)}
          <path className="ap-isa" d={isa} />
        </svg>
        {levels.map((km) => <span key={km} className="ap-km" style={{ top: `${Y(km)}%` }}>{km}{km === levels[levels.length - 1] ? ` ${kmUnit}` : ''}</span>)}
        {temps.map((t) => <span key={t} className="ap-t" style={{ left: `${X(t)}%` }}>{t < 0 ? `−${-t}` : t}{t === temps[temps.length - 1] ? ' °C' : ''}</span>)}
        {pts.map((p) => <i key={p.km} className={`ap-dot ${p.out ? 'is-out' : ''}`} style={{ left: `${X(p.t)}%`, top: `${Y(p.km)}%` }} />)}
        {shown && (
          <div className={`ap-now ${X(shown.t) > 58 ? 'is-left' : ''}`} style={{ left: `${X(shown.t)}%`, top: `${Y(shown.km)}%` }}>
            <i /><span><b>{fmt(shown.t, 1, lang)} °C</b>{fmt(shown.km, 1, lang)} {kmUnit}</span>
          </div>
        )}
        {!pts.length && <p className="ap-wait">{c.wait}</p>}
      </div>
      <ul className="ap-key">
        <li><i className="k-dot" />{c.measured}</li>
        <li><i className="k-dot is-out" />{c.outside}</li>
        <li><i className="k-isa" />{c.isa}</li>
      </ul>
    </figure>
  );
});
