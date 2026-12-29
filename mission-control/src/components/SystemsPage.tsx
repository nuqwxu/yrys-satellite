import { useDeferredValue, useEffect, useMemo, useRef } from 'react';
import type { Sim } from '../hooks/useSimulation';
import { fmt, fmtTime, useT, type Key } from '../i18n';
import type { FaultId } from '../sim/engine';
import { capacityFactor } from '../sim/power';
import { chartRows } from '../sim/series';
import { coldPhrase, marginPhrase, rssiPhrase } from '../lib/plain';
import { TimeChart } from './Lazy';
import { PreLaunch } from './PreLaunch';
import { BatteryPic } from './systems/Pictures';
import { workPages } from '../content/workPages';
import './pages/systems.css';

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="kv">
      <span>{k}</span>
      <b>{v}</b>
    </div>
  );
}

export function EventLog({ sim, limit }: { sim: Sim; limit?: number }) {
  const { t, lang } = useT();
  const events = sim.engine.events;
  const shown = limit ? events.slice(-limit) : events;
  if (events.length === 0) return <div className="muted">{t('ev.empty')}</div>;
  return (
    <ul className="events">
      {[...shown].reverse().map((e, i) => (
        <li key={`${e.t}-${e.key}-${i}`} className={`ev-${e.level}`}>
          <time>T+{fmtTime(e.t)}</time>
          <i>{e.level === 'error' ? '✕' : e.level === 'warn' ? '!' : '•'}</i>
          <span>{t(e.key as Key, { v: (e.value ?? '').replace('.', lang === 'ru' ? ',' : '.') })}</span>
        </li>
      ))}
    </ul>
  );
}

