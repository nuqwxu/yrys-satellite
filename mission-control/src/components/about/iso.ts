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
