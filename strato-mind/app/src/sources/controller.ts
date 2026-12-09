/** Управление источниками данных. Интерфейс общается только с этим модулем и со store;
 *  откуда пришли измерения (симулятор, сервер, файл), экранам неизвестно.
 *  У каждого режима свой буфер — данные режимов не смешиваются. */
import { fromServer, parseLine } from '../core/protocol';
import type { ExperimentMeta, Measurement, Mode } from '../core/types';
import { SimEngine, type SimSettings } from '../sim/engine';
import { DEMO_STEPS } from '../sim/demo';
import { useStore, type Counters, type ServerHealth } from '../store/store';
import { api, mixedContentBlocked, serverBase, wsUrl } from './api';

const st = () => useStore.getState();

// ---------- приём измерений: дедупликация, пропуски, пакетная отправка в store ----------
const pending: Record<Mode, Measurement[]> = { sim: [], live: [], replay: [] };
const pendingC: Record<Mode, Partial<Counters>> = { sim: {}, live: {}, replay: {} };
const seen: Record<Mode, Set<string>> = { sim: new Set(), live: new Set(), replay: new Set() };
const lastSeq: Record<Mode, Map<string, number>> = { sim: new Map(), live: new Map(), replay: new Map() };

const bump = (mode: Mode, k: keyof Counters, n = 1) => { pendingC[mode][k] = (pendingC[mode][k] ?? 0) + n; };

export function ingest(mode: Mode, m: Measurement) {
  const key = `${m.dev}:${m.boot}:${m.seq}`;
  if (seen[mode].has(key)) { bump(mode, 'duplicates'); return; }
  seen[mode].add(key);
  if (seen[mode].size > 50000) seen[mode] = new Set([...seen[mode]].slice(-25000));
  const bk = `${m.dev}:${m.boot}`;
  const prev = lastSeq[mode].get(bk);
  if (prev != null && m.seq > prev + 1) bump(mode, 'lost', m.seq - prev - 1);
  if (prev == null || m.seq > prev) lastSeq[mode].set(bk, m.seq);
  bump(mode, 'received');
  pending[mode].push(m);
}

function resetMode(mode: Mode) {
  pending[mode] = []; pendingC[mode] = {}; seen[mode] = new Set(); lastSeq[mode] = new Map();
  st().clear(mode);
}

function flush() {
  for (const mode of ['sim', 'live', 'replay'] as Mode[]) {
    if (pending[mode].length || Object.keys(pendingC[mode]).length) {
      const ms = pending[mode], c = pendingC[mode];
      pending[mode] = []; pendingC[mode] = {};
      st().append(mode, ms, c);
    }
  }
}
let flushTimer: ReturnType<typeof setInterval> | undefined;
export function startFlushing() { flushTimer ??= setInterval(flush, 200); }

// ---------- SIMULATION ----------
let engine: SimEngine | null = null;
let simTimer: ReturnType<typeof setInterval> | undefined;
let delayed: { due: number; line: string }[] = [];
let seed = 1;

function ensureEngine() {
  engine ??= new SimEngine(st().sim.settings, seed, Date.now());
  return engine;
}

function simTick() {
  const e = ensureEngine();
  const { speed, settings } = st().sim;
  const now = Date.now();
  const delayMs = settings.faults.delay * 1000;
  for (const p of e.advance(0.1 * speed)) {
    delayed.push({ due: now + (delayMs ? delayMs * (0.7 + 0.6 * Math.random()) : 0), line: p.line });
  }
  const due = delayed.filter((d) => d.due <= now);
  delayed = delayed.filter((d) => d.due > now);
  for (const d of due) {
    const r = parseLine(d.line, 'sim', now);
    if (r.kind === 'error') {
      bump('sim', 'corrupt');
      st().log({ level: 'warning', source: 'SIM', message: `${r.error}` });
    } else if (r.kind === 'measurement') {
      const m = r.m;
      m.t = e.startWall + (m.up ?? 0);
      const truth = m.extra?.sim as Measurement['sim'];
      if (truth) { m.sim = truth; delete m.extra!.sim; if (!Object.keys(m.extra!).length) delete m.extra; }
      ingest('sim', m);
    }
  }
  st().setSim({ time: e.s.time, alt: e.s.alt, vz: e.s.vz, phase: e.s.phase, startWall: e.startWall });
  runDemo(e.s.time);
}

export const sim = {
  start() {
    if (simTimer) return;
    ensureEngine();
    simTimer = setInterval(simTick, 100);
    st().setSim({ running: true });
    st().log({ level: 'info', source: 'SIM', message: 'simulation started' });
  },
  pause() {
    if (simTimer) clearInterval(simTimer);
    simTimer = undefined;
    st().setSim({ running: false });
  },
  reset() {
    sim.pause();
    seed++;
    engine = null;
    delayed = [];
    resetMode('sim');
    const e = ensureEngine();
    st().setSim({ time: 0, alt: e.s.alt, vz: 0, phase: e.s.phase, startWall: e.startWall });
  },
  setSpeed(speed: number) { st().setSim({ speed }); },
  update(patch: Partial<SimSettings>) {
    const settings = { ...st().sim.settings, ...patch, faults: { ...st().sim.settings.faults, ...patch.faults } };
    st().setSim({ settings });
    if (engine) engine.settings = structuredClone(settings);
  },
};

