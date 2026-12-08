/**
 * Модель атмосферы — Международная стандартная атмосфера (ISA, ISO 2533:1975).
 *
 * Допущения:
 *  - воздух — идеальный сухой газ в гидростатическом равновесии;
 *  - температура меняется по слоям линейно (градиенты ISA);
 *  - давление на уровне моря 1013,25 гПа;
 *  - реальная погода (фронты, инверсии) не учитывается. Фактический профиль
 *    температуры в день запуска может отличаться от ISA на ±10…15 °C.
 *
 * Единственная настройка — сдвиг температуры (deltaT), чтобы температура
 * у земли совпала с заданной пользователем. Сдвиг затухает к тропопаузе:
 * стратосфера слабо зависит от погоды у поверхности.
 */

export const G0 = 9.80665; // м/с²
export const R_AIR = 287.053; // Дж/(кг·К), удельная газовая постоянная сухого воздуха
export const P0 = 101325; // Па
export const T0 = 288.15; // К

/** Слои ISA: высота основания (м), температура основания (К), градиент (К/м). */
const LAYERS: { h: number; T: number; L: number; p: number }[] = (() => {
  const defs = [
    { h: 0, L: -0.0065 },
    { h: 11000, L: 0 },
    { h: 20000, L: 0.001 },
    { h: 32000, L: 0.0028 },
    { h: 47000, L: 0 },
  ];
  const out: { h: number; T: number; L: number; p: number }[] = [];
  let T = T0;
  let p = P0;
  for (let i = 0; i < defs.length; i++) {
    out.push({ h: defs[i].h, T, L: defs[i].L, p });
    if (i + 1 < defs.length) {
      const dh = defs[i + 1].h - defs[i].h;
      const L = defs[i].L;
      if (L === 0) {
        p = p * Math.exp((-G0 * dh) / (R_AIR * T));
      } else {
        const T1 = T + L * dh;
        p = p * Math.pow(T1 / T, -G0 / (R_AIR * L));
        T = T1;
      }
    }
  }
  return out;
})();

function layerAt(h: number) {
  let layer = LAYERS[0];
  for (const l of LAYERS) if (h >= l.h) layer = l;
  return layer;
}

/** Температура ISA, К. */
export function isaTemperature(h: number): number {
  const hc = Math.max(0, Math.min(h, 51000));
  const l = layerAt(hc);
  return l.T + l.L * (hc - l.h);
}

/** Давление ISA, Па (барометрическая формула по слоям). */
export function isaPressure(h: number): number {
  const hc = Math.max(-500, Math.min(h, 51000));
  const l = layerAt(Math.max(0, hc));
  const dh = hc - l.h;
  if (l.L === 0) return l.p * Math.exp((-G0 * dh) / (R_AIR * l.T));
  return l.p * Math.pow((l.T + l.L * dh) / l.T, -G0 / (R_AIR * l.L));
}

/** Обратная задача: высота по давлению (так считает бортовой барометрический высотомер). */
export function isaAltitudeFromPressure(pPa: number): number {
  const p = Math.max(pPa, 1);
  let l = LAYERS[0];
  for (const x of LAYERS) if (p <= x.p) l = x;
  if (l.L === 0) return l.h - ((R_AIR * l.T) / G0) * Math.log(p / l.p);
  return l.h + (l.T / l.L) * (Math.pow(p / l.p, (-R_AIR * l.L) / G0) - 1);
}

export interface AirState {
  /** температура воздуха, °C */
  tempC: number;
  /** давление, Па */
  pressure: number;
  /** плотность, кг/м³ */
  density: number;
  /** относительная влажность, % */
  humidity: number;
}

/** Давление насыщенного пара над водой, гПа (формула Магнуса, погрешность < 0,4 % при −40…+50 °C). */
export function saturationVaporPressure(tempC: number): number {
  return 6.112 * Math.exp((17.62 * tempC) / (243.12 + tempC));
}

/** Сдвиг температуры относительно ISA: полный у земли, нулевой с 11 км. */
export function tempOffset(h: number, groundElev: number, groundTempC: number): number {
  const delta = groundTempC + 273.15 - isaTemperature(groundElev);
  const k = Math.max(0, Math.min(1, (11000 - h) / (11000 - groundElev)));
  return delta * k;
}

/**
 * Относительная влажность окружающего воздуха, %.
 * Эмпирическое приближение: в тропосфере влажность убывает экспоненциально
 * с масштабом высоты 6 км, в стратосфере воздух очень сухой (≈ 2–5 %).
 * Облачные слои не моделируются.
 */
export function ambientHumidity(h: number, groundElev: number, groundRH: number): number {
  const agl = Math.max(0, h - groundElev);
  return Math.max(3, groundRH * Math.exp(-agl / 6000));
}

export function airAt(h: number, groundElev: number, groundTempC: number, groundRH: number): AirState {
  const T = isaTemperature(h) + tempOffset(h, groundElev, groundTempC);
  const p = isaPressure(h);
  return {
    tempC: T - 273.15,
    pressure: p,
    density: p / (R_AIR * T),
    humidity: ambientHumidity(h, groundElev, groundRH),
  };
}
