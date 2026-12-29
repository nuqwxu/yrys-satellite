import { describe, expect, it } from 'vitest';
import { ascentSky, whiteContrast } from '../src/components/scene/skyColor';
import { DEFAULT_CONFIG } from '../src/sim/config';
import { SimEngine } from '../src/sim/engine';
import { altitudeOnProfile, flightFacts } from '../src/lib/flightFacts';
import { BALLOON_BASE_Y, BALLOON_MAX_M, balloonRadius, TRAIN_HEIGHT } from '../src/components/scene/balloonLayout';

describe('Профиль и кадрирование связки', () => {
  it('сохраняет высоту старта, точную вершину, время разрыва и посадку', () => {
    const cfg = { ...DEFAULT_CONFIG, groundElevation: 940 };
    const engine = new SimEngine(cfg);
    engine.runToEnd();
    const data = flightFacts(cfg)!;
    expect(data.profile[0]).toEqual({ t: 0, km: .94 });
    expect(data.profile.at(-1)).toEqual({ t: engine.t, km: .94 });
    expect(data.burstTimeS).toBe(engine.counters.burstTime);
    expect(data.burstKm).toBe(engine.counters.burstAlt! / 1000);
    expect(data.peak.km).toBe(engine.counters.maxAlt / 1000);
    expect(data.profile).toContainEqual(data.peak);
    expect(altitudeOnProfile(data.profile, data.peak.t)).toBe(data.peak.km);
    expect(data.profile.every((p, i) => !i || p.t > data.profile[i - 1].t)).toBe(true);
  });

  it('интерполирует высоту между двумя точками', () => {
    expect(altitudeOnProfile([{ t: 0, km: .5 }, { t: 10, km: 1.5 }], 5)).toBe(1);
  });

  it('размещает верх оболочки на 4 процентах высоты и куб на 88', () => {
    const top = BALLOON_BASE_Y + 2.32 * balloonRadius(BALLOON_MAX_M);
    expect(.88 - top / TRAIN_HEIGHT).toBeCloseTo(.04);
    expect(balloonRadius(2)).toBeLessThan(balloonRadius(6));
  });
});

describe('Небо «Подъёма»', () => {
  it('белый текст читается на любой высоте', () => {
    for (let alt = 0; alt <= 45; alt += .25) {
      const { top, middle } = ascentSky(alt); // текст стоит в верхних двух третях неба
      expect(whiteContrast(top), `${alt} км`).toBeGreaterThanOrEqual(4.5);
      expect(whiteContrast(middle), `${alt} км`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('темнеет с высотой и на 30 км совпадает с фоном страницы', () => {
    for (let alt = 1; alt <= 45; alt++) expect(whiteContrast(ascentSky(alt).top)).toBeGreaterThanOrEqual(whiteContrast(ascentSky(alt - 1).top));
    expect(ascentSky(30).top).toEqual([4, 7, 12]);
    expect(ascentSky(45)).toEqual(ascentSky(30));
  });
});
