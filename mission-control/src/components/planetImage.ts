import { useEffect, useState } from 'react';
import { PLANETS, type PlanetId } from '../content/planets';
import { createPlanetGl, type PlanetGl } from './planetGl';

/**
 * Неподвижные снимки планет целиком — для карточек разделов и блока о планете.
 * Рисуются одним общим холстом WebGL по очереди и запоминаются, поэтому восемь карточек не держат восемь контекстов.
 */
const cache = new Map<string, Promise<string | null>>();
let shared: { cv: HTMLCanvasElement; pgl: PlanetGl | null } | null = null;
let queue: Promise<unknown> = Promise.resolve();

/** Запас вокруг шара под свечение атмосферы и кольца Сатурна — в долях радиуса. */
export const pad = (planet: PlanetId) => (PLANETS[planet].whole ? 1.4 : 0.3);

function snap(planet: PlanetId, diameter: number): Promise<string | null> {
  const key = `${planet}:${diameter}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const job = queue.then(
    () =>
      new Promise<string | null>((resolve) => {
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
          // большие шары (блок о планете) — в пониженной плотности: шар и так мягкий, а пикселей тяжёлого шейдера вчетверо меньше
          const scale = diameter > 300 ? 0.75 : Math.min(2, window.devicePixelRatio || 1);
          pgl.setup(planet, size, size, scale, { r, top: m, cx: size / 2, ball: true });
          // кадр рисуется полосами по кадру браузера: один большой проход подвешивал видеокарту на полсекунды,
          // и прокрутка в этот момент замирала
          const STRIP = 96;
          let y = 0;
          const step = () => {
            try {
              pgl.renderRows(p.spin, y, STRIP);
              y += STRIP;
              if (y < cv.height) { requestAnimationFrame(step); return; }
              // toBlob сжимает картинку асинхронно — не держит страницу, как toDataURL
              cv.toBlob((b) => resolve(b ? URL.createObjectURL(b) : null), 'image/png');
            } catch {
              resolve(null);
            }
          };
          requestAnimationFrame(step);
        } catch {
          resolve(null);
        }
      }),
  );
  queue = job;
  cache.set(key, job);
  return job;
}

/**
 * Снимок планеты: адрес картинки или null (пока рисуется, пока блок далеко от экрана или если WebGL нет).
 * enabled = false откладывает рисование — так снимки не мешают переходу между страницами.
 */
export function usePlanetImage(planet: PlanetId, diameter: number, enabled = true): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    setUrl(null);
    snap(planet, Math.round(diameter)).then((u) => { if (alive) setUrl(u); });
    return () => { alive = false; };
  }, [planet, diameter, enabled]);
  return url;
}
