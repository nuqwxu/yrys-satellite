import { useEffect, useRef, useSyncExternalStore, type RefObject } from 'react';

const query = '(prefers-reduced-motion: reduce)';
const subscribe = (change: () => void) => {
  const media = window.matchMedia(query);
  media.addEventListener('change', change);
  return () => media.removeEventListener('change', change);
};

/** Просит ли система уменьшить движение. Следит за настройкой, пока страница открыта. */
export const useStill = (): boolean => useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false);

/** Доля прокрутки закреплённой сцены: 0 — сцена только встала под шапку, 1 — вот-вот уедет вверх. */
export function sceneProgress(trackTop: number, trackHeight: number, stageHeight: number, inset: number): number {
  return Math.min(1, Math.max(0, (inset - trackTop) / Math.max(1, trackHeight - stageHeight)));
}

/**
 * Сцена при прокрутке: высокая дорожка (track), внутри неё закреплённый кадр (stage, position: sticky).
 * paint получает долю 0…1 не чаще раза за кадр и только когда она изменилась. Прокрутку не перехватываем: назад сцена идёт так же, как вперёд.
 * При «уменьшении движения» paint не вызывается — компонент сам показывает неподвижный вариант.
 */
export function useScrollScene(track: RefObject<HTMLElement | null>, stage: RefObject<HTMLElement | null>, paint: (progress: number) => void, enabled = true) {
  const latest = useRef(paint);
  latest.current = paint;
  useEffect(() => {
    const outer = track.current;
    const inner = stage.current;
    if (!enabled || !outer || !inner) return;
    let raf = 0;
    let last = -1;
    const update = () => {
      raf = 0;
      const inset = Number.parseFloat(getComputedStyle(inner).top) || 0;
      const box = outer.getBoundingClientRect();
      const p = sceneProgress(box.top, box.height, inner.offsetHeight, inset);
      if (p !== last) { last = p; latest.current(p); }
    };
    const ask = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    const size = new ResizeObserver(ask);
    size.observe(outer);
    window.addEventListener('scroll', ask, { passive: true });
    window.addEventListener('resize', ask);
    return () => {
      cancelAnimationFrame(raf);
      size.disconnect();
      window.removeEventListener('scroll', ask);
      window.removeEventListener('resize', ask);
    };
  }, [track, stage, enabled]);
}

/** Плавный отрезок: 0 до a, 1 после b, между ними мягкий переход. */
export const span = (a: number, b: number, x: number): number => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
