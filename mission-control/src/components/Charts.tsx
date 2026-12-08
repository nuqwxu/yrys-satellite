import { memo } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fmt, useT } from '../i18n';

/** Цвета рядов: проверены на различимость (в т. ч. при дальтонизме) на тёмном фоне панели. */
export const SERIES = ['#338ced', '#e76624', '#00a888'] as const;

const AXIS_TICK = { fill: '#98989d', fontSize: 12, fontFamily: "'JetBrains Mono', ui-monospace, monospace" };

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
          <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -4 }}>
            <CartesianGrid stroke="rgba(255,255,255,0.07)" vertical={false} />
            <XAxis
              dataKey="tMin" type="number" domain={[live ? 'dataMin' : 0, 'dataMax']} tickCount={6}
              tick={AXIS_TICK} stroke="rgba(255,255,255,0.16)" tickLine={false}
              tickFormatter={(v: number) => String(Math.round(v))}
            />
            <YAxis
              domain={domain ?? ['auto', 'auto']} width={58} tick={AXIS_TICK}
              stroke="rgba(255,255,255,0.16)" tickLine={false} axisLine={false}
              tickFormatter={(v: number) => fmt(v, Math.abs(v) >= 100 ? 0 : Math.min(digits, tickDigits), lang)}
            />
            <Tooltip
              isAnimationActive={false}
              cursor={{ stroke: 'rgba(255,255,255,0.35)', strokeWidth: 1 }}
              contentStyle={{ background: 'rgba(44,44,46,0.96)', border: 'none', borderRadius: 8, boxShadow: '0 8px 24px rgba(0,0,0,0.45)', fontSize: 14 }}
              labelStyle={{ color: '#98989d' }}
              itemStyle={{ color: '#f5f5f7' }}
              labelFormatter={(v) => `${t('ch.time')}: ${fmt(Number(v), 1, lang)}`}
              formatter={(v) => (v === null || v === undefined ? '—' : fmt(Number(v), digits, lang))}
            />
            {series.length > 1 && (
              <Legend
                verticalAlign="top" align="right" height={22} iconType="plainline" itemSorter={null}
                formatter={(value: string) => <span style={{ color: '#c7c7cc', fontSize: 12 }}>{value}</span>}
              />
            )}
            {series.map((s, i) => (
              <Line
                key={s.key} type="linear" dataKey={s.key} name={s.name} stroke={SERIES[i]} strokeWidth={2}
                strokeDasharray={s.dashed ? '5 4' : undefined} dot={false} isAnimationActive={false}
                connectNulls={false} activeDot={{ r: 4, stroke: '#1c1c1e', strokeWidth: 2 }}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      )}
    </figure>
  );
});
