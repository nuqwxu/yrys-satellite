import { describe, expect, it } from 'vitest';
import { checksum, frame, parseImportFile, parseLine } from '../src/core/protocol';
import { isaPressure, isaTemperature, pressureAltitude } from '../src/core/isa';
import { detectAnomalies, isaComparison, stats } from '../src/core/analytics';
import { makeGetter, tilt } from '../src/core/derived';
import { breakGaps, downsample } from '../src/core/downsample';
import { convert } from '../src/core/units';
import { DEFAULT_SIM, SimEngine } from '../src/sim/engine';
import type { Measurement } from '../src/core/types';

const get = makeGetter({});

function m(seq: number, values: Measurement['values'], extra: Partial<Measurement> = {}): Measurement {
  return { t: seq * 1000, rx: seq * 1000, dev: 'SAT1', boot: 1, seq, rtc: null, up: seq * 1000, values, flags: {}, err: [], origin: 'live', ...extra };
}

describe('protocol', () => {
  it('matches the Python server byte for byte (same checksum)', () => {
    // строка получена из server/app/protocol.py frame(...)
    const ref = '${"v":1,"dev":"SAT1","boot":7,"seq":1,"t_bme":21.5,"p":1013.2,"lux":null,"err":["bh1750"]}*3C';
    expect(frame({ v: 1, dev: 'SAT1', boot: 7, seq: 1, t_bme: 21.5, p: 1013.2, lux: null, err: ['bh1750'] })).toBe(ref);
    const r = parseLine(ref, 'live');
    expect(r.kind).toBe('measurement');
    if (r.kind === 'measurement') {
      expect(r.m.values.lux).toBeNull();
      expect(r.m.flags.lux).toBe('missing');
      expect(r.m.err).toEqual(['bh1750']);
    }
  });

  it('rejects corrupted, truncated and garbage lines', () => {
    const line = frame({ v: 1, boot: 1, seq: 5, t_bme: 20 });
    expect(parseLine(line.replace('20', '29'), 'live').kind).toBe('error');
    expect(parseLine(line.slice(0, 12), 'live').kind).toBe('error');
    expect(parseLine('ets Jun  8 2016 rst:0x1 (POWERON_RESET)', 'live').kind).toBe('error');
    const bad = '{"v":1,"seq":';
    expect(parseLine(`$${bad}*${checksum(bad)}`, 'live')).toMatchObject({ kind: 'error', error: 'broken JSON' });
  });

  it('flags invalid and out-of-spec values instead of dropping the packet', () => {
    const r = parseLine(frame({ v: 1, boot: 1, seq: 1, rh: 140, p: 120, t_bme: 'x' }), 'live');
    if (r.kind !== 'measurement') throw new Error();
    expect(r.m.flags).toEqual({ rh: 'invalid', p: 'out_of_spec', t_bme: 'invalid' });
    expect(r.m.values.t_bme).toBeNull();
  });

  it('imports MicroSD CSV and line files', () => {
    const csv = 'seq,boot,rtc,t_bme,rh,p,lux,err\n1,3,2027-05-14T10:00:00Z,20.1,41,1012,300,\n2,3,2027-05-14T10:00:01Z,,40,1011,,bh1750\nbroken';
    const { rows, errors } = parseImportFile(csv);
    expect(rows.length).toBe(2);
    expect(rows[1].values.t_bme).toBeNull();
    expect(rows[1].err).toEqual(['bh1750']);
    expect(rows[1].t - rows[0].t).toBe(1000);
    expect(rows.every((r) => r.origin === 'microsd')).toBe(true);
    expect(errors.length).toBe(1);
  });
});

