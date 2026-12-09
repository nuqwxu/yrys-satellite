/** Международная стандартная атмосфера (ISA / US Standard Atmosphere 1976), 0–47 км.
 *  Это модель «средней» атмосферы: реальная погода отличается на ±10–15 °C и десятки гПа. */

const g0 = 9.80665;
const R = 287.053;
// [основание слоя, м; температура на основании, K; градиент, K/м; давление на основании, Па]
const LAYERS: [number, number, number, number][] = [
  [0, 288.15, -0.0065, 101325],
  [11000, 216.65, 0, 22632.06],
  [20000, 216.65, 0.001, 5474.889],
  [32000, 228.65, 0.0028, 868.0187],
  [47000, 270.65, 0, 110.9063],
];

function layerOf(h: number) {
  let L = LAYERS[0];
  for (const l of LAYERS) if (h >= l[0]) L = l;
  return L;
}

/** Температура, °C */
export function isaTemperature(h: number): number {
  const [hb, Tb, a] = layerOf(Math.max(0, Math.min(h, 51000)));
  return Tb + a * (Math.max(0, Math.min(h, 51000)) - hb) - 273.15;
}

/** Давление, гПа */
export function isaPressure(h: number): number {
  const hh = Math.max(-500, Math.min(h, 51000));
  const [hb, Tb, a, pb] = layerOf(Math.max(0, hh));
  const dh = hh - hb;
  const p = a === 0 ? pb * Math.exp((-g0 * dh) / (R * Tb)) : pb * Math.pow(Tb / (Tb + a * dh), g0 / (R * a));
  return p / 100;
}

/** Плотность, кг/м³ */
export function isaDensity(h: number): number {
  return (isaPressure(h) * 100) / (R * (isaTemperature(h) + 273.15));
}

/** Барометрическая высота по давлению (обратная функция ISA), м.
 *  Это ВЫЧИСЛЕННАЯ величина: зависит от погоды, погрешность — десятки метров. */
export function pressureAltitude(pHpa: number, p0Hpa = 1013.25): number {
  // поправка на давление у земли (QNH): сдвигаем шкалу
  const p = (pHpa * 1013.25) / p0Hpa;
  let lo = -500;
  let hi = 51000;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (isaPressure(mid) > p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
