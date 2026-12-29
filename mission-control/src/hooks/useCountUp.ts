import { useEffect, useRef, useState } from 'react';
import { reducedMotion } from '../lib/motion';

/**
 * Плавно «доводит» число до нового значения.
 *
 * Цикл анимации один на всё время жизни и не перезапускается, когда приходит новое значение: он просто догоняет
 * текущую цель. Раньше анимация начиналась заново при каждом обновлении, и во время полёта (значения меняются
 * каждый кадр) число не успевало сдвинуться с места — на экране замирали стартовые показания.
 */
export function useCountUp(target: number | null, tauMs = 110): number | null {
  const [shown, setShown] = useState(target);
  const shownRef = useRef(target);
  const targetRef = useRef(target);
  const raf = useRef(0);
  targetRef.current = target;

  useEffect(() => {
    const goal = targetRef.current;
    if (goal === null || shownRef.current === null || reducedMotion()) {
      cancelAnimationFrame(raf.current);
      raf.current = 0;
      shownRef.current = goal;
      setShown(goal);
      return;
    }
    if (raf.current) return; // цикл уже идёт и сам увидит новую цель
    let prev = performance.now();
    const tick = (now: number) => {
      const to = targetRef.current;
      const from = shownRef.current;
      if (to === null || from === null) { raf.current = 0; shownRef.current = to; setShown(to); return; }
      const dt = Math.min(100, Math.max(0, now - prev));
      prev = now;
      const diff = to - from;
      const done = Math.abs(diff) <= Math.max(1e-4, Math.abs(to) * 1e-5);
      const v = done ? to : from + diff * (1 - Math.exp(-dt / tauMs));
      shownRef.current = v;
      setShown(v);
      raf.current = done ? 0 : requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  }, [target, tauMs]);

  // отметку о цикле сбрасываем вместе с кадром: иначе после повторного запуска эффектов (StrictMode) число застывает
  useEffect(() => () => { cancelAnimationFrame(raf.current); raf.current = 0; }, []);
  return shown;
}
