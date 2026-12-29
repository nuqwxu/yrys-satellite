import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { workPages } from '../content/workPages';
import { fmt, useT, type Key } from '../i18n';
import { downloadText, framesToCsv } from '../sim/report';
import { encodeFrame, parseLine, type ParseResult, type TelemetryFrame } from '../telemetry/protocol';
import { SerialSource, serialSupported } from '../telemetry/serialSource';
import { MapView, TimeChart } from './Lazy';
import { Tile } from './Tile';
import './pages/live.css';

const SAMPLE = encodeFrame({
  seq: 42, t: 210, lat: 51.0931, lon: 71.4412, alt: 1320, tempExt: 8.4, pressure: 861.2, humidity: 47.5,
  tempInt: 19.1, vbat: 4.12, flags: 0,
}) + ';RSSI=-84;SNR=9.5';

type Source = 'LIVE' | 'TEST';
type IncomingLine = { raw: string; result: ParseResult };
type LogLine = IncomingLine & { id: number };
type Stream = { frames: TelemetryFrame[]; lines: LogLine[]; bad: number; nextId: number };
type ReceiverState = Record<Source, Stream>;
type ReceiverAction = { source: Source; lines: IncomingLine[] } | { source: Source; clear: true };

const emptyStream = (): Stream => ({ frames: [], lines: [], bad: 0, nextId: 0 });
export const initialReceiverState: ReceiverState = { LIVE: emptyStream(), TEST: emptyStream() };

export function updateReceiver(state: ReceiverState, action: ReceiverAction): ReceiverState {
  if ('clear' in action) return { ...state, [action.source]: emptyStream() };
  if (action.lines.length === 0) return state;
  const previous = state[action.source];
  const frames = [...previous.frames];
  let bad = previous.bad;
  const lines = action.lines.map((line, i) => {
    if (line.result.ok) frames.push(line.result.frame);
    else bad++;
    return { ...line, id: previous.nextId + i };
  });
  return {
    ...state,
    [action.source]: {
      frames: frames.slice(-20000),
      lines: [...lines.reverse(), ...previous.lines].slice(0, 60),
      bad,
      nextId: previous.nextId + lines.length,
    },
  };
}

export function testPacketLines(input: string): IncomingLine[] {
  return input.split('\n').map((line) => line.trim()).filter(Boolean).map((raw) => ({ raw, result: parseLine(raw) }));
}

export function receiverExport(state: ReceiverState, source: Source) {
  const frames = state[source].frames;
  // Формат столбцов общий с отчётом. Для проверки меняется только метка собственного потока.
  const csv = source === 'LIVE'
    ? framesToCsv(frames, 'LIVE')
    : framesToCsv(frames, 'SIMULATION').replace(/^SIMULATION,/gm, 'TEST,');
  return { name: `yrys_${source}_packets.csv`, csv };
}

