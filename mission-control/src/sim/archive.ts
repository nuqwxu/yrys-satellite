/**
 * Архив завершённых полётов. Хранится в браузере (localStorage), поэтому живёт между визитами,
 * но только на этом компьютере. Каждая запись: параметры, итоги, события и измерения раз в 10 с.
 */
import type { MissionConfig } from './config';
import type { MissionEvent, SimEngine } from './engine';
import { buildReport, type MissionReport } from './report';
import { buildDataset, decodeRow, encodeRow, rowFromLog, type Dataset, type MeasRow } from './dataset';

export const ARCHIVE_KEY = 'yrys.archive.v1';
export const ARCHIVE_MAX = 20;
/** шаг измерений в архиве, с: 3-часовой полёт → ≈ 1000 строк, ≈ 80 КБ */
export const ARCHIVE_STEP_S = 10;

export interface ArchivedFlight {
  id: string;
  savedAt: string;
  cfg: MissionConfig;
  report: MissionReport;
  events: MissionEvent[];
  stepS: number;
  /** строки в порядке COLUMNS, см. encodeRow */
  rows: (number | null)[][];
}

export function snapshotFlight(engine: SimEngine, now = new Date()): ArchivedFlight {
  const log = engine.log;
  const rows: (number | null)[][] = [];
  for (let i = 0; i < log.length; i++) {
    if (log[i].t % ARCHIVE_STEP_S === 0 || i === log.length - 1) rows.push(encodeRow(rowFromLog(log[i])));
  }
  return {
    id: `${now.getTime().toString(36)}-${engine.cfg.seed}`,
    savedAt: now.toISOString(),
    cfg: { ...engine.cfg },
    report: buildReport(engine),
    events: engine.events.map((e) => ({ ...e })),
    stepS: ARCHIVE_STEP_S,
    rows,
  };
}

export const flightRows = (f: ArchivedFlight): MeasRow[] => f.rows.map(decodeRow);

export function flightDataset(f: ArchivedFlight, now = new Date()): Dataset {
  return buildDataset({
    cfg: f.cfg, report: f.report, events: f.events, rows: flightRows(f), sampleIntervalS: f.stepS, recordedAt: f.savedAt,
  }, now);
}

function isFlight(x: unknown): x is ArchivedFlight {
  const f = x as ArchivedFlight;
  return !!f && typeof f.id === 'string' && typeof f.savedAt === 'string' && Array.isArray(f.rows) && !!f.report && !!f.cfg;
}

/** Разбор сохранённого архива; повреждённые записи пропускаются. Новые полёты — первыми. */
export function parseArchive(raw: string | null): ArchivedFlight[] {
  if (!raw) return [];
  try {
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list.filter(isFlight) : [];
  } catch {
    return [];
  }
}

/** Добавить полёт в начало и обрезать архив до ARCHIVE_MAX. */
export function addFlight(list: ArchivedFlight[], f: ArchivedFlight): ArchivedFlight[] {
  return [f, ...list.filter((x) => x.id !== f.id)].slice(0, ARCHIVE_MAX);
}

/**
 * Сохранить архив. Если хранилище переполнено, по одному отбрасываются самые старые полёты.
 * Возвращает то, что реально удалось сохранить.
 */
export function persistArchive(list: ArchivedFlight[], write: (v: string) => boolean): ArchivedFlight[] {
  let cur = list;
  while (!write(JSON.stringify(cur))) {
    if (cur.length === 0) return cur;
    cur = cur.slice(0, -1);
  }
  return cur;
}
