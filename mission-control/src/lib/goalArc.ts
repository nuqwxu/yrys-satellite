import type { FlightFacts } from './flightFacts';

/** Точка пути: x — сколько км пролетели над землёй от старта, y — высота над местом старта, км. */
export interface PathPoint { x: number; y: number }

export interface FlightPath {
  points: PathPoint[];
  peak: PathPoint;
  /** точка, где на подъёме меряем холод: 11 км или вершина, если шар лопнул ниже */
  cold: PathPoint & { km: number; tAir: number };
  land: PathPoint;
  /** температура у земли, °C */
  tGround: number;
  /** от вершины до станции по прямой, км */
  peakToStationKm: number;
  /** сколько строк записано на карту памяти */
  records: number;
}

const KM_PER_DEG = 6371 * Math.PI / 180;

/** Путь спутника сбоку. Всё из журнала прогона: масштаб по высоте и по земле одинаковый. */
export function flightPath({ log }: Pick<FlightFacts, 'log'>): FlightPath {
  const start = log[0];
  const shrink = Math.cos(start.lat * Math.PI / 180);
  const place = (r: (typeof log)[number]): PathPoint => ({
    x: KM_PER_DEG * Math.hypot(r.lat - start.lat, (r.lon - start.lon) * shrink),
    y: (r.alt - start.alt) / 1000,
  });
  const top = log.reduce((a, b) => (b.alt > a.alt ? b : a));
  const cold = log.find((r) => r.alt >= 11000) ?? top;
  const stride = Math.ceil(log.length / 200);
  return {
    points: log.filter((r, i) => i % stride === 0 || r === top || i === log.length - 1).map(place),
    peak: place(top),
    cold: { ...place(cold), km: cold.alt / 1000, tAir: cold.tAir },
    land: place(log[log.length - 1]),
    tGround: start.tAir,
    peakToStationKm: top.distanceKm,
    records: log.filter((r) => r.saved).length,
  };
}

/** Размеры в CSS px: блок w × h, поля pad и место под рисунок между текстом и списком (узкий экран). */
export interface GoalBox { w: number; h: number; pad: number; mapTop: number; mapHeight: number }
export interface GoalLayout {
  /** подписи стоят у самой дуги; иначе они списком, а на дуге номера */
  labels: boolean;
  /** точка старта на экране */
  x: number; y: number;
  /** пикселей в километре */
  scale: number;
}

export const GOAL_WIDE = 1180;
const LEFT = .444;      // дуга начинается правее заголовка
const RADIO = 362;      // место справа от вершины под подпись о радио
const usual = (p: FlightPath) => { const k = p.land.x / p.peak.y; return k > 1.9 && k < 3.4 && p.cold.y < p.peak.y * .6; };

export function goalLayout(path: FlightPath, { w, h, pad, mapTop, mapHeight }: GoalBox): GoalLayout {
  const far = Math.max(path.land.x, path.peak.x, 1);
  if (w >= GOAL_WIDE) {
    // при непривычном ветре подписи у дуги столкнулись бы — тогда список под заголовком
    const labels = usual(path);
    const x = w * LEFT, y = h * (labels ? .728 : .82);
    const across = Math.min((w - pad - 20 - x) / far, labels ? (w - pad - RADIO - x) / path.peak.x : Infinity);
    return { labels, x, y, scale: Math.min(across, (y - 150) / path.peak.y) };
  }
  const room = w - 2 * pad - 26;
  const scale = Math.min(room / far, (mapHeight - 92) / path.peak.y);
  return { labels: false, x: pad + 8 + (room - far * scale) / 2, y: mapTop + mapHeight - 40, scale };
}
