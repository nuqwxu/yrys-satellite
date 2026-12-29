import { useEffect, useState } from 'react';
import { PLANETS, type PlanetId } from '../content/planets';
import { createEarth } from './earth/earthGl';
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

/** Земля — та же, что на обложке: настоящая поверхность, под центром Казахстан. Контекст WebGL сразу освобождаем. */
async function earthSnap(diameter: number): Promise<string | null> {
  const cv = document.createElement('canvas');
  const r = diameter / 2;
  const m = r * pad('earth');
  const size = diameter + 2 * m;
  try {
    const earth = await createEarth(cv, { small: true, keep: true });
    if (!earth) return null;
    earth.resize(size, size, Math.min(2, window.devicePixelRatio || 1));
    earth.draw({ r, cx: size / 2, cy: m + r, lat: 34, lon: 64 });
    const blob = await new Promise<Blob | null>((done) => cv.toBlob(done, 'image/png'));
    return blob ? URL.createObjectURL(blob) : null;
  } finally {
    cv.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

/** Удачный снимок помним, неудачный забываем: в следующий раз попробуем снова. */
function remember(key: string, job: Promise<string | null>) {
  cache.set(key, job);
  void job.then((url) => { if (!url) cache.delete(key); });
}

function snap(planet: PlanetId, diameter: number): Promise<string | null> {
  const key = `${planet}:${diameter}`;
  const hit = cache.get(key);
  if (hit) return hit;
  if (planet === 'earth') {
    const real = queue.then(() => earthSnap(diameter)).catch(() => null);
    queue = real;
    remember(key, real);
    return real;
  }
  const job = queue.then(
    () =>
      new Promise<string | null>((resolve) => {
        try {
          if (!shared) {
            const cv = document.createElement('canvas');
            cv.addEventListener('webglcontextlost', () => { shared = null; }); // следующий снимок возьмёт новый холст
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
  remember(key, job);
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
