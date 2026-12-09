/** Симулятор атмосферного эксперимента. Все данные — СИМУЛИРОВАННЫЕ.
 *  Генерирует строки протокола v1 ($JSON*XX), как настоящая прошивка, поэтому
 *  проверка контрольной суммы, дубликатов и пропусков работает так же, как в LIVE LAB. */
import { frame } from '../core/protocol';
import { isaDensity, isaPressure, isaTemperature } from '../core/isa';
import { G } from '../core/derived';

export interface SimFaults {
  bme: boolean; mpu: boolean; bh: boolean; ds: boolean; rtc: boolean; sd: boolean;
  freeze: boolean;     // BME280 «завис»: повторяет одно значение
  spikes: boolean;     // случайные выбросы
  outOfRange: boolean; // физически невозможные значения
  corrupt: number;     // доля повреждённых строк 0..1
  loss: number;        // доля потерянных пакетов 0..1
  duplicates: number;  // доля повторов 0..1
  delay: number;       // задержка доставки, с
}

export interface SimSettings {
  profile: 'flight' | 'manual';
  manualAlt: number;   // м
  burstAlt: number;    // м
  ascentRate: number;  // м/с
  tempOffset: number;  // °C относительно МСА
  pressOffset: number; // гПа у земли
  humidity: number;    // % у земли
  light: number;       // лк у земли
  gps: boolean;        // демонстрационный GPS
  launchLat: number;
  launchLon: number;
  faults: SimFaults;
}

export const DEFAULT_FAULTS: SimFaults = {
  bme: false, mpu: false, bh: false, ds: false, rtc: false, sd: false,
  freeze: false, spikes: false, outOfRange: false, corrupt: 0, loss: 0, duplicates: 0, delay: 0,
};

export const DEFAULT_SIM: SimSettings = {
  profile: 'flight', manualAlt: 0, burstAlt: 28000, ascentRate: 5,
  tempOffset: 0, pressOffset: 0, humidity: 55, light: 30000,
  gps: true, launchLat: 51.0906, launchLon: 71.4181, // Астана — условная демо-точка
  faults: { ...DEFAULT_FAULTS },
};

export type Phase = 'pad' | 'ascent' | 'descent' | 'landed' | 'manual';

export interface SimState {
  time: number; alt: number; vz: number; phase: Phase;
  lat: number; lon: number;
  roll: number; pitch: number; yaw: number;   // градусы (истина модели)
  tDs: number; tMpu: number;
  seq: number; boot: number;
  frozen: { t: number; rh: number; p: number } | null;
  shock: number;  // оставшееся время удара после разрыва оболочки
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SimPacket { line: string; at: number /* сек симуляции */ }

const PAD_TIME = 20;
const r1 = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

export class SimEngine {
  s: SimState;
  settings: SimSettings;
  private rnd: () => number;
  private nextPacket = 0;
  readonly startWall: number;

  constructor(settings: SimSettings = DEFAULT_SIM, seed = 1, startWall = Date.now()) {
    this.settings = structuredClone(settings);
    this.rnd = mulberry32(seed);
    this.startWall = startWall;
    const t0 = isaTemperature(0) + settings.tempOffset;
    this.s = {
      time: 0, alt: settings.profile === 'manual' ? settings.manualAlt : 0, vz: 0,
      phase: settings.profile === 'manual' ? 'manual' : 'pad',
      lat: settings.launchLat, lon: settings.launchLon,
      roll: 0, pitch: 0, yaw: 0, tDs: t0, tMpu: t0 + 8,
      seq: 0, boot: (seed * 2654435761) >>> 16, frozen: null, shock: 0,
    };
  }

