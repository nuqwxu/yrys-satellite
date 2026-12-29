import { useEffect, useRef } from 'react';
import type { EarthView } from './earthGl';
import { drawEarth, hold } from './sharedEarth';
import './earth.css';

export interface EarthMotion { subscribe: (paint: () => void) => () => void }

/**
 * Та же Земля, что на обложке, фоном любого блока. view считает вид по размеру слоя в CSS px.
 * Неподвижный вид рисуется один раз и дальше памяти WebGL не держит. С motion слой перерисовывается по каждому сигналу, пока он у экрана.
 * Нет WebGL 2 — на том же месте круг из градиента.
 */
export function EarthLayer({ view, motion, className = '' }: { view: (w: number, h: number) => EarthView; motion?: EarthMotion; className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const plain = useRef<HTMLElement>(null);
  const latest = useRef(view);
  latest.current = view;

  useEffect(() => {
    const box = host.current!;
    let release: (() => void) | undefined;
    let near = false;
    let drawn = '';
    const paint = () => {
      const w = box.clientWidth, h = box.clientHeight;
      if (!w || !h) return;
      const v = latest.current(w, h);
      const style = plain.current!.style;
      style.width = style.height = `${2 * v.r}px`;
      style.transform = `translate(${v.cx - v.r}px, ${v.cy - v.r}px)`;
      const scale = Math.min(window.devicePixelRatio || 1, w < 760 ? 1.5 : w > 1700 ? 1 : 1.25);
      if (!motion && drawn === `${w}x${h}`) return;
      if (!release) return;
      if (drawEarth(canvas.current!, v, w, h, scale)) {
        box.classList.add('has-earth');
        drawn = `${w}x${h}`;
        if (!motion) { release(); release = undefined; }
      }
    };
    const ask = () => {
      if (near && !release && (motion || drawn !== `${box.clientWidth}x${box.clientHeight}`)) release = hold(paint);
      paint();
    };
    const see = new IntersectionObserver(([entry]) => {
      near = entry.isIntersecting;
      if (!near) { release?.(); release = undefined; }
      ask();
    }, { rootMargin: '600px 0px' });
    see.observe(box);
    const size = new ResizeObserver(ask);
    size.observe(box);
    const stop = motion?.subscribe(paint);
    return () => { see.disconnect(); size.disconnect(); stop?.(); release?.(); };
  }, [motion]);

  return (
    <div ref={host} className={`earth-layer ${className}`} aria-hidden="true">
      <i ref={plain} className="earth-plain" />
      <canvas ref={canvas} />
    </div>
  );
}
