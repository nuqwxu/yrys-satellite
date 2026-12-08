/**
 * Динамика полёта: подъём на аэростате, разрыв оболочки, спуск на парашюте, снос ветром.
 *
 * Допущения:
 *  - гелий и воздух — идеальные газы, температура и давление гелия равны наружным;
 *    поэтому подъёмная сила не меняется с высотой, а объём растёт как ρ₀/ρ;
 *  - оболочка — шар, разрывается при достижении паспортного диаметра;
 *  - скорость подъёма — установившаяся (подъёмная сила = сопротивление), Cd = 0,25;
 *  - спуск: свободное падение до достижения установившейся скорости парашюта, Cd = 0,75;
 *  - горизонтально спутник движется со скоростью ветра (без проскальзывания).
 * Типичная погрешность таких расчётов: высота разрыва ±10 %, скорость подъёма ±20 %,
 * место приземления — десятки километров без реального прогноза ветра.
 */
import { airAt, G0 } from './atmosphere';
import { HARDWARE, type MissionConfig } from './config';

const M_HE = 4.0026;
const M_AIR = 28.9647;

export type Phase = 'prelaunch' | 'ascent' | 'descent' | 'landed';

export interface Kinematics {
  phase: Phase;
  /** высота над уровнем моря, м */
  alt: number;
  lat: number;
  lon: number;
  /** вертикальная скорость, м/с (+ вверх) */
  vz: number;
  /** горизонтальная скорость (= ветер), м/с */
  vh: number;
  /** курс движения, градусы */
  heading: number;
  /** текущий диаметр оболочки, м (0 после разрыва) */
  balloonDiameter: number;
}

/** Свободная подъёмная сила, Н (отрицательная — аэростат не взлетит). */
export function freeLiftN(cfg: MissionConfig): number {
  const air = airAt(cfg.groundElevation, cfg.groundElevation, cfg.groundTempC, cfg.groundRH);
  const rhoHe = air.density * (M_HE / M_AIR);
  const grossKg = cfg.heliumM3 * (air.density - rhoHe);
  return (grossKg - (cfg.payloadMassG + cfg.balloonMassG) / 1000) * G0;
}

/** Диаметр оболочки на высоте h, м. */
export function balloonDiameterAt(cfg: MissionConfig, density: number): number {
  const rho0 = airAt(cfg.groundElevation, cfg.groundElevation, cfg.groundTempC, cfg.groundRH).density;
  const volume = (cfg.heliumM3 * rho0) / density;
  return 2 * Math.cbrt((3 * volume) / (4 * Math.PI));
}

export function ascentRate(cfg: MissionConfig, density: number): number {
  const F = freeLiftN(cfg);
  if (F <= 0) return 0;
  const d = balloonDiameterAt(cfg, density);
  const area = (Math.PI * d * d) / 4;
  return Math.sqrt((2 * F) / (HARDWARE.aero.balloonCd * density * area));
}

export function descentTerminalRate(cfg: MissionConfig, density: number): number {
  const area = (Math.PI * cfg.parachuteDiameterM ** 2) / 4;
  const m = cfg.payloadMassG / 1000;
  return Math.sqrt((2 * m * G0) / (HARDWARE.aero.parachuteCd * density * area));
}

/**
 * Профиль ветра: у земли windGround, максимум windJet в струйном течении
 * на ≈ 11 км (гауссов «колокол» шириной 5 км), направление поворачивает
 * вправо на 30° к высоте 10 км (типично для Северного полушария).
 */
export function windAt(cfg: MissionConfig, alt: number): { speed: number; fromDeg: number } {
  const bell = Math.exp(-(((alt - 11000) / 5000) ** 2));
  const speed = cfg.windGround + (cfg.windJet - cfg.windGround) * bell;
  const veer = 30 * Math.min(1, Math.max(0, (alt - cfg.groundElevation) / 10000));
  return { speed: Math.max(0, speed), fromDeg: (cfg.windDirDeg + veer) % 360 };
}

