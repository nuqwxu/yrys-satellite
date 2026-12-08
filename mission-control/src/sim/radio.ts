/**
 * Модель радиолинии LoRa 433 МГц «спутник → наземная станция».
 *
 * Бюджет линии: RSSI = P_tx + G_tx(угол) + G_rx − L_кабель − FSPL − L_рельеф
 *  - FSPL — потери в свободном пространстве (формула Фрииса);
 *  - G_tx — диаграмма вертикального штыря: провал прямо под спутником;
 *  - L_рельеф — добавка до 20 дБ при угле места < 5° (рельеф, деревья, зона Френеля);
 *  - связь невозможна за радиогоризонтом (4,12·(√h₁+√h₂) км).
 * Вероятность потери пакета — логистическая функция запаса по отношению сигнал/шум
 * относительно порога демодуляции LoRa (паспорт SX1278).
 * Погрешность оценки RSSI: ±6 дБ (ориентация антенн, раскачивание, помехи).
 */
import { HARDWARE } from './config';

const L = HARDWARE.lora;

/** Порог демодуляции по SNR, дБ, для SF7…SF12. */
export const SNR_LIMIT: Record<number, number> = { 7: -7.5, 8: -10, 9: -12.5, 10: -15, 11: -17.5, 12: -20 };

export function fsplDb(distanceKm: number, freqMHz: number): number {
  return 20 * Math.log10(Math.max(distanceKm, 0.001)) + 20 * Math.log10(freqMHz) + 32.44;
}

export const noiseFloorDbm = () => -174 + 10 * Math.log10(L.bandwidthHz) + L.noiseFigureDb;

export const radioHorizonKm = (hSatM: number, hAntM: number) =>
  4.12 * (Math.sqrt(Math.max(0, hSatM)) + Math.sqrt(hAntM));

/** Время передачи пакета LoRa, с (формула из паспорта Semtech SX1276/78). */
export function loraAirtimeS(payloadBytes: number, sf: number): number {
  const bw = L.bandwidthHz;
  const tSym = Math.pow(2, sf) / bw;
  const de = sf >= 11 ? 1 : 0; // low data rate optimize
  const num = 8 * payloadBytes - 4 * sf + 28 + 16; // CRC включён, явный заголовок
  const nPayload = 8 + Math.max(Math.ceil(num / (4 * (sf - 2 * de))) * L.codingRate, 0);
  return (L.preamble + 4.25) * tSym + nPayload * tSym;
}

export interface LinkState {
  distanceKm: number;
  elevationDeg: number;
  horizonKm: number;
  inSight: boolean;
  rssi: number;
  snr: number;
  marginDb: number;
  /** вероятность потери пакета 0…1 */
  per: number;
}

export function linkBudget(
  groundDistanceKm: number,
  heightAboveStationM: number,
  txPowerDbm: number,
  sf: number,
  fadingDb = 0,
): LinkState {
  const h = Math.max(heightAboveStationM, 0);
  const distanceKm = Math.sqrt(groundDistanceKm ** 2 + (h / 1000) ** 2);
  const elevationDeg = (Math.atan2(h / 1000, Math.max(groundDistanceKm, 1e-6)) * 180) / Math.PI;
  const horizonKm = radioHorizonKm(h + L.groundAntennaHeightM, L.groundAntennaHeightM);
  const inSight = groundDistanceKm <= horizonKm;
  const pattern = 20 * Math.log10(Math.max(Math.cos((elevationDeg * Math.PI) / 180), 0.1));
  const terrain = elevationDeg < 5 ? 20 * (1 - elevationDeg / 5) : 0;
  const rssi =
    txPowerDbm + L.txAntennaGainDbi + pattern + L.rxAntennaGainDbi - L.cableLossDb -
    fsplDb(distanceKm, L.freqMHz) - terrain + fadingDb;
  const snr = rssi - noiseFloorDbm();
  const marginDb = snr - SNR_LIMIT[sf];
  const per = inSight ? 1 / (1 + Math.exp(marginDb / 1.5)) : 1;
  return { distanceKm, elevationDeg, horizonKm, inSight, rssi, snr, marginDb, per };
}