export function LivePage() {
  const { t, lang } = useT();
  const copy = workPages[lang];
  const [streams, dispatch] = useReducer(updateReceiver, initialReceiverState);
  const [status, setStatus] = useState<'off' | 'opening' | 'on' | 'closing' | 'error'>('off');
  const [test, setTest] = useState(SAMPLE);
  const sourceRef = useRef<{ source: SerialSource; opened: boolean } | null>(null);
  const testInput = useRef<HTMLTextAreaElement>(null);

  useEffect(() => () => {
    const connection = sourceRef.current;
    sourceRef.current = null;
    // Если браузер ещё открывает порт, connect закроет его по завершении.
    if (connection?.opened) void connection.source.disconnect();
  }, []);

  const connect = async () => {
    if (sourceRef.current) return;
    const source = new SerialSource((raw, result) => {
      if (sourceRef.current?.source === source) dispatch({ source: 'LIVE', lines: [{ raw, result }] });
    });
    const connection = { source, opened: false };
    sourceRef.current = connection;
    setStatus('opening');
    try {
      await source.connect();
      connection.opened = true;
      if (sourceRef.current === connection) setStatus('on');
      else await source.disconnect();
    } catch {
      if (sourceRef.current === connection) {
        sourceRef.current = null;
        setStatus('error');
      }
      await source.disconnect();
    }
  };

  const disconnect = async () => {
    const connection = sourceRef.current;
    setStatus('closing');
    await connection?.source.disconnect();
    if (sourceRef.current === connection) {
      sourceRef.current = null;
      setStatus('off');
    }
  };

  const { frames } = streams.LIVE;
  const track = useMemo(() => frames.flatMap(({ lat, lon }) =>
    lat === null || lon === null ? [] : [[lat, lon] as [number, number]]), [frames]);
  const supported = serialSupported();
  const statusText = {
    off: t('live.disconnected'),
    opening: copy.connecting,
    on: frames.length ? copy.receiving : t('live.connected'),
    closing: copy.disconnecting,
    error: t('live.error'),
  }[status];

  const streamActions = (source: Source) => ({
    onExport: () => {
      const { name, csv } = receiverExport(streams, source);
      downloadText(name, csv);
    },
    onClear: () => dispatch({ source, clear: true }),
  });

  return (
    <div className="page live-work">
      <section className="receiver-control dark" aria-labelledby="receiver-status">
        <div className="receiver-control-main">
          <span>LIVE</span>
          <h2 id="receiver-status"><span role="status">{statusText}</span></h2>
          {supported && (
            <button className={status === 'on' || status === 'closing' ? 'btn' : 'btn primary'}
              disabled={status === 'opening' || status === 'closing'}
              onClick={status === 'on' ? disconnect : connect}>
              {t(status === 'on' || status === 'closing' ? 'live.disconnect' : 'live.connect')}
            </button>
          )}
          <button className="btn ghost" onClick={() => testInput.current?.focus()}>{t('live.test')}</button>
          {!supported && <p>{t('live.unsupported')}</p>}
        </div>
        <p>{t('live.intro')}</p>
      </section>

      <section className="receiver-band" aria-labelledby="receiver-live">
        <div className="receiver-heading"><h2 id="receiver-live">{copy.receiver}</h2><b>LIVE</b></div>
        <ReceiverReadings stream={streams.LIVE} source="LIVE" {...streamActions('LIVE')} />
        {frames.length > 0 && (
          <>
            <h3>{t('p.map')}</h3>
            {track.length ? (
              <div className="live-map">
                <MapView live data={{ launch: track[0], track, current: track.at(-1) }} fitKey={String(Math.ceil(track.length / 20))} />
              </div>
            ) : <p className="muted">{copy.noPosition}</p>}
            {frames.length > 1 && <ReceiverCharts frames={frames} />}
          </>
        )}
      </section>

      <section className="receiver-band receiver-test" aria-labelledby="receiver-test">
        <div className="receiver-heading"><h2 id="receiver-test">{copy.test}</h2><b>TEST</b></div>
        <p className="muted" id="receiver-test-hint">{copy.testHint}</p>
        <form onSubmit={(e) => {
          e.preventDefault();
          dispatch({ source: 'TEST', lines: testPacketLines(test) });
        }}>
          <textarea ref={testInput} value={test} onChange={(e) => setTest(e.target.value)} rows={3} spellCheck={false}
            aria-labelledby="receiver-test" aria-describedby="receiver-test-hint" />
          <div className="btn-row">
            <button className="btn" type="submit" disabled={!test.trim()}>{t('live.parse')}</button>
            <button className="btn ghost" type="button" onClick={() => setTest(SAMPLE)}>{t('live.sample')}</button>
          </div>
        </form>
        <ReceiverReadings stream={streams.TEST} source="TEST" {...streamActions('TEST')} />
      </section>

      <section className="receiver-band">
        <details className="more">
          <summary>{t('live.format')}</summary>
          <code className="packet">$YRYS,seq,t,lat,lon,alt,tExt,press,hum,tInt,vbat,flags*CS;RSSI=…;SNR=…</code>
          <p className="muted">{t('live.fields')}</p>
        </details>
        <details className="more">
          <summary>{t('live.steps')}</summary>
          <ol className="steps">
            <li>{t('live.step1')}</li>
            <li>{t('live.step2')}</li>
            <li>{t('live.step3')}</li>
          </ol>
        </details>
      </section>
    </div>
  );
}

