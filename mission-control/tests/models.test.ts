import { describe, expect, it } from 'vitest';
import { airAt, isaAltitudeFromPressure, isaPressure, isaTemperature, saturationVaporPressure } from '../src/sim/atmosphere';
import { DEFAULT_CONFIG } from '../src/sim/config';
import { ascentRate, freeLiftN, predictFlight, windAt, descentTerminalRate } from '../src/sim/flight';
import { EARLY_BURST_KM, forecastProfile, HALF, liftGauge } from '../src/lib/forecast';
import { capacityFactor, consumers, openCircuitVoltage, stepBattery, thermalResistance } from '../src/sim/power';
import { fsplDb, linkBudget, loraAirtimeS, noiseFloorDbm, radioHorizonKm } from '../src/sim/radio';
import { SimEngine } from '../src/sim/engine';
import { buildReport, framesToCsv, sdLogToCsv, SD_CSV_HEADER } from '../src/sim/report';
import { checksum, encodeFrame, parseLine } from '../src/telemetry/protocol';
import { decodeRow, encodeRow, engineDataset, filterRows, MEAS_CSV_HEADER, rowFromLog, rowsToCsv } from '../src/sim/dataset';
import { addFlight, ARCHIVE_MAX, ARCHIVE_STEP_S, flightDataset, parseArchive, persistArchive, snapshotFlight, type ArchivedFlight } from '../src/sim/archive';

describe('атмосфера ISA', () => {
  it('совпадает с табличными значениями стандарта', () => {
    expect(isaTemperature(0)).toBeCloseTo(288.15, 2);
    expect(isaTemperature(11000)).toBeCloseTo(216.65, 2);
    expect(isaTemperature(20000)).toBeCloseTo(216.65, 2);
    expect(isaTemperature(32000)).toBeCloseTo(228.65, 2);
    expect(isaPressure(0)).toBeCloseTo(101325, 0);
    expect(isaPressure(11000) / 22632).toBeCloseTo(1, 3);
    expect(isaPressure(20000) / 5474.9).toBeCloseTo(1, 3);
    expect(isaPressure(32000) / 868.02).toBeCloseTo(1, 3);
  });
  it('обратная функция высоты согласована с прямой', () => {
    for (const h of [0, 350, 5000, 11000, 15000, 25000, 33000]) {
      expect(isaAltitudeFromPressure(isaPressure(h))).toBeCloseTo(h, 0);
    }
  });
  it('плотность у земли и формула Магнуса', () => {
    expect(airAt(0, 0, 15, 50).density).toBeCloseTo(1.225, 3);
    expect(saturationVaporPressure(20)).toBeCloseTo(23.3, 0);
    expect(airAt(350, 350, 22, 60).tempC).toBeCloseTo(22, 6);
    expect(airAt(20000, 350, 22, 60).tempC).toBeCloseTo(-56.5, 1);
  });
});

describe('полёт аэростата', () => {
  const p = predictFlight(DEFAULT_CONFIG);
  it('даёт реалистичные параметры для оболочки 600 г', () => {
    expect(freeLiftN(DEFAULT_CONFIG)).toBeGreaterThan(0);
    expect(p.canFly).toBe(true);
    expect(p.ascentRate0).toBeGreaterThan(3.5);
    expect(p.ascentRate0).toBeLessThan(6.5);
    expect(p.burstAltitude).toBeGreaterThan(24000);
    expect(p.burstAltitude).toBeLessThan(33000);
    expect(p.landingSpeed).toBeLessThan(7);
    expect(p.flightTimeS).toBeGreaterThan(3600);
    expect(p.flightTimeS).toBeLessThan(4 * 3600);
  });
  it('не взлетает при недостатке гелия', () => {
    expect(predictFlight({ ...DEFAULT_CONFIG, heliumM3: 0.8 }).canFly).toBe(false);
  });
  it('больше гелия — быстрее подъём и ниже разрыв', () => {
    const more = predictFlight({ ...DEFAULT_CONFIG, heliumM3: 2.4 });
    expect(more.ascentRate0).toBeGreaterThan(p.ascentRate0);
    expect(more.burstAltitude).toBeLessThan(p.burstAltitude);
  });
  it('западный ветер уносит на восток; пик ветра на 11 км', () => {
    expect(p.landingLon).toBeGreaterThan(DEFAULT_CONFIG.launchLon);
    expect(windAt(DEFAULT_CONFIG, 11000).speed).toBeCloseTo(DEFAULT_CONFIG.windJet, 5);
    expect(windAt(DEFAULT_CONFIG, 350).speed).toBeLessThan(5);
  });
  it('скорости подъёма и спуска растут с высотой', () => {
    expect(ascentRate(DEFAULT_CONFIG, 0.1)).toBeGreaterThan(ascentRate(DEFAULT_CONFIG, 1.2));
    expect(descentTerminalRate(DEFAULT_CONFIG, 0.02)).toBeGreaterThan(25);
  });
});

