import { Component, lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Activity, BarChart3, Box, Download, FlaskConical, History, LayoutDashboard, Map as MapIcon, MoreHorizontal, Pause, Play, Presentation, RotateCcw, Server, Settings as SettingsIcon, X } from 'lucide-react';
import { useStore, useT } from './store/store';
import { demo, replay, setMode, sim } from './sources/controller';
import { DEMO_STEPS } from './sim/demo';
import { APP_BUILD, checkUpdate, type UpdateInfo } from './lib/update';
import { MODE_META } from './components/ui';
import { fmtAge, fmtTime, useLast, useStale } from './lib/hooks';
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
  { id: 'telemetry', Icon: Activity, ru: 'Телеметрия', en: 'Telemetry', C: Telemetry },
  { id: 'view3d', Icon: Box, ru: '3D-модель', en: '3D View', C: View3D },
  { id: 'map', Icon: MapIcon, ru: 'Карта', en: 'Map', C: MapPage },
  { id: 'simulator', Icon: FlaskConical, ru: 'Симулятор', en: 'Simulator', C: Simulator },
  { id: 'analytics', Icon: BarChart3, ru: 'Аналитика', en: 'Analytics', C: Analytics },
  { id: 'history', Icon: History, ru: 'История', en: 'History', C: HistoryPage },
  { id: 'system', Icon: Server, ru: 'Система', en: 'System', C: SystemPage },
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

/** Фон «вид из стратосферы»: звёзды и край Земли, который поднимается под подвал в конце страницы */
function SpaceBackdrop({ page }: { page: string }) {
  useEffect(() => {
    const root = document.documentElement;
    let raf = 0;
    const update = () => {
      raf = 0;
      const footer = document.querySelector<HTMLElement>('.site-footer');
      const left = root.scrollHeight - window.innerHeight - window.scrollY;
      const r = (document.querySelector<HTMLElement>('.earth')?.offsetWidth ?? 2400) / 2;
      const half = Math.min(window.innerWidth / 2, r * 0.9);
      const drop = r - Math.sqrt(r * r - half * half);
      const atEnd = 96 - ((footer?.offsetHeight ?? 0) + drop + 24);
      root.style.setProperty('--earth-shift', `${Math.min(380, atEnd + Math.max(0, left)).toFixed(1)}px`);
    };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    const ro = new ResizeObserver(schedule);
    ro.observe(document.body);
    return () => { window.removeEventListener('scroll', schedule); window.removeEventListener('resize', schedule); ro.disconnect(); cancelAnimationFrame(raf); };
  }, [page]);
  return (
    <div className="space" aria-hidden="true">
      <div className="stars-far" /><div className="stars-near" /><div className="shooting-star" /><div className="earth" />
    </div>
  );
}

/** Знак YRYS (аэростат на стропе + спутник) и надпись STRATO-MIND */
function Logo({ compact }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      <svg viewBox="0 0 32 32" width={28} height={28} aria-hidden="true" className="text-white">
        <circle cx="16" cy="10.5" r="7.75" fill="none" stroke="currentColor" strokeWidth="2.5" />
        <path d="M16 18.25v4.25" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
        <rect x="11.5" y="22.5" width="9" height="7" rx="1.75" fill="var(--color-accent)" />
      </svg>
      <span className="flex items-baseline gap-2">
        <b className="text-base font-bold tracking-[0.08em]">STRATO-MIND</b>
        {!compact && <span className="hidden text-sm text-ink-2 2xl:inline">Mission Control</span>}
      </span>
    </span>
  );
}

function ModeBadge({ mode }: { mode: Mode }) {
  const t = useT();
  const m = MODE_META[mode];
  const label = mode === 'sim' ? t('Симуляция', 'Simulation') : mode === 'live' ? 'LIVE LAB' : t('Повтор', 'Replay');
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-1 text-xs font-medium" style={{ color: m.color, background: `color-mix(in srgb, ${m.color} 14%, transparent)` }}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />{label}
    </span>
  );
}

