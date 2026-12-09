/** Протокол v1 — зеркало server/app/protocol.py. Строка: $<JSON>*XX, XX = XOR байтов JSON. */
import { FIELDS } from './sensors';
import type { FieldKey, Flag, Measurement, Origin } from './types';

export const PROTOCOL_VERSION = 1;

export function checksum(payload: string): string {
  let c = 0;
  for (const b of new TextEncoder().encode(payload)) c ^= b;
  return c.toString(16).toUpperCase().padStart(2, '0');
}

export function frame(obj: Record<string, unknown>): string {
  const payload = JSON.stringify(obj);
  return `$${payload}*${checksum(payload)}`;
}

export type ParseResult =
  | { kind: 'measurement'; m: Measurement }
  | { kind: 'station'; text: string }
  | { kind: 'error'; error: string; raw: string };

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export function validate(obj: unknown, origin: Origin, rx: number): ParseResult {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { kind: 'error', error: 'payload is not a JSON object', raw: '' };
  const o = obj as Record<string, unknown>;
  if (o.v !== PROTOCOL_VERSION) return { kind: 'error', error: `unsupported protocol version: ${String(o.v)}`, raw: '' };
  if (!Number.isInteger(o.seq) || (o.seq as number) < 0) return { kind: 'error', error: "field 'seq' must be a non-negative integer", raw: '' };
  if (!Number.isInteger(o.boot) || (o.boot as number) < 0) return { kind: 'error', error: "field 'boot' must be a non-negative integer", raw: '' };

  const values: Measurement['values'] = {};
  const flags: Measurement['flags'] = {};
  for (const f of FIELDS) {
    const raw = o[f.key];
    if (raw === undefined) continue;
    if (raw === null) { values[f.key] = null; flags[f.key] = 'missing'; continue; }
    if (!isNum(raw)) { values[f.key] = null; flags[f.key] = 'invalid'; continue; }
    values[f.key] = raw;
    if (raw < f.plausible[0] || raw > f.plausible[1]) flags[f.key] = 'invalid';
    else if (raw < f.spec[0] || raw > f.spec[1]) flags[f.key] = 'out_of_spec';
  }
  const rtc = typeof o.rtc === 'string' ? o.rtc : null;
  const known = new Set(['v', 'dev', 'boot', 'seq', 'rtc', 'up', 'err', 'crc', ...FIELDS.map((f) => f.key)]);
  const extra = Object.fromEntries(Object.entries(o).filter(([k]) => !known.has(k)));
  const m: Measurement = {
    t: rx,
    rx,
    dev: String(o.dev ?? 'SAT1').slice(0, 32),
    boot: o.boot as number,
    seq: o.seq as number,
    rtc,
    up: isNum(o.up) ? Math.trunc(o.up) : null,
    values,
    flags,
    err: Array.isArray(o.err) ? o.err.filter((e): e is string => typeof e === 'string').slice(0, 16) : [],
    origin,
  };
  if (Object.keys(extra).length) m.extra = extra;
  return { kind: 'measurement', m };
}

export function parseLine(line: string, origin: Origin, rx = Date.now(), requireChecksum = true): ParseResult {
  const s = line.trim().replace(/^﻿/, '');
  if (!s) return { kind: 'error', error: 'empty line', raw: s };
  if (s.length > 2048) return { kind: 'error', error: 'line too long', raw: s.slice(0, 200) };
  if (s.startsWith('#')) return { kind: 'station', text: s.slice(1).trim() };
  let payload: string;
  if (s.startsWith('$')) {
    const star = s.lastIndexOf('*');
    if (star === -1) return { kind: 'error', error: 'missing checksum', raw: s };
    payload = s.slice(1, star);
    const got = s.slice(star + 1).toUpperCase();
    const want = checksum(payload);
    if (got !== want) return { kind: 'error', error: `checksum mismatch (got ${got}, expected ${want})`, raw: s };
  } else if (s.startsWith('{') && !requireChecksum) {
    payload = s;
  } else {
    return { kind: 'error', error: 'not a STRATO-MIND packet', raw: s.slice(0, 200) };
  }
  let obj: unknown;
  try {
    obj = JSON.parse(payload);
  } catch {
    return { kind: 'error', error: 'broken JSON', raw: s.slice(0, 200) };
  }
  const r = validate(obj, origin, rx);
  if (r.kind === 'error') r.raw = s.slice(0, 200);
  return r;
}

/** Время измерения: часы DS3231, если похожи на правду, иначе время получения. */
export function rtcTime(rtc: string | null): number | null {
  if (!rtc) return null;
  const t = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(rtc) ? rtc : rtc + 'Z');
  return Number.isFinite(t) && t > Date.UTC(2020, 0, 1) ? t : null;
}

/** Пакет от сервера (WebSocket или REST) → Measurement. */
export function fromServer(p: Record<string, unknown>, origin: Origin): Measurement | null {
  const rx = isNum(p.received_at) ? p.received_at * 1000 : Date.now();
  const r = validate(p, origin, rx);
  if (r.kind !== 'measurement') return null;
  // сервер уже проверил значения; его флаги главнее
  if (p.flags && typeof p.flags === 'object') r.m.flags = p.flags as Partial<Record<FieldKey, Flag>>;
  r.m.stored = p.stored !== false;
  return r.m;
}

/** Файл с MicroSD: строки пакетов или CSV с заголовком из имён полей. */
export function parseImportFile(text: string): { rows: Measurement[]; errors: string[] } {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const rows: Measurement[] = [];
  const errors: string[] = [];
  if (!lines.length) return { rows, errors: ['file is empty'] };
  const base = Date.now();
  const place = (m: Measurement, i: number) => {
    m.t = rtcTime(m.rtc) ?? (m.up != null ? base + m.up : base + i * 1000);
    m.rx = m.t;
    rows.push(m);
  };
  const first = lines[0].trim().replace(/^﻿/, '');
  if (/^[${#]/.test(first)) {
    lines.forEach((l, i) => {
      const r = parseLine(l, 'microsd', 0, false);
      if (r.kind === 'measurement') place(r.m, i);
      else if (r.kind === 'error') errors.push(`line ${i + 1}: ${r.error}`);
    });
  } else {
    const head = splitCsv(first).map((h) => h.trim());
    const ints = new Set(['seq', 'boot', 'up', 'v']);
    const nums = new Set([...FIELDS.map((f) => f.key as string), ...ints]);
    lines.slice(1).forEach((l, i) => {
      const cells = splitCsv(l);
      const o: Record<string, unknown> = { v: 1, boot: 0 };
      head.forEach((h, j) => {
        const v = (cells[j] ?? '').trim();
        if (nums.has(h)) {
          if (v === '' || /^(null|nan)$/i.test(v)) o[h] = null;
          else { const n = Number(v); o[h] = Number.isFinite(n) ? (ints.has(h) ? Math.trunc(n) : n) : v; }
        } else if (h === 'err') o.err = v.split(/[|;]/).filter(Boolean);
        else if (h) o[h] = v || null;
      });
      if (o.boot === null) o.boot = 0;
      const r = validate(o, 'microsd', 0);
      if (r.kind === 'measurement') place(r.m, i);
      else if (r.kind === 'error') errors.push(`row ${i + 2}: ${r.error}`);
    });
  }
  return { rows, errors };
}

function splitCsv(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out;
}
