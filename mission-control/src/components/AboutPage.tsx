import { ArrowRight, Database, RadioTower, Thermometer, User } from 'lucide-react';
import { PHOTOS, TEAM } from '../content/about';
import type { Sim } from '../hooks/useSimulation';
import { fmt, fmtTime, useT } from '../i18n';
import { HARDWARE_DOC } from './modelsDoc';

/** Схема полёта: подъём → разрыв → спуск. Высота по вертикали условная. */
function FlightScheme({ burstKm }: { burstKm: string }) {
  const { t } = useT();
  return (
    <svg className="scheme" viewBox="0 0 720 320" role="img" aria-label={t('about.scheme.title')}>
      <rect x="0" y="0" width="720" height="150" className="scheme-strato" />
      <line x1="0" y1="150" x2="720" y2="150" className="scheme-layer" />
      <text x="16" y="28" className="scheme-cap">{t('about.scheme.strato')}</text>
      <text x="16" y="174" className="scheme-cap">{t('about.scheme.tropo')}</text>
      <line x1="0" y1="282" x2="720" y2="282" className="scheme-ground" />
      <path d="M90 282 C 170 250, 260 120, 350 52" className="scheme-path" />
      <path d="M350 52 C 430 150, 520 240, 630 282" className="scheme-path scheme-down" />
      {/* аэростат на подъёме */}
      <g transform="translate(205 176)">
        <circle r="16" className="scheme-balloon" />
        <line y1="16" y2="34" className="scheme-line" />
        <rect x="-6" y="34" width="12" height="10" rx="2" className="scheme-sat" />
      </g>
      {/* парашют на спуске */}
      <g transform="translate(505 196)">
        <path d="M-18 0 A18 18 0 0 1 18 0 Z" className="scheme-chute" />
        <path d="M-18 0 L0 24 L18 0" className="scheme-line" fill="none" />
        <rect x="-6" y="24" width="12" height="10" rx="2" className="scheme-sat" />
      </g>
      {[
        { x: 90, y: 282, n: 1, label: t('about.scheme.1'), dy: 26, anchor: 'middle' as const },
        { x: 240, y: 150, n: 2, label: t('about.scheme.2'), dy: -14, anchor: 'end' as const, dx: -16 },
        { x: 350, y: 52, n: 3, label: `${t('about.scheme.3')} · ≈ ${burstKm}`, dy: -18, anchor: 'middle' as const },
        { x: 462, y: 150, n: 4, label: t('about.scheme.4'), dy: -14, anchor: 'start' as const, dx: 16 },
        { x: 630, y: 282, n: 5, label: t('about.scheme.5'), dy: 26, anchor: 'middle' as const },
      ].map((p) => (
        <g key={p.n}>
          <circle cx={p.x} cy={p.y} r="6" className="scheme-dot" />
          <text x={p.x + (p.dx ?? 0)} y={p.y + p.dy} textAnchor={p.anchor} className="scheme-label">{p.label}</text>
        </g>
      ))}
    </svg>
  );
}

export function AboutPage({ sim }: { sim: Sim }) {
  const { t, lang } = useT();
  const p = sim.prediction;
  const base = import.meta.env.BASE_URL;
  const burstKm = p.canFly ? `${fmt(p.burstAltitude / 1000, 0, lang)} ${t('u.km')}` : '—';
  const teamFilled = TEAM.some((m) => m.name.trim() !== '');

  return (
    <div className="page about">
      <section className="about-hero">
        <p className="eyebrow">{t('about.eyebrow')}</p>
        <h2>{t('about.title')}</h2>
        <p className="lead">{t('about.lead')}</p>
        <div className="btn-row">
          <a className="btn primary big" href="#flight">{t('about.cta')}<ArrowRight size={18} aria-hidden="true" /></a>
          <a className="btn big" href="#models">{t('about.cta2')}</a>
        </div>
        <dl className="stats">
          <div><dd>{burstKm}</dd><dt>{t('about.stat.alt')}</dt></div>
          <div><dd>{p.canFly ? fmtTime(p.flightTimeS).slice(0, 5) : '—'}</dd><dt>{t('about.stat.time')}</dt></div>
          <div><dd>{p.canFly ? `${fmt(p.driftKm, 0, lang)} ${t('u.km')}` : '—'}</dd><dt>{t('about.stat.drift')}</dt></div>
        </dl>
        <p className="muted">{t('about.stat.note')}</p>
      </section>

      <section className="panel">
        <h2>{t('about.goal.title')}</h2>
        <div className="cards3">
          {[
            { icon: Thermometer, k: 1 },
            { icon: RadioTower, k: 2 },
            { icon: Database, k: 3 },
          ].map(({ icon: Icon, k }) => (
            <article className="card" key={k}>
              <Icon size={24} strokeWidth={1.5} aria-hidden="true" />
              <h3>{t(`about.goal.${k}.t` as 'about.goal.1.t')}</h3>
              <p>{t(`about.goal.${k}.d` as 'about.goal.1.d')}</p>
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
          {HARDWARE_DOC[lang].map((h) => (
            <li key={h.part}><b>{h.part}</b><span>{h.role}</span></li>
          ))}
        </ul>
        <p className="muted">{t('about.hw.note')}</p>
      </section>

      <section className="panel">
        <h2>{t('about.team.title')}</h2>
        <ul className="team">
          {TEAM.map((m, i) => (
            <li key={i} className={m.name ? '' : 'is-empty'}>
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
          {PHOTOS.map((ph) => (
            <figure key={ph.file}>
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
