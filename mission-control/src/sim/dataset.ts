/**
 * Научные данные полёта: таблица измерений, описание столбцов (единицы, датчик, точность)
 * и полный набор данных в JSON — параметры миссии, оборудование, итоги, события и все измерения.
 * Те же функции работают и для текущего полёта, и для полёта из архива.
 */
import type { LogEntry, MissionEvent, SimEngine } from './engine';
import { HARDWARE, type MissionConfig } from './config';
import type { Phase } from './flight';
import { buildReport, type MissionReport } from './report';
import type { TelemetryFrame } from '../telemetry/protocol';

export const PHASE_LIST: Phase[] = ['prelaunch', 'ascent', 'descent', 'landed'];

/** Одна строка истории измерений: то, что записал бы бортовой компьютер (без «истинных» значений модели). */
export interface MeasRow {
  t: number;
  phase: Phase;
  lat: number | null;
  lon: number | null;
  alt: number | null;
  altBaro: number | null;
  tExt: number | null;
  press: number | null;
  hum: number | null;
  tInt: number | null;
  vbat: number | null;
  current: number | null;
  rssi: number | null;
  snr: number | null;
  saved: boolean;
  sent: boolean;
  received: boolean;
  flags: number;
}

export interface ColumnInfo {
  key: keyof MeasRow;
  /** имя столбца в CSV и JSON */
  name: string;
  unit: string;
  /** знаков после запятой в файле */
  digits: number;
  sensor: string;
  accuracy: string;
  description_ru: string;
  description_en: string;
}

const B = HARDWARE.bme280;
const G = HARDWARE.gps;

export const COLUMNS: ColumnInfo[] = [
  { key: 't', name: 't_s', unit: 's', digits: 0, sensor: 'ESP32', accuracy: '1 s', description_ru: 'Время от старта', description_en: 'Time since launch' },
  { key: 'phase', name: 'phase', unit: '', digits: 0, sensor: '—', accuracy: '—', description_ru: 'Фаза полёта: prelaunch, ascent, descent, landed', description_en: 'Flight phase: prelaunch, ascent, descent, landed' },
  { key: 'lat', name: 'lat_deg', unit: '°', digits: 6, sensor: G.name, accuracy: `±${G.horizSigmaM} m (1σ)`, description_ru: 'Широта по GPS', description_en: 'GPS latitude' },
  { key: 'lon', name: 'lon_deg', unit: '°', digits: 6, sensor: G.name, accuracy: `±${G.horizSigmaM} m (1σ)`, description_ru: 'Долгота по GPS', description_en: 'GPS longitude' },
  { key: 'alt', name: 'alt_gps_m', unit: 'm', digits: 0, sensor: G.name, accuracy: `±${G.vertSigmaM} m (1σ)`, description_ru: 'Высота над уровнем моря по GPS', description_en: 'GPS altitude above sea level' },
  { key: 'altBaro', name: 'alt_baro_m', unit: 'm', digits: 0, sensor: B.name, accuracy: 'ISA, from pressure', description_ru: 'Высота по давлению (стандартная атмосфера)', description_en: 'Pressure altitude (standard atmosphere)' },
  { key: 'tExt', name: 'temp_ext_c', unit: '°C', digits: 2, sensor: B.name, accuracy: `±${B.tempAccuracy} °C`, description_ru: 'Температура воздуха снаружи', description_en: 'Outside air temperature' },
  { key: 'press', name: 'pressure_hpa', unit: 'hPa', digits: 2, sensor: B.name, accuracy: `±${B.pressAccuracyHpa} hPa`, description_ru: 'Атмосферное давление', description_en: 'Atmospheric pressure' },
  { key: 'hum', name: 'humidity_pct', unit: '%', digits: 1, sensor: B.name, accuracy: `±${B.humAccuracy} %`, description_ru: 'Относительная влажность', description_en: 'Relative humidity' },
  { key: 'tInt', name: 'temp_int_c', unit: '°C', digits: 2, sensor: HARDWARE.ds18b20.name, accuracy: `±${HARDWARE.ds18b20.accuracy} °C`, description_ru: 'Температура внутри корпуса', description_en: 'Temperature inside the case' },
  { key: 'vbat', name: 'vbat_v', unit: 'V', digits: 3, sensor: HARDWARE.ina219.name, accuracy: `${HARDWARE.ina219.voltResolution} V`, description_ru: 'Напряжение аккумулятора', description_en: 'Battery voltage' },
  { key: 'current', name: 'current_ma', unit: 'mA', digits: 1, sensor: HARDWARE.ina219.name, accuracy: `${HARDWARE.ina219.currentResolutionMa} mA`, description_ru: 'Ток потребления', description_en: 'Supply current' },
  { key: 'rssi', name: 'rssi_dbm', unit: 'dBm', digits: 0, sensor: 'SX1278', accuracy: '±1 dB', description_ru: 'Уровень сигнала на приёмнике (пусто — пакет не отправлялся)', description_en: 'Signal level at the receiver (empty — no packet sent)' },
  { key: 'snr', name: 'snr_db', unit: 'dB', digits: 1, sensor: 'SX1278', accuracy: '±1 dB', description_ru: 'Отношение сигнал/шум', description_en: 'Signal-to-noise ratio' },
  { key: 'saved', name: 'saved_sd', unit: '0/1', digits: 0, sensor: 'MicroSD', accuracy: '—', description_ru: 'Запись сохранена на карту памяти', description_en: 'Record saved to the memory card' },
  { key: 'sent', name: 'radio_sent', unit: '0/1', digits: 0, sensor: 'SX1278', accuracy: '—', description_ru: 'В эту секунду отправлен радиопакет', description_en: 'A radio packet was sent this second' },
  { key: 'received', name: 'radio_received', unit: '0/1', digits: 0, sensor: 'SX1278', accuracy: '—', description_ru: 'Пакет принят наземной станцией', description_en: 'The packet was received by the ground station' },
  { key: 'flags', name: 'flags', unit: 'bits', digits: 0, sensor: 'ESP32', accuracy: '—', description_ru: 'Биты неисправностей: 1 BME280, 2 DS18B20, 4 нет GPS, 8 MicroSD, 16 давление и 32 температура вне диапазона', description_en: 'Fault bits: 1 BME280, 2 DS18B20, 4 no GPS fix, 8 MicroSD, 16 pressure and 32 temperature out of range' },
];

