import { box, flat, iso, seg } from './iso';

/** Линейная иллюстрация кубсата: показывается, пока грузится 3D, и вместо 3D, если WebGL недоступен. */
export function CubeSatArt() {
  const o = { cx: 260, cy: 345 };
  const S = 110; // половина стороны куба на рисунке
  const cells: string[] = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) cells.push(flat(o, -S + 22 + i * 62, -S + 26 + j * 88, 50, 76, 2 * S));
  const [tx, ty] = iso(o, 0, S, S); // центр левой грани — место для надписи
  return (
    <svg className="sat-art" viewBox="0 0 520 580" role="img" aria-label="CubeSat YRYS">
      <path className="sat-body" d={box(o, -S, -S, 2 * S, 2 * S, 2 * S)} />
      <path className="sat-line" d={cells.join('')} />
      {/* направляющие каркаса */}
      <path className="sat-rail" d={seg(o, [S, S, 0], [S, S, 2 * S]) + seg(o, [-S, S, 0], [-S, S, 2 * S]) + seg(o, [S, -S, 0], [S, -S, 2 * S])} />
      {/* антенна */}
      <path className="sat-rail" d={seg(o, [S - 30, -S + 30, 2 * S], [S - 30, -S + 30, 2 * S + 64])} />
      <circle className="sat-dot" cx={iso(o, S - 30, -S + 30, 2 * S + 64)[0]} cy={iso(o, S - 30, -S + 30, 2 * S + 64)[1]} r="4" />
      <text className="sat-name" x={tx} y={ty + 8} textAnchor="middle" transform={`translate(${tx} ${ty}) skewY(25.9) translate(${-tx} ${-ty})`}>YRYS</text>
    </svg>
  );
}
