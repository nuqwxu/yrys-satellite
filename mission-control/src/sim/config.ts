/**
 * Параметры миссии и характеристики оборудования.
 *
 * ВАЖНО: список оборудования (HARDWARE) — это типовой бюджетный набор для
 * школьного CubeSat. Если ваша сборка отличается, поменяйте значения здесь —
 * все модели возьмут их отсюда.
 */

export interface MissionConfig {
  launchLat: number;
  launchLon: number;
  /** высота места старта над уровнем моря, м */
  groundElevation: number;
  groundTempC: number;
  groundRH: number;
  /** ветер у земли, м/с */
  windGround: number;
  /** ветер в струйном течении (≈ 11 км), м/с */
  windJet: number;
  /** направление, ОТКУДА дует ветер, градусы (270 = западный) */
  windDirDeg: number;
  /** масса спутника с парашютом и стропами, г */
  payloadMassG: number;
  /** масса оболочки аэростата, г */
  balloonMassG: number;
  /** диаметр разрыва оболочки по паспорту, м */
  burstDiameterM: number;
  /** объём гелия при заправке, м³ */
  heliumM3: number;
  parachuteDiameterM: number;
  /** толщина пенопластовой теплоизоляции, мм */
  insulationMm: number;
  batteryMah: number;
  /** период отправки радиопакета, с */
  telemetryIntervalS: number;
  txPowerDbm: number;
  spreadingFactor: 7 | 8 | 9 | 10 | 11 | 12;
  /** зерно генератора шума датчиков (одинаковое зерно → одинаковый полёт) */
  seed: number;
}

export const BALLOON_PRESETS = [
  { massG: 350, burstDiameterM: 4.12 },
  { massG: 600, burstDiameterM: 6.02 },
  { massG: 1000, burstDiameterM: 7.86 },
] as const;

export const DEFAULT_CONFIG: MissionConfig = {
  launchLat: 51.0906,
  launchLon: 71.4184,
  groundElevation: 350,
  groundTempC: 15,
  groundRH: 55,
  windGround: 4,
  windJet: 22,
  windDirDeg: 270,
  payloadMassG: 500,
  balloonMassG: 600,
  burstDiameterM: 6.02,
  heliumM3: 1.6,
  parachuteDiameterM: 0.8,
  insulationMm: 20,
  batteryMah: 3000,
  telemetryIntervalS: 5,
  txPowerDbm: 17,
  spreadingFactor: 9,
  seed: 2026,
};

export const HARDWARE = {
  mcu: { name: 'ESP32 DevKit', currentMa: 40 }, // Wi-Fi/BT выключены
  bme280: {
    name: 'BME280',
    currentMa: 0.1,
    tempAccuracy: 1.0, // °C (паспорт: ±1,0 в диапазоне 0…65; ±1,5 ниже нуля)
    tempNoise: 0.05,
    tempMin: -40, // рабочий диапазон
    pressAccuracyHpa: 1.0,
    pressNoiseHpa: 0.03,
    pressMinHpa: 300, // ниже — вне паспортного диапазона
    humAccuracy: 3.0,
    humNoise: 0.1,
    tempLagS: 5,
  },
  ds18b20: { name: 'DS18B20', currentMa: 1, accuracy: 0.5, resolution: 0.0625 },
  gps: {
    name: 'u-blox NEO-6M',
    currentMa: 45,
    horizSigmaM: 2.5,
    vertSigmaM: 5,
    speedSigma: 0.1,
    maxAltitudeM: 50000, // только в режиме «Airborne < 1g»
  },
  lora: {
    name: 'SX1278 (Ra-02), 433 МГц',
    freqMHz: 433,
    bandwidthHz: 125000,
    codingRate: 5, // 4/5
    preamble: 8,
    standbyMa: 1.6,
    txAntennaGainDbi: 2.15, // четвертьволновый штырь / диполь
    rxAntennaGainDbi: 5, // наземная антенна (Yagi / GP)
    cableLossDb: 2,
    noiseFigureDb: 6,
    groundAntennaHeightM: 2,
  },
  sd: { name: 'MicroSD (SPI)', idleMa: 0.5, writeMa: 60, writeTimeS: 0.05, flushEvery: 10 },
  ina219: { name: 'INA219', currentMa: 1, voltResolution: 0.004, currentResolutionMa: 0.1 },
  battery: {
    name: 'Li-ion 18650',
    internalResistanceOhm: 0.06,
    cutoffV: 3.0,
    converterEfficiency: 0.85,
    railV: 3.3,
  },
  thermal: {
    foamConductivity: 0.035, // Вт/(м·К), пенополистирол
    boxAreaM2: 0.06, // поверхность куба 10×10×10 см
    specificHeat: 1000, // Дж/(кг·К), эффективная
  },
  aero: { balloonCd: 0.25, parachuteCd: 0.75 },
} as const;

/** Допустимые диапазоны настроек (для формы и проверки). */
export const LIMITS: Record<string, [number, number, number]> = {
  launchLat: [-85, 85, 0.0001],
  launchLon: [-180, 180, 0.0001],
  groundElevation: [0, 3000, 10],
  groundTempC: [-30, 40, 1],
  groundRH: [5, 100, 1],
  windGround: [0, 15, 0.5],
  windJet: [0, 60, 1],
  windDirDeg: [0, 359, 5],
  payloadMassG: [100, 1500, 10],
  heliumM3: [0.3, 5, 0.05],
  parachuteDiameterM: [0.3, 2, 0.05],
  insulationMm: [0, 50, 1],
  batteryMah: [200, 7000, 100],
  telemetryIntervalS: [1, 60, 1],
  txPowerDbm: [2, 20, 1],
  seed: [1, 99999, 1],
};
