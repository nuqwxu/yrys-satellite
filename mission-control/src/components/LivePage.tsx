import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fmt, useT, type Key } from '../i18n';
import { downloadText, framesToCsv } from '../sim/report';
import { encodeFrame, parseLine, type ParseResult, type TelemetryFrame } from '../telemetry/protocol';
import { SerialSource, serialSupported } from '../telemetry/serialSource';
import { MapView, TimeChart } from './Lazy';
import { Tile } from './Tile';

const SAMPLE = encodeFrame({
  seq: 42, t: 210, lat: 51.0931, lon: 71.4412, alt: 1320, tempExt: 8.4, pressure: 861.2, humidity: 47.5,
  tempInt: 19.1, vbat: 4.12, flags: 0,
}) + ';RSSI=-84;SNR=9.5';

interface LogLine {
  id: number;
  raw: string;
  ok: boolean;
  msg: Key;
}

/**
 * Режим настоящего приёмника. Никаких моделей: показывается только то,
 * что пришло из последовательного порта (или вставлено вручную для проверки).
 */
export function LivePage() {
  const { t, lang } = useT();
  const [frames, setFrames] = useState<TelemetryFrame[]>([]);
  const [lines, setLines] = useState<LogLine[]>([]);
  const [bad, setBad] = useState(0);
  const [status, setStatus] = useState<'off' | 'on' | 'error'>('off');
  const [test, setTest] = useState(SAMPLE);
  const idRef = useRef(0);
  const sourceRef = useRef<SerialSource | null>(null);

  const onLine = useCallback((raw: string, res: ParseResult) => {
    setLines((old) => [{ id: ++idRef.current, raw, ok: res.ok, msg: (res.ok ? 'live.ok' : `live.err.${res.error}`) as Key }, ...old].slice(0, 60));
    if (res.ok) setFrames((old) => [...old, res.frame].slice(-20000));
    else setBad((b) => b + 1);
  }, []);

  useEffect(() => () => void sourceRef.current?.disconnect(), []);

  const connect = async () => {
    try {
      const src = new SerialSource(onLine);
      await src.connect();
      sourceRef.current = src;
      setStatus('on');
    } catch {
      setStatus('error');
    }
  };
  const disconnect = async () => {
    await sourceRef.current?.disconnect();
    sourceRef.current = null;
    setStatus('off');
  };

  const last = frames[frames.length - 1];
  const track = useMemo(
    () => frames.filter((f) => f.lat !== null && f.lon !== null).map((f) => [f.lat!, f.lon!] as [number, number]),
    [frames],
  );
  const rows = useMemo(
    () => frames.slice(-400).map((f) => ({ tMin: f.t / 60, alt: f.alt === null ? null : f.alt / 1000, tempExt: f.tempExt, tempInt: f.tempInt })),
    [frames],
  );
  /** Плитка с показанием приёмника: пока данных нет — прочерк без единицы измерения. */
  const cell = (label: string, x: number | null | undefined, d: number, unit: string, note?: string) => {
    const has = x !== null && x !== undefined;
    return <Tile label={label} value={has ? fmt(x, d, lang) : '—'} unit={has ? unit : undefined} note={note} />;
  };

  return (
    <div className="page live">
      {/* единственная рамка на вкладке: подключение приёмника */}
      <section className="panel wide live-connect">
        <div>
          <h2>{t('live.title')}</h2>
          <p className="lead">{t('live.intro')}</p>
        </div>
        <div className="live-action">
          <div className={`alert ${status === 'on' ? 'ok' : status === 'error' ? 'bad' : ''}`}>
            {status === 'on' ? `✓ ${t('live.connected')}` : status === 'error' ? `✕ ${t('live.error')}` : `• ${t('live.disconnected')}`}
          </div>
          {serialSupported() ? (
            status === 'on'
              ? <button className="btn big" onClick={disconnect}>{t('live.disconnect')}</button>
              : <button className="btn primary big" onClick={connect}>{t('live.connect')}</button>
          ) : (
            <div className="alert warn">! {t('live.unsupported')}</div>
          )}
        </div>
      </section>

      <section className="panel">
        <h2>{t('live.last')} <span className="badge live">{t('live.badge')}</span></h2>
        <div className="tiles">
          <Tile label={t('live.frames')} value={String(frames.length)} note={`${t('live.bad')}: ${bad}`} tone={bad ? 'warn' : undefined} />
          {cell(t('tile.link'), last?.rssi, 0, t('u.dbm'), last?.snr !== null && last?.snr !== undefined ? `SNR ${fmt(last.snr, 1, lang)} ${t('u.db')}` : undefined)}
          {cell(t('tile.altitude'), last?.alt, 0, t('u.m'))}
          {cell(t('tile.coords'), last?.lat, 4, '°', last?.lon !== null && last?.lon !== undefined ? `${fmt(last.lon, 4, lang)}°` : undefined)}
          {cell(t('tile.tempExt'), last?.tempExt, 1, '°C')}
          {cell(t('tile.pressure'), last?.pressure, 1, t('u.hpa'))}
          {cell(t('tile.humidity'), last?.humidity, 0, '%')}
          {cell(t('tile.tempInt'), last?.tempInt, 1, '°C')}
          {cell(t('tile.battery'), last?.vbat, 2, t('u.v'))}
        </div>
        <div className="btn-row">
          <button className="btn" disabled={!frames.length} onClick={() => downloadText('yrys_LIVE_packets.csv', framesToCsv(frames, 'LIVE'))}>
            {t('live.export')}
          </button>
          <button className="btn ghost" onClick={() => { setFrames([]); setLines([]); setBad(0); }}>{t('live.clear')}</button>
        </div>
        <h3>{t('live.log')}</h3>
        <ul className="serial-log">
          {lines.length === 0 && <li className="muted">—</li>}
          {lines.map((l) => (
            <li key={l.id} className={l.ok ? 'ok' : 'bad'}>
              <i>{l.ok ? '✓' : '✕'}</i><code>{l.raw}</code><em>{t(l.msg)}</em>
            </li>
          ))}
        </ul>
      </section>

      <section className="panel">
        <h2>{t('p.map')}</h2>
        <div className="live-map">
          <MapView live
            data={{ launch: track[0] ?? [51.0906, 71.4184], track, current: track[track.length - 1] ?? null }}
            fitKey={String(Math.floor(track.length / 20)) + (track.length > 0)}
          />
        </div>
        <LiveCharts rows={rows} />
      </section>

      <section className="panel wide live-how">
        <div>
          <h3>{t('live.steps')}</h3>
          <ol className="steps">
            <li>{t('live.step1')}</li>
            <li>{t('live.step2')}</li>
            <li>{t('live.step3')}</li>
          </ol>
        </div>
        <div>
          <h3>{t('live.format')}</h3>
          <code className="packet">$YRYS,seq,t,lat,lon,alt,tExt,press,hum,tInt,vbat,flags*CS;RSSI=…;SNR=…</code>
          <p className="muted">{t('live.fields')}</p>
        </div>
        <div>
          <h3>{t('live.test')}</h3>
          <p className="muted">{t('live.testHint')}</p>
          <textarea value={test} onChange={(e) => setTest(e.target.value)} rows={3} spellCheck={false} aria-label={t('live.test')} />
          <div className="btn-row">
            <button className="btn" onClick={() => test.split('\n').map((s) => s.trim()).filter(Boolean).forEach((s) => onLine(s, parseLine(s)))}>
              {t('live.parse')}
            </button>
            <button className="btn ghost" onClick={() => setTest(SAMPLE)}>{t('live.sample')}</button>
          </div>
        </div>
      </section>
    </div>
  );
}

function LiveCharts({ rows }: { rows: Record<string, number | null>[] }) {
  const { t } = useT();
  return (
    <>
      <TimeChart title={t('ch.altitude')} data={rows} digits={2} height={150} series={[{ key: 'alt', name: t('ch.altGps') }]} live />
      <TimeChart title={t('ch.temperature')} data={rows} digits={1} height={150} live
        series={[{ key: 'tempExt', name: t('ch.tempExt') }, { key: 'tempInt', name: t('ch.tempInt') }]} />
    </>
  );
}