// ---------- JURY DEMO ----------
let demoIndex = -1;
function runDemo(simTime: number) {
  const d = st().demo;
  if (!d.active) return;
  while (demoIndex + 1 < DEMO_STEPS.length && simTime >= DEMO_STEPS[demoIndex + 1].at) {
    demoIndex++;
    const step = DEMO_STEPS[demoIndex];
    step.apply?.(sim);
    if (step.page) st().go(step.page);
    st().setDemo({ step: demoIndex });
    if (demoIndex === DEMO_STEPS.length - 1) sim.pause();
  }
}

export const demo = {
  start() {
    setMode('sim');
    sim.update({ profile: 'flight', faults: { ...st().sim.settings.faults, bme: false, mpu: false, bh: false, ds: false, rtc: false, sd: false, freeze: false, spikes: false, outOfRange: false, corrupt: 0, loss: 0, duplicates: 0, delay: 0 } });
    sim.reset();
    demoIndex = -1;
    st().setDemo({ active: true, step: 0, total: DEMO_STEPS.length });
    sim.setSpeed(25);
    runDemo(0);
    sim.start();
  },
  stop() {
    st().setDemo({ active: false });
    demoIndex = -1;
  },
};

// ---------- LIVE LAB (сервер наземной станции по WebSocket) ----------
let ws: WebSocket | null = null;
let wsWanted = false;
let retry = 0;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let healthTimer: ReturnType<typeof setInterval> | undefined;
let watchdog: ReturnType<typeof setInterval> | undefined;
let loadedExperiment: number | null = null;

async function refreshHealth() {
  try {
    const h = await api<ServerHealth>('/api/health', { timeout: 4000 });
    st().setLink({ health: h, clockOffset: h.server.time * 1000 - Date.now() });
    if (h.experiment_id !== loadedExperiment) await loadExperimentTail(h.experiment_id);
  } catch { /* состояние покажет WebSocket */ }
}

/** После переподключения/перезапуска сервера подтягиваем последние измерения текущего эксперимента. */
async function loadExperimentTail(id: number | null) {
  loadedExperiment = id;
  resetMode('live');
  if (id == null) return;
  try {
    const rows = await api<Record<string, unknown>[]>(`/api/experiments/${id}/measurements?tail=5000`, { timeout: 15000 });
    for (const r of rows) {
      const m = fromServer(r, 'live');
      if (m) { m.t = m.rx; ingest('live', m); }
    }
  } catch (e) {
    st().log({ level: 'warning', source: 'LIVE', message: `history load failed: ${(e as Error).message}` });
  }
}

function connectWs() {
  clearTimeout(retryTimer);
  const base = serverBase();
  if (!base) { st().setLink({ ws: 'closed', detail: 'no-address' }); return; }
  if (mixedContentBlocked(base)) { st().setLink({ ws: 'blocked', detail: 'mixed-content' }); return; }
  st().setLink({ ws: 'connecting', detail: base });
  let sock: WebSocket;
  try { sock = new WebSocket(wsUrl(base)); } catch (e) {
    st().setLink({ ws: 'closed', detail: (e as Error).message });
    scheduleRetry();
    return;
  }
  ws = sock;
  sock.onopen = () => {
    retry = 0;
    st().setLink({ ws: 'open', detail: base, lastMessageAt: Date.now() });
    st().log({ level: 'info', source: 'LIVE', message: `connected to ${base}` });
    void refreshHealth();
  };
  sock.onmessage = (ev) => {
    const now = Date.now();
    st().setLink({ lastMessageAt: now });
    let msg: Record<string, unknown>;
    try { msg = JSON.parse(String(ev.data)); } catch { return; }
    switch (msg.type) {
      case 'hello': {
        const h = msg as unknown as ServerHealth;
        st().setLink({ health: h, clockOffset: h.server.time * 1000 - now });
        if (h.experiment_id !== loadedExperiment) void loadExperimentTail(h.experiment_id);
        break;
      }
      case 'packet': {
        const data = msg.data as Record<string, unknown>;
        if (data.experiment_id != null && data.experiment_id !== loadedExperiment) { void refreshHealth(); }
        const m = fromServer(data, 'live');
        if (!m) break;
        const serverRx = m.rx;
        m.t = serverRx;
        m.rx = now;
        st().setLink({ delayMs: Math.max(0, now + st().link.clockOffset - serverRx) });
        ingest('live', m);
        break;
      }
      case 'log':
        st().log({ level: (msg.level as 'info') ?? 'warning', source: `SERVER/${String(msg.source)}`, message: String(msg.message), at: Number(msg.at) * 1000 });
        bump('live', 'corrupt', msg.source === 'packet' ? 1 : 0);
        break;
      case 'station':
        st().setLink({ station: String(msg.text) });
        break;
      case 'serial':
      case 'experiment':
        void refreshHealth();
        break;
    }
  };
  sock.onclose = () => {
    if (ws !== sock) return;
    ws = null;
    st().setLink({ ws: 'closed' });
    if (wsWanted) scheduleRetry();
  };
  sock.onerror = () => { /* за ним последует onclose */ };
}

