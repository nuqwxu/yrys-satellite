/** Пользователь попросил систему уменьшить движение — анимации на JS тоже отключаем. */
export const reducedMotion = (): boolean =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
