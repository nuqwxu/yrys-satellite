/**
 * Небо «Подъёма»: три цвета сверху вниз. На 30 км — ровно те же, что на обложке с Землёй, поэтому страница читается как одно небо.
 * Внизу — раннее утро, а не полдень: белый текст виден на любой высоте.
 */
type RGB = [number, number, number];
const hex = (s: string) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)) as RGB;
const STOPS: { km: number; sky: [RGB, RGB, RGB] }[] = [
  { km: 0, sky: [hex('#0c2142'), hex('#1f4a7c'), hex('#6f9fcd')] },
  { km: 11, sky: [hex('#071529'), hex('#143459'), hex('#4478b4')] },
  { km: 30, sky: [hex('#04070c'), hex('#0a1526'), hex('#1a3f70')] },
];

export function ascentSky(altKm: number) {
  let i = 1;
  while (i < STOPS.length - 1 && STOPS[i].km < altKm) i++;
  const a = STOPS[i - 1], b = STOPS[i];
  const k = Math.max(0, Math.min(1, (altKm - a.km) / (b.km - a.km)));
  const [top, middle, bottom] = a.sky.map((from, n) => from.map((v, c) => Math.round(v + (b.sky[n][c] - v) * k)) as RGB);
  return { top, middle, bottom };
}

export const css = (c: RGB) => `rgb(${c.join(' ')})`;

const linear = (v: number) => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
/** Контраст белого текста на этом цвете по WCAG. */
export const whiteContrast = (c: RGB) => {
  const [r, g, b] = c.map((v) => linear(v / 255));
  return 1.05 / (.2126 * r + .7152 * g + .0722 * b + .05);
};
