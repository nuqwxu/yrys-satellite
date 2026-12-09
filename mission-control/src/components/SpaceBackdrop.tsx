import { useEffect, useState, type CSSProperties } from 'react';
import { PLANETS, TAB_PLANET } from '../content/planets';
import { PlanetCanvas } from './PlanetCanvas';

/** На сколько пикселей нужно опустить Землю, чтобы она вместе со свечением ушла за край окна. */
const HIDE = 380;
/** Край Земли в исходном положении выступает над низом окна на столько пикселей (см. .earth в styles.css). */
const LIMB = 96;

/**
 * Фон «вид из стратосферы»: два слоя звёзд (медленно дрейфуют), падающая звезда и край планеты.
 * Планета своя у каждой вкладки (src/content/planets.ts): на «О проекте» — Земля, дальше — по смыслу вкладки.
 *
 * Земля не висит внизу всё время. Она видна в начале страницы, при прокрутке уходит вниз вместе с первым экраном
 * («мы поднимаемся») и возвращается только в самом конце — под подвал сайта («спуск»).
 * `page` меняется при смене вкладки: положение пересчитывается.
 */
export function SpaceBackdrop({ page }: { page: string }) {
  const planet = TAB_PLANET[page] ?? 'earth';
  const [radius, setRadius] = useState(0);
  useEffect(() => {
    const measure = () => setRadius((document.querySelector<HTMLElement>('.earth')?.offsetWidth ?? 0) / 2);
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    let raf = 0;
    const update = () => {
      raf = 0;
      const footer = document.querySelector<HTMLElement>('.site-footer');
      const left = root.scrollHeight - window.innerHeight - window.scrollY; // сколько осталось до конца страницы
      // Земля круглая: к краям окна её край опускается. Считаем, насколько, чтобы текст подвала по бокам остался на Земле
      const r = (document.querySelector<HTMLElement>('.earth')?.offsetWidth ?? 2400) / 2;
      const half = Math.min(window.innerWidth / 2, r * 0.9);
      const drop = r - Math.sqrt(r * r - half * half);
      const atEnd = LIMB - ((footer?.offsetHeight ?? 0) + drop + 24); // в конце край Земли встаёт выше подвала
      // на вкладках пульта текст лежит прямо на фоне, поэтому там Земля появляется только в конце страницы
      const shift = Math.min(page === 'about' ? window.scrollY : HIDE, HIDE, atEnd + Math.max(0, left));
      root.style.setProperty('--earth-shift', `${shift.toFixed(1)}px`);
    };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
    ro?.observe(document.body); // вкладки подгружаются лениво: высота страницы меняется после загрузки
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      ro?.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [page]);

  const fb = PLANETS[planet].fallback;
  return (
    <div className="space" aria-hidden="true">
      <div className="stars-far" />
      <div className="stars-near" />
      <div className="shooting-star" />
      <div className="earth" style={{ '--pl-core': fb.core, '--pl-edge': fb.edge, '--pl-glow': fb.glow } as CSSProperties}>
        <PlanetCanvas planet={planet} radius={radius} />
      </div>
    </div>
  );
}
