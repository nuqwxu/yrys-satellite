/**
 * Модель питания: Li-ion аккумулятор + потребители на шине 3,3 В.
 *
 * Допущения:
 *  - ЭДС аккумулятора зависит только от заряда (таблица для типового элемента 18650);
 *  - на холоде падает доступная ёмкость и растёт внутреннее сопротивление
 *    (таблицы по типовым графикам производителей; разброс между элементами ±15 %);
 *  - преобразователь напряжения имеет постоянный КПД 85 %;
 *  - токи потребителей — средние паспортные значения (разброс ±20 %).
 */
import { HARDWARE, type MissionConfig } from './config';
import { interp } from './rng';

/** ЭДС (В) от степени заряда 0…1. */
const OCV = [
  [0, 3.0], [0.05, 3.45], [0.1, 3.68], [0.2, 3.74], [0.3, 3.77], [0.4, 3.79],
  [0.5, 3.82], [0.6, 3.87], [0.7, 3.92], [0.8, 3.98], [0.9, 4.06], [1, 4.2],
] as const;
/** Доля доступной ёмкости от температуры элемента, °C. */
const CAPACITY_FACTOR = [
  [-40, 0.2], [-30, 0.42], [-20, 0.62], [-10, 0.78], [0, 0.88], [10, 0.95], [25, 1],
] as const;
/** Множитель внутреннего сопротивления от температуры. */
const RESISTANCE_FACTOR = [[-30, 8], [-20, 5], [-10, 3], [0, 2], [25, 1]] as const;
/** Ток передатчика SX1278 (мА) от мощности (дБм), выход PA_BOOST — приближение по паспорту. */
const TX_CURRENT = [[2, 35], [10, 50], [14, 70], [17, 87], [20, 120]] as const;

export const openCircuitVoltage = (soc: number) => interp(OCV, Math.max(0, Math.min(1, soc)));
export const capacityFactor = (tempC: number) => interp(CAPACITY_FACTOR, tempC);
export const resistanceFactor = (tempC: number) => interp(RESISTANCE_FACTOR, tempC);
export const txCurrentMa = (dbm: number) => interp(TX_CURRENT, dbm);

export interface Consumer {
  id: 'mcu' | 'gps' | 'radio' | 'sd' | 'sensors';
  ma: number;
}

/** Средние токи потребителей на шине 3,3 В, мА. */
export function consumers(cfg: MissionConfig, airtimeS: number, gpsOn = true, sdOn = true): Consumer[] {
  const duty = Math.min(1, airtimeS / cfg.telemetryIntervalS);
  const radio = HARDWARE.lora.standbyMa * (1 - duty) + txCurrentMa(cfg.txPowerDbm) * duty;
  const sd = sdOn ? HARDWARE.sd.idleMa + HARDWARE.sd.writeMa * HARDWARE.sd.writeTimeS : 0;
  return [
    { id: 'mcu', ma: HARDWARE.mcu.currentMa },
    { id: 'gps', ma: gpsOn ? HARDWARE.gps.currentMa : 0 },
    { id: 'radio', ma: radio },
    { id: 'sd', ma: sd },
    { id: 'sensors', ma: HARDWARE.bme280.currentMa + HARDWARE.ds18b20.currentMa + HARDWARE.ina219.currentMa },
  ];
}

export interface BatteryState {
  soc: number; // 0…1
  voltage: number; // В под нагрузкой
  currentMa: number; // ток от аккумулятора
  powerW: number; // мощность, превращающаяся в тепло внутри корпуса
  alive: boolean;
}

export function stepBattery(
  state: BatteryState,
  cfg: MissionConfig,
  railCurrentMa: number,
  cellTempC: number,
  dt: number,
): void {
  if (!state.alive) {
    state.currentMa = 0;
    state.powerW = 0;
    state.voltage = openCircuitVoltage(state.soc);
    return;
  }
  const b = HARDWARE.battery;
  const powerW = ((railCurrentMa / 1000) * b.railV) / b.converterEfficiency;
  const ocv = openCircuitVoltage(state.soc);
  const r = b.internalResistanceOhm * resistanceFactor(cellTempC);
  // P = I·(E − I·r) → меньший корень квадратного уравнения
  const disc = ocv * ocv - 4 * r * powerW;
  const current = disc > 0 ? (ocv - Math.sqrt(disc)) / (2 * r) : ocv / (2 * r);
  const voltage = ocv - current * r;
  const usableAh = (cfg.batteryMah / 1000) * capacityFactor(cellTempC);
  state.soc = Math.max(0, state.soc - (current * dt) / 3600 / usableAh);
  state.voltage = voltage;
  state.currentMa = current * 1000;
  state.powerW = powerW;
  if (voltage < b.cutoffV || state.soc <= 0) {
    state.alive = false;
    state.currentMa = 0;
    state.powerW = 0;
  }
}

/** Тепловое сопротивление стенок корпуса, К/Вт: R = d / (k·A) (+ 1,5 К/Вт без утеплителя). */
export function thermalResistance(cfg: MissionConfig): number {
  const t = HARDWARE.thermal;
  return 1.5 + cfg.insulationMm / 1000 / (t.foamConductivity * t.boxAreaM2);
}

/**
 * Температура внутри корпуса — одноузловая тепловая модель:
 *   C·dT/dt = P − (T − T_нар)/R
 * Не учитывается нагрев Солнцем (днём в стратосфере даёт +5…+15 °C) и
 * ослабление конвекции в разреженном воздухе.
 */
export function stepThermal(tInt: number, tOut: number, powerW: number, cfg: MissionConfig, dt: number): number {
  const C = (cfg.payloadMassG / 1000) * HARDWARE.thermal.specificHeat;
  const R = thermalResistance(cfg);
  return tInt + (dt * (powerW - (tInt - tOut) / R)) / C;
}
