import { useEffect } from 'react';

/** На сколько пикселей нужно опустить Землю, чтобы она вместе со свечением ушла за край окна. */
const HIDE = 380;
/** Край Земли в исходном положении выступает над низом окна на столько пикселей (см. .earth в styles.css). */
const LIMB = 96;

/**
 * Фон «вид из стратосферы»: два слоя звёзд (медленно дрейфуют), падающая звезда и край Земли.
 *
 * Земля не висит внизу всё время. Она видна в начале страницы, при прокрутке уходит вниз вместе с первым экраном
 * («мы поднимаемся») и возвращается только в самом конце — под подвал сайта («спуск»).
 * `page` меняется при смене вкладки: положение пересчитывается.
 */
export function SpaceBackdrop({ page }: { page: string }) {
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

  return (
    <div className="space" aria-hidden="true">
      <div className="stars-far" />
      <div className="stars-near" />
      <div className="shooting-star" />
      <div className="earth" />
    </div>
  );
}
