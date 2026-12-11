import { useEffect, useState } from 'react';
import { PLANETS, type PlanetId } from '../content/planets';
import { createPlanetGl, type PlanetGl } from './planetGl';

/**
 * Неподвижные «фотографии» планет целиком — для карточек разделов и блока о планете.
 * Рисуются одним общим холстом WebGL по очереди и запоминаются, поэтому восемь карточек не держат восемь контекстов.
 */
const cache = new Map<string, Promise<string | null>>();
let shared: { cv: HTMLCanvasElement; pgl: PlanetGl | null } | null = null;
let queue: Promise<unknown> = Promise.resolve();

/** Запас вокруг шара под свечение атмосферы и кольца Сатурна — в долях радиуса. */
export const pad = (planet: PlanetId) => (PLANETS[planet].whole ? 1.4 : 0.12);

function snap(planet: PlanetId, diameter: number): Promise<string | null> {
  const key = `${planet}:${diameter}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const job = queue.then(
    () =>
      new Promise<string | null>((resolve) => {
        // по кадру на снимок, чтобы восемь шейдеров подряд не подвесили страницу
        requestAnimationFrame(() => {
          try {
            if (!shared) {
              const cv = document.createElement('canvas');
              shared = { cv, pgl: createPlanetGl(cv, { preserveDrawingBuffer: true }) };
            }
            const { cv, pgl } = shared;
            if (!pgl) return resolve(null);
            const p = PLANETS[planet];
            const r = diameter / 2;
            const m = r * pad(planet);
            const size = diameter + 2 * m;
            pgl.setup(planet, size, size, Math.min(2, window.devicePixelRatio || 1), { r, top: m, cx: size / 2 });
            pgl.render(p.spin);
            resolve(cv.toDataURL('image/png'));
          } catch {
            resolve(null);
          }
        });
      }),
  );
  queue = job;
  cache.set(key, job);
  return job;
}

/** Снимок планеты: data-URL картинки или null (пока рисуется или если WebGL нет). */
export function usePlanetImage(planet: PlanetId, diameter: number): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setUrl(null);
    snap(planet, Math.round(diameter)).then((u) => { if (alive) setUrl(u); });
    return () => { alive = false; };
  }, [planet, diameter]);
  return url;
}