export function initialKinematics(cfg: MissionConfig): Kinematics {
  const air = airAt(cfg.groundElevation, cfg.groundElevation, cfg.groundTempC, cfg.groundRH);
  return {
    phase: 'prelaunch',
    alt: cfg.groundElevation,
    lat: cfg.launchLat,
    lon: cfg.launchLon,
    vz: 0,
    vh: 0,
    heading: 0,
    balloonDiameter: balloonDiameterAt(cfg, air.density),
  };
}

/** Один шаг интегрирования (явный метод Эйлера). Возвращает true, если на этом шаге оболочка лопнула. */
export function stepKinematics(k: Kinematics, cfg: MissionConfig, dt: number): boolean {
  if (k.phase === 'prelaunch' || k.phase === 'landed') return false;
  const air = airAt(k.alt, cfg.groundElevation, cfg.groundTempC, cfg.groundRH);
  let burst = false;

  if (k.phase === 'ascent') {
    k.balloonDiameter = balloonDiameterAt(cfg, air.density);
    if (k.balloonDiameter >= cfg.burstDiameterM) {
      k.phase = 'descent';
      k.balloonDiameter = 0;
      burst = true;
    } else {
      k.vz = ascentRate(cfg, air.density);
    }
  }
  if (k.phase === 'descent') {
    const vTerm = descentTerminalRate(cfg, air.density);
    k.vz = Math.max(k.vz - G0 * dt, -vTerm);
  }

  const w = windAt(cfg, k.alt);
  k.vh = w.speed;
  k.heading = (w.fromDeg + 180) % 360;
  const rad = (k.heading * Math.PI) / 180;
  const dNorth = w.speed * Math.cos(rad) * dt;
  const dEast = w.speed * Math.sin(rad) * dt;
  k.lat += dNorth / 111320;
  k.lon += dEast / (111320 * Math.cos((k.lat * Math.PI) / 180));
  k.alt += k.vz * dt;

  if (k.phase === 'descent' && k.alt <= cfg.groundElevation) {
    k.alt = cfg.groundElevation;
    k.phase = 'landed';
    k.vh = 0;
  }
  return burst;
}

export interface FlightPrediction {
  canFly: boolean;
  freeLiftG: number;
  ascentRate0: number;
  burstAltitude: number;
  ascentTimeS: number;
  flightTimeS: number;
  landingSpeed: number;
  landingLat: number;
  landingLon: number;
  driftKm: number;
  path: [number, number][];
}

/** Предполётный расчёт: тот же интегратор, что и в симуляции, без датчиков. */
export function predictFlight(cfg: MissionConfig): FlightPrediction {
  const F = freeLiftN(cfg);
  const k = initialKinematics(cfg);
  const rho0 = airAt(cfg.groundElevation, cfg.groundElevation, cfg.groundTempC, cfg.groundRH).density;
  const base: FlightPrediction = {
    canFly: F > 0.2,
    freeLiftG: (F / G0) * 1000,
    ascentRate0: ascentRate(cfg, rho0),
    burstAltitude: 0,
    ascentTimeS: 0,
    flightTimeS: 0,
    landingSpeed: descentTerminalRate(cfg, rho0),
    landingLat: cfg.launchLat,
    landingLon: cfg.launchLon,
    driftKm: 0,
    path: [[cfg.launchLat, cfg.launchLon]],
  };
  if (!base.canFly) return base;
  k.phase = 'ascent';
  const dt = 2;
  let t = 0;
  while ((k.phase as Phase) !== 'landed' && t < 12 * 3600) {
    const burst = stepKinematics(k, cfg, dt);
    t += dt;
    if (burst) {
      base.burstAltitude = k.alt;
      base.ascentTimeS = t;
    }
    if (t % 60 === 0) base.path.push([k.lat, k.lon]);
  }
  base.path.push([k.lat, k.lon]);
  base.flightTimeS = t;
  base.landingLat = k.lat;
  base.landingLon = k.lon;
  base.driftKm = haversineKm(cfg.launchLat, cfg.launchLon, k.lat, k.lon);
  return base;
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLon = (lon2 - lon1) * toRad;
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
