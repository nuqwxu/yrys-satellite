import { useEffect, useRef, useState } from 'react';
import { PLANETS, type PlanetId } from '../content/planets';
import { PLANET_FRAG, PLANET_VERT } from './planetShader';

/** Сколько CSS px холста над краем планеты (под свечение и кольца) и под ним (тело планеты). */
export const PLANET_GLOW = 200;
const PLANET_BODY = 720;
/** Точка экрана (в радиусах планеты), где стоят Большое красное пятно Юпитера и тёмное пятно Нептуна. */
const SPOT: [number, number] = [-0.16, 0.925];

/**
 * Край планеты внутри круга .earth: холст шириной в окно, сверху свечение, ниже — тело планеты.
 * Медленно вращается (кроме prefers-reduced-motion), пока видна; если WebGL нет — остаётся CSS-градиент круга.
 */
export function PlanetCanvas({ planet, radius }: { planet: PlanetId; radius: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [ok, setOk] = useState(false);

  useEffect(() => {
    const cv = ref.current;
    if (!cv || radius <= 0) return;
    const gl = (cv.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false }) ??
      cv.getContext('experimental-webgl')) as WebGLRenderingContext | null;
    if (!gl) { setOk(false); return; }
    const deriv = !!gl.getExtension('OES_standard_derivatives');
    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      return s;
    };
    let prog: WebGLProgram;
    try {
      prog = gl.createProgram()!;
      gl.attachShader(prog, compile(gl.VERTEX_SHADER, PLANET_VERT));
      gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, (deriv ? '#define HAS_DERIV\n' : '') + PLANET_FRAG));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? 'link');
    } catch (e) {
      console.warn('planet shader', e);
      setOk(false);
      return;
    }

    const p = PLANETS[planet];
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.useProgram(prog);
    const loc = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const u = (n: string) => gl.getUniformLocation(prog, n);
    const uSpin = u('uSpin');

    // планета вращается: угловая скорость Земли условная (полный оборот ≈ 17 минут), у остальных — в долях от неё
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const OMEGA = 0.006;
    const t0 = performance.now();
    const spinNow = () => p.spin + (reduce ? 0 : ((performance.now() - t0) / 1000) * OMEGA * p.rate);

    const render = () => {
      gl.uniform1f(uSpin, spinNow());
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };

    const draw = () => {
      const w = window.innerWidth;
      const h = PLANET_GLOW + PLANET_BODY;
      // плотность пикселей ограничена: шейдер тяжёлый (кратеры, 8 октав шума) и перерисовывается при вращении
      const scale = Math.min(window.devicePixelRatio || 1, w > 1600 ? 1 : 1.25);
      cv.width = Math.round(w * scale);
      cv.height = Math.round(h * scale);
      cv.style.width = `${w}px`;
      cv.style.height = `${h}px`;
      gl.viewport(0, 0, cv.width, cv.height);
      // Сатурн целиком: небольшой диск под краем «горизонта», чтобы кольцо было видно полностью
      const R = p.whole ? Math.min(Math.max(w * 0.15, 92), 230) : radius;
      gl.uniform2f(u('uRes'), cv.width, cv.height);
      gl.uniform1f(u('uScale'), scale);
      gl.uniform1f(u('uR'), R);
      gl.uniform1f(u('uG'), PLANET_GLOW);
      gl.uniform1i(u('uKind'), p.kind);
      gl.uniform3f(u('uAxis'), ...p.axis);
      gl.uniform1f(u('uSpin0'), p.spin);
      gl.uniform2f(u('uSpot'), ...SPOT);
      gl.clearColor(0, 0, 0, 0);
      render();
      setOk(true);
    };
    draw();

    // анимация: ~24 кадра в секунду (вращение медленное, чаще незачем), только пока холст на экране и вкладка открыта
    let raf = 0;
    let visible = false;
    let last = 0;
    const loop = (now: number) => {
      raf = 0;
      if (!visible || document.hidden) return;
      if (now - last >= 41) {
        last = now;
        render();
      }
      raf = requestAnimationFrame(loop);
    };
    const kick = () => { if (!reduce && !raf && visible && !document.hidden) raf = requestAnimationFrame(loop); };
    const io = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver((es) => { visible = es.some((e) => e.isIntersecting); kick(); })
      : null;
    if (io) io.observe(cv);
    else { visible = true; kick(); }
    document.addEventListener('visibilitychange', kick);

    let timer = 0;
    let lastW = window.innerWidth;
    const onResize = () => {
      if (window.innerWidth === lastW) return; // на телефоне высота окна прыгает при прокрутке — перерисовываем только по ширине
      lastW = window.innerWidth;
      window.clearTimeout(timer);
      timer = window.setTimeout(draw, 160);
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.clearTimeout(timer);
      cancelAnimationFrame(raf);
      io?.disconnect();
      document.removeEventListener('visibilitychange', kick);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
    };
  }, [planet, radius]);

  return <canvas ref={ref} className={`planet-canvas ${ok ? 'is-on' : ''}`} style={{ top: -PLANET_GLOW }} aria-hidden="true" />;
}
