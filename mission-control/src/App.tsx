import { flushSync } from 'react-dom';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { ArrowRight, Menu, Pause, Play, RotateCcw, SkipForward, X } from 'lucide-react';
import { AboutHero, AboutPage } from './components/AboutPage';
import { ABOUT } from './content/about';
import { ChooseSection } from './components/ChooseSection';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FlightMenu } from './components/FlightMenu';
import { preloadHeavy } from './components/Lazy';
import { Logo } from './components/Logo';
import { PageHero } from './components/PageHero';
import { PlanetInfo } from './components/PlanetInfo';
import { PlanetAccent } from './components/PlanetAccent';
import { TAB_PLANET } from './content/planets';
import { FLIGHT_GROUP, NAV, navOf, TABS, type Tab, type When } from './content/sections';
import { useScrollReveal } from './hooks/useScrollReveal';
import { SPEEDS, useSimulation, type Sim } from './hooks/useSimulation';
import { fmtTime, LangContext, makeT, useT, type Key, type Lang } from './i18n';
import { lazyPage, setTransition } from './lib/lazyPage';
import { reducedMotion } from './lib/motion';
import { readStored, writeStored } from './lib/storage';
import type { Phase } from './sim/flight';

// Вкладки пульта грузятся отдельными чанками: стартовая страница («О проекте») не тянет Three.js, Leaflet и Recharts.
// Пока посетитель читает первую страницу, чанки вкладок подгружаются в фоне (см. useEffect ниже),
// а переход на вкладку начинается, только когда её код уже загружен, — без заготовки и без паузы.
const FlightPage = lazyPage(() => import('./components/FlightPage').then((m) => m.FlightPage));
const SystemsPage = lazyPage(() => import('./components/SystemsPage').then((m) => m.SystemsPage));
const SettingsPage = lazyPage(() => import('./components/SettingsPage').then((m) => m.SettingsPage));
const ModelsPage = lazyPage(() => import('./components/ModelsPage').then((m) => m.ModelsPage));
const ReportPage = lazyPage(() => import('./components/ReportPage').then((m) => m.ReportPage));
const HistoryPage = lazyPage(() => import('./components/HistoryPage').then((m) => m.HistoryPage));
const LivePage = lazyPage(() => import('./components/LivePage').then((m) => m.LivePage));
const PAGES: Partial<Record<Tab, { preload: () => Promise<unknown> }>> = {
  flight: FlightPage, systems: SystemsPage, settings: SettingsPage, models: ModelsPage, report: ReportPage, history: HistoryPage, live: LivePage,
};

const PHASES: Phase[] = ['prelaunch', 'ascent', 'descent', 'landed'];

function tabFromHash(): Tab {
  const h = window.location.hash.replace(/^#\/?/, '');
  return (TABS as readonly string[]).includes(h) ? (h as Tab) : 'about';
}

const scrollToSel = (sel: string) =>
  document.querySelector(sel)?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });

