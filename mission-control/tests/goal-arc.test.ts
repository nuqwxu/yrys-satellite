import { describe, expect, it } from 'vitest';
import { project } from '../src/components/earth/earthGl';
import { launchView } from '../src/components/earth/views';
import { flightFacts } from '../src/lib/flightFacts';
import { flightPath, goalLayout } from '../src/lib/goalArc';
import { DEFAULT_CONFIG } from '../src/sim/config';
import { SimEngine } from '../src/sim/engine';

const path = flightPath(flightFacts(DEFAULT_CONFIG)!);

describe('Дуга «Цели миссии»', () => {
  it('повторяет журнал симуляции: вершина, посадка, записи на карте', () => {
    const engine = new SimEngine(DEFAULT_CONFIG);
    engine.runToEnd();
    const last = engine.log.at(-1)!;
    expect(path.records).toBe(engine.counters.sdRecords);
    expect(path.peak.y).toBeCloseTo((engine.counters.maxAlt - engine.log[0].alt) / 1000, 6);
    // distanceKm — расстояние по прямой до станции, у земли оно почти равно пути над землёй
    expect(Math.abs(path.land.x - last.distanceKm)).toBeLessThan(.5);
    expect(path.cold.km).toBeCloseTo(11, 1);
    expect(path.points[0]).toEqual({ x: 0, y: 0 });
    expect(path.points).toContainEqual(path.peak);
  });

  it.each([[1920, 1000], [1440, 900], [1280, 720], [1180, 720], [900, 1200], [375, 900], [278, 900]])('помещается в блок %d × %d, старт стоит на Земле', (w, h) => {
    const pad = w > 900 ? 40 : 20;
    const at = goalLayout(path, { w, h, pad, mapTop: 220, mapHeight: Math.min(440, Math.max(230, w * .52)) });
    expect(at.labels).toBe(w >= 1180);
    expect(at.x + path.land.x * at.scale).toBeLessThanOrEqual(w - pad);
    expect(at.y - path.peak.y * at.scale).toBeGreaterThan(at.labels ? 90 : 220 + 40);
    for (const [lat, lon] of [[51.0906, 71.4184], [43.2, 76.9], [-33, 18]]) {
      const v = launchView(w, at.x, at.y, lat, lon);
      const p = project(v, lat, lon);
      expect(p.front).toBe(true);
      expect(p.x).toBeCloseTo(at.x, 3);
      expect(p.y).toBeCloseTo(at.y, 3);
    }
  });

  it('при почти безветренном и при очень сильном ветре подписи уходят в список', () => {
    for (const windJet of [0, 60]) {
      const other = flightPath(flightFacts({ ...DEFAULT_CONFIG, windGround: windJet / 10, windJet })!);
      const at = goalLayout(other, { w: 1440, h: 900, pad: 40, mapTop: 0, mapHeight: 0 });
      expect(at.labels).toBe(false);
      expect(at.x + other.land.x * at.scale).toBeLessThanOrEqual(1400);
    }
  });
});
