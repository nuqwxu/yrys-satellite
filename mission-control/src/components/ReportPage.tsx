import { useMemo } from 'react';
import type { Sim } from '../hooks/useSimulation';
import { fmt, fmtDur, fmtTime, useT, type Key } from '../i18n';
import { buildReport, downloadText, framesToCsv, sdLogToCsv } from '../sim/report';
import { PreLaunch } from './PreLaunch';
import { EventLog } from './SystemsPage';

export function ReportPage({ sim }: { sim: Sim }) {
  const { t, lang } = useT();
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

  if (!started) return <div className="page report"><PreLaunch sim={sim} text={t('pre.report')} /></div>;

  // рассказ о полёте собирается из результатов; предложения без данных пропускаются
  const story: string[] = [t(done ? 'rep.n.dur' : 'rep.n.durNow', { v: fmtDur(r.durationS, lang) })];
  story.push(t('rep.n.alt', { v: fmt(r.maxAltitude / 1000, 1, lang) }));
  if (r.minTempExt !== null) story.push(t('rep.n.cold', { v: fmt(r.minTempExt, 0, lang) }));
  if (r.packetsSent > 0) story.push(t('rep.n.radio', { v: fmt(100 - r.packetLoss, 0, lang), s: fmt(Math.min(100, r.sdCoverage), 0, lang) }));
  if (done && r.landingSpeed !== null) story.push(t('rep.n.land', { v: fmt(r.landingSpeed, 1, lang), d: fmt(r.driftKm, 0, lang) }));
  if (done) story.push(engine.battery.alive ? t('rep.n.power', { v: fmt(r.socEnd, 0, lang) }) : t('rep.n.dead'));
  if (done) story.push(t('rep.n.score', { a: passedCount, b: r.objectives.length }));

  return (
    <div className="page report">
      <section className="panel wide report-head">
        <h2>{t('rep.title')}</h2>
        <p className="story">{story.join(' ')}</p>
      </section>

      <section className="panel wide">
        <h2>{t('rep.objectives')}</h2>
        <ul className="checklist">
          {r.objectives.map((o) => {
            const state = o.passed ? 'passed' : done ? 'failed' : 'pending';
            return (
              <li key={o.id} className={state}>
                <span>{t(`rep.o.${o.id}` as Key)}</span>
                <b>{lang === 'ru' ? o.value.replace('.', ',').replace('km', 'км').replace('m/s', 'м/с') : o.value}</b>
                <em className="stamp">{t(`rep.${state}` as Key)}</em>
              </li>
            );
          })}
        </ul>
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

      <section className="panel span2">
        <h2>{t('rep.events')}</h2>
        <EventLog sim={sim} />
      </section>

      <section className="panel wide report-foot">
        <div className="report-actions">
          <h2>{t('rep.files')}</h2>
          <button className="btn" onClick={() => downloadText(`yrys_SIMULATION_sd_log_${stamp}.csv`, sdLogToCsv(engine.log))}>{t('rep.exportSd')}</button>
          <button className="btn" onClick={() => downloadText(`yrys_SIMULATION_radio_${stamp}.csv`, framesToCsv(engine.received, 'SIMULATION'))}>{t('rep.exportRadio')}</button>
          <button className="btn ghost" onClick={() => window.print()}>{t('rep.print')}</button>
        </div>
        {/* единственная пометка о симуляции в отчёте; в CSV она стоит в каждой строке */}
        <p className="sim-stamp">{t('sim.badge')}. {t('sim.note')}.</p>
        <dl className="sign">
          <div><dt>{t('rep.sign.date')}</dt><dd>{new Date().toLocaleDateString(lang === 'ru' ? 'ru-RU' : 'en-GB')}</dd></div>
          <div><dt>{t('rep.sign.team')}</dt><dd className="sign-line" aria-label={t('rep.sign.line')} /></div>
        </dl>
      </section>
    </div>
  );
}
