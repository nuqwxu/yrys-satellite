import { useMemo, type ReactNode } from 'react';
import { Gauge, Play, Radio } from 'lucide-react';
import { useData, useStore, useT } from '../store/store';
import { accelMagnitude, baroAltitude, dewPoint, tilt } from '../core/derived';
import { SENSORS, type SensorId } from '../core/sensors';
import { fmt } from '../core/units';
import type { FieldKey, Measurement } from '../core/types';
import { fmtAge, fmtTime, useGetter, useLast, useStale, useUnits } from '../lib/hooks';
import { Empty, OriginTag, PageHeader, Panel, SensorHint, SourceChip, StatusPill, type Status } from '../components/ui';
import { Sparkline } from '../components/Charts';
import { sim } from '../sources/controller';

const SENSOR_KEYS: Record<string, FieldKey[]> = { bme280: ['t_bme', 'rh', 'p'], mpu6050: ['ax', 'ay', 'az'], bh1750: ['lux'], ds18b20: ['t_ds'], gps: ['lat', 'lon'] };
const ERR_CODE: Record<SensorId, string> = { bme280: 'bme280', mpu6050: 'mpu6050', bh1750: 'bh1750', ds18b20: 'ds18b20', ds3231: 'ds3231', sd: 'sd', gps: 'gps' };

/** Состояние поля в последнем пакете */
export function fieldStatus(last: Measurement | null, keys: FieldKey[], stale: boolean): { s: Status; ru: string; en: string } {
  if (!last) return { s: 'off', ru: 'Нет данных', en: 'No data' };
  const flags = keys.map((k) => last.flags[k]);
  if (keys.every((k) => last.values[k] === undefined)) return { s: 'off', ru: 'Не передаётся', en: 'Not sent' };
  if (flags.includes('missing') || keys.every((k) => last.values[k] == null && last.flags[k] !== 'invalid')) return { s: 'bad', ru: 'Датчик не отвечает', en: 'No response' };
  if (flags.includes('invalid')) return { s: 'bad', ru: 'Некорректно', en: 'Invalid' };
  if (stale) return { s: 'stale', ru: 'Устарело', en: 'Stale' };
  if (flags.includes('out_of_spec')) return { s: 'warn', ru: 'Вне паспорта', en: 'Out of spec' };
  return { s: 'ok', ru: 'Норма', en: 'OK' };
}

function MetricCard({ title, sensor, hint, value, unit, status, sub, spark, kind = 'measured', origin, stale }: {
  title: string; sensor?: SensorId; hint?: ReactNode; value: string; unit: string; status: { s: Status; ru: string; en: string };
  sub?: ReactNode; spark?: { t: number; v: number | null }[]; kind?: 'measured' | 'calculated'; origin?: Measurement['origin']; stale: boolean;
}) {
  const t = useT();
  return (
    <section className="panel fade-in flex flex-col p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-ink-2">{title}</h3>
          <SourceChip sensor={sensor} kind={kind} origin={origin} />
        </div>
        <div className="flex items-center gap-1">{sensor ? <SensorHint id={sensor} /> : hint}</div>
      </div>
      <div className={`mt-3 flex items-baseline gap-1.5 transition-opacity ${stale ? 'opacity-45' : ''}`}>
        <span className="num text-3xl font-semibold tracking-tight">{value}</span>
        <span className="text-sm text-ink-3">{unit}</span>
      </div>
      <div className="mt-1 min-h-5 text-xs text-ink-2">{sub}</div>
      {spark && <div className="mt-2"><Sparkline points={spark} /></div>}
      <div className="mt-auto flex items-center justify-between pt-2"><StatusPill status={status.s} label={t(status.ru, status.en)} /></div>
    </section>
  );
}

