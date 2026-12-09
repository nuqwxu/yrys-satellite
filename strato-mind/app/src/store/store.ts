import { create } from 'zustand';
import type { Calibration } from '../core/derived';
import { DEFAULT_UNITS, type Units } from '../core/units';
import type { ExperimentMeta, LogEntry, Measurement, Mode } from '../core/types';
import { DEFAULT_SIM, type SimSettings } from '../sim/engine';

/** Максимум измерений в памяти на режим: дальше старые вытесняются (графики не тормозят). */
export const MAX_BUFFER = 20000;

export interface Settings {
  lang: 'ru' | 'en';
  units: Units;
  serverUrl: string;   // '' — тот же адрес, с которого открыто приложение
  cal: Calibration;
  staleSec: number;
  p0: number;          // давление у земли для барометрической высоты, гПа
}

export interface Counters { received: number; corrupt: number; duplicates: number; lost: number }
const zero = (): Counters => ({ received: 0, corrupt: 0, duplicates: 0, lost: 0 });

export type WsState = 'idle' | 'connecting' | 'open' | 'closed' | 'blocked';

export interface ServerHealth {
  server: { version: string; protocol: number; time: number; lan: string[] };
  serial: { state: string; port: string | null; baud: number; detail: string | null; last_line_at: number | null; bytes_in: number };
  database: { ok: boolean; error: string | null; path: string; experiments?: number; measurements?: number; pending: number; size_bytes?: number };
  stats: { ok: number; corrupt: number; duplicates: number; gaps: number; lost: number; station: number; not_stored: number; last_packet_at: number | null };
  experiment_id: number | null;
}

export interface LinkStatus {
  ws: WsState;
  detail: string | null;
  health: ServerHealth | null;
  lastMessageAt: number | null;
  clockOffset: number;   // часы сервера − часы телефона, мс
  delayMs: number | null;
  station: string | null;
}

export interface SimView { running: boolean; speed: number; settings: SimSettings; time: number; alt: number; vz: number; phase: string; startWall: number }
export interface ReplayView { exp: ExperimentMeta | null; total: number; pos: number; playing: boolean; speed: number }
export interface DemoView { active: boolean; step: number; total: number }

interface State {
  mode: Mode;
  buffers: Record<Mode, Measurement[]>;
  counters: Record<Mode, Counters>;
  logs: LogEntry[];
  link: LinkStatus;
  sim: SimView;
  replay: ReplayView;
  demo: DemoView;
  settings: Settings;
  page: string;
  menuOpen: boolean;

  setMode(m: Mode): void;
  append(mode: Mode, ms: Measurement[], counters?: Partial<Counters>): void;
  replaceBuffer(mode: Mode, ms: Measurement[]): void;
  clear(mode: Mode): void;
  log(e: Omit<LogEntry, 'at'> & { at?: number }): void;
  setLink(p: Partial<LinkStatus>): void;
  setSim(p: Partial<SimView>): void;
  setReplay(p: Partial<ReplayView>): void;
  setDemo(p: Partial<DemoView>): void;
  setSettings(p: Partial<Settings>): void;
  go(page: string): void;
  setMenu(open: boolean): void;
}

const SETTINGS_KEY = 'strato.settings.v1';
const defaults: Settings = {
  lang: typeof navigator !== 'undefined' && !navigator.language?.startsWith('ru') ? 'en' : 'ru',
  units: DEFAULT_UNITS, serverUrl: '', cal: {}, staleSec: 5, p0: 1013.25,
};

function loadSettings(): Settings {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(SETTINGS_KEY) : null;
    if (raw) { const s = JSON.parse(raw); return { ...defaults, ...s, units: { ...DEFAULT_UNITS, ...s.units } }; }
  } catch { /* повреждённые настройки — берём стандартные */ }
  return defaults;
}

const initialPage = () => (typeof location !== 'undefined' && location.hash.slice(2)) || 'dashboard';

export const useStore = create<State>((set, get) => ({
  mode: 'sim',
  buffers: { sim: [], live: [], replay: [] },
  counters: { sim: zero(), live: zero(), replay: zero() },
  logs: [],
  link: { ws: 'idle', detail: null, health: null, lastMessageAt: null, clockOffset: 0, delayMs: null, station: null },
  sim: { running: false, speed: 10, settings: structuredClone(DEFAULT_SIM), time: 0, alt: 0, vz: 0, phase: 'pad', startWall: Date.now() },
  replay: { exp: null, total: 0, pos: 0, playing: false, speed: 10 },
  demo: { active: false, step: 0, total: 0 },
  settings: loadSettings(),
  page: initialPage(),
  menuOpen: false,

  setMode: (mode) => set({ mode }),
  append: (mode, ms, c) => set((s) => {
    const cur = s.buffers[mode];
    let next = ms.length ? cur.concat(ms) : cur;
    if (next.length > MAX_BUFFER) next = next.slice(next.length - MAX_BUFFER);
    const cc = { ...s.counters[mode] };
    if (c) for (const k of Object.keys(c) as (keyof Counters)[]) cc[k] += c[k] ?? 0;
    return { buffers: { ...s.buffers, [mode]: next }, counters: { ...s.counters, [mode]: cc } };
  }),
  replaceBuffer: (mode, ms) => set((s) => ({ buffers: { ...s.buffers, [mode]: ms.slice(-MAX_BUFFER) } })),
  clear: (mode) => set((s) => ({ buffers: { ...s.buffers, [mode]: [] }, counters: { ...s.counters, [mode]: zero() } })),
  log: (e) => set((s) => ({ logs: [{ at: Date.now(), ...e }, ...s.logs].slice(0, 500) })),
  setLink: (p) => set((s) => ({ link: { ...s.link, ...p } })),
  setSim: (p) => set((s) => ({ sim: { ...s.sim, ...p } })),
  setReplay: (p) => set((s) => ({ replay: { ...s.replay, ...p } })),
  setDemo: (p) => set((s) => ({ demo: { ...s.demo, ...p } })),
  setSettings: (p) => {
    const settings = { ...get().settings, ...p };
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* приватный режим */ }
    set({ settings });
  },
  go: (page) => {
    if (typeof history !== 'undefined') history.replaceState(null, '', `#/${page}`);
    set({ page, menuOpen: false });
  },
  setMenu: (menuOpen) => set({ menuOpen }),
}));

/** Данные текущего режима */
export const useData = () => useStore((s) => s.buffers[s.mode]);
export const useT = () => {
  const lang = useStore((s) => s.settings.lang);
  return (ru: string, en: string) => (lang === 'ru' ? ru : en);
};
