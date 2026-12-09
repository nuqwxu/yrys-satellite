import { useMemo } from 'react';
import { Download } from 'lucide-react';
import type { Sim } from '../hooks/useSimulation';
import { fmt, fmtTime, useT, type Key } from '../i18n';
import { engineDataset } from '../sim/dataset';
import type { LogEntry } from '../sim/engine';
import { downloadText, sdLogToCsv } from '../sim/report';
import { FLAG } from '../telemetry/protocol';

type Tone = 'ok' | 'warn' | 'bad';
const MILESTONES = new Set(['ev.launch', 'ev.tropopause', 'ev.burst', 'ev.parachute', 'ev.landed']);
const stamp = () => new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');

/**
 * Скорость падения температуры с высотой (°C/км) по показаниям датчика на подъёме до 11 км — наклон прямой
 * по методу наименьших квадратов. Замеры вне паспортного диапазона BME280 не берём. null, пока набрано меньше 3 км.
 */
function lapseRate(log: LogEntry[]): number | null {
  let n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0, lo = Infinity, hi = -Infinity;
  for (const e of log) {
    if (e.phase !== 'ascent' || e.mAlt === null || e.mTempExt === null || e.mAlt > 11000 || e.flags & FLAG.TEMP_OUT_OF_RANGE) continue;
    const x = e.mAlt / 1000;
    n++; sx += x; sy += e.mTempExt; sxx += x * x; sxy += x * e.mTempExt;
    lo = Math.min(lo, x); hi = Math.max(hi, x);
  }
  if (n < 10 || hi - lo < 3) return null;
  const slope = (n * sxy - sx * sy) / (n * sxx - sx * sx);
  return -slope;
}

/**
 * Нижний ряд «Полёта»: хронология миссии, состояние оборудования, научная сводка и экспорт.
 * Всё считается из того же журнала симуляции, что и плитки с графиками.
 */
