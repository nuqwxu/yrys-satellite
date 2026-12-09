import { flushSync } from 'react-dom';
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  Activity, ClipboardCheck, Ellipsis, History, Info, Pause, Play, Radar, RotateCcw, Sigma, SkipForward, SlidersHorizontal, Usb, X,
  type LucideIcon,
} from 'lucide-react';
import { AboutPage } from './components/AboutPage';
import { PLANETS, TAB_PLANET } from './content/planets';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Logo } from './components/Logo';
import { SpaceBackdrop } from './components/SpaceBackdrop';
import { useScrollReveal } from './hooks/useScrollReveal';
import { SPEEDS, useSimulation, type Sim } from './hooks/useSimulation';
import { fmtTime, LangContext, makeT, useT, type Key, type Lang } from './i18n';
import { reducedMotion } from './lib/motion';
import { readStored, writeStored } from './lib/storage';
import type { Phase } from './sim/flight';

// Вкладки пульта грузятся отдельными чанками: стартовая страница («О проекте») не тянет Three.js, Leaflet и Recharts.
const FlightPage = lazy(() => import('./components/FlightPage').then((m) => ({ default: m.FlightPage })));
const SystemsPage = lazy(() => import('./components/SystemsPage').then((m) => ({ default: m.SystemsPage })));
const SettingsPage = lazy(() => import('./components/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const ModelsPage = lazy(() => import('./components/ModelsPage').then((m) => ({ default: m.ModelsPage })));
const ReportPage = lazy(() => import('./components/ReportPage').then((m) => ({ default: m.ReportPage })));
const HistoryPage = lazy(() => import('./components/HistoryPage').then((m) => ({ default: m.HistoryPage })));
const LivePage = lazy(() => import('./components/LivePage').then((m) => ({ default: m.LivePage })));

const TABS = ['about', 'flight', 'systems', 'settings', 'models', 'report', 'history', 'live'] as const;
type Tab = (typeof TABS)[number];
const TAB_ICON: Record<Tab, LucideIcon> = {
  about: Info, flight: Radar, systems: Activity, settings: SlidersHorizontal, models: Sigma, report: ClipboardCheck, history: History, live: Usb,
};
/** В нижней панели телефона помещаются четыре вкладки, остальные — под кнопкой «Ещё». */
const MOBILE_MAIN: Tab[] = ['about', 'flight', 'systems', 'report'];
const MOBILE_MORE: Tab[] = ['history', 'settings', 'models', 'live'];
const PHASES: Phase[] = ['prelaunch', 'ascent', 'descent', 'landed'];

function tabFromHash(): Tab {
  const h = window.location.hash.replace(/^#\/?/, '');
  return (TABS as readonly string[]).includes(h) ? (h as Tab) : 'about';
}

export function App() {
  const [lang, setLang] = useState<Lang>(() => (readStored('yrys.lang') === 'en' ? 'en' : 'ru'));
  const [tab, setTabRaw] = useState<Tab>(tabFromHash);
  const tabNow = useRef(tab);
  tabNow.current = tab;
  // смена вкладки — плавный переход (View Transitions API там, где он есть); без него и при «уменьшении движения» — сразу
  const setTabState = useCallback((id: Tab) => {
    if (id === tabNow.current) return;
    tabNow.current = id; // кнопка вкладки ещё и меняет адрес — второй вызов из hashchange должен стать пустым
    // новая вкладка открывается с верха страницы; прокрутку делаем до отрисовки, чтобы «Полёт» мог сам прокрутить к плашке запуска
    const go = () => { window.scrollTo({ top: 0 }); flushSync(() => setTabRaw(id)); };
    if (typeof document.startViewTransition === 'function' && !reducedMotion()) document.startViewTransition(go).ready.catch(() => {});
    else go();
  }, []);
  const [moreOpen, setMoreOpen] = useState(false);
  const sim = useSimulation();
  const ctx = useMemo(() => ({ lang, t: makeT(lang) }), [lang]);
  const { t } = ctx;
  const { engine, running } = sim;
  const phase = engine.phase;
  const phaseIdx = PHASES.indexOf(phase);
  const tabRefs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});
  const [scrolled, setScrolled] = useState(false);
  const [ind, setInd] = useState<{ left: number; width: number } | null>(null);
  const [main, setMain] = useState<HTMLElement | null>(null);
  useScrollReveal(main);

  // шапка становится компактнее, когда страница прокручена
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    writeStored('yrys.lang', lang);
    document.documentElement.lang = lang;
  }, [lang]);

  // выбранная вкладка живёт в адресе: #about, #flight, #report…
  useEffect(() => {
    const onHash = () => setTabState(tabFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const setTab = useCallback((id: Tab) => {
    setMoreOpen(false);
    setTabState(id);
    if (window.location.hash !== `#${id}`) window.location.hash = id;
  }, [setTabState]);

  const onTabKey = (e: KeyboardEvent<HTMLElement>) => {
    const i = TABS.indexOf(tab);
    let next = -1;
    if (e.key === 'ArrowRight') next = (i + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') next = (i - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = TABS.length - 1;
    if (next < 0) return;
    e.preventDefault();
    setTab(TABS[next]);
    tabRefs.current[TABS[next]]?.focus();
  };

  const faultCount = Object.values(engine.faults).filter(Boolean).length;

  // подложка активной вкладки: измеряем кнопку и двигаем подложку к ней
  useLayoutEffect(() => {
    const measure = () => {
      const el = tabRefs.current[tab];
      if (el && el.offsetWidth > 0) setInd({ left: el.offsetLeft, width: el.offsetWidth });
      // если вкладки не помещаются в шапку, выбранная прокручивается в видимую часть
      const bar = el?.parentElement;
      if (el && bar && bar.scrollWidth > bar.clientWidth) bar.scrollLeft = el.offsetLeft - (bar.clientWidth - el.offsetWidth) / 2;
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    for (const id of TABS) { const el = tabRefs.current[id]; if (el) ro.observe(el); }
    return () => ro.disconnect();
  }, [tab, lang, faultCount]);
  const isAbout = tab === 'about';
  const canStart = !engine.finished && sim.prediction.canFly;
  const primaryLabel = running ? t('ctl.pause') : phase === 'prelaunch' ? t('ctl.start') : t('ctl.resume');
  const onPrimary = running ? sim.pause : sim.start;

  return (
    <LangContext.Provider value={ctx}>
      <div className={`app ${isAbout ? 'is-about' : 'is-console'} ${scrolled ? 'is-scrolled' : ''}`}>
        <SpaceBackdrop page={tab} />
        <header className="nav">
          <a className="brand" href="#about" onClick={(e) => { e.preventDefault(); setTab('about'); }} aria-label="YRYS Mission Control">
            <Logo />
          </a>
          <div className="tabs" role="tablist" aria-label="YRYS Mission Control" onKeyDown={onTabKey}>
            {ind && <span className="tab-ind" aria-hidden="true" style={{ transform: `translateX(${ind.left}px)`, width: ind.width }} />}
            {TABS.map((id) => (
              <button
                key={id} id={`tab-${id}`} role="tab" aria-selected={tab === id} aria-controls="tabpanel"
                tabIndex={tab === id ? 0 : -1} className={tab === id ? 'on' : ''}
                ref={(el) => { tabRefs.current[id] = el; }} onClick={() => setTab(id)}
              >
                {t(`tab.${id}` as Key)}
                {id === 'systems' && faultCount > 0 && <span className="pill">{faultCount}</span>}
              </button>
            ))}
          </div>
          <div className="nav-right">
            {!isAbout && (
              <div className="nav-clock" aria-hidden="true">
                <b>T+{fmtTime(engine.t)}</b>
                <span>{t(`phase.short.${phase}` as Key)}</span>
              </div>
            )}
            <span className="badge sim" title={t('sim.note')}>{t('sim.badge')}</span>
            <button className="btn quiet lang" onClick={() => setLang(lang === 'ru' ? 'en' : 'ru')} aria-label="Language / Язык">
              {t('lang.switch')}
            </button>
          </div>
        </header>

        {!isAbout && (
          <>
            <section className="hero" aria-label={t('ctl.time')}>
              <div className="clock">
                <span>{t(`phase.${phase}` as Key)}</span>
                <b>T+{fmtTime(engine.t)}</b>
              </div>

              <ol className="phases" aria-label={t(`phase.${phase}` as Key)}>
                {PHASES.map((p, i) => (
                  <li key={p} className={i < phaseIdx ? 'done' : i === phaseIdx ? 'now' : ''}>
                    <i aria-hidden="true" />
                    <span>{t(`phase.short.${p}` as Key)}</span>
                  </li>
                ))}
              </ol>

              <div className="hero-actions">
                <div className="seg" role="group" aria-label={t('ctl.speed')}>
                  {SPEEDS.map((s) => (
                    <button key={s} className={sim.speed === s ? 'on' : ''} aria-pressed={sim.speed === s} onClick={() => sim.setSpeed(s)}>×{s}</button>
                  ))}
                </div>
                <button className="btn quiet" onClick={sim.finish} disabled={!canStart}>{t('ctl.finish')}</button>
                <button className="btn" onClick={sim.reset}>{t('ctl.reset')}</button>
                <button className="btn primary" onClick={onPrimary} disabled={!running && !canStart}>{primaryLabel}</button>
              </div>
            </section>
            {!sim.prediction.canFly && <div className="alert bad strip">✕ {t('ctl.cantFly')}</div>}
          </>
        )}

        <main ref={setMain} id="tabpanel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
          <ErrorBoundary key={tab}>
            <Suspense fallback={<div className="page-skeleton" aria-busy="true" aria-label={t('loading')}><div className="skeleton" /><div className="skeleton" /></div>}>
              {tab === 'about' && <AboutPage sim={sim} />}
              {tab === 'flight' && <FlightPage sim={sim} />}
              {tab === 'systems' && <SystemsPage sim={sim} />}
              {tab === 'settings' && <SettingsPage sim={sim} />}
              {tab === 'models' && <ModelsPage />}
              {tab === 'report' && <ReportPage sim={sim} />}
              {tab === 'history' && <HistoryPage sim={sim} />}
              {tab === 'live' && <LivePage />}
            </Suspense>
          </ErrorBoundary>
        </main>

        <footer className="site-footer">
          <div className="foot-about">
            <Logo />
            <p>{t('foot.what')}</p>
            {/* под подвалом видна планета вкладки — объясняем, почему именно она */}
            <p className="planet-note"><b>{PLANETS[TAB_PLANET[tab]][lang].name}</b> · {PLANETS[TAB_PLANET[tab]][lang].why}</p>
          </div>
          <nav className="foot-links" aria-label={t('foot.nav')}>
            <a href="#models">{t('foot.models')}</a>
            <a href="#report">{t('foot.report')}</a>
            <a href="https://github.com/nuqwxu/yrys-satellite" target="_blank" rel="noreferrer">{t('foot.code')}</a>
            <button onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>{t('foot.top')} ↑</button>
          </nav>
        </footer>

        {/* ——— телефон: управление полётом и нижняя навигация ——— */}
        {!isAbout && (
          <div className="dock">
            <button className="btn primary dock-main" onClick={onPrimary} disabled={!running && !canStart}>
              {running ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
              {primaryLabel}
            </button>
            <button className="btn icon" onClick={sim.reset} aria-label={t('ctl.reset')}><RotateCcw size={18} aria-hidden="true" /></button>
            <button className="btn icon" onClick={sim.finish} disabled={!canStart} aria-label={t('ctl.finish')}><SkipForward size={18} aria-hidden="true" /></button>
            <select className="dock-speed" value={sim.speed} onChange={(e) => sim.setSpeed(Number(e.target.value))} aria-label={t('ctl.speed')}>
              {SPEEDS.map((s) => <option key={s} value={s}>×{s}</option>)}
            </select>
          </div>
        )}
        {moreOpen && (
          <div className="more-sheet" role="menu">
            {MOBILE_MORE.map((id) => {
              const Icon = TAB_ICON[id];
              return (
                <button key={id} role="menuitem" className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
                  <Icon size={20} aria-hidden="true" />
                  {t(`tab.${id}` as Key)}
                </button>
              );
            })}
          </div>
        )}
        <nav className="bottom-nav" aria-label="YRYS Mission Control">
          {MOBILE_MAIN.map((id) => {
            const Icon = TAB_ICON[id];
            return (
              <button key={id} className={tab === id ? 'on' : ''} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>
                <span className="bn-icon">
                  <Icon size={22} aria-hidden="true" />
                  {id === 'systems' && faultCount > 0 && <span className="pill">{faultCount}</span>}
                </span>
                {t(`tab.short.${id}` as Key)}
              </button>
            );
          })}
          <button className={MOBILE_MORE.includes(tab) || moreOpen ? 'on' : ''} aria-expanded={moreOpen} onClick={() => setMoreOpen((v) => !v)}>
            <span className="bn-icon">{moreOpen ? <X size={22} aria-hidden="true" /> : <Ellipsis size={22} aria-hidden="true" />}</span>
            {t('tab.more')}
          </button>
        </nav>

        <Toasts sim={sim} />
      </div>
    </LangContext.Provider>
  );
}

/** События, о которых стоит сообщить поверх любой вкладки: смена фазы и отключение питания. */
const TOAST_KEYS = new Set(['ev.launch', 'ev.burst', 'ev.landed', 'ev.brownout']);

function Toasts({ sim }: { sim: Sim }) {
  const { t, lang } = useT();
  const events = sim.engine.events;
  const seen = useRef(events.length);
  const [toast, setToast] = useState<{ id: number; text: string; level: string } | null>(null);

  useEffect(() => {
    if (events.length < seen.current) {
      seen.current = events.length; // перезапуск симуляции
      setToast(null);
      return;
    }
    let found = null;
    for (let i = seen.current; i < events.length; i++) if (TOAST_KEYS.has(events[i].key)) found = events[i];
    seen.current = events.length;
    if (found) {
      const v = (found.value ?? '').replace('.', lang === 'ru' ? ',' : '.');
      setToast({ id: Date.now(), text: t(found.key as Key, { v }), level: found.level });
    }
  }, [events, events.length, sim.version, t, lang]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  return (
    <div className="toasts" role="status" aria-live="polite">
      {toast && (
        <div key={toast.id} className={`toast ${toast.level}`}>
          <span>{toast.text}</span>
          <button onClick={() => setToast(null)} aria-label={t('toast.close')}><X size={16} aria-hidden="true" /></button>
        </div>
      )}
    </div>
  );
}
