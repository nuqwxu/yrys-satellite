import { useCallback, useEffect, useMemo, useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { FileJson, FileSpreadsheet, Play, RefreshCw, Trash2, Upload } from 'lucide-react';
import { useStore, useT } from '../store/store';
import { api, ApiError } from '../sources/api';
import { replay } from '../sources/controller';
import { deleteLocal, listLocal, loadLocal, saveLocal } from '../store/persist';
import { fromServer, parseImportFile } from '../core/protocol';
import { baroAltitude } from '../core/derived';
import { CHART_FIELDS, FIELD } from '../core/sensors';
import type { ExperimentMeta, FieldKey, Measurement } from '../core/types';
import { fmtDuration, useGetter, useUnits } from '../lib/hooks';
import { pickFile, saveFile } from '../lib/files';
import { toCsv } from '../lib/report';
import { Empty, OriginTag, PageHeader, Panel, Segmented } from '../components/ui';
import { Legend, SERIES } from '../components/Charts';

interface ServerExp { id: number; name: string; origin: 'live' | 'microsd'; started_at: number; ended_at: number | null; count: number; first_at: number | null; last_at: number | null; notes: string }

export async function loadExperiment(e: ExperimentMeta): Promise<Measurement[]> {
  if (e.where === 'device') return loadLocal(e.id);
  const rows = await api<Record<string, unknown>[]>(`/api/experiments/${e.id.slice(4)}/measurements`, { timeout: 30000 });
  return rows.map((r) => fromServer(r, e.origin)).filter((m): m is Measurement => !!m).map((m) => ({ ...m, t: m.rx }));
}

function Row({ e, selected, onSelect, onChanged }: { e: ExperimentMeta; selected: boolean; onSelect(v: boolean): void; onChanged(): void }) {
  const t = useT();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const run = async (what: string, fn: () => Promise<void>) => {
    setBusy(what); setErr(null);
    try { await fn(); } catch (x) { setErr((x as Error).message); } finally { setBusy(null); }
  };
  const base = `strato-mind-${e.origin}-${e.id.replace(':', '')}`;
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
      <input type="checkbox" checked={selected} onChange={(x) => onSelect(x.target.checked)} aria-label="compare" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2"><span className="truncate font-semibold">{e.name}</span><OriginTag origin={e.origin} />
          <span className="text-[10px] text-ink-3">{e.where === 'server' ? t('сервер (SQLite)', 'server (SQLite)') : t('это устройство', 'this device')}</span></div>
        <div className="num mt-0.5 text-xs text-ink-3">{new Date(e.startedAt).toLocaleString()} · {fmtDuration((e.endedAt ?? Date.now()) - e.startedAt)} · {e.count} {t('изм.', 'pts')}{e.endedAt == null && <span className="ml-1 font-semibold text-good">● {t('идёт запись', 'recording')}</span>}</div>
        {err && <div className="text-xs text-bad">{err}</div>}
      </div>
      <div className="flex flex-wrap gap-1.5">
        <button className="btn btn-sm" disabled={!!busy || !e.count} onClick={() => run('play', async () => { replay.load(e, await loadExperiment(e)); useStore.getState().go('dashboard'); replay.play(); })}><Play size={14} />{t('Воспроизвести', 'Replay')}</button>
        <button className="btn btn-sm" disabled={!!busy} onClick={() => run('csv', async () => saveFile(`${base}.csv`, toCsv(await loadExperiment(e)), 'text/csv'))}><FileSpreadsheet size={14} />CSV</button>
        <button className="btn btn-sm" disabled={!!busy} onClick={() => run('json', async () => saveFile(`${base}.json`, JSON.stringify({ experiment: e, measurements: await loadExperiment(e) }, null, 1), 'application/json'))}><FileJson size={14} />JSON</button>
        <button className="btn btn-sm btn-danger" disabled={!!busy || e.endedAt == null && e.where === 'server'} aria-label="delete" onClick={() => {
          if (!confirm(t(`Удалить «${e.name}»? Это необратимо.`, `Delete "${e.name}"? This cannot be undone.`))) return;
          void run('del', async () => { if (e.where === 'device') await deleteLocal(e.id); else await api(`/api/experiments/${e.id.slice(4)}`, { method: 'DELETE' }); onChanged(); });
        }}><Trash2 size={14} /></button>
      </div>
    </li>
  );
}

