import type { AboutText } from '../../content/about';
import { fmt, fmtDur, type Lang } from '../../i18n';
import type { FlightFacts } from '../../lib/flightFacts';
import { StatCount } from './StatCount';

/**
 * Весь полёт одной линией: высота от времени из прогона симуляции. Главные цифры стоят там, где они случаются:
 * скорость — на подъёме, высота — на вершине, время — в точке посадки.
 */
export function FlightProfile({ c, facts, parts, lang, u }: {
  c: AboutText['stats']; facts: FlightFacts; parts: number; lang: Lang; u: { km: string; ms: string };
}) {
  const T = facts.flightTimeS;
  const pts = facts.profile;
  const X = (t: number) => (t / T) * 1000;
  const Y = (km: number) => 400 - (km / facts.burstKm) * 400;
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)} ${Y(p.km).toFixed(1)}`).join('');
  const peak = pts.reduce((m, p) => (p.km > m.km ? p : m), pts[0]);
  const at = (t: number, km: number) => ({ left: `${X(t) / 10}%`, top: `${Y(km) / 4}%` });
  const levels = [10, 20, 30].filter((k) => k < facts.burstKm);

  return (
    <section className="fp wrap" aria-label={c.note}>
      <div className="fp-plot">
        <svg viewBox="0 0 1000 400" preserveAspectRatio="none" aria-hidden="true">
          {levels.map((k) => <path key={k} className="fp-level" d={`M0 ${Y(k)}H1000`} />)}
          <path className="fp-area" d={`${line}L1000 400L0 400Z`} />
          <path className="fp-line" d={line} pathLength={1} />
          <path className="fp-base" d="M0 400H1000" />
        </svg>
        {levels.map((k) => <span key={k} className="fp-tick" style={{ top: `${Y(k) / 4}%` }}>{k} {u.km}</span>)}
        <i className="fp-dot" style={at(peak.t, peak.km)} />
        <i className="fp-dot fp-dot-end" style={at(T, pts[pts.length - 1].km)} />
        <dl>
          <div className="fp-fact fp-peak" style={at(peak.t, peak.km)}>
            <dd><StatCount value={facts.burstKm} format={(v) => fmt(v, 0, lang)} /><small>{u.km}</small></dd><dt>{c.alt}</dt>
          </div>
          <div className="fp-fact fp-rate" style={at(peak.t * 0.5, facts.burstKm * 0.5)}>
            <dd>{fmt(facts.ascentRate, 1, lang)}<small>{u.ms}</small></dd><dt>{c.rate}</dt>
          </div>
          <div className="fp-fact fp-time">
            <dd>{fmtDur(T, lang)}</dd><dt>{c.time}</dt>
          </div>
          <div className="fp-fact fp-parts">
            <dd>{parts}</dd><dt>{c.parts}</dt>
          </div>
        </dl>
      </div>
      <p className="fine">{c.note}</p>
    </section>
  );
}
