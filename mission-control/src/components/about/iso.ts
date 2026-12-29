/**
 * Простая изометрия для линейных рисунков: x вправо-вниз, y влево-вниз, z вверх.
 * cx, cy — куда на рисунке попадает начало координат слоя.
 */
export interface Origin { cx: number; cy: number }
const KX = 0.866, KY = 0.42;

export const iso = (o: Origin, x: number, y: number, z = 0): [number, number] => [o.cx + (x - y) * KX, o.cy + (x + y) * KY - z];
const pt = (p: [number, number]) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
export const poly = (pts: [number, number][], close = true) => `M${pts.map(pt).join('L')}${close ? 'Z' : ''}`;

/** Коробка: верхняя грань и две видимые боковые. x0, y0 — ближний к началу угол, w по x, d по y, h вверх от z0. */
export function box(o: Origin, x0: number, y0: number, w: number, d: number, h: number, z0 = 0): string {
  const x1 = x0 + w, y1 = y0 + d, z1 = z0 + h;
  const top = poly([iso(o, x0, y0, z1), iso(o, x1, y0, z1), iso(o, x1, y1, z1), iso(o, x0, y1, z1)]);
  const left = poly([iso(o, x0, y1, z1), iso(o, x1, y1, z1), iso(o, x1, y1, z0), iso(o, x0, y1, z0)]);
  const right = poly([iso(o, x1, y0, z1), iso(o, x1, y1, z1), iso(o, x1, y1, z0), iso(o, x1, y0, z0)]);
  return top + left + right;
}

/** Прямоугольник, лежащий на высоте z (например контур на плате). */
export const flat = (o: Origin, x0: number, y0: number, w: number, d: number, z = 0) =>
  poly([iso(o, x0, y0, z), iso(o, x0 + w, y0, z), iso(o, x0 + w, y0 + d, z), iso(o, x0, y0 + d, z)]);

/** Отрезок между двумя точками в пространстве слоя. */
export const seg = (o: Origin, a: [number, number, number], b: [number, number, number]) => `M${pt(iso(o, ...a))}L${pt(iso(o, ...b))}`;

/** Контуры модулей для SVG; локальная точка — середина крепления. */
const O: Origin = { cx: 0, cy: 0 };
const contacts = (x: number, y: number, count: number, pitch: number, z: number) =>
  Array.from({ length: count }, (_, i) => flat(O, x + i * pitch, y, 2.3, 4, z)).join('');

export const DRAWN_PARTS = {
  bme280: {
    home: [94, -54], lift: [334, 115],
    body: box(O, -39, -4, 50, 7, 5) + box(O, 9, -13, 23, 27, 4, 3) + box(O, 17, -5, 9, 9, 4, 7),
    lines: contacts(13, 7, 4, 4, 7) + flat(O, 21, -2, 2, 2, 11),
  },
  lora: {
    home: [27, -37], lift: [337, 112],
    body: box(O, -22, -23, 44, 46, 4) + box(O, -14, -15, 28, 30, 6, 4),
    lines: contacts(-19, -23, 8, 5, 4) + contacts(-19, 19, 8, 5, 4) + flat(O, 10, 16, 5, 5, 4),
  },
  gps: {
    home: [-25, -68], lift: [326, 114],
    body: box(O, -26, -25, 52, 50, 3) + box(O, -19, -19, 38, 38, 9, 3) + box(O, -13, -13, 26, 26, 1, 12),
    lines: flat(O, -8, -6, 5, 5, 13) + contacts(-24, 20, 3, 22, 3),
  },
  esp32: {
    home: [-17, 5], lift: [325, 109],
    body: box(O, -20, -35, 40, 70, 4) + box(O, -11, -19, 22, 29, 6, 4) + box(O, -7, 22, 14, 15, 7, 4),
    lines: [flat(O, -5, 35, 10, 2, 9), ...Array.from({ length: 9 }, (_, i) =>
      flat(O, -19, -28 + i * 6, 4, 2, 4) + flat(O, 15, -28 + i * 6, 4, 2, 4))].join(''),
  },
  sd: {
    home: [39, 18], lift: [330, 117],
    body: poly([iso(O, -14, -19, 3), iso(O, 13, -19, 3), iso(O, 17, -13, 3), iso(O, 14, -6, 3),
      iso(O, 17, 4, 3), iso(O, 17, 19, 3), iso(O, -14, 19, 3)]) + box(O, -14, 15, 31, 4, 3),
    lines: contacts(-11, -17, 7, 3.8, 3) + flat(O, -9, 2, 20, 11, 3),
  },
  ina219: {
    home: [-32, 49], lift: [328, 116],
    body: box(O, -23, -21, 46, 42, 4) + box(O, -6, -7, 15, 14, 4, 4) + box(O, -20, -13, 10, 27, 9, 4),
    lines: contacts(-3, 14, 5, 4, 4) + flat(O, -18, -10, 6, 7, 13) + flat(O, -18, 5, 6, 7, 13),
  },
  battery: {
    home: [15, 60], lift: [330, 118],
    body: box(O, -47, -14, 94, 28, 6) + poly([iso(O, -42, -11, 8), iso(O, 40, -11, 8), iso(O, 47, -5, 14), iso(O, 46, 5, 24),
      iso(O, 39, 11, 28), iso(O, -42, 11, 28), iso(O, -48, 6, 23), iso(O, -48, -6, 13)]),
    lines: seg(O, [-42, -2, 25], [40, -2, 25]) + seg(O, [28, -8, 12], [32, 9, 26]),
  },
  ds18b20: {
    home: [-51, 78], lift: [330, 112],
    body: box(O, -33, -5, 33, 10, 10) + box(O, 0, -3, 12, 6, 7) + box(O, 26, -6, 10, 12, 7),
    lines: seg(O, [10, 0, 5], [17, 0, 5]) + seg(O, [17, 0, 5], [23, 4, 5]) + seg(O, [23, 4, 5], [26, 4, 5]),
  },
};
