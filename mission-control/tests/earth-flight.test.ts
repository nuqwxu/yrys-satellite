import { describe, expect, it } from 'vitest';
import { heroView, inKazakhstan } from '../src/components/earth/EarthHero';
import { project } from '../src/components/earth/earthGl';
import KZ from '../src/components/earth/kz.json';
import { soundingPoints, tempRange } from '../src/components/flight/AtmosProfile';
import { DEFAULT_CONFIG } from '../src/sim/config';
import { SimEngine } from '../src/sim/engine';
import { FLAG } from '../src/telemetry/protocol';

describe('Земля на обложке', () => {
  const v = { r: 500, cx: 700, cy: 450, lat: 48, lon: 67 };

  it('точка под камерой стоит в центре, север — выше, восток — правее', () => {
    const c = project(v, 48, 67);
    expect(c.x).toBeCloseTo(700, 6);
    expect(c.y).toBeCloseTo(450, 6);
    expect(project(v, 55, 67).y).toBeLessThan(450);
    expect(project(v, 48, 75).x).toBeGreaterThan(700);
  });

  it('обратная сторона Земли отмечена как невидимая', () => {
    expect(project(v, 48, 67).front).toBe(true);
    expect(project(v, -48, -113).front).toBe(false);
  });

  it('в конце прокрутки весь Казахстан и Астана помещаются в кадр', () => {
    for (const [w, h] of [[1440, 836], [1920, 1016], [1024, 704], [375, 756]]) {
      const end = heroView(w, h, 1);
      for (const [lon, lat] of [...(KZ as [number, number][]), [71.43, 51.13]]) {
        const p = project(end, lat, lon);
        expect(p.front).toBe(true);
        expect(p.x).toBeGreaterThan(0);
        expect(p.x).toBeLessThan(w);
        expect(p.y).toBeGreaterThan(0);
        expect(p.y).toBeLessThan(h);
      }
    }
  });
});

describe('место старта', () => {
  it('города Казахстана внутри контура, соседние — снаружи', () => {
    for (const [lat, lon] of [[51.13, 71.43], [43.24, 76.9], [47.1, 51.9], [49.95, 82.6]]) expect(inKazakhstan(lat, lon)).toBe(true);
    for (const [lat, lon] of [[55.75, 37.6], [41.3, 69.24], [54.98, 73.37], [48.85, 2.35]]) expect(inKazakhstan(lat, lon)).toBe(false);
  });

  it('старт в другой стране: камера приходит к нему, точка в центре кадра', () => {
    for (const p of [{ lat: 48.85, lon: 2.35 }, { lat: -33.9, lon: 151.2 }, { lat: 40.7, lon: -74 }]) {
      const at = project(heroView(1440, 836, 1, p), p.lat, p.lon);
      expect(at.front).toBe(true);
      expect(at.x).toBeCloseTo(720, 0);
    }
  });
});

describe('профиль атмосферы', () => {
  const engine = new SimEngine(DEFAULT_CONFIG);
  engine.runToEnd();
  const pts = soundingPoints(engine.log);

  it('берёт только подъём: высота всё время растёт', () => {
    expect(pts.length).toBeGreaterThan(50);
    for (let i = 1; i < pts.length; i++) expect(pts[i].km - pts[i - 1].km).toBeGreaterThanOrEqual(0.25);
  });

  it('замеры холоднее паспорта датчика помечены', () => {
    const flagged = engine.log.filter((e) => e.phase === 'ascent' && e.mTempExt !== null && e.flags & FLAG.TEMP_OUT_OF_RANGE);
    expect(flagged.length).toBeGreaterThan(0);
    expect(pts.some((p) => p.out)).toBe(true);
    expect(pts.filter((p) => p.t > -35).every((p) => !p.out)).toBe(true);
  });

  it('шкала температуры расширяется под замеры', () => {
    expect(tempRange([])).toEqual([-80, 40]);
    expect(tempRange([{ t: -93 }, { t: 47 }])).toEqual([-100, 60]);
  });
});
