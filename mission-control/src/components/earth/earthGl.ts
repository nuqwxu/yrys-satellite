/**
 * Земля на обложке: настоящая поверхность (снимок NASA Blue Marble, src/assets/earth) и облака, нарисованные шумом.
 * Шар показан параллельной проекцией: радиус r, центр (cx, cy) в CSS px, под центром стоит точка (lat, lon).
 * Те же формулы — в функции project ниже: по ним поверх холста ложатся контур страны и место старта.
 *
 * Облака считаются один раз при запуске в текстуру 2048 × 1024, потом шейдер их только читает: кадр остаётся дешёвым.
 * Облака декоративные, к погоде отношения не имеют; над Казахстаном их меньше, чтобы страна была видна.
 */
import day2048 from '../../assets/earth/day-2048.jpg';
import day4096 from '../../assets/earth/day-4096.jpg';

export interface EarthView { r: number; cx: number; cy: number; lat: number; lon: number; /** сдвиг облаков, доли оборота */ drift?: number; /** плотность облаков 0…1 */ clouds?: number }

const RAD = Math.PI / 180;

/** Где на экране точка с координатами lat, lon; front — она на видимой стороне шара. */
export function project(v: EarthView, lat: number, lon: number): { x: number; y: number; front: boolean } {
  const a = (lon - v.lon) * RAD;
  const b = lat * RAD;
  const c = Math.cos(v.lat * RAD);
  const s = Math.sin(v.lat * RAD);
  const z0 = Math.cos(b) * Math.cos(a);
  return { x: v.cx + v.r * Math.cos(b) * Math.sin(a), y: v.cy - v.r * (Math.sin(b) * c - z0 * s), front: z0 * c + Math.sin(b) * s > 0 };
}

const VERT = `#version 300 es
void main() { vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0; gl_Position = vec4(p, 0.0, 1.0); }`;

const CLOUDS = `#version 300 es
precision highp float;
uniform vec2 uSize; out vec4 o;
float h(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float n(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z);
}
const mat3 M = mat3(0.0, 1.6, 1.2, -1.6, 0.72, -0.96, -1.2, -0.96, 1.28);
float fbm(vec3 p, int k) { float v = 0.0, a = 0.5; for (int i = 0; i < k; i++) { v += a * n(p); p = M * p + 3.7; a *= 0.52; } return v; }
// вихрь: облака закручены вокруг точки c, как циклон средних широт
vec3 swirl(vec3 p, vec3 c, float size, float turn) {
  float d = 1.0 - dot(p, c); float a = turn * exp(-d / size);
  float s = sin(a), k = cos(a); return p * k + cross(c, p) * s + c * dot(c, p) * (1.0 - k);
}
vec3 at(float lat, float lon) { lat = radians(lat); lon = radians(lon); return vec3(cos(lat) * sin(lon), sin(lat), cos(lat) * cos(lon)); }
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  float lon = (uv.x - 0.5) * 6.2831853, lat = (uv.y - 0.5) * 3.14159265;
  vec3 p = vec3(cos(lat) * sin(lon), sin(lat), cos(lat) * cos(lon)); vec3 P = p;
  p = swirl(p, at(64.0, 28.0), 0.020, 2.1); p = swirl(p, at(60.0, 112.0), 0.030, 1.8); p = swirl(p, at(52.0, -24.0), 0.040, 2.3);
  p = swirl(p, at(-50.0, 60.0), 0.040, -2.2); p = swirl(p, at(15.0, 89.0), 0.008, 2.8); p = swirl(p, at(-14.0, 72.0), 0.010, -2.6);
  vec3 s = vec3(p.x, p.y * 1.7, p.z);
  vec3 w = vec3(fbm(s * 2.6, 4), fbm(s * 2.6 + 7.1, 4), fbm(s * 2.6 + 13.7, 4)) - 0.5;
  float big = fbm(s * 2.1 + w * 1.7, 5);
  float mid = fbm(s * 8.0 + w * 3.2, 6);
  float fine = fbm(P * 30.0 + w * 9.0, 6);
  // где облаков больше: экватор и средние широты; пустыни на 20–30° почти чистые
  float a = abs(lat) * 57.2958;
  // квадрат умножением: pow() от отрицательного числа в GLSL не определён, часть видеокарт вернула бы NaN
  vec3 b = vec3(a / 9.0, (a - 25.0) / 9.0, (a - 58.0) / 13.0); b = exp(-b * b);
  float belt = 0.09 * b.x - 0.10 * b.y + 0.09 * b.z;
  float clear = exp(-(1.0 - dot(P, at(48.0, 67.0))) / 0.045) * 0.2;
  float cover = big * 0.62 + mid * 0.44 + belt - clear;
  float c = smoothstep(0.55, 0.80, cover + (fine - 0.5) * 0.30);
  float veil = smoothstep(0.47, 0.72, cover) * 0.22 * smoothstep(0.3, 0.7, fine);
  o = vec4(clamp(c * (0.62 + 0.5 * fine) + veil, 0.0, 1.0), 0.0, 0.0, 1.0);
}`;

