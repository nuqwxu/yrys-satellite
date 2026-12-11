import { useEffect } from 'react';
import { PLANETS, TAB_PLANET } from '../content/planets';

/**
 * Фон страницы: градиент в цветах планеты вкладки (сверху светлее, книзу темнее), лёгкое зерно и редкие звёзды.
 * Цвета берутся из src/content/planets.ts (поле theme) и ставятся CSS-переменными на <html>:
 * --th-top, --th-mid, --th-deep, --accent. Плавность смены цвета даёт переход между страницами (View Transitions),
 * а не CSS-transition переменных: тот пересчитывал бы стили всей страницы на каждом кадре.
 * Сама планета стоит на первом экране (PageHero), а не на фоне.
 */
export function SpaceBackdrop({ page }: { page: string }) {
  const planet = TAB_PLANET[page] ?? 'earth';
  useEffect(() => {
    const th = PLANETS[planet].theme;
    const st = document.documentElement.style;
    st.setProperty('--th-top', th.top);
    st.setProperty('--th-mid', th.mid);
    st.setProperty('--th-deep', th.deep);
    st.setProperty('--accent', th.accent);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', th.top);
  }, [planet]);

  return (
    <div className="space" aria-hidden="true">
      <div className="stars-far" />
      <div className="stars-near" />
      <div className="shooting-star" />
      <div className="grain" />
    </div>
  );
}
