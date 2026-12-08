import { memo } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fmt, useT } from '../i18n';

/** Цвета рядов: проверены на различимость (в т. ч. при дальтонизме) на тёмном фоне панели. */
export const SERIES = ['#338ced', '#e76624', '#00a888'] as const;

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

/** Один график — одна ось Y. Разные величины показываются на отдельных графиках. */
export const TimeChart = memo(function TimeChart({ title, data, series, digits = 1, domain, height = 190, tickDigits = 0, live = false }: Props) {
  const { t, lang } = useT();
  return (
    <figure className="chart">
      <figcaption>
        <span>{title}</span>
        {!live && <em>{t('ch.simTag')}</em>}
      </figcaption>
      {data.length < 2 ? (
        <div className="chart-empty" style={{ height }}>{t(live ? 'ch.emptyLive' : 'ch.empty')}</div>
      ) : (
        <ResponsiveContainer width="100%" height={height}>
          <LineChart data={data} margin={{ top: 6, right: 12, bottom: 0, left: -8 }}>
            <CartesianGrid stroke="#1d2a3f" vertical={false} />
            <XAxis
              dataKey="tMin" type="number" domain={[live ? 'dataMin' : 0, 'dataMax']} tickCount={6}
              tick={{ fill: '#8c9bb0', fontSize: 11 }} stroke="#33445e" tickLine={false}
              tickFormatter={(v: number) => String(Math.round(v))}
            />
            <YAxis
              domain={domain ?? ['auto', 'auto']} width={52} tick={{ fill: '#8c9bb0', fontSize: 11 }}
              stroke="#33445e" tickLine={false} axisLine={false}
              tickFormatter={(v: number) => fmt(v, Math.abs(v) >= 100 ? 0 : Math.min(digits, tickDigits), lang)}
            />
            <Tooltip
              isAnimationActive={false}
              cursor={{ stroke: '#5c6f8c', strokeWidth: 1 }}
              contentStyle={{ background: '#0a101b', border: '1px solid #2a3a55', borderRadius: 8, fontSize: 12 }}
              labelStyle={{ color: '#8c9bb0' }}
              itemStyle={{ color: '#e8eef7' }}
              labelFormatter={(v) => `${t('ch.time')}: ${fmt(Number(v), 1, lang)}`}
              formatter={(v) => (v === null || v === undefined ? '—' : fmt(Number(v), digits, lang))}
            />
            {series.length > 1 && (
              <Legend
                verticalAlign="top" align="right" height={22} iconType="plainline" itemSorter={null}
                formatter={(value: string) => <span style={{ color: '#c4cfdd', fontSize: 12 }}>{value}</span>}
              />
            )}
            {series.map((s, i) => (
              <Line
                key={s.key} type="linear" dataKey={s.key} name={s.name} stroke={SERIES[i]} strokeWidth={2}
                strokeDasharray={s.dashed ? '5 4' : undefined} dot={false} isAnimationActive={false}
                connectNulls={false} activeDot={{ r: 4, stroke: '#0e1522', strokeWidth: 2 }}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      )}
    </figure>
  );
});
