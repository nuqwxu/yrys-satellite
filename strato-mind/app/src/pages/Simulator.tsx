import { lazy, Suspense, useMemo, useState, type ReactNode } from 'react';
import { Pause, Play, Presentation, RotateCcw, Save } from 'lucide-react';
import { useStore, useT } from '../store/store';
import { demo, setMode, sim } from '../sources/controller';
import { saveLocal } from '../store/persist';
import { isaPressure, isaTemperature } from '../core/isa';
import { fmt } from '../core/units';
import { fmtDuration, useGetter, useUnits } from '../lib/hooks';
import { PageHeader, Panel, Segmented } from '../components/ui';
import { Legend, TimeChart } from '../components/Charts';
import type { SimFaults } from '../sim/engine';

const Scene3D = lazy(() => import('../components/Scene3D'));

function Slider({ label, value, min, max, step, unit, onChange, disabled }: { label: ReactNode; value: number; min: number; max: number; step: number; unit: string; onChange(v: number): void; disabled?: boolean }) {
  return (
    <label className={`block ${disabled ? 'opacity-40' : ''}`}>
      <div className="flex justify-between text-sm"><span className="text-ink-2">{label}</span><span className="num font-semibold">{value} {unit}</span></div>
      <input type="range" min={min} max={max} step={step} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange(v: boolean): void }) {
  return (
    <label className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors ${checked ? 'border-bad/50 bg-bad/10 text-ink' : 'border-line text-ink-2'}`}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />{label}
    </label>
  );
}

export default function Simulator() {
  const t = useT();
  const mode = useStore((s) => s.mode);
  const v = useStore((s) => s.sim);
  const data = useStore((s) => s.buffers.sim);
  const get = useGetter();
  const { conv, unit } = useUnits();
  const [saved, setSaved] = useState<string | null>(null);
  const s = v.settings;
  const f = s.faults;
  const setF = (p: Partial<SimFaults>) => sim.update({ faults: p as SimFaults });

  const charts = useMemo(() => {
    const d = data;
    return {
      alt: d.map((m) => ({ t: m.t, v: m.sim?.alt ?? null })),
      t: d.map((m) => ({ t: m.t, v: conv('t_bme', get(m, 't_bme')) })),
      tds: d.map((m) => ({ t: m.t, v: conv('t_ds', get(m, 't_ds')) })),
      p: d.map((m) => ({ t: m.t, v: conv('p', get(m, 'p')) })),
      lux: d.map((m) => ({ t: m.t, v: get(m, 'lux') })),
    };
  }, [data, get, conv]);

  if (mode !== 'sim') {
    return (
      <>
        <PageHeader title={t('Симулятор полёта', 'Flight Simulator')} />
        <Panel><div className="py-8 text-center">
          <p className="mx-auto max-w-md text-sm text-ink-2">{t('Симулятор работает только в режиме SIMULATION, чтобы искусственные данные не смешались с реальными.', 'The simulator runs only in SIMULATION mode so artificial data never mixes with real data.')}</p>
          <button className="btn btn-primary mt-4" onClick={() => setMode('sim')}>{t('Перейти в SIMULATION', 'Switch to SIMULATION')}</button>
        </div></Panel>
      </>
    );
  }

  const tAir = isaTemperature(v.alt) + s.tempOffset;
  const pAir = isaPressure(v.alt) + s.pressOffset * (isaPressure(v.alt) / 1013.25);

  return (
    <>
      <PageHeader title={t('Симулятор полёта', 'Flight Simulator')}
        sub={t('Работает без оборудования. Модель: стандартная атмосфера + паспортные погрешности и ограничения датчиков. Все данные помечены SIMULATED.', 'Runs without hardware. Model: standard atmosphere + sensor accuracy and limits. All data is labelled SIMULATED.')}
        right={<>
          {v.running ? <button className="btn btn-primary" onClick={() => sim.pause()}><Pause size={16} />{t('Пауза', 'Pause')}</button>
            : <button className="btn btn-primary" onClick={() => sim.start()}><Play size={16} />{v.time > 0 ? t('Продолжить', 'Resume') : t('Запуск', 'Start')}</button>}
          <button className="btn" onClick={() => { demo.stop(); sim.reset(); }}><RotateCcw size={16} />{t('Перезапуск', 'Restart')}</button>
          <button className="btn" disabled={data.length < 5} onClick={async () => {
            const meta = await saveLocal(`SIM ${new Date().toLocaleString()}`, 'sim', useStore.getState().buffers.sim);
            setSaved(meta.name);
          }}><Save size={16} />{t('Сохранить прогон', 'Save run')}</button>
          <button className="btn border-mode-sim/40 text-mode-sim" onClick={() => demo.start()}><Presentation size={16} />{t('Демо для жюри', 'Jury demo')}</button>
        </>} />
      {saved && <div className="mb-3 rounded-lg border border-good/40 bg-good/10 px-3 py-2 text-sm">{t('Сохранено в «Истории» (симуляции)', 'Saved to History (simulations)')}: {saved}</div>}

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[1fr_380px]">
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {[
              [t('Время полёта', 'Flight time'), fmtDuration(v.time * 1000)],
              [t('Высота модели', 'Model altitude'), `${fmt(v.alt, 0)} ${t('м', 'm')}`],
              [t('Верт. скорость', 'Vert. speed'), `${fmt(v.vz, 1)} ${t('м/с', 'm/s')}`],
              [t('Фаза', 'Phase'), ({ pad: t('старт', 'pad'), ascent: t('подъём', 'ascent'), descent: t('спуск', 'descent'), landed: t('посадка', 'landed'), manual: t('ручная', 'manual') } as Record<string, string>)[v.phase] ?? v.phase],
              [t('Воздух (модель)', 'Air (model)'), `${fmt(conv('t_bme', tAir), 1)}${unit('t_bme')} · ${fmt(conv('p', pAir), 0)}`],
            ].map(([l, val]) => (
              <div key={l} className="panel sim-stripes px-3 py-2.5"><div className="text-[11px] text-ink-3">{l} · SIM</div><div className="num mt-0.5 text-base font-semibold">{val}</div></div>
            ))}
          </div>
          <Panel title={t('3D-модель (симуляция)', '3D model (simulated)')} pad={false}>
            <div className="p-2"><Suspense fallback={<div className="h-[300px]" />}><Scene3D height={300} showAxes={false} /></Suspense></div>
          </Panel>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Panel title={<>{t('Высота модели', 'Model altitude')} · {t('м', 'm')}</>}><TimeChart series={[{ key: 'alt', label: 'alt', points: charts.alt, color: 'var(--color-mode-sim)' }]} unit={t('м', 'm')} digits={0} /></Panel>
            <Panel title={<>{t('Температура', 'Temperature')} · {unit('t_bme')}</>} right={<Legend items={[{ label: 'BME280', color: 'var(--color-s1)' }, { label: 'DS18B20', color: 'var(--color-s2)' }]} />}>
              <TimeChart series={[{ key: 'tb', label: 'BME280', points: charts.t }, { key: 'td', label: 'DS18B20', points: charts.tds }]} unit={unit('t_bme')} />
            </Panel>
            <Panel title={<>{t('Давление', 'Pressure')} · {unit('p')}</>}><TimeChart series={[{ key: 'p', label: 'p', points: charts.p }]} unit={unit('p')} /></Panel>
            <Panel title={<>{t('Освещённость', 'Illuminance')} · {t('лк', 'lx')}</>}><TimeChart series={[{ key: 'lux', label: 'lux', points: charts.lux }]} unit={t('лк', 'lx')} digits={0} /></Panel>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <Panel title={t('Полёт', 'Flight')}>
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2"><span className="text-sm text-ink-2">{t('Скорость', 'Speed')}</span>
                <Segmented value={v.speed} onChange={(x) => sim.setSpeed(x)} size="sm" options={[1, 5, 10, 25, 60].map((x) => ({ value: x, label: `×${x}` }))} /></div>
              <div className="flex items-center justify-between gap-2"><span className="text-sm text-ink-2">{t('Профиль', 'Profile')}</span>
                <Segmented value={s.profile} onChange={(p) => sim.update({ profile: p, manualAlt: Math.round(v.alt / 100) * 100 })} size="sm" options={[{ value: 'flight', label: t('Подъём → спуск', 'Ascent → descent') }, { value: 'manual', label: t('Ручная высота', 'Manual altitude') }]} /></div>
              <Slider label={t('Виртуальная высота', 'Virtual altitude')} value={s.manualAlt} min={0} max={35000} step={100} unit={t('м', 'm')} disabled={s.profile !== 'manual'} onChange={(x) => sim.update({ manualAlt: x })} />
              <Slider label={t('Высота разрыва оболочки', 'Burst altitude')} value={s.burstAlt} min={2000} max={35000} step={500} unit={t('м', 'm')} disabled={s.profile !== 'flight'} onChange={(x) => sim.update({ burstAlt: x })} />
              <Slider label={t('Скорость подъёма', 'Ascent rate')} value={s.ascentRate} min={1} max={8} step={0.5} unit={t('м/с', 'm/s')} disabled={s.profile !== 'flight'} onChange={(x) => sim.update({ ascentRate: x })} />
            </div>
          </Panel>
          <Panel title={t('Атмосфера', 'Atmosphere')}>
            <div className="flex flex-col gap-4">
              <Slider label={t('Температура (сдвиг от МСА)', 'Temperature (offset from ISA)')} value={s.tempOffset} min={-20} max={20} step={1} unit="°C" onChange={(x) => sim.update({ tempOffset: x })} />
              <Slider label={t('Давление у земли (сдвиг)', 'Surface pressure (offset)')} value={s.pressOffset} min={-40} max={40} step={1} unit={t('гПа', 'hPa')} onChange={(x) => sim.update({ pressOffset: x })} />
              <Slider label={t('Влажность у земли', 'Surface humidity')} value={s.humidity} min={5} max={100} step={1} unit="%" onChange={(x) => sim.update({ humidity: x })} />
              <Slider label={t('Освещённость у земли', 'Surface illuminance')} value={s.light} min={0} max={120000} step={1000} unit={t('лк', 'lx')} onChange={(x) => sim.update({ light: x })} />
              <label className="flex items-center gap-2 text-sm text-ink-2"><input type="checkbox" checked={s.gps} onChange={(e) => sim.update({ gps: e.target.checked })} />{t('Демо-GPS (координаты условные)', 'Demo GPS (illustrative coordinates)')}</label>
            </div>
          </Panel>
          <Panel title={t('Имитация неисправностей', 'Fault injection')}>
            <div className="grid grid-cols-2 gap-2">
              <Toggle label={t('BME280 отключён', 'BME280 off')} checked={f.bme} onChange={(x) => setF({ bme: x })} />
              <Toggle label={t('MPU6050 отключён', 'MPU6050 off')} checked={f.mpu} onChange={(x) => setF({ mpu: x })} />
              <Toggle label={t('BH1750 отключён', 'BH1750 off')} checked={f.bh} onChange={(x) => setF({ bh: x })} />
              <Toggle label={t('DS18B20 отключён', 'DS18B20 off')} checked={f.ds} onChange={(x) => setF({ ds: x })} />
              <Toggle label={t('DS3231 без времени', 'DS3231 no time')} checked={f.rtc} onChange={(x) => setF({ rtc: x })} />
              <Toggle label={t('Ошибка MicroSD', 'MicroSD error')} checked={f.sd} onChange={(x) => setF({ sd: x })} />
              <Toggle label={t('BME280 «завис»', 'BME280 frozen')} checked={f.freeze} onChange={(x) => setF({ freeze: x })} />
              <Toggle label={t('Выбросы', 'Spikes')} checked={f.spikes} onChange={(x) => setF({ spikes: x })} />
              <Toggle label={t('Вне диапазона', 'Out of range')} checked={f.outOfRange} onChange={(x) => setF({ outOfRange: x })} />
            </div>
            <div className="mt-4 flex flex-col gap-4">
              <Slider label={t('Повреждённые пакеты', 'Corrupted packets')} value={Math.round(f.corrupt * 100)} min={0} max={60} step={5} unit="%" onChange={(x) => setF({ corrupt: x / 100 })} />
              <Slider label={t('Потеря пакетов', 'Packet loss')} value={Math.round(f.loss * 100)} min={0} max={100} step={5} unit="%" onChange={(x) => setF({ loss: x / 100 })} />
              <Slider label={t('Повторы пакетов', 'Duplicate packets')} value={Math.round(f.duplicates * 100)} min={0} max={50} step={5} unit="%" onChange={(x) => setF({ duplicates: x / 100 })} />
              <Slider label={t('Задержка доставки', 'Delivery delay')} value={f.delay} min={0} max={15} step={1} unit={t('с', 's')} onChange={(x) => setF({ delay: x })} />
              <p className="text-xs text-ink-3">{t('Потеря 100 % = «пропало соединение»: значения на экранах устаревают и помечаются, но не подменяются.', 'Loss near 100 % = "link lost": values go stale and are marked, never substituted.')}</p>
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}
