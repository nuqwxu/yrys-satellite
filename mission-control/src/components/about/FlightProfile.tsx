import { useState, type CSSProperties } from 'react';
import type { AboutText } from '../../content/about';
import { VISUALS } from '../../content/visuals';
import { fmt, fmtDur, fmtTime, type Lang } from '../../i18n';
import { altitudeOnProfile, type FlightFacts } from '../../lib/flightFacts';
import './story.css';

/** Весь полёт одной кривой: высота от времени. Наведите или ведите ползунок — покажет высоту в любой момент. */
export function FlightProfile({ c, facts, lang, u }: {
  c: AboutText['stats']; facts: FlightFacts; lang: Lang; u: { km: string; ms: string };
}) {
  const copy = VISUALS[lang];
  const [time, setTime] = useState<number | null>(null);
  const [preview, setPreview] = useState<number | null>(null);
  const T = facts.flightTimeS;
  const ceiling = facts.peak.km * 1.08;
  const X = (t: number) => t / T * 1000;
  const Y = (km: number) => 400 - km / ceiling * 400;
  const line = facts.profile.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(2)} ${Y(p.km).toFixed(2)}`).join('');
  const ticks = [0, 10, 20, 30, 40, 50].filter((level) => level < ceiling);
  const selected = Math.min(T, time ?? facts.peak.t);
  const inspected = preview ?? selected;
  const height = altitudeOnProfile(facts.profile, inspected);
  const describe = (t: number, km: number) => `${fmtTime(t)}, ${fmt(km, 2, lang)} ${u.km}`;
  const say = describe(inspected, height);
  const at = (t: number, km: number) => ({ left: `${X(t) / 10}%`, top: `${Y(km) / 4}%` });

  return (
    <section className="yrys-profile wrap" aria-label={copy.altitude}>
      <header className="yrys-profile-summary">
        <div><p>{copy.sim}</p><h2><b>{fmt(facts.peak.km, 1, lang)}</b> {u.km}</h2><p>{copy.peak} {copy.amsl}</p></div>
        <dl>
          <div><dt>{c.rate}</dt><dd>{fmt(facts.ascentRate, 1, lang)} <small>{u.ms}</small></dd></div>
          <div><dt>{c.time}</dt><dd>{fmtDur(T, lang)}</dd></div>
        </dl>
      </header>
      <figure>
        <div className="yrys-profile-plot" onPointerMove={(event) => {
          if (event.pointerType !== 'mouse') return;
          const bounds = event.currentTarget.getBoundingClientRect();
          setPreview(Math.round(T * Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width))));
        }} onPointerLeave={() => setPreview(null)}
          onPointerDown={(event) => {
            const bounds = event.currentTarget.getBoundingClientRect();
            setTime(Math.round(T * Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width))));
            setPreview(null);
          }}>
          <svg viewBox="0 0 1000 400" preserveAspectRatio="none" aria-hidden="true">
            {ticks.map((level) => <path key={level} className="yrys-profile-rule" d={`M0 ${Y(level)}H1000`} />)}
            <path className="yrys-profile-fill" d={`${line}L1000 400H0Z`} />
            <path className="yrys-profile-line" d={line} />
          </svg>
          {ticks.map((level) => <span key={level} className="yrys-profile-tick" style={{ top: `${Y(level) / 4}%` }}>{level} {u.km}</span>)}
          <i className="yrys-profile-burst-tick" style={{ left: `${X(facts.burstTimeS) / 10}%` }} aria-hidden="true" />
          <span className="yrys-profile-peak" style={at(facts.peak.t, facts.peak.km)} aria-hidden="true">
            <svg viewBox="0 0 20 20">
              <path d="m10 1 8 4.5v9L10 19l-8-4.5v-9z" fill="#ffd02e" stroke="#0e1620" strokeWidth="1.2" />
              <path d="m2 5.5 8-4.5 8 4.5-8 4.5z" fill="#ffe888" />
              <path d="m10 10 8-4.5v9L10 19z" fill="#dbae25" />
              <path d="M2 5.5 10 10l8-4.5M10 10v9" fill="none" stroke="#0e1620" strokeWidth="1.1" />
            </svg>
          </span>
          {(time !== null || preview !== null) && <i className="yrys-profile-cursor" style={at(inspected, height)} aria-hidden="true" />}
        </div>
        <div className={`yrys-profile-axis ${facts.burstTimeS / T < .18 || facts.burstTimeS / T > .82 ? 'is-crowded' : ''}`}>
          {[{ name: copy.launch, t: 0 }, { name: copy.burst, t: facts.burstTimeS }, { name: copy.landing, t: T }].map(({ name, t }) => (
            <span key={name} style={{ '--axis-x': `${X(t) / 10}%` } as CSSProperties}>{name}<small>{fmtTime(t)}</small></span>
          ))}
        </div>
        <figcaption className="yrys-profile-caption">
          <label>{copy.time}
            <input type="range" min="0" max={T} step="1" value={selected} aria-valuetext={describe(selected, altitudeOnProfile(facts.profile, selected))}
              onChange={(event) => { setPreview(null); setTime(event.currentTarget.valueAsNumber); }} />
          </label>
          <output>{say}</output>
        </figcaption>
      </figure>
      <p className="fine">{c.note}</p>
    </section>
  );
}