export function rowFromLog(e: LogEntry): MeasRow {
  return {
    t: e.t, phase: e.phase, lat: e.mLat, lon: e.mLon, alt: e.mAlt, altBaro: e.mAltBaro, tExt: e.mTempExt,
    press: e.mPress, hum: e.mHum, tInt: e.mTempInt, vbat: e.mVbat, current: e.mCurrent,
    rssi: e.sent ? e.rssi : null, snr: e.sent ? e.snr : null,
    saved: e.saved, sent: e.sent, received: e.received, flags: e.flags,
  };
}

/** Строка → массив чисел в порядке COLUMNS (фаза — номер в PHASE_LIST, флажки — 0/1). Так строки хранятся в архиве. */
export function encodeRow(r: MeasRow): (number | null)[] {
  return COLUMNS.map((c) => {
    const v = r[c.key];
    if (c.key === 'phase') return PHASE_LIST.indexOf(v as Phase);
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (v === null || !Number.isFinite(v as number)) return null;
    const k = 10 ** c.digits;
    return Math.round((v as number) * k) / k;
  });
}

export function decodeRow(a: (number | null)[]): MeasRow {
  const o: Record<string, unknown> = {};
  COLUMNS.forEach((c, i) => {
    const v = a[i] ?? null;
    if (c.key === 'phase') o.phase = PHASE_LIST[v ?? 0] ?? 'ascent';
    else if (c.key === 'saved' || c.key === 'sent' || c.key === 'received') o[c.key] = v === 1;
    else o[c.key] = v;
  });
  return o as unknown as MeasRow;
}

export interface RowFilter {
  phase: Phase | 'all';
  /** показывать одну строку из каждых N секунд */
  everyS: number;
}

