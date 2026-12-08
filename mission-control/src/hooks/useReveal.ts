import { useEffect, type RefObject } from 'react';

/**
 * Появление при прокрутке: элементам с классом .reveal внутри контейнера
 * добавляется класс .in, когда они входят в окно (один раз). Сама анимация — в CSS.
 */
export function useReveal(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const host = root.current;
    if (!host) return;
    const items = [...host.querySelectorAll<HTMLElement>('.reveal')];
    if (typeof IntersectionObserver === 'undefined') {
      items.forEach((el) => el.classList.add('in'));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          e.target.classList.add('in');
          io.unobserve(e.target);
        }
      },
      { threshold: 0.15, rootMargin: '0px 0px -40px 0px' },
    );
    items.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [root]);
}
