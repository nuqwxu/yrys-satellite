import { describe, expect, it } from 'vitest';
import { ASCENT_BURST_START, BURST_DURATION_MS, burstPose, fallTime, flightBurst } from '../src/components/scene/burstPose';
import { BALLOON_BASE_Y, balloonRadius, stageView } from '../src/components/scene/balloonLayout';
import { ACROSS, ALONG, crackAt, ENVELOPE, makeShreds, pleat, poseShred, SHRED_VERTICES, shredFade } from '../src/components/scene/shreds';

const shreds = makeShreds();
const posed = (index: number, b: number) => {
  const out = new Float32Array(SHRED_VERTICES * 3);
  poseShred(shreds[index], b, out);
  return out;
};

describe('Разрыв оболочки', () => {
  it('до прокола ленты лежат точно на оболочке', () => {
    for (const [i, shred] of shreds.entries()) {
      const at = posed(i, 0);
      for (let n = 0; n < at.length; n++) expect(Math.abs(at[n] - shred.rest[n])).toBeLessThan(1e-5);
      for (let n = 0; n < SHRED_VERTICES; n++) {
        const [x, y, z] = shred.rest.subarray(n * 3, n * 3 + 3);
        // радиус точки совпадает с контуром оболочки на этой высоте
        const above = Math.max(1, ENVELOPE.findIndex(([, h]) => h >= y - 1e-6));
        const [r0, y0] = ENVELOPE[above - 1], [r1, y1] = ENVELOPE[above];
        const radius = r0 + (r1 - r0) * Math.min(1, Math.max(0, (y - y0) / (y1 - y0)));
        expect(Math.abs(Math.hypot(x, z) / pleat(x, y, z) - radius)).toBeLessThan(.02);
      }
    }
  });

  it('ленты покрывают оболочку без дыр: соседние края совпадают', () => {
    const key = (p: ArrayLike<number>) => Array.from(p, (v) => v.toFixed(3)).join();
    const edge = (i: number, c: number, a: number) => shreds[i].rest.subarray((a * (ACROSS + 1) + c) * 3, (a * (ACROSS + 1) + c) * 3 + 3);
    // у каждой ленты, которая не доходит до дальней точки, конец — это начало следующей
    const starts = new Set(shreds.flatMap((_, i) => [key(edge(i, 0, 0)), key(edge(i, ACROSS, 0)), key(edge(i, 0, ALONG)), key(edge(i, ACROSS, ALONG))]));
    expect(shreds.length).toBeGreaterThan(100);
    // четыре угла на ленту, но почти каждый угол общий с соседями
    expect(starts.size).toBeLessThan(shreds.length * 2.6);
    expect(shreds.some((s) => s.tied)).toBe(true);
    expect(shreds.filter((s) => s.tied).length).toBeLessThan(shreds.length / 3);
  });

  it('трещина бежит от прокола к дальней стороне за десятую долю разрыва', () => {
    for (let i = 1; i <= 50; i++) expect(crackAt(Math.PI * i / 50)).toBeGreaterThan(crackAt(Math.PI * (i - 1) / 50));
    expect(crackAt(Math.PI)).toBeLessThan(.12);
    const far = shreds.findIndex((s) => !s.tied && Math.min(...s.free) > .07);
    const still = posed(far, .05);
    for (let n = 0; n < still.length; n++) expect(Math.abs(still[n] - shreds[far].rest[n])).toBeLessThan(1e-5);
  });

  it('оторванные ленты сжимаются, как отпущенная резинка, и потом пропадают из виду', () => {
    const span = (p: Float32Array) => {
      const axes = [0, 1, 2].map((axis) => {
        const values = Array.from({ length: SHRED_VERTICES }, (_, n) => p[n * 3 + axis]);
        return Math.max(...values) - Math.min(...values);
      });
      return Math.hypot(...axes);
    };
    for (const [i, shred] of shreds.entries()) {
      if (shred.tied) continue;
      expect(span(posed(i, .3)), `лента ${i}`).toBeLessThan(span(shred.rest) * .85);
    }
    expect(shredFade(.2)).toBe(1);
    expect(shredFade(.7)).toBe(0);
  });

  it('движение непрерывно и всегда повторяется одинаково', () => {
    for (const index of [0, 40, 80, shreds.findIndex((s) => s.tied)]) {
      let previous = posed(index, 0);
      for (let i = 1; i <= 1500; i++) {
        const now = posed(index, i / 1500);
        for (let n = 0; n < now.length; n++) expect(Math.abs(now[n] - previous[n])).toBeLessThan(.12);
        previous = now;
      }
      expect(posed(index, .37)).toEqual(posed(index, .37));
    }
    let previous = Object.values(burstPose(0));
    for (let i = 1; i <= 1000; i++) {
      const now = Object.values(burstPose(i / 1000));
      now.forEach((value, k) => expect(Math.abs(value - previous[k])).toBeLessThan(.02));
      previous = now;
    }
    expect(burstPose(1).open).toBe(1);
  });

  it('держит 3 секунды по часам и сразу завершает повторы и переход к посадке', () => {
    const start = flightBurst({ phase: 'ascent' }, 'descent', 5000, false);
    expect(BURST_DURATION_MS).toBe(3000);
    expect(ASCENT_BURST_START).toBeLessThan(1);
    expect(start.b).toBe(0);
    expect(flightBurst(start, 'descent', 6500, false).b).toBe(.5);
    expect(flightBurst(start, 'descent', 8000, false).b).toBe(1);
    expect(flightBurst(start, 'descent', 6500, true).b).toBeUndefined();
    expect(flightBurst(start, 'landed', 6500, false).b).toBeUndefined();
    expect(flightBurst(start, 'prelaunch', 6500, false).started).toBeUndefined();
    expect(flightBurst({ phase: 'ascent' }, 'landed', 5000, false).b).toBeUndefined();
  });

  it('держит YRYS на вершине, пока рвётся оболочка, и только потом отпускает вниз', () => {
    expect(burstPose(.2).release).toBeGreaterThan(.8);
    expect(fallTime(.2)).toBe(0);
    expect(fallTime(1)).toBe(1);
    for (let i = 1; i <= 100; i++) expect(fallTime(i / 100)).toBeGreaterThanOrEqual(fallTime((i - 1) / 100));
  });

  it.each([1440 / 610, 375 / 430, 320 / 300, .6])('крупный план вмещает оболочку целиком (стороны кадра %s)', (aspect) => {
    const radius = balloonRadius(6.02);
    const view = stageView(radius, 1, 0, aspect);
    expect(view.top).toBeGreaterThan(BALLOON_BASE_Y + 2.32 * radius);
    expect(view.top - view.height).toBeLessThan(BALLOON_BASE_Y);
    expect(2 * radius).toBeLessThan(view.height * aspect * .85);
    expect(view.height).toBeLessThan(stageView(radius, 0, 0).height);
  });
});
