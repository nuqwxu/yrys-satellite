import { useMemo } from 'react';
import type { Sim } from '../hooks/useSimulation';
import { fmt, fmtTime, useT, type Key } from '../i18n';
import { FAULT_IDS } from '../sim/engine';
import { capacityFactor } from '../sim/power';
import { chartRows } from '../sim/series';
import { TimeChart } from './Charts';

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
  const { engine, version } = sim;
  const rows = useMemo(() => chartRows(engine.log), [engine, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const b = engine.battery;
  const c = engine.counters;
  const link = engine.link;
  const started = engine.phase !== 'prelaunch';
  const maxLoad = Math.max(...engine.loads.map((l) => l.ma), 1);
  const totalLoad = engine.loads.reduce((s, l) => s + l.ma, 0);
  const linkOk = started && link.inSight && link.per < 0.5 && !engine.faults.radio && b.alive;
  const lost = c.packetsSent - c.packetsReceived;
  const expected = engine.t;
  const sdPct = expected ? (c.sdRecords / expected) * 100 : 0;
  const radioPct = c.packetsSent ? (c.packetsReceived / Math.max(1, Math.floor(expected / engine.cfg.telemetryIntervalS))) * 100 : 0;

  return (
    <div className="page systems">
      <section className="panel">
        <h2>{t('sys.power')}</h2>
        {!b.alive && <div className="alert bad">✕ {t('sys.batteryDead')}</div>}
        <div className="meter" role="img" aria-label={`${t('sys.soc')} ${fmt(b.soc * 100, 0, lang)} %`}>
          <div className={`meter-fill ${b.soc < 0.2 ? 'low' : ''}`} style={{ width: `${b.soc * 100}%` }} />
          <span>{fmt(b.soc * 100, 1, lang)} %</span>
        </div>
        <div className="kv-grid">
          <Row k={t('sys.voltage')} v={`${fmt(b.voltage, 2, lang)} ${t('u.v')}`} />
          <Row k={t('sys.current')} v={`${fmt(b.currentMa, 0, lang)} ${t('u.ma')}`} />
          <Row k={t('sys.powerW')} v={`${fmt(b.powerW, 2, lang)} ${t('u.w')}`} />
          <Row k={t('sys.cellTemp')} v={`${fmt(engine.tInt, 1, lang)} °C`} />
          <Row k={t('sys.capacity')} v={`${fmt(capacityFactor(engine.tInt) * 100, 0, lang)} %`} />
        </div>
        <h3>{t('sys.consumers')} · Σ {fmt(totalLoad, 0, lang)}</h3>
        <div className="bars">
          {engine.loads.map((l) => (
            <div className="bar-row" key={l.id}>
              <span>{t(`sys.c.${l.id}` as Key)}</span>
              <div className="bar-track"><div className="bar-fill" style={{ width: `${(l.ma / maxLoad) * 100}%` }} /></div>
              <b>{fmt(l.ma, 1, lang)}</b>
            </div>
          ))}
        </div>
        <TimeChart title={t('ch.voltage')} data={rows} digits={3} tickDigits={2} height={150}
          series={[{ key: 'vbat', name: t('ch.voltage') }]} />
        <TimeChart title={t('ch.soc')} data={rows} digits={1} domain={[0, 100]} height={150}
          series={[{ key: 'soc', name: t('ch.soc') }]} />
      </section>

      <section className="panel">
        <h2>{t('sys.radio')}</h2>
        <div className={`alert ${!started ? '' : linkOk ? 'ok' : 'bad'}`}>
          {!started ? `• ${t('phase.prelaunch')}` : linkOk ? `✓ ${t('sys.linkOk')}` : `✕ ${link.inSight ? t('sys.linkBad') : t('sys.linkHorizon')}`}
        </div>
        <div className="kv-grid">
          <Row k={t('sys.rssi')} v={`${fmt(link.rssi, 0, lang)} ${t('u.dbm')}`} />
          <Row k={t('sys.snr')} v={`${fmt(link.snr, 1, lang)} ${t('u.db')}`} />
          <Row k={t('sys.margin')} v={`${fmt(link.marginDb, 1, lang)} ${t('u.db')}`} />
          <Row k={t('sys.per')} v={`${fmt(link.per * 100, 1, lang)} %`} />
          <Row k={t('sys.dist')} v={`${fmt(link.distanceKm, 1, lang)} ${t('u.km')}`} />
          <Row k={t('sys.elev')} v={`${fmt(link.elevationDeg, 1, lang)}°`} />
          <Row k={t('sys.horizon')} v={`${fmt(link.horizonKm, 0, lang)} ${t('u.km')}`} />
          <Row k={t('sys.airtime')} v={`${fmt(engine.airtimeS * 1000, 0, lang)} ms`} />
        </div>
        <div className="counters">
          <div><b>{c.packetsSent}</b><span>{t('sys.sent')}</span></div>
          <div><b>{c.packetsReceived}</b><span>{t('sys.received')}</span></div>
          <div className={lost > 0 ? 'bad' : ''}><b>{lost}</b><span>{t('sys.lost')}</span></div>
        </div>
        <h3>{t('sys.lastPacket')}</h3>
        <code className="packet">{engine.lastPacket || '—'}</code>
        <TimeChart title={t('ch.rssi')} data={rows} digits={0} height={150} series={[{ key: 'rssi', name: 'RSSI' }]} />
        <TimeChart title={t('ch.loss')} data={rows} digits={0} domain={[0, 100]} height={150}
          series={[{ key: 'loss', name: t('ch.loss') }]} />
      </section>

      <section className="panel">
        <h2>{t('sys.sd')}</h2>
        <div className={`alert ${!started ? '' : engine.faults.sd || !b.alive ? 'bad' : 'ok'}`}>
          {!started ? `• ${t('sys.sdIdle')}` : engine.faults.sd ? `✕ ${t('sys.sdFail')}` : !b.alive ? `✕ ${t('sys.batteryDead')}` : `✓ ${t('sys.sdOk')}`}
        </div>
        <div className="kv-grid">
          <Row k={t('sys.sdRecords')} v={String(c.sdRecords)} />
          <Row k={t('sys.sdSize')} v={`${fmt(c.sdBytes / 1024, 1, lang)} ${t('u.kb')}`} />
          <Row k={t('sys.sdBuffer')} v={String(c.sdRecords - c.sdFlushed)} />
          <Row k={t('sys.sdLost')} v={String(c.sdLost + (engine.t - c.samples))} />
          <Row k={t('sys.sdVsRadio')} v={`${fmt(sdPct, 1, lang)} % / ${fmt(radioPct, 1, lang)} %`} />
        </div>
        <p className="muted">{t('sys.sdWhy')}</p>

        <h2 className="sub">{t('sys.faults')}</h2>
        <p className="muted">{t('fault.hint')}</p>
        <div className="faults">
          {FAULT_IDS.map((id) => (
            <label key={id} className={`fault ${engine.faults[id] ? 'on' : ''}`}>
              <input type="checkbox" role="switch" checked={engine.faults[id]} onChange={(e) => sim.setFault(id, e.target.checked)} />
              <span className="switch" aria-hidden="true" />
              <span className="fault-text">
                <b>{t(`fault.${id}` as Key)}</b>
                <small>{t(`fault.${id}.d` as Key)}</small>
              </span>
            </label>
          ))}
        </div>

        <h2 className="sub">{t('sys.events')}</h2>
        <EventLog sim={sim} />
      </section>
    </div>
  );
}
