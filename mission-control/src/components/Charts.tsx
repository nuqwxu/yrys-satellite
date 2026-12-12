import { memo } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fmt, useT } from '../i18n';

/** Цвета рядов на светлом фоне: синий, оранжевый и чернильный различаются и по тону, и по светлоте (в т. ч. при дальтонизме). */
export const SERIES = ['#1463c2', '#d4500c', '#0e1620'] as const;

const AXIS_TICK = { fill: '#55626e', fontSize: 14, fontFamily: "'Sofia Sans Variable', sans-serif" };

export interface SeriesDef {
  key: string;
  name: string;
  dashed?: boolean;
}

interface Props {
  title: string;
  data: Record<string, number | null>[];
  series: SeriesDef[];
  digits?: number;
  domain?: [number | 'auto', number | 'auto'];
  height?: number;
  /** знаков после запятой на оси Y */
  tickDigits?: number;
  /** данные настоящего приёмника — без пометки «симуляция» */
  live?: boolean;
}

/**
 * Перерисовывать график, только если что-то правда поменялось. Список линий и диапазон оси страницы передают
 * новыми массивами при каждой отрисовке — поэтому их сравниваем по содержимому, а не по ссылке.
 * Иначе все графики пересчитывались каждые 150 мс полёта, даже когда данные те же.
 */
function sameChartProps(a: Props, b: Props): boolean {
  return a.title === b.title && a.data === b.data && a.digits === b.digits && a.height === b.height && a.tickDigits === b.tickDigits
    && a.live === b.live
    && (a.domain === b.domain || (!!a.domain && !!b.domain && a.domain[0] === b.domain[0] && a.domain[1] === b.domain[1]))
    && a.series.length === b.series.length
    && a.series.every((x, k) => x.key === b.series[k].key && x.name === b.series[k].name && x.dashed === b.series[k].dashed);
}

/** Один график — одна ось Y. Разные величины показываются на отдельных графиках. */
export const TimeChart = memo(function TimeChart({ title, data, series, digits = 1, domain, height = 190, tickDigits = 0, live = false }: Props) {
  const { t, lang } = useT();
  return (
    <figure className="chart">
      <figcaption>
        <span>{title}</span>
      </figcaption>
      {data.length < 2 ? (
        <div className="chart-empty" style={{ height }}>{t(live ? 'ch.emptyLive' : 'ch.empty')}</div>
      ) : (
        <ResponsiveContainer width="100%" height={height}>
          <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -4 }}>
            <CartesianGrid stroke="rgba(14,22,32,0.1)" vertical={false} />
            <XAxis
              dataKey="tMin" type="number" domain={[live ? 'dataMin' : 0, 'dataMax']} tickCount={6}
              tick={AXIS_TICK} stroke="rgba(14,22,32,0.4)" tickLine={false}
              tickFormatter={(v: number) => String(Math.round(v))}
            />
            <YAxis
              domain={domain ?? ['auto', 'auto']} allowDecimals={tickDigits > 0 /* иначе на коротком полёте подписи повторяются: 1, 2, 2, 3 */} width={58} tick={AXIS_TICK}
              stroke="rgba(14,22,32,0.4)" tickLine={false} axisLine={false}
              tickFormatter={(v: number) => fmt(v, Math.abs(v) >= 100 ? 0 : Math.min(digits, tickDigits), lang)}
            />
            <Tooltip
              isAnimationActive={false}
              cursor={{ stroke: 'rgba(14,22,32,0.5)', strokeWidth: 1 }}
              contentStyle={{ background: '#0e1620', border: 'none', borderRadius: 4, fontSize: 15 }}
              labelStyle={{ color: '#aeb9c3' }}
              itemStyle={{ color: '#fff' }}
              labelFormatter={(v) => `${t('ch.time')}: ${fmt(Number(v), 1, lang)}`}
              formatter={(v) => (v === null || v === undefined ? '—' : fmt(Number(v), digits, lang))}
            />
            {series.length > 1 && (
              <Legend
                verticalAlign="top" align="right" height={22} iconType="plainline" itemSorter={null}
                formatter={(value: string) => <span style={{ color: '#3d4a56', fontSize: 14 }}>{value}</span>}
              />
            )}
            {series.map((s, i) => (
              <Line
                key={s.key} type="linear" dataKey={s.key} name={s.name} stroke={SERIES[i]} strokeWidth={2}
                strokeDasharray={s.dashed ? '5 4' : undefined} dot={false} isAnimationActive={false}
                connectNulls={false} activeDot={{ r: 4, stroke: '#edf1f3', strokeWidth: 2 }}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      )}
    </figure>
  );
}, sameChartProps);

export interface CompareLine {
  name: string;
  data: { x: number; y: number | null }[];
}

/** Сравнение полётов: у каждого полёта свой ряд точек, общая числовая ось X. */
export const CompareChart = memo(function CompareChart({ title, xLabel, lines, xDigits = 0, yDigits = 1, height = 240 }: {
  title: string; xLabel: string; lines: CompareLine[]; xDigits?: number; yDigits?: number; height?: number;
}) {
  const { t, lang } = useT();
  const empty = lines.every((l) => l.data.length < 2);
  return (
    <figure className="chart">
      <figcaption><span>{title}</span><em>{xLabel}</em></figcaption>
      {empty ? (
        <div className="chart-empty" style={{ height }}>{t('ch.empty')}</div>
      ) : (
        <ResponsiveContainer width="100%" height={height}>
          <LineChart margin={{ top: 8, right: 12, bottom: 0, left: -4 }}>
            <CartesianGrid stroke="rgba(14,22,32,0.1)" vertical={false} />
            <XAxis
              dataKey="x" type="number" domain={['dataMin', 'dataMax']} tickCount={6} allowDuplicatedCategory={false}
              tick={AXIS_TICK} stroke="rgba(14,22,32,0.4)" tickLine={false}
              tickFormatter={(v: number) => fmt(v, xDigits, lang)}
            />
            <YAxis
              width={58} tick={AXIS_TICK} stroke="rgba(14,22,32,0.4)" tickLine={false} axisLine={false}
              tickFormatter={(v: number) => fmt(v, Math.abs(v) >= 100 ? 0 : yDigits, lang)}
            />
            <Legend
              verticalAlign="top" align="right" height={22} iconType="plainline" itemSorter={null}
              formatter={(value: string) => <span style={{ color: '#3d4a56', fontSize: 14 }}>{value}</span>}
            />
            {lines.map((l, i) => (
              <Line
                key={l.name} data={l.data} type="linear" dataKey="y" name={l.name} stroke={SERIES[i % SERIES.length]}
                strokeWidth={2} dot={false} isAnimationActive={false} connectNulls={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      )}
    </figure>
  );
});
