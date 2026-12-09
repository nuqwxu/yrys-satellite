/** Экспорт CSV/JSON и формирование научного отчёта (HTML, открывается в любом браузере и печатается в PDF). */
import { detectAnomalies, isaComparison, meanDiff, stats, type Anomaly, type Stats } from '../core/analytics';
import type { Get } from '../core/derived';
import { CHART_FIELDS, FIELD, FIELDS, SENSORS } from '../core/sensors';
import type { Measurement } from '../core/types';

export function toCsv(data: Measurement[]): string {
  const keys = FIELDS.map((f) => f.key);
  const head = ['time_utc', 'origin', 'dev', 'boot', 'seq', 'rtc', 'up_ms', ...keys, 'err', 'flags'];
  const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const lines = [head.join(',')];
  for (const m of data) {
    lines.push([
      new Date(m.t).toISOString(), m.origin, m.dev, m.boot, m.seq, m.rtc ?? '', m.up ?? '',
      ...keys.map((k) => m.values[k] ?? ''),
      m.err.join('|'), esc(Object.keys(m.flags).length ? JSON.stringify(m.flags) : ''),
    ].join(','));
  }
  return lines.join('\n') + '\n';
}

export interface AnalysisBundle {
  title: string;
  generatedAt: string;
  origin: string;
  count: number;
  period: { from: string | null; to: string | null };
  calibration: Record<string, number>;
  stats: Stats[];
  anomalies: Anomaly[];
  isa: { tempMeanDiff: number | null; pressMeanDiff: number | null; altitudeSource: string | null; points: number };
}

export function analyse(title: string, data: Measurement[], get: Get, cal: Record<string, number>, p0: number): AnalysisBundle {
  const isa = isaComparison(data, get, p0);
  return {
    title,
    generatedAt: new Date().toISOString(),
    origin: [...new Set(data.map((m) => m.origin))].join(','),
    count: data.length,
    period: { from: data[0] ? new Date(data[0].t).toISOString() : null, to: data.length ? new Date(data[data.length - 1].t).toISOString() : null },
    calibration: cal,
    stats: CHART_FIELDS.map((k) => stats(data, k, get)),
    anomalies: detectAnomalies(data, get),
    isa: { tempMeanDiff: meanDiff(isa, 't'), pressMeanDiff: meanDiff(isa, 'p'), altitudeSource: isa[0]?.altSource ?? null, points: isa.length },
  };
}

export const ANOMALY_TEXT: Record<Anomaly['type'], { ru: string; en: string }> = {
  invalid: { ru: 'Физически невозможное значение', en: 'Physically impossible value' },
  out_of_spec: { ru: 'Вне паспортного диапазона датчика', en: 'Outside sensor rated range' },
  sensor_error: { ru: 'Прошивка сообщила об отказе датчика', en: 'Firmware reported sensor failure' },
  spike: { ru: 'Резкий выброс относительно соседних значений', en: 'Sudden spike vs neighbouring values' },
  flatline: { ru: 'Значение не меняется (датчик мог зависнуть)', en: 'Value not changing (sensor may be frozen)' },
  disagree: { ru: 'BME280 и DS18B20 расходятся больше суммарной погрешности', en: 'BME280 and DS18B20 differ beyond combined accuracy' },
  gap: { ru: 'Перерыв в поступлении данных', en: 'Gap in data stream' },
  lost: { ru: 'Пропущены пакеты (по номерам)', en: 'Packets missing (by sequence)' },
  saturation: { ru: 'Насыщение BH1750 (≥ 65 535 лк)', en: 'BH1750 saturated (≥ 65,535 lx)' },
  shock: { ru: 'Сильное ускорение (> 1,6 g)', en: 'Strong acceleration (> 1.6 g)' },
};

const h = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const n = (v: number | null, d: number) => (v == null ? '—' : v.toFixed(d));

