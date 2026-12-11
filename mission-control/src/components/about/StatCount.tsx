import { useEffect, useRef, useState } from 'react';
import { reducedMotion } from '../../lib/motion';

/**
 * Число, которое «набегает» от нуля, когда впервые попадает в окно (один раз, ~1,4 с).
 * Без анимации (уменьшение движения, нет IntersectionObserver) сразу показывает итог.
 * format превращает текущее значение в текст, поэтому подходит и для км, и для «ч:мм».
 */
export function StatCount({ value, format }: { value: number; format: (v: number) => string }) {
  const el = useRef<HTMLElement>(null);
  const still = useRef(reducedMotion() || typeof IntersectionObserver === 'undefined').current;
  const [shown, setShown] = useState(still ? value : 0);
  const played = useRef(still);

  useEffect(() => {
    if (played.current) { setShown(value); return; }
    const node = el.current;
    if (!node) return;
    let raf = 0;
    const io = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      io.disconnect();
      played.current = true;
      // отсчёт — от первого кадра: метка времени кадра бывает раньше, чем сработал наблюдатель (особенно сразу
      // после перехода между страницами), и тогда доля выходила отрицательной, а кубическое замедление
      // превращало её в «−705 км». Поэтому ещё и ограничиваем долю отрезком 0…1
      let t0 = -1;
      const tick = (now: number) => {
        if (t0 < 0) t0 = now;
        const k = Math.min(1, Math.max(0, (now - t0) / 1400));
        setShown(value * (1 - Math.pow(1 - k, 3)));
        if (k < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }, { threshold: 0.6 });
    io.observe(node);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, [value]);

  return <b ref={el}>{format(shown)}</b>;
}
