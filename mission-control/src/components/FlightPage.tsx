import { useDeferredValue, useMemo } from 'react';
import type { Sim } from '../hooks/useSimulation';
import { fmt, fmtDur, useT } from '../i18n';
import { rssiPhrase } from '../lib/plain';
import { chartRows, gpsSpeeds, lostPoints, trackPoints } from '../sim/series';
import { FLAG } from '../telemetry/protocol';
import { FLIGHT_TEXT } from '../content/flight';
import { ErrorBoundary } from './ErrorBoundary';
import { AtmosProfile } from './flight/AtmosProfile';
import './flight/flight.css';
import { FlightInsights } from './FlightInsights';
import { MapView, Scene3D, TimeChart } from './Lazy';
import type { MapData } from './MapView';
import { Tile } from './Tile';

/**
 * «Полёт»: пульт. Первым идёт кадр полёта — 3D-сцена от края окна и рядом главное показание, высота; остальные числа мельче.
 * Ниже карта и профиль атмосферы (ради него и летим), потом высота по времени и три малых графика.
 */
export function FlightPage({ sim }: { sim: Sim }) {
  const { t, lang } = useT();
  const { engine, version, prediction, cfg } = sim;
  const last = engine.last;
  const started = engine.phase !== 'prelaunch';

  // графики в полёте обновляются раз в секунду (каждое 6-е обновление по 150 мс): перерисовка четырёх графиков —
  // самая тяжёлая часть пульта, и чаще она давала рывки на слабых компьютерах. На паузе и после посадки — сразу
  const chartTick = sim.running ? Math.floor(version / 6) : version;
  // обновление графиков — низкоприоритетное: React раскладывает его между кадрами и не держит анимации
  const rows = useDeferredValue(useMemo(() => chartRows(engine.log), [engine, chartTick])); // eslint-disable-line react-hooks/exhaustive-deps
  const mapData: MapData = useMemo(
    () => ({
      launch: [cfg.launchLat, cfg.launchLon],
      predicted: prediction.canFly ? prediction.path : undefined,
      track: trackPoints(engine.log),
      lost: lostPoints(engine.log),
      current: last ? [last.lat, last.lon] : null,
      landed: engine.finished,
      linkOk: engine.link.inSight && engine.link.per < 0.5 && !engine.faults.radio && engine.battery.alive,
    }),
    [engine, version, cfg, prediction], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const speeds = gpsSpeeds(engine.log);
  const flags = last?.flags ?? 0;
  const linkOk = mapData.linkOk;
  const c = FLIGHT_TEXT[lang];
  const { burstTime } = engine.counters;
  const tropoT = engine.events.find((e) => e.key === 'ev.tropopause')?.t;
  const marks = useMemo(() => [
    ...(tropoT !== undefined ? [{ x: tropoT / 60, label: c.tropo }] : []),
    ...(burstTime ? [{ x: burstTime / 60, label: c.burst }] : []),
  ], [tropoT, burstTime, c]);

  return (
    <div className="page fl">
      <section className="fl-cockpit">
        <div className="fl-scene">
          <h2 className="sr-only">{t('p.scene')}</h2>
          <Scene3D engineRef={sim.engineRef} />
        </div>
        {started ? (
          <div className="fl-side">
            <h2 className="sr-only">{t('p.telemetry')}</h2>
            <div className="fl-lead">
              <Tile
              label={t('tile.altitude')} value={last?.mAlt ?? null} unit={last?.mAlt != null ? t('u.m') : undefined}
              tone={last?.mAlt == null ? 'bad' : undefined}
              note={`${t('tile.altBaro')}: ${last?.mAltBaro != null ? fmt(last.mAltBaro, 0, lang) : '—'} ${t('u.m')}`}
            />
            </div>
            <div className="fl-four">
              <Tile
              label={t('tile.vspeed')} value={speeds.vz ?? '—'} digits={1} unit={t('u.ms')}
              note={`${t('tile.hspeed')}: ${fmt(speeds.vh, 1, lang)} ${t('u.ms')}`}
            />
              <Tile
              label={t('tile.tempExt')} value={last?.mTempExt ?? null} digits={1} unit={last?.mTempExt != null ? '°C' : undefined}
              tone={last?.mTempExt == null ? 'bad' : flags & FLAG.TEMP_OUT_OF_RANGE ? 'warn' : undefined}
              note={flags & FLAG.TEMP_OUT_OF_RANGE ? t('tile.outOfRange') : 'BME280 · ±1 °C'}
            />
              <Tile
              label={t('tile.pressure')} value={last?.mPress ?? null} digits={1} unit={last?.mPress != null ? t('u.hpa') : undefined}
              tone={last?.mPress == null ? 'bad' : flags & FLAG.PRESS_OUT_OF_RANGE ? 'warn' : undefined}
              note={flags & FLAG.PRESS_OUT_OF_RANGE ? t('tile.outOfRange') : `BME280 · ±1 ${t('u.hpa')}`}
            />
              <Tile
              label={t('tile.tempInt')} value={last?.mTempInt ?? null} digits={1} unit={last?.mTempInt != null ? '°C' : undefined}
              tone={last?.mTempInt == null ? 'bad' : undefined} note={`DS18B20 · ±${fmt(0.5, 1, lang)} °C`}
            />
            </div>
            <div className="fl-rows">
              <Tile
              label={t('tile.distance')} value={engine.link.distanceKm} digits={1} unit={t('u.km')}
              note={engine.kin.balloonDiameter > 0 ? `${t('tile.balloonD')}: ${fmt(engine.kin.balloonDiameter, 2, lang)} ${t('u.m')}` : t('scene.burst')}
            />
              <Tile
              label={t('tile.link')} value={engine.link.rssi} unit={t('u.dbm')} tone={linkOk ? 'ok' : 'bad'}
              note={linkOk ? t(rssiPhrase(engine.link.rssi, true)) : `✕ ${engine.link.inSight ? t('sys.linkBad') : t('sys.linkHorizon')}`}
            />
              <Tile
              label={t('tile.battery')} value={engine.battery.soc * 100} unit="%"
              tone={!engine.battery.alive ? 'bad' : engine.battery.soc < 0.2 ? 'warn' : undefined}
              note={`${fmt(engine.battery.voltage, 2, lang)} ${t('u.v')} · ${fmt(engine.battery.currentMa, 0, lang)} ${t('u.ma')}`}
            />
              <Tile
              label={t('tile.humidity')} value={last?.mHum ?? null} unit={last?.mHum != null ? '%' : undefined}
              tone={last?.mHum == null ? 'bad' : undefined} note="BME280 · ±3 %"
            />
              <Tile
              label={t('tile.coords')} value={last?.mLat ?? null} digits={4} suffix="°"
              tone={last?.mLat == null ? 'bad' : undefined} note={last?.mLon != null ? `${fmt(last.mLon, 4, lang)}°` : ''}
            />
            </div>
          </div>
        ) : (
          <div className="fl-side fl-brief">
                  <h2>{t('brief.title')}</h2>
          <p className="lead">{t('brief.lead')}</p>
          {!prediction.canFly && <div className="alert bad">✕ {t('ctl.cantFly')}</div>}
          <ol className="brief-steps">
            <li><span>{t('brief.s1')}</span></li>
            <li><span>{t('brief.s2', { v: prediction.canFly ? fmt(prediction.burstAltitude / 1000, 0, lang) : '—' })}</span></li>
            <li><span>{t('brief.s3', { v: prediction.canFly ? fmtDur(prediction.flightTimeS, lang) : '—' })}</span></li>
          </ol>
          <h3>{t('brief.params')}</h3>
          <p className="brief-say">{t('brief.sentence', { b: cfg.balloonMassG, h: fmt(cfg.heliumM3, 1, lang), p: cfg.payloadMassG })}</p>
          <a className="link" href="#settings">{t('brief.edit')}</a>
          </div>
        )}
      </section>

      <section className="fl-two">
        <div className="fl-map">
          <h2>{t('p.map')}</h2>
          <MapView data={mapData} fitKey={JSON.stringify([cfg, engine.finished])} />
        </div>
        <AtmosProfile log={engine.log} version={chartTick} topKm={prediction.canFly ? prediction.burstAltitude / 1000 : 30} />
      </section>

      {started && (
        <section className="fl-charts" aria-label={t('p.charts')}>
          <ErrorBoundary>
            <TimeChart title={c.height} data={rows} digits={2} tickDigits={0} height={320} marks={marks}
              series={[{ key: 'altGps', name: t('ch.altGps') }, { key: 'altBaro', name: t('ch.altBaro'), dashed: true }]} />
            <div className="fl-small">
              <TimeChart title={t('ch.temperature')} data={rows} digits={1}
                series={[{ key: 'tempExt', name: t('ch.tempExt') }, { key: 'tempInt', name: t('ch.tempInt') }]} />
              <TimeChart title={t('ch.pressure')} data={rows} digits={1} domain={[0, 'auto']}
                series={[{ key: 'pressure', name: t('ch.pressure') }]} />
              <TimeChart title={t('ch.humidity')} data={rows} digits={1} domain={[0, 100]}
                series={[{ key: 'humidity', name: t('ch.humidity') }]} />
            </div>
          </ErrorBoundary>
        </section>
      )}

      {started && <FlightInsights sim={sim} />}
    </div>
  );
}
