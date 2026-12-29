import type { MissionConfig } from '../sim/config';
import { airAt } from '../sim/atmosphere';
import { SimEngine, type LogEntry } from '../sim/engine';
import { balloonDiameterAt } from '../sim/flight';

export interface FlightPoint { t: number; km: number }

/** Цифры для рассказа о полёте на вкладке «О проекте». Все взяты из прогона симуляции, ничего не вписано руками. */
export interface FlightFacts {
  /** высота разрыва оболочки, км */
  burstKm: number;
  groundKm: number;
  burstTimeS: number;
  peak: FlightPoint;
  /** средняя скорость подъёма, м/с */
  ascentRate: number;
  /** длительность полёта, с */
  flightTimeS: number;
  /** скорость у земли, м/с */
  landingSpeed: number;
  /** диаметр оболочки в момент разрыва, м */
  burstDiameterM: number;
  /** куда унесло ветром от точки старта, км */
  driftKm: number;
  /** профиль полёта для рисунка: время в секундах и высота в км, около 160 точек */
  profile: FlightPoint[];
  /** журнал прогона целиком: строка на каждую секунду */
  log: readonly LogEntry[];
  /** диаметр оболочки на высоте altKm, м — по той же формуле, что и в симуляции */
  diameterAt(altKm: number): number;
  /** состояние на подъёме при достижении высоты altKm; null, если аэростат до неё не дошёл */
  at(altKm: number): { tAir: number; tInside: number; distanceKm: number; rssi: number } | null;
}

/**
 * Прогоняет полёт целиком с текущими настройками (без неисправностей) и собирает из журнала нужные числа.
 * Модели не меняются — это тот же SimEngine, что и на пульте.
 */
export function flightFacts(cfg: MissionConfig): FlightFacts | null {
  // результат запоминаем для этих настроек: «О проекте» открывается снова и снова, а прогон — около сотни миллисекунд,
  // и он приходился ровно на начало анимации перехода
  if (cache.has(cfg)) return cache.get(cfg)!;
  const facts = compute(cfg);
  cache.set(cfg, facts);
  return facts;
}
const cache = new WeakMap<MissionConfig, FlightFacts | null>();

function compute(cfg: MissionConfig): FlightFacts | null {
  const engine = new SimEngine(cfg);
  engine.runToEnd();
  const c = engine.counters;
  if (!engine.finished || !(c.maxAlt > cfg.groundElevation + 100) || !c.burstTime) return null;
  const groundKm = cfg.groundElevation / 1000;
  const peakRow = engine.log.reduce((a, b) => b.alt > a.alt ? b : a);
  const peak = { t: peakRow.t, km: peakRow.alt / 1000 };
  const stride = Math.ceil(engine.log.length / 160);
  const profile = [{ t: 0, km: groundKm }, ...engine.log
    .filter((r, i, log) => r.t > 0 && (i % stride === 0 || i === log.length - 1 || r === peakRow || r.t === c.burstTime))
    .map((r) => ({ t: r.t, km: r.alt / 1000 }))];
  const density = (altKm: number) => airAt(Math.max(altKm * 1000, cfg.groundElevation), cfg.groundElevation, cfg.groundTempC, cfg.groundRH).density;
  const ascent = engine.log.filter((r) => r.phase === 'ascent');
  return {
    burstKm: (c.burstAlt ?? c.maxAlt) / 1000,
    groundKm,
    burstTimeS: c.burstTime,
    peak,
    ascentRate: ((c.burstAlt ?? c.maxAlt) - cfg.groundElevation) / c.burstTime,
    flightTimeS: engine.t,
    landingSpeed: c.landingSpeed ?? 0,
    burstDiameterM: cfg.burstDiameterM,
    driftKm: engine.log[engine.log.length - 1].distanceKm,
    profile,
    log: engine.log,
    diameterAt: (altKm) => Math.min(cfg.burstDiameterM, balloonDiameterAt(cfg, density(altKm))),
    at(altKm) {
      const r = ascent.find((e) => e.alt >= altKm * 1000);
      return r ? { tAir: r.tAir, tInside: r.tIntTrue, distanceKm: r.distanceKm, rssi: r.rssi } : null;
    },
  };
}

/** Линейное приближение между сохранёнными точками графика. */
export function altitudeOnProfile(points: readonly FlightPoint[], t: number) {
  const next = points.findIndex((p) => p.t >= t);
  if (next === 0) return points[0].km;
  if (next < 0) return points[points.length - 1].km;
  const a = points[next - 1], b = points[next];
  return a.km + (b.km - a.km) * ((t - a.t) / (b.t - a.t));
}
