import { HARDWARE } from '../sim/config';

const partValue = (value: number, unit: string, lang: 'ru' | 'en') =>
  `${value.toLocaleString(lang, { maximumFractionDigits: 4 })} ${unit}`;

export function partSpecs(lang: 'ru' | 'en') {
  const v = (n: number, ru: string, en: string) => partValue(n, lang === 'ru' ? ru : en, lang);
  const label = (ru: string, en: string) => lang === 'ru' ? ru : en;
  const h = HARDWARE;
  return {
    bme280: `${label('Давление от', 'Pressure from')} ${v(h.bme280.pressMinHpa, 'гПа', 'hPa')}`,
    lora: `${label('Частота', 'Frequency')} ${v(h.lora.freqMHz, 'МГц', 'MHz')}`,
    gps: `${label('Разброс по горизонтали', 'Horizontal standard deviation')} ${v(h.gps.horizSigmaM, 'м', 'm')}`,
    esp32: `${label('Ток', 'Current draw')} ${v(h.mcu.currentMa, 'мА', 'mA')}`,
    sd: `${label('Запись за', 'Write time')} ${v(h.sd.writeTimeS, 'с', 's')}`,
    ina219: `${label('Шаг измерения тока', 'Current resolution')} ${v(h.ina219.currentResolutionMa, 'мА', 'mA')}`,
    battery: `${label('Отсечка при', 'Cutoff at')} ${v(h.battery.cutoffV, 'В', 'V')}`,
    ds18b20: `${label('Шаг измерения', 'Resolution')} ${v(h.ds18b20.resolution, '°C', '°C')}`,
  };
}

export const ASCENT_CAPTIONS = {
  ru: {
    ground: 'Аэростат поднимает спутник в среднем на {rate} м/с.',
    tropopause: 'Снаружи {temp} °C, внутри корпуса {inside} °C.',
    link: 'До станции {dist} км. Модель даёт уровень сигнала {rssi} дБм.',
    burst: 'Оболочка достигает {dia} м и рвётся. Парашют раскрывается и тормозит падение.',
  },
  en: {
    ground: 'The balloon lifts the satellite at an average of {rate} m/s.',
    tropopause: 'It is {temp} °C outside and {inside} °C inside the cube.',
    link: 'The station is {dist} km away. The model gives a signal strength of {rssi} dBm.',
    burst: 'The envelope reaches {dia} m across and tears. The parachute opens and slows the fall.',
  },
} as const;

export const VISUALS = {
  ru: {
    sim: 'Симуляция', amsl: 'над уровнем моря', time: 'Время от старта', altitude: 'Высота',
    launch: 'Старт', burst: 'Разрыв', landing: 'Посадка', peak: 'Вершина полёта',
    closed: 'Парашют сложен', open: 'Парашют раскрыт', landed: 'Парашют опустился',
    schematic: 'Схема связки', parts: 'Детали спутника', allParts: 'Все детали',
    full: 'На весь экран', exitFull: 'Выйти из полноэкранного режима',
    keyboard: 'Стрелки — вращение, плюс и минус — масштаб',
  },
  en: {
    sim: 'Simulation', amsl: 'above sea level', time: 'Time since launch', altitude: 'Altitude',
    launch: 'Launch', burst: 'Burst', landing: 'Landing', peak: 'Peak altitude',
    closed: 'Parachute packed', open: 'Parachute deployed', landed: 'Parachute down',
    schematic: 'Flight train diagram', parts: 'Satellite parts', allParts: 'All parts',
    full: 'Enter full screen', exitFull: 'Exit full screen',
    keyboard: 'Arrow keys rotate, plus and minus zoom',
  },
} as const;
