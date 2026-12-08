import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useT } from '../i18n';

export interface MapData {
  launch: [number, number];
  /** предполётный прогноз */
  predicted?: [number, number][];
  /** пройденная траектория */
  track: [number, number][];
  /** точки, где радиопакет был потерян */
  lost?: [number, number][];
  current?: [number, number] | null;
  landed?: boolean;
  linkOk?: boolean;
}

const dot = (cls: string, size: number) =>
  L.divIcon({ className: '', html: `<div class="mk ${cls}"></div>`, iconSize: [size, size], iconAnchor: [size / 2, size / 2] });

/** Карта Leaflet. Объекты создаются один раз, затем только обновляются координаты. */
export function MapView({ data, fitKey, live = false }: { data: MapData; fitKey: string; live?: boolean }) {
  const { t } = useT();
  const hostRef = useRef<HTMLDivElement>(null);
  const layers = useRef<{
    map: L.Map; predicted: L.Polyline; track: L.Polyline; sight: L.Polyline; lost: L.LayerGroup;
    station: L.Marker; sat: L.Marker; predLanding: L.Marker;
  } | null>(null);

  const fit = useRef<() => void>(() => {});
  const fitted = useRef(false);

  useEffect(() => {
    const map = L.map(hostRef.current!, { zoomControl: true, attributionControl: true, zoomSnap: 0.25 });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    L.control.scale({ imperial: false }).addTo(map);
    const predicted = L.polyline([], { color: '#7b8197', weight: 2, dashArray: '6 6', opacity: 0.9 }).addTo(map);
    const sight = L.polyline([], { color: '#3ecf8e', weight: 1.5, dashArray: '2 6' }).addTo(map);
    const track = L.polyline([], { color: '#5fa8ff', weight: 3 }).addTo(map);
    const lost = L.layerGroup().addTo(map);
    const station = L.marker([0, 0], { icon: dot('mk-station', 16), zIndexOffset: 500 }).addTo(map);
    const predLanding = L.marker([0, 0], { icon: dot('mk-pred', 16) }).addTo(map);
    const sat = L.marker([0, 0], { icon: dot('mk-sat', 18), zIndexOffset: 1000 }).addTo(map);
    map.setView([51.09, 71.42], 9);
    layers.current = { map, predicted, track, sight, lost, station, sat, predLanding };
    // Карта может создаться, пока блок ещё нулевого размера (вкладка грузится лениво). Тогда масштаб по траектории
    // считается неверно и плитки не появляются. Поэтому, как только у блока появился размер, подгоняем масштаб заново.
    const ro = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
      const { x, y } = map.getSize();
      if (x > 0 && y > 0 && !fitted.current) fit.current();
    });
    ro.observe(hostRef.current!);
    return () => {
      ro.disconnect();
      map.stop(); // без этого анимация масштаба срабатывает уже на удалённой карте
      map.remove();
      layers.current = null;
    };
  }, []);

  // масштаб по прогнозу — только при смене параметров / перезапуске
  useEffect(() => {
    fit.current = () => {
      const l = layers.current;
      if (!l) return;
      l.map.invalidateSize({ animate: false });
      const size = l.map.getSize();
      fitted.current = size.x > 0 && size.y > 0;
      if (!fitted.current) return; // блок ещё не виден: подгоним, когда появится размер
      const pts: [number, number][] = [data.launch, ...(data.predicted ?? []), ...data.track];
      const b = L.latLngBounds(pts);
      if (pts.length > 1 && b.getNorthEast().distanceTo(b.getSouthWest()) > 200) l.map.fitBounds(b, { padding: [36, 36], animate: false });
      else l.map.setView(data.launch, 11, { animate: false });
    };
    fit.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey]);

  useEffect(() => {
    const l = layers.current;
    if (!l) return;
    l.station.setLatLng(data.launch).bindTooltip(t('map.station'));
    l.predicted.setLatLngs(data.predicted ?? []);
    const end = data.predicted?.[data.predicted.length - 1];
    if (end && data.predicted!.length > 1) l.predLanding.setLatLng(end).setOpacity(1).bindTooltip(t('map.landingPred'));
    else l.predLanding.setOpacity(0);
    l.track.setLatLngs(data.track);
    const cur = data.current ?? data.launch;
    l.sat.setLatLng(cur).bindTooltip(data.landed ? t('map.landing') : t('map.sat'));
    const el = l.sat.getElement()?.firstElementChild;
    if (el) el.className = `mk ${data.landed ? 'mk-landed' : 'mk-sat'}`;
    l.sight.setLatLngs(data.current ? [data.launch, data.current] : []);
    l.sight.setStyle({ color: data.linkOk === false ? '#ff6b6b' : '#3ecf8e' });
    l.lost.clearLayers();
    for (const p of data.lost ?? []) {
      L.circleMarker(p, { radius: 3, color: '#ff6b6b', weight: 0, fillOpacity: 0.9 }).addTo(l.lost);
    }
  }, [data, t]);

  return (
    <div className="map-wrap">
      <div className="map" ref={hostRef} />
      <div className="map-legend">
        <span><i className="lg-line" style={{ background: '#5fa8ff' }} />{t(live ? 'map.trackLive' : 'map.track')}</span>
        {data.predicted && <span><i className="lg-line lg-dash" />{t('map.predicted')}</span>}
        {data.lost && <span><i className="lg-dot" style={{ background: '#ff6b6b' }} />{t('map.lost')}</span>}
      </div>
    </div>
  );
}
