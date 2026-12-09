import { Component, lazy, Suspense, useEffect, type ReactNode } from 'react';
import { Activity, BarChart3, Box, FlaskConical, History, LayoutDashboard, Map as MapIcon, Menu, MoreHorizontal, Presentation, Server, Settings as SettingsIcon, X } from 'lucide-react';
import { useStore, useT } from './store/store';
import { demo, setMode } from './sources/controller';
import { DEMO_STEPS } from './sim/demo';
import ReplayBar from './components/ReplayBar';
import { MODE_META, Segmented, StatusPill } from './components/ui';
import { fmtAge, useLast, useStale } from './lib/hooks';
import type { Mode } from './core/types';
import Dashboard from './pages/Dashboard';
import Telemetry from './pages/Telemetry';
import Simulator from './pages/Simulator';
import Analytics from './pages/Analytics';
import HistoryPage from './pages/History';
import SystemPage from './pages/System';
import SettingsPage from './pages/Settings';

const View3D = lazy(() => import('./pages/View3D'));
const MapPage = lazy(() => import('./pages/MapPage'));

const PAGES = [
  { id: 'dashboard', Icon: LayoutDashboard, ru: 'Обзор', en: 'Dashboard', C: Dashboard },
  { id: 'telemetry', Icon: Activity, ru: 'Телеметрия', en: 'Live Telemetry', C: Telemetry },
  { id: 'view3d', Icon: Box, ru: '3D-модель', en: '3D View', C: View3D },
  { id: 'map', Icon: MapIcon, ru: 'Карта', en: 'Map', C: MapPage },
  { id: 'simulator', Icon: FlaskConical, ru: 'Симулятор', en: 'Flight Simulator', C: Simulator },
  { id: 'analytics', Icon: BarChart3, ru: 'Аналитика', en: 'Analytics', C: Analytics },
  { id: 'history', Icon: History, ru: 'История', en: 'History', C: HistoryPage },
  { id: 'system', Icon: Server, ru: 'Система', en: 'System Status', C: SystemPage },
  { id: 'settings', Icon: SettingsIcon, ru: 'Настройки', en: 'Settings', C: SettingsPage },
] as const;
const PHONE_TABS = ['dashboard', 'telemetry', 'view3d', 'simulator'];

class Boundary extends Component<{ children: ReactNode; resetKey: string }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidUpdate(p: { resetKey: string }) { if (p.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null }); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="panel p-6 text-sm">
        <div className="font-semibold text-bad">Раздел не загрузился / Section failed to load</div>
        <div className="num mt-2 text-ink-3">{this.state.error.message}</div>
        <button className="btn mt-4" onClick={() => this.setState({ error: null })}>↻</button>
      </div>
    );
  }
}

function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden>
        <circle cx="16" cy="16" r="14" fill="none" stroke="var(--color-accent)" strokeWidth="1.5" opacity=".5" />
        <ellipse cx="16" cy="16" rx="14" ry="5" fill="none" stroke="var(--color-accent)" strokeWidth="1.5" transform="rotate(-25 16 16)" />
        <rect x="12" y="12" width="8" height="8" rx="1.5" fill="var(--color-accent)" />
      </svg>
      <div className="leading-none">
        <div className="text-[15px] font-bold tracking-[0.12em]">STRATO-MIND</div>
        <div className="mt-1 text-[10px] font-semibold tracking-[0.22em] text-ink-3">MISSION CONTROL</div>
      </div>
    </div>
  );
}

function LinkIndicator() {
  const t = useT();
  const mode = useStore((s) => s.mode);
  const ws = useStore((s) => s.link.ws);
  const serial = useStore((s) => s.link.health?.serial.state);
  const running = useStore((s) => s.sim.running);
  const playing = useStore((s) => s.replay.playing);
  const data = useStore((s) => s.buffers[s.mode]);
  const lang = useStore((s) => s.settings.lang);
  const last = useLast(data);
  const { stale, age } = useStale(last);

  let st: 'ok' | 'warn' | 'bad' | 'off' | 'stale' = 'off', label = '';
  if (mode === 'sim') { st = running ? 'ok' : 'off'; label = running ? t('Симуляция идёт', 'Simulating') : t('Пауза', 'Paused'); }
  else if (mode === 'replay') { st = playing ? 'ok' : 'off'; label = playing ? t('Воспроизведение', 'Playing') : t('Пауза', 'Paused'); }
  else if (ws !== 'open') { st = 'bad'; label = ws === 'connecting' ? t('Подключение…', 'Connecting…') : t('Нет связи с сервером', 'Server offline'); }
  else if (serial !== 'connected' && serial !== 'waiting') { st = 'warn'; label = t('ESP32 не подключена', 'ESP32 not connected'); }
  else if (stale || serial === 'waiting') { st = 'stale'; label = t('Нет новых данных', 'No new data'); }
  else { st = 'ok'; label = t('Приём данных', 'Receiving'); }

  return (
    <div className="flex items-center gap-3">
      <StatusPill status={st} label={label} />
      <span className={`hidden text-xs sm:inline ${stale ? 'text-warn' : 'text-ink-3'}`}>
        {last ? `${t('посл. измерение', 'last')}: ${fmtAge(age, lang)}` : t('измерений нет', 'no data')}
      </span>
    </div>
  );
}

