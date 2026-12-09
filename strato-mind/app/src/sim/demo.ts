/** Сценарий демонстрации для жюри (~2 минуты при ×25). Время — секунды симуляции. */
import type { SimSettings } from './engine';

interface SimCtl { update(p: Partial<SimSettings>): void }
export interface DemoStep {
  at: number;
  page?: string;
  ru: string;
  en: string;
  apply?: (sim: SimCtl) => void;
}

const f = (sim: SimCtl, faults: Partial<SimSettings['faults']>) => sim.update({ faults: faults as SimSettings['faults'] });

export const DEMO_STEPS: DemoStep[] = [
  { at: 0, page: 'dashboard', ru: 'Режим SIMULATION: все данные искусственные и помечены. Спутник на старте, датчики в норме.', en: 'SIMULATION mode: all data is artificial and labelled. Satellite on the pad, sensors nominal.' },
  { at: 150, page: 'view3d', ru: '3D: крен и тангаж вычисляются из акселерометра MPU6050. Курс MPU6050 не измеряет — здесь он из модели.', en: '3D: roll and pitch are calculated from the MPU6050 accelerometer. MPU6050 cannot measure heading — here it comes from the model.' },
  { at: 450, page: 'map', ru: 'Карта: демонстрационные координаты (GPS ещё не установлен). Трек сносит ветром.', en: 'Map: demo coordinates (GPS not installed yet). The track drifts with the wind.' },
  { at: 800, page: 'dashboard', ru: 'Имитируем отказ BH1750: вместо значения — «нет данных». Случайные числа не подставляются.', en: 'BH1750 failure: the value shows "no data". No random numbers are substituted.', apply: (s) => f(s, { bh: true }) },
  { at: 1100, page: 'system', ru: 'Помехи в канале: повреждённые пакеты отбрасываются по контрольной сумме и попадают в журнал.', en: 'Link noise: corrupted packets fail the checksum and go to the error log.', apply: (s) => f(s, { bh: false, corrupt: 0.3, duplicates: 0.15 }) },
  { at: 1400, page: 'telemetry', ru: 'Выбросы и значения вне диапазона выделяются цветом в таблице и на графиках.', en: 'Spikes and out-of-range values are highlighted in the table and charts.', apply: (s) => f(s, { corrupt: 0, duplicates: 0, spikes: true, outOfRange: true }) },
  { at: 1800, page: 'analytics', ru: 'Аналитика: статистика, найденные аномалии и сравнение с моделью стандартной атмосферы.', en: 'Analytics: statistics, detected anomalies and comparison with the standard atmosphere model.', apply: (s) => f(s, { spikes: false, outOfRange: false }) },
  { at: 2600, ru: 'Демонстрация завершена. Дальше — режим LIVE LAB с настоящим прототипом.', en: 'Demo complete. Next: LIVE LAB mode with the real prototype.' },
];
