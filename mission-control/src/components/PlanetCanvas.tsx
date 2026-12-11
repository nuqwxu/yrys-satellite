import { memo, useEffect, useRef, useState, type CSSProperties } from 'react';
import { PLANETS, type PlanetId } from '../content/planets';
import { createPlanetGl, type PlanetGeom, type PlanetGl } from './planetGl';

/** Сколько CSS px над верхом планеты оставлено под свечение атмосферы. */
export const PLANET_GLOW = 140;

/** Где стоит планета в блоке w × h: шапка шара во всю ширину, Сатурн — целиком и меньше (он узнаётся только с кольцом). */
export function horizonGeom(planet: PlanetId, w: number, h: number): PlanetGeom {
  if (PLANETS[planet].whole) {
    const r = Math.max(60, Math.min(w * 0.19, (h - PLANET_GLOW) * 0.4, 240));
    return { r, top: Math.max(PLANET_GLOW * 0.5, (h - 2.1 * r) * 0.45), cx: w / 2 };
  }
  // как в макете: шар чуть шире экрана на телефоне и почти во всю ширину на компьютере
  const r = w < 760 ? w * 0.66 : Math.min(Math.max(w * 0.5, 420), 1100);
  return { r, top: PLANET_GLOW, cx: w / 2 };
}

/**
 * Большая планета внизу первого экрана. Холст занимает весь родительский блок (.ph-planet), планета медленно
 * вращается, пока видна (кроме prefers-reduced-motion). Без WebGL вместо неё круг из CSS-градиента.
 */
export const PlanetCanvas = memo(function PlanetCanvas({ planet }: { planet: PlanetId }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [ok, setOk] = useState(false);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);

  // размер родителя; на телефоне высота окна прыгает при прокрутке — мелкие изменения высоты не считаем
  useEffect(() => {
    const host = ref.current?.parentElement;
    if (!host) return;
    const measure = () => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      setBox((b) => (b && b.w === w && Math.abs(b.h - h) < 80 ? b : { w, h }));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    let timer = 0;
    const ro = new ResizeObserver(() => { window.clearTimeout(timer); timer = window.setTimeout(measure, 120); });
    ro.observe(host);
    return () => { ro.disconnect(); window.clearTimeout(timer); };
  }, []);

  // WebGL и шейдер создаются один раз: компиляция шейдера — самая тяжёлая часть, при смене вкладки её не повторяем
  const glRef = useRef<PlanetGl | null | undefined>(undefined);
  useEffect(() => () => { glRef.current?.dispose(); glRef.current = undefined; }, []);

  useEffect(() => {
    const cv = ref.current;
    if (!cv || !box || box.w <= 0 || box.h <= 0) return;
    if (glRef.current === undefined) glRef.current = createPlanetGl(cv);
    const pgl = glRef.current;
    if (!pgl) { setOk(false); return; }
    const p = PLANETS[planet];
    // плотность пикселей ограничена: шейдер тяжёлый (кратеры, 8 октав шума) и перерисовывается при вращении
    const scale = Math.min(window.devicePixelRatio || 1, box.w > 1600 ? 1 : 1.25);
    cv.style.width = `${box.w}px`;
    cv.style.height = `${box.h}px`;
    pgl.setup(planet, box.w, box.h, scale, horizonGeom(planet, box.w, box.h));

    // вращение: угловая скорость Земли условная (полный оборот ≈ 17 минут), у остальных — в долях от неё
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const OMEGA = 0.006;
    const t0 = performance.now();
    const spinNow = () => p.spin + (reduce ? 0 : ((performance.now() - t0) / 1000) * OMEGA * p.rate);
    pgl.render(spinNow());
    setOk(true);

    // ~24 кадра в секунду (вращение медленное, чаще незачем), только пока холст на экране и вкладка открыта
    let raf = 0;
    let visible = false;
    let last = 0;
    const loop = (now: number) => {
      raf = 0;
      if (!visible || document.hidden) return;
      if (now - last >= 41) { last = now; pgl.render(spinNow()); }
      raf = requestAnimationFrame(loop);
    };
    const kick = () => { if (!reduce && !raf && visible && !document.hidden) raf = requestAnimationFrame(loop); };
    const io = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver((es) => { visible = es.some((e) => e.isIntersecting); kick(); })
      : null;
    if (io) io.observe(cv);
    else { visible = true; kick(); }
    document.addEventListener('visibilitychange', kick);
    return () => {
      cancelAnimationFrame(raf);
      io?.disconnect();
      document.removeEventListener('visibilitychange', kick);
    };
  }, [planet, box]);

  const g = box ? horizonGeom(planet, box.w, box.h) : null;
  const fb = PLANETS[planet].fallback;
  return (
    <>
      {!ok && g && (
        <span
          className="planet-fallback"
          style={{ left: g.cx - g.r, top: g.top, width: g.r * 2, height: g.r * 2, '--pl-core': fb.core, '--pl-edge': fb.edge, '--pl-glow': fb.glow } as CSSProperties}
        />
      )}
      <canvas ref={ref} className={`planet-canvas ${ok ? 'is-on' : ''}`} aria-hidden="true" />
    </>
  );
});
