import { useDeferredValue, useMemo } from 'react';
import type { Sim } from '../hooks/useSimulation';
import { fmt, fmtTime, useT, type Key } from '../i18n';
import { FAULT_IDS } from '../sim/engine';
import { capacityFactor } from '../sim/power';
import { chartRows } from '../sim/series';
import { coldPhrase, marginPhrase, rssiPhrase } from '../lib/plain';
import { TimeChart } from './Lazy';
import { PreLaunch } from './PreLaunch';
import { BatteryPic, CardPic, LinkPic } from './systems/Pictures';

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
  // графики в полёте — раз в секунду, как на «Полёте» (см. FlightPage.tsx)
  const chartTick = sim.running ? Math.floor(version / 6) : version;
  // обновление графиков — низкоприоритетное: React раскладывает его между кадрами и не держит анимации
  const rows = useDeferredValue(useMemo(() => chartRows(engine.log), [engine, chartTick])); // eslint-disable-line react-hooks/exhaustive-deps
  const b = engine.battery;
  const c = engine.counters;
  const link = engine.link;
  if (engine.phase === 'prelaunch') return <div className="page systems"><PreLaunch sim={sim} text={t('pre.systems')} /></div>;

  // потребители — от самого «прожорливого» к самому скромному
  const loads = [...engine.loads].sort((x, y) => y.ma - x.ma);
  const maxLoad = Math.max(loads[0]?.ma ?? 0, 1);
  const totalLoad = loads.reduce((s, l) => s + l.ma, 0);
  const cap = capacityFactor(engine.tInt);
  const linkOk = link.inSight && link.per < 0.5 && !engine.faults.radio && b.alive;
  const lost = c.packetsSent - c.packetsReceived;
  const expected = engine.t;
  const sdPct = expected ? (c.sdRecords / expected) * 100 : 0;
  const radioPct = c.packetsSent ? (c.packetsReceived / Math.max(1, Math.floor(expected / engine.cfg.telemetryIntervalS))) * 100 : 0;
  // карта «заполняется» относительно того, сколько записей даст весь полёт (одна запись в секунду)
  const sdPlanned = Math.max(1, Math.round(sim.prediction.flightTimeS));
  const sdBroken = engine.faults.sd || !b.alive;

  return (
    <div className="page systems">
      <section className="panel">
        <h2>{t('sys.power')}</h2>
        {!b.alive && <div className="alert bad">✕ {t('sys.batteryDead')}</div>}
        <div className="pic-row" role="img" aria-label={`${t('sys.soc')} ${fmt(b.soc * 100, 0, lang)} %`}>
          <BatteryPic soc={b.soc} cold={engine.tInt < 0} dead={!b.alive} />
          <div className="pic-text">
            <b>{fmt(b.soc * 100, 0, lang)} %</b>
            <span>{t(coldPhrase(cap))}</span>
            <small>{fmt(engine.tInt, 0, lang)} °C {t('sys.inBox')}</small>
          </div>
        </div>
        <h3>{t('sys.consumers')}</h3>
        <div className="bars">
          {loads.map((l) => (
            <div className="bar-row" key={l.id}>
              <span>{t(`sys.c.${l.id}` as Key)}</span>
              <div className="bar-track"><div className="bar-fill" style={{ width: `${(l.ma / maxLoad) * 100}%` }} /></div>
              <b>{fmt(l.ma, 0, lang)} {t('u.ma')}</b>
            </div>
          ))}
        </div>
        <details className="more">
          <summary>{t('sys.more')}</summary>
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
      </section>

      <section className="panel">
        <h2>{t('sys.radio')}</h2>
        <LinkPic ok={linkOk} distance={`${fmt(link.distanceKm, 0, lang)} ${t('u.km')}`} sat={t('sys.sat')} ground={t('sys.ground')} />
        <p className={`plain ${linkOk ? '' : 'bad'}`}>
          {linkOk ? t(rssiPhrase(link.rssi, true)) : link.inSight ? t('sys.linkBad') : t('sys.linkHorizon')}
          <small title={t('sys.rssi')}>{fmt(link.rssi, 0, lang)} {t('u.dbm')}{linkOk ? ` · ${t(marginPhrase(link.marginDb))}` : ''}</small>
        </p>
        <div className="counters">
          <div><b>{c.packetsSent}</b><span>{t('sys.sent')}</span></div>
          <div><b>{c.packetsReceived}</b><span>{t('sys.received')}</span></div>
          <div className={lost > 0 ? 'bad' : ''}><b>{lost}</b><span>{t('sys.lost')}</span></div>
        </div>
        <details className="more">
          <summary>{t('sys.more')}</summary>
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
      </section>

      <section className="panel">
        <h2>{t('sys.sd')}</h2>
        {sdBroken && <div className="alert bad">✕ {engine.faults.sd ? t('sys.sdFail') : t('sys.batteryDead')}</div>}
        <div className="pic-row">
          <CardPic fill={c.sdRecords / sdPlanned} failed={sdBroken} />
          <div className="pic-text">
            <b>{fmt(c.sdRecords, 0, lang)}</b>
            <span>{t('sys.sdCount')}</span>
            <small>{t('sys.sdOf', { n: fmt(sdPlanned, 0, lang) })}</small>
          </div>
        </div>
        <p className="muted">{t('sys.sdWhy')}</p>
        <details className="more">
          <summary>{t('sys.more')}</summary>
          <div className="kv-grid">
            <Row k={t('sys.sdSize')} v={`${fmt(c.sdBytes / 1024, 1, lang)} ${t('u.kb')}`} />
            <Row k={t('sys.sdBuffer')} v={String(c.sdRecords - c.sdFlushed)} />
            <Row k={t('sys.sdLost')} v={String(c.sdLost + (engine.t - c.samples))} />
            <Row k={t('sys.sdVsRadio')} v={`${fmt(sdPct, 1, lang)} % / ${fmt(radioPct, 1, lang)} %`} />
          </div>
        </details>
      </section>

      <section className="panel span2 breakit">
        <h2>{t('sys.faults')}</h2>
        <p className="lead">{t('fault.hint')}</p>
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
      </section>

      <section className="panel">
        <h2>{t('sys.events')}</h2>
        <EventLog sim={sim} limit={12} />
      </section>
    </div>
  );
}
