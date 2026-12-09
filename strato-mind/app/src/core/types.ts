/** Единый формат измерения. Все источники (симулятор, сервер, файл) выдают именно его —
 *  поэтому экраны не зависят от того, откуда пришли данные. */

export type Mode = 'sim' | 'live' | 'replay';
/** Происхождение данных: реальные (live, microsd) или симулированные (sim). */
export type Origin = 'sim' | 'live' | 'microsd';
export type Flag = 'missing' | 'invalid' | 'out_of_spec';

export type FieldKey =
  | 't_bme' | 'rh' | 'p' | 't_ds' | 'lux'
  | 'ax' | 'ay' | 'az' | 'gx' | 'gy' | 'gz' | 't_mpu'
  | 'lat' | 'lon' | 'alt_gps';

export interface Measurement {
  /** время на оси эксперимента, мс (unix) */
  t: number;
  /** когда пакет получен этим устройством, мс (unix) — для «устаревания» */
  rx: number;
  dev: string;
  boot: number;
  seq: number;
  rtc: string | null;
  up: number | null;
  values: Partial<Record<FieldKey, number | null>>;
  flags: Partial<Record<FieldKey, Flag>>;
  /** датчики, о неисправности которых сообщила прошивка */
  err: string[];
  origin: Origin;
  /** только симулятор: «истинные» значения модели (высота, курс) — помечаются как симулированные */
  sim?: { alt: number; yaw: number; vz: number; phase: string };
  stored?: boolean;
  extra?: Record<string, unknown>;
}

export interface LogEntry {
  at: number;
  level: 'info' | 'warning' | 'error';
  source: string;
  message: string;
}

export interface ExperimentMeta {
  id: string;            // 'srv:12' — на сервере, 'loc:abc' — на устройстве
  name: string;
  origin: Origin;
  startedAt: number;
  endedAt: number | null;
  count: number;
  where: 'server' | 'device';
  notes?: string;
}
