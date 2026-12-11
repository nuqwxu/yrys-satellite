import type { CSSProperties } from 'react';
import { PLANETS, type PlanetId } from '../content/planets';
import { pad, usePlanetImage } from './planetImage';

/**
 * Планета целиком картинкой. diameter — диаметр шара в CSS px (по нему рисуется снимок);
 * сама картинка чуть больше шара — запас под свечение и кольца, поэтому у неё отрицательные поля.
 * Пока снимок рисуется (или если WebGL нет) — круг из CSS-градиента в цветах планеты.
 */
export function PlanetBall({ planet, diameter, className = '' }: { planet: PlanetId; diameter: number; className?: string }) {
  const url = usePlanetImage(planet, diameter);
  const fb = PLANETS[planet].fallback;
  const m = (diameter / 2) * pad(planet);
  return (
    <span
      className={`ball ${className}`}
      style={{ width: diameter, height: diameter, '--pl-core': fb.core, '--pl-edge': fb.edge, '--pl-glow': fb.glow } as CSSProperties}
      aria-hidden="true"
    >
      {url ? <img src={url} alt="" style={{ margin: -m, width: diameter + 2 * m, height: diameter + 2 * m }} /> : <i className="ball-fb" />}
    </span>
  );
}
