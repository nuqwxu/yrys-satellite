import { memo, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { PLANETS, type PlanetId } from '../content/planets';
import { createPlanetGl, type PlanetGeom, type PlanetGl } from './planetGl';

/** Сколько CSS px над верхом планеты оставлено под свечение атмосферы. */
export const PLANET_GLOW = 140;

/** horizon — дуга горизонта во всю ширину (первый экран), side — планета справа в полосе рабочей страницы. */
export type PlanetView = 'horizon' | 'side';

/**
 * Где стоит планета в блоке w × h.
 * side: планета восходит из-за нижней линии полосы, как Земля на первом экране, — срезает её только эта линия.
 * Сатурн виден целиком и меньше остальных: он узнаётся только вместе с кольцом.
 */
export function planetGeom(planet: PlanetId, w: number, h: number, view: PlanetView): PlanetGeom {
  if (view === 'side') {
    const phone = w <= 760;
    const inner = Math.min(w - 64, 1360);
    const right = (w + inner) / 2; // правый край колонки
    if (PLANETS[planet].whole) {
      const r = phone ? 32 : Math.min(inner * 0.077, 105);
      return phone ? { r, top: h - 58 - r, cx: w - 84, ball: true } : { r, top: h * 0.56 - r, cx: right - r * 2.36, ball: true };
    }
    if (phone) return { r: w < 350 ? 62 : 84, top: h - (w < 350 ? 62 : 90), cx: w - (w < 350 ? 62 : 92), ball: true };
    const r = Math.min(inner * 0.21, 285);
    return { r, top: h - r * 0.94, cx: right - r, ball: true };
  }
  if (PLANETS[planet].whole) {
    const r = Math.max(60, Math.min(w * 0.19, (h - PLANET_GLOW) * 0.4, 240));
    return { r, top: Math.max(PLANET_GLOW * 0.5, (h - 2.1 * r) * 0.45), cx: w / 2 };
  }
  // чем больше радиус, тем положе дуга: так край Земли и виден с большой высоты
  const r = w < 760 ? w * 1.05 : Math.min(Math.max(w * 0.78, 620), 1500);
  return { r, top: PLANET_GLOW, cx: w / 2 };
}

/** Сколько длится смена планет при переходе между рабочими страницами, мс. */
const SWAP_MS = 1200;

/** Смена планет: старая заходит за линию, новая восходит на её место. k — доля пути от линии до своего места, 0…1. */
const risen = (g: PlanetGeom, h: number, k: number): PlanetGeom => ({ ...g, top: g.top + (1 - k) * (h - g.top + 40) });

/**
 * Большая планета внизу первого экрана. Холст занимает весь родительский блок (.ph-planet), планета медленно
 * вращается, пока видна (кроме prefers-reduced-motion). Без WebGL вместо неё круг из CSS-градиента.
 */
export const PlanetCanvas = memo(function PlanetCanvas({ planet, view = 'horizon' }: { planet: PlanetId; view?: PlanetView }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [ok, setOk] = useState(false);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);

  // размер родителя; на телефоне высота окна прыгает при прокрутке — мелкие изменения высоты не считаем
  useLayoutEffect(() => {
    const host = ref.current?.parentElement;
    if (!host) return;
    const measure = (force = false) => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      setBox((b) => (!force && b && b.w === w && Math.abs(b.h - h) < (view === 'side' ? 1 : 80) ? b : { w, h }));
    };
    measure(true); // сменился вид или текст страницы — старый размер не подходит, даже если разница невелика
    if (typeof ResizeObserver === 'undefined') return;
    let timer = 0;
    const ro = new ResizeObserver(() => { window.clearTimeout(timer); timer = window.setTimeout(() => measure(), 120); });
    ro.observe(host);
    return () => { ro.disconnect(); window.clearTimeout(timer); };
  }, [view, planet]);

  // WebGL и шейдер создаются один раз: компиляция шейдера — самая тяжёлая часть, при смене вкладки её не повторяем
  const glRef = useRef<PlanetGl | null | undefined>(undefined);
  useEffect(() => () => { glRef.current?.dispose(); glRef.current = undefined; }, []);

  const before = useRef<{ planet: PlanetId; view: PlanetView } | null>(null); // что стояло на холсте до этого
  const swapRef = useRef<{ from: PlanetId; to: PlanetId; t1: number; alone: boolean } | null>(null);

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
    pgl.setup(planet, box.w, box.h, scale, planetGeom(planet, box.w, box.h, view));

    // вращение: угловая скорость Земли условная (полный оборот ≈ 17 минут), у остальных — в долях от неё
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const OMEGA = 0.006;
    const t0 = performance.now();
    const spinNow = () => p.spin + (reduce ? 0 : ((performance.now() - t0) / 1000) * OMEGA * p.rate);
    const was = before.current;
    before.current = { planet, view };
    const home = planetGeom(planet, box.w, box.h, view);
    if (was && was.planet !== planet) swapRef.current = was.view === 'side' && view === 'side' && !reduce ? {
      from: was.planet, to: planet, t1: -1,
      alone: document.documentElement.classList.contains('page-dark'), // пришли через темноту: старую планету не видели, показываем только восход новой
    } : null;
    const sw = swapRef.current; // если посреди смены изменился размер холста, она продолжается с того же места
    let swap = 0;
    if (sw && sw.to === planet) {
      const oldHome = planetGeom(sw.from, box.w, box.h, view);
      const draw = (x: number) => {
        const out = Math.min(1, x / 0.5);
        const inn = Math.min(1, Math.max(0, (x - 0.28) / 0.72));
        pgl.place(planet, risen(home, box.h, 1 - Math.pow(1 - inn, 4)));
        pgl.render(spinNow());
        if (out < 1 && !sw.alone) {
          pgl.place(sw.from, risen(oldHome, box.h, 1 - out * out * (3 - 2 * out)));
          pgl.render(PLANETS[sw.from].spin, true);
        }
      };
      const step = (now: number) => {
        if (sw.t1 < 0) sw.t1 = now; // отсчёт от первого кадра: новая страница могла рисоваться долго
        const x = Math.min(1, (now - sw.t1) / SWAP_MS);
        draw(x);
        if (x < 1) { swap = requestAnimationFrame(step); return; }
        swap = 0;
        swapRef.current = null;
        kick();
      };
      draw(sw.t1 < 0 ? 0 : Math.min(1, (performance.now() - sw.t1) / SWAP_MS));
      swap = requestAnimationFrame(step);
    } else {
      pgl.render(spinNow());
    }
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
    const kick = () => { if (!reduce && !raf && !swap && visible && !document.hidden) raf = requestAnimationFrame(loop); };
    const io = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver((es) => { visible = es.some((e) => e.isIntersecting); kick(); })
      : null;
    if (io) io.observe(cv);
    else { visible = true; kick(); }
    document.addEventListener('visibilitychange', kick);
    return () => {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(swap);
      io?.disconnect();
      document.removeEventListener('visibilitychange', kick);
    };
  }, [planet, box, view]);

  const g = box ? planetGeom(planet, box.w, box.h, view) : null;
  const fb = PLANETS[planet].fallback;
  return (
    <>
      {!ok && g && (
        <span
          className="planet-fallback"
          style={{ left: g.cx - g.r, top: g.top, width: g.r * 2, height: g.r * 2, '--pl-core': fb.core, '--pl-edge': fb.edge } as CSSProperties}
        />
      )}
      <canvas ref={ref} className={`planet-canvas ${ok ? 'is-on' : ''}`} aria-hidden="true" />
    </>
  );
});
