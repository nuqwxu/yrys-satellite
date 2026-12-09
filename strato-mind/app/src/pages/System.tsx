import { useCallback, useEffect, useState } from 'react';
import { Plug, PlugZap, RefreshCw, Square, Circle } from 'lucide-react';
import { useStore, useT } from '../store/store';
import { api, mixedContentBlocked, serverBase } from '../sources/api';
import { live, setMode } from '../sources/controller';
import type { LogEntry } from '../core/types';
import { fmtAge, fmtTime, useNow } from '../lib/hooks';
import { PageHeader, Panel, StatusPill, type Status } from '../components/ui';

interface Port { device: string; description: string; chip: string | null; likely_esp32: boolean }

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return <><dt className="text-ink-3">{k}</dt><dd className="num text-right">{v}</dd></>;
}

export default function SystemPage() {
  const t = useT();
  const mode = useStore((s) => s.mode);
  const link = useStore((s) => s.link);
  const logs = useStore((s) => s.logs);
  const lang = useStore((s) => s.settings.lang);
  const serverUrl = useStore((s) => s.settings.serverUrl);
  const setSettings = useStore((s) => s.setSettings);
  const now = useNow(1000);
  const [addr, setAddr] = useState(serverUrl);
  const [ports, setPorts] = useState<Port[] | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [port, setPort] = useState('');
  const [baud, setBaud] = useState(115200);
  const [serverLogs, setServerLogs] = useState<LogEntry[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [expName, setExpName] = useState('');
  const h = link.health;
  const online = link.ws === 'open';

  const loadPorts = useCallback(async () => {
    setErr(null);
    try {
      const r = await api<{ ports: Port[]; hint: string | null }>('/api/ports');
      setPorts(r.ports); setHint(r.hint);
      setPort((p) => p || r.ports.find((x) => x.likely_esp32)?.device || r.ports[0]?.device || '');
    } catch (e) { setPorts(null); setErr((e as Error).message); }
  }, []);
  const loadLogs = useCallback(async () => {
    try {
      const r = await api<{ at: number; level: LogEntry['level']; source: string; message: string }[]>('/api/errors?limit=100');
      setServerLogs(r.map((x) => ({ ...x, at: x.at * 1000, source: `SERVER/${x.source}` })));
    } catch { /* сервер недоступен */ }
  }, []);
  useEffect(() => { if (online) { void loadPorts(); void loadLogs(); } }, [online, loadPorts, loadLogs]);
  useEffect(() => { if (h?.serial.port) setPort(h.serial.port); }, [h?.serial.port]);

  const call = async (fn: () => Promise<unknown>) => {
    setErr(null);
    try { await fn(); await live.refreshHealth(); void loadLogs(); } catch (e) { setErr((e as Error).message); }
  };

  const wsStatus: { s: Status; ru: string; en: string } =
    link.ws === 'open' ? { s: 'ok', ru: 'Подключено', en: 'Connected' }
      : link.ws === 'connecting' ? { s: 'warn', ru: 'Подключение…', en: 'Connecting…' }
        : link.ws === 'blocked' ? { s: 'bad', ru: 'Заблокировано браузером', en: 'Blocked by browser' }
          : link.ws === 'idle' ? { s: 'off', ru: 'Не используется (не LIVE LAB)', en: 'Idle (not LIVE LAB)' }
            : { s: 'bad', ru: 'Нет связи', en: 'Offline' };
  const serial = h?.serial;
  const serialStatus: { s: Status; ru: string; en: string } = !serial ? { s: 'off', ru: 'Неизвестно', en: 'Unknown' }
    : serial.state === 'connected' ? { s: 'ok', ru: 'Порт открыт, данные идут', en: 'Port open, data flowing' }
      : serial.state === 'waiting' ? { s: 'stale', ru: 'Порт открыт, данных нет', en: 'Port open, no data' }
        : serial.state === 'connecting' ? { s: 'warn', ru: 'Открытие порта…', en: 'Opening port…' }
          : serial.state === 'error' ? { s: 'bad', ru: 'Ошибка порта', en: 'Port error' }
            : { s: 'off', ru: 'ESP32 не подключена', en: 'ESP32 not connected' };
  const lastPkt = h?.stats.last_packet_at ? h.stats.last_packet_at * 1000 - link.clockOffset : null;
  const allLogs = [...logs, ...serverLogs].sort((a, b) => b.at - a.at).slice(0, 200);

  return (
    <>
      <PageHeader title={t('Состояние системы', 'System status')}
        sub={t('Цепочка: спутник ESP32 → Wi-Fi → наземная ESP32 → USB → сервер на ноутбуке → Wi-Fi → это приложение.', 'Chain: satellite ESP32 → Wi-Fi → ground ESP32 → USB → laptop server → Wi-Fi → this app.')}
        right={mode !== 'live' && <button className="btn btn-primary btn-sm" onClick={() => setMode('live')}>{t('Перейти в LIVE LAB', 'Switch to LIVE LAB')}</button>} />
      {err && <div className="mb-3 rounded-lg border border-bad/40 bg-bad/10 px-3 py-2 text-sm text-bad">{err}</div>}

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <Panel title={t('Сервер наземной станции', 'Ground server')} right={<StatusPill status={wsStatus.s} label={t(wsStatus.ru, wsStatus.en)} />}>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setSettings({ serverUrl: addr.trim() }); if (mode === 'live') live.connect(); else setMode('live'); }}>
            <input className="input flex-1" value={addr} onChange={(e) => setAddr(e.target.value)} placeholder={t('напр. 192.168.1.5:8000 (пусто — авто)', 'e.g. 192.168.1.5:8000 (empty — auto)')} inputMode="url" autoCapitalize="off" autoCorrect="off" />
            <button className="btn btn-primary" type="submit">{t('Подключить', 'Connect')}</button>
          </form>
          <div className="mt-2 text-xs text-ink-3">{t('Используется', 'Using')}: <span className="num text-ink-2">{serverBase() || '—'}</span>{h?.server.lan.length ? <> · {t('адреса ноутбука', 'laptop addresses')}: <span className="num text-ink-2">{h.server.lan.map((ip) => `${ip}:8000`).join(', ')}</span></> : null}</div>
          {link.ws === 'blocked' || mixedContentBlocked() || (link.detail === 'no-address' && location.protocol === 'https:') ? (
            <p className="mt-3 rounded-lg bg-bad/10 p-3 text-xs leading-relaxed text-ink-2">{t('Эта страница открыта по HTTPS (например, GitHub Pages), а сервер ноутбука работает по HTTP — браузер запрещает такое соединение. Решения: установите приложение на телефон (APK/iOS) или откройте в браузере адрес сервера, например http://192.168.1.5:8000 — сервер сам раздаёт это приложение.', 'This page is served over HTTPS (e.g. GitHub Pages) while the laptop server uses HTTP — the browser forbids that. Fix: install the phone app (APK/iOS) or open the server address in the browser, e.g. http://192.168.1.5:8000 — the server hosts this app itself.')}</p>
          ) : link.ws === 'closed' ? (
            <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-ink-2">
              <li>{t('Сервер запущен? На ноутбуке: python -m app (см. README).', 'Is the server running? On the laptop: python -m app (see README).')}</li>
              <li>{t('Телефон и ноутбук в одной Wi-Fi сети? Школьные сети часто блокируют устройства друг от друга — используйте точку доступа телефона.', 'Phone and laptop on the same Wi-Fi? School networks often isolate devices — use a phone hotspot.')}</li>
              <li>{t('Брандмауэр Windows/macOS должен разрешать Python входящие соединения на порт 8000.', 'Windows/macOS firewall must allow Python incoming connections on port 8000.')}</li>
              <li>{t('Приложение переподключается автоматически', 'The app reconnects automatically')}{link.detail?.startsWith('retry') ? ` (${link.detail})` : ''}.</li>
            </ul>
          ) : null}
          {h && <dl className="mt-3 grid grid-cols-2 gap-y-1.5 text-sm">
            <Row k={t('Версия сервера', 'Server version')} v={`${h.server.version} · protocol v${h.server.protocol}`} />
            <Row k={t('Задержка доставки', 'Delivery delay')} v={link.delayMs == null ? '—' : `${(link.delayMs / 1000).toFixed(1)} ${t('с', 's')}`} />
            <Row k={t('Последнее сообщение сервера', 'Last server message')} v={link.lastMessageAt ? fmtAge((now - link.lastMessageAt) / 1000, lang) : '—'} />
          </dl>}
        </Panel>

        <Panel title={t('USB-порт наземной ESP32', 'Ground ESP32 USB port')} right={<StatusPill status={serialStatus.s} label={t(serialStatus.ru, serialStatus.en)} />}>
          <div className="flex flex-wrap gap-2">
            <select className="input min-w-0 flex-1" value={port} onChange={(e) => setPort(e.target.value)} disabled={!online}>
              {!ports?.length && <option value="">{online ? t('порты не найдены', 'no ports found') : t('нет связи с сервером', 'server offline')}</option>}
              {serial?.port && !ports?.some((p) => p.device === serial.port) && <option value={serial.port}>{serial.port}</option>}
              {ports?.map((p) => <option key={p.device} value={p.device}>{p.device}{p.chip ? ` — ${p.chip}` : ''}{p.likely_esp32 ? ' ★' : ''}</option>)}
            </select>
            <select className="input w-28" value={baud} onChange={(e) => setBaud(Number(e.target.value))} disabled={!online}>
              {[9600, 57600, 115200, 230400, 460800].map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
            <button className="btn btn-sm h-9" onClick={loadPorts} disabled={!online} aria-label="refresh ports"><RefreshCw size={14} /></button>
          </div>
          <div className="mt-2 flex gap-2">
            <button className="btn btn-primary btn-sm" disabled={!online || !port} onClick={() => call(() => api('/api/serial/connect', { method: 'POST', body: JSON.stringify({ port, baud }) }))}><PlugZap size={14} />{t('Подключить', 'Connect')}</button>
            <button className="btn btn-sm" disabled={!online || serial?.state === 'disconnected'} onClick={() => call(() => api('/api/serial/disconnect', { method: 'POST' }))}><Plug size={14} />{t('Отключить', 'Disconnect')}</button>
          </div>
          {hint && serial?.state !== 'connected' && serial?.state !== 'waiting' && <p className="mt-3 rounded-lg bg-warn/10 p-3 text-xs leading-relaxed text-ink-2">{hint}</p>}
          {serial?.detail && <p className="mt-2 text-xs text-ink-2">{serial.detail}</p>}
          {serial && <dl className="mt-3 grid grid-cols-2 gap-y-1.5 text-sm">
            <Row k={t('Порт', 'Port')} v={serial.port ?? '—'} />
            <Row k={t('Получено байт', 'Bytes in')} v={serial.bytes_in} />
            <Row k={t('Последний пакет', 'Last packet')} v={lastPkt ? `${fmtTime(lastPkt)} · ${fmtAge((now - lastPkt) / 1000, lang)}` : '—'} />
            {link.station && <Row k={t('Наземная станция', 'Ground station')} v={<span className="text-xs">{link.station}</span>} />}
          </dl>}
        </Panel>

        <Panel title={t('Приём пакетов и запись', 'Packets and recording')}>
          {h ? <>
            <dl className="grid grid-cols-2 gap-y-1.5 text-sm">
              <Row k={t('Принято', 'Accepted')} v={h.stats.ok} />
              <Row k={t('Повреждено (контр. сумма, JSON)', 'Corrupted (checksum, JSON)')} v={<span className={h.stats.corrupt ? 'text-warn' : ''}>{h.stats.corrupt}</span>} />
              <Row k={t('Повторы (отброшены)', 'Duplicates (dropped)')} v={h.stats.duplicates} />
              <Row k={t('Потеряно пакетов', 'Lost packets')} v={`${h.stats.lost} (${h.stats.gaps} ${t('разрывов', 'gaps')})`} />
              <Row k={t('Не сохранено в БД', 'Not stored in DB')} v={<span className={h.stats.not_stored ? 'text-bad' : ''}>{h.stats.not_stored}</span>} />
              <Row k={t('Текущий эксперимент', 'Current experiment')} v={h.experiment_id ? `#${h.experiment_id}` : t('нет', 'none')} />
            </dl>
            <div className="mt-3 flex flex-wrap gap-2">
              <input className="input min-w-0 flex-1" value={expName} onChange={(e) => setExpName(e.target.value)} placeholder={t('Название эксперимента', 'Experiment name')} />
              <button className="btn btn-sm h-9" onClick={() => call(() => api('/api/experiments/start', { method: 'POST', body: JSON.stringify({ name: expName || null }) }))}><Circle size={14} className="text-bad" />{t('Новый эксперимент', 'New experiment')}</button>
              <button className="btn btn-sm h-9" disabled={!h.experiment_id} onClick={() => call(() => api('/api/experiments/stop', { method: 'POST' }))}><Square size={14} />{t('Остановить запись', 'Stop recording')}</button>
            </div>
            <p className="mt-2 text-xs text-ink-3">{t('Первый пакет после подключения автоматически начинает новый эксперимент.', 'The first packet after connecting starts a new experiment automatically.')}</p>
          </> : <p className="text-sm text-ink-3">{t('Нет данных от сервера.', 'No data from server.')}</p>}
        </Panel>

        <Panel title={t('База данных', 'Database')} right={h && <StatusPill status={h.database.ok ? 'ok' : 'bad'} label={h.database.ok ? t('Доступна', 'Available') : t('Недоступна', 'Unavailable')} />}>
          {h ? <dl className="grid grid-cols-2 gap-y-1.5 text-sm">
            <Row k={t('Файл', 'File')} v={<span className="break-all text-xs">{h.database.path}</span>} />
            <Row k={t('Экспериментов', 'Experiments')} v={h.database.experiments ?? '—'} />
            <Row k={t('Измерений', 'Measurements')} v={h.database.measurements ?? '—'} />
            <Row k={t('Размер', 'Size')} v={h.database.size_bytes ? `${(h.database.size_bytes / 1048576).toFixed(2)} MB` : '—'} />
            <Row k={t('Ждут записи (в памяти)', 'Pending (in memory)')} v={<span className={h.database.pending ? 'text-warn' : ''}>{h.database.pending}</span>} />
            {h.database.error && <Row k={t('Ошибка', 'Error')} v={<span className="text-xs text-bad">{h.database.error}</span>} />}
          </dl> : <p className="text-sm text-ink-3">{t('Нет данных от сервера.', 'No data from server.')}</p>}
          <p className="mt-2 text-xs text-ink-3">{t('Если база недоступна (диск заполнен, файл заблокирован), сервер держит до 5000 измерений в памяти и дописывает их, когда база снова доступна.', 'If the database is unavailable (disk full, file locked), the server keeps up to 5000 measurements in memory and writes them once it recovers.')}</p>
        </Panel>
      </div>

      <Panel className="mt-3" title={t('Журнал событий и ошибок', 'Event and error log')} right={<button className="btn btn-sm" onClick={loadLogs}><RefreshCw size={14} /></button>}>
        {allLogs.length === 0 ? <p className="py-4 text-center text-sm text-ink-3">{t('Пусто', 'Empty')}</p> : (
          <ul className="scroll-thin num max-h-96 overflow-y-auto text-xs">
            {allLogs.map((l, i) => (
              <li key={i} className="flex gap-3 border-b border-line/50 py-1.5">
                <span className="shrink-0 text-ink-3">{fmtTime(l.at)}</span>
                <span className={`w-14 shrink-0 font-semibold ${l.level === 'error' ? 'text-bad' : l.level === 'warning' ? 'text-warn' : 'text-ink-3'}`}>{l.level}</span>
                <span className="w-28 shrink-0 truncate text-ink-2">{l.source}</span>
                <span className="min-w-0 break-words text-ink">{l.message}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