function Tabs() {
  const t = useT();
  const page = useStore((s) => s.page);
  const go = useStore((s) => s.go);
  const lang = useStore((s) => s.settings.lang);
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [ind, setInd] = useState({ x: 0, w: 0 });
  useLayoutEffect(() => {
    const place = () => { const b = refs.current[page]; if (b) setInd({ x: b.offsetLeft, w: b.offsetWidth }); };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [page, lang]);
  return (
    <div className="tabs" role="tablist">
      <span className="tab-ind" style={{ transform: `translateX(${ind.x}px)`, width: ind.w }} />
      {PAGES.map((p) => (
        <button key={p.id} ref={(el) => { refs.current[p.id] = el; }} role="tab" aria-selected={page === p.id} className={page === p.id ? 'on' : ''} onClick={() => go(p.id)}>
          {t(p.ru, p.en)}
        </button>
      ))}
    </div>
  );
}

export function Seg<T extends string | number>({ value, options, onChange, mono, sm }: { value: T; options: { value: NoInfer<T>; label: ReactNode }[]; onChange(v: NoInfer<T>): void; mono?: boolean; sm?: boolean }) {
  return (
    <div className={`seg ${mono ? 'mono' : ''} ${sm ? 'sm' : ''}`}>
      {options.map((o) => <button key={String(o.value)} className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>{o.label}</button>)}
    </div>
  );
}

function Phases({ items }: { items: { label: string; cls: string }[] }) {
  return (
    <ul className="m-0 flex min-w-0 list-none gap-2 p-0">
      {items.map((it, i) => (
        <li key={i} className={`flex flex-1 flex-col gap-2 text-xs ${it.cls === 'now' ? 'font-semibold text-ink' : it.cls === 'done' ? 'text-ink-2' : it.cls ? 'text-ink' : 'text-ink-3'}`}>
          <i className={`phase-bar ${it.cls}`} />
          <span className="truncate">{it.label}</span>
        </li>
      ))}
    </ul>
  );
}

const clockT = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  const p = (n: number) => String(n).padStart(2, '0');
  return `T+${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
};

/** Верхняя полоса пульта: часы, этапы, управление — как на сайте YRYS */
function Hero() {
  const t = useT();
  const mode = useStore((s) => s.mode);
  const simV = useStore((s) => s.sim);
  const rep = useStore((s) => s.replay);
  const link = useStore((s) => s.link);
  const lang = useStore((s) => s.settings.lang);
  const go = useStore((s) => s.go);
  const data = useStore((s) => s.buffers[s.mode]);
  const last = useLast(data);
  const { stale, age } = useStale(last);

  let clockLabel = '', clock = '', phases: { label: string; cls: string }[] = [], actions: ReactNode = null, note: ReactNode = null;

  if (mode === 'sim') {
    const order = ['pad', 'ascent', 'descent', 'landed'];
    const idx = simV.phase === 'manual' ? -1 : order.indexOf(simV.phase);
    clockLabel = simV.time === 0 ? t('Предстартовая подготовка', 'Pre-launch') : simV.phase === 'manual' ? t('Ручная высота · симуляция', 'Manual altitude · simulation') : t('Время полёта · симуляция', 'Flight time · simulation');
    clock = clockT(simV.time * 1000);
    phases = [t('Старт', 'Pad'), t('Подъём', 'Ascent'), t('Спуск', 'Descent'), t('Посадка', 'Landed')].map((label, i) => ({ label, cls: i < idx ? 'done' : i === idx ? 'now' : '' }));
    actions = (
      <>
        <Seg value={simV.speed} onChange={(v) => sim.setSpeed(v)} mono options={[1, 5, 10, 25, 60].map((x) => ({ value: x, label: `×${x}` }))} />
        <button className="btn" onClick={() => { demo.stop(); sim.reset(); }}><RotateCcw size={15} /><span className="hidden sm:inline">{t('Перезапуск', 'Restart')}</span></button>
        {simV.running ? <button className="btn btn-primary" onClick={() => sim.pause()}><Pause size={15} />{t('Пауза', 'Pause')}</button>
          : <button className="btn btn-primary" onClick={() => sim.start()}><Play size={15} />{simV.time > 0 ? t('Продолжить', 'Resume') : t('Запуск', 'Launch')}</button>}
      </>
    );
    note = t('Все значения в этом режиме искусственные и помечены SIM. Оборудование не нужно.', 'All values in this mode are artificial and marked SIM. No hardware needed.');
  } else if (mode === 'live') {
    const serial = link.health?.serial.state;
    const srv = link.ws === 'open' ? 'ok' : link.ws === 'connecting' ? 'warn' : 'bad';
    const usb = link.ws !== 'open' ? '' : serial === 'connected' || serial === 'waiting' ? 'ok' : serial === 'error' ? 'bad' : 'warn';
    const dat = !last ? (usb === 'ok' ? 'warn' : '') : stale ? 'warn' : 'ok';
    clockLabel = t('Последнее измерение', 'Last measurement');
    clock = last ? fmtTime(last.t) : '--:--:--';
    phases = [
      { label: t('Сервер', 'Server'), cls: srv },
      { label: 'USB · ESP32', cls: usb },
      { label: t('Данные', 'Data'), cls: dat },
    ];
    actions = <button className="btn" onClick={() => go('system')}><Server size={15} />{t('Подключение', 'Connection')}</button>;
    note = link.ws !== 'open' ? t('Нет связи с сервером ноутбука — откройте «Подключение».', 'No connection to the laptop server — open Connection.')
      : serial !== 'connected' && serial !== 'waiting' ? t('Сервер работает, ESP32 не подключена. Реальные значения появятся только от прототипа.', 'Server is up, ESP32 not connected. Real values come only from the prototype.')
        : last ? `${t('Данные получены', 'Data received')} ${fmtAge(age, lang)}${stale ? ` — ${t('устарели', 'stale')}` : ''}` : t('Ждём первый пакет…', 'Waiting for the first packet…');
  } else {
    const first = replay.all()[0]?.t ?? 0;
    clockLabel = rep.exp ? rep.exp.name : t('Запись не выбрана', 'No recording');
    clock = clockT(last && first ? last.t - first : 0);
    actions = rep.exp ? (
      <>
        <Seg value={rep.speed} onChange={(v) => replay.setSpeed(v)} mono options={[1, 10, 50].map((x) => ({ value: x, label: `×${x}` }))} />
        {rep.playing ? <button className="btn btn-primary" onClick={() => replay.pause()}><Pause size={15} />{t('Пауза', 'Pause')}</button>
          : <button className="btn btn-primary" onClick={() => replay.play()}><Play size={15} />{t('Воспроизвести', 'Play')}</button>}
      </>
    ) : <button className="btn btn-primary" onClick={() => go('history')}><History size={15} />{t('Выбрать запись', 'Choose recording')}</button>;
    note = rep.exp ? `${rep.pos} / ${rep.total} ${t('измерений', 'measurements')}` : t('Откройте эксперимент в «Истории», чтобы воспроизвести его.', 'Open an experiment in History to replay it.');
  }

  return (
    <div className="px-[var(--page-x)] pb-1 pt-4 md:pt-7">
      <div className="flex flex-wrap items-end gap-x-12 gap-y-4">
        <div className="hidden flex-col gap-1 md:flex">
          <span className="max-w-80 truncate text-sm text-ink-2">{clockLabel}</span>
          <b className="num text-[44px] font-semibold leading-[1.05] tracking-[-0.04em]">{clock}</b>
        </div>
        <div className="flex min-w-[260px] flex-1 flex-col gap-3 md:mb-1.5">
          <div className="self-start"><Seg value={mode} onChange={setMode} sm options={[{ value: 'sim', label: 'SIMULATION' }, { value: 'live', label: 'LIVE LAB' }, { value: 'replay', label: 'REPLAY' }]} /></div>
          {mode === 'replay'
            ? (rep.exp ? <input type="range" min={0} max={rep.total} value={rep.pos} onChange={(e) => replay.seek(Number(e.target.value))} aria-label="seek" /> : null)
            : <Phases items={phases} />}
        </div>
        <div className="flex flex-wrap items-center gap-2 md:mb-1.5">{actions}</div>
      </div>
      {note && <p className="mt-3 text-xs text-ink-3">{note}</p>}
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
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--bnav-h,0px)+12px)] z-[1001] flex justify-center px-3 md:bottom-6">
      <div className="pointer-events-auto w-full max-w-xl rounded-[20px] bg-raised/95 p-5 shadow-[0_12px_32px_rgb(0_0_0/.6)] backdrop-blur fade-in" key={d.step}>
        <div className="flex items-center justify-between gap-3">
          <span className="label !text-accent">{t('Демонстрация для жюри', 'Jury demo')} · {d.step + 1}/{DEMO_STEPS.length}</span>
          <button className="btn btn-sm" onClick={() => demo.stop()}><X size={14} />{last ? t('Закрыть', 'Close') : t('Остановить', 'Stop')}</button>
        </div>
        <p className="mt-2 text-[15px] leading-relaxed">{step?.[lang]}</p>
        <div className="mt-4 flex gap-1.5">{DEMO_STEPS.map((_, i) => <i key={i} className={`phase-bar flex-1 ${i < d.step ? 'done' : i === d.step ? 'now' : ''}`} />)}</div>
      </div>
    </div>
  );
}

/** «Доступна новая версия» — только в установленном Android-приложении.
 *  Проверка при запуске и при возврате в приложение, не чаще раза в час. */
function UpdateBanner() {
  const t = useT();
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    let lastCheck = 0;
    const run = () => {
      if (document.visibilityState !== 'visible' || Date.now() - lastCheck < 3600_000) return;
      lastCheck = Date.now();
      void checkUpdate().then((u) => { if (u) setInfo(u); });
    };
    run();
    document.addEventListener('visibilitychange', run);
    return () => document.removeEventListener('visibilitychange', run);
  }, []);
  if (!info || hidden) return null;
  return (
    <div className="mx-[var(--page-x)] mt-3 flex flex-wrap items-center gap-3 rounded-xl bg-accent/14 px-4 py-3 text-sm fade-in">
      <Download size={18} className="shrink-0 text-accent" />
      <span className="min-w-0 flex-1">
        {t('Доступна новая версия', 'New version available')} <b className="num">1.0.{info.build}</b>
        <span className="text-ink-2"> · {t('у вас', 'you have')} 1.0.{APP_BUILD}. {t('Данные сохранятся.', 'Your data will be kept.')}</span>
      </span>
      <button className="btn btn-quiet btn-sm" onClick={() => setHidden(true)}>{t('Позже', 'Later')}</button>
      {/* переход на внешний адрес Capacitor открывает в системном браузере — он скачает APK */}
      <button className="btn btn-primary btn-sm" onClick={() => { location.href = info.url; }}><Download size={14} />{t('Скачать', 'Download')}</button>
    </div>
  );
}

export default function App() {
  const t = useT();
  const page = useStore((s) => s.page);
  const go = useStore((s) => s.go);
  const mode = useStore((s) => s.mode);
  const lang = useStore((s) => s.settings.lang);
  const setSettings = useStore((s) => s.setSettings);
  const simTime = useStore((s) => s.sim.time);
  const [more, setMore] = useState(false);
  const cur = PAGES.find((p) => p.id === page) ?? PAGES[0];

  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  useEffect(() => { window.scrollTo(0, 0); }, [page]);
  useEffect(() => {
    const onHash = () => { const id = location.hash.slice(2); if (PAGES.some((p) => p.id === id)) useStore.setState({ page: id }); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const footLink = 'text-white underline decoration-white/35 underline-offset-[3px] hover:decoration-white';
  return (
    <div className="flex min-h-full flex-col">
      <SpaceBackdrop page={page} />
      <header className="nav">
        <button className="rounded-lg" onClick={() => go('dashboard')} aria-label="STRATO-MIND"><Logo /></button>
        <Tabs />
        <div className="ml-auto flex items-center gap-2 md:ml-0">
          {mode === 'sim' && <span className="num text-sm font-semibold md:hidden">{clockT(simTime * 1000)}</span>}
          <ModeBadge mode={mode} />
          <button className="btn btn-quiet btn-sm !min-h-7 !px-2 text-xs" onClick={() => setSettings({ lang: lang === 'ru' ? 'en' : 'ru' })}>{lang === 'ru' ? 'EN' : 'RU'}</button>
        </div>
      </header>

      <UpdateBanner />
      <Hero />

      <main className="flex-1 px-[var(--page-x)] pb-6 pt-4">
        <Boundary resetKey={page}>
          <Suspense fallback={<div className="panel h-96 animate-pulse" />}>
            <div className="fade-in" key={cur.id}><cur.C /></div>
          </Suspense>
        </Boundary>
      </main>

      <footer className="site-footer">
        <div className="grid max-w-[46ch] gap-2">
          <Logo compact />
          <span>{t('Школьный атмосферный спутник. YRYS Satellite Launch 2027. Команда: электронщик, программист, конструктор, исследователь.', 'School atmospheric satellite. YRYS Satellite Launch 2027. Team: electronics, software, design, research.')}</span>
          {APP_BUILD > 0 && <span className="num text-xs text-ink-3">{t('версия', 'version')} 1.0.{APP_BUILD}</span>}
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          <button className={footLink} onClick={() => demo.start()}>{t('Демо для жюри', 'Jury demo')}</button>
          <button className={footLink} onClick={() => go('system')}>{t('Подключение прототипа', 'Prototype connection')}</button>
          <button className={footLink} onClick={() => go('settings')}>{t('Датчики и настройки', 'Sensors & settings')}</button>
        </div>
      </footer>

      <nav className="bottom-nav">
        {PAGES.filter((p) => PHONE_TABS.includes(p.id)).map(({ id, Icon, ru, en }) => (
          <button key={id} className={page === id ? 'on' : ''} onClick={() => { setMore(false); go(id); }}><Icon size={22} />{t(ru, en).split(/[ -]/)[0]}</button>
        ))}
        <button className={!PHONE_TABS.includes(page) ? 'on' : ''} onClick={() => setMore((m) => !m)}><MoreHorizontal size={22} />{t('Ещё', 'More')}</button>
      </nav>
      {more && (
        <>
          <div className="fixed inset-0 z-[1002]" onClick={() => setMore(false)} />
          <div className="more-sheet">
            {PAGES.filter((p) => !PHONE_TABS.includes(p.id)).map(({ id, Icon, ru, en }) => (
              <button key={id} className={page === id ? 'on' : ''} onClick={() => { setMore(false); go(id); }}><Icon size={20} />{t(ru, en)}</button>
            ))}
            <button onClick={() => { setMore(false); demo.start(); }}><Presentation size={20} />{t('Демо для жюри', 'Jury demo')}</button>
          </div>
        </>
      )}
      <DemoOverlay />
    </div>
  );
}
