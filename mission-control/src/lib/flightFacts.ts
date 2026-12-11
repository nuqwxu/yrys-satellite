import type { MissionConfig } from '../sim/config';
import { SimEngine } from '../sim/engine';

/** Цифры для рассказа о полёте на вкладке «О проекте». Все взяты из прогона симуляции, ничего не вписано руками. */
export interface FlightFacts {
  /** высота разрыва оболочки, км */
  burstKm: number;
  /** средняя скорость подъёма, м/с */
  ascentRate: number;
  /** длительность полёта, с */
  flightTimeS: number;
  /** скорость у земли, м/с */
  landingSpeed: number;
  /** диаметр оболочки в момент разрыва, м */
  burstDiameterM: number;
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
  const ascent = engine.log.filter((r) => r.phase === 'ascent');
  return {
    burstKm: c.maxAlt / 1000,
    ascentRate: (c.maxAlt - cfg.groundElevation) / c.burstTime,
    flightTimeS: engine.t,
    landingSpeed: c.landingSpeed ?? 0,
    burstDiameterM: cfg.burstDiameterM,
    at(altKm) {
      const r = ascent.find((e) => e.alt >= altKm * 1000);
      return r ? { tAir: r.tAir, tInside: r.tIntTrue, distanceKm: r.distanceKm, rssi: r.rssi } : null;
    },
  };
}