function Compare({ items }: { items: { meta: ExperimentMeta; data: Measurement[] }[] }) {
  const t = useT();
  const lang = useStore((s) => s.settings.lang);
  const p0 = useStore((s) => s.settings.p0);
  const get = useGetter();
  const { conv, unit } = useUnits();
  const [field, setField] = useState<FieldKey>('t_bme');
  const [axis, setAxis] = useState<'time' | 'alt'>('time');
  const series = useMemo(() => items.map(({ meta, data }) => {
    const t0 = data[0]?.t ?? 0;
    const step = Math.max(1, Math.ceil(data.length / 500));
    const pts = [];
    for (let i = 0; i < data.length; i += step) {
      const m = data[i];
      const y = conv(field, get(m, field));
      const x = axis === 'time' ? (m.t - t0) / 60000 : (m.values.alt_gps ?? m.sim?.alt ?? baroAltitude(m, get, p0));
      if (y != null && x != null) pts.push({ x, y });
    }
    if (axis === 'alt') pts.sort((a, b) => a.x - b.x);
    return { name: meta.name, pts };
  }), [items, field, axis, get, conv, p0]);
  return (
    <Panel className="mt-3" title={t('Сравнение экспериментов', 'Experiment comparison')}
      right={<Legend items={series.map((s, i) => ({ label: s.name, color: SERIES[i] }))} />}>
      <div className="mb-3 flex flex-wrap gap-2">
        <select className="input" value={field} onChange={(e) => setField(e.target.value as FieldKey)}>
          {CHART_FIELDS.map((k) => <option key={k} value={k}>{FIELD[k].label[lang]}</option>)}
        </select>
        <Segmented value={axis} onChange={setAxis} size="sm" options={[{ value: 'time', label: t('от начала, мин', 'from start, min') }, { value: 'alt', label: t('по высоте, м', 'by altitude, m') }]} />
      </div>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart margin={{ top: 6, right: 8, bottom: 0, left: -8 }}>
            <CartesianGrid stroke="rgb(255 255 255 / 0.05)" vertical={false} />
            <XAxis dataKey="x" type="number" domain={['dataMin', 'dataMax']} stroke="rgb(255 255 255 / .12)" tick={{ fill: '#6f7d96', fontSize: 11 }} tickFormatter={(v: number) => (axis === 'alt' ? `${(v / 1000).toFixed(1)}k` : v.toFixed(0))} />
            <YAxis stroke="rgb(255 255 255 / .12)" tick={{ fill: '#6f7d96', fontSize: 11 }} width={52} domain={['auto', 'auto']} />
            <Tooltip isAnimationActive={false} contentStyle={{ background: '#1c2433', border: '1px solid rgb(255 255 255 / .16)', borderRadius: 8, fontSize: 12 }} formatter={(v) => `${Number(v).toFixed(FIELD[field].digits)} ${unit(field)}`} labelFormatter={(v) => (axis === 'alt' ? `${Math.round(Number(v))} m` : `${Number(v).toFixed(1)} min`)} />
            {series.map((s, i) => <Line key={i} data={s.pts} dataKey="y" name={s.name} stroke={SERIES[i]} strokeWidth={2} dot={false} isAnimationActive={false} />)}
          </LineChart>
        </ResponsiveContainer>
      </div>
      {axis === 'alt' && <p className="mt-2 text-xs text-ink-3">{t('Высота: GPS, если есть; в симуляции — модель; иначе вычислена из давления.', 'Altitude: GPS if present; model in simulation; otherwise calculated from pressure.')}</p>}
    </Panel>
  );
}

