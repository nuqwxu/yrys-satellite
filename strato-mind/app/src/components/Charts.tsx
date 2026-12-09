import { memo, useMemo } from 'react';
import { CartesianGrid, ComposedChart, Line, LineChart, ReferenceArea, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from 'recharts';
import { breakGaps, downsample, medianInterval, type Pt } from '../core/downsample';
import { fmtTime } from '../lib/hooks';

export const SERIES = ['var(--color-s1)', 'var(--color-s2)', 'var(--color-s3)'];
const AXIS = { stroke: 'rgb(255 255 255 / 0.12)', tick: { fill: '#7b8197', fontSize: 11, fontFamily: 'JetBrains Mono, ui-monospace, monospace' }, tickLine: false } as const;
const GRID = <CartesianGrid stroke="rgb(255 255 255 / 0.05)" vertical={false} />;

export interface Series { key: string; label: string; color?: string; points: Pt[] }

interface Props {
  series: Series[];
  unit?: string;
  digits?: number;
  height?: number;
  maxPoints?: number;
  /** отметить диапазон значений вне паспорта датчика */
  band?: [number, number];
  domain?: [number | 'auto', number | 'auto'];
}

function TooltipBox({ active, payload, label, unit, digits, names }: { active?: boolean; payload?: { dataKey: string; value: number | null; color: string }[]; label?: number; unit?: string; digits: number; names: Record<string, string> }) {
  if (!active || !payload?.length || label == null) return null;
  return (
    <div className="rounded-lg bg-raised px-3 py-2 text-xs shadow-[0_6px_20px_rgb(0_0_0/.4)]">
      <div className="mb-1 text-ink-3">{fmtTime(label)}</div>
      {payload.map((p) => (
        <div key={p.dataKey} className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
          {payload.length > 1 && <span className="text-ink-2">{names[p.dataKey]}</span>}
          <span className="num ml-auto font-semibold text-ink">{p.value == null ? '—' : p.value.toFixed(digits)} {unit}</span>
        </div>
      ))}
    </div>
  );
}

/** График по времени: прореживание (min/max), разрывы на пропусках, перекрестие с подсказкой. */
export const TimeChart = memo(function TimeChart({ series, unit, digits = 1, height = 180, maxPoints = 400, band, domain }: Props) {
  const rows = useMemo(() => {
    if (!series.length || !series[0].points.length) return [];
    const gap = Math.max(3 * medianInterval(series[0].points.map((p) => p.t)), 3000);
    if (series.length === 1) {
      return downsample(breakGaps(series[0].points, gap), maxPoints).map((p) => ({ t: p.t, [series[0].key]: p.v }));
    }
    // несколько серий одного эксперимента: общая шкала времени, равномерный шаг
    const n = series[0].points.length;
    const stride = Math.max(1, Math.ceil(n / maxPoints));
    const out: Record<string, number | null>[] = [];
    for (let i = 0; i < n; i += stride) {
      if (i > 0 && series[0].points[i].t - series[0].points[i - stride].t > gap * stride) out.push({ t: series[0].points[i - stride].t + 1, ...Object.fromEntries(series.map((s) => [s.key, null])) });
      out.push({ t: series[0].points[i].t, ...Object.fromEntries(series.map((s) => [s.key, s.points[i]?.v ?? null])) });
    }
    return out;
  }, [series, maxPoints]);
  const names = Object.fromEntries(series.map((s) => [s.key, s.label]));

  if (!rows.length) return <div style={{ height }} className="grid place-items-center text-xs text-ink-3">—</div>;
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={rows} margin={{ top: 6, right: 8, bottom: 0, left: -8 }}>
          {GRID}
          <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} tickFormatter={(t) => fmtTime(t).slice(0, 5)} {...AXIS} minTickGap={40} />
          <YAxis {...AXIS} width={52} domain={domain ?? ['auto', 'auto']} tickFormatter={(v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k` : String(+v.toFixed(2)))} />
          {band && <ReferenceArea y1={band[0]} y2={band[1]} fill="rgb(251 179 21 / 0.06)" stroke="none" ifOverflow="hidden" />}
          <Tooltip content={<TooltipBox unit={unit} digits={digits} names={names} />} cursor={{ stroke: 'rgb(255 255 255 / 0.25)' }} isAnimationActive={false} />
          {series.map((s, i) => (
            <Line key={s.key} dataKey={s.key} stroke={s.color ?? (series.length === 1 ? 'var(--color-sky)' : SERIES[i])} strokeWidth={2} dot={false} isAnimationActive={false} connectNulls={false} activeDot={{ r: 4, strokeWidth: 2, stroke: 'var(--color-panel)' }} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
});

export function Legend({ items }: { items: { label: string; color: string; dashed?: boolean }[] }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">
      {items.map((it) => (
        <span key={it.label} className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4" style={{ background: it.dashed ? `repeating-linear-gradient(90deg, ${it.color} 0 4px, transparent 4px 7px)` : it.color }} />
          {it.label}
        </span>
      ))}
    </div>
  );
}

/** Профиль «значение — высота»: измерения точками, модель линией */
export function ProfileChart({ measured, model, xLabel, height = 260, measuredLabel, modelLabel }: { measured: { x: number; y: number }[]; model: { x: number; y: number }[]; xLabel: string; height?: number; measuredLabel: string; modelLabel: string }) {
  const pts = useMemo(() => {
    if (measured.length <= 600) return measured;
    const s = Math.ceil(measured.length / 600);
    return measured.filter((_, i) => i % s === 0);
  }, [measured]);
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart margin={{ top: 6, right: 8, bottom: 14, left: -4 }}>
          <CartesianGrid stroke="rgb(255 255 255 / 0.05)" />
          <XAxis dataKey="x" type="number" domain={['auto', 'auto']} {...AXIS} label={{ value: xLabel, position: 'insideBottom', offset: -8, fill: '#6f7d96', fontSize: 11 }} />
          <YAxis dataKey="y" type="number" domain={[0, 'auto']} allowDataOverflow {...AXIS} width={48} tickFormatter={(v: number) => `${(v / 1000).toFixed(v < 10000 ? 1 : 0)}k`} />
          <Tooltip isAnimationActive={false} cursor={{ stroke: 'rgb(255 255 255 / 0.2)' }}
            content={({ active, payload }) => active && payload?.length ? (
              <div className="rounded-lg bg-raised px-3 py-2 text-xs shadow-[0_6px_20px_rgb(0_0_0/.4)]">
                <div className="num text-ink">{(payload[0].payload as { x: number }).x.toFixed(1)} {xLabel}</div>
                <div className="num text-ink-3">{Math.round((payload[0].payload as { y: number }).y)} m</div>
              </div>) : null} />
          <Scatter name={measuredLabel} data={pts} fill="var(--color-s1)" shape={(p: { cx?: number; cy?: number }) => <circle cx={p.cx} cy={p.cy} r={2.5} fill="var(--color-s1)" />} isAnimationActive={false} />
          <Line name={modelLabel} data={model} dataKey="y" stroke="var(--color-s2)" strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export const Sparkline = memo(function Sparkline({ points, color = 'var(--color-sky)' }: { points: Pt[]; color?: string }) {
  const data = useMemo(() => downsample(points.slice(-240), 120), [points]);
  if (data.length < 2) return <div className="h-9" />;
  return (
    <div className="h-9">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 2, right: 0, bottom: 2, left: 0 }}>
          <YAxis hide domain={['auto', 'auto']} />
          <XAxis hide dataKey="t" type="number" domain={['dataMin', 'dataMax']} />
          <Line dataKey="v" stroke={color} strokeWidth={1.5} dot={false} isAnimationActive={false} connectNulls={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
});
