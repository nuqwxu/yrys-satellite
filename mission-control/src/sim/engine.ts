/**
 * Ядро симуляции. Шаг — 1 секунда модельного времени.
 * На каждом шаге: полёт → атмосфера → тепло → питание → датчики → MicroSD → радио.
 * Класс не зависит от React и браузера — его же используют автотесты.
 */
import { airAt, isaAltitudeFromPressure, type AirState } from './atmosphere';
import { HARDWARE, type MissionConfig } from './config';
import { haversineKm, initialKinematics, stepKinematics, type Kinematics, type Phase } from './flight';
import { consumers, stepBattery, stepThermal, thermalResistance, type BatteryState, type Consumer } from './power';
import { linkBudget, loraAirtimeS, type LinkState } from './radio';
import { Rng } from './rng';
import { encodeFrame, FLAG, type TelemetryFrame } from '../telemetry/protocol';

export type FaultId = 'bme' | 'ds' | 'gps' | 'radio' | 'sd';
export const FAULT_IDS: FaultId[] = ['bme', 'ds', 'gps', 'radio', 'sd'];

export interface LogEntry {
  t: number;
  phase: Phase;
  // — истинные значения модели —
  alt: number;
  lat: number;
  lon: number;
  vz: number;
  vh: number;
  tAir: number;
  pAir: number; // гПа
  rhAir: number;
  tIntTrue: number;
  soc: number; // %
  // — показания датчиков (null = датчик не ответил / нет питания) —
  mLat: number | null;
  mLon: number | null;
  mAlt: number | null;
  mAltBaro: number | null;
  mTempExt: number | null;
  mPress: number | null;
  mHum: number | null;
  mTempInt: number | null;
  mVbat: number | null;
  mCurrent: number | null;
  flags: number;
  // — запись и радио —
  saved: boolean;
  sent: boolean;
  received: boolean;
  rssi: number;
  snr: number;
  per: number; // %
  distanceKm: number;
}

export type EventLevel = 'info' | 'warn' | 'error';
export interface MissionEvent {
  t: number;
  level: EventLevel;
  key: string;
  value?: string;
}

export interface Counters {
  samples: number;
  sdRecords: number;
  sdBytes: number;
  sdLost: number;
  sdFlushed: number;
  packetsSent: number;
  packetsReceived: number;
  maxAlt: number;
  burstAlt: number | null;
  burstTime: number | null;
  landingSpeed: number | null;
}

const DT = 1;

export class SimEngine {
  readonly cfg: MissionConfig;
  t = 0;
  kin: Kinematics;
  air: AirState;
  tInt: number;
  battery: BatteryState = { soc: 1, voltage: 4.2, currentMa: 0, powerW: 0, alive: true };
  link: LinkState;
  loads: Consumer[] = [];
  log: LogEntry[] = [];
  /** пакеты, принятые наземной станцией */
  received: TelemetryFrame[] = [];
  events: MissionEvent[] = [];
  faults: Record<FaultId, boolean> = { bme: false, ds: false, gps: false, radio: false, sd: false };
  counters: Counters = {
    samples: 0, sdRecords: 0, sdBytes: 0, sdLost: 0, sdFlushed: 0, packetsSent: 0, packetsReceived: 0,
    maxAlt: 0, burstAlt: null, burstTime: null, landingSpeed: null,
  };
  lastPacket = '';
  airtimeS: number;

  private rng: Rng;
  // постоянные смещения датчиков — в пределах паспортной точности, свои для каждого «экземпляра»
  private bias: { t: number; p: number; h: number; ds: number };
  private sensT: number; // температура чувствительного элемента BME280 (с инерцией)
  private sensRH: number;
  private gpsErr = { n: 0, e: 0, u: 0 }; // коррелированная ошибка GPS, м
  private fading = 0; // медленные замирания радиосигнала, дБ
  private seq = 0;
  private lostStreak = 0;
  private linkDown = false;
  private flagsSeen = 0;
  private lowBatteryWarned = false;

  constructor(cfg: MissionConfig) {
    this.cfg = { ...cfg };
    this.rng = new Rng(cfg.seed);
    const b = HARDWARE.bme280;
    this.bias = {
      t: this.rng.uniform(b.tempAccuracy),
      p: this.rng.uniform(b.pressAccuracyHpa),
      h: this.rng.uniform(b.humAccuracy),
      ds: this.rng.uniform(HARDWARE.ds18b20.accuracy),
    };
    this.kin = initialKinematics(cfg);
    this.air = airAt(cfg.groundElevation, cfg.groundElevation, cfg.groundTempC, cfg.groundRH);
    this.sensT = this.air.tempC;
    this.sensRH = this.air.humidity;
    this.airtimeS = loraAirtimeS(64, cfg.spreadingFactor);
    this.loads = consumers(cfg, this.airtimeS);
    // корпус прогрет работающей электроникой до установившейся температуры
    const railMa = this.loads.reduce((s, c) => s + c.ma, 0);
    const p0 = ((railMa / 1000) * HARDWARE.battery.railV) / HARDWARE.battery.converterEfficiency;
    this.tInt = this.air.tempC + p0 * thermalResistance(cfg);
    this.link = linkBudget(0, 0, cfg.txPowerDbm, cfg.spreadingFactor);
    this.counters.maxAlt = cfg.groundElevation;
  }

