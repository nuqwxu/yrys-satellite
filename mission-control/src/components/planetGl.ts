import { PLANETS, type PlanetId } from '../content/planets';
import { PLANET_FRAG, PLANET_VERT } from './planetShader';

/** Точка экрана (в радиусах планеты), где стоят Большое красное пятно Юпитера и тёмное пятно Нептуна. */
const SPOT: [number, number] = [-0.3, -0.34];

/** Где на холсте стоит планета (всё в CSS px): радиус, верх шара от верха холста и центр по горизонтали; ball — видна целиком. */
export interface PlanetGeom { r: number; top: number; cx: number; ball?: boolean }

export interface PlanetGl {
  /** Размер холста в CSS px и плотность пикселей; затем — какая планета и где. */
  setup(planet: PlanetId, w: number, h: number, scale: number, g: PlanetGeom): void;
  /** Сменить планету и её место, не меняя размер холста. */
  place(planet: PlanetId, g: PlanetGeom): void;
  /** Нарисовать кадр с поворотом spin (рад). over — поверх уже нарисованного (две планеты в одном кадре при переходе). */
  render(spin: number, over?: boolean): void;
  /** Нарисовать только полосу строк [y, y + h) в пикселях холста (отсчёт снизу) — чтобы разложить тяжёлый кадр на несколько. */
  renderRows(spin: number, y: number, h: number): void;
  dispose(): void;
}

/**
 * Общая обвязка WebGL для шейдера планет: её используют и большая планета на первом экране (PlanetCanvas),
 * и снимки шаров для карточек (planetImage.ts). Возвращает null, если WebGL нет или шейдер не собрался.
 */
export function createPlanetGl(cv: HTMLCanvasElement, opts: WebGLContextAttributes = {}): PlanetGl | null {
  const gl = (cv.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false, ...opts }) ??
    cv.getContext('experimental-webgl')) as WebGLRenderingContext | null;
  if (!gl) return null;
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
    return null;
  }
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.useProgram(prog);
  const loc = gl.getAttribLocation(prog, 'aPos');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const u = (n: string) => gl.getUniformLocation(prog, n);
  const uSpin = u('uSpin');

  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); // шейдер отдаёт цвет, уже умноженный на прозрачность
  gl.clearColor(0, 0, 0, 0);

  const place = (planet: PlanetId, g: PlanetGeom) => {
    const p = PLANETS[planet];
    gl.uniform1f(u('uR'), g.r);
    gl.uniform1f(u('uG'), g.top);
    gl.uniform1f(u('uCx'), g.cx);
    gl.uniform1i(u('uKind'), p.kind);
    gl.uniform3f(u('uAxis'), ...((g.ball && p.ballAxis) || p.axis));
    gl.uniform1f(u('uSpin0'), p.spin);
  };

  return {
    place,
    setup(planet, w, h, scale, g) {
      cv.width = Math.max(1, Math.round(w * scale));
      cv.height = Math.max(1, Math.round(h * scale));
      gl.viewport(0, 0, cv.width, cv.height);
      gl.uniform2f(u('uRes'), cv.width, cv.height);
      gl.uniform1f(u('uScale'), scale);
      gl.uniform2f(u('uSpot'), ...SPOT);
      place(planet, g);
    },
    render(spin, over = false) {
      gl.disable(gl.SCISSOR_TEST);
      gl.uniform1f(uSpin, spin);
      if (over) gl.enable(gl.BLEND); else { gl.disable(gl.BLEND); gl.clear(gl.COLOR_BUFFER_BIT); }
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    renderRows(spin, y, h) {
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, y, cv.width, h);
      gl.uniform1f(uSpin, spin);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disable(gl.SCISSOR_TEST);
    },
    dispose() {
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
    },
  };
}
