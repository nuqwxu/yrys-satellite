import { useMemo } from 'react';
import { workPages } from '../content/workPages';
import type { Sim } from '../hooks/useSimulation';
import { fmt, fmtDur, fmtTime, useT, type Key } from '../i18n';
import { buildReport, downloadText, framesToCsv, sdLogToCsv } from '../sim/report';
import { engineDataset } from '../sim/dataset';
import { PreLaunch } from './PreLaunch';
import { EventLog } from './SystemsPage';
import './pages/report.css';

export function ReportPage({ sim }: { sim: Sim }) {
  const { t, lang } = useT();
  const copy = workPages[lang];
  const { engine, version, cfg } = sim;
  const r = useMemo(() => buildReport(engine), [engine, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const started = engine.phase !== 'prelaunch';
  const done = engine.finished;
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const row = (k: Key, v: string) => (
    <tr key={k}><td>{t(k)}</td><td className="num">{v}</td></tr>
  );
  const n = (v: number | null, d: number, unit: string) => (v === null ? '—' : `${fmt(v, d, lang)} ${unit}`);
  const passedCount = r.objectives.filter((o) => o.passed).length;

  if (!started) return <div className="page report-work"><PreLaunch sim={sim} text={t('pre.report')} /></div>;

  // рассказ о полёте собирается из результатов; предложения без данных пропускаются
  const story: string[] = [t(done ? 'rep.n.dur' : 'rep.n.durNow', { v: fmtDur(r.durationS, lang) })];
  story.push(t('rep.n.alt', { v: fmt(r.maxAltitude / 1000, 1, lang) }));
  if (r.minTempExt !== null) story.push(t('rep.n.cold', { v: fmt(r.minTempExt, 0, lang) }));
  if (r.packetsSent > 0) story.push(t('rep.n.radio', { v: fmt(100 - r.packetLoss, 0, lang), s: fmt(Math.min(100, r.sdCoverage), 0, lang) }));
  if (done && r.landingSpeed !== null) story.push(t('rep.n.land', { v: fmt(r.landingSpeed, 1, lang), d: fmt(r.driftKm, 0, lang) }));
  if (done) story.push(engine.battery.alive ? t('rep.n.power', { v: fmt(r.socEnd, 0, lang) }) : t('rep.n.dead'));
  if (done) story.push(t('rep.n.score', { a: passedCount, b: r.objectives.length }));

  // Оставляем старт, точку максимума и последнюю точку при прореживании профиля.
  const step = Math.max(1, Math.ceil(engine.log.length / 240));
  const pts = [{ t: 0, alt: cfg.groundElevation }, ...engine.log.filter((e, i) =>
    i % step === 0 || i === engine.log.length - 1 || e.alt === r.maxAltitude)];
  const tMax = Math.max(1, r.durationS);
  const aMax = Math.max(1, r.maxAltitude - cfg.groundElevation);
  const xAt = (sec: number) => (sec / tMax) * 1000;
  const yAt = (alt: number) => 285 - (Math.max(0, alt - cfg.groundElevation) / aMax) * 255;
  const line = pts.map((e, i) => `${i ? 'L' : 'M'}${xAt(e.t).toFixed(1)} ${yAt(e.alt).toFixed(1)}`).join('');
  const latest = pts[pts.length - 1];
  const tropoY = cfg.groundElevation < 11000 && r.maxAltitude >= 11000 ? yAt(11000) : null;

  return (
    <div className="page report-work">
      <section className={`report-result dark ${done ? 'is-complete' : 'is-interim'}`} aria-labelledby="report-state">
        <header className="report-result-heading">
          <p>{t('sim.badge')} · {t('rep.sign.team')} · {new Date().toLocaleDateString(lang === 'ru' ? 'ru-RU' : 'en-GB')}</p>
          <h2 id="report-state">{done ? copy.result : copy.interim}</h2>
          <dl className="report-score">
            <dt>{done ? copy.goals : copy.goalsNow}</dt>
            <dd>{passedCount} <small>/ {r.objectives.length}</small></dd>
          </dl>
        </header>
        <figure className="result-profile">
          <figcaption>{copy.profile} · {t('u.km')}</figcaption>
          <div className="result-plot" role="img" aria-label={`${t('ch.altitude')}. ${t('rep.maxAlt')}: ${n(r.maxAltitude / 1000, 1, t('u.km'))}. ${t('rep.duration')}: ${fmtDur(r.durationS, lang)}`}>
            <svg viewBox="0 0 1000 285" preserveAspectRatio="none" aria-hidden="true">
              {tropoY !== null && <path className="result-guide" d={`M0 ${tropoY}H1000`} />}
              <path className="result-area" d={`${line}L${xAt(latest.t)} 285L0 285Z`} />
              <path className="result-trace" d={line} />
              <path className="result-axis" d="M0 285H1000" />
            </svg>
            {tropoY !== null && <span className="result-guide-label" style={{ top: `${tropoY / 285 * 100}%` }}>11 {t('u.km')}</span>}
            {!done && <span className="result-now" style={{ left: `${xAt(latest.t) / 10}%`, top: `${yAt(latest.alt) / 285 * 100}%` }} />}
          </div>
          <div className="result-time"><span>T+0</span><span>{fmtDur(r.durationS, lang)}</span></div>
        </figure>
        <dl className="result-facts">
          <div><dt>{t('rep.maxAlt')}</dt><dd>{fmt(r.maxAltitude / 1000, 1, lang)} <small>{t('u.km')}</small></dd></div>
          <div><dt>{t('rep.minTempExt')}</dt><dd>{r.minTempExt === null ? '—' : fmt(r.minTempExt, 0, lang)} <small>°C</small></dd></div>
          <div><dt>{t('rep.drift')}</dt><dd>{fmt(r.driftKm, 0, lang)} <small>{t('u.km')}</small></dd></div>
          <div><dt>{t('rep.radio')}</dt><dd>{r.packetsSent ? fmt(100 - r.packetLoss, 0, lang) : '—'} <small>%</small></dd></div>
        </dl>
        <ul className="result-objectives" aria-label={t('rep.objectives')}>
          {r.objectives.map((o) => {
            const state = o.passed ? 'passed' : done ? 'failed' : 'pending';
            return (
              <li key={o.id} className={state}>
                <span>{t(`rep.o.${o.id}` as Key)}</span>
                <b>{lang === 'ru' ? o.value.replace('.', ',').replace('km', 'км').replace('m/s', 'м/с') : o.value}</b>
                <em>{t(`rep.${state}` as Key)}</em>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="panel wide result-summary">
        <h2>{t('rep.title')}</h2>
        <p>{story.join(' ')}</p>
      </section>

      <section className="panel">
        <h2>{t('rep.flight')}</h2>
        <table><tbody>
          {row('rep.duration', fmtTime(r.durationS))}
          {row('rep.maxAlt', n(r.maxAltitude, 0, t('u.m')))}
          {row('rep.ascentTime', r.ascentTimeS === null ? '—' : fmtTime(r.ascentTimeS))}
          {row('rep.meanAscent', n(r.meanAscentRate, 1, t('u.ms')))}
          {row('rep.landingSpeed', n(r.landingSpeed, 1, t('u.ms')))}
          {row('rep.drift', n(r.driftKm, 1, t('u.km')))}
          {row('rep.landingPoint', done ? `${fmt(r.landingLat, 4, lang)}°, ${fmt(r.landingLon, 4, lang)}°` : '—')}
        </tbody></table>
      </section>

      <section className="panel">
        <h2>{t('rep.science')}</h2>
        <table><tbody>
          {row('rep.minTempExt', n(r.minTempExt, 1, '°C'))}
          {row('rep.minPressure', n(r.minPressure, 1, t('u.hpa')))}
          {row('rep.minHumidity', n(r.minHumidity, 1, '%'))}
          {row('rep.minTempInt', n(r.minTempInt, 1, '°C'))}
          {row('rep.samples', String(r.samples))}
          {row('rep.sd', `${r.sdRecords} (${fmt(r.sdCoverage, 1, lang)} %) · ${fmt(r.sdBytes / 1024, 0, lang)} ${t('u.kb')}`)}
          {row('rep.radio', `${r.packetsReceived} / ${r.packetsSent}`)}
        </tbody></table>
      </section>

      <section className="panel">
        <h2>{t('rep.systems')}</h2>
        <table><tbody>
          {row('rep.loss', `${fmt(r.packetLoss, 1, lang)} %`)}
          {row('rep.maxDist', n(r.maxDistanceKm, 1, t('u.km')))}
          {row('rep.minRssi', n(r.minRssi, 0, t('u.dbm')))}
          {row('rep.socEnd', `${fmt(r.socEnd, 0, lang)} %`)}
          {row('rep.minV', n(r.minVoltage, 2, t('u.v')))}
          {row('rep.energy', n(r.energyWh, 2, t('u.wh')))}
          {row('rep.faults', String(r.faultEvents))}
        </tbody></table>
      </section>

      <section className="panel">
        <h2>{t('rep.config')}</h2>
        <table><tbody>
          {row('set.balloonType', t('set.balloonOpt', { m: cfg.balloonMassG, d: fmt(cfg.burstDiameterM, 2, lang) }))}
          {row('set.heliumM3', `${fmt(cfg.heliumM3, 2, lang)} ${t('u.m3')}`)}
          {row('set.payloadMassG', `${cfg.payloadMassG} ${t('u.g')}`)}
          {row('set.parachuteDiameterM', `${fmt(cfg.parachuteDiameterM, 2, lang)} ${t('u.m')}`)}
          {row('set.batteryMah', `${cfg.batteryMah} ${t('u.mah')}`)}
          {row('set.txPowerDbm', `${cfg.txPowerDbm} ${t('u.dbm')} · SF${cfg.spreadingFactor}`)}
          {row('set.seed', String(cfg.seed))}
        </tbody></table>
      </section>

      <section className="panel wide">
        <h2>{t('rep.events')}</h2>
        <EventLog sim={sim} />
      </section>

      <section className="panel wide report-foot">
        <div className="report-actions">
          <h2>{t('rep.files')}</h2>
          <button className="btn" onClick={() => downloadText(`yrys_SIMULATION_sd_log_${stamp}.csv`, sdLogToCsv(engine.log))}>{t('rep.exportSd')}</button>
          <button className="btn" onClick={() => downloadText(`yrys_SIMULATION_radio_${stamp}.csv`, framesToCsv(engine.received, 'SIMULATION'))}>{t('rep.exportRadio')}</button>
          <button className="btn" onClick={() => downloadText(`yrys_SIMULATION_dataset_${stamp}.json`, JSON.stringify(engineDataset(engine), null, 1), 'application/json')}>{t('rep.exportJson')}</button>
          <button className="btn ghost" onClick={() => window.print()}>{t('rep.print')}</button>
        </div>
        {/* Пометка сохраняется и в печатной версии. */}
        <p className="sim-stamp">{t('sim.badge')}. {t('sim.note')}.</p>
        <dl className="sign">
          <div><dt>{t('rep.sign.team')}</dt><dd className="sign-line" aria-label={t('rep.sign.line')} /></div>
        </dl>
      </section>
    </div>
  );
}
