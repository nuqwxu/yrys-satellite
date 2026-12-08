import { Fragment, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { ArrowRight, RotateCcw, User } from 'lucide-react';
import { PHOTOS, TEAM } from '../content/about';
import { useReveal } from '../hooks/useReveal';
import type { Sim } from '../hooks/useSimulation';
import { fmt, fmtTime, useT } from '../i18n';
import { reducedMotion } from '../lib/motion';
import { HARDWARE_DOC } from './modelsDoc';

/** Порядковый номер для задержки появления: в CSS это calc(var(--i) * шаг). */
const order = (i: number) => ({ '--i': i }) as CSSProperties;

/** Число «набегает» от нуля до значения, как на табло. */
function CountUp({ value, format, delay = 600, duration = 1300 }: { value: number; format: (v: number) => string; delay?: number; duration?: number }) {
  const [shown, setShown] = useState(() => (reducedMotion() ? value : 0));
  useEffect(() => {
    if (reducedMotion()) { setShown(value); return; }
    let raf = 0;
    const start = performance.now() + delay;
    const tick = (now: number) => {
      const k = Math.min(1, Math.max(0, (now - start) / duration));
      setShown(value * (1 - (1 - k) ** 3));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, delay, duration]);
  return <>{format(shown)}</>;
}

/** Главная иллюстрация первого экрана: аэростат поднимается от края Земли и покачивается. */
function HeroBalloon() {
  return (
    <div className="hero-art" aria-hidden="true">
      <svg className="hero-balloon" viewBox="0 0 240 470" width="240" height="470">
        <defs>
          <radialGradient id="hb-env" cx="38%" cy="32%" r="75%">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.7" stopColor="#e9ebf5" />
            <stop offset="1" stopColor="#b9bfd6" />
          </radialGradient>
        </defs>
        <ellipse cx="120" cy="118" rx="104" ry="112" fill="url(#hb-env)" />
        <path d="M94 222 L146 222 L128 246 L112 246Z" fill="#d9dcea" />
        <path d="M120 246 V338 M120 338 L88 384 M120 338 L152 384" stroke="#c9cde0" strokeWidth="2" fill="none" />
        <rect x="80" y="382" width="80" height="80" rx="9" fill="#a78bfa" />
        <rect x="92" y="394" width="56" height="24" rx="4" fill="#1a0f3d" opacity="0.5" />
        <text x="120" y="447" textAnchor="middle" fontWeight="700" fontSize="17" letterSpacing="2" fill="#1a0f3d">YRYS</text>
      </svg>
    </div>
  );
}

/** Иконки целей: оживают, когда курсор над карточкой (правила — в styles.css). */
const ICON = { viewBox: '0 0 24 24', width: 24, height: 24, fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;
function ThermoIcon() {
  return (
    <svg className="ico ico-thermo" {...ICON}>
      <path d="M14 14.76V5a2 2 0 0 0-4 0v9.76a4 4 0 1 0 4 0Z" />
      <rect className="thermo-fill" x="11.2" y="6" width="1.6" height="11.5" rx="0.8" fill="currentColor" stroke="none" />
      <circle cx="12" cy="18" r="1.9" fill="currentColor" stroke="none" />
    </svg>
  );
}
function AntennaIcon() {
  return (
    <svg className="ico ico-antenna" {...ICON}>
      <path d="M12 11v10M9 21h6" />
      <circle cx="12" cy="9" r="1.6" fill="currentColor" stroke="none" />
      <path className="wave w1" d="M8.6 12.4a4.8 4.8 0 0 1 0-6.8M15.4 5.6a4.8 4.8 0 0 1 0 6.8" />
      <path className="wave w2" d="M5.8 15.2a8.8 8.8 0 0 1 0-12.4M18.2 2.8a8.8 8.8 0 0 1 0 12.4" />
    </svg>
  );
}
function CardIcon() {
  return (
    <svg className="ico ico-card" {...ICON}>
      <path d="M7 3h7l4 4v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" />
      <path d="M9 3.5v3.5M11.5 3.5v3.5M14 4v3" />
      <circle className="led" cx="12" cy="15.5" r="1.7" fill="currentColor" stroke="none" />
    </svg>
  );
}

// ——— схема полёта ———
const UP = 'M90 282 C 170 250, 260 135, 350 80';
const DOWN = 'M350 80 C 430 165, 520 245, 630 282';
const LAYER_Y = 150; // граница тропосферы и стратосферы на схеме
const T_UP = 3200, T_BURST = 500, T_DOWN = 3600; // мс
const ease = (k: number) => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2);

/** x-координата точки, где кривая пересекает высоту y (кривые монотонны, хватает перебора). */
function crossX(path: SVGPathElement, y: number): number {
  const len = path.getTotalLength();
  let best = 0, bestD = Infinity;
  for (let i = 0; i <= 200; i++) {
    const p = path.getPointAtLength((len * i) / 200);
    const d = Math.abs(p.y - y);
    if (d < bestD) { bestD = d; best = p.x; }
  }
  return best;
}

/**
 * Схема полёта. Когда блок входит в окно, траектория прорисовывается слева направо,
 * по ней поднимается аэростат, на вершине оболочка лопается, раскрывается парашют,
 * и спутник опускается к точке приземления. Подписи всплывают по мере полёта.
 * Высота по вертикали условная. При «уменьшении движения» показывается готовая схема.
 */
function FlightScheme({ burstKm }: { burstKm: string }) {
  const { t } = useT();
  const still = useRef(reducedMotion()).current;
  const svg = useRef<SVGSVGElement>(null);
  const up = useRef<SVGPathElement>(null);
  const down = useRef<SVGPathElement>(null);
  const upClip = useRef<SVGRectElement>(null);
  const downClip = useRef<SVGRectElement>(null);
  const balloon = useRef<SVGGElement>(null);
  const envelope = useRef<SVGCircleElement>(null);
  const chute = useRef<SVGGElement>(null);
  const canopy = useRef<SVGGElement>(null);
  const flash = useRef<SVGGElement>(null);
  const [cross, setCross] = useState({ up: 228, down: 418 });
  const [stage, setStage] = useState(still ? 5 : 0); // сколько подписей уже показано
  const [started, setStarted] = useState(false);
  const [run, setRun] = useState(0);
  const [done, setDone] = useState(false);

  /** Расставляет все подвижные части для момента e мс от начала. */
  const apply = (e: number): number => {
    const u = up.current!, d = down.current!;
    let st = 0;
    if (e < T_UP) {
      const q = ease(Math.max(0, e) / T_UP);
      const p = u.getPointAtLength(u.getTotalLength() * q);
      balloon.current!.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`);
      balloon.current!.style.opacity = '1';
      envelope.current!.setAttribute('r', (13 + 7 * q).toFixed(1)); // оболочка расширяется с высотой
      upClip.current!.setAttribute('width', (p.x + 2).toFixed(1));
      downClip.current!.setAttribute('width', '0');
      chute.current!.style.opacity = '0';
      flash.current!.style.opacity = '0';
      st = e <= 0 ? 0 : p.y <= LAYER_Y ? 2 : 1;
    } else {
      upClip.current!.setAttribute('width', '720');
      balloon.current!.style.opacity = '0';
      chute.current!.style.opacity = '1';
      const eb = e - T_UP;
      // вспышка разрыва
      const kb = Math.min(1, eb / T_BURST);
      flash.current!.style.opacity = kb < 1 ? String(1 - kb) : '0';
      flash.current!.setAttribute('transform', `translate(350 40) scale(${(0.5 + 2.2 * kb).toFixed(2)})`);
      const q = Math.min(1, Math.max(0, (eb - T_BURST * 0.6) / T_DOWN));
      const p = d.getPointAtLength(d.getTotalLength() * q);
      chute.current!.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`);
      canopy.current!.setAttribute('transform', `translate(0 -5) scale(${Math.min(1, 0.15 + q / 0.14).toFixed(2)}) translate(0 5)`);
      downClip.current!.setAttribute('width', (p.x - 350 + 2).toFixed(1));
      st = q >= 1 ? 5 : p.y >= LAYER_Y ? 4 : 3;
    }
    return st;
  };

  useLayoutEffect(() => {
    if (up.current && down.current) setCross({ up: crossX(up.current, LAYER_Y), down: crossX(down.current, LAYER_Y) });
    if (!still) apply(0);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // запуск, когда схема показалась в окне
  useEffect(() => {
    if (still || !svg.current) return;
    if (typeof IntersectionObserver === 'undefined') { setStarted(true); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setStarted(true); io.disconnect(); } }, { threshold: 0.45 });
    io.observe(svg.current);
    return () => io.disconnect();
  }, [still]);

  useEffect(() => {
    if (still || !started) return;
    let raf = 0, shown = -1;
    const start = performance.now() + 250;
    setDone(false);
    const tick = (now: number) => {
      const e = now - start;
      const st = apply(e);
      if (st !== shown) { shown = st; setStage(st); }
      if (st < 5) raf = requestAnimationFrame(tick);
      else setDone(true);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [started, run]); // eslint-disable-line react-hooks/exhaustive-deps

  const points = [
    { n: 1, x: 90, y: 282, label: t('about.scheme.1'), dx: 0, dy: 26, anchor: 'middle' as const },
    { n: 2, x: cross.up, y: LAYER_Y, label: t('about.scheme.2'), dx: -16, dy: -12, anchor: 'end' as const },
    { n: 3, x: 350, y: 80, label: `${t('about.scheme.3')} · ≈ ${burstKm}`, dx: 0, dy: -52, anchor: 'middle' as const },
    { n: 4, x: cross.down, y: LAYER_Y, label: t('about.scheme.4'), dx: 16, dy: -12, anchor: 'start' as const },
    { n: 5, x: 630, y: 282, label: t('about.scheme.5'), dx: 0, dy: 26, anchor: 'middle' as const },
  ];

  return (
    <div className="scheme-wrap">
      <svg ref={svg} className="scheme" viewBox="0 0 720 320" role="img" aria-label={t('about.scheme.title')}>
        <defs>
          <clipPath id="scheme-up"><rect ref={upClip} x="0" y="0" width="720" height="320" /></clipPath>
          <clipPath id="scheme-down"><rect ref={downClip} x="350" y="0" width="370" height="320" /></clipPath>
        </defs>
        <rect x="0" y="0" width="720" height={LAYER_Y} className="scheme-strato" />
        <line x1="0" y1={LAYER_Y} x2="720" y2={LAYER_Y} className="scheme-layer" />
        <text x="16" y="28" className="scheme-cap">{t('about.scheme.strato')}</text>
        <text x="16" y={LAYER_Y + 24} className="scheme-cap">{t('about.scheme.tropo')}</text>
        <line x1="0" y1="282" x2="720" y2="282" className="scheme-ground" />
        <path ref={up} d={UP} className="scheme-path" clipPath="url(#scheme-up)" />
        <path ref={down} d={DOWN} className="scheme-path scheme-down" clipPath="url(#scheme-down)" />

        {points.map((p) => (
          <g key={p.n} className={`scheme-pt ${stage >= p.n ? 'on' : ''}`}>
            <circle cx={p.x} cy={p.y} r="6" className="scheme-dot" />
            <text x={p.x + p.dx} y={p.y + p.dy} textAnchor={p.anchor} className="scheme-label">{p.label}</text>
          </g>
        ))}

        {/* аэростат на подъёме: начало координат группы — центр спутника */}
        <g ref={balloon} transform="translate(196 196)">
          <line y1="-28" y2="-5" className="scheme-line" />
          <circle ref={envelope} cy="-42" r="16" className="scheme-balloon" />
          <rect x="-6" y="-5" width="12" height="10" rx="2" className="scheme-sat" />
        </g>
        {/* вспышка разрыва */}
        <g ref={flash} transform="translate(350 40)" style={{ opacity: 0 }}>
          <circle r="14" className="scheme-flash" />
          <path d="M0 -22V-30M0 22V30M-22 0H-30M22 0H30M-16 -16L-21 -21M16 -16L21 -21M-16 16L-21 21M16 16L21 21" className="scheme-spark" />
        </g>
        {/* спуск на парашюте */}
        <g ref={chute} transform="translate(505 222)">
          <g ref={canopy}>
            <path d="M-18 -28 A18 18 0 0 1 18 -28 Z" className="scheme-chute" />
            <path d="M-18 -28 L0 -5 L18 -28" className="scheme-line" fill="none" />
          </g>
          <rect x="-6" y="-5" width="12" height="10" rx="2" className="scheme-sat" />
        </g>
      </svg>
      {!still && (
        <button className="btn quiet scheme-replay" onClick={() => setRun((n) => n + 1)} disabled={!done}>
          <RotateCcw size={16} aria-hidden="true" />
          {t('about.scheme.replay')}
        </button>
      )}
    </div>
  );
}

export function AboutPage({ sim }: { sim: Sim }) {
  const { t, lang } = useT();
  const p = sim.prediction;
  const base = import.meta.env.BASE_URL;
  const km = t('u.km');
  const burstKm = p.canFly ? `${fmt(p.burstAltitude / 1000, 0, lang)} ${km}` : '—';
  const teamFilled = TEAM.some((m) => m.name.trim() !== '');
  const page = useRef<HTMLDivElement>(null);
  useReveal(page);
  const words = t('about.title').split(' ');

  return (
    <div className="page about" ref={page}>
      <section className="about-hero">
        <HeroBalloon />
        <p className="eyebrow rise" style={order(0)}>{t('about.eyebrow')}</p>
        <h2 aria-label={t('about.title')}>
          {words.map((w, i) => (
            <Fragment key={i}><span className="word" aria-hidden="true"><span style={order(1 + i * 0.7)}>{w}</span></span>{' '}</Fragment>
          ))}
        </h2>
        <p className="lead rise" style={order(6)}>{t('about.lead')}</p>
        <div className="btn-row rise" style={order(8)}>
          <a className="btn primary big" href="#flight">{t('about.cta')}<ArrowRight size={18} aria-hidden="true" /></a>
          <a className="btn big" href="#models">{t('about.cta2')}</a>
        </div>
        <dl className="stats rise" style={order(10)}>
          <div><dd>{p.canFly ? <CountUp value={p.burstAltitude / 1000} format={(v) => `${fmt(v, 0, lang)} ${km}`} /> : '—'}</dd><dt>{t('about.stat.alt')}</dt></div>
          <div><dd>{p.canFly ? <CountUp value={p.flightTimeS} format={(v) => fmtTime(v).slice(0, 5)} /> : '—'}</dd><dt>{t('about.stat.time')}</dt></div>
          <div><dd>{p.canFly ? <CountUp value={p.driftKm} format={(v) => `${fmt(v, 0, lang)} ${km}`} /> : '—'}</dd><dt>{t('about.stat.drift')}</dt></div>
        </dl>
        <p className="muted rise" style={order(11)}>{t('about.stat.note')}</p>
      </section>

      <section className="panel">
        <h2>{t('about.goal.title')}</h2>
        <div className="cards3">
          {[ThermoIcon, AntennaIcon, CardIcon].map((Icon, i) => (
            <article className="card reveal" style={order(i * 1.6)} key={i}>
              <Icon />
              <h3>{t(`about.goal.${i + 1}.t` as 'about.goal.1.t')}</h3>
              <p>{t(`about.goal.${i + 1}.d` as 'about.goal.1.d')}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="panel">
        <h2>{t('about.scheme.title')}</h2>
        <FlightScheme burstKm={burstKm} />
      </section>

      <section className="panel">
        <h2>{t('about.hw.title')}</h2>
        <ul className="hw-list">
          {HARDWARE_DOC[lang].map((h, i) => (
            <li key={h.part} className="reveal from-left" style={order(i * 0.8)}><b>{h.part}</b><span>{h.role}</span></li>
          ))}
        </ul>
        <p className="muted">{t('about.hw.note')}</p>
      </section>

      <section className="panel">
        <h2>{t('about.team.title')}</h2>
        <ul className="team">
          {TEAM.map((m, i) => (
            <li key={i} className={`reveal ${m.name ? '' : 'is-empty'}`} style={order(i * 1.3)}>
              <span className="avatar"><User size={20} strokeWidth={1.5} aria-hidden="true" /></span>
              <b>{m.name || t('about.team.name')}</b>
              <span>{t(m.role)}</span>
            </li>
          ))}
        </ul>
        {!teamFilled && <p className="muted">{t('about.team.todo')}</p>}
      </section>

      <section className="panel">
        <h2>{t('about.photos.title')}</h2>
        <div className="photos">
          {PHOTOS.map((ph, i) => (
            <figure key={ph.file} className="reveal" style={order(i)}>
              <img src={`${base}photos/${ph.file}`} alt={t(ph.caption)} loading="lazy" width={1200} height={900} />
              <figcaption>{t(ph.caption)}</figcaption>
            </figure>
          ))}
        </div>
        <p className="muted">{t('about.photos.todo')}</p>
      </section>
    </div>
  );
}