const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes, uC; uniform float uR, uS, uLat, uLon, uCloud, uDrift;
uniform sampler2D tDay, tCl; out vec4 o;
const float PI = 3.14159265;
float h1(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float ns(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h1(i), h1(i + vec2(1,0)), f.x), mix(h1(i + vec2(0,1)), h1(i + vec2(1,1)), f.x), f.y); }
float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * ns(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; } return v; }
void main() {
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uS;
  vec2 q = vec2(px.x - uC.x, uC.y - px.y) / uR; float d = length(q);
  vec3 L = normalize(vec3(-0.55, 0.62, 0.62)); vec3 A = vec3(0.33, 0.58, 1.0);
  float side = clamp(0.45 + 0.75 * dot(normalize(vec3(q, 0.0001)), L), 0.1, 1.0);
  float h = max(d - 1.0, 0.0);
  vec3 g = A * side * (exp(-h / 0.0065) * 0.95 + exp(-h / 0.035) * 0.28);
  vec4 sky = vec4(g, clamp(max(g.b, g.r), 0.0, 1.0));
  if (d >= 1.0) { o = sky; return; }
  vec3 N = vec3(q, sqrt(1.0 - d * d));
  float ca = cos(uLat), sa = sin(uLat);
  vec3 W = vec3(N.x, N.y * ca + N.z * sa, N.z * ca - N.y * sa);
  vec2 l = vec2(uLon + atan(W.x, W.z), asin(clamp(W.y, -1.0, 1.0)));
  vec2 t = vec2(l.x / (2.0 * PI) + 0.5, 0.5 - l.y / PI);
  // производные считаем сами: на линии смены дат автоматические дают шов
  float pa = 1.0 / (uR * uS * max(N.z, 0.12));
  vec2 gx = vec2(pa / (2.0 * PI * max(cos(l.y), 0.1)), 0.0), gy = vec2(0.0, pa / PI);
  vec3 day = pow(textureGrad(tDay, t, gx, gy).rgb, vec3(2.2));
  float water = smoothstep(0.0, 0.05, day.b - day.r * 1.05 - 0.004);
  // вблизи снимок уже растянут: мелкая фактура суши не даёт ему выглядеть мыльным
  float zoom = smoothstep(1400.0, 3600.0, uR * uS); vec2 k = l * vec2(cos(0.84), 1.0);
  day *= 1.0 + ((fbm(k * 160.0) - 0.47) * 0.8 + (fbm(k * 620.0) - 0.47) * 0.5) * zoom * (1.0 - water);
  float lum = dot(day, vec3(0.3, 0.6, 0.1));
  vec3 alb = mix(vec3(lum), day, 1.18) * 1.25;
  alb = mix(alb, vec3(0.004, 0.018, 0.05) + alb * 0.35, water);
  float nl = dot(N, L);
  vec3 col = alb * smoothstep(-0.1, 0.75, nl) * 2.1;
  vec3 H = normalize(L + vec3(0, 0, 1)); col += vec3(1.0, 0.93, 0.82) * water * pow(max(dot(N, H), 0.0), 60.0) * 0.35;
  vec2 ct = vec2(t.x + uDrift, 1.0 - t.y);
  float c = textureGrad(tCl, ct, gx, gy).r;
  c = clamp(c + (fbm(k * 300.0) - 0.47) * 0.5 * zoom * smoothstep(0.03, 0.4, c), 0.0, 1.0);
  float cs = textureGrad(tCl, ct + vec2(-0.0022, 0.0022), gx * 2.0, gy * 2.0).r; // тень сдвинута от Солнца
  col *= 1.0 - 0.5 * cs * uCloud;
  vec3 cc = vec3(0.93, 0.96, 1.0) * smoothstep(-0.12, 0.8, nl) * (0.72 + 0.36 * c);
  col = mix(col, cc, clamp(c * uCloud, 0.0, 1.0));
  float rim = pow(1.0 - N.z, 3.4);
  col = mix(col, A * 1.05 * smoothstep(-0.25, 0.6, nl), clamp(rim * 0.9 + 0.02, 0.0, 1.0));
  col = 1.0 - exp(-col * 1.5); col = mix(col, col * col * (3.0 - 2.0 * col), 0.35);
  col = pow(col, vec3(1.0 / 2.2));
  o = mix(sky, vec4(col, 1.0), clamp((1.0 - d) * uR * uS / 1.5, 0.0, 1.0));
}`;

export interface EarthGl { resize(w: number, h: number, scale: number): void; draw(v: EarthView): void; dispose(): void }

/** Снимок поверхности: один на все холсты, телефону хватает половинного размера. */
const images = new Map<string, Promise<HTMLImageElement>>();
function dayImage(small: boolean): Promise<HTMLImageElement> {
  const src = small ? day2048 : day4096;
  let job = images.get(src);
  if (!job) {
    const im = new Image();
    im.src = src;
    job = new Promise<HTMLImageElement>((ok, fail) => { im.onload = () => ok(im); im.onerror = () => fail(new Error('earth image')); })
      // распаковываем заранее, чтобы страница не дёрнулась. Во вкладке в фоне decode() ждёт кадра, которого нет, — там идём дальше без него
      .then((ready) => Promise.race([ready.decode(), new Promise<void>((go) => { window.setTimeout(go, 400); })]).then(() => ready));
    job.catch(() => images.delete(src)); // не загрузилось — в следующий раз попробуем снова
    images.set(src, job);
  }
  return job;
}

/**
 * Готовит шейдеры и текстуры. null — WebGL 2 нет или холст уже не нужен (alive вернул false);
 * отклонённое обещание — не загрузился снимок или не собрался шейдер, занятая память при этом освобождена.
 * Снимок ждём до обращения к WebGL: пока он грузится, холст мог достаться другому запуску, и чужое состояние трогать нельзя.
 */
export async function createEarth(cv: HTMLCanvasElement, opts: { small?: boolean; keep?: boolean; alive?: () => boolean } = {}): Promise<EarthGl | null> {
  const image = await dayImage(!!opts.small);
  if (opts.alive && !opts.alive()) return null;
  const gl = cv.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false, preserveDrawingBuffer: !!opts.keep });
  if (!gl || gl.isContextLost()) return null;
  if (!opts.small && gl.getParameter(gl.MAX_TEXTURE_SIZE) < 4096) return createEarth(cv, { ...opts, small: true });
  const trash: (() => void)[] = [];
  const dispose = () => { while (trash.length) trash.pop()!(); };
  try {
    return build(gl, cv, image, !!opts.small, trash, dispose);
  } catch (e) {
    dispose();
    throw e;
  }
}

function build(gl: WebGL2RenderingContext, cv: HTMLCanvasElement, image: HTMLImageElement, small: boolean, trash: (() => void)[], dispose: () => void): EarthGl {
  const program = (frag: string) => {
    const p = gl.createProgram()!;
    trash.push(() => gl.deleteProgram(p));
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'earth shader');
      gl.attachShader(p, s);
      gl.deleteShader(s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'earth link');
    return p;
  };
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const texture = (unit: number) => {
    const t = gl.createTexture()!;
    trash.push(() => gl.deleteTexture(t));
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    return t;
  };
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  trash.push(() => gl.deleteVertexArray(vao));

  // облака: один проход в текстуру
  const W = small ? 1024 : 2048;
  const clouds = texture(1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, W / 2, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, clouds, 0);
  const cp = program(CLOUDS);
  gl.useProgram(cp);
  gl.viewport(0, 0, W, W / 2);
  gl.uniform2f(gl.getUniformLocation(cp, 'uSize'), W, W / 2);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(fb);
  gl.deleteProgram(cp);
  gl.generateMipmap(gl.TEXTURE_2D);

  texture(0);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  gl.generateMipmap(gl.TEXTURE_2D);

  const prog = program(FRAG);
  gl.useProgram(prog);
  const at = Object.fromEntries(['uRes', 'uC', 'uR', 'uS', 'uLat', 'uLon', 'uCloud', 'uDrift', 'tDay', 'tCl'].map((n) => [n, gl.getUniformLocation(prog, n)]));
  gl.uniform1i(at.tDay, 0);
  gl.uniform1i(at.tCl, 1);

  return {
    resize(w, h, scale) {
      cv.width = Math.max(1, Math.round(w * scale));
      cv.height = Math.max(1, Math.round(h * scale));
      gl.viewport(0, 0, cv.width, cv.height);
      gl.uniform2f(at.uRes, cv.width, cv.height);
      gl.uniform1f(at.uS, scale);
    },
    draw(v) {
      gl.uniform2f(at.uC, v.cx, v.cy);
      gl.uniform1f(at.uR, v.r);
      gl.uniform1f(at.uLat, v.lat * RAD);
      gl.uniform1f(at.uLon, v.lon * RAD);
      gl.uniform1f(at.uCloud, v.clouds ?? 1);
      gl.uniform1f(at.uDrift, v.drift ?? 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose,
  };
}