describe('панель «Прогноз полёта»', () => {
  const cases = [{}, { heliumM3: 2.4 }, { heliumM3: 4.55 }, { heliumM3: 2.4, payloadMassG: 1150, parachuteDiameterM: 0.5 }, { heliumM3: 1.15 }, { balloonMassG: 350, burstDiameterM: 4.12 }, { groundElevation: 3000, groundTempC: -30 }];
  it('график проходит через те же высоту разрыва и время посадки, что и прогноз', () => {
    for (const patch of cases) {
      const cfg = { ...DEFAULT_CONFIG, ...patch };
      const p = predictFlight(cfg);
      const a = forecastProfile(cfg, p)!;
      expect(a).toHaveLength(HALF * 2);
      expect(a[HALF - 1].km * 1000).toBeCloseTo(p.burstAltitude, 6);
      expect(a[HALF - 1].t).toBe(p.ascentTimeS);
      expect(a[a.length - 1].t).toBe(p.flightTimeS);
      expect(a[a.length - 1].km * 1000).toBeCloseTo(cfg.groundElevation, 6);
    }
    const heavy = { ...DEFAULT_CONFIG, heliumM3: 0.8 };
    expect(forecastProfile(heavy, predictFlight(heavy))).toBeNull();
  });
  it('зоны шкалы согласованы с прогнозом, маркер не выходит за шкалу и движется вправо с ростом гелия', () => {
    for (const balloon of [{ balloonMassG: 350, burstDiameterM: 4.12 }, {}, { balloonMassG: 1000, burstDiameterM: 7.86 }]) {
      for (const payloadMassG of [100, 500, 1500]) {
        let last = -1;
        for (let heliumM3 = 0.3; heliumM3 <= 5; heliumM3 += 0.1) {
          const cfg = { ...DEFAULT_CONFIG, ...balloon, payloadMassG, heliumM3 };
          const p = predictFlight(cfg);
          const g = liftGauge(cfg, p);
          expect(g.zone === 'low').toBe(!p.canFly);
          // у самой границы шаг расчёта даёт погрешность в десятки метров
          if (p.canFly && Math.abs(p.burstAltitude - EARLY_BURST_KM * 1000) > 50) expect(g.zone === 'early').toBe(p.burstAltitude < EARLY_BURST_KM * 1000);
          expect(g.pos).toBeGreaterThanOrEqual(last);
          expect(g.pos).toBeLessThanOrEqual(100);
          last = g.pos;
        }
      }
    }
  });
});

describe('питание', () => {
  it('ЭДС и ёмкость монотонны', () => {
    expect(openCircuitVoltage(1)).toBeCloseTo(4.2);
    expect(openCircuitVoltage(0.5)).toBeGreaterThan(openCircuitVoltage(0.2));
    expect(capacityFactor(-20)).toBeLessThan(capacityFactor(20));
  });
  it('разряд соответствует закону сохранения заряда', () => {
    const cfg = { ...DEFAULT_CONFIG, batteryMah: 1000 };
    const st = { soc: 1, voltage: 4.2, currentMa: 0, powerW: 0, alive: true };
    let mAh = 0;
    for (let i = 0; i < 3600; i++) {
      stepBattery(st, cfg, 100, 25, 1);
      mAh += st.currentMa / 3600;
    }
    expect((1 - st.soc) * 1000).toBeCloseTo(mAh, 1);
    expect(mAh).toBeGreaterThan(90); // 100 мА·3,3 В / 0,85 / ~4 В ≈ 97 мА
    expect(mAh).toBeLessThan(110);
  });
  it('суммарный ток в разумных пределах, утеплитель увеличивает тепловое сопротивление', () => {
    const total = consumers(DEFAULT_CONFIG, 0.25).reduce((s, c) => s + c.ma, 0);
    expect(total).toBeGreaterThan(80);
    expect(total).toBeLessThan(140);
    expect(thermalResistance({ ...DEFAULT_CONFIG, insulationMm: 40 })).toBeGreaterThan(thermalResistance(DEFAULT_CONFIG));
  });
});

