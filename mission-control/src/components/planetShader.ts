/**
 * Процедурные планеты для фона страницы: один полноэкранный фрагментный шейдер (WebGL 1), рисуется один раз
 * при смене вкладки или размера окна. Текстур нет — поверхность строится из 3D-шума на сфере, поэтому швов нет.
 *
 * Геометрия: сфера радиуса uR (CSS px), её верх на uG от верха холста, центр по горизонтали — uCx.
 * Холст может показывать только верхнюю «шапку» планеты (первый экран) или шар целиком (карточки). Ось вращения uAxis задаёт видимые широты, uSpin — долготу.
 * Виды (uKind): 0 Земля, 1 Венера, 2 Марс, 3 Сатурн, 4 Нептун, 5 Уран, 6 Луна, 7 Юпитер.
 */
export const PLANET_VERT = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

export const PLANET_FRAG = `
#ifdef HAS_DERIV
#extension GL_OES_standard_derivatives : enable
#endif
precision highp float;
uniform vec2 uRes;
uniform float uScale;
uniform float uR;
uniform float uG;
uniform float uCx; // центр планеты по горизонтали, CSS px от левого края холста
uniform int uKind;
uniform float uSpin0; // поворот, при котором пятна стоят в точке uSpot
uniform vec3 uAxis;
uniform float uSpin;
uniform vec2 uSpot;

const vec3 L = vec3(-0.62, 0.42, 0.66); // направление на Солнце (нормализуется ниже)

// ——— шум: симплекс 3D (Stefan Gustavson, Ashima Arts, лицензия MIT) ———
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}
float fbm4(vec3 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 4; i++) { v += a * snoise(p); p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5; } return v; }
float fbm6(vec3 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 6; i++) { v += a * snoise(p); p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5; } return v; }
float fbm8(vec3 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 8; i++) { v += a * snoise(p); p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= 0.52; } return v; }

vec3 hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
/** Кратеры: чаша, вал и центральная горка; один масштаб ячеек. Возвращает высоту. */
float craterLayer(vec3 p, float density) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  float h = 0.0;
  for (int x = -1; x <= 1; x++)
  for (int y = -1; y <= 1; y++)
  for (int z = -1; z <= 1; z++) {
    vec3 o = vec3(float(x), float(y), float(z));
    vec3 r = hash33(i + o);
    if (r.z > density) continue;
    vec3 c = o + r - f;
    float size = 0.18 + 0.3 * r.x * r.x;
    float d = length(c) / size;
    if (d > 1.8) continue;
    h += (d < 1.0 ? (d * d - 1.0) * 0.55 : 0.0) + exp(-pow((d - 1.0) * 4.5, 2.0)) * 0.32 + (d < 0.22 && r.y > 0.55 ? (0.22 - d) * 1.4 : 0.0);
  }
  return h;
}

/** Овальное пятно (вихрь) в точке экрана uSpot: 1 в центре, 0 снаружи; swirl — угол закрутки внутри. */
float spotMask(vec3 P, vec3 S, vec2 size, out vec2 local) {
  float lat = asin(clamp(P.y, -1.0, 1.0));
  float lon = atan(P.z, P.x);
  float slat = asin(clamp(S.y, -1.0, 1.0));
  float slon = atan(S.z, S.x);
  float dl = lon - slon;
  dl = dl - 6.2831853 * floor((dl + 3.1415926) / 6.2831853);
  local = vec2(dl * cos(slat) / size.x, (lat - slat) / size.y);
  return 1.0 - smoothstep(0.75, 1.0, length(local));
}

vec2 rot(vec2 v, float a) { float c = cos(a); float s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }

void main() {
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uScale;
  vec2 q = vec2(px.x - uCx, (uG + uR) - px.y) / uR;
  float d = length(q);
  float pxR = 1.0 / uR; // один CSS-пиксель в радиусах
  vec3 Ln = normalize(L);

  // атмосфера: цвет, толщина (в радиусах) и яркость свечения над краем
  vec3 atmo = vec3(0.36, 0.62, 1.0); float thick = 0.010; float glowI = 1.0;
  if (uKind == 1) { atmo = vec3(1.0, 0.86, 0.6); thick = 0.016; glowI = 1.1; }
  else if (uKind == 2) { atmo = vec3(0.92, 0.72, 0.64); thick = 0.005; glowI = 0.55; }
  else if (uKind == 3) { atmo = vec3(0.98, 0.86, 0.62); thick = 0.006; glowI = 0.45; }
  else if (uKind == 4) { atmo = vec3(0.42, 0.6, 1.0); thick = 0.008; glowI = 0.8; }
  else if (uKind == 5) { atmo = vec3(0.65, 0.92, 0.98); thick = 0.009; glowI = 0.75; }
  else if (uKind == 6) { atmo = vec3(0.8, 0.82, 0.86); thick = 0.0015; glowI = 0.12; }
  else if (uKind == 7) { atmo = vec3(0.98, 0.86, 0.7); thick = 0.006; glowI = 0.45; }

  // ось вращения и базис планеты
  vec3 A = normalize(uAxis);
  vec3 B = normalize(vec3(1.0, 0.0, 0.0) - A * A.x);
  vec3 Cb = cross(B, A);

  // ——— небо над краем: свечение атмосферы и (у Сатурна) кольца ———
  vec4 sky = vec4(0.0);
  {
    float h = max(d - 1.0, 0.0);
    float side = clamp(0.35 + 0.65 * dot(normalize(vec3(q, 0.0)), Ln) * 1.4, 0.08, 1.0); // со стороны Солнца ярче
    float topFade = 1.0 - smoothstep(max(uG, 60.0) * 0.35, max(uG, 60.0) * 0.95, h * uR); // к верху холста свечение сходит на нет — без ступеньки
    vec3 g = atmo * glowI * side * (exp(-h / thick) * 0.9 + exp(-h / (thick * 6.0)) * 0.25) * topFade;
    sky = vec4(g, clamp(max(g.r, max(g.g, g.b)), 0.0, 1.0));
  }

  // кольца Сатурна: плоскость экватора, луч зрения вдоль -z
  vec4 ringC = vec4(0.0);
  float ringT = -1e9;
  if (uKind == 3) {
    float t = -(A.x * q.x + A.y * q.y) / A.z;
    vec3 Rp = vec3(q, t);
    float r = length(Rp);
    // радиальный профиль колец (в радиусах Сатурна): D, C, B, деление Кассини, A с щелями Энке и Килера, узкое F
    float aa = pxR * 1.5;
    float ringC_ = smoothstep(1.235, 1.235 + aa, r) * (1.0 - smoothstep(1.525 - aa, 1.525, r));
    float ringB = smoothstep(1.525, 1.535, r) * (1.0 - smoothstep(1.95 - aa, 1.95, r));
    float ringA = smoothstep(2.025, 2.025 + aa, r) * (1.0 - smoothstep(2.27 - aa, 2.27, r));
    float ringF = exp(-pow((r - 2.326) / max(0.0025, aa), 2.0));
    float dens = ringC_ * (0.12 + 0.1 * smoothstep(1.3, 1.5, r))
               + ringB * (0.72 + 0.24 * smoothstep(1.55, 1.75, r))
               + ringA * 0.78
               + 0.08 * smoothstep(1.95, 1.99, r) * (1.0 - smoothstep(1.99, 2.025, r))   // «ленточка» внутри Кассини
               + ringF * 0.55;
    dens *= 1.0 - (smoothstep(2.211, 2.213, r) * (1.0 - smoothstep(2.219, 2.221, r)));  // щель Энке
    dens *= 1.0 - 0.9 * (smoothstep(2.2595, 2.2605, r) * (1.0 - smoothstep(2.2625, 2.2635, r))); // щель Килера
    // сотни тонких колечек: сумма гармоник с несоизмеримыми частотами + шум, затухают, когда меньше пикселя
    // шаг по r на один пиксель (кольцо сжато перспективой, поэтому берём производную, а не 1/R)
    float fw = aa;
#ifdef HAS_DERIV
    fw = max(fwidth(r), pxR * 0.5);
#endif
    // гармоника гаснет, когда её период меньше ~4 пикселей — иначе получается муар
    #define RING_AMP(f) clamp((6.2831 / (f)) / (fw * 4.0) - 0.5, 0.0, 1.0)
    float fine = 0.0;
    fine += 0.14 * sin(r * 311.0 + 0.7) * RING_AMP(311.0);
    fine += 0.1 * sin(r * 733.0 + 2.1) * RING_AMP(733.0);
    fine += 0.07 * sin(r * 1597.0 + 4.0) * RING_AMP(1597.0);
    fine += 0.2 * snoise(vec3(r * 140.0, 0.0, 0.0)) * RING_AMP(140.0) + 0.1 * snoise(vec3(r * 420.0, 3.0, 0.0)) * RING_AMP(420.0);
    dens *= clamp(0.82 + fine, 0.35, 1.25);
    vec3 rcC = vec3(0.55, 0.5, 0.45);
    vec3 rcB = vec3(0.94, 0.87, 0.74);
    vec3 rcA = vec3(0.78, 0.74, 0.68);
    vec3 rc = rcC * ringC_ + rcB * ringB + rcA * max(ringA, ringF) + vec3(0.6, 0.56, 0.5) * (1.0 - ringC_ - ringB - max(ringA, ringF));
    rc *= 0.9 + 0.1 * snoise(vec3(r * 60.0, 1.0, 0.0));
    // тень планеты на кольцах
    float b = dot(Rp, Ln);
    float shadow = b < 0.0 ? mix(0.08, 1.0, smoothstep(0.985, 1.01, length(Rp - Ln * b))) : 1.0;
    float a = clamp(dens, 0.0, 1.0);
    ringC = vec4(min(rc * 1.12, vec3(1.0)) * a * shadow, a);
    ringT = t;
  }

  if (d >= 1.0) {
    vec4 c = sky;
    if (ringC.a > 0.0) c = ringC + c * (1.0 - ringC.a);
    gl_FragColor = c;
    return;
  }

  // ——— поверхность ———
  vec3 N = vec3(q, sqrt(max(0.0, 1.0 - d * d)));
  // у самого края поверхность сильно сжата: мелкие детали и рельеф там гасим, иначе они рассыпаются в «песок»
  float lodS = smoothstep(0.04, 0.3, N.z);
  float lodM = smoothstep(0.01, 0.14, N.z);
  vec3 P = vec3(dot(N, B), dot(N, A), dot(N, Cb));
  P.xz = rot(P.xz, uSpin);
  float lat = P.y;
  vec3 Sv = vec3(uSpot, sqrt(max(0.0, 1.0 - dot(uSpot, uSpot))));
  vec3 S = vec3(dot(Sv, B), dot(Sv, A), dot(Sv, Cb));
  S.xz = rot(S.xz, uSpin0); // пятно привязано к поверхности и уплывает вместе с ней

  vec3 alb = vec3(0.5);
  vec3 emit = vec3(0.0);
  float height = 0.0;   // для рельефа (кратеры, горы)
  float bumpK = 0.0;
  float spec = 0.0;
  float cloud = 0.0;
  float limbDark = 0.0; // потемнение к краю у газовых гигантов

  if (uKind == 0) {
    // Земля: океаны, материки, пустыни, горы, льды, облака, огни ночной стороны
    vec3 p = P * 2.1;
    vec3 w = vec3(fbm4(p * 1.2), fbm4(p * 1.2 + 5.2), fbm4(p * 1.2 + 9.1));
    float h = fbm8(p + 0.55 * w) + 0.05;
    float land = smoothstep(0.02, 0.05, h);
    vec3 ocean = mix(vec3(0.008, 0.035, 0.11), vec3(0.03, 0.15, 0.26), smoothstep(-0.12, 0.04, h));
    float dry = smoothstep(-0.05, 0.3, fbm6(p * 2.6 + 3.0) + 0.35 - abs(lat) * 0.8);
    vec3 green = mix(vec3(0.07, 0.15, 0.06), vec3(0.16, 0.24, 0.1), fbm4(p * 9.0) * 0.5 + 0.5);
    vec3 desert = mix(vec3(0.55, 0.44, 0.28), vec3(0.72, 0.6, 0.42), fbm4(p * 7.0) * 0.5 + 0.5);
    vec3 landc = mix(green, desert, dry);
    landc = mix(landc, vec3(0.38, 0.34, 0.3), smoothstep(0.22, 0.42, h));
    landc = mix(landc, vec3(0.9, 0.92, 0.95), smoothstep(0.42, 0.5, h + 0.1 * fbm4(p * 20.0)));
    float ice = smoothstep(0.9, 0.95, abs(lat) + 0.06 * fbm4(p * 5.0));
    alb = mix(ocean, landc, land);
    alb = mix(alb, vec3(0.88, 0.92, 0.96), ice);
    height = land * fbm4(p + 0.55 * w) * (1.0 - ice); // рельеф из крупных форм: мелкие октавы вблизи рассыпались в чёрные точки
    bumpK = 2.2;
    spec = (1.0 - land) * (1.0 - ice);
    vec3 cp = vec3(P.x * 2.6, P.y * 4.4, P.z * 2.6) + 0.9 * w;
    float cn = fbm8(cp + 11.0) + 0.3 * fbm4(P * 14.0);
    cloud = smoothstep(0.02, 0.42, cn) * 0.95;
    float city = land * (1.0 - ice) * smoothstep(0.25, 0.6, fbm4(P * 46.0) + 0.3 * fbm4(P * 9.0)) * (1.0 - smoothstep(0.25, 0.45, h));
    emit = vec3(1.0, 0.72, 0.38) * city * 0.9;
  } else if (uKind == 1) {
    // Венера: сплошные облака, полосы вдоль широт и тёмные «ультрафиолетовые» разводы
    vec3 p = vec3(P.x * 1.6, P.y * 9.0, P.z * 1.6);
    vec3 w = vec3(fbm4(p * 0.8), fbm4(p * 0.8 + 4.0), fbm4(p * 0.8 + 8.0));
    float v = fbm8(p + 2.2 * w);
    float streak = fbm6(vec3(P.x * 6.0, P.y * 40.0, P.z * 6.0) + w * 3.0);
    alb = mix(vec3(0.66, 0.5, 0.3), vec3(0.98, 0.9, 0.72), v * 0.55 + 0.55);
    alb = mix(alb, vec3(0.78, 0.62, 0.4), smoothstep(0.2, 0.6, streak) * 0.45);
    alb *= 0.92 + 0.08 * fbm4(P * 30.0);
  } else if (uKind == 2) {
    // Марс: ржавые равнины, тёмные области, кратеры, пылевая дымка
    vec3 p = P * 2.4;
    float albedo = fbm6(p * 1.1 + 2.0);
    vec3 base = mix(vec3(0.50, 0.29, 0.22), vec3(0.66, 0.47, 0.37), fbm4(p * 6.0) * 0.5 + 0.5);
    alb = mix(base, vec3(0.24, 0.15, 0.13), smoothstep(0.0, 0.35, albedo));
    float cr = craterLayer(P * 26.0, 0.55) * lodM + 0.6 * craterLayer(P * 70.0 + 3.0, 0.5) * lodS;
    height = cr * 0.6 + fbm6(p * 4.0) * 0.6;
    bumpK = 1.6;
    alb *= 0.9 + 0.15 * cr;
    float cap = smoothstep(0.86, 0.9, abs(lat) + 0.04 * fbm4(p * 6.0));
    alb = mix(alb, vec3(0.93, 0.9, 0.88), cap);
  } else if (uKind == 3) {
    // Сатурн: светлая экваториальная зона, много тонких мягких полос, к полюсам — серо-голубой оттенок
    float latd = asin(clamp(lat, -1.0, 1.0));
    vec3 wp = vec3(P.x * 3.0, P.y * 40.0, P.z * 3.0);
    float warp = 0.35 * fbm4(wp) + 0.12 * fbm6(wp * 3.0);
    float t = latd * 14.0 + warp;
    float polar = smoothstep(0.75, 1.25, abs(latd)); // у полюса полосы сходят на нет, иначе выходят концентрические «годовые кольца»
    float bands = 0.5 + (0.3 * sin(t) + 0.12 * sin(t * 2.7 + 1.3) + 0.05 * sin(t * 6.1 + 0.4) * lodS) * (1.0 - polar);
    alb = mix(vec3(0.8, 0.69, 0.5), vec3(0.94, 0.87, 0.7), clamp(bands, 0.0, 1.0));
    alb = mix(alb, vec3(0.97, 0.92, 0.78), exp(-pow(latd / 0.16, 2.0)) * 0.55);          // экваториальная зона
    alb = mix(alb, vec3(0.6, 0.64, 0.68), polar * 0.6);    // полярная дымка
    alb *= 0.97 + 0.04 * fbm6(vec3(P.x * 10.0, P.y * 60.0, P.z * 10.0)) * lodS;
    // редкие светлые штормы в средних широтах
    float storm = smoothstep(0.62, 0.8, fbm4(vec3(P.x * 9.0, P.y * 9.0, P.z * 9.0) + 4.0)) * exp(-pow((latd - 0.62) / 0.06, 2.0));
    alb = mix(alb, vec3(0.99, 0.96, 0.88), storm * 0.7 * lodS);
    // шестиугольник: струйное течение на 78° с.ш.
    float rho = sqrt(max(0.0, 1.0 - lat * lat));
    float th = atan(P.z, P.x) + 0.3;
    float sector = mod(th, 1.0471976) - 0.5235988;
    float hexR = 0.205 / cos(sector);
    float hexB = exp(-pow((rho - hexR) / 0.02, 2.0));
    alb = mix(alb, vec3(0.6, 0.62, 0.64), hexB * step(0.0, lat) * 0.25);
    alb = mix(alb, vec3(0.5, 0.55, 0.6), smoothstep(0.21, 0.12, rho) * step(0.0, lat) * 0.3);
    limbDark = 0.35;
  } else if (uKind == 4) {
    // Нептун: глубокий синий, полосы, Большое тёмное пятно и белые перистые облака
    float latd = asin(clamp(lat, -1.0, 1.0));
    float t = latd * 14.0 + 0.5 * fbm4(vec3(P.x * 2.0, P.y * 20.0, P.z * 2.0));
    alb = mix(vec3(0.1, 0.22, 0.62), vec3(0.2, 0.38, 0.85), 0.5 + 0.5 * sin(t));
    vec2 loc;
    float spot = spotMask(P, S, vec2(0.11, 0.06), loc);
    alb = mix(alb, vec3(0.05, 0.1, 0.36), spot * (0.75 + 0.25 * sin(length(loc) * 14.0)));
    float cirrus = smoothstep(0.42, 0.62, fbm6(vec3(P.x * 3.0, P.y * 36.0, P.z * 3.0) + 7.0));
    vec2 loc2;
    float comp = spotMask(P, S + vec3(0.0, -0.045, 0.0), vec2(0.07, 0.015), loc2);
    alb = mix(alb, vec3(0.88, 0.92, 1.0), max(cirrus * 0.75, comp * 0.9));
    limbDark = 0.45;
  } else if (uKind == 5) {
    // Уран: бледно-голубая дымка, едва заметные полосы, светлая полярная шапка
    float latd = asin(clamp(lat, -1.0, 1.0));
    alb = mix(vec3(0.56, 0.82, 0.86), vec3(0.68, 0.9, 0.92), 0.5 + 0.5 * sin(latd * 10.0 + 0.3 * fbm4(P * 3.0)));
    alb = mix(alb, vec3(0.82, 0.95, 0.96), smoothstep(0.55, 0.85, lat) * 0.6);
    float specks = smoothstep(0.55, 0.7, fbm6(vec3(P.x * 5.0, P.y * 30.0, P.z * 5.0)));
    alb = mix(alb, vec3(0.95, 1.0, 1.0), specks * 0.5);
    limbDark = 0.5;
  } else if (uKind == 6) {
    // Луна: моря и материки, кратеры трёх размеров с валами и горками
    vec3 p = P * 2.0;
    float maria = smoothstep(0.05, 0.25, fbm6(p * 0.9 + 4.0));
    alb = mix(vec3(0.62, 0.61, 0.59), vec3(0.24, 0.24, 0.25), maria);
    float c1 = craterLayer(P * 14.0, 0.45);
    float c2 = craterLayer(P * 40.0 + 7.0, 0.5) * lodM;
    float c3 = craterLayer(P * 110.0 + 2.0, 0.4) * lodS;
    height = c1 * 1.0 + c2 * 0.55 + c3 * 0.3 + fbm6(p * 6.0) * 0.25;
    bumpK = 2.6;
    alb *= 0.9 + 0.12 * (c1 + c2) + 0.08 * fbm4(P * 90.0);
  } else {
    // Юпитер: пояса и зоны, завихрения, фестоны и Большое красное пятно
    float latd = asin(clamp(lat, -1.0, 1.0));
    vec3 p = vec3(P.x * 2.2, P.y * 16.0, P.z * 2.2);
    vec3 w = vec3(fbm4(p * 0.7), fbm4(p * 0.7 + 3.3), fbm4(p * 0.7 + 6.6));
    float turb = fbm8(p + 1.8 * w);
    float t = latd * 26.0 + 0.9 * turb;
    vec3 zone = vec3(0.93, 0.87, 0.76);
    vec3 belt = vec3(0.6, 0.41, 0.27);
    alb = mix(belt, zone, smoothstep(-0.4, 0.4, sin(t)));
    alb = mix(alb, vec3(0.78, 0.56, 0.38), 0.35 * smoothstep(0.4, 0.9, sin(t * 2.7 + 2.0)));
    alb *= 0.9 + 0.12 * fbm6(vec3(P.x * 10.0, P.y * 70.0, P.z * 10.0) + w);
    vec2 loc;
    float spot = spotMask(P, S, vec2(0.13, 0.062), loc);
    float swirl = fbm4(vec3(rot(loc, length(loc) * 4.0) * 3.0, 1.0));
    vec3 grs = mix(vec3(0.72, 0.3, 0.16), vec3(0.86, 0.5, 0.3), 0.5 + 0.5 * swirl);
    alb = mix(alb, vec3(0.96, 0.9, 0.82), (1.0 - smoothstep(1.0, 1.25, length(loc))) * (1.0 - spot) * 0.6); // светлый «воротник»
    alb = mix(alb, grs, spot);
    limbDark = 0.4;
  }

  // рельеф: нормаль по экранным производным высоты
  vec3 Nn = N;
#ifdef HAS_DERIV
  if (bumpK > 0.0) {
    float hx = dFdx(height);
    float hy = dFdy(height);
    vec3 bump = vec3(-hx, hy, 0.0) * bumpK * 3.0 / max(uScale, 1.0) * lodS * min(1.0, uR / 480.0); // у маленького шара перепад на пиксель больше: без поправки кратеры превращаются в песок
    Nn = normalize(N + clamp(bump, vec3(uKind == 0 ? -0.25 : -0.6), vec3(uKind == 0 ? 0.25 : 0.6)));
  }
#endif

  float nl = dot(Nn, Ln);
  float diff = smoothstep(-0.06, 0.6, nl) * 0.95 + 0.05 * max(nl, 0.0);
  float mu = N.z; // косинус угла к зрителю
  vec3 col = alb * diff;
  col *= mix(1.0, pow(max(mu, 0.0), 0.35), limbDark);

  if (uKind == 0) {
    vec3 H = normalize(Ln + vec3(0.0, 0.0, 1.0));
    col += vec3(1.0, 0.95, 0.85) * pow(max(dot(N, H), 0.0), 90.0) * spec * 0.9 * (1.0 - cloud);
    vec3 cl = vec3(0.95, 0.97, 1.0) * smoothstep(-0.1, 0.55, nl);
    col = mix(col, cl, cloud);
    col += emit * (1.0 - smoothstep(-0.12, 0.05, nl)) * (1.0 - cloud);
  }

  // тень колец на Сатурне
  if (uKind == 3) {
    float s = -dot(A, N) / dot(A, Ln);
    if (s > 0.0) {
      float r = length(N + Ln * s);
      float sh = smoothstep(1.24, 1.3, r) * (1.0 - smoothstep(2.22, 2.27, r)) * (1.0 - 0.6 * smoothstep(1.95, 1.96, r) * (1.0 - smoothstep(2.02, 2.03, r)));
      // тень повторяет плотность колец: C прозрачное, B почти чёрное, деление Кассини пропускает свет
      float shC = smoothstep(1.235, 1.26, r) * (1.0 - smoothstep(1.52, 1.53, r)) * 0.3;
      float shB = smoothstep(1.525, 1.54, r) * (1.0 - smoothstep(1.945, 1.955, r)) * 0.85;
      float shA = smoothstep(2.02, 2.03, r) * (1.0 - smoothstep(2.265, 2.275, r)) * 0.6;
      sh = shC + shB + shA;
      col *= 1.0 - 0.75 * sh;
    }
  }

  // рассеяние у края диска и полоса сумерек
  float rim = pow(1.0 - mu, 2.6);
  col = mix(col, atmo * smoothstep(-0.2, 0.5, nl), rim * clamp(glowI, 0.0, 1.0) * 0.75);

  // сглаживание края
  float edge = clamp((1.0 - d) / (pxR * 1.2), 0.0, 1.0);
  vec4 disk = vec4(col, 1.0);
  vec4 c = mix(sky, disk, edge);
  // кольцо перед диском (у нашего ракурса кольцо всегда за планетой, но проверка не мешает)
  if (ringC.a > 0.0 && ringT > N.z) c = ringC + c * (1.0 - ringC.a);
  gl_FragColor = c;
}
`;
