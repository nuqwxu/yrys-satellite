import { Snowflake } from 'lucide-react';

/** Батарейка: заполнение — заряд; на морозе (ниже 0 °C в корпусе) синеет, на последних 20 % краснеет. */
export function BatteryPic({ soc, cold, dead }: { soc: number; cold: boolean; dead: boolean }) {
  const w = Math.max(0, Math.min(1, soc)) * 184;
  const tone = dead || soc < 0.2 ? 'low' : cold ? 'cold' : 'ok';
  return (
    <svg className={`pic-battery ${tone}`} viewBox="0 0 220 96" aria-hidden="true">
      <rect className="pic-shell" x="2" y="8" width="200" height="80" rx="14" />
      <rect className="pic-shell" x="204" y="32" width="12" height="32" rx="4" />
      <rect className="pic-level" x="10" y="16" width={w} height="64" rx="8" />
      {cold && !dead && <Snowflake x="150" y="32" width="32" height="32" className="pic-snow" />}
    </svg>
  );
}

/** Радиолиния: спутник — линия — наземная станция. По линии бегут пакеты, пока связь есть; без связи линия рвётся. */
export function LinkPic({ ok, distance, sat, ground }: { ok: boolean; distance: string; sat: string; ground: string }) {
  return (
    <svg className={`pic-link ${ok ? 'ok' : 'lost'}`} viewBox="0 0 420 170" role="img" aria-label={`${sat} — ${distance} — ${ground}`}>
      <path className="pic-beam" d="M78 46L342 118" />
      {/* спутник */}
      <rect className="pic-node" x="40" y="24" width="36" height="36" rx="6" />
      <path className="pic-shell" d="M58 24V8" />
      <text className="pic-cap" x="58" y="82" textAnchor="middle">{sat}</text>
      {/* наземная станция: мачта с антенной */}
      <path className="pic-shell" d="M360 150V104M344 150h32M348 104h24M352 96l8 8 8-8" />
      <text className="pic-cap" x="360" y="166" textAnchor="middle">{ground}</text>
      <rect className="pic-tag" x="158" y="60" width="104" height="30" rx="15" />
      <text className="pic-dist" x="210" y="80" textAnchor="middle">{ok ? distance : `✕ ${distance}`}</text>
    </svg>
  );
}

/** Карта памяти: заполняется снизу вверх по мере записи. */
export function CardPic({ fill, failed }: { fill: number; failed: boolean }) {
  const h = Math.max(0, Math.min(1, fill)) * 104;
  return (
    <svg className={`pic-card ${failed ? 'failed' : ''}`} viewBox="0 0 96 128" aria-hidden="true">
      <clipPath id="card-shape"><path d="M8 4h56l24 24v88a8 8 0 0 1-8 8H8a8 8 0 0 1-8-8V12a8 8 0 0 1 8-8z" transform="translate(4 0)" /></clipPath>
      <rect className="pic-level" x="4" y={124 - h - 8} width="88" height={h + 8} clipPath="url(#card-shape)" />
      <path className="pic-shell" d="M12 4h56l24 24v88a8 8 0 0 1-8 8H12a8 8 0 0 1-8-8V12a8 8 0 0 1 8-8z" />
      <path className="pic-shell" d="M22 12v14M34 12v14M46 12v14M58 12v14" />
    </svg>
  );
}
