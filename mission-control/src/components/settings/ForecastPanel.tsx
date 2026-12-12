import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronUp } from 'lucide-react';
import type { Sim } from '../../hooks/useSimulation';
import { fmt, fmtDur, useT } from '../../i18n';
import { EARLY_BURST_KM, forecastProfile, HARD_LANDING_MS, liftGauge, MIN_LIFT_G, type LiftZone } from '../../lib/forecast';
import { DEFAULT_CONFIG } from '../../sim/config';
import { predictFlight } from '../../sim/flight';
import { MiniProfile } from './MiniProfile';

/** Полёт с исходными настройками: с ним сравниваем все цифры. */
const BASE = predictFlight(DEFAULT_CONFIG);
const BASE_PROFILE = forecastProfile(DEFAULT_CONFIG, BASE)!;

/** Текст, который коротко подсвечивается, когда меняется. При первом показе не мигает. */
function Flash({ text }: { text: string }) {
  const [hot, setHot] = useState(false);
  const prev = useRef(text);
  useEffect(() => {
    if (prev.current === text) return;
    prev.current = text;
    setHot(true);
    const id = window.setTimeout(() => setHot(false), 500);
    return () => window.clearTimeout(id);
  }, [text]);
  return <b className={`flash ${hot ? 'is-hot' : ''}`}>{text}</b>;
}

interface Stat { id: string; label: string; value: string; unit: string; diff: string; bad?: boolean }

/**
 * «Прогноз полёта»: как настройки меняют полёт. На компьютере — закреплённая колонка справа от настроек,
 * на телефоне — полоска над кнопками полёта с двумя главными цифрами; по нажатию раскрывается вся панель.
 * Числа — из того же предполётного расчёта, что и раньше (sim.prediction).
 */