export function reportHtml(b: AnalysisBundle, lang: 'ru' | 'en', notes: string): string {
  const L = (ru: string, en: string) => (lang === 'ru' ? ru : en);
  const sim = b.origin.includes('sim');
  const byType = new Map<string, number>();
  for (const a of b.anomalies) byType.set(a.type, (byType.get(a.type) ?? 0) + 1);
  const rows = b.stats.filter((s) => s.n + s.missing + s.invalid > 0).map((s) => {
    const f = FIELD[s.key];
    return `<tr><td>${h(f.label[lang])}</td><td>${f.unit}</td><td>${s.n}</td><td>${s.missing}</td><td>${s.invalid}</td><td>${s.outOfSpec}</td><td>${n(s.min, f.digits)}</td><td>${n(s.max, f.digits)}</td><td>${n(s.mean, f.digits + 1)}</td><td>${n(s.std, f.digits + 1)}</td><td>±${f.accuracy || '—'}</td></tr>`;
  }).join('');
  const anomalies = b.anomalies.slice(0, 200).map((a) => `<tr><td>${new Date(a.from).toISOString().slice(11, 19)}–${new Date(a.to).toISOString().slice(11, 19)}</td><td>${h(ANOMALY_TEXT[a.type][lang])}</td><td>${h(a.field ?? '')}</td><td>${a.count}</td></tr>`).join('');
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${h(b.title)}</title>
<style>body{font:14px/1.5 -apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:900px;margin:32px auto;padding:0 16px;color:#111}
h1{font-size:22px;margin:0}h2{font-size:16px;margin:28px 0 8px;border-bottom:1px solid #ddd;padding-bottom:4px}
table{border-collapse:collapse;width:100%;font-size:12px}td,th{border:1px solid #ddd;padding:4px 6px;text-align:right}td:first-child,th:first-child{text-align:left}
th{background:#f3f5f8}.sim{background:repeating-linear-gradient(135deg,#efeaff 0 8px,#fff 8px 16px);border:1px solid #9887ef;padding:8px 12px;border-radius:6px;font-weight:600;color:#3d2c99}
.muted{color:#666}.box{background:#f6f8fb;border-radius:6px;padding:10px 14px}</style></head><body>
<h1>STRATO-MIND — ${h(b.title)}</h1>
<p class="muted">${L('Научный отчёт', 'Scientific report')} · YRYS Satellite Launch 2027 · ${L('сформирован', 'generated')} ${h(b.generatedAt.replace('T', ' ').slice(0, 19))} UTC</p>
${sim ? `<p class="sim">${L('ВНИМАНИЕ: отчёт построен по СИМУЛИРОВАННЫМ данным. Это демонстрация методики, а не результаты эксперимента.', 'WARNING: this report is based on SIMULATED data. It demonstrates the method, not experimental results.')}</p>` : ''}
<h2>1. ${L('Данные', 'Data')}</h2>
<div class="box">${L('Источник', 'Source')}: <b>${h(b.origin)}</b> · ${L('измерений', 'measurements')}: <b>${b.count}</b><br>
${L('Период', 'Period')}: ${h(b.period.from ?? '—')} — ${h(b.period.to ?? '—')}<br>
${L('Калибровочные смещения', 'Calibration offsets')}: ${Object.keys(b.calibration).length ? h(Object.entries(b.calibration).map(([k, v]) => `${k} ${v > 0 ? '+' : ''}${v}`).join(', ')) : L('не применялись', 'none')}</div>
<h2>2. ${L('Оборудование', 'Hardware')}</h2>
<table><tr><th>${L('Датчик', 'Sensor')}</th><th style="text-align:left">${L('Измеряет', 'Measures')}</th><th style="text-align:left">${L('Погрешность', 'Accuracy')}</th></tr>
${SENSORS.map((s) => `<tr><td>${s.name}${s.installed ? '' : ` (${L('не установлен', 'not installed')})`}</td><td style="text-align:left">${h(s.measures[lang])}</td><td style="text-align:left">${h(s.accuracy[lang])}</td></tr>`).join('')}</table>
<h2>3. ${L('Статистика', 'Statistics')}</h2>
<table><tr><th>${L('Величина', 'Quantity')}</th><th>${L('Ед.', 'Unit')}</th><th>n</th><th>${L('пропуск', 'missing')}</th><th>${L('некорр.', 'invalid')}</th><th>${L('вне паспорта', 'out of spec')}</th><th>min</th><th>max</th><th>${L('среднее', 'mean')}</th><th>σ</th><th>${L('погр.', 'acc.')}</th></tr>${rows}</table>
<p class="muted">${L('Некорректные значения исключены из статистики. Пропуски не заполнялись.', 'Invalid values excluded from statistics. Gaps were not filled.')}</p>
<h2>4. ${L('Сравнение с моделью стандартной атмосферы (ISA 1976)', 'Comparison with the International Standard Atmosphere (ISA 1976)')}</h2>
<div class="box">${L('Высота взята из', 'Altitude source')}: <b>${h(b.isa.altitudeSource === 'baro' ? L('давления (вычислено по ISA)', 'pressure (calculated via ISA)') : b.isa.altitudeSource === 'sim' ? L('модели симулятора', 'simulator model') : b.isa.altitudeSource === 'gps' ? 'GPS' : '—')}</b><br>
${L('Среднее отклонение температуры от ISA', 'Mean temperature deviation from ISA')}: <b>${n(b.isa.tempMeanDiff, 2)} °C</b><br>
${L('Среднее отклонение давления от ISA', 'Mean pressure deviation from ISA')}: <b>${b.isa.pressMeanDiff == null ? L('не сравнивается (высота вычислена из давления)', 'not compared (altitude derived from pressure)') : n(b.isa.pressMeanDiff, 2) + ' hPa'}</b></div>
<p class="muted">${L('ISA — усреднённая модель. Отклонение реальной погоды на ±10–15 °C нормально и само по себе не говорит об ошибке датчика.', 'ISA is an averaged model. Real weather deviating by ±10–15 °C is normal and does not by itself indicate a sensor error.')}</p>
<h2>5. ${L('Автоматически найденные аномалии', 'Automatically detected anomalies')}</h2>
<p>${[...byType].map(([k, c]) => `${h(ANOMALY_TEXT[k as Anomaly['type']][lang])}: <b>${c}</b>`).join(' · ') || L('не найдено', 'none found')}</p>
${anomalies ? `<table><tr><th>${L('Время (UTC)', 'Time (UTC)')}</th><th style="text-align:left">${L('Тип', 'Type')}</th><th>${L('Поле', 'Field')}</th><th>${L('Точек', 'Points')}</th></tr>${anomalies}</table>` : ''}
<p class="muted">${L('Аномалия — сигнал «проверить вручную», а не научный вывод.', 'An anomaly is a "check manually" signal, not a scientific conclusion.')}</p>
<h2>6. ${L('Ограничения', 'Limitations')}</h2>
<ul><li>${L('BME280 паспортно измеряет давление 300–1100 гПа; выше ≈9 км значения вне паспорта.', 'BME280 is rated for 300–1100 hPa; above ≈9 km readings are out of spec.')}</li>
<li>${L('MPU6050 не определяет скорость, координаты и курс. Крен и тангаж вычислены из вектора тяжести и неточны при ускорении.', 'MPU6050 does not determine speed, position or heading. Roll and pitch are calculated from gravity and are approximate under acceleration.')}</li>
<li>${L('BH1750 насыщается на 65 535 лк; прямое солнце ярче.', 'BH1750 saturates at 65,535 lx; direct sunlight is brighter.')}</li>
<li>${L('DS18B20 имеет тепловую инерцию — при быстрых изменениях отстаёт от BME280.', 'DS18B20 has thermal lag — it trails BME280 during fast changes.')}</li>
<li>${L('Барометрическая высота зависит от погоды; погрешность — десятки метров.', 'Pressure altitude depends on weather; error is tens of metres.')}</li></ul>
${notes ? `<h2>7. ${L('Выводы команды', 'Team conclusions')}</h2><p>${h(notes).replace(/\n/g, '<br>')}</p>` : ''}
<p class="muted" style="margin-top:32px">STRATO-MIND Mission Control · ${L('команда: электронщик, программист, конструктор, исследователь', 'team: electronics, software, design, research')}</p>
</body></html>`;
}
