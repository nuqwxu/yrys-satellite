import { useEffect } from 'react';
import { reducedMotion } from '../lib/motion';

/** Что проявляется при прокрутке: блоки вкладок пульта и элементы с классом reveal на «О проекте». */
const TARGETS = [
  '.panel:not(.forecast)', // блоки целиком (закреплённый прогноз в настройках не анимируем)
  '.tile', '.facts > div', '.kv-grid > *', // плитки и цифры
  '.model-list > *', '.steps > li', 'tbody tr', // строки длинных списков и таблиц
].map((s) => `.page:not(.about) ${s}`).concat('.page.about .reveal').join(', ');
const STEP_MS = 70;
const MAX_DELAY_MS = 420;

/**
 * Блоки вкладок пульта мягко всплывают, когда попадают в окно, — по одному разу.
 * Состояние хранится в data-rv (а не в className), чтобы React не стирал его при перерисовке.
 * Скрываем блоки только из JS: без скрипта и при «уменьшении движения» всё видно сразу.
 * Вкладки грузятся лениво, поэтому новые блоки ловим через MutationObserver.
 */
export function useScrollReveal(root: HTMLElement | null) {
  useEffect(() => {
    if (!root || reducedMotion() || typeof IntersectionObserver === 'undefined') return;

    const io = new IntersectionObserver(
      (entries) => {
        // блоки, вошедшие в окно одновременно, появляются лесенкой сверху вниз
        const shown = entries.filter((e) => e.isIntersecting).map((e) => e.target as HTMLElement);
        shown.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top || a.getBoundingClientRect().left - b.getBoundingClientRect().left);
        shown.forEach((el, i) => {
          pending.delete(el);
          io.unobserve(el);
          el.style.transitionDelay = `${Math.min(i * STEP_MS, MAX_DELAY_MS)}ms`;
          el.dataset.rv = '1';
          // после появления снимаем свой transition, чтобы не мешать переходам самих блоков
          window.setTimeout(() => { el.style.transitionDelay = ''; el.dataset.rv = '2'; }, MAX_DELAY_MS + 800);
        });
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0 },
    );

    const pending = new Set<HTMLElement>();
    const scan = () => {
      root.querySelectorAll<HTMLElement>(TARGETS).forEach((el) => {
        if (el.dataset.rv) return;
        el.dataset.rv = '0';
        pending.add(el);
        io.observe(el);
      });
      onScroll();
    };

    // блоки, которые проскочили (прыжок по ссылке, «в конец», быстрая прокрутка) и оказались выше окна, показываем без анимации
    let raf = 0;
    const skipPassed = () => {
      raf = 0;
      for (const el of pending) {
        if (!el.isConnected) { pending.delete(el); io.unobserve(el); continue; }
        const r = el.getBoundingClientRect();
        if (r.height > 0 && r.bottom < 0) { pending.delete(el); io.unobserve(el); el.dataset.rv = '2'; }
      }
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(skipPassed); };
    window.addEventListener('scroll', onScroll, { passive: true });
    scan();
    // сканируем сразу (колбэк срабатывает до отрисовки), иначе новый блок успел бы мелькнуть на кадр
    const mo = new MutationObserver(scan);
    mo.observe(root, { childList: true, subtree: true });

    return () => {
      mo.disconnect();
      io.disconnect();
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(raf);
      // ничего не оставляем спрятанным
      root.querySelectorAll<HTMLElement>('[data-rv="0"]').forEach((el) => { el.dataset.rv = '1'; });
    };
  }, [root]);
}
