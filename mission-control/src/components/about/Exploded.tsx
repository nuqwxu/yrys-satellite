import { useState } from 'react';
import type { AboutText, PartId } from '../../content/about';
import { box, flat, iso, poly, seg, type Origin } from './iso';

/**
 * «Что внутри»: спутник в разобранном виде. Слои разнесены по вертикали, от каждой детали идёт выноска к подписи.
 * Рисунок линейный, собирается из простых коробок в изометрии (см. iso.ts).
 * Подписи — обычный HTML поверх рисунка: на широком экране стоят напротив выносок, на телефоне идут списком с номерами.
 */
const W = 1000, H = 840;
const P = 85; // половина стороны платы
const L = (cy: number): Origin => ({ cx: 250, cy });
const TOP = L(84), RADIO = L(236), MAIN = L(388), POWER = L(540), HULL = L(716);

/** Плата: пластина толщиной 6. */
const plate = (o: Origin) => box(o, -P, -P, 2 * P, 2 * P, 6, -6);

interface Part { id: PartId; layer: Origin; d: string; extra?: string; anchor: [number, number] }
/** Детали в порядке сверху вниз — в этом же порядке идут номера и подписи. */
const PARTS: Part[] = [
  { id: 'bme280', layer: TOP, d: box(TOP, 20, -60, 26, 26, 7), extra: flat(TOP, 27, -53, 12, 12, 7), anchor: iso(TOP, 33, -47, 7) },
  { id: 'lora', layer: RADIO, d: box(RADIO, -62, -30, 52, 36, 9), extra: flat(RADIO, -56, -24, 30, 24, 9), anchor: iso(RADIO, -36, -12, 9) },
  { id: 'gps', layer: RADIO, d: box(RADIO, 14, -62, 44, 44, 7), extra: flat(RADIO, 23, -53, 26, 26, 7), anchor: iso(RADIO, 36, -40, 7) },
  { id: 'esp32', layer: MAIN, d: box(MAIN, -64, -50, 46, 96, 8), extra: flat(MAIN, -58, -44, 34, 46, 8), anchor: iso(MAIN, -41, -2, 8) },
  { id: 'sd', layer: MAIN, d: box(MAIN, 16, -64, 36, 42, 4), extra: flat(MAIN, 22, -58, 24, 30, 4), anchor: iso(MAIN, 34, -43, 4) },
  { id: 'ina219', layer: MAIN, d: box(MAIN, 22, 8, 30, 30, 6), extra: flat(MAIN, 30, 16, 14, 14, 6), anchor: iso(MAIN, 37, 23, 6) },
  { id: 'battery', layer: POWER, d: box(POWER, -70, -28, 140, 40, 38), extra: seg(POWER, [52, -28, 38], [52, 12, 38]), anchor: iso(POWER, 0, -8, 38) },
  { id: 'ds18b20', layer: POWER, d: box(POWER, 34, 34, 14, 14, 20), anchor: iso(POWER, 41, 41, 20) },
];
/** Антенна радиомодуля стоит на верхней панели и подсвечивается вместе с LoRa. */
const ANTENNA = seg(TOP, [-45, 45, 0], [-45, 45, 70]);
/** Подпись стоит напротив своей детали, но не ближе 78 единиц к предыдущей — выноски почти горизонтальны и не пересекаются. */
const LABEL_Y = PARTS.reduce<number[]>((ys, p) => [...ys, Math.max(p.anchor[1], (ys[ys.length - 1] ?? -Infinity) + 78)], []);
const labelY = (i: number) => LABEL_Y[i];
const LABEL_X = 560;
const LAYERS = [POWER, MAIN, RADIO, TOP]; // рисуем снизу вверх: верхние слои закрывают нижние

export function Exploded({ c }: { c: AboutText['inside'] }) {
  const [active, setActive] = useState<PartId | null>(null);
  const bind = (id: PartId) => ({
    onMouseEnter: () => setActive(id),
    onMouseLeave: () => setActive((a) => (a === id ? null : a)),
    onFocus: () => setActive(id),
    onBlur: () => setActive((a) => (a === id ? null : a)),
  });
  const guides = [[-P, P], [P, P], [P, -P]].map(([x, y]) => seg({ cx: 250, cy: 0 }, [x, y, -TOP.cy], [x, y, -HULL.cy])).join('');

  return (
    <div className={`exploded ${active ? 'has-active' : ''}`}>
      <div className="exploded-art">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={c.title}>
          {/* линии, показывающие, как слои собираются обратно */}
          <path className="ex-guide" d={guides} />
          {/* корпус: дно, четыре стойки, верхняя рамка */}
          <path className="ex-plate" d={plate(HULL)} />
          <path className="ex-line" d={[[-P, -P], [P, -P], [P, P], [-P, P]].map(([x, y]) => seg(HULL, [x, y, 0], [x, y, 62])).join('') + poly([iso(HULL, -P, -P, 62), iso(HULL, P, -P, 62), iso(HULL, P, P, 62), iso(HULL, -P, P, 62)])} />
          {LAYERS.map((o) => (
            <g key={o.cy}>
              <path className="ex-plate" d={plate(o)} />
              {o === TOP && <path className="ex-line ex-thin" d={flat(TOP, -P + 14, -P + 14, 2 * P - 28, 2 * P - 28)} />}
              {o === TOP && <path className={`ex-antenna ${active === 'lora' ? 'on' : ''}`} d={ANTENNA} />}
              {PARTS.filter((p) => p.layer === o).map((p) => (
                <g key={p.id} className={`ex-part ${active === p.id ? 'on' : ''}`} {...bind(p.id)}>
                  <path className="ex-body" d={p.d} />
                  {p.extra && <path className="ex-line ex-thin" d={p.extra} />}
                </g>
              ))}
            </g>
          ))}
          {/* выноски и номера — поверх всех слоёв */}
          {PARTS.map((p, i) => (
            <g key={p.id} className={`ex-part ex-mark ${active === p.id ? 'on' : ''}`} {...bind(p.id)}>
              <path className="ex-leader" d={`M${p.anchor[0].toFixed(1)} ${p.anchor[1].toFixed(1)}L${LABEL_X - 70} ${labelY(i).toFixed(1)}L${LABEL_X - 16} ${labelY(i).toFixed(1)}`} />
              <circle className="ex-badge" cx={p.anchor[0]} cy={p.anchor[1]} r="10" />
              <text className="ex-num" x={p.anchor[0]} y={p.anchor[1] + 3.6} textAnchor="middle">{i + 1}</text>
            </g>
          ))}
        </svg>
      </div>
      <ol className="ex-labels">
        {PARTS.map((p, i) => (
          <li key={p.id} className={active === p.id ? 'on' : ''} style={{ top: `${(labelY(i) / H) * 100}%`, left: `${(LABEL_X / W) * 100}%` }} tabIndex={0} {...bind(p.id)}>
            <span className="ex-n" aria-hidden="true">{i + 1}</span>
            <b>{c.parts[p.id].name}</b>
            <span>{c.parts[p.id].role}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
