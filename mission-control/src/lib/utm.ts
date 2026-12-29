const RAD = Math.PI / 180;

/** Широта и долгота → метры на восток и север в проекции UTM (эллипсоид WGS 84). В ней сделаны снимки Sentinel-2. */
export function utm(lat: number, lon: number, zone: number) {
  const a = 6378137, f = 1 / 298.257223563, k = .9996;
  const e = f * (2 - f), e1 = e / (1 - e);
  const p = lat * RAD, sin = Math.sin(p), cos = Math.cos(p);
  const n = a / Math.sqrt(1 - e * sin * sin);
  const t = Math.tan(p) ** 2, c = e1 * cos * cos;
  const d = (lon - (zone * 6 - 183)) * RAD * cos;
  const m = a * ((1 - e / 4 - 3 * e ** 2 / 64 - 5 * e ** 3 / 256) * p - (3 * e / 8 + 3 * e ** 2 / 32 + 45 * e ** 3 / 1024) * Math.sin(2 * p)
    + (15 * e ** 2 / 256 + 45 * e ** 3 / 1024) * Math.sin(4 * p) - 35 * e ** 3 / 3072 * Math.sin(6 * p));
  return {
    east: 500000 + k * n * (d + (1 - t + c) * d ** 3 / 6 + (5 - 18 * t + t * t + 72 * c - 58 * e1) * d ** 5 / 120),
    north: k * (m + n * Math.tan(p) * (d * d / 2 + (5 - t + 9 * c + 4 * c * c) * d ** 4 / 24 + (61 - 58 * t + t * t + 600 * c - 330 * e1) * d ** 6 / 720)),
  };
}
