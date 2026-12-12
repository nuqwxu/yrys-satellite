import { useEffect, useMemo, useRef, useState } from 'react';
import type { T } from '../../i18n';
import { HALF, type ProfilePoint } from '../../lib/forecast';
import { reducedMotion } from '../../lib/motion';

const MORPH_MS = 320;
/** Верх шкалы высоты, км. Постоянный, чтобы было видно, как вершина поднимается и опускается. */
const TOP_KM = 40;

interface Shape { pts: ProfilePoint[]; span: number }

/** Кривая плавно перетекает в новую за MORPH_MS; если цель сменилась на ходу, продолжает с того места, где была. */
function useMorph(target: Shape): Shape {
  const [shown, setShown] = useState(target);
  const now = useRef(target);
  const from = useRef(target);
  const to = useRef(target);
  const t0 = useRef(0);
  const raf = useRef(0);

  useEffect(() => {
    if (to.current === target) return;
    to.current = target;
    if (reducedMotion()) {
      cancelAnimationFrame(raf.current);
      raf.current = 0;
      now.current = target;
      setShown(target);
      return;
    }
    from.current = now.current;
    t0.current = performance.now();
    if (raf.current) return; // цикл уже идёт и сам увидит новую цель
    const tick = (time: number) => {
      const k = Math.min(1, Math.max(0, (time - t0.current) / MORPH_MS));
      const e = 1 - (1 - k) ** 3;
      const a = from.current;
      const b = to.current;
      const mix = (x: number, y: number) => x + (y - x) * e;
      now.current = k === 1 ? b : {
        span: mix(a.span, b.span),
        pts: b.pts.map((p, i) => ({ t: mix(a.pts[i].t, p.t), km: mix(a.pts[i].km, p.km) })),
      };
      setShown(now.current);
      raf.current = k < 1 ? requestAnimationFrame(tick) : 0;
    };
    raf.current = requestAnimationFrame(tick);
  }, [target]);

  useEffect(() => () => { cancelAnimationFrame(raf.current); raf.current = 0; }, []);
  return shown;
}

/**
 * Профиль полёта, как на «О проекте» (about/FlightProfile.tsx), только маленький: высота от времени.
 * Пунктир — полёт с исходными настройками, с ним и сравниваем. Шкалы общие для обеих кривых.
 */
export function MiniProfile({ profile, base, groundKm, rate, t }: {
  profile: ProfilePoint[] | null; base: ProfilePoint[]; groundKm: number; rate: string; t: T;
}) {
  const baseT = base[base.length - 1].t;
  const target = useMemo<Shape>(() => {
    // не взлетит — линия ложится на землю
    const pts = profile ?? base.map((p) => ({ t: p.t, km: groundKm }));
    return { pts, span: Math.max(baseT, pts[pts.length - 1].t) };
  }, [profile, base, baseT, groundKm]);
  const { pts, span } = useMorph(target);

  const X = (s: number) => (s / span) * 1000;
  const Y = (km: number) => 400 - (km / TOP_KM) * 400;
  const path = (a: ProfilePoint[]) => a.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)} ${Y(p.km).toFixed(1)}`).join('');
  const at = (p: ProfilePoint) => ({ left: `${X(p.t) / 10}%`, top: `${Y(p.km) / 4}%` });
  const line = path(pts);
  const peak = pts[HALF - 1];
  const end = pts[pts.length - 1];
  const step = span > 6 * 3600 ? 2 : 1;
  const hours = Array.from({ length: Math.floor(span / 3600 / step) }, (_, i) => (i + 1) * step);

  return (
    <div className={`fp-plot mp ${profile ? '' : 'is-grounded'}`} aria-hidden="true">
      <svg viewBox="0 0 1000 400" preserveAspectRatio="none">
        {[10, 20, 30].map((k) => <path key={k} className="fp-level" d={`M0 ${Y(k)}H1000`} />)}
        <path className="fp-area" d={`${line}L${X(end.t).toFixed(1)} 400L0 400Z`} />
        <path className="mp-base" d={path(base)} />
        <path className="fp-line" d={line} />
        <path className="fp-base" d="M0 400H1000" />
      </svg>
      {[10, 20, 30].map((k) => <span key={k} className="fp-tick" style={{ top: `${Y(k) / 4}%` }}>{k} {t('u.km')}</span>)}
      {hours.map((h) => <span key={h} className="mp-hour" style={{ left: `${X(h * 3600) / 10}%` }}>{h} {t('dur.h')}</span>)}
      <i className="fp-dot" style={at(peak)} />
      <i className="fp-dot" style={at(end)} />
      <span className="mp-tag mp-peak" style={at(peak)}>{t('fc.burst')}</span>
      <span className="mp-tag mp-rate" style={at(pts[HALF >> 1])}>{rate}</span>
    </div>
  );
}