describe('радиолиния', () => {
  it('FSPL, шум, горизонт, время пакета', () => {
    expect(fsplDb(1, 433)).toBeCloseTo(85.17, 1);
    expect(fsplDb(100, 433)).toBeCloseTo(125.17, 1);
    expect(noiseFloorDbm()).toBeCloseTo(-117.03, 1);
    expect(radioHorizonKm(10000, 2)).toBeCloseTo(417.8, 0);
    // эталон калькулятора Semtech: 64 байта, SF9, BW125, CR4/5 → 390,7 мс… ±5 %
    expect(loraAirtimeS(64, 9)).toBeGreaterThan(0.36);
    expect(loraAirtimeS(64, 9)).toBeLessThan(0.42);
    expect(loraAirtimeS(64, 12)).toBeGreaterThan(loraAirtimeS(64, 7) * 10);
  });
  it('связь есть в стратосфере и пропадает за горизонтом', () => {
    const high = linkBudget(60, 28000, 17, 9);
    expect(high.inSight).toBe(true);
    expect(high.per).toBeLessThan(0.01);
    const low = linkBudget(80, 50, 17, 9);
    expect(low.inSight).toBe(false);
    expect(low.per).toBe(1);
    expect(linkBudget(60, 28000, 2, 7).rssi).toBeLessThan(high.rssi);
  });
});

describe('протокол', () => {
  it('кодирование и разбор обратимы, пустые поля → null', () => {
    const fr = { seq: 7, t: 120, lat: 51.09, lon: 71.42, alt: 1234, tempExt: -12.34, pressure: 880.12, humidity: null, tempInt: 18.5, vbat: 3.987, flags: 1 };
    const line = encodeFrame(fr);
    const r = parseLine(line + ';RSSI=-97;SNR=8.5');
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.frame.humidity).toBeNull();
      expect(r.frame.tempExt).toBeCloseTo(-12.34);
      expect(r.frame.rssi).toBe(-97);
      expect(r.frame.snr).toBe(8.5);
    }
    expect(checksum('A')).toBe('41');
  });
  it('отбрасывает повреждённые строки', () => {
    const line = encodeFrame({ seq: 1, t: 1, lat: 1, lon: 1, alt: 1, tempExt: 1, pressure: 1, humidity: 1, tempInt: 1, vbat: 4, flags: 0 });
    expect(parseLine(line.replace('YRYS,1', 'YRYS,2'))).toEqual({ ok: false, error: 'checksum' });
    expect(parseLine('hello')).toEqual({ ok: false, error: 'format' });
  });
});

describe('полная миссия', () => {
  const e = new SimEngine(DEFAULT_CONFIG);
  e.runToEnd();
  const r = buildReport(e);
  it('завершается приземлением и согласуется с прогнозом', () => {
    const p = predictFlight(DEFAULT_CONFIG);
    expect(e.finished).toBe(true);
    expect(Math.abs(r.maxAltitude - p.burstAltitude)).toBeLessThan(300);
    expect(Math.abs(r.durationS - p.flightTimeS)).toBeLessThan(120);
    expect(r.landingSpeed!).toBeLessThan(7);
  });
  it('датчики остаются в пределах заявленной погрешности', () => {
    let maxT = 0, maxAlt = 0;
    for (const x of e.log) {
      if (x.mAlt !== null) maxAlt = Math.max(maxAlt, Math.abs(x.mAlt - x.alt));
      if (x.mTempExt !== null && x.t > 60 && x.phase === 'ascent') maxT = Math.max(maxT, Math.abs(x.mTempExt - x.tAir));
    }
    expect(maxAlt).toBeLessThan(25);
    expect(maxT).toBeLessThan(2.5);
    expect(r.minTempExt!).toBeLessThan(-50);
    expect(r.minPressure!).toBeLessThan(30);
  });
  it('SD хранит весь полёт, радио теряет часть пакетов у земли', () => {
    expect(r.sdCoverage).toBeGreaterThan(99);
    expect(r.packetsReceived).toBeLessThan(r.packetsSent);
    expect(r.packetLoss).toBeLessThan(15);
    expect(r.objectives.every((o) => o.passed)).toBe(true);
  });
  it('воспроизводима при одинаковом зерне', () => {
    const e2 = new SimEngine(DEFAULT_CONFIG);
    e2.runToEnd();
    expect(e2.log.length).toBe(e.log.length);
    expect(e2.log[5000].mTempExt).toBe(e.log[5000].mTempExt);
    expect(e2.counters.packetsReceived).toBe(e.counters.packetsReceived);
  });
  it('CSV содержит заголовок, метку симуляции и все записи', () => {
    const csv = sdLogToCsv(e.log).trim().split('\r\n');
    expect(csv[0]).toBe(SD_CSV_HEADER);
    expect(csv.length).toBe(r.sdRecords + 1);
    expect(csv[1].startsWith('SIMULATION,')).toBe(true);
    expect(csv[1].split(',').length).toBe(SD_CSV_HEADER.split(',').length);
    expect(framesToCsv(e.received, 'SIMULATION').trim().split('\r\n').length).toBe(r.packetsReceived + 1);
  });
});

