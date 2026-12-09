import { useMemo, useState } from 'react';
import { FileJson, FileSpreadsheet, FileText } from 'lucide-react';
import { useData, useStore, useT } from '../store/store';
import { isaComparison, type Anomaly } from '../core/analytics';
import { isaTemperature } from '../core/isa';
import { FIELD } from '../core/sensors';
import { convertDelta, fmt } from '../core/units';
import { fmtTime, useGetter, useThrottled, useUnits } from '../lib/hooks';
import { saveFile, stamp } from '../lib/files';
import { analyse, ANOMALY_TEXT, reportHtml, toCsv } from '../lib/report';
import { Empty, OriginTag, PageHeader, Panel, Segmented, Stat, StatusPill } from '../components/ui';
import { Legend, ProfileChart, TimeChart } from '../components/Charts';

const SEV = { error: 'bad', warning: 'warn', info: 'info' } as const;

export default function Analytics() {
  const t = useT();
  const live = useData();
  const data = useThrottled(live, 1500);
  const mode = useStore((s) => s.mode);
  const replayExp = useStore((s) => s.replay.exp);
  const cal = useStore((s) => s.settings.cal);
  const p0 = useStore((s) => s.settings.p0);
  const lang = useStore((s) => s.settings.lang);
  const get = useGetter();
  const { conv, unit, units } = useUnits();
  const [sev, setSev] = useState<'all' | Anomaly['severity']>('all');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  // анализ тяжёлый — на живом потоке пересчитывается не чаще раза в 1,5 с (useThrottled)
  const bundle = useMemo(() => analyse(title(), data, get, cal as Record<string, number>, p0), [data, get, p0]); // eslint-disable-line
  const isa = useMemo(() => isaComparison(data, get, p0), [data, get, p0]);

  function title() {
    if (mode === 'replay' && replayExp) return replayExp.name;
    return mode === 'sim' ? t('Симуляция', 'Simulation') : 'LIVE LAB';
  }

  const tempPair = useMemo(() => ({
    tb: data.map((m) => ({ t: m.t, v: conv('t_bme', get(m, 't_bme')) })),
    td: data.map((m) => ({ t: m.t, v: conv('t_ds', get(m, 't_ds')) })),
    diff: data.map((m) => { const a = get(m, 't_bme'), b = get(m, 't_ds'); return { t: m.t, v: a != null && b != null ? a - b : null }; }),
  }), [data, get, conv]);

  if (!data.length) return (<><PageHeader title={t('Аналитика', 'Analytics')} /><Panel><Empty title={t('Нет данных для анализа', 'No data to analyse')}>{t('Запустите симуляцию, подключите прототип или откройте запись в «Истории».', 'Run the simulation, connect the prototype or open a recording in History.')}</Empty></Panel></>);

  const diffs = tempPair.diff.filter((p) => p.v != null).map((p) => p.v!);
  const tol = FIELD.t_bme.accuracy + FIELD.t_ds.accuracy;
  const within = diffs.length ? (diffs.filter((d) => Math.abs(d) <= tol).length / diffs.length) * 100 : null;
  const meanDiffT = diffs.length ? diffs.reduce((a, b) => a + b, 0) / diffs.length : null;
  const altSrc = isa[0]?.altSource;
  const maxAlt = isa.reduce((m, p) => Math.max(m, p.alt), 0);
  const model = Array.from({ length: 41 }, (_, i) => { const y = (Math.max(maxAlt, 1000) * i) / 40; return { x: conv('t_bme', isaTemperature(y))!, y }; });
  const anomalies = bundle.anomalies.filter((a) => sev === 'all' || a.severity === sev);
  const origin = data[data.length - 1].origin;

  async function exp(kind: 'csv' | 'json' | 'html') {
    setBusy(true);
    try {
      const base = `strato-mind-${origin}-${stamp()}`;
      if (kind === 'csv') await saveFile(`${base}.csv`, toCsv(data), 'text/csv');
      else if (kind === 'json') await saveFile(`${base}.json`, JSON.stringify({ analysis: bundle, measurements: data }, null, 1), 'application/json');
      else await saveFile(`${base}-report.html`, reportHtml(analyse(title(), data, get, cal as Record<string, number>, p0), lang, notes), 'text/html');
    } finally { setBusy(false); }
  }

  return (
    <>
      <PageHeader title={t('Аналитика', 'Analytics')}
        sub={<span className="inline-flex flex-wrap items-center gap-2"><OriginTag origin={origin} /> {data.length} {t('измерений', 'measurements')} · {fmtTime(data[0].t)} — {fmtTime(data[data.length - 1].t)}</span>}
        right={<>
          <button className="btn btn-sm" disabled={busy} onClick={() => exp('csv')}><FileSpreadsheet size={14} />CSV</button>
          <button className="btn btn-sm" disabled={busy} onClick={() => exp('json')}><FileJson size={14} />JSON</button>
          <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => exp('html')}><FileText size={14} />{t('Научный отчёт', 'Report')}</button>
        </>} />

      <Panel title={t('Минимум, максимум, среднее', 'Min, max, mean')} pad={false}>
        <div className="scroll-thin overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="text-xs text-ink-3"><tr className="border-b border-line">
              {[t('Величина', 'Quantity'), t('Ед.', 'Unit'), 'n', t('Пропуски', 'Missing'), t('Некорр.', 'Invalid'), t('Вне паспорта', 'Out of spec'), 'min', 'max', t('Среднее', 'Mean'), 'σ', t('Погр. датчика', 'Sensor acc.')].map((h, i) => <th key={i} className={`px-3 py-2 font-semibold ${i ? 'text-right' : 'text-left'}`}>{h}</th>)}
            </tr></thead>
            <tbody>
              {bundle.stats.filter((s) => s.n + s.missing + s.invalid > 0).map((s) => {
                const f = FIELD[s.key];
                const c = (v: number | null) => fmt(conv(s.key, v), f.digits);
                return (
                  <tr key={s.key} className="border-b border-line/50">
                    <td className="px-3 py-2">{f.label[lang]}</td><td className="px-3 py-2 text-right text-ink-3">{unit(s.key)}</td>
                    <td className="num px-3 py-2 text-right">{s.n}</td>
                    <td className={`num px-3 py-2 text-right ${s.missing ? 'text-ink-2' : 'text-ink-3'}`}>{s.missing}</td>
                    <td className={`num px-3 py-2 text-right ${s.invalid ? 'text-bad' : 'text-ink-3'}`}>{s.invalid}</td>
                    <td className={`num px-3 py-2 text-right ${s.outOfSpec ? 'text-warn' : 'text-ink-3'}`}>{s.outOfSpec}</td>
                    <td className="num px-3 py-2 text-right">{c(s.min)}</td><td className="num px-3 py-2 text-right">{c(s.max)}</td>
                    <td className="num px-3 py-2 text-right">{s.mean == null ? '—' : conv(s.key, s.mean)!.toFixed(f.digits + 1)}</td>
                    <td className="num px-3 py-2 text-right">{s.std == null ? '—' : convertDelta(s.key, s.std, units).toFixed(f.digits + 1)}</td>
                    <td className="num px-3 py-2 text-right text-ink-3">{f.accuracy ? `±${f.accuracy}` : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
        <Panel title={t('Сравнение датчиков: BME280 и DS18B20', 'Sensor comparison: BME280 vs DS18B20')} right={<Legend items={[{ label: 'BME280', color: 'var(--color-s1)' }, { label: 'DS18B20', color: 'var(--color-s2)' }]} />}>
          <TimeChart series={[{ key: 'tb', label: 'BME280', points: tempPair.tb }, { key: 'td', label: 'DS18B20', points: tempPair.td }]} unit={unit('t_bme')} height={200} />
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Stat label={t('Средняя разница', 'Mean difference')} value={`${fmt(meanDiffT, 2)} °C`} />
            <Stat label={t(`В пределах ±${tol} °C`, `Within ±${tol} °C`)} value={within == null ? '—' : `${within.toFixed(0)} %`} sub={t('суммарная погрешность', 'combined accuracy')} />
          </div>
          <p className="mt-2 text-xs text-ink-3">{t('DS18B20 медленнее реагирует на изменения (тепловая инерция), поэтому при быстром подъёме расхождение ожидаемо.', 'DS18B20 responds slower (thermal lag), so a difference during fast ascent is expected.')}</p>
        </Panel>

        <Panel title={t('Сравнение с моделью атмосферы (ISA) · высота, м', 'Comparison with atmosphere model (ISA) · altitude, m')} right={<Legend items={[{ label: t('измерено', 'measured'), color: 'var(--color-s1)' }, { label: 'ISA', color: 'var(--color-s2)', dashed: true }]} />}>
          <ProfileChart measured={isa.filter((p) => p.tMeas != null).map((p) => ({ x: conv('t_bme', p.tMeas)!, y: p.alt }))} model={model} xLabel={unit('t_bme')} height={200} measuredLabel="measured" modelLabel="ISA" />
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Stat label={t('Откл. температуры от ISA', 'Temp. deviation from ISA')} value={`${fmt(bundle.isa.tempMeanDiff, 1)} °C`} sub={t('среднее', 'mean')} />
            <Stat label={t('Откл. давления от ISA', 'Pressure deviation from ISA')} value={bundle.isa.pressMeanDiff == null ? '—' : `${fmt(bundle.isa.pressMeanDiff, 1)} ${t('гПа', 'hPa')}`} sub={altSrc === 'baro' ? t('нельзя: высота из давления', 'n/a: altitude from pressure') : t('среднее', 'mean')} />
          </div>
          <p className="mt-2 text-xs text-ink-3">
            {t('Высота', 'Altitude')}: {altSrc === 'gps' ? 'GPS' : altSrc === 'sim' ? <span className="text-mode-sim">{t('модель симулятора (SIM)', 'simulator model (SIM)')}</span> : t('вычислена из давления по ISA', 'calculated from pressure via ISA')}.{' '}
            {t('ISA — усреднённая атмосфера; реальная погода отличается на ±10–15 °C. На земле перепада высоты нет, поэтому сравнение информативно в основном для полёта.', 'ISA is an averaged atmosphere; real weather differs by ±10–15 °C. On the ground there is no altitude change, so the comparison mostly matters for flight.')}
          </p>
        </Panel>
      </div>

      <Panel className="mt-3" title={`${t('Обнаруженные аномалии', 'Detected anomalies')} · ${bundle.anomalies.length}`}
        right={<Segmented value={sev} onChange={setSev} size="sm" options={[{ value: 'all', label: t('Все', 'All') }, { value: 'error', label: t('Ошибки', 'Errors') }, { value: 'warning', label: t('Внимание', 'Warnings') }, { value: 'info', label: t('Инфо', 'Info') }]} />}>
        {anomalies.length === 0 ? <div className="py-6 text-center text-sm text-ink-3">{t('Аномалий не найдено', 'No anomalies found')}</div> : (
          <ul className="scroll-thin max-h-80 divide-y divide-line overflow-y-auto">
            {anomalies.slice(-300).reverse().map((a, i) => (
              <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
                <StatusPill status={SEV[a.severity]} label={ANOMALY_TEXT[a.type][lang]} />
                {a.field && <span className="num text-xs text-ink-2">{a.field}</span>}
                <span className="num ml-auto text-xs text-ink-3">{fmtTime(a.from)}{a.to !== a.from && ` — ${fmtTime(a.to)}`} · {a.type === 'lost' ? `${a.count} ${t('пак.', 'pkts')}` : `${a.count} ${t('точ.', 'pts')}`}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs text-ink-3">{t('Аномалия — повод проверить данные вручную, а не научный вывод.', 'An anomaly is a reason to check the data manually, not a scientific conclusion.')}</p>
      </Panel>

      <Panel className="mt-3" title={t('Выводы команды для отчёта', 'Team conclusions for the report')}>
        <textarea className="input h-24 w-full py-2" value={notes} onChange={(e) => setNotes(e.target.value)}
          placeholder={t('Что наблюдали, чем объясняете, какие ограничения… (попадёт в научный отчёт)', 'What you observed, how you explain it, limitations… (goes into the report)')} />
      </Panel>
    </>
  );
}