function ReceiverReadings({ stream, source, onExport, onClear }: {
  stream: Stream; source: Source; onExport: () => void; onClear: () => void;
}) {
  const { t, lang } = useT();
  const copy = workPages[lang];
  const { frames, lines, bad } = stream;
  const last = frames.at(-1);
  const live = source === 'LIVE';
  const v = (value: number | null | undefined, digits: number) => value == null ? '—' : fmt(value, digits, lang);
  return (
    <>
      {!last && <p className="receiver-wait">{live ? copy.liveEmpty : copy.testEmpty}</p>}
      {last && <>
        <h3>{t('live.last')}</h3>
        <div className="receiver-readings">
          <Tile label={t('tile.altitude')} value={v(last?.alt, 0)} unit={t('u.m')} />
          <Tile label={live ? t('live.frames') : copy.testCount} value={v(frames.length, 0)} note={`${t('live.bad')}: ${bad}`} />
          <Tile label={t('tile.link')} value={v(last?.rssi, 0)} unit={t('u.dbm')} note={`SNR ${v(last?.snr, 1)} ${t('u.db')}`} />
          <Tile label={t('tile.coords')} value={last?.lat == null ? '—' : `${v(last.lat, 4)}°`} note={last?.lon == null ? '—' : `${v(last.lon, 4)}°`} />
          <Tile label={t('tile.tempExt')} value={v(last?.tempExt, 1)} unit="°C" />
          <Tile label={t('tile.pressure')} value={v(last?.pressure, 1)} unit={t('u.hpa')} />
          <Tile label={t('tile.humidity')} value={v(last?.humidity, 0)} unit="%" />
          <Tile label={t('tile.tempInt')} value={v(last?.tempInt, 1)} unit="°C" />
          <Tile label={t('tile.battery')} value={v(last?.vbat, 2)} unit={t('u.v')} />
        </div>
      </>}
      {lines.length > 0 && <>
        <div className="btn-row">
          <button className="btn" disabled={!frames.length} onClick={onExport}>{live ? t('live.export') : copy.testExport}</button>
          <button className="btn ghost" onClick={onClear}>{t('live.clear')}</button>
        </div>
        <h3 id={`receiver-log-${source}`}>{live ? t('live.log') : copy.testLog}</h3>
        <ul className="serial-log" tabIndex={0} aria-labelledby={`receiver-log-${source}`}>
          {lines.map(({ id, raw, result }) => (
            <li key={id} className={result.ok ? 'ok' : 'bad'}>
              <i aria-hidden="true">{result.ok ? '✓' : '✕'}</i><code>{raw}</code>
              <em>{result.ok ? (live ? t('live.ok') : copy.parsed) : t(`live.err.${result.error}` as Key)}</em>
            </li>
          ))}
        </ul>
      </>}
    </>
  );
}

function ReceiverCharts({ frames }: { frames: TelemetryFrame[] }) {
  const { t } = useT();
  const rows = useMemo(() => frames.slice(-400).map((f) => ({
    tMin: f.t / 60, alt: f.alt === null ? null : f.alt / 1000, tempExt: f.tempExt, tempInt: f.tempInt,
  })), [frames]);
  return (
    <div className="receiver-charts">
      <TimeChart title={t('ch.altitude')} data={rows} digits={2} height={180} series={[{ key: 'alt', name: t('ch.altGps') }]} live />
      <TimeChart title={t('ch.temperature')} data={rows} digits={1} height={180} live
        series={[{ key: 'tempExt', name: t('ch.tempExt') }, { key: 'tempInt', name: t('ch.tempInt'), dashed: true }]} />
    </div>
  );
}