function scheduleRetry() {
  if (!wsWanted) return;
  retry++;
  const wait = Math.min(10000, 1000 * 2 ** Math.min(retry - 1, 4));
  st().setLink({ detail: `retry ${Math.round(wait / 1000)}s` });
  retryTimer = setTimeout(connectWs, wait);
}

export const live = {
  connect() {
    wsWanted = true;
    retry = 0;
    if (ws) { const old = ws; ws = null; old.close(); }
    connectWs();
    clearInterval(healthTimer);
    healthTimer = setInterval(() => { if (ws?.readyState === WebSocket.OPEN) void refreshHealth(); }, 5000);
    clearInterval(watchdog);
    // если сокет «открыт», но сервер молчит 25 с (ноутбук уснул, Wi-Fi пропал) — переподключаемся
    watchdog = setInterval(() => {
      if (ws?.readyState === WebSocket.OPEN) {
        try { ws.send('ping'); } catch { /* закроется сам */ }
        const last = st().link.lastMessageAt ?? 0;
        if (Date.now() - last > 25000) { const old = ws; ws = null; old.close(); st().setLink({ ws: 'closed' }); scheduleRetry(); }
      }
    }, 10000);
  },
  disconnect() {
    wsWanted = false;
    clearTimeout(retryTimer); clearInterval(healthTimer); clearInterval(watchdog);
    if (ws) { const old = ws; ws = null; old.close(); }
    st().setLink({ ws: 'idle', detail: null });
  },
  refreshHealth,
};

// ---------- REPLAY ----------
let replayData: Measurement[] = [];
let replayTimer: ReturnType<typeof setInterval> | undefined;
let replayClock = 0; // текущее время записи, мс

function replayTick() {
  const r = st().replay;
  if (r.pos >= replayData.length) { replay.pause(); return; }
  replayClock += 100 * r.speed;
  let pos = r.pos;
  const now = Date.now();
  while (pos < replayData.length && replayData[pos].t <= replayClock) {
    ingest('replay', { ...replayData[pos], rx: now });
    pos++;
  }
  // большие паузы в записи пропускаем, чтобы не ждать
  if (pos < replayData.length && replayData[pos].t - replayClock > 5000 * r.speed) replayClock = replayData[pos].t - 100;
  st().setReplay({ pos });
}

export const replay = {
  load(exp: ExperimentMeta, data: Measurement[]) {
    replay.pause();
    replayData = [...data].sort((a, b) => a.t - b.t);
    resetMode('replay');
    replayClock = replayData[0]?.t ?? 0;
    st().setReplay({ exp, total: replayData.length, pos: 0 });
    setMode('replay');
  },
  play() {
    if (replayTimer || !replayData.length) return;
    if (st().replay.pos >= replayData.length) replay.seek(0);
    replayTimer = setInterval(replayTick, 100);
    st().setReplay({ playing: true });
  },
  pause() {
    clearInterval(replayTimer);
    replayTimer = undefined;
    st().setReplay({ playing: false });
  },
  seek(pos: number) {
    pos = Math.max(0, Math.min(replayData.length, Math.round(pos)));
    resetMode('replay');
    const now = Date.now();
    for (const m of replayData.slice(0, pos)) ingest('replay', { ...m, rx: now });
    replayClock = replayData[Math.max(0, pos - 1)]?.t ?? 0;
    st().setReplay({ pos });
    flush();
  },
  setSpeed(speed: number) { st().setReplay({ speed }); },
  all: () => replayData,
};

// ---------- переключение режимов ----------
export function setMode(mode: Mode) {
  const prev = st().mode;
  if (prev === mode) return;
  if (prev === 'sim') { sim.pause(); if (st().demo.active) demo.stop(); }
  if (prev === 'live') live.disconnect();
  if (prev === 'replay') replay.pause();
  flush();
  st().setMode(mode);
  st().log({ level: 'info', source: 'APP', message: `mode: ${prev.toUpperCase()} → ${mode.toUpperCase()}` });
  if (mode === 'live') live.connect();
}

export function initController() {
  startFlushing();
  ensureEngine();
  if (st().mode === 'live') live.connect();
}