describe('ISA model', () => {
  it('reproduces reference values', () => {
    expect(isaPressure(0)).toBeCloseTo(1013.25, 1);
    expect(isaTemperature(11000)).toBeCloseTo(-56.5, 1);
    expect(isaPressure(11000)).toBeCloseTo(226.3, 0);
    expect(isaPressure(20000)).toBeCloseTo(54.7, 0);
    expect(isaPressure(30000)).toBeCloseTo(11.97, 0);
  });
  it('inverts pressure to altitude', () => {
    for (const h of [0, 1500, 9000, 25000]) expect(pressureAltitude(isaPressure(h))).toBeCloseTo(h, -1);
  });
});

describe('derived values', () => {
  it('computes tilt from gravity and marks it unreliable under acceleration', () => {
    const level = tilt(m(1, { ax: 0, ay: 0, az: 9.81 }), get)!;
    expect(level.roll).toBeCloseTo(0);
    expect(level.reliable).toBe(true);
    const rolled = tilt(m(1, { ax: 0, ay: 9.81 * Math.sin(Math.PI / 6), az: 9.81 * Math.cos(Math.PI / 6) }), get)!;
    expect(rolled.roll).toBeCloseTo(30, 0);
    expect(tilt(m(1, { ax: 0, ay: 0, az: 18 }), get)!.reliable).toBe(false);
    expect(tilt(m(1, { ax: null, ay: 0, az: 9.8 }), get)).toBeNull();
  });
  it('applies calibration offset and hides invalid values', () => {
    const g = makeGetter({ t_bme: -0.5 });
    expect(g(m(1, { t_bme: 20 }), 't_bme')).toBe(19.5);
    expect(g(m(1, { rh: 140 }, { flags: { rh: 'invalid' } }), 'rh')).toBeNull();
  });
});

describe('analytics', () => {
  it('computes stats ignoring missing and invalid values', () => {
    const d = [m(1, { t_bme: 10 }), m(2, { t_bme: 20 }), m(3, { t_bme: null }), m(4, { t_bme: 99 }, { flags: { t_bme: 'invalid' } })];
    const s = stats(d, 't_bme', get);
    expect(s).toMatchObject({ n: 2, missing: 1, invalid: 1, min: 10, max: 20, mean: 15 });
  });

  it('detects spikes, flatline, disagreement, gaps, lost packets, sensor errors', () => {
    const d: Measurement[] = [];
    for (let i = 1; i <= 60; i++) d.push(m(i, { t_bme: 20 + 0.1 * Math.sin(i), t_ds: 20 + 0.1 * Math.sin(i), p: 1000, rh: 40 + 0.3 * Math.sin(i) }));
    d[30].values.t_bme = 45;                                         // выброс
    for (let i = 40; i < 50; i++) d[i].values.t_ds = 30;              // расхождение термометров
    d[52].err = ['bh1750'];
    d.push(m(70, { t_bme: 20 }));                                    // пропуск 10 с и 9 пакетов
    const types = new Set(detectAnomalies(d, get).map((a) => a.type));
    for (const t of ['spike', 'flatline', 'disagree', 'gap', 'lost', 'sensor_error']) expect(types).toContain(t);
  });

  it('merges consecutive anomalies into one interval', () => {
    const d = [1, 2, 3, 4].map((i) => m(i, {}, { err: ['bme280'] }));
    const a = detectAnomalies(d, get).filter((x) => x.type === 'sensor_error');
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ from: 1000, to: 4000, count: 4 });
  });

  it('compares with ISA without circular pressure comparison for baro altitude', () => {
    const pts = isaComparison([m(1, { p: isaPressure(1000), t_bme: 8.5 })], get);
    expect(pts[0].altSource).toBe('baro');
    expect(pts[0].alt).toBeCloseTo(1000, -1);
    expect(pts[0].pMeas).toBeNull();
    expect(pts[0].tIsa).toBeCloseTo(8.5, 1);
  });
});

