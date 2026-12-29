/**
 * Как рвётся латексная оболочка. Без Three.js: одни и те же ленты рисуют и 3D, и запасной SVG.
 *
 * На съёмках с настоящих зондов видно вот что. Плёнка растянута в несколько раз, поэтому прокол не «сдувает» шар:
 * трещины за доли секунды разбегаются от одной точки к противоположной стороне и режут оболочку на длинные ленты.
 * Каждая лента тут же сжимается, как отпущенная резинка, сворачивается и улетает. У горловины остаются лохмотья.
 *
 * Оболочка здесь единичного радиуса, центр шара в начале координат, горловина внизу (y = −1,32).
 * b — доля разрыва от 0 до 1 (вся длится BURST_DURATION_MS).
 */
export const ALONG = 16;  // отрезков вдоль ленты
export const ACROSS = 4;  // и поперёк
export const SHRED_VERTICES = (ALONG + 1) * (ACROSS + 1);
const SECTORS = 44;
const TAU = Math.PI * 2;
type V3 = [number, number, number];

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, x: number) => { const k = clamp01((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Контур оболочки: [радиус, высота] от горловины до макушки. У макушки шаг по углу, иначе сверху видны грани. */
export const ENVELOPE: [number, number][] = [];
for (let i = 0; i < 22; i++) {
  const y = -1.32 + (.87 * i) / 22;
  const sphere = y > -1 ? Math.sqrt(1 - y * y) : 0;
  const cone = Math.min(.05 + ((y + 1.32) / .72) * .78, .9);
  ENVELOPE.push([mix(cone, sphere, smooth(-.95, -.45, y)), y]);
}
for (let i = 0; i <= 40; i++) {
  const a = mix(Math.asin(-.45), Math.PI / 2, i / 40);
  ENVELOPE.push([Math.max(.001, Math.cos(a)), Math.sin(a)]);
}

/** Латекс у горловины собран в складки; выше оболочка натянута гладко. */
export function pleat(x: number, y: number, z: number) {
  const w = 1 - smooth(-1.25, -.55, y);
  if (w === 0) return 1;
  const a = Math.atan2(z, x);
  return 1 + w * (.035 * Math.sin(a * 22) + .018 * Math.sin(a * 37 + 1.7));
}

const slopes = ENVELOPE.map(([r, y]) => Math.atan2(y, r));
/** Точка оболочки в направлении (x, y, z) от центра шара; w — доля длины контура, как у текстуры. */
function surface(d: V3): { p: V3; w: number } {
  const a = Math.atan2(d[1], Math.hypot(d[0], d[2]));
  let i = 1;
  while (i < slopes.length - 1 && slopes[i] < a) i++;
  const k = clamp01((a - slopes[i - 1]) / (slopes[i] - slopes[i - 1]));
  const r = mix(ENVELOPE[i - 1][0], ENVELOPE[i][0], k);
  const y = mix(ENVELOPE[i - 1][1], ENVELOPE[i][1], k);
  const flat = Math.hypot(d[0], d[2]) || 1;
  const x = d[0] / flat * r, z = d[2] / flat * r;
  const f = pleat(x, y, z);
  return { p: [x * f, y, z * f], w: (i - 1 + k) / (ENVELOPE.length - 1) };
}

/** Прокол: справа вверху, на стороне зрителя, чтобы начало разрыва было видно. */
export const HOLE = unit([.44, .40, .80]);
const EAST = unit(cross([0, 1, 0], HOLE));
const NORTH = cross(HOLE, EAST);
const NECK: V3 = [0, -1.3, 0];
const around = (theta: number, phi: number): V3 => {
  const s = Math.sin(theta), c = Math.cos(theta), e = Math.cos(phi), n = Math.sin(phi);
  return [0, 1, 2].map((i) => HOLE[i] * c + (EAST[i] * e + NORTH[i] * n) * s) as V3;
};
/** Когда трещина доходит до точки на угле theta от прокола. */
export const crackAt = (theta: number) => .012 + .10 * (theta / Math.PI) ** .82;

export interface Shred {
  /** остаётся висеть на горловине */
  tied: boolean;
  /** исходные точки ленты на целой оболочке, по рядам поперёк */
  rest: Float32Array;
  /** координаты текстуры оболочки в тех же точках */
  uv: Float32Array;
  /** когда каждая точка освобождается */
  free: Float32Array;
  /** последней отрывается дальняя кромка */
  loose: number;
  far: V3; along: V3; side: V3; out: V3; axis: V3;
  length: number; width: number;
  shrink: number; narrow: number; curl: number; twist: number; wave: number; phase: number;
  push: number; fly: number; spin: number; rise: number; lean: number;
  /** куда ещё её отбросило: без этого ленты у дальней точки остались бы комом */
  stray: V3;
}

export function makeShreds(seed = 48271): Shred[] {
  let state = seed;
  const rnd = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
  const edges = Array.from({ length: SECTORS }, () => ({ shift: (rnd() - .5) * .55, phase: rnd() * TAU, wobble: .10 + rnd() * .16 }));
  const edge = (j: number, theta: number) => {
    const { shift, phase, wobble } = edges[j % SECTORS];
    return (j + shift + wobble * Math.sin(theta * 5.5 + phase) + wobble * .45 * Math.sin(theta * 17 + phase * 3)) / SECTORS * TAU;
  };
  const neck = unit(NECK);
  const shreds: Shred[] = [];
  for (let j = 0; j < SECTORS; j++) {
    let from = 0, slantFrom = 0;
    while (from < Math.PI) {
      let to = from + .32 + rnd() ** 1.6 * 1.05;
      if (to > Math.PI - .30) to = Math.PI;
      const slantTo = to === Math.PI ? 0 : (rnd() - .5) * .34;
      shreds.push(cut(j, from, slantFrom, to, slantTo));
      from = to;
      slantFrom = slantTo;
    }
  }
  return shreds;

  function cut(j: number, from: number, slantFrom: number, to: number, slantTo: number): Shred {
    const at = (s: number, u: number) => {
      const theta = Math.min(Math.PI, Math.max(0, mix(from + slantFrom * (u - .5), to + slantTo * (u - .5), s)));
      const phi = mix(edge(j, theta), edge(j + 1, theta), u);
      return { theta, d: around(theta, phi) };
    };
    const rest = new Float32Array(SHRED_VERTICES * 3);
    const uv = new Float32Array(SHRED_VERTICES * 2);
    const free = new Float32Array(SHRED_VERTICES);
    const middle = surface(at(.5, .5).d).p;
    const seam = Math.atan2(middle[0], middle[2]);
    let close = Infinity, closeS = 1;
    for (let a = 0, n = 0; a <= ALONG; a++) for (let c = 0; c <= ACROSS; c++, n++) {
      const { theta, d } = at(a / ALONG, c / ACROSS);
      const { p, w } = surface(d);
      rest.set(p, n * 3);
      // угол вокруг оси без скачка внутри одной ленты
      let turn = Math.atan2(p[0], p[2]) - seam;
      turn -= Math.round(turn / TAU) * TAU;
      uv[n * 2] = (turn + seam) / TAU;
      uv[n * 2 + 1] = w;
      free[n] = crackAt(theta);
      const gap = Math.acos(Math.min(1, dot(neck, d)));
      if (gap < close) { close = gap; closeS = a / ALONG; }
    }
    const near = surface(at(0, .5).d).p, far = surface(at(1, .5).d).p;
    const left = surface(at(.5, 0).d).p, right = surface(at(.5, 1).d).p;
    const along = unit([far[0] - near[0], far[1] - near[1], far[2] - near[2]]);
    const out = unit(cross(along, cross(unit(middle), along)));
    const side = cross(out, along);
    let length = 0;
    for (let a = 1, last = near; a <= ALONG; a++) {
      const next = surface(at(a / ALONG, .5).d).p;
      length += Math.hypot(next[0] - last[0], next[1] - last[1], next[2] - last[2]);
      last = next;
    }
    const tied = close < .30;
    if (tied && closeS < .5) flip(rest, uv, free); // к горловине ленту держит дальний конец
    return {
      tied, rest, uv, free, along, side, out, length,
      loose: Math.max(...free),
      far: tied ? NECK : far,
      axis: unit([rnd() - .5, rnd() - .5, rnd() - .5]),
      width: Math.hypot(right[0] - left[0], right[1] - left[1], right[2] - left[2]),
      shrink: .22 + rnd() * .22, narrow: .20 + rnd() * .30,
      curl: (rnd() < .5 ? -1 : 1) * (3 + rnd() ** 2 * 16),
      twist: (rnd() - .5) * 26, wave: .012 + rnd() * .03, phase: rnd() * TAU,
      push: .10 + rnd() * .40, fly: .08 + rnd() ** 1.5 * .85, spin: (rnd() - .5) * 11, rise: .6 + rnd() * 1.3, lean: rnd() * TAU,
      stray: [(rnd() - .5) * .7, (rnd() - .5) * .5, (rnd() - .5) * .7],
    };
  }
}

function flip(rest: Float32Array, uv: Float32Array, free: Float32Array) {
  const row = ACROSS + 1;
  for (const [data, size] of [[rest, 3], [uv, 2], [free, 1]] as const) {
    const copy = data.slice();
    for (let a = 0; a <= ALONG; a++) for (let c = 0; c < row; c++) for (let k = 0; k < size; k++) {
      data[(a * row + c) * size + k] = copy[((ALONG - a) * row + (ACROSS - c)) * size + k];
    }
  }
}

/** Насколько точка успела сжаться: быстрый щелчок резинки с одним небольшим отскоком. */
export const snap = (age: number) => (age <= 0 ? 0 : 1 - Math.exp(-age / .024) * Math.cos(age * 46));

/** Непрозрачность свободных лент: улетая, они пропадают из виду. */
export const shredFade = (b: number) => 1 - smooth(.34, .66, b);

/**
 * Записывает положение ленты в момент b в out, начиная с offset. relax (если дан) получает, насколько плёнка в точке
 * уже не растянута: растянутая прозрачнее. При b = 0 лента лежит точно на оболочке.
 */
export function poseShred(shred: Shred, b: number, out: Float32Array, offset = 0, relax?: Float32Array, relaxOffset = 0) {
  const { rest, free, far, along, side, out: normal, axis, tied } = shred;
  const row = ACROSS + 1;
  const flight = Math.max(0, b - shred.loose);
  const curled = 1 - Math.exp(-Math.max(0, b - free[0]) / .075);
  const reach = shred.length * shred.shrink;
  const kappa = shred.curl * curled;
  // свободный полёт дальнего конца: рывок вдоль ленты, чуть наружу, потом лента отстаёт от падающей связки
  const kick = shred.push * (1 - Math.exp(-flight * 9));
  const drift = 1 - Math.exp(-flight * 8);
  const fly = shred.fly * (1 - Math.exp(-flight * 6));
  const lift = tied ? 0 : 3.4 * shred.rise * smooth(.16, .95, b);
  const turn = tied ? 0 : shred.spin * (1 - Math.exp(-flight * 2.6));
  const cosT = Math.cos(turn), sinT = Math.sin(turn);
  // лохмотья: сначала опадают вокруг горловины, на спуске их вытягивает потоком вверх
  const stream = smooth(.20, .50, b);
  const hx = Math.cos(shred.lean), hz = Math.sin(shred.lean);
  const beat = b * 21 + shred.phase;

  for (let a = 0, n = 0; a <= ALONG; a++) {
    const s = a / ALONG;
    const d = (1 - s) * (tied ? Math.min(.56, .16 + shred.length * .34) : reach);
    let cx: number, cy: number, cz: number;       // осевая линия ленты относительно дальнего конца
    let bx: number, by: number, bz: number;       // куда лента повёрнута поперёк
    if (tied) {
      const sway = shred.wave * 3.2 * Math.sin(d * 9 - beat);
      const spread = .018 + .42 * d * (1 - .55 * stream) + sway * d;
      const up = d * mix(.55 - 1.15 * d, 1, stream);
      cx = hx * spread + hz * sway * .5; cy = up; cz = hz * spread - hx * sway * .5;
      const roll = shred.twist * .35 * d + shred.phase;
      bx = Math.cos(roll); by = .12 * Math.sin(roll * 2); bz = Math.sin(roll);
    } else {
      const angle = kappa * d;
      const back = Math.abs(kappa) > 1e-4 ? Math.sin(angle) / kappa : d;
      const bow = Math.abs(kappa) > 1e-4 ? (1 - Math.cos(angle)) / kappa : 0;
      const sway = shred.wave * Math.sin(d * 14 + beat) * curled;
      cx = -along[0] * back + normal[0] * bow + side[0] * sway;
      cy = -along[1] * back + normal[1] * bow + side[1] * sway;
      cz = -along[2] * back + normal[2] * bow + side[2] * sway;
      const roll = shred.twist * d * curled;
      const cr = Math.cos(roll), sr = Math.sin(roll);
      const ca = Math.cos(angle), sa = Math.sin(angle);
      bx = side[0] * cr + (normal[0] * ca + along[0] * sa) * sr;
      by = side[1] * cr + (normal[1] * ca + along[1] * sa) * sr;
      bz = side[2] * cr + (normal[2] * ca + along[2] * sa) * sr;
    }
    // концы ленты сужаются до острия
    const wide = shred.width * shred.narrow * (tied ? .12 + .95 * Math.sqrt(Math.sin(Math.PI * (.03 + .94 * s))) : .10 + .84 * Math.sqrt(Math.sin(Math.PI * (.02 + .96 * s))));
    for (let c = 0; c < row; c++, n++) {
      const m = snap(b - free[n]);
      const u = (c / ACROSS - .5) * wide * (tied ? -1 : 1);
      let x = mix(rest[n * 3] - far[0], cx + bx * u, m);
      let y = mix(rest[n * 3 + 1] - far[1], cy + by * u, m);
      let z = mix(rest[n * 3 + 2] - far[2], cz + bz * u, m);
      if (turn !== 0) {
        // кувыркается вокруг своей середины (формула Родрига)
        const mx = -along[0] * reach * .4, my = -along[1] * reach * .4, mz = -along[2] * reach * .4;
        x -= mx; y -= my; z -= mz;
        const k = (axis[0] * x + axis[1] * y + axis[2] * z) * (1 - cosT);
        const rx = x * cosT + (axis[1] * z - axis[2] * y) * sinT + axis[0] * k;
        const ry = y * cosT + (axis[2] * x - axis[0] * z) * sinT + axis[1] * k;
        const rz = z * cosT + (axis[0] * y - axis[1] * x) * sinT + axis[2] * k;
        x = rx + mx; y = ry + my; z = rz + mz;
      }
      const o = offset + n * 3;
      out[o] = far[0] + x + (tied ? 0 : along[0] * kick + normal[0] * fly + shred.stray[0] * drift);
      out[o + 1] = far[1] + y + (tied ? 0 : along[1] * kick + normal[1] * fly + shred.stray[1] * drift) + lift;
      out[o + 2] = far[2] + z + (tied ? 0 : along[2] * kick + normal[2] * fly + shred.stray[2] * drift);
      if (relax) relax[relaxOffset + n] = clamp01(m);
    }
  }
}
