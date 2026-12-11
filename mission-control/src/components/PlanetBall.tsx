import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { PLANETS, type PlanetId } from '../content/planets';
import { pad, usePlanetImage } from './planetImage';

/**
 * Планета целиком картинкой. diameter — диаметр шара в CSS px (по нему рисуется снимок);
 * сама картинка чуть больше шара — запас под свечение и кольца, поэтому у неё отрицательные поля.
 * Пока снимок рисуется (или если WebGL нет) — круг из CSS-градиента в цветах планеты.
 */
export function PlanetBall({ planet, diameter, className = '' }: { planet: PlanetId; diameter: number; className?: string }) {
  // снимок рисуем, только когда шар подходит к экрану (за 400 px), а не сразу при открытии страницы
  const ref = useRef<HTMLSpanElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || near) return;
    if (typeof IntersectionObserver === 'undefined') { setNear(true); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setNear(true); }, { rootMargin: '400px' });
    io.observe(el);
    return () => io.disconnect();
  }, [near]);
  const url = usePlanetImage(planet, diameter, near);
  const fb = PLANETS[planet].fallback;
  const m = (diameter / 2) * pad(planet);
  return (
    <span
      ref={ref}
      className={`ball ${className}`}
      style={{ width: diameter, height: diameter, '--pl-core': fb.core, '--pl-edge': fb.edge, '--pl-glow': fb.glow } as CSSProperties}
      aria-hidden="true"
    >
      {url ? <img src={url} alt="" style={{ margin: -m, width: diameter + 2 * m, height: diameter + 2 * m }} /> : <i className="ball-fb" />}
    </span>
  );
}