export function filterRows(rows: MeasRow[], f: RowFilter): MeasRow[] {
  // строки на «круглых» секундах (T+0:10, T+0:20…) — на них же приходятся радиопакеты и записи архива
  const last = rows[rows.length - 1];
  return rows.filter((r) => (f.phase === 'all' || r.phase === f.phase) && (r.t % f.everyS === 0 || r === last));
}

const cell = (v: unknown, digits: number): string => {
  if (typeof v === 'boolean') return v ? '1' : '0';
  if (typeof v === 'string') return v;
  if (typeof v !== 'number' || !Number.isFinite(v)) return '';
  return v.toFixed(digits);
};

export const MEAS_CSV_HEADER = ['data_source', ...COLUMNS.map((c) => c.name)].join(',');

/** CSV истории измерений; единицы стоят в именах столбцов (alt_gps_m, temp_ext_c…). */
export function rowsToCsv(rows: MeasRow[], source: 'SIMULATION' | 'LIVE' = 'SIMULATION'): string {
  const lines = [MEAS_CSV_HEADER];
  for (const r of rows) lines.push([source, ...COLUMNS.map((c) => cell(r[c.key], c.digits))].join(','));
  return lines.join('\r\n') + '\r\n';
}

export interface Dataset {
  format: 'yrys-dataset';
  format_version: 1;
  data_source: 'SIMULATION';
  note: string;
  generated_at: string;
  flight: { recorded_at: string | null; duration_s: number; sample_interval_s: number; rows: number };
  config: MissionConfig;
  hardware: typeof HARDWARE;
  columns: Omit<ColumnInfo, 'key' | 'digits'>[];
  summary: MissionReport;
  events: MissionEvent[];
  measurements: (number | string | null)[][];
  radio_packets?: { columns: string[]; rows: (number | null)[][] };
}

export interface DatasetSource {
  cfg: MissionConfig;
  report: MissionReport;
  events: MissionEvent[];
  rows: MeasRow[];
  sampleIntervalS: number;
  recordedAt: string | null;
  frames?: TelemetryFrame[];
}

export function buildDataset(src: DatasetSource, now = new Date()): Dataset {
  const ds: Dataset = {
    format: 'yrys-dataset',
    format_version: 1,
    data_source: 'SIMULATION',
    note: 'Simulated data: computed by the YRYS Mission Control models, not measured by a real satellite. / Данные симуляции.',
    generated_at: now.toISOString(),
    flight: {
      recorded_at: src.recordedAt,
      duration_s: src.report.durationS,
      sample_interval_s: src.sampleIntervalS,
      rows: src.rows.length,
    },
    config: src.cfg,
    hardware: HARDWARE,
    columns: COLUMNS.map(({ key: _k, digits: _d, ...rest }) => rest),
    summary: src.report,
    events: src.events,
    // в JSON фаза пишется словом, флажки — 0/1
    measurements: src.rows.map((r) => encodeRow(r).map((v, i) => (COLUMNS[i].key === 'phase' ? r.phase : v))),
  };
  if (src.frames) {
    ds.radio_packets = {
      columns: ['seq', 't_s', 'lat_deg', 'lon_deg', 'alt_m', 'temp_ext_c', 'pressure_hpa', 'humidity_pct', 'temp_int_c', 'vbat_v', 'flags', 'rssi_dbm', 'snr_db'],
      rows: src.frames.map((f) => [f.seq, f.t, f.lat, f.lon, f.alt, f.tempExt, f.pressure, f.humidity, f.tempInt, f.vbat, f.flags, f.rssi ?? null, f.snr ?? null]),
    };
  }
  return ds;
}

/** Полный набор данных текущего полёта: все секунды, все принятые пакеты. */
export function engineDataset(engine: SimEngine, now = new Date()): Dataset {
  return buildDataset({
    cfg: engine.cfg,
    report: buildReport(engine),
    events: engine.events,
    rows: engine.log.map(rowFromLog),
    sampleIntervalS: 1,
    recordedAt: null,
    frames: engine.received,
  }, now);
}
