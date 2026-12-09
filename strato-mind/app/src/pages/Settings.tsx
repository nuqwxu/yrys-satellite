import { useStore, useT } from '../store/store';
import { FIELDS, SENSORS } from '../core/sensors';
import type { FieldKey } from '../core/types';
import { PageHeader, Panel, Segmented } from '../components/ui';
import { useUnits } from '../lib/hooks';

const CAL_FIELDS: FieldKey[] = ['t_bme', 'rh', 'p', 't_ds', 'lux', 'ax', 'ay', 'az', 'gx', 'gy', 'gz'];

export default function SettingsPage() {
  const t = useT();
  const s = useStore((x) => x.settings);
  const set = useStore((x) => x.setSettings);
  const { lang } = useUnits();
  const u = s.units;

  return (
    <>
      <PageHeader title={t('Настройки', 'Settings')} />
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <Panel title={t('Интерфейс', 'Interface')}>
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3"><span className="text-sm">{t('Язык', 'Language')}</span>
              <Segmented value={s.lang} onChange={(v) => set({ lang: v })} size="sm" options={[{ value: 'ru', label: 'Русский' }, { value: 'en', label: 'English' }]} /></div>
            <div className="flex items-center justify-between gap-3"><span className="text-sm">{t('Температура', 'Temperature')}</span>
              <Segmented value={u.temp} onChange={(v) => set({ units: { ...u, temp: v } })} size="sm" options={[{ value: 'C', label: '°C' }, { value: 'F', label: '°F' }, { value: 'K', label: 'K' }]} /></div>
            <div className="flex items-center justify-between gap-3"><span className="text-sm">{t('Давление', 'Pressure')}</span>
              <Segmented value={u.press} onChange={(v) => set({ units: { ...u, press: v } })} size="sm" options={[{ value: 'hPa', label: t('гПа', 'hPa') }, { value: 'kPa', label: t('кПа', 'kPa') }, { value: 'mmHg', label: t('мм рт. ст.', 'mmHg') }]} /></div>
            <div className="flex items-center justify-between gap-3"><span className="text-sm">{t('Ускорение', 'Acceleration')}</span>
              <Segmented value={u.accel} onChange={(v) => set({ units: { ...u, accel: v } })} size="sm" options={[{ value: 'ms2', label: t('м/с²', 'm/s²') }, { value: 'g', label: 'g' }]} /></div>
            <label className="flex items-center justify-between gap-3 text-sm">{t('Данные устаревают через, с', 'Data becomes stale after, s')}
              <input className="input w-24 text-right" type="number" min={2} max={120} value={s.staleSec} onChange={(e) => set({ staleSec: Math.max(2, Number(e.target.value) || 5) })} /></label>
            <label className="flex items-center justify-between gap-3 text-sm">{t('Давление у земли для высоты (QNH), гПа', 'Ground pressure for altitude (QNH), hPa')}
              <input className="input w-24 text-right" type="number" step={0.1} min={900} max={1100} value={s.p0} onChange={(e) => set({ p0: Number(e.target.value) || 1013.25 })} /></label>
            <p className="text-xs text-ink-3">{t('QNH берут из ближайшей метеосводки. По умолчанию 1013,25 гПа — стандартная атмосфера.', 'Take QNH from the nearest weather report. Default 1013.25 hPa — standard atmosphere.')}</p>
          </div>
        </Panel>

        <Panel title={t('Калибровка (смещение нуля)', 'Calibration (zero offset)')}>
          <p className="mb-3 text-xs text-ink-3">{t('Смещение прибавляется к сырому значению при отображении и анализе. Сырые данные в базе не меняются, применённые смещения указываются в отчёте. Определите их, сравнив датчик с эталоном (комнатный термометр, барометр метеостанции, MPU6050 в покое на ровном столе: X=0, Y=0, Z=9,81).',
            'The offset is added to the raw value for display and analysis. Raw data in the database is not changed; offsets are listed in the report. Determine them against a reference (room thermometer, weather-station barometer, MPU6050 at rest on a level table: X=0, Y=0, Z=9.81).')}</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {CAL_FIELDS.map((k) => {
              const f = FIELDS.find((x) => x.key === k)!;
              return (
                <label key={k} className="subtle block px-2.5 py-2 text-xs">
                  <span className="text-ink-2">{f.label[lang]}</span>
                  <div className="mt-1 flex items-center gap-1"><input className="input h-8 w-full text-right" type="number" step="any" value={s.cal[k] ?? 0}
                    onChange={(e) => { const v = Number(e.target.value); const cal = { ...s.cal }; if (v) cal[k] = v; else delete cal[k]; set({ cal }); }} /><span className="text-ink-3">{f.unit}</span></div>
                </label>
              );
            })}
          </div>
          {Object.keys(s.cal).length > 0 && <button className="btn btn-sm mt-3" onClick={() => set({ cal: {} })}>{t('Сбросить калибровку', 'Reset calibration')}</button>}
        </Panel>

        <Panel title={t('Датчики и их назначение', 'Sensors and their purpose')} className="lg:col-span-2">
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {SENSORS.map((x) => (
              <div key={x.id} className="subtle p-3">
                <div className="flex items-baseline justify-between gap-2"><b>{x.name}</b><span className="text-xs text-ink-3">{x.measures[lang]}</span></div>
                <p className="mt-1 text-sm text-ink-2">{x.purpose[lang]}</p>
                <p className="mt-1 text-xs text-ink-3">{t('Погрешность', 'Accuracy')}: {x.accuracy[lang]}</p>
                <p className="mt-1 text-xs text-ink-3">{t('Поля пакета', 'Packet fields')}: <span className="num text-ink-2">{FIELDS.filter((f) => f.sensor === x.id).map((f) => f.key).join(', ') || (x.id === 'ds3231' ? 'rtc' : '—')}</span></p>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-ink-3">{t('Новый датчик: добавьте поле в прошивку, в server/app/protocol.py и в app/src/core/sensors.ts — графики, таблица и статистика подхватят его автоматически. Неизвестные поля сервер сохраняет и до обновления каталога.', 'New sensor: add the field to firmware, server/app/protocol.py and app/src/core/sensors.ts — charts, table and statistics pick it up automatically. The server keeps unknown fields even before the catalogue is updated.')}</p>
        </Panel>
      </div>
    </>
  );
}
