import type { EarthView } from './earthGl';

/**
 * Откуда страница смотрит на Землю ниже обложки. Кривизна горизонта усилена для наглядности:
 * с 30 км он изогнут едва заметно, а здесь радиус шара подобран по ширине экрана.
 */
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** Горизонт под графиком полёта: край Земли на top px от верха слоя, ниже — облака и степь. */
export const horizonView = (top: number) => (w: number, _h: number): EarthView => {
  const r = Math.max(w * (w < 760 ? 2.1 : 1.35), 900);
  return { r, cx: w / 2, cy: top + r, lat: -17, lon: 61, clouds: .95 };
};

/** «Подъём»: у земли горизонт высокий и плоский, чем выше аэростат, тем он ниже и круглее. k — доля высоты разрыва. */
export function ascentView(w: number, h: number, k: number): EarthView {
  const phone = w < 760;
  const near = Math.max(w * (phone ? 13 : 7), 5200);
  const far = Math.max(w * (phone ? 2.5 : 1.55), 1000);
  const r = near * Math.pow(far / near, Math.pow(k, .72));
  const top = h * mix(phone ? .80 : .82, phone ? .76 : .735, k);
  return { r, cx: w / 2, cy: top + r, lat: mix(-37, -24, k), lon: mix(67, 69, k), clouds: mix(.35, 1, Math.min(1, k * 1.8)), drift: .0025 * k };
}

const RAD = Math.PI / 180;

/** «Цель миссии»: Земля повёрнута так, что место старта (lat, lon) попадает ровно в точку (x, y) экрана. */
export function launchView(w: number, x: number, y: number, lat: number, lon: number): EarthView {
  const r = Math.max(w * 1.35, 1000);
  const cx = w / 2;
  // край Земли чуть выше старта; чем дальше старт от середины, тем ниже там поверхность
  const cy = y + r * Math.min(.95, .97 * Math.sqrt(1 - ((x - cx) / r) ** 2));
  const b = lat * RAD;
  const a = Math.asin(Math.max(-1, Math.min(1, (x - cx) / (r * Math.max(.05, Math.cos(b))))));
  const z = Math.cos(b) * Math.cos(a);
  const tilt = Math.atan2(Math.sin(b), z) - Math.asin(Math.max(-1, Math.min(1, (cy - y) / r / Math.hypot(Math.sin(b), z))));
  return { r, cx, cy, lat: tilt / RAD, lon: lon - a / RAD, clouds: .7 };
}