export function ForecastPanel({ sim }: { sim: Sim }) {
  const { t, lang } = useT();
  const { cfg, prediction: p } = sim;
  const bodyId = useId();
  const [open, setOpen] = useState(false);
  const bar = useRef<HTMLButtonElement>(null);
  const profile = useMemo(() => forecastProfile(cfg, p), [cfg, p]);
  const gauge = liftGauge(cfg, p);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); bar.current?.focus(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  /** Разница с исходным полётом. Считаем по округлённым числам: тогда она сходится с тем, что видно на экране. */
  const diff = (now: number, was: number, digits: number, show: (v: number) => string) => {
    const d = Number(now.toFixed(digits)) - Number(was.toFixed(digits));
    if (Math.abs(d) < 10 ** -digits / 2) return t('fc.same');
    return `${d > 0 ? '↑' : '↓'} ${show(Math.abs(d))}`;
  };
  const withUnit = (digits: number, unit: string) => (v: number) => `${fmt(v, digits, lang)} ${unit}`;
  const fly = (s: string) => (p.canFly ? s : '—');
  const flyDiff = (s: string) => (p.canFly ? s : '');
  const hardLanding = p.canFly && Number(p.landingSpeed.toFixed(1)) > HARD_LANDING_MS;

  const stats: Stat[] = [
    {
      id: 'alt', label: t('set.f.burst'), value: fly(fmt(p.burstAltitude / 1000, 1, lang)), unit: t('u.km'),
      diff: flyDiff(diff(p.burstAltitude / 1000, BASE.burstAltitude / 1000, 1, withUnit(1, t('u.km')))), bad: gauge.zone === 'early',
    },
    {
      id: 'drift', label: t('fc.drift'), value: fly(fmt(p.driftKm, 0, lang)), unit: t('u.km'),
      diff: flyDiff(diff(p.driftKm, BASE.driftKm, 0, withUnit(0, t('u.km')))),
    },
    {
      id: 'time', label: t('set.f.time'), value: fly(fmtDur(p.flightTimeS, lang)), unit: '',
      diff: flyDiff(diff(p.flightTimeS / 60, BASE.flightTimeS / 60, 0, (m) => fmtDur(m * 60, lang))),
    },
    {
      id: 'land', label: t('fc.landing'), value: fly(fmt(p.landingSpeed, 1, lang)), unit: t('u.ms'),
      diff: flyDiff(diff(p.landingSpeed, BASE.landingSpeed, 1, withUnit(1, t('u.ms')))), bad: hardLanding,
    },
  ];

  const lack = t('fc.no.lack', { g: fmt(Math.ceil(MIN_LIFT_G - p.freeLiftG), 0, lang) });
  const warnings = [
    gauge.zone === 'low' && t('fc.w.low'),
    gauge.zone === 'early' && t('fc.w.early', { km: EARLY_BURST_KM }),
    hardLanding && t('fc.w.landing'),
  ].filter((w): w is string => !!w);

  // для программы чтения с экрана — весь прогноз одной фразой, и только когда ползунок остановился
  const say = p.canFly
    ? [t('set.f.sentence', { alt: fmt(p.burstAltitude / 1000, 1, lang), drift: fmt(p.driftKm, 0, lang), time: fmtDur(p.flightTimeS, lang) }).replace(/\[\[|\]\]/g, ''), ...warnings].join(' ')
    : `${t('fc.no')}. ${lack}. ${warnings.join(' ')}`;
  const [spoken, setSpoken] = useState('');
  const first = useRef(say);
  useEffect(() => {
    if (say === first.current) return;
    first.current = '';
    const id = window.setTimeout(() => setSpoken(say), 700);
    return () => window.clearTimeout(id);
  }, [say]);

  const number = (s: Stat) => <><Flash text={s.value} />{s.unit && p.canFly && <small>{s.unit}</small>}</>;
  const zones: LiftZone[] = ['low', 'ok', 'early'];

  return (
    <aside className={`fc dark ${open ? 'is-open' : ''}`} aria-label={t('fc.title')}>
      <div id={bodyId} className="fc-body">
        <h2>{t('fc.title')}</h2>
        <MiniProfile profile={profile} base={BASE_PROFILE} groundKm={cfg.groundElevation / 1000} t={t}
          rate={p.canFly ? `${fmt(p.ascentRate0, 1, lang)} ${t('u.ms')}` : ''} />
        <p className="fc-key"><i aria-hidden="true" />{t('fc.base')}</p>

        {/* не взлетит — вместо четырёх пустых ячеек одна надпись; ячейки держат место, чтобы панель не прыгала */}
        <div className="fc-main">
          <dl className={`fc-stats ${p.canFly ? '' : 'is-off'}`}>
            {stats.map((s) => (
              <div key={s.id} className={s.bad ? 'bad' : ''} data-stat={s.id}>
                <dt>{s.label}</dt>
                <dd>{number(s)}</dd>
                <dd className="fc-diff">{s.diff}</dd>
              </div>
            ))}
          </dl>
          {!p.canFly && <p className="fc-no"><b>{t('fc.no')}</b>{lack}</p>}
        </div>

        <div className="fc-lift">
          <p>{t('fc.lift')} <span><Flash text={`${fmt(p.freeLiftG, 0, lang)} ${t('u.g')}`} /> <em>{diff(p.freeLiftG, BASE.freeLiftG, 0, withUnit(0, t('u.g')))}</em></span></p>
          <div className="lift-track" aria-hidden="true">
            {zones.map((z) => <i key={z} className={`z-${z}`} />)}
            <b style={{ left: `${gauge.pos}%` }} />
          </div>
          <ul className="lift-zones">
            {zones.map((z) => <li key={z} className={`z-${z} ${z === gauge.zone ? 'on' : ''}`} aria-current={z === gauge.zone || undefined}>{t(`fc.z.${z}`)}</li>)}
          </ul>
        </div>

        <div className="fc-warn">
          {warnings.length ? warnings.map((w) => <p key={w} className="alert bad">{w}</p>) : <p className="fc-fine">{t('fc.fine')}</p>}
        </div>
      </div>

      {/* телефон: полоска снизу */}
      <button ref={bar} type="button" className="fc-bar" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen((v) => !v)}>
        {p.canFly && warnings.length > 0 && !open && <span className="fc-bar-warn">{warnings[0]}</span>}
        {!p.canFly && <span className="fc-bar-no"><b>{t('fc.no')}</b>{lack}</span>}
        {p.canFly && stats.slice(0, 2).map((s) => (
          <span key={s.id} className={`fc-bar-stat ${s.bad ? 'bad' : ''}`}>
            <span>{t(s.id === 'alt' ? 'fc.bar.alt' : 'fc.bar.drift')}</span>
            <span className="fc-bar-num">{number(s)}{s.diff !== t('fc.same') && <em>{s.diff}</em>}</span>
          </span>
        ))}
        <ChevronUp size={24} aria-hidden="true" />
        <span className="sr-only">{t(open ? 'fc.close' : 'fc.open')}</span>
      </button>
      <p className="sr-only" role="status">{spoken}</p>
    </aside>
  );
}
