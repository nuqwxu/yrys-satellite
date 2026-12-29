import { createEarth, type EarthGl, type EarthView } from './earthGl';

/**
 * Одна Земля на все места страницы ниже обложки. Браузер держит мало контекстов WebGL, а снимок поверхности тяжёлый,
 * поэтому рисуем на одном невидимом холсте и копируем кадр туда, где он нужен.
 * hold() — «Земля мне нужна», возвращает функцию отказа. Когда не нужна никому, память освобождается.
 */
let canvas: HTMLCanvasElement | null = null;
let earth: EarthGl | null = null;
let starting = false;
let failed = false;
let size = '';
let timer = 0;
const waiting = new Set<() => void>();

function start() {
  if (earth || starting || failed) return;
  starting = true;
  const cv = document.createElement('canvas');
  canvas = cv;
  const mine = () => canvas === cv;
  cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (mine()) { earth = null; canvas = null; start(); } }, { once: true });
  createEarth(cv, { small: window.innerWidth < 760, alive: mine }).then((gl) => {
    if (!mine()) { gl?.dispose(); return; }
    starting = false;
    failed = !gl;
    earth = gl;
    size = '';
    for (const redraw of [...waiting]) redraw();
  }).catch((e: unknown) => { if (mine()) { starting = false; failed = true; } console.warn('earth', e); });
}

export function hold(redraw: () => void): () => void {
  window.clearTimeout(timer);
  waiting.add(redraw);
  start();
  return () => {
    waiting.delete(redraw);
    if (waiting.size) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      const old = canvas;
      earth?.dispose();
      earth = null;
      canvas = null;
      starting = false;
      old?.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
    }, 4000);
  };
}

/** Рисует вид в холст target размером w × h CSS px. false — Земля ещё не готова или WebGL 2 нет. */
export function drawEarth(target: HTMLCanvasElement, view: EarthView, w: number, h: number, scale: number): boolean {
  if (!earth || !canvas || !w || !h) return false;
  const key = `${w}x${h}x${scale}`;
  if (size !== key) { earth.resize(w, h, scale); size = key; }
  earth.draw(view);
  if (target.width !== canvas.width || target.height !== canvas.height) { target.width = canvas.width; target.height = canvas.height; }
  const c = target.getContext('2d');
  if (!c) return false;
  c.clearRect(0, 0, target.width, target.height);
  c.drawImage(canvas, 0, 0);
  return true;
}