describe('charts helpers', () => {
  it('downsamples but keeps extremes', () => {
    const pts = Array.from({ length: 10000 }, (_, i) => ({ t: i, v: i === 5000 ? 999 : Math.sin(i / 100) }));
    const ds = downsample(pts, 400);
    expect(ds.length).toBeLessThanOrEqual(402);
    expect(ds.some((p) => p.v === 999)).toBe(true);
  });
  it('breaks lines on gaps', () => {
    const b = breakGaps([{ t: 0, v: 1 }, { t: 1000, v: 1 }, { t: 9000, v: 1 }], 3000);
    expect(b.filter((p) => p.v === null)).toHaveLength(1);
  });
  it('converts units', () => {
    expect(convert('t_bme', 100, { temp: 'F', press: 'hPa', accel: 'ms2' })).toBe(212);
    expect(convert('p', 1013.25, { temp: 'C', press: 'mmHg', accel: 'ms2' })).toBeCloseTo(760, 0);
    expect(convert('az', 9.80665, { temp: 'C', press: 'hPa', accel: 'g' })).toBeCloseTo(1);
  });
});

describe('simulator', () => {
  const run = (settings = DEFAULT_SIM, secs = 600, seed = 3) => {
    const e = new SimEngine(settings, seed, 0);
    return { e, lines: e.advance(secs).map((p) => p.line) };
  };

  it('produces valid protocol packets at 1 Hz, deterministic for a seed', () => {
    const a = run(), b = run();
    expect(a.lines).toEqual(b.lines);
    expect(a.lines.length).toBe(600);
    const parsed = a.lines.map((l) => parseLine(l, 'sim'));
    expect(parsed.every((r) => r.kind === 'measurement')).toBe(true);
  });

  it('follows ISA during ascent and bursts at the configured altitude', () => {
    const { e } = run({ ...DEFAULT_SIM, burstAlt: 3000 }, 700);
    expect(e.s.phase).toBe('descent');
    const r = parseLine(e.advance(1)[0].line, 'sim');
    if (r.kind !== 'measurement') throw new Error();
    const alt = (r.m.extra!.sim as { alt: number }).alt;
    expect(r.m.values.p!).toBeCloseTo(isaPressure(alt), -1);
  });

  it('never fills a failed sensor with numbers', () => {
    const { lines } = run({ ...DEFAULT_SIM, faults: { ...DEFAULT_SIM.faults, bh: true, bme: true } }, 30);
    for (const l of lines) {
      const r = parseLine(l, 'sim');
      if (r.kind !== 'measurement') throw new Error();
      expect(r.m.values.lux).toBeNull();
      expect(r.m.values.p).toBeNull();
      expect(r.m.err).toEqual(['bme280', 'bh1750']);
    }
  });

  it('injects corruption, loss and duplicates', () => {
    const { lines } = run({ ...DEFAULT_SIM, faults: { ...DEFAULT_SIM.faults, corrupt: 0.3, loss: 0.2, duplicates: 0.2 } }, 500);
    const bad = lines.filter((l) => parseLine(l, 'sim').kind === 'error').length;
    expect(bad).toBeGreaterThan(60);
    expect(lines.length).toBeLessThan(560);
    expect(new Set(lines).size).toBeLessThan(lines.length);
  });

  it('keeps sensor limits: BH1750 saturates at 65535, MPU6050 clips at ±2 g', () => {
    const { lines } = run({ ...DEFAULT_SIM, light: 150000 }, 120);
    for (const l of lines) {
      const r = parseLine(l, 'sim');
      if (r.kind !== 'measurement') continue;
      expect(r.m.values.lux!).toBeLessThanOrEqual(65535);
      expect(Math.abs(r.m.values.az!)).toBeLessThanOrEqual(19.6);
    }
  });

  it('omits coordinates when the demo GPS is off', () => {
    const { lines } = run({ ...DEFAULT_SIM, gps: false }, 5);
    const r = parseLine(lines[0], 'sim');
    if (r.kind !== 'measurement') throw new Error();
    expect(r.m.values.lat).toBeUndefined();
  });
});
