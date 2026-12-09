import type { FieldKey } from './types';

/** Каталог датчиков и полей. Должен совпадать с server/app/protocol.py (FIELDS).
 *  Новый датчик: добавить сюда, в protocol.py и в прошивку — экраны подхватят его сами. */

export type SensorId = 'bme280' | 'mpu6050' | 'bh1750' | 'ds18b20' | 'ds3231' | 'sd' | 'gps';
type L = { ru: string; en: string };

export interface SensorInfo {
  id: SensorId;
  name: string;
  measures: L;
  purpose: L;
  accuracy: L;
  installed: boolean;
}

export const SENSORS: SensorInfo[] = [
  {
    id: 'bme280', name: 'BME280', installed: true,
    measures: { ru: 'Температура, влажность, давление', en: 'Temperature, humidity, pressure' },
    purpose: {
      ru: 'Основной датчик атмосферы. По давлению можно вычислить высоту по модели стандартной атмосферы.',
      en: 'Main atmosphere sensor. Pressure lets us calculate altitude using the standard atmosphere model.',
    },
    accuracy: {
      ru: '±1 °C, ±3 % RH, ±1 гПа. Паспортный диапазон давления 300–1100 гПа — выше ≈9 км показания вне паспорта.',
      en: '±1 °C, ±3 % RH, ±1 hPa. Rated pressure range 300–1100 hPa — above ≈9 km readings are out of spec.',
    },
  },
  {
    id: 'mpu6050', name: 'MPU6050', installed: true,
    measures: { ru: 'Ускорение (3 оси), угловая скорость (3 оси)', en: 'Acceleration (3 axes), angular rate (3 axes)' },
    purpose: {
      ru: 'Показывает толчки, вибрацию и наклон. Крен и тангаж вычисляются из вектора тяжести. Курс (рысканье) не измеряется — нет магнитометра. Скорость и координаты MPU6050 не определяет.',
      en: 'Shows shocks, vibration and tilt. Roll and pitch are calculated from gravity. Heading (yaw) is not measured — no magnetometer. MPU6050 cannot determine speed or position.',
    },
    accuracy: {
      ru: 'Диапазон ±2 g / ±250 °/с (по умолчанию). Требует калибровки нуля; гироскоп дрейфует.',
      en: 'Range ±2 g / ±250 °/s (default). Needs zero calibration; gyroscope drifts.',
    },
  },
  {
    id: 'bh1750', name: 'BH1750', installed: true,
    measures: { ru: 'Освещённость', en: 'Illuminance' },
    purpose: {
      ru: 'Освещённость меняется с высотой и при вращении спутника относительно Солнца.',
      en: 'Illuminance changes with altitude and as the satellite rotates relative to the Sun.',
    },
    accuracy: {
      ru: '±20 %. Максимум 65 535 лк: прямое солнце (~100 000 лк) насыщает датчик.',
      en: '±20 %. Maximum 65,535 lx: direct sunlight (~100,000 lx) saturates the sensor.',
    },
  },
  {
    id: 'ds18b20', name: 'DS18B20', installed: true,
    measures: { ru: 'Дополнительная температура', en: 'Secondary temperature' },
    purpose: {
      ru: 'Второй, независимый термометр. Сравнение с BME280 показывает исправность датчиков. Имеет тепловую инерцию.',
      en: 'Second, independent thermometer. Comparison with BME280 checks both sensors. Has thermal lag.',
    },
    accuracy: { ru: '±0,5 °C (от −10 до +85 °C), ±2 °C вне этого диапазона.', en: '±0.5 °C (−10…+85 °C), ±2 °C outside.' },
  },
  {
    id: 'ds3231', name: 'DS3231', installed: true,
    measures: { ru: 'Дата и время', en: 'Date and time' },
    purpose: { ru: 'Метка времени каждого измерения, даже без связи и после перезагрузки.', en: 'Timestamps every measurement, even without link or after a reboot.' },
    accuracy: { ru: '±2 мин/год. Время нужно выставить перед экспериментом (UTC).', en: '±2 min/year. Set the time (UTC) before the experiment.' },
  },
  {
    id: 'sd', name: 'MicroSD', installed: true,
    measures: { ru: 'Резервная запись', en: 'Backup log' },
    purpose: { ru: 'Сохраняет все пакеты на борту. Файл импортируется в «Истории» после эксперимента.', en: 'Stores every packet on board. Import the file in History after the experiment.' },
    accuracy: { ru: '—', en: '—' },
  },
  {
    id: 'gps', name: 'GPS', installed: false,
    measures: { ru: 'Координаты и высота', en: 'Coordinates and altitude' },
    purpose: { ru: 'Модуль ещё не выбран: определится после технических требований конкурса.', en: 'Module not selected yet: will be chosen after the competition requirements.' },
    accuracy: { ru: '—', en: '—' },
  },
];

