import { useEffect, useMemo, useRef } from 'react';
import {
  BatteryMedium, ChartLine, Cpu, Droplets, Gauge, MapPin, Mountain, MoveUp, MoveVertical, Play, Radio, Ruler, Sparkles,
  Thermometer, Umbrella,
} from 'lucide-react';
import type { Sim } from '../hooks/useSimulation';
import { fmt, fmtTime, useT } from '../i18n';
import { intent } from '../lib/intent';
import { chartRows, gpsSpeeds, lostPoints, trackPoints } from '../sim/series';
import { FLAG } from '../telemetry/protocol';
import { ErrorBoundary } from './ErrorBoundary';
import { MapView, Scene3D, TimeChart } from './Lazy';
import type { MapData } from './MapView';
import { Tile } from './Tile';

export function FlightPage({ sim }: { sim: Sim }) {
  const { t, lang } = useT();
  const { engine, version, prediction, cfg } = sim;
  const last = engine.last;
  const started = engine.phase !== 'prelaunch';

  // пришли по кнопке «Запустить полёт» с первой страницы: показываем и подсвечиваем плашку запуска
  const brief = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!intent.showBrief) return;
    intent.showBrief = false;
    const el = brief.current;
    if (!el) return;
    el.classList.add('attn');
    el.scrollIntoView({ block: 'center' });
    el.querySelector<HTMLButtonElement>('.btn.primary')?.focus({ preventScroll: true });
  }, []);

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
  const flags = last?.flags ?? 0;
  const linkOk = mapData.linkOk;

  return (
    <div className={`page flight ${started ? '' : 'is-prelaunch'}`}>
      <section className="panel p-scene">
        <h2>{t('p.scene')}</h2>
        <Scene3D engineRef={sim.engineRef} />
      </section>

      {started ? (
        <section className="panel p-tiles">
          <h2>{t('p.telemetry')}</h2>
          <div className="tiles">
            <Tile
              icon={Mountain} label={t('tile.altitude')} value={last?.mAlt ?? null} unit={last?.mAlt != null ? t('u.m') : undefined}
              tone={last?.mAlt == null ? 'bad' : undefined}
              note={`${t('tile.altBaro')}: ${last?.mAltBaro != null ? fmt(last.mAltBaro, 0, lang) : '—'} ${t('u.m')}`}
            />
            <Tile
              icon={MoveVertical} label={t('tile.vspeed')} value={speeds.vz ?? '—'} digits={1} unit={t('u.ms')}
              note={`${t('tile.hspeed')}: ${fmt(speeds.vh, 1, lang)} ${t('u.ms')}`}
            />
            <Tile
              icon={MapPin} label={t('tile.coords')} value={last?.mLat ?? null} digits={4} suffix="°"
              tone={last?.mLat == null ? 'bad' : undefined} note={last?.mLon != null ? `${fmt(last.mLon, 4, lang)}°` : ''}
            />
            <Tile
              icon={Ruler} label={t('tile.distance')} value={engine.link.distanceKm} digits={1} unit={t('u.km')}
              note={engine.kin.balloonDiameter > 0 ? `${t('tile.balloonD')}: ${fmt(engine.kin.balloonDiameter, 2, lang)} ${t('u.m')}` : t('scene.burst')}
            />
            <Tile
              icon={Thermometer} label={t('tile.tempExt')} value={last?.mTempExt ?? null} digits={1} unit={last?.mTempExt != null ? '°C' : undefined}
              tone={last?.mTempExt == null ? 'bad' : flags & FLAG.TEMP_OUT_OF_RANGE ? 'warn' : undefined}
              note={flags & FLAG.TEMP_OUT_OF_RANGE ? t('tile.outOfRange') : 'BME280 · ±1 °C'}
            />
            <Tile
              icon={Gauge} label={t('tile.pressure')} value={last?.mPress ?? null} digits={1} unit={last?.mPress != null ? t('u.hpa') : undefined}
              tone={last?.mPress == null ? 'bad' : flags & FLAG.PRESS_OUT_OF_RANGE ? 'warn' : undefined}
              note={flags & FLAG.PRESS_OUT_OF_RANGE ? t('tile.outOfRange') : `BME280 · ±1 ${t('u.hpa')}`}
            />
            <Tile
              icon={Droplets} label={t('tile.humidity')} value={last?.mHum ?? null} unit={last?.mHum != null ? '%' : undefined}
              tone={last?.mHum == null ? 'bad' : undefined} note="BME280 · ±3 %"
            />
            <Tile
              icon={Cpu} label={t('tile.tempInt')} value={last?.mTempInt ?? null} digits={1} unit={last?.mTempInt != null ? '°C' : undefined}
              tone={last?.mTempInt == null ? 'bad' : undefined} note={`DS18B20 · ±${fmt(0.5, 1, lang)} °C`}
            />
            <Tile
              icon={BatteryMedium} label={t('tile.battery')} value={engine.battery.soc * 100} unit="%"
              tone={!engine.battery.alive ? 'bad' : engine.battery.soc < 0.2 ? 'warn' : undefined}
              note={`${fmt(engine.battery.voltage, 2, lang)} ${t('u.v')} · ${fmt(engine.battery.currentMa, 0, lang)} ${t('u.ma')}`}
            />
            <Tile
              icon={Radio} label={t('tile.link')} value={engine.link.rssi} unit={t('u.dbm')} tone={linkOk ? 'ok' : 'bad'}
              note={linkOk ? `✓ ${t('sys.linkOk')}` : `✕ ${engine.link.inSight ? t('sys.linkBad') : t('sys.linkHorizon')}`}
            />
          </div>
        </section>
      ) : (
        <section className="panel p-brief" ref={brief}>
          <h2>{t('brief.title')}</h2>
          <p className="lead">{t('brief.lead')}</p>
          <button className="btn primary big" onClick={sim.start} disabled={!prediction.canFly}>
            <Play size={20} aria-hidden="true" />
            {t('brief.launch')}
          </button>
          {!prediction.canFly && <div className="alert bad">✕ {t('ctl.cantFly')}</div>}
          <ol className="brief-steps">
            <li><MoveUp size={18} aria-hidden="true" /><span>{t('brief.s1')}</span></li>
            <li><Sparkles size={18} aria-hidden="true" /><span>{t('brief.s2', { v: prediction.canFly ? fmt(prediction.burstAltitude / 1000, 0, lang) : '—' })}</span></li>
            <li><Umbrella size={18} aria-hidden="true" /><span>{t('brief.s3', { v: prediction.canFly ? fmtTime(prediction.flightTimeS).slice(0, 5) : '—' })}</span></li>
          </ol>
          <h3>{t('brief.params')}</h3>
          <div className="kv-grid one">
            <div className="kv"><span>{t('brief.balloon')}</span><b>{cfg.balloonMassG} {t('u.g')} · Ø {fmt(cfg.burstDiameterM, 2, lang)} {t('u.m')}</b></div>
            <div className="kv"><span>{t('brief.helium')}</span><b>{fmt(cfg.heliumM3, 2, lang)} {t('u.m3')}</b></div>
            <div className="kv"><span>{t('brief.payload')}</span><b>{cfg.payloadMassG} {t('u.g')}</b></div>
            <div className="kv"><span>{t('brief.landing')} · {t('brief.calc')}</span><b>{fmt(prediction.landingSpeed, 1, lang)} {t('u.ms')}</b></div>
          </div>
          <a className="link" href="#settings">{t('brief.edit')}</a>
        </section>
      )}

      <section className="panel p-map">
        <h2>{t('p.map')}</h2>
        <MapView data={mapData} fitKey={JSON.stringify([cfg, engine.finished])} />
      </section>

      <section className="panel p-charts">
        <h2>{t('p.charts')}</h2>
        {started ? (
          <ErrorBoundary>
            <div className="chart-grid">
              <TimeChart title={t('ch.altitude')} data={rows} digits={2} tickDigits={0}
                series={[{ key: 'altGps', name: t('ch.altGps') }, { key: 'altBaro', name: t('ch.altBaro'), dashed: true }]} />
              <TimeChart title={t('ch.temperature')} data={rows} digits={1}
                series={[{ key: 'tempExt', name: t('ch.tempExt') }, { key: 'tempInt', name: t('ch.tempInt') }]} />
              <TimeChart title={t('ch.pressure')} data={rows} digits={1} domain={[0, 'auto']}
                series={[{ key: 'pressure', name: t('ch.pressure') }]} />
              <TimeChart title={t('ch.humidity')} data={rows} digits={1} domain={[0, 100]}
                series={[{ key: 'humidity', name: t('ch.humidity') }]} />
            </div>
          </ErrorBoundary>
        ) : (
          <div className="empty-state">
            <ChartLine size={28} strokeWidth={1.5} aria-hidden="true" />
            <p>{t('ch.emptyPre')}</p>
          </div>
        )}
      </section>
    </div>
  );
}
