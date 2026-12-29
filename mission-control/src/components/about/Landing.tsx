import type { CSSProperties } from 'react';
import snapshot from '../../assets/landing/sentinel-2025-05-05.jpg';
import { LANDING, onSnapshot } from '../../content/landing';
import { fmt, fmtDur, makeT, type Lang } from '../../i18n';
import type { FlightFacts } from '../../lib/flightFacts';
import './landing.css';

/** Посадка: неподвижный снимок этого места из космоса, поверх него путь спутника из журнала симуляции в тех же координатах. */
export function Landing({ facts, lang }: { facts: FlightFacts; lang: Lang }) {
  const c = LANDING[lang];
  const t = makeT(lang);
  const { log } = facts;
  const last = log[log.length - 1];
  const land = onSnapshot(last.lat, last.lon);
  const inside = land.x > .02 && land.x < .98 && land.y > .05 && land.y < .95;
  const path = log.filter((r, i) => i % 20 === 0 || r === last).map((r) => onSnapshot(r.lat, r.lon));
  return (
    <section className="yrys-landing" style={{ '--x': inside ? land.x : .5, '--y': land.y } as CSSProperties}>
      <div className="yrys-landing-copy">
        <h2 className="about-title">{c.title}</h2>
        <p>{c.distance.replace('{distance}', `${fmt(facts.driftKm, 0, lang)}\u00a0${t('u.km')}`)} {c.speed.replace('{speed}', `${fmt(facts.landingSpeed, 1, lang)}\u00a0${t('u.ms')}`)} {c.duration.replace('{duration}', fmtDur(facts.flightTimeS, lang))}</p>
      </div>
      <div className="yrys-landing-frame">
        <div className="yrys-landing-map">
          <img src={snapshot} width={2000} height={1200} alt={c.alt} loading="lazy" decoding="async" />
          {inside && (
            <>
              <svg viewBox="0 0 1000 600" aria-hidden="true">
                {['yrys-landing-halo', 'yrys-landing-path'].map((name) => (
                  <polyline key={name} className={name} points={path.map((p) => `${(p.x * 1000).toFixed(1)},${(p.y * 600).toFixed(1)}`).join(' ')} />
                ))}
              </svg>
              <span className={`yrys-landing-point${land.x > .8 ? ' is-left' : ''}`}><b>{c.point}</b></span>
            </>
          )}
        </div>
        <span className="yrys-landing-scale" aria-hidden="true">{c.scale}</span>
      </div>
      <p className="yrys-landing-note">{c.source} {inside ? c.path : c.outside}</p>
    </section>
  );
}
