import { useEffect, useRef, useState } from 'react';
import type { AboutText } from '../../content/about';
import { fmt, fmtTime, type Lang } from '../../i18n';
import type { FlightFacts } from '../../lib/flightFacts';
import { reducedMotion } from '../../lib/motion';

const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? '—');

/**
 * «Подъём»: слева закреплённая шкала высоты с аэростатом, справа остановки с фактами.
 * Высота на шкале привязана к прокрутке: когда остановка стоит посередине окна, аэростат находится на её высоте,
 * между остановками высота меняется плавно. На вершине оболочка лопается и раскрывается парашют.
 * Фон блока светлее у земли и темнеет к космосу (переменная --air: 1 у земли, 0 наверху).
 * При «уменьшении движения» прокрутка ни к чему не привязана: статичная шкала и остановки списком.
 */
export function Ascent({ c, facts, lang, km }: { c: AboutText['ascent']; facts: FlightFacts; lang: Lang; km: string }) {
  const still = useRef(reducedMotion()).current;
  const section = useRef<HTMLElement>(null);
  const stopEls = useRef<(HTMLElement | null)[]>([]);
  const [alt, setAlt] = useState(still ? facts.burstKm : 0);
  const top = facts.burstKm;
  const num = (v: number, d = 0) => fmt(v, d, lang);

  // остановки: земля, тропопауза (11 км), связь (20 км) и разрыв; промежуточные пропускаем, если аэростат до них не долетает
  const tropo = facts.at(11);
  const link = facts.at(20);
  const stops = [
    { alt: 0, title: c.ground.title, text: fill(c.ground.text, { rate: num(facts.ascentRate, 1) }) },
    ...(tropo ? [{ alt: 11, title: c.tropopause.title, text: fill(c.tropopause.text, { temp: num(tropo.tAir), inside: num(tropo.tInside) }) }] : []),
    ...(link ? [{ alt: 20, title: c.link.title, text: fill(c.link.text, { dist: num(link.distanceKm), rssi: num(link.rssi) }) }] : []),
    {
      alt: top, title: c.burst.title,
      text: fill(c.burst.text, { alt: num(top), dia: num(facts.burstDiameterM, 1), land: num(facts.landingSpeed, 1), time: fmtTime(facts.flightTimeS).slice(0, 5) }),
    },
  ];
  const alts = stops.map((s) => s.alt).join(',');

  useEffect(() => {
    if (still) return;
    const heights = alts.split(',').map(Number);
    let raf = 0;
    const update = () => {
      raf = 0;
      const mid = window.innerHeight / 2;
      const ys = stopEls.current.slice(0, heights.length).map((el) => { const r = el!.getBoundingClientRect(); return r.top + r.height / 2; });
      let a = heights[heights.length - 1];
      if (mid <= ys[0]) a = heights[0];
      else for (let i = 0; i < ys.length - 1; i++) {
        if (mid >= ys[i] && mid < ys[i + 1]) { a = heights[i] + ((heights[i + 1] - heights[i]) * (mid - ys[i])) / (ys[i + 1] - ys[i]); break; }
      }
      section.current?.style.setProperty('--air', (1 - a / top).toFixed(3));
      section.current?.style.setProperty('--up', (a / top).toFixed(4));
      setAlt((prev) => (Math.abs(prev - a) >= 0.05 || a === 0 || a === top ? a : prev));
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); cancelAnimationFrame(raf); };
  }, [still, alts, top]);

  const burst = !still && alt >= top - 0.02;
  const ticks: number[] = [];
  for (let k = 5; k < top; k += 5) ticks.push(k);

  return (
    <section ref={section} className={`about-ascent ${still ? 'is-still' : ''}`} aria-label={c.title}>
      <div className="wrap ascent-grid">
        <div className="alt-col">
          <div className="alt-scale">
            <div className="alt-top"><b>{num(alt, 1)}</b> {km}<span>{c.now}</span></div>
            <div className="alt-track" aria-hidden="true">
              {ticks.map((k) => <i key={k} className="alt-tick" style={{ bottom: `${(k / top) * 100}%` }} />)}
              {stops.map((s) => (
                <span key={s.alt} className={`alt-stop ${alt >= s.alt - 0.02 ? 'on' : ''}`} style={{ bottom: `${(s.alt / top) * 100}%` }}>{num(s.alt)}</span>
              ))}
              {!still && (
                <div className={`alt-marker ${burst ? 'is-burst' : ''}`}>
                  <svg className="mk-balloon" viewBox="0 0 40 64" width="40" height="64">
                    <ellipse cx="20" cy="18" rx="16" ry="17" fill="#fff" />
                    <path d="M16 34h8l-2.5 4h-3z" fill="#d9dcea" />
                    <path d="M20 38v14" stroke="#a9afc2" strokeWidth="1.2" />
                    <rect x="15" y="52" width="10" height="10" rx="2" fill="#a78bfa" />
                  </svg>
                  <svg className="mk-flash" viewBox="0 0 60 60" width="60" height="60">
                    <circle cx="30" cy="30" r="9" fill="#fff" />
                    <path d="M30 4v10M30 46v10M4 30h10M46 30h10M11 11l7 7M42 42l7 7M49 11l-7 7M18 42l-7 7" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" />
                  </svg>
                  <svg className="mk-chute" viewBox="0 0 40 64" width="40" height="64">
                    <path d="M3 26a17 17 0 0 1 34 0z" fill="#fff" />
                    <path d="M3 26l17 26 17-26M20 26v26" stroke="#a9afc2" strokeWidth="1.2" fill="none" />
                    <rect x="15" y="52" width="10" height="10" rx="2" fill="#a78bfa" />
                  </svg>
                  <output className="alt-read"><b>{num(alt, 1)}</b> {km}</output>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="stops">
          <header className="ascent-head">
            <p className="eyebrow">{c.eyebrow}</p>
            <h2 className="sec-title">{c.title}</h2>
          </header>
          {stops.map((s, i) => (
            <article key={s.alt} className="stop" ref={(el) => { stopEls.current[i] = el; }}>
              <p className="stop-alt"><b>{num(s.alt)}</b> {km}</p>
              <h3>{s.title}</h3>
              <p>{s.text}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
