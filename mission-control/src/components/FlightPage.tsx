import { useMemo, type ReactNode } from 'react';
import type { Sim } from '../hooks/useSimulation';
import { fmt, useT } from '../i18n';
import { chartRows, gpsSpeeds, lostPoints, trackPoints } from '../sim/series';
import { FLAG } from '../telemetry/protocol';
import { TimeChart } from './Charts';
import { MapView, type MapData } from './MapView';
import { Scene3D } from './Scene3D';
import { ErrorBoundary } from './ErrorBoundary';
import { SceneFallback } from './SceneFallback';
import { webglAvailable } from '../lib/webgl';

export function Tile(p: { label: string; value: string; unit?: string; note?: ReactNode; tone?: 'ok' | 'warn' | 'bad' }) {
  return (
    <div className={`tile ${p.tone ?? ''}`}>
      <div className="tile-label">{p.label}</div>
      <div className="tile-value">
        {p.value}
        {p.unit && <small>{p.unit}</small>}
      </div>
      {p.note && <div className="tile-note">{p.note}</div>}
    </div>
  );
}

export function FlightPage({ sim }: { sim: Sim }) {
  const { t, lang } = useT();
  const { engine, version, prediction, cfg } = sim;
  const last = engine.last;
  const started = engine.phase !== 'prelaunch';

  const rows = useMemo(() => chartRows(engine.log), [engine, version]); // eslint-disable-line react-hooks/exhaustive-deps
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
  const none = t('tile.noData');
  const flags = last?.flags ?? 0;
  const linkOk = mapData.linkOk;

  return (
    <div className="page flight">
      <section className="panel p-scene">
        <h2>{t('p.scene')}</h2>
        {webglAvailable() ? (
          <ErrorBoundary fallback={<SceneFallback />}><Scene3D engineRef={sim.engineRef} /></ErrorBoundary>
        ) : (
          <SceneFallback />
        )}
      </section>

      <section className="panel p-map">
        <h2>{t('p.map')}</h2>
        <ErrorBoundary><MapView data={mapData} fitKey={JSON.stringify([cfg, engine.finished])} /></ErrorBoundary>
      </section>

      <section className="panel p-tiles">
        <h2>{t('p.telemetry')}</h2>
        <div className="tiles">
          <Tile
            label={t('tile.altitude')} value={last?.mAlt != null ? fmt(last.mAlt, 0, lang) : started ? none : fmt(cfg.groundElevation, 0, lang)}
            unit={t('u.m')} tone={started && last?.mAlt == null ? 'bad' : undefined}
            note={`${t('tile.altBaro')}: ${last?.mAltBaro != null ? fmt(last.mAltBaro, 0, lang) : '—'} ${t('u.m')}`}
          />
          <Tile label={t('tile.vspeed')} value={fmt(speeds.vz, 1, lang)} unit={t('u.ms')}
            note={`${t('tile.hspeed')}: ${fmt(speeds.vh, 1, lang)} ${t('u.ms')}`} />
          <Tile
            label={t('tile.coords')}
            value={last?.mLat != null && last.mLon != null ? `${fmt(last.mLat, 4, lang)}°` : started ? none : `${fmt(cfg.launchLat, 4, lang)}°`}
            note={last?.mLon != null ? `${fmt(last.mLon, 4, lang)}°` : started ? '' : `${fmt(cfg.launchLon, 4, lang)}°`}
            tone={started && last?.mLat == null ? 'bad' : undefined}
          />
          <Tile label={t('tile.distance')} value={fmt(engine.link.distanceKm, 1, lang)} unit={t('u.km')}
            note={engine.kin.balloonDiameter > 0 ? `${t('tile.balloonD')}: ${fmt(engine.kin.balloonDiameter, 2, lang)} ${t('u.m')}` : t('scene.burst')} />
          <Tile
            label={t('tile.tempExt')} value={last ? (last.mTempExt != null ? fmt(last.mTempExt, 1, lang) : none) : fmt(cfg.groundTempC, 1, lang)} unit="°C"
            tone={last && last.mTempExt == null ? 'bad' : flags & FLAG.TEMP_OUT_OF_RANGE ? 'warn' : undefined}
            note={flags & FLAG.TEMP_OUT_OF_RANGE ? t('tile.outOfRange') : 'BME280 · ±1 °C'}
          />
          <Tile
            label={t('tile.pressure')} value={last ? (last.mPress != null ? fmt(last.mPress, 1, lang) : none) : fmt(engine.air.pressure / 100, 1, lang)} unit={t('u.hpa')}
            tone={last && last.mPress == null ? 'bad' : flags & FLAG.PRESS_OUT_OF_RANGE ? 'warn' : undefined}
            note={flags & FLAG.PRESS_OUT_OF_RANGE ? t('tile.outOfRange') : `BME280 · ±1 ${t('u.hpa')}`}
          />
          <Tile
            label={t('tile.humidity')} value={last ? (last.mHum != null ? fmt(last.mHum, 0, lang) : none) : fmt(cfg.groundRH, 0, lang)} unit="%"
            tone={last && last.mHum == null ? 'bad' : undefined} note="BME280 · ±3 %"
          />
          <Tile
            label={t('tile.tempInt')} value={last ? (last.mTempInt != null ? fmt(last.mTempInt, 1, lang) : none) : fmt(engine.tInt, 1, lang)} unit="°C"
            tone={last && last.mTempInt == null ? 'bad' : undefined} note={`DS18B20 · ±${fmt(0.5, 1, lang)} °C`}
          />
          <Tile
            label={t('tile.battery')} value={fmt(engine.battery.soc * 100, 0, lang)} unit="%"
            tone={!engine.battery.alive ? 'bad' : engine.battery.soc < 0.2 ? 'warn' : undefined}
            note={`${fmt(engine.battery.voltage, 2, lang)} ${t('u.v')} · ${fmt(engine.battery.currentMa, 0, lang)} ${t('u.ma')}`}
          />
          <Tile
            label={t('tile.link')} value={started ? fmt(engine.link.rssi, 0, lang) : '—'} unit={t('u.dbm')}
            tone={!started ? undefined : linkOk ? 'ok' : 'bad'}
            note={!started ? '' : linkOk ? `✓ ${t('sys.linkOk')}` : `✕ ${engine.link.inSight ? t('sys.linkBad') : t('sys.linkHorizon')}`}
          />
        </div>
      </section>

      <section className="panel p-charts">
        <h2>{t('p.charts')}</h2>
        <ErrorBoundary><div className="chart-grid">
          <TimeChart title={t('ch.altitude')} data={rows} digits={2} tickDigits={0}
            series={[{ key: 'altGps', name: t('ch.altGps') }, { key: 'altBaro', name: t('ch.altBaro'), dashed: true }]} />
          <TimeChart title={t('ch.temperature')} data={rows} digits={1}
            series={[{ key: 'tempExt', name: t('ch.tempExt') }, { key: 'tempInt', name: t('ch.tempInt') }]} />
          <TimeChart title={t('ch.pressure')} data={rows} digits={1} domain={[0, 'auto']}
            series={[{ key: 'pressure', name: t('ch.pressure') }]} />
          <TimeChart title={t('ch.humidity')} data={rows} digits={1} domain={[0, 100]}
            series={[{ key: 'humidity', name: t('ch.humidity') }]} />
        </div></ErrorBoundary>
      </section>
    </div>
  );
}