export interface FieldInfo {
  key: FieldKey;
  sensor: SensorId;
  label: L;
  unit: string;       // базовая единица в пакете
  spec: [number, number];
  plausible: [number, number];
  /** паспортная погрешность в базовых единицах */
  accuracy: number;
  digits: number;
}

export const FIELDS: FieldInfo[] = [
  { key: 't_bme', sensor: 'bme280', label: { ru: 'Температура (BME280)', en: 'Temperature (BME280)' }, unit: '°C', spec: [-40, 85], plausible: [-90, 100], accuracy: 1, digits: 1 },
  { key: 'rh', sensor: 'bme280', label: { ru: 'Влажность', en: 'Humidity' }, unit: '%', spec: [0, 100], plausible: [0, 100], accuracy: 3, digits: 0 },
  { key: 'p', sensor: 'bme280', label: { ru: 'Давление', en: 'Pressure' }, unit: 'hPa', spec: [300, 1100], plausible: [0.5, 1200], accuracy: 1, digits: 1 },
  { key: 't_ds', sensor: 'ds18b20', label: { ru: 'Температура (DS18B20)', en: 'Temperature (DS18B20)' }, unit: '°C', spec: [-55, 125], plausible: [-90, 130], accuracy: 0.5, digits: 1 },
  { key: 'lux', sensor: 'bh1750', label: { ru: 'Освещённость', en: 'Illuminance' }, unit: 'lx', spec: [0, 65535], plausible: [0, 200000], accuracy: 0, digits: 0 },
  { key: 'ax', sensor: 'mpu6050', label: { ru: 'Ускорение X', en: 'Acceleration X' }, unit: 'm/s²', spec: [-19.62, 19.62], plausible: [-160, 160], accuracy: 0.3, digits: 2 },
  { key: 'ay', sensor: 'mpu6050', label: { ru: 'Ускорение Y', en: 'Acceleration Y' }, unit: 'm/s²', spec: [-19.62, 19.62], plausible: [-160, 160], accuracy: 0.3, digits: 2 },
  { key: 'az', sensor: 'mpu6050', label: { ru: 'Ускорение Z', en: 'Acceleration Z' }, unit: 'm/s²', spec: [-19.62, 19.62], plausible: [-160, 160], accuracy: 0.3, digits: 2 },
  { key: 'gx', sensor: 'mpu6050', label: { ru: 'Угл. скорость X', en: 'Angular rate X' }, unit: '°/s', spec: [-250, 250], plausible: [-2000, 2000], accuracy: 1, digits: 1 },
  { key: 'gy', sensor: 'mpu6050', label: { ru: 'Угл. скорость Y', en: 'Angular rate Y' }, unit: '°/s', spec: [-250, 250], plausible: [-2000, 2000], accuracy: 1, digits: 1 },
  { key: 'gz', sensor: 'mpu6050', label: { ru: 'Угл. скорость Z', en: 'Angular rate Z' }, unit: '°/s', spec: [-250, 250], plausible: [-2000, 2000], accuracy: 1, digits: 1 },
  { key: 't_mpu', sensor: 'mpu6050', label: { ru: 'Темп. MPU6050', en: 'MPU6050 temp.' }, unit: '°C', spec: [-40, 85], plausible: [-90, 100], accuracy: 1, digits: 1 },
  { key: 'lat', sensor: 'gps', label: { ru: 'Широта', en: 'Latitude' }, unit: '°', spec: [-90, 90], plausible: [-90, 90], accuracy: 0, digits: 5 },
  { key: 'lon', sensor: 'gps', label: { ru: 'Долгота', en: 'Longitude' }, unit: '°', spec: [-180, 180], plausible: [-180, 180], accuracy: 0, digits: 5 },
  { key: 'alt_gps', sensor: 'gps', label: { ru: 'Высота GPS', en: 'GPS altitude' }, unit: 'm', spec: [-500, 50000], plausible: [-1000, 60000], accuracy: 10, digits: 0 },
];

export const FIELD: Record<FieldKey, FieldInfo> = Object.fromEntries(FIELDS.map((f) => [f.key, f])) as Record<FieldKey, FieldInfo>;
export const SENSOR: Record<SensorId, SensorInfo> = Object.fromEntries(SENSORS.map((s) => [s.id, s])) as Record<SensorId, SensorInfo>;

/** Поля, для которых строятся графики и статистика (GPS-координаты — на карте). */
export const CHART_FIELDS: FieldKey[] = ['t_bme', 't_ds', 'rh', 'p', 'lux', 'ax', 'ay', 'az', 'gx', 'gy', 'gz'];
