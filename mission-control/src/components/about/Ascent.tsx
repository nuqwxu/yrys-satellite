import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { AboutText } from '../../content/about';
import { fmt, fmtDur, type Lang } from '../../i18n';
import type { FlightFacts } from '../../lib/flightFacts';
import { reducedMotion } from '../../lib/motion';

/** Цвет неба на разной высоте: у земли светлое, к стратосфере почти чёрное. Высота в км, цвет RGB. */
const SKY: [number, [number, number, number]][] = [
  [0, [176, 208, 231]], [5, [112, 167, 214]], [11, [40, 95, 158]], [20, [15, 41, 82]], [31, [7, 12, 20]],
];
function skyAt(km: number): string {
  const i = Math.max(1, SKY.findIndex(([h]) => h >= km));
  const [h0, a] = km >= 31 ? SKY[SKY.length - 1] : SKY[i - 1];
  const [h1, b] = km >= 31 ? SKY[SKY.length - 1] : SKY[i];
  const k = h1 === h0 ? 0 : (km - h0) / (h1 - h0);
  return `rgb(${a.map((v, j) => Math.round(v + (b[j] - v) * k)).join(' ')})`;
}
/** С этой высоты небо уже тёмное: текст становится белым. */
const DARK_FROM_KM = 7;

/** Оболочка в масштабе: диаметр в метрах задаёт --d, сколько пикселей в метре — CSS-переменная --ppm. */
function Balloon({ d, burst, label }: { d: number; burst: boolean; label?: string }) {
  return (
    <div className={`bl ${burst ? 'is-burst' : ''}`} style={{ '--d': d.toFixed(2) } as CSSProperties} aria-hidden="true">
      <svg className="bl-env" viewBox="0 0 100 116"><path d="M50 1C78 1 99 22 99 49c0 25-20 42-39 57l-4 9H44l-4-9C21 91 1 74 1 49 1 22 22 1 50 1z" /><path className="bl-seam" d="M50 1C34 20 30 70 46 107M50 1c16 19 20 69 4 106" /></svg>
      <svg className="bl-chute" viewBox="0 0 100 130"><path d="M4 48a46 46 0 0 1 92 0z" /><path className="bl-stripe" d="M30 48C30 24 38 6 50 2c12 4 20 22 20 46z" /><path className="bl-rope" d="M4 48l46 80 46-80M30 48l20 80 20-80" /></svg>
      <i className="bl-line" />
      <i className="bl-sat" />
      {label && <span className="bl-label">{label}</span>}
    </div>
  );
}

const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? '—')
  .replace(/(\d) (?=°C|км|м|дБм|km|m\b|dBm)/g, '$1\u00a0'); // число и единица не расходятся по строкам

/**
 * «Подъём»: слева закреплённая шкала высоты с аэростатом, справа остановки с фактами.
 * Высота на шкале привязана к прокрутке: когда остановка стоит посередине окна, аэростат находится на её высоте,
 * между остановками высота меняется плавно. На вершине оболочка лопается и раскрывается парашют.
 * Фон блока — цвет неба на текущей высоте (переменная --sky, таблица SKY ниже).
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
      text: fill(c.burst.text, { alt: num(top), dia: num(facts.burstDiameterM, 1), land: num(facts.landingSpeed, 1), time: fmtDur(facts.flightTimeS, lang) }),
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
      section.current?.style.setProperty('--sky', skyAt(a));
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
  const dia = facts.diameterAt(alt);
  const ticks: number[] = [];
  for (let k = 1; k < top; k += 1) ticks.push(k);

  return (
    <section ref={section} className={`about-ascent ${still ? 'is-still' : ''} ${still || alt >= DARK_FROM_KM ? 'dark' : ''}`} aria-label={c.title}>
      <div className="wrap ascent-grid">
        <div className="alt-col">
          <div className="alt-scale">
            <div className="alt-top"><b>{num(alt, 1)}</b> {km}<span>{c.now}</span></div>
            <div className="alt-track" aria-hidden="true">
              {ticks.map((k) => <i key={k} className={`alt-tick ${k % 5 ? '' : 'is-5'}`} style={{ bottom: `${(k / top) * 100}%` }} />)}
              {stops.map((s) => (
                <span key={s.alt} className={`alt-stop ${alt >= s.alt - 0.02 ? 'on' : ''}`} style={{ bottom: `${(s.alt / top) * 100}%` }}>{num(s.alt)}</span>
              ))}
              {!still && (
                <div className="alt-marker">
                  <output className="alt-read"><b>{num(alt, 1)}</b> {km}</output>
                  <Balloon d={dia} burst={burst} />
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="stops">
          <header className="ascent-head">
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

        {/* справа — тот же аэростат в масштабе: оболочка растёт с высотой по формуле симулятора */}
        <div className="bl-stage">
          <div className="bl-hold">
            <Balloon d={dia} burst={burst} label={burst ? c.chute : `Ø ${num(dia, 1)} ${c.m}`} />
            <p className="bl-scale"><i />1 {c.m}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
