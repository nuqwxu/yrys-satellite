import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { MapPinOff, WifiOff } from 'lucide-react';
import { useData, useStore, useT } from '../store/store';
import { fmt } from '../core/units';
import { useLast } from '../lib/hooks';
import { PageHeader, Panel, SourceChip } from '../components/ui';

const DEFAULT_CENTER: [number, number] = [51.0906, 71.4181];

export default function MapPage() {
  const t = useT();
  const data = useData();
  const mode = useStore((s) => s.mode);
  const last = useLast(data);
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layers = useRef<{ track: L.Polyline; start: L.CircleMarker; now: L.CircleMarker } | null>(null);
  const [tilesFailed, setTilesFailed] = useState(false);
  const [follow, setFollow] = useState(true);

  const track = useMemo(() => {
    const pts: [number, number][] = [];
    const step = Math.max(1, Math.ceil(data.length / 3000));
    for (let i = 0; i < data.length; i += step) {
      const { lat, lon } = data[i].values;
      if (lat != null && lon != null && !data[i].flags.lat && !data[i].flags.lon) pts.push([lat, lon]);
    }
    const l = data[data.length - 1];
    if (l?.values.lat != null && l.values.lon != null) pts.push([l.values.lat, l.values.lon]);
    return pts;
  }, [data]);

  const isSim = data.some((m) => m.origin === 'sim');
  const gpsInData = track.length > 0;

  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, { zoomControl: true, attributionControl: true }).setView(DEFAULT_CENTER, 9);
    let errors = 0;
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap' })
      .on('tileerror', () => { if (++errors >= 3) setTilesFailed(true); })
      .on('tileload', () => { errors = 0; setTilesFailed(false); })
      .addTo(m);
    const track = L.polyline([], { color: '#5fa8ff', weight: 3, opacity: 0.9 }).addTo(m);
    const start = L.circleMarker(DEFAULT_CENTER, { radius: 6, color: '#05070d', weight: 2, fillColor: '#ffffff', fillOpacity: 1 });
    const now = L.circleMarker(DEFAULT_CENTER, { radius: 8, color: '#05070d', weight: 2, fillColor: '#a78bfa', fillOpacity: 1 });
    layers.current = { track, start, now };
    map.current = m;
    m.on('dragstart', () => setFollow(false));
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(el.current);
    return () => { ro.disconnect(); m.remove(); map.current = null; };
  }, []);

  useEffect(() => {
    const m = map.current, ly = layers.current;
    if (!m || !ly) return;
    ly.track.setLatLngs(track);
    if (track.length) {
      ly.start.setLatLng(track[0]).addTo(m).bindTooltip(t('Старт', 'Start'));
      ly.now.setLatLng(track[track.length - 1]).addTo(m).bindTooltip(isSim ? t('Текущее положение (SIM)', 'Current position (SIM)') : t('Последняя точка', 'Last fix'));
      if (follow) m.panTo(track[track.length - 1], { animate: false });
    } else {
      ly.start.remove(); ly.now.remove();
    }
  }, [track, follow, isSim, t]);

  const lat = last?.values.lat, lon = last?.values.lon;
  return (
    <>
      <PageHeader title={t('Карта', 'Map')}
        sub={t('Координаты появятся, когда в пакетах будут поля lat/lon (после установки GPS) или после импорта записи. MPU6050 не определяет местоположение.', 'Coordinates appear once packets contain lat/lon (after GPS is installed) or after importing a recording. MPU6050 cannot determine position.')}
        right={gpsInData && <button className="btn btn-sm" onClick={() => { setFollow(true); if (track.length) map.current?.fitBounds(L.latLngBounds(track), { padding: [30, 30] }); }}>{t('Показать весь трек', 'Fit track')}</button>} />
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[1fr_280px]">
        <Panel pad={false}>
          <div className="relative m-2 overflow-hidden rounded-xl">
            <div ref={el} className="map-grid h-[min(62vh,560px)] w-full" />
            {isSim && gpsInData && (
              <div className="sim-stripes pointer-events-none absolute right-3 top-3 z-[500] rounded-md border border-mode-sim/50 bg-bg/80 px-2 py-1 text-[11px] font-bold tracking-wider text-mode-sim">
                {t('ДЕМО-КООРДИНАТЫ · СИМУЛЯЦИЯ', 'DEMO COORDINATES · SIMULATED')}
              </div>
            )}
            {!gpsInData && (
              <div className="absolute inset-0 z-[500] grid place-items-center bg-bg/60 backdrop-blur-[2px]">
                <div className="max-w-sm rounded-xl border border-line-strong bg-panel p-5 text-center">
                  <MapPinOff className="mx-auto text-ink-3" size={30} />
                  <div className="mt-2 font-semibold">{mode === 'sim' ? t('Демо-GPS выключен в симуляторе', 'Demo GPS is off in the simulator') : t('GPS ещё не установлен', 'GPS not installed yet')}</div>
                  <p className="mt-1 text-sm text-ink-2">{t('Координаты не передаются, поэтому трек не строится. Мы не рисуем положение по догадкам.', 'No coordinates are transmitted, so no track is drawn. We do not guess the position.')}</p>
                </div>
              </div>
            )}
            {tilesFailed && (
              <div className="absolute bottom-3 left-3 z-[500] flex items-center gap-2 rounded-md bg-bg/85 px-2 py-1 text-xs text-warn">
                <WifiOff size={14} />{t('Подложка карты недоступна без интернета — трек показан на сетке', 'Map tiles unavailable offline — track shown on a grid')}
              </div>
            )}
          </div>
        </Panel>
        <Panel title={t('Положение', 'Position')}>
          <SourceChip sensor="gps" origin={last?.origin} />
          <dl className="mt-3 grid grid-cols-2 gap-y-2 text-sm">
            <dt className="text-ink-3">{t('Широта', 'Latitude')}</dt><dd className="num text-right">{fmt(lat, 5)}</dd>
            <dt className="text-ink-3">{t('Долгота', 'Longitude')}</dt><dd className="num text-right">{fmt(lon, 5)}</dd>
            <dt className="text-ink-3">{t('Высота GPS', 'GPS altitude')}</dt><dd className="num text-right">{fmt(last?.values.alt_gps, 0)} {t('м', 'm')}</dd>
            <dt className="text-ink-3">{t('Точек трека', 'Track points')}</dt><dd className="num text-right">{track.length}</dd>
          </dl>
          {isSim && <p className="mt-3 text-xs text-mode-sim">{t('Точка старта и дрейф по ветру — условные, для демонстрации.', 'Launch point and wind drift are illustrative, for demonstration.')}</p>}
        </Panel>
      </div>
    </>
  );
}