export default function Dashboard() {
  const t = useT();
  const mode = useStore((s) => s.mode);
  const data = useData();
  const counters = useStore((s) => s.counters[s.mode]);
  const simView = useStore((s) => s.sim);
  const p0 = useStore((s) => s.settings.p0);
  const go = useStore((s) => s.go);
  const get = useGetter();
  const { conv, unit, lang } = useUnits();
  const last = useLast(data);
  const { stale, age } = useStale(last);

  const spark = useMemo(() => {
    const tail = data.slice(-240);
    const s = (k: FieldKey) => tail.map((m) => ({ t: m.t, v: conv(k, get(m, k)) }));
    return { t: s('t_bme'), rh: s('rh'), p: s('p'), lux: s('lux'), a: tail.map((m) => ({ t: m.t, v: accelMagnitude(m, get) })) };
  }, [data, get, conv]);

  if (!last) {
    return (
      <>
        <PageHeader title={t('Обзор', 'Dashboard')} />
        <Panel>
          {mode === 'sim' && (
            <Empty icon={<Play size={32} />} title={t('Симуляция не запущена', 'Simulation not started')}>
              {t('Данные появятся после запуска симулятора. Все значения будут помечены как симулированные.', 'Data appears once the simulator runs. All values will be labelled as simulated.')}
              <div className="mt-4 flex justify-center gap-2"><button className="btn btn-primary" onClick={() => sim.start()}><Play size={16} />{t('Запустить', 'Start')}</button><button className="btn" onClick={() => go('simulator')}>{t('Настроить', 'Configure')}</button></div>
            </Empty>
          )}
          {mode === 'live' && (
            <Empty icon={<Radio size={32} />} title={t('Нет измерений от наземного прототипа', 'No measurements from the ground prototype')}>
              {t('Проверьте сервер на ноутбуке и подключение наземной ESP32. Случайные значения не подставляются.', 'Check the laptop server and the ground ESP32 connection. No random values are substituted.')}
              <div className="mt-4"><button className="btn btn-primary" onClick={() => go('system')}>{t('Состояние системы', 'System status')}</button></div>
            </Empty>
          )}
          {mode === 'replay' && (
            <Empty icon={<Gauge size={32} />} title={t('Запись не выбрана', 'No recording selected')}>
              <div className="mt-3"><button className="btn btn-primary" onClick={() => go('history')}>{t('Открыть историю', 'Open history')}</button></div>
            </Empty>
          )}
        </Panel>
      </>
    );
  }

  const tb = get(last, 't_bme'), td = get(last, 't_ds'), rh = get(last, 'rh'), p = get(last, 'p'), lux = get(last, 'lux');
  const a = accelMagnitude(last, get);
  const tl = tilt(last, get);
  const balt = baroAltitude(last, get, p0);
  const dp = tb != null && rh != null ? dewPoint(tb, rh) : null;
  const o = last.origin;

  return (
    <>
      <PageHeader title={t('Обзор', 'Dashboard')}
        sub={<span className="inline-flex flex-wrap items-center gap-2"><OriginTag origin={o} />{t('Последнее измерение', 'Last measurement')}: <b className="num text-ink">{fmtTime(last.t)}</b> · <span className={stale ? 'font-semibold text-warn' : ''}>{fmtAge(age, lang)}{stale && ` — ${t('данные устарели', 'data is stale')}`}</span></span>} />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <MetricCard title={t('Температура', 'Temperature')} sensor="bme280" origin={o} stale={stale}
          value={fmt(conv('t_bme', tb), 1)} unit={unit('t_bme')} status={fieldStatus(last, ['t_bme'], stale)} spark={spark.t}
          sub={<>DS18B20: <b className="num">{fmt(conv('t_ds', td), 1)} {unit('t_ds')}</b>{tb != null && td != null && <span className="text-ink-3"> · Δ {fmt(tb - td, 1)}</span>}</>} />
        <MetricCard title={t('Влажность', 'Humidity')} sensor="bme280" origin={o} stale={stale}
          value={fmt(rh, 0)} unit="%" status={fieldStatus(last, ['rh'], stale)} spark={spark.rh}
          sub={dp != null && <>{t('Точка росы', 'Dew point')}: <b className="num">{fmt(conv('t_bme', dp), 1)} {unit('t_bme')}</b> <i className="text-ink-3">({t('вычислено', 'calculated')})</i></>} />
        <MetricCard title={t('Атмосферное давление', 'Pressure')} sensor="bme280" origin={o} stale={stale}
          value={fmt(conv('p', p), unit('p') === 'кПа' || unit('p') === 'kPa' ? 2 : 1)} unit={unit('p')} status={fieldStatus(last, ['p'], stale)} spark={spark.p}
          sub={<>{t('Высота по давлению', 'Pressure altitude')}: <b className="num">{fmt(balt, 0)} {t('м', 'm')}</b> <i className="text-ink-3">({t('вычислено, МСА', 'calculated, ISA')})</i>
            {last.sim && <span className="block text-mode-sim">{t('Высота модели', 'Model altitude')}: <b className="num">{last.sim.alt} {t('м', 'm')}</b> · SIM</span>}</>} />
        <MetricCard title={t('Освещённость', 'Illuminance')} sensor="bh1750" origin={o} stale={stale}
          value={fmt(lux, 0)} unit={t('лк', 'lx')} status={fieldStatus(last, ['lux'], stale)} spark={spark.lux}
          sub={lux != null && lux >= 65535 ? <span className="text-warn">{t('Насыщение датчика: реальное значение выше', 'Sensor saturated: real value is higher')}</span> : null} />
        <MetricCard title={t('Ускорение', 'Acceleration')} sensor="mpu6050" origin={o} stale={stale}
          value={fmt(a == null ? null : conv('az', a), 2)} unit={unit('az')} status={fieldStatus(last, ['ax', 'ay', 'az'], stale)} spark={spark.a}
          sub={<span className="num">X {fmt(conv('ax', get(last, 'ax')), 2)} · Y {fmt(conv('ay', get(last, 'ay')), 2)} · Z {fmt(conv('az', get(last, 'az')), 2)}</span>} />
        <MetricCard title={t('Ориентация', 'Orientation')} sensor="mpu6050" kind="calculated" origin={o} stale={stale}
          value={tl ? `${fmt(tl.roll, 0)}° / ${fmt(tl.pitch, 0)}°` : '—'} unit={t('крен / тангаж', 'roll / pitch')} status={fieldStatus(last, ['ax', 'ay', 'az'], stale)}
          sub={<>{tl && !tl.reliable && <span className="block text-warn">{t('Есть собственное ускорение — наклон неточен', 'Linear acceleration present — tilt is approximate')}</span>}
            {t('Курс', 'Heading')}: {last.sim ? <b className="num text-mode-sim">{fmt(last.sim.yaw, 0)}° SIM</b> : <span className="text-ink-3">{t('не измеряется (нет магнитометра)', 'not measured (no magnetometer)')}</span>}</>} />
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-3">
        <Panel title={t('Состояние датчиков', 'Sensor status')} className="lg:col-span-2">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {SENSORS.map((s) => {
              let st: { s: Status; ru: string; en: string };
              if (!s.installed && last.values.lat === undefined) st = { s: 'off', ru: 'Не установлен', en: 'Not installed' };
              else if (last.err.includes(ERR_CODE[s.id])) st = { s: 'bad', ru: 'Прошивка сообщает об ошибке', en: 'Firmware reports failure' };
              else if (s.id === 'ds3231') st = last.rtc ? { s: stale ? 'stale' : 'ok', ru: stale ? 'Устарело' : 'Норма', en: stale ? 'Stale' : 'OK' } : { s: 'bad', ru: 'Нет времени', en: 'No time' };
              else if (s.id === 'sd') st = { s: stale ? 'stale' : 'ok', ru: stale ? 'Устарело' : 'Ошибок нет', en: stale ? 'Stale' : 'No errors' };
              else st = fieldStatus(last, SENSOR_KEYS[s.id], stale);
              return (
                <div key={s.id} className="subtle flex items-center justify-between gap-2 px-3 py-2">
                  <div className="min-w-0"><div className="text-sm font-semibold">{s.name}{s.id === 'gps' && last.values.lat != null && o === 'sim' && <span className="ml-1 text-[10px] text-mode-sim">DEMO</span>}</div><div className="truncate text-[11px] text-ink-3">{s.measures[lang]}</div></div>
                  <div className="flex items-center gap-1"><StatusPill status={st.s} label={t(st.ru, st.en)} /><SensorHint id={s.id} /></div>
                </div>
              );
            })}
          </div>
        </Panel>
        <Panel title={t('Поток данных', 'Data stream')}>
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <dt className="text-ink-3">{t('Получено', 'Received')}</dt><dd className="num text-right">{counters.received}</dd>
            <dt className="text-ink-3">{t('Потеряно', 'Lost')}</dt><dd className="num text-right">{counters.lost}</dd>
            <dt className="text-ink-3">{t('Повреждено', 'Corrupted')}</dt><dd className="num text-right">{counters.corrupt}</dd>
            <dt className="text-ink-3">{t('Повторы', 'Duplicates')}</dt><dd className="num text-right">{counters.duplicates}</dd>
            <dt className="text-ink-3">{t('Пакет №', 'Packet #')}</dt><dd className="num text-right">{last.seq}</dd>
            <dt className="text-ink-3">{t('Время RTC', 'RTC time')}</dt><dd className="num text-right text-xs">{last.rtc ?? '—'}</dd>
            {mode === 'sim' && <><dt className="text-ink-3">{t('Фаза', 'Phase')}</dt><dd className="text-right text-mode-sim">{simView.phase}</dd></>}
          </dl>
        </Panel>
      </div>
    </>
  );
}