  get phase(): Phase {
    return this.kin.phase;
  }
  get finished(): boolean {
    return this.kin.phase === 'landed';
  }
  get last(): LogEntry | undefined {
    return this.log[this.log.length - 1];
  }

  launch(): void {
    if (this.kin.phase !== 'prelaunch') return;
    this.kin.phase = 'ascent';
    this.event('info', 'ev.launch');
  }

  setFault(id: FaultId, on: boolean): void {
    if (this.faults[id] === on) return;
    this.faults[id] = on;
    this.event(on ? 'error' : 'info', on ? `ev.fault.${id}.on` : `ev.fault.${id}.off`);
  }

  private event(level: EventLevel, key: string, value?: string): void {
    this.events.push({ t: this.t, level, key, value });
  }

  private flagOnce(flag: number, key: string): void {
    if (this.flagsSeen & flag) return;
    this.flagsSeen |= flag;
    this.event('warn', key);
  }

  step(): void {
    if (this.kin.phase === 'prelaunch' || this.kin.phase === 'landed') return;
    const cfg = this.cfg;
    const prevAlt = this.kin.alt;
    const vzBefore = this.kin.vz;

    // 1. Полёт
    const burst = stepKinematics(this.kin, cfg, DT);
    this.t += DT;
    if (burst) {
      this.counters.burstAlt = prevAlt;
      this.counters.burstTime = this.t;
      this.event('warn', 'ev.burst', (prevAlt / 1000).toFixed(1));
      this.event('info', 'ev.parachute');
    }
    if (prevAlt < 11000 && this.kin.alt >= 11000 && this.kin.phase === 'ascent') this.event('info', 'ev.tropopause');
    this.counters.maxAlt = Math.max(this.counters.maxAlt, this.kin.alt);
    if (this.finished) {
      this.counters.landingSpeed = Math.abs(vzBefore);
      this.event('info', 'ev.landed', Math.abs(vzBefore).toFixed(1));
    }

    // 2. Атмосфера
    this.air = airAt(this.kin.alt, cfg.groundElevation, cfg.groundTempC, cfg.groundRH);

    // 3. Питание и тепло
    const wasAlive = this.battery.alive;
    this.loads = consumers(cfg, this.airtimeS, true, !this.faults.sd);
    const railMa = this.loads.reduce((s, c) => s + c.ma, 0);
    stepBattery(this.battery, cfg, railMa, this.tInt, DT);
    this.tInt = stepThermal(this.tInt, this.air.tempC, this.battery.powerW, cfg, DT);
    if (wasAlive && !this.battery.alive) this.event('error', 'ev.brownout', this.battery.voltage.toFixed(2));
    if (!this.lowBatteryWarned && this.battery.soc < 0.2 && this.battery.alive) {
      this.lowBatteryWarned = true;
      this.event('warn', 'ev.lowBattery');
    }
    const powered = this.battery.alive;

    // 4. Датчики
    const hw = HARDWARE;
    let flags = 0;
    // BME280: инерция чувствительного элемента (на холоде датчик влажности реагирует медленнее)
    this.sensT += (this.air.tempC - this.sensT) * (1 - Math.exp(-DT / hw.bme280.tempLagS));
    const tauRH = Math.min(600, Math.exp((25 - this.sensT) / 15));
    this.sensRH += (this.air.humidity - this.sensRH) * (1 - Math.exp(-DT / tauRH));
    const pHpa = this.air.pressure / 100;
    let mTempExt: number | null = null;
    let mPress: number | null = null;
    let mHum: number | null = null;
    let mAltBaro: number | null = null;
    if (powered && !this.faults.bme) {
      const pOut = pHpa < hw.bme280.pressMinHpa;
      const tOut = this.sensT < hw.bme280.tempMin;
      if (pOut) {
        flags |= FLAG.PRESS_OUT_OF_RANGE;
        this.flagOnce(FLAG.PRESS_OUT_OF_RANGE, 'ev.pressRange');
      }
      if (tOut) {
        flags |= FLAG.TEMP_OUT_OF_RANGE;
        this.flagOnce(FLAG.TEMP_OUT_OF_RANGE, 'ev.tempRange');
      }
      // вне паспортного диапазона точность не гарантируется — принимаем утроенную погрешность
      const kP = pOut ? 3 : 1;
      const kT = tOut ? 2 : 1;
      mTempExt = round(this.sensT + this.bias.t * kT + this.rng.gauss(hw.bme280.tempNoise), 0.01);
      mPress = Math.max(0, round(pHpa + this.bias.p * kP + this.rng.gauss(hw.bme280.pressNoiseHpa), 0.01));
      mHum = clamp(round(this.sensRH + this.bias.h + this.rng.gauss(hw.bme280.humNoise), 0.1), 0, 100);
      mAltBaro = Math.round(isaAltitudeFromPressure(mPress * 100));
    } else if (powered) {
      flags |= FLAG.BME_FAULT;
    }

    let mTempInt: number | null = null;
    if (powered && !this.faults.ds) {
      mTempInt = round(this.tInt + this.bias.ds + this.rng.gauss(0.03), hw.ds18b20.resolution);
    } else if (powered) {
      flags |= FLAG.DS_FAULT;
    }

    // GPS: ошибка — процесс Гаусса — Маркова с временем корреляции 60 с
    const a = Math.exp(-DT / 60);
    const q = Math.sqrt(1 - a * a);
    this.gpsErr.n = a * this.gpsErr.n + q * this.rng.gauss(hw.gps.horizSigmaM);
    this.gpsErr.e = a * this.gpsErr.e + q * this.rng.gauss(hw.gps.horizSigmaM);
    this.gpsErr.u = a * this.gpsErr.u + q * this.rng.gauss(hw.gps.vertSigmaM);
    let mLat: number | null = null;
    let mLon: number | null = null;
    let mAlt: number | null = null;
    if (powered && !this.faults.gps && this.kin.alt <= hw.gps.maxAltitudeM) {
      mLat = this.kin.lat + this.gpsErr.n / 111320;
      mLon = this.kin.lon + this.gpsErr.e / (111320 * Math.cos((this.kin.lat * Math.PI) / 180));
      mAlt = Math.round(this.kin.alt + this.gpsErr.u);
    } else if (powered) {
      flags |= FLAG.GPS_NO_FIX;
    }

    const mVbat = powered ? round(this.battery.voltage + this.rng.gauss(0.002), hw.ina219.voltResolution) : null;
    const mCurrent = powered ? round(this.battery.currentMa * (1 + this.rng.gauss(0.003)), hw.ina219.currentResolutionMa) : null;
    if (this.faults.sd) flags |= FLAG.SD_FAULT;

    // 5. Радио
    const groundKm = haversineKm(cfg.launchLat, cfg.launchLon, this.kin.lat, this.kin.lon);
    const af = Math.exp(-DT / 20);
    this.fading = af * this.fading + Math.sqrt(1 - af * af) * this.rng.gauss(2);
    this.link = linkBudget(groundKm, this.kin.alt - cfg.groundElevation, cfg.txPowerDbm, cfg.spreadingFactor, this.fading);
    let sent = false;
    let received = false;
    const frame: TelemetryFrame = {
      seq: this.seq, t: this.t, lat: mLat, lon: mLon, alt: mAlt, tempExt: mTempExt, pressure: mPress,
      humidity: mHum, tempInt: mTempInt, vbat: mVbat, flags,
    };
    if (powered && this.t % cfg.telemetryIntervalS === 0) {
      sent = true;
      this.seq++;
      frame.seq = this.seq;
      this.lastPacket = encodeFrame(frame);
      this.counters.packetsSent++;
      received = !this.faults.radio && this.link.inSight && this.rng.next() >= this.link.per;
      if (received) {
        this.counters.packetsReceived++;
        this.received.push({ ...frame, rssi: Math.round(this.link.rssi), snr: round(Math.min(this.link.snr, 12), 0.1) }); // микросхема SX1278 не измеряет SNR выше ≈ +12 дБ
        if (this.linkDown) {
          this.linkDown = false;
          this.event('info', 'ev.linkRestored');
        }
        this.lostStreak = 0;
      } else if (++this.lostStreak === 3 && !this.linkDown) {
        this.linkDown = true;
        this.event('warn', this.link.inSight ? 'ev.linkLost' : 'ev.linkHorizon');
      }
    }

    // 6. MicroSD: запись каждую секунду, сброс буфера на карту каждые N записей
    let saved = false;
    if (powered) {
      this.counters.samples++;
      if (!this.faults.sd) {
        saved = true;
        this.counters.sdRecords++;
        this.counters.sdBytes += encodeFrame(frame).length + 2;
        if (this.counters.sdRecords % hw.sd.flushEvery === 0) this.counters.sdFlushed = this.counters.sdRecords;
      } else {
        this.counters.sdLost++;
      }
    }
    if (this.finished) this.counters.sdFlushed = this.counters.sdRecords;

    this.log.push({
      t: this.t, phase: this.kin.phase,
      alt: this.kin.alt, lat: this.kin.lat, lon: this.kin.lon, vz: this.kin.vz, vh: this.kin.vh,
      tAir: this.air.tempC, pAir: pHpa, rhAir: this.air.humidity, tIntTrue: this.tInt, soc: this.battery.soc * 100,
      mLat, mLon, mAlt, mAltBaro, mTempExt, mPress, mHum, mTempInt, mVbat, mCurrent, flags,
      saved, sent, received,
      rssi: this.link.rssi, snr: this.link.snr, per: this.link.per * 100, distanceKm: this.link.distanceKm,
    });
  }

  /** Прогнать миссию до конца (для тестов и мгновенного отчёта). */
  runToEnd(maxSteps = 24 * 3600): void {
    this.launch();
    for (let i = 0; i < maxSteps && !this.finished; i++) this.step();
  }
}

function round(v: number, step: number): number {
  return Number((Math.round(v / step) * step).toFixed(4));
}
function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