describe('неисправности', () => {
  it('отказ датчика даёт пустые значения, отказ SD теряет записи, обрыв связи — пакеты', () => {
    const e = new SimEngine(DEFAULT_CONFIG);
    e.launch();
    for (let i = 0; i < 100; i++) e.step();
    e.setFault('bme', true);
    e.setFault('sd', true);
    e.setFault('radio', true);
    e.setFault('gps', true);
    const got = e.counters.packetsReceived;
    for (let i = 0; i < 100; i++) e.step();
    expect(e.last!.mTempExt).toBeNull();
    expect(e.last!.mLat).toBeNull();
    expect(e.last!.mTempInt).not.toBeNull();
    expect(e.counters.sdLost).toBe(100);
    expect(e.counters.packetsReceived).toBe(got);
    e.setFault('bme', false);
    e.setFault('radio', false);
    for (let i = 0; i < 50; i++) e.step();
    expect(e.last!.mTempExt).not.toBeNull();
    expect(e.counters.packetsReceived).toBeGreaterThan(got);
    expect(e.events.some((x) => x.key === 'ev.linkLost')).toBe(true);
  });
  it('маленький аккумулятор на холоде садится до конца полёта', () => {
    const e = new SimEngine({ ...DEFAULT_CONFIG, batteryMah: 200, insulationMm: 0 });
    e.runToEnd();
    const r = buildReport(e);
    expect(e.battery.alive).toBe(false);
    expect(e.finished).toBe(true);
    expect(r.objectives.find((o) => o.id === 'power')!.passed).toBe(false);
    expect(r.sdCoverage).toBeLessThan(95);
  });
});

describe('история измерений и научный экспорт', () => {
  const e = new SimEngine(DEFAULT_CONFIG);
  e.launch();
  e.runToEnd();
  const rows = e.log.map(rowFromLog);

  it('JSON-набор: все секунды, у каждого столбца единица и датчик', () => {
    const ds = engineDataset(e, new Date('2026-12-09T10:00:00Z'));
    expect(ds.data_source).toBe('SIMULATION');
    expect(ds.measurements.length).toBe(e.log.length);
    for (const r of ds.measurements) expect(r.length).toBe(ds.columns.length);
    for (const c of ds.columns) { expect(c.unit).toBeDefined(); expect(c.sensor).toBeTruthy(); }
    expect(ds.summary.maxAltitude).toBe(buildReport(e).maxAltitude);
    expect(ds.radio_packets?.rows.length).toBe(e.received.length);
    expect(() => JSON.parse(JSON.stringify(ds))).not.toThrow();
  });

  it('строка переживает упаковку в архив', () => {
    const r = rows[Math.floor(rows.length / 2)];
    const back = decodeRow(encodeRow(r));
    expect(back.phase).toBe(r.phase);
    expect(back.saved).toBe(r.saved);
    expect(back.alt).toBeCloseTo(r.alt ?? NaN, 0);
    expect(back.tExt).toBeCloseTo(r.tExt ?? NaN, 2);
  });

  it('CSV истории: заголовок и строки одной ширины', () => {
    const lines = rowsToCsv(rows.slice(0, 50)).trim().split('\r\n');
    expect(lines[0]).toBe(MEAS_CSV_HEADER);
    const width = lines[0].split(',').length;
    for (const l of lines) expect(l.split(',').length).toBe(width);
    expect(lines[1].startsWith('SIMULATION,')).toBe(true);
  });

  it('фильтр по фазе и шагу', () => {
    const asc = filterRows(rows, { phase: 'ascent', everyS: 60 });
    expect(asc.every((r) => r.phase === 'ascent')).toBe(true);
    for (const r of asc) expect(r.t % 60).toBe(0);
  });

  it('архив: снимок раз в 10 с, разбор, предел и переполнение хранилища', () => {
    const f = snapshotFlight(e, new Date('2026-12-09T10:00:00Z'));
    expect(f.rows.length).toBeGreaterThan(e.log.length / ARCHIVE_STEP_S - 2);
    expect(f.rows.length).toBeLessThan(e.log.length / ARCHIVE_STEP_S + 3);
    expect(JSON.stringify(f).length).toBeLessThan(200_000);
    expect(parseArchive(JSON.stringify([f, { junk: 1 }]))).toHaveLength(1);
    expect(parseArchive('not json')).toEqual([]);
    expect(flightDataset(f).flight.sample_interval_s).toBe(ARCHIVE_STEP_S);

    let list: ArchivedFlight[] = [];
    for (let i = 0; i < ARCHIVE_MAX + 5; i++) list = addFlight(list, { ...f, id: `f${i}` });
    expect(list).toHaveLength(ARCHIVE_MAX);
    expect(list[0].id).toBe(`f${ARCHIVE_MAX + 4}`);

    const limit = JSON.stringify(list.slice(0, 3)).length;
    const kept = persistArchive(list, (v) => v.length <= limit);
    expect(kept.map((x) => x.id)).toEqual(list.slice(0, 3).map((x) => x.id));
  });
});
