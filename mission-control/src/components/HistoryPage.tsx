import { useEffect, useMemo, useState } from 'react';
import type { Sim } from '../hooks/useSimulation';
import { fmt, fmtDur, fmtTime, useT, type Key } from '../i18n';
import { flightDataset, flightRows, type ArchivedFlight } from '../sim/archive';
import { engineDataset, filterRows, rowFromLog, rowsToCsv, type MeasRow } from '../sim/dataset';
import type { Phase } from '../sim/flight';
import { downloadText } from '../sim/report';
import { CompareChart, type CompareLine } from './Charts';

const PAGE = 50;
const EVERY = [1, 10, 60, 600] as const;
const PHASE_FILTER: (Phase | 'all')[] = ['all', 'ascent', 'descent', 'landed'];
const COMPARE_MAX = 3;

const stampOf = (d: Date) => d.toISOString().slice(0, 16).replace(/[:T]/g, '-');
const downloadJson = (name: string, data: unknown) => downloadText(name, JSON.stringify(data, null, 1), 'application/json');

/** «История»: таблица всех измерений полёта, архив прошлых полётов и их сравнение. */
export function HistoryPage({ sim }: { sim: Sim }) {
  const { t, lang } = useT();
  const { engine, version, archive } = sim;
  const [source, setSource] = useState<string>('current');
  const [phase, setPhase] = useState<Phase | 'all'>('all');
  const [every, setEvery] = useState<number>(10);
  const [newestFirst, setNewestFirst] = useState(true);
  const [page, setPage] = useState(0);
  const [picked, setPicked] = useState<string[]>([]);

  const flight = source === 'current' ? null : archive.find((f) => f.id === source) ?? null;
  const minEvery = flight ? flight.stepS : 1;
  const step = Math.max(every, minEvery);

  // удалённый из архива полёт — возвращаемся к текущему; выбор для сравнения чистим так же
  useEffect(() => {
    if (source !== 'current' && !flight) setSource('current');
    setPicked((p) => p.filter((id) => archive.some((f) => f.id === id)));
  }, [archive, flight, source]);
  useEffect(() => setPage(0), [source, phase, every, newestFirst]);

  const allRows = useMemo<MeasRow[]>(
    () => (flight ? flightRows(flight) : engine.log.map(rowFromLog)),
    [flight, engine, version], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const rows = useMemo(() => filterRows(allRows, { phase, everyS: step }), [allRows, phase, step]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const cur = Math.min(page, pages - 1);
  const ordered = newestFirst ? [...rows].reverse() : rows;
  const shown = ordered.slice(cur * PAGE, cur * PAGE + PAGE);

  const locale = lang === 'ru' ? 'ru-RU' : 'en-GB';
  const when = (iso: string) => new Date(iso).toLocaleString(locale, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const shortWhen = (iso: string) => new Date(iso).toLocaleString(locale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const n = (v: number | null, d: number) => fmt(v, d, lang);
  const noCurrent = engine.log.length === 0;

  const exportCsv = () => {
    const tag = flight ? stampOf(new Date(flight.savedAt)) : stampOf(new Date());
    downloadText(`yrys_SIMULATION_history_${tag}.csv`, rowsToCsv(rows));
  };
  const exportJson = (f: ArchivedFlight | null) => {
    if (f) downloadJson(`yrys_SIMULATION_dataset_${stampOf(new Date(f.savedAt))}.json`, flightDataset(f));
    else downloadJson(`yrys_SIMULATION_dataset_${stampOf(new Date())}.json`, engineDataset(engine));
  };
  const togglePick = (id: string) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= COMPARE_MAX ? p : [...p, id]));

  const compared = picked.map((id) => archive.find((f) => f.id === id)).filter((f): f is ArchivedFlight => !!f);
  const compareLines = useMemo(() => {
    const alt: CompareLine[] = [];
    const prof: CompareLine[] = [];
    for (const f of compared) {
      const name = `${shortWhen(f.savedAt)} · #${f.cfg.seed}`;
      const rs = flightRows(f);
      alt.push({ name, data: rs.map((r) => ({ x: r.t / 60, y: r.alt === null ? null : r.alt / 1000 })) });
      // вертикальный профиль температуры — только на подъёме, иначе линия пойдёт назад
      prof.push({ name, data: rs.filter((r) => r.phase === 'ascent' && r.altBaro !== null).map((r) => ({ x: (r.altBaro as number) / 1000, y: r.tExt })) });
    }
    return { alt, prof };
  }, [compared.map((f) => f.id).join(','), lang]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="page history">
      <section className="panel wide">
        <h2>{t('hist.title')}</h2>
        <p className="muted">{t('hist.intro')}</p>

        <div className="hist-tools">
          <label className="field-inline">
            <span>{t('hist.source')}</span>
            <select value={source} onChange={(e) => setSource(e.target.value)}>
              <option value="current">{t('hist.current')}</option>
              {archive.map((f) => <option key={f.id} value={f.id}>{when(f.savedAt)} · #{f.cfg.seed}</option>)}
            </select>
          </label>
          <div className="seg" role="group" aria-label={t('hist.phase')}>
            {PHASE_FILTER.map((p) => (
              <button key={p} className={phase === p ? 'on' : ''} aria-pressed={phase === p} onClick={() => setPhase(p)}>
                {p === 'all' ? t('hist.all') : t(`phase.short.${p}` as Key)}
              </button>
            ))}
          </div>
          <div className="seg" role="group" aria-label={t('hist.every')}>
            {EVERY.map((s) => (
              <button key={s} className={step === s ? 'on' : ''} aria-pressed={step === s} disabled={s < minEvery} onClick={() => setEvery(s)}>
                {s < 60 ? `${s} ${t('u.s')}` : `${s / 60} ${t('u.min')}`}
              </button>
            ))}
          </div>
          <button className="btn quiet" onClick={() => setNewestFirst((v) => !v)}>
            {newestFirst ? t('hist.newestFirst') : t('hist.oldestFirst')} ⇅
          </button>
        </div>

        {source === 'current' && noCurrent ? (
          <div className="chart-empty hist-empty">{t('hist.emptyCurrent')}</div>
        ) : (
          <>
            <div className="table-scroll">
              <table className="meas">
                <thead>
                  <tr>
                    <th>T+</th><th>{t('hist.c.phase')}</th>
                    <th className="num">{t('hist.c.alt')}</th><th className="num">{t('hist.c.altBaro')}</th>
                    <th className="num">{t('hist.c.tExt')}</th><th className="num">{t('hist.c.press')}</th>
                    <th className="num">{t('hist.c.hum')}</th><th className="num">{t('hist.c.tInt')}</th>
                    <th className="num">{t('hist.c.vbat')}</th><th className="num">{t('hist.c.rssi')}</th>
                    <th>{t('hist.c.sd')}</th><th>{t('hist.c.radio')}</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => (
                    <tr key={r.t}>
                      <td className="num">{fmtTime(r.t)}</td>
                      <td>{t(`phase.short.${r.phase}` as Key)}</td>
                      <td className="num">{n(r.alt, 0)}</td>
                      <td className="num">{n(r.altBaro, 0)}</td>
                      <td className="num">{n(r.tExt, 1)}</td>
                      <td className="num">{n(r.press, 1)}</td>
                      <td className="num">{n(r.hum, 0)}</td>
                      <td className="num">{n(r.tInt, 1)}</td>
                      <td className="num">{n(r.vbat, 2)}</td>
                      <td className="num">{n(r.rssi, 0)}</td>
                      <td className={r.saved ? 'ok-text' : 'bad-text'}>{r.saved ? '✓' : '✕'}</td>
                      <td className={!r.sent ? '' : r.received ? 'ok-text' : 'bad-text'}>{!r.sent ? '—' : r.received ? '✓' : '✕'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {shown.length === 0 && <div className="muted">{t('hist.noRows')}</div>}
            </div>

            <div className="pager">
              <span className="muted">{t('hist.count', { n: rows.length, all: allRows.length })}</span>
              <button className="btn quiet" disabled={cur === 0} onClick={() => setPage(cur - 1)} aria-label={t('hist.prev')}>←</button>
              <span className="num">{cur + 1} / {pages}</span>
              <button className="btn quiet" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)} aria-label={t('hist.next')}>→</button>
            </div>

            <div className="report-actions">
              <button className="btn" onClick={exportCsv} disabled={rows.length === 0}>{t('hist.exportCsv')}</button>
              <button className="btn" onClick={() => exportJson(flight)}>{t('hist.exportJson')}</button>
            </div>
            <p className="muted">{t('hist.exportNote')}</p>
          </>
        )}
      </section>

      <section className="panel wide">
        <h2>{t('hist.archive')}</h2>
        <p className="muted">{t('hist.archiveNote')}</p>
        {archive.length === 0 ? (
          <div className="chart-empty hist-empty">{t('hist.archiveEmpty')}</div>
        ) : (
          <>
            <div className="table-scroll">
              <table className="archive">
                <thead>
                  <tr>
                    <th>{t('hist.a.compare')}</th><th>{t('hist.a.date')}</th><th className="num">{t('set.seed')}</th>
                    <th className="num">{t('rep.duration')}</th><th className="num">{t('rep.maxAlt')}</th>
                    <th className="num">{t('rep.minTempExt')}</th><th className="num">{t('rep.drift')}</th>
                    <th className="num">{t('hist.a.goals')}</th><th />
                  </tr>
                </thead>
                <tbody>
                  {archive.map((f) => {
                    const r = f.report;
                    const ok = r.objectives.filter((o) => o.passed).length;
                    const on = picked.includes(f.id);
                    return (
                      <tr key={f.id} className={source === f.id ? 'sel' : ''}>
                        <td>
                          <input
                            type="checkbox" checked={on} disabled={!on && picked.length >= COMPARE_MAX}
                            onChange={() => togglePick(f.id)} aria-label={`${t('hist.a.compare')}: ${when(f.savedAt)}`}
                          />
                        </td>
                        <td>{when(f.savedAt)}</td>
                        <td className="num">{f.cfg.seed}</td>
                        <td className="num">{fmtDur(r.durationS, lang)}</td>
                        <td className="num">{n(r.maxAltitude / 1000, 1)} {t('u.km')}</td>
                        <td className="num">{r.minTempExt === null ? '—' : `${n(r.minTempExt, 0)} °C`}</td>
                        <td className="num">{n(r.driftKm, 0)} {t('u.km')}</td>
                        <td className="num">{ok} / {r.objectives.length}</td>
                        <td className="row-actions">
                          <button className="btn quiet" onClick={() => { setSource(f.id); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>{t('hist.a.open')}</button>
                          <button className="btn quiet" onClick={() => exportJson(f)}>JSON</button>
                          <button className="btn quiet" onClick={() => downloadText(`yrys_SIMULATION_history_${stampOf(new Date(f.savedAt))}.csv`, rowsToCsv(flightRows(f)))}>CSV</button>
                          <button className="btn quiet" aria-label={t('hist.a.delete')} title={t('hist.a.delete')}
                            onClick={() => { if (window.confirm(t('hist.a.confirmDelete'))) sim.removeFlight(f.id); }}>✕</button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="report-actions">
              <button className="btn ghost" onClick={() => { if (window.confirm(t('hist.a.confirmClear'))) sim.clearArchive(); }}>{t('hist.a.clear')}</button>
            </div>
          </>
        )}
      </section>

      {archive.length > 0 && (
        <section className="panel wide">
          <h2>{t('hist.compare')}</h2>
          {compared.length === 0 ? (
            <p className="muted">{t('hist.compareHint', { n: COMPARE_MAX })}</p>
          ) : (
            <div className="compare-grid">
              <CompareChart title={t('ch.altitude')} xLabel={t('ch.time')} lines={compareLines.alt} xDigits={0} yDigits={1} />
              <CompareChart title={t('hist.profile')} xLabel={t('hist.profileX')} lines={compareLines.prof} xDigits={0} yDigits={0} />
            </div>
          )}
        </section>
      )}
    </div>
  );
}
