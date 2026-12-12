import { airAt, G0 } from '../sim/atmosphere';
import { LIMITS, type MissionConfig } from '../sim/config';
import { freeLiftN, initialKinematics, stepKinematics, type FlightPrediction } from '../sim/flight';

/**
 * Данные для панели «Прогноз полёта». Главные числа панель берёт из predictFlight — здесь только то, чего в нём нет:
 * точки для графика и границы зон. Формулы полёта не повторяем: высоту шаг за шагом считает тот же stepKinematics.
 */

/** Разрыв ниже этой высоты, км, считаем слишком ранним: хорошая оболочка доносит груз до 30 км и выше. Порог выбран нами, это не требование конкурса. */
export const EARLY_BURST_KM = 25;
/** Быстрее этой скорости, м/с, посадка жёсткая. То же число, что в задаче «мягкая посадка» в отчёте (sim/report.ts). */
export const HARD_LANDING_MS = 7;
/** Наименьший запас, г, при котором predictFlight разрешает взлёт: 0,2 Н. */
export const MIN_LIFT_G = (0.2 / G0) * 1000;

export interface ProfilePoint { t: number; km: number }
/** Точек на подъём и столько же на спуск: у любых двух кривых их поровну, поэтому одна плавно переходит в другую. */
export const HALF = 48;

/** Высота от времени: первые HALF точек — подъём до разрыва, остальные — спуск. null, если аэростат не взлетит. */
export function forecastProfile(cfg: MissionConfig, p: FlightPrediction): ProfilePoint[] | null {
  if (!p.canFly) return null;
  const k = initialKinematics(cfg);
  k.phase = 'ascent';
  const dt = 2; // как в predictFlight, иначе вершина не совпадёт с высотой разрыва
  const up: ProfilePoint[] = [{ t: 0, km: k.alt / 1000 }];
  const down: ProfilePoint[] = [];
  for (let t = dt; t <= p.flightTimeS; t += dt) {
    const burst = stepKinematics(k, cfg, dt);
    const pt = { t, km: k.alt / 1000 };
    if (burst || !down.length) up.push(pt);
    if (burst || down.length) down.push(pt);
  }
  if (!down.length) down.push(up[up.length - 1]);
  return [...thin(up), ...thin(down)];
}

/** Оставляет HALF точек, равномерно по времени; первая и последняя сохраняются. */
const thin = (a: ProfilePoint[]) => Array.from({ length: HALF }, (_, i) => a[Math.round((i / (HALF - 1)) * (a.length - 1))]);

/** Запас подъёмной силы, г, больше которого оболочка лопнет ниже EARLY_BURST_KM. */
export function earlyBurstLiftG(cfg: MissionConfig): number {
  const at = (h: number) => airAt(h, cfg.groundElevation, cfg.groundTempC, cfg.groundRH).density;
  // объём гелия у земли, который на пороговой высоте раздувает оболочку ровно до диаметра разрыва
  const heliumM3 = ((Math.PI / 6) * cfg.burstDiameterM ** 3 * at(EARLY_BURST_KM * 1000)) / at(cfg.groundElevation);
  return (freeLiftN({ ...cfg, heliumM3 }) / G0) * 1000;
}

export type LiftZone = 'low' | 'ok' | 'early';
/** Границы зон на шкале, %. Ширина зон постоянная, чтобы подписи всегда помещались; внутри зоны шкала линейная. */
export const ZONE_LOW = 26;
export const ZONE_OK = 68;

/** В какой зоне запас подъёмной силы и где стоит маркер, %. */
export function liftGauge(cfg: MissionConfig, p: FlightPrediction): { zone: LiftZone; pos: number } {
  const g = p.freeLiftG;
  const limit = earlyBurstLiftG(cfg);
  const part = (a: number, b: number) => Math.min(1, Math.max(0, (g - a) / (b - a)));
  if (!p.canFly) {
    const empty = -(cfg.payloadMassG + cfg.balloonMassG); // гелия нет совсем
    return { zone: 'low', pos: ZONE_LOW * part(empty, MIN_LIFT_G) };
  }
  if (g <= limit) return { zone: 'ok', pos: ZONE_LOW + (ZONE_OK - ZONE_LOW) * part(MIN_LIFT_G, limit) };
  const from = Math.max(limit, MIN_LIFT_G);
  const full = (freeLiftN({ ...cfg, heliumM3: LIMITS.heliumM3[1] }) / G0) * 1000; // гелий на максимуме ползунка
  return { zone: 'early', pos: ZONE_OK + (100 - ZONE_OK) * part(from, Math.max(full, from + 1)) };
}
