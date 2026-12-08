/** Детерминированный генератор (mulberry32): одинаковое зерно даёт одинаковый шум датчиков. */
export class Rng {
  private s: number;
  constructor(seed: number) {
    this.s = seed >>> 0;
  }
  /** равномерно на [0, 1) */
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  /** равномерно на [-a, a] */
  uniform(a: number): number {
    return (this.next() * 2 - 1) * a;
  }
  /** нормальное распределение N(0, sigma), преобразование Бокса — Мюллера */
  gauss(sigma: number): number {
    const u = Math.max(this.next(), 1e-12);
    const v = this.next();
    return sigma * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
}

/** Кусочно-линейная интерполяция по таблице [[x, y], …] с возрастающим x. */
export function interp(table: readonly (readonly [number, number])[], x: number): number {
  if (x <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) {
    if (x <= table[i][0]) {
      const [x0, y0] = table[i - 1];
      const [x1, y1] = table[i];
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
  }
  return table[table.length - 1][1];
}
