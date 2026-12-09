import { useMemo, useState } from 'react';
import { useData, useStore, useT } from '../store/store';
import { CHART_FIELDS, FIELD } from '../core/sensors';
import { convert } from '../core/units';
import type { FieldKey, Measurement } from '../core/types';
import { fmtTime, useGetter, useUnits } from '../lib/hooks';
import { Empty, PageHeader, Panel, Segmented, SourceChip } from '../components/ui';
import { TimeChart } from '../components/Charts';

const RANGES = [
  { value: 60, ru: '1 мин', en: '1 min' },
  { value: 300, ru: '5 мин', en: '5 min' },
  { value: 900, ru: '15 мин', en: '15 min' },
  { value: 3600, ru: '1 ч', en: '1 h' },
  { value: 0, ru: 'Всё', en: 'All' },
];
const TABLE_COLS: FieldKey[] = ['t_bme', 't_ds', 'rh', 'p', 'lux', 'ax', 'ay', 'az', 'gx', 'gy', 'gz'];

function Cell({ m, k }: { m: Measurement; k: FieldKey }) {
  const { conv } = useUnits();
  const t = useT();
  const v = m.values[k];
  const f = m.flags[k];
  if (f === 'invalid') return <td className="num px-2 py-1.5 text-right text-bad" title={t('Некорректное значение', 'Invalid value')}>{v == null ? '✕' : v.toFixed(FIELD[k].digits)} ✕</td>;
  if (v == null) return <td className="px-2 py-1.5 text-right text-ink-3" title={t('Нет значения', 'Missing')}>—</td>;
  return <td className={`num px-2 py-1.5 text-right ${f === 'out_of_spec' ? 'text-warn' : ''}`} title={f === 'out_of_spec' ? t('Вне паспортного диапазона', 'Out of rated range') : undefined}>{conv(k, v)!.toFixed(FIELD[k].digits)}{f === 'out_of_spec' && ' !'}</td>;
}

export default function Telemetry() {
  const t = useT();
  const data = useData();
  const lang = useStore((s) => s.settings.lang);
  const units = useStore((s) => s.settings.units);
  const get = useGetter();
  const { unit } = useUnits();
  const [range, setRange] = useState(300);
  const [rows, setRows] = useState(50);

  const view = useMemo(() => {
    if (!range || !data.length) return data;
    const end = data[data.length - 1].t;
    let i = data.length - 1;
    while (i > 0 && data[i - 1].t >= end - range * 1000) i--;
    return data.slice(i);
  }, [data, range]);

  const charts = useMemo(() => CHART_FIELDS.map((k) => {
    let bad = 0, missing = 0;
    const points = view.map((m) => {
      if (m.flags[k] === 'invalid') bad++;
      const v = get(m, k);
      if (v == null && m.values[k] !== undefined) missing++;
      return { t: m.t, v: v == null ? null : convert(k, v, units) };
    });
    const f = FIELD[k];
    const band: [number, number] | undefined = k === 'p' ? [convert('p', 0, units), convert('p', 300, units)] : undefined;
    return { k, points, bad, missing, f, band, present: view.some((m) => m.values[k] !== undefined) };
  }), [view, get, units]);

  if (!data.length) return (<><PageHeader title={t('Телеметрия', 'Live Telemetry')} /><Panel><Empty title={t('Измерений пока нет', 'No measurements yet')}>{t('Выберите режим и запустите источник данных.', 'Pick a mode and start a data source.')}</Empty></Panel></>);

  return (
    <>
      <PageHeader title={t('Телеметрия', 'Live Telemetry')}
        sub={t('Графики обновляются автоматически. Пропуски — разрывы линии, некорректные значения на график не попадают. Жёлтая зона давления — вне паспорта BME280.', 'Charts update automatically. Gaps break the line; invalid values are excluded. Yellow pressure band is outside the BME280 rating.')}
        right={<Segmented value={range} onChange={setRange} size="sm" options={RANGES.map((r) => ({ value: r.value, label: lang === 'ru' ? r.ru : r.en }))} />} />

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
        {charts.filter((c) => c.present).map((c) => (
          <Panel key={c.k} title={<>{c.f.label[lang]} <span className="normal-case tracking-normal text-ink-3">· {unit(c.k)}</span></>}
            right={<span className="flex items-center gap-2 text-[11px]">
              {c.missing > 0 && <span className="text-ink-3">{t('пропусков', 'missing')}: {c.missing}</span>}
              {c.bad > 0 && <span className="text-bad">✕ {c.bad}</span>}
            </span>}>
            <SourceChip sensor={c.f.sensor} origin={view[0]?.origin} />
            <TimeChart series={[{ key: c.k, label: c.f.label[lang], points: c.points }]} unit={unit(c.k)} digits={c.f.digits} height={160} band={c.band} />
          </Panel>
        ))}
      </div>

      <Panel className="mt-3" title={t('Поступающие измерения', 'Incoming measurements')} pad={false}
        right={<span className="text-[11px] text-ink-3">{t('новые сверху', 'newest first')} · <span className="text-warn">!</span> {t('вне паспорта', 'out of spec')} · <span className="text-bad">✕</span> {t('некорректно', 'invalid')} · — {t('нет значения', 'missing')}</span>}>
        <div className="scroll-thin overflow-x-auto">
          <table className="w-full min-w-[900px] text-xs">
            <thead className="text-ink-3">
              <tr className="border-b border-line">
                <th className="px-3 py-2 text-left font-semibold">{t('Время', 'Time')}</th>
                <th className="px-2 py-2 text-right font-semibold">#</th>
                {TABLE_COLS.map((k) => <th key={k} className="px-2 py-2 text-right font-semibold">{k}<div className="font-normal">{unit(k)}</div></th>)}
                <th className="px-3 py-2 text-left font-semibold">{t('Ошибки', 'Errors')}</th>
              </tr>
            </thead>
            <tbody>
              {data.slice(-rows).reverse().map((m) => (
                <tr key={`${m.boot}:${m.seq}`} className="border-b border-line/50 hover:bg-white/3">
                  <td className="num px-3 py-1.5 text-ink-2">{fmtTime(m.t)}</td>
                  <td className="num px-2 py-1.5 text-right text-ink-3">{m.seq}</td>
                  {TABLE_COLS.map((k) => <Cell key={k} m={m} k={k} />)}
                  <td className="px-3 py-1.5 text-bad">{m.err.join(', ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {data.length > rows && <div className="p-3 text-center"><button className="btn btn-sm" onClick={() => setRows((r) => r + 100)}>{t('Показать ещё', 'Show more')}</button></div>}
      </Panel>
    </>
  );
}
