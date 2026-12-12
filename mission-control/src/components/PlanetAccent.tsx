import { useEffect } from 'react';
import { PLANETS, TAB_PLANET } from '../content/planets';

/**
 * Акцент тёмных полос страницы — цвет её планеты (src/content/planets.ts, поле theme.accent).
 * Ставится переменной --planet на <html>. Фон у всех страниц общий: он описан в styles.css.
 */
export function PlanetAccent({ page }: { page: string }) {
  const planet = TAB_PLANET[page] ?? 'earth';
  useEffect(() => {
    document.documentElement.style.setProperty('--planet', PLANETS[planet].theme.accent);
  }, [planet]);
  return null;
}