export function FlightInsights({ sim }: { sim: Sim }) {
  const { t, lang } = useT();
  const { engine, version } = sim;
  const { counters: c, faults, battery, link } = engine;
  const last = engine.last;
  const flags = last?.flags ?? 0;

  const science = useMemo(() => {
    let minT: number | null = null, minP: number | null = null, maxGps: number | null = null;
    for (const e of engine.log) {
      if (e.mTempExt !== null && (minT === null || e.mTempExt < minT)) minT = e.mTempExt;
      if (e.mPress !== null && (minP === null || e.mPress < minP)) minP = e.mPress;
      if (e.mAlt !== null && (maxGps === null || e.mAlt > maxGps)) maxGps = e.mAlt;
    }
    const climbM = (c.burstAlt ?? c.maxAlt) - engine.cfg.groundElevation;
    const climbS = c.burstTime ?? (engine.phase === 'ascent' ? engine.t : 0);
    return { minT, minP, maxGps, rate: climbS > 0 ? climbM / climbS : null, lapse: lapseRate(engine.log) };
  }, [engine, version]); // eslint-disable-line react-hooks/exhaustive-deps

  // состояние каждого модуля: без питания молчат все, дальше — отказы, которые включили на «Системах», и условия полёта
  const off = !battery.alive;
  const hw: { name: string; role: Key; tone: Tone; note: Key }[] = [
    { name: 'ESP32', role: 'fi.hw.cpu', ...(off ? bad('fi.hw.noPower') : ok()) },
    // в стратосфере BME280 исправен, но работает за пределами паспорта (давление < 300 гПа, температура < −40 °C):
    // это не поломка, поэтому статус «в норме», а пониженная точность — пометкой под названием
    {
      name: 'BME280', role: flags & (FLAG.TEMP_OUT_OF_RANGE | FLAG.PRESS_OUT_OF_RANGE) ? 'fi.hw.outLow' : 'fi.hw.out',
      ...(off ? bad('fi.hw.noPower') : faults.bme ? bad('fi.hw.fault') : ok()),
    },
    { name: 'DS18B20', role: 'fi.hw.in', ...(off ? bad('fi.hw.noPower') : faults.ds ? bad('fi.hw.fault') : ok()) },
    { name: 'GPS NEO-6M', role: 'fi.hw.gps', ...(off ? bad('fi.hw.noPower') : faults.gps ? bad('fi.hw.fault') : ok()) },
    { name: 'LoRa SX1278', role: 'fi.hw.radio', ...(off ? bad('fi.hw.noPower') : faults.radio ? bad('fi.hw.fault') : !link.inSight ? warn('fi.hw.horizon') : link.per >= 0.5 ? warn('fi.hw.weak') : ok()) },
    { name: 'MicroSD', role: 'fi.hw.sd', ...(off ? bad('fi.hw.noPower') : faults.sd ? bad('fi.hw.fault') : ok()) },
    { name: 'Li-ion 18650', role: 'fi.hw.power', ...(off ? bad('fi.hw.noPower') : battery.soc < 0.2 ? warn('fi.hw.low') : ok()) },
  ];

  const events = engine.events.slice(-8);
  const n = (v: number | null, d: number) => (v === null ? '—' : fmt(v, d, lang));
  const delivery = c.packetsSent ? (c.packetsReceived / c.packetsSent) * 100 : null;

  return (
    <section className="panel p-insights" aria-label={t('fi.science')}>
      <div className="ins-col">
        <h2>{t('fi.timeline')}</h2>
        <ol className="timeline">
          {events.map((e, i) => (
            <li key={`${e.t}-${e.key}-${i}`} className={`tl-${e.level} ${MILESTONES.has(e.key) ? 'is-mile' : ''}`}>
              <time>T+{fmtTime(e.t)}</time>
              <span>{t(e.key as Key, { v: (e.value ?? '').replace('.', lang === 'ru' ? ',' : '.') })}</span>
            </li>
          ))}
        </ol>
        <a className="link" href="#systems">{t('fi.timelineAll')} →</a>
      </div>

      <div className="ins-col">
        <h2>{t('fi.hw')}</h2>
        <ul className="hw-list">
          {hw.map((h) => (
            <li key={h.name} className={`hw-${h.tone}`}>
              <i aria-hidden="true" />
              <b>{h.name}</b>
              <span className="hw-role">{t(h.role)}</span>
              <span className="hw-state">{t(h.note)}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="ins-col">
        <h2>{t('fi.science')}</h2>
        <dl className="sci">
          <div><dd>{n(science.maxGps === null ? null : science.maxGps / 1000, 2)}<small>{t('u.km')}</small></dd><dt>{t('fi.maxAlt')}</dt></div>
          <div><dd>{n(science.rate, 1)}<small>{t('u.ms')}</small></dd><dt>{t('fi.rate')}</dt></div>
          <div>
            <dd>{n(science.lapse, 1)}<small>{t('u.ckm')}</small></dd>
            <dt>{t('fi.lapse')}<br /><span className="muted">{science.lapse === null ? t('fi.lapseWait') : t('fi.lapseRef')}</span></dt>
          </div>
          <div><dd>{n(science.minT, 1)}<small>°C</small></dd><dt>{t('fi.minT')}</dt></div>
          <div><dd>{n(science.minP, 1)}<small>{t('u.hpa')}</small></dd><dt>{t('fi.minP')}</dt></div>
          <div><dd>{n(delivery, 0)}<small>%</small></dd><dt>{t('fi.delivery')}</dt></div>
        </dl>

        <h2 className="sub">{t('fi.export')}</h2>
        <div className="btn-row">
          <button className="btn" onClick={() => downloadText(`yrys_SIMULATION_sd_${stamp()}.csv`, sdLogToCsv(engine.log))} disabled={engine.log.length === 0}>
            <Download size={16} aria-hidden="true" />{t('fi.csv')}
          </button>
          <button className="btn" onClick={() => downloadText(`yrys_SIMULATION_dataset_${stamp()}.json`, JSON.stringify(engineDataset(engine), null, 1), 'application/json')} disabled={engine.log.length === 0}>
            <Download size={16} aria-hidden="true" />{t('fi.json')}
          </button>
        </div>
        <p className="muted fine">{t('fi.exportNote')}</p>
      </div>
    </section>
  );
}

const ok = () => ({ tone: 'ok' as Tone, note: 'fi.hw.ok' as Key });
const warn = (note: Key) => ({ tone: 'warn' as Tone, note });
const bad = (note: Key) => ({ tone: 'bad' as Tone, note });