export function SystemsPage({ sim }: { sim: Sim }) {
  const { t, lang } = useT();
  const copy = workPages[lang];
  const powerDetails = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const details = powerDetails.current;
    if (!details) return;
    const wide = window.matchMedia('(min-width: 821px)');
    const sync = () => { details.open = wide.matches; };
    sync();
    wide.addEventListener('change', sync);
    return () => wide.removeEventListener('change', sync);
  }, []);
  const { engine, version } = sim;
  // Как на странице полёта, ограничиваем частоту обновления графиков.
  const chartTick = sim.running ? Math.floor(version / 6) : version;
  const rows = useDeferredValue(useMemo(() => chartRows(engine.log), [engine, chartTick])); // eslint-disable-line react-hooks/exhaustive-deps
  const { battery: b, counters: c, link, faults, last } = engine;
  const started = engine.phase !== 'prelaunch';
  const done = engine.finished;
  const loads = [...engine.loads].sort((x, y) => y.ma - x.ma);
  const maxLoad = Math.max(loads[0]?.ma ?? 0, 1);
  const totalLoad = loads.reduce((sum, load) => sum + load.ma, 0);
  const cap = capacityFactor(engine.tInt);
  const linkOk = link.inSight && link.per < 0.5 && !faults.radio && b.alive;
  const lost = c.packetsSent - c.packetsReceived;
  const expected = engine.t;
  const sdPct = expected ? (c.sdRecords / expected) * 100 : 0;
  const radioPct = c.packetsSent ? (c.packetsReceived / Math.max(1, Math.floor(expected / engine.cfg.telemetryIntervalS))) * 100 : 0;
  const sdPlanned = Math.max(1, Math.round(sim.prediction.flightTimeS));
  const sdBroken = faults.sd || !b.alive;
  const measure = (value: number | null | undefined, digits: number, unit: string) =>
    value == null ? '—' : `${fmt(value, digits, lang)} ${unit}`;

  const radioState = !started ? t('pre.title') : !b.alive ? t('fi.hw.noPower')
    : faults.radio ? t('sys.linkBad')
      : linkOk ? t(rssiPhrase(link.rssi, true)) : t(link.inSight ? 'sys.linkBad' : 'sys.linkHorizon');
  const sdState = !started ? t('pre.title') : !b.alive ? t('fi.hw.noPower')
    : faults.sd ? t('sys.sdFail') : done ? copy.sdFinished : sim.running ? copy.sdWriting : copy.sdPaused;

  const fault = (id: FaultId, consequence: string) => (
    <>
      <label className="system-toggle">
        <input type="checkbox" role="switch" checked={faults[id]} disabled={!started || done}
          onChange={(e) => sim.setFault(id, e.target.checked)} aria-describedby={`system-impact-${id}`} />
        <span aria-hidden="true" className="system-switch" />
        <span>{t(`fault.${id}`)}</span>
      </label>
      <p id={`system-impact-${id}`} className={faults[id] ? 'system-down' : 'system-note'}>
        {faults[id] ? consequence : t(`fault.${id}.d`)}
      </p>
    </>
  );

  return (
    <div className="page systems-work">
      {!started && <PreLaunch sim={sim} text={t('pre.systems')} />}

      <section className="system-device" aria-labelledby="system-flow">
        <header className="system-heading">
          <p>{t('sim.badge')}</p>
          <h2 id="system-flow">{copy.flow}</h2>
          {started && !done && <p>{t('fault.hint')}</p>}
        </header>
        <div className="system-inputs">
          <section className="system-power">
            <h3>{t('sys.power')} · Li-ion 18650</h3>
            <strong className="system-value">{fmt(b.soc * 100, 0, lang)} <small>%</small></strong>
            <BatteryPic soc={b.soc} cold={engine.tInt < 0} dead={!b.alive} />
            <p>{t(coldPhrase(cap))} · {fmt(engine.tInt, 0, lang)}{'\u00a0'}°C {t('sys.inBox')}</p>
            {!b.alive && <p className="system-down">{t('sys.batteryDead')}</p>}
            <p className="system-feed">{copy.energy} <span aria-hidden="true">↓</span></p>
          </section>
          <section className="system-sensors">
            <h3>{copy.sensors}</h3>
            <div className="system-sensor-list">
              <div>
                {fault('bme', copy.bmeDown)}
                <p className="system-readout">{!b.alive || faults.bme ? copy.noReading :
                  [measure(last?.mTempExt, 1, '°C'), measure(last?.mPress, 1, t('u.hpa')), measure(last?.mHum, 0, '%')].join(' / ')}</p>
              </div>
              <div>
                {fault('ds', copy.dsDown)}
                <p className="system-readout">{!b.alive || faults.ds ? copy.noReading : measure(last?.mTempInt, 1, '°C')}</p>
              </div>
              <div>
                {fault('gps', copy.gpsDown)}
                <p className="system-readout">{!b.alive || faults.gps ? copy.noReading : measure(last?.mAlt, 0, t('u.m'))}</p>
              </div>
            </div>
            <p className="system-feed">{copy.toBoard} <span aria-hidden="true">↓</span></p>
          </section>
        </div>

        <div className="system-board">
          <h3>ESP32 <span>{copy.board}</span></h3>
          <p>{copy.boardRole}</p>
          <b>{started ? (b.alive ? copy.powered : t('fi.hw.noPower')) : t('pre.title')}</b>
        </div>

        <div className="system-branches">
          <h3>{copy.outputs}</h3>
          <div className="system-outcomes">
            <section className={started && !linkOk ? 'is-down' : undefined}>
              <h4>{t('sys.radio')} · LoRa</h4>
              <p className="system-state">{radioState}</p>
              <p className="system-note">{started ? measure(link.distanceKm, 0, t('u.km')) : '—'}
                {started && linkOk ? ` · ${measure(link.rssi, 0, t('u.dbm'))} · ${t(marginPhrase(link.marginDb))}` : ''}</p>
              <dl className="system-counts">
                <div><dt>{t('sys.sent')}</dt><dd>{c.packetsSent}</dd></div>
                <div><dt>{t('sys.received')}</dt><dd>{c.packetsReceived}</dd></div>
                <div><dt>{t('sys.lost')}</dt><dd>{lost}</dd></div>
              </dl>
              {fault('radio', copy.radioDown)}
            </section>
            <section className={sdBroken ? 'is-down' : undefined}>
              <h4>{t('sys.sd')} · MicroSD</h4>
              <p className="system-state">{sdState}</p>
              <p className="system-note">{t('sys.sdOf', { n: fmt(sdPlanned, 0, lang) })}</p>
              <dl className="system-counts"><div><dt>{t('sys.sdCount')}</dt><dd>{fmt(c.sdRecords, 0, lang)}</dd></div></dl>
              {fault('sd', copy.sdDown)}
            </section>
          </div>
        </div>
        <div className="system-message" role="status">
          {started && !done && !linkOk && !sdBroken && (sim.running ? copy.independent : copy.independentPaused)}
          {started && !done && linkOk && sdBroken && copy.sdOnlyDown}
        </div>
      </section>

      <section className="system-diagnostics">
        <h2>{copy.diagnostics}</h2>
        <details className="more" ref={powerDetails}>
          <summary>{t('sys.power')}</summary>
          <h4>{t('sys.consumers')}</h4>
          <div className="bars">
            {loads.map((l) => (
              <div className="bar-row" key={l.id}>
                <span>{t(`sys.c.${l.id}` as Key)}</span>
                <div className="bar-track"><div className="bar-fill" style={{ width: `${(l.ma / maxLoad) * 100}%` }} /></div>
                <b>{fmt(l.ma, 0, lang)} {t('u.ma')}</b>
              </div>
            ))}
          </div>

          <div className="kv-grid">
            <Row k={t('sys.voltage')} v={`${fmt(b.voltage, 2, lang)} ${t('u.v')}`} />
            <Row k={t('sys.current')} v={`${fmt(b.currentMa, 0, lang)} ${t('u.ma')}`} />
            <Row k={t('sys.powerW')} v={`${fmt(b.powerW, 2, lang)} ${t('u.w')}`} />
            <Row k={`Σ ${t('u.ma')}`} v={fmt(totalLoad, 0, lang)} />
            <Row k={t('sys.capacity')} v={`${fmt(cap * 100, 0, lang)} %`} />
          </div>
          <TimeChart title={t('ch.voltage')} data={rows} digits={3} tickDigits={2} height={150} series={[{ key: 'vbat', name: t('ch.voltage') }]} />
          <TimeChart title={t('ch.soc')} data={rows} digits={1} domain={[0, 100]} height={150} series={[{ key: 'soc', name: t('ch.soc') }]} />

        </details>
        <details className="more">
          <summary>{t('sys.radio')}</summary>
          <div className="kv-grid">
            <Row k={t('sys.rssi')} v={`${fmt(link.rssi, 0, lang)} ${t('u.dbm')}`} />
            <Row k={t('sys.snr')} v={`${fmt(link.snr, 1, lang)} ${t('u.db')}`} />
            <Row k={t('sys.margin')} v={`${fmt(link.marginDb, 1, lang)} ${t('u.db')}`} />
            <Row k={t('sys.per')} v={`${fmt(link.per * 100, 1, lang)} %`} />
            <Row k={t('sys.elev')} v={`${fmt(link.elevationDeg, 1, lang)}°`} />
            <Row k={t('sys.horizon')} v={`${fmt(link.horizonKm, 0, lang)} ${t('u.km')}`} />
            <Row k={t('sys.airtime')} v={`${fmt(engine.airtimeS * 1000, 0, lang)} ${t('u.msec')}`} />
          </div>
          <h3>{t('sys.lastPacket')}</h3>
          <code className="packet">{engine.lastPacket || '—'}</code>
          <TimeChart title={t('ch.rssi')} data={rows} digits={0} height={150} series={[{ key: 'rssi', name: 'RSSI' }]} />
          <TimeChart title={t('ch.loss')} data={rows} digits={0} domain={[0, 100]} height={150} series={[{ key: 'loss', name: t('ch.loss') }]} />

        </details>
        <details className="more">
          <summary>{t('sys.sd')}</summary>
          <p className="system-note">{t('sys.sdWhy')}</p>
          <div className="kv-grid">
            <Row k={t('sys.sdSize')} v={`${fmt(c.sdBytes / 1024, 1, lang)} ${t('u.kb')}`} />
            <Row k={t('sys.sdBuffer')} v={String(c.sdRecords - c.sdFlushed)} />
            <Row k={t('sys.sdLost')} v={String(c.sdLost + (engine.t - c.samples))} />
            <Row k={t('sys.sdVsRadio')} v={`${fmt(sdPct, 1, lang)} % / ${fmt(radioPct, 1, lang)} %`} />
          </div>

        </details>
      </section>

      <section className="system-log">
        <h2>{t('sys.events')}</h2>
        <EventLog sim={sim} limit={12} />
      </section>
    </div>
  );
}
