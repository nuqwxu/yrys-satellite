import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Line, LineChart, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import { workPages } from '../content/workPages';
import type { Sim } from '../hooks/useSimulation';
import { fmt, fmtDur, fmtTime, useT, type Key } from '../i18n';
import { flightDataset, flightRows, type ArchivedFlight } from '../sim/archive';
import { engineDataset, filterRows, rowFromLog, rowsToCsv, type MeasRow } from '../sim/dataset';
import type { Phase } from '../sim/flight';
import { downloadText } from '../sim/report';
import { DASHES, SERIES, type CompareLine } from './Charts';
import './pages/history.css';

const PAGE = 50;
const EVERY = [1, 10, 60, 600] as const;
const PHASE_FILTER: (Phase | 'all')[] = ['all', 'ascent', 'descent', 'landed'];
const COMPARE_MAX = 3;

const stampOf = (d: Date) => d.toISOString().slice(0, 16).replace(/[:T]/g, '-');
const downloadJson = (name: string, data: unknown) => downloadText(name, JSON.stringify(data, null, 1), 'application/json');

function MeasurementLabel({ children }: { children: string }) {
  return <span className="history-cell-label" aria-hidden="true">{children}</span>;
}

/** «История»: таблица всех измерений полёта, архив прошлых полётов и их сравнение. */
export function HistoryPage({ sim }: { sim: Sim }) {
  const { t, lang } = useT();
  const copy = workPages[lang];
  const measurements = useRef<HTMLHeadingElement>(null);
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
    <div className="page history-work">
      <section className="panel wide">
        <h2 ref={measurements} tabIndex={-1} id="history-measurements">{t('hist.title')}</h2>
        <p className="history-source">{t('sim.badge')}</p>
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

        {allRows.length > 0 && (
          <SelectedAltitudeProfile rows={allRows} phase={phase} />
        )}

        {source === 'current' && noCurrent ? (
          <div className="chart-empty hist-empty">{t('hist.emptyCurrent')}</div>
        ) : (
          <>
            <p className="history-scroll-note" id="history-scroll-measurements">{copy.historyScroll}</p>
            <div className="table-scroll" tabIndex={0} role="region"
              aria-labelledby="history-measurements" aria-describedby="history-scroll-measurements">
              <table role="table" className="meas">
                <thead role="rowgroup">
                  <tr role="row">
                    <th>T+</th><th>{t('hist.c.phase')}</th>
                    <th className="num">{t('hist.c.alt')}</th><th className="num">{t('hist.c.altBaro')}</th>
                    <th className="num">{t('hist.c.tExt')}</th><th className="num">{t('hist.c.press')}</th>
                    <th className="num">{t('hist.c.hum')}</th><th className="num">{t('hist.c.tInt')}</th>
                    <th className="num">{t('hist.c.vbat')}</th><th className="num">{t('hist.c.rssi')}</th>
                    <th>{t('hist.c.sd')}</th><th>{t('hist.c.radio')}</th>
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {shown.map((r) => (
                    <tr role="row" key={r.t}>
                      <th role="rowheader" scope="row" className="history-time">{fmtTime(r.t)}</th>
                      <td role="cell"><MeasurementLabel>{t('hist.c.phase')}</MeasurementLabel>{t(`phase.short.${r.phase}` as Key)}</td>
                      <td role="cell" className="num"><MeasurementLabel>{t('hist.c.alt')}</MeasurementLabel>{n(r.alt, 0)}</td>
                      <td role="cell" className="num"><MeasurementLabel>{t('hist.c.altBaro')}</MeasurementLabel>{n(r.altBaro, 0)}</td>
                      <td role="cell" className="num"><MeasurementLabel>{t('hist.c.tExt')}</MeasurementLabel>{n(r.tExt, 1)}</td>
                      <td role="cell" className="num"><MeasurementLabel>{t('hist.c.press')}</MeasurementLabel>{n(r.press, 1)}</td>
                      <td role="cell" className="num"><MeasurementLabel>{t('hist.c.hum')}</MeasurementLabel>{n(r.hum, 0)}</td>
                      <td role="cell" className="num"><MeasurementLabel>{t('hist.c.tInt')}</MeasurementLabel>{n(r.tInt, 1)}</td>
                      <td role="cell" className="num"><MeasurementLabel>{t('hist.c.vbat')}</MeasurementLabel>{n(r.vbat, 2)}</td>
                      <td role="cell" className="num"><MeasurementLabel>{t('hist.c.rssi')}</MeasurementLabel>{n(r.rssi, 0)}</td>
                      <td role="cell" className={r.saved ? 'ok-text' : 'bad-text'}><MeasurementLabel>{t('hist.c.sd')}</MeasurementLabel>{r.saved ? '✓' : '✕'}</td>
                      <td role="cell" className={!r.sent ? '' : r.received ? 'ok-text' : 'bad-text'}><MeasurementLabel>{t('hist.c.radio')}</MeasurementLabel>{!r.sent ? '—' : r.received ? '✓' : '✕'}</td>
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
        <h2 id="history-archive">{t('hist.archive')}</h2>
        <p className="muted">{t('hist.archiveNote')}</p>
        {archive.length === 0 ? (
          <div className="chart-empty hist-empty">{t('hist.archiveEmpty')}</div>
        ) : (
          <>
            <p className="history-scroll-note" id="history-scroll-archive">{copy.historyScroll}</p>
            <div className="table-scroll" tabIndex={0} role="region"
              aria-labelledby="history-archive" aria-describedby="history-scroll-archive">
              <table role="table" className="archive">
                <thead role="rowgroup">
                  <tr role="row">
                    <th>{t('hist.a.compare')}</th><th>{t('hist.a.date')}</th><th>{copy.archiveProfile}</th><th className="num">{t('set.seed')}</th>
                    <th className="num">{t('rep.duration')}</th><th className="num">{t('rep.maxAlt')}</th>
                    <th className="num">{t('rep.minTempExt')}</th><th className="num">{t('rep.drift')}</th>
                    <th className="num">{t('hist.a.goals')}</th><th />
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {archive.map((f) => {
                    const r = f.report;
                    const ok = r.objectives.filter((o) => o.passed).length;
                    const on = picked.includes(f.id);
                    return (
                      <tr role="row" key={f.id} className={source === f.id ? 'sel' : ''}>
                        <td role="cell" className="archive-select">
                          <MeasurementLabel>{t('hist.a.compare')}</MeasurementLabel>
                          <input
                            type="checkbox" checked={on} disabled={!on && picked.length >= COMPARE_MAX}
                            onChange={() => togglePick(f.id)} aria-label={`${t('hist.a.compare')}: ${when(f.savedAt)}`}
                          />
                        </td>
                        <td role="cell" className="archive-date">{when(f.savedAt)}</td>
                        <td role="cell" className="archive-preview"><ArchiveProfile flight={f} /></td>
                        <td role="cell" className="num"><MeasurementLabel>{t('set.seed')}</MeasurementLabel>{f.cfg.seed}</td>
                        <td role="cell" className="num"><MeasurementLabel>{t('rep.duration')}</MeasurementLabel>{fmtDur(r.durationS, lang)}</td>
                        <td role="cell" className="num"><MeasurementLabel>{t('rep.maxAlt')}</MeasurementLabel>{n(r.maxAltitude / 1000, 1)} {t('u.km')}</td>
                        <td role="cell" className="num"><MeasurementLabel>{t('rep.minTempExt')}</MeasurementLabel>{r.minTempExt === null ? '—' : `${n(r.minTempExt, 0)} °C`}</td>
                        <td role="cell" className="num"><MeasurementLabel>{t('rep.drift')}</MeasurementLabel>{n(r.driftKm, 0)} {t('u.km')}</td>
                        <td role="cell" className="num"><MeasurementLabel>{t('hist.a.goals')}</MeasurementLabel>{ok} / {r.objectives.length}</td>
                        <td role="cell" className="archive-actions"><div className="row-actions">
                          <button className="btn quiet" onClick={() => { setSource(f.id); measurements.current?.focus(); }}>{t('hist.a.open')}</button>
                          <button className="btn quiet" onClick={() => exportJson(f)}>JSON</button>
                          <button className="btn quiet" onClick={() => downloadText(`yrys_SIMULATION_history_${stampOf(new Date(f.savedAt))}.csv`, rowsToCsv(flightRows(f)))}>CSV</button>
                          <button className="btn quiet" aria-label={t('hist.a.delete')} title={t('hist.a.delete')}
                            onClick={() => { if (window.confirm(t('hist.a.confirmDelete'))) sim.removeFlight(f.id); }}>✕</button>
                        </div></td>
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
            <div className="history-comparison">
              <ul className="history-series" aria-label={t('hist.compare')}>
                {compareLines.alt.map((line, index) => (
                  <li key={compared[index].id}>
                    <svg viewBox="0 0 44 12" aria-hidden="true">
                      <path d="M0 6H44" stroke={COMPARE_STROKES[index].color} strokeDasharray={COMPARE_STROKES[index].dash} />
                    </svg>
                    {line.name}
                  </li>
                ))}
              </ul>
              <CompareChart title={t('ch.altitude')} xLabel={t('ch.time')} lines={compareLines.alt} xDigits={0} yDigits={1} />
              <CompareChart title={t('hist.profile')} xLabel={t('hist.profileX')} lines={compareLines.prof} xDigits={0} yDigits={0} />
            </div>
          )}
        </section>
      )}
    </div>
  );
}

const COMPARE_STROKES = SERIES.map((color, index) => ({ color, dash: DASHES[index] }));

function SelectedAltitudeProfile({ rows, phase }: { rows: MeasRow[]; phase: Phase | 'all' }) {
  const { t, lang } = useT();
  const gps = rows.some((row) => row.alt !== null);
  const values = rows.map((row) => gps ? row.alt : row.altBaro);
  const range = values.reduce<{ low: number; high: number } | null>((bounds, value) => {
    if (value === null) return bounds;
    return bounds ? { low: Math.min(bounds.low, value), high: Math.max(bounds.high, value) } : { low: value, high: value };
  }, null);
  if (!range) return null;
  const { low, high } = range;
  const duration = rows.at(-1)?.t ?? 0;
  const step = Math.max(1, Math.ceil(rows.length / 500));
  const trace = (selected: Phase | 'all') => {
    let connected = false;
    return values.map((value, i) => {
      if (value === null || (selected !== 'all' && rows[i].phase !== selected)) {
        connected = false;
        return '';
      }
      const endOfRun = i === rows.length - 1 || values[i + 1] === null || rows[i + 1].phase !== rows[i].phase;
      if (connected && !endOfRun && i % step !== 0 && value !== low && value !== high) return '';
      const x = (2 + rows[i].t / Math.max(1, duration) * 996).toFixed(1);
      const y = (155 - (value - low) / Math.max(1, high - low) * 150).toFixed(1);
      const segment = connected ? `L${x},${y}` : `M${x},${y}h0`;
      connected = true;
      return segment;
    }).join('');
  };
  const phaseName = phase === 'all' ? t('hist.all') : t(`phase.short.${phase}`);
  const selectedTrace = phase === 'all' ? null : trace(phase);

  return (
    <figure className="history-selected-profile">
      <figcaption>
        <b>{t('ch.altitude')} · {t(gps ? 'ch.altGps' : 'ch.altBaro')}</b>
        <span>{t('hist.phase')} · {phaseName}{selectedTrace === '' ? ` · ${t('tile.noData')}` : ''}</span>
      </figcaption>
      <div className="history-plot">
        <div className="history-levels"><span>{fmt(high / 1000, 2, lang)} {t('u.km')}</span><span>{fmt(low / 1000, 2, lang)} {t('u.km')}</span></div>
        <svg viewBox="0 0 1000 160" preserveAspectRatio="none" role="img" aria-label={t('ch.altitude')}>
          <path className="history-plot-base" d="M0 159H1000" />
          <path className={phase === 'all' ? 'history-profile-line' : 'history-profile-context'} d={trace('all')}
            stroke={SERIES[0]} strokeDasharray={phase === 'all' ? DASHES[0] : DASHES[2]} />
          {selectedTrace && <path className="history-profile-line" d={selectedTrace} stroke={SERIES[0]} strokeDasharray={DASHES[0]} />}
        </svg>
      </div>
      <div className="history-profile-time"><span>T+00:00</span><span>T+{fmtTime(duration)}</span></div>
    </figure>
  );
}

const ArchiveProfile = memo(function ArchiveProfile({ flight }: { flight: ArchivedFlight }) {
  const rows = useMemo(() => flightRows(flight), [flight]);
  return <AltitudePreview rows={rows} ground={flight.cfg.groundElevation} duration={flight.report.durationS} />;
});

function AltitudePreview({ rows, ground, duration }: { rows: MeasRow[]; ground: number; duration: number }) {
  const { t } = useT();
  const gps = rows.some((row) => row.alt !== null);
  const values = rows.map((row) => gps ? row.alt : row.altBaro);
  const [low, high] = values.reduce<[number, number]>(([min, max], value) =>
    value === null ? [min, max] : [Math.min(min, value), Math.max(max, value)], [ground, ground]);
  const trace = values.map((value, i) => {
    if (value === null) return '';
    const x = 3 + (rows[i].t / Math.max(duration, 1)) * 126;
    const y = 43 - ((value - low) / Math.max(high - low, 1)) * 36;
    if (i === 0 || values[i - 1] === null) return `M${x},${y}h0`;
    return `L${x},${y}`;
  }).join('');
  return trace ? (
    <figure className="archive-profile">
      <svg viewBox="0 0 132 48" role="img" aria-label={t(gps ? 'ch.altGps' : 'ch.altBaro')}>
        <path className="archive-profile-base" d="M3 43H129" />
        <path className="archive-profile-trace" d={trace} stroke={SERIES[0]} strokeDasharray={DASHES[0]} />
      </svg>
      <figcaption>{t(gps ? 'ch.altGps' : 'ch.altBaro')}</figcaption>
    </figure>
  ) : <span aria-label={t('tile.noData')}>—</span>;
}

function CompareChart({ title, xLabel, lines, xDigits, yDigits }: {
  title: string; xLabel: string; lines: CompareLine[]; xDigits: number; yDigits: number;
}) {
  const { t, lang } = useT();
  const hasProfile = lines.some((line) => line.data.filter((point) => point.y !== null).length >= 2);
  return (
    <figure className="chart">
      <figcaption><span>{title}</span><em>{xLabel}</em></figcaption>
      {hasProfile ? (
        <ResponsiveContainer width="100%" height={245}>
          <LineChart margin={{ top: 12, right: 14, bottom: 0, left: 0 }}>
            <XAxis dataKey="x" type="number" domain={['dataMin', 'dataMax']} tickCount={5}
              minTickGap={15} tickLine={false} tickFormatter={(v: number) => fmt(v, xDigits, lang)} />
            <YAxis width={50} tickLine={false} tickFormatter={(v: number) => fmt(v, yDigits, lang)} />
            {lines.map((line, index) => (
              <Line key={index} data={line.data} dataKey="y" name={line.name} type="linear"
                stroke={COMPARE_STROKES[index].color} strokeDasharray={COMPARE_STROKES[index].dash}
                strokeWidth={2.5} dot={false} isAnimationActive={false} connectNulls={false} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      ) : <div className="chart-empty">{t('ch.empty')}</div>}
    </figure>
  );
}