export function App() {
  const [lang, setLang] = useState<Lang>(() => (readStored('yrys.lang') === 'en' ? 'en' : 'ru'));
  const [tab, setTabRaw] = useState<Tab>(tabFromHash);
  // смена вкладки: планету меняет холст первого экрана (PlanetCanvas), текст и содержание проявляются сами (styles.css).
  // View Transitions API не используем: в Safari на время перехода пропадали шапка и новая планета
  const wanted = useRef<Tab>(tab); // последняя запрошенная вкладка: пока её код грузится, могут выбрать другую
  const setTabState = useCallback((id: Tab) => {
    if (id === wanted.current) return;
    wanted.current = id;
    // новая вкладка открывается с верха страницы; прокрутку делаем до отрисовки, чтобы «Полёт» мог сам прокрутить к плашке запуска
    const start = () => {
      if (wanted.current !== id) return; // пока грузилось, выбрали другую вкладку
      // тяжёлые части страницы (3D, карта) ждут, пока планеты поменяются местами
      const show = () => {
        window.scrollTo({ top: 0 });
        flushSync(() => setTabRaw(id));
      };
      if (reducedMotion()) { show(); return; }
      // сначала старое гаснет, потом новое проявляется. Если виден верх рабочей страницы, тёмная полоса остаётся на месте и
      // планеты меняются на глазах; из середины страницы и с «О проекте» переходим через темноту (.curtain), чтобы не мигал фон
      const root = document.documentElement;
      const onStage = window.scrollY < 200 && id !== 'about' && document.querySelector('.ph-band') !== null;
      root.classList.add('page-out');
      root.classList.toggle('page-dark', !onStage);
      setTimeout(() => {
        if (wanted.current !== id) return;
        setTransition(new Promise((done) => setTimeout(done, 1250)));
        show();
        // новая страница уже собрана; следующий кадр — начинаем проявлять
        requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('page-out', 'page-dark')));
      }, 240);
    };
    const pre = PAGES[id]?.preload();
    if (pre) pre.then(start, start); else start();
  }, []);
  const [menuOpen, setMenuOpen] = useState(false);
  const sim = useSimulation();
  const ctx = useMemo(() => ({ lang, t: makeT(lang) }), [lang]);
  const { t } = ctx;
  const { engine, running } = sim;
  const phase = engine.phase;
  const phaseIdx = PHASES.indexOf(phase);
  const [scrolled, setScrolled] = useState(false);
  const [main, setMain] = useState<HTMLElement | null>(null);
  useScrollReveal(main);

  // фоновая подгрузка вкладок, когда браузер свободен
  useEffect(() => {
    const load = () => {
      Object.values(PAGES).forEach((pg) => pg.preload().catch(() => {}));
      preloadHeavy().catch(() => {});
    };
    // в Safari requestIdleCallback нет — там просто через пару секунд
    if (typeof window.requestIdleCallback !== 'function') { const id = setTimeout(load, 2500); return () => clearTimeout(id); }
    const id = window.requestIdleCallback(load, { timeout: 4000 });
    return () => window.cancelIdleCallback(id);
  }, []);

  // шапка становится плотной, когда страница прокручена
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 0);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    writeStored('yrys.lang', lang);
    document.documentElement.lang = lang;
  }, [lang]);

  // выбранная вкладка живёт в адресе: #about, #flight, #report… Ссылки — обычные <a href="#…">, переход ловим здесь
  useEffect(() => {
    const onHash = () => { setMenuOpen(false); setTabState(tabFromHash()); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [setTabState]);

  // открытое меню на телефоне закрывается клавишей Esc
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  const faultCount = Object.values(engine.faults).filter(Boolean).length;
  const isAbout = tab === 'about';
  const inFlight = FLIGHT_GROUP.includes(tab);
  const planet = TAB_PLANET[tab];
  const canStart = !engine.finished && sim.prediction.canFly;
  const primaryLabel = running ? t('ctl.pause') : phase === 'prelaunch' ? t('ctl.start') : t('ctl.resume');
  const onPrimary = running ? sim.pause : sim.start;

  // Кнопка запуска в шапке и на первом экране «Полёта» показывает, что сейчас с полётом:
  // до старта — «Запустить», в полёте — «Пауза», на паузе — «Продолжить», после посадки — «Новый полёт».
  // этап полёта для меню «Полёта»: этапы открываются по ходу полёта
  const stage: When = engine.finished ? 'after' : phase === 'prelaunch' ? 'before' : 'during';
  const launchState = engine.finished ? 'done' : running ? 'running' : phase === 'prelaunch' ? 'ready' : 'paused';
  const launchLabel = {
    ready: t('nav.launch'), running: t('ctl.pause'), paused: t('ctl.resume'), done: t('nav.again'),
  }[launchState];
  /** Запустить (или продолжить, или начать заново) и показать пульт: 3D-модель и карту. */
  const startAndShow = () => {
    if (launchState === 'done') sim.reset();
    sim.start(); // если гелия мало, полёт не начнётся — у пульта видно предупреждение
    // показываем пульт, если он ещё ниже края окна: на «Полёте» это 3D-сцена и высота
    window.setTimeout(() => { if (window.scrollY < 40 || window.scrollY > window.innerHeight) scrollToSel('#content'); }, 60);
  };
  const onLaunch = (e: MouseEvent) => {
    setMenuOpen(false);
    if (launchState === 'running') { e.preventDefault(); sim.pause(); return; }
    if (launchState === 'paused') { e.preventDefault(); sim.start(); return; }
    // до старта и после посадки: с другой страницы ссылка просто открывает «Полёт» с самого верха
    if (tab !== 'flight') { if (launchState === 'done') sim.reset(); return; }
    e.preventDefault();
    startAndShow();
  };
  const launchBtn = (cls: string) => (
    <a className={`btn ${cls} launch-${launchState}`} href="#flight" onClick={onLaunch}>
      {launchState === 'running' && <i className="live-dot" aria-hidden="true" />}
      {launchLabel}
    </a>
  );

  // после посадки главное действие — отчёт, а на самом отчёте — новый полёт
  const endLink = (cls: string) => (tab === 'report'
    ? <a className={`btn primary ${cls}`} href="#flight" onClick={sim.reset}>{t('nav.again')}</a>
    : <a className={`btn primary ${cls}`} href="#report">{t('hero.report.title')}<ArrowRight size={16} aria-hidden="true" /></a>);

  // Запуск и пауза стоят в строке времени под названием страницы, поэтому здесь только тихая ссылка:
  // с «Полёта» — к списку разделов, с раздела — к следующему по порядку. У «Моделей» строки времени нет — там кнопка.
  const nextTab = FLIGHT_GROUP[(FLIGHT_GROUP.indexOf(tab) + 1) % FLIGHT_GROUP.length];
  const heroNext = tab === 'flight'
    ? <button className="link" onClick={() => scrollToSel('#sections')}>{t('hero.sections')}</button>
    : inFlight && <a className="link" href={`#${nextTab}`}>{t('hero.next', { v: t(`hero.${nextTab}.title` as Key) })}</a>;
  const heroActions = tab === 'models' && (
    <a className="btn" href="#flight">
      {t('hero.toFlight')}
      <ArrowRight size={16} aria-hidden="true" />
    </a>
  );

  // «Полёт» — с меню разделов (до / во время / после полёта), остальные — обычные ссылки
  const navLinks = (variant: 'drop' | 'drawer') => NAV.map((id) => (id === 'flight' ? (
    <FlightMenu key={id} tab={tab} faultCount={faultCount} variant={variant} stage={stage} />
  ) : (
    <a key={id} href={`#${id}`} className={navOf(tab) === id ? 'on' : ''} aria-current={navOf(tab) === id ? 'page' : undefined}>
      {t(`tab.short.${id}` as Key)}
    </a>
  )));

  return (
    <LangContext.Provider value={ctx}>
      <div className={`app ${isAbout ? 'is-about' : 'is-console'} ${scrolled ? 'is-scrolled' : ''} ${menuOpen ? 'menu-open' : ''}`}>
        <PlanetAccent page={tab} />
        <header className="nav dark">
          <a className="brand" href="#about" aria-label="YRYS Mission Control">
            <Logo />
          </a>
          <nav className="nav-links" aria-label={t('nav.main')}>{navLinks('drop')}</nav>
          <div className="nav-right">
            {!isAbout && tab !== 'models' && (
              <div className="nav-clock" aria-hidden="true">
                <b>T+{fmtTime(engine.t)}</b>
                <span>{t(`phase.short.${phase}` as Key)}</span>
              </div>
            )}
            <span className="badge sim" title={t('sim.note')}>{t('sim.badge')}</span>
            <button className="btn quiet lang" onClick={() => setLang(lang === 'ru' ? 'en' : 'ru')} aria-label="Language / Язык">
              {t('lang.switch')}
            </button>
            {/* на страницах полёта эта кнопка уже есть в закреплённой строке времени */}
            {(isAbout || tab === 'models') && launchBtn('nav-cta')}
            <button className="btn icon burger" onClick={() => setMenuOpen((v) => !v)} aria-expanded={menuOpen} aria-controls="menu" aria-label={menuOpen ? t('nav.close') : t('nav.menu')}>
              {menuOpen ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
            </button>
          </div>
        </header>

        <div className="curtain" aria-hidden="true" />

        {/* ——— телефон: выезжающее меню, как в макете ——— */}
        <div className="drawer-scrim" onClick={() => setMenuOpen(false)} aria-hidden="true" />
        <nav id="menu" className="drawer dark" aria-label={t('nav.main')} aria-hidden={!menuOpen} inert={!menuOpen}>
          <Logo />
          <div className="drawer-links">{navLinks('drawer')}</div>
          {launchBtn('')}
        </nav>

        {/* первый экран один на все вкладки: холст планеты не пересоздаётся, меняются только планета и текст */}
        {isAbout ? (
          <AboutHero
            sim={sim}
            actions={(
              <>
                <a className="btn primary big" href="#flight">
                  {ABOUT[lang].earth.cta}
                  <ArrowRight size={16} aria-hidden="true" />
                </a>
                <button className="btn big" onClick={() => scrollToSel('#inside')}>{ABOUT[lang].earth.more}</button>
              </>
            )}
          />
        ) : (
          <PageHero planet={planet} title={t(`hero.${tab}.title` as Key)} text={<>{t(`hero.${tab}.text` as Key)} {heroNext}</>} actions={heroActions} />
        )}

        {!isAbout && tab !== 'models' && (
          <>
            <section className="hero ctl dark" aria-label={t('ctl.time')}>
              <div className="clock">
                {/* на «Приёмнике» рядом настоящие данные: часы симулятора там подписаны отдельно */}
                <span>{tab === 'live' ? `${t('sim.badge')} · ${t(`phase.short.${phase}` as Key)}` : t(`phase.${phase}` as Key)}</span>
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
                {engine.finished ? endLink('') : !(tab === 'systems' && phase === 'prelaunch') && (
                  <button className="btn primary" onClick={tab === 'flight' && phase === 'prelaunch' ? startAndShow : onPrimary} disabled={!running && !canStart}>{primaryLabel}</button>
                )}
              </div>
            </section>
            {/* в настройках об этом говорит панель прогноза; полоса здесь сдвигала бы страницу под ползунком */}
            {!sim.prediction.canFly && tab !== 'settings' && <div className="alert bad strip">✕ {t('ctl.cantFly')}</div>}
          </>
        )}

        <main ref={setMain} id="content">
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

        {/* разделы полёта открываются только отсюда: внизу «Полёта» и каждого его раздела */}
        {inFlight && <ChooseSection tab={tab} id="sections" />}

        <PlanetInfo planet={planet} />

        <footer className="site-footer dark">
          <div className="foot-about">
            <Logo />
            <p>{t('foot.what')}</p>
          </div>
          <nav className="foot-links" aria-label={t('foot.nav')}>
            <a href="#models">{t('foot.models')}</a>
            <a href="https://github.com/nuqwxu/yrys-satellite" target="_blank" rel="noreferrer">{t('foot.code')}</a>
            <button onClick={() => window.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' })}>{t('foot.top')} ↑</button>
          </nav>
        </footer>

        {/* ——— телефон: закреплённое управление полётом ——— */}
        {!isAbout && tab !== 'models' && (
          <div className="dock dark">
            {engine.finished ? endLink('dock-main') : (
              <button className="btn primary dock-main" onClick={tab === 'flight' && phase === 'prelaunch' ? startAndShow : onPrimary} disabled={!running && !canStart}>
                {running ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
                {primaryLabel}
              </button>
            )}
            <button className="btn icon" onClick={sim.reset} aria-label={t('ctl.reset')}><RotateCcw size={18} aria-hidden="true" /></button>
            <button className="btn icon" onClick={sim.finish} disabled={!canStart} aria-label={t('ctl.finish')}><SkipForward size={18} aria-hidden="true" /></button>
            <select className="dock-speed" value={sim.speed} onChange={(e) => sim.setSpeed(Number(e.target.value))} aria-label={t('ctl.speed')}>
              {SPEEDS.map((s) => <option key={s} value={s}>×{s}</option>)}
            </select>
          </div>
        )}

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
        <div key={toast.id} className={`toast dark ${toast.level}`}>
          <span>{toast.text}</span>
          <button onClick={() => setToast(null)} aria-label={t('toast.close')}><X size={16} aria-hidden="true" /></button>
        </div>
      )}
    </div>
  );
}