export default function HistoryPage() {
  const t = useT();
  const ws = useStore((s) => s.link.ws);
  const [server, setServer] = useState<ExperimentMeta[] | null>(null);
  const [serverErr, setServerErr] = useState<string | null>(null);
  const [local, setLocal] = useState<ExperimentMeta[]>([]);
  const [sel, setSel] = useState<string[]>([]);
  const [cmp, setCmp] = useState<{ meta: ExperimentMeta; data: Measurement[] }[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const refresh = useCallback(async () => {
    setLocal(await listLocal().catch(() => []));
    try {
      const rows = await api<ServerExp[]>('/api/experiments', { timeout: 4000 });
      setServer(rows.map((r) => ({ id: `srv:${r.id}`, name: r.name, origin: r.origin, where: 'server', count: r.count, startedAt: (r.first_at ?? r.started_at) * 1000, endedAt: r.ended_at == null ? null : (r.last_at ?? r.ended_at) * 1000, notes: r.notes })));
      setServerErr(null);
    } catch (e) {
      setServer(null);
      setServerErr(e instanceof ApiError ? e.message : String(e));
    }
  }, []);
  useEffect(() => { void refresh(); }, [refresh, ws]);

  const all = [...(server ?? []), ...local];
  const real = all.filter((e) => e.origin !== 'sim').sort((a, b) => b.startedAt - a.startedAt);
  const sims = all.filter((e) => e.origin === 'sim');

  async function importSd() {
    setMsg(null);
    const f = await pickFile('.csv,.txt,.log,.jsonl,.json,text/plain,text/csv');
    if (!f) return;
    const text = await f.text();
    const { rows, errors } = parseImportFile(text);
    if (!rows.length) { setMsg({ ok: false, text: t(`В файле нет корректных измерений. ${errors.slice(0, 3).join('; ')}`, `No valid measurements in file. ${errors.slice(0, 3).join('; ')}`) }); return; }
    const name = `MicroSD ${f.name}`;
    try {
      const r = await api<{ stored: number; duplicates: number; error_count: number }>('/api/import', { method: 'POST', body: JSON.stringify({ name, text }), timeout: 60000 });
      setMsg({ ok: true, text: t(`Импортировано на сервер: ${r.stored}, повторов ${r.duplicates}, плохих строк ${r.error_count}`, `Imported to server: ${r.stored}, duplicates ${r.duplicates}, bad lines ${r.error_count}`) });
    } catch {
      await saveLocal(name, 'microsd', rows);
      setMsg({ ok: true, text: t(`Сервер недоступен — сохранено на устройстве: ${rows.length} измерений, плохих строк ${errors.length}`, `Server unavailable — saved on device: ${rows.length} measurements, bad lines ${errors.length}`) });
    }
    void refresh();
  }

  async function compare() {
    const metas = all.filter((e) => sel.includes(e.id)).slice(0, 3);
    setCmp(await Promise.all(metas.map(async (meta) => ({ meta, data: await loadExperiment(meta) }))));
  }

  const list = (items: ExperimentMeta[]) => (
    <ul className="divide-y divide-line">
      {items.map((e) => <Row key={e.id} e={e} selected={sel.includes(e.id)} onChanged={refresh}
        onSelect={(v) => setSel((s) => (v ? [...s, e.id].slice(-3) : s.filter((x) => x !== e.id)))} />)}
    </ul>
  );

  return (
    <>
      <PageHeader title={t('История экспериментов', 'Experiment history')}
        sub={t('Реальные и симулированные данные хранятся раздельно. Реальные — в базе SQLite на ноутбуке, симуляции — только на этом устройстве.', 'Real and simulated data are stored separately. Real data lives in the laptop SQLite database, simulations only on this device.')}
        right={<>
          <button className="btn btn-sm" onClick={() => refresh()}><RefreshCw size={14} />{t('Обновить', 'Refresh')}</button>
          <button className="btn btn-sm btn-primary" onClick={importSd}><Upload size={14} />{t('Импорт с MicroSD', 'Import from MicroSD')}</button>
        </>} />
      {msg && <div className={`mb-3 rounded-lg border px-3 py-2 text-sm ${msg.ok ? 'border-good/40 bg-good/10' : 'border-bad/40 bg-bad/10 text-bad'}`}>{msg.text}</div>}
      {serverErr && <div className="mb-3 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-sm text-warn">{t('Сервер наземной станции недоступен — показаны только записи на этом устройстве.', 'Ground server unavailable — showing only records on this device.')} <span className="text-ink-3">({serverErr})</span></div>}
      {sel.length >= 2 && <div className="mb-3"><button className="btn btn-primary btn-sm" onClick={compare}>{t(`Сравнить выбранные (${sel.length})`, `Compare selected (${sel.length})`)}</button></div>}

      <Panel title={`${t('Реальные измерения', 'Real measurements')} · ${real.length}`}>
        {real.length ? list(real) : <Empty title={t('Записей пока нет', 'No records yet')}>{t('Записи появятся после работы в LIVE LAB или импорта файла с MicroSD.', 'Records appear after LIVE LAB sessions or a MicroSD import.')}</Empty>}
      </Panel>
      <Panel className="mt-3" title={`${t('Симуляции', 'Simulations')} · ${sims.length}`}>
        {sims.length ? list(sims) : <Empty title={t('Сохранённых симуляций нет', 'No saved simulations')}>{t('Нажмите «Сохранить прогон» в симуляторе.', 'Press "Save run" in the simulator.')}</Empty>}
      </Panel>
      {cmp.length >= 2 && <Compare items={cmp} />}
    </>
  );
}