  private gauss(sd: number) {
    const u = Math.max(1e-9, this.rnd()), v = this.rnd();
    return sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  /** Продвинуть модель на dt секунд; вернуть пакеты (1 Гц), которые «отправил» спутник. */
  advance(dt: number): SimPacket[] {
    const out: SimPacket[] = [];
    let left = dt;
    while (left > 1e-9) {
      const h = Math.min(0.1, left);
      this.physics(h);
      left -= h;
      if (this.s.time >= this.nextPacket) {
        this.nextPacket += 1;
        out.push(...this.packet());
      }
    }
    return out;
  }

  private physics(dt: number) {
    const s = this.s, cfg = this.settings;
    s.time += dt;
    // --- вертикальное движение
    if (cfg.profile === 'manual') {
      s.phase = 'manual';
      s.vz = Math.max(-30, Math.min(30, (cfg.manualAlt - s.alt) * 0.08));
    } else if (s.phase === 'manual') {
      s.phase = s.alt > 5 ? 'ascent' : 'pad';
    }
    if (s.phase === 'pad') {
      s.vz = 0;
      if (s.time > PAD_TIME) s.phase = 'ascent';
    } else if (s.phase === 'ascent') {
      s.vz = cfg.ascentRate * (1 + 0.06 * Math.sin(s.time / 40));
      if (s.alt >= cfg.burstAlt) { s.phase = 'descent'; s.shock = 2; }
    } else if (s.phase === 'descent') {
      // парашют: скорость падения растёт в разреженном воздухе
      s.vz = -5.5 * Math.sqrt(1.225 / Math.max(isaDensity(s.alt), 0.005));
      if (s.alt <= 0) { s.alt = 0; s.vz = 0; s.phase = 'landed'; }
    } else if (s.phase === 'landed') s.vz = 0;
    s.alt = Math.max(0, s.alt + s.vz * dt);

    // --- дрейф по ветру (демо): струйное течение около 11 км
    if (s.phase !== 'pad' && s.phase !== 'landed') {
      const wind = 4 + 22 * Math.exp(-(((s.alt - 11000) / 4500) ** 2));
      const dir = (70 * Math.PI) / 180;
      s.lat += (wind * Math.cos(dir) * dt) / 111_320;
      s.lon += (wind * Math.sin(dir) * dt) / (111_320 * Math.cos((s.lat * Math.PI) / 180));
    }

    // --- ориентация: качание на подвесе + медленное вращение
    const moving = s.phase === 'ascent' || s.phase === 'descent' || s.phase === 'manual';
    const amp = s.phase === 'descent' ? 14 : moving ? 5 : 0.3;
    s.roll = amp * Math.sin(s.time * 0.9) + this.gauss(0.05);
    s.pitch = amp * 0.7 * Math.sin(s.time * 0.63 + 1.3) + this.gauss(0.05);
    s.yaw = (s.yaw + (moving ? (s.phase === 'descent' ? 25 : 6) : 0) * dt) % 360;
    s.shock = Math.max(0, s.shock - dt);

    // --- тепловая инерция: DS18B20 (τ≈90 с), MPU6050 внутри корпуса (τ≈300 с, греется электроникой)
    const tAir = isaTemperature(s.alt) + cfg.tempOffset;
    s.tDs += ((tAir - s.tDs) * dt) / 90;
    s.tMpu += ((tAir + 12 - s.tMpu) * dt) / 300;
  }

  private packet(): SimPacket[] {
    const s = this.s, cfg = this.settings, f = cfg.faults;
    s.seq++;
    if (this.rnd() < f.loss) return [];   // пакет потерян в радиоканале

    const tAir = isaTemperature(s.alt) + cfg.tempOffset;
    const p0 = isaPressure(s.alt);
    let t = tAir + this.gauss(0.08);
    let p = p0 + cfg.pressOffset * (p0 / 1013.25) + this.gauss(0.04);
    let rh = Math.max(0.5, Math.min(100, cfg.humidity * Math.exp(-s.alt / 2800) + this.gauss(0.4)));
    if (f.freeze) {
      s.frozen ??= { t: r1(t), rh: r1(rh, 1), p: r1(p) };
      ({ t, rh, p } = s.frozen);
    } else s.frozen = null;

    // освещённость: меньше атмосферы над головой + датчик поворачивается к Солнцу и от него
    const above = 1 + 0.45 * Math.min(1, s.alt / 20000);
    const facing = 0.62 + 0.38 * Math.cos((s.yaw * Math.PI) / 180);
    let lux = Math.max(0, cfg.light * above * facing * (1 + this.gauss(0.02)));
    lux = Math.min(65535, lux); // BH1750 насыщается

    // акселерометр: вектор тяжести в осях корпуса + качание + удар при разрыве оболочки
    const rr = (s.roll * Math.PI) / 180, pp = (s.pitch * Math.PI) / 180;
    const swing = s.phase === 'descent' ? 1.2 : 0.25;
    const shock = s.shock > 0 ? 14 * this.rnd() : 0;
    const clip = (v: number) => Math.max(-19.6, Math.min(19.6, v)); // ±2 g — предел датчика
    const ax = clip(-G * Math.sin(pp) + this.gauss(0.04 + swing * 0.2) + shock * 0.5);
    const ay = clip(G * Math.sin(rr) * Math.cos(pp) + this.gauss(0.04 + swing * 0.2) + shock * 0.3);
    const az = clip(G * Math.cos(rr) * Math.cos(pp) + this.gauss(0.04 + swing * 0.2) + shock);
    const spin = s.phase === 'descent' ? 25 : s.phase === 'ascent' || s.phase === 'manual' ? 6 : 0;

    const obj: Record<string, unknown> = {
      v: 1, dev: 'SAT1', boot: s.boot, seq: s.seq,
      rtc: f.rtc ? null : new Date(this.startWall + s.time * 1000).toISOString().slice(0, 19) + 'Z',
      up: Math.round(s.time * 1000),
      t_bme: f.bme ? null : r1(t), rh: f.bme ? null : r1(rh, 1), p: f.bme ? null : r1(p),
      t_ds: f.ds ? null : r1(s.tDs + 0.15 + this.gauss(0.03), 2),
      lux: f.bh ? null : Math.round(lux),
      ax: f.mpu ? null : r1(ax), ay: f.mpu ? null : r1(ay), az: f.mpu ? null : r1(az),
      gx: f.mpu ? null : r1(amp(s) * 0.9 * Math.cos(s.time * 0.9) + this.gauss(0.3), 1),
      gy: f.mpu ? null : r1(amp(s) * 0.44 * Math.cos(s.time * 0.63 + 1.3) + this.gauss(0.3), 1),
      gz: f.mpu ? null : r1(spin + this.gauss(0.3), 1),
      t_mpu: f.mpu ? null : r1(s.tMpu, 1),
      err: [f.bme && 'bme280', f.mpu && 'mpu6050', f.bh && 'bh1750', f.ds && 'ds18b20', f.rtc && 'ds3231', f.sd && 'sd'].filter(Boolean),
      // «истина» модели — только в симуляции, приложение показывает её с меткой SIMULATED
      sim: { alt: Math.round(s.alt), yaw: r1(s.yaw, 1), vz: r1(s.vz, 1), phase: s.phase },
    };
    if (cfg.gps) Object.assign(obj, { lat: r1(s.lat, 6), lon: r1(s.lon, 6), alt_gps: Math.round(s.alt + this.gauss(8)) });

    if (f.spikes && this.rnd() < 0.04) {
      const k = (['t_bme', 'p', 'rh'] as const)[Math.floor(this.rnd() * 3)];
      if (typeof obj[k] === 'number') obj[k] = r1((obj[k] as number) + (k === 'p' ? 25 : 18) * (this.rnd() < 0.5 ? -1 : 1));
    }
    if (f.outOfRange && this.rnd() < 0.08) {
      if (this.rnd() < 0.5) obj.rh = 137.5; else obj.t_bme = 151.2;
    }

    let line = frame(obj);
    if (this.rnd() < f.corrupt) {
      // повреждение в канале: меняем символ или обрываем строку
      const i = 2 + Math.floor(this.rnd() * (line.length - 6));
      line = this.rnd() < 0.5 ? line.slice(0, i) + String.fromCharCode(33 + Math.floor(this.rnd() * 90)) + line.slice(i + 1) : line.slice(0, i);
    }
    const out = [{ line, at: s.time }];
    if (this.rnd() < f.duplicates) out.push({ line, at: s.time });
    return out;

    function amp(st: SimState) { return st.phase === 'descent' ? 14 : st.phase === 'pad' || st.phase === 'landed' ? 0.3 : 5; }
  }
}