function DemoOverlay() {
  const t = useT();
  const d = useStore((s) => s.demo);
  const lang = useStore((s) => s.settings.lang);
  if (!d.active) return null;
  const step = DEMO_STEPS[d.step];
  const last = d.step === DEMO_STEPS.length - 1;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-40 flex justify-center px-3 md:bottom-6 md:left-60">
      <div className="pointer-events-auto w-full max-w-xl rounded-2xl border border-mode-sim/40 bg-graphite/95 p-4 shadow-2xl backdrop-blur fade-in" key={d.step}>
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs font-bold tracking-wider text-mode-sim">{t('ДЕМОНСТРАЦИЯ ДЛЯ ЖЮРИ', 'JURY DEMO')} · {d.step + 1}/{DEMO_STEPS.length}</span>
          <button className="btn btn-sm" onClick={() => demo.stop()}><X size={14} />{last ? t('Закрыть', 'Close') : t('Остановить', 'Stop')}</button>
        </div>
        <p className="mt-2 text-sm leading-relaxed">{step?.[lang]}</p>
        <div className="mt-3 h-1 overflow-hidden rounded bg-white/10"><div className="h-full bg-mode-sim transition-all" style={{ width: `${((d.step + 1) / DEMO_STEPS.length) * 100}%` }} /></div>
      </div>
    </div>
  );
}

export default function App() {
  const t = useT();
  const page = useStore((s) => s.page);
  const go = useStore((s) => s.go);
  const mode = useStore((s) => s.mode);
  const menuOpen = useStore((s) => s.menuOpen);
  const setMenu = useStore((s) => s.setMenu);
  const lang = useStore((s) => s.settings.lang);
  const cur = PAGES.find((p) => p.id === page) ?? PAGES[0];
  const meta = MODE_META[mode];

  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  useEffect(() => {
    const onHash = () => { const id = location.hash.slice(2); if (PAGES.some((p) => p.id === id)) useStore.setState({ page: id }); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const nav = (
    <nav className="flex flex-col gap-0.5">
      {PAGES.map(({ id, Icon, ru, en }) => (
        <button key={id} onClick={() => go(id)}
          className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors ${page === id ? 'bg-accent/12 text-accent' : 'text-ink-2 hover:bg-white/4 hover:text-ink'}`}>
          <Icon size={18} />{t(ru, en)}
        </button>
      ))}
      <button onClick={() => demo.start()} className="mt-3 flex items-center gap-3 rounded-lg border border-mode-sim/30 px-3 py-2.5 text-left text-sm font-semibold text-mode-sim hover:bg-mode-sim/10">
        <Presentation size={18} />{t('Демо для жюри', 'Jury demo')}
      </button>
    </nav>
  );

  return (
    <div className="flex h-full">
      {/* боковое меню: планшет и компьютер */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-line bg-[#0c1320] p-4 pt-[max(1.25rem,env(safe-area-inset-top))] md:flex">
        <div className="mb-6 px-1"><Logo /></div>
        {nav}
        <div className="mt-auto px-1 text-[11px] leading-relaxed text-ink-3">YRYS Satellite Launch 2027<br />v1.0 · {t('школьный проект', 'school project')}</div>
      </aside>

      {/* выдвижное меню: телефон */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 md:hidden" onClick={() => setMenu(false)}>
          <div className="absolute inset-0 bg-black/60" />
          <aside className="absolute inset-y-0 left-0 w-72 overflow-y-auto bg-[#0c1320] p-4 pt-[max(1.25rem,env(safe-area-inset-top))] fade-in" onClick={(e) => e.stopPropagation()}>
            <div className="mb-6 flex items-center justify-between"><Logo /><button className="btn btn-sm" onClick={() => setMenu(false)} aria-label="close"><X size={16} /></button></div>
            {nav}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="safe-top sticky top-0 z-30 border-b border-line bg-bg/90 backdrop-blur">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5 md:px-6">
            <button className="btn btn-sm md:hidden" onClick={() => setMenu(true)} aria-label="menu"><Menu size={16} /></button>
            <Segmented<Mode> value={mode} onChange={setMode} size="sm" options={[
              { value: 'sim', label: 'SIMULATION' }, { value: 'live', label: 'LIVE LAB' }, { value: 'replay', label: 'REPLAY' },
            ]} />
            <div className="ml-auto"><LinkIndicator /></div>
          </div>
          <div className={`flex items-center gap-2 px-3 py-1 text-[11px] font-semibold tracking-wide md:px-6 ${mode === 'sim' ? 'sim-stripes' : ''}`}
            style={{ color: meta.color, background: mode === 'sim' ? undefined : `color-mix(in srgb, ${meta.color} 8%, transparent)` }}>
            <span className="font-bold tracking-wider">{meta.name}</span>
            <span className="text-ink-2">— {t(meta.ru, meta.en)}</span>
          </div>
          {mode === 'replay' && <div className="border-t border-line"><ReplayBar /></div>}
        </header>

        <main className="scroll-thin flex-1 overflow-y-auto px-3 pb-28 pt-4 md:px-6 md:pb-8">
          <Boundary resetKey={page}>
            <Suspense fallback={<div className="panel h-96 animate-pulse" />}>
              <cur.C key={cur.id} />
            </Suspense>
          </Boundary>
        </main>

        {/* нижняя панель: телефон */}
        <nav className="safe-bottom fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-[#0c1320]/95 backdrop-blur md:hidden">
          {PAGES.filter((p) => PHONE_TABS.includes(p.id)).map(({ id, Icon, ru, en }) => (
            <button key={id} onClick={() => go(id)} className={`flex flex-col items-center gap-1 py-2 text-[10px] font-semibold ${page === id ? 'text-accent' : 'text-ink-3'}`}>
              <Icon size={20} />{t(ru, en).split(' ')[0]}
            </button>
          ))}
          <button onClick={() => setMenu(true)} className={`flex flex-col items-center gap-1 py-2 text-[10px] font-semibold ${PHONE_TABS.includes(page) ? 'text-ink-3' : 'text-accent'}`}>
            <MoreHorizontal size={20} />{t('Ещё', 'More')}
          </button>
        </nav>
      </div>
      <DemoOverlay />
    </div>
  );
}
